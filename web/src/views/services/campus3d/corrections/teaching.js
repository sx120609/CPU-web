// 教学楼 A-E on satellite imagery (December 2026): two courts each instead of one, and 求真楼 as a front block with a
// lower hall towards the river. Faces and heights come from the photos r38, r21, r20 and r23. The builder in app.js only
// feeds the first tree planting now.
import { greyBrick, libPane, teachBody, teachBand, teachSlots, teachGrid } from './facades-centre.js';
import { hedge } from './square.js';
import { skin, turned, leaf } from './shapes.js';

// Rectangles in a building's own frame, metres: u from corner o along dir, v to the side `side` of it.
const point = ([x, z], [ux, uz], side) => (u, v) => [x + ux * u - uz * side * v, z + uz * u + ux * side * v];
const frame = (...o) => { const at = point(...o); return (u0, u1, v0, v1) => [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)]; };
// parts: [wing, wing, end, end, link, ...stair towers]; `low` blocks stay below the roof line.
const block = (parts, o) => Object.assign(parts, { body: 5, tw: [true, true], front: -1, ...o });

const FRAMES = { A: [[-189, 167], [0.845, 0.534], 1], B: [[-173.2, 141.7], [0.8406, 0.5416], -1], D: [[-90.3, 13.6], [0.841, 0.541], 1], E: [[-45.6, -52.7], [0.845, 0.5355], 1] };
const [ptA, ptB, ptD, ptE] = Object.values(FRAMES).map((q) => point(...q));
const [a, b, d, e] = Object.values(FRAMES).map((q) => frame(...q));
const outline = (r, u, v) => r(0, u, 0, v);

export const TEACHING = {
  553656896: { p: outline(a, 90, 46.4), raise: (K, q) => raiseCourt(K, q, { pt: ptA, U: 90, V: 46.4, wide: [0, 13, 33.4, 46.4] }), parts: block([a(0, 90, 0, 13), a(0, 90, 33.4, 46.4), a(0, 13, 13, 33.4), a(77, 90, 13, 33.4), a(36, 50, 13, 33.4)], { courts: [a(13, 36, 13, 33.4), a(50, 77, 13, 33.4)] }) },
  553656895: { p: [...b(0, 98, 0, 44.4).slice(0, 3), ...b(0, 14.4, 44.4, 57.8).slice(1)], raise: (K, q) => raiseCourt(K, q, { pt: ptB, U: 92, V: 44.4, V2: 57.8, letter: 'B', wide: [0, 11, 31.4, 44.4], tower: [5.4, 37.4] }), parts: block([b(0, 92, 0, 11), b(28, 92, 31.4, 44.4), b(0, 14.4, 11, 44.4), b(78, 92, 11, 31.4), b(42, 54, 11, 31.4), b(0, 14.4, 44.4, 57.8)], { courts: [b(14.4, 42, 11, 31.4), b(54, 78, 11, 31.4)], low: [[b(14.4, 28, 33, 43), 8]], roof: ['roof:light', 'roof:mid', 'roof:light', 'roof:light', 'roof:light'] }) },
  553656893: { p: [...d(0, 100, 0, 47).slice(0, 3), ...d(0, 14.6, 47, 60).slice(1)], raise: (K, q) => raiseCourt(K, q, { pt: ptD, U: 94, V: 47, V2: 60, letter: 'D', wide: [0, 13, 34, 47], tower: [6.8, 41] }), parts: block([d(0, 94, 0, 13), d(14.6, 94, 34, 47), d(0, 14.6, 13, 47), d(81, 94, 13, 34), d(41, 55, 13, 34), d(0, 14.6, 47, 60)], { courts: [d(14.6, 41, 13, 34), d(55, 81, 13, 34)], roof: Array(5).fill('roof:light') }) },
  553656894: { raise: (K, q) => raiseCourt(K, q, { pt: ptE, U: 87.5, V: 50, wide: [6, 19, 37, 50] }), p: [...e(0, 23.4, 0, 6).slice(0, 2), ...e(23.4, 87.5, 6, 50).slice(0, 3), e(0, 1, 0, 50)[3]], parts: block([[...e(0, 23.4, 0, 6).slice(0, 2), ...e(23.4, 87.5, 6, 19).slice(0, 3), e(0, 23.4, 0, 19)[3]], e(0, 87.5, 37, 50), e(0, 14, 19, 37), e(74, 87.5, 19, 37), e(33, 46, 19, 37)], { courts: [e(14, 33, 19, 37)], bare: [e(46, 74, 19, 37)] }) },
  553656892: { p: [[-91, 85], [-76, 93.5], [-75.5, 101], [-62.7, 110], [-71, 124.5], [-85, 113.5], [-91.7, 120], [-107.5, 110.3]], placed: true, raise: (K, q) => raiseHall(K, q),
    front: [[-91, 85], [-76, 93.5], [-91.7, 120], [-107.5, 110.3]] },
};

const H = 20, BAND = 1.3; // five storeys of 4 m and the brick band above them, level on all five blocks (r38)

