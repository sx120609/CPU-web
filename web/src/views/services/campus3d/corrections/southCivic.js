// 行政楼 and 会议中心 (大礼堂), after the aerial photographs u01 (from the north-east) and t05 (from the south).
// Not photographed, and kept plain: the south face of 行政楼, the west side of 会议中心.
import { tint, panels, slab, box4 } from './southKit.js';

const FIN = '#f8f5f0', SLATE = '#a3a8ba', GREY = '#a5a5aa';
export const southGlass = (K) => K.facade('southGlass', { bw: 1.6, fh: 4.4, lit: 0.45, warm: 0.5, fit: 1, relief: 0, at: [2, 30] }, ({ g, wall, cell, win }) => {
  wall('#4b545b', 0, 100);
  cell((x, y) => { win(x + 3, y + 1, 59, 62, { c1: '#1f272d', c2: '#46545e', tr: 0.55 }); g.fillStyle = '#66717a'; g.fillRect(x, y, 3, 64); g.fillStyle = 'rgba(120,132,140,.55)'; g.fillRect(x, y, 64, 1.5); });
});

// A glazed opening in a wall from p to q (the outside on the left): glass, the shade under its head and on one side, a light
// frame and `n` panes. Painted parts only, so it costs no draw call.
export function framedGlass(K, p, q, y0, y1, { n = 1, w = 0.08, rail = 0, frame = '#c9cdd0' } = {}) {
  const { t } = tint(K), dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, N = [uz, 0, -ux], at = (s, v) => [p[0] + ux * s + uz * v, p[1] + uz * s - ux * v];
  const flat = (c, s0, s1, a, b, v) => { const [x, z] = at(s0, v), [e, f] = at(s1, v); t.quad(c, [x, a, z], [e, a, f], [e, b, f], [x, b, z], N); };
  K.facadeLine(southGlass(K), [at(0, 0.04), at(L, 0.04)], y0, y1, { hit: false });
  if (!K.low) { flat('#14181c', 0, L, y1 - w - 0.13, y1, 0.055); flat('#14181c', 0, w + 0.1, y0, y1, 0.055); }
  flat(frame, 0, L, y1 - w, y1, 0.08); flat(frame, 0, L, y0, y0 + w, 0.08); for (const s of [0, L - w]) flat(frame, s, s + w, y0 + w, y1 - w, 0.08);
  for (let i = 1; i < n; i++) flat(frame, L * i / n - 0.03, L * i / n + 0.03, y0 + w, y1 - w, 0.075);
  if (rail) flat(frame, w, L - w, rail - 0.03, rail + 0.03, 0.075);
}

