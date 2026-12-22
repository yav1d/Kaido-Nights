import { clamp, lerp, smooth, damp } from '../engine/util.js';
import { TRACTION, Traction, drivenShare } from './traction.js';
/* Straight-line car physics for the drag strip. No drawing and no DOM in here: a DragCar is given inputs and time and
   works out speed, revs and distance, so the player, the rivals and the tests all run on exactly the same car.

     wheel torque = engine torque(rpm) x gear ratio x final drive x transmission efficiency
     wheel force  = wheel torque / tyre radius, and never more than the tyres can hold
     acceleration = (wheel force - air drag x v^2 - rolling resistance) / mass (spinning parts included)             */
export const STEP = 1 / 500, // fixed physics step in seconds: results never depend on the frame rate
  QUARTER = 402.336, // a quarter mile in metres
  FT60 = 18.288, // sixty feet in metres
  MPH60 = 26.8224; // 60 mph in metres per second
const RPM = 60 / (2 * Math.PI), // rad/s to rpm
  G = 9.81;
export const TUNING = {
  limiter: 0.995, // share of redline where fuel is cut
  hot: 0.982, // above this the engine takes damage
  blow: 1.8, // seconds of that before it lets go
  cutTime: 0.07, // how long each fuel cut lasts
  prep: 1.12, // the strip is stickier than a road
  evBog: 0.25, // how quickly an electric car recovers from a weak launch, against 0.9 for an engine: it has no gears to win it back
  evRoom: 0.02, // how far past the zone its power can be before the tyres let go, as a share of full power
  evSlide: 0.55, // share of its pull left while they spin
  evSpin: 1.6, // and how much longer it spins its tyres after one with too much power
  launchHalf: 0.065, // half the width of the launch zone on stock tyres, as a share of redline
  good: 0.85, // the yellow zone starts at this share of redline: a clean shift
  perfect: 0.92, // the green zone: a perfect shift...
  over: 0.95, // ...up to here, where the red begins
  minGreen: 0.085, // the green zone never flashes past in less than this many seconds, so low gears stay fair
  boost: 0.08, // extra drive after a perfect shift
  boostTime: 0.4,
  nosGear: 2, // the nitrous is locked until this gear...
  nosAfter: 0.5, // ...or until this many seconds after the launch
  spin: 0.5, // seconds of wheelspin at the least once the tyres let go
  slide: 0.72, // share of grip left while they spin
};

/** Torque in Nm at an rpm, read off a curve of [rpm, Nm] points. */
export function torqueAt(curve, rpm) {
  if (rpm <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++)
    if (rpm <= curve[i][0]) {
      const [r0, t0] = curve[i - 1],
        [r1, t1] = curve[i];
      return lerp(t0, t1, (rpm - r0) / (r1 - r0));
    }
  return curve[curve.length - 1][1];
}
/** Engine revs at a road speed in a gear, with the clutch home. */
export const roadRpm = (s, v, gear) => (v / s.radius) * s.gears[gear - 1] * s.final * RPM;
/** Force at the tyres in newtons, before asking whether they can hold it. */
export const wheelForce = (s, rpm, gear) => (torqueAt(s.curve, rpm) * s.gears[gear - 1] * s.final * s.eff) / s.radius;
/** Most force the driven tyres can hold. Weight shifting back helps the rear wheels and robs the front ones. */
export const tyreForce = (s, acc = 0) => s.mass * G * s.grip * TUNING.prep * drivenShare(s.drive, acc / G);

/** The green zone of a gear as [from, to] in rpm. */
export function shiftZone(s, gear) {
  const r = TUNING.perfect * s.redline,
    f = Math.min(wheelForce(s, r, gear), tyreForce(s, 5)),
    // how fast the revs climb there
    rate = (f / s.mass / s.radius) * s.gears[gear - 1] * s.final * RPM,
    end = TUNING.over * s.redline;
  return [Math.max(Math.min(r, end - rate * TUNING.minGreen), (TUNING.good + 0.02) * s.redline), end];
}
/**
 * Launch zone: the revs that bring first gear up to the edge of grip, and no further. An electric car does not rev at the
 * line. Its needle is the share of power held ready, on the same scale, and the zone is the share its tyres can take.
 */
