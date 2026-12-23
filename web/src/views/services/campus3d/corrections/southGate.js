// The main gate: name wall, seven light columns, guard houses, folding gates, the pool with its three ring walls and the
// garden along it. Sizes and places: satellite tiles and the photographs s30, r08, s48, t05 (gate) and r25, r27 (pool).
// Frame: a runs along the wall towards the metro end of the campus, b outward to 龙眠大道; gateAt(0, 0) is the gate.
import { tint, panels, granite as graniteKey, slab, leafKey, hedgeRow, hedgeKey } from './southKit.js';
import { southGlass } from './southCivic.js';

export const GATE_AT = [-382, 296.5], gateAt = (a, b) => [GATE_AT[0] + 0.837 * a - 0.548 * b, GATE_AT[1] + 0.548 * a + 0.837 * b];
const ANG = Math.atan2(0.548, 0.837), N = [-0.548, 0, 0.837], S = [0.548, 0, -0.837], RIGHT = [0.837, 0, 0.548], LEFT = [-0.837, 0, -0.548];
const rect = (a0, a1, b0, b1) => [gateAt(a0, b0), gateAt(a1, b0), gateAt(a1, b1), gateAt(a0, b1)], P = (a, b, y) => { const [x, z] = gateAt(a, b); return [x, y, z]; };
const WALL = { a0: -8.6, a1: 7, b0: 2, b1: 3.3, h: 2.15 };
export const RINGS = [-30, -50, -70], RING_A = -0.7, RING = { W: 3.5, H: 5.6, R: 2.15, Y: 2.85, D: 0.65 }, POOL = { a0: -5.4, a1: 4.4, b0: -14.6, b1: -70 }, POOL_Y = 0.12;
const APRON = [[-14, 2.2], [-13.7, 5.6], [-12.4, 7.6], [-10.2, 8.45], [8.6, 8.45], [10.6, 7.6], [11.8, 5.6], [12.1, 2.2]];
export const PATHS = [[[-11, -14], [-11, -16], [-12.4, -30], [-14, -42]], [[9, -14], [9, -16], [11.2, -30], [13.7, -42]], [[-12.7, -32], [-5.8, -32]], [[4.8, -32], [11.6, -32]]];
const WEST_HOUSE = { a: -32, b: 6.7, L: 12, s: 1 }, EAST_HOUSE = { a: 31.05, b: 6.3, L: 13, s: -1 };
const MASTS = [[-360.7, 322.8, 12.3], [-359.3, 323.7, 13.8], [-357.9, 324.6, 12.8], [-415.9, 285.6, 12.3], [-417.2, 284.7, 13.8], [-418.5, 283.8, 12.8]];
export const GINKGO = [-9.3, 7.7], ROW = Array.from({ length: 14 }, (_, i) => -17.4 - i * 4), RING_GAP = (b) => Math.abs(b + 32) > 1.4;

// ---- paint ----
// The forecourt between the wall and 龙眠大道, called by app.js under the roads.
export function paintGate(g, P2, { a0, a1 }) {
  const fill = (p, c) => P2.fillPoly(g, p, c), line = (p, c, w) => { P2.traceLine(g, p); g.strokeStyle = c; g.lineWidth = w; g.stroke(); };
  // the slab pattern is opaque: a light coat of it keeps the colour of the stone
  const pave = () => { g.globalAlpha = 0.28; g.fillStyle = P2.pave; g.fill(); g.globalAlpha = 1; };
  fill(rect(a0, a1, 7.4, 21), '#767d84'); fill(rect(a0, a1, 21, 34.5), '#606467'); fill(rect(a0, a1, 19.6, 21), '#b9b5ab');
  for (const [x0, x1] of [[a0, -25.2], [23.4, a1]]) { fill(rect(x0, x1, 0, 11.4), '#b9ab9f'); pave(); line([gateAt(x0, 11.4), gateAt(x1, 11.4)], '#c9ccca', 0.3); }
  // paving: pinkish in front of the wall, paler between the light columns and the pool
  const back = [gateAt(-14, 2.4), gateAt(12.2, 2.4), gateAt(13.6, -13.4), gateAt(-13.4, -13.4)];
  fill(back, '#b3a194'); pave(); line([gateAt(-13.4, -13.4), gateAt(13.6, -13.4)], '#a9a39a', 0.35);
  const front = APRON.map(([a, b]) => gateAt(a, b)); fill(front, '#a48e86'); pave();
  // garden: the paved end beyond the third wall with two beds, the bottom of the pool
  fill(rect(-6, 5.5, -70, -88), '#cbc6bb'); pave(); for (const [x0, x1] of [[-4.5, -1.8], [2, 5]]) fill(rect(x0, x1, -74, -80.5), '#5f6d3d');
  fill(rect(-6.1, 5.1, -13.9, -70.6), '#9b9c99'); fill(rect(POOL.a0, POOL.a1, POOL.b0, POOL.b1), '#1f3133');
  // blue cycle lane beside the eastern carriageway
  fill([gateAt(23.6, -34), gateAt(26, -34), gateAt(26.4, 2.6), gateAt(24, 2.6)], '#3d5f9e');
}

