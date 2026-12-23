// The high-rise dormitories H1-H7 and the low halls between them. Cream bands with a thin sill line, dark walls, teal
// window frames, louvres turn by turn (r04 for 文华苑, the school's handover photo of August 2024 for 文正苑 6-7).
// Outlines: satellite measurement 2026-12. 文华苑 six storeys by shadow and by r04; the halls' heights are estimates.
import { band, dormMats, frame, railLine, ringBeam, wallMat } from './eastKit.js';

const CREAM = 'hdorm:cream', SAND = 'hdorm:sand', END = 'hdorm:end', DARK = 'hdorm:dark', TW = [2, 23, 23, 31];
export function highFacades(T) {
  const long = (wall, sill, light, brown, shift) => (P) => {
    const { g, hh } = P, slats = (x, y, w, h, c) => { P.band(x, y, w, h, c); g.fillStyle = 'rgba(0,0,0,.22)'; for (let k = 1.5; k < h; k += 3) g.fillRect(x, y + k, w, 1.2); };
    P.wall(wall, 0, 900);
    P.cell((x, y, b, f) => {
      for (const u of [4, 30]) P.win(x + u, y + 24, 21, 28, { frame: '#2f4f50', fw: 1.5, c1: '#2c3a42', c2: '#6d818c', mull: '#2f5455', mn: 3, tr: 0.3 });
      P.band(x, y + 53, 64, 2.4, sill); slats(x + 54, y + 23, 9, 34, (b + (shift ? f : 0)) % 2 ? brown : light);
      hh.fillStyle = '#b8b8b8';
    });
  };
  T.facade('highTeal', { bw: 5.6, fh: 3.3, lit: 0.6, room: 1, warm: 0.6, grain: 0.3, at: [28, 20] }, long('#8a8075', '#ddcba8', '#d9c9a8', '#6b4a3a', false));
  T.facade('highDark', { bw: 5.8, fh: 3.2, lit: 0.6, room: 1, warm: 0.6, grain: 0.3, at: [28, 20] }, long('#4a4347', '#cdbd9f', '#d5d8d6', '#5a4238', true));
  T.facade('hallTeal', { bw: 1.75, fh: 3.4, lit: 0.9, warm: 0.3, fit: 1, relief: 0.4, at: [0.5, 30] }, (P) => { P.wall('#3c625b'); P.cell((x, y) => { P.win(x + 2, y + 2, 60, 14, { c1: '#33484e', c2: '#75898d' }); P.win(x + 2, y + 18, 60, 45, { c1: '#2f4349', c2: '#6d8488' }); }); });
}
function mats(K) {
  dormMats(K);
  wallMat(K, CREAM, '#ddcba8', { roughness: 0.82 }); wallMat(K, SAND, '#c6b697', { roughness: 0.82 }); wallMat(K, END, '#8f867d', { roughness: 0.85 }); wallMat(K, DARK, '#514a4c', { roughness: 0.85 });
  wallMat(K, 'dorm:frame', '#e9e6dd', { roughness: 0.8 });
}

// One straight slab, west end at -u: patterned long sides, blank ends with a column of windows, bands all round.
function bandedSlab(K, F, ring, L, W, fl, fh, o) {
  const h = fl * fh, e = L / 2, w = W / 2;
  F.hit(-e, e, -w, w, 0, h + 0.9); F.line('f:' + o.long, -e, e, w, 0, h); F.line('f:' + o.long, -e, e, -w, 0, h, -1);
  for (const q of [-1, 1]) F.quad(o.end, [q * e, -w, 0, 0, 0], [q * e, w, 0, W / 4, 0], [q * e, w, h, W / 4, h / 4], [q * e, -w, h, 0, h / 4], [q, 0, 0]);
  for (let f = 1; f <= fl; f++) band(K, o.band, ring, 0.3, f * fh - 1.12, f === fl ? h + 0.45 : f * fh, K.low && f < fl ? 'fd' : 'fdt');
  if (!K.low) for (let f = 0; f < fl; f++) for (const q of [-1, 1]) F.box(o.band, q < 0 ? -e - 0.12 : e, q < 0 ? -e : e + 0.12, -w, w, f * fh + 0.42, f * fh + 0.54, q < 0 ? 'ltd' : 'rtd');
  K.addWalls('plinth', K.insetPoly(ring, -0.05), 0, 0.45); K.addCap('roof:light', ring, h);
  return h;
}

