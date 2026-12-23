// Shared tools of the buildings in the east of the campus: a local frame that emits single faces instead of whole boxes
// (nobody sees the back of a balcony slab), windows cut out of a facade texture, and the facades and textures of the dormitories.

export const rect4 = ([x0, z0, x1, z1]) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

// u along the front, v out of it (south at angle 0), y up. A viewer in front sees u growing to the right.
export function frame(K, cx, cz, ang) {
  const c = Math.cos(ang), s = Math.sin(ang), at = (u, v) => [cx + c * u - s * v, cz + s * u + c * v];
  const P = (u, v, y, U = 0, V = 0) => { const [x, z] = at(u, v); return [x, y, z, U, V]; };
  // four corners [u, v, y, U, V] and the outward direction [u, v, y]
  const quad = (key, a, b, d, e, n) => K.buf(key).quadO(P(...a), P(...b), P(...d), P(...e), c * n[0] - s * n[1], n[2], s * n[0] + c * n[1]);
  // faces: f front (+v), b back, l / r ends (-u / +u), t top, d underside. Not solid by itself: see hit().
  const box = (key, u0, u1, v0, v1, y0, y1, faces = 'fblrt') => {
    const L = (u1 - u0) / 4, W = (v1 - v0) / 4, H = (y1 - y0) / 4;
    for (const q of faces) {
      if (q === 'f') quad(key, [u0, v1, y0, 0, 0], [u1, v1, y0, L, 0], [u1, v1, y1, L, H], [u0, v1, y1, 0, H], [0, 1, 0]);
      else if (q === 'b') quad(key, [u0, v0, y0, 0, 0], [u1, v0, y0, L, 0], [u1, v0, y1, L, H], [u0, v0, y1, 0, H], [0, -1, 0]);
      else if (q === 'l' || q === 'r') { const u = q === 'l' ? u0 : u1; quad(key, [u, v0, y0, 0, 0], [u, v1, y0, W, 0], [u, v1, y1, W, H], [u, v0, y1, 0, H], [q === 'l' ? -1 : 1, 0, 0]); }
      else { const y = q === 't' ? y1 : y0; quad(key, [u0, v0, y, 0, 0], [u1, v0, y, L / 2, 0], [u1, v1, y, L / 2, W / 2], [u0, v1, y, 0, W / 2], [0, 0, q === 't' ? 1 : -1]); }
    }
  };
  // an upright sheet at v with a piece [U0, V0, U1, V1] of its texture; side -1 looks the other way
  const sheet = (key, u0, u1, v, y0, y1, [a, b, d, e], side = 1) => { if (side < 0) [a, d] = [d, a]; quad(key, [u0, v, y0, a, b], [u1, v, y0, d, b], [u1, v, y1, d, e], [u0, v, y1, a, e], [0, side, 0]); };
  const lot = (u, y) => Math.abs(Math.round((cx + u) * 7.3) * 31 + Math.round((cz + y) * 5.7) * 17) % 61; // which room this is when the shader draws lots for the lights
  return {
    ang, at, quad, box, sheet,
    hit: (u0, u1, v0, v1, y0, y1) => { const q = [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)]; q.forEach((a, i) => { const b = q[(i + 1) % 4]; K.recWall(a[0], a[1], b[0], b[1], y0, y1); }); },
    line: (key, u0, u1, v, y0, y1, side = 1, o = {}) => K.facadeLine(key, side > 0 ? [at(u0, v), at(u1, v)] : [at(u1, v), at(u0, v)], y0, y1, { hit: false, back: true, ...o }),
    // bare wall of a facade: front, or an end when `end` is -1 / 1
    bare(key, u0, u1, v0, v1, y0, y1, end = 0) {
      const f = K.FAC[key.slice(2)], [px, py] = f.at || [3, 3], t = [(px + 0.5) / 512, 1 - (py + 0.5) / 256];
      if (end) quad(key, [end < 0 ? u0 : u1, v0, y0, ...t], [end < 0 ? u0 : u1, v1, y0, ...t], [end < 0 ? u0 : u1, v1, y1, ...t], [end < 0 ? u0 : u1, v0, y1, ...t], [end, 0, 0]);
      else { const v = v1; quad(key, [u0, v, y0, ...t], [u1, v, y0, ...t], [u1, v, y1, ...t], [u0, v, y1, ...t], [0, v1 >= v0 ? 1 : -1, 0]); }
    },
    // the opening [x, y, w, h] (texels of the first cell) of a facade, W x H metres, centred on u and standing on y, on the front or on an end
    window(key, [x, y, w, h], u, v, y0, { W, H, end = 0, side = 1 } = {}) {
      const f = K.FAC[key.slice(2)]; W ??= w / 64 * f.bw; H ??= h / 64 * f.fh;
      const r = lot(u + v, y0), q = [r + x / 512, 1 - (y + h) / 256 + r % 7, r + (x + w) / 512, 1 - y / 256 + r % 7];
      if (end) quad(key, [u, v - W / 2, y0, q[0], q[1]], [u, v + W / 2, y0, q[2], q[1]], [u, v + W / 2, y0 + H, q[2], q[3]], [u, v - W / 2, y0 + H, q[0], q[3]], [end, 0, 0]);
      else sheet(key, u - W / 2, u + W / 2, v, y0, y0 + H, q, side);
    },
  };
}

