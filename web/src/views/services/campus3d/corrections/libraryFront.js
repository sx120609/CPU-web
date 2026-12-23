// The terrace before the doors of 图书馆 and its great steps, off s15 and s06 and the satellite image: the slab lies flush
// with the fronts of the wings over an open, dark ground floor; three dark flights with two landings run up between pale
// cheeks. The upper flights stand free, the lowest one widens towards the square.
import { libStrip } from './facades-centre.js';

export const TERRACE = 4.8; // m, an estimate
const LAND = [[-0.2, 4.8], [-4.6, 3.2], [-6.35, 3.2], [-10.75, 1.6], [-12.5, 1.6], [-16.9, 0]]; // [d, height] at every break of the slope
const FREE = -10.75, SIDES = [(d) => 54 + 2.4 * Math.min(0, d - FREE) / 6.15, (d) => 65.2 - 4 * Math.min(0, d - FREE) / 6.15];

export function greatSteps(K, at, box) {
  const { addPrism, addCap, addBeam, addWalls, recWall, pip, clamp } = K, hi = !K.low, T = TERRACE, rect = (a0, a1, d0, d1) => [at(a0, d0), at(a1, d0), at(a1, d1), at(a0, d1)];
  const climb = (d) => { if (d >= LAND[0][0]) return T; for (let i = 1; i < LAND.length; i++) { const [p, h] = LAND[i - 1], [q, g] = LAND[i]; if (d >= q) return g + (h - g) * (d - q) / (p - q); } return 0; };
  // ---- terrace: floor, pale edge, rail; behind the edge the ground floor lies in the dark ----
  addCap('deck', rect(45.5, 69, 0, 9.5), T); addCap('libFrame', rect(45.5, 69, 0, 3.2), T - 1.2, true); addCap('deck', rect(45.5, 69, -0.6, 3.2), 0.1);
  box('libFrame', 45.5, 69, -0.02, 0.3, T - 1.2, 1.28, 'libFrame'); addWalls(libStrip(K), rect(45.5, 69, 3.2, 9.3), 0, T - 1.2);
  for (const [p, q] of [[45.6, 53.8], [65.4, 68.9]]) {
    box('glassClear', p, q, 0.12, 0.16, T + 0.12, 0.85); for (const y of [T + 1.02, T + 0.14]) box('metal', p, q, 0.1, 0.18, y, 0.06);
    for (let k = 0, n = Math.round((q - p) / 1.4); k <= n; k++) { const a = p + (q - p) * k / n; box('metal', a - 0.03, a + 0.03, 0.11, 0.17, T + 0.08, 0.95); }
    recWall(...at(p - 0.1, 0), ...at(q + 0.1, 0), 0, T + 1); // nobody walks in under the floor he would then stand on
  }
  // ---- flights ----
  const N = 11, ringOf = (o, i) => [at(SIDES[0](o), o), at(SIDES[1](o), o), at(SIDES[1](i), i), at(SIDES[0](i), i)];
  for (let f = 0; f < 3; f++) {
    const [p, h] = LAND[f * 2], [q, g] = LAND[f * 2 + 1], run = (p - q) / (N - 1);
    for (let k = 1; k < N; k++) step(p - k * run, p - (k - 1) * run + 0.02, h - (h - g) * k / N);
    if (f < 2) step(LAND[f * 2 + 2][0], q + 0.02, g);
  }
  function step(d, back, y) {
    addPrism('libRiser', ringOf(d, back), Math.max(0, y - 0.45), y, 'libStep');
    if (hi) { const [p, q] = [SIDES[0](d), SIDES[1](d)]; box('bedWall', p, q, d - 0.015, d + 0.05, y - 0.045, 0.05, 'bedWall'); } // darker nosings
  }
  { const p = [at(54, -0.2), at(65.2, -0.2), at(65.2, FREE), at(54, FREE)], C = K.buf('dark'), y = [T - 1, T - 1, 0.6, 0.6]; C.quadO(...p.map(([x, z], i) => [x, y[i], z, 0, 0]), 0, -1, 0); }
  // ---- cheeks ----
  const W = 0.5, B = K.buf('libFrame'), edge = LAND.map(([d, y], i) => ({ d: i === LAND.length - 1 ? d - 0.5 : d, y }));
  for (const s of [0, 1]) {
    const o = s ? 1 : -1, line = (d, k) => SIDES[s](d) + o * W * k, pt = (d, k, y, u) => { const [x, z] = at(line(d, k), d); return [x, y, z, u / 4, y / 4]; }, ax = at(1, 0), a0 = at(0, 0), nx = (ax[0] - a0[0]) * o, nz = (ax[1] - a0[1]) * o, dn = at(0, 1), fx = a0[0] - dn[0], fz = a0[1] - dn[1];
    edge.slice(1).forEach((b, i) => {
      const a = edge[i], low = a.d <= FREE + 0.01, up = low ? 0.72 : 0.98, ta = a.y + up, tb = b.y + up, ba = low ? 0 : a.y - 1, bb = low ? 0 : Math.max(0, b.y - 1);
      B.quadO(pt(a.d, 1, ba, -a.d), pt(b.d, 1, bb, -b.d), pt(b.d, 1, tb, -b.d), pt(a.d, 1, ta, -a.d), nx, 0, nz); B.quadO(pt(a.d, 0, a.y - 0.4, -a.d), pt(b.d, 0, b.y - 0.4, -b.d), pt(b.d, 0, tb, -b.d), pt(a.d, 0, ta, -a.d), -nx, 0, -nz);
      const flat = (ya, yb, n) => { const f = (d, k, y) => { const [x, z] = at(line(d, k), d); return [x, y, z, k * W / 4, -d / 4]; }; B.quadO(f(a.d, 0, ya), f(a.d, 1, ya), f(b.d, 1, yb), f(b.d, 0, yb), 0, n, 0); }; flat(ta, tb, 1); if (!low) flat(ba, bb, -1);
      if (i === 2) B.quadO(pt(b.d, 0, 0, 0), pt(b.d, 1, 0, W), pt(b.d, 1, tb, W), pt(b.d, 0, tb, 0), fx, 0, fz);
      if (i === edge.length - 2) B.quadO(pt(b.d, 0, 0, 0), pt(b.d, 1, 0, W), pt(b.d, 1, tb, W), pt(b.d, 0, tb, 0), fx, 0, fz);
      if (hi) { const r = (d, y) => { const [x, z] = at(line(d, 0.12), d); return [x, y, z]; }; addBeam('metal', r(a.d, ta + 0.2), r(b.d, tb + 0.2), 0.05); }
      recWall(...at(line(a.d, 0.5), a.d), ...at(line(b.d, 0.5), b.d), 0, Math.max(ta, tb));
    });
  }
  const terrace = rect(45.5, 69, 0, 9.5), foot = [...LAND.map(([d]) => at(SIDES[0](d), d)), ...LAND.map(([d]) => at(SIDES[1](d), d)).reverse()], o = at(0, 0), i = at(0, 1);
  const depth = (x, z) => (x - o[0]) * (i[0] - o[0]) + (z - o[1]) * (i[1] - o[1]);
  K.STEP_SURF.push((x, z) => pip(x, z, terrace) ? T : pip(x, z, foot) ? clamp(climb(depth(x, z)), 0.01, T) : 0);
}