// ---- 行政楼: eight storeys behind a white grid of fins and floor bands, one metre deep ----
const F = 3.65, ROOF = 8 * F, X0 = -540, X1 = -459, PITCH = (X1 - X0 - 0.45) / 10;
export function raiseAdmin(K, b) {
  const { t, sh } = tint(K), low = K.low, lineX = (i) => X1 - 0.225 - i * PITCH; // bay lines counted from the east
  const win = K.facade('southOffice', { bw: 4, fh: F, lit: 0.28, room: 1, warm: 0.3, at: [40, 58] }, ({ g, wall, cell, win: pane, band }) => {
    wall('#c9c5bf', 0, 500);
    cell((x, y) => { band(x + 7, y + 44, 50, 20, '#dcd8d2'); pane(x + 7, y + 6, 50, 38, { c1: '#1b2027', c2: '#3d4752', mull: '#59616a', mn: 2, tr: 0.72 }); g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(x, y, 64, 6); });
  });
  const N = 88, S = 102, core = box4(X0 + 0.02, X1 - 0.02, N, S);
  // walls: slate ends in slabs of about 1.1 x 0.7 m (their size is not legible in the photographs), windows or grey panels behind the grid
  const slate = slab(K, 'south:slate', SLATE, 1);
  for (const x of [X0 + 0.02, X1 - 0.02]) { const e = [[x, N - (x < -500 ? 0 : 0.6)], [x, S + 0.6]]; K.recWall(...e[0], ...e[1], 0, ROOF); const V = (z, y) => [x, y, z, (z - e[0][1]) / 4, y / 4]; K.buf(slate).quadO(V(e[0][1], 0), V(e[1][1], 0), V(e[1][1], ROOF + 0.4), V(e[0][1], ROOF + 0.4), x < -500 ? -1 : 1, 0, 0); }
  const strip = (col, xa, xb, y0, y1, z = N) => sh.quad(col, [xa, y0, z], [xb, y0, z], [xb, y1, z], [xa, y1, z], [0, 0, -1]), glass = southGlass(K);
  // the open part of a grey bay: framed glass over a pale breast wall on every floor
  const slot = (xa, xb) => { for (let k = 0; k < 8; k++) { strip('#cfcbc5', xa, xb, k * F, k * F + 1.05); K.facadeLine(glass, [[xa, N], [xb, N]], k * F + 1.05, (k + 1) * F, { hit: false }); } };
  K.recWall(X0, N, X1, N, 0, ROOF);
  for (const [i, j] of [[3, 7], [8, 10]]) K.facadeLine(win, [[lineX(j), N], [lineX(i), N]], 0, ROOF, { hit: false });
  for (const i of [0, 1, 2, 7]) {
    const a = lineX(i), c = lineX(i + 1), cut = i === 0 ? a - 1.9 : i === 1 ? a - 4.4 : c + 1.5;
    if (i === 1) { slot(cut, a); strip(GREY, c, cut, 0, ROOF); } else { strip(GREY, cut, a, 0, ROOF); slot(c, cut); }
  }
  K.facadeLine(win, [[lineX(0), S], [lineX(10), S]], 0, ROOF);
  // the grid
  const fin = (x, z, y1, y0 = 0, w = 0.45) => sh.box(FIN, x, y0, z, w, 1.02, y1 - y0, 0), top = ROOF + 3.7;
  for (let i = 0; i <= 10; i++) { fin(lineX(i), N - 0.5, top); fin(lineX(i), S + 0.5, ROOF + 0.3); }
  for (const i of [3, 4, 5, 6, 8, 9]) fin(lineX(i) - PITCH / 2, N - 0.46, ROOF, 0, 0.4);
  for (let i = 0; i < 10; i++) fin(lineX(i) - PITCH / 2, S + 0.46, ROOF, 0, 0.4);
  for (let k = 0; k <= 8; k++) {
    const y = k ? k * F - 0.25 : 0, h = k ? 0.5 : 0.3;
    sh.slab(FIN, box4(X0, X1, S, S + 0.9), y, y + h);
    // the two top storeys of the grey bays are one tall panel each
    for (const [i, j] of k === 7 ? [[0, 1], [3, 7], [8, 10]] : [[0, 10]]) sh.slab(FIN, box4(lineX(j), i ? lineX(i) : X1, N - 0.9, N), y, y + h);
  }
  // roof: open crown to the north, a grey screen with a white beam along the south, frames between them over the west
  K.addCap('roof:dark', core, ROOF); t.walls(GREY, core, ROOF, ROOF + 0.4);
  const zs = S - 0.3, y = top - 0.45;
  t.box(GREY, (X0 + X1) / 2, ROOF, zs, X1 - X0 - 0.4, 0.3, 3.4, 0); sh.box(FIN, (X0 + X1) / 2, top - 0.4, zs, X1 - X0, 0.6, 0.5, 0);
  for (const [z, x1] of [[93.3, -491], [97.6, -491]]) sh.box(FIN, (X0 + x1) / 2, y, z, x1 - X0, 0.4, 0.45, 0);
  for (let i = 4; i <= 10; i++) { sh.beam(FIN, [lineX(i), y + 0.2, N], [lineX(i), y + 0.2, zs], 0.4); if (i % 2 === 0) for (const z of [93.3, 97.6]) sh.box(FIN, lineX(i), ROOF, z, 0.4, 0.4, 3.3, 0); }
  t.box('#e9e8e4', -494, ROOF, 98, 6, 7, 3.2, 0); t.box('#4c5057', -503, ROOF, 92, 5, 3.4, 2.4, 0);
  t.box('#585c63', -474.5, ROOF, 95.5, 22, 8.5, 1.5, 0); if (!low) for (const x of [-512, -518, -526]) t.box('#8f9498', x, ROOF, 95.6, 3.4, 2.2, 1.7, 0);
  // entrance on the plaza side, east of the glass court shared with 会议中心
  const dx = -474; sh.slab(FIN, box4(dx - 9, dx + 9, S + 0.9, S + 6.5), 4.2, 4.75);
  for (const s of [-7.6, 7.6]) sh.box(FIN, dx + s, 0, S + 5.7, 0.7, 0.7, 4.2, 0);
  K.facadeLine(southGlass(K), [[dx + 6, S + 0.95], [dx - 6, S + 0.95]], 0.1, 4.2);
  b.h = top;
}

