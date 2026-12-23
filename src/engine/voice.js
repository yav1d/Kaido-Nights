import { clamp, lerp, rng } from './util.js';
/* What an engine sounds like, worked out from how it is built. Every cylinder that fires sends a pulse down its header into
   the pipe of its bank; the order they fire in, how even the headers are and how long the pipes are make a cross-plane V8
   burble, a boxer throb and a V12 sing. All of it is calculated: there are no recordings in the game.                  */

/** Firing orders: [which bank, how late the header lets the pulse out in ms, how loud] per cylinder, evenly spaced. */
const even = (n, banks = 1) => Array.from({ length: n }, (_, i) => [i % banks, 0, 1]);
const FIRE = {
  i3: even(3),
  i4: even(4),
  i5: even(5),
  i6: even(6),
  // unequal headers: every other pair arrives late and soft
  boxer: [0, 0, 1, 1].map((late) => [0, late * 3.1, late ? 0.62 : 1]),
  v6: even(6, 2).map(([b], i) => [b, i % 3 === 2 ? 0.7 : 0, 1]),
  f6: even(6, 2),
  // left right right left right left left right
  cross: [0, 1, 1, 0, 1, 0, 0, 1].map((b, i) => [b, [0, 0.9, 0, 1.6, 0.5, 0, 1.2, 0][i], [1, 0.8, 1, 0.9, 0.85, 1, 0.75, 1][i]]),
  flat: even(8, 2),
  v10: even(10, 2),
  // a truck ten on shared crank pins: the pulses come in uneven pairs
  odd: even(10, 2).map(([b], i) => [b, i % 2 ? 1.5 : 0, i % 2 ? 0.8 : 1]),
  v12: even(12, 2),
  v16: even(16, 2),
  rotary: even(4, 2).map(([b], i) => [b, 0, i % 2 ? 0.8 : 1]),
  rotary3: even(6, 2),
};
/* pipe: metres to the tip. low, high: body and edge in dB. cut: where the silencer closes, in Hz, off and on the gas.
   rough: how much one firing differs from the next. drive: how hard it is pushed. pop: how much it crackles off the gas */
const KIND = {
  i3: { pipe: 1.5, low: 3, high: 0, cut: [1100, 3600], rough: 0.16, drive: 1.7, pop: 0.7 },
  i4: { pipe: 1.45, low: 2, high: 1, cut: [1200, 4200], rough: 0.12, drive: 1.8, pop: 0.6 },
  i5: { pipe: 1.6, low: 3, high: 2, cut: [1200, 4300], rough: 0.14, drive: 1.9, pop: 0.9 },
  i6: { pipe: 1.75, low: 2, high: 2, cut: [1200, 4600], rough: 0.07, drive: 1.6, pop: 0.6 },
  boxer: { pipe: 1.95, low: 5, high: -1, cut: [900, 3200], rough: 0.13, drive: 1.9, pop: 0.7 },
  v6: { pipe: 1.5, low: 2, high: 1, cut: [1100, 4000], rough: 0.12, drive: 1.8, pop: 0.6 },
  f6: { pipe: 1.15, low: 1, high: 4, cut: [1500, 5400], rough: 0.08, drive: 1.7, pop: 0.6 },
  cross: { pipe: 2.3, low: 6, high: -2, cut: [800, 3000], rough: 0.17, drive: 2.1, pop: 0.8 },
  flat: { pipe: 1.25, low: 1, high: 4, cut: [1400, 5200], rough: 0.09, drive: 2, pop: 0.8 },
  v10: { pipe: 1.1, low: 0, high: 5, cut: [1500, 6000], rough: 0.07, drive: 1.8, pop: 0.8 },
  odd: { pipe: 2.1, low: 5, high: -1, cut: [850, 3000], rough: 0.16, drive: 2, pop: 0.6 },
  v12: { pipe: 1.0, low: 0, high: 5, cut: [1500, 6200], rough: 0.05, drive: 1.6, pop: 0.7 },
  v16: { pipe: 1.2, low: 2, high: 3, cut: [1300, 5200], rough: 0.05, drive: 1.6, pop: 0.4 },
  rotary: { pipe: 1.35, low: 1, high: 4, cut: [1700, 5200], rough: 0.24, drive: 2.6, pop: 1 },
  rotary3: { pipe: 1.0, low: 0, high: 6, cut: [1800, 6500], rough: 0.16, drive: 2.6, pop: 1 },
  ev: { pipe: 0, low: 0, high: 0, cut: [2500, 5200], rough: 0, drive: 1, pop: 0 },
};
/* What else a car is known for, laid over the engine without changing it. g: it gurgles when the gas is shut. c: it cracks, hard and quick, off the gas and between
   gears. d: an open downpipe that roars with the turbo, and a blow-off valve to match. A capital is a lot of it.      */
