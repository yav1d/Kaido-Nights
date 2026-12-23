import { clamp, lerp, rng } from './util.js';
/* What an engine sounds like, worked out from how it is built. Every cylinder that fires sends a pulse down its header into
   the pipe of its bank; the order they fire in, how even the headers are and how long the pipes are make a cross-plane V8
   burble, a boxer throb and a V12 sing. synth.js runs the engine; there are no recordings in the game.                  */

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
  onibi: 'CD',
  taka: 'GD',
  washi: 'GD',
  yamikage: 'cD',
  cormorant: 'Gc',
  osprey: 'C',
  gams: 'cd',
  sleipnir: 'Cd',
  natter: 'cd',
  colubro: 'cd',
  serval: 'Gc',
  gannet: 'cD',
  rapido: 'c',
  kurogane: 'gD',
  arashi: 'gD',
  kasumi: 'g',
  omaggio: 'cd',
  petrel: 'Gc',
  ponente: 'Cd',
  tempesta: 'C',
  garbino: 'gd',
  hachiman: 'c',
  lirica: 'g',
  grifone: 'CD',
  grouse: 'G',
  kittiwake: 'c',
  gyr: 'c',
  dohle: 'cd',
  kitsunebi: 'C',
  centuria: 'C',
  reiher: 'G',
  mamba: 'G',
  brezza: 'cd',
  nonno: 'c',
  dofu: 'c',
  forelle: 'g',
  tramontane: 'd',
  kondor: 'CD',
  albatros: 'CD',
  akaoni: 'cd',
  shirasagi: 'c',
  uhu: 'C',
  libeccio: 'C',
  cavallona: 'c',
  polvere: 'C',
  kuroi: 'c',
  maestral: 'cd',
  agedashi: 'c',
  possum: 'G',
  raikou: 'GD',
  namiuchi: 'G',
  sperber: 'C',
  murmel: 'g',
  habicht: 'c',
  kurama: 'cD',
  fafnir: 'Cd',
  tramonto: 'C',
  brucia: 'c',
  grackle: 'D',
  jebi: 'gd',
  horangi: 'gD',
  komadori: 'g',
  benikaze: 'GD',
  delfino: 'cD',
  cuneo: 'c',
  bussard: 'C',
  tritone: 'cD',
  taipan: 'G',
  marder: 'gD',
  milan: 'C',
  pixie: 'gD',
  manatee: 'G',
  merganser: 'GD',
  melanzana: 'C',
  zanzara: 'c',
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
const CHORDS = [
  [1, 1.5, 2, 3],
  [1, 4 / 3, 2, 8 / 3],
  [1, 1.5, 9 / 4, 3],
  [1, 1.25, 1.5, 2.5],
];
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
    fire: FIRE[kind] || [],
    // how much of the hum is left under the edge of the pulses, and how hard that edge is
    under: 0.3 + 0.05 * k.low,
    edge: 0.7 + 0.1 * Math.max(0, k.high),
    flutter: ['i4', 'boxer', 'i3', 'i5', 'i6', 'rotary'].includes(kind) && turbo,
    teeth: 9 + Math.floor(R() * 5) + (kind === 'ev' ? -4 : 0),
    chord: CHORDS[Math.floor(R() * CHORDS.length)],
    top: 330 * (0.85 + R() * 0.3), // Hz of the lowest note of an electric car at its red line
  };
}
/** What a pulse meets after the tailpipe: the ring of the pipework, the road, and whatever stands beside it. Two channels
    of an impulse response. */
export function spaceOf(v, sr, secs = 0.45) {
  const R = rng(v.seed + 71),
    N = Math.round(secs * sr),
    ring = new Float32Array(N),
    out = [new Float32Array(N), new Float32Array(N)];
  if (v.kind !== 'ev')
    for (let i = 0; i < 14; i++) {
      // sheet metal and pipe: many short notes, none of them strong
      const f = 110 * (3400 / 110) ** ((i + R()) / 14),
        len = (0.003 + 0.007 * R()) * (500 / (f + 260) + 0.45),
        // how much it adds where it rings, whatever the sample rate
        a = (0.7 * (0.3 + R())) / (len * sr),
        ph = R() * 6.28;
      for (let j = 0; j < Math.min(N, len * sr * 7); j++)
        ring[j] += a * Math.exp(-j / (len * sr)) * Math.sin((6.2831853 * f * j) / sr + ph);
    }
  out.forEach((d, side) => {
    d.set(ring);
    d[0] += 1;
    // the road under the car, a barrier, the far side of the street
    for (const [ms, a] of [
      [2.1 + side * 0.5, 0.34],
      [5.3 + side * 1.9, -0.2],
      [13 + R() * 6, 0.17],
      [24 + R() * 14, 0.13],
      [47 + R() * 22, 0.09],
    ]) {
      const at = Math.round((ms / 1000) * sr);
      // each comes back a little blurred
      for (let j = 0; j < 14; j++) if (at + j < N) d[at + j] += (a * Math.exp(-j / 4)) / 4.2;
    }
    let lp = 0;
    for (let j = Math.round(0.012 * sr); j < N; j++) {
      lp += (R() * 2 - 1 - lp) * 0.33;
      d[j] += lp * 0.034 * Math.exp(-j / (0.11 * sr)) * Math.min(1, (N - j) / 800);
    }
  });
  return out;
}
