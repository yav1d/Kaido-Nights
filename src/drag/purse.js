import { bracketOf, purseOf, stakes } from './lobby.js';
/* What racing on the road pays. Everything is a share of the usual drag stake at the rating of the player's car, so a
   part costs about the same effort however the money is made.                                                      */
export const ROAD = {
  regular: [1, 0.6, 0.45, 0.3, 0.2, 0.15], // by place, on a road of the usual length; costs nothing to enter
  pot: [0.5, 0.3, 0.2], // betting: every racer puts in the same, and the first three share it. The rest leave with nothing
  km: 7,
  xp: [1, 0.7, 0.55, 0.4, 0.4, 0.4], // of what a won drag race gives
  miss: 0.005, // cruise: one near miss...
  pass: 0.0012, // ...or one car passed that was coming the other way
  chain: 0.25, // more for each near miss before it without a break
  most: 3,
};
const round = (n, k) => Math.round(n / k) * k;
/** What each place of a regular race pays. */
export const regularPrizes = (pi, km) => ROAD.regular.map((s) => Math.max(20, round((purseOf(pi) * s * km) / ROAD.km, 10)));
/** The pot of a betting race: the stake of every racer, the player's included. */
export const potOf = (stake, racers = 6) => stake * racers;
/** What each place is handed from it. */
export const potPrizes = (stake, racers = 6) =>
  Array.from({ length: racers }, (_, i) => Math.round(potOf(stake, racers) * (ROAD.pot[i] || 0)));
/** The three stakes on offer, as [name, amount]; none when the player cannot cover the smallest. */
export function betsFor(pi, cash) {
  const { min, usual, max } = stakes(bracketOf(pi), cash);
  if (max < min) return [];
  return [
    ['Low', min],
    ['Usual', Math.min(usual, max)],
    ['High', Math.min(usual * 3, max)],
  ];
}
/** Cruise: cash for a near miss that follows `chain` others, or for passing an oncoming car. */
export const missPay = (pi, chain, v) =>
  Math.max(1, Math.round(purseOf(pi) * ROAD.miss * Math.min(ROAD.most, 1 + chain * ROAD.chain) * Math.min(1.25, Math.max(0.5, v / 40))));
export const passPay = (pi) => Math.max(1, Math.round(purseOf(pi) * ROAD.pass));
