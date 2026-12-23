import * as THREE from 'three';
import { clamp, smooth } from '../engine/util.js';
import { TUNING } from './physics.js';
import { TRACTION } from './traction.js';
/* Everything that makes a run feel fast without changing its result: body pitch, tyre smoke, flames and blurred
   rims. It reads the simulated cars and never writes to them. All the numbers worth tuning are in JUICE.             */
const MPH = 2.23694;
export const JUICE = {
  body: {
    squat: 2.1, // degrees nose-up at 1 g
    max: 2.2,
    travel: 0.022, // metres a wheel may rise into its arch
    dip: 1.1, // degrees nose-down while a gear goes in
    spring: 130,
    damping: 15,
    drive: { FWD: 0.8, RWD: 1.15, AWD: 0.95 }, // how much of it each drivetrain shows
  },
  smoke: { rate: 58, size: 1, density: 0.46 }, // puffs per second from each spinning tyre
  flame: { shift: 0.15, minRevs: 0.8, length: 0.62, nosLength: 0.8, orange: [9, 3.1, 0.55], blue: [0.9, 2.6, 10] },
  wheel: { from: 30, to: 42 }, // mph over which the spokes fade into a blur, centred near 35
};

/** A value on a damped spring. */
export class Spring {
  constructor(k, c) {
    this.k = k;
    this.c = c;
    this.x = this.v = 0;
  }
  kick(v) {
    this.v += v;
  }
  step(to, dt) {
    // small steps keep a stiff spring steady when a frame runs long
    for (let n = Math.ceil(dt / 0.008), h = dt / n; n > 0; n--) {
      this.v += ((to - this.x) * this.k - this.v * this.c) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
}

/* ---- flames ---- */
const flameGeo = (() => {
  // two crossed sheets, one unit long, running back from the pipe
  const a = new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0).rotateY(-Math.PI / 2),
    b = a.clone().rotateZ(Math.PI / 2),
    g = new THREE.BufferGeometry(),
    join = (k) =>
      new THREE.Float32BufferAttribute([...a.attributes[k].array, ...b.attributes[k].array], a.attributes[k].itemSize);
  g.setAttribute('position', join('position'));
  g.setAttribute('uv', join('uv'));
  g.setIndex([...a.index.array, ...Array.from(b.index.array, (i) => i + 4)]);
  return g;
})();
const flameMat = () =>
  new THREE.ShaderMaterial({
    uniforms: { uC: { value: new THREE.Color() }, uK: { value: 0 }, uT: { value: 0 } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vU;void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform vec3 uC;uniform float uK,uT;varying vec2 vU;
      void main(){float l=vU.x,w=abs(vU.y*2.-1.),
        e=mix(.42,.9,smoothstep(0.,.25,l))*(1.-smoothstep(.2,1.,l))*(.86+.14*sin(l*21.-uT*70.)),
        f=(1.-smoothstep(e*.25,e+.001,w))*(1.-l);
        gl_FragColor=vec4(mix(uC,vec3(max(uC.r,max(uC.g,uC.b))),.55*(1.-smoothstep(0.,.45,l+w*.9)))*f*uK,1.);}`,
  });
class Flames {
  constructor(a) {
    this.t = this.burst = 0;
    this.m = (a.u.imported ? [] : a.spec.exhaust || []).map(([x, y, z]) => {
      const m = new THREE.Mesh(flameGeo, flameMat());
      m.position.set(x, y, z ?? a.hl - 0.04);
      if (z !== undefined) m.rotation.y = (Math.sign(x) * Math.PI) / 2;
      m.visible = false;
      a.g.add(m);
      return m;
    });
  }
  pop() {
    this.burst = JUICE.flame.shift;
  }
  step(dt, nos) {
    const F = JUICE.flame;
    this.t += dt;
    const k = this.burst / F.shift;
    this.burst = Math.max(0, this.burst - dt);
    for (const m of this.m) {
      m.visible = k > 0 || nos;
      if (!m.visible) continue;
      const u = m.material.uniforms,
        j = 0.82 + Math.random() * 0.36;
      // a backfire shows through the steady blue of the nitrous
      u.uC.value.setRGB(...(k > 0 ? F.orange : F.blue));
      u.uK.value = k > 0 ? 0.5 + 0.5 * k : 0.8;
      u.uT.value = this.t;
      m.scale.set(0.3, 0.3, (k > 0 ? F.length * (0.55 + 0.45 * k) : F.nosLength) * j);
    }
  }
  free() {
    for (const m of this.m) {
      m.removeFromParent();
      m.material.dispose();
    }
  }
}

/* ---- rims ---- */
// A rim photographed square on, then averaged round the hub: exactly what a long exposure of it spinning would show
function spinPicture(R, scene, parts, r) {
  const N = 160,
    rt = new THREE.WebGLRenderTarget(N, N, { type: THREE.FloatType, samples: 0 }),
    sc = new THREE.Scene(),
    cam = new THREE.OrthographicCamera(-r, r, r, -r, 0, 4),
    px = new Float32Array(N * N * 4),
    old = R.getRenderTarget(),
    col = R.getClearColor(new THREE.Color()),
    al = R.getClearAlpha();
  sc.environment = scene.environment;
  sc.environmentIntensity = scene.environmentIntensity;
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(3, 2, 1);
  sc.add(sun);
  for (const p of parts) sc.add(new THREE.Mesh(p.geometry, p.material));
  cam.position.set(2, 0, 0);
  cam.lookAt(0, 0, 0);
  R.setClearColor(0, 0);
  R.setRenderTarget(rt);
  R.clear();
  R.render(sc, cam);
  R.readRenderTargetPixels(rt, 0, 0, N, N, px);
  R.setRenderTarget(old);
  R.setClearColor(col, al);
  rt.dispose();
  const M = 64,
    sum = new Float32Array(M * 5),
    out = new Float32Array(M * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const d = (Math.hypot(x + 0.5 - N / 2, y + 0.5 - N / 2) / (N / 2)) * M,
        i = Math.floor(d) * 5,
        p = (y * N + x) * 4;
      if (i >= sum.length) continue;
      const a = clamp(px[p + 3]);
      for (let q = 0; q < 3; q++) sum[i + q] += Math.min(px[p + q], 1.5) * a;
      sum[i + 3] += a;
      sum[i + 4]++;
    }
  for (let i = 0; i < M; i++) {
    const a = sum[i * 5 + 3],
      n = sum[i * 5 + 4] || 1;
    for (let q = 0; q < 3; q++) out[i * 4 + q] = a ? sum[i * 5 + q] / a : 0;
    out[i * 4 + 3] = a / n;
  }
  const t = new THREE.DataTexture(out, M, 1, THREE.RGBAFormat, THREE.FloatType);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
class Rims {
  constructor(a, R, scene) {
    this.k = -1;
    this.w = [];
    if (a.u.imported) return;
    const seen = {};
    for (const w of a.u.wheels) {
      const parts = [],
        rad = a.spec.wheelR || 0.34;
      let edge = 0,
        face = 0;
      w.spin.traverse((m) => {
        if (!m.isMesh) return;
        m.geometry.boundingBox || m.geometry.computeBoundingBox();
        const b = m.geometry.boundingBox;
        // the tyre reaches the road; whatever does not is rim, bolts or brake disc
        if (b.max.y > rad * 0.93) return;
        parts.push(m);
        edge = Math.max(edge, b.max.y);
        face = Math.max(face, b.max.x);
      });
      // a brake disc looks the same at any speed: it stays, behind the blurred spokes
      for (let i = parts.length - 1; i >= 0; i--) if (parts[i].geometry.boundingBox.max.x < face * 0.55) parts.splice(i, 1);
      if (!parts.length) continue;
      const map = (seen[+w.front] ??= spinPicture(R, scene, parts, edge)),
        disc = new THREE.Mesh(
          new THREE.CircleGeometry(edge, 48).rotateY(Math.PI / 2),
          new THREE.ShaderMaterial({
            uniforms: { t: { value: map }, k: { value: 0 } },
            transparent: true,
            depthWrite: false,
            vertexShader: 'varying vec2 vU;void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
            fragmentShader:
              'uniform sampler2D t;uniform float k;varying vec2 vU;void main(){vec4 c=texture2D(t,vec2(length(vU-.5)*2.,.5));gl_FragColor=vec4(c.rgb*.85,min(1.,c.a*1.25+.12)*k);}',
          }),
        );
      disc.position.x = face * 0.98;
      disc.visible = false;
      disc.renderOrder = 2;
      w.spin.parent.add(disc);
      this.w.push({ parts, disc });
    }
    this.maps = Object.values(seen);
  }
  step(v) {
    const W = JUICE.wheel,
      k = smooth(W.from, W.to, v * MPH);
    if (k === this.k) return;
    this.k = k;
    for (const { parts, disc } of this.w) {
      disc.visible = k > 0;
      disc.material.uniforms.k.value = k;
      for (const p of parts) p.visible = k < 0.96;
    }
  }
  free() {
    this.step(0);
    for (const { disc } of this.w) {
      disc.removeFromParent();
      disc.geometry.dispose();
      disc.material.dispose();
    }
    for (const t of this.maps || []) t.dispose();
  }
}

/* ---- smoke ---- */
/** One axle's pair of tyres. Give it a strength from 0 to 1 and it smokes to match. */
class AxleSmoke {
  constructor(a, front) {
    this.w = a.u.wheels.filter((w) => !!w.front === front);
    this.due = 0;
  }
  step(dt, a, k, { track, puff }) {
    if (k < 0.02) {
      this.due = 0;
      return;
    }
    this.due += dt * JUICE.smoke.rate * (0.35 + 0.65 * k);
    for (; this.due >= 1; this.due--)
      for (const w of this.w) {
        const p = w.hold.position;
        track().pos(a.s - p.z - 0.18 - Math.random() * 0.2, a.lat + p.x, 0.12, P);
        // thrown back by the tread, then left hanging as the car pulls away
        V.set((Math.random() - 0.5) * 1.8, 0.4 + Math.random() * 1.2, (1.2 + Math.random() * 4) * k - a.v * 0.12);
        puff(P, V, JUICE.smoke.density * Math.min(1, 0.25 + k), JUICE.smoke.size * (0.7 + 0.5 * k));
      }
  }
}
const P = new THREE.Vector3(),
  V = new THREE.Vector3();

/** Dresses one drawn car: `a` is the drawn car, `c` the simulated one. */
export class CarJuice {
  constructor(a, c, X) {
    Object.assign(this, { a, c, X });
    this.pitch = new Spring(JUICE.body.spring, JUICE.body.damping);
    this.flames = new Flames(a);
    this.rims = new Rims(a, X.renderer, X.scene);
    this.front = new AxleSmoke(a, true);
    this.rear = new AxleSmoke(a, false);
  }
  /** Weight transfer: the tail squats under power, the nose dips while a gear goes in. */
  tilt(dt) {
    const { a, c } = this,
      B = JUICE.body,
      going = c.launched && !c.blown,
      g = clamp((going || c.et ? c.acc : 0) / 9.81, -1, 1.1),
      to = c.shiftT > 0 ? -B.dip : clamp(g * B.squat * B.drive[c.s.drive], -B.max, B.max);
    a.pitch = clamp(this.pitch.step(to, dt), -B.max, B.max) * (Math.PI / 180);
    // only the body leans: the wheels stay on the road. No arch may come down further over its tyre than there is room
    // for, so past that the whole body is lifted a little instead
    const s = Math.sin(a.pitch);
    a.lift = Math.max(0, ...a.u.wheels.map((w) => w.hold.position.z * s - B.travel));
  }
  step(dt) {
    const { a, c, X } = this,
      T = c.traction,
      k = TRACTION.smoke[c.s.drive],
      on = c.launched && !c.et;
    this.tilt(dt);
    this.front.step(dt, a, on ? T.front * k : 0, X);
    this.rear.step(dt, a, on ? T.rear * k : 0, X);
    a.axles = { front: T.front, rear: T.rear };
    a.scrub = on ? Math.min(1, T.slip * 1.4) : 0;
    a.over = T.slip * 3;
    a.extraF = (a.extraF || 0) + T.front * 60 * dt;
    a.extra = (a.extra || 0) + T.rear * 60 * dt;
    this.flames.step(dt, c.nosOn);
    this.rims.step(c.v);
  }
  /** Something happened to the car: returns true when it backfired. */
  event(e) {
    if (e.type !== 'shift' || e.revs < JUICE.flame.minRevs) return false;
    this.flames.pop();
    return true;
  }
  free() {
    this.flames.free();
    this.rims.free();
    this.a.pitch = this.a.lift = 0;
    this.a.axles = null;
  }
}