// ---- parts used at both gates ----
// Black hoops one behind the other, a hand apart, each on a short yellow foot (s30).
export function foldingGate(K, from, to, h = 1.45) {
  const { t } = tint(K), dx = to[0] - from[0], dz = to[1] - from[1], len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len, ang = Math.atan2(dz, dx), step = K.low ? 0.3 : 0.15, n = Math.round(len / step);
  const post = (col, x, z, l, w, y0, y1) => { const p = K.rectPoly(x, z, l, w, ang); p.forEach((a, i) => { const b = p[(i + 1) % 4]; t.quad(col, [a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], [(a[0] + b[0]) / 2 - x, 0, (a[1] + b[1]) / 2 - z]); }); };
  for (let i = 0; i <= n; i++) {
    const d = i * len / n, x = from[0] + ux * d, z = from[1] + uz * d, bar = i % 2 ? '#191b1d' : '#2b2f32';
    if (K.low) { t.box(bar, x, 0.17, z, 0.07, 0.5, h - 0.17, ang); post('#d9a83a', x, z, 0.08, 0.52, 0.02, 0.17); continue; }
    for (const s of [-0.25, 0.25]) { post(bar, x - uz * s, z + ux * s, 0.055, 0.05, 0.17, h - 0.09); post('#d9a83a', x - uz * s, z + ux * s, 0.065, 0.07, 0.02, 0.17); }
    const V = (s, y, e) => [x - uz * s + ux * e, y, z + ux * s + uz * e]; // the hoop: rounded shoulders, so that the row ends in a dark ridge
    for (const [s0, y0, s1, y1] of [[-0.275, h - 0.09, -0.17, h], [-0.17, h, 0.17, h], [0.17, h, 0.275, h - 0.09]]) t.quad(bar, V(s0, y0, -0.05), V(s1, y1, -0.05), V(s1, y1, 0.05), V(s0, y0, 0.05), [-uz * (s0 + s1), 1, ux * (s0 + s1)]);
  }
  K.recWall(...from, ...to, 0, h);
}

function lantern(K, x, z, h, sleeve, r = 0.115) {
  const { t } = tint(K), seg = K.low ? 8 : 12, y0 = h - 2; // foot of the lantern
  t.cyl('#6d8290', x, 0, z, 0.2, sleeve, seg); t.cyl('#5d717e', x, sleeve - 0.06, z, 0.24, 0.16, seg); t.cyl('#5d717e', x, 0, z, 0.27, 0.14, seg);
  t.cyl('#b4c0c6', x, sleeve + 0.1, z, r + 0.02, y0 - sleeve - 0.1, seg, r); t.cyl('#3c454c', x, y0, z, 0.3, 0.13, seg);
  K.addCyl(lampKey(K), x, y0 + 0.13, z, 0.22, 1.25, seg); if (!K.low) for (let k = 0; k < 4; k++) t.cyl('#9aa3a7', x, y0 + 0.32 + k * 0.27, z, 0.235, 0.035, seg);
  t.cyl('#3c454c', x, y0 + 1.38, z, 0.31, 0.14, seg); t.cyl('#e9e6da', x, y0 + 1.52, z, 0.19, 0.45, seg);
}
// Pale mesh round a light: grey by day, warm at night with the street lamps.
function lampKey(K) {
  const key = 'lamp:gate'; if (K.MAT[key]?.userData?.south) return key;
  const c = K.mkCanvas(64, 64), g = c.getContext('2d'); g.fillStyle = '#d9dbd6'; g.fillRect(0, 0, 64, 64); g.fillStyle = 'rgba(96,104,108,.55)'; for (let i = 0; i < 64; i += 8) { g.fillRect(i, 0, 2, 64); g.fillRect(0, i, 64, 2); }
  K.MAT[key] = K.plainMat('#ffffff', { map: K.canvasTex(c), roughness: 0.6, emissive: 0xffd9a0, emissiveIntensity: 0 }); K.MAT[key].userData.south = true; K.nightMats?.push({ m: K.MAT[key], k: 1.6 }); return key;
}

