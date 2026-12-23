// 1936广场 and the forecourt of the museum: flagpole, landscape rock, walled beds and steps along 以诚路, tree pits, hedges.
// Positions from satellite imagery (December 2026) and a camera fit of the aerial photo s15, good to about 2 m.
import { at, FRAME } from './library.js';
import { skin, turned } from './shapes.js';
import { leafKey, tint as pens } from './southKit.js';

const ANG = FRAME.ang, turn = [FRAME.dx, FRAME.dz];
// Clipped hedges on one leaf texture, 1.1 m to the tile. addPrism, addBox, addCyl and addRibbon give everything with this
// key leafy sides and an uneven top (addHedge in app.js). `color` replaces the usual tone, e.g. hedge(K, 'red', '#6a4636');
// hedge(K, '#6a4636') does the same. All tones share the texture and end up in one draw call.
const TONES = { green: '#6d8a45', lime: '#9ea34a', red: '#7d3a3c' };
export function hedge(K, tint = 'green', color = TONES[tint] || tint) {
  const key = 'hedge:' + (color === TONES[tint] ? tint : color), { MAT } = K; if (MAT[key]) return key;
  MAT.hedgeTex ||= (() => { // 512 px: leaves of 2 to 4 cm in three layers, dark gaps between them
    const S = K.low ? 0.5 : 1, N = 512, c = K.mkCanvas(N * S, N * S), g = c.getContext('2d'), rn = K.mulberry(77); g.scale(S, S); g.fillStyle = '#4e514a'; g.fillRect(0, 0, N, N);
    const leaf = (x, y, l, w, a, v) => { for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) { const X = x + dx, Y = y + dy; if (X < -20 || Y < -20 || X > N + 20 || Y > N + 20) continue; g.fillStyle = `rgb(${v},${v},${Math.round(v * 0.86)})`; g.beginPath(); g.ellipse(X, Y, l, w, a, 0, 6.3); g.fill(); } };
    for (const [n, lo, hi, l] of [[2100, 90, 150, 7.5], [2400, 135, 205, 7], [1400, 185, 255, 6]]) for (let i = 0; i < n; i++) { const v = Math.round(lo + rn() * (hi - lo)), s = l * (0.65 + rn() * 0.6); leaf(rn() * N, rn() * N, s, s * (0.42 + rn() * 0.16), rn() * 3.15, v); }
    return K.canvasTex(c);
  })();
  K.mat(key, color, { map: MAT.hedgeTex, roughness: 1 }); MAT[key].userData.fill = 1; return key; // light between the leaves
}
// A short fan palm, as they stand in the beds here.
export function palm(K, x, z, y = 0, h = 2.2) {
  K.addCyl('wood', x, y, z, 0.16, h, 6, 0.13);
  // Narrow fronds that rise and bend over, each folded along its rib and cut into leaflets towards the tip.
  const B = K.buf(leafKey(K)), rn = K.mulberry(Math.round(x * 31 + z * 17) >>> 0), n = K.low ? 11 : 20, steps = K.low ? 3 : 4, top = y + h - 0.05;
  for (let i = 0; i < n; i++) {
    const a = (i + rn() * 0.6) / n * Math.PI * 2, lift = 0.35 + (i * 5 % n) / n * 1, c = Math.cos(a), s = Math.sin(a), L = 1.15 + rn() * 0.35, w = 0.19;
    const rib = (t) => [x + c * L * t * (1.05 - 0.25 * lift * (1 - t)), top + lift * L * t * 1.15 - 1.15 * L * t * t * t, z + s * L * t * (1.05 - 0.25 * lift * (1 - t))];
    for (const m of [-1, 1]) {
      const edge = (t, cut) => { const p = rib(t), k = w * m * cut * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.88)) ** 0.6; return [p[0] - s * k, p[1] - 0.05 - Math.abs(k) * 0.5, p[2] + c * k]; };
      for (let j = 0; j < steps; j++) { // every piece is cut in at its foot
        const t0 = j / steps, t1 = (j + 1) / steps, p = [...rib(t0), 0.5, 0.2 + t0 * 0.6], q = [...rib(t1), 0.5, 0.2 + t1 * 0.6], d = [...edge(t0 + 0.05, 0.72), 0, 0.3 + t0 * 0.6], e = [...edge(Math.min(1, t1 + 0.04), 1), 1, 0.4 + t1 * 0.6];
        if (m > 0) { B.tri(p, d, e); B.tri(p, e, q); } else { B.tri(p, e, d); B.tri(p, q, e); }
      }
    }
  }
}

