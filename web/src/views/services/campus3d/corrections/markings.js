// White lines on the ground as flat shapes: [ax, az, bx, bz, width] each, handed over as `marks` of a ground entry. In the
// ground picture, half a metre to the pixel, they would be a smear.

// A crossing over a road running at `ang`: `w` across the carriageway, `d` along it.
export function zebra(x, z, ang, w, d) {
  const out = [], c = Math.cos(ang), s = Math.sin(ang), n = Math.floor((w - 0.3) / 0.9); out.zebra = [x, z];
  for (let i = 0; i < n; i++) { const v = (i - (n - 1) / 2) * 0.9, cx = x - s * v, cz = z + c * v; out.push([cx - c * d / 2, cz - s * d / 2, cx + c * d / 2, cz + s * d / 2, 0.45]); }
  return out;
}
// Bays off a line: one stroke every `step` metres, running (dx, dz) from it.
export function strokes(a, b, dx, dz, step, w = 0.12) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), out = [];
  for (let t = 0; t <= l; t += step) { const x = a[0] + (b[0] - a[0]) * t / l, z = a[1] + (b[1] - a[1]) * t / l; out.push([x, z, x + dx, z + dz, w]); }
  return out;
}
// The same, `d` deep and square to the line.
export function bays(a, b, d, step = 2.6) { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return strokes(a, b, -(b[1] - a[1]) / l * d, (b[0] - a[0]) / l * d, step); }
