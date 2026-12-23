// The two housing estates across the road east of the stadium: the skyline seen from its seats.
// Positions, lengths and directions: satellite measurement 2026-12 (about 2 m). Heights: scaled off the photograph of the
// sports meeting of 2025 taken from the stand, with the camera fitted to the track, so good to a storey or two; towers
// hidden there take the height of their neighbours. Only the sides facing the campus have been seen.
// Each row: west end x, z, east end x, z, storeys of 3 m.
const GREY = [
  [590.1, 254.4, 634.9, 275.6, 24], [643.2, 274.0, 703.3, 296.0, 23], [709.1, 294.4, 749.4, 313.1, 23], [576.7, 311.6, 638.3, 335.9, 24], [564.1, 366.8, 608.4, 385.7, 23],
  [631.6, 384.3, 673.4, 403.2, 23], [711.6, 364.3, 749.4, 380.7, 23], [549.2, 434.0, 609.8, 456.0, 24], [611.7, 456.5, 665.8, 476.0, 23], [681.7, 414.2, 723.3, 430.8, 22],
], CREAM = [
  [526.8, 501.7, 570.7, 483.3, 23], [580.9, 530.3, 625.6, 513.2, 23], [631.8, 560.2, 675.7, 540.8, 23], [507.9, 561.8, 553.1, 545.7, 23], [555.8, 599.2, 600.7, 580.8, 20],
  [674.3, 599.1, 718.2, 578.4, 23], [484.3, 624.2, 529.2, 605.8, 23], [594.3, 644.1, 669.2, 605.9, 20], [719.3, 636.6, 751.7, 620.9, 20], [456.8, 679.2, 500.7, 660.8, 18],
  [521.8, 659.1, 564.2, 638.4, 17], [639.3, 694.1, 714.2, 655.9, 17], [434.3, 735.1, 478.2, 713.4, 18], [526.7, 731.5, 599.3, 691.0, 17], [559.3, 751.7, 633.2, 720.8, 17],
  [684.3, 744.1, 751.7, 708.4, 17],
];

export function eastTowers(K) {
  const pale = K.mat('tower:pale', '#c4c6c7', { roughness: 0.9 }), slate = K.mat('tower:slate', '#767a80', { roughness: 0.9 }), cream = K.mat('tower:cream', '#d2cdc1', { roughness: 0.9 }), clay = K.mat('tower:clay', '#bd8672', { roughness: 0.9 });
  const frame = ([x0, z0, x1, z1]) => { const L = Math.hypot(x1 - x0, z1 - z0), c = (x1 - x0) / L, s = (z1 - z0) / L, x = (x0 + x1) / 2, z = (z0 + z1) / 2; return { L, ang: Math.atan2(s, c), at: (u, v) => [x + c * u - s * v, z + s * u + c * v] }; };   // u eastwards along the slab, v to the south
  // Walls from an outline [u, v, key of the wall that starts here], then the roof.
  const raise = (F, plan, h) => {
    const p = plan.map(([u, v]) => F.at(u, v)), keys = new Map(plan.map((q, i) => [p[i], q[2]]));
    K.addFaces(p, { long: 'f:city' }, 0, h, { pick: (e) => keys.get(e.a) });
    K.addCap('roof:light', p, h); return p;
  };
  const box = (key, F, u0, u1, v0, v1, y0, y1) => { const [x, z] = F.at((u0 + u1) / 2, (v0 + v1) / 2); K.addBox(key, x, y0, z, Math.abs(u1 - u0), Math.abs(v1 - v0), y1 - y0, F.ang); };

  // Grey slabs: bays that step back and forth between tall pale piers, blank end walls, an open frame along the roof edge.
  for (const q of GREY) {
    const F = frame(q), h = q[4] * 3, a = F.L / 2, W = 5.4, n = F.L > 62 ? 6 : 4, w = F.L / n, d = (i) => W - (i % 2) * 1.5, plan = [];
    for (let i = 0; i < n; i++) plan.push([-a + i * w, -d(i), 'f:cityG'], [-a + (i + 1) * w, -d(i), i < n - 1 ? 'f:cityG' : pale]);
    for (let i = n - 1; i >= 0; i--) plan.push([-a + (i + 1) * w, d(i), 'f:cityG'], [-a + i * w, d(i), i ? 'f:cityG' : pale]);
    raise(F, plan, h);
    for (const s of [-1, 1]) {
      for (let i = 0; i <= n; i++) { const u = -a + i * w; box(pale, F, u - 0.55, u + 0.55, s * (W - 1.6), s * (W + 0.45), 0, h + 3); }
      box(pale, F, -a - 0.4, a + 0.4, s * (W - 0.3), s * (W + 0.7), h + 3, h + 3.5);
      box(slate, F, s * a, s * (a + 0.12), -W + 0.8, -W + 3.6, 0, h);   // darker strip on the end wall
      if (!K.low) box(pale, F, -a, a, s * (W - 2.5), s * (W - 2.2), h + 3.05, h + 3.45);
    }
    for (const u of [-a / 2, a / 2]) box(pale, F, u - 4, u + 4, -2.6, 2.6, h, h + 4.4);
  }

  // Cream blocks: two wings with small windows and blank ends, dark balcony slots, and between them on the campus side a
  // terracotta stair tower that stands forward and rises over the roof. The long ones are two such blocks in a row.
  for (const q of CREAM) {
    const F = frame(q), h = q[4] * 3, W = 5.2, n = F.L > 68 ? 2 : 1, w = F.L / n, plan = [];
    for (let i = 0; i < n; i++) {
      const c = -F.L / 2 + (i + 0.5) * w, a = w / 2;
      plan.push([c - a, -W, 'f:city'], [c - 6.6, -W, cream], [c - 6.6, -W + 2.6, 'f:cityB'], [c - 4, -W + 2.6, clay], [c - 4, -W - 2, 'f:cityB'], [c, -W - 2, clay], [c + 4, -W - 2, clay], [c + 4, -W + 2.6, 'f:cityB'], [c + 6.6, -W + 2.6, cream], [c + 6.6, -W, 'f:city']);
    }
    plan.push([F.L / 2, -W, cream]);
    for (let i = n - 1; i >= 0; i--) { const c = -F.L / 2 + (i + 0.5) * w, a = w / 2; plan.push([c + a, W, 'f:cityB'], [c + a - 7, W, clay], [c + a - 7, W - 1.4, 'f:city'], [c - a + 7, W - 1.4, clay], [c - a + 7, W, 'f:cityB']); if (!i) plan.push([c - a, W, cream]); }
    const p = raise(F, plan, h); if (!K.low) K.addParapet(cream, p, h, 1.1, 0.3);
    for (let i = 0; i < n; i++) { const c = -F.L / 2 + (i + 0.5) * w; box(clay, F, c, c + 4, -W - 2, 0, h, h + 5); box(clay, F, c - 4, c, -W - 2, 0, h, h + 2.6); box(clay, F, c + 6.6, c + w / 2 - 5, 0.6, W - 1.6, h, h + 2.2); }
    for (const s of [-1, 1]) box(slate, F, s * F.L / 2, s * (F.L / 2 + 0.1), -W + 3.2, -W + 3.9, 3, h - 2);   // the row of narrow windows on the end wall
  }
}
