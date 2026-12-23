import { clamp } from '../engine/util.js';
import { DragCar, STEP, QUARTER } from './physics.js';
/* Runs one race between two cars, from rolling up to the line to the time slip.

     rollin -> staging -> countdown -> racing -> finish
                              |           `----> blown  (an engine let go)
                              `----------------> foul   (someone left before green)

   The launch button works two ways. Hold it at the line and it holds the car: letting go launches. Or leave it alone
   and just press it: that launches too. Either one before green is a false start.                                */
export const PHASE = {
  ROLLIN: 'rollin',
  STAGING: 'staging',
  COUNTDOWN: 'countdown',
  RACING: 'racing',
  FINISH: 'finish',
  FOUL: 'foul',
  BLOWN: 'blown',
};
export const TREE = {
  roll: 2.4, // seconds to creep up to the line
  back: 7, // metres behind it at first
  settle: 1.2, // least time staged before the lights
  wait: 7, // most time spent waiting for the driver to touch the gas
  hold: [0.5, 1.3], // random pause before the first amber, so the green cannot be learnt
  amber: 0.5, // between lights
  patience: 9, // how long the race stays open for a car that is hopelessly behind
};

/** Plays the opponent through the same controls a person has. Skill runs from 0 to 1. */
export class Driver {
  constructor(skill, rnd = Math.random) {
    this.rnd = rnd;
    this.skill = clamp(skill);
    const n = 1 - this.skill;
    this.react = 0.17 + 0.34 * n * (0.4 + 0.6 * rnd()) + 0.05 * rnd();
    if (rnd() < 0.015 + 0.035 * n) this.react = -(0.02 + 0.12 * rnd()); // now and then they jump the lights
    this.aim = 0.5 + (rnd() - 0.5) * (0.5 + 2.4 * n); // where in the launch zone they hold the revs: 0 to 1 is inside
    this.nosAt = 2 + (rnd() < 0.3 + 0.3 * n ? 1 : 0); // the gear to use the bottle in
    this.newError();
  }
  newError() {
    this.err = (this.rnd() - 0.6) * 0.15 * (1.05 - this.skill);
  }
  throttle(car) {
    if (car.launched) return car.foot;
    const [a, b] = car.zone;
    return car.rpm < a + (b - a) * this.aim ? 1 : 0;
  }
  act(car) {
    if (!car.launched || car.blown) return;
    const s = car.s;
    if (car.gear < s.gears.length && car.shiftT <= 0 && car.spinT <= 0) {
      const [a, b] = car.shifts[car.gear - 1];
      if (car.rpm >= Math.min((a + b) / 2 + this.err * s.redline, s.redline * 0.99)) {
        car.shift(1);
        this.newError();
      }
    }
    // with a single gear there is only the clock to go by
    if ((s.gears.length < 2 ? car.t >= this.nosAt - 1 : car.gear >= this.nosAt) && car.shiftT <= 0 && car.nosReady) car.nitrous();
  }
}

/** A run without a mistake: perfect launch, perfect shifts, the bottle in whichever gear suits the car best. */
export function cleanRun(s) {
  const one = s.gears.length < 2, // a single gear: the bottle goes by the clock
    go = (nosAt) => {
      const car = new DragCar(s);
      car.rpm = (car.zone[0] + car.zone[1]) / 2;
      car.launch();
      while (!car.et && car.t < 40) {
        const z = car.shifts[car.gear - 1];
        if (car.shiftT <= 0 && car.spinT <= 0) {
          if (car.gear < s.gears.length && car.rpm >= (z[0] + z[1]) / 2) car.shift(1);
          else if ((one ? car.t : car.gear) >= nosAt && car.nosReady) car.nitrous();
        }
        car.step(STEP, car.foot);
      }
      return { et: car.et || 40, time60: car.time60, trap: car.trap, nosAt };
    };
  // a strong car has to wait for a high gear: any lower and the shot only spins the tires
  const from = !s.nosTime ? [2] : one ? [0.5, 1, 2, 3, 4] : s.gears.map((g, i) => i + 1).slice(1);
  return from.map(go).reduce((a, b) => (b.et < a.et ? b : a));
}

