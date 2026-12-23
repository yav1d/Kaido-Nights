import * as THREE from 'three';
import { fbm, lerp, smooth, clamp } from '../engine/util.js';
import { WALL } from './course.js';
/* Scenery of the roads laid out in course.js. `w` is the World building a 200 m chunk; see its builders in world.js. */
const V3 = THREE.Vector3,
  MOD = (s, m) => ((s % m) + m) % m,
  lin = (h, k = 1) => {
    const c = new THREE.Color(h);
    return [c.r * k, c.g * k, c.b * k];
  };
const every = (a, b, step, fn, off = 0) => {
  for (let s = Math.ceil((a - off) / step) * step + off; s < b; s += step) fn(s, Math.round((s - off) / step));
};
/** A strip along the road whose cross-section `fn(s)` may change on the way: [[lat, height], …], seen from its left. */
function loft(w, k, fn, s0, s1, st, { side = 0, c = [1, 1, 1], us = 0.25, vs = 0.25 } = {}) {
  if (s1 - s0 < 0.01) return;
  const g = w.g(k),
    n = Math.max(1, Math.ceil((s1 - s0) / st)),
    a = {},
    f = {};
  let last = null;
  for (let i = 0; i <= n; i++) {
    const s = lerp(s0, s1, i / n),
      p = fn(s);
    w.tr.at(s, a);
    w.tr.half(s, side, f);
    const co = Math.cos(a.h),
      si = Math.sin(a.h),
      x = a.x - w.o.x + co * f.x,
      y = a.y - w.o.y + f.y,
      z = a.z - w.o.z + si * f.x,
      row = [];
    let u = 0;
    for (let j = 0; j < p.length - 1; j++) {
      const [l0, h0] = p[j],
        [l1, h1] = p[j + 1],
        le = Math.hypot(l1 - l0, h1 - h0) || 1,
        nl = -(h1 - h0) / le,
        nh = (l1 - l0) / le;
      row.push(g.v(x + co * l0, y + h0, z + si * l0, co * nl, nh, si * nl, u * us, s * vs, c, s - w.s0, l0, h0));
      u += le;
      g.v(x + co * l1, y + h1, z + si * l1, co * nl, nh, si * nl, u * us, s * vs, c, s - w.s0, l1, h1);
    }
    if (last) row.forEach((v, j) => g.i.push(last[j], last[j] + 1, v + 1, last[j], v + 1, v));
    last = row;
  }
}
/* Ground that knows about every part of the road nearby, so the legs of a switchback share one hillside.
   `shape(p)` gives the height at a point: p has x, z, y (road height there), e (metres from the road's edge), s and side. */
function land(w, { s0, s1, R, left, right, lats, shape, tint, reach = 300, cross = 4 }) {
  const tr = w.tr,
    near = [],
    a = {},
    G = w.t.slope ? 1 : 0;
  for (let s = Math.max(0, s0 - reach); s <= s1 + reach; s += 6) {
    tr.at(s, a);
    let up = 0;
    if (G) {
      // how steeply the mountain itself climbs in the direction the pass is heading
      const p = tr.at(Math.max(0, s - 260), {}),
        q = tr.at(s + 260, {});
      up = (q.y - p.y) / Math.max(60, p.z - q.z);
    }
    near.push([a.x, a.z, a.y, Math.cos(a.h), Math.sin(a.h), s, up]);
  }
  const look = (x, z, o) => {
      let m = 1e9,
        e = 1e9,
        W = 0,
        y = 0,
        up = 0,
        best = near[0],
        side = 1;
      for (const q of near) {
        const dx = x - q[0],
          dz = z - q[1],
          d = dx * dx + dz * dz,
          r = dx * q[3] + dz * q[4],
          k = 1 / (d * d + 1);
        W += k;
        y += k * q[2];
        up += k * q[6] * clamp(q[1] - z, -70, 70);
        const ed = Math.sqrt(d) - (r < 0 ? left : right);
        if (ed < e) e = ed;
        if (d < m) {
          m = d;
          best = q;
          side = r;
        }
      }
      o.x = x;
      o.z = z;
      o.e = Math.max(0, e);
      // a level verge first, then the slope of the mountain
      o.y = y / W + (up / W) * smooth(0.7, 3.4, o.e);
      o.d = Math.sqrt(m);
      o.s = best[5];
      o.side = Math.sign(side) || 1;
      return o;
    },
    p = {},
    at = (x, z) => shape(look(x, z, p)),
    n = Math.round((s1 - s0) / (G ? 4 : 8)),
    m = lats.length,
    g = w.g('ground'),
    sides = {};
  for (const sd of [-1, 1]) {
    const ed = sd < 0 ? -left : right,
      grid = [],
      base = g.p.length / 3;
    for (let k = 0; k <= n; k++) {
      const s = lerp(s0, s1, k / n);
      tr.at(s, a);
      const co = Math.cos(a.h),
        si = Math.sin(a.h),
        ax = a.x,
        az = a.z,
        ay = a.y;
      let last = null,
        cut = 0;
      for (let b = 0; b < m; b++) {
        let l = ed + sd * lats[b];
        const was = cut;
        if (!cut) {
          // past halfway to another part of the road, the ground is drawn from that side: stop there, not beyond it
          const beyond = (q) => look(ax + co * q, az + si * q, p).d < Math.abs(q) - 1.5;
          if (b && beyond(l)) {
            cut = 1;
            let lo = ed + sd * lats[b - 1];
            for (let i = 0; i < 6; i++) {
              const q = (lo + l) / 2;
              if (beyond(q)) l = q;
              else lo = q;
            }
          }
          const x = ax + co * l,
            z = az + si * l,
            raw = at(x, z),
            h = b ? raw : Math.min(ay - 0.04, raw + 0.2),
            N = new V3(raw - at(x + 0.9, z), 0.9, raw - at(x, z + 0.9)).normalize();
          last = [x, h, z, N, l];
        }
        const [x, h, z, N] = last;
        grid.push([h, was]);
        g.v(x - w.o.x, h - w.o.y, z - w.o.z, N.x, N.y, N.z, x * 0.11, z * 0.11, tint(N, h, x, z), s - w.s0, 99, 0);
      }
    }
    for (let k = 0; k < n; k++)
      for (let b = 0; b < m - 1; b++) {
        const q = base + k * m + b,
          r = q + m;
        sd > 0 ? g.i.push(q, q + 1, r + 1, q, r + 1, r) : g.i.push(q, r + 1, q + 1, q, r, r + 1);
      }
    // run fn(s, lat, height over the road) for a spot at `d` metres from the edge, if that ground belongs to this chunk
    sides[sd] = (s, d, fn) => {
      const r = clamp(((s - s0) / (s1 - s0)) * n, 0, n - 0.001),
        r0 = r | 0;
      let b = 0;
      while (b < m - 2 && lats[b + 1] < d) b++;
      const t = clamp((d - lats[b]) / (lats[b + 1] - lats[b])),
        q = (i, j) => grid[i * m + j],
        c = [q(r0, b), q(r0, b + 1), q(r0 + 1, b), q(r0 + 1, b + 1)];
      if (c.some((v) => v[1])) return;
      const h = lerp(lerp(c[0][0], c[1][0], t), lerp(c[2][0], c[3][0], t), r - r0);
      fn(s, ed + sd * d, h - tr.at(s, a).y, h);
    };
  }
  return {
    put: (sd, d, fn) => sides[sd](s0 + R() * (s1 - s0), d, fn),
    putAt: (sd, s, d, fn) => sides[sd](s, d, fn),
    // metres from here to the edge of the nearest bit of road
    free: (s, l) => {
      const q = tr.pos(s, l, 0, new V3());
      return look(q.x, q.z, {}).e;
    },
  };
}
const nap = (x, z, f, o, n = 4) => fbm(x / f + 400 + o, z / f + 4000 + o, n) - 0.5;
// yellow diamonds ahead of the corners, on the left where you can read them
function warnings(w, s0, s1, l) {
  const lay = w.tr.lay;
  for (const e of lay.list) {
    if (!w.mat['w_' + e.kind] || Math.abs(e.deg) < 25) continue;
    const s = Math.floor(s0 / lay.len) * lay.len + e.a - 55;
    for (const q of [s, s + lay.len])
      if (q >= s0 && q < s1 && q > 60) {
        w.rod('metal', w.P(q, l, -0.3), w.P(q, l, 2.2), 0.045, 0.045, 6, [0.6, 0.6, 0.6]);
        w.sign('w_' + e.kind + (e.deg < 0 ? 'L' : ''), q - 0.08, l, 1.7, 1.5, 1.5);
      }
  }
}

