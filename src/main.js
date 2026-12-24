import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clamp, lerp, smooth, damp, rng, canvas, softRect } from './engine/util.js';
import { Track } from './world/track.js';
import { DS, layOut } from './world/course.js';
import { CARS, CATS, TRAFFIC, fullName } from './cars/specs.js';
import { RACERS, needScans, freeScan, scanReady } from './cars/scan.js';
import { FILL, AMB } from './cars/cabin.js';
import { PLATES, drawPlate, cleanText } from './cars/plates.js';
import {
  headMat,
  setPlate,
  setRoof,
  setWing,
  setWheels,
  setFinish,
  FINISH,
  RIM_LIST,
  RIM_MADE,
  buildCar,
  carSteps,
  ATWHEEL,
  seatDriver,
  buildTrafficGeo,
  buildTruckGeo,
  wrapImported,
  M,
} from './cars/carmodel.js';
import { WENT, barrier, ease, excess, foresee, holdOf, pushOf, scrub, turnIn } from './world/corners.js';
import { THEMES, makeSky, makeEnv, makeSkyline } from './world/env.js';
import { World } from './world/world.js';
import { Post } from './engine/post.js';
import { Sound } from './engine/audio.js';
import { createDrag } from './drag/mode.js';
import { newCar, partOf, partsFor, specsOf } from './drag/cardata.js';
import { PACE, makeGrid, roadChance, roadSpec } from './drag/road.js';
import { CUPS, cupOf, cupPlace, cupPrizes, newCup, scoreCup, standings, unlocked } from './drag/cup.js';
import { levelFor } from './drag/odds.js';
import { ROAD, betsFor, missPay, passPay, potOf, potPrizes, regularPrizes } from './drag/purse.js';
import { xpFor } from './drag/lobby.js';
import { driveOf } from './drag/traction.js';
import { CarLoader } from './garage/loader.js';
import { createGrid } from './garage/grid.js';
import { CLASSES, classOf } from './garage/filter.js';
import { SHOWROOM, Drift, revAt } from './menu/showroom.js';
import { createPad, settle } from './phone/pad.js';
import SHOTS from 'shots'; // { track: picture }, the same way from src/world/shots
import RIM_PICS from 'rims'; // { wheel design: picture }, from src/garage/rims
import THUMBS from 'thumbs'; // { id: picture }, put together by build.mjs from src/garage/thumbs
// the phone page (iphone.html) is this same game with touch controls and a wider, larger display
const PHONE = document.documentElement.classList.contains('phone');
const $ = (i) => document.getElementById(i),
  V3 = THREE.Vector3,
  TAU = Math.PI * 2;

/* ================= settings ================= */
const SAVE = 'kaido-v1';
const set = Object.assign(
  {
    car: 'raijin',
    color: {},
    track: 'sunset',
    mode: 'race',
    cam: 0,
    mph: true,
    manual: false,
    quality: PHONE ? 'medium' : 'high',
    gas: 'auto',
    vol: 0.7,
    traffic: 'normal',
    sling: 'space',
    rtype: 'regular', // or 'bet' or 'cup'
    rcup: 'street', // the cup to enter next
    rbet: 1, // which of the three stakes
    best: {},
    hud: true,
    mods: {},
    used: {},
    driver: 'racer1',
  },
  (() => {
    try {
      return JSON.parse(localStorage.getItem(SAVE)) || {};
    } catch {
      return {};
    }
  })(),
);
// a mode only the online pages know
if (set.mode === 'net') set.mode = 'race';
if (!RACERS[set.driver]) set.driver = 'racer1';
ATWHEEL.id = set.driver;
// a wing saved under a code that is no longer in use becomes the street wing it always was
for (const m of Object.values(set.mods || {})) if (m.wing === 's' + 'ti') m.wing = 'rally';
// drag mode borrows the camera setting; the player's own choice waits here and is what gets saved
const camKeep = { v: null };
const save = () => {
  try {
    localStorage.setItem(SAVE, JSON.stringify({ ...set, cam: camKeep.v ?? set.cam }));
  } catch {}
};
const Q = {
  ultra: { k: 1, aa: 4, sh: 4096, mir: 2 },
  high: { k: 1, aa: 2, sh: 2048, mir: 3 },
  medium: { k: 0.84, aa: 2, sh: 1024, mir: 4 },
  low: { k: 0.62, aa: 0, sh: 1024, mir: 4 },
};

/* ================= renderer ================= */
const cv = $('gl'),
  R = new THREE.WebGLRenderer({ canvas: cv, antialias: false, powerPreference: 'high-performance', stencil: false });
R.setPixelRatio(1);
let cabinFill = 0.5,
  cabinGlow = 1;
R.toneMapping = THREE.NoToneMapping;
R.outputColorSpace = THREE.LinearSRGBColorSpace;
R.shadowMap.enabled = true;
R.shadowMap.type = THREE.PCFSoftShadowMap;
R.autoClear = true;
const post = new Post(R),
  scene = new THREE.Scene(),
  cam = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 3600),
  mcam = new THREE.PerspectiveCamera(24.6, 5, 0.5, 300);
const mrt = new THREE.WebGLRenderTarget(1280, 256, { type: THREE.HalfFloatType });
const mirTex = mrt.texture,
  snd = new Sound();
let dyn = 1,
  ema = 16,
  dynT = 0,
  asp = 16 / 9; // shape of the picture
const PH = 600; // height of the phone's stage, whose width follows the screen
function resize() {
  // held upright, a phone shows a note to turn it: keep the sideways size behind that
  const w = PHONE ? Math.max(innerWidth, innerHeight) : innerWidth,
    h = PHONE ? Math.min(innerWidth, innerHeight) : innerHeight,
    k = PHONE ? h / PH : Math.min(w / 1920, h / 1080);
  const W = PHONE ? w : 1920 * k,
    H = PHONE ? h : 1080 * k,
    s = $('stage').style;
  if (PHONE) {
    asp = w / h;
    s.width = w / k + 'px';
    s.height = PH + 'px';
    s.setProperty('--k', k);
  }
  s.transform = `translate(${(w - W) / 2}px,${(h - H) / 2}px) scale(${k})`;
  Object.assign(cv.style, { width: W + 'px', height: H + 'px', left: (w - W) / 2 + 'px', top: (h - H) / 2 + 'px' });
  const q = Q[set.quality],
    d = Math.min(window.devicePixelRatio || 1, PHONE || set.quality === 'ultra' ? 2 : 1.25);
  const rh = Math.round((clamp(H * d, 360, set.quality === 'ultra' ? 1440 : 1080) * Math.max(0.7, q.k * dyn)) / 2) * 2,
    rw = Math.round((rh * asp) / 2) * 2,
    same = post.w === rw && post.h === rh;
  R.setSize(rw, rh, false);
  post.size(rw, rh, q.aa);
  post.U.asp.value = cam.aspect = asp;
  cam.updateProjectionMatrix();
  if (!same) still();
  if (sun.shadow.mapSize.x !== q.sh) {
    sun.shadow.mapSize.set(q.sh, q.sh);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
  }
}

// a new size wipes the canvas, and nothing is drawn while paused: draw the waiting picture once more
function still() {
  const s = G?.state;
  if (s !== 'pause' && s !== 'results') return;
  if (s === 'pause') G.state = G.prev;
  render(1 / 60);
  G.state = s;
  quiet();
}

/* ================= lights ================= */
const sun = new THREE.DirectionalLight(0xffffff, 3);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 260 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.035;
scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
scene.add(hemi);
const pts = [0, 1, 2].map(() => {
  const p = new THREE.PointLight(0xffa050, 0, 34, 2);
  scene.add(p);
  return p;
});
const beam = new THREE.SpotLight(0xfff0d8, 0, 150, 0.46, 1, 1.7);
scene.add(beam, beam.target);

/* ================= level ================= */
let theme,
  track,
  world,
  sky,
  skyline,
  envRT,
  time = 0;
function loadTrack(id) {
  if (world && world.id === id) return;
  world?.dispose();
  if (sky) {
    scene.remove(sky, skyline);
    sky.material.dispose();
    skyline.material.map.dispose();
  }
  envRT?.dispose();
  theme = THEMES[id];
  track = new Track(theme);
  world = new World(scene, track, theme, id);
  world.finish = theme.km * 1000;
  sky = makeSky(theme);
  skyline = makeSkyline(theme, id);
  scene.add(sky, skyline);
  envRT = makeEnv(R, theme);
  scene.environment = envRT.texture;
  scene.environmentIntensity = theme.env;
  cabinFill = theme.night ? 0.1 : id === 'sunset' ? 0.34 : 0.62;
  cabinGlow = theme.night ? 1 : id === 'sunset' ? 0.7 : 0.3;
  scene.fog = new THREE.FogExp2(theme.fog, theme.fogD);
  sun.color.copy(theme.dir);
  sun.intensity = 1;
  hemi.color.copy(theme.hemi[0]);
  hemi.groundColor.copy(theme.hemi[1]);
  hemi.intensity = theme.hemi[2];
  for (const p of pts) {
    p.color.copy(theme.lampC);
    p.intensity = theme.lampI * 1.6;
  }
  beam.intensity = theme.night ? 620 : 0;
  pool.visible = theme.night === 1;
  headMat.emissiveIntensity = theme.night ? 2.4 : id === 'canyon' ? 6.5 : 4.5;
  post.has = false;
}
/** On the menu and in the garage the three street lamps light the car from the side the camera is on. */
let showing = false;
function showLight(car) {
  const on = G.state === 'menu' && !D.open;
  if (!on && !showing) return;
  showing = on;
  if (!on) {
    for (const p of pts) {
      p.color.copy(theme.lampC);
      p.intensity = theme.lampI * 1.6;
    }
    return;
  }
  const dx = cam.position.x - car.x,
    dz = cam.position.z - car.z,
    d = Math.hypot(dx, dz) || 1,
    fx = dx / d,
    fz = dz / d;
  SHOWROOM.lamps.forEach(([right, up, near, power], i) => {
    pts[i].color.set(SHOWROOM.lampColor);
    pts[i].intensity = power / theme.exp;
    pts[i].position.set(car.x + fx * near + fz * right, car.y + up, car.z + fz * near - fx * right);
  });
}
const laneX = (i) => (i + 0.5) * theme.lw - world.half,
  laneOf = (x) => clamp(Math.floor((x + world.half) / theme.lw), 0, theme.lanes - 1);
function place(o, s, lat, yaw = 0, y = 0) {
  const a = track.at(s, place.a || (place.a = {})),
    f = track.shift(s, lat),
    l = lat + f.x;
  o.position.set(a.x + Math.cos(a.h) * l, a.y + y + f.y, a.z + Math.sin(a.h) * l);
  o.rotation.set(Math.atan(a.g + f.dy), -(a.h + yaw + Math.atan(f.dx)), 0, 'YXZ');
  return o;
}
/** Where a car at `lat` is in the world: like track.pos, but on its own side of a fork. */
function spot(s, lat, h = 0, v) {
  const f = track.shift(s, lat),
    x = f.x,
    y = f.y;
  return track.pos(s, lat + x, h + y, v);
}
// lanes on the two sides of the wall in a fork
const sideOf = (l) => (l < theme.lanes / 2 ? -1 : 1),
  parted = (a, l) => !!theme.course && sideOf(l) !== sideOf(a.lane) && track.walled(a.s, 25 + a.v * 0.9),
  apart = (a, o) => !!theme.course && a.lat < 0 !== o.lat < 0 && track.walled(a.s);
// the speed the road ahead allows, slowing at `br` m/s² for corners taken at `g` m/s² sideways
function pace(s, lat, g, br, reach = 170, dir = 1, grip = 0) {
  let v = 999;
  for (let d = reach; d >= 0; d -= 6) {
    const k = Math.abs(track.bend(Math.max(0, s + d * dir), lat)),
      c = Math.sqrt((grip ? g * turnIn(k, grip) : g) / Math.max(1e-5, k));
    v = Math.min(c, Math.sqrt(v * v + 2 * br * 6));
  }
  return v;
}

/* ================= shared effects ================= */
const radial = new THREE.CanvasTexture(
  canvas(128, 128, (g) => {
    const q = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    q.addColorStop(0, '#fff');
    q.addColorStop(0.35, 'rgba(255,255,255,.5)');
    q.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = q;
    g.fillRect(0, 0, 128, 128);
  }),
);
const blobT = new THREE.CanvasTexture(
  canvas(128, 256, (g) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, 128, 256);
    // soft spill around the car, a dark core under the floor, and a tight patch under each tyre
    softRect(g, 13, '#b4b4b4', 25, 29, 78, 198);
    softRect(g, 6, 'rgba(255,255,255,.75)', 31, 38, 66, 180);
    for (const x of [-37, 37]) for (const y of [-54, 54]) softRect(g, 3, '#fff', 64 + x - 8, 128 + y - 13, 16, 26);
  }),
);
const NI = 90,
  flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const blobs = new THREE.InstancedMesh(
  flat,
  new THREE.MeshBasicMaterial({
    color: 0,
    alphaMap: blobT,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  }),
  NI,
);
const pool = new THREE.InstancedMesh(
  flat,
  new THREE.MeshBasicMaterial({
    map: radial,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  }),
  NI * 2,
);
for (const m of [blobs, pool]) {
  m.frustumCulled = false;
  m.count = 0;
  m.renderOrder = 2;
  scene.add(m);
}
pool.setColorAt(0, new THREE.Color());
const NS = 120,
  sparks = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.025, 0.025, 1),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 4.6, 1.4) }),
    NS,
  ),
  sp = Array.from({ length: NS }, () => ({ p: new V3(), v: new V3(), l: 0 }));
sparks.frustumCulled = false;
sparks.count = 0;
scene.add(sparks);
let spi = 0;
function spark(pos, vel, n) {
  for (let i = 0; i < n; i++) {
    const q = sp[spi++ % NS];
    q.p.copy(pos);
    q.v
      .copy(vel)
      .multiplyScalar(0.55 + Math.random() * 0.4)
      .add(new V3((Math.random() - 0.5) * 9, Math.random() * 6, (Math.random() - 0.5) * 9));
    q.l = 0.25 + Math.random() * 0.5;
  }
}
/* braking guide: chevrons light up on the road where you will be going faster than the bend ahead allows. Amber: you will
   get round without braking, but slide and lose speed. Red: stay off the brakes and you hit the barrier. The colour comes
   from running the real corner physics ahead of the car. They go out as soon as the speed is right */
const NG = 18,
  GS = 7,
  guide = new THREE.InstancedMesh(
    (() => {
      const s = new THREE.Shape();
      for (const [i, [x, y]] of [
        [0, 0.75],
        [0.95, -0.2],
        [0.95, -0.75],
        [0, 0.2],
        [-0.95, -0.75],
        [-0.95, -0.2],
      ].entries())
        s[i ? 'lineTo' : 'moveTo'](x, y);
      return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2);
    })(),
    new THREE.MeshBasicMaterial({
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -5,
    }),
    NG * 3,
  ),
  okV = new Float32Array(NG + 1);
guide.frustumCulled = false;
guide.count = 0;
guide.renderOrder = 3;
guide.setColorAt(0, new THREE.Color());
scene.add(guide);
let guideK = 0,
  guideR = 0;
const ahead = {
  bend: (s, lat) => track.bend(s, lat),
  along: (s, lat) => track.along(s, lat),
  laneX,
  shut: (s, a, b) => b < 0 || b >= theme.lanes || (sideOf(a) !== sideOf(b) && track.walled(s, 25)),
};
function drawGuide(dt) {
  const p = G.me,
    on = G.state === 'race' && !p.fin && p.v > 14,
    s0 = (Math.floor(p.s / GS) + 1) * GS;
  guideK = damp(guideK, on ? 1 : 0, 8, dt);
  let n = 0,
    most = 0;
  if (guideK > 0.02) {
    // the speed each point allows, worked back from the far end at a comfortable braking rate
    okV[NG] = 999;
    const safe = (k) => (theme.course ? holdOf(p.spec.grip, p.v * 0.7, k) : p.bite || 12);
    for (let i = NG; i--;) {
      const k = Math.abs(track.bend(s0 + i * GS, laneX(p.lane)));
      okV[i] = Math.min(Math.sqrt(safe(k) / Math.max(k, 1e-5)), Math.sqrt(okV[i + 1] ** 2 + 2 * 7 * GS));
    }
    // a touch faster than now, so that amber can be trusted
    const c = { s: p.s, lat: p.lat, lane: p.lane, v: p.v * 1.03, push: p.push, acc: p.acc, grip: p.spec.grip },
      wall = on && theme.course && foresee(c, ahead, NG * GS + 50) === 2;
    guideR = damp(guideR, wall ? 1 : 0, 14, dt);
    for (let i = 0; i < NG; i++) {
      const ex = p.v - okV[i],
        s = s0 + i * GS,
        f = smooth(0.4, 3, ex) * smooth(4, 9, s - p.s) * (1 - smooth(0.7, 1, i / NG)) * guideK;
      if (f < 0.02) continue;
      most = Math.max(most, f);
      // in the lanes beside this one as well: from the chase camera the car hides its own
      for (let l = p.lane - 1; l <= p.lane + 1; l++) {
        if (l !== p.lane && ahead.shut(s, p.lane, l)) continue;
        place(dm, s, laneX(l), 0, 0.02);
        dm.scale.setScalar(1);
        dm.updateMatrix();
        guide.setMatrixAt(n, dm.matrix);
        dc.setRGB(1, lerp(0.5, 0.03, guideR), 0.02).multiplyScalar(f * (theme.night ? 0.55 : 1.1));
        guide.setColorAt(n++, dc);
      }
    }
    guide.instanceMatrix.needsUpdate = true;
    guide.instanceColor.needsUpdate = true;
  }
  guide.count = n;
  // on a phone the brake button says the same
  const warn = !on || most < 0.3 ? '' : guideR > 0.5 ? 'red' : 'amber',
    b = PHONE && document.querySelector('#tp .brake');
  if (b && b.dataset.warn !== warn) b.dataset.warn = warn;
}
/* slipstream: pale streaks of air rushing past on both sides of the hole the car ahead makes */
const NW = 46,
  airs = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }),
    NW,
  ),
  airD = Array.from({ length: NW }, (_, i) => ({
    u: i / NW,
    s: i & 1 ? 1 : -1,
    w: Math.random(),
    y: Math.random(),
    l: Math.random(),
  }));
airs.frustumCulled = false;
airs.count = 0;
airs.renderOrder = 5;
airs.setColorAt(0, new THREE.Color());
scene.add(airs);
/* what shows the tow from behind: two counter-rotating vortices curling off the tail of the car ahead. They appear as you
   close in, tighten and brighten the deeper you sit in the wake, and turn gold once the slingshot is ready */
const VN = 34,
  VS = 3,
  vortG = new THREE.BufferGeometry(),
  vortU = { k: { value: 0 }, t: { value: 0 }, g: { value: 0 }, d: { value: 1 } },
  vort = new THREE.Mesh(
    vortG,
    new THREE.ShaderMaterial({
      uniforms: vortU,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: `attribute vec3 q;varying vec3 vQ;varying float vD;void main(){vQ=q;vec4 m=viewMatrix*vec4(position,1.);vD=-m.z;gl_Position=projectionMatrix*m;}`,
      // q: along the trail, across the ribbon, strand
      fragmentShader: `varying vec3 vQ;varying float vD;uniform float k,t,g,d;void main(){
        float e=1.-vQ.y*vQ.y,u=vQ.x,w=.55+.45*sin(u*26.-t*19.+vQ.z*2.1);
        float a=e*e*w*smoothstep(0.,.05,u)*pow(1.-u,1.35)*k*smoothstep(3.,8.,vD);
        gl_FragColor=vec4(mix(vec3(.86,.94,1.),vec3(1.,.74,.2),g)*d,a);}`,
    }),
  ),
  vortP = new Float32Array(2 * VS * VN * 2 * 3);
{
  const q = [],
    I = [];
  for (let s = 0; s < 2 * VS; s++)
    for (let i = 0; i < VN; i++) {
      q.push(i / (VN - 1), -1, s, i / (VN - 1), 1, s);
      const a = (s * VN + i) * 2;
      if (i < VN - 1) I.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
  vortG.setAttribute('position', new THREE.BufferAttribute(vortP, 3).setUsage(THREE.DynamicDrawUsage));
  vortG.setAttribute('q', new THREE.Float32BufferAttribute(q, 3));
  vortG.setIndex(I);
  vort.frustumCulled = false;
  vort.visible = false;
  vort.renderOrder = 5;
  scene.add(vort);
}
const vA = new V3(),
  vB = new V3(),
  vT = new V3(),
  vR = new V3(),
  vUp = new V3(),
  vC = Array.from({ length: VN }, () => new V3());
function drawVortex(dt) {
  const p = G.me;
  let o = null,
    near = 62;
  if (G.state === 'race' && p.v > 16 && !(p.sling > 0))
    for (const a of G.cars) {
      if (a === p || a.v < 12 || Math.abs(a.lat - p.lat) > 1.5) continue;
      const gap = a.s - a.hl - p.s;
      if (gap > 1 && gap < near) {
        near = gap;
        o = a;
      }
    }
  if (o) drawVortex.o = o;
  const want = o ? 0.22 * (1 - smooth(40, 62, near)) + 0.78 * (p.tow || 0) : 0;
  vortU.k.value = damp(vortU.k.value, want * 0.85, want > vortU.k.value ? 5 : 3.5, dt);
  const k = vortU.k.value;
  o = drawVortex.o;
  vort.visible = G.state !== 'menu' && k > 0.01 && !!o;
  if (!vort.visible) return;
  vortU.t.value = (vortU.t.value + dt) % 660;
  vortU.g.value = damp(vortU.g.value, (p.slip || 0) >= READY ? 1 : 0, 8, dt);
  vortU.d.value = theme.night ? 0.5 : 1;
  const L = clamp(o.s - o.hl - p.s - 1, 5, 19),
    top = 0.86,
    t = vortU.t.value;
  for (let h = 0; h < 2; h++) {
    const s = h ? 1 : -1;
    for (let j = 0; j < VS; j++) {
      const b = h * VS + j;
      for (let i = 0; i < VN; i++) {
        const u = i / (VN - 1),
          r = 0.07 + (0.15 + 0.32 * k) * Math.sqrt(u),
          th = s * (u * L * 1.15 - t * 9) + (j / VS) * 6.283;
        // the pair drifts inward and sinks as it trails away
        place(dm, o.s - o.hl - u * L, o.lat + s * (o.hw * 0.84 - 0.3 * u), 0, top - 0.26 * u);
        vR.set(1, 0, 0).applyQuaternion(dm.quaternion);
        vUp.set(0, 1, 0).applyQuaternion(dm.quaternion);
        vC[i]
          .copy(dm.position)
          .addScaledVector(vR, Math.cos(th) * r)
          .addScaledVector(vUp, Math.sin(th) * r);
      }
      for (let i = 0; i < VN; i++) {
        vT.copy(vC[Math.min(VN - 1, i + 1)]).sub(vC[Math.max(0, i - 1)]);
        vA.copy(cam.position).sub(vC[i]);
        vT.cross(vA).normalize();
        const w = 0.026 + 0.045 * (i / VN);
        for (const e of [0, 1]) {
          vB.copy(vC[i]).addScaledVector(vT, e ? w : -w);
          vB.toArray(vortP, ((b * VN + i) * 2 + e) * 3);
        }
      }
    }
  }
  vortG.attributes.position.needsUpdate = true;
}
function drawWake(dt) {
  const p = G.me,
    k = G.state === 'race' ? Math.max(p.tow || 0, p.sling > 0 ? 0.9 : 0) : 0;
  let n = 0;
  if (k > 0.04) {
    const o = p.slipOf,
      ahead = p.sling > 0 || !o ? 24 : clamp(o.s - o.hl - p.s, 5, 46),
      wide = o && !(p.sling > 0) ? o.hw : 1,
      tall = 1.25;
    for (const q of airD) {
      q.u -= (dt * (14 + p.v * 0.45)) / (ahead + 5);
      if (q.u < 0) {
        q.u += 1;
        q.w = Math.random();
        q.y = Math.random();
        q.l = Math.random();
      }
      // they leave the corners of the car ahead and close in behind it
      const s = p.s - 5 + q.u * (ahead + 5),
        spread = wide + 0.12 + q.w * 0.5 + 0.35 * Math.sin(q.u * 3.1),
        // faint right beside the cockpit, so they never draw over the view
        fade = Math.sin(Math.PI * q.u) * k * smooth(1, set.cam > 1 ? 12 : 5, s - p.s + (set.cam > 1 ? 0 : 5));
      place(dm, s, lerp(p.lat, o && !(p.sling > 0) ? o.lat : p.lat, q.u) + q.s * spread, 0, 0.2 + q.y * tall);
      dm.scale.set(0.009, 0.009, 1.4 + q.l * 2.6);
      dm.updateMatrix();
      airs.setMatrixAt(n, dm.matrix);
      dc.setRGB(0.5, 0.62, 0.72).multiplyScalar(fade * (theme.night ? 0.45 : 0.9));
      airs.setColorAt(n++, dc);
    }
    airs.instanceMatrix.needsUpdate = true;
    airs.instanceColor.needsUpdate = true;
  }
  airs.count = n;
}
/* tyre smoke: soft round puffs, and dark marks laid on the road */
const NP = 220,
  puffs = Array.from({ length: NP }, () => ({ p: new V3(), v: new V3(), l: 0, t: 1, a: 0, r: 1 })),
  smokeG = new THREE.BufferGeometry(),
  smokeP = new THREE.BufferAttribute(new Float32Array(NP * 3), 3),
  smokeD = new THREE.BufferAttribute(new Float32Array(NP * 2), 2),
  smoke = new THREE.Points(
    smokeG.setAttribute('position', smokeP).setAttribute('aD', smokeD),
    new THREE.ShaderMaterial({
      uniforms: { uC: { value: new THREE.Color(1, 1, 1) }, uH: { value: 1000 } },
      transparent: true,
      depthWrite: false,
      vertexShader:
        'attribute vec2 aD;uniform float uH;varying float vA;void main(){vec4 p=modelViewMatrix*vec4(position,1.);vA=aD.y*smoothstep(1.2,4.,-p.z);gl_Position=projectionMatrix*p;gl_PointSize=min(aD.x*uH/max(.5,-p.z),420.);}',
      fragmentShader:
        'uniform vec3 uC;varying float vA;void main(){vec2 q=gl_PointCoord*2.-1.;float r=dot(q,q);if(r>1.)discard;float n=.82+.18*sin(q.x*5.+vA*40.)*sin(q.y*4.+1.);gl_FragColor=vec4(uC*(1.06-.22*q.y*-1.),vA*(1.-r)*(1.-r)*n);}',
    }),
  );
smoke.frustumCulled = false;
smoke.renderOrder = 6;
scene.add(smoke);
let pfi = 0;
function puff(pos, vel, a, r) {
  const q = puffs[pfi++ % NP];
  q.p.copy(pos);
  q.v.copy(vel);
  q.l = q.t = 0.7 + Math.random() * 0.6;
  q.a = a;
  q.r = r;
}
const NM = 700,
  marks = new THREE.InstancedMesh(
    flat,
    new THREE.MeshBasicMaterial({
      color: 0x050505,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    NM,
  );
marks.frustumCulled = false;
marks.count = 0;
marks.renderOrder = 1;
scene.add(marks);
let mki = 0;
function clearTyres() {
  for (const q of puffs) q.l = 0;
  marks.count = mki = 0;
}
const flames = [0, 1, 2, 3].map(() => {
  const m = new THREE.Mesh(
    new THREE.ConeGeometry(0.055, 0.6, 12, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.3),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.2, 2.6, 9),
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: 2,
    }),
  );
  m.visible = false;
  return m;
});

/* ================= cars ================= */
const cache = new Map(),
  imported = [];
const roster = () => [...CARS, ...imported.map((i) => i.spec)];
const specOf = (id) => roster().find((c) => c.id === id) || CARS[0];
/* Race and drag share one garage: the cars the player owns, with their parts and paint. Cruise is open to every car. */
const owned = () => set.mode !== 'cruise';
/** The player's own car of this model, the chosen one first; null in cruise, or when they have none. */
const ownOf = (id) => {
  if (!owned()) return null;
  const g = D.own();
  return g.car.model === id ? g.car : g.cars.find((q) => q.model === id) || null;
};
const paintFor = (c, own = ownOf(c.id)) => own?.color || set.color[c.id] || c.color;
/** Every car that can be chosen in this mode. Two of the same model are told apart by their key. */
const lineup = () =>
  owned()
    ? D.own().cars.map((own) => ({ key: own.uid, own, c: specOf(own.model) }))
    : roster().map((c) => ({ key: c.id, own: null, c }));
const chosen = () => (owned() ? D.own().car.uid : set.car);
/** Settle which car the menu should show in this mode. */
function menuCar() {
  if (owned()) set.car = D.own().car.model;
  else set.car = specOf(set.free || set.car).id;
  return set.car;
}
function getCar(id, lite) {
  const ck = lite ? id + '*' : id;
  if (cache.has(ck)) return cache.get(ck);
  const c = specOf(id),
    im = imported.find((i) => i.spec.id === id);
  return keepCar(
    ck,
    c,
    im ? wrapImported(im.root, { spec: c, L: c.L, lhd: true, flip: c.flip }) : buildCar(c, buildOpts(c, lite)),
    !lite && !im,
  );
}
const buildOpts = (c, lite) => ({
  lite,
  color: paintFor(c),
  plate: { raijin: '06-66', akuma: '17-86' }[c.id] || '',
});
function keepCar(ck, c, g, own) {
  if (own) {
    dress(g.userData, c);
    outfit(g.userData, c);
  }
  const o = new THREE.Group();
  o.add(g);
  for (const w of g.userData.wheels) {
    o.add(w.hold);
    if (c.tireK) {
      w.hold.position.y *= c.tireK;
      w.hold.position.x *= c.tireOut;
    }
  }
  const a = { o, g, u: g.userData, spec: c };
  cache.set(ck, a);
  return a;
}
// the player's chosen plate; 'auto' keeps each car's home country
const home = (c) => c.plate || 'jp',
  plateStyle = (c) => (PLATES[set.plate] ? set.plate : home(c)),
  PT = {
    homura: '20-30',
    tsurugi: '35-07',
    hayate: '07-77',
    raijin: '06-66',
    akuma: '17-86',
  };
