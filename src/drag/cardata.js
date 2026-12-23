import { clamp, lerp, smooth } from '../engine/util.js';
import { curveShape, torqueAt, QUARTER } from './physics.js';
import { driveOf } from './traction.js';
import { band, bandOf } from './band.js';
import { CLASSES, nextClass } from '../garage/filter.js';
/* Cars as things you own: which model, which parts, how it is geared, and what it is rated.

   CarData      { uid, model, color, parts: { engine: 0-3, induction: 0-3, ... }, gearing: { final, first }, wins, losses }
   UpgradePart  { name, about, levels: [{ name, price, ...effects }] }, with level 0 as the car left the factory        */
export const PARTS = {
  engine: {
    name: 'Engine',
    about: 'More power across the range',
    levels: [
      { name: 'Stock' },
      { name: 'Intake and exhaust', price: 1800, power: 1.07 },
      { name: 'Cams and pistons', price: 5200, power: 1.15 },
      { name: 'Race block', price: 12500, power: 1.25 },
    ],
  },
  induction: {
    name: 'Turbo and supercharger',
    about: 'The biggest gain in power',
    levels: [
      { name: 'Stock' },
      { name: 'Sport kit', price: 2600, power: 1.11 },
      { name: 'Large kit', price: 7400, power: 1.24 },
      { name: 'Race kit', price: 16000, power: 1.4 },
    ],
  },
  transmission: {
    name: 'Transmission',
    about: 'Faster shifts, less power lost',
    levels: [
      { name: 'Stock', shift: 0.3, eff: 0.86 },
      { name: 'Short shifter', price: 1500, shift: 0.23, eff: 0.875 },
      { name: 'Close clutch', price: 4300, shift: 0.17, eff: 0.89 },
      { name: 'Sequential', price: 9800, shift: 0.11, eff: 0.905 },
    ],
  },
  tires: {
    name: 'Tires',
    about: 'More grip, and a wider green zone for a perfect launch',
    levels: [
      { name: 'Stock' },
      { name: 'Sport', price: 1400, grip: 0.07, launch: 1.25 },
      { name: 'Semi-slick', price: 4000, grip: 0.15, launch: 1.5 },
      { name: 'Drag slick', price: 9000, grip: 0.24, launch: 1.8 },
    ],
  },
  weight: {
    name: 'Weight reduction',
    about: 'Quicker everywhere',
    levels: [
      { name: 'Stock', mass: 1 },
      { name: 'Stripped cabin', price: 1600, mass: 0.95 },
      { name: 'Carbon panels', price: 4800, mass: 0.9 },
      { name: 'Full strip-out', price: 10500, mass: 0.84 },
    ],
  },
  nos: {
    name: 'Nitrous',
    about: 'Not fitted as standard. One shot of extra torque per race',
    levels: [
      // no car comes with it: the first kit is what puts a bottle in the car
      { name: 'None', time: 0, mul: 1 },
      { name: 'Nitrous kit', price: 2000, time: 2.5, mul: 1.32 },
      { name: 'Twin nozzle', price: 3800, time: 2.8, mul: 1.38 },
      { name: 'Direct port', price: 8600, time: 3.2, mul: 1.45 },
    ],
  },
  // only for the cars in SLEEPERS
  works: {
    name: 'Works build',
    about: 'A new engine and chassis, for the few cars with far more in them',
    levels: [
      { name: 'Stock', mass: 1 },
      { name: 'Street build', price: 14000, power: 1.2, grip: 0.06, mass: 0.96 },
      { name: 'Race build', price: 34000, power: 1.5, grip: 0.14, mass: 0.92 },
      { name: 'Outlaw build', price: 72000, power: 2.35, grip: 0.3, mass: 0.84 },
    ],
  },
};
/* The same parts as an electric car knows them: what they do and cost is the same, only the hardware has other names. It
   has no gears to change, so there is no transmission to buy, and its shot of extra torque comes out of the battery. */
