// Shared by the buildings of the south (southCivic, southGym, southStation, southGate).
//
// tint(K) draws plain painted parts of any colour into two buffers only: every part gets the texel of its colour in one
// small palette texture, so a dozen trims cost two draw calls. `t` is matt paint, `gl` the same colours as dark glass, `sh`
// matt paint in the shade that gets the light the ground throws back (mergePlain.js).
import { hedge } from './square.js';

const PALETTES = new WeakMap(), CELLS = 16;

export function tint(K) {
  let P = PALETTES.get(K.MAT);
  if (!P) {
    const c = K.mkCanvas(64, 64), tex = K.canvasTex(c); tex.generateMipmaps = false; tex.minFilter = tex.magFilter = K.THREE.NearestFilter;
    K.MAT['south:tint'] = K.plainMat('#ffffff', { map: tex, roughness: 0.82 });
    K.MAT['south:gloss'] = K.plainMat('#ffffff', { map: tex, roughness: 0.24, metalness: 0.12 });
    K.MAT['south:shade'] = K.plainMat('#ffffff', { map: tex, roughness: 0.86 }); K.MAT['south:shade'].userData.fill = 1;
    PALETTES.set(K.MAT, P = { g: c.getContext('2d'), tex, at: new Map() });
  }
  const cell = (colour) => {
    if (!P.at.has(colour)) { const i = P.at.size; if (i >= CELLS * CELLS) throw new Error('south: palette full'); P.g.fillStyle = colour; P.g.fillRect(i % CELLS * 4, Math.floor(i / CELLS) * 4, 4, 4); P.tex.needsUpdate = true; P.at.set(colour, i); }
    const i = P.at.get(colour); return [(i % CELLS + 0.5) / CELLS, 1 - (Math.floor(i / CELLS) + 0.5) / CELLS];
  };
  const pen = (key) => {
    const on = (colour, draw) => { const B = K.buf(key), n = B.u.length, [u, v] = cell(colour); draw(key); for (let i = n; i < B.u.length; i += 2) { B.u[i] = u; B.u[i + 1] = v; } };
    return {
      on,
      box: (colour, ...a) => on(colour, () => K.addBox(key, ...a)), walls: (colour, ...a) => on(colour, () => K.addWalls(key, ...a)), cap: (colour, ...a) => on(colour, () => K.addCap(key, ...a)),
      prism: (colour, ...a) => on(colour, () => K.addPrism(key, ...a)), beam: (colour, ...a) => on(colour, () => K.addBeam(key, ...a)), cyl: (colour, ...a) => on(colour, () => K.addCyl(key, ...a)),
      quad: (colour, a, b, c, d, n) => on(colour, () => K.buf(key).quadO(a, b, c, d, ...n)),
      tri: (colour, a, b, c) => on(colour, () => K.buf(key).tri(a, b, c)),
      // a box seen from below as well
      slab: (colour, p, y0, y1) => on(colour, () => { K.addPrism(key, p, y0, y1); K.addCap(key, p, y0, true); }),
    };
  };
  return { t: pen('south:tint'), gl: pen('south:gloss'), sh: pen('south:shade') };
}

