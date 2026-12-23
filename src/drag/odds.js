import { DragCar, STEP } from './physics.js';
import { Driver, cleanRun } from './race.js';
import { rng } from '../engine/util.js';
/* How likely the player is to beat a rival. Both sides are run down the strip a few times with the mistakes they tend to
   make, and every one of the player's times is held against every one of the rival's. It knows what the rating leaves
   out: how good the other driver is, and how well both cars are geared.                                             */
const RUNS = 12,
  FOUL = 99; // longer than any run: a false start loses
/** The colors in the lobby: the least chance of winning, a class name and what it is called. */
export const LEVELS = [
  [0.65, 'easy', 'Easy'],
  [0.4, 'even', 'Even'],
  [0, 'hard', 'Hard'],
];
export const levelFor = (p) => LEVELS.find(([least]) => p >= least);

const normal = (r) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
/** The rival's times from green to the finish. */
export function rivalTimes(s, skill, n = RUNS) {
  const r = rng(7);
  return Array.from({ length: n }, () => {
    const d = new Driver(skill, r),
      car = new DragCar(s),
      [a, b] = car.zone;
    if (d.react < 0) return FOUL;
    car.rpm = a + (b - a) * d.aim;
    car.launch();
    while (!car.et && !car.blown && car.t < 40) {
      d.act(car);
      car.step(STEP, d.throttle(car));
    }
    return car.et ? d.react + car.et : FOUL;
  });
}
/** The times of an ordinary player, who launches and shifts a little off the mark. */
export function playerTimes(s, n = RUNS) {
  const r = rng(5),
    bottle = cleanRun(s).nosAt,
    one = s.gears.length < 2;
  return Array.from({ length: n }, () => {
    const car = new DragCar(s),
      react = Math.max(0.15, 0.32 + 0.07 * normal(r));
    car.rpm = (car.zone[0] + car.zone[1]) / 2 + 0.06 * normal(r) * s.redline;
    car.launch();
    let late = 0.08 * normal(r);
    while (!car.et && !car.blown && car.t < 40) {
      if (car.shiftT <= 0 && car.spinT <= 0) {
        const z = car.shifts[car.gear - 1],
          climb = (car.rpm * car.acc) / Math.max(car.v, 1);
        if (car.gear < s.gears.length && car.rpm >= Math.min((z[0] + z[1]) / 2 + late * Math.max(climb, 0), s.redline * 0.995)) {
          car.shift(1);
          late = 0.08 * normal(r);
        } else if ((one ? car.t : car.gear) >= bottle && car.nosReady) car.nitrous();
      }
      car.step(STEP, car.foot);
    }
    return car.et ? react + car.et : FOUL;
  });
}
/** The share of races the first set of times wins against the second, 0 to 1. */
export const chance = (mine, theirs) =>
  mine.reduce((a, m) => a + theirs.reduce((b, t) => b + (m < t ? 1 : m === t ? 0.5 : 0), 0), 0) / (mine.length * theirs.length);