const ELECTRIC = {
  engine: { name: 'Motors', levels: ['Stock', 'Cooled windings', 'Race rotors', 'Race motors'] },
  induction: { name: 'Battery and inverter', levels: ['Stock', 'Sport inverter', 'High-output pack', 'Race pack'] },
  nos: {
    name: 'Power boost',
    about: 'Not fitted as standard. One shot of extra torque per race',
    levels: ['None', 'Boost module', 'Twin module', 'Full discharge'],
  },
  works: { about: 'New motors and a new chassis, for the few cars with far more in them' },
};
/** A part as it is called on this car: { name, about, levels }. */
export function partOf(c, k) {
  const p = PARTS[k],
    e = c.eng.ev && ELECTRIC[k];
  return e ? { ...p, ...e, levels: p.levels.map((l, i) => ({ ...l, name: e.levels?.[i] || l.name })) } : p;
}
export const PART_KEYS = Object.keys(PARTS),
  TOP_CLASS = CLASSES.at(-1)[1],
  // `nos` is how hard the nitrous hits: the bottle holds the same push in all, so twice as hard is over in half the time
  GEARING = { final: [0.8, 1.25], first: [0.8, 1.25], nos: [0.6, 1.5] };
let uid = 0;
export const newCar = (model, o = {}) => ({
  uid: Date.now().toString(36) + (uid++).toString(36) + Math.floor(Math.random() * 1e6).toString(36),
  model,
  color: o.color || '',
  parts: { ...Object.fromEntries(PART_KEYS.map((k) => [k, 0])), ...o.parts },
  gearing: { final: 1, first: 1, nos: 1, ...o.gearing },
  wins: 0,
  losses: 0,
});
const level = (car, k) => PARTS[k].levels[car.parts[k]] || PARTS[k].levels[0];

/* One ordinary car is better than anybody lets on: its rating reads lower than it runs, its works build finds more power
   than the others get, and the dealer never raises its price for it (prices.js). Nothing in the game says so. */
export const GEM = { id: 'raiden', hides: 40, power: 1.12 };

/** Everything the physics needs, worked out from a car's model and its parts. `c` is the car's entry in specs.js. */
export function specsOf(car, c) {
  const e = c.eng,
    n = e.gears.length,
    tr = level(car, 'transmission'),
    ti = level(car, 'tires'),
    wk = level(car, 'works');
  // a car that leaves the factory near the limit has less left to find: its engine parts add down to half as much
  const room = 1 - 0.5 * smooth(0.35, 0.85, e.kw / c.mass),
    adds = (p) => 1 + ((level(car, p).power || 1) - 1) * room;
  let k = adds('engine') * adds('induction');
  if (c.tune) {
    // a project car with its own build sheet: engine and turbo levels walk along it together
    const at = ((car.parts.engine + car.parts.induction) / 6) * 3,
      steps = [1, ...c.tune],
      i = Math.min(2, Math.floor(at));
    k = lerp(steps[i], steps[i + 1], at - i);
  }
  k *= (wk.power || 1) * (c.id === GEM.id && car.parts.works ? GEM.power : 1);
  const turbo = e.turbo || car.parts.induction > 1 ? 1 : 0,
    kw = e.kw * k,
    // `base` is the share of its revs at which an electric motor reaches full power, which gives the torque it must have
    tq = Math.max(e.tq, e.ev ? (e.kw * 9549) / (e.base * e.red) : 0) * k;
  // Pulls along its torque curve until it reaches full power, holds that, then tails off toward the redline
  const curve = [],
    b = bandOf(c.id);
  // An electric motor gives all its torque from standstill, until that is all the power there is
  for (let r = 0.1; r <= 1.021; r += 0.04) {
    const rpm = r * e.red,
      [pull, top] = band(b, r, e.ev),
      cap = ((kw * 1000) / (rpm / 9.5493)) * top;
    curve.push([rpm, Math.min((e.ev ? tq : tq * curveShape(r, turbo)) * pull, cap) * (1 - 0.12 * clamp((r - 0.86) / 0.16))]);
  }
  // cars saved before the nitrous could be set up have it as it comes
  const hit = car.gearing.nos ?? 1;
  const s = {
    model: c.id,
    band: b,
    works: car.parts.works || 0,
    ev: !!e.ev,
    mass: Math.round(c.mass * level(car, 'weight').mass * wk.mass),
    kw,
    hp: Math.round(kw * 1.341),
    grip:
      (c.slick && car.parts.tires ? c.grip + (c.slick - c.grip) * (car.parts.tires / 3) : c.grip + (ti.grip || 0)) +
      (wk.grip || 0),
    launchRoom: ti.launch || 1, // how much wider than stock the launch zone is
    drive: driveOf(c),
    drag: c.cd || 0.36,
    radius: c.wheelR,
    redline: e.red,
    idle: e.ev ? 0 : e.idle || 900,
    curve,
    // the first-gear slider fades out through the box, so the gears stay evenly spaced
    gears: e.gears.map((g, i) => g * lerp(car.gearing.first, 1, n > 1 ? i / (n - 1) : 0)),
    final: e.fd * car.gearing.final,
    eff: tr.eff,
    shiftTime: e.ev ? 0 : tr.shift, // nothing to change, and the rating counts that as the advantage it is
    nosTime: level(car, 'nos').time / hit,
    nosMul: 1 + (level(car, 'nos').mul - 1) * hit,
  };
  s.pi = rate(s);
  return s;
}
/* Performance index: one number for how quick a car is over a quarter mile. It times an ideal car with the same power,
   weight and grip (every gear change instant, engine always at full power), then allows for the real gearbox, the nitrous
   and PAR, with a little extra for bare power to weight so a part always counts even on a car that is
   short of grip. The scale is logarithmic, so ten points are worth the same share of a run at 1200 as at 2000.
   All the figures come from clean runs of every car in dozens of builds: two cars with the same rating are as quick as
   each other, whatever kind of car they are. Gearing is left out on purpose: a good set-up is an edge that costs no
   rating.                                                                                                           */