function dress(u, c) {
  setPlate(u, plateStyle(c), set.ptext || (plateStyle(c) === home(c) ? PT[c.id] : ''));
}
/* garage edits, saved per car */
const mod = (id) => set.mods[id] || {},
  WINGS = {
    none: 'None',
    lip: 'Lip',
    duck: 'Ducktail',
    rally: 'Street',
    gt: 'GT',
    hyper: 'Swan neck',
    twin: 'Twin deck',
    loop: 'Loop',
    hoop: 'Hoop',
    bow: 'Arch',
    arrow: 'Arrow',
  },
  TINT = [
    ['Clear', 0.34],
    ['Stock', 0.55],
    ['Dark', 0.84],
    ['Limo', 0.96],
  ],
  // how far the body drops, as a share of the car's own arch gap, so tires never poke through
  RIDE = [
    ['Stock', 0],
    ['Low', -0.42],
    ['Slammed', -0.82],
    ['Raised', 0.8],
  ];
const NEON = {
    '#ff2a2a': 'Red',
    '#ff2fb0': 'Pink',
    '#8b3dff': 'Violet',
    '#2a6bff': 'Blue',
    '#19e0d0': 'Cyan',
    '#35ff5a': 'Green',
    '#ffb020': 'Amber',
  },
  RIMC = ['#e3e5e8', '#8f949a', '#3a3d42', '#111214', '#f4f4f2', '#c9a03c', '#8a5a34', '#b3161c'],
  CALC = ['#b31218', '#e0a500', '#1f4fd0', '#2f9a4a', '#e8541a', '#17181a', '#e8e9ea'];
const TRIMC = ['#1f2023', '#8c1a16', '#6b4226', '#b8a888', '#d8d4cc', '#1f3a66', '#c08a08', '#2f5a48'],
  THREADC = ['#d8d8d8', '#b3191f', '#e8541a', '#d19c14', '#2c62c4', '#3a9a5a'],
  LUMC = ['#ffffff', '#ff3030', '#ff7a3c', '#ffd070', '#3cff8a', '#3cc8ff', '#4a6aff', '#c050ff'];
const STAGE = ['Stock', 'Stage 1', 'Stage 2', 'Stage 3'],
  TYRE = [
    ['Street', 0],
    ['Sport', 0.06],
    ['Slick', 0.12],
  ];
