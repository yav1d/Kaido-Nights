import * as THREE from 'three';
import { mergeGeometries as mergeRaw } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { apertaParts } from './aperta.js';
import { makeShell, split, toGeo, toWalls, castY, castZ, sdPoly, facet } from './shell.js';
import { canvas, lerp, smooth } from '../engine/util.js';
import { plateTexture, plateSize } from './plates.js';
import { RACERS, scanRacer, scanBody, scanSide, scanWheel, scanRim } from './scan.js';
import { masuParts } from './masu.js';
import { buildCabin, rollHoop, buildHelmet, cabinMats } from './cabin.js';
const V3 = THREE.Vector3;
// weld identical vertices so the GPU shades each one once
function weld(g) {
  const at = Object.values(g.attributes),
    n = at[0].count,
    H = 1 << Math.ceil(Math.log2(n * 2 + 2)),
    T = new Int32Array(H).fill(-1),
    idx = new Uint32Array(n),
    src = [],
    Qn = at.map((a) => (a.itemSize === 2 ? 2048 : a === g.attributes.position ? 16384 : 512)),
    key = at.map((a, k) => {
      const q = new Int32Array(a.array.length);
      for (let i = 0; i < q.length; i++) q[i] = Math.round(a.array[i] * Qn[k]);
      return q;
    });
  for (let i = 0; i < n; i++) {
    let h = 7;
    at.forEach((a, k) => {
      const s = a.itemSize,
        q = key[k];
      for (let j = 0; j < s; j++) h = Math.imul(h ^ q[i * s + j], 0x9e3779b1) ^ (h >>> 13);
    });
    h = (h ^ (h >>> 15)) & (H - 1);
    for (;;) {
      const e = T[h];
      if (e < 0) {
        T[h] = src.length;
        idx[i] = src.length;
        src.push(i);
        break;
      }
      const o = src[e];
      let same = true;
      for (let k = 0; k < at.length && same; k++) {
        const s = at[k].itemSize,
          q = key[k];
        for (let j = 0; j < s; j++)
          if (q[i * s + j] !== q[o * s + j]) {
            same = false;
            break;
          }
      }
      if (same) {
        idx[i] = e;
        break;
      }
      h = (h + 1) & (H - 1);
    }
  }
  const r = new THREE.BufferGeometry();
  for (const k in g.attributes) {
    const a = g.attributes[k],
      s = a.itemSize,
      o = new Float32Array(src.length * s);
    for (let i = 0; i < src.length; i++) for (let j = 0; j < s; j++) o[i * s + j] = a.array[src[i] * s + j];
    r.setAttribute(k, new THREE.BufferAttribute(o, s));
  }
  r.setIndex(new THREE.BufferAttribute(idx, 1));
  return r;
}
const mergeGeometries = (l) => weld(mergeRaw(l));
const std = (o) => new THREE.MeshStandardMaterial(o),
  phy = (o) => new THREE.MeshPhysicalMaterial(o);
// 2x2 twill: each tow passes over two and under two, and is lit like a rounded bundle of fibres
const carbonTex = (() => {
  const N = 256,
    T = N / 8;
  const t = new THREE.CanvasTexture(
    canvas(N, N, (g) => {
      const im = g.createImageData(N, N);
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const X = (x / T) | 0,
            Y = (y / T) | 0,
            up = ((X + Y) & 3) < 2,
            across = up ? (x % T) / T : (y % T) / T,
            along = up ? y : x,
            v = (up ? 66 : 30) * (0.5 + 0.5 * Math.sin(across * Math.PI)) + 5 * Math.sin(along * 1.6),
            i = (y * N + x) * 4;
          im.data[i] = v * 0.96;
          im.data[i + 1] = v * 0.98;
          im.data[i + 2] = v * 1.03;
          im.data[i + 3] = 255;
        }
      g.putImageData(im, 0, 0);
    }),
  );
  t.wrapS = t.wrapT = 1000;
  t.repeat.set(7, 7);
  t.anisotropy = 8;
  t.colorSpace = 'srgb';
  return t;
})();
// clear when you look straight through it, mirror-like at a glancing angle
const fresnelGlass = (m) => {
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <dithering_fragment>',
      `{float fr=pow(1.-abs(dot(normalize(vNormal),normalize(vViewPosition))),3.);gl_FragColor.a=clamp(gl_FragColor.a+fr*.45,0.,.95);}\n#include <dithering_fragment>`,
    );
  };
  m.customProgramCacheKey = () => 'fresnelGlass';
  return m;
};
// herringbone wire grille, see-through between the wires
const gridTex = (() => {
  const t = new THREE.CanvasTexture(
    canvas(128, 128, (g) => {
      g.clearRect(0, 0, 128, 128);
      g.strokeStyle = '#fff';
      g.lineWidth = 7;
      for (let i = -1; i < 9; i++) {
        const o = i * 32;
        g.beginPath();
        g.moveTo(-8, o - 8);
        g.lineTo(64, o + 64);
        g.lineTo(136, o - 8);
        g.stroke();
      }
      for (const x of [0, 32, 64, 96, 128]) {
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x, 128);
        g.stroke();
      }
    }),
  );
  t.colorSpace = 'srgb';
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(10, 10);
  t.anisotropy = 8;
  return t;
})();
export const M = {
  carbon: phy({ map: carbonTex, roughness: 0.45, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.05 }),
  // darker and finer, for cars wearing a lot of it
  weave: phy({
    map: carbonTex,
    color: 0x77797c,
    roughness: 0.4,
    metalness: 0.1,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    envMapIntensity: 0.6,
  }),
  skirt: std({ map: carbonTex, color: 0x85878a, roughness: 0.6, envMapIntensity: 0.3 }),
  matte: std({ color: 0x141518, roughness: 0.62, metalness: 0, envMapIntensity: 0.45 }),
  black: std({ color: 0x0b0c0d, roughness: 0.5, metalness: 0.1 }),
  gloss: phy({ color: 0x050506, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.05 }),
  void: std({ color: 0x030303, roughness: 0.95 }),
  grid: std({ map: gridTex, color: 0x2b2d30, roughness: 0.5, metalness: 0.4, alphaTest: 0.5, side: THREE.DoubleSide }),
  glass: fresnelGlass(
    phy({
      color: 0x07090b,
      roughness: 0.03,
      metalness: 0,
      transparent: true,
      opacity: 0.55,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      envMapIntensity: 1.6,
      depthWrite: false,
    }),
  ),
  wind: fresnelGlass(
    phy({
      color: 0x0a0e11,
      roughness: 0.03,
      transparent: true,
      opacity: 0.36,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      envMapIntensity: 1.6,
      depthWrite: false,
    }),
  ),
  lens: phy({
    color: 0x0a0c0e,
    roughness: 0.03,
    transparent: true,
    opacity: 0.42,
    clearcoat: 1,
    envMapIntensity: 2,
    depthWrite: false,
  }),
  // clear lamps: silver inside, hardly tinted glass
  bowl: std({ color: 0xc9c8bb, roughness: 0.38, metalness: 0.55, emissive: 0x6d6a5c, emissiveIntensity: 0.4 }),
  rib: std({ color: 0xd8d7c8, roughness: 0.25, metalness: 0.5 }),
  clear: phy({
    color: 0x8f8f7c,
    roughness: 0.04,
    transparent: true,
    opacity: 0.2,
    clearcoat: 1,
    envMapIntensity: 1.5,
    depthWrite: false,
  }),
  // coloured tail lamp glass, unlit
  frost: phy({ color: 0x9c9888, roughness: 0.22, clearcoat: 1 }),
  ruby: phy({ color: 0x8e0f14, roughness: 0.2, clearcoat: 1, emissive: 0x5a0306, emissiveIntensity: 0.5 }),
  honey: phy({ color: 0xd9711c, roughness: 0.2, clearcoat: 1, emissive: 0x7a2c02, emissiveIntensity: 0.35 }),
  bucket: std({ color: 0x0b0c0e, roughness: 0.5, metalness: 0.35 }),
  chrome: std({ color: 0xd5d8db, roughness: 0.12, metalness: 1 }),
  steel: std({ color: 0x8b8e92, roughness: 0.32, metalness: 1 }),
  tire: std({ color: 0x17181b, roughness: 0.68 }),
  disc: std({ color: 0x77797c, roughness: 0.38, metalness: 1 }),
  caliper: phy({ color: 0xb31218, roughness: 0.35, clearcoat: 0.8 }),
  interior: std({ color: 0x141518, roughness: 0.88, emissive: 0x050608, emissiveIntensity: 0.12 }),
  inner: std({ color: 0x151618, roughness: 0.95, side: THREE.BackSide }),
  seat: std({ color: 0x1b1d20, roughness: 0.85, emissive: 0x08090c, emissiveIntensity: 0.12 }),
  red: std({ color: 0x8d1218, roughness: 0.7 }),
  ember: std({ color: 0x4a0805, roughness: 0.2, emissive: 0xc01808, emissiveIntensity: 0.35 }),
  burnt: std({ color: 0x3b3a40, roughness: 0.22, metalness: 0.95 }),
  smoke: std({ color: 0x2c1a1c, roughness: 0.12 }),
  amber: std({ color: 0xc9680c, roughness: 0.18, emissive: 0xff7a10, emissiveIntensity: 0.22 }),
  reverse: std({ color: 0xc9ced2, roughness: 0.15, emissive: 0xffffff, emissiveIntensity: 0.06 }),
  accent: std({ color: 0xd80f18, roughness: 0.5, envMapIntensity: 0.5, emissive: 0x5a0406, emissiveIntensity: 0.5 }),
};
// lamps burn hot in the middle and fall off toward the edge, like a lit tube behind a lens
const lamp = (m, lo) => {
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <lights_fragment_begin>',
      `{float lc=pow(clamp(dot(normal,normalize(vViewPosition)),0.,1.),2.2);totalEmissiveRadiance=mix(totalEmissiveRadiance*${lo},totalEmissiveRadiance+vec3(dot(totalEmissiveRadiance,vec3(.3)))*.35,lc);}\n#include <lights_fragment_begin>`,
    );
  };
  m.customProgramCacheKey = () => 'lamp' + lo;
  return m;
};
export const headMat = lamp(std({ color: 0xffffff, emissive: 0xfff0d8, emissiveIntensity: 2.4 }), '.7');
const amber = std({ color: 0x3a1a02, emissive: 0xff7a10, emissiveIntensity: 0.0, roughness: 0.2 });
const tf = (g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) =>
  g.applyMatrix4(
    new THREE.Matrix4().compose(
      new V3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new V3(1, 1, 1),
    ),
  );
