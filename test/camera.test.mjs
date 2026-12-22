import test from 'node:test';
import assert from 'node:assert/strict';
import { DRAG_CAMERA as C, DragCamera, SmoothDamp, opponentInfluence, shared, closeFinish } from '../src/drag/camera.js';
const L = 402.336;
// a car pulling a steady 5 m/s2, past the line and on for a while
const run = (fps, seconds = 14, gap = (t) => t * 3) => {
  const cam = new DragCamera(),
    out = [];
  for (let i = 1; i <= fps * seconds; i++) {
    const t = i / fps,
      x = 2.5 * t * t;
    out.push({ ...cam.solve(1 / fps, { remaining: L - x, gap: gap(t), acc: 5, v: 5 * t }), left: L - x });
  }
  return out;
};

test('the rival shares the aim until 180 m to go and is gone at 100 m', () => {
  assert.equal(opponentInfluence(L, 0), C.baseOpponentWeight);
  assert.equal(opponentInfluence(180, 0), C.baseOpponentWeight);
  assert.equal(opponentInfluence(100, 0), 0);
  assert.equal(opponentInfluence(L, C.maxFramingGap), 0);
  assert.equal(opponentInfluence(L, -40), 0);
  let was = 1;
  for (let r = L; r > 0; r--) {
    assert.ok(shared(r) <= was);
    was = shared(r);
  }
});
const angle = (f) => (Math.atan2(f.look[1] - f.eye[1], f.look[0] - f.eye[0]) * 180) / Math.PI;
test('from the lock to the line and after it, the rival has no say in the shot', () => {
  // two one-sided races that only differ in the rival end on the very same shot
  const a = run(60, 14, (t) => -t * 3),
    b = run(60, 14, (t) => t * 3);
  a.forEach((f, i) => {
    if (f.left < 100)
      for (const k of ['eye', 'look']) for (let q = 0; q < 3; q++) assert.ok(Math.abs(f[k][q] - b[i][k][q]) < 1e-9);
  });
});
test('unless it is close, it stays beside the car and never pans', () => {
  for (const gap of [(t) => t * 3, (t) => -t * 3, () => -30]) {
    const s = run(60, 14, gap),
      first = angle(s[0]);
    for (const f of s) {
      assert.ok(Math.abs(f.eye[0]) < 4 && f.eye[1] > 4.5, `${f.eye}`);
      assert.ok(Math.abs(angle(f) - first) < 2, `turned ${angle(f) - first}`);
    }
  }
});
test('it never looks ahead to the finish: at the line the car is in the middle of the shot', () => {
  for (const f of run(60).filter((q) => q.left < 60)) assert.ok(Math.abs(f.look[0]) < 0.4);
});
test('a close race ends on both noses, seen from in front, until they are across', () => {
  assert.equal(closeFinish(L, 0), 0);
  assert.equal(closeFinish(180, 0), 0);
  assert.equal(closeFinish(100, 5), 1);
  assert.equal(closeFinish(50, -C.closeRaceEnds), 0);
  for (const g of [-8, -5, -3, -1, 0, 1, 3, 5, 7]) {
    const s = run(60, 14, () => g),
      nose = 2.2;
    for (const f of s) {
      if (f.left > 185) assert.ok(f.eye[0] < 4, 'not before the last stretch');
      if (f.left > 45) continue;
      assert.ok(f.eye[0] > nose, `ahead of the bumper, ${f.eye[0]}`);
      // the far corner of the player's nose must not stand in front of the rival's
      const [ex, ey] = f.eye;
      assert.ok(ex + (nose + g - ex) * ((ey + 0.9) / (ey + 5)) > nose - 0.05, `hidden at ${g}`);
      // both bumpers inside the picture, the rival's one lane further away
      const half = (Math.atan((Math.tan((f.fov * Math.PI) / 360) * 16) / 9) * 180) / Math.PI;
      for (const [x, y] of [
        [nose, 0],
        [nose + g, -5],
      ]) {
        const at = (Math.atan2(y - f.eye[1], x - f.eye[0]) * 180) / Math.PI;
        assert.ok(Math.abs(at - angle(f)) < half - 3, `gap ${g}: ${at - angle(f)} of ${half}`);
      }
    }
  }
});
test('after the line the shot holds, whatever the cars do', () => {
  const s = run(60, 16, (t) => (t < 12.8 ? 2 : 2 + (t - 12.8) * 30)).filter((f) => f.left < -30);
  for (const f of s) assert.ok(Math.abs(angle(f) - angle(s[0])) < 1);
});
test('it closes in and widens with speed', () => {
  const f = run(60).find((q) => q.left < 60);
  assert.ok(Math.abs(f.eye[1] - C.closeInOffset.side) < 0.05);
  assert.ok(f.fov > C.fov + 3 && f.fov <= C.fov + C.fovBoost);
});
test('the shot does not depend on the frame rate', () => {
  for (const gap of [(t) => t * 3, (t) => t * 0.4, (t) => 3 - t * 0.5]) {
    const a = run(30, 14, gap),
      b = run(240, 14, gap);
    for (let i = 0; i < a.length; i++)
      for (const k of ['eye', 'look'])
        for (let q = 0; q < 3; q++) assert.ok(Math.abs(a[i][k][q] - b[(i + 1) * 8 - 1][k][q]) < 0.35, `${k} ${q} ${i}`);
  }
});
test('no jitter: the camera and its aim change speed gently', () => {
  for (const gap of [(t) => t * 3, (t) => t * 0.4, (t) => 3 - t * 0.5]) {
    const s = run(60, 14, gap);
    for (let i = 2; i < s.length; i++) {
      for (let q = 0; q < 3; q++) assert.ok(Math.abs(s[i].eye[q] - 2 * s[i - 1].eye[q] + s[i - 2].eye[q]) < 0.012);
      // the direction it looks in, in degrees
      const d = [0, 1, 2].map((n) => angle(s[i - n]));
      assert.ok(Math.abs(d[0] - 2 * d[1] + d[2]) < 0.6, `aim at frame ${i}: ${d[0] - 2 * d[1] + d[2]}`);
    }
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