// Power multiplier for an engine stage. A car can name its own build (tune: [s1, s2, s3]); otherwise
// turbo engines have the most headroom, atmospheric ones less, electric and hybrid drives the least,
// and the gain levels off as stock power rises, so a hypercar gains a little and a small six a lot.
function stageK(c, i) {
  if (!i) return 1;
  if (c.tune) return c.tune[i - 1];
  const e = c.eng,
    head = e.ev ? 0.12 : e.turbo ? 0.35 : 0.18,
    level = Math.min(1.8, Math.max(0.45, (600 / (e.kw * 1.341)) ** 0.75));
  return 1 + head * level * [0.3, 0.65, 1][i - 1];
}
// tire grip: a car can name its slick figure (slick: 1.38), with sport tires halfway there
const tyreG = (c, i) => c.grip + (c.slick ? (c.slick - c.grip) * [0, 0.5, 1][i] : TYRE[i][1]);
function tuned(c, own = ownOf(c.id)) {
  if (own) return roadSpec(own, c);
  if (owned()) return c;
  const m = mod(c.id),
    i = m.eng || 0,
    k = stageK(c, i);
  return k === 1 && !m.tyre
    ? c
    : {
        ...c,
        grip: tyreG(c, m.tyre || 0),
        eng: { ...c.eng, kw: c.eng.kw * k, tq: c.eng.tq * k, turbo: c.eng.turbo || (c.tuneTurbo && i >= c.tuneTurbo) ? 1 : 0 },
      };
}
function outfit(u, c) {
  const m = mod(c.id),
    // a stored design is read first; until then the car keeps its own wheels
    wait = RIM_MADE[m.rim] && !scanReady('rims'),
    rim = (!wait && m.rim) || c.rim,
    w = [rim, m.rimC || c.rimColor, m.cal || c.caliper].join(),
    wg = m.wing || c.wing;
  if (w !== (u.wk || [c.rim, c.rimColor, c.caliper].join())) {
    setWheels(u, rim, m.rimC || c.rimColor, m.cal || c.caliper);
  }
  u.wk = w;
  if (wait) needScans(['rims']).then((bad) => bad.length || outfit(u, c));
  if (wg !== (u.gk || c.wing)) setWing(u, wg);
  u.gk = wg;
  const K = u.K,
    hx = (q) => '#' + q.color.getHexString();
  if (K) {
    u.K0 ??= [
      hx(K.low),
      hx(K.st),
      K.lum
        ? '#' +
          K.lum.color
            .clone()
            .multiplyScalar(1 / 0.85)
            .getHexString()
        : '',
    ];
    K.low.color.set(m.trim || u.K0[0]);
    K.perf.color.copy(K.low.color);
    K.st.color.set(m.thread || u.K0[1]);
    K.lum?.color.set(m.lum || u.K0[2]).multiplyScalar(0.85);
  }
  setFinish(u, m.fin || c.finish);
  setRoof(u, c.hardtop ? m.top !== 'off' : m.top === 'on');
  if (u.hood) u.hood.material = m.hood === 'carbon' ? u.carbonM : u.paint;
  u.pane.opacity = TINT[m.tint ?? 1][1];
  u.ride = RIDE[m.ride || 0][1] * (c.archGap ?? 0.038);
}
// underglow: four light tubes under the sills and bumpers, lighting the asphalt with a real falloff
const neon = new THREE.Mesh(
  flat,
  new THREE.ShaderMaterial({
    uniforms: {
      uC: { value: new THREE.Color() },
      uH: { value: new THREE.Vector2() },
      uS: { value: new THREE.Vector2() },
      uI: { value: 1 },
      uO: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -5,
    polygonOffsetUnits: -5,
    vertexShader:
      'varying vec2 vP;uniform vec2 uS;void main(){vP=position.xz*uS;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 vP;uniform vec3 uC;uniform vec2 uH,uS;uniform float uI,uO;
    float h2(vec2 p){p=fract(p*vec2(.1031,.1173));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
    float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
    float tube(vec2 p,vec2 c,vec2 e){vec2 d=max(abs(p-c)-e,0.);float q=dot(d,d);const float h=.15;return h*h/(q+h*h)*(h/sqrt(q+h*h))+.05*exp(-q*3.2);}
    void main(){vec2 p=vec2(abs(vP.x),vP.y);float e=tube(p,vec2(uH.x-.16,0.),vec2(0.,uH.y*.5))+.7*tube(p,vec2(0.,-uH.y+.42),vec2(uH.x*.55,0.))+.7*tube(p,vec2(0.,uH.y-.42),vec2(uH.x*.55,0.));
      vec2 w=vec2(vP.x,vP.y-uO);float g=.55+.5*ns(w*46.)+.35*ns(w*13.)-.2*ns(w*2.);
      vec2 f=smoothstep(uS*.5,uS*.5-.5,abs(vP));gl_FragColor=vec4((uC+vec3(.5)*min(e*e*.5,.5))*e*g*uI*f.x*f.y,1.);}`,
  }),
);
neon.renderOrder = 3;
function glowUnder() {
  const c = mod(set.car).neon,
    a = G.me,
    u = neon.material.uniforms;
  neon.removeFromParent();
  if (!c || !a || a.id !== set.car || a.u.imported) return;
  u.uC.value.set(c).lerp(new THREE.Color(1, 1, 1), 0.1);
  u.uH.value.set(a.hw, a.hl);
  u.uS.value.set(a.hw * 2 + 2.6, a.hl * 2 + 2.2);
  u.uI.value = theme.night ? 0.6 : theme.id === 'canyon' || set.track === 'canyon' ? 0.16 : 0.3;
  neon.scale.set(u.uS.value.x, 1, u.uS.value.y);
  // almost on the asphalt: any higher and the sheet hides the bottom of the tyres
  neon.position.y = 0.005;
  neon.onBeforeRender = () => {
    u.uO.value = a.s % 500;
  };
  a.o.add(neon);
}
function tint(id, col) {
  for (const a of [cache.get(id), cache.get(id + '*')]) if (a) tint1(a, col);
}
function tint1(a, col) {
  if (a.u.paint) a.u.paint.color.set(col);
  else a.u.paints?.forEach((m) => m.color.set(col));
}
function drop(id) {
  const a = cache.get(id);
  if (a) {
    scene.remove(a.o);
    cache.delete(id);
  }
}
/* How a car takes a curve. Looks only: the angle lives in `slide` and never feeds back into speed or lanes.
   Low grip hangs the tail out, middling grip skates on all four tyres, high grip (or four-wheel drive) just bites.
   The curve has the first say: bends under about 35 degrees are simply driven, and only long, tight ones earn a full drift. */
const CORNER = { drift: 'Drifts', slide: 'Slides', grip: 'Grips' };
const corner = (c) => {
  const h = c.grip + (c.awd ? 0.05 : 0);
  return h < 1.23 ? 'drift' : h < 1.295 ? 'slide' : 'grip';
};
class Actor {
  constructor(id, s, lane, lite) {
    Object.assign(this, getCar(id, lite));
    this.id = id;
    if (!lite) this.spec = tuned(this.spec);
    this.s = s;
    this.lane = lane;
    this.lat = laneX(lane);
    this.latV = 0;
    this.v = 0;
    this.yaw = 0;
    this.slide = 0;
    this.wide = 0;
    this.scrub = 0;
    this.style = corner(this.spec);
    this.roll = 0;
    this.pitch = 0;
    this.rpm = 1000;
    this.gear = 1;
    this.boost = 0;
    this.shift = 0;
    this.spin = 0;
    this.hw = this.u.half[0];
    this.hl = this.u.half[1];
    this.mass = this.spec.mass;
    this.brake = 0;
    this.acc = 0;
    this.steer = 0;
    this.cool = 0;
    scene.add(this.o);
    this.o.visible = true;
    this.g.position.set(0, 0, 0);
  }
  lateral(dt) {
    // always settles on a lane centre: there is no free steering
    const rate = clamp(this.v / 14, 0, 1),
      w = 6.4 * rate + 0.001,
      e = laneX(this.lane) - this.lat,
      a = w * w * e - 2 * w * 0.92 * this.latV;
    this.latV += a * dt;
    const m = Math.min(11, this.v * 0.4);
    this.latV = clamp(this.latV, -m, m);
    this.lat += this.latV * dt;
    this.yaw = damp(this.yaw, Math.atan2(this.latV, Math.max(8, this.v)) * 1.15, 14, dt);
    const k = track.bend(this.s, this.lat),
      ay = clamp(a + k * this.v * this.v, -16, 16);
    this.ay = ay;
    this.roll = damp(this.roll, ay * 0.0032, 7, dt);
    this.pitch = damp(this.pitch, clamp(this.acc, -12, 12) * 0.0019, 6, dt);
    this.steer = damp(
      this.steer || 0,
      clamp(Math.atan((a / Math.max(60, this.v * this.v)) * 2.6) * 1.5 + k * 3, -0.5, 0.5),
      12,
      dt,
    );
    this.corner(k, dt);
  }
  corner(k, dt) {
    const g = (Math.abs(k) * this.v * this.v) / 9.81,
      // a hairpin is slow, but the car still turns on its tail
      tight = smooth(0.02, 0.045, Math.abs(k)),
      q = Math.sign(k) * smooth(lerp(14, 6, tight), lerp(26, 11, tight), this.v),
      t = (this.ct = (this.ct || this.lane * 2) + dt);
    const need = smooth(0.6, 1.75, track.turn(this.s)),
      // planted: the nose tucks in toward the inside
      a0 = smooth(0.2, 1.1, g) * 0.028,
      w0 = -smooth(0.2, 1.1, g) * 0.1;
    let a = a0,
      w = w0,
      f = 0;
    if (this.style === 'drift') {
      // tail out, held on opposite lock, breathing as the driver works the throttle
      f = smooth(0.3, 0.95, g);
      a = f * 0.235 * (1 + 0.1 * Math.sin(t * 2.1) + 0.05 * Math.sin(t * 5.3));
      w = f * 0.2;
    } else if (this.style === 'slide') {
      // all four tyres skating: less angle, pushed wide, with small quick corrections
      f = smooth(0.35, 1, g);
      a = f * (0.095 + 0.028 * Math.sin(t * 6.4));
      w = f * (0.3 + 0.05 * Math.sin(t * 3.7));
      f *= 0.5;
    }
    f *= need;
    a = lerp(a0, a, this.style === 'grip' ? 0 : need);
    w = lerp(w0, w, this.style === 'grip' ? 0 : need);
    this.slide = damp(this.slide, a * q, this.style === 'drift' ? 3.6 : 5, dt);
    this.wide = damp(this.wide, -w * q, 3, dt);
    this.scrub = damp(this.scrub, f * Math.abs(q), 5, dt);
  }
  visual(dt) {
    // pop-up headlamps rise at night, in the garage and whenever you flash; the garage can also pin them
    if (this.u.pops?.length) {
      const m = this.me ? mod(this.id).pop : '',
        up = m === 'up' || (m !== 'down' && (theme.night || G.state === 'menu')) || (this.me && G.flash > 0);
      this.pop = damp(this.pop ?? (G.state === 'menu' ? 0 : +up), +up, this.me && G.flash > 0 ? 22 : 5, dt);
      for (const q of this.u.pops) q.rotation.x = this.pop * q.userData.open;
    }
    place(this.o, this.s, this.lat + this.wide, this.yaw + this.slide);
    this.g.rotation.set(this.pitch, 0, this.roll, 'YXZ');
    this.g.position.y =
      (this.u.ride || 0) +
      (this.spec.bodyUp || 0) +
      (this.lift || 0) -
      Math.abs(this.roll) * 0.2 +
      (this.v > 5 ? Math.sin(this.s * 0.9) * 0.0015 + Math.sin(this.s * 2.3) * 0.001 : 0);
    this.spin += (this.v * dt) / ((this.spec.wheelR || 0.34) * (this.spec.tireK || 1));
    for (const w of this.u.wheels) {
      w.spin.rotation.x = -(this.spin + ((w.front ? this.extraF : this.extra) || 0)) * w.s;
      // turned no further than the arches allow
      if (w.front) w.hold.rotation.y = -clamp(this.steer - this.slide * (this.style === 'grip' ? -1 : 0.9), -0.16, 0.16);
    }
    const i = this.brake > 0.05 ? 5 : G.state === 'menu' ? SHOWROOM.tail : theme.night ? 1.5 : 1.25;
    if (this.u.tail) this.u.tail.emissiveIntensity = i;
    this.u.tails?.forEach((m) => (m.emissiveIntensity = i * 0.6));
  }
}
const twp = new V3(),
  twv = new V3();
let wasParked = false;
function tyres(dt) {
  const parked = G.state === 'menu';
  // whatever the last race left on the road goes when the menu opens
  if (parked && !wasParked) clearTyres();
  wasParked = parked;
  if (parked) idling(dt);
  else
    for (const a of G.cars) {
      const near = Math.abs(a.s - G.me.s) < 130;
      if (!near || a.scrub < 0.12 || a.v < (a.axles ? 0.6 : 8)) {
        a.mk = 0;
        continue;
      }
      const R = track.at(a.s, {}),
        yaw = a.yaw + a.slide,
        step = a.v * dt;
      a.sm = (a.sm || 0) + dt * (a.style === 'drift' ? 46 : 20) * a.scrub * (a.me ? 1 : 0.5);
      const lay = (a.mk = (a.mk || 0) + step) > 1.1 && !a.u.imported;
      for (const w of a.u.wheels) {
        // a dragster marks the road with whichever wheels it drives; its smoke comes from drag/juice.js
        if (a.axles ? !(w.front ? a.axles.front : a.axles.rear) : w.front) continue;
        const x = w.hold.position.x,
          z = w.hold.position.z,
          lat = a.lat + a.wide + x * Math.cos(yaw) - z * Math.sin(yaw),
          s = a.s - z * Math.cos(yaw) - x * Math.sin(yaw);
        if (lay) {
          place(dm, s - a.mk / 2, lat, 0, 0.003);
          dm.scale.set(0.2 + Math.abs(a.slide) * 0.35, 1, a.mk + 0.08);
          dm.updateMatrix();
          marks.setMatrixAt(mki++ % NM, dm.matrix);
          marks.count = Math.min(NM, mki);
          marks.instanceMatrix.needsUpdate = true;
        }
        if (a.sm >= 1 && !a.axles) {
          spot(s - Math.random() * step, lat, 0.16, twp);
          const f = a.v * (0.3 + Math.random() * 0.2);
          twv.set(
            Math.sin(R.h) * f + (Math.random() - 0.5) * 1.6,
            0.5 + Math.random() * 0.8,
            -Math.cos(R.h) * f + (Math.random() - 0.5) * 1.6,
          );
          puff(twp, twv, (a.style === 'drift' ? 0.3 : 0.17) * (0.5 + 0.5 * a.scrub), a.style === 'drift' ? 1 : 0.7);
        }
      }
      if (lay) a.mk = 0.0001;
      if (a.sm >= 1) a.sm %= 1;
    }
  let n = 0;
  for (const q of puffs) {
    if (q.l <= 0) continue;
    q.l -= dt;
    q.v.multiplyScalar(Math.exp(-2.2 * dt));
    q.p.addScaledVector(q.v, dt);
    const t = 1 - Math.max(0, q.l) / q.t;
    smokeP.setXYZ(n, q.p.x, q.p.y + t * 0.35, q.p.z);
    smokeD.setXY(n++, q.r * (0.55 + 2.1 * Math.sqrt(t)), q.a * Math.min(1, t * 9) * (1 - t) ** 1.4);
  }
  smokeG.setDrawRange(0, n);
  smoke.visible = n > 0;
  if (n) {
    smokeP.needsUpdate = smokeD.needsUpdate = true;
    // lit by the sky of the map it is on
    smoke.material.uniforms.uC.value
      .copy(theme.hemi[0])
      .lerp(theme.hor, 0.35)
      .multiplyScalar(theme.night ? 0.5 : 0.85);
    smoke.material.uniforms.uH.value = post.h / Math.tan((cam.fov * Math.PI) / 360) / 2;
  }
}
/* engine, gearbox, aero */
const torque = (e, r) =>
  e.ev
    ? Math.min(1, e.base / Math.max(r, 0.01))
    : (e.turbo ? 0.34 + 0.66 * smooth(0.18, 0.45, r) : 0.6 + 0.4 * smooth(0.2, 0.6, r)) * (1 - 0.27 * smooth(0.76, 1.02, r));
function drive(a, th, br, nos, dt, manual) {
  const c = a.spec,
    e = c.eng,
    g = e.gears,
    k = (v) => (v / c.wheelR) * 9.549 * e.fd;
  let rp = k(a.v) * g[a.gear - 1];
  const G = 9.81,
    grip = c.grip * G * (1 + a.v * a.v * 0.00004);
  if (a.hold > 0) {
    a.hold -= dt;
    if (rp > e.red * 0.985 || (rp < e.red * 0.3 && a.gear > 1)) a.hold = 0;
  }
  if (a.settle > 0) a.settle -= dt;
  if (a.shift > 0) a.shift -= dt;
  else if (!manual && !(a.hold > 0)) {
    if (rp > e.red * 0.972 && a.gear < g.length) {
      shiftTo(a, a.gear + 1);
      a.settle = 2.5;
    } else {
      // Kick down for power, drop through the gears under braking so the engine is on the boil at the exit, and only
      // step down lazily when coasting. Gears are skipped when the speed has fallen a long way.
      // Just after an upshift it stays put unless the car is braking or bogging down, and first gear is a last resort:
      // both keep it from hunting between two gears in slow traffic.
      const top = e.red * (br > 0.1 ? 0.76 : a.settle > 0 ? 0.6 : th > 0.5 ? 0.84 : 0.5);
      let n = a.gear;
      while (n > 1 && k(a.v) * g[n - 2] < (n === 2 ? Math.min(top, e.red * 0.58) : top)) n--;
      shiftTo(a, n);
    }
  }
  rp = k(a.v) * g[a.gear - 1];
  const slip = !e.ev && a.v < 14 && a.gear === 1 ? e.red * (0.16 + 0.4 * th) * (1 - a.v / 14) : 0;
  const tr = clamp(Math.max(rp, slip, e.idle), e.idle, e.red * 1.01);
  a.rpm = damp(a.rpm, tr + (tr > e.red * 0.99 ? (Math.random() - 0.5) * 300 : 0), a.shift > 0 ? 14 : 26, dt);
  a.boost = damp(a.boost, th > 0.2 && a.shift <= 0 ? smooth(0.2, 0.5, a.rpm / e.red) * th : 0, th > 0.2 ? 3.2 : 9, dt);
  const cut = rp > e.red * 1.005;
  let F =
    a.shift > 0 || cut
      ? 0
      : (th * e.tq * torque(e, a.rpm / e.red) * (e.ev ? 1 : 0.62 + 0.38 * a.boost) * g[a.gear - 1] * e.fd * 0.88 * (c.eff || 1)) /
        c.wheelR;
  if (nos) F += c.mass * (c.nosPush || 4.6);
  // the calm air behind another car, and the surge on pulling out of it
  if (th > 0) F += c.mass * ((a.tow || 0) * 1.1 + (a.sling > 0 ? 3.4 : 0));
  if (a.rb) F *= 1 + a.rb * 1.6;
  if (theme.course) F *= ease(a.over || 0);
  F = Math.min(F, c.mass * grip * (c.awd ? 1 : 0.68 + 0.1 * clamp(a.v / 30)));
  const D =
    (c.cd || 0.36) * a.v * a.v * (1 - 0.5 * (a.tow || 0)) + c.mass * 0.12 + (th < 0.05 ? c.mass * (0.5 + a.v * 0.008) : 0);
  const kap = Math.abs(track.bend(a.s, a.lat)),
    bite = holdOf(c.grip, a.v, theme.course ? kap : 0),
    over = Math.max(0, kap * a.v * a.v - bite);
  a.over = over;
  a.bite = bite;
  a.acc =
    F / c.mass -
    (D / c.mass) * (a.v > 0.3 ? 1 : 0) -
    br * grip * 0.98 * (a.v > 0.2 ? 1 : 0) -
    // where there are real corners sliding does not slow you like braking does: it carries you wide
    (theme.course ? scrub(over, c.grip) : Math.min(over * 1.5, 11));
  a.v = Math.max(0, a.v + a.acc * dt);
  a.brake = br;
}
/* slipstream: how much of the wake of the car ahead this one is sitting in, 0 to 1 */
const WAKE = 34,
  // charge needed before pulling out becomes a slingshot
  READY = 0.5;
function wake(a, o) {
  const gap = o.s - a.s - o.hl - a.hl,
    reach = WAKE;
  if (gap < -0.5 || gap > reach || o.v < 12) return 0;
  return (1 - smooth(0.45, 1.5, Math.abs(o.lat - a.lat))) * (1 - 0.75 * smooth(6, reach, gap)) * smooth(16, 32, a.v);
}
// let the stored charge go
function launch(p) {
  p.sling = p.slingT = 0.7 + p.slip * 1.1;
  p.slingK = p.slip;
  G.nos = Math.min(1, G.nos + 0.06 * p.slip);
  G.score += Math.round(60 * p.slip);
  p.slip = 0;
  snd.burst(420, 0.7, 0.34, 0.7, 'bandpass', 1500);
  toast('Slingshot');
}
/* With the slingshot on Space, a fresh press spends a ready charge first; that same press never burns nitrous */
function slingKey(p) {
  const down = !!(key.Space || key.KeyN);
  if (!down) p.keyUsed = false;
  else if (!p.keyWas && set.sling !== 'auto' && (p.slip || 0) >= READY && p.v > 20 && !p.brake) {
    p.keyUsed = true;
    launch(p);
  }
  p.keyWas = down;
}
// only the other racers leave a wake worth following; street cars do not
function slipstream(p, dt) {
  let best = 0,
    lead = null;
  for (const o of G.cars) {
    if (o === p) continue;
    const k = wake(p, o);
    if (k > best) {
      best = k;
      lead = o;
    }
  }
  p.tow = damp(p.tow || 0, best, best > (p.tow || 0) ? 7 : 4, dt);
  if (p.sling > 0) p.sling -= dt;
  if (lead) {
    p.slipOf = lead;
    p.slipT = set.sling === 'auto' ? 0.9 : 2.5;
    const was = p.slip || 0;
    // the closer you sit, the faster it winds up
    p.slip = Math.min(1, was + dt * (0.12 + 0.6 * best * best));
    if (was < READY && p.slip >= READY) snd.tone(660, 0.12, 0.14, 'sine');
    if (was < 1 && p.slip >= 1) snd.tone(990, 0.18, 0.16, 'sine');
    G.nos = Math.min(1, G.nos + dt * best * 0.05);
  } else if (p.slip > 0) {
    const o = p.slipOf;
    p.slipT -= dt;
    // pulled out from behind it with a charged run: slingshot
    const out = set.sling === 'auto' && o.s > p.s && p.v > 20 && Math.abs(o.lat - p.lat) > 1.4 && !p.brake && p.cool <= 0;
    if (p.slip >= READY && p.slipT > 0 && out) launch(p);
    else if (p.slipT <= 0) p.slip = Math.max(0, p.slip - dt * 0.9);
  }
}
// Shift and Ctrl work like paddles: in automatic the chosen gear is held for a few seconds
function paddle(d) {
  const a = G.me,
    e = a.spec.eng,
    n = a.gear + d;
  if (G.state !== 'race' || n < 1 || n > e.gears.length) return;
  if (d < 0 && (a.v / a.spec.wheelR) * 9.549 * e.fd * e.gears[n - 1] > e.red * 1.02) {
    toast('Too fast for gear ' + n);
    return;
  }
  if (!set.manual) a.hold = 4;
  shiftTo(a, n);
}
function shiftTo(a, n) {
  if (a.shift > 0 || n < 1 || n > a.spec.eng.gears.length || n === a.gear) return;
  a.gear = n;
  a.shift = a.spec.shiftT || 0.15;
  if (a.me) snd.shift();
}

/* ================= traffic ================= */
let TT = null;
const PAL = ['#d9dbdd', '#a4a8ad', '#1a1c1f', '#f1f1ee', '#2a3f63', '#6b1a1e', '#50565c', '#c5bca8', '#25493c'];
function trafficTypes() {
  if (TT) return;
  TT = [];
  const P = new THREE.MeshPhysicalMaterial({ metalness: 0.3, roughness: 0.38, clearcoat: 0.9, clearcoatRoughness: 0.06 }),
    Dk = new THREE.MeshStandardMaterial({ color: 0x0b0d10, roughness: 0.16, metalness: 0.2 }),
    Tl = new THREE.MeshStandardMaterial({ color: 0x6a0608, emissive: 0xff1408, emissiveIntensity: 1.6, roughness: 0.2 }),
    Hd = new THREE.MeshStandardMaterial({ color: 0xcfd6dc, emissive: 0xfff0d8, emissiveIntensity: 3, roughness: 0.1 });
  trafficTypes.m = { Tl, Hd };
  const tr = [buildTruckGeo(false), buildTruckGeo(true)],
    sets = [...TRAFFIC.map((c) => buildTrafficGeo(c)), ...tr, ...TRAFFIC.map((c) => buildTrafficGeo(c, 0.1)), ...tr];
  for (const d of sets) {
    const im = {},
      far = TT.length >= 5;
    for (const [k, m] of [
      ['paint', P],
      ['dark', Dk],
      ['tail', Tl],
      ['head', Hd],
    ]) {
      const x = (im[k] = new THREE.InstancedMesh(d.geo[k], m, 44));
      x.frustumCulled = false;
      x.castShadow = !far && k === 'paint';
      x.receiveShadow = k === 'paint';
      x.count = 0;
      scene.add(x);
    }
    im.paint.setColorAt(0, new THREE.Color());
    TT.push({ ...d, im, mass: TT.length > 2 ? 9000 : 1400 });
  }
}
let traffic = [];
// traffic volume from the menu
const VOL = { none: 0, light: 0.45, normal: 1, heavy: 1.5 },
  volume = () => VOL[set.traffic] ?? 1;
function spawn(t, s, dirn = 1) {
  const r = Math.random(),
    ty = r < 0.4 ? 0 : r < 0.6 ? 1 : r < 0.78 ? 2 : r < 0.93 ? 3 : 4;
  Object.assign(t, {
    s,
    ty,
    dir: dirn,
    hw: TT[ty].half[0],
    hl: TT[ty].half[1],
    mass: TT[ty].mass,
    col: new THREE.Color(
      ty === 4
        ? Math.random() < 0.5
          ? '#d8d2c0'
          : '#b8242a'
        : ty === 3
          ? Math.random() < 0.6
            ? '#dcdedf'
            : '#33518a'
          : PAL[(Math.random() * PAL.length) | 0],
    ),
    latV: 0,
    yaw: 0,
    cool: 0,
    wob: 0,
    blink: 0,
    merge: 0,
    // one car in four is in a hurry, trucks never are
    fast: ty < 3 && Math.random() < 0.26 ? 8 + Math.random() * 8 : 0,
    far: 0,
    foe: -9,
    rq2: 0,
    // how this driver changes lanes: as sharply as you do, normally, or drifting over; trucks always drift
    pace: ty > 2 ? 1.1 : [41, 3, 1.1][(Math.random() * 3) | 0],
    nm: 0,
    side: false,
    rq: null,
    bc: 0,
    hkT: 0,
    hkN: 0,
    quick: 0,
  });
  t.gh = t.pull = t.warn = t.want = 0;
  if (theme.wrong) {
    if (dirn < 0) {
      // against the flow: every car joins behind the last one, and two lanes or more always stay open
      const own = traffic.filter((o) => o !== t && o.dir < 0),
        last = own.reduce((m, o) => Math.max(m, o.s), s),
        abreast = own.length && Math.random() < 0.2 && own.filter((o) => last - o.s < 12).length < 2;
      t.s = last + (abreast ? 2 + Math.random() * 6 : (42 + Math.random() * 50) / Math.max(0.45, volume()));
      const taken = new Set(own.filter((o) => Math.abs(o.s - t.s) < (abreast ? 30 : 24)).map((o) => o.lane)),
        free = [0, 1, 2, 3].filter((l) => !taken.has(l));
      t.lane = free[(Math.random() * free.length) | 0] ?? 0;
      t.lat = laneX(t.lane);
      t.v0 = t.v = 22 + t.fast * 0.45;
    } else {
      // the far carriageway runs the same way as you
      t.far = 1;
      t.lane = -9;
      t.oppLane = (Math.random() * theme.lanes) | 0;
      t.lat = world.opp + laneX(t.oppLane);
      t.v0 = t.v = 21 + t.oppLane * 1.6 + t.fast * 0.4;
    }
    return true;
  }
  if (theme.two) {
    // shared road: own lane on the left, oncoming on the right, with room between cars
    t.lane = dirn < 0 ? 1 : 0;
    t.lat = laneX(t.lane);
    t.v0 = t.v = (dirn < 0 ? 16 : 15.5) + Math.random() * 3 + t.fast * 0.5;
    t.sig = 1e9;
    for (
      let k = 0;
      k < 12 &&
      traffic.some((o) => o !== t && o.dir === dirn && Math.abs(o.s - t.s) < (dirn < 0 ? 110 : 150) / Math.max(1, volume()));
      k++
    )
      t.s += 60;
    return true;
  }
  if (dirn < 0) {
    t.oppLane = (Math.random() * theme.lanes) | 0;
    t.lat = world.opp + laneX(t.oppLane);
    t.v0 = t.v = 22 + Math.random() * 6;
    for (
      let k = 0;
      k < 30 && traffic.some((o) => o !== t && o.dir < 0 && o.oppLane === t.oppLane && Math.abs(o.s - t.s) < 22);
      k++
    )
      t.s += 18;
    return true;
  }
  for (let k = 0; k < 8; k++) {
    const l = (Math.random() * theme.lanes) | 0;
    const near = traffic.filter((o) => o !== t && o.dir > 0 && Math.abs(o.s - s) < 46),
      ls = new Set(near.map((o) => o.lane));
    if (ls.has(l) || (ls.size >= theme.lanes - 1 && !ls.has(l))) continue;
    t.lane = l;
    t.lat = laneX(l);
    t.v0 = t.v = (ty > 2 ? 20 : 22) + l * 2.2 + Math.random() * 2.5 + t.fast;
    t.sig = 3 + Math.random() * 14;
    return true;
  }
  t.lane = 0;
  t.lat = laneX(0);
  t.v0 = t.v = 21;
  t.s += 160;
  // heavy traffic: never drop a car on top of another
  for (let k = 0; k < 30 && traffic.some((o) => o !== t && o.dir > 0 && o.lane === 0 && Math.abs(o.s - t.s) < 18); k++) t.s += 20;
  return false;
}
// on roads with real corners everyone slows down for them
function bends(t, dt) {
  t.want ||= t.v0;
  const r = track.at(t.s, {}).k;
  t.v0 = Math.min(
    t.want,
    pace(t.s, clamp(t.lat, world.L, world.R), 6.5, 3, 60, t.dir) *
      (t.dir < 0 && !theme.two ? 1 / Math.max(0.5, 1 - r * t.lat) : 1),
  );
  if (t.v > t.v0 + 3) t.v -= 7 * dt;
}
function initTraffic(s0) {
  traffic = [];
  const den = volume();
  if (!den) return;
  if (theme.wrong) {
    for (let i = 0; i < Math.round(22 * den); i++) {
      const t = {};
      spawn(t, s0 + 330, -1);
      traffic.push(t);
    }
    for (let i = 0; i < Math.round(16 * den); i++) {
      const t = {};
      spawn(t, s0 - 150 + (i / Math.round(16 * den)) * 1400, 1);
      traffic.push(t);
    }
    return;
  }
  if (theme.two) {
    const [a, b] = theme.flow.map((n) => Math.max(1, Math.round(n * den)));
    for (let i = 0; i < a + b; i++) {
      const t = {},
        k = i < a ? i / a : (i - a) / b;
      spawn(t, s0 + (i < a ? 210 : 420) + k * 1050 + Math.random() * 60, i < a ? 1 : -1);
      traffic.push(t);
    }
    return;
  }
  const n = Math.round(30 * theme.traffic * den);
  for (let i = 0; i < n; i++) {
    const t = {};
    spawn(t, s0 + 170 + (i / n) * 1150 + Math.random() * 20);
    traffic.push(t);
  }
  if (theme.one) return;
  const far = Math.round(20 * den);
  for (let i = 0; i < far; i++) {
    const t = {};
    spawn(t, s0 - 100 + (i * 1400) / far + Math.random() * 30, -1);
    traffic.push(t);
  }
}
const dm = new THREE.Object3D(),
  dc = new THREE.Color();
// a driver coming toward you: slows, flashes its horn and hugs the edge if you are in its lane
function oncoming(t, dt) {
  const p = G.me,
    d = t.s - p.s,
    bad = d > 0 && d < 130 && p.lat > -0.6;
  let v = t.v0;
  if (t.gh > 0) {
    t.gh -= dt;
    v = 0;
  } else if (bad) {
    v = t.v0 * (d < 70 ? 0.35 : 0.7);
    if (!t.warn && d < 110 && G.state === 'race') {
      t.warn = 1;
      snd.horn(0.5, 1);
    }
  }
  for (const o of traffic) if (o !== t && o.dir < 0 && o.s < t.s && t.s - o.s < o.hl + t.hl + 9) v = Math.min(v, o.v * 0.9);
  t.v = damp(t.v, v, t.v > v ? 2.6 : 0.8, dt);
  t.lat = damp(t.lat, laneX(1) + (bad || t.gh > 0 ? 0.55 : 0), 3, dt);
}
// wrong-way map: a driver who finds you in its lane brakes, honks, and may signal and move over
const sideFree = (t, l) =>
  l >= 0 && l < theme.lanes && !traffic.some((o) => o !== t && o.dir < 0 && o.lane === l && Math.abs(o.s - t.s) < 24);
function dodge(t) {
  const c = [t.lane - 1, t.lane + 1].filter((l) => sideFree(t, l) && Math.abs(laneX(l) - G.me.lat) > 1.9);
  if (!c.length) return false;
  const l = c[(Math.random() * c.length) | 0];
  t.merge = Math.sign(l - t.lane);
  t.lane = l;
  return true;
}
function against(t, dt) {
  const p = G.me,
    d = t.s - p.s,
    bad = d > 0 && d < 170 && Math.abs(p.lat - t.lat) < 1.8;
  let v = t.v0;
  if (t.gh > 0) {
    t.gh -= dt;
    v = 5;
  } else if (bad) {
    v = t.v0 * 0.7;
    if (!t.warn && G.state === 'race') {
      t.warn = 1;
      if (Math.random() < 0.4) snd.horn(0.5, 1);
      // only from far enough away that you can read it
      if (d > 95 && Math.random() < 0.3) dodge(t);
    }
  }
  if (d > 0 && d < 60 && Math.abs(p.lat - t.lat) < 1.5) t.foe = time;
  for (const o of traffic)
    if (o !== t && o.dir < 0 && o.lane === t.lane && o.s < t.s && t.s - o.s < o.hl + t.hl + 12) v = Math.min(v, o.v * 0.9);
  // never close all four lanes: the last car to arrive drops back until there is a way through
  const beside = new Set();
  for (const o of traffic) if (o !== t && o.dir < 0 && o.lane !== t.lane && o.s <= t.s && t.s - o.s < 36) beside.add(o.lane);
  if (beside.size >= theme.lanes - 1) v = Math.min(v, t.v0 * 0.6);
  t.v = damp(t.v, v, t.v > v ? 2.2 : 0.9, dt);
  const e = laneX(t.lane) - t.lat;
  if (t.merge && Math.abs(e) < 0.15) t.merge = 0;
  t.latV += (e * 6 - t.latV * 4.6) * dt;
  t.lat += t.latV * dt;
  t.yaw = -Math.atan2(t.latV, Math.max(10, t.v));
}
function stepTraffic(dt, ref) {
  for (const t of traffic) {
    if (theme.course) bends(t, dt);
    if (t.dir < 0) {
      if (theme.two) oncoming(t, dt);
      else if (theme.wrong) against(t, dt);
      else {
        // keep a gap to the car ahead on the far carriageway
        let v = t.v0 || t.v;
        for (const o of traffic)
          if (o !== t && o.dir < 0 && o.oppLane === t.oppLane && o.s < t.s && t.s - o.s < o.hl + t.hl + 12)
            v = Math.min(v, o.v * 0.96);
        t.v = damp(t.v, v, 2, dt);
      }
      t.s -= t.v * dt;
      if (t.s < ref - 180) spawn(t, ref + 1250 + Math.random() * 120, -1);
      continue;
    }
    if (t.far) {
      let v = t.v0;
      for (const o of traffic)
        if (o !== t && o.far && o.oppLane === t.oppLane && o.s > t.s && o.s - t.s < o.hl + t.hl + 12) v = Math.min(v, o.v * 0.96);
      t.v = damp(t.v, v, 2, dt);
      t.s += t.v * dt;
      if (t.s < ref - 260) t.s += 1500;
      else if (t.s > ref + 1500) t.s -= 1500;
      continue;
    }
    if (t.s < ref - 220 || t.s > ref + 1700) {
      spawn(t, ref + 1050 + Math.random() * 320);
      continue;
    }
    let gap = 1e9,
      lead = null;
    for (const o of G.all)
      if (
        o !== t &&
        o.dir !== -1 &&
        o.s > t.s &&
        // a car still crossing over blocks the lane it is leaving
        (o.lane === t.lane || (o.merge && Math.abs(o.lat - laneX(t.lane)) < o.hw + t.hw))
      ) {
        const d = o.s - t.s - o.hl - t.hl;
        if (d < gap) {
          gap = d;
          lead = o;
        }
      }
    let v = t.v0;
    if (t.pull > 0) {
      t.pull -= dt;
      v *= 0.55;
    }
    if (lead && gap < 30) v = Math.min(v, Math.max(0, lead.v - (12 - gap) * 0.4));
    if (t.bc > 0) {
      t.bc -= dt;
      t.v = Math.max(t.v0 * 0.42, t.v - 9.5 * dt);
    } else t.v = damp(t.v, v, t.v > v ? 2.2 : 0.7, dt);
    t.s += t.v * dt;
    t.sig -= dt;
    // a faster driver stuck behind someone goes looking for a way round
    if (t.fast && lead && gap < 34 && lead.v < t.v0 - 2) t.sig = Math.min(t.sig, 0.4);
    if (t.sig < 0 && !t.blink) {
      const l = t.lane + (Math.random() < 0.5 ? -1 : 1);
      if (
        l >= 0 &&
        l < theme.lanes &&
        !parted(t, l) &&
        !G.all.some((o) => o !== t && o.dir !== -1 && o.lane === l && Math.abs(o.s - t.s) < 28) &&
        !(G.me.s < t.s && t.s - G.me.s < 70)
      ) {
        t.blink = t.fast ? 1.2 : 2;
        t.next = l;
      } else t.sig = t.fast ? 1 : 4;
    }
    if (t.blink > 0) {
      t.blink -= dt;
      if (t.blink <= 0) {
        t.blink = 0;
        if (
          !parted(t, t.next) &&
          !G.all.some(
            (o) =>
              o !== t &&
              o.dir !== -1 &&
              o.lane === t.next &&
              Math.abs(o.s - t.s) < 17 + Math.max(0, o.s > t.s ? t.v - o.v : o.v - t.v) * 1.1,
          )
        ) {
          // the signal stays on until the car has settled in its new lane
          t.merge = Math.sign(t.next - t.lane);
          t.lane = t.next;
        }
        t.sig = 8 + Math.random() * 16;
      }
    }
    if (t.merge && Math.abs(laneX(t.lane) - t.lat) < 0.15 && Math.abs(t.latV) < 0.25) t.merge = 0;
    const e = laneX(t.lane) - (t.pull > 0 ? 0.6 : 0) - t.lat;
    const qk = t.quick > 0;
    if (qk) t.quick -= dt;
    const pk = qk ? Math.max(7, t.pace) : t.pace;
    t.latV += (e * pk - t.latV * 1.9 * Math.sqrt(pk)) * dt;
    t.latV = clamp(t.latV, -t.v * 0.4, t.v * 0.4);
    t.lat += t.latV * dt;
    t.wob = damp(t.wob, 0, 1.6, dt);
    t.yaw = Math.atan2(t.latV, Math.max(10, t.v)) + Math.sin(time * 9) * t.wob;
  }
}
function drawTraffic() {
  const n = TT.map(() => 0);
  let b = 0,
    p = 0;
  const night = theme.night,
    col = (a, c) => {
      pool.setColorAt(a, dc.setRGB(...c));
    };
  const blob = (s, lat, yaw, w, l) => {
    if (b >= NI) return;
    place(dm, s, lat, yaw, 0.004);
    dm.scale.set(w, 1, l);
    dm.updateMatrix();
    blobs.setMatrixAt(b++, dm.matrix);
  };
  const glow = (s, lat, w, l, c) => {
    if (!night || p >= NI * 2) return;
    place(dm, s, lat, 0, 0.006);
    dm.scale.set(w, 1, l);
    dm.updateMatrix();
    pool.setMatrixAt(p, dm.matrix);
    col(p++, c);
  };
  for (const t of traffic) {
    if (t.s < 0 || t.s - G.me.s > 950) continue;
    const ti = t.ty + (t.s - G.me.s > 110 || t.s - G.me.s < -60 ? 5 : 0),
      T = TT[ti],
      i = n[ti];
    if (i >= 44) continue;
    n[ti]++;
    place(dm, t.s, t.lat, t.dir < 0 ? Math.PI + t.yaw : t.yaw);
    if (t.dir < 0) dm.rotation.x *= -1;
    dm.scale.set(1, 1, 1);
    dm.updateMatrix();
    for (const k in T.im) T.im[k].setMatrixAt(i, dm.matrix);
    T.im.paint.setColorAt(i, t.col);
    blob(t.s, t.lat, 0, t.hw * 3, t.hl * 2.75);
    glow(t.s + t.dir * (t.hl + 8), t.lat, 4.6, 17, [0.34, 0.29, 0.2]);
    glow(t.s - t.dir * (t.hl + 1.6), t.lat, 3, 5, [0.2, 0.012, 0.006]);
  }
  for (const a of G.cars) {
    blob(a.s, a.lat + a.wide, a.yaw + a.slide, a.hw * 3.05, a.hl * 2.8);
    if (!a.me) glow(a.s + a.hl + 8, a.lat, 4.6, 18, [0.4, 0.36, 0.28]);
    const q = a.brake > 0.05 ? 0.3 : 0.06;
    glow(a.s - a.hl - 1.3, a.lat, 3, 4.6, [q, q * 0.05, q * 0.02]);
  }
  TT.forEach((T, i) => {
    for (const k in T.im) {
      T.im[k].count = n[i];
      T.im[k].instanceMatrix.needsUpdate = true;
    }
    T.im.paint.instanceColor.needsUpdate = true;
  });
  blobs.count = b;
  blobs.instanceMatrix.needsUpdate = true;
  pool.count = p;
  pool.instanceMatrix.needsUpdate = true;
  if (pool.instanceColor) pool.instanceColor.needsUpdate = true;
}

/* ================= game state ================= */
const G = {
  state: 'load',
  cars: [],
  all: [],
  me: null,
  t: 0,
  count: 0,
  nos: 0.4,
  score: 0,
  combo: 0,
  comboT: 0,
  shake: 0,
  slow: 1,
  back: false,
};
const key = {};
let pad; // the buttons on a phone's screen
function clearCars() {
  for (const a of cache.values()) scene.remove(a.o);
  G.cars = [];
}
/* A page left open keeps running the game it was loaded with, while the files beside it move on. Compare builds whenever
   the player comes back to it or returns to the menu, and offer the new one. Only the web version carries one. */
const BUILD = document.querySelector('meta[name=build]')?.content;
async function checkBuild() {
  if (!/^[0-9a-f]{12}$/.test(BUILD) || !location.protocol.startsWith('http')) return;
  try {
    const r = await fetch('version.json?' + Date.now(), { cache: 'no-store' }),
      b = r.ok && (await r.json()).build;
    if (b && b !== BUILD) $('stale').hidden = G.state !== 'menu';
  } catch {}
}
addEventListener('focus', checkBuild);
document.addEventListener('visibilitychange', () => document.hidden || checkBuild());
$('renew').onclick = () => location.reload();
function toMenu() {
  checkBuild();
  D.leave();
  G.state = 'menu';
  menuCar();
  cupLeft();
  cupTrack();
  garage(null);
  clearCars();
  loadTrack(set.track);
  trafficTypes();
  traffic = [];
  world.update(CarSpawnPoint.s, 99);
  park(set.car);
  G.orbit = G.orbit ?? -0.62;
  setUI('menu');
  renderMenu();
  post.has = false;
  // the race is over: only this car and its neighbours stay in memory
  prune([set.car, ...loader.cache.keys()]);
  loader.adopt(set.car, cache.get(set.car));
}
/* ---- money on the road: regular races pay every place, betting races the first three, cruise pays for cutting traffic ---- */
const money = (n) => '$' + Math.round(n).toLocaleString('en-US'),
  myPi = () => ratingOf(specOf(set.car)),
  // cruise is open to every car, so what it pays goes by the car the player owns
  homePi = () => {
    const c = D.own().car;
    return ratingOf(specOf(c.model), c);
  };
/** The stake for the next race: 0 for a regular one, or when the player cannot cover any. */
const stakeNow = () => (set.mode === 'race' && set.rtype === 'bet' && betsFor(myPi(), D.own().cash)[set.rbet]?.[1]) || 0;
const prizesFor = (stake, racers) => (stake ? potPrizes(stake, racers) : regularPrizes(myPi(), THEMES[set.track].km));
function cruisePay(n) {
  if (set.mode !== 'cruise') return 0;
  D.own().earn(n);
  D.save();
  G.earned += n;
  $('mode').textContent = `Cruise, ${money(G.earned)} earned`;
  return n;
}
/* ---- championships: the rules are in cup.js ---- */
const cupOn = () => set.mode === 'race' && set.rtype === 'cup';
/** The cup being raced, or null. One whose car has been sold or lost is over. */
function cupNow() {
  const g = D.own();
  if (g.cup && !g.cars.some((c) => c.uid === g.cup.uid)) g.cup = null;
  return g.cup;
}
/** A race in the cup that was walked out of counts, and earns nothing. */
function cupLeft() {
  const cup = cupNow();
  if (!cup?.racing) return;
  const byDriver = cup.rivals.map((_, n) => n).sort((a, b) => cup.rivals[b].car.skill - cup.rivals[a].car.skill),
    out = cupScore(byDriver);
  G.cupSays = out.over
    ? `${cupOf(cup.id).name} over. You came ${ord(out.place)}${out.prize ? ' and won ' + money(out.prize) : ''}.`
    : 'You left the race: no points.';
}
function cupScore(order) {
  const g = D.own(),
    cup = g.cup,
    out = scoreCup(cup, order);
  if (out.over) {
    g.cups[cup.id] = Math.min(out.place, g.cups[cup.id] || 9);
    g.cup = null;
    Object.assign(out, g.earn(out.prize));
  }
  D.save();
  return out;
}
/** In a cup the road is given. True when that is another one than was chosen. */
function cupTrack() {
  const cup = cupOn() && cupNow(),
    t = cup ? cupOf(cup.id).tracks[cup.race] : set.track;
  if (t === set.track) return false;
  set.track = t;
  save();
  return true;
}
/** Five rivals as quick as the player's car in a race, none in a cruise. They are known beforehand, and change after every
    race or when the car does; a cup keeps its own.                                                                      */
function rivals() {
  if (set.mode !== 'race') return [];
  const cup = cupOn() && cupNow();
  if (cup) return cup.rivals.map((q) => q.car);
  const k = [chosen(), myPi()].join();
  if (G.field?.k !== k) G.field = { k, list: makeGrid(myPi(), CARS, set.car) };
  return G.field.list;
}
const go = () => {
  loader.cancel();
  if (set.mode === 'drag') return D.openLobby();
  G.cupSays = '';
  if (cupOn()) {
    cupLeft();
    const g = D.own();
    if (cupNow() && g.cup.uid !== chosen()) return pick(g.cup.uid);
    if (!g.cup) {
      if (!unlocked(set.rcup, g.cups)) return;
      g.cup = newCup(set.rcup, g.car, myPi(), CARS);
      D.save();
    }
    cupTrack();
  }
  const list = rivals();
  busy(() => start(list), [set.car, ...list.map((q) => q.model)]);
};
function start(pick = rivals()) {
  $('stale').hidden = true;
  garage(null);
  snd.start();
  clearCars();
  clearTyres();
  loadTrack(set.track);
  const n = theme.lanes,
    race = set.mode === 'race',
    // a rival whose bodywork could not be read is left off the grid
    list = race ? pick.filter((q) => CARS.some((c) => c.id === q.model)) : [];
  prune([set.car, ...list.map((q) => q.model + '*')]);
  drove(set.car);
  G.me = new Actor(set.car, 40, theme.two ? 0 : 1);
  G.me.me = true;
  G.cars = [G.me];
  glowUnder();
  if (race) {
    const slots = [];
    for (let r = 0; r < 3; r++) for (let l = 0; l < n; l++) slots.push([40 + r * 11, l]);
    const free = slots.filter(([s, l]) => !(s === 40 && l === G.me.lane));
    list.forEach((car, i) => {
      const [s, l] = free[i + (n > 3 ? 0 : 0)];
      const a = new Actor(car.model, s, l, true);
      a.spec = roadSpec(car, a.spec);
      a.mass = a.spec.mass;
      a.style = corner(a.spec);
      a.skill = car.skill + (PACE[set.track] || 0);
      a.base = car.skill;
      a.who = car.name;
      a.n = i;
      a.think = Math.random() * 0.3;
      a.react = 0.15 + Math.random() * 0.45;
      G.cars.push(a);
    });
  }
  for (const a of G.cars) a.prog = 0;
  G.cup = race && cupOn() ? cupNow() : null;
  if (G.cup) {
    G.cup.racing = true;
    D.save();
  } else G.field = null; // others next time
  // the stake is on the table from here: leaving or restarting does not bring it back
  G.stake = race ? stakeNow() : 0;
  G.prizes = race ? prizesFor(G.stake, G.cars.length) : [];
  G.earned = 0;
  G.homePi = homePi();
  if (G.stake) {
    D.own().enter(G.stake);
    D.save();
  }
  initTraffic(G.me.s + (race ? 110 : 40));
  G.all = [...G.cars, ...traffic];
  Object.assign(G, {
    state: 'count',
    t: 0,
    count: race ? 3.99 : 1.5,
    nos: G.me.spec.nosStart || 0.4,
    score: 0,
    combo: 0,
    comboT: 0,
    near: 0,
    hits: 0,
    opN: 0,
    opSum: 0,
    opT: 0,
    opAll: 0,
    top: 0,
    shake: 0,
    done: [],
    fin: 0,
    back: false,
  });
  world.update(G.me.s, 99);
  snd.engine(G.me.spec, builtIn(G.me.spec.id));
  camS.init = false;
  post.has = false;
  setUI('hud');
  $('mode').textContent = race ? '' : 'Cruise, cut traffic for cash';
  lastBeep = 9;
}
let lastBeep = 9;
/* every car that goes by the other way tops up the nitro; the closer it passes, the more it gives */
function oncomingPass(o, al) {
  const p = G.me;
  if (p.v < 14 || p.fin) return;
  const k =
    (theme.two || theme.wrong ? lerp(0.05, 0.022, smooth(2.8, 10, al)) : lerp(0.026, 0.01, smooth(8, 19, al))) *
    clamp(p.v / 50, 0.35, 1.25);
  oncomingTally(Math.min(1 - G.nos, k), k);
  if (set.mode === 'cruise') cruisePay(passPay(G.homePi));
  G.score += Math.round(k * 400);
  snd.burst(520, 0.8, al < 10 ? 0.12 : 0.05, 0.28, 'bandpass', 200);
}
function oncomingTally(add) {
  G.nos = Math.min(1, G.nos + add);
  G.opN = (G.opT > 0 ? G.opN : 0) + 1;
  G.opSum = (G.opT > 0 ? G.opSum : 0) + add;
  G.opT = 1.8;
  G.opAll++;
}
function near(o, dl) {
  const k = 1 + Math.min(9, G.combo),
    paid = set.mode === 'cruise' ? cruisePay(missPay(G.homePi, G.combo, G.me.v)) : 0;
  G.combo++;
  G.comboT = 3.2;
  G.near++;
  const p = Math.round(50 * k * (G.me.v / 40) * (Math.abs(dl) < 2.6 ? 1.4 : 1));
  G.score += p;
  // missing a car that is coming at you is worth half as much again
  if (o.dir === -1) oncomingTally(Math.min(1 - G.nos, 0.135));
  else G.nos = Math.min(1, G.nos + 0.09);
  snd.pass();
  toast((o.dir === -1 ? 'Oncoming near miss +' : 'Near miss +') + (paid ? money(paid) : p), G.combo > 1 ? '×' + G.combo : '');
}
function hit(k, o, side) {
  G.shake = Math.min(1.4, G.shake + k * 0.9);
  G.hits++;
  G.combo = 0;
  snd.crash(clamp(k));
  const me = G.me,
    p = spot(me.s + (side ? 0 : me.hl * Math.sign(o.s - me.s)), me.lat + (side || 0) * me.hw, 0.5),
    a = track.at(me.s, {}),
    v = new V3(Math.sin(a.h), 0, -Math.cos(a.h)).multiplyScalar(me.v);
  spark(p, v, (14 + k * 40) | 0);
}
// contact with an oncoming car
function headOn(o, p) {
  const ds = o.s - p.s,
    al = Math.abs(o.lat - p.lat),
    as = Math.abs(ds);
  if (p.cool > 0) return;
  if (as < p.hl + o.hl && al < p.hw + o.hw - 0.1) {
    const graze = al > (p.hw + o.hw) * 0.72;
    o.gh = 2.2;
    o.nm = 2;
    o.v *= graze ? 0.6 : 0.1;
    p.v *= graze ? 0.8 : 0.22;
    if (theme.wrong) {
      // knocked aside into the neighbouring lane
      const s = (o.lat > p.lat ? -1 : 1) * (p.lane === (o.lat > p.lat ? 0 : theme.lanes - 1) ? -1 : 1);
      p.lane = clamp(laneOf(o.lat) + s, 0, theme.lanes - 1);
      p.latV = 6 * Math.sign(laneX(p.lane) - p.lat || 1);
      o.gh = 0.9;
    } else {
      p.lane = 0;
      p.latV = -5;
    }
    p.cool = graze ? 0.4 : 0.9;
    G.nos = Math.max(0, G.nos - (graze ? 0.1 : 0.35));
    hit(graze ? 0.5 : 1, o, graze ? 1 : 0);
    toast(graze ? 'Clipped an oncoming car' : 'Head-on!');
  } else if (ds > 0) o.nm = 1;
  else if (o.nm === 1) {
    o.nm = 2;
    // squeezing back in just ahead of it counts
    if ((al < 2.75 || time - (theme.wrong ? o.foe : (p.over2 ?? -9)) < 1.4) && p.v > 14 && p.cool <= 0) near(o, o.lat - p.lat);
    else if (p.cool <= 0) oncomingPass(o, al);
  }
}
function collide(dt) {
  const p = G.me;
  p.cool -= dt;
  if (theme.two && p.lat > 0.3) p.over2 = time;
  for (const o of G.all) {
    if (o === p) continue;
    if (o.dir === -1) {
      if (theme.two || theme.wrong) headOn(o, p);
      else if (o.s > p.s) o.nm = 1;
      else if (o.nm === 1) {
        // the far carriageway: no contact possible, but it still counts
        o.nm = 2;
        if (p.s - o.s < 30) oncomingPass(o, Math.abs(o.lat - p.lat));
      }
      continue;
    }
    const ds = o.s - p.s,
      dl = o.lat - p.lat,
      W = p.hw + o.hw - 0.1,
      H = p.hl + o.hl,
      al = Math.abs(dl),
      as = Math.abs(ds);
    if (as < H && al < W) {
      if (o.side) {
        if (p.cool <= 0) {
          const s = Math.sign(dl) || 1,
            l = laneOf(p.lat - s * 1.1);
          if (!parted(p, l)) p.lane = l;
          p.latV = -s * 4.5;
          p.v *= 0.955;
          p.cool = 0.35;
          o.latV = (o.latV || 0) + s * (o.mass > 3000 ? 0.4 : 2.2);
          o.wob = 0.05;
          hit(0.35, o, s);
        }
      } else if (ds > 0) {
        if (p.v > o.v) {
          const dv = p.v - o.v,
            m = p.mass / (p.mass + o.mass);
          p.v -= dv * (1 - m) * 1.2;
          o.v += dv * m * 1.05;
          o.wob = Math.min(0.16, dv * 0.006);
          if (dv > 1.5) hit(clamp(dv / 28, 0.15, 1), o);
          G.nos = Math.max(0, G.nos - dv * 0.006);
        }
        p.s = Math.min(p.s, o.s - H);
      } else if (o.v > p.v) {
        const dv = o.v - p.v;
        o.v -= dv * 0.7;
        p.v += dv * 0.35;
        if (dv > 2) hit(clamp(dv / 30, 0.1, 0.6), o);
        o.s = Math.min(o.s, p.s - H);
      }
    } else o.side = as < H && al >= W ? true : as < H ? o.side : false;
    if (o.dir === 1) {
      if (ds > 0) o.nm = 1;
      else if (o.nm === 1 && as > 0.5) {
        o.nm = 2;
        if (al < theme.lw * 1.25 && p.v - o.v > 8 && p.cool <= 0 && !apart(p, o)) near(o, dl);
      }
    }
  }
}
function laneTime(a, l) {
  let t = 5;
  for (const o of G.all) {
    if (o === a || o.far || o.s < a.s - 2 || (o.lane !== l && Math.abs(o.lat - laneX(l)) > a.hw + o.hw)) continue;
    const g = o.s - a.s - o.hl - a.hl;
    if (o.dir === -1) t = Math.min(t, Math.max(0, g) / (a.v + o.v + 1));
    else if (a.v > o.v + 1 || g < 8) t = Math.min(t, g < 5 ? 1 : 0.8 + g / Math.max(3, a.v - o.v));
  }
  return t;
}
function openLane(a) {
  let best = a.lane,
    bt = laneTime(a, a.lane);
  if (bt > 2.6) return best;
  for (const d of [-1, 1]) {
    const l = a.lane + d;
    if (l < 0 || l >= theme.lanes) continue;
    if (
      G.all.some(
        (o) => o !== a && o.dir !== -1 && !o.far && Math.abs(o.lat - laneX(l)) < 2 && Math.abs(o.s - a.s) < o.hl + a.hl + 2,
      )
    )
      continue;
    let t = laneTime(a, l);
    // a blocked lane is still worth crossing when the one beyond it is clear
    if (l + d >= 0 && l + d < theme.lanes && t > 1.3) t = Math.max(t, Math.min(t + 0.6, laneTime(a, l + d)));
    if (t > 1 && t > bt + 0.35) {
      bt = t;
      best = l;
    }
  }
  return best;
}
function ai(a, dt) {
  const p = G.me;
  a.think -= dt;
  const look = 30 + a.v * 2.6,
    // on a two-lane road a good driver who has dropped out of sight behind the player gets past everyone else
    slips = theme.two && a.skill > 0.98 && p.s - a.s > 45;
  const gapIn = (l) => {
    let g = look,
      lead = null;
    for (const o of G.all)
      if (
        o !== a &&
        o.dir !== -1 &&
        !(slips && o !== p) &&
        (o.lane === l || Math.abs(o.lat - laneX(l)) < a.hw + o.hw) &&
        o.s > a.s - 1
      ) {
        const d = o.s - a.s - o.hl - a.hl + Math.max(0, o.v - a.v + 4) * 2.2;
        if (d < g) {
          g = d;
          lead = o;
        }
      }
    return [g, lead];
  };
  let panic = false;
  if (theme.two) {
    // only use the oncoming lane when it is clear for long enough to finish the pass
    const busy = (l, back, fwd) =>
        G.all.some((o) => o !== a && o.dir !== -1 && Math.abs(o.lat - laneX(l)) < 1.9 && o.s > a.s - back && o.s < a.s + fwd),
      clear = (t) => !traffic.some((o) => o.dir < 0 && o.s > a.s - 4 && o.s - a.s < (a.v + o.v + 2) * t);
    if (a.lane === 1) {
      if (!busy(0, a.hl * 2 + 2, a.hl * 2 + 3)) a.lane = 0;
      else if (!clear(1.9)) panic = true;
    } else if (a.think <= 0 && Math.abs(a.lat - laneX(0)) < 0.5) {
      a.think = 0.25 + Math.random() * 0.3;
      const [g, o] = gapIn(0);
      // the better the driver, the smaller the gap they dare to use
      const dare = clamp((a.skill - 0.8) / 0.4);
      if (
        o &&
        g < 26 + 14 * dare &&
        o.v < a.v + 3 + 6 * dare &&
        !busy(1, lerp(14, 6, dare), lerp(26, 14, dare)) &&
        clear(lerp(5, 2.6, dare))
      )
        a.lane = 1;
    }
    for (const o of traffic)
      if (o.dir < 0 && !(o.gh > 0) && Math.abs(o.s - a.s) < o.hl + a.hl && Math.abs(o.lat - a.lat) < o.hw + a.hw - 0.1) {
        o.gh = 2;
        o.v *= 0.2;
        a.v *= 0.4;
        a.lane = 0;
      }
  } else if (theme.wrong) {
    // seconds until something is in the way, lane by lane
    if (a.think <= 0 && Math.abs(a.lat - laneX(a.lane)) < 0.7) {
      a.think = 0.08 + Math.random() * 0.08;
      a.lane = openLane(a);
    }
    if (laneTime(a, a.lane) < 0.7) panic = true;
    for (const o of traffic)
      if (o.dir < 0 && !(o.gh > 0) && Math.abs(o.s - a.s) < o.hl + a.hl && Math.abs(o.lat - a.lat) < o.hw + a.hw - 0.1) {
        o.gh = 0.9;
        o.v *= 0.3;
        a.v *= 0.45;
        a.crash = (a.crash || 0) + 1;
      }
  } else if (a.think <= 0 && Math.abs(a.lat - laneX(a.lane)) < 0.6) {
    a.think = 0.16 + Math.random() * 0.14;
    const here = gapIn(a.lane)[0];
    let bl = a.lane,
      bg = here + 14;
    if (here < look * 0.95)
      for (const d of [-1, 1]) {
        const l = a.lane + d;
        if (l < 0 || l >= theme.lanes || parted(a, l)) continue;
        if (
          G.all.some(
            (o) =>
              o !== a &&
              o.dir !== -1 &&
              Math.abs(o.lat - laneX(l)) < 2 &&
              Math.abs(o.s - a.s) < o.hl + a.hl + 1.5 + Math.max(0, o.s < a.s ? (o.v - a.v) * 0.6 : 0),
          )
        )
          continue;
        const g = gapIn(l)[0];
        if (g > bg) {
          bg = g;
          bl = l;
        }
      }
    a.lane = bl;
  }
  let lead = null,
    g = 1e9;
  for (const o of G.all)
    if (o !== a && o.dir !== -1 && !(slips && o !== p) && Math.abs(o.lat - a.lat) < a.hw + o.hw - 0.15 && o.s > a.s) {
      const d = o.s - a.s - o.hl - a.hl;
      if (d < g) {
        g = d;
        lead = o;
      }
    }
  a.tow = lead && G.cars.includes(lead) ? wake(a, lead) : 0;
  let th = 1,
    br = 0;
  const gapP = p.s - a.s,
    // rivals behind the player hurry and rivals ahead ease off; a good driver catches up better and gives away less
    good = clamp((a.skill - 0.8) / 0.28),
    rb = gapP > 0 ? lerp(0.1, 0.5, good) * smooth(5, 150, gapP) : -lerp(0.4, 0.06, good) * smooth(25, 240, -gapP);
  a.rb = rb;
  const k = Math.abs(track.at(a.s + 40, {}).k),
    corner = theme.course
      ? pace(a.s, a.lat, a.spec.grip * (lerp(8.6, 11, good) + Math.max(0, rb) * 4), a.spec.grip * 7, 170, 1, a.spec.grip)
      : Math.sqrt((a.spec.grip * (11 + Math.max(0, rb) * 10)) / Math.max(k, 1e-5)),
    // between tight corners the player is slow too, and that says nothing about how fast a rival should go
    vmax = Math.min(lerp(60 + 12 * (a.skill - 0.9) * 10, Math.max(p.v, 52), 0.45) * (1 + rb), corner);
  if (a.v > vmax) {
    th = 0.1;
    if (theme.course && a.v > corner + 0.5) {
      th = 0;
      br = clamp((a.v - corner) * 0.3, 0.1, 1);
    }
  }
  if (lead) {
    const dv = a.v - lead.v,
      ttc = g / Math.max(0.1, dv);
    if ((dv > 0 && ttc < 1.15 + dv * 0.012) || g < 3) {
      th = 0;
      br = Math.max(br, clamp(dv * 0.09 + (g < 3 ? 0.4 : 0), 0, 1));
    }
  }
  if (panic) {
    // no room to slot in: drop back behind the car alongside
    th = 0;
    br = 0.9;
  }
  if (a.bc > 0) {
    a.bc -= dt;
    th = 0;
    br = 0.75;
  }
  if (a.fin) {
    th = 0.3;
    if (a.v > 35) {
      th = 0;
      br = 0.15;
    }
  }
  drive(a, G.state === 'count' || G.t < a.react ? 0 : th, br, false, dt, false);
  a.s += (a.v * dt * Math.cos(a.yaw)) / track.along(a.s, a.lat);
  if (lead && a.s + a.hl > lead.s - lead.hl) {
    a.s = lead.s - lead.hl - a.hl;
    a.v = Math.min(a.v, lead.v);
  }
  a.lateral(dt);
}
/* horn and light flash: the driver ahead moves over, brake checks you, or ignores you */
const sig = new THREE.InstancedMesh(
  new THREE.PlaneGeometry(1, 1),
  new THREE.MeshBasicMaterial({
    map: radial,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  }),
  140,
);
sig.frustumCulled = false;
sig.renderOrder = 4;
sig.count = 0;
sig.setColorAt(0, new THREE.Color());
scene.add(sig);
const flashG = new THREE.Mesh(
  flat,
  new THREE.MeshBasicMaterial({
    map: radial,
    color: 0xfff2dc,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -5,
    polygonOffsetUnits: -5,
  }),
);
flashG.visible = false;
flashG.renderOrder = 3;
scene.add(flashG);
function honk() {
  const p = G.me;
  if (G.state !== 'race' || p.fin || time - (G.hk ?? -9) < 0.65) return;
  G.hk = time;
  G.flash = 0.56;
  snd.horn();
  let o = null,
    g = 110;
  for (const a of G.all) {
    if (a === p || a.dir === -1 || Math.abs(a.lat - p.lat) > 1.5 || a.s < p.s) continue;
    const d = a.s - p.s - a.hl - p.hl;
    if (d < g) {
      g = d;
      o = a;
    }
  }
  if (theme.wrong) {
    // the car coming at you sees the flash: it moves over if it can, or it does not
    const t = traffic
      .filter((q) => q.dir < 0 && q.s > p.s + 25 && q.s < p.s + 230 && Math.abs(q.lat - p.lat) < 1.6)
      .sort((x, y) => x.s - y.s)[0];
    if (t && !t.rq2) {
      t.rq2 = 1;
      toast(Math.random() < 0.7 ? (dodge(t) ? 'Moving over' : 'No room to move over') : 'Ignored you');
    }
    return;
  }
  if (!o || o.fin || o.rq || o.bc > 0 || time < (o.hkT || 0)) return;
  o.hkT = time + 1.6;
  o.hkN = (o.hkN || 0) + 1;
  const n = Math.min(3, o.hkN - 1),
    big = o.mass > 3000,
    [m, b] = o.spec ? [0.36, 0.3] : big ? [0.42, 0.06] : [0.56, 0.17],
    x = Math.random();
  o.rq = { t: 0.25 + Math.random() * 0.4, k: x < m + n * 0.1 ? 'move' : x < m + b + n * 0.17 ? 'brake' : 'ignore' };
}
const roomy = (o, l) =>
  l >= 0 &&
  l < theme.lanes &&
  !parted(o, l) &&
  !G.all.some(
    (a) =>
      a !== o &&
      a.dir !== -1 &&
      Math.abs(a.lat - laneX(l)) < 2 &&
      Math.abs(a.s - o.s) < Math.max(o.spec ? 0 : 19, a.hl + o.hl + 5),
  );
function answer(o) {
  const k = o.rq.k;
  o.rq = null;
  if (k === 'ignore') {
    toast('Ignored you');
    return;
  }
  if (k === 'brake') {
    o.bc = 1.15;
    toast('Brake check!');
    snd.horn(0.6, 1);
    return;
  }
  if (theme.two) {
    // nobody swerves into oncoming traffic; slower cars tuck in to the left instead
    if (o.spec) toast('Ignored you');
    else {
      o.pull = 6;
      toast('Letting you by');
    }
    return;
  }
  const c = (Math.random() < 0.5 ? [-1, 1] : [1, -1]).map((d) => o.lane + d).filter((l) => roomy(o, l));
  if (!c.length) {
    toast('No room to move over');
    o.hkT = time;
    return;
  }
  toast('Moving over');
  if (o.spec) {
    o.lane = c[0];
    o.think = 2.2;
  } else {
    o.blink = 0.4;
    o.next = c[0];
    o.quick = 3;
  }
}
function drawSignals() {
  let n = 0;
  const put = (o, x, w, c) => {
    if (n >= 140) return;
    place(dm, o.s - o.hl - 0.12, o.lat + x, 0, o.mass > 3000 ? 0.85 : 0.82);
    dm.scale.set(w, w, 1);
    dm.updateMatrix();
    sig.setMatrixAt(n, dm.matrix);
    sig.setColorAt(n++, dc.setRGB(...c));
  };
  for (const o of G.all) {
    if (o === G.me || o.dir === -1 || Math.abs(o.s - G.me.s) > 160) continue;
    if (o.bc > 0) for (const x of [-1, 1]) put(o, x * (o.hw - 0.28), 1.15, [5, 0.25, 0.1]);
    else if ((o.blink > 0 || o.merge) && Math.sin(time * 20) > -0.2)
      put(o, (o.blink > 0 ? Math.sign(o.next - o.lane) : o.merge) * (o.hw - 0.2), 0.8, [4, 1.5, 0.1]);
  }
  // a car coming toward you signals from its front corner
  for (const o of traffic)
    if (o.dir === -1 && o.merge && o.s > G.me.s && o.s - G.me.s < 300 && n < 140 && Math.sin(time * 20) > -0.2) {
      place(dm, o.s - o.hl - 0.12, o.lat + o.merge * (o.hw - 0.15), 0, 0.8);
      dm.scale.setScalar(1.3);
      dm.updateMatrix();
      sig.setMatrixAt(n, dm.matrix);
      sig.setColorAt(n++, dc.setRGB(5, 1.8, 0.1));
    }
  // running lights are always on; add the lens glow on every car that faces the camera
  for (const o of G.all) {
    if (o === G.me) continue;
    const ds = o.s - G.me.s,
      opp = o.dir === -1;
    if (opp ? ds < -10 || ds > 420 : ds > -o.hl - 3 || ds < -130) continue;
    for (const x of [-1, 1]) {
      if (n >= 140) break;
      place(dm, o.s + (opp ? -1 : 1) * (o.hl + 0.1), o.lat + x * (o.hw - 0.26), 0, o.mass > 3000 ? 0.86 : 0.64);
      const w = opp ? 0.55 + ds * 0.0035 : 0.5;
      dm.scale.set(w * 1.5, w, 1);
      dm.updateMatrix();
      sig.setMatrixAt(n, dm.matrix);
      sig.setColorAt(n++, theme.night ? dc.setRGB(1.5, 1.45, 1.3) : dc.setRGB(1.1, 1.12, 1.15));
    }
  }
  sig.count = n;
  sig.instanceMatrix.needsUpdate = true;
  if (sig.instanceColor) sig.instanceColor.needsUpdate = true;
  const f = G.flash || 0,
    on = f > 0.36 || (f > 0 && f < 0.2),
    p = G.me;
  beam.intensity = (theme.night ? 620 : 0) + (on ? 2600 : 0);
  flashG.visible = on && G.state !== 'menu';
  if (flashG.visible) {
    place(flashG, p.s + p.hl + 11, p.lat, p.yaw, 0.035);
    flashG.scale.set(5.4, 1, 24);
    flashG.material.opacity = theme.night ? 0.6 : 0.34;
  }
}
function input() {
  return {
    th: key.KeyW || key.ArrowUp || (PHONE && set.gas === 'auto' && !key.KeyS) ? 1 : 0,
    br: key.KeyS || key.ArrowDown ? 1 : 0,
    nos: (key.Space || key.KeyN) && !G.me.keyUsed && G.nos > 0.01,
  };
}
function steer(d) {
  const p = G.me;
  if (G.state !== 'race' || p.fin || p.cool > 0) return;
  const l = clamp(p.lane + d, 0, theme.lanes - 1);
  if (l !== p.lane) {
    if (parted(p, l)) return;
    p.lane = l;
  }
}
/* Too fast into a corner: the car is pushed out a lane, and from the outside lane into the barrier */
function runWide(p, dt) {
  // a little too fast is forgiven for a moment, far too fast is not
  const x = excess(p.over, track.bend(p.s, p.lat));
  p.stun = Math.max(0, (p.stun || 0) - dt);
  p.push = Math.max(0, (p.push || 0) + pushOf(x) * dt);
  if (p.push < WENT || p.cool > 0) return;
  p.push = 0;
  const out = -Math.sign(track.bend(p.s, p.lat)),
    l = p.lane + out;
  if (l >= 0 && l < theme.lanes && !parted(p, l)) {
    p.lane = l;
    toast('Too fast: running wide');
    return;
  }
  const c = Math.sqrt((p.bite || 12) / Math.max(1e-5, Math.abs(track.bend(p.s, p.lat))));
  const b = barrier(p.v, c);
  p.v = b.v;
  p.stun = b.stun;
  p.latV = -out * 2.5;
  p.cool = 0.6;
  hit(b.knock, { s: p.s }, out);
  toast(b.bad > 0.5 ? 'Too fast: into the barrier' : 'A little too fast: scraped the barrier');
}
function step(dt) {
  time += dt;
  if (G.state === 'drag') return D.step(dt);
  const p = G.me;
  if (G.state === 'count') {
    const c = G.count;
    G.count -= dt;
    const n = Math.ceil(G.count);
    if (set.mode === 'race' && n < lastBeep && n > 0 && n < 4) {
      lastBeep = n;
      snd.tone(440, 0.18, 0.2, 'triangle');
      big(n);
    }
    const i = input();
    p.rpm = damp(p.rpm, i.th && !p.spec.eng.ev ? p.spec.eng.red * (0.62 + 0.05 * Math.sin(time * 22)) : p.spec.eng.idle, 7, dt);
    p.load = i.th;
    if (G.count <= 0 && c > 0) {
      G.state = 'race';
      G.t = 0;
      if (set.mode === 'race') {
        big('Go');
        snd.tone(880, 0.5, 0.22, 'triangle');
      }
    }
  }
  if (G.state === 'race') {
    G.t += dt;
    if (!p.fin) slingKey(p);
    const i = p.fin ? { th: 0, br: p.v > 30 ? 0.35 : 0, nos: false } : input();
    if (p.stun > 0) i.th = 0;
    p.nosOn = !!(i.nos && i.th && p.v > 4);
    if (p.nosOn) G.nos = Math.max(0, G.nos - dt * 0.2);
    p.load = i.th;
    slipstream(p, dt);
    drive(p, i.th, i.br, p.nosOn, dt, set.manual);
    if (p.fin && theme.wrong && Math.abs(p.lat - laneX(p.lane)) < 0.7) p.lane = openLane(p);
    p.s += (p.v * dt * Math.cos(p.yaw)) / track.along(p.s, p.lat);
    p.lateral(dt);
    if (theme.course && !p.fin) runWide(p, dt);
    G.top = Math.max(G.top, p.v);
    if (G.opT > 0) G.opT -= dt;
    if (G.comboT > 0) {
      G.comboT -= dt;
      if (G.comboT <= 0) G.combo = 0;
    }
    if (set.mode !== 'race') G.score += p.v * dt * 0.5;
  }
  for (const a of G.cars) if (a !== p) ai(a, dt);
  G.flash = Math.max(0, (G.flash || 0) - dt);
  for (const o of G.all) if (o.rq && (o.rq.t -= dt) <= 0) answer(o);
  stepTraffic(dt, p.s);
  if (G.state === 'race') collide(dt);
  if (set.mode === 'race' && G.state === 'race') {
    for (const a of G.cars)
      if (!a.fin && a.s + a.hl >= world.finish) {
        a.fin = G.t;
        G.done.push(a);
        if (a === p) {
          G.fin = G.t;
          G.finT = 2.6;
          big(ord(G.done.indexOf(p) + 1));
          snd.tone(660, 0.7, 0.2, 'triangle');
        }
      }
    if (p.fin) {
      G.finT -= dt;
      if (G.finT <= 0) results();
    }
  }
  if (set.mode !== 'race' && p.s > track.len - 3000) results();
  G.shake = damp(G.shake, 0, 3.6, dt);
}
const ord = (n) => n + (['th', 'st', 'nd', 'rd'][n] || 'th');
const rank = () => {
  const p = G.me;
  return p.fin ? G.done.indexOf(p) + 1 : 1 + G.cars.filter((a) => a !== p && (a.fin || a.s > p.s)).length;
};

/* ================= camera ================= */
const CAMS = ['Chase', 'Far chase', 'Cockpit', 'Hood'],
  camS = { init: false, lat: 0, fov: 58, h: 0, d: 6 };
const tw = new V3(),
  tv = new V3(),
  tq = new THREE.Quaternion(),
  te = new THREE.Euler();
function camera(dt) {
  const p = G.me,
    u = p.u;
  if (G.state === 'menu' && G.gar === 'cabin' && u.interior) {
    const e = u.eye;
    p.o.updateMatrixWorld(true);
    tv.copy(e);
    p.g.localToWorld(tv);
    cam.position.copy(tv);
    p.g.getWorldQuaternion(tq);
    cam.quaternion.copy(tq);
    cam.rotateY(G.ly || 0);
    cam.rotateX(G.lp ?? -0.12);
    cam.near = 0.05;
    cam.fov = 62;
    cam.updateProjectionMatrix();
    cam.setViewOffset(1080 * asp, 1080, -250, 0, 1080 * asp, 1080);
    inside(true);
    return;
  }
  if (G.state === 'menu') {
    if (G.aim) {
      G.orbit = damp(G.orbit, G.aim[0], 5, dt);
      G.oh = damp(G.oh ?? 1.15, G.aim[1], 5, dt);
    } else if (!G.gar) {
      if (drag.on) drift.touch();
      const f = drift.step(dt);
      G.orbit += f.turn;
      G.oh = damp(G.oh ?? 1.15, f.height, 0.6 * f.k, dt);
      G.far = damp(G.far ?? 5.9, f.distance, 0.6 * f.k, dt);
    }
    const wide = G.gar || D.open;
    G.md = damp(G.md || 5.9, G.gar === 'wheels' ? 6.2 : G.gar === 'plate' ? 5.4 : wide ? 7.2 : (G.far ?? 5.9), 5, dt);
    G.mx = damp(G.mx || 0, D.open ? 0 : wide ? (PHONE ? -520 : -400) : 50, 7, dt);
    const c = p.o.position,
      d = G.md,
      a = -track.at(p.s, {}).h + G.orbit,
      h = G.oh ?? 1.15;
    cam.position.set(c.x + Math.sin(a) * d, c.y + h, c.z + Math.cos(a) * d);
    cam.near = 0.15;
    cam.fov = 40;
    cam.lookAt(c.x, c.y + 0.62, c.z);
    cam.updateProjectionMatrix();
    cam.setViewOffset(1080 * asp, 1080, G.mx, 55, 1080 * asp, 1080);
    inside(false);
    return;
  }
  cam.clearViewOffset();
  if (D.active && D.side) {
    // also behind the results, so the shot does not change once the car is across
    inside(false);
    D.camera(dt);
    return;
  }
  if (!drag.look) {
    G.fy = damp(G.fy || 0, 0, 3, dt);
    G.fp = damp(G.fp || 0, 0, 3, dt);
  }
  let c = set.cam;
  if (u.imported && c === 2) c = 2;
  const back = key.KeyR,
    sh = G.shake * 0.12,
    v = p.v;
  inside(c === 2);
  if (!camS.init) {
    camS.init = true;
    camS.lat = p.lat;
    camS.h = 0;
    camS.d = 6;
  }
  camS.fov = damp(
    camS.fov,
    (c === 2 ? 70 : c === 3 ? 64 : PHONE ? 50 : 54) +
      clamp(v / 90) * (PHONE && c < 2 ? 9 : 15) +
      (p.nosOn ? 7 : 0) +
      (p.sling > 0 ? 5 : 0) -
      (p.tow || 0) * 2,
    4,
    dt,
  );
  if (c < 2) {
    // a phone's picture is small: sit closer to the car, and widen the view less with speed
    const D = (PHONE ? [4.2, 6.2] : [5.6, 8.2])[c] + p.hl * 0.35,
      H = (PHONE ? [1.5, 2.1] : [1.72, 2.5])[c];
    camS.lat = damp(camS.lat, p.lat, 6.5, dt);
    camS.d = damp(camS.d, D + clamp(p.acc, -9, 12) * 0.045 + (p.nosOn ? 0.5 : 0), 4, dt);
    const dir = back ? -1 : 1;
    spot(p.s - camS.d * dir, camS.lat, H, cam.position);
    spot(p.s + 9 * dir, lerp(camS.lat, p.lat, 0.6), 0.95, tv);
    cam.up.set(0, 1, 0);
    cam.lookAt(tv);
    cam.rotateZ(-clamp(p.latV, -9, 9) * 0.0035);
    if (Math.abs(G.fy) + Math.abs(G.fp) > 0.002) {
      // swing the camera round the car, still looking at it
      tv.copy(p.o.position).y += 0.9;
      const o = tw.copy(cam.position).sub(tv);
      o.applyAxisAngle(cam.up, G.fy);
      const r = o.length(),
        el = clamp(Math.asin(o.y / r) + G.fp, 0.12, 1.3);
      o.y = 0;
      o.setLength(r * Math.cos(el)).y = r * Math.sin(el);
      cam.position.copy(tv).add(o);
      cam.lookAt(tv);
    }
    cam.near = 0.25;
  } else {
    p.o.updateMatrixWorld(true);
    const e = c === 2 ? u.eye : u.hoodCam;
    tv.copy(e);
    p.g.localToWorld(tv);
    cam.position.copy(tv);
    p.g.getWorldQuaternion(tq);
    cam.quaternion.copy(tq);
    cam.rotateY(
      back
        ? Math.PI * 0.92
        : -clamp(p.latV, -8, 8) * 0.011 -
            clamp(track.bend(p.s + (theme.course ? 14 : 30), p.lat) * 14, -0.42, 0.42) +
            p.slide * 0.72,
    );
    cam.rotateX(c === 2 ? -0.045 : -0.02);
    cam.rotateY(clamp(G.fy || 0, -2.2, 2.2));
    cam.rotateX(G.fp || 0);
    cam.near = c === 2 ? 0.05 : 0.12;
  }
  // buffeting in the wake
  const j = v * v * 0.0000011 * (1 + (p.tow || 0) * 1.2) * (c === 2 ? 0.45 : 1);
  cam.position.x += (Math.random() - 0.5) * (sh + j);
  cam.position.y += (Math.random() - 0.5) * (sh + j);
  cam.rotateZ((Math.random() - 0.5) * sh * 0.15);
  cam.fov = camS.fov;
  cam.updateProjectionMatrix();
}
function inside(on) {
  const u = G.me.u;
  // from outside, the cabin should read as a dark space behind the glass
  FILL.value = cabinFill * (on ? 1 : 0.3);
  // ambient light is dimmed by daylight, and sets the mood after dark
  AMB.value = cabinGlow * (on ? 1 : 0.5);
  if (!u.interior) return;
  for (const o of u.outer || []) o.visible = !on;
  if (u.liner) u.liner.visible = on;
  u.interior.visible = on || G.state === 'menu';
  u.driver.visible = !on;
  if (on !== inside.v) {
    inside.v = on;
  }
  u.steer.rotation.z = (-(G.me.steer || 0) * 3.4 - (G.me.latV || 0) * 0.09) * (u.spec.lhd ? -1 : 1);
}

/* ================= instruments ================= */
const tc = $('tach').getContext('2d'),
  mc = $('map').getContext('2d');
const scr = Object.fromEntries(
  [
    ['gauge', 1024, 390, 0.75],
    ['nav', 512, 288, 0.6],
    ['aux', 540, 180, 0.75],
  ].map(([k, w, h, q]) => {
    const c = document.createElement('canvas');
    c.width = w * q;
    c.height = h * q;
    const g = c.getContext('2d', { willReadFrequently: true, alpha: false });
    g.scale(c.width / w, c.height / h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = 'srgb';
    t.generateMipmaps = false;
    t.minFilter = THREE.LinearFilter;
    return [k, { c, g, t }];
  }),
);
const FN = '"Saira Condensed","Arial Narrow",Arial,sans-serif';
const faces = new Map();
function dial(g, x, y, r, val, max, red, o = {}) {
  const a0 = Math.PI * 0.78,
    a1 = Math.PI * 2.1,
    A = (v) => lerp(a0, a1, v / max),
    id = [r, max, red, o.step, o.ink, o.bg].join();
  let f = faces.get(id);
  if (!f) {
    f = canvas(r * 2 + 8, r * 2 + 8, (c) => face(c, r + 4, r + 4, r, max, red, A, o));
    faces.set(id, f);
  }
  g.drawImage(f, x - r - 4, y - r - 4);
  const a = A(clamp(val, 0, max)),
    c = Math.cos(a),
    s = Math.sin(a);
  g.fillStyle = '#ff2a1f';
  g.beginPath();
  g.moveTo(x + c * r * 0.9, y + s * r * 0.9);
  g.lineTo(x - s * r * 0.028 - c * r * 0.16, y + c * r * 0.028 - s * r * 0.16);
  g.lineTo(x + s * r * 0.028 - c * r * 0.16, y - c * r * 0.028 - s * r * 0.16);
  g.fill();
  g.fillStyle = '#0a0a0b';
  g.beginPath();
  g.arc(x, y, r * 0.12, 0, TAU);
  g.fill();
  g.strokeStyle = '#3a3b3e';
  g.lineWidth = 2;
  g.stroke();
}
const o2 = (c) => (c === '#efe9da' ? '#cfc6b0' : '#050607');
function face(g, x, y, r, max, red, A, { step = 1, minor = 5, fs = r * 0.17, ink = '#f4f5f6', bg }) {
  if (bg) {
    const q = g.createRadialGradient(x, y, 0, x, y, r * 1.02);
    q.addColorStop(0, bg);
    q.addColorStop(1, o2(bg));
    g.fillStyle = q;
    g.beginPath();
    g.arc(x, y, r * 1.02, 0, TAU);
    g.fill();
  }
  g.lineCap = 'butt';
  g.lineWidth = r * 0.1;
  g.strokeStyle = '#e2231a';
  g.beginPath();
  g.arc(x, y, r * 0.93, A(red), A(max));
  g.stroke();
  for (let i = 0; i <= (max * minor) / step; i++) {
    const v = (i * step) / minor,
      M = i % minor === 0,
      a = A(v),
      c = Math.cos(a),
      s = Math.sin(a);
    g.strokeStyle = v >= red ? (bg ? '#c01810' : '#ffb3ac') : ink;
    g.lineWidth = M ? r * 0.025 : r * 0.011;
    g.beginPath();
    g.moveTo(x + c * r * 0.98, y + s * r * 0.98);
    g.lineTo(x + c * r * (M ? 0.84 : 0.9), y + s * r * (M ? 0.84 : 0.9));
    g.stroke();
    if (M) {
      g.fillStyle = v >= red ? (bg ? '#c01810' : '#ff8f86') : ink;
      g.font = `italic 600 ${fs}px ${FN}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(+v.toFixed(1)), x + c * r * 0.69, y + s * r * 0.69);
    }
  }
}
const spd = (v) => Math.round(v * (set.mph ? 2.23694 : 3.6)),
  unit = () => (set.mph ? 'mph' : 'km/h');
/* Cluster: 0-10 tach with gear in the hub, LCD speed, boost and N2O side dials */
const CA = Math.PI * 0.84,
  CB = Math.PI * 2.16,
  glow = (g, c, b) => {
    g.shadowColor = c;
    g.shadowBlur = b;
  };
const SEG = {
  0: 'abcdef',
  1: 'bc',
  2: 'abged',
  3: 'abgcd',
  4: 'fgbc',
  5: 'afgcd',
  6: 'afgedc',
  7: 'abc',
  8: 'abcdefg',
  9: 'abcdfg',
};
function lcd(g, x, y, w, h, ch) {
  const t = w * 0.19,
    b = h / 2,
    S = {
      a: [
        [t * 0.6, 0],
        [w - t * 0.6, 0],
        [w - t * 1.5, t],
        [t * 1.5, t],
      ],
      d: [
        [t * 1.5, h - t],
        [w - t * 1.5, h - t],
        [w - t * 0.6, h],
        [t * 0.6, h],
      ],
      g: [
        [t * 1.3, b - t / 2],
        [w - t * 1.3, b - t / 2],
        [w - t * 0.7, b],
        [w - t * 1.3, b + t / 2],
        [t * 1.3, b + t / 2],
        [t * 0.7, b],
      ],
      f: [
        [0, t * 0.6],
        [t, t * 1.5],
        [t, b - t * 0.7],
        [0, b - t * 0.1],
      ],
      b: [
        [w, t * 0.6],
        [w - t, t * 1.5],
        [w - t, b - t * 0.7],
        [w, b - t * 0.1],
      ],
      e: [
        [0, b + t * 0.1],
        [t, b + t * 0.7],
        [t, h - t * 1.5],
        [0, h - t * 0.6],
      ],
      c: [
        [w, b + t * 0.1],
        [w - t, b + t * 0.7],
        [w - t, h - t * 1.5],
        [w, h - t * 0.6],
      ],
    };
  g.save();
  g.transform(1, 0, -0.09, 1, x + h * 0.09, y);
  for (const k in S) {
    g.fillStyle = (SEG[ch] || '').includes(k) ? '#15191c' : 'rgba(20,26,30,.09)';
    g.beginPath();
    S[k].forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q)));
    g.fill();
  }
  g.restore();
}
function clusterFace(red) {
  return canvas(680, 560, (g) => {
    const x = 448,
      y = 262,
      r = 206,
      red10 = red / 1000,
      A = (v) => lerp(CA, CB, v / 10);
    for (const [a, b, c, o] of [
      [x, y, r * 1.16, 0.6],
      [118, 180, 104, 0.5],
      [118, 392, 108, 0.5],
    ]) {
      const q = g.createRadialGradient(a, b, 0, a, b, c);
      q.addColorStop(0, `rgba(4,5,7,${o})`);
      q.addColorStop(0.78, `rgba(4,5,7,${o * 0.85})`);
      q.addColorStop(1, 'rgba(4,5,7,0)');
      g.fillStyle = q;
      g.beginPath();
      g.arc(a, b, c, 0, TAU);
      g.fill();
    }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineCap = 'butt';
    for (let i = 0; i <= 100; i += 2) {
      const v = i / 10,
        M = i % 10 === 0,
        H = i % 10 === 0 || i % 10 === 5,
        a = A(v),
        c = Math.cos(a),
        s = Math.sin(a),
        hot = v >= red10 - 0.05,
        k = hot ? '#ff3a2c' : '#f2f7ff';
      glow(g, hot ? '#ff2010' : '#9fc4ff', 9);
      g.strokeStyle = k;
      g.lineWidth = M ? 5 : 2.4;
      g.beginPath();
      g.moveTo(x + c * r, y + s * r);
      g.lineTo(x + c * r * (M ? 0.875 : 0.93), y + s * r * (M ? 0.875 : 0.93));
      g.stroke();
      if (M) {
        g.fillStyle = k;
        g.font = `600 38px ${FN}`;
        g.fillText(v, x + c * r * 0.72, y + s * r * 0.72);
      }
    }
    glow(g, '#9fc4ff', 5);
    g.fillStyle = '#cfd8e4';
    g.font = `600 17px ${FN}`;
    g.fillText('x1000 rpm', x, y - 82);
    const side = (a, b, q, n, lab, hot) => {
      for (let i = 0; i <= n * 4; i++) {
        const v = i / (n * 4),
          t = lerp(CA, CB, v),
          c = Math.cos(t),
          s = Math.sin(t),
          h = v >= hot,
          M = i % 4 === 0;
        glow(g, h ? '#ff2010' : '#9fc4ff', 7);
        g.strokeStyle = h ? '#ff3a2c' : '#f2f7ff';
        g.lineWidth = M ? 3.4 : 1.8;
        g.beginPath();
        g.moveTo(a + c * q, b + s * q);
        g.lineTo(a + c * q * (M ? 0.82 : 0.89), b + s * q * (M ? 0.82 : 0.89));
        g.stroke();
      }
      glow(g, '#9fc4ff', 6);
      g.fillStyle = '#f2f7ff';
      g.font = `700 24px ${FN}`;
      g.fillText(lab, a, b + q * 0.86);
    };
    side(118, 180, 80, 4, 'BOOST', 0.8);
    for (let i = 0; i < 40; i++) {
      const v = i / 40,
        t = lerp(CA, CB, v);
      g.strokeStyle = v < 0.22 ? '#ff3a2c' : '#f2f7ff';
      glow(g, v < 0.22 ? '#ff2010' : '#9fc4ff', 8);
      g.lineWidth = 4;
      g.beginPath();
      g.arc(118, 392, 82, t, lerp(CA, CB, (i + 1.15) / 40));
      g.stroke();
    }
    glow(g, '#9fc4ff', 6);
    g.fillStyle = '#f2f7ff';
    g.font = `700 26px ${FN}`;
    g.fillText('N\u2082O', 118, 466);
    glow(g, '#ff2010', 26);
    g.strokeStyle = 'rgba(255,50,30,.5)';
    g.lineWidth = 3;
    g.fillStyle = 'rgba(14,4,4,.9)';
    g.beginPath();
    g.arc(x, y, 46, 0, TAU);
    g.fill();
    g.stroke();
    glow(g, '#dfe9ee', 16);
    g.fillStyle = '#c3ccd0';
    g.beginPath();
    g.roundRect(x - 88, 408, 176, 82, 7);
    g.fill();
    g.shadowBlur = 0;
    const q = g.createLinearGradient(0, 408, 0, 490);
    q.addColorStop(0, 'rgba(255,255,255,.45)');
    q.addColorStop(0.5, 'rgba(255,255,255,0)');
    q.addColorStop(1, 'rgba(40,50,56,.35)');
    g.fillStyle = q;
    g.fill();
  });
}
const cfaces = new Map();
const halo = canvas(160, 160, (g) => {
  const q = g.createRadialGradient(80, 80, 8, 80, 80, 80);
  q.addColorStop(0, 'rgba(255,40,20,.55)');
  q.addColorStop(0.5, 'rgba(255,30,10,.2)');
  q.addColorStop(1, 'rgba(255,20,0,0)');
  g.fillStyle = q;
  g.fillRect(0, 0, 160, 160);
});
function cneedle(g, x, y, r0, r1, v, w) {
  const a = lerp(CA, CB, clamp(v)),
    c = Math.cos(a),
    s = Math.sin(a);
  for (const [k, col] of [
    [3.2, 'rgba(255,40,20,.16)'],
    [2, 'rgba(255,40,20,.28)'],
    [1, '#ff3424'],
  ]) {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(x + c * (r1 + k * 2), y + s * (r1 + k * 2));
    g.lineTo(x + c * r0 - s * w * k, y + s * r0 + c * w * k);
    g.lineTo(x + c * r0 + s * w * k, y + s * r0 - c * w * k);
    g.fill();
  }
}
function cluster(g, p, e) {
  let f = cfaces.get(e.red);
  if (!f) cfaces.set(e.red, (f = clusterFace(e.red)));
  g.clearRect(0, 0, 680, 560);
  g.drawImage(f, 0, 0);
  cneedle(g, 448, 262, 46, 202, p.rpm / 10000, 4.5);
  cneedle(g, 118, 180, -14, 72, e.turbo ? p.boost * 0.92 : 0, 3);
  cneedle(g, 118, 392, -14, 74, G.nos, 3.2);
  g.shadowBlur = 0;
  g.fillStyle = '#0c0d0f';
  for (const y of [180, 392]) {
    g.beginPath();
    g.arc(118, y, 9, 0, TAU);
    g.fill();
  }
  {
    const z = p.rpm > e.red * 0.93 ? 230 : 160;
    g.drawImage(halo, 448 - z / 2, 262 - z / 2, z, z);
  }
  g.fillStyle = '#ff3a2a';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 76px ${FN}`;
  g.fillText(p.v < 0.3 && G.state === 'count' ? 'N' : e.ev ? 'D' : p.gear, 448, 267);
  g.shadowBlur = 0;
  const t = String(spd(p.v)).padStart(3, ' ');
  for (let i = 0; i < 3; i++) lcd(g, 372 + i * 42, 421, 31, 56, t[i]);
  g.fillStyle = '#15191c';
  g.font = `700 18px ${FN}`;
  g.fillText(unit(), 514, 468);
}
/* ---- in-car displays ---- */
const INK = { raijin: '#f2f4f6' };
function bar(g, x, y, w, h, v, c, lab, ink = '#dfe6ec') {
  g.fillStyle = 'rgba(130,150,165,.25)';
  g.fillRect(x, y, w, h);
  g.fillStyle = c;
  g.fillRect(x, y, w * clamp(v), h);
  g.fillStyle = ink;
  g.font = `600 22px ${FN}`;
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.fillText(lab, x, y - 7);
}
const gearTxt = (p, e) => (e.ev ? 'D' : p.v < 0.3 && G.state === 'count' ? 'N' : p.gear);
let dn = 0;
/* pilot cockpit: each car has its own colour, and either framed bars or a big central rev counter */
const PILOT = { falke: ['#ff4a3c', 0], akuma: ['#ffae45', 0], kestrel: ['#ffd24d', 1], bison: ['#5aa6ff', 1] };
function pilotGauge(g, p, e, mx, bo, bl) {
  const [ac, round] = PILOT[p.id] || PILOT.falke,
    n = clamp(p.rpm / e.red),
    hot = n > 0.93,
    txt = (t, x, y, f, c = '#fff', a = 'center', w = 700) => {
      g.font = `${w} ${f}px ${FN}`;
      g.fillStyle = c;
      g.textAlign = a;
      g.fillText(t, x, y);
    };
  const q = g.createLinearGradient(0, 0, 0, 390);
  q.addColorStop(0, '#0b0d11');
  q.addColorStop(1, '#040507');
  g.fillStyle = q;
  g.fillRect(0, 0, 1024, 390);
  g.textBaseline = 'alphabetic';
  g.lineCap = 'butt';
  if (round) {
    // big rev counter in the middle
    const cx = 512,
      cy = 200,
      r = 172,
      A = (v) => 2.36 + (v / mx) * 4.71;
    g.lineWidth = 20;
    g.strokeStyle = '#1a1e25';
    g.beginPath();
    g.arc(cx, cy, r - 12, A(0), A(mx));
    g.stroke();
    g.strokeStyle = '#8e1a16';
    g.beginPath();
    g.arc(cx, cy, r - 12, A(e.red / 1000), A(mx));
    g.stroke();
    g.strokeStyle = hot ? '#ff3a28' : ac;
    g.beginPath();
    g.arc(cx, cy, r - 12, A(0), A(Math.min(mx, p.rpm / 1000)));
    g.stroke();
    for (let i = 0; i <= mx * 2; i++) {
      const a = A(i / 2),
        l = i % 2 ? 12 : 22;
      g.strokeStyle = i / 2 >= e.red / 1000 ? '#ff5a46' : '#dfe6ec';
      g.lineWidth = i % 2 ? 2 : 4;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      g.lineTo(cx + Math.cos(a) * (r - l), cy + Math.sin(a) * (r - l));
      g.stroke();
      if (i % 2 === 0) {
        g.textBaseline = 'middle';
        txt(i / 2, cx + Math.cos(a) * (r - 44), cy + Math.sin(a) * (r - 44), 28, '#dfe6ec', 'center', 600);
        g.textBaseline = 'alphabetic';
      }
    }
    txt(gearTxt(p, e), cx, cy + 44, 130, hot ? '#ff4a38' : '#fff');
    txt('x1000 rpm', cx, cy + 100, 22, '#8fa2ae', 'center', 600);
    txt(spd(p.v), 300, 214, 150, '#fff', 'right');
    txt(unit(), 300, 256, 34, ac, 'right', 600);
  } else {
    // two framed bars leaning toward the middle: revs on the left, power on the right
    for (const [s, v, c, lab] of [
      [-1, n, hot ? '#ff3a28' : ac, 'rpm'],
      [1, bo, '#ff8a3c', bl],
    ]) {
      const P = [
          [512 + s * 300, 352],
          [512 + s * 452, 300],
          [512 + s * 452, 110],
          [512 + s * 250, 44],
        ],
        L = [0, 0, 0];
      for (let i = 0; i < 3; i++) L[i] = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]);
      const T = L[0] + L[1] + L[2],
        pt = (u) => {
          let d = u * T,
            i = 0;
          while (i < 2 && d > L[i]) d -= L[i++];
          const t = Math.min(1, d / L[i]);
          return [lerp(P[i][0], P[i + 1][0], t), lerp(P[i][1], P[i + 1][1], t)];
        },
        run = (u, w, col) => {
          g.lineJoin = 'miter';
          g.lineWidth = w;
          g.strokeStyle = col;
          g.beginPath();
          for (let i = 0; i <= 60; i++) g.lineTo(...pt((i / 60) * u));
          g.stroke();
        };
      run(1, 26, '#191d24');
      if (v > 0.01) run(clamp(v), 26, c);
      for (let i = 0; i <= 10; i++) {
        const [x, y] = pt(i / 10);
        g.fillStyle = s < 0 && (i / 10) * mx >= e.red / 1000 ? '#ff5a46' : '#e8eef2';
        g.fillRect(x - s * 30 - 8, y - 2, 16, 4);
      }
      txt(lab, 512 + s * 366, 218, 28, '#8fa2ae', 'center', 600);
      txt(s < 0 ? (p.rpm / 1000).toFixed(1) : Math.round(bo * 100) + '%', 512 + s * 366, 184, 46, '#fff');
    }
    txt(spd(p.v), 512, 178, 170, '#fff');
    txt(unit(), 512, 216, 32, ac, 'center', 600);
    g.fillStyle = hot ? '#ff3a28' : 'rgba(255,255,255,.1)';
    g.beginPath();
    g.roundRect(452, 236, 120, 116, 10);
    g.fill();
    txt(gearTxt(p, e), 512, 332, 110);
  }
  // nitrous and slipstream on the outer edge
  const bx = round ? 752 : 300,
    by = round ? 120 : 372;
  if (round) {
    bar(g, bx, by, 232, 18, bo, '#ff8a3c', bl);
    bar(g, bx, by + 78, 232, 18, G.nos, ac, 'N\u2082O');
    bar(g, bx, by + 156, 232, 18, slipFill(p), slipHot(p) ? '#ffd23b' : '#bfe3f5', 'Slipstream');
  } else {
    g.fillStyle = '#191d24';
    g.fillRect(404, 366, 216, 8);
    g.fillStyle = '#5ab8ff';
    g.fillRect(404, 366, 216 * G.nos, 8);
  }
}
/* slingshot meter: two wings of blades that fill from the tips toward the middle. Half way they lock in gold and arrows
   show which side is open; on release they empty back outward while the push lasts */
const slipFill = (p) => (p.sling > 0 ? (p.slingK || 1) * clamp(p.sling / (p.slingT || 1.8)) : p.slip || 0),
  slipHot = (p) => p.sling > 0 || (p.slip || 0) >= READY,
  BL = 10;
let blades = null;
function slipMeter(p) {
  const el = $('slip');
  if (!blades) {
    let h = '';
    for (const s of [-1, 1])
      for (let i = 0; i < BL; i++) {
        // blades lean into the middle and grow toward it
        const x = 240 + s * (196 - i * 17),
          y = 8 + i * 1.5,
          k = s * 7;
        h += `<path d="M${x - k} ${42 - y}h${s * 11}l${-k * 1.4} ${y * 1.35}h${-s * 11}z"/>`;
      }
    $('slipb').innerHTML =
      `<g id="slipw">${h}</g><path id="slipc" d="M240 8l15 17-15 17-15-17z"/>` +
      `<path class="go" id="slipL" d="M30 12L16 26l14 14M18 12L4 26l14 14"/><path class="go" id="slipR" d="M450 12l14 14-14 14M462 12l14 14-14 14"/>`;
    blades = [...$('slipw').children];
  }
  const sg = p.sling > 0,
    f = slipFill(p),
    hot = slipHot(p),
    c = el.classList;
  c.toggle('show', sg || (p.tow || 0) > 0.12 || f > 0.3);
  c.toggle('full', hot);
  c.toggle('max', !sg && f >= 1);
  c.toggle('fire', sg);
  txt(
    'slipl',
    sg
      ? 'Slingshot'
      : hot
        ? set.sling === 'auto'
          ? 'Pull out'
          : f >= 1
            ? `Full charge, ${PHONE ? 'tap Nitrous' : 'press Space'}`
            : PHONE
              ? 'Tap Nitrous'
              : 'Press Space'
        : 'Slipstream',
  );
  blades.forEach((b, i) => {
    const v = clamp(f * BL - (i % BL)).toFixed(2);
    if (b._v !== v) b.style.fillOpacity = 0.16 + 0.84 * (b._v = v);
  });
  // an arrow lights up for every side with a lane and room in it
  for (const [id, d] of [
    ['slipL', -1],
    ['slipR', 1],
  ]) {
    const l = p.lane + d,
      w = p.slipOf,
      open =
        hot &&
        !sg &&
        l >= 0 &&
        l < theme.lanes &&
        !G.all.some((o) => o !== p && o !== w && o.lane === l && !o.far && Math.abs(o.s - p.s - 5) < o.hl + p.hl + 9);
    $(id).classList.toggle('on', open);
  }
}
// what the head-up display throws on the windscreen; black is see-through
function pilotHud(g, p, e) {
  const ac = (PILOT[p.id] || PILOT.falke)[0],
    n = clamp(p.rpm / e.red),
    t = (s, x, y, f, c, a) => {
      g.font = `700 ${f}px ${FN}`;
      g.fillStyle = c;
      g.textAlign = a;
      g.fillText(s, x, y);
    };
  g.fillStyle = '#000';
  g.fillRect(0, 0, 540, 180);
  g.textBaseline = 'alphabetic';
  for (let i = 0; i < 24; i++) {
    g.fillStyle = i / 24 < n ? (i > 20 ? '#ff3a28' : ac) : '#1c2226';
    g.fillRect(96 + i * 14.6, 14, 10, 14);
  }
  t(spd(p.v), 300, 148, 122, '#fff', 'right');
  t(unit(), 310, 148, 32, ac, 'left');
  g.fillStyle = n > 0.93 ? '#ff3a28' : ac;
  g.fillRect(312, 60, 46, 54);
  t(gearTxt(p, e), 335, 105, 52, '#000', 'center');
  if (set.mode === 'race') {
    t(rank(), 60, 132, 80, '#fff', 'center');
    t('of ' + G.cars.length, 60, 164, 26, '#9fb2bd', 'center');
  }
  t('N\u2082O', 500, 62, 26, '#7cc8ff', 'right');
  g.fillStyle = '#24323c';
  g.fillRect(400, 74, 100, 10);
  g.fillStyle = '#7cc8ff';
  g.fillRect(400, 74, 100 * G.nos, 10);
  const s = slipFill(p);
  if (s > 0.05) {
    t(p.sling > 0 ? 'Slingshot' : 'Slipstream', 500, 124, 26, slipHot(p) ? '#ffd23b' : '#cfe6f2', 'right');
    for (let i = 0; i < 10; i++) {
      g.fillStyle = s * 10 > i + 0.5 ? (slipHot(p) ? '#ffd23b' : '#cfe6f2') : '#24323c';
      g.fillRect(400 + i * 10.2, 136, 8, 10);
    }
  }
}
function dash(p, e, mx) {
  const turn = dn++;
  const st = p.u.style,
    { gauge: A, nav: B, aux: C } = scr,
    ac =
      st === 'pilot'
        ? (PILOT[p.id] || PILOT.falke)[0]
        : st === 'future' && p.id === 'fulmine'
          ? '#ffc21a'
          : st === 'future' && p.spec.hyper
            ? '#ff8a4a'
            : st === 'future'
              ? '#8fe3ff'
              : '#58d6ff';
  let g = A.g;
  const sMax = p.spec.hyper ? (set.mph ? 320 : 500) : set.mph ? 220 : 360,
    sStep = set.mph ? 40 : p.spec.hyper ? 100 : 60,
    bo = e.turbo ? p.boost : e.ev ? p.load || 0 : p.load || 0,
    bl = e.turbo ? 'Boost' : 'Power';
  g.shadowBlur = 0;
  g.fillStyle = '#050608';
  g.fillRect(0, 0, 1024, 390);
  if (st === 'pilot') pilotGauge(g, p, e, mx, bo, bl);
  else if (st === 'classic' || st === 'luxe') {
    const lx = st === 'luxe',
      ink = lx ? '#1b1712' : INK[p.id] || '#f2f4f6',
      bg = lx ? '#efe9da' : '#14161a',
      o = { ink, bg, fs: 32 };
    if (lx) {
      g.fillStyle = '#8d7f6c';
      g.fillRect(0, 0, 1024, 390);
    }
    dial(g, 270, 195, 180, p.rpm / 1000, mx, e.red / 1000, o);
    dial(g, 754, 195, 180, spd(p.v), sMax, sMax - 1, { ...o, step: sStep, minor: 4, fs: 30 });
    g.fillStyle = ink;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `600 19px ${FN}`;
    g.fillText('x1000 rpm', 270, 130);
    g.fillText(unit(), 754, 130);
    g.fillStyle = '#b9c1ae';
    g.beginPath();
    g.roundRect(694, 250, 120, 56, 6);
    g.fill();
    const t = String(spd(p.v)).padStart(3, ' ');
    for (let i = 0; i < 3; i++) lcd(g, 708 + i * 32, 258, 24, 40, t[i]);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = lx ? '#2a0d08' : '#ff4a38';
    g.font = `700 120px ${FN}`;
    g.fillText(gearTxt(p, e), 512, 120);
    bar(g, 464, 236, 96, 14, bo, '#ff6a3c', bl, lx ? '#1b1712' : ink);
    bar(g, 464, 302, 96, 14, G.nos, '#3fb2ff', 'N\u2082O', lx ? '#1b1712' : ink);
  } else if (st === 'modern') {
    const n = clamp(p.rpm / e.red);
    for (let i = 0; i < 60; i++) {
      const u = i / 60,
        x = 40 + u * 944,
        y = 118 - Math.sin(u * Math.PI) * 74;
      g.fillStyle = u < n ? (u > 0.86 ? '#ff3a28' : u > 0.7 ? '#ffc23a' : ac) : '#16242c';
      g.fillRect(x, y, 11, 44);
    }
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#fff';
    g.font = `700 190px ${FN}`;
    g.fillText(spd(p.v), 512, 274);
    g.fillStyle = ac;
    g.font = `600 34px ${FN}`;
    g.fillText(unit(), 512, 316);
    g.fillStyle = n > 0.93 ? '#ff3a28' : '#fff';
    g.font = `700 150px ${FN}`;
    g.fillText(gearTxt(p, e), 200, 274);
    g.fillStyle = '#8fa2ae';
    g.font = `600 26px ${FN}`;
    g.fillText('Gear', 200, 312);
    bar(g, 690, 214, 270, 20, bo, '#ff8a3c', bl);
    bar(g, 690, 288, 270, 20, G.nos, ac, 'N\u2082O');
  } else {
    const n = clamp(p.rpm / e.red);
    g.fillStyle = '#0f1a20';
    g.fillRect(28, 24, 968, 16);
    const q = g.createLinearGradient(28, 0, 996, 0);
    q.addColorStop(0, ac);
    q.addColorStop(0.8, ac);
    q.addColorStop(1, '#ff3a28');
    g.fillStyle = q;
    g.fillRect(28, 24, 968 * (e.ev ? clamp(p.v / 94) : n), 16);
    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    g.fillStyle = '#fff';
    g.font = `700 210px ${FN}`;
    g.fillText(spd(p.v), 30, 262);
    g.fillStyle = ac;
    g.font = `600 36px ${FN}`;
    g.fillText(unit(), 36, 308);
    g.textAlign = 'right';
    g.fillStyle = '#fff';
    g.font = `700 130px ${FN}`;
    g.fillText(gearTxt(p, e), 984, 180);
    bar(g, 800, 236, 184, 16, bo, '#ff8a3c', 'Power');
    bar(g, 800, 308, 184, 16, G.nos, ac, 'N\u2082O');
    // live lane view of the cars ahead
    g.save();
    g.beginPath();
    g.rect(340, 60, 420, 310);
    g.clip();
    const n2 = theme.lanes,
      X = (lat, d) => {
        const k = 1 / (1 + d / 22);
        return [550 + (lat - p.lat) * 62 * k, 96 + 250 * k, k];
      };
    g.lineWidth = 3;
    for (let l = 0; l <= n2; l++) {
      const x = l * theme.lw - world.half;
      g.strokeStyle = l % n2 ? 'rgba(170,200,215,.4)' : ac;
      g.beginPath();
      g.moveTo(...X(x, -6));
      g.lineTo(...X(x, 160));
      g.stroke();
    }
    G.all
      .filter((o) => o !== p && !o.far && (o.dir !== -1 || theme.two || theme.wrong) && o.s - p.s > -8 && o.s - p.s < 130)
      .sort((a, b) => b.s - a.s)
      .forEach((o) => {
        const [x, y, k] = X(o.lat, o.s - p.s);
        g.fillStyle = o.spec ? '#ff5a46' : o.dir === -1 ? '#ffd24a' : '#b8c6ce';
        g.beginPath();
        g.roundRect(x - 54 * k, y - 64 * k, 108 * k, 62 * k, 10 * k);
        g.fill();
      });
    const [x, y] = X(p.lat, 0);
    g.fillStyle = ac;
    g.beginPath();
    g.moveTo(x, y - 74);
    g.lineTo(x + 50, y);
    g.lineTo(x, y - 16);
    g.lineTo(x - 50, y);
    g.fill();
    g.restore();
  }
  A.t.needsUpdate = true;
  if (turn > 2 && turn % 4 !== 1 && turn % 4 !== 3) return;
  if (turn < 3 || turn % 4 === 1) {
    // map
    g = B.g;
    g.fillStyle = st === 'luxe' ? '#191510' : '#0b1218';
    g.fillRect(0, 0, 512, 288);
    g.strokeStyle = 'rgba(110,150,175,.14)';
    g.lineWidth = 2;
    for (let i = 0; i < 9; i++) {
      const y = (i * 44 + ((p.s * 0.2) % 44)) % 330;
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(512, y - 40);
      g.stroke();
      g.beginPath();
      g.moveTo(i * 70, 0);
      g.lineTo(i * 70 - 30, 288);
      g.stroke();
    }
    roadMap(g, p, 'nav', [262, 24, 488, 264], { edge: '#1c3d66', road: ac, me: '#fff', rival: '#ff5a46', w: 10 });
    g.fillStyle = '#eef4f8';
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.font = `700 29px ${FN}`;
    g.fillText(theme.name, 18, 40);
    g.font = `600 28px ${FN}`;
    g.fillStyle = ac;
    g.fillText(
      set.mode === 'race'
        ? (Math.max(0, world.finish - p.s) / (set.mph ? 1609 : 1000)).toFixed(1) + (set.mph ? ' mi left' : ' km left')
        : 'Free cruise',
      18,
      268,
    );
    B.t.needsUpdate = true;
  }
  if (turn > 2 && turn % 4 !== 3) return;
  g = C.g;
  g.fillStyle = '#050608';
  g.fillRect(0, 0, 540, 180);
  if (st === 'pilot') pilotHud(g, p, e);
  else if (st === 'classic' || st === 'luxe') {
    const lx = st === 'luxe',
      o = { step: 0.5, minor: 5, fs: 15, ink: lx ? '#1b1712' : INK[p.id] || '#f2f4f6', bg: lx ? '#efe9da' : '#14161a' };
    [
      [bo * 1.6, 2, 1.6, e.turbo ? 'boost bar' : 'power'],
      [G.nos, 1, 0.999, 'N\u2082O'],
      [0.55 + 0.35 * clamp(p.rpm / e.red), 1.5, 1.25, 'oil'],
    ].forEach(([v, m, r, l], i) => {
      const x = 90 + i * 180;
      dial(g, x, 90, 80, v, m, r, o);
      g.fillStyle = o.ink;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `600 20px ${FN}`;
      g.fillText(l, x, 142);
    });
  } else {
    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    g.fillStyle = '#fff';
    g.font = `700 130px ${FN}`;
    g.fillText(set.mode === 'race' ? rank() : G.near, 24, 132);
    const wd = g.measureText(set.mode === 'race' ? rank() : G.near).width;
    g.fillStyle = ac;
    g.font = `600 34px ${FN}`;
    g.fillText(set.mode === 'race' ? 'of ' + G.cars.length : 'near misses', 36 + wd, 132);
    g.textAlign = 'right';
    g.fillStyle = '#fff';
    g.font = `600 44px ${FN}`;
    g.fillText(fmt(p.fin || G.t), 516, 74);
    g.fillStyle = '#8fa2ae';
    g.font = `600 28px ${FN}`;
    g.fillText(Math.round(G.score).toLocaleString() + ' pts', 516, 132);
  }
  C.t.needsUpdate = true;
}
const txt = (id, t) => {
  const e = $(id);
  if (e._t !== t) {
    e._t = t;
    e.innerHTML = t;
  }
};
let hf = 0;
// The road ahead, heading up. The view pans and zooms so the whole stretch always fits its box [x0, y0, x1, y1].
const mapFit = {};
function roadMap(g, p, key, [x0, y0, x1, y1], { edge, road, me, rival, w }) {
  const h0 = track.at(p.s, {}),
    C = Math.cos(h0.h),
    S = Math.sin(h0.h),
    raw = (s, side = 0) => {
      const a = track.at(s, {}),
        l = side ? track.half(s, side).x : 0,
        dx = a.x + Math.cos(a.h) * l - h0.x,
        dz = a.z + Math.sin(a.h) * l - h0.z;
      return [dx * C + dz * S, dz * C - dx * S];
    },
    s0 = Math.max(0, p.s - 220),
    s1 = Math.min(track.len, p.s + 1250),
    pts = [],
    lo = [1e9, 1e9],
    hi = [-1e9, -1e9];
  const N = theme.course ? 150 : 56;
  for (let i = 0; i <= N; i++) {
    const q = raw(lerp(s0, s1, i / N));
    pts.push(q);
    for (const k of [0, 1]) {
      lo[k] = Math.min(lo[k], q[k]);
      hi[k] = Math.max(hi[k], q[k]);
    }
  }
  const bw = x1 - x0,
    bh = y1 - y0,
    need = Math.min(bw / Math.max(1, hi[0] - lo[0]), bh / Math.max(1, hi[1] - lo[1]), bh / 1250);
  let f = mapFit[key];
  // start fresh after a restart or a change of map
  const fresh = !f || f.t !== track || Math.abs(p.s - f.s) > 200;
  if (fresh) f = mapFit[key] = { t: track, k: need, x: 1e9, y: 1e9 };
  f.s = p.s;
  f.k = Math.min(need, lerp(f.k, need, 0.06));
  const want = [(x0 + x1 - (lo[0] + hi[0]) * f.k) / 2, (y0 + y1 - (lo[1] + hi[1]) * f.k) / 2];
  f.x = clamp(fresh ? want[0] : lerp(f.x, want[0], 0.08), x0 - lo[0] * f.k, x1 - hi[0] * f.k);
  f.y = clamp(fresh ? want[1] : lerp(f.y, want[1], 0.08), y0 - lo[1] * f.k, y1 - hi[1] * f.k);
  const at = ([x, y]) => [f.x + x * f.k, f.y + y * f.k];
  g.lineJoin = g.lineCap = 'round';
  g.beginPath();
  for (const q of pts) g.lineTo(...at(q));
  // both ways round a fork
  for (let l = Math.floor(s0 / (track.lay?.len || 1e9)); track.lay && l * track.lay.len < s1; l++)
    for (const f of track.lay.forks) {
      const a = Math.max(s0, f.a + l * track.lay.len),
        b = Math.min(s1, f.b + l * track.lay.len);
      if (a < b)
        for (const d of [-1, 1]) for (let i = 0; i <= 40; i++) g[i ? 'lineTo' : 'moveTo'](...at(raw(lerp(a, b, i / 40), d)));
    }
  g.lineWidth = w * 1.85;
  g.strokeStyle = edge;
  g.stroke();
  g.lineWidth = w;
  g.strokeStyle = road;
  g.stroke();
  if (set.mode === 'race' && world.finish > s0 && world.finish < s1) {
    // chequered line across the road
    const [x, y] = at(raw(world.finish)),
      c = w * 0.5;
    g.save();
    g.translate(x, y);
    g.rotate(track.at(world.finish, {}).h - h0.h);
    for (let i = -3; i < 3; i++)
      for (const j of [0, 1]) {
        g.fillStyle = (i + j) & 1 ? '#fff' : '#111';
        g.fillRect(i * c, (j - 1) * c, c, c);
      }
    g.restore();
  }
  g.strokeStyle = '#fff';
  g.lineWidth = 2;
  for (const a of [...G.cars.filter((a) => a !== p), p]) {
    if (a.s < s0 || a.s > s1) continue;
    const [x, y] = at(raw(a.s, a.lat < 0 ? -1 : 1)),
      r = w * (a === p ? 1.35 : 0.95);
    g.fillStyle = a === p ? me : rival;
    g.beginPath();
    if (a === p) {
      g.moveTo(x, y - r * 1.15);
      g.lineTo(x + r * 0.95, y + r * 0.85);
      g.lineTo(x - r * 0.95, y + r * 0.85);
      g.closePath();
    } else g.arc(x, y, r, 0, TAU);
    g.fill();
    g.stroke();
  }
}
function drawHud(dt) {
  if (G.state === 'drag') return D.hud(dt);
  if ((!set.hud && set.cam !== 2) || (++hf % 2 && dt < 0.03)) return;
  const p = G.me,
    e = p.spec.eng,
    g = tc,
    mx = Math.ceil(e.red / 1000 + 1.2);
  if (set.cam !== 2 || !p.u.screens) cluster(g, p, e);
  // road strip map
  const m = mc;
  m.clearRect(0, 0, 230, 330);
  if (set.cam !== 2)
    roadMap(m, p, 'hud', [18, 18, 212, 312], { edge: 'rgba(0,0,0,.45)', road: '#e8d21d', me: '#ff2a1f', rival: '#111', w: 7 });
  if (set.mode === 'race') {
    txt('pos', `${rank()}<small>/${G.cars.length}</small>`);
    txt('dist', (Math.max(0, world.finish - p.s) / (set.mph ? 1609 : 1000)).toFixed(1) + (set.mph ? ' mi' : ' km') + ' to go');
    txt('time', fmt(p.fin || G.t));
  } else {
    txt('pos', Math.round(G.score).toLocaleString());
    txt('dist', ((p.s - 40) / (set.mph ? 1609 : 1000)).toFixed(1) + (set.mph ? ' mi' : ' km'));
    txt('time', G.near + ' near misses');
  }
  slipMeter(p);
  $('oppo').classList.toggle('show', G.opT > 0);
  if (G.opT > 0)
    txt(
      'oppo',
      `Oncoming <b>×${G.opN}</b><i>${G.nos > 0.995 ? 'Nitrous full' : '+' + Math.max(1, Math.round(G.opSum * 100)) + '% nitrous'}</i>`,
    );
  if (set.cam === 2 && p.u.screens) dash(p, e, mx);
}
const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
let toastT;
function toast(a, b = '') {
  const e = $('toast');
  e.innerHTML = '';
  e.append(a);
  if (b) {
    const i = document.createElement('b');
    i.textContent = b;
    e.append(i);
  }
  e.classList.remove('go');
  void e.offsetWidth;
  e.classList.add('go');
}
function big(t) {
  const e = $('big');
  e.textContent = t;
  e.classList.remove('go');
  void e.offsetWidth;
  e.classList.add('go');
}

/* ================= frame ================= */
const boxP = new Map();
let fr = 0;
function boxOf(a, h) {
  const w = a.o.position,
    q = boxP.get(a) || { x: w.x, y: w.y, z: w.z };
  const b = {
    x: w.x,
    y: w.y + h / 2 - 0.02,
    z: w.z,
    h: -a.o.rotation.y,
    w: a.hw + 0.16,
    t: h / 2 + 0.04,
    l: a.hl + 0.2,
    dx: w.x - q.x,
    dy: w.y - q.y,
    dz: w.z - q.z,
  };
  boxP.set(a, { x: w.x, y: w.y, z: w.z });
  return b;
}
function tboxOf(t, dt) {
  const p = spot(t.s, t.lat),
    q = t.lp || p.clone();
  const b = {
    x: p.x,
    y: p.y + 1.6,
    z: p.z,
    h: track.at(t.s, {}).h + Math.atan(track.shift(t.s, t.lat).dx),
    w: t.hw + 0.1,
    t: 1.75,
    l: t.hl + 0.1,
    dx: p.x - q.x,
    dy: 0,
    dz: p.z - q.z,
  };
  if (Math.hypot(b.dx, b.dz) > 6) b.dx = b.dz = 0;
  t.lp = p;
  return b;
}
function render(dt) {
  const p = G.me;
  fr++;
  for (const a of G.cars) a.visual(dt);
  tyres(dt);
  camera(dt);
  cam.updateMatrixWorld(true);
  drawTraffic();
  drawSignals();
  drawWake(dt);
  drawVortex(dt);
  drawGuide(dt);
  for (const o of [sky, skyline]) {
    o.position.copy(cam.position);
  }
  skyline.position.y += theme.night ? 50 : 60;
  sky.material.uniforms.tm.value = time;
  D.tick(time);
  const c = p.o.position,
    sd = sky.material.uniforms.sunD.value,
    ss = 84 / sun.shadow.mapSize.x;
  tv.set(Math.round(c.x / ss / 4) * ss * 4, c.y, Math.round(c.z / ss / 4) * ss * 4);
  const a = track.at(p.s, {});
  if (G.state !== 'menu') {
    tv.x += Math.sin(a.h) * 18;
    tv.z -= Math.cos(a.h) * 18;
  }
  sun.target.position.copy(tv);
  sun.position.copy(tv).addScaledVector(sd, 120);
  if (theme.night || G.flash > 0) {
    const n = Math.round(p.s / 40);
    // in the tubes the lamps hang over the middle of the half you are on
    const lat = theme.one ? (p.lat < 0 ? -1 : 1) * world.half * 0.5 : (theme.lampLat ?? world.lampLat + 2.6);
    if (theme.night) pts.forEach((l, i) => spot((n + i - 1) * 40, lat, world.lampH, l.position));
    // one of them burns green while a line with flares is near
    if (theme.flares) D.flareLight(pts[0], p);
    place(dm, p.s, p.lat + p.wide, p.yaw + p.slide);
    dm.scale.set(1, 1, 1);
    dm.updateMatrixWorld();
    beam.position.set(0, 0.72, -p.hl - 0.1).applyMatrix4(dm.matrixWorld);
    beam.target.position.set(0, -0.6, -p.hl - 26).applyMatrix4(dm.matrixWorld);
  }
  showLight(c);
  // nitrous flames
  const ex = p.spec.exhaust || [];
  flames.forEach((f, i) => {
    const e = ex[i];
    f.visible = !!(p.nosOn && e && !p.u.imported && G.state !== 'drag');
    if (f.visible) {
      if (f.parent !== p.g) p.g.add(f);
      f.position.set(e[0], e[1], e[2] ?? p.hl - 0.02);
      f.rotation.y = e[2] === undefined ? 0 : (Math.sign(e[0]) * Math.PI) / 2;
      const k = 0.7 + Math.random() * 0.6;
      f.scale.set(1, 1, k);
    }
  });
  let n = 0;
  for (const q of sp)
    if (q.l > 0) {
      q.l -= dt;
      q.v.y -= 14 * dt;
      q.p.addScaledVector(q.v, dt);
      if (q.p.distanceToSquared(cam.position) < (set.cam === 2 ? 7 : 1.5)) continue;
      dm.position.copy(q.p);
      dm.lookAt(tv.copy(q.p).add(q.v));
      dm.scale.set(1, 1, clamp(q.v.length() * 0.02, 0.05, 0.8));
      dm.updateMatrix();
      sparks.setMatrixAt(n++, dm.matrix);
    }
  sparks.count = n;
  sparks.instanceMatrix.needsUpdate = true;
  const play = G.state !== 'menu',
    cab = play ? set.cam === 2 : G.gar === 'cabin' && !!p.u.interior,
    mir =
      (play && Q[set.quality].mir && (set.cam === 2 || (set.cam === 3 && !PHONE)) && !key.KeyR && (set.hud || set.cam === 2)) ||
      (!play && cab);
  if (mir && fr % Q[set.quality].mir === 0) {
    spot(p.s + 0.5, p.lat, 1.3, mcam.position);
    spot(p.s - 60, p.lat, 0.3, tv);
    mcam.lookAt(tv);
    const sh = R.shadowMap.autoUpdate;
    R.shadowMap.autoUpdate = false;
    const vis = p.o.visible;
    p.o.visible = false;
    R.setRenderTarget(mrt);
    R.clear();
    R.render(scene, mcam);
    p.o.visible = vis;
    R.shadowMap.autoUpdate = sh;
  }
  const u = p.u;
  if (u.mirror && !u.mirSet) {
    u.mirSet = 1;
    {
      const uv = u.mirror.geometry.attributes.uv,
        f = u.spec.lhd;
      for (let i = 0; i < 4; i++) {
        const x = uv.getX(i);
        uv.setXY(i, f ? 0.3 + 0.4 * x : 0.7 - 0.4 * x, 0.26 + 0.48 * uv.getY(i));
      }
    }
    u.liveGlass = new THREE.MeshBasicMaterial({ map: mirTex });
    u.mirror.material.map = mirTex;
    u.mirror.material.color.set(0xffffff);
    u.mirror.material.needsUpdate = true;
    for (const k in u.screens) {
      const m = u.screens[k].material;
      m.map = scr[k].t;
      m.color.set(0xffffff).multiplyScalar(theme.night ? 0.8 : 1);
      m.needsUpdate = true;
    }
  }
  // door mirrors are live only from the driver's seat
  for (const a of G.cars) {
    const q = a.u;
    if (q.far) {
      const f = a.o.position.distanceToSquared(cam.position) > (q.far.visible ? 38 * 38 : 42 * 42);
      q.far.visible = f;
      q.near.visible = !f;
    }
  }
  if (u.wheels) for (const w of u.wheels) w.hold.visible = !cab;
  if (u.sideGlass) {
    const m = cab ? u.liveGlass : u.glossM;
    for (const q of u.sideGlass) if (m && q.material !== m) q.material = m;
  }
  if (play) drawHud(dt);
  else if (cab && fr % 6 === 0) {
    dn = 0;
    dash(p, p.spec.eng, Math.ceil(p.spec.eng.red / 1000 + 1.2));
  }
  const boxes = G.cars
    .map((a) => boxOf(a, 1.75))
    .filter((b) => Math.hypot(b.x - cam.position.x, b.z - cam.position.z) < 130)
    .slice(0, 6);
  if (play)
    traffic
      .filter((t) => t.dir > 0 && Math.abs(t.s - p.s) < 45)
      .slice(0, 8 - boxes.length)
      .forEach((t) => boxes.push(tboxOf(t, dt)));
  for (const t of traffic) if (t.dir > 0 && Math.abs(t.s - p.s) >= 45 && Math.abs(t.s - p.s) < 60) t.lp = spot(t.s, t.lat);
  post.render(scene, cam, {
    theme,
    dt,
    blur: play && !drag.look && Math.abs(G.fy || 0) < 0.05 ? 0.85 : 0,
    boxes,
    time,
    boost: p.nosOn ? 1 : Math.max(p.sling > 0 ? 0.8 : 0, clamp((p.v - 50) / 60) * 0.5),
  });
  const hm = play && mir && set.cam !== 2;
  $('mirror').style.display = hm ? '' : 'none';
  $('map').style.display = set.cam === 2 ? 'none' : '';
  $('tach').style.display = set.cam === 2 && p.u.screens ? 'none' : '';
  if (hm) {
    const k = post.w / 1920;
    post.mirror(mirTex, 684 * k, post.h - 162 * k, 552 * k, 138 * k);
  }
  const rv = !play && revT >= 0 ? revAt((revT += dt), p.spec.eng) : null;
  if (!rv) revT = -1;
  snd.update({
    on: rv ? rv.on : play && G.state !== 'pause' && G.state !== 'results',
    rpm: rv ? rv.rpm : p.rpm,
    red: p.spec.eng.red,
    load: rv ? rv.load : p.load || 0,
    cut: !rv && play && p.shift > 0 && !p.spec.eng.ev,
    boost: p.spec.eng.turbo ? p.boost : 0,
    v: p.v,
    inside: play && set.cam === 2,
    skid: clamp(
      (p.over || 0) * 0.35 +
        (Math.abs(p.latV) > 7 ? 0.25 : 0) +
        p.scrub * (p.style === 'drift' ? 0.55 : 0.6) +
        (p.brake && p.v > 12 ? 0.25 : 0) +
        (p.v < 9 && p.load && G.state === 'race' && p.v > 0.2 ? 0.6 : 0),
    ),
    nos: p.nosOn ? 1 : 0,
    tow: p.tow || 0,
    braking: play && p.brake > 0.1,
  });
  snd.near(play && G.state !== 'pause' && G.state !== 'results' ? besides(p) : null);
}
/** The rival that is heard: the nearest one, unless they are all far off. */
function besides(p) {
  let best = null,
    d = 50;
  for (const o of G.cars) {
    if (o === p || !o.spec?.eng) continue;
    // whoever is heard now keeps the turn until another is clearly nearer
    const q = Math.hypot(o.s - p.s, o.lat - p.lat) * (o.spec.id === snd.whoId ? 0.75 : 1);
    if (q < d) {
      d = q;
      best = o;
    }
  }
  return (
    best && {
      spec: best.spec,
      cls: builtIn(best.spec.id),
      boost: best.spec.eng.turbo ? best.boost || 0 : 0,
      v: best.v,
      cut: best.shift > 0 && !best.spec.eng.ev ? 1 : 0,
      rpm: best.rpm || best.spec.eng.idle || 0,
      load: best.brake > 0.1 ? 0 : (best.load ?? 0.7),
      d: Math.hypot(best.s - p.s, best.lat - p.lat),
      pan: (best.lat - p.lat) / 5,
      closing: (best.s > p.s ? 1 : -1) * (p.v - best.v),
    }
  );
}
let last = 0,
  slowN = 0;
function loop(t) {
  requestAnimationFrame(loop);
  // the All Cars grid covers everything: leave the graphics card to it
  if (grid.open) {
    last = t;
    return;
  }
  const raw = (t - last) / 1000;
  last = t;
  if (G.state === 'load' || !G.me) return;
  const dt = clamp(raw, 0, 0.05);
  if (dt <= 0) return;
  if (G.state === 'pause' || G.state === 'results') {
    return;
  }
  if (G.state !== 'menu') {
    const n = Math.ceil(dt / 0.0085);
    for (let i = 0; i < n; i++) step(dt / n);
    world.update(G.me.s, 1);
    if (raw < 0.12) ema += (raw * 1000 - ema) * 0.03;
    dynT += raw;
    if (dynT > 1.6 && ema > 18.6 && set.quality !== 'ultra' && Q[set.quality].k * dyn > 0.71) {
      dyn *= 0.92;
      dynT = 0;
      ema = 17;
      resize();
    }
    if (raw > 0.028 && raw < 0.2) slowN++;
    else slowN = Math.max(0, slowN - 0.5);
    if (slowN > 150 && set.quality !== 'low' && !set.locked) {
      set.quality = { ultra: 'high', high: 'medium', medium: 'low' }[set.quality];
      slowN = 0;
      resize();
      toast('Graphics set to ' + set.quality);
    }
  } else time += dt;
  render(dt);
}

/* ================= menus ================= */
function setUI(s) {
  for (const i of ['menu', 'hud', 'pause', 'results', 'add', 'cred', 'lobby', 'drag', 'slipres']) $(i).hidden = i !== s;
  document.body.dataset.s = s;
  pad?.release();
}
const popup = () => !$('add').hidden || !$('cred').hidden;
// everything in the game that somebody else made. Car credits are 'author|model id|licence'
function credits() {
  const link = (u, t) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`,
    row = (a, b, c) => `<li><b>${a}</b><span>${b}</span><i>${c}</i></li>`,
    cars = CARS.filter((c) => c.scan).map((c) => {
      const q = (c.credit || '').split('|');
      return q.length === 3
        ? row(
            esc(fullName(c)),
            `${link('https://sketchfab.com/models/' + q[1], 'Original model')} by ${esc(q[0])}`,
            q[2] === 'std'
              ? link('https://sketchfab.com/licenses', 'Sketchfab Standard license')
              : link(`https://creativecommons.org/licenses/${q[2]}/4.0/`, `CC ${q[2].toUpperCase()} 4.0`),
          )
        : row(esc(fullName(c)), 'Maker of the original model not known', 'No license given');
    }),
    own = imported.filter((i) => i.spec.credit).map((i) => row(esc(i.spec.name), esc(i.spec.credit), ''));
  $('credl').innerHTML =
    `<h3>Car bodywork</h3><ul>${cars.join('')}${own.join('')}</ul>` +
    '<p>These bodies were changed for the game: simplified, badges and lettering removed, recolored, and given new cabins, lights and plates.</p>' +
    `<h3>Wheels</h3><ul>${row(
      'Thirteen wheel designs',
      `${link('https://sketchfab.com/models/5e04d32fcb174e3b882857168ddb2059', 'Original model')} by Imagigoo`,
      link('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0'),
    )}</ul><p>The wheels were simplified, renamed, and given new colors, tires and brakes.</p>` +
    `<h3>Drivers</h3><ul>${[
      ['Racer', 'racer-bikecar-9a7eae7771f94572aa72ca153153f340', 'Subhash5922j'],
      ['Racer girl', 'racer-girl-c64ba6f76a804c7f99563bfcef225f06', 'Peter_D'],
    ]
      .map(([n, u, by]) =>
        row(
          n,
          `${link('https://sketchfab.com/3d-models/' + u, 'Original model')} by ${by}`,
          link('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0'),
        ),
      )
      .join('')}</ul><p>The drivers were simplified and seated at the wheel.</p>` +
    `<h3>Software and lettering</h3><ul>${row('three.js', link('https://threejs.org', '3D graphics library'), 'MIT License')}${row(
      'Saira, Saira Condensed',
      `${link('https://fonts.google.com/specimen/Saira', 'Typefaces')} by Omnibus-Type`,
      'SIL Open Font License',
    )}</ul>`;
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const topSpeed = (c) => {
  let v = 30;
  for (let i = 0; i < 400; i++) {
    if ((c.eng.kw * 900) / v > (c.cd || 0.36) * v * v + c.mass * 0.12) v += 0.25;
  }
  // the last gear can run out of revs before the air stops the car
  const e = c.eng;
  return Math.min(v, (e.red / (9.549 * e.fd * e.gears[e.gears.length - 1])) * c.wheelR);
};
const statRows = (c) =>
  [
    ['Power', Math.round(c.eng.kw * 1.341) + ' hp', Math.sqrt(c.eng.kw / 1250)],
    ['Weight', c.mass.toLocaleString() + ' kg', 1 - (c.mass - 1000) / 1250],
    ['Grip', `${CORNER[corner(c)]}, ${c.grip.toFixed(2)} g`, (c.grip - 0.9) / 0.65],
    ['Top speed', spd(topSpeed(c)) + ' ' + unit(), topSpeed(c) / 128],
  ]
    .map((r) => `<li><span>${r[0]}</span><i><u style="width:${clamp(r[2], 0.06, 1) * 100}%"></u></i><b>${r[1]}</b></li>`)
    .join('');
const isImp = (id) => imported.some((i) => i.spec.id === id);
function renderMenu() {
  const c = tuned(specOf(set.car));
  $('cname').textContent = fullName(c);
  $('ctag').textContent = c.tag;
  $('stats').innerHTML = statRows(c);
  $('garc').textContent = `(${lineup().length})`;
  renderCar(c);
  if (G.gar) renderGarage();
  const strip = set.mode === 'drag',
    tk = strip ? D.place() : set.track,
    on = THEMES[tk];
  $('menu').style.setProperty('--ac', PREV[tk][1]);
  const cup = cupOn() ? cupNow() : null;
  $('go').textContent = strip
    ? 'Open lobby'
    : cup
      ? cup.uid === chosen()
        ? `Race ${cup.race + 1}`
        : 'Switch car'
      : cupOn()
        ? 'Enter'
        : 'Start';
  const card = $('tcard');
  card.disabled = strip || cupOn();
  card.children[0].src = SHOTS[tk] || '';
  card.children[1].textContent = on.name;
  card.children[2].textContent = on.desc;
  $('tracks').innerHTML = Object.entries(THEMES)
    .filter(([, t]) => !t.hidden)
    .map(
      ([k, t]) =>
        `<button data-t="${k}" style="--tc:${PREV[k][1]}" class="${k === set.track ? 'on' : ''}"><img alt="" src="${SHOTS[k] || ''}"><b>${t.name}</b><span>${t.desc}</span><em>${t.km} km</em></button>`,
    )
    .join('');
  document.querySelectorAll('[data-m]').forEach((b) => b.classList.toggle('on', b.dataset.m === set.mode));
  roadMenu();
  const bt = set.best[set.track];
  $('best').textContent =
    set.mode === 'race'
      ? cupOn()
        ? cupLine()
        : prizeLine(bt)
      : set.mode === 'drag'
        ? D.nextBoss()
          ? `Next boss: ${D.nextBoss().name}, class ${D.nextBoss().cls}.`
          : 'Race for cash, XP or pink slips.'
        : 'Cash for cutting traffic. Chain it for more.';
}
/** What the menu says about the cup. */
function cupLine() {
  const cup = cupNow(),
    says = G.cupSays ? G.cupSays + ' ' : '';
  if (!cup) {
    const c = cupOf(set.rcup),
      p = cupPrizes(c.id, myPi()),
      best = D.own().cups[c.id];
    return `${says}${c.name}: ${c.tracks.length} races. 1st wins ${money(p[0])}.${best ? ' Best ' + ord(best) + '.' : ''}`;
  }
  if (cup.uid !== chosen())
    return `Your ${cupOf(cup.id).name} is run in the ${specOf(D.own().cars.find((c) => c.uid === cup.uid).model).name}.`;
  return `${says}Race ${cup.race + 1} of ${cupOf(cup.id).tracks.length}. You are ${ord(cupPlace(cup))} with ${cup.me.pts} points.`;
}
/** The rivals to come, each rating in the color of how hard they are to beat, the hardest first. */
const byThreat = (list) => list.map((car, n) => ({ car, n, p: roadChance(myPi(), car, set.track) })).sort((a, b) => a.p - b.p);
const fieldRow = () =>
  byThreat(rivals())
    .map(({ car, p }) => `<b class="${levelFor(p)[1]}">${car.pi}</b>`)
    .join('');
/** The panel behind that row: who they are, and in a cup the standings. */
function renderField() {
  const cup = cupOn() ? cupNow() : null,
    list = rivals(),
    threat = byThreat(list),
    you = D.own().car,
    line = (car, p, pts, me) =>
      `<li class="${me ? 'me' : ''}"><span><b>${me ? 'You' : esc(car.name)}</b>${esc(specOf(car.model).name)}</span>` +
      (cup ? `<i>${pts} points</i>` : '') +
      `<strong class="${me ? '' : levelFor(p)[1]}">${me ? myPi() : car.pi}<small>${me ? '&nbsp;' : levelFor(p)[2]}</small></strong></li>`;
  $('fname').textContent = cup ? cupOf(cup.id).name : 'Your rivals';
  $('field').innerHTML = cup
    ? standings(cup)
        .map((q) => (q.n < 0 ? line(you, 0, q.pts, true) : line(list[q.n], threat.find((t) => t.n === q.n).p, q.pts)))
        .join('')
    : threat.map((q) => line(q.car, q.p)).join('');
  $('ftip').textContent = cup
    ? `1st wins ${cupPrizes(cup.id, cup.pi)
        .map(money)
        .join(', 2nd ')
        .replace(/, 2nd ([^,]*)$/, ' and 3rd $1')}.`
    : 'Green is easy to beat, amber is even, red is hard. After every race you meet five others.';
  $('fquit').hidden = !cup;
  $('fquit').textContent = 'Leave cup';
}
/** Race only: regular, betting or a cup, how much to bet or which cup, and who will be there. */
function roadMenu() {
  const el = $('rtype');
  el.hidden = set.mode !== 'race';
  if (el.hidden) return;
  const bets = betsFor(myPi(), D.own().cash),
    stake = stakeNow(),
    on = (q) => (q ? 'on' : '');
  el.innerHTML =
    `<div><button data-rt="regular" class="${on(!stake && !cupOn())}">Regular</button><button data-rt="bet" class="${on(stake)}" ${bets.length ? '' : 'disabled'}>Betting</button><button data-rt="cup" class="${on(cupOn())}">Cup</button></div>` +
    (stake
      ? `<div>${bets.map(([n, v], i) => `<button data-rb="${i}" class="${on(i === set.rbet)}">${n}<small>${money(v)}</small></button>`).join('')}</div>`
      : '') +
    (cupOn() && !cupNow()
      ? `<div>${CUPS.map((c) => `<button data-rc="${c.id}" class="${on(c.id === set.rcup)}" ${unlocked(c.id, D.own().cups) ? '' : `disabled title="Finish the cup before it in the top 3"`}>${c.short}<small>${unlocked(c.id, D.own().cups) ? c.tracks.length + ' races' : 'Locked'}</small></button>`).join('')}</div>`
      : `<button id="fieldb" aria-label="${cupOn() ? 'Standings' : 'Your rivals'}"><i>${cupOn() ? 'Table' : 'Rivals'}</i>${fieldRow()}</button>`);
}
function prizeLine(best) {
  const stake = stakeNow(),
    p = prizesFor(stake);
  return stake
    ? `Pot ${money(potOf(stake))}: 1st ${money(p[0])}, 2nd ${money(p[1])}, 3rd ${money(p[2])}`
    : `1st pays ${money(p[0])}, last ${money(p[5])}.${best ? ' Best ' + fmt(best) : ''}`;
}
/** The card about the car on show, the class filter beside its name, and the player's money. */
function renderCar(c) {
  const pi = ratingOf(specOf(set.car)),
    k = classOf(pi),
    col = CLASSES.find((q) => q[0] === k)[2],
    n = {};
  for (const q of lineup()) {
    const j = classOf(ratingOf(q.c, q.own));
    n[j] = (n[j] || 0) + 1;
  }
  // a car from another class was chosen some other way: the filter no longer holds
  if (G.cls && G.cls !== k) G.cls = '';
  $('tname').textContent = c.name;
  $('crest').innerHTML =
    `<svg viewBox="0 0 62 70" aria-hidden="true"><path d="M31 2l27 11v27c0 14-12 22-27 28C16 62 4 54 4 40V13z" fill="#120d12" stroke="${col}" stroke-width="3"/><path d="M4 30L58 18v10L4 40z" fill="${col}" opacity=".35"/><text x="31" y="43"${(c.badge || '').length > 3 ? ' textLength="42" lengthAdjust="spacingAndGlyphs"' : ''}>${esc(c.badge || c.name[0])}</text></svg>`;
  $('crank').innerHTML = `<b style="background:${col}">${k}</b><span>${pi}</span>`;
  $('tcls').innerHTML =
    `<option value="">All classes</option>` +
    CLASSES.filter((q) => n[q[0]])
      .reverse()
      .map((q) => `<option value="${q[0]}"${q[0] === G.cls ? ' selected' : ''}>Class ${q[0]} (${n[q[0]]})</option>`)
      .join('');
  const w = D.wallet();
  $('purse').innerHTML = `<b>$${w.cash.toLocaleString('en-US')}</b><span>Level ${w.level}</span>`;
}
/** Open one of the panels over the menu, or close whichever is open. */
function sheet(id) {
  for (const i of ['tsheet', 'setd', 'fsheet']) $(i).hidden = i !== id;
  $('veil').hidden = !id;
  $('setb').setAttribute('aria-expanded', id === 'setd');
}
const sheetOpen = () => !$('veil').hidden;
/* ---- garage: choose a car, then edit it ---- */
const TABS = { cars: 'Cars', paint: 'Paint', wheels: 'Wheels', body: 'Body', cabin: 'Interior', plate: 'Plate', tune: 'Tune' },
  AIM = { paint: [-0.62, 1.15], wheels: [1.32, 0.62], body: [0.55, 1.3], plate: [0.12, 1.0] };
const rimIcon = (k) => {
  const n = { six: 6, five: 5, ten: 10, mesh: 9, blade: 5, petal: 7, turbine: 18, disc: 8, weave: 10, star: 5, fan: 15, cast: 5 }[
      k
    ],
    w = {
      six: 5,
      five: 2,
      ten: 2.2,
      mesh: 1.6,
      blade: 6,
      petal: 3.4,
      turbine: 1.6,
      disc: 2,
      weave: 1.6,
      star: 4,
      fan: 1.4,
      cast: 9,
    }[k];
  let d = '';
  const P = (a, r) => `${(32 + Math.cos(a) * r).toFixed(1)} ${(32 + Math.sin(a) * r).toFixed(1)}`;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU - TAU / 4;
    for (const o of k === 'five' ? [-0.17, 0.17] : k === 'mesh' || k === 'weave' || k === 'star' ? [0, 0.01] : [0]) {
      const e =
        k === 'mesh'
          ? o
            ? -0.35
            : 0.35
          : k === 'petal'
            ? 0.22
            : k === 'star'
              ? o
                ? -0.42
                : 0.42
              : k === 'weave'
                ? o
                  ? -0.2
                  : 0.2
                : 0;
      d += `M${P(a + o, k === 'disc' ? 15 : 6)}L${P(a + o + e, 24)}`;
    }
  }
  return `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="29" fill="#0b0b0c" stroke="#55585c" stroke-width="3"/><circle cx="32" cy="32" r="24.5" fill="none" stroke="#d6d9dc" stroke-width="2"/><path d="${d}" stroke="#d6d9dc" stroke-width="${w}"/><circle cx="32" cy="32" r="6" fill="#d6d9dc"/></svg>`;
};
const picks = (t, key, l, cur, cls = '') =>
  `<h3>${t}</h3><div class="picks ${cls}">` +
  l
    .map(
      ([v, n]) =>
        `<button data-x="${key}" data-v="${v}" class="${String(v) === String(cur) ? 'on' : ''}" aria-pressed="${String(v) === String(cur)}">${n}</button>`,
    )
    .join('') +
  '</div>';
