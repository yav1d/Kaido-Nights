// Rules and physics of drag mode, without a browser. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { BRANDS, CARS, fullName } from '../src/cars/specs.js';
import { rng } from '../src/engine/util.js';
import { DRIVETRAIN, driveOf } from '../src/drag/traction.js';
import { DragCar, STEP, QUARTER, TUNING, wheelForce, tyreForce, torqueAt, roadRpm } from '../src/drag/physics.js';
import { RaceManager, Driver, PHASE, cleanRun } from '../src/drag/race.js';
import {
  newCar,
  specsOf,
  PART_KEYS,
  bestPi,
  classUp,
  partsFor,
  partOf,
  SLEEPERS,
  RATING,
  GEARING,
  GEM,
} from '../src/drag/cardata.js';
import { balance, listPrice, partPrices, partsCost, SECOND, startPrice, VALUE, worthOf } from '../src/drag/prices.js';
import { BAND } from '../src/drag/band.js';
import { DIAL, Needle } from '../src/drag/dial.js';
import { held, makeGrid, roadChance, roadSpec } from '../src/drag/road.js';
import { CUPS, POINTS, cupPlace, cupPrizes, newCup, scoreCup, standings, unlocked } from '../src/drag/cup.js';
import { betsFor, missPay, passPay, potOf, potPrizes, regularPrizes } from '../src/drag/purse.js';
import { chance, levelFor, playerTimes, rivalTimes } from '../src/drag/odds.js';
import { CLASSES, classOf } from '../src/garage/filter.js';
import { BOSSES, bossCar, bossRefuses, bossWager, nextBoss } from '../src/drag/boss.js';
import {
  DragGarage,
  makeLobby,
  bracketOf,
  inBracket,
  BRACKET,
  MONEY,
  purseOf,
  stakes,
  agreed,
  offerOf,
  levelOf,
  freeRace,
  XP,
  shiftPay,
  partsValue,
  pinkStake,
  strip,
  stripFor,
} from '../src/drag/lobby.js';
const pool = CARS,
  electric = CARS.filter((c) => c.eng.ev),
  spec = (id) => CARS.find((c) => c.id === id),
  S = (id, o) => specsOf(newCar(id, o), spec(id)),
  mid = ([a, b]) => (a + b) / 2;
function run(s, { rpm = mid(new DragCar(s).zone), at = null, nos = 0, limit = 40 } = {}) {
  const c = new DragCar(s);
  c.rpm = rpm;
  c.launch();
  for (let i = 0; i < limit / STEP && !c.et && !c.blown; i++) {
    const when = at === null ? mid(c.shifts[c.gear - 1]) : at * s.redline;
    if (c.gear < s.gears.length && c.shiftT <= 0 && c.rpm >= when) c.shift(1);
    if (nos && c.gear >= nos) c.nitrous();
    c.step(STEP, 1);
  }
  return c;
}
const race = (o = {}) => {
  const d = new Driver(o.skill ?? 0.8, rng(o.seed ?? 3));
  d.react = o.react ?? 0.3;
  return new RaceManager(S(o.me || 'homura'), S(o.rival || 'homura'), d, rng(4));
};
const until = (m, f, limit = 60) => {
  for (let i = 0; i < limit / STEP && !f(m); i++) m.tick(STEP);
  assert.ok(f(m), 'condition not reached');
};
const toGreen = (m) => {
  m.gas = 1;
  until(m, () => m.phase === PHASE.RACING);
};

