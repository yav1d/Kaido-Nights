import * as THREE from 'three';
import { rng, fbm, lerp, smooth, clamp } from '../engine/util.js';
import { textures, signTex, neonTex, boardTex, warnTex } from './env.js';
import { SCENES } from './maps.js';
const CH = 200,
  V3 = THREE.Vector3,
  W1 = [1, 1, 1],
  MOD = (s, m) => ((s % m) + m) % m;
let T;
class Geo {
  constructor() {
    this.p = [];
    this.n = [];
    this.u = [];
    this.c = [];
    this.r = [];
    this.i = [];
  }
  v(x, y, z, nx, ny, nz, u, v, c, s, l, h) {
    this.p.push(x, y, z);
    this.n.push(nx, ny, nz);
    this.u.push(u, v);
    this.c.push(c[0], c[1], c[2]);
    this.r.push(s, l, h);
    return this.p.length / 3 - 1;
  }
  build() {
    const g = new THREE.BufferGeometry(),
      f = (k, a, n) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
    f('position', this.p, 3);
    f('normal', this.n, 3);
    f('uv', this.u, 2);
    f('color', this.c, 3);
    f('road', this.r, 3);
    g.setIndex(this.i);
    g.computeBoundingSphere();
    return g;
  }
}
// Every static vertex carries a "road" attribute (distance in chunk, lateral, height):
// the shader draws lane paint, wear and street-lamp pools analytically from it.
const FRAG_HEAD = `varying vec3 vRoad;varying float vUp;uniform vec3 uLamp;uniform vec2 uLat;uniform float uH,uN,uLW,uOpp,uDes,uTwo;
float lampE(float lat){float ds=mod(vRoad.x+20.,40.)-20.,dl=vRoad.y-lat,dh=max(uH-vRoad.z,0.);float d2=ds*ds+dl*dl+dh*dh+.6;return pow(dh/sqrt(d2),1.6)/d2;}
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float band(float x,float w){float a=fwidth(x)+1e-4;return clamp((w*.5-abs(x))/a+.5,0.,1.)*min(1.,w/a);}
`;
const ROAD_MAP = `
vec2 ruv=vec2(vRoad.y,vRoad.x);vec3 t1=texture2D(map,ruv*.24).rgb,t2=texture2D(map,ruv*.053+.37).rgb;
float sideO=step(uOpp*.5,vRoad.y),lat=vRoad.y-sideO*uOpp,hw=uN*uLW*.5;
float base=mix(t1.r,t2.r,.4);vec3 col=vec3(base)*mix(.46,.5,uDes);
float ln=(lat+hw)/uLW,fl=fract(ln)-.5;float inL=step(0.,ln)*step(ln,uN);
float trk=exp(-pow(abs(abs(fl)*uLW-.78)/.3,2.))*inL;col*=1.-.17*trk;col*=1.-.16*exp(-pow(abs(fl)*uLW/.35,2.))*inL;
col*=.86+.28*vn(ruv*vec2(.35,.05));
col*=1.-.45*band(mod(vRoad.x+7.,50.)-25.,.05);
float crack=(1.-smoothstep(0.,.035,abs(vn(ruv*vec2(1.1,.55))-.5)))*smoothstep(.62,.74,vn(ruv*.11+4.));col*=1.-.5*crack;
col*=1.-.2*step(.93,h21(floor(vec2(ln,vRoad.x/10.))))*inL;
float mk=band(lat+hw,.2)+band(lat-hw,.2);
float sx=mod(vRoad.x,20.),ay=fwidth(vRoad.x)+1e-4,dsh=clamp((8.-sx)/ay+.5,0.,1.)*clamp(sx/ay+.5,0.,1.);
float lk=floor(ln+.5);if(lk>.5&&lk<uN-.5)mk+=band((ln-lk)*uLW,.16)*max(dsh,uTwo);
float wear=mix(.72,1.,smoothstep(.28,.5,vn(ruv*9.)+t1.r*.35-.1))*mix(.82,1.,vn(ruv*vec2(1.,.2)));
vec3 mc=uDes>.5&&abs(lat-hw)<.6&&sideO<.5?vec3(.78,.52,.1):vec3(.74,.74,.7);
if(uTwo>.5&&abs(lat)<.5)mc=vec3(.82,.5,.07);
mk=clamp(mk,0.,1.)*wear;col=mix(col,mc,mk);diffuseColor.rgb*=col;`;
export class World {
  constructor(scene, track, theme, id) {
    T = T || textures();
    this.scene = scene;
    this.tr = track;
    this.t = theme;
    this.id = id;
    this.chunks = new Map();
    this.group = new THREE.Group();
    scene.add(this.group);
    const t = theme;
    this.half = (t.lanes * t.lw) / 2;
    this.L = -this.half - t.shL;
    this.R = this.half + t.shR;
    this.med = id === 'sunset' ? 5 : id === 'tropic' ? 4 : 1.2;
    // a two-way road has no second carriageway
    this.opp = t.two || t.one ? 1e5 : this.R + this.med + t.shR + this.half;
    this.lampLat = this.L - 0.4;
    this.lampH = t.lampH || 9.2;
    this.U = {
      uLamp: { value: t.lampC.clone().multiplyScalar(t.lampI) },
      uLat: { value: new THREE.Vector2(this.lampLat + 2.4, this.opp + this.half + t.shL - 2) },
      uH: { value: this.lampH },
      uN: { value: t.lanes },
      uLW: { value: t.lw },
      uOpp: { value: this.opp },
      uDes: { value: id === 'canyon' ? 1 : 0 },
      uTwo: { value: t.two ? 1 : 0 },
    };
    const S = (o) => this.patch(new THREE.MeshStandardMaterial({ vertexColors: true, ...o })),
      m = (this.mat = {
        road: this.patch(
          new THREE.MeshStandardMaterial({
            map: T.asphalt,
            normalMap: T.asphaltN,
            normalScale: new THREE.Vector2(0.55, 0.55),
            roughness: 0.86,
            envMapIntensity: 0.8,
            vertexColors: true,
          }),
          true,
        ),
        conc: S({ map: T.concrete, roughness: 0.9 }),
        metal: S({ color: 0xb8bcc0, roughness: 0.42, metalness: 0.75 }),
        paint: S({ roughness: 0.6 }),
        ground: S({ map: id === 'canyon' ? T.sand : T.grass, roughness: 1 }),
        water: S({
          color: t.night ? 0x05080d : id === 'tropic' ? 0x0f8f9c : 0x2b3a47,
          roughness: id === 'tropic' ? 0.22 : 0.16,
          metalness: 0.1,
        }),
        glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
        sand: S({ map: T.sand, roughness: 1 }),
        frond: S({ map: T.frond, alphaTest: 0.4, side: 2, roughness: 0.8 }),
        leaf: S({ map: T.leaf, alphaTest: 0.45, side: 2, roughness: 1 }),
        cedar: S({ map: T.cedar, alphaTest: 0.45, side: 2, roughness: 1 }),
        bush: S({ map: T.bush, alphaTest: 0.4, side: 2, roughness: 1 }),
      });
    T.facade.forEach(
      (f, i) =>
        (m['f' + i] = S({
          map: f.map,
          emissiveMap: f.em,
          emissive: 0xffffff,
          emissiveIntensity: t.night ? 1.25 : 0.12,
          roughness: 0.55,
          metalness: 0.1,
        })),
    );
    for (let i = 0; i < 4; i++) {
      const x = signTex(i, id === 'canyon');
      m['s' + i] = S({ map: x, emissive: t.night ? 0xffffff : 0, emissiveMap: x, emissiveIntensity: 0.35, roughness: 0.5 });
    }
    if (t.one) {
      // a row of lamps over each half of the road
      this.U.uLat.value.set(-this.half / 2, this.half / 2);
      m.paint.roughness = 0.35;
    }
    if (t.flares) this.U.uLat.value.set(-3.5, t.lampLat);
    if (t.course) {
      const board = (k, x, glow) =>
        (m[k] = S({ map: x, emissive: 0xffffff, emissiveMap: x, emissiveIntensity: glow, roughness: 0.5, alphaTest: 0.5 }));
      track.lay.forks.forEach((f, i) => f.signs.forEach((x, j) => board('s' + (i * 2 + j), boardTex(x, j), 1.1)));
      if (id === 'golden') for (let i = 0; i < 4; i++) board('s' + i, signTex(i, 2), 0.1);
      if (!t.one)
        for (const k of ['hairpin', 's-bend', 'closing', 'compound'])
          for (const l of ['', 'L']) board('w_' + k + l, warnTex(k, l ? -1 : 1), 0.12);
    }
    if (t.sea !== undefined && id === 'golden') {
      // open water out to the horizon; it follows the player
      const g = new Geo();
      for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.v(x * 2600, 0, z * 2600, 0, 1, 0, 0, 0, W1, 0, -99, -99);
      g.i.push(0, 2, 1, 0, 3, 2);
      this.sea = new THREE.Mesh(g.build(), m.water);
      this.sea.position.y = t.sea;
      this.sea.frustumCulled = false;
      this.group.add(this.sea);
    }
    if (t.night)
      for (let i = 0; i < 6; i++)
        m['n' + i] = new THREE.MeshBasicMaterial({ map: neonTex(i), color: new THREE.Color(2.2, 2.2, 2.2) });
  }
  patch(m, road) {
    const U = this.U;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U);
      s.vertexShader =
        'attribute vec3 road;varying vec3 vRoad;varying float vUp;\n' +
        s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoad=road;vUp=normal.y;');
      let f = FRAG_HEAD + s.fragmentShader;
      // tree cards are lit as one round crown, not as flat planes
      if ((this.t.two || this.t.soft) && m.alphaTest)
        f = f.replace(
          '#include <normal_fragment_begin>',
          'vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;float faceDirection=1.;',
        );
      f = f.replace('#include <lights_fragment_begin>', () =>
        THREE.ShaderChunk.lights_fragment_begin.replaceAll('NUM_POINT_LIGHTS > 0', 'NUM_POINT_LIGHTS > 99'),
      );
      f = f.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
if(uLamp.r>0.&&vRoad.z>-2.){float nl=mix(.45,1.,clamp(vUp,0.,1.));totalEmissiveRadiance+=diffuseColor.rgb*uLamp*.32*nl*(lampE(uLat.x)+lampE(uLat.y));}`,
      );
      if (road)
        f = f
          .replace('#include <map_fragment>', ROAD_MAP)
          .replace(
            '#include <roughnessmap_fragment>',
            'float roughnessFactor=mix(roughness-.2*trk-.12*vn(vRoad.yx*vec2(.5,.13)),.55,mk);',
          );
      s.fragmentShader = f;
    };
    m.customProgramCacheKey = () => 'w' + (road ? 1 : 0) + ((this.t.two || this.t.soft) && m.alphaTest ? 't' : '');
    return m;
  }
  /* ---- builders, all relative to the chunk origin ---- */
  g(k) {
    return this.b[k] || (this.b[k] = new Geo());
  }
  P(s, l, h) {
    // on one side of a fork, when `side` says so
    if (this.side) {
      const f = this.tr.half(s, this.side);
      l += f.x;
      h += f.y;
    }
    return this.tr.pos(s, l, h, new V3()).sub(this.o);
  }
  ribbon(k, prof, s0, s1, st, { us = 0.25, vs = 0.25, c = W1 } = {}) {
    const g = this.g(k),
      n = Math.max(1, Math.round((s1 - s0) / st)),
      a = {},
      seg = [];
    let acc = 0;
    for (let i = 0; i < prof.length - 1; i++) {
      const p = prof[i],
        q = prof[i + 1],
        dl = q[0] - p[0],
        dh = q[1] - p[1],
        le = Math.hypot(dl, dh) || 1;
      seg.push([p, q, -dh / le, dl / le, acc, acc + le]);
      acc += le;
    }
    const F = [];
    for (let i = 0; i <= n; i++) {
      const s = lerp(s0, s1, i / n);
      this.tr.at(s, a);
      F.push([s, a.x - this.o.x, a.y - this.o.y, a.z - this.o.z, Math.cos(a.h), Math.sin(a.h)]);
    }
    for (const [p, q, nl, nh, u0, u1] of seg) {
      let base = -1;
      for (const [s, x, y, z, co, si] of F) {
        const r = s - this.s0;
        const i = g.v(x + co * p[0], y + p[1], z + si * p[0], co * nl, nh, si * nl, u0 * us, s * vs, c, r, p[0], p[1]);
        g.v(x + co * q[0], y + q[1], z + si * q[0], co * nl, nh, si * nl, u1 * us, s * vs, c, r, q[0], q[1]);
        if (base >= 0) g.i.push(base, base + 1, i + 1, base, i + 1, i);
        base = i;
      }
    }
  }
  box(k, s, l, h, w, ht, d, { c = W1, uv = 0, rot = 0, ou = 0, ov = 0, top = true } = {}) {
    const g = this.g(k),
      a = this.tr.at(s, {}),
      f = this.side ? this.tr.half(s, this.side) : null;
    if (f) {
      rot += Math.atan(f.dx);
      a.x += Math.cos(a.h) * f.x;
      a.z += Math.sin(a.h) * f.x;
      a.y += f.y;
    }
    const co = Math.cos(a.h + rot),
      si = Math.sin(a.h + rot),
      c0 = Math.cos(a.h),
      s0 = Math.sin(a.h),
      ox = a.x - this.o.x + c0 * l,
      oy = a.y - this.o.y + h,
      oz = a.z - this.o.z + s0 * l;
    const put = (x, y, z, nx, ny, nz, u, v) =>
      g.v(
        ox + co * x - si * z,
        oy + y,
        oz + si * x + co * z,
        co * nx - si * nz,
        ny,
        si * nx + co * nz,
        u,
        v,
        c,
        s - this.s0 - z,
        l + x,
        h + y,
      );
    for (const [n, t, dn, dt] of [
      [[1, 0, 0], [0, 0, -1], w, d],
      [[-1, 0, 0], [0, 0, 1], w, d],
      [[0, 0, 1], [1, 0, 0], d, w],
      [[0, 0, -1], [-1, 0, 0], d, w],
    ]) {
      const bx = (n[0] * dn) / 2,
        bz = (n[2] * dn) / 2,
        q = dt / 2,
        U = uv ? dt * uv : 1,
        V = uv ? ht * uv : 1;
      const i = put(bx - t[0] * q, 0, bz - t[2] * q, ...n, ou, ov);
      put(bx + t[0] * q, 0, bz + t[2] * q, ...n, ou + U, ov);
      put(bx + t[0] * q, ht, bz + t[2] * q, ...n, ou + U, ov + V);
      put(bx - t[0] * q, ht, bz - t[2] * q, ...n, ou, ov + V);
      g.i.push(i, i + 1, i + 2, i, i + 2, i + 3);
    }
    if (top)
      for (const y of [ht, 0]) {
        const n = y ? 1 : -1,
          i = put(-w / 2, y, d / 2, 0, n, 0, 0.01, 0.01);
        put(w / 2, y, d / 2, 0, n, 0, 0.011, 0.01);
        put(w / 2, y, -d / 2, 0, n, 0, 0.011, 0.011);
        put(-w / 2, y, -d / 2, 0, n, 0, 0.01, 0.011);
        y ? g.i.push(i, i + 1, i + 2, i, i + 2, i + 3) : g.i.push(i, i + 2, i + 1, i, i + 3, i + 2);
      }
  }
  rod(k, a, b, r0, r1 = r0, n = 6, c = W1) {
    const g = this.g(k),
      d = b.clone().sub(a).normalize(),
      x = new V3(Math.abs(d.y) > 0.9 ? 1 : 0, Math.abs(d.y) > 0.9 ? 0 : 1, 0).cross(d).normalize(),
      y = d.clone().cross(x);
    let p = -1;
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * 6.2832,
        cs = Math.cos(t),
        sn = Math.sin(t),
        nx = x.x * cs + y.x * sn,
        ny = x.y * cs + y.y * sn,
        nz = x.z * cs + y.z * sn;
      const q = g.v(a.x + nx * r0, a.y + ny * r0, a.z + nz * r0, nx, ny, nz, i / n, 0, c, 0, -99, 0);
      g.v(b.x + nx * r1, b.y + ny * r1, b.z + nz * r1, nx, ny, nz, i / n, 1, c, 0, -99, 0);
      if (p >= 0) g.i.push(p, q, q + 1, p, q + 1, p + 1);
      p = q;
    }
  }
  ball(p, r, c) {
    const g = this.g('glow'),
      b = g.p.length / 3;
    for (const q of [
      [r, 0, 0],
      [-r, 0, 0],
      [0, r, 0],
      [0, -r, 0],
      [0, 0, r],
      [0, 0, -r],
    ])
      g.v(p.x + q[0], p.y + q[1], p.z + q[2], 0, 1, 0, 0, 0, c, 0, 0, 0);
    for (const t of [
      [0, 2, 4],
      [4, 2, 1],
      [1, 2, 5],
      [5, 2, 0],
      [4, 3, 0],
      [1, 3, 4],
      [5, 3, 1],
      [0, 3, 5],
    ])
      g.i.push(b + t[0], b + t[1], b + t[2]);
  }
  card(k, s, l, h, w, ht, c, R) {
    const g = this.g(k),
      o = this.P(s, l, h),
      a0 = R() * 3;
    for (let i = 0; i < 3; i++) {
      const a = a0 + i * 1.047,
        dx = (Math.cos(a) * w) / 2,
        dz = (Math.sin(a) * w) / 2,
        b = g.v(o.x - dx, o.y, o.z - dz, 0, 1, 0, 0, 0, c, 0, -99, h);
      g.v(o.x + dx, o.y, o.z + dz, 0, 1, 0, 1, 0, c, 0, -99, h);
      g.v(o.x + dx, o.y + ht, o.z + dz, 0, 1, 0, 1, 1, c, 0, -99, h);
      g.v(o.x - dx, o.y + ht, o.z - dz, 0, 1, 0, 0, 1, c, 0, -99, h);
      g.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
  }
  rail(l, s0, s1, face, st = 4) {
    const p = [
      [0, 0.46],
      [0.05, 0.52],
      [0, 0.58],
      [0, 0.62],
      [0.05, 0.68],
      [0, 0.74],
    ].map(([a, h]) => [l + a * face, h]);
    if (face > 0) p.reverse();
    this.ribbon('metal', p, s0, s1, st);
    this.ribbon('metal', p.map((q) => [q[0] - 0.012 * face, q[1]]).reverse(), s0, s1, st < 4 ? st : 8);
    for (let s = s0 + 1; s < s1; s += 4) this.box('metal', s, l - 0.1 * face, -0.3, 0.1, 1.02, 0.12, { c: [0.8, 0.8, 0.8] });
  }
  lamp(s, l, dir, on) {
    const c = [0.42, 0.43, 0.45],
      H = this.lampH,
      a = this.P(s, l, 0),
      b = this.P(s, l, H - 0.6),
      d = this.P(s, l + dir * 1.1, H + 0.1),
      e = this.P(s, l + dir * 2.6, H + 0.15);
    this.rod('metal', a, b, 0.1, 0.06, 7, c);
    this.rod('metal', b, d, 0.055, 0.05, 6, c);
    this.rod('metal', d, e, 0.05, 0.05, 6, c);
    this.box('metal', s, l + dir * 2.7, H + 0.1, 0.95, 0.13, 0.32, { c });
    if (on) {
      const q = this.t.lampC;
      this.box('glow', s, l + dir * 2.7, H + 0.05, 0.75, 0.05, 0.24, { c: [q.r * 9, q.g * 9, q.b * 9] });
    }
  }
  gantry(s, i) {
    const c = [0.5, 0.52, 0.54],
      l = this.L - 0.7,
      r = this.R + 0.4;
    for (const x of [l, r]) this.box('metal', s, x, 0, 0.3, 8.2, 0.3, { c });
    for (const h of [6.9, 8]) this.box('metal', s, (l + r) / 2, h, r - l, 0.14, 0.14, { c });
    for (let x = l; x < r - 0.9; x += 1.1) this.rod('metal', this.P(s, x, 7), this.P(s, x + 1.1, 8.05), 0.035, 0.035, 5, c);
    const n = this.t.lanes > 3 ? 2 : 1;
    if (this.t.wrong) {
      // you only ever see the backs of these signs
      for (let k = 0; k < 2; k++) {
        const x = lerp(l, r, (k + 0.7) / 2.4);
        this.box('metal', s + 0.2, x, 5.7, 5.6, 2.8, 0.06, { c: [0.42, 0.43, 0.45] });
        for (const e of [-1.9, 0, 1.9]) this.box('metal', s + 0.12, x + e, 5.6, 0.1, 3, 0.1, { c });
      }
      return;
    }
    for (let k = 0; k < n; k++) this.sign('s' + ((i + k) % 4), s - 0.25, lerp(l, r, (k + 0.7) / (n + 0.4)), 5.7, 5.6, 2.8);
  }
  sign(k, s, l, h, w, ht) {
    const g = this.g(k),
      a = this.P(s, l - w / 2, h),
      b = this.P(s, l + w / 2, h),
      hh = this.tr.at(s, {}).h,
      nx = -Math.sin(hh),
      nz = Math.cos(hh);
    const i = g.v(a.x, a.y, a.z, nx, 0, nz, 0, 0, W1, 0, -99, h);
    g.v(b.x, b.y, b.z, nx, 0, nz, 1, 0, W1, 0, -99, h);
    g.v(b.x, b.y + ht, b.z, nx, 0, nz, 1, 1, W1, 0, -99, h);
    g.v(a.x, a.y + ht, a.z, nx, 0, nz, 0, 1, W1, 0, -99, h);
    g.i.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  overpass(s, h = 8) {
    const c = [0.82, 0.8, 0.78],
      w = 240;
    this.box('conc', s, 0, h, w, 1.5, 11, { c, uv: 0.12 });
    for (const e of [-5.3, 5.3]) this.box('conc', s + e, 0, h + 1.5, w, 1, 0.3, { c, uv: 0.2 });
    for (const x of [this.L - 5, this.opp + this.half + 6, this.L - 40, this.opp + 50])
      this.box('conc', s, x, -14, 2, h + 14, 5, { c: [0.7, 0.69, 0.67], uv: 0.14 });
  }
  ramp(s0, s1, l, hf) {
    const n = 8,
      c = [0.85, 0.82, 0.78];
    for (let i = 0; i < n; i++) {
      const a = lerp(s0, s1, i / n),
        b = lerp(s0, s1, (i + 1) / n),
        h0 = hf(a),
        h1 = hf(b),
        g = this.b;
      void g;
      this.slope(
        [
          [l - 5, -1.6],
          [l - 5.2, 1],
          [l - 4.9, 1],
          [l - 4.9, 0],
          [l + 4.9, 0],
          [l + 4.9, 1],
          [l + 5.2, 1],
          [l + 5, -1.6],
          [l - 5, -1.6],
        ],
        a,
        b,
        h0,
        h1,
        c,
      );
    }
    for (let s = s0 + 20; s < s1; s += 40) {
      const h = hf(s);
      this.box('conc', s, l, -20, 1.9, h + 18.4, 1.9, { c: [0.7, 0.68, 0.66], uv: 0.14 });
      this.box('conc', s, l, h - 2.9, 9, 1.4, 2.2, { c: [0.75, 0.73, 0.7], uv: 0.14 });
    }
  }
  slope(prof, a, b, h0, h1, c) {
    const g = this.g('conc'),
      th = this.tr.at((a + b) / 2, {}).h,
      co = Math.cos(th),
      si = Math.sin(th);
    let u = 0;
    for (let i = 0; i < prof.length - 1; i++) {
      const p = prof[i],
        q = prof[i + 1],
        dl = q[0] - p[0],
        dh = q[1] - p[1],
        le = Math.hypot(dl, dh),
        nl = -dh / le,
        nh = dl / le,
        idx = [];
      for (const [s, h] of [
        [a, h0],
        [b, h1],
      ])
        for (const [w, uu] of [
          [p, u],
          [q, u + le],
        ]) {
          const o = this.P(s, w[0], w[1] + h);
          idx.push(g.v(o.x, o.y, o.z, co * nl, nh, si * nl, uu * 0.14, s * 0.14, c, s - this.s0, w[0], w[1] + h));
        }
      g.i.push(idx[0], idx[1], idx[3], idx[0], idx[3], idx[2]);
      u += le;
    }
  }
  building(s, l, y, R, max) {
    const w = 14 + R() * 22,
      d = 14 + R() * 24,
      ht = 12 + R() * R() * max,
      k = 'f' + ((R() * 4) | 0),
      q = 0.75 + R() * 0.45,
      o = {
        c: [q * (0.95 + R() * 0.1), q, q * (0.95 + R() * 0.1)],
        uv: 1 / 25.6,
        ou: ((R() * 8) | 0) / 8,
        ov: ((R() * 8) | 0) / 8,
        rot: (R() - 0.5) * 0.5,
      };
    this.box(k, s, l, y, w, ht, d, o);
    if (R() < 0.5) this.box(k, s, l, y + ht, w * 0.55, 4 + R() * 9, d * 0.5, o);
    this.box('conc', s, l, y + ht, w * 0.25, 2.5, d * 0.2, { c: [0.5, 0.5, 0.52] });
    if (this.t.night) {
      if (ht > 45) for (const e of [-1, 1]) this.ball(this.P(s, l + e * w * 0.4, y + ht + 1.5), 0.45, [5, 0.25, 0.15]);
      if (R() < 0.28 && Math.abs(l) < 110) this.sign('n' + ((R() * 6) | 0), s - d / 2 - 5, l, y + ht * 0.55, 10, 5);
    }
  }
  /* ---- one 200 m chunk ---- */
  make(i) {
    const s0 = i * CH,
      s1 = s0 + CH,
      R = rng(i * 7919 + 13),
      t = this.t,
      id = this.id,
      { L, half, opp } = this;
    this.s0 = s0;
    this.b = {};
    this.o = this.tr.pos(s0, 0, 0, new V3());
    const c = { s0, s1, R, i, L, O: opp + half + t.shL, Rr: this.R, ol: opp - half - t.shR };
    // the tubes lay their own, as it splits
    if (!t.one)
      this.ribbon(
        'road',
        [
          [L, 0],
          [c.Rr, 0],
        ],
        s0,
        s1,
        t.course ? 2 : 4,
      );
    if (!t.two && !t.one)
      this.ribbon(
        'road',
        [
          [c.ol, 0],
          [c.O, 0],
        ],
        s0,
        s1,
        t.course ? 4 : 8,
      );
    SCENES[id] ? SCENES[id](this, c) : this[id](c);
    if (this.finish >= s0 && this.finish < s1 && !t.flares) this.gate(this.finish);
    const grp = new THREE.Group();
    for (const k in this.b) {
      const m = new THREE.Mesh(this.b[k].build(), this.mat[k]);
      m.receiveShadow = !/glow|water|^n/.test(k);
      m.castShadow = /conc|metal|leaf|frond|cedar|bush|paint/.test(k);
      grp.add(m);
    }
    grp.position.copy(this.o);
    this.group.add(grp);
    this.chunks.set(i, grp);
  }
  // drag strip: walls, a grandstand along the far side, floodlights and trees behind
  strip({ s0, s1, R, L, Rr }) {
    const wall = (p) => this.ribbon('conc', p, s0, s1, 20, { c: [0.85, 0.83, 0.8], us: 0.3, vs: 0.1 });
    wall([
      [L - 0.5, -0.5],
      [L - 0.4, 1.05],
      [L - 0.15, 1.05],
      [L, 0],
    ]);
    wall([
      [Rr, 0],
      [Rr + 0.15, 1.05],
      [Rr + 0.4, 1.05],
      [Rr + 0.5, -0.5],
    ]);
    for (const p of [
      [-420, L - 0.45],
      [Rr + 0.45, 420],
    ])
      this.ribbon(
        'ground',
        [
          [p[0], -0.06],
          [p[1], -0.06],
        ],
        s0,
        s1,
        20,
      );
    // painted panels along the wall: they streak past the side camera and show the speed
    const P = [
      [0.75, 0.08, 0.06],
      [0.85, 0.85, 0.82],
      [0.08, 0.16, 0.42],
      [0.85, 0.85, 0.82],
    ];
    for (let s = s0 + 5, i = 0; s < s1; s += 10, i++)
      this.box('paint', s, L - 0.08, 0.28, 0.06, 0.5, 6, { c: P[((i + s0 / 200) % 4) | 0] });
    for (let s = s0 + 20; s < s1; s += 50) {
      this.rod('metal', this.P(s, L - 3.2, 0), this.P(s, L - 3.2, 13), 0.16, 0.1, 6);
      this.box('metal', s, L - 3.1, 13, 0.3, 1.1, 3.4, { c: [0.3, 0.3, 0.32] });
      for (let k = -1; k < 2; k++) this.box('glow', s + k * 1.05, L - 2.93, 13.2, 0.06, 0.7, 0.85, { c: [2.6, 2.4, 2.1] });
    }
    const shirts = [
      [0.7, 0.12, 0.1],
      [0.85, 0.84, 0.8],
      [0.12, 0.2, 0.5],
      [0.08, 0.08, 0.1],
      [0.8, 0.6, 0.12],
      [0.2, 0.45, 0.28],
      [0.45, 0.45, 0.5],
    ];
    for (let b = s0 + 2; b < s1; b += 40) {
      if (b < 230 || b > 730) continue;
      for (let k = 0; k < 8; k++) {
        const l = L - 6 - k * 1.05,
          h = 0.5 + k * 0.55;
        this.box('conc', b + 18, l, 0, 1.05, h, 35, { c: [0.62, 0.62, 0.64] });
        for (let s = b + 1.2; s < b + 35; s += 0.85) {
          if (R() < 0.34) continue;
          const c = shirts[(R() * shirts.length) | 0],
            up = R() < 0.2 ? 0.3 : 0;
          this.box('paint', s + R() * 0.2, l, h, 0.3, 0.62 + up, 0.42, { c });
          const f = 0.35 + R() * 0.45;
          this.box('paint', s + R() * 0.1, l, h + 0.64 + up, 0.2, 0.24, 0.2, { c: [f, f * 0.76, f * 0.6] });
        }
      }
      this.box('metal', b + 18, L - 10, 7.6, 11, 0.25, 35, { c: [0.75, 0.75, 0.78] });
      for (const s of [b + 2, b + 18, b + 34]) this.rod('metal', this.P(s, L - 14.6, 0), this.P(s, L - 14.6, 7.7), 0.14, 0.14, 6);
    }
    for (let s = s0 + 3; s < s1; s += 7)
      for (const [a, z] of [
        [L - 24, 26],
        [Rr + 30, 40],
      ]) {
        const g = 0.65 + R() * 0.4,
          ht = 7 + R() * 5;
        this.tree('leaf', s + R() * 5, a - Math.sign(-a) * R() * z, -0.3, ht * 0.8, ht, [0.75 * g, 0.85 * g, 0.55 * g], R);
      }
  }
  midnight({ s0, s1, R, i, L, O, Rr, ol }) {
    const m = MOD(s0, 6000),
      bridge = m >= 1800 && m < 2800,
      tun = m >= 4000 && m < 4600,
      kk = this.tr.at(s0 + 100, {}).k;
    const bar = (l, f) =>
      this.ribbon(
        'conc',
        f > 0
          ? [
              [l - 0.28, -1.6],
              [l - 0.22, 1.05],
              [l, 1.05],
              [l + 0.1, 0.35],
              [l + 0.3, 0],
            ]
          : [
              [l - 0.3, 0],
              [l - 0.1, 0.35],
              [l, 1.05],
              [l + 0.22, 1.05],
              [l + 0.28, -1.6],
            ],
        s0,
        s1,
        5,
        { c: [0.8, 0.76, 0.7], us: 0.3, vs: 0.1 },
      );
    bar(L - 0.3, 1);
    bar(O + 0.3, -1);
    this.ribbon(
      'conc',
      [
        [Rr, 0],
        [Rr + 0.25, 0.35],
        [Rr + 0.45, 0.95],
        [ol - 0.45, 0.95],
        [ol - 0.25, 0.35],
        [ol, 0],
      ],
      s0,
      s1,
      5,
      { c: [0.75, 0.72, 0.68], vs: 0.1 },
    );
    this.ribbon(
      'conc',
      [
        [O + 0.6, -1.8],
        [L - 0.6, -1.8],
      ],
      s0,
      s1,
      20,
      { c: [0.6, 0.6, 0.6] },
    );
    if (!tun)
      for (let s = s0; s < s1; s += 40) {
        this.lamp(s, L - 0.4, 1, true);
        this.lamp(s, O + 0.4, -1, true);
      }
    for (let s = s0 + 2; s < s1; s += 10) this.box('glow', s, L - 0.08, 0.8, 0.05, 0.07, 0.1, { c: [3, 1.2, 0.1] });
    if (Math.abs(kk) > 0.0006 && !tun) {
      const out = kk > 0 ? -1 : 1;
      for (let s = s0 + 3; s < s1; s += 5) this.arrow(s, out < 0 ? L - 0.02 : Rr + 0.36, out);
    }
    if (tun) {
      const c = [0.66, 0.64, 0.6],
        x0 = L - 1.1,
        x1 = O + 1.1,
        mid = (Rr + ol) / 2;
      const vault = (a, b) => {
        const p = [
          [a, 0],
          [a, 3.6],
        ];
        for (let k = 0; k <= 8; k++) {
          const g = k / 8;
          p.push([lerp(a + 0.5, b - 0.5, g), 4.4 + 1.5 * Math.sin(Math.PI * g)]);
        }
        p.push([b, 3.6], [b, 0]);
        return p.reverse();
      };
      this.ribbon('conc', vault(x0, mid - 0.2), s0, s1, 8, { c, us: 0.2, vs: 0.1 });
      this.ribbon('conc', vault(mid + 0.2, x1), s0, s1, 8, { c, us: 0.2, vs: 0.1 });
      this.ribbon(
        'conc',
        [
          [x0 - 2, -2],
          [x0 - 2, 8],
          [x1 + 2, 8],
          [x1 + 2, -2],
        ],
        s0,
        s1,
        20,
        { c },
      );
      if (m === 4000 || m === 4400) {
        const s = m === 4000 ? s0 : s1 - 0.1;
        this.box('conc', s, (x0 + x1) / 2, 5.9, x1 - x0 + 6, 3, 0.8, { c: [0.8, 0.78, 0.74] });
        for (const x of [x0 - 1.6, x1 + 1.6]) this.box('conc', s, x, -2, 2.9, 9, 0.8, { c });
      }
      for (let s = s0 + 4; s < s1; s += 8)
        for (const x of [L + 0.4, Rr - 0.4, ol + 0.4, O - 0.4]) this.box('glow', s, x, 4.55, 0.2, 0.08, 4, { c: [8, 4.6, 1.7] });
    } else if (bridge) this.bridge(s0, s1, s0 - m + 1800, L - 2, O + 2);
    else {
      if (m % 1200 === 600) this.overpass(s0 + 110, 9);
      if (m % 1800 < 1000) this.ramp(s0, s1, L - 15, (s) => 2 + 7 * Math.sin((Math.PI * MOD(MOD(s, 6000), 1800)) / 1000) ** 2);
      if (i % 2) this.gantry(s0 + 60, i >> 1);
    }
    const y = -20 - this.o.y;
    this.ribbon(
      'water',
      [
        [-420, y],
        [420, y],
      ],
      s0,
      s1,
      50,
    );
    if (!bridge)
      for (let s = s0 + 8; s < s1; s += 26)
        for (const [a, b, h] of [
          [L - 72, L - 40, 60],
          [O + 28, O + 60, 70],
          [L - 200, L - 110, 150],
          [O + 90, O + 190, 150],
        ])
          if (R() < 0.86) this.building(s + R() * 14, lerp(a, b, R()), y, R, h);
    if (bridge)
      for (let k = 0; k < 26; k++)
        this.ball(
          this.P(s0 + R() * 200, (R() < 0.5 ? -1 : 1) * (80 + R() * 300) + 20, y + 1),
          0.5,
          R() < 0.6 ? [3, 2, 1] : [1, 2, 3.4],
        );
  }
  sunset({ s0, s1, R, i, L, O, Rr, ol }) {
    this.rail(L - 0.4, s0, s1, 1);
    this.rail(Rr + 0.5, s0, s1, -1);
    this.rail(ol - 0.5, s0, s1, 1);
    this.rail(O + 0.4, s0, s1, -1);
    const G = { us: 0.1, vs: 0.1 };
    this.ribbon(
      'ground',
      [
        [Rr, -0.02],
        [Rr + 1, 0.06],
        [ol - 1, 0.06],
        [ol, -0.02],
      ],
      s0,
      s1,
      10,
      { us: 0.16, vs: 0.16 },
    );
    this.ribbon(
      'ground',
      [
        [-400, -1],
        [L - 24, -0.5],
        [L - 1.5, 0.05],
        [L, -0.03],
      ],
      s0,
      s1,
      20,
      G,
    );
    this.ribbon(
      'ground',
      [
        [O, -0.03],
        [O + 1.5, 0.05],
        [O + 24, -0.5],
        [420, -1],
      ],
      s0,
      s1,
      20,
      G,
    );
    for (let s = s0; s < s1; s += 40) {
      this.lamp(s, L - 0.8, 1, false);
      this.lamp(s, O + 0.8, -1, false);
    }
    const wl = MOD(i, 7);
    if (wl < 4) {
      const l = O + 6;
      this.ribbon(
        'conc',
        [
          [l - 0.3, -1],
          [l - 0.2, 3.6],
          [l + 0.2, 3.6],
          [l + 0.3, -1],
        ],
        s0,
        s1,
        10,
        { c: [0.72, 0.66, 0.62], us: 0.15, vs: 0.1 },
      );
    }
    for (let s = s0 + 6; s < s1; s += 13) {
      if (R() < 0.8) {
        const l = L - 7 - R() * 12,
          z = 4 + R() * 4;
        this.rod('paint', this.P(s, l, -0.5), this.P(s, l, z * 0.5), 0.14, 0.09, 6, [0.16, 0.11, 0.08]);
        this.card('leaf', s, l, z * 0.2, z, z * 0.95, R() < 0.35 ? [1.5, 0.95, 0.5] : [0.85, 1, 0.7], R);
      }
      if (wl >= 4 && R() < 0.7) {
        const z = 3 + R() * 4;
        this.card('leaf', s + 4, O + 6 + R() * 10, -0.6, z, z, [0.95, 0.95, 0.65], R);
      }
    }
    const k = [0.4, 0.42, 0.44];
    for (let s = s0 + 25; s < s1; s += 50) {
      this.box('metal', s, L - 30, -1, 0.25, 9, 0.25, { c: k });
      this.box('metal', s, L - 27, 7, 6, 0.15, 0.15, { c: k });
    }
    for (const [x, h] of [
      [-25, 7],
      [-26.5, 7.4],
      [-29, 7.8],
    ])
      this.ribbon(
        'paint',
        [
          [L + x, h],
          [L + x + 0.05, h + 0.05],
          [L + x + 0.1, h],
        ],
        s0,
        s1,
        25,
        { c: [0.06, 0.06, 0.07] },
      );
    if (MOD(i, 5) === 3) this.overpass(s0 + 120, 8.4);
    if (i % 2) this.gantry(s0 + 50, i >> 1);
    if (MOD(i, 9) > 5) this.ramp(s0, s1, O + 20, (s) => 1 + 8 * Math.sin((Math.PI * (MOD(s / CH, 9) - 6)) / 3) ** 2);
    for (let s = s0 + 10; s < s1; s += 34)
      for (const [a, b, h] of [
        [L - 90, L - 52, 34],
        [O + 48, O + 80, 44],
        [L - 260, L - 130, 95],
        [O + 110, O + 260, 95],
      ])
        if (R() < 0.72) this.building(s + R() * 18, lerp(a, b, R()), -1.2, R, h);
  }
  canyon({ s0, s1, R, i, L, O, Rr, ol }) {
    const H = (s, l) => {
      const p = this.tr.pos(s, l, 0, new V3()),
        e = l < 0 ? L - 1.5 - l : l - O - 1.5,
        k = smooth(0, 70, e),
        n = fbm(p.x / 95 + 300, p.z / 95 + 3000, 4),
        big = fbm(p.x / 330 + 90, p.z / 330 + 900, 3);
      return (
        -0.05 +
        smooth(0, 9, e) * (fbm(p.x / 14 + 500, p.z / 14 + 5000, 3) - 0.5) * 1.6 +
        k * ((n - 0.42) * 26 + Math.max(0, big - 0.5) * 130 * smooth(40, 230, e))
      );
    };
    const lats = [0, 2, 5, 10, 18, 30, 46, 70, 105, 160, 240, 360],
      g = this.g('ground'),
      n = 20,
      m = lats.length;
    for (const sd of [-1, 1]) {
      const base = g.p.length / 3,
        ed = sd < 0 ? L : O;
      const Hg = (s, l) => {
        const d = Math.abs(l - ed),
          a = clamp((s - s0) / 10, 0, n - 0.001),
          a0 = a | 0;
        let b = 0;
        while (b < m - 2 && lats[b + 1] < d) b++;
        const t = clamp((d - lats[b]) / (lats[b + 1] - lats[b])),
          q = (i, j) => (j ? H(s0 + i * 10, ed + sd * lats[j]) : -0.03);
        return lerp(lerp(q(a0, b), q(a0, b + 1), t), lerp(q(a0 + 1, b), q(a0 + 1, b + 1), t), a - a0);
      };
      for (let a = 0; a <= n; a++) {
        const s = lerp(s0, s1, a / n),
          th = this.tr.at(s, {}).h,
          co = Math.cos(th),
          si = Math.sin(th);
        for (let b = 0; b < m; b++) {
          const l = ed + sd * lats[b],
            h = b ? H(s, l) : -0.03,
            p = this.P(s, l, h),
            e = 0.6,
            dl = (H(s, l + e) - H(s, l - e)) / (2 * e),
            ds = (H(s + e, l) - H(s - e, l)) / (2 * e),
            nn = new V3(-dl * co - ds * si, 1, -dl * si + ds * co).normalize(),
            st = clamp(1.45 - nn.y * 0.5 - 0.02 * h, 0.72, 1.1);
          g.v(p.x, p.y, p.z, nn.x, nn.y, nn.z, l * 0.09, s * 0.09, [st, st * 0.96, st * 0.9], s - s0, l, h);
        }
      }
      for (let a = 0; a < n; a++)
        for (let b = 0; b < m - 1; b++) {
          const q = base + a * m + b,
            r = q + m;
          sd > 0 ? g.i.push(q, q + 1, r + 1, q, r + 1, r) : g.i.push(q, r + 1, q + 1, q, r, r + 1);
        }
      for (let k = 0; k < 95; k++) {
        const s = s0 + R() * CH,
          l = ed + sd * (3 + R() ** 1.7 * 150),
          z = 0.7 + R() * 1.5,
          q = 0.75 + R() * 0.5;
        this.card('bush', s, l, Hg(s, l) - 0.1, z * 1.5, z, [q, q, q * 0.9], R);
      }
      for (let k = 0; k < 5; k++) {
        const s = s0 + R() * CH,
          l = ed + sd * (9 + R() * 90);
        this.cactus(s, l, Hg(s, l), R);
      }
      for (let k = 0; k < 9; k++) {
        const s = s0 + R() * CH,
          l = ed + sd * (7 + R() * 80);
        this.rock(s, l, Hg(s, l) - 0.2, 0.5 + R() * R() * 4, R);
      }
    }
    this.ribbon(
      'ground',
      [
        [Rr, -0.02],
        [(Rr + ol) / 2, 0.05],
        [ol, -0.02],
      ],
      s0,
      s1,
      10,
      { us: 0.09, vs: 0.09, c: [0.85, 0.8, 0.75] },
    );
    this.rail(L - 0.4, s0, s1, 1);
    this.rail(O + 0.4, s0, s1, -1);
    this.rail((Rr + ol) / 2, s0, s1, -1);
    if (i % 4 === 2) {
      const s = s0 + 80;
      for (const x of [L - 5.5, L - 2]) this.box('metal', s, x, -0.5, 0.18, 5, 0.18, { c: [0.5, 0.5, 0.5] });
      this.sign('s' + ((i >> 2) % 4), s - 0.2, L - 3.7, 2.6, 5, 2.5);
    }
    for (let s = s0 + 25; s < s1; s += 50) {
      const l = O + 30,
        h = H(s, l),
        c = [0.2, 0.14, 0.1];
      this.rod('paint', this.P(s, l, h - 1), this.P(s, l, h + 9), 0.16, 0.11, 6, c);
      this.box('paint', s, l, h + 8, 2.6, 0.14, 0.14, { c });
    }
  }
  // an expressway at dusk, driven against the flow: arrows, no-entry signs and sign backs all say turn around
  gyaku(c) {
    this.midnight(c);
    const { s0, s1, i, L, Rr } = c,
      tun = MOD(s0, 6000) >= 4000 && MOD(s0, 6000) < 4600,
      white = [0.78, 0.78, 0.74];
    for (let l = 0; l < this.t.lanes; l++) {
      const x = (l + 0.5) * this.t.lw - this.half,
        s = s0 + 50,
        g = this.g('paint');
      // painted arrow pointing at you
      this.box('paint', s + 1.6, x, 0.01, 0.16, 0.004, 3, { c: white });
      const b = g.p.length / 3;
      for (const [a, e] of [
        [s - 2.2, 0],
        [s + 0.2, -0.45],
        [s + 0.2, 0.45],
      ]) {
        const p = this.P(a, x + e, 0.016);
        g.v(p.x, p.y, p.z, 0, 1, 0, 0, 0, white, a - s0, x + e, 0);
      }
      g.i.push(b, b + 1, b + 2, b, b + 2, b + 1);
    }
    if (!tun && i % 2 === 0)
      for (const x of [L - 0.35, Rr + 0.6]) {
        const s = s0 + 140,
          p = this.P(s, x, 3.1),
          f = this.P(s - 1, x, 3.1)
            .sub(p)
            .normalize(),
          at = (k) => p.clone().addScaledVector(f, k);
        this.box('metal', s, x, 0.9, 0.08, 1.9, 0.08, { c: [0.6, 0.6, 0.6] });
        this.disc('paint', at(0.06), f, 0.62, [0.85, 0.85, 0.85]);
        this.disc('paint', at(0.075), f, 0.57, [0.75, 0.02, 0.03]);
        this.disc('glow', at(0.07), f, 0.6, [0.5, 0.02, 0.03]);
        this.box('glow', s - 0.1, x, 3.0, 0.86, 0.2, 0.02, { c: [0.95, 0.95, 0.95] });
      }
    for (let s = s0 + 20; s < s1; s += 40)
      for (const x of [L + 0.35, Rr - 0.35]) this.box('glow', s, x, 0.01, 0.1, 0.03, 0.1, { c: [2.4, 0.08, 0.05] });
  }
  // island coast road: palms, beach and sea on your side, jungle hillside across the median
  tropic({ s0, s1, R, i, L, O, Rr, ol }) {
    const a = {},
      W = this.t.sea,
      near = [];
    for (let s = Math.max(0, s0 - 260); s <= s1 + 260; s += 5) {
      this.tr.at(s, a);
      near.push([a.x, a.z, a.y]);
    }
    const road = (x, z) => {
        let m = 1e9,
          w = 0,
          y = 0;
        for (const q of near) {
          const d = (q[0] - x) ** 2 + (q[1] - z) ** 2,
            k = 1 / (d * d + 1);
          if (d < m) m = d;
          w += k;
          y += k * q[2];
        }
        return [Math.sqrt(m), y / w];
      },
      ground = (x, z, sd) => {
        const [d, y] = road(x, z),
          e = Math.max(0, d - (sd < 0 ? -L : O)),
          n = fbm(x / 34 + 400, z / 34 + 4000, 4) - 0.5;
        if (sd < 0)
          return lerp(y - 0.05, W - 2.5, smooth(4, 62 + n * 46, e)) + smooth(1, 6, e) * (1 - smooth(30, 60, e)) * n * 1.6;
        const b = fbm(x / 150 + 90, z / 150 + 900, 3) - 0.5;
        return (
          y -
          0.05 +
          smooth(1.5, 8, e) * 0.9 +
          Math.max(0, e - 9) * 0.5 * (1 - 0.5 * smooth(50, 170, e)) +
          smooth(5, 40, e) * (n * 12 + b * 40)
        );
      },
      lats = [0, 1.2, 3, 5.5, 9, 13, 18, 24, 31, 39, 48, 60, 80, 110, 150, 210],
      n = 25,
      o = this.o;
    for (const sd of [-1, 1]) {
      const ed = sd < 0 ? L : O,
        m = sd > 0 ? lats.length : 13,
        g = this.g(sd > 0 ? 'ground' : 'sand'),
        grid = [],
        base = g.p.length / 3;
      for (let k = 0; k <= n; k++) {
        const s = lerp(s0, s1, k / n);
        let stop = 0,
          last = null;
        for (let b = 0; b < m; b++) {
          const l = ed + sd * lats[b],
            cut = stop;
          if (!stop) {
            this.tr.at(s, a);
            const x = a.x + Math.cos(a.h) * l,
              z = a.z + Math.sin(a.h) * l,
              h = b ? ground(x, z, sd) : a.y - 0.03,
              e = 0.9,
              N = new V3(
                -(ground(x + e, z, sd) - ground(x - e, z, sd)) / (2 * e),
                1,
                -(ground(x, z + e, sd) - ground(x, z - e, sd)) / (2 * e),
              ).normalize(),
              // dry sand darkens where the waves reach it
              c = sd < 0 ? (h < W + 0.7 ? [0.78, 0.74, 0.68] : b < 2 ? [0.95, 0.95, 0.9] : [1.18, 1.16, 1.12]) : [0.62, 1.0, 0.5];
            last = [x, h, z, N, c, l];
            if (road(x, z)[0] < Math.abs(l) - 1.5) stop = 1;
          }
          const v = last;
          grid.push([v[0], v[1], v[2], cut]);
          g.v(v[0] - o.x, v[1] - o.y, v[2] - o.z, v[3].x, v[3].y, v[3].z, v[0] * 0.1, v[2] * 0.1, v[4], s - s0, v[5], 0);
        }
      }
      for (let k = 0; k < n; k++)
        for (let b = 0; b < m - 1; b++) {
          const q = base + k * m + b,
            r = q + m;
          sd > 0 ? g.i.push(q, q + 1, r + 1, q, r + 1, r) : g.i.push(q, r + 1, q + 1, q, r, r + 1);
        }
      // everything stands on the mesh itself
      const put = (d, fn) => {
        const s = s0 + R() * CH,
          r = clamp(((s - s0) / CH) * n, 0, n - 0.001),
          r0 = r | 0;
        let b = 0;
        while (b < m - 2 && lats[b + 1] < d) b++;
        const t = clamp((d - lats[b]) / (lats[b + 1] - lats[b])),
          q = (u, j) => grid[u * m + j],
          c = [q(r0, b), q(r0, b + 1), q(r0 + 1, b), q(r0 + 1, b + 1)];
        if (c.some((v) => v[3])) return;
        const h = lerp(lerp(c[0][1], c[1][1], t), lerp(c[2][1], c[3][1], t), r - r0);
        if (h > W + 0.6) fn(s, ed + sd * d, h - this.tr.at(s, a).y);
      };
      if (sd > 0) {
        for (let k = 0; k < 34; k++) put(4.5 + R() ** 1.4 * 60, (s, l, h) => this.palm(s, l, h, 6 + R() * 5, R));
        for (let k = 0; k < 130; k++)
          put(9 + R() ** 1.3 * 150, (s, l, h) => {
            const z = 5 + R() * 6,
              q = 0.75 + R() * 0.5;
            this.tree('leaf', s, l, h - z * 0.1, z * 1.25, z, [0.62 * q, 1.12 * q, 0.42 * q], R);
          });
        for (let k = 0; k < 120; k++)
          put(1.8 + R() ** 1.5 * 34, (s, l, h) => {
            const z = 0.7 + R() * 1.5,
              q = 0.8 + R() * 0.6,
              f = R();
            this.card(
              'bush',
              s,
              l,
              h - 0.1,
              z * 1.6,
              z,
              f < 0.14 ? [2.1 * q, 0.5 * q, 0.9 * q] : [0.6 * q, 1.25 * q, 0.45 * q],
              R,
            );
          });
      } else {
        for (let k = 0; k < 30; k++) put(3.5 + R() ** 1.3 * 34, (s, l, h) => this.palm(s, l, h, 6 + R() * 5, R));
        for (let k = 0; k < 34; k++)
          put(2 + R() * 16, (s, l, h) => {
            const z = 0.4 + R() * 0.7;
            this.card('bush', s, l, h - 0.08, z * 1.6, z, [0.9, 1.35, 0.6], R);
          });
        for (let k = 0; k < 9; k++)
          put(15 + R() * 22, (s, l, h) => {
            // beach umbrella and two loungers
            const c = [
              [0.85, 0.12, 0.1],
              [0.95, 0.75, 0.1],
              [0.08, 0.42, 0.62],
              [0.9, 0.9, 0.88],
            ][(R() * 4) | 0];
            this.rod('paint', this.P(s, l, h - 0.2), this.P(s, l, h + 2.3), 0.03, 0.03, 5, [0.85, 0.85, 0.82]);
            this.rod('paint', this.P(s, l, h + 1.95), this.P(s, l, h + 2.45), 1.35, 0.03, 8, c);
            for (const e of [-0.9, 0.9]) this.box('paint', s + e, l + 0.3, h + 0.25, 1.8, 0.07, 0.6, { c: [0.9, 0.88, 0.82] });
          });
        if (i % 3 === 1)
          put(16, (s, l, h) => {
            // thatched beach bar on stilts
            for (const x of [-2, 2])
              for (const z of [-1.6, 1.6])
                this.rod('paint', this.P(s + z, l + x, h - 1), this.P(s + z, l + x, h + 2.7), 0.09, 0.09, 6, [0.3, 0.2, 0.12]);
            this.box('paint', s, l, h + 0.3, 4.6, 0.14, 3.8, { c: [0.45, 0.31, 0.19] });
            this.box('paint', s, l - 1.9, h + 0.44, 0.3, 0.95, 3.4, { c: [0.5, 0.34, 0.2] });
            this.rod('paint', this.P(s, l, h + 2.5), this.P(s, l, h + 4.3), 3.6, 0.15, 10, [0.5, 0.4, 0.22]);
          });
        // surf: pale shallows and a line of foam where the beach meets the water
        for (const [w0, w1, lift, c] of [
          [-1, 17, 0.03, [0.2, 0.62, 0.6]],
          [-1.4, 1.6, 0.07, [0.95, 0.98, 0.97]],
        ]) {
          const f = this.g('paint');
          let prev = -1;
          for (let k = 0; k <= n; k++) {
            const row = k * m;
            let b = 0;
            while (b < m - 1 && grid[row + b + 1][1] > W) b++;
            if (b >= m - 1 || grid[row + b + 1][3]) {
              prev = -1;
              continue;
            }
            const p = grid[row + b],
              q = grid[row + b + 1],
              t = clamp((p[1] - W) / (p[1] - q[1])),
              s = lerp(s0, s1, k / n),
              l = L - lerp(lats[b], lats[b + 1], t) - Math.sin(s * 0.13) * 0.8,
              y = W - this.tr.at(s, a).y + lift,
              A = this.P(s, l - w0, y),
              B = this.P(s, l - w1, y),
              v = f.v(A.x, A.y, A.z, 0, 1, 0, 0, 0, c, 0, -99, 0);
            f.v(B.x, B.y, B.z, 0, 1, 0, 0, 0, c, 0, -99, 0);
            if (prev >= 0) f.i.push(prev, v + 1, prev + 1, prev, v, v + 1);
            prev = v;
          }
        }
      }
    }
    // sea stacks offshore
    if (i % 2)
      for (let k = 0; k < 2; k++) {
        const s = s0 + R() * CH,
          l = L - 130 - R() * 260,
          p = this.tr.pos(s, l, 0, new V3());
        if (road(p.x, p.z)[0] > 110) this.rock(s, l, W - this.tr.at(s, a).y - 1, 7 + R() * 14, R);
      }
    const y = W - this.o.y;
    {
      // the sea is one level sheet; neighbouring chunks overlap in the same plane
      const g = this.g('water'),
        b = g.p.length / 3;
      for (const [x, z] of [
        [-1500, -1500],
        [1500, -1500],
        [1500, 1500],
        [-1500, 1500],
      ])
        g.v(x, y, z, 0, 1, 0, 0, 0, W1, 0, -99, 0);
      g.i.push(b, b + 2, b + 1, b, b + 3, b + 2);
    }
    // planted median
    this.ribbon(
      'ground',
      [
        [Rr, -0.02],
        [Rr + 0.6, 0.14],
        [ol - 0.6, 0.14],
        [ol, -0.02],
      ],
      s0,
      s1,
      5,
      { us: 0.1, vs: 0.1, c: [0.65, 1.05, 0.5] },
    );
    for (let s = s0 + 12; s < s1; s += 25) {
      this.palm(s, (Rr + ol) / 2, 0.1, 6.5 + R() * 2, R);
      this.card('bush', s + 12, (Rr + ol) / 2, 0.05, 1.6, 0.9, [1.7, 0.5, 0.8], R);
    }
    this.rail(L - 0.5, s0, s1, 1);
    this.rail(O + 0.5, s0, s1, -1);
    for (let s = s0 + 6; s < s1; s += 12) {
      const k = this.tr.at(s, a).k;
      if (Math.abs(k) > 0.007) this.arrow(s, k > 0 ? L - 0.2 : Rr + 0.5, k > 0 ? -1 : 1);
    }
  }
  palm(s, l, h, z, R) {
    const a = R() * 6.28,
      lean = 0.08 + R() * 0.22,
      at = (t) => {
        const p = this.P(s, l, h - 0.3 + z * t);
        p.x += Math.cos(a) * lean * z * t * t;
        p.z += Math.sin(a) * lean * z * t * t;
        return p;
      };
    for (let k = 0; k < 4; k++)
      this.rod('paint', at(k / 4), at((k + 1) / 4), 0.2 - 0.025 * k, 0.175 - 0.025 * k, 6, [
        0.36 - 0.03 * (k % 2),
        0.29 - 0.03 * (k % 2),
        0.2,
      ]);
    const g = this.g('frond'),
      c = at(1),
      n = 11,
      a0 = R() * 6,
      len = 2.3 + z * 0.13;
    for (let f = 0; f < n; f++) {
      const t = a0 + (f / n) * 6.283 + R() * 0.3,
        up = f % 2 ? 0.75 : 0.3,
        dx = Math.cos(t),
        dz = Math.sin(t),
        q = 0.8 + R() * 0.4,
        col = [0.8 * q, 1.05 * q, 0.6 * q];
      let prev = -1;
      for (let k = 0; k <= 4; k++) {
        const e = k / 4,
          r = len * e * (1 - 0.12 * e),
          y = len * (up * e - (0.75 + up * 0.5) * e * e),
          w = 0.55;
        const v = g.v(
          c.x + dx * r - dz * w,
          c.y + y - 0.12,
          c.z + dz * r + dx * w,
          dx * 0.4,
          0.85,
          dz * 0.4,
          e,
          0,
          col,
          0,
          -99,
          0,
        );
        g.v(c.x + dx * r + dz * w, c.y + y - 0.12, c.z + dz * r - dx * w, dx * 0.4, 0.85, dz * 0.4, e, 1, col, 0, -99, 0);
        if (prev >= 0) g.i.push(prev, prev + 1, v + 1, prev, v + 1, v);
        prev = v;
      }
    }
  }
  // mountain pass: the hill climbs on the left and falls away on the right
  touge({ s0, s1, R, i, L, Rr }) {
    const a = {},
      near = [];
    for (let s = Math.max(0, s0 - 260); s <= s1 + 260; s += 4) {
      this.tr.at(s, a);
      near.push([a.x, a.z, a.y]);
    }
    // distance to the closest bit of road, and the road height there (smoothly blended between bends)
    const road = (x, z) => {
        let m = 1e9,
          w = 0,
          y = 0;
        for (const q of near) {
          const d = (q[0] - x) ** 2 + (q[1] - z) ** 2,
            k = 1 / (d * d + 1);
          if (d < m) m = d;
          w += k;
          y += k * q[2];
        }
        return [Math.sqrt(m), y / w];
      },
      ground = (x, z, sd) => {
        const [d, y] = road(x, z),
          e = Math.max(0, d - (sd < 0 ? -L : Rr)),
          n = fbm(x / 38 + 400, z / 38 + 4000, 4) - 0.5,
          b = fbm(x / 170 + 90, z / 170 + 900, 3) - 0.5,
          f = fbm(x / 7 + 700, z / 7 + 7000, 2) - 0.5;
        return (
          y -
          0.06 +
          (sd < 0
            ? // cut bank, then a wooded slope
              smooth(0.8, 6, e) * 2.2 +
              Math.max(0, e - 3) * 0.62 * (1 - 0.35 * smooth(40, 160, e)) +
              smooth(4, 30, e) * (n * 13 + b * 34)
            : // narrow verge, then the valley, rising again far away
              -0.66 * Math.max(0, Math.min(e, 85) - 1.6) + smooth(4, 30, e) * (n * 12 + b * 26) + smooth(110, 260, e) * 70) +
          smooth(0.6, 5, e) * f * 0.7
        );
      },
      at = (s, l) => {
        this.tr.at(s, a);
        const x = a.x + Math.cos(a.h) * l,
          z = a.z + Math.sin(a.h) * l;
        return [x, z];
      },
      lats = [0, 1, 2.4, 4.2, 6.5, 9.5, 13.5, 19, 26, 35, 46, 60, 80, 108, 150, 215],
      n = 25,
      m = lats.length,
      g = this.g('ground'),
      o = this.o;
    for (const sd of [-1, 1]) {
      const ed = sd < 0 ? L : Rr,
        grid = [],
        base = g.p.length / 3;
      for (let k = 0; k <= n; k++) {
        const s = lerp(s0, s1, k / n);
        let stop = 0,
          last = null;
        for (let b = 0; b < m; b++) {
          const l = ed + sd * lats[b];
          let v = last;
          const cut = stop;
          if (!stop) {
            const [x, z] = at(s, l),
              h = b ? ground(x, z, sd) : this.tr.at(s, a).y - 0.03,
              e = 0.8,
              dx = (ground(x + e, z, sd) - ground(x - e, z, sd)) / (2 * e),
              dz = (ground(x, z + e, sd) - ground(x, z - e, sd)) / (2 * e),
              N = new V3(-dx, 1, -dz).normalize(),
              // steep faces show earth, flatter ground is mossy
              q = clamp((1 - N.y) * 2.2),
              c = [lerp(0.62, 0.66, q), lerp(0.7, 0.56, q), lerp(0.42, 0.42, q)];
            v = last = [x, h, z, N, c, l];
            // past the halfway line to the next bend, that bend's own ground takes over
            if (road(x, z)[0] < Math.abs(l) - 1.5) stop = 1;
          }
          grid.push([v[0], v[1], v[2], 0, 0, 0, cut]);
          g.v(v[0] - o.x, v[1] - o.y, v[2] - o.z, v[3].x, v[3].y, v[3].z, v[0] * 0.11, v[2] * 0.11, v[4], s - s0, v[5], 0);
        }
      }
      for (let k = 0; k < n; k++)
        for (let b = 0; b < m - 1; b++) {
          const q = base + k * m + b,
            r = q + m;
          sd > 0 ? g.i.push(q, q + 1, r + 1, q, r + 1, r) : g.i.push(q, r + 1, q + 1, q, r, r + 1);
        }
      // everything that grows stands on the mesh itself, so nothing floats
      const put = (d, fn) => {
        const s = s0 + R() * CH,
          r = clamp(((s - s0) / CH) * n, 0, n - 0.001),
          r0 = r | 0;
        let b = 0;
        while (b < m - 2 && lats[b + 1] < d) b++;
        const t = clamp((d - lats[b]) / (lats[b + 1] - lats[b])),
          q = (i, j) => grid[i * m + j],
          c = [q(r0, b), q(r0, b + 1), q(r0 + 1, b), q(r0 + 1, b + 1)];
        if (c.some((v) => v[6])) return;
        const h = lerp(lerp(c[0][1], c[1][1], t), lerp(c[2][1], c[3][1], t), r - r0);
        fn(s, ed + sd * d, h - this.tr.at(s, a).y);
      };
      for (let k = 0; k < 210; k++) {
        const far = k > 110;
        put((sd < 0 ? 5.5 : 4) + (far ? 25 + R() * 150 : R() ** 1.5 * 60), (s, l, h) => {
          const t = R(),
            q = 0.8 + R() * 0.45;
          if (t < 0.68 || far) {
            const z = 10 + R() * 9;
            this.tree('cedar', s, l, h - 0.5, z * 0.46, z, far && t > 0.8 ? [1.9 * q, 1.0 * q, 0.5 * q] : [q, q, q], R);
          } else {
            const z = 5.5 + R() * 4.5,
              c = t < 0.8 ? [1.9 * q, 0.95 * q, 0.35 * q] : t < 0.9 ? [1.9 * q, 0.5 * q, 0.3 * q] : [1.7 * q, 1.45 * q, 0.5 * q];
            this.rod('paint', this.P(s, l, h - 0.6), this.P(s, l, h + z * 0.6), 0.15, 0.07, 5, [0.17, 0.13, 0.1]);
            this.tree('leaf', s, l, h + z * 0.22, z * 0.95, z * 0.85, c, R);
          }
        });
      }
      for (let k = 0; k < 110; k++)
        put(1.6 + R() ** 1.8 * 30, (s, l, h) => {
          const z = 0.5 + R() * 1.1,
            q = 0.7 + R() * 0.5;
          this.card('bush', s, l, h - 0.12, z * 1.6, z, [q * 0.85, q, q * 0.55], R);
        });
      for (let k = 0; k < 6; k++) put(3 + R() * 30, (s, l, h) => this.rock(s, l, h - 0.25, 0.4 + R() * R() * 2.2, R));
    }
    // guardrail along the drop, retaining wall against the hill
    this.rail(Rr + 0.45, s0, s1, -1);
    if (MOD(i, 5) < 3)
      this.ribbon(
        'conc',
        [
          [L - 2.4, 2.9],
          [L - 1.15, 2.8],
          [L - 0.75, -0.2],
        ],
        s0,
        s1,
        4,
        { c: [0.62, 0.64, 0.6], us: 0.22, vs: 0.22 },
      );
    // gutter
    this.ribbon(
      'conc',
      [
        [L - 0.75, 0.02],
        [L - 0.1, 0.02],
      ],
      s0,
      s1,
      4,
      { c: [0.5, 0.5, 0.48], us: 0.3, vs: 0.1 },
    );
    for (let s = s0 + 6; s < s1; s += 12) {
      const k = this.tr.at(s, a).k;
      // chevrons on the outside of every tight bend
      if (Math.abs(k) > 0.0075) {
        const out = k > 0 ? -1 : 1;
        this.arrow(s, out < 0 ? L - 0.66 : Rr + 0.34, out);
      } else {
        this.box('paint', s, Rr + 0.3, 0, 0.09, 0.85, 0.09, { c: [0.85, 0.85, 0.82] });
        this.box('glow', s - 0.05, Rr + 0.3, 0.68, 0.07, 0.07, 0.03, { c: [1.5, 0.55, 0.08] });
      }
    }
    // convex mirrors where the road bends away
    for (let s = s0 + 20; s < s1; s += 20) {
      const k0 = Math.abs(this.tr.at(s - 20, a).k),
        k1 = this.tr.at(s, a).k,
        k2 = Math.abs(this.tr.at(s + 20, a).k);
      if (Math.abs(k1) < 0.009 || Math.abs(k1) < k0 || Math.abs(k1) < k2) continue;
      const l = k1 > 0 ? L - 1 : Rr + 1,
        c = [0.85, 0.3, 0.03],
        h = k1 > 0 && MOD(i, 5) < 3 ? 2.6 : -0.3;
      this.rod('paint', this.P(s, l, h), this.P(s, l, 3.9), 0.05, 0.05, 7, c);
      const p = this.P(s, l, 3.6),
        f = this.P(s - 1, l - Math.sign(l) * 0.5, 3.5)
          .sub(p)
          .normalize();
      this.rod('paint', p.clone().addScaledVector(f, 0.02), p.clone().addScaledVector(f, 0.08), 0.5, 0.5, 20, c);
      this.disc('metal', p.clone().addScaledVector(f, 0.1), f, 0.44, [0.95, 1, 1.05]);
      this.disc('paint', p, f.clone().negate(), 0.5, c);
    }
    // power line through the trees
    for (let s = s0 + 30; s < s1; s += 50)
      this.rod('paint', this.P(s, L - 3.4, 0), this.P(s, L - 3.4, 8.6), 0.13, 0.1, 6, [0.36, 0.35, 0.33]);
    for (const h of [8, 8.4])
      this.ribbon(
        'paint',
        [
          [L - 3.45, h],
          [L - 3.4, h + 0.04],
          [L - 3.35, h],
        ],
        s0,
        s1,
        10,
        { c: [0.05, 0.05, 0.06] },
      );
  }
  // crossed cards with outward normals, so light wraps around the crown
  tree(k, s, l, h, w, ht, c, R) {
    const g = this.g(k),
      o = this.P(s, l, h),
      a0 = R() * 3;
    for (let i = 0; i < 3; i++) {
      const a = a0 + i * 1.047,
        x = Math.cos(a),
        z = Math.sin(a),
        e = w / 2,
        d = [c[0] * 0.62, c[1] * 0.62, c[2] * 0.62],
        b = g.v(o.x - x * e, o.y, o.z - z * e, -x * 0.9, 0.35, -z * 0.9, 0, 0, d, 0, -99, h);
      g.v(o.x + x * e, o.y, o.z + z * e, x * 0.9, 0.35, z * 0.9, 1, 0, d, 0, -99, h);
      g.v(o.x + x * e, o.y + ht, o.z + z * e, x * 0.6, 0.8, z * 0.6, 1, 1, c, 0, -99, h);
      g.v(o.x - x * e, o.y + ht, o.z - z * e, -x * 0.6, 0.8, -z * 0.6, 0, 1, c, 0, -99, h);
      g.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
  }
  disc(k, p, n, r, c) {
    const g = this.g(k),
      x = new V3(0, 1, 0).cross(n).normalize(),
      y = n.clone().cross(x),
      b = g.v(p.x, p.y, p.z, n.x, n.y, n.z, 0.5, 0.5, c, 0, -99, 0);
    for (let i = 0; i <= 24; i++) {
      const t = (i / 24) * 6.2832,
        q = p
          .clone()
          .addScaledVector(x, Math.cos(t) * r)
          .addScaledVector(y, Math.sin(t) * r);
      g.v(q.x, q.y, q.z, n.x, n.y, n.z, 0, 0, c, 0, -99, 0);
      if (i) g.i.push(b, b + i, b + i + 1);
    }
  }
  arrow(s, l, out) {
    // red and cream curve chevrons, pointing along the turn
    const g = this.g('paint'),
      f = out < 0 ? 1 : -1,
      y0 = 0.2,
      y1 = 0.92,
      n = this.P(s, l + f, 0).sub(this.P(s, l, 0));
    const quad = (A, c) => {
      const o = g.p.length / 3;
      for (const p of A) g.v(p.x, p.y, p.z, n.x, n.y, n.z, 0, 0, c, s - this.s0, l, 0.5);
      g.i.push(o, o + 1, o + 2, o, o + 2, o + 3, o, o + 2, o + 1, o, o + 3, o + 2);
    };
    // round a tight bend a flat board bulges past the arrow painted on it
    const x = l + (0.13 + 6.5 * Math.abs(this.tr.at(s, {}).k)) * f,
      ym = (y0 + y1) / 2,
      red = [0.6, 0.03, 0.03];
    quad(
      [
        this.P(s - 2.45, l + 0.1 * f, y0 - 0.06),
        this.P(s + 2.45, l + 0.1 * f, y0 - 0.06),
        this.P(s + 2.45, l + 0.1 * f, y1 + 0.06),
        this.P(s - 2.45, l + 0.1 * f, y1 + 0.06),
      ],
      [0.82, 0.8, 0.74],
    );
    quad([this.P(s - 1.6, x, y0), this.P(s + 0.1, x, y0), this.P(s + 1.5, x, ym), this.P(s - 0.2, x, ym)], red);
    quad([this.P(s - 0.2, x, ym), this.P(s + 1.5, x, ym), this.P(s + 0.1, x, y1), this.P(s - 1.6, x, y1)], red);
  }
  cactus(s, l, h, R) {
    const c = [0.2, 0.3, 0.14],
      z = 2.4 + R() * 2.6,
      p = (x, y) => this.P(s, l + x, h + y),
      r = 0.2 + z * 0.02;
    this.rod('paint', p(0, -0.2), p(0, z), r, r * 0.85, 9, c);
    this.rod('paint', p(0, z), p(0, z + 0.22), r * 0.85, 0.04, 9, c);
    for (const d of [-1, 1])
      if (R() < 0.8) {
        const y = z * (0.35 + R() * 0.25),
          e = 0.7 + R() * 0.4,
          u = z * (0.25 + R() * 0.2);
        this.rod('paint', p(0, y), p(d * e, y + 0.15), 0.13, 0.14, 7, c);
        this.rod('paint', p(d * e, y + 0.1), p(d * e, y + u), 0.15, 0.13, 7, c);
        this.rod('paint', p(d * e, y + u), p(d * e, y + u + 0.15), 0.13, 0.03, 7, c);
      }
  }
  rock(s, l, h, z, R) {
    const g = this.g('ground'),
      o = this.P(s, l, h),
      a = new THREE.IcosahedronGeometry(1, 1).attributes.position,
      sd = R() * 99 + 9,
      ps = [];
    for (let i = 0; i < a.count; i++) {
      const x = a.getX(i),
        y = a.getY(i),
        w = a.getZ(i),
        k = 0.65 + 0.7 * fbm(x * 1.3 + sd, y * 1.3 + w * 1.7 + sd, 2);
      ps.push(new V3(x * k * z, y * k * z * 0.75, w * k * z * 0.9));
    }
    for (let i = 0; i < ps.length; i += 3) {
      const n = ps[i + 1]
          .clone()
          .sub(ps[i])
          .cross(ps[i + 2].clone().sub(ps[i]))
          .normalize(),
        b = g.p.length / 3;
      for (let j = 0; j < 3; j++) {
        const p = ps[i + j];
        g.v(o.x + p.x, o.y + p.y, o.z + p.z, n.x, n.y, n.z, p.x * 0.2, (p.y + p.z) * 0.2, [0.72, 0.58, 0.48], 0, -99, 0);
      }
      g.i.push(b, b + 1, b + 2);
    }
  }
  bridge(s0, s1, b0, l, r) {
    const t1 = b0 + 250,
      t2 = b0 + 750,
      TH = 70;
    const cab = (s) => {
      if (s < t1) return lerp(2, TH, clamp((s - b0) / 250) ** 1.35);
      if (s > t2) return lerp(2, TH, clamp((b0 + 1000 - s) / 250) ** 1.35);
      const q = (s - (t1 + t2) / 2) / 250;
      return 5 + (TH - 5) * q * q;
    };
    for (const x of [l, r])
      for (let s = s0; s < s1; s += 10) {
        this.rod('metal', this.P(s, x, cab(s)), this.P(s + 10, x, cab(s + 10)), 0.28, 0.28, 6, [0.8, 0.8, 0.8]);
        this.ball(this.P(s + 5, x, cab(s + 5) + 0.5), 0.4, [7, 6.6, 5.6]);
        if (cab(s) > 6) this.rod('metal', this.P(s, x, 0), this.P(s, x, cab(s)), 0.05, 0.05, 4, [0.6, 0.6, 0.6]);
      }
    for (const t of [t1, t2])
      if (t >= s0 && t < s1) {
        const g = this.g('glow'),
          a = this.tr.at(t, {}),
          grad = (h) => {
            const q = smooth(0.2, 0.85, clamp(h / TH));
            return [lerp(1.3, 1.5, q), lerp(1.05, 0.22, q), lerp(0.1, 0.17, q)];
          };
        const leg = (x, w, h0, h1, d) => {
          const N = 12;
          for (let k = 0; k < N; k++) {
            const y0 = lerp(h0, h1, k / N),
              n0 = g.p.length / 3;
            this.box('glow', t, x, y0, w, (h1 - h0) / N + 0.01, d, { c: grad(y0 + 3), top: k === N - 1 || k === 0 });
            for (let v = n0; v < g.p.length / 3; v++) {
              const f = Math.abs(g.n[v * 3 + 2] * Math.cos(a.h) - g.n[v * 3] * Math.sin(a.h)) > 0.7 ? 1 : 0.5;
              for (let e = 0; e < 3; e++) g.c[v * 3 + e] *= f;
            }
          }
        };
        leg(l - 0.5, 4, -30, TH + 3, 5);
        leg(r + 0.5, 4, -30, TH + 3, 5);
        leg((l + r) / 2, r - l - 3, TH - 9, TH + 3, 4.6);
        leg((l + r) / 2, r - l - 3, TH - 11, TH - 9, 3);
        leg((l + r) / 2, r - l - 2, -6, -2.5, 4);
        for (const x of [l, r]) this.ball(this.P(t, x, TH + 5), 0.8, [9, 0.4, 0.3]);
      }
  }
  gate(s) {
    const c = [0.06, 0.06, 0.07],
      w = this.R - this.L;
    for (const x of [this.L - 0.6, this.R + 0.35]) this.box('metal', s, x, 0, 0.5, 7.6, 0.5, { c });
    this.box('metal', s, (this.L + this.R) / 2, 6.2, w + 1.4, 1.5, 0.5, { c });
    for (let i = 0; i < Math.floor(w / 0.6); i++)
      for (let j = 0; j < 2; j++) {
        const k = (i + j) % 2;
        this.box('glow', s - 0.28, this.L + 0.3 + i * 0.6, 6.35 + j * 0.6, 0.6, 0.6, 0.04, {
          c: k ? [1.4, 1.4, 1.4] : [0.02, 0.02, 0.02],
        });
        this.box('glow', s - j * 0.6, this.L + 0.3 + i * 0.6, 0.012, 0.6, 0.004, 0.6, {
          c: k ? [0.5, 0.5, 0.5] : [0.01, 0.01, 0.01],
        });
      }
  }
  update(s, max = 1) {
    // on a pass the road just driven is still in sight below
    const a = Math.max(0, Math.floor((s - (this.t.keep || 260)) / CH)),
      b = Math.floor((s + (this.t.ahead || 1500)) / CH);
    if (this.sea) {
      const p = this.tr.at(s, this._s || (this._s = {}));
      this.sea.position.x = p.x;
      this.sea.position.z = p.z;
    }
    for (const [k, g] of this.chunks)
      if (k < a || k > b) {
        g.traverse((o) => o.geometry?.dispose());
        this.group.remove(g);
        this.chunks.delete(k);
      }
    for (let i = a; i <= b && max > 0; i++)
      if (!this.chunks.has(i)) {
        this.make(i);
        max--;
      }
  }
  dispose() {
    this.sea?.geometry.dispose();
    for (const g of this.chunks.values()) g.traverse((o) => o.geometry?.dispose());
    this.chunks.clear();
    this.scene.remove(this.group);
    for (const k in this.mat) this.mat[k].dispose();
  }
}