const dots = (t, key, l, cur, stock, custom) =>
  `<h3>${t}</h3><div class="dots">` +
  [...new Set([stock, ...l].filter(Boolean))]
    .map(
      (k) =>
        `<button style="background:${k}" data-x="${key}" data-v="${k === stock && key !== 'paint' ? '' : k}" aria-label="${t} ${k}" class="${k === cur ? 'on' : ''}"></button>`,
    )
    .join('') +
  (custom ? `<label class="own"><input type="color" data-x="${key}" value="${cur}">Any color</label>` : '') +
  '</div>';
function renderGarage() {
  const base = specOf(set.car),
    c = tuned(base),
    imp = isImp(c.id),
    m = mod(c.id);
  if (imp && !['cars', 'tune'].includes(G.gar)) G.gar = 'cars';
  const t = G.gar;
  G.pl = t === 'plate';
  $('gname').textContent = fullName(c);
  $('gtag').textContent = c.tag;
  $('gstats').innerHTML = statRows(c);
  $('tabs').innerHTML = Object.entries(TABS)
    .filter(([k]) => !imp || k === 'cars' || k === 'tune')
    .map(([k, n]) => `<button role="tab" aria-selected="${k === t}" data-g="${k}" class="${k === t ? 'on' : ''}">${n}</button>`)
    .join('');
  $('pl').hidden = t !== 'plate';
  $('gb').hidden = t === 'plate';
  $('greset').hidden = t === 'cars' || t === 'plate' || !(set.mods[c.id] || set.color[c.id] || ownOf(c.id)?.color);
  const top = $('gb').scrollTop;
  let h = '';
  if (t === 'cars' && owned())
    h =
      '<p class="tip">These are the cars you own. Race and Drag share them, with every part you fit.</p><div class="cars">' +
      lineup()
        .map(
          ({ key, own, c: k }) =>
            `<button data-c="${key}" class="${key === chosen() ? 'on' : ''}"><em style="background:${paintFor(k, own)}"></em><b>${esc(k.name)}</b><span>${Math.round(tuned(k, own).eng.kw * 1.341)} hp, ${ratingOf(k, own)}</span></button>`,
        )
        .join('') +
      '<button data-shop="dealer"><b>Buy a car</b><span>At the dealer</span></button></div>';
  else if (t === 'cars') {
    const card = (k) =>
        `<button data-c="${esc(k.id)}" class="${k.id === set.car ? 'on' : ''}"><em style="background:${set.color[k.id] || k.color || '#888'}"></em><b>${esc(k.name)}</b><span>${Math.round(tuned(k).eng.kw * 1.341)} hp</span></button>`,
      C = groups();
    const inCat = (k) => roster().filter((q) => groupOf(q) === k),
      add = '<button id="addb"><b>Add a car</b><span>Your own .glb model</span></button>';
    h =
      // a phone has no room for a button for each type
      PHONE
        ? `<div class="chips by"><select id="gcat" aria-label="Show">${[['', 'All cars'], ...Object.entries(C)]
            .map(([k, n]) => `<option value="${k}"${(G.cat || '') === k ? ' selected' : ''}>${n}</option>`)
            .join('')}</select></div>`
        : '<div class="chips">' +
          [['', 'All'], ...Object.entries(C)]
            .map(
              ([k, n]) =>
                `<button data-f="${k}" class="${(G.cat || '') === k ? 'on' : ''}" aria-pressed="${(G.cat || '') === k}">${n}</button>`,
            )
            .join('') +
          '</div>';
    for (const k in C)
      if (!G.cat || G.cat === k)
        h += `<h3>${C[k]}</h3><div class="cars">${inCat(k).map(card).join('')}${k === 'own' ? add : ''}</div>`;
    if (imp) h += '<div class="picks two"><button id="flip">Turn car around</button><button id="rm">Remove car</button></div>';
  }
  if (t === 'paint')
    h =
      dots('Color', 'paint', c.colors || [], paintFor(c), c.color, 1) +
      picks(
        'Finish',
        'fin',
        Object.entries(FINISH).map(([k, f]) => [k, f[0]]),
        m.fin || c.finish || 'gloss',
      );
  if (t === 'wheels')
    h =
      picks(
        'Style',
        'rim',
        [
          ...(RIM_LIST[c.rim] || RIM_MADE[c.rim] ? [] : [[c.rim, rimIcon('six') + 'Original']]),
          ...Object.entries(RIM_LIST).map(([k, n]) => [k, rimIcon(k) + n]),
          ...Object.entries(RIM_MADE).map(([k, n]) => [k, `<img alt="" src="${RIM_PICS[k]}">` + n]),
        ],
        m.rim || c.rim,
        'rims',
      ) +
      dots('Wheel color', 'rimC', RIMC, m.rimC || c.rimColor, c.rimColor, 1) +
      dots('Brake calipers', 'cal', CALC, m.cal || c.caliper || '#b31218', c.caliper || '#b31218');
  if (t === 'body')
    h =
      picks('Rear wing', 'wing', [...(WINGS[c.wing] ? [] : [[c.wing, 'Original']]), ...Object.entries(WINGS)], m.wing || c.wing) +
      picks(
        'Ride height',
        'ride',
        RIDE.map((q, i) => [i, q[0]]),
        m.ride || 0,
      ) +
      (c.hoodOpt
        ? picks(
            'Hood',
            'hood',
            [
              ['', 'Painted'],
              ['carbon', 'Carbon'],
            ],
            m.hood || '',
          )
        : '') +
      (c.targa || c.open
        ? picks(
            'Roof',
            'top',
            c.hardtop
              ? [
                  ['off', 'Off'],
                  ['', 'On'],
                ]
              : [
                  ['', 'Off'],
                  ['on', 'On'],
                ],
            m.top || '',
          )
        : '') +
      (c.pop
        ? picks(
            'Headlights',
            'pop',
            [
              ['', 'Auto'],
              ['up', 'Up'],
              ['down', 'Down'],
            ],
            m.pop || '',
          )
        : '') +
      picks(
        'Window tint',
        'tint',
        TINT.map((q, i) => [i, q[0]]),
        m.tint ?? 1,
      ) +
      picks(
        'Underglow',
        'neon',
        [['', 'Off'], ...Object.entries(NEON).map(([k, n]) => [k, `<em style="background:${k}"></em>${n}`])],
        m.neon || '',
      );
  if (t === 'cabin' && cache.get(c.id)?.u.K) {
    const k = cache.get(c.id).u.K,
      s0 = cache.get(c.id).u.K0;
    h =
      '<p class="tip">Drag the view to look around.</p>' +
      dots('Seats and doors', 'trim', TRIMC, m.trim || s0[0], s0[0], 1) +
      dots('Stitching', 'thread', THREADC, m.thread || s0[1], s0[1], 1) +
      (k.lum ? dots('Ambient light', 'lum', LUMC, m.lum || s0[2], s0[2], 1) : '');
  }
  if (t === 'tune' && owned()) {
    const own = ownOf(c.id);
    h =
      '<p class="tip">Parts work in both Race and Drag. On the road a bigger nitrous kit starts fuller and pushes harder.</p><ul class="fitted">' +
      partsFor(base)
        .map((k) => {
          const p = partOf(base, k);
          return `<li><span>${p.name}</span><b>${p.levels[own.parts[k] || 0].name}</b></li>`;
        })
        .join('') +
      '</ul><button class="cta" data-shop="parts">Buy parts</button>';
  } else if (t === 'tune')
    h =
      picks(
        c.eng.ev ? 'Motors' : 'Engine',
        'eng',
        STAGE.map((q, i) => [i, `${q}<small>${Math.round(base.eng.kw * stageK(base, i) * 1.341)} hp</small>`]),
        m.eng || 0,
      ) +
      picks(
        'Tires',
        'tyre',
        TYRE.map((q, i) => [i, `${q[0]}<small>${tyreG(base, i).toFixed(2)} g</small>`]),
        m.tyre || 0,
      );
  $('gb').innerHTML = h;
  $('gb').scrollTop = top;
  if (t === 'plate') plateList();
}
function garage(t) {
  const was = G.gar;
  G.gar = t;
  G.pl = t === 'plate';
  $('menu').classList.toggle('g', !!t);
  $('gar').hidden = !t;
  if (!t) {
    G.aim = null;
    if (was) renderMenu();
    return;
  }
  if (t === 'plate') $('plt').value = set.ptext || '';
  if (t === 'cabin' && was !== 'cabin') {
    G.ly = 0;
    G.lp = -0.12;
  }
  G.aim = AIM[t] || (was ? G.aim : AIM.paint);
  renderGarage();
  $('gb').scrollTop = 0;
}
function edit(k, v) {
  const id = set.car,
    c = specOf(id),
    a = cache.get(id);
  // a car still on its way to the turntable picks the change up when it is put together
  if (k === 'paint') {
    const own = ownOf(id);
    if (own) {
      own.color = v;
      D.save();
    } else set.color[id] = v;
    tint(id, v);
  } else {
    const m = (set.mods[id] = { ...mod(id) });
    if (['tint', 'ride', 'eng', 'tyre'].includes(k)) v = +v;
    m[k] = v;
    if (
      v === '' ||
      v === c[k === 'rimC' ? 'rimColor' : k === 'cal' ? 'caliper' : k] ||
      (v === 0 && k !== 'tint') ||
      (k === 'tint' && v === 1) ||
      (k === 'fin' && v === (c.finish || 'gloss'))
    )
      delete m[k];
    if (!Object.keys(m).length) delete set.mods[id];
    refit(a, c);
  }
  save();
  renderMenu();
}
function refit(a, c) {
  if (a && !a.u.imported) outfit(a.u, c);
  if (G.me.id === c.id) G.me.spec = tuned(c);
  glowUnder();
}
function stock() {
  const id = set.car,
    c = specOf(id);
  delete set.mods[id];
  delete set.color[id];
  const own = ownOf(id);
  if (own) {
    own.color = '';
    D.save();
  }
  tint(id, c.color);
  refit(cache.get(id), c);
  save();
  renderMenu();
}
function plateList() {
  const c = specOf(set.car);
  $('pll').innerHTML = [['auto', 'Car default'], ...Object.entries(PLATES).map(([k, p]) => [k, p.name])]
    .map(([k, n]) => {
      const st = k === 'auto' ? home(c) : k;
      return `<button data-p="${k}" class="${(PLATES[set.plate] ? set.plate : 'auto') === k ? 'on' : ''}"><img alt="" src="${drawPlate(st, set.ptext || (st === home(c) ? PT[c.id] : '')).toDataURL()}"><span>${n}</span></button>`;
    })
    .join('');
}
function redress() {
  const a = cache.get(set.car);
  if (a?.u.plates) dress(a.u, a.spec);
  save();
  renderMenu();
}
/* Full screen from a button, wherever the browser allows it: an iPhone does only from its home screen. */
const FULL = !!document.fullscreenEnabled;
async function phoneFull() {
  try {
    if (document.fullscreenElement) return await document.exitFullscreen();
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await screen.orientation?.lock?.('landscape');
  } catch {} // refused, or this phone cannot hold the picture sideways: the game goes on as it was
}
document.addEventListener('fullscreenchange', () => opts());
function opts() {
  const o = [
    ...(FULL ? [['full', 'Full screen', document.fullscreenElement ? 'On' : 'Off']] : []),
    ['cam', 'Camera', CAMS[set.cam]],
    ['driver', 'Driver', RACERS[set.driver]],
    ['manual', 'Gearbox', set.manual ? 'Manual' : 'Automatic'],
    ...(PHONE ? [['gas', 'Gas', set.gas === 'auto' ? 'Automatic' : 'Pedal']] : []),
    ['sling', 'Slingshot', set.sling === 'auto' ? 'Automatic' : PHONE ? 'Nitrous button' : 'Space'],
    ['mph', 'Speed', unit()],
    ['traffic', 'Traffic', set.traffic],
    ['quality', 'Graphics', set.quality],
    ['vol', 'Volume', Math.round(set.vol * 100) + '%'],
  ];
  document.body.classList.toggle('manual', set.manual);
  document.body.classList.toggle('autogas', set.gas === 'auto');
  document.querySelectorAll('.opts').forEach(
    (e) =>
      (e.innerHTML = o
        // traffic and the driver are chosen before a drive, so the pause menu leaves them out
        .filter((q) => (q[0] !== 'traffic' && q[0] !== 'driver') || e.closest('#setd'))
        // drag races are always manual, with a camera of their own
        .filter((q) => G.prev !== 'drag' || G.state !== 'pause' || ['mph', 'quality', 'vol', 'full'].includes(q[0]))
        .map((q) => `<button data-o="${q[0]}"><span>${q[1]}</span><b>${q[2]}</b></button>`)
        .join('')),
  );
}
function opt(k) {
  if (k === 'full') return PHONE ? phoneFull() : full();
  if (k === 'cam') set.cam = (set.cam + 1) % 4;
  if (k === 'manual') set.manual = !set.manual;
  if (k === 'sling') set.sling = set.sling === 'auto' ? 'space' : 'auto';
  if (k === 'gas') set.gas = set.gas === 'auto' ? 'pedal' : 'auto';
  if (k === 'mph') set.mph = !set.mph;
  if (k === 'driver') {
    const q = Object.keys(RACERS);
    ATWHEEL.id = set.driver = q[(q.indexOf(set.driver) + 1) % q.length];
    for (const a of cache.values()) if (a.u?.driver && !a.u.driver.userData.lite) seatDriver(a.u.driver, set.driver);
  }
  if (k === 'traffic') {
    const q = Object.keys(VOL);
    set.traffic = q[(q.indexOf(set.traffic) + 1) % q.length];
  }
  if (k === 'quality') {
    const q = Object.keys(Q);
    set.quality = q[(q.indexOf(set.quality) + 1) % q.length];
    set.locked = true;
    dyn = 1;
    resize();
  }
  if (k === 'vol') {
    set.vol = set.vol >= 0.99 ? 0 : Math.round((set.vol + 0.1) * 10) / 10;
    snd.volume(set.vol);
  }
  save();
  opts();
  if (G.state === 'menu') renderMenu();
}
/** The class a car leaves the factory in: what it sounds like does not change with its parts. */
const built = {};
function builtIn(id) {
  const c = CARS.find((q) => q.id === id);
  return c?.eng ? (built[id] ??= classOf(specsOf(newCar(id), c).pi)) : '';
}
/* ---- the turntable ---- */
/** The one place the menu shows a car. The camera, the lights and the underglow all look here. */
const drift = new Drift(matchMedia('(prefers-reduced-motion: reduce)').matches);
let revT = -1;
/** The car that has just taken its place gives two blips of throttle. */
function blip() {
  if (G.state !== 'menu' || !G.me.spec.eng) return;
  snd.start();
  const p = G.me;
  revT = -1;
  // the revs wait for the sound of this car to be ready
  snd.engine(p.spec, builtIn(p.spec.id), () => {
    if (G.state === 'menu' && G.me === p) revT = 0;
  });
}
/** A parked car with an engine breathes: thin smoke from each tailpipe, more of it while it revs. */
let puffT = 0;
const UP = new THREE.Vector3(0, 1, 0);
function idling(dt) {
  const p = G.me,
    X = SHOWROOM.exhaust,
    ex = p.spec.exhaust || [];
  if (p.spec.eng?.ev || !ex.length || p.u.imported || G.gar === 'cabin') return;
  puffT += dt * (revT >= 0 ? X.revRate : X.rate);
  p.g.updateWorldMatrix(true, false);
  p.g.getWorldQuaternion(tq);
  for (; puffT >= 1; puffT--) {
    const e = ex[(Math.random() * ex.length) | 0];
    p.g.localToWorld(twp.set(e[0], e[1], e[2] ?? p.hl + 0.02));
    twv
      .set(
        (Math.random() - 0.5) * 0.25,
        X.rise + Math.random() * 0.12,
        X.speed * (0.7 + Math.random() * 0.6) * (revT >= 0 ? 2.4 : 1),
      )
      // a side pipe blows sideways
      .applyAxisAngle(UP, e[2] === undefined ? 0 : (Math.sign(e[0]) * Math.PI) / 2)
      .applyQuaternion(tq);
    puff(twp, twv, X.strength, X.size * (0.8 + Math.random() * 0.6));
  }
}
const CarSpawnPoint = {
  get s() {
    return theme.show || 130;
  },
  lane: () => (theme.lanes > 3 ? 2 : 1),
};
function park(id) {
  clearCars();
  G.me = new Actor(id, CarSpawnPoint.s, CarSpawnPoint.lane());
  G.me.me = true;
  G.cars = [G.me];
  G.all = [G.me];
  if (!G.me.u.imported) {
    // plates and colours may have changed since a neighbour was built
    const c = specOf(id);
    tint(id, paintFor(c));
    dress(G.me.u, c);
    outfit(G.me.u, c);
  }
  glowUnder();
}
const frame = () => new Promise((r) => (document.hidden ? setTimeout(r, 4) : requestAnimationFrame(r)));
const SLICE = 5; // ms of building per frame
// cars being put together: until they are done neither they nor the body they are built from may be freed
const making = new Set();
/** Build a car a few milliseconds at a time, and hand it to the graphics card before anybody has to look at it. */
async function assemble(id) {
  if (cache.has(id) || imported.some((i) => i.spec.id === id)) return getCar(id);
  making.add(id);
  try {
    return await putTogether(id);
  } finally {
    making.delete(id);
  }
}
async function putTogether(id) {
  const c = specOf(id),
    it = carSteps(c, buildOpts(c));
  let r,
    t = performance.now();
  while (!(r = it.next()).done)
    if (performance.now() - t > SLICE) {
      await frame();
      t = performance.now();
    }
  // a race may have needed it in the meantime
  if (cache.has(id)) return cache.get(id);
  await frame();
  const a = keepCar(id, c, r.value, true),
    old = R.getRenderTarget();
  R.setRenderTarget(post.rt);
  const done = R.compileAsync(a.o, cam, scene);
  R.setRenderTarget(old);
  await done;
  const tex = new Set();
  a.o.traverse((m) => eachTexture(m, (q) => tex.add(q)));
  for (const q of tex) {
    if (!q.image || q.isRenderTargetTexture) continue;
    R.initTexture(q);
    await frame();
  }
  return a;
}
function eachTexture(m, f) {
  for (const q of [m.material].flat()) if (q) for (const k in q) if (q[k]?.isTexture) f(q[k]);
}
/** Give back a car's memory: everything it uses that no other car still in memory does. */
function release(ck, wanted = []) {
  const a = cache.get(ck);
  if (!a || a.u.imported) return;
  if (neon.parent === a.o) neon.removeFromParent();
  drop(ck);
  const used = new Set(),
    all = (o, f) =>
      o.traverse((m) => {
        if (!m.isMesh) return;
        f(m.geometry);
        for (const q of [m.material].flat()) f(q);
        eachTexture(m, f);
      });
  for (const b of cache.values()) all(b.o, (q) => used.add(q));
  all(a.o, (q) => used.has(q) || (used.add(q), q.dispose()));
  const id = a.spec.id;
  if (a.spec.scan && !making.has(id) && !wanted.includes(id) && !cache.has(id) && !cache.has(id + '*')) freeScan(a.spec.scan);
}
function prune(keep) {
  const ids = keep.map((k) => k.replace('*', ''));
  for (const k of [...cache.keys()]) if (!keep.includes(k) && !making.has(k)) release(k, ids);
}
/** How the garage divides its list: by type of car. Cars brought in stand on their own. */
const groups = () => ({ ...CATS, own: 'Your own' }),
  groupOf = (c) => (isImp(c.id) ? 'own' : c.cat);