export function highDorm(K, b) {
  mats(K); const { fl } = b.cls, fh = b.cls.fh, ob = K.obb(b.p), wenhua = /文华/.test(b.name), s = ob.ux < 0 ? Math.PI : 0, F = frame(K, ob.cx, ob.cz, ob.ang + s), e = ob.L / 2, w = ob.W / 2;
  const h = bandedSlab(K, F, b.p, ob.L, ob.W, fl, fh, { long: 'highTeal', end: END, band: CREAM });
  // rail: a beam on short posts over the parapet
  if (!K.low) ringBeam(K, CREAM, K.insetPoly(b.p, -0.3), 0.45, h + 0.45, h + 0.5); ringBeam(K, CREAM, K.insetPoly(b.p, -0.34), 0.5, h + 0.95, h + 1.25);
  const post = (u, v) => F.box(CREAM, u - 0.2, u + 0.2, v - 0.2, v + 0.2, h + 0.45, h + 0.95, 'fblr');
  for (const v of [-w, w]) for (let i = 0, n = Math.round(ob.L / 5.5); i <= n; i++) post(-e + ob.L * i / n, v + (v > 0 ? 0.05 : -0.05)); for (const u of [-e, e]) for (let i = 1; i < 4; i++) post(u, -w + ob.W * i / 4);
  // west end: one teal window a storey, left of the middle
  for (let f = 0; f < fl; f++) F.window('f:highTeal', [3, 22.5, 23, 31], -e - 0.03, -w * 0.16, f * fh + 0.56, { W: 2.2, H: 1.6, end: -1 });
  if (b.name === '文华苑2号楼') { const [x, z] = F.at(-e - 0.06, w * 0.12), n = F.at(-1, 0), c = F.at(0, 0); K.addSign('H2', x, 3 * fh + 1.6, z, n[0] - c[0], n[1] - c[1], 0.8, { color: '#6b4a1e', bg: '#d8b65a', metal: 0.4, fs: 60 }); }
  // stair tower at the north-east corner, one storey higher; its bands step down towards the north
  const t0 = e - 0.05, t1 = e + 1.7, n0 = -w - 0.4, n1 = w * 0.12, H = h + fh, k = (n1 - n0) / 3;
  F.hit(t0 - 3, t1, n0, n1, 0, H); F.box(END, t0 - 3, t1, n0, n1, h, H, 'fblr'); F.box(END, t0, t1, n0, n1, 0, h, 'fbr'); K.addCap('roof:light', [F.at(t0 - 3, n0), F.at(t1, n0), F.at(t1, n1), F.at(t0 - 3, n1)], H);
  for (let f = 1; f <= fl + 1; f++) {
    const y = f * fh - 1.12 + 0.6, d = 1.2, g = t1 + 0.12, top = f === fl + 1 ? 1.6 : 1.12;
    for (const [a, z, ya, yb] of [[n1, n1 - k, y, y], [n1 - k, n1 - 2 * k, y, y - d], [n1 - 2 * k, n0, y - d, y - d]]) {
      F.quad(CREAM, [g, a, ya, 0, 0], [g, z, yb, 0.8, 0], [g, z, yb + top, 0.8, 0.28], [g, a, ya + top, 0, 0.28], [1, 0, 0]);
      if (!K.low) F.quad(CREAM, [g, a, ya + top, 0, 0], [g, z, yb + top, 0.8, 0], [t1, z, yb + top, 0.8, 0.05], [t1, a, ya + top, 0, 0.05], [0, 0, 1]);
    }
    F.window('f:highTeal', [3, 22.5, 23, 31], t1 + 0.04, n1 - k * 0.55, (f - 1) * fh + 0.75, { W: 1.5, H: 1.3, end: 1 });
    F.window('f:highTeal', [3, 22.5, 23, 31], t0 + 0.8, n0 - 0.03, (f - 1) * fh + 0.9, { W: 0.8, H: 1.2, side: -1 });
  }
  ringBeam(K, CREAM, [F.at(t0 - 3.1, n0 - 0.1), F.at(t1 + 0.1, n0 - 0.1), F.at(t1 + 0.1, n1 + 0.1), F.at(t0 - 3.1, n1 + 0.1)], 0.3, H - 0.1, H + 0.5);
  // roof: collectors on 文华苑, white fan units on 文正苑 (satellite)
  if (wenhua) for (let v = -w + 2.6; v < w - 2; v += K.low ? 5.2 : 2.7) for (let u = -e + 6; u < e - 11; u += 6.6) { const [x, z] = F.at(u, v); K.addBox('equip', x, h + 0.55, z, 5.2, 1.1, 0.16, ob.ang, 'roof:dark'); }
  else for (let u = -e + 9; u < e - 10; u += 9.5) { const [x, z] = F.at(u, w * 0.4); K.addBox('white', x, h, z, 5.4, 4.2, 2.1, ob.ang); const [cx, cz] = F.at(u + 3.6, w * 0.24); K.addBox('equip', cx, h, cz, 1.4, 2.6, 1.2, ob.ang); }
  for (const u of [-ob.L * 0.28, ob.L * 0.22]) { const [x, z] = F.at(u, -w * 0.56); K.addBox('f:plain', x, h, z, 6, 4.4, 2.6, ob.ang, 'roof:light'); }
  { const [x, z] = F.at(0, w + 0.2), [cx, cz] = F.at(0, w + 1.9); K.addBox('f:hallTeal', x, 0, z, 7, 0.4, 3.4, ob.ang); K.addBox(CREAM, cx, 3.4, cz, 9.5, 3.6, 0.35, ob.ang); }
  b.h = H + 0.5;
}