test('every car runs a believable quarter mile', () => {
  for (const c of pool) {
    const q = run(S(c.id));
    assert.ok(q.et > 7.5 && q.et < 17, `${c.id} ${q.et}`);
    assert.ok(q.time60 > 1.8 && q.time60 < q.et, `${c.id} 0-60 ${q.time60}`);
    assert.ok(q.trap <= q.top + 1e-6 && Number.isFinite(q.top));
  }
});
test('wheel force follows torque x gear x final drive x efficiency / radius', () => {
  const s = S('homura');
  const t = torqueAt(s.curve, 5000) * s.gears[1] * s.final * s.eff;
  assert.ok(Math.abs(wheelForce(s, 5000, 2) - t / s.radius) < 1e-9);
});
test('each gear runs out of revs: staying in first tops out and then blows the engine', () => {
  const s = S('homura'),
    c = new DragCar(s);
  c.rpm = mid(c.zone);
  c.launch();
  let hot = 0;
  for (let i = 0; i < 20 / STEP && !c.blown; i++) {
    if (c.rpm > s.redline * TUNING.hot) hot += STEP;
    c.step(STEP, 1);
  }
  assert.ok(c.blown);
  assert.ok(hot > 1.4 && hot < 2.1, 'hot for ' + hot);
  assert.ok(roadRpm(s, c.top, 1) < s.redline * 1.03);
});
test('perfect shifts beat early ones and late ones', () => {
  for (const id of ['homura', 'kodiak', 'cometa', 'kazan']) {
    const s = S(id),
      best = run(s).et;
    assert.ok(run(s, { at: 0.68 }).et > best + 0.1, id + ' early');
    assert.ok(run(s, { at: 0.99 }).et > best + 0.05, id + ' late');
  }
});
test('launching in the zone beats bogging down and spinning the tyres', () => {
  for (const id of ['homura', 'kodiak', 'raijin', 'warhawk']) {
    const s = S(id),
      best = run(s),
      bog = run(s, { rpm: s.idle }),
      spin = run(s, { rpm: s.redline * 0.95 });
    assert.equal(best.log.launch, 'perfect');
    assert.equal(bog.log.launch, 'bog');
    assert.equal(spin.log.launch, 'spin');
    assert.ok(bog.et > best.et + 0.1 && spin.et > best.et + 0.1, `${id} ${best.et} bog ${bog.et} spin ${spin.et}`);
  }
});
test('the tyres never push harder than they can hold, bar the kick of a perfect shift', () => {
  const s = S('hati'),
    c = new DragCar(s);
  c.rpm = mid(c.zone);
  c.launch();
  for (let i = 0; i < 2 / STEP; i++) {
    c.step(STEP, 1);
    assert.ok(c.acc * s.mass <= tyreForce(s, 9.81) + 1);
  }
});
test('nitrous helps, runs once and runs out', () => {
  const s = S('homura', { parts: { nos: 3 } }),
    c = run(s, { nos: 3 });
  assert.ok(c.et < run(S('homura'), { nos: 3 }).et);
  assert.ok(c.et < run(s).et - 0.05);
  assert.equal(c.nosLeft, 0);
  assert.equal(c.nitrous(), false);
});
test('results do not depend on the frame rate', () => {
  const go = (fps) => {
    const m = race();
    m.gas = 1;
    for (let i = 0; i < fps * 60 && !m.over; i++) {
      if (m.phase === PHASE.RACING) m.launchDown();
      m.update(1 / fps);
    }
    return m.result.rival.et;
  };
  assert.ok(Math.abs(go(30) - go(144)) < 0.02);
});
test('phases run in order with three ambers and a green', () => {
  const m = race(),
    seen = [];
  m.gas = 1;
  until(m, () => {
    seen.push(...m.events.splice(0).map((e) => e.type));
    return m.phase === PHASE.RACING;
  });
  assert.deepEqual(seen, ['staging', 'countdown', 'amber', 'amber', 'amber', 'green', 'racing']);
});
test('pressing launch before green is a foul and gives the rival the race', () => {
  const m = race();
  m.gas = 1;
  until(m, () => m.lights === 2);
  m.launchDown();
  assert.equal(m.phase, PHASE.FOUL);
  assert.equal(m.result.won, false);
  assert.ok(m.result.me.foul && m.result.me.rt < 0);
});
test('letting go of a held launch button before green is a foul too', () => {
  const m = race();
  until(m, () => m.phase === PHASE.STAGING);
  m.launchDown();
  until(m, () => m.lights === 1);
  assert.equal(m.over, false);
  m.launchUp();
  assert.equal(m.phase, PHASE.FOUL);
});
test('a rival can jump the lights and lose', () => {
  const m = race({ react: -0.1 });
  m.gas = 1;
  until(m, () => m.over);
  assert.equal(m.phase, PHASE.FOUL);
  assert.ok(m.result.won && m.result.rival.foul);
});
test('reaction time, elapsed time and the winner: first across the line, not lowest ET', () => {
  const m = race({ react: 0.25, skill: 1 });
  toGreen(m);
  until(m, () => m.clock >= 1.5);
  m.launchDown();
  until(m, () => {
    const c = m.me.car;
    if (c.launched && c.gear < 6 && c.rpm >= mid(c.shifts[c.gear - 1])) m.shift(1);
    return m.over;
  });
  const r = m.result;
  assert.equal(r.reason, PHASE.FINISH);
  assert.ok(Math.abs(r.me.rt - 1.5) < 0.01 && Math.abs(r.rival.rt - 0.25) < 0.01);
  assert.ok(r.me.total > r.rival.total && !r.won);
  for (const l of [r.me, r.rival]) assert.ok(l.time60 && l.trap && l.distance === QUARTER);
});
test('blowing the engine loses the race', () => {
  const m = race();
  toGreen(m);
  m.launchDown();
  until(m, () => m.over);
  assert.equal(m.phase, PHASE.BLOWN);
  assert.ok(m.result.me.blown && !m.result.won);
});
test('a driver who never leaves still gets a result', () => {
  const m = race();
  until(m, () => m.over, 90);
  assert.equal(m.result.won, false);
});
test('every part raises the rating, on every car', () => {
  for (const c of pool)
    for (const k of PART_KEYS)
      for (let l = 1; l < 4; l++) {
        const a = specsOf(newCar(c.id, { parts: { [k]: l - 1 } }), c).pi,
          b = specsOf(newCar(c.id, { parts: { [k]: l } }), c).pi;
        assert.ok(b > a, `${c.id} ${k} ${l}: ${a} -> ${b}`);
      }
});
test('lobbies only hold cars from their own bracket', () => {
  const r = rng(11);
  assert.equal(bracketOf(1650), 1650);
  assert.equal(bracketOf(1651), 1650 + BRACKET);
  const all = pool.map((c) => S(c.id).pi);
  for (let top = bracketOf(Math.min(...all)); top <= bracketOf(Math.max(...all)); top += BRACKET) {
    const l = makeLobby(top, pool, 4, r);
    assert.ok(l.length >= 1, 'empty lobby at ' + top);
    for (const q of l) assert.ok(inBracket(specsOf(q.car, spec(q.car.model)).pi, top));
  }
});
test('a pink slip costs 40% of the rival car in cash, won or lost, and never your own car', () => {
  const g = DragGarage.fresh(['kazan']),
    prize = newCar('homura', { parts: { engine: 2 } });
  prize.paid = partsCost('homura', prize.parts);
  const cash = pinkStake(prize),
    worth = listPrice('homura') + prize.paid,
    wager = { pink: true, cash };
  assert.ok(Math.abs(cash / worth - 0.4) < 0.001);
  g.cash = cash - 1;
  assert.ok(g.refuse(wager));
  assert.equal(g.stake(wager, prize), false);
  // lost: the money is gone, the only car stays
  g.cash = 2 * cash + 7;
  assert.ok(g.stake(wager, prize));
  let out = g.settle(false);
  assert.equal(out.cash, -cash);
  assert.ok(out.pink && !out.car && g.cars.length === 1);
  assert.equal(g.cash, cash + 7);
  // walking away from one that was saved is a loss too
  const left = new DragGarage(JSON.parse(JSON.stringify((g.stake(wager, prize), g))));
  left.settle(false);
  assert.equal(left.cash, 7);
  assert.equal(left.cars.length, 1);
  // won: the car comes with its parts, for the stake
  out = g.settle(true);
  assert.equal(out.car, prize);
  assert.equal(g.cash, 7);
  assert.ok(g.cars.length === 2 && g.cars[1].parts.engine === 2);
});
test('cash stakes, part prices and saving', () => {
  const g = DragGarage.fresh(['kazan', 'brisa']);
  g.stake({ cash: 400 }, null);
  const back = new DragGarage(JSON.parse(JSON.stringify(g)));
  const out = back.settle(false);
  assert.ok(!out.won && !out.pink && out.car === null && out.xp === 0);
  assert.equal(out.cash, -400);
  assert.equal(back.cash, 4600);
  assert.ok(back.fit(back.car, 'tires', 1));
  assert.equal(back.cash, 4600 - partPrices(back.car.model).tires[1]);
  assert.equal(back.fit(back.car, 'engine', 3), false);
  back.fit(back.car, 'tires', 0);
  assert.equal(back.fitCost(back.car, 'tires', 1), 0);
});
test('rivals drive cleanly at every skill', () => {
  for (const sk of [0, 0.5, 1]) {
    let blown = 0;
    for (let i = 0; i < 12; i++) {
      const c = pool[(i * 7) % pool.length],
        m = race({ rival: c.id, skill: sk, seed: i + 50 });
      m.settle(90);
      blown += m.result.rival.blown;
      assert.ok(m.result.rival.et > 7, c.id);
    }
    assert.equal(blown, 0);
  }
});

