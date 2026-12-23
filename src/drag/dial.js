import { clamp, lerp } from '../engine/util.js';
import { TUNING } from './physics.js';
/* The rev counter: a dark glass face with a lit scale and a glowing needle.

   In the red the needle trembles. On a gear change it flares and sweeps back to the revs of the new gear, timed by the
   car's own gear change, so the sweep is always over before the next gear is in.                                      */
export const DIAL = {
  sweep: 0.85, // share of the gear change that the sweep takes
  shake: 0.008, // how far the needle trembles as it enters the red, in radians
  more: 0.012, // ...and how much more at the limiter
};
export const ZONE = { amber: '#ffb01f', green: '#35ff77', red: '#ff2f22' };
const ICE = '#7fdcff',
  FN = '"Saira Condensed","Arial Narrow",sans-serif',
  X = 320,
  Y = 330,
  R = 272,
  BOX = { w: 122, h: 146, r: 16 }, // the gear sits in this, clear of the needle's inner end
  // light fades out over these steps, as shares of how far it reaches
  SOFT = [1, 0.82, 0.65, 0.49, 0.34, 0.2];

/** Where the needle is drawn, which is not always where the revs are. */
export class Needle {
  constructor(still = false) {
    this.still = still; // for players who asked their device for less motion
    this.car = null;
  }
  /** Returns { rpm, from, kick, shake }: kick runs from 1 to 0 during a gear change, shake is an angle. */
  read(c, now) {
    const s = c.s;
    if (this.car !== c) {
      this.car = c;
      this.left = this.total = 0;
      this.rpm = this.from = c.rpm;
    }
    if (c.shiftT > this.left) {
      this.total = c.shiftT;
      this.from = this.rpm;
    }
    this.left = c.shiftT;
    const k = this.left > 0 ? clamp((1 - this.left / this.total) / DIAL.sweep) : 1,
      kick = 1 - k,
      over = s.redline * TUNING.over,
      deep = clamp((c.rpm - over) / (s.redline - over));
    this.rpm = lerp(c.rpm, this.from, kick ** 3);
    let shake = 0;
    if (c.rpm > over && !kick && !c.blown && !this.still)
      shake = (DIAL.shake + DIAL.more * deep) * (0.6 * Math.sin(now * 0.19) + 0.4 * Math.sin(now * 0.127 + 1));
    return { rpm: this.rpm, from: this.from, kick, shake };
  }
}

