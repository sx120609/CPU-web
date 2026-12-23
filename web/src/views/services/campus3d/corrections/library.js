// 图书馆 and 药学博物馆: massing read off satellite imagery (December 2026), faces from site photos. Heights are estimates.
import { greyBrick, libPane, libStrip, paleGlass } from './facades-centre.js';
export const FRAME = { x: -228.2, z: -50.1, dx: 0.849, dz: 0.528, nx: -0.528, nz: 0.849, ang: Math.atan2(0.528, 0.849) };
// a runs east along the front, d inwards from the line of the colonnades.
export const at = (a, d) => [FRAME.x + FRAME.dx * a - FRAME.nx * d, FRAME.z + FRAME.dz * a - FRAME.nz * d];
const rect = (a0, a1, d0, d1) => [at(a0, d0), at(a1, d0), at(a1, d1), at(a0, d1)];
const ring = (...q) => q.map(([a, d]) => at(a, d));
const WEST = -8.9; // the west colonnade runs on for one bay, up to the museum (r46 and imagery)
export const LIBRARY = ring([0, 0], [45.5, 0], [45.5, 9], [69, 9], [69, 0], [110, 0], [110, 56], [86, 56], [86, 52], [17, 52], [17, 57], [-7, 57], [-7, 33], [17, 33], [17, 8.5], [0, 8.5]);
// Paving round the back, up to the car park.
export const BACK_YARD = ring([17, 57.4], [60, 60], [88, 56.4], [86, 52], [17, 52]);
export const GREEN_COURT = rect(0, 17, 8.5, 33);
export const MUSEUM = [[-248, -94], [-213, -74], [-222, -59], [-269, -63]];