test('green runs from 92 to 95 percent of redline, wider only where the revs climb too fast to catch it', () => {
  for (const c of pool) {
    const s = S(c.id),
      z = new DragCar(s).shifts;
    for (const [a, b] of z) {
      assert.ok(Math.abs(b / s.redline - 0.95) < 1e-9 && a <= 0.92 * s.redline + 1e-6 && a > 0.85 * s.redline, c.id);
    }
    assert.ok(Math.abs(z.at(-1)[0] / s.redline - 0.92) < 1e-9, c.id + ' top gear');
  }
});
test('each shift zone gives its own result and only green pushes', () => {
  const s = S('homura');
  const at = (share) => {
    const c = new DragCar(s);
    c.launched = true;
    c.gear = 3;
    c.rpm = share * s.redline;
    return [c.shift(1), c.boostT > 0];
  };
  assert.deepEqual(at(0.8), ['early', false]);
  assert.deepEqual(at(0.87), ['good', false]);
  assert.deepEqual(at(0.935), ['perfect', true]);
  assert.deepEqual(at(0.97), ['late', false]);
});
test('only the driven wheels spin, and four driven wheels need far more revs to let go', () => {
  const peak = (id, share) => {
    const c = new DragCar(S(id));
    c.rpm = share * c.s.redline;
    c.launch();
    let f = 0,
      r = 0;
    for (let i = 0; i < 1.2 / STEP; i++) {
      c.step(STEP, 1);
      f = Math.max(f, c.traction.front);
      r = Math.max(r, c.traction.rear);
    }
    return [f, r];
  };
  assert.equal(driveOf(spec('koma')), DRIVETRAIN.FWD);
  const [ff, fr] = peak('oni', 0.95);
  assert.ok(ff > 0.4 && fr === 0, `front ${ff} ${fr}`);
  const [rf, rr] = peak('homura', 0.95);
  assert.ok(rf === 0 && rr > 0.4, `rear ${rf} ${rr}`);
  const awd = pool.find((c) => driveOf(c) === DRIVETRAIN.AWD).id,
    z = new DragCar(S(awd)).zone[1] / S(awd).redline;
  assert.deepEqual(peak(awd, z + 0.08), [0, 0]);
  const [af, ar] = peak(awd, 0.99);
  assert.ok(af > 0.1 && af === ar, `all ${af} ${ar}`);
});
test('wheel slip fades out once the car catches its wheels up', () => {
  const c = run(S('homura'), { rpm: S('homura').redline * 0.95 });
  assert.equal(c.traction.slip, 0);
});
test('no car comes with nitrous: it has to be bought', () => {
  for (const c of pool) {
    const s = S(c.id),
      d = run(s, { nos: 2 });
    assert.equal(s.nosTime, 0);
    assert.ok(d.et && !d.log.nos && !d.nosReady && !d.nitrous(), c.id);
    // and the first kit is worth having
    assert.ok(cleanRun(S(c.id, { parts: { nos: 1 } })).et < cleanRun(s).et, c.id);
  }
  const g = DragGarage.fresh(['kazan', 'brisa']);
  assert.ok(g.cars.every((c) => c.parts.nos === 0));
  assert.ok(g.fitCost(g.car, 'nos', 1) > 0);
});
test('nitrous stays locked in first gear for the first half second', () => {
  const c = new DragCar(S('homura', { parts: { nos: 1 } }));
  c.rpm = mid(c.zone);
  c.launch();
  assert.equal(c.nitrous(), false);
  for (let i = 0; i < 0.52 / STEP; i++) c.step(STEP, 1);
  assert.equal(c.gear, 1);
  assert.equal(c.nitrous(), true);
  assert.equal(c.nitrous(), false);
});
test('the finish is timed inside the step, so a few thousandths decide a race the same way every time', () => {
  // the same run cut into steps of very different length must cross at the same moment
  const cross = (dt) => {
    const c = new DragCar(S('homura'));
    c.x = QUARTER - 3.21;
    c.v = 61.7;
    c.acc = 0;
    while (!c.et) c.advance(dt);
    return c.et;
  };
  const t = 3.21 / 61.7;
  for (const dt of [1 / 500, 1 / 144, 1 / 60, 1 / 30]) assert.ok(Math.abs(cross(dt) - t) < 1e-9, 'dt ' + dt);
  // and reactions 3 ms apart stay 3 ms apart, though both fall inside one frame
  const rt = [0.2121, 0.2151].map((late) => {
    const m = race({ react: 0.4 });
    toGreen(m);
    until(m, () => m.clock >= 0.2);
    m.launchDown(late - m.clock);
    return m.me.rt;
  });
  assert.ok(Math.abs(rt[1] - rt[0] - 0.003) < 1e-9);
  const m = race({ react: 0.21234 });
  m.settle(60);
  assert.ok(Math.abs(m.result.rival.rt - 0.21234) < 1e-9);
});
test('the time slip carries every split, in order', () => {
  const c = run(S('homura'));
  assert.ok(c.ft60 > 1 && c.ft60 < c.time60 && c.time60 < c.et);
});
test('every car in the game has a rating, electric ones included', () => {
  for (const c of CARS) {
    const { pi } = specsOf(newCar(c.id), c);
    assert.ok(pi > 1000 && pi < 2300, `${c.id} ${pi}`);
  }
});

const market = () =>
  pool.map((c) => {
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
  });
