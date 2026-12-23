/* Roads laid out corner by corner. A course is a list of straights and bends; bends turn right with positive degrees.
   The heading never goes beyond 90 degrees to either side of where the course is going, so it cannot cross itself:
   two legs of a switchback lie side by side, two radii apart.                                                       */
const RAD = Math.PI / 180;
export const DS = 2; // metres between samples of the road
const bend = (kind, deg, parts) => ({ kind, deg, parts });
export const straight = (len) => ({ kind: 'straight', len });
/** A tight turn back the way you came. */
export const hairpin = (deg, r) => bend('hairpin', deg, [[1, r, r]]);
/** A long bend of one radius. */
export const sweeper = (deg, r) => bend('sweeper', deg, [[1, r, r]]);
/** Starts tight at `r0` and opens up to `r1`. */
export const opening = (deg, r0, r1) => bend('opening', deg, [[1, r0, r1]]);
/** Starts wide at `r0` and tightens to `r1`. */
export const closing = (deg, r0, r1) => bend('closing', deg, [[1, r0, r1]]);
/** Bends of different radius turning the same way, driven as one. */
export const compound = (deg, ...rs) => bend('compound', deg, rs.map((r) => [1 / rs.length, r, r]));
/** Two bends in opposite directions, coming out the way it went in. */
export const esses = (deg, r) => [bend('s-bend', deg, [[1, r, r]]), bend('s-bend', -deg, [[1, r, r]])];
/** Scenery along these parts. */
export const zone = (name, ...els) => els.flat(9).map((e) => ({ ...e, zone: name }));
/** How steeply these parts climb. */
export const climb = (grade, ...els) => els.flat(9).map((e) => ({ ...e, grade }));
/** The road splits in two over these parts and joins again. `left` and `right` say how far each half moves away from the
    middle: [share of the length, metres sideways, metres up]. `signs` names them.                                      */
export const fork = (spec, ...els) => {
  const l = els.flat(9);
  return l.map((e, i) => ({ ...e, forkIn: i ? 0 : spec, forkOut: i === l.length - 1 }));
};

const flat = (f) => [
  f * f * f * (f * (f * 6 - 15) + 10), // smooth to the second derivative, so the road has no kinks
  30 * f * f * (f - 1) ** 2,
  60 * f * (f - 1) * (2 * f - 1),
];
/** Where one half of a fork is at `m` metres into it: sideways x and up y, with their slopes. */
function branch(knots, len, m, o) {
  let i = 0;
  while (i < knots.length - 2 && knots[i + 1][0] * len <= m) i++;
  const [a, xa, ya] = knots[i],
    [b, xb, yb] = knots[i + 1],
    l = (b - a) * len,
    [q, d, c] = flat(Math.min(1, Math.max(0, (m - a * len) / l)));
  o.x = xa + (xb - xa) * q;
  o.dx = ((xb - xa) * d) / l;
  o.ddx = ((xb - xa) * c) / (l * l);
  o.y = ya + (yb - ya) * q;
  o.dy = ((yb - ya) * d) / l;
  return o;
}
export const WALL = 1.5; // from the lane line in the middle of a fork to the wall that divides it