// 求知, 求实, 求新, 求同: wings round two courts. `wide` are the edges of the two wings across the block; 求实 and 求新 also have the
// white grid on the lake side and, on the river side, two stair towers with a leaning brick volume between them.
function raiseCourt(K, q, { pt, U, V, V2, letter, wide, tower }) {
  const { addBox, addWalls, addCap, addParapet, addFaces, addSign, addPrism, insetPoly, obb, roofClutter, recWall } = K;
  const brick = greyBrick(K), body = teachBody(K), band = teachBand(K), slots = teachSlots(K), pane = libPane(K), o = pt(0, 0), i = pt(1, 0), j = pt(0, 1);
  const ux = i[0] - o[0], uz = i[1] - o[1], vx = j[0] - o[0], vz = j[1] - o[1], ang = Math.atan2(uz, ux), hi = !K.low, parts = q.parts, toC = letter ? 1 : -1;
  const box = (key, u0, u1, v0, v1, y, h, cap) => { const [x, z] = pt((u0 + u1) / 2, (v0 + v1) / 2); addBox(key, x, y, z, u1 - u0, v1 - v0, h, ang, cap); };
  const P3 = (u, v, y) => { const [x, z] = pt(u, v); return [x, y, z]; };
  const g1 = V2 * 0.8, c1 = V2 * 0.915, cut = letter && [[g1 + 0.3, 19.2], [c1, 19.2], [c1, 12.4]]; // corner cut out of the lake gable, [v, y]
  parts.forEach((p, k) => {
    addFaces(p, { long: body, top: slots }, 0, H, { topH: 4, pick(e, layer, key) {
      const f = e.nx * ux + e.nz * uz, s = e.nx * vx + e.nz * vz;
      if (cut && k === 5 && f < 0 && Math.abs(f) > 0.8) return null; // drawn with its opening below
      if (Math.abs(f) > 0.8) return f > 0 && e.len < 16 || letter && f < 0 && k !== 3 && k !== 4 ? brick : key; // blank gables, and the lake side under its grid
      return layer === 'top' && letter && s * toC > 0.8 && e.len > 25 ? band : key;
    } });
    addWalls('plinth', insetPoly(p, -0.04), 0, 0.5);
    addCap(parts.roof?.[k] || 'roof:dark', p, H); addParapet(brick, p, H, BAND, 0.3); roofClutter(p, H, k < 2 ? 3 : 1);
  });
  // One white canopy on posts above the parapet, along the court and, on the wing beside 求真楼, along the outer face with slats behind.
  const canopy = (v, s, u0, u1, slats) => {
    box('trim:white', u0, u1, Math.min(v, v + s * 1.9), Math.max(v, v + s * 1.9), 22.2, 0.28, 'trim:white'); const p = [pt(u0, v), pt(u1, v), pt(u1, v + s * 1.9), pt(u0, v + s * 1.9)]; addCap('trim:white', p, 22.2, true);
    for (let u = u0 + 1; u < u1; u += hi ? 6.15 : 12.3) box('trim:white', u - 0.2, u + 0.2, v + Math.min(s * 0.4, s * 0.8), v + Math.max(s * 0.4, s * 0.8), H, 2.2);
    if (slats) for (let u = u0 + 0.8; u < u1; u += hi ? 1.9 : 3.8) box('trim:white', u - 0.09, u + 0.09, v + Math.min(s * 1.9, s * 5.4), v + Math.max(s * 1.9, s * 5.4), 22.2, 0.2);
  };
  const [v0, v1, v2, v3] = wide, lo = parts[2][1] && 15;
  canopy(v1, -1, lo, U - 14, false); canopy(v2, 1, lo, U - 14, false); if (letter) canopy(v3 + 0.25, -1, 30, U - 1, true); else canopy(v0 - 0.25, 1, 26, U - 1, false);
  for (const court of parts.courts) {
    const oc = obb(court); addCap('garden', insetPoly(court, 0.6), 0.03);
    addBox('deck', oc.cx, 0.02, oc.cz, oc.L - 1.2, 2.6, 0.04, oc.ang); addBox('deck', oc.cx, 0.02, oc.cz, 2.6, oc.W - 1.2, 0.04, oc.ang);
  }
  for (const [p, lh] of parts.low || []) { addWalls(body, p, 0, lh); addCap('roof:dark', p, lh); addParapet(brick, p, lh, 0.6, 0.3); }
  for (const p of parts.bare || []) addCap('deck', insetPoly(p, 0.5), 0.03);
  q.area = parts.reduce((sum, p) => sum + Math.abs(K.pArea(p)), 0); q.h = 23;
  if (!letter) return;

  // ---- lake side: the white grid in its brick border, a dark triangle cut out of the corner next to 求真楼 ----
  const g0 = V2 * 0.185; box(teachGrid(K), -0.12, 0, g0, g1, 1, 17.8);
  for (const v of [g0, g1]) box('trim:white', -0.3, 0, v - 0.15, v + 0.15, 1, 17.8);
  { // the gable round the opening, and the opening itself: brick on the back and the sides, a white edge down the slope
    const B = K.buf(brick), W = K.buf('trim:white'), C = K.buf('trim:grey'), at = (u) => ([v, y]) => [...P3(u, v, y), v / 32, y / 16], [p, q, r] = cut, vs = Math.min(V, V2), ve = Math.max(V, V2), deep = 1.5, wall = (...s) => B.quadO(...s.map(at(0)), -ux, 0, -uz);
    wall([vs, 0], [ve, 0], [ve, 12.4], [vs, 12.4]); wall([vs, 12.4], [p[0], 12.4], [p[0], H], [vs, H]); wall([c1, 12.4], [ve, 12.4], [ve, H], [c1, H]); wall([p[0], 19.2], [c1, 19.2], [c1, H], [p[0], H]); wall([p[0], 12.4], r, p, p);
    const b3 = cut.map(at(deep)); B.quadO(b3[0], b3[1], b3[2], b3[2], -ux, 0, -uz);
    const side = (Q, a, b, n) => { const f = at(0), g = at(deep), t = ([x, y, z, m, l], k) => [x, y, z, m + k, l]; Q.quadO(t(f(a), 0), t(f(b), 0), t(g(b), deep / 32), t(g(a), deep / 32), ...n); };
    side(B, q, r, [-vx, 0, -vz]); side(C, p, q, [0, -1, 0]); side(B, p, r, [vx, 0.9, vz]);
    W.quadO(...[p, r, [r[0], r[1] - 0.4], [p[0], p[1] - 0.4]].map(at(-0.08)), -ux, 0, -uz);
  }
  { const [x, z] = pt(-0.1, V2 * 0.09); addBox(pane, x, 16, z, 0.12, 1.5, 1.5, ang); }

  // ---- river side ----
  const top = H + BAND + 0.1, cap = 5.4, half = 3.25;
  for (const v of tower) {
    const c = U + half, sq = (r) => [[-r, -r], [r, -r], [r, r], [-r, r]].map(([du, dv]) => pt(c + du, v + dv));
    addPrism(pane, sq(half - 0.18), 0, top); // the glass shows in the corner slots
    for (const s of [-1, 1]) { box(brick, c - 2.25, c + 2.25, v + Math.min(s * (half - 0.5), s * half), v + Math.max(s * (half - 0.5), s * half), 0, top); box(brick, c + Math.min(s * (half - 0.5), s * half), c + Math.max(s * (half - 0.5), s * half), v - 2.25, v + 2.25, 0, top); }
    addPrism('white', sq(half + 0.15), top, top + cap, 'roof:light'); addCap('white', sq(half + 0.15), top, true); addWalls('white', sq(half - 0.1), top + cap, top + cap + 0.01, undefined, true); addParapet('white', sq(half + 0.15), top + cap, 0.45, 0.25);
    for (const [du, dv] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) for (const [m, w] of [[0, 2.1], [-2.85, 0.85], [2.85, 0.85]]) { const r = half + 0.17; if (du) box(pane, c + du * r - 0.03, c + du * r + 0.03, v + m - w / 2, v + m + w / 2, top + 0.9, 3.8); else box(pane, c + m - w / 2, c + m + w / 2, v + dv * r - 0.03, v + dv * r + 0.03, top + 0.9, 3.8); }
  }
  // Between the towers: galleries on the upper storeys over a brick volume that leans out towards the river.
  const w0 = tower[0] + half + 0.1, w1 = tower[1] - half - 0.1, lean = 12.4, near = [[U, w0 - 1.2], [U + 7.4, w0 - 1.2], [U + 8.4, w1 + 2], [U, w1 + 2]], far = [[U, w0 - 1.6], [U + 10.2, w0 - 1.6], [U + 12, w1 + 4.6], [U, w1 + 4.6]];
  { const B = K.buf(brick); for (const k of [0, 1, 2]) { const l = (k + 1) % 4, A = pt(...near[k]), C = pt(...near[l]), D = pt(...far[l]), E = pt(...far[k]), L = Math.hypot(C[0] - A[0], C[1] - A[1]), n = k === 1 ? [ux, uz] : [vx * (k - 1), vz * (k - 1)]; B.quadO([A[0], 0, A[1], 0, 0], [C[0], 0, C[1], L / 32, 0], [D[0], lean, D[1], L / 32, lean / 16], [E[0], lean, E[1], 0, lean / 16], n[0], -0.2, n[1]); recWall(...A, ...C, 0, lean); }
    addCap('roof:mid', far.map((c) => pt(...c)), lean); addParapet(brick, far.map((c) => pt(...c)), lean, 0.7, 0.25); }
  box('dark', U - 0.02, U + 0.1, w0, w1, lean, H - lean); box(pane, U + 0.1, U + 0.16, w0 + 1, w1 - 1, lean + 0.8, 2.4); box(pane, U + 0.1, U + 0.16, w0 + 1, w1 - 1, 16.8, 2.4);
  box(brick, U, U + 3.2, w0, w1, 15.6, 1.3); addCap('trim:white', [pt(U, w0), pt(U + 3.2, w0), pt(U + 3.2, w1), pt(U, w1)], 15.6, true);
  box('trim:white', U, U + 3.6, w0, w1, H + 0.3, 0.35, 'trim:white'); addCap('trim:white', [pt(U, w0), pt(U + 3.6, w0), pt(U + 3.6, w1), pt(U, w1)], H + 0.3, true);
  for (let k = 0; k <= 4; k++) box('trim:white', U + 2.6, U + 2.95, w0 + 0.3 + (w1 - w0 - 0.95) * k / 4, w0 + 0.65 + (w1 - w0 - 0.95) * k / 4, 16.9, 3.4);
  { const [x, z] = pt(U + 8.6, w0 + 2.4); addSign(letter, x, 4.6, z, ux, uz, 2.6, { color: '#f2f1ec', family: '"Noto Sans SC", sans-serif', weight: 800, metal: 0.05 }); }
  q.h = top + cap + 0.4;
}

