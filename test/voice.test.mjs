import test from 'node:test';
import assert from 'node:assert/strict';
import { CARS } from '../src/cars/specs.js';
import { RMS, anchors, blend, layout, loopOf, popOf, voiceOf } from '../src/engine/voice.js';

const car = (id) => CARS.find((c) => c.id === id);

test('every car gets the engine its description names', () => {
  for (const [id, kind] of Object.entries({
    raiden: 'boxer',
    kogarashi: 'rotary',
    fujin: 'rotary3',
    kestrel: 'f6',
    bison: 'cross',
    vortex: 'flat',
    soprano: 'v10',
    sidewinder: 'odd',
    corsaro: 'v12',
    orrery: 'v16',
    karwendel: 'i5',
    yamaneko: 'i3',
    shiro: 'v6',
    raijin: 'i6',
    kazan: 'i4',
    norra: 'ev',
  }))
    assert.equal(layout(car(id)), kind, id);
  for (const c of CARS) assert.ok(voiceOf(c).pipe >= 0, c.id);
});
test('loops are as loud as each other, never clip, and meet at the ends', () => {
  const seen = new Set();
  for (const c of CARS) {
    const v = voiceOf(c);
    if (seen.has(v.kind)) continue;
    seen.add(v.kind);
    for (const rpm of [anchors(v)[0], v.red * 0.9]) {
      const { data: d, rpm: real } = loopOf(v, rpm, 1);
      let sum = 0,
        peak = 0,
        step = 0;
      d.forEach((x, i) => {
        sum += x * x;
        peak = Math.max(peak, Math.abs(x));
        if (i) step = Math.max(step, Math.abs(x - d[i - 1]));
      });
      assert.ok(Math.abs(Math.sqrt(sum / d.length) - RMS) < 0.01, v.kind);
      assert.ok(peak < 1, `${v.kind} peaks at ${peak}`);
      assert.ok(Math.abs(d[0] - d.at(-1)) <= step, `${v.kind} clicks`);
      assert.ok(Math.abs(real / rpm - 1) < 0.35, `${v.kind} ${real} for ${rpm}`);
    }
  }
  assert.equal(seen.size, 16);
});
test('two cars with the same engine do not sound the same', () => {
  const [a, b] = ['corsaro', 'burrasca'].map((id) => loopOf(voiceOf(car(id)), 6000, 1).data);
  let same = 0;
  for (let i = 0; i < 4000; i++) same += Math.abs(a[i] - b[i]) < 1e-3;
  assert.ok(same < 400);
});
test('two neighbouring loops share the sound at any speed', () => {
  const at = [900, 2000, 4200, 8000];
  for (const rpm of [300, 900, 1500, 4200, 6000, 8000, 9500]) {
    const w = blend(at, rpm);
    assert.ok(Math.abs(w.reduce((s, x) => s + x * x, 0) - 1) < 1e-6);
    assert.ok(w.filter((x) => x > 1e-6).length <= 2);
  }
});
test('a pop is short and dies away', () => {
  const d = popOf(voiceOf(car('raijin')), 0);
  assert.ok(Math.max(...d.slice(0, 600).map(Math.abs)) > 0.3 && Math.abs(d.at(-1)) < 0.01);
});