// Flat stone box with a dark roof in a raised rim; the corner towards the carriageway is a porch under the slab.
function guardHouse(K, stone, { a, b, L, s }) {
  const { t, gl } = tint(K), W = 7, H = 4.5, SOFF = 3.3, a0 = a - s * L / 2, a1 = a + s * L / 2, b0 = b - W / 2, b1 = b + W / 2, ac = a1 - s * 7.2, bc = b1 - 1.6;
  const box = (key, x0, x1, z0, z1, y0, y1) => { const [x, z] = gateAt((x0 + x1) / 2, (z0 + z1) / 2); K.addBox(key, x, y0, z, Math.abs(x1 - x0), Math.abs(z1 - z0), y1 - y0, ANG); };
  box(stone, a0, ac, b0, b1, 0, H - 0.01); box(stone, ac, a1, b0, bc, 0, SOFF);
  const slab = rect(Math.min(ac, a1), Math.max(ac, a1), b0, b1); K.addWalls(stone, slab, SOFF, H); t.on('#cfccc5', (k) => K.addCap(k, slab, SOFF, true));
  { const [x, z] = gateAt(a1 - s * 0.3, b1 - 0.3); K.addBox(stone, x, 0, z, 0.6, 0.6, SOFF, ANG); }
  const all = rect(a - L / 2, a + L / 2, b0, b1), inner = K.insetPoly(all, 0.35); K.addCap('roof:dark', inner, H - 0.45); K.addWalls(stone, inner, H - 0.45, H, undefined, true); t.on('#dcdad5', (k) => K.addCap(k, all, H, false, [inner]));
  // glass: the back of the porch, the end towards the carriageway, a strip on the campus side
  const pane = (p, q) => K.facadeLine(southGlass(K), [p, q], 0.5, 3, { hit: false }), l = (x0, x1, z) => (s > 0 ? [gateAt(Math.max(x0, x1), z), gateAt(Math.min(x0, x1), z)] : [gateAt(Math.max(x0, x1), z), gateAt(Math.min(x0, x1), z)]);
  pane(...l(ac + s * 0.3, a1 - s * 0.6, bc + 0.04)); { const p = gateAt(a1 + s * 0.04, b0 + 0.9), q = gateAt(a1 + s * 0.04, bc - 0.6); pane(...(s > 0 ? [p, q] : [q, p])); }
  { const [p, q] = l(ac, a1 - s * 1.2, b0 - 0.04); pane(q, p); }
  const door = gateAt(ac + s * 1.1, bc + 0.09); gl.box('#3a4650', door[0], 0.05, door[1], 1.3, 0.06, 2.4, ANG);
  if (!K.low) { const [x, z] = gateAt(a - s * 2.6, b); t.box('#9ba1a4', x, H - 0.45, z, 1.6, 0.9, 1, ANG); }
}