// 求真楼 faces the river: a brick block of five storeys, a lower hall in front of it and a white portico on that (r38, r21).
// f runs from the brick front to the river, s along it; seen from the river, s grows to the right.
const FA = [0.861, 0.509], MID = [-83.85, 106.75], ptC = (f, s) => [MID[0] + FA[0] * f + FA[1] * s, MID[1] + FA[1] * f - FA[0] * s];
export const STATUE = ptC(43.7, -0.5);
function raiseHall(K, q) {
  const { addBox, addWalls, addCap, addParapet, addSign, addCyl, addPrism, addSlopedPrism, insetPoly, pip, clamp, roofClutter, rectPoly } = K;
  const brick = greyBrick(K), pane = libPane(K), ang = Math.atan2(FA[1], FA[0]), nx = FA[0], nz = FA[1], hi = !K.low;
  const box = (key, f0, f1, s0, s1, y, h, cap) => { const [x, z] = ptC((f0 + f1) / 2, (s0 + s1) / 2); addBox(key, x, y, z, f1 - f0, s1 - s0, h, ang, cap); };
  const rect = (f0, f1, s0, s1) => [ptC(f0, s0), ptC(f1, s0), ptC(f1, s1), ptC(f0, s1)], half = 15.4, h = 21.3, W = half * 2;
  // ---- the brick block ----
  const block = q.front; addWalls(brick, block, 0, h); addWalls('plinth', insetPoly(block, -0.05), 0, 0.5); addCap('roof:dark', block, h - 0.9); addWalls(brick, insetPoly(block, 0.35), h - 0.9, h, undefined, true); addCap('trim:grey', block, h, false, [insetPoly(block, 0.35)]); roofClutter(block, h - 0.9, 4);
  const at = (t) => -half + W * t, group = (t0, t1, piers, y, hh = 2.2) => { box(pane, 0, 0.07, at(t0), at(t1), y, hh); for (const p of piers) box('white', 0, 0.22, at(p) - 0.2, at(p) + 0.2, y - 0.25, hh + 0.35); for (const f of hi ? [1 / 3, 2 / 3] : []) box('trim:white', 0.05, 0.12, at(t0), at(t1), y + hh * f - 0.05, 0.1); };
  for (const y of [16.5, 12.6, 8.7, 4.8]) { group(0.124, 0.263, [0.193], y); group(0.734, 0.876, [0.805], y); if (y > 12) group(0.38, 0.615, [0.458, 0.537], y); }
  box('white', 0, 0.05, at(0.38), at(0.615), 14.8, 1.7); for (const p of [0.458, 0.537]) box('white', 0, 0.22, at(p) - 0.2, at(p) + 0.2, 12.4, 4.2);
  for (const t of [0.378, 0.617]) box('dark', 0, 0.03, at(t) - 0.05, at(t) + 0.05, 16, h - 16);
  { const [x, z] = ptC(0.05, at(0.497)); addSign('C', x, 20, z, nx, nz, 2.3, { color: '#f4f3ee', family: '"Noto Sans SC", sans-serif', weight: 800, metal: 0.05 }); }
  { const [x, z] = ptC(0.05, at(0.066)); addSign('求真楼', x, 16.4, z, nx, nz, 6, { vertical: true, color: '#d9c39a', metal: 0.2, glow: '#fff3d6' }); }
  // Lake side: grey wall with one tall screen of three bays in a white frame; a narrow canopy stands off it.
  { const back = -18.2, sc = (key, f0, f1, s0, s1, y, hh) => box(key, back - f1, back - f0, s0, s1, y, hh); sc(pane, 0, 0.1, -4.6, 4.6, 0.6, 16.4); for (const s of [-4.8, -1.6, 1.6, 4.8]) sc('white', 0, 0.45, s - 0.2, s + 0.2, 0, 17.2); for (const y of [16.9, 11.2, 5.6]) sc('white', 0, 0.4, -4.8, 4.8, y, 0.3); box('trim:white', -31.4, -29.8, -13, 13, 3.1, 0.25, 'trim:white'); addCap('trim:white', rect(-31.4, -29.8, -13, 13), 3.1, true); for (let s = -12; s <= 12; s += 6) { const [x, z] = ptC(-30.6, s); addCyl('metal', x, 0, z, 0.09, 3.1, 8); } }
  for (const y of [4.8, 8.7, 12.6, 16.5]) for (const s of [-11, 11]) box(pane, -18.3, -18.2, s - 2.4, s + 2.4, y, 2.2);

  // ---- hall and portico ----
  const HS = 8.2, hall = rect(0, 17.4, -HS + 0.4, HS - 0.4), roof = 9.7, fl = 1.2, F = 20.2, beam = 10.9;
  addWalls(brick, hall, 0, roof); addCap('roof:dark', hall, roof); addParapet('trim:grey', hall, roof, 0.5, 0.3); roofClutter(hall, roof, 2);
  for (const s of [-1, 1]) for (const f of [3.5, 8, 12.5]) box(pane, f - 1.5, f + 1.5, s * (HS - 0.4) - 0.06, s * (HS - 0.4) + 0.06, 1.4, 5.6);
  addPrism('stoneWarm', rect(17.4, F + 0.5, -HS, HS), 0, fl, 'deck'); { const floor = rect(17.4, F + 0.5, -HS, HS), st = rect(F + 0.5, F + 3.1, -4.9, 4.9), of = (x, z) => (x - MID[0]) * FA[0] + (z - MID[1]) * FA[1]; K.STEP_SURF.push((x, z) => pip(x, z, floor) ? fl : pip(x, z, st) ? Math.max(0.01, fl * (1 - clamp((of(x, z) - F - 0.5) / 2.6, 0, 1))) : 0); }
  for (let k = 0; k < 7; k++) box('stone', F + 0.5 + k * 0.37, F + 0.5 + (k + 1) * 0.37, -4.9, 4.9, 0, fl * (1 - (k + 1) / 8), 'stoneWarm');
  for (const s of [-5.15, 5.15]) addSlopedPrism('white', rectPoly(...ptC(F + 1.9, s), 3, 0.42, ang), 0, (x, z) => 0.55 + fl * (1 - clamp(((x - MID[0]) * FA[0] + (z - MID[1]) * FA[1] - F - 0.4) / 3, 0, 1)), 'white');
  // white frame: deep fascia, thin second beam, two outer and two inner columns
  box('white', 14.6, F, -HS, HS, beam - 1.35, 1.35, 'white'); addCap('white', rect(14.6, F, -HS, HS), beam - 1.35, true); box('white', F - 0.7, F - 0.1, -HS, HS, beam - 2.05, 0.5, 'white'); addCap('white', rect(F - 0.7, F - 0.1, -HS, HS), beam - 2.05, true);
  for (const s of [-HS + 0.25, -4.35, 4.35, HS - 0.25]) box('white', F - 0.65, F - 0.15, s - 0.25, s + 0.25, 0, beam - 1.35);
  for (const s of [-HS + 0.25, HS - 0.25]) { box('white', F - 0.62, F - 0.18, s < 0 ? s + 0.2 : s - 1, s < 0 ? s + 1 : s - 0.2, beam - 2.75, 0.75); box('white', 17.4, F - 0.6, s - 0.12, s + 0.12, fl + 3.4, 0.25); }
  // behind it: glazing with a white rail below, the black screen over the doors, brick panels at the sides
  const g = 17.4;
  box(pane, g, g + 0.08, -HS + 0.5, HS - 0.5, fl, 3.1); box('white', g, g + 0.2, -HS + 0.5, -4.1, fl + 3.2, 1.1); box('white', g, g + 0.2, 4.1, HS - 0.5, fl + 3.2, 1.1);
  for (const s of [-3.4, 3.4]) { box('stone', g, g + 0.3, s - 0.55, s + 0.55, fl, 4); box(pane, g, g + 0.12, s - 0.55, s + 0.55, fl + 4.1, 3); }
  for (const s of [-2.75, 2.75]) box('white', g, g + 0.4, s - 0.14, s + 0.14, fl, 3.4); box('white', g, g + 0.4, -2.9, 2.9, fl + 3.4, 0.22);
  box('dark', g + 0.05, g + 0.55, -2.9, 2.9, fl + 3.75, 4.8); for (const s of [-1.15, 0, 1.15]) box('metal', g + 0.08, g + 0.14, s - 0.04, s + 0.04, fl, 2.5);

  // ---- open galleries to 求实楼 and 求新楼: three floors and a roof, set back from the front ----
  for (const [s0, s1] of [[-half - 18.3, -half + 0.3], [half - 0.3, half + 13]]) {
    const L = s1 - s0, mid = (s0 + s1) / 2, f0 = -9.6, f1 = -4.4;
    for (const y of [3.7, 7.7, 11.7, 16.3]) { box('concrete', f0, f1, s0, s1, y, 0.35, y > 16 ? 'roof:dark' : 'deck'); addCap('trim:white', rect(f0, f1, s0, s1), y, true); }
    for (const f of [f0, f1 - 0.25]) { box(brick, f, f + 0.25, s0, s1, 16.3, 1.5); for (const y of [4.05, 8.05, 12.05]) for (const t of [-0.26, 0.26]) box(brick, f, f + 0.25, mid + L * t - L * 0.2, mid + L * t + L * 0.2, y, 1.1); for (const y of [4.75, 8.75, 12.75]) box('metal', f + 0.1, f + 0.16, s0, s1, y + 0.45, 0.06); }
    for (const t of [-0.5, 0, 0.5]) for (const f of [f0, f1 - 0.8]) box(brick, f, f + 0.8, mid + t * (L - 1.4) - 0.45, mid + t * (L - 1.4) + 0.45, 0, 16.3);
  }

  // ---- statue on the axis, looking at the river ----
  {
    const [x, z] = STATUE, S = 'stoneWarm', sx = FA[1], sz = -FA[0]; addBox('granite', x, 0, z, 1.75, 1.75, 0.28, ang);
    // A bearded man in a flat cap and a long robe, hands joined before him under wide hanging sleeves; 2.8 m on a 1 m block, off r21.
    const T = K.mat('statueStone', '#cdc1ad', { roughness: 0.9 }), y = 1.3, folds = (n, k) => (t, i) => 1 + k * Math.sin(t * n + i * 0.35), P = (s, h, f) => [x + sx * s + nx * f, y + h, z + sz * s + nz * f];
    addBox(T, x, 0.28, z, 1.15, 1.15, 1.02, ang, T);
    turned(K, T, [x, y, z], FA, [[0, 0.46, 0.42], [0.12, 0.48, 0.44], [0.3, 0.44, 0.4], [0.37, 0.34, 0.3], [0.8, 0.34, 0.28], [1.25, 0.36, 0.28], [1.7, 0.42, 0.29], [1.98, 0.47, 0.27], [2.12, 0.42, 0.24], [2.22, 0.25, 0.18], [2.32, 0.12, 0.12], [2.35, 0, 0]], hi ? 28 : 12, folds(9, 0.03));
    turned(K, T, P(0, 2.24, 0.03), FA, [[0, 0.1, 0.1], [0.07, 0.13, 0.14], [0.2, 0.175, 0.185], [0.33, 0.18, 0.195], [0.35, 0.2, 0.215], [0.42, 0.2, 0.215], [0.44, 0.16, 0.175], [0.53, 0.14, 0.15], [0.56, 0, 0]], hi ? 18 : 9);
    turned(K, T, P(0, 1.95, 0.17), FA, [[0, 0, 0], [0.12, 0.055, 0.035], [0.28, 0.105, 0.07], [0.42, 0.12, 0.075], [0.48, 0, 0]], hi ? 12 : 6);
    for (const s of [-1, 1]) {
      turned(K, T, P(s * 0.31, 0.74, 0.1), FA, [[0, 0.09, 0.14], [0.05, 0.16, 0.22], [0.45, 0.175, 0.24], [0.85, 0.17, 0.22], [1.15, 0.14, 0.17], [1.3, 0, 0]], hi ? 16 : 8, folds(6, 0.05));
      const arm = [[0.4, 1.46, 0.1, 0.01, 0.01], [0.37, 1.46, 0.16, 0.1, 0.16], [0.27, 1.47, 0.28, 0.12, 0.27], [0.13, 1.52, 0.36, 0.1, 0.27], [0.03, 1.56, 0.39, 0.07, 0.12], [0, 1.56, 0.39, 0.01, 0.01]], n = hi ? 12 : 6; // side, height, forward, half width, half depth
      skin(K, T, arm.map(([a, h, f, w, d], i) => { const p = arm[Math.max(0, i - 1)], q = arm[Math.min(arm.length - 1, i + 1)], da = q[0] - p[0], df = q[2] - p[2], l = Math.hypot(da, df) || 1; return Array.from({ length: n }, (_, j) => { const t = j / n * Math.PI * 2, c = Math.cos(t) * w; return P(s * (a + df / l * c), h + Math.sin(t) * d - Math.max(0, d - 0.1), f - da / l * c); }); }));
    }
  }
  q.h = h + 0.5; q.signed = true;
}

