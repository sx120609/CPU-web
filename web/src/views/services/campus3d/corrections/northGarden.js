// The botanical garden on both sides of 药苑路, its greenhouse and plots, 樱花苑 and the small plaza on the river.
// Ground plan from the 2026-12 satellite tiles; what grows on a plot and all heights are assumptions.
import { smoothLine, soilMat } from './northSites.js';
import { hedge } from './square.js';
import { pale, wineLeaves, yellowLeaves } from './facades-north.js';

const ARM = [[299, -790.6], [295.5, -798], [297, -808], [307, -820], [320, -833], [331, -844], [338, -843], [332, -829], [326, -812], [316, -802], [307, -790]];
const CAUSEWAY = [[285.5, -799], [287.5, -796.5], [292, -792.5], [297, -788.5], [303, -785.5], [310.6, -785.4]];
const STREAM = [[381, -520], [402, -537], [415, -548], [430, -550], [447, -550], [459, -554], [471, -567], [488, -583], [505, -599], [521, -605.5], [528.5, -595.5], [541, -585.5], [553, -576], [565, -564], [584, -545], [596, -528], [601, -518], [610, -510]];
const SOIL = [[184, -838], [196, -856], [212, -868], [240, -874], [266, -866], [262, -856], [235, -854], [229, -838], [262, -836], [250, -825], [238, -814], [231, -800], [231, -785], [212, -780], [196, -782], [191, -800]], DOTS = [[200, -790], [277.5, -829], [286.5, -858], [292.5, -590]], DISC = 4.8;
// Ring garden: centre and radius from the satellite tile; what grows in it from one undated aerial photograph (s40), turned so
// that its mound and path fall where the tile shows them.
const RING = [206.5, -765, 11.6];
const PLOTS = [[388, -618], [422, -627], [452, -627], [464, -621], [483, -602], [461, -568], [421, -560], [406, -578], [388, -597]];
const GREEN_PLOTS = [[[391, -619], [422, -626], [441, -607], [417, -591]], [[418, -583], [431, -594], [447, -578], [425, -570]]], SOIL_PLOT = [[434, -596], [443, -604], [457, -588], [450, -580]], OLIVE_PLOT = [[444, -605], [464, -618], [479, -603], [459, -589]];
const LAWN = [[289, -560], [300, -556], [312, -575], [316, -578], [330, -562], [336, -520], [330, -500], [300, -497], [283, -500], [284, -530]];
const LAWN_WALKS = [[[313, -549], [305, -541], [299, -531], [299, -522], [304, -515], [311, -511], [318, -516], [321, -524], [321, -537], [318, -545], [313, -549]], [[315, -577], [322, -569], [329, -560], [329.5, -550], [329, -537], [335, -523]], [[311, -567], [312.5, -558], [313, -549], [320, -548.5], [329.5, -552]], [[321, -537], [329, -537]], [[311, -511], [307, -500]]];
const FIELD = [[230, -556], [253, -554], [254, -546], [269, -542], [269, -505], [195, -513], [190, -522], [222, -530], [226, -545]];
const CHERRIES = [[104, -420], [142, -418], [150, -398], [200, -388], [228, -392], [245, -412], [262, -430], [272, -487], [330, -487], [300, -405], [262, -325], [222, -325], [215, -345], [104, -346]];
const DENSE = [[145, -500], [270, -487], [268, -435], [240, -405], [200, -392], [150, -400], [145, -455]], ORCHARD = [[70, -455], [82, -462], [98, -450], [98, -350], [78, -352], [60, -368], [72, -395], [72, -430]];
const RIVERSIDE = [[295, -364], [310, -358], [317, -352], [324, -347], [309, -334], [302, -331], [285, -334], [284, -340], [299, -344], [301, -354]], RIVER_DECK = [[305, -349], [326, -348]];
const COURT = [[396, -722], [413, -736], [420, -735], [412, -725], [422, -717], [427, -706], [418, -694], [413, -699]];

