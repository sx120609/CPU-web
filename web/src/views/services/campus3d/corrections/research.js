// Details of the two new research centres and the block beside them, from the school's photographs (March 2026) and an aerial
// view (t26). app.js raises the ribbon walls of 成药性评价中心 and 临床中心; what is added here is read off the pictures by eye.
import { libPane } from './facades-centre.js';
import { lit } from './facades-north.js';
import { smoothLine } from './northSites.js';
import { tint } from './southKit.js';
import { hedge } from './square.js';
import { RESEARCH_CENTERS } from '../researchCenters.js';

const ASPHALT = '#5a5d60';

// Glazed front in a recess: `at(u, v)` gives the point u metres along the recess and v metres out of its back wall, `doors` the
// panes (from, to) that are pairs of doors, `sash` the height of their heads.
function glassFront(K, at, { w, y0, h, head, bays, doors, sash }) {
  const { t, gl } = tint(K), DARK = '#2a2826', o = at(0, 0), p = at(1, 0), q = at(0, 1), n = [q[0] - o[0], 0, q[1] - o[1]], ang = Math.atan2(p[1] - o[1], p[0] - o[0]), step = w / bays, pane = (tone, a, b, ya, yb, v = 0.12) => gl.quad(tone, ...[[a, ya], [b, ya], [b, yb], [a, yb]].map(([u, y]) => { const [x, z] = at(u, v); return [x, y, z]; }), n);
  const box = (tone, u, v, y, l, d, H) => { const [x, z] = at(u, v); t.box(tone, x, y, z, l, d, H, ang); };
  box('#dfe0dd', 0, 0, y0 + h, w, 0.24, head - y0 - h); if (y0 > 0.02) box('#b9b4a8', 0, 0, 0, w, 0.24, y0);
  for (let k = 0; k < bays; k++) { const a = -w / 2 + k * step, door = doors.some(([f, e]) => k >= f && k < e); pane(['#a9bcbf', '#bccdce', '#d3e6ea', '#98abad'][door ? 0 : 1 + k % 3], a, a + step, y0, y0 + sash); pane('#dfe9e8', a, a + step, y0 + sash, y0 + h); if (door) { box(DARK, a + step / 2, 0.14, y0, 0.12, 0.08, sash); if (!K.low) for (const s of [-1, 1]) box('#17181a', a + step / 2 + s * 0.13, 0.22, y0 + 0.75, 0.035, 0.05, 1.1); } }
  for (let k = 0; k <= bays; k++) box(DARK, K.clamp(-w / 2 + k * step, -w / 2 + 0.04, w / 2 - 0.04), 0.14, y0, 0.08, 0.1, h); for (const y of [y0, y0 + sash - 0.04, y0 + h - 0.08]) box(DARK, 0, 0.14, y, w, 0.1, 0.08);
}
// Ramp from its head at height h to the ground, with a steel railing on the outer side or on `both`: `w` metres wide about the line a-b.
function ramp(K, a, b, w, h, both) {
  const { t } = tint(K), l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, P = (u, v) => [a[0] + ux * u - uz * v, a[1] + uz * u + ux * v], y = (u) => h * (1 - u / l), q = [P(0, -w / 2), P(l, -w / 2), P(l, w / 2), P(0, w / 2)], B = K.buf('stoneWarm'), v3 = ([x, z], g) => [x, g, z, x / 4, z / 4];
  B.quadO(v3(q[0], h), v3(q[1], 0.01), v3(q[2], 0.01), v3(q[3], h), 0, 1, 0); for (const [c, d, s] of [[q[0], q[1], -1], [q[3], q[2], 1]]) B.tri(...(s > 0 ? [v3(c, 0), v3(d, 0.01), v3(c, h)] : [v3(c, 0), v3(c, h), v3(d, 0.01)]));
  K.walk(q, (x, z) => Math.max(0.01, y((x - a[0]) * ux + (z - a[1]) * uz)));
  for (const v of both ? [w / 2 - 0.06, 0.06 - w / 2] : [w / 2 - 0.06]) {
    const [c, d] = [P(0, v), P(l, v)]; for (const g of K.low ? [0.9, 0.5] : [0.9, 0.7, 0.5, 0.3, 0.14]) t.beam('#b9c0c4', [c[0], h + g, c[1]], [d[0], g, d[1]], g === 0.9 ? 0.05 : 0.025);
    for (let k = 0, n = Math.round(l / 1.2); k <= n; k++) { const u = l * k / n, [x, z] = P(u, v); t.cyl('#a9b1b5', x, y(u), z, 0.022, 0.9, 5); }
  }
  K.recWall(...P(0, w / 2), ...P(l, w / 2), 0, h + 0.9);
}