/** The cars in the order the garage lists them: what left and right step through. */
function browse() {
  const k = (q) => groupOf(q.c),
    all = lineup(),
    l = owned() ? all : Object.keys(groups()).flatMap((t) => all.filter((q) => k(q) === t)),
    f = G.gar
      ? G.cat && !owned()
        ? l.filter((q) => k(q) === G.cat)
        : l
      : G.cls
        ? l.filter((q) => classOf(ratingOf(q.c, q.own)) === G.cls)
        : l;
  return f.some((q) => q.key === chosen()) ? f : l;
}
const loader = new CarLoader({
  read: async (id) => {
    if ((await needScans(scansOf([id]))).length) throw Error('no bodywork');
  },
  build: assemble,
  show: (id) => {
    if (G.state !== 'menu' || D.open) return;
    park(id);
    renderMenu();
    if (!document.hidden) blip();
  },
  free: (id) => release(id),
  // a phone has little memory to spare: only the car on show is kept there
  order: PHONE ? () => [] : () => [...new Set(browse().map((q) => q.c.id))],
  idle: () => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(r, { timeout: 600 }) : setTimeout(r, 120))),
  onState: (s, id) => {
    const on = s === 'waiting' || s === 'loading';
    $('tload').textContent = on
      ? `Loading ${specOf(id).name}`
      : s === 'failed'
        ? `The ${specOf(id).name} could not be loaded`
        : '';
    $('tload').classList.toggle('on', on);
    if (s === 'failed') {
      set.car = loader.shown;
      if (owned()) D.own().choose(ownOf(set.car)?.uid);
      else set.free = set.car;
      save();
      renderMenu();
    }
  },
});
/** Choose a car. Its name and figures change at once; the car itself follows as soon as it is ready. */
function pick(key) {
  if (owned()) {
    D.own().choose(key);
    D.save();
  } else set.free = key;
  const id = menuCar();
  save();
  renderMenu();
  if (G.gar === 'cars')
    setTimeout(() => document.querySelector('.cars .on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  bring(id);
}
// the same model again, in other paint or with other parts, only has to be put down afresh
const bring = (id) => (loader.want === id && loader.shown === id ? park(id) : loader.select(id));
const turn = (d) => {
  const o = browse().map((q) => q.key),
    n = o.length;
  pick(o[(o.indexOf(chosen()) + d + n) % n]);
};
/* ---- every car at a glance ---- */
const drove = (id) => {
  set.used[id] = Date.now();
  save();
};
const PI = new Map();
/** The performance rating drag mode uses, for the car as it stands in the garage. */
function ratingOf(c, own = ownOf(c.id)) {
  if (own) return specsOf(own, c).pi;
  const t = tuned(c),
    k = [c.id, t.eng.kw, t.grip].join();
  if (!PI.has(k)) {
    let v = 0;
    try {
      v = specsOf(newCar(c.id), t).pi;
    } catch {}
    PI.set(k, Number.isFinite(v) ? v : 0);
  }
  return PI.get(k);
}
const shots = {}; // pictures of the player's own models, taken when they are first on show
const grid = createGrid($('all'), {
  thumb: (q) => THUMBS[q.id] || shots[q.id] || '',
  cats: () => ({ ...CATS, own: 'Your own' }),
  phone: PHONE,
});
const allCars = () =>
  lineup().map(({ key, own, c }) => ({
    key,
    id: c.id,
    brand: c.brand,
    name: c.name,
    tag: c.tag,
    pi: ratingOf(c, own),
    cat: isImp(c.id) ? 'own' : c.cat,
    sub: `${c.brand ? c.brand + ', ' : ''}${Math.round(tuned(c, own).eng.kw * 1.341)} hp, ${driveOf(c)}`,
    used: set.used[c.id] || 0,
  }));
const openGrid = () => {
  if (isImp(set.car) && G.me.id === set.car) shots[set.car] ??= portrait(G.me.o);
  grid.show(allCars(), { title: owned() ? 'Your cars' : 'All cars', current: chosen(), onPick: (q) => pick(q.key) });
};
/** A small picture of a car from the front corner, on nothing. */
function portrait(o, W = 284, H = 150, S = 3) {
  const sc = new THREE.Scene(),
    pc = new THREE.PerspectiveCamera(20, W / H, 0.1, 60),
    rt = new THREE.WebGLRenderTarget(W * S, H * S, { type: THREE.FloatType }),
    px = new Float32Array(W * S * H * S * 4),
    back = [
      o.parent,
      o.position.clone(),
      o.rotation.clone(),
      R.getRenderTarget(),
      R.getClearColor(new THREE.Color()),
      R.getClearAlpha(),
    ];
  sc.environment = scene.environment;
  sc.environmentIntensity = 1.5;
  const sun = new THREE.DirectionalLight(0xfff4e6, 2.6);
  sun.position.set(-4, 6, -5);
  sc.add(sun, new THREE.HemisphereLight(0xe8eeff, 0x55534f, 2.2));
  o.position.set(0, 0, 0);
  o.rotation.set(0, 0, 0);
  sc.add(o);
  pc.position.set(-10.5, 3.1, -10.2);
  pc.lookAt(0, 0.56, 0);
  pc.updateMatrixWorld();
  sc.updateMatrixWorld(true);
  // fill the frame: measure the car as this camera sees it, then centre and scale the picture to match
  const lo = new THREE.Vector2(9, 9),
    hi = new THREE.Vector2(-9, -9),
    v = new THREE.Vector3();
  o.traverseVisible((m) => {
    const p = m.isMesh && m !== neon && m.material.colorWrite && m.geometry.attributes.position;
    for (let i = 0; p && i < p.count; i += 7) {
      v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).project(pc);
      if (!Number.isFinite(v.x + v.y)) continue; // one bad point would blank the whole picture
      lo.min(v);
      hi.max(v);
    }
  });
  const k = Math.min(1.88 / (hi.x - lo.x), 1.84 / (hi.y - lo.y));
  pc.projectionMatrix
    .premultiply(new THREE.Matrix4().makeTranslation(-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, 0))
    .premultiply(new THREE.Matrix4().makeScale(k, k, 1));
  R.setClearColor(0, 0);
  R.setRenderTarget(rt);
  R.clear();
  R.render(sc, pc);
  R.readRenderTargetPixels(rt, 0, 0, W * S, H * S, px);
  R.setRenderTarget(back[3]);
  R.setClearColor(back[4], back[5]);
  rt.dispose();
  back[0]?.add(o);
  o.position.copy(back[1]);
  o.rotation.copy(back[2]);
  const cv = document.createElement('canvas'),
    g = cv.getContext('2d'),
    im = g.createImageData(W, H),
    curve = (v) => 255 * ((v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14)) ** (1 / 2.2);
  cv.width = W;
  cv.height = H;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const s = [0, 0, 0, 0];
      for (let j = 0; j < S; j++)
        for (let i = 0; i < S; i++) {
          const p = (((H - 1 - y) * S + j) * W * S + x * S + i) * 4,
            a = Math.min(1, px[p + 3]);
          for (let k = 0; k < 3; k++) s[k] += Math.min(px[p + k], 8) * a;
          s[3] += a;
        }
      const p = (y * W + x) * 4;
      for (let k = 0; k < 3; k++) im.data[p + k] = s[3] ? curve(Math.max(0, s[k] / s[3])) : 0;
      im.data[p + 3] = (s[3] / S / S) * 255;
    }
  g.putImageData(im, 0, 0);
  return cv.toDataURL('image/webp', 0.86);
}
// Stored bodies are read only when a car that wears them is first built, behind a preview of the map
const scansOf = (ids) => [
  ...ids.map((i) => specOf(i).scan).filter(Boolean),
  ...(ids.some((i) => RIM_MADE[mod(i).rim]) ? ['rims'] : []),
  ...Object.keys(RACERS),
];
async function ready(ids) {
  const failed = await needScans(scansOf(ids), (n, t) => loadNote(`Loading cars  ${n} / ${t}`, n / t));
  if (failed.length) {
    // without its bodywork a car cannot be built: leave it out rather than stop the game
    for (let i = CARS.length; i--;) if (failed.includes(CARS[i].scan)) CARS.splice(i, 1);
    set.car = specOf(set.car).id;
  }
}
const loadNote = (m, f) => {
  $('lmsg').textContent = m;
  $('lbar').style.width = ((f * 100) | 0) + '%';
};
const PREV = {
  sunset: ['#2b1020', '#e0703a'],
  midnight: ['#060a18', '#4f6cff'],
  canyon: ['#2a150b', '#e09a4a'],
  touge: ['#08140e', '#5fae6a'],
  gyaku: ['#140910', '#ff4a6a'],
  tropic: ['#05222a', '#3fd0c0'],
  golden: ['#12202c', '#ff6a45'],
  split: ['#05080f', '#35b6ff'],
  tsuzura: ['#1a0c10', '#ff5a3c'],
  strip: ['#1d1420', '#ff9a4a'],
  flare: ['#04120a', '#2fe070'],
};
// the loading screen is a picture of the road ahead: its whole course, start to finish, over the track's colours
function showLoad(msg = 'Loading', id = set.track) {
  const t = THEMES[id] || THEMES.sunset,
    cv = $('lmap');
  loadNote(msg, 0);
  if (cv.dataset.t === id) return;
  cv.dataset.t = id;
  $('lname').textContent = t.name;
  $('ldesc').textContent = t.hidden ? t.desc : `${t.desc}  ·  ${t.km} km  ·  ${t.lanes} lanes`;
  const [bg, ac] = PREV[id] || PREV.sunset,
    W = cv.width,
    H = cv.height,
    g = cv.getContext('2d'),
    pts = [];
  let h = 0,
    x = 0,
    y = 0;
  for (let s = 0; s <= t.km * 1000; s += 8) {
    h = 0;
    if (t.course) h = layOut(t.course).h[Math.round(s / DS) % layOut(t.course).n];
    else for (const [a, l, p] of t.curves) h += a * Math.sin(s / l + p);
    x += Math.sin(h) * 8;
    y -= Math.cos(h) * 8;
    pts.push([x, y]);
  }
  // sky and ground in the track's colours
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#050507');
  sky.addColorStop(0.36, bg);
  sky.addColorStop(0.5, ac);
  sky.addColorStop(0.505, '#0b0b0d');
  sky.addColorStop(1, '#050506');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  const hz = H * 0.5,
    sun = g.createRadialGradient(W * 0.56, hz, 0, W * 0.56, hz, H * 0.32);
  sun.addColorStop(0, t.night ? '#ffffff55' : ac + 'cc');
  sun.addColorStop(1, ac + '00');
  g.fillStyle = sun;
  g.fillRect(0, 0, W, hz);
  // a low skyline of hills along the horizon
  g.fillStyle = '#0b0b0d';
  g.beginPath();
  g.moveTo(0, hz);
  for (let x = 0; x <= W; x += 24) g.lineTo(x, hz - 18 - 26 * Math.abs(Math.sin(x * 0.004 + 1) * Math.sin(x * 0.011)));
  g.lineTo(W, hz);
  g.fill();
  g.strokeStyle = ac + '22';
  g.lineWidth = 1;
  for (let d = 2; d < 400; d *= 1.35) {
    const y = hz + (3 * H * 0.9) / (d + 4);
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(W, y);
    g.stroke();
  }
  for (let l = -300; l <= 300; l += 20) {
    g.beginPath();
    g.moveTo(W * 0.56, hz);
    g.lineTo(W * 0.56 + l * H * 0.45, H * 2);
    g.stroke();
  }
  // the first stretch of road, seen from just above it: bends drawn wider than life so they read
  const fwd = pts[60],
    a = Math.atan2(fwd[0], -fwd[1]),
    ca = Math.cos(a),
    sa = Math.sin(a),
    F = H * 0.9,
    road = [[0, 0], ...pts.slice(0, 300)].map(([px, py]) => [(px * ca + py * sa) * 1.6, -py * ca + px * sa]),
    proj = ([l, d], o = 0) => [W * 0.56 + ((l + o) * F) / (d + 2.5), hz + (3 * F) / (d + 2.5)];
  for (let i = road.length - 1; i > 0; i--) {
    const p = road[i],
      q = road[i - 1],
      [ax, ay] = proj(p, -7),
      [bx] = proj(p, 7),
      [cx, cy] = proj(q, 7),
      [dx] = proj(q, -7);
    g.fillStyle = i % 2 ? '#17171b' : '#1b1b20';
    g.beginPath();
    g.moveTo(ax, ay);
    g.lineTo(bx, ay);
    g.lineTo(cx, cy);
    g.lineTo(dx, cy);
    g.fill();
    for (const o of [-7, 7]) {
      g.strokeStyle = ac;
      g.lineWidth = Math.max(1, (0.35 * F) / (p[1] + 4));
      g.beginPath();
      g.moveTo(...proj(p, o));
      g.lineTo(...proj(q, o));
      g.stroke();
    }
    if (i % 4 < 2) {
      g.strokeStyle = '#ffffffcc';
      g.lineWidth = Math.max(1, (0.18 * F) / (p[1] + 4));
      g.beginPath();
      g.moveTo(...proj(p));
      g.lineTo(...proj(q));
      g.stroke();
    }
  }
  // and the whole course as a small map
  const xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1]),
    x0 = Math.min(...xs),
    y0 = Math.min(...ys),
    bw = W * 0.12,
    bh = H * 0.36,
    k = Math.min(bw / (Math.max(...xs) - x0 || 1), bh / (Math.max(...ys) - y0 || 1)),
    ox = W * 0.9 - ((Math.max(...xs) - x0) * k) / 2,
    oy = H * 0.08,
    at = ([px, py]) => [ox + (px - x0) * k, oy + (py - y0) * k];
  g.fillStyle = 'rgba(5,5,6,0.55)';
  g.fillRect(W * 0.9 - bw / 2 - 30, oy - 30, bw + 60, bh + 60);
  g.lineJoin = g.lineCap = 'round';
  for (const [w, c] of [
    [8, ac + '66'],
    [3, '#fff'],
  ]) {
    g.lineWidth = w;
    g.strokeStyle = c;
    g.beginPath();
    pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...at(p)));
    g.stroke();
  }
  for (const [p, c] of [
    [pts[pts.length - 1], '#fff'],
    [pts[0], ac],
  ]) {
    g.fillStyle = c;
    g.beginPath();
    g.arc(...at(p), 9, 0, TAU);
    g.fill();
  }
  // text side kept dark enough to read
  const sh = g.createLinearGradient(0, 0, W * 0.45, 0);
  sh.addColorStop(0, 'rgba(0,0,0,0.65)');
  sh.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = sh;
  g.fillRect(0, 0, W * 0.45, H);
}
function busy(fn, ids = [menuCar()], id = set.track) {
  showLoad('Loading', id);
  $('load').hidden = false;
  setTimeout(async () => {
    try {
      await ready(ids);
      fn();
    } finally {
      $('load').hidden = true;
    }
  }, 30);
}
const quiet = () => snd.update({ on: false, rpm: 900, red: 8000, load: 0, boost: 0, v: 0, skid: 0, nos: 0 });
function results() {
  G.state = 'results';
  const p = G.me,
    race = set.mode === 'race';
  let pay = null;
  if (race) {
    const b = set.best[set.track];
    if (!b || p.fin < b) set.best[set.track] = p.fin;
    save();
  }
  const rest = G.cars.filter((a) => !a.fin).sort((a, b) => b.s - a.s),
    all = [...(G.done || []), ...rest],
    pl = all.indexOf(p) + 1;
  let cup = null;
  if (race) {
    if (G.cup) cup = cupScore(all.map((a) => (a === p ? -1 : a.n)));
    pay = D.own().earn(
      cup ? 0 : G.prizes[pl - 1] || 0,
      Math.round(xpFor(true, { finished: true, perfect: 0, top: myPi() }) * ROAD.xp[pl - 1]),
    );
    D.save();
    // a cup's prize may have brought a level of its own
    if (cup?.bonus) pay.bonus += cup.bonus;
  }
  $('rt').textContent = cup?.over
    ? `${cupOf(G.cup.id).name}: ${ord(cup.place)}`
    : race
      ? pl === 1
        ? 'You won'
        : 'You finished ' + ord(pl)
      : 'Cruise over';
  $('rl').innerHTML = race
    ? all
        .map(
          (a, i) =>
            `<li class="${a === p ? 'me' : ''}"><b>${i + 1}</b><span>${a === p ? 'You' : esc(a.who)}, ${esc(a.spec.name)}</span><i>${a.fin ? fmt(a.fin) : '+' + Math.round(world.finish - a.s) + ' m'}${cup ? ` <em>${(a === p ? G.cup.me : G.cup.rivals[a.n]).pts} pts</em>` : ''}</i></li>`,
        )
        .join('')
    : '';
  $('rs').innerHTML = [
    ...(race
      ? [
          cup
            ? cup.over
              ? ['Cup prize', '+' + money(cup.prize)]
              : [`Points, ${ord(cup.place)} in the cup`, '+' + cup.gained]
            : G.stake
              ? pay.cash
                ? [`From the ${money(potOf(G.stake, G.cars.length))} pot`, '+' + money(pay.cash)]
                : ['Bet lost', '−' + money(G.stake)]
              : ['Prize', '+' + money(pay.cash)],
          [pay.bonus ? `XP, and ${money(pay.bonus)} for level ${pay.level}` : 'XP', '+' + pay.xp],
        ]
      : [['Earned', '+' + money(G.earned)]]),
    ['Top speed', spd(G.top) + ' ' + unit()],
    ['Near misses', G.near],
    ['Oncoming cars passed', G.opAll],
    ['Contacts', G.hits],
    ...(race ? [] : [['Score', Math.round(G.score).toLocaleString()]]),
  ]
    .map((r) => `<li><span>${r[0]}</span><b>${r[1]}</b></li>`)
    .join('');
  $('again').hidden = !!cup?.over;
  $('rg').hidden = !race || !!cup;
  if (race && !cup) $('rg').innerHTML = `<i>Next rivals</i>${fieldRow()}`;
  $('again').textContent = cup
    ? `Race ${G.cup.race + 1} of ${cupOf(G.cup.id).tracks.length}`
    : stakeNow()
      ? `Go again for ${money(stakeNow())}`
      : 'Go again';
  setUI('results');
  quiet();
}
function pause(on) {
  if (on && (G.state === 'race' || G.state === 'count' || G.state === 'drag')) {
    G.prev = G.state;
    $('restart').hidden = G.state === 'drag' || !!G.cup;
    $('plose').hidden = G.state !== 'drag' && !G.stake && !G.cup;
    $('plose').textContent =
      G.state === 'drag'
        ? 'Leaving now counts as a loss, and you lose the stake.'
        : G.cup
          ? 'Leaving now gives you no points for this race.'
          : `Leaving or restarting loses your ${money(G.stake || 0)} stake.`;
    G.state = 'pause';
    opts();
    setUI('pause');
    quiet();
  } else if (!on && G.state === 'pause') {
    G.state = G.prev;
    post.has = false;
    setUI(G.state === 'drag' ? 'drag' : 'hud');
  }
}