// ---- grounds ----
const PAVE = '#c4c0b6', KERB = 58;
const court = (f0, f1, s0, s1) => [ptC(f0, s0), ptC(f1, s0), ptC(f1, s1), ptC(f0, s1)];
export const COURT = court(20.4, KERB, -13.4, 13.4);
// Lake side of 求真楼: a formal garden, strips across between two side rows of beds.
export const BED_GARDEN = [[-142, 57], [-108, 80], [-120, 95], [-155, 70]];
const GROVE = [[-244, 208], [-230, 210], [-170, 240], [-138, 258], [-112, 250], [-112, 272], [-128, 279], [-150, 280], [-190, 256], [-225, 232], [-244, 220]];
const gardenAt = (u, v) => { const [a, b, c, d] = BED_GARDEN, m = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; return m(m(a, b, u), m(d, c, u), v); };
const gardenRect = (u0, u1, v0, v1) => [gardenAt(u0, v0), gardenAt(u1, v0), gardenAt(u1, v1), gardenAt(u0, v1)];
const STRIPS = Array.from({ length: 10 }, (_, k) => gardenRect(0.04 + k * 0.094, 0.095 + k * 0.094, 0.2, 0.8)), SIDE_BEDS = Array.from({ length: 5 }, (_, k) => [gardenRect(0.04 + k * 0.188, 0.19 + k * 0.188, 0.02, 0.14), gardenRect(0.04 + k * 0.188, 0.19 + k * 0.188, 0.86, 0.98)]).flat();
// Eight planters in one line along the kerb, 2 + 4 + 2, and granite balls beside them and across the bridge head.
export const PLANTERS = [0, 2.6, 7.2, 10.2, 13.2, 16.2, 21, 23.6].map((t) => { const [p, q] = [[-29.5, 127], [-42, 147]], L = Math.hypot(q[0] - p[0], q[1] - p[1]); return [p[0] + (q[0] - p[0]) * t / L, p[1] + (q[1] - p[1]) * t / L]; });
const BALLS = [[-28.5, 125.2], [-34.4, 135.2], [-37.3, 140], [-43, 148.6], ...[-9, -7.1, -5.2, 5.2, 7.1, 9].map((t) => [-25.5 - 0.514 * t, 145.5 + 0.857 * t])];

