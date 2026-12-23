// Lab groups north and east of the library and the research area west of 学院实验楼, from satellite imagery (December 2026).
// Outlines and roofs are read off the picture; heights of the low sheds, canopies and wings are estimates.

import { greyBrick, labRow, libPane } from './facades-centre.js';
import { raiseBlockB, finishResearch, researchGround, buildLabRoofs } from './research.js';
import { strokes } from './markings.js';

const YARD = '#b1ada2', ASPHALT = '#5a5d60', PAVER = '#a0938d'; // grey-pink setts (r14)
// Yard of the two-wheelers: west side, east side, north to south. Five rows of bays, a line behind each.
const TW_W = [[-137, -451], [-158, -406]], TW_E = [[-118.5, -440], [-131.5, -398]], mid = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], across = (f, t) => mid(mid(TW_W[0], TW_E[0], f), mid(TW_W[1], TW_E[1], f), t);
const box = (x0, x1, z0, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const RD = 553656877, TRAINING = 553656876, ECONOMICS = 553656887, STORE = 553656882;
const SLOPE = Math.atan2(0.956, -0.294); // 博文路 past the lab blocks

const OUTLINES = {
  553656884: { p: [[-388.5, -222], [-300, -222], [-306.3, -198.5], [-388.5, -198.5]], roof: 'roof:dark', raise: (K, b) => raiseLab(K, b, 'chem') }, // 化学楼
  553656885: { p: [[-413.3, -181], [-317.7, -155], [-322, -136], [-417.5, -163]], roof: 'roof:dark', raise: (K, b) => raiseLab(K, b, 'B') }, // 分析楼
  553656886: { p: [[-429, -124], [-321, -124], [-321, -103], [-433, -103]], raise: (K, b) => raiseLab(K, b, 'A') }, // 理学楼
  553656878: { p: [[44.5, -205.5], [118, -191], [131.5, -189], [128, -169.5], [41.5, -184.5]], roof: 'roof:light' }, // 药学科学楼
  553656879: { p: [[35.4, -164], [93, -141], [104, -136], [96.6, -118], [27.9, -147]], roof: 'roof:light' }, // 中药科学楼
  553656880: { p: [[16.2, -125], [63, -94.5], [71.3, -90], [62.6, -74.5], [5.5, -111]], roof: 'roof:light' }, // 生命科学楼
  [TRAINING]: { p: [[78.6, -333], [217, -333], [217, -314], [205, -314], [204, -316.5], [177, -316.5], [177, -311.5], [78.6, -311.5]], roof: 'roof:dark' }, // 实训楼
  [STORE]: { roof: 'roof:dark' }, 553656883: { roof: 'roof:dark' }, // 库房, 安评中心
  553656881: { p: box(-351, -319, -341.5, -328) }, // 同位素楼
};

// 综合研发楼: a long west bar, a lower dark block at its east end and two wings round a small court.
const RD_PARTS = [[box(36, 141, -256.5, -237), 6], [box(141, 147, -256.5, -211), 5], [box(147, 187, -251, -236), 5], [box(147, 187, -219, -211), 4], [box(175, 187, -236, -219), 4]];
function raiseResearch(K, b) {
  RD_PARTS.forEach(([p], i) => { if (i) K.roofKit.style(p, i === 2 ? { skin: 'roof:membrane', type: 'none' } : { type: 'light', stairs: 0 }); });
  RD_PARTS.forEach(([p, fl], i) => K.block(b, { p, h: fl * 4, name: '', cls: { fl, roof: i === 2 ? 'roof:dark' : 'roof:light', st: 'lab' } }));
  K.addCap('garden', K.insetPoly(box(147, 175, -236, -219), 0.6), 0.03);
  b.h = 24;
}
// 化学楼, 分析楼, 理学楼 (r16, s15): brick gables with one slot running through the parapet, a letter beside it towards the library.
function raiseLab(K, b, kind) {
  K.block(b, { cls: { st: labRow(K).slice(2), trim: 'trim:dark' } }); const h = b.h, brick = greyBrick(K), pane = libPane(K), n = b.p.length;
  for (let i = 0; i < n; i++) {
    const e = K.edgeOutward(b.p, i); if (e.len > 30) continue;
    const a = Math.atan2(e.dz, e.dx), at = (u, v) => [e.mx + e.dx * u + e.nx * v, e.mz + e.dz * u + e.nz * v], box = (key, u, w, y, hh, d, cap) => { const [x, z] = at(u, d / 2); K.addBox(key, x, y, z, w, d, hh, a, cap); };
    for (const s of [-1, 1]) box(brick, s * (e.len / 4 + 0.55), e.len / 2 - 1.1, 0.4, h + 0.9, 0.1);
    box(pane, 0, 2.2, 0.6, h - 0.2, 0.05); box('dark', 0, 2.2, h - 0.1, 1.3, 0.07); for (let f = 1; f < 6; f += 2) box('trim:grey', 0, 2.2, f * 4 + 0.6, 1.1, 0.08);
    if (e.nx > 0.5 && kind !== 'chem') { const [x, z] = at(-e.dz * 0 + (e.dz > 0 ? -1 : 1) * e.len * 0.28, 0.13); K.addSign(kind, x, h * 0.62, z, e.nx, e.nz, 2.2, { color: '#eceae4', family: '"Noto Sans SC", sans-serif', weight: 800, metal: 0.05 }); }
  }
  const mast = (x, z) => { for (const [dx, dz] of [[-0.5, -0.3], [0.5, -0.3], [0, 0.55]]) K.addBeam('metal', [x + dx, h, z + dz], [x + dx * 0.3, h + 9, z + dz * 0.3], 0.1); for (let y = 1.5; y < 9; y += K.low ? 3 : 1.5) K.addBox('metal', x, h + y, z, 1.05 - y * 0.07, 0.07, 0.07, 0); K.addCyl('metal', x, h + 9, z, 0.05, 2.5, 6); for (const s of [-1, 1]) K.addBox('white', x + s * 0.55, h + 6.6, z, 0.25, 0.14, 1.6, 0, 'white'); };
  if (kind === 'chem') { for (let x = -383; x < -306; x += 7.2) { K.addBox('trim:white', x, 3.4, -198.15, 0.5, 0.6, h - 1.1, 0, 'trim:white'); K.addBox('trim:white', x, h + 2.3, -199.4, 0.5, 3.1, 0.5, 0, 'trim:white'); K.addCap('trim:white', K.rectPoly(x, -199.4, 0.5, 3.1, 0), h + 2.3, true); } mast(-352, -210); }
  if (kind === 'B') mast(-372, -160);
}
// 经管文楼 (s15, r16): two brick storeys, a third set back behind white columns under one long roof slab, a tall white wall at the
// east end, a low white hall and five white portals with a rising beam over the path by the lake.
const EC_SLAB = [[-442, -79], [-351, -79], [-351, -69], [-442, -69]], EC_FRONT = box(-441, -353, -69, -60.5);
const EC_HALL = [[-424, -60.5], [-421, -54], [-414, -49.5], [-402, -48], [-385, -51], [-368, -56.5], [-361, -60.5]];
const PORTALS = [[-389.9, -43.1], [-380, -45], [-368, -47], [-360, -44.6], [-352, -47.5]];
function raiseEconomics(K, b) {
  const row = labRow(K), brick = greyBrick(K), pane = libPane(K), y2 = 8.4, h = 12.6, main = [[-442, -79], [-351, -79], [-351, -69], [-353, -69], [-353, -60.5], [-441, -60.5], [-441, -69], [-442, -69]], upper = box(-442, -351, -79, -65);
  K.addFaces(main, { long: row, gable: brick }, 0, y2); K.addWalls('plinth', K.insetPoly(main, -0.04), 0, 0.6); K.addCap('deck', box(-441, -353, -65, -60.5), y2); K.addBox(brick, -397, y2, -60.65, 88, 0.3, 1, 0, 'trim:white');
  K.addFaces(upper, { long: row, gable: brick }, y2, h); const roof = box(-443, -349.8, -79.8, -59.7); K.addPrism('trim:white', roof, h, h + 0.7, 'roof:membrane'); K.addCap('trim:white', roof, h, true); K.addParapet('trim:white', roof, h + 0.7, 0.3, 0.3); K.roofClutter(upper, h + 0.7, 5);
  for (let x = -438; x < -372; x += 5.5) K.addCyl('white', x, y2, -61.4, 0.27, h - y2, K.low ? 8 : 14);
  K.addBox(pane, -367.5, y2, -61.2, 9, 0.6, h - y2, 0); K.addBox(brick, -358.5, 0, -60.6, 9.5, 3, 11.2, 0, 'roof:dark'); K.addBox(pane, -358.5, 5.4, -59.08, 5, 0.08, 2, 0);
  // white wall with a slot high up, tied to the roof slab
  K.addBox('white', -347.3, 0, -57.4, 5.6, 0.8, h + 0.7, 0, 'white'); K.addBox('white', -344.9, 0, -60.4, 0.8, 5.4, h + 0.7, 0, 'white'); K.addBox('white', -352, h - 0.1, -57.4, 4, 0.8, 0.8, 0, 'white'); K.addCap('white', K.rectPoly(-352, -57.4, 4, 0.8, 0), h - 0.1, true);
  for (const [x, z, L, W] of [[-347.6, -56.98, 1, 0.06], [-344.48, -60.2, 0.06, 1]]) { K.addBox('dark', x, 8.6, z, L, W, 2.8, 0); K.addBox('dark', x, 1.4, z, L * 0.6, W < 0.1 ? W : 0.6, 5, 0); }
  // low hall: white, a strip of glass under its edge
  K.addWalls('white', EC_HALL, 0, 5); K.addWalls('plinth', K.insetPoly(EC_HALL, -0.04), 0, 0.4); K.addCap('roof:pale' in K.MAT ? 'roof:pale' : 'roof:light', EC_HALL, 4.7); K.addWalls('white', K.insetPoly(EC_HALL, 0.3), 4.7, 5, undefined, true); K.addCap('white', EC_HALL, 5, false, [K.insetPoly(EC_HALL, 0.3)]);
  { const cum = K.cumLen(EC_HALL), L = cum.at(-1); for (let d = 4; d < L - 4; d += 6) { const q = K.sampleAt(EC_HALL, cum, d); K.addBox(pane, q.x, 2.1, q.z, 4.6, 0.12, 1.5, Math.atan2(q.dz, q.dx)); } }
  // portals
  const cum = K.cumLen(PORTALS), L = cum.at(-1); let last = null;
  for (let k = 0; k < 5; k++) {
    const q = K.sampleAt(PORTALS, cum, L * k / 4), a = Math.atan2(q.dz, q.dx), t = 4.6 + k * 0.75, at = (v) => [q.x - q.dz * v, q.z + q.dx * v];
    for (const v of [-2.4, 2.4]) K.addBox('white', ...[at(v)[0], 0, at(v)[1]], 0.5, 0.5, t, a); K.addBox('white', q.x, t, q.z, 0.5, 5.3, 0.55, a, 'white'); K.addCap('white', K.rectPoly(q.x, q.z, 0.5, 5.3, a), t, true);
    const [x, z] = at(-2.4), p = [x, t - 1.1, z]; if (last) K.addBeam('white', last, p, 0.45); last = p;
  }
  b.h = h + 2.5;
}
// The curved wall rises from 5 m at the south end to 7 m; it stands on the lake side of the covered way.
const SCREEN = [[-324, -95.5], [-318.6, -100.5], [-312.6, -110.6], [-308, -121], [-305.4, -131], [-304.3, -150], [-304.4, -160], [-306, -170]];
const LAB_SIDE = [-330, -140]; // the wall turns its face away from the labs
const curveThrough = (p, step) => { // Catmull-Rom
  const out = []; for (let i = 0; i < p.length - 1; i++) { const [a, b, c, d] = [p[Math.max(0, i - 1)], p[i], p[i + 1], p[Math.min(p.length - 1, i + 2)]], n = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / step)); for (let k = 0; k < n; k++) { const t = k / n; out.push([0, 1].map((e) => 0.5 * (2 * b[e] + (c[e] - a[e]) * t + (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * t * t + (3 * b[e] - a[e] - 3 * c[e] + d[e]) * t ** 3))); } }
  out.push(p.at(-1)); return out;
};
function buildScreen(K) {
  const T = 0.35, B = K.buf(K.mat('screenWall', '#dcdcd7', { roughness: 0.9 })), pts = curveThrough(SCREEN, 1.4), cum = K.cumLen(pts), L = cum.at(-1), top = (d) => 4.9 + 2.1 * d / L, at = (d) => K.sampleAt(pts, cum, K.clamp(d, 0, L));
  const far = (q, s) => Math.hypot(q.x + q.dz * s - LAB_SIDE[0], q.z - q.dx * s - LAB_SIDE[1]), flip = far(at(L / 2), 1) > far(at(L / 2), -1) ? 1 : -1;
  // Point d metres along, t behind the face, with the direction of the curve and its outward normal.
  const P = (d, y, t) => { const a = at(d - 1.2), b = at(d + 1.2), q = at(d), l = Math.hypot(b.x - a.x, b.z - a.z), ex = (b.x - a.x) / l, ez = (b.z - a.z) / l, n = [ez * flip, 0, -ex * flip]; return { p: [q.x - n[0] * t, y, q.z - n[2] * t], n, e: [ex, 0, ez] }; };
  const quad = (Q, N) => { for (const t of [[0, 1, 2], [0, 2, 3]]) {
    const [a, b, c] = t.map((k) => Q[k].p), u = b.map((v, i) => v - a[i]), v = c.map((w, i) => w - a[i]), g = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], m = N[t[0]]; if (Math.hypot(...g) < 1e-6) continue;
    for (const k of g[0] * m[0] + g[1] * m[1] + g[2] * m[2] < 0 ? [t[0], t[2], t[1]] : t) { B.p.push(...Q[k].p); B.n.push(...N[k]); B.u.push(0, 0); } B.o.push(B.cur);
  } };
  const wall = (d0, d1, f0, f1) => { for (const [t, s] of [[0, 1], [T, -1]]) { const Q = [P(d0, f0(d0), t), P(d1, f0(d1), t), P(d1, f1(d1), t), P(d0, f1(d0), t)]; quad(Q, Q.map(({ n }) => n.map((v) => v * s))); } };
  const jamb = (d, y0, y1, s) => { const Q = [P(d, y0, 0), P(d, y0, T), P(d, y1, T), P(d, y1, 0)]; quad(Q, Q.map(({ e }) => e.map((v) => v * s))); };
  const sill = (d0, d1, f, up) => { const Q = [P(d0, f(d0), 0), P(d1, f(d1), 0), P(d1, f(d1), T), P(d0, f(d0), T)]; quad(Q, Q.map(() => [0, up, 0])); };
  const step = K.low ? 5.7 : 2.9, along = (a, b, fn) => { const k = Math.max(1, Math.ceil((b - a) / step)); for (let i = 0; i < k; i++) fn(a + (b - a) * i / k, a + (b - a) * (i + 1) / k); }, strip = (a, b, f0, f1) => along(a, b, (p, q) => wall(p, q, f0, f1));
  // Slots in groups of four and a long opening under the top, all of them open; both ends of the wall are solid (r16).
  const zero = () => 0, y0 = () => 0.45, y1 = () => 2.6, lo = (d) => top(d) * 0.72, hi = (d) => top(d) * 0.85, G = 5.6, W = 0.52, n = Math.floor((L - 14) / G), s0 = (L - n * G) / 2, s1 = s0 + n * G;
  strip(0, s0, zero, top); strip(s1, L, zero, top); jamb(s0, lo(s0), hi(s0), 1); jamb(s1, lo(s1), hi(s1), -1); along(0, L, (p, q) => sill(p, q, top, 1)); jamb(0, 0, top(0), -1); jamb(L, 0, top(L), 1);
  for (let k = 0; k < n; k++) {
    const a = s0 + k * G; let u0 = a; strip(a, a + G, zero, y0); strip(a, a + G, y1, lo); strip(a, a + G, hi, top); along(a, a + G, (p, q) => { sill(p, q, lo, 1); sill(p, q, hi, -1); });
    for (const o of [0.72, 1.96, 3.2, 4.44]) { const u = a + o; wall(u0, u, y0, y1); jamb(u, 0.45, 2.6, 1); jamb(u + W, 0.45, 2.6, -1); sill(u, u + W, y0, 1); sill(u, u + W, y1, -1); if (!K.low) for (const y of [1.1, 1.8]) wall(u, u + W, () => y, () => y + 0.07); u0 = u + W; }
    wall(u0, a + G, y0, y1); if (k) { wall(a - 0.16, a + 0.16, lo, hi); jamb(a - 0.16, lo(a), hi(a), -1); jamb(a + 0.16, lo(a), hi(a), 1); }
  }
  for (let i = 0; i < pts.length - 1; i++) K.recWall(...pts[i], ...pts[i + 1], 0, top(cum[i]));
}