/* ================= drag mode ================= */
// how long after the frame on screen an input came, in seconds
function late(e) {
  return clamp((e.timeStamp - last) / 1000, 0, 0.05);
}
const D = createDrag({
  scene,
  cam,
  G,
  set,
  key,
  snd,
  puff,
  renderer: R,
  phone: PHONE,
  late,
  camKeep,
  builtIn,
  tint,
  tint1,
  busy,
  toMenu,
  setUI,
  clearCars,
  clearTyres,
  drove,
  loadTrack,
  themes: THEMES,
  laneX,
  track: () => track,
  world: () => world,
  edge: () => world.L,
  // read and build a car a little at a time, behind whatever is on show
  stage: async (id) => {
    if ((await needScans(scansOf([id]))).length) throw Error('no bodywork');
    await assemble(id);
  },
  prune,
  blip,
  actor: (id, s, lane, lite) => new Actor(id, s, lane, lite),
  noTraffic: () => (traffic = []),
  // the picture jumped: forget the last frame so it does not smear
  fresh: () => (post.has = false),
  quiet,
});

/* ================= imported cars ================= */
const CRED = [
  [
    /mclaren|p1/i,
    {
      name: 'McLaren P1',
      tag: 'Imported model',
      base: 'vortex',
      color: '#e0a400',
      credit: 'Model: "Mclaren P1 | www.vecarz.com" by vecarz, CC BY 4.0',
    },
  ],
  [
    /supra/i,
    {
      name: 'Toyota GR Supra',
      tag: 'Imported model',
      base: 'akuma',
      color: '#b0101a',
      credit: 'Model: "Toyota GR Supra" by thelightning, CC BY 4.0',
    },
  ],
];
const db = () =>
  new Promise((y, n) => {
    const r = indexedDB.open('kaido-cars', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('c', { keyPath: 'id' });
    r.onsuccess = () => y(r.result);
    r.onerror = () => n(r.error);
  });
const dbo = async (m, f) => {
  const d = await db();
  return new Promise((y, n) => {
    const t = d.transaction('c', m),
      q = f(t.objectStore('c'));
    t.oncomplete = () => y(q.result);
    t.onerror = () => n(t.error);
  });
};
async function addGlb(buf, name, rec) {
  const cib = window.createImageBitmap;
  window.createImageBitmap = undefined;
  let pr;
  try {
    pr = new GLTFLoader().parseAsync(buf.slice(0), '');
  } finally {
    window.createImageBitmap = cib;
  }
  const gl = await pr;
  const h = CRED.find((c) => c[0].test(name))?.[1],
    b = CARS.find((c) => c.id === (h?.base || 'akuma')),
    id = rec?.id || 'x' + Date.now().toString(36);
  const spec = {
    ...b,
    cat: 'own',
    id,
    name:
      h?.name ||
      name
        .replace(/\.glb$/i, '')
        .replace(/[_-]+/g, ' ')
        .slice(0, 28),
    tag: h?.tag || 'Imported model',
    color: h?.color || '#8a9096',
    colors: [],
    credit: h?.credit,
    flip: rec?.flip || false,
    exhaust: [],
  };
  imported.push({ spec, root: gl.scene, buf, file: name });
  if (!rec) await dbo('readwrite', (s) => s.put({ id, name, buf, flip: false })).catch(() => {});
  return id;
}
async function onFile(f) {
  const m = $('amsg');
  if (!f) return;
  if (!/\.glb$/i.test(f.name)) {
    m.textContent = 'That file is not a .glb. On Sketchfab, choose the GLB format when you download.';
    return;
  }
  m.textContent = 'Loading ' + f.name + '…';
  try {
    const id = await addGlb(await f.arrayBuffer(), f.name);
    m.textContent = '';
    setUI('menu');
    // the player's own models are for cruise
    set.mode = 'cruise';
    pick(id);
  } catch (e) {
    m.textContent = 'That model could not be read: ' + e.message;
  }
}

/* ================= input ================= */
const drag = { on: false, id: 0 };
$('plt').addEventListener('input', (e) => {
  const v = cleanText(e.target.value);
  if (v !== e.target.value) e.target.value = v;
  set.ptext = v.trim();
  redress();
});
const keydown = (e) => {
  const k = e.code,
    s = G.state;
  if (grid.open) return grid.key(e);
  if (e.target.tagName === 'SELECT') return;
  if (e.target.tagName === 'INPUT') {
    if (k === 'Enter' || k === 'Escape') e.target.blur();
    return;
  }
  if (D.open && s === 'menu') {
    if (k === 'Escape') busy(toMenu);
    return;
  }
  if (s === 'menu' && !$('menu').hidden && sheetOpen()) {
    if (k === 'Escape') sheet(null);
    return;
  }
  if (G.gar && s === 'menu' && k === 'Escape' && !popup()) {
    garage(null);
    return;
  }
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(k)) e.preventDefault();
  if (e.ctrlKey && /^Key[ASDERPCHMQFGN]$/.test(k) && (s === 'race' || s === 'count' || s === 'drag')) e.preventDefault();
  // holding left or right runs through the garage
  if (e.repeat && !(s === 'menu' && !popup() && /^(Arrow(Left|Right)|Key[AD])$/.test(k))) return;
  key[k] = true;
  if (s === 'menu' && !popup()) {
    if (k === 'ArrowRight' || k === 'KeyD') turn(1);
    if (k === 'ArrowLeft' || k === 'KeyA') turn(-1);
    if (k === 'KeyV') {
      e.preventDefault();
      openGrid();
    }
    if (k === 'KeyG') garage(G.gar ? null : 'cars');
    if (k === 'Enter' && !G.gar) {
      e.preventDefault();
      go();
    }
    return;
  }
  if (popup() && k === 'Escape') {
    setUI('menu');
    return;
  }
  if (k === 'Escape' || k === 'KeyP') {
    pause(s !== 'pause');
    return;
  }
  if (s === 'drag') {
    D.keydown(k, late(e));
    if (k === 'KeyM') snd.volume(snd.vol ? 0 : set.vol || 0.7);
    if (k === 'KeyF') full();
    return;
  }
  if (s === 'race' || s === 'count') {
    if (k === 'KeyA' || k === 'ArrowLeft') steer(-1);
    if (k === 'KeyD' || k === 'ArrowRight') steer(1);
    if (k === 'KeyC') {
      set.cam = (set.cam + 1) % 4;
      save();
      camS.init = false;
      post.has = false;
      toast(CAMS[set.cam]);
    }
    if (k === 'KeyH') {
      set.hud = !set.hud;
      $('hud').classList.toggle('off', !set.hud);
    }
    if (k === 'KeyM') {
      snd.volume(snd.vol ? 0 : set.vol || 0.7);
    }
    if (k === 'ShiftLeft' || k === 'ShiftRight') paddle(1);
    if (k === 'ControlLeft' || k === 'ControlRight' || k === 'KeyQ') paddle(-1);
    if (k === 'KeyE') honk();
    if (k === 'KeyF') full();
  }
  if (s === 'results' && k === 'Enter') {
    e.preventDefault();
    go();
  }
};
addEventListener('keydown', keydown);
// Ctrl is a driving key, and Ctrl+W closes a tab: ask first mid-race, and capture the keys in full screen
addEventListener('beforeunload', (e) => {
  if (G.state === 'race' || G.state === 'count' || G.state === 'drag') {
    e.preventDefault();
    e.returnValue = '';
  }
});
async function full() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else {
      await document.documentElement.requestFullscreen();
      await navigator.keyboard?.lock?.(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyR', 'KeyQ']);
    }
  } catch {
    toast('Full screen is blocked here. Press F11');
  }
}
const keyup = (e) => {
  key[e.code] = false;
  if (G.state === 'drag') D.keyup(e.code, late(e));
};
addEventListener('keyup', keyup);
const away = () => {
  for (const k in key) key[k] = false;
  D.release();
  pad?.release();
  pause(true);
};
addEventListener('blur', away);
addEventListener('resize', resize);
for (const id of ['menu', 'lobby'])
  $(id).addEventListener('pointerdown', (e) => {
    if (e.target.closest('button,a,input,select,#gar,#lobp,#lbuy,.glass')) return;
    drag.on = true;
    drag.id = e.pointerId;
    G.aim = null;
    drag.x = e.clientX;
    drag.y = e.clientY;
  });