// Band standing out from a ring: front, underside and top, without the collision of a full wall.
export function band(K, key, ring, out, y0, y1, faces = 'fdt') {
  const o = K.insetPoly(ring, -out), n = ring.length, B = K.buf(key);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, a = o[i], b = o[j], c = ring[j], d = ring[i], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); if (l < 0.02) continue;
    const s = K.pArea(ring) > 0 ? 1 : -1, nx = dz / l * s, nz = -dx / l * s;
    if (faces.includes('f')) B.quadO([a[0], y0, a[1], 0, 0], [b[0], y0, b[1], l / 4, 0], [b[0], y1, b[1], l / 4, (y1 - y0) / 4], [a[0], y1, a[1], 0, (y1 - y0) / 4], nx, 0, nz);
    if (faces.includes('d')) B.quadO([a[0], y0, a[1], 0, 0], [b[0], y0, b[1], l / 8, 0], [c[0], y0, c[1], l / 8, 0.1], [d[0], y0, d[1], 0, 0.1], 0, -1, 0);
    if (faces.includes('t')) B.quadO([a[0], y1, a[1], 0, 0], [b[0], y1, b[1], l / 8, 0], [c[0], y1, c[1], l / 8, 0.1], [d[0], y1, d[1], 0, 0.1], 0, 1, 0);
  }
}

// Beam along a ring, `t` thick to the inside: outside, inside, top and underside.
export function ringBeam(K, key, ring, t, y0, y1) {
  const o = K.insetPoly(ring, t), n = ring.length, B = K.buf(key), s = K.pArea(ring) > 0 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, a = ring[i], b = ring[j], c = o[j], d = o[i], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); if (l < 0.02) continue;
    const nx = dz / l * s, nz = -dx / l * s, u = l / 4, h = (y1 - y0) / 4, T = t / 4;
    B.quadO([a[0], y0, a[1], 0, 0], [b[0], y0, b[1], u, 0], [b[0], y1, b[1], u, h], [a[0], y1, a[1], 0, h], nx, 0, nz); B.quadO([d[0], y0, d[1], 0, 0], [c[0], y0, c[1], u, 0], [c[0], y1, c[1], u, h], [d[0], y1, d[1], 0, h], -nx, 0, -nz);
    for (const [y, g] of [[y1, 1], [y0, -1]]) B.quadO([a[0], y, a[1], 0, 0], [b[0], y, b[1], u, 0], [c[0], y, c[1], u, T], [d[0], y, d[1], 0, T], 0, g, 0);
  }
}
export function railLine(K, line, y0, y1, key = 'dorm:pipe') {
  const B = K.buf(key);
  for (let i = 0; i < line.length - 1; i++) { const a = line[i], b = line[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > 0.05) B.quadO([a[0], y0, a[1], 0, 0], [b[0], y0, b[1], l / 2, 0], [b[0], y1, b[1], l / 2, 1], [a[0], y1, a[1], 0, 1], b[1] - a[1], 0, a[0] - b[0]); }
}
// Walls of the kind that facades are made of catch more light from the sky than plain materials (applyTime in app.js).
export function wallMat(K, key, color, o) { K.mat(key, color, o); K.MAT[key].userData.facade = true; return key; }

