// Pool, canteens and the building site of the activity centre.
// 游泳馆: the school's aerial photograph (north and west faces); the south and east faces are plain, no picture shows them.
// 二食堂 roof and east side, hoarding and huts: the drone plan of July 2026 for the passage beside the site. Outlines:
// satellite measurement 2026-12. Four storeys of the canteens, stair, scaffolding and slab levels are estimates.
import { frame, wallMat } from './eastKit.js';
import { ACTIVITY_CENTER } from '../constructionSites.js';
import { NATATORIUM } from '../placeMetadata.js';

const canvas = (K, w, h, fn) => { const c = K.mkCanvas(w, h); fn(c.getContext('2d'), K.mulberry(w * 3 + h)); return K.canvasTex(c); };
// frame along the edge a -> b of a building, u from a, looking at it from outside
const along = (K, a, b) => frame(K, a[0], a[1], Math.atan2(b[1] - a[1], b[0] - a[0]));

// A white strip standing out from a wall, given by the two ends of its cross sections [u, y, u, y]; both edges are closed.
function strip(F, key, rows, v0, v1) {
  for (let i = 0; i < rows.length - 1; i++) {
    const [a, b, c, d] = rows[i], [e, f, g, h] = rows[i + 1];
    F.quad(key, [a, v1, b, 0, 0], [c, v1, d, 0, 1], [g, v1, h, 1, 1], [e, v1, f, 1, 0], [0, 1, 0]);
    for (const [p, q, r, s, k] of [[a, b, e, f, 1], [c, d, g, h, -1]]) { const n = [(s - q), 0, -(r - p)], l = Math.hypot(n[0], n[2]); if (l > 0.01) F.quad(key, [p, v0, q, 0, 0], [r, v0, s, 1, 0], [r, v1, s, 1, 0.1], [p, v1, q, 0, 0.1], [n[0] * k * side(rows), 0, n[2] * k * side(rows)]); }
  }
}
// which hand the first edge lies on
const side = (rows) => { const [a, b, c, d] = rows[0], e = rows[1], x = e[0] - a, y = e[1] - b; return x * (d - b) - y * (c - a) > 0 ? 1 : -1; };