const box = (w, h, d, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => tf(new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz);
// rounded box
function rbox(w, h, d, r, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const s = new THREE.Shape(),
    a = w / 2 - r,
    b = h / 2 - r;
  s.moveTo(-a, -b);
  s.lineTo(a, -b);
  s.lineTo(a, b);
  s.lineTo(-a, b);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * r, bevelSize: r, bevelThickness: r, bevelSegments: 3, steps: 1 });
  g.translate(0, 0, -(d - 2 * r) / 2);
  return tf(g, x, y, z, rx, ry, rz);
}
const cyl = (r0, r1, h, n = 20, ...p) => tf(new THREE.CylinderGeometry(r0, r1, h, n), ...p);
function tube(pts, r, n = 32, seg = 6) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new V3(...p))), n, r, seg);
}
function extrudeX(poly, w, x = 0) {
  const s = new THREE.Shape(poly.map(([z, y]) => new THREE.Vector2(-z, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false });
  g.translate(0, 0, -w / 2);
  g.rotateY(Math.PI / 2);
  g.translate(x, 0, 0);
  return g;
} // polygon in (z,y)
// restore outward winding after a mirror scale
function flipG(g) {
  const i = g.index;
  for (let k = 0; k < i.count; k += 3) {
    const a = i.getX(k);
    i.setX(k, i.getX(k + 1));
    i.setX(k + 1, a);
  }
  return g;
}
class Bag {
  constructor() {
    this.m = new Map();
  }
  add(mat, ...gs) {
    for (let g of gs) {
      if (!g || !g.attributes.position.count) continue;
      if (g.index) g = g.toNonIndexed();
      for (const k in g.attributes) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      g.morphAttributes = {};
      (this.m.get(mat) || this.m.set(mat, []).get(mat)).push(g);
    }
  }
  meshes(group, shadow) {
    for (const _ of this.steps(group, shadow));
    return group;
  }
  *steps(group, shadow = true) {
    for (const [mat, gs] of this.m) {
      yield;
      const me = new THREE.Mesh(mergeGeometries(gs), mat);
      me.castShadow = shadow && !mat.transparent && (mat.clearcoat > 0 || mat === M.black);
      me.receiveShadow = !mat.transparent;
      group.add(me);
    }
  }
}

// wheel parts share two vertex-coloured materials so a wheel costs three draw calls
const WM = std({ vertexColors: true, metalness: 0.8, roughness: 0.3, envMapIntensity: 0.8, side: THREE.DoubleSide }),
  WD = std({ vertexColors: true, metalness: 0, roughness: 0.68, envMapIntensity: 0.6 });
const LD = std({ vertexColors: true, roughness: 0.42, metalness: 0.1 });
function tintGeo(g, mat) {
  g.deleteAttribute('uv');
  const n = g.attributes.position.count,
    c = new Float32Array(n * 3),
    q = mat === M.carbon ? { r: 0.012, g: 0.013, b: 0.015 } : mat.color;
  for (let i = 0; i < n; i++) {
    c[i * 3] = q.r;
    c[i * 3 + 1] = q.g;
    c[i * 3 + 2] = q.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
}
const SHM = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
class WheelBag {
  constructor() {
    this.b = new Bag();
    this.k = [[], []];
  }
  add(mat, ...gs) {
    for (let g of gs) {
      if (g.index) g = g.toNonIndexed();
      // a stored wheel says how dark each part of it is; everything else is one even colour
      const tone = g.attributes.color?.array;
      for (const k in g.attributes) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      const n = g.attributes.position.count,
        c = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const k = tone ? tone[i * 3] : 1;
        c.set([mat.color.r * k, mat.color.g * k, mat.color.b * k], i * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      g.morphAttributes = {};
      this.k[mat.metalness >= 0.7 ? 0 : 1].push(g);
    }
  }
  meshes(group) {
    this.k.forEach((l, i) => {
      if (!l.length) return;
      const m = new THREE.Mesh(mergeGeometries(l), i ? WD : WM);
      m.castShadow = !!i;
      group.add(m);
    });
    return group;
  }
}
/* ---------- wheels ---------- */
const CAL = new Map();
const calMat = (c) => {
  if (!c) return M.caliper;
  if (!CAL.has(c)) CAL.set(c, phy({ color: c, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.06 }));
  return CAL.get(c);
};
const RIMS = {
  six: { n: 6, w0: 0.052, w1: 0.036 },
  five: { n: 5, w0: 0.03, w1: 0.022, pair: 0.17 },
  ten: { n: 10, w0: 0.02, w1: 0.017 },
  blade: { n: 5, w0: 0.04, w1: 0.058 },
  petal: { n: 7, w0: 0.016, w1: 0.02, bend: 0.22 },
  // fifteen slim straight spokes round a bare centre nut
  fan: { n: 15, w0: 0.0062, w1: 0.0062, nut: 1 },
  turbine: { n: 22, w0: 0.005, w1: 0.017 },
  mesh: { n: 9, w0: 0.013, w1: 0.012, cross: 1 },
  // ten thin arms that each split into a Y toward the rim
  weave: { n: 10, w0: 0.013, w1: 0.01, y: 0.22 },
  // five broad arms, each splitting into a Y
  star: { n: 5, w0: 0.02, w1: 0.013, y: 0.46, from: 0.3 },
  disc: { n: 8 },
  // one-piece casting: five broad arms that flare into the rim, flat hub cover
  cast: { n: 5 },
};
export function buildWheel(R, tw, style, color, lite, k = 0.735, cc) {
  const sg = lite ? 28 : 52,
    b = new WheelBag(),
    rr = R * k,
    h = tw / 2,
    Y = (g) => tf(g, 0, 0, 0, 0, 0, -Math.PI / 2); // lathe axis y -> +x outward
  const L = (p, n = sg) =>
    Y(
      new THREE.LatheGeometry(
        p.map((q) => new THREE.Vector2(...q)),
        n,
      ),
    );
  b.add(
    M.tire,
    L([
      [rr - 0.004, -h * 0.86],
      [rr + 0.02, -h * 0.96],
      [lerp(rr, R, 0.6), -h],
      [R - 0.014, -h * 0.93],
      [R, -h * 0.78],
      [R, -h * 0.52],
      [R - 0.008, -h * 0.5],
      [R - 0.008, -h * 0.44],
      [R, -h * 0.42],
      [R, -h * 0.06],
      [R - 0.008, -h * 0.04],
      [R - 0.008, h * 0.04],
      [R, h * 0.06],
      [R, h * 0.42],
      [R - 0.008, h * 0.44],
      [R - 0.008, h * 0.5],
      [R, h * 0.52],
      [R, h * 0.78],
      [R - 0.014, h * 0.93],
      [lerp(rr, R, 0.6), h],
      [rr + 0.02, h * 0.96],
      [rr - 0.004, h * 0.86],
    ]),
  );
  // white wheels are painted, not bare metal
  const white = ['#ecece8', '#f4f4f2'].includes(color),
    rim = std({ color, roughness: white ? 0.35 : 0.25, metalness: white ? 0.05 : 0.85, side: THREE.DoubleSide }),
    // the barrel sits in shadow behind the spokes
    barrel = std({ color: new THREE.Color(color).multiplyScalar(0.3), metalness: 0.85 });
  // a stored design brings its own barrel, lip, spokes and hub
  const made = scanRim(style),
    st = made ? null : RIMS[style] || RIMS.six,
    // and its spokes can reach further in, so the brake sits deeper behind them
    deep = made ? 0.022 : 0;
  if (made) {
    const g = made.clone(),
      p = g.attributes.position,
      n = g.attributes.normal,
      sx = h * 1.76,
      sr = rr + 0.006;
    for (let i = 0; i < p.count; i++) {
      p.setXYZ(i, p.getX(i) * sx - h * 0.86, p.getY(i) * sr, p.getZ(i) * sr);
      const x = n.getX(i) / sx,
        y = n.getY(i) / sr,
        z = n.getZ(i) / sr,
        l = Math.hypot(x, y, z) || 1;
      n.setXYZ(i, x / l, y / l, z / l);
    }
    b.add(rim, g);
  } else
    b.add(
      barrel,
      L([
        [rr - 0.004, -h * 0.86],
        [rr - 0.035, -h * 0.6],
        [rr - 0.04, h * 0.3],
        [rr - 0.022, h * 0.66],
        [rr - 0.014, h * 0.84],
      ]),
    );
  if (!made)
    b.add(
      rim,
      L([
        [rr - 0.014, h * 0.84],
        [rr + 0.006, h * 0.9],
        [rr + 0.006, h * 0.82],
      ]),
    );
  const fz = h * 0.62,
    r0 = 0.035,
    r1 = rr - 0.016;
  const spoke = (ang, skew = 0, from = 0) => {
    const n = lite ? 4 : 8,
      P = [],
      I = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        r = lerp(r0, r1, t),
        w = lerp(st.w0, st.w1, Math.sqrt(t)) * (1 + 0.5 * t ** 6),
        x = fz - 0.035 * Math.sin(Math.PI * (1 - t) * 0.6) + (t > 0.85 ? (t - 0.85) * 0.12 : 0),
        a = ang + (skew * Math.max(0, t - from)) / (1 - from),
        th = lerp(0.04, 0.026, t);
      const cx = Math.cos(a),
        sx = Math.sin(a);
      for (const [u, v] of [
        [-1, -th],
        [-1, -0.007],
        [-0.62, 0],
        [0.62, 0],
        [1, -0.007],
        [1, -th],
      ])
        P.push(x + v, r * cx - u * w * sx, r * sx + u * w * cx);
      if (i < n)
        for (let k = 0; k < 5; k++) {
          const q = i * 6 + k;
          I.push(q, q + 6, q + 1, q + 1, q + 6, q + 7);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setIndex(I);
    const f = g.toNonIndexed();
    f.computeVertexNormals();
    return f;
  };
  if (style === 'disc')
    // flat aero cover: one shallow cone with a raised centre plate
    b.add(
      rim,
      L([
        [0.07, fz - 0.01],
        [0.075, fz],
        [r1 - 0.03, fz + 0.022],
        [r1 + 0.004, fz + 0.016],
        [r1 + 0.004, fz - 0.02],
      ]),
    );
  if (style === 'cast') {
    const face = new THREE.Shape(),
      // slim in the middle, flaring into the hub and, less, into the rim
      half = (r) => rr * (0.118 + (r > 0.6 * rr ? 0.055 * ((r / rr - 0.6) / 0.28) ** 2 : 0.15 * ((0.6 - r / rr) / 0.25) ** 2.6)),
      m = lite ? 8 : 18;
    face.absarc(0, 0, r1 + 0.006, 0, Math.PI * 2);
    for (let i = 0; i < 5; i++) {
      const c0 = ((i + 0.5) / 5) * Math.PI * 2,
        arm = Math.PI / 5,
        up = [],
        dn = [];
      for (let k = 0; k <= m; k++) {
        const r = lerp(0.33, 0.905, k / m) * rr,
          // round the outer corners of the opening
          e = Math.min(1, (0.905 - r / rr) / 0.1),
          a = (arm - Math.asin(Math.min(0.999, half(r) / r))) * Math.sqrt(Math.max(0, 1 - (1 - e) ** 2));
        if (a <= 0.01) continue;
        up.push([r, c0 + a]);
        dn.unshift([r, c0 - a]);
      }
      face.holes.push(new THREE.Path([...up, ...dn].map(([r, a]) => new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r))));
    }
    const g = new THREE.ExtrudeGeometry(face, {
        depth: 0.022,
        bevelSize: 0.005,
        bevelThickness: 0.007,
        bevelSegments: lite ? 1 : 3,
        curveSegments: lite ? 28 : 60,
      }).rotateY(Math.PI / 2),
      q = g.attributes.position;
    // the arms sink a little between hub and rim
    for (let i = 0; i < q.count; i++) {
      const r = Math.hypot(q.getY(i), q.getZ(i)) / rr;
      q.setX(i, q.getX(i) + fz - 0.026 + 0.02 * Math.max(0, r - 0.35) ** 1.5);
    }
    b.add(rim, g);
    b.add(rim, cyl(0.29 * rr, 0.3 * rr, 0.014, 40, fz + 0.008, 0, 0, 0, 0, -Math.PI / 2));
    const dim = std({ color: new THREE.Color(color).multiplyScalar(0.42), metalness: 0.8, roughness: 0.5 });
    for (let i = 0; i < 5; i++) {
      const a = ((i + 0.5) / 5) * 6.283;
      b.add(dim, cyl(0.011, 0.011, 0.003, 18, fz + 0.0155, Math.cos(a) * 0.19 * rr, Math.sin(a) * 0.19 * rr, 0, 0, -Math.PI / 2));
    }
    b.add(dim, cyl(0.013, 0.013, 0.002, 20, fz + 0.0155, 0, 0, 0, 0, -Math.PI / 2));
  }
  for (let i = 0; i < (made || style === 'cast' ? 0 : st.n); i++) {
    const a = (i / st.n) * Math.PI * 2;
    if (style === 'disc') {
      // angular slits near the edge
      const q = new THREE.Shape(),
        e = r1 - 0.04,
        m = lerp(r0, r1, 0.5);
      q.moveTo(m, -0.004);
      q.lineTo(e, -0.034);
      q.lineTo(e, 0.004);
      q.lineTo(m + 0.02, 0.006);
      const g = new THREE.ShapeGeometry(q);
      g.applyMatrix4(new THREE.Matrix4().makeBasis(new V3(0, 1, 0), new V3(0, 0, 1), new V3(1, 0, 0)));
      // lie on the cone
      const p = g.attributes.position;
      for (let k = 0; k < p.count; k++)
        p.setX(k, fz + 0.0015 + 0.022 * ((Math.hypot(p.getY(k), p.getZ(k)) - 0.075) / (r1 - 0.105)));
      b.add(M.void, tf(g, 0, 0, 0, a));
    } else if (st.pair) b.add(rim, spoke(a - st.pair), spoke(a + st.pair));
    else if (st.y) b.add(rim, spoke(a, st.y, st.from || 0.38), spoke(a, -st.y, st.from || 0.38));
    else if (st.cross) b.add(rim, spoke(a, 0.35), spoke(a, -0.35));
    else b.add(rim, spoke(a, st.bend || 0));
  }
  if (!made && style !== 'cast') b.add(rim, cyl(0.07, 0.075, 0.05, 28, fz - 0.028, 0, 0, 0, 0, -Math.PI / 2));
  if (made || style === 'cast') {
    // the hub cover is part of the casting
  } else if (st.nut) {
    b.add(M.chrome, cyl(0.036, 0.04, 0.05, 28, fz + 0.018, 0, 0, 0, 0, -Math.PI / 2));
    b.add(M.steel, cyl(0.028, 0.036, 0.012, 28, fz + 0.048, 0, 0, 0, 0, -Math.PI / 2));
  } else {
    b.add(M.gloss, cyl(0.03, 0.032, 0.02, 20, fz + 0.006, 0, 0, 0, 0, -Math.PI / 2));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * 6.283;
      b.add(M.steel, cyl(0.009, 0.009, 0.022, 6, fz + 0.002, Math.cos(a) * 0.052, Math.sin(a) * 0.052, 0, 0, -Math.PI / 2));
    }
  }
  const dr = rr * 0.8;
  b.add(
    // wide openings: a darker disc keeps the arms readable
    style === 'cast' ? std({ color: 0x2c2e31, roughness: 0.5, metalness: 0.75 }) : M.disc,
    L(
      [
        [0.05, h * 0.08 - deep],
        [dr, h * 0.08 - deep],
        [dr, h * 0.08 - deep - 0.026],
        [0.05, h * 0.08 - deep - 0.026],
      ],
      48,
    ),
  );
  if (!lite)
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * 6.283;
      for (const q of [0.62, 0.76, 0.9])
        b.add(
          M.void,
          tf(
            new THREE.CircleGeometry(0.0055, 6),
            h * 0.08 - deep + 0.0012,
            Math.cos(a + q * 1.2) * dr * q,
            Math.sin(a + q * 1.2) * dr * q,
            0,
            Math.PI / 2,
          ),
        );
    }
  b.add(M.inner, Y(new THREE.CylinderGeometry(rr - 0.005, rr - 0.005, 0.02, 32)).translate(-h * 0.5, 0, 0));
  const g = b.meshes(new THREE.Group());
  const cs = new THREE.Shape();
  cs.absarc(0, 0, dr + 0.018, -0.5, 0.5, false);
  cs.absarc(0, 0, dr * 0.62, 0.5, -0.5, true);
  const cg = new THREE.ExtrudeGeometry(cs, {
    depth: 0.07,
    bevelSize: 0.006,
    bevelThickness: 0.006,
    bevelSegments: 2,
    curveSegments: 10,
  });
  cg.translate(0, 0, -0.035);
  cg.rotateY(Math.PI / 2);
  cg.translate(h * 0.08 - deep - 0.013, 0, 0);
  const caliper = new THREE.Group();
  caliper.add(new THREE.Mesh(cg, calMat(cc)));
  return { spin: g, caliper };
}

/* ---------- carve the shell into materials ---------- */
function* carve(c, res) {
  const sh = makeShell(c, res),
    L = c.L;
  if (c.plates) {
    sh.tris = facet(sh.tris, c, res > 0.8 ? 0.05 : 9);
  }
  let body = sh.tris;
  const p = {};
  const fine = res > 0.8 ? 0.021 : res > 0.4 ? 0.04 : 9,
    cat = (a, b) => {
      for (let i = 0; i < b.length; i++) a.push(b[i]);
      return a;
    },
    bank = (name, a) => {
      p[name] ? cat(p[name], a) : (p[name] = a);
    };
  const take = (name, f, q = fine) => {
    if (name === 'void') (p.cuts ||= []).push(f);
    const [a, b] = split(body, f, q);
    body = b;
    p[name] || (p[name] = []);
    for (let i = 0; i < a.length; i++) p[name].push(a[i]);
  };
  const zf = c.fa - L / 2,
    zr = c.ra - L / 2,
    Ra = c.wheelR + (c.archGap ?? 0.038),
    hi = res > 0.4;
  yield take('_', (x, y, z, v) =>
    v < 5.4 && x > 0.4 ? Math.min(Math.hypot(y - c.wheelR, z - zf), Math.hypot(y - c.wheelR, z - zr)) - Ra : 1,
  );
  if (c.tailDip) {
    // the tail is a flat cap: trim it down to the line of the deck, so the lamp corners stand free
    const e = [];
    for (let v = 4; v <= 10; v += 0.05) e.push(sh.point(L, v, 1));
    const deck = (x) => {
      let y = 0;
      for (let i = 1; i < e.length; i++) {
        const [a, b] = [e[i - 1], e[i]];
        if ((a[0] - x) * (b[0] - x) <= 0 && a[0] !== b[0]) y = Math.max(y, lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0])));
      }
      return y || 9;
    };
    yield take('_', (x, y, z, v, d) => (d < L - 0.0005 ? Math.max(0.001, L - d) : deck(x) + 0.001 - y), 0.03);
  }
  // glasshouse
  const dash = (m) => (x, y, z, v, d) =>
    Math.max((7.92 - m - v) * 0.08, c.cowl + 0.05 - m * 0.08 - d, d - (c.roofF - 0.015 + m * 0.08));
  const rear = (m) => (x, y, z, v, d) =>
    Math.max(
      ((c.flute ? 7.8 : 7.95) - m - v) * 0.08,
      c.roofR + 0.03 - m * 0.08 - d,
      // rounded lower corners
      d - (c.deck - 0.02 + m * 0.08) + (c.flute ? 0.2 * (1 - smooth(7.75, 8.3, v)) ** 2 : 0),
    );
  // edge of a bowed screen, and the pillar kept between it and the side window
  const edge = (d) => Math.min(sh.house(d) - 0.02, sh.xr(d) - 0.06 + 0.2 * smooth(1.6, c.screen[1] - 0.1, d)),
    post = (d, x, m) => (c.screen ? edge(d) + 0.065 - m * 0.1 - 0.4 * smooth(c.roofF, c.roofF + 0.12, d) - x : -1);
  const [qa, qb, sl] = c.qw,
    side = (m) => (x, y, z, v, d) => {
      const g = sh.top(d) - sh.belt(d);
      return Math.max(
        (5.75 - m - v) * 0.06,
        (v - (c.qTop || 7.28) + (c.flute ? 0.5 * (1 - smooth(1.6, 2.2, d)) : 0) - m) * 0.06,
        qa - m * 0.08 - d,
        c.qRound
          ? d - qb - m * 0.08 + c.qRound * (1 - Math.sqrt(Math.max(0, 1 - Math.min(1, Math.abs((v - 6.35) / 0.98)) ** 2)))
          : d - (qb + m * 0.08 - (y - sh.belt(qb)) * sl),
        (c.qMin ?? 0.09) - m * 0.08 - g,
        post(d, x, m),
      );
    };
  const bp = c.door.slice(1, c.four ? 3 : 2).map((q) => q + 0.0),
    pillar = (x, y, z, v, d) => (v > 5 && v < 7.6 ? Math.min(...bp.map((q) => Math.abs(d - q - 0.02))) - 0.035 : 1);
  if (c.targa) {
    // lift-out roof and dropped windows: cut away as their own parts, so the garage can put them back
    const sd = side(0.1);
    yield take('top', (x, y, z, v, d) =>
      Math.min(Math.max((5.62 - v) * 0.06, c.roofF + 0.07 - d, d - c.targa), Math.max(sd(x, y, z, v, d), d - c.targa)),
    );
    const rest = body;
    body = p.top;
    yield take('topGlass', side(0));
    yield take('topTrim', (x, y, z, v) => (v - 7.4) * 0.08);
    p.top = body;
    body = rest;
  }
  if (c.open) {
    // the roof panel and the raised windows are cut away as their own parts, so the garage can put them back
    const sd = side(0.1);
    yield take('top', (x, y, z, v, d) =>
      Math.min(Math.max((5.62 - v) * 0.06, c.roofF + 0.07 - d, d - c.roofR), Math.max(sd(x, y, z, v, d), d - c.roofR)),
    );
    const rest = body;
    body = p.top;
    yield take('topGlass', side(0));
    // painted rails either side of the carbon panel
    if (c.house) yield take('topPaint', (x, y, z, v, d) => sh.xr(d) - 0.1 - x);
    if (c.hardtop) yield take('topTrim', side(0.13));
    p.top = body;
    body = rest;
    if (c.hardtop) {
      // the rear quarter windows stay with the car
      yield take('glass', side(0));
      yield take('trim', side(0.13));
    } else yield take('_', side(0.1));
    if (c.screen) {
      const [a, , , e] = c.screen,
        q = [[-1, a + 0.015]];
      for (let i = 0; i <= 44; i++) {
        const d = lerp(a + 0.015, e, (i / 44) ** 1.8);
        q.push([edge(d), d]);
      }
      q.push([-1, e]);
      const up = (v) => (5 - v) * 0.1;
      yield take('wind', (x, y, z, v, d) => Math.max(sdPoly(q, x, d), up(v)));
      yield take('trim', (x, y, z, v, d) => Math.max(sdPoly(q, x, d) - 0.022, up(v)));
      if (c.roadster) yield take('carbon', (x, y, z, v, d) => Math.max(sdPoly(q, x, d) - 0.075, 1.15 - d, up(v)));
      yield take('carbon', (x, y, z, v, d) => Math.max(x - sh.xr(d) + 0.1, e - d, d - c.roofF - 0.08, up(v)));
      yield take('glass', (x, y, z, v, d) => Math.max(sdPoly(c.engGlass, x, d), up(v)));
      yield take('trim', (x, y, z, v, d) => Math.max(sdPoly(c.engGlass, x, d) - 0.02, up(v)));
      yield take('trim', (x, y, z, v, d) => Math.max(sdPoly(c.quarter, d, y) - 0.008, (5.5 - v) * 0.1));
      if (c.topIntake) yield take('void', (x, y, z, v, d) => Math.max(sdPoly(c.topIntake, x, d) - 0.008, (4 - v) * 0.1));
    } else {
      yield take('wind', dash(0));
      yield take('trim', dash(0.13));
    }
  } else {
    yield take('trim', (x, y, z, v, d) => Math.max(pillar(x, y, z, v, d), side(0.12)(x, y, z, v, d)));
    yield take('glass', side(0));
    yield take('wind', dash(0));
    if (!c.spine) yield take('glass', rear(0));
    if (c.canopy) {
      // black glasshouse runs back over the rear quarters, with a small window set into it
      const [a, e] = c.canopy;
      yield take('glass', (x, y, z, v, d) =>
        Math.max(
          (5.75 - v) * 0.06,
          (v - 7.28) * 0.06,
          a - d + (y - sh.belt(a)) * 0.45,
          d - e + 0.1,
          0.05 - sh.top(d) + sh.belt(d),
        ),
      );
    }
    yield take('trim', side(0.13));
    yield take('trim', dash(0.13));
    if (!c.spine) yield take('trim', rear(0.13));
    if (c.canopy) yield take('trim', (x, y, z, v, d) => Math.max((5.25 - v) * 0.06, c.door[1] - 0.06 - d, d - c.canopy[1]));
  }
  if (!c.screen) yield take('trim', (x, y, z, v, d) => Math.max(c.cowl - 0.07 - d, d - c.cowl - 0.05, (6.6 - v) * 0.1));
  // blacked-out screen pillars, so the glass reads as one wraparound visor
  if (c.visor)
    yield take('trim', (x, y, z, v, d) => Math.max((5.65 - v) * 0.06, (v - 8) * 0.08, c.cowl + 0.08 - d, d - c.roofF - 0.07));
  // lamps and openings
  const reg =
    (poly, dm, front = true, r = 0.008) =>
    (x, y, z, v, d) =>
      Math.max((front ? d : L - d) - dm, sdPoly(poly, x, y) - r);
  for (const q of c.stripes || []) {
    yield take('carbon', (x, y, z, v, d) => Math.max(sdPoly(q, x, d), (5.5 - v) * 0.1));
    yield take('red', (x, y, z, v, d) => Math.max(sdPoly(q, x, d) - 0.013, (5.5 - v) * 0.1));
  }
  if (c.roofLines)
    yield take('red', (x, y, z, v, d) =>
      Math.max(Math.abs(x - 0.17) - 0.007, (7.85 - v) * 0.08, c.roofF - 0.03 - d, d - c.roofR - 0.1),
    );
  if (c.sideRed)
    yield take('red', (x, y, z, v, d) =>
      Math.max(c.sideRed[0] - y, y - c.sideRed[1], c.fa + 0.45 - d, d - c.ra + 0.45, (v - 5) * 0.1),
    );
  if (c.rearRed) yield take('red', reg(c.rearRed, 0.6, false, 0.002));
  for (const q of c.drl || []) yield take('drl', reg(q, 0.8, true, 0.001));
  if (c.sill)
    yield take('trim', (x, y, z, v, d) =>
      Math.max(c.sill[0] - y, y - c.sill[1], c.door[0] + 0.02 - d, d - c.door[1] - 0.25, (v - 5) * 0.1),
    );
  for (const [m, r0, r1, a0, a1] of c.marks || [])
    yield take(
      m,
      (x, y, z, v, d) => {
        const u = z - (m === 'tail' ? zr : zf),
          h = y - c.wheelR,
          r = Math.hypot(u, h),
          a = (Math.atan2(h, u) * 180) / Math.PI,
          k = Math.min(a - a0, a1 - a) * 0.007;
        return Math.max(r0 - r, r - r1 + Math.max(0, 0.02 - k) * 0.5, -k, (v - 5) * 0.1);
      },
      0.012,
    );
  for (const [x0, y0, r, ry] of c.headR || []) {
    // a fourth number makes the lamp a tall oval
    const q = (g) => (x, y, z, v, d) =>
      Math.max(
        d - 1.1,
        ry ? (Math.hypot((x - x0 - (y - y0) * 0.09) / r, (y - y0) / ry) - 1) * r - g : Math.hypot((x - x0) * 1.05, y - y0) - r,
      );
    yield take('head', q(0));
    if (ry && hi) yield take('trim', q(0.011));
  }
  for (const [x0, d0, r, rd] of c.pods || []) {
    // blunt at the front, drawn out to a point at the back
    const q = (g) => (x, y, z, v, d) => {
      const t = (d - d0) / rd,
        w = t > 0 ? (1 - Math.min(1, t) ** 1.7) * r : Math.sqrt(Math.max(0, 1 - t * t)) * r;
      return (
        Math.max(Math.abs(t) > 1 ? (Math.abs(t) - 1) * rd + Math.abs(x - x0) * 0.5 : Math.abs(x - x0) - w, (4 - v) * 0.1) - g
      );
    };
    yield take('head', q(0));
    if (hi) yield take('trim', q(0.006));
  }
  if (c.head) yield take('head', reg(c.head, c.headD));
  if (c.head && hi) yield take('trim', reg(c.head, c.headD, true, 0.014));
  for (const q of c.intake || []) {
    yield take('void', reg(q, 0.5));
    if (c.redLine === c.intake.indexOf(q)) yield take('red', reg(q, 0.5, true, 0.02));
    else if (hi && !c.bareMouth) yield take('trim', reg(q, 0.5, true, 0.018));
  }
  if (c.fog) yield take('void', reg(c.fog, 0.6));
  if (c.hoodCarb) {
    // between the legs of the nose strut
    yield take('void', (x, y, z, v, d) => Math.max(d - 0.5, x - 0.116, y - 0.35, (v - 11) * 0.1));
    yield take('carbon', (x, y, z, v, d) => Math.max(sdPoly(c.hoodCarb, x, d), 0.33 - y));
    yield take('carbon', (x, y, z, v, d) => Math.max(sdPoly(c.spineCarb, x, d), (5 - v) * 0.1, d - L + 0.003));
  }
  if (c.lipDark)
    yield take('chin', (x, y, z, v, d) => Math.max(d - c.fa, y - c.lipDark - (c.flute ? 0.07 * smooth(0.45, 0.85, x) : 0)));
  if (c.turn) {
    yield take('amber', reg(c.turn, 0.6, true, 0.003));
    if (hi) yield take('trim', reg(c.turn, 0.6, true, 0.011));
  }
  for (const q of c.tails || []) yield take('tail', reg(q, 0.55, false, 0.001));
  for (const q of c.tailDark || []) yield take('trim', reg(q, 0.55, false, 0.001));
  if (c.tailPoly) yield take('tail', reg(c.tailPoly, 0.5, false));
  if (c.tailLink) yield take('tail2', reg(c.tailLink, 0.4, false));
  if (c.tailPoly && hi) yield take('trim', reg(c.tailPoly, 0.5, false, 0.015));
  if (c.tailStrip) yield take('strip', reg(c.tailStrip, 0.4, false, 0.003));
  if (c.pill) {
    yield take(c.pillCarbon ? 'carbon' : 'trim', reg(c.pill, c.pillCarbon ? 0.3 : 0.8, false, 0.008));
  } else if (c.rounds)
    for (const [x0, y0, r] of c.rounds)
      yield take('void', (x, y, z, v, d) => Math.max(L - d - 0.4, Math.hypot(x - x0, y - y0) - r));
  if (c.void) yield take('void', reg(c.void, 0.4, false));
  if (c.rearCarb) yield take('carbon', reg(c.rearCarb, 0.45, false));
  if (c.cornerCarb) {
    yield take('carbon', (x, y, z, v, d) => Math.max(c.ra + 0.1 - d, y - c.cornerCarb, 0.8 - x));
    yield take('carbon', (x, y, z, v, d) => Math.max(L - 0.012 - d, x - 0.14, 0.41 - y));
  }
  if (c.sillDark) yield take('chin', (x, y, z, v, d) => Math.max(sdPoly(c.sillDark, d, y), (v - 5) * 0.1));
  if (c.spine) yield take('trim', (x, y, z, v, d) => Math.max(sdPoly(c.spine, x, d), (6 - v) * 0.1));
  if (c.engBay) {
    const f = (x, y, z, v, d) => Math.max(sdPoly(c.engBay, x, d) - 0.01, (5 - v) * 0.1);
    yield take('bay', f);
    p.bayCut = [f];
    if (hi) yield take('trim', (x, y, z, v, d) => Math.max(sdPoly(c.engBay, x, d) - 0.03, (5 - v) * 0.1));
  }
  for (const q of c.hoodDark || []) yield take('trim', (x, y, z, v, d) => Math.max(sdPoly(q, x, d) - 0.006, (6 - v) * 0.1));
  for (const q of c.vents || []) yield take('void', (x, y, z, v, d) => Math.max(sdPoly(q, x, d) - 0.01, (6 - v) * 0.1));
  if (c.roofTrim && !c.open)
    yield take('carbon', (x, y, z, v, d) => Math.max((7.85 - v) * 0.08, c.roofF - 0.03 - d, d - c.roofR - 0.1));
  if (c.glassRoof) yield take('glass', (x, y, z, v, d) => Math.max((7.95 - v) * 0.08, c.roofF + 0.02 - d, d - c.roofR + 0.02));
  if (c.roofBlack) yield take('trim', (x, y, z, v, d) => Math.max((7.3 - v) * 0.08, c.roofF - 0.03 - d, d - c.roofR - 0.1));
  if (c.louvre) {
    const [w, y0, y1] = c.louvre,
      r = 0.03;
    yield take('trim', (x, y, z, v, d) =>
      Math.max(L - d - 0.5, Math.hypot(Math.max(0, x - w + r), Math.max(0, Math.abs(y - (y0 + y1) / 2) - (y1 - y0) / 2 + r)) - r),
    );
  }
  if (c.side) yield take('void', (x, y, z, v, d) => Math.max(sdPoly(c.side, d, y) - (c.sideR ?? 0.02), (v - 5) * 0.1));
  if (c.side2) yield take(c.roadster ? 'vent' : 'void', (x, y, z, v, d) => Math.max(sdPoly(c.side2, d, y), (v - 5) * 0.1));
  for (const q of c.carb || []) yield take('carbon', (x, y, z, v, d) => Math.max(sdPoly(q, d, y), (v - 5) * 0.1));
  // a car with stored bodywork never shows these, so it skips the work
  if (hi && !c.scan) {
    yield take('trim', (x, y, z, v, d) =>
      Math.max(L - d - 0.4, y - (c.wing === 'active' ? 0.4 : c.flute ? 0.24 : 0.33) + (L - d) * 0.3),
    );
    if (!c.pill && !c.roadster) {
      const y = c.plateY || 0.44,
        q = c.rounds?.length && c.open ? 0.27 : 0.3;
      yield take('trim', (x, yy, z, v, d) =>
        Math.max(L - d - 0.5, Math.hypot(Math.max(0, x - q + 0.03), Math.max(0, Math.abs(yy - y) - 0.085)) - 0.03),
      );
    }
    const w = res > 0.8 ? 0.0028 : 0.0045,
      yS = sh.belt;
    // a shut line is the strip between two exact cuts, so it never breaks up however coarse the mesh is
    const G = (line, area) => {
      const [a, o] = split(body, area),
        [l, r] = split(a, (...q) => line(...q) + w),
        [m, k] = split(r, (...q) => line(...q) - w);
      bank('gap', m);
      body = cat(cat(o, l), k);
    };
    const at = (z, d) => (c.flute ? z + L / 2 : d);
    for (const q of c.sideCuts || c.cuts || [])
      for (let i = 0; i < q.length - 1; i++) {
        const [ad, ay] = q[i],
          [bd, by] = q[i + 1],
          l = Math.hypot(bd - ad, by - ay),
          ud = (bd - ad) / l,
          uy = (by - ay) / l;
        yield G(
          (x, y, z, v, d) => (at(z, d) - ad) * uy - (y - ay) * ud,
          (x, y, z, v, d) => {
            const t = (at(z, d) - ad) * ud + (y - ay) * uy;
            return Math.max(
              -w - t,
              t - l - w,
              (v - 6.2) * 0.1,
              (q[0][0] < 0.2 ? 0.74 : 0.55) - x,
              c.flute && d > L - 0.4 ? 0.72 - x : -1,
            );
          },
        );
      }
    for (const q of c.sideCuts ? [] : c.door)
      yield G(
        (x, y, z, v, d) =>
          d -
          q -
          (y - 0.45) * 0.02 -
          (c.doorBow
            ? (q === c.door[0] ? -c.doorBow[0] : c.doorBow[1]) * (1 - ((y - 0.58) / 0.32) ** 2)
            : q === c.door[0]
              ? c.gill
                ? 0.12 * ((y - 0.56) / 0.3) ** 2 - 0.11
                : c.doorLeanF
                  ? c.doorLeanF[0] * smooth(c.doorLeanF[1], c.doorLeanF[2], y)
                  : 0
              : c.doorLean
                ? c.doorLean[0] * smooth(c.doorLean[1], c.doorLean[2], y)
                : 0.05 * smooth(0.35, 0.95, y)),
        (x, y, z, v) => Math.max((c.doorLeanF && q === c.door[0] ? 0.535 : 0.245) - y, (v - 5.8) * 0.1),
      );
    if (!c.sideCuts)
      yield G(
        (x, y) => y - 0.245,
        (x, y, z, v, d) => Math.max((c.doorLeanF ? c.doorLeanF[3] : c.door[0]) - d, d - c.door[c.door.length - 1], (v - 5) * 0.1),
      );
    const hx = (d) => lerp(c.hw * 0.7, c.hw * 0.8, smooth(0.2, c.cowl, d)) + (c.flute ? 0.045 : 0);
    if (c.roadster)
      // the seam carries on from the flap to the corner of the mouth
      yield G(
        (x) => x - 0.625,
        (x, y, z, v, d) => Math.max(d - 0.14, 0.3 - y),
      );
    // flush bonnet flaps: each side is one exact cut, and the nose seam closes the front
    for (let i = 0, q = c.hoodFlap || []; i < q.length - 1; i++) {
      const [ax, ad] = q[i],
        [bx, bd] = q[i + 1],
        l = Math.hypot(bx - ax, bd - ad),
        ux = (bx - ax) / l,
        ud = (bd - ad) / l;
      yield G(
        (x, y, z, v, d) => (x - ax) * ud - (d - ad) * ux,
        (x, y, z, v, d) => {
          const t = (x - ax) * ux + (d - ad) * ud;
          return Math.max(-w - t, t - l - w, (5 - v) * 0.1);
        },
      );
    }
    if (c.id !== 'vortex' && !c.pop && !c.hoodFlap)
      yield G(
        (x, y, z, v, d) => x - hx(d),
        (x, y, z, v, d) => Math.max(0.2 - d, d - c.cowl - 0.02, (5 - v) * 0.1),
      );
    yield G(
      (x, y, z, v, d) => d - (c.hoodFlap ? 0.14 : c.noseSeam || 0.2),
      (x, y, z, v, d) => Math.max(x - (c.hoodFlap ? 0.75 : hx(0.2)), ((c.hoodFlap ? 4 : 5) - v) * 0.1),
    );
    const tx = c.hw * 0.78;
    if (c.roadster) {
      // its flaps are real parts
    } else if (c.house) {
      // active flaps in the tail
      yield G(
        (x, y, z, v, d) => d - L + 0.22,
        (x, y, z, v) => Math.max(0.2 - x, x - 0.72, (4 - v) * 0.1),
      );
      yield G(
        (x) => x - 0.72,
        (x, y, z, v, d) => Math.max(L - 0.22 - d, (4 - v) * 0.1),
      );
    } else
      yield G(
        (x) => x - tx,
        (x, y, z, v, d) => Math.max(c.deck + 0.03 - d, (5.3 - v) * 0.1),
      );
    if (!c.sideCuts && !c.cuts)
      yield G(
        (x, y) => y - 0.62,
        (x, y, z, v, d) => Math.max(c.ra + 0.4 - d, 0.6 - x),
      );
    if (c.bootSeam)
      yield G(
        (x, y) => y - c.bootSeam[0],
        (x, y, z, v, d) => Math.max(x - c.bootSeam[1], L - d - 0.4),
      );
    if (!c.sideCuts && !c.cuts)
      yield G(
        (x, y) => y - 0.5,
        (x, y, z, v, d) => Math.max(d - c.fa + 0.36, 0.3 - d),
      );
    // filler cap; folded electric cars do without one
    if (res > 0.8 && !c.fold && c.cap !== 0)
      yield take(
        'gap',
        (x, y, z, v, d) =>
          Math.max(
            Math.abs(
              c.cap
                ? // square flap with soft corners
                  (((d - c.cap[0]) / 0.08) ** 4 + ((y - c.cap[1]) / 0.07) ** 4) ** 0.25 * 0.075 - 0.075
                : Math.hypot(d - (c.ra - 0.02), y - (yS(c.ra) - 0.085)) - 0.07,
            ) - 0.0028,
            (v - 5) * 0.1,
          ),
        0.007,
      );
  }
  if (hi && c.hoodOpt)
    yield take('hood', (x, y, z, v, d) =>
      Math.max(x - lerp(c.hw * 0.7, c.hw * 0.8, smooth(0.2, c.cowl, d)), 0.2 - d, d - c.cowl - 0.02, (5 - v) * 0.1),
    );
  p.paint = body;
  return { p, sh, zf, zr };
}

