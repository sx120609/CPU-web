// Shared by the buildings of the south (southCivic, southGym, southStation, southGate).
//
// tint(K) draws plain painted parts of any colour into two buffers only: every part gets the texel of its colour in one
// small palette texture, so a dozen trims cost two draw calls. `t` is matt paint, `gl` the same colours as dark glass.
const PALETTES = new WeakMap(), CELLS = 16;

export function tint(K) {
  let P = PALETTES.get(K.MAT);
  if (!P) {
    const c = K.mkCanvas(64, 64), tex = K.canvasTex(c); tex.generateMipmaps = false; tex.minFilter = tex.magFilter = K.THREE.NearestFilter;
    K.MAT['south:tint'] = K.plainMat('#ffffff', { map: tex, roughness: 0.82 });
    K.MAT['south:gloss'] = K.plainMat('#ffffff', { map: tex, roughness: 0.24, metalness: 0.12 });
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
  return { t: pen('south:tint'), gl: pen('south:gloss') };
}

// Cladding of `w` x `h` metres to the panel, three by four of them on the canvas. Walls and caps map four metres to the tile
// (caps eight), so the joints come out in metres on every wall. `stain` darkens the foot of single panels.
export function panels(K, key, { colour, joint, w, h, shade = 6, stain = 0, line = 0.02, roughness = 0.8 }) {
  if (K.MAT[key] && K.MAT[key].userData?.south) return key;
  const nx = 3, ny = 4, S = K.low ? 128 : 256, c = K.mkCanvas(S, S), g = c.getContext('2d'), rn = K.mulberry(key.length * 977 + 5), pw = S / nx, ph = S / ny;
  g.fillStyle = colour; g.fillRect(0, 0, S, S);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const v = (rn() - 0.5) * 2 * shade; g.fillStyle = v > 0 ? `rgba(255,255,255,${v / 100})` : `rgba(0,0,0,${-v / 100})`; g.fillRect(i * pw, j * ph, pw, ph);
    if (stain && rn() < 0.6) for (let k = 0; k < 3; k++) { const x = i * pw + rn() * pw * 0.9, l = ph * (0.3 + rn() * 0.6); const s = g.createLinearGradient(0, (j + 1) * ph - l, 0, (j + 1) * ph); s.addColorStop(0, 'rgba(74,66,56,0)'); s.addColorStop(1, `rgba(74,66,56,${stain * (0.4 + rn() * 0.6)})`); g.fillStyle = s; g.fillRect(x, (j + 1) * ph - l, 1 + rn() * pw * 0.3, l); }
  }
  const lw = Math.max(1, line / w * pw * 1.6), lh = Math.max(1, line / h * ph * 1.6);
  g.fillStyle = joint; for (let i = 0; i < nx; i++) g.fillRect(i * pw - lw / 2, 0, lw, S); g.fillRect(S - lw / 2, 0, lw, S); for (let j = 0; j < ny; j++) g.fillRect(0, j * ph - lh / 2, S, lh); g.fillRect(0, S - lh / 2, S, lh);
  const tex = K.canvasTex(c); tex.repeat.set(4 / (nx * w), 4 / (ny * h));
  K.MAT[key] = K.plainMat('#ffffff', { map: tex, roughness }); K.MAT[key].userData.south = true;
  return key;
}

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
  const tex = K.canvasTex(c, true, false); K.MAT[key] = K.plainMat('#ffffff', { map: tex, roughness: 1, side: K.THREE.DoubleSide }); K.MAT[key].userData.south = true; return key;
}
