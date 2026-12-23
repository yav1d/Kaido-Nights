import { smooth } from '../engine/util.js';
/* Where in its rev range each car makes its power. It gives cars of the same rating a different race: one jumps off the
   line and is reeled in, the other starts softly and charges at the end.

   -1  all at low revs: hard off the line, and out of breath near the redline
    0  even
   +1  all at high revs: soft off the line, and strongest at the end of each gear                                     */
export const BAND = {
  // big engines, superchargers and small quick turbos
  warhawk: -0.9,
  kodiak: -0.8,
  mastiff: -0.9,
  bastion: -0.9,
  bison: -0.8,
  basalt: -0.7,
  sidewinder: -0.6,
  rinocero: -0.6,
  luchs: -0.6,
  bergwolf: -0.6,
  taeyang: -0.5,
  yamaneko: -0.5,
  zefiro: -0.5,
  solene: -0.4,
  dachs: -0.4,
  raiden: -0.4,
  mozu: -0.4,
  kitsune: -0.3,
  tancho: -0.3,
  oni: -0.2,
  tabi: -0.2,
  varan: -0.2,
  nightjar: -0.2,
  tsurugi: -0.2,
  // electric cars have it all from standstill; the quicker their motors spin, the longer it lasts
  helix: -1,
  norra: -0.8,
  hibana: -0.4,
  munja: -0.3,
  // engines that live at the redline, and big turbos that take a while
  akatsuki: 0.4,
  koma: 0.7,
  fujin: 1,
  kazan: 0.6,
  kestrel: 0.9,
  soprano: 0.9,
  shiro: 0.8,
  corsaro: 0.8,
  saetta: 0.7,
  fulmine: 0.7,
  kogarashi: 0.6,
  orrery: 0.6,
  skoll: 0.6,
  homura: 0.5,
  kolibri: 0.5,
  hati: 0.5,
  ostro: 0.5,
  masu: 0.5,
  isuka: 0.4,
  vortex: 0.4,
  kagero: 0.4,
  hagane: 0.3,
  raijin: 0.3,
  cometa: 0.3,
  hayate: 0.2,
  haneul: 0.2,
  tombo: 0.2,
  halberd: 0.2,
};
export const bandOf = (id) => BAND[id] || 0;
export const bandName = (b) => (b <= -0.35 ? 'Low revs' : b >= 0.35 ? 'High revs' : 'Even');
/** What the band does to [torque, peak power] at a share of the redline. */
export function band(b, r, ev) {
  const lo = Math.max(0, -b),
    hi = Math.max(0, b);
  return [
    (1 + 0.35 * lo * (1 - smooth(0.2, 0.55, r))) * (1 - 0.2 * hi * (1 - smooth(0.3, 0.75, r))),
    (1 - (ev ? 0.3 * smooth(0.35, 1, r) : 0.16 * smooth(0.6, 1, r)) * lo) * (1 + 0.07 * hi * smooth(0.72, 0.95, r)),
  ];
}