const HABITS = {
  // V8s, big tens and boxers
  bison: 'G',
  solene: 'g',
  kodiak: 'G',
  mastiff: 'G',
  rattler: 'G',
  marlin: 'G',
  sterling: 'Gc',
  warhawk: 'GC',
  liberty: 'G',
  hagane: 'G',
  eisen: 'Gd',
  varan: 'gd',
  vesta: 'g',
  bastion: 'G',
  basalt: 'g',
  gepard: 'g',
  bergwolf: 'Gc',
  luchs: 'g',
  sidewinder: 'G',
  moccasin: 'G',
  raiden: 'GD',
  mozu: 'GD',
  tsubasa: 'g',
  tabi: 'g',
  haneul: 'g',
  scarlatto: 'g',
  // tuned turbos
  raijin: 'cD',
  hayate: 'cD',
  akuma: 'gD',
  homura: 'gD',
  tsurugi: 'gD',
  dachs: 'cd',
  falke: 'cd',
  zenshi: 'gd',
  thornbury: 'gd',
  kitsune: 'CD',
  suzaku: 'CD',
  isuka: 'GD',
  tancho: 'D',
  oni: 'cd',
  fjord: 'Cd',
  takumi: 'cd',
  terrier: 'cd',
  taeyang: 'Cg',
  yamaneko: 'Cd',
  karwendel: 'CD',
  kogarashi: 'CD',
  tombo: 'cD',
  masu: 'cd',
  // high-revving engines and racing cars
  kazan: 'c',
  koma: 'c',
  akatsuki: 'c',
  kestrel: 'c',
  soprano: 'c',
  kolibri: 'c',
  wiesel: 'C',
  saetta: 'C',
  skoll: 'Cd',
  fujin: 'C',
  bufera: 'gc',
  sonata: 'c',
  burrasca: 'C',
  obsidian: 'C',
  folgore: 'C',
  aurelio: 'c',
  fulmine: 'c',
  corsaro: 'c',
  cometa: 'cd',
  ardente: 'CD',
  ostro: 'Cd',
  hati: 'Cd',
  chinook: 'GD',
  fenrir: 'Gd',
  vortex: 'cd',
  halberd: 'c',
  nightjar: 'gd',
  kagero: 'cd',
  vulcano: 'cd',
  autan: 'd',
};
/** How much of a habit a car has, 0 to 1. */
const habit = (c, k) => {
  const h = HABITS[c.id] || '';
  return h.includes(k.toUpperCase()) ? 1 : h.includes(k) ? 0.55 : 0;
};
/** The whine of straight-cut gears and hybrid motors, by the class a car is built in. */
export const WHINE = { X: 1, S: 0.55 };
const FEW = { 3: 'i3', 5: 'i5', 10: 'v10', 12: 'v12', 16: 'v16' };
/** Which of those engines a car has, read from its data and the line that describes it. */
export function layout(c) {
  const e = c.eng,
    t = (c.tag || '').toLowerCase(),
    race = ['super', 'hyper', 'legend'].includes(c.cat);
  if (e.ev || !e.cyl) return 'ev';
  if (/triple-rotor/.test(t)) return 'rotary3';
  if (/rotary/.test(t)) return 'rotary';
  if (e.cyl === 4) return /flat-four|boxer/.test(t) ? 'boxer' : 'i4';
  if (e.cyl === 6) return /flat-six/.test(t) ? 'f6' : /v6/.test(t) ? 'v6' : 'i6';
  if (e.cyl === 8) return race && e.red >= 7200 && !/supercharged/.test(t) ? 'flat' : 'cross';
  return e.cyl === 10 && e.red < 7000 ? 'odd' : FEW[e.cyl] || 'i4';
}
const hash = (s) => [...s].reduce((a, q) => (Math.imul(a, 31) + q.charCodeAt(0)) | 0, 7);
/** The voice of one car. Two cars with the same engine still differ in their pipes. */
export function voiceOf(c, cls = '') {
  const kind = layout(c),
    k = KIND[kind],
    e = c.eng,
    R = rng(hash(c.id || kind)),
    t = (c.tag || '').toLowerCase(),
    blown = /supercharged/.test(t),
    turbo = !blown && !!e.turbo && kind !== 'ev',
    // one that had its turbo fitted later is heard to have one
    down = turbo ? habit(c, 'd') || 0.25 : 0,
    loud = { hyper: 1.18, super: 1.12, muscle: 1.12, legend: 1.06, suv: 0.84, sedan: 0.92, wagon: 0.84 }[c.cat] || 1;
  return {
    id: c.id,
    kind,
    red: e.red,
    idle: e.idle || 0,
    pipe: k.pipe * (0.88 + R() * 0.26),
    low: k.low + (R() - 0.5) * 3,
    high: k.high + (R() - 0.5) * 3 - (turbo ? 2 : 0),
    body: 230 + R() * 190,
    // a turbine in the pipe takes the edge off
    cut: k.cut.map((f) => f * loud * (turbo ? 0.85 : 1) * (0.92 + R() * 0.16)),
    rough: k.rough,
    drive: k.drive * loud,
    pop: k.pop,
    gurgle: kind === 'ev' ? 0 : habit(c, 'g'),
    crack: kind === 'ev' ? 0 : habit(c, 'c'),
    down,
    whine: WHINE[cls] || 0,
    turbo,
    blown,
    seed: hash(c.id || kind),
  };
}

