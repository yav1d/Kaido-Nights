// Cockpit builder: trim materials, dashboards, steering wheels and the driver's helmet.
import * as THREE from 'three';
import { lerp, canvas, rng } from '../engine/util.js';
import { castY } from './shell.js';
import { pilotDash, pilotConsole, pilotDoor, pilotWheel } from './pilot.js';
const V3 = THREE.Vector3,
  S = (o) => new THREE.MeshStandardMaterial(o),
  P = (o) => new THREE.MeshPhysicalMaterial(o);
// a: dash top, b: lower dash / seats / doors, s: thread, t: trim band, w: wheel stripe, l: ambient light (or none)
const TRIM = {
  raijin: { a: '#222326', b: '#1f2023', s: '#b3191f', t: 'carbon', w: '#a3151b' },
  akuma: { a: '#211f1e', b: '#2b2826', s: '#e0913f', t: 'carbon', w: '#d9822b', l: '#ffa24a', d: '#8a4a1e' },
  vortex: { a: '#202124', b: '#26282b', s: '#d0701c', t: 'carbon', w: '#c8641a', l: '#ff9a48' },
  basalt: { a: '#202225', b: '#5f3f2a', s: '#c09a6c', t: 'metal', w: 0, l: '#ffb070' },
  sidewinder: { a: '#1d1f22', b: '#2b2d31', s: '#c8202a', t: 'carbon', w: 0, l: '#ff4a3c' },
  soprano: { a: '#1e2023', b: '#2c2f34', s: '#e2701a', t: 'carbon', w: '#d8651a', l: '#6ccfff' },
  ostro: { a: '#18191c', b: '#2a2c30', s: '#e07a2a', t: 'carbon', w: '#d8571c', l: '#ff8a3c' },
  corsaro: { a: '#1c1d20', b: '#8e1418', s: '#d8b0a8', t: 'carbon', w: '#8e1418', l: '#ff7a3c' },
  falke: { a: '#1f2124', b: '#26282c', s: '#c8202a', t: 'carbon', w: '#c4161e', l: '#ff4438', d: '#a3121a' },
  norra: { a: '#33373b', b: '#b4b0a8', s: '#85817a', t: 'metal', w: 0, l: '#d9e6ff' },
  fulmine: { a: '#1e2024', b: '#25272b', s: '#e04e10', t: 'carbon', w: '#e04e10', l: '#ff6a28' },
  zefiro: { a: '#1e2024', b: '#a3181d', s: '#d8b0a8', t: 'metal', w: '#15181a' },
  kagero: { a: '#1f2124', b: '#2b2e34', s: '#e8541a', t: 'carbon', w: '#e8541a', l: '#ff7a3c' },
  solene: { a: '#2a2523', b: '#a5713f', s: '#e0c49a', t: 'metal', w: 0, l: '#ffd9a0' },
  kestrel: { a: '#1c1e21', b: '#232529', s: '#e8b400', t: 'carbon', w: '#e8b400', l: '#ffd24d', d: '#3a3d42' },
  bison: { a: '#1d2025', b: '#24282f', s: '#6f9be0', t: 'carbon', w: '#2f62c8', l: '#4a8cff', d: '#1c3d7c' },
  shiro: { a: '#1c1d20', b: '#9e141a', s: '#c81c22', t: 'plastic', w: '#c81c22' },
  homura: { a: '#232427', b: '#2b2d31', s: '#8e939a', t: 'plastic', w: 0 },
  skoll: { a: '#1d1f22', b: '#b8480f', s: '#d9dcdf', t: 'carbon', w: '#e8590f', l: '#ff8a3c' },
  hibana: { a: '#1e2125', b: '#c6c9ca', s: '#17aebf', t: 'metal', w: '#17aebf', l: '#4fe4f5' },
  munja: { a: '#1c1f22', b: '#2a2e32', s: '#4fce86', t: 'carbon', w: '#4fce86', l: '#6cf0b0' },
  scarlatto: { a: '#1f1d1c', b: '#b08a5c', s: '#7a5a38', t: 'plastic', w: 0 },
  bufera: { a: '#1d1c1d', b: '#d8d2c6', s: '#8c1a1f', t: 'plastic', w: 0 },
  rattler: { a: '#1b1c1f', b: '#232427', s: '#c4161e', t: 'carbon', w: 0, l: '#ff4a3c' },
  vesta: { a: '#1e1f22', b: '#8f4a2a', s: '#e2c8a8', t: 'metal', w: 0, l: '#ffd2a0' },
  terrier: { a: '#1f2023', b: '#26272a', s: '#c4161e', t: 'plastic', w: '#c4161e', l: '#ff5a48' },
  narae: { a: '#1c1e21', b: '#24262a', s: '#7ab8e8', t: 'carbon', w: '#7ab8e8', l: '#8fd0ff' },
  liberty: { a: '#1c1c1e', b: '#242527', s: '#c9ccd0', t: 'metal', w: 0 },
  fenrir: { a: '#191b1e', b: '#24262a', s: '#c4161e', t: 'carbon', w: '#c4161e', l: '#ff5a48' },
  autan: { a: '#1d1b1a', b: '#a5713f', s: '#e0c49a', t: 'metal', w: 0, l: '#ffd9a0' },
  anvil: { a: '#202225', b: '#d2d3d1', s: '#6f7478', t: 'metal', w: 0, l: '#e8f0ff' },
  suzaku: { a: '#1f2023', b: '#26282c', s: '#c4161e', t: 'plastic', w: '#c4161e' },
  chinook: { a: '#17181a', b: '#1f2023', s: '#e0a010', t: 'carbon', w: '#e0a010', l: '#ffc24a' },
  moccasin: { a: '#1b1c1e', b: '#242527', s: '#8e939a', t: 'plastic', w: 0 },
  thornbury: { a: '#26282b', b: '#a9a39a', s: '#6f6a62', t: 'plastic', w: 0 },
  hachi: { a: '#232426', b: '#3a3c40', s: '#9aa0a6', t: 'plastic', w: 0 },
  adler: { a: '#1b1c1f', b: '#24262a', s: '#d8e020', t: 'carbon', w: 0, l: '#e6f060' },
  tsubasa: { a: '#1e1f22', b: '#26282c', s: '#c4161e', t: 'plastic', w: '#c4161e' },
  folgore: { a: '#1a1a1c', b: '#232427', s: '#c4161e', t: 'carbon', w: '#c4161e', l: '#ff4a3c' },
  sterling: { a: '#1c1d1f', b: '#7a3a1c', s: '#d8a070', t: 'metal', w: 0 },
  aurelio: { a: '#1b1b1d', b: '#8c1a1f', s: '#d8d2c6', t: 'carbon', w: 0 },
  karwendel: { a: '#191a1c', b: '#232427', s: '#e0641c', t: 'carbon', w: '#e0641c', l: '#ff8a3c' },
  zenshi: { a: '#1f2023', b: '#a5602c', s: '#e0b080', t: 'plastic', w: 0, l: '#ffb060' },
  takumi: { a: '#1f2023', b: '#2a2c30', s: '#b3161c', t: 'plastic', w: 0 },
  ardente: { a: '#1b1b1c', b: '#b3161c', s: '#3a3c40', t: 'plastic', w: 0 },
  sonata: { a: '#1a1a1b', b: '#a3141a', s: '#3a3c40', t: 'carbon', w: 0 },
  marlin: { a: '#1b1c1f', b: '#26282c', s: '#2a5ab8', t: 'carbon', w: 0 },
  burrasca: { a: '#1a1a1c', b: '#232427', s: '#d86a14', t: 'carbon', w: 0 },
  fjord: { a: '#1e1f22', b: '#26282c', s: '#2a6ad8', t: 'plastic', w: 0, l: '#6fb0ff' },
  eisen: { a: '#1c1d1f', b: '#2a2b2e', s: '#d8a014', t: 'carbon', w: 0, l: '#ffc24a' },
  vulcano: { a: '#19191b', b: '#a3141a', s: '#d8d2c6', t: 'carbon', w: 0, l: '#ff5a48' },
  bronto: { a: '#222427', b: '#8a8f94', s: '#c9ccd0', t: 'metal', w: 0, l: '#8fd0ff' },
  grizzly: { a: '#1b1c1f', b: '#a5683a', s: '#d8c8b0', t: 'metal', w: 0, l: '#ff9a4a' },
  battuta: { a: '#1b1c1e', b: '#8c5a34', s: '#e0c8a8', t: 'carbon', w: 0, l: '#8fd0ff' },
  wiesel: { a: '#1a1b1d', b: '#232427', s: '#c4161e', t: 'carbon', w: 0, l: '#ff5a48' },
  ryusei: { a: '#1b1c1f', b: '#8c1a1f', s: '#d8d2c6', t: 'carbon', w: 0, l: '#ff5a48' },
  gepard: { a: '#1b1c1e', b: '#26272a', s: '#d0a860', t: 'carbon', w: 0, l: '#ffd28a' },
  mallard: { a: '#1e1f22', b: '#7a4a2c', s: '#e0c8a8', t: 'metal', w: 0, l: '#ffd2a0' },
  obsidian: { a: '#17181a', b: '#1f2023', s: '#d8b414', t: 'carbon', w: 0, l: '#ffc24a' },
  onibi: { a: '#1f2023', b: '#26282c', s: '#c4161e', t: 'plastic', w: '#c4161e' },
  taka: { a: '#1b1c1f', b: '#24282f', s: '#4a8cff', t: 'carbon', w: '#2f62c8', l: '#6fb0ff' },
  washi: { a: '#1f2023', b: '#26282c', s: '#c4161e', t: 'plastic', w: '#c4161e' },
  yamikage: { a: '#1b1c1f', b: '#24282f', s: '#4a8cff', t: 'carbon', w: '#2f62c8', l: '#6fb0ff' },
  cormorant: { a: '#1a1b1d', b: '#232427', s: '#d8b414', t: 'carbon', w: '#d8b414', l: '#ffd24d' },
  osprey: { a: '#1b1c1f', b: '#a3141a', s: '#d8d2c6', t: 'carbon', w: 0, l: '#ff5a48' },
  gams: { a: '#1c1c1d', b: '#26272a', s: '#8e939a', t: 'plastic', w: 0 },
  sleipnir: { a: '#1b1c1f', b: '#a3141a', s: '#d8d2c6', t: 'carbon', w: 0, l: '#ff5a48' },
  natter: { a: '#1b1c1e', b: '#242529', s: '#c4161e', t: 'carbon', w: 0, l: '#ff5a48' },
  colubro: { a: '#1b1c1e', b: '#242529', s: '#c4161e', t: 'carbon', w: 0, l: '#ff5a48' },
  serval: { a: '#1b1c1f', b: '#24282f', s: '#4a8cff', t: 'carbon', w: '#2f62c8', l: '#6fb0ff' },
  gannet: { a: '#1b1c1f', b: '#24282f', s: '#4a8cff', t: 'carbon', w: '#2f62c8', l: '#6fb0ff' },
  rapido: { a: '#1e1f22', b: '#a5663a', s: '#e2c8a8', t: 'metal', w: 0, l: '#ffd2a0' },
  kurogane: { a: '#1b1c1f', b: '#a3141a', s: '#d8d2c6', t: 'carbon', w: 0, l: '#ff5a48' },
  arashi: { a: '#1f2023', b: '#26282c', s: '#c4161e', t: 'plastic', w: '#c4161e' },
  kasumi: { a: '#1b1c1f', b: '#a3141a', s: '#d8d2c6', t: 'carbon', w: 0, l: '#ff5a48' },
  omaggio: { a: '#1b1c1e', b: '#242529', s: '#c4161e', t: 'carbon', w: 0, l: '#ff5a48' },
  petrel: { a: '#1c1e1f', b: '#24382e', s: '#9ac0a8', t: 'metal', w: 0, l: '#a0f0c8' },
  ponente: { a: '#1a1b1d', b: '#232427', s: '#e8641c', t: 'carbon', w: '#e0641c', l: '#ff8a3c' },
  tempesta: { a: '#1c1e1f', b: '#24382e', s: '#9ac0a8', t: 'metal', w: 0, l: '#a0f0c8' },
  kelpie: { a: '#1a1b1d', b: '#232427', s: '#d8b414', t: 'carbon', w: '#d8b414', l: '#ffd24d' },
  garbino: { a: '#1f1d1c', b: '#6f4428', s: '#d8b088', t: 'metal', w: 0, l: '#ffc48a' },
  hachiman: { a: '#1b1c1f', b: '#a3141a', s: '#d8d2c6', t: 'carbon', w: 0, l: '#ff5a48' },
  lirica: { a: '#1e1f22', b: '#a5663a', s: '#e2c8a8', t: 'metal', w: 0, l: '#ffd2a0' },
  grifone: { a: '#1e1f22', b: '#a5663a', s: '#e2c8a8', t: 'metal', w: 0, l: '#ffd2a0' },
  grouse: { a: '#1e1f22', b: '#a5663a', s: '#e2c8a8', t: 'metal', w: 0, l: '#ffd2a0' },
  kittiwake: { a: '#1b1c1e', b: '#242529', s: '#c4161e', t: 'carbon', w: 0, l: '#ff5a48' },
  gyr: { a: '#1f1d1c', b: '#6f4428', s: '#d8b088', t: 'metal', w: 0, l: '#ffc48a' },
  dohle: { a: '#1b1c1e', b: '#242529', s: '#c4161e', t: 'carbon', w: 0, l: '#ff5a48' },
  kitsunebi: { a: '#1c1c1d', b: '#26272a', s: '#8e939a', t: 'plastic', w: 0 },
  centuria: { a: '#1a1b1d', b: '#232427', s: '#d8b414', t: 'carbon', w: '#d8b414', l: '#ffd24d' },
  reiher: { a: '#1b1c1f', b: '#a3141a', s: '#d8d2c6', t: 'carbon', w: 0, l: '#ff5a48' },
  yeoubi: { a: '#1b1c1f', b: '#24282f', s: '#4a8cff', t: 'carbon', w: '#2f62c8', l: '#6fb0ff' },
  mamba: { a: '#1c1c1d', b: '#26272a', s: '#8e939a', t: 'plastic', w: 0 },
  brezza: { a: '#1b1c1f', b: '#a3141a', s: '#d8d2c6', t: 'carbon', w: 0, l: '#ff5a48' },
  nonno: { a: '#1c1c1d', b: '#26272a', s: '#8e939a', t: 'plastic', w: 0 },
  dofu: { a: '#1f2023', b: '#26282c', s: '#c4161e', t: 'plastic', w: '#c4161e' },
  forelle: { a: '#1b1c1f', b: '#a3141a', s: '#d8d2c6', t: 'carbon', w: 0, l: '#ff5a48' },
  tramontane: { a: '#1a1b1d', b: '#232427', s: '#e8641c', t: 'carbon', w: '#e0641c', l: '#ff8a3c' },
  kondor: { a: '#1b1c1f', b: '#a3141a', s: '#d8d2c6', t: 'carbon', w: 0, l: '#ff5a48' },
  albatros: { a: '#1b1c1e', b: '#242529', s: '#c4161e', t: 'carbon', w: 0, l: '#ff5a48' },
  akaoni: { a: '#1b1c1f', b: '#a3141a', s: '#d8d2c6', t: 'carbon', w: 0, l: '#ff5a48' },
  shirasagi: { a: '#1b1c1f', b: '#a3141a', s: '#d8d2c6', t: 'carbon', w: 0, l: '#ff5a48' },
  uhu: { a: '#1b1c1e', b: '#242529', s: '#c4161e', t: 'carbon', w: 0, l: '#ff5a48' },
  libeccio: { a: '#1b1c1f', b: '#a3141a', s: '#d8d2c6', t: 'carbon', w: 0, l: '#ff5a48' },
  cavallona: { a: '#1e1f22', b: '#a5663a', s: '#e2c8a8', t: 'metal', w: 0, l: '#ffd2a0' },
  polvere: { a: '#1c1e1f', b: '#24382e', s: '#9ac0a8', t: 'metal', w: 0, l: '#a0f0c8' },
  kuroi: { a: '#1b1c1f', b: '#a3141a', s: '#d8d2c6', t: 'carbon', w: 0, l: '#ff5a48' },
  maestral: { a: '#232528', b: '#c9c6be', s: '#85817a', t: 'metal', w: 0, l: '#d9e6ff' },
  agedashi: { a: '#1f2023', b: '#26282c', s: '#c4161e', t: 'plastic', w: '#c4161e' },
  possum: { a: '#1f1d1c', b: '#6f4428', s: '#d8b088', t: 'metal', w: 0, l: '#ffc48a' },
  raikou: { a: '#1b1c1f', b: '#24282f', s: '#4a8cff', t: 'carbon', w: '#2f62c8', l: '#6fb0ff' },
  namiuchi: { a: '#232528', b: '#c9c6be', s: '#85817a', t: 'metal', w: 0, l: '#d9e6ff' },
  risu: { a: '#1b1c1e', b: '#242529', s: '#c4161e', t: 'carbon', w: 0, l: '#ff5a48' },
  sperber: { a: '#1b1c1e', b: '#242529', s: '#c4161e', t: 'carbon', w: 0, l: '#ff5a48' },
  murmel: { a: '#1e1f22', b: '#a5663a', s: '#e2c8a8', t: 'metal', w: 0, l: '#ffd2a0' },
  habicht: { a: '#1b1c1e', b: '#242529', s: '#c4161e', t: 'carbon', w: 0, l: '#ff5a48' },
  kurama: { a: '#1f2023', b: '#26282c', s: '#c4161e', t: 'plastic', w: '#c4161e' },
  fafnir: { a: '#1b1c1e', b: '#242529', s: '#c4161e', t: 'carbon', w: 0, l: '#ff5a48' },
  tramonto: { a: '#1b1c1f', b: '#a3141a', s: '#d8d2c6', t: 'carbon', w: 0, l: '#ff5a48' },
  brucia: { a: '#1b1c1e', b: '#242529', s: '#c4161e', t: 'carbon', w: 0, l: '#ff5a48' },
  gull: { a: '#232528', b: '#c9c6be', s: '#85817a', t: 'metal', w: 0, l: '#d9e6ff' },
  grackle: { a: '#1c1c1d', b: '#26272a', s: '#8e939a', t: 'plastic', w: 0 },
  jebi: { a: '#1b1c1f', b: '#24282f', s: '#4a8cff', t: 'carbon', w: '#2f62c8', l: '#6fb0ff' },
  horangi: { a: '#1e1f22', b: '#a5663a', s: '#e2c8a8', t: 'metal', w: 0, l: '#ffd2a0' },
  komadori: { a: '#1c1c1d', b: '#26272a', s: '#8e939a', t: 'plastic', w: 0 },
  benikaze: { a: '#1f2023', b: '#26282c', s: '#c4161e', t: 'plastic', w: '#c4161e' },
  delfino: { a: '#1b1c1f', b: '#24282f', s: '#4a8cff', t: 'carbon', w: '#2f62c8', l: '#6fb0ff' },
  cuneo: { a: '#1e1f22', b: '#a5663a', s: '#e2c8a8', t: 'metal', w: 0, l: '#ffd2a0' },
  bussard: { a: '#18191b', b: '#1f2023', s: '#e0a010', t: 'carbon', w: '#e0a010', l: '#ffc24a' },
  tritone: { a: '#1e1f22', b: '#a5663a', s: '#e2c8a8', t: 'metal', w: 0, l: '#ffd2a0' },
  taipan: { a: '#1b1c1f', b: '#a3141a', s: '#d8d2c6', t: 'carbon', w: 0, l: '#ff5a48' },
  marder: { a: '#1b1c1f', b: '#a3141a', s: '#d8d2c6', t: 'carbon', w: 0, l: '#ff5a48' },
  milan: { a: '#1b1c1f', b: '#a3141a', s: '#d8d2c6', t: 'carbon', w: 0, l: '#ff5a48' },
  pixie: { a: '#1b1c1f', b: '#a3141a', s: '#d8d2c6', t: 'carbon', w: 0, l: '#ff5a48' },
  manatee: { a: '#1e1f22', b: '#a5663a', s: '#e2c8a8', t: 'metal', w: 0, l: '#ffd2a0' },
  merganser: { a: '#1b1c1f', b: '#a3141a', s: '#d8d2c6', t: 'carbon', w: 0, l: '#ff5a48' },
  melanzana: { a: '#18191b', b: '#1f2023', s: '#e0a010', t: 'carbon', w: '#e0a010', l: '#ffc24a' },
  zanzara: { a: '#1c1c1d', b: '#26272a', s: '#8e939a', t: 'plastic', w: 0 },
  hayate: { a: '#222428', b: '#2a2d33', s: '#b8202a', t: 'carbon', w: '#a3151b' },
  tsurugi: { a: '#1d1f22', b: '#761216', s: '#d22a2e', t: 'carbon', w: '#a3151b', l: '#ff4a3c' },
  tombo: { a: '#1f1d1b', b: '#94683a', s: '#d8b98a', t: 'plastic', w: 0 },
  hagane: { a: '#1d1f22', b: '#2c2e33', s: '#c8202a', t: 'carbon', w: 0, l: '#ffb48a' },
  masu: { a: '#1d2023', b: '#3a4046', s: '#c5dc2a', t: 'carbon', w: '#c5dc2a', l: '#d8f04a' },
};
// each category gets its own cabin: display style, wheel, console, vents, ambient light, cupholders
const CAT_CFG = {
  legend: { st: 'classic', wheel: 'round', console: 'jdm', vents: 'rect', led: false, cupholders: true },
  coupe: { st: 'modern', wheel: 'flat', console: 'sport', vents: 'rect', led: true, cupholders: true },
  // curved glass turned to the driver, see pilot.js
  pilot: { st: 'pilot', wheel: 'flat', console: 'pilot', vents: 'pilot', led: true, cupholders: false },
  super: { st: 'future', wheel: 'hex', console: 'bridge', vents: 'rect', led: true, cupholders: false },
  hyper: { st: 'future', wheel: 'gt', console: 'spine', vents: 'slot', led: true, cupholders: false },
  // stripped-back hypercar: hooded cluster, freestanding tablet, floating carbon rail
  // driver-focused grand tourer: hooded analogue dials, round vents, red on black
  gt: { st: 'modern', wheel: 'flat', console: 'sport', vents: 'round', led: true, cupholders: true },
  bare: { st: 'future', bare: 1, wheel: 'gt', console: 'rail', vents: 'jet', led: true, cupholders: false },
  wagon: { st: 'modern', wheel: 'flat', console: 'tourer', vents: 'blade', led: true, cupholders: true },
  open: { st: 'luxe', wheel: 'luxe', console: 'gated', vents: 'round', led: false, cupholders: false },
};
/* tiling height maps, sampled triplanar so every merged panel gets consistent grain */
const GR = {};
function grain(k) {
  if (GR[k]) return GR[k];
  const N = 256,
    R = rng(k.length * 77),
    c = canvas(N, N, (g) => {
      const im = g.createImageData(N, N),
        put = (x, y, v) => {
          const i = (y * N + x) * 4;
          im.data[i] = im.data[i + 1] = im.data[i + 2] = Math.max(0, Math.min(255, v * 255));
          im.data[i + 3] = 255;
        };
      if (k === 'leather') {
        const G = 18,
          pt = [];
        for (let i = 0; i < G * G; i++) pt.push([R(), R()]);
        for (let y = 0; y < N; y++)
          for (let x = 0; x < N; x++) {
            const u = (x / N) * G,
              v = (y / N) * G;
            let a = 9,
              b = 9;
            for (let j = -1; j < 2; j++)
              for (let i = -1; i < 2; i++) {
                const X = Math.floor(u) + i,
                  Y = Math.floor(v) + j,
                  q = pt[((Y + G) % G) * G + ((X + G) % G)],
                  d = Math.hypot(X + q[0] - u, Y + q[1] - v);
                if (d < a) {
                  b = a;
                  a = d;
                } else if (d < b) b = d;
              }
            put(x, y, 0.35 + 0.65 * Math.min(1, (b - a) * 2.6));
          }
      } else if (k === 'suede') {
        const n = new Float32Array(N * N);
        for (let i = 0; i < n.length; i++) n[i] = R();
        for (let y = 0; y < N; y++)
          for (let x = 0; x < N; x++) {
            let v = 0;
            for (let i = 0; i < 5; i++) v += n[((y + i) & 255) * N + ((x + (i >> 1)) & 255)];
            put(x, y, 0.5 + (v / 5 - 0.5) * 1.5);
          }
      } else if (k === 'carbon') {
        for (let y = 0; y < N; y++)
          for (let x = 0; x < N; x++) {
            const X = x >> 5,
              Y = y >> 5,
              up = ((X + Y) & 3) < 2,
              f = up ? (x & 31) / 32 : (y & 31) / 32,
              th = 0.5 + 0.5 * Math.sin(((up ? y : x) * Math.PI) / 2);
            put(x, y, (up ? 0.66 : 0.24) + Math.sin(f * Math.PI) * 0.2 + th * 0.06);
          }
      } else if (k === 'perf') {
        for (let y = 0; y < N; y++)
          for (let x = 0; x < N; x++) {
            const d = Math.min(Math.hypot((x & 31) - 16, (y & 31) - 16), 9);
            put(x, y, d < 4.5 ? 0.12 : 0.8 + R() * 0.06);
          }
      } else for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) put(x, y, 0.45 + R() * 0.4);
      g.putImageData(im, 0, 0);
    });
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = 1000;
  t.anisotropy = 4;
  return (GR[k] = t);
}
// soft skylight bouncing around inside the cabin; set per track
export const FILL = { value: 0.5 };
/* Ambient light. Every light line is a real linear source: its bounce on the surfaces around it is integrated in closed
   form per pixel (plus a soft sheen), so it is even, coloured and free of noise. `amb` belongs to one cabin. */