// ---- 会议中心: a low mass of pale stone whose corner opens into a portal ----
const A = [-456.5, 190], B = [-446.9, 184], TIP = [-441.7, 180], C = [-456, 167.5];
export const hallRing = (curve) => [[-532, 114], [-485, 113.3], [-485, 167.6], C, TIP, B, A,
  ...curve([[-458, 190.6], [-466, 193.4], [-478.7, 194], [-491.7, 192], [-504.6, 188], [-515.5, 182], [-523, 174.5], [-529, 164], [-535.5, 150], [-536.5, 139], [-535.5, 129], [-532, 114]], 3).slice(1, -1)];
const HALL = box4(-528.5, -499.5, 121, 149), COURT = [[-528, 103], [-491, 103], [-491, 113.4], [-528, 113.9]];

export function raiseConference(K, b) {
  const { t } = tint(K), P = b.p, H = 12.5, R = 11.8, SILL = 9.2, glass = southGlass(K);
  const stone = panels(K, 'south:stone', { colour: '#ebeae6', joint: '#bcbbb7', w: 1.25, h: 0.62, shade: 4, stain: 0.05 });
  const along = (p, q, d) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [p[0] + (q[0] - p[0]) * d / l, p[1] + (q[1] - p[1]) * d / l]; };
  // The portal: opening A-B to the lawn, D-E to the plaza, a solid corner between them, and a glass room set back in the west.
  const D = along(TIP, C, 5.6), E = along(TIP, C, 14.8), l = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / l, (B[1] - A[1]) / l], n = [u[1], -u[0]];
  const G = [A[0] + n[0] * 3, A[1] + n[1] * 3], Q = [G[0] + u[0] * 7.4, G[1] + u[1] * 7.4];
  const wall = (p, q, y0, y1, key = stone) => { const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz), w = len / 4; K.recWall(...p, ...q, y0, y1); K.buf(key).quadO([p[0], y0, p[1], 0, y0 / 4], [q[0], y0, q[1], w, y0 / 4], [q[0], y1, q[1], w, y1 / 4], [p[0], y1, p[1], 0, y1 / 4], dz, 0, -dx); };
  const i0 = P.indexOf(C), ring = P.length, a0 = P.indexOf(A);
  const EAST_Z = 155.5;
  // Walking the ring, the outside is on the left.
  for (let i = 0; i < ring; i++) {
    const p = P[i], q = P[(i + 1) % ring]; if (i >= i0 && i < a0) continue;
    if (i === 1) { K.facadeLine(glass, [[p[0], p[1]], [p[0], EAST_Z]], 0, R + 0.3); wall([p[0], EAST_Z], q, 0, H); continue; }
    wall(p, q, 0, H);
  }
  wall(C, E, 0, H); wall(E, D, SILL, H); wall(D, TIP, 0, H); wall(TIP, B, 0, H); wall(B, A, SILL, H);
  wall(B, D, 0, SILL); wall(G, A, 0, SILL); // the reveals
  K.facadeLine(glass, [E, Q], 0.35, SILL); K.facadeLine(glass, [Q, G], 0.35, SILL);
  for (const [p, q] of [[E, Q], [Q, G]]) wall(p, q, 0, 0.35);
  t.box('#eceae6', Q[0], 0, Q[1], 0.45, 0.45, SILL, Math.atan2(u[1], u[0]));
  t.on('#d3d1cc', (key) => K.addCap(key, [E, D, B, A, G, Q], SILL, true));
  // roof and parapet
  const inner = K.insetPoly(P, 0.4);
  K.addCap('roof:dark', P, R); K.addWalls(stone, inner, R, H, undefined, true); t.on('#d8d7d2', (key) => K.addCap(key, P, H, false, [inner]));
  // plaza side: glazing under a thin projecting edge, white fins in front of it
  const x = -485, z0 = 113.3;
  t.slab('#e8e6e1', box4(x, x + 1.35, z0, EAST_Z), R + 0.3, H + 0.02);
  for (let k = 0; k < 12; k++) t.box('#e8e6e1', x + 0.6, 0, z0 + 0.6 + k * (EAST_Z - z0 - 1.2) / 11, 1.2, 0.35, R + 0.3, 0);
  K.recWall(x + 1.2, z0, x + 1.2, EAST_Z, 0, 3);
  const pane = (c, d, y, w, h, n = 2) => framedGlass(K, [c[0] - d[0] * w / 2, c[1] - d[1] * w / 2], [c[0] + d[0] * w / 2, c[1] + d[1] * w / 2], y, y + h, { n });
  for (const y of [2.2, 7]) for (const z of [158.6, 163.2]) pane([x, z], [0, 1], y, 1.8, 1.8);
  // north face of the stone block: blank, with a low dark slot
  pane([-471, 167.55], [1, -0.003], 0.05, 21, 2.5, 14);
  // west and south: single windows of the same size (not photographed)
  const back = P.slice(a0 + 2).concat([P[0]]), cum = K.cumLen(back), L = cum[cum.length - 1];
  for (let s = 26; s < L - 3; s += 4.6) { const q = K.sampleAt(back, cum, s); for (const y of [2.2, 7]) pane([q.x + q.dz * 0.05, q.z - q.dx * 0.05], [q.dx, q.dz], y, 1.8, 1.8); }
  // great hall, stair core, plant yard
  K.addWalls(stone, HALL, R, 18); K.addCap('roof:light', HALL, 17.6); K.addParapet(stone, HALL, 17.6, 0.7, 0.4);
  const core = box4(-492, -479, 171, 188); t.walls('#e4e2dd', core, R, R + 4.5); K.addCap('roof:light', core, R + 4.2); K.addParapet('trim:white', core, R + 4.2, 0.6, 0.35);
  const yard = box4(-524, -500, 154, 167); t.walls('#d3d1cc', yard, R, R + 1.1); K.addCap('roof:mid', yard, R + 0.9);
  t.box('#8f9498', -471, R, 178, 4, 2.4, 1.8, 0.1); t.box('#8f9498', -495, R, 160, 5, 2.4, 1.6, 0); t.box('#b9bcbb', -490, R, 121, 3, 3, 1.4, 0);
  // the glass court shared with 行政楼
  K.addWalls('f:glass', COURT, 0, 9.2); K.addPrism('glass:roof', COURT, 9.2, 9.5); K.addWalls('trim:white', COURT, 9.5, 10);
  for (let bx = -526; bx < -491; bx += 3.7) K.addBeam('white', [bx, 9.55, 103], [bx, 9.55, 113.4], 0.16);
  b.h = 18.7;
  b.parts = [[...P.slice(0, i0 + 1), E, Q, G, ...P.slice(a0)], [B, TIP, D], COURT];
}