/** A two-pole filter as [b0, b1, b2, a1, a2]. */
function biquad(type, f, q, db, sr) {
  const w = (2 * Math.PI * Math.min(f, sr * 0.45)) / sr,
    cs = Math.cos(w),
    al = Math.sin(w) / (2 * q),
    A = 10 ** (db / 40);
  let b, a;
  if (type === 'low')
    [b, a] = [
      [(1 - cs) / 2, 1 - cs, (1 - cs) / 2],
      [1 + al, -2 * cs, 1 - al],
    ];
  else if (type === 'high')
    [b, a] = [
      [(1 + cs) / 2, -1 - cs, (1 + cs) / 2],
      [1 + al, -2 * cs, 1 - al],
    ];
  else
    [b, a] = [
      [1 + al * A, -2 * cs, 1 - al * A],
      [1 + al / A, -2 * cs, 1 - al / A],
    ];
  return [b[0] / a[0], b[1] / a[0], b[2] / a[0], a[1] / a[0], a[2] / a[0]];
}
/** Filters a loop as if it had been running for ever, so its ends still meet. */
function filterLoop(d, [b0, b1, b2, a1, a2]) {
  const n = d.length;
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  const go = (from, write) => {
    for (let i = from; i < n; i++) {
      const x = d[i],
        y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1;
      x1 = x;
      y2 = y1;
      y1 = y;
      if (write) d[i] = y;
    }
  };
  // a run-up over the end of the loop, then the loop itself
  go(Math.max(0, n - 9000), false);
  go(0, true);
}
const level = (d, to) => {
  let s = 0;
  for (const x of d) s += x * x;
  const k = to / Math.max(1e-9, Math.sqrt(s / d.length));
  for (let i = 0; i < d.length; i++) d[i] *= k;
};
export const RMS = 0.2;
/** Samples a second in the loops: nothing in them reaches higher, and it keeps a phone quick. */
export const RATE = 32000;
/** One loop of the engine at a steady speed. Returns { data, rpm }: the speed is exact, so loops can be kept in step. */
export function loopOf(v, rpm, gas, sr = RATE, secs = 0.75) {
  if (v.kind === 'ev') return motor(v, rpm, gas, sr, secs);
  const fire = FIRE[v.kind],
    cyc = 120 / rpm, // seconds for a full cycle, two turns
    M = Math.max(6, Math.round(secs / cyc)),
    N = Math.round(M * cyc * sr),
    per = N / M,
    R = rng(v.seed ^ Math.round(rpm)),
    n = clamp(rpm / v.red),
    banks = [new Float32Array(N), new Float32Array(N)],
    // the burst of gas is shorter the faster it turns
    tau = (0.00022 + cyc * 0.0075) * (gas ? 1 : 1.35) * sr,
    len = Math.ceil(tau * 9),
    rough = v.rough * lerp(1.5, 0.55, n) * (gas ? 1 : 1.3),
    grain = (gas ? 0.42 : 0.22) * (0.6 + n * 0.6),
    own = fire.map(() => 1 + (R() - 0.5) * (0.12 + v.rough * 1.6));
  for (let m = 0; m < M; m++)
    fire.forEach(([bank, late, loud], i) => {
      const a = loud * own[i] * (1 + (R() - 0.5) * 2 * rough),
        at = (m + i / fire.length + ((R() - 0.5) * rough * 0.12) / fire.length) * per + late * 0.001 * sr,
        j0 = Math.ceil(at),
        d = banks[bank];
      for (let j = 0; j < len; j++) {
        const x = (j + j0 - at) / tau,
          // a sharp push, and the suction behind it
          p = x * Math.exp(1 - x) - 0.36 * (x / 3) * Math.exp(1 - x / 3);
        d[(((j0 + j) % N) + N) % N] += a * (p + (R() - 0.5) * grain * Math.exp(-x * 0.6));
      }
    });
  // each bank has its own pipe, and the wave runs up and down it, a little duller every time
  const out = new Float32Array(N);
  banks.forEach((d, b) => {
    if (b && !fire.some((f) => f[0] === 1)) return;
    const D = Math.max(8, Math.round(((2 * v.pipe * (b ? 1.09 : 1)) / 480) * sr)), // hot gas carries sound faster
      y = new Float32Array(D),
      back = gas ? 0.5 : 0.62;
    let lp = 0,
      q = 0;
    const turns = Math.ceil((D * 9) / N) + 1;
    for (let t = 0; t < turns; t++)
      for (let i = 0; i < N; i++) {
        lp += (y[q] - lp) * 0.42;
        const o = d[i] - back * lp;
        y[q] = o;
        q = (q + 1) % D;
        if (t === turns - 1) out[i] += o * (b ? 0.86 : 1);
      }
  });
  // an open pipe throws the edge of the pulse much further than the hum below it
  const edge = out.slice();
  filterLoop(edge, biquad('high', 520, 0.5, 0, sr));
  level(edge, 0.24);
  level(out, 0.24 * lerp(0.45, 0.25, n) * 10 ** (v.low / 20));
  for (let i = 0; i < N; i++) out[i] += edge[i];
  filterLoop(out, biquad('high', 45, 0.7, 0, sr));
  for (let i = 0; i < N; i++) out[i] = Math.tanh(out[i] * v.drive * (gas ? 1.5 : 0.9));
  filterLoop(out, biquad('peak', v.body, 1.1, 3, sr));
  filterLoop(out, biquad('peak', v.body * 3.1, 1.3, gas ? 4 : 1, sr));
  filterLoop(out, biquad('peak', 2300, 0.8, v.high, sr));
  const cut = v.cut[gas ? 1 : 0] * lerp(0.95, 1.25, n);
  filterLoop(out, biquad('low', cut, 0.75, 0, sr));
  filterLoop(out, biquad('low', cut * 1.9, 0.6, 0, sr));
  level(out, RMS);
  return { data: out, rpm: (M * 120 * sr) / N };
}
/** An electric motor: a deep chord that climbs with speed. As one note climbs out of reach another comes in below it, so it
    stays full from a standstill to the top; the gears and the inverter sing quietly above. */