export const AMB = { value: 1 };
const NA = 10,
  AMB_GLSL = `uniform vec3 aC;uniform vec4 aA[${NA}],aB[${NA}];uniform float aG,aS;varying vec3 vC,vE;
      void cabinGlow(vec3 n,vec3 base,inout vec3 o){
        vec3 v=normalize(vE),r=reflect(v,n);float E=0.,H=0.;
        for(int i=0;i<${NA};i++){
          if(aA[i].w<=0.)continue;
          vec3 a=aA[i].xyz-vC,ab=aB[i].xyz-aA[i].xyz;float L=length(ab);vec3 u=ab/L;
          float s0=dot(a,u);vec3 p=a-u*s0;float h2=dot(p,p),h=sqrt(h2+aB[i].w*aB[i].w);
          float ln=(atan((s0+L)/h)-atan(s0/h))/h;
          vec3 q=a+u*clamp(-s0,0.,L);float dq=length(q)+1e-4;
          E+=aA[i].w*ln*clamp((dot(n,q)/dq+.35)/1.35,0.,1.)*exp(-dq*.8);
          float ru=dot(r,u),t=clamp((dot(r,a)*ru-s0)/max(1.-ru*ru,.04),0.,L);
          vec3 k=a+u*t;float dk=length(k)+1e-4;
          H+=aA[i].w*pow(max(dot(r,k)/dk,0.),26.)/(dk+.06)*exp(-dk*1.4);
        }
        float fr=.35+.65*pow(1.-abs(dot(v,n)),3.);
        o+=aC*aG*(E*.034*mix(min(base,vec3(.22)),vec3(.15),.5)+H*aS*fr*.02);
      }`;
