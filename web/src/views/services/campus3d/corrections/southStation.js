// 地铁中国药科大学站 and the line through it, after s27 (from the road below) and t05 (from the south-west).
import { tint, panels, hedgeRow, hedgeKey } from './southKit.js';
import { framedGlass, southGlass } from './southCivic.js';

// Heights from the camera fit of t05 and the panel grid in s27, good to about half a metre; the line runs level with the station.
export const DECK = 13.4;
const WHITE = '#e9eae7', CONC = '#aeaaa2', UNDER = '#aaa49a';
const DARK_NIGHT = '#c9202e';

export function raiseStation(K, b) {
  const { t, sh } = tint(K), low = K.low, ob = K.obb(b.p), { cx, cz, ux, uz, ang, L } = ob, glass = southGlass(K);
  const at = (u, v) => [cx + ux * u - uz * v, cz + uz * u + ux * v], P = (u, v, y) => { const [x, z] = at(u, v); return [x, y, z]; };
  const ring = (u, v, lu, lv) => K.rectPoly(...at(u, v), lu, lv, ang), side = (s) => [-uz * s, 0, ux * s];
  const box = (key, u, v, lu, lv, y0, h, cap) => { const [x, z] = at(u, v); K.addBox(key, x, y0, z, lu, lv, h, ang, cap); }, paint = (col, u, v, lu, lv, y0, h) => { const [x, z] = at(u, v); t.box(col, x, y0, z, lu, lv, h, ang); };
  const slab = (key, u, v, lu, lv, y0, h, cap) => { box(key, u, v, lu, lv, y0, h, cap); K.addCap(key, ring(u, v, lu, lv), y0, true); };
  const ne = Math.sign((-382 - cx) * -uz + (296.5 - cz) * ux) || 1; // the campus side
  const V = 9.4, B0 = 8.6, B1 = 13.6, LB = 132, yP = 14.2, yE = 17.8, rise = 3.3, Lr = 153, R = 9.6;
  // ---- the raised hall: white cladding along both sides over a coffered concrete floor on haunched columns ----
  const clad = panels(K, 'south:metro', { colour: '#e4e9eb', joint: '#9ea8ae', w: 2.66, h: 1.39, shade: 2, roughness: 0.42, fill: 0.67 });
  for (const s of [-1, 1]) {
    K.buf(clad).quadO([...P(-LB / 2, s * V, B0), 0, 0], [...P(LB / 2, s * V, B0), LB / 4, 0], [...P(LB / 2, s * V, B1), LB / 4, (B1 - B0) / 4], [...P(-LB / 2, s * V, B1), 0, (B1 - B0) / 4], ...side(s));
    K.recWall(...at(-LB / 2, s * V), ...at(LB / 2, s * V), B0, B1);
    t.quad(WHITE, P(-LB / 2, s * V, B1), P(LB / 2, s * V, B1), P(LB / 2, s * (V - 0.5), B1), P(-LB / 2, s * (V - 0.5), B1), [0, 1, 0]);
  }
  for (const s of [-1, 1]) t.quad('#d9d2cc', P(s * LB / 2, -V, B0), P(s * LB / 2, V, B0), P(s * LB / 2, V, B1), P(s * LB / 2, -V, B1), [ux * s, 0, uz * s]);
  sh.on('#8f897f', (key) => K.addCap(key, ring(0, 0, LB, 2 * V), B0 + 0.8, true));
  const PIER = 11.5, U0 = -LB / 2 + 2.75; // a pair of columns every 11.5 m, one more beam between them
  for (let u = U0; u <= LB / 2; u += PIER / 2) sh.slab(UNDER, ring(u, 0, 0.42, 2 * V - 0.04), B0 + 0.02, B0 + 0.8);
  for (const v of [-V + 0.25, -3, 3, V - 0.25]) sh.slab(UNDER, ring(0, v, LB - 0.1, 0.42), B0 + 0.05, B0 + 0.8);
  for (let u = U0; u <= LB / 2; u += PIER) for (const s of [-1, 1]) {
    const v = s * 5, W = 1.2, y1 = B0 + 0.02, y0 = y1 - 1.7; { const [x, z] = at(u, v); sh.box(CONC, x, 0, z, W, 1.6, y0 + 0.02, ang); }
    // the head widens towards the edge of the hall
    const a = v - 0.8, c = v + 0.8, a1 = v - (s < 0 ? 3.4 : 1.4), c1 = v + (s > 0 ? 3.4 : 1.4);
    for (const m of [-1, 1]) sh.quad(CONC, P(u + m * W / 2, a, y0), P(u + m * W / 2, c, y0), P(u + m * W / 2, c1, y1), P(u + m * W / 2, a1, y1), [ux * m, 0, uz * m]);
    for (const [q, q1, m] of [[a, a1, -1], [c, c1, 1]]) sh.quad(CONC, P(u - W / 2, q, y0), P(u + W / 2, q, y0), P(u + W / 2, q1, y1), P(u - W / 2, q1, y1), [side(m)[0], -0.6, side(m)[2]]);
  }
  // clipped hedges at the foot of both rows of columns, with gaps to walk through (s27)
  for (const s of [-1, 1]) for (let u = U0 - 2.5; u < LB / 2; u += PIER * 2) { const e = Math.min(u + PIER * 2 - 2.4, LB / 2 + 2), l = [at(u, s * 5), at(e, s * 5)]; hedgeRow(K, hedgeKey(K, 'deep'), l, 2.2, 0.75); }
  // ---- tracks and platforms ----
  slab('concrete', 0, 0, Lr - 6, 10.5, DECK - 1.2, 1.2);
  for (const o of [-2.1, 2.1]) { bed(K, [at(-Lr / 2 + 3, o), at(Lr / 2 - 3, o)], DECK + 0.03); for (const r of [-0.72, 0.72]) box('dark', 0, o + r, Lr - 8, 0.14, DECK, 0.2); }
  for (const s of [-1, 1]) {
    box('concrete', 0, s * 7.05, LB - 4, 3.6, DECK - 1.2, yP - DECK + 1.2, 'deck');
    // clear railing, two white tubes and the bent ribs that hang from the roof edge over it
    box('glassClear', 0, s * (V - 0.2), LB - 1, 0.08, B1, 1.5);
    for (const y of [B1 + 0.95, B1 + 2.3]) t.beam(WHITE, P(-LB / 2, s * (V + 0.35), y), P(LB / 2, s * (V + 0.35), y), 0.32);
    for (let u = -LB / 2 + 4.5; u <= LB / 2 - 4; u += 8.2) {
      const line = [[V + 0.62, B1 - 1.7], [V + 0.66, B1 + 0.4], [V + 0.74, B1 + 1.9], [V + 0.6, B1 + 3.2], [V + 0.05, B1 + 4.1], [V - 1.1, B1 + 4.8]];
      for (let i = 0; i < line.length - 1; i++) { const [va, ya] = line[i], [vb, yb] = line[i + 1], D = 0.24, W = 0.26, o = (m, v, y, d) => P(u + m * W, s * (v + d), y);
        for (const m of [-1, 1]) t.quad(WHITE, o(m, va, ya, -D), o(m, va, ya, D), o(m, vb, yb, D), o(m, vb, yb, -D), [ux * m, 0, uz * m]);
        t.quad(WHITE, o(-1, va, ya, D), o(1, va, ya, D), o(1, vb, yb, D), o(-1, vb, yb, D), side(s)); t.quad('#cfd1ce', o(-1, va, ya, -D), o(1, va, ya, -D), o(1, vb, yb, -D), o(-1, vb, yb, -D), side(-s)); }
      const [x, z] = at(u, s * (V + 0.42)); t.box('#dfe1de', x, B1 - 1.95, z, 0.6, 0.95, 1.05, ang); t.quad('#b9bcb9', P(u - 0.3, s * (V - 0.05), B1 - 1.95), P(u + 0.3, s * (V - 0.05), B1 - 1.95), P(u + 0.3, s * (V + 0.9), B1 - 1.95), P(u - 0.3, s * (V + 0.9), B1 - 1.95), [0, -1, 0]);
    }
    // screens at the back of the platforms; the ends stay open for the trains
    const q = [at(-LB / 2 + 3, s * 8.55), at(LB / 2 - 3, s * 8.55)]; if (s > 0) q.reverse(); K.facadeLine(glass, q, yP, yP + 2.1);
    for (let u = -LB / 2 + 4.5; u <= LB / 2 - 4; u += 16.4) paint(WHITE, u, s * 8.2, 0.4, 0.4, yP, yE + 0.6 - yP);
  }
  // ---- roof: an arched sheet with standing seams, a strip of glass on the crown and white edges ----
  if (!K.MAT.stationRoof?.userData?.south) {
    const c = K.mkCanvas(32, 4), g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, 32, 4); g.fillStyle = 'rgba(16,22,28,.42)'; g.fillRect(0, 0, 4, 4); g.fillStyle = 'rgba(16,22,28,.14)'; g.fillRect(4, 0, 5, 4);
    K.MAT.stationRoof = K.plainMat('#8b939a', { map: K.canvasTex(c), roughness: 0.5, metalness: 0.12 }); K.MAT.stationRoof.userData.south = true;
  }
  const NV = low ? 10 : 14, RP = (u, q, dy = 0) => { const p = P(u, R * q, yE + rise * (1 - q * q) + dy); return [...p, u / 0.6, q * 2]; };
  for (let j = 0; j < NV; j++) {
    const a = -1 + 2 * j / NV, c = -1 + 2 * (j + 1) / NV, mid = Math.abs(a + c) / 2 < 0.12, U = Lr / 2 - R;
    for (const [u0, u1, clear] of [[-Lr / 2, -U, 0], [-U, U, mid], [U, Lr / 2, 0]]) {
      K.buf(clear ? 'glass:roof' : 'stationRoof').quadO(RP(u0, a), RP(u1, a), RP(u1, c), RP(u0, c), 0, 1, 0);
      if (!clear) sh.quad('#d6d8d6', RP(u0, a, -0.25), RP(u1, a, -0.25), RP(u1, c, -0.25), RP(u0, c, -0.25), [0, -1, 0]);
    }
    for (const m of [-1, 1]) { const u = m * Lr / 2, o = m * 0.25; t.quad(WHITE, RP(u + o, a, -0.4), RP(u + o, c, -0.4), RP(u + o, c, 0.14), RP(u + o, a, 0.14), [ux * m, 0, uz * m]); t.quad(WHITE, RP(u - o, a, 0.14), RP(u - o, c, 0.14), RP(u + o, c, 0.14), RP(u + o, a, 0.14), [0, 1, 0]); }
  }
  for (const s of [-1, 1]) { const q = (u, y, o = 0) => P(u, s * (R + o), y); t.quad(WHITE, q(-Lr / 2, yE - 0.75), q(Lr / 2, yE - 0.75), q(Lr / 2, yE + 0.05), q(-Lr / 2, yE + 0.05), side(s)); sh.quad('#c4c7c6', q(-Lr / 2, yE - 0.75), q(Lr / 2, yE - 0.75), q(Lr / 2, yE - 0.75, -0.9), q(-Lr / 2, yE - 0.75, -0.9), [0, -1, 0]); }
  // raked tubes at both ends, from the edge of the deck out past the roof
  for (const m of [-1, 1]) for (const s of [-1, 1]) {
    const e = m * Lr / 2; t.beam(WHITE, P(e + m * 5.6, s * 4.2, yE + 2.7), P(e - m * 5, s * (R + 0.2), DECK - 0.4), 0.42); t.beam(WHITE, P(e + m * 3.2, s * 5.4, yE + 0.7), P(e - m * 6.4, s * (R + 0.2), DECK - 1), 0.42);
    t.beam(WHITE, P(e + m * 5.6, s * 4.2, yE + 2.7), P(e, s * 5.2, yE + rise * 0.7), 0.22); t.beam(WHITE, P(e + m * 3.2, s * 5.4, yE + 0.7), P(e, s * 7.6, yE + rise * 0.35), 0.22);
  }
  for (const m of [-1, 1]) t.beam(WHITE, P(m * (Lr / 2 + 5.6), -4.2, yE + 2.7), P(m * (Lr / 2 + 5.6), 4.2, yE + 2.7), 0.22);
  // ---- name on both long sides, off centre ----
  const img = nameBoard(K); for (const s of [-1, 1]) { const [x, z] = at(s * -ne * 0 + (s === ne ? -14 : 14), s * (V + 0.02)), m = K.addImageSign?.(img, x, B0 + 1.95, z, -uz * s, ux * s, 2.7, { glow: '#ff4a4a' })?.material; if (m) { m.metalness = 0; m.roughness = 0.6; } }
  // ---- exits ----
  const sign = (text, u, v, y, h, s) => { const [x, z] = at(u, v); K.addSign(text, x, y, z, -uz * s, ux * s, h, { color: '#ffffff', bg: '#0a8fc7', family: '"Noto Sans SC", sans-serif', weight: 700, metal: 0, glow: '#ffffff' }); };
  const yC = 9.1, STEPS = low ? 18 : 24, RUN = 24 / STEPS;
  const exit = (px, pz, s, len, label, porch) => {
    const u = (px - cx) * ux + (pz - cz) * uz, va = V, v1 = 8.5 + len, vm = s * (va + v1) / 2, l = v1 - va;
    slab('concrete', u, vm, 7.5, l, yC - 0.45, 0.45);
    for (const m of [-1, 1]) box('f:glassGrey', u + m * 3.55, vm, 0.25, l, yC, 3.4);
    box('trim:white', u, vm, 8.2, l, yC + 3.4, 0.45, 'trim:white');
    for (let k = 6; k <= l; k += 11) { const [x, z] = at(u, s * (va + k)); sh.box(CONC, x, 0, z, 1, 1, yC - 0.45, ang); }
    const vt = s * (v1 + 4.5);
    box('f:glassGrey', u, vt, 9, 9, 0, yC + 3.4, 'trim:white'); box('trim:white', u, vt, 9.6, 9.4, yC + 3.4, 0.5, 'trim:white');
    if (porch) { box('trim:white', u, s * (v1 + 11), 9, 4.5, 3.2, 0.35, 'trim:white'); for (const m of [-1, 1]) box('metal', u + m * 4.2, s * (v1 + 12.8), 0.18, 0.18, 0, 3.2); }
    // glass doors, lit from inside at night
    framedGlass(K, at(u + 2.4 * s, s * (v1 + 9.03)), at(u - 2.4 * s, s * (v1 + 9.03)), 0.05, 2.7, { n: 4, rail: 1.05, w: 0.1 });
    { const a = at(u - 2, s * (v1 + 10)), c = at(u + 2, s * (v1 + 10)); K.light(a, c, { r: 12, k: 0.8, soft: 5, high: 5 }); }
    sign(label, u, s * (v1 + 9.05), 3.5, 1.1, s);
  };
  exit(-300, 371, ne, 23.5, '1 号口'); exit(-347, 437, -ne, 22.5, '2 号口', true);
  // covered stairs down from the bridge ends, along the line
  const stair = (u0, v, dir) => {
    for (let k = 0; k < STEPS; k++) { const y = yC * (1 - (k + 0.5) / STEPS), u = u0 + dir * (k + 0.5) * RUN; box('concrete', u, v, RUN, 4.4, Math.max(0, y - 0.6), Math.min(y, 0.6), 'deck'); box('trim:white', u, v, RUN + 0.02, 5.6, y + 3.1, 0.28, 'trim:white'); for (const m of [-2.3, 2.3]) box('glassClear', u, v + m, RUN, 0.08, y, 1.15); if (k % 3 === 1) for (const m of [-2.5, 2.5]) box('metal', u, v + m, 0.16, 0.16, 0, y + 3.1); }
  };
  { const u = (x, z) => (x - cx) * ux + (z - cz) * uz; stair(u(-300, 371) - 4.5, ne * 36.5, -1); stair(u(-347, 437) + 4.5, -ne * 31.5, 1); }
  b.h = yE + rise + 0.5;
}

