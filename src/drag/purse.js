import { bracketOf, purseOf, stakes } from './lobby.js';
/* What racing on the road pays. Everything is a share of the usual drag stake at the rating of the player's car, so a
   part costs about the same effort however the money is made.                                                      */
export const ROAD = {
  regular: [1, 0.6, 0.45, 0.3, 0.2, 0.15], // by place, on a road of the usual length; costs nothing to enter
  pot: [3, 1.75, 1.25], // betting: six equal stakes, shared by the first three. The rest leave with nothing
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
/** What each place of a betting race is handed, the player's own stake included. */
export const potPrizes = (stake) => [0, 1, 2, 3, 4, 5].map((i) => Math.round(stake * (ROAD.pot[i] || 0)));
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