// ---- 创新药物成药性评价中心: forecourt, entrance and louvres ----
const YARD = [[-226, -470], [-180, -470], [-181.3, -460.6], [-189.7, -435.5], [-225.6, -435.5]];
const LAWN = [[-219.5, -459], [-191, -459], [-196, -441.5], [-219.5, -441.5]], KERB = '#d6d3ca';
const LAWN_EDGE = LAWN.flatMap((c, i) => { // the outline 2.1 m further out, corners rounded
  const a = LAWN[(i + 3) % 4], b = LAWN[(i + 1) % 4], out = (p, q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return Math.atan2(-(q[0] - p[0]) / l, (q[1] - p[1]) / l); }, t0 = out(a, c); let d = out(c, b) - t0; d = ((d + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return Array.from({ length: 6 }, (_, k) => [c[0] + Math.cos(t0 + d * k / 5) * 2.1, c[1] + Math.sin(t0 + d * k / 5) * 2.1]);
});
// Read off the aerial view t24 on the outline above: a bed of dark pebbles that bends round the bust, and a flagged path.
const STREAM = smoothLine([[-208.7, -448.4], [-205.4, -450.3], [-202.3, -451.6], [-198.7, -452.6], [-196, -453.9], [-195.4, -455.5], [-197.1, -456.8], [-200.5, -457.3], [-205.2, -456.8], [-209.9, -457.2], [-212.8, -457], [-214.5, -456]], 1.4);
const FLAGS = smoothLine([[-192.8, -459.4], [-194.2, -455.3], [-196.4, -452], [-198.9, -449], [-199.6, -446.6], [-201.6, -444.8], [-205, -444.4], [-209.7, -445.4], [-213.5, -446.4]], 1.6), BUST = [-209.3, -453.2];
// planted strips along the wings, with a short flagged path to the doors at the front of each
const STRIPS = [[[-225.9, -462], [-221.2, -462], [-221.2, -437], [-225.9, -437]], [[-181.6, -459.6], [-186.6, -459.6], [-193.4, -437], [-189.4, -437]]], PATHS = [[[-222.9, -462], [-222.9, -454.6], [-226, -454.6]], [[-185.2, -459.8], [-187.4, -452], [-184, -451]]];
// The drive reaches the steps of 临床中心 (photograph of March 2026).
const FORECOURT = [[-376.6, -358.4], [-359, -354.8], [-354.6, -354.6], [-353.4, -347.5], [-364, -346], [-377.6, -349]];
// South front of 科研楼 B (t26): gravel strips [from, to, edge, width] and a forecourt paved in light and dark stripes.
const GRAVEL = [[-262.6, -256.9, -366.3, 1.5], [-246.8, -201.6, -366.3, 1.5], [-201.2, -190, -364.9, 1.5], [-271.6, -269, -364.9, 1.5]], FRONT_B = [[-271.6, -367], [-189.8, -367], [-189.8, -360], [-271.6, -360]], STRIPED = [[-269.4, -366.4], [-243, -366.4], [-243, -359.4], [-269.4, -359.4]];
export const researchClear = [FRONT_B];
export const researchGround = [
  { p: YARD, fill: ASPHALT, hard: true },
  { p: FORECOURT, fill: ASPHALT, hard: true, tex: 'asphalt' },
  { p: STRIPED, fill: '#c3beb4', hard: true },
  { draw(g) { g.fillStyle = '#8f8d88'; for (let x = -268.1; x < -243.2; x += 2.6) g.fillRect(x, -366.4, 1.3, 7); } },
  { at: 'top', draw(g, P) { for (const p of STRIPS) P.fillPoly(g, p, '#5f7540'); g.lineJoin = 'round'; for (const w of PATHS) { P.traceLine(g, w); g.lineWidth = 1.3; g.strokeStyle = '#bdbbb3'; g.stroke(); } } },
  { draw(g, P) {
    g.beginPath(); P.tracePoly(g, LAWN); g.closePath(); g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = KERB; g.stroke(); g.lineWidth = 4.2; g.strokeStyle = '#847b4e'; g.stroke(); g.fillStyle = '#847b4e'; g.fill();
    g.lineCap = 'round'; P.traceLine(g, FLAGS); g.lineWidth = 2.3; g.strokeStyle = '#8f938e'; g.stroke();
    P.traceLine(g, STREAM); g.lineWidth = 2.6; g.strokeStyle = '#6b5f45'; g.stroke(); P.traceLine(g, STREAM); g.lineWidth = 1.7; g.strokeStyle = '#3b4045'; g.stroke();
  } },
];
// A closed lump with normals that run on from face to face: those of the ellipsoid it was made of, half mixed with its own.
function smoothGeo(K, key, g, c, r, uv = 0) {
  const B = K.buf(key), p = g.attributes.position; for (let i = 0; i < p.count; i += 3) {
    const v = [0, 1, 2].map((k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)]), [a, b, e] = [v[0], v[1].map((q, k) => q - v[0][k]), v[2].map((q, k) => q - v[0][k])], f = [b[1] * e[2] - b[2] * e[1], b[2] * e[0] - b[0] * e[2], b[0] * e[1] - b[1] * e[0]], l = Math.hypot(...f); if (l < 1e-6 || !a) continue;
    for (const q of v) { let n = q.map((w, k) => (w - c[k]) / (r[k] * r[k])); const m = Math.hypot(...n) || 1; n = n.map((w, k) => w / m * 0.75 + f[k] / l * 0.25); const h = Math.hypot(...n); B.p.push(...q); B.n.push(...n.map((w) => w / h)); B.u.push(q[0] * uv, q[2] * uv); } B.o.push(B.cur);
  }
}
// Bed of rounded dark stones, 2.4 m to the picture.
const pebbles = (K) => {
  const key = 'research:pebble'; if (K.MAT[key]) return key;
  const S = K.low ? 128 : 256, c = K.mkCanvas(S, S), g = c.getContext('2d'), rn = K.mulberry(4417); g.fillStyle = '#1f2326'; g.fillRect(0, 0, S, S); g.scale(S / 256, S / 256);
  for (let k = 0; k < 760; k++) { const x = rn() * 256, y = rn() * 256, r = 4 + rn() * 5, a = rn() * 3.14, v = 72 + rn() * 76 | 0, b = r * (0.6 + rn() * 0.25); for (const [dx, dy] of [[0, 0], [-256, 0], [0, -256], [-256, -256]]) for (const [o, s, m] of [[0, 1, 0.62], [-0.7, 0.8, 1]]) { g.fillStyle = `rgb(${v * m | 0},${v * m * 1.03 | 0},${v * m * 1.08 | 0})`; g.beginPath(); g.ellipse(x + dx + o, y + dy + o, r * s, b * s, a, 0, 6.3); g.fill(); } }
  return K.mat(key, '#ffffff', { map: K.canvasTex(c), roughness: 0.9 });
};
const pebble = (K, rnd, x, z, r, y, key) => { const g = new K.THREE.IcosahedronGeometry(1, 0), h = r * 0.65; g.scale(r * 1.3, h, r).rotateY(rnd() * 6).translate(x, y + h * 0.4, z); smoothGeo(K, key, g, [x, y + h * 0.4, z], [r * 1.15, h, r * 1.15], 1 / 2.4); g.dispose(); };
function buildCourt(K) {
  const rnd = K.mulberry(8803), stone = (x, z, r, h, key) => { // a lump with a few flat faces
    const g = new K.THREE.IcosahedronGeometry(1, K.low ? 0 : 1), p = g.attributes.position, seed = rnd() * 9; for (let i = 0; i < p.count; i++) { const [a, b, c] = [p.getX(i), p.getY(i), p.getZ(i)], k = 0.86 + 0.2 * Math.sin(a * 3.1 + seed) * Math.cos(c * 2.7 + b * 2 + seed); p.setXYZ(i, a * k * r, b * k * h * 0.8, c * k * r * 0.8); }
    g.rotateY(seed); g.translate(x, h * 0.3, z); smoothGeo(K, key, g, [x, h * 0.3, z], [r, h * 0.8, r * 0.8]); g.dispose(); if (r > 0.5) K.recWall(x - r * 0.6, z, x + r * 0.6, z, 0, h);
  };
  const cum = K.cumLen(STREAM), L = cum.at(-1), bed = pebbles(K), side = [-1, 1].map((s) => STREAM.map((_, i) => { const q = K.sampleAt(STREAM, cum, cum[i]), w = s * (0.95 + 0.22 * Math.sin(i * 1.7 + s)); return [q.x - q.dz * w, q.z + q.dx * w]; }));
  for (let i = 0; i < STREAM.length - 1; i++) K.buf(bed).quadO(...[side[0][i], side[0][i + 1], side[1][i + 1], side[1][i]].map(([x, z]) => [x, 0.02, z, x / 2.4, z / 2.4]), 0, 1, 0);
  if (!K.low) for (let k = 0; k < 90; k++) { const q = K.sampleAt(STREAM, cum, rnd() * L), o = (rnd() - 0.5) * 1.7; pebble(K, rnd, q.x - q.dz * o, q.z + q.dx * o, 0.06 + rnd() * 0.08, 0.02, bed); }
  const rock = lit(K, K.mat('research:rock', '#b5a591', { roughness: 0.95 })), grey = lit(K, K.mat('research:rockGrey', '#8d8a84', { roughness: 0.95 }));
  for (let d = 0.5; d < L; d += K.low ? 4 : 1.7) { const q = K.sampleAt(STREAM, cum, d), s = rnd() < 0.5 ? -1 : 1, o = 1.05 + rnd() * 0.8; stone(q.x - q.dz * o * s, q.z + q.dx * o * s, 0.3 + rnd() * 0.45, 0.25 + rnd() * 0.5, rnd() < 0.3 ? grey : rock); }
  // bust on a black plinth, facing the street
  const [x, z] = BUST, BRONZE = '#7b665b', pen = tint(K).sh, turn = (rows) => { // a lathe of ellipses, [y, half width, half depth, set forward]
    const n = K.low ? 8 : 14, ring = ([y, a, b, f = 0]) => Array.from({ length: n }, (_, i) => { const t = i / n * Math.PI * 2; return [x + Math.cos(t) * a, y, z - f + Math.sin(t) * b]; });
    for (let k = 0; k < rows.length - 1; k++) { const lo = ring(rows[k]), hi = ring(rows[k + 1]); for (let i = 0; i < n; i++) { const j = (i + 1) % n, t = (i + 0.5) / n * Math.PI * 2; pen.quad(BRONZE, lo[i], lo[j], hi[j], hi[i], [Math.cos(t), (rows[k][1] - rows[k + 1][1]) / Math.max(0.05, rows[k + 1][0] - rows[k][0]), Math.sin(t)]); } }
  };
  pen.box('#cfcabd', x, 0, z, 2.2, 1.8, 0.14); pen.box('#403836', x, 0.14, z, 1.2, 0.85, 1.6); K.addSign('彭司勋', x, 1.2, z - 0.32, 0, -1, 0.3, { gap: 0.3, color: '#e8bf62', metal: 0.1 }); K.addSign('（1919-2018）', x, 0.86, z - 0.32, 0, -1, 0.15, { color: '#d9cfb8', metal: 0.1 });
  turn([[1.74, 0.36, 0.22], [1.95, 0.5, 0.27], [2.16, 0.58, 0.28], [2.32, 0.48, 0.25], [2.4, 0.22, 0.17], [2.48, 0.125, 0.13], [2.56, 0.125, 0.14, 0.02], [2.64, 0.165, 0.19, 0.05], [2.8, 0.195, 0.215, 0.03], [2.94, 0.18, 0.2, 0.01], [3.03, 0.1, 0.12]]);
  if (!K.low) { pen.box(BRONZE, x, 2.7, z - 0.25, 0.045, 0.06, 0.09); for (const s of [-1, 1]) { pen.box('#3d312b', x + s * 0.075, 2.78, z - 0.225, 0.075, 0.02, 0.022); pen.box(BRONZE, x + s * 0.2, 2.7, z - 0.01, 0.03, 0.07, 0.13); } } // nose, brows, ears
  { const RED = '#cf2d22'; pen.cyl(RED, x, 2.36, z, 0.22, 0.17, 10, 0.17); pen.beam(RED, [x - 0.02, 2.44, z - 0.22], [x - 0.07, 2.1, z - 0.31], 0.14); pen.beam(RED, [x - 0.07, 2.12, z - 0.31], [x - 0.13, 1.7, z - 0.33], 0.15); }
  K.addParapet('stoneWarm', LAWN_EDGE, 0, 0.12, 0.2);
  // clipped hedges at the foot of both wings
  for (const w of [[[-225.1, -459], [-225.1, -439]], [[-182.6, -458.6], [-188.9, -440]]]) K.addRibbon(hedge(K, 'green'), w, 0.8, 0, 0.55);
  // entrance in the back wall: doors behind a flat canopy
  const wall = -434.7, [[cx], W] = [RESEARCH_CENTERS.chemistry.wall.doors[0].at, 12], { t, gl, sh } = tint(K), DARK = '#2b2f33';
  glassFront(K, (u, v) => [cx - u, wall + 0.6 - v], { w: W, y0: 0.45, h: 3.15, head: 4.05, bays: 9, doors: [[0, 2]], sash: 2.25 });
  for (let k = 2; k >= 0; k--) { const x0 = cx - W / 2 - 1.8, x1 = cx + W / 2 + 1.6 - k * 0.36, z0 = wall - 3 + k * 0.36, z1 = k === 2 ? wall + 0.55 : wall, p = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]; K.addPrism('stoneWarm', p, k * 0.15, (k + 1) * 0.15, 'stoneWarm'); K.walk(p, (k + 1) * 0.15); }
  ramp(K, [cx - W / 2 - 1.8, wall - 1], [cx - W / 2 - 7.6, wall - 1], 1.4, 0.45);
  // a flat pane of glass on dark brackets, right under the first strip of windows
  gl.slab('#9fb4bd', K.rectPoly(cx, wall - 0.85, 15.6, 1.6, 0), 5.06, 5.1); for (let k = 0; k < 10; k++) { const x = cx - 7.4 + k * 14.8 / 9; t.beam(DARK, [x, 5, wall], [x, 5, wall - 1.5], 0.09); t.beam(DARK, [x, 4.7, wall], [x, 4.98, wall - 0.75], 0.07); } for (const z of [wall - 0.7, wall - 1.5]) t.beam('#8d979c', [cx - 7.7, 5.03, z], [cx + 7.7, 5.03, z], 0.05);
  // pale louvres in the blank top band over the entrance
  const y0 = 22.3, n = K.low ? 4 : 10; sh.box('#a4abb0', cx, y0, wall - 0.03, 30, 0.1, 2, 0); for (let k = 0; k < n; k++) sh.box('#cdd1d3', cx, y0 + 2 * k / n, wall - 0.12, 30, 0.12, K.low ? 0.24 : 0.1, 0);
}