export function makeDial(cv, still) {
  const g = cv.getContext('2d'),
    face = document.createElement('canvas'),
    f = face.getContext('2d'),
    needle = new Needle(still);
  face.width = cv.width;
  face.height = cv.height;
  let key = '';

  /** The parts that only change with the gear: glass, unlit scale, marks and figures. */
  function drawFace(s, mx, top, A, zones) {
    f.clearRect(0, 0, face.width, face.height);
    const glass = f.createRadialGradient(X, Y, 60, X, Y, R + 26);
    glass.addColorStop(0, 'rgba(16,24,32,.9)');
    glass.addColorStop(0.7, 'rgba(8,11,16,.86)');
    glass.addColorStop(1, 'rgba(4,6,9,.92)');
    f.fillStyle = glass;
    f.beginPath();
    f.arc(X, Y, R + 26, 0, 7);
    f.fill();
    f.setLineDash([9, 4]);
    f.lineWidth = 26;
    f.strokeStyle = 'rgba(127,220,255,.16)';
    f.beginPath();
    f.arc(X, Y, R, A(0), A(top));
    f.stroke();
    f.setLineDash([]);
    for (const [a, b, col, w] of zones) {
      f.beginPath();
      f.arc(X, Y, R, A(a), A(b));
      // black first, so the zone's own edge stays sharp over the scale
      f.lineWidth = w;
      f.strokeStyle = '#06080b';
      f.stroke();
      f.globalAlpha = 0.62;
      f.strokeStyle = col;
      f.stroke();
      f.globalAlpha = 1;
    }
    f.fillStyle = 'rgba(2,4,7,.85)';
    f.beginPath();
    f.roundRect(X - BOX.w / 2, Y - 8 - BOX.h / 2, BOX.w, BOX.h, BOX.r);
    f.fill();
    f.textAlign = 'center';
    f.textBaseline = 'middle';
    const u = s.ev ? 10000 / s.redline : 1;
    for (let i = 0; i <= Math.floor(mx) * 2; i++) {
      const v = (i * 500) / u,
        a = A(v),
        big = i % 2 === 0,
        c0 = Math.cos(a),
        s0 = Math.sin(a),
        red = v >= s.redline * TUNING.over;
      f.beginPath();
      f.moveTo(X + c0 * (R - 22), Y + s0 * (R - 22));
      f.lineTo(X + c0 * (R - (big ? 40 : 30)), Y + s0 * (R - (big ? 40 : 30)));
      f.lineWidth = big ? 5 : 2.5;
      f.strokeStyle = red ? '#ff6a5e' : '#bfeaff';
      f.stroke();
      if (big && (mx <= 9 || i % 4 === 0)) {
        f.fillStyle = red ? '#ff8a80' : '#e6f7ff';
        f.font = `600 36px ${FN}`;
        f.fillText(s.ev ? i * 5 : i / 2, X + c0 * (R - 66), Y + s0 * (R - 66));
      }
    }
  }

  /** o: { speed, unit, flash }, flash being what is left, 1 to 0, of the light for a perfect shift. */
  return (c, o) => {
    const s = c.s,
      mx = s.ev ? 10.4 : Math.ceil(s.redline / 1000 + 0.6),
      top = s.ev ? (mx * s.redline) / 10 : mx * 1000,
      A = (v) => Math.PI * (0.9 + 1.2 * clamp(v / top)),
      over = s.redline * TUNING.over,
      last = c.gear >= s.gears.length,
      green = c.launched ? c.shifts[c.gear - 1] : c.zone,
      amber = c.launched ? [s.redline * TUNING.good, green[0]] : null,
      zones = [];
    if (amber && !last) zones.push([...amber, ZONE.amber, 28, 'amber']);
    zones.push([over, top, ZONE.red, 28, 'red']);
    if (!c.launched || !last) zones.push([...green, ZONE.green, 40, 'green']);
    const k = [s.redline, top, c.launched, last, ...green, document.fonts?.status].join();
    if (k !== key) {
      key = k;
      drawFace(s, mx, top, A, zones);
    }
    const n = needle.read(c, performance.now()),
      zoneAt = (v) => (c.blown ? '' : [...zones].reverse().find((z) => v >= z[0] && v <= z[1])?.[4] || ''),
      now = zoneAt(c.rpm),
      col = ZONE[zoneAt(n.kick > 0 ? n.from : c.rpm)] || ICE,
      a = A(n.rpm) + n.shake,
      arc = (p, q, w, ink, alpha, r = R) => {
        g.globalAlpha = alpha;
        g.lineWidth = w;
        g.strokeStyle = ink;
        g.beginPath();
        g.arc(X, Y, r, p, q);
        g.stroke();
      };
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.clearRect(0, 0, cv.width, cv.height);
    g.drawImage(face, 0, 0);
    // light adds up, which is what makes it glow; blurred shadows would cost far more
    g.globalCompositeOperation = 'lighter';
    // the rim takes the colour of the zone, to be read from the corner of the eye
    const rim = o.flash > 0 ? ZONE.green : now ? ZONE[now] : ICE,
      lit = o.flash > 0 ? o.flash : now ? 1 : 0.3;
    for (const w of SOFT) arc(0, 7, 6 + 22 * w, rim, 0.1 * lit, R + 27);
    arc(0, 7, 6, rim, 0.95 * lit, R + 27);
    if (o.flash > 0) {
      g.globalAlpha = 0.22 * o.flash;
      g.fillStyle = ZONE.green;
      g.beginPath();
      g.arc(X, Y, R + 26, 0, 7);
      g.fill();
    }
    // the scale fills with light up to the needle, each zone in its own colour
    let at = 0;
    for (const [p, q, ink, w, id] of [...zones].sort((k, l) => k[0] - l[0]).concat([[top, top, ICE, 0, '']])) {
      const end = Math.min(p, n.rpm);
      if (end > at) {
        g.setLineDash([9, 4]);
        g.lineDashOffset = (A(at) - A(0)) * R;
        arc(A(at), A(end), 26, ICE, 0.75);
        g.setLineDash([]);
        for (const k of SOFT) arc(A(at), A(end), 26 + 26 * k, ICE, 0.035);
      }
      if (id && id === now) {
        arc(A(p), A(q), w + 10, ink, 0.9);
        for (const k of SOFT) arc(A(p), A(q), w + 10 + 26 * k, ink, 0.1);
      } else if (n.rpm > p && q > p) arc(A(p), A(Math.min(q, n.rpm)), w, ink, 0.4);
      at = Math.max(at, q);
    }
    // engine heat, once it has been held in the red
    if (c.stress > 0.05) arc(A(0), A(top * clamp(c.stress / TUNING.blow)), 8, ZONE.red, 1, R - 98);
    // a gear change: the light the needle leaves behind as it sweeps back
    if (n.kick > 0 && n.from > n.rpm) {
      arc(A(n.rpm), A(n.from), 150, col, 0.3 * n.kick, R - 80);
      arc(A(n.rpm), A(n.from), 26, col, 0.8 * n.kick);
    }
    const c0 = Math.cos(a),
      s0 = Math.sin(a),
      hot = n.kick > 0 ? n.kick : now === 'red' ? 0.6 : 0;
    g.lineCap = 'round';
    for (const [w, ink, alpha] of [
      ...SOFT.map((k) => [9 + (26 + 26 * hot) * k, col, 0.1 + 0.07 * hot]),
      [9, col, 1],
      [4, '#fff', 1],
    ]) {
      g.globalAlpha = alpha;
      g.lineWidth = w;
      g.strokeStyle = ink;
      g.beginPath();
      g.moveTo(X + c0 * 112, Y + s0 * 112);
      g.lineTo(X + c0 * (R + 8), Y + s0 * (R + 8));
      g.stroke();
    }
    g.lineCap = 'butt';
    // the gear in its box, which jumps as it changes
    const t =
        s.ev && !c.launched ? Math.round((c.rpm / s.redline) * 100) + '%' : s.gears.length < 2 ? 'D' : c.launched ? c.gear : 'N',
      ink = c.launched && last && now !== 'red' ? ICE : ZONE[now] || ICE;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    const box = (w, tint, alpha) => {
      g.globalAlpha = alpha;
      g.lineWidth = w;
      g.strokeStyle = tint;
      g.beginPath();
      g.roundRect(X - BOX.w / 2, Y - 8 - BOX.h / 2, BOX.w, BOX.h, BOX.r);
      g.stroke();
    };
    for (const k of SOFT) box(4 + 22 * k, ink, 0.05 + 0.08 * n.kick);
    box(4, ink, 0.9);
    g.font = `700 ${Math.round((String(t).length > 1 ? 60 : 140) * (1 + 0.14 * n.kick))}px ${FN}`;
    g.strokeStyle = ink;
    for (const k of SOFT) {
      g.globalAlpha = 0.07 + 0.05 * n.kick;
      g.lineWidth = 28 * k;
      g.strokeText(t, X, Y + 2);
    }
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.fillStyle = now ? ink : '#f2fbff';
    g.fillText(t, X, Y + 2);
    g.fillStyle = '#f2fbff';
    g.font = `700 66px ${FN}`;
    g.fillText(o.speed, X, Y + 112);
    g.font = `600 28px ${FN}`;
    g.fillStyle = '#a9dff5';
    g.fillText(o.unit, X, Y + 154);
  };
}