const badgeTex = (txt) => {
  const t = new THREE.CanvasTexture(
    canvas(512, 128, (g, w, h) => {
      g.font = 'italic 900 92px Arial,sans-serif';
      g.textAlign = 'center';
      g.fillStyle = '#e8eaec';
      g.fillText(txt, w / 2, 96);
    }),
  );
  t.colorSpace = 'srgb';
  return t;
};

// swap a car's plates: style decides the size, text is drawn fresh
export function setPlate(u, style, text) {
  if (!u.plates?.length) return;
  const [w, h] = plateSize(style),
    t = plateTexture(style, text);
  u.plateTex?.dispose();
  u.plateTex = t;
  for (const q of u.plates) {
    q.face.scale.set(w, h, 1);
    q.frame.scale.set(w + 0.018, h + 0.018, 1);
    q.base.scale.set(w + 0.05, h + 0.05, 1);
    const m = q.face.material;
    m.map = m.emissiveMap = t;
    m.needsUpdate = true;
  }
}
// swappable parts, used by the garage
function buildWing(add, kind, { c, dy, roofY, paint, endX, endY, top }) {
  const L = c.L,
    W = c.hw;
  const aero = (w, ch, y, z, t = 0.12, mat = M.carbon, inc = 0.12, bend) => {
    const up = [],
      lo = [];
    for (let i = 0; i <= 14; i++) {
      const q = i / 14,
        th = 5 * t * (0.2969 * Math.sqrt(q) - 0.126 * q - 0.3516 * q * q + 0.2843 * q ** 3 - 0.1015 * q ** 4),
        cam = -0.07 * 4 * q * (1 - q) * 0.8;
      up.push([(q - 0.5) * ch, (cam + th) * ch + q * inc * ch]);
      lo.push([(q - 0.5) * ch, (cam - th) * ch + q * inc * ch]);
    }
    const n = 20,
      P = [],
      I = [],
      ring = [...up, ...lo.reverse()],
      k = ring.length;
    for (let i = 0; i <= n; i++) {
      const x = lerp(-w / 2, w / 2, i / n),
        dr = -0.05 * Math.abs(x / (w / 2)) ** 3;
      const [by, bz, k = 1] = bend ? bend(Math.abs(x / (w / 2))) : [dr, 0];
      for (const [a, e] of ring) P.push(x, y + e * k + by, z + a * k + bz);
    }
    for (let i = 0; i < n; i++)
      for (let j = 0; j < k; j++) {
        const a = i * k + j,
          e = i * k + ((j + 1) % k);
        I.push(a, e, a + k, e, e + k, a + k);
      }
    const q = new THREE.BufferGeometry();
    q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    q.setIndex(I);
    q.computeVertexNormals();
    const uv = new Float32Array((P.length / 3) * 2);
    for (let i = 0; i < P.length / 3; i++) {
      uv[i * 2] = P[i * 3] * 1.5;
      uv[i * 2 + 1] = P[i * 3 + 2] * 1.5;
    }
    q.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    add(mat, q);
  };
  if (kind === 'roof') {
    aero(1.22, 0.6, roofY + 0.012, c.roofR + 0.2 - L / 2, 0.07, paint, -0.04);
  }
  if (kind === 'gt') {
    const y = dy + 0.38,
      z = L / 2 - 0.2;
    aero(1.72, 0.31, y, z);
    for (const s of [-1, 1]) {
      add(
        M.carbon,
        extrudeX(
          [
            [z - 0.2, y - 0.14],
            [z + 0.2, y - 0.12],
            [z + 0.21, y + 0.07],
            [z - 0.17, y + 0.05],
          ],
          0.01,
          s * 0.865,
        ),
      );
      const st = new THREE.Shape(
        [
          [-0.14, 0],
          [0.1, 0],
          [0.03, 0.36],
          [-0.06, 0.36],
        ].map((q) => new THREE.Vector2(...q)),
      );
      for (const hole of [
        [
          [-0.1, 0.03],
          [0.04, 0.03],
          [-0.03, 0.17],
        ],
        [
          [0.045, 0.07],
          [0.015, 0.25],
          [-0.015, 0.2],
        ],
      ])
        st.holes.push(new THREE.Path(hole.map((q) => new THREE.Vector2(...q))));
      const sg = new THREE.ExtrudeGeometry(st, { depth: 0.012, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 1 });
      sg.rotateY(-Math.PI / 2);
      add(M.matte, sg.translate(s * 0.42, dy - 0.005, z - 0.02));
    }
  }
  if (kind === 'rally') {
    const y = dy + 0.24,
      z = L / 2 - 0.13;
    aero(1.5, 0.25, y, z, 0.13, paint);
    for (const s of [-1, 1])
      add(
        paint,
        extrudeX(
          [
            [z - 0.18, dy - 0.02],
            [z + 0.05, dy - 0.02],
            [z + 0.12, y + 0.02],
            [z - 0.12, y + 0.01],
          ],
          0.03,
          s * 0.7,
        ),
      );
    add(
      paint,
      extrudeX(
        [
          [z - 0.12, dy - 0.02],
          [z + 0.03, dy - 0.02],
          [z + 0.06, y],
          [z - 0.08, y],
        ],
        0.02,
      ),
    );
  }
  if (kind === 'active') {
    const y = dy + 0.2,
      z = L / 2 - 0.1;
    aero(1.5, 0.28, y, z, 0.12, M.carbon, 0.16);
    for (const s of [-1, 1]) add(M.steel, box(0.02, 0.24, 0.05, s * 0.4, dy + 0.08, z - 0.04, -0.3));
  }
  if (kind === 'duck' || kind === 'lip') {
    const hgt = kind === 'duck' ? 0.1 : 0.055;
    const pts = [];
    const n = 26;
    const P = [],
      I = [],
      prof = [
        [-0.2, 0],
        [-0.02, hgt * 0.9],
        [0.012, hgt],
        [0.02, hgt * 0.8],
        [0.0, 0],
      ];
    for (let i = 0; i <= n; i++) {
      const x = lerp(-W * 0.74, W * 0.74, i / n),
        e = 1 - 0.75 * Math.abs(x / (W * 0.74)) ** 5,
        cz = L / 2 - 0.06 + c.plan.br * (1 - (x / W) ** 2) * 0.8 - 0.02;
      for (const [a, q] of prof) P.push(x, dy - 0.02 - 0.02 * Math.abs(x / W) ** 2 + q * e, cz + a);
    }
    for (let i = 0; i < n; i++)
      for (let j = 0; j < 4; j++) {
        const a = i * 5 + j;
        I.push(a, a + 1, a + 5, a + 1, a + 6, a + 5);
      }
    const q = new THREE.BufferGeometry();
    q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    q.setIndex(I);
    const f = q.toNonIndexed();
    f.computeVertexNormals();
    add(kind === 'duck' ? M.carbon : paint, f);
  }
  if (kind === 'twin') {
    // body-coloured wing on two leaning posts, a dark blade on top, rounded end caps
    const y = dy + 0.25,
      z = L / 2 - 0.2,
      level = () => [0, 0];
    aero(1.46, 0.27, y, z, 0.12, paint, 0.06, level);
    aero(1.44, 0.2, y + 0.048, z + 0.045, 0.08, M.carbon, 0.16, level);
    for (const s of [-1, 1]) {
      add(
        paint,
        extrudeX(
          [
            [z - 0.17, dy - 0.03],
            [z + 0.06, dy - 0.03],
            [z + 0.035, dy + 0.05],
            [z + 0.07, y + 0.005],
            [z - 0.06, y - 0.005],
            [z - 0.075, dy + 0.06],
          ],
          0.045,
          s * 0.46,
        ),
        extrudeX(
          [
            [-0.17, -0.012],
            [-0.15, 0.022],
            [-0.06, 0.05],
            [0.06, 0.085],
            [0.15, 0.102],
            [0.185, 0.085],
            [0.18, 0.03],
            [0.13, -0.03],
            [0.03, -0.06],
            [-0.1, -0.048],
          ].map(([a, e]) => [z + a, y + e]),
          0.034,
          s * 0.738,
        ),
      );
    }
  }
  if (kind === 'loop') {
    // wide low spoiler that grows out of the rear fenders
    const up = c.loopH ?? 0.1,
      n = 36,
      P = [],
      I = [],
      pr = [
        [-0.13, 0.004],
        [-0.07, 0.034],
        [0.03, 0.046],
        [0.1, 0.04],
        [0.1, 0.012],
        [-0.03, -0.008],
        [-0.12, -0.006],
      ];
    for (let i = 0; i <= n; i++) {
      const u = lerp(-1, 1, i / n),
        a = Math.abs(u),
        x = Math.sign(u) * endX * (1 - Math.pow(1 - a, 1.15)),
        // the ends come down to the fenders and sink into them
        drop = Math.max(0.05, dy + up - endY + 0.05) * smooth(0.72, 1, a),
        zc = L / 2 - 0.13 + c.plan.br * (1 - u * u) * 0.8 - 0.04 * a;
      for (const [q, e] of pr) P.push(x, dy + up - drop + e * (1 + 0.8 * smooth(0.8, 1, a)), zc + q - 0.04 * smooth(0.7, 1, a));
    }
    const k = pr.length;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < k; j++) {
        const a = i * k + j,
          e = i * k + ((j + 1) % k);
        I.push(a, e, a + k, e, e + k, a + k);
      }
    // closed ends
    for (let j = 1; j < k - 1; j++) I.push(0, j + 1, j, n * k, n * k + j, n * k + j + 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setIndex(I);
    const solid = g.toNonIndexed();
    solid.computeVertexNormals();
    add(paint, solid);
  }
  if (kind === 'bow') {
    // one painted arch: broad feet on the haunches sweep up, narrow and roll over into the blade
    const fx = Math.min(endX - 0.05, 0.65 * (W / 0.905)),
      e0 = L / 2 - 0.44,
      y0 = top(L - 0.44) - 0.05,
      tp = dy + 0.22,
      k = [
        // x, height, leading edge, trailing edge, thickness
        [fx - 0.01, Math.min(y0, endY) - 0.09, e0 - 0.27, e0 + 0.235, 0.03],
        [fx - 0.006, y0 + 0.015, e0 - 0.23, e0 + 0.225, 0.03],
        [fx - 0.04, lerp(y0, tp, 0.45), e0 - 0.06, e0 + 0.215, 0.028],
        [fx - 0.095, lerp(y0, tp, 0.76), e0 + 0.04, e0 + 0.245, 0.026],
        [fx - 0.2, lerp(y0, tp, 0.945), e0 + 0.085, e0 + 0.29, 0.024],
        [fx * 0.38, tp + 0.004, e0 + 0.1, e0 + 0.305, 0.021],
        [0, tp + 0.012, e0 + 0.1, e0 + 0.31, 0.021],
      ],
      C = (i) => new THREE.CatmullRomCurve3(k.map((q) => new THREE.Vector3(q[0], q[1], q[i]))),
      le = C(2),
      te = C(3),
      n = 60,
      m = 26,
      P = [],
      I = [];
    for (let i = -n; i <= n; i++) {
      const s = i < 0 ? -1 : 1,
        t = 1 - Math.abs(i) / n,
        a = le.getPoint(t),
        z1 = te.getPoint(t).z,
        g = le.getTangent(t),
        l = Math.hypot(g.x, g.y) || 1,
        // outward from the arch
        nx = (i === 0 ? 0 : -g.y / l) * -s,
        ny = i === 0 ? 1 : Math.abs(g.x / l),
        th = lerp(k[0][4], k[6][4], t);
      for (let j = 0; j < m; j++) {
        const q = (j / m) * Math.PI * 2,
          u = (1 - Math.cos(q)) / 2,
          w = Math.sin(q) * th * (1 - 0.62 * u) * (u > 0.97 ? 0.5 : 1);
        // the level part tips up toward the back
        P.push(s * a.x + nx * w, a.y + ny * w + 0.03 * (u - 0.5) * smooth(0.55, 0.9, t), lerp(a.z, z1, u));
      }
    }
    for (let i = 0; i < 2 * n; i++)
      for (let j = 0; j < m; j++) {
        const a = i * m + j,
          e = i * m + ((j + 1) % m);
        I.push(a, a + m, e, e, a + m, e + m);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setIndex(I);
    g.computeVertexNormals();
    // the top of the blade must face the sky
    if (g.attributes.normal.getY(n * m + (m >> 2)) < 0) {
      flipG(g);
      g.computeVertexNormals();
    }
    add(paint, g);
  }
  if (kind === 'hoop') {
    // painted side plates rise from the haunches, bow outward and end in a point just above a straight dark blade
    const ex = endX - 0.07,
      tp = dy + 0.23,
      zc = L / 2 - 0.21,
      curve = (l) => new THREE.CatmullRomCurve3(l.map((q) => new THREE.Vector3(...q))),
      side = curve([
        [ex - 0.03, endY - 0.09, zc - 0.02],
        [ex + 0.01, endY + 0.01, zc],
        [ex + 0.03, lerp(endY, tp, 0.45), zc + 0.03],
        [ex + 0.012, lerp(endY, tp, 0.82), zc + 0.055],
        [ex - 0.012, tp + 0.035, zc + 0.07],
      ]),
      blade = curve([
        [ex - 0.012, tp - 0.006, zc + 0.05],
        [ex * 0.8, tp + 0.004, zc + 0.05],
        [ex * 0.4, tp + 0.016, zc + 0.05],
        [0, tp + 0.02, zc + 0.05],
      ]),
      m = 20,
      part = (path, n, s, flat) => {
        const P = [],
          I = [];
        for (let i = 0; i <= n; i++) {
          const t = i / n,
            q = path.getPointAt(t),
            d = path.getTangentAt(t),
            l = Math.hypot(d.x, d.y) || 1,
            nx = d.y / l,
            ny = -d.x / l,
            ch = flat ? 0.085 : lerp(0.145, 0.135, t),
            th = flat ? 0.011 : lerp(0.024, 0.012, t) * (t > 0.98 ? 0.1 : 1);
          for (let j = 0; j < m; j++) {
            const a = (j / m) * Math.PI * 2,
              u = Math.cos(a),
              // blunt leading edge, thin trailing edge
              w = Math.sin(a) * th * (1 - 0.45 * u),
              // the blade tips back a little once it is level
              tilt = flat ? -0.16 * u * ch : 0;
            P.push(s * (q.x + nx * w), q.y + ny * w + tilt, q.z + u * ch);
          }
        }
        for (let i = 0; i < n; i++)
          for (let j = 0; j < m; j++) {
            const a = i * m + j,
              e = i * m + ((j + 1) % m);
            s > 0 ? I.push(a, a + m, e, e, a + m, e + m) : I.push(a, e, a + m, e, e + m, a + m);
          }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
        g.setIndex(I);
        g.computeVertexNormals();
        // point the surface outward whichever way the path ran
        const N = g.attributes.normal,
          j = m >> 2,
          q = path.getPointAt(0);
        if ((P[j * 3] - s * q.x) * N.getX(j) + (P[j * 3 + 1] - q.y) * N.getY(j) < 0) {
          flipG(g);
          g.computeVertexNormals();
        }
        const uv = new Float32Array((P.length / 3) * 2);
        for (let i = 0; i < P.length / 3; i++) {
          uv[i * 2] = P[i * 3];
          uv[i * 2 + 1] = P[i * 3 + 2];
        }
        g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        return g;
      };
    for (const s of [-1, 1]) {
      add(paint, part(side, 30, s));
      add(M.carbon, part(blade, 20, s, true));
    }
  }
  if (kind === 'arrow') {
    // two-plane wing level with the roof, hung on long arms that run back from the cabin
    const y = c.wingY || roofY - 0.05,
      z = L / 2 - (c.wingZ || 0.2),
      a0 = c.roofR + (c.wingY ? 0.2 : 0.02),
      ya = top(a0),
      bend = (u) => [0.05 * u ** 1.8, 0.13 * u ** 1.4, 1 - 0.26 * u ** 1.5];
    aero(1.78, 0.36, y, z, 0.1, paint, 0.07, bend);
    aero(1.78, 0.17, y + 0.078, z + 0.2, 0.1, paint, 0.3, bend);
    for (const s of [-1, 1]) {
      const zt = z - 0.02,
        yt = y - 0.03;
      add(
        M.black,
        extrudeX(
          [
            [zt, yt + 0.21],
            [zt + 0.1, yt + 0.22],
            [zt + 0.37, yt + 0.13],
            [zt + 0.36, yt - 0.02],
            [zt + 0.2, yt - 0.045],
            [zt + 0.06, yt + 0.06],
          ],
          0.014,
          s * 0.893,
        ),
        extrudeX(
          [
            [a0 - L / 2, ya - 0.08],
            [a0 + 0.05 - L / 2, ya + 0.004],
            [z + 0.02, y + 0.012],
            [z + 0.12, y - 0.012],
            [z + 0.02, y - 0.075],
            [z - 0.45, y - 0.115],
          ],
          0.034,
          s * 0.23,
        ),
      );
    }
  }
  if (kind === 'hyper') {
    const y = dy + 0.3,
      z = L / 2 - 0.06;
    aero(1.78, 0.3, y, z, 0.1, M.carbon, 0.14);
    aero(1.66, 0.1, y + 0.075, z + 0.17, 0.1, M.carbon, 0.42);
    for (const s of [-1, 1]) {
      add(
        M.carbon,
        extrudeX(
          [
            [z - 0.22, y - 0.13],
            [z + 0.2, y - 0.15],
            [z + 0.25, y + 0.16],
            [z - 0.12, y + 0.07],
          ],
          0.012,
          s * 0.895,
        ),
      );
      add(
        M.matte,
        extrudeX(
          [
            [z - 0.42, dy - 0.03],
            [z - 0.16, dy - 0.03],
            [z - 0.06, y + 0.02],
            [z - 0.02, y + 0.085],
            [z - 0.09, y + 0.085],
            [z - 0.16, y + 0.03],
          ],
          0.02,
          s * 0.44,
        ),
      );
    }
  }
}
const wipe = (g) => {
  g.traverse((o) => o.geometry?.dispose());
  g.clear();
};
// lift-off roof, on the cars that have one
export function setRoof(u, on) {
  if (u.topG) u.topG.visible = !!on;
  if (u.humpG) u.humpG.visible = !on;
}
export function setWing(u, kind) {
  wipe(u.wingG);
  if (u.scanWing) u.scanWing.visible = kind === 'scan';
  if (kind === 'scan') return;
  const b = new Bag();
  buildWing((...a) => b.add(...a), kind, u.wp);
  b.meshes(u.wingG, false);
}
// rounded-off rectangle for mirror glass
const squircle = (w, h) => {
  const g = new THREE.CircleGeometry(1, 40),
    a = g.attributes.position,
    f = (v) => (Math.sign(v) * Math.abs(v) ** 0.6) / 2;
  for (let i = 0; i < a.count; i++) a.setXY(i, f(a.getX(i)) * w, f(a.getY(i)) * h);
  return g;
};
const wheelOf = (c, front, rim, color, lite, cal) =>
    rim === 'scan'
      ? scanWheel(c, front, color, cal)
      : buildWheel(
          c.wheelR * (c.tireK || 1),
          c.tw * (c.tireW || 1) + (front ? -0.01 : 0.015),
          rim,
          color,
          lite,
          c.tireK ? 0.735 / c.tireK : c.rimK,
          cal,
        ),
  calAt = (scan, front, s) => ((scan ? s < 0 : front) ? Math.PI : 0);
export function setWheels(u, rim, color, cal) {
  const c = u.spec;
  for (const w of u.wheels) {
    const n = wheelOf(c, w.front, rim, color, false, cal),
      fl = w.hold.children[0];
    if (w.scan) fl.clear();
    else wipe(fl);
    w.scan = rim === 'scan';
    n.caliper.rotation.x = calAt(w.scan, w.front, w.s);
    fl.add(n.spin, n.caliper);
    w.spin = n.spin;
  }
}
export const FINISH = {
  gloss: ['Gloss', 0.25, 0.28, 1, 0.03],
  metallic: ['Metallic', 0.64, 0.32, 1, 0.03],
  satin: ['Satin', 0.35, 0.44, 0.35, 0.38],
  matte: ['Matte', 0.05, 0.8, 0, 0],
  chrome: ['Chrome', 1, 0.07, 1, 0.01],
};
export function setFinish(u, k) {
  const [, m, r, cc, cr] = FINISH[k] || FINISH.gloss;
  Object.assign(u.paint, {
    metalness: u.spec.flat && (k || 'gloss') === 'gloss' ? 0 : m,
    roughness: r,
    clearcoat: cc,
    clearcoatRoughness: cr,
    needsUpdate: true,
  });
}
export const RIM_LIST = {
  six: 'Six spoke',
  weave: 'Y spoke',
  star: 'Star',
  five: 'Twin five',
  ten: 'Ten spoke',
  mesh: 'Mesh',
  blade: 'Blade',
  petal: 'Petal',
  fan: 'Fan',
  turbine: 'Turbine',
  cast: 'Cast five',
  disc: 'Aero disc',
};
/** Wheel designs kept as stored meshes, in one file that is read the first time a car wears one. */
export const RIM_MADE = {
  lattice: 'Lattice',
  wire: 'Cross spoke',
  eight: 'Eight spoke',
  twinsix: 'Twin six',
  split: 'Split six',
  splitdeep: 'Deep split six',
  bigstar: 'Big star',
  saw: 'Sawblade',
  drop: 'Teardrop',
  louver: 'Louver',
  vault: 'Vault',
  steel: 'Steelie',
  steeldeep: 'Deep steelie',
};
// only the pillars, roof and cowl are ever seen from inside
const cabinSkin = (t, c) => {
  const o = [];
  for (let i = 0; i < t.length; i += 24)
    if (t[i + 6] > 5 && t[i + 7] > c.cowl - 0.1 && t[i + 7] < c.deck + 0.1) for (let k = 0; k < 24; k++) o.push(t[i + k]);
  return o;
};
/** Who drives the player's cars, as chosen in the settings. */
export const ATWHEEL = { id: 'racer1' };
/** Puts a driver in the seat, or swaps the one there. */
export function seatDriver(drv, who) {
  const { eye, z, roof, floor, lite, M } = drv.userData,
    r = scanRacer(typeof who === 'number' ? Object.keys(RACERS)[who] : who, lite);
  for (const o of drv.children) o.traverse((q) => q.geometry?.dispose());
  drv.clear();
  if (!r) {
    // the model could not be read: a plain helmet and shoulders
    const b = new Bag(),
      hm = buildHelmet(M, Bag);
    b.add(M.interior, rbox(0.42, 0.5, 0.24, 0.08, 0.36, eye - 0.4, z + 0.11, 0.18));
    b.meshes(drv);
    hm.scale.setScalar(0.9);
    hm.position.set(0.36, Math.min(eye - 0.01, roof - 0.11), z + 0.09);
    drv.add(hm);
    return;
  }
  r.g.computeBoundingBox();
  const { min, max } = r.g.boundingBox,
    y = Math.min(eye, roof - max.y),
    // from the waist down the driver lies as flat as the floor of the car asks
    waist = -0.36,
    k = Math.min(1, (floor - y - waist) / (min.y - waist)),
    geo = r.g.clone(),
    p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = p.getY(i);
    p.setY(i, y + (v < waist ? waist + (v - waist) * k : v));
  }
  const o = new THREE.Mesh(geo.translate(0.36, 0, z), r.m);
  drv.add(o);
}
/** Builds a car a little at a time: a generator that pauses often, so a menu can keep drawing in between. */
export function* carSteps(c, { color = c.color, cockpit = false, plate = '', lite = false, res = lite ? 0.5 : 1 } = {}) {
  const g = new THREE.Group(),
    b = new Bag(),
    { p, sh, zf, zr } = yield* carve(c, res),
    L = c.L,
    W = c.hw;
  let keep;
  const paint = phy({ color, envMapIntensity: 1.25, clearcoat: 1 });
  setFinish({ paint, spec: c }, c.finish);
  const tail = lamp(std({ color: 0x5a0508, emissive: 0xff1408, emissiveIntensity: 1.2, roughness: 0.12 }), '.35');
  const tail2 = phy({ color: 0x3a0306, emissive: 0xff1408, emissiveIntensity: 0.12, roughness: 0.1, clearcoat: 1 });
  const pane = lite ? M.glass : fresnelGlass(M.glass.clone());
  keep = new Set([paint, tail, tail2, M.glass, M.wind, M.lens, M.inner, headMat]);
  yield;
  // a rival wearing this much carbon keeps the real weave
  if (c.roadster) keep.add(M.weave).add(M.skirt);
  if (c.flute) keep.add(M.clear);
  b.add(paint, toGeo(p.paint));
  yield;
  const K = lite ? null : cabinMats(c, sh.top(c.cowl));
  if (!lite)
    b.add(
      K.liner,
      toGeo(cabinSkin(p.paint.concat(p.trim || [], ((c.house || (c.roofTrim && c.cabin === 'pilot')) && p.carbon) || []), c), {
        off: -0.018,
      }),
    );
  const add = (m, k, o) => p[k] && b.add(m, toGeo(p[k], o));
  add(M.gloss, 'trim');
  add(M.void, 'gap', { off: -0.003 });
  add(M.void, 'void', { off: lite ? -0.015 : -0.032 });
  if (p.vent) {
    b.add(M.void, toGeo(p.vent, { off: -0.035 }));
    if (!lite) b.add(paint, toWalls(p.vent, 0.035, [(x, y, z, v, d) => sdPoly(c.side2, d, y)]));
  }
  if (c.roadster && !lite) b.add(M.grid, toGeo(p.void, { off: -0.02 }));
  if (!lite && p.void) b.add(M.matte, toWalls(p.void, 0.032, p.cuts));
  if (p.bay) {
    // open engine bay: deep dark well, two banks of intake runners, carbon brace and side louvres
    b.add(M.void, toGeo(p.bay, { off: lite ? -0.02 : -0.2 }));
    if (!lite) {
      b.add(M.matte, toWalls(p.bay, 0.2, p.bayCut));
      const Y = (x, d, dn) => castY(sh.tris, x, d - L / 2) - dn,
        d0 = c.engBay[1][1],
        d1 = c.engBay[4][1],
        m = (d0 + d1) / 2 + 0.02;
      for (const s of [-1, 1]) {
        b.add(
          M.steel,
          tf(new THREE.CapsuleGeometry(0.042, 0.46, 6, 16).rotateX(Math.PI / 2), s * 0.075, Y(0, m, 0.1), m - L / 2, 0.11),
        );
        for (let i = 0; i < 6; i++) {
          const d = m - 0.22 + i * 0.09;
          b.add(
            M.chrome,
            tf(new THREE.CylinderGeometry(0.02, 0.02, 0.13, 12).rotateZ(s * 1.05), s * 0.16, Y(0.1, d, 0.125), d - L / 2),
          );
        }
        // brace arms meeting over the middle
        b.add(
          M.carbon,
          tube(
            [
              [s * 0.35, Y(0.35, d0 + 0.16, 0.02), d0 + 0.16 - L / 2],
              [s * 0.05, Y(0.05, m, 0.028), m - L / 2],
            ],
            0.016,
            8,
            4,
          ),
          tube(
            [
              [s * 0.05, Y(0.05, m, 0.028), m - L / 2],
              [s * 0.2, Y(0.2, d1 - 0.05, 0.02), d1 - 0.05 - L / 2],
            ],
            0.016,
            8,
            4,
          ),
        );
        for (let i = 0; i < 5; i++) {
          const d = d0 + 0.3 + i * 0.13;
          b.add(M.gloss, rbox(0.12, 0.008, 0.07, 0.003, s * (0.3 - i * 0.02), Y(0.3, d, 0.03), d - L / 2, 0.5));
        }
      }
      b.add(
        M.carbon,
        tube(
          [
            [-0.06, Y(0, m, 0.028), m - L / 2],
            [0.06, Y(0, m, 0.028), m - L / 2],
          ],
          0.016,
          4,
          4,
        ),
      );
    }
  }
  yield;
  // bonnet as its own panel, so the garage can fit a carbon one
  let hood = null;
  if (p.hood) {
    if (lite) b.add(paint, toGeo(p.hood));
    else g.add((hood = new THREE.Mesh(toGeo(p.hood), paint)));
  }
  let topG = null;
  if (!lite && p.top) {
    topG = new THREE.Group();
    const tb = new Bag();
    tb.add(c.roofTrim ? M.carbon : paint, toGeo(p.top));
    if (p.topTrim) tb.add(M.gloss, toGeo(p.topTrim));
    if (p.topPaint) tb.add(paint, toGeo(p.topPaint));
    tb.add(pane, toGeo(p.topGlass));
    tb.add(K.liner, toGeo(p.top.concat(p.topTrim || [], p.topPaint || []), { off: -0.018 }));
    tb.meshes(topG, false);
    topG.visible = !!c.hardtop;
    g.add(topG);
  }
  if (lite && c.hardtop) {
    // rivals keep their roof on
    b.add(paint, toGeo(p.top));
    if (p.topTrim) b.add(M.gloss, toGeo(p.topTrim));
    b.add(pane, toGeo(p.topGlass));
  }
  const hoopAt = c.targa || (c.hardtop && c.roofR);
  if (topG && hoopAt) {
    // painted hoop behind the seats: a wall closes it off from the engine, a carbon lip finishes the edge
    const pts = [];
    for (let v = 5.5; v <= 10; v += 0.1) pts.push(sh.point(hoopAt, v, 1));
    const ring = [...pts.map((q) => [q[0], q[1]]), ...pts.map((q) => [-q[0], q[1]]).reverse()],
      wall = new THREE.Shape();
    wall.moveTo(pts[0][0] - 0.01, pts[0][1] - 0.3);
    for (const [x, y] of ring) wall.lineTo(x * 0.985, y - 0.008);
    wall.lineTo(-pts[0][0] + 0.01, pts[0][1] - 0.3);
    b.add(M.matte, tf(new THREE.ShapeGeometry(wall), 0, 0, hoopAt - L / 2 + 0.012, 0, Math.PI));
    b.add(
      M.carbon,
      tube(
        ring.map(([x, y]) => [x * 0.992, y - (c.hardtop ? 0.012 : 0.004), hoopAt - L / 2]),
        0.01,
        90,
        8,
      ),
    );
  }
  add(pane, 'glass');
  add(M.wind, 'wind');
  add(c.flute ? M.clear : M.lens, 'head');
  add(c.flute ? M.bowl : M.bucket, 'head', { off: -0.035 });
  const led = c.tailPoly && c.tailPoly[0][0] >= 0;
  add(led ? tail2 : tail, 'tail');
  add(c.drlColor ? std({ color: c.drlColor, emissive: c.drlColor, emissiveIntensity: 1.5 }) : headMat, 'drl');
  add(M.accent, 'red');
  add(M.amber, 'amber');
  add(M.matte, 'chin');
  add(c.roadster ? M.weave : M.carbon, 'carbon');
  add(tail2, 'tail2');
  add(tail2, 'strip');
  const all = sh.tris,
    F = (x, y) => castZ(all, x, y, 1),
    Rr = (x, y) => castZ(all, x, y, -1),
    orient = (geo, h, x, y, o = 0) => {
      const n = new V3(h.n[0] * Math.sign(x || 1), h.n[1], h.n[2]),
        q = new THREE.Quaternion().setFromUnitVectors(new V3(0, 0, 1), n.normalize());
      return geo.applyMatrix4(new THREE.Matrix4().compose(new V3(x, y, h.z).addScaledVector(n, o), q, new V3(1, 1, 1)));
    };
  yield;
  // headlamps: projector, shroud, daylight ring
  for (const [x, y, r] of c.proj) {
    const h = F(x, y);
    if (!h) continue;
    // clear lamps show everything, so it all sits deeper
    const o = c.flute ? 0.022 : 0;
    for (const s of [-1, 1]) {
      b.add(headMat, tf(new THREE.SphereGeometry(r * (c.flute ? 0.46 : 0.62), 18, 12), s * x, y, h.z + 0.045 + o));
      b.add(M.chrome, tf(new THREE.TorusGeometry(r * 0.86, r * 0.16, 8, 28), s * x, y, h.z + 0.03 + o));
      b.add(c.flute ? M.chrome : headMat, tf(new THREE.TorusGeometry(r * 1.08, 0.0035, 6, 32), s * x, y, h.z + 0.022 + o));
    }
  }
  if (c.flute && !c.frontPlate) {
    // empty number plate bracket on the nose
    const z = F(0, 0.415).z,
      q = new THREE.Shape();
    q.moveTo(-0.187, 0.046);
    q.lineTo(0.187, 0.046);
    q.lineTo(0.18, -0.046);
    q.lineTo(0.145, -0.046);
    q.bezierCurveTo(0.12, 0.004, -0.12, 0.004, -0.145, -0.046);
    q.lineTo(-0.18, -0.046);
    const e = new THREE.ExtrudeGeometry(q, { depth: 0.022, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 1 });
    b.add(M.matte, tf(e, 0, 0.415, z - 0.016));
    for (const s of [-1, 1]) b.add(M.steel, tf(new THREE.SphereGeometry(0.006, 10, 8), s * 0.14, 0.42, z - 0.019));
  }
  yield;
  // main beam: a silver bowl behind fine upright ribs
  if (c.flute) {
    const [x, y, r] = c.flute,
      h = F(x, y);
    if (h)
      for (const s of [-1, 1]) {
        const z = h.z + 0.034;
        b.add(
          M.chrome,
          tf(
            new THREE.SphereGeometry(r, 28, 14, 0, 6.3, 0, 1.15).rotateX(Math.PI / 2).scale(1, 0.92, 0.34),
            s * x,
            y,
            z - r * 0.1,
          ),
        );
        b.add(headMat, tf(new THREE.SphereGeometry(r * 0.2, 14, 10), s * x, y, z - 0.012));
        for (let i = -6; i <= 6; i++) {
          const o = (i / 7) * r,
            l = Math.sqrt(r * r - o * o) * 1.7;
          b.add(M.rib, rbox(0.0035, l, 0.004, 0.0015, s * (x + o), y, z - 0.02 - 0.0));
        }
      }
  }
  yield;
  // two lamps in each pod, facing up and forward along the wing crest
  for (const [x0, d0, r, rd] of c.pods || [])
    for (const [k, n] of [
      [-0.5, 0.56],
      [0.02, 0.6],
    ]) {
      const d = d0 + k * rd,
        a = 0.75,
        e = r * n;
      let q = null;
      for (let v = 4; v < 10; v += 0.02) {
        const u = sh.point(d, v, 1);
        if (!q || Math.abs(u[0] - x0) < Math.abs(q[0] - x0)) q = u;
      }
      const [, y, z] = q,
        at = (g, s, o) => tf(g, s * x0, y + Math.sin(a) * o, z - Math.cos(a) * o, a);
      for (const s of [-1, 1]) {
        b.add(headMat, at(new THREE.SphereGeometry(e * 0.62, 18, 12), s, -0.022));
        b.add(M.chrome, at(new THREE.TorusGeometry(e * 0.86, e * 0.16, 8, 28), s, -0.012));
        b.add(headMat, at(new THREE.TorusGeometry(e * 1.08, 0.003, 6, 32), s, -0.006));
      }
    }
  yield;
  // daytime light strip along the lower edge of the lamp
  if (c.head && !c.drl) {
    const q = c.head,
      x0 = Math.min(...q.map((a) => a[0])),
      x1 = Math.max(...q.map((a) => a[0])),
      pts = [];
    for (let i = 0; i <= 14; i++) {
      const x = lerp(x0 + 0.025, x1 - 0.02, i / 14);
      let lo = 9;
      for (let k = 0; k < q.length; k++) {
        const a = q[k],
          e = q[(k + 1) % q.length];
        if ((a[0] - x) * (e[0] - x) <= 0 && a[0] !== e[0]) lo = Math.min(lo, lerp(a[1], e[1], (x - a[0]) / (e[0] - a[0])));
      }
      const h = lo < 9 && F(x, lo + 0.013);
      if (h) pts.push([x, lo + 0.013, h.z + 0.01]);
    }
    if (pts.length > 3)
      for (const s of [-1, 1])
        b.add(
          headMat,
          tube(
            pts.map((a) => [s * a[0], a[1], a[2]]),
            0.0048,
            28,
            6,
          ),
        );
  }
  yield;
  // a lens panel laid onto the bodywork, mirrored left and right
  const panel = (cast, m, x0, x1, y0, y1, off) => {
    for (const s of [-1, 1]) {
      const P = [],
        I = [],
        n = 6,
        k = 3;
      for (let i = 0; i <= n; i++)
        for (let j = 0; j <= k; j++) {
          const x = lerp(x0, x1, i / n),
            y = lerp(y0, y1, j / k),
            h = cast(x, y);
          if (!h) return;
          P.push(s * x, y, h.z + (cast === F ? -off : off));
        }
      for (let i = 0; i < n; i++)
        for (let j = 0; j < k; j++) {
          const a = i * (k + 1) + j,
            e = a + k + 1;
          s > 0 === (cast === Rr) ? I.push(a, e, a + 1, a + 1, e, e + 1) : I.push(a, a + 1, e, a + 1, e + 1, e);
        }
      const g0 = new THREE.BufferGeometry();
      g0.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g0.setIndex(I);
      g0.computeVertexNormals();
      b.add(m, g0);
    }
  };
  for (const [x0, x1, y0, y1, m] of c.cells || []) panel(Rr, m ? M.smoke : tail, x0, x1, y0, y1, 0.003);
  if (c.headAmber) panel(F, M.amber, ...c.headAmber, 0.003);
  yield;
  // rear lamps: glowing outline inside a dark lens
  if (led && !c.cells) {
    const q = c.tailPoly,
      cx = q.reduce((a, e) => a + e[0], 0) / q.length,
      cy = q.reduce((a, e) => a + e[1], 0) / q.length,
      pts = [];
    for (let k = 0; k < q.length; k++) {
      const a = q[k],
        e = q[(k + 1) % q.length];
      for (let i = 0; i < 5; i++) {
        const x = lerp(cx, lerp(a[0], e[0], i / 5), 0.88),
          y = lerp(cy, lerp(a[1], e[1], i / 5), 0.66),
          h = Rr(x, y);
        if (h) pts.push([x, y, h.z + 0.001]);
      }
    }
    if (pts.length > 6)
      for (const s of [-1, 1])
        b.add(
          tail,
          new THREE.TubeGeometry(
            new THREE.CatmullRomCurve3(
              pts.map((a) => new V3(s * a[0], a[1], a[2])),
              true,
              'catmullrom',
              0.2,
            ),
            70,
            0.0075,
            6,
            true,
          ),
        );
  }
  yield;
  // grille slats
  for (const q of c.roadster ? [] : c.intake) {
    const ys = q.map((a) => a[1]),
      y0 = Math.min(...ys),
      y1 = Math.max(...ys),
      xm = Math.max(...q.map((a) => a[0])),
      xi = Math.min(...q.map((a) => a[0]));
    const n = Math.max(1, Math.round((y1 - y0) / 0.045));
    for (let i = 1; i < n; i++) {
      const y = lerp(y0, y1, i / n),
        pts = [];
      for (let k = -8; k <= 8; k++) {
        const x = xi < 0 ? (k / 8) * xm * 0.93 : lerp(xi + 0.03, xm - 0.03, (k + 8) / 16);
        const h = F(x, y);
        if (h && sdPoly(q, xi < 0 ? Math.abs(x) : x, y) < 0) pts.push([x, y, h.z + 0.012]);
      }
      if (pts.length > 3) {
        b.add(M.black, tube(pts, 0.0045, 24, 5));
        if (xi > 0)
          b.add(
            M.black,
            tube(
              pts.map((a) => [-a[0], a[1], a[2]]),
              0.0045,
              24,
              5,
            ),
          );
      }
    }
  }
  if (c.grilleBar) {
    const pts = [];
    for (let k = -12; k <= 12; k++) {
      const x = (k / 12) * c.grilleBar[1],
        h = F(x, c.grilleBar[0]);
      if (h) pts.push([x, c.grilleBar[0], h.z + 0.004]);
    }
    b.add(M.chrome, tube(pts, 0.007, 40, 8));
  }
  yield;
  // fairings behind the seats; on a car with a lift-off coupe roof they make way for it
  let humpG = null;
  const hb = c.house && !lite ? new Bag() : b;
  if (c.humps)
    for (const s of [-1, 1]) {
      const P = [],
        I = [],
        n = 30,
        m = 16,
        at = (t) => {
          const d = lerp(c.roofR - (c.humpH ? 0 : 0.1), c.L - 0.42, t);
          if (c.house) {
            const e = lerp(c.roofR, 3.3, t);
            return {
              d: e,
              x: lerp(0.36, 0.16, t),
              w: lerp(0.15, 0.03, t ** 0.8),
              y: sh.top(e) - (c.roadster ? 0.1 : 0.05),
              h: lerp(0.125, 0.03, t ** 0.7),
            };
          }
          return {
            d,
            x: lerp(0.37, 0.1, t ** 0.85),
            w: lerp(0.21, 0.035, t ** 0.8),
            y: sh.top(d) - 0.05,
            h: lerp(c.humpH || 0.2, 0.05, t ** 0.7),
          };
        };
      for (let i = 0; i <= n; i++) {
        const q = at(i / n);
        for (let j = 0; j <= m; j++) {
          const a = (j / m) * Math.PI;
          P.push(s * q.x + Math.cos(a) * q.w, q.y + Math.sin(a) * q.h, q.d - L / 2);
        }
      }
      for (let i = 0; i < n; i++)
        for (let j = 0; j < m; j++) {
          const a = i * (m + 1) + j,
            e = a + m + 1;
          I.push(a, a + 1, e, a + 1, e + 1, e);
        }
      const g0 = new THREE.BufferGeometry();
      g0.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g0.setIndex(I);
      g0.computeVertexNormals();
      hb.add(c.spineCarb ? M.weave : paint, g0);
      const q = at(0),
        hoop = [];
      for (let j = 0; j <= 20; j++) {
        const a = (j / 20) * Math.PI;
        hoop.push([s * q.x + Math.cos(a) * q.w, q.y + Math.sin(a) * q.h, q.d - L / 2]);
      }
      hb.add(c.roofTrim ? M.carbon : M.chrome, tube(hoop, 0.014, 30, 8));
      const cap = new THREE.CircleGeometry(1, 24, 0, Math.PI);
      cap.scale(q.w, q.h, 1);
      cap.rotateY(Math.PI);
      hb.add(M.void, tf(cap, s * q.x, q.y, q.d - L / 2 + 0.03));
    }
  if (c.roadster) apertaParts({ b, hb, M, paint, sh, c, L, F, Rr, tf, tube, rbox, extrudeX, castY, lite });
  if (c.masu) masuParts({ b, M, paint, sh, c, L, castY, tf, rbox, extrudeX });
  if (c.masu && lite)
    // the coarse rival shell can miss a light pixel, so rivals get them as tiles
    for (const q of c.tails.slice(0, 4)) {
      const x = (q[0][0] + q[1][0]) / 2,
        y = (q[0][1] + q[2][1]) / 2,
        h = Rr(x, y);
      if (h)
        for (const s of [-1, 1])
          b.add(tail, orient(rbox(q[1][0] - q[0][0], q[2][1] - q[0][1], 0.004, 0.001), h, s * x, y, 0.002));
    }
  if (hb !== b) {
    humpG = hb.meshes(new THREE.Group(), false);
    g.add(humpG);
  }
  if (c.engGlass && !lite) {
    // engine under its glass: dark bay, two silver plenums and their runners
    const z0 = c.roofR - L / 2;
    b.add(M.matte, tf(new THREE.PlaneGeometry(1.0, 1.15).rotateX(-Math.PI / 2), 0, 0.66, z0 + 0.6));
    for (const s of [-1, 1]) {
      b.add(M.steel, tf(new THREE.CapsuleGeometry(0.05, 0.42, 6, 16).rotateX(Math.PI / 2), s * 0.1, 0.83, z0 + 0.38));
      for (let i = 0; i < 6; i++)
        b.add(
          M.chrome,
          tf(new THREE.CylinderGeometry(0.018, 0.018, 0.16, 12).rotateZ(s * 1.0), s * 0.2, 0.79, z0 + 0.18 + i * 0.08),
        );
    }
  }
  yield;
  // tail lamps
  if (c.rounds)
    for (const [x, y, r, warm] of c.rounds) {
      const h = Rr(x, y);
      if (c.pill && h) {
        // reflector bowl with a lit ring, all inside the dark housing
        const m = warm === 'white' ? M.reverse : warm === 'amber' ? M.amber : tail;
        for (const s of [-1, 1]) {
          b.add(M.gloss, orient(new THREE.CircleGeometry(r, 32), h, s * x, y, 0.004));
          if (c.glassLamps) {
            // plain coloured lenses; the two red ones carry the running and brake light
            const red = !['white', 'amber'].includes(warm),
              gl = warm === 'white' ? M.frost : warm === 'amber' ? M.honey : M.ruby;
            b.add(
              gl,
              orient(
                new THREE.SphereGeometry(r * 0.96, 30, 10, 0, 6.3, 0, 1.2).rotateX(Math.PI / 2).scale(1, 1, 0.12),
                h,
                s * x,
                y,
                0.003,
              ),
            );
            b.add(M.chrome, orient(new THREE.TorusGeometry(r * 0.97, 0.0022, 6, 44), h, s * x, y, 0.005));
            if (red && warm !== 'plain')
              b.add(tail, orient(new THREE.TorusGeometry(r * 0.72, r * 0.09, 8, 44), h, s * x, y, 0.008));
            continue;
          }
          if (warm === 'led') {
            // red halo round a clear centre, in a polished bezel
            b.add(M.chrome, orient(new THREE.TorusGeometry(r * 1.02, 0.005, 8, 40), h, s * x, y, 0.006));
            b.add(tail, orient(new THREE.TorusGeometry(r * 0.79, r * 0.15, 8, 44), h, s * x, y, 0.005));
            b.add(
              M.reverse,
              orient(
                new THREE.SphereGeometry(r * 0.64, 24, 10, 0, 6.3, 0, 1.3).rotateX(Math.PI / 2).scale(1, 1, 0.25),
                h,
                s * x,
                y,
                0.003,
              ),
            );
            continue;
          }
          if (warm === 'ring') {
            // a bright ring around a dim red lens
            b.add(M.ember, orient(new THREE.CircleGeometry(r * 0.8, 32), h, s * x, y, 0.005));
            b.add(tail, orient(new THREE.TorusGeometry(r * 0.8, r * 0.11, 8, 48), h, s * x, y, 0.006));
            b.add(M.gloss, orient(new THREE.CircleGeometry(r * 0.34, 24), h, s * x, y, 0.0065));
            continue;
          }
          b.add(M.chrome, orient(new THREE.TorusGeometry(r * 0.97, 0.0028, 6, 40), h, s * x, y, 0.005));
          b.add(m, orient(new THREE.TorusGeometry(r * 0.72, r * 0.13, 8, 40), h, s * x, y, 0.005));
          b.add(m, orient(new THREE.CircleGeometry(r * 0.4, 24), h, s * x, y, 0.007));
        }
        continue;
      }
      for (const s of [-1, 1]) {
        b.add(tail, orient(new THREE.TorusGeometry(r * 0.74, r * 0.15, 10, 40), h, s * x, y, -0.004));
        b.add(
          tail2,
          orient(
            new THREE.SphereGeometry(r * 0.6, 24, 12, 0, 6.3, 0, 1.2).rotateX(Math.PI / 2).scale(1, 1, 0.3),
            h,
            s * x,
            y,
            -0.012,
          ),
        );
        b.add(warm ? M.amber : tail, orient(new THREE.CircleGeometry(r * (warm ? 0.4 : 0.24), 24), h, s * x, y, 0.012));
        b.add(M.gloss, orient(new THREE.TorusGeometry(r * 0.98, 0.006, 8, 40), h, s * x, y, 0.001));
      }
    }
  yield;
  // wheel arches, wells
  const Ra = c.wheelR + (c.archGap ?? 0.038);
  for (const z of [zf, zr])
    for (const s of [-1, 1]) {
      const pts = [];
      for (let i = 0; i <= 40; i++) {
        const a = lerp(-0.42, Math.PI + 0.42, i / 40),
          y = c.wheelR + Math.sin(a) * Ra,
          zz = z + Math.cos(a) * Ra;
        if (y < sh.bot(zz + L / 2) + 0.0) continue;
        // the black lip has no painted edge
        if (c.flute && zz < zf && y < c.lipDark + 0.07) continue;
        // no painted edge where the lower tail is carbon
        if (c.rearCarb && zz > zr && y < c.rearCarb[2][1]) continue;
        if (c.cornerCarb && zz > zr && y < c.cornerCarb) continue;
        pts.push([s * (sh.sideX(zz, y) + 0.002), y, zz]);
      }
      b.add(paint, tube(pts, 0.0045, 72, 8));
      const well = new THREE.CylinderGeometry(Ra + 0.004, Ra + 0.004, 0.42, 40, 1, true, -0.2, Math.PI + 0.4);
      b.add(M.inner, tf(well, s * (W - 0.25), c.wheelR, z, 0, 0, Math.PI / 2));
      b.add(M.void, tf(new THREE.CircleGeometry(Ra, 32, -0.2, Math.PI + 0.4), s * (W - 0.45), c.wheelR, z, 0, (s * Math.PI) / 2));
    }
  yield;
  // floor, skirts, splitter, diffuser
  const yb = sh.bot(L / 2);
  b.add(
    M.black,
    sh.bot(L) > 0.28 ? box(W * 1.1, 0.03, L - 1.3, 0, yb + 0.05, -0.4) : box(W * 1.1, 0.03, L - 0.5, 0, yb + 0.05, 0),
    box(W * (c.skirt === 2 ? 1.7 : 1.86), 0.03, c.ra - c.fa - 2 * Ra - 0.02, 0, yb + 0.04, (zf + zr) / 2),
  );
  for (const s of c.skirt ? [] : [-1, 1])
    b.add(M.matte, rbox(0.07, 0.06, c.ra - c.fa - 2 * Ra - 0.03, 0.012, s * (W * 0.95), yb + 0.005, (zf + zr) / 2));
  yield;
  // painted side skirts: they swell out below the doors
  if (c.skirt === 2)
    for (const s of [-1, 1])
      b.add(
        M.black,
        rbox(0.1, 0.02, zr - zf - 2 * Ra - 0.02, 0.005, s * (sh.sideX((zf + zr) / 2, 0.3) - 0.055), 0.192, (zf + zr) / 2),
      );
  else if (c.skirt) {
    const z0 = zf + Ra + 0.03,
      z1 = zr - Ra - 0.03,
      n = 14;
    for (const s of [-1, 1]) {
      const P = [],
        I = [];
      for (let i = 0; i <= n; i++) {
        const z = lerp(z0, z1, i / n),
          X = sh.sideX(z, 0.3),
          e = smooth(0, 0.2, Math.min(i / n, 1 - i / n) + 0.03),
          k = 0.028 * e;
        for (const [x, y] of [
          [X - 0.004, 0.24 + 0.055 * e],
          [X + k * 0.75, 0.22 + 0.02 * e],
          [X + k, 0.175],
          [X + k * 0.6, 0.145],
        ])
          P.push(s * x, y, z);
      }
      for (let i = 0; i < n; i++)
        for (let j = 0; j < 3; j++) {
          const a = i * 4 + j,
            e = a + 4;
          s > 0 ? I.push(a, e, a + 1, a + 1, e, e + 1) : I.push(a, a + 1, e, a + 1, e + 1, e);
        }
      const q = new THREE.BufferGeometry();
      q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      q.setIndex(I);
      const f = q.toNonIndexed();
      f.computeVertexNormals();
      b.add(paint, f);
      // dark blade along the bottom edge
      b.add(M.black, rbox(0.1, 0.016, z1 - z0 + 0.02, 0.005, s * (sh.sideX((z0 + z1) / 2, 0.3) - 0.012), 0.137, (z0 + z1) / 2));
    }
  }
  yield;
  // amber repeater on the front wing
  if (c.marker)
    for (const s of [-1, 1]) {
      const z = c.marker[0] - L / 2;
      if (c.handle)
        b.add(
          M.amber,
          tf(
            new THREE.CapsuleGeometry(0.0165, 0.028, 6, 18).rotateX(Math.PI / 2).scale(0.4, 1, 1),
            s * (sh.sideX(z, c.marker[1]) + 0.001),
            c.marker[1],
            z,
          ),
        );
      else b.add(M.amber, rbox(0.012, 0.028, 0.055, 0.005, s * (sh.sideX(z, c.marker[1]) + 0.003), c.marker[1], z));
    }
  if (c.flute && !lite) {
    // rear wiper, parked on the right of the glass
    const p = (x, d, up) => [x, castY(all, x, d - L / 2) + up, d - L / 2];
    b.add(M.black, tube([p(0.36, 3.7, 0.012), p(0.45, 3.66, 0.03), p(0.5, 3.52, 0.026)], 0.007, 16, 8));
    b.add(M.black, tube([p(0.3, 3.71, 0.01), p(0.42, 3.64, 0.012), p(0.51, 3.5, 0.01)], 0.0055, 16, 8));
  }
  if (c.third) {
    const [y, w] = c.third,
      h = Rr(0, y);
    if (h) {
      b.add(M.gloss, orient(rbox(w, 0.036, 0.014, 0.006), h, 0, y, 0.002));
      b.add(tail2, orient(rbox(w - 0.03, 0.016, 0.014, 0.005), h, 0, y, 0.004));
    }
  }
  if (c.markerR)
    for (const s of [-1, 1]) {
      const z = c.markerR[0] - L / 2;
      b.add(tail2, rbox(0.012, 0.055, 0.04, 0.005, s * (sh.sideX(z, c.markerR[1]) + 0.002), c.markerR[1], z));
    }
  if (c.louvre) {
    const [w, y0, y1] = c.louvre;
    for (let i = 0; i < 3; i++) {
      const y = lerp(y0, y1, (i + 0.5) / 3),
        x = w - 0.15,
        h = Rr(x, y);
      if (!h) continue;
      for (const s of [-1, 1]) {
        b.add(M.gloss, orient(rbox(0.235, 0.034, 0.02, 0.008).rotateX(0.35), h, s * x, y, 0.004));
        b.add(M.void, orient(rbox(0.225, 0.012, 0.004, 0.001), h, s * x, y - 0.029, 0.002));
      }
    }
  }
  if (c.ducktail) {
    // carbon lip that follows the rounded edge of the deck
    const P = [],
      I = [],
      n = 36,
      w = W * 0.8;
    for (let i = 0; i <= n; i++) {
      const x = lerp(-w, w, i / n),
        q = Math.abs(x / w),
        Y = (z) => castY(all, Math.abs(x), z),
        y0 = Y(L / 2 - 0.34);
      let z = L / 2 - 0.3;
      while (z < L / 2 - 0.02 && Y(z + 0.01) > y0 - 0.075) z += 0.01;
      const u = c.ducktail * (1 - 0.75 * smooth(0.75, 1, q)),
        y = Y(z - 0.01);
      P.push(
        x,
        Y(z - 0.15) + 0.002,
        z - 0.15,
        x,
        Y(z - 0.07) + 0.006 + u * 0.35,
        z - 0.07,
        x,
        y + u,
        z + 0.012,
        x,
        y + u - 0.012,
        z + 0.014,
        x,
        y - 0.012,
        z - 0.004,
      );
    }
    for (let i = 0; i < n; i++)
      for (let j = 0; j < 4; j++) {
        const a = i * 5 + j,
          e = a + 5;
        I.push(a, a + 1, e, e, a + 1, e + 1);
      }
    const q = new THREE.BufferGeometry();
    q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    q.setIndex(I);
    q.computeVertexNormals();
    const uv = [];
    for (let i = 0; i < P.length; i += 3) uv.push(P[i] * 1.5, (P[i + 2] + P[i + 1]) * 1.5);
    q.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    b.add(M.carbon, q);
  }
  if (c.tray) {
    const e = (Rr(0, 0.36) || { z: L / 2 }).z - 0.03,
      [px] = c.exhaust[0];
    // flat tray, boxed centre section with two fins
    b.add(M.matte, rbox(W * 0.8 + 0.44, 0.018, 0.5, 0.005, (W * 0.8 - 0.44) / 2, 0.215, e - 0.25, -0.1));
    b.add(M.carbon, rbox(0.62, 0.022, 0.16, 0.006, 0.03, 0.25, e - 0.015, -0.1));
    for (const x of [-0.28, -0.1, 0.16, 0.34])
      b.add(
        M.carbon,
        extrudeX(
          [
            [e - 0.42, 0.14],
            [e - 0.02, 0.135],
            [e + 0.055, 0.15],
            [e + 0.065, 0.26],
            [e - 0.4, 0.225],
          ],
          0.014,
          x,
        ),
      );
    for (const x of [-0.29, 0.35]) b.add(M.matte, rbox(0.07, 0.014, 0.2, 0.004, x + Math.sign(x) * 0.03, 0.142, e - 0.06));
    // corner winglets, tips turned up
    for (const s of [-1, 1]) {
      const z = e - 0.2;
      b.add(M.matte, rbox(s < 0 ? 0.2 : 0.34, 0.014, 0.17, 0.005, s * (s < 0 ? 0.69 : 0.62), 0.205, z));
      b.add(
        M.matte,
        tf(
          new THREE.TorusGeometry(0.032, 0.007, 8, 18, Math.PI).scale(1, 1, 12),
          s * 0.79,
          0.237,
          z,
          0,
          0,
          s > 0 ? -Math.PI / 2 : Math.PI / 2,
        ),
      );
    }
    // rounded cut-out in the bumper for the tailpipe
    const P = [],
      I = [],
      n = 14,
      m = 6,
      x0 = px - 0.09,
      x1 = px + 0.09;
    let lo = 0.2;
    while (lo < 0.4 && !(Rr(Math.abs(px), lo)?.z > 0)) lo += 0.005;
    for (let i = 0; i <= n; i++) {
      const q = (i / n) * 2 - 1,
        x = lerp(x0, x1, i / n),
        hi = lo + 0.075 * Math.sqrt(Math.max(0, 1 - q ** 4)) + 0.004;
      for (let j = 0; j <= m; j++) {
        const y = lerp(lo + 0.003, hi, j / m),
          h = Rr(Math.abs(x), y);
        P.push(x, y, (h && h.z > 0 ? h.z : P[P.length - 1] || L / 2 - 0.2) + 0.003);
      }
    }
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++) {
        const a = i * (m + 1) + j,
          r = a + m + 1;
        I.push(a, r, a + 1, a + 1, r, r + 1);
      }
    const q = new THREE.BufferGeometry();
    q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    q.setIndex(I);
    q.computeVertexNormals();
    const uv = [];
    for (let i = 0; i < P.length; i += 3) uv.push(P[i] * 1.5, P[i + 1] * 1.5);
    q.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    b.add(M.void, q);
  }
  if (c.rearFrame)
    for (const s of [-1, 1]) {
      const pts = [];
      for (let i = 0; i < c.rearFrame.length; i++) {
        const [x, y] = c.rearFrame[i],
          h = Rr(x, y);
        if (h && h.z > 0) pts.push([s * x, y, h.z + 0.012]);
      }
      if (pts.length > 3) b.add(M.carbon, tube(pts, 0.017, 70, 10));
    }
  if (c.topIntake && !lite) {
    // woven mesh set just inside the haunch intakes
    const q = c.topIntake,
      xs = q.map((a) => a[0]),
      ds = q.map((a) => a[1]),
      x0 = Math.min(...xs),
      x1 = Math.max(...xs),
      d0 = Math.min(...ds),
      d1 = Math.max(...ds);
    for (const k of [-1, 1])
      for (let o = d0 - 0.2; o < d1 + 0.2; o += 0.03) {
        const run = [];
        for (let i = 0; i <= 14; i++) {
          const x = lerp(x0, x1, i / 14),
            d = o + k * (x - (x0 + x1) / 2);
          if (sdPoly(q, x, d) < 0) run.push([x, castY(sh.tris, x, d - L / 2) - 0.016, d - L / 2]);
        }
        if (run.length > 2)
          for (const s of [1, -1])
            b.add(
              M.steel,
              tube(
                run.map((a) => [s * a[0], a[1], a[2]]),
                0.0016,
                8,
                4,
              ),
            );
      }
  }
  if (c.blade2) {
    const [d, y] = c.blade2,
      z = d - L / 2;
    for (const s of [-1, 1]) {
      const q = new THREE.SphereGeometry(1, 20, 12).scale(0.012, 0.016, 0.11);
      b.add(c.roadster ? M.gloss : M.chrome, tf(q, s * (sh.sideX(z, y) + 0.012), y, z));
    }
  }
  yield;
  // small lamps beside the rear plate
  for (const [x, k] of c.rearLamps || []) {
    const y = (c.plateY || 0.44) + 0.045,
      h = Rr(Math.abs(x), y);
    if (!h) continue;
    b.add(M.gloss, orient(rbox(0.128, 0.058, 0.012, 0.004), h, x, y, 0.001));
    b.add(k === 'white' ? M.reverse : M.amber, orient(rbox(0.112, 0.042, 0.012, 0.004), h, x, y, 0.005));
  }
  {
    const o = [];
    const y = sh.bot(0) + 0.02;
    if (c.hyper)
      for (let k = 0; k <= 24; k++) {
        const q = sh.point(0, 0, k / 24);
        o.push([q[0], q[2]]);
      }
    else
      for (let k = 0; k <= 24; k++) {
        const x = lerp(0, W * (1 - c.plan.kf) * 0.94, k / 24),
          h = F(x, y + 0.06);
        if (h) o.push([x, h.z]);
      }
    for (let d = 0.06; d < c.fa - Ra; d += 0.05) {
      const x = sh.point(d, 0, 1)[0],
        e = o[o.length - 1];
      if (!c.hyper || !e || (x > e[0] + 0.004 && d - L / 2 > e[1] + 0.004)) o.push([x, d - L / 2]);
    }
    const s = new THREE.Shape();
    const pts = [
      ...o
        .slice()
        .reverse()
        .map(([x, z]) => [-x - 0.0, z - 0.045]),
      ...o.map(([x, z]) => [x + 0.0, z - 0.045]),
    ];
    // a long splitter reaches further ahead of the nose, fading out toward the wheels
    const far = c.splitter || 0,
      zn = Math.min(...pts.map((q) => q[1]));
    pts.forEach(([x, z], i) => {
      const k = far * (1 - smooth(0.1, 0.75, z - zn)),
        X = x * (c.splitTuck || 1.02 + 0.05 * (far ? 1 : 0));
      i ? s.lineTo(X, -(z - k)) : s.moveTo(X, -(z - k));
    });
    const e = new THREE.ExtrudeGeometry(s, { depth: 0.014, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 1 });
    e.rotateX(-Math.PI / 2);
    e.translate(0, y - 0.03, 0);
    if (!c.roadster) b.add(M.matte, e);
  }
  const zb = Math.max(-0.6, Math.min(0, (Rr(0, 0.28) || Rr(0, 0.36) || { z: L / 2 }).z - L / 2, sh.bot(L) > 0.28 ? -0.42 : 0));
  for (let i = -3; i <= 3 && !c.diffuser && !c.roadster && !c.tray && !c.rearFins; i++)
    b.add(
      M.matte,
      extrudeX(
        [
          [L / 2 - 0.45, 0.14],
          [L / 2 - 0.06, 0.2],
          [L / 2 - 0.04, 0.31],
          [L / 2 - 0.4, 0.24],
        ],
        0.008,
        i * 0.15,
      ).translate(0, 0, zb),
    );
  if (sh.bot(L) <= 0.28 && !c.tray) b.add(M.matte, box(W * 1.15, 0.012, 0.5, 0, 0.2, L / 2 - 0.28 + zb, -0.16));
  yield;
  // exhaust
  if (c.hexExhaust)
    // wide six-sided outlets with a honeycomb set back inside
    for (const [x, y] of c.exhaust) {
      const z = (Rr(x, y) || { z: L / 2 }).z,
        r = 0.112,
        hex = (p, n = 6) =>
          new THREE.LatheGeometry(
            p.map((q) => new THREE.Vector2(...q)),
            n,
          )
            .toNonIndexed()
            .rotateX(Math.PI / 2)
            .rotateZ(Math.PI / 6)
            .scale(1.35, 0.85, 1),
        flat = (g) => (g.computeVertexNormals(), g);
      b.add(
        M.gloss,
        tf(
          flat(
            hex([
              [r - 0.02, -0.2],
              [r - 0.016, 0],
              [r - 0.004, 0.014],
              [r, 0.004],
              [r, -0.2],
            ]),
          ),
          x,
          y,
          z + 0.012,
        ),
      );
      b.add(
        M.steel,
        tf(
          flat(
            hex([
              [r - 0.022, -0.02],
              [r - 0.021, 0.001],
              [r - 0.017, 0.002],
            ]),
          ),
          x,
          y,
          z + 0.012,
        ),
      );
      b.add(M.void, tf(new THREE.CircleGeometry(r - 0.018, 6).scale(1.35, 0.85, 1), x, y, z - 0.07));
      if (!lite)
        for (let i = -5; i <= 5; i++)
          for (let j = -3; j <= 3; j++) {
            const hx = (i + (j & 1) / 2) * 0.022,
              hy = j * 0.019;
            if (Math.abs(hy) > 0.07 || Math.abs(hx) > 0.118 - Math.abs(hy) * 0.8) continue;
            b.add(M.matte, tf(new THREE.RingGeometry(0.0095, 0.0125, 6), x + hx, y + hy, z - 0.045));
          }
    }
  for (const [x, y] of c.exOval || c.hexExhaust ? [] : c.exhaust) {
    const hit = Rr(x, y),
      // below the bumper edge the ray reaches the nose instead
      h = hit && hit.z > 0 ? hit : { z: L / 2 - 0.12 },
      r = c.roadster ? 0.054 : c.open ? 0.046 : c.id === 'vortex' ? 0.07 : c.hyper ? 0.058 : c.tip || 0.048;
    b.add(
      c.tipDark ? M.burnt : c.roadster ? M.steel : M.chrome,
      tf(
        new THREE.LatheGeometry(
          [
            [r - 0.004, -0.22],
            [r - 0.004, 0.0],
            [r, 0.012],
            [r + 0.005, 0.004],
            [r + 0.005, -0.22],
          ].map((q) => new THREE.Vector2(...q)),
          28,
        ),
        x,
        y,
        h.z + 0.025 + (c.tipOut || 0),
        Math.PI / 2,
      ),
    );
    b.add(M.void, tf(new THREE.CircleGeometry(r - 0.003, 20), x, y, h.z - 0.07 + (c.tipOut || 0)));
  }
  yield;
  // door handles, mirrors, wipers, antenna
  const hy = sh.belt(c.door[1]) - 0.12,
    sideGlass = [];
  yield;
  // door-mirror glass: its UVs pick the outer third of the wide rear view (see MIRROR in main.js)
  const glass = (ge, s, x, y, z, ry) => {
    if (lite) return b.add(M.gloss, tf(ge, x, y, z, 0, ry));
    const uv = ge.attributes.uv,
      a = s > 0 ? 0.31 : 1,
      e = s > 0 ? 0 : 0.69;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, lerp(a, e, uv.getX(i)), lerp(0.06, 0.9, uv.getY(i)));
    const m = new THREE.Mesh(tf(ge, x, y, z, 0, ry), M.gloss);
    g.add(m);
    sideGlass.push(m);
  };
  for (const s of [-1, 1]) {
    if (c.handle) {
      // rounded pull with a lock at its back end, in a shallow dark cup
      const [d, y] = c.handle,
        z = d - L / 2,
        x = sh.sideX(z, y),
        pill = (l, h, w) => new THREE.CapsuleGeometry(h, l, 6, 18).rotateX(Math.PI / 2).scale(w / h, 1, 1);
      b.add(M.gloss, tf(pill(0.2, 0.0285, 0.004), s * x, y, z));
      b.add(paint, tf(pill(0.2, 0.024, 0.013), s * (x + 0.004), y + 0.002, z));
      b.add(M.void, tf(pill(0.085, 0.009, 0.004), s * (x + 0.0135), y - 0.012, z - 0.015));
      b.add(
        M.chrome,
        tf(new THREE.CylinderGeometry(0.009, 0.009, 0.004, 18).rotateZ(Math.PI / 2), s * (x + 0.017), y + 0.002, z + 0.1),
      );
    }
    for (const q of c.flushDoor || c.handle ? [] : c.door.slice(1)) {
      const z = q - 0.14 - L / 2;
      b.add(paint, rbox(0.022, 0.026, 0.15, 0.008, s * (sh.sideX(z, hy) + 0.008), hy, z));
      b.add(M.void, box(0.004, 0.034, 0.11, s * (sh.sideX(z, hy) + 0.001), hy - 0.004, z + 0.004));
    }
    if (c.leaf) {
      const z0 = (c.leafD || 1.2) - L / 2,
        skin = c.capBlack ? M.carbon : paint,
        bx = W * 0.84,
        yb0 = castY(sh.tris, bx, z0) - 0.004;
      b.add(
        skin,
        tube(
          [
            [s * bx, yb0, z0],
            [s * (bx + 0.025), yb0 + 0.07, z0 - 0.015],
            [s * (bx + 0.085), yb0 + 0.14, z0 - 0.035],
            [s * (bx + 0.18), yb0 + 0.178, z0 - 0.045],
          ],
          0.0085,
          20,
          8,
        ),
      );
      const lf = new THREE.SphereGeometry(1, 24, 16),
        a = lf.attributes.position;
      for (let i = 0; i < a.count; i++) {
        const x = a.getX(i),
          k = 1 - 0.8 * Math.max(0, x) ** 1.6 - 0.25 * Math.max(0, -x) ** 2;
        a.setXYZ(i, x * 0.135 + 0.01, a.getY(i) * 0.047 * k + 0.012 * x * x, Math.min(a.getZ(i), 0.3) * 0.07 * k);
      }
      lf.computeVertexNormals();
      b.add(skin, tf(s < 0 ? lf.rotateY(0).scale(-1, 1, 1) && flipG(lf) : lf, s * (bx + 0.28), yb0 + 0.19, z0 - 0.045));
      glass(new THREE.CircleGeometry(1, 28).scale(0.098, 0.036, 1), s, s * (bx + 0.265), yb0 + 0.19, z0 - 0.018, 0);
      continue;
    }
    const md = c.mirD || c.qw[0] - 0.03,
      my = sh.belt(md) + (c.flute ? 0.135 : 0.1),
      mx = W * 0.98 + (c.flute ? -0.035 : 0.05),
      mz = md - L / 2;
    const shell = new THREE.SphereGeometry(1, 28, 18);
    const a = shell.attributes.position;
    for (let i = 0; i < a.count; i++) {
      let x = a.getX(i),
        y = a.getY(i),
        z = a.getZ(i);
      z = z > 0.25 ? 0.25 : z;
      x = Math.sign(x) * Math.abs(x) ** 0.7;
      y = Math.sign(y) * Math.abs(y) ** 0.75;
      a.setXYZ(i, x * 0.1, y * 0.062, z * 0.095);
    }
    shell.computeVertexNormals();
    b.add(c.capBlack ? M.carbon : paint, tf(shell, s * mx, my, mz, 0, -s * 0.12));
    glass(new THREE.PlaneGeometry(0.172, 0.1), s, s * mx, my, mz + 0.0262, -s * 0.12);
    b.add(
      c.dents ? paint : M.gloss,
      c.flute
        ? rbox(0.11, 0.03, 0.07, 0.012, s * (mx - 0.015), my - 0.085, mz, 0, 0, s * 1.15)
        : rbox(0.14, c.dents ? 0.034 : 0.022, 0.05, 0.008, s * (mx - 0.1), my - 0.055, mz + 0.0, 0, 0, s * 0.35),
    );
  }
  const wy = (d) => sh.top(d);
  if (c.screen) {
    // one long arm pivoting at the tip of the bowed screen, and a silver crest just ahead of it
    const on = (x, d, o) => [x, castY(all, x, d - L / 2) + o, d - L / 2],
      a = c.screen[0],
      arm = [];
    for (let i = 0; i <= 10; i++) arm.push(on(lerp(0.02, -0.56, i / 10), a + 0.02 + 0.5 * (i / 10) ** 1.5, i ? 0.014 : 0.024));
    b.add(M.black, tube(arm, 0.007, 24, 6));
    const [, y, z] = on(0, a - 0.07, 0);
    b.add(M.gloss, tf(new THREE.SphereGeometry(1, 28, 12).scale(0.062, 0.012, 0.135), 0, y - 0.002, z + 0.01, 0.12));
    b.add(M.chrome, tf(new THREE.SphereGeometry(1, 24, 12).scale(0.034, 0.008, 0.05), 0, y + 0.009, z - 0.02, 0.12));
  }
  for (const x of c.screen ? [] : [-0.5, 0.12]) {
    const a = [x, wy(c.cowl + 0.05) + 0.012, c.cowl + 0.05 - L / 2],
      e = [x + 0.5, wy(c.cowl + 0.16) + 0.004, c.cowl + 0.16 - L / 2];
    b.add(M.black, tube([a, [lerp(a[0], e[0], 0.5), lerp(a[1], e[1], 0.5) + 0.012, lerp(a[2], e[2], 0.5)], e], 0.006, 10, 5));
  }
  if (c.id !== 'vortex' && c.fin !== 0)
    b.add(
      M.gloss,
      extrudeX(
        [
          [c.roofR - 0.22 - L / 2, sh.top(c.roofR - 0.22) - 0.005],
          [c.roofR - 0.06 - L / 2, sh.top(c.roofR - 0.06) - 0.005],
          [c.roofR - 0.07 - L / 2, sh.top(c.roofR - 0.1) + 0.055],
          [c.roofR - 0.1 - L / 2, sh.top(c.roofR - 0.1) + 0.055],
        ],
        0.018,
      ),
    );
  yield;
  // pop-up headlamps: a lid cut from the bonnet itself, hinged at its rear edge
  const pops = [];
  if (c.pop) {
    const {
        x: [x0, x1],
        d: [d0, d1],
        open,
      } = c.pop,
      nx = 10,
      nz = 8,
      xc = (x0 + x1) / 2,
      zh = d1 - L / 2,
      len = d1 - d0,
      hw = (x1 - x0) / 2,
      yh = castY(all, xc, zh);
    const sheet = (s, grow, lift, ox, oy, oz) => {
      const P = [],
        I = [];
      for (let i = 0; i <= nx; i++)
        for (let j = 0; j <= nz; j++) {
          // rounded front corners
          const t = j / nz,
            u = lerp(-1, 1, i / nx) * (1 - 0.09 * smooth(0.7, 1, 1 - t) ** 2),
            x = xc + u * (hw + grow),
            z = lerp(d0 - grow, d1 + grow, t) - L / 2;
          P.push(s * x - ox, castY(all, x, z) + lift - oy, z - oz);
        }
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < nz; j++) {
          const a = i * (nz + 1) + j,
            e = a + nz + 1;
          s > 0 ? I.push(a, a + 1, e, a + 1, e + 1, e) : I.push(a, e, a + 1, a + 1, e, e + 1);
        }
      const q = new THREE.BufferGeometry();
      q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      q.setIndex(I);
      q.computeVertexNormals();
      return q;
    };
    for (const s of [-1, 1]) {
      b.add(M.void, sheet(s, 0.006, 0.0022, 0, 0, 0));
      const pop = new THREE.Group(),
        pb = new Bag(),
        lid = sheet(s, 0, 0.0045, s * xc, yh, zh),
        yf = castY(all, xc, d0 - L / 2) - yh;
      pb.add(paint, lid);
      const hgt = Math.sin(open) * len * 0.96;
      // housing behind the lamp, in lid space: it folds away under the bonnet when shut
      const back = Math.tan(open) * hgt;
      // on a rounded nose the whole lamp leans with the bonnet, or its corners would stand out when shut
      const hold = new THREE.Group(),
        hb = new Bag();
      if (!c.fold) {
        const e = 0.95 * hw,
          ht = [d0 + 0.012, d1].map((d) => [
            castY(all, xc - e, d - L / 2),
            castY(all, xc + e, d - L / 2),
            castY(all, xc, d - L / 2),
          ]);
        hold.rotation.z = s * Math.atan((ht[0][1] - ht[0][0] + ht[1][1] - ht[1][0]) / (4 * e));
        hold.position.y = Math.min(0, ...ht.map((q) => (q[0] + q[1]) / 2 - q[2])) - 0.004;
      }
      hb.add(
        M.black,
        extrudeX(
          [
            [0, -0.006],
            [-len + 0.012, yf - 0.004],
            [-len + 0.012 + back, yf - hgt],
          ],
          hw * 1.9,
        ),
      );
      const face = new THREE.Group();
      face.position.set(0, yf - 0.006, -len + 0.006);
      face.rotation.x = -open;
      const fb = new Bag(),
        fh = hgt * 0.98;
      fb.add(M.gloss, rbox(hw * 1.92, fh, 0.02, 0.006, 0, -fh / 2, 0.006));
      for (const [lx, w] of [
        [-0.5, 0.86],
        [0.5, 0.86],
      ]) {
        fb.add(M.chrome, rbox(hw * w, fh * 0.72, 0.012, 0.005, lx * hw * 0.94, -fh * 0.52, -0.003));
        fb.add(headMat, rbox(hw * w * 0.82, fh * 0.52, 0.01, 0.004, lx * hw * 0.94, -fh * 0.52, -0.007));
      }
      fb.meshes(face, false);
      pb.meshes(pop, false);
      hb.meshes(hold, false);
      hold.add(face);
      pop.add(hold);
      pop.position.set(s * xc, yh, zh);
      pop.userData.open = open;
      g.add(pop);
      pops.push(pop);
    }
  }
  yield;
  // plate and badge
  yield;
  // the plate sits proud of the bodywork on its own plinth, tilted to match, so nothing can cut through it
  const plates = [],
    mount = (dir, y, hh) => {
      const tl = c.tailLine,
        cast = tl ? (x, y) => ({ z: lerp(tl[0][1], tl[1][1], (y - tl[0][0]) / (tl[1][0] - tl[0][0])) }) : dir > 0 ? F : Rr,
        P = [];
      for (const x of [0, 0.09, 0.18, 0.255])
        for (const k of [-1, -0.5, 0, 0.5, 1]) {
          const h = cast(x, y + k * hh);
          if (h) P.push([y + k * hh, h.z * -dir]);
        }
      if (!P.length) return;
      const up = P.filter((a) => a[0] > y),
        dn = P.filter((a) => a[0] < y),
        av = (l) => l.reduce((a, e) => a + e[1], 0) / l.length,
        sl = up.length && dn.length ? Math.max(-0.3, Math.min(0.3, (av(up) - av(dn)) / (hh * 1.5))) : 0;
      let z = -9;
      for (const [a, e] of P) z = Math.max(z, e - sl * (a - y));
      const o = new THREE.Group();
      o.position.set(0, y, (z + 0.006) * -dir);
      o.rotation.set(Math.atan(sl), dir > 0 ? Math.PI : 0, 0, 'YXZ');
      if (lite) o.userData.lite = 1;
      const add = (ge, m, zz = 0) => {
          const q = new THREE.Mesh(ge, m);
          q.position.z = zz;
          o.add(q);
          return q;
        },
        base = add(rbox(1, 1, 0.07, 0.012), M.matte, -0.032),
        frame = add(rbox(1, 1, 0.012, 0.004), M.gloss, 0.004),
        face = add(
          new THREE.PlaneGeometry(1, 1),
          std({ roughness: 0.42, metalness: 0, envMapIntensity: 0.6, emissiveIntensity: 0.1, emissive: 0xffffff }),
          0.0112,
        );
      g.add(o);
      plates.push({ o, base, frame, face, rear: dir < 0 });
    };
  mount(-1, c.plateY || 0.44, 0.088);
  if (c.frontPlate) mount(1, c.frontPlate, 0.06);
  setPlate({ plates }, c.plate || 'jp', plate);
  const by = c.badgeY || c.rounds ? c.badgeY || 0.79 : c.wing === 'active' ? 0.78 : c.tailPoly[0][1] - 0.06,
    bx = 0,
    bh = Rr(bx, by);
  if (bh) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(0.2, 0.05),
      new THREE.MeshStandardMaterial({
        map: badgeTex(c.badge),
        transparent: true,
        metalness: 0.8,
        roughness: 0.2,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    );
    const n = new V3(...bh.n);
    m.position.set(bx, by, bh.z).addScaledVector(n, 0.006);
    m.quaternion.setFromUnitVectors(new V3(0, 0, 1), n);
    g.add(m);
  }
  yield;
  // wings: a part of their own on the player's car so the garage can swap them
  let endX = W * 0.88;
  while (endX > W * 0.6 && castY(all, endX, L / 2 - 0.22) < 0.5) endX -= 0.01;
  const wp = {
      top: sh.top,
      c,
      dy: sh.top(L - 0.2),
      roofY: sh.top(c.roofR - 0.2),
      paint,
      endX,
      endY: castY(all, endX, L / 2 - 0.22),
    },
    wingG = new THREE.Group();
  g.add(wingG);
  if (lite) buildWing((...a) => b.add(...a), c.wing, wp);
  else setWing({ wingG, wp }, c.wing);
  yield;
  // thin shelf that follows the nose (dir -1) or the tail (dir 1) at one height
  const shelf = (dir, y, x0, proud, depth, th, bow = 0) => {
    const o = [],
      sp = new THREE.Shape();
    for (let k = -16; k <= 16; k++) {
      const x = (k / 16) * x0,
        h = (dir < 0 ? F : Rr)(Math.abs(x), y);
      if (h) o.push([x, h.z + dir * proud, h.z - dir * depth]);
    }
    o.forEach(([x, z], i) => (i ? sp.lineTo(x, -z) : sp.moveTo(x, -z)));
    o.reverse().forEach(([x, , z]) => sp.lineTo(x, -z));
    const e = new THREE.ExtrudeGeometry(sp, { depth: th, bevelEnabled: false }).rotateX(-Math.PI / 2),
      a = e.attributes.position;
    for (let i = 0; i < a.count; i++) a.setY(i, a.getY(i) + y + bow * (a.getX(i) / x0) ** 2);
    return e;
  };
  if (c.maw) {
    // open mouth: a carbon shelf across it, upright vanes, and fences on the splitter tips
    b.add(M.matte, shelf(-1, 0.225, 0.66, 0.012, 0.1, 0.012, 0.02));
    for (const s of [-1, 1]) {
      for (const x of [0.3, 0.66]) {
        const u = F(x, 0.32),
          l = F(x, 0.13);
        if (!u || !l) continue;
        b.add(
          M.matte,
          extrudeX(
            [
              [u.z - 0.004, 0.34],
              [l.z - 0.06, 0.1],
              [l.z + 0.1, 0.1],
              [u.z + 0.1, 0.34],
            ],
            0.016,
            s * x,
          ),
        );
      }
      const z0 = 0.36 - L / 2;
      b.add(
        M.matte,
        extrudeX(
          [
            [z0 - 0.06, 0.1],
            [z0 + 0.27, 0.1],
            [z0 + 0.27, 0.2],
            [z0 + 0.16, 0.215],
          ],
          0.012,
          s * (sh.sideX(z0 + 0.15, 0.16) + 0.012),
        ),
      );
    }
  }
  yield;
  // the tail ends in a hard edge: deck and underside meet at a point behind the bodywork
  if (c.lip) {
    const vs = [];
    for (let v = 4.9; v < 9.95; v += 0.1) vs.push(v);
    vs.push(10);
    const rows = [
        ...vs.map((v) => [v, 1]),
        ...vs
          .slice(0, -1)
          .reverse()
          .map((v) => [v, -1]),
      ].map(([v, s]) => {
        const k = smooth(4.9, 6.1, v),
          a = sh.point(L - 0.17, v, 1),
          m = sh.point(L - 0.06, v, 1),
          e = sh.point(L, v, 1);
        return {
          top: [
            [s * a[0], a[1] + 0.0015, a[2]],
            [s * m[0], m[1] + 0.004 + 0.008 * k, m[2]],
            [s * (e[0] + 0.004), e[1] + 0.006 + c.lip[1] * k, e[2] + 0.004 + c.lip[0] * k],
          ],
          low: [
            [s * (e[0] + 0.004), e[1] + 0.006 + c.lip[1] * k, e[2] + 0.004 + c.lip[0] * k],
            [s * e[0] * 0.995, e[1] - 0.02 * k, e[2] - 0.004],
          ],
        };
      }),
      loft = (key) => {
        const P = [],
          I = [],
          n = rows[0][key].length;
        for (const r of rows) for (const q of r[key]) P.push(...q);
        for (let i = 0; i < rows.length - 1; i++)
          for (let j = 0; j < n - 1; j++) {
            const a = i * n + j,
              e = a + n;
            I.push(a, a + 1, e, a + 1, e + 1, e);
          }
        const q = new THREE.BufferGeometry();
        q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
        q.setIndex(I);
        q.computeVertexNormals();
        // face the panel away from the car, whichever way it was wound
        const ny = q.attributes.normal.getY((vs.length - 1) * n);
        if (key === 'top' ? ny < 0 : ny > 0) {
          flipG(q);
          q.computeVertexNormals();
        }
        return q;
      };
    b.add(paint, loft('top'));
    b.add(M.black, loft('low'));
  }
  yield;
  // louvres down the engine spine
  for (let i = 0; i < (c.louvres?.[2] || 0); i++) {
    const [d0, d1, n, w0, w1] = c.louvres,
      t = i / (n - 1),
      d = lerp(d0, d1, t);
    b.add(M.black, rbox(lerp(w0, w1, t) * 2, 0.01, 0.085, 0.004, 0, castY(all, 0, d - L / 2) + 0.004, d - L / 2, -0.1));
  }
  yield;
  // full-width diffuser: a rising tray with upright strakes and a carbon trailing edge
  for (const q of c.rearFins || [])
    for (const s of [-1, 1]) {
      const e = (Rr(q, 0.46) || { z: L / 2 }).z;
      b.add(
        M.gloss,
        extrudeX(
          [
            [e - 0.06, 0.6],
            [e + 0.03, 0.61],
            [e + 0.05, 0.52],
            [e - 0.08, 0.26],
            [e - 0.34, 0.2],
            [e - 0.34, 0.32],
          ],
          0.016,
          s * q,
        ),
      );
    }
  if (c.diffuser) {
    const e = (Rr(0, 0.4) || { z: L / 2 }).z - 0.01;
    b.add(
      M.matte,
      extrudeX(
        [
          [e - 0.8, 0.12],
          [e, 0.325],
          [e, 0.345],
          [e - 0.8, 0.14],
        ],
        W * 1.3,
      ),
    );
    b.add(M.carbon, rbox(W * 1.3, 0.016, 0.06, 0.005, 0, 0.342, e + 0.01, -0.2));
    for (const x of [-0.66, -0.4, -0.14, 0.14, 0.4, 0.66]) {
      const o = Math.abs(x) > 0.6 ? 0.02 : 0;
      b.add(
        o ? M.carbon : M.matte,
        extrudeX(
          [
            [e - 0.3, 0.19],
            [e - 0.06 + o, 0.165 - o],
            [e + 0.03 + o, 0.185 - o],
            [e + 0.015 + o, 0.345],
            [e - 0.1, 0.32],
          ],
          0.014,
          x,
        ),
      );
    }
  }
  yield;
  // rear cavity: two shelves, reflectors, and one oval tailpipe split down the middle
  if (c.exOval) {
    const [w, h, y] = c.exOval,
      z = Rr(0, y).z,
      ring = [];
    b.add(M.matte, shelf(1, y - 0.07, 0.7, 0.006, 0.08, 0.011, 0.018), shelf(1, y - 0.13, 0.7, 0.004, 0.08, 0.011, 0.012));
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2,
        p = (q) => Math.sign(q) * Math.abs(q) ** 0.62;
      ring.push([p(Math.cos(a)) * w, y + p(Math.sin(a)) * h, 0]);
    }
    const band = (k, z0, z1) => {
        const P = [],
          I = [];
        for (let i = 0; i <= 48; i++) {
          const q = ring[i % 48];
          P.push(q[0] * k, y + (q[1] - y) * k, z0, q[0] * k, y + (q[1] - y) * k, z1);
          if (i < 48) I.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
        }
        const q = new THREE.BufferGeometry();
        q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
        q.setIndex(I);
        q.computeVertexNormals();
        return q;
      },
      lipR = ring.map((q) => [q[0], q[1], z + 0.035]);
    lipR.push(lipR[0]);
    b.add(M.chrome, tube(lipR, 0.007, 96, 8), band(1.03, z - 0.08, z + 0.035), box(0.01, h * 1.9, 0.07, 0, y, z - 0.01));
    const cap = new THREE.Shape(ring.map((q) => new THREE.Vector2(q[0] * 0.98, q[1])));
    b.add(M.void, new THREE.ShapeGeometry(cap).translate(0, 0, z - 0.02));
    for (const s of [-1, 1])
      b.add(tail2, rbox(0.13, 0.022, 0.02, 0.006, s * 0.42, y - 0.095, Rr(0.42, y - 0.095).z - 0.006, 0, s * 0.1));
  }
  yield;
  // blade across the mouth of the side intake
  if (c.blade) {
    const [d0, d1, y0, y1] = c.blade,
      n = 16;
    for (const s of [-1, 1]) {
      const P = [],
        I = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n,
          z = lerp(d0, d1, t) - L / 2,
          y = lerp(y0, y1, t),
          h = 0.008 + 0.034 * Math.sin(Math.PI * t ** 0.7),
          x = Math.max(sh.sideX(z, y), sh.sideX(z - 0.12, y) - 0.02) + 0.004 + 0.02 * t;
        P.push(
          s * (x - 0.03),
          y - h,
          z,
          s * (x + 0.012),
          y - h * 0.3,
          z,
          s * (x + 0.012),
          y + h * 0.3,
          z,
          s * (x - 0.03),
          y + h,
          z,
        );
      }
      for (let i = 0; i < n; i++)
        for (let j = 0; j < 3; j++) {
          const a = i * 4 + j,
            e = a + 4;
          s > 0 ? I.push(a, a + 1, e, a + 1, e + 1, e) : I.push(a, e, a + 1, a + 1, e, e + 1);
        }
      const q = new THREE.BufferGeometry();
      q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      q.setIndex(I);
      const f = q.toNonIndexed();
      f.computeVertexNormals();
      b.add(M.carbon, f);
    }
  }
  yield;
  // hypercar aero: roof scoop, dorsal fin, dive planes
  if (c.hyper) {
    const P = (d, o) => [d - L / 2, sh.top(d) + o],
      fin = [];
    for (let i = 0; i <= 12; i++) fin.push(P(lerp(c.roofR + 0.1, L - 0.3, i / 12), -0.03));
    fin.push([L / 2 - 0.16, sh.top(L - 0.3) + 0.3], [L / 2 - 0.3, sh.top(L - 0.3) + 0.33]);
    for (let i = 1; i < 9; i++) {
      const t = i / 9;
      fin.push(P(lerp(L - 0.75, c.roofR + 0.1, t), lerp(0.24, 0.0, t ** 0.8)));
    }
    if (!c.clean) b.add(M.carbon, extrudeX(fin, 0.014));
    const d0 = c.roofF + 0.18,
      n = 14,
      m = 14,
      Q = [],
      I = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        d = lerp(d0, c.roofR + 0.5, t),
        h = 0.055 * (1 - t ** 2.4) + 0.004,
        w = lerp(0.2, 0.09, t);
      for (let k = 0; k <= m; k++) {
        const a = (k / m) * Math.PI;
        Q.push(Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.6 * w, sh.top(d) - 0.012 + Math.sin(a) ** 0.6 * h, d - L / 2);
      }
    }
    for (let i = 0; i < n; i++)
      for (let k = 0; k < m; k++) {
        const a = i * (m + 1) + k,
          e = a + m + 1;
        I.push(a, a + 1, e, a + 1, e + 1, e);
      }
    const q = new THREE.BufferGeometry();
    q.setAttribute('position', new THREE.Float32BufferAttribute(Q, 3));
    q.setIndex(I);
    q.computeVertexNormals();
    if (!c.clean) b.add(M.carbon, q);
    const r = Q.slice(0, (m + 1) * 3),
      cap = [];
    for (let k = 1; k < m; k++)
      cap.push(r[0], r[1], r[2] + 0.03, r[k * 3 + 3], r[k * 3 + 4], r[2] + 0.03, r[k * 3], r[k * 3 + 1], r[2] + 0.03);
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.Float32BufferAttribute(cap, 3));
    cg.computeVertexNormals();
    if (!c.clean) b.add(M.void, cg);
    for (const s of [-1, 1])
      for (const [y, d0, l] of c.clean
        ? [[0.29, 0.1, 0.22]]
        : [
            [0.28, 0.2, 0.34],
            [0.4, 0.27, 0.27],
          ]) {
        const T = [],
          n = 8,
          J = [];
        for (let i = 0; i <= n; i++) {
          const t = i / n,
            z = d0 + l * t - L / 2,
            x = sh.sideX(z, y),
            o = (c.clean ? 0.045 : 0.075) * t ** 0.6;
          for (const [a, e] of [
            [-0.03, 0],
            [o, 0.012],
          ])
            for (const h of [0, 0.008]) T.push(s * (x + a), y + t * (c.clean ? 0.13 : 0.05) + e + h, z);
        }
        for (let i = 0; i < n; i++) {
          const a = i * 4,
            e = a + 4;
          for (const [p, q] of [
            [1, 3],
            [3, 2],
            [2, 0],
          ])
            J.push(a + p, e + p, a + q, a + q, e + p, e + q);
        }
        J.push(n * 4, n * 4 + 1, n * 4 + 2, n * 4 + 1, n * 4 + 3, n * 4 + 2);
        if (s < 0) for (let i = 0; i < J.length; i += 3) [J[i], J[i + 1]] = [J[i + 1], J[i]];
        const v = new THREE.BufferGeometry();
        v.setAttribute('position', new THREE.Float32BufferAttribute(T, 3));
        v.setIndex(J);
        const f = v.toNonIndexed();
        f.computeVertexNormals();
        b.add(M.carbon, f);
      }
  }
  yield;
  // stored bodywork replaces the shell's own
  let scan = null,
    liner = null;
  if (c.scan) {
    b.m.clear();
    g.clear();
    pops.length = sideGlass.length = 0;
    g.add(wingG);
    for (const q of plates) g.add(q.o);
    scan = scanBody(c, { paint, pane, M, g, tail, lite });
    if (scan.roof) {
      // rivals keep it on; the player's car shows it as the garage says
      scan.roof.visible = lite || !!c.hardtop;
      if (!lite) {
        // the stored roof stands in for the lofted one
        if (topG) g.remove(topG);
        topG = scan.roof;
      }
    }
    if (!lite && scan.outer) sh.skin = scanSide(c.scan);
    // the headlining does not follow a scanned body exactly, so its edges could poke out: only there from the driver's seat
    if (K) {
      liner = new THREE.Mesh(toGeo(cabinSkin(p.paint.concat(p.trim || []), c), { off: -0.03 }), K.liner);
      liner.visible = cockpit;
      g.add(liner);
    }
    if (!lite)
      for (const s of [-1, 1]) glass(squircle(c.mirG[3], c.mirG[4]), s, s * c.mirG[0], c.mirG[1], c.mirG[2], -s * c.mirG[5]);
    // a body modelled without door mirrors gets a pair of slim pods to carry the glass
    if (c.mirPod) {
      const [mx, my, mz, mw, mh] = c.mirG,
        wall = scanSide(c.scan)(mz - 0.06, my - 0.09);
      for (const s of [-1, 1]) {
        const pod = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14, 0, Math.PI), paint),
          x0 = (wall < 2 ? wall : mx - 0.12) - 0.02,
          arm = new THREE.Mesh(new THREE.BoxGeometry(Math.hypot(mx - x0, 0.07), 0.016, 0.05), M.black);
        pod.scale.set(mw * 0.6, mh * 0.72, 0.1);
        pod.rotation.y = Math.PI;
        pod.position.set(s * mx, my, mz - 0.008);
        arm.position.set((s * (mx + x0)) / 2, my - 0.06, mz - 0.05);
        arm.rotation.z = s * Math.atan2(0.07, mx - x0);
        pod.castShadow = arm.castShadow = true;
        g.add(pod, arm);
      }
    }
  }
  yield;
  // cabin
  const eye = new V3(
      0.36,
      sh.top(c.roofF + 0.3) - (c.eyeD || (c.id === 'vortex' ? 0.15 : 0.19)),
      c.roofF + 0.34 + (c.eyeZ || 0) - L / 2,
    ),
    cz = c.cowl - L / 2,
    cy = sh.top(c.cowl),
    sw = new V3(0.36, eye.y - 0.31, eye.z - 0.5),
    dw = W * 1.6;
  const bol = K ? K.perf : M.red,
    SE = K ? K.seat : M.seat;
  yield;
  // lowest point of the roof above a seat part
  const lid = (x, z, hw) => {
      let m = 9;
      // open cars count too: their roof can be put back on
      for (const i of [-1, 0, 1]) for (const k of [-0.1, 0, 0.08]) m = Math.min(m, castY(all, x + i * hw, z + k));
      return m;
    },
    seat = (x, z) => {
      // the seat sinks until its back and headrest clear the roof
      const dn = Math.min(0, lid(x, z + 0.14, 0.27) - 0.04 - (eye.y - 0.03)),
        hr = Math.min(eye.y + 0.02, lid(x, z + 0.28, 0.13) - 0.035 - 0.115);
      b.add(
        SE,
        rbox(0.5, 0.16, 0.5, 0.05, x, Math.max(eye.y - 0.72, sh.bot(L / 2) + 0.11), z - 0.1, 0.12),
        rbox(0.46, 0.62, 0.14, 0.05, x, eye.y - 0.36 + dn, z + 0.2, 0.22),
        rbox(0.26, 0.2, 0.1, 0.04, x, hr, z + 0.28, 0.2),
      );
      for (const s of [-1, 1]) b.add(bol, rbox(0.09, 0.5, 0.2, 0.035, x + s * 0.22, eye.y - 0.4 + dn, z + 0.14, 0.22));
    };
  yield;
  // one-piece carbon bucket: dark centre, coloured wings, harness
  const bucket = (x, z) => {
    const dn = Math.min(0, lid(x, z + 0.3, 0.16) - 0.04 - (eye.y + 0.12)),
      cv = new THREE.CatmullRomCurve3(
        [
          [-0.36, -0.63],
          [-0.2, -0.665],
          [0.02, -0.7],
          [0.15, -0.64],
          [0.2, -0.42],
          [0.255, -0.18],
          [0.29, 0.0],
          [0.315, 0.12],
        ].map(([a, e]) => new V3(0, Math.max(eye.y + e + dn, sh.bot(L / 2) + 0.12), z + a)),
      ),
      wide = [0.2, 0.225, 0.245, 0.25, 0.235, 0.25, 0.14, 0.115],
      wrap = [0.05, 0.08, 0.12, 0.15, 0.15, 0.1, 0.035, 0.02],
      pick = (l, t) => {
        const k = Math.min(l.length - 2, (t * (l.length - 1)) | 0);
        return lerp(l[k], l[k + 1], smooth(0, 1, t * (l.length - 1) - k));
      },
      nt = 48,
      sheet = (u0, u1, nu, off) => {
        const P = [],
          I = [],
          U = [];
        for (let i = 0; i <= nt; i++) {
          const t = i / nt,
            p = cv.getPoint(t),
            q = cv.getTangent(t),
            // toward the driver: up on the cushion, forward on the back
            n = [q.z, -q.y],
            hw = pick(wide, t),
            wr = pick(wrap, t);
          for (let j = 0; j <= nu; j++) {
            const u = lerp(u0, u1, j / nu),
              k = wr * Math.abs(u) ** 2.6 + off + (Math.abs(u) > 0.5 && off > 0 ? 0.012 : 0);
            P.push(x + u * (hw + (off < 0 ? 0.008 : 0)), p.y + n[0] * k, p.z + n[1] * k);
            U.push(u, t);
          }
        }
        for (let i = 0; i < nt; i++)
          for (let j = 0; j < nu; j++) {
            const a = i * (nu + 1) + j,
              e = a + nu + 1;
            I.push(a, a + 1, e, a + 1, e + 1, e);
          }
        const q = new THREE.BufferGeometry();
        q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
        q.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
        q.setIndex(I);
        q.computeVertexNormals();
        // the padding must face the driver
        const mid = ((nt / 2) | 0) * (nu + 1) + (nu >> 1);
        if (q.attributes.normal.getZ(mid) > 0 === off > 0) {
          flipG(q);
          q.computeVertexNormals();
        }
        return q;
      };
    b.add(K.carbon, sheet(-1, 1, 24, -0.022));
    b.add(K.top, sheet(-0.52, 0.52, 12, 0.008));
    b.add(K.low, sheet(-1, -0.5, 10, 0.004), sheet(0.5, 1, 10, 0.004));
    for (const s of [-1, 1]) {
      const p = (t, o, dx) => {
        const q = cv.getPoint(t),
          g0 = cv.getTangent(t);
        return [x + s * dx, q.y + g0.z * o, q.z - g0.y * o];
      };
      b.add(K.dark, rbox(0.07, 0.028, 0.02, 0.008, x + s * 0.075, cv.getPoint(0.78).y, cv.getPoint(0.78).z - 0.018, 0.2));
      const belt = tube([p(0.78, 0.022, 0.075), p(0.66, 0.03, 0.07), p(0.52, 0.03, 0.055), p(0.4, 0.04, 0.02)], 0.02, 24, 8),
        a = belt.attributes.position;
      // flatten the tube into webbing
      for (let i = 0; i < a.count; i++) a.setZ(i, a.getZ(i));
      b.add(K.suit, belt);
    }
    b.add(K.metal, rbox(0.06, 0.06, 0.02, 0.01, x, cv.getPoint(0.4).y + 0.03, cv.getPoint(0.4).z - 0.05, -0.5));
  };
  for (const x of [0.36, -0.36]) ((c.cabin === 'bare' || c.bucket) && K ? bucket : seat)(x, eye.z + 0.05);
  b.add(
    K ? K.suit : M.interior,
    box(W * 1.7, 0.05, c.roofR - c.cowl, 0, Math.max(eye.y - 0.86, sh.bot(L / 2) + 0.035), (c.cowl + c.roofR) / 2 - L / 2),
    // with a detailed cabin the tunnel stays low, under the console's own parts
    K
      ? rbox(0.2, 0.15, 1.0, 0.04, 0, Math.max(eye.y - 0.785, sh.bot(L / 2) + 0.05), eye.z - 0.15)
      : rbox(0.2, 0.28, 1.0, 0.04, 0, eye.y - 0.72, eye.z - 0.15),
    box(W * 1.5, 0.5, 0.04, 0, eye.y - 0.5, c.roofR - L / 2 - 0.05),
  );
  if (c.mass > 1300 && c.id !== 'vortex' && !c.open && !c.targa) b.add(M.steel, rollHoop(c, sh, eye));
  yield;
  const cab = lite ? null : yield* buildCabin({ c, M, Bag, rbox, K, eye, cz, cy, W, sh }),
    ip = cab?.ip;
  if (ip) {
    ip.visible = cockpit;
    g.add(ip);
  }
  yield;
  // driver
  const drv = new THREE.Group();
  g.add(drv);
  {
    // the helmet stays clear of the roof skin above the seat, not just the centre line
    const hz = eye.z + 0.09,
      sec = sh.section(hz + L / 2);
    let roof = 9;
    for (let v = 6.5; v < 11; v += 0.05) {
      const q = sh.point(hz + L / 2, v, 1, sec);
      if (Math.abs(q[0] - 0.36) < 0.14) roof = Math.min(roof, q[1]);
    }
    drv.userData = { eye: eye.y, z: eye.z, roof: roof - 0.045, floor: sh.bot(L / 2) + 0.05, lite, M };
    // rivals are one or the other, always the same in the same car
    seatDriver(drv, lite ? (c.id.charCodeAt(0) + c.id.length) % 2 : ATWHEEL.id);
  }
  if (c.lhd) {
    drv.scale.x = -1;
    eye.x = -eye.x;
  }
  if (lite) {
    // rivals: fold every small trim part into two vertex-coloured meshes
    const k = [[], []],
      m2 = new Map();
    for (const [m, gs] of b.m) {
      if (keep.has(m)) {
        m2.set(m === M.wind ? M.glass : m, [...(m2.get(m === M.wind ? M.glass : m) || []), ...gs]);
        continue;
      }
      for (const q of gs) {
        tintGeo(q, m);
        k[m.metalness >= 0.7 ? 0 : 1].push(q);
      }
    }
    b.m = m2;
    b.meshes(g);
    k.forEach((l, i) => {
      if (l.length) g.add(new THREE.Mesh(mergeGeometries(l), i ? LD : WM));
    });
  } else yield* b.steps(g);
  const wheels = [];
  for (const [z, f] of [
    [zf, 1],
    [zr, 0],
  ])
    for (const s of [-1, 1]) {
      yield;
      const w = wheelOf(c, f, c.rim, c.rimColor, lite, c.caliper),
        h = new THREE.Group(),
        x =
          c.track ||
          lerp(sh.sideX(z, c.wheelR + Ra * 0.99), Math.max(sh.sideX(z - Ra, c.wheelR), sh.sideX(z + Ra, c.wheelR)), 0.6) -
            c.tw / 2 +
            0.008 -
            ((f && c.tuckF) || 0);
      h.position.set(s * x, c.wheelR, z);
      const fl = new THREE.Group();
      if (s < 0) fl.rotation.y = Math.PI;
      fl.add(w.spin);
      w.caliper.rotation.x = calAt(!!scan, f, s);
      if (!lite) fl.add(w.caliper);
      h.add(fl);
      g.add(h);
      wheels.push({ hold: h, spin: w.spin, front: f, s, scan: !!scan });
    }
  yield;
  // one coarse stand-in casts the whole car's shadow
  const tg = (yield* trafficSteps(c, 0.2)).geo;
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = false;
  });
  {
    const q = new THREE.Mesh(mergeGeometries([tg.paint.clone(), tg.dark.clone()]).scale(0.975, 0.97, 0.985), SHM);
    q.castShadow = true;
    g.add(q);
  }
  if (lite) {
    // distant rivals swap to a light silhouette
    const near = new THREE.Group(),
      far = new THREE.Group(),
      t = tg,
      sp = g.children[g.children.length - 1];
    near.add(...g.children.slice(0, -1));
    for (const [k, m] of [
      ['paint', paint],
      ['dark', M.gloss],
      ['tail', tail],
      ['head', headMat],
    ])
      if (t[k]) far.add(new THREE.Mesh(t[k], m));
    far.visible = false;
    g.add(near, far);
    g.userData = { near, far };
  }
  g.userData = {
    ...g.userData,
    spec: c,
    K,
    pops,
    topG,
    humpG,
    hood,
    carbonM: M.carbon,
    paint,
    pane,
    wingG,
    wp,
    scanWing: scan?.wing,
    outer: scan?.outer || [],
    liner,
    tail,
    tail2,
    wheels,
    eye,
    interior: ip || null,
    style: cab?.style,
    driver: drv,
    steer: cab?.wheel,
    screens: cab?.screens,
    sideGlass,
    glossM: M.gloss,
    mirror: cab?.mir || null,
    plates,
    half: [W + 0.03, L / 2],
    hoodCam: new V3(0, sh.top(c.cowl * 0.45) + 0.22, c.cowl * 0.42 - L / 2),
  };
  return g;
}
const drain = (it) => {
  let r;
  while (!(r = it.next()).done);
  return r.value;
};
/** The same car in one go. */
export const buildCar = (c, o) => drain(carSteps(c, o));