function fab(amb, color, k, { r = 0.7, sp = 0.35, env = 0.4, side = 0, bump = 1, y = -9, metal = 0 } = {}) {
  const [sc, bp, al] = {
      leather: [17, 0.0005, 0.16],
      suede: [13, 0.0004, 0.3],
      carbon: [20, 0.0002, 0.9],
      perf: [16, 0.0009, 0.45],
      plastic: [16, 0.0003, 0.12],
    }[k],
    u = {
      gT: { value: grain(k) },
      gS: { value: sc },
      gB: { value: bp * bump },
      gY: { value: y },
      gA: { value: al },
      gF: FILL,
      aS: { value: 1.25 - r },
      aG: AMB,
      ...amb.u,
    };
  const m = P({ color, roughness: r, metalness: metal, specularIntensity: sp, envMapIntensity: env, side });
  // the light lines live in the cabin's own space; the wheel and the hands move around in it
  m.onBeforeRender = () => amb.root && amb.u.aM.value.copy(amb.root.matrixWorld).invert();
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader =
      'varying vec3 vO;varying vec3 vON;varying vec3 vC,vE;uniform mat4 aM;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvO=position;vON=normal;vC=(aM*(modelMatrix*vec4(position,1.))).xyz;vE=vC-(aM*vec4(cameraPosition,1.)).xyz;',
      );
    s.fragmentShader =
      `varying vec3 vO;varying vec3 vON;uniform sampler2D gT;uniform float gS,gB,gY,gA,gF;uniform mat4 aM;
      ${AMB_GLSL}
      float gtri(vec3 p,vec3 n){vec3 w=pow(abs(n),vec3(6.));w/=dot(w,vec3(1.));return texture2D(gT,p.zy).r*w.x+texture2D(gT,p.xz).r*w.y+texture2D(gT,p.xy).r*w.z;}\n` +
      s.fragmentShader
        .replace(
          '#include <map_fragment>',
          '#include <map_fragment>\nfloat gh=gtri(vO*gS,normalize(vON));diffuseColor.rgb*=mix(1.,.45+.95*gh,gA)*mix(.42,1.,smoothstep(gY-.55,gY-.03,vO.y));',
        )
        .replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*gF*(.55+.45*normalize(vON).y);\ncabinGlow(normalize(mat3(aM)*inverseTransformDirection(normal,viewMatrix)),diffuseColor.rgb,totalEmissiveRadiance);',
        )
        .replace(
          '#include <normal_fragment_maps>',
          '#include <normal_fragment_maps>\n{vec3 pX=dFdx(-vViewPosition),pY=dFdy(-vViewPosition),r1=cross(pY,normal),r2=cross(normal,pX);float dt=dot(pX,r1)*faceDirection;vec2 dh=vec2(dFdx(gh),dFdy(gh))*gB;normal=normalize(abs(dt)*normal-sign(dt)*(dh.x*r1+dh.y*r2));}',
        );
  };
  m.customProgramCacheKey = () => 'fab';
  return m;
}
// frosted light pipe: brightest where you look straight into it, saturated toward its edges
function pipe(color) {
  const m = new THREE.MeshBasicMaterial({ color });
  m.onBeforeCompile = (s) => {
    s.uniforms.aG = AMB;
    s.vertexShader =
      'varying float vF;\n' +
      s.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvF=abs(dot(normalize(normalMatrix*normal),normalize(-mvPosition.xyz)));',
      );
    s.fragmentShader =
      'varying float vF;uniform float aG;\n' +
      s.fragmentShader.replace(
        '#include <opaque_fragment>',
        'outgoingLight=(outgoingLight*mix(.75,2.3,vF*vF)+vec3(.12)*vF*vF*vF)*(.35+.65*aG);\n#include <opaque_fragment>',
      );
  };
  m.customProgramCacheKey = () => 'pipe';
  return m;
}
function thread(color) {
  const m = S({ color, roughness: 0.85, envMapIntensity: 0.3 });
  m.onBeforeCompile = (s) => {
    s.vertexShader =
      'varying float vS;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvS=uv.x;');
    s.fragmentShader = 'varying float vS;\n' + s.fragmentShader.replace('#include <map_fragment>', 'if(fract(vS)>.68)discard;');
  };
  m.customProgramCacheKey = () => 'thread';
  return m;
}
export function cabinMats(c, y) {
  const t = TRIM[c.id] || TRIM.falke,
    lum = pipe(new THREE.Color(t.l || '#ffdcb8').multiplyScalar(0.85)),
    amb = {
      u: {
        aM: { value: new THREE.Matrix4() },
        aC: { value: lum.color },
        aA: { value: Array.from({ length: NA }, () => new THREE.Vector4()) },
        aB: { value: Array.from({ length: NA }, () => new THREE.Vector4(1, 0, 0, 0.02)) },
      },
      n: 0,
      // a light line from a to b: strength, and how soft it is up close
      add(a, b, k = 1, r = 0.02) {
        if (this.n >= NA) return;
        this.u.aA.value[this.n].set(...a, k);
        this.u.aB.value[this.n++].set(...b, r);
      },
    },
    F = (...a) => fab(amb, ...a);
  return {
    t,
    amb,
    top: F(t.a, 'suede', { r: 0.97, sp: 0.12, env: 0.75, side: 2, y }),
    lea: F(t.a, 'leather', { r: 0.6, env: 0.8, side: 2, y }),
    low: F(t.b, 'leather', { r: 0.62, env: 0.6, side: 2, y }),
    perf: F(t.b, 'perf', { r: 0.7, y }),
    seat: F(t.a, 'leather', { r: 0.66 }),
    door: F(t.d || t.b, 'leather', { r: 0.56, sp: 0.4, side: 2, y }),
    carbon: F('#33363a', 'carbon', { r: 0.42, sp: 0.5, env: 0.55, side: 2 }),
    metal: S({ color: 0xa9adb1, roughness: 0.42, metalness: 1, envMapIntensity: 0.75, side: 2 }),
    plastic: F('#191a1c', 'plastic', { r: 0.72, sp: 0.25, env: 0.35 }),
    dark: F('#0c0d0e', 'plastic', { r: 0.8, sp: 0.2, env: 0.25, side: 2 }),
    liner: F(c.id === 'fulmine' || c.id === 'raijin' || c.id === 'zefiro' || c.hyper ? '#34363a' : '#55575b', 'suede', {
      r: 1,
      sp: 0.1,
      env: 1.3,
      side: THREE.BackSide,
    }),
    rim: F('#1b1c1e', 'leather', { r: 0.62 }),
    rimS: F('#232427', 'suede', { r: 0.98, sp: 0.1, env: 0.3 }),
    stripe: F(t.w || '#222', 'leather', { r: 0.65 }),
    glove: F('#1d1f23', 'suede', { r: 0.95, sp: 0.15, env: 0.35 }),
    sleeve: F(t.w || t.s, 'suede', { r: 0.97, sp: 0.1, env: 0.35 }),
    suit: F('#26282c', 'suede', { r: 0.97, sp: 0.1, env: 0.35 }),
    st: thread(t.s),
    lum,
    btn: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.52, 0.55) }),
    red: F('#a3161a', 'plastic', { r: 0.5, sp: 0.4 }),
    screen: P({ color: 0x030405, roughness: 0.28, envMapIntensity: 0.35 }),
    wood: F('#4b2a17', 'plastic', { r: 0.5, sp: 0.4, side: 2 }),
  };
}
const at = (g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) =>
  g.applyMatrix4(
    new THREE.Matrix4().compose(
      new V3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new V3(1, 1, 1),
    ),
  );