/* ================= Golden Gate ================= */
const ORANGE = lin(0xc4412b, 1.15),
  PAINTS = [0xe9dcc0, 0xb9cfd8, 0xd9a59a, 0xa9bfa0, 0xe6c778, 0xc9b6d6, 0xf1efe8, 0x8fa9bd, 0xd4b89a].map((c) => lin(c, 0.9)),
  T1 = 310, // the towers, from the start of the bridge
  T2 = 1190,
  TOP = 122;
function rowHouse(w, s, l, y, sd, R) {
  const c = PAINTS[(R() * PAINTS.length) | 0],
    trim = [0.92, 0.9, 0.86],
    glass = [0.05, 0.07, 0.09],
    n = 2 + (R() < 0.6 ? 1 : 0),
    H = 1.2 + n * 3.3,
    f = l - sd * 5.5, // the street side
    B = (dx, h, wd, ht, d, col, ds = 0) => w.box('paint', s + ds, f - sd * dx, y + h, wd, ht, d, { c: col });
  w.box('paint', s, l, y - 6, 11, H + 6, 7.4, { c });
  B(0.15, H, 0.7, 0.55, 7.5, trim);
  // bay window up the front, garage and front door below
  B(0.55, 3.1, 1.1, H - 3.5, 3.5, c, 1.4);
  for (let k = 0; k < n - 1; k++) {
    B(1.02, 3.9 + k * 3.3, 0.2, 1.8, 2.7, glass, 1.4);
    B(0.05, 3.9 + k * 3.3, 0.16, 1.8, 1.2, glass, -2);
    B(0.6, 3.1 + (k + 1) * 3.2, 1.3, 0.18, 3.7, trim, 1.4);
  }
  B(0.06, 0.3, 0.16, 2.3, 2.6, [0.75, 0.73, 0.7], 1.4);
  B(0.06, 1, 0.16, 2.2, 1.1, [0.22, 0.09, 0.05], -2);
  for (let k = 0; k < 3; k++) B(0.9 - k * 0.3, 0, 0.6, 0.35 + k * 0.32, 1.5, [0.6, 0.58, 0.55], -2);
  if (R() < 0.45) {
    // a gable instead of a flat roof
    const g = w.g('paint'),
      q = (ds, h, dx) => w.P(s + ds, f - sd * dx, y + h),
      N = w.P(s, f - sd, y).sub(w.P(s, f, y)),
      i = g.p.length / 3;
    for (const p of [q(-3.7, H + 0.5, 0.2), q(3.7, H + 0.5, 0.2), q(0, H + 3, 0.2)]) g.v(p.x, p.y, p.z, N.x, N.y, N.z, 0, 0, c, 0, -99, 0);
    g.i.push(i, i + 1, i + 2, i, i + 2, i + 1);
  }
}
function goldenBridge(w, s0, s1, b0, L, O) {
  const l = L - 2.6,
    r = O + 2.6,
    c = ORANGE,
    t1 = b0 + T1,
    t2 = b0 + T2,
    end = b0 + 1500;
  const cab = (s) => {
    if (s < t1) return lerp(1, TOP, clamp((s - b0) / T1) ** 1.45);
    if (s > t2) return lerp(1, TOP, clamp((end - s) / (end - t2)) ** 1.45);
    return 4 + (TOP - 4) * ((s - (t1 + t2) / 2) / ((t2 - t1) / 2)) ** 2;
  };
  // walkways, railings and the stiffening truss under the deck
  for (const [x, d] of [
    [l, 1],
    [r, -1],
  ]) {
    const a = d > 0 ? [x - 0.4, L - 0.35] : [O + 0.35, x + 0.4];
    loft(w, 'conc', () => [[a[0], 0.18], [a[1], 0.18]], s0, s1, 20, { c: [0.7, 0.68, 0.64] });
    for (const h of [1.25, 0.75]) loft(w, 'paint', () => [[x + 0.06, h - 0.07], [x + 0.06, h], [x - 0.06, h], [x - 0.06, h - 0.07], [x + 0.06, h - 0.07]].reverse(), s0, s1, 20, { c });
    every(s0, s1, 4, (s) => w.box('paint', s, x, 0.1, 0.1, 1.15, 0.1, { c }));
    for (const h of [-0.9, -7.6]) loft(w, 'paint', () => [[x + 0.4, h - 0.7], [x + 0.4, h], [x - 0.4, h], [x - 0.4, h - 0.7], [x + 0.4, h - 0.7]].reverse(), s0, s1, 20, { c });
    every(s0, s1, 15, (s, i) => {
      w.rod('paint', w.P(s, x, -7.8), w.P(s, x, -1), 0.24, 0.24, 4, c);
      w.rod('paint', w.P(s, x, i % 2 ? -7.8 : -1), w.P(s + 15, x, i % 2 ? -1 : -7.8), 0.2, 0.2, 4, c);
    });
  }
  loft(w, 'conc', () => [[r, -1.2], [l, -1.2]], s0, s1, 40, { c: [0.35, 0.2, 0.17] });
  for (const x of [l, r]) {
    every(s0, s1, 10, (s) => w.rod('paint', w.P(s, x, cab(s)), w.P(s + 10, x, cab(s + 10)), 0.5, 0.5, 7, c));
    every(s0, s1, 15, (s) => {
      if (cab(s) > 5) for (const e of [-0.3, 0.3]) w.rod('paint', w.P(s + e, x, 0), w.P(s + e, x, cab(s)), 0.05, 0.05, 4, c);
    });
  }
  every(s0, s1, 50, (s) => {
    for (const [x, d] of [
      [L - 0.7, 1],
      [O + 0.7, -1],
    ]) {
      w.rod('paint', w.P(s, x, 0), w.P(s, x, 8), 0.12, 0.08, 6, c);
      w.box('paint', s, x + d * 0.8, 7.9, 1.9, 0.22, 0.4, { c });
    }
  });
  for (const t of [t1, t2])
    if (t >= s0 && t < s1) {
      const deep = -w.o.y - 12,
        mid = (l + r) / 2,
        span = r - l;
      for (const x of [l - 1, r + 1]) {
        // each leg gets slimmer in steps on its way up
        [
          [deep, 0, 6.4, 9],
          [0, 34, 5.4, 7.6],
          [34, 64, 4.7, 6.6],
          [64, 92, 4, 5.6],
          [92, TOP + 3, 3.3, 4.8],
        ].forEach(([a, b, wd, d]) => {
          w.box('paint', t, x, a, wd, b - a, d, { c });
          // fluted faces
          for (const e of [-0.28, 0.28]) w.box('paint', t, x + e * wd, a, wd * 0.24, b - a, d + 0.7, { c: c.map((q) => q * 0.86) });
        });
        w.box('conc', t, x, deep - 2, 15, 15, 24, { c: [0.6, 0.58, 0.54], uv: 0.1 });
        w.ball(w.P(t, x, TOP + 5), 0.7, [6, 0.3, 0.2]);
      }
      // portal struts over the road, and crosses below it
      for (const [h, ht] of [
        [26, 8],
        [56, 7],
        [84, 6],
        [TOP - 7, 8],
      ]) {
        w.box('paint', t, mid, h, span - 2, ht, 4, { c });
        for (let k = -3; k <= 3; k++) w.box('paint', t, mid + (k * span) / 8, h + 0.7, 1.1, ht - 1.4, 4.7, { c: c.map((q) => q * 0.84) });
      }
      for (const [a, b] of [
        [deep + 14, -28],
        [-28, -9],
      ])
        for (const e of [-1, 1]) w.rod('paint', w.P(t, mid + (e * span) / 2, a), w.P(t, mid - (e * span) / 2, b), 1.1, 1.1, 6, c);
    }
}
function golden(w, { s0, s1, R, i, L, O, Rr, ol }) {
  const tr = w.tr,
    b = tr.lay.zones.find((z) => z.zone === 'bridge'),
    len = tr.lay.len,
    zs = tr.zones(s0, s1),
    town = (z) => z === 'downtown' || z === 'homes',
    // metres onto the bridge: positive over the water
    over = (s) => {
      const m = MOD(s, len);
      return Math.min(m - b.a, b.b - m);
    },
    city = (s) => {
      const m = MOD(s, len);
      return 1 - smooth(tr.lay.zones[1].b - 60, tr.lay.zones[1].b + 90, m) + smooth(len - 160, len, m);
    };
  if (over(s0) < 90 || over(s1) < 90) {
    const g = land(w, {
      s0,
      s1,
      R,
      left: -L,
      right: O,
      reach: city(s0) && city(s1) ? 300 : 700,
      lats: [0, 1.5, 4, 8, 14, 22, 32, 46, 66, 95, 140, 200, 290],
      shape: (p) => {
        const c = city(p.s),
          n = nap(p.x, p.z, 60, 0),
          f = nap(p.x, p.z, 9, 70, 2),
          v = nap(p.x, p.z, 210, 9, 3);
        let h =
          p.y -
          0.07 +
          c * smooth(30, 160, p.e) * (n * 16 + v * 34) +
          (1 - c) * (smooth(2, 9, p.e) * (0.9 + f * 1.2) + smooth(8, 90, p.e) * (n * 34 + v * 110 + 13));
        // the shore: the land drops away toward the strait and, further out, to the bay
        const o = over(p.s) + n * 90 + smooth(0, 60, p.e) * 20;
        h = lerp(h, -16, smooth(-46, 34, o));
        return lerp(h, -16, (1 - c) * smooth(150, 260, p.e + n * 60));
      },
      tint: (N, h) => {
        const q = clamp((1 - N.y) * 2.4),
          beach = 1 - smooth(1, 6, h);
        return [lerp(1.12, 0.86, q) + beach * 0.3, lerp(1.0, 0.7, q) + beach * 0.3, lerp(0.62, 0.52, q) + beach * 0.3];
      },
    });
    for (const z of zs) {
      const span = z.b - z.a;
      if (town(z.zone)) {
        for (const [x, d] of [
          [L, -1],
          [O, 1],
        ]) {
          loft(w, 'conc', () => (d < 0 ? [[x - 5, 0.16], [x - 0.12, 0.16], [x, 0]] : [[x, 0], [x + 0.12, 0.16], [x + 5, 0.16]]), z.a, z.b, 4, { c: [0.78, 0.76, 0.72], us: 0.3, vs: 0.3 });
          every(z.a, z.b, 40, (s) => w.lamp(s, x + d * 0.7, -d, false));
          every(z.a, z.b, 20, (s) => {
            if (MOD(s, 120) < 24 || R() < 0.25) return;
            const ht = 5 + R() * 2.5;
            w.rod('paint', w.P(s + 9, x + d * 1.6, 0), w.P(s + 9, x + d * 1.6, ht * 0.5), 0.12, 0.08, 6, [0.2, 0.15, 0.11]);
            w.tree('leaf', s + 9, x + d * 1.6, ht * 0.32, ht * 0.7, ht * 0.75, [0.75, 1.05, 0.6], R);
          });
        }
        // trolley wires
        for (const x of [L + 4, O - 4]) loft(w, 'paint', () => [[x - 0.03, 6.4], [x, 6.43], [x + 0.03, 6.4]], z.a, z.b, 10, { c: [0.05, 0.05, 0.06] });
        for (const sd of [-1, 1]) {
          const ed = sd < 0 ? L : O,
            homes = z.zone === 'homes';
          if (homes)
            every(z.a + 3, z.b - 3, 7.5, (s) => {
              // a side street every 120 m, and nothing built where the road bends hard
              if (MOD(s, 120) < 22 || Math.abs(tr.at(s, {}).k) > 0.011) return;
              const l = ed + sd * 10.8;
              if (g.free(s, l) > 7) rowHouse(w, s, l, 0.1, sd, R);
            });
          for (const [n, d0, d1, max] of homes
            ? [
                [9, 34, 60, 14],
                [12, 70, 190, 26],
              ]
            : [
                [7, 25, 32, 95],
                [9, 62, 110, 190],
                [8, 120, 220, 240],
              ])
            for (let k = 0; k < (n * span) / 200; k++) {
              const s = z.a + ((k + R() * 0.7) * 200) / n,
                d = lerp(d0, d1, R());
              g.putAt(sd, Math.min(s, z.b), d, (q, l, h) => {
                if (g.free(q, l) > 24) w.building(q, l, h - 5, R, max);
              });
            }
        }
      } else if (z.zone !== 'bridge') {
        const hills = z.zone === 'hills';
        w.rail(L - 0.4, z.a, z.b, 1);
        w.rail(O + 0.4, z.a, z.b, -1);
        for (const sd of [-1, 1]) {
          for (let k = 0; k < ((hills ? 26 : 95) * span) / 200; k++)
            g.putAt(sd, z.a + R() * span, 6 + R() ** 1.4 * (hills ? 120 : 90), (s, l, h, y) => {
              if (y < 5) return;
              const ht = 9 + R() * 9,
                q = 0.75 + R() * 0.4;
              if (R() < 0.6) w.tree('cedar', s, l, h - 0.4, ht * 0.75, ht, [q * 0.8, q * 0.85, q * 0.7], R);
              else {
                w.rod('paint', w.P(s, l, h - 0.5), w.P(s, l, h + ht * 0.6), 0.24, 0.12, 6, [0.42, 0.36, 0.3]);
                w.tree('leaf', s, l, h + ht * 0.3, ht * 0.75, ht * 0.75, [q * 0.7, q * 0.95, q * 0.7], R);
              }
            });
          for (let k = 0; k < (70 * span) / 200; k++)
            g.putAt(sd, z.a + R() * span, 1.6 + R() ** 1.6 * 50, (s, l, h, y) => {
              const q = 0.7 + R() * 0.5,
                v = 0.5 + R() * 1.1;
              if (y > 3) w.card('bush', s, l, h - 0.12, v * 1.8, v, [q * 1.15, q, q * 0.55], R);
            });
          for (let k = 0; k < 7; k++) g.putAt(sd, z.a + R() * span, 3 + R() * 60, (s, l, h) => w.rock(s, l, h - 0.3, 0.5 + R() * R() * 3, R));
        }
        every(z.a, z.b, 8, (s) => {
          const k = tr.at(s, {}).k;
          if (Math.abs(k) > 0.009) w.arrow(s, k > 0 ? L - 0.36 : O + 0.36, k > 0 ? -1 : 1);
        });
      }
    }
    // landmarks of the skyline
    const m = MOD(s0, len);
    if (m === 400) {
      const p = w.P(s0 + 90, L - 95, -8);
      w.rod('conc', p, p.clone().setY(p.y + 235), 27, 0.6, 4, [0.95, 0.94, 0.9]);
      for (const e of [-1, 1]) w.box('conc', s0 + 90, L - 95 + e * 11, 90, 3, 62, 7, { c: [0.9, 0.89, 0.86] });
    }
    if (m === 200) {
      const p = w.P(s0 + 120, O + 120, -8);
      w.rod('f1', p, p.clone().setY(p.y + 190), 22, 21, 20, [0.9, 1, 1.1]);
      w.rod('f1', p.clone().setY(p.y + 190), p.clone().setY(p.y + 245), 21, 11, 20, [0.95, 1.05, 1.15]);
    }
    if (m === 1400) {
      const p = w.P(s0 + 60, O + 130, 10);
      w.rod('conc', p, p.clone().setY(p.y + 55), 5, 4.6, 14, [0.95, 0.93, 0.88]);
      w.rod('conc', p.clone().setY(p.y + 55), p.clone().setY(p.y + 62), 5.4, 5.4, 14, [0.95, 0.93, 0.88]);
    }
  }
  // the median
  loft(w, 'conc', () => [[Rr, 0], [Rr + 0.22, 0.3], [Rr + 0.42, 0.85], [ol - 0.42, 0.85], [ol - 0.22, 0.3], [ol, 0]], s0, s1, 4, { c: [0.76, 0.74, 0.7], vs: 0.1 });
  for (const z of zs) {
    if (z.zone === 'bridge') goldenBridge(w, z.a, z.b, z.from, L, O);
    else if (z.zone === 'park' || z.zone === 'hills') {
      // the approach stands on piers where the ground falls to the shore
      const a = z.zone === 'park' ? Math.max(z.a, z.to - 110) : z.a,
        e = z.zone === 'park' ? z.b : Math.min(z.b, z.from + 110);
      if (e > a) {
        loft(w, 'conc', () => [[O + 0.7, -0.1], [O + 0.7, -2.4], [L - 0.7, -2.4], [L - 0.7, -0.1]], a, e, 10, { c: [0.72, 0.7, 0.66], us: 0.14, vs: 0.14 });
        every(a, e, 36, (s) => {
          for (const x of [L + 2, (L + O) / 2, O - 2]) w.box('conc', s, x, -w.o.y - 14, 2.4, w.o.y + 12, 3.4, { c: [0.72, 0.7, 0.66], uv: 0.14 });
        });
      }
    }
  }
  warnings(w, s0, s1, L - 1.3);
  const gm = MOD(s0, len);
  if (gm === 800 || gm === 1600 || gm === 2200 || gm === 5000) w.gantry(s0 + (gm === 2200 ? 100 : 60), [800, 1600, 2200, 5000].indexOf(gm));
}

