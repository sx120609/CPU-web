// 体育馆 after the photograph s19 (from the north-east). The west and south sides were not photographed and stay plain.
import { tint, curve, leafKey, hedgeRow, hedgeKey } from './southKit.js';
import { southGlass } from './southCivic.js';

const O = [-47, 468], E = [0.960, 0.279], A = [-0.279, 0.960]; // u runs south along the hall, v east across it
const at = (u, v) => [O[0] + A[0] * u + E[0] * v, O[1] + A[1] * u + E[1] * v];
const DOORS = [{ u: -26, w: 6.4, roof: 8.9, main: 1 }, { u: 18.8, w: 4.3, roof: 6.2 }];

function materials(K) {
  const M = K.MAT, make = (key, fn) => { if (!M[key]?.userData?.south) { M[key] = fn(); M[key].userData.south = true; } };
  const canvas = (w, h, draw) => { const c = K.mkCanvas(w, h); draw(c.getContext('2d')); return c; };
  // standing ribs every half metre, from eave to eave
  const ribs = () => K.canvasTex(canvas(64, 8, (g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 8); for (let x = 0; x < 64; x += 8) { g.fillStyle = 'rgba(20,24,28,.34)'; g.fillRect(x, 0, 1.6, 8); g.fillStyle = 'rgba(20,24,28,.12)'; g.fillRect(x + 1.6, 0, 2, 8); } }));
  make('gymWest', () => K.plainMat('#b3b8b9', { map: ribs(), roughness: 0.65, metalness: 0.08 }));
  make('gymEast', () => K.plainMat('#bfc0c3', { map: M.gymWest.map, roughness: 0.65, metalness: 0.08 }));
  M.gymWest.userData.fill = M.gymEast.userData.fill = 1; // the wall below the crest is in the shade from noon on
  // the slats of the foot are of the same metal as the shell, with narrow gaps between them
  make('gymLouvre', () => K.plainMat('#bfc0c3', { roughness: 0.7, map: K.canvasTex(canvas(8, 64, (g) => { for (let i = 0; i < 2; i++) { const y = i * 32; g.fillStyle = '#dcdee0'; g.fillRect(0, y, 8, 32); g.fillStyle = '#f4f5f6'; g.fillRect(0, y, 8, 4); g.fillStyle = '#7f848a'; g.fillRect(0, y + 24, 8, 8); } })) }));
  M.gymLouvre.userData.fill = 1;
  // The glass end, 8 m by 24 m on the canvas: pale above, blue-green below 6 m; it faces north, away from the sun.
  make('gymGlass', () => {
    const S = K.low ? 0.5 : 1, W = 256, H = 768, rn = K.mulberry(619), y = (m) => H - m * 32, lights = K.mkCanvas(W * S, H * S), l = lights.getContext('2d'); l.scale(S, S); l.fillStyle = '#000'; l.fillRect(0, 0, W, H);
    const c = canvas(W * S, H * S, (g) => {
      g.scale(S, S);
      for (let j = 0; j < 11; j++) for (let i = 0; i < 5; i++) {
        const m = j * 2.2, dark = m < 5.5, v = (rn() - 0.5) * 18, [r, a, b] = dark ? [74, 118, 124] : [186, 206, 214]; g.fillStyle = `rgb(${r + v | 0},${a + v | 0},${b + v | 0})`; g.fillRect(i * 51.2, y(m + 2.2), 51.2, 70.4);
        if (rn() < 0.5) { l.fillStyle = `rgba(255,226,170,${0.35 + rn() * 0.4})`; l.fillRect(i * 51.2 + 3, y(m + 2.2) + 3, 45, 64); }
      }
      g.fillStyle = '#5d6d76'; for (let i = 0; i < 5; i++) g.fillRect(i * 51.2 - 1, 0, 2.4, H); for (let j = 0; j < 12; j++) g.fillRect(0, y(j * 2.2) - 1, W, 2.4);
    });
    const mat = K.plainMat('#ffffff', { map: K.canvasTex(c), roughness: 0.2, metalness: 0.15, emissive: 0xffffff, emissiveIntensity: 0 });
    mat.userData.nightMap = K.canvasTex(lights); mat.userData.rooms = true; K.nightMats?.push({ m: mat, k: 0.8 }); return mat;
  });
}