export function launchZone(s) {
  const grip = tyreForce(s, 5);
  let c = 0.64;
  if (s.ev) c = clamp(grip / wheelForce(s, 0, 1), 0.4, 0.78);
  else
    for (let k = 0.36; k < 0.64; k += 0.005)
      if (wheelForce(s, k * s.redline, 1) >= grip) {
        c = k;
        break;
      }
  // stickier tyres forgive more on both sides
  const half = TUNING.launchHalf * (s.launchRoom || 1);
  return [(c - half) * s.redline, (c + half) * s.redline];
}

export class DragCar {
  /** @param s figures from specsOf() in cardata.js */
  constructor(s) {
    this.s = s;
    this.zone = launchZone(s);
    this.shifts = s.gears.map((_, i) => shiftZone(s, i + 1));
    this.gear = 1;
    this.rpm = s.idle;
    this.x = 0; // metres from the start line
    this.v = 0;
    this.acc = 0;
    this.throttle = 0;
    this.launched = false;
    this.shiftT = 0; // time left in a gear change
    this.boostT = 0; // time left of the push after a perfect shift
    this.spinT = 0; // time left of wheelspin
    this.cutT = 0; // time left of a fuel cut
    this.clutch = 0; // revs the slipping clutch holds just after launch
    this.bog = 0; // how badly a launch below the zone has bogged down, fading out
    this.stress = 0; // seconds spent at the limiter; hidden from the driver but for the smoke
    this.blown = false;
    this.nosLeft = s.nosTime;
    this.nosOn = false;
    this.traction = new Traction(s);
    this.t = 0; // seconds since the launch
    this.ft60 = 0; // sixty-foot time
    this.time60 = 0; // zero to 60 mph
    this.top = 0;
    this.et = 0; // elapsed time over the quarter, once done
    this.trap = 0; // speed across the finish line
    this.events = []; // things that just happened, for sound and messages; whoever reads them empties it
    this.log = { perfect: 0, good: 0, early: 0, late: 0, launch: '' };
  }
  /** Drop the clutch. How the car leaves depends on the revs at this moment. */
  launch() {
    if (this.launched || this.blown) return;
    const [a, b] = this.zone,
      r = this.rpm,
      red = this.s.redline;
    this.launched = true;
    this.clutch = clamp(r, this.s.idle, b);
    let q = 'perfect';
    if (r > b) {
      const past = (r - b) / red - (this.s.ev ? TUNING.evRoom : TRACTION.launchRoom[this.s.drive]);
      q = past > 0 ? 'spin' : 'good';
      if (past > 0) this.spinT = (TUNING.spin + past * 1.6) * TRACTION.spinTime[this.s.drive];
    } else if (r < a) {
      q = 'bog';
      this.bog = clamp((a - r) / (a - this.s.idle), 0.15, 1);
    }
    if (this.s.ev) {
      // the needle showed power, not revs: the motor starts from a standstill
      this.rpm = this.clutch = 0;
      this.spinT *= TUNING.evSpin;
    }
    this.log.launch = q;
    this.events.push({ type: 'launch', q });
  }
  /** Paddle: +1 up, -1 down. Returns the quality of an upshift. */
  shift(d) {
    const s = this.s,
      n = this.gear + d;
    if (!this.launched || this.blown || this.shiftT > 0 || n < 1 || n > s.gears.length) return '';
    if (d < 0) {
      // refuse a downshift that would throw the engine far past its redline
      if (roadRpm(s, this.v, n) > s.redline * 1.02) {
        this.events.push({ type: 'refused' });
        return '';
      }
      this.gear = n;
      this.shiftT = s.shiftTime;
      this.events.push({ type: 'down' });
      return 'down';
    }
    const [a, b] = this.shifts[this.gear - 1],
      q =
        this.rpm >= a && this.rpm <= b
          ? 'perfect'
          : this.rpm > b
            ? 'late'
            : this.rpm >= TUNING.good * s.redline
              ? 'good'
              : 'early';
    const revs = this.rpm / s.redline;
    this.gear = n;
    this.shiftT = s.shiftTime * { perfect: 0.5, good: 1, early: 1.25, late: 1.35 }[q];
    this.boostT = q === 'perfect' ? TUNING.boostTime + this.shiftT : 0;
    this.log[q]++;
    this.events.push({ type: 'shift', q, revs });
    return q;
  }
  /** Locked for the first moments, so the shot cannot be wasted on wheelspin in first gear. */
  get nosReady() {
    return (
      this.launched &&
      !this.blown &&
      !this.nosOn &&
      this.nosLeft > 0 &&
      (this.gear >= TUNING.nosGear || this.t >= TUNING.nosAfter)
    );
  }
  /** Fire the nitrous. One bottle, one shot: it runs until it is empty. */
  nitrous() {
    if (!this.nosReady) return false;
    this.nosOn = true;
    this.events.push({ type: 'nos' });
    // all that torque in a low gear is more than the tyres can take
    if (wheelForce(this.s, this.rpm, this.gear) * this.s.nosMul > tyreForce(this.s, this.acc) * 1.25)
      this.spinT = TUNING.spin * TRACTION.spinTime[this.s.drive];
    return true;
  }
  /**
   * The gas once the car is away: flat out. Out of gears, it eases off just short of the limiter, since there is nothing
   * left that could save the engine.
   */
  get foot() {
    return this.gear >= this.s.gears.length && this.rpm >= this.s.redline * (TUNING.hot - 0.005) ? 0 : 1;
  }
  /** One fixed step. */
  step(dt, throttle) {
    const s = this.s,
      red = s.redline;
    this.throttle = this.blown ? 0 : throttle;
    this.boostT = Math.max(0, this.boostT - dt);
    this.cutT = Math.max(0, this.cutT - dt);
    const shifting = this.shiftT > 0;
    this.shiftT = Math.max(0, this.shiftT - dt);
    if (this.nosOn && (this.nosLeft -= dt) <= 0) {
      this.nosLeft = 0;
      this.nosOn = false;
    }
    if (!this.launched) this.free(dt);
    else this.drive(dt, shifting);
    this.heat(dt);
    // the limiter: fuel off for a moment, so the needle bounces
    if (this.rpm >= red * TUNING.limiter && this.cutT <= 0 && !this.blown) {
      this.cutT = TUNING.cutTime;
      this.rpm = red * TUNING.limiter;
      this.events.push({ type: 'limiter' });
    }
  }
  /** Standing at the line, clutch in: the pedal only spins the engine. */
  free(dt) {
    const s = this.s;
    if (this.blown) this.rpm = damp(this.rpm, 0, 3, dt);
    else if (this.throttle > 0 && this.cutT <= 0)
      this.rpm += s.redline * (1.25 - 0.45 * (this.rpm / s.redline)) * this.throttle * dt;
    else this.rpm = Math.max(s.idle, this.rpm - s.redline * (this.cutT > 0 ? 0.9 : 0.62) * dt);
  }
  drive(dt, shifting) {
    const s = this.s,
      v = this.v,
      road = roadRpm(s, v, this.gear),
      th = this.throttle,
      power = th > 0 && !shifting && this.cutT <= 0 && !this.blown;
    // revs: with the clutch home they follow the road; before that the clutch, or the spinning tyres, set them
    this.clutch = Math.max(0, this.clutch - s.redline * 0.16 * dt);
    this.bog = Math.max(0, this.bog - dt * (s.ev ? TUNING.evBog : 0.9));
    if (this.spinT > 0 && power) this.rpm = Math.min(s.redline * 1.01, this.rpm + s.redline * 0.55 * dt);
    else {
      const held = this.gear === 1 && th > 0 ? this.clutch : 0;
      this.rpm = this.blown
        ? damp(this.rpm, 0, 3, dt)
        : damp(this.rpm, Math.max(road, held, s.idle), this.spinT > 0 ? 8 : 38, dt);
    }
    this.spinT = Math.max(0, this.spinT - dt);
    let f = 0,
      want = 0,
      hold = tyreForce(s, this.acc);
    if (power) {
      f = wheelForce(s, this.rpm, this.gear) * th;
      if (this.nosOn) f *= s.nosMul;
      if (this.boostT > 0) f *= 1 + TUNING.boost;
      const weak = 1 - 0.62 * this.bog;
      if (!s.ev) f *= weak;
      want = f;
      f =
        this.spinT > 0
          ? Math.min(f * (s.ev ? TUNING.evSlide : 1), hold * (s.ev ? TUNING.evSlide : TUNING.slide))
          : Math.min(f, hold);
      // an electric car has torque to spare, so there it comes off what reaches the road
      if (s.ev) f *= weak;
    }
    this.traction.update(dt, {
      wheelV: (this.rpm / RPM / (s.gears[this.gear - 1] * s.final)) * s.radius,
      v,
      want,
      hold,
      loose: this.spinT > 0,
    });
    // engine braking off the gas
    const drag = s.drag * v * v + s.mass * G * 0.012 + (th <= 0 && v > 1 ? s.mass * (0.5 + 0.35 * (this.rpm / s.redline)) : 0),
      spinning = 1.04 + 0.0022 * (s.gears[this.gear - 1] * s.final) ** 2;
    this.acc = (f - (v > 0 || f > drag ? drag : f)) / (s.mass * spinning);
    this.advance(dt);
  }
  /** Move, and time each mark to where it falls inside the step, by straight-line interpolation between the two ends. */
  advance(dt) {
    const v0 = this.v,
      x0 = this.x,
      v1 = Math.max(0, v0 + this.acc * dt),
      x1 = x0 + ((v0 + v1) / 2) * dt;
    if (!this.time60 && v1 >= MPH60) this.time60 = this.t + dt * ((MPH60 - v0) / (v1 - v0));
    if (!this.ft60 && x1 >= FT60) this.ft60 = this.t + dt * ((FT60 - x0) / (x1 - x0));
    if (!this.et && x1 >= QUARTER) {
      const k = (QUARTER - x0) / (x1 - x0);
      this.et = this.t + dt * k;
      this.trap = lerp(v0, v1, k);
      this.top = Math.max(this.top, this.trap);
    }
    if (!this.et) this.top = Math.max(this.top, v1);
    this.v = v1;
    this.x = x1;
    this.t += dt;
  }
  /** Every moment on the limiter wears the engine; time below it lets it recover. */
  heat(dt) {
    if (this.blown || this.et) return;
    const hot = this.rpm >= this.s.redline * TUNING.hot || this.cutT > 0;
    // revving at the line has no load on it, so it is far kinder
    this.stress = Math.max(0, this.stress + (hot ? dt * (this.launched ? 1 : 0.3) : -dt * 0.5));
    if (this.stress >= TUNING.blow) {
      this.blown = true;
      this.nosOn = false;
      this.events.push({ type: 'blown' });
    }
  }
  /** Rolling out past the finish: brakes on, no more timing. */
  coast(dt) {
    this.throttle = 0;
    this.nosOn = false;
    this.spinT = this.boostT = 0;
    this.traction.update(dt, { wheelV: 0, v: this.v, want: 0, hold: 1, loose: false });
    this.acc = -5.5;
    this.v = Math.max(0, this.v + this.acc * dt);
    this.x += this.v * dt;
    while (this.gear > 1 && roadRpm(this.s, this.v, this.gear) < this.s.redline * 0.35) this.gear--;
    this.rpm = this.blown
      ? damp(this.rpm, 0, 3, dt)
      : damp(this.rpm, Math.max(this.s.idle, roadRpm(this.s, this.v, this.gear)), 12, dt);
  }
}
/** How strongly the engine pulls at a share of its redline, 0 to 1. */
export const curveShape = (r, turbo) => (turbo ? 0.36 + 0.64 * smooth(0.14, 0.44, r) : 0.62 + 0.38 * smooth(0.12, 0.6, r));