// Emblem, name and English name in one picture, 17 m by 3 m.
function nameBoard(K) {
  const S = K.low ? 45 : 90, c = K.mkCanvas(17 * S, 3 * S), g = c.getContext('2d'); g.scale(S, S); g.fillStyle = DARK_NIGHT;
  const x = 1.2, y = 1.5; for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * Math.PI * 0.4; g.beginPath(); g.arc(x + Math.cos(a) * 0.5, y + Math.sin(a) * 0.5, 0.47, 0, 7); g.fill(); } g.beginPath(); g.arc(x, y, 0.6, 0, 7); g.fill();
  g.strokeStyle = '#ffffff'; g.lineWidth = 0.13; g.lineCap = 'round'; for (const [a, b, d] of [[-0.3, 0.32, -0.2], [0, 0.45, -0.42], [0.3, 0.32, -0.2]]) { g.beginPath(); g.moveTo(x + a, y + b); g.lineTo(x + a, y + d); g.stroke(); } g.beginPath(); g.arc(x, y - 0.12, 0.34, Math.PI, 0); g.stroke();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  // set at a hundred times the size: canvas fonts under a pixel do not draw
  g.scale(0.01, 0.01); g.font = '900 150px "Noto Sans SC", sans-serif'; [...'中国药科大学站'].forEach((ch, i) => g.fillText(ch, 345 + i * 198, 108));
  g.font = 'italic 700 46px "Noto Sans SC", Arial, sans-serif'; g.fillText('China Pharmaceutical University Station', 940, 238);
  return c;
}

