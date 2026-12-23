/* How fast a corner can be taken on the roads that have real ones, and what being too fast costs. Tight corners forgive
   more than the tyres alone would: a car turned on its tail gets round a hairpin faster than one that only steers. How
   much more depends on the car, so grip counts most where the road is tightest.                                      */
const clamp = (x) => Math.min(1, Math.max(0, x)),
  mix = (a, b, t) => a + (b - a) * t;
const WIDE = 1 / 45, // curvature up to which a corner counts as open...
  TIGHT = 1 / 16; // ...and from which it is as tight as they get
export const SPARE = 5; // m/s² beyond the limit that never push a car wide...
const SPARE_TIGHT = 3; // ...and more in a hairpin
/** 0 on an open bend, 1 in a hairpin. */
export const tightness = (k) => clamp((Math.abs(k) - WIDE) / (TIGHT - WIDE));
/** What a car with this much grip holds here, as a multiple of what its tyres alone would. Grip pays more than its share
    on every bend, and most of all in a hairpin. */
export const turnIn = (k, grip) => Math.max(1.1, 1.15 * (grip / 1.2) ** 1.2) * mix(1, 2.1 * (grip / 1.2) ** 0.5, tightness(k));
/** Sideways hold in m/s² at speed v on a bend of curvature k. */
export const holdOf = (grip, v, k = 0) => grip * 9.81 * (1 + v * v * 0.00004) * 1.12 * turnIn(k, grip);
/** How far beyond saving a car is that slides at `over` m/s² more than it holds; below 0 it gets away with it. */
export const excess = (over, k) => over - SPARE - SPARE_TIGHT * tightness(k);
/** How fast a slide carries a car wide. At WENT it has crossed a lane, or met the barrier. However fast the car came in
    that takes a moment, in which it can still be saved. */
export const pushOf = (x) => (x > 0 ? Math.min(12, x * (1 + x / 8)) : -12);
export const WENT = 7;
/** Speed a sliding car sheds by itself, in m/s²: sticky tyres bite and pull it back, worn ones just slide on. */
export const scrub = (over, grip) => Math.min(over * 0.4, mix(6, 20, clamp((grip - 0.9) / 0.6)));
/** Share of the engine's push left in a slide: the car eases off by itself, so holding the gas in a corner is safe. */
export const ease = (over) => 1 - 0.9 * clamp(over / SPARE);
/** What happens if the driver of `c` stays off the brakes for the next `reach` metres: 0 it gets round, 1 it runs wide,
    2 it meets the barrier. `c` has s, lat, lane, v, push, acc and grip; `road` has bend(s, lat), along(s, lat),
    laneX(lane) and shut(s, from, to), true where a car cannot cross between those lanes.                             */
export function foresee(c, road, reach) {
  const dt = 1 / 30;
  let { s, lat, lane, v } = c,
    push = c.push || 0,
    wide = 0;
  const end = s + reach;
  for (let i = 0; i < 300 && s < end && v > 3; i++) {
    const k = road.bend(s, lat),
      over = Math.max(0, Math.abs(k) * v * v - holdOf(c.grip, v, k));
    v += (Math.max(0, c.acc || 0) * ease(over) - scrub(over, c.grip)) * dt;
    push = Math.max(0, push + pushOf(excess(over, k)) * dt);
    if (push >= WENT) {
      push = 0;
      const to = lane - Math.sign(k);
      if (road.shut(s, lane, to)) return 2;
      lane = to;
      wide = 1;
    }
    lat += (road.laneX(lane) - lat) * 0.1;
    s += (v * dt) / road.along(s, lat);
  }
  return wide;
}
/** Meeting the barrier: from a scrape for a car a little too fast (0) to a crash for one far too fast (1). `c` is the
    speed the corner could have been taken at. Either way it leaves slower than that, so braking for it always pays. */
export function barrier(v, c) {
  const bad = clamp((v / c - 1.2) / 0.5);
  return {
    bad,
    v: Math.min(v * mix(0.85, 0.6, bad), c * mix(0.8, 0.5, bad)),
    stun: mix(0.15, 0.5, bad),
    knock: mix(0.15, 0.45, bad),
  };
}