// Curtain wall of the glass end: dark mullions, three rows of glass and an opaque pale row at the foot of each storey.
const towerGlass = (K) => K.facade('bioGlass', { bw: 1.35, fh: 4.31, lit: 0.45, warm: 0.3, fit: 1, relief: 0, at: [30, 20] }, (P) => {
  P.wall('#7ba3a2', 0, 60); P.cell((x, y, b, f) => {
    P.win(x, y, 64, 50, { c1: '#a6cbd2', c2: '#7aa6b5', mn: 1, tr: 0 }); if ((b * 3 + f * 5) % 7 === 0) { P.g.fillStyle = 'rgba(190,220,226,.3)'; P.g.fillRect(x + 2, y + 20, 60, 30); }
    P.band(x, y + 50, 64, 14, b % 3 ? '#bfdcdc' : '#c9e2e0'); for (const q of [P.g]) { q.fillStyle = '#2f3b40'; for (const v of [21, 36, 50, 63]) q.fillRect(x, y + v - 0.7, 64, 1.5); q.fillRect(x, y, 1.6, 64); q.fillRect(x + 62.4, y, 1.6, 64); }
  });
});
const lerp2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

// ---- 临床药学研究中心: the glass end of the west wing, its canopy, stacks and penthouse ----
function buildClinical(K, b) {
  const WHITE = lit(K, K.mat('research:white', '#f1f1ee', { roughness: 0.6 }));
  // outline of the south end of the west wing, walked from its west side round to the east one, `d` metres outside
  const W = [-377.8, -361.2], E = [-355.6, -356.6], up = [-375.77, -369.97], back = [-351.4, -361.6], line = [];
  const curve = (a, c, e, r) => { const n = K.low ? 4 : 8, l = Math.hypot(a[0] - c[0], a[1] - c[1]), m = Math.hypot(e[0] - c[0], e[1] - c[1]), p = [c[0] + (a[0] - c[0]) / l * r, c[1] + (a[1] - c[1]) / l * r], q = [c[0] + (e[0] - c[0]) / m * r, c[1] + (e[1] - c[1]) / m * r]; for (let i = 0; i <= n; i++) { const t = i / n, s = 1 - t; line.push([s * s * p[0] + 2 * s * t * c[0] + t * t * q[0], s * s * p[1] + 2 * s * t * c[1] + t * t * q[1]]); } };
  line.push(up); curve(up, W, E, 2.6); curve(W, E, back, 2.2); line.push(back);
  const mid = [-364, -368], out = (d) => { const p = K.offsetLine(line, d), q = K.offsetLine(line, -d), far = (r) => r.reduce((s, v) => s + Math.hypot(v[0] - mid[0], v[1] - mid[1]), 0); return far(p) > far(q) ? p : q; };
  const fh = 4.31, roof = fh * 6, skin = out(0.05), along = (q) => ((q[0] - W[0]) * (E[0] - W[0]) + (q[1] - W[1]) * (E[1] - W[1])) / Math.hypot(E[0] - W[0], E[1] - W[1]);
  // part of a line from its start in the west to `u` metres along the south front
  const upTo = (q, u) => { const r = []; for (let i = 0; i < q.length; i++) { const a = along(q[i]); if (i && a > u) { const b = along(q[i - 1]), t = (u - b) / (a - b); r.push(q[i - 1].map((c, k) => c + (q[i][k] - c) * t)); break; } r.push(q[i]); } return r; };
  const ribbon = (d, y0, y1, key = WHITE, u = 99) => { const a = upTo(out(d), u), r = upTo(skin, u).concat(a.slice().reverse()); K.addPrism(key, r, y0, y1, key); K.addCap(key, r, y0, true); };
  K.facadeLine(towerGlass(K), skin, fh, roof - 0.3, { back: true, hit: false });   const dx = E[0] - W[0], dz = E[1] - W[1], l = Math.hypot(dx, dz), ang = Math.atan2(dz, dx), on = (u, v) => [W[0] + dx / l * u - dz / l * v, W[1] + dz / l * u + dx / l * v];
  // The lower blade of the west wing runs on round the corner and ends on the south front, the upper one stops at the corner; a
  // short blade hangs under the end of the long one on every storey.
  for (let f = 2; f <= 6; f++) {
    const y = f * fh - 1.08; ribbon(0.75, y, y + 0.12, WHITE, l * 0.62);
    { const q = skin.slice(0, 2), o = out(0.75).slice(0, 2), r = [q[0], lerp2(q[0], q[1], 0.9), lerp2(o[0], o[1], 0.9), o[0]]; K.addPrism(WHITE, r, y + 0.8, y + 0.92, WHITE); K.addCap(WHITE, r, y + 0.8, true); }
    const [x, z] = on(l * 0.54, 0.4), r = K.rectPoly(x, z, l * 0.21, 0.75, ang); K.addPrism(WHITE, r, y - 0.7, y - 0.6, WHITE); K.addCap(WHITE, r, y - 0.7, true);
  }
  // entrance: rounded canopy on a round pier; steps and ramp in front of the glass doors
  const clad = (line, y0, y1) => { const c = K.cumLen(line), Q = K.buf('rw:panel#f6f6f3'); for (let i = 0; i < line.length - 1; i++) { const [a, b] = [line[i], line[i + 1]], m = (c[i + 1] - c[i]) || 1; Q.quadO([a[0], y0, a[1], c[i] / 4.8, y0 / 2.4], [b[0], y0, b[1], c[i + 1] / 4.8, y0 / 2.4], [b[0], y1, b[1], c[i + 1] / 4.8, y1 / 2.4], [a[0], y1, a[1], c[i] / 4.8, y1 / 2.4], (a[1] - b[1]) / m, 0, (b[0] - a[0]) / m); K.recWall(...a, ...b, y0, y1); } };
  { const a = out(0.3), r = skin.concat(a.slice().reverse()); clad([skin[0], ...a, skin.at(-1)], roof - 0.3, roof + 4); K.addCap(WHITE, r, roof + 4); K.addCap(WHITE, r, roof - 0.3, true); }
  // sides of the glass end, seen past the recessed strips
  { const a = out(0.4), B = K.buf(WHITE), into = (i) => line.at(i).map((c, k) => c * 2 - a.at(i)[k]); for (const [p, q, e] of [[skin[0], into(0), line[1]], [skin.at(-1), into(-1), line.at(-2)]]) for (const s of [1, -1]) B.quadO([p[0], fh, p[1], 0, 0], [q[0], fh, q[1], 0.1, 0], [q[0], roof, q[1], 0.1, 1], [p[0], roof, p[1], 0, 1], (p[0] - e[0]) * s, 0, (p[1] - e[1]) * s); }
  // lights that stand open in the photograph: hung at the top, on the glass end and in the west ribbon
  { const pen = tint(K), wl = Math.hypot(3.8, 16.4), wd = [3.8 / wl, -16.4 / wl], west = (s, v) => [W[0] + wd[0] * s + wd[1] * v, W[1] + wd[1] * s - wd[0] * v];
    for (const [at, u, v0, y, h] of [[west, 4.4, 0.06, 5.25, 0.95], [west, 10.6, -0.28, 6.1, 0.8], [west, 13.3, -0.28, 6.1, 0.8], [on, 4.6, 0.06, 22.5, 0.95]]) {
      const w = 0.6, P = (e, d, g) => { const [x, z] = at(u + e, v0 + d); return [x, g, z]; }, o = at(0, 0), m = at(0, 1), n = [m[0] - o[0], 0.4, m[1] - o[1]], d = h * 0.42, q = [P(-w, 0.02, y + h), P(w, 0.02, y + h), P(w, d, y + 0.08), P(-w, d, y + 0.08)];
      pen.gl.quad('#7d9ba3', ...q, n); pen.t.quad('#4c5a5e', ...q, n.map((c) => -c)); for (let i = 1; i < 4; i++) pen.t.beam('#2b3539', q[i], q[(i + 1) % 4], 0.06);
    } }
  const bow = (cu, cv, r, t0, t1, n = K.low ? 5 : 10) => Array.from({ length: n + 1 }, (_, i) => { const t = t0 + (t1 - t0) * i / n; return on(cu + Math.cos(t) * r, cv + Math.sin(t) * r); }), PI = Math.PI;
  { const edge = (e) => [on(0.4, -2.4), on(-0.8 + e, -2.4 + e), ...bow(2.6, -0.2, 3.4 - e, PI, PI / 2), ...bow(15, 2, 1.2 - e, PI / 2, 0, 5), on(16.2 - e, -0.02), on(1, -0.02)], a = edge(0), c = edge(0.09); K.addPrism(WHITE, a, 4.1, 4.17, WHITE); K.addCap(WHITE, a, 4.1, true); K.addWalls(WHITE, c, 4.17, 4.88); K.addPrism(WHITE, a, 4.88, 4.95, WHITE); K.addCap(WHITE, a, 4.88, true); }
  clad(bow(1.6, 0.1, 2.2, PI * 1.12, 0, K.low ? 8 : 16), 0, 4.1); clad([on(11.35, -0.02), on(11.35, 1.3), on(12.6, 1.3), on(12.6, -0.02)], 0, 4.1);
  glassFront(K, (u, v) => on(7.6 + u, v - 0.55), { w: 7.4, y0: 0.45, h: 3.3, head: 4.05, bays: 4, doors: [[0, 3]], sash: 2.35 });
  for (let k = 2; k >= 0; k--) { const e = k * 0.36, r = [on(3.4, k === 2 ? -0.5 : 0), ...bow(4.4 + 0.2, 1.4, 1.7 - e, PI, PI / 2, 5), on(13, 3.1 - e), on(13, k === 2 ? -0.5 : 0)]; K.addPrism('stoneWarm', r, k * 0.15, (k + 1) * 0.15, 'stoneWarm'); K.walk(r, (k + 1) * 0.15); }
  ramp(K, on(13, 1.2), on(18.6, 1.2), 1.5, 0.45, true);
  // roof: penthouse at the east end, a row of steel stacks along the north edge
  K.addBox(WHITE, -305, roof, -381, 9, 8, 7, 0, 'roof:light'); for (let k = 0; k < 8; k++) { const x = -366 + k * 7.2; K.addCyl('trim:grey', x, roof, -385, 0.42, 6.2, K.low ? 7 : 12); K.addCyl('trim:grey', x, roof + 6.4, -385, 0.62, 0.35, K.low ? 7 : 12); }
  b.h = Math.max(b.h, roof + 7);
}

