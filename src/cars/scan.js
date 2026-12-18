// Cars whose bodywork is a stored mesh instead of a lofted shell. The shell still exists for them: it is the
// template the cabin is fitted to, the shadow caster and the distant silhouette.
import * as THREE from 'three';
import tsurugi from './scans/tsurugi.bin';
const FILES = { tsurugi },
  SCAN = {};
export async function loadScans() {
  for (const [id, gz] of Object.entries(FILES)) {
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
    const out = { body: {}, wing: {}, wheelfr: {}, wheelrr: {} };
    for (const q of H.parts) {
      const P = new Uint16Array(buf, at + q.P, q.v * 3),
        N = new Int8Array(buf, at + q.N, q.v * 3),
        U = new Uint16Array(buf, at + q.U, q.v * 2),
        p = new Float32Array(q.v * 3),
        u = new Float32Array(q.v * 2),
        nr = new Float32Array(q.v * 3);
      for (let i = 0; i < q.v * 3; i++) {
        p[i] = q.mn[i % 3] + (P[i] / 65535) * q.sz[i % 3];
        nr[i] = N[i] / 127;
      }
      for (let i = 0; i < q.v * 2; i++) u[i] = q.uv[i % 2] + (U[i] / 65535) * q.uv[2 + (i % 2)];
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(p, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nr, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(u, 2));
      g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, at + q.I, q.i), 1));
      out[q.g][q.n] = { g, map: q.t < 0 ? null : tex[q.t] };
    }
    SCAN[id] = out;
  }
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
export function scanBody(c, { paint, pane, M, g, tail, lite }) {
  const s = SCAN[c.scan],
    B = s.body,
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
// same shape as buildWheel(): a spinning part and a fixed caliper, facing +x
export function scanWheel(c, front, color, cal) {
  const s = SCAN[c.scan][front ? 'wheelfr' : 'wheelrr'],
    spin = new THREE.Group(),
    caliper = new THREE.Group(),
    add = (to, k, m) => to.add(new THREE.Mesh(s[k].g, m));
  add(spin, 'tire', S({ map: s.tire.map, color: 0xb8babd, roughness: 0.9 }));
  add(spin, 'rim', S({ color, roughness: 0.34, metalness: 0.75 }));
  add(spin, 'disc', S({ map: s.disc.map, roughness: 0.4, metalness: 0.6 }));
  add(caliper, 'caliper', S({ color: cal, roughness: 0.4 }));
  return { spin, caliper };
}
