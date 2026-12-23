/* What the All Cars grid shows, and in which order. Plain functions over plain lists.
   An item is { key, id, brand, name, pi, cat, used, ... }: used is when it was last driven, 0 for never.               */
export const CLASSES = [
  // letter, lowest rating, colour of its badge
  ['D', 0, '#7d858d'],
  ['C', 1300, '#3f9a5c'],
  ['B', 1450, '#2f78d0'],
  ['A', 1575, '#8a4fd6'],
  ['S', 1700, '#d8820f'],
  ['X', 1850, '#e5231a'],
];
export const classOf = (pi) => CLASSES.findLast((c) => pi >= c[1])[0];
/** The class above this rating as [letter, lowest rating, colour], or undefined at the top. */
export const nextClass = (pi) => CLASSES.find((c) => c[1] > pi);
export const STEP = 10; // width of a rating bracket: 1640 to 1650
export const bracketAt = (pi) => Math.floor(pi / STEP) * STEP;
export const SORTS = { rating: 'Rating', name: 'Name', recent: 'Recent' };

/** The brackets that hold at least one of these cars, lowest first: [[1640, 3], ...] */
export function brackets(items) {
  const n = new Map();
  for (const q of items) n.set(bracketAt(q.pi), (n.get(bracketAt(q.pi)) || 0) + 1);
  return [...n].sort((a, b) => a[0] - b[0]);
}
const plain = (s) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
const SORT = {
  rating: (a, b) => b.pi - a.pi,
  name: () => 0,
  recent: (a, b) => (b.used || 0) - (a.used || 0),
};
const full = (q) => (q.brand ? q.brand + ' ' : '') + q.name;
/** @param f { text, cls: [letters], bracket: lowest rating or null, brand, cat, sort, flip } */
export function choose(items, { text = '', cls = [], bracket = null, brand = '', cat = '', sort = 'rating', flip = false } = {}) {
  const words = plain(text).split(/\s+/).filter(Boolean),
    out = items.filter(
      (q) =>
        (!cls.length || cls.includes(classOf(q.pi))) &&
        (bracket === null || (q.pi >= bracket && q.pi <= bracket + STEP)) &&
        (!brand || q.brand === brand) &&
        (!cat || q.cat === cat) &&
        words.every((w) => plain(full(q) + ' ' + (q.tag || '')).includes(w)),
    ),
    by = SORT[sort] || SORT.rating;
  // equal cars fall back to their names, so the order never jumps about
  out.sort((a, b) => by(a, b) || full(a).localeCompare(full(b)));
  return flip ? out.reverse() : out;
}
/** Which rows a recycled list must hold: the ones in view and a few beyond each edge. */
export function rowsInView(top, height, rowH, rows, extra = 1) {
  const first = Math.max(0, Math.floor(top / rowH) - extra),
    last = Math.min(rows - 1, Math.floor((top + height - 1) / rowH) + extra);
  return [first, last];
}