// Stepping stones that lead to the ring from the north, east, south and south-east.
const STONES = [[-1.62, 11.9, 9], [0.02, 12, 7], [1.55, 12, 9], [2.5, 12, 6]].flatMap(([a, r, n]) => Array.from({ length: n }, (_, i) => [RING[0] + Math.cos(a) * (r + i * 0.62), RING[1] + Math.sin(a) * (r + i * 0.62), a + Math.PI / 2]));
// Clipped hedges: angle round the ring, distance from its centre, length, turn against the tangent.
const HEDGES = [[-0.1, 8.4, 4.2, 0.1], [-0.12, 6.6, 1.6, 0.2], [-1.0, 8.1, 3.6, 0.35], [-1.85, 9.4, 4, -0.1], [-1.88, 7.2, 3, 0.1], [-2.65, 9.6, 3.8, -0.3], [2.98, 7.9, 3.4, 0.05], [2.94, 10, 2.4, 0], [2.72, 10.1, 2.2, 0.1], [2.18, 8.2, 3.6, 0.15], [2.12, 6.9, 2.2, 0.2]];
export function gardenData(T) {
  const pond = T.D.w.find((w) => w.ix === 4).o[0];
  T.water(4, { o: [[...pond.slice(6, 37), [307, -782.8], [303, -783], [296.5, -786], [291, -790.4]]], i: [T.circlePoly(261, -736, 8.6, 18).map(([x, z]) => [x, -736 + (z + 736) * 1.75])] });
  T.addWater({ n: '', o: [ARM], lotus: false }); T.drop('pavilion@300,-760');
  const s = smoothLine(STREAM, 5); T.water(9, { o: [T.offsetLine(s, 2.8).concat(T.offsetLine(s, -2.8).reverse())] });
  T.addPath({ p: CAUSEWAY, w: 3, col: '#bdb8aa' });
  for (const i of [33, 36]) T.path(i, { w: 5, col: '#a5a49e' });
  for (const p of LAWN_WALKS) T.addPath({ p: smoothLine(p, 1.6), w: 2, col: '#dcdad2' });
  for (const p of [[[388, -578], [407, -580], [464, -621]], [[432, -597], [460, -567]], [[388, -597], [421, -562]], [[397, -497], [405, -482], [413, -468], [420, -455], [428, -443], [433, -434]]]) T.addPath({ t: 'path', p, w: 3, col: '#cbbfa6' });
  T.addPath({ p: [[166, -797], [183, -793], [186, -794]], w: 3, col: '#bdb8aa' }); T.addPath({ p: smoothLine([[296, -587.6], [304, -583], [313, -577.5], [317.4, -574.4]]), w: 2, col: '#dcdad2' }); T.path(34, { w: 3, col: '#7b6f6a' });
  T.green(11, { k: 'meadow' }); T.addGreen({ k: 'wood', p: DENSE }); T.addGreen({ k: 'wood', p: [[62, -510], [95, -522], [150, -554], [232, -597], [258, -632], [300, -590], [287, -562], [228, -558], [221, -531], [188, -523], [193, -513], [150, -508]] }); T.addGreen({ k: 'meadow', p: LAWN });
  T.northEast({ beds: null });
  T.building('药用植物园温室', { raise: raiseGreenhouse });
}
const paintRows = (ring, a, base, dark, step) => ({ at: 'lawn', p: ring, draw(g, P) {
  P.fillPoly(g, ring, base); g.save(); g.clip(); g.strokeStyle = dark; g.lineWidth = step * 0.45; const X = ring.map((q) => q[0]), Z = ring.map((q) => q[1]), bb = [Math.min(...X), Math.min(...Z), Math.max(...X), Math.max(...Z)], cx = (bb[0] + bb[2]) / 2, cz = (bb[1] + bb[3]) / 2, R = Math.hypot(bb[2] - bb[0], bb[3] - bb[1]) / 2, c = Math.cos(a), s = Math.sin(a);
  for (let v = -R; v < R; v += step) { g.beginPath(); g.moveTo(cx - c * R - s * v, cz - s * R + c * v); g.lineTo(cx + c * R - s * v, cz + s * R + c * v); g.stroke(); } g.restore();
} });
const paintSoil = (ring, base) => ({ at: 'lawn', p: ring, draw(g, P) {
  P.fillPoly(g, ring, base); g.save(); g.clip(); const [x0, z0] = ring[0];
  for (let i = 0; i < 420; i++) { const x = x0 + (i * 61.803) % 110 - 14, z = z0 + (i * 37.71) % 96 - 38, r = 0.6 + (i * 7.3) % 4; g.fillStyle = i % 3 ? 'rgba(96,78,52,.13)' : 'rgba(206,190,156,.16)'; g.beginPath(); g.ellipse(x, z, r * 1.6, r, i, 0, 7); g.fill(); } g.restore();
} });
export const gardenGround = [
  paintSoil(SOIL, '#ab9776'), paintSoil(PLOTS, '#af9d7b'),
  paintRows(FIELD, -0.1, '#7f9c4c', '#6b8a3f', 5), ...GREEN_PLOTS.map((p) => paintRows(p, 0.77, '#5f9440', '#4a7c31', 2.2)), paintRows(SOIL_PLOT, 0.77, '#a08057', '#8c6d48', 2.2), paintRows(OLIVE_PLOT, 0.77, '#87935a', '#76814c', 2.2),
  ...DOTS.map(([x, z]) => ({ p: Array.from({ length: 28 }, (_, i) => [x + Math.cos(i * Math.PI / 14) * DISC, z + Math.sin(i * Math.PI / 14) * DISC]), fill: '#d8d5cc', tex: 'pave', hard: true, edge: ['#e9e6de', 0.5] })),
  { draw(g) { g.beginPath(); g.arc(...RING, 0, 7); g.lineWidth = 0.55; g.strokeStyle = '#e8e6e0'; g.stroke(); g.beginPath(); g.ellipse(RING[0] - 1.4, RING[1] - 1.6, 5.2, 5.4, 0, 0, 7); g.fillStyle = 'rgba(150,146,92,.55)'; g.fill(); g.fillStyle = '#dedad0'; for (const [x, z, a] of STONES) { g.save(); g.translate(x, z); g.rotate(a); g.fillRect(-0.3, -0.13, 0.6, 0.26); g.restore(); } } },
  { p: COURT, fill: '#b9b6ac', tex: 'pave', hard: true }, { p: RIVERSIDE, fill: '#c3bcae', tex: 'pave', hard: true, edge: ['#dbd6ca', 0.5] },
  { p: Array.from({ length: 36 }, (_, i) => [540 + Math.cos(i * Math.PI / 18) * 14, -602 + Math.sin(i * Math.PI / 18) * 14]), fill: '#c0b4a4', tex: 'pave', hard: true, edge: ['#d9d2c6', 0.5] },
];
export const gardenClear = [SOIL, PLOTS, LAWN, FIELD, CHERRIES, ORCHARD, RIVERSIDE, COURT, ARM, [[408, -737], [424, -737], [440, -716], [428, -704]], ...DOTS.map(([x, z]) => [[x - 7, z - 7], [x + 7, z - 7], [x + 7, z + 7], [x - 7, z + 7]]), [[194, -778], [219, -778], [219, -752], [194, -752]], [[526, -616], [554, -616], [554, -588], [526, -588]]];