export const teachingGround = [
  { p: COURT, fill: '#8f8f8d', edge: ['#dedbd2', 0.3], hard: true }, { p: court(23.6, KERB, -5.2, 5.2), fill: '#a89c8a', hard: true, brick: true },
  { p: court(17.5, 21, -13.4, 13.4), fill: PAVE, tex: 'pave', hard: true },
  { draw(g, P) { // pale brick between grey bands, edged in slabs along the hedges (r38)
    g.save(); g.beginPath(); P.tracePoly(g, court(23.6, KERB, -5.2, 5.2)); g.clip(); g.fillStyle = '#a89c8a'; g.fill(); g.strokeStyle = '#7b7c7d'; g.lineWidth = 0.9;
    for (let f = 25; f < KERB; f += 3.2) { g.beginPath(); g.moveTo(...ptC(f, -6)); g.lineTo(...ptC(f, 6)); g.stroke(); } g.restore();
  } },
  { p: BED_GARDEN, fill: PAVE, tex: 'pave', edge: ['#dedbd2', 0.4], hard: true },
  { draw(g, P) { for (const p of [...STRIPS, ...SIDE_BEDS]) { P.fillPoly(g, p, '#6b7f45'); } } },
  { p: [[-107, 82], [-103, 84], [-120, 106], [-124, 101]], fill: PAVE, tex: 'pave', hard: true },
  // paved strips from the east doors of 求同楼 and 求知楼 to the riverside road
  ...[[[14.5, 13.5], [18.5, 12], [43, 27], [38.5, 33.5], [13, 21]], [[-126, 236], [-122, 229], [-93, 246.5], [-97.5, 254], [-123, 239.5]]].map((p) => ({ p, fill: PAVE, tex: 'pave', hard: true })),
  { p: GROVE, fill: '#567140', tex: 'grass' },
];
export const teachingClear = [court(17, KERB + 1, -15, 15), BED_GARDEN, [[-92, 60], [-104, 72], [-124, 104], [-108, 112]]];
export function buildPlanters(K) {
  const ang = Math.atan2(20, -12.5), red = K.mat('planterRed', '#c4461f', { roughness: 0.75 }), green = hedge(K, 'green'), lime = hedge(K, 'lime'), dark = hedge(K, 'red'), leafy = (key, col) => { K.MAT[key] ||= Object.assign(K.MAT[dark].clone(), { color: new K.THREE.Color(col) }); return key; };
  const photinia = leafy('hedge:photinia', '#d8384a'), bloom = leafy('hedge:bloom', '#ecd23c'), stem = leafy('hedge:stem', '#6f8050'), stalk = leafy('hedge:stalk', '#9c7a8c'), rn = K.mulberry(2104), up = [Math.cos(ang), Math.sin(ang)];
  // Red wooden boxes, 1.1 m wide, with loose tall flowers: grey-green stems and yellow tips (r21).
  for (const [x, z] of PLANTERS) {
    const at = (a, b, y) => [x + up[0] * a - up[1] * b, y, z + up[1] * a + up[0] * b], part = (key, a, b, y, l, w, h) => { const q = at(a, b, y); K.addBox(key, q[0], y, q[2], l, w, h, ang, key); };
    part(red, 0, 0, 0.06, 1, 1, 0.8); part('dark', 0, 0, 0, 0.9, 0.9, 0.1); for (const s of K.low ? [] : [-1, 1]) for (const t of [-0.31, 0, 0.31]) { part(red, t, s * 0.5, 0.2, 0.17, 0.07, 0.52); part(red, s * 0.5, t, 0.2, 0.07, 0.17, 0.52); }
    turned(K, stem, [x, 0.8, z], up, [[0, 0.47, 0.47], [0.16, 0.54, 0.54], [0.3, 0.44, 0.44], [0.38, 0, 0]], 10, (t, i) => 1 + 0.12 * Math.sin(t * 5 + i));
    for (let k = 0, n = K.low ? 20 : 48; k < n; k++) {
      const a = rn() * Math.PI * 2, r = Math.sqrt(rn()) * 0.46, h = 0.72 + rn() * 0.3 - r * 0.3, lean = 1.15 + rn() * 0.25, wide = K.low ? 1.5 : 1, c = Math.cos(a), s = Math.sin(a), p = [c * r, s * r], q = [c * r * lean, s * r * lean], n3 = [(up[0] * c - up[1] * s) * 0.5, 0.86, (up[1] * c + up[0] * s) * 0.5], y = 0.86;
      const mid = (t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], tri = (key, b, w, t0, h0, t1, h1) => { const u = Math.cos(b) * w * wide, v = Math.sin(b) * w * wide, m = mid(t0), e = mid(t1); leaf(K, key, [at(m[0] - u, m[1] - v, y + h0), at(m[0] + u, m[1] + v, y + h0), at(e[0], e[1], y + h1)], n3); };
      tri(green, a, 0.09, 0, 0.05, 0.6, h * 0.75); if (!K.low) tri(stalk, a + 1.5, 0.035, 0.3, h * 0.25, 1, h);
      for (let j = 0; j < (K.low ? 1 : 2); j++) { const b = a + 0.6 + j * 1.6; tri(bloom, b, 0.055, 0.85, h * 0.8, 1, h + 0.12); tri(bloom, b, 0.055, 0.85, h * 0.8, 0.7, h * 0.6); }
    }
  }
  for (const [x, z] of BALLS) { const g = new K.THREE.SphereGeometry(0.34, K.low ? 8 : 16, K.low ? 5 : 10); g.translate(x, 0.42, z); K.addGeo('stoneWarm', g); g.dispose(); K.addCyl('stoneWarm', x, 0, z, 0.24, 0.12, 8); K.recWall(x - 0.3, z, x + 0.3, z, 0, 0.8); K.recWall(x, z - 0.3, x, z + 0.3, 0, 0.8); }
  // Two broad strips of clipped photinia, bright red in its young leaves (r21), cut once by a crossing path.
  for (const s of [-1, 1]) for (const [f0, f1] of [[22.6, 37.6], [39, 54.6]]) { K.addPrism('stoneWarm', court(f0 - 0.2, f1 + 0.2, s * 7.6 - 2.2, s * 7.6 + 2.2), 0, 0.12); K.addPrism(photinia, court(f0, f1, s * 7.6 - 2, s * 7.6 + 2), 0.1, 0.78); }
  STRIPS.forEach((p, k) => K.addPrism(k % 3 === 1 ? lime : k % 3 ? dark : green, K.insetPoly(p, 0.15), 0, 0.5)); for (const p of SIDE_BEDS) K.addPrism(green, K.insetPoly(p, 0.2), 0, 0.62);
}
export function plantTeaching(G) {
  // Tree rows in the strips between the blocks, and the grove south of 求知楼.
  G.area('teaching strips', (A) => {
    for (const [p, q, type] of [[[-84, 4], [-2, 57], 'camphor'], [[-79, -4], [-8, 42], 'camphor'], [[-186, 158], [-106, 209], 'camphor'], [[-178, 148], [-100, 198], 'camphor'], [[-42, -62], [28, -17], 'metasequoia'], [[-68, -18], [-56, -38], 'cherry']]) A.row([p, q], 6.5, type, { s: 0.72 });
  });
  G.area('teaching courts', (A) => {
    for (const s of [-1, 1]) for (const f of [26, 34, 42.5, 51]) A.put('camphor', ...ptC(f, s * 7.6), 0.5);
    for (const { parts } of Object.values(TEACHING)) for (const c of parts?.courts || []) { const m = A.pCentroid ? A.pCentroid(c) : c.reduce((n, q) => [n[0] + q[0] / 4, n[1] + q[1] / 4], [0, 0]); for (const q of c) A.put('camphor', m[0] + (q[0] - m[0]) * 0.5, m[1] + (q[1] - m[1]) * 0.5, 0.62); }
  });
  G.area('grove', (A) => A.grid(GROVE, 4.8, 5.4, ['camphor', 'camphor', 'cherry'], { s: 0.62, ang: Math.atan2(0.54, 0.84) }));
}
