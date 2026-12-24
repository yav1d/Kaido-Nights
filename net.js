/* Kaido Nights Online: private rooms for friends.
   A room is a named room of the page's `room` capability, called after a random 5-digit code.
   Everybody publishes their own state as presence; nobody needs edit rights.
   The game (index.html) calls window.NET at a few points and lends its internals as window.__G.I. */
(() => {
  const $ = (id) => document.getElementById(id);
  const G = window.__G, I = G.I, U = G.G, set = G.set;
  const MAX = 8, HOLD = 3.99, WAIT = 25000;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
  const txt = (v, n = 14) => String(v ?? "").replace(/[^\p{L}\p{N} ._'-]/gu, "").trim().slice(0, n);
  const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };

  let lobby = null;      // the capability, null until connected
  let room = null;       // the named room we are in
  let code = "", entry = "", view = "home", note = "";
  let joinedAt = 0, stops = [];
  let track = null, same = false;     // the host's choices
  let race = null, lastRace = 0, goAt = 0, sentGo = false, startedAt = 0;
  let warm = 0, lastT = 0, simT = 0, simS = 0, sync = [], echo = {};      // smooth frames so far; when our car was last moved, and to where
  let name = txt(store.get("kaido-name"));
  let startSig = 0, oldTrack = "sunset", sending = null, labels = new Map();

  const NET = (window.NET = { on: false, open: false });

  /* ---------- people ---------- */
  const peers = () => (room ? room.peers().filter((p) => p.kind === "viewer") : []);
  const me = () => peers().find((p) => p.sameTab);
  const order = (list) => [...list].sort((a, b) => num(a.presence.j, 9e15) - num(b.presence.j, 9e15) || (a.peer < b.peer ? -1 : 1));
  const here = () => order(peers().filter((p) => p.sameTab || p.presence.n));
  const host = () => here()[0];
  const isHost = () => !!host()?.sameTab;
  /** Host's clock minus ours, in ms: measured by the connection itself, or by notes passed in presence. */
  const offset = () => {
    if (isHost()) return 0;
    if (room?.offset) return room.offset();
    return sync.length ? sync.reduce((a, b) => (b[0] < a[0] ? b : a))[1] : null;
  };
  /** The same measurement where there is only presence (claude.ai): guests note the time, the host answers. */
  function clocks() {
    if (!room || room.offset || NET.on && goAt) return;
    const now = performance.now();
    if (isHost()) {
      let news = false;
      for (const p of peers()) { const q = p.presence.q; if (!p.sameTab && Number.isFinite(q) && echo[p.peer]?.[0] !== q) { echo[p.peer] = [q, now]; news = true; } }
      if (news) say({ e: Object.fromEntries(peers().filter((p) => echo[p.peer]).map((p) => [p.peer, echo[p.peer]])) });
    } else {
      const e = host()?.presence.e?.[me()?.peer], mine = me()?.presence.q;
      if (Array.isArray(e) && e[0] === mine && Number.isFinite(e[1])) {
        const trip = now - mine; sync.push([trip, e[1] + trip / 2 - now]); if (sync.length > 24) sync.shift();
        say({ q: null }); setTimeout(() => room && !isHost() && !(NET.on && goAt) && say({ q: performance.now() }), 500);
      } else if (!Number.isFinite(mine) || now - mine > 4000) say({ q: now });
    }
  }
  const nameOf = (p) => txt(p.presence.n) || "Player";
  const carId = (id) => (I.cars().some((c) => c.id === id) ? id : "raijin");
  const color = (c) => (/^#[0-9a-f]{6}$/i.test(c) ? c : null);
  const DRAG = ["strip", "flare"], isDrag = (t) => DRAG.includes(t), DRAGMAX = 4;   // quarter miles: line at 300 m, finish 402 m on
  const trackId = (t) => (I.tracks[t] && (!I.tracks[t].hidden || isDrag(t)) ? t : "sunset");
  const myCar = () => carId(set.car);
  const say = (patch) => room?.presence(patch).catch(() => {});
  const tell = () => say({ n: name || "Player", c: myCar(), k: I.colorOf(set.car), j: joinedAt, busy: NET.on, tr: track, eq: same });

  /* ---------- connecting ---------- */
  const connecting = (async () => {
    try { lobby = (await window.claude?.use?.("room")) || window.P2P || null; } catch { lobby = window.P2P || null; }
    return lobby;
  })();
  const newCode = () => {
    const last = store.get("kaido-last"), n = new Uint32Array(1);
    let c;
    do { crypto.getRandomValues(n); c = String(10000 + (n[0] % 90000)); } while (c === last);
    store.set("kaido-last", c);
    return c;
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const busyWith = (text) => { view = "wait"; note = text; draw(); };
  const fail = (text) => { view = "home"; note = text; draw(); };

  async function connect() {
    busyWith("Connecting…");
    const c = lobby || (await Promise.race([connecting, sleep(20000)]));
    if (!c) { fail("Can't connect. Open the game from its claude.ai link, signed in, with an invitation from its owner."); return null; }
    return c;
  }
  async function enter(c, make) {
    const r = lobby.p2p ? await lobby.join("kn-" + c, make) : await lobby.join("kn-" + c);
    room = r; code = c; sync = []; echo = {};
    joinedAt = make ? 1 : Math.max(2, Date.now());
    stops = [
      r.onPeers(onPeers, () => dropped()),
      r.onConnection((ok) => { if (!ok && view === "room") note = "Reconnecting…"; else if (note === "Reconnecting…") note = ""; draw(); }),
    ];
    return r;
  }
  const errText = (e) => (e?.code === "no_room" ? "No open room has that code. Codes change every time." : e?.code === "no_route" ? "Found the room, but this network blocks the connection. Try the same Wi-Fi as the host." : e?.code === "not_permitted" || e?.code === "not_granted" ? "This account can't join rooms here. Ask the owner to invite you." : "The connection failed. Try again.");

  async function create() {
    if (!(await connect())) return;
    try {
      for (let i = 0; i < 4; i++) {          // a code somebody is using is never handed out twice
        try { await enter(newCode(), true); } catch (e) { if (e?.code === "taken") continue; throw e; }
        if (lobby.p2p) break;
        await sleep(900);
        if (peers().filter((p) => !p.sameTab).length === 0) break;
        await quitRoom();
      }
      if (!room) return fail("The connection failed. Try again.");
      track = trackId(set.track); same = false; note = ""; view = "room";
      tell(); draw();
    } catch (e) { await quitRoom(); fail(errText(e)); }
  }
  async function join() {
    const c = entry;
    if (!/^\d{5}$/.test(c)) return fail("Type the 5 numbers of the code.");
    if (!(await connect())) return;
    try {
      await enter(c);
      for (let i = 0; i < 20 && !peers().some((p) => !p.sameTab && p.presence.n); i++) await sleep(250);
      const others = peers().filter((p) => !p.sameTab && p.presence.n);
      if (!others.length) { await quitRoom(); return fail(`No open room has the code ${c}. Codes change every time.`); }
      if (others.length >= MAX) { await quitRoom(); return fail("That room is full."); }
      note = ""; view = "room"; entry = "";
      track = null;
      tell(); draw(); onPeers();
    } catch (e) { await quitRoom(); fail(errText(e)); }
  }
  async function quitRoom() {
    stops.forEach((s) => s()); stops = [];
    const r = room; room = null; code = "";
    try { await r?.leave(); } catch {}
  }
  function dropped() {
    if (!room) return;
    stops.forEach((s) => s()); stops = []; room = null; code = "";
    if (!NET.on) fail("The room was closed. Create or join another.");
  }

  /* ---------- lobby screen ---------- */
  NET.show = () => {
    NET.open = true; U.aim = null;
    if (!room) { view = "home"; note = ""; }
    I.ps("net"); draw();
  };
  async function close() {
    await quitRoom();
    NET.open = false; view = "home"; note = ""; entry = "";
    I.ps("menu"); I.x0();
  }
  const esc = I.esc;
  const button = (k, label, cls = "", extra = "") => `<button data-nk="${k}" class="${cls}" ${extra}>${label}</button>`;
  let drawn = "";
  function draw() {
    if (!NET.open || NET.on) return;
    let h = "";
    if (view === "home") {
      h = `<header><h2>Play with friends</h2>${button("close", "Back", "ghost")}</header>
        <label for="netname">Your name</label><input id="netname" maxlength="14" autocomplete="off" spellcheck="false" placeholder="Player" value="${esc(name)}">
        ${button("create", "Create a room", "cta")}
        <p class="or">Or join with a code</p>
        <div class="slots" aria-label="Code">${[0, 1, 2, 3, 4].map((i) => `<b class="${i === entry.length ? "at" : ""}">${entry[i] || ""}</b>`).join("")}${button("join", "Join", "go", entry.length < 5 ? "disabled" : "")}</div>
        <div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((d) => button("d" + d, d)).join("")}${button("del", "Delete", "wide")}</div>
        <p class="note" role="status">${esc(note)}</p>`;
    } else if (view === "wait") {
      h = `<header><h2>Play with friends</h2></header><p class="note big" role="status">${esc(note)}</p>${button("cancel", "Cancel", "ghost")}`;
    } else {
      const list = here(), h0 = list[0], boss = isHost();
      const tr = trackId(boss ? track : h0?.presence.tr), eq = boss ? same : !!h0?.presence.eq;
      const T = I.tracks[tr], racing = list.filter((p) => p.presence.busy && !p.sameTab);
      const free = list.filter((p) => p.sameTab || !p.presence.busy);
      h = `<header><div class="code"><span>Room code</span><strong>${esc(code)}</strong></div>${window.P2P ? button("invite", "Invite", "ghost") : ""}${button("leave", "Leave", "ghost")}</header>
        <ul class="who">${list.map((p) => {
          const c = I.car(carId(p.presence.c)), k = color(p.presence.k) || c.color;
          return `<li><em style="background:${k}"></em><b>${esc(nameOf(p))}${p.sameTab ? " (you)" : ""}</b><span>${p.presence.busy && !p.sameTab ? "Racing" : esc(c.name)}</span><i>${p === h0 ? "Host" : ""}</i></li>`;
        }).join("")}</ul>
        <div class="line"><span>Your car</span>${button("car-", "‹", "sq", 'aria-label="Previous car"')}${button("cars", esc(I.car(myCar()).name), "mid")}${button("car+", "›", "sq", 'aria-label="Next car"')}</div>
        <div class="line"><span>Track</span>${boss ? button("tr-", "‹", "sq", 'aria-label="Previous track"') : ""}<div class="mid pic"><img alt="" src="${I.shots[tr] || ""}"><b>${isDrag(tr) ? "Drag: " : ""}${esc(T.name)}</b>${isDrag(tr) ? "" : `<small>${T.km} km</small>`}</div>${boss ? button("tr+", "›", "sq", 'aria-label="Next track"') : ""}</div>
        <div class="line"><span>Cars</span>${boss ? button("eq", eq ? "Everyone drives the host's car" : "Everyone drives their own", "mid") : `<div class="mid">${eq ? "Everyone drives the host's car" : "Everyone drives their own"}</div>`}</div>
        ${boss ? button("start", list.length < 2 ? "Waiting for players" : `Start race (${Math.min(free.length, isDrag(tr) ? DRAGMAX : MAX)})`, "cta", free.length < 2 ? "disabled" : "") : ""}
        <p class="note" role="status">${esc(note || (racing.length ? "A race is on. You're in the next one." : boss ? (list.length < 2 ? window.P2P ? "Send the invite link, or read out the code." : "Share the code. Everyone needs the game link too." : "") : "Waiting for the host to start."))}</p>`;
    }
    if (h === drawn) return;
    const box = $("netp"), typing = document.activeElement?.id === "netname";
    if (typing && view === "home") return;
    drawn = h; box.innerHTML = h;
  }
  const step = (list, cur, d) => list[(list.indexOf(cur) + d + list.length) % list.length];
  const acts = {
    close, create, join,
    cancel: async () => { await quitRoom(); fail(""); },
    leave: async () => { await quitRoom(); fail(""); },
    del: () => { entry = entry.slice(0, -1); draw(); },
    "car-": () => I.em(-1), "car+": () => I.em(1), cars: () => I.LM(),
    "tr-": () => { track = step(trackIds, trackId(track), -1); tell(); draw(); },
    "tr+": () => { track = step(trackIds, trackId(track), 1); tell(); draw(); },
    eq: () => { same = !same; tell(); draw(); },
    start: hostStart,
    invite: async () => {
      const url = location.href.split("#")[0].replace("online-iphone.html", "online.html") + "#" + code;
      try {
        if (navigator.share && matchMedia("(pointer: coarse)").matches) return await navigator.share({ title: "Kaido Nights", text: "Race me in Kaido Nights. Room code " + code, url });
        await navigator.clipboard.writeText(url); note = "Invite link copied. Paste it to your friend.";
      } catch (e) { if (e?.name === "AbortError") return; note = url; }
      draw();
    },
  };
  const trackIds = [...Object.keys(I.tracks).filter((t) => !I.tracks[t].hidden), ...DRAG];
  const digit = (d) => { if (entry.length < 5) entry += d; note = ""; draw(); };
  $("net").addEventListener("click", (e) => {
    const b = e.target.closest("[data-nk]"); if (!b || b.disabled) return;
    const k = b.dataset.nk;
    if (/^d\d$/.test(k)) digit(k[1]); else acts[k]?.();
  });
  const saveName = (v) => { name = txt(v); store.set("kaido-name", name); };
  $("net").addEventListener("input", (e) => { if (e.target.id === "netname") saveName(e.target.value); });
  $("net").addEventListener("focusout", (e) => { if (e.target.id === "netname") setTimeout(() => dispatchEvent(new Event("resize")), 250); });

  /** Keys on the lobby screen. True: the game must not see this one. */
  NET.key = (n) => {
    if (!NET.open || NET.on || n.target.id === "netname") return false;
    if (view === "home") {
      if (/^\d$/.test(n.key || "")) digit(n.key);
      else if (n.code === "Backspace") acts.del();
      else if (n.code === "Enter" && entry.length === 5) join();
      else if (n.code === "Escape") close();
    }
    return true;
  };
  setInterval(() => { if (room && !NET.on) { const p = me()?.presence; if (p && (p.c !== myCar() || p.k !== I.colorOf(set.car))) tell(); draw(); } tick(); }, 400);

  /* ---------- starting a race ---------- */
  function hostStart() {
    if (!isHost() || NET.on) return;
    const list = here().filter((p) => p.sameTab || !p.presence.busy).slice(0, isDrag(trackId(track)) ? DRAGMAX : MAX);
    if (list.length < 2) return;
    const id = 1 + Math.floor(Math.random() * 1e9);
    const ord = list.map((p) => [p.peer, same ? myCar() : carId(p.presence.c), color(p.presence.k) || "", nameOf(p)]);
    const r = { id, track: trackId(track), ord, eq: same, st: "load" };
    sentGo = false; lastRace = id;     // set first: our own presence comes straight back to onPeers
    say({ race: r }); begin(r);
  }
  function hostRace() {
    const r = host()?.presence.race;
    return r && Array.isArray(r.ord) && Number.isFinite(r.id) ? r : null;
  }
  function onPeers() {
    clocks();
    const r = hostRace();
    if (r && !NET.on && view === "room" && r.id !== lastRace && r.ord.some((o) => o?.[0] === me()?.peer)) begin(r);
    tick(); draw();
    if (NET.on && U.state === "results") results();
  }
  function begin(r) {
    if (NET.on) return;
    lastRace = r.id; goAt = 0; startedAt = Date.now();
    const mine = me()?.peer;
    race = {
      id: r.id, track: trackId(r.track), eq: !!r.eq, host: host()?.peer,
      ord: r.ord.slice(0, MAX).filter(Array.isArray).map((o) => ({ peer: String(o[0]), car: carId(o[1]), color: color(o[2]), name: txt(o[3]) || "Player", me: o[0] === mine, fin: 0, gone: false })),
    };
    NET.on = true; NET.drag = isDrag(race.track); oldTrack = set.track;
    set.mode = "race"; set.rtype = "regular"; set.track = race.track;
    say({ busy: true, ld: 0, p: null, f: 0 });
    I.loader.cancel();
    const my = race.ord.find((o) => o.me);
    set.car = race.eq ? my.car : set.car;
    I.Oa(() => grid(my), [set.car, ...race.ord.filter((o) => !o.me).map((o) => o.car)], race.track);
  }
  /** Puts everybody on the grid. The same for all, so slot numbers come from the host's list. */
  function grid(my) {
    if (!NET.on) return;
    I.clear(); I.load(race.track);
    const rivals = race.ord.filter((o) => !o.me);
    I.prune([set.car, ...rivals.map((o, i) => `${o.car}*r${i}`)]);
    const lanes = I.theme().lanes, slot = (o) => { const n = race.ord.indexOf(o); return [40 + (Math.ceil(race.ord.length / lanes) - 1 - Math.floor(n / lanes)) * 11, n % lanes]; };
    const line = (c, o) => {              // drag: noses on the line, side by side, no lane changes
      const n = race.ord.length, i = race.ord.indexOf(o);
      c.lane = n > 3 ? -0.2 + (i * 1.4) / (n - 1) : i / Math.max(1, n - 1);
      c.lat = I.laneX(c.lane); c.s = 300 - c.hl;
    };
    const [s, lane] = slot(my);
    U.me = new I.Car(set.car, s, lane); U.me.me = true;
    if (race.eq) U.me.spec = I.car(set.car);
    if (NET.drag) line(U.me, my);
    U.cars = [U.me];
    rivals.forEach((o, i) => {
      const [rs, rl] = slot(o), c = new I.Car(o.car, rs, rl, "r" + i);
      if (o.color) I.paint(c, o.color);
      Object.assign(c, { net: o, who: o.name, n: i, prog: 0, load: 0 });
      if (NET.drag) line(c, o);
      o.ref = c; U.cars.push(c);
    });
    U.me.prog = 0; I.glow(); I.noTraffic();
    U.all = [U.me];                       // friends are ghosts: nobody blocks or hits anybody
    Object.assign(U, {
      state: "count", t: 0, count: HOLD, nos: U.me.spec.nosStart || 0.4, score: 0, combo: 0, comboT: 0, near: 0, hits: 0,
      opN: 0, opSum: 0, opT: 0, opAll: 0, top: 0, shake: 0, done: [], fin: 0, back: false, cup: null, stake: 0, prizes: [], earned: 0,
    });
    I.fresh(U.me); I.ps("hud");
    $("mode").textContent = "Waiting for everyone to load";
    tags(); warm = 0; lastT = simT = 0;     // "loaded" is told by frame(), once the picture runs smoothly
    const id = race.id; setTimeout(() => { if (NET.on && race?.id === id && warm >= 0) ready(); }, 12000);
    clearInterval(sending); sending = setInterval(send, 50);
    requestAnimationFrame(frame);
  }
  /** Seconds since the green light, by the wall clock: a slow phone must not get a slow clock. */
  NET.time = () => (goAt ? (performance.now() - goAt) / 1000 - HOLD : 0);
  NET.count = () => (goAt ? -NET.time() : HOLD);
  const ready = () => { warm = -1; say({ ld: race.id }); };
  /** @param at the moment of the start signal on the host's clock. Late news of it costs nobody anything. */
  function go(at) {
    if (goAt || !NET.on || U.state !== "count") return;
    const now = performance.now(), off = offset();
    goAt = Number.isFinite(at) && off !== null ? at - off : now;
    if (goAt > now + 500 || goAt < now - 15000) goAt = now;
    $("mode").textContent = "";
  }
  /** When a car's nose met the line, worked out between two frames. */
  NET.cross = (c) => {
    const t = NET.time(), x = simT > 0 && c.v > 1 ? simT + (I.finish() - c.hl - simS) / c.v : t;
    return clamp(x, Math.min(simT || t, t), t);
  };
  /** Our place at the line. A friend's own report may still be on its way, so their car counts too. */
  NET.place = () => 1 + U.cars.filter((c) => c.net && (c.fin ? c.fin < U.me.fin : c.s + c.hl >= I.finish())).length;

  /** Slow housekeeping, also while the tab is in the background. */
  function tick() {
    if (!NET.on || !race) return;
    const now = Date.now(), all = room ? peers() : [];
    for (const o of race.ord) {
      const p = all.find((q) => q.peer === o.peer);
      if (p) { o.seen = now; if (!o.fin && p.presence.ld === race.id && num(p.presence.f) > 0) finish(o, num(p.presence.f)); if (!o.me && !o.fin && o.was === race.id && !p.presence.busy) lose(o); if (p.presence.busy && p.presence.ld === race.id) o.was = race.id; }
      else if (!o.me && now - (o.seen || startedAt) > 4000) lose(o);
    }
    if (!goAt && U.state === "count") {
      const racers = race.ord.filter((o) => !o.gone);
      if (isHost()) {
        const ready = racers.every((o) => o.me || all.find((p) => p.peer === o.peer)?.presence.ld === race.id);
        if (ready || now - startedAt > WAIT) {
          if (!sentGo) { sentGo = true; const r = me()?.presence.race; say({ race: { ...(r?.id === race.id ? r : { id: race.id, track: race.track, ord: race.ord.map((o) => [o.peer, o.car, o.color || "", o.name]), eq: race.eq }), st: "go", at: startSig = performance.now() } }); }
          go(startSig);
        }
      } else if (hostRace()?.id === race.id && hostRace().st === "go") go(hostRace().at);
      else if (now - startedAt > WAIT + 15000) go();
    }
  }
  function lose(o) {
    if (o.gone) return;
    o.gone = true;
    const i = U.cars.indexOf(o.ref);
    if (i > 0) { U.cars.splice(i, 1); o.ref.o.visible = false; }
    if (U.state !== "results") I.toast(`${o.name} left`); else results();
    tags();
  }
  function finish(o, t) {
    o.fin = t;
    if (o.ref) { o.ref.fin = t; if (!U.done.includes(o.ref)) U.done.push(o.ref); }
    U.done.sort((a, b) => a.fin - b.fin);
    if (U.state === "results") results(); else I.toast(`${o.name} finished`);
  }

  /* ---------- during the race ---------- */
  const r2 = (v) => Math.round(v * 100) / 100;
  function send() {
    if (!NET.on || !room || !U.me || (U.state !== "race" && U.state !== "count")) return;
    const m = U.me;
    if (warm >= 0) return;
    // where the car was at its last frame, with that frame's time: sent as they belong together
    const a = [r2(m.s), r2(m.lat), r2(m.v), m.lane, r2(m.brake || 0), Math.round(simT * 1000) / 1000, m.gear, r2(m.load || 0), r2(clamp(m.acc || 0, -12, 12))];
    const f = m.fin ? Math.round(m.fin * 1000) / 1000 : 0;
    if (room.position) { room.position(a); if (f && me()?.presence.f !== f) say({ f }); } else say({ p: a, f });
  }
  /** Moves a friend's car: where they were, carried forward by their speed, then eased so it never jumps. */
  NET.step = (c, dt) => {
    const p = room && peers().find((q) => q.peer === c.net.peer)?.presence;
    const a = p && p.ld === race.id && Array.isArray(p.p) ? p.p.map((v) => num(v)) : null;
    if (!a || U.state === "count") { c.v = 0; c.lateral(dt); return; }
    const lanes = I.theme().lanes, age = NET.time() - a[5], late = age > 2.5;
    const h = clamp(age, 0, 1.5), g = clamp(a[8] || 0, -12, 12), hg = Math.min(h, 0.5);   // speed-up is only trusted briefly
    const v = clamp(a[2] + g * hg, 0, 160), goal = clamp(a[0], 0, 1e6) + clamp(a[2], 0, 160) * h + g * hg * (h - hg / 2), was = c.v;
    c.v += ((late ? 0 : v) - c.v) * (1 - Math.exp(-20 * dt));
    c.acc = (c.v - was) / dt; c.brake = clamp(a[4], 0, 1); c.load = clamp(a[7], 0, 1);
    const far = goal - (c.s + c.v * dt);
    if (Math.abs(far) > 40) c.s = goal; else c.s = Math.max(c.s, c.s + c.v * dt + far * (1 - Math.exp(-12 * dt)));
    if (!NET.drag) c.lane = clamp(Math.round(a[3]), 0, lanes - 1);
    c.lateral(dt);
    const off = clamp(a[1], -40, 40) - c.lat;
    if (Math.abs(off) > 1.6) c.lat += off * (1 - Math.exp(-4 * dt));
    const e = c.spec.eng; c.gear = clamp(Math.round(a[6]), 1, e.gears.length);
    c.rpm = clamp((c.v / c.spec.wheelR) * 9.549 * e.fd * e.gears[c.gear - 1], e.idle || 900, e.red);
  };
  function tags() {
    $("nettags").innerHTML = ""; labels = new Map();
    if (!NET.on) return;
    for (const c of U.cars) if (c.net) { const b = document.createElement("b"); b.textContent = c.who; $("nettags").append(b); labels.set(c, b); }
  }
  function frame() {
    if (!NET.on) return;
    requestAnimationFrame(frame);
    const nowT = performance.now(), gap = nowT - lastT; lastT = nowT;
    if (warm >= 0) { warm = gap < 150 ? warm + 1 : 0; if (warm >= 12) ready(); }
    if (goAt) { simT = NET.time(); simS = U.me.s; }
    const r = $("gl").getBoundingClientRect(), show = $("pause").hidden && (U.state === "race" || U.state === "count");
    for (const [c, b] of labels) {
      const d = c.s - U.me.s, p = I.at(c.s, c.lat, 1.95).project(G.cam);
      const ok = show && p.z < 1 && d > -6 && d < 350 && Math.abs(p.x) < 1.05;
      b.style.display = ok ? "" : "none";
      if (ok) { b.style.transform = `translate(${r.left + ((p.x + 1) / 2) * r.width}px,${r.top + ((1 - p.y) / 2) * r.height}px) translate(-50%,-100%)`; b.style.opacity = clamp(1.3 - d / 350, 0.4, 1); }
    }
  }
  /** Esc: the others keep driving, so this only covers the road. */
  NET.pause = (want) => {
    if (U.state !== "race" && U.state !== "count") return;
    const open = !$("pause").hidden;
    if (!want || open) { I.ps("hud"); return; }
    $("restart").hidden = true; $("plose").hidden = false;
    $("plose").textContent = "The race goes on without you while this is open.";
    document.querySelector("#pause h2").textContent = "Race menu";
    document.querySelector("#pause .garage").textContent = "Leave race";
    I.opts(); I.ps("pause");
  };

  /* ---------- after the race ---------- */
  NET.results = () => { U.state = "results"; send2(); results(); I.ps("results"); I.quiet(); };
  const send2 = () => say({ f: Math.round((U.me.fin || 0) * 1000) / 1000 });
  function results() {
    const my = race.ord.find((o) => o.me); my.fin = U.me.fin || 0;
    const rank = [...race.ord].sort((a, b) => (a.fin ? 0 : a.gone ? 2 : 1) - (b.fin ? 0 : b.gone ? 2 : 1) || (a.fin && b.fin ? a.fin - b.fin : (b.ref?.s || 0) - (a.ref?.s || 0)));
    const place = rank.indexOf(my) + 1;
    $("rt").textContent = place === 1 ? "You won" : "You finished " + I.nth(place);
    $("rl").innerHTML = rank.map((o, i) => `<li class="${o.me ? "me" : ""}"><b>${i + 1}</b><span>${o.me ? "You" : esc(o.name)}, ${esc(I.car(o.car).name)}</span><i>${o.fin ? I.clock(o.fin) : o.gone ? "Left" : "Still racing"}</i></li>`).join("");
    $("rs").innerHTML = `<li><span>Top speed</span><b>${I.speed(U.top)}</b></li>`;
    $("rg").hidden = true; $("again").hidden = false; $("again").textContent = "Back to the room";
    document.querySelector("#results .garage").textContent = "Leave the room";
  }
  function end() {
    clearInterval(sending); NET.on = false; goAt = 0; race = null; tags();
    set.mode = "net"; set.track = oldTrack; NET.drag = false;
    document.querySelector("#pause h2").textContent = "Paused";
    document.querySelectorAll(".garage").forEach((b) => (b.textContent = "Main menu"));
    $("restart").hidden = false;
    say({ busy: false, ld: 0, p: null, f: 0 });
  }
  /** Back to the lobby screen, still in the room if there is one. */
  NET.back = () => {
    if (isHost()) track = trackId(track ?? race?.track);
    end();
    I.Oa(() => { I.Hs(); if (room) view = "room"; else { view = "home"; note = "The room was closed. Create or join another."; } drawn = ""; const keep = note; NET.show(); note = keep; tell(); draw(); });
  };
  /** The grey button of the race menu and of the results. */
  NET.exit = async () => { if (U.state === "results") await quitRoom(); NET.back(); if (!room) note = ""; };

  /* ---------- touch controls, on phones and tablets ---------- */
  if (matchMedia("(pointer: coarse)").matches && !document.documentElement.classList.contains("phone")) {
    document.documentElement.classList.add("touch");
    const pad = document.createElement("div"); pad.id = "nettouch"; pad.hidden = true;
    pad.innerHTML = `<button class="l" data-tk="KeyA" aria-label="Lane left">\u2039</button><button class="r" data-tk="KeyD" aria-label="Lane right">\u203a</button><button class="b" data-tk="KeyS">Brake</button><button class="n" data-tk="Space">Nitro</button><button class="m" data-tk="Escape">Menu</button>`;
    document.body.append(pad);
    const key = (type, c) => document.body.dispatchEvent(new KeyboardEvent(type, { code: c, bubbles: true, cancelable: true }));
    const held = new Map();
    pad.addEventListener("pointerdown", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      e.preventDefault(); e.stopPropagation();
      held.set(e.pointerId, b); b.classList.add("on"); key("keydown", b.dataset.tk);
    });
    const up = (e) => { const b = held.get(e.pointerId); if (!b) return; held.delete(e.pointerId); b.classList.remove("on"); key("keyup", b.dataset.tk); };
    addEventListener("pointerup", up); addEventListener("pointercancel", up);
    pad.addEventListener("contextmenu", (e) => e.preventDefault());
    setInterval(() => {                    // the gas is automatic, and lifts while braking
      const driving = (U.state === "race" || U.state === "count") && $("pause").hidden;
      pad.hidden = !driving;
      G.key.KeyW = driving && !G.key.KeyS;
    }, 60);
  }

  const invited = window.P2P && /^#\d{5}$/.test(location.hash) ? location.hash.slice(1) : "";
  if (invited) history.replaceState(null, "", location.pathname);
  const first = setInterval(() => {        // this page is the online game: it opens on the room screen
    if (U.state !== "menu" || !$("load").hidden) return;
    clearInterval(first);
    if (!NET.open) NET.show();
    if (invited) { entry = invited; note = "You're invited. Type your name and tap Join."; drawn = ""; draw(); }
  }, 150);
})();
