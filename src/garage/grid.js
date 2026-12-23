import { CLASSES, SORTS, STEP, brackets, choose, classOf, rowsInView } from './filter.js';
/* The full-screen All Cars grid. However long the list, only the tiles in view exist: a tile that scrolls off one
   edge is filled in again at the other, and is written to only when it is given a different car.                 */
// on a phone these two follow the width of its screen
let COLS = 6,
  TW = 284;
const TH = 212,
  GAP = 14,
  ROW = TH + GAP;
const CLS = Object.fromEntries(CLASSES.map((c) => [c[0], c[2]]));

/** @param thumb (item) => image address, or '' when there is no picture */
export function createGrid(el, { thumb, cats, phone }) {
  const $ = (q) => el.querySelector(q),
    list = $('.glist'),
    pad = $('.gpad'),
    text = $('.gtext'),
    range = $('.grange'),
    F = { text: '', cls: [], bracket: null, brand: '', cat: '', sort: 'rating', flip: false };
  let items = [],
    shown = [],
    tiles = [],
    now = null,
    pick = null,
    cur = -1,
    queued = 0;
  const grid = {
    open: false,
    get count() {
      return shown.length;
    },
    get pool() {
      return tiles.length;
    },
    filter: F,
    apply,
  };

  grid.show = (all, { title, current, onPick }) => {
    items = all;
    now = current;
    pick = onPick;
    grid.open = true;
    el.hidden = false;
    $('h2').textContent = title;
    // a filter that no longer matches anything here would open on an empty page
    if (F.bracket !== null && !brackets(items).some((b) => b[0] === F.bracket)) F.bracket = null;
    if (F.brand && !items.some((q) => q.brand === F.brand)) F.brand = '';
    if (F.cat && !items.some((q) => q.cat === F.cat)) F.cat = '';
    if (!choose(items, F).length) Object.assign(F, { text: '', cls: [], bracket: null, brand: '', cat: '' });
    text.value = F.text;
    if (phone) {
      const w = pad.clientWidth + GAP,
        n = Math.max(2, Math.floor(w / 264)),
        tw = Math.floor(w / n) - GAP;
      if (n !== COLS || tw !== TW) {
        COLS = n;
        TW = tw;
        tiles = [];
        pad.textContent = '';
      }
    }
    makeTiles();
    apply();
    const at = shown.findIndex((q) => q.key === now);
    if (at >= 0) reach(at, true);
    // on a phone this would bring up the keyboard
    if (!phone) text.focus({ preventScroll: true });
  };
  grid.hide = () => {
    grid.open = false;
    el.hidden = true;
  };

  function controls() {
    const base = choose(items, { ...F, cls: [] }),
      n = {};
    for (const q of base) n[classOf(q.pi)] = (n[classOf(q.pi)] || 0) + 1;
    $('.gcls').innerHTML = CLASSES.map(
      ([c, , col]) =>
        `<button data-cls="${c}" class="${F.cls.includes(c) ? 'on' : ''}" aria-pressed="${F.cls.includes(c)}" aria-label="Class ${c}, ${n[c] || 0} cars" style="--c:${col}"><b>${c}</b><i>${n[c] || 0}</i></button>`,
    ).join('');
    range.innerHTML =
      '<option value="">All ratings</option>' +
      brackets(items)
        .map(([b, k]) => `<option value="${b}" ${b === F.bracket ? 'selected' : ''}>${b} to ${b + STEP} (${k})</option>`)
        .join('');
    const makes = [...new Set(items.map((q) => q.brand).filter(Boolean))].sort();
    $('.gbrand').innerHTML =
      '<option value="">All brands</option>' +
      makes.map((b) => `<option ${b === F.brand ? 'selected' : ''}>${b}</option>`).join('');
    $('.gcat').innerHTML =
      '<option value="">All types</option>' +
      Object.entries(cats())
        .filter(([k]) => items.some((q) => q.cat === k))
        .map(([k, v]) => `<option value="${k}" ${k === F.cat ? 'selected' : ''}>${v}</option>`)
        .join('');
    $('.gsort').innerHTML = Object.entries(SORTS)
      .map(([k, v]) => {
        const on = k === F.sort;
        return `<button data-sort="${k}" class="${on ? 'on' : ''}" aria-pressed="${on}">${v}${on ? `<i class="${F.flip ? 'up' : ''}"></i>` : ''}</button>`;
      })
      .join('');
  }
  function apply() {
    shown = choose(items, F);
    controls();
    $('.gnum').textContent = shown.length === items.length ? `${items.length} cars` : `${shown.length} of ${items.length} cars`;
    $('.gnone').hidden = shown.length > 0;
    pad.style.height = Math.max(0, Math.ceil(shown.length / COLS) * ROW - GAP) + 'px';
    list.scrollTop = 0;
    cur = -1;
    for (const t of tiles) t.i = -1;
    draw();
  }
  function makeTiles() {
    if (tiles.length) return;
    // enough rows to cover the view with one spare above and below
    const rows = Math.ceil((list.clientHeight || 800) / ROW) + 3;
    for (let i = 0; i < rows * COLS; i++) {
      const b = document.createElement('button');
      b.className = 'gt';
      if (phone) b.style.width = TW + 'px';
      b.innerHTML = '<img alt="" decoding="async"><em></em><b></b><span></span><strong></strong>';
      const [img, cls, name, sub, pi] = b.children;
      pad.append(b);
      tiles.push({ b, img, cls, name, sub, pi, i: -1 });
    }
  }
  function draw() {
    queued = 0;
    const rows = Math.ceil(shown.length / COLS),
      R = tiles.length / COLS,
      [a, z] = rowsInView(list.scrollTop, list.clientHeight, ROW, rows);
    const used = new Set();
    for (let r = a; r <= z; r++)
      for (let c = 0; c < COLS; c++) {
        const i = r * COLS + c,
          // a row always lands in the same strip of tiles, so rows that stay in view are left alone
          t = tiles[(r % R) * COLS + c];
        used.add(t);
        if (t.i !== i) fill(t, i, r, c);
      }
    for (const t of tiles)
      if (!used.has(t) && t.i !== -2) {
        t.i = -2;
        t.b.style.display = 'none';
      }
  }
  function fill(t, i, r, c) {
    const q = shown[i];
    t.i = i;
    t.b.style.display = q ? '' : 'none';
    if (!q) return;
    t.b.style.transform = `translate(${c * (TW + GAP)}px,${r * ROW}px)`;
    t.b.className = 'gt' + (q.key === now ? ' on' : '') + (i === cur ? ' cur' : '');
    const src = thumb(q),
      k = classOf(q.pi);
    if (t.src !== src) {
      t.src = src;
      t.img.style.visibility = src ? '' : 'hidden';
      if (src) t.img.src = src;
    }
    t.cls.textContent = k;
    t.cls.style.background = CLS[k];
    t.name.textContent = q.name;
    t.sub.textContent = q.sub || '';
    t.pi.textContent = q.pi;
  }
  // bring a car into view and mark it for the keyboard
  function reach(i, centre) {
    cur = Math.max(0, Math.min(shown.length - 1, i));
    const y = Math.floor(cur / COLS) * ROW,
      h = list.clientHeight;
    if (centre) list.scrollTop = y - (h - TH) / 2;
    else if (y < list.scrollTop) list.scrollTop = y;
    else if (y + TH > list.scrollTop + h) list.scrollTop = y + TH - h;
    for (const t of tiles) t.i = -1;
    draw();
  }
  const take = (q) => {
    if (!q) return;
    grid.hide();
    pick(q);
  };

  list.addEventListener('scroll', () => (queued ||= requestAnimationFrame(draw)), { passive: true });
  text.addEventListener('input', () => {
    F.text = text.value;
    apply();
  });
  range.addEventListener('change', () => {
    F.bracket = range.value === '' ? null : +range.value;
    apply();
  });
  $('.gbrand').addEventListener('change', (e) => {
    F.brand = e.target.selectedIndex ? e.target.value : '';
    apply();
  });
  $('.gcat').addEventListener('change', (e) => {
    F.cat = e.target.value;
    apply();
  });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    e.stopPropagation();
    const d = b.dataset;
    if (b.classList.contains('gt')) return take(shown[tiles.find((t) => t.b === b).i]);
    if (d.cls) F.cls = F.cls.includes(d.cls) ? F.cls.filter((c) => c !== d.cls) : [...F.cls, d.cls];
    else if (d.sort) {
      F.flip = d.sort === F.sort ? !F.flip : false;
      F.sort = d.sort;
    } else if (b.classList.contains('greset')) {
      Object.assign(F, { text: '', cls: [], bracket: null, brand: '', cat: '' });
      text.value = '';
    } else return grid.hide();
    apply();
  });
  /** Keys while the grid is open. The search box keeps its own. */
  grid.key = (e) => {
    const k = e.code;
    if (k === 'Escape') return (e.preventDefault(), grid.hide());
    if (e.target.tagName === 'SELECT') return;
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLS, ArrowUp: -COLS, PageDown: COLS * 3, PageUp: -COLS * 3 }[k];
    if (step) {
      if (e.target === text && Math.abs(step) === 1 && text.value) return;
      e.preventDefault();
      reach(cur < 0 ? 0 : cur + step);
    } else if (k === 'Enter' && cur >= 0 && (e.target === text || e.target === document.body)) {
      e.preventDefault();
      take(shown[cur]);
    }
  };
  return grid;
}
