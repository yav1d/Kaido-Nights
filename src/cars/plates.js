// Number plates: one drawing routine per style, shared by the cars and the garage picker.
import * as THREE from 'three';
const FN = '"DIN Condensed","Bahnschrift SemiCondensed","Saira Condensed","Arial Narrow",Arial,sans-serif',
  AR = '"Geeza Pro","Segoe UI","Noto Sans Arabic",Tahoma,Arial,sans-serif',
  JA = '"Yu Gothic","Hiragino Sans","Noto Sans JP",sans-serif';
const AD = '٠١٢٣٤٥٦٧٨٩',
  ar = (s) => s.replace(/\d/g, (d) => AD[d]),
  AL = {
    A: 'أ',
    B: 'ب',
    J: 'ح',
    D: 'د',
    R: 'ر',
    S: 'س',
    X: 'ص',
    T: 'ط',
    E: 'ع',
    G: 'ق',
    K: 'ك',
    L: 'ل',
    Z: 'م',
    N: 'ن',
    H: 'ه',
    U: 'و',
    V: 'ى',
    M: 'م',
    W: 'و',
    Y: 'ي',
    F: 'ف',
    Q: 'ق',
    C: 'س',
    I: 'ي',
    O: 'و',
    P: 'ب',
  };
const digits = (s) => s.replace(/\D/g, ''),
  letters = (s) => s.replace(/[^A-Z]/g, '');
// text squeezed to fit a width, vertically centred on cap height
function put(g, t, x, y, w, h, { f = FN, c = '#111', wt = 700, al = 'center', sp = 0 } = {}) {
  if (!t) return;
  g.save();
  g.fillStyle = c;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.font = `${wt} ${h * 1.36}px ${f}`;
  if ('letterSpacing' in g) g.letterSpacing = sp + 'px';
  const m = g.measureText(t),
    k = Math.min(1, w / m.width),
    cx = al === 'left' ? x + (m.width * k) / 2 : al === 'right' ? x - (m.width * k) / 2 : x;
  g.translate(cx, y + (f === FN ? h * 0.49 : h * 0.4));
  g.scale(k, 1);
  g.fillText(t, sp / 2, 0);
  g.restore();
}
const spread = (g, s, x0, x1, y, h, o) => {
  const n = [...s];
  n.forEach((c, i) => put(g, c, x0 + ((x1 - x0) * (i + 0.5)) / n.length, y, ((x1 - x0) / n.length) * 0.95, h, o));
};
const face = (g, w, h, c, line = '#111', lw = 7) => {
  g.fillStyle = c;
  g.beginPath();
  g.roundRect(0, 0, w, h, 20);
  g.fill();
  if (line) {
    g.strokeStyle = line;
    g.lineWidth = lw;
    g.beginPath();
    g.roundRect(9, 9, w - 18, h - 18, 15);
    g.stroke();
  }
};
const band = (g, x, w, h, c, t, tc = '#fff') => {
  g.fillStyle = c;
  g.fillRect(x, 13, w, h - 26);
  put(g, t, x + w / 2, h * 0.72, w * 0.8, h * 0.25, { c: tc });
};
const stars = (g, x, y, r) => {
  g.fillStyle = '#ffd21a';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * 6.283,
      cx = x + Math.cos(a) * r,
      cy = y + Math.sin(a) * r;
    g.beginPath();
    for (let k = 0; k < 10; k++) {
      const q = k & 1 ? r * 0.07 : r * 0.17,
        b = (k / 10) * 6.283 - 1.571;
      g.lineTo(cx + Math.cos(b) * q, cy + Math.sin(b) * q);
    }
    g.fill();
  }
};
const eu = (g, h, t) => {
  band(g, 13, 76, h, '#0b3fa8', t);
  stars(g, 51, h * 0.33, 25);
};
const seal = (g, x, y, r, c) => {
  g.fillStyle = c;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
  g.fillStyle = '#e8e6da';
  g.beginPath();
  g.arc(x, y, r * 0.66, 0, 7);
  g.fill();
  g.fillStyle = c;
  g.beginPath();
  g.arc(x, y, r * 0.3, 0, 7);
  g.fill();
};
const W = 1040,
  H = 220,
  TW = 680,
  TH = 340;