export function raiseGym(K, b) {
  materials(K);
  const { t, gl, sh } = tint(K), low = K.low, ang = Math.atan2(A[1], A[0]), P = (u, v, y) => { const [x, z] = at(u, v); return [x, y, z]; };
  const v0 = -40, vj = 10, v1 = 38, eave = 2.6, wc = -9, wTop = 21.5, wR = ((wc - v0) ** 2 + (wTop - eave) ** 2) / (2 * (wTop - eave)), wcy = wTop - wR;
  // The high roof runs out nearly flat over its eastern edge: from the lawn one sees the dark band and the fascia, no roof (s19).
  const hW = (v) => (v > wc ? wTop - ((v - wc) / (vj - wc)) ** 2 : wcy + Math.sqrt(Math.max(0, wR * wR - (v - wc) ** 2)));
  // towards its south end that edge bends down
  const sag = (u, v) => (v > wc && v <= vj + 0.02 ? 1.7 * K.clamp((u - 14) / 33, 0, 1) ** 2 * ((v - wc) / (vj - wc)) ** 2 : 0);
  const end = (v, m) => (v > vj + 1e-6 ? (m < 0 ? -36.6 : 39.4) : m < 0 ? -50 + 17 * K.smooth(6, v0, v) : 46 - 10 * K.smooth(6, v0, v));
  const yLow = 15.5, LV = 4.4; // crest of the eastern shell and top of its louvred foot, from the fit of s19 (within about a metre)
  // profiles across the hall as [v, y]; the eastern shell bulges out over its louvred foot
  const west = Array.from({ length: (low ? 20 : 30) + 1 }, (_, i, l = low ? 20 : 30) => { const v = v0 + (vj - v0) * i / l; return [v, hW(v)]; });
  const east = curve([[vj, yLow], [22.6, yLow - 0.2], [29.5, 13.8], [32.6, 12.5], [36, 10], [38, 6.8], [38, LV]], low ? 3 : 5);
  const quad = (key, a, b, c, d, n) => K.buf(key).quadO(a, b, c, d, ...n);
  for (const [key, line, x] of [['gymWest', west, -1], ['gymEast', east, vj + 0.01]]) {
    let arc = 0;
    for (let i = 0; i < line.length - 1; i++) {
      const [va, ya] = line[i], [vb, yb] = line[i + 1], seg = Math.hypot(vb - va, yb - ya), U = (v, m) => end(x > 0 ? 20 : v, m) + m, n = [-(yb - ya) * E[0], vb - va, -(yb - ya) * E[1]];
      const y = (u, v, h) => h - (x < 0 ? sag(u, v) : 0), q = (u, v, h, s) => [...P(u, v, y(u, v, h)), u / 4, s / 4], a0 = U(va, -1), a1 = U(va, 1), b0 = U(vb, -1), b1 = U(vb, 1), parts = x < 0 && vb > wc + 0.01 ? [0, 0.6, 0.7, 0.8, 0.9, 1] : [0, 1];
      for (let k = 0; k < parts.length - 1; k++) {
        const [f, e] = [parts[k], parts[k + 1]], c = [K.lerp(a0, a1, f), K.lerp(a0, a1, e), K.lerp(b0, b1, e), K.lerp(b0, b1, f)];
        quad(key, q(c[0], va, ya, arc), q(c[1], va, ya, arc), q(c[2], vb, yb, arc + seg), q(c[3], vb, yb, arc + seg), n);
        t.quad('#d9dad6', ...[[c[0], va, ya], [c[1], va, ya], [c[2], vb, yb], [c[3], vb, yb]].map(([u, v, h]) => P(u, v, y(u, v, h) - 0.3)), n.map((g) => -g));
      }
      // the pale rim of the shell at both ends
      for (const [m, ua, ub] of [[-1, a0, b0], [1, a1, b1]]) sh.quad('#d3d5d4', P(ua, va, y(ua, va, ya) + 0.02), P(ub, vb, y(ub, vb, yb) + 0.02), P(ub, vb, y(ub, vb, yb) - 0.32), P(ua, va, y(ua, va, ya) - 0.32), [A[0] * m, 0, A[1] * m]);
      // south end wall
      const s0 = end(x > 0 ? 20 : va, 1), s1 = end(x > 0 ? 20 : vb, 1), r = (u, v, h) => [...P(u, v, h), v / 4, h / 4];
      if (Math.abs(vb - va) > 0.02) quad('roof:metal', r(s0, va, 0), r(s1, vb, 0), r(s1, vb, y(s1, vb, yb)), r(s0, va, y(s0, va, ya)), [A[0], 0, A[1]]);
      { const p = at(s0, va), e = at(s1, vb); K.recWall(...p, ...e, 0, Math.min(ya, yb)); }
      arc += seg;
    }
  }
  const yHigh = hW(vj), w0 = end(vj, -1), w1 = end(vj, 1), e0 = -36.6, e1 = 39.4;
  // ---- north end: a glass wall over a dark recessed foot with columns ----
  const FOOT = 2.2, BACK = 1.4, gl2 = (u, v, y, s) => [...P(u, v, y), s / 8, y / 24];
  const profile = (line, u) => { let s = 0; for (let i = 0; i < line.length - 1; i++) { const [va, ya] = line[i], [vb, yb] = line[i + 1], ua = u(va), ub = u(vb), d = Math.hypot(vb - va, ub - ua), low2 = (v) => (v > 35.2 ? LV : FOOT); quad('gymGlass', gl2(ua, va, Math.min(low2(va), ya), s), gl2(ub, vb, Math.min(low2(vb), yb), s + d), gl2(ub, vb, yb, s + d), gl2(ua, va, ya, s), [-A[0], 0, -A[1]]); s += d; } };
  { // at the eastern corner the pale rim of the shell runs on to the ground and the glass begins right behind it (s19)
    const s = [-A[0], 0, -A[1]], rim = [[38, LV], [37.8, 2], [36.8, 0]], a = e0 - 1, g = e0 + 0.01;
    for (let i = 0; i < 2; i++) { const [v2, y2] = rim[i], [v3, y3] = rim[i + 1]; sh.quad('#d3d5d4', P(a, v3 - 0.4, y3), P(a, v3, y3), P(a, v2, y2), P(a, v2 - 0.4, y2), s); sh.quad('#a9adae', P(a, v3 - 0.4, y3), P(e0 + BACK, v3 - 0.4, y3), P(e0 + BACK, v2 - 0.4, y2), P(a, v2 - 0.4, y2), [-E[0], 0, -E[1]]); }
    const q = (v, y) => gl2(g, v, y, v - vj); quad('gymGlass', q(34.5, FOOT), q(37.45, FOOT), q(37.65, LV + 0.1), q(34.5, LV + 0.1), s);
    t.quad('#c9ccca', P(e0 - 0.15, 36.4, FOOT), P(e0 - 0.15, 37.42, FOOT), P(e0 - 0.15, 37.46, FOOT + 0.4), P(e0 - 0.15, 36.4, FOOT + 0.4), s); t.quad('#9fa3a4', P(e0 - 0.15, 36.4, FOOT), P(e0 - 0.15, 37.42, FOOT), P(e0 + BACK, 37.42, FOOT), P(e0 + BACK, 36.4, FOOT), [0, -1, 0]); t.quad('#c9ccca', P(e0 - 0.15, 36.4, FOOT + 0.4), P(e0 - 0.15, 37.46, FOOT + 0.4), P(e0, 37.46, FOOT + 0.4), P(e0, 36.4, FOOT + 0.4), [0, 1, 0]);
  }
  profile(west, (v) => end(v, -1)); profile(east.filter(([v], i, l) => !i || v > l[i - 1][0]).map(([v, y]) => [v > 30 ? v - 0.07 : v, y - 0.03]), () => e0); // just inside the shell; beside the cheek of the louvres it stops at their top
  for (const [a, c, u] of [[v0, vj, (v) => end(v, -1)], [vj, 36.4, () => e0]]) {
    const n = a < 0 ? 9 : 5;
    for (let i = 0; i < n; i++) {
      const va = a + (c - a) * i / n, vb = a + (c - a) * (i + 1) / n, ua = u(va), ub = u(vb), side = [-A[0], 0, -A[1]];
      gl.quad('#3a444a', P(ua + BACK, va, 0), P(ub + BACK, vb, 0), P(ub + BACK, vb, FOOT), P(ua + BACK, va, FOOT), side); { const p = at(ua + BACK, va), e = at(ub + BACK, vb); K.recWall(...p, ...e, 0, 4); }
      t.quad('#9fa3a4', P(ua - 0.15, va, FOOT), P(ub - 0.15, vb, FOOT), P(ub + BACK, vb, FOOT), P(ua + BACK, va, FOOT), [0, -1, 0]);
      t.quad('#c9ccca', P(ua - 0.15, va, FOOT), P(ub - 0.15, vb, FOOT), P(ub - 0.15, vb, FOOT + 0.4), P(ua - 0.15, va, FOOT + 0.4), side); t.quad('#c9ccca', P(ua - 0.15, va, FOOT + 0.4), P(ub - 0.15, vb, FOOT + 0.4), P(ub, vb, FOOT + 0.4), P(ua, va, FOOT + 0.4), [0, 1, 0]);
      const [x, z] = at(ua + 0.3, va + 0.3); t.box('#c5c8c7', x, 0, z, 0.5, 0.5, FOOT, ang);
    }
  }
  // flank of the taller hall where it runs past the other: glass to the north, sheet to the south
  { const q = (u, y) => gl2(u, vj, y, u - w0); quad('gymGlass', q(w0, 0), q(e0, 0), q(e0, yLow), q(w0, yLow), [E[0], 0, E[1]]); const r = (u, y) => [...P(u, vj, y), u / 4, y / 4]; quad('roof:metal', r(e1, 0), r(w1, 0), r(w1, yLow), r(e1, yLow), [E[0], 0, E[1]]); }
  gl.quad('#20262a', P(e0, vj, 0), P(e0 + BACK, vj, 0), P(e0 + BACK, vj, FOOT), P(e0, vj, FOOT), [E[0], 0, E[1]]); // up to the recessed foot of the lower hall
  for (const [ua, ub] of [[w0, e0 + BACK], [e1, w1]]) K.recWall(...at(ua, vj), ...at(ub, vj), 0, yLow);
  // dark clerestory between the two roofs under a pale fascia whose overhang runs out towards the south
  gl.quad('#374555', P(13, vj, yLow - 0.1), P(w1, vj, yLow - 0.1), P(w1, vj, yHigh - sag(w1, vj)), P(13, vj, yHigh), [E[0], 0, E[1]]); gl.quad('#374555', P(w0, vj, yLow - 0.1), P(13, vj, yLow - 0.1), P(13, vj, yHigh), P(w0, vj, yHigh), [E[0], 0, E[1]]);
  { const over = (u) => 0.12 + 1.5 * (w1 + 1 - u) / (w1 - w0 + 2), tip = (u) => Math.min(1, (w1 + 1 - u) / 14), h = (u) => 0.12 + 0.88 * tip(u), a = w0 - 1, c = w1 + 1, y1 = (u) => yHigh + 0.05 - sag(u, vj), F = '#d2d5d6', S = low ? 6 : Math.round((c - a) / 3);
    for (let i = 0; i < S; i++) { const ua = a + (c - a) * i / S, ub = a + (c - a) * (i + 1) / S - (low ? 0 : 0.07); sh.quad(i % 2 ? F : '#c9ccce', P(ua, vj + over(ua), y1(ua) - h(ua)), P(ub, vj + over(ub), y1(ub) - h(ub)), P(ub, vj + over(ub), y1(ub)), P(ua, vj + over(ua), y1(ua)), [E[0], 0, E[1]]); } for (const [ua, ub] of [[a, 14], [14, 24], [24, w1 - 13], [w1 - 13, c]]) for (const [col, d, up] of [['#8e9396', h, -1], ['#b3b7ba', () => 0, 1]]) sh.quad(col, P(ua, vj, y1(ua) - d(ua)), P(ub, vj, y1(ub) - d(ub)), P(ub, vj + over(ub), y1(ub) - d(ub)), P(ua, vj + over(ua), y1(ua) - d(ua)), [0, up, 0]);
    sh.quad(F, P(a, vj, y1(a) - h(a)), P(a, vj + over(a), y1(a) - h(a)), P(a, vj + over(a), y1(a)), P(a, vj, y1(a)), [-A[0], 0, -A[1]]); }
  // ---- east side: louvres that lean out to the edge of the shell, open at the two doors ----
  const foot = [[36.8, 0], [37.8, 2], [38, LV]], lv = (u, [v, y]) => [...P(u, v, y), u / 4, y / 0.6], cuts = [e0 - 1, ...DOORS.flatMap((d) => [d.u - d.w / 2, d.u + d.w / 2]), e1 + 1];
  for (let i = 0; i < cuts.length; i += 2) {
    const a = cuts[i], c = cuts[i + 1]; K.recWall(...at(a, 37.6), ...at(c, 37.6), 0, 6);
    for (let k = 0; k < 2; k++) quad('gymLouvre', lv(a, foot[k]), lv(c, foot[k]), lv(c, foot[k + 1]), lv(a, foot[k + 1]), [E[0], 0, E[1]]);
  }
  // a shadow joint and a narrow strip of sheet where the shell starts
  for (const [col, y0, y1, d] of [['#5c6167', LV - 0.12, LV + 0.02, 0.03], ['#c6c8ca', LV + 0.02, LV + 0.2, 0.05]]) sh.quad(col, P(e0, 38 + d, y0), P(e1, 38 + d, y0), P(e1, 38 + d, y1), P(e0, 38 + d, y1), [E[0], 0, E[1]]);
  const cheek = (u, m) => { const s = [A[0] * m, 0, A[1] * m]; sh.quad('#b4b7b8', P(u, 35, 0), P(u, foot[0][0], 0), P(u, foot[1][0], 2), P(u, 35, 2), s); sh.quad('#b4b7b8', P(u, 35, 2), P(u, foot[1][0], 2), P(u, foot[2][0], LV), P(u, 35, LV), s); };
  cheek(e1 + 1, 1);
  for (const { u, w, roof, main } of DOORS) {
    const a = u - w / 2, c = u + w / 2, back = 36.1, B = '#b7b9ba';
    K.facadeLine(southGlass(K), [at(a, back), at(c, back)], 0, 4);
    for (const [x, m] of [[a, 1], [c, -1]]) { t.quad('#9b9fa1', P(x, back, 0), P(x, 38, 0), P(x, 38, 4), P(x, back, 4), [A[0] * m, 0, A[1] * m]); K.recWall(...at(x, back), ...at(x, 38), 0, 4); }
    t.quad('#8d9193', P(a, back, 4), P(c, back, 4), P(c, 38, 4), P(a, 38, 4), [0, -1, 0]);
    if (main) { t.quad('#a3242a', P(u - 2.85, back + 0.12, 1.5), P(u - 0.2, back + 0.12, 1.5), P(u - 0.2, back + 0.12, 3.7), P(u - 2.85, back + 0.12, 3.7), [E[0], 0, E[1]]); for (const s of [-1, 1]) { const [x, z] = at(u + s * (w / 2 + 0.25), 37.7); t.box('#dcdedd', x, 0, z, 0.5, 1.6, 4.3, ang); } }
    else for (const s of [-1, 1]) t.beam('#dcdedd', P(u + s * (w / 2 + 0.6), 38.3, 0), P(u + s * (w / 2 + 0.1), 37.9, 4.3), 0.45);
    // wedge canopy: thin at the front, thick at the wall
    const l = u - roof / 2, r = u + roof / 2, p = (x, v, y) => P(x, v, y), up = [E[0] * 1.5, 3, E[1] * 1.5];
    t.quad(B, p(l, 38, 6.1), p(r, 38, 6.1), p(r, 41, 4.6), p(l, 41, 4.6), up); t.quad('#989c9e', p(l, 37.5, 4.3), p(r, 37.5, 4.3), p(r, 41, 4.3), p(l, 41, 4.3), [0, -1, 0]); t.quad('#c6c8c8', p(l, 41, 4.3), p(r, 41, 4.3), p(r, 41, 4.6), p(l, 41, 4.6), [E[0], 0, E[1]]);
    for (const [x, m] of [[l, -1], [r, 1]]) t.quad('#a3a6a8', p(x, 37.5, 4.3), p(x, 41, 4.3), p(x, 41, 4.6), p(x, 37.5, 6.3), [A[0] * m, 0, A[1] * m]);
  }
  { const [x, z] = at(-19.3, 37.95); K.addSign('体育馆', x, 1.95, z, E[0], E[1], 1.7, { color: '#f4f5f4', family: '"Noto Sans SC", sans-serif', weight: 700, metal: 0.1, rough: 0.6, glow: '#ffffff' }); }
  // west foot as before
  { const [x, z] = at(1.5, v0 + 0.2); K.addBox('gymWest', x, 0, z, 69, 0.5, eave + 0.2, ang, 'trim:grey'); }
  // ---- fan palms beside the main door, clipped hedge along the lawns ----
  const leaf = leafKey(K), rn = K.rnd ? K.rnd('gym palms') : K.mulberry(77), palm = (u, v, s) => {
    const [x, z] = at(u, v), stems = low ? 2 : 3;
    for (let k = 0; k < stems; k++) {
      const px = x + (rn() - 0.5) * 0.9 * s, pz = z + (rn() - 0.5) * 0.9 * s, h = (0.35 + rn() * 0.5) * s, n = low ? 8 : 13, B = K.buf(leaf), rays = low ? 4 : 8; t.cyl('#6d6252', px, 0, pz, 0.13, h, 6);
      // each leaf is a stalk with a fan of narrow blades that droop at their tips
      for (let i = 0; i < n; i++) {
        const a = i / n * 6.283 + rn() * 0.5, lift = 0.05 + rn() * 1.15, c = Math.cos(lift), e = [Math.cos(a) * c, Math.sin(lift), Math.sin(a) * c], w = [-Math.sin(a), 0, Math.cos(a)], r = (0.42 + rn() * 0.14) * s, hub = e.map((q, m) => q * r + [px, h, pz][m]), at2 = (q, m) => [px, h, pz][m] + q;
        B.tri([at2(-w[0] * 0.02, 0), h, at2(-w[2] * 0.02, 2), 0.5, 0.2], [at2(w[0] * 0.02, 0), h, at2(w[2] * 0.02, 2), 0.5, 0.2], [...hub, 0.5, 0.3]);
        for (let m = 0; m < rays; m++) {
          const q = (m / (rays - 1) - 0.5) * 2.7, dir = e.map((v2, d) => v2 * Math.cos(q) + w[d] * Math.sin(q)), side = e.map((v2, d) => w[d] * Math.cos(q) - v2 * Math.sin(q)), l = (0.52 - 0.08 * Math.abs(q)) * s, half = (low ? 0.085 : 0.05) * s, tip = dir.map((v2, d) => hub[d] + v2 * l - (d === 1 ? 0.12 * s : 0)), mid = dir.map((v2, d) => hub[d] + v2 * l * 0.55);
          B.tri([...hub, 0.5, 0.35], mid.map((v2, d) => v2 - side[d] * half).concat([0, 0.75]), [...tip, 0.5, 1]); B.tri([...hub, 0.5, 0.35], [...tip, 0.5, 1], mid.map((v2, d) => v2 + side[d] * half).concat([1, 0.6]));
        }
      }
    }
  };
  for (const [u, v, s] of [[-22.6, 41.2, 2.1], [-23.6, 41.8, 1.6], [-30.4, 40.7, 1.6], [-34.2, 40.8, 1.6]]) palm(u, v, s);
  for (const line of [[[45.2, 423], [35.6, 458.6]], [[20.6, 504.6], [12.4, 531.5]]]) { const l = K.offsetLine(line, -1.3); hedgeRow(K, hedgeKey(K, 'deep'), l, 1.1, 0.95); }
  b.h = wTop + 0.5;
}
