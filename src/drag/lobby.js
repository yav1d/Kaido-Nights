import { PART_KEYS, PARTS, newCar, partsFor, specsOf } from './cardata.js';
import { cleanRun } from './race.js';
import { listPrice, partPrices, partsCost } from './prices.js';
/* Who races whom and for what: rating brackets, the lobby, the player's drag garage and what a race settles. */
export const BRACKET = 25,
  /** A bracket is named by its ceiling: 1650 takes every car rated 1626 to 1650. */
  bracketOf = (pi) => Math.ceil(pi / BRACKET) * BRACKET,
  inBracket = (pi, top) => pi <= top && pi > top - BRACKET;
const round = (n, k) => Math.round(n / k) * k;
/* ---- money: every stake in drag mode comes from these figures; what the cars cost is in prices.js ---- */
export const MONEY = {
  resale: 0.6, // share of the list price the dealer pays for your car
  partsResale: 0.5,
  offer: 0.2, // off the one car on offer; must stay below 1 - resale, or it could be sold on at a profit
  purse: 500, // the usual stake in the 1100 bracket
  purseGrowth: 205, // rating points that multiply it by e: fast cars cost far more, so they race for far more
  least: 0.25, // smallest and largest stake, as shares of the usual one
  most: 6,
  pink: 0.4, // of what the rival's car is worth, put up in cash to race for it
  shift: 0.025, // what a perfect shift earns, as a share of the usual stake at your car's own rating
};
/* ---- experience: every race that counts moves the player level, whatever was at stake ---- */
export const XP = {
  win: 120,
  lose: 45, // for a run that reached the finish; a false start or a blown engine earns nothing
  perfect: 8, // for each perfect shift, and for a perfect launch
  bracket: 0.1, // more for each rating point the bracket is above 1100, on a win
  first: 250, // needed to get from level 1 to 2...
  more: 125, // ...and how much more each level after that needs
  bonus: 150, // cash on reaching a level, times that level
  freeLose: 0.1, // what a lost free race pays, as a share of the usual stake; a won one pays the smallest stake
};
/** Player level for this much experience: { level, into, need }, `into` of `need` toward the next one. */
export function levelOf(xp) {
  let level = 1,
    need = XP.first;
  for (; xp >= need; level++) {
    xp -= need;
    need += XP.more;
  }
  return { level, into: xp, need };
}
/** Experience from one race. `run` is { finished, perfect, top }. */
export const xpFor = (won, run) =>
  won || run.finished
    ? Math.round((won ? XP.win + Math.max(0, run.top - 1100) * XP.bracket : XP.lose) + run.perfect * XP.perfect)
    : 0;
/** A race with nothing to lose: what it pays for a win, and for a finished loss. */
export const freeRace = (top) => ({
  free: true,
  cash: 0,
  prize: Math.max(50, round(purseOf(top) * MONEY.least, 50)),
  consolation: Math.max(20, round(purseOf(top) * XP.freeLose, 10)),
});
/** The usual cash stake in a bracket. */
export const purseOf = (top) => round(MONEY.purse * Math.exp((top - 1100) / MONEY.purseGrowth), 50);
/** Cash for one perfect shift in a car of this rating: about $15 in the slowest car, over $200 in the fastest. */
export const shiftPay = (pi) => Math.max(5, round(purseOf(pi) * MONEY.shift, 5));
/** What a player with this much money can bet in a bracket. `max` below `min` means they cannot bet at all. */
export function stakes(top, cash) {
  const usual = purseOf(top),
    min = Math.max(50, round(usual * MONEY.least, 50));
  return { min, usual, max: Math.min(Math.floor(cash / 50) * 50, round(usual * MONEY.most, 50)) };
}
/** The race both sides can cover: your bet, or as much of it as the rival has on them. */
export const agreed = (bet, rival) => Math.min(bet, rival.brings);
/** Which car the dealer has on offer. It changes with every race that counts. */
export const offerOf = (models, races) => models[(Math.imul(races + 7, 2654435761) >>> 8) % models.length].id;
export const NAMES =
  'Rook,Mina,Dash,Oriel,Tomo,Vex,Junie,Kade,Sable,Ines,Brick,Noor,Halo,Pike,Suki,Ravi,Lark,Otto,Zed,Wren,Cass,Moss,Ivo,Quill'.split(
    ',',
  );
/** What was paid for the parts on a car. Cars saved before this was written down paid the base prices. */
export const partsValue = (car) =>
  car.paid ??
  PART_KEYS.reduce(
    (a, k) =>
      a + PARTS[k].levels.slice(1, Math.max(car.parts[k] || 0, car.owned?.[k] || 0) + 1).reduce((b, l) => b + l.price, 0),
    0,
  );

