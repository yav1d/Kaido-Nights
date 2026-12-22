// The "pilot" cockpit used by the sports coupes: one curved glass panel turned to the driver, full-width vent blade,
// carbon console with selector and rotary controller, leather-and-metal doors, and a carbon-spoked wheel with paddles.
import * as THREE from 'three';
const R = Math.PI;

// screens and dashboard
export function pilotDash({ K, b, g, at, rbox, sweep, tube, line, plane, w, dt, db, dx, wrap, screens, seam, eye }) {
  const h = 0.15,
    // high enough to be read over the wheel rim
    gy = Math.max(dt - 0.004, eye.y - 0.172),
    gz = db + 0.03,
    // the second half of the glass is hinged toward the driver
    a = 0.2,
    gw = 0.394,
    nw = 0.267,
    nx = dx - gw / 2 - 0.004 - (nw / 2 + 0.004) * Math.cos(a),
    nz = gz + (nw / 2 + 0.004) * Math.sin(a);
  for (const [x, z, pw, ry] of [
    [dx, gz, gw, 0],
    [nx, nz, nw, a],
  ]) {
    // metal back, then the black glass with a slim border
    b.add(K.metal, at(new THREE.BoxGeometry(pw + 0.016, h + 0.026, 0.006), x, gy, z - 0.018, -0.12, ry));
    b.add(K.screen, rbox(pw + 0.01, h + 0.02, 0.012, 0.005, x, gy, z - 0.009, -0.12, ry));
  }
  plane('gauge', gw, h, dx, gy, gz + 0.0005, -0.12, 0, K.screen, 0.001);
  plane('nav', nw, h, nx, gy, nz + 0.0005, -0.12, a, K.screen, 0.001);
  // plinth under the glass
  b.add(K.dark, rbox(0.34, 0.05, 0.1, 0.016, dx - 0.08, dt - 0.07, db - 0.03));
  // head-up display: light thrown on the windscreen, so it is drawn additively and has no housing
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(0.24, 0.08),
    new THREE.MeshBasicMaterial({ color: 0, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }),
  );
  m.position.set(dx, dt + 0.118, db - 0.2);
  m.rotation.x = -0.1;
  m.renderOrder = 7;
  g.add(m);
  screens.aux = m;
  b.add(K.dark, rbox(0.2, 0.006, 0.09, 0.003, dx, dt + 0.018, db - 0.16, 0.05));
  // vents: slim fins across the passenger side behind one long metal blade
  const y = dt - 0.089,
    e = (nx - nw / 2 - 0.03) / (w / 2);
  for (let i = -2; i <= 2; i++) if (i) b.add(K.plastic, tube(line(y + i * 0.0105, db - 0.019, 0.95, 24, -1, e), 0.0021, 30, 5));
  b.add(K.metal, tube(line(y, db - 0.006, 0.95, 24, -1, e), 0.0034, 36, 8));
  for (const u of [0.18, 0.5, 0.82]) {
    const x = (-0.95 + u * (e + 0.95)) * (w / 2);
    b.add(K.metal, rbox(0.011, 0.018, 0.014, 0.003, x, y, db + wrap(x) - 0.002));
  }
  // tall driver's vent at the door end, framed in metal
  const vx = w / 2 - 0.05,
    vy = dt - 0.142,
    vz = db + wrap(vx) + 0.014;
  b.add(K.dark, rbox(0.074, 0.082, 0.012, 0.01, vx, vy, vz - 0.004));
  b.add(
    K.metal,
    tube(
      [
        [vx - 0.03, vy + 0.036, vz + 0.006],
        [vx + 0.034, vy + 0.036, vz + 0.006],
        [vx + 0.026, vy - 0.036, vz + 0.006],
        [vx - 0.034, vy - 0.036, vz + 0.006],
      ],
      0.0028,
      60,
      8,
      true,
    ),
  );
  for (let i = -2; i <= 2; i++) b.add(K.plastic, rbox(0.054, 0.0026, 0.012, 0.001, vx, vy + i * 0.0125, vz + 0.003, 0.35));
  // centre vents, climate strip and its two rollers, hazard button
  const cx = nx - 0.005;
  for (const s of [-1, 1]) {
    b.add(K.dark, rbox(0.1, 0.034, 0.016, 0.006, cx + s * 0.058, dt - 0.148, db + 0.008));
    for (let i = -1; i <= 1; i++)
      b.add(K.plastic, rbox(0.088, 0.0026, 0.01, 0.001, cx + s * 0.058, dt - 0.148 + i * 0.0095, db + 0.016, 0.3));
    b.add(K.metal, rbox(0.104, 0.003, 0.006, 0.0012, cx + s * 0.058, dt - 0.1685, db + 0.015));
  }
  b.add(K.screen, rbox(0.21, 0.026, 0.01, 0.004, cx, dt - 0.196, db + 0.02, -0.1));
  for (let i = 0; i < 5; i++)
    b.add(K.btn, at(new THREE.BoxGeometry(0.011, 0.0012, 0.0006), cx - 0.07 + i * 0.035, dt - 0.196, db + 0.0256, -0.1));
  for (const s of [-1, 1])
    b.add(K.metal, at(new THREE.CylinderGeometry(0.012, 0.012, 0.026, 24), cx + s * 0.122, dt - 0.196, db + 0.016, 0, 0, R / 2));
  b.add(K.red, rbox(0.018, 0.012, 0.006, 0.002, cx, dt - 0.222, db + 0.02));
  // double stitching follows the pad above the passenger
  b.add(K.st, seam(line(dt - 0.2, db + 0.016, 0.93, 24, -1, e), 80));
}