export const FLAG = [-213.5, 35.5], ROCK = [-202, 40];
// Tree pits: two rows of three on each side of the great steps (small trees in the outer row), six round trees at the west end.
export const STEP_PITS = [[-210.8, -28.5], [-204.5, -24.3], [-198.3, -19.9], [-166.3, 0.8], [-159.7, 5.1], [-153.3, 9.6]];
export const OUTER_PITS = [[-217.5, -19.5], [-211.5, -15.5], [-205, -11], [-172.4, 10.4], [-166, 14.7], [-159, 19.3]];
export const PLAZA_PITS = [[-246, -6], [-240, -2], [-234, 2], [-251, 0], [-245, 5], [-238, 9]];
// Walled beds between the square and 以诚路, long side along the street; inner edge first.
const BEDS = [
  { p: [[-153.6, 26.9], [-146.8, 31.1], [-135.7, 13.2], [-142.5, 9]], rows: ['green', 'green', 'lime'] },
  { p: [[-161.7, 40.7], [-155.7, 44.5], [-150.9, 36.8], [-156.9, 33.1]], rows: ['lime', 'lime', 'green'] },
  { p: [[-170.3, 53.6], [-163.9, 57.6], [-159.4, 50.4], [-165.8, 46.4]], rows: ['lime', 'red'] },
];
const FLIGHTS = [[-152.4, 32], [-160.4, 45.2], [-169.8, 58.6]];
const PLANTER = [[-181, 55.8], [-169.1, 63.2]];

// ---- museum forecourt ----
const PAVE = '#c9c5bb', STRIP = [[-269, -62], [-226, -62], [-226, -57], [-269, -57]];
export const FORECOURT = [[-251, -57], [-240, -55], [-240, -50], [-226, -40], [-231, -32], [-236, -35.5], [-246, -41.5], [-262, -44], [-262, -46.5], [-252, -48]];
const PALM_BED = [[-271, -58], [-252, -57], [-252, -48], [-262, -47], [-271, -51]];
const HEDGED_LAWN = [[-261, -42], [-246, -41], [-236, -35], [-246, -17.5], [-257, -23]];
const EDGE_STRIP = [[-234.5, -35.2], [-229, -31.8], [-240.7, -13], [-246.1, -16.5]];
export const MUSEUM_WOOD = [[-300, -60], [-281, -52], [-263, -46], [-261, -30], [-268, -26], [-284, -34], [-298, -46]];
export const BEDS_CLEAR = [[-157, 24], [-142, 3], [-131, 12], [-160, 64], [-175, 55]];
export const FORECOURT_CLEAR = [[-271, -62], [-226, -62], [-224, -40], [-230, -31], [-241, -12], [-258, -20], [-262, -43], [-272, -50]];

export const squareGround = [
  { p: STRIP, fill: PAVE, tex: 'pave', hard: true }, { p: FORECOURT, fill: PAVE, tex: 'pave', edge: ['#e4e1d8', 0.4], hard: true },
  { p: PALM_BED, fill: '#5f7a3c', tex: 'grass', edge: ['#c4c1b8', 0.3] }, { p: HEDGED_LAWN, fill: '#74934a', tex: 'grass' }, { p: EDGE_STRIP, fill: '#5d6f3c', tex: 'grass', edge: ['#c4c1b8', 0.3] },
  { line: [[-257, -21], [-247, -15]], w: 2.4, fill: PAVE, hard: true }, { line: [[-277, -62], [-276.5, -53], [-277, -46]], w: 3, fill: '#c2bdb2', hard: true },
  { at: 'road', draw(g, P) { for (const [x, z] of [...PLAZA_PITS, ...STEP_PITS, ...OUTER_PITS]) { const s = OUTER_PITS.some((q) => q[0] === x) ? 0.7 : 1; P.fillPoly(g, P.rectPoly(x, z, 3 * s, 3 * s, ANG), '#8f8a7e'); P.fillPoly(g, P.rectPoly(x, z, 2.4 * s, 2.4 * s, ANG), '#5d6b3c'); } } },
];

