import * as THREE from 'three';
import { clamp, damp, lerp, canvas } from '../engine/util.js';
import { BRANDS, CARS, fullName } from '../cars/specs.js';
import { RaceManager, Driver, PHASE, TREE, cleanRun } from './race.js';
import { QUARTER, STEP, TUNING, launchZone } from './physics.js';
import { partOf, GEARING, newCar, specsOf, partsFor, bestPi, classUp } from './cardata.js';
import { CarJuice, JUICE } from './juice.js';
import { BOSSES, bossOf, bossCar, nextBoss, bossRefuses, bossWager } from './boss.js';
import { Flares, chalkLine } from './flares.js';
import { makeDial, ZONE } from './dial.js';
import { DragCamera, DRAG_CAMERA } from './camera.js';
import { TRACTION, DRIVE_NAME, driveOf } from './traction.js';
import {
  DragGarage,
  makeLobby,
  bracketOf,
  BRACKET,
  MONEY,
  stakes,
  agreed,
  offerOf,
  levelOf,
  freeRace,
  shiftPay,
  partsValue,
  pinkStake,
  strip,
  stripFor,
} from './lobby.js';
import { CLASSES, classOf } from '../garage/filter.js';
import { listPrice, RETIRED } from './prices.js';
import { bandName } from './band.js';
import { chance, levelFor, playerTimes, rivalTimes } from './odds.js';
import THUMBS from 'thumbs';
/* Drag mode as the player meets it: the lobby, the strip, the side-on camera and the instruments. The rules and the
   physics live in race.js and physics.js; this file only feeds them input and shows what they report.             */
export const STRIP = {
  start: 300, // where the start line sits on the strip's road, in metres
  marks: [50, 100, 150, 201.168, 250, 300, 350],
};
const SAVE = 'kaido-drag-v1',
  STARTERS = ['kazan', 'brisa'],
  $ = (i) => document.getElementById(i),
  pool = () => CARS,
  // an electric car has no shifts to be paid for, so a perfect launch earns it as much as this many of them
  LAUNCH_PAY = 4,
  model = (id) => CARS.find((c) => c.id === id),
  cash = (n) => '$' + Math.round(n).toLocaleString('en-US'),
  sec = (t) => (t === null || t === undefined ? '–' : t.toFixed(3)),
  FN = '"Saira Condensed","Arial Narrow",sans-serif',
  TABS = { race: 'Race', bosses: 'Bosses', parts: 'Parts', gearing: 'Gearing', garage: 'Garage', dealer: 'Dealer' };