// centre console: carbon deck sloping back between the seats
export function pilotConsole({ K, b, at, rbox, eye, tube }) {
  const t = 0.07,
    y0 = eye.y - 0.618,
    z0 = eye.z - 0.3,
    on = (geo, x, dz, up, ry = 0) => at(geo, x, y0 + up - dz * Math.sin(t), z0 + dz, t, ry);
  b.add(K.carbon, on(rbox(0.228, 0.022, 0.5, 0.008), 0, 0, 0));
  for (const s of [-1, 1]) b.add(K.metal, on(rbox(0.004, 0.026, 0.5, 0.0015), s * 0.115, 0, 0.001));
  // selector
  b.add(K.dark, on(rbox(0.062, 0.008, 0.11, 0.004), 0.05, -0.06, 0.014));
  b.add(K.metal, on(rbox(0.026, 0.05, 0.03, 0.009), 0.05, -0.05, 0.036));
  b.add(K.lea, on(rbox(0.042, 0.026, 0.066, 0.011), 0.05, -0.055, 0.067));
  b.add(K.stripe, on(rbox(0.006, 0.003, 0.05, 0.001), 0.05, -0.055, 0.081));
  // knurled controller with its ring of keys
  const cx = 0.052,
    cz = 0.075;
  b.add(K.metal, on(new THREE.CylinderGeometry(0.029, 0.031, 0.02, 40), cx, cz, 0.02));
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * 2 * R;
    b.add(K.dark, on(new THREE.BoxGeometry(0.0016, 0.013, 0.0016), cx + Math.cos(a) * 0.0303, cz + Math.sin(a) * 0.0303, 0.021));
  }
  b.add(K.screen, on(new THREE.CylinderGeometry(0.024, 0.024, 0.003, 36), cx, cz, 0.0312));
  for (const s of [-1, 1])
    for (let i = -1; i <= 1; i++) {
      b.add(K.plastic, on(rbox(0.018, 0.007, 0.024, 0.003), cx + s * 0.047, cz + i * 0.029, 0.013));
      b.add(K.btn, on(new THREE.BoxGeometry(0.008, 0.0006, 0.0014), cx + s * 0.047, cz + i * 0.029, 0.0169));
    }
  // start button in its own guard, and the drive mode keys beside it
  b.add(K.metal, on(new THREE.CylinderGeometry(0.023, 0.024, 0.008, 36), -0.055, -0.14, 0.014));
  b.add(K.red, on(new THREE.CylinderGeometry(0.0185, 0.0185, 0.008, 36), -0.055, -0.14, 0.019));
  for (let i = 0; i < 3; i++) {
    b.add(K.plastic, on(rbox(0.05, 0.007, 0.018, 0.003), -0.055, -0.095 + i * 0.023, 0.013));
    b.add(i === 1 ? K.red : K.btn, on(new THREE.BoxGeometry(0.02, 0.0007, 0.0016), -0.055, -0.095 + i * 0.023, 0.0171));
  }
  for (const s of [-1, 1])
    b.add(
      K.lum,
      tube(
        [
          [s * 0.119, y0 + 0.026, z0 - 0.25],
          [s * 0.119, y0 - 0.009, z0 + 0.25],
        ],
        0.0019,
        12,
        7,
      ),
    );
}

