import test from 'node:test';
import assert from 'node:assert/strict';
import { SHOWROOM, Drift, revAt } from '../src/menu/showroom.js';

test('the idle camera turns slowly, stays in range, and waits after the player lets go', () => {
  const d = new Drift(),
    C = SHOWROOM.camera;
  let turned = 0;
  for (let i = 0; i < 60 * 120; i++) {
    const f = d.step(1 / 60);
    turned += f.turn;
    assert.ok(f.height >= C.height[0] && f.height <= C.height[1]);
    assert.ok(f.distance >= C.distance[0] && f.distance <= C.distance[1]);
  }
  assert.ok(Math.abs(turned - C.turn * 120) < 0.05);
  d.touch();
  assert.equal(d.step(1 / 60).turn, 0);
  for (let i = 0; i < 60 * (C.rest + C.ease); i++) d.step(1 / 60);
  assert.ok(d.step(1 / 60).k > 0.99);
});

test('no drift for a player who asked for less motion', () => {
  const d = new Drift(true);
  for (let i = 0; i < 600; i++) assert.equal(d.step(1 / 60).turn, 0);
});

test('the throttle blip starts and ends quiet and never passes the red line', () => {
  const eng = { idle: 900, red: 8000 };
  let top = 0;
  for (let t = 0; t < SHOWROOM.rev.time; t += 0.005) {
    const r = revAt(t, eng);
    assert.ok(r.rpm >= eng.idle && r.rpm <= eng.red);
    assert.ok(r.on >= 0 && r.on <= SHOWROOM.rev.volume);
    top = Math.max(top, r.rpm);
  }
  assert.ok(top > 5000);
  assert.equal(revAt(0, eng).on, 0);
  assert.equal(revAt(SHOWROOM.rev.time, eng), null);
});