export function createDrag(X) {
  const { scene, G, set, key, snd, cam, puff } = X,
    V3 = THREE.Vector3;
  // on a phone nothing scrolls: parts are shown one kind at a time, and lists of cars a page at a time
  const PAGE = 8;
  let page = 0,
    kindOf = 'engine';
  const paged = (l) => {
    if (!X.phone) return [l, ''];
    const n = Math.max(1, Math.ceil(l.length / PAGE));
    page = (page + n) % n;
    return [
      l.slice(page * PAGE, (page + 1) * PAGE),
      n > 1
        ? `<div class="lpage"><button data-pg="-1" aria-label="Previous page">‹</button><span>${page + 1} of ${n}</span><button data-pg="1" aria-label="Next page">›</button></div>`
        : '',
    ];
  };
  let note = '', // shown at the top of the lobby; loading may leave one
    garage = load(),
    race = null, // the running RaceManager
    mine = null, // figures of both cars in it
    tab = 'race',
    top = 0,
    lobby = [],
    kind = 'cash', // what the next race is for: 'cash', 'free' or 'pinks'
    bet = 0, // the cash stake; 0 until the player picks one, meaning the usual
    plan = {}, // parts being looked at but not bought: { part: level }
    look = null, // the car being looked at in the showroom: { id, color, state }
    shop = { cls: '', brand: '', sort: 'price', can: false },
    gasBtn = false,
    side = true,
    endT = 0,
    stripG = null,
    stripAt = '', // which strip that was put up on
    flares = null,
    lamps = [],
    view = null, // the side camera
    ran = 0, // how far the player's car got in the race just finished
    dress = [], // the CarJuice of each car, yours first
    startBoard = null,
    flashAt = -1e9,
    smokeT = 0;
  const IDLE = { launched: false, acc: 0, nosOn: false, et: 0 };
  // the player's car decides where the races are run, but a boss is always met in the tunnel
  let met = false;
  const home = () => stripFor(classOf(specs(garage.car).pi)),
    place = () => (met ? 'flare' : home());
  const D = { open: false, active: false, place: home, nextBoss: () => nextBoss(garage.bosses) };
  /* Flares burn on the lines of a strip that has them, in the lobby too. */
  function light() {
    if (!X.themes[place()].flares) return;
    flares ??= new Flares((s, l, h) => X.track().pos(STRIP.start + s, l, h, new V3()), QUARTER, X.phone);
    scene.add(flares.group);
  }
  D.tick = (t) => flares && (flares.time.value = t % 3600);
  /** Turn a lamp into the light of the nearest burning line. */
  D.flareLight = (lamp, p) => {
    const T = X.world().t,
      s = flares?.group.parent && flares.lines.map((q) => STRIP.start + q).find((q) => Math.abs(p.s - q) < 45);
    if (!s) {
      lamp.color.copy(T.lampC);
      lamp.intensity = T.lampI * 1.6;
      return;
    }
    X.track().pos(s + 3.5, 6.4, 1, lamp.position);
    lamp.color.setRGB(0.12, 1, 0.26);
    lamp.intensity = 95 * flares.flicker();
  };

  /* ================= saving ================= */
  function load() {
    let g = null,
      back = [];
    try {
      const d = JSON.parse(localStorage.getItem(SAVE));
      if (d) {
        // a car whose model has left the game cannot be built
        const here = (c) => pool().some((m) => m.id === c.model);
        back = d.cars.filter((c) => !here(c));
        d.cars = d.cars.filter(here);
        // a race left unfinished with such a car in it is called off
        if (d.pending && (!d.cars.some((c) => c.uid === d.pending.uid) || (d.pending.rivalCar && !here(d.pending.rivalCar))))
          d.pending = null;
        g = d.cars.length ? new DragGarage(d) : Object.assign(DragGarage.fresh(STARTERS), { cash: d.cash, xp: d.xp || 0 });
        // and its owner gets back what it and its parts cost
        const sum = back.reduce((a, c) => a + (RETIRED[c.model] || 0) * 1000 + partsValue(c), 0);
        g.cash += sum;
        if (back.length)
          note = `${back.length === 1 ? 'One of your cars has' : `${back.length} of your cars have`} left the game. You got ${cash(sum)} back for ${back.length === 1 ? 'it' : 'them'}.`;
        const off = g.cars.reduce((a, c) => a + strip(c, model(c.model)), 0);
        g.cash += off;
        if (off) note += `${note ? ' ' : ''}The Works build is now only for some cars. You got ${cash(off)} back for yours.`;
      }
    } catch {}
    return g || DragGarage.fresh(STARTERS);
  }
  function save() {
    try {
      localStorage.setItem(SAVE, JSON.stringify(garage));
    } catch {}
  }
  const specs = (car) => specsOf(car, model(car.model)),
    stockPi = (id) => specsOf(newCar(id), model(id)).pi,
    paintOf = (car) => car.color || set.color[car.model] || model(car.model).color;
  function untint() {
    for (const a of G.cars) X.tint(a.id, set.color[a.id] || model(a.id)?.color);
  }

  /* ================= lobby ================= */
  /** @param at the tab to open on, or nothing for the one last used */
  D.openLobby = (at) => {
    if (TABS[at]) tab = at;
    if (garage.pending) {
      // the last race was abandoned: its stake is lost
      const r = garage.settle(false);
      note = r.pink
        ? `You left a pink slip race and lost the ${cash(-r.cash)} you put up.`
        : r.free
          ? 'You left the last race. It counts as a loss, but it cost you nothing.'
          : `You left the last race and lost ${cash(-r.cash)}.`;
      save();
    }
    top = 0;
    met = false;
    X.busy(
      () => {
        show();
        render();
      },
      [garage.car.model],
      place(),
    );
  };
  // put the chosen car on the strip, turning for the camera
  function stand(id, color) {
    X.clearCars();
    const a = X.actor(id, STRIP.start - 30, 1);
    a.me = true;
    G.me = a;
    G.cars = [a];
    G.all = [a];
    X.tint(id, color);
  }
  function show() {
    met = false;
    D.leave();
    X.clearCars();
    X.loadTrack(place());
    D.open = true;
    G.state = 'menu';
    look = null;
    stand(garage.car.model, paintOf(garage.car));
    X.noTraffic();
    light();
    G.orbit = -0.62;
    X.world().update(G.me.s, 99);
    X.setUI('lobby');
    X.fresh();
  }
  /** Bring a car from the showroom onto the strip to look at. The one on show stays until the new one is ready. */
  async function view1(id) {
    const v = (look = { id, color: set.color[id] || model(id).color, state: 'loading' });
    render();
    try {
      await X.stage(id);
      if (look !== v || !D.open) return;
      v.state = 'ready';
      const was = G.me.id;
      stand(id, v.color);
      if (was !== id && was !== garage.car.model) X.tint(was, set.color[was] || model(was).color);
      X.prune([garage.car.model, id]);
      X.blip();
    } catch {
      if (look !== v) return;
      v.state = 'failed';
    }
    render();
  }
  // back to the player's own car, once they turn away from the showroom
  function unlook() {
    if (!look) return;
    const id = look.id;
    look = null;
    X.tint(id, set.color[id] || model(id).color);
    stand(garage.car.model, paintOf(garage.car));
    X.prune([garage.car.model]);
  }
  const swap = () => X.busy(() => (show(), render()), [garage.car.model], place());
  D.leave = () => {
    if (race && garage.pending) {
      garage.settle(false);
      save();
    }
    if (D.open || D.active) untint();
    undress();
    race = null;
    D.open = D.active = false;
    if (stripG) scene.remove(stripG);
    if (flares) scene.remove(flares.group);
    if (X.camKeep.v !== null) {
      set.cam = X.camKeep.v;
      X.camKeep.v = null;
    }
  };
  // `to` is where the bar would end with the parts being looked at: the difference is drawn in its own colour
  const bar = (label, v, k, to = k) => {
    const a = clamp(k, 0.04, 1) * 100,
      b = clamp(to, 0.04, 1) * 100;
    return `<li><span>${label}</span><i><u style="width:${Math.min(a, b)}%"></u>${
      Math.abs(b - a) > 0.05
        ? `<s class="${b > a ? 'up' : 'down'}" style="left:${Math.min(a, b)}%;width:${Math.abs(b - a)}%"></s>`
        : ''
    }</i><b>${v}</b></li>`;
  };
  // one line of a comparison: the new figure, and how far it is from the old one
  const row = (t, a, b, f, low) => {
    const d = b - a,
      same = f(Math.abs(d)) === f(0),
      good = low ? d < 0 : d > 0;
    return `<li><span>${t}</span><b>${f(b)}</b><i class="${same ? '' : good ? 'up' : 'down'}">${same ? 'same' : (d > 0 ? '+' : '−') + f(Math.abs(d))}</i></li>`;
  };
  // the player's car as it would be with the parts being looked at
  const planned = () => ({ ...garage.car, parts: { ...garage.car.parts, ...plan } });
  function render() {
    const c = garage.car,
      m = model(c.model),
      s = specs(c),
      own = bracketOf(s.pi);
    if (!top || top < own || top > own + 2 * BRACKET) {
      top = own;
      lobby = makeLobby(top, pool());
    }
    // nobody without the money for the smallest bet is left standing: free races are always open
    if (kind === 'cash' && !wagerNow().can) kind = 'free';
    $('ln').textContent = m.name;
    $('lpi').textContent = s.pi;
    const k = CLASSES.find((q) => q[0] === classOf(s.pi));
    $('lcls').textContent = k[0];
    $('lcls').style.background = k[2];
    $('lcash').textContent = cash(garage.cash);
    $('lrec').textContent = `${garage.wins} won, ${garage.losses} lost`;
    const lv = levelOf(garage.xp);
    $('llv').innerHTML =
      `<b>Level ${lv.level}</b><i><u style="width:${(lv.into / lv.need) * 100}%"></u></i><span>${lv.into} of ${lv.need} XP</span>`;
    if (tab !== 'parts') plan = {};
    const p = specs(planned());
    // the race tab has to fit without scrolling, so it goes without the car's figures and sits a little tighter
    $('lstats').hidden = tab === 'race';
    $('lobp').classList.toggle('race', tab === 'race');
    $('lobby').dataset.tab = tab;
    $('lstats').innerHTML =
      bar('Power', s.hp + ' hp', Math.sqrt(s.hp / 2800), Math.sqrt(p.hp / 2800)) +
      bar('Weight', s.mass.toLocaleString() + ' kg', 1 - (s.mass - 900) / 1900, 1 - (p.mass - 900) / 1900) +
      bar('Grip', s.grip.toFixed(2) + ' g', (s.grip - 0.9) / 0.9, (p.grip - 0.9) / 0.9) +
      `<li><span>Drive</span><i class="none"></i><b>${s.drive}</b></li>` +
      `<li><span>Pulls at</span><i class="none"></i><b>${bandName(s.band)}</b></li>` +
      bar('To ceiling', own - s.pi + ' points', 1 - (own - s.pi) / BRACKET);
    $('ltabs').innerHTML = Object.entries(TABS)
      .map(([k, n]) => `<button data-dt="${k}" class="${k === tab ? 'on' : ''}">${n}</button>`)
      .join('');
    const at = $('lb').scrollTop;
    $('lb').innerHTML =
      (note ? `<p class="lnote">${note}</p>` : '') +
      { race: rivals, bosses, parts, gearing, garage: cars, dealer }[tab](c, s, own);
    $('lb').scrollTop = at;
    const fitting = tab === 'parts' && Object.keys(plan).length > 0;
    $('lbuy').hidden = !fitting && (tab !== 'dealer' || !look);
    $('lobby').classList.toggle('deal', !$('lbuy').hidden);
    if (fitting) $('lbuy').innerHTML = planCard(c, s, p, own);
    else if (tab === 'dealer' && look) $('lbuy').innerHTML = offerCard(c, s);
    note = '';
  }
  const pic = (id) => (THUMBS[id] ? `<img alt="" src="${THUMBS[id]}">` : '<img alt="" hidden>');
  const wagerNow = () => {
    const k = stakes(top, garage.cash);
    return { ...k, bet: clamp(bet || k.usual, k.min, Math.max(k.min, k.max)), can: k.max >= k.min };
  };
  function rivals(c, s, own) {
    const w = wagerNow(),
      f = freeRace(top),
      seg = (k, n, off) => `<button data-dk="${k}" class="${kind === k ? 'on' : ''}" ${off ? 'disabled' : ''}>${n}</button>`;
    return (
      `<div class="chips lbrk"><b>Rating bracket</b>${[0, 1, 2]
        .map((i) => own + i * BRACKET)
        .map((t) => `<button data-db="${t}" class="${t === top ? 'on' : ''}">${t - BRACKET + 1} to ${t}</button>`)
        .join('')}<button data-da="refresh">New rivals</button></div>` +
      `<div class="lbet"><div class="seg">${seg('cash', 'Cash bet', !w.can)}${seg('free', 'Free race')}${seg('pinks', 'Pink slips')}</div>` +
      (kind === 'pinks'
        ? `<p class="lsub">Put up ${MONEY.pink * 100}% of what their car is worth. Win and it is yours, ${100 - MONEY.pink * 100}% off, parts and all. Lose and the money is gone. Your ${model(c.model).name} is not at risk.</p>`
        : kind === 'free'
          ? `<p class="lsub">No bet, nothing to lose. A win pays ${cash(f.prize)} and full XP. Finish second and you still get ${cash(f.consolation)} and some XP.${w.can ? '' : ` Cash bets here start at ${cash(w.min)}.`}</p>`
          : `<div class="amount"><button data-bs="-1" aria-label="Bet less">−</button><b id="lbv">${cash(w.bet)}</b><button data-bs="1" aria-label="Bet more">+</button></div>` +
            `<input type="range" data-bet aria-label="Cash stake" min="${w.min}" max="${w.max}" step="50" value="${w.bet}">` +
            `<div class="chips">${presets(w)
              .map(([n, v]) => `<button data-bv="${v}" class="${v === w.bet ? 'on' : ''}">${n}<small>${cash(v)}</small></button>`)
              .join('')}</div>` +
            `<p class="lsub" id="lbo">${outcome(w.bet)}</p>`) +
      `</div>${X.phone ? '<button class="ghost ltest" data-da="test">Test run, no stake</button>' : ''}<div class="lriv" id="lrv">${foes(w)}</div>`
    );
  }
  // smallest, usual, high and the most they can put down, without repeats
  const presets = (w) =>
    [
      ['Low', w.min],
      ['Usual', w.usual],
      ['High', Math.round((w.usual * 3) / 50) * 50],
      [w.max === Math.floor(garage.cash / 50) * 50 ? 'All in' : 'Maximum', w.max],
    ].filter(([, v], i, l) => v <= w.max && l.findIndex((q) => q[1] === v) === i);
  const outcome = (b) => `Win and you have ${cash(garage.cash + b)}. Lose and you have ${cash(garage.cash - b)}.`;
  /* How hard each rival is to beat in the player's car, as a color and a word by their rating. Working it out takes a
     moment, so the list is drawn first and filled in one rival at a time; what is known is kept until a car changes. */
  let myRuns = { key: '', t: null },
    oddsT = 0;
  const rivalRuns = new WeakMap();
  const myKey = () => JSON.stringify([garage.car.model, garage.car.parts, garage.car.gearing]);
  const oddsOf = (r) =>
    myRuns.t && myRuns.key === myKey() && rivalRuns.has(r) ? levelFor(chance(myRuns.t, rivalRuns.get(r))) : null;
  const rated = (r) => {
    const [, tone, says] = oddsOf(r) || [0, '', '&nbsp;'];
    return `<strong class="odds ${tone}">${r.pi}<small>${says}</small></strong>`;
  };
  function fillOdds() {
    clearTimeout(oddsT);
    oddsT = setTimeout(() => {
      const list = { race: lobby, bosses: crew }[tab] || [],
        r = list.find((q) => !oddsOf(q));
      if (!r || !D.open) return;
      if (myRuns.key !== myKey()) myRuns = { key: myKey(), t: playerTimes(specs(garage.car)) };
      else rivalRuns.set(r, rivalTimes(specs(r.car), r.skill));
      document.querySelectorAll('#lrv .odds').forEach((e, k) => list[k] && (e.outerHTML = rated(list[k])));
      fillOdds();
    }, 16);
  }
  // the bosses as rivals; their cars are put together once, so their odds are kept too
  const crew = BOSSES.map((b) => ({ name: b.name, car: bossCar(b), pi: b.pi, skill: b.skill, boss: b.id }));
  function bosses(c, s) {
    fillOdds();
    const next = nextBoss(garage.bosses),
      cls = classOf(s.pi);
    return (
      `<p class="lsub lsays">${next ? `<b>${next.name}</b> “${next.says}”` : '<b>The tunnel is yours.</b> Every boss is beaten. Race them again for fun.'}</p>` +
      `<div class="lriv lboss" id="lrv">${crew
        .map((r, i) => {
          const b = BOSSES[i],
            m = model(r.car.model),
            w = bossWager(b, garage.bosses),
            won = garage.bosses.includes(b.id),
            no = bossRefuses(b, garage.bosses, cls);
          return `<div class="pic ${won ? 'won' : no === 'locked' ? 'shut' : ''}">${pic(m.id)}<b><i style="background:${CLASSES.find((k) => k[0] === b.cls)[2]}">${b.cls}</i>${b.name}</b><span>${m.name}, ${specs(r.car).hp} hp</span><span class="up">${
            won ? `Beaten. A win pays ${cash(w.prize)}` : w.trophy ? 'Win the car' : `Win ${cash(w.prize)}`
          }</span>${rated(r)}<button data-dbo="${b.id}" ${no ? 'disabled' : ''}>${
            no === 'locked'
              ? `Beat ${BOSSES[i - 1].name} first`
              : no
                ? `Class ${b.cls}${i ? ' or lower' : ''} only`
                : won
                  ? 'Race again'
                  : 'Race'
          }</button></div>`;
        })
        .join('')}</div>` +
      '<p class="lsub lrule">A boss race is free to enter. Your car may not be of a higher class than theirs. Taking parts off is free.</p>'
    );
  }
  function meet(id) {
    const b = bossOf(id);
    if (bossRefuses(b, garage.bosses, classOf(specs(garage.car).pi))) return D.openLobby('bosses');
    D.start({ ...crew[BOSSES.indexOf(b)], car: bossCar(b) }, bossWager(b, garage.bosses));
  }
  function foes(w) {
    fillOdds();
    return lobby
      .map((r, i) => {
        const q = specs(r.car),
          ante = kind === 'pinks' && r.pinks ? pinkStake(r.car) : 0,
          no = kind === 'pinks' && (!r.pinks || ante > garage.cash),
          short = kind === 'cash' && r.brings < w.bet;
        return `<div class="pic">${pic(r.car.model)}<b>${r.name}</b><span>${model(r.car.model).name}, ${q.hp} hp${q.nosTime ? (q.ev ? ', power boost' : ', nitrous') : ''}</span><span class="up">${
          kind === 'pinks'
            ? r.pinks
              ? ante > garage.cash
                ? `You need ${cash(ante)}`
                : `Worth ${cash(ante / MONEY.pink)}`
              : 'Cash only'
            : kind === 'free'
              ? 'Races for fun'
              : `Bets up to ${cash(r.brings)}`
        }</span>${rated(r)}<button data-dr="${i}" class="${short ? 'short' : ''}" ${no ? 'disabled' : ''}>${
          ante
            ? `Put up ${cash(ante)}`
            : kind === 'pinks'
              ? 'No pinks'
              : kind === 'free'
                ? 'Free race'
                : `Race for ${cash(agreed(w.bet, r))}`
        }</button></div>`;
      })
      .join('');
  }
  function setBet(v) {
    const w = wagerNow();
    bet = clamp(v, w.min, w.max);
  }
  // the bet moved: update what depends on it, and leave the slider under the player's pointer
  function rebet() {
    const w = wagerNow();
    $('lbv').textContent = cash(w.bet);
    $('lbo').textContent = outcome(w.bet);
    $('lrv').innerHTML = foes(w);
    document.querySelector('[data-bet]').value = w.bet;
    document.querySelectorAll('[data-bv]').forEach((b) => b.classList.toggle('on', +b.dataset.bv === w.bet));
  }
  // what a set of tires does here: grip, and how much room the green launch zone leaves
  function tireNote(c, i) {
    const s = specs({ ...c, parts: { ...c.parts, tires: i } }),
      [a, b] = launchZone(s);
    return `${s.grip.toFixed(2)} g grip<br>${s.ev ? Math.round(((b - a) / s.redline) * 100) + '%' : Math.round((b - a) / 10) * 10 + ' rpm'} green`;
  }
  const upgrade = () => {
    const c = garage.car;
    return classUp(c, model(c.model), (k, l) => garage.fitCost(c, k, l));
  };
  const chip = (k, pi) => `<em class="cls" style="background:${k[2]}">${k[0]}${pi ? `<i>${pi}</i>` : ''}</em>`;
  /** One button to the next class: the cheapest parts that get there, bought together. */
  function classCard(s) {
    const u = upgrade(),
      now = CLASSES.find((q) => q[0] === classOf(s.pi));
    if (!u)
      return `<div class="lup"><div>${chip(now)}<p><b>${s.pi >= CLASSES.at(-1)[1] ? 'Top class reached' : 'Fully built'}</b><span>${s.pi >= CLASSES.at(-1)[1] ? 'There is no class above this.' : 'This is as far as this car can go.'}</span></p></div></div>`;
    const short = u.cost - garage.cash;
    return `<div class="lup"><div>${chip(now, s.pi)}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6"/></svg>${chip([u.to, 0, u.color], u.pi)}<p><b>Move up to class ${u.to}</b><span>Fits ${Object.entries(
      u.parts,
    )
      .map(([k, l]) => partOf(model(s.model), k).levels[l].name)
      .join(
        ', ',
      )}</span></p></div><button class="cta" data-da="classup">Preview</button><small>${u.cost ? cash(u.cost) : 'Free'}${short > 0 ? `, you need ${cash(short)} more` : ''}</small></div>`;
  }
  /** What the chosen parts would do to the car, before any money changes hands. */
  function planCard(c, s, p, own) {
    const m = model(c.model),
      l = Object.entries(plan),
      cost = l.reduce((a, [k, i]) => a + garage.fitCost(c, k, i), 0),
      left = garage.cash - cost,
      a = cleanRun(s),
      b = cleanRun(p),
      sec = (v) => v.toFixed(2) + ' s',
      room = (q) => (launchZone(q)[1] - launchZone(q)[0]) / (q.ev ? q.redline / 100 : 1),
      now = bracketOf(p.pi),
      k = (pi) => CLASSES.find((q) => q[0] === classOf(pi));
    return (
      `<div><h2>Preview</h2><p>Not fitted yet. Pick more parts to see them together.</p><div class="lplan">${l
        .map(
          ([k, i]) =>
            `<button data-dp="${k}" data-l="${i}" aria-label="Take ${partOf(m, k).levels[i].name} off the list"><b>${partOf(m, k).name}</b><span>${partOf(m, k).levels[i].name}</span><em>×</em></button>`,
        )
        .join('')}</div></div>` +
      `<ul><li class="hd">Against your ${model(c.model).name} now</li>` +
      `<li><span>Class</span><b>${chip(k(p.pi))}</b><i class="${classOf(p.pi) === classOf(s.pi) ? '' : p.pi > s.pi ? 'up' : 'down'}">${classOf(p.pi) === classOf(s.pi) ? 'same' : 'was ' + classOf(s.pi)}</i></li>` +
      row('Rating', s.pi, p.pi, (v) => String(Math.round(v))) +
      row('Power', s.hp, p.hp, (v) => Math.round(v) + ' hp') +
      row('Weight', s.mass, p.mass, (v) => Math.round(v).toLocaleString('en-US') + ' kg', true) +
      row('Grip', s.grip, p.grip, (v) => v.toFixed(2) + ' g') +
      row('Launch zone', room(s), room(p), (v) => (s.ev ? Math.round(v) + '%' : Math.round(v / 10) * 10 + ' rpm')) +
      (s.ev ? '' : row('Shift time', s.shiftTime, p.shiftTime, sec, true)) +
      row(partOf(m, 'nos').name, (s.nosMul - 1) * 100, (p.nosMul - 1) * 100, (v) => Math.round(v) + '%') +
      row('Quarter mile', a.et, b.et, sec, true) +
      row('Finish speed', a.trap, b.trap, kmh) +
      `</ul>${now !== own ? `<p class="lsub">Your rivals would come from ${now - BRACKET + 1} to ${now}.</p>` : ''}` +
      `<div class="pay"><b>${cost ? cash(cost) : 'Free'}</b><span>${
        left < 0 ? `You need ${cash(-left)} more` : cost ? `Leaves you ${cash(left)}` : 'You already own these'
      }</span><button class="ghost" data-da="unplan">Clear</button><button class="cta" data-da="fit" ${left < 0 ? 'disabled' : ''}>${cost ? 'Buy and fit' : 'Fit'}</button></div>`
    );
  }
  function parts(c, s, own) {
    const all = partsFor(model(c.model));
    if (!all.includes(kindOf)) kindOf = all[0];
    return (
      (X.phone
        ? `<div class="lkinds">${all
            .map(
              (k) =>
                `<button data-pk="${k}" class="${k === kindOf ? 'on' : ''}${plan[k] === undefined ? '' : ' plan'}">${partOf(model(c.model), k).name}</button>`,
            )
            .join('')}</div>`
        : '') +
      classCard(s) +
      '<p class="lsub">Click a part to see what it changes. Faster and dearer cars pay more, and so do parts that gain a lot.</p>' +
      (X.phone ? [kindOf] : all)
        .map((k) => {
          const p = partOf(model(c.model), k);
          return (
            `<h3>${p.name}<small>${p.about}</small></h3><div class="lparts">` +
            p.levels
              .map((l, i) => {
                const pi = specs({ ...c, parts: { ...c.parts, ...plan, [k]: i } }).pi,
                  cost = garage.fitCost(c, k, i),
                  on = c.parts[k] === i;
                return `<button data-dp="${k}" data-l="${i}" class="${on ? 'on' : ''}${plan[k] === i ? ' plan' : ''}${!on && cost > garage.cash ? ' short' : ''}"><b>${l.name}</b>${k === 'tires' ? `<small>${tireNote(c, i)}</small>` : ''}<span>${on ? 'Fitted' : cost ? cash(cost) : i ? 'Owned' : 'Free'}</span><i class="${pi > own ? 'over' : ''}">${pi}</i></button>`;
              })
              .join('') +
            '</div>'
          );
        })
        .join('')
    );
  }
  const kmh = (v) => `${Math.round(v * (set.mph ? 2.23694 : 3.6))} ${set.mph ? 'mph' : 'km/h'}`;
  /** What a slider is set to, in words. The nitrous shows both things it trades. */
  const setAt = (k, c, s) =>
    k !== 'nos'
      ? Math.round(c.gearing[k] * 100) + '%'
      : s.nosTime
        ? `+${Math.round((s.nosMul - 1) * 100)}% for ${s.nosTime.toFixed(1)} s`
        : 'Not fitted: see Parts';
  function gearing(c, s) {
    const slider = (k, n, a, b, off) =>
      `<label class="lsl${off ? ' off' : ''}"><b>${n}</b><span>${a}</span><input type="range" data-dg="${k}" min="${GEARING[k][0]}" max="${GEARING[k][1]}" step="0.01" value="${c.gearing[k] ?? 1}" ${off ? 'disabled' : ''}><span>${b}</span><i>${setAt(k, c, s)}</i></label>`;
    return (
      slider('final', 'Final drive', 'Top speed', 'Acceleration') +
      (s.ev ? '' : slider('first', 'First gear', 'Longer', 'Shorter')) +
      slider('nos', partOf(model(c.model), 'nos').name, 'More time', 'More power', !s.nosTime) +
      `<ul class="lgears">${s.gears
        .map((g, i) => {
          const v = ((s.redline / 9.5493) * s.radius) / (g * s.final);
          return `<li><b>${i + 1}</b><i><u style="width:${clamp(v / 110) * 100}%"></u></i><span>${kmh(v)}</span></li>`;
        })
        .join('')}</ul>` +
      (s.ev
        ? '<p class="lsub">One gear does it all, so the launch decides the run. A shorter final drive pulls harder off the line but runs out of speed sooner. The boost holds the same total push however you set it. Compare test runs. None of this changes your rating.</p>'
        : '<p class="lsub"><span class="more">Speeds are where each gear hits the redline. Light, low-power cars usually want a shorter final drive, powerful ones a longer final drive and first gear.</span> Too much nitrous at once spins the tires. Compare test runs. None of this changes your rating.</p>') +
      '<div class="lrow"><button class="ghost" data-da="test">Test run, no stake</button><button class="ghost" data-da="regear">Back to standard</button></div>'
    );
  }
  function cars() {
    const [shown, pager] = paged(garage.cars);
    return `<div class="lriv">${shown
      .map((c) => {
        const s = specs(c),
          on = c.uid === garage.car.uid,
          worth = garage.sellPrice(c, listPrice(c.model));
        return `<div class="pic ${on ? 'on' : ''}">${pic(c.model)}<b>${model(c.model).name}</b><span>${s.hp} hp, ${c.wins} won, ${c.losses} lost</span><strong>${s.pi}</strong>${
          on ? '<button disabled>Driving</button>' : `<button data-du="${c.uid}">Drive</button>`
        }${garage.cars.length > 1 ? `<button class="sell" data-ds="${c.uid}">${selling === c.uid ? (garage.cup?.uid === c.uid ? 'End your cup for' : 'Confirm') : 'Sell'} ${cash(worth)}</button>` : ''}</div>`;
      })
      .join('')}</div>${pager}`;
  }
  let selling = '';
  const onOffer = () => offerOf(pool(), garage.wins + garage.losses),
    ask = (id) => (id === onOffer() ? Math.round((listPrice(id) * (1 - MONEY.offer)) / 100) * 100 : listPrice(id));
  function dealer() {
    const all = pool().map((c) => ({ c, pi: stockPi(c.id), list: listPrice(c.id), ask: ask(c.id) })),
      has = new Set(all.map((q) => classOf(q.pi))),
      deal = onOffer(),
      shown = all
        .filter(
          (q) =>
            (!shop.cls || classOf(q.pi) === shop.cls) &&
            (!shop.brand || q.c.brand === shop.brand) &&
            (!shop.can || q.ask <= garage.cash),
        )
        .sort(
          {
            price: (a, b) => a.ask - b.ask,
            dear: (a, b) => b.ask - a.ask,
            rating: (a, b) => b.pi - a.pi,
            name: (a, b) => (fullName(a.c) < fullName(b.c) ? -1 : 1),
          }[shop.sort],
        )
        // the car on offer leads the list
        .sort((a, b) => (b.c.id === deal) - (a.c.id === deal)),
      [tiles, pager] = paged(shown);
    return (
      `<div class="lshop"><div class="chips"><button data-sc="" class="${shop.cls ? '' : 'on'}">All</button>${CLASSES.filter(
        (k) => has.has(k[0]),
      )
        .map(
          (k) => `<button data-sc="${k[0]}" class="${shop.cls === k[0] ? 'on' : ''}" aria-label="Class ${k[0]}">${k[0]}</button>`,
        )
        .join(
          '',
        )}</div><button class="tick ${shop.can ? 'on' : ''}" data-da="can" aria-pressed="${shop.can}">I can afford</button>` +
      `<select data-brand aria-label="Brand"><option value="">All brands</option>${BRANDS.map(
        (b) => `<option${b === shop.brand ? ' selected' : ''}>${b}</option>`,
      ).join('')}</select>` +
      `<select data-sort aria-label="Sort by">${Object.entries({
        price: 'Lowest price',
        dear: 'Highest price',
        rating: 'Highest rated',
        name: 'By name',
      })
        .map(([k, n]) => `<option value="${k}"${k === shop.sort ? ' selected' : ''}>${n}</option>`)
        .join('')}</select></div>` +
      (shown.length
        ? `<div class="lcars">${tiles
            .map(({ c, pi, list, ask }) => {
              const k = CLASSES.find((q) => q[0] === classOf(pi)),
                n = garage.cars.filter((q) => q.model === c.id).length,
                cut = ask < list;
              return `<button data-dv="${c.id}" class="${look?.id === c.id ? 'on' : ''} ${ask > garage.cash ? 'dear' : ''}">${pic(c.id)}<em style="background:${k[2]}">${k[0]}<i>${pi}</i></em>${
                cut ? `<u>${MONEY.offer * 100}% off</u>` : n ? '<u class="mine">Owned</u>' : ''
              }<b><small>${c.brand}</small>${c.name}</b><span>${Math.round(c.eng.kw * 1.341)} hp, ${DRIVE_NAME[driveOf(c)]}</span><strong>${cash(ask)}${cut ? `<s>${cash(list)}</s>` : ''}</strong></button>`;
            })
            .join('')}</div>${pager}`
        : '<p class="lsub">No car fits. Win a race or two, or clear the filters.</p>')
    );
  }
  /** The car being looked at: its figures against the player's own, its colours, its price. */
  function offerCard(c, s) {
    const m = model(look.id),
      n = specsOf(newCar(m.id), m),
      price = ask(m.id),
      left = garage.cash - price;
    return (
      `<div><h2>${fullName(m)}</h2><p>${m.tag}</p><div class="dots">${[...new Set([m.color, ...(m.colors || [])])]
        .map(
          (q) =>
            `<button data-dc="${q}" style="background:${q}" class="${q === look.color ? 'on' : ''}" aria-label="Color ${q}"></button>`,
        )
        .join('')}</div></div>` +
      `<ul><li class="hd">Against your ${model(c.model).name}</li>` +
      row('Rating', s.pi, n.pi, (v) => String(Math.round(v))) +
      row('Power', s.hp, n.hp, (v) => Math.round(v) + ' hp') +
      row('Weight', s.mass, n.mass, (v) => Math.round(v).toLocaleString('en-US') + ' kg', true) +
      row('Grip', s.grip, n.grip, (v) => v.toFixed(2) + ' g') +
      `<li><span>Pulls at</span><b>${bandName(n.band)}</b><i>${n.drive}</i></li>` +
      `<li><span>Fully built</span><b>${bestPi(m)}</b><i>class ${classOf(bestPi(m))}</i></li>` +
      `</ul><div class="pay"><b>${cash(price)}</b><span>${
        look.state === 'loading'
          ? 'Bringing it out'
          : look.state === 'failed'
            ? 'This car could not be loaded'
            : left >= 0
              ? `Leaves you ${cash(left)}`
              : `You need ${cash(-left)} more`
      }</span><button class="cta" data-dy="${m.id}" ${left < 0 || look.state !== 'ready' ? 'disabled' : ''}>Buy</button></div>`
    );
  }
  /** Clicks on anything of ours. Returns true when it was. */
  D.click = (b) => {
    const d = b.dataset;
    if (!d.ds) selling = '';
    if (d.pg) {
      page += +d.pg;
      render();
    } else if (d.pk) {
      kindOf = d.pk;
      render();
    } else if (d.dt) {
      tab = d.dt;
      page = 0;
      if (tab !== 'dealer') unlook();
      render();
      $('lb').scrollTop = 0;
    } else if (d.db) {
      top = +d.db;
      lobby = makeLobby(top, pool());
      render();
    } else if (d.dbo) meet(d.dbo);
    else if (d.dr) {
      const w = wagerNow(),
        r = lobby[+d.dr];
      D.start(r, { cash: { cash: agreed(w.bet, r) }, free: freeRace(top), pinks: { pink: true, cash: pinkStake(r.car) } }[kind]);
    } else if (d.bs) {
      const w = wagerNow(),
        k = w.bet >= 10000 ? 1000 : w.bet >= 3000 ? 500 : w.bet >= 1000 ? 100 : 50;
      setBet((Math[+d.bs > 0 ? 'floor' : 'ceil'](w.bet / k) + +d.bs) * k);
      rebet();
    } else if (d.bv) {
      setBet(+d.bv);
      rebet();
    } else if (d.sc !== undefined) {
      shop.cls = d.sc;
      page = 0;
      render();
      $('lb').scrollTop = 0;
    } else if (d.dv) view1(d.dv);
    else if (d.dc) {
      look.color = d.dc;
      if (look.state === 'ready') X.tint(look.id, d.dc);
      render();
    } else if (d.dp) {
      // a click only looks; the same part again, or the one already fitted, takes it off the list
      const l = +d.l;
      if (plan[d.dp] === l || garage.car.parts[d.dp] === l) delete plan[d.dp];
      else plan[d.dp] = l;
      render();
    } else if (d.da === 'classup') {
      plan = { ...upgrade()?.parts };
      render();
    } else if (d.da === 'unplan') {
      plan = {};
      render();
    } else if (d.da === 'fit') {
      const was = classOf(specs(garage.car).pi),
        from = home();
      if (garage.fitAll(garage.car, plan)) {
        plan = {};
        save();
        const is = classOf(specs(garage.car).pi);
        note = `Fitted. The ${model(garage.car.model).name} is ${is === was ? 'still' : 'now'} class ${is}.${home() === from ? '' : ` Its races are now at the ${X.themes[home()].name}.`}`;
        $('lb').scrollTop = 0;
        if (home() !== from) return (swap(), true);
      }
      render();
    } else if (d.du) {
      garage.choose(d.du);
      plan = {};
      save();
      swap();
    } else if (d.ds) {
      const c = garage.cars.find((q) => q.uid === d.ds);
      if (selling !== d.ds) selling = d.ds;
      else {
        const was = garage.car.uid;
        garage.sell(c.uid, garage.sellPrice(c, listPrice(c.model)));
        selling = '';
        save();
        if (was !== garage.car.uid) return (swap(), true);
      }
      render();
    } else if (d.dy) {
      const color = look?.id === d.dy ? look.color : undefined;
      if (garage.buy(d.dy, ask(d.dy), color)) {
        save();
        tab = 'garage';
        note = `The ${model(d.dy).name} is yours.`;
        swap();
      }
    } else if (d.da === 'refresh') {
      lobby = makeLobby(top, pool());
      render();
    } else if (d.da === 'can') {
      shop.can = !shop.can;
      page = 0;
      render();
    } else if (d.dk) {
      kind = d.dk;
      render();
    } else if (d.da === 'test') D.start(null, null);
    else if (d.da === 'regear') {
      garage.car.gearing = { final: 1, first: 1, nos: 1 };
      save();
      render();
    } else if (d.da === 'lobby') D.openLobby();
    else if (d.da === 'again') D.rematch();
    else if (d.da === 'menu') X.busy(X.toMenu);
    else return false;
    return true;
  };
  D.input = (e) => {
    const q = e.target.dataset || {},
      k = q.dg;
    if (q.bet !== undefined) {
      setBet(+e.target.value);
      rebet();
      return true;
    }
    if (q.brand !== undefined) {
      shop.brand = e.target.selectedIndex ? e.target.value : '';
      page = 0;
      render();
      return true;
    }
    if (q.sort !== undefined) {
      shop.sort = e.target.value;
      page = 0;
      render();
      return true;
    }
    if (!k) return false;
    garage.car.gearing[k] = +e.target.value;
    // redraw around the slider, so it is not swapped out from under the pointer
    const box = document.createElement('div');
    box.innerHTML = gearing(garage.car, specs(garage.car));
    document.querySelector('.lgears').innerHTML = box.querySelector('.lgears').innerHTML;
    e.target.parentElement.querySelector('i').textContent = setAt(k, garage.car, specs(garage.car));
    save();
    return true;
  };

  /* ================= the race ================= */
  // a test run's pace car wears another of the model's colours, to tell the two apart
  const twin = (c) => (model(c.model).colors || []).find((q) => q.toLowerCase() !== paintOf(c).toLowerCase()) || '#d8d8d8';
  /** @param rival an entry from makeLobby(), or null for a test run beside a twin of your own car */
  D.start = (rival, wager) => {
    const c = garage.car,
      foe = rival || {
        name: 'Pace car',
        car: { ...newCar(c.model, { color: twin(c) }), parts: { ...c.parts }, gearing: { ...c.gearing } },
        skill: 0.75,
      };
    if (wager && !garage.stake(wager, foe.car)) {
      note = garage.refuse(wager);
      render();
      return;
    }
    save();
    met = !!foe.boss;
    snd.start();
    X.busy(() => begin(c, foe, wager), [c.model, foe.car.model], place());
  };
  function begin(c, foe, wager) {
    const pend = garage.pending;
    garage.pending = null; // tidying up after the last race must not settle this one
    D.leave();
    garage.pending = pend;
    X.clearCars();
    X.clearTyres();
    X.loadTrack(place());
    X.noTraffic();
    mine = { me: specs(c), rival: specs(foe.car), foe, wager, model: c.model };
    // a boss never jumps the lights: they are beaten on the strip or not at all
    let driver = new Driver(foe.skill);
    while (foe.boss && driver.react < 0) driver = new Driver(foe.skill);
    race = new RaceManager(mine.me, mine.rival, driver);
    const a = X.actor(c.model, STRIP.start, 1),
      b = X.actor(foe.car.model, STRIP.start, 0, true);
    a.me = true;
    X.tint(c.model, paintOf(c));
    X.tint1(b, paintOf(foe.car));
    G.me = a;
    G.cars = [a, b];
    G.all = [a, b];
    for (const q of G.cars) q.extra = q.roll = q.yaw = q.slide = q.steer = 0;
    X.camKeep.v = set.cam;
    set.cam = 0;
    side = true;
    gasBtn = false;
    endT = 0;
    view = new DragCamera();
    dress = [new CarJuice(a, race.me.car, X), new CarJuice(b, race.rival.car, X)];
    flashAt = -1e9;
    D.active = true;
    X.drove(c.model);
    G.state = 'drag';
    G.shake = 0;
    build();
    sync(0.01);
    X.world().update(a.s, 99);
    snd.engine(a.spec, X.builtIn(c.model));
    X.setUI('drag');
    $('drag').classList.toggle('ev', mine.me.ev);
    $('dnosn').textContent = mine.me.ev ? 'Power boost' : 'Nitrous';
    X.fresh();
    $('dfoe').innerHTML = `<b>${foe.name}</b> ${model(foe.car.model).name}, ${mine.rival.pi}`;
    $('dstake').textContent = !wager
      ? 'Test run'
      : wager.pink
        ? `Pink slips, ${cash(wager.cash)}`
        : foe.boss
          ? 'Boss race'
          : wager.free
            ? 'Free race'
            : cash(wager.cash);
    $('drag').classList.remove('away', 'off');
    msg(ready(), '', 1);
  }
  function undress() {
    for (const d of dress) d.free();
    dress = [];
  }
  // copy the simulated cars onto the drawn ones
  function sync(dt) {
    const lanes = [race.me, race.rival];
    G.cars.forEach((a, i) => {
      const c = lanes[i].car;
      a.s = STRIP.start + c.x - a.hl;
      a.v = c.v;
      a.acc = c.acc;
      a.rpm = Math.max(c.rpm, 0);
      a.gear = c.gear;
      a.load = c.throttle;
      a.boost = c.throttle * clamp((c.rpm / c.s.redline - 0.3) * 2);
      a.nosOn = c.nosOn;
      a.brake = c.et && c.v > 0.5 ? 1 : 0;
      a.lat = X.laneX(i ? 0 : 1);
      a.latV = a.wide = 0;
      dress[i].step(dt);
    });
  }
  D.step = (dt) => {
    if (!race) return;
    race.gas = key.KeyW || key.ArrowUp || gasBtn ? 1 : 0;
    race.update(dt);
    sync(dt);
    react();
    engineSmoke(dt);
    G.shake = damp(G.shake, 0, 3.6, dt);
    if (race?.over && (endT += dt) > (race.phase === PHASE.FINISH ? 1.4 : 2.6)) D.finish();
  };
  function react() {
    for (const e of race.events.splice(0)) {
      if (e.type === 'staging') msg(ready(), '', 1);
      if (e.type === 'countdown') msg('', '');
      if (e.type === 'amber') snd.tone(440, 0.16, 0.2, 'triangle');
      if (e.type === 'green') snd.tone(880, 0.45, 0.24, 'triangle');
      if (e.type === 'foul') {
        snd.tone(160, 0.8, 0.3, 'sawtooth');
        msg(race.result.me.foul ? 'False start' : `${mine.foe.name} jumped the lights`, race.result.me.foul ? 'bad' : 'good', 1);
      }
      if (e.type === 'meDone') {
        snd.tone(660, 0.6, 0.2, 'triangle');
        msg(sec(race.me.car.et) + ' s', race.rival.done ? '' : 'good', 1);
      }
    }
    for (const e of race.rival.car.events.splice(0)) dress[1].event(e);
    for (const e of race.me.car.events.splice(0)) {
      view.event(e);
      if (e.type === 'launch') {
        const rt = race.me.rt;
        msg(
          {
            perfect: 'Perfect launch',
            spin: 'Wheelspin',
            bog: mine.me.ev ? 'Too little power' : 'Bogged down',
            good: 'Good launch',
          }[e.q] +
            `<small>Reaction ${rt.toFixed(3)}${mine.me.ev && mine.wager && e.q === 'perfect' ? `, +${cash(LAUNCH_PAY * shiftPay(mine.me.pi))}` : ''}</small>`,
          { perfect: 'good', good: '' }[e.q] ?? 'bad',
        );
        G.shake = 0.35;
      }
      if (e.type === 'shift') {
        snd.shift();
        if (model(mine.model).eng.turbo) snd.blowoff();
        if (dress[0].event(e)) backfire();
        if (e.q === 'perfect') flashAt = performance.now();
        msg(
          {
            perfect:
              'PERFECT SHIFT' +
              (mine.wager && race.me.car.log.perfect < mine.me.gears.length
                ? `<small>+${cash(shiftPay(mine.me.pi))}</small>`
                : ''),
            good: 'Good shift',
            early: 'Early shift',
            late: 'Over-revved',
          }[e.q],
          { perfect: 'good', good: '', early: 'bad', late: 'bad' }[e.q],
        );
      }
      if (e.type === 'down') snd.shift();
      if (e.type === 'refused') msg('Too fast for that gear', 'bad');
      if (e.type === 'nos') msg(mine.me.ev ? 'Power boost' : 'Nitrous', 'blue');
      if (e.type === 'limiter') snd.burst(240, 1, 0.12, 0.05, 'lowpass');
      if (e.type === 'blown') {
        snd.crash(0.8);
        G.shake = 1;
        msg(mine.me.ev ? 'Motors burnt out' : 'Engine blown', 'bad', 1);
      }
    }
  }
  // a pop from the pipe and two crackles behind it
  const ready = () =>
    mine.me.ev ? 'Hold gas and keep the power in the green. One gear, one chance' : 'Hold gas and keep the needle in the green';
  function backfire() {
    snd.burst(150, 0.8, 0.42, 0.11, 'lowpass');
    for (const t of [45, 95]) setTimeout(() => snd.burst(700 + Math.random() * 900, 1.4, 0.16, 0.05), t);
  }
  const pv = new V3(),
    vv = new V3();
  // smoke seeps out of an engine being held on the limiter, and pours out of a blown one
  function engineSmoke(dt) {
    if ((smokeT -= dt) > 0) return;
    smokeT = 0.018;
    G.cars.forEach((a, i) => {
      const c = (i ? race.rival : race.me).car,
        hurt = c.blown ? 1 : clamp((c.stress - TUNING.blow * 0.35) / TUNING.blow);
      if (hurt > 0 && Math.random() < hurt + 0.15) {
        X.track().pos(a.s + a.hl * 0.6, a.lat + (Math.random() - 0.5) * 0.8, 0.85, pv);
        puff(pv, vv.set((Math.random() - 0.5) * 1.2, 1.2 + Math.random() * 1.4, -a.v * 0.55), 0.3 + 0.4 * hurt, 1.1);
      }
    });
  }
  /** Settle the stake and show the time slip. */
  D.finish = () => {
    const r = race.result,
      // no more than one for each gear, so rowing up and down through the box earns nothing extra
      shifts = mine.me.ev
        ? r.me.shifts.launch === 'perfect' && LAUNCH_PAY
        : Math.min(r.me.shifts.perfect, mine.me.gears.length - 1),
      paid = mine.wager
        ? garage.settle(r.won, {
            finished: !!r.me.et,
            perfect: r.me.shifts.perfect + (race.me.car.log.launch === 'perfect'),
            top: bracketOf(mine.rival.pi),
            shifts,
            pi: mine.me.pi,
          })
        : null,
      best = garage.best[mine.model];
    if (r.me.et && (!best || r.me.et < best)) garage.best[mine.model] = r.me.et;
    save();
    ran = race.me.car.x;
    race = null;
    undress();
    G.state = 'results';
    X.quiet();
    $('sres').textContent = mine.wager
      ? r.won
        ? paid?.boss
          ? `${mine.foe.name} is beaten`
          : 'You won'
        : 'You lost'
      : r.me.foul
        ? 'False start'
        : r.me.blown
          ? 'Engine blown'
          : 'Test run';
    const why =
      r.reason === PHASE.FOUL
        ? r.me.foul
          ? 'You left before the green light.'
          : `${mine.foe.name} left before the green light.`
        : r.reason === PHASE.BLOWN
          ? r.me.blown
            ? 'You held the engine at the redline too long and it let go.'
            : `${mine.foe.name} blew an engine.`
          : r.me.total && r.rival.total
            ? `${r.won ? 'Ahead' : 'Behind'} by ${Math.abs(r.me.total - r.rival.total).toFixed(3)} s at the line.`
            : '';
    $('swhy').textContent = paid?.boss ? `${why} “${bossOf(paid.boss).lost}”` : why;
    const next = paid?.boss && nextBoss(garage.bosses);
    $('spaid').textContent = !paid
      ? ''
      : paid.boss
        ? paid.car
          ? `The ${model(paid.car.model).name} is yours. It is in your garage.`
          : `+${cash(paid.cash)}. Next: ${next.name}, class ${next.cls}`
        : paid.pink
          ? r.won
            ? `The ${model(paid.car.model).name} is yours for ${cash(-paid.cash)}. It is in your garage.`
            : `−${cash(-paid.cash)}. ${mine.foe.name} keeps the ${model(mine.foe.car.model).name}.`
          : paid.cash
            ? `${paid.cash < 0 ? '−' : '+'}${cash(Math.abs(paid.cash))}`
            : 'No bet, nothing lost. Finish the run to earn cash and XP.';
    const lv = levelOf(garage.xp);
    $('sxp').hidden = !paid;
    if (paid)
      $('sxp').innerHTML =
        `<b>Level ${lv.level}</b><i><u style="width:${(lv.into / lv.need) * 100}%"></u></i><span>+${paid.xp} XP</span>` +
        (paid.bonus ? `<em>Level up! ${cash(paid.bonus)} bonus</em>` : '');
    $('sskill').textContent = paid?.skill
      ? `${mine.me.ev ? 'Perfect launch' : `${shifts} perfect ${shifts === 1 ? 'shift' : 'shifts'}`}: +${cash(paid.skill)}`
      : '';
    const row = (n, f, low = true) => {
      const a = f(r.me),
        b = f(r.rival),
        tie = a[1] === b[1],
        w = a[1] !== null && (b[1] === null || (low ? a[1] < b[1] : a[1] > b[1]));
      return `<tr><th>${n}</th><td class="${w && !tie ? 'w' : ''}">${a[0]}</td><td class="${!w && !tie && b[1] !== null ? 'w' : ''}">${b[0]}</td></tr>`;
    };
    $('slip2').innerHTML =
      `<tr class="who"><th></th>${[
        ['You', mine.model, r.won],
        [mine.foe.name, mine.foe.car.model, !r.won],
      ]
        .map(([n, m, w]) => `<td class="${w ? 'win' : ''}">${w ? '<em>Winner</em>' : ''}${n}<small>${model(m).name}</small></td>`)
        .join('')}</tr>` +
      row('Reaction time', (l) => [l.foul ? `${l.rt.toFixed(3)} foul` : sec(l.rt), l.foul ? null : l.rt]) +
      row('60 feet', (l) => [sec(l.ft60), l.ft60]) +
      row('0 to 60 mph', (l) => [sec(l.time60), l.time60]) +
      row('Speed at the finish', (l) => [l.trap ? kmh(l.trap) : '–', l.trap], false) +
      row('Quarter mile', (l) => [l.blown ? 'Blown engine' : sec(l.et), l.et]) +
      row('Reaction and run', (l) => [sec(l.total), l.total]) +
      row('Perfect shifts', (l) => [l.shifts.perfect, l.shifts.perfect], false);
    $('sbest').textContent = garage.best[mine.model] ? `Best quarter mile in this car: ${sec(garage.best[mine.model])} s` : '';
    // a pink slip that was won cannot be run again: their car is yours now
    const again = $('sagain');
    // and a beaten boss is met again from the lobby
    again.hidden = (!!mine.wager?.pink && r.won) || !!paid?.boss;
    again.textContent = mine.wager ? (mine.wager.free ? 'Free rematch' : `Rematch for ${cash(mine.wager.cash)}`) : 'Run again';
    X.setUI('slipres');
  };
  /** The same rival for the same stake. Without the money for it, the garage says so instead. */
  D.rematch = () => {
    const { foe, wager } = mine;
    if (foe.boss) return meet(foe.boss);
    if (wager && garage.refuse(wager)) {
      D.openLobby();
      note = garage.refuse(wager) + '.';
    } else D.start(wager ? foe : null, wager);
  };

  /* ================= controls ================= */
  // which on-screen button each key stands for, so the button moves with the key
  const PAD = {
    KeyW: 'dgas',
    ArrowUp: 'dgas',
    Space: 'dgo',
    KeyE: 'dup',
    ArrowRight: 'dup',
    ShiftRight: 'dup',
    KeyQ: 'ddn',
    ArrowLeft: 'ddn',
    ControlLeft: 'ddn',
    ControlRight: 'ddn',
    KeyN: 'dnos',
    ShiftLeft: 'dnos',
  };
  /** @param late seconds from the last frame to the key press itself, so reactions are not rounded to a frame */
  D.keydown = (k, late = 0) => {
    if (!race) return;
    const b = PAD[k];
    if (b) $(b).classList.add('on');
    if (b === 'dgo') race.launchDown(late);
    if (b === 'dup') race.shift(1);
    if (b === 'ddn') race.shift(-1);
    if (b === 'dnos') race.nitrous();
    if (k === 'KeyC') {
      side = !side;
      X.fresh();
    }
  };
  D.keyup = (k, late = 0) => {
    if (PAD[k]) $(PAD[k]).classList.remove('on');
    if (k === 'Space') race?.launchUp(late);
  };
  D.release = () => {
    // losing the window must not count as letting go of the launch button
    gasBtn = false;
    for (const b of Object.values(PAD)) $(b).classList.remove('on');
    if (race && race.held) race.held = false;
  };
  const hold = (id, down, up) => {
    const e = $(id);
    e.addEventListener('pointerdown', (q) => {
      q.preventDefault();
      e.setPointerCapture(q.pointerId);
      e.classList.add('on');
      if (G.state === 'drag') down(X.late(q));
    });
    for (const t of ['pointerup', 'pointercancel'])
      e.addEventListener(t, (q) => {
        e.classList.remove('on');
        up?.(X.late(q));
      });
  };
  hold(
    'dgas',
    () => (gasBtn = true),
    () => (gasBtn = false),
  );
  hold(
    'dgo',
    (t) => race?.launchDown(t),
    (t) => race?.launchUp(t),
  );
  hold('dup', () => race?.shift(1));
  hold('ddn', () => race?.shift(-1));
  hold('dnos', () => race?.nitrous());

  /* ================= camera ================= */
  Object.defineProperty(D, 'side', { get: () => side });
  D.camera = (dt) => {
    const a = G.me,
      b = G.cars[1];
    view.step(dt, cam, {
      a,
      // once the race is settled, the shot stays as it was at that moment
      c: race ? race.me.car : { ...IDLE, x: ran },
      b,
      length: QUARTER,
      shake: G.shake,
      track: X.track,
    });
  };

  /* ================= start tree and distance boards ================= */
  function build() {
    const chalk = !!X.themes[place()].flares;
    if (!stripG || stripAt !== place()) {
      stripG?.traverse((o) => {
        o.geometry?.dispose();
        o.material?.map?.dispose();
        o.material?.dispose();
      });
      stripAt = place();
      stripG = new THREE.Group();
      const dark = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.6 }),
        post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.5, 0.16), dark);
      X.track().pos(STRIP.start + 9, 0, 1.25, post.position);
      stripG.add(post);
      lamps = [];
      for (const x of [-1, 1])
        for (let i = 0; i < 4; i++) {
          const l = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), new THREE.MeshBasicMaterial({ color: 0x120c04 }));
          X.track().pos(STRIP.start + 8.88, x * 0.17, 2.3 - i * 0.28, l.position);
          l.userData.i = i;
          stripG.add(l);
          lamps.push(l);
        }
      const board = (text, w, h, bg, ink) => {
        const t = new THREE.CanvasTexture(
          canvas(Math.round(w * 160), Math.round(h * 160), (g, W, H) => {
            g.fillStyle = bg;
            g.fillRect(0, 0, W, H);
            g.fillStyle = ink;
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.font = `700 ${H * 0.78}px ${FN}`;
            g.fillText(text, W / 2, H * 0.54);
          }),
        );
        t.colorSpace = 'srgb';
        t.anisotropy = 8;
        return new THREE.MeshBasicMaterial({ map: t });
      };
      for (const d of [0, ...STRIP.marks, QUARTER]) {
        const half = Math.abs(d - 201.168) < 0.01,
          name = d === 0 ? 'START' : d === QUARTER ? 'FINISH' : half ? '1/8 MILE' : d + ' m',
          big = d === 0 || half || d === QUARTER,
          w = big ? 5 : 2.6,
          m = new THREE.Mesh(
            new THREE.PlaneGeometry(w, 1.1),
            board(name, w, 1.1, big ? '#d8281f' : '#f1efe9', big ? '#fff' : '#16181c'),
          );
        // above the far wall, square on to the side camera
        X.track().pos(STRIP.start + d, X.edge() - 0.35, 1.75, m.position);
        m.rotation.y = Math.PI / 2;
        if (d === 0) {
          startBoard = m.material;
          startBoard.transparent = true;
        }
        stripG.add(m);
        if (chalk && (d === 0 || d === QUARTER)) {
          const c = chalkLine(d ? 'FINISH' : '', !!d);
          X.track().pos(STRIP.start + d + c.userData.mid, 0, 0.007, c.position);
          stripG.add(c);
          continue;
        }
        const line = new THREE.Mesh(
          new THREE.PlaneGeometry(10, big ? 0.35 : 0.12).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({
            color: 0xcfcfc8,
            transparent: true,
            opacity: big ? 0.85 : 0.4,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2,
          }),
        );
        X.track().pos(STRIP.start + d, 0, 0.006, line.position);
        stripG.add(line);
      }
      // the groove: rubber laid down by everyone who launched here before
      for (const lane of [0, 1])
        for (const x of [-0.78, 0.78]) {
          const rub = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 70).rotateX(-Math.PI / 2), groove());
          X.track().pos(STRIP.start + 26, X.laneX(lane) + x, 0.005, rub.position);
          stripG.add(rub);
        }
    }
    startBoard.opacity = 1;
    scene.add(stripG);
    light();
  }
  function groove() {
    const t = new THREE.CanvasTexture(
      canvas(32, 512, (q, W, H) => {
        const d = q.createLinearGradient(0, 0, 0, H);
        // far end at the top: heaviest where the tyres first bite
        for (const [k, o] of [
          [0, 0],
          [0.55, 0.22],
          [0.86, 0.75],
          [0.93, 0.5],
          [1, 0],
        ])
          d.addColorStop(k, `rgba(6,6,7,${o})`);
        q.fillStyle = d;
        q.fillRect(3, 0, W - 6, H);
        q.globalAlpha = 0.5;
        q.fillRect(0, 0, W, H);
      }),
    );
    return new THREE.MeshBasicMaterial({
      map: t,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
  }

  /* ================= instruments ================= */
  let mt = 0;
  function msg(t, cls = '', stay = 0) {
    const e = $('dmsg');
    e.innerHTML = t;
    e.className = cls;
    void e.offsetWidth;
    if (t) e.classList.add(stay ? 'stay' : 'go');
    mt = performance.now();
  }
  const txt = (id, t) => {
    const e = $(id);
    if (e._t !== t) e.innerHTML = e._t = t;
  };
  const cv = $('dtach'),
    g = cv.getContext('2d'),
    dial = X.phone && makeDial(cv, matchMedia('(prefers-reduced-motion: reduce)').matches);
  D.hud = () => {
    if (!race) return;
    const c = race.me.car,
      s = c.s,
      on = race.lights,
      foul = race.phase === PHASE.FOUL;
    [...$('dtree').children].forEach((e, i) => {
      const lit = foul ? false : i < 3 ? on === i + 1 : on === 4;
      e.classList.toggle('lit', i === 4 ? foul : lit);
    });
    const C = [0x140d05, 0xffa31a, 0x24ff5a, 0xff2a1a];
    for (const l of lamps) {
      const i = l.userData.i,
        lit = i < 3 ? on === i + 1 && !foul : on === 4 || foul;
      l.material.color.set(lit ? (i < 3 ? C[1] : foul ? C[3] : C[2]) : C[0]).multiplyScalar(lit ? 3 : 1);
    }
    txt('dtime', c.et ? sec(c.et) : c.launched ? c.t.toFixed(2) : '0.00');
    txt('drt', race.me.rt === null ? '' : 'Reaction ' + race.me.rt.toFixed(3));
    for (const [id, l] of [
      ['dp1', race.me],
      ['dp2', race.rival],
    ])
      $(id).style.left = clamp(l.car.x / QUARTER) * 100 + '%';
    const gap = race.me.car.x - race.rival.car.x;
    txt('dgap', race.lights === 4 && !race.over ? `${gap >= 0 ? '+' : '−'}${Math.abs(gap).toFixed(1)} m` : '');
    $('dgap').className = Math.abs(gap) < 0.05 ? '' : gap > 0 ? 'good' : 'bad';
    const cl = $('drag').classList,
      nb = $('dnos').classList;
    // green: the floating lights and the start board clear out of the way
    cl.toggle('off', on === 4 && !foul);
    if (startBoard) startBoard.opacity = on === 4 ? clamp(1 - race.clock / 0.5) : 1;
    // away: the launch controls make room for the nitrous
    cl.toggle('away', c.launched);
    $('dgo').classList.toggle('held', race.held);
    nb.toggle('locked', c.nosLeft > 0 && !c.nosOn && !c.nosReady);
    nb.toggle('live', c.nosOn);
    nb.toggle('done', c.nosLeft <= 0 || c.blown);
    $('dnosl').style.transform = `scaleX(${s.nosTime ? c.nosLeft / s.nosTime : 0})`;
    if (dial)
      dial(c, {
        speed: kmh(c.launched ? c.v : 0).split(' ')[0],
        unit: set.mph ? 'mph' : 'km/h',
        flash: clamp(1 - (performance.now() - flashAt) / 420),
      });
    else tach(c, s);
  };
  /* The rev counter; a phone has its own, in dial.js. Each zone is an arc from one share of the scale to another:
       yellow  85 to 92 percent of redline   a clean shift
       green   92 to 95                      a perfect one
       red     95 and up                     the limiter, and engine damage
     and the whole ring lights up in the colour of the zone the needle is in.                       */
  function tach(c, s) {
    const W = cv.width,
      x = W / 2,
      y = 330,
      r = 272,
      // an electric car's dial runs from 0 to 100 percent of its power, drawn as if that were 10,000 revs
      u = s.ev ? 10000 / s.redline : 1,
      mx = s.ev ? 10.4 : Math.ceil(s.redline / 1000 + 0.6),
      top = (mx * 1000) / u,
      A = (v) => Math.PI * (0.9 + 1.2 * clamp(v / top, 0, 1)),
      over = s.redline * TUNING.over,
      last = c.gear >= s.gears.length,
      green = c.launched ? c.shifts[c.gear - 1] : c.zone,
      amber = c.launched ? [s.redline * TUNING.good, green[0]] : null,
      within = (z) => z && c.rpm >= z[0] && c.rpm <= z[1],
      now = c.blown ? '' : within(green) ? 'green' : within(amber) ? 'amber' : c.rpm > over ? 'red' : '',
      lit = c.launched && last && now !== 'red' ? '' : now,
      flash = clamp(1 - (performance.now() - flashAt) / 420),
      arc = (a, b, w, col, rr = r) => {
        g.beginPath();
        g.arc(x, y, rr, A(a), A(b));
        g.lineWidth = w;
        g.strokeStyle = col;
        g.stroke();
      },
      ring = (rr, w, col, k) => {
        g.globalAlpha = k;
        g.beginPath();
        g.arc(x, y, rr, 0, 7);
        g.lineWidth = w;
        g.strokeStyle = col;
        g.stroke();
        g.globalAlpha = 1;
      };
    g.clearRect(0, 0, W, cv.height);
    g.fillStyle = 'rgba(10,9,11,.78)';
    g.beginPath();
    g.arc(x, y, r + 26, 0, 7);
    g.fill();
    // the ring round the gauge can be read from the corner of the eye
    const glow = flash > 0 ? 'green' : lit;
    if (glow) {
      const k = flash > 0 ? flash : 1;
      ring(r + 30, 20, ZONE[glow], 0.28 * k);
      ring(r + 27, 9, ZONE[glow], 0.95 * k);
    }
    if (flash > 0) {
      g.globalAlpha = 0.3 * flash;
      g.fillStyle = ZONE.green;
      g.beginPath();
      g.arc(x, y, r + 26, 0, 7);
      g.fill();
      g.globalAlpha = 1;
    }
    arc(0, top, 26, 'rgba(255,255,255,.14)');
    if (amber && !last) arc(amber[0], amber[1], now === 'amber' ? 40 : 28, now === 'amber' ? '#ffc44d' : '#d99210');
    arc(over, top, now === 'red' ? 40 : 28, now === 'red' ? ZONE.red : '#c4211a');
    if (!c.launched || !last) arc(green[0], green[1], now === 'green' ? 50 : 38, now === 'green' ? ZONE.green : '#1fc45a');
    // engine heat, once it has been held in the red
    if (c.stress > 0.05) arc(0, top * clamp(c.stress / TUNING.blow), 7, ZONE.red, r - 98);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let i = 0; i <= Math.floor(mx) * 2; i++) {
      const a = A((i * 500) / u),
        big = i % 2 === 0,
        c0 = Math.cos(a),
        s0 = Math.sin(a);
      g.beginPath();
      g.moveTo(x + c0 * (r - 18), y + s0 * (r - 18));
      g.lineTo(x + c0 * (r - (big ? 40 : 28)), y + s0 * (r - (big ? 40 : 28)));
      g.lineWidth = big ? 5 : 2.5;
      g.strokeStyle = (i * 500) / u >= over ? '#ff6a5e' : '#f3f1ee';
      g.stroke();
      if (big && (mx <= 9 || i % 4 === 0)) {
        g.fillStyle = '#f3f1ee';
        g.font = `600 34px ${FN}`;
        g.fillText(s.ev ? i * 5 : i / 2, x + c0 * (r - 66), y + s0 * (r - 66));
      }
    }
    const a = A(c.rpm),
      ink = now ? ZONE[now] : '#fff';
    g.lineCap = 'round';
    for (const [w, k] of now
      ? [
          [24, 0.3],
          [10, 1],
        ]
      : [[9, 1]]) {
      g.globalAlpha = k;
      g.beginPath();
      g.moveTo(x + Math.cos(a) * 92, y + Math.sin(a) * 92);
      g.lineTo(x + Math.cos(a) * (r + 8), y + Math.sin(a) * (r + 8));
      g.lineWidth = w;
      g.strokeStyle = ink;
      g.stroke();
    }
    g.globalAlpha = 1;
    g.lineCap = 'butt';
    g.fillStyle = lit ? ink : '#fff';
    g.font = `700 150px ${FN}`;
    g.fillText(s.ev ? (c.launched ? 'D' : Math.round((c.rpm / s.redline) * 100) + '%') : c.launched ? c.gear : 'N', x, y - 8);
    g.fillStyle = '#fff';
    g.font = `700 62px ${FN}`;
    g.fillText(kmh(c.launched ? c.v : 0).split(' ')[0], x, y + 108);
    g.font = `600 26px ${FN}`;
    g.fillStyle = '#d9d2cc';
    g.fillText(set.mph ? 'mph' : 'km/h', x, y + 150);
  }
  /** What the main menu shows of the player's drag career. */
  // the player's cars, which race mode drives too
  D.own = () => garage;
  D.save = save;
  D.wallet = () => ({ cash: garage.cash, level: levelOf(garage.xp).level, wins: garage.wins, losses: garage.losses });
  // for testing by hand and by script
  D.debug = { race: () => race, garage: () => garage, lobby: () => lobby, STEP, TREE, JUICE, DRAG_CAMERA, TUNING, TRACTION };
  return D;
}