export const RATING = {
  scale: 1500,
  zero: 33.415,
  a: 2.4675, // log of the time of an average car whose ideal time is 11 seconds
  pw: 0.015,
  shift: 0.0865,
  nos: 0.029,
  wild: 0.002, // each level of the works build makes a car harder to drive well, and it is rated a little lower for it
  easy: 0.008, // an electric car leaves its driver nothing to get wrong, and is rated a little higher for it
};
/** How each car's real times follow what its figures promise, in thousandths: how far off it is as an 11 second car, and
    how closely it follows as it gets quicker. Its gears, power band and launch are all in here. */
const PAR = {
  raijin: [-11, 980],
  falke: [-3, 1023],
  shiro: [21, 1056],
  sidewinder: [-34, 976],
  hati: [7, 913],
  varan: [-11, 965],
  akatsuki: [47, 1141],
  warhawk: [-28, 897],
  isuka: [-27, 846],
  kogarashi: [25, 977],
  akuma: [-4, 993],
  kagero: [5, 919],
  hibana: [-40, 966],
  soprano: [57, 1112],
  ostro: [-1, 919],
  fujin: [38, 1009],
  rinocero: [11, 1008],
  kolibri: [10, 1010],
  raiden: [-13, 941],
  nightjar: [-1, 931],
  vortex: [-3, 965],
  solene: [-14, 968],
  skoll: [-7, 919],
  corsaro: [15, 924],
  helix: [-92, 880],
  halberd: [1, 961],
  dachs: [-9, 913],
  kitsune: [-5, 1037],
  haneul: [7, 1029],
  masu: [18, 1002],
  norra: [-83, 950],
  hayate: [-3, 1021],
  homura: [-12, 930],
  bastion: [4, 1020],
  brisa: [7, 1043],
  koma: [36, 907],
  luchs: [7, 984],
  tancho: [4, 937],
  cometa: [4, 954],
  tombo: [-11, 991],
  fulmine: [36, 1042],
  kestrel: [40, 1048],
  tsurugi: [-6, 1042],
  orrery: [13, 983],
  saetta: [25, 1019],
  taeyang: [8, 948],
  bergwolf: [0, 1002],
  yamaneko: [-7, 905],
  kodiak: [4, 934],
  hagane: [10, 1069],
  zefiro: [-42, 890],
  bison: [-19, 936],
  basalt: [16, 1080],
  munja: [-60, 921],
  kazan: [43, 945],
  tabi: [33, 1005],
  oni: [5, 948],
  mozu: [-12, 862],
  mastiff: [0, 949],
  scarlatto: [-9, 1051],
  narae: [-60, 1024],
  suzaku: [-1, 951],
  adler: [-59, 999],
  karwendel: [-4, 1037],
  marlin: [-31, 978],
  bronto: [-69, 1127],
  bufera: [9, 1076],
  liberty: [2, 1111],
  chinook: [-20, 913],
  tsubasa: [-1, 1194],
  zenshi: [-6, 1041],
  burrasca: [18, 1064],
  rattler: [-29, 966],
  fenrir: [-13, 932],
  moccasin: [-36, 1012],
  folgore: [16, 1041],
  takumi: [0, 943],
  fjord: [-10, 1082],
  vesta: [-2, 960],
  autan: [-17, 941],
  thornbury: [-5, 1007],
  sterling: [-5, 1014],
  ardente: [-4, 1013],
  eisen: [-14, 1002],
  terrier: [12, 886],
  anvil: [-92, 989],
  hachi: [-11, 1043],
  aurelio: [35, 997],
  sonata: [32, 1034],
  vulcano: [13, 995],
  grizzly: [11, 1080],
  mallard: [4, 1049],
  obsidian: [-2, 982],
  wiesel: [40, 1111],
  ryusei: [-2, 1041],
  gepard: [3, 1038],
  battuta: [-40, 921],
  onibi: [-4, 1029],
  sleipnir: [-15, 914],
  arashi: [-7, 1034],
  garbino: [-34, 893],
  dohle: [0, 1022],
  nonno: [0, 1035],
  shirasagi: [25, 1113],
  agedashi: [9, 1129],
  habicht: [25, 1048],
  taka: [-9, 1129],
  natter: [4, 1037],
  kasumi: [10, 1120],
  hachiman: [45, 1187],
  kitsunebi: [32, 1038],
  dofu: [7, 1144],
  uhu: [36, 958],
  possum: [-20, 1196],
  kurama: [7, 976],
  washi: [-10, 1130],
  colubro: [-23, 1028],
  omaggio: [6, 970],
  lirica: [5, 1216],
  centuria: [12, 1006],
  forelle: [-15, 1063],
  libeccio: [-21, 957],
  raikou: [9, 1106],
  fafnir: [-7, 917],
  yamikage: [2, 1052],
  serval: [-7, 1021],
  petrel: [9, 952],
  grifone: [-15, 987],
  reiher: [-30, 1010],
  tramontane: [-30, 957],
  cavallona: [61, 1030],
  namiuchi: [-11, 1009],
  tramonto: [24, 1010],
  cormorant: [3, 955],
  gannet: [-16, 986],
  ponente: [12, 1000],
  grouse: [-1, 1022],
  yeoubi: [-43, 985],
  kondor: [-7, 1007],
  polvere: [23, 1015],
  risu: [-9, 1134],
  brucia: [-7, 1029],
  osprey: [42, 976],
  rapido: [37, 999],
  tempesta: [17, 1010],
  kittiwake: [-7, 1083],
  mamba: [-32, 959],
  albatros: [-14, 1012],
  kuroi: [19, 1109],
  sperber: [24, 1132],
  gull: [-41, 963],
  gams: [-13, 1153],
  kurogane: [17, 1147],
  kelpie: [-36, 909],
  gyr: [-2, 1025],
  brezza: [38, 958],
  akaoni: [-4, 928],
  maestral: [-8, 906],
  murmel: [-15, 1194],
  grackle: [-26, 1125],
  jebi: [-8, 975],
  benikaze: [-17, 1062],
  bussard: [-2, 1042],
  horangi: [-7, 1042],
  delfino: [25, 944],
  tritone: [14, 1049],
  komadori: [-12, 1197],
  cuneo: [-37, 1064],
  taipan: [-26, 1029],
  marder: [0, 1008],
  manatee: [20, 1070],
  zanzara: [-14, 1065],
  milan: [24, 1039],
  merganser: [-29, 1018],
  pixie: [-16, 972],
  melanzana: [39, 928],
};
// Peak power flatters an engine that only makes it for a moment, so count the average over the revs a race uses
const usedPower = (s) => {
  // an electric car has a single gear and sweeps through most of its range in it
  const lo = s.gears.length < 2 ? 0.4 : Math.min(...s.gears.slice(1, 5).map((g, i) => g / s.gears[i])) * 0.95;
  let w = 0;
  for (let i = 0; i < 12; i++) {
    const rpm = s.redline * lerp(lo, 0.95, (i + 0.5) / 12);
    w += (torqueAt(s.curve, rpm) * rpm) / 9.5493 / 12;
  }
  return w;
};
export function idealTime(s) {
  const hold = 9.81 * s.grip * 1.12 * { AWD: 1, RWD: 0.78, FWD: 0.66 }[s.drive],
    pw = (usedPower(s) * s.eff) / s.mass;
  const dt = 0.02;
  let t = 0,
    v = 0,
    x = 0;
  while (x < QUARTER) {
    v += dt * (Math.min(hold, pw / Math.max(v, 1)) - (s.drag * v * v) / s.mass);
    x += v * dt;
    t += dt;
  }
  return t - (x - QUARTER) / v;
}
export const rate = (s) => {
  const r = RATING,
    [off, slope] = PAR[s.model] || [0, 970],
    ln =
      r.a +
      off / 1000 +
      (slope / 1000) * Math.log(idealTime(s) / 11) -
      r.pw * Math.log(s.hp / s.mass / 0.35) +
      r.shift * s.shiftTime -
      r.nos * s.nosTime * (s.nosMul - 1) -
      (s.ev ? r.easy : 0) +
      r.wild * s.works;
  return Math.round(r.scale * (Math.log(r.zero) - ln)) - (s.model === GEM.id ? GEM.hides : 0);
};

