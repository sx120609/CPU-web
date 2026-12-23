// Rounded shapes for the corrections. The kit's own solids are flat shaded; these share normals between neighbours.

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], size = (a) => Math.hypot(...a);
function face(B, P, N, U) {
  const c = cross(sub(P[1], P[0]), sub(P[2], P[0])), s = N.reduce((t, n) => t + c[0] * n[0] + c[1] * n[1] + c[2] * n[2], 0); if (size(c) < 1e-6) return; // no area, no normal
  for (const k of s < 0 ? [0, 2, 1] : [0, 1, 2]) { B.p.push(...P[k]); B.n.push(...N[k]); B.u.push(...U[k]); } B.o.push(B.cur);
}
// Skin over closed rings of points, all of one length, from the bottom up. A ring of one repeated point closes an end. Returns
// which way round the rings run; a flat lid cannot tell and takes it from the shape below.
export function skin(K, key, rows, tile = 2, turn = 0) {
  const B = K.buf(key), m = rows[0].length, mid = rows.map((r) => r.reduce((t, q) => [t[0] + q[0] / m, t[1] + q[1] / m, t[2] + q[2] / m], [0, 0, 0]));
  const raw = rows.map((r, i) => r.map((q, j) => cross(sub(r[(j + 1) % m], r[(j + m - 1) % m]), sub(rows[Math.min(rows.length - 1, i + 1)][j], rows[Math.max(0, i - 1)][j]))));
  turn ||= Math.sign(raw.reduce((t, r, i) => t + r.reduce((s, n, j) => { const o = sub(rows[i][j], mid[i]); return s + n[0] * o[0] + n[1] * o[1] + n[2] * o[2]; }, 0), 0)) || 1;
  const normals = raw.map((r, i) => r.map((n) => { const l = size(n) * turn; return Math.abs(l) < 1e-6 ? [0, i ? 1 : -1, 0] : n.map((v) => v / l); }));
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < m; j++) {
    const k = (j + 1) % m, at = (r, c, u) => [rows[r][c], normals[r][c], [u / m * 6 / tile, rows[r][c][1] / tile]], a = at(i, j, j), b = at(i, k, j + 1), c = at(i + 1, k, j + 1), d = at(i + 1, j, j);
    for (const t of [[a, b, c], [a, c, d]]) face(B, ...[0, 1, 2].map((e) => t.map((q) => q[e])));
  }
  return turn;
}
// Rings round a vertical axis: [height, half width across, half depth along] per row, `bend(angle, row)` scales the radius.
export function turned(K, key, [x, y, z], [fx, fz], profile, seg, bend = () => 1, tile = 2) {
  skin(K, key, profile.map(([h, w, d], i) => Array.from({ length: seg }, (_, j) => { const t = j / seg * Math.PI * 2, k = bend(t, i), a = Math.cos(t) * w * k, b = Math.sin(t) * d * k; return [x - fz * a + fx * b, y + h, z + fx * a + fz * b]; })), tile);
}
// One leaf or petal, seen from both sides and lit like the mass it belongs to.
export function leaf(K, key, tri, n) { const B = K.buf(key), U = tri.map((q) => [q[0] / 2, q[1] / 2]); for (const t of [[0, 1, 2], [0, 2, 1]]) { for (const k of t) { B.p.push(...tri[k]); B.n.push(...n); B.u.push(...U[k]); } B.o.push(B.cur); } }
// A bank stone of radius r, its shape drawn from where it lies.
export function boulder(K, x, z, r, y = 0) {
  const rn = K.mulberry(Math.round(x * 57 + z * 131) >>> 0), a = rn() * 6.3, w = [rn() * 6.3, rn() * 6.3], key = K.mat('redRock', '#b28d83', { roughness: 0.95 });
  const c = Math.cos(a) * r * 0.6, s = Math.sin(a) * r * 0.6; K.recWall(x + s, z - c, x - s, z + c, y, y + r * 0.8); K.recWall(x - c * 0.7, z - s * 0.7, x + c * 0.7, z + s * 0.7, y, y + r * 0.8);
  turned(K, key, [x, y, z], [Math.cos(a), Math.sin(a)], [[-0.2, 1.05, 0.72], [0.25, 1, 0.7], [0.6, 0.78, 0.56], [0.82, 0.42, 0.3], [0.88, 0, 0]].map(([h, c, d]) => [h * r, c * r, d * r]), K.low ? 7 : 12, (t, i) => 1 + 0.12 * Math.sin(2 * t + w[0] + i * 0.5) + 0.08 * Math.sin(5 * t + w[1] - i));
}