const curve = (p, c) =>
  new THREE.CatmullRomCurve3(
    p.map((q) => (q.isVector3 ? q : new V3(...q))),
    c,
    'catmullrom',
    0.5,
  );
const tube = (p, r, n = 30, s = 8, c = false) => new THREE.TubeGeometry(curve(p, c), n, r, s, c);
// stitched seam: uv.x counts stitches so the thread shader can break it up
const seam = (p, n = 60, c = false, r = 0.00125) => {
  const cv = curve(p, c),
    g = new THREE.TubeGeometry(cv, n, r, 5, c),
    u = g.attributes.uv,
    k = cv.getLength() / 0.0085;
  for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) * k);
  return g;
};
// smooth sweep of a (z,y) profile across the cabin
function sweep(prof, w, fn = () => [0, 0], nx = 48) {
  const pts = [];
  prof.forEach((p, i) => {
    const r = p[2] || 0;
    if (!r || !i || i === prof.length - 1) return pts.push([p[0], p[1]]);
    const a = prof[i - 1],
      b = prof[i + 1],
      la = Math.hypot(a[0] - p[0], a[1] - p[1]),
      lb = Math.hypot(b[0] - p[0], b[1] - p[1]),
      ta = Math.min(r, la * 0.49) / la,
      tb = Math.min(r, lb * 0.49) / lb,
      A = [lerp(p[0], a[0], ta), lerp(p[1], a[1], ta)],
      B = [lerp(p[0], b[0], tb), lerp(p[1], b[1], tb)];
    for (let k = 0; k <= 6; k++) {
      const t = k / 6,
        u = 1 - t;
      pts.push([u * u * A[0] + 2 * u * t * p[0] + t * t * B[0], u * u * A[1] + 2 * u * t * p[1] + t * t * B[1]]);
    }
  });
  const m = pts.length,
    Q = [],
    I = [],
    U = [];
  for (let i = 0; i <= nx; i++) {
    const x = lerp(-w / 2, w / 2, i / nx);
    pts.forEach(([z, y], j) => {
      const [dy, dz] = fn(x, j / (m - 1));
      Q.push(x, y + dy, z + dz);
      U.push(x * 1.2, j / m);
    });
  }
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < m - 1; j++) {
      const a = i * m + j,
        b = a + m;
      I.push(a, a + 1, b, a + 1, b + 1, b);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(Q, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setIndex(I);
  g.computeVertexNormals();
  return g;
}

// padded boss: outline polygon (rounded) raised into a soft dome
function pad(out, h, edge = 0.35) {
  const cv = curve(
      out.map((q) => [q[0], q[1], 0]),
      true,
    ),
    n = 64,
    m = 10,
    Q = [],
    I = [];
  const pts = cv.getSpacedPoints(n);
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= m; j++) {
      const r = j / m,
        p = pts[i % n],
        z = h * Math.pow(1 - Math.pow(r, 4.5), edge + 0.15);
      Q.push(p.x * r, p.y * r, j === m ? -0.012 : z);
    }
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m; j++) {
      const a = i * (m + 1) + j,
        b = a + m + 1;
      I.push(a, a + 1, b, a + 1, b + 1, b);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(Q, 3));
  g.setIndex(I);
  g.computeVertexNormals();
  return g;
}

