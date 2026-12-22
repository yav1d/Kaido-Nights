/* Touch controls for the phone page. Every finger holds at most one button, and can slide from one to the next without
   lifting. A button stands for keys, so the rest of the game cannot tell a thumb from a keyboard.                   */

/** button name -> the keys it holds down. Nitrous keeps the gas on, so a thumb can slide up to it. */
export const HOLDS = {
  left: ['KeyA'],
  right: ['KeyD'],
  gas: ['KeyW'],
  brake: ['KeyS'],
  nos: ['KeyW', 'Space'],
  up: ['ShiftLeft'],
  down: ['KeyQ'],
  horn: ['KeyE'],
  cam: ['KeyC'],
  pause: ['Escape'],
};

/** Which fingers are on which buttons. `press(code)` and `lift(code)` are called once per key, however many fingers hold it. */
export class Fingers {
  constructor(press, lift) {
    Object.assign(this, { press, lift, on: new Map() });
  }
  keys() {
    return new Set([...this.on.values()].flatMap((b) => HOLDS[b] || []));
  }
  /** Finger `id` is now on `button`, or on nothing when it is null. */
  set(id, button) {
    if ((this.on.get(id) ?? null) === button) return;
    const was = this.keys();
    if (button) this.on.set(id, button);
    else this.on.delete(id);
    const now = this.keys();
    for (const k of was) if (!now.has(k)) this.lift(k);
    for (const k of now) if (!was.has(k)) this.press(k);
  }
  clear() {
    for (const id of [...this.on.keys()]) this.set(id, null);
  }
}

const ICON = {
  left: '<svg viewBox="0 0 24 24"><path d="M15 4l-8 8 8 8"/></svg>',
  right: '<svg viewBox="0 0 24 24"><path d="M9 4l8 8-8 8"/></svg>',
  horn: '<svg viewBox="0 0 24 24"><path d="M4 9.5v5h3.5L14 19V5L7.5 9.5zM17 9a4 4 0 010 6M19.5 6.5a8 8 0 010 11"/></svg>',
  cam: '<svg viewBox="0 0 24 24"><path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>',
};
const button = (k, label, text = ICON[k] || label) => `<button data-k="${k}" class="${k}" aria-label="${label}">${text}</button>`;

/** Builds the buttons into the stage. `press` and `lift` take key codes. */
export function createPad(stage, press, lift) {
  const el = document.createElement('div');
  el.id = 'tp';
  el.innerHTML =
    `<div class="cl top">${button('cam', 'Camera')}${button('pause', 'Pause')}</div>` +
    `<div class="cl l"><div class="small">${button('horn', 'Horn')}${button('down', 'Gear down', '−')}${button('up', 'Gear up', '+')}</div>` +
    `<div>${button('left', 'Lane left')}${button('right', 'Lane right')}</div></div>` +
    `<div class="cl r">${button('nos', 'Nitrous')}<div>${button('brake', 'Brake')}${button('gas', 'Gas')}</div></div>`;
  stage.insertBefore(el, stage.querySelector('#pause'));
  const f = new Fingers(press, lift),
    show = () => {
      const on = new Set(f.on.values());
      for (const b of el.querySelectorAll('button')) b.classList.toggle('on', on.has(b.dataset.k));
    },
    under = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest('#tp button')?.dataset.k ?? null;
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const b = e.target.closest('button');
    if (b) f.set(e.pointerId, b.dataset.k);
    show();
  });
  addEventListener('pointermove', (e) => {
    if (!f.on.has(e.pointerId)) return;
    const b = under(e);
    // off the edge of a button the finger keeps what it had; the top row takes a deliberate tap, not a slide
    if (b && b !== 'pause' && b !== 'cam') f.set(e.pointerId, b);
    show();
  });
  for (const t of ['pointerup', 'pointercancel'])
    addEventListener(t, (e) => {
      f.set(e.pointerId, null);
      show();
    });
  return {
    el,
    release() {
      f.clear();
      show();
    },
  };
}

/** Things Safari on a phone needs that a computer does not. */
export function settle({ resize, sound, hide }) {
  // the bars around the page slide in and out, and the new size is only right a moment after a turn
  const again = () => {
    resize();
    setTimeout(resize, 120);
    setTimeout(resize, 500);
  };
  addEventListener('orientationchange', again);
  // held upright, the game is behind a note: pause it
  matchMedia('(orientation: portrait)').addEventListener('change', (e) => e.matches && hide());
  window.visualViewport?.addEventListener('resize', again);
  // sound may only start inside a tap, and stops by itself after a call or a trip to another app
  for (const t of ['touchend', 'click']) addEventListener(t, sound, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => document.hidden && hide());
  // no pinch zoom, no magnifier
  for (const t of ['gesturestart', 'contextmenu'])
    document.addEventListener(t, (e) => e.target.tagName !== 'INPUT' && e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());
}
