export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const h2 = (x, y) => {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
export function vnoise(x, y) {
  const xi = Math.floor(x),
    yi = Math.floor(y);
  let u = x - xi,
    v = y - yi;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  return lerp(lerp(h2(xi, yi), h2(xi + 1, yi), u), lerp(h2(xi, yi + 1), h2(xi + 1, yi + 1), u), v);
}
export function fbm(x, y, o = 4) {
  let s = 0,
    a = 0.5;
  for (let i = 0; i < o; i++) {
    s += a * vnoise(x, y);
    x = x * 2.03 + 17;
    y = y * 2.03 + 31;
    a *= 0.5;
  }
  return s;
}
// polyline with rounded corners -> y=f(x). points: [x,y,cornerRadius]
export function rline(pts) {
  const X = [],
    Y = [];
  pts.forEach((p, i) => {
    const r = p[2] || 0;
    if (!r || i === 0 || i === pts.length - 1) {
      X.push(p[0]);
      Y.push(p[1]);
      return;
    }
    const a = pts[i - 1],
      b = pts[i + 1];
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]),
      lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const ta = Math.min(r, la * 0.498) / la,
      tb = Math.min(r, lb * 0.498) / lb;
    const ax = lerp(p[0], a[0], ta),
      ay = lerp(p[1], a[1], ta),
      bx = lerp(p[0], b[0], tb),
      by = lerp(p[1], b[1], tb);
    for (let k = 0; k <= 12; k++) {
      const t = k / 12,
        u = 1 - t;
      X.push(u * u * ax + 2 * u * t * p[0] + t * t * bx);
      Y.push(u * u * ay + 2 * u * t * p[1] + t * t * by);
    }
  });
  return (x) => {
    if (x <= X[0]) return Y[0];
    const n = X.length - 1;
    if (x >= X[n]) return Y[n];
    let lo = 0,
      hi = n;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (X[m] <= x) lo = m;
      else hi = m;
    }
    const w = X[hi] - X[lo];
    return w < 1e-9 ? Y[lo] : lerp(Y[lo], Y[hi], (x - X[lo]) / w);
  };
}
// signed distance to polygon (negative inside)
export function sdPoly(poly, x, y) {
  let d = 1e9,
    s = 1;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[i],
      [bx, by] = poly[j];
    const ex = bx - ax,
      ey = by - ay,
      wx = x - ax,
      wy = y - ay;
    const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey));
    d = Math.min(d, (wx - ex * t) ** 2 + (wy - ey * t) ** 2);
    const c1 = y >= ay,
      c2 = y < by,
      c3 = ex * wy > ey * wx;
    if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
  }
  return s * Math.sqrt(d);
}
// a blurred rectangle. Drawn as the shadow of one far off the canvas, because Safari has no canvas filters
export function softRect(g, blur, color, x, y, w, h) {
  g.save();
  g.shadowBlur = blur * 2;
  g.shadowColor = color;
  g.shadowOffsetX = 4096;
  g.fillStyle = '#000';
  g.fillRect(x - 4096, y, w, h);
  g.restore();
}
export function canvas(w, h, fn) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  fn(c.getContext('2d'), w, h);
  return c;
}