/* ================= the split tunnels ================= */
const H = 5.7;
function split(w, { s0, s1, R, L, Rr }) {
  const tr = w.tr,
    lay = tr.lay,
    half = w.half,
    tones = { '-1': [0.1, 0.42, 0.85], 0: [0.75, 0.72, 0.66], 1: [0.95, 0.5, 0.08] };
  for (const z of tr.zones(s0, s1)) {
    if (z.zone === 'open') open(w, z, R, L, Rr);
    else if (z.zone === 'cavern') cavern(w, z, L, Rr);
    // cut where a dividing wall starts or ends, so that it does so sharply
    const cuts = [z.a, z.b],
      lap = Math.floor(z.from / lay.len + 1e-6) * lay.len;
    for (const f of lay.forks) for (const q of [f.a, f.nose, f.tail, f.b]) if (q + lap > z.a && q + lap < z.b) cuts.push(q + lap);
    cuts.sort((a, b) => a - b);
    for (let i = 0; i < cuts.length - 1; i++) {
      const a = cuts[i],
        b = cuts[i + 1],
        mid = (a + b) / 2,
        f = tr.fork(mid),
        st = Math.abs(tr.at(mid, {}).k) > 0.012 ? 2 : 4;
      if (!f) {
        loft(w, 'road', () => [[L, 0], [Rr, 0]], a, b, st);
        if (z.zone === 'tube') tube(w, a, b, st, 0, () => L - 0.9, () => Rr + 0.9, 1, 1, tones[0]);
        continue;
      }
      const m = MOD(mid, lay.len),
        walled = m > f.nose && m < f.tail,
        // half of the floor between the two sides, until there is room for a wall
        inner = (s) => (walled ? WALL : (tr.half(s, 1, {}).x - tr.half(s, -1, {}).x) / 2);
      for (const sd of [-1, 1]) {
        const lo = (s) => (sd < 0 ? L : -inner(s)),
          hi = (s) => (sd < 0 ? inner(s) : Rr);
        loft(w, 'road', (s) => [[lo(s), 0], [hi(s), 0]], a, b, 3, { side: sd });
        tube(w, a, b, 3, sd, (s) => lo(s) - (sd < 0 ? 0.9 : 0), (s) => hi(s) + (sd > 0 ? 0.9 : 0), sd < 0 || walled, sd > 0 || walled, tones[sd]);
        // a solid line along the dividing wall
        if (walled) loft(w, 'paint', () => (sd < 0 ? [[-0.05, 0.014], [0.2, 0.014]] : [[-0.2, 0.014], [0.05, 0.014]]), a, b, 3, { side: sd, c: [0.7, 0.7, 0.66] });
      }
    }
    for (const f of lay.forks) {
      const n = f.nose + lap;
      if (n >= z.a && n < z.b) nose(w, n);
      // which way is which, in time to choose
      for (const back of [170, 80]) {
        const s = n - back;
        if (s < s0 || s >= s1) continue;
        const k = lay.forks.indexOf(f) * 2;
        w.box('metal', s + 0.2, 0, H - 0.5, Rr - L, 0.12, 0.12, { c: [0.4, 0.4, 0.42] });
        w.sign('s' + k, s, -half / 2 - 0.2, H - 2.25, 6, 1.85);
        w.sign('s' + (k + 1), s, half / 2 + 0.2, H - 2.25, 6, 1.85);
      }
    }
  }
  w.side = 0;
  // corners marked on the outside wall
  every(s0, s1, 6, (s) => {
    if (tr.fork(s)) {
      for (const sd of [-1, 1]) {
        const k = tr.bend(s, (sd * half) / 2);
        if (Math.abs(k) < 0.008 || !tr.walled(s)) continue;
        w.side = sd;
        const l = k > 0 ? (sd < 0 ? L - 0.75 : -WALL + 0.12) : sd < 0 ? WALL - 0.12 : Rr + 0.75;
        w.arrow(s, l, k > 0 ? -1 : 1);
      }
      w.side = 0;
      return;
    }
    const k = tr.at(s, {}).k;
    if (Math.abs(k) > 0.0065) w.arrow(s, k > 0 ? L - 0.75 : Rr + 0.75, k > 0 ? -1 : 1);
  });
}
// one box-section tube between the walls at lo(s) and hi(s)
function tube(w, a, b, st, side, lo, hi, wl, wr, tone) {
  const o = { side, us: 0.2, vs: 0.1 },
    dark = [0.34, 0.34, 0.35],
    tile = [0.8, 0.82, 0.82];
  if (wl) {
    loft(w, 'conc', (s) => [[lo(s), 1], [lo(s) + 0.12, 0.9], [lo(s) + 0.2, 0], [lo(s) + 0.9, 0]], a, b, st, { ...o, c: dark });
    loft(w, 'paint', (s) => [[lo(s), 3.5], [lo(s), 1]], a, b, st, { ...o, c: tile });
    loft(w, 'paint', (s) => [[lo(s) + 0.02, 3.25], [lo(s) + 0.02, 2.95]], a, b, st, { ...o, c: tone });
    loft(w, 'conc', (s) => [[lo(s), H], [lo(s), 3.5]], a, b, st, { ...o, c: dark });
  }
  if (wr) {
    loft(w, 'conc', (s) => [[hi(s) - 0.9, 0], [hi(s) - 0.2, 0], [hi(s) - 0.12, 0.9], [hi(s), 1]], a, b, st, { ...o, c: dark });
    loft(w, 'paint', (s) => [[hi(s), 1], [hi(s), 3.5]], a, b, st, { ...o, c: tile });
    loft(w, 'paint', (s) => [[hi(s) - 0.02, 2.95], [hi(s) - 0.02, 3.25]], a, b, st, { ...o, c: tone });
    loft(w, 'conc', (s) => [[hi(s), 3.5], [hi(s), H]], a, b, st, { ...o, c: dark });
  }
  loft(w, 'conc', (s) => [[hi(s), H], [lo(s), H]], a, b, st, { ...o, c: [0.3, 0.3, 0.31] });
  w.side = side;
  const warm = side > 0 ? [8, 4.6, 1.7] : side < 0 ? [3.6, 5.6, 8] : [7, 6.6, 5.6];
  every(a, b, 8, (s) => {
    const x0 = lo(s) + 1.5,
      x1 = hi(s) - 1.5;
    for (const x of side ? [(x0 + x1) / 2] : [x0 + 1.6, x1 - 1.6]) w.box('glow', s, x, H - 0.12, 0.24, 0.08, 4.2, { c: warm });
  });
  every(a, b, 24, (s, i) => {
    // reflectors, and now and then an emergency exit
    if (wl) w.box('glow', s, lo(s) + 0.16, 0.7, 0.06, 0.08, 0.14, { c: [2.6, 1.1, 0.1] });
    if (wr) w.box('glow', s, hi(s) - 0.16, 0.7, 0.06, 0.08, 0.14, { c: [2.6, 1.1, 0.1] });
    if (i % 6 === 0 && wl) {
      w.box('paint', s, lo(s) + 0.03, 0.1, 0.1, 2.3, 1.5, { c: [0.05, 0.34, 0.16] });
      w.box('glow', s, lo(s) + 0.14, 2.6, 0.2, 0.42, 1.3, { c: [0.15, 1.9, 0.7] });
    }
    if (i % 5 === 2 && !side)
      // jet fans under the roof
      for (const x of [-1.1, 1.1]) w.rod('metal', w.P(s - 1.6, x, H - 0.62), w.P(s + 1.6, x, H - 0.62), 0.46, 0.46, 12, [0.5, 0.5, 0.52]);
  });
  w.side = 0;
}
// the point where the road divides: crash barrels, a striped wall end and a light on either side
function nose(w, s) {
  const x = (w.tr.half(s, -1, {}).x + w.tr.half(s, 1, {}).x) / 2;
  for (let k = 0; k < 9; k++) w.box('paint', s + 0.1, x, k * 0.62, 0.5, 0.62, 0.3, { c: k % 2 ? [0.04, 0.04, 0.04] : [0.95, 0.62, 0.02] });
  for (let k = 0; k < 3; k++)
    for (const [h, c] of [
      [0, [0.9, 0.5, 0.02]],
      [0.35, [0.9, 0.9, 0.86]],
      [0.6, [0.9, 0.5, 0.02]],
    ])
      w.rod('paint', w.P(s - 1 - k * 1.1, x, h), w.P(s - 1 - k * 1.1, x, h + 0.35), 0.34, 0.34, 12, c);
  for (const e of [-1, 1]) w.ball(w.P(s - 0.3, x + e * 0.32, 2.3), 0.16, [8, 4.4, 0.3]);
}
function cavern(w, z, L, Rr) {
  const { a, b } = z,
    c = [0.42, 1, 1.7],
    rough = (s, k) => (fbm(s / 7 + k * 5.3 + 50, k * 2.7 + 90, 3) - 0.5) * 2.6,
    // rock arched over the road, closing in at both ends
    ring = (s) => {
      const f = smooth(0, 26, Math.min(s - z.from, z.to - s)),
        x0 = lerp(L - 0.9, L - 8, f),
        x1 = lerp(Rr + 0.9, Rr + 8, f),
        top = lerp(H, 13, f),
        p = [];
      for (let k = 0; k <= 14; k++) {
        const t = (Math.PI * k) / 14,
          q = f * rough(s, k);
        // squarer at the ends, where it meets the tube
        const cs = Math.cos(t),
          sn = Math.sin(t),
          e = lerp(0.12, 0.8, f);
        p.push([lerp(x0, x1, (1 + Math.sign(cs) * Math.abs(cs) ** e) / 2) - Math.sign(cs) * Math.abs(q) * 0.7, Math.abs(sn) ** e * (top + q * 0.8)]);
      }
      return p;
    };
  loft(w, 'conc', ring, a, b, 3, { c, us: 0.16, vs: 0.16 });
  for (const [x, d] of [
    [L, -1],
    [Rr, 1],
  ]) {
    loft(w, 'conc', () => (d < 0 ? [[x - 12, 0.1], [x - 0.5, 0.1]] : [[x + 0.5, 0.1], [x + 12, 0.1]]), a, b, 8, { c: [0.14, 0.2, 0.26] });
    loft(w, 'conc', () => (d < 0 ? [[x - 0.7, 0], [x - 0.5, 0.8], [x - 0.2, 0.8], [x, 0]] : [[x, 0], [x + 0.2, 0.8], [x + 0.5, 0.8], [x + 0.7, 0]]), a, b, 4, { c: [0.5, 0.52, 0.55] });
    every(a, b, 6, (s) => {
      if (Math.min(s - z.from, z.to - s) > 24) w.box('glow', s, x + d * 0.36, 0.8, 0.2, 0.1, 3.4, { c: [0.2, 2.4, 6] });
    });
  }
  every(a, b, 20, (s) => {
    if (Math.min(s - z.from, z.to - s) > 30) for (const x of [-3, 3]) w.box('glow', s, x, 11, 0.5, 0.1, 0.5, { c: [3, 7, 10] });
  });
}
function open(w, z, R, L, Rr) {
  // a trench under the city, open to the sky
  const { a, b } = z,
    T = 9.4,
    x0 = L - 0.9,
    x1 = Rr + 0.9,
    c = [0.62, 0.62, 0.62];
  loft(w, 'conc', () => [[x0, T + 0.9], [x0, 0.9], [x0 + 0.2, 0], [L, 0]], a, b, 4, { c, us: 0.16, vs: 0.1 });
  loft(w, 'conc', () => [[Rr, 0], [x1 - 0.2, 0], [x1, 0.9], [x1, T + 0.9]], a, b, 4, { c, us: 0.16, vs: 0.1 });
  for (const [p, q] of [
    [-150, x0 - 0.3],
    [x1 + 0.3, 150],
  ])
    loft(w, 'conc', () => [[p, T], [q, T], ...(p < 0 ? [[q, T + 0.9], [x0, T + 0.9]] : [])], a, b, 10, { c: [0.3, 0.3, 0.32], us: 0.1, vs: 0.1 });
  loft(w, 'conc', () => [[x1, T + 0.9], [x1 + 0.3, T + 0.9], [x1 + 0.3, T]], a, b, 10, { c: [0.3, 0.3, 0.32] });
  every(a, b, 16, (s) => w.box('conc', s, x0 + 0.1, 0.9, 0.5, T, 0.9, { c: [0.5, 0.5, 0.5], uv: 0.1 }));
  every(a, b, 16, (s) => w.box('conc', s, x1 - 0.1, 0.9, 0.5, T, 0.9, { c: [0.5, 0.5, 0.5], uv: 0.1 }));
  every(a, b, 48, (s) => w.box('conc', s, 0, T - 1, x1 - x0, 1.1, 1.2, { c: [0.5, 0.5, 0.5], uv: 0.1 }));
  every(a, b, 40, (s) => {
    for (const x of [x0 + 0.5, x1 - 0.5]) w.box('glow', s, x, 6, 0.3, 0.16, 1.4, { c: [9, 5.4, 2] });
  });
  // the portals
  for (const [s, on] of [
    [z.from, z.from >= a && z.from > 5],
    [z.to - 0.1, z.to <= b],
  ])
    if (on) {
      w.box('conc', s, 0, H, x1 - x0 + 1, T + 1.6 - H, 1.4, { c: [0.72, 0.72, 0.7], uv: 0.12 });
      w.box('glow', s + (s === z.from ? 0.8 : -0.8), 0, H + 1, x1 - x0 - 2, 0.18, 0.1, { c: [0.4, 2.6, 6] });
    }
  every(a + 14, b - 14, 24, (s) => {
    for (const sd of [-1, 1])
      for (const [p, q, max] of [
        [30, 44, 70],
        [75, 130, 150],
      ])
        if (R() < 0.85) w.building(s + R() * 6, sd * lerp(p, q, R()), T - 1, R, max);
  });
}