// on the road, holding a mouse button and dragging looks around; letting go eases the view back
addEventListener('pointerdown', (e) => {
  if (G.state === 'menu' || e.target.closest('button,a,input,#pause,#res,#gar,#tp')) return;
  drag.look = true;
  drag.id = e.pointerId;
  drag.x = e.clientX;
  drag.y = e.clientY;
});
for (const t of ['pointerup', 'pointercancel'])
  addEventListener(t, (e) => {
    if (e.pointerId === drag.id) drag.on = drag.look = false;
  });
addEventListener('pointermove', (e) => {
  // with several fingers down, only the one that began the drag turns the view
  if (e.pointerId !== drag.id) return;
  if (drag.look) {
    G.fy = clamp((G.fy || 0) - (e.clientX - drag.x) * 0.005, -Math.PI, Math.PI);
    G.fp = clamp((G.fp || 0) + (e.clientY - drag.y) * 0.004, -0.5, 0.7);
    drag.x = e.clientX;
    drag.y = e.clientY;
    return;
  }
  if (!drag.on) return;
  if (G.gar === 'cabin') {
    G.ly = clamp((G.ly || 0) + (e.clientX - drag.x) * 0.0045, -2.4, 2.4);
    G.lp = clamp((G.lp ?? -0.12) + (e.clientY - drag.y) * 0.0035, -1, 0.6);
    drag.x = e.clientX;
    drag.y = e.clientY;
    return;
  }
  G.orbit -= (e.clientX - drag.x) * 0.006;
  G.oh = clamp((G.oh ?? 1.15) + (e.clientY - drag.y) * 0.006, 0.35, 3);
  drag.x = e.clientX;
  drag.y = e.clientY;
});
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  b.blur();
  const d = b.dataset;
  if (D.click(b)) return;
  if (d.c) pick(d.c);
  else if (d.t) {
    sheet(null);
    if (set.track === d.t) return;
    set.track = d.t;
    save();
    busy(toMenu);
  } else if (d.m) {
    set.mode = d.m;
    G.cls = '';
    const id = menuCar();
    save();
    if (cupTrack()) busy(toMenu);
    else {
      renderMenu();
      bring(id);
    }
  } else if (d.rt || d.rb || d.rc) {
    if (d.rt) set.rtype = d.rt;
    else if (d.rc) set.rcup = d.rc;
    else set.rbet = +d.rb;
    G.cupSays = '';
    save();
    if (cupTrack()) busy(toMenu);
    else renderMenu();
  } else if (b.id === 'fieldb') {
    renderField();
    sheet('fsheet');
  } else if (b.id === 'fquit') {
    // asks once more on the button itself
    if (b.textContent === 'Leave cup') b.textContent = 'Leave and lose your points?';
    else {
      D.own().cup = null;
      D.save();
      sheet(null);
      renderMenu();
    }
  } else if (d.shop) D.openLobby(d.shop);
  else if (d.g) garage(d.g);
  else if (d.f !== undefined) {
    G.cat = d.f;
    renderGarage();
    $('gb').scrollTop = 0;
  } else if (d.x) edit(d.x, d.v);
  else if (d.o) opt(d.o);
  else if (d.p) {
    set.plate = d.p;
    redress();
  } else if (b.dataset.turn) turn(+b.dataset.turn);
  else if (b.id === 'tall') openGrid();
  else if (b.id === 'fullb') phoneFull();
  else if (b.id === 'tcard') sheet('tsheet');
  else if (b.id === 'setb') sheet('setd');
  else if (b.classList.contains('shut')) sheet(null);
  else if (b.id === 'garb') garage('cars');
  else if (b.id === 'gdone') garage(null);
  else if (b.id === 'greset') stock();
  else if (b.id === 'go' || b.id === 'again' || b.id === 'restart') go();
  else if (b.id === 'resume') pause(false);
  else if (b.classList.contains('garage')) busy(toMenu);
  else if (b.id === 'addb') {
    $('amsg').textContent = '';
    $('add').hidden = false;
  } else if (b.id === 'credb') {
    credits();
    $('cred').hidden = false;
  } else if (b.id === 'aclose' || b.id === 'cclose') setUI('menu');
  else if (b.id === 'afile') $('file').click();
  else if (b.id === 'flip' || b.id === 'rm') {
    const im = imported.find((i) => i.spec.id === set.car);
    drop(set.car);
    loader.forget(set.car);
    if (b.id === 'rm') {
      imported.splice(imported.indexOf(im), 1);
      dbo('readwrite', (s) => s.delete(im.spec.id)).catch(() => {});
      pick('raijin');
    } else {
      im.spec.flip = !im.spec.flip;
      im.root.removeFromParent();
      dbo('readwrite', (s) => s.put({ id: im.spec.id, name: im.file, buf: im.buf, flip: im.spec.flip })).catch(() => {});
      pick(set.car);
    }
  }
});
$('veil').addEventListener('click', () => sheet(null));
$('tcls').addEventListener('change', (e) => {
  G.cls = e.target.value;
  e.target.blur();
  const o = browse();
  if (G.cls && classOf(ratingOf(specOf(set.car))) !== G.cls) {
    const l = lineup().filter((q) => classOf(ratingOf(q.c, q.own)) === G.cls),
      first = Object.keys(CATS).flatMap((k) => l.filter((q) => q.c.cat === k))[0] || l[0];
    if (first) pick(first.key);
  } else if (o.length) renderMenu();
});
$('lobby').addEventListener('input', D.input);
// the color well updates the car live; the panel redraws once the picker closes
$('gar').addEventListener('input', (e) => {
  const k = e.target.dataset?.x;
  if (k === 'paint') tint(set.car, e.target.value);
});
$('gar').addEventListener('change', (e) => {
  if (e.target.id === 'gcat') {
    G.cat = e.target.value;
    renderGarage();
    $('gb').scrollTop = 0;
    return;
  }
  const k = e.target.dataset?.x;
  if (k) {
    e.target.blur();
    edit(k, e.target.value);
  }
});
$('file').addEventListener('change', (e) => {
  onFile(e.target.files[0]);
  e.target.value = '';
});
for (const t of ['dragover', 'drop'])
  addEventListener(t, (e) => {
    e.preventDefault();
    if (t === 'drop' && G.state === 'menu') {
      $('add').hidden = false;
      onFile(e.dataTransfer.files[0]);
    }
  });

