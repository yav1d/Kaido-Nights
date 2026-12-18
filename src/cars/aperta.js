// Parts that only the Zafiro Aperta has: nose strut, shaped splitter, haunch scoops, louvred fairings,
// active tail flaps and the carbon frame round the tail. `k` carries the shared helpers from carmodel.js.
import * as THREE from 'three';
import { lerp, smooth } from '../engine/util.js';

// rows of points -> smooth double-sided sheet, mirrored to the other side
function sheet(rows, s) {
  const P = [],
    I = [],
    U = [],
    n = rows[0].length;
  for (const r of rows)
    for (const q of r) {
      P.push(q[0] * s, q[1], q[2]);
      U.push(q[0] + q[1], q[2]);
    }
  for (let i = 0; i < rows.length - 1; i++)
    for (let j = 0; j < n - 1; j++) {
      const a = i * n + j,
        b = a + n;
      I.push(...(s > 0 ? [a, a + 1, b, a + 1, b + 1, b] : [a, b, a + 1, a + 1, b, b + 1]));
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setIndex(I);
  g.computeVertexNormals();
  return g;
}
// the same sheet seen from behind
const back = (g) => {
  const q = g.clone(),
    i = q.index.array;
  for (let k = 0; k < i.length; k += 3) [i[k], i[k + 1]] = [i[k + 1], i[k]];
  q.computeVertexNormals();
  return q;
};
const both = (b, m, rows) => {
  for (const s of [1, -1]) {
    const g = sheet(rows, s);
    b.add(m, back(g), g);
  }
};

export function apertaParts({ b, hb, M, paint, sh, c, L, F, Rr, tf, tube, rbox, extrudeX, castY, lite }) {
  const all = sh.tris,
    nose = (x, y) => (F(x, y) || { z: -L / 2 + 0.1 }).z,
    tail = (x, y) => {
      const h = Rr(x, y);
      return h && h.z > L / 2 - 0.7 ? h.z : null;
    };
  // ---- nose: the carbon spine drops over the lip and splits into two legs
  for (const s of [-1, 1]) {
    const rows = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8,
        y = lerp(0.372, 0.105, t),
        xi = lerp(0.002, 0.058, t ** 0.8),
        xo = lerp(0.085, 0.112, t),
        z = nose(0.05, Math.max(y, 0.17)) - 0.018 - 0.02 * t;
      rows.push([
        [xi, y, z + 0.13],
        [xi, y, z + 0.006],
        [(xi + xo) / 2, y, z],
        [xo, y, z + 0.008],
        [xo, y, z + 0.13],
      ]);
    }
    const g = sheet(rows, s);
    b.add(M.weave, g, back(g));
  }
  // ---- splitter: one smooth blade following the nose, its corners turned up beside the wheels
  const edge = [];
  for (let i = 0; i <= 24; i++) {
    const x = (i / 24) * 0.8;
    edge.push([x, nose(x, 0.2) - 0.075 + 0.02 * (x / 0.8) ** 2]);
  }
  const zc = edge[24][1],
    ze = c.fa - L / 2 - c.wheelR - 0.06;
  for (let i = 1; i <= 8; i++) {
    const t = i / 8;
    edge.push([0.8 + 0.185 * Math.sin((t * Math.PI) / 2), lerp(zc, ze, t ** 1.4)]);
  }
  const blade = edge.map(([x, z], i) => {
    const u = smooth(0.86, 0.985, x) * 0.025,
      r = Math.min(ze + 0.06, z + 0.34),
      q = i > 24 ? x - 0.2 : x * 0.96;
    return [
      [q, 0.098, r],
      [x * 0.99, 0.104 + u, z + 0.02],
      [x, 0.098 + u, z],
      [x * 0.99, 0.084 + u, z + 0.012],
      [q, 0.08, r],
    ];
  });
  both(b, M.skirt, blade);
  // ---- carbon frame round the windscreen
  const ed = (d) => Math.min(sh.house(d) - 0.012, sh.xr(d) - 0.05 + 0.2 * smooth(1.6, c.screen[1] - 0.1, d)),
    df = c.screen[3],
    on = (x, d, o = 0.004) => [x, castY(all, x, d - L / 2) + o, d - L / 2];
  const bar = [];
  for (let i = -12; i <= 12; i++) bar.push(on((i / 12) * ed(df), df));
  b.add(M.weave, tube(bar, 0.02, 40, 8));
  for (const s of [-1, 1]) {
    const p = [];
    for (let i = 0; i <= 12; i++) {
      const d = lerp(df, c.screen[1] - 0.06, i / 12);
      p.push(on(ed(d) * s, d, 0.002));
    }
    b.add(M.weave, tube(p, 0.021, 30, 8));
  }
  // ---- winglets rising from the splitter to the light strips
  const wl = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14,
      x = lerp(0.42, 0.61, t),
      y = lerp(0.1, 0.216, smooth(0, 1, t)),
      z = nose(x, 0.25);
    wl.push([
      [x - 0.03 * (1 - t), y, z - 0.055 + 0.03 * t],
      [x, y + 0.004, z + 0.02],
      [x + 0.015, y, z + 0.15],
    ]);
  }
  both(b, M.weave, wl);
  // ---- scoops on the leading edge of the rear haunches
  const d0 = 2.62,
    d1 = 3.34,
    n = lite ? 8 : 22,
    m = lite ? 8 : 18,
    rows = [],
    mouth = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      d = lerp(d0, d1, t),
      xc = lerp(0.672, 0.75, t),
      w = 0.12 * (1 - 0.25 * t),
      h = 0.1 * (1 - t) ** 1.5 * (1 + 0.6 * t),
      row = [];
    for (let j = 0; j <= m; j++) {
      const a = Math.PI * (j / m),
        x = xc + Math.cos(a) * w,
        z = d - L / 2 + 0.11 * (1 - Math.sin(a)) * (1 - t) * (j > m / 2 ? 0.2 : 1);
      row.push([x, castY(all, x, z) - 0.003 + h * Math.sin(a) ** 0.8, z]);
    }
    rows.push(row);
    if (!i) for (const q of row) mouth.push(q);
  }
  for (const s of [1, -1]) {
    const g = sheet(rows, s);
    b.add(paint, g);
    b.add(M.matte, back(g));
    b.add(
      M.gloss,
      tube(
        mouth.map((q) => [q[0] * s, q[1], q[2]]),
        0.005,
        24,
        6,
      ),
    );
  }
  // dark grille just inside each mouth
  both(b, M.void, [
    mouth.map((q) => [q[0], q[1] - 0.004, q[2] + 0.035]),
    mouth.map((q) => [q[0], castY(all, q[0], q[2] + 0.035) - 0.01, q[2] + 0.035]),
  ]);
  if (!lite)
    both(b, M.grid, [
      mouth.map((q) => [q[0], q[1] - 0.004, q[2] + 0.028]),
      mouth.map((q) => [q[0], castY(all, q[0], q[2] + 0.028) - 0.01, q[2] + 0.028]),
    ]);
  // ---- slots down the inner faces of the two fairings
  for (let i = 0; i < 6 && !lite; i++) {
    const t = 0.1 + i * 0.085,
      e = lerp(c.roofR, 3.3, t),
      x = lerp(0.36, 0.16, t),
      w = lerp(0.15, 0.03, t ** 0.8),
      h = lerp(0.125, 0.03, t ** 0.7),
      a = 2.35;
    for (const s of [1, -1])
      hb.add(
        M.void,
        tf(
          new THREE.SphereGeometry(1, 14, 10).scale(0.006, lerp(0.05, 0.028, i / 5), 0.015),
          s * (x + Math.cos(a) * w),
          sh.top(e) - 0.1 + Math.sin(a) * h,
          e - L / 2,
          0,
          0,
          -s * 0.75,
        ),
      );
  }
  // ---- two flaps standing at the end of the deck, between the raised lamp corners
  for (const s of [1, -1]) {
    const z = L / 2 - 0.16,
      y = castY(all, 0.42, z) + 0.008;
    b.add(paint, rbox(0.4, 0.014, 0.2, 0.005, s * 0.425, y + 0.02, z + 0.02, -0.28));
    b.add(M.matte, rbox(0.39, 0.012, 0.19, 0.004, s * 0.425, y + 0.008, z + 0.022, -0.28));
  }
  // ---- carbon frame: round the grille, then straight down past the bumper
  const path = [
    [0.115, 0.43],
    [0.135, 0.56],
    [0.15, 0.65],
    [0.19, 0.678],
    [0.4, 0.685],
    [0.6, 0.678],
    [0.735, 0.655],
    [0.79, 0.59],
    [0.8, 0.45],
    [0.8, 0.34],
    [0.8, 0.24],
  ];
  const pts = path.map(([x, y]) => [x, y, (tail(x, y) ?? L / 2 - 0.05) + 0.02]);
  const e = pts[pts.length - 1];
  pts.push([0.8, 0.14, e[2] - 0.03], [0.79, 0.075, e[2] - 0.09]);
  const curve = new THREE.CatmullRomCurve3(
      pts.map((q) => new THREE.Vector3(...q)),
      false,
      'catmullrom',
      0.3,
    ),
    fr = [];
  for (let i = 0; i <= 60; i++) {
    const q = curve.getPoint(i / 60),
      g = curve.getTangent(i / 60),
      l = Math.hypot(g.x, g.y) || 1,
      nx = (-g.y / l) * 0.021,
      ny = (g.x / l) * 0.015;
    fr.push([
      [q.x - nx, q.y - ny, q.z - 0.1],
      [q.x - nx, q.y - ny, q.z + 0.03],
      [q.x + nx, q.y + ny, q.z + 0.03],
      [q.x + nx, q.y + ny, q.z - 0.1],
    ]);
  }
  both(b, M.weave, fr);
  // ---- diffuser: a shallow arch with four fins under it
  const zt = (tail(0.3, 0.3) ?? L / 2) + 0.02;
  b.add(M.weave, rbox(1.12, 0.02, 0.16, 0.006, 0, 0.222, zt - 0.06, -0.12));
  b.add(
    M.matte,
    extrudeX(
      [
        [zt - 0.85, 0.11],
        [zt - 0.05, 0.2],
        [zt - 0.05, 0.215],
        [zt - 0.85, 0.125],
      ],
      1.5,
    ),
  );
  for (const x of [-0.565, -0.12, 0.12, 0.565])
    b.add(
      M.weave,
      extrudeX(
        [
          [zt - 0.4, 0.14],
          [zt - 0.34, 0.07],
          [zt - 0.02, 0.065],
          [zt + 0.035, 0.12],
          [zt + 0.03, 0.228],
          [zt - 0.1, 0.228],
        ],
        0.014,
        x,
      ),
    );
  b.add(M.ember, tf(new THREE.SphereGeometry(0.034, 18, 12).scale(1, 1, 0.5), 0, 0.17, zt + 0.0));
  // pods either side of the plate
  for (const s of [-1, 1])
    b.add(M.weave, tf(new THREE.CapsuleGeometry(0.032, 0.07, 6, 14), s * 0.285, c.plateY, (tail(0.285, c.plateY) ?? zt) + 0.012));
}