test('no car costs more than one of a higher class unless it can be built into something better', () => {
  const m = market(),
    p = balance(m);
  for (const a of m) {
    assert.ok(VALUE[a.id] && p[a.id] > 0, a.id);
    for (const b of m)
      if (a.rank < b.rank && a.best <= b.best) assert.ok(p[a.id] < p[b.id], `${a.id} ${p[a.id]} ${b.id} ${p[b.id]}`);
  }
  assert.ok(CARS.every((c) => !c.cat || VALUE[c.id]) && Object.keys(VALUE).every((id) => CARS.some((c) => c.id === id)));
});
test('from class B up the dealer asks more, over three million for S and X, and C and D are left alone', () => {
  const m = market(),
    p = balance(m),
    cls = (c) => CLASSES[c.rank][0];
  for (const a of m) {
    const ask = listPrice(a.id);
    if ('DC'.includes(cls(a))) assert.equal(ask, p[a.id], a.id);
    else assert.ok(ask > p[a.id] * 1.5, a.id);
    if ('SX'.includes(cls(a))) assert.ok(ask > 3e6, `${a.id} ${ask}`);
    for (const b of m)
      if (a.rank < b.rank && a.best <= b.best) assert.ok(ask < listPrice(b.id), `${a.id} ${ask} ${b.id} ${listPrice(b.id)}`);
  }
});
test('a car costs what the real one does, or more when it is too quick for that', () => {
  const m = market(),
    p = balance(m),
    low = m.filter((c) => p[c.id] < c.value * 0.99);
  // only the never-dearer rule may take a price below that, and nothing quick is ever left cheap but the gem
  for (const c of m) {
    assert.ok(c.value >= VALUE[c.id] * 1000, c.id);
    if (low.includes(c))
      assert.ok(
        m.some((q) => q.rank > c.rank && q.best >= c.best && q.value < c.value),
        c.id,
      );
    if (c.id !== GEM.id) assert.ok(p[c.id] > worthOf(c.pi, c.best) * 0.6, `${c.id} ${p[c.id]}`);
  }
});
test('one ordinary car is a hidden gem: cheap, quicker than its rating, and able to reach the top class', () => {
  const c = spec(GEM.id),
    s = S(GEM.id),
    off = (q) => Math.log(cleanRun(S(q.id)).et) + S(q.id).pi / RATING.scale,
    same = pool.filter((q) => q.id !== GEM.id && S(q.id).drive === s.drive && !q.eng.ev);
  assert.ok(listPrice(GEM.id) <= VALUE[GEM.id] * 1100);
  assert.ok(off(c) < same.reduce((a, q) => a + off(q), 0) / same.length - 0.01);
  const near = pool.filter((q) => q.id !== GEM.id && listPrice(q.id) <= listPrice(GEM.id) * 1.2);
  assert.ok(near.every((q) => bestPi(q) < bestPi(c)) && classOf(bestPi(c)) === 'X');
});
test('every car has a brand and a name of its own', () => {
  assert.ok(pool.every((c) => c.brand && c.name && BRANDS.includes(c.brand)));
  assert.equal(new Set(pool.map(fullName)).size, pool.length);
});
test('the first car is a few wins away, and a car on offer cannot be sold on at a profit', () => {
  const p = Object.values(balance(market()));
  assert.ok((Math.min(...p) - new DragGarage().cash) / purseOf(1250) < 12);
  assert.ok(1 - MONEY.offer > MONEY.resale);
  const seen = new Set(Array.from({ length: 40 }, (_, i) => offerOf(pool, i)));
  assert.ok(seen.size > 10 && [...seen].every((id) => pool.some((c) => c.id === id)));
});
test('every car can be raised one class at a time as far as its parts go, and no further', () => {
  for (const c of pool) {
    const g = DragGarage.fresh([c.id]),
      order = CLASSES.map((k) => k[0]);
    g.cash = 1e7;
    for (let n = 0; ; n++) {
      assert.ok(n < 6, c.id);
      const pi = specsOf(g.car, c).pi,
        u = classUp(g.car, c, (k, l) => g.fitCost(g.car, k, l));
      if (!u) {
        assert.equal(classOf(pi), classOf(bestPi(c)), c.id);
        break;
      }
      assert.equal(order.indexOf(u.to), order.indexOf(classOf(pi)) + 1);
      const had = g.cash;
      assert.ok(g.fitAll(g.car, u.parts));
      assert.equal(had - g.cash, u.cost);
      assert.equal(classOf(specsOf(g.car, c).pi), u.to, c.id);
    }
  }
});
test('cars differ in how far they can go: a few sleepers, the rest a class or two, the fastest least', () => {
  const gain = (c) => bestPi(c) - S(c.id).pi,
    avg = (l) => l.reduce((a, c) => a + gain(c), 0) / l.length,
    deep = pool.filter((c) => SLEEPERS.has(c.id) || c.tune),
    rest = pool.filter((c) => !deep.includes(c)),
    top = rest.filter((c) => classOf(S(c.id).pi) === 'X');
  assert.ok(deep.length > 5 && deep.length < pool.length / 3);
  assert.ok(Math.min(...deep.map(gain)) > Math.max(...rest.map(gain)) + 100);
  assert.ok(deep.every((c) => classOf(bestPi(c)) === 'X'));
  assert.ok(rest.some((c) => classOf(bestPi(c)) !== 'X'));
  assert.ok(avg(top) < avg(rest.filter((c) => !top.includes(c))) - 80);
});
test('cars of the same rating are as quick as each other, whatever kind they are', () => {
  // log of the time a clean run takes, over what the rating promises
  const off = (c) => {
      const s = S(c.id);
      return Math.log(cleanRun(s).et) + s.pi / RATING.scale;
    },
    kinds = { ev: pool.filter((c) => c.eng.ev) };
  for (const d of ['AWD', 'RWD', 'FWD']) kinds[d] = pool.filter((c) => !c.eng.ev && S(c.id).drive === d);
  const means = Object.values(kinds).map((l) => l.reduce((a, c) => a + off(c), 0) / l.length);
  assert.ok(Math.max(...means) - Math.min(...means) < 0.025, means.join());
});
test('a low-rev car wins the start and a high-rev car wins the finish', () => {
  const c = spec('falke'),
    make = (id) => torqueAt(specsOf(newCar(id), { ...c, id }).curve, 0.3 * c.eng.red);
  assert.ok(make('warhawk') > make('falke') && make('falke') > make('fujin'));
  const end = (id) => torqueAt(specsOf(newCar(id), { ...c, id }).curve, 0.92 * c.eng.red);
  assert.ok(end('warhawk') < end('falke') && end('falke') < end('fujin'));
  assert.ok(Object.keys(BAND).every((id) => CARS.some((q) => q.id === id)));
});
test('a works build a car can no longer have is taken off and paid back', () => {
  const g = DragGarage.fresh(['bison']),
    car = g.car,
    c = spec('bison');
  car.parts.works = 2;
  const worth = partsValue(car),
    back = strip(car, c);
  assert.equal(car.parts.works, 0);
  assert.equal(back, worth);
  assert.equal(partsValue(car), 0);
  assert.equal(strip(car, c), 0);
});
test('parts cost more on faster and dearer cars, and where they gain more', () => {
  const full = (c) => Object.fromEntries(partsFor(c).map((k) => [k, 3])),
    pi = (c) => S(c.id).pi;
  for (const c of pool)
    for (const [k, p] of Object.entries(partPrices(c.id)))
      assert.ok(p.length === 4 && p[0] === 0 && p[1] > 0 && p[1] < p[2] && p[2] < p[3], `${c.id} ${k} ${p}`);
  // the same set of ordinary parts, class by class
  const plain = (c) => partsCost(c.id, { ...full(c), works: 0, transmission: 0 }),
    mean = CLASSES.map(([k]) => {
      const l = pool.filter((c) => classOf(pi(c)) === k).map(plain);
      return l.reduce((a, b) => a + b, 0) / l.length;
    });
  for (let i = 1; i < mean.length; i++) assert.ok(mean[i] > mean[i - 1] * 1.2, mean.join());
  // the Brisa's engine gains far more than the Koma's next to it, and tires do most for a car with power to spare
  assert.ok(partPrices('brisa').engine[3] > partPrices('koma').engine[3] * 1.8);
  assert.ok(partPrices('skoll').tires[3] > partPrices('orrery').tires[3] * 1.5);
});
test('the next class is never more than a fair number of wins away', () => {
  for (const c of pool) {
    const g = DragGarage.fresh([c.id]);
    g.cash = 1e9;
    for (let u; (u = classUp(g.car, c, (k, l) => g.fitCost(g.car, k, l))); g.fitAll(g.car, u.parts)) {
      const wins = u.cost / purseOf(specsOf(g.car, c).pi);
      assert.ok(wins > 0.5 && wins < 25, `${c.id} to ${u.to}: ${wins}`);
    }
  }
});
test('selling parts pays back a share of what was paid, never a profit', () => {
  const g = DragGarage.fresh(['kazan', 'orrery']),
    car = g.cars[1],
    base = 9000 + 4000 + 1400;
  // a car from an old save, fitted at the old flat prices
  car.parts.tires = 3;
  assert.equal(partsValue(car), base);
  g.cash = 1e7;
  const cost = g.fitCost(car, 'engine', 2);
  assert.ok(g.fit(car, 'engine', 2));
  assert.equal(partsValue(car), base + cost);
  g.fit(car, 'engine', 0);
  g.fit(car, 'engine', 2);
  assert.equal(partsValue(car), base + cost);
  assert.equal(new DragGarage(JSON.parse(JSON.stringify(g))).cars[1].paid, base + cost);
  assert.ok(g.sellPrice(car, listPrice('orrery')) < listPrice('orrery') + base + cost);
  for (const r of makeLobby(1650, pool, 4, rng(5))) assert.equal(partsValue(r.car), partsCost(r.car.model, r.car.parts));
});
test('a class up is all or nothing, and old saves gain the parts they lack', () => {
  const g = DragGarage.fresh(['koma']),
    u = classUp(g.car, spec('koma'), (k, l) => g.fitCost(g.car, k, l));
  g.cash = u.cost - 1;
  const was = JSON.stringify(g);
  assert.equal(g.fitAll(g.car, u.parts), false);
  assert.equal(JSON.stringify(g), was);
  const old = JSON.parse(was);
  delete old.cars[0].parts.works;
  assert.equal(new DragGarage(old).car.parts.works, 0);
});