/* ================= phone ================= */
if (PHONE) {
  $('fullb').hidden = !FULL;
  if (/Android/.test(navigator.userAgent))
    $('uptip').textContent = 'If the picture does not turn, switch on Auto rotate in Quick settings.';
  if (FULL) $('upios').hidden = true;
  const as = (code) => ({ code, target: document.body, timeStamp: performance.now(), preventDefault() {} });
  pad = createPad(
    $('stage'),
    (k) => keydown(as(k)),
    (k) => keyup(as(k)),
  );
  settle({ resize, sound: () => snd.start(), hide: away });
  // Safari may take the graphics back while the game is out of sight: start again rather than show a dead picture
  cv.addEventListener('webglcontextlost', () => {
    if (!document.hidden) return location.reload();
    document.addEventListener('visibilitychange', () => location.reload(), { once: true });
  });
  $('keys').innerHTML = [
    ['Arrows', 'Change lane'],
    ['Nitrous', 'Nitrous and slingshot'],
    ['Brake', 'Brake'],
    ['Horn', 'Horn and flash'],
    ['− and +', 'Gears, with the manual gearbox'],
    ['Drag the road', 'Look around'],
  ]
    .map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`)
    .join('');
}

/* ================= boot ================= */
(async () => {
  if (!set.locked && !set.tuned) {
    set.tuned = true;
    const g = R.getContext(),
      e = g.getExtension('WEBGL_debug_renderer_info');
    if (e && /intel|uhd|iris|vega|radeon\(tm\) graphics|swiftshader/i.test(g.getParameter(e.UNMASKED_RENDERER_WEBGL)))
      set.quality = 'medium';
    save();
  }
  snd.vol = set.vol;
  resize();
  opts();
  $('hud').classList.toggle('off', !set.hud);
  await new Promise((r) => setTimeout(r, 60));
  try {
    for (const r of await dbo('readonly', (s) => s.getAll())) await addGlb(r.buf, r.name, r).catch(() => {});
  } catch {}
  if (!THEMES[set.track]) set.track = 'sunset';
  // the car last driven before race mode had a garage of its own is the one cruise remembers
  set.free ??= set.car;
  menuCar();
  showLoad('Building cars');
  // a page opened from a folder may not read the car files beside it
  if (location.protocol === 'file:')
    return loadNote('Open the game from its web link. A downloaded copy cannot load the cars', 0);
  await ready([set.car]);
  toMenu();
  $('load').hidden = true;
  requestAnimationFrame(loop);
})();
window.__G = {
  G,
  D,
  ready,
  showLoad,
  set,
  step,
  render,
  start,
  toMenu,
  world: () => world,
  theme: () => theme,
  key,
  steer,
  post,
  R,
  cam,
  getCar,
  loader,
  grid,
  allCars,
  portrait,
  cache,
  pick,
  run(n, dt = 1 / 60) {
    for (let i = 0; i < n; i++) {
      step(dt / 2);
      step(dt / 2);
      world.update(G.me.s, 1);
    }
    render(dt);
    render(dt);
  },
  results,
};
