import { lerp } from '../engine/util.js';
import * as THREE from 'three';
import { DS, forkAt, halfOf, layOut } from './course.js';
// Centre line integrated from a bounded heading, so the road can never cross itself.
export class Track {
  constructor(theme) {
    this.theme = theme;
    const N = 32000;
    this.N = N;
    this.len = (N - 2) * DS;
    const X = (this.X = new Float64Array(N)),
      Y = (this.Y = new Float64Array(N)),
      Z = (this.Z = new Float64Array(N)),
      H = (this.H = new Float64Array(N)),
      K = (this.K = new Float64Array(N));
    const c = theme.curves,
      e = theme.hills,
      lay = (this.lay = theme.course ? layOut(theme.course) : null);
    for (let i = 0; i < N; i++) {
      const s = i * DS;
      let h = 0,
        k = 0,
        y = 0;
      if (lay) {
        // laid out corner by corner, one lap after another
        const j = i % lay.n;
        h = lay.h[j];
        k = lay.k[j];
        y = lay.y[j] + (theme.base || 0);
      } else {
        for (const [a, l, p] of c) {
          h += a * Math.sin(s / l + p);
          k += (a / l) * Math.cos(s / l + p);
        }
        for (const [a, l, p] of e) y += a * Math.sin(s / l + p);
      }
      H[i] = h;
      K[i] = k;
      Y[i] = y;
      if (i) {
        const m = (H[i] + H[i - 1]) / 2;
        X[i] = X[i - 1] + Math.sin(m) * DS;
        Z[i] = Z[i - 1] - Math.cos(m) * DS;
      }
    }
    // how far each curve turns in total, in radians, known all the way through it
    const A = (this.A = new Float32Array(N));
    for (let i = 0; i < N;) {
      if (Math.abs(K[i]) < 0.0012) {
        i++;
        continue;
      }
      let j = i,
        sum = 0;
      while (j < N && Math.abs(K[j]) >= 0.0012 && Math.sign(K[j]) === Math.sign(K[i])) sum += Math.abs(K[j++]) * DS;
      A.fill(sum, i, j);
      i = j;
    }
  }
  turn(s) {
    return this.A[Math.max(0, Math.min(this.N - 1, Math.round(s / DS)))];
  }
  at(s, o = {}) {
    const f = Math.max(0, Math.min(this.N - 2.001, s / DS)),
      i = f | 0,
      t = f - i;
    o.x = lerp(this.X[i], this.X[i + 1], t);
    o.y = lerp(this.Y[i], this.Y[i + 1], t);
    o.z = lerp(this.Z[i], this.Z[i + 1], t);
    o.h = lerp(this.H[i], this.H[i + 1], t);
    o.k = lerp(this.K[i], this.K[i + 1], t);
    o.g = (this.Y[i + 1] - this.Y[i]) / DS;
    return o;
  }
  pos(s, lat, h = 0, v = new THREE.Vector3()) {
    const a = this.at(s, this._t || (this._t = {}));
    return v.set(a.x + Math.cos(a.h) * lat, a.y + h, a.z + Math.sin(a.h) * lat);
  }
  /** The fork at s, or null. */
  fork(s) {
    return (this.lay && this.lay.forks.length && s >= 0 && forkAt(this.lay, s % this.lay.len)) || null;
  }
  /** How far the half of the road on this side has moved from the middle: x, y and their slopes. */
  half(s, side, o = {}) {
    const f = side && this.fork(s);
    return f ? halfOf(f, s % this.lay.len, side, o) : Object.assign(o, { x: 0, dx: 0, ddx: 0, y: 0, dy: 0 });
  }
  /** The same for a car at `lat`. Until the dividing wall starts it can still be on its way from one half to the other. */
  shift(s, lat, o = this._o || (this._o = {})) {
    const f = this.fork(s);
    if (!f) return this.half(0, 0, o);
    const m = s % this.lay.len;
    if (m >= f.nose && m <= f.tail) return halfOf(f, m, lat < 0 ? -1 : 1, o);
    const a = halfOf(f, m, -1, this._a || (this._a = {})),
      b = halfOf(f, m, 1, this._b || (this._b = {})),
      t = Math.min(1, Math.max(0, lat / this.theme.lw + 0.5));
    for (const k of ['x', 'dx', 'ddx', 'y', 'dy']) o[k] = lerp(a[k], b[k], t);
    return o;
  }
  /** Curvature of the line a car at `lat` follows. */
  bend(s, lat) {
    const k = this.at(s, this._t || (this._t = {})).k;
    if (!this.lay) return k;
    const f = this.shift(s, lat);
    return k / Math.max(0.3, 1 - k * (lat + f.x)) + f.ddx;
  }
  /** Metres driven at `lat` for every metre of the centre line: less on the inside of a bend, more on the outside. */
  along(s, lat) {
    if (!this.lay) return 1;
    const k = this.at(s, this._t || (this._t = {})).k,
      f = this.shift(s, lat);
    return Math.hypot(Math.max(0.3, 1 - k * (lat + f.x)), f.dx);
  }
  /** Is there a wall between the two halves of the road here, or so soon that crossing over would hit it? */
  walled(s, ahead = 0) {
    const f = this.fork(s) || (ahead && this.fork(s + ahead)),
      m = f && s % this.lay.len;
    return !!f && m > f.nose - ahead && m < f.tail + 6;
  }
  /** Scenery between s0 and s1: [{ zone, a, b, from, to }], cut where it changes. */
  zones(s0, s1) {
    const L = this.lay.len,
      out = [];
    for (let l = Math.floor(s0 / L); l * L < s1; l++)
      for (const z of this.lay.zones) {
        const from = l * L + z.a,
          to = l * L + z.b;
        if (to > s0 && from < s1) out.push({ zone: z.zone, a: Math.max(s0, from), b: Math.min(s1, to), from, to });
      }
    return out;
  }
}
