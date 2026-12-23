import * as THREE from 'three';
import { canvas, rng } from '../engine/util.js';
/* Burning road flares, and lines chalked on the floor. Every spark and every puff of smoke is worked out in the shader
   from the time alone, so a flare costs nothing on the processor and burns the same at any frame rate.              */
export const FLARE = {
  color: [0.5, 9, 1.6], // the burning tip
  smoke: { count: 26, phone: 14, life: 5, rise: 4.6, size: 1.5, density: 0.3 },
  sparks: 9,
  // where they lie: metres past the line, and out to the side. None is in the path of a tyre
  start: [
    [-38, -5.7], [-30, 5.8], [-22, -5.7], [-10, -5.7], [-3, -5.7], [3, -5.7], [9, -5.7], [15, -5.7],
    [1.2, 0], [5, 5.8], [12, 5.8],
  ],
  finish: [
    [-9, -5.7], [-5, -5.7], [-1, -5.7], [3, -5.7], [7, -5.7], [11, -5.7], [15, -5.7],
    [1.6, 0], [0, 11.6], [7, 11.6], [14, 11.6],
  ],
};
const HEAD = 'attribute vec3 aP;attribute float aS;uniform float uT;varying vec2 vU;varying float vA,vK;float h(float n){return fract(sin(n)*43758.5453);}',
  // a quad that always faces the camera
  FACE = 'vec4 m=modelViewMatrix*vec4(p,1.);float near=smoothstep(.8,2.8,-m.z);m.xy+=position.xy*z;vU=position.xy*2.;gl_Position=projectionMatrix*m;';