test('stakes stay inside what both sides can cover', () => {
  for (const cash of [0, 90, 400, 2600, 1e6]) {
    const k = stakes(1500, cash);
    assert.ok(k.max <= cash && k.max <= purseOf(1500) * MONEY.most + 50);
    if (cash === 1e6) assert.ok(k.min < k.usual && k.usual < k.max);
    if (!cash) assert.ok(k.max < k.min);
  }
  assert.equal(agreed(900, { brings: 500 }), 500);
  assert.equal(agreed(300, { brings: 500 }), 300);
  for (const r of makeLobby(1500, pool, 4, rng(5))) assert.ok(r.brings >= purseOf(1500) * 0.7 && r.brings % 50 === 0);
});

test('a free race costs nothing and pays cash and experience', () => {
  const g = DragGarage.fresh(['kazan']),
    f = freeRace(1275);
  g.cash = 0;
  assert.ok(g.stake(f, null));
  assert.equal(g.settle(false).cash, 0); // walked away
  assert.equal(g.cash + g.xp, 0);
  g.stake(f, null);
  const lost = g.settle(false, { finished: true, perfect: 0, top: 1275 });
  assert.ok(lost.cash === f.consolation && lost.xp > 0);
  g.stake(f, null);
  const won = g.settle(true, { finished: true, perfect: 3, top: 1275 });
  assert.ok(won.cash === f.prize && won.xp > lost.xp && f.prize > f.consolation);
  assert.equal(g.cash, f.prize + f.consolation);
  // never a better deal than the usual bet, and it survives saving
  assert.ok(f.prize < purseOf(1275));
  assert.equal(new DragGarage(JSON.parse(JSON.stringify(g))).xp, g.xp);
});

