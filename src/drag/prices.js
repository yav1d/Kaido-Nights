import { CARS } from '../cars/specs.js';
import { CLASSES, classOf } from '../garage/filter.js';
import { PARTS, PART_KEYS, bestPi, newCar, partsFor, specsOf } from './cardata.js';
/* What cars cost at the dealer. VALUE is the market value of each car's closest real counterpart plus about a quarter,
   in thousands of dollars. balance() then keeps the list fair: a car never costs more than one of a higher class,
   unless it can be built into something better than that car.                                                       */
export const VALUE = {
  // hot hatches, wagons, sedans
  koma: 14,
  oni: 54,
  yamaneko: 56,
  tabi: 38,
  bergwolf: 165,
  taeyang: 44,
  tancho: 66,
  raiden: 58,
  isuka: 95,
  kitsune: 85,
  mastiff: 105,
  luchs: 155,
  helix: 120,
  norra: 290,
  // coupes, legends, open cars
  kazan: 19,
  haneul: 24,
  mozu: 150,
  dachs: 72,
  falke: 190,
  kestrel: 235,
  masu: 260,
  varan: 420,
  akuma: 130,
  hagane: 165,
  shiro: 160,
  kogarashi: 72,
  homura: 145,
  raijin: 240,
  tombo: 330,
  hayate: 330,
  brisa: 16,
  akatsuki: 42,
  solene: 210,
  zefiro: 3400,
  // muscle, SUVs
  kodiak: 135,
  bison: 175,
  warhawk: 200,
  basalt: 165,
  bastion: 190,
  rinocero: 260,
  // supercars, hypercars
  tsurugi: 230,
  sidewinder: 185,
  soprano: 620,
  kolibri: 1500,
  cometa: 650,
  nightjar: 700,
  saetta: 480,
  vortex: 2300,
  fulmine: 780,
  halberd: 1300,
  hibana: 900,
  fujin: 2600,
  corsaro: 4200,
  ostro: 1700,
  skoll: 3300,
  hati: 4000,
  munja: 2900,
  orrery: 5000,
  kagero: 6200,
};
/** Cars that have left the game, for refunds. */
export const RETIRED = { suiren: 95, varg: 70, tengu: 90, longhorn: 110, sylph: 56, zephyr: 64 };
const grain = (p) => (p < 20000 ? 100 : p < 100000 ? 500 : p < 1e6 ? 5000 : 50000);
export const roundPrice = (p) => Math.round(p / grain(p)) * grain(p);
/** May `a` cost more than `b`? Only from an equal or higher class, or with more to come. */
export const mayCostMore = (a, b) => a.rank >= b.rank || a.best > b.best;
/**
 * Fair prices for a list of { id, rank, pi, best, value }: rank is the class (0 the lowest), best the rating with every
 * part fitted. Each car lands midway, by ratio, between the dearest car that must not cost more than it and the cheapest
 * that must not cost less, itself included in both. That keeps the order and stays as close to VALUE as it can.
 */
export function balance(cars) {
  const below = (a, b) => a !== b && !mayCostMore(a, b); // a must not cost more than b
  const out = {};
  const raw = cars.map((c) => {
    const lo = Math.max(c.value, ...cars.filter((q) => below(q, c)).map((q) => q.value)),
      hi = Math.min(c.value, ...cars.filter((q) => below(c, q)).map((q) => q.value));
    return { c, p: Math.sqrt(lo * hi) };
  });
  // rounding or a tie must not turn two neighbours round: settle them from the cheapest up
  raw.sort((a, b) => a.c.rank - b.c.rank || a.c.pi - b.c.pi);
  for (const { c, p } of raw) {
    const floor = Math.max(0, ...cars.filter((q) => below(q, c) && out[q.id]).map((q) => out[q.id]));
    out[c.id] = Math.max(roundPrice(p), floor ? floor + grain(floor) : 0);
  }
  return out;
}
let list = null;
/** The dealer's price of a model. Worked out once: every price depends on the cars around it. */
export const listPrice = (id) =>
  (list ??= balance(
    CARS.map((c) => {
      const { pi } = specsOf(newCar(c.id), c);
      return {
        id: c.id,
        pi,
        rank: CLASSES.findIndex((k) => k[0] === classOf(pi)),
        best: bestPi(c),
        value: (VALUE[c.id] || 50) * 1000,
      };
    }),
  ))[id];

/* ---- parts: the prices in cardata.js are what an ordinary starter car pays, and every other car pays them times
   three things: the rating it left the factory with, its price at the dealer, and how far the part moves its rating ---- */
export const PART_PRICE = {
  pi: 1200, // the car the base prices are for...
  list: 19000,
  growth: 340, // rating points that multiply a price by e; slower than the stakes grow, so faster cars still get ahead
  under: 130, // the same for cars slower than that one
  value: 0.15, // power of the dealer price
  gain: 0.75, // power of the rating gained, against what the same step gives an ordinary car
  least: 0.5, // and the furthest that gain can move a price
  most: 2.2,
};
// rating points each step adds to an ordinary car
const USUAL = {
  engine: [29, 30, 34],
  induction: [44, 45, 48],
  transmission: [16, 15, 15],
  tires: [9, 8, 7],
  weight: [20, 21, 27],
  nos: [36, 12, 17],
  works: [100, 115, 212],
};
const steps = new Map();
/** What each level of each part costs on this model, on top of the level below it: { part: [0, $, $, $] }. */
export function partPrices(id) {
  if (!steps.has(id)) {
    const c = CARS.find((q) => q.id === id),
      P = PART_PRICE,
      pi = (parts) => specsOf(newCar(id, { parts }), c).pi,
      stock = pi({}),
      // below the ordinary car they fall faster than the stakes do, or the slowest cars could never pay for a part
      car = Math.exp((stock - P.pi) / (stock < P.pi ? P.under : P.growth)) * (listPrice(id) / P.list) ** P.value,
      out = {};
    for (const k of partsFor(c)) {
      const at = [0, 1, 2, 3].map((l) => pi({ [k]: l }));
      out[k] = PARTS[k].levels.map((l, i) => {
        if (!i) return 0;
        const gain = (Math.max(0, at[i] - at[i - 1]) / USUAL[k][i - 1]) ** P.gain;
        return roundPrice(l.price * car * Math.min(P.most, Math.max(P.least, gain)));
      });
    }
    steps.set(id, out);
  }
  return steps.get(id);
}
/** What a set of parts costs on this model, new. */
export const partsCost = (id, parts) => {
  const p = partPrices(id);
  return PART_KEYS.reduce((a, k) => a + (p[k] || []).slice(1, (parts[k] || 0) + 1).reduce((b, v) => b + v, 0), 0);
};
