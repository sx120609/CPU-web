// 精业济群大道 (以诚路 rebuilt in 2026) and 精业济群广场, the roundabout at its north end.
//
// Forms, sizes and wording are read off the school's photographs of 8 November 2026 (news.cpu.edu.cn, c243a247615): the
// ring with the lettering 我是中国药大人 at the south end, measured against the corner of building A, and the bronze square
// ding in its hexagonal pool. The aerial pictures are older than the works, so the places along the avenue are worked out
// from those photographs and good to a few metres. The backs of both pieces are not in any picture; they follow the fronts.
import { skin, turned, boulder } from './shapes.js';
import { hedge } from './square.js';

const TAU = Math.PI * 2, lerp = (a, b, t) => a + (b - a) * t;
// s to the right of someone facing the piece, d towards them
const frame = ([x, z], [ux, uz]) => ({ at: (s, d) => [x - uz * s - ux * d, z + ux * s - uz * d], p: (s, y, d) => [x - uz * s - ux * d, y, z + ux * s - uz * d], v: (s, y, d) => [-uz * s - ux * d, y, ux * s - uz * d], ang: Math.atan2(ux, -uz) });
export const RONDO = [-50.9, -100], RING_ROAD = 25;
const SIGN_AT = [-264, 221.8], LAWN = [7.2, 8.7];
const SIGN = frame(SIGN_AT, [0.5097, -0.8603]), DING = frame(RONDO, [0.546, -0.838]);
// where the paving stops at 济群路, and the centre line (its first point is the old junction)
const START = [-270.6, 233], END = [[3, -12], [3, 12], [-7, 12], [-11.8, -12]].map(([a, v]) => [START[0] + 0.5097 * a + 0.8603 * v, START[1] - 0.8603 * a + 0.5097 * v]);
const LINE = [[-277.6, 244.8], [-253.3, 203.8], [-227, 163.5], [-208.1, 134.5], [-157.2, 56.7], [-107.6, -19.3], [-88.6, -48.4], [-65.6, -83.7]];
const hexagon = (side, F = DING) => Array.from({ length: 6 }, (_, k) => { const a = (k - 0.5) * Math.PI / 3; return F.at(Math.sin(a) * side, Math.cos(a) * side); }); // its first edge faces the avenue
const PLAZA = hexagon(18), POOL = [10.7, 10.23, 9.77], BED = [[3.7, 15.5], [5.2, 13.1], [8.8, 13.1], [8.8, 15.5]];
export const lawnRing = (n = 40, grow = 0) => Array.from({ length: n }, (_, i) => { const a = i / n * TAU, c = Math.cos(a), s = Math.sin(a), k = (Math.abs(c) ** 2.3 + Math.abs(s) ** 2.3) ** (-1 / 2.3); return SIGN.at(c * k * (LAWN[0] + grow), s * k * (LAWN[1] + grow)); });

// ---- paint ----
const stream = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
// Long granite slabs down the avenue, some of the strips darker; `rn` is a stream of its own.
function paintAvenue(g, P) {
  const line = LINE, rn = stream(20261108), run = [START, ...LINE.slice(1)];
  g.save(); g.beginPath(); P.tracePoly(g, END); P.tracePoly(g, [...P.offsetLine(run, 12), ...P.offsetLine(run, -12).reverse()]);
  g.clip(); g.lineCap = 'butt';
  for (let o = -12; o < 12;) {
    const w = 0.8 + rn() * 0.7, dark = rn(), at = P.offsetLine(line, o + w / 2); g.lineWidth = w + 0.02; g.strokeStyle = dark > 0.9 ? '#7a7d82' : dark > 0.68 ? '#979998' : dark > 0.4 ? '#c0c0ba' : '#b2b2ad';
    P.traceLine(g, at); g.stroke();
    g.setLineDash([2.35, 2.35]); g.lineDashOffset = rn() * 4.7; g.strokeStyle = 'rgba(255,255,250,.09)'; P.traceLine(g, at); g.stroke(); g.setLineDash([]);
    g.lineWidth = 0.08; g.strokeStyle = 'rgba(70,72,72,.4)'; P.traceLine(g, P.offsetLine(line, o)); g.stroke(); o += w;
  }
  g.restore();
}
function paintPlaza(g, P) {
  P.fillPoly(g, P.circlePoly(...RONDO, RING_ROAD, 72), '#4d4f52');
  g.save(); g.beginPath(); P.tracePoly(g, PLAZA); g.fillStyle = '#a9aaa6'; g.fill(); g.clip(); g.lineCap = 'butt';
  const rn = stream(906), line = (a, b) => { g.beginPath(); g.moveTo(...DING.at(...a)); g.lineTo(...DING.at(...b)); g.stroke(); };
  for (let d = -16; d < 16;) { const w = 0.3 + rn() * 0.35; g.lineWidth = w; g.strokeStyle = ['#b5b6b2', '#a2a4a1', '#adaeaa', '#92959a'][Math.floor(rn() * 3.4)]; line([-19, d + w / 2], [19, d + w / 2]); d += w; }
  g.strokeStyle = 'rgba(70,72,72,.35)'; g.lineWidth = 0.08; for (let s = -18; s <= 18; s += 2.4) line([s, -16], [s, 16]);
  g.restore(); g.save(); g.strokeStyle = '#8d8f90'; g.lineWidth = 0.35; g.beginPath(); P.tracePoly(g, PLAZA); g.stroke(); g.restore();
}
export const jingyeGround = [
  { at: 'road', p: END, fill: '#b4b4af', hard: true }, { at: 'road', draw: paintAvenue },
  { at: 'road', p: Array.from({ length: 48 }, (_, i) => [RONDO[0] + Math.cos(i / 48 * TAU) * RING_ROAD, RONDO[1] + Math.sin(i / 48 * TAU) * RING_ROAD]), fill: '#4d4f52', hard: true },
  { at: 'road', draw: paintPlaza },
  { at: 'road', p: lawnRing(), fill: '#7f9d4b', tex: 'grass', edge: ['#d2d1ca', 0.45], hard: true },
];

