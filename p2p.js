/* Kaido Nights Online: rooms without any account, for the GitHub page.
   Browsers talk straight to each other (WebRTC) through PeerJS. Its free public server only introduces them.
   The player who creates a room is its hub: guests connect to the hub, which passes everybody's state on.
   It offers the same calls as the `room` capability of claude.ai, so net.js works with either one. */
(() => {
  const LIB = "https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js", PREFIX = "kaido-nights-yav1d-";
  const MAX = 10, BEAT = 2000, DEAD = 12000, RATE = 50;
  const load = () => window.Peer ? Promise.resolve() : new Promise((ok, no) => {
    const s = document.createElement("script"); s.src = LIB; s.onload = ok;
    s.onerror = () => { s.remove(); no({ code: "upstream_error" }); }; document.head.append(s);
  });
  const plain = (v) => v && typeof v === "object" && !Array.isArray(v) && JSON.stringify(v).length <= 4096;

  /** @param make true to open the room, false to join one that is open */
  async function join(name, make) {
    await load();
    const code = name.replace(/^kn-/, ""), peer = make ? new window.Peer(PREFIX + code) : new window.Peer();
    const id = await new Promise((ok, no) => {
      const t = setTimeout(() => { peer.destroy(); no({ code: "upstream_error" }); }, 15000);
      peer.on("open", (i) => { clearTimeout(t); ok(i); });
      peer.on("error", (e) => { clearTimeout(t); peer.destroy(); no({ code: e.type === "unavailable-id" ? "taken" : "upstream_error" }); });
    });
    const people = new Map([[id, {}]]), links = new Map();       // everybody's state; who we hold a line to
    let subs = [], snap = [], over = false, dirty = false, timer = 0, flush = 0;
    const fire = () => {
      snap = [...people].map(([p, v]) => ({ peer: p, by: null, isMe: p === id, sameTab: p === id, kind: "viewer", guest: false, presence: v }));
      subs.forEach((s) => s.fn({ peers: snap }));
    };
    const post = (msg, but) => { for (const [p, l] of links) if (p !== but && l.c.open) l.c.send(msg); };
    const beat = () => post({ p: id, v: people.get(id) });
    const drop = (p) => { const l = links.get(p); links.delete(p); try { l?.c.close(); } catch {} if (people.delete(p)) { post({ p, bye: 1 }); fire(); } };
    const end = (tell) => { if (over) return; over = true; clearInterval(timer); clearInterval(flush); const s = subs; subs = []; setTimeout(() => peer.destroy(), 150); if (tell) s.forEach((x) => x.err?.({ code: "upstream_error" })); };
    const heard = (from, m) => {
      const l = links.get(from); if (l) l.at = Date.now();
      if (over || !m || typeof m !== "object") return;
      const p = make ? from : String(m.p).slice(0, 80);          // a guest can only speak for itself
      if (p === id) return;
      if (m.bye) { if (make) drop(p); else { people.delete(p); fire(); } return; }
      if (!plain(m.v)) return;
      const fresh = !people.has(p);
      if (fresh && people.size >= MAX) return;
      people.set(p, m.v);
      if (make) { post({ p, v: m.v }, p); if (fresh) for (const [q, v] of people) if (q !== p) links.get(p)?.c.send({ p: q, v }); }
      fire();
    };
    const wire = (c) => {
      c.on("data", (m) => heard(c.peer, m));
      c.on("close", () => (make ? drop(c.peer) : end(true)));
      c.on("error", () => (make ? drop(c.peer) : end(true)));
    };
    if (make) peer.on("connection", (c) => {
      if (links.size >= MAX) return c.close();
      wire(c); c.on("open", () => { links.set(c.peer, { c, at: Date.now() }); c.send({ p: id, v: people.get(id) }); });
    });
    else await new Promise((ok, no) => {
      const c = peer.connect(PREFIX + code, { reliable: true, serialization: "json" });
      const bad = (e) => { clearTimeout(t); end(false); no({ code: e }); }, t = setTimeout(() => bad("no_route"), 20000);
      peer.on("error", (e) => bad(e.type === "peer-unavailable" ? "no_room" : "upstream_error"));
      c.on("open", () => { clearTimeout(t); links.set(c.peer, { c, at: Date.now() }); wire(c); ok(); });
    });
    // the introducing server may hang up; the lines between players stay, but newcomers need it
    peer.on("disconnected", () => { if (!over) setTimeout(() => { try { if (!over && !peer.destroyed) peer.reconnect(); } catch {} }, 1500); });
    timer = setInterval(() => {
      beat();
      for (const [p, l] of links) if (Date.now() - l.at > DEAD) { if (make) drop(p); else end(true); }
    }, BEAT);
    flush = setInterval(() => { if (dirty) { dirty = false; beat(); } }, RATE);
    addEventListener("pagehide", () => { post({ p: id, bye: 1 }); });
    fire();
    return {
      name, peers: () => snap,
      async presence(patch) {
        if (over) return;
        const o = { ...people.get(id) };
        for (const k in patch) if (patch[k] === null) delete o[k]; else o[k] = patch[k];
        people.set(id, o); dirty = true; fire();
      },
      onPeers(fn, err) { const s = { fn, err }; subs.push(s); setTimeout(() => subs.includes(s) && fn({ peers: snap })); return () => { subs = subs.filter((x) => x !== s); }; },
      onConnection() { return () => {}; },
      async leave() { post({ p: id, bye: 1 }); subs = []; end(false); },
    };
  }
  window.P2P = { join, p2p: true };
})();