export function buildSquare(K) {
  const { addBox, addPrism, addCyl, addDisc, addBeam, rectPoly, insetPoly, FLAGS } = K, lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const wall = K.mat('bedWall', '#86888a', { map: K.MAT.stone.map });
  { // National flag on the axis of the great steps, at the lake edge.
    const [x, z] = FLAG, h = 16.8, s = 2.2;
    addBox('stoneWarm', x, 0, z, 4.4, 4.4, 0.16, ANG, 'deck'); addBox('stoneWarm', x, 0.16, z, 1.5, 1.5, 0.34, ANG, 'stoneWarm');
    addCyl('metal', x, 0.5, z, 0.13, h - 0.5, 12, 0.07); addDisc('gold', x, h, z, 0.13, 0.24, 10);
    const q = rectPoly(x, z, s * 2 - 0.3, s * 2 - 0.3, ANG);
    q.forEach((a, i) => {
      const b = q[(i + 1) % 4]; for (const y of [0.36, 0.72, 1.02]) addBeam('metal', [a[0], y, a[1]], [b[0], y, b[1]], 0.05);
      for (let k = 0; k < 3; k++) { const c = lerp(a, b, k / 3); addCyl('metal', c[0], 0.16, c[1], 0.035, 0.9, 6); }
    });
    FLAGS.push({ x, z, top: h - 0.15, ang: ANG });
  }
  { // Landscape rock: a broad reddish boulder, wider than high, its long side parallel to the library (s15). About 4.8 m by
    // 2.8 m and 2.3 m high, its foot below the ground. Rounded over the top, with shallow ledges and hollows.
    const n = K.low ? 24 : 56, rows = K.low ? 8 : 18, lump = (t, f) => 0.07 * Math.sin(2 * t + 0.7 + f * 1.3) + 0.055 * Math.sin(3 * t - f * 3.1) + 0.035 * Math.sin(5 * t + f * 6.5) + 0.025 * Math.sin(9 * t + f * 11) + 0.035 * Math.sin(f * 17 + 2 * Math.sin(t * 2)) + (K.low ? 0 : 0.022 * Math.sin(t * 17 + 3 * Math.sin(f * 9)) + 0.018 * Math.sin(f * 37 + 5 * Math.sin(t * 3 + 1)) + 0.016 * Math.sin(t * 23 - f * 29));
    const point = (j, f) => { // f: 0 at the ground, 1 at the crest, which lies off the middle
      const t = j / n * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), a = Math.max(0, f) * Math.PI / 2, k = Math.max(0, Math.cos(a)) ** 0.62 * (Math.abs(c) ** 2.6 + Math.abs(s) ** 2.6) ** (-1 / 2.6) * (1 + lump(t, f)), u = c * k * 2.25 + 0.35 * f * f, o = s * k * 1.3 - 0.12 * f * f;
      return [ROCK[0] + turn[0] * u - turn[1] * o, f < 0 ? -0.25 : 2.3 * Math.sin(a) ** 0.9 * (1 + 0.5 * lump(t, f + 2) * Math.cos(a)), ROCK[1] + turn[1] * u + turn[0] * o];
    };
    const side = Array.from({ length: rows + 1 }, (_, i) => Array.from({ length: n }, (_, j) => point(j, i ? (i - 1) / (rows - 1) * 0.985 : -1))), top = point(0, 1); side.push(side[0].map(() => [ROCK[0] + turn[0] * 0.35 + turn[1] * 0.12, Math.max(top[1], 2.3), ROCK[1] + turn[1] * 0.35 - turn[0] * 0.12]));
    skin(K, K.mat('redRock', '#b8948a', { roughness: 0.95 }), side, 1.6); K.MAT.redRock.userData.fill = 0.67;
    const foot = Array.from({ length: 10 }, (_, j) => point(j * n / 10, 0.1)); foot.forEach((q, j) => { const w = foot[(j + 1) % 10]; K.recWall?.(q[0], q[2], w[0], w[2], 0, 2.4); });
    for (const [a, o, r] of [[-2.9, 1.5, 0.55], [-1.1, 1.9, 0.65], [1.1, 1.85, 0.6], [2.8, 1.4, 0.5]]) turned(K, hedge(K, a > 0 ? 'red' : 'green'), [ROCK[0] + turn[0] * a - turn[1] * o, 0, ROCK[1] + turn[1] * a + turn[0] * o], turn, [[-0.05, r * 0.86, r * 0.86], [r * 0.5, r, r], [r * 0.95, r * 0.8, r * 0.8], [r * 1.25, r * 0.4, r * 0.4], [r * 1.32, 0, 0]], K.low ? 8 : 14, (t, i) => 1 + 0.06 * Math.sin(t * 5 + i * 2));
  }
  // Beds: grey walls, clipped rows stepping down to the street.
  for (const { p: [a, b, c, d], rows } of BEDS) {
    const n = rows.length;
    rows.forEach((tint, k) => {
      const q = [lerp(a, d, 0), lerp(b, c, 0), lerp(b, c, 1), lerp(a, d, 1)], t0 = k / n, t1 = (k + 1) / n, s = [lerp(q[0], q[1], 0), q[1], q[2], q[3]];
      // a-b runs across the bed (west to east), a-d along the street
      const ring = [lerp(s[0], s[1], t0), lerp(s[0], s[1], t1), lerp(s[3], s[2], t1), lerp(s[3], s[2], t0)], h = 0.95 - k * 0.24;
      addPrism(wall, ring, 0, h); addPrism(hedge(K, tint), insetPoly(ring, 0.22), h, h + 0.5);
    });
  }
  // Steps between them. The ground is level in this model, so only low treads mark the change of level.
  for (const [x, z] of FLIGHTS) for (let k = 0; k < 5; k++) { const u = (k - 2) * 0.62; addBox('stone', x + turn[0] * u, 0, z + turn[1] * u, 0.56, 7, 0.1 - k * 0.018, ANG, k % 2 ? 'stone' : 'stoneWarm'); }
  for (const [p, q] of [[[-274, -1], [-265, -4]], [[-265, -4], [-258, -1]]]) addBox('stone', (p[0] + q[0]) / 2, 0, (p[1] + q[1]) / 2, Math.hypot(q[0] - p[0], q[1] - p[1]), 0.5, 0.1, Math.atan2(q[1] - p[1], q[0] - p[0]), 'stoneWarm'); // low step along the quay
  { const [a, b] = PLANTER, m = lerp(a, b, 0.5), L = Math.hypot(b[0] - a[0], b[1] - a[1]), yaw = Math.atan2(b[1] - a[1], b[0] - a[0]); addBox(wall, m[0], 0, m[1], L, 1.8, 0.7, yaw); addBox(hedge(K, 'lime'), m[0], 0.7, m[1], L - 0.4, 1.35, 0.5, yaw); }
  const pot = (x, z) => { addCyl('redcol', x, 0, z, 0.42, 0.7, 8, 0.52); addCyl(hedge(K, 'lime'), x, 0.7, z, 0.5, 0.4, 7, 0.3); };
  for (const q of [[-90, -50], [-87, -49], [-84.4, -47.3], [-81.7, -45.3]]) pot(...q);
  K.lamp(-237, 8, 0.6); K.lamp(-244, -23, 0.6); K.lamp(-178.9, 67.1, 1, { h: 7, double: true });
  for (const q of [[-171.4, 57.7], [-170.2, 57.3], [-169.2, 55.8], [-163.5, 45.2], [-162.4, 44.4], [-161.2, 43], [-154.8, 31.3], [-153.4, 30.2]]) pot(...q);
  for (const q of [[-176.3, 55.5], [-158, 31.6], [-156, 30.2]]) palm(K, ...q, 0, 2.6);
  // Hedges at the feet of the colonnades, around the lawns and by the notice panel.
  const run = (tint, pts, w, h) => { for (let i = 0; i < pts.length - 1; i++) { const [a, b] = [pts[i], pts[i + 1]]; addBox(hedge(K, tint), (a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2, Math.hypot(b[0] - a[0], b[1] - a[1]) + w * 0.6, w, h, Math.atan2(b[1] - a[1], b[0] - a[0])); } };
  run('green', [at(76, -5), at(104, -5)], 1.4, 0.6); run('lime', [at(76, -6.3), at(104, -6.3)], 0.9, 0.42); run('green', [at(4, -6.5), at(43, -6.5)], 1.3, 0.55);
  run('lime', HEDGED_LAWN.slice(0, 4), 0.8, 0.55); run('lime', [HEDGED_LAWN[3], [-250, -19.6]], 0.8, 0.55); run('lime', [[-255, -22], HEDGED_LAWN[4], HEDGED_LAWN[0]], 0.8, 0.55); run('lime', [[-235, -34.8], [-245.6, -17.4]], 0.7, 0.5);
  run('red', [[-270, -56.6], [-253, -55.8]], 2.4, 0.5); run('green', [[-270, -53.8], [-253, -52.6]], 1.8, 0.6); run('lime', [[-268, -51], [-253, -49.6]], 1.3, 0.45);
  for (const q of [[-267, -54.8], [-261.5, -54.6], [-256, -54.2]]) palm(K, ...q, 0, 1.6);
  run('green', [[-221.7, 26.4], [-215.4, 33.3]], 0.9, 0.6);
  { const [x, z] = [-218.5, 30.5]; for (const u of [-0.78, 0.78]) addBox('metal', x + turn[0] * u, 0, z + turn[1] * u, 0.07, 0.07, 1.85, ANG); // notice board: two posts, a framed pane, blank sheets behind it (what they say is not known)
    addBox('dark', x, 0.75, z, 1.5, 0.08, 1.02, ANG); const { t, gl } = pens(K), Z = 0.047;
    for (const m of [-1, 1]) {
      const pane = (pen, c, u0, u1, y0, y1, v) => { const q = (u, y) => [x + turn[0] * u - turn[1] * v * m, y, z + turn[1] * u + turn[0] * v * m]; pen.quad(c, q(u0, y0), q(u1, y0), q(u1, y1), q(u0, y1), [-turn[1] * m, 0, turn[0] * m]); };
      pane(gl, '#7d8f96', -0.69, 0.69, 0.81, 1.71, Z);
      if (!K.low) for (const [u0, u1, y0, y1, c] of [[-0.6, -0.24, 1.0, 1.58, '#e6e3da'], [-0.16, 0.2, 1.08, 1.6, '#dcdfe0'], [0.27, 0.6, 0.94, 1.44, '#e4dccb']]) pane(t, c, u0, u1, y0, y1, Z + 0.006);
    } }
}

export function plantSquare(A) {
  for (const [x, z] of STEP_PITS) A.put('camphor', x, z, 0.5);
  for (const [x, z] of OUTER_PITS) A.put('camphor', x, z, 0.32);
  for (const [x, z] of PLAZA_PITS) A.put('camphor', x, z, 0.55);
  A.fill(MUSEUM_WOOD, 6.2, [['camphor', 3], ['cherry', 2], ['maple', 1], ['shrub', 3]], { s: 0.75 });
  for (const [x, z] of [[-238.5, -52], [-235, -49], [-231, -46.5], [-227.5, -43]]) A.put('camphor', x, z, 0.45);
  for (const [x, z] of [[-255, -37], [-248, -30], [-251, -24]]) A.put('maple', x, z, 0.5);
}
