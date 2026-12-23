import test from 'node:test';
import assert from 'node:assert/strict';
import { CARS } from '../src/cars/specs.js';
import { synth } from '../src/engine/synth.js';
import { layout, spaceOf, voiceOf } from '../src/engine/voice.js';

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
const SR = 22050,
  rms = (d) => Math.sqrt(d.reduce((s, x) => s + x * x, 0) / d.length);
/** Runs an engine for `secs` with what `at(t)` says the car is doing. */
function drive(v, secs, at) {
  const e = synth(SR, v),
    out = new Float32Array(Math.floor((secs * SR) / 64) * 64);
  for (let i = 0; i < out.length; i += 64) {
    Object.assign(e.to, { on: 1, v: 30 }, at(i / SR));
    e.run(out.subarray(i, i + 64));
  }
  return out;
}
const part = (d, a, b) => d.slice(a * SR, b * SR);
test('every kind of engine idles, pulls and stays within bounds', () => {
  const seen = new Set();
  for (const c of CARS) {
    const v = voiceOf(c, 'X');
    if (seen.has(v.kind)) continue;
    seen.add(v.kind);
    const d = drive(v, 3, (t) =>
        t < 1 ? { rpm: v.idle, load: 0 } : { rpm: v.red * (0.4 + 0.28 * (t - 1)), load: 1, boost: v.turbo ? 1 : 0 },
      ),
      idle = rms(part(d, 0.5, 1)),
      pull = rms(part(d, 2, 3));
    assert.ok(
      d.every((x) => Math.abs(x) < 2.5),
      v.kind,
    );
    if (v.kind !== 'ev') assert.ok(idle > 0.03, `${v.kind} idles at ${idle}`);
    assert.ok(pull > 0.12 && pull < 0.45 && pull > idle * 1.5, `${v.kind} pulls at ${pull}, idles at ${idle}`);
  }
  assert.equal(seen.size, 16);
});
test('no two turns of an engine are the same', () => {
  const v = voiceOf(car('kodiak')),
    n = Math.round((120 / 3000) * SR),
    d = drive(v, 2, () => ({ rpm: 3000, load: 1 }));
  let same = 0;
  for (let i = SR; i < SR + n; i++) same += Math.abs(d[i] - d[i + n]) < 1e-3;
  assert.ok(same < n / 8);
});
test('off the gas, a car that cracks does and one that does not stays calm', () => {
  const peak = (v) => {
    const d = drive(v, 3, (t) => ({ rpm: v.red * (t < 1.5 ? 0.9 : 0.8), load: t < 1.5 ? 1 : 0 }));
    return part(d, 1.6, 2.6).reduce((m, x) => Math.max(m, Math.abs(x)), 0) / rms(part(d, 2.7, 3));
  };
  assert.ok(peak(voiceOf(car('kitsune'))) > 2 * peak({ ...voiceOf(car('hachi')), pop: 0 }));
});
test('some cars gurgle, some crack, some have an open downpipe', () => {
  const all = CARS.filter((c) => !c.eng.ev).map((c) => voiceOf(c)),
    share = (f) => all.filter(f).length / all.length;
  for (const k of ['gurgle', 'crack']) assert.ok(share((v) => v[k]) > 0.25 && share((v) => v[k]) < 0.65, k);
  assert.ok(share((v) => v.down >= 0.5) > 0.25 && share((v) => v.down >= 0.5) < 0.55);
  assert.ok(all.every((v) => v.turbo || !v.down));
});
test('only the top classes whine', () => {
  const c = car('corsaro');
  assert.ok(voiceOf(c, 'X').whine > voiceOf(c, 'S').whine && voiceOf(c, 'S').whine > 0 && !voiceOf(c, 'A').whine);
});
test('the engine needs nothing from outside itself, so it can be sent to the audio thread', () => {
  const alone = new Function(`return (${synth})`)(),
    e = alone(SR, voiceOf(car('raiden')));
  Object.assign(e.to, { on: 1, rpm: 4000, load: 1 });
  assert.ok(e.run(new Float32Array(4096)).some((x) => x));
});
test('the space around the car dies away', () => {
  const [l, r] = spaceOf(voiceOf(car('corsaro')), SR);
  assert.ok(l[0] > 0.6 && rms(l.slice(-400)) < 2e-3 && l.some((x, i) => x !== r[i]));
});