// ---- shapes ----
function quad(B, q, n, uv) {
  const [a, b, c] = q, x = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), y = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), z = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const N = Array.isArray(n[0]) ? n : [n, n, n, n], turn = x * N[0][0] + y * N[0][1] + z * N[0][2] < 0;
  for (const t of turn ? [[0, 2, 1], [0, 3, 2]] : [[0, 1, 2], [0, 2, 3]]) { for (const k of t) { B.p.push(...q[k]); B.n.push(...N[k]); B.u.push(...uv[k]); } B.o.push(B.cur); }
}
// A strip between two closed rings of equal length; `n(j)` is the normal at point j, u runs in metres along the first ring.
function band(K, key, A, B, n, { tile = 1, v0 = 0, v1 = null, skip = () => false } = {}) {
  const Q = K.buf(key), m = A.length; let u = 0;
  for (let j = 0; j < m; j++) {
    const k = (j + 1) % m, w = Math.hypot(A[k][0] - A[j][0], A[k][2] - A[j][2]), h = v1 ?? Math.hypot(...[0, 1, 2].map((i) => A[j][i] - B[j][i])) / tile;
    if (!skip(j)) quad(Q, [A[j], A[k], B[k], B[j]], [n(j), n(k), n(k), n(j)], [[u, v0], [u + w / tile, v0], [u + w / tile, h], [u, h]]); u += w / tile;
  }
}
// A brush stroke: a line of [x, y, width] with round ends, given a thickness and a softened front edge. `map` puts the
// drawing plane (x right, y up, z out of it) into the world, `dir` does the same for directions.
function stroke(K, face, side, pts, thick, map, dir, { step = K.low ? 2 : 5, soft = 0.03, back = true } = {}) {
  const S = [], at = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < step; k++) { const t = k / step, a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2); S.push([0, 1, 2].map((e) => 0.5 * (2 * b[e] + (c[e] - a[e]) * t + (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * t * t + (3 * b[e] - a[e] - 3 * c[e] + d[e]) * t ** 3))); }
  S.push([...at(pts.length - 1)]);
  const T = S.map((_, i) => { const a = S[Math.max(0, i - 1)], b = S[Math.min(S.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }), arcs = K.low ? [0.5] : [0.2, 0.4, 0.6, 0.8];
  const side2 = (q, t, r, o) => [q[0] - t[1] * r * o, q[1] + t[0] * r * o], tip = (q, t, r, out, a) => { const c = Math.cos(a) * r, s = Math.sin(a) * r * 0.75; return [q[0] - t[1] * c + t[0] * s * out, q[1] + t[0] * c + t[1] * s * out]; };
  const outline = (cut) => { const r = (q) => Math.max(0.004, q[2] / 2 - cut), n = S.length - 1; return [...S.map((q, i) => side2(q, T[i], r(q), 1)), ...arcs.map((a) => tip(S[n], T[n], r(S[n]), 1, a * Math.PI)), ...S.map((q, i) => side2(q, T[i], r(q), -1)).reverse(), ...arcs.map((a) => tip(S[0], T[0], r(S[0]), -1, Math.PI - a * Math.PI))]; };
  const row = (cut, z) => outline(cut).map(([x, y]) => map(x, y, z)), z1 = thick / 2;
  skin(K, side, K.low ? [row(0, -z1), row(0, z1)] : [row(0, -z1), row(0, z1 - soft), row(soft * 0.3, z1 - soft * 0.3), row(soft, z1)], 1);
  for (const [z, cut, n, key] of [[z1, K.low ? 0 : soft, 1, face], ...(back ? [[-z1, 0, -1, side]] : [])]) {
    const B = K.buf(key), N = dir(0, 0, n), O = outline(cut), m = S.length, e = arcs.length, W = (q) => map(q[0], q[1], z), uv = (q) => [q[0], q[1]], put = (...q) => quad(B, q.map(W), N, q.map(uv));
    for (let i = 0; i < m - 1; i++) put(O[i], O[i + 1], O[2 * m + e - 2 - i], O[2 * m + e - 1 - i]);
    const fan = (c, ring) => { for (let i = 0; i < ring.length - 1; i++) { const q = [c, ring[i], ring[i + 1]].map(W), a = [0, 1, 2].map((k) => q[1][k] - q[0][k]), b = [0, 1, 2].map((k) => q[2][k] - q[0][k]), s = (a[1] * b[2] - a[2] * b[1]) * N[0] + (a[2] * b[0] - a[0] * b[2]) * N[1] + (a[0] * b[1] - a[1] * b[0]) * N[2]; for (const k of s < 0 ? [0, 2, 1] : [0, 1, 2]) { B.p.push(...q[k]); B.n.push(...N); B.u.push(...uv([c, ring[i], ring[i + 1]][k])); } B.o.push(B.cur); } };
    fan(S[m - 1], O.slice(m - 1, m + e + 1)); fan(S[0], [...O.slice(2 * m + e - 1), O[0]]);
  }
}

// ---- 我是中国药大人 ----
// The strokes as they run in the photograph, in its pixels ([x, y, width], y down), with the turn of the outer letters
// taken out. `mid` and `foot` are the letter's middle and lowest point, `wide` its room on the arc in metres, `lift` its
// height over the rim, `legs` the posts under it.
const GLYPHS = [
  { mid: 335, foot: 704, k: 0.00262, wide: 0.84, lift: 0, legs: [[300, 600]], s: [
    [[352, 292, 58], [362, 380, 58], [378, 480, 58], [408, 580, 58], [446, 676, 62]], [[340, 350, 40], [290, 380, 36], [232, 410, 18]], [[180, 512, 36], [240, 488, 42], [310, 440, 48], [390, 396, 48], [440, 380, 48], [478, 380, 38]],
    [[302, 400, 34], [312, 500, 44], [318, 570, 46], [292, 604, 40], [246, 584, 34]], [[232, 596, 28], [290, 574, 40], [340, 552, 38], [378, 512, 26]], [[462, 458, 48], [430, 505, 42], [384, 545, 32], [330, 570, 24]]] },
  { mid: 655, foot: 628, k: 0.00268, wide: 0.86, lift: 0.27, legs: [[550, 584], [736, 610]], s: [
    [[582, 334, 32], [578, 385, 34], [592, 436, 34]], [[596, 316, 32], [630, 298, 42], [664, 294, 44], [686, 318, 38], [684, 370, 36], [674, 424, 38]], [[596, 372, 30], [640, 356, 30], [676, 356, 26]], [[600, 412, 34], [640, 396, 34], [680, 392, 28]],
    [[516, 498, 34], [562, 480, 36], [622, 450, 32], [684, 420, 28], [712, 416, 18]], [[630, 440, 40], [630, 500, 44], [634, 548, 48]], [[640, 480, 44], [676, 476, 46], [704, 472, 34]], [[596, 516, 48], [548, 566, 38], [500, 608, 18]], [[596, 530, 42], [650, 562, 54], [718, 600, 56], [772, 600, 36], [818, 588, 12]]] },
  { mid: 990, foot: 742, k: 0.00256, wide: 0.82, lift: 0, legs: [], s: [
    [[1002, 246, 42], [1005, 300, 50], [1002, 400, 48], [1004, 520, 42], [1008, 630, 42], [1001, 716, 46]], [[880, 420, 34], [860, 462, 44], [866, 502, 56], [890, 494, 52], [922, 448, 44], [962, 412, 42], [1012, 376, 42], [1062, 360, 42], [1108, 358, 44], [1122, 378, 46], [1086, 408, 40], [1032, 440, 46], [986, 480, 52], [954, 490, 42]]] },
  { mid: 1272, foot: 608, k: 0.00278, wide: 0.62, lift: 0.37, legs: [[1194, 590], [1346, 590]], s: [
    [[1190, 434, 42], [1189, 505, 44], [1194, 580, 40]], [[1190, 424, 34], [1214, 370, 38], [1254, 332, 40], [1306, 324, 40], [1344, 344, 40], [1360, 396, 38], [1361, 480, 36], [1354, 550, 38], [1342, 590, 32]],
    [[1222, 450, 38], [1256, 400, 46], [1290, 370, 40]], [[1300, 366, 34], [1320, 382, 30]], [[1312, 418, 40], [1318, 470, 38], [1304, 530, 40]], [[1226, 530, 38], [1262, 492, 42], [1290, 440, 38]], [[1264, 410, 38], [1272, 470, 40], [1262, 560, 36]], [[1236, 574, 32], [1282, 582, 44], [1320, 552, 34]]] },
  { mid: 1532, foot: 640, k: 0.00285, wide: 0.82, lift: 0.28, legs: [[1486, 600], [1566, 620]], x: 1.3, s: [
    [[1504, 326, 30], [1508, 386, 30], [1502, 452, 28]], [[1428, 474, 34], [1476, 436, 40], [1530, 402, 42], [1586, 376, 38], [1638, 368, 26]], [[1608, 304, 30], [1572, 366, 32], [1538, 436, 38], [1494, 494, 44], [1466, 540, 30]], [[1518, 500, 36], [1496, 536, 34], [1484, 562, 26]], [[1516, 552, 30], [1510, 590, 38], [1498, 628, 32]],
    [[1570, 440, 26], [1554, 492, 34], [1576, 504, 40], [1600, 502, 44], [1600, 560, 44], [1586, 612, 42], [1562, 630, 30]], [[1540, 540, 24], [1550, 580, 28]]] },
  { mid: 140, foot: 316, k: 0.00278, wide: 0.72, lift: 0.31, legs: [[40, 290], [240, 280]], s: [
    [[18, 134, 40], [88, 114, 46], [170, 96, 46], [240, 90, 34]], [[142, 16, 52], [138, 90, 52], [116, 180, 52], [76, 250, 48], [30, 298, 40]], [[134, 138, 34], [166, 200, 46], [210, 252, 50], [256, 286, 28]]] },
  { mid: 132, foot: 290, k: 0.00285, wide: 0.7, lift: 0.39, legs: [[42, 262], [228, 256]], s: [
    [[124, 14, 54], [116, 90, 54], [86, 180, 52], [28, 268, 36]], [[116, 104, 34], [152, 174, 48], [204, 236, 50], [252, 268, 26]]] },
];
const RIM = 0.3, ARC = 2.88, canopy = (s, d) => 1.42 + 0.085 * s + 0.1 * d; // height of the ring's underside: highest at the front right
function buildSign(K) {
  const F = SIGN, n = K.low ? 28 : 72, ring = (r, y, s0 = 0) => Array.from({ length: n }, (_, j) => { const a = j / n * TAU, s = s0 + Math.sin(a) * r, d = Math.cos(a) * r; return F.p(s, typeof y === 'function' ? y(s, d) : y, d); });
  const out = (j) => F.v(Math.sin(j / n * TAU), 0, Math.cos(j / n * TAU)), inn = (j) => out(j).map((v) => -v), up = () => [0, 1, 0], down = () => [0, -1, 0];
  const black = K.mat('jyBlack', '#212325', { roughness: 0.2 }), grass = turf(K), stone = K.mat('jyStone', '#a3a6a8', { roughness: 0.6 }), water = pondWater(K), post = K.mat('jyPost', '#aab2b5', { roughness: 0.45, metalness: 0.3 }), white = K.mat('jyRing', '#f8f6ee', { roughness: 0.42, metalness: 0.1 });
  // round base: granite rim, a black trough with water in it, grass in the middle
  band(K, stone, ring(3.24, 0), ring(3.14, RIM), out); band(K, stone, ring(3.14, RIM), ring(2.62, RIM), up); band(K, black, ring(2.62, RIM), ring(2.62, 0.05), inn); band(K, water, ring(2.62, 0.1), ring(2.12, 0.1), up);
  K.addCap(grass, lawnRing(K.low ? 24 : 48), 0.05); K.addCap(grass, Array.from({ length: n }, (_, j) => F.at(Math.sin(j / n * TAU) * 1.99, Math.cos(j / n * TAU) * 1.99)), 0.31);
  band(K, black, ring(2.12, 0.05), ring(2.12, 0.37), out); band(K, black, ring(2.12, 0.37), ring(1.97, 0.37), up); band(K, black, ring(1.97, 0.37), ring(1.97, 0.28), inn);
  // the ring on its posts
  const S0 = -0.45, lift = (h) => (s, d) => canopy(s, d) + h;
  band(K, white, ring(3.32, lift(0), S0), ring(3.4, lift(0.34), S0), out); band(K, white, ring(3.4, lift(0.34), S0), ring(3.44, lift(0.4), S0), out); band(K, white, ring(3.44, lift(0.4), S0), ring(3.32, lift(0.42), S0), up); band(K, white, ring(3.32, lift(0.42), S0), ring(1.36, lift(0.3), S0), up);
  band(K, white, ring(3.32, lift(0), S0), ring(1.36, lift(0.06), S0), down); band(K, white, ring(1.36, lift(0.06), S0), ring(1.36, lift(0.3), S0), inn);
  const gold = goldLight(K); band(K, gold, ring(2.5, lift(-0.012), S0), ring(2.41, lift(-0.012), S0), down); band(K, gold, ring(2.5, lift(-0.012), S0), ring(2.5, lift(0.02), S0), out); band(K, gold, ring(2.41, lift(-0.012), S0), ring(2.41, lift(0.02), S0), inn);
  for (const a of [-50, -16, 17, 48, 96, 150, 205]) { const s = Math.sin(a * TAU / 360) * 1.86, d = Math.cos(a * TAU / 360) * 1.86, [x, z] = F.at(s, d); K.addCyl(post, x, 0.28, z, 0.075, canopy(s, d) - 0.24, K.low ? 6 : 12); }
  // a thin curtain of water falls from the ring into the trough
  band(K, waterfall(K), ring(2.36, 0.1), ring(2.36, lift(0.02)), out, { tile: 0.9, v1: 1.1 });
  // the letters stand along the front of the rim
  const face = K.mat('jyLetter', '#f6f6f8', { roughness: 0.5, emissive: '#f3f6ff', emissiveIntensity: 0 }), side = K.mat('jyLetterSide', '#e6e5ea', { roughness: 0.6, emissive: '#dfe6ff', emissiveIntensity: 0 });
  if (!K.nightMats.some((q) => q.m === K.MAT[face])) K.nightMats.push({ m: K.MAT[face], k: 0.85 }, { m: K.MAT[side], k: 0.3 });
  if (K.MAT[face].color.r < 1) { K.MAT[face].color.setScalar(2.3); K.MAT[side].color.setScalar(1.35); K.MAT[white].userData.fill = 0.67; } // translucent panels: brighter than paint in the ring's shade
  const total = GLYPHS.reduce((t, q) => t + q.wide * 0.94, 0); let run = -total / 2;
  for (const g of GLYPHS) {
    const a = (run + g.wide * 0.47) / ARC, c = Math.cos(a), s = Math.sin(a), k = g.k * 0.93, m = (x, y) => [(x - g.mid) * k * (g.x || 1), (g.foot - y) * k + g.lift]; run += g.wide * 0.94;
    const map = (x, y, z) => F.p(s * (ARC + z) + c * x, RIM + y, c * (ARC + z) - s * x), dir = (x, y, z) => F.v(s * z + c * x, y, c * z - s * x);
    for (const line of g.s) stroke(K, face, side, line.map(([x, y, w]) => [...m(x, y), w * k * (g.x ? 1.12 : 1)]), 0.19, map, dir);
    for (const [x, y] of g.legs) { const [u, h] = m(x, y), [px, , pz] = map(u, 0, 0); K.addCyl(post, px, RIM, pz, 0.032, h, K.low ? 5 : 8); }
  }
  // nobody walks through it, or bumps their head on the low side of the ring
  for (let i = 0; i < 20; i++) { const [p, q] = [i, i + 1].map((j) => F.at(-0.25 + Math.sin(j / 20 * TAU) * 3.5, Math.cos(j / 20 * TAU) * 3.5)); K.recWall(...p, ...q, 0, 2); }
  const [x, z] = F.at(0, 0); K.light([x, z], [x, z], { r: 7, k: 0.9 });
}

// ---- water and light ----
function turf(K) { // mown lawn; its own sheet keeps the tall blades of the meadows off it
  if (!K.MAT.jyTurf) {
    const N = K.low ? 256 : 512, c = K.mkCanvas(N, N), g = c.getContext('2d'), rn = K.mulberry(79); g.fillStyle = '#6c8640'; g.fillRect(0, 0, N, N);
    for (let i = 0; i < N * 26; i++) { const a = rn() * 6.3, l = 1.5 + rn() * 3, x = rn() * N, y = rn() * N, v = rn(); g.strokeStyle = v < 0.4 ? 'rgba(74,98,36,.5)' : v < 0.92 ? 'rgba(134,162,74,.4)' : 'rgba(178,164,98,.5)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
    K.MAT.jyTurf = new K.THREE.MeshStandardMaterial({ map: K.canvasTex(c), roughness: 1 }); K.MAT.jyTurf.map.repeat?.set(4, 4);
  }
  return 'jyTurf';
}
function moving(K, key, make, flow) {
  if (!K.MAT[key]) {
    const m = K.MAT[key] = make(); m.userData.seasonPatched = true; // no snow on running water
    if (K.time) m.onBeforeCompile = (sh) => { sh.uniforms.uTime = K.time; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace(...flow); };
  }
  return key;
}
const scroll = (v) => ['#include <uv_vertex>', `#include <uv_vertex>\n vMapUv += fract(uTime * vec2(${v}));`];
function pondWater(K) {
  return moving(K, 'jyWater', () => {
    const N = K.low ? 128 : 256, c = K.mkCanvas(N, N), g = c.getContext('2d'), rn = K.mulberry(77); g.fillStyle = '#29343a'; g.fillRect(0, 0, N, N);
    for (let i = 0; i < 420; i++) { const x = rn() * N, y = rn() * N, w = (0.03 + rn() * 0.07) * N; g.strokeStyle = rn() < 0.55 ? 'rgba(168,186,190,.13)' : 'rgba(12,18,18,.3)'; g.lineWidth = 1 + rn() * N / 110; for (const [dx, dy] of [[0, 0], [-N, 0], [N, 0], [0, -N], [0, N]]) { g.beginPath(); g.ellipse(x + dx, y + dy, w, w * 0.3, (rn() - 0.5) * 0.02, 0, TAU); g.stroke(); } }
    return new K.THREE.MeshStandardMaterial({ map: K.canvasTex(c), roughness: 0.12, metalness: 0.15 });
  }, scroll('0.013, 0.021'));
}
function waterfall(K) {
  const key = moving(K, 'jyFall', () => {
    const W = 128, H = 256, c = K.mkCanvas(W, H), g = c.getContext('2d'), rn = K.mulberry(78); g.clearRect(0, 0, W, H);
    for (let i = 0; i < 150; i++) { const x = rn() * W, y = rn() * H, h = H * (0.12 + rn() * 0.5), a = 0.08 + rn() * 0.3; for (const o of [0, -H]) { const f = g.createLinearGradient(0, y + o, 0, y + o + h); f.addColorStop(0, 'rgba(236,244,246,0)'); f.addColorStop(0.5, `rgba(236,244,246,${a.toFixed(2)})`); f.addColorStop(1, 'rgba(236,244,246,0)'); g.fillStyle = f; g.fillRect(x, y + o, 0.8 + rn() * 2, h); } }
    return new K.THREE.MeshStandardMaterial({ map: K.canvasTex(c), transparent: true, depthWrite: false, side: K.THREE.DoubleSide, roughness: 0.3, emissive: '#ffe9c4', emissiveIntensity: 0 });
  }, scroll('0.0, 1.1'));
  if (!K.nightMats.some((q) => q.m === K.MAT[key])) K.nightMats.push({ m: K.MAT[key], k: 0.3 }); return key;
}
function foam(K) {
  const key = moving(K, 'jyFoam', () => new K.THREE.MeshStandardMaterial({ color: '#eef3f4', roughness: 0.7, emissive: '#ffe6bd', emissiveIntensity: 0 }), ['#include <begin_vertex>', '#include <begin_vertex>\n { float up = max(0.0, position.y - 0.62); transformed.y += up * (0.22 * sin(uTime * 5.0 + position.x * 9.0) + 0.16 * sin(uTime * 8.3 + position.z * 11.0)); transformed.x += up * 0.12 * sin(uTime * 9.0 + position.z * 6.0); }']);
  if (!K.nightMats.some((q) => q.m === K.MAT[key])) K.nightMats.push({ m: K.MAT[key], k: 0.45 }); return key;
}
function goldLight(K) {
  const key = K.mat('jyGold', '#e9c06a', { roughness: 0.4, emissive: '#ffc566', emissiveIntensity: 0 }); if (!K.nightMats.some((q) => q.m === K.MAT[key])) K.nightMats.push({ m: K.MAT[key], k: 2.2 }); return key;
}

// ---- the ding ----
// One picture for all of the bronze: the decorated face (1000 x 560 of its 1024 wide units), below it the pattern of the
// flanges and plain metal. The strokes of the mask are also built in relief.
const MASK = [ // left half, mirrored about x = 503
  [[240, 134, 10], [262, 172, 34], [312, 200, 46], [372, 214, 46], [414, 222, 34]], [[326, 278, 16], [384, 262, 24], [432, 276, 24], [456, 318, 22], [458, 380, 16]], [[238, 252, 6], [266, 290, 32], [318, 316, 18]], [[336, 392, 22], [370, 362, 26], [410, 372, 28], [430, 408, 26]],
  [[136, 146, 10], [178, 182, 24], [204, 232, 24], [204, 276, 12]], [[138, 268, 10], [168, 246, 22], [192, 266, 20], [198, 300, 10]], [[258, 318, 10], [214, 324, 22], [206, 356, 22], [226, 392, 22], [250, 428, 10]], [[148, 360, 8], [186, 388, 22], [184, 426, 20], [154, 442, 12]], [[282, 424, 10], [318, 426, 20], [342, 398, 20], [326, 366, 10]],
  [[424, 414, 18], [440, 430, 20], [462, 418, 16], [452, 400, 10]]];
const NOSE = [[503, 158, 70], [503, 230, 62], [503, 310, 54], [503, 372, 82], [503, 414, 94]], HEX = Array.from({ length: 13 }, (_, i) => 148 + i * 59);
function bronze(K) {
  if (K.MAT.jyDing) return 'jyDing';
  const N = K.low ? 512 : 1024, draw = (T) => {
    const c = K.mkCanvas(N, N), g = c.getContext('2d'), rn = K.mulberry(3105), k = N / 1024; g.scale(k, k); g.fillStyle = T.base; g.fillRect(0, 0, 1024, 1024); g.lineCap = g.lineJoin = 'round';
    if (T.wear) for (let i = 0; i < 520; i++) { const x = rn() * 1024, y = rn() * 1024, r = 8 + rn() * 60, f = g.createRadialGradient(x, y, 0, x, y, r); f.addColorStop(0, rn() < 0.5 ? 'rgba(96,142,132,.12)' : 'rgba(16,26,28,.14)'); f.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = f; g.fillRect(x - r, y - r, r * 2, r * 2); }
    const line = (p, w, col, dx = 0, dy = 0) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x + dx, y + dy) : g.moveTo(x + dx, y + dy))); g.stroke(); };
    // raised line: shade below it, body, light along its upper edge
    const ridge = (p, w) => { line(p, w + 5, T.dark, 2, 3); line(p, w, T.mid); line(p, w * 0.35, T.light, -w * 0.12, -w * 0.22); };
    const brush = (pts) => { for (const pass of [0, 1, 2]) for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < 8; j++) { const a = pts[i], b = pts[i + 1], q = (t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)], w = lerp(a[2], b[2], j / 8); line([q(j / 8), q((j + 1) / 8)], pass === 0 ? w + 6 : pass === 1 ? w : w * 0.35, pass === 0 ? T.dark : pass === 1 ? T.mid : T.light, pass === 0 ? 2 : pass === 2 ? -1 : 0, pass === 0 ? 4 : pass === 2 ? -w * 0.2 : 0); } };
    const frameOf = (x, y, w, h) => ridge([[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]], 5), sink = (x, y, w, h) => { g.fillStyle = T.sunk; g.fillRect(x, y, w, h); };
    const flip = (p) => p.map(([x, y, w]) => [1006 - x, y, w]);
    sink(126, 130, 754, 332); if (!K.low) for (let y = 138; y < 460; y += 7) line([[128, y], [878, y]], 1.4, T.fine); // fine ground lines behind the mask
    for (const x of [6, 888]) for (const y of [14, 456]) { sink(x, y, 106, 92); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) ridge([[x + 10 + i * 32, y + 20 + j * 28], [x + 21 + i * 32, y + 11 + j * 28], [x + 32 + i * 32, y + 20 + j * 28]], 4); frameOf(x, y, 106, 92); }
    sink(120, 14, 766, 100); for (const s of [0, 1]) for (let i = 0; i < 4; i++) { const x = 140 + i * 72, p = [[x + 60, 36], [x, 36], [x, 92], [x + 44, 92], [x + 44, 58], [x + 20, 58], [x + 20, 74]]; ridge(s ? flip(p) : p, 5); } frameOf(120, 14, 766, 100);
    g.fillStyle = T.light; g.fillRect(444, 12, 114, 104); g.fillStyle = T.mid; g.fillRect(450, 18, 102, 92); for (let i = 0; i < 5; i++) line([[460, 30 + i * 17], [542 - (i % 2) * 14, 30 + i * 17]], 3, T.dark); frameOf(446, 14, 110, 100);
    for (const s of [0, 1]) for (const p of [[[96, 134], [40, 136], [18, 162], [36, 186], [82, 178], [96, 206]], [[24, 214], [22, 262], [70, 262], [70, 236], [96, 236]], [[92, 292], [30, 300], [24, 360], [66, 370], [92, 350]], [[24, 392], [30, 434], [96, 436], [98, 398], [70, 392]]]) ridge(s ? flip(p) : p, 13);
    brush(NOSE); for (const p of MASK) { brush(p); brush(flip(p)); } for (const x of [391, 615]) { g.fillStyle = T.dark; g.beginPath(); g.ellipse(x, 318, 44, 32, 0, 0, TAU); g.fill(); g.fillStyle = T.light; g.beginPath(); g.ellipse(x, 316, 32, 22, 0, 0, TAU); g.fill(); }
    frameOf(126, 130, 754, 332);
    for (const x of HEX) { const h = Array.from({ length: 7 }, (_, i) => [x + Math.cos(i * TAU / 6) * 24, 510 + Math.sin(i * TAU / 6) * 24]); g.fillStyle = T.mid; g.beginPath(); h.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); g.fill(); ridge(h, 4); }
    // flange, on its side: crosses and bars in turn
    for (let x = 10, i = 0; x < 1000; x += 62, i++) { if (i % 2) for (const o of [8, 22, 36]) ridge([[x + o, 598], [x + o, 646]], 5); else { ridge([[x + 6, 598], [x + 44, 646]], 5); ridge([[x + 44, 598], [x + 6, 646]], 5); } }
    line([[0, 586], [1024, 586]], 6, T.light); line([[0, 660], [1024, 660]], 6, T.light);
    return c;
  };
  const tone = { base: '#587876', sunk: '#4a6766', fine: 'rgba(140,178,170,.3)', dark: '#2a3b3b', mid: '#66878a', light: '#93b3ad', wear: true }, high = { base: '#606060', sunk: '#404040', fine: '#545454', dark: '#383838', mid: '#a8a8a8', light: '#f0f0f0' };
  K.MAT.jyDing = new K.THREE.MeshStandardMaterial({ map: K.canvasTex(draw(tone)), roughness: 0.5, metalness: 0.12, emissive: '#ffd9a4', emissiveIntensity: 0, ...(K.low ? {} : { bumpMap: K.canvasTex(draw(high), false), bumpScale: 1.6 }) });
  K.MAT.jyDing.emissiveMap = K.MAT.jyDing.map; K.nightMats.push({ m: K.MAT.jyDing, k: 0.55 }); // floodlit from the plinth
  return 'jyDing';
}
const ding = { legs: 1.33, body: 2.235, top: 3.43, rim: 3.52, lid: 3.65, ear: 3.98 };
function buildDing(K) {
  const F = DING, key = bronze(K), B = K.buf(key), uv = (x, y) => [x / 1024, 1 - y / 1024], PLAIN = [uv(60, 760), uv(420, 760), uv(420, 980), uv(60, 980)];
  // a block between two levels, [half width, half depth, middle] at each, with a texture field for all sides
  const block = (y0, [w0, d0], y1, [w1, d1], field = PLAIN, [s, d] = [0, 0], lid = true) => {
    const q = [[-1, 1], [1, 1], [1, -1], [-1, -1]], lo = q.map(([a, b]) => F.p(s + a * w0, y0, d + b * d0)), hi = q.map(([a, b]) => F.p(s + a * w1, y1, d + b * d1));
    [[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0]].forEach(([a, , b], i) => { const j = (i + 1) % 4; quad(B, [hi[i], hi[j], lo[j], lo[i]], F.v(a, 0, b), field); });
    if (lid) { quad(B, hi, [0, 1, 0], PLAIN); quad(B, lo, [0, -1, 0], PLAIN); }
  };
  const FACE = [uv(2, 2), uv(1004, 2), uv(1004, 558), uv(2, 558)];
  block(ding.body, [1.02, 0.74], ding.top, [1.06, 0.78], FACE); block(ding.top, [1.0, 0.72], ding.rim, [1.0, 0.72]); block(ding.rim, [1.25, 0.95], ding.lid, [1.25, 0.95], PLAIN, [0, 0], false);
  { // rim: a flat frame round the opening, dark inside
    const a = [[-1.25, 0.95], [1.25, 0.95], [1.25, -0.95], [-1.25, -0.95]], b = [[-0.98, 0.68], [0.98, 0.68], [0.98, -0.68], [-0.98, -0.68]], P = (q, y) => F.p(q[0], y, q[1]);
    a.forEach((q, i) => { const j = (i + 1) % 4; quad(B, [P(q, ding.lid), P(a[j], ding.lid), P(b[j], ding.lid), P(b[i], ding.lid)], [0, 1, 0], PLAIN); quad(B, [P(q, ding.rim), P(a[j], ding.rim), P(b[j], ding.rim), P(b[i], ding.rim)], [0, -1, 0], PLAIN); const n = F.v(-Math.sign(b[i][0] + b[j][0]) * (Math.abs(b[i][0] - b[j][0]) < 0.1 ? 1 : 0), 0, -Math.sign(b[i][1] + b[j][1]) * (Math.abs(b[i][1] - b[j][1]) < 0.1 ? 1 : 0)); quad(B, [P(b[i], ding.lid), P(b[j], ding.lid), P(b[j], 2.6), P(b[i], 2.6)], n, PLAIN); });
    quad(B, b.map((q) => P(q, 2.6)), [0, 1, 0], [uv(130, 740), uv(140, 740), uv(140, 750), uv(130, 750)]);
  }
  // flanges at the four corners, both ways
  const strip = [uv(1000, 586), uv(1000, 660), uv(12, 660), uv(12, 586)];
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    const fin = (pts, n) => { const [p, q] = [-1, 1].map((e) => pts.map(([s, y, d]) => F.p(s + n[0] * 0.032 * e, y, d + n[1] * 0.032 * e))); quad(B, p, F.v(-n[0], 0, -n[1]), strip); quad(B, q, F.v(n[0], 0, n[1]), strip); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, c = pts[i], e = pts[j], mid = [(c[0] + e[0]) / 2 - (pts[0][0] + pts[2][0]) / 2, (c[1] + e[1]) / 2 - (pts[0][1] + pts[2][1]) / 2, (c[2] + e[2]) / 2 - (pts[0][2] + pts[2][2]) / 2], l = Math.hypot(...mid); quad(B, [p[i], p[j], q[j], q[i]], F.v(...mid.map((v) => v / l)), PLAIN); } };
    fin([[a * 1.05, ding.top + 0.05, b * 0.755], [a * 1.24, ding.top + 0.05, b * 0.755], [a * 1.17, ding.body + 0.1, b * 0.73], [a * 1.01, ding.body + 0.02, b * 0.73]], [0, 1]);
    fin([[a * 1.035, ding.top + 0.05, b * 0.77], [a * 1.035, ding.top + 0.05, b * 0.93], [a * 1.0, ding.body + 0.1, b * 0.87], [a * 1.0, ding.body + 0.02, b * 0.73]], [1, 0]);
    // leg: a thick upper part with a small mask, two rings, a slimmer round foot
    const n = K.low ? 8 : 18, c = [a * 0.83, b * 0.56], sq = (t, e) => (Math.abs(Math.cos(t)) ** e + Math.abs(Math.sin(t)) ** e) ** (-1 / e);
    const rows = [[0, 0.175], [0.03, 0.17], [0.42, 0.158], [0.43, 0.178], [0.46, 0.178], [0.47, 0.16], [0.5, 0.16], [0.51, 0.18], [0.54, 0.18], [0.55, 0.17], [0.62, 0.2], [0.905, 0.222]].map(([h, r], i) => Array.from({ length: n }, (_, j) => { const t = j / n * TAU, k = r * sq(t, i < 9 ? 2.2 : 4); return F.p(c[0] + Math.cos(t) * k, ding.legs + h, c[1] + Math.sin(t) * k); }));
    { const Q = K.buf(key), from = Q.u.length; skin(K, key, rows, 2); for (let i = from; i < Q.u.length; i += 2) { const u = Q.u[i], v = Q.u[i + 1]; [Q.u[i], Q.u[i + 1]] = uv(60 + (Math.abs(u) % 1) * 340, 740 + (Math.abs(v) % 1) * 240); } }
    if (!K.low) for (const o of [-0.085, 0.085]) turned(K, key, F.p(c[0] + o, ding.legs + 0.7, b * (0.56 + 0.205)), [1, 0], [[-0.035, 0, 0], [-0.02, 0.035, 0.035], [0.02, 0.035, 0.035], [0.035, 0, 0]], 8, undefined, 40);
  }
  for (const a of [-1, 1]) { // ears: upright frames on the short sides, leaning out a little
    const E = (d, y0, y1, w) => { const x = (y) => a * (1.12 + (y - ding.lid) * 0.12), q = [[-1, 1], [1, 1], [1, -1], [-1, -1]], lo = q.map(([i, j]) => F.p(x(y0) + i * 0.075, y0, d + j * w)), hi = q.map(([i, j]) => F.p(x(y1) + i * 0.075, y1, d + j * w)); [[0, 1], [1, 0], [0, -1], [-1, 0]].forEach(([i, j], m) => quad(B, [hi[m], hi[(m + 1) % 4], lo[(m + 1) % 4], lo[m]], F.v(i, 0, j), [uv(20, 600), uv(120, 600), uv(120, 650), uv(20, 650)])); quad(B, hi, [0, 1, 0], PLAIN); quad(B, lo, [0, -1, 0], PLAIN); };
    E(0.24, ding.lid, ding.ear, 0.07); E(-0.24, ding.lid, ding.ear, 0.07); E(0, ding.ear - 0.12, ding.ear, 0.17);
  }
  if (!K.low) for (const f of [1, -1]) { // the mask in relief, front and back
    const w = 2.08 / 1002, h = (ding.top - ding.body) / 556, map = (x, y, z) => F.p(f * x, y, f * (0.74 + (y - ding.body) / 1.195 * 0.04 + z)), dir = (x, y, z) => F.v(f * x, y, f * z), put = (p, t) => { const from = B.u.length; stroke(K, key, key, p.map(([x, y, q]) => [(x - 503) * w, ding.top - y * h, q * w * 1.3]), t, map, dir, { step: 4, soft: 0.016, back: false }); for (let i = from; i < B.u.length; i += 2) [B.u[i], B.u[i + 1]] = uv(60 + ((B.u[i] * 80) % 300 + 300) % 300, 740 + ((B.u[i + 1] * 80) % 200 + 200) % 200); };
    put(NOSE, 0.07); MASK.forEach((p, i) => { const t = i === 0 ? 0.11 : i < 4 ? 0.075 : 0.05; put(p, t); put(p.map(([x, y, q]) => [1006 - x, y, q]), t); });
    for (const x of [391, 615]) { const n = 14, rows = [[1, 0], [0.92, 0.025], [0.6, 0.048], [0, 0.055]].map(([r, z]) => Array.from({ length: n }, (_, j) => { const t = j / n * TAU; return map((x - 503) * w + Math.cos(t) * 0.066 * r, ding.top - 317 * h + Math.sin(t) * 0.047 * r, z); })); const from = B.u.length; skin(K, key, rows, 2); for (let i = from; i < B.u.length; i += 2) [B.u[i], B.u[i + 1]] = uv(60 + (i % 40), 760); }
  }
}
function buildPool(K) {
  const F = DING, black = K.mat('jyBlack', '#212325', { roughness: 0.2 }), fall = waterfall(K), ring = (side, y) => hexagon(side).map(([x, z]) => [x, y, z]), out = (k) => { const a = k * Math.PI / 3; return F.v(Math.sin(a), 0, Math.cos(a)); };
  const walls = (key, a, b, ya, yb, o = {}) => { const A = ring(a, ya), Z = ring(b, yb); for (let k = o.from || 0; k < 6; k++) { const j = (k + 1) % 6, w = Math.hypot(A[j][0] - A[k][0], A[j][2] - A[k][2]) / (o.tile || 2), h = o.v ?? Math.hypot(yb - ya, a - b) / (o.tile || 2); quad(K.buf(key), [A[k], A[j], Z[j], Z[k]], ya === yb ? [0, 1, 0] : out(k), [[0, 0], [w, 0], [w, h], [0, h]]); } };
  POOL.forEach((side, i) => { K.addPrism(black, hexagon(side), i * 0.2, i * 0.2 + 0.2, black); walls(fall, side + 0.02, side + 0.02, i * 0.2, i * 0.2 + 0.205, { from: 1, tile: 1, v: 0.35 }); });
  K.addCap(pondWater(K), hexagon(9.6), 0.612); const gold = goldLight(K); walls(gold, 9.68, 9.62, 0.616, 0.616, { from: 1 });
  // plinth: a hexagon that narrows downwards, water falling off its edge all round
  walls(black, 1.75, 2.95, 0.55, 1.21); walls(black, 2.95, 2.95, 1.21, 1.24); K.addCap(black, hexagon(2.95), 1.24); K.addPrism(black, hexagon(2), 1.24, ding.legs, black); walls(fall, 2.98, 2.97, 0.61, 1.235, { tile: 0.9, v: 0.7 }); walls(fall, 3.02, 2.985, 0.61, 1.235, { tile: 1.3, v: 0.55 });
  const rn = K.mulberry(1108), white = foam(K);
  for (let i = 0; i < 17; i++) { const a = i / 17 * TAU + rn() * 0.2, r = 4.3 + (i % 2) * 2.2 + rn() * 0.9, k = 0.8 + rn() * 0.5, [x, z] = F.at(Math.sin(a) * r, Math.cos(a) * r); turned(K, white, [x, 0.6, z], [1, 0], [[0, 0.24, 0.24], [0.03, 0.15, 0.15], [0.1 * k, 0.1, 0.1], [0.19 * k, 0.075, 0.075], [0.25 * k, 0.045, 0.045], [0.27 * k, 0, 0]], K.low ? 5 : 9, (t, q) => 1 + 0.16 * Math.sin(t * 3 + q * 2 + i) + 0.12 * Math.sin(t * 5 - q * 3)); }
  for (const [s, d] of [[-0.8, 1.35], [0.8, 1.35], [-1.45, 0], [1.45, 0], [-0.8, -1.35], [0.8, -1.35]]) { const [x, z] = F.at(s, d); K.addCyl('trim:white', x, ding.legs, z, 0.03, 0.07, 6); K.addBox('trim:white', x, ding.legs + 0.07, z, 0.11, 0.1, 0.08, F.ang); }
  for (let k = 0; k < 6; k++) { const a = hexagon(9.7)[k], b = hexagon(9.7)[(k + 1) % 6]; K.recWall(...a, ...b, 0, 1.6); }
  const c = F.at(0, 0); K.light(c, c, { r: 9, k: 0.8 });
}
function buildEdges(K) {
  const F = DING; // flower beds and low walls either side of the way in, landscape stones beyond the ring road
  for (const o of [-1, 1]) {
    const [a, b, c, d] = BED.map(([s, q]) => F.at(o * s, q)), mid = (p, q, t) => [lerp(p[0], q[0], t), lerp(p[1], q[1], t)];
    K.addPrism(hedge(K, 'pansy', '#d98a2c'), [a, mid(a, b, 0.42), mid(d, c, 0.42), d], 0, 0.2); K.addPrism(hedge(K, 'gold', '#c9b23a'), [mid(a, b, 0.46), b, c, mid(d, c, 0.46)], 0, 0.52);
    const [x, z] = F.at(o * 7.4, 12.85); K.addBox('granite', x, 0, z, 3.4, 0.4, 0.45, F.ang);
  }
  const rock = K.mat('jyRock', '#a07460', { roughness: 0.95 }), n = K.low ? 14 : 40, rows = K.low ? 5 : 12;
  for (const [s, d, L, W, H, seed] of [[-13, -25.4, 1.75, 0.75, 2, 0.4], [-16.9, -26.6, 1, 0.55, 1.8, 2.2]]) { // the taller stones carry writing in red, which the pictures do not resolve
    const lump = (t, f) => 0.07 * Math.sin(2 * t + seed + f) + 0.05 * Math.sin(3 * t - f * 3 + seed) + 0.03 * Math.sin(5 * t + f * 6) + (K.low ? 0 : 0.02 * Math.sin(13 * t + 3 * Math.sin(f * 7)) + 0.02 * Math.sin(f * 23 + 3 * t));
    const side = Array.from({ length: rows + 1 }, (_, i) => { const f = i / rows, k = i === rows ? 0 : Math.max(0, 1 - f ** 5) ** 0.45; return Array.from({ length: n }, (_, j) => { const t = j / n * TAU, c = Math.cos(t), v = Math.sin(t), q = (Math.abs(c) ** 2.8 + Math.abs(v) ** 2.8) ** (-1 / 2.8) * k * (1 + lump(t, f)); return F.p(s + c * q * L + 0.2 * f * f, -0.1 + f * (H + 0.1) * (1 + (i === rows ? 0 : 0.03 * Math.sin(t * 2 + seed))), d + v * q * W); }); });
    skin(K, rock, side, 1.6); const [p, q] = [F.at(s - L * 0.9, d), F.at(s + L * 0.9, d)]; K.recWall(...p, ...q, 0, H);
  }
  for (const [s, d, r] of [[-9.2, -25.2, 0.75], [-19.6, -25, 0.7], [-21, -24.2, 0.45]]) boulder(K, ...F.at(s, d), r);
  for (const [s, d, r] of [[-18.2, -24.3, 0.65], [-10.8, -24.4, 0.5], [-22.6, -23.6, 0.5]]) { const [x, z] = F.at(s, d); turned(K, hedge(K, 'green'), [x, 0, z], [1, 0], [[-0.05, r * 0.86, r * 0.86], [r * 0.5, r, r], [r * 0.95, r * 0.8, r * 0.8], [r * 1.25, r * 0.4, r * 0.4], [r * 1.32, 0, 0]], K.low ? 8 : 14); }
}

