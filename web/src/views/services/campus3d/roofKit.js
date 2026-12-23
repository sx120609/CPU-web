// Flat roofs: surfaces with their joints along the building, and the plant that stands on them.
//
// Read off the aerial photographs of the campus (t26, t24, r14, u01) and the December 2026 satellite tiles: new research
// blocks have pale slabs with dark joints every 3 m and are more than half covered by chillers, air handlers, ducts and
// scrubbers; the older laboratories have a dark patched membrane; teaching blocks carry a few condensers and vents.
// What stands where on a given roof is invented, only the kind and the density follow the pictures.
//
// Parts are listed while the buildings are raised and baked into one mesh per district at the end, so a whole campus of
// plant costs a handful of draw calls. The list is a plain array: dryRun() in app.js cuts it back like every other one.

const SKINS = {
  'roof:slab': { color: '#ebe1d8', tile: 12, tex: 'slab' }, // new research blocks (t26)
  'roof:pale': { color: '#cfcbc2', tile: 12, tex: 'worn' }, // lighter laboratory roofs on the satellite tile
  'roof:warm': { color: '#ada19f', tile: 12, tex: 'worn' }, // weathered concrete (r14, 理学楼)
  'roof:membrane': { color: '#8b8883', tile: 16, tex: 'felt' }, // felt with lighter patches (安评中心 in t26)
};
const BY_OLD_KEY = { 'roof:light': 'roof:pale', 'roof:mid': 'roof:warm', 'roof:dark': 'roof:membrane' };

// Kind of roof by name. `at` limits the plant to a stretch of the roof, as fractions of its length from west to east;
// `arms` are the exhaust ducts that bend over to the eaves in a row (化学楼 and 成药性评价中心 on the satellite tile).
const STYLES = [
  [/新建科研楼 A/, { type: 'research', skin: 'roof:slab' }],
  [/新建科研楼/, { type: 'research', skin: 'roof:slab' }],
  [/综合研发楼/, { type: 'research', skin: 'roof:slab' }],
  [/化学楼/, { type: 'lab', arms: 7.2 }],
  [/实训楼/, { type: 'lab', at: [0.42, 0.71] }],
  [/安评中心/, { type: 'lab', at: [0, 0.48] }], // the ducts of the east half are in corrections/research.js
  [/分析楼/, { type: 'lab' }],
  [/理学楼|经管文楼|科学楼|同位素楼/, { type: 'light' }],
  [/教学楼|求.楼/, { type: 'teach' }],
  [/食堂/, { type: 'canteen' }],
  [/苑/, { type: 'dorm' }],
  [/图书馆|行政楼|会议中心|门诊|后勤/, { type: 'office' }],
  [/库房/, { type: 'none' }],
];
export function roofStyle(name = '') { const row = STYLES.find(([re]) => re.test(name)); return row ? row[1] : { type: 'plain' }; }

const N_ATLAS = 1024;
const R = (x, y, w, h) => [(x + 1) / N_ATLAS, 1 - (y + h - 1) / 512, (x + w - 1) / N_ATLAS, 1 - (y + 1) / 512];
const STRIP = { duct: [1 - 62 / 512, 1 - 2 / 512], pipe: [1 - 94 / 512, 1 - 66 / 512], dark: [1 - 126 / 512, 1 - 98 / 512] };
const A = {
  tank: R(0, 128, 512, 128), vrfSide: R(512, 128, 128, 128), vrfTop: R(640, 128, 128, 128), ahu: R(768, 128, 256, 128),
  chSide: R(0, 256, 512, 128), chTop: R(512, 256, 512, 128), white: R(0, 384, 128, 128), stack: R(128, 384, 128, 128), dark: R(256, 384, 128, 128),
};

