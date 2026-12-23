import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { CarLoader } from '../src/garage/loader.js';
import { choose, classOf, brackets, rowsInView } from '../src/garage/filter.js';
import { CARS } from '../src/cars/specs.js';

const later = (ms) => new Promise((r) => setTimeout(r, ms));
const list = 'abcdefgh'.split('');
function rig(o = {}) {
  const log = { read: [], shown: [], freed: [], state: [] };
  const L = new CarLoader({
    read: async (id) => {
      log.read.push(id);
      await later(o.slow?.[id] || 1);
      if (o.bad === id) throw Error('missing');
    },
    build: (id) => ({ id }),
    show: (id) => log.shown.push(id),
    free: (id) => log.freed.push(id),
    order: () => list,
    onState: (s, id) => log.state.push(s + ' ' + id),
    delay: 25,
  });
  L.adopt('a', { id: 'a' });
  // most tests start before the neighbours of the first car are fetched
  if (!o.preload) L.cancel();
  return { L, log };
}
test('a car that is handed over while it loads no longer counts as loading', () => {
  const { L, log } = rig();
  L.select('d');
  assert.equal(log.state.at(-1), 'waiting d');
  L.adopt('d', { id: 'd' });
  L.cancel();
  assert.equal(log.state.at(-1), 'ready d');
});
test('scrolling quickly loads only the car you stop on', async () => {
  const { L, log } = rig();
  for (const id of 'bcdef') {
    L.select(id);
    await later(4);
  }
  assert.deepEqual(log.read, []);
  await later(80);
  assert.equal(log.read[0], 'f');
  assert.deepEqual(log.shown, ['f']);
});
test('keeps the chosen car and its two neighbours, and frees the rest', async () => {
  const { L, log } = rig();
  L.select('d');
  await later(80);
  assert.deepEqual([...L.cache.keys()].sort(), ['c', 'd', 'e']);
  assert.deepEqual(log.freed, ['a']);
  L.select('e');
  assert.equal(log.shown.at(-1), 'e', 'a neighbour appears with no wait');
  await later(80);
  assert.deepEqual([...L.cache.keys()].sort(), ['d', 'e', 'f']);
});
test('the car the menu opens with has its neighbours ready too', async () => {
  const { L } = rig({ preload: true });
  await later(40);
  assert.deepEqual([...L.cache.keys()].sort(), ['a', 'b', 'h']);
});
test('a slow car that was passed over never replaces the newer choice', async () => {
  const { L, log } = rig({ slow: { c: 90 } });
  L.select('c');
  await later(40);
  L.select('g');
  await later(160);
  assert.deepEqual(log.shown, ['g']);
});
test('a car that cannot be read leaves the old one standing', async () => {
  const { L, log } = rig({ bad: 'd' });
  L.select('d');
  await later(60);
  assert.equal(L.want, 'a');
  assert.ok(log.state.includes('failed d'));
  assert.deepEqual(log.shown, []);
});
test('the list wraps round at both ends', () => {
  const { L } = rig();
  assert.deepEqual(L.neighbours('a'), ['b', 'h']);
  assert.deepEqual(L.neighbours('h'), ['a', 'g']);
});
const cars = [
  { name: 'Zephyr Z3', pi: 1500, cat: 'legend', used: 5 },
  { name: 'Solène', pi: 1645, cat: 'open', used: 9 },
  { name: 'Akuma GR90', pi: 1650, cat: 'coupe' },
  { name: 'Hati RS', pi: 1892, cat: 'hyper', used: 7 },
  { name: 'Brisa', pi: 1184, cat: 'open' },
];
const names = (f) => choose(cars, f).map((q) => q.name.split(' ')[0]);
test('classes run from D to X', () => {
  assert.deepEqual([1184, 1299, 1300, 1500, 1600, 1700, 1850, 2300].map(classOf).join(''), 'DDCBASXX');
});
test('filters by class, bracket, type and text together', () => {
  assert.deepEqual(names({ cls: ['A'] }), ['Akuma', 'Solène']);
  assert.deepEqual(names({ bracket: 1640 }), ['Akuma', 'Solène']);
  assert.deepEqual(names({ bracket: 1640, cat: 'open' }), ['Solène']);
  assert.deepEqual(names({ text: 'solene' }), ['Solène']);
  assert.deepEqual(names({ text: 'gr aku' }), ['Akuma']);
  assert.deepEqual(names({ text: 'nothing' }), []);
});
test('finds a car by its brand', () => {
  const l = [
    { brand: 'Porch', name: 'Career', pi: 1500, cat: 'super' },
    { brand: 'Fjord', name: 'Mustard', pi: 1500, cat: 'muscle' },
  ];
  assert.deepEqual(choose(l, { text: 'porch' }), [l[0]]);
  assert.deepEqual(choose(l, { text: 'fjord' }), [l[1]]);
  assert.deepEqual(choose(l, { sort: 'name' }), [l[1], l[0]]);
});
test('sorts by rating, name and recent, and either way round', () => {
  assert.equal(names({ sort: 'rating' })[0], 'Hati');
  assert.equal(names({ sort: 'rating', flip: true })[0], 'Brisa');
  assert.deepEqual(names({ sort: 'name' }), ['Akuma', 'Brisa', 'Hati', 'Solène', 'Zephyr']);
  assert.deepEqual(names({ sort: 'recent' }), ['Solène', 'Hati', 'Zephyr', 'Akuma', 'Brisa']);
});
test('lists only brackets that hold a car', () => {
  assert.deepEqual(brackets(cars), [
    [1180, 1],
    [1500, 1],
    [1640, 1],
    [1650, 1],
    [1890, 1],
  ]);
});
test('a long list needs only the rows in view', () => {
  assert.deepEqual(rowsInView(0, 800, 200, 1000), [0, 4]);
  assert.deepEqual(rowsInView(100000, 800, 200, 1000), [499, 504]);
  assert.deepEqual(rowsInView(199600, 800, 200, 1000), [997, 999]);
});

test('from every driver seat the road shows above the dashboard', () => {
  const at = (line, d) => {
    const i = Math.max(
        1,
        line.findIndex((q) => q[0] >= d),
      ),
      [a, b] = [line[i - 1], line[i]];
    return a[1] + ((b[1] - a[1]) * (d - a[0])) / (b[0] - a[0]);
  };
  for (const c of CARS.filter((q) => q.cat)) {
    // as carmodel.js places the driver's eyes
    const eye = at(c.top, c.roofF + 0.3) - (c.eyeD || 0.19);
    assert.ok(eye > at(c.top, c.cowl) + 0.03, c.id);
  }
});

test('every car has its picture, and every picture its car', () => {
  const pics = readdirSync('src/garage/thumbs').map((f) => f.replace('.webp', ''));
  assert.deepEqual(pics.sort(), CARS.map((c) => c.id).sort());
});