/* ---------- traffic: merged geometry for instancing ---------- */
function* trafficSteps(c, res = 0.3) {
  const ws = res < 0.15 ? 8 : 20;
  const { p, sh, zf, zr } = yield* carve(c, res),
    b = { paint: new Bag(), dark: new Bag(), tail: new Bag(), head: new Bag() },
    L = c.L;
  const A = (k, n, o) => p[n] && b[k].add(1, toGeo(p[n], o));
  A('paint', 'paint');
  A('dark', 'trim');
  A('dark', 'void');
  A('dark', 'glass');
  A('dark', 'wind');
  A('tail', 'tail');
  A('head', 'head');
  const tr = c.wheelR * (c.tireK || 1),
    ty = tr - (c.bodyUp || 0);
  for (const z of [zf, zr])
    for (const s of [-1, 1]) {
      b.dark.add(
        1,
        tf(new THREE.CylinderGeometry(tr, tr, 0.2, ws), s * (c.hw - 0.13), ty, z, 0, 0, Math.PI / 2),
      );
      b.paint.add(
        1,
        tf(
          new THREE.CylinderGeometry(c.wheelR * 0.62, c.wheelR * 0.55, 0.01, 14),
          s * (c.hw - 0.025),
          ty,
          z,
          0,
          0,
          (-s * Math.PI) / 2,
        ),
      );
    }
  for (const [x, y, r] of c.rounds || []) {
    const h = castZ(sh.tris, x, y, -1);
    if (h) for (const s of [-1, 1]) b.tail.add(1, tf(new THREE.CircleGeometry(r * 0.85, 16), s * x, y, h.z + 0.012));
  }
  for (const s of [-1, 1])
    b.paint.add(1, rbox(0.16, 0.12, 0.09, 0.02, s * (c.hw + 0.08), sh.belt(c.qw[0] + 0.1) + 0.08, c.qw[0] + 0.1 - L / 2));
  b.dark.add(1, box(c.hw * 1.8, 0.25, L - 0.7, 0, 0.36, 0), box(0.36, 0.18, 0.02, 0, 0.55, L / 2 + 0.0));
  return { geo: fin(b), half: [c.hw + 0.05, L / 2], h: c.top[4][1] };
}
export const buildTrafficGeo = (c, res) => drain(trafficSteps(c, res));
const fin = (b) =>
  Object.fromEntries(
    Object.entries(b)
      .filter(([, v]) => v.m.get(1))
      .map(([k, v]) => [k, mergeGeometries(v.m.get(1))]),
  );
