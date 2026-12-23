import { clamp } from './util.js';
import { RATE, anchors, blend, loopOf, popOf, voiceOf } from './voice.js';

/** The loops of one car, made one at a time so that no frame has to wait for them all. */
const KEEP = 8;
class Loops {
  constructor() {
    this.made = new Map();
  }
  /** Calls back with the loops of this voice, at once if it has them. `few` is for a car heard from outside. */
  get(ac, v, few, done) {
    const key = v.kind + v.id + few,
      had = this.made.get(key);
    if (had) {
      this.made.delete(key);
      this.made.set(key, had);
      if (had.ready) done(had);
      else had.wait.push(done);
      return;
    }
    const on = anchors(v, few ? 3 : 4),
      jobs = on.map((rpm) => [1, rpm]).concat(few ? [] : anchors(v, 3).map((rpm) => [0, rpm])),
      set = { v, on: [], off: [], pops: [], ready: false, wait: [done] };
    this.made.set(key, set);
    if (this.made.size > KEEP) this.made.delete(this.made.keys().next().value);
    const buf = (d) => {
      const b = ac.createBuffer(1, d.length, RATE);
      b.getChannelData(0).set(d);
      return b;
    };
    const next = () => {
      const j = jobs.shift();
      if (j) {
        const l = loopOf(v, j[1], j[0]);
        (j[0] ? set.on : set.off).push({ b: buf(l.data), rpm: l.rpm });
        setTimeout(next);
        return;
      }
      if (!few && v.pop) for (let i = 0; i < 3; i++) set.pops.push(buf(popOf(v, i)));
      set.ready = true;
      for (const f of set.wait.splice(0)) f(set);
    };
    setTimeout(next);
  }
}
/** The loops of one car, playing in step: which are heard follows the engine speed and the throttle. */
class Player {
  constructor(ac, set, out) {
    this.set = set;
    this.v = set.v;
    this.g = ac.createGain();
    this.g.gain.value = 0;
    this.lp = ac.createBiquadFilter();
    this.lp.type = 'lowpass';
    this.lp.Q.value = 0.6;
    this.lp.frequency.value = 9000;
    this.lp.connect(this.g);
    this.g.connect(out);
    const t = ac.currentTime + 0.02,
      play = (l) => {
        const s = ac.createBufferSource(),
          g = ac.createGain();
        s.buffer = l.b;
        s.loop = true;
        g.gain.value = 0;
        s.connect(g);
        g.connect(this.lp);
        s.start(t);
        return { s, g, rpm: l.rpm };
      };
    this.on = set.on.map(play);
    this.off = set.off.map(play);
  }
  tune(to, rpm, gas) {
    for (const [list, k] of [
      [this.on, this.off.length ? Math.sin((gas * Math.PI) / 2) : 0.45 + 0.55 * gas],
      [this.off, 0.75 * Math.cos((gas * Math.PI) / 2)],
    ]) {
      if (!list.length) continue;
      const w = blend(
        list.map((l) => l.rpm),
        rpm,
      );
      list.forEach((l, i) => {
        to(l.s.playbackRate, Math.max(0.05, rpm / l.rpm), 0.018);
        to(l.g.gain, w[i] * k, 0.03);
      });
    }
  }
  stop(ac) {
    this.g.gain.setTargetAtTime(0, ac.currentTime, 0.04);
    for (const l of [...this.on, ...this.off]) l.s.stop(ac.currentTime + 0.3);
    setTimeout(() => this.g.disconnect(), 500);
  }
}
// Fully synthesised: see voice.js for how an engine gets its voice.
export class Sound {
  constructor() {
    this.vol = 0.7;
    this.loops = new Loops();
    this.was = 0;
    this.popped = 0;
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
      this.skid = this.loopN('bandpass', 950, 6);
      this.skid2 = this.loopN('bandpass', 1500, 9);
      this.air = this.loopN('bandpass', 2600, 1.2); // what a turbo or an open intake breathes
      this.nos = this.loopN('highpass', 2600, 0.4);
      this.turbo = ac.createOscillator();
      this.turbo.type = 'sine';
      this.tg = ac.createGain();
      this.tg.gain.value = 0;
      this.turbo.connect(this.tg);
      this.tg.connect(this.out);
      this.turbo.start();
      // the rotors of a supercharger
      this.whine = ac.createOscillator();
      this.whine.type = 'triangle';
      this.wg = ac.createGain();
      this.wg.gain.value = 0;
      this.whine.connect(this.wg);
      this.wg.connect(this.out);
      this.whine.start();
      this.pan = ac.createStereoPanner ? ac.createStereoPanner() : ac.createGain();
      this.pan.connect(this.out);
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
  /** Gives the player's car its voice. `ready` is called when it can be heard, or at once where there is no sound. */
  engine(spec, ready = () => {}) {
    const ac = this.ac;
    if (!ac || !spec.eng) return ready();
    const v = voiceOf(spec);
    this.want = v.id;
    this.loops.get(ac, v, false, (set) => {
      if (this.want !== v.id) return; // another car has been picked since
      if (this.eng?.set !== set) {
        this.eng?.stop(ac);
        this.eng = new Player(ac, set, this.out);
      }
      ready();
    });
  }
  /** The rival nearest to the player: { spec, rpm, load, d metres away, pan -1 to 1, closing m/s }, or nothing. */
  near(o) {
    const ac = this.ac;
    if (!ac) return;
    if (!o) {
      this.whoId = null;
      this.other?.stop(ac);
      this.other = null;
      return;
    }
    if (this.whoId !== o.spec.id) {
      this.whoId = o.spec.id;
      this.other?.stop(ac);
      this.other = null;
      this.loops.get(ac, voiceOf(o.spec), true, (set) => {
        if (this.whoId === o.spec.id && !this.other) this.other = new Player(ac, set, this.pan);
      });
    }
    if (!this.other) return;
    const to = (p, v, k) => this.set(p, v, k);
    // coming closer it sounds higher, going away lower
    this.other.tune(to, o.rpm * (1 + clamp(o.closing, -60, 60) / 340), o.load);
    to(this.other.g.gain, (0.5 * (0.6 + 0.4 * o.load)) / (1 + (o.d / 8) ** 2), 0.08);
    to(this.other.lp.frequency, 7000 / (1 + o.d / 14), 0.08);
    if (this.pan.pan) to(this.pan.pan, clamp(o.pan, -0.85, 0.85), 0.08);
  }
  set(p, v, k = 0.04) {
    p.setTargetAtTime(v, this.ac.currentTime, k);
  }
  update(o) {
    if (!this.ac || !this.eng) return;
    const e = this.eng,
      v = e.v,
      ev = v.kind === 'ev',
      now = this.ac.currentTime,
      k = +o.on || 0, // a share of full volume, or yes and no
      n = clamp(o.rpm / o.red, 0, 1.05),
      // changing gear shuts the throttle for a moment
      load = o.cut ? 0 : o.load,
      // on the limiter the spark comes and goes
      chop = !ev && n > 0.988 && load > 0.5 && (now * 15) % 1 < 0.45 ? 0.3 : 1,
      to = (p, x, t) => this.set(p, x, t);
    this.gas = (this.gas || 0) + (load - (this.gas || 0)) * 0.35;
    e.tune(to, Math.max(o.rpm, ev ? o.red * 0.05 : 300), this.gas);
    to(e.lp.frequency, o.inside ? 1500 + 1800 * this.gas : 11000);
    const loud = ev ? (0.16 + 0.7 * n + 0.38 * this.gas) * clamp(0.3 + n * 6) : 0.42 + 0.4 * this.gas + 0.3 * n;
    to(e.g.gain, k * chop * loud * (o.cut ? 0.7 : 1) * (o.inside ? 0.85 : 1), 0.02);
    // a shut throttle at speed leaves fuel to burn in the pipe
    if (load > 0.6) this.was = now;
    else if (k && !o.cut && load < 0.15 && n > 0.5 && now - this.was < 0.25 && now - this.popped > 1.3) {
      this.popped = now;
      const many = Math.round(v.pop * (2 + Math.random() * 4));
      for (let i = 0, t = 0.06; i < many; i++, t += 0.04 + Math.random() * 0.16)
        this.crack(t, k * v.pop * (0.12 + Math.random() * 0.2));
    }
    const boost = v.turbo ? o.boost * load : 0;
    to(this.turbo.frequency, 2200 + (v.turbo ? o.boost : 0) * 5200, 0.08);
    to(this.tg.gain, k * boost * 0.011);
    to(this.air.b.frequency, v.turbo ? 1800 + o.boost * 3000 : 500 + n * 900, 0.08);
    to(this.air.g.gain, ev ? 0 : k * (v.turbo ? boost * 0.05 : load * n * 0.05));
    to(this.whine.frequency, (o.rpm / 60) * 11.3, 0.03);
    to(this.wg.gain, v.blown ? k * n * (0.012 + 0.05 * load) : 0);
    const w = clamp(o.v / 85);
    this.set(this.wind.g.gain, k * w * w * 0.22 * (o.inside ? 0.5 : 1) * (1 - 0.6 * (o.tow || 0)));
    this.set(this.wind.b.frequency, 350 + w * 900);
    this.set(this.road.g.gain, k * w * 0.3);
    // tyres howl higher the faster they slide, and never quite steadily
    const howl = 760 + o.v * 7 + 50 * Math.sin(now * 23) + 35 * Math.sin(now * 37);
    this.set(this.skid.b.frequency, howl);
    this.set(this.skid2.b.frequency, howl * 1.52);
    this.set(this.skid.g.gain, k * o.skid * 0.22);
    this.set(this.skid2.g.gain, k * o.skid * o.skid * 0.16);
    this.set(this.nos.g.gain, k * o.nos * 0.09);
  }
  /** One pop from the exhaust, `t` seconds from now. */
  crack(t, g) {
    const pops = this.eng?.set.pops;
    if (!this.ac || !pops?.length) return;
    const s = this.ac.createBufferSource(),
      a = this.ac.createGain();
    s.buffer = pops[Math.floor(Math.random() * pops.length)];
    s.playbackRate.value = 0.85 + Math.random() * 0.4;
    a.gain.value = g;
    s.connect(a);
    a.connect(this.out);
    s.start(this.ac.currentTime + t);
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
    const v = this.eng?.v;
    if (!v?.turbo) return;
    // big engines sigh; small ones on big turbos flutter
    if (!['i4', 'boxer', 'i3', 'i5', 'i6', 'rotary'].includes(v.kind)) return this.burst(3400, 1.3, 0.14, 0.34, 'bandpass', 900);
    for (let i = 0, t = 0; i < 6; i++, t += 38 + i * 9)
      setTimeout(() => this.burst(2700 - i * 260, 2, 0.15 * 0.8 ** i, 0.05, 'bandpass', 1500 - i * 120), t);
  }
  shift() {
    const v = this.eng?.v;
    if (v?.kind === 'ev') return;
    this.burst(180, 1, 0.22, 0.08, 'lowpass');
    this.burst(1900, 3, 0.05, 0.03);
    if (v && this.gas > 0.5) this.crack(0.05, 0.16 + 0.2 * v.pop);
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