// Front of the hall between 文华苑 2 and 3: bulging in its north half, hollow at the entrance (r04).
export function waveFront([ax, az], [bx, bz], out, n = 14) {
  const l = Math.hypot(bx - ax, bz - az), nx = (bz - az) / l * out, nz = -(bx - ax) / l * out;
  return Array.from({ length: n + 1 }, (_, i) => { const t = i / n, d = t < 0.52 ? 2.2 * Math.sin(Math.PI * t / 0.52) ** 1.2 : -1.3 * Math.sin(Math.PI * (t - 0.52) / 0.48); return [ax + (bx - ax) * t + nx * d, az + (bz - az) * t + nz * d]; });
}
// letters take the sky light of the walls they stand before
// `own`: enamel letters that stay white in the shade
const lit = (sign, own = 0) => { if (!sign) return; const m = sign.material; m.userData.facade = true; m.userData.own = own; };
// Two pairs of doors in slim frames at the head of the steps, the panes between them clear (r04). u along the front, v out of it.
function entrance(K, at, ang) {
  const F = frame(K, ...at(0, 0.62), ang), s = Math.sign((F.at(0, 1)[0] - F.at(0, 0)[0]) * (at(0, 1)[0] - at(0, 0)[0]) + (F.at(0, 1)[1] - F.at(0, 0)[1]) * (at(0, 1)[1] - at(0, 0)[1])), y0 = 0.44, y1 = 3.45, box = (key, u0, u1, a, b, y2, y3, f) => F.box(key, u0, u1, Math.min(a * s, b * s), Math.max(a * s, b * s), y2, y3, f);
  F.line('f:ribbonGlass', -3.3, 3.3, 0, y0, y1, s); F.hit(-3.3, 3.3, -0.1, 0.1, 0, y1);
  for (const u of [-3.3, 3.3]) box('hdorm:door', u - 0.09, u + 0.09, -0.6, 0.06, y0, y1 + 0.12, 'fblr'); box('hdorm:door', -3.3, 3.3, -0.6, 0.06, y1, y1 + 0.12, 'fbtd'); box('hdorm:door', -3.2, 3.2, 0, 0.05, 2.62, 2.72, 'fbtd');
  for (const u of [-2.2, -1.1, 0, 1.1, 2.2]) box('hdorm:door', u - 0.04, u + 0.04, 0, 0.05, y0, y1, 'fblr'); for (const u of [-1.24, -0.96, 0.96, 1.24]) box('trim:grey', u - 0.02, u + 0.02, 0.05, 0.1, y0 + 0.8, y0 + 1.4, 'fblr');
}
export function linkHall(K, b) {
  mats(K); wallMat(K, 'hdorm:board', '#d9432a', { roughness: 0.6 }); wallMat(K, 'hdorm:film', '#c9803f', { roughness: 0.45 }); K.mat('hdorm:step', '#b4aea3', { roughness: 0.9 }); K.MAT['hdorm:step'].userData.fill = 1; wallMat(K, 'hdorm:door', '#4d736b', { roughness: 0.6 });
  const p = b.p, h = 3.9, out = K.insetPoly(p, -0.75), front = b.plan.front, low = K.low;
  K.addWalls('f:hallTeal', p, 0.3, h); K.addWalls('granite', K.insetPoly(p, -0.06), 0, 0.32);
  K.addWalls(CREAM, out, h, h + 1.6); K.addCap(CREAM, out, h, true, [K.insetPoly(p, 0.1)]); K.addCap('roof:light', out, h + 1.2);
  const rail = K.insetPoly(out, 0.12); ringBeam(K, CREAM, rail, 0.4, h + 2.15, h + 2.45); if (!low) ringBeam(K, CREAM, out, 0.4, h + 1.55, h + 1.6);
  for (let i = 0; i < rail.length; i++) { // bars and posts under the beam
    const a = rail[i], c = rail[(i + 1) % rail.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]); if (l < 0.05) continue;
    railLine(K, [a, c], h + 1.6, h + 2.15);
    const n = Math.max(1, Math.round(l / (low ? 8 : 4))); if (l > 3 || i % (low ? 4 : 2) === 0) for (let k = 0; k < n; k++) K.addBox(CREAM, a[0] + (c[0] - a[0]) * k / n, h + 1.55, a[1] + (c[1] - a[1]) * k / n, 0.34, 0.34, 0.62, Math.atan2(c[1] - a[1], c[0] - a[0]));
  }
  if (front) {
    const cum = K.cumLen(front), L = cum[cum.length - 1], S = (t) => K.sampleAt(front, cum, L * t), dir = (q) => { const a = S(Math.max(0, q - 0.02)), c = S(Math.min(1, q + 0.02)), l = Math.hypot(c.x - a.x, c.z - a.z); return [(c.x - a.x) / l, (c.z - a.z) / l]; };
    const film = (t0, t1) => { const a = S(t0), c = S(t1), [dx, dz] = dir((t0 + t1) / 2), nx = -dz * b.plan.out, nz = dx * b.plan.out, B = K.buf('hdorm:film'), q = (r, y) => [r.x + nx * 0.06, y, r.z + nz * 0.06, 0, 0]; for (const [y0, y1] of [[0.4, 1.4], [1.48, 2.6], [2.68, h - 0.1]]) B.quadO(q(a, y0), q(c, y0), q(c, y1), q(a, y1), nx, 0, nz); };
    const m = Math.round(L * 0.52 / 1.75); for (let i = 1; i < m; i++) film(i / m * 0.52 + 0.0015, (i + 1) / m * 0.52 - 0.0015);
    // flat canopy over the entrance, two lanterns, steps down to the forecourt, letters on struts over the beam
    const c = S(0.74), [dx, dz] = dir(0.74), nx = -dz * b.plan.out, nz = dx * b.plan.out, ang = Math.atan2(dz, dx), at = (u, v) => [c.x + dx * u + nx * v, c.z + dz * u + nz * v], W = 15;
    { const [x, z] = at(0, 1.6); K.addBox(CREAM, x, h - 0.05, z, W, 4.6, 0.4, ang); K.addCap('white', K.rectPoly(x, z, W - 0.3, 4.4, ang), h - 0.07, true); }
    for (const u of [-3.4, 3]) { const [x, z] = at(u, 2.7); K.addCyl('gold', x, h - 0.62, z, 0.02, 0.55, 4); K.addCyl('hdorm:board', x, h - 1.2, z, 0.26, 0.3, 10, 0.36); K.addCyl('hdorm:board', x, h - 0.9, z, 0.36, 0.28, 10, 0.24); K.addCyl('gold', x, h - 1.42, z, 0.09, 0.22, 6); }
    for (let i = 0; i < 4; i++) { const v = 3.4 - i * 0.38, [x, z] = at(0, v / 2 + 0.7); K.addBox('hdorm:step', x, 0, z, W - 2, v, 0.11 * (i + 1), ang); }
    entrance(K, at, ang);
    for (const u of [-W / 2 + 0.7]) { const [ax, az] = at(u - 0.2, 1.2), [ex, ez] = at(u - 6.2, 1.7); for (const y of [0.55, 1]) K.addBeam('metal', [ax, y, az], [ex, y - 0.25, ez], 0.06); for (const t of [0, 0.33, 0.66, 1]) K.addCyl('metal', ax + (ex - ax) * t, 0, az + (ez - az) * t, 0.035, 1 - 0.25 * t, 5); }
    { const [x, z] = at(-W / 2 - 4.6, 3.6); K.addBox('hdorm:board', x, 0.1, z, 2.5, 0.35, 1.35, ang); ['文华苑', '匠行社区'].forEach((t, i) => lit(K.addSign(t, x + nx * 0.18, 1.08 - i * 0.44, z + nz * 0.18, nx, nz, 0.42, { color: '#ffffff', metal: 0, rough: 0.7, family: '"Noto Sans SC", sans-serif' }), 0.65)); }
    [...'文华苑'].forEach((ch, i) => { const t = 0.52 + i * 0.14, q = S(t), [ex, ez] = dir(t), mx = -ez * b.plan.out, mz = ex * b.plan.out, x = q.x + mx * 0.7, z = q.z + mz * 0.7; lit(K.addSign(ch, x, h + 3.25, z, mx, mz, 1.7, { color: '#ecc873', metal: 0.1, rough: 0.5 })); for (const u of [-0.35, 0.35]) K.addBeam('metal', [x + ex * u, h + 2.4, z + ez * u], [x + ex * u, h + 3, z + ez * u], 0.05); });
  }
  b.h = h + 2.45;
}