/** What a pink slip race against this car costs: a share of its list price and of the parts on it, won or lost. */
export const pinkStake = (car) => round(MONEY.pink * (listPrice(car.model) + partsValue(car)), 50);

/** The final drive a good mechanic would pick: the quickest of three. */
function tuned(car, c) {
  const time = (final) => cleanRun(specsOf({ ...car, gearing: { final, first: 1 } }, c)).et;
  return [1, 0.9, 0.8].map((f) => [time(f), f]).reduce((a, b) => (b[0] < a[0] ? b : a))[1];
}
/** Where a car races: up to class B in the tunnel, anything quicker on the open strip. */
export const stripFor = (cls) => (['A', 'S', 'X'].includes(cls) ? 'strip' : 'flare');
/** Take off parts this model can no longer have, and return what they cost. */
export function strip(car, c) {
  let back = 0;
  for (const k of PART_KEYS) {
    const lv = Math.max(car.parts[k] || 0, car.owned?.[k] || 0);
    if (!lv || partsFor(c).includes(k)) continue;
    const base = PARTS[k].levels.slice(1, lv + 1).reduce((a, l) => a + l.price, 0),
      paid = partsValue(car),
      rest = { ...car.parts, ...car.owned, [k]: 0 },
      sum = car.paid === undefined ? base : Math.min(paid, Math.max(base, paid - partsCost(car.model, rest)));
    car.paid = paid - sum;
    car.parts[k] = 0;
    if (car.owned) car.owned[k] = 0;
    back += sum;
  }
  return back;
}
/** Matchmaking: rivals whose rating falls inside the bracket, built from random cars and random parts. */
export function makeLobby(top, models, n = 4, rnd = Math.random) {
  const stock = models.map((c) => ({ c, pi: specsOf(newCar(c.id), c).pi })).filter((m) => m.pi <= top && m.pi > top - 420),
    out = [];
  for (let tries = 0; tries < 500 && out.length < n && stock.length; tries++) {
    const { c } = stock[Math.floor(rnd() * stock.length)];
    if (tries < 250 && out.some((r) => r.car.model === c.id)) continue;
    const car = newCar(c.id, { color: c.colors ? c.colors[Math.floor(rnd() * c.colors.length)] : c.color });
    // bolt on random parts until the car lands in the bracket or overshoots it
    let s = specsOf(car, c);
    for (let i = 0; i < 18 && s.pi <= top - BRACKET; i++) {
      const keys = partsFor(c),
        k = keys[Math.floor(rnd() * keys.length)];
      if (car.parts[k] >= 3) continue;
      car.parts[k]++;
      s = specsOf(car, c);
      if (s.pi > top) {
        car.parts[k]--;
        s = specsOf(car, c);
      }
    }
    if (!inBracket(s.pi, top)) continue;
    car.paid = partsCost(c.id, car.parts);
    const free = NAMES.filter((q) => !out.some((r) => r.name === q)),
      skill = Math.min(0.96, Math.max(0.15, 0.25 + ((top - 1100) / 1000) * 0.45 + (rnd() - 0.4) * 0.4));
    if (skill > 0.5) car.gearing.final = tuned(car, c);
    out.push({
      name: free[Math.floor(rnd() * free.length)],
      car,
      pi: s.pi,
      skill,
      // about one in three will put their car up
      pinks: rnd() < 0.35,
      // and each has their own idea of a big bet
      brings: round(purseOf(top) * (0.75 + (MONEY.most - 0.75) * rnd() ** 1.8), 50),
    });
  }
  return out.sort((a, b) => b.pi - a.pi);
}