export function buildTruckGeo(bus) {
  const b = { paint: new Bag(), dark: new Bag(), tail: new Bag(), head: new Bag() },
    a = (k, ...g) => b[k].add(1, ...g);
  const L = bus ? 11 : 8.4,
    W = 2.4,
    H = bus ? 3.1 : 3.5;
  if (bus) {
    a('paint', rbox(W, H - 0.4, L, 0.12, 0, H / 2 + 0.2, 0));
    a(
      'dark',
      box(W + 0.02, 0.95, L - 1, 0, 2.1, 0.2),
      box(W - 0.2, 1.35, 0.03, 0, 2.2, -L / 2 - 0.005),
      box(W - 0.3, 0.8, 0.03, 0, 2.4, L / 2 + 0.005),
    );
  } else {
    a('paint', rbox(2.3, 2.1, 1.9, 0.12, 0, 1.65, -L / 2 + 0.95), box(W, H - 1.05, L - 2.25, 0, (H + 1.05) / 2, 1.05));
    a(
      'dark',
      box(2.1, 0.85, 0.04, 0, 2.15, -L / 2 - 0.01),
      box(2.33, 0.7, 0.8, 0, 2.1, -L / 2 + 0.8),
      box(2.0, 0.25, L - 0.6, 0, 0.85, 0.1),
      box(2.1, 0.3, 0.05, 0, 0.95, -L / 2 - 0.01),
    );
    for (let i = 0; i < 9; i++) a('dark', box(W + 0.02, 0.02, 0.03, 0, 1.15 + i * 0.27, L / 2 + 0.0));
  }
  a('dark', box(2.3, 0.14, 0.1, 0, 0.52, L / 2 - 0.02));
  for (const z of [-L / 2 + 1.4, L / 2 - 2.3, ...(bus ? [] : [L / 2 - 1.2])])
    for (const s of [-1, 1])
      (a('dark', tf(new THREE.CylinderGeometry(0.48, 0.48, 0.3, 20), s * 1.02, 0.48, z, 0, 0, Math.PI / 2)),
        a('paint', tf(new THREE.CylinderGeometry(0.25, 0.2, 0.01, 14), s * 1.18, 0.48, z, 0, 0, (-s * Math.PI) / 2)));
  for (const s of [-1, 1]) {
    a('tail', box(0.34, 0.15, 0.04, s * 0.92, 0.75, L / 2 + 0.02));
    a('head', box(0.34, 0.2, 0.04, s * 0.86, 0.85, -L / 2 - 0.03));
    a('dark', box(0.1, 0.45, 0.16, s * 1.32, 2.1, -L / 2 + 0.15));
  }
  if (!bus) for (const s of [-0.8, 0, 0.8]) a('tail', box(0.1, 0.05, 0.03, s, H - 0.04, L / 2 + 0.01));
  return { geo: fin(b), half: [1.27, L / 2], h: H };
}