const CHORDS = [
  [1, 1.5, 2, 3],
  [1, 4 / 3, 2, 8 / 3],
  [1, 1.5, 9 / 4, 3],
  [1, 1.25, 1.5, 2.5],
];
const TOP = 330; // Hz of the lowest note at the red line
function motor(v, rpm, gas, sr, secs) {
  const R = rng(v.seed),
    top = TOP * (0.85 + R() * 0.3),
    chord = CHORDS[Math.floor(R() * CHORDS.length)],
    n = clamp(rpm / v.red),
    f = top * (rpm / v.red),
    // 24 turns of the lowest note bring every note of the chord back to its start, an octave down included
    M = 24 * Math.max(1, Math.round((secs * 1.3 * f) / 24)),
    N = Math.round((M * sr) / f),
    d = new Float32Array(N),
    mid = 130 + 170 * n;
  const add = (ratio, a) => {
    const ph = R() * 6.28;
    // two voices a hair apart, or it sounds like a telephone
    for (const w of [0, 1]) {
      const k = (6.2831853 * (Math.round(ratio * M) + w)) / N;
      for (let i = 0; i < N; i++) d[i] += a * (w ? 0.5 : 1) * Math.sin(k * i + ph * (w + 1));
    }
  };
  for (const oct of [0.5, 1, 2, 4, 8])
    for (const c of chord) {
      const q = c * oct * f;
      if (q > 45 && q < 2400)
        add(c * oct, Math.exp(-((Math.log2(q / mid) / (q > mid ? 1.35 : 0.9)) ** 2)) + (gas ? 0.05 : 0.015));
    }
  const whine = 9 + Math.floor(R() * 5);
  add(whine, (gas ? 0.09 : 0.05) * n);
  add(whine + 0.5, 0.04 * n);
  level(d, 0.3);
  for (let i = 0; i < N; i++) d[i] = Math.tanh(d[i] * (gas ? 2.2 : 1));
  filterLoop(d, biquad('low', gas ? 3400 : 1500, 0.6, 0, sr));
  level(d, RMS);
  return { data: d, rpm: ((M * sr) / N / top) * v.red };
}
/** The engine speeds the loops are made at. Between two of them they are blended, so none is stretched far. */
export function anchors(v, n = 4) {
  const lo = v.kind === 'ev' ? v.red * 0.12 : Math.max(700, v.idle),
    hi = v.red * 0.96;
  return Array.from({ length: n }, (_, i) => lo * (hi / lo) ** (i / (n - 1)));
}
/** How loud each of those loops is at this speed: two neighbours at most, and always the same power together. */
export function blend(at, rpm) {
  const w = at.map(() => 0);
  let i = 0;
  while (i < at.length - 2 && rpm > at[i + 1]) i++;
  const t = clamp(Math.log(Math.max(rpm, 1) / at[i]) / Math.log(at[i + 1] / at[i]));
  w[i] = Math.cos((t * Math.PI) / 2);
  w[i + 1] = Math.sin((t * Math.PI) / 2);
  return w;
}
/** A car off the gas with fuel still in its pipe: seconds of low, uneven bubbling, as a loop. */
export function gurgleOf(v, sr = RATE, secs = 2.6) {
  const N = Math.round(secs * sr),
    d = new Float32Array(N),
    R = rng(v.seed + 4111);
  for (let t = 0; t < secs - 0.02;) {
    // it comes in handfuls: a run of quick ones, then a breath
    const many = 2 + Math.floor(R() * 6);
    for (let i = 0; i < many; i++, t += 0.022 + R() * 0.045) {
      const a = 0.35 + R() * 0.65,
        f = v.body * (0.42 + R() * 0.4),
        snap = R() < 0.3 ? 0.9 : 0.3,
        from = Math.floor(t * sr),
        len = Math.floor(0.07 * sr);
      let lp = 0;
      for (let j = 0; j < len; j++) {
        const q = j / sr;
        lp += ((R() * 2 - 1) * Math.exp(-q * 150) - lp) * 0.45;
        d[(from + j) % N] += a * (Math.sin(6.283 * f * q) * Math.exp(-q * 62) + snap * 1.6 * lp);
      }
    }
    t += 0.03 + R() * 0.13;
  }
  filterLoop(d, biquad('peak', v.body * 1.9, 1, 5, sr));
  filterLoop(d, biquad('high', 70, 0.7, 0, sr));
  level(d, RMS * 0.9);
  for (let i = 0; i < N; i++) d[i] = Math.tanh(d[i] * 1.6);
  level(d, RMS);
  return d;
}
/** One hard crack, like a whip: all edge, over at once, and slapped back by the road. */
export function crackOf(v, i, sr = RATE) {
  const N = Math.round(sr * 0.16),
    d = new Float32Array(N),
    R = rng(v.seed + 1543 * (i + 1)),
    f = 620 + R() * 520;
  for (const [at, a] of [
    [0, 1],
    [0.017 + R() * 0.01, 0.4],
    [0.041 + R() * 0.02, 0.22],
  ])
    for (let j = Math.floor(at * sr); j < N; j++) {
      const t = j / sr - at;
      d[j] +=
        a *
        ((R() * 2 - 1) * 1.3 * Math.exp(-t * 210) +
          Math.sin(6.283 * f * t) * Math.exp(-t * 130) +
          0.8 * Math.sin(6.283 * v.body * 0.7 * t) * Math.exp(-t * 60));
    }
  for (let j = 0; j < N; j++) d[j] = Math.tanh(d[j] * 2.4) * Math.min(1, (N - j) / 600);
  return d;
}
/** One soft pop from the pipe, for the gas that burns after the throttle shuts. */
export function popOf(v, i, sr = RATE) {
  const N = Math.round(sr * 0.13),
    d = new Float32Array(N),
    R = rng(v.seed + 977 * (i + 1)),
    f = v.body * (0.55 + R() * 0.5);
  let lp = 0;
  for (let j = 0; j < N; j++) {
    const t = j / sr;
    lp += ((R() * 2 - 1) * Math.exp(-t * 75) - lp) * 0.5;
    d[j] = Math.tanh(3 * (lp + 0.7 * Math.sin(6.283 * f * t * (1 - t * 1.5)) * Math.exp(-t * 42))) * Math.min(1, (N - j) / 400);
  }
  return d;
}