// L-shaped show house: a white-ribbed wing, a dark one, and a dome over the corner between them.
function raiseGreenhouse(K, b) {
  const [A, B, C, D, E, F] = b.p, plus = (p, q, r) => [p[0] + q[0] - r[0], p[1] + q[1] - r[1]], G = plus(A, E, F), H = plus(C, E, D), h = 4.8, { buf } = K;
  const at = (p, q, t, y) => [K.lerp(p[0], q[0], t), y, K.lerp(p[1], q[1], t)];
  const wing = (p0, p1, q0, q1, n, keys, rise) => {                                    // p0-p1 and q0-q1 are the long sides
    K.addWalls('greenhouse', [p0, p1, q1, q0], 0, h); K.addWalls('stoneWarm', K.insetPoly([p0, p1, q1, q0], -0.06), 0, 0.5);
    const out = [p1[0] - p0[0], p1[1] - p0[1]];
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, tm = (t0 + t1) / 2, r0 = at(p0, p1, tm, h + rise), r1 = at(q0, q1, tm, h + rise);
      buf(keys[0]).quadO([...at(p0, p1, t0, h), 0, 0], [...at(q0, q1, t0, h), 3, 0], [...r1, 3, 1], [...r0, 0, 1], -out[0], 20, -out[1]);
      buf(keys[1]).quadO([...r0, 0, 0], [...r1, 3, 0], [...at(q0, q1, t1, h), 3, 1], [...at(p0, p1, t1, h), 0, 1], out[0], 20, out[1]);
      for (const [p, q, r] of [[p0, p1, r0], [q0, q1, r1]]) { buf('greenhouse').tri([...at(p, q, t0, h), 0, 0], [...at(p, q, t1, h), 1, 0], [...r, 0.5, 0.6]); K.addBeam('white', at(p, q, t0, h), r, 0.12); K.addBeam('white', r, at(p, q, t1, h), 0.12); K.addBeam('white', at(p, q, t0, 0), at(p, q, t0, h), 0.14); }
      K.addBeam('white', r0, r1, 0.12); K.addBeam('white', at(p0, p1, t0, h), at(q0, q1, t0, h), 0.18);
      const m = at(at(p0, p1, tm, 0).filter((_, k) => k !== 1), at(q0, q1, tm, 0).filter((_, k) => k !== 1), 0.5, 0); for (const u of [0.25, 0.75]) { const c = [K.lerp(at(p0, p1, tm, 0)[0], at(q0, q1, tm, 0)[0], u), K.lerp(at(p0, p1, tm, 0)[2], at(q0, q1, tm, 0)[2], u)], tall = 1.4 + ((i * 7 + u * 4) % 3) * 0.7; K.addCyl('cactus', c[0], 0, c[1], 0.24, tall, 8, 0.18); K.addCyl('garden', (c[0] + m[0]) / 2, 0, (c[1] + m[2]) / 2, 0.7, 0.7, 8, 0.3); }
    }
    K.addCap('deck', [p0, p1, q1, q0], 0.03);
  };
  wing(G, A, E, F, 6, ['trim:white', 'greenhouse'], 1.5); wing(H, C, E, D, 7, ['glassTint', 'glassTint'], 1.1);
  const block = [G, E, H, B], cx = 384.5, cz = -721, R = 8.4, y0 = h + 0.7, rise = 6.2, ring = (r, y, n = 24) => Array.from({ length: n }, (_, i) => [cx + Math.cos(i * 2 * Math.PI / n) * r, y, cz + Math.sin(i * 2 * Math.PI / n) * r]);
  K.addWalls('greenhouse', block, 0, h); K.addWalls('trim:white', block, h, y0); K.addWalls('stoneWarm', K.insetPoly(block, -0.06), 0, 0.5); K.addCap('deck', block, 0.03);
  const mouth = ring(R, y0).map((p) => [p[0], p[2]]); K.addCap('trim:grey', block, y0, false, [mouth]); K.addCap('trim:white', block, h, true, [mouth]); K.addWalls('trim:white', mouth, h, y0 + 0.3);
  const N = 5; let last = ring(R, y0 + 0.3); const glass = buf('greenhouse');
  for (let k = 1; k <= N; k++) {
    const a = k / N * Math.PI / 2, cur = ring(Math.max(0.5, R * Math.cos(a)), y0 + 0.3 + rise * Math.sin(a));
    cur.forEach((p, i) => { const j = (i + 1) % cur.length, q = last[i], e = last[j], n = [p[0] - cx, 3, p[2] - cz]; glass.quadO([...q, i / 3, k / 4], [...e, (i + 1) / 3, k / 4], [...cur[j], (i + 1) / 3, (k + 1) / 4], [...p, i / 3, (k + 1) / 4], ...n); if (i % 2 === 0) K.addBeam('white', q, p, 0.14); K.addBeam('white', p, cur[j], 0.09); });
    last = cur;
  }
  K.addCyl('white', cx, y0 + 0.3 + rise, cz, 0.6, 0.5, 10);
  K.addCyl('cactus', cx, 0, cz, 0.35, 5.5, 9, 0.22); for (let i = 0; i < 9; i++) { const a = i * 0.7; K.addBeam('garden', [cx, 5.4, cz], [cx + Math.cos(a) * 3, 6.4 - (i % 3) * 0.7, cz + Math.sin(a) * 3], 0.35); }
  for (const q of block) K.addBeam('white', [q[0], 0, q[1]], [q[0], h, q[1]], 0.3);
  b.h = y0 + 0.8 + rise;
}
function ringGarden(K) {
  const [cx, cz] = RING, wine = wineLeaves(K), rn = K.mulberry(40);
  const W = K.buf(pale(K)), n = K.low ? 36 : 60, kerb = (i, r, y) => { const t = i / n * 2 * Math.PI, x = cx + Math.cos(t) * r, z = cz + Math.sin(t) * r; return [x, y, z, x / 8, z / 8]; };
  for (let i = 0; i < n; i++) { const t = (i + 0.5) / n * 2 * Math.PI, o = RING[2] + 0.28, q = RING[2] - 0.27; W.quadO(kerb(i, q, 0.09), kerb(i + 1, q, 0.09), kerb(i + 1, o, 0.09), kerb(i, o, 0.09), 0, 1, 0); for (const [r, s] of [[o, 1], [q, -1]]) W.quadO(kerb(i, r, 0), kerb(i + 1, r, 0), kerb(i + 1, r, 0.09), kerb(i, r, 0.09), Math.cos(t) * s, 0, Math.sin(t) * s); }
  for (const [x, z, a] of STONES) { const u = [Math.cos(a) * 0.3, Math.sin(a) * 0.3], v = [-Math.sin(a) * 0.14, Math.cos(a) * 0.14], f = (i, j) => [x + u[0] * i + v[0] * j, 0.05, z + u[1] * i + v[1] * j, 0, 0]; W.quadO(f(-1, -1), f(1, -1), f(1, 1), f(-1, 1), 0, 1, 0); }
  // a bushy dome: rings of points pushed in and out, shaded by its own facets
  const dome = (key, x, z, a, b, h, seg, rows, rough) => {
    const P = Array.from({ length: rows }, (_, j) => Array.from({ length: seg }, (_, i) => { const t = i / seg * 2 * Math.PI, e = j / rows * Math.PI / 2, k = 1 + (rn() - 0.5) * rough; return [x + Math.cos(t) * Math.cos(e) * a * k, j ? Math.sin(e) * h * (1 + (rn() - 0.5) * rough) : 0, z + Math.sin(t) * Math.cos(e) * b * k]; })), top = [x, h, z], B = K.buf(key);
    const tri = (p, q, r) => { const f = (c) => [...c, c[0] / 2, c[2] / 2]; B.quadO(f(p), f(q), f(r), f(r), (p[0] + q[0] + r[0]) / 3 - x, 0.6, (p[2] + q[2] + r[2]) / 3 - z); };
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const k = (i + 1) % seg, p = P[j][i], q = P[j][k]; if (j === rows - 1) tri(p, q, top); else { tri(p, q, P[j + 1][k]); tri(p, P[j + 1][k], P[j + 1][i]); } }
  };
  const s = K.low ? 12 : 22, r = K.low ? 3 : 6;
  dome(wine, cx - 2.6, cz + 0.3, 3.5, 4, 1.25, s, r, 0.16); dome(wine, cx + 1.9, cz + 1.6, 1.1, 0.95, 0.7, 9, 3, 0.2);
  for (const [x, z, a, b] of [[-0.4, -3.4, 2.4, 1.6], [0.9, -1.4, 1.5, 1.9], [-3, -4.4, 1.8, 1.2]]) dome(yellowLeaves(K), cx + x, cz + z, a, b, 0.5, 10, 3, 0.24);
  for (const [t, d, l, a] of HEDGES) K.addBox(hedge(K, 'green'), cx + Math.cos(t) * d, 0, cz + Math.sin(t) * d, l, 0.75, 0.62, t + Math.PI / 2 + a);
}
export function buildGarden(K) {
  soilMat(K); ringGarden(K);
  for (const [ring, a, step, h] of [[GREEN_PLOTS[0], 0.77, 2.2, 0.4], [GREEN_PLOTS[1], 0.77, 2.2, 0.4], [OLIVE_PLOT, 0.77, 2.2, 0.25], [FIELD, -0.1, 5, 0.3]]) {   // planted rows
    const inn = K.insetPoly(ring, 1), c = Math.cos(a), s = Math.sin(a), bb = K.pBox(ring), cx = (bb[0] + bb[2]) / 2, cz = (bb[1] + bb[3]) / 2, R = Math.hypot(bb[2] - bb[0], bb[3] - bb[1]) / 2;
    for (let v = Math.ceil(-R / step) * step; v < R; v += step) { let run = []; const end = () => { if (run.length > 1) { const a0 = run[0], a1 = run[run.length - 1]; K.addRibbon('garden', [a0, a1], step * 0.36, 0, h); } run = []; }; for (let u = -R; u < R; u += 1) { const p = [cx + c * u - s * v, cz + s * u + c * v]; if (K.pip(...p, inn)) run.push(p); else end(); } end(); }
  }
  // sheds in the greenhouse yard, probable
  for (const [x, z, L, W, h, roof] of [[418.5, -727.5, 15, 9, 3.4, 'trim:white'], [429, -715, 14, 11, 3, 'roof:mid']]) { const p = K.rectPoly(x, z, L, W, 0.9); K.addWalls('f:plain', p, 0, h); K.addPrism('trim:grey', K.insetPoly(p, -0.4), h, h + 0.22, roof); }
  // deck and pergola on the river
  const [d0, d1] = RIVER_DECK, a = Math.atan2(d1[1] - d0[1], d1[0] - d0[0]), dl = Math.hypot(d1[0] - d0[0], d1[1] - d0[1]), on = (u, v) => [d0[0] + Math.cos(a) * u - Math.sin(a) * v, d0[1] + Math.sin(a) * u + Math.cos(a) * v];
  K.walk(K.rectPoly((d0[0] + d1[0]) / 2, (d0[1] + d1[1]) / 2, dl, 4.5, a), 0.44); K.addRibbon('dark', RIVER_DECK, 4.2, 0.2, 0.35);
  for (let u = 0.15; u < dl; u += 0.3) { const [x, z] = on(u, 0); K.addBox('wood', x, 0.35, z, 0.26, 4.5, 0.08, a); }
  for (let u = 0.4; u < dl; u += 2.55) for (const v of [-2, 2]) { const [x, z] = on(u, v); K.addCyl('wood', x, -0.8, z, 0.12, 1.12, 7); }
  { // rail on the sides that stand over the water
    const post = (u, v) => { const [x, z] = on(u, v); K.addBox('wood', x, 0.43, z, 0.1, 0.1, 1.02, a); }, p3 = (u, v, y) => { const [x, z] = on(u, v); return [x, y, z]; }, from = dl - 9.6;
    for (const v of [-2.15, 2.15]) { for (let u = from; u < dl; u += 1.9) post(u, v); post(dl - 0.1, v); for (const y of [0.86, 1.42]) K.addBeam('wood', p3(from, v, y), p3(dl - 0.1, v, y), y > 1 ? 0.12 : 0.07); }
    post(dl - 0.1, 0); for (const y of [0.86, 1.42]) K.addBeam('wood', p3(dl - 0.1, -2.15, y), p3(dl - 0.1, 2.15, y), y > 1 ? 0.12 : 0.07);
  }
  for (const x of [303.5, 307.2, 310.9, 314.6]) for (const z of [-352.4, -345.2]) K.addBox('wood', x, 0, z, 0.22, 0.22, 2.9, 0); for (const z of [-352.4, -345.2]) K.addBox('wood', 309, 2.9, z, 13, 0.2, 0.26, 0); for (let x = 303; x < 315.5; x += K.low ? 1.4 : 0.8) K.addBox('wood', x, 3.16, -348.8, 0.12, 8.4, 0.18, 0);
  // round yard by the north-eastern stream
  const roof = K.rectPoly(540, -602, 8.5, 8.5, 0.75); for (const q of K.insetPoly(roof, 0.8)) K.addCyl('white', q[0], 0, q[1], 0.16, 3.4, 8);
  K.addPrism('trim:white', roof, 3.4, 3.65); K.addCap('trim:white', roof, 3.4, true); K.addHipRoof('trim:white', roof, 3.66, 1.1, 3, 0.2);
  for (let i = 0; i < 6; i++) { const t = i * Math.PI / 3 + 0.4, x = 540 + Math.cos(t) * 10.5, z = -602 + Math.sin(t) * 10.5; if (!K.inWater(x, z)) K.addBox('stoneWarm', x, 0, z, 2, 0.5, 0.45, t + Math.PI / 2); }
}
export function plantGarden(G) {
  G.area('islet', (A) => { for (const [x, z] of [[261, -745], [258, -739], [264.5, -738], [260, -732], [265, -729], [261, -725.5]]) A.put('maple', x, z, 0.72); });
  G.area('garden soil', (A) => { A.fill(SOIL, 9, [['shrub', 4], ['camphor', 1], ['cherry', 1]], { s: 0.6 }); A.fill([[229, -850], [262, -852], [260, -841], [232, -842]], 6, 'camphor', { s: 0.8 }); });
  G.area('garden arm', (A) => A.fill([[343, -846], [336, -828], [330, -810], [320, -799], [316, -792], [330, -794], [342, -812], [352, -838]], 6, [['camphor', 3], ['maple', 1], ['shrub', 2]], { s: 0.8 }));
  G.area('lawn garden', (A) => { A.fill([[286, -556], [297, -556], [306, -568], [300, -580], [288, -576]], 6, [['camphor', 3], ['maple', 1]], { s: 0.85 }); A.fill([[273, -556], [286, -555], [287, -532], [279, -530]], 5.5, 'camphor', { s: 0.8 }); for (const [x, z] of [[310, -530], [326, -528], [318, -558], [305, -503], [316, -501], [324, -503], [292, -515]]) A.put('camphor', x, z, 0.6); });
  G.area('sakura', (A) => A.fill(CHERRIES, 9, [['cherry', 7], ['shrub', 1]], { s: 0.9 }));
  G.area('orchard', (A) => A.grid(ORCHARD, 6.5, 6.5, 'cherry', { s: 0.62, ang: 0.06 }));
  G.area('greenhouse court', (A) => { for (const [x, z] of [[406, -722], [411, -715], [408, -728]]) A.put('shrub', x, z, 0.8); });
  G.area('riverside', (A) => A.row([[292, -361], [299, -352], [297, -346]], 6, 'camphor', { s: 0.75 }));
}
