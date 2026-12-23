// Lake ends of 求实楼 and 求新楼 off s43, taken across the water: a brick band runs the whole width of the gable; under it stand
// white columns with rows of panes between them, then the corner next to 求真楼 is open, a tall portal whose slab has a round
// hole in it. On the roof the canopy of that wing ends in a brick frame.
import { greyBrick, libPane, teachGrid } from './facades-centre.js';
import { pierced } from './openings.js';

const ROWS = [3.15, 7.1, 11.05, 15, 19.5], SLAB = 19.6, TOP = 21.3, LOW = 14;
// cols: the white columns, the last one the edge of the low bay; W: depth of the end block; loggia: the opening in the outer top corner
export const LAKE = {
  B: { cols: [9.6, 14.5, 20.5, 26.5, 32.3, 36.3, 41.8], W: 14.4, loggia: [0.9, 3.6], sign: 6.3, wing: 44.4 },
  D: { cols: [9.9, 15.2, 20.7, 25.9, 31.1, 34.7, 39.3], W: 14.6, loggia: [1.5, 4.6], sign: 6.6, wing: 47 },
};

export function lakeEnd(K, letter, pt, V2, box) {
  const { cols, W, loggia, sign, wing } = LAKE[letter], hi = !K.low, brick = greyBrick(K), pane = libPane(K), grid = teachGrid(K), full = cols[5], lowV = cols[6], at = (v, o) => pt(-o, v);
  const o = pt(0, 0), i = pt(1, 0), nx = o[0] - i[0], nz = o[1] - i[1], rect = (u0, u1, v0, v1) => [pt(u0, v0), pt(u1, v0), pt(u1, v1), pt(u0, v1)];
  // ---- gable ----
  pierced(K, brick, at, 0, cols[0], 0, TOP, [{ u0: loggia[0], u1: loggia[1], y0: 14.9, y1: 18.7, deep: 0.9 }], { tile: 16 }); box(pane, 0.86, 0.9, loggia[0], loggia[1], 14.9, 3.8); box('metal', 0.05, 0.1, loggia[0], loggia[1], 15.9, 0.06);
  pierced(K, brick, at, cols[0], full, SLAB, TOP, [], { tile: 16, hit: false }); K.recWall(...at(cols[0], 0), ...at(lowV, 0), 0, LOW);
  const Q = K.buf(grid), bay = (v0, v1, y0, y1, row, part = 0) => { const n = Math.max(1, Math.round((v1 - v0) / 2.9)), P = (v, y, a, b) => { const [x, z] = at(v, -0.12); return [x, y, z, a, b]; }; Q.quadO(P(v0, y0, 0, (row + part) / 4), P(v1, y0, n / 8, (row + part) / 4), P(v1, y1, n / 8, (row + 1) / 4), P(v0, y1, 0, (row + 1) / 4), nx, 0, nz); };
  cols.slice(1).forEach((v1, k) => { const v0 = cols[k], low = k === 5; bay(v0, v1, 0.4, ROWS[0], 0, 0.3); for (let r = 0; r < (low ? 2 : 4); r++) bay(v0, v1, ROWS[r], ROWS[r + 1], r); if (low) bay(v0, v1, ROWS[2], LOW, 2); });
  cols.forEach((v, k) => box('trim:white', -0.3, 0.2, v - 0.2, v + 0.2, 0, k === 6 ? LOW : SLAB)); box('trim:white', 0, 0.2, cols[0], full, SLAB - 0.12, 0.12); box('plinth', -0.02, 0.2, cols[0], lowV, 0, 0.4);
  // ---- the low bay and the portal ----
  K.addWalls(brick, rect(0.2, W, full, lowV), 0, LOW); K.addCap('roof:mid', rect(0.1, W, full, lowV), LOW); for (const y of hi ? [0.5, 0.95] : [0.95]) { box('metal', 0.1, 0.16, full, lowV, LOW + y, 0.05); box('metal', 0.1, W, lowV - 0.12, lowV - 0.06, LOW + y, 0.05); }
  if (hi) for (let u = 0.1; u < W; u += 1.4) box('metal', u, u + 0.05, lowV - 0.12, lowV - 0.07, LOW, 0.95);
  const roof = rect(0, W, full, V2), c = [W / 2, (lowV + V2 - 1.6) / 2], n = hi ? 32 : 16, circle = (r) => Array.from({ length: n }, (_, k) => pt(c[0] + Math.cos(k / n * Math.PI * 2) * r, c[1] + Math.sin(k / n * Math.PI * 2) * r)), hole = circle(4.1), rim = circle(4.45);
  K.addWalls(brick, roof, SLAB, TOP); K.addCap('roof:dark', roof, TOP, false, [hole]); if (hi) K.addParapet('trim:grey', roof, TOP, 0.06, 0.45); K.addCap('concrete', roof, SLAB, true, [hole]);
  K.addWalls('trim:white', hole, SLAB - 0.5, TOP, undefined, true); K.addWalls('trim:white', rim, SLAB - 0.5, SLAB); K.addCap('trim:white', rim, SLAB - 0.5, true, [hole]);
  box(brick, 0, 0.6, V2 - 1.8, V2, 0, SLAB); box(brick, 3.1, W, V2 - 1.6, V2, 0, SLAB); K.addCap('deck', rect(0, W, lowV, V2 - 0.2), 0.06);
  { const [x, z] = at(sign, 0.06); K.addSign(letter, x, 10.6, z, nx, nz, 2.5, { color: '#f2f1ec', family: '"Noto Sans SC", sans-serif', weight: 900, metal: 0.05 }); }
  // ---- roof: the brick frame at the end of the canopy, flues, and on 求实楼 a mast ----
  const f0 = wing - 11, f1 = wing + 1.3, soffit = 25.5; box(brick, 27.7, 34, f0 - 0.4, f1, soffit, 0.5, 'roof:light'); K.addCap('trim:white', rect(27.7, 34, f0 - 0.4, f1), soffit, true);
  for (const [u, v, d] of [[28, f0, 1.8], [28, f0 + 3, 0.5], [28, wing - 2, 2], [33.2, f0, 0.8]]) box(brick, u, u + 0.8, v, v + d, 20, soffit - 20); if (letter === 'B') box(brick, 28, 28.5, f0, wing, soffit - 1.1, 1.1);
  const flue = (u, v, y0, y1) => { const [x, z] = pt(u, v); K.addCyl('trim:grey', x, y0, z, 0.28, y1 - y0, hi ? 10 : 6); };
  if (letter === 'B') {
    for (const [k, t] of [1.2, 2.6, 3.4, 5.2, 7.4, 9.6].entries()) flue(32, f0 + t, 20, 28 + (k % 3 ? 0 : 0.7)); for (const v of [4.9, 6.6, 7.4]) flue(5, v, 20, 24.2);
    const m = pt(7, 13.5), top = 30.5; for (let k = 0; k < 3; k++) { const a = k * 2.094, p = (y) => [m[0] + Math.cos(a) * 0.45, y, m[1] + Math.sin(a) * 0.45], q = (y) => [m[0] + Math.cos(a + 2.094) * 0.45, y, m[1] + Math.sin(a + 2.094) * 0.45]; K.addBeam('metal', p(20), p(top), 0.08); for (let y = 20; hi && y < top - 1; y += 1.5) K.addBeam('metal', p(y), q(y + 1.5), 0.04); }
  } else for (const v of [33, 34.2]) flue(18, v, 20, 24);
}
