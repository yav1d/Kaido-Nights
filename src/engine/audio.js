import { clamp, rng } from './util.js';
// Fully synthesised: engine loops are built from firing pulses, then pitched by rpm.
export class Sound {
  constructor() {
    this.vol = 0.7;
  }
  start() {
    if (this.ac) {
      this.ac.resume();
      return;
    }
    try {
      const ac = (this.ac = new (window.AudioContext || window.webkitAudioContext)());
      this.out = ac.createGain();
      this.out.gain.value = this.vol;
      const cp = ac.createDynamicsCompressor();
      cp.threshold.value = -14;
      cp.ratio.value = 5;
      this.out.connect(cp);
      cp.connect(ac.destination);
      const n = (this.noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate)),
        d = n.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.wind = this.loopN('bandpass', 500, 0.5);
      this.road = this.loopN('lowpass', 160, 0.4);
      this.skid = this.loopN('bandpass', 950, 5);
      this.nos = this.loopN('highpass', 2600, 0.4);
      this.turbo = ac.createOscillator();
      this.turbo.type = 'sine';
      this.tg = ac.createGain();
      this.tg.gain.value = 0;
      this.turbo.connect(this.tg);
      this.tg.connect(this.out);
      this.turbo.start();
    } catch (e) {
      this.ac = null;
    }
  }
  loopN(type, f, q) {
    const s = this.ac.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    const b = this.ac.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    const g = this.ac.createGain();
    g.gain.value = 0;
    s.connect(b);
    b.connect(g);
    g.connect(this.out);
    s.start();
    return { g, b };
  }
  engine(cyl) {
    const ac = this.ac;
    if (!ac) return;
    this.eng?.src.forEach((s) => s.stop());
    const R = rng(cyl * 31),
      sr = ac.sampleRate,
      base = 3000,
      cyc = (sr * 120) / base,
      nc = 12,
      N = cyl ? Math.round(cyc * nc) : Math.round(sr * 0.2);
    const mk = (br) => {
      const b = ac.createBuffer(1, N, sr),
        d = b.getChannelData(0);
      if (!cyl) {
        for (const [k, a] of br
          ? [
              [120, 0.5],
              [181, 0.22],
              [240, 0.16],
              [361, 0.07],
            ]
          : [
              [20, 0.6],
              [40, 0.35],
              [60, 0.2],
              [81, 0.12],
            ])
          for (let i = 0; i < N; i++) d[i] += a * 0.5 * Math.sin((6.2831853 * k * i) / N);
        return b;
      }
      const amp = Array.from({ length: cyl }, () => 0.78 + R() * 0.44),
        off = Array.from({ length: cyl }, () => (R() - 0.5) * 0.05 * (cyl === 8 ? 2.2 : 1));
      for (let c = 0; c < nc; c++)
        for (let k = 0; k < cyl; k++) {
          const st = (c + (k + off[k]) / cyl) * cyc,
            a = amp[k] * (0.92 + R() * 0.16),
            len = (cyc / cyl) * 2.6;
          for (let i = 0; i < len; i++) {
            const t = i / sr,
              e = Math.exp(-t * (br ? 520 : 260)),
              j = (((Math.round(st) + i) % N) + N) % N;
            d[j] +=
              a *
              e *
              (Math.sin(6.283 * (br ? 410 : 150) * t) +
                0.5 * Math.sin(6.283 * (br ? 930 : 290) * t + 1) +
                (br ? (R() - 0.5) * 0.8 : 0.1));
          }
        }
      let m = 0;
      for (const x of d) m = Math.max(m, Math.abs(x));
      for (let i = 0; i < N; i++) d[i] = Math.tanh((d[i] / m) * 1.8) * 0.7;
      return b;
    };
    const g = ac.createGain(),
      lp = ac.createBiquadFilter(),
      sh = ac.createWaveShaper(),
      bs = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 0.9;
    bs.type = 'lowshelf';
    bs.frequency.value = 140;
    bs.gain.value = 6;
    const cu = new Float32Array(512);
    for (let i = 0; i < 512; i++) {
      const x = i / 255.5 - 1;
      cu[i] = Math.tanh(x * 2.2);
    }
    sh.curve = cu;
    g.gain.value = 0;
    const src = [],
      gs = [];
    for (const br of [0, 1]) {
      const s = ac.createBufferSource();
      s.buffer = mk(br);
      s.loop = true;
      const q = ac.createGain();
      q.gain.value = 0;
      s.connect(q);
      q.connect(sh);
      s.start();
      src.push(s);
      gs.push(q);
    }
    sh.connect(lp);
    lp.connect(bs);
    bs.connect(g);
    g.connect(this.out);
    this.eng = { src, gs, g, lp, base };
  }
  set(p, v, k = 0.04) {
    p.setTargetAtTime(v, this.ac.currentTime, k);
  }
  update(o) {
    if (!this.ac || !this.eng) return;
    const e = this.eng,
      k = +o.on || 0, // a share of full volume, or yes and no
      r = o.rpm / e.base,
      n = o.rpm / o.red;
    for (const s of e.src) this.set(s.playbackRate, r, 0.02);
    this.set(e.gs[0].gain, 0.75 - 0.3 * n);
    this.set(e.gs[1].gain, (0.1 + 0.6 * o.load) * (0.3 + n));
    this.set(e.lp.frequency, (350 + n * 2600 + o.load * 2600) * (o.inside ? 0.5 : 1));
    this.set(e.g.gain, k * (0.2 + 0.16 * o.load + 0.12 * n) * (o.inside ? 0.8 : 1));
    this.set(this.turbo.frequency, 3200 + o.boost * 6400);
    this.set(this.tg.gain, k * o.boost * o.load * 0.012);
    const w = clamp(o.v / 85);
    this.set(this.wind.g.gain, k * w * w * 0.22 * (o.inside ? 0.5 : 1) * (1 - 0.6 * (o.tow || 0)));
    this.set(this.wind.b.frequency, 350 + w * 900);
    this.set(this.road.g.gain, k * w * 0.3);
    this.set(this.skid.g.gain, k * o.skid * 0.2);
    this.set(this.nos.g.gain, k * o.nos * 0.09);
  }
  burst(f, q, g, len, type = 'bandpass', f2) {
    if (!this.ac) return;
    const ac = this.ac,
      t = ac.currentTime,
      s = ac.createBufferSource(),
      b = ac.createBiquadFilter(),
      a = ac.createGain();
    s.buffer = this.noise;
    s.loop = true;
    b.type = type;
    b.Q.value = q;
    b.frequency.setValueAtTime(f, t);
    if (f2) b.frequency.exponentialRampToValueAtTime(f2, t + len);
    a.gain.setValueAtTime(g, t);
    a.gain.exponentialRampToValueAtTime(0.001, t + len);
    s.connect(b);
    b.connect(a);
    a.connect(this.out);
    s.start(t, Math.random());
    s.stop(t + len);
  }
  tone(f, len, g = 0.12, type = 'sine') {
    if (!this.ac) return;
    const ac = this.ac,
      t = ac.currentTime,
      o = ac.createOscillator(),
      a = ac.createGain();
    o.type = type;
    o.frequency.value = f;
    a.gain.setValueAtTime(g, t);
    a.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(a);
    a.connect(this.out);
    o.start();
    o.stop(t + len);
  }
  // two quick presses of a dual-tone horn
  horn(k = 1, n = 2) {
    if (!this.ac) return;
    const ac = this.ac,
      t0 = ac.currentTime,
      lp = ac.createBiquadFilter(),
      a = ac.createGain();
    lp.type = 'lowpass';
    lp.frequency.value = 2600 * k;
    a.gain.value = 0;
    lp.connect(a);
    a.connect(this.out);
    const len = n === 2 ? 0.16 : 0.5;
    for (let i = 0; i < n; i++) {
      const t = t0 + i * 0.27;
      a.gain.setValueAtTime(0, t);
      a.gain.linearRampToValueAtTime(0.16 * k, t + 0.012);
      a.gain.setValueAtTime(0.16 * k, t + len);
      a.gain.linearRampToValueAtTime(0, t + len + 0.04);
    }
    for (const f of [418, 524]) {
      const o = ac.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f * (k < 1 ? 0.8 : 1);
      o.connect(lp);
      o.start(t0);
      o.stop(t0 + n * 0.3 + 0.4);
    }
  }
  blowoff() {
    this.burst(3600, 1.4, 0.16, 0.34, 'bandpass', 900);
  }
  shift() {
    this.burst(180, 1, 0.3, 0.09, 'lowpass');
  }
  crash(k) {
    this.burst(320, 0.6, 0.9 * k, 0.5, 'lowpass', 70);
    this.burst(2400, 0.8, 0.5 * k, 0.35, 'bandpass', 700);
    this.tone(62, 0.3, 0.5 * k);
  }
  pass() {
    this.burst(700, 0.9, 0.28, 0.45, 'bandpass', 240);
  }
  volume(v) {
    this.vol = v;
    if (this.ac) this.set(this.out.gain, v);
  }
}
