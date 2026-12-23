// The stone figure before 求真楼, measured off r21: a bearded man in a cap, a wide cloak over a long robe, one hand at his beard.
// 2.65 m on a block one metre high and 1.1 m wide, which stands on a dark slab.
import { skin } from './shapes.js';

const TAU = Math.PI * 2, mix = (a, b, t) => a + (b - a) * t;
export function teacherStatue(K, [x, z], [fx, fz]) {
  const hi = !K.low, T = K.mat('statueStone', '#cdc1ad', { roughness: 0.9 }), ang = Math.atan2(fz, fx), y = 1.28;
  K.addBox('granite', x, 0, z, 1.64, 1.64, 0.28, ang); K.addBox(T, x, 0.28, z, 1.1, 1.1, 1, ang, T);
  const P = (s, h, f) => [x + fz * s + fx * f, y + h, z - fx * s + fz * f]; // s to his left as one faces him, h above the block, f forward
  // rows: [height, half width, half depth, forward shift]; `form(t, row, h)` returns [scale, extra height]
  const body = (rows, seg, form = () => [1, 0], s0 = 0) => skin(K, T, rows.map(([h, w, d, f = 0], i) => Array.from({ length: seg }, (_, j) => { const t = j / seg * TAU, [k, up] = form(t, i, h); return P(s0 + Math.cos(t) * w * k, h + up, f + Math.sin(t) * d * k); })), 1.4);
  const front = (t, w) => Math.exp(-(((t - Math.PI / 2) / w) ** 2)), square = (t, n) => (Math.abs(Math.cos(t)) ** n + Math.abs(Math.sin(t)) ** n) ** (-1 / n), n = hi ? 52 : 12;

  body([[0, 0.45, 0.44], [0.13, 0.46, 0.45], [0.24, 0.41, 0.4], [0.36, 0.35, 0.34], [0.42, 0.2, 0.2], [0.42, 0, 0]], hi ? 20 : 10, (t, i) => [square(t, 5) * (1 + (i < 4 ? 0.05 * Math.sin(t * 3 + i * 1.7) : 0)), 0]);
  const fold = (t, h, a, m) => a * (0.6 - 2 * Math.abs(Math.sin(t * m / 2 + 0.5 * Math.sin(h * 3 + Math.floor(t * 2.2)))) ** 0.7) * Math.max(0, Math.min(1, (2.15 - h) / 1.1));
  body([[0.36, 0.33, 0.27], [0.42, 0.36, 0.29], [0.6, 0.35, 0.28], [1, 0.33, 0.27], [1.5, 0.33, 0.27], [1.6, 0, 0]], n, (t, i, h) => [1 + fold(t, h, 0.05, 11), 0]);
  // the cloak: open down the front, its sleeves hanging lowest at the sides
  body([[0.78, 0.26, 0.2], [0.72, 0.4, 0.31], [0.76, 0.44, 0.35], [1, 0.445, 0.36], [1.3, 0.465, 0.36], [1.55, 0.49, 0.35], [1.73, 0.5, 0.33], [1.88, 0.485, 0.31], [2.02, 0.44, 0.28], [2.12, 0.36, 0.24], [2.2, 0.23, 0.19], [2.27, 0.14, 0.14], [2.3, 0, 0]], n, (t, i, h) => [
    (1 - 0.42 * front(t, 0.3) * Math.max(0, Math.min(1, (1.72 - h) / 0.35)) - 0.1 * front(t, 0.16) * (h > 1.6 && h < 2.15 ? 1 : 0)) * (1 + fold(t, h, 0.045, 13)), i < 4 ? -0.07 * Math.abs(Math.cos(t)) ** 3 * (4 - i) / 4 : 0]);
  // sash down the front, belt and knot
  const bar = (rows) => skin(K, T, rows.map(([h, w, d, f]) => [[-w, -d], [w, -d], [w, d], [-w, d]].map(([a, b]) => P(a, h, f + b))), 1.4, 0, true);
  bar([[0.4, 0, 0, 0.31], [0.4, 0.085, 0.02, 0.31], [0.9, 0.06, 0.02, 0.3], [1.4, 0.05, 0.02, 0.29], [1.4, 0, 0, 0.29]]); bar([[1.38, 0, 0, 0.29], [1.38, 0.2, 0.03, 0.27], [1.46, 0.2, 0.03, 0.27], [1.46, 0, 0, 0.27]]);
  // arms: his right hand holds the beard, the left lies below it; wide cuffs
  const tube = (path, seg) => { const at = path.map(([s, h, f]) => [s, h, f]); skin(K, T, path.map(([s, h, f, r, q = r], i) => {
    const a = at[Math.max(0, i - 1)], b = at[Math.min(at.length - 1, i + 1)], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, [ds, dh, df] = d.map((v) => v / l), k = Math.hypot(ds, df) || 1, e = [df / k, 0, -ds / k], u = [-ds * dh / k, k, -df * dh / k]; // e level, u upright, both square to the arm
    return Array.from({ length: seg }, (_, j) => { const t = j / seg * TAU, c = Math.cos(t) * r, v = Math.sin(t) * q; return P(s + e[0] * c + u[0] * v, h + u[1] * v, f + e[2] * c + u[2] * v); });
  }), 1.4); }, m = hi ? 14 : 7;
  for (const [o, h] of [[-1, 1.86], [1, 1.6]]) {
    tube([[o * 0.44, 1.5, 0.05, 0, 0], [o * 0.42, 1.51, 0.1, 0.11, 0.16], [o * 0.33, mix(1.52, h, 0.35), 0.27, 0.11, 0.17], [o * 0.18, mix(1.52, h, 0.8), 0.37, 0.09, 0.15], [o * 0.13, h - 0.02, 0.39, 0.06, 0.1], [o * 0.13, h - 0.02, 0.39, 0, 0]], m);
    tube([[o * 0.15, h - 0.02, 0.385, 0, 0], [o * 0.13, h, 0.39, 0.035, 0.045], [o * 0.05, h + 0.03, 0.4, 0.036, 0.05], [-o * 0.02, h + 0.035, 0.395, 0.025, 0.035], [-o * 0.04, h + 0.035, 0.39, 0, 0]], hi ? 10 : 5);
  }
  // head: cheeks and brow drawn in and out at the front, a cap flaring to a soft top, moustache and a beard down to the chest
  const g = hi ? 24 : 10;
  body([[2.18, 0.1, 0.11, 0.02], [2.24, 0.12, 0.14, 0.03], [2.31, 0.137, 0.155, 0.035], [2.38, 0.14, 0.155, 0.03], [2.44, 0.138, 0.16, 0.03], [2.47, 0.138, 0.158, 0.03], [2.5, 0, 0, 0.03]], g, (t, i) => [1 + [0, 0, 0.01, -0.07, 0.05, 0.02, 0][i] * front(t, 0.6), 0]);
  body([[2.43, 0.12, 0.14, 0.02], [2.435, 0.144, 0.166, 0.028], [2.47, 0.147, 0.168, 0.026], [2.475, 0.142, 0.16, 0.022], [2.58, 0.157, 0.166, 0.008], [2.63, 0.145, 0.15, 0], [2.655, 0.08, 0.09, 0], [2.66, 0, 0, 0]], g, (t, i) => [1 + (i > 2 && i < 6 ? 0.025 * Math.cos(t * 6) : 0), 0]);
  body([[1.8, 0, 0, 0.3], [1.86, 0.045, 0.03, 0.29], [2, 0.09, 0.05, 0.26], [2.14, 0.115, 0.06, 0.21], [2.24, 0.11, 0.055, 0.16], [2.29, 0.07, 0.03, 0.165], [2.3, 0, 0, 0.165]], hi ? 34 : 7, (t, i) => [1 + 0.09 * Math.sin(t * 11 + i * 0.6), 0]);
  if (hi) {
    body([[2.268, 0, 0, 0.19], [2.275, 0.02, 0.018, 0.195], [2.295, 0.025, 0.032, 0.19], [2.33, 0.014, 0.026, 0.182], [2.385, 0.011, 0.018, 0.174], [2.42, 0, 0, 0.18]], 8); // nose
    for (const o of [-1, 1]) { // brow, eyelid, cheek, moustache, ear
      tube([[o * 0.015, 2.392, 0.183, 0, 0], [o * 0.03, 2.398, 0.184, 0.01, 0.011], [o * 0.075, 2.404, 0.168, 0.01, 0.012], [o * 0.112, 2.385, 0.135, 0, 0]], 6); tube([[o * 0.026, 2.352, 0.172, 0, 0], [o * 0.04, 2.354, 0.172, 0.009, 0.013], [o * 0.066, 2.354, 0.16, 0.009, 0.013], [o * 0.088, 2.348, 0.144, 0, 0]], 6); tube([[o * 0.04, 2.31, 0.17, 0, 0], [o * 0.062, 2.31, 0.158, 0.02, 0.024], [o * 0.09, 2.3, 0.134, 0.018, 0.026], [o * 0.11, 2.28, 0.1, 0, 0]], 6);
      tube([[0, 2.268, 0.2, 0, 0], [o * 0.02, 2.268, 0.2, 0.014, 0.016], [o * 0.07, 2.245, 0.18, 0.014, 0.018], [o * 0.1, 2.19, 0.165, 0.008, 0.012], [o * 0.105, 2.17, 0.165, 0, 0]], 6); tube([[o * 0.145, 2.27, 0.02, 0, 0], [o * 0.146, 2.29, 0.02, 0.012, 0.022], [o * 0.148, 2.36, 0.015, 0.012, 0.026], [o * 0.146, 2.39, 0.01, 0, 0]], 6); }
  }
}