/* ================= the switchback pass ================= */
function tsuzura(w, { s0, s1, R, L, Rr }) {
  const tr = w.tr,
    a = {},
    // how much the mountain rises to the left of the road here, per metre
    rise = (s) => {
      const p = tr.at(Math.max(0, s - 260), {}),
        q = tr.at(s + 260, {});
      return ((q.y - p.y) / Math.max(60, p.z - q.z)) * Math.sin(tr.at(s, a).h);
    };
  const g = land(w, {
    s0,
    s1,
    R,
    left: -L,
    right: Rr,
    reach: 620,
    lats: [0, 0.9, 2.2, 4, 6.5, 9.5, 13.5, 19, 27, 38, 54, 78, 112, 160, 230],
    shape: (p) =>
      p.y -
      0.07 +
      smooth(4, 34, p.e) * (nap(p.x, p.z, 36, 0) * 11) +
      smooth(20, 120, p.e) * nap(p.x, p.z, 170, 5, 3) * 60 +
      smooth(0.5, 4, p.e) * nap(p.x, p.z, 7, 30, 2) * 0.9,
    tint: (N) => {
      const q = clamp((1 - N.y) * 2.2);
      return [lerp(0.86, 0.7, q), lerp(0.7, 0.54, q), lerp(0.42, 0.4, q)];
    },
  });
  for (const sd of [-1, 1]) {
    for (let k = 0; k < 190; k++) {
      const far = k > 120;
      g.put(sd, 3.6 + (far ? 25 + R() * 170 : R() ** 1.3 * 55), (s, l, h) => {
        const t = R(),
          q = 0.8 + R() * 0.45;
        if (t < 0.4) {
          const z = 10 + R() * 9;
          w.tree('cedar', s, l, h - 0.5, z * 0.46, z, [q * 0.85, q * 0.9, q * 0.85], R);
        } else {
          // maples at their reddest
          const z = 5 + R() * 5,
            c = t < 0.7 ? [2.1 * q, 0.42 * q, 0.22 * q] : t < 0.88 ? [2.1 * q, 0.85 * q, 0.28 * q] : [1.9 * q, 1.4 * q, 0.45 * q];
          w.rod('paint', w.P(s, l, h - 0.6), w.P(s, l, h + z * 0.6), 0.15, 0.07, 5, [0.14, 0.1, 0.09]);
          w.tree('leaf', s, l, h + z * 0.22, z * 0.95, z * 0.85, c, R);
        }
      });
    }
    for (let k = 0; k < 90; k++)
      g.put(sd, 1.5 + R() ** 1.8 * 28, (s, l, h) => {
        const z = 0.5 + R() * 1,
          q = 0.7 + R() * 0.5;
        w.card('bush', s, l, h - 0.12, z * 1.6, z, [q * 1.2, q * 0.8, q * 0.45], R);
      });
    for (let k = 0; k < 6; k++) g.put(sd, 3 + R() * 30, (s, l, h) => w.rock(s, l, h - 0.25, 0.4 + R() * R() * 2, R));
  }
  // a wall against the hill, a rail along the drop: which side is which changes at every hairpin
  every(s0, s1, 10, (s) => {
    const r = rise(s + 5),
      e = Math.min(s1, s + 10);
    for (const [x, d] of [
      [L, -1],
      [Rr, 1],
    ])
      if (-d * r > 0.12)
        loft(w, 'conc', () => (d < 0 ? [[x - 2, 2.3], [x - 0.95, 2.2], [x - 0.6, -0.2]] : [[x + 0.6, -0.2], [x + 0.95, 2.2], [x + 2, 2.3]]), s, e, 2, { c: [0.6, 0.6, 0.58], us: 0.22, vs: 0.22 });
      else w.rail(x + d * 0.42, s, e, -d, 2);
  });
  for (const [x, d] of [
    [L, -1],
    [Rr, 1],
  ])
    loft(w, 'conc', () => (d < 0 ? [[x - 0.55, 0.02], [x - 0.08, 0.02]] : [[x + 0.08, 0.02], [x + 0.55, 0.02]]), s0, s1, 3, { c: [0.5, 0.5, 0.48], us: 0.3, vs: 0.1 });
  every(s0, s1, 6, (s) => {
    const k = tr.at(s, a).k;
    if (Math.abs(k) > 0.011) w.arrow(s, k > 0 ? L - 0.5 : Rr + 0.5, k > 0 ? -1 : 1);
  });
  // a lantern at the top of each hairpin
  for (const e of tr.lay.list) {
    if (e.kind !== 'hairpin') continue;
    const s = Math.floor(s0 / tr.lay.len) * tr.lay.len + (e.a + e.b) / 2;
    if (s < s0 || s >= s1) continue;
    const l = e.deg > 0 ? L - 1.6 : Rr + 1.6;
    w.rod('paint', w.P(s, l, -1.5), w.P(s, l, 4.6), 0.08, 0.07, 6, [0.3, 0.05, 0.04]);
    w.box('glow', s, l, 3.7, 0.5, 0.75, 0.5, { c: [6, 2.6, 0.7] });
    w.box('paint', s, l, 4.45, 0.75, 0.12, 0.75, { c: [0.1, 0.03, 0.03] });
  }
  warnings(w, s0, s1, L - 1);
}
/* A drag strip under the ground: one wide tube, closed off behind the start. */
function flare(w, { s0, s1, L, Rr }) {
  tube(w, s0, s1, 20, 0, () => L - 0.9, () => Rr + 0.9, 1, 1, [0.06, 0.5, 0.2]);
  if (s0 === 0) w.box('conc', 1, (L + Rr) / 2, 0, Rr - L + 3, H, 0.6, { c: [0.4, 0.4, 0.4] });
  // ribs over the far wall: they streak past the side camera and show the speed
  every(s0, s1, 10, (s) => w.box('conc', s, L - 0.78, 0, 0.3, H, 0.7, { c: [0.3, 0.31, 0.31] }), 5);
}
export const SCENES = { golden, split, tsuzura, flare };