export function natatorium(K, b) {
  const P = b.p, H = NATATORIUM.height, h = H - 1.1, [NW, NE, SE, SW] = P, W = 'dorm:frame', low = K.low, glass = 'f:ribbonGlass';
  wallMat(K, W, '#e9e6dd', { roughness: 0.8 });
  wallMat(K, 'pool:louvre', '#ffffff', { roughness: 0.55, map: canvas(K, 64, 128, (g) => { g.fillStyle = '#25282a'; g.fillRect(0, 0, 64, 128); for (let y = 0; y < 128; y += 16) { g.fillStyle = '#5b5e60'; g.fillRect(0, y, 64, 9); g.fillStyle = '#75787a'; g.fillRect(0, y, 64, 2); } g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 0, 2, 128); }) });
  K.mat('pool:cells', '#ffffff', { roughness: 0.35, metalness: 0.1, map: canvas(K, 128, 128, (g) => { g.fillStyle = '#4a4f57'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#31353b'; for (let i = 0; i < 128; i += 32) { g.fillRect(i, 0, 2, 128); g.fillRect(0, i * 2, 128, 3); } }) });
  for (let i = 0; i < 4; i++) { const a = P[i], c = P[(i + 1) % 4]; K.recWall(a[0], a[1], c[0], c[1], 0, H); }
  const w = along(K, NW, SW), n = along(K, NE, NW), s = along(K, SW, SE), e = along(K, SE, NE), len = (a, c) => Math.hypot(c[0] - a[0], c[1] - a[1]);
  const Lw = len(NW, SW), Ln = len(NE, NW), Ls = len(SW, SE), Le = len(SE, NE), G = 3.5, B = 6.3, T = 11.2; // glass, white band, louvres, fascia
  K.addWalls(W, K.insetPoly(P, -0.12), 0, 0.7);
  const louvre = (F, u0, u1, d) => F.quad('pool:louvre', [u0, 0.05, B, u0 / 2, 0], [u1 - d, 0.05, B, (u1 - d) / 2, 0], [u1, 0.05, T, u1 / 2, 1.4], [u0, 0.05, T, u0 / 2, 1.4], [0, 1, 0]);
  // north: glass below, white band, louvres over the whole length, white fascia
  n.box(W, 0, Ln, 0, 0.3, T, H, 'fd'); louvre(n, 0, Ln, 0); n.box(W, 0, Ln, 0, 0.3, G, B, 'fdt'); n.line(glass, 0, Ln, 0.02, 0.7, G);
  // its portal, 26 m wide, legs leaning and rounded into the lintel
  const arc = (cx, cy, r, a0, a1, m) => Array.from({ length: m + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / m; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
  const cut = low ? 3 : 6, portal = [[13.6, 0, 15.1, 0], [15.1, 6.1, 16.4, 5]], round = arc(37.4, 4.4, 2.4, Math.PI / 2, 0.25, cut), inner = arc(37.1, 3.4, 1.6, Math.PI / 2, 0.25, cut);
  portal.push([15.9, 6.8, 17.1, 5]); round.forEach((q, i) => portal.push([q[0], q[1], inner[i][0], inner[i][1]])); portal.push([42.4, 0, 40.6, 0]);
  strip(n, W, portal, 0, 2.2); n.line(glass, 16.4, 38.6, 0.32, 0.1, 5.1); n.box(W, 16.8, 37.5, 0.1, 2.2, 4.98, 5, 'd');
  for (let u = 19.5; u < 38 && !low; u += 3.1) n.box('trim:dark', u - 0.06, u + 0.06, 0.32, 0.45, 0.1, 5, 'flr');
  // west: louvres on the northern part, cut on the slant; two folded ribbons run down from the fascia; bands to the south end
  w.box(W, 0, Lw, 0, 0.3, T, H, 'fd'); louvre(w, 0, 16.9, 6.6); w.box(W, 0, 13, 0, 0.3, G, B, 'fdt'); w.line(glass, 0, 13, 0.02, 0.7, G); w.line(glass, 13, Lw, 0.02, 0.7, T);
  const V = 0.75, bend = (x0, x1, x2, y, m) => Array.from({ length: m + 1 }, (_, i) => { const t = i / m, q = 1 - t, k = 0.62; return [q * q * x0 + 2 * q * t * x1 + t * t * x2, q * q * (y * k) + 2 * q * t * y + t * t * y]; });
  strip(w, W, [[10.6, 0, 19.3, 0], [18.6, T + 0.05, 27.9, T + 0.05]], 0, V); // main ribbon, two dark grooves in it
  strip(w, W, [[10.2, B - 0.02, 15.6, B - 0.02], [16.9, T + 0.02, 19, T + 0.02]], 0, 0.3); // the white band turns up along the cut of the louvres
  strip(w, 'trim:dark', [[13.2, 0.4, 13.75, 0.4], [21.6, 12.8, 22.15, 12.8]], V - 0.02, V + 0.02); w.box(W, 18.4, 28, 0.3, V, T, H, 'flrd');
  const ribbon = (foot, foot1, knee, yTop, yLow, end, flare) => { // from the ground up and round into a horizontal band
    const o = bend(foot + (knee - foot) * 0.62, knee, knee + 4.2, yTop, cut), q = bend(foot1 + (knee - foot) * 0.62, knee + foot1 - foot - 0.4, knee + foot1 - foot + 3.2, yLow, cut), rows = [[foot, 0, foot1, 0]];
    o.forEach((a, i) => rows.push([a[0], a[1], q[i][0], q[i][1]])); if (flare) rows.push([end - 9, yTop, end - 9, yLow], [end, yTop + flare, end, yLow - flare * 0.4]); else rows.push([end, yTop, end, yLow]); return rows;
  };
  strip(w, W, ribbon(20.2, 23.2, 28.6, 10.45, 8.8, Lw, 0), 0, V); strip(w, W, ribbon(24.4, 29.4, 32.6, 6.5, 4, Lw + 0.6, 0.7), 0, V + 0.35);
  w.box(W, Lw, Lw + 0.6, 0, V + 0.35, 3.72, 7.2, 'rtd');
  for (const u of [44, 56]) strip(w, W, [[u, 0, u + 1.6, 0], [u + 2.4, 4.1, u + 4, 4.1]], 0, V);
  // south and east: plain white, a strip of windows at the ground
  for (const [F, L] of [[s, Ls], [e, Le]]) { F.box(W, 0, L, 0, 0.3, T, H, 'fd'); F.quad(W, [0, 0.02, G, 0, 0], [L, 0.02, G, 1, 0], [L, 0.02, T, 1, 1], [0, 0.02, T, 0, 1], [0, 1, 0]); F.line(glass, 0, L, 0.02, 0.7, G); if (!low) for (let u = 0; u < L; u += 9) F.box('trim:dark', u - 0.04, u + 0.04, 0.02, 0.04, G, T, 'f'); }
  for (const [p, c, d, q] of [[n, Ln, w, 1], [w, Lw, s, 1], [s, Ls, e, 1], [e, Le, n, 1]]) p.box(W, c, c + 0.3 * q, 0, 0.3, T, H, 'fr'); // corners of the fascia
  // roof: collectors over the hall, a lattice of white beams along the west side
  K.addCap('roof:light', P, h); K.addCap(W, K.insetPoly(P, -0.3), H, false, [K.insetPoly(P, 0.5)]); K.addWalls(W, K.insetPoly(P, 0.5), h, H, undefined, true);
  const strips = low ? 3 : 6, x0 = 13.5, wide = (Ln - 3 - x0) / strips;
  for (let j = 0; j < strips; j++) { const v = -(x0 + j * wide), y = h + 0.35; w.quad('pool:cells', [4, v, y, 0, 0], [Lw - 6, v, y, 16, 0], [Lw - 6, v - wide + 0.6, y, 16, 2], [4, v - wide + 0.6, y, 0, 2], [0, 0, 1]); if (!low) w.box('pool:cells', 4, Lw - 6, v - 0.1, v, h, y, 'f'); }
  w.box(W, 1, Lw - 1, -11.6, -11, h, H - 0.15, 'fbt'); w.box('trim:dark', 1, Lw - 1, -10.6, -2, h + 0.02, h + 0.05, 't');
  for (let u = 6; u < Lw - 2; u += low ? 11 : 5.5) w.box(W, u - 0.25, u + 0.25, -11, -0.5, h + 0.3, H - 0.15, 'lrt');
  for (let v = -14; v > -Ln + 4; v -= low ? 12 : 6) w.box(W, Lw - 5.2, Lw - 0.6, v - 0.25, v + 0.25, h + 0.3, H - 0.15, 'fbt');
  // Two bent canopies on the forecourt, lying along the front (camera fitted to the aerial photograph, +-1 m): a pair of flat
  // slabs each, on thin leaning legs in the east; in the west they fold down to the ground.
  const Y = 2.9, t = 0.2, bent = (u0, u1, foot, v0, v1) => { // flat from u0 to u1, down to the ground at `foot`
    n.box(W, u0, u1, v0, v1, Y - t, Y, 'fbltd'); const q = foot - u1, l = Math.hypot(q, Y), k = t * l / Y, c = u1 - Math.min(0.12, t * q / (l + Y)); // k: thickness along the ground, c: inner corner
    n.quad(W, [u1, v0, Y, 0, 0], [u1, v1, Y, 1, 0], [foot, v1, 0, 1, 1], [foot, v0, 0, 0, 1], [Y / l, 0, q / l]); n.quad(W, [c, v0, Y - t, 0, 0], [c, v1, Y - t, 1, 0], [foot - k, v1, 0, 1, 1], [foot - k, v0, 0, 0, 1], [-Y / l, 0, -q / l]);
    for (const [v, s] of [[v0, -1], [v1, 1]]) n.quad(W, [c, v, Y - t, 0, 0], [u1, v, Y, 0.1, 0], [foot, v, 0, 0.1, 1], [foot - k, v, 0, 0, 1], [0, s, 0]);
    n.hit(u1 + q * 0.45, foot, v0, v1, 0, Y * 0.6);
  }, leg = (u, v, du, dv = 0) => { const a = n.at(u, v), b = n.at(u + du, v + dv); K.addBeam(W, [a[0], 0, a[1]], [b[0], Y - t + 0.02, b[1]], 0.17); K.recWall(a[0] - 0.1, a[1], a[0] + 0.1, a[1], 0, 1.8); };
  n.box(W, 16, 21.4, 9.5, 10.9, Y - t, Y, 'fblrtd'); bent(15.2, 21.9, 22.3, 7.6, 9); leg(14.7, 10.7, 1.7); leg(15.2, 9.6, 1.2); leg(21.6, 10.7, -0.7); leg(20.2, 9.7, 0.1); leg(21.2, 9.3, -0.5); n.box(W, 22.3, 24, 7.6, 7.95, 0, 0.35, 'fbrt'); n.hit(22.3, 24, 7.6, 7.95, 0, 0.35);
  bent(33.9, 38.2, 41.3, 9.5, 10.9); bent(32.8, 39.4, 41.9, 7.1, 8.6); leg(34.8, 10.7, -0.2); leg(35.4, 9.7, -0.1); leg(33.6, 8.4, -0.1); leg(33.6, 7.3, -0.1);
  b.h = H;
}

// ---- Canteens ----
export const COURT = [[146, 70], [167.5, 78.5], [163, 92.5], [141, 84]];
function canteenBody(K, b, p, holes) {
  const h = b.cls.fl * b.cls.fh, key = 'f:canteen';
  K.addWalls(key, p, 0, h); K.addWalls('plinth', K.insetPoly(p, -0.05), 0, 0.65); K.addParapet('trim:white', p, h, 0.9, 0.35);
  for (const q of holes) { K.addWalls(key, q, 0, h, undefined, true); K.addWalls('trim:white', q, h, h + 0.7, undefined, true); K.addWalls('trim:white', K.insetPoly(q, -0.3), h, h + 0.7); K.addCap('trim:white', K.insetPoly(q, -0.3), h + 0.7, false, [q]); }
  const e = K.edgeFacing(p, b.c[0] - 60, b.c[1] + 60, 15), a = Math.atan2(e.dz, e.dx), F = frame(K, e.mx, e.mz, a + (Math.sin(a) * -e.nx + Math.cos(a) * e.nz > 0 ? 0 : Math.PI));
  for (let u = -e.len / 2 + 3; u < e.len / 2 - 2; u += 4.2) F.box('stoneWarm', u - 0.19, u + 0.19, 0, 0.62, 0, h, 'flr');
  F.line('f:ribbonGlass', -6.5, 6.5, 0.64, 0.2, 4.5); F.box('trim:white', -8, 8, 0, 4.4, 4.6, 5, 'flrtd');
  for (const u of [-6.5, 6.5]) { const [x, z] = F.at(u, 3.8); K.addCyl('metal', x, 0, z, 0.18, 4.6, 8); }
  return h;
}
export function canteenOne(K, b) {
  const h = canteenBody(K, b, b.p, [COURT]); K.addCap('roof:light', b.p, h, false, [COURT]);
  K.roofKit(b.p, h, { type: 'canteen', holes: [COURT] });
  for (const [x, z, s] of [[150, 78, 1], [156.5, 82.5, 0.8], [160.5, 83, 0.9]]) K.addCyl('garden', x, 0, z, 1.1 * s, 1.5 * s, 7, 0.7 * s);
  b.h = h + 0.9;
}
export function canteenTwo(K, b) {
  // u runs north along the east edge from its south corner, v out of the building
  const F = frame(K, 262.5, 24.5, Math.atan2(-43, 15.5)), low = K.low, h = b.cls.fl * b.cls.fh;
  const notch = b.plan.notch; canteenBody(K, b, notch, []); K.addCap('roof:mid', notch, h - 0.02);
  const px = low ? 512 : 1024, roofTex = canvas(K, px, px, (g, rn) => {
    g.scale(px / 1024, px / 1024);
    g.fillStyle = '#dedbd8'; g.fillRect(0, 0, 1024, 1024);
    for (let y = 0; y < 1024; y += 16) { g.fillStyle = `rgba(90,86,82,${0.16 + rn() * 0.16})`; g.fillRect(0, y, 1024, 2); g.fillStyle = `rgba(255,255,255,${rn() * 0.3})`; g.fillRect(0, y + 3, 1024, 4); }
    for (let i = 0; i < 900; i++) { const x = rn() * 1024, y = Math.floor(rn() * 64) * 16; g.fillStyle = rn() < 0.7 ? `rgba(70,64,60,${rn() * 0.35})` : `rgba(150,110,70,${rn() * 0.22})`; g.fillRect(x, y, 6 + rn() * 60, 2 + rn() * 9); }
    const bare = (cx, cz, rx, ry, n) => { for (let k = 0; k < n; k++) { const a = rn() * 6.28, r = Math.sqrt(rn()) * (0.8 + 0.22 * Math.sin(a * 2 + cx) + 0.16 * Math.sin(a * 5 + cz) + 0.12 * Math.sin(a * 11 + cx * 3) + 0.15 * rn()); g.fillStyle = `rgba(${48 + rn() * 18 | 0},${47 + rn() * 16 | 0},50,${0.35 + rn() * 0.55})`; g.fillRect(cx + Math.cos(a) * r * rx, cz + Math.sin(a) * r * ry, 2 + rn() * 9, 2 + rn() * 5); } };
    for (let i = 0; i < 34; i++) bare(rn() * 1024, rn() * 1024, 6 + rn() * 26, 4 + rn() * 14, 50);
    bare(455, 440, 120, 92, 2600); // the large bare patch by the duct
  });
  K.mat('canteen:roof', '#ffffff', { map: roofTex, roughness: 0.9 });
  K.mat('canteen:sky', '#ffffff', { roughness: 0.25, metalness: 0.15, map: canvas(K, 128, 128, (g) => { for (let y = 0; y < 128; y += 8) { const v = y / 128; g.fillStyle = `rgb(${169 - 42 * v | 0},${195 - 37 * v | 0},${200 - 34 * v | 0})`; g.fillRect(0, y, 128, 8); } g.fillStyle = '#e8efee'; g.fillRect(0, 0, 128, 6); g.fillRect(0, 0, 6, 128); g.fillRect(64, 0, 3, 128); }) });
  K.mat('canteen:green', '#4ebfa6', { roughness: 0.5, map: K.MAT['roof:metal'].map }); K.mat('site:red', '#a4523f', { roughness: 0.8, map: K.MAT['roof:metal'].map });
  const top = (key, u0, u1, v0, v1, y) => F.quad(key, [u0, v0, y, u0 / 40, v0 / 40], [u1, v0, y, u1 / 40, v0 / 40], [u1, v1, y, u1 / 40, v1 / 40], [u0, v1, y, u0 / 40, v1 / 40], [0, 0, 1]);
  top('canteen:roof', 9.8, 45.2, -77.4, -2.8, h + 0.05); top('canteen:roof', 0.5, 9.8, -77.4, -28, h + 0.05); // the dark strip under the skylight stays bare
  top('roof:dark', 38.4, 45.2, -9, -0.5, h + 0.09); top('roof:dark', 23.2, 23.7, -30, -16.4, h + 0.09); top('roof:dark', 13.5, 37, -16.4, -16, h + 0.09);
  F.box('trim:white', 9.3, 9.65, -30, -2.4, h, h + 0.7, 'flrt'); F.box('trim:white', 0.4, 9.3, -28.2, -27.9, h, h + 0.5, 'fbt');
  for (const u of [16.6, 23.8, 31, 38.1]) F.box('trim:white', u - 0.12, u + 0.12, -9.6, -2.4, h + 0.05, h + 0.3, 'lrt');
  // skylight, 6 m wide, ridged
  { const a = 2, c = 8.1, v0 = -26.5, v1 = -2.6, m = (a + c) / 2, y = h + 0.7, r = h + 2.1; F.box('trim:white', a - 0.15, c + 0.15, v0 - 0.15, v1 + 0.15, h, y, 'fblr');
    for (const [p, k] of [[a, -1], [c, 1]]) F.quad('canteen:sky', [p, v0, y, 0, 0], [p, v1, y, 14, 0], [m, v1, r, 14, 1], [m, v0, r, 0, 1], [k, 0, 1]);
    for (const [v, k] of [[v0, -1], [v1, 1]]) K.buf('canteen:sky').tri(...(k > 0 ? [[a, y], [c, y], [m, r]] : [[c, y], [a, y], [m, r]]).map(([u, yy]) => { const [x, z] = F.at(u, v); return [x, yy, z, u / 1.6, (yy - y) / 1.4]; })); }
  // green sheet hut and the blue condensers beside it, rusty duct with its blue fan box
  F.box('concrete', 36.3, 45.3, -19.2, -12.3, h, h + 2.6, 'fblr'); F.quad('canteen:green', [35.8, -19.8, h + 2.6, 0, 0], [45.6, -19.8, h + 2.6, 2.4, 0], [45.6, -11.8, h + 3.2, 2.4, 1], [35.8, -11.8, h + 3.2, 0, 1], [0, 0, 1]); F.box('canteen:green', 35.8, 45.6, -11.82, -11.8, h + 2.3, h + 3.2, 'f');
  for (const u of [38.6, 41, 43.2]) { const [x, z] = F.at(u, -21.4); K.addBox('equip', x, h, z, 1.9, 1.7, 1.5, F.ang, 'roof:metalBlue'); }
  F.box('site:red', 11.9, 12.6, -17.5, -9, h + 0.4, h + 1.1, 'fblrt'); F.box('site:red', 9.9, 12.6, -9, -8.2, h + 0.4, h + 1.1, 'fblrt'); F.box('roof:metalBlue', 11.5, 13, -19.4, -17.5, h, h + 1.6, 'fblrt');
  // concrete pergola over the east side: 2 x 18 openings on round columns
  const P0 = 9.4, P1 = 38.3, V0 = -2.4, V1 = 3.6, y0 = h - 1.1, y1 = h - 0.4, C = 'concrete';
  for (let i = 0; i <= 18; i++) if (!low || i % 2 === 0) { const u = P0 + (P1 - P0) * i / 18; F.box(C, u - 0.13, u + 0.13, V0, V1, y0, y1, 'lrtd'); }
  for (const v of [V0 + 0.15, (V0 + V1) / 2, V1 - 0.15]) F.box(C, P0, P1, v - 0.15, v + 0.15, y0 - 0.1, y1 + 0.04, 'fblrtd');
  for (let i = 0; i < 5; i++) { const [x, z] = F.at(P0 + 0.4 + i * (P1 - P0 - 0.8) / 4, i % 4 ? (V0 + V1) / 2 : V1 - 0.4); K.addCyl(C, x, 0, z, 0.38, y0 - 0.1, low ? 8 : 12); }
  { // entrance: a glazed porch front down to the slab, which reaches the wall
    const [x, z] = F.at(26, 0.6), g = -2.22, H = 4.35; K.addBox('stoneWarm', x, 0, z, 9.4, 6, 0.15, F.ang);
    F.box('trim:white', 21.7, 30.3, -2.4, g - 0.04, 0, H + 0.35, 'flrt'); F.line('f:ribbonGlass', 22, 30, g, 0.15, H); F.box('metal', 22, 30, g, g + 0.08, 2.75, 2.87, 'ftd');
    for (const u of [22, 24.4, 26, 27.6, 30]) F.box('metal', u - 0.06, u + 0.06, g, g + 0.1, 0.15, H, 'flr'); for (const u of [25.84, 26.16]) F.box('trim:grey', u - 0.025, u + 0.025, g + 0.1, g + 0.15, 0.95, 1.5, 'flr');
  }
  // outside stair at the south-east corner, teal canopy beside it
  const n = low ? 8 : 16, run = 4.9 / n; for (let i = 0; i < n; i++) { const [x, z] = F.at(7.3, 3.3 - (i + 0.5) * run); K.addBox('concrete', x, 0, z, 1.9, run, 2.8 * (i + 1) / n, F.ang); }
  for (const u of [6.3, 8.3]) { const a = F.at(u, 3.3), c = F.at(u, -1.5); K.addBeam('metal', [a[0], 1, a[1]], [c[0], 3.8, c[1]], 0.06); }
  for (let i = 0; i < 4; i++) { const t0 = i / 4, t1 = (i + 1) / 4, q = (t) => [3.9 + 1.8 * t, 2.9 + Math.sin(Math.PI * t) * 0.6], [a, c] = q(t0), [d, e] = q(t1); for (const k of [1, -1]) F.quad('canteen:green', [a, -1.5, c, 0, 0], [a, 3.2, c, 1, 0], [d, 3.2, e, 1, 1], [d, -1.5, e, 0, 1], [0, 0, k]); }
  for (const u of [4, 5.6]) for (const v of [3, 0.8]) { const [x, z] = F.at(u, v); K.addCyl('metal', x, 0, z, 0.05, 2.9, 5); }
  // glazed lean-to along the south side
  { const S = frame(K, 262.5, 24.5, Math.atan2(-28, -73) + Math.PI), a = -43.4, c = -6.9, d = 3.4; S.hit(a, c, 0, d, 0, 3.2); S.line('f:hallTeal', a, c, d, 0, 2.9); for (const [u, k] of [[a, -1], [c, 1]]) S.box('trim:white', u, u, 0, d, 0, 2.9, k < 0 ? 'l' : 'r'); S.quad('canteen:sky', [a, d + 0.2, 2.9, 0, 0], [c, d + 0.2, 2.9, 22, 0], [c, 0, 4, 22, 2], [a, 0, 4, 0, 2], [0, 0.3, 1]); }
  b.h = h + 0.9;
}
export function notched(p) { // CANTEEN2 without what stands under the pergola and the stair
  const o = [262.5, 24.5], a = Math.atan2(-43, 15.5), at = (u, v) => [o[0] + Math.cos(a) * u - Math.sin(a) * v, o[1] + Math.sin(a) * u + Math.cos(a) * v];
  return [p[0], p[1], at(38.3, 0), at(38.3, -2.4), at(3.6, -2.4), at(3.6, 0), p[2], p[3]];
}

// ---- 大学生活动中心, under construction ----
export function activitySite(K, b) {
  const { shell, slabs, modelHeight, fence } = ACTIVITY_CENTER, low = K.low, C = 'concrete';
  wallMat(K, 'site:sheet', '#8da0af', { roughness: 0.7 }); K.mat('site:red', '#a4523f', { roughness: 0.8, map: K.MAT['roof:metal'].map }); 
  K.mat('site:net', '#ffffff', { alphaTest: 0.3, side: K.THREE.DoubleSide, roughness: 0.95, map: canvas(K, 128, 128, (g, rn) => { for (let y = 0; y < 128; y += 4) for (let x = 0; x < 128; x += 4) { if (rn() < 0.12) continue; const v = 0.8 + rn() * 0.3; g.fillStyle = `rgb(${52 * v | 0},${146 * v | 0},${126 * v | 0})`; g.fillRect(x, y, 4, 4); } g.fillStyle = '#2f7a69'; g.fillRect(0, 0, 128, 3); }) });
  K.mat('site:scaffold', '#ffffff', { alphaTest: 0.3, side: K.THREE.DoubleSide, roughness: 0.7, map: canvas(K, 128, 128, (g) => { g.fillStyle = '#6f7478'; g.strokeStyle = '#6f7478'; g.lineWidth = 3; for (const x of [0, 64]) g.fillRect(x, 0, 4, 128); for (const y of [0, 64]) g.fillRect(0, y, 128, 4); g.beginPath(); g.moveTo(0, 128); g.lineTo(128, 0); g.stroke(); g.fillStyle = '#a88a5c'; g.fillRect(0, 66, 128, 5); g.fillRect(0, 2, 128, 5); }) });
  for (const y of slabs) { K.addPrism(C, shell, y, y + 0.28); K.addCap(C, shell, y, true); }
  const x0 = Math.min(...shell.map((q) => q[0])), x1 = Math.max(...shell.map((q) => q[0])), z0 = Math.min(...shell.map((q) => q[1])), z1 = Math.max(...shell.map((q) => q[1])), room = K.insetPoly(shell, 1);
  for (let x = x0 + 2; x < x1 - 1; x += 7) for (let z = z0 + 2; z < z1 - 1; z += 7) { // columns, reinforcement standing out of the top
    if (!K.pip(x, z, room)) continue;
    K.addBox(C, x, slabs[0] + 0.28, z, 0.5, 0.5, slabs[2] - slabs[0] - 0.28);
    if (!low || Math.round((x + z) / 7) % 2) for (const [a, c] of low ? [[0, 0]] : [[-0.17, -0.17], [0.17, -0.17], [0.17, 0.17], [-0.17, 0.17]]) K.addBeam('site:red', [x + a, slabs[2] + 0.28, z + c], [x + a, modelHeight, z + c], low ? 0.2 : 0.045);
  }
  const tile = (key, a, c, y, yb, s, out = 0) => { const l = Math.hypot(c[0] - a[0], c[1] - a[1]), nx = (c[1] - a[1]) / l * out, nz = -(c[0] - a[0]) / l * out; K.buf(key).quadO([a[0] + nx, y, a[1] + nz, 0, 0], [c[0] + nx, y, c[1] + nz, l / s, 0], [c[0] + nx, yb, c[1] + nz, l / s, (yb - y) / s], [a[0] + nx, yb, a[1] + nz, 0, (yb - y) / s], nx || 1, 0, nz); };
  shell.forEach((a, i) => { const c = shell[(i + 1) % 4]; for (const y of slabs.slice(1)) tile('site:net', a, c, y - 0.5, Math.min(modelHeight, y + 1.2), 3, 0.12); if (i === 0 || i === 3) for (const o of low ? [1.1] : [0.5, 1.4]) tile('site:scaffold', a, c, 0, modelHeight, 3.6, o); });
  // hoarding round the whole site; no gate is drawn, the plan shows none
  for (let i = 0; i < fence.length; i++) {
    const e = K.edgeOutward(fence, i), a = Math.atan2(e.dz, e.dx); K.addBox('site:sheet', e.mx, 0, e.mz, e.len, 0.16, 2.3, a);
    for (let d = 0; d < e.len; d += low ? 6 : 3) K.addBox('trim:grey', e.a[0] + e.dx * d + e.nx * 0.04, 0, e.a[1] + e.dz * d + e.nz * 0.04, 0.1, 0.16, 2.42, a);
  }
  const front = K.edgeFacing(fence, 235, -10, 8); if (front) K.addSign('施工区域', front.mx + front.nx * 0.12, 1.3, front.mz + front.nz * 0.12, front.nx, front.nz, 0.55, { color: '#ffffff', metal: 0 });
  // huts in the north-west corner, the open steel yard near the south-west one, stacks of bars
  const g = Math.atan2(5, 20), hut = (x, z, l, w, y, key, ang) => { K.addBox('white', x, 0, z, l, w, y, ang, key); };
  hut(298.6, -15.4, 5.6, 4.6, 2.7, 'roof:metal', g); hut(304.4, -13.8, 5.4, 5, 2.7, 'site:red', g); hut(292.6, -7.4, 4.6, 3.4, 2.4, 'site:red', -1.2);
  for (const [dx, dz] of [[-2.5, -2], [2.5, -2], [2.5, 2], [-2.5, 2]]) K.addCyl('metal', 278 + dx, 0, 42 + dz, 0.06, 2.8, 5); K.addBox('site:red', 278, 2.8, 42, 6, 5, 0.12, 0.2);
  for (const [x, z] of [[284.5, 25], [285.8, 25.5], [283, 32]]) K.addBox('site:red', x, 0, z, 0.8, 7.5, 0.42, 0.35);
  b.h = modelHeight;
}
// Ground of the site: worn paving along the canteen, soil in the pit, green sheets over it.
// Forecourt of the pool, drawn in metres along the north and the west face (u along it, v outwards): the school's aerial
// photograph; distances +-2 m.
export function poolPaint(g) {
  const at = (x, z, a, fn) => { g.save(); g.translate(x, z); g.rotate(a); fn(); g.restore(); }, oval = (c, u, v, a, b, t = 0) => { g.fillStyle = c; g.beginPath(); g.ellipse(u, v, a, b, t, 0, 7); g.fill(); };
  const BLUE = '#2c62a8', BED = '#6f6440', PATH = '#c8c2b4';
  at(422.5, 144, Math.atan2(-8, -53.5), () => {
    g.fillStyle = BLUE; g.beginPath(); g.roundRect(8, 4, 45, 10, 4); g.fill(); g.fillStyle = BED; g.fillRect(2, 0.6, 16, 3.2); g.fillRect(36, 0.6, 17, 3.2);
    g.beginPath(); g.roundRect(10, 5, 12, 6.8, 3); g.fill(); g.beginPath(); g.roundRect(33.5, 5, 13.5, 6.8, 3); g.fill();
    g.fillStyle = PATH; g.beginPath(); g.moveTo(24, 0.4); g.lineTo(31.6, 0.4); g.lineTo(33.4, 14); g.lineTo(21.8, 14); g.fill();
  });
  at(369, 136, Math.atan2(71.5, -13.5), () => {
    g.fillStyle = BED; g.fillRect(0, 1, 9, 8); g.fillStyle = PATH; g.fillRect(9, 0.4, 4.5, 10); g.fillStyle = BLUE; g.beginPath(); g.roundRect(13.5, 6, 26, 5, 2.4); g.fill(); g.beginPath(); g.roundRect(40, 3.5, 26, 7, 3); g.fill();
    oval(BED, 18, 3, 4, 2.2); oval(PATH, 24, 11, 9.5, 7.5); oval(BED, 24, 11.5, 6, 4.4); oval(BED, 47, 7, 5, 2.2); oval(BED, 59, 7, 4, 2.2);
  });
}
export function sitePaint(g, P) {
  g.beginPath(); P.tracePoly(g, ACTIVITY_CENTER.fence); g.clip(); g.fillStyle = '#674736'; g.fillRect(250, -40, 170, 140);
  const v = (i) => { const q = Math.sin(i * 91.7) * 43758.5453; return q - Math.floor(q); };
  for (let i = 0; i < 260; i++) { g.fillStyle = ['rgba(84,58,44,.5)', 'rgba(128,98,76,.45)', 'rgba(150,126,102,.3)'][i % 3]; g.beginPath(); g.ellipse(265 + v(i) * 135, -22 + v(i + 400) * 100, 1 + v(i + 50) * 5, 0.8 + v(i + 70) * 3, v(i + 30) * 3, 0, 7); g.fill(); }
  g.strokeStyle = '#8f8478'; g.lineWidth = 20; P.traceLine(g, [[293, -22], [286, -5], [283, 8], [277, 22], [271, 40], [265, 61]]); g.stroke(); if (P.pave) { g.strokeStyle = P.pave; g.stroke(); }
  g.fillStyle = '#c9c3b6'; for (const [x, z, a] of [[300, -8, 0.3], [296, 6, -1.2], [290, 26, -1.2], [284, 44, -1.2]]) { g.save(); g.translate(x, z); g.rotate(a); g.fillRect(-9, -0.8, 18, 1.6); g.restore(); }
  g.fillStyle = '#4c9f8c'; for (const [x, z, a, l, w] of [[303, 2, -1.1, 15, 6], [298, 22, -1.2, 18, 5], [293, 42, -1, 12, 5]]) { g.beginPath(); g.ellipse(x, z, l / 2, w / 2, a, 0, 7); g.fill(); }
}
