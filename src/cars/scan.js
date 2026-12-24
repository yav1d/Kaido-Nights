// Cars whose bodywork is a stored mesh instead of a lofted shell. The shell still exists for them: it is the
// template the cabin is fitted to, the shadow caster and the distant silhouette.
import * as THREE from 'three';
import tsurugi from './scans/tsurugi.bin';
import falke from './scans/falke.bin';
import basalt from './scans/basalt.bin';
import sidewinder from './scans/sidewinder.bin';
import soprano from './scans/soprano.bin';
import corsaro from './scans/corsaro.bin';
import ostro from './scans/ostro.bin';
import helix from './scans/helix.bin';
import brisa from './scans/brisa.bin';
import raijin from './scans/raijin.bin';
import vortex from './scans/vortex.bin';
import kestrel from './scans/kestrel.bin';
import saetta from './scans/saetta.bin';
import kazan from './scans/kazan.bin';
import shiro from './scans/shiro.bin';
import homura from './scans/homura.bin';
import hayate from './scans/hayate.bin';
import varan from './scans/varan.bin';
import bastion from './scans/bastion.bin';
import orrery from './scans/orrery.bin';
import hati from './scans/hati.bin';
import munja from './scans/munja.bin';
import grizzly from './scans/grizzly.bin';
import battuta from './scans/battuta.bin';
import wiesel from './scans/wiesel.bin';
import ryusei from './scans/ryusei.bin';
import gepard from './scans/gepard.bin';
import mallard from './scans/mallard.bin';
import obsidian from './scans/obsidian.bin';
import scarlatto from './scans/scarlatto.bin';
import bufera from './scans/bufera.bin';
import rattler from './scans/rattler.bin';
import vesta from './scans/vesta.bin';
import terrier from './scans/terrier.bin';
import narae from './scans/narae.bin';
import liberty from './scans/liberty.bin';
import fenrir from './scans/fenrir.bin';
import autan from './scans/autan.bin';
import anvil from './scans/anvil.bin';
import suzaku from './scans/suzaku.bin';
import chinook from './scans/chinook.bin';
import moccasin from './scans/moccasin.bin';
import thornbury from './scans/thornbury.bin';
import hachi from './scans/hachi.bin';
import adler from './scans/adler.bin';
import tsubasa from './scans/tsubasa.bin';
import folgore from './scans/folgore.bin';
import sterling from './scans/sterling.bin';
import aurelio from './scans/aurelio.bin';
import karwendel from './scans/karwendel.bin';
import zenshi from './scans/zenshi.bin';
import takumi from './scans/takumi.bin';
import ardente from './scans/ardente.bin';
import sonata from './scans/sonata.bin';
import marlin from './scans/marlin.bin';
import burrasca from './scans/burrasca.bin';
import fjord from './scans/fjord.bin';
import onibi from './scans/onibi.bin';
import taka from './scans/taka.bin';
import washi from './scans/washi.bin';
import yamikage from './scans/yamikage.bin';
import cormorant from './scans/cormorant.bin';
import osprey from './scans/osprey.bin';
import gams from './scans/gams.bin';
import sleipnir from './scans/sleipnir.bin';
import natter from './scans/natter.bin';
import colubro from './scans/colubro.bin';
import serval from './scans/serval.bin';
import gannet from './scans/gannet.bin';
import rapido from './scans/rapido.bin';
import kurogane from './scans/kurogane.bin';
import arashi from './scans/arashi.bin';
import kasumi from './scans/kasumi.bin';
import omaggio from './scans/omaggio.bin';
import petrel from './scans/petrel.bin';
import ponente from './scans/ponente.bin';
import tempesta from './scans/tempesta.bin';
import kelpie from './scans/kelpie.bin';
import garbino from './scans/garbino.bin';
import hachiman from './scans/hachiman.bin';
import lirica from './scans/lirica.bin';
import grifone from './scans/grifone.bin';
import grouse from './scans/grouse.bin';
import kittiwake from './scans/kittiwake.bin';
import gyr from './scans/gyr.bin';
import dohle from './scans/dohle.bin';
import kitsunebi from './scans/kitsunebi.bin';
import centuria from './scans/centuria.bin';
import reiher from './scans/reiher.bin';
import yeoubi from './scans/yeoubi.bin';
import mamba from './scans/mamba.bin';
import brezza from './scans/brezza.bin';
import nonno from './scans/nonno.bin';
import dofu from './scans/dofu.bin';
import forelle from './scans/forelle.bin';
import tramontane from './scans/tramontane.bin';
import kondor from './scans/kondor.bin';
import albatros from './scans/albatros.bin';
import akaoni from './scans/akaoni.bin';
import shirasagi from './scans/shirasagi.bin';
import uhu from './scans/uhu.bin';
import libeccio from './scans/libeccio.bin';
import cavallona from './scans/cavallona.bin';
import polvere from './scans/polvere.bin';
import kuroi from './scans/kuroi.bin';
import maestral from './scans/maestral.bin';
import agedashi from './scans/agedashi.bin';
import possum from './scans/possum.bin';
import raikou from './scans/raikou.bin';
import namiuchi from './scans/namiuchi.bin';
import risu from './scans/risu.bin';
import sperber from './scans/sperber.bin';
import murmel from './scans/murmel.bin';
import habicht from './scans/habicht.bin';
import kurama from './scans/kurama.bin';
import fafnir from './scans/fafnir.bin';
import tramonto from './scans/tramonto.bin';
import brucia from './scans/brucia.bin';
import gull from './scans/gull.bin';
import grackle from './scans/grackle.bin';
import jebi from './scans/jebi.bin';
import horangi from './scans/horangi.bin';
import komadori from './scans/komadori.bin';
import benikaze from './scans/benikaze.bin';
import delfino from './scans/delfino.bin';
import cuneo from './scans/cuneo.bin';
import bussard from './scans/bussard.bin';
import tritone from './scans/tritone.bin';
import taipan from './scans/taipan.bin';
import marder from './scans/marder.bin';
import milan from './scans/milan.bin';
import pixie from './scans/pixie.bin';
import manatee from './scans/manatee.bin';
import merganser from './scans/merganser.bin';
import melanzana from './scans/melanzana.bin';
import zanzara from './scans/zanzara.bin';
import eisen from './scans/eisen.bin';
import vulcano from './scans/vulcano.bin';
import bronto from './scans/bronto.bin';
import haneul from './scans/haneul.bin';
import cometa from './scans/cometa.bin';
import kodiak from './scans/kodiak.bin';
import mastiff from './scans/mastiff.bin';
import kogarashi from './scans/kogarashi.bin';
import nightjar from './scans/nightjar.bin';
import fujin from './scans/fujin.bin';
import halberd from './scans/halberd.bin';
import koma from './scans/koma.bin';
import taeyang from './scans/taeyang.bin';
import tabi from './scans/tabi.bin';
import akatsuki from './scans/akatsuki.bin';
import rinocero from './scans/rinocero.bin';
import dachs from './scans/dachs.bin';
import luchs from './scans/luchs.bin';
import bergwolf from './scans/bergwolf.bin';
import oni from './scans/oni.bin';
import warhawk from './scans/warhawk.bin';
import kolibri from './scans/kolibri.bin';
import kitsune from './scans/kitsune.bin';
import tancho from './scans/tancho.bin';
import yamaneko from './scans/yamaneko.bin';
import mozu from './scans/mozu.bin';
import isuka from './scans/isuka.bin';
import raiden from './scans/raiden.bin';
import akuma from './scans/akuma.bin';
import bison from './scans/bison.bin';
import tombo from './scans/tombo.bin';
import hagane from './scans/hagane.bin';
import norra from './scans/norra.bin';
import solene from './scans/solene.bin';
import fulmine from './scans/fulmine.bin';
import kagero from './scans/kagero.bin';
import zefiro from './scans/zefiro.bin';
import rims from './scans/rims.bin';
import racer1 from './scans/racer1.bin';
import racer2 from './scans/racer2.bin';
const FILES = {
    tsurugi,
    falke,
    basalt,
    sidewinder,
    soprano,
    corsaro,
    ostro,
    helix,
    brisa,
    raijin,
    vortex,
    kestrel,
    saetta,
    kazan,
    shiro,
    homura,
    hayate,
    varan,
    bastion,
    orrery,
    hati,
    munja,
    grizzly,
    battuta,
    wiesel,
    ryusei,
    gepard,
    mallard,
    obsidian,
    scarlatto,
    bufera,
    rattler,
    vesta,
    terrier,
    narae,
    liberty,
    fenrir,
    autan,
    anvil,
    suzaku,
    chinook,
    moccasin,
    thornbury,
    hachi,
    adler,
    tsubasa,
    folgore,
    sterling,
    aurelio,
    karwendel,
    zenshi,
    takumi,
    ardente,
    sonata,
    marlin,
    burrasca,
    fjord,
    onibi,
    taka,
    washi,
    yamikage,
    cormorant,
    osprey,
    gams,
    sleipnir,
    natter,
    colubro,
    serval,
    gannet,
    rapido,
    kurogane,
    arashi,
    kasumi,
    omaggio,
    petrel,
    ponente,
    tempesta,
    kelpie,
    garbino,
    hachiman,
    lirica,
    grifone,
    grouse,
    kittiwake,
    gyr,
    dohle,
    kitsunebi,
    centuria,
    reiher,
    yeoubi,
    mamba,
    brezza,
    nonno,
    dofu,
    forelle,
    tramontane,
    kondor,
    albatros,
    akaoni,
    shirasagi,
    uhu,
    libeccio,
    cavallona,
    polvere,
    kuroi,
    maestral,
    agedashi,
    possum,
    raikou,
    namiuchi,
    risu,
    sperber,
    murmel,
    habicht,
    kurama,
    fafnir,
    tramonto,
    brucia,
    gull,
    grackle,
    jebi,
    horangi,
    komadori,
    benikaze,
    delfino,
    cuneo,
    bussard,
    tritone,
    taipan,
    marder,
    milan,
    pixie,
    manatee,
    merganser,
    melanzana,
    zanzara,
    eisen,
    vulcano,
    bronto,
    haneul,
    cometa,
    kodiak,
    mastiff,
    kogarashi,
    nightjar,
    fujin,
    halberd,
    koma,
    taeyang,
    tabi,
    akatsuki,
    rinocero,
    dachs,
    luchs,
    bergwolf,
    oni,
    warhawk,
    kolibri,
    kitsune,
    tancho,
    yamaneko,
    mozu,
    isuka,
    raiden,
    akuma,
    bison,
    tombo,
    hagane,
    norra,
    solene,
    fulmine,
    kagero,
    zefiro,
    // not a body: the stored wheel designs, one part each
    rims,
    // nor are these: the people who drive
    racer1,
    racer2,
  },
  SCAN = {};
