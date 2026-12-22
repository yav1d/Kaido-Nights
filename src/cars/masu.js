// Details that only the Masu RR has: engine cover, roof snorkel, sensor bar and side blades.
export function masuParts({ b, M, paint, sh, c, L, castY, tf, rbox, extrudeX }) {
  const all = sh.tris,
    Y = (x, d) => castY(all, x, d - L / 2);
  // engine cover: body-wide slats over the dark bay, with a warm glow from the block beneath
  const [d0, d1, w] = c.cover,
    n = 5;
  for (let i = 0; i < n; i++) {
    const d = d0 + ((i + 0.5) / n) * (d1 - d0),
      slope = Math.atan2(Y(0, d - 0.03) - Y(0, d + 0.03), 0.06);
    b.add(M.gloss, rbox(w * 2 - 0.02, 0.01, (d1 - d0) / n - 0.018, 0.003, 0, Y(0, d) + 0.016, d - L / 2, slope - 0.2));
  }
  for (const s of [-1, 1]) {
    const d = (d0 + d1) / 2,
      slope = Math.atan2(Y(w, d0) - Y(w, d1), d1 - d0);
    b.add(paint, rbox(0.03, 0.03, d1 - d0 + 0.04, 0.008, s * (w + 0.01), Y(w, d) + 0.01, d - L / 2, slope));
  }
  // roof snorkel feeding the engine, open at the front
  const r0 = c.roofF + 0.32,
    r1 = c.roofR + 0.02,
    y0 = Y(0, r0),
    prof = [
      [r0 - L / 2, y0 - 0.02],
      [r0 + 0.03 - L / 2, y0 + 0.042],
      [r0 + 0.3 - L / 2, Y(0, r0 + 0.3) + 0.046],
      [r1 - L / 2, Y(0, r1) + 0.012],
      [r1 - L / 2, Y(0, r1) - 0.03],
    ];
  b.add(M.gloss, extrudeX(prof, 0.22));
  b.add(M.void, rbox(0.18, 0.034, 0.02, 0.006, 0, y0 + 0.021, r0 - L / 2 + 0.012, -0.36));
  for (const x of [0]) b.add(M.gloss, rbox(0.006, 0.042, 0.026, 0.001, x, y0 + 0.021, r0 - L / 2 + 0.008, -0.36));
  // sensor bar above the windscreen
  const rs = c.roofF + 0.05;
  b.add(M.gloss, rbox(0.34, 0.03, 0.09, 0.012, 0, Y(0, rs) + 0.012, rs - L / 2, -0.1));
  for (const x of [-0.11, 0, 0.11])
    b.add(M.chrome, rbox(0.036, 0.011, 0.004, 0.002, x, Y(0, rs) + 0.013, rs - L / 2 - 0.045, -0.1));
  // blade standing off the body in front of each side intake
  for (const s of [-1, 1]) {
    const [a, e] = c.blade,
      z = a - L / 2,
      x = sh.sideX(z, 0.6);
    b.add(
      paint,
      extrudeX(
        [
          [z - 0.07, 0.3],
          [z + 0.03, 0.3],
          [z + 0.17, 0.79],
          [z + 0.08, 0.79],
        ],
        0.022,
        s * (x + 0.028),
      ),
    );
    for (const y of [0.38, 0.72]) b.add(M.gloss, rbox(0.05, 0.02, 0.05, 0.004, s * (x + 0.006), y, z + 0.01 + (y - 0.3) * 0.27));
    // small lamp in the trailing edge of the blade
    b.add(M.amber, rbox(0.006, 0.05, 0.008, 0.002, s * (x + 0.041), 0.55, z + e));
  }
}