// A square slab of granite with a round opening: the band between the circle and the outline, cut at the same angles.
// Slabs as in r25: ten by ten of them between the two upright grooves, one wide slab to the row beyond; the lining is made of
// short stones. The picture has a joint every 1.1 x 0.717 m of its own four, so the mapping is stretched to these sizes.
const EDGE = 0.93;
function ringWall(K, granite, b) {
  const { t } = tint(K), { W, H, R, Y, D } = RING, X = W - EDGE, su = 1.1 / (X / 5) / 4, sv = 0.717 / (Y / 5) / 4, se = 1.1 / EDGE / 4, sl = 1.1 / (Math.PI * 2 * R / 30) / 4, n = K.low ? 28 : 48, G = K.buf(granite), ang = [];
  for (let i = 0; i < n; i++) ang.push(i / n * Math.PI * 2); for (const [x, y] of [[X, H - Y], [-X, H - Y], [-X, -Y], [X, -Y]]) ang.push((Math.atan2(y, x) + Math.PI * 2) % (Math.PI * 2));
  ang.sort((x, y) => x - y); const list = ang.filter((x, i) => !i || x - ang[i - 1] > 1e-3);
  const rim = (q) => { const c = Math.cos(q), s = Math.sin(q), k = Math.min(Math.abs(c) > 1e-6 ? X / Math.abs(c) : 1e9, Math.abs(s) > 1e-6 ? (s > 0 ? H - Y : Y) / Math.abs(s) : 1e9); return [c * k, s * k + Y]; }, hole = (q) => [Math.cos(q) * R, Math.sin(q) * R + Y];
  const V = ([x, y], d) => [...P(RING_A + x, b + d, y), (x + X) * su, y * sv];
  list.forEach((q, i) => {
    const r = list[(i + 1) % list.length], [h0, h1, o0, o1] = [hole(q), hole(r), rim(q), rim(r)];
    G.quadO(V(h0, D), V(o0, D), V(o1, D), V(h1, D), ...N); G.quadO(V(h0, -D), V(o0, -D), V(o1, -D), V(h1, -D), ...S);
    const m = (q + (r < q ? r + Math.PI * 2 : r)) / 2, c = -Math.cos(m); const L = (p, d, a) => [...V(p, d).slice(0, 3), a * R * sl, 0.09 + d * 0.11]; G.quadO(L(h0, D, q), L(h1, D, r < q ? r + Math.PI * 2 : r), L(h1, -D, r < q ? r + Math.PI * 2 : r), L(h0, -D, q), c * RIGHT[0], -Math.sin(m), c * RIGHT[2]);
  });
  for (const [x, nrm] of [[-W, LEFT], [W, RIGHT]]) G.quadO([...P(RING_A + x, b - D, 0), 0, 0], [...P(RING_A + x, b + D, 0), D / 2, 0], [...P(RING_A + x, b + D, H), D / 2, H * sv], [...P(RING_A + x, b - D, H), 0, H * sv], ...nrm);
  t.quad('#c6c9c7', P(RING_A - W, b - D, H), P(RING_A + W, b - D, H), P(RING_A + W, b + D, H), P(RING_A - W, b + D, H), [0, 1, 0]);
  for (const [x0, x1] of [[-W, -X], [X, W]]) for (const [d, nrm] of [[D, N], [-D, S]]) G.quadO([...P(RING_A + x0, b + d, 0), 0, 0], [...P(RING_A + x1, b + d, 0), EDGE * se, 0], [...P(RING_A + x1, b + d, H), EDGE * se, H * sv], [...P(RING_A + x0, b + d, H), 0, H * sv], ...nrm);
  // grooves: half way up, on the axis, and near both edges
  for (const [d, nrm] of [[D + 0.012, N], [-D - 0.012, S]]) {
    const strip = (x0, x1, y0, y1) => t.quad('#868c8e', P(RING_A + x0, b + d, y0), P(RING_A + x1, b + d, y0), P(RING_A + x1, b + d, y1), P(RING_A + x0, b + d, y1), nrm), w = 0.024;
    for (const m of [-1, 1]) { strip(Math.min(m * (R + 0.02), m * W), Math.max(m * (R + 0.02), m * W), Y - w, Y + w); strip(m * X - w, m * X + w, 0, H); }
    strip(-w, w, 0, Y - R - 0.02); strip(-w, w, Y + R + 0.02, H);
  }
  K.recWall(...gateAt(RING_A - W, b), ...gateAt(RING_A + W, b), 0, H);
}