test('levels take a little longer each time and pay a bonus once', () => {
  assert.equal(levelOf(0).level, 1);
  assert.equal(levelOf(XP.first - 1).level, 1);
  assert.equal(levelOf(XP.first).level, 2);
  let was = 0;
  for (let x = 0; x < 50000; x += 90) {
    const l = levelOf(x);
    assert.ok(l.level >= was && l.into >= 0 && l.into < l.need);
    was = l.level;
  }
  const g = DragGarage.fresh(['kazan']);
  g.xp = XP.first - 1;
  g.cash = 0;
  g.stake(freeRace(1200), null);
  const r = g.settle(true, { finished: true, perfect: 0, top: 1200 });
  assert.equal(r.level, 2);
  assert.equal(r.bonus, 2 * XP.bonus);
  assert.equal(g.cash, r.cash + r.bonus);
});

test('the time shown before buying is a clean run, and a full build always beats stock', () => {
  for (const c of pool) {
    const a = cleanRun(S(c.id)),
      b = cleanRun(S(c.id, { parts: Object.fromEntries(PART_KEYS.map((k) => [k, k === 'works' ? 0 : 3])) }));
    assert.ok(a.et > 7 && a.et < 17 && a.et <= run(S(c.id)).et + 0.02, `${c.id} ${a.et}`);
    assert.ok(b.et < a.et && b.trap > a.trap, `${c.id} ${a.et} ${b.et}`);
  }
});
test('after the launch the car drives itself forward: only gears and nitrous are left to the player', () => {
  const go = (id, gas, shift = true, o = {}) => {
    const d = new Driver(0.5, rng(3));
    d.react = 0.3;
    const m = new RaceManager(S(id, o), S(id), d, rng(4));
    toGreen(m);
    m.me.car.rpm = mid(m.me.car.zone);
    m.launchDown();
    m.gas = gas;
    while (!m.me.car.et && !m.over && m.clock < 60) {
      const c = m.me.car;
      if (shift && c.gear < c.s.gears.length && c.shiftT <= 0 && c.rpm >= mid(c.shifts[c.gear - 1])) m.shift(1);
      m.tick(STEP);
    }
    return m.me.car;
  };
  for (const c of pool) {
    // the gas button makes no difference once the car is away
    assert.ok(go(c.id, 0).et > 0, c.id);
    assert.equal(go(c.id, 0).et, go(c.id, 1).et);
    // geared so short that it runs out of gears, the engine still survives to the line
    assert.ok(!go(c.id, 0, true, { gearing: { final: 1.25, first: 1.25 } }).blown, c.id);
  }
  // but forgetting to shift still costs an engine
  assert.ok(go('homura', 0, false).blown);
});
test('electric cars race on one gear, and the launch decides the run', () => {
  assert.ok(electric.length >= 3);
  for (const c of electric) {
    const s = S(c.id),
      d = new DragCar(s),
      [a, b] = d.zone,
      best = run(s),
      weak = run(s, { rpm: a * 0.5 }),
      wild = run(s, { rpm: s.redline * 0.95 });
    assert.ok(s.ev && s.gears.length === 1 && s.idle === 0);
    assert.deepEqual(
      [best, weak, wild].map((q) => q.log.launch),
      ['perfect', 'bog', 'spin'],
      c.id,
    );
    assert.ok(weak.et > best.et + 0.15 && wild.et > best.et + 0.15, `${c.id} ${best.et} ${weak.et} ${wild.et}`);
    assert.ok(b < s.redline * 0.95 && !best.blown);
    // no gearbox to buy, and nothing named after an engine
    assert.ok(!partsFor(c).includes('transmission'));
    for (const k of partsFor(c))
      assert.doesNotMatch(
        JSON.stringify([partOf(c, k).name, partOf(c, k).levels.map((l) => l.name)]),
        /nitrous|exhaust|turbo|engine/i,
      );
    // a rival at the wheel of one gets to the end, and uses the boost it has
    const m = new RaceManager(S(c.id), S(c.id, { parts: { nos: 1 } }), new Driver(0.8, rng(6)), rng(4));
    m.driver.react = 0.2;
    toGreen(m);
    m.launchDown();
    until(m, () => m.rival.car.et || m.over);
    assert.ok(m.rival.car.et > 0 && !m.rival.car.blown && m.rival.car.nosLeft < S(c.id, { parts: { nos: 1 } }).nosTime, c.id);
  }
});
test('better tires widen the perfect launch and grip harder, on every car', () => {
  for (const c of pool) {
    let width = 0,
      grip = 0;
    for (const tires of [0, 1, 2, 3]) {
      const s = S(c.id, { parts: { tires } }),
        [a, b] = new DragCar(s).zone;
      assert.ok(b - a > width && s.grip > grip, c.id);
      assert.ok(a > s.idle && b < s.redline * 0.9, c.id);
      width = b - a;
      grip = s.grip;
    }
  }
  // the same revs that bog or spin on stock tires are perfect on slicks
  const [a, b] = new DragCar(S('homura')).zone,
    c = new DragCar(S('homura', { parts: { tires: 3 } }));
  c.rpm = c.zone[0] + 20;
  assert.ok(c.rpm < a || c.zone[1] > b);
  c.launch();
  assert.equal(c.log.launch, 'perfect');
});

