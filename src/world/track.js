import { lerp } from '../engine/util.js';
import * as THREE from 'three';
const DS = 2;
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
      e = theme.hills;
    for (let i = 0; i < N; i++) {
      const s = i * DS;
      let h = 0,
        k = 0,
        y = 0;
      const f = Math.min(1, Math.max(0, (s - 250) / 500));
      for (const [a, l, p] of c) {
        h += a * Math.sin(s / l + p);
        k += (a / l) * Math.cos(s / l + p);
      }
      for (const [a, l, p] of e) y += a * Math.sin(s / l + p);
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
}
