/* An engine, running. Nothing is looped: every time a cylinder fires, its pulse is let into the pipe of its bank, no two
   quite alike, and what comes out of the pipe is what is heard. Fuel left over when the throttle shuts burns in the same
   pipe, so gurgles and cracks belong to the engine and are not laid over it.

   This function is also sent to the audio thread as text, so it must not use anything from outside itself.             */
export function synth(sr, v) {
  const TAU = Math.PI * 2;
  let seed = v.seed | 0 || 1;
  const rnd = () => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return (seed >>> 0) / 4294967296;
    },
    bell = () => rnd() + rnd() + rnd() - 1.5, // about -1 to 1, mostly near 0
    cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x),
    sm = (a, b, x) => {
      const t = cl((x - a) / (b - a));
      return t * t * (3 - 2 * t);
    },
    slow = (t) => 1 - Math.exp(-1 / (t * sr));
  // two-pole filters; `tune` may be called while they run
  const filter = () => {
    let b0 = 1,
      b1 = 0,
      b2 = 0,
      a1 = 0,
      a2 = 0,
      z1 = 0,
      z2 = 0;
    return {
      tune(type, f, q, db = 0) {
        const w = (TAU * cl(f, 20, sr * 0.45)) / sr,
          c = Math.cos(w),
          al = Math.sin(w) / (2 * q),
          A = 10 ** (db / 40),
          n = 1 / (1 + (type === 'peak' ? al / A : al));
        a1 = -2 * c * n;
        a2 = (1 - (type === 'peak' ? al / A : al)) * n;
        if (type === 'low') {
          b0 = b2 = ((1 - c) / 2) * n;
          b1 = (1 - c) * n;
        } else if (type === 'high') {
          b0 = b2 = ((1 + c) / 2) * n;
          b1 = -(1 + c) * n;
        } else if (type === 'band') {
          b0 = al * n;
          b1 = 0;
          b2 = -b0;
        } else {
          b0 = (1 + al * A) * n;
          b1 = a1;
          b2 = (1 - al * A) * n;
        }
        return this;
      },
      run(x) {
        const y = b0 * x + z1;
        z1 = b1 * x - a1 * y + z2;
        z2 = b2 * x - a2 * y;
        return y;
      },
    };
  };

  const to = { rpm: v.idle || 0, load: 0, boost: 0, v: 0, on: 0, cut: 0, braking: 0, inside: 0 }; // where the car is
  let rpm = to.rpm,
    load = 0,
    on = 0,
    boost = 0,
    road = 0,
    clock = 0;

  /* ---- the engine itself ---- */
  const fire = v.fire || [],
    F = fire.length,
    each = fire.map(() => 1 + bell() * (0.12 + v.rough * 1.1)), // no two cylinders breathe the same
    banks = [0, 1].map((b) => {
      const n = Math.max(4, Math.round(((2 * v.pipe * (b ? 1.13 : 1)) / 510) * sr));
      return { a: 0, b: 0, c: 0, d: 0, e: 0, line: new Float32Array(n), q: 0, lp: 0, gain: b ? 0.88 : 1 };
    }),
    late = []; // pulses still on their way down a long header: [samples left, bank, size, kind]
  let turn = 0,
    next = 0,
    wander = 0,
    drift = 0,
    // fuel in the pipe, and what it is about to do
    was = 0,
    fuel = 0,
    bubbling = false,
    bubble = 0,
    cracks = [],
    cutWas = 0,
    under = 0,
    power = 0.02,
    makeup = 1;
  const body = [filter(), filter(), filter(), filter(), filter(), filter()],
    air = filter(),
    hiss = filter().tune('low', 6500, 0.6),
    tick = filter().tune('band', 3600, 1.4),
    snap = filter().tune('band', 1900, 0.35),
    intake = filter();
  body[0].tune('high', 42, 0.7);
  body[1].tune('peak', 100, 0.9, v.low);
  body[2].tune('peak', v.body, 1, 3);
  body[3].tune('peak', v.body * 2.7, 1.1, 3);
  body[4].tune('peak', 2600, 0.8, v.high);

  /* ---- what is bolted to it ---- */
  const whistle = filter(),
    rush = filter(),
    valve = filter();
  let sigh = 0,
    flutter = 0,
    beat = 0,
    held = 0,
    mesh = 0,
    blower = 0,
    motor = 0,
    shake = 0,
    chordAt = null;
  const notes = [];
  if (v.kind === 'ev')
    for (const oct of [0.5, 1, 2, 4, 8])
      for (const c of v.chord) notes.push({ r: oct * c * (1 + bell() * 0.002), p: rnd() * TAU, g: 0, to: 0 });

  const kRpm = slow(0.012),
    kLoad = slow(0.02),
    kOn = slow(0.03),
    kRoad = slow(0.06),
    kPow = slow(0.35),
    kUnder = 1 - Math.exp((-TAU * 330) / sr),
    kDull = 1 - Math.exp((-TAU * 2600) / sr);

  function arrive(bank, size, kind) {
    const b = banks[bank];
    if (kind === 2) {
      // a crack: all edge
      b.a += size * 2.2;
      b.e += size;
    } else if (kind === 1) {
      // a bubble: slow and round
      b.c += size;
      b.a += size * 0.35;
    } else b.a += size;
  }
  /** Which cylinder fires now, and how well. */
  function fires(i, n, cyc) {
    const [bank, lag, loud] = fire[i],
      shut = load < 0.2,
      uneven = v.rough * (1.5 - n) * (shut ? 1.4 : 1),
      // on the limiter the spark is cut in handfuls
      dead = n > 0.992 && to.load > 0.5 && (clock * 14) % 1 < 0.5,
      size = loud * each[i] * (1 + bell() * uneven) * (0.2 + 0.8 * load ** 0.8) * (dead ? 0.12 : 1);
    let kind = 0,
      extra = 0;
    if (shut && v.gurgle && fuel > 0.05 && n > 0.2) {
      if ((bubble -= cyc / F) < 0) {
        bubbling = !bubbling;
        bubble = bubbling ? 0.08 + rnd() * 0.3 : 0.03 + rnd() * 0.12;
      }
      if (bubbling && rnd() < 0.1 + 0.09 * (8 / F)) {
        kind = 1;
        extra = v.gurgle * (0.4 + rnd() * rnd() * 1.5) * Math.min(1, fuel * 1.6);
      }
    }
    if (dead && rnd() < 0.12) {
      kind = 2;
      extra = 0.5;
    }
    late.push([lag * 0.001 * sr, bank, size, 0]);
    if (extra) late.push([rnd() * 0.004 * sr, bank, extra, kind]);
  }
  function engine(n, cyc, x) {
    // one after another, however fast it turns
    turn += 1 / (cyc * sr);
    while (F && turn * F >= next) {
      fires(next % F, n, cyc);
      if (++next >= F) {
        next = 0;
        turn -= 1;
      }
    }
    for (let i = late.length; i--;)
      if (--late[i][0] <= 0) {
        arrive(late[i][1], late[i][2], late[i][3]);
        late[i] = late[late.length - 1];
        late.pop();
      }
    for (let i = cracks.length; i--;)
      if (--cracks[i][0] <= 0) {
        arrive(rnd() < 0.5 && F > 6 ? 1 : 0, cracks[i][1], 2);
        cracks.splice(i, 1);
      }
    let out = 0,
      flow = 0;
    for (const b of banks) {
      // the valve opens hard and the pressure falls away; behind it follows a pull
      b.b += (b.a - b.b) * x.rise;
      b.a -= b.a * x.fall;
      b.d += (b.b - b.d) * x.tail;
      b.c -= b.c * x.round;
      b.e -= b.e * x.snap;
      const gas = b.b - 0.55 * b.d + b.c * 0.6,
        rough = (Math.abs(b.b) * 0.5 + b.c * 0.35 + b.e * 1.6) * (rnd() * 2 - 1),
        // the wave runs down the pipe and part of it comes back, upside down and duller
        back = b.line[b.q];
      b.lp += (back - b.lp) * kDull;
      const y = gas + b.a * x.edge + rough * x.grain + b.e * 0.5 - b.lp * x.back;
      b.line[b.q] = y;
      if (++b.q >= b.line.length) b.q = 0;
      out += (y - 0.35 * b.lp) * b.gain;
      flow += Math.abs(b.b);
    }
    // an open end throws the edges further than the hum under them
    under += (out - under) * kUnder;
    let s = out - under + under * x.under;
    s += intake.run(gasIn(flow)) * x.intake;
    return s;
  }
  const gasIn = (f) => f * (0.75 + 0.5 * rnd());

  function control(n) {
    const lift = was > 0.55 && to.load < 0.2;
    was += (to.load - was) * 0.25;
    if (to.load > 0.5) fuel = 1;
    if (lift && n > 0.42 && !to.cut && v.kind !== 'ev') {
      was = 0;
      if (v.crack) {
        const many = 2 + Math.floor(rnd() * (1.5 + 3 * v.crack));
        let t = 0.05 + rnd() * 0.04;
        for (let i = 0; i < many; i++, t += 0.055 + rnd() * 0.05)
          cracks.push([t * sr, (0.8 + rnd() * 0.9) * (0.6 + 0.6 * v.crack), 2]);
        for (let i = 0; i < 3 * v.crack; i++) cracks.push([(0.45 + rnd() * 1.1) * sr, 0.3 + rnd() * 0.7, 2]);
      } else if (!v.gurgle) for (let i = 0; i < 3 * v.pop; i++) cracks.push([(0.08 + rnd() * 0.8) * sr, 0.15 + rnd() * 0.3, 2]);
    }
    if (to.cut && !cutWas && load > 0.5 && F) {
      cracks.push([0.03 * sr, v.crack ? 0.8 + 0.7 * v.crack : 0.35 + rnd() * 0.3, 2]);
    }
    if (v.turbo && held > 0.5 && (to.load < 0.2 || to.cut)) {
      // shut the throttle on a blowing turbo and the air has to go somewhere
      const open = 0.35 + 0.65 * v.down;
      if (!to.cut || v.down >= 0.5) {
        if (v.flutter) flutter = held * open;
        sigh = held * open * (v.flutter ? 0.45 : 1);
      }
      beat = 0;
      held = 0;
    } else held = Math.max(to.boost * (to.load > 0.2 ? 1 : 0), held * 0.9);
    if (to.bang) {
      to.bang = 0;
      for (const t of [0, 0.06 + rnd() * 0.03, 0.13 + rnd() * 0.05]) cracks.push([t * sr + 1, 0.9 + rnd() * 0.6, 2]);
    }
    cutWas = to.cut;
  }

  /** Fills `out` with the next samples. */
  function run(out) {
    const N = out.length,
      dt = N / sr;
    clock += dt;
    drift += (bell() * 0.5 - drift) * Math.min(1, dt * 9);
    wander += (bell() - wander) * Math.min(1, dt * 30);
    const n0 = cl(rpm / v.red, 0, 1.05),
      ev = v.kind === 'ev',
      steady = ev ? 1 : 1 + drift * (0.004 + 0.02 * (1 - n0) ** 3) + wander * 0.002,
      goal = Math.max(ev ? 0 : 350, to.rpm) * steady,
      gas = to.cut ? 0 : to.load,
      cyc = 120 / Math.max(300, rpm),
      // a burst of gas lasts a part of the turn, and never less than the valve needs
      tau = 0.00016 + cyc * 0.0055,
      x = {
        rise: Math.min(0.9, 1 / (tau * sr * (1.25 - 0.75 * load))),
        fall: 1 / (tau * sr * 1.15),
        tail: 1 / (tau * sr * 3.4),
        round: 1 / (0.0032 * sr),
        snap: 1 / (0.0024 * sr),
        edge: 0.1 + 0.42 * load * v.edge,
        grain: 0.7 + 0.9 * load,
        back: 0.3 - 0.08 * load,
        under: v.under * (1.1 - 0.5 * n0),
        intake: (v.turbo ? 0.12 : 0.4) * load * (0.3 + 0.7 * n0),
      };
    control(n0);
    fuel *= Math.exp(-dt / 1.6);
    intake.tune('band', 210 + n0 * 420, 1.1);
    body[5].tune('low', (v.cut[0] + (v.cut[1] - v.cut[0]) * load) * (1.15 + 0.6 * n0) * (to.inside ? 0.36 : 1), 0.6);
    air.tune('band', 500 + n0 * 1500, 0.5);
    const spool = v.turbo ? boost : 0;
    whistle.tune('band', 2300 + spool * 4300 + wander * 60, 22);
    rush.tune('band', 700 + spool * 1500, 0.6);
    valve.tune('band', 1500 + 2600 * (sigh > flutter ? sigh : flutter * 0.4), 0.7);
    if (ev) hum(n0, dt);
    const // how loud it ought to be; the pipe's own resonances are only half evened out
      want = (0.125 + 0.07 * load + 0.045 * n0) * (1 + 1.3 * (1 - n0) ** 3 * (1 - load)),
      floor = (0.02 + 0.075 * load) * (0.3 + n0);
    makeup = (0.2 / Math.sqrt(power + 1e-7)) ** 0.85;
    for (let i = 0; i < N; i++) {
      rpm += (goal - rpm) * kRpm;
      load += (gas - load) * kLoad;
      on += (to.on - on) * kOn;
      boost += (to.boost - boost) * kRoad;
      road += (to.v - road) * kRoad;
      const n = rpm / v.red,
        w = rnd() * 2 - 1;
      let y;
      if (ev) y = electric(n, w);
      else {
        const s = engine(n, 120 / Math.max(300, rpm), x),
          loud = s * s;
        // bangs are not to pull the level down
        power += (Math.min(loud, power * 9 + 1e-6) - power) * kPow;
        y = s * makeup * v.drive;
        // hot gas squashes the push more than the pull
        y = y > 0 ? y / (1 + 0.55 * y) : y / (1 - 0.3 * y);
        for (const f of body) y = f.run(y);
        y = (y * want * 4.2) / (0.7 + 0.5 * v.drive);
        // gas rushing past, and the clatter of the valves
        y += air.run(w) * floor * 1.9 + hiss.run(w) * floor * 0.5;
        // a bang is heard past the silencer, edge and all
        const bang = banks[0].e + banks[1].e;
        if (bang > 0.001) y += snap.run(w) * Math.min(1.2, bang) * 0.75 * (to.inside ? 0.3 : 1);
        y += tick.run(w * Math.max(0, Math.sin(turn * TAU * F)) ** 6) * 0.02 * (1 - load * 0.6);
      }
      if (v.turbo) {
        y += whistle.run(w) * spool * load * (0.05 + 0.13 * v.down) + rush.run(w) * spool * load * v.down * 0.16;
        if (sigh > 0.002 || flutter > 0.002) {
          beat += (13 + 17 * flutter) / sr;
          const chop = beat % 1;
          y += valve.run(w) * (sigh * 0.55 + flutter * 1.25 * (chop < 0.45 ? Math.sin((chop / 0.45) * Math.PI) : 0));
          sigh *= 1 - 1 / (0.13 * sr);
          flutter *= 1 - 1 / (0.24 * sr);
        }
      }
      if (v.blown) {
        // two rotors rubbing the air, never quite in time
        blower += ((rpm / 60) * 11.3 * (1 + wander * 0.004)) / sr;
        shake += (w - shake) * 0.02;
        const p = blower * TAU;
        y +=
          (Math.sin(p + shake) + 0.45 * Math.sin(p * 2 + shake * 3) + 0.2 * w) *
          n *
          n *
          (0.006 + 0.028 * load) *
          (1 + 0.4 * Math.sin((p / 11.3) * 2));
      }
      if (v.whine) {
        // gear teeth, and the hybrid motors behind them: a note with grit in it
        mesh += ((rpm / 60) * v.teeth) / sr;
        motor += (170 + road * 15) / sr;
        shake += (w - shake) * 0.03;
        const pull = 0.4 + 0.6 * Math.max(load, to.braking ? 0.8 : 0),
          a = mesh * TAU,
          b = motor * TAU;
        y +=
          v.whine *
          pull *
          (0.022 * n * n * (Math.sin(a + shake * 2) + 0.5 * Math.sin(2 * a + shake * 4)) * (0.75 + 0.5 * Math.sin(a / v.teeth)) +
            0.03 * sm(4, 32, road) * (Math.sin(b + shake) + 0.5 * Math.sin(3 * b + shake * 3) + 0.22 * Math.sin(5.02 * b)));
      }
      out[i] = y * on;
    }
    if (turn > 1e6) turn %= 1;
    return out;
  }
  /* ---- an electric motor: a deep chord that climbs, with new notes coming in below as the old ones leave ---- */
  function hum(n) {
    const f = v.top * Math.max(0.05, n),
      mid = 130 + 190 * n;
    chordAt = f;
    for (const q of notes) {
      const h = q.r * f;
      q.to = h > 45 && h < 2600 ? Math.exp(-((Math.log2(h / mid) / (h > mid ? 1.5 : 0.9)) ** 2)) : 0;
    }
  }
  function electric(n, w) {
    let y = 0;
    shake += (w - shake) * 0.01;
    for (const q of notes) {
      q.g += (q.to - q.g) * 0.0006;
      if (q.g < 0.004) continue;
      q.p += (q.r * chordAt * TAU) / sr;
      if (q.p > TAU) q.p -= TAU;
      y += Math.sin(q.p + shake * 1.5) * q.g;
    }
    // the current growls: the chord is squeezed, and breathes with the turning of the motor
    motor += Math.max(0.5, rpm / 60) / sr;
    y = Math.tanh(y * (0.35 + 0.65 * load)) * (0.86 + 0.14 * Math.sin(motor * TAU));
    y += air.run(w) * 0.12 * (0.2 + load) * (0.2 + n);
    return body[5].run(y) * (0.09 + 0.17 * n + 0.09 * load) * cl(0.35 + n * 8);
  }
  return {
    to,
    run,
    get rpm() {
      return rpm;
    },
  };
}