// Rows of parked cars: centre, length, depth, angle, surface; `row` marks a single row.
const LOTS = [
  [[-439.7, -155.6], 58, 5.6, SLOPE, ASPHALT, 1], [[-454.8, -106.3], 24, 5.6, SLOPE, ASPHALT, 1], [[-467.4, -68], 36, 5.6, Math.atan2(0.939, -0.343), ASPHALT, 1],
  [[152, -160], 54, 16, Math.atan2(0.894, -0.447), '#a5a296'], [[166, -157], 50, 5.6, Math.atan2(0.846, -0.533), '#a5a296', 1],
  [[98.5, -274.2], 50, 5.6, 0, YARD, 1],
  [[-386.3, -332.5], 21, 5.6, Math.atan2(0.957, -0.29), ASPHALT, 1],
];
const yard = (p, fill = YARD, tex) => ({ p, fill, tex, hard: true });
const CORRIDOR = [[-318, -197], [-312.6, -185], [-309, -172], [-307, -160], [-306.9, -150], [-308, -130], [-310.6, -120], [-315, -110], [-321, -100], [-323.6, -94]];
// Yards at the ends of the lab blocks (December 2026 picture): 分析楼 to 理学楼, 生命科学楼 and 中药科学楼 to the lane, both ends of
// 药学科学楼, the link south of 实训楼.
const END_YARDS = [
  [[-430, -153], [-420, -152], [-412, -147.5], [-393, -144.5], [-387, -151], [-384, -150], [-386, -124], [-430, -124]],
  [[65, -94], [77, -97], [101, -84], [96, -70], [91, -70.5], [77, -80.5], [66, -84]], [[104, -138], [106, -146], [131, -137], [122, -121.5], [104, -127], [99, -127]],
  [[37, -237], [71, -237], [70, -200.5], [44.5, -205.5], [37, -204]], [[112, -204], [135, -206], [135, -201], [168, -201], [168, -196], [153, -194], [143, -185], [139, -180], [130.5, -180], [131.5, -189], [118, -191], [112, -193]],
  [[183, -298], [190, -298], [189, -279], [181, -279]],
];
// Flat canopies north of 化学楼 (its shaded part up to the wall is an estimate) and between the east ends of 分析楼 and 理学楼.
const CANOPY_N = [[-362.5, -239], [-349, -229], [-349, -222.2], [-361, -222.2]], CANOPY_E = [[-326, -135.5], [-321.5, -135.6], [-317, -147.5], [-315.5, -147.5], [-317, -128], [-319.3, -121], [-320.8, -121], [-320.8, -124.5]];
const FAN = [[-338, -179], [-326, -186], [-319, -174.5], [-335, -171]];
const DENSE = [[-190, -335], [-180, -343], [-162, -337], [-162, -318], [-180, -312], [-190, -318]], NURSERY = [[-186, -312], [-158, -308], [-156, -285], [-165, -278], [-186, -285]];
const SHRUBS = [[-379, -341], [-366, -337], [-366, -312], [-384, -311], [-390, -318]];