// Each body is read the first time a car that wears it is built: inline bytes in the single-file build, a file beside
// the page in the web build. A body that cannot be read leaves its car out of the game; a driver that cannot be read is
// replaced by a plain one.
const PENDING = {};
export const scanReady = (id) => !!SCAN[id];
export function needScans(ids, step) {
  const want = [...new Set(ids)].filter((id) => FILES[id] && !SCAN[id]);
  let n = 0;
  return Promise.allSettled(want.map((id) => (PENDING[id] ??= load(id)).then(() => step?.(++n, want.length)))).then((r) =>
    want.filter((id, i) => r[i].status === 'rejected' && (delete PENDING[id], !RACERS[id])),
  );
}
/** The two drivers, by the name the settings use. */
export const RACERS = { racer1: 'Racer', racer2: 'Racer girl' };
/** A driver sitting at the wheel, measured from the driver's eye: up close, or thinned out for rivals. */
export function scanRacer(id, lite) {
  const s = SCAN[id],
    q = s && (lite ? s.wing : s.body).suit;
  return q && { g: q.g, m: (s.suitM ??= S({ map: q.map, roughness: 0.55, metalness: 0.05 })) };
}
/** The stored wheel design of this name, once the file with all of them has been read. */
export const scanRim = (k) => SCAN.rims?.rims[k]?.g;
/** Forget a body, once no car wears it. It is read again the next time one does. */
export function freeScan(id) {
  delete SCAN[id];
  delete PENDING[id];
}
async function load(id) {
  const src = FILES[id],
    gz =
      typeof src === 'string'
        ? await fetch(src).then((r) => {
            if (!r.ok) throw Error(src);
            return r.arrayBuffer();
          })
        : src;
  const buf = await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
    n = new Uint32Array(buf, 0, 1)[0],
    H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))),
    at = 4 + n + ((4 - (n % 4)) % 4);
  const tex = await Promise.all(
    H.tex.map(async ([o, l]) => {
      const t = new THREE.CanvasTexture(
        await createImageBitmap(new Blob([new Uint8Array(buf, at + o, l)], { type: 'image/jpeg' })),
      );
      t.colorSpace = THREE.SRGBColorSpace;
      t.flipY = false;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
      return t;
    }),
  );
  const out = { ver: H.ver || 1, body: {}, wing: {}, roof: {}, wheelfr: {}, wheelrr: {}, wf: {}, wr: {}, rims: {} };
  for (const q of H.parts) {
    const P = new Uint16Array(buf, at + q.P, q.v * 3),
      N = new Int8Array(buf, at + q.N, q.v * 3),
      U = q.uv && new Uint16Array(buf, at + q.U, q.v * 2),
      p = new Float32Array(q.v * 3),
      u = new Float32Array(q.v * 2),
      nr = new Float32Array(q.v * 3);
    for (let i = 0; i < q.v * 3; i++) {
      p[i] = q.mn[i % 3] + (P[i] / 65535) * q.sz[i % 3];
      nr[i] = N[i] / 127;
    }
    if (U) for (let i = 0; i < q.v * 2; i++) u[i] = q.uv[i % 2] + (U[i] / 65535) * q.uv[2 + (i % 2)];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nr, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(u, 2));
    if (q.C != null) {
      // swatch colours are stored as painted; lighting needs them linear
      const C = new Uint8Array(buf, at + q.C, q.v * 3),
        l = new Float32Array(q.v * 3);
      for (let i = 0; i < l.length; i++) l[i] = (C[i] / 255) ** 2.2;
      g.setAttribute('color', new THREE.BufferAttribute(l, 3));
    }
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, at + q.I, q.i), 1));
    out[q.g][q.n] = { g, map: q.t < 0 ? null : tex[q.t], glow: q.e == null ? null : tex[q.e] };
  }
  SCAN[id] = out;
}
const S = (o) => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, ...o }),
  P = (o) => new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, ...o });