// ---- 科研楼 B (t26): long floors of glass, grey and white bands between three solid towers ----
export function raiseBlockB(K, b) {
  const x0 = -271, x1 = -190.4, z0 = -386.5, z1 = -366.4, fh = 4, H = 24, p = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  const w = K.ribbonWall(p, 0, 6, { closed: true, fh, sill: 1.2, head: 1.05, band: 1.2, ground: 'glass', panel: '#e9ebea', bw: 1.3, blank: [6, 7], blankColor: '#7f858a', glass: ['#4a5c66', '#7f96a0'], mull: '#4b545a', under: ['#a6abaf', 1.15], slit: 0.8, blade: 0.4, lip: 0.25, transom: 0.74, lit: 0.34, roofY: H });
  K.addCap(K.roofKit.skinKey('roof:slab'), w.line, H); K.roofKit(w.line, H, { type: 'research', skin: 'roof:slab' });
  const tower = (a, c, d, e, h) => { const r = [[a, d], [c, d], [c, e], [a, e]]; K.addWalls('white', r, 0, h); K.addCap('roof:light', r, h - 0.6); K.addWalls('white', K.insetPoly(r, 0.35), h - 0.6, h, undefined, true); K.addCap('white', r, h, false, [K.insetPoly(r, 0.35)]); };
  tower(x0 - 0.6, x0 + 9.4, z0 - 0.6, z0 + 8.4, H + 3.8); tower(x0 - 0.6, x0 + 9.4, z1 - 7.6, z1 + 1.4, H + 3.8); tower(x1 - 11, x1 + 0.6, z1 - 7.6, z1 + 1.4, H + 3.8);
  for (const u of [2.6, 6.2]) K.addBox(libPane(K), x0 + u, 0.8, z1 + 1.42, 1.5, 0.08, H + 1.6, 0); // two full-height slots
  { const n = K.low ? 8 : 16, arc = Array.from({ length: n + 1 }, (_, i) => { const t = Math.PI * (0.5 + i / n); return [x0 - 1 + Math.cos(t) * 7, -370 + Math.sin(t) * 7]; }); K.addPrism('concrete', arc, 0.02, 0.06, 'dark'); K.addRibbon('white', arc, 0.3, 0, 1.1); for (let i = 0; i < n; i++) K.recWall(...arc[i], ...arc[i + 1], 0, 1.1); } // ramp down to the basement
  // low landings before the doors, and rough gravel along the foot of the south front where there are none
  for (const [a, c, d] of [[-268.8, -263, 2.6], [-256.7, -255.1, 2.4], [-254.3, -247, 3]]) for (const [y, e] of [[0.3, 0], [0.15, 0.36]]) { const s = a > -260 ? z1 : z1 + 1.4, r = [[a, s], [c, s], [c, s + d - 0.36 + e], [a, s + d - 0.36 + e]]; K.addPrism('stoneWarm', r, 0, y, 'stoneWarm'); K.walk(r, y); }
  const bed = pebbles(K), rnd = K.mulberry(5209); for (const [a, c, z, w] of GRAVEL) { K.buf(bed).quadO(...[[a, z], [c, z], [c, z + w], [a, z + w]].map(([x, v]) => [x, 0.03, v, x / 2.4, v / 2.4]), 0, 1, 0); if (!K.low) for (let k = 0, n = (c - a) * 1.6; k < n; k++) pebble(K, rnd, a + rnd() * (c - a), z + 0.15 + rnd() * (w - 0.3), 0.08 + rnd() * 0.1, 0.03, bed); }
  K.noBikes(FRONT_B);
  b.h = H + 3.8;
}

