import test from 'node:test';
import assert from 'node:assert/strict';
import { DRAG_CAMERA as C, DragCamera, SmoothDamp, opponentInfluence, chase } from '../src/drag/camera.js';
const L = 402.336;
// a car pulling a steady 5 m/s2, past the line and on for a while
const run = (fps, seconds = 14, gap = (t) => t * 0.6) => {
  const cam = new DragCamera(),
    out = [];
  for (let i = 1; i <= fps * seconds; i++) {
    const t = i / fps,
      x = 2.5 * t * t;
    out.push({ ...cam.solve(1 / fps, { remaining: L - x, gap: gap(t), across: -3.6, acc: 5, v: 5 * t }), left: L - x });
  }
  return out;
};

test('the rival shares the aim until 180 m to go and is gone at 100 m', () => {
  assert.equal(opponentInfluence(L, 0), C.opponentInfluence);
  assert.equal(opponentInfluence(180, 0), C.opponentInfluence);
  assert.equal(opponentInfluence(100, 0), 0);
  assert.equal(opponentInfluence(L, C.maxFramingGap), 0);
  assert.equal(opponentInfluence(L, -40), 0);
  let was = 1;
  for (let r = L; r > 0; r--) {
    assert.ok(chase(r) <= was);
    was = chase(r);
  }
});
test('from the lock on, the aim stays on the player and never runs ahead', () => {
  for (const f of run(60).filter((q) => q.left < 60)) {
    assert.ok(Math.abs(f.look[0] - C.lookOffset.along) < 0.05);
    assert.ok(Math.abs(f.look[1] - C.lookOffset.side) < 0.05);
  }
});
test('the camera stays behind the car the whole way', () => {
  for (const gap of [(t) => t * 3, (t) => -t * 3, () => 0])
    for (const f of run(60, 14, gap)) assert.ok(f.eye[0] < -4 && f.eye[1] > 2);
});
test('it closes in and widens with speed', () => {
  const f = run(60).find((q) => q.left < 60);
  assert.ok(Math.abs(f.eye[1] - C.closeInCameraOffset.side) < 0.05);
  assert.ok(f.fov > C.fov + 3 && f.fov <= C.fov + C.fovBoost);
});
test('the shot does not depend on the frame rate', () => {
  const a = run(30),
    b = run(240);
  for (let i = 0; i < a.length; i++)
    for (const k of ['eye', 'look'])
      for (let q = 0; q < 3; q++) assert.ok(Math.abs(a[i][k][q] - b[(i + 1) * 8 - 1][k][q]) < 0.35, `${k} ${q} ${i}`);
});
test('no jitter: the camera and its aim change speed gently', () => {
  const s = run(60);
  for (let i = 2; i < s.length; i++) {
    for (let q = 0; q < 3; q++) assert.ok(Math.abs(s[i].eye[q] - 2 * s[i - 1].eye[q] + s[i - 2].eye[q]) < 0.012);
    // the direction it looks in, in degrees
    const d = [0, 1, 2].map((n) => {
      const f = s[i - n];
      return (Math.atan2(f.look[1] - f.eye[1], f.look[0] - f.eye[0]) * 180) / Math.PI;
    });
    assert.ok(Math.abs(d[0] - 2 * d[1] + d[2]) < 0.6, `aim at frame ${i}: ${d[0] - 2 * d[1] + d[2]}`);
  }
});
test('a kick throws it back and it settles without overshooting', () => {
  const d = new SmoothDamp();
  d.kick(-2);
  let low = 0;
  for (let i = 0; i < 240; i++) {
    const x = d.step(0, C.lagTime, 1 / 60);
    low = Math.min(low, x);
    assert.ok(x <= 1e-9);
  }
  assert.ok(low < -0.05 && Math.abs(d.x) < 1e-6);
});