// Cladding of `w` x `h` metres to the panel, three by four of them on the canvas. Walls and caps map four metres to the tile
// (caps eight), so the joints come out in metres on every wall. `stain` darkens the foot of single panels.
export function panels(K, key, { colour, joint, w, h, shade = 6, stain = 0, line = 0.02, roughness = 0.8, fill = 0 }) {
  if (K.MAT[key] && K.MAT[key].userData?.south) return key;
  const nx = 3, ny = 4, S = K.low ? 128 : 256, c = K.mkCanvas(S, S), g = c.getContext('2d'), rn = K.mulberry(key.length * 977 + 5), pw = S / nx, ph = S / ny;
  g.fillStyle = colour; g.fillRect(0, 0, S, S);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const v = (rn() - 0.5) * 2 * shade; g.fillStyle = v > 0 ? `rgba(255,255,255,${v / 100})` : `rgba(0,0,0,${-v / 100})`; g.fillRect(i * pw, j * ph, pw, ph);
    if (stain && rn() < 0.6) for (let k = 0; k < 3; k++) { const x = i * pw + rn() * pw * 0.9, l = ph * (0.3 + rn() * 0.6); const a = stain * (0.4 + rn() * 0.6) / 6, s = 1 + rn() * pw * 0.3; g.fillStyle = `rgba(74,66,56,${a})`; for (let f = 1; f <= 6; f++) g.fillRect(x, (j + 1) * ph - l * f / 6, s, l * f / 6); }
  }
  const lw = Math.max(1, line / w * pw * 1.6), lh = Math.max(1, line / h * ph * 1.6);
  g.fillStyle = joint; for (let i = 0; i < nx; i++) g.fillRect(i * pw - lw / 2, 0, lw, S); g.fillRect(S - lw / 2, 0, lw, S); for (let j = 0; j < ny; j++) g.fillRect(0, j * ph - lh / 2, S, lh); g.fillRect(0, S - lh / 2, S, lh);
  const tex = K.canvasTex(c); tex.repeat.set(4 / (nx * w), 4 / (ny * h));
  K.MAT[key] = K.plainMat('#ffffff', { map: tex, roughness }); K.MAT[key].userData.south = true; K.MAT[key].userData.fill = fill;
  return key;
}

// A clipped hedge along a line: no two metres quite the same, the upper edges rounded off. Mapped like the walls and caps of
// the other hedges (4 m and 8 m to the tile).
export function hedgeRow(K, key, line, w, h, { y = 0, ends = true, seed = 1 } = {}) {
  const B = K.buf(key), rn = K.mulberry(Math.round(Math.abs(line[0][0] * 71 + line[0][1] * 37)) + seed), cum = K.cumLen(line), L = cum[cum.length - 1], n = Math.max(1, Math.round(L / (K.low ? 2.2 : 0.75))), closed = Math.hypot(line[0][0] - line[line.length - 1][0], line[0][1] - line[line.length - 1][1]) < 0.01;
  const j = (a) => (rn() - 0.5) * 2 * a, r = Math.min(0.13, w * 0.16), cut = [];
  for (let i = 0; i <= n; i++) {
    if (closed && i === n) { cut.push({ ...cut[0], s: L }); break; }
    const s = L * i / n, q = K.sampleAt(line, cum, Math.min(s, L - 1e-3)), l = Math.hypot(q.dx, q.dz) || 1, nx = -q.dz / l, nz = q.dx / l, at = (d, yy) => [q.x + nx * d, yy, q.z + nz * d];
    cut.push({ s, nx, nz, p: [at(-w / 2 + j(0.03), y), at(-w / 2 + j(0.07), y + h - r * 1.1 + j(0.05)), at(-w / 2 + r + j(0.06), y + h + j(0.05)), at(w / 2 - r + j(0.06), y + h + j(0.05)), at(w / 2 + j(0.07), y + h - r * 1.1 + j(0.05)), at(w / 2 + j(0.03), y)] });
  }
  const side = (p, s) => [...p, s / 4, p[1] / 4], top = (p) => [...p, p[0] / 8, p[2] / 8];
  for (let i = 0; i < n; i++) {
    const a = cut[i], b = cut[i + 1], ox = a.nx + b.nx, oz = a.nz + b.nz;
    for (const [k, out, up] of [[0, -1, 0], [1, -1, 1], [2, 0, 1], [3, 1, 1], [4, 1, 0]]) { const m = k === 2 ? top : (p, s) => side(p, s); B.quadO(m(a.p[k], a.s), m(b.p[k], b.s), m(b.p[k + 1], b.s), m(a.p[k + 1], a.s), ox * out, up * 2, oz * out); }
  }
  if (ends && !closed) for (const [c, m] of [[cut[0], -1], [cut[n], 1]]) { const e = c.p.map((p, k) => [...p, k < 3 ? 0 : w / 4, p[1] / 4]), ox = c.nz * m, oz = -c.nx * m; B.quadO(e[0], e[1], e[4], e[5], ox, 0, oz); B.quadO(e[1], e[2], e[3], e[4], ox, 0, oz); }
}
// Nobody walks through one: its outline stops the visitor.
export const solidRing = (K, p, y0, y1) => p.forEach((q, i) => { const r = p[(i + 1) % p.length]; K.recWall(q[0], q[1], r[0], r[1], y0, y1); });
// The same for a whole bed: a rounded uneven rim round a flat top.
export function hedgeBed(K, key, p, y0, y1, seed = 1) {
  const B = K.buf(key), ring = [...p, p[0]], cum = K.cumLen(ring), L = cum[cum.length - 1], rn = K.mulberry(Math.round(Math.abs(p[0][0] * 71 + p[0][1] * 37)) + seed), ins = K.insetPoly(p, 0.13), j = (a) => (rn() - 0.5) * 2 * a, step = K.low ? 2.6 : 0.8;
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], c = ins[i], d = ins[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / step)); if (l < 0.05) continue;
    const on = (u, v, t) => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t], mid = [(a[0] + b[0]) / 2 - (c[0] + d[0]) / 2, (a[1] + b[1]) / 2 - (c[1] + d[1]) / 2]; let last = null;
    for (let k = 0; k <= n; k++) {
      const t = k / n, o = on(a, b, t), q = on(c, d, t), e = k === 0 || k === n ? 0 : 1, s = (cum[i] + l * t) / 4, now = [[o[0], y0, o[1], s, y0 / 4], [o[0] + j(0.05) * e, y1 - 0.14 + j(0.04) * e, o[1] + j(0.05) * e, s, y1 / 4 - 0.035], [q[0], y1 + 0.035, q[1], s, y1 / 4]]; // a little over the cap, which may be lifted off a surface at the same height
      if (last) { B.quadO(last[0], now[0], now[1], last[1], mid[0], 0, mid[1]); B.quadO(last[1], now[1], now[2], last[2], mid[0], 0.13, mid[1]); }
      last = now;
    }
  }
  K.addCap(key, ins, y1);
}
// Clipped low hedge of the south in one of three colours; the leaf picture is the one of the square (square.js).
export function hedgeKey(K, tone) {
  hedge(K, 'green'); if (tone === 'green') return 'hedge:green';
  K.mat('hedge:' + tone, { brown: '#745344', deep: '#5b7340' }[tone], { map: K.MAT.hedgeTex, roughness: 1 }); K.MAT['hedge:' + tone].userData.fill = 1; return 'hedge:' + tone;
}