// The cladding is close to white in every photograph, also in the shade: it takes the sky light of a facade.
export const finishResearch = (K, b) => { for (const k of ['rw:panel#f6f6f3', 'rw:ground#f6f6f3']) if (K.MAT[k]) lit(K, k); (b.extra.researchId === 'clinical' ? buildClinical : buildCourt)(K, b); }; // called at the end of buildResearchCenter()

// ---- roofs of 安评中心 and 库房 (t26) ----
export function buildLabRoofs(K) {
  const H = 16, silver = 'trim:grey', blue = 'roof:metalBlue', duct = (pts, w) => { for (let i = 0; i < pts.length - 1; i++) { const [a, b] = [pts[i], pts[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]); K.addBox(silver, (a[0] + b[0]) / 2, H + 0.35, (a[1] + b[1]) / 2, L + w, w, 0.7, Math.atan2(b[1] - a[1], b[0] - a[0]), silver); } };
  // six filter boxes along the north edge; each duct runs south, east and back north to the head box
  [[-234.5, 1.1], [-231.8, 1.1], [-229.3, 1], [-225, 3.4], [-220.6, 2], [-217, 1.9]].forEach(([x, w], k) => {
    K.addBox(silver, x, H + 0.1, -338, w, 2.6, 1.5, 0, silver); K.addBox(blue, x, H + 1.6, -338, w - 0.15, 2.4, 0.12, 0, blue); const z = -327.4 - k * 1.55, e = -207.8 - k * 1.25; duct([[x, -336.6], [x, z], [e, z], [e, -340]], k === 3 ? 1.1 : 0.75);
  });
  K.addBox('dark', -211, H + 0.1, -340.6, 9, 1.8, 1.2, 0, 'dark');
  // 库房: a glazed barrel vault along the yard side and a planted roof beside it
  const h = 8, x0 = -297.5, x1 = -288.5, z0 = -463.5, z1 = -425.5, n = K.low ? 6 : 10, arc = (i) => { const t = Math.PI * i / n; return [(x0 + x1) / 2 - Math.cos(t) * (x1 - x0) / 2, h + 0.1 + Math.sin(t) * 3.4]; }, B = K.buf('glassClear');
  for (let i = 0; i < n; i++) { const [a, ya] = arc(i), [b, yb] = arc(i + 1), l = Math.hypot(b - a, yb - ya); B.quadO([a, ya, z0, 0, 0], [a, ya, z1, 1, 0], [b, yb, z1, 1, 1], [b, yb, z0, 0, 1], -(yb - ya) / l, (b - a) / l, 0); if (!(i % 2)) K.addBeam('metal', [a, ya, z0], [a, ya, z1], 0.08); }
  for (let z = z0; z <= z1 + 0.1; z += K.low ? 9.5 : 3.8) for (let i = 0; i < n; i++) { const [a, ya] = arc(i), [b, yb] = arc(i + 1); K.addBeam('metal', [a, ya, z], [b, yb, z], 0.11); }
  const bed = [[-286.5, -461], [-271.5, -461], [-271.5, -436], [-286.5, -436]]; K.addPrism('concrete', bed, h, h + 0.35, 'garden'); for (let k = 0; k < 5; k++) for (const x of [-284.6, -273.4]) K.addBox('white', x, h + 0.35, -458 + k * 4.6, 0.8, 0.8, 0.8, 0, 'white');
  K.addCap('concrete', [[-286.5, -435], [-271.5, -435], [-271.5, -426], [-286.5, -426]], h + 0.1);
}