export function graduateHouse(K, b) {
  mats(K); 
  for (const v of b.volumes) {
    const { p, roof: h, role } = v, ob = K.obb(p);
    if (role === 'north' || role === 'south') {
      const F = frame(K, ob.cx, ob.cz, ob.ux < 0 ? ob.ang + Math.PI : ob.ang), e = ob.L / 2, w = ob.W / 2;
      bandedSlab(K, F, p, ob.L, ob.W, b.cls.fl, h / b.cls.fl, { long: 'highDark', end: DARK, band: SAND });
      for (let f = 0; f < b.cls.fl; f++) F.window('f:highTeal', [3, 22.5, 23, 31], -e - 0.03, 0.6, f * 3.2 + 0.62, { W: 1.3, H: 1.4, end: -1 });
      { const r = K.insetPoly(p, 0.15); railLine(K, [...r, r[0]], h + 0.45, h + 1.5); }
      { const [x, z] = F.at(-e + 11, -w * 0.3); K.addBox(SAND, x, h, z, 6.5, 5, 2.4, ob.ang, 'roof:light'); }
      for (let u = -e + 9.6; u < e - 6; u += 7.4) for (const d of [-1.7, 1.7]) { const [x, z] = F.at(u, w * 0.62 + d); K.addBox('equip', x, h + 0.5, z, 6.4, 2.4, 0.14, ob.ang, 'solar'); }
      continue;
    }
    if (role === 'stair') { K.addWalls(DARK, p, 0, h); for (let f = 1; f <= b.cls.fl; f++) band(K, SAND, p, 0.2, f * 3.2 - 1.12, f * 3.2, 'fdt'); K.addCap('roof:light', p, h); K.addParapet(SAND, p, h, v.parapet, 0.3); continue; }
    // low hall and wing: teal windows between dark piers, a cream band, a dark one above
    const g = h - 1.45; K.addWalls('f:hallTeal', p, 0.4, g); K.addWalls('granite', K.insetPoly(p, -0.08), 0, 0.42);
    K.addWalls(SAND, K.insetPoly(p, -0.45), g, g + 1.3); K.addCap(SAND, K.insetPoly(p, -0.45), g, true, [K.insetPoly(p, 0.05)]); K.addWalls(DARK, K.insetPoly(p, -0.6), g + 1.3, h + v.parapet); K.addCap(DARK, K.insetPoly(p, -0.6), g + 1.3, true, [K.insetPoly(p, 0.05)]);
    K.addWalls(DARK, K.insetPoly(p, -0.2), h, h + v.parapet, undefined, true); K.addCap(DARK, K.insetPoly(p, -0.6), h + v.parapet, false, [K.insetPoly(p, -0.2)]); K.addCap('roof:light', p, h);
    for (let i = 0; i < p.length; i++) { const e = K.edgeOutward(p, i), n = Math.max(1, Math.round(e.len / 4.5)); for (let k = 0; k < n; k++) { const t = k / n * e.len; K.addBox(DARK, e.a[0] + e.dx * t + e.nx * 0.12, 0.4, e.a[1] + e.dz * t + e.nz * 0.12, 0.9, 0.3, g - 0.4, Math.atan2(e.dz, e.dx)); } }
    if (role !== 'link') continue;
    // entrance towards the forecourt: a white frame set back, a glass canopy left of it, steps and a rail on the right
    const E = K.edgeFacing(p, 520, -315, 9), F = frame(K, E.mx, E.mz, Math.atan2(-E.nx, E.nz)), W = 3.4;
    for (const u of [-W, W]) F.box('dorm:frame', u - 0.25, u + 0.25, 0, 0.75, 0.3, g + 0.1, 'flr'); F.box('dorm:frame', -W - 0.25, W + 0.25, 0, 0.75, g - 0.35, g + 0.1, 'fd');
    F.sheet('f:hallTeal', -W + 0.25, W - 0.25, 0.32, 0.4, g - 0.35, [0, 0.75, 0.5, 1]);
    { const y = g + 0.35, B = K.buf('trim:grey'), q = (u, v, yy) => { const [x, z] = F.at(u, v); return [x, yy, z, 0, 0]; }; for (const [d, k] of [[0, 1], [-0.04, -1]]) B.quadO(q(-13.6, 0.4, y + d), q(-4.4, 0.4, y + d), q(-4.4, 2.5, y + 0.35 + d), q(-13.6, 2.5, y + 0.35 + d), 0, k, 0); for (let u = -13.2; u <= -4.6; u += 2.1) { const a = F.at(u, 0.4), c = F.at(u, 2.5); K.addBeam('metal', [a[0], y - 0.12, a[1]], [c[0], y + 0.26, c[1]], 0.09); } }
    for (let i = 0; i < 3; i++) { const [x, z] = F.at(0.8, (4.4 - i * 0.5) / 2 + 0.4); K.addBox('granite', x, 0, z, 16 - i * 0.6, 4.4 - i * 0.5, 0.14 * (i + 1), F.ang); }
    for (const v of [1.4, 4.2]) { const a = F.at(5, v), c = F.at(9.6, v); K.addBeam('metal', [a[0], 1.35, a[1]], [c[0], 1.35, c[1]], 0.05); for (const q of [a, c]) K.addCyl('metal', q[0], 0.3, q[1], 0.03, 1.05, 5); }
    for (let i = 0; i < 4; i++) { const [x, z] = F.at(-5.5 + i * 3.1, -5.4); K.addBox('equip', x, h, z, 1.7, 1.1, 1.9, F.ang); }
  }
  b.h = Math.max(...b.volumes.map((v) => v.maxY));
}