const full = (keys) => Object.fromEntries(keys.map((k) => [k, 3]));
/* How far a car can go. Most stop about two classes above where they started. These few can be taken all the way up with
   the works build: light or ordinary cars whose engines are known to hold far more than they left the factory with. */
export const SLEEPERS = new Set('koma kazan akatsuki yamaneko raiden mozu shiro dachs kogarashi homura isuka suzaku'.split(' '));
/** The parts a model can take. */
export const partsFor = (c) =>
  PART_KEYS.filter((k) => !(c.eng.ev && k === 'transmission') && !(k === 'works' && !SLEEPERS.has(c.id)));
/** The rating with every part fitted. */
export const bestPi = (c) => specsOf(newCar(c.id, { parts: full(partsFor(c)) }), c).pi;
/**
 * The cheapest set of parts that lifts a car into the next class, or null in the top one.
 * @param cost (part, level) => what fitting that level would cost this owner
 * @returns { to: letter, colour, parts: { part: level }, cost, pi }
 */
export function classUp(car, c, cost) {
  const at = specsOf(car, c).pi,
    next = nextClass(at);
  if (!next) return null;
  const fit = (parts) => specsOf({ ...car, parts: { ...car.parts, ...parts } }, c).pi;
  // what each level is worth on its own: they add up closely enough to put the sets in order
  let sets = [{ parts: {}, cost: 0, gain: 0 }];
  for (const k of partsFor(c)) {
    const steps = [];
    for (let l = (car.parts[k] || 0) + 1; l <= 3; l++) steps.push([l, cost(k, l), fit({ [k]: l }) - at]);
    sets = sets.flatMap((s) => [
      s,
      ...steps.map(([l, p, g]) => ({ parts: { ...s.parts, [k]: l }, cost: s.cost + p, gain: s.gain + g })),
    ]);
    // a dearer set that gains no more than a cheaper one can be forgotten
    sets.sort((a, b) => a.cost - b.cost || b.gain - a.gain);
    let top = -1;
    sets = sets.filter((s) => s.gain > top && ((top = s.gain), true));
  }
  for (const s of sets) {
    if (s.gain < (next[1] - at) * 0.8) continue;
    const pi = fit(s.parts);
    if (pi >= next[1]) return { to: next[0], color: next[2], parts: s.parts, cost: s.cost, pi };
  }
  return null;
}
