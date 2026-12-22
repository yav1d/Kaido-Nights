import { clamp, lerp } from '../engine/util.js';
import { curveShape, torqueAt, QUARTER } from './physics.js';
import { driveOf } from './traction.js';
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
  // only for cars that the parts above cannot take to the top class
  works: {
    name: 'Works build',
    about: 'A new engine and chassis, for cars that run out of upgrades',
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
  works: { about: 'New motors and a new chassis, for cars that run out of upgrades' },
};
/** A part as it is called on this car: { name, about, levels }. */
export function partOf(c, k) {
  const p = PARTS[k],
    e = c.eng.ev && ELECTRIC[k];
  return e ? { ...p, ...e, levels: p.levels.map((l, i) => ({ ...l, name: e.levels?.[i] || l.name })) } : p;
}
export const PART_KEYS = Object.keys(PARTS),
  TOP_CLASS = CLASSES.at(-1)[1],
  GEARING = { final: [0.8, 1.25], first: [0.8, 1.25] };
let uid = 0;
export const newCar = (model, o = {}) => ({
  uid: Date.now().toString(36) + (uid++).toString(36) + Math.floor(Math.random() * 1e6).toString(36),
  model,
  color: o.color || '',
  parts: { ...Object.fromEntries(PART_KEYS.map((k) => [k, 0])), ...o.parts },
  gearing: { final: 1, first: 1, ...o.gearing },
  wins: 0,
  losses: 0,
});
const level = (car, k) => PARTS[k].levels[car.parts[k]] || PARTS[k].levels[0];

/** Everything the physics needs, worked out from a car's model and its parts. `c` is the car's entry in specs.js. */
export function specsOf(car, c) {
  const e = c.eng,
    n = e.gears.length,
    tr = level(car, 'transmission'),
    ti = level(car, 'tires'),
    wk = level(car, 'works');
  let k = (level(car, 'engine').power || 1) * (level(car, 'induction').power || 1);
  if (c.tune) {
    // a project car with its own build sheet: engine and turbo levels walk along it together
    const at = ((car.parts.engine + car.parts.induction) / 6) * 3,
      steps = [1, ...c.tune],
      i = Math.min(2, Math.floor(at));
    k = lerp(steps[i], steps[i + 1], at - i);
  }
  k *= wk.power || 1;
  const turbo = e.turbo || car.parts.induction > 1 ? 1 : 0,
    kw = e.kw * k,
    // `base` is the share of its revs at which an electric motor reaches full power, which gives the torque it must have
    tq = Math.max(e.tq, e.ev ? (e.kw * 9549) / (e.base * e.red) : 0) * k;
  // Pulls along its torque curve until it reaches full power, holds that, then tails off toward the redline
  const curve = [];
  // An electric motor gives all its torque from standstill, until that is all the power there is
  for (let r = 0.1; r <= 1.021; r += 0.04) {
    const rpm = r * e.red,
      cap = (kw * 1000) / (rpm / 9.5493);
    curve.push([rpm, Math.min(e.ev ? tq : tq * curveShape(r, turbo), cap) * (1 - 0.12 * clamp((r - 0.86) / 0.16))]);
  }
  const s = {
    model: c.id,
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
    nosTime: level(car, 'nos').time,
    nosMul: level(car, 'nos').mul,
  };
  s.pi = rate(s);
  return s;
}
/* Performance index: one number from power to weight and grip. It times an ideal car with the same power, weight and grip
   (every gear change instant, engine always at full power), then allows for the real gearbox and the nitrous, with a
   little extra for bare power to weight so a part always counts even on a car that is short of grip. The scale is
   logarithmic, so ten points are worth the same share of a run at 1200 as at 2000.
   Gearing is left out on purpose: a good set-up is an edge that costs no rating.                                  */
export const RATING = { scale: 1500, zero: 33.415, a: 0.15, b: 0.969, pw: 0.015, shift: 0.095, nos: 0.02 };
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
    ln =
      r.a +
      r.b * Math.log(idealTime(s)) -
      r.pw * Math.log(s.hp / s.mass / 0.35) +
      r.shift * s.shiftTime -
      r.nos * s.nosTime * (s.nosMul - 1);
  return Math.round(r.scale * (Math.log(r.zero) - ln));
};

const full = (keys) => Object.fromEntries(keys.map((k) => [k, 3])),
  usable = new Map();
/** The parts a model can take: the works build is there only for cars that need it to get properly into the top class. */
export function partsFor(c) {
  if (!usable.has(c.id)) {
    const can = PART_KEYS.filter((k) => !(c.eng.ev && k === 'transmission')),
      plain = can.filter((k) => k !== 'works');
    usable.set(c.id, specsOf(newCar(c.id, { parts: full(plain) }), c).pi < TOP_CLASS + 19 ? can : plain);
  }
  return usable.get(c.id);
}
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