const cache = new WeakMap();
/** Work a course out: heading h, curvature k and height y every DS metres of one lap, and what lies where. */
export function layOut(course) {
  if (cache.has(course)) return cache.get(course);
  const els = course.flat(9),
    knots = [[0, 0]], // curvature is linear between these
    list = [];
  let s = 0;
  const to = (len, k) => knots.push([(s += len), k]);
  for (const e of els) {
    const a = s;
    if (e.parts) {
      const A = Math.abs(e.deg) * RAD,
        sg = Math.sign(e.deg),
        // the wheel is turned over this distance
        ease = (r) => Math.min(60, Math.max(7, r * 0.4), A * r * 0.45),
        P = e.parts,
        r0 = P[0][1],
        r1 = P[P.length - 1][2];
      let ramps = ease(r0) / 2 / r0 + ease(r1) / 2 / r1;
      const joint = (i) => ease(Math.min(P[i - 1][2], P[i][1]));
      for (let i = 1; i < P.length; i++) ramps += (joint(i) * (1 / P[i - 1][2] + 1 / P[i][1])) / 2;
      const left = A - ramps;
      if (left <= 0) throw Error(`${e.kind} of ${e.deg} is too short for its radius`);
      P.forEach(([share, ra, rb], i) => {
        to(i ? joint(i) : ease(ra), sg / ra);
        to((left * share) / ((1 / ra + 1 / rb) / 2), sg / rb);
      });
      to(ease(r1), 0);
    } else to(e.len, 0);
    list.push({ ...e, a, b: s });
  }
  // a lap is a whole number of 200 m pieces, so the scenery repeats with it
  const len = Math.ceil(s / 200) * 200,
    n = len / DS,
    h = new Float64Array(n),
    k = new Float64Array(n),
    y = new Float64Array(n);
  knots.push([len, 0]);
  list[list.length - 1].b = len;
  let i = 0,
    H = 0;
  for (let j = 0; j < n; j++) {
    const m = j * DS;
    while (i < knots.length - 2 && knots[i + 1][0] <= m) {
      H += ((knots[i][1] + knots[i + 1][1]) / 2) * (knots[i + 1][0] - knots[i][0]);
      i++;
    }
    const [a, ka] = knots[i],
      [b, kb] = knots[i + 1],
      f = b > a ? (m - a) / (b - a) : 0;
    k[j] = ka + (kb - ka) * f;
    h[j] = H + ((ka + k[j]) / 2) * (m - a);
  }
  // heights: the grades added up, the rest spread over the lap, and every change of slope rounded off
  const raw = new Float64Array(n);
  let e = 0,
    Y = 0;
  for (let j = 0; j < n; j++) {
    raw[j] = Y;
    while (e < list.length - 1 && list[e].b <= j * DS) e++;
    Y += (list[e].grade || 0) * DS;
  }
  const off = Y / n,
    W = 14;
  for (let j = 0; j < n; j++) raw[j] -= off * j;
  for (let j = 0; j < n; j++) {
    let t = 0;
    for (let q = -W; q <= W; q++) t += raw[(j + q + n) % n];
    y[j] = t / (2 * W + 1);
  }
  const zones = [],
    forks = [];
  for (const q of list) {
    const z = zones[zones.length - 1];
    if (z && z.zone === q.zone) z.b = q.b;
    else zones.push({ zone: q.zone, a: q.a, b: q.b });
    if (q.forkIn) forks.push({ ...q.forkIn, a: q.a });
    if (q.forkOut) forks[forks.length - 1].b = q.b;
  }
  for (const f of forks) {
    const gap = (m) => branch(f.right, f.b - f.a, m, {}).x - branch(f.left, f.b - f.a, m, {}).x;
    let a = 0,
      b = f.b - f.a;
    while (gap(a) < WALL * 2) a += 0.5;
    while (gap(b) < WALL * 2) b -= 0.5;
    f.nose = f.a + a; // the dividing wall starts here
    f.tail = f.a + b; // and ends here
  }
  const out = { len, n, h, k, y, list, zones, forks, drift: H, sink: off * n };
  cache.set(course, out);
  return out;
}
/** The fork at `m` metres into a lap, if there is one. */
export const forkAt = (lay, m) => lay.forks.find((f) => m >= f.a && m < f.b);
export const halfOf = (f, m, side, o) => branch(side < 0 ? f.left : f.right, f.b - f.a, m - f.a, o);

/* ---- the three courses ---- */
// San Francisco: downtown, up and over the hills, through the Presidio, across the bridge and into the headlands
export const GOLDEN = [
  zone(
    'downtown',
    straight(320),
    sweeper(48, 130),
    climb(0.07, straight(150)),
    straight(50),
    climb(-0.05, straight(110)),
    compound(-92, 110, 62, 36),
    straight(130),
  ),
  zone(
    'homes',
    climb(0.095, straight(130)),
    straight(40),
    climb(0.095, straight(120)),
    straight(40),
    climb(-0.085, straight(120)),
    opening(84, 46, 170),
    climb(0.08, straight(120)),
    esses(-34, 72),
    climb(0.06, straight(90)),
  ),
  zone('park', climb(0.04, sweeper(-78, 210)), climb(0.03, straight(120)), climb(0.03, closing(38, 260, 80)), straight(170)),
  zone('bridge', straight(1500)),
  zone(
    'hills',
    climb(0.05, straight(120), sweeper(62, 190), straight(110)),
    climb(0.06, closing(28, 150, 60), straight(120)),
    hairpin(-178, 27),
    climb(0.06, straight(170)),
    esses(30, 80),
    hairpin(176, 46),
    climb(-0.06, straight(150)),
    compound(-120, 130, 70, 38),
    climb(-0.07, straight(140)),
    opening(94, 48, 180),
    climb(-0.07, straight(160)),
    esses(-36, 85),
    climb(-0.07, straight(200), closing(-62, 240, 70), straight(140)),
  ),
];
// one-way tubes under the city; in every fork one side is longer and faster, the other shorter with a chicane
const wideLeft = [[0, 0, 0], [0.28, -42, 0], [0.72, -42, 0], [1, 0, 0]],
  wideRight = [[0, 0, 0], [0.28, 42, 0], [0.72, 42, 0], [1, 0, 0]];
