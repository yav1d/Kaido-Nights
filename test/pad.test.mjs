import test from 'node:test';
import assert from 'node:assert/strict';
import { Fingers } from '../src/phone/pad.js';
const rig = () => {
  const log = [];
  return [new Fingers((k) => log.push('+' + k), (k) => log.push('-' + k)), log];
};
test('a finger holds its key until it lifts', () => {
  const [f, log] = rig();
  f.set(1, 'left');
  f.set(1, 'left');
  f.set(1, null);
  assert.deepEqual(log, ['+KeyA', '-KeyA']);
});
test('sliding from the gas to the nitrous never lets go of the gas', () => {
  const [f, log] = rig();
  f.set(1, 'gas');
  f.set(1, 'nos');
  assert.deepEqual(log, ['+KeyW', '+Space']);
  f.set(1, null);
  assert.deepEqual(log.slice(2).sort(), ['-KeyW', '-Space'].sort());
});
test('two fingers work on their own, and clear lets go of everything', () => {
  const [f, log] = rig();
  f.set(1, 'brake');
  f.set(2, 'right');
  f.set(2, null);
  assert.deepEqual(log, ['+KeyS', '+KeyD', '-KeyD']);
  f.clear();
  assert.equal(log.at(-1), '-KeyS');
  f.set(9, null); // a finger that never touched a button
  assert.equal(log.length, 4);
});