test('perfect shifts pay by the rating of the car, win or lose', () => {
  assert.ok(shiftPay(1136) >= 5 && shiftPay(1136) < shiftPay(1500) && shiftPay(1500) < shiftPay(2039));
  // a bonus, never more than the race itself
  for (let pi = 1100; pi < 2100; pi += 100) assert.ok(shiftPay(pi) * 7 < purseOf(pi));
  const pay = (won, finished, wager = { cash: 100 }) => {
    const g = DragGarage.fresh(['kazan', 'brisa']);
    g.stake(wager, newCar('homura'));
    return g.settle(won, { finished, perfect: 3, shifts: 3, pi: 1500, top: 1500 }).skill;
  };
  assert.equal(pay(true, true), 3 * shiftPay(1500));
  assert.equal(pay(false, true), 3 * shiftPay(1500));
  assert.equal(pay(false, false), 0);
  assert.equal(pay(true, true, { pink: true, cash: 100 }), 3 * shiftPay(1500));
});
test('the color of a rival follows the car, the parts and the driver', () => {
  const s = S('bison'),
    me = playerTimes(s),
    at = (id, skill, o) => chance(me, rivalTimes(S(id, o), skill));
  // the same car is harder to beat with a better driver, and a faster car harder still
  assert.ok(at('bison', 0.2) > at('bison', 0.95));
  assert.equal(levelFor(at('koma', 0.5))[1], 'easy');
  assert.equal(levelFor(at('munja', 0.5))[1], 'hard');
  assert.ok(chance(playerTimes(S('bison', { parts: { tires: 3, weight: 3 } })), rivalTimes(s, 0.6)) > at('bison', 0.6));
  assert.deepEqual(
    [0, 0.39, 0.4, 0.64, 0.65, 1].map((p) => levelFor(p)[1]),
    ['hard', 'hard', 'even', 'even', 'easy', 'easy'],
  );
});
test('parts bought for the strip work on the road', () => {
  for (const c of pool) {
    const std = roadSpec(newCar(c.id), c);
    assert.ok(std.mass === c.mass && std.grip === c.grip && std.eng.kw === c.eng.kw && std.eng.tq === c.eng.tq, c.id);
    const full = roadSpec(newCar(c.id, { parts: Object.fromEntries(partsFor(c).map((k) => [k, 3])) }), c);
    assert.ok(full.eng.kw > c.eng.kw && full.mass < c.mass && full.grip > c.grip, c.id);
    assert.ok(full.nosStart <= 1 && full.nosPush > std.nosPush && full.shiftT <= std.shiftT && full.shiftT > 0, c.id);
  }
  // the gearing set up for the strip stays there
  const c = spec('bison');
  assert.deepEqual(roadSpec(newCar('bison', { gearing: { final: 1.25, first: 0.8 } }), c).eng, roadSpec(newCar('bison'), c).eng);
});
test('rivals on the road are different models close to the rating of the player', () => {
  const r = rng(4);
  for (const c of pool) {
    const { pi } = S(c.id),
      g = makeGrid(pi, pool, c.id, 5, r),
      off = g.map((q) => Math.abs(specsOf(q, held(spec(q.model), q.hold)).pi - pi)).sort((a, b) => a - b);
    assert.equal(new Set(g.map((q) => q.model)).size, 5);
    assert.ok(g.every((q) => q.model !== c.id));
    // only the slowest cars run short of equals
    assert.ok(off[2] <= (pi < 1150 ? 100 : 60) && off[4] < 230, `${c.id} ${pi} ${off}`);
  }
  // a beginner meets more than the same five
  const seen = new Set();
  for (let i = 0; i < 12; i++) for (const q of makeGrid(S('kazan').pi, pool, 'kazan', 5, r)) seen.add(q.model);
  assert.ok(seen.size >= 9, `${seen.size}`);
});
test('regular races pay every place, betting races only the first three, out of the stakes on the table', () => {
  const p = regularPrizes(1500, 7);
  assert.ok(p.length === 6 && p.every((v, i) => v > 0 && (!i || v < p[i - 1])));
  assert.ok(regularPrizes(1900, 7)[0] > p[0] && regularPrizes(1500, 8)[0] > p[0]);
  for (const stake of [50, 700, 12350]) {
    const b = potPrizes(stake);
    assert.ok(b[0] > b[1] && b[1] > b[2] && b[2] > stake && b[3] + b[4] + b[5] === 0);
    assert.ok(Math.abs(b.reduce((a, v) => a + v, 0) - 6 * stake) <= 2);
    // with five racers $2,000 each makes a pot of $10,000
    assert.ok(potOf(2000, 5) === 10000 && potPrizes(2000, 5).join() === '5000,3000,2000,0,0');
  }
  assert.deepEqual(betsFor(1500, 0), []);
  assert.ok(betsFor(1500, 5000).every(([, v]) => v > 0 && v <= 5000));
  // the stake goes when the race starts, and what is won comes on top
  const g = DragGarage.fresh(['kazan']),
    had = g.cash;
  assert.ok(!g.enter(had + 1) && g.enter(400));
  assert.equal(g.cash, had - 400);
  const out = g.earn(potPrizes(400)[0], 250);
  assert.equal(g.cash, had + 800 + out.bonus);
  assert.ok(out.level === 2 && out.bonus > 0);
});
test('cruise pays more for a chain, up to a limit, and little for just passing', () => {
  assert.ok(missPay(1500, 3, 40) > missPay(1500, 0, 40));
  assert.equal(missPay(1500, 8, 40), missPay(1500, 30, 40));
  assert.ok(passPay(1500) < missPay(1500, 0, 40) && missPay(1500, 0, 200) < purseOf(1500) * 0.02);
});
test('every grid has easy and hard drivers, and a better one is harder to beat', () => {
  const r = rng(9),
    n = { easy: 0, even: 0, hard: 0 };
  for (let i = 0; i < 40; i++) {
    const g = makeGrid(1500, pool, 'kazan', 5, r),
      by = [...g].sort((a, b) => a.skill - b.skill);
    assert.equal(new Set(g.map((q) => q.name)).size, 5);
    assert.ok(roadChance(1500, by[0]) > roadChance(1500, by[4]) + 0.2);
    for (const q of g) n[levelFor(roadChance(1500, q))[1]]++;
  }
  assert.ok(Math.min(n.easy, n.even, n.hard) >= 20, JSON.stringify(n));
});
test('a cup counts points over its races, pays the first three and opens the next one', () => {
  const g = DragGarage.fresh(['kazan']),
    cup = newCup('street', g.car, 1173, pool, rng(2)),
    prizes = cupPrizes('street', 1173);
  assert.ok(prizes[0] > prizes[1] && prizes[1] > prizes[2] && prizes.length === 3);
  let out = scoreCup(cup, [-1, 0, 1, 2, 3, 4]);
  assert.ok(out.gained === POINTS[0] && out.place === 1 && !out.over && out.prize === 0);
  // walking out of a race earns nothing, and the rivals still get theirs
  cup.racing = true;
  out = scoreCup(cup, [0, 1, 2, 3, 4]);
  assert.ok(out.gained === 0 && out.place === 3 && !cup.racing && cup.rivals[0].pts === 17);
  // the save keeps a cup under way
  g.cup = cup;
  const back = new DragGarage(JSON.parse(JSON.stringify(g)));
  assert.deepEqual(standings(back.cup), standings(cup));
  out = scoreCup(back.cup, [1, -1, 0, 2, 3, 4]);
  assert.ok(out.over && out.place === cupPlace(back.cup) && out.prize === prizes[out.place - 1]);
  assert.ok(unlocked('street') && !unlocked('hill') && !unlocked('hill', { street: 4 }) && unlocked('hill', { street: 3 }));
  assert.ok(!unlocked('kaido', { street: 1 }) && CUPS.every((c) => new Set(c.tracks).size === c.tracks.length));
});

