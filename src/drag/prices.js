import { CARS } from '../cars/specs.js';
import { CLASSES, classOf } from '../garage/filter.js';
import { GEM, PARTS, PART_KEYS, bestPi, newCar, partsFor, specsOf } from './cardata.js';
/* What cars cost at the dealer. VALUE is about what each car's closest real counterpart sells for, in thousands of
   dollars. A car too quick for that money is raised to what its speed is worth (worthOf), and balance() then keeps the
   list fair: a car never costs more than one of a higher class, unless it can be built into something better.       */
const FIRST = {
  // hot hatches, wagons, sedans
  koma: 10,
  oni: 40,
  yamaneko: 42,
  tabi: 28,
  bergwolf: 125,
  taeyang: 34,
  tancho: 52,
  raiden: 42,
  isuka: 45,
  kitsune: 45,
  mastiff: 75,
  luchs: 125,
  helix: 95,
  norra: 230,
  // coupes, legends, open cars
  kazan: 15,
  haneul: 15,
  mozu: 220,
  dachs: 58,
  falke: 150,
  kestrel: 185,
  masu: 210,
  varan: 400,
  akuma: 100,
  hagane: 130,
  shiro: 350,
  kogarashi: 55,
  homura: 110,
  raijin: 190,
  tombo: 300,
  hayate: 400,
  brisa: 12,
  akatsuki: 40,
  solene: 170,
  zefiro: 2800,
  // muscle, SUVs
  kodiak: 130,
  bison: 75,
  warhawk: 150,
  basalt: 160,
  bastion: 185,
  rinocero: 240,
  // supercars, hypercars
  tsurugi: 220,
  sidewinder: 110,
  soprano: 900,
  kolibri: 1300,
  cometa: 500,
  nightjar: 560,
  saetta: 280,
  vortex: 1900,
  fulmine: 610,
  halberd: 1000,
  hibana: 720,
  fujin: 2100,
  corsaro: 4000,
  ostro: 1300,
  skoll: 2600,
  hati: 3400,
  munja: 2400,
  grizzly: 48,
  battuta: 2200,
  wiesel: 200,
  ryusei: 200,
  gepard: 200,
  mallard: 160,
  obsidian: 2300,
  orrery: 4100,
  kagero: 5000,
  scarlatto: 250,
  bufera: 560,
  rattler: 95,
  vesta: 300,
  terrier: 56,
  narae: 83,
  liberty: 500,
  fenrir: 3800,
  autan: 6200,
  anvil: 145,
  suzaku: 70,
  chinook: 3700,
  moccasin: 130,
  thornbury: 690,
  hachi: 20,
  adler: 430,
  tsubasa: 33,
  folgore: 4500,
  sterling: 125,
  aurelio: 1750,
  karwendel: 340,
  zenshi: 58,
  takumi: 30,
  ardente: 2900,
  sonata: 4400,
  marlin: 78,
  burrasca: 620,
  fjord: 36,
  eisen: 98,
  vulcano: 3900,
  bronto: 72,
};
/* The cars that came later. They are priced around the ones above, whose prices they never move. */
export const SECOND = {
  onibi: 95,
  taka: 36,
  washi: 33,
  yamikage: 320,
  cormorant: 190,
  osprey: 165,
  gams: 520,
  sleipnir: 6200,
  natter: 68,
  colubro: 72,
  serval: 200,
  gannet: 900,
  rapido: 420,
  kurogane: 230,
  arashi: 80,
  kasumi: 40,
  omaggio: 340,
  petrel: 145,
  ponente: 260,
  tempesta: 650,
  kelpie: 2500,
  garbino: 7200,
  hachiman: 30,
  lirica: 26,
  grifone: 720,
  grouse: 320,
  kittiwake: 140,
  gyr: 2500,
  dohle: 82,
  kitsunebi: 900,
  centuria: 2900,
  reiher: 680,
  yeoubi: 480,
  mamba: 1400,
  brezza: 540,
  nonno: 900,
  dofu: 30,
  forelle: 230,
  tramontane: 3600,
  kondor: 440,
  albatros: 9000,
  akaoni: 47,
  shirasagi: 40,
  uhu: 3000,
  libeccio: 7000,
  cavallona: 440,
  polvere: 300,
  kuroi: 260,
  maestral: 2800,
  agedashi: 34,
  possum: 22,
  raikou: 240,
  namiuchi: 170,
  risu: 39,
  sperber: 120,
  murmel: 17,
  habicht: 60,
  kurama: 150,
  fafnir: 5200,
  tramonto: 2800,
  brucia: 1100,
  gull: 185,
  grackle: 200,
  jebi: 31,
  horangi: 46,
  komadori: 19,
  benikaze: 33,
  delfino: 300,
  cuneo: 900,
  bussard: 1300,
  tritone: 82,
  taipan: 280,
  marder: 225,
  milan: 250,
  pixie: 34,
  manatee: 98,
  merganser: 105,
  melanzana: 3000,
  zanzara: 620,
};
export const VALUE = { ...FIRST, ...SECOND };
/** Cars that have left the game, for refunds. */
export const RETIRED = { suiren: 95, varg: 70, tengu: 90, longhorn: 110, sylph: 56, zephyr: 64 };
const grain = (p) => (p < 20000 ? 100 : p < 100000 ? 500 : p < 1e6 ? 5000 : 50000);
export const roundPrice = (p) => Math.round(p / grain(p)) * grain(p);
/** What a car's speed alone is worth: the price grows e-fold with every 185 rating points, and a car with more to come
    than most is worth a little more. */
