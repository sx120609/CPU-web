// Details of the two new research centres and the block beside them, from the school's photographs (March 2026) and an aerial
// view (t26). app.js raises the ribbon walls of 成药性评价中心 and 临床中心; what is added here is read off the pictures by eye.
import { libPane, paleGlass } from './facades-centre.js';
import { lit } from './facades-north.js';
import { smoothLine } from './northSites.js';
import { hedge } from './square.js';

const ASPHALT = '#5a5d60';

// ---- 创新药物成药性评价中心: forecourt, entrance and louvres ----
const YARD = [[-226, -470], [-180, -470], [-181.3, -460.6], [-189.7, -435.5], [-225.6, -435.5]];
const LAWN = [[-219.5, -459], [-191, -459], [-196, -441.5], [-219.5, -441.5]], KERB = '#d6d3ca';
const LAWN_EDGE = LAWN.flatMap((c, i) => { // the outline 2.1 m further out, corners rounded
  const a = LAWN[(i + 3) % 4], b = LAWN[(i + 1) % 4], out = (p, q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return Math.atan2(-(q[0] - p[0]) / l, (q[1] - p[1]) / l); }, t0 = out(a, c); let d = out(c, b) - t0; d = ((d + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return Array.from({ length: 6 }, (_, k) => [c[0] + Math.cos(t0 + d * k / 5) * 2.1, c[1] + Math.sin(t0 + d * k / 5) * 2.1]);
});
// Read off the aerial view t24 on the outline above: a bed of dark pebbles that bends round the bust, and a flagged path.
const STREAM = smoothLine([[-208.7, -448.4], [-205.4, -450.3], [-202.3, -451.6], [-198.7, -452.6], [-196, -453.9], [-195.4, -455.5], [-197.1, -456.8], [-200.5, -457.3], [-205.2, -456.8], [-209.9, -457.2], [-212.8, -457], [-214.5, -456]], 1.4);
const FLAGS = smoothLine([[-192.8, -459.4], [-194.2, -455.3], [-196.4, -452], [-198.9, -449], [-199.6, -446.6], [-201.6, -444.8], [-205, -444.4], [-209.7, -445.4], [-213.5, -446.4]], 1.6), BUST = [-209.3, -453.2];
// planted strips along the wings, with a short flagged path to the doors at the front of each
const STRIPS = [[[-225.9, -462], [-221.2, -462], [-221.2, -437], [-225.9, -437]], [[-181.6, -459.6], [-186.6, -459.6], [-193.4, -437], [-189.4, -437]]], PATHS = [[[-222.9, -462], [-222.9, -454.6], [-226, -454.6]], [[-185.2, -459.8], [-187.4, -452], [-184, -451]]];
export const researchGround = [
  { p: YARD, fill: ASPHALT, hard: true },
  { at: 'top', draw(g, P) { for (const p of STRIPS) P.fillPoly(g, p, '#5f7540'); g.lineJoin = 'round'; for (const w of PATHS) { P.traceLine(g, w); g.lineWidth = 1.3; g.strokeStyle = '#bdbbb3'; g.stroke(); } } },
  { draw(g, P) {
    g.beginPath(); P.tracePoly(g, LAWN); g.closePath(); g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = KERB; g.stroke(); g.lineWidth = 4.2; g.strokeStyle = '#847b4e'; g.stroke(); g.fillStyle = '#847b4e'; g.fill();
    g.lineCap = 'round'; P.traceLine(g, FLAGS); g.lineWidth = 2.3; g.strokeStyle = '#8f938e'; g.stroke();
    P.traceLine(g, STREAM); g.lineWidth = 2.6; g.strokeStyle = '#6b5f45'; g.stroke(); P.traceLine(g, STREAM); g.lineWidth = 1.7; g.strokeStyle = '#3b4045'; g.stroke();
  } },
];
function buildCourt(K) {
  const rnd = K.mulberry(8803), stone = (x, z, r, h, key) => { // a lump with a few flat faces
    const g = new K.THREE.IcosahedronGeometry(1, K.low ? 0 : 1), p = g.attributes.position, seed = rnd() * 9; for (let i = 0; i < p.count; i++) { const [a, b, c] = [p.getX(i), p.getY(i), p.getZ(i)], k = 0.86 + 0.2 * Math.sin(a * 3.1 + seed) * Math.cos(c * 2.7 + b * 2 + seed); p.setXYZ(i, a * k * r, b * k * h * 0.8, c * k * r * 0.8); }
    g.computeVertexNormals(); g.rotateY(seed); g.translate(x, h * 0.3, z); K.addGeo(key, g); g.dispose(); if (r > 0.5) K.recWall(x - r * 0.6, z, x + r * 0.6, z, 0, h);
  };
  const cum = K.cumLen(STREAM), L = cum.at(-1), bed = K.mat('research:pebble', '#40464b', { roughness: 0.9 }), side = [-1, 1].map((s) => STREAM.map((_, i) => { const q = K.sampleAt(STREAM, cum, cum[i]), w = s * (0.72 + 0.22 * Math.sin(i * 1.7 + s)); return [q.x - q.dz * w, q.z + q.dx * w]; }));
  for (let i = 0; i < STREAM.length - 1; i++) K.buf(bed).quadO(...[side[0][i], side[0][i + 1], side[1][i + 1], side[1][i]].map(([x, z]) => [x, 0.02, z, 0, 0]), 0, 1, 0);
  if (!K.low) for (let k = 0; k < 90; k++) { const q = K.sampleAt(STREAM, cum, rnd() * L), o = (rnd() - 0.5) * 1.3, r = 0.07 + rnd() * 0.1, g = new K.THREE.OctahedronGeometry(r, 0); g.scale(1.3, 0.6, 1).rotateY(rnd() * 6).translate(q.x - q.dz * o, 0.08, q.z + q.dx * o); K.addGeo(rnd() < 0.5 ? bed : K.mat('research:pebble2', '#6a7076', { roughness: 0.9 }), g); g.dispose(); }
  const rock = lit(K, K.mat('research:rock', '#b5a591', { roughness: 0.95 })), grey = lit(K, K.mat('research:rockGrey', '#8d8a84', { roughness: 0.95 }));
  for (let d = 0.5; d < L; d += K.low ? 4 : 1.7) { const q = K.sampleAt(STREAM, cum, d), s = rnd() < 0.5 ? -1 : 1, o = 1.05 + rnd() * 0.8; stone(q.x - q.dz * o * s, q.z + q.dx * o * s, 0.3 + rnd() * 0.45, 0.25 + rnd() * 0.5, rnd() < 0.3 ? grey : rock); }
  // bust on a black plinth, facing the street
  const [x, z] = BUST, S = 'dark'; K.addBox('stoneWarm', x, 0, z, 2.2, 1.8, 0.14, 0, 'stoneWarm'); K.addBox('dark', x, 0.14, z, 1.15, 0.8, 1.6, 0, 'dark'); K.addBox('dark', x, 0.14, z, 1.35, 1, 0.16, 0, 'dark');
  K.addCyl(S, x, 1.74, z, 0.36, 0.34, 10, 0.3); K.addCyl(S, x, 2.08, z, 0.3, 0.1, 10, 0.12); K.addCyl(S, x, 2.16, z, 0.1, 0.12, 8); K.addCyl(S, x, 2.26, z, 0.13, 0.14, 10, 0.17); K.addCyl(S, x, 2.4, z, 0.17, 0.14, 10, 0.08);
  const red = K.mat('planterRed', '#c0432a', { roughness: 0.75 }); K.addCyl(red, x, 2.12, z, 0.2, 0.09, 10, 0.17); K.addBox(red, x + 0.1, 1.7, z - 0.33, 0.13, 0.05, 0.45, 0);
  K.addParapet('stoneWarm', LAWN_EDGE, 0, 0.12, 0.2);
  // clipped hedges at the foot of both wings
  for (const w of [[[-225.1, -459], [-225.1, -439]], [[-182.6, -458.6], [-188.9, -440]]]) K.addRibbon(hedge(K, 'green'), w, 0.8, 0, 0.55);
  // entrance in the back wall: doors behind a flat canopy
  const wall = -434.75, cx = -207.5; K.addBox('white', cx, 3.75, wall - 1.9, 17, 3.8, 0.55, 0, 'white'); K.addCap('white', K.rectPoly(cx, wall - 1.9, 17, 3.8, 0), 3.75, true);
  K.addBox(libPane(K), cx, 0.12, wall - 0.06, 14, 0.14, 3.6, 0); for (let u = -7; u <= 7; u += 1.4) K.addBox('dark', cx + u, 0.12, wall - 0.16, 0.08, 0.08, 3.6, 0); K.addPrism('stoneWarm', K.rectPoly(cx, wall - 2, 16, 3.6, 0), 0, 0.14, 'stoneWarm');
  // grey louvres in the blank top band over the entrance
  const y0 = 22.3; K.addBox('dark', cx, y0, wall - 0.03, 30, 0.1, 2, 0); for (let k = 0; k < (K.low ? 4 : 10); k++) K.addBox('trim:grey', cx, y0 + 2 * k / (K.low ? 4 : 10), wall - 0.12, 30, 0.12, K.low ? 0.24 : 0.1, 0, 'trim:grey');
}

// ---- 临床药学研究中心: the glass end of the west wing, its canopy, stacks and penthouse ----
function buildClinical(K, b) {
  const WHITE = lit(K, K.mat('research:white', '#f1f1ee', { roughness: 0.6 }));
  // outline of the south end of the west wing, walked from its west side round to the east one, `d` metres outside
  const W = [-377.8, -361.2], E = [-355.6, -356.6], up = [-374.6, -374.6], back = [-351.4, -361.6], line = [];
  const curve = (a, c, e, r) => { const n = K.low ? 4 : 8, l = Math.hypot(a[0] - c[0], a[1] - c[1]), m = Math.hypot(e[0] - c[0], e[1] - c[1]), p = [c[0] + (a[0] - c[0]) / l * r, c[1] + (a[1] - c[1]) / l * r], q = [c[0] + (e[0] - c[0]) / m * r, c[1] + (e[1] - c[1]) / m * r]; for (let i = 0; i <= n; i++) { const t = i / n, s = 1 - t; line.push([s * s * p[0] + 2 * s * t * c[0] + t * t * q[0], s * s * p[1] + 2 * s * t * c[1] + t * t * q[1]]); } };
  line.push([up[0] - 0.35, up[1]]); curve(up, W, E, 2.6); curve(W, E, back, 2.2); line.push([back[0], back[1] + 0.2]);
  const mid = [-364, -368], out = (d) => { const p = K.offsetLine(line, d), q = K.offsetLine(line, -d), far = (r) => r.reduce((s, v) => s + Math.hypot(v[0] - mid[0], v[1] - mid[1]), 0); return far(p) > far(q) ? p : q; };
  const fh = 4.31, roof = fh * 6, skin = out(0.35), ribbon = (d, y0, y1, key = WHITE) => { const a = out(d), r = skin.concat(a.slice().reverse()); K.addPrism(key, r, y0, y1, key); K.addCap(key, r, y0, true); };
  K.facadeLine(paleGlass(K), skin, fh, roof - 0.35, { back: true, hit: false }); ribbon(0.55, roof - 0.35, roof + 4, WHITE);
  for (let f = 2; f < 6; f++) ribbon(1.05, f * fh - 0.1, f * fh + 0.05);
  // short blades between the floors, staggered
  const dx = E[0] - W[0], dz = E[1] - W[1], l = Math.hypot(dx, dz), ang = Math.atan2(dz, dx), on = (u, v) => [W[0] + dx / l * u - dz / l * v, W[1] + dz / l * u + dx / l * v];
  for (let f = 1; f < 6; f++) for (const [u, h, w] of [[f % 2 ? 7 : 9.5, 1.5, 5], [f % 2 ? 9 : 7.5, 2.5, 4.4]]) { const [x, z] = on(u, 1); K.addBox(WHITE, x, f * fh + h, z, w, 0.9, 0.1, ang, WHITE); K.addCap(WHITE, K.rectPoly(x, z, w, 0.9, ang), f * fh + h, true); }
  // entrance: rounded canopy on a round pier, doors and three curved steps
  ribbon(3.4, 4.1, 4.95); { const [x, z] = on(1.4, 0.4); K.addCyl(WHITE, x, 0, z, 2, 4.1, K.low ? 12 : 24); const [x2, z2] = on(12.5, 0.9); K.addBox(WHITE, x2, 0, z2, 1.2, 1.8, 4.1, ang); }
  { const [x, z] = on(7.6, 0.45); K.addBox(libPane(K), x, 0.45, z, 8.4, 0.2, 3.6, ang); for (let u = 3.4; u <= 11.9; u += 1.4) { const [a, c] = on(u, 0.6); K.addBox('dark', a, 0.45, c, 0.1, 0.1, 3.6, ang); } }
  for (let k = 0; k < 3; k++) { const p = [], r = 6.2 - k * 0.45, n = K.low ? 8 : 16, o = on(7.6, 0.2); for (let i = 0; i <= n; i++) { const t = Math.PI * i / n; p.push([o[0] + Math.cos(t) * r * dx / l - Math.sin(t) * r * 0.62 * dz / l, o[1] + Math.cos(t) * r * dz / l + Math.sin(t) * r * 0.62 * dx / l]); } K.addPrism('stoneWarm', p, k * 0.15, (k + 1) * 0.15, 'stoneWarm'); K.walk(p, (k + 1) * 0.15); }
  // roof: penthouse at the east end, a row of steel stacks along the north edge
  K.addBox(WHITE, -305, roof, -381, 9, 8, 7, 0, 'roof:light'); for (let k = 0; k < 8; k++) { const x = -366 + k * 7.2; K.addCyl('trim:grey', x, roof, -385, 0.42, 6.2, K.low ? 7 : 12); K.addCyl('trim:grey', x, roof + 6.4, -385, 0.62, 0.35, K.low ? 7 : 12); }
  b.h = Math.max(b.h, roof + 7);
}

// ---- 科研楼 B (t26): long floors of glass, grey and white bands between three solid towers ----
export function raiseBlockB(K, b) {
  const x0 = -271, x1 = -190.4, z0 = -386.5, z1 = -366.4, fh = 4, H = 24, p = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  const w = K.ribbonWall(p, 0, 6, { closed: true, fh, sill: 1.2, head: 1.05, band: 1.2, ground: 'glass', panel: '#e9ebea', bw: 1.35, blank: 6, blankColor: '#8f9599', glass: ['#2f3d45', '#6e848d'], fin: 0.35, finDrop: 0.55, lip: 0.2, lit: 0.34, roofY: H });
  K.addCap(K.roofKit.skinKey('roof:slab'), w.line, H); K.roofKit(w.line, H, { type: 'research', skin: 'roof:slab' });
  for (let f = 0; f < 6; f++) if (f) for (const [z, s] of [[z1, 1], [z0, -1]]) K.addBox('trim:grey', (x0 + x1) / 2, f * fh + 0.35, z + s * 0.03, x1 - x0 - 16, 0.08, 0.5, 0);
  const tower = (a, c, d, e, h) => { const r = [[a, d], [c, d], [c, e], [a, e]]; K.addWalls('white', r, 0, h); K.addCap('roof:light', r, h - 0.6); K.addWalls('white', K.insetPoly(r, 0.35), h - 0.6, h, undefined, true); K.addCap('white', r, h, false, [K.insetPoly(r, 0.35)]); };
  tower(x0 - 0.6, x0 + 9.4, z0 - 0.6, z0 + 8.4, H + 3.8); tower(x0 - 0.6, x0 + 9.4, z1 - 7.6, z1 + 1.4, H + 3.8); tower(x1 - 11, x1 + 0.6, z1 - 7.6, z1 + 1.4, H + 3.8);
  for (const u of [2.6, 6.2]) K.addBox(libPane(K), x0 + u, 0.8, z1 + 1.42, 1.5, 0.08, H + 1.6, 0); // two full-height slots
  { const n = K.low ? 8 : 16, arc = Array.from({ length: n + 1 }, (_, i) => { const t = Math.PI * (0.5 + i / n); return [x0 - 1 + Math.cos(t) * 7, -370 + Math.sin(t) * 7]; }); K.addPrism('concrete', arc, 0.02, 0.06, 'dark'); K.addRibbon('white', arc, 0.3, 0, 1.1); for (let i = 0; i < n; i++) K.recWall(...arc[i], ...arc[i + 1], 0, 1.1); } // ramp down to the basement
  b.h = H + 3.8;
}

// The cladding is close to white in every photograph, also in the shade: it takes the sky light of a facade.
export const finishResearch = (K, b) => { for (const k of ['rw:panel#f6f6f3', 'rw:ground#f6f6f3']) if (K.MAT[k]) lit(K, k); (b.extra.researchId === 'clinical' ? buildClinical : buildCourt)(K, b); }; // called at the end of buildResearchCenter()

// ---- roofs of 安评中心 and 库房 (t26) ----
export function buildLabRoofs(K) {
  const H = 16, silver = 'trim:grey', blue = 'roof:metalBlue', duct = (pts, w) => { for (let i = 0; i < pts.length - 1; i++) { const [a, b] = [pts[i], pts[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]); K.addBox(silver, (a[0] + b[0]) / 2, H + 0.35, (a[1] + b[1]) / 2, L + w, w, 0.7, Math.atan2(b[1] - a[1], b[0] - a[0]), silver); } };
  // six filter boxes along the north edge; each duct runs south, east and back north to the head box
  [[-234.5, 1.1], [-231.8, 1.1], [-229.3, 1], [-225, 3.4], [-220.6, 2], [-217, 1.9]].forEach(([x, w], k) => {
    K.addBox(silver, x, H + 0.1, -338, w, 2.6, 1.5, 0, silver); K.addBox(blue, x, H + 1.6, -338, w - 0.15, 2.4, 0.12, 0, blue); const z = -327.4 - k * 1.55, e = -207.8 - k * 1.25; duct([[x, -336.6], [x, z], [e, z], [e, -340]], k === 3 ? 1.1 : 0.75);
  });
  K.addBox('dark', -211, H + 0.1, -340.6, 9, 1.8, 1.2, 0, 'dark');
  // 库房: a glazed barrel vault along the yard side and a planted roof beside it
  const h = 8, x0 = -297.5, x1 = -288.5, z0 = -463.5, z1 = -425.5, n = K.low ? 6 : 10, arc = (i) => { const t = Math.PI * i / n; return [(x0 + x1) / 2 - Math.cos(t) * (x1 - x0) / 2, h + 0.1 + Math.sin(t) * 3.4]; }, B = K.buf('glassClear');
  for (let i = 0; i < n; i++) { const [a, ya] = arc(i), [b, yb] = arc(i + 1), l = Math.hypot(b - a, yb - ya); B.quadO([a, ya, z0, 0, 0], [a, ya, z1, 1, 0], [b, yb, z1, 1, 1], [b, yb, z0, 0, 1], -(yb - ya) / l, (b - a) / l, 0); if (!(i % 2)) K.addBeam('metal', [a, ya, z0], [a, ya, z1], 0.08); }
  for (let z = z0; z <= z1 + 0.1; z += K.low ? 9.5 : 3.8) for (let i = 0; i < n; i++) { const [a, ya] = arc(i), [b, yb] = arc(i + 1); K.addBeam('metal', [a, ya, z], [b, yb, z], 0.11); }
  const bed = [[-286.5, -461], [-271.5, -461], [-271.5, -436], [-286.5, -436]]; K.addPrism('concrete', bed, h, h + 0.35, 'garden'); for (let k = 0; k < 5; k++) for (const x of [-284.6, -273.4]) K.addBox('white', x, h + 0.35, -458 + k * 4.6, 0.8, 0.8, 0.8, 0, 'white');
  K.addCap('concrete', [[-286.5, -435], [-271.5, -435], [-271.5, -426], [-286.5, -426]], h + 0.1);
}