export const SPLIT = [
  zone('open', straight(280)),
  zone(
    'tube',
    sweeper(-70, 220),
    straight(60),
    fork(
      {
        signs: ['Long, fast', 'Short, chicane'],
        left: wideLeft,
        right: [[0, 0, 0], [0.16, 11, 0], [0.34, 11, -3], [0.47, 29, -4], [0.6, 9, -3], [0.82, 11, 0], [1, 0, 0]],
      },
      straight(60),
      sweeper(115, 260),
      straight(60),
    ),
    climb(-0.03, straight(120)),
    closing(-95, 170, 42),
  ),
  zone('cavern', straight(150), esses(36, 75), straight(60)),
  zone('tube', sweeper(-38, 140), climb(-0.04, straight(110)), hairpin(177, 25), climb(0.05, straight(130)), compound(-150, 140, 80, 44), climb(0.05, straight(80))),
  zone('open', opening(81, 42, 200), straight(190)),
  zone(
    'tube',
    sweeper(-60, 300),
    fork(
      {
        signs: ['Over, open bend', 'Under, tight bend'],
        left: [[0, 0, 0], [0.34, -45, 0], [0.5, -45, 5], [0.66, -45, 0], [1, 0, 0]],
        right: [[0, 0, 0], [0.22, 10, 0], [0.38, 10, -6], [0.53, 21, -6], [0.68, 10, -6], [0.82, 10, 0], [1, 0, 0]],
      },
      straight(520),
    ),
    closing(72, 190, 48),
  ),
  zone('cavern', straight(120), esses(-34, 70), straight(80)),
  zone(
    'tube',
    fork(
      {
        signs: ['Short, chicane', 'Long, fast'],
        left: [[0, 0, 0], [0.16, -11, 0], [0.34, -11, 3], [0.47, -29, 4], [0.6, -9, 3], [0.82, -11, 0], [1, 0, 0]],
        right: wideRight,
      },
      straight(60),
      sweeper(-112, 250),
      straight(60),
    ),
    straight(100),
    opening(80, 50, 190),
  ),
  zone('open', straight(220)),
];
// a mountain pass folded as tight as it goes: up one face and down the other
export const TSUZURA = zone('pass', [
  straight(200),
  climb(0.05, esses(38, 46), closing(89, 90, 24), straight(100)),
  climb(0.075, hairpin(-178, 14), straight(120)),
  climb(0.075, hairpin(178, 13), straight(90)),
  climb(0.075, hairpin(-178, 13), straight(130)),
  climb(0.07, opening(150, 15, 75), straight(70)),
  climb(0.07, compound(-150, 70, 36, 18), straight(110)),
  climb(0.075, hairpin(177, 14), straight(60), esses(-32, 40), straight(50)),
  climb(0.075, hairpin(-176, 12.5), straight(110)),
  climb(0.05, sweeper(118, 95), straight(90)),
  esses(42, 44),
  closing(58, 85, 20),
  climb(-0.075, straight(120)),
  climb(-0.075, hairpin(-178, 13), straight(140)),
  climb(-0.075, hairpin(179, 12.5), straight(100)),
  climb(-0.075, hairpin(-179, 13.5), straight(60), esses(34, 38), straight(60)),
  climb(-0.07, compound(178, 40, 22, 14), straight(120)),
  climb(-0.075, hairpin(-178, 13), straight(110)),
  climb(-0.07, opening(132, 14, 70), straight(80)),
  climb(-0.07, closing(-124, 80, 17), straight(100)),
  climb(-0.06, sweeper(82, 85), straight(160)),
]);