// Pale podium slabs with 5 m joints, turned to the building. Caps are mapped at 8 m to the tile.
function slabs(K) {
  const c = K.mkCanvas(256, 256), g = c.getContext('2d'); g.fillStyle = '#d2c5ad'; g.fillRect(0, 0, 256, 256);
  const rn = K.mulberry(5); for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${rn() < 0.5 ? '120,112,88' : '255,252,238'},.10)`; g.fillRect(rn() * 256, rn() * 256, 3 + rn() * 14, 3 + rn() * 14); }
  g.fillStyle = 'rgba(112,104,80,.55)'; g.fillRect(0, 0, 256, 5); g.fillRect(0, 0, 5, 256);
  const t = K.canvasTex(c); t.repeat.set(1.6, 1.6); t.rotation = FRAME.ang; return t;
}
// Pale granite panels, 1 m by 0.67 m; walls are mapped at 4 m to the tile.
function panels(K) {
  const c = K.mkCanvas(256, 256), g = c.getContext('2d'), rn = K.mulberry(19); g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 6; y++) for (let x = 0; x < 4; x++) { g.fillStyle = `rgba(${rn() < 0.5 ? '90,84,74' : '255,255,255'},${rn() * 0.07})`; g.fillRect(x * 64, y * 256 / 6, 64, 256 / 6); }
  g.fillStyle = 'rgba(60,58,54,.34)'; for (let y = 0; y < 6; y++) g.fillRect(0, y * 256 / 6, 256, 1.5); for (let x = 0; x < 4; x++) g.fillRect(x * 64, 0, 1.5, 256);
  return K.canvasTex(c);
}
export const frameStone = (K) => { K.MAT.libFrame ||= K.plainMat('#f3f0e9', { map: panels(K), roughness: 0.85 }); return 'libFrame'; };

// Photos s15 and s47 (front), r49 (street side), r09 and u01 (back): a pale stone frame, open to the front and the back,
// stands over a recessed dark storey on a brick podium. Fractions of the front are measured on s47, which looks straight at it.
export function raiseLibrary(K, b) {
  const { addBox, addWalls, addCap, addPrism, addBeam, addParapet, addSlopedPrism, addSign, insetPoly, rectPoly, pip, clamp, MAT, plainMat } = K;
  const { dx, dz, nx, nz } = FRAME, fang = FRAME.ang, hi = !K.low;
  const box = (key, a0, a1, d0, d1, y0, h, cap) => { const [x, z] = at((a0 + a1) / 2, (d0 + d1) / 2); addBox(key, x, y0, z, a1 - a0, d1 - d0, h, fang, cap); };
  const P3 = (a, d, y) => { const [x, z] = at(a, d); return [x, y, z]; };
  frameStone(K); const brick = greyBrick(K), pane = libPane(K), strip = libStrip(K);
  MAT.libTerrace ||= plainMat('#ffffff', { map: slabs(K), roughness: 0.92 });
  MAT.libSkylight ||= plainMat('#27364d', { roughness: 0.18, metalness: 0.35 });
  K.mat('libStep', '#8f8a84', { map: MAT.stone.map }); K.mat('libRiser', '#c4bfb8', { map: MAT.stone.map }); // the fronts lie in shade for most of the day
  const podH = 9.6, frame0 = 13.5, top = 33.6, lintel = 1.7, A0 = 26, A1 = 86.5, D0 = 4, D1 = 52;

  // ---- podium: brick set back behind free pale piers, a stone lintel under a pale slab roof ----
  const wing = (walls, roof, holes = []) => {
    addWalls(strip, walls, 0, podH - lintel); addWalls('plinth', insetPoly(walls, -0.05), 0, 0.4);
    addWalls('libFrame', roof, podH - lintel, podH); addCap('libFrame', roof, podH - lintel, true, holes); addCap('libTerrace', roof, podH, false, holes); addParapet('libFrame', roof, podH, 0.5, 0.35);
    for (const h of holes) { addWalls(strip, h, 0, podH, undefined, true); addParapet('libFrame', insetPoly(h, -0.35), podH, 0.9, 0.35); }
  };
  wing(ring([0, 3.4], [45.5, 3.4], [45.5, 9.5], [29, 9.5], [29, 50.4], [18, 50.4], [18, 56], [-6, 56], [-6, 34], [18, 34], [18, 7.5], [0, 7.5]),
    ring([WEST, 0], [45.5, 0], [45.5, 9], [30, 9], [30, 52], [17, 52], [17, 57], [-7, 57], [-7, 33], [17, 33], [17, 8.5], [-6.6, 8.5], [WEST, 7.3]));
  wing(ring([69, 3.4], [110, 3.4], [110, 55], [87, 55], [87, 50.4], [82, 50.4], [82, 9.5], [69, 9.5]),
    ring([69, 0], [110, 0], [110, 56], [86, 56], [86, 52], [81, 52], [81, 9], [69, 9]), [rect(92, 101, 14, 28)]);
  addWalls(strip, rect(29, 82, 40, 50.4), 0, podH - lintel); addWalls('libFrame', rect(29.9, 81.1, 40, 52), podH - lintel, podH + 0.5); addCap('libTerrace', rect(29.9, 81.1, 9, 52), podH); addCap('libFrame', rect(29.9, 81.1, 50.4, 52), podH - lintel, true);
  // The first bay stands before the recess of the museum: a pier next to its glass, one at the back, and brick with a glazed door between that and the wing (r46).
  box('libFrame', WEST, WEST + 1, 0, 1.3, 0, podH - lintel); box('libFrame', -6.1, -5.1, 6.6, 7.6, 0, podH - lintel);
  box(brick, -5.4, 0.1, 8.1, 8.4, 0, podH - lintel); box(brick, 0, 0.3, 7.3, 8.4, 0, podH - lintel); box(pane, -4.9, -2.7, 8.02, 8.1, 0.1, 4.2); for (const a of [-4.9, -3.8, -2.7]) box('metal', a - 0.05, a + 0.05, 7.98, 8.1, 0.1, 4.2); for (const y of [2.5, 4.25]) box('metal', -4.95, -2.65, 7.98, 8.1, y, 0.1);
  for (let k = 0; k < 7; k++) { const a = 0.6 + k * 7.33; box('libFrame', a - 0.5, a + 0.5, 0, 1.3, 0, podH - lintel); if (k < 6) box('libFrame', 69.6 + k * 7.2 - 0.5, 69.6 + k * 7.2 + 0.5, 0, 1.3, 0, podH - lintel); }
  // Rails on the roof edge.
  for (const [p, q] of [[[WEST + 0.3, 7], [WEST + 0.3, 0.3]], [[WEST + 0.3, 0.3], [45, 0.3]], [[69.5, 0.3], [109.5, 0.3]], [[109.7, 0.3], [109.7, 55.5]]]) {
    for (const y of hi ? [0.72, 0.9, 1.08, 1.28] : [0.9, 1.28]) addBeam('metal', P3(...p, podH + y), P3(...q, podH + y), y > 1.2 ? 0.08 : 0.045);
    const n = Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / (hi ? 1.9 : 3.8)); for (let k = 0; k <= n; k++) { const t = k / n, a = p[0] + (q[0] - p[0]) * t, d = p[1] + (q[1] - p[1]) * t; box('metal', a - 0.035, a + 0.035, d - 0.035, d + 0.035, podH + 0.5, 0.78); }
  }
  // Street side: a solid pale wall with two pairs of loggias, a slot, and the ramp up to the side door.
  box('libFrame', 108.8, 110.3, 0, 56.3, 0, podH - 0.02);
  for (const d of [22.4, 28.6]) for (const y of [0.5, 5]) { box(pane, 110.26, 110.36, d, d + 4.2, y, 3.6); box('metal', 110.3, 110.42, d, d + 4.2, y + 1.05, 0.07); }
  box(pane, 110.26, 110.36, 45, 46.6, 1, 3.6);
  // Back: the strips stand in brick under the pale band, the back door is a dark recess.
  box('dark', 43.5, 51, 50.3, 50.5, 0.1, 4.4); box(pane, 44.2, 50.3, 50.45, 50.6, 0.1, 3.2); box('libFrame', 43, 51.5, 50.4, 52.6, 4.4, 0.4);

  // ---- hall between the wings, two tall columns up to the frame ----
  const terH = 4.8, HF = 9.5;
  box(pane, 45.5, 69, HF - 0.1, HF, 0, frame0); for (const a of [46.4, 68.1]) box(brick, a - 0.9, a + 0.9, HF - 0.4, HF, 0, frame0);
  for (const a of [52.1, 60.6]) box('libFrame', a - 0.65, a + 0.65, 4.4, 5.7, terH, frame0 - terH);
  box('libFrame', 53.6, 59.2, HF - 2.2, HF, terH + 3.1, 0.35); for (const a of [55.4, 57.4]) box('metal', a - 0.04, a + 0.04, HF - 0.2, HF - 0.12, terH, 3.1);
  // Recessed storey: brick with strips of glass between pale piers, dark behind the roof edge.
  const low = [[29, 45.5], [69, 83.5]];
  for (const [a0, a1] of low) { box(brick, a0, a1, 7, 12, podH, frame0 - podH); box(pane, a0 + 0.8, a1 - 0.8, 6.95, 7.05, podH + 0.9, frame0 - podH - 1.4); for (let a = a0 + 0.4; a <= a1; a += (a1 - a0 - 0.8) / 2) box('libFrame', a - 0.4, a + 0.4, 6.7, 7, podH, frame0 - podH); }
  addWalls(brick, rect(29, 83.5, 11.9, 48.5), podH, frame0); box(pane, 32, 81, 48.5, 48.6, podH + 0.7, frame0 - podH - 1.2);
  for (let a = 32; a <= 81; a += 9.8) box('libFrame', a - 0.4, a + 0.4, 48.4, 48.8, podH, frame0 - podH);
  for (const a of [28.95, 83.45]) box(pane, a, a + 0.1, 14, 44, podH + 0.7, frame0 - podH - 1.2);

  // ---- upper block ----
  const H = top + 1 - frame0, W = A1 - A0, set = 0.95;
  // Side slabs with their tall recess: brick returns, three storeys of glass, a stone balcony near the top.
  for (const [a0, a1] of [[A0, A0 + 1.8], [A1, A1 - 1.8]]) {
    const s = Math.sign(a1 - a0), r = [18.5, 41.5], p = ring([a0, D0], [a1, D0], [a1, D1], [a0, D1], [a0, r[1]], [a0 + s * 1.7, r[1]], [a0 + s * 1.7, r[0]], [a0, r[0]]);
    addWalls('libFrame', p, frame0, frame0 + H); addCap('libFrame', p, frame0 + H);
    const bx = (key, o0, o1, d0, d1, y0, h) => box(key, Math.min(a0 + s * o0, a0 + s * o1), Math.max(a0 + s * o0, a0 + s * o1), d0, d1, y0, h);
    bx(brick, 1.6, 1.68, r[0], r[1], frame0, H - 2.4); bx('libFrame', 0, 1.7, r[0], r[1], frame0 + H - 2.4, 2.4); bx('libFrame', 0, 1.7, r[0], r[1], frame0, 1.5);
    for (const y of [16, 20.6, 25]) bx(pane, 1.45, 1.6, 21, 34, y, 3.5);
    bx(pane, 1.45, 1.6, 21, 38, 30.2, 2); bx('libFrame', 0.1, 1.7, r[0], 38.5, 28.7, 1.2); bx('metal', 0.15, 0.22, r[0], 38.5, 30.8, 0.06);
  }
  addCap('libFrame', rect(A0, A1, D0, D1), frame0, true);
  for (const back of [0, 1]) {
    const dp = (d) => back ? D1 - d : D0 + d, fb = (key, f0, f1, o0, o1, y0, h) => { const u = back ? [1 - f1, 1 - f0] : [f0, f1]; box(key, A0 + W * u[0], A0 + W * u[1], Math.min(dp(o0), dp(o1)), Math.max(dp(o0), dp(o1)), y0, h); };
    fb(brick, 0.0297, 0.9703, set, set + 0.2, frame0 + 2, H - 4.6);
    fb('libFrame', 0.0297, 0.9703, 0, 1.4, frame0 + H - 2.9, 2.9); fb('libFrame', 0.0297, 0.9703, back ? 0 : -0.25, 1.4, frame0, 2.2);
    const pane3 = (f0, f1, piers, y, h) => { fb(pane, f0, f1, set - 0.06, set, y, h); for (const p of piers) fb('libFrame', p - 0.0065, p + 0.0065, set - 0.2, set, y - 0.15, h + 0.3); };
    for (const [y, h] of [[16, 2.4], [19.5, 3.3], [24, 3.3]]) { pane3(0.112, 0.368, [0.187, 0.305], y, h); pane3(0.443, 0.561, [], y, h); pane3(0.634, 0.89, [0.702, 0.826], y, h); fb(pane, 0.032, 0.05, set - 0.06, set, y, h); fb(pane, 0.955, 0.968, set - 0.06, set, y, h); }
    pane3(0.032, 0.368, [0.056, 0.173, 0.305], 28.5, 3.2); pane3(0.443, 0.561, [], 28.5, 3.2); pane3(0.634, 0.968, [0.702, 0.826, 0.955], 28.5, 3.2);
    addCap('libFrame', rect(A0 + 1.8, A1 - 1.8, Math.min(dp(0), dp(1.2)), Math.max(dp(0), dp(1.2))), frame0 + H - 2.9, true);
  }
  addCap('roof:light', rect(A0 + 1.8, A1 - 1.8, D0 + 1.4, D1 - 1.4), top); addWalls('libFrame', rect(A0 + 1.8, A1 - 1.8, D0 + 1.4, D1 - 1.4), top, top + 1, undefined, true);
  { const [x, z] = at(56.2, D0 + 0.7); addSign('图书馆', x, 17.6, z, nx, nz, 2.9, { color: '#cf8f4c', fs: 120, gap: 1.75, metal: 0.25, rough: 0.5 }); }

  // Roof: dark skylight over the atrium, two lines of plant along the back and in front of it.
  addPrism('trim:grey', rect(44.4, 65.6, 11.9, 26.1), top, top + 0.7); addPrism('libSkylight', rect(45, 65, 12.5, 25.5), top + 0.7, top + 1.5);
  for (let d = 15.7; d < 25; d += 3.3) box('trim:grey', 45, 65, d - 0.06, d + 0.06, top + 1.5, 0.08);
  for (let a = 48.9; a < 65; a += 4) box('trim:grey', a - 0.06, a + 0.06, 12.5, 25.5, top + 1.5, 0.1);
  box(brick, 70, 77, 13, 20, top, 3.2, 'roof:mid'); box(brick, 28.5, 36, 8, 14, top, 3.2, 'roof:mid');
  for (let a = 32; a < 82; a += 3.6) { box('equip', a, a + 2.5, 38.6, 41, top, 1.5); if (a < 78 && a > 34) box('equip', a, a + 2.5, 42.6, 44.6, top, 1.3); }
  for (let a = 42; a < 60; a += 3.4) box('equip', a, a + 2.4, 7.4, 9.8, top, 1.4);
  // 中国药科大学 in red along the back edge, on an open lattice, read from the street side (r09).
  {
    const y0 = top + 1, hL = 5.6, d = D1 - 1.4, u0 = 31, u1 = 80, n = hi ? 24 : 12;
    for (let k = 0; k <= n; k++) {
      const a = u0 + (u1 - u0) * k / n, c = u0 + (u1 - u0) * (k + 1) / n, up = k % 2;
      addBeam('metal', P3(a, d, y0 - 0.6), P3(a, d, y0 + hL), 0.12);
      if (hi && k % 3 === 0) addBeam('metal', P3(a, d, y0 + hL * 0.8), P3(a, d - 3.4, top), 0.1);
      if (k < n && hi) addBeam('metal', P3(a, d, y0 + (up ? hL : 0)), P3(c, d, y0 + (up ? 0 : hL)), 0.08);
    }
    for (const y of [0.1, hL * 0.5, hL]) addBeam('metal', P3(u0, d, y0 + y), P3(u1, d, y0 + y), 0.14);
    [...'中国药科大学'].forEach((ch, i) => { const [x, z] = at(u1 - 3.4 - i * 8.44, d + 0.15); addSign(ch, x, y0 + 2.9, z, -nx, -nz, 7.4, { color: '#c21c26', fs: 170, metal: 0.05, rough: 0.65, glow: '#ff3030', family: '"Noto Serif SC", "Songti SC", serif' }); });
  }

  // ---- great steps: two dark flights with a landing between cranked pale cheeks, up to the terrace ----
  const t0 = 45.5, t1 = 69, s0 = 50.5, s1 = 67, dT = 7.6, stD = 8.4, n = 24, tread = 0.28, land = stD - n * tread;
  box('stoneWarm', t0, t1, -dT, HF, 0, terH, 'deck');
  for (const [p, q] of [[t0, s0], [s1, t1]]) { box('libFrame', p, q, -dT - 0.05, -dT + 0.25, terH - 1, 1.25); box('metal', p, q, -dT, -dT + 0.08, terH + 1.0, 0.07); box('glassClear', p, q, -dT, -dT + 0.06, terH + 0.25, 0.75); }
  for (const a of [t0, t1]) { box('glassClear', a - 0.06, a + 0.06, -dT, 0, terH, 1.0); box('metal', a - 0.08, a + 0.08, -dT, 0, terH + 1.0, 0.07); }
  for (let k = 0; k < n; k++) { const d0 = -dT - (n - k) * tread - (k < n / 2 ? land : 0), deep = tread + (k === n / 2 - 1 ? land : 0); const h = terH * (k + 1) / n; box('libRiser', s0, s1, d0, d0 + deep + 0.02, 0, h, 'libStep'); if (hi) box('bedWall', s0, s1, d0 - 0.015, d0 + 0.05, h - 0.045, 0.05, 'bedWall'); } // darker nosings
  const out = (x, z) => (x - at(0, 0)[0]) * nx + (z - at(0, 0)[1]) * nz, half = n / 2 * tread;
  // how far up, 0..1, at u metres in front of the terrace
  const up = (u) => u <= half ? 1 - u / half / 2 : u <= half + land ? 0.5 : clamp(0.5 - (u - half - land) / half / 2, 0, 1);
  const rise = (x, z) => terH * up(out(x, z) - dT), D = (u) => -dT - u;
  for (const a of [s0 - 0.4, s1 + 0.4]) for (const [u0, u1] of [[0, half], [half, half + land], [half + land, stD + 0.7]]) {
    const [x, z] = at(a, D((u0 + u1) / 2)); addSlopedPrism('libFrame', rectPoly(x, z, u1 - u0, 0.8, Math.atan2(nz, nx)), 0, (px, pz) => 0.95 + rise(px, pz), 'libFrame');
  }
  if (hi) for (const a of [s0 - 0.4, s1 + 0.4]) for (const [u0, u1] of [[0, half], [half, half + land], [half + land, stD + 0.7]]) addBeam('metal', P3(a, D(u0), terH * up(u0) + 1.15), P3(a, D(u1), terH * up(u1) + 1.15), 0.06);
  { const tq = rect(t0, t1, -dT, HF), sq = rect(s0, s1, -dT - stD, -dT); K.STEP_SURF.push((x, z) => pip(x, z, tq) ? terH : pip(x, z, sq) ? Math.max(0.01, rise(x, z)) : 0); }

  // Side ramp along the street, behind a stone parapet (s15, r49); how high it climbs is not known, kept low.
  {
    const r0 = -12, r1 = 14, r2 = 39, rh = 0.9, y = (d) => rh * clamp((d - r0) / (r1 - r0), 0, 1), dOf = (x, z) => -out(x, z);
    for (const [p, q] of [[r0, r1], [r1, r2]]) { const q4 = rect(110.35, 117.2, p, q); addSlopedPrism('stoneWarm', q4, 0, (x, z) => 0.02 + y(dOf(x, z)), 'deck'); addSlopedPrism('libFrame', rect(117.2, 117.7, p, q), 0, (x, z) => 0.35 + 1.55 * y(dOf(x, z)), 'libFrame'); }
    box('libFrame', 110.35, 117.7, r2, r2 + 0.4, 0, 1.75); const rq = rect(110.35, 117.2, r0, r2); K.STEP_SURF.push((x, z) => pip(x, z, rq) ? Math.max(0.01, y(dOf(x, z))) : 0);
  }
  { const [x, z] = at(58, -46); b.front = { x, z }; }
  b.h = top + 6.6;
}

// 药学博物馆 (photo r46): a wedge falling from its tall west end to the library, stone frame, glass front, dark wall with
// the vertical name.
export function raiseMuseum(K, b) {
  const { edgeFacing, edgeOutward, addBox, addWalls, addBeam, addSlopedPrism, addSign, insetPoly, clamp } = K;
  const P = b.p, front = edgeFacing(P, b.c[0], b.c[1] + 120, 18), west = front.a[0] < front.b[0] ? front.a : front.b, east = west === front.a ? front.b : front.a, L = front.len;
  const ux = (east[0] - west[0]) / L, uz = (east[1] - west[1]) / L, nx = front.nx, nz = front.nz, fa = Math.atan2(uz, ux);
  const hf = (x, z) => 17.6 - 6.4 * clamp(((x - west[0]) * ux + (z - west[1]) * uz) / L, -0.1, 1.15);
  const F = (u, o) => [west[0] + ux * u + nx * o, west[1] + uz * u + nz * o];
  const fbox = (key, u0, u1, o0, o1, y0, h, cap) => { const [x, z] = F((u0 + u1) / 2, (o0 + o1) / 2); addBox(key, x, y0, z, u1 - u0, o1 - o0, h, fa, cap); };
  frameStone(K);
  // The body has a deep recess between the end of the glass and the library (r46), brick on all sides.
  const n0 = L * 0.75 + 0.3, n1 = L - 2, deep = -5.6, core = insetPoly(P, 1.6), corner = core.findIndex((q) => Math.hypot(q[0] - east[0], q[1] - east[1]) < 4), west2 = core.findIndex((q) => Math.hypot(q[0] - west[0], q[1] - west[1]) < 4);
  const bay = [F(n1, -1.6), F(n1, deep), F(n0, deep), F(n0, -1.6)], body = (corner + 1) % core.length === west2 ? [...core.slice(0, corner + 1), ...bay, ...core.slice(corner + 1)] : [...core.slice(0, west2 + 1), ...bay.reverse(), ...core.slice(west2 + 1)], brick = greyBrick(K), pane = paleGlass(K);
  addSlopedPrism(brick, body, 0, (x, z) => hf(x, z) - 1.2, brick); addWalls('plinth', insetPoly(body, -0.05), 0, 0.7);
  // Roof slab: deep pale fascia all round, overhanging the walls.
  const slab = insetPoly(P, -0.4), B = K.buf('libFrame');
  for (let i = 0; i < slab.length; i++) {
    const e = edgeOutward(slab, i), y = (q) => hf(q[0], q[1]);
    B.quadO([e.a[0], y(e.a) - 1.9, e.a[1], 0, 0], [e.b[0], y(e.b) - 1.9, e.b[1], e.len / 4, 0], [e.b[0], y(e.b), e.b[1], e.len / 4, .5], [e.a[0], y(e.a), e.a[1], 0, .5], e.nx, 0, e.nz);
  }
  for (const [key, off, ny] of [['roof:light', 0, 1], ['libFrame', -1.9, -1]]) { const Q = K.buf(key); const p = slab.map(([x, z]) => [x, hf(x, z) + off, z, x / 8, z / 8]); for (let i = 1; i < p.length - 1; i++) Q.quadO(p[0], p[i], p[i + 1], p[i + 1], 0, ny, 0); }
  // Glass front (r46): it ends at three quarters of the wall, the recess follows up to the library side.
  const g0 = L * 0.3, g1 = L * 0.75, o = -1.35, uv = 1 / (2.05 * 8), vv = 1 / (1.9 * 4), wall = (key, u0, u1, y0, drop, d) => { const a = F(u0, d), c = F(u1, d), Q = K.buf(key), ya = hf(...a) - drop, yc = hf(...c) - drop; Q.quadO([a[0], y0, a[1], u0 * uv, y0 * vv], [c[0], y0, c[1], u1 * uv, y0 * vv], [c[0], yc, c[1], u1 * uv, yc * vv], [a[0], ya, a[1], u0 * uv, ya * vv], nx, 0, nz); };
  wall(brick, 1.4, g0, 0, 1.9, o); wall(pane, g0, g1, 0.4, 1.9, o); for (const u of [g0, g1]) { const q = F(u, o), t = hf(...q) - 1.9; addBox('dark', q[0], 0.4, q[1], 0.16, 0.5, t - 0.4, fa); }
  if (!K.low) { for (let u = g0; u <= g1 + 0.01; u += (g1 - g0) / 14) { const q = F(u, o + 0.03); addBeam('metal', [q[0], 0.4, q[1]], [q[0], hf(...q) - 1.9, q[1]], 0.07); } }
  { const S = 'trim:grey'; for (const t of [0.4, 0.86]) { const u = g0 + (g1 - g0) * t, q = F(u, o); addBox(S, q[0], 0.5, q[1], 0.95, 0.06, hf(...q) - 2.6, fa); } }
  K.addCap('deck', [F(n0, 0), F(n0, deep), F(n1, deep), F(n1, 0)], 0.06);
  // West end: stone fin from roof to ground; low canopy running across the wall and most of the glass.
  { const e = F(0.6, -1), y = hf(...e); addBox('libFrame', e[0], 0, e[1], 2, 2.8, y - 0.1, fa); }
  fbox('libFrame', 0.4, L * 0.62, -1.6, 1.8, 3.9, 0.95, 'libFrame'); K.addCap('libFrame', [F(0.4, -1.6), F(L * 0.62, -1.6), F(L * 0.62, 1.8), F(0.4, 1.8)], 3.9, true);
  fbox('libFrame', 1.2, 5, -1.3, 0.6, 0, 3.9); for (const [y, h] of [[5, 2.2], [9.4, 2.2]]) fbox(pane, g0 - 2.6, g0 - 1.6, o - 0.4, o + 0.12, y, h);
  { const [x, z] = F(L * 0.17, -1.45); addSign('药学博物馆', x + nx * 0.12, 9.6, z + nz * 0.12, nx, nz, 8, { vertical: true, color: '#ffffff', fs: 110, metal: 0, weight: 900, family: '"Noto Sans SC", sans-serif', glow: '#fff2d0' }); }
  { const [x, z] = F(L * 0.17 - 1.25, -1.45), m = addSign('Pharmaceutical Museum', x + nx * 0.12, 8, z + nz * 0.12, nx, nz, 0.8, { color: '#ffffff', fs: 90, gap: 0.03, metal: 0, weight: 700, family: '"Noto Sans SC", sans-serif', glow: '#fff2d0' }); if (m) { m.scale.setScalar(8 / m.geometry.parameters.width); m.rotation.z = -Math.PI / 2; } } // the line beside it reads downwards (r46)
  // Roof monitor near the low end.
  { const a = F(L * 0.6, -9), c = F(L * 0.88, -9), d = F(L * 0.88, -15), e = F(L * 0.6, -15), top = hf(...a) + 1.9; addSlopedPrism(brick, [a, c, d, e], hf(...c) - 1, (x, z) => { const u = (x - west[0]) * ux + (z - west[1]) * uz; return u < L * 0.72 ? hf(...a) + 0.05 + (top - hf(...a)) * clamp((u - L * 0.6) / (L * 0.12), 0, 1) + 0.4 : top + 0.4; }, 'roof:mid'); }
  b.h = 19;
}