// wide plates are 520 x 110 mm, tall ones 340 x 170 mm
export const PLATES = {
  jp: {
    name: 'Japan',
    tall: 1,
    eg: '33-90',
    d(g, t) {
      face(g, TW, TH, '#eceee9', '#1d5a3c', 6);
      put(g, '湾岸 330', TW / 2, 66, 420, 56, { f: JA, c: '#1d5a3c' });
      put(g, 'よ', 66, 214, 70, 58, { f: JA, c: '#1d5a3c' });
      put(g, t, TW / 2 + 36, 214, 500, 158, { c: '#1d5a3c', sp: 4 });
    },
  },
  de: {
    name: 'Germany',
    eg: 'M CS 4221',
    d(g, t) {
      face(g, W, H, '#f4f4f0');
      eu(g, H, 'D');
      const p = t.split(' ');
      if (p.length > 1 && p[0].length < 4) {
        const a = 150 + p[0].length * 42;
        put(g, p[0], 128 + p[0].length * 42, H / 2, p[0].length * 86, 134);
        seal(g, a + p[0].length * 42 + 18, 72, 24, '#c8641a');
        seal(g, a + p[0].length * 42 + 18, 146, 27, '#8c9aa5');
        put(g, p.slice(1).join(' '), (a + p[0].length * 42 + 60 + W - 30) / 2, H / 2, W - 30 - (a + p[0].length * 42 + 66), 134, {
          sp: 4,
        });
      } else put(g, t, 560, H / 2, 880, 134, { sp: 6 });
    },
  },
  uk: {
    name: 'United Kingdom',
    eg: 'KN26 KDO',
    d(g, t) {
      face(g, W, H, '#f6c21c', null);
      band(g, 13, 76, H, '#1c3f94', 'UK');
      put(g, t, 560, H / 2, 880, 146, { sp: 8 });
    },
  },
  fr: {
    name: 'France',
    eg: 'GT-812-KN',
    d(g, t) {
      face(g, W, H, '#f4f4f0', null);
      eu(g, H, 'F');
      band(g, W - 89, 76, H, '#0b3fa8', '75');
      put(g, t, W / 2, H / 2, 820, 136, { sp: 4 });
    },
  },
  it: {
    name: 'Italy',
    eg: 'FZ 812KN',
    d(g, t) {
      face(g, W, H, '#f4f4f0', null);
      eu(g, H, 'I');
      band(g, W - 89, 76, H, '#0b3fa8', 'MO', '#ffd21a');
      put(g, t, W / 2, H / 2, 820, 136, { sp: 4 });
    },
  },
  es: {
    name: 'Spain',
    eg: '4812 KDN',
    d(g, t) {
      face(g, W, H, '#f4f4f0');
      eu(g, H, 'E');
      put(g, t, 560, H / 2, 880, 136, { sp: 8 });
    },
  },
  nl: {
    name: 'Netherlands',
    eg: 'K-482-DN',
    d(g, t) {
      face(g, W, H, '#f5b800');
      eu(g, H, 'NL');
      put(g, t, 560, H / 2, 880, 134, { sp: 4 });
    },
  },
  dxb: {
    name: 'Dubai',
    eg: 'K 725',
    d(g, t) {
      face(g, W, H, '#f7f7f5');
      const l = letters(t) || 'K',
        n = digits(t);
      put(g, l, 120, H / 2, 150, 138);
      put(g, 'دبي', 300, 78, 150, 66, { f: AR });
      put(g, 'DUBAI', 300, 156, 150, 44);
      put(g, n || t, 700, H / 2, 600, 144, { sp: 14 });
    },
  },
  auh: {
    name: 'Abu Dhabi',
    eg: '17 4410',
    d(g, t) {
      face(g, W, H, '#f7f7f5');
      const p = t.split(' '),
        a = p.length > 1 ? p[0] : '17',
        b = p.length > 1 ? p.slice(1).join(' ') : t;
      g.fillStyle = '#b5121b';
      g.fillRect(13, 13, 170, H - 26);
      put(g, a, 98, H / 2, 140, 124, { c: '#fff' });
      put(g, 'أبوظبي', 300, 78, 180, 54, { f: AR });
      put(g, 'U.A.E', 300, 156, 150, 42);
      put(g, b, 715, H / 2, 570, 142, { sp: 12 });
    },
  },
  ksa: {
    name: 'Saudi Arabia',
    tall: 1,
    eg: '7253 KSR',
    d(g, t) {
      face(g, TW, TH, '#f5f5f2', '#111', 6);
      const n = digits(t) || '7',
        l = letters(t) || 'K',
        x = TW - 92;
      g.fillStyle = '#111';
      g.fillRect(x, 12, 5, TH - 24);
      g.fillRect(12, TH / 2 - 2, x - 12, 5);
      g.fillRect(x * 0.54, 12, 5, TH - 24);
      spread(g, ar(n), 36, x * 0.54 - 18, 92, 86, { f: AR });
      spread(
        g,
        [...l]
          .map((c) => AL[c] || c)
          .reverse()
          .join(''),
        x * 0.54 + 18,
        x - 16,
        88,
        72,
        { f: AR },
      );
      spread(g, n, 36, x * 0.54 - 18, TH * 0.745, 112);
      spread(g, l, x * 0.54 + 18, x - 16, TH * 0.745, 112);
      put(g, 'السعودية', x + 46, 52, 72, 30, { f: AR });
      ['K', 'S', 'A'].forEach((c, i) => put(g, c, x + 46, 124 + i * 56, 50, 40));
      g.beginPath();
      g.arc(x + 46, 300, 14, 0, 7);
      g.fillStyle = '#111';
      g.fill();
    },
  },
  qa: {
    name: 'Qatar',
    eg: '281725',
    d(g, t) {
      face(g, W, H, '#f7f7f5', '#7a1538', 8);
      g.fillStyle = '#7a1538';
      g.beginPath();
      g.moveTo(13, 13);
      g.lineTo(205, 13);
      for (let i = 0; i < 9; i++) {
        const y = 13 + ((H - 26) * i) / 9,
          s = (H - 26) / 9;
        g.lineTo(232, y + s / 2);
        g.lineTo(205, y + s);
      }
      g.lineTo(13, H - 13);
      g.fill();
      put(g, 'قطر', 110, 76, 150, 64, { f: AR, c: '#fff' });
      put(g, 'QATAR', 110, 156, 160, 44, { c: '#fff' });
      put(g, t, 630, H / 2, 740, 144, { c: '#4d0f25', sp: 14 });
    },
  },
  kw: {
    name: 'Kuwait',
    tall: 1,
    eg: '40 72518',
    d(g, t) {
      face(g, TW, TH, '#f5f5f2', '#111', 6);
      put(g, 'KUWAIT', 180, 68, 240, 58);
      put(g, 'الكويت', TW - 170, 62, 230, 62, { f: AR });
      g.fillStyle = '#111';
      g.fillRect(12, 116, TW - 24, 4);
      put(g, t, TW / 2, 226, TW - 70, 158, { sp: 6 });
    },
  },
  eg: {
    name: 'Egypt',
    tall: 1,
    eg: '725 KSR',
    d(g, t) {
      face(g, TW, TH, '#f5f5f2', '#111', 6);
      g.fillStyle = '#2a8fd0';
      g.beginPath();
      g.roundRect(12, 12, TW - 24, 88, [12, 12, 0, 0]);
      g.fill();
      put(g, 'EGYPT', 170, 56, 220, 50, { c: '#fff' });
      put(g, 'مصر', TW - 150, 52, 200, 54, { f: AR, c: '#fff' });
      const n = digits(t),
        l = letters(t);
      g.fillStyle = '#111';
      if (n && l) g.fillRect(TW / 2 - 2, 112, 4, TH - 130);
      spread(g, ar(n), n && l ? 28 : 60, l ? TW / 2 - 16 : TW - 60, 212, 122, { f: AR });
      spread(
        g,
        [...l]
          .map((c) => AL[c] || c)
          .reverse()
          .join(''),
        n ? TW / 2 + 16 : 60,
        TW - 28,
        206,
        98,
        { f: AR },
      );
    },
  },
  ma: {
    name: 'Morocco',
    eg: '48127 A 6',
    d(g, t) {
      face(g, W, H, '#f7f7f5');
      const p = t.split(' ');
      if (p.length === 3 && p[1].length === 1) {
        put(g, p[0], 320, H / 2, 540, 140, { sp: 8 });
        put(g, AL[p[1]] || p[1], 725, H / 2 - 4, 120, 112, { f: AR });
        put(g, p[2], 895, H / 2, 180, 140);
        g.fillStyle = '#111';
        g.fillRect(622, 26, 5, H - 52);
        g.fillRect(796, 26, 5, H - 52);
      } else put(g, t, W / 2, H / 2, W - 90, 140, { sp: 8 });
    },
  },
};
export const cleanText = (s) =>
  String(s || '')
    .toUpperCase()
    .replace(/[^A-Z0-9 -]/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 9);
export function drawPlate(id, text) {
  const p = PLATES[id] || PLATES.jp,
    w = p.tall ? TW : W,
    h = p.tall ? TH : H,
    c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.save();
  p.d(g, cleanText(text).trim() || p.eg);
  g.restore();
  // pressed-metal rim and fixing screws
  const q = g.createLinearGradient(0, 0, 0, h);
  q.addColorStop(0, 'rgba(255,255,255,.28)');
  q.addColorStop(0.12, 'rgba(255,255,255,0)');
  q.addColorStop(0.86, 'rgba(0,0,0,0)');
  q.addColorStop(1, 'rgba(0,0,0,.2)');
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = q;
  g.fillRect(0, 0, w, h);
  return c;
}
export function plateTexture(id, text) {
  const t = new THREE.CanvasTexture(drawPlate(id, text));
  t.colorSpace = 'srgb';
  t.anisotropy = 8;
  return t;
}
export const plateSize = (id) => (PLATES[id]?.tall ? [0.33, 0.165] : [0.5, 0.1058]);
