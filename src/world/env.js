import * as THREE from 'three';
import { canvas, rng, fbm, vnoise, lerp, clamp } from '../engine/util.js';
import { GOLDEN, SPLIT, TSUZURA, layOut } from './course.js';
const C = (h, k = 1) => new THREE.Color(h).multiplyScalar(k);
export const THEMES = {
  sunset: {
    name: 'Bayshore Sunset',
    desc: 'Wide bay highway at golden hour',
    km: 8,
    lanes: 4,
    lw: 3.6,
    shL: 1.4,
    shR: 1.6,
    curves: [
      [0.22, 310, 0],
      [0.12, 170, 1.3],
    ],
    hills: [
      [3, 160, 0],
      [2, 310, 1],
    ],
    top: C(0x3f5f8c, 0.85),
    mid: C(0xd9b48e, 0.95),
    hor: C(0xffa25a, 1.25),
    sun: C(0xffb066, 26),
    sunDir: [-0.62, 0.16, -0.75],
    cloud: C(0xff9c7a, 0.9),
    cloudAmt: 0.38,
    stars: 0,
    fog: C(0xc98a62, 0.62),
    fogD: 0.00115,
    dir: C(0xffb27a, 3.4),
    hemi: [C(0x8fa6cf), C(0x7a5f4c), 1.5],
    env: 1.5,
    lampI: 0,
    lampC: C(0xffa040),
    night: 0,
    exp: 1.08,
    bloom: 0.16,
    grade: { lift: [0.012, 0.008, 0.02], gain: [1.05, 1, 0.95], sat: 1.08 },
    traffic: 1,
  },
  // the drag strips: dead straight, flat and equally wide. They belong to drag mode, so other modes leave them out
  strip: {
    name: 'Quarter Mile',
    desc: 'One on one, first across the line',
    hidden: 1,
    km: 0.702336,
    lanes: 2,
    two: 1,
    lw: 5,
    shL: 1.4,
    shR: 7.8,
    curves: [],
    hills: [],
    top: C(0x35548a, 0.8),
    mid: C(0xc9a08c, 0.9),
    hor: C(0xffa868, 1.15),
    sun: C(0xffc07a, 22),
    // low and behind the side camera, so it lights the side of the cars you see
    sunDir: [0.72, 0.42, -0.42],
    cloud: C(0xff9c7a, 0.85),
    cloudAmt: 0.42,
    stars: 0,
    fog: C(0xb98a70, 0.6),
    fogD: 0.0011,
    dir: C(0xffd0a0, 3.3),
    hemi: [C(0x9fb2d6), C(0x7a6350), 1.4],
    env: 1.4,
    lampI: 0,
    lampC: C(0xffffff),
    night: 0,
    exp: 1.05,
    bloom: 0.16,
    grade: { lift: [0.01, 0.008, 0.018], gain: [1.04, 1, 0.96], sat: 1.08 },
    traffic: 0,
  },
  flare: {
    name: 'Flare Tunnel',
    desc: 'Underground, lit by green flares',
    hidden: 1,
    // flares and chalk mark the lines, not a gate
    flares: 1,
    km: 0.702336,
    lanes: 2,
    two: 1,
    lw: 5,
    shL: 1.4,
    shR: 7.8,
    curves: [],
    hills: [],
    lampH: 5.4,
    // over the side the camera is on, so it lights what you see of the cars
    lampLat: 6.5,
    top: C(0x04070c, 0.4),
    mid: C(0x060b10, 0.4),
    hor: C(0x0a1214, 0.4),
    sun: C(0xbfd4ff, 0),
    sunDir: [0.72, 0.42, -0.42],
    cloud: C(0x000000, 0),
    cloudAmt: 0,
    stars: 0,
    fog: C(0x0c1613, 0.5),
    fogD: 0.0022,
    dir: C(0x8fb0ff, 0.1),
    hemi: [C(0xa3b8b0), C(0x5a645c), 1.25],
    env: 1.1,
    lampI: 32,
    lampC: C(0xffe6c4),
    night: 1,
    exp: 1.08,
    bloom: 0.28,
    grade: { lift: [0.003, 0.008, 0.007], gain: [1, 1.02, 0.98], sat: 1.1 },
    traffic: 0,
  },
  midnight: {
    name: 'Midnight Expressway',
    desc: 'Elevated loop, harbour bridge, tunnel',
    km: 8,
    lanes: 3,
    lw: 3.5,
    shL: 1.3,
    shR: 1.3,
    curves: [
      [0.34, 260, 0],
      [0.12, 130, 0.6],
    ],
    hills: [
      [4, 190, 0],
      [2, 90, 2],
    ],
    top: C(0x0a1c44, 0.5),
    mid: C(0x11305e, 0.55),
    hor: C(0x24466b, 0.62),
    sun: C(0xbfd4ff, 3),
    sunDir: [0.5, 0.55, -0.6],
    cloud: C(0x93acd0, 0.42),
    cloudAmt: 0.5,
    stars: 1,
    fog: C(0x122238, 0.5),
    fogD: 0.0013,
    dir: C(0x8fb0ff, 0.32),
    hemi: [C(0x35508a), C(0x2a1b10), 0.55],
    env: 0.75,
    lampI: 62,
    lampC: C(0xffa04a),
    night: 1,
    exp: 1.08,
    bloom: 0.3,
    grade: { lift: [0.004, 0.006, 0.016], gain: [1.06, 1, 0.96], sat: 1.12 },
    traffic: 0.9,
  },
  canyon: {
    name: 'Canyon Run',
    desc: 'Open desert highway in hard daylight',
    km: 7,
    lanes: 3,
    lw: 3.7,
    shL: 1.8,
    shR: 1.4,
    curves: [
      [0.5, 230, 0],
      [0.14, 110, 0.8],
    ],
    hills: [
      [9, 190, 0],
      [3, 85, 1],
    ],
    top: C(0x3b74b8, 0.95),
    mid: C(0x9fc0dc, 1.05),
    hor: C(0xe6d6bd, 1.1),
    sun: C(0xfff0d0, 40),
    sunDir: [0.55, 0.62, 0.35],
    cloud: C(0xffffff, 1.1),
    cloudAmt: 0.25,
    stars: 0,
    fog: C(0xcdbfa9, 0.8),
    fogD: 0.00075,
    dir: C(0xfff0d8, 3.6),
    hemi: [C(0xa9c6ea), C(0xa07f57), 0.8],
    env: 0.8,
    lampI: 0,
    lampC: C(0xffffff),
    night: 0,
    exp: 0.8,
    bloom: 0.1,
    grade: { lift: [0.01, 0.008, 0.004], gain: [1.04, 1, 0.94], sat: 0.96 },
    traffic: 0.75,
  },
  touge: {
    name: 'Kirigami Touge',
    desc: 'Two-lane mountain pass, oncoming traffic',
    km: 6,
    lanes: 2,
    // one shared road: you drive on the left, the right lane comes toward you
    two: 1,
    // cars going your way, cars coming at you
    flow: [4, 6],
    lw: 3.3,
    shL: 0.7,
    shR: 0.75,
    curves: [
      [0.92, 98, 0],
      [0.34, 47, 0.9],
    ],
    hills: [
      [42, 700, 0],
      [5, 130, 1],
    ],
    top: C(0x54789f, 0.8),
    mid: C(0xb4c3cc, 0.92),
    hor: C(0xf2d6b6, 1.05),
    sun: C(0xffdcae, 22),
    sunDir: [0.78, 0.46, 0.2],
    cloud: C(0xf4e6dc, 0.95),
    cloudAmt: 0.42,
    stars: 0,
    fog: C(0xb3bcbd, 0.74),
    fogD: 0.0021,
    dir: C(0xffdfb6, 2.9),
    hemi: [C(0xa3b8cf), C(0x4b5238), 1.15],
    env: 0.95,
    lampI: 0,
    lampC: C(0xffffff),
    night: 0,
    exp: 0.94,
    bloom: 0.14,
    grade: { lift: [0.008, 0.012, 0.016], gain: [1.02, 1, 0.97], sat: 1.04 },
    traffic: 0.2,
  },
  gyaku: {
    name: 'Gyakuso Expressway',
    desc: 'Four lanes, wrong way, all of it coming at you',
    km: 7,
    lanes: 4,
    // every car on your side drives toward you
    wrong: 1,
    lw: 3.6,
    shL: 1.5,
    shR: 1.5,
    curves: [
      [0.26, 300, 0],
      [0.1, 140, 0.9],
    ],
    hills: [
      [4, 210, 0],
      [1.5, 95, 2],
    ],
    top: C(0x27306a, 0.62),
    mid: C(0x8a5a8c, 0.72),
    hor: C(0xff8a5c, 1.05),
    sun: C(0xff9a70, 8),
    sunDir: [-0.35, 0.05, -0.9],
    cloud: C(0xc46a7e, 0.75),
    cloudAmt: 0.46,
    stars: 0.5,
    fog: C(0x5c4662, 0.55),
    fogD: 0.00115,
    dir: C(0xff9d8a, 0.7),
    hemi: [C(0x6a62a4), C(0x3a2422), 0.95],
    env: 0.95,
    lampI: 48,
    lampC: C(0xffb468),
    night: 1,
    exp: 1.08,
    bloom: 0.26,
    grade: { lift: [0.01, 0.006, 0.02], gain: [1.05, 0.99, 1], sat: 1.1 },
    traffic: 1,
  },
  tropic: {
    name: 'Coral Cay Loop',
    desc: 'Twisting island road between jungle and sea',
    km: 7,
    lanes: 3,
    soft: 1,
    sea: -7.5,
    lw: 3.6,
    shL: 1.2,
    shR: 1.2,
    // unrelated wavelengths, so the bends never repeat: tight esses, then long sweepers
    curves: [
      [0.62, 158, 0],
      [0.36, 71, 1.1],
      [0.17, 37, 2.4],
      [0.3, 433, 0.5],
    ],
    hills: [
      [2.8, 240, 0],
      [1.1, 83, 1],
    ],
    top: C(0x1f6fc0, 0.95),
    mid: C(0x86c4e6, 1.05),
    hor: C(0xdff0ee, 1.15),
    sun: C(0xfff3d6, 38),
    sunDir: [0.62, 0.6, -0.3],
    cloud: C(0xffffff, 1.15),
    cloudAmt: 0.34,
    stars: 0,
    fog: C(0xbfdde2, 0.86),
    fogD: 0.0008,
    dir: C(0xfff2d8, 3.5),
    hemi: [C(0xa8d4f2), C(0x86946a), 1],
    env: 0.9,
    lampI: 0,
    lampC: C(0xffffff),
    night: 0,
    exp: 0.84,
    bloom: 0.12,
    grade: { lift: [0.004, 0.01, 0.014], gain: [1.02, 1.01, 0.98], sat: 1.1 },
    traffic: 0.7,
  },
  golden: {
    name: 'Golden Gate Run',
    desc: 'City hills, the bridge, the headlands',
    course: GOLDEN,
    base: 26,
    soft: 1,
    sea: 0,
    show: 2330,
    km: layOut(GOLDEN).len / 1000,
    lanes: 3,
    lw: 3.6,
    shL: 1.3,
    shR: 1.2,
    top: C(0x2f6fb4, 0.95),
    mid: C(0x9cc4e2, 1.05),
    hor: C(0xf1e3cf, 1.12),
    sun: C(0xffecc8, 34),
    sunDir: [-0.66, 0.42, 0.3],
    cloud: C(0xffffff, 1.1),
    cloudAmt: 0.36,
    stars: 0,
    fog: C(0xcfd8dc, 0.86),
    fogD: 0.00062,
    dir: C(0xffeccc, 3.5),
    hemi: [C(0xa8c8ea), C(0x8a7a5e), 0.95],
    env: 0.9,
    lampI: 0,
    lampC: C(0xffffff),
    night: 0,
    exp: 0.84,
    bloom: 0.12,
    grade: { lift: [0.006, 0.009, 0.014], gain: [1.04, 1, 0.97], sat: 1.08 },
    traffic: 0.65,
  },
  split: {
    name: 'Deep Line Tunnels',
    desc: 'Tubes split and rejoin: pick your side',
    course: SPLIT,
    // one way only: nothing comes the other way
    one: 1,
    km: layOut(SPLIT).len / 1000,
    lanes: 4,
    lw: 3.5,
    shL: 1,
    shR: 1,
    lampH: 5.4,
    top: C(0x081433, 0.5),
    mid: C(0x12274f, 0.55),
    hor: C(0x2b3f6b, 0.62),
    sun: C(0xbfd4ff, 3),
    sunDir: [0.4, 0.62, -0.5],
    cloud: C(0x7f98c4, 0.4),
    cloudAmt: 0.45,
    stars: 1,
    fog: C(0x141c28, 0.5),
    fogD: 0.0016,
    dir: C(0x8fb0ff, 0.12),
    hemi: [C(0x7f94b4), C(0x3c3a38), 0.62],
    env: 0.6,
    lampI: 26,
    lampC: C(0xffe0b8),
    night: 1,
    exp: 1.08,
    bloom: 0.26,
    grade: { lift: [0.004, 0.006, 0.014], gain: [1.02, 1, 1], sat: 1.1 },
    traffic: 0.6,
  },
  tsuzura: {
    name: 'Tsuzura Switchbacks',
    desc: 'Tight hairpins, up and over a mountain',
    course: TSUZURA,
    // the hillside follows the climb, from leg to leg
    slope: 1,
    keep: 700,
    ahead: 1150,
    show: 470,
    km: layOut(TSUZURA).len / 1000,
    lanes: 2,
    two: 1,
    flow: [3, 4],
    lw: 3.3,
    shL: 0.7,
    shR: 0.7,
    top: C(0x47608f, 0.8),
    mid: C(0xc7a9a0, 0.92),
    hor: C(0xffb27c, 1.12),
    sun: C(0xffb878, 22),
    sunDir: [-0.7, 0.36, -0.42],
    cloud: C(0xffb49a, 0.95),
    cloudAmt: 0.42,
    stars: 0,
    fog: C(0xc0a093, 0.66),
    fogD: 0.0017,
    dir: C(0xffc68e, 3),
    hemi: [C(0x9fb0cf), C(0x5c4636), 1.2],
    env: 1,
    lampI: 0,
    lampC: C(0xffffff),
    night: 0,
    exp: 0.98,
    bloom: 0.16,
    grade: { lift: [0.01, 0.009, 0.016], gain: [1.05, 1, 0.95], sat: 1.06 },
    traffic: 0.2,
  },
};
export function makeSky(t) {
  const u = {
    top: { value: t.top },
    mid: { value: t.mid },
    hor: { value: t.hor },
    sunC: { value: t.sun },
    sunD: { value: new THREE.Vector3(...t.sunDir).normalize() },
    cl: { value: t.cloud },
    ca: { value: t.cloudAmt },
    st: { value: t.stars },
    tm: { value: 0 },
  };
  const m = new THREE.ShaderMaterial({
    uniforms: u,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=p.xyww*vec4(1,1,.99999,1);}`,
    fragmentShader: `varying vec3 d;uniform vec3 top,mid,hor,sunC,sunD,cl;uniform float ca,st,tm;
   float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
   float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
   float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<6;i++){s+=a*n(p);p=p*2.07+vec2(13.1,7.7);a*=.5;}return s;}
   void main(){vec3 v=normalize(d);float y=max(v.y,0.);vec3 c=mix(hor,mid,smoothstep(0.,.17,y));c=mix(c,top,smoothstep(.08,.62,y));
    float s=max(dot(v,sunD),0.);c+=sunC*(smoothstep(.9996,.9999,s)+.02*pow(s,60.)+.006*pow(s,8.));
    vec2 q=v.xz/(y+.16)*1.25+vec2(tm*.003,0.);float f=fb(q*vec2(1.,1.6)+fb(q*1.7)*.6);float k=smoothstep(1.-ca-.12,1.-ca+.2,f)*smoothstep(.02,.2,y);
    float lit=smoothstep(.35,.9,fb(q*1.6+sunD.xz*.35)+.25);c=mix(c,cl*mix(.55,1.25,lit)+sunC*.006*pow(s,5.),k*.85);
    if(st>0.){vec2 g=v.xz/(y+.35)*95.;vec2 i=floor(g);float r=h(i);vec2 o=fract(g)-.5;c+=st*(1.-k)*step(.985,r)*smoothstep(.14,.0,length(o))*smoothstep(.04,.3,y)*vec3(.7,.8,1.)*fract(r*917.);}
    gl_FragColor=vec4(c,1.);}`,
  });
  const s = new THREE.Mesh(new THREE.SphereGeometry(2800, 48, 32), m);
  s.frustumCulled = false;
  s.renderOrder = -10;
  return s;
}
export function makeEnv(renderer, t) {
  const sc = new THREE.Scene(),
    sky = makeSky(t);
  sky.scale.setScalar(0.02);
  sc.add(sky);
  const g = new THREE.Mesh(
    new THREE.CircleGeometry(50, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: t.night ? new THREE.Color(0.018, 0.016, 0.016) : t.fog.clone().multiplyScalar(0.15) }),
  );
  g.position.y = -2;
  sc.add(g);
  const add = (w, h, x, y, z, c) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: 2 }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    sc.add(m);
  };
  if (t.night) {
    for (let i = -3; i <= 3; i++) {
      add(2.2, 0.5, -7, 7, i * 8, C(0xffb060, 26));
      add(1.6, 0.4, 9, 8, i * 8 + 3, C(0xffb060, 18));
    }
    add(40, 1.6, -26, 2.5, 0, C(0x6fa0d8, 0.5));
    add(40, 1.4, 26, 2.5, 0, C(0xff7050, 0.4));
    for (let i = 0; i < 16; i++) add(1, 1.4, -25, 1 + (i % 4) * 1.6, -24 + i * 3, C(i % 3 ? 0xffdca0 : 0x8fd0ff, 2));
  } else {
    const r = rng(5);
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * 6.28;
      add(6 + r() * 8, r() * 5 + 1, Math.sin(a) * 45, 0, Math.cos(a) * 45, t.fog.clone().multiplyScalar(0.25 + r() * 0.2));
    }
  }
  const p = new THREE.PMREMGenerator(renderer);
  const rt = p.fromScene(sc, 0.003, 0.1, 200);
  p.dispose();
  return rt;
}
export function makeSkyline(t, id) {
  const r = rng(9);
  const c = canvas(4096, 256, (g, w, h) => {
    if (id === 'canyon') {
      for (let l = 0; l < 3; l++) {
        g.fillStyle = ['rgba(176,146,126,.75)', 'rgba(168,124,94,.85)', 'rgba(150,104,74,.95)'][l];
        g.beginPath();
        g.moveTo(0, h);
        for (let x = 0; x <= w; x += 6) {
          const a = (x / w) * Math.PI * 2,
            n = fbm(Math.cos(a) * (4 + l * 3) + 20, Math.sin(a) * (4 + l * 3) + l * 9 + 20, 5);
          const m = clamp((n - 0.45) * 9);
          g.lineTo(x, h - (22 - l * 5) - m * (90 - l * 26) - n * 24);
        }
        g.lineTo(w, h);
        g.fill();
      }
      return;
    }
    if (id === 'tropic') {
      // low islands across open water
      for (let l = 0; l < 2; l++) {
        g.fillStyle = ['rgba(120,166,186,.75)', 'rgba(70,122,118,.9)'][l];
        g.beginPath();
        g.moveTo(0, h);
        for (let x = 0; x <= w; x += 5) {
          const a = (x / w) * Math.PI * 2,
            n = fbm(Math.cos(a) * (3 + l * 2) + 60 + l * 9, Math.sin(a) * (3 + l * 2) + 60, 5);
          g.lineTo(x, h - Math.max(0, (n - 0.5) * (360 - l * 130)));
        }
        g.lineTo(w, h);
        g.fill();
      }
      return;
    }
    if (id === 'golden') {
      // the hills around the bay
      for (let l = 0; l < 3; l++) {
        g.fillStyle = ['rgba(150,174,190,.6)', 'rgba(128,146,140,.75)', 'rgba(124,128,96,.85)'][l];
        g.beginPath();
        g.moveTo(0, h);
        for (let x = 0; x <= w; x += 5) {
          const a = (x / w) * Math.PI * 2,
            n = fbm(Math.cos(a) * (2.4 + l * 1.7) + 80 + l * 7, Math.sin(a) * (2.4 + l * 1.7) + 80, 5);
          g.lineTo(x, h - Math.max(0, (n - 0.36) * (300 - l * 70)));
        }
        g.lineTo(w, h);
        g.fill();
      }
      return;
    }
    if (id === 'touge' || id === 'tsuzura') {
      // misty ridgelines, paler the further away they are
      for (let l = 0; l < 4; l++) {
        g.fillStyle = ['rgba(150,166,180,.6)', 'rgba(122,142,154,.75)', 'rgba(92,114,116,.85)', 'rgba(66,86,74,.95)'][l];
        g.beginPath();
        g.moveTo(0, h);
        for (let x = 0; x <= w; x += 5) {
          const a = (x / w) * Math.PI * 2,
            n = fbm(Math.cos(a) * (2.2 + l * 1.6) + 40 + l * 7, Math.sin(a) * (2.2 + l * 1.6) + 40, 5);
          g.lineTo(x, h - Math.max(6, (n - 0.2) * (330 - l * 62)));
        }
        g.lineTo(w, h);
        g.fill();
      }
      return;
    }
    for (let l = 0; l < 2; l++)
      for (let x = 0; x < w;) {
        const bw = 10 + r() * 34,
          a = 0.5 + 0.5 * Math.sin((x / w) * Math.PI * 8 + 1),
          bh = (14 + r() * r() * 130 * (0.4 + a)) * (l ? 0.62 : 1);
        g.fillStyle = t.night ? (l ? '#0c1422' : '#111d31') : l ? '#7d5f55' : '#a07f6c';
        g.globalAlpha = t.night ? 1 : l ? 0.95 : 0.75;
        g.fillRect(x, h - bh, bw, bh);
        if (r() < 0.2) g.fillRect(x + bw / 2, h - bh - 14, 2, 14);
        if (t.night)
          for (let yy = h - bh + 4; yy < h - 3; yy += 5)
            for (let xx = x + 2; xx < x + bw - 3; xx += 4)
              if (r() < 0.24) {
                g.fillStyle = r() < 0.7 ? '#ffcf8a' : '#a5d4ff';
                g.globalAlpha = 0.35 + r() * 0.6;
                g.fillRect(xx, yy, 2, 2);
              }
        g.globalAlpha = 1;
        x += bw * (0.6 + r() * 0.5);
      }
  });
  const x = new THREE.CanvasTexture(c);
  x.colorSpace = 'srgb';
  x.wrapS = 1000;
  const m = new THREE.Mesh(
    new THREE.CylinderGeometry(2300, 2300, 230, 64, 1, true),
    new THREE.MeshBasicMaterial({
      map: x,
      side: THREE.BackSide,
      transparent: true,
      fog: false,
      depthWrite: false,
      color: t.night ? 0xffffff : 0xd8d0cc,
    }),
  );
  m.renderOrder = -9;
  m.frustumCulled = false;
  return m;
}

/* ---- textures ---- */
const tex = (c, o = {}) => {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = 1000;
  t.anisotropy = 8;
  if (!o.data) t.colorSpace = 'srgb';
  return t;
};
const noiseTex = (sz, fn, data) =>
  tex(
    canvas(sz, sz, (g) => {
      const im = g.createImageData(sz, sz);
      for (let y = 0; y < sz; y++)
        for (let x = 0; x < sz; x++) {
          const c = fn(x, y),
            i = (y * sz + x) * 4;
          im.data[i] = c[0];
          im.data[i + 1] = c[1];
          im.data[i + 2] = c[2];
          im.data[i + 3] = 255;
        }
      g.putImageData(im, 0, 0);
    }),
    { data },
  );
const tile = (f, x, y, s) => {
  const u = x / s,
    v = y / s;
  return lerp(lerp(f(x + s, y + s), f(x, y + s), u), lerp(f(x + s, y), f(x, y), u), v);
};
export function textures() {
  const r = rng(3),
    asp = new Float32Array(512 * 512);
  for (let i = 0; i < asp.length; i++) asp[i] = r();
  const A = (x, y) => asp[((y & 511) << 9) | (x & 511)],
    grit = (x, y) => (A(x, y) * 2 + A(x + 1, y) + A(x, y + 1) + A(x - 1, y) + A(x, y - 1)) / 6;
  const T = {};
  T.asphalt = noiseTex(512, (x, y) => {
    const n = tile((a, b) => fbm(a / 60 + 9, b / 60 + 9, 4), x, y, 512),
      v = 92 + n * 62 + (grit(x, y) - 0.5) * 84 + (A(x >> 1, y >> 1) > 0.965 ? 42 : 0);
    return [v, v, v * 1.01];
  });
  T.asphaltN = noiseTex(
    512,
    (x, y) => [128 + (grit(x + 1, y) - grit(x - 1, y)) * 190, 128 + (grit(x, y + 1) - grit(x, y - 1)) * 190, 255],
    true,
  );
  T.concrete = noiseTex(512, (x, y) => {
    const n = tile((a, b) => fbm(a / 40, b / 90, 5), x, y, 512),
      s = tile((a, b) => vnoise(a / 7, b / 160), x, y, 512),
      v = 150 + n * 70 - s * 28 + (A(x, y) - 0.5) * 18 - (y % 256 < 3 ? 40 : 0);
    return [v, v * 0.985, v * 0.95];
  });
  T.sand = noiseTex(512, (x, y) => {
    const n = tile((a, b) => fbm(a / 34, b / 34, 5), x, y, 512),
      v = 0.72 + n * 0.4 + (A(x, y) - 0.5) * 0.14 - (A(x >> 1, y >> 1) > 0.985 ? 0.25 : 0);
    return [205 * v, 172 * v, 130 * v];
  });
  T.grass = noiseTex(512, (x, y) => {
    const n = tile((a, b) => fbm(a / 30, b / 30, 5), x, y, 512),
      v = 0.4 + n * 0.8 + (grit(x, y) - 0.5) * 0.9;
    return [104 * v, 104 * v, 58 * v];
  });
  T.facade = [0, 1, 2, 3].map((k) => {
    const R = rng(40 + k),
      cols = 8,
      rows = 8,
      cw = 64,
      lit = [];
    for (let i = 0; i < 64; i++) lit.push(R());
    const draw = (em) =>
      canvas(512, 512, (g) => {
        g.fillStyle = em ? '#000' : ['#9a9084', '#6d7681', '#b3aa9c', '#4a4f57'][k];
        g.fillRect(0, 0, 512, 512);
        for (let y = 0; y < rows; y++)
          for (let x = 0; x < cols; x++) {
            const l = lit[y * 8 + x],
              on = l < [0.3, 0.38, 0.26, 0.45][k],
              X = x * cw,
              Y = y * cw;
            const [wx, wy, ww, wh] = [
              [12, 16, 40, 32],
              [2, 10, 60, 44],
              [8, 12, 22, 40],
              [0, 14, 64, 32],
            ][k];
            if (em) {
              if (on) {
                const q = 0.45 + R() * 0.55;
                g.fillStyle = R() < 0.68 ? `rgb(${255 * q},${205 * q},${135 * q})` : `rgb(${180 * q},${220 * q},${255 * q})`;
                g.fillRect(X + wx, Y + wy, ww, wh);
                g.fillStyle = 'rgba(0,0,0,.5)';
                if (R() < 0.6) g.fillRect(X + wx, Y + wy, ww * R(), wh);
                g.fillRect(X + wx, Y + wy + wh * (0.5 + R() * 0.4), ww, wh);
                if (k === 2 && R() < 0.5) {
                  g.fillStyle = '#e8b070';
                  g.fillRect(X + 34, Y + wy, 22, wh);
                }
              }
            } else {
              g.fillStyle = '#1c232c';
              g.fillRect(X + wx, Y + wy, ww, wh);
              if (k === 2) g.fillRect(X + 34, Y + wy, 22, wh);
              g.fillStyle = 'rgba(150,180,210,.22)';
              g.fillRect(X + wx, Y + wy, ww, wh * 0.4);
              g.fillStyle = 'rgba(255,255,255,.14)';
              g.fillRect(X, Y + 60, cw, 3);
              g.fillStyle = 'rgba(0,0,0,.3)';
              g.fillRect(X + wx + ww / 2 - 1, Y + wy, 2, wh);
            }
          }
      });
    return { map: tex(draw(false)), em: tex(draw(true)) };
  });
  // a tall cedar seen side-on: drooping tiers of needles around a trunk
  T.cedar = tex(
    canvas(512, 1024, (g) => {
      const R = rng(21);
      g.fillStyle = '#4a3a2c';
      g.fillRect(250, 60, 12, 964);
      for (let y = 18; y < 985; y += 5) {
        const k = y / 985,
          w = 10 + 225 * k ** 0.8 * (0.72 + 0.28 * Math.sin(y * 0.11 + Math.sin(y * 0.031) * 3));
        for (let j = 0; j < 11; j++) {
          const x = 256 + (R() * 2 - 1) * w,
            e = Math.abs(x - 256) / w,
            v = 0.5 + 0.5 * R() + 0.25 * e,
            r = 7 + 15 * k * (0.5 + R());
          g.fillStyle = `rgb(${88 * v},${122 * v},${72 * v})`;
          g.beginPath();
          g.ellipse(x, y + e * 34 * k, r, r * 0.42, (x < 256 ? -1 : 1) * 0.5, 0, 7);
          g.fill();
        }
      }
    }),
  );
  // one palm frond, stem along u, leaflets sweeping toward the tip
  T.frond = tex(
    canvas(512, 160, (g) => {
      const R = rng(31);
      for (let x = 14; x < 500; x += 4)
        for (const d of [-1, 1]) {
          const k = x / 500,
            l = 76 * Math.min(1, k * 5) * Math.sqrt(Math.max(0, 1 - k ** 3)),
            v = 0.7 + R() * 0.5;
          g.strokeStyle = `rgb(${96 * v},${142 * v},${62 * v})`;
          g.lineWidth = 4.2;
          g.beginPath();
          g.moveTo(x, 80);
          g.quadraticCurveTo(x + l * 0.35, 80 + d * l * 0.6, x + l * 0.62, 80 + d * l);
          g.stroke();
        }
      g.strokeStyle = '#a3a35c';
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(0, 80);
      g.lineTo(500, 80);
      g.stroke();
    }),
  );
  T.leaf = tex(
    canvas(512, 512, (g) => {
      const R = rng(8);
      for (let i = 0; i < 3400; i++) {
        const a = R() * 6.28,
          q = Math.sqrt(R()) * 215,
          l = 0.5 + R() * 0.6 - (q * Math.sin(a)) / 700;
        const x = 256 + Math.cos(a) * q,
          y = 250 + Math.sin(a) * q * 0.94 + Math.sin(a * 5) * 14;
        g.fillStyle = `rgb(${112 * l},${104 * l},${48 * l})`;
        g.beginPath();
        g.ellipse(x, y, 5 + R() * 7, 3 + R() * 4, R() * 3, 0, 7);
        g.fill();
      }
    }),
  );
  T.bush = tex(
    canvas(256, 256, (g) => {
      const R = rng(12);
      for (let i = 0; i < 420; i++) {
        const a = -Math.PI * (0.04 + 0.92 * R()),
          l = 70 + R() * 62,
          s = 0.45 + R() * 0.75;
        g.strokeStyle = `rgb(${118 * s},${116 * s},${74 * s})`;
        g.lineWidth = 1.5 + R() * 3;
        g.beginPath();
        g.moveTo(128 + (R() - 0.5) * 40, 254);
        g.quadraticCurveTo(
          128 + Math.cos(a) * l * 0.4,
          254 + Math.sin(a) * l,
          128 + Math.cos(a) * l * 0.95,
          250 + Math.sin(a) * l * 1.5 * (0.6 + R() * 0.4),
        );
        g.stroke();
      }
    }),
  );
  return T;
}
const F = '"Yu Gothic","Noto Sans JP",Arial,sans-serif';
const signs = [
  ['湾岸線', 'Wangan', '羽田  横浜', 'Haneda  Yokohama'],
  ['都心環状線', 'Inner Loop', '銀座  霞が関', 'Ginza  Kasumigaseki'],
  ['台場', 'Daiba', '有明  新木場', 'Ariake  Shin-kiba'],
  ['芝浦', 'Shibaura', '浜崎橋', 'Hamazakibashi'],
];
export function signTex(i, canyon) {
  const s =
    canyon === 2
      ? [
          ['Lombard St', '1/2 MILE', 'Marina', ''],
          ['Golden Gate Br', 'NORTH 101', 'Presidio  1', ''],
          ['Golden Gate Br', 'ALL LANES', 'Marin County', ''],
          ['Vista Point', 'EXIT 442', 'Sausalito  3', ''],
        ][i % 4]
      : canyon
    ? [
        ['Dry Creek', 'EXIT 41', 'Red Mesa  12', ''],
        ['Red Mesa', 'EXIT 48', 'Cactus Flat  27', ''],
        ['Scenic View', '2 MILES', '', ''],
        ['Cactus Flat', 'EXIT 55', '', ''],
      ][i % 4]
    : signs[i % 4];
  return tex(
    canvas(1024, 512, (g, w, h) => {
      g.fillStyle = '#0b6b43';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#eef3ee';
      g.lineWidth = 10;
      g.beginPath();
      g.roundRect(16, 16, w - 32, h - 32, 28);
      g.stroke();
      g.fillStyle = '#f3f6f3';
      g.textAlign = 'left';
      g.font = '700 130px ' + F;
      g.fillText(s[0], 70, 170);
      g.font = '600 64px Arial,sans-serif';
      g.fillText(s[1], 74, 250);
      g.font = '700 88px ' + F;
      g.fillText(s[2], 70, 370);
      g.font = '600 48px Arial,sans-serif';
      g.fillText(s[3], 74, 440);
      g.save();
      g.translate(900, 300);
      g.fillRect(-13, -40, 26, 170);
      g.beginPath();
      g.moveTo(-62, -30);
      g.lineTo(0, -130);
      g.lineTo(62, -30);
      g.fill();
      g.restore();
    }),
  );
}
/** The lit board ahead of a fork: what this side is like, with an arrow to it. */
export const boardTex = (text, right) =>
  tex(
    canvas(1024, 316, (g, w, h) => {
      const c = right ? '#ffa01e' : '#3fb4ff';
      g.fillStyle = '#05070b';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = c;
      g.lineWidth = 10;
      g.strokeRect(10, 10, w - 20, h - 20);
      g.fillStyle = c;
      g.save();
      g.translate(right ? w - 130 : 130, h / 2);
      if (!right) g.scale(-1, 1);
      g.beginPath();
      for (const [x, y] of [[-70, -24], [10, -24], [10, -78], [82, 0], [10, 78], [10, 24], [-70, 24]]) g.lineTo(x, y);
      g.fill();
      g.restore();
      g.fillStyle = '#fff';
      g.textAlign = 'center';
      g.font = '700 104px Arial,sans-serif';
      const [a, b] = text.split(', '),
        x = w / 2 + (right ? -80 : 80);
      g.fillText(a, x, h / 2 - 14, 700);
      g.fillStyle = c;
      g.fillText(b, x, h / 2 + 96, 700);
    }),
  );
/** A yellow diamond with the shape of the corner to come. */
export const warnTex = (kind, d) =>
  tex(
    canvas(256, 256, (g) => {
      g.translate(128, 128);
      for (const [r, c] of [
        [124, '#17130a'],
        [114, '#f2b705'],
      ]) {
        g.fillStyle = c;
        g.beginPath();
        for (const [x, y] of [[0, -r], [r, 0], [0, r], [-r, 0]]) g.lineTo(x, y);
        g.fill();
      }
      g.scale(d, 1);
      g.strokeStyle = g.fillStyle = '#17130a';
      g.lineWidth = 17;
      g.beginPath();
      g.moveTo(-22, 66);
      let tip;
      if (kind === 'hairpin') {
        g.lineTo(-22, -20);
        g.arc(6, -20, 28, Math.PI, 0);
        g.lineTo(34, 14);
        tip = [34, 20, Math.PI / 2];
      } else if (kind === 's-bend') {
        g.bezierCurveTo(-22, 10, 26, 22, 24, -14);
        g.bezierCurveTo(22, -40, -14, -26, -14, -46);
        tip = [-14, -50, -Math.PI / 2];
      } else {
        g.lineTo(-22, 0);
        g.quadraticCurveTo(-22, -34, 14, -34);
        tip = [18, -34, 0];
      }
      g.stroke();
      g.translate(tip[0], tip[1]);
      g.rotate(tip[2]);
      g.beginPath();
      g.moveTo(0, -23);
      g.lineTo(32, 0);
      g.lineTo(0, 23);
      g.fill();
    }),
  );
export function neonTex(i) {
  const s = [
    ['熱湯', '#ff4a3c'],
    ['TAKO8', '#39c8ff'],
    ['夜行', '#ffb02e'],
    ['KAIDO', '#ff5fa8'],
    ['無限', '#5dffb0'],
    ['ORBIT', '#e9edf5'],
  ][i % 6];
  return tex(
    canvas(512, 256, (g, w, h) => {
      g.fillStyle = '#07080b';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = s[1];
      g.lineWidth = 8;
      g.strokeRect(14, 14, w - 28, h - 28);
      g.fillStyle = s[1];
      g.shadowColor = s[1];
      g.shadowBlur = 30;
      g.textAlign = 'center';
      g.font = '800 128px ' + F;
      g.fillText(s[0], w / 2, 174);
    }),
  );
}