/** The player's cars and money. Race mode drives the same cars; only cruise is open to every car in the game. */
export class DragGarage {
  constructor(data) {
    Object.assign(this, { cash: 5000, cars: [], active: '', xp: 0, wins: 0, losses: 0, best: {}, pending: null, cup: null, cups: {}, bosses: [] }, data);
    // cars saved before a part existed come without it
    for (const c of [...this.cars, this.pending?.rivalCar]) if (c) c.parts = { ...newCar(c.model).parts, ...c.parts };
  }
  static fresh(starters) {
    const g = new DragGarage();
    g.cars = starters.map((m) => newCar(m));
    g.active = g.cars[0].uid;
    return g;
  }
  get car() {
    return this.cars.find((c) => c.uid === this.active) || this.cars[0];
  }
  choose(uid) {
    if (this.cars.some((c) => c.uid === uid)) this.active = uid;
  }
  buy(model, price, color) {
    if (price > this.cash) return false;
    this.cash -= price;
    const c = newCar(model, color ? { color } : {});
    this.cars.push(c);
    this.active = c.uid;
    return true;
  }
  /** Enter a race on the road. The stake is paid at once, so leaving early loses it. */
  enter(stake) {
    if (stake > this.cash) return false;
    this.cash -= stake;
    return true;
  }
  /** Hand over what a race on the road paid, with experience and any bonus for a new level. */
  earn(cash, xp = 0) {
    const from = levelOf(this.xp).level;
    this.xp += xp;
    const level = levelOf(this.xp).level;
    let bonus = 0;
    for (let l = from + 1; l <= level; l++) bonus += l * XP.bonus;
    this.cash += cash + bonus;
    return { cash, xp, bonus, level, from };
  }
  /** What the dealer pays: a share of the list price, and of every part on the car. */
  sellPrice(car, list) {
    return round(MONEY.resale * list + MONEY.partsResale * partsValue(car), 50);
  }
  sell(uid, price) {
    if (this.cars.length < 2) return false;
    this.cars = this.cars.filter((c) => c.uid !== uid);
    this.cash += price;
    this.active = this.car.uid;
    return true;
  }
  /** Fit a level of a part. Going up costs each level in between; going back down is free and refunds nothing. */
  fit(car, k, lv) {
    const cost = this.fitCost(car, k, lv);
    if (cost > this.cash) return false;
    this.cash -= cost;
    car.paid = partsValue(car) + cost;
    car.parts[k] = lv;
    car.owned = { ...car.owned, [k]: Math.max(lv, car.owned?.[k] || 0) };
    return true;
  }
  /** Fit several parts at once, or none when the money is short. */
  fitAll(car, parts) {
    const l = Object.entries(parts);
    if (l.reduce((a, [k, lv]) => a + this.fitCost(car, k, lv), 0) > this.cash) return false;
    for (const [k, lv] of l) this.fit(car, k, lv);
    return true;
  }
  fitCost(car, k, lv) {
    const from = Math.max(car.parts[k], car.owned?.[k] || 0);
    return partPrices(car.model)[k].slice(from + 1, lv + 1).reduce((a, v) => a + v, 0);
  }
  /** Why a wager cannot be made, or '' when it can. */
  refuse(wager) {
    if (wager.cash > this.cash) return 'Not enough cash for this stake';
    return '';
  }
  /** Put the stake down. It stays recorded until settled, so walking away from a race loses it. */
  stake(wager, rivalCar) {
    if (this.refuse(wager)) return false;
    this.pending = { pink: !!wager.pink, cash: wager.cash, uid: this.car.uid, rivalCar };
    if (wager.free) Object.assign(this.pending, { free: true, prize: wager.prize, consolation: wager.consolation });
    if (wager.boss) Object.assign(this.pending, { boss: wager.boss, trophy: !!wager.trophy });
    return true;
  }
  /** Pay out, and add the experience. `run` says how the player's own run went; an abandoned race has none.
      A pink slip stake is the price of the race: it is gone either way, and a win brings the rival's whole CarData,
      parts, gearing, record and all. */
  settle(won, run = { finished: false, perfect: 0, top: 0, shifts: 0, pi: 0 }) {
    const p = this.pending;
    if (!p) return null;
    this.pending = null;
    const mine = this.cars.find((c) => c.uid === p.uid),
      out = {
        won,
        pink: p.pink,
        free: !!p.free,
        cash: 0,
        car: null,
        xp: xpFor(won, run),
        from: levelOf(this.xp).level,
        bonus: 0,
        // perfect shifts pay in every race that counts, won or lost, as long as the run was finished
        skill: (won || run.finished) && run.shifts ? run.shifts * shiftPay(run.pi) : 0,
      };
    this[won ? 'wins' : 'losses']++;
    if (mine) mine[won ? 'wins' : 'losses']++;
    if (p.pink) {
      out.cash = 0 - Math.min(p.cash, this.cash);
      this.cash += out.cash;
      if (won) this.cars.push((out.car = p.rivalCar));
    } else {
      if (p.free) out.cash = won ? p.prize : run.finished ? p.consolation : 0;
      else out.cash = won ? p.cash : 0 - Math.min(p.cash, this.cash);
      this.cash += out.cash;
      // a boss is beaten once; the last one's car comes with it
      if (p.boss && won && !this.bosses.includes(p.boss)) {
        this.bosses.push(p.boss);
        out.boss = p.boss;
        if (p.trophy) this.cars.push((out.car = p.rivalCar));
      }
    }
    this.xp += out.xp;
    out.level = levelOf(this.xp).level;
    for (let l = out.from + 1; l <= out.level; l++) out.bonus += l * XP.bonus;
    this.cash += out.bonus + out.skill;
    return out;
  }
  toJSON() {
    const { cash, xp, cars, active, wins, losses, best, pending, cup, cups, bosses } = this;
    return { cash, xp, cars, active, wins, losses, best, pending, cup, cups, bosses };
  }
}