export const labs = {
  clear: [box(48, 142, -234, -221)],
  data(T, lane) {
    for (const [id, patch] of Object.entries(OUTLINES)) T.building(+id, patch);
    T.building(RD, { p: [[36, -256.5], [147, -256.5], [147, -251], [187, -251], [187, -211], [141, -211], [141, -237], [36, -237]], parts: RD_PARTS.map(([p]) => p), raise: raiseResearch });
    T.building(ECONOMICS, { p: [[-442, -79], [-351, -79], [-351, -69], [-353, -69], [-353, -60.5], [-361, -60.5], ...EC_HALL.slice(1, -1).reverse(), [-424, -60.5], [-441, -60.5], [-441, -69], [-442, -69]], parts: [EC_SLAB, EC_FRONT, EC_HALL], raise: raiseEconomics });
    T.building('新建科研楼 B', { raise: raiseBlockB }); for (const n of ['新建科研楼 A', '新建科研楼 C']) T.building(n, { finish: finishResearch });
    { const path = T.D.pa.find((q) => q.ix === 1).p, at = (x, z) => path.findIndex((q) => Math.hypot(q[0] - x, q[1] - z) < 1.5), i = at(-348, -68), k = at(-360, -44); T.path(1, { p: [...path.slice(0, i), [-342.5, -66], [-342.5, -54], [-351, -47.4], ...path.slice(k).map((q) => (Math.hypot(q[0] + 388.1, q[1] + 39.9) < 0.5 ? [-389.9, -43.1] : q))] }); } // round the white wall of 经管文楼, under the portals
    T.building('科研区临时设施（2025影像）', null);
    for (const [p, roof, h] of [[box(55, 67, -339, -331), 'roof:terrace', 3], [box(67, 74.2, -338, -321), 'roof:metalBlue', 3], [box(-312, -296, -418, -411), 'roof:terrace', 2.8], [box(-286, -266, -418, -407), 'roof:mid', 2.8]]) T.addBuilding({ name: '', p, st: 'shed', fl: 1, h, roof, cat: 'transit', nolabel: 1 });

    for (const i of [75, 76, 151, 153]) lane(i, { col: YARD, bare: true }); // part of the yard
    // Access road along the chemistry building and on to the safety centre.
    const line = [[-147.9, -467.3], [-150, -452], [-153.5, -440], [-156.5, -430], [-163, -420], [-166, -411], [-168.5, -403], [-172, -393], [-172, -374], [-178, -360], [-204.3, -355]];
    lane(156, { p: line.slice(0, 4), w: 6 }); T.addRoad({ p: line.slice(3), w: 4.5, col: '#aeaaa0', plain: true });
    T.addRoad({ p: [[-291.8, -403], [-262, -403], [-215, -402.5], [-188, -401], [-175, -393], [-172, -390]], w: 6, col: '#aeaaa0', plain: true });
    // West and north sides of 综合研发楼: clear of the building's corner and south of the parked cars.
    const rd = T.D.r.find((r) => r.ix === 99).p; lane(99, { p: [...rd.slice(0, rd.findIndex((q) => q[1] < -190)), [33.6, -200.3], [33, -225.1], [32.2, -256], [34, -263], [39.5, -266.8], [65.7, -266.8], [126.7, -267.2], [126.6, -268.8]] });
    lane(100, { p: [[65.8, -286.7], [65.7, -266.8]] }); lane(101, { p: [[127.9, -283], [126.7, -267.2]] });
    lane(98); lane(103);
    // Two tracks through the nursery wood, bare earth.
    T.road(67, { col: '#aba098', butt: 'end' });
    for (const i of [68, 69]) { T.addPath({ t: 'path', p: T.D.r.find((r) => r.ix === i).p, w: 2.6, col: '#a3957a' }); T.road(i, null); }
    T.addPath({ p: [[-377, -281], [-387, -271], [-388.5, -261], [-387, -250], [-397, -239], [-405, -231], [-408.5, -222], [-409, -215]], w: 2, col: '#c2bdb2' });
    T.addPath({ p: [[-340.5, -272], [-340.5, -223]], w: 5, col: '#c2bdb2' }); T.addPath({ p: CORRIDOR, w: 3.4, col: '#c2bdb2' });
    for (const [c, L, W, a, , row] of LOTS) T.addLanduse({ k: 'parking', p: T.rectPoly(...c, L, W, a), row });
  },
  ground: [
    ...researchGround,
    yard([[-424, -222], [-418, -210], [-428, -172], [-438, -131], [-449, -92], [-456, -60], [-470, -32], [-483, -32], [-466, -90], [-456, -124], [-436, -190]], ASPHALT, 'asphalt'),
    yard([[-436, -198], [-240, -198], [-238, -171], [-262, -174], [-430, -174]]), yard([[-330, -190], [-316, -196], [-311, -178], [-318, -152], [-321, -124], [-345, -124], [-345, -176]]), yard(box(-346, -336, -103, -69)),
    yard([[150, -180], [160, -189.5], [180, -189], [190, -184], [132, -92], [114, -92]], '#a5a296'),
    yard([[78, -305], [180, -305], [180, -312], [210, -312], [210, -297], [190, -296], [78, -296]]), yard(box(39, 144, -277, -257)), yard(box(134, 192, -211, -200)),
    { ...yard([TW_W[0], TW_E[0], TW_E[1], TW_W[1]], PAVER, 'pave'), edge: ['#8f8a84', 0.5] },
    { marks: [0.1, 0.3, 0.5, 0.7, 0.9].map((f) => { const a = across(f - 0.045, 0.04), b = across(f - 0.045, 0.96), c = across(f + 0.045, 0.04); return [[...a, ...b, 0.12], ...strokes(a, b, c[0] - a[0], c[1] - a[1], 3, 0.1)]; }) }, yard([[-385, -368], [-380, -357], [-364, -351], [-358, -349], [-358, -338], [-385, -346], [-392, -343]], ASPHALT, 'asphalt'),
    ...END_YARDS.map((p) => yard(p)), yard(CANOPY_N),
    yard(box(-356, -321, -430, -414)), yard([[-288, -325], [-240, -325], [-240, -312], [-267, -312], [-270, -286], [-288, -286]]), yard([[-318, -346], [-300, -346], [-297, -340], [-297, -328], [-318, -328]]),
    { p: NURSERY, fill: '#a4946c' }, { p: SHRUBS, fill: '#5f7d42', tex: 'grass' }, { p: DENSE, fill: '#4f6a3e', tex: 'grass' },
    { at: 'road', draw(g, P) {
      for (const [[x, z], L, W, a, fill] of LOTS) {
        P.fillPoly(g, P.rectPoly(x, z, L + 0.6, W + 0.6, a), fill);
      }
    } },
    { marks: LOTS.flatMap(([[x, z], L, W, a, , row]) => { const c = Math.cos(a), n = Math.sin(a), at = (u, v) => [x + c * u - n * v, z + n * u + c * v]; return (row ? [1] : [-1, 1]).map((s) => strokes(at(-L / 2, s * W / 2), at(L / 2 + 0.1, s * W / 2), n * s * 5.2, -c * s * 5.2, 2.5)); }) },
  ],
  build(K) {
    // Lighter and darker strips on the flat roofs; the plant comes with the buildings (roofKit.js).
    const slab = (key, p, y) => K.addPrism(K.roofKit.skinKey(key), p, y, y + 0.22), at = (ob, u, v) => [ob.cx + ob.ux * u - ob.uz * v, ob.cz + ob.uz * u + ob.ux * v];
    slab('roof:pale', [[-413.2, -180.2], [-383, -172], [-387.6, -155.3], [-416.8, -163.5]].map(([x, z]) => [x + (x < -400 ? 1 : 0), z]), 24);
    for (const id of [553656878, 553656879, 553656880]) { const ob = K.obb(OUTLINES[id].p); for (const s of [-1, 1]) slab('roof:membrane', K.rectPoly(...at(ob, s * (ob.L / 2 - 16), 0), 5, ob.W - 5, ob.ang), 24); }
    slab('roof:pale', box(135, 176, -332.2, -312.3), 20); slab('roof:warm', box(204.5, 216, -332, -315), 20);
    for (let z = -331; z < -317; z += 1.5) K.addBox('stoneWarm', 189.7, 20.5, z, 26, 0.5, 0.25);
    slab('trim:white', box(-239.3, -234.5, -324, -309.5), 16.8); buildLabRoofs(K);

    for (const [a, b] of [TW_W, TW_E]) K.addBox('curb', (a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2, Math.hypot(b[0] - a[0], b[1] - a[1]), 0.18, 0.12, Math.atan2(b[1] - a[1], b[0] - a[0]), 'curb');
    // Covered way from 化学楼 past 分析楼 to 理学楼: two flat canopies, a fan-shaped roof; the path south of it runs behind the curved wall.
    const post = (x, z, h) => K.addCyl('metal', x, 0, z, 0.13, h, 8);
    for (const q of [box(-344, -338.5, -198.4, -176), box(-344.5, -338.5, -138.6, -124.1), FAN, CANOPY_N, CANOPY_E]) {
      K.addPrism('trim:white', q, 4.1, 4.4); K.addCap('trim:white', q, 4.1, true);
      let last = [0, 0]; for (const [x, z] of K.insetPoly(q, 0.5)) if (Math.hypot(x - last[0], z - last[1]) > 2.5) { post(x, z, 4.1); last = [x, z]; }
    }
    buildScreen(K);
  },
  plant(G) {
    G.area('labs', (A) => {
      A.row([[80, -292.5], [180, -291]], 6, 'metasequoia', { s: 0.6 });
      for (const z of [-231.5, -226.5]) A.row([[74, z], [138, z]], 5, 'camphor', { s: 0.5 });
      for (const [a, b] of [[[50, -164], [100, -150]], [[34, -110], [70, -88]], [[76, -209], [108, -203]]]) A.row([a, b], 6, 'cherry', { s: 0.6 });
      A.row([[-428, -97], [-352, -97]], 5, 'camphor', { s: 0.6 }); A.row([[-418, -158.5], [-393, -151]], 5, 'camphor', { s: 0.55 }); A.row([[-379, -144.5], [-347, -136]], 6, 'camphor', { s: 0.55 });
      A.row([[127, -92], [184, -182]], 6, 'camphor', { s: 0.7 });
    });
    G.area('research', (A) => {
      A.fill(DENSE, 4.6, [['camphor', 3], ['cedar', 1]], { s: 0.7 }); A.grid(NURSERY, 4, 4, ['shrub'], { s: 0.6 }); A.fill(SHRUBS, 3.4, [['shrub', 1]], { s: 0.6 });
      A.row([[-201, -350], [-201, -283]], 5, 'camphor', { s: 0.6 }); A.row([[-154, -358], [-154, -286]], 5, 'camphor', { s: 0.6 });
    });
  },
};