// which parts of the lamp picture give light: the main projector, faintly its two neighbours, and the LED strip
let litMap;
function lit(map) {
  if (litMap) return litMap;
  const C = document.createElement('canvas'),
    g = C.getContext('2d');
  C.width = C.height = 512;
  g.fillStyle = '#000';
  g.fillRect(0, 0, 512, 512);
  const disc = (x, y, r, a) => {
    const q = g.createRadialGradient(x, y, 0, x, y, r);
    q.addColorStop(0, `rgba(255,255,255,${a})`);
    q.addColorStop(0.55, `rgba(225,238,255,${a * 0.75})`);
    q.addColorStop(1, 'rgba(120,150,190,0)');
    g.fillStyle = q;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  disc(163, 237, 37, 1);
  disc(323, 198, 24, 0.22);
  g.drawImage(map.image, 4, 314, 310, 46, 4, 314, 310, 46);
  litMap = new THREE.CanvasTexture(C);
  litMap.colorSpace = THREE.SRGBColorSpace;
  litMap.flipY = false;
  return litMap;
}
// the paint map holds markers and shut lines too: only its light, colourless areas take the chosen colour
function paintMap(m, map) {
  m.map = map;
  m.side = THREE.DoubleSide;
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <map_fragment>',
      `vec3 tx=texture2D(map,vMapUv).rgb;float hi=max(tx.r,max(tx.g,tx.b)),lo=min(tx.r,min(tx.g,tx.b));
      float pw=(1.-smoothstep(.08,.22,hi-lo))*smoothstep(.04,.3,hi);diffuseColor.rgb=mix(tx,diffuseColor.rgb*min(tx*1.05,1.),pw);
      // the inside of the panels is bare, dark and dull
      if(!gl_FrontFacing)diffuseColor.rgb=vec3(.012);`,
    );
  };
  m.customProgramCacheKey = () => 'scanpaint';
}
// a body with one picture for everything: the paint takes the chosen colour, its pale stripes stay pale
function stripeMap(m, map) {
  m.map = map;
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <map_fragment>',
      `float lu=dot(texture2D(map,vMapUv).rgb,vec3(.333));
      diffuseColor.rgb=mix(diffuseColor.rgb*smoothstep(.0,.009,lu),vec3(.62,.64,.67),smoothstep(.05,.1,lu));
      if(!gl_FrontFacing)diffuseColor.rgb=vec3(.012);`,
    );
  };
  m.customProgramCacheKey = () => 'scanstripe';
}
// half width of the stored skin at a station (z) and height, so the cabin can be fitted inside it
const SIDE = {};
export function scanSide(id) {
  if (SIDE[id]) return SIDE[id];
  const C = 0.04,
    NZ = 150,
    NY = 48,
    g = new Float32Array(NZ * NY),
    set = SCAN[id]?.body || {};
  for (const k of ['paint', 'solid', 'skin', 'carbon', 'outer', 'glass', 'under']) {
    const q = set[k]?.g;
    if (!q) continue;
    const P = q.attributes.position.array,
      I = q.index.array;
    for (let i = 0; i < I.length; i += 3) {
      const [a, b, c] = [I[i] * 3, I[i + 1] * 3, I[i + 2] * 3],
        z0 = Math.min(P[a + 2], P[b + 2], P[c + 2]),
        z1 = Math.max(P[a + 2], P[b + 2], P[c + 2]),
        y0 = Math.min(P[a + 1], P[b + 1], P[c + 1]),
        y1 = Math.max(P[a + 1], P[b + 1], P[c + 1]),
        D = (P[b + 2] - P[a + 2]) * (P[c + 1] - P[a + 1]) - (P[c + 2] - P[a + 2]) * (P[b + 1] - P[a + 1]);
      if (Math.abs(D) < 1e-9 || P[a] < 0) continue;
      for (let m = Math.ceil(z0 / C); m <= z1 / C; m++)
        for (let n = Math.ceil(y0 / C); n <= y1 / C; n++) {
          const z = m * C - P[a + 2],
            y = n * C - P[a + 1],
            u = (z * (P[c + 1] - P[a + 1]) - (P[c + 2] - P[a + 2]) * y) / D,
            v = ((P[b + 2] - P[a + 2]) * y - z * (P[b + 1] - P[a + 1])) / D;
          if (u < 0 || v < 0 || u + v > 1 || n < 0 || n >= NY) continue;
          const e = (m + NZ / 2) * NY + n;
          g[e] = Math.max(g[e], P[a] + u * (P[b] - P[a]) + v * (P[c] - P[a]));
        }
    }
  }
  return (SIDE[id] = (z, y) => g[(Math.round(z / C) + NZ / 2) * NY + Math.round(y / C)] || 9);
}
const LINING = new THREE.MeshStandardMaterial({ color: 0x121314, roughness: 0.95, side: THREE.BackSide });
// newer files name each part after the material it wants, so they all share one recipe
// a lamp modelled as red glass over chrome reflectors: the glass stays see-through and glows with the brakes
function redGlass(tail) {
  const m = P({ color: 0x5a0306, roughness: 0.06, transparent: true, opacity: 0.62, depthWrite: false, emissive: 0xff1a0c });
  m.onBeforeRender = () => (m.emissiveIntensity = (tail.emissiveIntensity || 0) * 0.3);
  return m;
}
function plainBody(c, s, { paint, pane, M, g, tail, lite }) {
  const outer = [],
    lamp = s.body.head?.map,
    mats = {
      paint,
      solid: P({ vertexColors: true, roughness: 0.46, metalness: 0.1, clearcoat: 0.35, clearcoatRoughness: 0.3 }),
      // window surrounds that would block the driver's view: only there from outside
      outer: P({ vertexColors: true, roughness: 0.4, side: THREE.DoubleSide }),
      carbon: P({ map: M.carbon.map, roughness: 0.45, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.05 }),
      chrome: S({ color: 0xc9ccd0, roughness: 0.16, metalness: 1 }),
      gold: S({ color: 0xa08a52, roughness: 0.3, metalness: 1 }),
      glass: pane,
      wind: lite ? M.glass : M.wind,
      lens: M.clear,
      amber: P({ color: 0xc25a08, roughness: 0.1, transparent: true, opacity: 0.7, depthWrite: false }),
      red: c.redGlass
        ? redGlass(tail)
        : s.body.tail
          ? P({ color: 0x8a0408, roughness: 0.08, transparent: true, opacity: 0.55, depthWrite: false })
          : tail,
      led: S({ color: 0xffffff, emissive: c.ledColor || 0xeaf1ff, emissiveIntensity: 2.2 }),
      head: S({ map: lamp, emissive: 0xf4f7ff, emissiveMap: lamp, emissiveIntensity: c.headGlow || 0.9, roughness: 0.25 }),
      tail,
    },
    wing = new THREE.Group(),
    // a lift-off roof stored as its own part
    roof = Object.keys(s.roof || {}).length ? new THREE.Group() : null;
  if (s.body.paint?.map) stripeMap(paint, s.body.paint.map);
  if (s.body.skin)
    mats.skin = P({
      map: s.body.skin.map,
      color: 0xffffff,
      emissive: 0xffffff,
      emissiveMap: s.body.skin.glow,
      emissiveIntensity: 2.4,
      roughness: 0.42,
      metalness: 0.35,
      clearcoat: 0.3,
    });
  tail.side = THREE.DoubleSide;
  if (s.body.tail) {
    tail.map = tail.emissiveMap = s.body.tail.map;
    // plain light guides behind red glass keep their own red
    if (tail.map || !c.redGlass) tail.color.set(0xffffff);
  }
  for (const [to, set] of [
    [g, s.body],
    [wing, s.wing],
    [roof, roof && s.roof],
  ])
    for (const k in set || {}) {
      const m = mats[k] || S({ map: set[k].map, color: 0xa0a4a8, roughness: 0.6 }),
        o = new THREE.Mesh(set[k].g, m);
      o.receiveShadow = !m.transparent;
      to.add(o);
      if (k === 'outer' || k === 'wind') outer.push(o);
      // seen from the driver's seat the panels are plain dark lining
      if (!lite && (k === 'paint' || k === 'solid' || k === 'skin' || k === 'carbon')) g.add(new THREE.Mesh(set[k].g, LINING));
    }
  if (c.lightBar) g.add(new THREE.Mesh(lightBar(c.lightBar), mats.led));
  g.add(wing);
  if (roof) g.add(roof);
  return { wing, head: mats.head, outer, roof };
}
export function scanBody(c, ctx) {
  const { paint, pane, M, g, tail, lite } = ctx,
    s = SCAN[c.scan];
  if (s.ver > 1) return plainBody(c, s, ctx);
  const B = s.body,
    put = (to, q, m) => {
      const o = new THREE.Mesh(q.g, m);
      o.receiveShadow = !m.transparent;
      to.add(o);
      return o;
    };
  paintMap(paint, B.paint.map);
  const mat = {
    paint,
    red: S({ color: 0x8c1016, roughness: 0.45 }),
    carbon: P({
      map: B.carbon.map,
      color: 0xb4b8bd,
      roughness: 0.42,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      envMapIntensity: 0.8,
    }),
    mesh: S({ map: B.mesh.map, color: 0x222427, roughness: 0.6 }),
    head: S({ map: B.head.map, emissive: 0xf4f7ff, emissiveMap: lit(B.head.map), emissiveIntensity: 3.2, roughness: 0.25 }),
    tail,
    under: S({ map: B.under.map, color: 0x8a8c90, roughness: 0.85 }),
    lens: M.lens,
    wind: lite ? M.glass : M.wind,
    glass: pane,
    mask: S({ color: 0x060607, roughness: 0.35 }),
    grille: S({ map: B.grille.map, color: 0xa0a4a8, roughness: 0.6 }),
    black: S({ map: B.black.map, color: 0xa8abb0, roughness: 0.55 }),
  };
  tail.map = tail.emissiveMap = B.tail.map;
  tail.color.set(0xffffff);
  tail.side = THREE.DoubleSide;
  for (const k in B) put(g, B[k], mat[k]);
  const wing = new THREE.Group();
  for (const k in s.wing) put(wing, s.wing[k], mat[k]);
  g.add(wing);
  return { wing, head: mat.head };
}
// taller, wider rubber round the stored wheel, whose rim keeps its size and moves out to the new face
function bigTire(s, c) {
  if (s.big) return s.big;
  const seat = 0.302,
    R = c.wheelR,
    w = c.tireW || 1,
    t = s.tire.g.clone(),
    p = t.attributes.position;
  t.computeBoundingBox();
  const { min, max } = t.boundingBox,
    mid = (min.x + max.x) / 2;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i),
      z = p.getZ(i),
      r = Math.hypot(y, z),
      k = r > seat ? (seat + ((r - seat) * (R * c.tireK - seat)) / (R - seat)) / r : 1;
    p.setXYZ(i, mid + (p.getX(i) - mid) * w, y * k, z * k);
  }
  t.computeVertexNormals();
  const rim = s.rim.g.clone().translate((max.x - mid) * (w - 1), 0, 0);
  return (s.big = { ...s, tire: { g: t }, rim: { g: rim } });
}
// a glowing strip across the nose. half: from the middle outwards, x, bottom, top, z
function lightBar(half) {
  const v = [],
    x = [];
  [...half.slice(1).reverse().map(([a, ...r]) => [-a, ...r]), ...half].forEach(([a, lo, hi, z], i) => {
    v.push(a, lo, z, a, hi, z);
    const j = i * 2;
    if (i) x.push(j - 2, j - 1, j, j, j - 1, j + 1);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setIndex(x);
  g.computeVertexNormals();
  return g;
}
// same shape as buildWheel(): a spinning part and a fixed caliper, facing +x
export function scanWheel(c, front, color, cal) {
  const all = SCAN[c.scan],
    stored = all.ver > 1 ? all[front ? 'wf' : 'wr'] : all[front ? 'wheelfr' : 'wheelrr'],
    s = c.tireK ? bigTire(stored, c) : stored,
    spin = new THREE.Group(),
    caliper = new THREE.Group(),
    add = (to, k, m) => to.add(new THREE.Mesh(s[k].g, m));
  if (all.ver > 1) {
    // a part the source file did not have (a disc moulded into the caliper, say) is simply left out
    if (s.tire) add(spin, 'tire', S({ vertexColors: true, roughness: 0.92 }));
    if (s.rim) add(spin, 'rim', S({ color, roughness: 0.34, metalness: 0.75 }));
    if (s.disc) add(spin, 'disc', S({ color: 0x7d8085, roughness: 0.38, metalness: 0.8 }));
    if (s.trim) add(spin, 'trim', S({ vertexColors: true, roughness: 0.4, metalness: 0.3 }));
    if (s.caliper) add(caliper, 'caliper', S({ color: cal, roughness: 0.4 }));
    return { spin, caliper };
  }
  add(spin, 'tire', S({ map: s.tire.map, color: 0xb8babd, roughness: 0.9 }));
  add(spin, 'rim', S({ color, roughness: 0.34, metalness: 0.75 }));
  add(spin, 'disc', S({ map: s.disc.map, roughness: 0.4, metalness: 0.6 }));
  add(caliper, 'caliper', S({ color: cal, roughness: 0.4 }));
  return { spin, caliper };
}