export function buildGate(K) {
  const { t, sh } = tint(K), low = K.low, rn = K.rnd('main gate');
  const granite = graniteKey(K);
  // the same stone lying flat: rain and soles have made it the tone of the fronts, and it takes the sun full on
  const ledge = slab(K, 'south:ledge', '#93968f');
  const stone = panels(K, 'south:stone', { colour: '#ebeae6', joint: '#bcbbb7', w: 1.25, h: 0.62, shade: 4, stain: 0.05 });
  const box = (key, a0, a1, b0, b1, y0, y1, cap) => { const [x, z] = gateAt((a0 + a1) / 2, (b0 + b1) / 2); K.addBox(key, x, y0, z, a1 - a0, b1 - b0, y1 - y0, ANG, cap); };
  // ---- name wall: ends and front lean in a little ----
  { const { a0, a1, b0, b1, h } = WALL, G = K.buf(granite), e = 0.25, V = (a, b, y) => [...P(a, b, y), (a - a0) / 4, y / 4], U = (a, b, y) => [...P(a, b, y), (b - b0) / 4, y / 4];
    G.quadO(V(a0, b1, 0), V(a1, b1, 0), V(a1 - e, b1 - 0.08, h), V(a0 + e, b1 - 0.08, h), ...N); G.quadO(V(a0, b0, 0), V(a1, b0, 0), V(a1 - e, b0, h), V(a0 + e, b0, h), ...S);
    G.quadO(U(a0, b0, 0), U(a0, b1, 0), U(a0 + e, b1 - 0.08, h), U(a0 + e, b0, h), ...LEFT); G.quadO(U(a1, b0, 0), U(a1, b1, 0), U(a1 - e, b1 - 0.08, h), U(a1 - e, b0, h), ...RIGHT);
    G.quadO(...[[a0 + e, b0], [a1 - e, b0], [a1 - e, b1 - 0.08], [a0 + e, b1 - 0.08]].map(([a, b]) => [...P(a, b, h), a / 4, b / 4]), 0, 1, 0);
    const p = rect(a0, a1, b0, b1); p.forEach((q, i) => K.recWall(...q, ...p[(i + 1) % 4], 0, h)); }
  box(granite, -10.4, -8.45, 2.15, 3, 0, 1.6, ledge); box(granite, 6.85, 8.7, 2.15, 3, 0, 1.6, ledge);
  // bed with blade plants in a granite kerb, two shallow steps beside it at both ends
  for (const [a0, a1, b0, b1, h] of [[-8.3, 6.6, 5.35, 5.9, 0.55], [-8.3, -7.6, 3.3, 5.35, 0.55], [5.9, 6.6, 3.3, 5.35, 0.55], [-10.4, -8.3, 3.3, 5.9, 0.32], [6.6, 8.7, 3.3, 5.9, 0.32], [-10.8, -10.4, 3.2, 6, 0.16], [8.7, 9.1, 3.2, 6, 0.16]]) box(granite, a0, a1, b0, b1, 0, h, ledge);
  t.on('#4f5a36', (k) => K.addCap(k, rect(-7.6, 5.9, 3.3, 5.35), 0.46));
  { const leaf = K.buf(leafKey(K)), n = low ? 420 : 1500;
    for (let i = 0; i < n; i++) { const [x, z] = gateAt(-7.4 + rn() * 13.1, 3.5 + rn() * 1.75), q = rn() * 6.283, h = 0.42 + rn() * 0.34, w = 0.045 + rn() * 0.04, bend = 0.08 + rn() * 0.2, c = Math.cos(q), s = Math.sin(q); leaf.tri([x - s * w, 0.44, z + c * w, 0, 0], [x + s * w, 0.44, z - c * w, 1, 0], [x + c * bend, 0.44 + h, z + s * bend, 0.5, 0.75 + rn() * 0.25]); } }
  roadPaint(K);
  kerbLine(K, t, APRON.map(([a, b]) => gateAt(a, b)));
  // floodlights on their brackets
  for (const a of [-4, -2.05, 0, 1.95]) {
    // a cream housing that widens towards the top and leans back from the road; its glass faces the wall
    const C = '#f2ecdc', y0 = 0.15, y1 = 0.7, V = (da, db, y) => P(a + da, 7.2 + db, y), low4 = [[-0.21, -0.12], [0.21, -0.12], [0.21, 0.13], [-0.21, 0.13]], top4 = [[-0.27, -0.24], [0.27, -0.24], [0.27, 0.1], [-0.27, 0.1]];
    low4.forEach((p, i) => { const k = (i + 1) % 4, q = low4[k], u = top4[k], v = top4[i], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - 0.005], d = [0.837 * m[0] - 0.548 * m[1], 0, 0.548 * m[0] + 0.837 * m[1]]; sh.quad(i === 0 ? '#59636a' : C, V(...p, y0), V(...q, y0), V(...u, y1), V(...v, y1), d); });
    sh.quad('#e6dfcc', ...top4.map((p) => V(...p, y1)), [0, 1, 0]); sh.quad('#4a5052', V(-0.1, -0.14, y1 + 0.006), V(0.1, -0.14, y1 + 0.006), V(0.1, 0.02, y1 + 0.006), V(-0.1, 0.02, y1 + 0.006), [0, 1, 0]);
    if (!low) for (let k = -3; k <= 3; k++) { const x0 = k * 0.056, x1 = k * 0.07; sh.quad('#c9c2af', V(x0 - 0.009, 0.137, y0 + 0.04), V(x0 + 0.009, 0.137, y0 + 0.04), V(x1 + 0.009, 0.109, y1 - 0.05), V(x1 - 0.009, 0.109, y1 - 0.05), N); }
    for (const s of [-1, 1]) { sh.beam(C, V(s * 0.27, 0.02, 0.02), V(s * 0.28, -0.04, 0.46), 0.045); sh.beam(C, V(s * 0.27, -0.2, 0.025), V(s * 0.27, 0.22, 0.025), 0.05); }
    K.recWall(...gateAt(a - 0.27, 7.15), ...gateAt(a + 0.27, 7.15), 0, 0.7);
  }
  // the six characters of the school's name, silver with a dark edge
  { const img = K.calli, cuts = [0, 150, 280, 455, 633, 805, 980], sx = (img?.naturalWidth || 980) / 980, ih = img?.naturalHeight || 155;
    for (let i = 0; i < 6; i++) {
      const w = Math.round((cuts[i + 1] - cuts[i]) * sx), c = K.mkCanvas(w + 8, ih + 8), g = c.getContext('2d');
      const ink = K.mkCanvas(w + 8, ih + 8), q = ink.getContext('2d'), layer = (col, dx, dy) => { q.globalCompositeOperation = 'source-over'; q.clearRect(0, 0, w + 8, ih + 8); if (img) q.drawImage(img, cuts[i] * sx, 0, w, ih, 4, 4, w, ih); q.globalCompositeOperation = 'source-in'; q.fillStyle = col; q.fillRect(0, 0, w + 8, ih + 8); g.drawImage(ink, dx, dy); };
      for (const [dx, dy] of [[2, 2], [3, 3], [1, 3], [-1, 1]]) layer('#4c5254', dx, dy); layer('#e6e9e7', 0, 0);
      const [x, z] = gateAt(-0.8 + (i - 2.5) * 1.65, WALL.b1 - 0.13), m = K.addImageSign?.(c, x, 1.36, z, N[0], N[2], 0.86, { glow: '#8f8a78' })?.material; if (m) { m.metalness = 0.1; m.roughness = 0.5; }
    } }
  // ---- seven light columns ----
  [[11.7, 3.7], [13.6, 4.6], [12.4, 4.1], [14.8, 5.1], [13.6, 4.7], [12.7, 3.9], [12.3, 4.1]].forEach(([h, sleeve], i) => lantern(K, ...gateAt(-5.7 + i * 1.62, -0.75), h, sleeve));
  for (const [x, z, h] of MASTS) lantern(K, x, z, h, 3.4);
  // the school motto in gold on a low stand, to be read from the pool
  { const [x, z] = gateAt(-0.7, -10); K.addSign('精業濟群', x, 1.15, z, S[0], S[2], 1.7, { color: '#d9a531', family: '"Noto Serif SC", "Songti SC", serif', weight: 900, gap: 0.16, metal: 0.35, rough: 0.4, glow: '#c98a2a' });
    t.box('#b98a2c', x, 0.36, z, 5.9, 0.12, 0.1, ANG); for (const a of [-3.2, -1.6, 0, 1.6]) for (const s of [-1, 1]) t.beam('#b98a2c', P(a + s * 0.1, -10, 0.4), P(a + s * 0.5, -10, 0), 0.07); K.recWall(...gateAt(-3.6, -10), ...gateAt(2.2, -10), 0, 1.7); }
  // ---- folding gates, raised booms, guard houses ----
  foldingGate(K, gateAt(-10.5, 2), gateAt(-14.5, 2)); foldingGate(K, gateAt(8.8, 2), gateAt(12.6, 2));
  for (const [x, z] of [[-398.5, 286.7], [-367.5, 306.3]]) { t.box('#e9e9e5', x, 0, z, 0.5, 0.5, 1.15, ANG); t.box('#d8782c', x, 1.15, z, 0.36, 0.36, 0.16, ANG); for (const s of [-1, 1]) for (let k = 0; k < 5; k++) t.beam(k % 2 ? '#c8372f' : '#eeeeea', [x + s * 0.837 * (0.3 + k * 0.2), 1 + k * 0.82, z + s * 0.548 * (0.3 + k * 0.2)], [x + s * 0.837 * (0.5 + k * 0.2), 1.82 + k * 0.82, z + s * 0.548 * (0.5 + k * 0.2)], 0.09); }
  guardHouse(K, stone, WEST_HOUSE); guardHouse(K, stone, EAST_HOUSE);
  // rail between the eastern carriageway and the blue cycle lane
  { const line = [[23.3, -34], [23.5, -12], [23.8, 1.5]].map(([a, b]) => gateAt(a, b)), cum = K.cumLen(line), len = cum[2]; for (const y of [0.45, 0.85]) for (let i = 0; i < 2; i++) t.beam('#dd9a3c', [line[i][0], y, line[i][1]], [line[i + 1][0], y, line[i + 1][1]], 0.09); for (let d = 0; d <= len; d += low ? 4 : 2) { const q = K.sampleAt(line, cum, d); t.box('#dd9a3c', q.x, 0, q.z, 0.08, 0.08, 0.95, ANG); } }
  // ---- pool, ring walls, beds ----
  // the water itself: gatePool.js
  for (const [a0, a1, b0, b1] of [[-6, -5.4, -70.6, -14], [4.4, 5, -70.6, -14], [-5.4, 4.4, -14.6, -14]]) { const [x, z] = gateAt((a0 + a1) / 2, (b0 + b1) / 2); t.box('#868a89', x, 0.02, z, a1 - a0, b1 - b0, 0.22, ANG); }
  for (const [a, m] of [[-5.4, 1], [4.4, -1]]) t.quad('#2a3033', P(a + m * 0.01, -70, 0.1), P(a + m * 0.01, -14.6, 0.1), P(a + m * 0.01, -14.6, 0.21), P(a + m * 0.01, -70, 0.21), m > 0 ? RIGHT : LEFT);
  RINGS.forEach((b) => ringWall(K, granite, b));
  for (const [b0, b1, y0, y1] of [[-29.35, -27.2, 0.1, 0.36], [-29.35, -28.2, 0.36, 0.6]]) { const [x, z] = gateAt(-0.5, (b0 + b1) / 2); t.box('#565b5e', x, y0, z, 9.7, b1 - b0, y1 - y0, ANG); }
  for (const [a0, a1] of [[-4.5, -1.8], [2, 5]]) { const p = rect(a0 + 0.2, a1 - 0.2, -80.3, -74.2); K.addPrism(hedgeKey(K, 'deep'), p, 0, 0.6); }
  // clipped hedges outside the paths, brown-red all year (s30, r25)
  for (const [side, out] of [[0, -1.75], [1, 1.75]]) { const p = PATHS[side].slice(1).map(([a, b]) => gateAt(a + out, b)), cum = K.cumLen(p), len = cum[cum.length - 1]; for (let d = 0.6; d < len - 2; d += 5.4) { if (Math.abs(d - 15.8) < 2.4) continue; const q = K.sampleAt(p, cum, d), r = K.sampleAt(p, cum, d + 4.4), line = [[q.x, q.z], [r.x, r.z]]; hedgeRow(K, hedgeKey(K, 'brown'), line, 1.7, 0.8); } }
  // whitewashed trunks
  for (const a of GINKGO) for (const b of ROW) if (RING_GAP(b)) { const [x, z] = gateAt(a, b); if (!K.inCoasterWay(x, z, 11.4, 4.25)) whitewash(K, x, z, 0.245); } // no tree grows under the coaster
}
// Yellow lattice in front of the wall and a white line along the kerb: drawn as quads, the ground picture is too coarse.
function roadPaint(K) {
  const { t } = tint(K), y = 0.045, A0 = -14.2, A1 = 12.4, B0 = 9.3, B1 = 16.1, Y = '#d8b45a';
  const bar = (col, a0, b0, a1, b1, w) => { const l = Math.hypot(a1 - a0, b1 - b0), x = -(b1 - b0) / l * w / 2, z = (a1 - a0) / l * w / 2; t.quad(col, P(a0 - x, b0 - z, y), P(a1 - x, b1 - z, y), P(a1 + x, b1 + z, y), P(a0 + x, b0 + z, y), [0, 1, 0]); };
  const lean = 8.4 / (B1 - B0), clip = (a, k) => { let [p, q] = [0, B1 - B0]; const lim = (v) => (v - a) / (k * lean); const [m, n] = [lim(A0), lim(A1)].sort((i, j) => i - j); p = Math.max(p, m); q = Math.min(q, n); if (q - p > 0.3) bar(Y, a + k * lean * p, B0 + p, a + k * lean * q, B0 + q, 0.22); };
  for (let a = A0 - 7; a < A1 + 8; a += 3.25) { clip(a, 1); clip(a, -1); }
  for (const b of [B0, B1]) bar(Y, A0, b, A1, b, 0.25); for (const a of [A0, A1]) bar(Y, a, B0, a, B1, 0.25);
  bar('#e4e4de', A0 - 1, 8.85, A1 + 1, 8.85, 0.14);
}
const whitewash = (K, x, z, r) => { const { t } = tint(K); t.on('#eceae4', (key) => { const B = K.buf(key), n = 7, y = 1.2; for (let i = 0; i < n; i++) { const p = i / n * 6.2832, q = (i + 1) / n * 6.2832, m = (p + q) / 2; B.quadO([x + Math.cos(p) * r * 1.12, 0, z + Math.sin(p) * r * 1.12], [x + Math.cos(q) * r * 1.12, 0, z + Math.sin(q) * r * 1.12], [x + Math.cos(q) * r, y, z + Math.sin(q) * r], [x + Math.cos(p) * r, y, z + Math.sin(p) * r], Math.cos(m), 0, Math.sin(m)); } }); };
function kerbLine(K, t, line) { for (let i = 0; i < line.length - 1; i++) { const [a, b] = [line[i], line[i + 1]], dx = b[0] - a[0], dz = b[1] - a[1]; t.box('#bfc2c0', (a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2, Math.hypot(dx, dz) + 0.12, 0.3, 0.13, Math.atan2(dz, dx)); } }

export const gateGarden = [gateAt(-16, -13), gateAt(15, -13), gateAt(15, -42), gateAt(11, -90), gateAt(-11, -90), gateAt(-16, -42)];
export function plantGate(A) {
  for (const a of GINKGO) for (const b of ROW) if (RING_GAP(b)) A.put('ginkgo', ...gateAt(a, b), 0.98);
  // round evergreens between the hedges and the carriageways
  for (const [a, b, da] of [[-16, -15.5, -0.09], [14.7, -16.5, 0.09]]) for (let k = 0; k < 7; k++) { const p = gateAt(a - da * -k * 5.2, b - k * 5.2); if (A.free(...p)) A.put('camphor', ...p, k % 2 ? 0.42 : 0.5); }
}