// doors: padded leather in the accent colour, angled metal pull, carbon blade
export function pilotDoor({ K, b, at, rbox, tube, seam, X, s, hy, z, eyeY, zx, w, dt, db }) {
  // kick panel: closes the space between the end of the dash and the door
  const gap = zx - w / 2 + 0.07;
  if (gap > 0.02) b.add(K.lea, rbox(gap, 0.5, 0.1, 0.012, s * (w / 2 + gap / 2 - 0.02), dt - 0.3, db - 0.05, -0.12));
  // carpet to the sill, and a lower door panel that meets it
  const fy = eyeY - 0.8,
    top = hy - 0.44,
    lean = 0.08;
  b.add(K.dark, at(new THREE.BoxGeometry(zx, 0.012, 1.7), (s * zx) / 2, fy, z - 0.35));
  if (top > fy)
    b.add(
      K.lea,
      rbox(
        0.02,
        (top - fy) / Math.cos(lean) + 0.03,
        1.7,
        0.008,
        X(0.012 - ((top - fy) * Math.tan(lean)) / 2),
        (top + fy) / 2,
        z - 0.35,
        0,
        0,
        -s * lean,
      ),
    );
  b.add(K.door, rbox(0.036, 0.2, 1.12, 0.016, X(0.0), hy - 0.228, z - 0.14, 0.03));
  // a deep armrest that rises toward the dash
  b.add(
    K.door,
    tube(
      [
        [X(0.016), hy - 0.21, z - 0.74],
        [X(-0.012), hy - 0.262, z - 0.58],
        [X(-0.034), hy - 0.318, z - 0.36],
        [X(-0.044), hy - 0.33, z - 0.08],
        [X(-0.04), hy - 0.33, z + 0.34],
      ],
      0.036,
      48,
      14,
    ),
  );
  for (const o of [0, 0.007])
    b.add(
      K.st,
      seam(
        [
          [X(-0.0195), hy - 0.152 - o, z - 0.55],
          [X(-0.0195), hy - 0.146 - o, z - 0.1],
          [X(-0.0195), hy - 0.144 - o, z + 0.36],
        ],
        60,
      ),
    );
  // carbon blade along the top, with a metal edge and the light line under it
  b.add(K.carbon, rbox(0.018, 0.042, 1.2, 0.006, X(-0.008), hy - 0.112, z - 0.14));
  b.add(K.metal, rbox(0.006, 0.0045, 1.2, 0.0015, X(-0.018), hy - 0.133, z - 0.14));
  b.add(K.lum, rbox(0.004, 0.0034, 1.1, 0.0008, X(-0.0175), hy - 0.1385, z - 0.14));
  // angular pull: two machined bars meeting in front, opening lever inside them
  const P = [
    [X(-0.012), hy - 0.168, z - 0.56],
    [X(-0.054), hy - 0.182, z - 0.52],
    [X(-0.064), hy - 0.212, z - 0.4],
    [X(-0.064), hy - 0.262, z - 0.22],
    [X(-0.03), hy - 0.3, z - 0.16],
  ];
  b.add(K.metal, tube(P, 0.0085, 40, 10));
  b.add(K.metal, rbox(0.012, 0.018, 0.1, 0.005, X(-0.026), hy - 0.222, z - 0.45, 0.16));
  b.add(K.dark, rbox(0.006, 0.036, 0.13, 0.004, X(-0.0185), hy - 0.23, z - 0.45, 0.16));
  // second row of switches and a metal speaker star
  for (let i = 0; i < 2; i++) b.add(K.metal, rbox(0.024, 0.004, 0.02, 0.0015, X(-0.046), hy - 0.292, z - 0.02 + i * 0.034));
  for (let i = 0; i < 6; i++)
    b.add(K.metal, at(new THREE.BoxGeometry(0.004, 0.002, 0.062), X(-0.018), hy - 0.43, z - 0.46, (i / 6) * R));
}