function drawAtlas(mkCanvas, low, rn) {
  const s = low ? 0.5 : 1, c = mkCanvas(1024 * s, 512 * s), g = c.getContext('2d'); g.scale(s, s);
  const fill = (col, x, y, w, h) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  const dirt = (x, y, w, h, n, a) => { for (let i = 0; i < n; i++) { const v = rn() * a, l = 4 + rn() * h * 0.6; fill(rn() < 0.7 ? `rgba(60,52,44,${v})` : `rgba(255,255,255,${v})`, x + rn() * (w - 3), y + rn() * (h - l), 1 + rn() * 3, l); } };
  const fan = (x, y, r) => {
    g.fillStyle = '#c9cccb'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    g.fillStyle = '#24272a'; g.beginPath(); g.arc(x, y, r * 0.88, 0, 7); g.fill();
    g.fillStyle = '#4c5154'; for (let k = 0; k < 5; k++) { const a = k * 1.2566 + r; g.beginPath(); g.moveTo(x, y); g.arc(x, y, r * 0.8, a, a + 0.6); g.closePath(); g.fill(); }
    g.strokeStyle = 'rgba(214,217,217,.75)'; g.lineWidth = 1.2; for (const q of [0.42, 0.68]) { g.beginPath(); g.arc(x, y, r * q, 0, 7); g.stroke(); }
    g.beginPath(); g.moveTo(x - r * 0.88, y); g.lineTo(x + r * 0.88, y); g.moveTo(x, y - r * 0.88); g.lineTo(x, y + r * 0.88); g.stroke();
    fill('#b9bdbd', x - r * 0.12, y - r * 0.12, r * 0.24, r * 0.24);
  };
  // sheet duct: a flange every 1.2 m, a cross fold in each length
  fill('#b9c4cc', 0, 0, 1024, 64);
  for (let x = 0; x < 1024; x += 128) {
    fill(['#c3ccd2', '#b3bfc8', '#bcc6cc'][Math.floor(rn() * 3)], x, 0, 128, 64);
    g.strokeStyle = 'rgba(255,255,255,.3)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 128, 64); g.moveTo(x, 64); g.lineTo(x + 128, 0); g.stroke();
    fill('#7d8890', x, 0, 4, 64); fill('#dfe5e8', x + 4, 0, 3, 64);
  }
  dirt(0, 0, 1024, 64, 90, 0.12);
  fill('#e2e3e1', 0, 64, 1024, 32); for (let x = 0; x < 1024; x += 128) { fill('#a9adae', x, 64, 5, 32); fill('#f3f4f2', x + 5, 64, 4, 32); } dirt(0, 64, 1024, 32, 60, 0.14);
  fill('#4a4d50', 0, 96, 1024, 32); dirt(0, 96, 1024, 32, 40, 0.2);
  // tank: vertical staves, two hoops, streaks
  fill('#d2d4d2', 0, 128, 512, 128); for (let x = 0; x < 512; x += 32) fill('rgba(90,96,98,.16)', x, 128, 2, 128);
  for (const y of [158, 214]) { fill('#8d9393', 0, y, 512, 7); fill('#eceeed', 0, y - 2, 512, 2); } dirt(0, 128, 512, 128, 110, 0.12);
  // condenser cabinet: dark coil behind a pale frame, one fan on top
  fill('#dcdedb', 512, 128, 128, 128); fill('#3a3f42', 522, 140, 108, 88); g.fillStyle = '#6d7476'; for (let y = 144; y < 226; y += 6) g.fillRect(522, y, 108, 2); fill('#dcdedb', 574, 140, 4, 88);
  fill('#dcdedb', 640, 128, 128, 128); fan(704, 192, 52);
  // air handler: panels, door, louvred intake
  fill('#d8dbdb', 768, 128, 256, 128); for (let x = 768; x < 1024; x += 64) { fill('#9aa1a4', x, 128, 3, 128); fill('#f0f2f1', x + 3, 128, 2, 128); } fill('#9aa1a4', 768, 128, 256, 3); fill('#83898c', 768, 246, 256, 10);
  fill('#454b4f', 776, 146, 48, 88); g.fillStyle = '#8b9294'; for (let y = 150; y < 232; y += 7) g.fillRect(776, y, 48, 2); fill('#5e666a', 936, 186, 4, 14); dirt(768, 128, 256, 128, 60, 0.12);
  // chiller, 6 m long: closed casing on one half, coils under the fans on the other
  fill('#dfe0dc', 0, 256, 512, 128); for (let x = 0; x < 256; x += 52) { fill('#a3a9aa', x, 256, 2, 128); fill('#f4f5f3', x + 2, 256, 2, 128); }
  fill('#565d61', 264, 274, 240, 86); g.fillStyle = '#9aa1a3'; for (let y = 278; y < 358; y += 6) g.fillRect(264, y, 240, 2); for (let x = 264; x < 505; x += 60) fill('#dfe0dc', x, 268, 5, 100); dirt(0, 256, 512, 128, 110, 0.14);
  fill('#e4e5e1', 512, 256, 512, 128); for (let x = 512; x < 768; x += 52) { fill('#aab0b0', x, 256, 2, 128); fill('#f6f7f5', x + 2, 256, 2, 128); } fan(833, 320, 54); fan(951, 320, 54); dirt(512, 256, 256, 128, 50, 0.12);
  fill('#e6e7e3', 0, 384, 128, 128); dirt(0, 384, 128, 128, 40, 0.1); fill('rgba(110,116,118,.5)', 0, 384, 128, 2);
  fill('#d9dad7', 128, 384, 128, 128); for (const y of [410, 470]) fill('#8f9596', 128, y, 128, 5); dirt(128, 384, 128, 128, 40, 0.14);
  fill('#33373a', 256, 384, 128, 128); g.fillStyle = '#565c5f'; for (let y = 390; y < 512; y += 10) g.fillRect(256, y, 128, 3);
  return c;
}

