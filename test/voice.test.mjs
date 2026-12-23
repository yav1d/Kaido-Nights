import test from 'node:test';
import assert from 'node:assert/strict';
import { CARS } from '../src/cars/specs.js';
import { RMS, anchors, blend, crackOf, gurgleOf, layout, loopOf, popOf, voiceOf } from '../src/engine/voice.js';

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
test('some cars gurgle, some crack, some have an open downpipe, and none has it all by default', () => {
  const all = CARS.filter((c) => !c.eng.ev).map((c) => voiceOf(c)),
    part = (f) => all.filter(f).length / all.length;
  for (const k of ['gurgle', 'crack'])
    assert.ok(part((v) => v[k]) > 0.25 && part((v) => v[k]) < 0.65, `${k} ${part((v) => v[k])}`);
  const open = part((v) => v.down >= 0.5);
  assert.ok(open > 0.25 && open < 0.55, `${open}`);
  assert.ok(all.every((v) => v.turbo || !v.down));
});
test('only the top classes whine, and the engine under it stays the same', () => {
  const c = car('corsaro');
  assert.ok(voiceOf(c, 'X').whine > voiceOf(c, 'S').whine && voiceOf(c, 'S').whine > 0 && !voiceOf(c, 'A').whine);
  assert.deepEqual(loopOf(voiceOf(c, 'X'), 5000, 1).data, loopOf(voiceOf(c, 'A'), 5000, 1).data);
});
test('a crack is hard and over at once, a gurgle goes on and on', () => {
  const v = voiceOf(car('isuka')),
    e = (d) => d.reduce((s, x) => s + x * x, 0),
    k = crackOf(voiceOf(car('kitsune')), 0),
    g = gurgleOf(v),
    part = Math.floor(g.length / 5);
  assert.ok(e(k.slice(0, 1600)) > 0.75 * e(k));
  for (let i = 0; i < 5; i++) assert.ok(e(g.slice(i * part, (i + 1) * part)) > 0.08 * e(g));
  assert.ok(g.every((x) => Math.abs(x) < 1.2));
});
