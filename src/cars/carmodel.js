import * as THREE from 'three';
import { mergeGeometries as mergeRaw } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeShell, split, toGeo, toWalls, castY, castZ, sdPoly } from './shell.js';
import { canvas, lerp, smooth } from '../engine/util.js';
import { plateTexture, plateSize } from './plates.js';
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
const carbonTex = (() => {
  const t = new THREE.CanvasTexture(
    canvas(64, 64, (g) => {
      for (let y = 0; y < 8; y++)
        for (let x = 0; x < 8; x++) {
          const k = (x + y) % 4 < 2;
          g.fillStyle = k ? '#26282b' : '#101113';
          g.fillRect(x * 8, y * 8, 8, 8);
          g.fillStyle = k ? '#303338' : '#16181a';
          g.fillRect(x * 8 + (k ? 1 : 3), y * 8 + 1, 3, 6);
        }
    }),
  );
  t.wrapS = t.wrapT = 1000;
  t.repeat.set(9, 9);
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
export const M = {
  carbon: phy({ map: carbonTex, roughness: 0.42, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08 }),
  matte: std({ color: 0x141518, roughness: 0.62, metalness: 0, envMapIntensity: 0.45 }),
  black: std({ color: 0x0b0c0d, roughness: 0.5, metalness: 0.1 }),
  gloss: phy({ color: 0x050506, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.05 }),
  void: std({ color: 0x030303, roughness: 0.95 }),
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
  meshes(group, shadow = true) {
    for (const [mat, gs] of this.m) {
      const me = new THREE.Mesh(mergeGeometries(gs), mat);
      me.castShadow = shadow && !mat.transparent && (mat.clearcoat > 0 || mat === M.black);
      me.receiveShadow = !mat.transparent;
      group.add(me);
    }
    return group;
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
      for (const k in g.attributes) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      const n = g.attributes.position.count,
        c = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) c.set([mat.color.r, mat.color.g, mat.color.b], i * 3);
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
  turbine: { n: 22, w0: 0.005, w1: 0.017 },
  mesh: { n: 9, w0: 0.013, w1: 0.012, cross: 1 },
  disc: { n: 8 },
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
  const rim = std({ color, roughness: 0.25, metalness: 0.85, side: THREE.DoubleSide }),
    // the barrel sits in shadow behind the spokes
    barrel = std({ color: new THREE.Color(color).multiplyScalar(0.3), metalness: 0.85 });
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
  b.add(
    rim,
    L([
      [rr - 0.014, h * 0.84],
      [rr + 0.006, h * 0.9],
      [rr + 0.006, h * 0.82],
    ]),
  );
  const st = RIMS[style],
    fz = h * 0.62,
    r0 = 0.035,
    r1 = rr - 0.016;
  const spoke = (ang, skew = 0) => {
    const n = lite ? 4 : 8,
      P = [],
      I = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        r = lerp(r0, r1, t),
        w = lerp(st.w0, st.w1, Math.sqrt(t)) * (1 + 0.5 * t ** 6),
        x = fz - 0.035 * Math.sin(Math.PI * (1 - t) * 0.6) + (t > 0.85 ? (t - 0.85) * 0.12 : 0),
        a = ang + skew * t,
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
  for (let i = 0; i < st.n; i++) {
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
    else if (st.cross) b.add(rim, spoke(a, 0.35), spoke(a, -0.35));
    else b.add(rim, spoke(a, st.bend || 0));
  }
  b.add(rim, cyl(0.07, 0.075, 0.05, 28, fz - 0.028, 0, 0, 0, 0, -Math.PI / 2));
  b.add(M.gloss, cyl(0.03, 0.032, 0.02, 20, fz + 0.006, 0, 0, 0, 0, -Math.PI / 2));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * 6.283;
    b.add(M.steel, cyl(0.009, 0.009, 0.022, 6, fz + 0.002, Math.cos(a) * 0.052, Math.sin(a) * 0.052, 0, 0, -Math.PI / 2));
  }
  const dr = rr * 0.8;
  b.add(
    M.disc,
    L(
      [
        [0.05, h * 0.08],
        [dr, h * 0.08],
        [dr, h * 0.08 - 0.026],
        [0.05, h * 0.08 - 0.026],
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
            h * 0.08 + 0.0012,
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
  cg.translate(h * 0.08 - 0.013, 0, 0);
  const caliper = new THREE.Group();
  caliper.add(new THREE.Mesh(cg, calMat(cc)));
  return { spin: g, caliper };
}

/* ---------- carve the shell into materials ---------- */
function carve(c, res) {
  const sh = makeShell(c, res),
    L = c.L;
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
  take('_', (x, y, z, v) =>
    v < 5.4 && x > 0.4 ? Math.min(Math.hypot(y - c.wheelR, z - zf), Math.hypot(y - c.wheelR, z - zr)) - Ra : 1,
  );
  // glasshouse
  const dash = (m) => (x, y, z, v, d) =>
    Math.max((7.92 - m - v) * 0.08, c.cowl + 0.05 - m * 0.08 - d, d - (c.roofF - 0.015 + m * 0.08));
  const rear = (m) => (x, y, z, v, d) =>
    Math.max((7.95 - m - v) * 0.08, c.roofR + 0.03 - m * 0.08 - d, d - (c.deck - 0.02 + m * 0.08));
  const [qa, qb, sl] = c.qw,
    side = (m) => (x, y, z, v, d) => {
      const g = sh.top(d) - sh.belt(d);
      return Math.max(
        (5.75 - m - v) * 0.06,
        (v - 7.28 - m) * 0.06,
        qa - m * 0.08 - d,
        d - (qb + m * 0.08 - (y - sh.belt(qb)) * sl),
        0.09 - m * 0.08 - g,
      );
    };
  const bp = c.door.slice(1, c.four ? 3 : 2).map((q) => q + 0.0),
    pillar = (x, y, z, v, d) => (v > 5 && v < 7.6 ? Math.min(...bp.map((q) => Math.abs(d - q - 0.02))) - 0.035 : 1);
  if (c.open) {
    take('_', (x, y, z, v, d) => Math.max((5.62 - v) * 0.06, c.roofF + 0.07 - d, d - c.roofR));
    take('_', side(0.1));
    take('wind', dash(0));
    take('trim', dash(0.13));
  } else {
    take('trim', (x, y, z, v, d) => Math.max(pillar(x, y, z, v, d), side(0.12)(x, y, z, v, d)));
    take('glass', side(0));
    take('wind', dash(0));
    take('glass', rear(0));
    take('trim', side(0.13));
    take('trim', dash(0.13));
    take('trim', rear(0.13));
  }
  take('trim', (x, y, z, v, d) => Math.max(c.cowl - 0.07 - d, d - c.cowl - 0.05, (6.6 - v) * 0.1));
  // lamps and openings
  const reg =
    (poly, dm, front = true, r = 0.008) =>
    (x, y, z, v, d) =>
      Math.max((front ? d : L - d) - dm, sdPoly(poly, x, y) - r);
  for (const q of c.stripes || []) {
    take('carbon', (x, y, z, v, d) => Math.max(sdPoly(q, x, d), (5.5 - v) * 0.1));
    take('red', (x, y, z, v, d) => Math.max(sdPoly(q, x, d) - 0.013, (5.5 - v) * 0.1));
  }
  if (c.roofLines)
    take('red', (x, y, z, v, d) =>
      Math.max(Math.abs(x - 0.17) - 0.007, (7.85 - v) * 0.08, c.roofF - 0.03 - d, d - c.roofR - 0.1),
    );
  if (c.sideRed)
    take('red', (x, y, z, v, d) => Math.max(c.sideRed[0] - y, y - c.sideRed[1], c.fa + 0.45 - d, d - c.ra + 0.45, (v - 5) * 0.1));
  if (c.rearRed) take('red', reg(c.rearRed, 0.6, false, 0.002));
  for (const q of c.drl || []) take('drl', reg(q, 0.8, true, 0.001));
  if (c.sill)
    take('trim', (x, y, z, v, d) =>
      Math.max(c.sill[0] - y, y - c.sill[1], c.door[0] + 0.02 - d, d - c.door[1] - 0.25, (v - 5) * 0.1),
    );
  for (const [x0, y0, r] of c.headR || [])
    take('head', (x, y, z, v, d) => Math.max(d - 1.1, Math.hypot((x - x0) * 1.05, y - y0) - r));
  if (c.head) take('head', reg(c.head, c.headD));
  if (c.head && hi) take('trim', reg(c.head, c.headD, true, 0.014));
  for (const q of c.intake || []) {
    take('void', reg(q, 0.5));
    if (c.redLine === c.intake.indexOf(q)) take('red', reg(q, 0.5, true, 0.02));
    else if (hi) take('trim', reg(q, 0.5, true, 0.018));
  }
  if (c.fog) take('void', reg(c.fog, 0.6));
  for (const q of c.tails || []) take('tail', reg(q, 0.55, false, 0.001));
  for (const q of c.tailDark || []) take('trim', reg(q, 0.55, false, 0.001));
  if (c.tailPoly) take('tail', reg(c.tailPoly, 0.5, false));
  if (c.tailLink) take('tail2', reg(c.tailLink, 0.4, false));
  if (c.tailPoly && hi) take('trim', reg(c.tailPoly, 0.5, false, 0.015));
  if (c.tailStrip) take('strip', reg(c.tailStrip, 0.4, false, 0.003));
  if (c.rounds)
    for (const [x0, y0, r] of c.rounds) take('void', (x, y, z, v, d) => Math.max(L - d - 0.4, Math.hypot(x - x0, y - y0) - r));
  if (c.void) take('void', reg(c.void, 0.4, false));
  for (const q of c.vents || []) take('void', (x, y, z, v, d) => Math.max(sdPoly(q, x, d) - 0.01, (6 - v) * 0.1));
  if (c.roofTrim) take('carbon', (x, y, z, v, d) => Math.max((7.85 - v) * 0.08, c.roofF - 0.03 - d, d - c.roofR - 0.1));
  if (c.glassRoof) take('glass', (x, y, z, v, d) => Math.max((7.95 - v) * 0.08, c.roofF + 0.02 - d, d - c.roofR + 0.02));
  if (c.roofBlack) take('trim', (x, y, z, v, d) => Math.max((7.3 - v) * 0.08, c.roofF - 0.03 - d, d - c.roofR - 0.1));
  if (c.side) take('void', (x, y, z, v, d) => Math.max(sdPoly(c.side, d, y) - 0.02, (v - 5) * 0.1));
  for (const q of c.carb || []) take('carbon', (x, y, z, v, d) => Math.max(sdPoly(q, d, y), (v - 5) * 0.1));
  if (hi) {
    take('trim', (x, y, z, v, d) => Math.max(L - d - 0.4, y - (c.wing === 'active' ? 0.4 : 0.33) + (L - d) * 0.3));
    {
      const y = c.plateY || 0.44,
        q = c.rounds?.length && c.open ? 0.27 : 0.3;
      take('trim', (x, yy, z, v, d) =>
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
    for (const q of c.door)
      G(
        (x, y, z, v, d) => d - q - (y - 0.45) * 0.02 - (q === c.door[0] ? 0 : 0.05 * smooth(0.35, 0.95, y)),
        (x, y, z, v) => Math.max(0.245 - y, (v - 5.8) * 0.1),
      );
    G(
      (x, y) => y - 0.245,
      (x, y, z, v, d) => Math.max(c.door[0] - d, d - c.door[c.door.length - 1], (v - 5) * 0.1),
    );
    const hx = (d) => lerp(c.hw * 0.7, c.hw * 0.8, smooth(0.2, c.cowl, d));
    if (c.id !== 'vortex' && !c.pop)
      G(
        (x, y, z, v, d) => x - hx(d),
        (x, y, z, v, d) => Math.max(0.2 - d, d - c.cowl - 0.02, (5 - v) * 0.1),
      );
    G(
      (x, y, z, v, d) => d - 0.2,
      (x, y, z, v, d) => Math.max(x - hx(0.2), (5 - v) * 0.1),
    );
    const tx = c.hw * 0.78;
    G(
      (x) => x - tx,
      (x, y, z, v, d) => Math.max(c.deck + 0.03 - d, (5.3 - v) * 0.1),
    );
    G(
      (x, y) => y - 0.62,
      (x, y, z, v, d) => Math.max(c.ra + 0.4 - d, 0.6 - x),
    );
    G(
      (x, y) => y - 0.5,
      (x, y, z, v, d) => Math.max(d - c.fa + 0.36, 0.3 - d),
    );
    // filler cap; folded electric cars do without one
    if (res > 0.8 && !c.fold)
      take(
        'gap',
        (x, y, z, v, d) =>
          Math.max(Math.abs(Math.hypot(d - (c.ra - 0.02), y - (yS(c.ra) - 0.085)) - 0.07) - 0.0028, (v - 5) * 0.1),
        0.007,
      );
  }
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
function buildWing(add, kind, { c, dy, roofY, paint, endX, endY }) {
  const L = c.L,
    W = c.hw;
  const aero = (w, ch, y, z, t = 0.12, mat = M.carbon, inc = 0.12) => {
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
      for (const [a, e] of ring) P.push(x, y + e + dr, z + a);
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
  if (kind === 'sti') {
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
    // tall adjustable blade on body-coloured pedestals, with a second fixed blade underneath
    const y = dy + 0.29,
      z = L / 2 - 0.17;
    aero(1.56, 0.27, y, z, 0.1, M.carbon, 0.13);
    aero(1.3, 0.17, dy + 0.12, z - 0.015, 0.14, paint, 0.1);
    for (const s of [-1, 1]) {
      const post = [
        [z - 0.2, dy - 0.03],
        [z + 0.07, dy - 0.03],
        [z + 0.1, dy + 0.12],
        [z + 0.13, y + 0.02],
        [z - 0.1, y + 0.005],
        [z - 0.13, dy + 0.1],
      ];
      add(paint, extrudeX(post, 0.034, s * 0.655));
      add(
        paint,
        extrudeX(
          [
            [z - 0.16, y - 0.05],
            [z + 0.15, y - 0.04],
            [z + 0.16, y + 0.07],
            [z - 0.13, y + 0.035],
          ],
          0.014,
          s * 0.787,
        ),
      );
    }
  }
  if (kind === 'loop') {
    // wide low spoiler that grows out of the rear fenders
    const n = 36,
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
        drop = Math.max(0.05, dy + 0.1 - endY + 0.05) * smooth(0.72, 1, a),
        zc = L / 2 - 0.13 + c.plan.br * (1 - u * u) * 0.8 - 0.04 * a;
      for (const [q, e] of pr) P.push(x, dy + 0.1 - drop + e * (1 + 0.8 * smooth(0.8, 1, a)), zc + q - 0.04 * smooth(0.7, 1, a));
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
export function setWing(u, kind) {
  wipe(u.wingG);
  const b = new Bag();
  buildWing((...a) => b.add(...a), kind, u.wp);
  b.meshes(u.wingG, false);
}
export function setWheels(u, rim, color, cal) {
  const c = u.spec;
  for (const w of u.wheels) {
    const n = buildWheel(c.wheelR, c.tw + (w.front ? -0.01 : 0.015), rim, color, false, c.rimK, cal),
      fl = w.hold.children[0];
    wipe(fl);
    n.caliper.rotation.x = w.front ? Math.PI : 0;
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
  five: 'Twin five',
  ten: 'Ten spoke',
  mesh: 'Mesh',
  blade: 'Blade',
  petal: 'Petal',
  turbine: 'Turbine',
  disc: 'Aero disc',
};
// only the pillars, roof and cowl are ever seen from inside
const cabinSkin = (t, c) => {
  const o = [];
  for (let i = 0; i < t.length; i += 24)
    if (t[i + 6] > 5 && t[i + 7] > c.cowl - 0.1 && t[i + 7] < c.deck + 0.1) for (let k = 0; k < 24; k++) o.push(t[i + k]);
  return o;
};
export function buildCar(c, { color = c.color, cockpit = false, plate = '', lite = false, res = lite ? 0.5 : 1 } = {}) {
  const g = new THREE.Group(),
    b = new Bag(),
    { p, sh, zf, zr } = carve(c, res),
    L = c.L,
    W = c.hw;
  let keep;
  const paint = phy({ color, envMapIntensity: 1.25, clearcoat: 1 });
  setFinish({ paint, spec: c }, c.finish);
  const tail = lamp(std({ color: 0x5a0508, emissive: 0xff1408, emissiveIntensity: 1.2, roughness: 0.12 }), '.35');
  const tail2 = phy({ color: 0x3a0306, emissive: 0xff1408, emissiveIntensity: 0.12, roughness: 0.1, clearcoat: 1 });
  const pane = lite ? M.glass : fresnelGlass(M.glass.clone());
  keep = new Set([paint, tail, tail2, M.glass, M.wind, M.lens, M.inner, headMat]);
  b.add(paint, toGeo(p.paint));
  const K = lite ? null : cabinMats(c, sh.top(c.cowl));
  if (!lite) b.add(K.liner, toGeo(cabinSkin(p.paint.concat(p.trim || []), c), { off: -0.018 }));
  const add = (m, k, o) => p[k] && b.add(m, toGeo(p[k], o));
  add(M.gloss, 'trim');
  add(M.void, 'gap', { off: -0.003 });
  add(M.void, 'void', { off: lite ? -0.015 : -0.032 });
  if (!lite && p.void) b.add(M.matte, toWalls(p.void, 0.032, p.cuts));
  add(pane, 'glass');
  add(M.wind, 'wind');
  add(M.lens, 'head');
  add(M.bucket, 'head', { off: -0.035 });
  const led = c.tailPoly && c.tailPoly[0][0] >= 0;
  add(led ? tail2 : tail, 'tail');
  add(c.drlColor ? std({ color: c.drlColor, emissive: c.drlColor, emissiveIntensity: 1.5 }) : headMat, 'drl');
  add(M.accent, 'red');
  add(M.carbon, 'carbon');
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
  // headlamps: projector, shroud, daylight ring
  for (const [x, y, r] of c.proj) {
    const h = F(x, y);
    if (!h) continue;
    for (const s of [-1, 1]) {
      b.add(headMat, tf(new THREE.SphereGeometry(r * 0.62, 18, 12), s * x, y, h.z + 0.045));
      b.add(M.chrome, tf(new THREE.TorusGeometry(r * 0.86, r * 0.16, 8, 28), s * x, y, h.z + 0.03));
      b.add(headMat, tf(new THREE.TorusGeometry(r * 1.08, 0.0035, 6, 32), s * x, y, h.z + 0.022));
    }
  }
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
  // rear lamps: glowing outline inside a dark lens
  if (led) {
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
  // grille slats
  for (const q of c.intake) {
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
  if (c.humps)
    for (const s of [-1, 1]) {
      const P = [],
        I = [],
        n = 30,
        m = 16,
        at = (t) => {
          const d = lerp(c.roofR - 0.1, c.L - 0.42, t);
          return {
            d,
            x: lerp(0.37, 0.1, t ** 0.85),
            w: lerp(0.21, 0.035, t ** 0.8),
            y: sh.top(d) - 0.05,
            h: lerp(0.2, 0.05, t ** 0.7),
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
      b.add(paint, g0);
      const q = at(0),
        hoop = [];
      for (let j = 0; j <= 20; j++) {
        const a = (j / 20) * Math.PI;
        hoop.push([s * q.x + Math.cos(a) * q.w, q.y + Math.sin(a) * q.h, q.d - L / 2]);
      }
      b.add(M.chrome, tube(hoop, 0.014, 30, 8));
      const cap = new THREE.CircleGeometry(1, 24, 0, Math.PI);
      cap.scale(q.w, q.h, 1);
      cap.rotateY(Math.PI);
      b.add(M.void, tf(cap, s * q.x, q.y, q.d - L / 2 + 0.03));
    }
  // tail lamps
  if (c.rounds)
    for (const [x, y, r] of c.rounds) {
      const h = Rr(x, y);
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
        b.add(tail, orient(new THREE.CircleGeometry(r * 0.24, 20), h, s * x, y, 0.012));
        b.add(M.gloss, orient(new THREE.TorusGeometry(r * 0.98, 0.006, 8, 40), h, s * x, y, 0.001));
      }
    }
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
        pts.push([s * (sh.sideX(zz, y) + 0.002), y, zz]);
      }
      b.add(paint, tube(pts, 0.0045, 72, 8));
      const well = new THREE.CylinderGeometry(Ra + 0.004, Ra + 0.004, 0.42, 40, 1, true, -0.2, Math.PI + 0.4);
      b.add(M.inner, tf(well, s * (W - 0.25), c.wheelR, z, 0, 0, Math.PI / 2));
      b.add(M.void, tf(new THREE.CircleGeometry(Ra, 32, -0.2, Math.PI + 0.4), s * (W - 0.45), c.wheelR, z, 0, (s * Math.PI) / 2));
    }
  // floor, skirts, splitter, diffuser
  const yb = sh.bot(L / 2);
  b.add(
    M.black,
    sh.bot(L) > 0.28 ? box(W * 1.1, 0.03, L - 1.3, 0, yb + 0.05, -0.4) : box(W * 1.1, 0.03, L - 0.5, 0, yb + 0.05, 0),
    box(W * 1.86, 0.03, c.ra - c.fa - 2 * Ra - 0.02, 0, yb + 0.04, (zf + zr) / 2),
  );
  for (const s of [-1, 1])
    b.add(M.matte, rbox(0.07, 0.06, c.ra - c.fa - 2 * Ra - 0.03, 0.012, s * (W * 0.95), yb + 0.005, (zf + zr) / 2));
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
    pts.forEach(([x, z], i) => (i ? s.lineTo(x * 1.02, -z) : s.moveTo(x * 1.02, -z)));
    const e = new THREE.ExtrudeGeometry(s, { depth: 0.014, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 1 });
    e.rotateX(-Math.PI / 2);
    e.translate(0, y - 0.03, 0);
    b.add(M.matte, e);
  }
  const zb = Math.max(-0.6, Math.min(0, (Rr(0, 0.28) || Rr(0, 0.36) || { z: L / 2 }).z - L / 2, sh.bot(L) > 0.28 ? -0.42 : 0));
  for (let i = -3; i <= 3; i++)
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
  if (sh.bot(L) <= 0.28) b.add(M.matte, box(W * 1.15, 0.012, 0.5, 0, 0.2, L / 2 - 0.28 + zb, -0.16));
  // exhaust
  for (const [x, y] of c.exhaust) {
    const hit = Rr(x, y),
      // below the bumper edge the ray reaches the nose instead
      h = hit && hit.z > 0 ? hit : { z: L / 2 - 0.12 },
      r = c.open ? 0.046 : c.id === 'vortex' || c.id === 'fulmine' ? 0.07 : c.hyper ? 0.058 : 0.048;
    b.add(
      M.chrome,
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
        h.z + 0.025,
        Math.PI / 2,
      ),
    );
    b.add(M.void, tf(new THREE.CircleGeometry(r - 0.003, 20), x, y, h.z - 0.07));
  }
  // door handles, mirrors, wipers, antenna
  const hy = sh.belt(c.door[1]) - 0.12,
    sideGlass = [];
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
    for (const q of c.door.slice(1)) {
      const z = q - 0.14 - L / 2;
      b.add(paint, rbox(0.022, 0.026, 0.15, 0.008, s * (sh.sideX(z, hy) + 0.008), hy, z));
      b.add(M.void, box(0.004, 0.034, 0.11, s * (sh.sideX(z, hy) + 0.001), hy - 0.004, z + 0.004));
    }
    if (c.leaf) {
      const z0 = 1.2 - L / 2,
        bx = W * 0.84,
        yb0 = sh.belt(1.2) + 0.0;
      b.add(
        paint,
        tube(
          [
            [s * bx, yb0, z0],
            [s * (bx + 0.02), yb0 + 0.1, z0 - 0.01],
            [s * (bx + 0.08), yb0 + 0.165, z0 - 0.02],
            [s * (bx + 0.17), yb0 + 0.18, z0 - 0.02],
          ],
          0.011,
          20,
          8,
        ),
      );
      const lf = new THREE.SphereGeometry(1, 24, 16),
        a = lf.attributes.position;
      for (let i = 0; i < a.count; i++) {
        const x = a.getX(i),
          k = 1 - 0.45 * Math.max(0, x) ** 2;
        a.setXYZ(i, x * 0.125, a.getY(i) * 0.05 * k, Math.min(a.getZ(i), 0.3) * 0.07 * k);
      }
      lf.computeVertexNormals();
      b.add(paint, tf(s < 0 ? lf.rotateY(0).scale(-1, 1, 1) && flipG(lf) : lf, s * (bx + 0.25), yb0 + 0.19, z0 - 0.02));
      glass(new THREE.CircleGeometry(1, 28).scale(0.108, 0.041, 1), s, s * (bx + 0.247), yb0 + 0.19, z0 + 0.006, 0);
      continue;
    }
    const md = c.qw[0] - 0.03,
      my = sh.belt(md) + 0.1,
      mx = W * 0.98 + 0.05,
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
    b.add(M.gloss, rbox(0.14, 0.022, 0.05, 0.008, s * (mx - 0.1), my - 0.055, mz + 0.0, 0, 0, s * 0.35));
  }
  const wy = (d) => sh.top(d);
  for (const x of [-0.5, 0.12]) {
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
      pb.add(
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
      pop.add(face);
      pop.position.set(s * xc, yh, zh);
      pop.userData.open = open;
      g.add(pop);
      pops.push(pop);
    }
  }
  // plate and badge
  // the plate sits proud of the bodywork on its own plinth, tilted to match, so nothing can cut through it
  const plates = [],
    mount = (dir, y, hh) => {
      const cast = dir > 0 ? F : Rr,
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
    bh = Rr(c.wing === 'active' ? 0 : 0.0, by);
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
    m.position.set(0, by, bh.z).addScaledVector(n, 0.006);
    m.quaternion.setFromUnitVectors(new V3(0, 0, 1), n);
    g.add(m);
  }
  // wings: a part of their own on the player's car so the garage can swap them
  let endX = W * 0.88;
  while (endX > W * 0.6 && castY(all, endX, L / 2 - 0.22) < 0.5) endX -= 0.01;
  const wp = { c, dy: sh.top(L - 0.2), roofY: sh.top(c.roofR - 0.2), paint, endX, endY: castY(all, endX, L / 2 - 0.22) },
    wingG = new THREE.Group();
  g.add(wingG);
  if (lite) buildWing((...a) => b.add(...a), c.wing, wp);
  else setWing({ wingG, wp }, c.wing);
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
    b.add(M.carbon, extrudeX(fin, 0.014));
    const d0 = c.roofF + 0.18,
      n = 14,
      m = 14,
      Q = [],
      I = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        d = lerp(d0, c.roofR + 0.5, t),
        h = 0.085 * (1 - t ** 2.4) + 0.004,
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
    b.add(M.carbon, q);
    const r = Q.slice(0, (m + 1) * 3),
      cap = [];
    for (let k = 1; k < m; k++)
      cap.push(r[0], r[1], r[2] + 0.03, r[k * 3 + 3], r[k * 3 + 4], r[2] + 0.03, r[k * 3], r[k * 3 + 1], r[2] + 0.03);
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.Float32BufferAttribute(cap, 3));
    cg.computeVertexNormals();
    b.add(M.void, cg);
    for (const s of [-1, 1])
      for (const [y, d0, l] of [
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
            o = 0.075 * t ** 0.6;
          for (const [a, e] of [
            [-0.03, 0],
            [o, 0.012],
          ])
            for (const h of [0, 0.008]) T.push(s * (x + a), y + t * 0.05 + e + h, z);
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
  // cabin
  const eye = new V3(0.36, sh.top(c.roofF + 0.3) - (c.eyeD || (c.id === 'vortex' ? 0.15 : 0.19)), c.roofF + 0.34 - L / 2),
    cz = c.cowl - L / 2,
    cy = sh.top(c.cowl),
    sw = new V3(0.36, eye.y - 0.31, eye.z - 0.5),
    dw = W * 1.6;
  const bol = K ? K.perf : M.red,
    SE = K ? K.seat : M.seat;
  const seat = (x, z) => {
    b.add(
      SE,
      rbox(0.5, 0.16, 0.5, 0.05, x, eye.y - 0.72, z - 0.1, 0.12),
      rbox(0.46, 0.62, 0.14, 0.05, x, eye.y - 0.36, z + 0.2, 0.22),
      rbox(0.26, 0.2, 0.1, 0.04, x, eye.y + 0.02, z + 0.28, 0.2),
    );
    for (const s of [-1, 1]) b.add(bol, rbox(0.09, 0.5, 0.2, 0.035, x + s * 0.22, eye.y - 0.4, z + 0.14, 0.22));
  };
  seat(0.36, eye.z + 0.05);
  seat(-0.36, eye.z + 0.05);
  b.add(
    K ? K.suit : M.interior,
    box(W * 1.7, 0.05, c.roofR - c.cowl, 0, Math.max(eye.y - 0.86, sh.bot(L / 2) + 0.035), (c.cowl + c.roofR) / 2 - L / 2),
    // with a detailed cabin the tunnel stays low, under the console's own parts
    K ? rbox(0.2, 0.15, 1.0, 0.04, 0, eye.y - 0.785, eye.z - 0.15) : rbox(0.2, 0.28, 1.0, 0.04, 0, eye.y - 0.72, eye.z - 0.15),
    box(W * 1.5, 0.5, 0.04, 0, eye.y - 0.5, c.roofR - L / 2 - 0.05),
  );
  if (c.mass > 1300 && c.id !== 'vortex' && !c.open) b.add(M.steel, rollHoop(c, sh, eye));
  const cab = lite ? null : buildCabin({ c, M, Bag, rbox, K, eye, cz, cy, W, sh }),
    ip = cab?.ip;
  if (ip) {
    ip.visible = cockpit;
    g.add(ip);
  }
  // driver
  const drv = new THREE.Group(),
    dbg = new Bag();
  dbg.add(M.interior, rbox(0.42, 0.5, 0.24, 0.08, 0.36, eye.y - 0.4, eye.z + 0.11, 0.18));
  dbg.meshes(drv);
  g.add(drv);
  {
    // helmet stays clear of the roof skin above the seat, not just the centre line
    const hz = eye.z + 0.09,
      sec = sh.section(hz + L / 2);
    let roof = 9;
    for (let v = 6.5; v < 11; v += 0.05) {
      const q = sh.point(hz + L / 2, v, 1, sec);
      if (Math.abs(q[0] - 0.36) < 0.14) roof = Math.min(roof, q[1]);
    }
    const hm = buildHelmet(M, Bag),
      k = 0.9;
    hm.scale.setScalar(k);
    hm.position.set(0.36, Math.min(eye.y - 0.01, roof - 0.045 - 0.122 * k), hz);
    drv.add(hm);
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
  } else b.meshes(g);
  const wheels = [];
  for (const [z, f] of [
    [zf, 1],
    [zr, 0],
  ])
    for (const s of [-1, 1]) {
      const w = buildWheel(c.wheelR, c.tw + (f ? -0.01 : 0.015), c.rim, c.rimColor, lite, c.rimK, c.caliper),
        h = new THREE.Group(),
        x =
          lerp(sh.sideX(z, c.wheelR + Ra * 0.99), Math.max(sh.sideX(z - Ra, c.wheelR), sh.sideX(z + Ra, c.wheelR)), 0.6) -
          c.tw / 2 +
          0.008;
      h.position.set(s * x, c.wheelR, z);
      const fl = new THREE.Group();
      if (s < 0) fl.rotation.y = Math.PI;
      fl.add(w.spin);
      w.caliper.rotation.x = f ? Math.PI : 0;
      if (!lite) fl.add(w.caliper);
      h.add(fl);
      g.add(h);
      wheels.push({ hold: h, spin: w.spin, front: f, s });
    }
  // one coarse stand-in casts the whole car's shadow
  const tg = buildTrafficGeo(c, 0.2).geo;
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
    paint,
    pane,
    wingG,
    wp,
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

/* ---------- traffic: merged geometry for instancing ---------- */
export function buildTrafficGeo(c, res = 0.3) {
  const ws = res < 0.15 ? 8 : 20;
  const { p, sh, zf, zr } = carve(c, res),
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
  for (const z of [zf, zr])
    for (const s of [-1, 1]) {
      b.dark.add(
        1,
        tf(new THREE.CylinderGeometry(c.wheelR, c.wheelR, 0.2, ws), s * (c.hw - 0.13), c.wheelR, z, 0, 0, Math.PI / 2),
      );
      b.paint.add(
        1,
        tf(
          new THREE.CylinderGeometry(c.wheelR * 0.62, c.wheelR * 0.55, 0.01, 14),
          s * (c.hw - 0.025),
          c.wheelR,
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