// Ballast with sleepers, two metres and a half wide.
function bed(K, line, y) {
  const key = 'south:ballast';
  if (!K.MAT[key]?.userData?.south) {
    const c = K.mkCanvas(64, 32), g = c.getContext('2d'), rn = K.mulberry(88); g.fillStyle = '#6b5f58'; g.fillRect(0, 0, 64, 32); for (let i = 0; i < 260; i++) { g.fillStyle = rn() < 0.5 ? 'rgba(0,0,0,.16)' : 'rgba(255,240,225,.12)'; g.fillRect(rn() * 64, rn() * 32, 2, 1.5); } g.fillStyle = '#8f8880'; g.fillRect(4, 6, 56, 11);
    K.MAT[key] = K.plainMat('#ffffff', { map: K.canvasTex(c), roughness: 0.95 }); K.MAT[key].userData.south = true;
  }
  ribbon(K, key, K.offsetLine(line, -1.3), K.offsetLine(line, 1.3), y, y, 0.65, [0, 1, 0]);
}
// A strip between two lines of equal length; v runs across, u along with `tile` metres to the picture.
function ribbon(K, key, a, b, ya, yb, tile, n) {
  let s = 0; const B = K.buf(key);
  for (let i = 0; i < a.length - 1; i++) {
    const l = Math.hypot(a[i + 1][0] - a[i][0], a[i + 1][1] - a[i][1]); if (l < 0.02) continue; const u0 = s / tile, u1 = (s + l) / tile, dx = (a[i + 1][0] - a[i][0]) / l, dz = (a[i + 1][1] - a[i][1]) / l; s += l;
    const m = n.length ? n : [dz * n.s, 0, -dx * n.s], q = (p, y, u, v) => (n.length ? [p[0], y, p[1], v, u] : [p[0], y, p[1], u, v]);
    B.quadO(q(a[i], ya, u0, 0), q(a[i + 1], ya, u1, 0), q(b[i + 1], yb, u1, 1), q(b[i], yb, u0, 1), ...m);
  }
}

