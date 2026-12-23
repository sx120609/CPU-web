// The two garage ramps of 学院实验楼. Plans from the 2026-12 satellite tiles (about +-2 m), chevrons, keep-clear boxes, grating
// and the glazed cover from r14 and s21. Slopes and depths are assumptions: usual gradients, down to a closed shutter.
// The ground mesh has an opening over each ramp: buildGround() in app.js cuts every ground entry marked `cut`.
import { smoothLine } from './northSites.js';
import { poured } from './facades-north.js';
import { hedge } from './square.js';

const mix = (a, b, t) => a + (b - a) * t, mix2 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t)];
const lengths = (p) => { const c = [0]; for (let i = 1; i < p.length; i++) c.push(c[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); return c; };
const at = (line, t) => { const c = lengths(line), s = t * c.at(-1); let i = 1; while (i < c.length - 1 && c[i] < s) i++; return mix2(line[i - 1], line[i], (s - c[i - 1]) / (c[i] - c[i - 1])); };
// Moved to the left of the way it runs, seen on the map.
const shift = (line, d) => line.map((p, i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [p[0] + (b[1] - a[1]) / l * d, p[1] - (b[0] - a[0]) / l * d]; });

// a and b: the two walls, from the closed end to the mouth; a lies on the left as one drives out. `cover`: share of the length under the roof. `lanes`: lateral
// stretches with chevrons. `box`: the yellow hatched area before the mouth.
const NW = smoothLine([[-194, -653.6], [-199, -658.4], [-202.4, -665], [-203.5, -676]], 2.2);
export const RAMPS = [
  { a: [[-222, -554], [-238.5, -516], [-257, -487]], b: [[-227, -556], [-237, -540], [-250.7, -520], [-267, -496.5]], cover: 0.55, glass: 1, slope: 0.115, depth: 4.3, lanes: [[0.04, 0.47], [0.53, 0.96]], n: 26, step: 1.15,
    box: [[-262, -495.6], [-270, -496.8], [-271, -488], [-262, -486.4], [-257.2, -487]], mesh: 2.6, hedge: 1 },
  { a: shift(NW, 3.4), b: shift(NW, -3.4), cover: 0.1, slope: 0.15, depth: 2.95, lanes: [[0.05, 0.95]], n: 16, step: 1.15, box: [[-208, -681.4], [-200, -681.4], [-200, -676.4], [-207.2, -676.4]], mesh: 1.3 },
];
for (const r of RAMPS) {
  const L = lengths(Array.from({ length: 21 }, (_, i) => mix2(at(r.a, i / 20), at(r.b, i / 20), 0.5))).at(-1), g = r.slope, c = 3.6, end = r.depth / g + c / 2;
  r.len = L;
  // height of the floor s metres down from the mouth: rounded over at the top and run out at the bottom
  r.floor = (s) => { if (s < c) return -g * s * s / (2 * c); const y = -g * (s - c / 2), u = s - (end - c / 2); return u <= 0 ? y : u < c ? y + g * u * u / (2 * c) : -r.depth; };
}
const stations = (r, n) => Array.from({ length: n + 1 }, (_, i) => { const t = 1 - i / n; return { t, a: at(r.a, t), b: at(r.b, t), y: r.floor((1 - t) * r.len) }; });
// Floor under (x, z), on the very facets that are drawn.
export function rampSurface(st) {
  const side = (q, x, z) => (q.b[0] - q.a[0]) * (z - q.a[1]) - (q.b[1] - q.a[1]) * (x - q.a[0]);
  return (x, z) => { let last = side(st[0], x, z); for (let i = 1; i < st.length; i++) { const f = side(st[i], x, z); if (last * f <= 0) return mix(st[i - 1].y, st[i].y, last === f ? 0 : last / (last - f)); last = f; } return Math.abs(side(st[0], x, z)) < Math.abs(last) ? 0 : st.at(-1).y; };
}
const ringOf = (r, d = 0, n = 26) => { const A = shift(r.a, d), B = shift(r.b, -d), p = Array.from({ length: n + 1 }, (_, i) => i / n); return [...p.map((t) => at(A, t)), ...p.map((t) => at(B, 1 - t))]; };

const VERGE = '#a5a39b', DARK = '#5c5f62';
export const rampGround = [
  ...RAMPS.flatMap((r) => [shift(r.a, 0.6), shift(r.b, -0.6)].map((line) => ({ line, w: 1.3, fill: VERGE, hard: true }))),
  { p: [[-272.5, -497], [-267, -497], [-257, -487.4], [-256, -480], [-257.6, -474.8], [-287, -474.8]], fill: DARK, hard: true },
  // from the box to the carriageway of 药苑路: no kerb, hedge or lamp in the way
  { at: 'road', hard: true, p: [[-211.4, -686], [-209, -683.6], [-208.2, -681.4], [-207.2, -675.6], [-199.8, -676.4], [-199.6, -682.4], [-197.6, -685.9]], fill: '#66696b' },
  ...RAMPS.map((r) => ({ at: 'road', p: ringOf(r, 0.15), hard: true, cut: true, draw(g, P) { const n = 14; for (let i = 0; i < n; i++) { const v = mix(52, 120, i / n) | 0; P.fillPoly(g, [at(r.a, i / n), at(r.a, Math.min(1, (i + 1.1) / n)), at(r.b, Math.min(1, (i + 1.1) / n)), at(r.b, i / n)], `rgb(${v},${v},${v - 3})`); } } })),
];

// Straight marks over a convex outline, clipped to it.
function hatch(K, key, ring, step, ang, w, y) {
  const B = K.buf(key), c = Math.cos(ang), s = Math.sin(ang), [ox, oz] = ring[0];
  for (let k = -30; k <= 30; k++) {
    let t0 = -1e3, t1 = 1e3; const px = ox - s * (k + 0.5) * step, pz = oz + c * (k + 0.5) * step, sign = Math.sign(K.pArea(ring));
    ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length], ex = q[0] - p[0], ez = q[1] - p[1], v = (ex * (pz - p[1]) - ez * (px - p[0])) * sign, d = (ex * s - ez * c) * sign; if (Math.abs(d) < 1e-6) { if (v < 0) t1 = -1e4; } else if (d > 0) t0 = Math.max(t0, -v / d); else t1 = Math.min(t1, -v / d); });
    if (t1 - t0 < 0.4) continue; const P = (t, o) => [px + c * t - s * o, y, pz + s * t + c * o, 0, 0]; B.quadO(P(t0, -w / 2), P(t1, -w / 2), P(t1, w / 2), P(t0, w / 2), 0, 1, 0);
  }
}

