import { newCar } from './cardata.js';
import { CLASSES } from '../garage/filter.js';
import { freeRace, purseOf, bracketOf } from './lobby.js';
/* The four who run the tunnel, one for each class up to A, met in this order. A race against one costs nothing, but the
   car may not be of a higher class than theirs. Their cars and skill are set so that an ordinary player in a car near
   the top of the class wins about seven in ten against the first and about half against the last; a test holds them to
   it. `pays` is the first win's prize as a multiple of the usual stake; the last boss hands over the car instead.   */
export const BOSSES = [
  {
    id: 'moth',
    name: 'Moth',
    cls: 'D',
    car: { model: 'tabi', color: '#15171a', final: 0.9, parts: { engine: 1, induction: 1, tires: 1, weight: 1, nos: 1 } },
    pi: 1219,
    skill: 0.6,
    pays: 5,
    says: 'Nobody looks twice at a van. That is how I eat.',
    lost: 'Fine. Go and bother Boulder.',
  },
  {
    id: 'boulder',
    name: 'Boulder',
    cls: 'C',
    car: { model: 'bastion', color: '#5f6b52', final: 0.9, parts: { tires: 2 } },
    pi: 1415,
    skill: 0.52,
    pays: 5,
    says: 'Two tons, eight cylinders. Get out of my lane.',
    lost: 'Huh. Cinder will like you.',
  },
  {
    id: 'cinder',
    name: 'Cinder',
    cls: 'B',
    car: { model: 'kogarashi', color: '#b3121d', final: 0.9, parts: { tires: 1, weight: 1, nos: 1 } },
    pi: 1516,
    skill: 0.6,
    pays: 5,
    says: 'I lit those flares. Try to keep up with them.',
    lost: 'You burn hot. The Warden is waiting.',
  },
  {
    id: 'warden',
    name: 'The Warden',
    cls: 'A',
    car: { model: 'kodiak', color: '#16181b', final: 0.8, parts: { weight: 1, nos: 1 } },
    pi: 1652,
    skill: 0.78,
    trophy: true,
    says: 'Nobody leaves my tunnel first. Beat me and the car is yours.',
    lost: 'Take the keys. The tunnel is yours.',
  },
];
export const bossOf = (id) => BOSSES.find((b) => b.id === id);
/** The boss's car as new, so a car that is won is one of its own. */
export function bossCar(b) {
  const c = newCar(b.car.model, { color: b.car.color });
  Object.assign(c.parts, b.car.parts);
  c.gearing.final = b.car.final;
  return c;
}
/** The first one still to be beaten, or undefined once all are. */
export const nextBoss = (beaten = []) => BOSSES.find((b) => !beaten.includes(b.id));
const rank = (cls) => CLASSES.findIndex((k) => k[0] === cls);
/** Why this boss will not race: 'locked' until the one before is beaten, 'class' for too fast a car, or ''. */
export function bossRefuses(b, beaten, cls) {
  const i = BOSSES.indexOf(b);
  if (i > 0 && !beaten.includes(BOSSES[i - 1].id)) return 'locked';
  return rank(cls) > rank(b.cls) ? 'class' : '';
}
/** What is raced for. The big prize is paid once; after that it is a free race like any other. */
export function bossWager(b, beaten) {
  const w = { ...freeRace(bracketOf(b.pi)), boss: b.id };
  if (beaten.includes(b.id)) return w;
  return b.trophy ? { ...w, prize: 0, trophy: true } : { ...w, prize: b.pays * purseOf(bracketOf(b.pi)) };
}