// wheel: carbon Y spokes, red thumb triggers, button pods, long paddles
export function pilotWheel({ K, q, at, rbox, tube }) {
  for (const s of [-1, 1]) {
    const sh = new THREE.Shape();
    sh.moveTo(0.045, 0.034);
    sh.lineTo(0.1, 0.046);
    sh.lineTo(0.162, 0.04);
    sh.lineTo(0.166, -0.006);
    sh.lineTo(0.128, -0.022);
    sh.lineTo(0.098, -0.052);
    sh.lineTo(0.082, -0.1);
    sh.lineTo(0.05, -0.122);
    sh.lineTo(0.034, -0.05);
    const e = new THREE.ExtrudeGeometry(sh, { depth: 0.009, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 2 });
    if (s < 0) {
      e.scale(-1, 1, 1);
      const p = e.attributes.position,
        n = e.attributes.normal;
      for (const A of [p, n])
        for (let i = 0; i < A.count; i += 3) {
          const t = [A.getX(i + 1), A.getY(i + 1), A.getZ(i + 1)];
          A.setXYZ(i + 1, A.getX(i + 2), A.getY(i + 2), A.getZ(i + 2));
          A.setXYZ(i + 2, ...t);
        }
    }
    q.add(K.carbon, e.translate(0, 0, -0.004));
    // metal edge along the top of the spoke
    q.add(
      K.metal,
      tube(
        [
          [s * 0.05, 0.039, 0.007],
          [s * 0.1, 0.05, 0.007],
          [s * 0.158, 0.044, 0.006],
        ],
        0.0022,
        20,
        7,
      ),
    );
    // thumb trigger
    q.add(K.red, rbox(0.034, 0.017, 0.02, 0.005, s * 0.079, 0.058, 0.004, 0.25, 0, s * 0.22));
    // button pod: gloss panel, four keys and a roller
    q.add(K.screen, rbox(0.066, 0.042, 0.006, 0.006, s * 0.109, 0.014, 0.01, 0, 0, s * 0.08));
    for (let i = 0; i < 4; i++) {
      const x = s * (0.094 + (i & 1) * 0.034),
        y = 0.025 - (i >> 1) * 0.021;
      q.add(K.plastic, rbox(0.024, 0.0135, 0.005, 0.003, x, y, 0.0135));
      q.add(K.btn, at(new THREE.BoxGeometry(0.009, 0.0012, 0.0006), x, y, 0.0163));
    }
    q.add(K.metal, at(new THREE.CylinderGeometry(0.0055, 0.0055, 0.011, 16), s * 0.111, 0.0145, 0.014));
    // long carbon paddles with a metal rim
    q.add(K.carbon, rbox(0.046, 0.15, 0.005, 0.002, s * 0.127, 0.028, -0.036, 0, 0, -s * 0.1));
    q.add(K.metal, rbox(0.005, 0.15, 0.008, 0.002, s * 0.151, 0.0305, -0.036, 0, 0, -s * 0.1));
  }
  // lower spoke
  q.add(K.metal, rbox(0.052, 0.07, 0.006, 0.0025, 0, -0.097, -0.004));
  q.add(K.dark, rbox(0.03, 0.05, 0.004, 0.002, 0, -0.099, 0.0005));
}