export function* buildCabin({ c, M, Bag, rbox, K, eye, cz, cy, W, sh }) {
  const cfg = CAT_CFG[c.cabin || c.cat] || CAT_CFG.coupe,
    bare = !!cfg.bare,
    st = cfg.st,
    fut = st === 'future',
    cla = st === 'classic',
    lux = st === 'luxe',
    pil = st === 'pilot',
    isHyper = c.cat === 'hyper',
    isSuper = c.cat === 'super',
    isCoupe = c.cat === 'coupe',
    isWagon = c.cat === 'wagon',
    g = new THREE.Group(),
    b = new Bag(),
    // stored bodies carry their own measured skin, which can be scooped far deeper than the outline says
    side = (z, y) => Math.min(sh.sideX(z, y), sh.skin ? Math.max(0.7, sh.skin(z, y)) : 9),
    // the narrowest the bodywork gets between two stations and two heights
    inner = (z0, z1, y0, y1) => {
      let m = 9;
      for (let i = 0; i <= 8; i++) for (let j = 0; j <= 6; j++) m = Math.min(m, side(lerp(z0, z1, i / 8), lerp(y0, y1, j / 6)));
      return m;
    },
    dx = 0.36;
  const swY = eye.y - 0.395,
    swZ = eye.z - 0.5,
    db = swZ - 0.15,
    dt = Math.min(cy, eye.y - 0.15),
    // the dash fits between the doors, and its top corners stay under the side glass
    w = (() => {
      let h = Math.min(W * 0.83, inner(db - 0.2, db + 0.12, dt - 0.5, Math.min(dt, sh.belt(db + c.L / 2))) - 0.025);
      for (const z of [cz + 0.1, db - 0.1, db + 0.02, db + 0.1]) while (h > 0.6 && castY(sh.tris, h, z) < dt + 0.02) h -= 0.01;
      return 2 * h;
    })(),
    dashTopMat = isHyper && !bare ? K.carbon : K.top,
    band = isWagon && K.t.t === 'metal' ? K.wood : K[K.t.t] || K.plastic,
    bez = lux || isWagon ? K.metal : K.plastic;
  yield;
  // the curve toward the driver depends on the car, not on how far the dash was trimmed to clear the doors
  const wrap = (x) => 0.1 * Math.abs(x / (W * 0.83)) ** 3,
    hump = (x) => (fut && !bare ? 0 : 0.024 * Math.exp(-(((x - dx) / 0.25) ** 4))),
    f = (x, t) => [hump(x) * Math.sin(Math.PI * Math.min(1, t * 1.1)), wrap(x)],
    flat = (x) => [0, wrap(x)];
  const line = (y, z, k = 0.985, n = 30, a = -1, e = 1) => {
    const p = [];
    for (let i = 0; i <= n; i++) {
      const x = lerp((w / 2) * a, (w / 2) * e, i / n) * k;
      p.push([x, y + (y > dt - 0.04 ? hump(x) : 0), z + wrap(x)]);
    }
    return p;
  };
  yield;
  // dash: suede/carbon top pad, leather roll, trim band, coloured lower panel, knee bolster
  b.add(
    dashTopMat,
    sweep(
      [
        [cz + 0.02, cy - 0.03],
        [lerp(cz, db, 0.5), dt + 0.006, 0.12],
        [db - 0.045, dt + 0.002, 0.02],
      ],
      w,
      f,
    ),
  );
  b.add(
    K.lea,
    sweep(
      [
        [db - 0.047, dt + 0.0015],
        [db - 0.012, dt - 0.004, 0.02],
        [db + 0.006, dt - 0.032, 0.018],
        [db - 0.028, dt - 0.056],
      ],
      w,
      (x, t) => [hump(x) * (1 - t) * 0.95, wrap(x)],
    ),
  );
  b.add(K.st, seam(line(dt + 0.0035, db - 0.052), 90), seam(line(dt + 0.0035, db - 0.058), 90));
  b.add(
    K.dark,
    sweep(
      [
        [db - 0.03, dt - 0.05],
        [db - 0.04, dt - 0.125],
      ],
      w,
      flat,
    ),
  );
  b.add(
    band,
    sweep(
      [
        [db - 0.04, dt - 0.12],
        [db + 0.006, dt - 0.13, 0.014],
        [db + 0.009, dt - 0.168, 0.014],
        [db - 0.02, dt - 0.178],
      ],
      w,
      flat,
    ),
  );
  b.add(
    K.low,
    sweep(
      [
        [db - 0.024, dt - 0.174],
        [db + 0.016, dt - 0.186, 0.016],
        [db + 0.012, dt - 0.262, 0.06],
        [db - 0.055, dt - 0.33, 0.05],
        [db - 0.16, dt - 0.36],
      ],
      w,
      flat,
    ),
  );
  b.add(K.st, seam(line(dt - 0.192, db + 0.0155), 90));
  b.add(
    K.lea,
    sweep(
      [
        [db - 0.05, dt - 0.325],
        [db - 0.04, dt - 0.42, 0.06],
        [db - 0.2, dt - 0.52],
      ],
      w,
      flat,
    ),
  );
  yield;
  // light pipe recessed in the seam under the trim band
  if (cfg.led) b.add(K.lum, tube(line(dt - 0.1765, db - 0.0105), 0.0022, 60, 8));
  {
    // what it throws back into the cabin: along the dash, then down into both footwells. Older cars have no pipes,
    // only a faint courtesy glow
    const k = cfg.led ? 1 : 0.4,
      X = [-1, -0.45, 0.2, 0.62, 1].map((t) => (t * w) / 2);
    for (let i = 0; i < 4; i++)
      K.amb.add([X[i], dt - 0.176, db + 0.016 + wrap(X[i])], [X[i + 1], dt - 0.176, db + 0.016 + wrap(X[i + 1])], k, 0.034);
    for (const s of [-1, 1]) K.amb.add([s * 0.2, dt - 0.4, db - 0.02], [s * 0.52, dt - 0.4, db - 0.02], k * 0.75, 0.05);
    K.amb.root = g;
  }
  yield;
  // defroster slot and passenger airbag seam on the top pad
  {
    const z = lerp(cz, db, 0.34);
    b.add(K.dark, at(new THREE.BoxGeometry(w * 0.6, 0.004, 0.03), 0, lerp(cy - 0.03, dt + 0.006, 0.62) + 0.012, z));
    const q = [
      [-0.62, 0],
      [-0.2, 0],
      [-0.2, 1],
      [-0.62, 1],
    ].map(([x, t]) => [x, dt + 0.0085, lerp(db - 0.09, lerp(cz, db, 0.55), t)]);
    b.add(
      K.st,
      seam(
        [...q, q[0]].flatMap((p, i, a) =>
          i < a.length - 1 ? [p, [lerp(p[0], a[i + 1][0], 0.5), p[1], lerp(p[2], a[i + 1][2], 0.5)]] : [p],
        ),
        80,
      ),
    );
  }
  yield;
  // vents: framed, with slats and a thumb tab
  const vent = (x) => {
    const z = db + wrap(x) - 0.012,
      y = dt - 0.089;
    if (lux || bare) {
      b.add(K.metal, at(new THREE.TorusGeometry(0.037, 0.0065, 12, 40), x, y, z + 0.008));
      b.add(K.dark, at(new THREE.CircleGeometry(0.036, 28), x, y, z));
      for (let i = 0; i < 7; i++)
        b.add(
          K.metal,
          at(
            new THREE.BoxGeometry(0.034, 0.0022, 0.01),
            x + Math.cos(i * 0.9) * 0.017,
            y + Math.sin(i * 0.9) * 0.017,
            z + 0.005,
            0,
            0,
            i * 0.9,
          ),
        );
      b.add(K.metal, at(new THREE.CylinderGeometry(0.008, 0.01, 0.014, 20), x, y, z + 0.008, Math.PI / 2));
      return;
    }
    const s = 0.082,
      q = 0.029,
      k = 0.012,
      o = [
        [-s, -q],
        [s - k, -q],
        [s, q],
        [-s + k, q],
      ];
    b.add(
      bez,
      tube(
        [...o].map((a) => [x + a[0], y + a[1], z + 0.012]),
        0.0032,
        60,
        8,
        true,
      ),
    );
    b.add(K.dark, at(new THREE.BoxGeometry(s * 2 - 0.008, q * 2 - 0.004, 0.004), x, y, z - 0.016));
    for (let i = -2; i < 3; i++) b.add(K.plastic, rbox(s * 2 - 0.016, 0.003, 0.02, 0.0012, x, y + i * 0.0108, z - 0.002, 0.3));
    b.add(bez, rbox(0.007, 0.014, 0.012, 0.002, x + 0.02, y, z + 0.01));
  };
  if (pil) {
    // built with the screens below
  } else if (cfg.vents === 'blade') {
    b.add(
      K.dark,
      sweep(
        [
          [db - 0.02, dt - 0.072],
          [db - 0.02, dt - 0.106],
        ],
        w * 0.94,
        flat,
      ),
    );
    for (let i = -1; i <= 1; i++) b.add(K.metal, tube(line(dt - 0.089 + i * 0.009, db - 0.008, 0.93), 0.0018, 48, 5));
  } else if (cfg.vents === 'slot') {
    for (const s of [-1, 1]) {
      const x = s * (w / 2 - 0.14),
        z = db + wrap(x) + 0.014, // proud of the glass panel behind it
        y = dt - 0.085;
      b.add(K.carbon, rbox(0.14, 0.022, 0.02, 0.005, x, y, z));
      b.add(K.dark, at(new THREE.BoxGeometry(0.12, 0.012, 0.01), x, y, z + 0.008));
    }
  } else {
    for (const x of bare ? [-0.25] : fut ? [w / 2 - 0.1] : [-w / 2 + 0.13, w / 2 - 0.1]) vent(x);
    if (!fut && !cla && !lux && !isCoupe) vent(-0.52);
    if (cla) vent(-0.22);
  }
  if (lux)
    for (const s of [-1, 1]) {
      const x = -0.005 + s * 0.047,
        y = dt + 0.058,
        z = db - 0.05;
      b.add(K.carbon, at(new THREE.CylinderGeometry(0.04, 0.034, 0.12, 36, 1, true), x, y, z, Math.PI / 2));
      b.add(K.metal, at(new THREE.TorusGeometry(0.04, 0.004, 10, 40), x, y, z + 0.06));
      b.add(K.dark, at(new THREE.CircleGeometry(0.038, 30), x, y, z + 0.035));
      for (let i = 0; i < 6; i++)
        b.add(
          K.metal,
          at(
            new THREE.BoxGeometry(0.032, 0.002, 0.012),
            x + Math.cos(i * 1.047) * 0.018,
            y + Math.sin(i * 1.047) * 0.018,
            z + 0.044,
            0,
            0,
            i * 1.047,
          ),
        );
      b.add(K.metal, at(new THREE.CylinderGeometry(0.009, 0.011, 0.02, 20), x, y, z + 0.05, Math.PI / 2));
    }
  yield;
  // screens and instrument housing
  const screens = {},
    plane = (n, pw, ph, x, y, z, rx, ry = 0, bz = K.screen, pd = 0.009) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), new THREE.MeshBasicMaterial({ color: 0 }));
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, 0);
      g.add(m);
      screens[n] = m;
      const e = new THREE.Mesh(rbox(pw + pd * 2, ph + pd * 2, 0.012, 0.0055), bz);
      e.position.copy(m.position);
      e.rotation.copy(m.rotation);
      e.translateZ(-0.008);
      g.add(e);
    },
    gy = dt - 0.04,
    // the hooded cluster sits forward of the dash, whose ends curve toward the driver
    gz = db + 0.035 + (bare ? 0.045 : 0);
  if (pil) pilotDash({ K, b, g, at, rbox, sweep, tube, line, plane, w, dt, db, dx, wrap, screens, seam, eye });
  else if (fut && !bare) {
    b.add(
      K.screen,
      sweep(
        [
          [db + 0.004, dt + 0.035],
          [db + 0.016, dt - 0.118],
        ],
        w * 0.93,
        (x) => [0, wrap(x) * 0.9],
        40,
      ),
    );
    b.add(
      K.lea,
      sweep(
        [
          [db - 0.04, dt + 0.004],
          [db + 0.0, dt + 0.04, 0.012],
          [db + 0.02, dt + 0.037],
        ],
        w * 0.95,
        (x) => [0, wrap(x) * 0.9],
        40,
      ),
    );
    plane('gauge', 0.42, 0.15, dx, gy, gz + 0.022, -0.1, -0.11, K.screen, 0.001);
    plane('nav', 0.27, 0.15, -0.02, gy, gz - 0.006, -0.1, 0, K.screen, 0.001);
    plane('aux', 0.38, 0.127, -0.4, gy, gz + 0.022, -0.1, 0.16, K.screen, 0.001);
  } else {
    plane('gauge', 0.4, 0.152, dx, gy, gz - 0.008, -0.16, bare ? -0.1 : 0, K.dark, 0.004);
    const n = 32,
      Q = [],
      I = [],
      ap = [];
    for (let i = 0; i <= n; i++) {
      const a = Math.PI * (i / n),
        X = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.5 * 0.232,
        Y = Math.abs(Math.sin(a)) ** 0.55 * 0.164;
      for (const [k, z] of [
        [1.03, gz - 0.11],
        [1.03, gz + 0.03],
        [1.012, gz + 0.046],
        [0.985, gz + 0.05],
        [0.955, gz + 0.04],
        [0.94, gz - 0.02],
      ])
        Q.push(dx + X * k, dt - 0.118 + Y * k, z);
      ap.push([dx + X * 1.034, dt - 0.118 + Y * 1.034, gz + 0.018]);
    }
    for (let i = 0; i < n; i++)
      for (let j = 0; j < 5; j++) {
        const a = i * 6 + j,
          e = a + 6;
        I.push(a, a + 1, e, a + 1, e + 1, e);
      }
    const h = new THREE.BufferGeometry();
    h.setAttribute('position', new THREE.Float32BufferAttribute(Q, 3));
    h.setIndex(I);
    h.computeVertexNormals();
    b.add(bare ? K.carbon : K.lea, h);
    if (!bare) b.add(K.st, seam(ap, 90));
    if (lux)
      for (const s of [-1, 1])
        b.add(K.metal, at(new THREE.TorusGeometry(0.071, 0.004, 10, 48), dx + s * 0.0945, gy, gz - 0.002, -0.16));
  }
  if (pil) {
    // every screen is already in place
  } else if (bare) {
    // freestanding tablet on a machined stalk, race read-out set into the dash below it
    plane('nav', 0.28, 0.1575, -0.045, dt + 0.012, db + 0.05, -0.14, 0.16, K.metal, 0.005);
    b.add(K.metal, rbox(0.05, 0.1, 0.018, 0.006, -0.045, dt - 0.09, db + 0.026, -0.1, 0.16));
    plane('aux', 0.24, 0.08, -0.44, dt - 0.088, db + 0.03, -0.1, 0.1, K.carbon, 0.006);
  } else if (cla) {
    b.add(K.lea, rbox(0.31, 0.12, 0.12, 0.03, 0, dt + 0.004, db - 0.07));
    plane('aux', 0.27, 0.09, 0, dt + 0.012, db + 0.0, -0.12, 0.12, K.dark, 0.006);
    for (const s of [-1, 0, 1])
      b.add(
        K.plastic,
        at(new THREE.TorusGeometry(0.041, 0.0035, 8, 40), s * 0.09, dt + 0.012, db + 0.004 - s * 0.011, -0.12, 0.12),
      );
    plane('nav', 0.18, 0.101, 0, dt - 0.265, db + 0.063, -0.2, 0, K.plastic, 0.012);
  } else if (lux) {
    plane('aux', 0.27, 0.09, 0, dt - 0.045, db + 0.034, -0.12, 0, K.metal, 0.007);
    plane('nav', 0.17, 0.096, 0, dt - 0.27, db + 0.063, -0.24, 0, K.metal, 0.006);
  } else if (c.cabin === 'gt') {
    // screen set into the dash and turned to the driver, race read-out clear of it on the far side
    plane('nav', 0.27, 0.152, -0.03, dt - 0.05, db + 0.026, -0.14, 0.12, K.metal, 0.006);
    plane('aux', 0.21, 0.07, -0.385, dt - 0.088, db + 0.026, -0.1, 0.06, K.metal, 0.004);
  } else if (isCoupe) {
    // Track coupe: sleek wide center nav/map display angled toward driver
    plane('nav', 0.3, 0.167, -0.06, gy, gz + 0.014, -0.14, 0.12, K.screen, 0.005);
    plane('aux', 0.22, 0.073, -0.345, dt - 0.09, db + 0.026, -0.1, 0.05, K.screen, 0.004);
  } else if (!fut) {
    // Wagon / Executive tourer: wide floating center route map screen
    plane('nav', 0.31, 0.173, -0.065, dt - 0.01, db + 0.04, -0.14, 0.08, K.screen, 0.006);
    plane('aux', 0.26, 0.087, -0.375, dt - 0.09, db + 0.026, -0.1, 0.04, K.screen, 0.004);
  }
  yield;
  // centre stack and sloping console (category-driven)
  const ky = dt - 0.365,
    kz = db + 0.092;
  const gx = 0.045,
    gyy = eye.y - 0.615,
    gzz = eye.z - 0.3;
  if (bare) {
    // a carbon rail leaves the dash, dips and runs back between the seats with nothing underneath
    const z0 = eye.z - 0.36,
      z1 = eye.z + 0.34,
      y0 = eye.y - 0.53,
      y1 = eye.y - 0.575,
      hw = 0.075,
      path = [
        [db - 0.03, dt - 0.2],
        [db + 0.03, dt - 0.25],
        [lerp(db, z0, 0.6), lerp(dt - 0.25, y0, 0.75)],
        [z0, y0],
        [lerp(z0, z1, 0.5), lerp(y0, y1, 0.5)],
        [z1, y1],
      ],
      run = curve(path.map(([z, y]) => [0, y, z])).getPoints(40),
      prof = run.map((q) => [q.z, q.y]);
    b.add(
      K.carbon,
      sweep(prof, hw * 2, () => [0, 0], 8),
      sweep(
        prof.map(([z, y]) => [z, y - 0.022]),
        hw * 2,
        () => [0, 0],
        8,
      ),
    );
    for (const s of [-1, 1])
      b.add(
        K.metal,
        tube(
          run.map((q) => [s * hw, q.y - 0.011, q.z]),
          0.0125,
          60,
          10,
        ),
      );
    b.add(K.low, rbox(0.16, 0.12, 0.95, 0.03, 0, eye.y - 0.7, eye.z - 0.1, 0.03));
    const tilt = Math.atan((y0 - y1) / (z1 - z0)),
      on = (geo, x, t, up, a = 0) => at(geo, x, lerp(y0, y1, t) + up, lerp(z0, z1, t), tilt + a);
    // shifter blade, two knurled dials, guarded start button, window switches
    b.add(K.metal, on(rbox(0.03, 0.075, 0.016, 0.006), 0, 0.12, 0.036, 0.25));
    b.add(K.low, on(rbox(0.036, 0.026, 0.03, 0.01), 0, 0.12, 0.08, 0.25));
    for (const s of [-1, 1]) {
      b.add(K.metal, on(new THREE.CylinderGeometry(0.019, 0.021, 0.02, 12), s * 0.034, 0.33, 0.01));
      b.add(K.dark, on(new THREE.CylinderGeometry(0.014, 0.014, 0.003, 24), s * 0.034, 0.33, 0.021));
      b.add(K.plastic, on(rbox(0.022, 0.01, 0.034, 0.004), s * 0.034, 0.64, 0.005));
      b.add(K.metal, on(rbox(0.004, 0.03, 0.05, 0.0015), s * 0.027, 0.48, 0.014));
    }
    b.add(K.red, on(new THREE.CylinderGeometry(0.017, 0.018, 0.012, 28), 0, 0.48, 0.006));
  } else if (cfg.console === 'spine' || cfg.console === 'bridge') {
    // Super / Hyper: narrow floating carbon bridge + fighter-jet toggles / rotary dials + red start button
    const bw = isHyper ? 0.13 : 0.18;
    b.add(K.carbon, rbox(bw, 0.06, 0.85, 0.015, 0, eye.y - 0.56, eye.z - 0.22, 0.12));
    b.add(K.dark, rbox(bw * 0.72, 0.18, 0.55, 0.01, 0, eye.y - 0.68, eye.z - 0.25, 0.12));
    // stands a control on the sloping top of the bridge; `up` is how far its middle sits above it
    const on = (geo, x, dz, up, tilt = 0) => {
      const a = 0.12;
      return at(geo, x, eye.y - 0.56 + (0.03 + up) * Math.cos(a) - dz * Math.sin(a), eye.z - 0.22 + dz * Math.cos(a), a + tilt);
    };
    if (isHyper)
      // Hypercar: anodized rotary dials along the carbon spine
      for (let i = 0; i < 3; i++) {
        b.add(K.metal, on(new THREE.CylinderGeometry(0.02, 0.022, 0.016, 28), 0, -0.24 + i * 0.07, 0.007));
        b.add(K.dark, on(new THREE.CylinderGeometry(0.014, 0.014, 0.004, 24), 0, -0.24 + i * 0.07, 0.016));
      }
    // Supercar: row of five anodized toggle switches
    else
      for (let i = -2; i <= 2; i++) {
        b.add(K.dark, on(new THREE.CylinderGeometry(0.009, 0.009, 0.004, 16), i * 0.028, -0.2, 0.001));
        b.add(K.metal, on(new THREE.CylinderGeometry(0.005, 0.0035, 0.026, 12), i * 0.028, -0.2, 0.013, 0.3));
      }
    // red engine start button
    b.add(K.red, on(new THREE.CylinderGeometry(0.018, 0.019, 0.012, 28), 0, 0, 0.005));
    b.add(K.metal, on(new THREE.TorusGeometry(0.021, 0.0024, 8, 32).rotateX(Math.PI / 2), 0, 0, 0.002));
  } else {
    b.add(K.low, rbox(0.3, 0.4, 0.06, 0.024, 0, dt - 0.36, db + 0.02, -0.24));
    b.add(band, rbox(0.22, 0.36, 0.05, 0.014, 0, dt - 0.365, db + 0.033, -0.24));
    for (const s of [-1, 1]) {
      b.add(K.low, rbox(0.05, 0.12, 1.0, 0.022, s * 0.135, eye.y - 0.665, eye.z - 0.1, 0.06));
      b.add(
        K.st,
        seam(
          [
            [s * 0.135, eye.y - 0.5755, eye.z - 0.57],
            [s * 0.135, eye.y - 0.6045, eye.z - 0.1],
            [s * 0.135, eye.y - 0.6325, eye.z + 0.37],
          ],
          70,
        ),
      );
      if (cfg.led)
        b.add(
          K.lum,
          tube(
            [
              [s * 0.1095, eye.y - 0.599, eye.z - 0.55],
              [s * 0.1095, eye.y - 0.653, eye.z + 0.35],
            ],
            0.0017,
            20,
            7,
          ),
        );
    }
    if (pil) pilotConsole({ K, b, at, rbox, eye, tube });
    // the open cars' metal shift gate stands out against leather
    b.add(cfg.console === 'gated' ? K.lea : band, rbox(0.23, 0.1, 0.55, 0.014, 0, eye.y - 0.67, eye.z - 0.32, 0.06));
    b.add(K.low, rbox(isWagon ? 0.25 : 0.22, 0.13, 0.46, 0.038, 0, eye.y - 0.625, eye.z + 0.2, 0.04));
    if (cfg.cupholders) {
      for (const z of [-0.13, -0.04]) {
        b.add(
          K.metal,
          at(new THREE.TorusGeometry(0.036, 0.003, 8, 36), -0.05, eye.y - 0.605 + (z + 0.13) * 0.06, eye.z + z, Math.PI / 2),
        );
        b.add(K.dark, at(new THREE.CircleGeometry(0.035, 28), -0.05, eye.y - 0.607 + (z + 0.13) * 0.06, eye.z + z, -Math.PI / 2));
      }
    }
    const knob = (x, y, z, r, m = K.metal) => {
      b.add(m, at(new THREE.CylinderGeometry(r * 0.92, r, 0.022, 36), x, y, z, Math.PI / 2 - 0.24));
      b.add(K.dark, at(new THREE.CylinderGeometry(r * 0.7, r * 0.7, 0.002, 30), x, y + 0.003, z + 0.0112, Math.PI / 2 - 0.24));
    };
    for (const s of pil ? [] : [-1, 0, 1]) knob(s * 0.066, ky - (cla || lux ? 0 : 0.005), kz, lux ? 0.022 : 0.019);
    for (let i = 0; i < (pil ? 0 : 6); i++) {
      b.add(K.plastic, rbox(0.026, 0.015, 0.012, 0.0045, -0.08 + i * 0.032, ky - 0.047, kz + 0.013, -0.24));
      b.add(K.btn, at(new THREE.BoxGeometry(0.008, 0.0012, 0.0006), -0.08 + i * 0.032, ky - 0.047, kz + 0.0192, -0.24));
    }
    if (!cla && !pil)
      for (let i = 0; i < 5; i++) {
        b.add(lux ? K.metal : K.plastic, rbox(0.03, 0.016, 0.012, 0.005, -0.076 + i * 0.038, ky + 0.062, kz - 0.013, -0.24));
        b.add(K.btn, at(new THREE.BoxGeometry(0.01, 0.0012, 0.0006), -0.076 + i * 0.038, ky + 0.062, kz - 0.0068, -0.24));
      }
    if (pil) {
      // selector and controller are part of the carbon deck
    } else if (cfg.console === 'gated') {
      // Open-top GT: machined metal gated H-pattern plate + polished sphere knob
      b.add(K.metal, rbox(0.095, 0.01, 0.11, 0.004, gx, gyy - 0.004, gzz, 0.06));
      for (const sx of [-0.024, 0, 0.024])
        b.add(K.dark, at(new THREE.BoxGeometry(0.006, 0.012, 0.075), gx + sx, gyy - 0.003, gzz, 0.06));
      b.add(K.dark, at(new THREE.BoxGeometry(0.055, 0.012, 0.006), gx, gyy - 0.003, gzz, 0.06));
      b.add(K.metal, at(new THREE.CylinderGeometry(0.0055, 0.0065, 0.11, 14), gx, gyy + 0.06, gzz + 0.004, 0.08));
      b.add(K.metal, at(new THREE.SphereGeometry(0.024, 24, 16), gx, gyy + 0.125, gzz + 0.01));
    } else if (c.eng.ev || c.eng.gears.length > 6) {
      b.add(K.plastic, rbox(0.045, 0.05, 0.085, 0.016, gx, gyy + 0.015, gzz, 0.15));
      b.add(K.metal, rbox(0.03, 0.006, 0.05, 0.0025, gx, gyy + 0.043, gzz, 0.15));
      b.add(K.red, at(new THREE.CylinderGeometry(0.014, 0.015, 0.01, 26), gx - 0.085, gyy + 0.003, gzz + 0.0));
      b.add(K.metal, at(new THREE.CylinderGeometry(0.026, 0.028, 0.014, 36), gx - 0.08, gyy + 0.004, gzz + 0.08));
    } else {
      const bt = [];
      for (let i = 0; i <= 6; i++) bt.push(new THREE.Vector2(lerp(0.055, 0.011, (i / 6) ** 0.6), (i / 6) * 0.085));
      b.add(K.lea, at(new THREE.LatheGeometry(bt, 24), gx, gyy - 0.005, gzz));
      b.add(K.metal, at(new THREE.CylinderGeometry(0.006, 0.007, 0.08, 12), gx, gyy + 0.1, gzz + 0.004, 0.1));
      b.add(K.lea, at(new THREE.SphereGeometry(0.025, 24, 16).scale(1, 1.15, 1), gx, gyy + 0.15, gzz + 0.01));
      b.add(K.metal, at(new THREE.CylinderGeometry(0.012, 0.012, 0.003, 24), gx, gyy + 0.178, gzz + 0.013, 0.1));
    }
  }
  yield;
  // doors: leather upper, coloured insert, armrest, speaker, pull
  const hy = sh.belt(c.door[1]) - 0.05,
    // door panels stay inside the skin, however far the doors are scalloped
    zx = Math.min(W * 0.845, inner(eye.z - 0.85, eye.z + 0.65, hy - 0.55, hy) - 0.065);
  for (const s of [-1, 1]) {
    const X = (o) => s * (zx + o);
    b.add(K.top, rbox(0.06, 0.12, 1.5, 0.028, X(0.015), hy - 0.06, eye.z - 0.1));
    b.add(
      K.st,
      seam(
        [
          [X(-0.0165), hy - 0.108, eye.z - 0.8],
          [X(-0.0165), hy - 0.108, eye.z + 0.6],
        ],
        60,
      ),
    );
    b.add(K.lea, rbox(0.04, 0.5, 1.5, 0.015, X(0.028), hy - 0.3, eye.z - 0.1));
    if (pil) pilotDoor({ K, b, at, rbox, tube, seam, X, s, hy, z: eye.z, eyeY: eye.y, zx, w, dt, db });
    else {
      b.add(K.perf, rbox(0.03, 0.13, 0.95, 0.014, X(0.004), hy - 0.19, eye.z - 0.02));
      b.add(band, rbox(0.012, 0.022, 1.0, 0.005, X(-0.004), hy - 0.126, eye.z - 0.1));
      b.add(K.low, sweepArm(X, s, hy, eye.z));
    }
    K.amb.add(
      [X(-0.034), hy - (pil ? 0.139 : 0.141), eye.z - 0.62],
      [X(-0.034), hy - (pil ? 0.139 : 0.141), eye.z + 0.4],
      cfg.led ? 0.85 : 0.35,
      0.03,
    );
    if (cfg.led && !pil)
      b.add(
        K.lum,
        tube(
          [
            [X(-0.011), hy - 0.1405, eye.z - 0.6],
            [X(-0.011), hy - 0.1405, eye.z + 0.4],
          ],
          0.002,
          12,
          8,
        ),
      );
    if (bare) {
      // pull strap and a carbon lower panel
      b.add(
        K.stripe,
        tube(
          [
            [X(-0.012), hy - 0.15, eye.z - 0.42],
            [X(-0.034), hy - 0.165, eye.z - 0.32],
            [X(-0.034), hy - 0.175, eye.z - 0.22],
            [X(-0.012), hy - 0.18, eye.z - 0.12],
          ],
          0.011,
          24,
          8,
        ),
      );
      b.add(K.carbon, rbox(0.02, 0.2, 1.46, 0.008, X(0.003), hy - 0.43, eye.z - 0.1));
    } else if (!pil) b.add(K.metal, rbox(0.014, 0.018, 0.11, 0.006, X(-0.016), hy - 0.16, eye.z - 0.3));
    const sy = hy - (pil ? 0.43 : 0.41),
      sz = eye.z - (pil ? 0.46 : 0.42);
    b.add(K.metal, at(new THREE.TorusGeometry(0.07, 0.003, 8, 40), X(pil ? -0.014 : 0.006), sy, sz, 0, Math.PI / 2));
    b.add(K.dark, at(new THREE.CylinderGeometry(0.069, 0.069, 0.006, 36), X(pil ? -0.011 : 0.008), sy, sz, 0, 0, Math.PI / 2));
    for (let i = 0; i < (pil ? 0 : 3); i++)
      b.add(K.plastic, rbox(0.022, 0.008, 0.026, 0.003, X(-0.05), hy - 0.268, eye.z - 0.25 + i * 0.036));
  }
  yield;
  // door tops: close the space between the flat panel and the window line, whatever shape that line has
  for (const s of [-1, 1]) {
    const L2 = c.L / 2,
      d0 = Math.max(c.cowl - 0.02, eye.z - 0.88 + L2),
      d1 = eye.z + 0.66 + L2,
      n = 40,
      P = [],
      I = [],
      hem = [];
    for (let i = 0; i <= n; i++) {
      const d = lerp(d0, d1, i / n),
        [px, gy, z] = sh.point(d, 5.62, 1),
        gx = sh.skin ? Math.min(px, Math.max(0.5, sh.skin(z, gy) - 0.03)) : px,
        xi = Math.min(zx - 0.017, gx - 0.03),
        top = Math.max(gy, hy - 0.01);
      for (const [x, y] of [
        [gx - 0.006, gy + 0.002],
        [lerp(gx, xi, 0.5), top + 0.004],
        [xi + 0.012, top - 0.004],
        [xi, top - 0.022],
        [xi, hy - 0.09],
      ])
        P.push(s * x, y, z);
      hem.push([s * (xi - 0.0005), top - 0.03, z]);
    }
    for (let i = 0; i < n; i++)
      for (let j = 0; j < 4; j++) {
        const a = i * 5 + j,
          e = a + 5;
        s > 0 ? I.push(a, a + 1, e, a + 1, e + 1, e) : I.push(a, e, a + 1, a + 1, e, e + 1);
      }
    const q = new THREE.BufferGeometry();
    q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    q.setIndex(I);
    q.computeVertexNormals();
    b.add(K.top, q);
    b.add(K.st, seam(hem, 90));
  }
  function sweepArm(X, s, y, z) {
    return tube(
      [
        [X(0.02), y - 0.2, z - 0.62],
        [X(-0.03), y - 0.27, z - 0.4],
        [X(-0.045), y - 0.295, z - 0.1],
        [X(-0.04), y - 0.3, z + 0.3],
      ],
      0.033,
      40,
      12,
    );
  }
  yield;
  // steering wheel
  const wheel = new THREE.Group(),
    q = new Bag(),
    round = cfg.wheel === 'round' || cfg.wheel === 'luxe';
  const O = round
    ? Array.from({ length: 16 }, (_, i) => {
        const a = Math.PI / 2 - (i / 16) * 6.2832;
        return [Math.cos(a) * 0.175, Math.sin(a) * 0.175];
      })
    : cfg.wheel === 'gt'
      ? [
          [0, 0.118],
          [0.085, 0.115],
          [0.158, 0.095],
          [0.178, 0.04],
          [0.178, -0.04],
          [0.155, -0.098],
          [0.085, -0.118],
          [-0.085, -0.118],
          [-0.155, -0.098],
          [-0.178, -0.04],
          [-0.178, 0.04],
          [-0.158, 0.095],
          [-0.085, 0.115],
        ]
      : cfg.wheel === 'hex'
        ? [
            [0, 0.15],
            [0.06, 0.148],
            [0.135, 0.112],
            [0.172, 0.04],
            [0.172, -0.025],
            [0.142, -0.095],
            [0.065, -0.132],
            [-0.065, -0.132],
            [-0.142, -0.095],
            [-0.172, -0.025],
            [-0.172, 0.04],
            [-0.135, 0.112],
            [-0.06, 0.148],
          ]
        : [
            [0, 0.163],
            [0.075, 0.157],
            [0.132, 0.118],
            [0.17, 0.05],
            [0.172, -0.012],
            [0.152, -0.075],
            [0.108, -0.124],
            [0.05, -0.133],
            [-0.05, -0.133],
            [-0.108, -0.124],
            [-0.152, -0.075],
            [-0.172, -0.012],
            [-0.17, 0.05],
            [-0.132, 0.118],
            [-0.075, 0.157],
          ];
  const rc = curve(
      O.map((a) => [a[0], a[1], 0]),
      true,
    ),
    arc = (a, e, r, m, n = 40) => {
      const p = [];
      for (let i = 0; i <= n; i++) p.push(rc.getPointAt(((lerp(a, e, i / n) % 1) + 1) % 1));
      q.add(m, new THREE.TubeGeometry(curve(p), n, r, 14));
    };
  const grip = bare ? K.rimS : fut ? K.low : K.rim;
  const th = pil ? 1.1 : 1; // a thicker rim
  arc(-0.13, 0.13, 0.0165 * th, K.rimS, 40);
  arc(0.13, 0.37, 0.0178 * th, grip, 40);
  arc(0.37, 0.63, 0.0165 * th, K.t.t === 'carbon' ? K.carbon : K.rimS, 40);
  arc(0.63, 0.87, 0.0178 * th, grip, 40);
  if (K.t.w) arc(-0.011, 0.011, 0.0173 * th, K.stripe, 6);
  if (isSuper || isHyper) {
    const leds = [0x22ee44, 0xffcc00, 0xff2211].map((color) => new THREE.MeshBasicMaterial({ color }));
    for (let i = 0; i < 6; i++) {
      const p = rc.getPointAt((lerp(-0.045, 0.045, i / 5) + 1) % 1);
      q.add(leds[(c.lhd ? 5 - i : i) >> 1], at(new THREE.BoxGeometry(0.009, 0.004, 0.004), p.x, p.y, 0.018));
    }
  }
  for (const u of [0.13, 0.37, 0.63, 0.87]) {
    const p = rc.getPointAt(u),
      t = rc.getTangentAt(u),
      r = new THREE.TorusGeometry(0.0176 * th, 0.0011, 6, 28);
    r.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 0, 1), t));
    q.add(K.dark, r.translate(p.x, p.y, 0));
  }
  for (const s of [0, 0.5]) {
    const p = [];
    for (let i = 0; i <= 40; i++) {
      const v = rc.getPointAt((lerp(0.14, 0.36, i / 40) + s) % 1);
      p.push([v.x * 0.905, v.y * 0.905, 0.0035]);
    }
    q.add(K.st, seam(p, 60, false, 0.001));
  }
  const B = lux
    ? Array.from({ length: 12 }, (_, i) => [Math.cos((i / 12) * 6.283) * 0.066, Math.sin((i / 12) * 6.283) * 0.066])
    : [
        [-0.048, 0.05],
        [0, 0.054],
        [0.048, 0.05],
        [0.066, 0.022],
        [0.058, -0.02],
        [0.03, -0.056],
        [0, -0.061],
        [-0.03, -0.056],
        [-0.058, -0.02],
        [-0.066, 0.022],
      ];
  q.add(lux ? K.low : K.rim, pad(B, 0.03).translate(0, 0, -0.004));
  q.add(
    K.st,
    seam(
      B.map((a) => [a[0] * 0.86, a[1] * 0.86, 0.0222]),
      90,
      true,
      0.0009,
    ),
  );
  q.add(K.metal, at(new THREE.CylinderGeometry(0.0165, 0.0175, 0.004, 6), 0, 0.002, 0.027, Math.PI / 2));
  q.add(K.dark, at(new THREE.CylinderGeometry(0.013, 0.013, 0.002, 6), 0, 0.002, 0.0295, Math.PI / 2));
  if (pil) pilotWheel({ K, q, at, rbox, tube });
  for (const s of pil ? [] : [-1, 1]) {
    q.add(
      K.t.t === 'carbon' ? K.carbon : K.plastic,
      rbox(0.1, 0.046, 0.016, 0.007, s * 0.108, 0.012, -0.006, 0, s * 0.18, s * 0.06),
    );
    if (!cla) {
      q.add(
        K.metal,
        tube(
          [
            [s * 0.07, 0.036, 0.004],
            [s * 0.14, 0.04, -0.002],
            [s * 0.152, 0.012, -0.003],
            [s * 0.135, -0.012, -0.001],
            [s * 0.07, -0.012, 0.005],
          ],
          0.0016,
          30,
          6,
        ),
      );
      for (let i = 0; i < 4; i++) {
        q.add(
          K.plastic,
          rbox(0.02, 0.0135, 0.008, 0.004, s * (0.088 + (i & 1) * 0.026), 0.022 - (i >> 1) * 0.0185, 0.005, 0, s * 0.18),
        );
        q.add(
          K.btn,
          at(
            new THREE.BoxGeometry(0.006, 0.0011, 0.0006),
            s * (0.088 + (i & 1) * 0.026),
            0.022 - (i >> 1) * 0.0185,
            0.0094,
            0,
            s * 0.18,
          ),
        );
      }
    }
    q.add(
      K.metal,
      tube(
        [
          [s * 0.018, -0.048, -0.004],
          [s * 0.026, -0.09, -0.008],
          [s * 0.03, -0.13, -0.002],
        ],
        0.0075,
        16,
        10,
      ),
    );
    q.add(K.metal, rbox(0.03, 0.085, 0.004, 0.0018, s * 0.112, 0.045, -0.032, 0, 0, -s * 0.12));
    q.add(K.plastic, at(new THREE.CapsuleGeometry(0.0085, 0.09, 4, 12), s * 0.1, 0.005, -0.085, 0, 0, Math.PI / 2 + s * 0.12));
  }
  if (!round && !pil) {
    q.add(K.red, at(new THREE.CylinderGeometry(0.0105, 0.0115, 0.01, 26), 0.062, -0.037, 0.006, Math.PI / 2));
    if (isCoupe || isSuper || isHyper)
      q.add(K.red, at(new THREE.CylinderGeometry(0.0105, 0.0115, 0.01, 26), -0.062, -0.037, 0.006, Math.PI / 2));
  }
  q.add(K.plastic, at(new THREE.CylinderGeometry(0.04, 0.055, 0.17, 28), 0, 0, -0.1, Math.PI / 2));
  yield;
  // gloved hands at quarter to three, race-suit sleeves
  for (const s of [-1, 1]) {
    const x = s * 0.171,
      y = 0.03;
    q.add(
      K.glove,
      at(new THREE.SphereGeometry(1, 22, 16).scale(0.027, 0.046, 0.03), x + s * 0.012, y - 0.006, 0.008, 0, 0, s * 0.1),
    );
    for (let i = 0; i < 4; i++) {
      q.add(
        K.glove,
        tube(
          [
            [x + s * 0.02, y + 0.027 - i * 0.0205, 0.012],
            [x + s * 0.006, y + 0.029 - i * 0.0205, 0.029],
            [x - s * 0.016, y + 0.027 - i * 0.0205, 0.02],
            [x - s * 0.02, y + 0.025 - i * 0.0205, 0.002],
          ],
          0.0098 - 0.0006 * i,
          14,
          9,
        ),
      );
    }
    q.add(
      K.glove,
      tube(
        [
          [x + s * 0.012, y + 0.01, 0.022],
          [x - s * 0.008, y + 0.04, 0.026],
          [x - s * 0.02, y + 0.058, 0.016],
        ],
        0.0112,
        12,
        9,
      ),
    );
    q.add(K.sleeve, at(new THREE.CylinderGeometry(0.03, 0.033, 0.032, 22), x + s * 0.022, y - 0.056, 0.036, 0.85, 0, s * 0.15));
    q.add(
      K.suit,
      tube(
        [
          [x + s * 0.024, y - 0.064, 0.044],
          [x + s * 0.04, y - 0.14, 0.13],
          [x + s * 0.06, y - 0.25, 0.28],
        ],
        0.038,
        14,
        16,
      ),
    );
    q.add(K.suit, at(new THREE.SphereGeometry(0.038, 16, 12), x + s * 0.06, y - 0.25, 0.28));
  }
  q.meshes(wheel, false);
  const hold = new THREE.Group();
  hold.position.set(dx, swY, swZ);
  hold.rotation.x = -0.36;
  hold.add(wheel);
  g.add(hold);
  yield;
  // frameless mirror on a slim stalk
  yield;
  // it hangs under the windscreen: the lowest bit of glass above the housing sets the height
  const mz = eye.z - 0.44,
    roofAt = (x, z) => castY(sh.tris, x, z);
  let lid = 9;
  for (const x of [-0.11, 0.02, 0.15]) for (const z of [-0.06, 0.04]) lid = Math.min(lid, roofAt(x, mz + z));
  const my = Math.min(eye.y + (c.open ? 0.06 : c.cabin === 'gt' ? 0.1 : 0.085), lid - 0.062),
    mir = new THREE.Mesh(new THREE.PlaneGeometry(0.232, 0.058), new THREE.MeshBasicMaterial({ color: 0x222222 }));
  mir.position.set(0.02, my, mz);
  mir.rotation.set(0.06, 0.3, 0);
  g.add(mir);
  const mb = new THREE.Mesh(rbox(0.246, 0.072, 0.024, 0.011), K.plastic);
  mb.position.copy(mir.position);
  mb.rotation.copy(mir.rotation);
  mb.translateZ(-0.0135);
  g.add(mb);
  {
    const top = Math.min(my + (c.cabin === 'gt' ? 0.2 : 0.095), roofAt(0.02, mz - 0.03) - 0.012),
      h = Math.max(0.02, top - my - 0.02);
    b.add(K.plastic, at(new THREE.CylinderGeometry(0.007, 0.01, h, 14), 0.02, my + 0.02 + h / 2, mz - 0.025, 0.12));
  }
  b.meshes(g, false);
  yield;
  // where a stored body closes in ahead of the doors, their panels end there instead of reaching through it
  if (sh.skin) {
    let zf = eye.z - 0.92;
    while (zf < eye.z - 0.5 && !(sh.skin(zf, hy - 0.05) < 2 && sh.skin(zf, hy - 0.05) > zx + 0.05)) zf += 0.02;
    for (const o of g.children) {
      const p = o.geometry?.attributes.position;
      if (!p) continue;
      for (let i = 0; i < p.count; i++)
        if (Math.abs(p.getX(i)) > Math.max(zx - 0.06, w / 2 + 0.003) && p.getZ(i) < zf && p.getY(i) > hy - 0.3) p.setZ(i, zf);
    }
  }
  if (c.lhd) {
    g.scale.x = -1;
    for (const k in screens) {
      const uv = screens[k].geometry.attributes.uv;
      for (let i = 0; i < 4; i++) uv.setX(i, 1 - uv.getX(i));
    }
  }
  return { ip: g, wheel, screens, mir, style: st };
}