function drawSkin(kind, mkCanvas, low, rn) {
  const N = 512, s = low ? 0.5 : 1, c = mkCanvas(N * s, N * s), g = c.getContext('2d'); g.scale(s, s);
  const blob = (x, y, r, col) => { for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) { if (x + ox + r < 0 || x + ox - r > N || y + oy + r < 0 || y + oy - r > N) continue; const q = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r); q.addColorStop(0, col); q.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); g.fillStyle = q; g.fillRect(x + ox - r, y + oy - r, 2 * r, 2 * r); } };
  if (kind === 'felt') {
    // the map darkens a mid grey: rolled felt every metre, lighter repairs, dark ponds
    g.fillStyle = '#8f8e8c'; g.fillRect(0, 0, N, N);
    for (let i = 0; i < 16; i++) { const v = 134 + rn() * 20 | 0; g.fillStyle = `rgb(${v},${v},${v - 1})`; g.fillRect(0, i * 32, N, 31); g.fillStyle = 'rgba(38,38,38,.6)'; g.fillRect(0, i * 32, N, 1.5); g.fillRect(rn() * N, i * 32, 1.5, 32); }
    for (let i = 0; i < 9; i++) { const w = 16 + rn() * 60, h = 10 + rn() * 26, v = 170 + rn() * 50 | 0; g.fillStyle = `rgba(${v},${v - 2},${v - 6},.55)`; g.fillRect(rn() * (N - w), rn() * (N - h), w, h); }
    for (let i = 0; i < 12; i++) blob(rn() * N, rn() * N, 30 + rn() * 70, rn() < 0.6 ? 'rgba(40,38,36,.28)' : 'rgba(214,210,202,.2)');
  } else {
    g.fillStyle = kind === 'slab' ? '#f7f6f4' : '#ececea'; g.fillRect(0, 0, N, N);
    const n = kind === 'slab' ? 4 : 12, d = N / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const v = (kind === 'slab' ? 238 : 218) + rn() * 17 | 0; g.fillStyle = `rgb(${v},${v},${v - 2})`; g.fillRect(i * d, j * d, d, d); }
    for (let i = 0; i < 16; i++) blob(rn() * N, rn() * N, 24 + rn() * 80, rn() < 0.7 ? `rgba(96,84,72,${kind === 'slab' ? 0.13 : 0.26})` : 'rgba(255,255,255,.3)');
    if (kind === 'slab') { g.fillStyle = '#5d5a56'; for (let i = 0; i < 4; i++) { g.fillRect(i * d - 3.2, 0, 6.4, N); g.fillRect(0, i * d - 3.2, N, 6.4); } g.fillRect(N - 3.2, 0, 3.2, N); g.fillRect(0, N - 3.2, N, 3.2); }
    else { g.fillStyle = 'rgba(58,54,50,.38)'; for (let i = 0; i < n; i++) { g.fillRect(i * d, 0, 1.4, N); g.fillRect(0, i * d, N, 1.4); } g.fillStyle = 'rgba(48,45,42,.55)'; for (let i = 0; i < 2; i++) { g.fillRect(i * 256, 0, 4, N); g.fillRect(0, i * 256, N, 4); } }
  }
  for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(${rn() < 0.5 ? '0,0,0' : '255,255,255'},${rn() * 0.09})`; g.fillRect(rn() * N, rn() * N, 1 + rn() * 2, 1 + rn() * 2); }
  return c;
}

// ---- parts as triangles around their own origin: x along, y up, z across ----
class Solid {
  constructor() { this.t = []; }
  // corners anticlockwise as seen from outside; uv as [u0, v0, u1, v1] from a to c
  quad(a, b, c, d, [u0, v0, u1, v1], n) { const P = [[a, u0, v0], [b, u1, v0], [c, u1, v1], [d, u0, v1]]; for (const [i, j, k] of [[0, 1, 2], [0, 2, 3]]) this.t.push([P[i], P[j], P[k], n]); }
  box(x0, x1, y0, y1, z0, z1, side, top, end = side) {
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], side); this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [side[2], side[1], side[0], side[3]]);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], end); this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], end);
    if (top) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], top);
  }
  // revolve [radius, height, v] rows
  lathe(rows, seg, [u0, v0, u1, v1]) {
    for (let r = 0; r < rows.length - 1; r++) {
      const [ra, ya, va] = rows[r], [rb, yb, vb] = rows[r + 1], nl = Math.hypot(yb - ya, ra - rb) || 1, ny = (ra - rb) / nl, nr = (yb - ya) / nl;
      for (let i = 0; i < seg; i++) {
        const p = (k, rad, y, v) => { const a = -k / seg * Math.PI * 2; return [[Math.cos(a) * rad, y, Math.sin(a) * rad], u0 + (u1 - u0) * k / seg, v0 + (v1 - v0) * v, [Math.cos(a) * nr, ny, Math.sin(a) * nr]]; };
        const a = p(i, ra, ya, va), b = p(i + 1, ra, ya, va), c = p(i + 1, rb, yb, vb), d = p(i, rb, yb, vb);
        if (ra > 0.001) this.t.push([a, b, c]); if (rb > 0.001) this.t.push([a, c, d]);
      }
    }
  }
}
const part = (u0, u1, [a, b, c, d]) => [a + (c - a) * u0, b, a + (c - a) * u1, d];
function makeParts(low) {
  const out = {}, make = (k, fn) => { const s = new Solid(); fn(s); out[k] = s.t; };
  make('chiller', (s) => { // 6 x 2.2 x 2.4
    if (!low) s.box(-2.8, 2.8, 0, 0.3, -0.85, 0.85, A.dark);
    s.box(-3, 0.05, 0.3, 2.4, -1.1, 1.1, part(0, 0.5, A.chSide), part(0, 0.5, A.chTop), part(0, 0.18, A.chSide));
    s.box(0.05, 3, 0.3, 2.05, -1.1, 1.1, part(0.5, 1, A.chSide), part(0.5, 1, A.chTop), part(0.52, 0.7, A.chSide));
  });
  make('vrf', (s) => s.box(-0.55, 0.55, 0.1, 1.7, -0.45, 0.45, A.vrfSide, A.vrfTop)); // 1.1 x 0.9 x 1.7
  make('ahu', (s) => { if (!low) s.box(-1.5, 1.5, 0, 0.25, -0.8, 0.8, A.dark); s.box(-1.6, 1.6, 0.25, 2.05, -1, 1, A.ahu, A.white, part(0, 0.25, A.ahu)); }); // 3.2 x 2 x 2
  make('tank', (s) => { const n = low ? 6 : 10; s.lathe([[1, 0, 0], [1, 2.25, 1]], n, A.tank); s.lathe(low ? [[1.04, 2.25, 0], [0.2, 2.95, 1]] : [[1.04, 2.25, 0], [0.3, 2.66, 0.8], [0.3, 2.95, 0.9], [0, 2.95, 1]], n, A.white); });
  make('stack', (s) => { const n = low ? 5 : 10; s.lathe([[0.75, 0, 0], [0.62, 3.6, 1]], n, A.stack); s.lathe(low ? [[1.05, 3.72, 0], [0, 4.05, 1]] : [[0.5, 3.6, 0], [1.05, 3.72, 0.3], [1.05, 3.88, 0.4], [0, 4.05, 1]], n, A.white); });
  make('vent', (s) => { const n = low ? 4 : 7; if (!low) s.lathe([[0.16, 0, 0], [0.16, 0.62, 0.7]], n, A.stack); s.lathe(low ? [[0.2, 0, 0], [0.3, 0.7, 0.8], [0, 0.92, 1]] : [[0.34, 0.56, 0], [0.34, 0.72, 0.3], [0, 0.92, 1]], n, A.white); });
  return out;
}

export function createRoofKit(ctx) {
  const { THREE, MAT, plainMat, mkCanvas, canvasTex, mulberry, obb, pip, insetPoly, pArea, pBox, low } = ctx;
  const { addWalls, addCap, addBox, addParapet, recWall, inCoasterWay, seedOf, owner = () => null } = ctx;
  const LIST = [], CHOSEN = new WeakMap(), TEX = {};
  let PARTS = null;

  // ---- surfaces ----
  const skinMat = (key) => {
    const q = SKINS[key]; if (!q || MAT[key]) return key;
    TEX[q.tex] ||= canvasTex(drawSkin(q.tex, mkCanvas, low, mulberry(seedOf('roof ' + q.tex))));
    MAT[key] = plainMat(q.color, { map: TEX[q.tex], roughness: 0.95 }); return key;
  };
  const styleOf = (p) => { const b = owner(), own = CHOSEN.get(p); return { ...(b ? roofStyle(b.name) : { type: 'plain' }), ...own }; };
  // The key a flat roof is drawn with, and its texture frame: joints run along the building, not along the map.
  function skin(key, poly) {
    let k = key;
    if (BY_OLD_KEY[key]) { const own = CHOSEN.get(poly)?.skin; if (own) k = own; else if (owner() && Math.abs(pArea(poly)) > 60) { const s = roofStyle(owner().name).skin; k = s || BY_OLD_KEY[key]; } }
    const q = SKINS[k]; if (!q) return [k, null];
    skinMat(k);
    const ob = obb(poly), t = q.tile, x0 = ob.cx - ob.ux * ob.L / 2 + ob.uz * ob.W / 2, z0 = ob.cz - ob.uz * ob.L / 2 - ob.ux * ob.W / 2;
    return [k, ([x, z]) => [((x - x0) * ob.ux + (z - z0) * ob.uz) / t, ((x - x0) * -ob.uz + (z - z0) * ob.ux) / t]];
  }

  // ---- single parts, for roofs with a layout of their own ----
  const SIZE = { chiller: [6, 2.2, 2.4], vrf: [1.1, 0.9, 1.7], ahu: [3.2, 2, 2.05], tank: [2, 2, 2.95], stack: [2.1, 2.1, 4.05], vent: [0.7, 0.7, 0.92] };
  const clash = (x, z, top, r) => inCoasterWay(x, z, top, 3 + r);
  // `ang` turns the long side like rectPoly does; s is one factor or [along, up, across]. False when the coaster is in the way.
  function place(kind, x, y, z, ang = 0, s = 1, tint = 1) {
    const [sx, sy, sz] = Array.isArray(s) ? s : [s, s, s], [l, w, h] = SIZE[kind], half = Math.hypot(l * sx, w * sz) / 2;
    if (clash(x, z, y + h * sy, half)) return false;
    LIST.push([kind, x, y, z, ang, sx, sy, sz, tint]);
    if (y <= 14 && kind !== 'vent') { const c = Math.cos(ang), n = Math.sin(ang), a = l * sx / 2, b = w * sz / 2, q = [[-a, -b], [a, -b], [a, b], [-a, b]].map(([u, v]) => [x + c * u - n * v, z + n * u + c * v]); q.forEach((p, i) => recWall(...p, ...q[(i + 1) % 4], y, y + h * sy)); }
    return true;
  }
  // A run through [x, y, z] points with rounded bends: sheet duct of w x h, or a round pipe (h = 0) of diameter w.
  function run(pts, w = 0.8, h = 0.6, { tint = 1, bend = 1.1, strip = h ? 'duct' : 'pipe' } = {}) {
    for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 4)); for (let k = 0; k <= n; k++) if (clash(a[0] + (b[0] - a[0]) * k / n, a[2] + (b[2] - a[2]) * k / n, Math.max(a[1], b[1]) + (h || w), w / 2)) return false; }
    LIST.push(['run', pts, w, h, bend, strip, tint]); return true;
  }

  // ---- a whole roof ----
  function roofKit(p, y, opt = {}) {
    const q = { ...styleOf(p), ...opt }; if (q.type === 'none') return;
    const zones = q.zones || bars(p), seed = q.seed ?? seedOf(`${Math.round(p[0][0])},${Math.round(p[0][1])},${Math.round(y)}`);
    zones.forEach((zone, i) => (Array.isArray(zone) ? fit(p, zone, y, q, mulberry(seed + i * 7919)) : fit(p, zone.p, y, { ...q, ...zone }, mulberry(seed + i * 7919))));
  }
  // An L, H or U falls apart into straight bars, cut across whichever axis leaves the larger pieces.
  function bars(p) {
    const ob = obb(p); if (Math.abs(pArea(p)) > ob.L * ob.W * 0.84) return [p];
    const loc = p.map(([x, z]) => [(x - ob.cx) * ob.ux + (z - ob.cz) * ob.uz, -(x - ob.cx) * ob.uz + (z - ob.cz) * ob.ux]);
    const cut = (k) => {
      const at = [...new Set(loc.map((v) => Math.round(v[k] * 2) / 2))].sort((a, b) => a - b).filter((v, i, l) => !i || v - l[i - 1] > 1.5), out = [];
      for (let i = 0; i < at.length - 1; i++) {
        const m = (at[i] + at[i + 1]) / 2, x = [];
        loc.forEach((a, j) => { const b = loc[(j + 1) % loc.length]; if ((a[k] > m) !== (b[k] > m)) x.push(a[1 - k] + (b[1 - k] - a[1 - k]) * (m - a[k]) / (b[k] - a[k])); });
        x.sort((a, b) => a - b);
        for (let j = 0; j + 1 < x.length; j += 2) { const last = out.find((r) => r[1] === at[i] && Math.abs(r[2] - x[j]) < 1.5 && Math.abs(r[3] - x[j + 1]) < 1.5); if (last) last[1] = at[i + 1]; else out.push([at[i], at[i + 1], x[j], x[j + 1]]); }
      }
      return { out, k, score: out.reduce((a, r) => a + ((r[1] - r[0]) * (r[3] - r[2])) ** 2, 0) };
    };
    const best = [cut(0), cut(1)].sort((a, b) => b.score - a.score)[0];
    return best.out.map(([a, b, c, d]) => [[a, c], [b, c], [b, d], [a, d]].map((v) => { const u = v[best.k], w = v[1 - best.k]; return [ob.cx + ob.ux * u - ob.uz * w, ob.cz + ob.uz * u + ob.ux * w]; }));
  }
  function fit(p, zone, y, q, rn) {
    const ob = obb(zone); if (ob.L < 12 || ob.W < 7) return;
    if (ob.ux < 0) { ob.ux = -ob.ux; ob.uz = -ob.uz; ob.ang += Math.PI; }
    const clear = q.edge ?? (ob.W < 14 ? 1.7 : 2.3), inside = insetPoly(p, clear - 0.25), own = zone === p ? inside : insetPoly(zone, 0.4), taken = [];
    const at = (u, v) => [ob.cx + ob.ux * u - ob.uz * v, ob.cz + ob.uz * u + ob.ux * v];
    const free = (u, v, l, w, pad = 0.15) => {
      const a = l / 2 + pad, b = w / 2 + pad;
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0], [0, -1], [0, 1], [-1, 0], [1, 0]]) { const c = at(u + i * a, v + j * b); if (!pip(...c, inside) || !pip(...c, own) || q.holes?.some((g) => pip(...c, insetPoly(g, -1.2)))) return false; }
      return !taken.some((t) => Math.abs(t[0] - u) < t[2] + a && Math.abs(t[1] - v) < t[3] + b);
    };
    const claim = (u, v, l, w) => taken.push([u, v, l / 2, w / 2]);
    const put = (kind, u, v, { turn = 0, s = 1, tint = 1, dy = 0 } = {}) => {
      const [l, w] = SIZE[kind], k = Array.isArray(s) ? s : [s, s, s], a = turn ? w * k[2] : l * k[0], b = turn ? l * k[0] : w * k[2];
      if (!free(u, v, a, b)) return false; const [x, z] = at(u, v);
      if (!place(kind, x, y + dy, z, ob.ang + (turn ? Math.PI / 2 : 0), s, tint)) return false;
      claim(u, v, a, b); return true;
    };
    const line = (pts, w, h, o) => { if (pts.some(([u, , v], i) => { const [a, , b] = pts[i + 1] || pts[i], n = Math.ceil(Math.hypot(a - u, b - v) / 1.5) || 1; for (let k = 0; k <= n; k++) { const c = at(u + (a - u) * k / n, v + (b - v) * k / n); if (!pip(...c, inside) || q.holes?.some((g) => pip(...c, g))) return true; } return false; })) return false; return run(pts.map(([u, dy, v]) => { const [x, z] = at(u, v); return [x, y + dy, z]; }), w, h, o); };
    const u0 = -ob.L / 2 + clear, u1 = ob.L / 2 - clear, V = ob.W / 2 - clear, from = q.at ? u0 + (u1 - u0) * q.at[0] : u0, to = q.at ? u0 + (u1 - u0) * q.at[1] : u1;

    // stair heads: the wall colour, a parapet of their own, near the ends
    const stairs = q.stairs ?? (ob.L > 70 && ob.W > 13 ? 2 : ob.L > 24 && ob.W > 9 ? 1 : 0);
    const side = rn() < 0.5 ? 1 : -1, d = Math.min(7, ob.W * 0.42), l = Math.min(7.5, ob.L * 0.2), hh = q.stairH ?? 3.4;
    for (let i = 0; i < stairs; i++) {
      const u = (i ? 1 : -1) * (ob.L / 2 - clear - l / 2 - 0.8), v = side * (i ? -1 : 1) * (V - d / 2); if (!free(u, v, l, d, 0)) continue;
      const [x, z] = at(u, v); if (clash(x, z, y + hh + 0.6, Math.hypot(l, d) / 2)) continue;
      stairHead(x, y, z, l, d, hh, ob.ang, q.wall, v > 0 ? -1 : 1); claim(u, v, l + 1.6, d + 1.6);
    }
    const dense = q.type === 'research' || q.type === 'lab';
    if (q.arms) for (let u = u0 + 2; u < u1 - 1; u += q.arms) for (const s of q.armSides || [-1, 1]) {
      const v = s * (V - 0.5); if (!free(u, s * (V - 2.4), 1.2, 5, 0)) continue;
      line([[u, 0, s * (V - 4.6)], [u, 1.7, s * (V - 4.6)], [u, 1.7, v], [u, 0.5, v]], 0.9, 0.75, { bend: 1.3 }); claim(u, s * (V - 2.4), 1.2, 5);
    }
    if (!dense) { light(); return; }

    // modules along the roof; the densest third of a real roof is chillers, the rest air handlers, ducts and scrubbers
    // A long collecting duct along one edge ties the air handlers together; the lanes share what is left of the width.
    let flip = rn() < 0.5 ? 1 : -1; const open = () => free(from + (to - from) * 0.65, flip * (V - 0.3), (to - from) * 0.68, 1.1, 0); if (!open()) flip = -flip;
    const spine = q.type === 'research' && V > 5 && open() && line([[from + (to - from) * 0.3, 0.5, flip * (V - 0.3)], [to - 1.5, 0.5, flip * (V - 0.3)]], 1.1, 0.85); if (spine) claim(from + (to - from) * 0.65, flip * (V - 0.3), (to - from) * 0.7, 1.2);
    const mid = spine ? -flip * 0.75 : 0, half = spine ? V - 0.75 : V, lanes = Math.max(1, Math.floor((2 * half + 0.6) / 4)), lane = (k) => mid + (k - (lanes - 1) / 2) * Math.min(4.6, (2 * half - 2.2) / Math.max(1, lanes - 1));
    const plan = q.plan || (q.type === 'research' ? ['scrub', 'chill', 'chill', 'ahu', 'tray', 'ahu', 'scrub', 'ahu'] : ['ahu', 'gap', 'chill', 'scrub', 'ahu', 'tray', 'gap']);
    let u = from + 0.5, k = Math.floor(rn() * plan.length);
    while (u < to - 4) {
      const kind = plan[(k = (k + 1) % plan.length)], room = to - u;
      if (kind === 'gap') { for (let i = 0; i < 2; i++) put('vent', u + 1.6 + rn() * 1.6, (rn() - 0.5) * 2 * (V - 1)); u += 4.4 + rn() * 2; continue; }
      if (kind === 'chill') {
        const len = Math.min(13.4, room), n = Math.floor((len + 0.4) / 6.6); if (!n) { k = plan.length - 1; u += 2; continue; }
        for (let j = 0; j < lanes; j++) {
          const v = lane(j);
          if (j === (flip > 0 ? 0 : lanes - 1) && lanes > 1) { for (const o of low ? [0] : [-0.62, 0.62]) for (let a = 0; a < n * 5; a++) put('vrf', u + 0.8 + a * 1.28, v + o, { tint: 0.94 + rn() * 0.08 }); continue; }
          for (let i = 0; i < n; i++) put('chiller', u + 3.2 + i * 6.6, v, { s: [rn() < 0.5 ? 1 : -1, 1, 1], tint: 0.93 + rn() * 0.1 });
        }
        for (let j = 0; j < lanes - 1; j++) for (const o of low ? [0] : [-0.28, 0.1]) line([[u + 0.2, 0.55, (lane(j) + lane(j + 1)) / 2 + o], [u + n * 6.6 - 0.2, 0.55, (lane(j) + lane(j + 1)) / 2 + o]], 0.26, 0);
        // the pipe bridge that ties the lanes together
        if (lanes > 1) for (const o of low ? [0] : [0, 0.4]) line([[u - 0.15 + o, 0.2, lane(0) - 1], [u - 0.15 + o, 2.85, lane(0) - 1], [u - 0.15 + o, 2.85, lane(lanes - 1) + 1], [u - 0.15 + o, 0.2, lane(lanes - 1) + 1]], 0.3, 0, { bend: 0.5 });
        u += n * 6.6 + 1; continue;
      }
      if (kind === 'ahu') {
        const len = Math.min(10.5, room); if (len < 8) { u += len; continue; }
        const trunk = u + len - 1.2;
        const ends = [lane(0) - 0.8, lane(lanes - 1) + 0.8]; if (flip < 0) ends.reverse();
        if (!free(trunk, mid, 1.3, 2 * half - 0.8, 0) || !line([[trunk, 1.35, ends[0]], [trunk, 1.35, ends[1]], ...(spine ? [[trunk, 0.6, ends[1]]] : [])], 1.25, 0.8, { bend: 0.5 })) { u += 3; continue; } claim(trunk, mid, 1.3, 2 * half);
        for (let j = 0; j < lanes; j++) {
          const v = lane(j), a = u + 2 + rn() * 0.6; if (!put('ahu', a, v, { s: [1, 0.85 + rn() * 0.3, 1], tint: 0.92 + rn() * 0.1 })) continue;
          if (rn() < 0.55) line([[a + 1.5, 1.2, v], [trunk - 0.5, 1.2, v]], 0.85, 0.7);
          else line([[a + 0.4, 1.9, v], [a + 0.4, 2.75, v], [a + 3.6, 2.75, v], [a + 3.6, 1.35, v], [trunk - 0.5, 1.35, v]], 0.8, 0.65, { bend: 0.8 });
          if (rn() < 0.7 && !low) line([[a - 1.5, 0.9, v], [a - 2.1, 0.9, v], [a - 2.1, 0.1, v]], 0.7, 0.6, { bend: 0.4 });
        }
        u += len + 0.6; continue;
      }
      if (kind === 'tray') { // parallel ducts turning together from the long axis to the edge
        const len = Math.min(9, room), n = Math.min(4, Math.floor(half / 1.3)); if (len < 6 || !free(u + len / 2, mid, len, 2 * half - 1.6, 0)) { u += len; continue; }
        for (let j = 0; j < n; j++) { const o = j * 1.25, far = mid + flip * (half - (spine ? 1.4 : 1) - o); line([[u + 0.4, 0.5, far], [u + len - 1 - o, 0.5, far], [u + len - 1 - o, 0.5, mid - flip * (half - 0.8 - (j % 2) * 1.6)]], 0.85, 0.65, { tint: 0.92 + rn() * 0.12 }); }
        claim(u + len / 2, mid, len, 2 * half); u += len + 0.6; continue;
      }
      // scrub: tanks in a row across the roof, tied by a round duct, with a stack beside them
      const len = Math.min(7.2, room); if (len < 5) { u += len; continue; }
      const row = []; for (let v = mid - half + 1.4; v < mid + half - 1; v += 2.9) if (put('tank', u + 1.5, v, { s: [0.9, 0.95, 0.9], tint: 0.94 + rn() * 0.08 })) row.push(v);
      if (row.length > 1) line([[u + 1.5, 2.95, row[0]], [u + 1.5, 3.3, row[0]], [u + 1.5, 3.3, row[row.length - 1]], [u + 1.5, 2.95, row[row.length - 1]]], 0.6, 0, { bend: 0.3 });
      for (let j = 0; j < lanes; j += 2) { const v = lane(j) + 0.4; if (put('stack', u + 5, v, { s: [0.62, 0.9 + rn() * 0.15, 0.62] })) line([[u + 2.3, 1.1, v], [u + 4.7, 1.1, v]], 0.7, 0, {}); }
      u += len + 0.4;
    }

    function light() {
      const kitchen = q.type === 'canteen', groups = q.type === 'plain' ? 1 : kitchen ? 3 : Math.max(1, Math.round(ob.L * ob.W / (q.type === 'light' ? 420 : 640)));
      for (let g = 0; g < groups; g++) {
        const c = from + (to - from) * (g + 0.35 + rn() * 0.3) / groups, v = (rn() < 0.5 ? -1 : 1) * V * 0.45, n = 3 + Math.floor(rn() * 3);
        for (let a = 0; a < n; a++) put('vrf', c + (a - n / 2) * 1.35, v, { tint: 0.95 + rn() * 0.07 });
        if (q.type === 'light' && !low) line([[c - n * 0.7, 0.3, v + 0.8], [c + n * 0.7 + 3, 0.3, v + 0.8]], 0.2, 0);
      }
      if (kitchen || q.type === 'light') for (let g = 0; g < (kitchen ? 3 : 2); g++) {
        const c = from + (to - from) * (0.2 + g * 0.3 + rn() * 0.12), v = V * (rn() - 0.5) * 0.8;
        if (put('ahu', c, v, { s: [0.9, 0.8, 0.85] }) && put('stack', c + 3.4, v, { s: [0.5, 0.7, 0.5] })) line([[c + 1.3, 0.9, v], [c + 3.2, 0.9, v]], 0.6, 0.5);
      }
      const step = q.type === 'dorm' ? 3.6 : low ? 11 : 7.5; for (let c = u0 + 2; c < u1 - 1; c += step) put('vent', c, -V * 0.12 + (rn() - 0.5) * V * 0.5);
    }
  }
  function stairHead(x, y, z, l, d, h, ang, key = 'trim:white', door = 1) {
    const c = Math.cos(ang), n = Math.sin(ang), q = [[-l / 2, -d / 2], [l / 2, -d / 2], [l / 2, d / 2], [-l / 2, d / 2]].map(([u, v]) => [x + c * u - n * v, z + n * u + c * v]);
    addWalls(key, q, y, y + h - 0.4); addCap(skinMat('roof:pale'), q, y + h - 0.4); addParapet(key, q, y + h - 0.4, 0.5, 0.3);
    const v = door * (d / 2 + 0.03); addBox('trim:dark', x - n * v, y + 0.05, z + c * v, 1.1, 0.08, 2.1, ang);
  }

  // ---- baking ----
  function bake() {
    if (!LIST.length) return [];
    PARTS ||= makeParts(low);
    const size = low ? 1060 : 430, cells = new Map(), cell = (x, z) => { const k = Math.floor((x + 760) / size) + ',' + Math.floor((z + 1160) / size); if (!cells.has(k)) cells.set(k, { p: [], n: [], u: [], c: [] }); return cells.get(k); };
    const tri = (B, P, N, U, tint) => {
      const [a, b, c] = P, x = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), y = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), z = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), l = Math.hypot(x, y, z);
      if (l < 1e-6) return; // a face without area turns into black blocks in the bloom
      for (let i = 0; i < 3; i++) { B.p.push(...P[i]); const m = N?.[i] || [x / l, y / l, z / l], ml = Math.hypot(...m) || 1; B.n.push(m[0] / ml, m[1] / ml, m[2] / ml); B.u.push(...U[i]); B.c.push(tint); }
    };
    for (const e of LIST) {
      INFO.kinds[e[0]] = (INFO.kinds[e[0]] || 0) + 1;
      if (e[0] === 'run') { sweep(e, (P, N, U) => tri(cell(e[1][0][0], e[1][0][2]), P, N, U, e[6])); continue; }
      const [kind, x, y, z, ang, sx, sy, sz, tint] = e, c = Math.cos(ang), s = Math.sin(ang), B = cell(x, z), mirror = sx * sz < 0;
      const pt = ([a, b, d]) => [x + c * a * sx - s * d * sz, y + b * sy, z + s * a * sx + c * d * sz], nv = ([a, b, d]) => [c * a * Math.sign(sx) - s * d, b, s * a * Math.sign(sx) + c * d];
      for (const t of PARTS[kind]) { const v = mirror ? [t[0], t[2], t[1]] : [t[0], t[1], t[2]]; tri(B, v.map((q) => pt(q[0])), v[0][3] && v.map((q) => nv(q[3])), v.map((q) => [q[1], q[2]]), tint); }
    }
    const mat = MAT.roofPlant ||= new THREE.MeshStandardMaterial({ map: canvasTex(drawAtlas(mkCanvas, low, mulberry(42017))), vertexColors: true, roughness: 0.55, metalness: 0.08 });
    const meshes = []; let tris = 0;
    for (const B of cells.values()) {
      const n = B.p.length / 3, g = new THREE.BufferGeometry(), col = new Uint8Array(n * 3), nor = new Int8Array(n * 4);
      for (let i = 0; i < n; i++) { const v = Math.max(0, Math.min(255, Math.round(B.c[i] * 240))); col.fill(v, i * 3, i * 3 + 3); for (let k = 0; k < 3; k++) nor[i * 4 + k] = Math.round(B.n[i * 3 + k] * 127); }
      g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(B.p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(B.u), 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 3, true));
      g.computeBoundingSphere(); const m = new THREE.Mesh(g, mat); m.boundingSphere = g.boundingSphere; meshes.push(m); tris += n / 3;
    }
    INFO.parts = LIST.length; INFO.runs = LIST.filter((e) => e[0] === 'run').length; INFO.triangles = tris; LIST.length = 0;
    return meshes;
  }
  const INFO = { parts: 0, triangles: 0, kinds: {} };
  function sweep([, pts, w, h, bend, strip], tri) {
    // round the bends
    const path = [], div = low ? 1 : h ? 3 : 2;
    pts.forEach((b, i) => {
      const a = pts[i - 1], c = pts[i + 1]; if (!a || !c) { path.push(b); return; }
      const la = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), lc = Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]), r = Math.min(bend, la * 0.49, lc * 0.49);
      const p = b.map((v, k) => v + (a[k] - v) / la * r), q = b.map((v, k) => v + (c[k] - v) / lc * r);
      for (let k = 0; k <= div; k++) { const t = k / div, s = 1 - t; path.push(b.map((v, j) => s * s * p[j] + 2 * s * t * v + t * t * q[j])); }
    });
    const dir = path.slice(1).map((b, i) => { const a = path[i], l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l]; });
    const flat = dir.map((t) => { const l = Math.hypot(t[0], t[2]); return l > 0.2 ? [t[0] / l, t[2] / l] : null; }), near = (i) => { for (let k = 0; k < dir.length; k++) for (const j of [i - k, i + k]) if (flat[j]) return flat[j]; return [1, 0]; };
    const rings = path.map((c, i) => {
      const a = dir[Math.max(0, i - 1)], b = dir[Math.min(dir.length - 1, i)]; let t = [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; const l = Math.hypot(...t) || 1; t = t.map((v) => v / l);
      const f = near(Math.min(dir.length - 1, i)), s = [-f[1], 0, f[0]], up = [s[1] * t[2] - s[2] * t[1], s[2] * t[0] - s[0] * t[2], s[0] * t[1] - s[1] * t[0]]; // s across, up away from the roof and to the outside of a bend
      return { c, s, up };
    });
    const sides = h ? 4 : low ? 4 : 6, [v0, v1] = STRIP[strip] || STRIP.duct, cs = h ? [[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]] : Array.from({ length: sides }, (_, k) => { const a = k / sides * Math.PI * 2 + (low ? 0.785 : 0); return [Math.cos(a) * w / 2, Math.sin(a) * w / 2]; });
    const P = (r, [a, b]) => r.c.map((v, k) => v + r.s[k] * a + r.up[k] * b), N = (r, [a, b]) => r.s.map((v, k) => v * a + r.up[k] * b);
    const face = (A3, B3, C3, U, Ns, out) => { const x = (B3[1] - A3[1]) * (C3[2] - A3[2]) - (B3[2] - A3[2]) * (C3[1] - A3[1]), y = (B3[2] - A3[2]) * (C3[0] - A3[0]) - (B3[0] - A3[0]) * (C3[2] - A3[2]), z = (B3[0] - A3[0]) * (C3[1] - A3[1]) - (B3[1] - A3[1]) * (C3[0] - A3[0]); if (x * out[0] + y * out[1] + z * out[2] < 0) tri([A3, C3, B3], Ns && [Ns[0], Ns[2], Ns[1]], [U[0], U[2], U[1]]); else tri([A3, B3, C3], Ns, U); };
    let along = 0;
    for (let i = 0; i < rings.length - 1; i++) {
      const a = rings[i], b = rings[i + 1], l = Math.hypot(b.c[0] - a.c[0], b.c[1] - a.c[1], b.c[2] - a.c[2]), ua = along / 9.6, ub = (along + l) / 9.6; along += l; if (l < 1e-4) continue;
      for (let k = 0; k < sides; k++) {
        const p = cs[k], q = cs[(k + 1) % sides], mid = h ? [[0, -1], [1, 0], [0, 1], [-1, 0]][k] : [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], out = N(a, mid), a0 = P(a, p), a1 = P(a, q), b1 = P(b, q), b0 = P(b, p);
        const na = h ? null : [N(a, p), N(a, q), N(b, q), N(b, p)], va = h ? v0 : v0 + (v1 - v0) * (k % 2), vb = h ? v1 : v0 + (v1 - v0) * ((k + 1) % 2);
        face(a0, a1, b1, [[ua, va], [ua, vb], [ub, vb]], na && [na[0], na[1], na[2]], out); face(a0, b1, b0, [[ua, va], [ub, vb], [ub, va]], na && [na[0], na[2], na[3]], out);
      }
    }
    if (h && !low) for (const [r, t] of [[rings[0], dir[0].map((v) => -v)], [rings[rings.length - 1], dir[dir.length - 1]]]) { const c = cs.map((q) => P(r, q)), d = STRIP.dark, U = [[0, d[0]], [0.05, d[0]], [0.05, d[1]], [0, d[1]]]; face(c[0], c[1], c[2], [U[0], U[1], U[2]], null, t); face(c[0], c[2], c[3], [U[0], U[2], U[3]], null, t); }
  }

  return Object.assign(roofKit, {
    low, LIST, INFO, skin, bake, run, place, stairHead, SIZE,
    skinKey: skinMat,
    style(p, opt) { CHOSEN.set(p, { ...CHOSEN.get(p), ...opt }); return p; }, // choose skin, type, zones ... for the very ring a builder will roof later
    bounds: pBox,
  });
}
