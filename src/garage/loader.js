/* Loads the car on the garage turntable in the background, so the menu never waits for it.

     select(id) -> wanted at once (names and figures can change) -> 0.25 s of quiet -> read -> build -> show

   Three cars stay in memory: the one chosen and its neighbours in the list. Everything older is freed.
   Knows nothing about graphics: reading, building, showing and freeing are handed in.                            */
export const DEBOUNCE = 250; // ms without a new choice before a model is loaded

export class CarLoader {
  /**
   * @param read  async (id) => void   fetch and decode a car's files, off the main thread where possible
   * @param build (id) => car          put the car together; the result is kept in the cache
   * @param show  (id, car) => void    place it on the spawn point
   * @param free  (id, car) => void    give its memory back
   * @param order () => id[]           the list the player is browsing, which decides who the neighbours are
   * @param idle  () => Promise        resolves when there is a quiet moment for preloading
   */
  constructor({ read, build, show, free, order, idle = () => Promise.resolve(), onState = () => {}, delay = DEBOUNCE }) {
    Object.assign(this, { read, build, show, free, order, idle, onState, delay });
    this.cache = new Map();
    this.want = this.shown = null;
    this.timer = 0;
    this.turn = 0; // goes up with every choice; work begun for an older one stops at its next step
  }
  /** Take over a car that is already on show, such as the one the menu opened with. */
  adopt(id, car) {
    this.cancel();
    this.cache.set(id, car);
    this.want = this.shown = id;
    this.onState('ready', id); // it may have been on its way here
    this.trim();
    this.preload(id, this.turn);
  }
  select(id) {
    if (id === this.want && (id === this.shown || this.timer)) return;
    this.cancel();
    this.want = id;
    if (this.cache.has(id)) return this.reveal(id, this.turn);
    this.onState('waiting', id);
    this.timer = setTimeout(() => {
      this.timer = 0;
      this.load(id, this.turn);
    }, this.delay);
  }
  /** The car has changed under its name: build it again next time. */
  forget(id) {
    this.cancel();
    this.cache.delete(id);
    if (this.shown === id) this.shown = null;
    if (this.want === id) this.want = null;
  }
  /** Forget any choice still on its way. */
  cancel() {
    clearTimeout(this.timer);
    this.timer = 0;
    this.turn++;
  }
  async load(id, turn) {
    this.onState('loading', id);
    try {
      if (!(await this.fetch(id, turn))) return;
      this.reveal(id, turn);
    } catch (e) {
      if (turn !== this.turn) return;
      this.want = this.shown;
      this.onState('failed', id, e);
    }
  }
  // read and build one car unless the player has moved on; true when it is ready
  async fetch(id, turn) {
    if (this.cache.has(id)) return true;
    await this.read(id);
    if (turn !== this.turn) return false;
    if (!this.cache.has(id)) this.cache.set(id, await this.build(id));
    return turn === this.turn;
  }
  reveal(id, turn) {
    this.shown = id;
    this.show(id, this.cache.get(id));
    this.onState('ready', id);
    this.trim();
    this.preload(id, turn);
  }
  neighbours(id) {
    const o = this.order(),
      i = o.indexOf(id),
      n = o.length;
    return i < 0 || n < 2 ? [] : [...new Set([o[(i + 1) % n], o[(i + n - 1) % n]])].filter((q) => q !== id);
  }
  async preload(id, turn) {
    for (const q of this.neighbours(id)) {
      await this.idle();
      if (turn !== this.turn) return;
      try {
        if (!(await this.fetch(q, turn))) return;
      } catch {} // a neighbour that will not load only matters once it is chosen
    }
  }
  /** Free every car except the one on show, the one wanted and their neighbours. */
  trim() {
    const keep = new Set([this.shown, this.want, ...this.neighbours(this.want)]);
    for (const [id, car] of this.cache)
      if (!keep.has(id)) {
        this.cache.delete(id);
        this.free(id, car);
      }
  }
}