const KINDS = {
  // [vertex, fragment, additive]
  smoke: [
    `uniform vec3 uS;void main(){float q=h(aS*7.3),t=uT/uS.x+aS,k=fract(t),c=floor(t),
      a=h(aS+c*.37)*6.283;vec3 p=aP;
      p.y+=.15+uS.y*(1.-pow(1.-k,1.7));
      p.x+=(cos(a)*.75-.9)*k+sin(k*7.+a)*.22*k;p.z+=sin(a)*.95*k+cos(k*6.+a*2.)*.22*k;
      vec2 z=vec2(uS.z*(.16+1.5*pow(k,.75))*(.8+.4*q));${FACE}
      vA=smoothstep(0.,.07,k)*pow(1.-k,1.5)*near;vK=exp(-k*5.);}`,
    `uniform float uD;void main(){float r=dot(vU,vU);if(r>1.)discard;
      float n=.8+.2*sin(vU.x*5.+vK*30.)*sin(vU.y*4.+vA*9.),a=vA*uD*(1.-r)*(1.-r)*n;
      gl_FragColor=vec4(mix(vec3(.05,.115,.075),vec3(.2,2.3,.5),vK),a);}`,
    0,
  ],
  spark: [
    `void main(){float t=uT*(1.5+h(aS*3.1))+aS*9.,k=fract(t),c=floor(t),a=h(aS+c*.71)*6.283,s=.35+.8*h(aS*5.+c);
      vec3 p=aP+vec3(cos(a)*s*k,.1+1.9*s*k-1.7*k*k,sin(a)*s*k);vec2 z=vec2(.035);${FACE}vA=(1.-k)*near;vK=0.;}`,
    'uniform vec3 uC;void main(){float r=dot(vU,vU);gl_FragColor=vec4((uC+vec3(1.2))*vA*max(0.,1.-r),1.);}',
    1,
  ],
  flame: [
    `void main(){float f=.78+.22*sin(uT*31.+aS*50.)*sin(uT*19.+aS*23.);vec3 p=aP+vec3(0.,.17,0.);
      vec2 z=vec2(.5,.72)*(.85+.3*f);${FACE}vA=f*near;vK=aS;}`,
    `uniform vec3 uC;uniform float uT;void main(){float y=vU.y*.5+.5,
      w=abs(vU.x+.16*sin(y*9.-uT*23.+vK*40.)*y)/(.1+.5*(1.-y)),b=exp(-w*w*3.)*smoothstep(0.,.16,y)*(1.-smoothstep(.35,1.,y)),
      c=exp(-dot(vec2(vU.x,vU.y+.45),vec2(vU.x,vU.y+.45))*26.);
      gl_FragColor=vec4((uC*b*.8+(uC*.7+vec3(5.))*c)*vA,1.);}`,
    1,
  ],
  halo: [
    `void main(){float f=.86+.14*sin(uT*31.+aS*50.)*sin(uT*19.+aS*23.);vec3 p=aP+vec3(0.,.25,0.);vec2 z=vec2(3.4);${FACE}vA=f*near;vK=0.;}`,
    `uniform vec3 uC;void main(){float r=min(1.,dot(vU,vU));
      // gone where it would meet the floor, which has a glow of its own
      gl_FragColor=vec4(uC*.05*vA*(1.-r)*(1.-r)*(1.-r)*smoothstep(-.14,.35,vU.y),1.);}`,
    1,
  ],
  // the light it throws on the floor
  floor: [
    `void main(){vec3 p=aP;p.x+=position.x*7.;p.z-=position.y*7.;p.y=aP.y+.012;vA=.86+.14*sin(uT*31.+aS*50.)*sin(uT*19.+aS*23.);
      vK=0.;vU=position.xy*2.;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    'uniform vec3 uC;void main(){float r=min(1.,dot(vU,vU));gl_FragColor=vec4(uC*.034*vA*(1.-r)*(1.-r)/(1.+r*9.),1.);}',
    1,
  ],
};
const quad = new THREE.PlaneGeometry(1, 1);

export class Flares {
  /** @param at `(metres past the start, lateral, height) => Vector3` */
  constructor(at, length, phone) {
    this.group = new THREE.Group();
    this.time = { value: 0 };
    const C = FLARE.color,
      S = FLARE.smoke,
      U = {
        uT: this.time,
        uC: { value: new THREE.Color(...C) },
        uS: { value: new THREE.Vector3(S.life, S.rise, S.size) },
        uD: { value: S.density * (phone ? 1.5 : 1) },
      },
      mats = {};
    for (const [k, [v, f, add]] of Object.entries(KINDS))
      mats[k] = new THREE.ShaderMaterial({
        uniforms: U,
        vertexShader: HEAD + v,
        fragmentShader: 'varying vec2 vU;varying float vA,vK;' + f,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
      });
    const stick = new THREE.CylinderGeometry(0.022, 0.022, 0.3, 10).rotateZ(Math.PI / 2).translate(-0.15, 0.024, 0),
      paper = new THREE.MeshStandardMaterial({ color: 0xa3221c, roughness: 0.8 }),
      R = rng(77);
    this.lines = [0, length];
    for (const [from, list] of [
      [0, FLARE.start],
      [length, FLARE.finish],
    ]) {
      const spots = list.map(([s, l]) => at(from + s, l, 0)),
        ball = new THREE.Sphere(at(from, 3, 2), 48);
      for (const p of spots) {
        const m = new THREE.Mesh(stick, paper);
        m.position.copy(p);
        m.rotation.y = R() * 6.28;
        this.group.add(m);
      }
      for (const k in KINDS) {
        const n = k === 'smoke' ? (phone ? S.phone : S.count) : k === 'spark' ? FLARE.sparks : 1,
          P = [],
          seed = [];
        spots.forEach((p) => {
          const o = R();
          for (let i = 0; i < n; i++) {
            P.push(p.x, p.y, p.z);
            // evenly spread over a life, so the smoke never comes in gulps
            seed.push(o + i / n);
          }
        });
        const g = new THREE.InstancedBufferGeometry();
        g.index = quad.index;
        g.setAttribute('position', quad.attributes.position);
        g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(P), 3));
        g.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(seed), 1));
        g.instanceCount = seed.length;
        g.boundingSphere = ball;
        const m = new THREE.Mesh(g, mats[k]);
        m.renderOrder = { floor: 1, smoke: 5, halo: 6, flame: 7, spark: 7 }[k];
        this.group.add(m);
      }
    }
  }
  /** How bright the light of the flares is right now, around 1. */
  flicker() {
    const t = this.time.value;
    return 0.86 + 0.1 * Math.sin(t * 31) * Math.sin(t * 19) + 0.06 * Math.sin(t * 7.3);
  }
}

/* ---- chalk ---- */
// strokes of each letter on a grid 4 wide and 6 high, from the top left
const LETTERS = {
  F: [[4, 0, 0, 0, 0, 6], [0, 3, 3, 3]],
  I: [[2, 0, 2, 6]],
  N: [[0, 6, 0, 0, 4, 6, 4, 0]],
  S: [[4, 0.6, 2.6, 0, 0.8, 0.3, 0.2, 1.6, 1.2, 2.8, 3.2, 3.4, 3.9, 4.6, 3, 5.9, 1.2, 6, 0, 5.2]],
  H: [[0, 0, 0, 6], [4, 0, 4, 6], [0, 3, 4, 3]],
  T: [[0, 0, 4, 0], [2, 0, 2, 6]],
  A: [[0, 6, 2, 0, 4, 6], [0.8, 3.9, 3.2, 3.9]],
  R: [[0, 6, 0, 0, 2.8, 0.1, 3.8, 1.4, 2.8, 3, 0, 3.1], [1.6, 3.1, 4, 6]],
};
/**
 * A line across both lanes drawn by hand in chalk, with a word in front of it if there is one. Up in the picture is down the road.
 * `boxes` fills it with a rough checker, as finish lines have.
 */
export function chalkLine(word, boxes, w = 10.4, l = 5.2) {
  const K = 100,
    R = rng(word.length * 31 + 5),
    cv = canvas(w * K, l * K, (g, W, H) => {
      g.lineCap = 'round';
      const j = (k) => (R() - 0.5) * 2 * k,
        // one drag of the chalk: several thin, broken, slightly wandering lines
        drag = (x0, y0, x1, y1, wide = 11) => {
          const n = Math.max(2, Math.hypot(x1 - x0, y1 - y0) / 26);
          for (let k = 0; k < wide; k++) {
            const off = (k / (wide - 1) - 0.5) * wide * 1.25,
              le = Math.hypot(x1 - x0, y1 - y0) || 1,
              ox = (-(y1 - y0) / le) * off,
              oy = ((x1 - x0) / le) * off;
            g.strokeStyle = `rgba(244,246,240,${0.35 + R() * 0.5})`;
            g.lineWidth = 1 + R() * 1.6;
            g.beginPath();
            g.moveTo(x0 + ox + j(3), y0 + oy + j(3));
            for (let i = 1; i <= n; i++) {
              const x = x0 + ((x1 - x0) * i) / n + ox + j(1.4),
                y = y0 + ((y1 - y0) * i) / n + oy + j(1.4);
              if (R() < 0.12) g.moveTo(x, y);
              else g.lineTo(x, y);
            }
            g.stroke();
          }
        },
        near = H - 3.9 * K, // of the line, from the top
        deep = boxes ? 0.9 * K : 0;
      // nobody draws ten metres in one go: overlapping pieces, none quite straight
      for (const y of boxes ? [near, near - deep / 2, near - deep] : [near - 8, near - 22])
        for (let x = 12; x < W - 20; x += 165) drag(x + j(8), y + j(5), Math.min(W - 10, x + 185), y + j(5), 13);
      if (boxes) {
        const b = deep / 2;
        for (let i = 0; i * b < W - 20; i++)
          for (let q = 0; q < 2; q++) {
            if ((i + q) % 2) continue;
            const x = 10 + i * b,
              y = near - deep + q * b;
            // scribbled in, corner to corner
            for (let d = 5; d < b; d += 6) drag(Math.min(x + d, W - 12) + j(3), y + 3 + j(4), Math.min(x + d - 4, W - 12) + j(3), y + b - 3 + j(4), 4);
          }
      }
      const tall = 1.9 * K,
        u = tall / 6,
        step = 1.45 * K,
        x0 = W / 2 - (word.length * step) / 2 + 0.25 * K;
      [...word].forEach((c, i) => {
        const y0 = near + 0.75 * K + j(8),
          tilt = j(0.05);
        for (const s of LETTERS[c])
          for (let q = 0; q + 3 < s.length; q += 2) {
            const at = (a, b) => [x0 + i * step + a * 24 + (b - 3) * u * tilt, y0 + b * u];
            for (let r = 0; r < 2; r++) drag(...at(s[q], s[q + 1]), ...at(s[q + 2], s[q + 3]), 12);
          }
      });
      // the road's grain shows through
      g.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 15000; i++) {
        g.fillStyle = `rgba(0,0,0,${R() * 0.8})`;
        g.fillRect(R() * W, R() * H, 1 + R() * 3, 1 + R() * 3);
      }
    }),
    t = new THREE.CanvasTexture(cv);
  t.colorSpace = 'srgb';
  t.anisotropy = 8;
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: t,
      color: 0xc9d2c6,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    }),
  );
  m.renderOrder = 2;
  // from the line's near edge to the middle of the picture
  m.userData.mid = l / 2 - 3.9;
  return m;
}