// Outlines read off the texture below, in texels of a 64 px cell.
export const WIN = { tile: [18, 15, 26, 31], clay: [18, 13, 26, 34], wensi: [23, 15, 18, 30] };
const cells = (P, [x, y, w, h], o) => P.cell((cx, cy) => P.win(cx + x + 2, cy + y + 2, w - 4, h - 4, { fw: 2, ...o }));
export function dormFacades({ facade }) {
  const T = { c1: '#262d33', c2: '#4d5a64' };
  // 文萃/文轩/文菁/文澜: taupe tiles, single windows (s24, r02). 文枢/文昌: clay tiles, dark frames (r03, r24).
  facade('dormTile', { bw: 3.6, fh: 3.2, lit: 0.6, room: 1, warm: 0.6, grain: 0.55 }, (P) => { P.wall('#a19480'); cells(P, WIN.tile, { ...T, frame: '#5a5550', mull: '#5a5550', mn: 2 }); });
  facade('dormClay', { bw: 3.15, fh: 3.2, lit: 0.6, room: 1, warm: 0.6, grain: 0.75 }, (P) => { P.wall('#bf8a6c'); cells(P, WIN.clay, { ...T, frame: '#3f3c39', mull: '#3f3c39', mn: 2, tr: 0.28 }); });
  // 文思苑: grey-taupe brick with narrow windows (background of t23)
  facade('dormBrick', { bw: 3.6, fh: 3.3, lit: 0.55, room: 1, warm: 0.6, grain: 0.7 }, (P) => { P.wall('#a39c90'); cells(P, WIN.wensi, { ...T, frame: '#6e6a63', mull: '#737a7d', mn: 2, tr: 0.3 }); });
}