export function buildRamp(K, r) {
  const { low, buf } = K, n = low ? Math.ceil(r.n * 0.6) : r.n, st = stations(r, n), TOP = 1.1, W = 0.3, mouth = st[0], end = st[n];
  const across = (s, w, up = 0) => { const t = 1 - s / r.len, f = Math.min(n - 1e-6, Math.max(0, s / r.len * n)), i = Math.floor(f), y = mix(st[i].y, st[i + 1].y, f - i), [x, z] = mix2(at(r.a, t), at(r.b, t), w); return [x, y + up, z, 0, 0]; };
  // Floor and walls get darker on the way down, where less of the sky is seen. 'bridge': separateCoplanar() leaves them alone.
  const shade = (y, kind) => { const k = Math.min(12, Math.round(-y / 4.3 * 12)), v = kind ? 214 - k * 7 : 128 - k * 5, key = `bridge:ramp${kind}${k}`, hex = (q) => Math.round(q).toString(16).padStart(2, '0'); return K.mat(key, `#${hex(v)}${hex(v - 1)}${hex(v - (kind ? 8 : 4))}`, { map: K.MAT[kind ? 'stoneWarm' : poured(K)].map, roughness: 0.94 }); };
  const uv = ([x, z], y) => [x, y, z, x / 8, z / 8];
  // steep near the mouth, where both walls are low, then full height
  const topAt = (q) => Math.min(TOP, 0.62 + Math.max(0, -q.y) * 0.5);
  for (let i = 0; i < n; i++) {
    const p = st[i], q = st[i + 1]; buf(shade((p.y + q.y) / 2, 0)).quadO(uv(p.a, p.y), uv(p.b, p.y), uv(q.b, q.y), uv(q.a, q.y), 0, 1, 0);
  }
  for (const [k, s] of [['a', 1], ['b', -1]]) {
    const out = shift(r[k], W * s); let d = 0;
    for (let i = 0; i < n; i++) {
      const p = st[i], q = st[i + 1], a = p[k], b = q[k], c = at(out, p.t), e = at(out, q.t), l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (c[0] - a[0]) / W, nz = (c[1] - a[1]) / W, h0 = topAt(p), h1 = topAt(q), u0 = d / 4, u1 = (d + l) / 4; d += l;
      buf(shade((p.y + q.y) / 2, 1)).quadO([a[0], p.y, a[1], u0, p.y / 4], [b[0], q.y, b[1], u1, q.y / 4], [b[0], h1, b[1], u1, h1 / 4], [a[0], h0, a[1], u0, h0 / 4], -nx, 0, -nz);
      buf('concrete').quadO([c[0], 0, c[1], u0, 0], [e[0], 0, e[1], u1, 0], [e[0], h1, e[1], u1, h1 / 4], [c[0], h0, c[1], u0, h0 / 4], nx, 0, nz);
      // coping, a hand wider than the wall on both sides
      const o = (v, m) => [v[0] + nx * m, v[1] + nz * m], [i0, i1, o0, o1] = [o(a, -0.05), o(b, -0.05), o(a, W + 0.05), o(b, W + 0.05)], C = buf('stoneWarm');
      C.quadO([i0[0], h0 + 0.1, i0[1], u0, 0], [i1[0], h1 + 0.1, i1[1], u1, 0], [o1[0], h1 + 0.1, o1[1], u1, 0.1], [o0[0], h0 + 0.1, o0[1], u0, 0.1], 0, 1, 0);
      for (const [f, g, m] of [[i0, i1, -1], [o0, o1, 1]]) C.quadO([f[0], h0, f[1], u0, 0], [g[0], h1, g[1], u1, 0], [g[0], h1 + 0.1, g[1], u1, 0.03], [f[0], h0 + 0.1, f[1], u0, 0.03], nx * m, 0, nz * m);
      // higher than the wall itself, so that nobody jumps down over it
      K.recWall(...a, ...b, Math.min(p.y, q.y), 2.3); K.recWall(...c, ...e, 0, Math.max(h0, h1) + 0.1);
    }
    // the blunt end of the wall beside the mouth
    const a = mouth[k], c = at(out, 1), h = topAt(mouth), dx = mouth.a[0] - st[1].a[0], dz = mouth.a[1] - st[1].a[1];
    buf('concrete').quadO([a[0], 0, a[1], 0, 0], [c[0], 0, c[1], 0.1, 0], [c[0], h + 0.1, c[1], 0.1, 0.3], [a[0], h + 0.1, a[1], 0, 0.3], dx, 0, dz); K.recWall(...a, ...c, 0, h + 0.1);
  }
  K.walk(ringOf(r, 0, n), rampSurface(st));

  // closed end: concrete wall with a roller shutter
  {
    const [p, q] = [end.a, end.b], w = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / w, uz = (q[1] - p[1]) / w, f = [st[n - 1].a[0] - p[0], st[n - 1].a[1] - p[1]], s = Math.sign(-uz * f[0] + ux * f[1]), nx = -uz * s, nz = ux * s, y = end.y;
    const P = (t, h, o = 0) => [p[0] + ux * t + nx * o, h, p[1] + uz * t + nz * o, t / 4, h / 4];
    buf(shade(y, 1)).quadO(P(0, y), P(w, y), P(w, TOP), P(0, TOP), nx, 0, nz); K.addWalls('concrete', [P(-0.3, 0, -0.3), P(w + 0.3, 0, -0.3), P(w + 0.3, 0, 0), P(-0.3, 0, 0)].map((v) => [v[0], v[2]]), 0, TOP + 0.1); K.addCap('stoneWarm', [P(-0.3, 0, -0.35), P(w + 0.3, 0, -0.35), P(w + 0.3, 0, 0.05), P(-0.3, 0, 0.05)].map((v) => [v[0], v[2]]), TOP + 0.1);
    K.recWall(p[0], p[1], q[0], q[1], y, 2.3);
    const m0 = 0.5, m1 = w - 0.5, hh = Math.min(2.5, -y - 0.35), rows = low ? 6 : 12; K.mat('xy:slatA', '#8d9294', { roughness: 0.5, metalness: 0.1 }); K.mat('xy:slatB', '#6f7476', { roughness: 0.5, metalness: 0.1 });
    for (let i = 0; i < rows; i++) { const y0 = y + hh * i / rows, y1 = y + hh * (i + 1) / rows, ym = mix(y0, y1, 0.75); buf('xy:slatA').quadO(P(m0, y0, 0.05), P(m1, y0, 0.05), P(m1, ym, 0.09), P(m0, ym, 0.09), nx, 0, nz); buf('xy:slatB').quadO(P(m0, ym, 0.09), P(m1, ym, 0.09), P(m1, y1, 0.05), P(m0, y1, 0.05), nx, 0.3, nz); }
    K.addBeam('dark', P(m0 - 0.1, y + hh + 0.16, 0.12).slice(0, 3), P(m1 + 0.1, y + hh + 0.16, 0.12).slice(0, 3), 0.32);
  }

  // markings, each a hand above the floor so that they do not flicker in the aerial view
  const V = buf(K.mat('xy:chevron', '#c4c1b4', { roughness: 0.85 })), long = (s0, s1, w, half) => { const m = Math.max(1, Math.round((s1 - s0) / r.len * n)); for (let i = 0; i < m; i++) { const u = mix(s0, s1, i / m), v = mix(s0, s1, (i + 1) / m); V.quadO(across(u, w - half, 0.02), across(v, w - half, 0.02), across(v, w + half, 0.02), across(u, w + half, 0.02), 0, 1, 0); } };
  const last = r.glass ? r.len * (1 - r.cover) + 9 : r.len - 4, step = low ? r.step * 2 : r.step;
  for (let s = 2.6; s < last; s += step) for (const [w0, w1] of r.lanes) {
    const m = (w0 + w1) / 2, t = 0.13, d = 1.05; for (const w of [w0, w1]) V.quadO(across(s, w, 0.02), across(s + t, w, 0.02), across(s + d + t, m, 0.02), across(s + d, m, 0.02), 0, 1, 0);
  }
  if (r.lanes.length > 1) for (const w of [0.488, 0.512]) long(2.2, r.len - 1, w, 0.007);
  { const G = buf(K.mat('xy:grate', '#4c4239', { roughness: 0.8 })); G.quadO(across(1.4, 0.01, 0.015), across(1.4, 0.99, 0.015), across(2, 0.99, 0.015), across(2, 0.01, 0.015), 0, 1, 0); }
  // keep-clear box
  { const Y = K.mat('xy:yellow', '#d7a634', { roughness: 0.75 }), y = 0.012, inn = K.insetPoly(r.box, 0.16); for (let i = 0; i < r.box.length; i++) { const j = (i + 1) % r.box.length; buf(Y).quadO(...[r.box[i], r.box[j], inn[j], inn[i]].map((p) => [p[0], y, p[1], 0, 0]), 0, 1, 0); }
    const a = Math.atan2(r.box[1][1] - r.box[0][1], r.box[1][0] - r.box[0][0]); for (const q of [0.78, -0.78]) hatch(K, Y, inn, r.mesh, a + q, 0.12, y); }

  // ---- roof: glass on pale beams, or a concrete lintel where the ramp passes under the building ----
  const t0 = r.cover, m = low ? 6 : 10, A = (t) => at(r.a, t), B = (t) => at(r.b, t), ring = [...Array.from({ length: m + 1 }, (_, i) => at(shift(r.a, 0.2), t0 * i / m)), ...Array.from({ length: m + 1 }, (_, i) => at(shift(r.b, -0.2), t0 * (1 - i / m)))], y = TOP + 0.1;
  if (r.glass) {
    K.addWalls('white', ring, y - 0.02, y + 0.24); K.addCap('glass:roof', ring, y + 0.2);
    for (let i = 0; i <= 6; i++) { const p = A(t0 * i / 6), q = B(t0 * i / 6), h = i === 6 ? 0.5 : 0.34; K.addBeam('white', [p[0], y + 0.24 - h / 2, p[1]], [q[0], y + 0.24 - h / 2, q[1]], h); }
    for (let i = 0; i < m; i++) { const p = mix2(A(t0 * i / m), B(t0 * i / m), 0.5), q = mix2(A(t0 * (i + 1) / m), B(t0 * (i + 1) / m), 0.5); K.addBeam('white', [p[0], y + 0.14, p[1]], [q[0], y + 0.14, q[1]], 0.18); }
    // tube lights along both walls
    for (let t = t0 - 0.04; t > 0.05; t -= 0.12) for (const [line, w] of [[r.a, 0.02], [r.b, 0.98]]) { const [x, , z] = across((1 - t) * r.len, w), p = at(line, t - 0.01), q = at(line, t + 0.01); K.addBox('lamp', x, 0.35, z, 1.3, 0.1, 0.1, Math.atan2(q[1] - p[1], q[0] - p[0])); }
  } else { K.addPrism('concrete', ring, -0.25, y + 0.05); K.addCap('concrete', ring, -0.25, true); }
  if (r.hedge) K.addRibbon(hedge(K, 'green'), Array.from({ length: 13 }, (_, i) => at(shift(r.b, -1.3), i / 12 * 0.94)), 1.1, 0, 1.15);
}