// Grey granite of the main gate; the same slabs in another tone cost no draw call of their own.
export const granite = (K) => panels(K, 'south:granite', { colour: '#c3c6c4', joint: '#989c9a', w: 1.1, h: 2.15 / 3, shade: 5, stain: 0.13, line: 0.014, fill: 0.67 });
export function slab(K, key, colour, fill = 0) { K.mat(key, colour, { map: K.MAT[granite(K)].map, roughness: 0.86 }); K.MAT[key].userData.fill = fill; return key; }

export const box4 = (x0, x1, z0, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

// Smooth open line through the points.
export function curve(p, n = 4) {
  const out = [], at = (i) => p[Math.max(0, Math.min(p.length - 1, i))];
  for (let i = 0; i < p.length - 1; i++) for (let k = 0; k < n; k++) {
    const t = k / n, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    out.push([0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t)));
  }
  return [...out, p[p.length - 1]];
}

// Leaves that are drawn one by one: a blade fades from a dark foot to a light tip.
export function leafKey(K) {
  const key = 'south:leaf'; if (K.MAT[key]?.userData?.south) return key;
  const c = K.mkCanvas(8, 64), g = c.getContext('2d'); for (let y = 0; y < 64; y++) { const q = y / 63; g.fillStyle = `rgb(${Math.round(150 - 72 * q)},${Math.round(186 - 78 * q)},${Math.round(66 - 28 * q)})`; g.fillRect(0, y, 8, 1); }
  const tex = K.canvasTex(c, true, false); K.MAT[key] = K.plainMat('#ffffff', { map: tex, roughness: 1, side: K.THREE.DoubleSide }); K.MAT[key].userData.south = true; K.MAT[key].userData.fill = 0.67; return key;
}
