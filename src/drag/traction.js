import { clamp, damp } from '../engine/util.js';
/* Which wheels are driven, how much they can hold, and how hard they are spinning.

     wheel speed = engine rpm / (gear x final drive) x tyre radius
     slip        = (wheel speed - car speed) / wheel speed, 0 rolling cleanly to 1 spinning on the spot

   Traction keeps one figure for each axle. The smoke, the tyre marks and the spinning rims all read it.          */
export const DRIVETRAIN = { FWD: 'FWD', RWD: 'RWD', AWD: 'AWD' };
export const DRIVE_NAME = { FWD: 'front-wheel drive', RWD: 'rear-wheel drive', AWD: 'all-wheel drive' };
/** A car's drivetrain from its entry in specs.js: `awd: 1`, `fwd: 1`, or neither for rear-wheel drive. */
export const driveOf = (c) => (c.awd ? DRIVETRAIN.AWD : c.fwd ? DRIVETRAIN.FWD : DRIVETRAIN.RWD);

export const TRACTION = {
  // share of the car's weight on the driven wheels standing still, and what a full g of acceleration adds to it
  share: { FWD: [0.72, -0.1], RWD: [0.68, 0.16], AWD: [1, 0] },
  launchRoom: { FWD: 0, RWD: 0, AWD: 0.16 }, // how far past the launch zone the clutch can drop before the tyres let go
  spinTime: { FWD: 1.3, RWD: 1, AWD: 0.55 }, // how long they then spin, against a rear-driven car
  smoke: { FWD: 1.15, RWD: 1, AWD: 0.55 }, // and how thickly they smoke
  gripThreshold: 0.8, // grip left, as a share of what the engine asks for, below which the tyres let go visibly
  fade: 7, // how quickly slip dies away once the car catches its wheels up, per second
};
/** Share of the car's weight pressing on the driven wheels at an acceleration in g. */
export const drivenShare = (drive, g = 0) => {
  const [a, b] = TRACTION.share[drive];
  return a + b * clamp(g);
};

export class Traction {
  constructor(s) {
    this.s = s;
    this.slip = 0;
    this.grip = 1; // grip available for each newton asked for; 1 or more means the tyres hold
    this.front = this.rear = 0;
  }
  /**
   * @param wheelV speed of the tyre's tread in m/s, from the revs
   * @param v      speed of the car
   * @param want   force the engine asks for, in newtons
   * @param hold   force the tyres can hold
   * @param loose  the tyres have broken away
   */
  update(dt, { wheelV, v, want, hold, loose }) {
    this.grip = want > 0 ? hold / want : 9;
    let to = 0;
    if (loose && this.grip < 1 / TRACTION.gripThreshold) to = clamp((wheelV - v) / Math.max(wheelV, 3));
    // right at the edge the tyres only scrabble; four driven ones do not even do that
    else if (want > 0 && this.grip < TRACTION.gripThreshold && this.s.drive !== DRIVETRAIN.AWD)
      to = clamp((TRACTION.gripThreshold - this.grip) * 0.7, 0, 0.22) * clamp(1 - v / 22);
    this.slip = to > this.slip ? damp(this.slip, to, 30, dt) : damp(this.slip, to, TRACTION.fade, dt);
    if (this.slip < 0.004) this.slip = 0;
    const d = this.s.drive;
    this.front = d === DRIVETRAIN.RWD ? 0 : this.slip;
    this.rear = d === DRIVETRAIN.FWD ? 0 : this.slip;
  }
}
