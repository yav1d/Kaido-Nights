import test from 'node:test';
import assert from 'node:assert/strict';
import { DS, GOLDEN, SPLIT, TSUZURA, WALL, layOut } from '../src/world/course.js';
import { Track } from '../src/world/track.js';
const COURSES = { GOLDEN, SPLIT, TSUZURA },
  KINDS = ['hairpin', 'sweeper', 'opening', 'closing', 's-bend', 'compound'],
  // how much room the road needs on its left and right
  WIDE = { GOLDEN: [7, 22], SPLIT: [9, 9], TSUZURA: [4.1, 4.1] };
const track = (course) => new Track({ course, lw: 3.5, curves: [], hills: [] });

test('every new road has all six kinds of corner, and a lap ends facing the way it began', () => {
  for (const [name, c] of Object.entries(COURSES)) {
    const l = layOut(c),
      kinds = new Set(l.list.map((e) => e.kind));
    for (const k of KINDS) assert.ok(kinds.has(k), `${name} has no ${k}`);
    assert.ok(Math.abs(l.drift) < 0.02, `${name} ends ${((l.drift * 180) / Math.PI).toFixed(1)} degrees off`);
    assert.ok(Math.max(...l.h.map(Math.abs)) <= Math.PI / 2 + 0.01, `${name} turns back on itself`);
    assert.equal(l.len % 200, 0);
  }
});

test('corners tighten, open up and turn as far as their names say', () => {
  for (const [name, c] of Object.entries(COURSES)) {
    const l = layOut(c);
    for (const e of l.list.filter((q) => q.parts)) {
      const at = (m) => Math.round(m / DS),
        turned = ((l.h[Math.min(l.n - 1, at(e.b))] - l.h[at(e.a)]) * 180) / Math.PI,
        third = (e.b - e.a) / 4,
        k0 = Math.abs(l.k[at(e.a + third)]),
        k1 = Math.abs(l.k[at(e.b - third)]);
      assert.ok(Math.abs(turned - e.deg) < 5, `${name} ${e.kind} turns ${turned.toFixed(0)}, not ${e.deg}`);
      if (e.kind === 'closing' || e.kind === 'compound') assert.ok(k1 > k0, `${name} ${e.kind} does not tighten`);
      if (e.kind === 'opening') assert.ok(k0 > k1 * 1.3, `${name} opening does not open`);
      if (e.kind === 'hairpin') assert.ok(Math.abs(e.deg) >= 175);
    }
  }
});

test('the road never runs into another part of itself', () => {
  for (const [name, c] of Object.entries(COURSES)) {
    const t = track(c),
      l = layOut(c),
      n = l.n + 600,
      [lw, rw] = WIDE[name];
    let worst = 1e9,
      where = 0;
    for (let i = 0; i < n; i += 3)
      for (let j = i + 40; j < Math.min(n, i + 900); j += 3) {
        const dx = t.X[j] - t.X[i],
          dz = t.Z[j] - t.Z[i],
          d = Math.hypot(dx, dz);
        if (d > 90) continue;
        const side = (q, x, z) => (x * Math.cos(t.H[q]) + z * Math.sin(t.H[q]) < 0 ? lw : rw),
          room = d - side(i, dx, dz) - side(j, -dx, -dz);
        if (room < worst) {
          worst = room;
          where = i * DS;
        }
      }
    assert.ok(worst > 3, `${name}: ${worst.toFixed(1)} m of room at ${where}`);
  }
});

test('grades stay drivable and the lap joins up in height', () => {
  for (const [name, c] of Object.entries(COURSES)) {
    const l = layOut(c);
    for (let i = 0; i < l.n; i++) {
      const g = Math.abs(l.y[(i + 1) % l.n] - l.y[i]) / DS;
      assert.ok(g < 0.12, `${name}: ${(g * 100).toFixed(0)}% at ${i * DS}`);
    }
  }
});

test('forks split, keep clear of each other and join again', () => {
  const t = track(SPLIT),
    l = layOut(SPLIT);
  assert.equal(l.forks.length, 3);
  for (const f of l.forks) {
    assert.ok(f.nose > f.a && f.tail < f.b && f.tail - f.nose > 200);
    for (let s = f.nose + 1; s < f.tail; s++) {
      const a = t.half(s, -1).x,
        b = t.half(s, 1).x;
      assert.ok(b - a >= WALL * 2 - 0.01, `only ${(b - a).toFixed(1)} m at ${s}`);
    }
    for (const s of [f.nose, f.tail]) assert.ok(Math.abs(t.half(s, -1).y - t.half(s, 1).y) < 0.05, 'level where the wall starts');
    // no jump for a car in its lane as the wall starts, nor at either end
    for (const s of [f.a, f.nose, f.tail, f.b])
      for (const lat of [-5.25, -1.75, 1.75, 5.25])
        assert.ok(Math.abs(t.shift(s - 0.01, lat, {}).x - t.shift(s + 0.01, lat, {}).x) < 0.05);
    // one way is shorter, the other has the gentler corners
    const run = (lat) => {
      let d = 0,
        k = 0;
      for (let s = f.a; s < f.b; s++) {
        d += t.along(s, lat);
        k = Math.max(k, Math.abs(t.bend(s, lat)));
      }
      return [d, k];
    };
    const [dl, kl] = run(-3.5),
      [dr, kr] = run(3.5);
    console.log(f.signs.join(' / '), dl | 0, dr | 0, (1 / kl) | 0, (1 / kr) | 0);
    assert.ok(dl > dr === kl < kr, 'the longer way is the easier one');
  }
  assert.ok(!t.walled(l.forks[0].a - 100, 40) && t.walled(l.forks[0].nose + 5) && t.walled(l.forks[0].nose - 30, 40));
});

test('the older roads are as they were', () => {
  const t = new Track({ curves: [[0.92, 98, 0], [0.34, 47, 0.9]], hills: [[42, 700, 0]], lw: 3.3 });
  assert.equal(t.along(500, 3), 1);
  assert.equal(t.bend(500, 3), t.at(500).k);
  assert.ok(!t.walled(500, 60));
});