/* Full-face helmet: smooth shell with chin bar, wrapped visor, pivots, vents */
const shellM = P({ color: 0x9b9a98, metalness: 0.55, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.04 }),
  visor = P({ color: 0x050608, roughness: 0.04, clearcoat: 1, envMapIntensity: 1.6 }),
  strip = S({ color: 0x0a0a0b, roughness: 0.3 });
export function buildHelmet(M, Bag) {
  const b = new Bag(),
    pt = (th, ph, o = 0) => {
      // th: around (0 = forward), ph: elevation
      const c = Math.cos(ph),
        f = Math.cos(th),
        y = Math.sin(ph);
      let x = Math.sin(th) * c * 0.112,
        z = -f * c * (f > 0 ? 0.132 : 0.138),
        yy = y > 0 ? y * 0.122 : y * 0.128;
      if (f > 0 && y < -0.1) z -= 0.014 * f * Math.min(1, (-y - 0.1) * 3) * c; // chin bar
      if (y < -0.35) {
        const k = Math.min(1, (-y - 0.35) * 1.4);
        x *= 1 - 0.1 * k + 0.12 * k * k;
      }
      const l = Math.hypot(x, yy, z) || 1,
        k = 1 + o / l;
      return [x * k, yy * k, z * k];
    };
  const patch = (t0, t1, p0, p1, o, n = 40, m = 16, taper) => {
    const P = [],
      I = [];
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= m; j++) {
        const th = lerp(t0, t1, i / n),
          e = taper ? taper(Math.abs(th)) : 1,
          mid = (p0 + p1) / 2;
        P.push(...pt(th, mid + (lerp(p0, p1, j / m) - mid) * e, o));
      }
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++) {
        const a = i * (m + 1) + j,
          q = a + m + 1;
        I.push(a, a + 1, q, a + 1, q + 1, q);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setIndex(I);
    g.computeVertexNormals();
    return g;
  };
  b.add(shellM, patch(-Math.PI, Math.PI, -0.98, Math.PI / 2, 0, 64, 36));
  const tp = (a) => (a > 1.0 ? 1 - 0.62 * Math.min(1, (a - 1.0) / 0.5) : 1);
  b.add(visor, patch(-1.5, 1.5, -0.3, 0.36, 0.0035, 56, 12, tp));
  b.add(strip, patch(-1.12, 1.12, 0.24, 0.37, 0.0048, 44, 4));
  const ring = [];
  for (let i = 0; i < 48; i++) ring.push(pt((i / 48) * 6.2832, -0.96, 0.002));
  b.add(strip, tube(ring, 0.0055, 96, 8, true));
  for (const s of [-1, 1]) {
    for (const [t, p, r] of [
      [1.46, 0.1, 0.011],
      [1.36, 0.17, 0.008],
      [1.4, -0.07, 0.007],
    ]) {
      const q = pt(s * t, p, 0.005);
      const g = new THREE.CylinderGeometry(r, r, 0.006, 18);
      g.rotateZ(Math.PI / 2);
      b.add(M.chrome, g.translate(...q));
    }
    for (const [t, p] of [
      [0.42, 0.8],
      [0.36, 1.02],
    ]) {
      const q = pt(s * t, p, 0);
      b.add(strip, new THREE.SphereGeometry(0.0055, 10, 8).translate(...q));
    }
    b.add(strip, patch(s > 0 ? 0.3 : -0.5, s > 0 ? 0.5 : -0.3, -0.52, -0.45, 0.002, 8, 3));
  }
  return b.meshes(new THREE.Group());
}

// roll hoop that follows the inside of the roof, whatever the car's height
export function rollHoop(c, sh, eye) {
  const z = eye.z + 0.46,
    gap = 0.05,
    roof = (x) => castY(sh.tris, x, z) - gap,
    y0 = eye.y - 0.7,
    top = Math.min(eye.y + 0.12, roof(0)),
    wide = c.hw * 0.6,
    pts = [];
  for (let i = 0; i <= 40; i++) {
    // a squared-off arch, pulled in wherever the bodywork is lower
    const a = (i / 40) * Math.PI,
      x = Math.cos(a),
      y = Math.sin(a),
      X = Math.sign(x) * Math.abs(x) ** 0.45 * wide;
    pts.push([X, Math.min(lerp(y0, top, Math.abs(y) ** 0.45), roof(X)), z]);
  }
  return tube(pts, 0.02, 64, 8);
}