test('cars up to class B race in the tunnel, quicker ones on the open strip', () => {
  assert.deepEqual(['D', 'C', 'B', 'A', 'S', 'X'].map(stripFor), ['flare', 'flare', 'flare', 'strip', 'strip', 'strip']);
});

test('bosses are met in order, in a car of their class or lower, and pay once', () => {
  const g = DragGarage.fresh(['kazan']),
    [first, second] = BOSSES;
  assert.equal(nextBoss(g.bosses), first);
  assert.equal(bossRefuses(first, g.bosses, 'D'), '');
  assert.equal(bossRefuses(first, g.bosses, 'C'), 'class');
  assert.equal(bossRefuses(second, g.bosses, 'D'), 'locked');
  for (const b of BOSSES) {
    const was = g.cash,
      cars = g.cars.length,
      go = (won) => (g.stake(bossWager(b, g.bosses), bossCar(b)), g.settle(won));
    assert.equal(bossRefuses(b, g.bosses, b.cls), '');
    // a loss costs nothing and changes nothing
    assert.equal(go(false).boss, undefined);
    assert.equal(g.cash, was);
    const out = go(true);
    assert.equal(out.boss, b.id);
    assert.equal(g.cars.length, cars + (b.trophy ? 1 : 0));
    if (!b.trophy) assert.ok(out.cash >= purseOf(b.pi) * 4);
    const again = go(true);
    assert.ok(!again.boss && !again.car && again.cash < purseOf(b.pi));
    assert.equal(g.cars.length, cars + (b.trophy ? 1 : 0));
  }
  const back = new DragGarage(JSON.parse(JSON.stringify(g)));
  assert.equal(nextBoss(back.bosses), undefined);
  // saves from before the bosses
  assert.deepEqual(new DragGarage({ cars: [newCar('kazan')] }).bosses, []);
});
test('each boss is of their class, and harder than the one before but fair', () => {
  const r = rng(11);
  let last = 1;
  for (const b of BOSSES) {
    const s = specsOf(bossCar(b), spec(b.car.model)),
      cap = CLASSES.find((k, i) => CLASSES[i - 1]?.[0] === b.cls)[1];
    assert.equal(s.pi, b.pi);
    assert.equal(classOf(s.pi), b.cls);
    const theirs = rivalTimes(s, b.skill),
      l = Array.from({ length: 6 }, () => makeLobby(cap - 25, pool, 4, r)).flat(),
      p = l.reduce((a, q) => a + chance(playerTimes(specsOf(q.car, spec(q.car.model))), theirs), 0) / l.length;
    assert.ok(p > 0.35 && p < 0.85, `${b.name}: ${p.toFixed(2)}`);
    assert.ok(p < last + 0.06, `${b.name} is easier than the one before: ${p.toFixed(2)}`);
    last = p;
  }
});

test('the nitrous trades time for power, holds the same push in all and leaves the rating alone', () => {
  const at = (nos, id = 'raijin') => S(id, { parts: { nos: 3 }, gearing: { nos } }),
    push = (s) => s.nosTime * (s.nosMul - 1),
    [long, hard] = GEARING.nos;
  assert.ok(at(long).nosTime > at(1).nosTime && at(1).nosTime > at(hard).nosTime);
  assert.ok(at(long).nosMul < at(1).nosMul && at(1).nosMul < at(hard).nosMul);
  for (const x of [long, hard]) {
    assert.ok(Math.abs(push(at(x)) - push(at(1))) < 1e-9);
    assert.equal(at(x).pi, at(1).pi);
  }
  // a car saved before this existed, and one without a bottle
  const old = newCar('raijin', { parts: { nos: 3 } });
  delete old.gearing.nos;
  assert.equal(specsOf(old, spec('raijin')).nosTime, at(1).nosTime);
  assert.equal(S('raijin', { gearing: { nos: hard } }).nosTime, 0);
  // neither end is the answer for every car
  const best = pool
    .filter((_, i) => i % 6 === 0)
    .map((c) => [long, 1, hard].map((x) => cleanRun(at(x, c.id)).et))
    .map((e) => e.indexOf(Math.min(...e)));
  assert.ok(new Set(best).size > 1, best.join());
});

test('the needle of the phone dial trembles only in the red, and is back before the next gear is in', () => {
  for (const [id, parts] of [
    ['raiden', {}],
    ['raiden', { transmission: 3 }],
  ]) {
    const c = new DragCar(S(id, { parts })),
      s = c.s,
      needle = new Needle();
    c.launched = true;
    c.v = 14;
    let shifts = 0,
      shook = 0,
      t = 0;
    while (shifts < 3 && t < 20) {
      c.step(STEP, 1);
      t += STEP;
      let n = needle.read(c, t * 1000);
      const red = c.rpm > s.redline * TUNING.over;
      if (!red) assert.equal(n.shake, 0);
      if (n.shake) shook++;
      assert.ok(Math.abs(n.shake) <= DIAL.shake + DIAL.more);
      if (c.shiftT <= 0 && c.rpm > s.redline * 0.97) {
        const from = n.rpm;
        c.shift(1);
        shifts++;
        n = needle.read(c, t * 1000);
        assert.ok(n.kick > 0.99 && Math.abs(n.rpm - from) < 1, 'the sweep starts where the needle was');
        let back = 0;
        for (const all = c.shiftT; c.shiftT > 0;) {
          c.step(STEP, 1);
          t += STEP;
          n = needle.read(c, t * 1000);
          if (!back && n.kick === 0) back = c.shiftT / all;
        }
        assert.ok(back > 0, `${id}: the needle was still moving when the gear was in`);
        assert.equal(Math.round(n.rpm), Math.round(c.rpm));
      }
    }
    assert.equal(shifts, 3);
    assert.ok(shook > 0);
  }
});