export function buildJingye(K) {
  buildSign(K); buildPool(K); buildDing(K); buildEdges(K);
  const p = lawnRing(K.low ? 24 : 48, 0.08); p.forEach((a, i) => { const b = p[(i + 1) % p.length]; K.addBox('jyStone', (a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2, Math.hypot(b[0] - a[0], b[1] - a[1]) + 0.03, 0.16, 0.06, Math.atan2(b[1] - a[1], b[0] - a[0])); });
}
export const clearJingye = [lawnRing(24, 1.5), Array.from({ length: 24 }, (_, i) => { const [x, z] = DING.at(-14, -25.5); return [x + Math.cos(i / 24 * TAU) * 5, z + Math.sin(i / 24 * TAU) * 3.5]; })];
const NEWS = { label: '药大新闻网：精业济群大道启用', url: 'https://news.cpu.edu.cn/c7/3f/c243a247615/page.htm' };
export const JINGYE_PLACES = [
  { name: '精业济群大道', cat: 'scenic', x: SIGN_AT[0], z: SIGN_AT[1], h: 3, major: true, sub: '以诚路 · 2026 年 11 月启用', desc: '由校友捐建，对原来的以诚路整修而成，主题是“奋斗者的足迹”，沿校园南北轴线经过镜湖、图书馆和教学区。南端草坪上立着“我是中国药大人”七个立体字，字后有一圈斜环，夜里亮灯，环下落水幕。', src: '造型：学校新闻网 2026-11-08 照片；位置按照片推算，误差几米', links: [NEWS], viewFrom: SIGN.at(-3.5, 13), viewTarget: SIGN.at(0, 0) },
  { name: '精业济群广场', cat: 'scenic', x: RONDO[0], z: RONDO[1], h: 5, major: true, sub: '大道北端 · 方鼎与六边形水池', desc: '大道北端的环岛广场。青铜方鼎立在倒锥形石座上，四面落水；水池是六边形，和校徽的外形一致，池里有一圈涌泉。', src: '造型：学校新闻网 2026-11-08 照片；鼎的背面和侧面照正面推定', links: [NEWS], viewFrom: DING.at(-4, 22), viewTarget: DING.at(0, 0) },
];