export const worthOf = (pi, best) => 12000 * Math.exp((pi + 0.1 * Math.max(0, best - pi - 420) - 1155) / 185);
/** The price a car goes into the balance with. The gem keeps its real price, which is what makes it one. */
export const startPrice = (id, pi, best) => Math.max((VALUE[id] || 50) * 1000, id === GEM.id ? 0 : worthOf(pi, best));
const LEAN = 0.25;
/** May `a` cost more than `b`? Only from an equal or higher class, or with more to come. */
export const mayCostMore = (a, b) => a.rank >= b.rank || a.best > b.best;
/**
 * Fair prices for a list of { id, rank, pi, best, value }: rank is the class (0 the lowest), best the rating with every
 * part fitted. Each car lands, by ratio, a quarter of the way up from the cheapest car that must not cost less than it to
 * the dearest that must not cost more, itself included in both. That keeps the order, and one very dear classic does not
 * drag every quick car's price up with it.
 * Cars marked later are fitted in afterwards, between the prices the others already have.
 */
export function balance(cars) {
  const below = (a, b) => a !== b && !mayCostMore(a, b); // a must not cost more than b
  const out = {};
  for (const batch of [cars.filter((c) => !c.later), cars.filter((c) => c.later)]) {
    const priced = cars.filter((q) => out[q.id]);
    const raw = batch.map((c) => {
      const lo = Math.max(c.value, ...batch.filter((q) => below(q, c)).map((q) => q.value)),
        hi = Math.min(c.value, ...batch.filter((q) => below(c, q)).map((q) => q.value));
      return { c, p: lo ** LEAN * hi ** (1 - LEAN), most: Math.min(...priced.filter((q) => below(c, q)).map((q) => out[q.id])) };
    });
    // rounding or a tie must not turn two neighbours round: settle them from the cheapest up
    raw.sort((a, b) => a.c.rank - b.c.rank || a.c.pi - b.c.pi);
    for (const { c, p, most } of raw) {
      const floor = Math.max(0, ...cars.filter((q) => below(q, c) && out[q.id]).map((q) => out[q.id])),
        price = Math.max(roundPrice(p), floor ? floor + grain(floor) : 0);
      out[c.id] = price < most ? price : Math.max(most - grain(most - 1), floor + 1);
    }
  }
  return out;
}
/* From class B up the dealer asks far more than that. A price p from balance() becomes add + times * p, and in class S,
   where balance() leaves many cars level, a share of the real price sets them apart again. Every S or X car is over three
   million. Each class starts above where the one below it ends, so the order between classes holds.                  */
export const CLASS_PRICE = {
  B: { add: 0, times: 2.2 },
  A: { add: 0, times: 3.2 },
  S: { add: 2.4e6, times: 1.9, real: 0.2, most: 0.9e6 },
  X: { add: 4.4e6, times: 0.9 },
};
/** What the dealer asks for a car of this class that balance() put at p; `real` is its VALUE in dollars. */
export function classPrice(cls, p, real = 0) {
  const k = CLASS_PRICE[cls];
  return k ? roundPrice(k.add + k.times * p + (k.real ? Math.min(k.most, real * k.real) : 0)) : p;
}
let list = null;
/** The dealer's price of a model. Worked out once: every price depends on the cars around it. */
export function listPrice(id) {
  if (!list) {
    const cars = CARS.map((c) => {
        const { pi } = specsOf(newCar(c.id), c),
          best = bestPi(c);
        return {
          id: c.id,
          pi,
          rank: CLASSES.findIndex((k) => k[0] === classOf(pi)),
          best,
          value: startPrice(c.id, pi, best),
          later: c.id in SECOND,
        };
      }),
      p = balance(cars);
    list = Object.fromEntries(cars.map((c) => [c.id, classPrice(CLASSES[c.rank][0], p[c.id], (VALUE[c.id] || 50) * 1000)]));
  }
  return list[id];
}

/* ---- parts: the prices in cardata.js are what an ordinary starter car pays, and every other car pays them times
   three things: the rating it left the factory with, its price at the dealer, and how far the part moves its rating ---- */
export const PART_PRICE = {
  pi: 1200, // the car the base prices are for...
  list: 15000,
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