// Railings (V 0.5..1) over window bars (V 0..0.5) in one texture, 2 m to the repeat; a condenser; washing.
export function dormMats(K) {
  if (K.MAT['dorm:rail']) return;
  const tex = (w, h, fn, srgb = true) => { const c = K.mkCanvas(w, h), g = c.getContext('2d'); fn(g, K.mulberry(w * 7 + h)); return K.canvasTex(c, srgb); };
  K.mat('dorm:rail', '#ffffff', { alphaTest: 0.4, roughness: 0.6, side: K.THREE.DoubleSide, map: tex(128, 256, (g) => {
    g.fillStyle = '#33312f';
    for (const [y, h] of [[0, 9], [16, 8]]) g.fillRect(0, y, 128, h); for (const y of [38, 54, 70, 86, 102]) g.fillRect(0, y, 128, 5); g.fillRect(0, 0, 6, 128);
    for (let x = 0; x < 128; x += 13) g.fillRect(x, 128, 4, 128); for (const y of [128, 206, 251]) g.fillRect(0, y, 128, 5);
  }) });
  K.mat('dorm:ac', '#ffffff', { roughness: 0.6, map: tex(128, 128, (g) => {
    g.fillStyle = '#e6e6e1'; g.fillRect(0, 0, 128, 128); g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(0, 122, 128, 6); g.fillRect(98, 14, 1.5, 100);
    g.fillStyle = '#34383b'; g.beginPath(); g.arc(50, 64, 41, 0, 7); g.fill(); g.strokeStyle = '#c9ccca'; g.lineWidth = 2.2; for (const r of [12, 21, 30, 39]) { g.beginPath(); g.arc(50, 64, r, 0, 7); g.stroke(); }
    g.fillStyle = '#c9ccca'; g.beginPath(); g.arc(50, 64, 7, 0, 7); g.fill(); for (let y = 24; y < 108; y += 7) { g.fillStyle = '#b4b8b6'; g.fillRect(104, y, 18, 3); }
  }) });
  // white pipe rail along a roof, 2 m to the repeat, 1.1 m high
  K.mat('dorm:pipe', '#ffffff', { alphaTest: 0.35, roughness: 0.5, side: K.THREE.DoubleSide, map: tex(128, 64, (g) => { g.fillStyle = '#eceeed'; g.fillRect(0, 0, 128, 5); g.fillRect(0, 54, 128, 4); for (let x = 0; x < 128; x += 10.67) g.fillRect(x, 0, x ? 2.6 : 5, 64); }) });
  // four lengths of washing, 2.2 x 1.1 m each
  K.mat('dorm:cloth', '#ffffff', { alphaTest: 0.5, roughness: 0.95, side: K.THREE.DoubleSide, map: tex(512, 256, (g, rn) => {
    const col = ['#f1f0ec', '#dcdad4', '#23262b', '#2b2f3d', '#8fa3b8', '#b9a7bd', '#d98f86', '#c8a05a', '#6f7f6a', '#8b3f3d', '#e6d7c3', '#4d5f7c'];
    for (let r = 0; r < 2; r++) for (let q = 0; q < 2; q++) {
      const X = q * 256, Y = r * 128; g.fillStyle = '#8b8d8c'; g.fillRect(X, Y + 3, 256, 2.5);
      for (let x = X + 6; x < X + 236;) {
        const w = 14 + rn() * 22, h = 44 + rn() * 66; g.fillStyle = col[rn() * col.length | 0];
        if (rn() < 0.62) { g.beginPath(); g.moveTo(x + w * 0.36, Y + 7); g.lineTo(x + w * 0.64, Y + 7); g.lineTo(x + w, Y + 17); g.lineTo(x + w * 0.88, Y + 34); g.lineTo(x + w * 0.8, Y + h); g.lineTo(x + w * 0.2, Y + h); g.lineTo(x + w * 0.12, Y + 34); g.lineTo(x, Y + 17); g.closePath(); g.fill(); }
        else { g.fillRect(x + 1, Y + 7, w * 0.42, h); g.fillRect(x + w * 0.5, Y + 7, w * 0.42, h); }
        g.fillStyle = 'rgba(0,0,0,.14)'; g.fillRect(x + w * 0.46, Y + 9, 2, h - 6); x += w * (rn() < 0.2 ? 1.7 : 1.04);
      }
    }
  }) });
  // north face of a stair tower: two columns of 3 x 3 holes on its left half, 1.6 m to the repeat, the face 8 m wide (r02)
  const c = K.mkCanvas(512, 128), g = c.getContext('2d'), rn = K.mulberry(12); g.fillStyle = '#a19480'; g.fillRect(0, 0, 512, 128);
  // small tiles, 8 by 8 px: every one a little different, thin joints both ways
  for (let y = 0; y < 128; y += 8) for (let x = 0; x < 512; x += 8) { const v = rn(); g.fillStyle = `rgba(${v < 0.5 ? '0,0,0' : '255,255,255'},${rn() * 0.04})`; g.fillRect(x, y, 8, 8); }
  g.fillStyle = 'rgba(48,40,32,.13)'; for (let x = 0; x < 512; x += 8) g.fillRect(x, 0, 1, 128); for (let y = 0; y < 128; y += 8) g.fillRect(0, y, 512, 1);
  for (const x0 of [84, 172]) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const x = x0 + i * 22, y = 32 + j * 25; g.fillStyle = '#22211f'; g.fillRect(x, y, 12, 15); g.fillStyle = '#b9ad9b'; g.fillRect(x, y + 13, 12, 2); }
  wallMat(K, 'dorm:perf', '#ffffff', { map: K.canvasTex(c), roughness: 0.8 });
}