/* ---------- imported GLB ---------- */
export function wrapImported(root, meta) {
  const g = new THREE.Group(),
    inner = new THREE.Group();
  inner.add(root);
  g.add(inner);
  root.updateMatrixWorld(true);
  let bb = new THREE.Box3().setFromObject(root, true),
    s = bb.getSize(new V3());
  if (s.x > s.z) inner.rotation.y = Math.PI / 2;
  const len = Math.max(s.x, s.z),
    k = (meta.L || 4.5) / len;
  inner.scale.setScalar(k);
  if (meta.flip) inner.rotation.y += Math.PI;
  inner.updateMatrixWorld(true);
  bb = new THREE.Box3().setFromObject(inner, true);
  const ce = bb.getCenter(new V3());
  inner.position.set(-ce.x, -bb.min.y, -ce.z);
  inner.updateMatrixWorld(true);
  bb = new THREE.Box3().setFromObject(inner, true);
  s = bb.getSize(new V3());
  const tails = [],
    lamps = /(tail|brake|rear.?l|stop)/i,
    paints = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    for (const m of [].concat(o.material)) {
      if (!m) continue;
      m.envMapIntensity = 1.1;
      const n = m.name + ' ' + o.name;
      if (lamps.test(n) && m.emissive) {
        m.emissive.set(0xff1408);
        tails.push(m);
      } else if (/(paint|body|carros)/i.test(m.name) && m.color) paints.push(m);
    }
  });
  const W = s.x / 2,
    L = s.z,
    H = s.y;
  g.userData = {
    spec: meta.spec,
    tails,
    paints,
    wheels: [],
    half: [Math.min(W, 1.05), L / 2],
    eye: new V3(meta.lhd === false ? 0.36 : -0.36, H * 0.83, -L * 0.02),
    hoodCam: new V3(0, H * 0.78, -L * 0.2),
    imported: true,
  };
  return g;
}
