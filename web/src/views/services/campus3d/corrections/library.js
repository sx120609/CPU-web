// 图书馆 and 药学博物馆: massing read off satellite imagery (December 2026), faces from site photos. Heights are estimates.
import { greyBrick, libPane, libStrip } from './facades-centre.js';
import { greatSteps, TERRACE } from './libraryFront.js';
import { pierced } from './openings.js';
export { raiseMuseum } from './museum.js';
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
  const { addBox, addWalls, addCap, addPrism, addBeam, addParapet, addSlopedPrism, addSign, insetPoly, pip, clamp, MAT, plainMat } = K;
  const { dx, dz, nx, nz } = FRAME, fang = FRAME.ang, hi = !K.low;
  const box = (key, a0, a1, d0, d1, y0, h, cap) => { const [x, z] = at((a0 + a1) / 2, (d0 + d1) / 2); addBox(key, x, y0, z, a1 - a0, d1 - d0, h, fang, cap); };
  const P3 = (a, d, y) => { const [x, z] = at(a, d); return [x, y, z]; };
  frameStone(K); const brick = greyBrick(K), pane = libPane(K), strip = libStrip(K);
  MAT.libTerrace ||= plainMat('#ffffff', { map: slabs(K), roughness: 0.92 });
  MAT.libSkylight ||= plainMat('#27364d', { roughness: 0.18, metalness: 0.35 });
  K.mat('libStep', '#8f8a84', { map: MAT.stone.map }); K.mat('libRiser', '#c4bfb8', { map: MAT.stone.map }); // the fronts lie in shade for most of the day
  const podH = 9.6, frame0 = 13.5, top = 33.6, lintel = 1.4, A0 = 26, A1 = 86.5, D0 = 4, D1 = 52;

  // ---- podium: brick set back behind free pale piers, a stone lintel under a pale slab roof ----
  const rails = (p, y, h) => { for (let i = 0; i < p.length; i++) { const [q, e] = [p[i], p[(i + 1) % p.length]], n = Math.round(Math.hypot(e[0] - q[0], e[1] - q[1]) / (hi ? 2 : 5)); for (const t of hi ? [0.5, 1] : [1]) addBeam('metal', [q[0], y + h * t, q[1]], [e[0], y + h * t, e[1]], 0.05); for (let k = 0; k < n; k++) { const x = q[0] + (e[0] - q[0]) * k / n, z = q[1] + (e[1] - q[1]) * k / n; addBox('metal', x, y, z, 0.05, 0.05, h, fang); } } };
  const wing = (walls, roof, holes = []) => {
    addWalls(strip, walls, 0, podH - lintel); addWalls('plinth', insetPoly(walls, -0.05), 0, 0.4);
    addWalls('libFrame', roof, podH - lintel, podH); addCap('libFrame', roof, podH - lintel, true, holes); addCap('libTerrace', roof, podH, false, holes); addParapet('libFrame', roof, podH, 0.5, 0.35);
    for (const h of holes) { addWalls(strip, h, 0, podH, undefined, true); addParapet('trim:dark', insetPoly(h, -0.35), podH, 0.5, 0.35); rails(insetPoly(h, -0.2), podH + 0.5, 0.55); }
  };
  wing(ring([-0.7, 3.4], [45.3, 3.4], [45.3, 9.5], [29, 9.5], [29, 50.4], [18, 50.4], [18, 56], [-6, 56], [-6, 34], [18, 34], [18, 7.5], [-0.7, 7.5]),
    ring([WEST, 0], [45.5, 0], [45.5, 9], [30, 9], [30, 52], [17, 52], [17, 57], [-7, 57], [-7, 33], [17, 33], [17, 8.5], [-6.6, 8.5], [WEST, 7.3]));
  wing(ring([69.2, 3.4], [109.3, 3.4], [109.3, 55], [87, 55], [87, 50.4], [82, 50.4], [82, 9.5], [69.2, 9.5]),
    ring([69, 0], [110, 0], [110, 56], [86, 56], [86, 52], [81, 52], [81, 9], [69, 9]), [rect(92, 101, 14, 28)]);
  addWalls(strip, rect(29, 82, 40, 50.4), 0, podH - lintel); addWalls('libFrame', rect(29.9, 81.1, 40, 52), podH - lintel, podH + 0.5); addCap('libTerrace', rect(29.9, 81.1, 9, 52), podH); addCap('libFrame', rect(29.9, 81.1, 50.4, 52), podH - lintel, true);
  // The first bay stands before the recess of the museum: a pier next to its glass, one at the back, and brick with a glazed door between that and the wing (r46).
  box('libFrame', WEST, WEST + 1, 0, 1.3, 0, podH - lintel); box('libFrame', -6.1, -5.1, 6.6, 7.6, 0, podH - lintel);
  box(brick, -5.4, 0.1, 8.1, 8.4, 0, podH - lintel); box(brick, 0, 0.3, 7.3, 8.4, 0, podH - lintel); box(pane, -4.9, -2.7, 8.02, 8.1, 0.1, 4.2); for (const a of [-4.9, -3.8, -2.7]) box('metal', a - 0.05, a + 0.05, 7.98, 8.1, 0.1, 4.2); for (const y of [2.5, 4.25]) box('metal', -4.95, -2.65, 7.98, 8.1, y, 0.1);
  // Seven bays of 7.63 m west of the steps and five of 8 m east of them, each with two pairs of strips (s15, r49).
  for (let k = 1; k < 8; k++) box('libFrame', WEST + 7.63 * k, WEST + 7.63 * k + 1, 0, 1.3, 0, podH - lintel);
  for (let k = 0; k < 6; k++) box('libFrame', 69 + 8 * k, 69.8 + 8 * k, 0, 1.3, 0, podH - lintel);
  // The ends of the wings beside the terrace are stone; the west one has a tall slot.
  pierced(K, 'libFrame', (u, o) => at(45.55 + o, u), 0, 9.5, 0, podH - lintel, [{ u0: 4.4, u1: 5.8, y0: 5, y1: podH - lintel, deep: 0.22 }]); box('libFrame', 68.95, 69.25, 0, 9.5, 0, podH - lintel);
  // Rails on the roof edge.
  for (const [p, q] of [[[WEST + 0.3, 7], [WEST + 0.3, 0.3]], [[WEST + 0.3, 0.3], [45, 0.3]], [[69.5, 0.3], [109.5, 0.3]], [[109.7, 0.3], [109.7, 55.5]]]) {
    for (const y of hi ? [0.72, 0.9, 1.08, 1.28] : [0.9, 1.28]) addBeam('metal', P3(...p, podH + y), P3(...q, podH + y), y > 1.2 ? 0.08 : 0.045);
    const n = Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / (hi ? 1.9 : 3.8)); for (let k = 0; k <= n; k++) { const t = k / n, a = p[0] + (q[0] - p[0]) * t, d = p[1] + (q[1] - p[1]) * t; box('metal', a - 0.035, a + 0.035, d - 0.035, d + 0.035, podH + 0.5, 0.78); }
  }
  // Street side: a solid pale wall with two pairs of deep loggias, a door with a dark light above it, and the ramp up to it.
  {
    const door = [41, 43.4], holes = [[18.2, 23.8], [25.6, 31.4]].flatMap(([u0, u1]) => [{ u0, u1, y0: 0.9, y1: 3.2, deep: 0.95 }, { u0, u1, y0: 4.3, y1: 8.2, deep: 0.95 }]);
    pierced(K, 'libFrame', (u, o) => at(110.3 + o, u), 0, 56.3, 0, podH, [...holes, { u0: door[0], u1: door[1], y0: 0.9, y1: 3.9, deep: 0.35 }]);
    for (const h of holes) { box(pane, 109.32, 109.38, h.u0, h.u1, h.y0, h.y1 - h.y0); if (h.y0 > 4) for (const y of [0.35, 0.7, 1.05]) box('metal', 110.16, 110.22, h.u0, h.u1, h.y0 + y, 0.05); }
    box(pane, 109.9, 109.97, ...door, 2.3, 1.6); box('trim:grey', 109.9, 109.98, ...door, 0.9, 1.4);
  }
  // Back: the strips stand in brick under the pale band, the back door is a dark recess.
  box('dark', 43.5, 51, 50.3, 50.5, 0.1, 4.4); box(pane, 44.2, 50.3, 50.45, 50.6, 0.1, 3.2); box('libFrame', 43, 51.5, 50.4, 52.6, 4.4, 0.4);

  // ---- hall between the wings, two tall columns up to the frame ----
  const terH = TERRACE, HF = 9.5;
  box(pane, 45.5, 69, HF - 0.1, HF, 0, frame0); for (const a of [46.4, 68.1]) box(brick, a - 0.9, a + 0.9, HF - 0.4, HF, 0, frame0);
  for (const a of [52.1, 60.6]) box('libFrame', a - 0.65, a + 0.65, 4.4, 5.7, terH, frame0 - terH);
  // A white portal round the doors, right of the middle (s15).
  box('trim:white', 54.7, 59, HF - 1.5, HF, terH + 2.7, 0.4, 'trim:white'); for (const a of [54.7, 58.7]) box('trim:white', a, a + 0.3, HF - 1.5, HF, terH, 2.7); for (const a of [56.1, 57.5]) box('metal', a - 0.04, a + 0.04, HF - 0.2, HF - 0.12, terH, 2.7);
  // Recessed storey: brick with strips of glass between pale piers, dark behind the roof edge.
  const low = [[29, 45.5], [69, 83.5]];
  for (const [a0, a1] of low) { box(brick, a0, a1, 7, 12, podH, frame0 - podH); box(pane, a0 + 0.8, a1 - 0.8, 6.95, 7.05, podH + 0.9, frame0 - podH - 1.4); for (let a = a0 + 0.4; a <= a1; a += (a1 - a0 - 0.8) / 2) box('libFrame', a - 0.4, a + 0.4, 6.7, 7, podH, frame0 - podH); }
  addWalls(brick, rect(29, 83.5, 11.9, 48.5), podH, frame0); box(pane, 32, 81, 48.5, 48.6, podH + 0.7, frame0 - podH - 1.2);
  for (let a = 32; a <= 81; a += 9.8) box('libFrame', a - 0.4, a + 0.4, 48.4, 48.8, podH, frame0 - podH);
  // Towards the ends: brick with two slots, three groups of glass and, on the street side, two stone stubs up to the block (s15).
  for (const a of [28.95, 83.45]) for (const [p, q] of [[20.6, 21.3], [23.2, 24.2], [25.4, 30.5], [31.4, 33.6], [35.4, 36.2], [42.6, 46]]) box(pane, a, a + 0.1, p, q, podH + (q - p < 2 ? 1.2 : 0.7), q - p < 2 ? 2 : frame0 - podH - 1.2);
  for (const d of [13, 35.4]) box('libFrame', 84.5, 85.9, d, d + 1.4, podH, frame0 - podH);

  // ---- upper block ----
  const H = top + 1 - frame0, W = A1 - A0, set = 0.95;
  // Side slabs with their tall recess (s15, r49, s43): two stone fins cut a dark slot off at either end of it; between them three
  // storeys of glass two bays wide, a beam across, and a loggia above that.
  for (const [a0, a1] of [[A0, A0 + 1.8], [A1, A1 - 1.8]]) {
    const s = Math.sign(a1 - a0), r = [15.4, 40.8], fin = [[18.1, 19], [37.1, 38]], deep = 1.3, p = ring([a0, D0], [a1, D0], [a1, D1], [a0, D1], [a0, r[1]], [a0 + s * deep, r[1]], [a0 + s * deep, r[0]], [a0, r[0]]);
    addWalls('libFrame', p, frame0, frame0 + H); addCap('libFrame', p, frame0 + H);
    const bx = (key, o0, o1, d0, d1, y0, h) => box(key, Math.min(a0 + s * o0, a0 + s * o1), Math.max(a0 + s * o0, a0 + s * o1), d0, d1, y0, h);
    bx(brick, deep - 0.1, deep - 0.02, r[0], r[1], 14.6, 17.2); bx('libFrame', 0, deep, r[0], r[1], 31.8, frame0 + H - 31.8); bx('libFrame', 0, deep, r[0], r[1], frame0, 1.15);
    addCap('libFrame', rect(Math.min(a0, a0 + s * deep), Math.max(a0, a0 + s * deep), r[0], r[1]), 31.8, true);
    for (const [d0, d1] of fin) bx('libFrame', 0, deep, d0, d1, 14.65, 17.15);
    bx('libFrame', 0.04, deep, fin[0][1], fin[1][0], 27, 1.7); addCap('libFrame', rect(Math.min(a0, a0 + s * deep), Math.max(a0, a0 + s * deep), fin[0][1], fin[1][0]), 27, true);
    for (const [y, h] of [[14.75, 3.2], [19.1, 3.4], [23.55, 3.35]]) { for (const [d0, d1] of [[20.4, 26.5], [27.1, 33.2]]) bx(pane, deep - 0.2, deep - 0.1, d0, d1, y, h); bx('trim:grey', deep - 0.3, deep - 0.1, 20.2, 33.4, y + h, 0.18); }
    for (const d of [20.2, 26.5, 33.2]) bx('trim:grey', deep - 0.35, deep - 0.1, d, d + (d === 26.5 ? 0.6 : 0.2), 14.65, 12.3);
    for (const [d0, d1] of [[20.6, 22.2], [22.9, 24.5], [27.4, 29], [29.7, 31.3]]) bx(pane, deep - 0.18, deep - 0.1, d0, d1, 29, 2.3);
    for (const y of hi ? [0.35, 0.68, 1] : [1]) bx('metal', 0.12, 0.18, fin[0][1], fin[1][0], 28.7 + y, 0.05); if (hi) for (let d = fin[0][1] + 1.2; d < fin[1][0]; d += 1.5) bx('metal', 0.12, 0.17, d, d + 0.05, 28.7, 1);
  }
  addCap('libFrame', rect(A0, A1, D0, D1), frame0, true);
  for (const back of [0, 1]) {
    const dp = (d) => back ? D1 - d : D0 + d, fb = (key, f0, f1, o0, o1, y0, h) => { const u = back ? [1 - f1, 1 - f0] : [f0, f1]; box(key, A0 + W * u[0], A0 + W * u[1], Math.min(dp(o0), dp(o1)), Math.max(dp(o0), dp(o1)), y0, h); };
    fb(brick, 0.045, 0.955, set, set + 0.2, frame0 + 2, H - 4.6); for (const f of [0.0297, 0.955]) fb(pane, f, f + 0.0153, set + 0.12, set + 0.2, frame0 + 2.1, 12.8); // a dark slit between the brick and the frame
    fb('libFrame', 0.0297, 0.9703, 0, 1.4, frame0 + H - 2.9, 2.9); fb('libFrame', 0.0297, 0.9703, back ? 0 : -0.25, 1.4, frame0, 2.2);
    const pane3 = (f0, f1, piers, y, h) => { fb(pane, f0, f1, set - 0.06, set, y, h); for (const p of piers) fb('libFrame', p - 0.0065, p + 0.0065, set - 0.2, set, y - 0.15, h + 0.3); };
    for (const [y, h] of [[16, 2.4], [19.5, 3.3], [24, 3.3]]) { pane3(0.112, 0.368, [0.187, 0.305], y, h); pane3(0.443, 0.561, [], y, h); pane3(0.634, 0.89, [0.702, 0.826], y, h); }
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

  greatSteps(K, at, box);
  const out = (x, z) => (x - at(0, 0)[0]) * nx + (z - at(0, 0)[1]) * nz;

  // Side ramp along the street, behind a stone parapet (s15, r49); how high it climbs is not known, kept low.
  {
    const r0 = -12, r1 = 14, r2 = 39, rh = 0.9, y = (d) => rh * clamp((d - r0) / (r1 - r0), 0, 1), dOf = (x, z) => -out(x, z);
    for (const [p, q] of [[r0, r1], [r1, r2]]) { const q4 = rect(110.35, 117.2, p, q); addSlopedPrism('stoneWarm', q4, 0, (x, z) => 0.02 + y(dOf(x, z)), 'deck'); addSlopedPrism('libFrame', rect(117.2, 117.7, p, q), 0, (x, z) => 0.35 + 1.55 * y(dOf(x, z)), 'libFrame'); }
    box('libFrame', 110.35, 117.7, r2, r2 + 0.4, 0, 1.75); const rq = rect(110.35, 117.2, r0, r2); K.STEP_SURF.push((x, z) => pip(x, z, rq) ? Math.max(0.01, y(dOf(x, z))) : 0);
  }
  { const [x, z] = at(58, -46); b.front = { x, z }; }
  b.h = top + 6.6;
}
