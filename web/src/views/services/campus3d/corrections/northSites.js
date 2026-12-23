// The band between 药苑路 and 玉树路: phase-five building site, north gate, north-west corner with its garden building.
// Ground plan from the 2026-12 satellite tiles; every height is an estimate.
import * as THREE from 'three';
import { hutFacade, poured, pouredDark, pouredWhite, rebar } from './facades-north.js';

export const smoothLine = (pts, step = 3) => { const c = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal'); return c.getSpacedPoints(Math.max(2, Math.ceil(c.getLength() / step))).map((p) => [p.x, p.z]); };

const HOARDING = [[-17, -897], [148.5, -884], [155, -871], [151, -840], [146, -806], [142.5, -774], [68, -781], [50, -772], [50, -740], [-16, -741], [-16, -795], [-22, -820]];
const DECK = [[-14, -871], [60, -874], [150, -869], [146, -819], [60, -821], [-14, -829]], DARK_SLAB = [[90, -866], [128, -863], [122, -819], [88, -821]];
const WHITE_SLAB = [[128, -863], [147, -862], [144, -818], [122, -819]], LIGHT_SLAB = [[10, -845], [88, -848], [88, -822], [10, -828]], HEAP = [[18, -852], [30, -868], [48, -874], [88, -870], [84, -856], [62, -851], [45, -840], [14, -840]];
const SITE_CARS = [[-14, -809], [40, -806], [39, -788], [-15, -793]];
const RED_HUTS = [[[-15, -790], [45.5, -785.5], [44, -776.5], [-15, -779]], [[49, -784], [68, -783], [67, -774.5], [49, -774.5]], [[-14, -776], [12, -774], [12, -767], [-14, -769]], [[19, -774], [36, -772], [36, -765], [18, -767]], [[-15, -764], [11, -762], [11, -754], [-16, -757]], [[16, -761], [43, -759], [42, -751], [16, -754]]];
const PALE_HUTS = [[[-15, -751], [10, -750], [9, -743], [-15, -745]], [[15, -749], [42, -747], [42, -742], [15, -744]]];
const SITE_ROAD_N = [[-21.5, -932], [-21.5, -900], [-25, -870], [-26.5, -845], [-26, -820], [-23.8, -809]], SITE_ROAD_S = [[-23.8, -809], [-20.5, -800], [-19, -783], [-20, -760], [-22, -737]];

const GATE_ROAD = [[170, -918], [168, -884], [166, -862], [164, -850], [158.8, -800], [153.5, -765], [149, -740], [147, -718], [145.5, -699]];
const GATE_FORE = [[149.5, -906], [157, -906], [158, -920], [183, -918.5], [182, -905], [196.5, -902.5], [194, -884], [149, -886]], FLARE = [[128, -704], [139, -712], [141.5, -718], [153, -718], [156, -709], [165, -698], [163, -692], [137, -700]];
const CANOPY = [[148.5, -884.5], [194, -881], [193, -876.5], [148.5, -880]];
const VERGE = [[-250, -941], [330, -896]], DITCH = [[-192.5, -921], [-188, -927.5], [-147, -925], [-128, -922], [-95, -919.5], [-51, -916.5], [-35, -914], [-35, -911], [-55, -911.5], [-100, -913], [-128, -912.5], [-163, -910], [-180, -912], [-191, -915]];

const NW_ROAD = [[-210, -946], [-215, -930], [-221, -918], [-236, -900], [-250, -888], [-255, -880], [-262, -850], [-269, -830], [-277, -800], [-284, -770], [-287, -745], [-288.5, -725], [-288, -711]];
const BLUE_HUTS = [[[-246, -882], [-236, -880], [-245, -857], [-253, -858]], [[-253, -857], [-246, -855], [-253, -837], [-259, -838]], [[-259, -836], [-253, -835], [-261, -811], [-267, -812]], [[-267, -810], [-261, -809], [-267, -782], [-275, -782]],
  [[-227, -859], [-221, -857], [-226, -838], [-235, -840]], [[-234, -836], [-228, -834], [-239, -811], [-246, -814]], [[-246, -811], [-240, -809], [-248, -790], [-256, -791]]];
const YARD = [[-275, -725], [-268, -724], [-247, -740], [-233, -733], [-222, -726], [-188, -722], [-188, -702], [-222, -703], [-265, -706]], PAVERS = [[-149, -732], [-120, -742], [-100, -746], [-93, -737], [-99, -727], [-98, -707], [-149, -703]];
const rect = (x0, x1, z0, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const HALL = rect(-113, -85, -814, -784), HALL_COURT = rect(-103, -90, -798, -790), HALL_BAR = rect(-113, -84, -784, -781), PORCH = rect(-101, -97, -781, -777), HALL_WING = [[-82, -821], [-72.5, -821], [-75, -771], [-82, -771], [-84, -785]];
export const HOARDING_RING = HOARDING;

export function siteData(T) {
  T.path(43, null); T.path(44, null);
  // the loop through the north wood breaks at the site road and at the blue huts
  const loop = T.D.pa.find((q) => q.ix === 38).p;
  T.path(38, { p: loop.slice(0, 16) }); T.addPath({ t: 'path', p: loop.slice(23, 38).concat([[-27, -866]]) }); T.addPath({ t: 'path', p: [[-21, -757], [-28, -748.5]] });
  T.path(40, { p: [[-98.5, -777], [-98.5, -750], [-95, -743], [-90, -738]], w: 4, col: '#cfcbc0' });
  T.addRoad({ p: SITE_ROAD_N, w: 8, col: '#cfcfc8', plain: 1 }); T.addRoad({ p: SITE_ROAD_S, w: 5, col: '#cfcfc8', plain: 1 }); T.addLanduse({ k: 'parking', p: SITE_CARS });
  T.road(62, { p: GATE_ROAD, w: 10.5 });
  const south = GATE_ROAD.slice(1, -1); for (const s of [-1, 1]) T.addPath({ p: T.offsetLine(south, s * 9), w: 2.5, noFoot: 1 });
  T.addWater({ n: '', o: [DITCH], lotus: false });
  T.addRoad({ p: NW_ROAD, w: 7, col: '#d6d6cf', plain: 1 });
}
export const siteGround = [
  { p: HOARDING, fill: '#c4c1b7', hard: true, feet: true, edges: [DECK, DARK_SLAB, WHITE_SLAB, LIGHT_SLAB], solids: [SITE_CARS, ...RED_HUTS, ...PALE_HUTS, rect(9, 17, -861, -853)] }, { draw(g, P) {                       // mud carried round by the lorries
    g.save(); P.fillPoly(g, HOARDING, '#c4c1b7'); g.clip(); g.lineCap = g.lineJoin = 'round';
    for (const [w, a] of [[13, 0.16], [7, 0.2], [2.4, 0.22]]) { P.traceLine(g, [[-20, -812], [44, -812], [90, -811], [147, -808]]); g.lineWidth = w; g.strokeStyle = `rgba(126,110,86,${a})`; g.stroke(); P.traceLine(g, [[46, -812], [47, -790], [47, -742]]); g.lineWidth = w * 0.7; g.stroke(); P.traceLine(g, [[-19, -880], [40, -882], [150, -876], [149, -812]]); g.lineWidth = w * 0.8; g.stroke(); }
    for (let i = 0; i < 46; i++) { const x = -14 + (i * 61.8) % 160, z = -890 + (i * 37.3) % 108, r = 3 + (i * 7) % 8; g.fillStyle = i % 3 ? 'rgba(120,104,82,.13)' : 'rgba(235,233,226,.25)'; g.beginPath(); g.ellipse(x, z, r * 1.7, r, i, 0, 7); g.fill(); }
    g.restore();
  } },
  { at: 'road', p: GATE_FORE, fill: '#54575a', hard: true, edge: ['#b8b5ad', 0.7] }, { at: 'road', p: FLARE, fill: '#54575a', hard: true },
  { at: 'road', line: [[158.6, -911.5], [181.8, -910]], w: 3.2, fill: '#c9c7c1', hard: true },
  { p: YARD, fill: '#d6d6cd', tex: 'pave', hard: true, edge: ['#b9b7ae', 0.5] }, { p: PAVERS, fill: '#bdbab1', tex: 'pave', hard: true, edge: ['#d8d5cc', 0.5] },
  { p: rect(-120, -70, -826, -768), fill: '#8fa860', tex: 'grass' }, { p: HALL_COURT, fill: '#6f9350', hard: true },
];
export const siteClear = [HOARDING, GATE_FORE, FLARE, YARD, PAVERS, rect(-120, -68, -826, -768), rect(145, 200, -912, -870), ...BLUE_HUTS, [[-285, -782], [-240, -890], [-215, -862], [-236, -800], [-256, -782]], [[140, -880], [186, -880], [164, -700], [128, -700]], [[-262, -945], [330, -900], [330, -892], [150, -906], [-250, -935]]];

// Noise for bare earth, shared with the garden's soil patches.
export function soilMat(K) {
  const c = K.mkCanvas(256, 256), g = c.getContext('2d'), rn = K.rnd('soil'); g.fillStyle = '#b3ada2'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) { const v = 120 + rn() * 120 | 0, s = 1 + rn() * 5; g.fillStyle = `rgba(${v},${v - 8},${v - 18},.35)`; g.fillRect(rn() * 256, rn() * 256, s, s); }
  return K.mat('soil', '#a39584', { map: K.canvasTex(c), roughness: 1 });
}
function mesh(K, key, tris) {
  const p = [], u = []; for (const v of tris.flat()) { p.push(...v); u.push(v[0], v[2]); }
  const g = new K.THREE.BufferGeometry(); g.setAttribute('position', new K.THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new K.THREE.Float32BufferAttribute(u, 2)); K.addGeo(key, g);
}
const up = (a, b, c) => ((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) >= 0 ? [a, b, c] : [a, c, b]);
// Prefabricated hut: panel walls with windows under a low gable whose ridge follows the longer side.
function hut(K, ring, roof, h = 3.1, rise = 1.3) {
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), q = d(ring[0], ring[1]) >= d(ring[1], ring[2]) ? ring : [...ring.slice(1), ring[0]];
  K.addWalls(hutFacade(K), ring, 0, h);
  const e = K.insetPoly(q, -0.45), m = (a, b, y) => [(a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2], v = (p, y) => [p[0], y, p[1]], y0 = h - 0.12, y1 = h + rise;
  const [a, b, c, f] = e.map((p) => v(p, y0)), r0 = m(e[0], e[3], y1), r1 = m(e[1], e[2], y1);
  mesh(K, roof, [up(a, b, r1), up(a, r1, r0), up(f, c, r1), up(f, r1, r0)]);
  const w = q.map((p) => v(p, h)), t0 = m(q[0], q[3], y1 - 0.08), t1 = m(q[1], q[2], y1 - 0.08); mesh(K, 'trim:white', [[w[0], w[3], t0], [w[0], t0, w[3]], [w[1], w[2], t1], [w[1], t1, w[2]]]);
}
// Rounded spoil heap on a 2 m grid.
function heap(K, ring, top, key) {
  const bb = K.pBox(ring), s = K.low ? 3.5 : 2, dist = (x, z) => { let m = 1e9; for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); m = Math.min(m, Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz)); } return m; };
  const f = (x, z) => (K.pip(x, z, ring) ? 0.2 + K.smooth(0, 9, dist(x, z)) * top * (0.72 + 0.28 * Math.sin(x * 0.31 + z * 0.17) * Math.cos(z * 0.37 - x * 0.09)) : -0.25), tris = [];
  for (let x = bb[0] - s; x < bb[2] + s; x += s) for (let z = bb[1] - s; z < bb[3] + s; z += s) {
    const q = [[x, z], [x + s, z], [x + s, z + s], [x, z + s]].map(([u, w]) => [u, f(u, w), w]); if (q.every((p) => p[1] < 0)) continue;
    tris.push(up(q[0], q[1], q[2]), up(q[0], q[2], q[3]));
  }
  mesh(K, key, tris);
}
export function crane(K, x, z, H, jib, ang) {
  const Y = K.mat('craneYellow', '#d8a11e', { roughness: 0.55, metalness: 0.25 }), c = Math.cos(ang), s = Math.sin(ang), at = (u, v, y) => [x + u * c - v * s, y, z + u * s + v * c], r = 0.8;
  K.addPrism('concrete', K.rectPoly(x, z, 5.5, 5.5, ang), 0, 1);
  const C = [[-r, -r], [r, -r], [r, r], [-r, r]]; for (const [u, v] of C) K.addBeam(Y, at(u, v, 1), at(u, v, H), 0.2);
  const bay = K.low ? 6 : 3; for (let y = 1, i = 0; y + bay <= H; y += bay, i++) for (let k = 0; k < 4; k++) { const a = C[k], b = C[(k + 1) % 4], f = (i + k) % 2; K.addBeam(Y, at(...(f ? a : b), y), at(...(f ? b : a), y + bay), 0.09); if (!K.low) K.addBeam(Y, at(...a, y + bay), at(...b, y + bay), 0.09); }
  K.addBox(Y, x, H, z, 2.4, 2.4, 0.9, ang); K.addBox('white', ...at(1.6, 1.9, 0).filter((_, i) => i !== 1).flatMap((v, i) => (i ? [v] : [v, H - 1.6])), 1.8, 1.4, 2.1, ang);
  const top = at(0, 0, H + 7.5); for (const [u, v] of C) K.addBeam(Y, at(u, v, H + 0.9), top, 0.16);
  const y = H + 0.9, arm = (L, d) => {                                                // triangular jib, apex up
    for (const v of [-0.6, 0.6]) K.addBeam(Y, at(0, v, y), at(L, v, y), 0.14); K.addBeam(Y, at(0, 0, y + 1.1), at(L, 0, y + 1.1), 0.14);
    const n = Math.ceil(Math.abs(L) / (K.low ? 4 : 2)); for (let i = 0; i < n; i++) { const a = L * i / n, b = L * (i + 1) / n; for (const v of [-0.6, 0.6]) { K.addBeam(Y, at(a, v, y), at((a + b) / 2, 0, y + 1.1), 0.07); K.addBeam(Y, at((a + b) / 2, 0, y + 1.1), at(b, v, y), 0.07); } if (!K.low) K.addBeam(Y, at(a, -0.6, y), at(b, 0.6, y), 0.07); }
    K.addBeam('dark', top, at(L * d, 0, y + 1.1), 0.07);
  };
  arm(jib, 0.72); arm(-jib * 0.28, 0.95); K.addBox('concrete', ...((p) => [p[0], y - 2.2, p[2]])(at(-jib * 0.26, 0, 0)), 2.6, 1.3, 2.6, ang);
  const h = at(jib * 0.6, 0, 0); K.addBox('metal', h[0], y - 0.5, h[2], 1.6, 1.2, 0.4, ang); K.addBeam('dark', [h[0], y - 0.5, h[2]], [h[0], y - 13, h[2]], 0.05); K.addBox(Y, h[0], y - 14, h[2], 0.5, 0.3, 1, ang);
}
function phaseFive(K) {
  K.mat('craneYellow', '#d8a11e', { roughness: 0.55, metalness: 0.25 });
  const rn = K.rnd('site');
  for (let i = 0; i < HOARDING.length; i++) {
    const a = HOARDING[i], b = HOARDING[(i + 1) % HOARDING.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), t = Math.atan2(b[1] - a[1], b[0] - a[0]);
    K.addBox('siteFence', (a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2, l, 0.14, 2.5, t);
    K.addBox('concrete', (a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2, l, 0.34, 0.3, t);
    for (let d = 0; d < l; d += K.low ? 9 : 4.5) K.addBox('metal', a[0] + (b[0] - a[0]) * d / l, 0, a[1] + (b[1] - a[1]) * d / l, 0.14, 0.24, 2.62, t);
  }
  K.addPrism(poured(K), DECK, 0, 0.18); K.addPrism(pouredDark(K), DARK_SLAB, 0, 0.45); K.addPrism(pouredWhite(K), WHITE_SLAB, 0, 0.6); K.addPrism(poured(K), LIGHT_SLAB, 0, 0.3);
  // the southern third of the pale slab waits for its next pour under a mat of bars; the lane past the slabs has a guard rail
  const mat = [[123, -834], [145.2, -833], [144, -818.6], [122.6, -819.6]]; K.addCap(rebar(K), mat, 0.68);
  const RAIL = [[-9, -818.4], [58, -816.4], [144, -814.6]]; for (let i = 0; i < 2; i++) { const a = RAIL[i], b = RAIL[i + 1], n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / (K.low ? 8 : 4)); K.recWall(...a, ...b, 0, 1); for (const y of [0.55, 1]) K.addBeam('craneYellow', [a[0], y, a[1]], [b[0], y, b[1]], 0.07); for (let k = 0; k <= n; k++) { const x = K.lerp(a[0], b[0], k / n), z = K.lerp(a[1], b[1], k / n); K.addBeam('craneYellow', [x, 0, z], [x, 1, z], 0.07); } }
  // one starter bar: two faces are enough at 3 cm
  const bar = (x, y, z, h) => { const B = K.buf('dark'), w = 0.02; for (const s of [-1, 1]) { B.quadO([x - w, y, z, 0, 0], [x + w, y, z, 0.1, 0], [x + w, y + h, z, 0.1, 1], [x - w, y + h, z, 0, 1], 0, 0, s); B.quadO([x, y, z - w, 0, 0], [x, y, z + w, 0.1, 0], [x, y + h, z + w, 0.1, 1], [x, y + h, z - w, 0, 1], s, 0, 0); } };
  const stubs = (ring, y, d, skip) => { const bb = K.pBox(ring), inn = K.insetPoly(ring, 1.6); for (let x = bb[0] + 2.5; x < bb[2]; x += d) for (let z = bb[1] + 2.5; z < bb[3]; z += d) { if (!K.pip(x, z, inn) || skip && K.pip(x, z, skip)) continue; K.addBox('concrete', x, y, z, 0.6, 0.6, 1.2, -0.02); if (!K.low) for (const [u, v] of [[-1, -1], [1, 1], [-1, 1], [1, -1], [0, 1], [0, -1], [1, 0], [-1, 0]]) bar(x + u * 0.22, y + 1.2, z + v * 0.22, 0.8); } };
  stubs(WHITE_SLAB, 0.6, 7); stubs(LIGHT_SLAB, 0.3, 7.5, K.insetPoly(HEAP, -1.5));
  // formwork on the dark slab
  for (let i = 0; i < 16; i++) { const x = 93 + rn() * 30, z = -858 + rn() * 34; if (K.pip(x, z, K.insetPoly(DARK_SLAB, 2.5))) K.addBox(rn() < 0.6 ? 'plywood' : 'metal', x, 0.45, z, 2.4 + rn() * 1.6, 1.3, 0.3 + rn() * 0.8, rn() < 0.5 ? 0 : Math.PI / 2); }
  heap(K, HEAP, 2.8, soilMat(K));
  crane(K, 13, -857, 33, 40, Math.PI / 2 + 0.06); crane(K, 104, -829, 37, 46, -2.75);
  for (const p of RED_HUTS) hut(K, p, 'roof:hutRed'); for (const p of PALE_HUTS) hut(K, p, 'roof:light', 2.9, 1);
  // material yard: timber, bricks, rebar bundles, mesh stacks
  for (let r = 0; r < 4; r++) for (let x = 53; x < 138; x += 5.4) {
    const z = -801.5 + r * 5, k = rn(); if (k < 0.24 || !K.pip(x, z, [[51, -805], [143, -802], [140, -785], [71, -785], [51, -787]])) continue;
    if (k < 0.45) for (let i = 0; i < 5; i++) K.addBeam('metal', [x - 2, 0.25 + (i % 2) * 0.18, z - 0.7 + i * 0.34], [x + 2.2, 0.25 + (i % 2) * 0.18, z - 0.7 + i * 0.34], 0.16);
    else K.addBox(['plywood', 'stoneWarm', 'concrete'][Math.floor(rn() * 3)], x, 0, z, 3 + rn(), 1.5 + rn() * 0.8, 0.5 + rn() * 0.9, (rn() - 0.5) * 0.2);
  }
  const g = [-21.35, -816.4]; K.addSign('施工区域', g[0] - 0.4, 1.45, g[1], -0.96, 0.29, 0.6, { color: '#ffffff', metal: 0 });
}
function northGate(K) {
  const y0 = 6.1, y1 = 7;
  K.addWalls('trim:grey', CANOPY, y0, y1); K.addCap('roof:light', CANOPY, y1); K.addCap('trim:white', CANOPY, y0, true); K.addParapet('trim:white', K.insetPoly(CANOPY, -0.12), y1 - 0.15, 0.3, 0.3);
  const t = Math.atan2(3.5, 45.5), mid = (x) => -882.3 + (x - 148.5) * 3.5 / 45.5;
  for (const x of [150, 157, 179.5, 186.5, 192]) K.addBox('granite', x, 0, mid(x), 0.9, 2.8, y0, t);
  for (const x of [153.5, 183]) { K.addBox('f:glassGrey', x, 0.2, mid(x), 5.6, 2.6, 2.9, t, 'trim:white'); K.addBox('stoneWarm', x, 0, mid(x), 5.8, 2.8, 0.2, t); }
  K.addBox('granite', 173, 0, -884.6, 1.7, 0.9, 9, t); K.addBox('trim:white', 173, 9, -884.6, 1.9, 1.1, 0.2, t);
  for (const [x, s] of [[159.5, 1], [177.2, -1]]) { const z = mid(x) + 4.2; K.addBox('white', x, 0, z, 0.35, 0.5, 1.05, t); K.addBeam('trim:white', [x, 0.95, z], [x + s * 2, 5, z], 0.1); }
}
function northWest(K) {
  for (const p of BLUE_HUTS) hut(K, p, 'roof:hutBlue', 3.2, 1.2);
  K.addBox('f:plain', -235, 0, -891, 4, 3.4, 3, -0.85, 'roof:light');
  for (const o of [-4.4, 4.4]) K.addBox('granite', -240.5 + o * 0.62, 0, -896.4 + o * 0.78, 0.8, 0.8, 2.6, 0.9);
  K.addBeam('trim:white', [-243.2, 1, -899.8], [-240.2, 5.4, -896], 0.12);
  // garden building: a dark hall round a planted court, white entrance bar with a porch, pale wing beside it
  K.addWalls('f:plain', HALL, 0, 4.5); K.addWalls('trim:white', HALL, 3.9, 4.75); K.addCap('trim:dark', HALL, 4.5, false, [HALL_COURT]); K.addWalls('f:plain', HALL_COURT, 0, 4.5, undefined, true); K.addParapet('trim:white', K.insetPoly(HALL_COURT, -0.3), 4.4, 0.35, 0.3);
  for (let x = -110.5; x < -104; x += 3) K.addBox('glass:roof', x, 4.5, -806, 1.5, 8, 0.25, 0); for (const x of [-98, -91]) K.addBox('equip', x, 4.5, -806, 2.6, 1.6, 1.1, 0);
  K.addPrism('trim:white', HALL_BAR, 0, 4.9); K.recWall(-84, -781, -82.57, -775, 0, 3.5); /* the wedge beside the wing is too narrow to stand in */ for (let x = -111; x < -86; x += 3) if (Math.abs(x + 99) > 2.4) { K.addBox('trim:grey', x, 0.9, -780.97, 1.9, 0.1, 2.6, 0); K.addBox('glassTint', x, 1, -780.93, 1.7, 0.1, 2.4, 0); }
  K.addPrism('trim:white', PORCH, 3.4, 3.7); K.addCap('trim:white', PORCH, 3.4, true); for (const x of [-100.6, -97.4]) K.addCyl('white', x, 0, -777.5, 0.14, 3.4, 8); K.addBox('glassTint', -99, 0, -780.9, 2.4, 0.12, 2.6, 0);
  K.addWalls('f:plain', HALL_WING, 0, 3.5); K.addPrism('trim:white', HALL_WING, 3.3, 3.75, 'roof:light');
}
export function buildSites(K) {
  K.mat('glassTint', '#4a5a66', { roughness: 0.15, metalness: 0.45 }); K.mat('plywood', '#94795a');
  for (const [k, c] of [['roof:hutRed', '#a5615a'], ['roof:hutBlue', '#4a5896']]) K.mat(k, c, { roughness: 0.6, side: K.THREE.DoubleSide });
  phaseFive(K); northGate(K); northWest(K);
}
export function plantSites(G) {
  G.area('yushu road verge', (A) => { for (const l of [[VERGE[0], [-216, -938.4]], [[-203, -937.4], [-29, -923.9]], [[-14, -922.7], [145, -910.4]], [[200, -906.1], VERGE[1]]]) A.row(l, 8, 'camphor', { s: 0.9 }); });
  G.area('north gate road', (A) => { const gate = rect(145, 199, -912, -872); for (const s of [-1, 1]) A.row(A.offsetLine(GATE_ROAD.slice(1, -1), s * 6.6), 11, 'shrub', { s: 0.55 }); A.fill([[176, -874], [186, -874], [171, -800], [163, -745], [158, -712], [152, -716], [160, -770], [170, -840]], 7, [['camphor', 3], ['shrub', 1]], { s: 0.85, holes: [gate] }); });
  G.area('north-west car park', (A) => { for (const [a, b] of [[[-147, -729], [-101, -741]], [[-147, -717], [-103, -724]], [[-146, -706], [-103, -709]]]) for (let i = 0, n = 6; i < n; i++) A.put('camphor', a[0] + (b[0] - a[0]) * i / (n - 1), a[1] + (b[1] - a[1]) * i / (n - 1), 0.5); });
  G.area('garden building', (A) => { A.put('maple', -99, -794, 0.45); A.row([[-118, -816], [-118, -782]], 6, 'shrub', { s: 0.7 }); A.row([[-104, -773], [-102.5, -752]], 5, 'shrub', { s: 0.5 }); A.row([[-93, -773], [-94.5, -752]], 5, 'shrub', { s: 0.5 }); });
  G.area('site south wood', (A) => A.fill([[56, -768], [70, -776], [138, -769], [133, -740], [126, -724], [20, -737], [54, -738]], 6.5, [['camphor', 4], ['maple', 1], ['cedar', 1]]));
}
