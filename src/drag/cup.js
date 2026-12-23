import { purseOf } from './lobby.js';
import { makeGrid } from './road.js';
/* Championships: the same five rivals over several roads, points for every place, and one prize at the end. The cup is
   part of the garage's save. In it the player is number -1 and the rivals are 0 to 4.                               */
export const POINTS = [10, 7, 5, 3, 2, 1];
/** `edge` is how much better than usual the drivers are, `pays` the prize as shares of the usual drag stake. */
export const CUPS = [
  { id: 'street', name: 'Street Cup', short: 'Street', tracks: ['sunset', 'tropic', 'midnight'], edge: 0, pays: [5, 2.5, 1.25] },
  { id: 'hill', name: 'Mountain Cup', short: 'Mountain', tracks: ['canyon', 'sunset', 'gyaku', 'touge'], edge: 0.02, pays: [8, 4, 2] },
  {
    id: 'kaido',
    name: 'Kaido Cup',
    short: 'Kaido',
    tracks: ['sunset', 'canyon', 'tropic', 'touge', 'midnight', 'gyaku'],
    edge: 0.04,
    pays: [14, 7, 3.5],
  },
];
export const cupOf = (id) => CUPS.find((c) => c.id === id);
/** A cup opens once the one before it has been finished in the first three. */
export const unlocked = (id, best = {}) => {
  const i = CUPS.findIndex((c) => c.id === id);
  return i === 0 || (i > 0 && best[CUPS[i - 1].id] <= 3);
};
export const cupPrizes = (id, pi) => cupOf(id).pays.map((s) => Math.max(50, Math.round((purseOf(pi) * s) / 50) * 50));
const side = () => ({ pts: 0, wins: 0, last: 9 });
/** Start a cup with this car. The prize and the rivals go by its rating on the day. */
export function newCup(id, car, pi, models, rnd = Math.random) {
  return {
    id,
    uid: car.uid,
    pi,
    race: 0,
    racing: false,
    me: side(),
    rivals: makeGrid(pi, models, car.model, 5, rnd, cupOf(id).edge).map((c) => ({ car: c, ...side() })),
  };
}
/** Everyone in the cup, the leader first. Level on points, more wins counts, then the better last race. */
export const standings = (cup) =>
  [{ n: -1, ...cup.me }, ...cup.rivals.map(({ pts, wins, last }, n) => ({ n, pts, wins, last }))].sort(
    (a, b) => b.pts - a.pts || b.wins - a.wins || a.last - b.last,
  );
export const cupPlace = (cup) => standings(cup).findIndex((q) => q.n < 0) + 1;
/** Count a race. `order` lists the numbers as they finished; a player who left is not in it, and gets nothing.
    Returns { gained, place, over, prize }.                                                                      */
export function scoreCup(cup, order) {
  const all = [...order, ...cup.rivals.map((_, n) => n).filter((n) => !order.includes(n))];
  let gained = 0;
  cup.me.last = 9;
  all.forEach((n, i) => {
    const q = n < 0 ? cup.me : cup.rivals[n],
      p = POINTS[i] || 0;
    q.pts += p;
    q.last = i;
    if (!i) q.wins++;
    if (n < 0) gained = p;
  });
  cup.race++;
  cup.racing = false;
  const over = cup.race >= cupOf(cup.id).tracks.length,
    place = cupPlace(cup);
  return { gained, place, over, prize: over ? cupPrizes(cup.id, cup.pi)[place - 1] || 0 : 0 };
}