// The metro viaduct: parapets with joints, glass noise screens with pale blue posts, masts, brown track beds. app.js draws
// the deck, piers and rails and leaves the rest out for a line that is `dressed`.
export function dressMetro(K, rails, station) {
  const line = rails.find((r) => r.t === 'subway' && r.ly === 2); if (!line) return;
  const { t } = tint(K), low = K.low, ob = K.obb(station), near = (x, z, m) => Math.abs((x - ob.cx) * ob.ux + (z - ob.cz) * ob.uz) < m && Math.abs(-(x - ob.cx) * ob.uz + (z - ob.cz) * ob.ux) < 30;
  const pts = line.p.filter((q) => Math.hypot(q[0], q[1]) < 3600), cum = K.cumLen(pts), len = cum[cum.length - 1];
  const key = 'south:screen';
  if (!K.MAT[key]?.userData?.south) {
    const c = K.mkCanvas(128, 128), g = c.getContext('2d'); g.fillStyle = 'rgba(196,220,232,.34)'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#b4cfe4'; g.fillRect(0, 0, 7, 128); g.fillRect(0, 0, 128, 7); g.fillRect(0, 112, 128, 16);
    const tex = K.canvasTex(c); tex.wrapT = K.THREE.ClampToEdgeWrapping;
    K.MAT[key] = K.plainMat('#ffffff', { map: tex, transparent: true, depthWrite: false, side: K.THREE.DoubleSide, roughness: 0.3 }); K.MAT[key].userData.south = true;
  }
  // the line in steps, with the stretch inside the station cut out
  const runs = [[]]; for (let s = 0; s <= len; s += 12) { const q = K.sampleAt(pts, cum, Math.min(s, len)); if (near(q.x, q.z, 67)) { if (runs[runs.length - 1].length) runs.push([]); continue; } runs[runs.length - 1].push([q.x, q.z]); }
  for (const run of runs) if (run.length > 1) { t.on('#6f655e', (k) => ribbon(K, k, K.offsetLine(run, -4.96), K.offsetLine(run, 4.96), DECK + 0.04, DECK + 0.04, 4, [0, 1, 0])); for (const o of [-2.1, 2.1]) bed(K, K.offsetLine(run, o), DECK + 0.08); }
  for (const run of runs) if (run.length > 1) for (const s of [-1, 1]) {
    const off = (d) => K.offsetLine(run, s * d), out = off(5.3), inn = off(4.95), mid = off(5.12), paint = (col, a, b, ya, yb, n) => t.on(col, (k) => ribbon(K, k, a, b, ya, yb, 4, n));
    paint('#d9d2cc', out, out, DECK - 1.75, DECK + 1, { s: -s }); paint('#c6c0ba', inn, inn, DECK, DECK + 1, { s }); paint('#e2dcd6', out, inn, DECK + 1, DECK + 1, [0, 1, 0]);
    const close = mid.filter((q) => Math.hypot(q[0] + 330, q[1] - 400) < (low ? 700 : 1500)); if (close.length > 1) ribbon(K, key, close, close, DECK + 1, DECK + 2.9, 2, { s: -s });
  }
  for (let s = 20; s < len; s += 40) {
    const q = K.sampleAt(pts, cum, s), m = Math.round(s / 40) % 2 ? 1 : -1; if (near(q.x, q.z, 74) || Math.hypot(q.x + 330, q.z - 400) > (low ? 500 : 1100)) continue;
    const x = q.x - q.dz * 4.7 * m, z = q.z + q.dx * 4.7 * m, ang = Math.atan2(q.dz, q.dx); t.box('#e3e4e1', x, DECK, z, 0.26, 0.26, 6.6, ang); t.beam('#e3e4e1', [x, DECK + 6.1, z], [q.x - q.dz * 1.6 * m, DECK + 5.7, q.z + q.dx * 1.6 * m], 0.13);
    if (!low) { t.beam('#c9ccca', [x, DECK + 5.1, z], [q.x - q.dz * 2.4 * m, DECK + 5.8, q.z + q.dx * 2.4 * m], 0.08); for (const o of [-1, 1]) for (let d = 0; d < 10; d++) { const p = K.sampleAt(pts, cum, Math.min(len, s + d * 4)); if (Math.hypot(p.x + 330, p.z - 400) < 260 && !near(p.x, p.z, 68)) t.box('#a39d97', p.x - p.dz * 5.31 * o, DECK - 1.7, p.z + p.dx * 5.31 * o, 0.05, 0.03, 2.65, Math.atan2(p.dz, p.dx)); } }
  }
}
