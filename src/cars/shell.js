// Small surface-CAD kernel: one smooth lofted half-shell per car, carved into
// paint / glass / lights / gaps by implicit functions, then mirrored.
import * as THREE from 'three';
import { rline, lerp, smooth, sdPoly } from '../engine/util.js';
const S = 8; // x y z nx ny nz v d
export function makeShell(c, res = 1) {
  const top = rline(c.top),
    belt = rline(c.belt),
    xr = rline(c.xr),
    wid = rline(c.wid),
    bot = rline(c.bot),
    L = c.L;
  const nc = Math.max(4, ((c.dents ? 26 : 10) * res) | 0),
    nf = Math.max(4, ((c.dents ? 40 : 14) * res) | 0),
    nm = Math.max(res < 0.15 ? 18 : 24, (112 * res) | 0),
    // folded cars need an even count, so a row of points lands on every crease
    fold = !!c.fold,
    // moulded hollows need a finer net to come out smooth
    soft = c.dents && res > 0.8,
    per = soft ? 10 : fold ? (res < 0.4 ? 2 : res < 0.8 ? 4 : 6) : res < 0.15 ? 1 : res < 0.4 ? 3 : res < 0.8 ? 4 : 6;
  const { rf, kf, rr, kr } = c.plan;
  const ease = (d, r, k) =>
    d >= r ? 1 : fold ? 1 - k * (1 - d / r) : d >= r ? 1 : 1 - k * (1 - Math.sqrt(Math.max(0, 1 - (1 - d / r) ** 2)));
  const N = 11;
  // teardrop glasshouse standing inboard of the shoulders: half width of its base at station d
  const hl = c.house && rline(c.house),
    vl = c.house && rline(c.valley),
    house =
      hl &&
      ((d) => {
        const [a, e, w] = c.screen;
        return d <= a ? 0 : d < e ? w * Math.sqrt(1 - ((e - d) / (e - a)) ** 2) : hl(d);
      });
  function section(d) {
    const yB = bot(d),
      yS = belt(d),
      yT = Math.max(top(d), yS + 0.012),
      W = wid(d);
    const hs = house && house(d),
      hk = house ? smooth(c.screen[0] - 0.1, c.screen[0] + 0.06, d) : 0,
      xq = Math.min(xr(d), W * 0.9),
      xR = hk ? lerp(xq, Math.min(xq, hs * 0.8), hk) : xq,
      cr = Math.min(0.035 + 0.02 * (c.crown || 1), (yT - yS) * 0.5),
      yR = yT - cr,
      H = yS - yB,
      G = yR - yS,
      w5 = W * (c.shoulderF ? lerp(c.shoulderF, c.shoulder, smooth(0.8, 1.6, d)) : c.shoulder || 0.945);
    const cabin = smooth(0.06, 0.25, G);
    if (fold) {
      // flat panels meeting at hard edges: tucked sill, waist crease, one straight pane from belt to roof
      const s = c.fold.map(([x, h]) => [W * x, yB + h * H]),
        up = (t, h) => [lerp(w5, xR, t), yS + h * G];
      return [...s, [w5, yS], up(0.1, 0.1), up(0.8, 0.8), [xR, yR], [xR * 0.86, yR + cr], [xR * 0.4, yT], [0, yT]];
    }
    const p = [
      [W * (c.tuck || 0.94), yB],
      [W * 0.985, yB + 0.2 * H],
      [W * 0.992, yB + 0.5 * H],
      [W * 1.0, yB + 0.74 * H],
      [W * 0.985, yB + 0.93 * H],
      [w5, yS + 0.004],
    ];
    const sx = lerp(w5, xR, lerp(0.33, 0.16, cabin));
    p.push([sx, yS + lerp(0.36 * G, 0.05 * G + 0.012, cabin)]);
    p.push([lerp(w5, xR, lerp(0.7, 0.86, cabin)), yS + lerp(0.76, 0.84, cabin) * G]);
    if (hk) {
      p[6] = [lerp(p[6][0], hs, hk), lerp(p[6][1], Math.min(yS + 0.012 + 0.03 * G - vl(d), yT - 0.004), hk)];
      p[7] = [lerp(p[7][0], lerp(hs, xR, 0.8), hk), lerp(p[7][1], yS + 0.8 * G, hk)];
    }
    p.push([xR, yR], [xR * 0.72, yR + cr * 0.72], [xR * 0.35, yT], [0, yT]);
    return p;
  }
  function ev(p, v) {
    let k = Math.min(N - 2, Math.floor(v)),
      t = v - k;
    const a = k === 0 ? p[0] : [(p[k][0] + p[k + 1][0]) / 2, (p[k][1] + p[k + 1][1]) / 2],
      b = p[k + 1];
    const e = k === N - 2 ? p[N] : [(p[k + 1][0] + p[k + 2][0]) / 2, (p[k + 1][1] + p[k + 2][1]) / 2],
      u = 1 - t;
    const r = [u * u * a[0] + 2 * u * t * b[0] + t * t * e[0], u * u * a[1] + 2 * u * t * b[1] + t * t * e[1]],
      h = c.sharp ?? 0.3;
    if (!h) return r;
    const q =
      t < 0.5 ? [lerp(a[0], b[0], 2 * t), lerp(a[1], b[1], 2 * t)] : [lerp(b[0], e[0], 2 * t - 1), lerp(b[1], e[1], 2 * t - 1)];
    return [lerp(r[0], q[0], h), lerp(r[1], q[1], h)];
  }
  const leanF = rline(c.leanF),
    leanR = rline(c.leanR);
  // surface features: blistered arches, a crisp waist crease with a scalloped door, and a raised bonnet
  const Ra = c.wheelR + (c.archGap ?? 0.038),
    VC = c.creaseV || 3.5,
    fl = c.flare ?? 0.026,
    sc = c.scallop ?? 0.03,
    hb = c.hoodB ?? 0.016,
    dm = (d) => smooth(c.fa + Ra + 0.02, c.fa + Ra + 0.5, d) * (1 - smooth(c.ra - Ra - 0.55, c.ra - Ra - 0.04, d));
  function feature(d, v, x, y) {
    if (v < 5.6) {
      const k = 1 - smooth(4.5, 5.6, v);
      let b = 0;
      for (const a of [c.fa, c.ra]) b = Math.max(b, 1 - smooth(Ra - 0.02, Ra + 0.2, Math.hypot(d - a, (y - c.wheelR) * 0.9)));
      x += (d < L / 2 ? (c.flareF ?? fl) : fl) * b * k;
      const m = dm(d);
      if (m > 0) {
        const q = v < VC ? Math.pow(Math.max(0, (v - 0.9) / (VC - 0.9)), 1.5) : Math.max(0, 1 - (v - VC) / 0.375);
        x -= sc * m * q;
      }
    } else if (v > 7.5 && d < c.cowl) {
      y += hb * smooth(7.75, 8.15, v) * smooth(0.12, 0.45, d) * (1 - smooth(c.cowl - 0.22, c.cowl - 0.02, d));
    }
    // the front wing ends in a C-shaped edge that stands proud of the door
    if (c.gill && v < 5.2) {
      const k = d - c.gill[0] - 0.12 * ((y - 0.56) / 0.3) ** 2;
      if (k > 0)
        x -= c.gill[1] * smooth(0, 0.045, k) * (1 - smooth(0.06, 0.6, k)) * (1 - smooth(4.2, 5.2, v)) * smooth(0.12, 0.26, y);
    }
    // two shallow humps over the seats, running back to the engine bay
    if (c.roofHump && v > 6.5 && d > c.roofF)
      y +=
        c.roofHump *
        smooth(0.1, 0.2, x) *
        (1 - smooth(0.38, 0.5, x)) *
        smooth(c.roofF + 0.05, c.roofF + 0.4, d) *
        (1 - smooth(c.roofR + 0.1, c.roofR + 0.6, d));
    // a soft crease along the bonnet
    if (c.hoodRib && v > 5 && d < c.cowl) {
      const [[ax, ad], [bx, bd]] = c.hoodRib,
        t = (ad - d) / (ad - bd);
      y += 0.022 * Math.max(0, 1 - Math.abs(x - lerp(ax, bx, t)) / 0.12) * smooth(-0.02, 0.1, t) * (1 - smooth(0.5, 1.05, t));
    }
    // raised centre spine, widening from the tip of the nose toward the screen
    if (c.hoodSpine && v > 5 && d < c.cowl) {
      const [h, w0, w1, dr, de] = c.hoodSpine,
        w = lerp(w0, w1, smooth(0.1, 0.8, d));
      y += h * (1 - smooth(w, w + 0.11, x)) * smooth(0, dr, d) * (1 - smooth(de - 0.35, de, d));
    }
    if (c.wingDip && v > 5 && d < 1.3)
      y -= c.wingDip * (1 - smooth(0.5, 0.78, x)) * smooth(0.14, 0.45, d) * (1 - smooth(0.5, 0.85, d));
    if (c.tailDip && v > 5 && d > 3.4) y -= c.tailDip * smooth(3.5, 4.05, d) * (1 - smooth(0.6, 0.7, x)) * smooth(0.12, 0.24, x);
    // bonnet sunk between the front wings
    if (c.hoodDip && d < c.cowl)
      y -= c.hoodDip * smooth(6.2, 8, v) * smooth(0.2, 0.6, d) * (1 - smooth(c.cowl - 0.25, c.cowl, d));
    // valley between the rear haunches and the spine
    if (c.dish && v > 5.8 && v < 9 && d > c.roofR - 0.1)
      y -=
        c.dish *
        Math.sin((Math.PI * (v - 5.8)) / 3.2) ** 2 *
        smooth(c.roofR - 0.1, c.ra - 0.2, d) *
        (1 - 0.6 * smooth(c.ra, L, d));
    return [x, y];
  }
  function point(d, v, s, sec) {
    let [x, y] = ev(sec || section(d), v);
    [x, y] = feature(d, v, x, y);
    const e = d < L / 2 ? ease(d, rf, kf) : ease(L - d, rr, kr);
    x *= e;
    const et = fold ? 1 : d < L / 2 ? ease(d, 0.16, 0.12) : ease(L - d, 0.08, 0.06);
    y = 0.45 + (y - 0.45) * (y > 0.45 ? et : 1);
    const xw = c.hw * (d < L / 2 ? 1 - kf : 1 - kr);
    x *= s;
    let z = d;
    const wf = 1 - smooth(0, 0.75, d),
      wr = 1 - smooth(0, c.tailR || 0.6, L - d),
      q = fold ? 1 - Math.abs(x / xw) : 1 - Math.min(1.6, (x / xw) ** 2),
      qf = c.bow ? 1 - Math.min(1.6, Math.hypot(x / xw, 0.08) ** c.bow[0]) : q;
    z += wf * (-c.plan.bf * qf + (c.bow ? c.bow[1] : 0) + leanF(y)) + wr * (c.plan.br * q - leanR(y));
    // soft hollows pressed into the bumpers (seen from the end) and the flanks (seen from the side)
    for (const [k, a, h, ra, rh, dp, soft] of c.dents || []) {
      const g = (u, w) => 1 - smooth(1 - soft, 1, (Math.abs(u) ** 4 + Math.abs(w) ** 4) ** 0.25);
      if (k === 's') {
        if (v < 5) x -= s * dp * g((z - a) / ra, (y - h) / rh) * (c.dentGrow ? smooth(a - ra, a + ra * 0.7, z) : 1);
      } else if (k === 'f' ? d < 0.9 : L - d < 0.8) {
        const q = dp * g((Math.abs(x) - a) / ra, (y - h) / rh);
        z += k === 'f' ? q : -q;
      }
    }
    return [x, y, z - L / 2];
  }
  const rows = [];
  for (let i = 0; i < nf; i++) rows.push([0, i / nf]);
  // a sculpted nose needs a finer mesh, or its edges come out ragged
  const n0 = c.hoodSpine && res > 0.4 ? Math.round(nc * 3.2) : nc;
  for (let i = 0; i <= n0; i++) rows.push([rf * (1 - Math.cos(((i / n0) * Math.PI) / 2)), 1]);
  for (let i = 1; i < nm; i++) rows.push([lerp(rf, L - rr, i / nm), 1]);
  for (let i = nc; i >= 0; i--) rows.push([L - rr * (1 - Math.cos(((i / nc) * Math.PI) / 2)), 1]);
  for (let i = nf - 1; i >= 0; i--) rows.push([L, i / nf]);
  if (fold)
    // move the closest row onto every fold line
    for (const k of [c.top, c.belt, c.xr, c.wid].flat()) {
      if (k[0] < rf + 0.02 || k[0] > L - rr - 0.02) continue;
      let b = null;
      for (const r of rows)
        if (r[1] === 1 && r[0] > rf && r[0] < L - rr && (!b || Math.abs(r[0] - k[0]) < Math.abs(b[0] - k[0]))) b = r;
      if (b) b[0] = k[0];
    }
  const nv = (N - 1) * per,
    R = rows.length,
    C = nv + 1,
    P = new Float64Array(R * C * 3),
    Nn = new Float64Array(R * C * 3);
  rows.forEach(([d, s], i) => {
    const sec = section(d);
    for (let j = 0; j < C; j++) {
      const p = point(d, j / per, s, sec);
      P.set(p, (i * C + j) * 3);
    }
  });
  const tri = (a, b, e) => {
    a *= 3;
    b *= 3;
    e *= 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[e] - P[a],
      vy = P[e + 1] - P[a + 1],
      vz = P[e + 2] - P[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    for (const q of [a, b, e]) {
      Nn[q] += x;
      Nn[q + 1] += y;
      Nn[q + 2] += z;
    }
  };
  const T = [];
  for (let i = 0; i < R - 1; i++)
    for (let j = 0; j < nv; j++) {
      const a = i * C + j,
        b = a + 1,
        e = a + C,
        f = e + 1;
      tri(a, b, f);
      tri(a, f, e);
      T.push(a, b, f, a, f, e);
    }
  for (let i = 0; i < R * C; i++) {
    const j = i % C,
      r = (i / C) | 0;
    if (j === nv || rows[r][1] === 0) Nn[i * 3] = 0;
    const l = Math.hypot(Nn[i * 3], Nn[i * 3 + 1], Nn[i * 3 + 2]) || 1;
    Nn[i * 3] /= l;
    Nn[i * 3 + 1] /= l;
    Nn[i * 3 + 2] /= l;
  }
  // folded cars: each corner only blends with neighbouring faces that lie almost in the same plane
  let Nc = null;
  if (fold) {
    const nf3 = T.length / 3,
      fn = new Float64Array(T.length),
      at = Array.from({ length: R * C }, () => []);
    Nc = new Float64Array(T.length * 3);
    for (let t = 0; t < nf3; t++) {
      const [a, b, e] = [T[t * 3] * 3, T[t * 3 + 1] * 3, T[t * 3 + 2] * 3],
        u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]],
        v = [P[e] - P[a], P[e + 1] - P[a + 1], P[e + 2] - P[a + 2]];
      fn[t * 3] = u[1] * v[2] - u[2] * v[1];
      fn[t * 3 + 1] = u[2] * v[0] - u[0] * v[2];
      fn[t * 3 + 2] = u[0] * v[1] - u[1] * v[0];
      for (let k = 0; k < 3; k++) at[T[t * 3 + k]].push(t);
    }
    const len = (t) => Math.hypot(fn[t * 3], fn[t * 3 + 1], fn[t * 3 + 2]);
    for (let i = 0; i < T.length; i++) {
      const t = (i / 3) | 0,
        l = len(t) || 1,
        n = [0, 0, 0];
      for (const q of at[T[i]]) {
        const m = len(q);
        if (m < 1e-12) continue;
        const dot = (fn[t * 3] * fn[q * 3] + fn[t * 3 + 1] * fn[q * 3 + 1] + fn[t * 3 + 2] * fn[q * 3 + 2]) / (l * m);
        if (q === t || dot > 0.988) for (let k = 0; k < 3; k++) n[k] += fn[q * 3 + k];
      }
      const m = Math.hypot(...n) || 1;
      for (let k = 0; k < 3; k++) Nc[i * 3 + k] = n[k] / m;
    }
  }
  const out = new Array(T.length * S);
  let o = 0;
  for (let t = 0; t < T.length; t++) {
    const i = T[t],
      r = (i / C) | 0,
      V = Nc || Nn,
      n = (Nc ? t : i) * 3;
    out[o++] = P[i * 3];
    out[o++] = P[i * 3 + 1];
    out[o++] = P[i * 3 + 2];
    out[o++] = V[n];
    out[o++] = V[n + 1];
    out[o++] = V[n + 2];
    out[o++] = (i % C) / per;
    out[o++] = rows[r][0];
  }
  // x on the body side at height y, station z
  const sideAt = (d, y) => {
    const sec = section(d);
    let a = point(d, 0, 1, sec);
    if (y <= a[1]) return a;
    for (let v = 0.1; v < 5.6; v += 0.1) {
      const p = point(d, v, 1, sec);
      if (p[1] >= y) {
        const k = (y - a[1]) / Math.max(1e-6, p[1] - a[1]);
        return [lerp(a[0], p[0], k), y, lerp(a[2], p[2], k)];
      }
      a = p;
    }
    return a;
  };
  const sideX = (z, y) => {
    let d = z + L / 2,
      p = sideAt(d, y);
    // a swept nose or tail moves the skin along the car, so home in on the section that really passes through z
    for (let i = 0; i < 6 && Math.abs(z - p[2]) > 0.001; i++) {
      d = Math.min(L - 0.001, Math.max(0.001, d + (z - p[2]) * 0.8));
      p = sideAt(d, y);
    }
    return p[0] + (c.plates ? plateH(c, d, y) : 0);
  };
  return { tris: out, top, belt, wid, bot, xr, house, sideX, point, section };
}
// split triangle soup by f(x,y,z,v,d): returns [f<0, f>=0]. Triangles near the cut are
// subdivided down to `fine` metres first, so thin lines and sharp corners stay crisp.
export function split(t, f, fine = 9) {
  const A = [],
    B = [],
    n = t.length,
    ev = (p) => f(p[0], p[1], p[2], p[6], p[7]);
  const put = (a, p, q, r) => {
    for (const k of [p, q, r]) for (let i = 0; i < S; i++) a.push(k[i]);
  };
  const mid = (p, q) => {
      const r = new Array(S);
      for (let i = 0; i < S; i++) r[i] = (p[i] + q[i]) / 2;
      return r;
    },
    len = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  const go = (p, w) => {
    const e = Math.max(len(p[0], p[1]), len(p[1], p[2]), len(p[2], p[0])),
      lo = Math.min(w[0], w[1], w[2]),
      hi = Math.max(w[0], w[1], w[2]),
      mix = lo < 0 && hi >= 0;
    if (e > fine && (mix || Math.min(Math.abs(lo), Math.abs(hi)) < e * 0.3)) {
      const a = mid(p[0], p[1]),
        b = mid(p[1], p[2]),
        c = mid(p[2], p[0]),
        wa = ev(a),
        wb = ev(b),
        wc = ev(c);
      if (!mix && e <= fine * 2 && wa < 0 === lo < 0 && wb < 0 === lo < 0 && wc < 0 === lo < 0) {
        put(lo < 0 ? A : B, ...p);
        return;
      }
      go([p[0], a, c], [w[0], wa, wc]);
      go([a, p[1], b], [wa, w[1], wb]);
      go([c, b, p[2]], [wc, wb, w[2]]);
      go([a, b, c], [wa, wb, wc]);
      return;
    }
    if (!mix) {
      put(lo < 0 ? A : B, ...p);
      return;
    }
    const pa = [],
      pb = [];
    for (let k = 0; k < 3; k++) {
      const m = (k + 1) % 3;
      (w[k] < 0 ? pa : pb).push(p[k]);
      if (w[k] < 0 !== w[m] < 0) {
        const u = w[k] / (w[k] - w[m]),
          r = p[k].map((e, h) => e + (p[m][h] - e) * u);
        pa.push(r);
        pb.push(r);
      }
    }
    for (let i = 1; i < pa.length - 1; i++) put(A, pa[0], pa[i], pa[i + 1]);
    for (let i = 1; i < pb.length - 1; i++) put(B, pb[0], pb[i], pb[i + 1]);
  };
  for (let o = 0; o < n; o += S * 3) {
    const w = [0, 1, 2].map((k) => {
        const q = o + k * S;
        return f(t[q], t[q + 1], t[q + 2], t[q + 6], t[q + 7]);
      }),
      lo = Math.min(w[0], w[1], w[2]),
      hi = Math.max(w[0], w[1], w[2]);
    const far = lo >= 0 ? lo : hi < 0 ? -hi : 0;
    if (far > (fine < 9 ? 0.02 : 0) || (fine >= 9 && (lo >= 0 || hi < 0))) {
      const a = lo < 0 ? A : B;
      for (let k = 0; k < S * 3; k++) a.push(t[o + k]);
      continue;
    }
    go([t.slice(o, o + S), t.slice(o + S, o + 2 * S), t.slice(o + 2 * S, o + 3 * S)], w);
  }
  return [A, B];
}
// Hard-edged side panels, drawn in (station, height). Two kinds:
// `p` an outline (or `c` a circle) pushed out or in by `h` over a bevel `w`; `l` a crease line with its own slope above and below, w: [up, down].
// The body is cut exactly along every edge, so creases stay sharp however coarse the mesh is.
const inside = (q, d, y) => (q.c ? Math.hypot(d - q.c[0], y - q.c[1]) - q.c[2] : sdPoly(q.p, d, y));
const along = (q, d, y) => {
  const [[ad, ay], [bd, by]] = q.l,
    l = Math.hypot(bd - ad, by - ay),
    ud = (bd - ad) / l,
    uy = (by - ay) / l;
  return [(y - ay) * ud - (d - ad) * uy, ((d - ad) * ud + (y - ay) * uy) / l];
};
// door scooped inward: deeper toward the rear, sloping in from a crease below the windows and from a ledge at the sill,
// and ending dead at the front edge of the haunch, which is left standing proud
const scoop = (q, d, y) => [(q.top - y) / q.w[0], along({ l: q.ledge }, d, y)[0] / q.w[1], sdPoly(q.haunch, d, y) / 0.018];
export const plateH = (c, d, y) => {
  let h = 0;
  if (c.scoop) {
    const q = c.scoop,
      m = Math.min(1, ...scoop(q, d, y));
    if (m > 0) h -= q.h * m * Math.min(1, Math.max(0, (d - q.from) / (q.to - q.from)));
  }
  for (const q of c.plates || []) {
    if (!q.l) h += q.h * Math.min(1, Math.max(0, 1 - inside(q, d, y) / q.w));
    else {
      const [s, t] = along(q, d, y),
        [f0, f1] = q.fade || [0.25, 0.25],
        k = 1 - (s > 0 ? s / q.w[0] : -s / q.w[1]);
      if (k > 0) h += q.h * k * smooth(0, f0, t) * (1 - smooth(1 - f1, 1, t));
    }
  }
  return h;
};
export function facet(t, c, fine = 9) {
  if (!c.plates) return t;
  // only the flanks are worked on; everything above the shoulder passes straight through
  const rest = [],
    flank = [];
  for (let o = 0; o < t.length; o += S * 3) {
    const a =
      Math.min(t[o + 6], t[o + S + 6], t[o + 2 * S + 6]) < 5.8 && Math.max(t[o], t[o + S], t[o + 2 * S]) > 0.5 ? flank : rest;
    for (let k = 0; k < S * 3; k++) a.push(t[o + k]);
  }
  t = flank;
  const far = [],
    cut = (f, m) => {
      const [a, b] = split(t, (x, y, z, v, d) => (v > 5.8 ? 1 : f(d, y)), m);
      for (let i = 0; i < b.length; i++) a.push(b[i]);
      t = a;
    };
  if (c.scoop) {
    const q = c.scoop,
      near = (f) => (d, y) => (d < q.from || d > 3 || y < 0.1 || y > q.top + 0.3 ? 1 : f(d, y));
    for (const k of [0, 1])
      for (const o of [0, 1])
        cut(
          near((d, y) => (scoop(q, d, y)[k] - o) * q.w[k]),
          9,
        );
    cut(
      near((d, y) => (scoop(q, d, y)[0] - scoop(q, d, y)[1]) * 0.1),
      9,
    );
    for (const o of [0, 1])
      cut(
        near((d, y) => (scoop(q, d, y)[2] - o) * 0.018),
        fine,
      );
  }
  for (const q of c.plates)
    if (!q.l) for (const o of [0, q.w]) cut((d, y) => inside(q, d, y) - o, fine);
    else
      for (const o of [0, q.w[0], -q.w[1]])
        cut((d, y) => {
          const [s, k] = along(q, d, y);
          return k < -0.15 || k > 1.15 ? 1 : s - o;
        }, 9);
  const e = 0.0004;
  // panels far from every plate keep their shape
  const flat = (d, y) =>
    !(c.scoop && d > c.scoop.from - 0.1 && d < 3.1) &&
    c.plates.every((q) => (q.l ? Math.abs(along(q, d, y)[0]) > Math.max(...q.w) + 0.12 : inside(q, d, y) > q.w + 0.12));
  for (let o = 0; o < t.length; o += S * 3) {
    if (flat(t[o + 7], t[o + 1])) continue;
    const cy = (t[o + 1] + t[o + S + 1] + t[o + 2 * S + 1]) / 3,
      cd = (t[o + 7] + t[o + S + 7] + t[o + 2 * S + 7]) / 3;
    for (let k = 0; k < 3; k++) {
      const i = o + k * S,
        f = 1 - smooth(4.7, 5.7, t[i + 6]);
      if (!f) continue;
      // the slope is read just inside this triangle, so each side of a crease keeps its own normal
      const r = Math.min(1, Math.max(0.08, 0.004 / (Math.hypot(t[i + 1] - cy, t[i + 7] - cd) + 1e-9))),
        y = lerp(t[i + 1], cy, r),
        d = lerp(t[i + 7], cd, r),
        hy = ((plateH(c, d, y + e) - plateH(c, d, y - e)) / (2 * e)) * f,
        hd = ((plateH(c, d + e, y) - plateH(c, d - e, y)) / (2 * e)) * f,
        nx = t[i + 3],
        ny = t[i + 4] - nx * hy,
        nz = t[i + 5] - nx * hd,
        l = Math.hypot(nx, ny, nz) || 1;
      far.push([i, t[i] + plateH(c, t[i + 7], t[i + 1]) * f * smooth(0.15, 0.6, nx), nx / l, ny / l, nz / l]);
    }
  }
  for (const [i, x, a, b, g] of far) {
    t[i] = x;
    t[i + 3] = a;
    t[i + 4] = b;
    t[i + 5] = g;
  }
  for (let i = 0; i < rest.length; i++) t.push(rest[i]);
  return t;
}
export function toGeo(t, { mirror = true, off = 0 } = {}) {
  const n = t.length / S,
    m = mirror ? 2 : 1,
    P = new Float32Array(n * 3 * m),
    N = new Float32Array(n * 3 * m),
    U = new Float32Array(n * 2 * m);
  for (let i = 0; i < n; i++) {
    const o = i * S,
      nx = t[o + 3],
      ny = t[o + 4],
      nz = t[o + 5],
      x = t[o] + nx * off,
      y = t[o + 1] + ny * off,
      z = t[o + 2] + nz * off,
      // box-projected UVs; one axis per triangle, so the weave never smears where the surface turns
      q = (i - (i % 3)) * S,
      ax = Math.abs(t[q + 3] + t[q + S + 3] + t[q + 2 * S + 3]),
      ay = Math.abs(t[q + 4] + t[q + S + 4] + t[q + 2 * S + 4]),
      az = Math.abs(t[q + 5] + t[q + S + 5] + t[q + 2 * S + 5]),
      up = ay > ax && ay > az,
      u = up ? x : ax > az ? z : x,
      w = up ? z : y,
      side = !up && ax > az;
    P.set([x, y, z], i * 3);
    N.set([nx, ny, nz], i * 3);
    U.set([u, w], i * 2);
    if (mirror) {
      const k = i % 3,
        j = n + i - k + (k === 0 ? 0 : 3 - k);
      P.set([-x, y, z], j * 3);
      N.set([-nx, ny, nz], j * 3);
      U.set([side ? u : -u, w], j * 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  return g;
}
// nearest surface hit along z from the front (dir=1) or the rear (dir=-1)
export function castZ(t, x, y, dir) {
  let best = null,
    bz = 1e9;
  x = Math.abs(x);
  for (let o = 0; o < t.length; o += S * 3) {
    const ax = t[o],
      ay = t[o + 1],
      bx = t[o + S],
      by = t[o + S + 1],
      cx = t[o + 2 * S],
      cy = t[o + 2 * S + 1];
    const D = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(D) < 1e-12) continue;
    const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / D,
      v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / D,
      w = 1 - u - v;
    if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
    const z = u * t[o + 2] + v * t[o + S + 2] + w * t[o + 2 * S + 2];
    if (z * dir < bz) {
      bz = z * dir;
      const nn = (k) => u * t[o + k] + v * t[o + S + k] + w * t[o + 2 * S + k];
      best = { z, n: [nn(3), nn(4), nn(5)] };
    }
  }
  return best;
}
export { sdPoly };
// side walls for a recessed opening: every outline edge of the patch is extruded inward by `depth`
// `cuts` are the functions that carved it, so only true outline edges get a wall
export function toWalls(t, depth, cuts, from = 0) {
  const key = (o) => `${Math.round(t[o] * 5e3)},${Math.round(t[o + 1] * 5e3)},${Math.round(t[o + 2] * 5e3)}`,
    edges = new Map(),
    P = [],
    N = [];
  for (let o = 0; o < t.length; o += S * 3)
    for (let k = 0; k < 3; k++) {
      const a = o + k * S,
        b = o + ((k + 1) % 3) * S,
        ka = key(a),
        kb = key(b);
      if (ka === kb) continue;
      if (!edges.delete(kb + '|' + ka)) edges.set(ka + '|' + kb, [a, b]);
    }
  const on = (a, b) =>
    cuts.some((f) =>
      [0, 0.5, 1].every((k) => {
        const q = (i) => lerp(t[a + i], t[b + i], k);
        return Math.abs(f(q(0), q(1), q(2), q(6), q(7))) < 0.0016;
      }),
    );
  for (const [a, b] of edges.values()) {
    if (!on(a, b)) continue;
    if (t[a] < 0.003 && t[b] < 0.003) continue; // the centre line is not an edge, the mirrored half continues there
    const p = (o, d) => [t[o] - t[o + 3] * d, t[o + 1] - t[o + 4] * d, t[o + 2] - t[o + 5] * d],
      A = p(a, from),
      B = p(b, from),
      C = p(b, depth),
      D = p(a, depth),
      u = new THREE.Vector3(B[0] - A[0], B[1] - A[1], B[2] - A[2]),
      n = u.cross(new THREE.Vector3(D[0] - A[0], D[1] - A[1], D[2] - A[2])).normalize();
    for (const m of [1, -1])
      for (const q of m > 0 ? [A, B, C, A, C, D] : [A, C, B, A, D, C]) {
        P.push(q[0] * m, q[1], q[2]);
        N.push(n.x * m, n.y, n.z);
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  return g;
}
// height of the bodywork straight above a point on the ground
export function castY(t, x, z) {
  let best = -1;
  x = Math.abs(x);
  for (let o = 0; o < t.length; o += S * 3) {
    const ax = t[o],
      az = t[o + 2],
      bx = t[o + S],
      bz = t[o + S + 2],
      cx = t[o + 2 * S],
      cz = t[o + 2 * S + 2],
      D = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(D) < 1e-12) continue;
    const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / D,
      v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / D,
      w = 1 - u - v;
    if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
    best = Math.max(best, u * t[o + 1] + v * t[o + S + 1] + w * t[o + 2 * S + 1]);
  }
  return best;
}
