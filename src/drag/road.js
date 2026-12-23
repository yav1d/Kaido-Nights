import { PARTS, newCar, partsFor, specsOf } from './cardata.js';
import { NAMES } from './lobby.js';
/* The cars of the drag garage on the open road: what their parts do in race mode, and rivals to match them. */
const stock = PARTS.transmission.levels[0];
/** A model with its engine held back to a share of its power, for a rival that would be too quick. */
export const held = (c, k = 1) => (k === 1 ? c : { ...c, eng: { ...c.eng, kw: c.eng.kw * k, tq: c.eng.tq * k } });
/** The car as race mode drives it: its entry in specs.js with the fitted parts worked in. The gearing set up for the strip
    stays there, and drag tires bring half of their grip, as they are made for a straight line.                       */
export function roadSpec(car, base) {
  const c = held(base, car.hold);
  const s = specsOf(car, c),
    k = s.kw / c.eng.kw,
    bottle = car.parts.nos || 0;
  return {
    ...c,
    mass: s.mass,
    grip: c.grip + (s.grip - c.grip) / 2,
    eng: { ...c.eng, kw: s.kw, tq: c.eng.tq * k, turbo: c.eng.turbo || car.parts.induction > 1 ? 1 : 0 },
    shiftT: c.eng.ev ? 0.15 : (0.15 * s.shiftTime) / stock.shift,
    eff: s.eff / stock.eff,
    nosStart: 0.4 + 0.2 * bottle, // how full the nitrous is on the grid
    nosPush: 4.6 * (1 + 0.1 * bottle), // and how hard it pushes, in m/s²
  };
}
/** How good the five drivers of a grid are. Every grid has weak and strong ones; the luck of the draw shifts them all. */
export const DRIVERS = { from: 0.82, to: 1.12, each: 0.02, all: 0.03 };
/** Roads where rivals would have it too hard or too easy, made up for in how well they drive. */
export const PACE = { touge: 0.12, tropic: 0.08, gyaku: -0.16 };
/** What the roads add for the player, on the scale below: on some it is easier to stay ahead. */
const EASE = { sunset: 0.25, touge: 0.35, midnight: -0.25, tropic: -0.25 };
/** How likely an ordinary player is to finish ahead of a rival. How much the driver and the road matter comes from some
    sixty races driven by script; the script drives better than most, so the start value is set below what it managed. */
export const roadChance = (pi, rival, road = '') =>
  1 / (1 + Math.exp(-(0.5 - 7 * (rival.skill - 0.94) - 0.006 * (rival.pi - pi) + (EASE[road] || 0))));
/** Rivals for a race: `n` different models, each brought close to the player's rating: slower ones by parts, somewhat
    faster ones by holding the engine back, as the slowest cars have hardly any equals.                              */
export function makeGrid(pi, models, avoid, n = 5, rnd = Math.random, edge = 0) {
  const CLOSE = 60,
    FASTER = 280,
    built = [];
  const l = models.filter((c) => c.id !== avoid).map((c) => [rnd(), c]);
  for (const [, c] of l.sort((a, b) => a[0] - b[0])) {
    const car = newCar(c.id),
      aim = pi + (rnd() - 0.5) * CLOSE,
      keys = partsFor(c);
    let at = specsOf(car, c).pi;
    if (at > pi + FASTER) continue;
    for (let k = 0.96; at > pi + CLOSE && k > 0.55; k -= 0.04) {
      car.hold = k;
      at = specsOf(car, held(c, k)).pi;
    }
    for (let i = 0; i < 24 && at < aim - 10; i++) {
      const k = keys[Math.floor(rnd() * keys.length)];
      if (car.parts[k] >= 3) continue;
      car.parts[k]++;
      const now = specsOf(car, c).pi;
      if (now > pi + CLOSE) car.parts[k]--;
      else at = now;
    }
    car.pi = at;
    built.push({ car, off: Math.abs(at - pi) });
    if (built.filter((q) => q.off <= CLOSE).length >= n) break;
  }
  // at either end of the scale there may be too few: the nearest of the rest fill the grid
  const grid = built
      .sort((a, b) => a.off - b.off)
      .slice(0, n)
      .map((q) => q.car),
    names = [...NAMES],
    luck = (rnd() * 2 - 1) * DRIVERS.all + edge,
    skills = grid.map((_, i) => DRIVERS.from + ((DRIVERS.to - DRIVERS.from) * i) / Math.max(1, n - 1));
  for (const car of grid) {
    const [s] = skills.splice(Math.floor(rnd() * skills.length), 1);
    car.skill = s + luck + (rnd() * 2 - 1) * DRIVERS.each;
    [car.name] = names.splice(Math.floor(rnd() * names.length), 1);
  }
  return grid;
}