export class RaceManager {
  /** @param mine figures from specsOf(); @param theirs the same; @param driver a Driver */
  constructor(mine, theirs, driver, rnd = Math.random) {
    this.driver = driver;
    this.rnd = rnd;
    this.me = this.lane(mine);
    this.rival = this.lane(theirs);
    this.phase = PHASE.ROLLIN;
    this.t = 0; // time in this phase
    this.clock = 0; // time since green, negative before it
    this.lights = 0; // ambers lit so far, 4 for green
    this.gas = 0;
    this.held = false; // launch button is holding the car
    this.events = [];
    this.result = null;
    this.left = 0; // leftover time smaller than a step
    this.me.car.x = this.rival.car.x = -TREE.back;
  }
  lane(s) {
    return { car: new DragCar(s), rt: null, foul: false, done: 0 };
  }
  go(phase) {
    this.phase = phase;
    this.t = 0;
    this.events.push({ type: phase });
  }
  get over() {
    return this.result !== null;
  }
  /* ---- the driver's controls ---- */
  /** @param late seconds between the last update and the moment the button really moved */
  launchDown(late = 0) {
    if (this.over || this.me.car.launched) return;
    if (this.phase === PHASE.ROLLIN || this.phase === PHASE.STAGING) this.held = true;
    else if (!this.held) this.leave(this.me, late + this.left);
  }
  launchUp(late = 0) {
    if (!this.held) return;
    this.held = false;
    // letting go before the lights start only takes the car off hold
    if (this.phase === PHASE.COUNTDOWN || this.phase === PHASE.RACING) this.leave(this.me, late + this.left);
  }
  /** The gas pedal of the player's car: theirs up to the launch, after which the foot stays down by itself. */
  foot(car) {
    return car.launched ? car.foot : this.gas;
  }
  shift(d) {
    if (this.phase === PHASE.RACING && !this.me.car.et) return this.me.car.shift(d);
    return '';
  }
  nitrous() {
    return this.phase === PHASE.RACING && !this.me.car.et && this.me.car.nitrous();
  }
  /* ---- rules ---- */
  /** Reaction time counts from the exact moment of leaving, not from the frame or step that noticed it. */
  leave(who, late = 0) {
    if (this.over || who.car.launched) return;
    who.rt = this.clock + late;
    if (who.rt < 0) {
      who.foul = true;
      this.finish(who === this.me ? this.rival : this.me, PHASE.FOUL);
      return;
    }
    who.car.launch();
  }
  finish(winner, phase) {
    if (this.over) return;
    const slip = (l) => ({
      rt: l.rt,
      et: l.car.et || null,
      total: l.car.et ? l.rt + l.car.et : null,
      ft60: l.car.ft60 || null,
      time60: l.car.time60 || null,
      top: l.car.top,
      trap: l.car.trap || null,
      distance: Math.min(l.car.x, QUARTER),
      foul: l.foul,
      blown: l.car.blown,
      shifts: { ...l.car.log },
    });
    this.result = { won: winner === this.me, reason: phase, me: slip(this.me), rival: slip(this.rival) };
    this.go(phase);
  }
  /** Advance by a frame of any length. */
  update(dt) {
    this.left = Math.min(this.left + dt, 0.25);
    while (this.left >= STEP) {
      this.left -= STEP;
      this.tick(STEP);
    }
  }
  tick(dt) {
    this.t += dt;
    const { me, rival, driver } = this;
    if (this.phase === PHASE.ROLLIN) {
      // creep forward, easing to a stop with the nose on the line
      const k = clamp(this.t / TREE.roll),
        e = 1 - (1 - k) ** 2;
      for (const l of [me, rival]) {
        const x = -TREE.back * (1 - e);
        l.car.v = (x - l.car.x) / dt;
        l.car.x = x;
      }
      if (k >= 1) {
        for (const l of [me, rival]) l.car.x = l.car.v = 0;
        this.go(PHASE.STAGING);
      }
    }
    if (this.over) {
      for (const l of [me, rival]) if (l.car.launched) l.car.coast(dt);
      return;
    }
    if (this.phase === PHASE.STAGING) {
      if (this.gas > 0 || this.held) this.ready = true;
      if ((this.ready && this.t > TREE.settle) || this.t > TREE.wait) {
        this.hold = TREE.hold[0] + (TREE.hold[1] - TREE.hold[0]) * this.rnd();
        this.clock = -(this.hold + 3 * TREE.amber);
        this.go(PHASE.COUNTDOWN);
      }
    } else if (this.phase === PHASE.COUNTDOWN || this.phase === PHASE.RACING) {
      this.clock += dt;
      const n = clamp(Math.floor((this.clock + 3 * TREE.amber) / TREE.amber) + 1, 0, 4);
      if (n > this.lights) {
        this.lights = n;
        this.events.push({ type: n === 4 ? 'green' : 'amber', n });
        if (n === 4) this.go(PHASE.RACING);
      }
      if (this.clock >= driver.react) this.leave(rival, driver.react - this.clock);
      if (this.over) return;
      driver.act(rival.car);
    }
    for (const l of [me, rival]) {
      if (l.car.et) l.car.coast(dt);
      else l.car.step(dt, l === me ? this.foot(l.car) : driver.throttle(l.car));
      if (l.car.et && !l.done) {
        l.done = l.rt + l.car.et;
        this.events.push({ type: l === me ? 'meDone' : 'rivalDone' });
      }
    }
    this.judge();
  }
  judge() {
    const { me, rival } = this;
    // an engine that lets go ends that car's run on the spot, even at the line
    if (me.car.blown || rival.car.blown) return this.finish(me.car.blown ? rival : me, PHASE.BLOWN);
    if (this.phase !== PHASE.RACING) return;
    if (me.done && rival.done) return this.finish(me.done <= rival.done ? me : rival, PHASE.FINISH);
    // the winner is known: give the other car a while to post a time of its own
    const first = me.done || rival.done;
    if (first && this.clock > first + TREE.patience) this.finish(me.done ? me : rival, PHASE.FINISH);
  }
  /** Used by the tests, and to finish off a rival still running when the player wants the result. */
  settle(limit = 60) {
    for (let i = 0; i < limit / STEP && !this.over; i++) this.tick(STEP);
    return this.result;
  }
}
