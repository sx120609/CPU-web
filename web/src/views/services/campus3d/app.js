// The three-dimensional campus. This file is the source; how it is laid out: docs/campus-3d.md.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { Water } from 'three/addons/objects/Water.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { NATATORIUM, DORM_LETTER, DORM_GROUP_INFO, dormSummary, buildingListMeta, buildingFacts, geometrySource } from './placeMetadata.js';
import { ACTIVITY_CENTER, GRADUATE_PHASE_FIVE } from './constructionSites.js';
import { RESEARCH_CENTERS, RESEARCH_INFO, CHEMISTRY_COURT, CHEMISTRY_ROOF, RESEARCH_TEMPORARY_FOOTPRINT, researchBuildings, researchGroundTrace, correctResearchRoads } from './researchCenters.js';
import { PEDESTRIAN_RADIUS, PEDESTRIAN_WANDER, pointSegmentDistance, segmentsWithin, clearRouteSpans } from './pedestrianRoutes.js';
import { GRADUATE_RESIDENCE, graduateVolumes } from './graduateResidences.js';
import { sportsPitches, courtFrame, sportsPlaces, SPORTS_SOURCE } from './sportsGrounds.js';
import { STADIUM_STAND, stadiumStandLayout } from './stadiumStand.js';
import { createStadium } from './stadiumScene.js';
import { SAFETY_CENTER_PASSAGE, annotateCoveredAccess, splitCoveredGround, groundFootprints, buildingSolidAt, buildingTopAt, passageApproach } from './coveredAccess.js';
import { createCoaster, STATION_FOOTPRINT } from './coasterScene.js';
import { builtNearGround } from './columnSites.js';
import { buildCoaster, COASTER_INFO } from './rollerCoaster.js';
import { applyCorrections, seedOf } from './corrections/index.js';
import { withPool, calmPool, plainPool, poolSpots } from './corrections/gatePool.js';
import { DECK } from './corrections/southStation.js';
import { createRoofKit } from './roofKit.js';
import { createRibbonWall } from './ribbonWall.js';
import { mergePlain, mergeSigns } from './mergePlain.js';
import { lampParts, lampHeads } from './streetLamps.js';
import { separateCoplanar } from './coplanar.js';
import { createNightLight, lampPool, NIGHT_GLSL, NIGHT_GLSL_HEAD } from './nightLight.js';
import { NIGHT_PLACES } from './corrections/nightPlaces.js';
import { JINGYE_PLACES } from './corrections/jingye.js';
import { hedge } from './corrections/square.js';

export function mountCampus3D(root, opts) {
let DISPOSED = false, RAF = 0;
const CLEANUP = [];
const on = (target, type, fn, options) => { target.addEventListener(type, fn, options); CLEANUP.push(() => target.removeEventListener(type, fn, options)); };

const D = JSON.parse(JSON.stringify(opts.data));
const O = JSON.parse(JSON.stringify(opts.outer));
for (const k of ['r', 'pa', 'w', 'g', 'sq', 'lu', 'pi', 'b']) D[k].forEach((q, ix) => { q.ix = ix; });
D.r = correctResearchRoads(D.r);
D.r = annotateCoveredAccess(D.r);
D.pa.push({ t: 'footway', p: ACTIVITY_CENTER.passage, n: '二食堂东侧防护通道' }); // frozen: corrections/east.js names it 二食堂东侧通道
// OSM still contains service roads from the pre-Double-A layout. The photographed
// east forecourt is pedestrian paving; retain only its northern access segment.
D.r = D.r.flatMap(r => {
  const [x, z] = r.p[0];
  if (r.t === 'service' && Math.abs(x - 16.7) < 0.1 && Math.abs(z + 493.4) < 0.1) return [];
  if (r.t === 'service' && Math.abs(x + 47.7) < 0.1 && Math.abs(z + 713.9) < 0.1) return [{ ...r, p: r.p.slice(0, 4) }];
  return [r];
});
const $ = (s) => root.querySelector(s);
const breathe = () => new Promise((r) => setTimeout(r)); // lets the page answer in the middle of a long stage, without waiting for a frame
const nextFrame = () => new Promise((r) => { let done = false; const go = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(go); setTimeout(go, 60); });
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

const LAT0 = 31.9035, LON0 = 118.9125;
const KX = Math.cos(LAT0 * Math.PI / 180) * 111320, KY = 110574;
const toLL = (x, z) => [LAT0 - z / KY, LON0 + x / KX];

function mulberry(seed) {
  return function () {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
// The one shared stream every tree, bush, bike and car is scattered with; RAND is its state (see "Two worlds").
let RAND = 639;
function rand() {
  RAND = RAND + 0x6D2B79F5 | 0;
  let t = Math.imul(RAND ^ RAND >>> 15, 1 | RAND);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
}
const rr = (a, b) => a + (b - a) * rand();
const pick = (arr) => arr[Math.floor(rand() * arr.length)];

const TOUCH = matchMedia('(pointer: coarse)').matches;
const REDUCED_MOTION = matchMedia('(prefers-reduced-motion: reduce)');
const QUALITY = TOUCH ? 'low' : ((navigator.hardwareConcurrency || 4) >= 8 ? 'high' : 'med');
const QP = {
  high: { tex: 4096, trees: 1.0, shadow: 4096, water: 512, people: 240, cars: 55, pr: 1.6 },
  med: { tex: 4096, trees: 0.72, shadow: 2048, water: 512, people: 160, cars: 40, pr: 1.25 },
  low: { tex: 2048, trees: 0.42, shadow: 1024, water: 256, people: 80, cars: 24, pr: 1.25 },
}[QUALITY];

function pArea(p) { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return a / 2; }
function pCentroid(p) {
  let a = 0, cx = 0, cz = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const f = p[j][0] * p[i][1] - p[i][0] * p[j][1]; a += f; cx += (p[j][0] + p[i][0]) * f; cz += (p[j][1] + p[i][1]) * f;
  }
  if (Math.abs(a) < 1e-6) { let x = 0, z = 0; p.forEach((q) => { x += q[0]; z += q[1]; }); return [x / p.length, z / p.length]; }
  return [cx / (3 * a), cz / (3 * a)];
}
const RING_BOX = new WeakMap();
function pip(x, z, p) {
  if (p.length > 9) { // long outlines: most points asked about are nowhere near them
    let b = RING_BOX.get(p);
    if (!b || b[4] !== p.length) RING_BOX.set(p, b = [...pBox(p), p.length]);
    if (x < b[0] || z < b[1] || x > b[2] || z > b[3]) return false;
  }
  let ins = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const xi = p[i][0], zi = p[i][1], xj = p[j][0], zj = p[j][1];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) ins = !ins;
  }
  return ins;
}
function pBox(p) { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const q of p) { a = Math.min(a, q[0]); b = Math.min(b, q[1]); c = Math.max(c, q[0]); d = Math.max(d, q[1]); } return [a, b, c, d]; }
function obb(p) {
  let best = null;
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.5) continue;
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), c = Math.cos(ang), s = Math.sin(ang);
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (const q of p) { const u = q[0] * c + q[1] * s, v = -q[0] * s + q[1] * c; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const A = (u1 - u0) * (v1 - v0);
    if (!best || A < best.A) { const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2; best = { A, ang, L: u1 - u0, W: v1 - v0, cx: cu * c - cv * s, cz: cu * s + cv * c }; }
  }
  if (best.W > best.L) best = { ...best, ang: best.ang + Math.PI / 2, L: best.W, W: best.L };
  best.ux = Math.cos(best.ang); best.uz = Math.sin(best.ang);
  return best;
}
// Distance along (dx, dz) from (ox, oz) to the nearest edge of p, or Infinity.
function rayPoly(p, ox, oz, dx, dz) {
  let t = Infinity;
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], ex = b[0] - a[0], ez = b[1] - a[1], den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-9) continue;
    const wx = a[0] - ox, wz = a[1] - oz, s = (wx * ez - wz * ex) / den, r = (wx * dz - wz * dx) / den;
    if (s > 0 && r >= 0 && r <= 1) t = Math.min(t, s);
  }
  return t;
}
const scalePoly =(p, c, k) => p.map((q) => [c[0] + (q[0] - c[0]) * k, c[1] + (q[1] - c[1]) * k]);
function rectPoly(cx, cz, L, W, ang) {
  const c = Math.cos(ang), s = Math.sin(ang);
  return [[L / 2, W / 2], [-L / 2, W / 2], [-L / 2, -W / 2], [L / 2, -W / 2]].map(([u, v]) => [cx + u * c - v * s, cz + u * s + v * c]);
}
function roundedRect(cx, cz, L, W, r, ang, seg = 7) {
  const hl = L / 2 - r, hw = W / 2 - r, pts = [];
  for (const [u0, v0, a0] of [[hl, hw, 0], [-hl, hw, Math.PI / 2], [-hl, -hw, Math.PI], [hl, -hw, Math.PI * 1.5]])
    for (let i = 0; i <= seg; i++) { const a = a0 + i / seg * Math.PI / 2; pts.push([u0 + Math.cos(a) * r, v0 + Math.sin(a) * r]); }
  const c = Math.cos(ang), s = Math.sin(ang);
  return pts.map(([u, v]) => [cx + u * c - v * s, cz + u * s + v * c]);
}
function circlePoly(cx, cz, r, n = 24) { const o = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; o.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); } return o; }
function offsetLine(p, d) {
  const out = [];
  for (let i = 0; i < p.length; i++) {
    let nx = 0, nz = 0;
    if (i > 0) { const dx = p[i][0] - p[i - 1][0], dz = p[i][1] - p[i - 1][1], l = Math.hypot(dx, dz) || 1; nx += -dz / l; nz += dx / l; }
    if (i < p.length - 1) { const dx = p[i + 1][0] - p[i][0], dz = p[i + 1][1] - p[i][1], l = Math.hypot(dx, dz) || 1; nx += -dz / l; nz += dx / l; }
    const l = Math.hypot(nx, nz) || 1; out.push([p[i][0] + nx / l * d, p[i][1] + nz / l * d]);
  }
  return out;
}
function insetPoly(p, d) {
  const n = p.length, ccw = pArea(p) > 0, out = [];
  for (let i = 0; i < n; i++) {
    const a = p[(i - 1 + n) % n], b = p[i], c = p[(i + 1) % n];
    let e1x = b[0] - a[0], e1z = b[1] - a[1], l1 = Math.hypot(e1x, e1z) || 1; e1x /= l1; e1z /= l1;
    let e2x = c[0] - b[0], e2z = c[1] - b[1], l2 = Math.hypot(e2x, e2z) || 1; e2x /= l2; e2z /= l2;
    const n1x = ccw ? -e1z : e1z, n1z = ccw ? e1x : -e1x, n2x = ccw ? -e2z : e2z, n2z = ccw ? e2x : -e2x;
    let mx = n1x + n2x, mz = n1z + n2z; const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml;
    const k = d / Math.max(0.35, mx * n1x + mz * n1z);
    out.push([b[0] + mx * k, b[1] + mz * k]);
  }
  return out;
}
function chaikin(pts, it = 2) {
  let p = pts;
  for (let k = 0; k < it; k++) { const q = []; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); } p = q; }
  return p;
}
function cumLen(p) { const c = [0]; for (let i = 1; i < p.length; i++) c.push(c[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); return c; }
function sampleAt(p, cum, s) {
  s = clamp(s, 0, cum[cum.length - 1]);
  let lo = 0, hi = cum.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
  const seg = cum[hi] - cum[lo] || 1, t = (s - cum[lo]) / seg;
  const dx = p[hi][0] - p[lo][0], dz = p[hi][1] - p[lo][1], l = Math.hypot(dx, dz) || 1;
  return { x: p[lo][0] + dx * t, z: p[lo][1] + dz * t, dx: dx / l, dz: dz / l };
}
function edgeOutward(p, i) {
  const a = p[i], b = p[(i + 1) % p.length], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
  const ccw = pArea(p) > 0;
  return { a, b, len: l, mx: (a[0] + b[0]) / 2, mz: (a[1] + b[1]) / 2, nx: ccw ? dz / l : -dz / l, nz: ccw ? -dx / l : dx / l, dx: dx / l, dz: dz / l };
}
function edgeFacing(p, tx, tz, minLen = 8) {
  let best = null;
  for (let i = 0; i < p.length; i++) {
    const e = edgeOutward(p, i); if (e.len < minLen) continue;
    const vx = tx - e.mx, vz = tz - e.mz, vl = Math.hypot(vx, vz) || 1;
    const sc = (e.nx * vx + e.nz * vz) / vl + e.len * 0.004;
    if (!best || sc > best.sc) best = { ...e, sc, i };
  }
  return best;
}

class Grid {
  constructor(cell) { this.c = cell; this.m = new Map(); }
  k(i, j) { return i * 100003 + j; }
  add(item, bb) {
    for (let i = Math.floor(bb[0] / this.c); i <= Math.floor(bb[2] / this.c); i++)
      for (let j = Math.floor(bb[1] / this.c); j <= Math.floor(bb[3] / this.c); j++) {
        const k = this.k(i, j); if (!this.m.has(k)) this.m.set(k, []); this.m.get(k).push(item);
      }
  }
  at(x, z) { return this.m.get(this.k(Math.floor(x / this.c), Math.floor(z / this.c))) || []; }
}

const CATS = {
  gate: { name: '门户与行政', color: '#ff3b30' },
  teach: { name: '教学科研', color: '#007aff' },
  life: { name: '生活', color: '#ff9500' },
  scenic: { name: '湖泊园林', color: '#34c759' },
  sport: { name: '运动', color: '#ff2d55' },
  transit: { name: '交通', color: '#5856d6' },
};
const ICON = {
  book: 'M4 5.5C4 4.7 4.7 4 5.5 4H11v16H5.5c-.8 0-1.5-.7-1.5-1.5zM20 5.5c0-.8-.7-1.5-1.5-1.5H13v16h5.5c.8 0 1.5-.7 1.5-1.5z',
  flask: 'M9 3h6M10 3v6l-5.2 8.8A2.1 2.1 0 0 0 6.6 21h10.8a2.1 2.1 0 0 0 1.8-3.2L14 9V3M7.5 15h9',
  cap: 'M2 9.5 12 5l10 4.5-10 4.5zM6 11.5V16c3.5 2.4 8.5 2.4 12 0v-4.5',
  columns: 'M3 9.5 12 4l9 5.5M5 10v8M9.7 10v8M14.3 10v8M19 10v8M3 20.5h18',
  bed: 'M3 19V6M3 15h18v4M21 15v-2.5A3.5 3.5 0 0 0 17.5 9H11v6M7 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z',
  fork: 'M7 3v7M4.5 3v5a2.5 2.5 0 0 0 5 0V3M7 10v11M17 21V3c-2.2 1-3.5 4-3.5 8H17',
  cross: 'M12 6v12M6 12h12',
  track: 'M8 6h8a6 6 0 0 1 0 12H8A6 6 0 0 1 8 6zM8 9.5h8a2.5 2.5 0 0 1 0 5H8a2.5 2.5 0 0 1 0-5z',
  ball: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3v18M5.7 5.7a9 9 0 0 1 0 12.6M18.3 5.7a9 9 0 0 0 0 12.6',
  waves: 'M3 9.5c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 15c2-2 4-2 6 0s4 2 6 0 4-2 6 0',
  drop: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z',
  leaf: 'M5 19C5 10 11 5 20 4c-1 9-6 15-15 15zM5 19l8-8',
  flag: 'M5 21V4M5 4h12l-2.5 4.5L17 13H5',
  tram: 'M7 3h10a2 2 0 0 1 2 2v9a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V5a2 2 0 0 1 2-2zM5 10h14M8.5 21l1.5-4M15.5 21 14 17',
  road: 'M8 3 5 21M16 3l3 18M12 4v3M12 10.5v3M12 17v3',
  building: 'M5 21V4h9v17M14 9h5v12M3 21h18M8 8h3M8 12h3M8 16h3',
  briefcase: 'M4 8h16v11H4zM9 8V5.5h6V8M4 13h16',
};
ICON.box = 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8';
ICON.coaster = 'M3 19h9.5a6.5 6.5 0 1 0-6.5-6.5C6 17 11 19 21 19';
ICON.shield = 'M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z';
const SVGNS = 'http://www.w3.org/2000/svg';
function svgIcon(k) {
  const svg = document.createElementNS(SVGNS, 'svg'), path = document.createElementNS(SVGNS, 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); path.setAttribute('d', ICON[k] || ICON.building); svg.appendChild(path); return svg;
}
function elt(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function iconFor(p) {
  const n = p.name;
  if (p.coaster) return 'coaster';
  if (p.water || /河道/.test(n)) return 'waves';
  const rules = [[/图书馆/, 'book'], [/博物馆/, 'columns'], [/行政楼|会议中心|大礼堂/, 'briefcase'], [/门$/, 'flag'], [/教学楼|求.楼|经管文/, 'cap'], [/驿站|文创/, 'box'], [/广场/, 'flag'], [/警务/, 'shield'], [/医务|医学楼/, 'cross'], [/樱花/, 'leaf'], [/旧馆/, 'ball'],
    [/实验楼|科学楼|化学楼|分析楼|理学楼|研发楼|科研楼|安评|同位素|实训|兴药楼|中心$/, 'flask'], [/食堂/, 'fork'], [/苑|公寓/, 'bed'], [/门诊/, 'cross'],
    [/植物园|温室/, 'leaf'], [/篮球|网球|排球|体育馆/, 'ball'], [/体育场/, 'track'], [/游泳/, 'drop'], [/地铁|站/, 'tram'], [/大道/, 'road']];
  for (const [re, k] of rules) if (re.test(n)) return k;
  return 'building';
}
const placeColor = (p) => (p.water || /河道/.test(p.name) ? '#30b0c7' : CATS[p.cat]?.color || '#007aff');
let CAMPUS = D.campus;
// The mapped centerline follows the paved strip southeast of the library in the
// 2025-04-06 imagery. The former hand-drawn bend cut across the square and into
// the library's ground-floor wall. Keep the source line; width is still an estimate.
{ const yc = D.r.find((r) => r.n === '以诚路'); if (yc) { yc.wide = 24; yc.spatialSource = 'osm-centerline-checked-imagery-2025-04-06'; } }
// G11 uses its own mapped footprint. Graduate phase-four photographs describe a separate project.
let NE = {
  site: [[397,-563],[490,-565],[535,-530],[580,-505],[592,-410],[560,-393],[425,-398],[402,-448]],
  beds: [[380,-620],[429,-635],[472,-597],[420,-565]],
  phase4: [[395,-400],[474,-399],[490,-385],[494,-346],[477,-346],[475,-377],[468,-383],[395,-383],[380,-396],[388,-409]],
  // Existing H6/H7; the graduate phase-five project is a separate northern site.
  wenzheng67: (()=>{const c=new THREE.CatmullRomCurve3([[586,-375],[530,-375],[523,-357],[542,-336],[565,-316],[627,-314]].map(p=>new THREE.Vector3(p[0],0,p[1])),false,'centripetal');const line=c.getPoints(48).map(p=>[p.x,p.z]);return offsetLine(line,8.2).concat(offsetLine(line,-8.2).reverse());})(),
  pond: [[473,-846],[507,-858],[541,-852],[548,-835],[537,-807],[511,-795],[482,-809],[467,-828]],
  parking: [rectPoly(624,-445,48,65,0),rectPoly(620,-386,60,24,0)],
  wenzhengYard:[[512,-402],[645,-403],[652,-288],[565,-288],[510,-341]],
  reserves:[
    [[-120,-1160],[650,-1160],[735,-970],[310,-900],[-120,-943]],
    [[410,-936],[580,-1030],[1020,-650],[770,-470],[610,-646]],
  ],
  patches: [
    {kind:'wood',p:[[-130,-1140],[-25,-1152],[130,-1115],[262,-955],[210,-941],[-90,-970]]},
    {kind:'nursery',p:[[155,-1135],[340,-1152],[418,-1045],[280,-959]]},
    {kind:'wood',p:[[325,-1005],[528,-1045],[590,-943],[452,-862],[392,-897]]},
    {kind:'nursery',p:[[422,-875],[555,-925],[632,-854],[570,-741],[501,-755]]},
    {kind:'wood',p:[[568,-790],[646,-853],[758,-703],[706,-604],[621,-650]]},
    {kind:'field',p:[[648,-989],[801,-1096],[922,-946],[769,-830]]},
    {kind:'field',p:[[744,-780],[854,-853],[962,-688],[849,-615]]},
    {kind:'nursery',p:[[621,-619],[724,-672],[813,-559],[714,-501]]},
  ],
};
// This mapped pitch predates the construction visible in the supplied imagery.
D.pi = D.pi.filter(q=>!(q.p && pCentroid(q.p)[0]>500 && pCentroid(q.p)[1]<-260));
D.lu.push(...NE.parking.map(p=>({k:'parking',p})));
D.w.push({n:'东北林地水塘',o:[NE.pond],i:[]});
D.r=D.r.map(r=>r.n==='博爱路'&&r.p[0][1]<-500&&r.p.length>4?{...r,p:[[376.2,-510.9],[394,-450],[407,-414],[492,-414],[507,-397],[508,-360],[525,-330],[545,-300],[553,-260],...r.p.filter(p=>p[1]>-250)]}:r);
let WATERS = D.w.map((w) => ({ name: w.n, outer: w.o, inner: w.i, bb: pBox(w.o[0]) }));

// Window grids: bay width and storey height in metres, share of rooms lit at night, and optionally
//   fit      curtain wall: storeys stretch to the height given instead of leaving bare wall above the last one
//   relief   0 keeps the glass flush (glazed skins, curved faces)          grain, mottle  brick courses, share of light bricks
//   at       a texel [x, y] of bare wall in the first cell                 warm           share of warm light in lit rooms
//   room     bays to a room (4 on narrow curtain walls, else 2); 1 lights every bay by itself
//   solid    no windows, the pattern runs on round corners
const FAC = {
  ribbonGlass: { bw: 1.45, fh: 4.3, lit: 0.4, fit: 1, relief: 0, at: [30, 24] }, slot: { bw: 2.4, fh: 4.3, lit: 0.3 }, fins: { bw: 1.35, fh: 4.3, lit: 0.8, warm: 0.2, fit: 1, at: [3, 30] },
  cityG: { bw: 3.3, fh: 3.0, lit: 0.5, room: 1, warm: 0.7 },
  adminDark: { bw: 3.9, fh: 3.9, lit: 0.25, at: [30, 60] }, libStone: { bw: 4.2, fh: 4.4, lit: 0.7, at: [30, 4] }, libPodium: { bw: 4.0, fh: 5.0, lit: 0.8, fit: 1, at: [5, 30] }, labDark: { bw: 3.4, fh: 4.4, lit: 0.4, grain: 0.6 },
  dormWhite: { bw: 3.6, fh: 3.2, lit: 0.6, room: 1, warm: 0.6 }, dormBeige: { bw: 3.6, fh: 3.2, lit: 0.6, room: 1, warm: 0.6, grain: 0.5 }, confDark: { bw: 4.2, fh: 5.0, lit: 0.6, at: [5, 30] }, stoneGrey: { bw: 4.0, fh: 4.0, lit: 0.3, at: [30, 10] },
  lab: { bw: 4.2, fh: 4.0, lit: 0.32, warm: 0.2, grain: 0.8, mottle: 0.05 }, teach: { bw: 4.0, fh: 4.0, lit: 0.3, room: 3, warm: 0.2, grain: 0.8, mottle: 0.08 }, library: { bw: 4.0, fh: 4.3, lit: 0.75, grain: 0.6, at: [30, 5] },
  admin: { bw: 3.6, fh: 3.9, lit: 0.22, at: [13, 3] }, dorm: { bw: 3.6, fh: 3.3, lit: 0.62, room: 1, warm: 0.6, grain: 0.7 }, dormStripe: { bw: 3.6, fh: 3.3, lit: 0.6, room: 1, warm: 0.6, at: [30, 5] },
  canteen: { bw: 4.2, fh: 4.5, lit: 0.8, warm: 0.6, grain: 0.9, mottle: 0.06 }, labw: { bw: 3.0, fh: 4.2, lit: 0.4, warm: 0.2, at: [30, 5] }, whiteGreen: { bw: 3.0, fh: 4.2, lit: 0.36, at: [30, 5] },
  glass: { bw: 1.6, fh: 4.0, lit: 0.55, fit: 1, relief: 0, at: [16, 20] }, glassGrey: { bw: 3.0, fh: 4.2, lit: 0.3, fit: 1, at: [30, 3] }, plain: { bw: 3.6, fh: 3.6, lit: 0.3 },
  beigeBand: { bw: 3.4, fh: 3.1, lit: 0.6, room: 1, warm: 0.6, grain: 0.5, at: [30, 8] }, podium: { bw: 6.0, fh: 4.5, lit: 0.8, fit: 1, at: [5, 30] },
  wende: { bw: 3.6, fh: 3.3, lit: 0.62, room: 1, warm: 0.6, grain: 0.6, mottle: 0.05, at: [30, 8] }, wendeSolid: { bw: 3.6, fh: 3.3, lit: 0, grain: 0.6, mottle: 0.05, solid: 1 }, wendePodium: { bw: 4.2, fh: 5.6, lit: 0.8, fit: 1, at: [30, 5] }, shed: { bw: 6.0, fh: 6.5, lit: 0.04, at: [5, 40] },
  city: { bw: 3.3, fh: 3.0, lit: 0.5, room: 1, warm: 0.7 }, cityB: { bw: 3.3, fh: 3.0, lit: 0.5, room: 1, warm: 0.7, grain: 0.5 }, cityW: { bw: 3.3, fh: 3.0, lit: 0.5, room: 1, warm: 0.7 },
  villa: { bw: 3.6, fh: 3.2, lit: 0.42, room: 1, warm: 0.8 }, stone: { bw: 4, fh: 4, lit: 0, solid: 1 },
};
// A facade defined elsewhere: facade(name, { bw, fh, ...as above }, (P) => ...) returns its material key 'f:name'. The canvas is
// 512 x 256, eight bays by four storeys of 64 px, storeys counted from the top. P: { g, m, e, hh } the contexts of colour,
// roughness, room light and relief; cell(fn(x, y, bay, storey)); win(x, y, w, h, options); wall(colour, joints, grains);
// band(x, y, w, h, colour) flush trim without bricks; recess(x, y, w, h, colour, depth 0..1) something set back up to 12 cm.
// Works at any time, also after initMaterials(), and again with the same name (a building may be raised twice).
const FAC_DRAW = {};
let facadesReady = false;
function facade(name, o, draw) {
  if (FAC[name]) { if (!FAC_DRAW[name]) throw new Error(`facade ${name} is built in`); return 'f:' + name; }
  FAC[name] = { bw: 4, fh: 4, lit: 0.3, ...o }; FAC_DRAW[name] = draw;
  if (facadesReady) lazyFacade(name);
  return 'f:' + name;
}

function teachLabel(n) { const m = n.match(/(求.楼)\s*\/\s*教学楼([A-E])/); return m ? `教学楼${m[2]} · ${m[1]}` : n; }
function classify(b) {
  const n = b.n || '';
  const R = (o) => Object.assign({ fl: 4, st: 'plain', roof: 'roof:light', trim: 'trim:grey', ph: 1.0, towers: 0, cat: 'teach', label: n }, o);
  if (b.ly === '1' && /中国药科大学/.test(n)) return R({ special: 'station', cat: 'transit', label: '地铁中国药科大学站', fl: 2 });
  if (/图书馆/.test(n)) return R({ special: 'library', fl: 7 });
  if (/药学博物馆/.test(n)) return R({ special: 'museum', fl: 3 });
  if (/行政楼/.test(n)) return R({ special: 'admin', fl: 7, st: 'adminDark', trim: 'trim:dark', ph: 1.2, cat: 'gate' });
  if (/会议中心/.test(n)) return R({ special: 'conference', fl: 2, cat: 'gate' });
  if (/求知|求实|求真|求新|求同/.test(n)) return R({ fl: 5, st: 'teach', towers: 1, trim: 'trim:white', label: teachLabel(n) });
  if (/科学楼|化学楼|分析楼|理学楼|经管文楼/.test(n)) return R({ fl: /经管/.test(n) ? 5 : 6, st: 'lab', trim: 'trim:white', roof: 'roof:mid' });
  if (/综合研发楼/.test(n)) return R({ fl: 8, st: 'lab', trim: 'trim:white' });
  if (/实训楼/.test(n)) return R({ fl: 5, st: 'lab' });
  if (/安评中心/.test(n)) return R({ fl: 4, st: 'labw', trim: 'trim:white', special: b.id===SAFETY_CENTER_PASSAGE.buildingWay?'coveredLab':undefined });
  if (/同位素楼|库房/.test(n)) return R({ fl: 2, st: 'plain' });
  if (/食堂/.test(n)) return R({ fl: 4, st: 'canteen', trim: 'trim:dark', cat: 'life' });
  if (/文思苑|文德苑/.test(n)) return R({ fl: 7, st: 'dormStripe', trim: 'trim:white', roof: 'roof:dark', cat: 'life' });
  if (/文萃|文轩|文菁|文澜/.test(n)) return R({ fl: 5, st: 'dormWhite', roof: 'roof:tileGrey', hip: 1, trim: 'trim:white', cat: 'life' });
  if (/文枢|文昌/.test(n)) return R({ fl: 6, st: 'dormBeige', roof: 'roof:tileRed', hip: 1, trim: 'trim:white', cat: 'life' });
  if (/苑/.test(n)) return R({ fl: 6, st: 'dormWhite', roof: 'roof:tileGrey', hip: 1, trim: 'trim:white', cat: 'life' });
  if (/体育馆/.test(n)) return R({ special: 'gym', cat: 'sport', fl: 2 });
  if (/门诊|后勤/.test(n)) return R({ fl: 3, st: 'plain', cat: 'life' });
  if (/温室/.test(n)) return R({ special: 'greenhouse', cat: 'scenic', fl: 1 });
  if (/植物园管理/.test(n)) return R({ special:'gardenService',fl: 2, h:6,st: 'plain', cat: 'scenic' });
  if (b.t === 'apartments') return R({ fl: 6, st: 'dormWhite', roof: 'roof:tileGrey', hip: 1, trim: 'trim:white', cat: 'life' });
  return null;
}

let BLD = [];
for (const b of D.b) {
  if (b.p.length < 3) continue;
  const p = pArea(b.p) === 0 ? b.p : b.p;
  BLD.push({ osm: b.id, name: b.n || '', p, cls: classify(b), src: 'osm', type: b.t });
}
const EXTRA = [
  { name: '学院实验楼', special: 'xueyuan', cat: 'teach', p: rectPoly(-170, -595, 190, 215, 0), src: 'sat', fl: 5 },
  ...researchBuildings(),
  { name: '科研区临时设施（2025影像）', p: RESEARCH_TEMPORARY_FOOTPRINT, st: 'shed', fl: 1, h: 3.2, src: 'sat', cat: 'transit' },
  { name: '文正苑6、7号楼', p:NE.wenzheng67,special:'graduate',st:'beigeBand',fl:8,h:25.6,src:'sat-inferred',cat:'life' },
  { name: '文华苑1号楼', p: rectPoly(531.6, -135.2, 81, 21.7, 0), special: 'hdorm', st: 'beigeBand', fl: 8, h: 25.2, src: 'sat', cat: 'life' },
  { name: '文华苑2号楼', p: rectPoly(496.2, -81.1, 71, 20.2, 0), special: 'hdorm', st: 'beigeBand', fl: 8, h: 25.2, src: 'sat', cat: 'life' },
  { name: '文华苑3号楼', p: rectPoly(465.7, -27, 71, 20.1, 0), special: 'hdorm', st: 'beigeBand', fl: 8, h: 25.2, src: 'sat', cat: 'life' },
  { name: '文正苑4号楼', p: rectPoly(569.4, -186.2, 74, 21.5, 0), special: 'hdorm', st: 'beigeBand', fl: 8, h: 25.2, src: 'sat', cat: 'life' },
  { name: '文正苑5号楼', p: rectPoly(615.3, -242, 78.6, 24.7, 0), special: 'hdorm', st: 'beigeBand', fl: 8, h: 25.2, src: 'sat', cat: 'life' },
  { name: ACTIVITY_CENTER.name, p: ACTIVITY_CENTER.site, special: 'activityConstruction', fl: 3, h: ACTIVITY_CENTER.modelHeight, src: 'notice+map', cat: 'life' },
  ...[-499,-480,-460,-442].map((z,i)=>({name:'',p:rectPoly(566,z,33,7,0),st:'shed',fl:1,h:3.2,roof:i%2?'roof:light':'roof:metalBlue',src:'sat',cat:'transit',nolabel:1})),
  {name:'',p:rectPoly(-383,-35,12,8.5,0.33),st:'plain',fl:1,h:3.6,hip:1,roof:'villaRoof',src:'sat',cat:'scenic',nolabel:1},
  {name:'',p:rectPoly(450,-880,26,16,-0.28),st:'plain',fl:1,h:4,roof:'roof:metalBlue',src:'sat',cat:'scenic',nolabel:1},
];
const extraBuilding = (e) => ({ name: e.name, p: e.p, src: e.src, extra: e, cls: Object.assign({ fl: e.fl || 4, st: e.st || 'plain', roof: e.roof || 'roof:light', trim: 'trim:white', ph: 1.0, towers: 0, cat: e.cat, label: e.nolabel ? '' : e.name, h: e.h }, e.special ? { special: e.special } : {}) });
for (const e of EXTRA) BLD.push(extraBuilding(e));

const poolPi = D.pi.find((q) => q.k === 'swimming_pool');
if (poolPi) {
  const ob = obb(poolPi.p);
  BLD.push({ name: '游泳馆', p: rectPoly(ob.cx, ob.cz, ob.L + 16, ob.W + 14, ob.ang), src: 'osm+', cls: { special: 'natatorium', fl: NATATORIUM.floors, h: NATATORIUM.height, cat: 'sport', label: '游泳馆', st: 'labw' } });
}

function outlineBuilding(b) { b.c = pCentroid(b.p); b.bb = pBox(b.p); b.area = Math.abs(pArea(b.p)); return b; }
BLD.forEach(outlineBuilding);
for (const b of BLD) {
  if (b.cls) continue;
  let best = null, bd = 70;
  for (const o of BLD) { if (!o.cls || o === b || o.cls.special) continue; const d = Math.hypot(o.c[0] - b.c[0], o.c[1] - b.c[1]); if (d < bd) { bd = d; best = o; } }
  if (b.area > 4000) b.cls = { fl: 2, h: 13, st: 'shed', roof: 'roof:light', trim: 'trim:grey', ph: 0.6, towers: 0, cat: 'transit', label: '' };
  else if (best) b.cls = { ...best.cls, label: '', towers: 0, special: undefined };
  else b.cls = { fl: 3, st: 'plain', roof: 'roof:light', trim: 'trim:grey', ph: 1, towers: 0, cat: 'teach', label: '' };
}
function sizeBuilding(b) {
  const c = b.cls; c.fh = c.fh || (FAC[c.st] ? FAC[c.st].fh : 3.6);
  b.h = c.h || c.fl * c.fh;
  if (c.special === 'graduate') { b.volumes=graduateVolumes();b.h=Math.max(...b.volumes.map(v=>v.maxY)); }
  if (/教学楼[ABDE]/.test(b.name) && !b.parts) b.parts = courtyardParts(b.p);
  if (b.osm===SAFETY_CENTER_PASSAGE.buildingWay) {
    const ground=splitCoveredGround(b.p,SAFETY_CENTER_PASSAGE.centerline,SAFETY_CENTER_PASSAGE.modelWidth);
    b.groundParts=ground.groundParts;b.coveredPassage={...SAFETY_CENTER_PASSAGE,opening:ground.opening};
  }
  return b;
}
BLD.forEach(sizeBuilding);
// 教学楼 A/B/D/E are courtyard blocks: long wings on the main side walls (their roof grilles show on the
// satellite tiles), end blocks across both ends and a garden court inside. Where the OSM outline juts past a
// side wall at one end (求实楼 and 求新楼, facing each other across 求真楼's forecourt) that corner is a stair tower.
// parts: [wing -v, wing +v, end -u, end +u, ...towers]; front is the u sign facing the lakeside avenue.
function courtyardParts(p) {
  const ob = obb(p), dw = 15, de = 13;
  const U = (q) => (q[0] - ob.cx) * ob.ux + (q[1] - ob.cz) * ob.uz, V = (q) => -(q[0] - ob.cx) * ob.uz + (q[1] - ob.cz) * ob.ux;
  const box = (u0, u1, v0, v1) => rectPoly(ob.cx + ob.ux * (u0 + u1) / 2 - ob.uz * (v0 + v1) / 2, ob.cz + ob.uz * (u0 + u1) / 2 + ob.ux * (v0 + v1) / 2, u1 - u0, v1 - v0, ob.ang);
  const wall = [-1, 1].map((s) => {
    let best = null;
    for (let i = 0; i < p.length; i++) {
      const a = p[i], c = p[(i + 1) % p.length], len = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (len < 8 || Math.abs(((c[0] - a[0]) * ob.ux + (c[1] - a[1]) * ob.uz) / len) < 0.9) continue;
      const v = (V(a) + V(c)) / 2;
      if (v * s > 0 && (!best || len > best.len)) best = { len, v };
    }
    return best ? best.v : s * ob.W / 2;
  });
  const L2 = ob.L / 2, parts = [box(-L2, L2, wall[0], wall[0] + dw), box(-L2, L2, wall[1] - dw, wall[1]), box(-L2, -L2 + de, wall[0] + dw, wall[1] - dw), box(L2 - de, L2, wall[0] + dw, wall[1] - dw)];
  parts.court = box(-L2 + de, L2 - de, wall[0] + dw, wall[1] - dw);
  parts.front = ob.ux * -0.84 + ob.uz * -0.54 > 0 ? 1 : -1;
  parts.tw = [false, false];
  [-1, 1].forEach((s, k) => {
    const out = p.filter((q) => V(q) * s > Math.abs(wall[k]) + 2); if (!out.length) return;
    const us = out.map(U), u0 = Math.max(-L2, Math.min(...us)), u1 = Math.min(L2, Math.max(...us));
    if (u1 - u0 < 4) return;
    parts.push(s < 0 ? box(u0, u1, -ob.W / 2, wall[k]) : box(u0, u1, wall[k], ob.W / 2)); parts.tw[k] = true;
  });
  return parts;
}
const byName = (re) => BLD.find((b) => re.test(b.name));
// 求真楼 (C) is the entrance block in the middle of the row: centred between the long wings of 求实楼 and 求新楼,
// bridged to both by open corridors and facing the lakeside avenue across a forecourt (photos r21, r38).
// The OSM outline is squared off and re-centred in that gap.
let TEACH_WINGS, TEACH_C, TEACH_FORE, ACADEMIC_COURTS, TEACH_TREES = [];
function layoutTeaching() {
  TEACH_WINGS = BLD.filter((b) => b.parts && /教学楼[BD]/.test(b.name)).flatMap((b) => b.parts);
  TEACH_C = byName(/教学楼C/);
  if (TEACH_C && TEACH_WINGS.length && !TEACH_C.placed) {
    const ob = obb(TEACH_C.p), vx = -ob.uz, vz = ob.ux, hit = (dx, dz) => Math.min(...TEACH_WINGS.map((p) => rayPoly(p, ob.cx, ob.cz, dx, dz)));
    const a = hit(vx, vz), d = hit(-vx, -vz), off = a + d < 90 ? (a - d) / 2 : 0;
    TEACH_C.p = rectPoly(ob.cx + vx * off, ob.cz + vz * off, ob.L, ob.W, ob.ang);
    outlineBuilding(TEACH_C).placed = true;
  }
  TEACH_FORE = (() => {
    if (!TEACH_C || !TEACH_WINGS.length) return null;
    const ob = obb(TEACH_C.p), sg = ob.ux * -0.84 + ob.uz * -0.54 > 0 ? 1 : -1, fx = ob.ux * sg, fz = ob.uz * sg, sx = -fz, sz = fx;
    const hit = (x, z, dx, dz) => Math.min(...TEACH_WINGS.map((p) => rayPoly(p, x, z, dx, dz)));
    const f0 = ob.L / 2, at = (f, s) => [ob.cx + fx * f + sx * s, ob.cz + fz * f + sz * s];
    const right = hit(...at(f0 + 3, 0), sx, sz), left = hit(...at(f0 + 3, 0), -sx, -sz);
    if (right + left > 90) return null;
    let depth = 26;
    for (const s of [right - 2, 2 - left]) depth = Math.min(depth, hit(...at(f0 + 1, s), fx, fz) + 1);
    return { ob, fx, fz, sx, sz, f0, f1: f0 + depth, right, left, at, hit };
  })();
  ACADEMIC_COURTS = BLD.filter(b=>b.parts && /教学楼/.test(b.name)).map(b=>obb(b.p));
  if (TEACH_FORE) {
    const F = TEACH_FORE, f0 = F.f0 - 12, f1 = F.f1 + 2, [cx, cz] = F.at((f0 + f1) / 2, (F.right - F.left) / 2);
    ACADEMIC_COURTS.push({ cx, cz, ux: F.fx, uz: F.fz, L: f1 - f0, W: F.right + F.left });
  }
}
layoutTeaching();

// ---- Two worlds ----
// osm-data.json as first modelled (LEGACY) and the corrected campus (live; see corrections/index.js). The shared random
// stream is spent on the legacy one, so a correction never reshuffles the trees, bikes and cars elsewhere.
const DATA_KEYS = ['r', 'pa', 'w', 'g', 'sq', 'lu', 'pi'];
const WORLD_VARS = {
  BLD: [() => BLD, (v) => { BLD = v; }], WATERS: [() => WATERS, (v) => { WATERS = v; }], CAMPUS: [() => CAMPUS, (v) => { CAMPUS = v; }], NE: [() => NE, (v) => { NE = v; }],
  TEACH_WINGS: [() => TEACH_WINGS, (v) => { TEACH_WINGS = v; }], TEACH_C: [() => TEACH_C, (v) => { TEACH_C = v; }], TEACH_FORE: [() => TEACH_FORE, (v) => { TEACH_FORE = v; }],
  ACADEMIC_COURTS: [() => ACADEMIC_COURTS, (v) => { ACADEMIC_COURTS = v; }], TEACH_TREES: [() => TEACH_TREES, (v) => { TEACH_TREES = v; }],
};
const LATE_VARS = {
  GATE: [() => GATE, (v) => { GATE = v; }], GATE_FORE: [() => GATE_FORE, (v) => { GATE_FORE = v; }], PLAZAS: [() => PLAZAS, (v) => { PLAZAS = v; }],
  XY: [() => XY, (v) => { XY = v; }], XY_PODS: [() => XY_PODS, (v) => { XY_PODS = v; }], XY_LINKS: [() => XY_LINKS, (v) => { XY_LINKS = v; }],
  SPORTS_PITCHES: [() => SPORTS_PITCHES, (v) => { SPORTS_PITCHES = v; }], HARD_GROUND: [() => HARD_GROUND, (v) => { HARD_GROUND = v; }], MASK: [() => MASK, (v) => { MASK = v; }],
  NO_TREE: [() => NO_TREE, (v) => { NO_TREE = v; }], LIB_TREES: [() => LIB_TREES, (v) => { LIB_TREES = v; }], OUT_BLD: [() => OUT_BLD, (v) => { OUT_BLD = v; }],
  TREES: [() => TREES, (v) => { TREES = v; }], BUSH_GRID: [() => BUSH_GRID, (v) => { BUSH_GRID = v; }],
};
const ALL_VARS = { ...WORLD_VARS, ...LATE_VARS };
const readVars = (vars) => Object.fromEntries(Object.entries(vars).map(([k, [get]]) => [k, get()]));
const readData = () => Object.fromEntries(DATA_KEYS.map((k) => [k, D[k]]));
const LEGACY = { ...readVars(WORLD_VARS), D: readData() };
const enterWorld = (w) => { Object.assign(D, w.D); for (const [k, [, set]] of Object.entries(ALL_VARS)) set(w[k]); };
function inLegacyWorld(fn) {
  const live = { ...readVars(ALL_VARS), D: readData() };
  enterWorld(LEGACY);
  try { return fn(); } finally { Object.assign(LEGACY, readVars(ALL_VARS)); enterWorld(live); }
}
// Scatter items along or around their owners (roads, buildings, ponds). Owners that did not change keep what the shared
// stream gave them, less whatever `ok` no longer allows; new or moved ones draw from a seed of their own.
function strew(owners, place, ok = () => true) {
  const kept = new Map(), was = [];
  inLegacyWorld(() => { for (const o of owners()) { const items = place(o); kept.set(o, items); for (const q of items) was.push(q); } });
  const live = owners().flatMap((o) => { const was = kept.get(o) || kept.get(o.like); return (was || seeded(JSON.stringify(o.p || o), () => place(o))).filter((q) => ok(q, !was)); });
  live.was = was; return live;
}
// One more draw per strewn item (a colour, a height), again in legacy order.
function carry(items, draw) {
  const got = new Map(items.was.map((q) => [q, draw(q)]));
  return items.map((q) => (got.has(q) ? got.get(q) : seeded(JSON.stringify(Array.isArray(q) ? q.slice(0, 2) : [q.s, q.v]), () => draw(q))));
}
function joinStrewn(...lists) { const all = lists.flat(); all.was = lists.flatMap((l) => l.was); return all; }
function seeded(text, fn) { const keep = RAND; RAND = seedOf(text) | 0; try { return fn(); } finally { RAND = keep; } }
const CORR = applyCorrections(D, {
  world: Object.defineProperties({}, Object.fromEntries(Object.entries(ALL_VARS).map(([k, [get, set]]) => [k, { get, set }]))), legacy: LEGACY,
  shapes: { rectPoly, circlePoly, roundedRect, offsetLine, obb, pip, pBox, pArea, pCentroid, cumLen, sampleAt, edgeFacing, edgeOutward, chaikin, insetPoly },
  pip, pBox, pCentroid, mulberry, Grid, extraBuilding, measure: (b) => sizeBuilding(outlineBuilding(b)),
  segDist: (...a) => segDist(...a), nearestOnPoly: (...a) => nearestOnPoly(...a), roadW: (r) => roadW(r), pathW: (r) => pathW(r),
  facade, footprints: (b) => solidFootprints(b), bridges: () => BRIDGE_SPEC, gateAreas: () => layoutGate(),
});
if (BLD.some((b) => /教学楼/.test(b.name) && !LEGACY.BLD.includes(b))) layoutTeaching();

const INFO = {
  ...DORM_GROUP_INFO,
  ...RESEARCH_INFO,
  [GRADUATE_RESIDENCE.name]: {d:'文正苑 H6、H7 组团。卫星影像可辨认两栋主体及较低的连接体，与校方研究生公寓四期交付照片的高低关系相符。尚未确认南北单栋与楼号的对应。',s:'体量关系：2024-01-12影像及2024-08校方实景照片。两栋主体按卫星影像中的屋顶画成直板楼；主体层数、高度、连接体的进深与高度均为模型估算，屋顶侧向偏移未作为基底坐标。核对：2026-12-23。',links:GRADUATE_RESIDENCE.sources,nameConfirmed:true},
  '安评中心': {d:'新药安全评价研究中心。建筑中央是一段上方有遮盖的通道，结构依据公开地图标注。通道尺寸与当前通行条件未实测。',s:'结构依据：OSM way 970880295，covered=yes（2021-08-06版本，2026-10-23核对）。模型净空和宽度为估算，不是现场限高或通行许可。',links:[{title:'OSM：安评中心有顶通道',url:SAFETY_CENTER_PASSAGE.source},{title:'新药安全评价研究中心',url:'https://apzx.cpu.edu.cn/'}]},
  '大学生活动中心': { d: '科学艺术中心，位于二食堂东侧。基建后勤处将其列为在建工程；2026 年 9 月 22 日通知安排三层楼面混凝土浇筑。围挡与二食堂之间留有通道，公告预计保留至 2027 年 3 月。场景按这些资料和 2026 年 7 月的航拍附图显示围挡、结构楼板和临时板房；施工进度与通行以现场指引为准。', s: '基建后勤处在建项目清单、施工区域附图与施工通知；核对日期：2026-10-23。围挡范围按附图与卫星影像近似；结构轮廓、层高、脚手架和塔吊尺寸为示意，不能作为竣工外观或当前测量值。', links: ACTIVITY_CENTER.sources },
  [GRADUATE_PHASE_FIVE.name]: { d: GRADUATE_PHASE_FIVE.description, s: '施工通知附图与 OSM 步道交点配准。独立步道检查差约 2–4 米，北侧道路检查差约 13 米；围挡位置改用卫星影像测量（2026-12，误差约 1.5 米）。通知资料核对：2026-10-23。', links: GRADUATE_PHASE_FIVE.sources },
  '图书馆': { d: '江宁校区的中心建筑，正对中心广场与镜湖。主楼地上 7 层，前部为两层白色柱廊裙房与宽阔台阶，立面为灰色石材配白色边框与横向带窗，屋顶中部有深色采光天窗。江宁校区馆面积约 2.3 万平方米，二层设借阅室与学术报告厅。', s: '层数：OpenStreetMap；面积与楼层功能：百度百科“中国药科大学图书馆”；立面：公开照片；轮廓与屋顶：卫星影像（2026-12），高度为估算' },
  '药学博物馆': { d: '紧邻图书馆西侧的三层展馆，一面深灰石墙竖向镌刻馆名，主体为玻璃幕墙与悬挑灰色框架。馆内陈列药材标本、制药器具与药学史料。', s: '层数：OpenStreetMap；外观：百度百科配图；轮廓：卫星影像（2026-12），高度为估算' },
  '行政楼': { d: '位于正门内西侧，镜湖西岸，高八层。北立面是一面白色方格：竖向板条和楼层板外挑约一米，窗退在格子里；两端是深灰墙面，北缘的板条伸出屋顶。南侧经玻璃中庭与大礼堂、会议中心相连。', s: '位置与轮廓：卫星影像量测（2026-12）；北立面：校园航拍照片；南立面没有照片，按北面简化；高度为近似值' },
  '会议中心': { d: '行政楼南侧，经北面的玻璃中庭与行政楼相连。整座楼以浅色石材贴面，沿一道大弧线展开，中部高起的方形体量是大礼堂观众厅。东南角是一处方形门洞，一侧为退进的玻璃厅，另一侧可以穿过，通向楼前广场；东面是带白色竖板的深色玻璃。', s: '轮廓：卫星影像量测（2026-12），误差约 1.5 米；外观：校园全景与航拍照片；西侧窗洞与高度为近似' },
  '学院实验楼': { d: '位于校园西北角，东临明湖，北依药用植物园西区，因两翼平面呈“A”形，常被称作“双 A 楼”。由美国 HDR 公司方案设计、南京大学建筑设计研究院完成施工图；建筑面积约 36991 平方米，地上 5 层、地下 1 层。东侧科研办公室呈弧形面向明湖，白色水平遮阳带与玻璃幕墙层层叠退；中庭有螺旋原木雕塑与竖琴形天窗。二期大楼于 2021 年 2 月通过竣工验收。', s: '搜狐《匠心独具｜探秘中国药科大学江宁校区学院实验楼》；学校基建处“已建项目”；外观：学校官网航拍；平面、广场与水塘：卫星影像测量（2026-12，误差约 3 米），窗格、层高与屋顶设备为近似' },
  '文德苑': {d:'文德苑（G11）位于文思苑北侧。国际教育学院的公开资料使用“G11（文德苑）”这一楼名。2026年校方电梯采购资料列为7层7站、提升高度20米；提升高度是电梯行程。从卫星影像看，南侧是一栋折角的主楼，北侧和东侧由较矮的裙楼围出内院。裙楼层数、立面颜色和窗户没有照片可依，均为近似。',s:'名称与楼号：国际教育学院公开资料（2023-06-20）；轮廓：卫星影像量测（2026-12）。研究生公寓四期与G11不是同一项目，四期交付照片不作为此楼外观依据。',links:[{title:'国际教育学院：G11（文德苑）',url:'https://gjc.cpu.edu.cn/79/59/c317a96601/page.htm'},{title:'OSM：文德苑',url:'https://www.openstreetmap.org/way/553917100'},{title:'学校2024建设检查：四期建设与G11修缮',url:'https://www.cpu.edu.cn/_t858/30/f7/c9617a209143/page.htm'},{title:'2026电梯采购资料（印刷第31页）',url:'https://cgzx.cpu.edu.cn/cms/contentwh/download.htm?attachmentid=2db5d59a73c94612be63edef668d4280'}],nameConfirmed:true},
  '一食堂': { d: '学生第一食堂，位于学生公寓区西侧，楼内西端有一个带椭圆花坛的小天井。场景按四层、深灰面砖墙面近似表示。', s: '名称与位置：OpenStreetMap；轮廓、天井与屋面：卫星影像（2026-12）；层数和外墙没有照片可依，为近似' },
  '二食堂': { d: '学生第二食堂，位于大学生活动中心工地西侧。浅色屋面南端有一条长天窗，东侧通道上方是混凝土花架；场景按四层、深灰面砖墙面近似表示。', s: '名称与位置：OpenStreetMap；屋面与东侧：基建后勤处航拍附图（2026-07）与卫星影像；层数和外墙没有照片可依，为近似' },
  '体育馆': { d: '校园南部的综合体育馆，由东西两片拱形金属屋面拼成，西侧较高，东侧较低，屋面有成排的竖肋。东侧底部是横向百叶，开着两个带斜面雨棚的门；北端是上浅下深的玻璃幕墙。馆前是铺装广场和两片草坪。', s: '屋面轮廓与场地：卫星影像量测（2026-12）；外观：实景照片；西侧和南侧没有照片，高度为近似值' },
  '体育场': { d: '田径场内为足球场，蓝色跑道及南北半圆区环绕草坪。西侧看台外沿弯曲、两端收窄，白色顶棚分为连续拱形单元，中央为红色座席和主席台，两旁依次是蓝、黄、绿三色座席，主席台顶上写着“精业济群”。六片网球场位于田径场北侧，东北侧还有排球场、篮球场与另一片足球场。', s: '位置：OpenStreetMap；地面及看台轮廓：卫星影像量测（2026-12）；看台外观：2023、2025、2026 年学校活动照片，背面没有照片，按端头样式推测。影像中可辨识15段顶棚；高度、座席排数、柱网及隐藏结构为近似重建，未完成现状测绘核验。' },
  '游泳馆': { d: '由原室外游泳池改扩建为室内恒温游泳馆，2026 年 7 月 1 日正式开馆。项目公告载明地上 2 层、地下 1 层，建筑高度 14.80 米。馆内的海鲸天悦运动健身中心于 2026 年 9 月 18 日开馆。北面和西面按学校航拍照片重建，轮廓取自卫星影像；南面和东面没有照片，为近似。', s: '学校新闻、基建后勤处项目公告、教育发展基金会；核对日期：2026-10-23。建筑高度为项目公告值，非竣工实测；模型占地不等于项目总建筑面积。', links: NATATORIUM.sources },
  '药用植物园温室': { d: '药用植物园东区的展示温室，园内栽培多种药用植物，是药大最有特色的校园景观之一。', s: '位置：OpenStreetMap；平面与屋顶分段：2026 年 12 月核对的卫星影像，高度为估算；简介：去哪儿网游记' },
  '实训楼': { d: '位于明湖东岸、药用植物园南侧，设有工学院实验室。校方2026年开放周通知列出了楼内的制药工程、生物医学工程和食品科学实验室。当前外形与层高为近似模型，楼体分区和具体入口仍待核对。', s: '用途：工学院2026-06-04通知。轮廓：OSM way 553656876，北侧步道：way 553656864，均为2021-08-06版本；2026-10-23重新查询核对。外墙位置与屋顶分区按2026-12卫星影像量取，误差约2–3米，高度为估算。', links:[{title:'工学院：2026年科研实验室开放周',url:'https://gxy.cpu.edu.cn/ad/57/c12276a240983/page.htm'},{title:'OSM：实训楼轮廓',url:'https://www.openstreetmap.org/way/553656876'},{title:'OSM：北侧步道',url:'https://www.openstreetmap.org/way/553656864'}], nameConfirmed:true },
  '综合研发楼': { d: '位于实训楼南侧，沿精业路布置的科研楼。西段是长条主楼，东端几段较矮的楼围出一个小内院。', s: '位置：OpenStreetMap；轮廓与屋顶：卫星影像（2026-12），各段高度为估算' },
};
const TEACH_DESC = '教学楼 A–E（求知、求实、求真、求新、求同）沿镜湖东侧一字排开，是公共课与考试的主要场所，也是全国硕士研究生招生考试中国药科大学考点的考场所在地。居中的求真楼面朝校内河道，白色柱廊前立着雕像，路边摆着一排红色花箱；求实楼与求新楼临河一端各有两座白顶楼梯塔，几层敞开的连廊把它们和求真楼连在一起。求知、求实、求新、求同四栋中间各有一段横楼，围出前后两个内院。外墙是灰色面砖。';
const LAB_DESC = '学院科研楼，深灰色面砖墙面，一排排深色窗之间立着白色短柱，两端山墙正中各有一道竖向窗缝。', RIVER_LAB_DESC = '沿校内河道西岸排列的学院科研楼，深灰色面砖墙面，一排排深色窗之间立着白色短柱，两端山墙正中各有一道竖向窗缝。';
const DORM_DESC = '学生公寓按“文”字组团命名：文萃、文轩、文菁、文澜、文枢、文昌、文思、文德等苑。文萃、文轩、文菁、文澜是灰褐面砖配白色阳台框，文枢、文昌的山墙是陶土色面砖，文思苑为灰褐砖墙。没有拍到的立面和层数为近似。';

const stage = $('#stage');
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, QP.pr));
renderer.setSize(stage.clientWidth, stage.clientHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.6;
renderer.shadowMap.enabled = QUALITY !== 'low';
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
stage.appendChild(renderer.domElement);
const labelRenderer = new CSS2DRenderer();
labelRenderer.setSize(stage.clientWidth, stage.clientHeight);
labelRenderer.domElement.className = 'labels';
stage.appendChild(labelRenderer.domElement);
const MAXANI = renderer.capabilities.getMaxAnisotropy();

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xc8d4dc, 0.00016);
const camera = new THREE.PerspectiveCamera(50, stage.clientWidth / stage.clientHeight, 1.5, 26000);
camera.layers.enable(1);
camera.position.set(-760, 520, 820);
class EarthControls extends THREE.EventDispatcher {
  constructor(cam, dom) {
    super();
    Object.assign(this, { camera: cam, dom, target: new THREE.Vector3(), enabled: true, active: false, minDistance: 4, maxDistance: 1800, minPolarAngle: 0.0005, maxPolarAngle: 1.45 });
    this.offset = new THREE.Vector3(0, 1, 1); this.lift = 0; this.last = new THREE.Vector3(1e9, 0, 0);
    this.vel = new THREE.Vector3(); this.spinVel = 0; this.zoomQ = 0; this.anchor = new THREE.Vector3(); this.anchorAt = { t: 0, x: 0, y: 0 };
    this.pts = new Map(); this.drag = null; this.hist = []; this.sph = new THREE.Spherical();
    this.rc = new THREE.Raycaster(); this.nd = new THREE.Vector2();
    dom.style.touchAction = 'none';
    dom.addEventListener('pointerdown', (e) => this.down(e));
    dom.addEventListener('pointermove', (e) => this.move(e));
    dom.addEventListener('pointerup', (e) => this.up(e));
    dom.addEventListener('pointercancel', (e) => this.up(e));
    dom.addEventListener('lostpointercapture', (e) => this.up(e));
    dom.addEventListener('wheel', (e) => this.wheel(e), { passive: false });
    dom.addEventListener('keydown', (e) => this.key(e));
  }
  ray(x, y) { const r = this.dom.getBoundingClientRect(); this.nd.set((x - r.left) / r.width * 2 - 1, -(y - r.top) / r.height * 2 + 1); this.rc.setFromCamera(this.nd, this.camera); return this.rc.ray; }
  plane(x, y, h) { const ray = this.ray(x, y); if (ray.direction.y > -1e-4) return null; const t = (h - ray.origin.y) / ray.direction.y; return t > 0 && t < 9000 ? ray.at(t, new THREE.Vector3()) : null; }
  pick(x, y) {
    const ray = this.ray(x, y), g = this.plane(x, y, 0), L = g ? g.distanceTo(ray.origin) : 4000, step = Math.max(1.2, L / 700), p = new THREE.Vector3();
    for (let t = 0; t < L; t += step) {
      ray.at(t, p); if (p.y > 140) continue;
      for (const k of BGRID.at(p.x, p.z)) { const b = BLD[k]; if (p.y <= b.h && p.x >= b.bb[0] && p.x <= b.bb[2] && p.z >= b.bb[1] && p.z <= b.bb[3] && (b.parts || [b.p]).some((q) => pip(p.x, p.z, q))) return ray.at(Math.max(0, t - step / 2), new THREE.Vector3()); }
    }
    return g || ray.at(Math.min(L, 2500), new THREE.Vector3());
  }
  dist() { return this.offset.length(); }
  begin() { if (!this.active) { this.active = true; this.dispatchEvent({ type: 'start' }); } }
  finish() { if (this.active && !this.pts.size) { this.active = false; this.dispatchEvent({ type: 'end' }); } }
  write() {
    const c = this.camera;
    c.position.copy(this.target).add(this.offset); c.position.y += this.lift;
    c.lookAt(this.target); c.updateMatrixWorld(); this.last.copy(c.position);
  }
  resync() { if (this.camera.position.distanceToSquared(this.last) > 1e-6) { this.offset.copy(this.camera.position).sub(this.target); this.lift = 0; this.last.copy(this.camera.position); } }
  rotate(da, dp, pivot) {
    this.sph.setFromVector3(this.offset); this.sph.theta += da; this.sph.phi = clamp(this.sph.phi + dp, this.minPolarAngle, this.maxPolarAngle); this.offset.setFromSpherical(this.sph);
    if (pivot && da) { const v = this.target.clone().sub(pivot).applyAxisAngle(_Y, da); this.target.copy(pivot).add(v); }
  }
  zoomAbout(A, k) {
    const d = this.dist(); k = clamp(k, this.minDistance / d, this.maxDistance / d);
    this.target.sub(A).multiplyScalar(k).add(A); this.offset.multiplyScalar(k);
  }
  down(e) {
    if (!this.enabled) return;
    if (e.button === 1) e.preventDefault();
    this.resync(); try { this.dom.setPointerCapture(e.pointerId); } catch (_) { }
    this.pts.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button, m: e.ctrlKey || e.metaKey || e.shiftKey || e.altKey });
    this.vel.set(0, 0, 0); this.spinVel = 0; this.zoomQ = 0; this.begin(); this.start();
  }
  start() {
    const P = [...this.pts.values()];
    if (P.length >= 2) {
      const [a, b] = P, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, G = this.pick(mx, my);
      this.drag = { type: 'multi', mx, my, dist: Math.hypot(b.x - a.x, b.y - a.y), ang: Math.atan2(b.y - a.y, b.x - a.x), G, h: clamp(G.y, 0, 80), mode: null, acc: 0 };
    } else if (P.length === 1) {
      const a = P[0];
      if (a.b === 1 || a.b === 2 || a.m) this.drag = { type: 'rotate', x: a.x, y: a.y };
      else { const G = this.pick(a.x, a.y); this.drag = { type: 'pan', G, h: clamp(G.y, 0, 80) }; }
    } else this.drag = null;
    this.hist = [];
  }
  panTo(G, h, x, y) {
    const P = this.plane(x, y, h); if (!P) return;
    const d = G.clone().sub(P); d.y = 0; const lim = Math.max(30, this.dist() * 0.7); if (d.length() > lim) d.setLength(lim);
    this.target.add(d); this.hist.push({ t: performance.now(), d }); if (this.hist.length > 12) this.hist.shift();
  }
  move(e) {
    const q = this.pts.get(e.pointerId); if (!q || !this.drag || !this.enabled) return;
    const px = q.x, py = q.y; q.x = e.clientX; q.y = e.clientY;
    const D = this.drag, r = this.dom.getBoundingClientRect();
    if (D.type === 'pan') this.panTo(D.G, D.h, q.x, q.y);
    else if (D.type === 'rotate') {
      const da = -(q.x - px) / r.width * Math.PI * 0.85, dp = -(q.y - py) / r.height * Math.PI * 0.55;
      this.rotate(da, dp); this.spinVel = this.spinVel * 0.5 + da / Math.max(1e-3, (e.timeStamp - (D.t || e.timeStamp - 16)) / 1000) * 0.5; D.t = e.timeStamp;
    } else if (D.type === 'multi') {
      const [a, b] = [...this.pts.values()], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, dist = Math.hypot(b.x - a.x, b.y - a.y), ang = Math.atan2(b.y - a.y, b.x - a.x);
      const dmy = my - D.my, dmx = mx - D.mx, dd = dist - D.dist; let da = ang - D.ang; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
      if (!D.mode) {
        D.acc += Math.abs(dmy) + Math.abs(dmx) + Math.abs(dd) + Math.abs(da) * dist * 0.5;
        if (D.acc > 10) D.mode = Math.abs(dmy) > 2 * Math.abs(dmx) && Math.abs(dd) < Math.abs(dmy) * 0.5 && Math.abs(da) * dist < Math.abs(dmy) && Math.abs(Math.sin(ang)) < 0.6 ? 'tilt' : 'pinch';
      }
      if (D.mode === 'tilt') this.rotate(0, -dmy / r.height * Math.PI * 0.6);
      else if (D.mode === 'pinch') {
        if (dist > 1) this.zoomAbout(D.G, D.dist / dist);
        this.rotate(da, 0, D.G);
        this.write(); this.panTo(D.G, D.h, mx, my);
      }
      Object.assign(D, { mx, my, dist, ang });
    }
    this.write(); this.dispatchEvent({ type: 'change' });
  }
  up(e) {
    if (!this.pts.has(e.pointerId)) return;
    this.pts.delete(e.pointerId);
    if (this.drag && this.drag.type === 'pan' && !this.pts.size) {
      const now = performance.now(), recent = this.hist.filter((h) => now - h.t < 110), last = recent[recent.length - 1];
      if (recent.length >= 3 && now - last.t < 45) { const sum = recent.reduce((v, h) => v.add(h.d), new THREE.Vector3()), span = Math.max(50, last.t - recent[0].t + 16); this.vel.copy(sum).multiplyScalar(1000 / span); this.vel.multiplyScalar(0.6); if (this.vel.length() > this.dist() * 0.6) this.vel.setLength(this.dist() * 0.6); }
    }
    if (this.drag && this.drag.type === 'rotate' && e.timeStamp - (this.drag.t || 0) > 80) this.spinVel = 0;
    this.start(); this.finish();
  }
  wheel(e) {
    if (!this.enabled) return;
    e.preventDefault(); this.resync();
    let dy = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1); dy = clamp(dy, -250, 250);
    const now = performance.now();
    if (now - this.anchorAt.t > 220 || Math.hypot(e.clientX - this.anchorAt.x, e.clientY - this.anchorAt.y) > 6) { this.anchor.copy(this.pick(e.clientX, e.clientY)); this.anchorAt = { t: now, x: e.clientX, y: e.clientY }; }
    else this.anchorAt.t = now;
    this.zoomQ += dy * (e.ctrlKey ? 0.004 : 0.0011); this.vel.set(0, 0, 0); this.spinVel = 0;
    this.dispatchEvent({ type: 'start' });
  }
  key(e) {
    if (!this.enabled) return;
    const fw = new THREE.Vector3(-this.offset.x, 0, -this.offset.z).normalize(), rt = new THREE.Vector3(-fw.z, 0, fw.x), s2 = this.dist() * 0.08;
    const m = { ArrowUp: [fw, s2], ArrowDown: [fw, -s2], ArrowLeft: [rt, -s2], ArrowRight: [rt, s2] }[e.code];
    if (m) { this.resync(); this.vel.addScaledVector(m[0], m[1] * 4); e.preventDefault(); this.dispatchEvent({ type: 'start' }); }
    else if (e.key === '+' || e.key === '=' || e.key === '-') { this.resync(); this.anchor.copy(this.target); this.zoomQ += e.key === '-' ? 0.35 : -0.35; this.dispatchEvent({ type: 'start' }); }
  }
  update(dt) {
    if (!this.enabled) return;
    dt = Math.min(dt || 0.016, 0.05); this.resync();
    if (!this.drag) {
      if (this.vel.lengthSq() > 1e-3) { this.target.addScaledVector(this.vel, dt); this.vel.multiplyScalar(Math.exp(-dt * 6)); } else this.vel.set(0, 0, 0);
      if (Math.abs(this.spinVel) > 1e-3) { this.rotate(this.spinVel * dt * 0.5, 0); this.spinVel *= Math.exp(-dt * 7); } else this.spinVel = 0;
    }
    if (Math.abs(this.zoomQ) > 1e-4) { const st = this.zoomQ * (1 - Math.exp(-dt * 11)); this.zoomQ -= st; this.zoomAbout(this.anchor, Math.exp(st)); } else this.zoomQ = 0;
    this.sph.setFromVector3(this.offset); this.sph.phi = clamp(this.sph.phi, this.minPolarAngle, this.maxPolarAngle); this.sph.radius = clamp(this.sph.radius, this.minDistance, this.maxDistance); this.offset.setFromSpherical(this.sph);
    const t = this.target; t.x = clamp(t.x, -700, 870); t.z = clamp(t.z, -1060, 845); t.y = clamp(t.y, 0, 60);
    const bx = t.x + this.offset.x, by = t.y + this.offset.y, bz = t.z + this.offset.z, want = Math.max(0, camFloor(bx, bz) - by);
    this.lift += (want - this.lift) * Math.min(1, dt * (want > this.lift ? 16 : 3.5));
    this.write();
  }
}
const controls = new EarthControls(camera, renderer.domElement);
controls.target.set(-120, 0, -150);
renderer.domElement.tabIndex = 0;
renderer.domElement.setAttribute('aria-label', '三维校园地图：拖动平移，右键或 Ctrl 加拖动旋转与倾斜，滚轮缩放，方向键平移');
for (const ev of ['contextmenu', 'selectstart', 'dragstart']) on(root, ev, (e) => { if (!e.target.closest?.('input, textarea')) e.preventDefault(); });
for (const ev of ['gesturestart', 'gesturechange']) on(root, ev, (e) => e.preventDefault());
on(root, 'touchstart', (e) => { if (e.touches.length > 1 && !e.target.closest?.('canvas')) e.preventDefault(); }, { passive: false });
controls.addEventListener('start', () => { camera.userData.reviewLock = false; tween = null; spin = null; if (mode === 'tour') setMode('orbit'); });
renderer.domElement.addEventListener('keydown', () => { spin = null; });

const sunLight = new THREE.DirectionalLight(0xffffff, 3);
sunLight.castShadow = renderer.shadowMap.enabled;
sunLight.shadow.mapSize.set(QP.shadow, QP.shadow);
sunLight.shadow.bias = -0.00025; sunLight.shadow.normalBias = 0.6;
sunLight.shadow.camera.layers.enable(1); sunLight.shadow.camera.layers.enable(2);
scene.add(sunLight, sunLight.target);
const hemi = new THREE.HemisphereLight(0xbcd3ea, 0x5d5a48, 1.0);
scene.add(hemi);

const uTime = { value: 0 };
const NIGHT_MATS = [];
const NO_AO = [], AO_NEAR = []; // left out of the ambient-occlusion pass: always, and when seen from high above
let composer = null, gtaoPass = null, bloomPass = null, gradePass = null;
const viewPR = Math.min(devicePixelRatio || 1, QP.pr);
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uSat: { value: 1.08 }, uCon: { value: 1.06 }, uVig: { value: 0.1 }, uLift: { value: new THREE.Vector3(0.006, 0.008, 0.012) }, uGain: { value: new THREE.Vector3(1.0, 1.0, 1.0) }, uGrain: { value: 0.002 }, uT: { value: 0 }, uTexel: { value: new THREE.Vector2(1 / 1600, 1 / 900) }, uSharp: { value: 0.7 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uSat, uCon, uVig, uGrain, uT, uSharp; uniform vec2 uTexel; uniform vec3 uLift, uGain; varying vec2 vUv;
    float hh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uT) * 43758.5453); }
    vec3 outp(vec3 c){
      #ifdef TONE_MAPPING
      c = toneMapping(c);
      #endif
      return linearToOutputTexel(vec4(c, 1.0)).rgb;
    }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv); vec3 col = outp(c.rgb);
      vec3 sn = outp(texture2D(tDiffuse, vUv + vec2(0.0, uTexel.y)).rgb), ss = outp(texture2D(tDiffuse, vUv - vec2(0.0, uTexel.y)).rgb);
      vec3 se = outp(texture2D(tDiffuse, vUv + vec2(uTexel.x, 0.0)).rgb), sw = outp(texture2D(tDiffuse, vUv - vec2(uTexel.x, 0.0)).rgb);
      vec3 mn = min(min(min(sn, ss), min(se, sw)), col), mx = max(max(max(sn, ss), max(se, sw)), col);
      vec3 wgt = sqrt(clamp(min(mn, 1.0 - mx) / max(mx, vec3(1e-4)), 0.0, 1.0)) * (-1.0 / mix(8.0, 5.0, uSharp));
      col = clamp((col + (sn + ss + se + sw) * wgt) / (1.0 + 4.0 * wgt), 0.0, 1.0);
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, uSat);
      col = mix(col, (col - 0.5) * uCon + 0.5, smoothstep(0.0, 0.3, col)); // the contrast must not swallow the deep shade
      col = col * uGain + uLift * (1.0 - col);
      vec2 d = vUv - 0.5; col *= 1.0 - uVig * smoothstep(0.18, 0.75, dot(d, d) * 2.0);
      col += (hh(vUv * 1000.0) - 0.5) * uGrain;
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), c.a);
    }`,
};
const CopyShader = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tDiffuse, vUv); }',
};
// Only the scene needs multisampling. The full-screen passes after it used to draw into 4x MSAA half-float targets
// and resolve them again, costing about as much GPU time as the campus itself. Now the scene alone renders with MSAA
// and is resolved once into a plain target, the AO is multiplied into that frame in place, and tone mapping + sRGB
// output happen inside the grade pass instead of a pass of their own. The picture is the same.
function initComposer() {
  const w = stage.clientWidth, h = stage.clientHeight;
  const rt = new THREE.WebGLRenderTarget(w * viewPR, h * viewPR, { type: THREE.HalfFloatType });
  composer = new EffectComposer(renderer, rt);
  const msaa = new THREE.WebGLRenderTarget(w * viewPR, h * viewPR, { type: THREE.HalfFloatType, samples: QUALITY === 'low' ? 2 : 4 });
  const scenePass = new RenderPass(scene, camera), resolve = new ShaderPass(CopyShader), drawScene = scenePass.render.bind(scenePass);
  scenePass.render = (r, write, read, ...a) => { drawScene(r, write, msaa, ...a); resolve.render(r, read, msaa); };
  scenePass.setSize = (w2, h2) => msaa.setSize(w2, h2);
  composer.addPass(scenePass);
  if (QUALITY !== 'low') {
    gtaoPass = new GTAOPass(scene, camera, w, h);
    gtaoPass.updateGtaoMaterial({ radius: 4.5, distanceExponent: 1.5, thickness: 2.5, scale: 1.25, samples: 8, distanceFallOff: 1.0, screenSpaceRadius: false });
    gtaoPass.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, rings: 2, samples: 8 });
    // occlusion is soft and low-frequency: work out normals, AO and denoise at half resolution, blend at full
    const sz0 = gtaoPass.setSize.bind(gtaoPass);
    gtaoPass.setSize = (w2, h2) => sz0(Math.max(1, Math.round(w2 / 2)), Math.max(1, Math.round(h2 / 2)));
    gtaoPass.blendIntensity = 0.72;
    // blend the AO straight into the frame instead of copying the frame first and blending onto the copy
    gtaoPass.needsSwap = false;
    const out0 = gtaoPass.renderPass.bind(gtaoPass);
    gtaoPass.renderPass = (r, mat, ...a) => { if (mat !== gtaoPass.copyMaterial) out0(r, mat, ...a); };
    const r0 = gtaoPass.render.bind(gtaoPass);
    gtaoPass.render = (r, write, read, ...a) => { const hid = []; for (const L of mode !== 'walk' && camera.position.y > 220 ? [NO_AO, AO_NEAR] : [NO_AO]) for (const o of L) if (o.visible) { o.visible = false; hid.push(o); } r0(r, read, read, ...a); for (const o of hid) o.visible = true; };
    composer.addPass(gtaoPass);
  }
  bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.14, 0.5, 0.96);
  composer.addPass(bloomPass);
  gradePass = new ShaderPass(GradeShader); composer.addPass(gradePass); gradePass.uniforms.uTexel.value.set(1 / (w * viewPR), 1 / (h * viewPR));
  composer.setPixelRatio(viewPR); composer.setSize(w, h);
}
function setViewSize(w, h, pr, style = true) {
  renderer.setPixelRatio(pr); renderer.setSize(w, h, style);
  if (composer) { composer.setPixelRatio(pr); composer.setSize(w, h); gradePass.uniforms.uTexel.value.set(1 / (w * pr), 1 / (h * pr)); }
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
const PERF = { lvl: 0, acc: 0, n: 0 };
function setPerf(l) {
  PERF.lvl = l;
  if (l >= 2 && sunLight.shadow.mapSize.x > 2048) { sunLight.shadow.map?.dispose(); sunLight.shadow.map = null; sunLight.shadow.mapSize.set(2048, 2048); }
  if (l >= 3 && waterObj && waterObj.visible) setWaterReflect(false);
}
function trackPerf(dt) {
  if (FILMING) return;
  PERF.acc += dt; PERF.n++;
  if (PERF.acc > 2.5) { const avg = PERF.acc / PERF.n; if (avg > (TOUCH || REDUCED_MOTION.matches ? 0.055 : 0.036) && PERF.lvl < 3) setPerf(PERF.lvl + 1); PERF.acc = 0; PERF.n = 0; }
}
let shadowStamp = 0, shadowDirty = true;
const SHADOW_AT = { x: 0, z: 0 };
renderer.info.autoReset = false;
function updateNear() {
  const n = mode === 'walk' ? 0.15 : clamp(camera.position.y * 0.006, 1, 5);
  if (Math.abs(camera.near - n) > 0.04) { camera.near = n; camera.updateProjectionMatrix(); }
}
function renderFrame() {
  renderer.info.reset();
  updateNear();
  const now = performance.now();
  // The map is redrawn on a timer for whatever moves (faster on foot and on the coaster), and at once when the sun or
  // its frame changes. The frame itself trails the view by one refresh at most, which only shifts its far edge.
  renderer.shadowMap.needsUpdate = FILMING || shadowDirty || now - shadowStamp > (COAST.on ? 32 : mode === 'walk' ? 64 : 120);
  if (renderer.shadowMap.needsUpdate) { shadowStamp = now; shadowDirty = false; SHADOW_AT.x = sunLight.target.position.x; SHADOW_AT.z = sunLight.target.position.z; }
  // one matrix pass per frame; the lake, normal and label renders used to repeat it
  scene.updateMatrixWorld(); scene.matrixWorldAutoUpdate = false;
  if (waterObj && waterObj.visible) {
    const due = renderer.shadowMap.needsUpdate; renderer.shadowMap.needsUpdate = false; // the lake's camera does not see every caster
    camera.updateMatrixWorld(); waterObj.userData.reflect(camera); renderer.shadowMap.needsUpdate = due;
  }
  if (composer) {
    gradePass.uniforms.uT.value = (gradePass.uniforms.uT.value + 0.37) % 10;
    bloomPass.enabled = NIGHT > 0.15;
    if (gtaoPass) gtaoPass.enabled = FILMING || PERF.lvl < 1;
    composer.render();
  } else renderer.render(scene, camera);
}

function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
// A canvas kept off the GPU, for masks that decide what stands where and for the ground. When graphics memory runs short
// Chrome drops shapes from accelerated canvases without an error: lawns turned grey and buildings stood on streets.
function cpuCanvas(w, h) { const c = mkCanvas(w, h); c.getContext('2d', { willReadFrequently: true }); return c; }
function canvasTex(c, srgb = true, rep = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = MAXANI; t.needsUpdate = true;
  return t;
}
function speckle(g, x, y, w, h, n, a) {
  for (let i = 0; i < n; i++) {
    const v = rand() * a; g.fillStyle = rand() < 0.5 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${v})`;
    g.fillRect(x + rand() * w, y + rand() * h, 1 + rand() * 2.5, 1 + rand() * 2.5);
  }
}
function valueNoise(N, cells, oct, seed) {
  const r = mulberry(seed), out = new Float32Array(N * N);
  let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++) {
    const C = cells << o, lat = new Float32Array(C * C); for (let i = 0; i < lat.length; i++) lat[i] = r();
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const fx = x / N * C, fy = y / N * C, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const a = lat[iy % C * C + ix % C], b = lat[iy % C * C + (ix + 1) % C], c = lat[(iy + 1) % C * C + ix % C], d = lat[(iy + 1) % C * C + (ix + 1) % C];
      out[y * N + x] += amp * lerp(lerp(a, b, sx), lerp(c, d, sx), sy);
    }
    tot += amp; amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}
function noiseCanvas(N, cells, oct, seed, lo = 0, hi = 255) {
  const v = valueNoise(N, cells, oct, seed), c = mkCanvas(N, N), g = c.getContext('2d'), im = g.createImageData(N, N);
  for (let i = 0; i < v.length; i++) { const k = lo + (hi - lo) * v[i]; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = k; im.data[i * 4 + 3] = 255; }
  g.putImageData(im, 0, 0); return c;
}

const tone = (hex, k) => '#' + [1, 3, 5].map((i) => clamp(Math.round(parseInt(hex.slice(i, i + 2), 16) * k), 0, 255).toString(16).padStart(2, '0')).join('');
// One pane: lighter towards the top where it mirrors the sky, no two quite alike, a blind half down in one of eight.
function glassRect(g, x, y, w, h, c1, c2) {
  const k = rr(0.94, 1.06), gr = g.createLinearGradient(x, y, x, y + h); gr.addColorStop(0, tone(c2, k)); gr.addColorStop(1, tone(c1, k));
  g.fillStyle = gr; g.fillRect(x, y, w, h);
  if (rand() < 0.125) { g.fillStyle = 'rgba(190,192,186,.3)'; g.fillRect(x, y, w, h * rr(0.24, 0.42)); }
}
function win(cx, x, y, w, h, o, lit) {
  const { g, m, e, hh } = cx, n = Math.max(1, o.mn || 1);
  if (o.frame) { g.fillStyle = o.frame; g.fillRect(x - o.fw, y - o.fw, w + o.fw * 2, h + o.fw * 2); hh.fillStyle = '#d0d0d0'; hh.fillRect(x - o.fw, y - o.fw, w + o.fw * 2, h + o.fw * 2); }
  for (let k = 0; k < n; k++) glassRect(g, x + w * k / n, y, w / n, h, o.c1 || '#2c3a45', o.c2 || '#506272');
  // the shadow of the lintel belongs in the colour only: as relief it bent every mullion head
  const sh = g.createLinearGradient(0, y, 0, y + 6); sh.addColorStop(0, 'rgba(0,0,0,.4)'); sh.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = sh; g.fillRect(x, y, w, Math.min(h, 6));
  hh.fillStyle = '#3a3a3a'; hh.fillRect(x, y, w, h);
  m.fillStyle = 'rgb(0,92,40)'; m.fillRect(x, y, w, h);
  // Every room that can be lit is drawn lit; facadeLook() decides which groups of bays have their light on.
  if (lit) for (let k = 0; k < n; k++) {
    const b = rr(0.72, 1) * (rand() < 0.12 ? 0.6 : 1), gr = e.createLinearGradient(0, y, 0, y + h), v = (t) => { const q = Math.round(255 * b * t); return `rgb(${q},${q},${q})`; };
    gr.addColorStop(0, v(1)); gr.addColorStop(1, v(0.62)); e.fillStyle = gr; e.fillRect(x + w * k / n, y, w / n, h);
  }
  const bar = (bx, by, bw, bh) => { for (const [q, c] of [[g, o.mull], [hh, '#484848'], [e, '#000']]) { q.fillStyle = c; q.fillRect(bx, by, bw, bh); } };
  if (o.mull) { for (let k = 1; k < n; k++) bar(x + w * k / n - 1, y, 2, h); if (o.tr) bar(x, y + h * o.tr, w, 2); }
}
// Base colour of a facade. Bricks are too small for this canvas (6 cm to the pixel) and come from brickTex(); `tile`
// draws the joints of large stone or metal panels. The wall itself stays flat, only openings are set back.
function wall(g, col, tile, n = 1800) {
  g.fillStyle = col; g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < n; i++) { g.fillStyle = rand() < 0.5 ? 'rgba(255,255,255,.03)' : 'rgba(0,0,0,.03)'; g.fillRect(rand() * 512, rand() * 256, 1, 1); }
  if (tile >= 24) {
    g.fillStyle = 'rgba(0,0,0,.09)';
    for (let y = 0; y < 256; y += tile) g.fillRect(0, y, 512, 1);
    for (let y = 0; y < 256; y += tile) for (let x = ((y / tile) % 2) * tile; x < 512; x += tile * 2) g.fillRect(x, y, 1, tile);
  }
}
function heightToNormal(hc, k) {
  const w = hc.width, h = hc.height, src = hc.getContext('2d').getImageData(0, 0, w, h).data, oc = mkCanvas(w, h), og = oc.getContext('2d'), out = og.createImageData(w, h), d = out.data;
  const f = k / 255;
  for (let y = 0; y < h; y++) {
    const row = y * w, up = (y ? y - 1 : h - 1) * w, down = (y < h - 1 ? y + 1 : 0) * w;
    for (let x = 0; x < w; x++) {
      const i = (row + x) * 4, nx = (src[(row + (x ? x - 1 : w - 1)) * 4] - src[(row + (x < w - 1 ? x + 1 : 0)) * 4]) * f, ny = (src[(down + x) * 4] - src[(up + x) * 4]) * f;
      const l = 127.5 / Math.sqrt(nx * nx + ny * ny + 1);
      d[i] = nx * l + 127.5; d[i + 1] = ny * l + 127.5; d[i + 2] = l + 127.5; d[i + 3] = 255;
    }
  }
  og.putImageData(out, 0, 0); return oc;
}
function drawFacade(name, cx) {
  const { g, hh } = cx, L = FAC[name].lit;
  const cell = (fn) => { for (let f = 0; f < 4; f++) for (let b = 0; b < 8; b++) fn(b * 64, f * 64, b, f); };
  switch (name) {
    case 'ribbonGlass': wall(g, '#45575b', 0, 180); cell((x, y) => { win(cx, x + 1, y + 1, 62, 62, { c1: '#33474c', c2: '#72878c', mull: '#9daeb1', mn: 1, tr: 0.72 }, L); }); break;
    // the two 学院实验楼 walls: white panels with narrow windows shifted from floor to floor, and glass behind white fins
    case 'slot': wall(g, '#eceeec', 0, 700); cell((x, y, b, f) => { const o = f % 2 ? 6 : 34; g.fillStyle = 'rgba(0,0,0,.1)'; g.fillRect(x, y + 62, 64, 2); g.fillRect(x, y, 1, 64); g.fillStyle = '#b9bfc2'; g.fillRect(x + (o + 24) % 64, y + 8, 7, 48); win(cx, x + o, y + 8, 23, 48, { c1: '#2b3a46', c2: '#5f7484', mull: '#cfd4d6', mn: 1, tr: 0.7 }, L); }); break;
    case 'fins': wall(g, '#4d636c', 0, 200); cell((x, y) => { win(cx, x + 6, y + 6, 58, 58, { c1: '#334b56', c2: '#7793a0', mull: '#9fb0b6', mn: 1, tr: 0.55 }, L); g.fillStyle = '#c3cbcd'; g.fillRect(x, y, 64, 6); g.fillStyle = '#eef0ee'; g.fillRect(x, y, 7, 64); cx.hh.fillStyle = '#ffffff'; cx.hh.fillRect(x, y, 7, 64); }); break;
    case 'lab': wall(g, '#8b8e91', 16); cell((x, y) => { g.fillStyle = '#e3e1dc'; g.fillRect(x, y + 56, 64, 8); cx.hh.fillStyle = '#f0f0f0'; cx.hh.fillRect(x, y + 56, 64, 8); win(cx, x + 4, y + 12, 56, 36, { c1: '#26333d', c2: '#4c5e6c', mull: '#9da2a6', mn: 3 }, L); }); break;
    case 'teach': wall(g, '#858789', 8, 2400); cell((x, y) => { win(cx, x + 10, y + 12, 44, 34, { c1: '#334a59', c2: '#718697', mull: '#deded6', mn: 3, fw: 2, frame: '#c9cbc7' }, L); g.fillStyle = '#aaaead'; g.fillRect(x, y + 58, 64, 2); hh.fillStyle = '#d0d0d0'; hh.fillRect(x, y + 58, 64, 2); }); break;
    case 'library': wall(g, '#6f7378', 32); cell((x, y) => { g.fillStyle = '#e8e7e2'; g.fillRect(x, y + 54, 64, 10); hh.fillStyle = '#d0d0d0'; hh.fillRect(x, y + 54, 64, 10); win(cx, x + 1, y + 12, 62, 34, { c1: '#26333e', c2: '#4a5d6c', mull: '#c9ccce', mn: 3 }, L); }); break;
    case 'admin': wall(g, '#b7b9b8', 32, 1200); cell((x, y) => { g.fillStyle = '#efefeb'; g.fillRect(x, y, 8, 64); win(cx, x + 18, y + 8, 38, 46, { c1: '#283442', c2: '#4b5c6e', mull: '#a9b0b6', mn: 2, tr: 0.7 }, L); }); break;
    case 'dorm': wall(g, '#5e6266', 8); cell((x, y, b) => { win(cx, x + 18, y + 14, 28, 32, { frame: '#e8e8e4', fw: 4, c1: '#2b333b', c2: '#56636e', mull: '#e8e8e4', mn: 2 }, L); if (b % 2 === 0) { g.fillStyle = '#e6e6e2'; g.fillRect(x + 20, y + 52, 24, 9); hh.fillStyle = '#d0d0d0'; hh.fillRect(x + 20, y + 52, 24, 9); g.fillStyle = '#c9c9c4'; for (let k = 0; k < 4; k++) g.fillRect(x + 22 + k * 6, y + 54, 3, 5); } }); break;
    case 'dormStripe': wall(g, '#27394f', 0, 900); cell((x, y) => { g.fillStyle = '#edeeea'; g.fillRect(x, y, 64, 24); speckle(g, x, y, 64, 24, 30, 0.05); win(cx, x + 7, y + 31, 50, 26, { c1: '#3f5469', c2: '#7d95ab', mull: '#dfe3e6', mn: 3 }, L); }); break;
    case 'canteen': {
      wall(g, '#65686b', 0, 900);
      cell((x, y) => { win(cx, x + 22, y + 6, 20, 42, { frame: '#9a9c9e', fw: 1, c1: '#262c31', c2: '#4a535a' }, L); g.fillStyle = '#efefea'; g.fillRect(x + 22, y + 50, 20, 12); hh.fillStyle = '#d0d0d0'; hh.fillRect(x + 22, y + 50, 20, 12); });
      break;
    }
    case 'labw': wall(g, '#f0f1ee', 0, 600); cell((x, y) => { g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(x, y + 14, 64, 2); win(cx, x, y + 16, 64, 48, { c1: '#33414c', c2: '#5d6d79', mull: '#b8bdc1', mn: 2 }, L); g.fillStyle = '#f0f1ee'; g.fillRect(x, y, 64, 14); }); break;
    case 'whiteGreen': wall(g, '#eff0ec', 0, 600); cell((x, y) => { win(cx, x, y + 16, 64, 48, { c1: '#2d5852', c2: '#5d8b83', mull: '#d4d9d8', mn: 2 }, L); g.fillStyle = '#eff0ec'; g.fillRect(x, y, 64, 15); }); break;
    case 'glass': wall(g, '#5b7a83', 0, 300); cell((x, y) => { win(cx, x, y, 64, 64, { c1: '#3f5f68', c2: '#87a5ad', mull: '#d4d9db', mn: 2, tr: 0.62 }, L); g.fillStyle = '#d4d9db'; g.fillRect(x, y, 64, 2); g.fillRect(x, y, 2, 64); }); break;
    case 'glassGrey': wall(g, '#e5e6e3', 0, 400); cell((x, y) => { win(cx, x + 2, y + 8, 60, 54, { c1: '#353f48', c2: '#6c7883', mull: '#c3c8cb', mn: 3 }, L); }); break;
    case 'plain': wall(g, '#c3beb3', 0); cell((x, y) => win(cx, x + 18, y + 14, 28, 32, { frame: '#ebe9e3', fw: 2, c1: '#36404a', c2: '#5d6a74', mull: '#ebe9e3', mn: 2 }, L)); break;
    case 'beigeBand': wall(g, '#b6977a', 0, 900); cell((x, y) => { g.fillStyle = '#ddcdb0'; g.fillRect(x, y, 64, 20); hh.fillStyle = '#d0d0d0'; hh.fillRect(x, y, 64, 20); win(cx, x + 6, y + 27, 52, 30, { c1: '#3a4651', c2: '#6f7f8c', mull: '#e6e0d4', mn: 3 }, L); }); break;
    // Legacy graduate-apartment facade palette; not evidence for G11 identity or appearance.
    case 'wende': case 'wendeSolid': wall(g, '#4a403a', 0, 900); cell((x, y, b) => {
      g.fillStyle = '#d6c4a2'; g.fillRect(x, y, 64, 21); speckle(g, x, y, 64, 21, 24, 0.04); cx.hh.fillStyle = '#c4c4c4'; cx.hh.fillRect(x, y, 64, 21);
      g.fillStyle = '#342c27'; g.fillRect(x, y + 21, 64, 2);
      if (name === 'wendeSolid') return;
      const louver = b % 4 === 1, timber = b % 4 === 3, ww = louver || timber ? 38 : 56;
      win(cx, x + 4, y + 30, ww, 27, { c1: '#2d3a40', c2: '#677b84', mull: '#60767b', mn: louver || timber ? 2 : 3 }, L);
      if (louver) { g.fillStyle = '#e4e4e0'; g.fillRect(x + 46, y + 27, 14, 33); g.fillStyle = 'rgba(0,0,0,.2)'; for (let k = 2; k < 33; k += 3) g.fillRect(x + 46, y + 27 + k, 14, 1); }
      if (timber) { g.fillStyle = '#7b5844'; g.fillRect(x + 46, y + 28, 14, 31); g.fillStyle = 'rgba(0,0,0,.22)'; for (let k = 1; k < 14; k += 2) g.fillRect(x + 46 + k, y + 28, 1, 31); }
    }); break;
    case 'wendePodium': wall(g, '#d6c4a2', 0, 600); cell((x, y) => { g.fillStyle = '#4a403a'; g.fillRect(x, y + 11, 64, 9); win(cx, x + 7, y + 23, 57, 41, { c1: '#2b3c41', c2: '#5e7780', mull: '#2e4749', mn: 3, tr: 0.72 }, L); g.fillStyle = '#3d3530'; g.fillRect(x, y + 20, 7, 44); }); break;
    case 'podium': wall(g, '#eeeeea', 0, 300); cell((x, y) => { win(cx, x + 11, y + 2, 53, 62, { c1: '#2e3d48', c2: '#5c7080', mull: '#dfe2e3', mn: 3, tr: 0.75 }, L); g.fillStyle = '#f2f2ee'; g.fillRect(x, y, 11, 64); }); break;
    case 'shed': g.fillStyle = '#b7bbbe'; g.fillRect(0, 0, 512, 256); for (let x = 0; x < 512; x += 8) { g.fillStyle = 'rgba(0,0,0,.1)'; g.fillRect(x, 0, 2, 256); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x + 3, 0, 1, 256); } cell((x, y, b, f) => { if (f % 2 === 0 && b % 2 === 0) win(cx, x + 6, y + 4, 52, 10, { c1: '#3a4651', c2: '#6f7f8c' }, L); }); break;
    case 'city': wall(g, '#d9d4ca', 0); cell((x, y) => { win(cx, x + 12, y + 16, 40, 28, { c1: '#3a4651', c2: '#6f7f8c', mull: '#f0eee8', mn: 3 }, L); g.fillStyle = '#f2f0ea'; g.fillRect(x, y + 46, 64, 6); }); break;
    case 'cityB': wall(g, '#ad7f68', 8); cell((x, y) => { win(cx, x + 14, y + 16, 36, 28, { frame: '#efe9e0', fw: 2, c1: '#3a4651', c2: '#6f7f8c', mull: '#efe9e0', mn: 2 }, L); g.fillStyle = '#e9e2d6'; g.fillRect(x, y + 48, 64, 5); hh.fillStyle = '#d0d0d0'; hh.fillRect(x, y + 48, 64, 5); }); break;
    case 'cityG': wall(g, '#c9ccce', 0); cell((x, y) => { win(cx, x + 4, y + 12, 56, 32, { c1: '#2d3c4a', c2: '#62798c', mull: '#e8eaeb', mn: 4 }, L); g.fillStyle = '#e8eaeb'; g.fillRect(x, y + 48, 64, 6); }); break;
    case 'cityW': wall(g, '#ebe9e3', 0); cell((x, y) => { win(cx, x + 8, y + 14, 48, 32, { c1: '#34404b', c2: '#6c7c89', mull: '#c9ccc9', mn: 4 }, L); g.fillStyle = '#c9ccc9'; g.fillRect(x, y + 50, 64, 3); }); break;
    case 'villa': wall(g, '#e6dcc6', 0); cell((x, y, b) => { if (b % 3 !== 1) win(cx, x + 20, y + 16, 24, 32, { frame: '#6b4b33', fw: 3, c1: '#36404a', c2: '#61707b', mull: '#6b4b33', mn: 2 }, L); }); break;
    case 'stone': wall(g, '#575b5f', 0, 2500); g.fillStyle = 'rgba(0,0,0,.25)'; for (let y = 0; y < 256; y += 32) g.fillRect(0, y, 512, 1); for (let x = 0; x < 512; x += 64) g.fillRect(x, 0, 1, 256); break;
    case 'adminDark': wall(g, '#6c7178', 32, 2200); cell((x, y, b) => { g.fillStyle = '#5c626a'; g.fillRect(x, y, 6, 64); cx.hh.fillStyle = '#e0e0e0'; cx.hh.fillRect(x, y, 6, 64); g.fillStyle = '#43474d'; g.fillRect(x, y + 54, 64, 10); win(cx, x + 10, y + 6, 22, 46, { c1: '#21364f', c2: '#4d6f96', mull: '#6c737b', mn: 1, tr: 0.75 }, L); win(cx, x + 36, y + 6, 22, 46, { c1: '#21364f', c2: '#4d6f96', mull: '#6c737b', mn: 1, tr: 0.75 }, L); }); break;
    case 'libStone': wall(g, '#a69d96', 16, 2200); cell((x, y, b) => { if (b % 4 === 3) { g.fillStyle = '#9c938c'; g.fillRect(x, y, 64, 64); win(cx, x + 24, y + 8, 16, 44, { c1: '#26323c', c2: '#55697a', mull: '#8d8f8e', mn: 1, tr: 0.6 }, L); return; } g.fillStyle = '#b3aba3'; g.fillRect(x, y, 6, 64); cx.hh.fillStyle = '#ffffff'; cx.hh.fillRect(x, y, 6, 64); g.fillStyle = '#978f88'; g.fillRect(x, y + 52, 64, 12); win(cx, x + 8, y + 8, 54, 42, { c1: '#26323c', c2: '#55697a', mull: '#7f8384', mn: 3, tr: 0.62 }, L); }); break;
    case 'libPodium': wall(g, '#c6beb1', 0, 1200); cell((x, y, b) => { g.fillStyle = '#cfc8bc'; g.fillRect(x, y, 14, 64); cx.hh.fillStyle = '#ffffff'; cx.hh.fillRect(x, y, 14, 64); win(cx, x + 16, y + 2, 46, 60, { c1: '#2a3843', c2: '#5a6e7d', mull: '#9a9d9e', mn: 2, tr: 0.7 }, L); }); break;
    case 'labDark': wall(g, '#666b70', 0, 1400); cell((x, y) => { g.fillStyle = '#585d62'; g.fillRect(x, y + 50, 64, 14); hh.fillStyle = '#d0d0d0'; hh.fillRect(x, y + 50, 64, 14); win(cx, x + 2, y + 6, 60, 42, { c1: '#2a3640', c2: '#5b6b78', mull: '#7c8288', mn: 3 }, L); }); break;
    case 'dormWhite': wall(g, '#e7e4dc', 0, 1300); cell((x, y) => { g.fillStyle = '#d4d1c9'; g.fillRect(x, y + 58, 64, 6); win(cx, x + 16, y + 12, 32, 34, { frame: '#5d6166', fw: 3, c1: '#2c343c', c2: '#5a6772', mull: '#5d6166', mn: 2 }, L); }); break;
    case 'dormBeige': wall(g, '#d6bf9b', 0, 1600); cell((x, y, b) => { g.fillStyle = '#efe8db'; g.fillRect(x, y + 52, 64, 12); cx.hh.fillStyle = '#e8e8e8'; cx.hh.fillRect(x, y + 52, 64, 12); win(cx, x + 16, y + 10, 32, 36, { frame: '#f1ede4', fw: 3, c1: '#2d353d', c2: '#5c6974', mull: '#f1ede4', mn: 2 }, L); }); break;
    case 'confDark': wall(g, '#5a5f66', 32, 1400); cell((x, y) => { g.fillStyle = '#676c73'; g.fillRect(x, y, 12, 64); cx.hh.fillStyle = '#ffffff'; cx.hh.fillRect(x, y, 12, 64); win(cx, x + 14, y + 4, 50, 56, { c1: '#203348', c2: '#4a6a8c', mull: '#70777f', mn: 2, tr: 0.7 }, L); }); break;
    case 'stoneGrey': wall(g, '#a9aaa7', 32, 1600); cell((x, y, b, f) => { if (f % 2 === 0) win(cx, x + 4, y + 20, 56, 22, { c1: '#2c3640', c2: '#5d6b77', mull: '#8c9094', mn: 3 }, L); }); break;
    default: {
      const band = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); hh.fillStyle = '#d0d0d0'; hh.fillRect(x, y, w, h); };
      const recess = (x, y, w, h, col, d = 1) => { const v = Math.round((0.72 - d * 0.5) * 255); g.fillStyle = col; g.fillRect(x, y, w, h); hh.fillStyle = `rgb(${v},${v},${v})`; hh.fillRect(x, y, w, h); };
      if (FAC_DRAW[name]) FAC_DRAW[name]({ ...cx, cell, band, recess, win: (x, y, w, h, o, lit = L) => win(cx, x, y, w, h, o, lit), wall: (col, joints, n) => wall(g, col, joints, n) }); else wall(g, '#bbbbbb', 0);
    }
  }
}
const MAT = {};
function facadeMat(name) {
  const low = QUALITY === 'low', S2 = low ? 1 : 2, c = mkCanvas(512 * S2, 256 * S2), m = mkCanvas(512, 256), e = mkCanvas(512, 256), hc = low ? mkCanvas(1, 1) : cpuCanvas(512, 256);
  const cx = { g: c.getContext('2d'), m: m.getContext('2d'), e: e.getContext('2d'), hh: hc.getContext('2d') };
  cx.g.scale(S2,S2);
  cx.m.fillStyle = 'rgb(0,225,0)'; cx.m.fillRect(0, 0, 512, 256);
  cx.e.fillStyle = '#000'; cx.e.fillRect(0, 0, 512, 256);
  cx.hh.fillStyle = '#b8b8b8'; cx.hh.fillRect(0, 0, 512, 256);
  drawFacade(name, cx);
  const orm = canvasTex(m, false), mat = new THREE.MeshStandardMaterial({ map: canvasTex(c), roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1, emissive: 0xffffff, emissiveIntensity: 0 });
  if (!low) { mat.normalMap = canvasTex(heightToNormal(hc, 2.2), false); mat.normalScale.set(0.23, 0.23); }
  mat.userData.nightMap=canvasTex(e);
  mat.userData.facade = true;
  NIGHT_MATS.push({ m: mat, k: 1.4 });
  return facadeLook(mat, low ? null : canvasTex(hc, false), FAC[name]);
}
// Running bond, 8 x 16 bricks of 24 x 6.5 cm. r: shade of brick and joint around the middle, g: a number per brick.
let BRICK_TEX = null;
function brickTex() {
  if (BRICK_TEX) return BRICK_TEX;
  const c = mkCanvas(256, 256), g = c.getContext('2d'), im = g.createImageData(256, 256), d = im.data, r = mulberry(2407), id = Array.from({ length: 128 }, () => [r(), r()]);
  let sum = 0;
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const row = y >> 4, bx = (x + (row % 2) * 16) & 255, [t, k] = id[row * 8 + (bx >> 5)], joint = (y & 15) < 2 || (bx & 31) < 1, i = (y * 256 + x) * 4;
    d[i] = joint ? 40 : 105 + t * 70; d[i + 1] = k * 255; d[i + 2] = 0; d[i + 3] = 255; sum += d[i];
  }
  const off = 128 - sum / 65536; for (let i = 0; i < d.length; i += 4) d[i] += off;
  g.putImageData(im, 0, 0); return (BRICK_TEX = canvasTex(c, false));
}
// The facade shader. Relief: the height canvas (wall light, glass dark) is marched along the view ray, so windows sit back
// in the wall instead of being painted on it. Walls are vertical, so the tangent frame is the wall direction and up; the u
// direction's sign comes from screen-space derivatives. It fades where the wall is seen edge-on, where the march would
// smear. Bricks: a small tile laid in world metres, only on bare wall and only near. Night: whole rooms are lit, `room`
// bays or one more at a time, picked by the bay and storey numbers in the uv, which addWalls() starts elsewhere on every wall.
const FACADE_NIGHT = `#include <emissivemap_fragment>
#ifdef USE_EMISSIVEMAP
  { float fj = floor(vMapUv.y * 4.0 + 0.001), fi = floor(vMapUv.x * 8.0 + 0.001), fs = fi;
    if (uLit.z > 1.5) { float fp = uLit.z * 2.0 + 1.0; fi += floor(faR(vec2(fj, 3.0)) * fp); fs = floor(fi / fp) * 2.0 + step(uLit.z, mod(fi, fp)); }
    vec2 fq = vMapUv * vec2(8.0, 4.0), fe = min(fract(fq), 1.0 - fract(fq)), fw = min(fwidth(fq), 0.04); // no light leaks over the edge into a dark room
    fe = smoothstep(vec2(0.012), 0.022 + fw, fe); totalEmissiveRadiance *= fe.x * fe.y * step(faR(vec2(fs, fj)), uLit.x) * mix(vec3(1.0, 0.94, 0.81), vec3(1.0, 0.76, 0.46), step(faR(vec2(fs + 0.5, fj)), uLit.y)); }
#endif`;
const FACADE_COMMON = 'varying float vWY; uniform vec3 uLit; float faR(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }';
// The same lit rooms on a texture of `rows` storeys whose glass has no relief (ribbonWall.js).
function roomLights(mat, lit, warm, room, rows) {
  const uLit = { value: new THREE.Vector3(lit, warm, room) }, night = FACADE_NIGHT.replaceAll('4.0', rows.toFixed(1));
  mat.customProgramCacheKey = () => 'rooms' + rows;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uLit = uLit;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FACADE_COMMON.replace('varying float vWY; ', '')).replace('#include <emissivemap_fragment>', night);
  };
  return mat;
}
const FOOT_SHADE = 'diffuseColor.rgb *= mix(0.82, 1.0, smoothstep(0.0, 2.0, vWY));';
function facadeLook(mat, hTex, f) {
  const N1 = String.fromCharCode(10), lit = { value: new THREE.Vector3(f.lit, f.warm ?? 0.35, f.room ?? (f.bw < 2 ? 4 : 2)) };
  mat.customProgramCacheKey = () => hTex ? 'facade' : 'facadeFlat';
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uLit = lit;
    if (!hTex) {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>' + N1 + 'varying float vWY;').replace('#include <begin_vertex>', '#include <begin_vertex>' + N1 + 'vWY = (modelMatrix * vec4(transformed, 1.0)).y;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>' + N1 + FACADE_COMMON).replace('#include <map_fragment>', '#include <map_fragment>' + N1 + FOOT_SHADE).replace('#include <emissivemap_fragment>', FACADE_NIGHT);
      return;
    }
    sh.uniforms.uPomH = { value: hTex }; sh.uniforms.uUvPerM = { value: new THREE.Vector2(1 / (f.bw * 8), 1 / (f.fh * 4)) };
    sh.uniforms.uPom = RELIEF_U; sh.uniforms.uRelief = { value: f.relief ?? 1 };
    sh.uniforms.uBrick = { value: brickTex() }; sh.uniforms.uGrain = { value: new THREE.Vector2(f.grain || 0, f.mottle || 0) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>' + N1 + 'varying float vWY; varying vec3 vPomW; varying vec3 vPomN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>' + N1 + 'vec4 pomW4 = modelMatrix * vec4(transformed, 1.0); vWY = pomW4.y; vPomW = pomW4.xyz; vPomN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>' + N1 + FACADE_COMMON + N1 + 'varying vec3 vPomW; varying vec3 vPomN; uniform sampler2D uPomH, uBrick; uniform vec2 uUvPerM, uGrain; uniform float uPom, uRelief;' + N1 +
      '#if __VERSION__ >= 300' + N1 + '#define POM_TEX(t, u, a, b) textureGrad(t, u, a, b)' + N1 + '#else' + N1 + '#define POM_TEX(t, u, a, b) texture2D(t, u)' + N1 + '#endif' + N1 +
      'float pomDepth(vec2 u, vec2 a, vec2 b) { return clamp((0.72 - POM_TEX(uPomH, u, a, b).r) * 2.0, 0.0, 1.0); }')
      .replace('void main() {', `void main() {
  vec2 pomUv = vMapUv;
  vec3 pq0 = dFdx(vPomW), pq1 = dFdy(vPomW); vec2 ps0 = dFdx(vMapUv), ps1 = dFdy(vMapUv);
  vec3 pV = cameraPosition - vPomW; float pd = length(pV);
  vec3 pN = normalize(vPomN), pT = abs(pN.y) < 0.3 ? normalize(cross(vec3(0.0, 1.0, 0.0), pN)) : vec3(1.0, 0.0, 0.0);
  vec2 bUv = vec2(dot(vPomW, pT) / 1.92, vWY / 1.04), bs0 = dFdx(bUv), bs1 = dFdy(bUv);
  if (uPom * uRelief > 0.5 && pd < 90.0 && abs(pN.y) < 0.3) {
    if (dot(pq0, pT) * ps0.x + dot(pq1, pT) * ps1.x < 0.0) pT = -pT;
    vec3 V = pV / pd; vec3 vt = vec3(dot(V, pT), V.y, dot(V, pN));
    vec2 maxOff = -vt.xy / max(vt.z, 0.45) * 0.12 * uUvPerM * (1.0 - smoothstep(60.0, 90.0, pd)) * smoothstep(0.25, 0.42, vt.z);
    float n = floor(mix(14.0, 6.0, clamp(vt.z, 0.0, 1.0)));
    float lay = 1.0 / n; vec2 st = maxOff * lay; vec2 uv = vMapUv; float cur = 0.0;
    float dep = pomDepth(uv, ps0, ps1);
    for (int i = 0; i < 16; i++) { if (cur >= dep || float(i) >= n) break; uv += st; cur += lay; dep = pomDepth(uv, ps0, ps1); }
    if (cur > 0.0) { vec2 pu = uv - st; float pa = dep - cur, pb = pomDepth(pu, ps0, ps1) - cur + lay; pomUv = mix(uv, pu, clamp(pa / (pa - pb + 1e-5), 0.0, 1.0)); }
  }
#define vMapUv pomUv
#define vNormalMapUv pomUv
#define vRoughnessMapUv pomUv
#define vMetalnessMapUv pomUv
#define vEmissiveMapUv pomUv
`)
      // sampled with the gradients of the undisturbed uv: the jumps at window edges would pick far too small a mip there
      .replace('#include <map_fragment>', `diffuseColor *= POM_TEX(map, pomUv, ps0, ps1);
#undef USE_MAP
#include <map_fragment>
#define USE_MAP
  if (uPom > 0.5 && uGrain.x > 0.0 && pd < 40.0) {
    float bh = POM_TEX(uPomH, pomUv, ps0, ps1).r, bk = smoothstep(0.69, 0.715, bh) * (1.0 - smoothstep(0.735, 0.76, bh)) * (1.0 - smoothstep(25.0, 40.0, pd));
    vec2 bt = POM_TEX(uBrick, bUv, bs0, bs1).rg;
    float bi = fract(bt.g + faR(floor(bUv)));
    diffuseColor.rgb *= 1.0 + bk * (uGrain.x * (bt.r - 0.502) * 0.62 + 0.16 * (step(1.0 - uGrain.y, bi) - uGrain.y));
  }
  ` + FOOT_SHADE)
      .replace('#include <emissivemap_fragment>', FACADE_NIGHT);
  };
  return mat;
}
const RELIEF_U = { value: QUALITY === 'low' ? 0 : 1 };
function plainMat(color, o = {}) { return new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.85, metalness: 0 }, o)); }
// Materials wrapped here were meant to darken towards the ground, but the season patch gave them all one program key and
// the look was tuned with the shading landing where it did. SHADED keeps exactly that, now that the keys are right.
function baseAO(mat) { return mat; }
const SHADED = ['trim:white', 'trim:grey', 'trim:dark', 'villaRoof', 'membrane', ...(QUALITY !== 'low' ? [] : ['equip', 'museumGlass', 'gold', 'garden',
  'redPlant', 'white', 'dark', 'poolBlue', 'cactus', 'redcol', 'terracotta', 'solar', 'siteFence', 'tile', 'bridgeRoad', 'wood', 'curb', 'paint'])];
function footShade(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vWY;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWY = (modelMatrix * vec4(transformed, 1.0)).y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vWY;').replace('#include <map_fragment>', '#include <map_fragment>\n' + FOOT_SHADE);
  };
  return mat;
}
function roofTex(base, joint, seed) {
  const c = mkCanvas(256, 256), g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  const n = noiseCanvas(128, 4, 3, seed, 0, 255); g.globalAlpha = 0.18; g.globalCompositeOperation = 'overlay'; g.drawImage(n, 0, 0, 256, 256);
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; speckle(g, 0, 0, 256, 256, 1600, 0.08);
  if (joint) { g.fillStyle = joint; for (let i = 0; i < 256; i += 64) { g.fillRect(i, 0, 2, 256); g.fillRect(0, i, 256, 2); } }
  return canvasTex(c);
}
// Drawn on first use, with a seed of its own.
function lazyFacade(k) {
  Object.defineProperty(MAT,'f:'+k,{configurable:true,enumerable:true,get(){const material=seeded('facade '+k,()=>facadeMat(k));Object.defineProperty(MAT,'f:'+k,{value:material,enumerable:true});return material;}});
}
function initMaterials() {
  for (const k of Object.keys(FAC)) lazyFacade(k);
  facadesReady = true;
  const rt = roofTex('#ffffff', 'rgba(0,0,0,.12)', 11);
  MAT['roof:light'] = plainMat('#b3b2ad', { map: rt, roughness: 0.95 });
  MAT['roof:dark'] = plainMat('#5c6064', { map: rt, roughness: 0.9 });
  MAT['roof:mid'] = plainMat('#9b9b97', { map: rt, roughness: 0.95 });
  const tileC = mkCanvas(128, 128), tg = tileC.getContext('2d'); tg.fillStyle = '#ffffff'; tg.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 8) { tg.fillStyle = 'rgba(0,0,0,.28)'; tg.fillRect(0, y, 128, 2); for (let x = (y / 8 % 2) * 6; x < 128; x += 12) { tg.fillStyle = `rgba(${rand() < 0.5 ? '0,0,0' : '255,255,255'},${rr(0.03, 0.12)})`; tg.fillRect(x, y + 2, 11, 6); } }
  const tileT = canvasTex(tileC);
  MAT['roof:tileGrey'] = plainMat('#5b6066', { map: tileT, roughness: 0.75, side: THREE.DoubleSide });
  MAT['roof:tileRed'] = plainMat('#9c4c34', { map: tileT, roughness: 0.75, side: THREE.DoubleSide });
  MAT['roof:terrace'] = plainMat('#a8765c', { map: rt, roughness: 0.9 });
  MAT.plinth = baseAO(plainMat('#5b5d5f', { map: rt, roughness: 0.8 }));
  MAT.stoneWarm = baseAO(plainMat('#e1ded5', { map: rt, roughness: 0.8 }));
  MAT.stoneFacade = baseAO(plainMat('#b7b4ae', { map: rt, roughness: 0.88 }));
  MAT.museumGlass = plainMat('#6a8990', {roughness:0.32, metalness:0.18});
  MAT.redPlant = plainMat('#883d3c', {roughness:1});
  MAT.siteFence = plainMat('#87a0a0',{roughness:.88});
  MAT.crane = plainMat('#c4a342',{roughness:.65,metalness:.25});
  MAT.poolBlue = plainMat('#4483a5',{roughness:.22,metalness:.1});
  const brick = mkCanvas(256, 256), bg = brick.getContext('2d'); bg.fillStyle = '#b6a89c'; bg.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 16) for (let x = -32; x < 256; x += 32) { bg.fillStyle = `hsl(22, ${rr(14, 21)}%, ${rr(62, 72)}%)`; bg.fillRect(x + (y / 16 % 2) * 16 + 1, y + 1, 30, 14); }
  const bt = canvasTex(brick); bt.repeat.set(4, 4); MAT.paveBrick = plainMat('#ffffff', {map:bt,roughness:0.95});
  MAT.membrane = new THREE.MeshStandardMaterial({ color: '#f4f4f0', roughness: 0.55, metalness: 0, side: THREE.DoubleSide, emissive: 0xffffff, emissiveIntensity: 0 });
  NIGHT_MATS.push({ m: MAT.membrane, k: 0.08 });
  MAT.seatRed = plainMat('#b8262a', { roughness: 0.6 });
  const sc = mkCanvas(64, 64), sg = sc.getContext('2d'); sg.fillStyle = '#fff'; sg.fillRect(0, 0, 64, 64); sg.fillStyle = 'rgba(0,0,0,.18)'; for (let x = 0; x < 64; x += 8) sg.fillRect(x, 0, 2, 64);
  MAT['roof:metal'] = plainMat('#aeb4b8', { map: canvasTex(sc), roughness: 0.42, metalness: 0.1 });
  MAT['roof:metalBlue'] = plainMat('#4f78a8', { map: canvasTex(sc), roughness: 0.45, metalness: 0.1 });
  MAT['trim:white'] = baseAO(plainMat('#e6e5e0', { side: THREE.DoubleSide }));
  MAT['trim:grey'] = baseAO(plainMat('#a6a9aa', { side: THREE.DoubleSide }));
  MAT['trim:dark'] = baseAO(plainMat('#4b4f52', { side: THREE.DoubleSide }));
  MAT.white = baseAO(plainMat('#eeede8', { roughness: 0.6 }));
  MAT.concrete = baseAO(plainMat('#b2b1ab', { map: rt, roughness: 0.92 }));
  MAT.stone = baseAO(plainMat('#8b8983', { map: rt, roughness: 0.8 }));
  MAT.granite = plainMat('#6b6a66', { map: rt, roughness: 0.7 });
  MAT.equip = plainMat('#9ea2a3', { roughness: 0.6, metalness: 0.05 });
  MAT.gold = plainMat('#c79a3c', { roughness: 0.35, metalness: 0.9 });
  MAT.redcol = plainMat('#8b2c21', { roughness: 0.6 });
  MAT.tile = plainMat('#3b4044', { roughness: 0.75 });
  MAT.wood = plainMat('#8a5d3c', { roughness: 0.8 });
  MAT.curb = baseAO(plainMat('#bdbab2', { roughness: 0.9 }));
  MAT.paint = plainMat('#e9e7df', { roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  MAT.terracotta = plainMat('#bd7955', { roughness: 0.9 });
  MAT.garden = plainMat('#627844', { roughness: 1 });
  MAT.cactus = plainMat('#59745b', { roughness: 0.85 });
  MAT.deck = plainMat('#c3c0b8', { map: rt, roughness: 0.9 });
  MAT.solar = plainMat('#1c2d4a', { roughness: 0.25, metalness: 0.1 });
  MAT.seatBlue = plainMat('#2f62a6', { roughness: 0.6 });
  MAT.wendeBeige = baseAO(plainMat('#d6c4a2', { map: rt, roughness: 0.85 }));
  MAT.metal = plainMat('#9aa1a6', { roughness: 0.4, metalness: 0.1 });
  MAT.dark = plainMat('#2b2e31', { roughness: 0.7 });
  MAT.glassClear = new THREE.MeshStandardMaterial({ color: '#eaf3f5', roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.55, emissive: 0xfff3dc, emissiveIntensity: 0, depthWrite: false });
  NIGHT_MATS.push({ m: MAT.glassClear, k: 0.9 });
  MAT.lamp = new THREE.MeshStandardMaterial({ color: '#f4f1e6', emissive: 0xffd9a0, emissiveIntensity: 0, roughness: 0.4 });
  NIGHT_MATS.push({ m: MAT.lamp, k: 3.0 });
  MAT.lampCool = new THREE.MeshStandardMaterial({ color: '#dfe8f6', emissive: 0x8fb4ff, emissiveIntensity: 0, roughness: 0.4 });
  NIGHT_MATS.push({ m: MAT.lampCool, k: 3.4 });
  MAT.lamp.userData.rooms = MAT.lampCool.userData.rooms = true; // on together with the windows
  const gh = mkCanvas(64, 64), gg = gh.getContext('2d'); gg.fillStyle = 'rgba(220,236,232,.35)'; gg.fillRect(0, 0, 64, 64); gg.fillStyle = '#f4f6f4'; gg.fillRect(0, 0, 64, 3); gg.fillRect(0, 0, 3, 64); gg.fillRect(30, 0, 2, 64);
  MAT.greenhouse = new THREE.MeshStandardMaterial({ map: canvasTex(gh), transparent: true, roughness: 0.1, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false });
}

class GB {
  constructor() { this.p = []; this.n = []; this.u = []; this.o = []; this.cur = -1; }
  tri(A, B, C) {
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz);
    if (l < 1e-7) return; // no area, no normal: it would turn into black blocks in the night bloom
    nx /= l; ny /= l; nz /= l;
    for (const P of [A, B, C]) { this.p.push(P[0], P[1], P[2]); this.n.push(nx, ny, nz); this.u.push(P[3] || 0, P[4] || 0); }
    this.o.push(this.cur);
  }
  quadO(A, B, C, D, ox, oy, oz) {
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * ox + ny * oy + nz * oz < 0) { this.tri(A, C, B); this.tri(A, D, C); } else { this.tri(A, B, C); this.tri(A, C, D); }
  }
  geo() {
    const P = this.p, N = this.n, U = this.u, n = P.length / 3, idx = new Uint32Array(n), src = new Int32Array(n);
    let m = 0;
    for (let i = 0; i < n; i++) {
      let j = -1;
      for (let k = m - 1; k >= 0 && k >= m - 8; k--) {
        const a = src[k];
        if (P[a * 3] === P[i * 3] && P[a * 3 + 1] === P[i * 3 + 1] && P[a * 3 + 2] === P[i * 3 + 2] && N[a * 3] === N[i * 3] && N[a * 3 + 1] === N[i * 3 + 1] && N[a * 3 + 2] === N[i * 3 + 2] && U[a * 2] === U[i * 2] && U[a * 2 + 1] === U[i * 2 + 1]) { j = k; break; }
      }
      if (j < 0) { j = m++; src[j] = i; }
      idx[i] = j;
    }
    const pos = new Float32Array(m * 3), nor = new Float32Array(m * 3), uv = new Float32Array(m * 2);
    for (let k = 0; k < m; k++) { const a = src[k]; pos.set([P[a * 3], P[a * 3 + 1], P[a * 3 + 2]], k * 3); nor.set([N[a * 3], N[a * 3 + 1], N[a * 3 + 2]], k * 3); uv[k * 2] = U[a * 2]; uv[k * 2 + 1] = U[a * 2 + 1]; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(new THREE.BufferAttribute(m < 65536 ? Uint16Array.from(idx) : idx, 1));
    g.computeBoundingSphere(); return g;
  }
}
const BUFS = {};
const buf = (k) => (BUFS[k] ||= new GB());
let OWNER = -1;
let ROOF = null, ribbonWall = null; // roofKit.js and ribbonWall.js, set up below correctionKit
function addParapet(key, poly, y, h, t = 0.4) {
  const inner = insetPoly(poly, t);
  addWalls(key, poly, y, y + h); addWalls(key, inner, y, y + h, undefined, true);
  // a coping that stands out a little draws the edge of the roof
  if (!ROOF || ROOF.low || OWNER < 0 || h < 0.6 || t < 0.25 || poly.length > 40) { addCap(key, poly, y + h, false, [inner]); return; }
  const lip = insetPoly(poly, -0.07);
  addWalls(key, lip, y + h - 0.1, y + h); addCap(key, lip, y + h - 0.1, true, [poly]); addCap(key, lip, y + h, false, [inner]);
}
function addHipRoof(key, poly, y, rise, inset, eave = 0.6) {
  const area = Math.abs(pArea(poly)); let inn = insetPoly(poly, inset);
  const ok = Math.abs(pArea(inn)) > area * 0.08 && (pArea(inn) > 0) === (pArea(poly) > 0) && inn.every((q) => pip(q[0], q[1], poly));
  if (!ok) { addCap(key, poly, y); return; }
  const outer = insetPoly(poly, -eave), B = buf(key); B.cur = OWNER;
  const n = poly.length, ccw = pArea(poly) > 0;
  for (let i = 0; i < n; i++) {
    const a = outer[i], b = outer[(i + 1) % n], c = inn[(i + 1) % n], d = inn[i];
    const ex = b[0] - a[0], ez = b[1] - a[1], el = Math.hypot(ex, ez) || 1, nx = ccw ? ez / el : -ez / el, nz = ccw ? -ex / el : ex / el;
    const sl = Math.hypot(inset + eave, rise);
    B.quadO([a[0], y - 0.25, a[1], 0, 0], [b[0], y - 0.25, b[1], el / 2, 0], [c[0], y + rise, c[1], el / 2, sl / 2], [d[0], y + rise, d[1], 0, sl / 2], nx * rise, inset + eave, nz * rise);
    B.quadO([a[0], y - 0.25, a[1], 0, 0], [b[0], y - 0.25, b[1], el / 2, 0], [b[0], y - 0.55, b[1], el / 2, 0.15], [a[0], y - 0.55, a[1], 0, 0.15], nx, 0, nz);
  }
  addCap(key, inn, y + rise);
}
function addSlopedPrism(key, poly, y0, hf, capKey) {
  const B = buf(key); B.cur = OWNER; const ccw = pArea(poly) > 0; let dist = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz); if (len < 0.02) continue;
    const nx = ccw ? dz / len : -dz / len, nz = ccw ? -dx / len : dx / len, f = FAC[key.slice(2)] || { bw: 4, fh: 4 };
    const ha = hf(a[0], a[1]), hb = hf(b[0], b[1]);
    B.quadO([a[0], y0, a[1], dist / (f.bw * 8), 0], [b[0], y0, b[1], (dist + len) / (f.bw * 8), 0], [b[0], hb, b[1], (dist + len) / (f.bw * 8), (hb - y0) / (f.fh * 4)], [a[0], ha, a[1], dist / (f.bw * 8), (ha - y0) / (f.fh * 4)], nx, 0, nz);
    dist += len;
  }
  const C = buf(capKey); C.cur = OWNER;
  const tris = THREE.ShapeUtils.triangulateShape(poly.map((q) => new THREE.Vector2(q[0], q[1])), []);
  for (const [i, j, k] of tris) { const P = (q) => [q[0], hf(q[0], q[1]), q[1], q[0] / 8, q[1] / 8]; const A = poly[i], Bq = poly[j], Cq = poly[k]; C.quadO(P(A), P(Bq), P(Cq), P(Cq), 0, 1, 0); }
}
// Collision comes from what is drawn: every vertical wall is a wall segment at its real height range, every upward cap a
// surface that can be stood on, every cylinder a post. Decks are left to groundAt (bridges ramp), paint and roof glass skipped.
const WSEG = [], WCAPS = [], WCYL = [];
// Run a builder for its side effects on the random stream and the planting lists only: everything it adds is taken back.
let DRY = false;
const LAMPS_SET = []; // street lamps placed by hand: [x, z, yaw, height, double, foot]
const LIGHTS_SET = []; // spots lit at night besides the lamps: [from, to, options of spread() in nightLight.js]
const BIKES_SET = [], NO_BIKES = []; // parked bikes placed by hand: [x, z, yaw], and rings that lose the strewn ones
function dryRun(fn) {
  const lists = [WSEG, WCAPS, WCYL, PROPS, FLAGS, STEP_SURF, BRIDGES, LAMPS_SET, LIGHTS_SET, BIKES_SET, NO_BIKES, ...(ROOF ? [ROOF.LIST] : [])], sizes = lists.map((l) => l.length);
  const bufs = new Map(Object.entries(BUFS).map(([k, B]) => [k, [B.p.length, B.n.length, B.u.length, B.o.length]]));
  DRY = true;
  try { return fn(); } finally {
    DRY = false; lists.forEach((l, i) => { l.length = sizes[i]; });
    for (const [k, B] of Object.entries(BUFS)) { const n = bufs.get(k); if (n) [B.p, B.n, B.u, B.o].forEach((l, i) => { l.length = n[i]; }); else delete BUFS[k]; }
  }
}
let WGRID = null, CGRID = null;
const NOWALL = /^(deck|glass:roof|paint)/;
function recWall(ax, az, bx, bz, y0, y1) { if (y1 - y0 >= 0.12 && y0 <= 14 && Math.hypot(bx - ax, bz - az) > 0.02) WSEG.push([ax, az, bx, bz, y0, y1]); }
function addWalls(key, poly, y0, y1, uvm, flip) {
  if (!NOWALL.test(key)) for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; recWall(a[0], a[1], b[0], b[1], Math.min(y0, y1), Math.max(y0, y1)); }
  const f = key.startsWith('f:') ? FAC[key.slice(2)] : null, ccw = pArea(poly) > 0, edges = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz); if (len < 0.02) continue;
    let nx = ccw ? dz / len : -dz / len, nz = ccw ? -dx / len : dx / len;
    if (flip) { nx = -nx; nz = -nz; }
    edges.push({ a, b, len, nx, nz, key });
  }
  if (f && !f.solid) { facadeWalls(edges, y0, y1, uvm === 'abs'); return; }
  const B = buf(key), su = f ? f.bw * 8 : 4, sv = f ? f.fh * 4 : 4, v0 = (uvm === 'abs' ? y0 : 0) / sv, v1 = (uvm === 'abs' ? y1 : y1 - y0) / sv; B.cur = OWNER;
  let dist = 0;
  for (const { a, b, len, nx, nz } of edges) {
    const u0 = dist / su, u1 = (dist + len) / su;
    B.quadO([a[0], y0, a[1], u0, v0], [b[0], y0, b[1], u1, v0], [b[0], y1, b[1], u1, v1], [a[0], y1, a[1], u0, v1], nx, 0, nz);
    dist += len;
  }
}
// Walls with a window grid. Every face carries a whole number of bays and storeys, so no window is cut by a corner or the
// roof line; short steps that turn gently (a round corner) count as one face. What is left over, above the last storey or
// on faces under 0.6 of a bay, is bare wall: all four corners sit on one texel of it (`at` in FAC), which costs no material.
function facadeWalls(edges, y0, y1, abs, open) {
  const n = edges.length; if (!n) return;
  const joined = (p, q) => {
    if (p.key !== q.key || Math.abs(p.b[0] - q.a[0]) + Math.abs(p.b[1] - q.a[1]) > 0.05 || p.key.startsWith('f:dorm')) return false;
    const c = p.nx * q.nx + p.nz * q.nz; return c > 0.995 || c > 0.9 && Math.min(p.len, q.len) < 3 * FAC[p.key.slice(2)].bw;
  };
  let first = 0; if (!open) for (let i = 0; i < n; i++) if (!joined(edges[(i + n - 1) % n], edges[i])) { first = i; break; }
  for (let i = 0; i < n;) {
    const run = [edges[(first + i++) % n]]; while (i < n && joined(run[run.length - 1], edges[(first + i) % n])) run.push(edges[(first + i++) % n]);
    const { key } = run[0], f = FAC[key.slice(2)], B = buf(key), L = run.reduce((s, e) => s + e.len, 0), H = y1 - y0; B.cur = OWNER;
    const [px, py] = f.at || [3, 3], pu = (px + 0.5) / 512, pv = 1 - (py + 0.5) / 256;
    const quad = (e, ya, yb, u0, u1, v0, v1) => B.quadO([e.a[0], ya, e.a[1], u0, v0], [e.b[0], ya, e.b[1], u1, v0], [e.b[0], yb, e.b[1], u1, v1], [e.a[0], yb, e.a[1], u0, v1], e.nx, 0, e.nz);
    const bays = L < f.bw * (f.fit ? 0.35 : 0.6) ? 0 : Math.max(1, Math.round(L / f.bw));
    let rows = f.fit ? Math.max(1, Math.round(H / f.fh)) : Math.floor(H / f.fh + 0.25); if (!rows && H > f.fh * 0.5) rows = 1;
    let top = f.fit ? H : Math.min(H, rows * f.fh); if (H - top < 0.25) top = H; if (abs) top = H;
    const a = run[0].a, k = Math.abs(Math.round(a[0] * 7.3) * 31 + Math.round(a[1] * 5.7) * 17 + Math.round(y0)) % 61; // the shader draws lots for lit rooms by bay number
    let d = 0;
    for (const e of run) {
      const u0 = k + d / L * bays / 8, u1 = k + (d + e.len) / L * bays / 8; d += e.len;
      if (!bays || !abs && !rows) { quad(e, y0, y1, pu, pu, pv, pv); continue; }
      if (abs) quad(e, y0, y1, u0, u1, y0 / (f.fh * 4), y1 / (f.fh * 4)); else quad(e, y0, y0 + top, u0, u1, 0, rows / 4);
      if (top < H) quad(e, y0 + top, y1, pu, pu, pv, pv);
    }
  }
}
// The same along an open line. Outside is on the left hand walking it, or on the right with `back`; `hit: false` leaves out
// the collision, `abs` counts storeys from the ground instead of from y0.
function facadeLine(key, line, y0, y1, { back = false, hit = true, abs = false } = {}) {
  const s = back ? -1 : 1, edges = [];
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i], b = line[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz); if (len < 0.02) continue;
    if (hit) recWall(a[0], a[1], b[0], b[1], y0, y1);
    edges.push({ a, b, len, nx: dz / len * s, nz: -dx / len * s, key });
  }
  facadeWalls(edges, y0, y1, abs, true);
}
// Walls whose material follows the face and the storey: `long` faces run along the building, `gable` ones across it (as do
// returns shorter than two bays). `ground` and `top` replace the first and the last storey, whole or as { long, gable }.
// o.pick(edge, layer, key) has the last word (null leaves the face open); o.groundH and o.topH set those storeys' heights.
function addFaces(b, keys, y0, y1, o = {}) {
  const p = b.p || b, ob = obb(p), side = (q) => typeof q === 'string' ? { long: q, gable: q } : q, body = { long: keys.long, gable: keys.gable || keys.long };
  const high = (q) => FAC[(side(q).long || side(q).gable).slice(2)]?.fh || 4;
  const g1 = keys.ground ? y0 + (o.groundH || high(keys.ground)) : y0, t0 = keys.top ? y1 - (o.topH || high(keys.top)) : y1;
  const edges = p.map((q, i) => edgeOutward(p, i)).filter((e) => e.len >= 0.02), bay = FAC[body.long.slice(2)]?.bw || 4;
  for (const e of edges) recWall(e.a[0], e.a[1], e.b[0], e.b[1], y0, y1);
  for (const [layer, set, ya, yb] of [['ground', keys.ground, y0, g1], ['body', body, g1, t0], ['top', keys.top, t0, y1]]) {
    if (!set || yb - ya < 0.02) continue;
    const plain = {}, grid = [];
    for (const e of edges) {
      let key = side(set)[Math.abs(e.dx * ob.ux + e.dz * ob.uz) > 0.7 && e.len >= bay * 2 ? 'long' : 'gable'];
      if (o.pick) key = o.pick(e, layer, key); if (!key) continue;
      if (key.startsWith('f:') && !FAC[key.slice(2)].solid) grid.push({ a: e.a, b: e.b, len: e.len, nx: e.nx, nz: e.nz, key }); else (plain[key] ||= []).push(e);
    }
    facadeWalls(grid, ya, yb);
    for (const [key, list] of Object.entries(plain)) { const B = buf(key), f = FAC[key.slice(2)], su = f ? f.bw * 8 : 4, sv = f ? f.fh * 4 : 4, v = (yb - ya) / sv; B.cur = OWNER; for (const e of list) B.quadO([e.a[0], ya, e.a[1], 0, 0], [e.b[0], ya, e.b[1], e.len / su, 0], [e.b[0], yb, e.b[1], e.len / su, v], [e.a[0], yb, e.a[1], 0, v], e.nx, 0, e.nz); }
  }
}
function addCap(key, poly, y, down = false, holes = []) {
  let frame = null; if (ROOF && !down) [key, frame] = ROOF.skin(key, poly);
  const B = buf(key); B.cur = OWNER;
  if (!down && y <= 14 && !/^(glass:roof|paint)/.test(key)) WCAPS.push({ p: poly, h: holes, y });
  const v2 = poly.map((q) => new THREE.Vector2(q[0], q[1]));
  const hv = holes.map((h) => h.map((q) => new THREE.Vector2(q[0], q[1])));
  let tris; try { tris = THREE.ShapeUtils.triangulateShape(v2, hv); } catch (e) { return; }
  const all = poly.concat(...holes);
  for (const [i, j, k] of tris) {
    const A = all[i], Bp = all[j], C = all[k];
    const P = frame ? (q) => [q[0], y, q[1], ...frame(q)] : (q) => [q[0], y, q[1], q[0] / 8, q[1] / 8];
    const cy = (Bp[1] - A[1]) * (C[0] - A[0]) - (Bp[0] - A[0]) * (C[1] - A[1]);
    if ((cy > 0) !== down) B.tri(P(A), P(Bp), P(C)); else B.tri(P(A), P(C), P(Bp));
  }
}
function addPrism(key, poly, y0, y1, capKey, uvm) { if (LEAFY.test(key) && y1 - y0 > 0.15 && (!capKey || capKey === key)) { addHedge(leafKey(key), poly, y0, y1); return; } addWalls(key, poly, y0, y1, uvm); addCap(capKey || key, poly, y1); }
const LEAFY = /^(hedge:|garden$|redPlant$)/, leafKey = (key) => (key.startsWith('hedge:') ? key : hedge(correctionKit(), key, '#' + MAT[key].color.getHexString()));
// Clipped hedges: every prism, box or cylinder with a key from hedge() in corrections/square.js, and the older plain greens
// 'garden' and 'redPlant', which keep their colour. Leafy sides round off into
// an uneven top; collision stays that of the plain block. `crown` is the outline at the top, if it differs.
function addHedge(key, poly, y0, y1, crown = poly, solid = true) {
  const n = poly.length, B = buf(key), h = y1 - y0, out = pArea(poly) > 0 ? 1 : -1, low = QUALITY === 'low', TILE = 1.1; B.cur = OWNER;
  let len = 0; for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n]; len += Math.hypot(b[0] - a[0], b[1] - a[1]); if (solid) recWall(a[0], a[1], b[0], b[1], y0, y1); }
  if (solid && y1 <= 14) WCAPS.push({ p: poly, h: [], y: y1 });
  const half = Math.abs(pArea(crown)) / len, r = Math.min(0.14, h * 0.35, half * 0.6), inner = insetPoly(crown, r), core = insetPoly(crown, Math.min(r * 2.6, half * 0.84)), mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const side = poly.map((a, i) => { const b = poly[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l * out, -(b[0] - a[0]) / l * out, l]; });
  const face = (P, N) => { // three corners with normals of their own, wound to face them
    const [a, b, c] = P, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    if (Math.hypot(x, y, z) < 1e-5) return;
    const m = N.reduce((s, q) => s + q[0] * x + q[1] * y + q[2] * z, 0) < 0 ? [0, 2, 1] : [0, 1, 2];
    for (const k of m) { const l = Math.hypot(...N[k]); B.p.push(P[k][0], P[k][1], P[k][2]); B.n.push(N[k][0] / l, N[k][1] / l, N[k][2] / l); B.u.push(P[k][3], P[k][4]); }
    B.o.push(OWNER);
  };
  const rows = []; let dist = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, e = side[i], before = side[(i + n - 1) % n], m = Math.max(1, Math.round(e[2] / (low ? 5 : 0.8)));
    for (let k = 0; k < m; k++) {
      const t = k / m, a = mix(poly[i], poly[j], t), top = mix(crown[i], crown[j], t), c = mix(inner[i], inner[j], t), b = mix(a, top, 1 - r / h), N = k ? e : [e[0] + before[0], e[1] + before[1]], q = Math.hypot(N[0], N[1]) || 1, nx = N[0] / q, nz = N[1] / q;
      const J = (w) => grassHash(Math.round(a[0] * 40), Math.round(a[1] * 40), w) - 0.5, amp = Math.min(1, h * 2) * (low ? 0.5 : 1), o1 = J(11) * 0.07 * amp, o2 = J(12) * 0.06 * amp, u = dist + e[2] * t;
      const yb = y1 - r + J(13) * 0.05 * amp, yc = y1 - 0.01 + J(14) * 0.09 * amp, cx = c[0] + nx * o2, cz = c[1] + nz * o2;
      const d = mix(core[i], core[j], t); rows.push({ u, nx, nz, a: [a[0], y0, a[1]], b: [b[0] + nx * o1, yb, b[1] + nz * o1], c: [cx, yc, cz], d: [d[0], y1, d[1]] });
    }
    dist += e[2];
  }
  const R = rows.length, v1 = h / TILE, v2 = v1 + r * 1.4 / TILE, lid = (P) => [...P, P[0] / TILE, P[2] / TILE], UP = [0, 1, 0];
  for (let i = 0; i < R; i++) {
    const p = rows[i], q = rows[(i + 1) % R], up = i + 1 < R ? q.u : dist, S = (o, y = 0.05) => [o.nx, y, o.nz], uv = (P, u, v) => [...P, u / TILE, v];
    face([uv(p.a, p.u, 0), uv(q.a, up, 0), uv(q.b, up, v1)], [S(p), S(q), S(q, 0.5)]); face([uv(p.a, p.u, 0), uv(q.b, up, v1), uv(p.b, p.u, v1)], [S(p), S(q, 0.5), S(p, 0.5)]);
    face([uv(p.b, p.u, v1), uv(q.b, up, v1), uv(q.c, up, v2)], [S(p, 0.5), S(q, 0.5), S(q, 2.4)]); face([uv(p.b, p.u, v1), uv(q.c, up, v2), uv(p.c, p.u, v2)], [S(p, 0.5), S(q, 2.4), S(p, 2.4)]);
    face([lid(p.c), lid(q.c), lid(q.d)], [S(p, 2.4), S(q, 2.4), UP]); face([lid(p.c), lid(q.d), lid(p.d)], [S(p, 2.4), UP, UP]);
    // single twigs that the shears missed, along the shoulder
    for (let k = 0; k < (low ? 0 : 2); k++) {
      const J = (w) => grassHash(Math.round(p.b[0] * 40), Math.round(p.b[2] * 40), 20 + k * 5 + w), t = (k + J(0)) / 2, e = J(1), l = 0.03 + 0.04 * J(2), a = J(3) * 6.3, m = (v) => (p.b[v] + (q.b[v] - p.b[v]) * t) * (1 - e) + (p.c[v] + (q.c[v] - p.c[v]) * t) * e, x = m(0), y = m(1) - 0.012, z = m(2), wx = Math.cos(a) * 0.022, wz = Math.sin(a) * 0.022, U = J(4), N = [p.nx, 1.2, p.nz];
      face([[x - wx, y, z - wz, U, 0], [x + wx, y, z + wz, U + 0.04, 0], [x + p.nx * l * 0.6 - wz, y + l, z + p.nz * l * 0.6 + wx, U + 0.02, 0.06]], [N, N, N]);
    }
  }
  for (const t of THREE.ShapeUtils.triangulateShape(core.map((c) => new THREE.Vector2(...c)), [])) face(t.map((i) => lid([core[i][0], y1, core[i][1]])), [UP, UP, UP]);
}
const PROPS = [];
function addBox(key, cx, y0, cz, L, W, H, ang = 0, capKey) {
  const poly = rectPoly(cx, cz, L, W, ang);
  if (y0 < 0.6 && H >= 0.45 && L * W >= 0.05 && L * W <= 600 && !/^(deck|f:|roof|glass|lamp|trim:white)/.test(key)) PROPS.push({ p: poly, top: y0 + H, c: [cx, cz] });
  addPrism(key, poly, y0, y0 + H, capKey);
}
function addBeam(key, a, b, width = 0.18) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A).normalize();
  if (Math.abs(d.y) < 0.35) recWall(a[0], a[2], b[0], b[2], Math.min(a[1], b[1]) - width / 2, Math.max(a[1], b[1]) + width / 2);
  else if (Math.abs(d.y) > 0.92) WCYL.push([a[0], a[2], width / 2, Math.min(a[1], b[1]), Math.max(a[1], b[1])]);
  const u = new THREE.Vector3(0, 1, 0); if (Math.abs(d.y) > 0.95) u.set(1, 0, 0);
  u.cross(d).normalize().multiplyScalar(width / 2);
  const v = d.clone().cross(u).normalize().multiplyScalar(width / 2);
  const p = (c, i, j) => c.clone().addScaledVector(u, i).addScaledVector(v, j).toArray();
  const q = [p(A, -1, -1), p(A, 1, -1), p(A, 1, 1), p(A, -1, 1)], r = [p(B, -1, -1), p(B, 1, -1), p(B, 1, 1), p(B, -1, 1)];
  const g = buf(key); g.cur = OWNER;
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; g.tri(q[i], q[j], r[j]); g.tri(q[i], r[j], r[i]); }
  g.tri(...[q[2], q[1], q[0]]); g.tri(q[3], q[2], q[0]); g.tri(r[0], r[1], r[2]); g.tri(r[0], r[2], r[3]);
}
function addCyl(key, x, y0, z, r, h, seg = 10, r2) {
  r2 = r2 ?? r;
  if (h > 0.3 && y0 <= 14) WCYL.push([x, z, Math.max(r, r2), y0, y0 + h]);
  if (LEAFY.test(key)) { addHedge(leafKey(key), circlePoly(x, z, r, Math.max(seg, 8)), y0, y0 + h, circlePoly(x, z, Math.max(r2, 0.12), Math.max(seg, 8)), false); return; }
  const B = buf(key); B.cur = OWNER;
  for (let i = 0; i < seg; i++) {
    const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2, am = (a0 + a1) / 2;
    B.quadO([x + Math.cos(a0) * r, y0, z + Math.sin(a0) * r, i / seg, 0], [x + Math.cos(a1) * r, y0, z + Math.sin(a1) * r, (i + 1) / seg, 0],
      [x + Math.cos(a1) * r2, y0 + h, z + Math.sin(a1) * r2, (i + 1) / seg, 1], [x + Math.cos(a0) * r2, y0 + h, z + Math.sin(a0) * r2, i / seg, 1], Math.cos(am), 0, Math.sin(am));
    if (r2 > 0) B.tri([x, y0 + h, z], [x + Math.cos(a1) * r2, y0 + h, z + Math.sin(a1) * r2], [x + Math.cos(a0) * r2, y0 + h, z + Math.sin(a0) * r2]);
  }
}
function addRibbon(key, pts, w, y0, y1, sideKey) {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); if (l < 0.1) continue;
    addBox(sideKey || key, (a[0] + b[0]) / 2, y0, (a[1] + b[1]) / 2, l + 0.6, w, y1 - y0, Math.atan2(dz, dx), key);
  }
}

function textCanvas(text, o = {}) {
  const fs = o.fs || 120, font = `${o.weight || 900} ${fs}px ${o.family || '"Noto Serif SC", "Songti SC", serif'}`;
  const tmp = mkCanvas(8, 8).getContext('2d'); tmp.font = font;
  const chars = [...text], gap = fs * (o.gap ?? 0.12);
  let W, H;
  if (o.vertical) { W = Math.ceil(fs * 1.25); H = Math.ceil(chars.length * (fs + gap) + fs * 0.3); }
  else { W = Math.ceil(tmp.measureText(text).width + chars.length * gap + fs * 0.5); H = Math.ceil(fs * 1.35); }
  const c = mkCanvas(W, H), g = c.getContext('2d');
  if (o.bg) { g.fillStyle = o.bg; g.fillRect(0, 0, W, H); }
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (o.shadow) { g.shadowColor = o.shadow; g.shadowBlur = fs * 0.06; g.shadowOffsetY = fs * 0.03; }
  g.fillStyle = o.color || '#c9a24a';
  if (o.vertical) chars.forEach((ch, i) => g.fillText(ch, W / 2, fs * 0.65 + i * (fs + gap)));
  else { let x = fs * 0.25; for (const ch of chars) { const w = g.measureText(ch).width; g.fillText(ch, x + w / 2, H / 2); x += w + gap; } }
  return c;
}
const SIGNS = new THREE.Group();
const imgReady = (img) => (img.complete && img.naturalWidth ? Promise.resolve() : new Promise((r) => { img.onload = img.onerror = () => r(); setTimeout(r, 4000); }));
const CALLI = new Image();
CALLI.src = opts.calliUrl;
function addImageSign(img, x, y, z, nx, nz, height, o = {}) {
  if (DRY) return null;
  const t = new THREE.Texture(img); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAXANI; t.needsUpdate = true;
  const m = new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.32, metalness: 0.75, emissive: new THREE.Color(o.glow || '#000'), emissiveMap: o.glow ? t : null, emissiveIntensity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  if (o.glow) NIGHT_MATS.push({ m, k: 1.1 });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(height * img.width / img.height, height), m);
  mesh.position.set(x + nx * 0.12, y, z + nz * 0.12); mesh.rotation.y = Math.atan2(nx, nz);
  SIGNS.add(mesh); return mesh;
}
function addSign(text, x, y, z, nx, nz, height, o = {}) {
  if (DRY) return null;
  const c = textCanvas(text, o), aspect = c.width / c.height, h = height, w = h * aspect;
  const t = canvasTex(c, true, false);
  const m = new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: o.rough ?? 0.35, metalness: o.metal ?? 0.6, emissive: new THREE.Color(o.glow || '#000000'), emissiveMap: o.glow ? t : null, emissiveIntensity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  if (o.glow) NIGHT_MATS.push({ m, k: 1.2 });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  mesh.position.set(x + nx * 0.12, y, z + nz * 0.12);
  mesh.rotation.y = Math.atan2(nx, nz);
  SIGNS.add(mesh);
  return mesh;
}

const REG = { x0: -760, z0: -1160, x1: 960, z1: 960 };
const REGW = REG.x1 - REG.x0, REGH = REG.z1 - REG.z0;
const RW = { motorway: 12, trunk: 12, primary: 12, secondary: 10, tertiary: 9, unclassified: 7, residential: 6, living_street: 5.5, service: 4.5, road: 6 };
const RCOL = { motorway: '#3b3e41', primary: '#3e4144', secondary: '#43464a', tertiary: '#484b4e', unclassified: '#54575a', residential: '#595c5e', living_street: '#646664', service: '#5d6062', road: '#57595b' };
const PW = { footway: 3, path: 2.4, steps: 3, pedestrian: 6, cycleway: 3, track: 3 };
const roadW = (r) => r.wide || r.w || (RW[r.t] || 5) * (r.ln && r.ow ? Math.max(1, r.ln / 2.4) : 1);
const pathW = (r) => r.w || PW[r.t] || 2.5;
const tracePoly = (g, p) => { g.moveTo(p[0][0], p[0][1]); for (let i = 1; i < p.length; i++) g.lineTo(p[i][0], p[i][1]); g.closePath(); };
const traceLine = (g, p) => { g.beginPath(); g.moveTo(p[0][0], p[0][1]); for (let i = 1; i < p.length; i++) g.lineTo(p[i][0], p[i][1]); };
const fillPoly = (g, p, col) => { g.beginPath(); tracePoly(g, p); g.fillStyle = col; g.fill(); };

let GATE = { x: -385.5, z: 294.5, dx: 0.837, dz: 0.548, nx: -0.548, nz: 0.837, a0: -48, a1: 52 };
const gateP = (a, b) => [GATE.x + GATE.dx * a + GATE.nx * b, GATE.z + GATE.dz * a + GATE.nz * b];
const gateRect = (a0, a1, b0, b1) => [gateP(a0, b0), gateP(a1, b0), gateP(a1, b1), gateP(a0, b1)];
const gateFore = () => [gateRect(GATE.a0, GATE.a1, 3.4, 34.5)];
let GATE_FORE = gateFore();
const gatePlaza = () => [gateP(-11.8, 3.4), gateP(13.5, 3.4), gateP(15.8, -13), gateP(5, -13), gateP(5, -70), gateP(8, -70), gateP(8, -86), gateP(-9, -86), gateP(-9, -70), gateP(-6, -70), gateP(-6, -13), gateP(-14.6, -13)];
let PLAZAS = {
  gate: gatePlaza(),
  xueyuan: null,
  xyLawns: null,
  rondo: [-52.9, -102.4, 19.1],
};
function layoutGate() { GATE_FORE = gateFore(); PLAZAS = { ...PLAZAS, gate: gatePlaza() }; }
function paintParcel(g,p,kind) {
  const ob=obb(p),cols=kind==='wood'?['#526447','#5f714d','#465d3b']:['#a1946d','#76855a','#879566','#596e45'];
  g.save();g.beginPath();tracePoly(g,p);g.clip();g.translate(ob.cx,ob.cz);g.rotate(ob.ang);
  g.fillStyle=kind==='wood'?'#657653':'#a79775';g.fillRect(-ob.L/2,-ob.W/2,ob.L,ob.W);
  for(let v=-ob.W/2;v<ob.W/2;v+=kind==='wood'?10:5){g.fillStyle=cols[Math.abs(Math.round(v))%cols.length];g.fillRect(-ob.L/2+1,v,ob.L-2,kind==='wood'?8.5:3.5);}
  g.strokeStyle='#bdaf91';g.lineWidth=2.2;for(let u=-ob.L/2+30;u<ob.L/2;u+=40){g.beginPath();g.moveTo(u,-ob.W/2);g.lineTo(u,ob.W/2);g.stroke();}g.restore();
}
function paintNortheast(g,site=true) {
  for(const p of NE.reserves)paintParcel(g,p,'wood');
  for(const p of NE.patches) paintParcel(g,p.p,p.kind);
  if(!site) return;
  if(NE.wenzhengYard)fillPoly(g,NE.wenzhengYard,'#c4bfb4');
  if(NE.site){
    fillPoly(g,NE.site,'#ab9476');
    const nets=[[[423,-512],[479,-526],[514,-502],[508,-463],[437,-458]],[[424,-451],[493,-459],[521,-433],[505,-403],[432,-410]],[[514,-506],[547,-511],[554,-462],[530,-453]]];
    for(const p of nets){g.save();g.beginPath();tracePoly(g,p);g.clip();g.fillStyle='#587668';g.fill();const bb=pBox(p);g.lineWidth=.26;g.strokeStyle='rgba(186,199,159,.45)';for(let x=bb[0]-80;x<bb[2]+80;x+=2){g.beginPath();g.moveTo(x,bb[1]);g.lineTo(x+70,bb[3]);g.stroke();}g.restore();}
    traceLine(g,[[410,-544],[416,-470],[426,-405],[555,-405],[586,-433],[588,-500]]);g.lineWidth=5;g.strokeStyle='#b6a183';g.stroke();
  }
  if(NE.beds)paintParcel(g,NE.beds,'nursery');
  for(const p of NE.parking){fillPoly(g,p,'#797b75');const bb=pBox(p);g.lineWidth=.18;g.strokeStyle='#dedcd0';for(let z=bb[1]+2;z<bb[3]-2;z+=2.7) for(const x of [bb[0]+1,bb[2]-6]){g.strokeRect(x,z,5,2.6);}}
}
let GROUND = null;
// Paints the whole site into one canvas, a coat at a time: the caller lets the page breathe at every yield. The browser
// only records what is drawn until somebody looks, so each coat ends with a look; otherwise it all lands on one frame.
function* paintGround() {
  const H = QP.tex, W = Math.round(H * REGW / REGH), s = H / REGH;
  const cv = cpuCanvas(W, H), g = cv.getContext('2d');
  g.setTransform(s, 0, 0, s, -REG.x0 * s, -REG.z0 * s);
  g.lineJoin = 'round'; g.lineCap = 'round';
  const dry = () => { g.getImageData(0, 0, 1, 1); };
  // Tiles are drawn at the size they will have on the ground and laid pixel on pixel; shrinking them in every fill takes three times as long.
  const pat = (c, meters) => {
    const n = Math.max(1, Math.round(256 / (meters * s))), px = Math.round(n * meters * s), t = cpuCanvas(px, px), tg = t.getContext('2d'); tg.imageSmoothingQuality = 'high';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) tg.drawImage(c, x * px / n, y * px / n, px / n, px / n);
    const p = g.createPattern(t, 'repeat'); p.setTransform(new DOMMatrix().scale(n * meters / px)); return p;
  };
  const grassC = mkCanvas(256, 256), gg = grassC.getContext('2d');
  for (let i = 0; i < 5000; i++) { gg.strokeStyle = `rgba(${rand() < 0.5 ? '20,40,10' : '220,235,170'},${rr(0.04, 0.16)})`; gg.lineWidth = rr(0.6, 1.6); const x = rand() * 256, y = rand() * 256; gg.beginPath(); gg.moveTo(x, y); gg.lineTo(x + rr(-2, 2), y - rr(2, 6)); gg.stroke(); }
  const grassP = pat(grassC, 10);
  const paveC = mkCanvas(256, 256), pg = paveC.getContext('2d'); pg.fillStyle = '#c9c4b9'; pg.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) for (let x = 0; x < 256; x += 32) { pg.fillStyle = `rgba(${rand() < 0.5 ? '255,255,255' : '0,0,0'},${rr(0.02, 0.08)})`; pg.fillRect(x, y, 32, 32); }
  pg.fillStyle = 'rgba(90,85,75,.35)'; for (let i = 0; i < 256; i += 32) { pg.fillRect(i, 0, 1.5, 256); pg.fillRect(0, i, 256, 1.5); }
  const paveP = pat(paveC, 8);
  const pebC = mkCanvas(256, 256), bg = pebC.getContext('2d'); bg.fillStyle = '#ddd8cd'; bg.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) { bg.fillStyle = pick(['#c9c3b6', '#ebe7de', '#bdb6a8', '#d6d0c3']); bg.beginPath(); bg.ellipse(rand() * 256, rand() * 256, rr(3, 9), rr(2, 6), rand() * 3, 0, 7); bg.fill(); }
  const pebP = pat(pebC, 6);

  { const oc = OUTER.canvas, os = OUTER.s; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingQuality = 'high'; g.drawImage(oc, (REG.x0 - OREG.x0) * os, (REG.z0 - OREG.z0) * os, REGW * os, REGH * os, 0, 0, W, H); g.restore(); }
  g.imageSmoothingEnabled = false;
  for (const l of D.lu) { if (l.k === 'railway') fillPoly(g, l.p, '#8e887d'); }
  fillPoly(g, CAMPUS, '#6e894e'); g.fillStyle = grassP; g.fill();
  const GC = { grass: '#78955a', meadow: '#839c5c', park: '#729255', wood: '#4f6a3e', scrub: '#5d7845' };
  for (const q of D.g) { fillPoly(g, q.p, GC[q.k] || '#779a4e'); g.fillStyle = grassP; g.fill(); }
  const correct = (at) => CORR.paint(g, at, { pave: paveP, pebble: pebP, grass: grassP, fillPoly, tracePoly, traceLine, offsetLine, circlePoly, rectPoly });
  yield dry(); correct('lawn'); yield dry();
  for (const q of D.sq) { fillPoly(g, q.p, '#c9c4b9'); g.fillStyle = paveP; g.fill(); }
  { const lib = BLD.find((b) => b.name === '图书馆'), sq = lib && D.sq.reduce((best, q) => { const c = pCentroid(q.p), bc = best && pCentroid(best.p); return !best || Math.hypot(c[0] - lib.c[0], c[1] - lib.c[1]) < Math.hypot(bc[0] - lib.c[0], bc[1] - lib.c[1]) ? q : best; }, null);
    if (sq) {
      const A = (a, d) => [-228.2 + 0.849 * a - 0.528 * d, -50.1 + 0.528 * a + 0.849 * d];
      for (const poly of [sq.p, [A(-3, 0), A(110, 0), A(110, 15), A(84, 15), A(84, 30), A(-3, 30)]]) {
        g.save(); g.beginPath(); tracePoly(g, poly); g.clip();
        g.translate(-228.2, -50.1); g.rotate(Math.atan2(0.528, 0.849));
        for (let a = -60; a < 160; a += 6.4) for (let d = -10; d < 120; d += 6.4) { g.fillStyle = ((Math.round(a / 6.4) + Math.round(d / 6.4)) & 1) ? '#d3c5a8' : '#dacdb3'; g.fillRect(a, d, 6.4, 6.4); }
        g.strokeStyle = '#9d9694'; g.lineWidth = 0.95; // cream panels between grey bands (s15)
        for (let a = -60; a < 160; a += 6.4) { g.beginPath(); g.moveTo(a, -10); g.lineTo(a, 120); g.stroke(); }
        for (let d = -10; d < 120; d += 6.4) { g.beginPath(); g.moveTo(-60, d); g.lineTo(160, d); g.stroke(); }
        g.restore();
      }
    } }
  fillPoly(g, PLAZAS.xueyuan, '#ddd8cd'); g.fillStyle = pebP; g.fill();
  for (const [x, z, r] of PLAZAS.xyLawns) {
    const p = circlePoly(x, z, r, 48).map(([px,pz],i) => [x+(px-x)*(1+0.18*Math.sin(i/48*Math.PI*4)),z+(pz-z)*0.8]);
    fillPoly(g, p, '#7da352'); g.fillStyle = grassP; g.fill(); g.strokeStyle = '#efece4'; g.lineWidth = 1.2; g.stroke();
  }
  paintSports(g);
  paintNortheast(g);
  correct('paving');
  yield dry();
  g.strokeStyle = '#b3aea3'; g.lineWidth = 7;
  for (const b of BLD) { if (b.cls.special === 'station' || b.extra?.special === 'xueyuan') continue; for (const p of groundFootprints(b)) { g.beginPath(); tracePoly(g, p); g.stroke(); g.fillStyle = '#b3aea3'; g.fill(); } }
  for (const pod of XY_PODS) { g.beginPath(); tracePoly(g, pod.p); g.lineWidth = 8; g.stroke(); }
  if (CORR.kept('bluePath')) { const blue = [[-150, -401], [-104, -419], [-46, -441], [-2, -458], [8, -500], [14, -538], [44, -588], [86, -616], [128, -640], [160, -662]];
    traceLine(g, blue); g.strokeStyle = '#e9ebe6'; g.lineWidth = 4.2; g.stroke(); traceLine(g, blue); g.strokeStyle = '#3d6cab'; g.lineWidth = 3.2; g.stroke(); }
  for (const r of D.pa) { if (r.bare) continue; traceLine(g, r.p); g.strokeStyle = r.col ? r.col : r.t === 'steps' ? '#a8a49b' : '#c7b9a0'; g.lineWidth = pathW(r); g.stroke(); }
  const roads = D.r.filter((r) => r.t !== 'proposed' && r.t !== 'construction' && !r.bare);
  // Round caps knit the pieces of a street together; `butt` leaves one end square, where a road runs out against something.
  const lay = (r, style, w) => { traceLine(g, r.p); g.strokeStyle = g.fillStyle = style; g.lineWidth = w; g.lineCap = r.butt ? 'butt' : 'round'; g.stroke(); if (r.butt) { g.beginPath(); g.arc(...r.p.at(r.butt === 'start' ? -1 : 0), w / 2, 0, 7); g.fill(); } };
  for (const r of roads) lay(r, '#b8b5ad', roadW(r) + 1.4);
  for (const r of roads) { lay(r, r.col ? r.col : r.wide ? '#c5c0b6' : RCOL[r.t] || '#57595b', roadW(r)); if (r.wide && !r.col) lay(r, paveP, roadW(r)); }
  g.lineCap = 'butt';
  // Lane lines and crossings on land are flat shapes (buildCurbs): half a metre to the pixel would only smear them.
  const marks = (r) => {
    const w = roadW(r); if (r.plain) return;
    if (['primary', 'secondary', 'tertiary', 'motorway'].includes(r.t)) {
      g.strokeStyle = 'rgba(235,235,230,.85)'; g.lineWidth = 0.18; g.setLineDash([]);
      traceLine(g, offsetLine(r.p, w / 2 - 0.6)); g.stroke(); traceLine(g, offsetLine(r.p, -w / 2 + 0.6)); g.stroke();
      if (r.ow) { g.setLineDash([4, 6]); for (const o of [-w / 6, w / 6]) { traceLine(g, offsetLine(r.p, o)); g.stroke(); } }
      else { g.strokeStyle = 'rgba(230,190,60,.9)'; for (const o of [-0.2, 0.2]) { traceLine(g, offsetLine(r.p, o)); g.stroke(); } }
    } else if (['unclassified', 'residential'].includes(r.t)) {
      g.strokeStyle = 'rgba(235,235,230,.75)'; g.lineWidth = 0.15; g.setLineDash([3, 4]); traceLine(g, r.p); g.stroke();
    }
    g.setLineDash([]);
  };
  if (CORR.kept('rondoIsland')) {
    // Roundabout island: lawn inside the kerb line with a band of bedding flowers; the shrub ring and the tree in the
    // middle are planted in placeTrees. It used to be a pink paved plaza 9 m off the ring, spilling over the road.
    const [x, z, r] = PLAZAS.rondo, rn = mulberry(4417);
    fillPoly(g, circlePoly(x, z, r - 0.7, 72), '#7da352'); g.fillStyle = grassP; g.fill();
    g.save(); g.beginPath(); g.arc(x, z, 13.6, 0, 7); g.arc(x, z, 11.6, 0, 7, true); g.clip();
    g.fillStyle = '#5d4b3b'; g.fillRect(x - 14, z - 14, 28, 28);
    const FLOWER = ['#d8344a', '#f2c230', '#f1efe9', '#e46a9a', '#c4263a', '#f08a2c'];
    for (let i = 0; i < 1400; i++) { const a = rn() * Math.PI * 2, d = 11.6 + rn() * 2; g.fillStyle = FLOWER[Math.floor(rn() * FLOWER.length)]; g.fillRect(x + Math.cos(a) * d - 0.18, z + Math.sin(a) * d - 0.18, 0.36, 0.36); }
    g.restore();
    g.strokeStyle = '#4e6b33'; g.lineWidth = 0.35; for (const d of [11.45, 13.75]) { g.beginPath(); g.arc(x, z, d, 0, 7); g.stroke(); }
  }
  for (const l of D.lu) {
    if (l.k !== 'parking') continue;
    fillPoly(g, l.p, '#5a5d60'); const ob = obb(l.p);
    g.save(); g.translate(ob.cx, ob.cz); g.rotate(ob.ang); g.strokeStyle = 'rgba(240,240,235,.8)'; g.lineWidth = 0.15;
    for (let u = -ob.L / 2 + 1; u < ob.L / 2; u += 2.5) { g.beginPath(); g.moveTo(u, -ob.W / 2 + 0.5); g.lineTo(u, -ob.W / 2 + 5.5); g.moveTo(u, ob.W / 2 - 0.5); g.lineTo(u, ob.W / 2 - 5.5); g.stroke(); }
    g.restore();
  }
  correct('road');
  yield dry();
  for (const w of WATERS) {
    g.beginPath(); for (const o of w.outer) tracePoly(g, o); for (const i of w.inner) tracePoly(g, i);
    g.strokeStyle = '#8c8877'; g.lineWidth = 2.6; g.stroke(); g.fillStyle = '#243837'; g.fill('evenodd');
  }
  // Roads are carried on over the water: the bridge decks are drawn with this picture, so street and deck are one surface.
  for (const r of roads) for (const [s0, s1, cum] of wetRuns(r.p)) {
    const L = cum[cum.length - 1], a = Math.max(0, s0 - 5), b = Math.min(L, s1 + 5), n = Math.max(1, Math.ceil((b - a) / 1.5)), p = Array.from({ length: n + 1 }, (_, i) => { const q = sampleAt(r.p, cum, a + (b - a) * i / n); return [q.x, q.z]; }), part = { ...r, p, butt: undefined };
    traceLine(g, p); g.strokeStyle = '#b8b5ad'; g.lineWidth = roadW(r) + 1.4; g.stroke(); traceLine(g, p); g.strokeStyle = r.col || (r.wide ? '#c5c0b6' : RCOL[r.t] || '#57595b'); g.lineWidth = roadW(r); g.stroke();
    if (r.wide) { g.strokeStyle = paveP; g.stroke(); } marks(part);
  }
  for (const b of BLD) { if (b.cls.special === 'station' || b.extra?.special === 'xueyuan') continue; for (const p of groundFootprints(b)) fillPoly(g, p, '#6c6e70'); }
  for (const pod of XY_PODS) fillPoly(g, pod.p, '#6c6e70');
  for (const l of XY_LINKS) fillPoly(g, l, '#6c6e70');
  for (const r of D.rl) {
    if (r.t !== 'subway' || r.ly >= 2 || /折返线/.test(r.n)) continue;
    traceLine(g, r.p); g.strokeStyle = '#7d776c'; g.lineWidth = 3.4; g.stroke();
    g.strokeStyle = 'rgba(60,55,50,.9)'; g.lineWidth = 0.12; for (const o of [-0.72, 0.72]) { traceLine(g, offsetLine(r.p, o)); g.stroke(); }
  }
  correct('top');
  yield dry(); g.imageSmoothingEnabled = true;
  {
    const k = 4, ao = cpuCanvas(Math.ceil(W / k), Math.ceil(H / k)), ag = ao.getContext('2d'), as = s / k;
    // blurred once as a whole, and at a quarter of the size: a filter on the context would blur the full canvas again for every part
    ag.setTransform(as, 0, 0, as, -REG.x0 * as, -REG.z0 * as); ag.fillStyle = 'rgba(0,0,0,.6)';
    for (const b of BLD) { if (b.extra?.special === 'xueyuan') continue; for (const p of b.parts || [b.p]) { ag.beginPath(); tracePoly(ag, p); ag.fill(); } }
    for (const pod of XY_PODS) { ag.beginPath(); tracePoly(ag, pod.p); ag.fill(); }
    spreadShade(g, ao, k, s * 3.2, 0.55);
  }
  yield dry();
  g.setTransform(1, 0, 0, 1, 0, 0);
  { // towards the edge the campus fades into the map around it
    const bw = Math.round(s * 120);
    // The fade is so soft that an eighth of the size will do; the wide blur is slow at full size.
    const k = 8, bs = bw / k, msk = cpuCanvas(Math.ceil(W / k), Math.ceil(H / k)), xg = msk.getContext('2d'); xg.filter = `blur(${Math.round(bs / 2.5)}px)`; xg.fillStyle = '#fff'; xg.fillRect(bs * 0.9, bs * 0.9, W / k - bs * 1.8, H / k - bs * 1.8);
    const far = Math.round(bw * 2.2); g.save(); g.beginPath(); g.rect(0, 0, W, H); g.rect(far, far, W - 2 * far, H - 2 * far); g.clip('evenodd'); // further in nothing changes
    g.globalCompositeOperation = 'destination-in'; g.drawImage(msk, 0, 0, W, H);
    g.globalCompositeOperation = 'destination-over'; g.drawImage(OUTER.canvas, (REG.x0 - OREG.x0) * OUTER.s, (REG.z0 - OREG.z0) * OUTER.s, REGW * OUTER.s, REGH * OUTER.s, 0, 0, W, H); g.restore(); }
  dry(); GROUND = { canvas: cv, s, W, H };
}

// The stretches of a line that lie over water: [from, to, lengths along the line].
function wetRuns(p) {
  const cum = cumLen(p), L = cum[cum.length - 1], out = []; let run = null;
  for (let s = 0; s <= L; s += 0.8) { const q = sampleAt(p, cum, s); if (inWater(q.x, q.z)) { if (run) run[1] = s; else out.push(run = [s, s, cum]); } else run = null; }
  return out;
}
// Lay a shade that was drawn k times smaller over the ground, softened by `blur` pixels of the ground canvas.
function spreadShade(g, shade, k, blur, alpha) {
  const soft = cpuCanvas(shade.width, shade.height), sg = soft.getContext('2d'); sg.filter = `blur(${(blur / k).toFixed(2)}px)`; sg.drawImage(shade, 0, 0);
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = alpha; g.drawImage(soft, 0, 0, shade.width * k, shade.height * k); g.restore();
}

let STADIUM = null;
const COURTS = [];
let SPORTS_PITCHES = sportsPitches(D.pi);
let COURT_MASK_CANVAS=null;
let TRACK_FIELD = null;
function paintSports(g) {
  COURTS.length=0;
  COURT_MASK_CANVAS=null;
  const line = (w = 0.12) => { g.strokeStyle = 'rgba(245,245,240,.95)'; g.lineWidth = w; };
  const stad = D.pi.find((o) => o.k === 'stadium');
  if (stad) {
    let best = null, bd = 1e9;
    for (const q of D.pi) { if (q.s !== 'soccer') continue; const c = pCentroid(q.p), d = Math.hypot(c[0] - 205, c[1] - 525); if (d < bd) { bd = d; best = q; } }
    TRACK_FIELD = best;
  }
  for (const q of SPORTS_PITCHES) {
    if (q.k === 'swimming_pool') continue;
    const ob = obb(q.p);
    g.save(); g.translate(ob.cx, ob.cz); g.rotate(ob.ang);
    const L = ob.L, W = ob.W;
    if (q.k === 'stadium') { g.restore(); continue; }
    if (q === TRACK_FIELD) {
      STADIUM = ob;
      const st = 84.39 / 2, r0 = 36.5, r1 = r0 + 8 * 1.22;
      const track = (r) => { g.beginPath(); g.moveTo(-st, -r); g.lineTo(st, -r); g.arc(st, 0, r, -Math.PI / 2, Math.PI / 2); g.lineTo(-st, r); g.arc(-st, 0, r, Math.PI / 2, Math.PI * 1.5); g.closePath(); };
      // Synthetic surfaces: the home straight and its apron up to the stand are one deep blue field, the ends paler.
      track(r1 + 0.7); g.fillStyle = '#7f86c9'; g.fill();
      track(r0); g.fillStyle = '#7178c0'; g.fill();
      g.fillStyle = '#4d52a3'; g.fillRect(-67.5, 34.6, 135, STADIUM_STAND.frontOffset - 32.2);
      g.fillStyle = '#565cad'; for (const sg of [-1, 1]) g.fillRect(sg > 0 ? 53.2 : -68.2, -34.6, 15, 69.2);
      g.fillStyle = '#24386a'; g.fillRect(-L / 2 - 1, -W / 2 - 1, L + 2, W + 2);
      for (let i = 0; i < 12; i++) { g.fillStyle = i % 2 ? '#1f4f2d' : '#275a36'; g.fillRect(-L / 2 + i * L / 12, -W / 2, L / 12 + 0.05, W); }
      line(0.1); for (let k = 0; k <= 8; k++) { track(r0 + k * 1.22); g.stroke(); }
      line(0.14); g.strokeRect(-52.5, -34, 105, 68); g.beginPath(); g.moveTo(0, -34); g.lineTo(0, 34); g.stroke(); g.beginPath(); g.arc(0, 0, 9.15, 0, 7); g.stroke();
      for (const sgn of [-1, 1]) { g.strokeRect(sgn > 0 ? 52.5 - 16.5 : -52.5, -20.15, 16.5, 40.3); g.strokeRect(sgn > 0 ? 52.5 - 5.5 : -52.5, -9.16, 5.5, 18.32); }
      g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect(st - 0.1, r0, 0.2, 8 * 1.22);
    } else if (q.s === 'tennis') {
      g.fillStyle = '#8f98cc'; g.fillRect(-L / 2, -W / 2, L, W);
      const along = W < 30; const n = along ? Math.max(1, Math.round(L / 36)) : Math.max(1, Math.floor(L / 18.3));
      for (let i = 0; i < n; i++) {
        g.save();
        if (along) g.translate(-L / 2 + (i + 0.5) * L / n, 0); else { g.translate(-L / 2 + (i + 0.5) * L / n, 0); g.rotate(Math.PI / 2); }
        g.fillStyle = '#5a55a2'; g.fillRect(-11.885, -5.485, 23.77, 10.97); line(0.08);
        g.strokeRect(-11.885, -5.485, 23.77, 10.97); g.strokeRect(-11.885, -4.115, 23.77, 8.23);
        g.beginPath(); g.moveTo(-6.4, 0); g.lineTo(6.4, 0); g.moveTo(-6.4, -4.115); g.lineTo(-6.4, 4.115); g.moveTo(6.4, -4.115); g.lineTo(6.4, 4.115); g.stroke();
        g.restore();
        COURTS.push({ type: 'tennis', ob, i, n, along });
      }
    } else if (q.s === 'volleyball') {
      g.fillStyle='#d3ab9a';g.fillRect(-L/2,-W/2,L,W);
      g.fillStyle='#5a94a8';g.fillRect(-9,-4.5,18,9);line(.08);g.strokeRect(-9,-4.5,18,9);
      g.beginPath();for(const u of [-3,0,3]){g.moveTo(u,-4.5);g.lineTo(u,4.5);}g.stroke();
      COURTS.push({type:'volleyball',ob});
    } else if (q.s === 'basketball') {
      // North campus, the ten courts north of the football pitch, and the seven faded ones south of it.
      const [border, court, key] = ob.cz < 0 ? ['#a5503f', '#6b77a6', '#bf696d'] : ob.cz < 450 ? ['#d3ab9a', '#5fa19f', '#cf9484'] : ['#c79888', '#748f78', '#c98a80'];
      g.fillStyle = border; g.fillRect(-L / 2, -W / 2, L, W);
      const cl = Math.min(28, L - 2), cw = Math.min(15, W - 2);
      g.fillStyle = court; g.fillRect(-cl / 2, -cw / 2, cl, cw);
      g.fillStyle = key; for (const sg of [-1, 1]) g.fillRect(sg > 0 ? cl / 2 - 5.8 : -cl / 2, -2.45, 5.8, 4.9);
      if (ob.cz > 0) { g.fillStyle = '#d9d4c4'; g.beginPath(); g.arc(0, 0, 1.8, 0, 7); g.fill(); }
      line(0.08); g.strokeRect(-cl / 2, -cw / 2, cl, cw);
      g.beginPath(); g.moveTo(0, -cw / 2); g.lineTo(0, cw / 2); g.stroke(); g.beginPath(); g.arc(0, 0, 1.8, 0, 7); g.stroke();
      for (const sg of [-1, 1]) { g.beginPath(); g.arc(sg * (cl / 2 - 1.575), 0, 6.75, sg > 0 ? Math.PI * 0.6 : -Math.PI * 0.4, sg > 0 ? Math.PI * 1.4 : Math.PI * 0.4); g.stroke(); g.strokeRect(sg > 0 ? cl / 2 - 5.8 : -cl / 2, -2.45, 5.8, 4.9); }
      COURTS.push({ type: 'basketball', ob, cl });
    } else if (q.s === 'soccer') {
      for (let i = 0; i < 18; i++) { g.fillStyle = i % 2 ? '#1f4c2c' : '#295a39'; g.fillRect(-L / 2 + i * L / 18, -W / 2, L / 18 + 0.05, W); }
      g.fillStyle = '#3c4d96'; g.beginPath(); g.arc(0, 0, 4, 0, 7); g.fill();
      line(0.16); g.strokeRect(-L / 2 + 1.5, -W / 2 + 1.5, L - 3, W - 3); g.beginPath(); g.moveTo(0, -W / 2 + 1.5); g.lineTo(0, W / 2 - 1.5); g.stroke(); g.beginPath(); g.arc(0, 0, 7.3, 0, 7); g.stroke();
      for (const sg of [-1, 1]) { g.strokeRect(sg > 0 ? L / 2 - 15.5 : -L / 2 + 1.5, -16.5, 14, 33); g.strokeRect(sg > 0 ? L / 2 - 6 : -L / 2 + 1.5, -7.5, 4.5, 15); }
      COURTS.push({ type: 'soccer', ob });
    } else {
      g.fillStyle = '#6e9d58'; g.fillRect(-L / 2, -W / 2, L, W);
    }
    g.restore();
  }
}
function tracePolyLocal(g, p, ob) { const c = Math.cos(-ob.ang), s = Math.sin(-ob.ang); const q = p.map(([x, z]) => { const dx = x - ob.cx, dz = z - ob.cz; return [dx * c - dz * s, dx * s + dz * c]; }); tracePoly(g, q); }
function hardCourtAt(x,z) {
  return COURTS.some(c=>{
    if(!['basketball','tennis','volleyball'].includes(c.type))return false;
    const ob=c.ob,dx=x-ob.cx,dz=z-ob.cz;
    return Math.abs(dx*ob.ux+dz*ob.uz)<=ob.L/2+.4&&Math.abs(-dx*ob.uz+dz*ob.ux)<=ob.W/2+.4;
  });
}
function courtMaskCanvas() {
  if(COURT_MASK_CANVAS)return COURT_MASK_CANVAS;
  const c=cpuCanvas(Math.round(REGW),Math.round(REGH)),g=c.getContext('2d');
  g.translate(-REG.x0,-REG.z0);g.fillStyle=g.strokeStyle='#fff';g.lineWidth=.8;
  // Blue: brick paving, for the ground shader to lay setts on. White: courts.
  g.fillStyle='#00f';for(const q of HARD_GROUND)if(q.brick){g.beginPath();tracePoly(g,q.p);g.fill();}g.fillStyle='#fff';
  for(const q of HARD_GROUND)if(q.turf){g.beginPath();tracePoly(g,q.p);g.fill();}   // synthetic turf keeps its colour all year
  const seen=new Set();
  for(const court of COURTS){
    if(court.type==='soccer'||seen.has(court.ob))continue;seen.add(court.ob);
    const ob=court.ob;g.beginPath();tracePoly(g,rectPoly(ob.cx,ob.cz,ob.L,ob.W,ob.ang));g.fill();g.stroke();
  }
  COURT_MASK_CANVAS=c;return c;
}

let MASK = null, HARD_GROUND = [];
const PITCH_MAX = 15000; // the largest "pitch" is the outline of the whole sports ground, woods and all
function buildMask(live = false) {
  const c = cpuCanvas(REGW, REGH), g = c.getContext('2d');
  g.setTransform(1, 0, 0, 1, -REG.x0, -REG.z0); g.lineJoin = g.lineCap = 'round';
  g.fillStyle = g.strokeStyle = '#fff';
  for (const b of BLD) { if (b.extra?.special === 'xueyuan') continue; for (const p of groundFootprints(b)) { g.beginPath(); tracePoly(g, p); g.fill(); g.lineWidth = 5; g.stroke(); } }
  for (const pod of XY_PODS) { g.beginPath(); tracePoly(g, pod.p); g.fill(); g.lineWidth = 6; g.stroke(); }
  for (const l of XY_LINKS) { g.beginPath(); tracePoly(g, l); g.fill(); g.lineWidth = 5; g.stroke(); }
  for (const w of WATERS) { g.beginPath(); for (const o of w.outer) tracePoly(g, o); for (const i of w.inner) tracePoly(g, i); g.fill('evenodd'); g.lineWidth = 2.5; g.stroke(); }
  for (const r of D.r) { traceLine(g, r.p); g.lineWidth = roadW(r) + 2.5; g.stroke(); }
  for (const r of D.pa) { traceLine(g, r.p); g.lineWidth = pathW(r) + 1.2; g.stroke(); }
  for (const q of SPORTS_PITCHES) { if (live && Math.abs(pArea(q.p)) > PITCH_MAX) continue; g.beginPath(); tracePoly(g, q.p); g.fill(); }
  for (const q of D.sq) { g.beginPath(); tracePoly(g, q.p); g.fill(); }
  for (const q of HARD_GROUND) { if (q.p) { g.beginPath(); tracePoly(g, q.p); g.fill(); } else { traceLine(g, q.line); g.lineWidth = q.w + 1; g.stroke(); } }
  for(const p of [NE.site,NE.beds,NE.wenzhengYard].filter(Boolean)){g.beginPath();tracePoly(g,p);g.fill();}
  for (const l of D.lu) if (l.k === 'parking' || l.k === 'railway') { g.beginPath(); tracePoly(g, l.p); g.fill(); }
  for (const p of OUT_BLD) { g.beginPath(); tracePoly(g, p); g.fill(); g.lineWidth = 4; g.stroke(); }
  g.beginPath(); tracePoly(g, PLAZAS.gate); g.fill(); g.beginPath(); tracePoly(g, PLAZAS.xueyuan); g.fill();
  for (const q of GATE_FORE) { g.beginPath(); tracePoly(g, q); g.fill(); }
  g.beginPath(); g.arc(PLAZAS.rondo[0], PLAZAS.rondo[1], PLAZAS.rondo[2] + 2, 0, 7); g.fill();
  const d = g.getImageData(0, 0, REGW, REGH).data, a = new Uint8Array(REGW * REGH);
  for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3] > 20 ? 1 : 0;
  MASK = a;
}
const blocked = (x, z) => { const ix = Math.floor(x - REG.x0), iz = Math.floor(z - REG.z0); if (ix < 0 || iz < 0 || ix >= REGW || iz >= REGH) return true; return MASK[iz * REGW + ix] === 1; };
const inWater = (() => {
  const exact = (x, z) => { for (const w of WATERS) { if (x < w.bb[0] || x > w.bb[2] || z < w.bb[1] || z > w.bb[3]) continue; let ins = false; for (const o of w.outer) if (pip(x, z, o)) ins = true; for (const i of w.inner) if (pip(x, z, i)) ins = false; if (ins) return true; } return false; };
  // Answers per 4 m cell. Cells a shoreline passes through are worked out exactly each time; the others have one answer.
  // The corrections swap WATERS (and the legacy pass swaps it back), so every list has cells of its own.
  const C = 4, UNKNOWN = 0, DRY = 1, WET = 2, SHORE = 3, grids = new Map(); let x0, z0, nx, nz, cell = null, of = null;
  const build = () => {
    const rings = WATERS.flatMap((w) => w.outer.concat(w.inner)), bb = pBox(rings.flat());
    x0 = bb[0] - C; z0 = bb[1] - C; nx = Math.ceil((bb[2] - x0) / C) + 1; nz = Math.ceil((bb[3] - z0) / C) + 1; cell = new Uint8Array(nx * nz);
    const lines = rings.concat(WATERS.map((w) => [[w.bb[0], w.bb[1]], [w.bb[2], w.bb[1]], [w.bb[2], w.bb[3]], [w.bb[0], w.bb[3]]]));
    for (const p of lines) for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.5) || 1;
      for (let k = 0; k <= n; k++) {
        const x = a[0] + (b[0] - a[0]) * k / n - x0, z = a[1] + (b[1] - a[1]) * k / n - z0;
        for (const dx of [-1, 1]) for (const dz of [-1, 1]) { const u = Math.floor((x + dx) / C), v = Math.floor((z + dz) / C); if (u >= 0 && v >= 0 && u < nx && v < nz) cell[v * nx + u] = SHORE; }
      }
    }
  };
  return (x, z) => {
    if (of !== WATERS) { const g = grids.get(of = WATERS); if (g) [x0, z0, nx, nz, cell] = g; else { build(); grids.set(of, [x0, z0, nx, nz, cell]); } }
    const u = Math.floor((x - x0) / C), v = Math.floor((z - z0) / C);
    if (!(u >= 0 && v >= 0 && u < nx && v < nz)) return false;
    const k = v * nx + u;
    if (cell[k] === UNKNOWN) cell[k] = exact(x, z) ? WET : DRY;
    return cell[k] === SHORE ? exact(x, z) : cell[k] === WET;
  };
})();
const inCampus = (x, z) => pip(x, z, CAMPUS);

let XY = (() => {
  const ribbon = (line, w) => { const curve = new THREE.CatmullRomCurve3(line.map(p => new THREE.Vector3(p[0], 0, p[1])), false, 'centripetal'); const p = curve.getPoints(36).map(p => [p.x, p.z]); return offsetLine(p, w / 2).concat(offsetLine(p, -w / 2).reverse()); };
  return {
    labs: [
      { p: [[-202, -672], [-108, -672], [-124, -600], [-202, -622]], hole: [[-185, -650], [-121, -650], [-134, -617]], fl: 5, roof: 'glass' },
      { p: [[-232, -574], [-131, -574], [-149, -500], [-176, -500], [-232, -525]], hole: [[-214, -551], [-147, -551], [-159, -520]], fl: 5, roof: 'louver' },
    ],
    pods: [
      ribbon([[-116, -652], [-90, -648], [-66, -655], [-55, -677]], 18),
      ribbon([[-128, -611], [-106, -605], [-96, -590], [-103, -564], [-115, -552], [-144, -551]], 18),
      ribbon([[-158, -520], [-142, -509], [-132, -495], [-129, -476]], 18),
    ],
    glass: [
      [[-113, -643], [-94, -638], [-106, -612], [-126, -616]],
      [[-130, -593], [-112, -590], [-115, -575], [-134, -575]],
      [[-147, -543], [-133, -539], [-145, -511], [-158, -516]],
      [[-174, -500], [-148, -500], [-148, -477], [-174, -477]],
      [[-95, -691], [-75, -691], [-75, -677], [-95, -677]],
    ],
    plaza: chaikin([[-96, -641], [-47, -649], [-30, -627], [-47, -598], [-55, -572], [-24, -550], [-21, -516], [-33, -474], [-66, -457], [-104, -462], [-122, -477], [-121, -511], [-89, -548], [-78, -581], [-88, -608]], 2),
    lawns: [[-62, -623, 8], [-71, -526, 11.5], [-105, -524, 6.5], [-77, -488, 15]],
  };
})();
let XY_PODS = XY.pods.map((p) => ({ p, fl: 5 }));
let XY_LINKS = XY.labs.map((l) => l.p).concat(XY.glass);
PLAZAS.xueyuan = XY.plaza; PLAZAS.xyLawns = XY.lawns;
const solidFootprints = (b) => (b.extra?.special === 'xueyuan' ? XY_PODS.map((q) => q.p).concat(XY_LINKS) : b.parts || [b.p]);
// Second half of the corrections: what this file lays out itself.
function correctLayout() {
  Object.assign(LEGACY, readVars(LATE_VARS), { SPORTS_PITCHES: sportsPitches(LEGACY.D.pi), TEACH_TREES: [], NO_TREE: [], LIB_TREES: [], OUT_BLD: [], TREES: [], BUSH_GRID: null, HARD_GROUND: [] });
  CORR.layout(); HARD_GROUND = CORR.hard; CORR.survey();
}
function bandedPod(poly, floors, fh) {
  const inner = insetPoly(poly, 0.75);
  for (let f = 0; f < floors; f++) {
    const y = f * fh;
    addWalls('trim:white', poly, y + fh - 0.72, y + fh);
    addCap('trim:white', poly, y + fh, false, [inner]); addCap('trim:white', poly, y + fh - 0.72, true, [inner]);
    addWalls('f:ribbonGlass', inner, y, y + fh - 0.72, 'abs');
  }
  addCap('roof:mid', inner, floors * fh - 0.72 + 0.02);
  addParapet('trim:white', poly, floors * fh, 0.7, 0.22);
}
function buildXueyuan(b) {
  if (XY.raise) { XY.raise(correctionKit(), b); return; }
  const fh = 4.3, H = 5 * fh;
  for (const L of XY.labs) {
    const h = L.fl * fh;
    for (let f = 0; f < L.fl; f++) { const y = f * fh; addWalls('trim:white', L.p, y + fh - 0.72, y + fh); addWalls('f:ribbonGlass', insetPoly(L.p, 0.6), y, y + fh - 0.72, 'abs'); addCap('trim:white', L.p, y + fh - 0.72, true, [insetPoly(L.p, 0.6)]); }
    addWalls('plinth', insetPoly(L.p, -0.05), 0, 0.7);
    addWalls('f:labw', L.hole, 0, h, undefined, true);
    addCap('roof:mid', L.p, h, false, [L.hole]);
    addParapet('trim:white', L.p, h, 1.0); addWalls('trim:white', L.hole, h, h + 1.0, undefined, true); addWalls('trim:white', insetPoly(L.hole, -0.3), h, h + 1.0); addCap('trim:white', insetPoly(L.hole, -0.3), h + 1.0, false, [L.hole]);
    const bb = pBox(L.p), cz = (bb[1] + bb[3]) / 2;
    for (let k = 0; k < 16; k++) { const x = rr(bb[0] + 4, bb[2] - 4), z = rr(bb[1] + 3, bb[3] - 3); if (pip(x, z, L.p) && !pip(x, z, insetPoly(L.hole, -3)) && pip(x + 3, z, L.p) && pip(x - 3, z, L.p)) addBox('equip', x, h, z, rr(2, 6), rr(1.5, 4), rr(1, 2.6), 0, 'equip'); }
    void cz;
    if (L.roof === 'glass') {
      const hb = pBox(L.hole);
      addCap('glass:roof', insetPoly(L.hole, -0.1), h - 0.3);
    } else {
      addCap('glass:roof', L.hole, h - 0.6);
    }
    // Skylight ribs terminate on the triangular atrium boundary (r07 / s21).
    const [a, c, d] = L.hole;
    for (let t = 0.04; t < 1; t += L.roof === 'glass' ? 0.055 : 0.035) {
      addBeam(L.roof === 'glass' ? 'white' : 'trim:dark', [lerp(a[0], c[0], t), h - 0.1, lerp(a[1], c[1], t)], [lerp(a[0], d[0], t), h - 0.1, lerp(a[1], d[1], t)], L.roof === 'glass' ? 0.22 : 0.45);
    }
    for (let t = 0.15; t < 1; t += 0.15) addBeam('metal', [lerp(a[0], d[0], t), h, lerp(a[1], d[1], t)], [lerp(c[0], d[0], t), h, lerp(c[1], d[1], t)], 0.16);
    const serviceRing = insetPoly(L.p, 4.5);
    for (let j = 0; j < serviceRing.length; j++) {
      const a = serviceRing[j], c = serviceRing[(j + 1) % serviceRing.length], len = Math.hypot(c[0] - a[0], c[1] - a[1]);
      addBeam('equip', [a[0], h + 0.7, a[1]], [c[0], h + 0.7, c[1]], 0.4);
      for (let t = 3; t < len - 3; t += 4.5) {
        const x = lerp(a[0], c[0], t / len), z = lerp(a[1], c[1], t / len);
        if (pip(x, z, insetPoly(L.hole, -2))) continue;
        addBox('equip', x, h, z, 2.6, 1.7, 1.05, Math.atan2(c[1] - a[1], c[0] - a[0]));
        addCyl('metal', x, h + 1.05, z, 0.46, 0.38, 8);
        addCyl('white', x + 0.9, h, z + 0.6, 0.18, 2.1, 6);
      }
    }
  }
  for (const P of XY.pods) bandedPod(P, 5, fh);
  for (const gp of XY.glass) { addWalls('f:glass', gp, 0, H + 0.4); addCap('glass:roof', gp, H + 0.4); addParapet('trim:white', gp, H + 0.4, 0.5, 0.3); }
  for (const P of XY.pods) roofClutter(insetPoly(P, 2), H - 0.68, 20);
  addSign('学院实验楼', -60, 3.0, -661, 0.99, 0.12, 2.0, { color: '#3a3f44', family: '"Noto Sans SC", sans-serif', weight: 700, metal: 0.1 });
  for (const r of [15, 20, 25]) {
    const pts = []; for (let i = 0; i <= 32; i++) { const a = -Math.PI * 0.36 + i / 32 * Math.PI * 0.72; pts.push([-54 + Math.cos(a) * r, -561 + Math.sin(a) * r]); }
    addRibbon('stoneWarm', pts, 0.85, 0, 0.45);
  }
  b.h = H + 1.3; b.area = XY.labs.reduce((a, q) => a + Math.abs(pArea(q.p)), 0) + XY.pods.reduce((a, q) => a + Math.abs(pArea(q)), 0);
}
// Plant by the kind of building that is being raised; see roofKit.js.
function roofClutter(p, y, n, opt) { ROOF(p, y, opt); }
function buildGeneric(b, idx) {
  if (/教学楼[A-E]/.test(b.name)) { buildAcademic(b); return; }
  if (b.parts) { b.h = Math.max(...b.parts.map((p) => { const bar = outlineBuilding({ ...b, p, parts: undefined }); buildGeneric(bar); return bar.h; })); return; }
  const c = b.cls, h = b.h;
  addWalls('f:' + c.st, b.p, 0, h);
  addWalls('plinth', insetPoly(b.p, -0.05), 0, 0.65);
  if (c.hip) {
    addParapet(c.trim, b.p, h, 0.45, 0.25);
    const ob = obb(b.p); addHipRoof(c.roof, b.p, h + 0.45, Math.min(3.4, ob.W * 0.22), Math.min(5.5, ob.W * 0.32));
    b.h = h + 3.6;
  } else {
    addCap(c.roof, b.p, h);
    addParapet(c.trim, b.p, h, c.ph || 1.1);
    if (b.area > 400) roofClutter(b.p, h, Math.min(12, Math.round(b.area / 380)));
  }
  if (/^dorm/.test(c.st)) {
    const e = edgeFacing(b.p, b.c[0] + 30, b.c[1] + 30, 12);
    if (e && !b.doors) for (let t = 0.25; t < 0.8; t += 0.5) addBox('trim:white', e.a[0] + (e.b[0] - e.a[0]) * t + e.nx * 1.2, 2.9, e.a[1] + (e.b[1] - e.a[1]) * t + e.nz * 1.2, 4, 2.4, 0.25, Math.atan2(e.dz, e.dx), 'trim:white');
    dormDetails(b, h);
  }
  if (hasEntrance(b, h)) addEntrance(b);
  if (c.st === 'canteen') {
    const e = edgeFacing(b.p, b.c[0] - 60, b.c[1] + 60, 15), a = Math.atan2(e.dz, e.dx);
    for (let t = 3; t < e.len - 2; t += 4.2) addBox('stoneWarm', e.a[0] + e.dx * t + e.nx * 0.3, 1, e.a[1] + e.dz * t + e.nz * 0.3, 0.38, 0.65, h - 1, a);
    addBox('f:ribbonGlass', e.mx + e.nx * 0.2, 0.4, e.mz + e.nz * 0.2, 13, 0.4, 4.1, a);
    addBox('trim:white', e.mx + e.nx * 2.2, 4.6, e.mz + e.nz * 2.2, 16, 4.4, 0.4, a);
    for (const u of [-6.5, 6.5]) addCyl('metal', e.mx + e.dx * u + e.nx * 3.8, 0, e.mz + e.dz * u + e.nz * 3.8, 0.18, 4.6, 8);
  }
}
// White ribbons over a closed ground floor (t24 and the school's photographs of March 2026). Floor count and, for the
// clinical centre, the height are published; the split into panels and glass is read off the pictures.
function buildResearchCenter(b) {
  const clinical = b.extra.researchId === 'clinical', band = clinical ? 4 : 3.6, fh = b.cls.h ? (b.cls.h - band) / b.cls.fl : b.cls.fh, roof = fh * b.cls.fl;
  const w = ribbonWall(b.p, 0, b.cls.fl, { closed: true, round: clinical ? 0 : 3.5, fh, sill: 1.1, head: clinical ? 0.85 : 0.95, band, finDrop: 0.32, ground: 'solid', panel: '#f6f6f3', bw: 1.1, transom: 0.3, mull: '#2f373c',
    glass: clinical ? ['#2f5f57', '#83aca5'] : ['#2f4a5c', '#6c8ea2'], lit: 0.34, ...RESEARCH_CENTERS[b.extra.researchId].wall });
  addCap(ROOF.skinKey('roof:slab'), w.line, roof); ROOF(w.line, roof, clinical ? {} : { zones: CHEMISTRY_ROOF.map((q, i) => ({ p: researchGroundTrace(RESEARCH_CENTERS.chemistry, q), ...(i ? {} : { arms: 4.6, armSides: [-1], stairs: 0 }) })) });
  if (b.extra.researchId === 'chemistry') NO_TREE.push(CHEMISTRY_COURT);
  b.h = w.top; b.finish?.(correctionKit(), b);
}
function buildCoveredLab(b) {
  const h=b.h,clearance=b.coveredPassage.modelClearance,key='f:'+b.cls.st;
  for(const p of b.groundParts){addWalls(key,p,0,clearance,'abs');addWalls('plinth',insetPoly(p,-0.04),0,0.65);}
  addWalls(key,b.p,clearance,h,'abs');
  addCap('concrete',b.coveredPassage.opening,clearance,true);
  addCap(b.cls.roof,b.p,h);addParapet(b.cls.trim,b.p,h,b.cls.ph||1.1);
  roofClutter(b.p,h,4);
}
// Main entrance on the face nearest a road.
let NO_TREE = [];
const hasEntrance = (b, h = b.h) => !/^dorm/.test(b.cls.st) && b.cls.st !== 'canteen' && b.area > 300 && h > 6;
function entranceSpot(b) {
  let best = null, bd = 1e9;
  for (const r of D.r) for (const q of r.p) {
    const d = Math.hypot(q[0] - b.c[0], q[1] - b.c[1]);
    if (d < bd && !pip(q[0], q[1], b.p)) { bd = d; best = q; }
  }
  const e = best && bd < 250 ? edgeFacing(b.p, best[0], best[1], 9) : edgeFacing(b.p, b.c[0] + 1, b.c[1] + 60, 9);
  if (!e || e.len < 9) return null;
  const a = Math.atan2(e.dz, e.dx), P = (u, v) => [e.mx + e.dx * u + e.nx * v, e.mz + e.dz * u + e.nz * v];
  return { e, a, P, clear: rectPoly(...P(0, 4), 10, 9, a) };
}
function addEntrance(b) {
  const spot = entranceSpot(b); if (!spot) return;
  const { e, a, P } = spot; LIGHTS_SET.push([P(-1.4, 1.8), P(1.4, 1.8), { r: 8, k: 0.6, soft: 3.4, high: 4.6 }]);
  if (/^实训楼/.test(b.name)) { // glass canopy on raked steel arms, a display strip and two plaques on grey-green brick (photo of 2024)
    const box = (key, u, v, y, L, W, H, cap) => { const [x, z] = P(u, v); addBox(key, x, y, z, L, W, H, a, cap); };
    box('stone', 0, 0.08, 0.1, 9, 0.12, 4, 'stone'); box('f:ribbonGlass', 0, 0.16, 0.12, 4.2, 0.1, 2.5); box('metal', 0, 0.2, 2.62, 4.5, 0.12, 0.14, 'metal');
    box('dark', 0, 0.2, 2.95, 8.4, 0.16, 0.62, 'dark'); for (const u of [2.75, 3.95]) box('gold', u, 0.17, 2.05, 1, 0.05, 0.5, 'gold'); box('stoneWarm', 0, 1.6, 0, 9.4, 3.2, 0.14, 'stoneWarm');
    // Tapered grey arms rise outwards from a wall beam, tubes across them, green glass on spider fittings above.
    const at = (u, v, y) => { const [x, z] = P(u, v); return [x, y, z]; }, lift = (v) => 3.95 + v * 0.27, steel = 'canopySteel', low = QUALITY === 'low'; MAT[steel] ||= plainMat('#5b6a69', { roughness: 0.5, metalness: 0.15 }); MAT.canopyEdge ||= plainMat('#7fae9f', { roughness: 0.25 });
    box(steel, 0, 0.22, 3.72, 9, 0.16, 0.34, steel);
    for (let k = -2; k <= 2; k++) {
      const u = k * 2.15, S = buf(steel), q = (s) => [at(u + s, 0.2, 3.72), at(u + s, 2.75, lift(2.75) - 0.16), at(u + s, 2.75, lift(2.75)), at(u + s, 0.2, lift(0.2))], l = q(-0.05), r = q(0.05); S.cur = OWNER;
      S.quadO(...l, -e.dx, 0, -e.dz); S.quadO(...r, e.dx, 0, e.dz); S.quadO(l[0], r[0], r[1], l[1], 0, -1, 0); S.quadO(l[3], r[3], r[2], l[2], 0, 1, 0); S.quadO(l[1], r[1], r[2], l[2], e.nx, 0, e.nz);
      if (!low) for (const v of [0.8, 1.7, 2.68]) for (const s of [-1, 1]) addBeam('metal', at(u, v, lift(v)), at(u + s * 0.24, v + 0.05, lift(v) + 0.2), 0.04);
    }
    for (const v of [0.75, 1.6, 2.5]) addBeam(steel, at(-4.4, v, lift(v) - 0.04), at(4.4, v, lift(v) - 0.04), 0.075);
    const G = (v0, v1, u0, u1, o, key, up) => { const Q = buf(key); Q.cur = OWNER; Q.quadO(...[[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([u, v]) => at(u, v, lift(v) + o)), 0, up, 0); };
    for (const s of [-1, 1]) G(0.2, 3.15, -4.7, 4.7, s > 0 ? 0.24 : 0.215, 'glass:roof', s);
    for (const [a, b] of [[at(-4.7, 3.15, lift(3.15) + 0.227), at(4.7, 3.15, lift(3.15) + 0.227)], ...[-4.7, -1.57, 1.57, 4.7].map((u) => [at(u, 0.2, lift(0.2) + 0.227), at(u, 3.15, lift(3.15) + 0.227)])]) addBeam('canopyEdge', a, b, 0.035);
    NO_TREE.push(spot.clear); return;
  }
  { const [x, z] = P(0, 0.07); addBox('f:ribbonGlass', x, 0.12, z, 4.2, 0.1, 2.85, a); }
  for (const u of [-2.17, 2.17]) { const [x, z] = P(u, 0.1); addBox('metal', x, 0.12, z, 0.14, 0.2, 3.0, a); }
  for (const u of [-0.7, 0.7]) { const [x, z] = P(u, 0.13); addBox('metal', x, 0.12, z, 0.06, 0.08, 2.85, a); }
  { const [x, z] = P(0, 0.1); addBox('metal', x, 2.97, z, 4.48, 0.2, 0.16, a); }
  { const [x, z] = P(0, 1.55); addBox('trim:white', x, 3.35, z, 6.4, 3.1, 0.3, a, 'trim:white'); }
  for (const u of [-2.9, 2.9]) { const [x, z] = P(u, 2.85); addCyl('metal', x, 0, z, 0.1, 3.35, 10); }
  { const [x, z] = P(0, 1.6); addBox('stoneWarm', x, 0, z, 6.8, 3.2, 0.14, a, 'stoneWarm'); }
  NO_TREE.push(spot.clear);
  const name = (b.name || '').split(' / ')[0].replace(/^[A-Z]\s*/, '');
  if (name && name.length <= 8 && !/[（(]/.test(name)) { const [x, z] = P(0, 3.11); addSign(name, x, 3.5, z, e.nx, e.nz, 0.36, { color: '#3a3f44', family: '"Noto Sans SC", sans-serif', weight: 700, metal: 0.1 }); }
}
function academicRoof(p, h) {
  for (let i = 0; i < p.length; i++) {
    const e = edgeOutward(p, i); if (e.len < 25) continue;
    const a = Math.atan2(e.dz, e.dx);
    addBox('trim:grey', e.mx - e.nx * 1.4, h + 1.9, e.mz - e.nz * 1.4, e.len - 2, 0.35, 0.35, a);
    for (let t = 2; t < e.len - 1; t += 3.2) {
      const x = e.a[0] + e.dx * t, z = e.a[1] + e.dz * t;
      addBeam('trim:white', [x, h + 2, z], [x - e.nx * 4, h + 2, z - e.nz * 4], 0.22);
      if (Math.round(t / 3.2) % 3 === 0) addBox('trim:white', x - e.nx * 1.4, h, z - e.nz * 1.4, 0.35, 0.35, 2.1, a);
    }
  }
}
function buildAcademic(b) {
  const h = /教学楼C/.test(b.name) ? 16.5 : b.h, parts = b.parts || [b.front?.length ? b.front : b.p], body = b.parts?.body || 4, roof = b.parts?.roof || [];
  // Stair tower rising above the roof: stone shaft, a glazed top storey in a white frame (r38).
  // The corner towers of 求实楼 and 求新楼 are whole bays, so they keep the window grid below the roof line.
  const glassTop = (tp, ang, big) => {
    if (big) { addWalls('f:teach', tp, 0, h); addWalls('plinth', tp, 0, 0.5); addWalls('f:stone', tp, h, h + 1.4); }
    else addWalls('f:stone', tp, 0, h + 1.4);
    addCap('roof:mid', tp, h + 1.4);
    addWalls('f:ribbonGlass', insetPoly(tp, 0.6), h + 1.4, h + 5.2);
    for (const q of tp) addBox('trim:white', q[0], h + 1.2, q[1], 0.5, 0.5, 4.3, ang);
    if (big) { addCap('roof:mid', tp, h + 5.4); addParapet('trim:white', tp, h + 5.4, 0.55, 0.35); }
    else addCap('trim:white', tp, h + 5.4);
  };
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i], ob = obb(p);
    if (i >= body) { glassTop(p, ob.ang, true); continue; }
    addWalls(b.parts ? 'f:teach' : 'stoneFacade', p, 0, h); addWalls('plinth', p, 0, 0.5);
    addCap(roof[i] || 'roof:dark', p, h); addParapet('trim:grey', p, h, 0.6, 0.3);
    if (b.parts && i < 2) academicRoof(p, h);
    roofClutter(p, h, i < 2 ? 3 : 1);
    // Wings without a corner tower get a stair tower with a glazed top at the avenue end.
    if (b.parts && i < 2 && !b.parts.tw[i] && ob.L > 50) {
      const sg = ob.ux * -0.84 + ob.uz * -0.54 > 0 ? 1 : -1;
      const x = ob.cx + ob.ux * sg * (ob.L / 2 - 3.2), z = ob.cz + ob.uz * sg * (ob.L / 2 - 3.2);
      glassTop(rectPoly(x, z, 6.4, ob.W + 0.5, ob.ang), ob.ang);
    }
  }
  for (const [p, lh] of b.low || b.parts?.low || []) {
    addWalls(b.parts ? 'f:teach' : 'stoneFacade', p, 0, lh); addWalls('plinth', p, 0, 0.5); addCap('roof:dark', p, lh); addParapet('trim:grey', p, lh, 0.6, 0.3);
    if (!b.parts && lh > 6) for (let i = 0; i < p.length; i++) { const e = edgeOutward(p, i), a = Math.atan2(e.dz, e.dx); if (e.len > 12) for (const y of [1.1, 5]) addBox('f:ribbonGlass', e.mx + e.nx * 0.06, y, e.mz + e.nz * 0.06, e.len - 3, 0.12, 2.2, a); }
  }
  for (const p of b.parts?.bare || []) addCap('deck', insetPoly(p, 0.5), 0.03);
  // Garden courts inside the ring.
  if (b.parts) for (const court of b.parts.courts || [b.parts.court]) {
    const oc = obb(court);
    addCap('garden', insetPoly(court, 0.6), 0.03);
    addBox('deck', oc.cx, 0.02, oc.cz, oc.L - 1.2, 2.6, 0.04, oc.ang); addBox('deck', oc.cx, 0.02, oc.cz, 2.6, oc.W - 1.2, 0.04, oc.ang);
    for (const su of [-1, 1]) for (const sv of [-1, 1]) {
      const u = su * oc.L / 4, v = sv * oc.W / 4;
      TEACH_TREES.push(['camphor', oc.cx + oc.ux * u - oc.uz * v, oc.cz + oc.uz * u + oc.ux * v, 0.72]);
    }
  }
  if (b.parts) {
    b.area = b.parts.reduce((sum, p) => sum + Math.abs(pArea(p)), 0);
    b.h = h + 5.4;
    return;
  }

  // 求真楼: white two-storey portico, entrance steps and the statue on the forecourt axis.
  const F = TEACH_FORE;
  const e = F
    ? { mx: F.ob.cx + F.fx * F.f0, mz: F.ob.cz + F.fz * F.f0, nx: F.fx, nz: F.fz, dx: F.sx, dz: F.sz, len: F.ob.W }
    : edgeFacing(b.p, b.c[0] - 84, b.c[1] - 54, 10);
  const a = Math.atan2(e.dz, e.dx), width = Math.min(16, e.len - 2);
  for (const u of [-8, 0, 8]) addBox('f:ribbonGlass', e.mx + e.dx * u + e.nx * 0.06, 12.4, e.mz + e.dz * u + e.nz * 0.06, u === 0 ? 6.2 : 4.3, 0.12, 2.4, a);
  addBox('f:libPodium', e.mx + e.nx * 0.06, 1, e.mz + e.nz * 0.06, width - 2, 0.14, 3.8, a);
  for (let i = 0; i < 6; i++) addBox('stone', e.mx + e.nx * (3.8 - i * 0.5), 0, e.mz + e.nz * (3.8 - i * 0.5), width, 0.52, (i + 1) * 0.17, a);
  addBox('dark', e.mx + e.nx * 0.18, 5, e.mz + e.nz * 0.18, width - 3, 0.3, 5, a);
  addBox('trim:white', e.mx + e.nx * 2, 10.4, e.mz + e.nz * 2, width, 3.8, 0.45, a);
  for (const u of [-width / 2 + 0.5, width / 2 - 0.5]) addBox('trim:white', e.mx + e.dx * u + e.nx * 3, 1, e.mz + e.dz * u + e.nz * 3, 0.45, 0.45, 9.4, a);
  {
    const x = e.mx + e.nx * 11, z = e.mz + e.nz * 11;
    addBox('stoneWarm',x,0.05,z,1.7,1.7,0.9,a);
    // Simplified standing stone figure; facial likeness is not inferred.
    addCyl('stoneWarm',x,0.95,z,0.43,1.65,9,0.3);
    addCyl('stoneWarm',x,2.6,z,0.19,0.36,10,0.16);
    for (const s of [-1,1]) { addBeam('stoneWarm',[x+e.dx*s*0.25,2.37,z+e.dz*s*0.25],[x+e.dx*s*0.42,1.35,z+e.dz*s*0.42],0.15); }
  }
  if (F) {
    const D = F.f1 - F.f0, fa = Math.atan2(F.fz, F.fx), sa = Math.atan2(F.sz, F.sx), P = (f, s) => F.at(F.f0 + f, s);
    const rect = (f0, f1, s0, s1) => { const [x, z] = P((f0 + f1) / 2, (s0 + s1) / 2); return rectPoly(x, z, f1 - f0, s1 - s0, fa); };
    // Forecourt: stone paving between the wings, a brick-paved axis from the steps out through the gap between the corner towers.
    addCap('deck', rect(0, D, -F.left, F.right), 0.03);
    addCap('paveBrick', rect(3.8, D + 6, -9, 9), 0.045);
    for (const s of [-1, 1]) {
      // Red-leaf hedge beds with a row of round trees, then a clipped green hedge towards the wings (r21).
      const [bx, bz] = P(5 + (D - 8) / 2, s * 12.5);
      addBox('stone', bx, 0, bz, D - 8, 4.6, 0.3, fa); addBox('redPlant', bx, 0.3, bz, D - 8.4, 4, 0.55, fa);
      const [gx, gz] = P(5 + (D - 8) / 2, s * 16.5);
      addBox('garden', gx, 0, gz, D - 8, 1.6, 1.05, fa);
      for (let f = 7; f < D - 3; f += 6) TEACH_TREES.push(['camphor', ...P(f, s * 12.5), 0.55]);
      for (let f = 4; f < D - 1; f += 7) TEACH_TREES.push(['ginkgo', ...P(f, s * (s > 0 ? F.right : F.left) - s * 5), 0.7]);
    }
    // A row of four red planters at the edge of the court.
    for (const s of [-10.5, -3.5, 3.5, 10.5]) { const [x, z] = P(D - 2.5, s); addBox('redcol', x, 0.05, z, 1.7, 1.7, 0.95, fa, 'garden'); }
    // Open corridors on three floors from both sides of 求真楼 to the wings, set back from its front face (r38).
    const fc = -7, w = 5.2;
    for (const s of [1, -1]) {
      const [ox, oz] = P(fc, 0), t0 = rayPoly(b.p, ox, oz, F.sx * s, F.sz * s), t1 = F.hit(ox, oz, F.sx * s, F.sz * s);
      if (!isFinite(t0) || !isFinite(t1) || t1 - t0 < 1 || t1 - t0 > 25) continue;
      const len = t1 - t0 + 0.4, [x, z] = P(fc, s * (t0 + t1) / 2);
      for (let lv = 1; lv <= 4; lv++) {
        const y = lv * 4 - 0.35;
        addBox('trim:white', x, y, z, len, w, 0.4, sa, lv === 4 ? 'roof:dark' : undefined);
        if (lv < 4) for (const k of [-1, 1]) addBox('stone', x + F.fx * k * (w / 2 - 0.12), y + 0.4, z + F.fz * k * (w / 2 - 0.12), len, 0.24, 1.05, sa);
      }
    }
  }
  b.h = h + 5.4;
}
// One piece: slab, parapet in front and its two returns, seen from outside, from below and from the windows above.
function balcony(x, z, y, e, half = 1.4, deep = 1.25) {
  const B = buf('trim:white'), t = 0.1, y0 = y - 0.14, y1 = y + 0.95; B.cur = OWNER;
  const P = (u, v, h) => [x + e.dx * u + e.nx * v, h, z + e.dz * u + e.nz * v, u / 4, (v + h) / 4], q = (a, b2, c, d, n) => B.quadO(P(...a), P(...b2), P(...c), P(...d), e.dx * n[0] + e.nx * n[1], n[2], e.dz * n[0] + e.nz * n[1]);
  q([-half, 0, y0], [half, 0, y0], [half, deep, y0], [-half, deep, y0], [0, 0, -1]); q([-half, 0, y], [half, 0, y], [half, deep, y], [-half, deep, y], [0, 0, 1]);
  q([-half, deep, y0], [half, deep, y0], [half, deep, y1], [-half, deep, y1], [0, 1, 0]); q([-half, deep - t, y1], [half, deep - t, y1], [half, deep, y1], [-half, deep, y1], [0, 0, 1]);
  if (QUALITY !== 'low') q([-half, deep - t, y], [half, deep - t, y], [half, deep - t, y1], [-half, deep - t, y1], [0, -1, 0]);
  for (const s of [-1, 1]) {
    q([s * half, 0, y0], [s * half, deep, y0], [s * half, deep, y1], [s * half, 0, y1], [s, 0, 0]); q([s * (half - t), 0, y1], [s * half, 0, y1], [s * half, deep, y1], [s * (half - t), deep, y1], [0, 0, 1]);
    if (QUALITY !== 'low') q([s * (half - t), 0, y], [s * (half - t), deep, y], [s * (half - t), deep, y1], [s * (half - t), 0, y1], [-s, 0, 0]);
  }
}
function dormDetails(b, h) {
  const modern = b.cls.st === 'dormStripe';
  for (let i = 0; i < b.p.length; i++) {
    const e = edgeOutward(b.p, i), a = Math.atan2(e.dz, e.dx);
    if (e.len < 18) continue;
    if (modern) {
      for (let f = 1; f <= b.cls.fl; f++) addBox('trim:white', e.mx + e.nx * 0.25, f * b.cls.fh - 0.75, e.mz + e.nz * 0.25, e.len, 0.55, 0.75, a);
      for (let t = 4; t < e.len - 2; t += 8) addBox('trim:white', e.a[0] + e.dx * t + e.nx * 0.35, h, e.a[1] + e.dz * t + e.nz * 0.35, 0.35, 0.35, 1.6, a);
      addBox('trim:white', e.mx, h + 1.5, e.mz, e.len, 0.45, 0.25, a);
    } else if (e.nz > 0.25) {
      const bays = Math.max(1, Math.round(e.len / FAC[b.cls.st].bw)), bayWidth = e.len / bays;
      for (let k = 0; k < bays; k++) {
        const t = (k + 0.5) * bayWidth;
        const x = e.a[0] + e.dx * t, z = e.a[1] + e.dz * t;
        for (let f = 1; f < b.cls.fl; f++) {
          const y = f * b.cls.fh;
          balcony(x, z, y, e);
          const s = k % 2 ? 0.8 : -0.8; if (QUALITY !== 'low') addBox('equip', x + e.dx * s + e.nx * 0.34, y, z + e.dz * s + e.nz * 0.34, 0.8, 0.34, 0.6, a); // the condenser stands on the slab
        }
      }
      if (b.cls.st === 'dormBeige') for (const t of [1.1, e.len - 1.1]) addBox('terracotta', e.a[0] + e.dx * t + e.nx * 0.2, 0.6, e.a[1] + e.dz * t + e.nz * 0.2, 1.3, 0.5, h - 0.6, a);
    }
  }
}
function buildConstruction(b) {
  const p=b.p,ring=p.concat([p[0]]),cum=cumLen(ring),L=cum[cum.length-1];
  addWalls('f:beigeBand',insetPoly(p,.35),0,28.8);
  for(let f=0;f<18;f++){
    const y=(f+1)*3.2;
    addWalls('concrete',p,y-.24,y);addCap('concrete',p,y);addCap('concrete',p,y-.24,true);
    if(f>=8) for(let d=1.8;d<L;d+=5.8){const q=sampleAt(ring,cum,d);addBox('concrete',q.x,f*3.2,q.z,.5,.5,3.2,0);}
  }
  addBox('concrete',540,0,-356,8,7,61,0);
  b.h=61;
}
function buildGardenService(b){
  addWalls('f:plain',b.p,0,5.8);addCap('roof:light',b.p,5.8);addParapet('trim:white',b.p,5.8,.45,.25);
  const ob=obb(b.p),p=rectPoly(ob.cx-ob.ux*3,ob.cz-ob.uz*3,7,9,ob.ang);
  addPrism('trim:white',p,5.8,6.35);addCap('poolBlue',insetPoly(p,.4),6.36);b.h=6.5;
}
function buildNortheastSite(){
  if(!CORR.kept('northeastSite'))return;
  OWNER=-1;
  for(let i=0;NE.site&&i<NE.site.length;i++){
    const e=edgeOutward(NE.site,i),a=Math.atan2(e.dz,e.dx);
    for(let d=1.5;d<e.len;d+=3){const x=e.a[0]+e.dx*d,z=e.a[1]+e.dz*d;if(x<440&&Math.abs(z+428)<5)continue;addBox('siteFence',x,0,z,2.9,.16,2.3,a);addBox('metal',x,0,z,.09,.14,2.45,a);}
  }
  for(let i=0;NE.site&&i<9;i++)addBox('concrete',551+(i%3)*3,0,-418+Math.floor(i/3)*3,2.3,1.3,.8,0);
  if(!NE.beds)return;
  const ob=obb(NE.beds);
  for(let v=-ob.W/2+3;v<ob.W/2-2;v+=5){let line=[];
    for(let u=-ob.L/2+2;u<ob.L/2-1;u+=2){const p=[ob.cx+ob.ux*u-ob.uz*v,ob.cz+ob.uz*u+ob.ux*v];if(pip(...p,NE.beds))line.push(p);}
    if(line.length>1)addRibbon('garden',line,1.1,.03,.35);
  }
}
// These four are raised in corrections/southCivic.js, southGym.js and southStation.js. The first tree planting still asks
// for the heights and outlines they had here.
function buildAdmin(b) { b.h = 29.4; }
function framedUpper(p, bottom, top, rows, wallKey = 'stoneFacade', glassKey = 'f:ribbonGlass', frameKey='stoneWarm') {
  addWalls(wallKey, p, bottom, top);
  for (let i = 0; i < p.length; i++) {
    const e = edgeOutward(p, i), ang = Math.atan2(e.dz, e.dx), usable = e.len - 6;
    if (usable < 6) continue;
    const groups = e.len > 45 ? [0.35, 0.16, 0.35] : [0.7];
    let u = -usable / 2;
    for (const fraction of groups) {
      const width = usable * fraction;
      for (let f = 0; f < rows; f++) {
        const y = bottom + 1.2 + f * (top - bottom - 2.5) / rows;
        const height = (top - bottom - 2.5) / rows - 1.15;
        addBox(glassKey, e.mx + e.dx * (u + width / 2) + e.nx * 0.03, y, e.mz + e.dz * (u + width / 2) + e.nz * 0.03, width, 0.08, height, ang);
        for (let k = 2.2; k < width; k += 2.2) addBox('metal', e.mx + e.dx * (u + k) + e.nx * 0.12, y, e.mz + e.dz * (u + k) + e.nz * 0.12, 0.08, 0.12, height, ang);
      }
      u += width + usable * 0.07;
    }
    for (const t of [-e.len / 2 + 1.5, e.len / 2 - 1.5]) addBox(frameKey, e.mx + e.dx * t + e.nx * 0.35, bottom, e.mz + e.dz * t + e.nz * 0.35, 3, 0.9, top - bottom, ang);
    for (const y of [bottom, top - 1.7]) addBox(frameKey, e.mx + e.nx * 0.35, y, e.mz + e.nz * 0.35, e.len + 0.6, 0.9, 1.7, ang);
  }
}
// Only the first tree planting still asks for this version's tree pits; see corrections/library.js for the building.
function buildLibrary(b) {
  const c = b.c, plazaQ = D.sq.reduce((best, q) => { const qc = pCentroid(q.p); return !best || Math.hypot(qc[0] - c[0], qc[1] - c[1]) < Math.hypot(pCentroid(best.p)[0] - c[0], pCentroid(best.p)[1] - c[1]) ? q : best; }, null), plaza = pCentroid(plazaQ.p);
  const { a: o, dx, dz, nx, nz } = edgeFacing(b.p, plaza[0], plaza[1], 15);
  for (const a of [-1, 5, 11, 47, 54, 61, 68, 75, 82]) LIB_TREES.push([o[0] + dx * a + nx * 9.5, o[1] + dz * a + nz * 9.5]);
  LIB_PLAZA.x = plaza[0]; LIB_PLAZA.z = plaza[1];
}
function buildConference(b) {
  b.h = 18.6;
  b.parts = [pArea(b.p) < 0 ? [...b.p].reverse() : b.p, [[-528, 103], [-491, 103], [-491, 113.4], [-528, 113.9]], [[-485, 113], [-480.4, 113], [-480.4, 162], [-485, 162]]];
}
function buildGym(b) { b.h = 22; }
function buildGreenhouse(b) {
  const ob = obb(b.p), rect = rectPoly(ob.cx, ob.cz, ob.L, ob.W, ob.ang), h = 6;
  addWalls('greenhouse', rect, 0, h);
  const n = Math.max(2, Math.round(ob.L / 7)), B = buf('greenhouse'); B.cur = OWNER;
  const P = (u, v, y) => [ob.cx + u * ob.ux - v * ob.uz, y, ob.cz + u * ob.uz + v * ob.ux, u / 4, v / 4];
  for (let i = 0; i < n; i++) {
    const u0 = -ob.L / 2 + i * ob.L / n, u1 = u0 + ob.L / n, um = (u0 + u1) / 2;
    B.quadO(P(u0, -ob.W / 2, h), P(u0, ob.W / 2, h), P(um, ob.W / 2, h + 2.6), P(um, -ob.W / 2, h + 2.6), -ob.ux, 1, -ob.uz);
    B.quadO(P(um, -ob.W / 2, h + 2.6), P(um, ob.W / 2, h + 2.6), P(u1, ob.W / 2, h), P(u1, -ob.W / 2, h), ob.ux, 1, ob.uz);
    for (const s of [-1, 1]) B.tri(P(u0, s * ob.W / 2, h), P(u1, s * ob.W / 2, h), P(um, s * ob.W / 2, h + 2.6));
    for (let v = -ob.W / 2; v <= ob.W / 2 + 0.1; v += ob.W / 8) {
      addBeam('white', P(u0, v, h).slice(0, 3), P(um, v, h + 2.6).slice(0, 3), 0.1);
      addBeam('white', P(um, v, h + 2.6).slice(0, 3), P(u1, v, h).slice(0, 3), 0.1);
      if (Math.abs(v) > ob.W / 2 - 0.1 || i % 2 === 0) addBeam('white', P(u0, v, 0).slice(0, 3), P(u0, v, h).slice(0, 3), 0.12);
    }
    addBeam('white', P(um, -ob.W / 2, h + 2.6).slice(0, 3), P(um, ob.W / 2, h + 2.6).slice(0, 3), 0.1);
  }
  addCap('deck', rect, 0.03);
  for (let u = -ob.L / 2 + 3; u < ob.L / 2 - 2; u += 4) for (const v of [-ob.W * 0.3, ob.W * 0.3]) {
    const pt = P(u, v, 0), tall = 1.2 + (Math.sin(u * 2) + 1) * 1.3;
    addCyl('cactus', pt[0], 0, pt[2], 0.25, tall, 9, 0.19);
    addCyl('cactus', pt[0] + 0.6, tall * 0.45, pt[2], 0.14, tall * 0.38, 7, 0.1);
    addBeam('cactus', [pt[0], tall * 0.5, pt[2]], [pt[0] + 0.6, tall * 0.5, pt[2]], 0.2);
    addCyl('garden', pt[0] - 0.9, 0, pt[2] + 1.1, 0.65, 0.65, 10, 0.2);
  }
  b.h = h + 2.6;
}
function buildStation(b) { b.h = 20.9; }

const FLAGS = [], LIB_PLAZA = { x: -205, z: 5 };
let LIB_TREES = [];
function buildFlags() {
  if (!FLAGS.length) return;
  const c = mkCanvas(300, 200), g = c.getContext('2d'); g.fillStyle = '#de2910'; g.fillRect(0, 0, 300, 200); g.fillStyle = '#ffde00';
  const star = (cx, cy, r, rot) => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = rot - Math.PI / 2 + i * Math.PI / 5, rr2 = i % 2 ? r * 0.382 : r; g.lineTo(cx + Math.cos(a) * rr2, cy + Math.sin(a) * rr2); } g.closePath(); g.fill(); };
  star(50, 50, 30, 0); for (const [x, y] of [[100, 20], [120, 40], [120, 70], [100, 90]]) star(x, y, 10, Math.atan2(50 - y, 50 - x) + Math.PI / 2);
  const tex = canvasTex(c, true, false);
  const geo = new THREE.PlaneGeometry(2.9, 1.93, 20, 6); geo.translate(1.45, 0, 0);
  const mat = new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.8 });
  mat.onBeforeCompile = (sh) => { sh.uniforms.uTime = uTime; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', '#include <begin_vertex>\n float fx = position.x / 2.9; transformed.z += sin(position.x * 2.4 - uTime * 6.0) * 0.2 * fx + sin(position.x * 4.6 - uTime * 9.0 + position.y) * 0.05 * fx; transformed.y -= fx * fx * 0.18;'); };
  for (const f of FLAGS) { const m2 = new THREE.Mesh(geo, mat); m2.position.set(f.x, f.top - 1.0, f.z); m2.rotation.y = -f.ang + Math.PI * 0.85; m2.castShadow = true; scene.add(m2); }
}
function addGeo(key, geo) {
  const B = buf(key); B.cur = OWNER;
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position.array, u = g.attributes.uv ? g.attributes.uv.array : null;
  for (let i = 0; i < p.length / 3; i += 3) {
    const V = (k) => [p[(i + k) * 3], p[(i + k) * 3 + 1], p[(i + k) * 3 + 2], u ? u[(i + k) * 2] * 0.12 : 0, u ? u[(i + k) * 2 + 1] * 0.12 : 0];
    B.tri(V(0), V(1), V(2));
  }
}
function addDisc(key, x, y, z, r, h, seg = 12) { const c = circlePoly(x, z, r, seg); addPrism(key, c, y, y + h); addCap(key, c, y, true); }
const STEP_SURF = [];
// Tools for the geometry of the corrections, also handed to `raise(K, b)` of a building that brings its own builder.
// K.walk registers a raised surface people can stand on, K.buf the raw buffer of a material key.
const correctionKit = () => ({ rectPoly, circlePoly, offsetLine, obb, pip, pBox, pArea, pCentroid, cumLen, sampleAt, edgeFacing, edgeOutward, insetPoly, clamp,
    block: (b, q) => buildGeneric(outlineBuilding({ ...b, raise: undefined, parts: undefined, ...q, cls: { ...b.cls, ...q.cls } })), // one volume of a composed building
    facade, addFaces, facadeLine, framedUpper, roofClutter, addDisc, recWall, FAC, FLAGS, STEP_SURF, MAT, plainMat, baseAO, buf: (key) => { const B = buf(key); B.cur = OWNER; return B; },
    // roofs, ribbon walls and lamps: roofKit.js, ribbonWall.js, buildLamps
    roofKit: ROOF, ribbonWall, lamp: (x, z, yaw = 0, { h = 6.5, double = false, y = 0 } = {}) => { LAMPS_SET.push([x, z, yaw, h, double, y]); },
    light: (from, to = from, o = {}) => { LIGHTS_SET.push([from, to, o]); },
    bikes: (list) => { BIKES_SET.push(...list); }, noBikes: (ring) => { NO_BIKES.push(ring); },
    inCoasterWay, addWalls, addCap, addPrism, addBox, addBeam, addCyl, addRibbon, addParapet, addHipRoof, addSlopedPrism, addGeo, addSign, addFenceRect, boardwalk, pavilion, roadBridge, mkCanvas, canvasTex, mulberry, smooth, lerp, THREE, groundAt, inWater, low: QUALITY === 'low',
    walk: (p, y) => { BRIDGES.push({ p, y }); }, mat: (key, color, o) => { MAT[key] ||= plainMat(color, o); return key; },
    addImageSign, nightMats: NIGHT_MATS, time: uTime, get calli() { return CALLI; } }); // signs from a picture, materials that glow at night, the school's name in calligraphy
function buildCorrections() {
  OWNER = -1;
  CORR.build(correctionKit());
  OWNER = -1;
}
{
  const tools = { THREE, MAT, low: QUALITY === 'low', plainMat, mkCanvas, canvasTex, mulberry, seedOf, obb, pip, insetPoly, pArea, addWalls, addCap, addBox, addParapet, recWall, inCoasterWay,
    owner: () => (OWNER < 0 ? null : BLD[OWNER]), nightMats: NIGHT_MATS, roomLights, buf: (key) => { const B = buf(key); B.cur = OWNER; return B; } };
  ROOF = createRoofKit(tools); ribbonWall = createRibbonWall(tools);
}
const BOXES = new WeakMap();
function boxOf(p) { let b = BOXES.get(p); if (!b) BOXES.set(p, b = pBox(p)); return b; }
function bridgeAt(x, z) {
  for (const b of BRIDGES) { const q = b.bb ||= pBox(b.p); if (x >= q[0] && x <= q[2] && z >= q[1] && z <= q[3] && pip(x, z, b.p)) return b; }
  return null;
}
function groundAt(x, z) {
  const deck = bridgeAt(x, z); if (deck) return typeof deck.y === 'function' ? deck.y(x, z) : deck.y;
  for (const f of STEP_SURF) { const y = f(x, z); if (y > 0) return y; }
  return 0;
}
function lakeSteps() {
  if (!CORR.kept('lakeSteps')) return;
  OWNER = -1;
  const cx = -398, cz = 82;
  STEP_SURF.push((x, z) => { const d = Math.hypot(x - cx, z - cz), a = Math.atan2(z - cz, x - cx); if (Math.abs(a) > Math.PI * 0.42 || d > 8 + 8 * 2.6) return 0; return d < 8 ? 1.25 : Math.max(0.01, 1.2 - Math.floor((d - 8) / 2.6) * 0.2); });
  for (let k = 0; k < 8; k++) {
    const r0 = 8 + k * 2.6, r1 = r0 + 2.6, y = 1.2 - k * 0.2, pts = [], a0 = -Math.PI * 0.42, a1 = Math.PI * 0.42;
    for (let i = 0; i <= 24; i++) { const a = a0 + (a1 - a0) * i / 24; pts.push([cx + Math.cos(a) * r1, cz + Math.sin(a) * r1]); }
    for (let i = 24; i >= 0; i--) { const a = a0 + (a1 - a0) * i / 24; pts.push([cx + Math.cos(a) * r0, cz + Math.sin(a) * r0]); }
    addPrism('stoneWarm', pts, -0.5, y);
  }
  addPrism('deck', circlePoly(cx, cz, 8, 32), -0.5, 1.25);
  const a = [-378, 114], bq = [-344, 132], dx = bq[0] - a[0], dz = bq[1] - a[1], L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, ang = Math.atan2(dz, dx);
  addBox('deck', (a[0] + bq[0]) / 2, 0.2, (a[1] + bq[1]) / 2, L, 4.2, 0.55, ang, 'deck');
  for (let t = 3; t < L; t += 5.5) { const x = a[0] + ux * t, z = a[1] + uz * t; for (const s2 of [-1, 1]) addBox('white', x - uz * s2 * 2.2, 0.75, z + ux * s2 * 2.2, 0.35, 0.35, 4.2, ang, 'white'); addBox('white', x, 4.95, z, 0.4, 5.0, 0.45, ang, 'white'); }
}
function pavilion(x, z, r = 3.2) {
  if (!CORR.kept(`pavilion@${x},${z}`)) return;
  const n = 6;
  addCyl('stone', x, 0, z, r + 1, 0.55, n);
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; addCyl('redcol', x + Math.cos(a) * r, 0.55, z + Math.sin(a) * r, 0.16, 3, 6); }
  addCyl('redcol', x, 3.4, z, r + 0.4, 0.4, n);
  addCyl('tile', x, 3.8, z, r + 1.8, 0.35, n, r + 1.5);
  addCyl('tile', x, 4.15, z, r + 1.5, 2.4, n, 0.2);
  addCyl('gold', x, 6.5, z, 0.25, 0.8, 6, 0.05);
}

const BRIDGES = [];
const BRIDGE_SPEC = [
  { x: 102.5, z: -2.5, W: 12, sw: 2.6, rail: 'baluster', fascia: 'stoneWarm', H: 0.95, lamps: 'ends' },
  { x: -1.5, z: 161.5, W: 18, sw: 0, road: 'bridgeSlab', rail: 'panel', fascia: 'rubble', H: 3.7, ramp: 11.5, open: 5.1 }, // one stone arch, humped (r32, s29, r38); its opening is 0.3 as high as wide above the water (r32)
  { x: -83.5, z: 325.5, W: 11, sw: 1.6, rail: 'wall', fascia: 'white', H: 1.05, lamps: 'mid' },
  { x: 259, z: -241, W: 13, walk: true, flare: 3.5, rail: 'low', fascia: 'stoneWarm', H: 0.75, ramp: 6 },
  { x: -472.5, z: -334.5, W: 6, walk: true, rail: 'steel', railKey: 'metal', fascia: 'concrete', beam: true, spans: 3, H: 0.55, ramp: 3 },
];
function roadBridge(a, b, s) {
  const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l, mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, ang = Math.atan2(dz, dx);
  const ramp = s.ramp ?? 5, Lt = l + 2 * ramp, H = s.H, sw = s.walk ? 0 : s.sw, ew = s.rail === 'low' ? 0.55 : 0.32, rb = s.rail === 'steel' ? 0.3 : 0.18, kerb = sw ? 0.15 : 0;
  const P = (u, v, y) => [mx + ux * u - uz * v, y, mz + uz * u + ux * v, u / 4, v / 4];
  const hump = (t) => (t < 0.25 ? 1 - t * t / 0.375 : t > 0.75 ? (1 - t) ** 2 / 0.375 : 1 - (t - 0.125) / 0.75); // round at the crest and the feet, one slope between
  const top = s.open ? (u) => 0.04 + H * hump(clamp(Math.abs(u) / (Lt / 2), 0, 1)) : (u) => 0.04 + H * Math.max(0, 1 - (u / (Lt / 2)) ** 2);
  const half = (u) => s.W / 2 + (s.flare || 0) * smooth(l / 2 - 1, Lt / 2, Math.abs(u));
  const spans = s.spans || 1, sl = l / spans;
  const spring = 0.1, rise = H - 0.6, R = s.open ? (s.open ** 2 + rise ** 2) / (2 * rise) : 0; // part of a circle that springs just under the water
  const under = (u) => {
    if (s.open) return Math.abs(u) >= s.open ? (Math.abs(u) < l / 2 + 1 ? -1.2 : -0.05) : spring + rise - R + Math.sqrt(R * R - u * u);
    if (Math.abs(u) >= l / 2) return -0.05;
    if (s.beam) return top(u) - 0.75;
    const i = Math.min(spans - 1, Math.floor((u + l / 2) / sl)), t = ((u + l / 2) - i * sl) / sl * 2 - 1;
    return 0.1 + (top(u) - 0.65 - 0.1) * Math.sqrt(Math.max(0, 1 - t * t));
  };
  const B = (k) => { const g = buf(k); g.cur = OWNER; return g; };
  const road = B(s.walk ? 'deck' : s.road || 'bridgeRoad'), walk = B('deck'), fas = B(s.fascia), cop = B(s.rail === 'wall' || s.rail === 'panel' ? 'white' : s.rail === 'steel' ? s.fascia : 'stoneWarm'), und = B('concrete'), curb = B('stoneWarm'), cop2 = B('stoneWarm');
  const N = s.open ? 2 * Math.ceil(Lt / 1.6) : Math.ceil(Lt / 0.8), us = Array.from({ length: N + 1 }, (_, i) => -Lt / 2 + Lt * i / N);
  if (s.open) { // cuts at each foot of the arch and at equal angles along it
    const arc = Math.asin(s.open / R), n = QUALITY === 'low' ? 10 : 18, out = us.filter((u) => Math.abs(u) > s.open + 0.5);
    us.length = 0; us.push(...out.filter((u) => u < 0), ...Array.from({ length: n + 1 }, (_, i) => (i === 0 ? -s.open : i === n ? s.open : R * Math.sin(arc * (2 * i / n - 1)))), ...out.filter((u) => u > 0));
  }
  for (let i = 0; i < us.length - 1; i++) {
    const u0 = us[i], u1 = us[i + 1], open = s.open && Math.abs((u0 + u1) / 2) < s.open, foot = (u) => (s.open && Math.abs(u) >= s.open - 1e-6 && open ? spring : under(u)), t0 = top(u0), t1 = top(u1), h0 = half(u0), h1 = half(u1), c = s.W / 2 - sw;
    if (sw) {
      road.quadO(P(u0, -c, t0), P(u1, -c, t1), P(u1, c, t1), P(u0, c, t0), 0, 1, 0);
      for (const g of [-1, 1]) {
        walk.quadO(P(u0, g * c, t0 + kerb), P(u1, g * c, t1 + kerb), P(u1, g * (h1 - ew), t1 + kerb), P(u0, g * (h0 - ew), t0 + kerb), 0, 1, 0);
        curb.quadO(P(u0, g * c, t0), P(u1, g * c, t1), P(u1, g * c, t1 + kerb), P(u0, g * c, t0 + kerb), -g * -uz, 0, -g * ux);
      }
    } else road.quadO(P(u0, -(h0 - ew), t0), P(u1, -(h1 - ew), t1), P(u1, h1 - ew, t1), P(u0, h0 - ew, t0), 0, 1, 0);
    for (const g of [-1, 1]) {
      const nx = -uz * g, nz = ux * g, y0 = t0 + kerb, y1 = t1 + kerb;
      cop.quadO(P(u0, g * (h0 - ew), y0 + rb), P(u1, g * (h1 - ew), y1 + rb), P(u1, g * h1, y1 + rb), P(u0, g * h0, y0 + rb), 0, 1, 0);
      cop.quadO(P(u0, g * (h0 - ew), y0), P(u1, g * (h1 - ew), y1), P(u1, g * (h1 - ew), y1 + rb), P(u0, g * (h0 - ew), y0 + rb), -nx, 0, -nz);
      const face = (u, y) => [...P(u, g * half(u), y).slice(0, 4), y / 4];
      fas.quadO(face(u0, foot(u0)), face(u1, foot(u1)), face(u1, y1 + rb), face(u0, y0 + rb), nx, 0, nz);
      if (open) { const o = g * 0.07, a = foot(u0), b = foot(u1), k = 1 + 0.55 / R, c0 = spring + rise - R, ring = (u, y) => P(u * k, g * half(u) + o, c0 + (y - c0) * k); cop2.quadO(P(u0, g * h0 + o, a), P(u1, g * h1 + o, b), ring(u1, b), ring(u0, a), nx, 0, nz); }
    }
    if (s.open ? open : Math.abs((u0 + u1) / 2) < l / 2) und.quadO(P(u0, -h0, foot(u0)), P(u1, -h1, foot(u1)), P(u1, h1, foot(u1)), P(u0, h0, foot(u0)), 0, -1, 0);
  }
  if (s.open) ; // the arch stands on its own rubble walls
  else if (!s.beam) for (const u of [-l / 2, l / 2]) { const [x, , z] = P(u, 0, 0); addBox('granite', x, -0.5, z, 1.4, s.W + 1.6, Math.min(0.9, 0.42 + top(l / 2 + 0.7)), ang); } // stays below the falling deck
  else for (let k = 1; k < spans; k++) {
    const u = -l / 2 + k * sl;
    for (const v of [-s.W * 0.28, s.W * 0.28]) { const [x, , z] = P(u, v, 0); addCyl('concrete', x, -0.4, z, 0.42, top(u) - 0.35, 12); }
    const [x, , z] = P(u, 0, 0); addBox('concrete', x, top(u) - 1.05, z, 1.0, s.W - 0.6, 0.35, ang);
  }
  const railY = (u) => top(u) + kerb + rb;
  for (const g of [-1, 1]) {
    const v = (u) => g * (half(u) - ew / 2), at = (u, y) => { const q = P(u, v(u), y); return [q[0], q[1], q[2]]; };
    const u0 = -Lt / 2 + 0.6, u1 = Lt / 2 - 0.6;
    if (s.rail === 'baluster') {
      const n = Math.max(2, Math.round((u1 - u0) / 2.4));
      for (let k = 0; k <= n; k++) {
        const u = u0 + (u1 - u0) * k / n, [x, y, z] = at(u, railY(u)), end = k === 0 || k === n;
        addBox('stoneWarm', x, y, z, end ? 0.6 : 0.3, end ? 0.6 : 0.3, end ? 1.35 : 0.95, ang, 'stoneWarm');
        addBox('stoneWarm', x, y + (end ? 1.35 : 0.95), z, end ? 0.72 : 0.38, end ? 0.72 : 0.38, 0.1, ang, 'stoneWarm');
        if (end && s.lamps === 'ends') { addBox('lamp', x, y + 1.45, z, 0.36, 0.36, 0.42, ang, 'lamp'); addBox('stoneWarm', x, y + 1.87, z, 0.5, 0.5, 0.08, ang, 'stoneWarm'); }
        if (k < n) {
          const un = u0 + (u1 - u0) * (k + 1) / n;
          addBeam('stoneWarm', at(u, railY(u) + 0.86), at(un, railY(un) + 0.86), 0.17);
          addBeam('stoneWarm', at(u, railY(u) + 0.1), at(un, railY(un) + 0.1), 0.13);
          for (let j = 1; j <= 5; j++) { const ub = u + (un - u) * j / 6, [bx, by, bz] = at(ub, railY(ub)); addBox('stoneWarm', bx, by + 0.16, bz, 0.08, 0.08, 0.64, ang); }
        }
      }
    } else if (s.rail === 'panel') { // white stone: capped posts, a hand rail and a pierced slab between them (r38)
      const n = Math.max(2, Math.round((u1 - u0) / 2.2));
      for (let k = 0; k <= n; k++) {
        const u = u0 + (u1 - u0) * k / n, [x, y, z] = at(u, railY(u)); addBox('white', x, y - 0.1, z, 0.26, 0.26, 1.35, ang, 'white'); addBox('white', x, y + 1.29, z, 0.2, 0.2, 0.14, ang, 'white');
        if (k === n) break;
        const un = u0 + (u1 - u0) * (k + 1) / n, bar = (t, w) => addBeam('white', at(u, railY(u) + t), at(un, railY(un) + t), w); bar(0.92, 0.17); bar(0.55, 0.13); bar(0.2, 0.26);
        for (const f of QUALITY === 'low' ? [0.5] : [0.25, 0.5, 0.75]) { const ub = u + (un - u) * f, [bx, by, bz] = at(ub, railY(ub)); addBox('white', bx, by + 0.3, bz, 0.22, 0.1, 0.58, ang); }
      }
    } else if (s.rail === 'steel') {
      const key = s.railKey || 'dark', n = Math.max(2, Math.round((u1 - u0) / 2));
      for (let k = 0; k <= n; k++) {
        const u = u0 + (u1 - u0) * k / n, [x, y, z] = at(u, railY(u));
        addBox(key, x, y, z, 0.08, 0.08, 1.05, ang, key);
        if (k < n) {
          const un = u0 + (u1 - u0) * (k + 1) / n;
          addBeam(key, at(u, railY(u) + 1.02), at(un, railY(un) + 1.02), 0.07);
          addBeam(key, at(u, railY(u) + 0.12), at(un, railY(un) + 0.12), 0.05);
          for (let j = 1; j < 13; j++) { const ub = u + (un - u) * j / 13, [bx, by, bz] = at(ub, railY(ub)); addBox(key, bx, by + 0.12, bz, 0.025, 0.025, 0.9, ang); }
        }
      }
    } else if (s.rail === 'wall' || s.rail === 'low') {
      const hgt = s.rail === 'wall' ? 0.95 : 0.42, key = s.rail === 'wall' ? 'white' : 'stoneWarm', W2 = buf(key); W2.cur = OWNER;
      const M = Math.ceil((u1 - u0) / 0.8);
      for (let k = 0; k < M; k++) {
        const ua = u0 + (u1 - u0) * k / M, ubb = u0 + (u1 - u0) * (k + 1) / M, ya = railY(ua), yb = railY(ubb), nx = -uz * g, nz = ux * g;
        const pa = (u, dv, y) => { const q = P(u, v(u) + g * dv, y); return q; };
        W2.quadO(pa(ua, -ew / 2, ya), pa(ubb, -ew / 2, yb), pa(ubb, -ew / 2, yb + hgt), pa(ua, -ew / 2, ya + hgt), -nx, 0, -nz);
        W2.quadO(pa(ua, ew / 2, ya), pa(ubb, ew / 2, yb), pa(ubb, ew / 2, yb + hgt), pa(ua, ew / 2, ya + hgt), nx, 0, nz);
        W2.quadO(pa(ua, -ew / 2 - 0.05, ya + hgt), pa(ubb, -ew / 2 - 0.05, yb + hgt), pa(ubb, ew / 2 + 0.05, yb + hgt), pa(ua, ew / 2 + 0.05, ya + hgt), 0, 1, 0);
      }
      for (const u of [u0, u1]) { const [x, y, z] = at(u, railY(u)); addBox(key, x, y, z, 0.7, ew + 0.2, hgt + 0.25, ang, key); }
      if (s.rail === 'wall') for (let u = u0 + 3; u < u1 - 2; u += 3) { const [x, y, z] = at(u, railY(u)); addBox('trim:grey', x - uz * g * -0.02, y + 0.12, z + ux * g * -0.02, 0.22, ew + 0.04, hgt - 0.24, ang); }
      if (s.lamps === 'mid') { const [x, y, z] = at(0, railY(0)); addCyl('metal', x, y + hgt, z, 0.08, 4.2, 8, 0.06); addBox('metal', x - uz * g * 0.6, y + hgt + 4.1, z + ux * g * 0.6, 1.3, 0.22, 0.12, ang + Math.PI / 2); addBox('lamp', x - uz * g * 1.1, y + hgt + 3.98, z + ux * g * 1.1, 0.5, 0.3, 0.12, ang + Math.PI / 2); }
    }
    if (s.lamps === 'poles') for (const u of [-l / 4, l / 4]) { const [x, y, z] = at(u, railY(u)); LAMPS_SET.push([x, z, Math.atan2(-uz * g, ux * g), 6.5, true, y]); }
  }
  const foot = rectPoly(mx, mz, Lt, s.W + 2 * (s.flare || 0), ang);
  BRIDGES.push({ p: foot, y: (x, z) => { const u = (x - mx) * ux + (z - mz) * uz, v = -(x - mx) * uz + (z - mz) * ux; return top(u) + (sw && Math.abs(v) > s.W / 2 - sw ? kerb : 0); } });
}
function boardwalk(pts, w, y) {
  const c = cumLen(pts), L = c[c.length - 1];
  addRibbon('wood', pts, w, y - 0.18, y);
  for (let t = 0; t <= L; t += 2.4) {
    const q = sampleAt(pts, c, t);
    for (const g of [-1, 1]) {
      const x = q.x - q.dz * g * (w / 2 - 0.1), z = q.z + q.dx * g * (w / 2 - 0.1);
      addCyl('wood', x, -0.6, z, 0.11, y - 0.12, 7);
      addBox('wood', x, y, z, 0.1, 0.1, 1.0, Math.atan2(q.dz, q.dx));
    }
  }
  for (const g of [-1, 1]) { const side = offsetLine(pts, g * (w / 2 - 0.1)); addRibbon('wood', side, 0.12, y + 0.92, y + 1.04); addRibbon('wood', side, 0.06, y + 0.46, y + 0.52); }
  BRIDGES.push({ p: offsetLine(pts, w / 2).concat(offsetLine(pts, -w / 2).reverse()), y: y + 0.02 });
}
function buildBridges() {
  OWNER = -1;
  MAT.bridgeRoad ||= plainMat('#4f5255', { roughness: 0.93 });
  if (!MAT.bridgeSlab) { // uneven grey-beige slabs and rubble walls of the middle bridge, grey stones in pale mortar
    const draw = (size, fn) => { const c = mkCanvas(size, size), g = c.getContext('2d'), rn = mulberry(4711); fn(g, rn); return canvasTex(c); };
    MAT.bridgeSlab = plainMat('#cfcabb', { roughness: 0.92, map: draw(256, (g, rn) => { for (let r = 0; r < 5; r++) for (let x = 0; x < 256;) { const w = Math.min(256 - x, 44 + rn() * 70), v = 205 + rn() * 46 | 0, h = 256 / 5; g.fillStyle = `rgb(${v},${v - 3 - rn() * 8 | 0},${v - 14 - rn() * 14 | 0})`; g.fillRect(x, r * h, w, h); g.fillStyle = 'rgba(70,66,56,.45)'; g.fillRect(x, r * h, w, 1.6); g.fillRect(x, r * h, 1.6, h); x += w; } }) });
    MAT.rubble = plainMat('#ffffff', { roughness: 0.95, map: draw(256, (g, rn) => { g.fillStyle = '#ddd8cd'; g.fillRect(0, 0, 256, 256); for (let r = 0; r < 14; r++) for (let k = 0; k < 13; k++) { const v = 158 + rn() * 56 | 0, x = k * 19.7 + (r % 2) * 9 + rn() * 5, y = r * 18.3 + rn() * 4; g.fillStyle = `rgb(${v},${v - 4},${v - 12})`; for (const dx of [0, -256]) { g.beginPath(); g.ellipse(x + dx + 9, y + 9, 8.5 + rn() * 2.5, 7 + rn() * 2, rn() * 3, 0, 7); g.fill(); } } }) });
  }
  MAT.bridgeConcrete ||= plainMat('#a8a49b', { map: MAT['roof:light'].map, roughness: 0.92 });
  const items = D.r.map((r) => ({ p: r.p, w: roadW(r), path: false })).concat(D.pa.map((r) => ({ p: r.p, w: pathW(r) + 0.6, path: true })));
  for (const it of items) {
    const cum = cumLen(it.p), L = cum[cum.length - 1];
    let run = null;
    const flush = () => {
      if (!run) return;
      const len = run.e - run.s;
      if (len > 3 && len < 160) {
        const a = sampleAt(it.p, cum, Math.max(0, run.s - 1.5)), b = sampleAt(it.p, cum, Math.min(L, run.e + 1.5)), mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
        const spec = BRIDGE_SPEC.find((q) => Math.hypot(q.x - mx, q.z - mz) < 20);
        if (spec) roadBridge(a, b, spec);
        else if (it.path) roadBridge(a, b, { W: it.w + 1, walk: true, rail: 'baluster', fascia: 'stoneWarm', H: 0.6 + len * 0.03 });
        else { const l = Math.hypot(b.x - a.x, b.z - a.z); roadBridge(a, b, { W: it.w + 3, sw: 1.5, rail: 'steel', railKey: 'metal', fascia: 'concrete', beam: true, spans: Math.max(1, Math.round(l / 16)), H: 0.5, ramp: 4 }); }
      }
      run = null;
    };
    for (let s = 0; s <= L; s += 0.8) {
      const q = sampleAt(it.p, cum, s);
      if (q.x < REG.x0 || q.x > REG.x1 || q.z < REG.z0 || q.z > REG.z1) { flush(); continue; }
      if (inWater(q.x, q.z)) { if (!run) run = { s, e: s }; else run.e = s; } else flush();
    }
    flush();
  }
  if (CORR.kept('northPier')) {
    const deck = [[-350.5, -29.5], [-340.5, -29.5], [-340.5, -18.5], [-350.5, -18.5]], y = 0.75;
    addPrism('wood', deck, y - 0.25, y);
    for (const [x, z] of [[-350.2, -29.2], [-340.8, -29.2], [-340.8, -18.8], [-350.2, -18.8], [-345.5, -18.8], [-345.5, -29.2]]) addCyl('wood', x, -0.6, z, 0.16, y - 0.2, 8);
    for (const [a, b] of [[[-350.4, -29.4], [-350.4, -18.6]], [[-350.4, -18.6], [-347.2, -18.6]], [[-343.8, -18.6], [-340.6, -18.6]], [[-340.6, -18.6], [-340.6, -29.4]], [[-340.6, -29.4], [-344, -29.4]]]) {
      addRibbon('wood', [a, b], 0.12, y + 0.9, y + 1.02);
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let t = 0; t <= l; t += 1.6) addBox('wood', a[0] + (b[0] - a[0]) * t / l, y, a[1] + (b[1] - a[1]) * t / l, 0.1, 0.1, 0.95, 0);
    }
    for (const x of [-346.5, -344.5]) addCyl('dark', x, y, -18.3, 0.12, 0.45, 8);
    boardwalk([[-346, -47], [-346, -38], [-345.5, -29.5]], 3.0, 0.75);
    BRIDGES.push({ p: deck, y });
    for (const [x, z, a] of [[-345.6, -15.6, 0.15], [-342.2, -15.2, -0.1], [-334, -31, 1.4]]) {
      addBox('white', x, 0.12, z, 1.3, 3.8, 0.55, a, 'white'); addBox('wood', x, 0.2, z, 1.0, 3.3, 0.38, a, 'wood');
      addBox('white', x - Math.sin(a) * 0, 0.48, z, 1.05, 0.25, 0.08, a, 'white');
    }
  }
  if (CORR.kept('southBoardwalk')) boardwalk([[-313, 177], [-308, 168], [-301, 162.5], [-292, 161], [-283, 164], [-277, 169], [-274, 175]], 2.4, 0.78);
}

function buildShoreline() {
  OWNER = -1;
  for (const w of WATERS) for (const p of w.outer.concat(w.inner)) {
    // Low stone revetment follows the mapped shore; below the surface it runs down to the lake bed, facing the water.
    addWalls('stone', p, -0.3, 0.44);
    addWalls('stone', p, LAKE_BED - 0.1, -0.3, undefined, w.outer.includes(p));
  }
  const boulders = strew(() => WATERS.flatMap((w) => w.outer.concat(w.inner)), (p) => {
    const ring = p.concat([p[0]]), length = cumLen(ring), total = length[length.length - 1], out = [];
    for (let t = 0; t < total; t += 5.5) {
      const q = sampleAt(ring, length, t);
      if (q.x < -290 && q.z > -30 && q.z < 160) out.push([q.x, q.z, 0.5 + rand() * 0.6, 0.35 + rand() * 0.3]);
    }
    return out;
  }, ([x, z]) => !CORR.hard.some((h) => h.p && pip(x - 1.5, z, h.p))); // none along a paved quay
  for (const [x, z, r, h] of boulders) addCyl('granite', x, 0.2, z, r, h, 7);
  if (!CORR.kept('bankWalk')) return;
  // A narrow timber bank walk on Minghu, connected to the mapped pedestrian path.
  const path = [[-119, -281], [-104, -301], [-89, -320], [-75, -338]];
  addRibbon('wood', path, 3.0, 0.34, 0.7);
  BRIDGES.push({p:offsetLine(path,1.5).concat(offsetLine(path,-1.5).reverse()),y:0.7});
  const c = cumLen(path);
  for (let t = 0; t < c[c.length - 1]; t += 2.5) {
    const q = sampleAt(path, c, t);
    for (const s of [-1, 1]) { const x = q.x - q.dz * s * 1.4, z = q.z + q.dx * s * 1.4; addBox('wood', x, 0.65, z, 0.14, 0.14, 1.05, 0); }
  }
  for (const s of [-1, 1]) addRibbon('wood', offsetLine(path, s * 1.4), 0.12, 1.55, 1.7);
}

function buildFence() {
  const pts = CAMPUS.concat([CAMPUS[0]]), gaps = [];
  for (const r of D.r) for (let i = 0; i < r.p.length - 1; i++) for (let j = 0; j < pts.length - 1; j++) {
    const a = r.p[i], b = r.p[i + 1], c = pts[j], d = pts[j + 1];
    const den = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]); if (Math.abs(den) < 1e-9) continue;
    const t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / den, u = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / den;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) gaps.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, roadW(r) / 2 + 3]);
  }
  gaps.push([GATE.x, GATE.z, 40]);
  const c = mkCanvas(64, 128), g = c.getContext('2d');
  g.fillStyle = '#3a4044'; g.fillRect(0, 6, 64, 5); g.fillRect(0, 112, 64, 5);
  for (let x = 2; x < 64; x += 8) { g.fillRect(x, 0, 3, 128); g.beginPath(); g.moveTo(x - 1, 2); g.lineTo(x + 1.5, -4); g.lineTo(x + 4, 2); g.fill(); }
  const tex = canvasTex(c); tex.wrapT = THREE.ClampToEdgeWrapping;
  const m = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.55, metalness: 0.1 });
  const pos = [], uv = [], H = 2.2, feet = []; let dist = 0, run = null;
  OWNER = -1;
  for (let j = 0; j < pts.length - 1; j++) {
    const a = pts[j], b = pts[j + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let s = 0; s < l; s += 3) {
      const s1 = Math.min(l, s + 3), x0 = a[0] + (b[0] - a[0]) * s / l, z0 = a[1] + (b[1] - a[1]) * s / l, x1 = a[0] + (b[0] - a[0]) * s1 / l, z1 = a[1] + (b[1] - a[1]) * s1 / l;
      const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
      if (gaps.some(([gx, gz, r]) => Math.hypot(gx - mx, gz - mz) < r)) { dist += s1 - s; run = null; continue; }
      const u0 = dist / 1.2, u1 = (dist + s1 - s) / 1.2; dist += s1 - s;
      pos.push(x0, 0, z0, x1, 0, z1, x1, H, z1, x0, 0, z0, x1, H, z1, x0, H, z0); recWall(x0, z0, x1, z1, 0, H);
      uv.push(u0, 0, u1, 0, u1, 1, u0, 0, u1, 1, u0, 1);
      if (Math.round(s) % 30 === 0) addBox('concrete', x0, 0, z0, 0.4, 0.4, H + 0.2, Math.atan2(b[1] - a[1], b[0] - a[0]));
      if (run && s > 0) run[1] = [x1, z1]; else feet.push(run = [[x0, z0], [x1, z1]]);
    }
  }
  for (const [a, b] of feet) addBox('concrete', (a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2, Math.hypot(b[0] - a[0], b[1] - a[1]), 0.25, 0.2, Math.atan2(b[1] - a[1], b[0] - a[0])); // concrete kerb under the bars
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, m); mesh.castShadow = true; scene.add(mesh);
}

let STADIUM_SCENE = null;
function buildSports() {
  OWNER = -1;
  if (STADIUM) {
    STADIUM_SCENE = createStadium(STADIUM, { low: QUALITY === 'low', mkCanvas, canvasTex, nightMats: NIGHT_MATS });
    scene.add(STADIUM_SCENE.group); standColliders(STADIUM, STADIUM_SCENE.colliders);
  }
  for (const c of COURTS) {
    const ob = c.ob, P = (u, v) => [ob.cx + ob.ux * u - ob.uz * v, ob.cz + ob.uz * u + ob.ux * v];
    if (c.type === 'basketball') {
      for (const s of [-1, 1]) {
        const [x, z] = P(s * (c.cl / 2 + 0.9), 0);
        addCyl('metal', x, 0, z, 0.1, 3.3, 6);
        const [hx, hz] = P(s * (c.cl / 2 - 0.3), 0); addBox('white', hx, 2.95, hz, 0.1, 1.8, 1.05, ob.ang + Math.PI / 2, 'white');
      }
    } else if (c.type === 'tennis' || c.type === 'volleyball') {
      if (c.type === 'tennis' && c.i === 0) { // a way in on the east side, by the path; where the real gate is, is not known
        const p = rectPoly(ob.cx, ob.cz, ob.L, ob.W, ob.ang), k = p.reduce((best, q, i) => { const e = (j) => p[j][0] + p[(j + 1) % 4][0]; return e(i) > e(best) ? i : best; }, 0);
        const a = p[k], b = p[(k + 1) % 4], l = Math.hypot(b[0] - a[0], b[1] - a[1]), at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        addFenceRect([at(0.5 + 1.1 / l), ...p.slice(k + 1), ...p.slice(0, k + 1), at(0.5 - 1.1 / l)], 3.6, true);
      }
      buildCourtNet(c);
    } else if (c.type === 'soccer') {
      for (const s of [-1, 1]) {
        const [x, z] = P(s * (ob.L / 2 - 1.5), 0); addBox('white', x, 2.2, z, 0.14, 7.3, 0.12, ob.ang + Math.PI / 2, 'white');
        for (const v of [-3.6, 3.6]) { const [px, pz] = P(s * (ob.L / 2 - 1.5), v); addCyl('white', px, 0, pz, 0.07, 2.3, 6); }
      }
    }
  }
}
// The stand is solid up to its deck; the columns and the goal and floodlight posts stop a walker one by one.
function standColliders(ob, { posts }) {
  const p = stadiumStandLayout(ob).footprint;
  PROPS.push({ p, c: pCentroid(p), base: 0, top: STADIUM_STAND.deck, inst: true }); WCYL.push(...posts);
}
function buildCourtNet(court) {
  const f=courtFrame(court),tennis=court.type==='tennis',half=tennis?6.4:5,top=tennis?1.07:2.43,low=tennis ? .08 : 1.43;
  const P=(v,y)=>[f.x-f.uz*v,y,f.z+f.ux*v],height=v=>top-(tennis ? .156 : 0)*(1-(v/half)**2);
  for(const side of [-1,1]){const p=P(side*half,0);addCyl('metal',p[0],0,p[2],.055,top+.08,6);}
  for(let v=-half;v<half;v+=.4){
    const end=Math.min(half,v+.4);addBeam('white',P(v,height(v)),P(end,height(end)),.035);
    addBeam('dark',P(v,low),P(v,height(v)),.012);
  }
  for(let y=low;y<top-.16;y+=.25)addBeam('dark',P(-half,y),P(half,y),.012);
  const a=P(-half,0),b=P(half,0);recWall(a[0],a[2],b[0],b[2],low,top);
}
const FENCE_RECTS = [];
function addFenceRect(p, h, open) { FENCE_RECTS.push({ p, h, open }); }
function buildCourtFences() {
  if (!FENCE_RECTS.length) return;
  const c = mkCanvas(64, 64), g = c.getContext('2d'); g.strokeStyle = '#3d7159'; g.lineWidth = 1;
  for (let i = -64; i < 128; i += 8) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 64, 64); g.moveTo(i, 64); g.lineTo(i + 64, 0); g.stroke(); }
  g.fillStyle = '#3d7159'; g.fillRect(0, 0, 2, 64); g.fillRect(0, 0, 64, 1);
  // Blended, not cut out: far away the mesh thins to a veil instead of closing to a black wall.
  const m = new THREE.MeshStandardMaterial({ map: canvasTex(c), transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.7 });
  const pos = [], uv = [];
  for (const { p, h, open } of FENCE_RECTS) for (let i = 0; i < p.length - (open ? 1 : 0); i++) {
    const a = p[i], b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    pos.push(a[0], 0, a[1], b[0], 0, b[1], b[0], h, b[1], a[0], 0, a[1], b[0], h, b[1], a[0], h, a[1]); recWall(a[0], a[1], b[0], b[1], 0, h);
    uv.push(0, 0, l / 3, 0, l / 3, h / 3, 0, 0, l / 3, h / 3, 0, h / 3);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.computeVertexNormals();
  scene.add(new THREE.Mesh(geo, m));
}

const TRACKS = [], VIADUCTS = [];
function buildViaduct(pts, deckY, w, opts = {}) {
  VIADUCTS.push({ p: pts, y: deckY, w });
  OWNER = -1;
  addRibbon('concrete', pts, w, deckY - 1.8, deckY);
  { const l = offsetLine(pts, -w / 2), r = offsetLine(pts, w / 2), y = deckY - 1.8, B = buf('concrete'); // seen from the road below
    for (let i = 0; i < pts.length - 1; i++) if (Math.hypot(...pts[i]) < 2000) { const n = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]) / 4; B.quadO([l[i][0], y, l[i][1], 0, 0], [l[i + 1][0], y, l[i + 1][1], n, 0], [r[i + 1][0], y, r[i + 1][1], n, w / 4], [r[i][0], y, r[i][1], 0, w / 4], 0, -1, 0); } }
  if (!opts.dressed) for (const s of [-1, 1]) addRibbon('concrete', offsetLine(pts, s * (w / 2 - 0.2)), 0.35, deckY, deckY + 1.0); // else dressMetro in corrections/southStation.js
  const cum = cumLen(pts), L = cum[cum.length - 1];
  for (let s = 6; s < L - 3; s += opts.span || 32) {
    const q = sampleAt(pts, cum, s); if (opts.skip && opts.skip(q)) continue;
    const ang = Math.atan2(q.dz, q.dx);
    addBox('concrete', q.x, 0, q.z, 2.4, 2.4, deckY - 3.2, ang, 'concrete');
    addBox('concrete', q.x, deckY - 3.2, q.z, 2.6, w - 1.5, 1.4, ang, 'concrete');
  }
  for (const o of opts.tracks || [-2.1, 2.1]) for (const r of [-0.72, 0.72]) addRibbon('dark', offsetLine(pts, o + r), 0.14, deckY, deckY + 0.2);
}
function clipPts(p, R = 3600) { return p.filter((q) => Math.hypot(q[0], q[1]) < R); }
function buildRail() {
  const metro = D.rl.filter((r) => r.t === 'subway' && r.ly === 2);
  const turn = D.rl.filter((r) => /折返线/.test(r.n));
  const st = byName(/^中国药科大学$/), inStation = (q) => st && pip(q.x, q.z, st.p);
  if (metro.length) {
    let a = clipPts(metro[0].p);
    if (st && Math.hypot(a[0][0] - st.c[0], a[0][1] - st.c[1]) < Math.hypot(a[a.length - 1][0] - st.c[0], a[a.length - 1][1] - st.c[1])) a = a.slice().reverse();
    buildViaduct(a, DECK, 10.5, { dressed: true, skip: inStation });
    TRACKS.push({ kind: 'metro', p: a, y: DECK + 0.2 });
  }
  if (turn.length) buildViaduct(turn[0].p, DECK, 10, { span: 28, skip: inStation }); // goes on from the end of the station at the same height
  const hsr = D.rl.filter((r) => r.t === 'rail');
  const nh = hsr.filter((r) => /宁杭/.test(r.n)), hy = hsr.filter((r) => /沿江/.test(r.n) && r.br === 'viaduct');
  if (nh.length) { const p = clipPts(nh[0].p); buildViaduct(p, 14, 13, { tracks: [-2.5, 2.5], span: 32 }); TRACKS.push({ kind: 'hsr', p, y: 14.2 }); }
  if (hy.length) { const p = clipPts(hy[0].p); buildViaduct(p, 22, 13, { tracks: [-2.5, 2.5], span: 36 }); TRACKS.push({ kind: 'hsr', p, y: 22.2 }); }
  for (const [k, x, z, n] of D.n) if (k === 'subway_entrance' && !byName(/^中国药科大学$/)) {
    addBox('f:glass', x, 0, z, 7, 4, 3.6, -0.6, 'roof:metal'); addBox('trim:white', x, 3.6, z, 8, 5, 0.35, -0.6, 'trim:white');
    addSign(`地铁 ${n.replace(/.*#/, '')} 号口`, x + 0.565 * 2.6, 4.3, z + 0.825 * 2.6, 0.565, 0.825, 0.62, { color: '#fff', bg: '#0a8fc7', family: '"Noto Sans SC", sans-serif', weight: 700, metal: 0, fs: 80 });
  }
}

const OREG = { x0: -3200, z0: -3200, x1: 3200, z1: 3200 };
const ZONES = [
  { k: 'tower', ang: -0.55, p: [[-1000, 420], [-430, 420], [-90, 640], [-90, 1260], [-1000, 1260]] },
  { k: 'tower', ang: -0.55, p: [[640, -220], [1170, -220], [1170, 880], [640, 880]] },
  { k: 'tower', ang: -0.15, p: [[-200, -1720], [520, -1720], [520, -1040], [-200, -1040]] },
  { k: 'villa', ang: -0.22, p: [[-1360, -980], [-620, -980], [-620, 290], [-1360, 290]] },
  { k: 'mid', ang: -0.05, p: [[-2950, -3000], [-1360, -3000], [-1360, 700], [-2950, 700]] },
  { k: 'mid', ang: -0.35, p: [[-1360, -1760], [-200, -1760], [-200, -980], [-1360, -980]] },
  { k: 'mid', ang: -0.3, p: [[-2950, 700], [-1000, 700], [-1000, 2950], [-2950, 2950]] },
  { k: 'ind', ang: -0.75, p: [[-150, -3000], [2950, -3000], [2950, -1260], [520, -1260], [520, -1720], [-150, -1760]] },
  { k: 'camp', ang: -0.6, p: [[420, 0], [640, 0], [640, 660], [420, 660]] },
  { k: 'farm', ang: -0.3, p: [[-1000, 1260], [2950, 1260], [2950, 2950], [-1000, 2950]] },
  { k: 'farm', ang: -0.6, p: [[1170, -1260], [2950, -1260], [2950, 1260], [1170, 1260]] },
  { k: 'farm', ang: -0.45, p: [[-90, 880], [1170, 880], [1170, 1260], [-90, 1260]] },
];
const ZBASE = { tower: '#aaa79c', mid: '#a9a596', villa: '#a5a48f', ind: '#b3b1a6', camp: '#a9a594', farm: '#8e9a6c' };
const ORW = { motorway: 26, trunk: 22, primary: 22, secondary: 16, tertiary: 11, unclassified: 7, residential: 6, living_street: 5, service: 4, road: 6, motorway_link: 8, secondary_link: 8, tertiary_link: 7 };
let OUTER = null, OMASK = null;
const OMS = 0.5;
function inZone(x, z) { for (const Z of ZONES) if (pip(x, z, Z.p)) return Z; return null; }
function paintOuter() {
  const N = QUALITY === 'low' ? 2048 : 4096, sc = N / (OREG.x1 - OREG.x0);
  const cv = cpuCanvas(N, N), g = cv.getContext('2d');
  g.setTransform(sc, 0, 0, sc, -OREG.x0 * sc, -OREG.z0 * sc); g.lineJoin = g.lineCap = 'round';
  g.fillStyle = '#8f9871'; g.fillRect(OREG.x0, OREG.z0, OREG.x1 - OREG.x0, OREG.z1 - OREG.z0);
  const rn = mulberry(4242), R = (a, b) => a + (b - a) * rn();
  for (const Z of ZONES) {
    g.save(); g.beginPath(); tracePoly(g, Z.p); g.clip();
    g.fillStyle = ZBASE[Z.k]; g.fillRect(OREG.x0, OREG.z0, OREG.x1 - OREG.x0, OREG.z1 - OREG.z0);
    const bb = pBox(Z.p), cs = Math.cos(Z.ang), sn = Math.sin(Z.ang);
    if (Z.k === 'farm') {
      for (let u = bb[0] - 400; u < bb[2] + 400; u += R(40, 90)) for (let v = bb[1] - 400; v < bb[3] + 400; v += R(30, 80)) {
        g.save(); g.translate(u, v); g.rotate(Z.ang + R(-0.06, 0.06));
        const w = R(30, 110), h = R(20, 70), roll = rn();
        g.fillStyle = roll < 0.16 ? pick(['#2f4a44', '#36524a', '#3e5b4f']) : pick(['#7d9a4c', '#8ea657', '#6f8c43', '#a3a35b', '#b4a86a', '#94985a', '#6b8a4a', '#c0b37a', '#7b8d58']);
        g.fillRect(-w / 2, -h / 2, w, h); g.strokeStyle = 'rgba(70,60,40,.35)'; g.lineWidth = 1.2; g.strokeRect(-w / 2, -h / 2, w, h); g.restore();
      }
    } else {
      for (let i = 0; i < 260; i++) { g.save(); g.translate(R(bb[0], bb[2]), R(bb[1], bb[3])); g.rotate(Z.ang); g.globalAlpha = 0.55; g.fillStyle = pick(['#7d9358', '#8a9a62', '#a29f90', '#b6b2a5', '#94a06c']); g.fillRect(-R(10, 40), -R(8, 30), R(20, 80), R(16, 60)); g.restore(); }
    }
    g.restore();
  }
  const LUC = { res: '#aba79a', ind: '#b3b1a6', com: '#b5afa2', con: '#b8a888', grass: '#86a05c', wood: '#56703f', park: '#7c9a57', edu: '#a7a798', rail: '#8e887d', farm: '#9aa45c', water: '#2f4a46' };
  for (const l of O.lu) { g.globalAlpha = l.k === 'res' || l.k === 'edu' ? 0.75 : 1; fillPoly(g, l.p, LUC[l.k] || '#a0a090'); }
  g.globalAlpha = 1;
  paintNortheast(g,false);
  for (const q of O.pi) { const c = q.k === 'stadium' ? '#8a8a84' : q.s === 'basketball' || q.s === 'tennis' ? '#3f6a8a' : '#5d9645'; fillPoly(g, q.p, c); }
  for (const w of O.ww) { traceLine(g, w.p); g.strokeStyle = '#2f4a46'; g.lineWidth = w.t === 'river' ? 34 : w.t === 'canal' ? 18 : w.t === 'stream' ? 6 : 4; g.stroke(); }
  for (const w of O.water) { fillPoly(g, w, '#2f4a46'); g.strokeStyle = '#7c7a68'; g.lineWidth = 2; g.stroke(); }
  for (const r of O.rail) { traceLine(g, r.p); g.strokeStyle = r.br ? '#8d8d88' : '#857d70'; g.lineWidth = r.t === 'rail' ? 9 : 7; g.stroke(); }
  const roads = O.roads.slice().sort((a, b) => (ORW[a.t] || 5) - (ORW[b.t] || 5));
  for (const r of roads) { traceLine(g, r.p); g.strokeStyle = '#b8b4aa'; g.lineWidth = (ORW[r.t] || 5) + 2.5; g.stroke(); }
  for (const r of roads) { traceLine(g, r.p); g.strokeStyle = r.t === 'motorway' ? '#45484b' : (ORW[r.t] || 5) > 10 ? '#4b4e51' : '#5a5c5d'; g.lineWidth = ORW[r.t] || 5; g.stroke(); }
  g.lineCap = 'butt'; g.setLineDash([5, 7]); g.strokeStyle = 'rgba(235,235,228,.8)'; g.lineWidth = 0.35;
  for (const r of roads) if ((ORW[r.t] || 5) >= 11) { traceLine(g, r.p); g.stroke(); }
  g.setLineDash([]); g.lineCap = 'round';
  OUTER = { canvas: cv, s: sc, N, g };
}
function buildOuterMask() {
  const N = Math.round((OREG.x1 - OREG.x0) * OMS), c = cpuCanvas(N, N), g = c.getContext('2d');
  g.setTransform(OMS, 0, 0, OMS, -OREG.x0 * OMS, -OREG.z0 * OMS); g.lineJoin = g.lineCap = 'round'; g.fillStyle = g.strokeStyle = '#fff';
  for (const r of O.roads) { traceLine(g, r.p); g.lineWidth = (ORW[r.t] || 5) + 9; g.stroke(); }
  for (const r of D.r) { traceLine(g, r.p); g.lineWidth = roadW(r) + 9; g.stroke(); }
  for (const w of O.water) { g.beginPath(); tracePoly(g, w); g.fill(); g.lineWidth = 8; g.stroke(); }
  for (const w of WATERS) for (const o of w.outer) { g.beginPath(); tracePoly(g, o); g.fill(); g.lineWidth = 8; g.stroke(); }
  for (const w of O.ww) { traceLine(g, w.p); g.lineWidth = w.t === 'river' ? 44 : w.t === 'canal' ? 26 : 10; g.stroke(); }
  for (const r of O.rail) { traceLine(g, r.p); g.lineWidth = 26; g.stroke(); }
  for (const r of D.rl) { traceLine(g, r.p); g.lineWidth = 22; g.stroke(); }
  for (const b of O.b) { g.beginPath(); tracePoly(g, b.p); g.fill(); g.lineWidth = 8; g.stroke(); }
  for (const b of BLD) { g.beginPath(); tracePoly(g, b.p); g.fill(); g.lineWidth = 8; g.stroke(); }
  for (const l of O.lu) if (l.k === 'wood' || l.k === 'park' || l.k === 'grass' || l.k === 'rail' || l.k === 'edu') { g.beginPath(); tracePoly(g, l.p); g.fill(); }
  for (const l of D.lu) if (l.k === 'railway' || l.k === 'parking' || l.k === 'kindergarten') { g.beginPath(); tracePoly(g, l.p); g.fill(); }
  g.beginPath(); tracePoly(g, insetPoly(CAMPUS, -25)); g.fill();
  const d = g.getImageData(0, 0, N, N).data, a = new Uint8Array(N * N);
  for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3] > 20 ? 1 : 0;
  OMASK = { a, N };
}
const oBlocked = (x, z) => { const ix = Math.floor((x - OREG.x0) * OMS), iz = Math.floor((z - OREG.z0) * OMS); if (ix < 0 || iz < 0 || ix >= OMASK.N || iz >= OMASK.N) return true; return OMASK.a[iz * OMASK.N + ix] === 1; };
function oFree(p) { for (const q of p) if (oBlocked(q[0], q[1])) return false; const c = pCentroid(p); return !oBlocked(c[0], c[1]); }
function oMark(p) { const bb = pBox(p); for (let x = bb[0]; x <= bb[2]; x += 1 / OMS) for (let z = bb[1]; z <= bb[3]; z += 1 / OMS) if (pip(x, z, p)) { const ix = Math.floor((x - OREG.x0) * OMS), iz = Math.floor((z - OREG.z0) * OMS); if (ix >= 0 && iz >= 0 && ix < OMASK.N && iz < OMASK.N) OMASK.a[iz * OMASK.N + ix] = 1; } }
let OUT_BLD = [];
const CITY_GONE = new Set();
function buildCity() {
  OWNER = -1;
  const g = OUTER.g, rn = mulberry(9090), R = (a, b) => a + (b - a) * rn(), P = (a) => a[Math.floor(rn() * a.length)];
  const foot = (p, col) => { g.beginPath(); tracePoly(g, p); g.fillStyle = col; g.fill(); };
  // A block in the way of a correction still takes its turn (and its random numbers) but is not built.
  const put = (p, fn, col = '#6c6e70', pad = 3) => { const c=pCentroid(p);if(NE.patches.some(q=>pip(...c,q.p))||NE.reserves.some(p=>pip(...c,p)))return false;const q = insetPoly(p, -pad); if (!oFree(q)) return false; oMark(q); OUT_BLD.push(p); if (CORR.cityGone(p)) { CITY_GONE.add(p); g.save(); g.beginPath(); g.clip(); dryRun(() => fn(p)); g.restore(); return true; } fn(p); foot(p, col); return true; };
  const flatRoof = (p, h, roof = 'roof:light') => { addCap(roof, p, h); };
  for (const b of O.b) {
    if (b.p.length < 3 || Math.abs(pArea(b.p)) < 25) continue;
    const bc = pCentroid(b.p); if (pip(bc[0],bc[1],CAMPUS)) continue;
    const lv = b.l || (Math.abs(pArea(b.p)) > 3000 ? 2 : Math.abs(pArea(b.p)) > 600 ? 5 : 3), h = lv * 3.2;
    const st = Math.abs(pArea(b.p)) > 3000 ? 'shed' : P(['city', 'cityW', 'plain', 'cityB']);
    if (CORR.cityGone(b.p)) continue;
    addWalls('f:' + st, b.p, 0, h); flatRoof(b.p, h, st === 'shed' ? 'roof:metal' : 'roof:light'); foot(b.p, '#6c6e70');
  }
  for (const Z of ZONES) {
    const bb = pBox(Z.p), cs = Math.cos(Z.ang), sn = Math.sin(Z.ang), cx = (bb[0] + bb[2]) / 2, cz = (bb[1] + bb[3]) / 2, Rr = Math.hypot(bb[2] - bb[0], bb[3] - bb[1]) / 2;
    const grid = (du, dv, fn) => { for (let u = -Rr; u < Rr; u += du) for (let v = -Rr; v < Rr; v += dv) { const x = cx + u * cs - v * sn, z = cz + u * sn + v * cs; if (pip(x, z, Z.p)) fn(x, z); } };
    if (Z.k === 'tower') grid(68, 58, (x, z) => {
      if (rn() < 0.12) return;
      const point = rn() < 0.3, L = point ? R(22, 26) : R(32, 40), Wd = point ? R(20, 24) : R(14, 17), fl = Math.round(R(18, 33)), h = fl * 3;
      const p = rectPoly(x + R(-4, 4), z + R(-4, 4), L, Wd, Z.ang); const st = P(['city', 'cityW', 'city', 'cityB', 'cityG']);
      put(p, (q) => { addWalls('f:' + st, q, 0, h); addCap('roof:light', q, h); addParapet('trim:white', q, h, 1.2, 0.3); const c = pCentroid(q); addPrism('f:' + st, rectPoly(c[0], c[1], L * 0.32, Wd * 0.55, Z.ang), h, h + 4.5, 'roof:light'); }, '#686a6c', 8);
    });
    else if (Z.k === 'mid') grid(64, 36, (x, z) => {
      if (rn() < 0.18) return;
      const L = R(40, 58), Wd = R(12, 14), fl = Math.round(R(5, 11)), h = fl * 3; const st = P(['city', 'cityB', 'cityW', 'city']);
      const p = rectPoly(x + R(-3, 3), z + R(-3, 3), L, Wd, Z.ang);
      put(p, (q) => { addWalls('f:' + st, q, 0, h); if (fl <= 7 && rn() < 0.5) { addParapet('trim:white', q, h, 0.4, 0.2); addHipRoof(rn() < 0.6 ? 'roof:tileGrey' : 'roof:tileRed', q, h + 0.4, 2.6, 4.2); } else { addCap('roof:light', q, h); addParapet('trim:white', q, h, 1.0, 0.25); } }, '#6a6c6d', 6);
    });
    else if (Z.k === 'villa') grid(30, 26, (x, z) => {
      if (rn() < 0.15) return;
      const L = R(14, 20), Wd = R(10, 12), fl = rn() < 0.7 ? 3 : 4, h = fl * 3.2;
      const p = rectPoly(x + R(-2, 2), z + R(-2, 2), L, Wd, Z.ang + R(-0.04, 0.04));
      put(p, (q) => { addWalls('f:villa', q, 0, h); addHipRoof(rn() < 0.75 ? 'roof:tileRed' : 'roof:tileGrey', q, h, 3.0, 4.6); }, '#7a6e66', 3);
    });
    else if (Z.k === 'ind') {
      const lots = Math.round(Math.abs(pArea(Z.p)) / 30000);
      for (let i = 0; i < lots * 4; i++) {
        const x = R(bb[0], bb[2]), z = R(bb[1], bb[3]); if (!pip(x,z,Z.p)) continue;
        const L = R(45, 160), Wd = R(22, 78), h = R(7.5, 17), ang = Z.ang + (rn()<0.26 ? Math.PI/2 : 0) + R(-0.1,0.1);
        const p = rectPoly(x, z, L, Wd, ang); if (!p.every(q=>pip(...q,Z.p))) continue;
        put(p, q => {
          addWalls('f:shed', q, 0, h); addCap(rn()<0.06 ? 'roof:metalBlue' : rn()<0.55 ? 'roof:light' : 'roof:metal', q, h);
          if (rn()<0.65) for (let u = -L/2+7; u < L/2-4; u += 14) { const px=x+Math.cos(ang)*u,pz=z+Math.sin(ang)*u; addBox('roof:light',px,h,pz,3,Wd*0.7,0.3,ang); }
          g.beginPath(); tracePoly(g,insetPoly(q,-9)); g.strokeStyle='#7e807d';g.lineWidth=5.5;g.stroke();
          if (rn()<0.5) { const yard=rectPoly(x-Math.sin(ang)*(Wd/2+18),z+Math.cos(ang)*(Wd/2+18),L*0.55,16,ang);fillPoly(g,yard,'#aca99f'); }
        }, '#81837f', 24);
      }
    }
    else if (Z.k === 'camp') grid(34, 16, (x, z) => {
      if (rn() < 0.3) return;
      const p = rectPoly(x, z, R(22, 30), 7, Z.ang);
      put(p, (q) => { addWalls('f:labw', q, 0, 6.4); addCap('roof:metalBlue', q, 6.4); }, '#6c7c90', 2);
    });
    else if (Z.k === 'farm') {
      const nv = Math.round(Math.abs(pArea(Z.p)) / 260000);
      for (let k = 0; k < nv; k++) {
        const vx = R(bb[0], bb[2]), vz = R(bb[1], bb[3]); if (!pip(vx, vz, Z.p)) continue;
        const nh = Math.round(R(12, 40)), rad = Math.sqrt(nh) * 13;
        for (let i = 0; i < nh * 1.6; i++) {
          const a = R(0, 6.28), r = rad * Math.sqrt(rn()), x = vx + Math.cos(a) * r, z = vz + Math.sin(a) * r;
          const p = rectPoly(x, z, R(10, 14), R(7, 9), Z.ang + R(-0.1, 0.1)), h = Math.round(R(2, 3.4)) * 3.2;
          put(p, (q) => { addWalls('f:' + P(['villa', 'plain', 'cityW']), q, 0, h); addHipRoof(rn() < 0.55 ? 'roof:tileGrey' : 'roof:tileRed', q, h, 2.2, 3.2); }, '#7a7068', 2.5);
        }
      }
    }
  }
  for (const p of OUT_BLD) { if (CITY_GONE.has(p)) continue; const c = pCentroid(p); g.save(); g.globalAlpha = 0.18; g.fillStyle = '#000'; g.beginPath(); tracePoly(g, p.map((q) => [q[0] + 3, q[1] + 3])); g.fill(); g.restore(); void c; }
  const n1 = noiseCanvas(256, 4, 4, 177, 70, 190);
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'soft-light'; g.globalAlpha = 0.5; const pn = g.createPattern(n1, 'repeat'); pn.setTransform(new DOMMatrix().scale(OUTER.s * 300 / 256)); g.fillStyle = pn; g.fillRect(0, 0, OUTER.N, OUTER.N); g.restore();
  { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); const N = OUTER.N, bw = N * 0.07;
    for (const [x, y, w, h, gx0, gy0, gx1, gy1] of [[0, 0, bw, N, 0, 0, bw, 0], [N - bw, 0, bw, N, N, 0, N - bw, 0], [0, 0, N, bw, 0, 0, 0, bw], [0, N - bw, N, bw, 0, N, 0, N - bw]]) { const gr = g.createLinearGradient(gx0, gy0, gx1, gy1); gr.addColorStop(0, 'rgba(143,150,113,1)'); gr.addColorStop(1, 'rgba(143,150,113,0)'); g.fillStyle = gr; g.fillRect(x, y, w, h); }
    g.restore(); }
}
function placeOuterTrees() {
  const rn = mulberry(5151), R = (a, b) => a + (b - a) * rn();
  const ok = (x, z) => !(x > REG.x0 && x < REG.x1 && z > REG.z0 && z < REG.z1) && !oBlocked(x, z);
  for (const l of O.lu) {
    if (!['wood', 'park', 'grass'].includes(l.k)) continue;
    const bb = pBox(l.p), sp = l.k === 'wood' ? 12 : 26;
    for (let x = bb[0]; x < bb[2]; x += sp) for (let z = bb[1]; z < bb[3]; z += sp) { const px = x + R(0, sp), pz = z + R(0, sp); if (pip(px, pz, l.p) && !(px > REG.x0 && px < REG.x1 && pz > REG.z0 && pz < REG.z1)) addTree(rn() < 0.7 ? 'camphor' : rn() < 0.5 ? 'metasequoia' : 'cedar', px, pz, R(0.8, 1.1)); }
  }
  for (const r of O.roads) {
    if ((ORW[r.t] || 5) < 7) continue;
    const w = ORW[r.t] || 5, sp = 16;
    for (const side of [-1, 1]) { const line = offsetLine(r.p, side * (w / 2 + 3)), cum = cumLen(line); for (let s2 = R(0, sp); s2 < cum[cum.length - 1]; s2 += sp) { const q = sampleAt(line, cum, s2); if (Math.abs(q.x) < 3150 && Math.abs(q.z) < 3150 && !(q.x > REG.x0 && q.x < REG.x1 && q.z > REG.z0 && q.z < REG.z1)) addTree(r.t === 'motorway' ? 'metasequoia' : 'camphor', q.x, q.z, 0.9); } }
  }
  for (let i = 0; i < 9000 * QP.trees; i++) {
    const x = R(OREG.x0 + 50, OREG.x1 - 50), z = R(OREG.z0 + 50, OREG.z1 - 50); if (!ok(x, z)) continue;
    const Z = inZone(x, z), k = Z ? Z.k : 'none';
    const p = { tower: 0.5, mid: 0.6, villa: 0.75, ind: 0.22, camp: 0.1, farm: 0.18, none: 0.4 }[k];
    if (rn() > p) continue;
    addTree(k === 'farm' ? (rn() < 0.5 ? 'metasequoia' : 'camphor') : rn() < 0.6 ? 'camphor' : rn() < 0.5 ? 'ginkgo' : 'cherry', x, z, R(0.8, 1.05));
  }
}
function placeNorthTrees(){
  const rn=mulberry(8137),nearRoads=D.r.concat(O.roads).filter(r=>r.p.some(p=>p[0]>-250&&p[0]<1150&&p[1]<-450&&p[1]>-1300));
  const pieces=nearRoads.flatMap(r=>r.p.slice(1).map((b,i)=>[...r.p[i],b[0]-r.p[i][0],b[1]-r.p[i][1],(r.t==='motorway'?18:r.t==='secondary'?12:6)**2]));
  const roadFree=(x,z)=>!pieces.some(([ax,az,dx,dz,lim])=>{const t=clamp(((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz||1),0,1),ex=x-ax-dx*t,ez=z-az-dz*t;return ex*ex+ez*ez<lim;});
  for(const patch of NE.patches.concat(NE.reserves.map(p=>({p,kind:'wood',fill:true})))){
    const ob=obb(patch.p),spacing=patch.kind==='wood'?9:patch.kind==='nursery'?8:28;
    for(let u=-ob.L/2;u<ob.L/2;u+=spacing)for(let v=-ob.W/2;v<ob.W/2;v+=patch.kind==='nursery'?11:spacing){
      const j=patch.kind==='wood'?spacing*.7:1.2,x=ob.cx+ob.ux*u-ob.uz*v+(rn()-.5)*j,z=ob.cz+ob.uz*u+ob.ux*v+(rn()-.5)*j;
      if(!pip(x,z,patch.p)||(patch.fill&&NE.patches.some(p=>pip(x,z,p.p)))||inWater(x,z)||!roadFree(x,z)||BLD.some(b=>pip(x,z,b.p)))continue;
      addTree(patch.kind==='field'?'metasequoia':rn()<.7?'camphor':'cedar',x,z,patch.kind==='wood'?.85+rn()*.3:patch.kind==='nursery'?.48+rn()*.12:.55);
    }
  }
  for(const r of nearRoads.filter(r=>r.t==='motorway'||r.n==='格致路'))for(const side of [-1,1]){
    const line=offsetLine(r.p,side*(r.t==='motorway'?22:16)),cum=cumLen(line);
    for(let d=0;d<cum[cum.length-1];d+=8){const q=sampleAt(line,cum,d);if(q.x>-150&&q.x<1100&&q.z>-1250&&q.z<-480&&!inWater(q.x,q.z))addTree('metasequoia',q.x,q.z,.9);}
  }
}
function buildHills() {
  const NR = 34, NT = 320, r0 = 4200, r1 = 17000, pos = [], col = [], idx = [];
  const rn = mulberry(77), lat = new Float32Array(64 * 64).map(() => rn());
  const vn = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, s = (a) => a * a * (3 - 2 * a); const L = (i, j) => lat[((j & 63) * 64) + (i & 63)]; return lerp(lerp(L(xi, yi), L(xi + 1, yi), s(fx)), lerp(L(xi, yi + 1), L(xi + 1, yi + 1), s(fx)), s(fy)); };
  const fbm = (x, y) => { let a = 0.5, t = 0; for (let k = 0; k < 5; k++) { t += a * vn(x, y); x *= 2.03; y *= 2.03; a *= 0.5; } return t; };
  const ranges = [
    { th: -0.42, w: 0.5, r: 7800, rw: 1700, h: 300, name: 'qinglong', quarry: true },
    { th: 0.72, w: 0.14, r: 6200, rw: 900, h: 210, flat: true },
    { th: 2.75, w: 0.55, r: 10500, rw: 2400, h: 260 },
    { th: -1.75, w: 0.3, r: 15000, rw: 2000, h: 440 },
    { th: 1.7, w: 0.35, r: 12500, rw: 2200, h: 220 },
  ];
  const ang = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
  for (let i = 0; i <= NR; i++) for (let j = 0; j <= NT; j++) {
    const r = r0 + (r1 - r0) * Math.pow(i / NR, 1.4), th = j / NT * Math.PI * 2 - Math.PI;
    const x = Math.cos(th) * r, z = Math.sin(th) * r;
    let h = 0, q = 0;
    for (const G of ranges) {
      const da = ang(th, G.th) / G.w, dr = (r - G.r) / G.rw;
      let m = Math.exp(-da * da * 2.2) * Math.exp(-dr * dr * 2.4);
      if (G.flat) m = Math.min(1, m * 1.8);
      const n = fbm(x * 0.0009 + 3, z * 0.0009 + 7);
      h += G.h * m * (G.flat ? 0.85 + 0.15 * n : 0.45 + n * 0.9);
      if (G.quarry && m > 0.35) q = Math.max(q, smooth(0.62, 0.7, fbm(x * 0.003, z * 0.003)) * smooth(0.35, 0.6, m));
    }
    h *= smooth(r0, r0 + 1500, r);
    pos.push(x, h - 6, z);
    const c = new THREE.Color('#5f7158').lerp(new THREE.Color('#4a5e4a'), clamp(h / 300, 0, 1)).lerp(new THREE.Color('#c9c4b8'), q);
    col.push(c.r, c.g, c.b);
  }
  for (let i = 0; i < NR; i++) for (let j = 0; j < NT; j++) { const a = i * (NT + 1) + j, b = a + 1, c = a + NT + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  m.receiveShadow = false; scene.add(m);
}
const SPECIES = {
  camphor: { leaf: 'broad', rx: 4.6, ry: 3.4, base: 2.6, tr: 0.27, br: 6, cards: 150, cs: 1.75, ev: 1 },
  willow: { leaf: 'willow', rx: 4.3, ry: 3.6, base: 2.4, tr: 0.26, br: 5, cards: 130, cs: 1.8, weep: 1 },
  cherry: { leaf: 'broad', rx: 3.6, ry: 2.3, base: 1.7, tr: 0.18, br: 5, cards: 105, cs: 1.5 },
  ginkgo: { leaf: 'ginkgo', rx: 2.5, ry: 4.4, base: 2.8, tr: 0.2, br: 7, cards: 100, cs: 1.35 },
  metasequoia: { leaf: 'needle', rx: 2.4, ry: 7.4, base: 1.6, tr: 0.26, cone: 1, cards: 125, cs: 1.55 },
  cedar: { leaf: 'needle', rx: 4.0, ry: 5.2, base: 0.8, tr: 0.3, cone: 1, cards: 145, cs: 1.95, ev: 1 },
  maple: { leaf: 'maple', rx: 2.7, ry: 2.0, base: 1.5, tr: 0.13, br: 5, cards: 80, cs: 1.3 },
  shrub: { leaf: 'broad', rx: 1.7, ry: 0.95, base: 0, tr: 0, cards: 26, cs: 1.1, ev: 1, shrub: 1 },
};
const SCOL = {
  camphor: { spring: ['#8fb552', '#9fbe5c'], summer: ['#4e8236', '#64923f'], autumn: ['#577f3a', '#6c8c40'], winter: ['#4d703c', '#5d7d44'] },
  willow: { spring: ['#b5d65e', '#c9e47a'], summer: ['#76a446', '#88b152'], autumn: ['#c1b356', '#d4bd5e'], winter: null },
  cherry: { spring: 'blossom', summer: ['#5f9240', '#70a049'], autumn: ['#cf5e33', '#e5913f'], winter: null },
  ginkgo: { spring: ['#b6dc6f', '#c8e482'], summer: ['#6ea544', '#7fb050'], autumn: ['#f7c818', '#fbda44'], winter: null },
  metasequoia: { spring: ['#a2d16a', '#b2da78'], summer: ['#5c9443', '#6ca04d'], autumn: ['#c05c2e', '#d37534'], winter: null },
  cedar: { spring: ['#4c7049', '#5b7f56'], summer: ['#466a47', '#557a54'], autumn: ['#486b47', '#577a55'], winter: ['#425f42', '#4f6e4e'] },
  maple: { spring: ['#b74e33', '#a4b04f'], summer: ['#70a044', '#9a4532'], autumn: ['#de3420', '#ee5d24'], winter: null },
  shrub: { spring: ['#6f9e45', '#b04533'], summer: ['#4f7f38', '#629040'], autumn: ['#7c7a38', '#a8432c'], winter: ['#55693d', '#655537'] },
};
let TREES = [];
function addTree(type, x, z, s = 1) {
  // The photographed Double-A forecourt is open lawn, not a wooded parcel.
  if (x > -130 && x < 65 && z > -658 && z < -455) return;
  if(type!=='shrub' && x>-300 && x<-150 && z>-30 && z<90) s*=0.68;
  if(pip(x,z,NE.site)||pip(x,z,NE.beds)||pip(x,z,NE.wenzhengYard)||pip(x,z,ACTIVITY_CENTER.site))return;
  const ap = ACTIVITY_CENTER.passage;
  if (segDist(x, z, [...ap[0], ...ap[1]]) < ACTIVITY_CENTER.passageWidth / 2 + 1) return;
  if (NO_TREE.some((q) => pip(x, z, q))) return;
  for (const ob of ACADEMIC_COURTS) {
    const u = (x - ob.cx) * ob.ux + (z - ob.cz) * ob.uz, v = -(x - ob.cx) * ob.uz + (z - ob.cz) * ob.ux;
    if (Math.abs(u) < ob.L / 2 + 1 && Math.abs(v) < ob.W / 2 + 1) return;
  }
  TREES.push({ type, x, z, s: s * rr(0.8, 1.2), r: rand(), rot: rand() * 6.28, v: Math.floor(rand() * 3) });
}
function placeTrees() {
  const dens = QP.trees;
  const jitter = (p, spacing, fn) => {
    spacing /= Math.sqrt(dens); const bb = pBox(p);
    for (let x = bb[0]; x < bb[2]; x += spacing) for (let z = bb[1]; z < bb[3]; z += spacing) {
      const px = x + rr(0, spacing), pz = z + rr(0, spacing);
      if (pip(px, pz, p) && !blocked(px, pz)) fn(px, pz);
    }
  };
  const weighted = (w) => { let t = rand() * w.reduce((a, b) => a + b[1], 0); for (const [k, v] of w) { if ((t -= v) <= 0) return k; } return w[0][0]; };
  for (const q of D.g) {
    if (q.k === 'wood') jitter(q.p, 7.0, (x, z) => addTree(weighted([['camphor', 5], ['metasequoia', 2], ['ginkgo', 1.2], ['cherry', 0.8], ['cedar', 1], ['maple', 0.6]]), x, z));
    else if (q.k === 'scrub') { jitter(q.p, 4.0, (x, z) => addTree('shrub', x, z, 1.1)); jitter(q.p, 13, (x, z) => addTree(weighted([['camphor', 3], ['cherry', 1], ['maple', 1]]), x, z)); }
    else jitter(q.p, 22, (x, z) => addTree(weighted([['camphor', 4], ['cherry', 2], ['ginkgo', 2], ['cedar', 1], ['maple', 1]]), x, z));
  }
  const greenPolys = D.g.map((q) => q.p);
  jitter(CAMPUS, 24, (x, z) => { if (greenPolys.some((p) => pip(x, z, p))) return; addTree(weighted([['camphor', 4], ['ginkgo', 2], ['cherry', 1], ['shrub', 3], ['maple', 0.8]]), x, z); });
  for (const r of D.r) {
    const inside = inCampus(r.p[0][0], r.p[0][1]) || inCampus(r.p[r.p.length - 1][0], r.p[r.p.length - 1][1]);
    if (r.t === 'service' && !inside) continue;
    const w = roadW(r), sp = (inside ? 8.5 : 11) / Math.sqrt(dens), type = /以仁|精业/.test(r.n || '') ? 'ginkgo' : /博爱/.test(r.n || '') ? 'metasequoia' : /博学|博思|博雅/.test(r.n || '') ? 'cherry' : 'camphor';
    for (const side of [-1, 1]) {
      const line = offsetLine(r.p, side * (w / 2 + 2.6)), cum = cumLen(line);
      for (let s2 = rr(0, sp); s2 < cum[cum.length - 1]; s2 += sp) { const q = sampleAt(line, cum, s2); if (!blocked(q.x, q.z) && q.x > REG.x0 && q.x < REG.x1 && q.z > REG.z0 && q.z < REG.z1) addTree(type, q.x, q.z, 0.95); }
    }
  }
  for (const w of WATERS) for (const o of w.outer.concat(w.inner)) {
    const ring = o.concat([o[0]]), cum = cumLen(ring), L = cum[cum.length - 1], isInner = w.inner.includes(o);
    const ccw = pArea(o) > 0;
    for (let s2 = rr(0, 6); s2 < L; s2 += 8 / Math.sqrt(dens)) {
      const q = sampleAt(ring, cum, s2); let nx = ccw ? q.dz : -q.dz, nz = ccw ? -q.dx : q.dx; if (isInner) { nx = -nx; nz = -nz; }
      const x = q.x + nx * 3.6, z = q.z + nz * 3.6;
      if (x < REG.x0 || x > REG.x1 || z < REG.z0 || z > REG.z1 || blocked(x, z)) continue;
      addTree(weighted([['willow', 6], ['cherry', 2.2], ['camphor', 1], ['maple', 0.7]]), x, z);
      if (rand() < 0.35) { const d = rr(5, 9); if (!blocked(q.x + nx * d, q.z + nz * d)) addTree('shrub', q.x + nx * d, q.z + nz * d, 0.9); }
    }
  }
  for (const b of BLD) {
    if (!inCampus(b.c[0], b.c[1]) || b.cls.special === 'station') continue;
    const ring = b.p.concat([b.p[0]]), cum = cumLen(ring), L = cum[cum.length - 1], ccw = pArea(b.p) > 0;
    for (let s2 = rr(0, 6); s2 < L; s2 += rr(5, 9)) {
      const q = sampleAt(ring, cum, s2), nx = ccw ? q.dz : -q.dz, nz = ccw ? -q.dx : q.dx, x = q.x + nx * 4.2, z = q.z + nz * 4.2;
      if (!blocked(x, z) && rand() < 0.6) addTree('shrub', x, z, rr(0.7, 1.0));
    }
  }
  for (let i = 0; i < 1600 * dens; i++) { const x = rr(REG.x0, REG.x1), z = rr(REG.z0, REG.z1); if (!inCampus(x, z) && !blocked(x, z)) addTree(weighted([['camphor', 4], ['metasequoia', 1], ['shrub', 2], ['cedar', 0.5]]), x, z, 0.9); }
  addTree('camphor', -451, 113, 1.35); addTree('camphor', -432, 151, 1.4);
  for (const [x, z] of LIB_TREES) addTree('camphor', x, z, 0.62);
  for (const [type, x, z, s] of TEACH_TREES) TREES.push({ type, x, z, s: s * rr(0.85, 1.1), r: rand(), rot: rand() * 6.28, v: Math.floor(rand() * 3) });
  {
    const [x, z] = PLAZAS.rondo, rn = mulberry(5521), put = (type, px, pz, sc) => TREES.push({ type, x: px, z: pz, s: sc, r: rn(), rot: rn() * 6.28, v: Math.floor(rn() * 3) });
    for (let i = 0; i < 30; i++) { const a = i / 30 * Math.PI * 2; put('shrub', x + Math.cos(a) * 16.6, z + Math.sin(a) * 16.6, 0.82 + rn() * 0.12); }
    put('camphor', x, z, 0.9);
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + 0.3; put('shrub', x + Math.cos(a) * 4.2, z + Math.sin(a) * 4.2, 0.7 + rn() * 0.1); }
  }
  for (let b = -17; b > -70; b -= 6.5) for (const a of [-9.6, 8.6]) { const [x, z] = gateP(a, b); addTree('ginkgo', x, z, 1.05); }
  for (let b = -18; b > -76; b -= 5) for (const a of [-12.5, 11.5]) { const [x, z] = gateP(a, b); addTree('ginkgo', x, z, 0.85); }
}
function leafAtlas(kind) {
  const c = cpuCanvas(512, 512), g = c.getContext('2d'), rn = mulberry(kind.length * 977 + 3);
  const R = (a, b) => a + (b - a) * rn();
  const gray = (lo, hi) => { const v = Math.floor(R(lo, hi)); return `rgb(${v},${v},${v})`; };
  for (let qd = 0; qd < 4; qd++) {
    const ox = (qd % 2) * 256, oy = Math.floor(qd / 2) * 256, cx = ox + 128, cy = oy + 128;
    g.save(); g.beginPath(); g.rect(ox + 2, oy + 2, 252, 252); g.clip();
    if (kind === 'willow') {
      for (let k = 0; k < 30; k++) {
        const x = cx + R(-105, 105), y = oy + R(2, 26); const len = R(170, 240), sway = R(-14, 14);
        g.strokeStyle = gray(110, 150); g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + sway, y + len * 0.5, x + sway * 0.6, y + len); g.stroke();
        for (let t = 0; t < 1; t += 0.018) {
          const px = x + sway * 2 * t * (1 - t) + sway * 0.6 * t * t, py = y + len * t;
          for (const sd of [-1, 1]) { g.save(); g.translate(px, py); g.rotate(sd * R(0.3, 0.7)); g.fillStyle = gray(165, 250); g.beginPath(); g.ellipse(sd * 3.5, 4, 2.4, 7.5, 0, 0, 7); g.fill(); g.restore(); }
        }
      }
    } else if (kind === 'needle') {
      for (let k = 0; k < 11; k++) {
        const a = R(0, 6.28), len = R(60, 120), x1 = cx + Math.cos(a) * len, y1 = cy + Math.sin(a) * len * 0.75;
        g.strokeStyle = gray(60, 90); g.lineWidth = 1.6; g.beginPath(); g.moveTo(cx, cy); g.lineTo(x1, y1); g.stroke();
        for (let t = 0.1; t < 1; t += 0.03) {
          const px = cx + (x1 - cx) * t, py = cy + (y1 - cy) * t;
          for (const sd of [-1, 1]) { const na = a + sd * R(0.8, 1.2); g.strokeStyle = gray(120, 230); g.lineWidth = 1.3; g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(na) * R(7, 13), py + Math.sin(na) * R(7, 13)); g.stroke(); }
        }
      }
    } else if (kind === 'blossom') {
      for (let k = 0; k < 40; k++) { const a = R(0, 6.28), r = 100 * Math.sqrt(rn()); g.fillStyle = `rgb(${R(90, 120)},${R(120, 150)},${R(70, 90)})`; g.beginPath(); g.ellipse(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 7, 3.5, R(0, 3), 0, 7); g.fill(); }
      for (let k = 0; k < 230; k++) {
        const a = R(0, 6.28), r = 108 * Math.pow(rn(), 0.6), x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * 0.9;
        const col = pick(['#ffd3df', '#ffc1d2', '#fff0f4', '#f7b3c8', '#ffe3ea']);
        for (let pt = 0; pt < 5; pt++) { const pa = pt / 5 * 6.28 + k; g.fillStyle = col; g.beginPath(); g.ellipse(x + Math.cos(pa) * 3.4, y + Math.sin(pa) * 3.4, 3.2, 2.3, pa, 0, 7); g.fill(); }
        g.fillStyle = '#e88aa5'; g.beginPath(); g.arc(x, y, 1.3, 0, 7); g.fill();
      }
    } else {
      g.strokeStyle = gray(55, 80); g.lineWidth = 2;
      for (let k = 0; k < 7; k++) { const a = R(0, 6.28); g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * R(50, 100), cy + Math.sin(a) * R(50, 100)); g.stroke(); }
      const n = kind === 'broad' ? 520 : 400;
      for (let k = 0; k < n; k++) {
        const a = R(0, 6.28), r = 114 * Math.pow(rn(), 0.62), x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * 0.92;
        g.save(); g.translate(x, y); g.rotate(R(0, 6.28)); g.fillStyle = gray(r > 90 ? 150 : 165, 250);
        if (kind === 'ginkgo') { g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R(7, 10), -0.55, 0.55 + Math.PI * 0.12); g.closePath(); g.fill(); }
        else if (kind === 'maple') { g.beginPath(); for (let pt = 0; pt < 10; pt++) { const rr2 = pt % 2 ? 3.2 : 8, pa = pt / 10 * 6.28; g.lineTo(Math.cos(pa) * rr2, Math.sin(pa) * rr2); } g.closePath(); g.fill(); }
        else { g.beginPath(); g.ellipse(0, 0, R(7, 10), R(3.4, 4.8), 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 0.7; g.beginPath(); g.moveTo(-8, 0); g.lineTo(8, 0); g.stroke(); }
        g.restore();
      }
    }
    g.restore();
  }
  const id = g.getImageData(0, 0, 512, 512).data, ac = mkCanvas(512, 512), ag = ac.getContext('2d'), ad = ag.createImageData(512, 512);
  for (let i = 0; i < id.length; i += 4) { const a = id[i + 3]; ad.data[i] = ad.data[i + 1] = ad.data[i + 2] = a; ad.data[i + 3] = 255; }
  ag.putImageData(ad, 0, 0);
  const oc = mkCanvas(512, 512), og = oc.getContext('2d'); og.fillStyle = kind === 'blossom' ? '#f3cfd9' : kind === 'needle' ? '#9a9a9a' : '#b9b9b9'; og.fillRect(0, 0, 512, 512);
  og.filter = 'blur(6px)'; og.drawImage(c, 0, 0); og.filter = 'none'; og.drawImage(c, 0, 0);
  const t = new THREE.CanvasTexture(oc); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const at = new THREE.CanvasTexture(ac); at.anisotropy = 4;
  return { map: t, alpha: at };
}
function barkTex() {
  const c = mkCanvas(256, 512), g = c.getContext('2d'); g.fillStyle = '#6b5a4a'; g.fillRect(0, 0, 256, 512);
  // furrowed bark: long dark fissures between lighter plates, then fine grain
  for (let i = 0; i < 140; i++) {
    let x = rand() * 256, y = rand() * 512; const len = rr(40, 160), w = rr(2, 6);
    g.strokeStyle = `rgba(28,20,14,${rr(0.35, 0.7)})`; g.lineWidth = w; g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 6; k++) { x += rr(-6, 6); y += len / 6; g.lineTo(x, y); }
    g.stroke();
  }
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${rand() < 0.5 ? '30,22,16' : '176,158,136'},${rr(0.06, 0.22)})`; g.fillRect(rand() * 256, rand() * 512, rr(1, 4), rr(4, 22)); }
  for (const dx of [-256, 256]) g.drawImage(c, dx, 0);
  const t = canvasTex(c); t.anisotropy = MAXANI; return t;
}
function treeGeometry(sp, seed, low) {
  const S = SPECIES[sp], rn = mulberry(seed * 7919 + sp.length * 131 + (low ? 17 : 0));
  const R = (a, b) => a + (b - a) * rn();
  const nrm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const W = { p: [], n: [], u: [], c: [] }, Lf = { p: [], n: [], u: [], c: [] };
  const push = (B, P, N, U, C) => { B.p.push(...P); B.n.push(...N); B.u.push(...U); for (let k = 0; k < P.length; k++) B.c.push(C); };
  const tube = (a, b, r0, r1, seg) => {
    const d = nrm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const ref = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], u = nrm(cross(d, ref)), v = cross(d, u);
    const ring = (o, r, t) => { const c = Math.cos(t), s = Math.sin(t); const nn = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s]; return [[o[0] + nn[0] * r, o[1] + nn[1] * r, o[2] + nn[2] * r], nn]; };
    for (let i = 0; i < seg; i++) {
      const t0 = i / seg * Math.PI * 2, t1 = (i + 1) / seg * Math.PI * 2;
      const [a0, n0] = ring(a, r0, t0), [a1, n1] = ring(a, r0, t1), [b1, m1] = ring(b, r1, t1), [b0, m0] = ring(b, r1, t0);
      const u0 = i / seg, u1 = (i + 1) / seg, vv = len / 2;
      push(W, [...a0, ...a1, ...b1], [...n0, ...n1, ...m1], [u0, 0, u1, 0, u1, vv], 1);
      push(W, [...a0, ...b1, ...b0], [...n0, ...m1, ...m0], [u0, 0, u1, vv, u0, vv], 1);
    }
  };
  const quad = (P, N, U, C) => { push(Lf, [...P[0], ...P[1], ...P[2]], [...N, ...N, ...N], [U[0], U[1], U[2], U[3], U[4], U[5]], C); push(Lf, [...P[0], ...P[2], ...P[3]], [...N, ...N, ...N], [U[0], U[1], U[4], U[5], U[6], U[7]], C); };
  const base = S.base, C = S.shrub ? [0, S.ry * 0.95, 0] : [0, base + S.ry, 0];
  // The leaves fill an ellipsoid; branches end inside it, or they stand out of the crown as bare sticks.
  const inside = (p, k) => { const l = Math.hypot(p[0] / S.rx, (p[1] - C[1]) / S.ry, p[2] / S.rx); return l > k ? [p[0] * k / l, C[1] + (p[1] - C[1]) * k / l, p[2] * k / l] : p; }, reach = S.weep ? 0.55 : S.leaf === 'ginkgo' ? 0.45 : 0.56;
  if (!S.shrub) {
    if (S.cone) {
      const topY = base + 2 * S.ry * 0.93;
      tube([0, 0, 0], [R(-0.1, 0.1), topY, R(-0.1, 0.1)], S.tr, S.tr * 0.12, low ? 4 : 7);
      if (!low) for (let k = 0; k < 10; k++) { const t = 0.06 + k / 10 * 0.86, y = base + 2 * S.ry * t, len = S.rx * Math.pow(1 - t, 0.85) * R(0.75, 1.05) * 0.78; for (let j = 0; j < 4; j++) { const a = R(0, 6.28); tube([0, y, 0], [Math.cos(a) * len, y - len * 0.18, Math.sin(a) * len], Math.max(0.03, S.tr * 0.25 * (1 - t)), 0.015, 3); } }
    } else {
      const top = [R(-0.3, 0.3), base + S.ry * (S.weep ? 0.55 : 0.7), R(-0.3, 0.3)];
      tube([0, 0, 0], top, S.tr, S.tr * 0.3, low ? 4 : 7);
      if (!low) for (let i = 0; i < S.br; i++) {
        const a = i / S.br * Math.PI * 2 + R(-0.35, 0.35);
        const st = [top[0] * 0.8, base + R(0.1, S.ry * 0.55), top[2] * 0.8];
        const en = inside([Math.cos(a) * S.rx * R(0.5, 0.82), C[1] + S.ry * R(-0.05, 0.6) + (S.weep ? S.ry * 0.25 : 0), Math.sin(a) * S.rx * R(0.5, 0.82)], reach);
        tube(st, en, S.tr * 0.2, S.tr * 0.05, 4);
        for (let j = 0; j < 3; j++) { const t = R(0.35, 0.75), m = [st[0] + (en[0] - st[0]) * t, st[1] + (en[1] - st[1]) * t, st[2] + (en[2] - st[2]) * t]; const e2 = inside([en[0] + R(-1, 1) * S.rx * 0.45, en[1] + R(-0.4, 0.9), en[2] + R(-1, 1) * S.rx * 0.45], reach + 0.08); tube(m, e2, S.tr * 0.075, 0.01, 3); }
      }
    }
  }
  const nCards = low ? 0 : S.cards, csz = S.cs;
  for (let i = 0; i < nCards; i++) {
    let p, out, f;
    if (S.cone) {
      const t = Math.pow(R(0.02, 0.98), 0.85), y = base + 2 * S.ry * t, maxr = S.rx * Math.pow(1 - t, 0.9);
      f = Math.sqrt(R(0.3, 1)); const a = R(0, 6.28); p = [Math.cos(a) * maxr * f, y, Math.sin(a) * maxr * f]; out = nrm([Math.cos(a), 0.5, Math.sin(a)]);
    } else {
      let dx, dy, dz, l2;
      do { dx = R(-1, 1); dy = R(-1, 1); dz = R(-1, 1); l2 = dx * dx + dy * dy + dz * dz; } while (l2 > 1 || l2 < 0.02);
      const l = Math.sqrt(l2); dx /= l; dy /= l; dz /= l;
      if (dy < -0.65) dy = -0.65 + (dy + 0.65) * 0.3;
      f = Math.pow(R(0.4, 1), 0.5);
      const g = S.leaf === 'ginkgo' ? f * 0.84 : f; // or the outermost clumps hang free in the air
      p = [C[0] + dx * S.rx * g, C[1] + dy * S.ry * g, C[2] + dz * S.rx * g];
      if (S.shrub) p[1] = Math.max(0.35, p[1]);
      out = nrm([dx, dy * 1.15, dz]);
    }
    const sh = nrm([out[0] * 0.85, out[1] * 0.85 + 0.35, out[2] * 0.85]);
    const hf = clamp((p[1] - (S.shrub ? 0 : base)) / (2 * S.ry + 0.01), 0, 1);
    const ao = clamp(0.5 + 0.5 * f, 0, 1) * (0.74 + 0.26 * hf) * R(0.85, 1.12);
    const qd = Math.floor(R(0, 4)), u0 = (qd % 2) * 0.5, v0 = Math.floor(qd / 2) * 0.5;
    const U = [u0, v0, u0 + 0.5, v0, u0 + 0.5, v0 + 0.5, u0, v0 + 0.5];
    if (S.weep && !low && R(0, 1) < 0.72 && out[1] > -0.4) {
      const tg = nrm([-out[2], 0, out[0]]), w = csz * R(0.5, 0.8), h = csz * R(1.5, 2.4);
      const P = [[p[0] - tg[0] * w / 2, p[1] - h, p[2] - tg[2] * w / 2], [p[0] + tg[0] * w / 2, p[1] - h, p[2] + tg[2] * w / 2], [p[0] + tg[0] * w / 2, p[1] + 0.2, p[2] + tg[2] * w / 2], [p[0] - tg[0] * w / 2, p[1] + 0.2, p[2] - tg[2] * w / 2]];
      quad(P, sh, U, ao);
      continue;
    }
    const rnd = nrm([R(-1, 1), R(-1, 1), R(-1, 1)]);
    const n = nrm([out[0] * 0.55 + rnd[0] * 0.45, out[1] * 0.55 + rnd[1] * 0.45 + (S.cone ? 0.4 : 0), out[2] * 0.55 + rnd[2] * 0.45]);
    const ref = Math.abs(n[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0];
    let rgt = nrm(cross(ref, n)), up = cross(n, rgt);
    const sp2 = R(0, 6.28), cs2 = Math.cos(sp2), sn2 = Math.sin(sp2);
    const r2 = [rgt[0] * cs2 + up[0] * sn2, rgt[1] * cs2 + up[1] * sn2, rgt[2] * cs2 + up[2] * sn2], u2 = [up[0] * cs2 - rgt[0] * sn2, up[1] * cs2 - rgt[1] * sn2, up[2] * cs2 - rgt[2] * sn2];
    const w = csz * R(0.75, 1.25) * (S.cone ? 1.1 : 1), h = csz * R(0.75, 1.25) * (S.cone ? 0.7 : 1);
    const P = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [p[0] + r2[0] * a * w / 2 + u2[0] * b * h / 2, p[1] + r2[1] * a * w / 2 + u2[1] * b * h / 2, p[2] + r2[2] * a * w / 2 + u2[2] * b * h / 2]);
    quad(P, sh, U, ao);
  }
  const mk = (B) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(B.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(B.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(B.c, 3)); g.computeBoundingSphere(); return g; };
  return { wood: W.p.length ? mk(W) : null, leaf: mk(Lf) };
}
// Leaves scatter light among themselves: the side away from the sun is dim, never black.
function leafGlow(m) {
  m.onBeforeCompile = (sh) => { sh.uniforms.uLeafAmb = LEAF_AMB; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uLeafAmb;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * uLeafAmb;'); };
  m.customProgramCacheKey = () => 'leafGlow';
}
function leafMaterial(tex) {
  const m = new THREE.MeshStandardMaterial({ map: tex.map, alphaMap: tex.alpha, vertexColors: true, roughness: 0.9, metalness: 0, side: THREE.DoubleSide, alphaTest: 0.22, alphaToCoverage: QUALITY !== 'low' });
  m.userData.leaf = true;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;\n#ifdef USE_INSTANCING\nattribute float aHide; varying float vHide;\n#endif')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
        vHide = aHide;
        float ph = instanceMatrix[3].x * 0.07 + instanceMatrix[3].z * 0.05;
        float k = max(position.y - 1.5, 0.0) * 0.014;
        transformed.x += sin(uTime * 1.3 + ph + position.y * 0.35) * k; transformed.z += cos(uTime * 1.07 + ph * 1.3 + position.x * 0.2) * k;
        #endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\n  // a card seen from its edge is a long blade: it thins out leaf by leaf as it turns away\n  float facing = abs(dot(normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))), normalize(vViewPosition)));\n  diffuseColor.a = clamp((diffuseColor.a - mix(1.6, 0.4, smoothstep(0.1, 0.36, facing))) / max(fwidth(diffuseColor.a), 1e-4) + 0.5, 0.0, 1.0);\n#ifdef USE_INSTANCING\nif (vHide > 0.001 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) < vHide) discard;\n#endif')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize(vNormal);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * uLeafAmb;')
      .replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace('reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );', 'reflectedLight.directDiffuse += saturate( ( dot( geometryNormal, directLight.direction ) + 0.65 ) / 1.65 ) * directLight.color * BRDF_Lambert( material.diffuseColor );').replace('reflectedLight.directSpecular += irradiance * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );', 'reflectedLight.directSpecular += min(irradiance * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material ), vec3(0.08));'))
      .replace('#include <common>', '#include <common>\nuniform float uLeafAmb;\n#ifdef USE_INSTANCING\nvarying float vHide;\n#endif');
    sh.uniforms.uLeafAmb = LEAF_AMB;
  };
  m.customProgramCacheKey = () => 'leaf';
  return m;
}
const CROWN_ATLAS = {};
function crownAtlas(kind) {
  if (CROWN_ATLAS[kind]) return CROWN_ATLAS[kind];
  const cv=cpuCanvas(512,256),g=cv.getContext('2d'),rn=mulberry(kind.length*613+27);
  // Left half: the crown from the side. Right half: the same crown from above, a ragged round top with tufts of leaves.
  for(let i=0;i<1800;i++){
    let x,y; do{x=rn()*2-1;y=rn()*2-1;}while(x*x+y*y>0.92);
    if(kind==='needle') x*=0.22+0.78*(y+1)/2;
    const px=128+x*108,py=128+y*112,r=4+rn()*10;
    const v=Math.round(150+(1-y)*32+rn()*24);g.fillStyle=`rgb(${v},${v},${v})`;
    g.beginPath();g.ellipse(px,py,kind==='willow'?r*.55:r,kind==='willow'?r*1.8:r*.75,rn()*Math.PI,0,Math.PI*2);g.fill();
  }
  for(let i=0;i<46;i++){
    const a=rn()*Math.PI*2,d=Math.sqrt(rn())*(i<16?.86:.66),tx=384+Math.cos(a)*d*92,ty=128+Math.sin(a)*d*92,tr=20+rn()*17;
    for(let k=0;k<70;k++){
      const b=rn()*Math.PI*2,q=Math.sqrt(rn()),lx=Math.cos(b)*q,ly=Math.sin(b)*q,r=3+rn()*5;
      const v=Math.round(206-54*d*d-46*q*q+(rn()-.5)*36);g.fillStyle=`rgb(${v},${v},${v})`;
      g.beginPath();g.ellipse(tx+lx*tr,ty+ly*tr,r,r*.7,rn()*Math.PI,0,Math.PI*2);g.fill();
    }
  }
  const alpha=cpuCanvas(512,256),ag=alpha.getContext('2d');ag.drawImage(cv,0,0);
  const pixels=ag.getImageData(0,0,512,256);for(let i=0;i<pixels.data.length;i+=4){const a=pixels.data[i+3];pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=a;pixels.data[i+3]=255;}ag.putImageData(pixels,0,0);
  return CROWN_ATLAS[kind]={map:canvasTex(cv,true,false),alpha:canvasTex(alpha,false,false)};
}
function crownGeometry(sp) {
  const S=SPECIES[sp],positions=[],normals=[],uv=[],colors=[];
  const bottom=S.shrub?0:S.base,top=bottom+S.ry*2,width=S.rx*2.25;
  for(const a of [0,Math.PI/2]){
    const x=Math.cos(a)*width/2,z=Math.sin(a)*width/2;
    const verts=[[-x,bottom,-z],[x,bottom,z],[x,top,z],[-x,bottom,-z],[x,top,z],[-x,top,-z]];
    verts.forEach(v=>{positions.push(...v);normals.push(0,0.8,0.6);colors.push(1,1,1);});uv.push(0,0,.5,0,.5,1,0,0,.5,1,0,1);
  }
  // Seen from above, two upright cards are a thin cross. A shallow canopy closes the crown; crownMaterial() folds it away
  // for cameras near the horizon. Its normals point straight up, which is how the shader tells it from the cards.
  const eave=bottom+S.ry*(S.cone?.5:.85),peak=bottom+S.ry*(S.cone?1.75:1.6),half=width*.46,rim=[[-1,-1],[1,-1],[1,1],[-1,1]];
  rim.forEach((a,i)=>{const b=rim[(i+1)%4];
    for(const [x,y,z] of [[0,peak,0],[b[0]*half,eave,b[1]*half],[a[0]*half,eave,a[1]*half]]){positions.push(x,y,z);normals.push(0,1,0);uv.push(.75+x/half*.245,.5+z/half*.49);const v=y===peak?1:.8;colors.push(v,v,v);}
  });
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geo.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geo.computeBoundingSphere();return geo;
}
function crownMaterial(tex) {
  const m=leafMaterial(tex),leaf=m.onBeforeCompile;
  m.onBeforeCompile=(sh)=>{
    leaf(sh);
    sh.vertexShader=sh.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
        if (normal.y > 0.99) {
          vec3 toEye = cameraPosition - instanceMatrix[3].xyz;
          float open = smoothstep(0.42, 0.82, toEye.y / max(length(toEye), 1.0));
          transformed = open < 0.01 ? vec3(0.0) : vec3(position.x * open, position.y, position.z * open);
        }`);
  };
  m.customProgramCacheKey=()=>'crown';
  return m;
}
let TREE_GROUPS = [], TREE_MESHES = [], LEAF_TEX = {}, WOOD_MAT = null;
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color(), _c2 = new THREE.Color(), _e = new THREE.Euler();
// ---- the roller coaster (fictional; see rollerCoaster.js) ----
let COASTER = null, COASTER_TRACK = null;
// Is something `top` metres tall at (x, z) in the way of the train, whose riders need `reach` metres to the side, or of the station?
function inCoasterWay(x, z, top, reach) {
  if (!COASTER_TRACK) { const C = COASTER_TRACK = { C: buildCoaster(), G: new Grid(12) }; for (let i = 0; i < C.C.n; i += 3) { const px = C.C.pos[i * 3], pz = C.C.pos[i * 3 + 2]; C.G.add(i, [px - 7, pz - 7, px + 7, pz + 7]); } }
  if (pip(x, z, STATION_FOOTPRINT) || nearestOnPoly(x, z, STATION_FOOTPRINT)[0] < reach - 1.7) return true;
  const P = COASTER_TRACK.C.pos;
  return COASTER_TRACK.G.at(x, z).some((i) => P[i * 3 + 1] - 2 < top && Math.hypot(P[i * 3] - x, P[i * 3 + 2] - z) < reach);
}
function clearTreesFromCoaster() {
  const keep = TREES.filter((t) => { const S = SPECIES[t.type]; return !inCoasterWay(t.x, t.z, (S.base + 2 * S.ry) * t.s, S.rx * t.s + 1.8); });
  TREES.length = 0; TREES.push(...keep);
}
function buildRollerCoaster() {
  // Where a column may not stand: ways, buildings, paving, courts and slabs, each with the margin its foot needs.
  const G = new Grid(16), items = [], put = (q, bb, pad) => { G.add(items.length, [bb[0] - pad, bb[1] - pad, bb[2] + pad, bb[3] + pad]); items.push(q); };
  const area = (p, pad) => put({ p, pad }, pBox(p), pad), way = (p, half) => { for (let i = 0; i < p.length - 1; i++) put({ seg: [...p[i], ...p[i + 1]], pad: half }, pBox([p[i], p[i + 1]]), half); };
  for (const r of D.r) way(r.p, roadW(r) / 2 + 1);
  for (const r of D.pa) way(r.p, pathW(r) / 2 + 0.8);
  for (const b of BLD) for (const p of b.parts || [b.p]) area(p, 1.5);
  for (const b of BRIDGES) area(b.p, 0.8);
  for (const q of [...D.sq, ...SPORTS_PITCHES.filter((s) => Math.abs(pArea(s.p)) < PITCH_MAX), ...D.lu.filter((l) => l.k === 'parking')]) area(q.p, 0.8);
  for (const p of [PLAZAS.gate, PLAZAS.xueyuan, ...GATE_FORE]) if (p) area(p, 0.8);
  for (const q of HARD_GROUND) {
    for (const p of q.edges || []) way([...p, p[0]], 0.9);
    for (const p of q.solids || []) area(p, 0.8);
    if (q.feet !== true) { if (q.p) put({ p: q.p, pad: 0.8, feet: q.feet }, pBox(q.p), 0.8); else way(q.line, q.w / 2 + 0.8); }
  }
  // Nor on or against anything that has been built there: planters, raised stones, kerbs, steps, hedges, fences, rims of pools.
  const built = []; scene.traverse((m) => { if (m.isMesh && !m.isInstancedMesh && m !== waterObj && !m.material.transparent) built.push(m); });
  const taken = builtNearGround(built, REG, (COASTER_TRACK?.C || buildCoaster()).pos);
  const siteFree = (x, z) => inRegion(x, z) && !taken(x, z, 0.95) && !G.at(x, z).some((k) => { const q = items[k]; return q.seg ? segDist(x, z, q.seg) < q.pad : (pip(x, z, q.p) || nearestOnPoly(x, z, q.p)[0] < q.pad) && !(q.feet && q.feet.some((p) => pip(x, z, p))); });
  const TALL = new Grid(16); for (const b of BLD) for (const p of b.parts || [b.p]) TALL.add([p, b.h], pBox(p));
  COASTER = createCoaster({ low: QUALITY === 'low', nightMats: NIGHT_MATS, siteFree, groundAt, isWet, inWater,
    solid: (x, y, z) => TALL.at(x, z).some(([p, h]) => y < h + 0.5 && pip(x, z, p)) });
  WSEG.push(...COASTER.colliders.walls); WCYL.push(...COASTER.colliders.posts); WCAPS.push(...COASTER.colliders.caps); scene.add(COASTER.group);
  COLUMN_FEET = new Grid(12); for (const c of COASTER.colliders.posts) if (c[3] < 1) COLUMN_FEET.add(c, [c[0] - 5, c[1] - 5, c[0] + 5, c[1] + 5]);
}
// Is something of radius r (4 m at most) at (x, z) in the way of a coaster column? The track is laid before anything is planted or parked.
let COLUMN_FEET = null;
const byColumn = (x, z, r) => !!COLUMN_FEET && COLUMN_FEET.at(x, z).some((c) => Math.hypot(c[0] - x, c[1] - z) < c[2] + r);
// Keep every crown out of the buildings: a tree standing inside a footprint goes, one whose crown would cut
// into a wall shrinks until it clears, and one that would have to shrink too far goes as well.
function clearTreesFromBuildings() {
  const polys = [];
  for (const b of BLD) {
    const ps = b.extra?.special === 'xueyuan' ? XY_PODS.map((q) => q.p).concat(XY_LINKS) : b.parts || [b.p];
    for (const q of ps) polys.push({ q, bb: pBox(q), h: b.h });
  }
  const keep = [];
  for (const t of TREES) {
    const S = SPECIES[t.type], base = S.base * t.s;
    let rc = S.rx * t.s * 0.8, ok = true;
    for (const P of polys) {
      if (P.h <= base || t.x < P.bb[0] - rc || t.x > P.bb[2] + rc || t.z < P.bb[1] - rc || t.z > P.bb[3] + rc) continue;
      if (pip(t.x, t.z, P.q)) { ok = false; break; }
      const d = nearestOnPoly(t.x, t.z, P.q)[0];
      if (d < rc) { if (d < S.rx * t.s * 0.8 * 0.55) { ok = false; break; } rc = d; }
    }
    if (!ok) continue;
    const k = rc / (S.rx * t.s * 0.8);
    if (k < 1) t.s *= k;
    keep.push(t);
  }
  TREES.length = 0; TREES.push(...keep);
}
// The first planting is made on the frozen inputs; then the trees in the way of a correction go and its own are added.
function settleTrees() {
  const planted = LEGACY.TREES, key = (q) => q.join();
  inLegacyWorld(() => { TREES = planted.map((t) => ({ ...t, of: t })); clearTreesFromBuildings(); clearTreesFromCoaster(); });
  const put = (t) => { TREES.push(t); };
  // trees that belong to a building (library planters, teaching courts) follow it
  const own = (w) => w.LIB_TREES.map(([x, z]) => ['camphor', x, z, 0.62]).concat(w.TEACH_TREES), was = new Set(own(LEGACY).map(key)), now = own({ LIB_TREES, TEACH_TREES }), is = new Set(now.map(key));
  const gone = new Set(own(LEGACY).filter((q) => !is.has(key(q))).map((q) => q[1] + ',' + q[2])), court = new Set(now.map((q) => q[1] + ',' + q[2]));
  const known = new Set(LEGACY.NO_TREE.map(String)), yards = NO_TREE.filter((q) => !known.has(String(q))), inYard = (x, z) => yards.some((q) => { const b = boxOf(q); return x > b[0] && x < b[2] && z > b[1] && z < b[3] && pip(x, z, q); });
  TREES = planted.filter((t) => { const at = t.x + ',' + t.z; return court.has(at) || (!gone.has(at) && !inYard(t.x, t.z) && CORR.keepsTree(t)); });
  for (const q of now) if (!was.has(key(q))) { const rn = mulberry(seedOf(key(q))); put({ type: q[0], x: q[1], z: q[2], s: q[3] * (0.85 + rn() * 0.25), r: rn(), rot: rn() * 6.28, v: Math.floor(rn() * 3) }); }
  const solid = (x, z) => inWater(x, z) || BLD.some((b) => x > b.bb[0] && x < b.bb[2] && z > b.bb[1] && z < b.bb[3] && solidFootprints(b).some((p) => pip(x, z, p)));
  CORR.plant({ put, solid, free: (x, z) => !blocked(x, z) && !inWater(x, z) && !NO_TREE.some((q) => pip(x, z, q)), dens: QP.trees });
  clearTreesFromBuildings(); clearTreesFromCoaster();
  TREES = TREES.filter((t) => !byColumn(t.x, t.z, trunkR(t) + 0.3));
  // Crowns under or beside a viaduct stay below its deck.
  const spans = new Grid(24); for (const v of VIADUCTS) for (let i = 1; i < v.p.length; i++) spans.add([...v.p[i - 1], ...v.p[i], v.y, v.w / 2], pBox([v.p[i - 1], v.p[i]]).map((c, k) => c + (k < 2 ? -12 : 12)));
  TREES = TREES.filter((t) => {
    const S = SPECIES[t.type], s0 = t.s; if (S.shrub) return true;
    for (const v of spans.at(t.x, t.z)) if (segDist(t.x, t.z, v) < v[5] + S.rx * t.s) t.s = Math.min(t.s, (v[4] - 2.1) / ((S.base + 2 * S.ry) * 1.08));
    return t.s === s0 || t.s > 0.45; // small trees elsewhere are meant to be small
  });
}
const treesBySpecies = (list) => { const out = {}; list.forEach((t, i) => { (out[t.type + ':' + t.v] ||= []).push(i); }); return out; };
function buildTrees() {
  for (const m of TREE_MESHES) scene.remove(m);
  TREE_MESHES = []; TREE_GROUPS = [];
  for (const k of ['broad', 'willow', 'ginkgo', 'needle', 'maple', 'blossom']) LEAF_TEX[k] = leafAtlas(k);
  WOOD_MAT = new THREE.MeshStandardMaterial({ map: barkTex(), color: '#ffffff', roughness: 0.95, vertexColors: true });
  WOOD_MAT.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n#ifdef USE_INSTANCING\nattribute float aHide; varying float vHide;\n#endif').replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\nvHide = aHide;\n#endif');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n#ifdef USE_INSTANCING\nvarying float vHide;\n#endif').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n#ifdef USE_INSTANCING\nif (vHide > 0.001 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) < vHide) discard;\n#endif')
      .replace('#include <common>', '#include <common>\nuniform float uLeafAmb;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * uLeafAmb;'); // light from the leaves around
    sh.uniforms.uLeafAmb = LEAF_AMB;
  };
  WOOD_MAT.customProgramCacheKey = () => 'treewood';
  const stretch = new Map(); for (const items of Object.values(treesBySpecies(LEGACY.TREES))) for (const i of items) stretch.set(LEGACY.TREES[i].of, rr(0.92, 1.08));
  const total = {}, crowns = {}; for (const t of TREES) total[t.type] = (total[t.type] || 0) + 1;
  for (const [key, items] of Object.entries(treesBySpecies(TREES))) {
    const [sp, vs] = key.split(':'), v = +vs, S = SPECIES[sp];
    const near = treeGeometry(sp, v + 1, false), far = treeGeometry(sp, v + 1, true);
    const lm = leafMaterial(LEAF_TEX[S.leaf]);
    const mkI = (geo, mat, shadow, n = items.length) => { if (!geo) return null; if (geo.getAttribute('aHide')) geo = geo.clone(); geo.setAttribute('aHide', new THREE.InstancedBufferAttribute(new Float32Array(n), 1)); const im = new THREE.InstancedMesh(geo, mat, n); im.count = 0; im.frustumCulled = false; im.castShadow = shadow; im.receiveShadow = true; im.setColorAt(0, _c.set('#fff')); im.instanceColor.array.fill(1); scene.add(im); TREE_MESHES.push(im); return im; };
    // the far crowns of a species' three variants are the same two planes: one mesh, one draw call
    const g = { sp, items, lm, nearLeaf: mkI(near.leaf, lm, QUALITY !== 'low'), farLeaf: crowns[sp] ||= mkI(crownGeometry(sp), crownMaterial(crownAtlas(S.leaf)), false, total[sp]), nearWood: mkI(near.wood, WOOD_MAT, QUALITY !== 'low'), farWood: mkI(far.wood, WOOD_MAT, false), mats: new Float32Array(items.length * 16), cols: new Float32Array(items.length * 3), fade: new Float32Array(items.length), xz: new Float32Array(items.length * 2), slot: new Int32Array(items.length) };
    items.forEach((ti, j) => { const t = TREES[ti]; _e.set(0, t.rot, 0); _q.setFromEuler(_e); _m4.compose(_v.set(t.x, 0, t.z), _q, _s.set(t.s, t.s * (stretch.get(t) ?? 0.92 + 0.16 * t.r), t.s)); _m4.toArray(g.mats, j * 16); g.xz[j * 2] = t.x; g.xz[j * 2 + 1] = t.z; });
    for (const m of [g.nearLeaf, g.farLeaf]) if (m && !NO_AO.includes(m)) NO_AO.push(m);
    if (g.nearWood) AO_NEAR.push(g.nearWood);
    TREE_GROUPS.push(g);
  }
  applySeasonToTrees();
}
let lodKey = '', lodAt = 0;
const treeFrustum = new THREE.Frustum(), treeProjection = new THREE.Matrix4(), cullCam = new THREE.PerspectiveCamera(), treePlanes = new Float64Array(24);
function treeInView(x, y, z, r) {
  const P = treePlanes;
  for (let k = 0; k < 24; k += 4) if (P[k] * x + P[k + 1] * y + P[k + 2] * z + P[k + 3] < -r) return false;
  return true;
}
function putInstance(im, k, mats, cols, i) {
  const M = im.instanceMatrix.array;
  for (let a = k * 16, b = i * 16, e = a + 16; a < e; a++, b++) M[a] = mats[b];
  if (cols && im.instanceColor) { const C = im.instanceColor.array; C[k * 3] = cols[i * 3]; C[k * 3 + 1] = cols[i * 3 + 1]; C[k * 3 + 2] = cols[i * 3 + 2]; }
}
// Upload only the part of a buffer that is in use (a zero-length range would mean all of it).
function sendRange(attr, n) { if (n > 0) { attr.clearUpdateRanges(); attr.addUpdateRange(0, n); attr.needsUpdate = true; } }
function sendInstances(im, n) { im.count = n; im.visible = n > 0; sendRange(im.instanceMatrix, n * 16); if (im.instanceColor) sendRange(im.instanceColor, n * 3); }
function updateTreeLOD(force) {
  if (!TREE_GROUPS.length) return;
  const cx = camera.position.x, cz = camera.position.z, cy = camera.position.y;
  const R = 230 + Math.min(Math.max(cy, 0), 600) * 0.45;
  const key = `${Math.round(cx / 10)},${Math.round(cz / 10)},${Math.round(R / 25)},${camera.quaternion.toArray().map(v=>Math.round(v*30)).join(',')},${camera.aspect.toFixed(2)}`;
  if (!force) { if (key === lodKey) return; const now = performance.now(); if (now - lodAt < 110) return; lodAt = now; }
  lodKey = key;
  const R2 = R * R;
  camera.updateMatrixWorld(); cullCam.copy(camera); cullCam.fov = Math.min(150, camera.fov + 40); cullCam.updateProjectionMatrix(); cullCam.updateMatrixWorld();
  treeProjection.multiplyMatrices(cullCam.projectionMatrix, cullCam.matrixWorldInverse); treeFrustum.setFromProjectionMatrix(treeProjection);
  treeFrustum.planes.forEach((p, k) => { treePlanes[k * 4] = p.normal.x; treePlanes[k * 4 + 1] = p.normal.y; treePlanes[k * 4 + 2] = p.normal.z; treePlanes[k * 4 + 3] = p.constant; });
  const farLimit = Math.pow(QUALITY === 'low' ? 3400 : 5600, 2), clear2 = (camera.userData.reviewClearRadius || 0) ** 2;
  for (const g of TREE_GROUPS) g.farLeaf.count = 0;
  for (const g of TREE_GROUPS) {
    const NL = g.nearLeaf, FL = g.farLeaf, NW = g.nearWood, FW = g.farWood, xz = g.xz, hide = NL.geometry.attributes.aHide, hideW = NW && NW.geometry.attributes.aHide;
    let nn = 0, nf = 0, fl = FL.count;
    for (let j = 0, N = g.items.length; j < N; j++) {
      const x = xz[j * 2], z = xz[j * 2 + 1], dx = x - cx, dz = z - cz, d2 = dx * dx + dz * dz;
      if (d2 > farLimit || d2 < clear2 || !treeInView(x, 9, z, 26)) continue;
      if (d2 < R2) {
        if (!g.bare) putInstance(NL, nn, g.mats, g.cols, j);
        if (NW) putInstance(NW, nn, g.mats, null, j);
        g.slot[nn] = j; hide.array[nn] = g.fade[j]; if (NW) hideW.array[nn] = g.fade[j];
        nn++;
      } else if (!g.bare) putInstance(FL, fl++, g.mats, g.cols, j);
      else if (FW) putInstance(FW, nf++, g.mats, null, j);
    }
    sendInstances(NL, nn); if (g.bare) NL.visible = false; FL.count = fl;
    if (NW) sendInstances(NW, nn); if (FW) sendInstances(FW, nf);
    sendRange(hide, nn); if (NW) sendRange(hideW, nn);
  }
  for (const g of TREE_GROUPS) sendInstances(g.farLeaf, g.farLeaf.count);
  updateHedgeLOD(cx, cy, cz);
}
function updateTreeFade(dt) {
  if (!TREE_GROUPS.length) return;
  const veh = mode === 'walk' && ((DRIVE.on && DRIVE.cam === 'chase') || (RIDE.on && RIDE.cam === 'chase'));
  const C = camera.position, T = veh ? VEH_FOCUS : controls.target, dx = T.x - C.x, dy = T.y - C.y, dz = T.z - C.z, L = Math.hypot(dx, dy, dz) || 1, ux = dx / L, uy = dy / L, uz = dz / L, step = Math.min(1, dt * 3.5);
  const walking = mode === 'walk', low = veh || (!walking && (C.y < 70 || -uy < 0.4)), reach = veh ? L + 0.5 : L - 6;
  for (const g of TREE_GROUPS) {
    const S = SPECIES[g.sp], NL = g.nearLeaf, NW = g.nearWood, ah = NL.geometry.attributes.aHide, aw = NW && NW.geometry.attributes.aHide;
    let ch = false;
    for (let k = 0; k < NL.count; k++) {
      const j = g.slot[k], t = TREES[g.items[j]], rc = Math.max(S.rx, S.ry * 0.75) * t.s + 1.2;
      const vx = t.x - C.x, vy = (S.base + S.ry * 0.85) * t.s - C.y, vz = t.z - C.z, along = vx * ux + vy * uy + vz * uz;
      let want = 0;
      if (low && along > -rc && along < reach - (veh ? 0 : rc) && Math.hypot(vx - ux * along, vy - uy * along, vz - uz * along) < rc + Math.max(0, along) * 0.03) want = 1;
      else if (walking ? vx * vx + vy * vy + vz * vz < rc * rc * 0.45 : C.y < 35 && along > -rc && vx * vx + vy * vy + vz * vz < (rc + 5) * (rc + 5)) want = 1;
      const f = g.fade[j], nf = f + clamp(want - f, -step, step);
      if (nf !== f) { g.fade[j] = nf; ah.array[k] = nf; if (aw) aw.array[k] = nf; ch = true; }
    }
    if (ch) { ah.needsUpdate = true; if (aw) aw.needsUpdate = true; }
  }
}
function applySeasonToTrees() {
  for (const g of TREE_GROUPS) {
    const cs = SCOL[g.sp][season];
    const bare = cs === null, blossom = cs === 'blossom';
    g.bare = bare; g.nearLeaf.visible = g.farLeaf.visible = !bare;
    if(g.farWood) g.farWood.visible=bare;
    const tex = blossom ? LEAF_TEX.blossom : LEAF_TEX[SPECIES[g.sp].leaf];
    if (g.lm.map !== tex.map) { g.lm.map = tex.map; g.lm.alphaMap = tex.alpha; g.lm.needsUpdate = true; }
    g.items.forEach((ti, j) => {
      const t = TREES[ti];
      if (bare) _c.set('#ffffff');
      else if (blossom) _c.set('#ffffff').lerp(_c2.set('#f4dde4'), t.r);
      else { _c.set(cs[0]).lerp(_c2.set(cs[1]), t.r > 0.75 ? 1 : t.r * 0.6); _c.offsetHSL((t.r - 0.5) * 0.02, 0, (t.r - 0.5) * 0.08); }
      g.cols[j * 3] = _c.r; g.cols[j * 3 + 1] = _c.g; g.cols[j * 3 + 2] = _c.b;
    });
  }
  lodKey = '';
}

let HEDGES = null;
// Grass tufts: a few thousand instanced blade clusters on a fixed world grid around a low camera, only where the ground
// map is grass, swaying in the wind, faded out towards the edge of the patch so they never pop.
let GRASS = null;
function grassHash(i, j, k) { let h = (i * 374761393 + j * 668265263 + k * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function buildGrass() {
  const rn = mulberry(911), pos = [], col = [], nor = [];
  for (let k = 0; k < 11; k++) {
    const a = rn() * 6.283, lean = 0.15 + rn() * 0.35, h = 0.06 + rn() * 0.11, w = 0.011 + rn() * 0.008;
    const ox = (rn() - 0.5) * 0.3, oz = (rn() - 0.5) * 0.3, dx = Math.cos(a), dz = Math.sin(a), px = -dz * w, pz = dx * w, tint = 0.85 + rn() * 0.3;
    const P = (t, half) => [ox + dx * lean * h * t * t + px * half, h * t, oz + dz * lean * h * t * t + pz * half];
    const tri = (A, Bv, C, ta, tb, tc) => { for (const [v, t] of [[A, ta], [Bv, tb], [C, tc]]) { pos.push(...v); nor.push(0, 1, 0); const c = (0.55 + 0.5 * t) * tint; col.push(c, c * 1.03, c * 0.92); } };
    const b0 = P(0, 1), b1 = P(0, -1), m0 = P(0.55, 0.65), m1 = P(0.55, -0.65), tip = P(1, 0);
    tri(b0, b1, m1, 0, 0, 0.55); tri(b0, m1, m0, 0, 0.55, 0.55); tri(m0, m1, tip, 0.55, 0.55, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime; sh.uniforms.uGrass = SEASON_U.uGrass;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 gw = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float sw = sin(uTime * 1.6 + gw.x * 0.31 + gw.z * 0.23) * 0.6 + sin(uTime * 3.1 + gw.x * 1.3 - gw.z * 0.7) * 0.25;
        float hh = transformed.y * transformed.y;
        transformed.x += sw * hh * 3.0; transformed.z += sw * hh * 1.5;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uGrass;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= uGrass * 1.75;')
      .replace('#include <common>', '#include <common>\nuniform float uShade;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * uShade;');
    sh.uniforms.uShade = SHADE_AMB;
  };
  mat.customProgramCacheKey = () => 'grassTuft';
  const lowQ = QUALITY === 'low', R = lowQ ? 12 : 18, S = lowQ ? 0.5 : 0.36, cap = Math.ceil(Math.PI * R * R / (S * S) * 1.05);
  const mesh = new THREE.InstancedMesh(g, mat, cap); mesh.count = 0; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.layers.set(1);
  scene.add(mesh);
  GRASS = { mesh, R, S, cx: 1e9, cz: 1e9, mask: null };
}
// Where no grass grows: half-metre cells, one bit each. Paving, steps, beds and hedges are often laid as slabs over a green
// ground picture, so their own faces are drawn in here before the buffers go.
const TUFTS = { n: 2, W: Math.round(REGW) * 2, H: Math.round(REGH) * 2, cover: null };
function coverGrass() {
  const { n, W, H } = TUFTS, m = TUFTS.cover = new Uint8Array(W * H + 7 >> 3), PAD = 0.14 * n, X = [0, 0, 0], Z = [0, 0, 0], A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0];
  for (const [k, { p, n: N }] of Object.entries(BUFS)) {
    if (k === 'paint') continue; const least = k === 'garden' ? 0.15 : 0.005; // a lawn laid as a sheet keeps its blades
    for (let o = 0; o < p.length; o += 9) {
      if (N[o + 1] < 0.7) continue; const top = Math.max(p[o + 1], p[o + 4], p[o + 7]); if (top > 0.75 || top < least) continue;
      for (let v = 0; v < 3; v++) { X[v] = (p[o + v * 3] - REG.x0) * n; Z[v] = (p[o + v * 3 + 2] - REG.z0) * n; }
      const s = Math.sign((X[1] - X[0]) * (Z[2] - Z[0]) - (X[2] - X[0]) * (Z[1] - Z[0]));
      for (let v = 0; v < 3; v++) { const w = (v + 1) % 3, a = -(Z[w] - Z[v]) * s, b = (X[w] - X[v]) * s, l = Math.hypot(a, b) || 1; A[v] = a / l; B[v] = b / l; C[v] = PAD - (a * X[v] + b * Z[v]) / l; }
      const i0 = Math.max(0, Math.floor(Math.min(X[0], X[1], X[2]) - PAD)), i1 = Math.min(W - 1, Math.ceil(Math.max(X[0], X[1], X[2]) + PAD)), j0 = Math.max(0, Math.floor(Math.min(Z[0], Z[1], Z[2]) - PAD)), j1 = Math.min(H - 1, Math.ceil(Math.max(Z[0], Z[1], Z[2]) + PAD));
      for (let j = j0; j <= j1; j++) {
        const c0 = B[0] * (j + 0.5) + C[0], c1 = B[1] * (j + 0.5) + C[1], c2 = B[2] * (j + 0.5) + C[2];
        for (let i = i0, q = j * W + i0; i <= i1; i++, q++) { const x = i + 0.5; if (A[0] * x + c0 >= 0 && A[1] * x + c1 >= 0 && A[2] * x + c2 >= 0) m[q >> 3] |= 1 << (q & 7); }
      }
    }
  }
}
// 1: the ground picture is green here, 2: it is asphalt. Read in blocks, and only those somebody asks about.
function groundLook() {
  const { n, W, H } = TUFTS, B = 128, bw = Math.ceil(W / B), blocks = [], c = cpuCanvas(B, B), g = c.getContext('2d'), size = GROUND.canvas.width / W;
  const read = (bi, bj) => {
    g.clearRect(0, 0, B, B); g.drawImage(GROUND.canvas, bi * B * size, bj * B * size, B * size, B * size, 0, 0, B, B);
    const d = g.getImageData(0, 0, B, B).data, a = new Uint8Array(B * B);
    for (let o = 0, q = 0; o < d.length; o += 4, q++) a[q] = d[o + 1] > d[o] * 1.1 && d[o + 1] > d[o + 2] * 1.2 ? 1 : d[o + 1] < 124 && Math.abs(d[o] - d[o + 2]) < 16 ? 2 : 0;
    return a;
  };
  return (x, z) => {
    const i = Math.floor((x - REG.x0) * n), j = Math.floor((z - REG.z0) * n); if (i < 0 || j < 0 || i >= W || j >= H) return 0;
    const bi = i / B | 0, bj = j / B | 0; return (blocks[bj * bw + bi] ||= read(bi, bj))[(j % B) * B + i % B];
  };
}
// Is the ground picture green here? Read once in strips, to spare phones a copy of the whole campus.
function greenMask(over) {
  const { n, W, H } = TUFTS, m = new Uint8Array(W * H + 7 >> 3), rows = 256, c = cpuCanvas(W, rows), g = c.getContext('2d'), size = GROUND.canvas.width / W;
  for (let top = 0; top < H; top += rows) {
    const k = Math.min(rows, H - top); g.clearRect(0, 0, W, rows); g.drawImage(GROUND.canvas, 0, top * size, W * size, k * size, 0, 0, W, k); if (over) g.drawImage(over, 0, -top, W, H);
    const d = g.getImageData(0, 0, W, k).data;
    for (let o = 0, q = top * W; o < d.length; o += 4, q++) {
      if (d[o + 1] > d[o] * 1.1 && d[o + 1] > d[o + 2] * 1.2) m[q >> 3] |= 1 << (q & 7);
    }
  }
  return (x, z) => { const i = Math.floor((x - REG.x0) * n), j = Math.floor((z - REG.z0) * n), q = j * W + i; return i >= 0 && j >= 0 && i < W && j < H && (m[q >> 3] >> (q & 7) & 1) === 1; };
}
function grassMaskBuild() {
  // Green rubber/acrylic paint is not vegetation. White mask pixels fail the
  // grass-color test, while transparent surroundings retain the original lawn.
  const green = greenMask(courtMaskCanvas()), { n, W, cover } = TUFTS, [x0, z0, x1, z1] = pBox(STATION_FOOTPRINT);
  return (x, z) => { if (!green(x, z) || (x > x0 && x < x1 && z > z0 && z < z1)) return false; const q = Math.floor((z - REG.z0) * n) * W + Math.floor((x - REG.x0) * n); return !cover || !(cover[q >> 3] >> (q & 7) & 1); };
}
function updateGrass() {
  if (!GRASS) return;
  const cp = camera.position, on = cp.y - groundAt(cp.x, cp.z) < 30 && season !== 'winter';
  GRASS.mesh.visible = on; if (!on) return;
  if (Math.abs(cp.x - GRASS.cx) < 1.2 && Math.abs(cp.z - GRASS.cz) < 1.2) return;
  GRASS.cx = cp.x; GRASS.cz = cp.z;
  const grows = GRASS.mask ||= grassMaskBuild(), { R, S, mesh } = GRASS;
  let n = 0;
  const i0 = Math.floor((cp.x - R) / S), i1 = Math.ceil((cp.x + R) / S), j0 = Math.floor((cp.z - R) / S), j1 = Math.ceil((cp.z + R) / S);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const x = (i + grassHash(i, j, 1)) * S, z = (j + grassHash(i, j, 2)) * S, d = Math.hypot(x - cp.x, z - cp.z);
    if (d > R) continue;
    if (!grows(x, z)) continue;
    const fade = 1 - smooth(R * 0.62, R, d), sc = (0.75 + grassHash(i, j, 3) * 0.6) * fade;
    if (sc < 0.05) continue;
    _e.set(0, grassHash(i, j, 4) * 6.283, 0); _q.setFromEuler(_e);
    _m4.compose(_v.set(x, 0, z), _q, _s.set(sc, sc * (0.8 + grassHash(i, j, 5) * 0.5), sc)); mesh.setMatrixAt(n++, _m4);
    if (n >= mesh.instanceMatrix.count) break;
  }
  mesh.count = n; mesh.instanceMatrix.needsUpdate = true;
}
function buildHedges() {
  const fits = ([x, z]) => !blocked(x, z) && !inWater(x, z) && !inCoasterWay(x, z, 0.9, 2.5);
  const segs = strew(() => D.r.filter((r) => !r.bare && r.t !== 'service' && inCampus(r.p[0][0], r.p[0][1]) && inCampus(r.p[r.p.length - 1][0], r.p[r.p.length - 1][1])), (r) => {
    const out = [], add = (line, color) => {
      const cum = cumLen(line), L = cum[cum.length - 1];
      for (let s2 = 1.5; s2 < L - 1.5; s2 += 3.2) { const q = sampleAt(line, cum, s2); if (fits([q.x, q.z])) out.push([q.x, q.z, Math.atan2(q.dz, q.dx), color]); }
    };
    const w = roadW(r), col = /以仁|精业|博爱/.test(r.n || '') ? 'red' : /博学|博思|博雅/.test(r.n || '') ? 'gold' : 'green';
    for (const side of [-1, 1]) add(offsetLine(r.p, side * (w / 2 + 1.7)), col);
    return out;
  }, (q) => fits(q) && ![-1.1, 0, 1.1].some((d) => byColumn(q[0] + Math.cos(q[2]) * d, q[1] + Math.sin(q[2]) * d, 0.85)));
  const hc = mkCanvas(256, 256), hg = hc.getContext('2d'); hg.fillStyle = '#8a8a8a'; hg.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3000; i++) { const v = Math.floor(rr(110, 250)); hg.fillStyle = `rgb(${v},${v},${v})`; hg.beginPath(); hg.ellipse(rand() * 256, rand() * 256, rr(2.5, 5), rr(1.4, 2.6), rand() * 3, 0, 7); hg.fill(); }
  const ht = canvasTex(hc);
  // the clipped, lumpy surface up close; past a few dozen metres the lumps are thinner than a pixel and a coarse box does
  const bush = (sx, sy, sz) => {
    const geo = new THREE.BoxGeometry(3.3, 0.88, 1.04, sx, sy, sz); geo.translate(0, 0.44, 0);
    const pa = geo.attributes.position, cols = [];
    for (let i = 0; i < pa.count; i++) {
      let x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
      const top = smooth(0.5, 0.88, y);
      z *= 1 - top * top * 0.3; x *= 1 - top * top * 0.06;
      const lump = Math.sin(x * 5.3 + z * 3.1) * Math.sin(y * 6.7 + x * 2.3) * 0.045 + Math.sin(x * 13.1 + y * 9.7 + z * 7.3) * 0.022;
      const dx = x, dy = y - 0.35, dz = z * 1.6, l = Math.hypot(dx * 0.35, dy, dz) || 1;
      if (y > 0.02) { x += dx * 0.35 / l * lump; y += dy / l * lump; z += dz / l * lump; }
      pa.setXYZ(i, x, Math.max(0, y), z);
      const v = 0.62 + 0.48 * smooth(0, 0.9, y) + Math.sin(x * 7.7 + z * 5.1) * 0.06; cols.push(v, v, v);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    geo.computeVertexNormals();
    const na = geo.attributes.normal, at = new Map(), key = (i) => [pa.getX(i), pa.getY(i), pa.getZ(i)].map((v) => Math.round(v * 500)).join(); // one normal per corner: soft edges
    for (let i = 0; i < pa.count; i++) { const k = key(i), q = at.get(k) || [0, 0, 0]; q[0] += na.getX(i); q[1] += na.getY(i); q[2] += na.getZ(i); at.set(k, q); }
    for (let i = 0; i < pa.count; i++) { const q = at.get(key(i)), l = Math.hypot(...q) || 1; na.setXYZ(i, q[0] / l, q[1] / l, q[2] / l); }
    return geo;
  };
  hedge(correctionKit()); const lt = MAT.hedgeTex.clone(); lt.wrapS = lt.wrapT = THREE.RepeatWrapping; lt.repeat.set(3, 0.95); lt.needsUpdate = true; // the leaves of the clipped beds
  const im = new THREE.InstancedMesh(bush(16, 5, 6), new THREE.MeshStandardMaterial({ map: lt, bumpMap: ht, bumpScale: 0.8, vertexColors: true, roughness: 1 }), segs.length); leafGlow(im.material);
  const COL = { green: ['#4c7a33', '#56853a', '#45702f'], red: ['#4c7a33', '#56853a', '#7d3328'], gold: ['#56853a', '#6d8a38', '#8f8a3a'] };
  const looks = carry(segs, (q) => [rr(0.9, 1.1), pick(COL[q[3]])]);
  segs.forEach(([x, z, a], i) => {
    const [sy, tint] = looks[i];
    _e.set(0, -a, 0); _q.setFromEuler(_e); _m4.compose(_v.set(x, 0, z), _q, _s.set(1, sy, 1)); im.setMatrixAt(i, _m4); im.setColorAt(i, _c.set(tint));
    PROPS.push({ p: rectPoly(x, z, 3.25, 1.0, a), top: 0.85 * sy, c: [x, z], inst: true });
  });
  const far = new THREE.InstancedMesh(bush(6, 3, 2), im.material, segs.length); far.setColorAt(0, _c);
  const speck = new THREE.InstancedMesh(bush(2, 2, 1), im.material, segs.length); speck.setColorAt(0, _c);
  HEDGES = { near: im, far, speck, m: im.instanceMatrix.array.slice(), c: im.instanceColor.array.slice(), n: segs.length };
  for (const h of [im, far, speck]) { h.castShadow = h.receiveShadow = true; h.frustumCulled = false; h.count = 0; h.layers.set(1); scene.add(h); }
}
// Packs the hedge pieces in view into the detailed and the coarse mesh; called with the tree LOD and its widened frustum.
function updateHedgeLOD(cx, cy, cz) {
  if (!HEDGES) return;
  const { near, far, speck, m, c, n } = HEDGES, R2 = (QUALITY === 'low' ? 45 : 80) ** 2, D2 = (700 * (mode === 'walk' ? 1 : 1 + Math.max(0, cy - 60) / 120) + 120) ** 2;
  let a = 0, b = 0, e = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 16, x = m[o + 12], z = m[o + 14], d = (x - cx) * (x - cx) + (z - cz) * (z - cz);
    if (d > D2 || !treeInView(x, 0.5, z, 12)) continue;
    if (d + cy * cy < R2) putInstance(near, a++, m, c, i); else if (d + cy * cy < 122500) putInstance(far, b++, m, c, i); else putInstance(speck, e++, m, c, i);
  }
  sendInstances(near, a); sendInstances(far, b); sendInstances(speck, e);
}
let LAMP_GLOW = null;
const LAMP_POS = [];
// Kerb stones along both edges of campus roads and dashed centre lines on the wider ones. Junctions are left open:
// a sample that falls on another road's carriageway gets no kerb and no paint.
function buildCurbs() {
  OWNER = -1;
  const roads = D.r.filter((r) => !r.bare && r.p.length > 1 && r.p.some((q) => inCampus(q[0], q[1])));
  const G = new Grid(30), segs = [];
  D.r.forEach((r, ri) => {
    const w = roadW(r) / 2;
    for (let i = 0; i < r.p.length - 1; i++) {
      const a = r.p[i], b = r.p[i + 1], k = segs.length; segs.push([a, b, w, r]);
      G.add(k, [Math.min(a[0], b[0]) - w - 2, Math.min(a[1], b[1]) - w - 2, Math.max(a[0], b[0]) + w + 2, Math.max(a[1], b[1]) + w + 2]);
    }
  });
  const segD = (x, z, a, b) => { const ex = b[0] - a[0], ez = b[1] - a[1], t = clamp(((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1), 0, 1); return Math.hypot(x - a[0] - ex * t, z - a[1] - ez * t); };
  const past = (x, z, a, b) => (x - b[0]) * (b[0] - a[0]) + (z - b[1]) * (b[1] - a[1]) > 0;
  const beyond = (x, z, a, b, r) => (r.butt === 'end' && b === r.p.at(-1) && past(x, z, a, b)) || (r.butt === 'start' && a === r.p[0] && past(x, z, b, a));
  const onOther = (x, z, r, pad, on) => G.at(x, z).some((k) => { const [a, b, w, rr2] = segs[k]; return rr2 !== r && !on?.has(rr2) && segD(x, z, a, b) < w + pad && !beyond(x, z, a, b, rr2); });
  // a street drawn in pieces runs on past their joints
  const runsOn = new Map(D.r.map((r) => [r, new Set(roads.filter((q) => q !== r && roadW(q) === roadW(r) && [0, -1].some((i) => [0, -1].some((j) => {
    const a = r.p.at(i), b = q.p.at(j), c = r.p.at(i ? -2 : 1), d = q.p.at(j ? -2 : 1), u = [a[0] - c[0], a[1] - c[1]], v = [d[0] - b[0], d[1] - b[1]];
    return Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.6 && u[0] * v[0] + u[1] * v[1] > 0.85 * Math.hypot(...u) * Math.hypot(...v);
  }))))]));
  const paved = HARD_GROUND.filter((q) => q.at === 'road' && q.p);   // squares laid over a road have a kerb of their own
  const okAt = (x, z) => x > REG.x0 && x < REG.x1 && z > REG.z0 && z < REG.z1 && !inWater(x, z) && groundAt(x, z) < 0.05 && !paved.some((q) => { const b = boxOf(q.p); return x > b[0] && x < b[2] && z > b[1] && z < b[3] && pip(x, z, q.p); });
  // A pale yard lane has an edge only where lawn begins: between paved aprons a kerb would lie loose in the middle of the yard.
  // Nor does one stand between two stretches of asphalt.
  const look = groundLook(), green = (x, z) => look(x, z) === 1, tar = (x, z) => look(x, z) === 2;
  for (const r of roads) {
    const w = roadW(r), pale = r.plain && r.col, ring = Math.hypot(r.p[0][0] - r.p.at(-1)[0], r.p[0][1] - r.p.at(-1)[1]) < 1, stone = ring ? 1.5 : 6;
    for (const side of [-1, 1]) {
      const line = offsetLine(r.p, side * (w / 2 + 0.08)), cum = cumLen(line), L = cum[cum.length - 1];
      let run = null;
      const flush = (end) => {
        if (run == null) return;
        if (end - run < 4) { run = null; return; } // a stump, not an edge
        for (let s0 = run; s0 < end - 0.2; s0 += stone) {
          const s1 = Math.min(end, s0 + stone), q0 = sampleAt(line, cum, s0), q1 = sampleAt(line, cum, s1);
          addBox('curb', (q0.x + q1.x) / 2, 0, (q0.z + q1.z) / 2, Math.hypot(q1.x - q0.x, q1.z - q0.z) + 0.04, 0.16, 0.13, Math.atan2(q1.z - q0.z, q1.x - q0.x), 'curb');
        }
        run = null;
      };
      const free = (q, on = runsOn.get(r)) => okAt(q.x, q.z) && !onOther(q.x, q.z, r, 0.3, on);
      if (free(sampleAt(line, cum, 0), null) && !ring) continue; // not off a junction but out of a square or a yard: no kerb across that
      for (let t = 0; t <= L; t += 1) {
        const q = sampleAt(line, cum, t), ok = free(q) && (pale ? green(q.x - q.dz * side * 0.35, q.z + q.dx * side * 0.35) : !tar(q.x - q.dz * side * 1.4, q.z + q.dx * side * 1.4));
        if (ok && run == null) run = t; else if (!ok) flush(t);
      }
      flush(L);
    }
  }
  const strip = (q0, q1, width) => addCap('paint', rectPoly((q0.x + q1.x) / 2, (q0.z + q1.z) / 2, Math.hypot(q1.x - q0.x, q1.z - q0.z), width, Math.atan2(q1.z - q0.z, q1.x - q0.x)), 0.025);
  // Crossings: bars along the road, over its whole width.
  const zebras = [];
  for (const set of CORR.marks) { if (set.zebra) zebras.push(set.zebra); for (const [ax, az, bx, bz, w] of set) strip({ x: ax, z: az }, { x: bx, z: bz }, w); }
  for (const [k, x, z] of D.n) {
    if (k !== 'crossing') continue;
    let best = null, bd = 12;
    for (const i of G.at(x, z)) { const [a, b, w, r] = segs[i], d = segD(x, z, a, b); if (d < bd && !r.bare && r.t !== 'proposed' && r.t !== 'construction') { bd = d; best = { a, b, w, r }; } }
    if (!best) continue;
    const { a, b, w, r } = best, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, off = (x - a[0]) * -uz + (z - a[1]) * ux, n = Math.floor((w * 2 - 0.5) / 0.9), bars = [];
    for (let i = 0; i < n; i++) { const v = (i - (n - 1) / 2) * 0.9 - off, cx = x - uz * v, cz = z + ux * v; if (okAt(cx - ux * 2, cz - uz * 2) && okAt(cx + ux * 2, cz + uz * 2) && !onOther(cx, cz, r, -0.5)) bars.push([cx, cz]); }
    if (bars.length < 4 || zebras.some((q) => Math.hypot(q[0] - x, q[1] - z) < 5)) continue;
    zebras.push([x, z]); for (const [cx, cz] of bars) strip({ x: cx - ux * 2, z: cz - uz * 2 }, { x: cx + ux * 2, z: cz + uz * 2 }, 0.45);
  }
  // Lane lines. Kept clear of junctions and crossings; long straight stretches stay one piece.
  const lane = (r, off, width, dash, gap) => {
    const line = off ? offsetLine(r.p, off) : r.p, cum = cumLen(line), L = cum[cum.length - 1], at = (t) => sampleAt(line, cum, Math.min(L, t));
    const ok = (q) => okAt(q.x, q.z) && !onOther(q.x, q.z, r, dash ? 1.5 : 0) && !zebras.some((c) => Math.hypot(c[0] - q.x, c[1] - q.z) < roadW(r) / 2 + 2.6 && Math.abs((c[0] - q.x) * q.dx + (c[1] - q.z) * q.dz) < 2.6);
    if (dash) { for (let t = 3; t < L - 3; t += dash + gap) { const q0 = at(t), q1 = at(t + dash); if (ok(q0) && ok(q1)) strip(q0, q1, width); } return; }
    let from = null, last = null;
    for (let t = 0; t <= L + 1.9; t += 2) {
      const q = at(t), good = ok(q);
      if (from && (!good || Math.abs(q.dx * from.dz - q.dz * from.dx) > 0.02)) { if (last !== from) strip(from, last, width); from = good ? last : null; }
      if (good) { from ||= q; last = q; }
    }
    if (from && last !== from) strip(from, last, width);
  };
  for (const r of D.r) {
    if (r.bare || r.plain || r.p.length < 2 || r.t === 'proposed' || r.t === 'construction' || !r.p.some((q) => q[0] > REG.x0 && q[0] < REG.x1 && q[1] > REG.z0 && q[1] < REG.z1)) continue;
    const w = roadW(r);
    if (/^(primary|secondary|tertiary|motorway)$/.test(r.t)) {
      for (const s of [-1, 1]) { lane(r, s * (w / 2 - 0.6), 0.15); if (r.ow) lane(r, s * w / 6, 0.14, 4, 6); }
      if (!r.ow) lane(r, 0, 0.18);
    } else if (w >= 6.5 && !r.ow) lane(r, 0, 0.13, 2.2, 3.8);
  }
}
function lampPoles() {
  const poles = [];
  // Lamps with a second, lower arm over the footway stand at the main gate (r08) and by the middle bridge (r38).
  const pair = [[...gateP(0, -6), 34], [BRIDGE_SPEC[1].x, BRIDGE_SPEC[1].z, 34]], doubled = (x, z) => pair.some(([a, b, r]) => Math.hypot(x - a, z - b) < r);
  for (const r of D.r) {
    const inside = inCampus(r.p[0][0], r.p[0][1]) || inCampus(r.p[r.p.length - 1][0], r.p[r.p.length - 1][1]);
    if (r.noLamps || !inside && !['primary', 'secondary', 'tertiary'].includes(r.t)) continue;
    const w = roadW(r), line = offsetLine(r.p, w / 2 + 0.9), cum = cumLen(line), sp = inside ? 28 : 36;
    for (let s = 10; s < cum[cum.length - 1]; s += sp) { const q = sampleAt(line, cum, s); if (q.x < REG.x0 || q.x > REG.x1 || q.z < REG.z0 || q.z > REG.z1 || inWater(q.x, q.z)) continue; poles.push([q.x, q.z, Math.atan2(q.dz, -q.dx), inside ? 6.5 : 10, inside && doubled(q.x, q.z)]); } // the arm reaches over the carriageway
  }
  for (const r of D.pa) {
    if (!inCampus(r.p[0][0], r.p[0][1])) continue;
    const line = offsetLine(r.p, 2), cum = cumLen(line);
    for (let s = 8; s < cum[cum.length - 1]; s += 24) { const q = sampleAt(line, cum, s); if (!inWater(q.x, q.z) && !blocked(q.x, q.z)) poles.push([q.x, q.z, 0, 3.4]); }
  }
  return seatLamps(poles, LAMPS_SET);
}
// Offsetting a line past a junction or round a bend puts poles on other carriageways, squares and buildings. Each goes to
// the nearest edge, turned to face what it lights, or is left out. `placed` stand where the pictures show them.
function seatLamps(poles, placed = []) {
  const lanes = new Grid(20), PUSH = 0.6, FAR = 16;
  const lane = (p, half) => { for (let i = 0; i < p.length - 1; i++) lanes.add({ a: p[i], b: p[i + 1], half }, pBox([p[i], p[i + 1]]).map((v, k) => v + (k < 2 ? -half : half))); };
  for (const r of D.r) if (r.t !== 'proposed' && r.t !== 'construction') lane(r.p, roadW(r) / 2 + 0.3);
  const squares = [...HARD_GROUND.filter((q) => q.p && q.feet !== true).map((q) => q.p), ...D.lu.filter((l) => l.k === 'parking').map((l) => l.p), ...SPORTS_PITCHES.filter((q) => Math.abs(pArea(q.p)) < PITCH_MAX).map((q) => q.p)].map((p) => ({ p, bb: pBox(p) }));
  for (const q of HARD_GROUND) if (q.line && q.feet !== true) lane(q.line, q.w / 2 + 0.3);
  const solid = BLD.flatMap((b) => (b.cls.special === 'station' ? [] : solidFootprints(b))).map((p) => ({ p, bb: pBox(p) }));
  const posts = new Grid(8); for (const c of WCYL) if (c[3] < 2 && c[4] > 0.3) posts.add(c, [c[0] - 2, c[1] - 2, c[0] + 2, c[1] + 2]);
  const inBox = (x, z, bb, m = 0) => x > bb[0] - m && x < bb[2] + m && z > bb[1] - m && z < bb[3] + m;
  // How far to go to leave whatever surface (x, z) stands on, or null.
  const way = (x, z) => {
    let far = null, depth = 0;
    for (const { a, b, half } of lanes.at(x, z)) {
      const ex = b[0] - a[0], ez = b[1] - a[1], t = clamp(((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1), 0, 1), px = a[0] + ex * t, pz = a[1] + ez * t, d = Math.hypot(x - px, z - pz);
      if (half - d <= depth) continue;
      const l = Math.hypot(ex, ez) || 1, [nx, nz] = d > 0.05 ? [(x - px) / d, (z - pz) / d] : [-ez / l, ex / l]; depth = half - d; far = [nx * (depth + PUSH), nz * (depth + PUSH)];
    }
    if (far) return far;
    for (const { p, bb } of squares) if (inBox(x, z, bb) && pip(x, z, p)) { const [d, px, pz] = nearestOnPoly(x, z, p), k = (d + PUSH) / (d || 1); return d < FAR ? [(px - x) * k, (pz - z) * k] : [FAR, FAR]; }
    return null;
  };
  const kept = new Grid(3), out = [], keep = (pole) => { const [x, z] = pole; out.push(pole); kept.add(pole, [x - 3, z - 3, x + 3, z + 3]); };
  for (const q of placed) if (!inCoasterWay(q[0], q[1], q[3] + 0.8, 3.4)) keep(q);
  for (const q of poles) {
    let [x, z, a, h] = q, go = way(x, z), k = 0;
    for (; go && k < 6; k++, go = way(x, z)) { x += go[0]; z += go[1]; a = Math.atan2(-go[0], -go[1]); }
    if (go || Math.hypot(x - q[0], z - q[1]) > FAR || inWater(x, z) || !inRegion(x, z)) continue;
    if (solid.some(({ p, bb }) => inBox(x, z, bb, 0.5) && (pip(x, z, p) || nearestOnPoly(x, z, p)[0] < 0.5))) continue;
    if (posts.at(x, z).some((c) => Math.hypot(c[0] - x, c[1] - z) < c[2] + 0.4) || kept.at(x, z).some((o) => Math.hypot(o[0] - x, o[1] - z) < 3)) continue;
    if (inCoasterWay(x, z, h + 0.8, 3.4)) continue;
    keep([x, z, a, h, ...q.slice(4)]);
  }
  return out;
}
function buildLamps() {
  const poles = lampPoles();
  for (const [x, z] of poles) LAMP_POS.push([x, z]);
  LAMP_U.paint = () => { // the picture of lamp light on the campus, for the first dusk
    LAMP_U.paint = null;
    const bb = pBox(CAMPUS), N = createNightLight([bb[0] - 40, bb[1] - 40, bb[2] + 40, bb[3] + 40], QUALITY === 'low' ? 0.5 : 1);
    for (const [x, z, a, h, , foot = 0] of poles) { const o = h > 5 ? 2 : 0; if (foot < 6) N.pool(x + Math.sin(a) * o, z + Math.cos(a) * o, lampPool(h)); }
    for (const [from, to, o] of [...NIGHT_PLACES, ...LIGHTS_SET]) N.spread(from, to, o);
    const t = new THREE.DataTexture(N.pixels(), N.W, N.H); t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
    LAMP_U.uLampMap.value = t; LAMP_U.uLampBox.value.set(...N.box); CLEANUP.push(() => t.dispose());
  };
  const byKind = new Map(), glow = [], tone = [];
  for (const q of poles) { const k = q[3] + (q[4] ? 'd' : ''); if (!byKind.has(k)) byKind.set(k, []); byKind.get(k).push(q); }
  MAT.lampPole = plainMat('#e6e8e8', { roughness: 0.5 });
  for (const list of byKind.values()) {
    const h = list[0][3], double = !!list[0][4], g = lampParts(THREE, h, { double, low: QUALITY === 'low' }), at = lampHeads(h, double);
    const pm = new THREE.InstancedMesh(mergeColored(g.pole), h > 5 ? MAT.lampPole : MAT.metal, list.length), hm = new THREE.InstancedMesh(mergeColored(g.head), g.cool ? MAT.lampCool : MAT.lamp, list.length), shade = g.cool ? [0.5, 0.75, 1.5] : h < 1.3 ? [0.3, 0.3, 0.3] : [1, 1, 1];
    list.forEach(([x, z, a, , , foot = 0], i) => { _e.set(0, a, 0); _q.setFromEuler(_e); _m4.compose(_v.set(x, foot, z), _q, _s.set(1, 1, 1)); pm.setMatrixAt(i, _m4); hm.setMatrixAt(i, _m4); for (const [y, o] of at) { glow.push(x + Math.sin(a) * o, foot + y, z + Math.cos(a) * o); tone.push(...shade); } });
    pm.castShadow = h > 5; pm.layers.set(1); hm.layers.set(1); scene.add(pm, hm);
    const far = h > 5 ? 900 : 380, cell = list.length < 40 ? 4000 : 600; // the rare kinds are one mesh for the campus
    for (const c of [...chunkify(pm, far, cell), ...chunkify(hm, far, cell)]) NO_AO.push(c);
  }
  const gc = mkCanvas(64, 64), gx = gc.getContext('2d'), gr = gx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,232,190,1)'); gr.addColorStop(0.1, 'rgba(255,214,150,.62)'); gr.addColorStop(0.28, 'rgba(255,200,130,.2)'); gr.addColorStop(0.6, 'rgba(255,192,120,.05)'); gr.addColorStop(1, 'rgba(255,190,120,0)'); gx.fillStyle = gr; gx.fillRect(0, 0, 64, 64);
  const gp = Float32Array.from(glow);
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(gp, 3)); gg.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(tone), 3));
  LAMP_GLOW = new THREE.Points(gg, new THREE.PointsMaterial({ map: canvasTex(gc, true, false), size: 9, vertexColors: true, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: true }));
  // a glow is a halo seen from afar; walking right under a lamp it fades out instead of filling the screen
  LAMP_GLOW.material.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vFade;')
      .replace('#include <fog_vertex>', 'vFade = smoothstep(5.0, 28.0, -mvPosition.z);\ngl_PointSize = min(gl_PointSize, 260.0);\n#include <fog_vertex>');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFade;')
      .replace('#include <opaque_fragment>', 'diffuseColor.a *= vFade;\n#include <opaque_fragment>');
  };
  LAMP_GLOW.layers.set(1); scene.add(LAMP_GLOW);
  const bare = ([x, z]) => !blocked(x, z) && !inWater(x, z) && !byColumn(x, z, 1);
  const benches = strew(() => D.pa, (r) => { const out = []; for (let i = 0; i < r.p.length - 1; i += 2) {
    const a = r.p[i], b = r.p[i + 1], mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    if (!inCampus(mx, mz) || rand() > 0.45) continue;
    let near = false; for (const w of WATERS) if (mx > w.bb[0] - 25 && mx < w.bb[2] + 25 && mz > w.bb[1] - 25 && mz < w.bb[3] + 25) near = true;
    if (!near) continue;
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), ox = -Math.sin(ang) * 2.2, oz = Math.cos(ang) * 2.2;
    if (bare([mx + ox, mz + oz])) out.push([mx + ox, mz + oz, -ang]);
  } return out; }, bare);
  const bp = [], wood = [0.5, 0.33, 0.2], iron = [0.09, 0.09, 0.1];
  const B = (sx, sy, sz, x, y, z, c, rx = 0) => { const g = new THREE.BoxGeometry(sx, sy, sz); if (rx) g.rotateX(rx); g.translate(x, y, z); bp.push([g, c]); };
  for (const z of [-0.19, -0.07, 0.05, 0.17]) B(1.8, 0.035, 0.1, 0, 0.44, z, wood);
  for (const y of [0.6, 0.74]) B(1.8, 0.1, 0.03, 0, y, 0.27 + (y - 0.6) * 0.18, wood, 0.18);
  for (const x of [-0.75, 0.75]) {
    B(0.05, 0.42, 0.06, x, 0.21, -0.17, iron); B(0.05, 0.8, 0.06, x, 0.4, 0.25, iron, 0.18);
    B(0.05, 0.05, 0.5, x, 0.41, 0.02, iron); B(0.05, 0.04, 0.44, x, 0.63, 0.0, iron);
  }
  const bm = new THREE.InstancedMesh(mergeColored(bp), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.15 }), benches.length);
  for (const [x, z, a] of benches) PROPS.push({ p: rectPoly(x, z, 1.8, 0.6, -a), top: 0.8, c: [x, z], inst: true });
  benches.forEach(([x, z, a], i) => { _e.set(0, a, 0); _q.setFromEuler(_e); _m4.compose(_v.set(x, 0, z), _q, _s.set(1, 1, 1)); bm.setMatrixAt(i, _m4); });
  bm.castShadow = true; bm.layers.set(1); scene.add(bm);
  chunkify(bm, 320, 300);
}

let BUSH_GRID = null;
let BIKE_SPOTS = [], BIKE_CHUNKS = [], BIKE_PROPS = [];
function bushAt(x, z) {
  if (!BUSH_GRID) { BUSH_GRID = new Grid(8); TREES.forEach((t, i) => { const r = SPECIES[t.type].rx * t.s * (t.type === 'shrub' ? 0.8 : 0.12) + 0.9; BUSH_GRID.add(i, [t.x - r, t.z - r, t.x + r, t.z + r]); }); }
  return BUSH_GRID.at(x, z).some((i) => { const t = TREES[i], r = SPECIES[t.type].rx * t.s * (t.type === 'shrub' ? 0.8 : 0.12) + 0.9; return Math.hypot(t.x - x, t.z - z) < r; });
}
function buildBikes() {
  const parts = [];
  const rod = (a, b, r, color) => {
    const aa = new THREE.Vector3(...a), bb = new THREE.Vector3(...b), d = bb.clone().sub(aa);
    const g = new THREE.CylinderGeometry(r, r, d.length(), r < 0.02 ? 3 : 4, 1, true); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate(...aa.add(bb).multiplyScalar(0.5).toArray()); parts.push([g, color]);
  };
  const wheel = new THREE.TorusGeometry(0.33, 0.035, 3, 14);
  for (const dx of [-0.52, 0.52]) { const w = wheel.clone(); w.translate(dx, 0.36, 0); parts.push([w, 0.08]); }
  const back = [-0.52, 0.36, 0], crank = [-0.05, 0.36, 0], seatTop = [-0.22, 0.85, 0], front = [0.52, 0.36, 0], stem = [0.37, 0.84, 0];
  for (const [a, b] of [[back, crank], [back, seatTop], [seatTop, crank], [seatTop, stem], [crank, stem], [stem, front], [stem, [0.41, 1.02, 0]]]) rod(a, b, 0.026, 1);
  for (const dx of [-0.52, 0.52]) for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; rod([dx, 0.36, 0], [dx + Math.cos(a) * 0.3, 0.36 + Math.sin(a) * 0.3, 0], 0.009, 0.45); }
  const seat = new THREE.BoxGeometry(0.25, 0.05, 0.14); seat.translate(-0.25, 0.92, 0); parts.push([seat, 0.15]);
  const post = new THREE.BoxGeometry(0.05, 0.4, 0.05); post.translate(-0.25, 0.72, 0); parts.push([post, 1]);
  const bar = new THREE.BoxGeometry(0.05, 0.05, 0.5); bar.translate(0.42, 0.98, 0); parts.push([bar, 0.15]);
  for (const y of [0.8, 0.98]) { rod([0.49, y, -0.16], [0.76, y, -0.16], 0.015, 0.25); rod([0.49, y, 0.16], [0.76, y, 0.16], 0.015, 0.25); rod([0.76, y, -0.16], [0.76, y, 0.16], 0.015, 0.25); }
  for (const z of [-0.16, 0.16]) for (const x of [0.49, 0.62, 0.76]) rod([x, 0.8, z], [x, 0.98, z], 0.01, 0.25);
  rod([-0.12, 0.34, 0.03], [-0.3, 0.0, 0.2], 0.012, 0.3);
  const geo = mergeColored(parts);
  const clear = ([x, z]) => !inWater(x, z) && !bushAt(x, z) && !NO_TREE.some((q) => pip(x, z, q));
  // no bike inside a building or under a post
  const free = ([x, z]) => !CORR.taken(x, z) && !byColumn(x, z, 1) && !WCYL.some((c) => c[3] < 1.1 && c[4] > 0.3 && Math.hypot(c[0] - x, c[1] - z) < c[2] + 0.8)
    && !BLD.some((b) => b.cls.special !== 'station' && Math.hypot(b.c[0] - x, b.c[1] - z) < 120 && (b.parts || [b.p]).some((p) => pip(x, z, p)));
  const spots = strew(() => BLD.filter((b) => /食堂|求|楼|苑|图书馆/.test(b.name) && b.cls.special !== 'station' && b.cls.special !== 'activityConstruction' && (!b.parts || b.plan)), (b) => {
    const out = [], e = edgeFacing(b.p, b.c[0] + 20, b.c[1] + 40, 20); if (!e) return out;
    const n = Math.min(28, Math.floor(e.len * 0.9 / 1.1)) * (/食堂|图书馆/.test(b.name) ? 1 : 0.4);
    for (let k = 0; k < n; k++) {
      const t = 0.08 + 0.84 * k / n, x = e.a[0] + (e.b[0] - e.a[0]) * t + e.nx * 4.2, z = e.a[1] + (e.b[1] - e.a[1]) * t + e.nz * 4.2;
      const ap = ACTIVITY_CENTER.passage, passage = segDist(x, z, [...ap[0], ...ap[1]]) < ACTIVITY_CENTER.passageWidth / 2 + 0.8;
      if (!passage && !pip(x, z, ACTIVITY_CENTER.site) && clear([x, z])) out.push([x, z, Math.atan2(e.nz, e.nx) + rr(-0.12, 0.12) + Math.PI * 0.08]);
    }
    return out;
  }, (q) => clear(q) && free(q) && !NO_BIKES.some((r) => pip(q[0], q[1], r)));
  for (const q of BIKES_SET) if (!byColumn(q[0], q[1], 1) && !inWater(q[0], q[1]) && !bushAt(q[0], q[1]) && !(q[0] > 200 && BLD.some((b) => pip(q[0], q[1], b.p)))) spots.push(q);
  for (const q of ACTIVITY_CENTER.twoWheelers) if (clear(q)) spots.push([...q]);
  BIKE_SPOTS = spots;
  BIKE_PROPS=spots.map(([x,z,a],bikeIndex)=>{
    const base=groundAt(x,z),prop={p:rectPoly(x,z,1.8,.75,a),base,top:base+1.1,c:[x,z],inst:true,bikeIndex};
    PROPS.push(prop);return prop;
  });
  const bm = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 }), spots.length);
  const cols = ['#f2c200', '#1f8fe0', '#2fb35a', '#f2c200', '#1f8fe0'];
  const lean = new THREE.Euler(0, 0, 0, 'YXZ'), paint = carry(spots, () => pick(cols));
  spots.forEach(([x, z, a], i) => { lean.set(-0.11, -a, 0); _q.setFromEuler(lean); _m4.compose(_v.set(x, groundAt(x,z), z), _q, _s.set(1, 1, 1)); bm.setMatrixAt(i, _m4); bm.setColorAt(i, _c.set(paint[i])); });
  bm.castShadow = false; bm.layers.set(1); scene.add(bm);
  BIKE_CHUNKS = chunkify(bm, 180, 240, true);
}
function syncParkedBike(k,active) {
  const prop=BIKE_PROPS[k];if(!prop)return;
  prop.inst=active;
  if(active){const [x,z,a]=BIKE_SPOTS[k],base=groundAt(x,z);Object.assign(prop,{p:rectPoly(x,z,1.8,.75,a),base,top:base+1.1,c:[x,z]});}
  rebuildPropGrid();
}
function mergeColored(parts) {
  const pos = [], nor = [], col = [], limbs = [];
  for (const [g, shade, limb = 0] of parts) {
    const ng = g.index ? g.toNonIndexed() : g; const p = ng.attributes.position, n = ng.attributes.normal;
    const [cr, cg, cb] = Array.isArray(shade) ? shade : [shade, shade, shade];
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(cr, cg, cb); limbs.push(limb); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aLimb', new THREE.Float32BufferAttribute(limbs, 1));
  return g;
}

const LIFE = [];
let LIFE_ON = true;
// Split a static InstancedMesh into spatial chunks: each chunk gets a tight bounding sphere, so the renderer frustum-culls
// it, and updateChunks() drops chunks beyond maxD. Props that are only a few pixels tall far away cost nothing there.
const CHUNKS = [];
function chunkify(im, maxD, cell = 140, life = false) {
  const groups = new Map(), m = new THREE.Matrix4(), v = new THREE.Vector3(), col = new THREE.Color();
  for (let i = 0; i < im.count; i++) {
    im.getMatrixAt(i, m); v.setFromMatrixPosition(m);
    const k = Math.floor(v.x / cell) + ',' + Math.floor(v.z / cell);
    if (!groups.has(k)) groups.set(k, []); groups.get(k).push(i);
  }
  const parent = im.parent || scene; parent.remove(im);
  const out = [];
  for (const ids of groups.values()) {
    const c = new THREE.InstancedMesh(im.geometry, im.material, ids.length);
    ids.forEach((i, j) => { im.getMatrixAt(i, m); c.setMatrixAt(j, m); if (im.instanceColor) { im.getColorAt(i, col); c.setColorAt(j, col); } });
    c.castShadow = im.castShadow; c.receiveShadow = im.receiveShadow; c.layers.mask = im.layers.mask;
    if (im.customDepthMaterial) c.customDepthMaterial = im.customDepthMaterial;
    c.computeBoundingSphere(); c.userData.maxD = maxD; c.userData.life = life; c.userData.ids = ids;
    parent.add(c); CHUNKS.push(c); out.push(c);
  }
  return out;
}
const _cv = new THREE.Vector3();
function updateChunks() {
  const cp = camera.position, far = mode === 'walk' ? 1 : 1 + Math.max(0, cp.y - 60) / 120;
  STADIUM_SCENE?.update(camera);
  for (const c of CHUNKS) {
    const bs = c.boundingSphere; _cv.copy(bs.center);
    c.visible = (!c.userData.life || LIFE_ON) && _cv.distanceTo(cp) - bs.radius < c.userData.maxD * far;
  }
}
let PEOPLE = null;
function pedestrianCandidates() {
  const routes = [];
  D.pa.forEach((r,i)=>{if(r.p.length>1&&inCampus(...r.p[0]))routes.push({p:r.p,id:`footpath-${i}`,name:r.n});});
  D.r.forEach((r,i)=>{if(r.p.length>1&&inCampus(...r.p[0])&&r.t!=='service'){
    const w=roadW(r);for(const side of [1,-1])routes.push({p:offsetLine(r.p,side*(w/2+.6)),id:`road-${i}-side-${side}`,name:r.n});
  }});
  return routes;
}
function pedestrianGridItems(grid,a,b,radius=0) {
  const found=new Set();
  if(!grid)return found;
  for(let i=Math.floor((Math.min(a[0],b[0])-radius)/grid.c);i<=Math.floor((Math.max(a[0],b[0])+radius)/grid.c);i++)
    for(let j=Math.floor((Math.min(a[1],b[1])-radius)/grid.c);j<=Math.floor((Math.max(a[1],b[1])+radius)/grid.c);j++)
      for(const k of grid.m.get(grid.k(i,j))||[])found.add(k);
  return found;
}
function pedestrianParkedVehicles(a,b,radius) {
  const found=[];
  for(const k of pedestrianGridItems(PGRID,a,b,radius)){
    const q=PROPS[k];if(q.inst&&q.bikeIndex!=null){const angle=BIKE_SPOTS[q.bikeIndex][2];found.push({id:'bike-'+q.bikeIndex,x:q.c[0],z:q.c[1],a:angle,halfL:.9,halfW:.375,p:q.p,base:q.base,top:q.top});}
  }
  const x0=Math.min(a[0],b[0])-radius-3,x1=Math.max(a[0],b[0])+radius+3,z0=Math.min(a[1],b[1])-radius-3,z1=Math.max(a[1],b[1])+radius+3;
  if(!CARS)return found;
  // parked cars by 8 m cell; a car that was driven gets a new matrix (exitCar), which drops the grid
  const last=CARS.parkedM[CARS.parkedM.length-1];
  if(!CARS.grid||CARS.grid.last!==last||CARS.grid.n!==CARS.parkedM.length){CARS.grid=new Grid(8);CARS.grid.last=last;CARS.grid.n=CARS.parkedM.length;CARS.parkedM.forEach((m,k)=>{const e=m.elements;CARS.grid.add(k,[e[12],e[14],e[12],e[14]]);});}
  const near=[];
  for(let i=Math.floor(x0/8);i<=Math.floor(x1/8);i++)for(let j=Math.floor(z0/8);j<=Math.floor(z1/8);j++){const c=CARS.grid.m.get(CARS.grid.k(i,j));if(c)near.push(...c);}
  near.sort((u,v)=>u-v).forEach(k=>{
    const m=CARS.parkedM[k];if(k===CARS.taken)return;const e=m.elements,x=e[12],z=e[14];if(x<x0||x>x1||z<z0||z>z1)return;
    const angle=Math.atan2(e[2],e[0]);found.push({id:'car-'+k,x,z,a:angle,halfL:2.3,halfW:.92,p:rectPoly(x,z,4.6,1.84,angle),base:e[13],top:e[13]+1.6});
  });
  return found;
}
function pedestrianSegmentClear(a,b,radius=PEDESTRIAN_RADIUS,includeParked=true) {
  if(!WGRID)return false;
  const length=Math.hypot(b[0]-a[0],b[1]-a[1]),steps=Math.max(1,Math.ceil(length/.3));
  let low=Infinity,high=-Infinity;
  const closed=[ACTIVITY_CENTER.fence];if(COASTER)closed.push(STATION_FOOTPRINT);
  const near=closed.filter(p=>{const q=boxOf(p);return Math.max(a[0],b[0])+radius>=q[0]&&Math.min(a[0],b[0])-radius<=q[2]&&Math.max(a[1],b[1])+radius>=q[1]&&Math.min(a[1],b[1])-radius<=q[3];});
  for(let i=0;i<=steps;i++){
    const x=a[0]+(b[0]-a[0])*i/steps,z=a[1]+(b[1]-a[1])*i/steps,y=groundAt(x,z);
    low=Math.min(low,y);high=Math.max(high,y);
    for(const [dx,dz] of [[0,0],[radius,0],[-radius,0],[0,radius],[0,-radius],[radius*.707,radius*.707],[-radius*.707,radius*.707],[radius*.707,-radius*.707],[-radius*.707,-radius*.707]]){
      const px=x+dx,pz=z+dz;
      if(!inRegion(px,pz)||(inWater(px,pz)&&!onBridge(px,pz))||near.some(p=>pip(px,pz,p)))return false;
    }
  }
  // Prevent initial spawns within enclosed model footprints. Bespoke A-labs
  // use their actual pods; the station is elevated and checked by its posts.
  for(const k of pedestrianGridItems(BGRID,a,b,radius)){
    const building=BLD[k];if(building.cls.special==='station')continue;
    const polygons=building.cls.special==='xueyuan'?XY_PODS.map(q=>q.p).concat(XY_LINKS):groundFootprints(building);
    for(const p of polygons){
      if(pip(...a,p)||pip(...b,p))return false;
      for(let i=0;i<p.length;i++)if(segmentsWithin(a,b,p[i],p[(i+1)%p.length],radius))return false;
    }
  }
  for(const k of pedestrianGridItems(WGRID,a,b,radius)){
    if(k>=0){const w=WSEG[k];if(w[4]>high+1.75||w[5]<=low+STEP_UP)continue;
      if(segmentsWithin(a,b,[w[0],w[1]],[w[2],w[3]],radius))return false;
    }else{const c=WCYL[~k];if(c[3]>high+1.75||c[4]<=low+STEP_UP)continue;
      if(pointSegmentDistance([c[0],c[1]],a,b)<c[2]+radius)return false;
    }
  }
  for(const k of pedestrianGridItems(TGRID,a,b,radius)){
    const p=k<0?LAMP_POS[~k]:[TREES[k].x,TREES[k].z];
    const r=k<0 ? .12 : trunkR(TREES[k]);
    if(pointSegmentDistance(p,a,b)<r+radius)return false;
  }
  for(const k of pedestrianGridItems(PGRID,a,b,radius)){
    const prop=PROPS[k];if(!prop.inst||prop.bikeIndex!=null||prop.top<=low+STEP_UP||(prop.base??0)>high+1.75)continue;
    if(pip(...a,prop.p)||pip(...b,prop.p))return false;
    for(let i=0;i<prop.p.length;i++)if(segmentsWithin(a,b,prop.p[i],prop.p[(i+1)%prop.p.length],radius))return false;
  }
  if(includeParked)for(const vehicle of pedestrianParkedVehicles(a,b,radius)){
    if(vehicle.base>high+1.75||vehicle.top<=low+STEP_UP)continue;
    if(pip(...a,vehicle.p)||pip(...b,vehicle.p))return false;
    for(let i=0;i<vehicle.p.length;i++)if(segmentsWithin(a,b,vehicle.p[i],vehicle.p[(i+1)%vehicle.p.length],radius))return false;
  }
  return true;
}
function buildPeople() {
  if(!TGRID)trunkGrid();
  // Routes describe fixed geometry. Movable parked vehicles are checked when
  // spawning and during movement, so moving one does not leave a stale route gap.
  const valid=pedestrianCandidates().flatMap(r=>clearRouteSpans(r,(a,b,radius)=>pedestrianSegmentClear(a,b,radius,false),cumLen,sampleAt));
  const N = QP.people, list = [];
  for (let attempt = 0; list.length < N && attempt < N*12 && valid.length; attempt++) {
    const r=pick(valid),p={r,s:rr(0,r.L),dir:rand()<.5?1:-1,v:rr(1,1.5),lat:rr(-PEDESTRIAN_WANDER,PEDESTRIAN_WANDER),ph:rand()*6,sc:rr(.92,1.08)};
    const q=sampleAt(r.p,r.cum,p.s),point=[q.x-q.dz*p.lat,q.z+q.dx*p.lat];
    if(pedestrianSegmentClear(point,point))list.push(p);
  }
  const standSpots = [];
  const lib = byName(/^图书馆$/);
  if (lib && lib.front) for (let i = 0; i < 16; i++) standSpots.push([lib.front.x + rr(-35, 35), lib.front.z + rr(-35, 35)]);
  for (const [x, z] of standSpots) if (pedestrianSegmentClear([x,z],[x,z])) list.push({ stand: true, x, z, a: rand() * 6.28, ph: rand() * 6, sc: rr(0.92, 1.08) });
  // three meshes sharing each walker's matrix: top (shirt colour), bottom (trousers colour), skin (face, neck, hands)
  const shirtP = [], pantsP = [], skinP = [];
  const add = (arr, g, x, y, z, shade = 1, limb = 0) => { g.translate(x, y, z); arr.push([g, shade, limb]); };
  { const t = new THREE.CylinderGeometry(0.17, 0.145, 0.52, 10, 1, true); t.scale(1, 1, 0.66); add(shirtP, t, 0, 1.15, 0); }
  { const sh = new THREE.SphereGeometry(0.17, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2); sh.scale(1.12, 0.42, 0.7); add(shirtP, sh, 0, 1.4, 0); }
  { const c = new THREE.CylinderGeometry(0.075, 0.09, 0.05, 8, 1, true); add(shirtP, c, 0, 1.44, 0, 0.92); }
  { const hp = new THREE.CylinderGeometry(0.15, 0.158, 0.17, 10); hp.scale(1, 1, 0.68); add(pantsP, hp, 0, 0.84, 0); }
  { const belt = new THREE.CylinderGeometry(0.152, 0.152, 0.035, 10, 1, true); belt.scale(1, 1, 0.69); add(pantsP, belt, 0, 0.92, 0, 0.35); }
  add(skinP, new THREE.CylinderGeometry(0.05, 0.056, 0.11, 7, 1, true), 0, 1.47, 0);
  for (const side of [-1, 1]) {
    add(pantsP, new THREE.CylinderGeometry(0.07, 0.052, 0.78, 7, 1, true), side * 0.085, 0.43, 0, 1, side);
    { const f = new THREE.BoxGeometry(0.1, 0.075, 0.26); f.translate(0, 0, 0.045); add(pantsP, f, side * 0.085, 0.037, 0, [0.12, 0.11, 0.1], side); }
    { const sole = new THREE.BoxGeometry(0.104, 0.02, 0.27); sole.translate(0, 0, 0.045); add(pantsP, sole, side * 0.085, 0.01, 0, [0.85, 0.85, 0.82], side); }
    add(shirtP, new THREE.CylinderGeometry(0.05, 0.04, 0.56, 7, 1, true), side * 0.2, 1.1, 0, 1, side * 2);
    { const hand = new THREE.SphereGeometry(0.046, 6, 4); hand.scale(0.8, 1.15, 0.75); add(skinP, hand, side * 0.2, 0.78, 0, 1, side * 2); }
  }
  const pantsCols = ['#2b3442', '#1f2124', '#3d4a5c', '#6b6457', '#4b4d52', '#8a7d64', '#2a3a5a', '#1c2433'];
  const shirtM = mergeColored(shirtP), pantsM = mergeColored(pantsP);
  const aPh = new THREE.InstancedBufferAttribute(Float32Array.from(list, p => p.ph), 1), aSt = new THREE.InstancedBufferAttribute(Float32Array.from(list, p => p.stand ? 0 : p.v), 1);
  aPh.setUsage(THREE.DynamicDrawUsage); aSt.setUsage(THREE.DynamicDrawUsage);
  for (const g of [shirtM, pantsM]) { g.setAttribute('aPhase', aPh); g.setAttribute('aStride', aSt); }
  const animateLimb = sh => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aLimb, aPhase, aStride; uniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      if(abs(aLimb)>0.5){float aa=sin(uTime*7.0*aStride+aPhase)*0.48*sign(aLimb)*min(aStride,1.0);float pivot=0.82;
      if(abs(aLimb)>1.5){aa*=-0.7;pivot=1.36;}float py=transformed.y-pivot;float pz=transformed.z;
      transformed.y=pivot+py*cos(aa)-pz*sin(aa);transformed.z=py*sin(aa)+pz*cos(aa);}`);
  };
  const mk = (geo, rough) => {
    const m = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: rough }); m.onBeforeCompile = animateLimb;
    const im = new THREE.InstancedMesh(geo, m, list.length);
    im.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); im.customDepthMaterial.onBeforeCompile = animateLimb;
    return im;
  };
  const face = new THREE.SphereGeometry(0.1, 12, 8); face.scale(0.86, 1.1, 0.95); face.translate(0, 1.61, 0); skinP.push([face, 1, 0]);
  const hair = new THREE.SphereGeometry(0.106, 12, 5, 0, Math.PI * 2, 0, Math.PI * 0.5); hair.scale(0.9, 1.0, 1.0); hair.translate(0, 1.645, -0.012); skinP.push([hair, 0.13, 0]);
  const back = new THREE.SphereGeometry(0.104, 7, 3, Math.PI * 1.15, Math.PI * 0.7, Math.PI * 0.45, Math.PI * 0.3); back.scale(0.92, 1.05, 1.0); back.translate(0, 1.64, -0.012); skinP.push([back, 0.13, 0]);
  for (const side of [-1, 1]) {
    const eye = new THREE.SphereGeometry(0.012, 4, 3); eye.translate(side * 0.033, 1.615, 0.091); skinP.push([eye, 0.08, 0]);
    const brow = new THREE.BoxGeometry(0.032, 0.007, 0.008); brow.translate(side * 0.033, 1.636, 0.093); skinP.push([brow, 0.2, 0]);
    const ear = new THREE.SphereGeometry(0.022, 4, 3); ear.scale(0.5, 1, 0.8); ear.translate(side * 0.087, 1.61, 0); skinP.push([ear, 0.92, 0]);
  }
  { const nose = new THREE.ConeGeometry(0.014, 0.035, 4); nose.rotateX(Math.PI / 2); nose.translate(0, 1.593, 0.1); skinP.push([nose, 0.95, 0]); }
  const skinM = mergeColored(skinP);
  skinM.setAttribute('aPhase', aPh); skinM.setAttribute('aStride', aSt);
  const bm = mk(shirtM, 0.88), pmesh = mk(pantsM, 0.82), hm = mk(skinM, 0.75);
  pmesh.instanceMatrix = bm.instanceMatrix;
  const shirts = ['#f2f1ec', '#2f3b4c', '#7b8ea3', '#c9c3b3', '#4a5a4c', '#26292d', '#b8c7d6', '#c48f8f', '#e9e7e1', '#5d5672', '#a8835f', '#d7b46a', '#9a3d3d'];
  const skins = ['#e2bf9f', '#d8b08d', '#caa07d', '#efcdb0'];
  list.forEach((p, i) => { p.c = [new THREE.Color(pick(shirts)), new THREE.Color(pick(pantsCols)), new THREE.Color(pick(skins))]; bm.setColorAt(i, p.c[0]); pmesh.setColorAt(i, p.c[1]); hm.setColorAt(i, p.c[2]); });
  bm.castShadow = pmesh.castShadow = hm.castShadow = QUALITY === 'high'; bm.frustumCulled = pmesh.frustumCulled = hm.frustumCulled = false;
  bm.layers.set(1); pmesh.layers.set(1); hm.layers.set(1); scene.add(bm, pmesh, hm); LIFE.push(bm, pmesh, hm);
  PEOPLE = { list, routes:valid, bm, hm, pants: pmesh, aPh, aSt };
}
// Pedestrians are solid (walkResolve reads PED_GRID), and they look after themselves: a car or bike heading for someone
// makes them stop, turn to it and step off its line until it has passed; parked cars on their path are walked round.
let PED_GRID = null;
function vehicleThreat() {
  if (mode !== 'walk') return null;
  let x, z, vx, vz, a, len, half;
  if (DRIVE.on) { ({ x, z, vx, vz, a } = DRIVE); len = 2.35; half = 0.95; }
  else if (RIDE.on) { x = RIDE.x; z = RIDE.z; a = RIDE.a; vx = Math.cos(a) * RIDE.v; vz = Math.sin(a) * RIDE.v; len = 0.95; half = 0.4; }
  else return null;
  const sp = walkMotionPaused() ? 0 : Math.hypot(vx, vz), ux = sp > 0.5 ? vx / sp : Math.cos(a), uz = sp > 0.5 ? vz / sp : Math.sin(a);
  return { x, z, ux, uz, sp, len, half };
}
const pedBlocked = (x, z, fromX=x, fromZ=z) => !pedestrianSegmentClear([fromX,fromZ],[x,z]);
// People and cars are instanced campus-wide with culling off (their bounds change every frame), so the GPU used to draw
// every one in range in each pass, those behind the camera too. Only the ones inside a view frustum widened by 40
// degrees are packed now; that margin and a test at the tip of each shadow keep shadows and lake reflections that
// come in from outside the view. Collision and traffic still see everyone.
const LIFE_VIEW = { fr: new THREE.Frustum(), m: new THREE.Matrix4(), cam: new THREE.PerspectiveCamera(), s: new THREE.Sphere(), tx: 0, tz: 0 };
function lifeView() {
  const L = LIFE_VIEW; camera.updateMatrixWorld();
  L.cam.copy(camera, false); L.cam.fov = Math.min(150, camera.fov + 40); L.cam.updateProjectionMatrix(); L.cam.updateMatrixWorld();
  L.fr.setFromProjectionMatrix(L.m.multiplyMatrices(L.cam.projectionMatrix, L.cam.matrixWorldInverse));
  const k = 1 / Math.max(0.15, SUN.y), sx = -SUN.x * k, sz = -SUN.z * k, sl = Math.hypot(sx, sz), cap = sl > 8 ? 8 / sl : 1;
  L.tx = sx * cap; L.tz = sz * cap;
}
function lifeSeen(x, y, z, r, h) {
  const L = LIFE_VIEW;
  if (L.fr.intersectsSphere(L.s.set(L.s.center.set(x, y + h / 2, z), r))) return true;
  return L.fr.intersectsSphere(L.s.set(L.s.center.set(x + L.tx * h, y, z + L.tz * h), r));
}
function pedestrianParkedDodge(p,x,z,a,canDodge) {
  const fx=Math.sin(a),fz=Math.cos(a),nx=fz,nz=-fx;
  const vehicles=pedestrianParkedVehicles([x,z],[x+fx*3,z+fz*3],1.1);
  if(!vehicles.length){p.parkAvoidId=null;return {nearby:false};}
  if(canDodge)for(const q of vehicles.sort((u,v)=>Math.hypot(u.x-x,u.z-z)-Math.hypot(v.x-x,v.z-z))){
    const ca=Math.cos(q.a),sa=Math.sin(q.a),dx=q.x-x,dz=q.z-z,along=dx*fx+dz*fz,side=dx*nx+dz*nz;
    const alongHalf=Math.abs(ca*fx+sa*fz)*q.halfL+Math.abs(-sa*fx+ca*fz)*q.halfW;
    const sideHalf=Math.abs(ca*nx+sa*nz)*q.halfL+Math.abs(-sa*nx+ca*nz)*q.halfW;
    const clear=sideHalf+PEDESTRIAN_RADIUS+.25;
    if(along< -alongHalf-.6||along>alongHalf+2||Math.abs(side)>clear)continue;
    const preferred=p.parkAvoidId===q.id?p.parkAvoidSide:(side>=0?-1:1);
    for(const sign of [preferred,-preferred]){
      const offset=side+sign*clear,tx=nx*offset,tz=nz*offset;
      if(!pedBlocked(x+tx,z+tz,p.cx??x,p.cz??z)){
        p.parkAvoidId=q.id;p.parkAvoidSide=sign;return {nearby:true,tx,tz};
      }
    }
  }
  return {nearby:true};
}
function updatePeople(frameDt, t) {
  if (!PEOPLE || !PEOPLE.bm.visible) { PED_GRID = null; return; }
  lifeView();
  const { list, bm, hm, pants, aPh, aSt } = PEOPLE, cp = camera.position, R = mode === 'walk' ? 260 : 320 + Math.max(0, cp.y) * 1.5;
  const V = vehicleThreat(), walkers = mode === 'walk', tick = PEOPLE.tick = (PEOPLE.tick || 0) + 1, G = walkers ? new Grid(8) : null;
  let j = 0;
  const put = (p, x, y, z, a, stride) => {
    _e.set(0, a, 0); _q.setFromEuler(_e); _m4.compose(_v.set(x, y, z), _q, _s.setScalar(p.sc)); bm.setMatrixAt(j, _m4); hm.setMatrixAt(j, _m4);
    bm.setColorAt(j, p.c[0]); pants.setColorAt(j, p.c[1]); hm.setColorAt(j, p.c[2]);
    aPh.array[j] = p.ph; aSt.array[j] = stride; j++;
  };
  list.forEach((p, i) => {
    if (!walkers && p.cx !== undefined && (i + tick) & 3 && (p.cx - cp.x) ** 2 + (p.cz - cp.z) ** 2 + cp.y * cp.y > 14400) {
      // from the air, far away: think every fourth frame, stay put in between (a tenth of a metre)
      p.late = (p.late || 0) + frameDt; if (lifeSeen(p.cx, p.cy, p.cz, 1.6, 1.8)) put(p, p.cx, p.cy, p.cz, p.ca, p.cst); return;
    }
    const dt = frameDt + (p.late || 0), step = 3.2 * dt; p.late = 0;
    let x, z, a, y = 0;
    const previousS=p.s;
    p.wait = Math.max(0, (p.wait || 0) - dt); p.ox ||= 0; p.oz ||= 0; p.tx ||= 0; p.tz ||= 0;
    const hadOffset=Math.abs(p.ox)+Math.abs(p.oz)>1e-6;
    if (p.stand) { x = p.x; z = p.z; a = p.a + Math.sin(t * 0.3 + p.ph) * 0.3; y = p.gy ??= groundAt(x, z); }
    else {
      if (p.wait <= 0) { p.s += p.v * p.dir * dt; if (p.s > p.r.L) { p.s = p.r.L; p.dir = -1; } else if (p.s < 0) { p.s = 0; p.dir = 1; } }
      const q = sampleAt(p.r.p, p.r.cum, p.s); x = q.x - q.dz * p.lat; z = q.z + q.dx * p.lat; a = Math.atan2(q.dx * p.dir, q.dz * p.dir);
      y = groundAt(x, z);
    }
    if (Math.abs(x - cp.x) > R || Math.abs(z - cp.z) > R) {p.ox=p.oz=p.tx=p.tz=0;p.cx=p.cz=undefined;return;}
    const baseX=x,baseZ=z;
    // where to stand aside to: off the line of the vehicle being driven, or round a parked car
    let threat = false, tx = 0, tz = 0;
    if (V) {
      const rx = x - V.x, rz = z - V.z;
      if (rx * rx + rz * rz < 1600) {
        const ahead = rx * V.ux + rz * V.uz, side = -rx * V.uz + rz * V.ux, moving = V.sp > 1.2, wide = V.half + (moving ? 1.7 : 0.6);
        if (ahead > -V.len - 0.6 && ahead < V.len + 0.6 + V.sp * 1.5 && Math.abs(side) < wide) {
          const sg = side >= 0 ? 1 : -1, clear = V.half + (moving ? 1.35 : 0.7);
          tx = -V.uz * sg * (clear - Math.abs(side)); tz = V.ux * sg * (clear - Math.abs(side));
          if (pedBlocked(x + tx, z + tz, x, z)) { tx = V.uz * sg * (clear + Math.abs(side)); tz = -V.ux * sg * (clear + Math.abs(side)); if (pedBlocked(x + tx, z + tz, x, z)) tx = tz = 0; }
          threat = moving;
          if (moving) { a = Math.atan2(V.x - x, V.z - z); p.wait = 1.1; }
        }
      }
    }
    const parked=pedestrianParkedDodge(p,x,z,a,!threat&&!p.stand&&!tx&&!tz);
    if(parked.tx!=null){tx=parked.tx;tz=parked.tz;}
    if (tx || tz || p.wait <= 0) { p.tx = tx; p.tz = tz; }
    const dxo = p.tx - p.ox, dzo = p.tz - p.oz, dl = Math.hypot(dxo, dzo);
    let stepping = dl > 0.04;
    if (stepping) { const k2 = Math.min(1, step / dl); p.ox += dxo * k2; p.oz += dzo * k2; }
    x += p.ox; z += p.oz;
    // Check the swept movement, including the interpolated dodge. Clear end
    // points alone do not prove that the person did not cross a thin wall.
    const from=[p.cx??baseX,p.cz??baseZ];
    if((hadOffset||stepping||tx||tz||parked.nearby)&&!pedestrianSegmentClear(from,[x,z])){
      if(pedestrianSegmentClear(from,[baseX,baseZ])){x=baseX;z=baseZ;p.ox=p.oz=p.tx=p.tz=0;}
      else{
        x=from[0];z=from[1];p.s=previousS;p.wait=.3;
        if(!p.stand){p.dir*=-1;const q=sampleAt(p.r.p,p.r.cum,p.s);p.ox=x-(q.x-q.dz*p.lat);p.oz=z-(q.z+q.dx*p.lat);}
        p.tx=p.tz=0;
      }
    }
    y=groundAt(x,z);
    stepping=stepping&&Math.hypot(x-from[0],z-from[1])>1e-5;
    const walking = !p.stand && p.wait <= 0, stride = walking ? p.v : stepping ? 1.3 : 0;
    if (stride) y += Math.abs(Math.sin(t * 7 * stride + p.ph)) * 0.035;
    p.cx = x; p.cz = z; p.cy = y; p.ca = a; p.cst = stride; if (G) G.add(i, [x - 1.3, z - 1.3, x + 1.3, z + 1.3]);
    if (!lifeSeen(x, y, z, 1.6, 1.8)) return;
    put(p, x, y, z, a, stride);
  });
  PED_GRID = G;
  bm.count = pants.count = hm.count = j;
  bm.instanceMatrix.needsUpdate = hm.instanceMatrix.needsUpdate = true;
  for (const m of [bm, pants, hm]) m.instanceColor.needsUpdate = true;
  aPh.needsUpdate = aSt.needsUpdate = true;
}

let CARS = null;
function carGeometry(o = {}) {
  const body = [], trim = [], wheel = [];
  const profile = (pts, width, bevel = 0.06) => {
    const sh = new THREE.Shape(pts.map((q) => new THREE.Vector2(...q)));
    const g = new THREE.ExtrudeGeometry(sh, { depth: width, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, steps: 1, curveSegments: 4 });
    g.translate(0, 0, -width / 2); g.computeVertexNormals(); return g;
  };
  const arch = (cx) => { const out = []; for (let k = 0; k <= 8; k++) { const a = Math.PI - k / 8 * Math.PI; out.push([cx + Math.cos(a) * 0.43, 0.31 + Math.sin(a) * 0.43]); } return out; };
  // side profile, front at +x: bumper, bonnet, waistline, boot; wheel arches cut into the sill
  body.push([profile([[-2.28, 0.34], ...arch(-1.4), [0.97, 0.34], ...arch(1.4), [2.27, 0.36], [2.34, 0.6], [2.2, 0.8], [1.0, 0.93], [-1.6, 0.97], [-2.16, 0.92], [-2.31, 0.74]], 1.66, 0.08), 1]);
  // glasshouse in tinted glass, with roof panel and pillars in body colour
  trim.push([profile([[-1.5, 0.95], [0.95, 0.95], [0.2, 1.43], [-1.05, 1.45], [-1.45, 1.05]], 1.42, 0.04), [0.07, 0.09, 0.11]]);
  { const r = new THREE.BoxGeometry(1.22, 0.05, 1.4); r.translate(-0.42, 1.47, 0); body.push([r, 1]); }
  { const bp = new THREE.BoxGeometry(0.1, 0.5, 1.5); bp.translate(-0.36, 1.2, 0); body.push([bp, 1]); }
  for (const [a, b] of [[[0.95, 0.95], [0.2, 1.44]], [[-1.05, 1.46], [-1.47, 1.02]]]) for (const z of [-0.71, 0.71]) {
    const dx = b[0] - a[0], dy = b[1] - a[1], g = new THREE.BoxGeometry(Math.hypot(dx, dy), 0.07, 0.07);
    g.rotateZ(Math.atan2(dy, dx)); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z); body.push([g, 1]);
  }
  for (const z of [-0.95, 0.95]) { const m = new THREE.BoxGeometry(0.14, 0.1, 0.16); m.translate(0.8, 1.0, z); body.push([m, 1]); }
  for (const [x, z] of [[0, 0], [-1.4, -0.8], [-1.4, 0.8], [1.4, -0.8], [1.4, 0.8]]) {
    const dst = x === 0 ? wheel : trim, y = x === 0 ? 0 : 0.33;
    if (x !== 0 && o.noWheels) continue;
    const tyre = new THREE.CylinderGeometry(0.33, 0.33, 0.24, x === 0 ? 20 : 12); tyre.rotateX(Math.PI / 2); tyre.translate(x, y, z); dst.push([tyre, [0.035, 0.035, 0.04]]);
    const rim = new THREE.CylinderGeometry(0.21, 0.21, 0.25, x === 0 ? 12 : 8); rim.rotateX(Math.PI / 2); rim.translate(x, y, z); dst.push([rim, [0.55, 0.57, 0.6]]);
    const hub = new THREE.CylinderGeometry(0.07, 0.07, 0.26, 6); hub.rotateX(Math.PI / 2); hub.translate(x, y, z); dst.push([hub, [0.2, 0.2, 0.22]]);
    if (x === 0) for (let sk = 0; sk < 5; sk++) { const sp = new THREE.BoxGeometry(0.035, 0.3, 0.02); sp.rotateZ(sk * Math.PI / 5 * 2); sp.translate(0, 0, 0.128); dst.push([sp, [0.4, 0.42, 0.45]]); }
  }
  const box = (sx, sy, sz, x, y, z, c) => { const g = new THREE.BoxGeometry(sx, sy, sz); g.translate(x, y, z); trim.push([g, c]); };
  for (const z of [-0.58, 0.58]) { box(0.08, 0.13, 0.38, 2.27, 0.7, z, [1.0, 0.97, 0.88]); box(0.07, 0.13, 0.42, -2.3, 0.76, z, [0.62, 0.05, 0.05]); }
  box(0.05, 0.17, 0.92, 2.31, 0.5, 0, [0.05, 0.05, 0.055]);
  box(0.1, 0.13, 1.72, 2.28, 0.38, 0, [0.07, 0.07, 0.075]); box(0.1, 0.13, 1.72, -2.29, 0.41, 0, [0.07, 0.07, 0.075]);
  box(0.03, 0.12, 0.44, 2.35, 0.47, 0, [0.92, 0.92, 0.88]); box(0.03, 0.12, 0.44, -2.34, 0.58, 0, [0.92, 0.92, 0.88]);
  return { body: mergeColored(body), trim: mergeColored(trim), wheel: mergeColored(wheel) };
}
// May a car stand with its centre at (x, z), heading a? Not on a carriageway, in a trunk, hedge, lamp or post, or in another car.
function parkingTest() {
  const things = new Grid(8), put = (x, z, r) => things.add([x, z, r], [x - r - 3, z - r - 3, x + r + 3, z + r + 3]), lanes = new Grid(16), taken = [];
  for (const t of TREES) put(t.x, t.z, Math.max(0.12, trunkR(t)));
  for (const [x, z] of LAMP_POS) put(x, z, 0.17);
  for (const c of WCYL) if (c[3] < 1.4 && c[4] > 0.3) put(c[0], c[1], c[2]);
  if (HEDGES) for (let i = 0; i < HEDGES.n; i++) { const m = HEDGES.m, o = i * 16; for (const d of [-1.1, 0, 1.1]) put(m[o + 12] + m[o] * d, m[o + 14] + m[o + 2] * d, 0.52); }
  for (const r of D.r) if (!r.bare && r.t !== 'proposed' && r.t !== 'construction') for (let i = 0; i < r.p.length - 1; i++) { const w = roadW(r) / 2 - 0.25; lanes.add([...r.p[i], ...r.p[i + 1], w], pBox([r.p[i], r.p[i + 1]]).map((v, k) => v + (k < 2 ? -w : w))); }
  return ([x, z, a]) => {
    const c = Math.cos(a), s = Math.sin(a), out = (dx, dz) => Math.hypot(Math.max(0, Math.abs(dx * c + dz * s) - 2.3), Math.max(0, Math.abs(dz * c - dx * s) - 0.92));
    if (taken.some((q) => Math.hypot(q[0] - x, q[1] - z) < 2) || things.at(x, z).some((q) => out(q[0] - x, q[1] - z) < q[2] + 0.3)) return false;
    for (const [u, v] of [[0, 0], [2.3, 0.92], [2.3, -0.92], [-2.3, 0.92], [-2.3, -0.92]]) { const px = x + u * c - v * s, pz = z + u * s + v * c; if (lanes.at(px, pz).some((q) => segDist(px, pz, q) < q[4])) return false; }
    taken.push([x, z]); return true;
  };
}
function buildCars() {
  const cg = carGeometry(), geo = cg.body, mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.55 });
  const cols = ['#f1f1ef', '#1c1d20', '#9aa0a6', '#c9ccd0', '#2c4a7a', '#8c2a2a', '#f1f1ef', '#4a4f55', '#e8e2d2'];
  const through = () => D.r.filter((r) => ['primary', 'secondary', 'tertiary'].includes(r.t) && cumLen(r.p).pop() > 150);
  const totalL = inLegacyWorld(() => through().reduce((a, r) => a + cumLen(r.p).pop(), 0));
  const movers = strew(through, (r) => { r.cum = cumLen(r.p); r.L = r.cum[r.cum.length - 1]; r.br = false; for (let t = 0; t < r.L && !r.br; t += 4) { const q = sampleAt(r.p, r.cum, t); r.br = BRIDGES.some((b) => pip(q.x, q.z, b.p)); }
    const out = [], n = Math.max(1, Math.round(QP.cars * r.L / totalL));
    for (let i = 0; i < n; i++) {
      const dir = r.ow ? 1 : (rand() < 0.5 ? 1 : -1), lanes = r.ow ? Math.max(2, r.ln || 3) : 1;
      const lane = r.ow ? (Math.floor(rand() * lanes) - (lanes - 1) / 2) * 3.4 : -2.2 * dir;
      out.push({ r, s: rr(0, r.L), dir, lane, v: rr(9, 15) });
    }
    return out;
  });
  const clear = parkingTest(), free = (q) => !CORR.taken(q[0], q[1]) && clear(q);
  const kerbside = strew(() => D.r.filter((r) => inCampus(r.p[0][0], r.p[0][1]) && !r.wide && !r.bare && ['unclassified', 'service', 'tertiary'].includes(r.t)), (r) => {
    const out = [], w = roadW(r), side = rand() < 0.5 ? 1 : -1, line = offsetLine(r.p, side * (w / 2 + 1.3)), cum = cumLen(line), dens = /济群|以诚|博文/.test(r.n || '') ? 0.32 : 0.1;
    for (let s = 5; s < cum[cum.length - 1] - 5; s += 5.6) {
      if (rand() > dens) continue; const q = sampleAt(line, cum, s);
      const academicEntry = BLD.some(b => b.parts && !b.plan && Math.hypot(q.x-b.c[0],q.z-b.c[1])<125);
      if (!academicEntry && Math.hypot(q.x - GATE.x, q.z - GATE.z) > 48 && Math.hypot(q.x - PLAZAS.rondo[0], q.z - PLAZAS.rondo[1]) > PLAZAS.rondo[2] + 9 && !D.sq.some((g) => pip(q.x, q.z, g.p)) && !D.g.some((g) => pip(q.x, q.z, g.p)) && !inWater(q.x, q.z) && !BLD.some((b) => pip(q.x, q.z, b.p))) out.push([q.x, q.z, Math.atan2(q.dz, q.dx)]);
    }
    return out;
  }, free);
  const lots = strew(() => D.lu.filter((l) => l.k === 'parking'), (l) => { const out = [], ob = obb(l.p); for (let u = -ob.L / 2 + 1.5; u < ob.L / 2 - 1; u += 2.5) for (const v of l.row ? [0] : [-ob.W / 2 + 3, ob.W / 2 - 3]) if (rand() < 0.7) out.push([ob.cx + ob.ux * u - ob.uz * v, ob.cz + ob.uz * u + ob.ux * v, ob.ang + Math.PI / 2]); return out; }, (q, fresh) => (fresh ? clear : free)(q));
  const gateRow = strew(() => [GATE], () => { const out = []; for (let a = 2.3; a < 31; a += 2.6) if (rand() < 0.7) { const [x, z] = gateP(a, 16.1); out.push([x, z, Math.atan2(GATE.nz, GATE.nx)]); } return out; }, () => false); // no parking in front of the gate: the draws stay, the cars go
  const parked = joinStrewn(kerbside, lots, gateRow), paint = carry(joinStrewn(movers, parked), () => pick(cols));
  const N = movers.length + parked.length;
  const im = new THREE.InstancedMesh(geo, mat, N); im.castShadow = true; im.frustumCulled = false;
  const carCols = []; for (let i = 0; i < N; i++) { carCols.push(new THREE.Color(paint[i])); im.setColorAt(i, carCols[i]); }
  const parkedM = parked.map(([x, z, a]) => { _e.set(0, -a, 0); _q.setFromEuler(_e); return new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), _q.clone(), new THREE.Vector3(1, 1, 1)); });
  im.layers.set(1); scene.add(im); LIFE.push(im);
  // glass, tyres and lights keep their own colours: a second mesh sharing the same instance matrices
  const trim = new THREE.InstancedMesh(cg.trim, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.35 }), N);
  trim.instanceMatrix = im.instanceMatrix; trim.frustumCulled = false; trim.layers.set(1); scene.add(trim); LIFE.push(trim);
  CARS = { im, movers, trim, parkedM, carCols };
}
function updateCars(dt) {
  if (!CARS || !CARS.im.visible) return;
  const cp = camera.position, R = mode === 'walk' ? 600 : 700 + Math.max(0, cp.y) * 2, im = CARS.im;
  const P = mode !== 'walk' ? null : DRIVE.on ? [DRIVE.x, DRIVE.z, 2.4] : RIDE.on ? [RIDE.x, RIDE.z, 1] : [WALK.x, WALK.z, 0.5];
  const live = [];
  lifeView();
  let j = 0;
  CARS.movers.forEach((c, i) => {
    if (c.drive) return;
    let q = sampleAt(c.r.p, c.r.cum, c.s), x = q.x - q.dz * c.lane, z = q.z + q.dx * c.lane;
    let go = true;
    if (P) {
      const hx = q.dx * c.dir, hz = q.dz * c.dir, rx = P[0] - x, rz = P[1] - z, ahead = rx * hx + rz * hz, lat = Math.abs(-rx * hz + rz * hx);
      if (ahead > 0 && ahead < 3 + P[2] + c.v * 0.7 && lat < 1.3 + P[2] * 0.5) go = false;
    }
    if (go) {
      c.s += c.v * c.dir * dt; if (c.s > c.r.L) c.s -= c.r.L; if (c.s < 0) c.s += c.r.L;
      q = sampleAt(c.r.p, c.r.cum, c.s); x = q.x - q.dz * c.lane; z = q.z + q.dx * c.lane;
    }
    if (Math.abs(x - cp.x) > R || Math.abs(z - cp.z) > R) return;
    const ang = Math.atan2(q.dz * c.dir, q.dx * c.dir), y = c.r.br ? groundAt(x, z) : 0;
    if (P && Math.abs(x - P[0]) < 60 && Math.abs(z - P[1]) < 60) live.push([x, z, Math.cos(ang), Math.sin(ang)]);
    if (!lifeSeen(x, y, z, 3.2, 1.6)) return;
    _e.set(0, -ang, 0); _q.setFromEuler(_e); _m4.compose(_v.set(x, y, z), _q, _s.set(1, 1, 1));
    im.setMatrixAt(j, _m4); im.setColorAt(j, CARS.carCols[i]); j++;
  });
  CARS.live = live;
  CARS.parkedM.forEach((m, k) => {
    if (CARS.taken === k) return;
    const e = m.elements; if (Math.abs(e[12] - cp.x) > R || Math.abs(e[14] - cp.z) > R || !lifeSeen(e[12], e[13], e[14], 3.2, 1.6)) return;
    im.setMatrixAt(j, m); im.setColorAt(j, CARS.carCols[CARS.movers.length + k]); j++;
  });
  im.count = CARS.trim.count = j;
  im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true;
}

const TRAINS = [];
function trainSideTex(kind) {
  const c = mkCanvas(512, 64), g = c.getContext('2d');
  g.fillStyle = '#f4f5f3'; g.fillRect(0, 0, 512, 64);
  { g.fillStyle = '#c81e1e'; g.fillRect(0, 42, 512, 5); g.fillStyle = '#c9a23a'; g.fillRect(0, 48, 512, 2); g.fillStyle = '#1b2a33'; for (let x = 10; x < 512; x += 26) g.fillRect(x, 16, 18, 16); }
  return canvasTex(c, true, false);
}
// One picture for a whole metro car: side in the upper half; dark roof, end wall and driver's front below (t05).
function metroTex() {
  const c = mkCanvas(1024, 256), g = c.getContext('2d'), box = (col, x, y, w, h) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  box('#eceeee', 0, 0, 1024, 128); box('#5fb0e2', 0, 10, 1024, 9); box('#14191e', 0, 19, 1024, 59); box('#5fb0e2', 0, 78, 1024, 12); box('#f3f4f2', 0, 90, 1024, 26); box('#4b5055', 0, 116, 1024, 12); box('#6d7072', 0, 0, 1024, 10);
  for (let x = 40; x < 1024; x += 196) { box('#c3ccd1', x, 19, 66, 97); box('#1a2127', x + 5, 26, 26, 50); box('#1a2127', x + 35, 26, 26, 50); box('#5fb0e2', x, 78, 66, 6); box('#3a4147', x + 32, 19, 2, 97); box('#39464f', x + 84, 30, 88, 36); }
  box('#56524f', 0, 128, 512, 128); for (let x = 60; x < 512; x += 150) box('#6b6661', x, 150, 70, 84); box('#dfe2e2', 512, 128, 128, 128);
  box('#eef0ef', 640, 128, 384, 128); box('#5fb0e2', 664, 136, 336, 104); box('#12171c', 676, 144, 312, 62); box('#f3f4f2', 676, 206, 312, 26); box('#c9202e', 816, 210, 32, 16); box('#fff3d0', 690, 212, 40, 12); box('#fff3d0', 934, 212, 40, 12);
  return canvasTex(c, true, false);
}
function metroCar(g) { // sides, roof, ends of the box on that picture
  const uv = g.attributes.uv, put = (f, x0, x1, y0, y1) => { for (let i = f * 4; i < f * 4 + 4; i++) uv.setXY(i, x0 + (x1 - x0) * uv.getX(i), y0 + (y1 - y0) * uv.getY(i)); };
  put(0, 0.51, 0.62, 0.02, 0.48); put(1, 0.51, 0.62, 0.02, 0.48); put(2, 0.01, 0.49, 0.02, 0.48); put(3, 0.01, 0.49, 0.02, 0.48); put(4, 0, 1, 0.5, 1); put(5, 0, 1, 0.5, 1); g.clearGroups();
}
function buildTrains() {
  for (const tr of TRACKS) {
    const metro = tr.kind === 'metro', n = metro ? 6 : 8, len = metro ? 19.5 : 25, w = metro ? 2.9 : 3.3, h = metro ? 3.7 : 3.9;
    const side = new THREE.MeshStandardMaterial({ map: metro ? metroTex() : trainSideTex(tr.kind), roughness: 0.35, metalness: 0.3, emissive: 0xffe6b0, emissiveIntensity: 0 });
    const plain = new THREE.MeshStandardMaterial({ color: '#f4f5f3', roughness: 0.35, metalness: 0.3 });
    NIGHT_MATS.push({ m: side, k: 0.12 });
    const cars = [];
    for (let i = 0; i < n; i++) {
      const g = new THREE.BoxGeometry(len - 0.6, h, w); g.translate(0, h / 2 + 0.5, 0);
      if (metro) metroCar(g); else { g.clearGroups(); g.addGroup(0, 24, 0); g.addGroup(24, 12, 1); }
      const m = new THREE.Mesh(g, metro ? side : [plain, side]); m.castShadow = true;
      if (i === 0 || i === n - 1) { const cap = new THREE.SphereGeometry(1, 12, 8, 0, Math.PI), nose = new THREE.Mesh(cap, metro ? side : plain); if (metro) { const q = cap.attributes.uv, p = cap.attributes.position; for (let k = 0; k < q.count; k++) { const x = p.getX(k), y = p.getY(k), e = 0.12 + 0.88 * (Math.hypot(x, y) / Math.max(Math.abs(x), Math.abs(y), 1e-6)); p.setXY(k, x * e, y * e); q.setXY(k, 0.8125 + x * e * 0.18, 0.25 + y * e * 0.24); } cap.computeVertexNormals(); } nose.scale.set(metro ? 1.5 : 4.5, h / 2, w / 2); nose.rotation.y = i === 0 ? Math.PI / 2 : -Math.PI / 2; nose.position.set((i === 0 ? 1 : -1) * (len / 2 - 0.3), h / 2 + 0.5, 0); m.add(nose); }
      scene.add(m); cars.push(m);
    }
    tr.cum = cumLen(tr.p); tr.L = tr.cum[tr.cum.length - 1];
    TRAINS.push({ tr, cars, len, metro, t: rand() * 60, side: metro ? -2.1 : 2.5 });
  }
}
function updateTrains(dt) {
  for (const T of TRAINS) {
    T.t += dt; const L = T.tr.L, total = T.len * T.cars.length;
    let s, dir;
    if (T.metro) {
      const cyc = 150, k = T.t % cyc;
      if (k < 55) { s = lerp(-total, L - 6, ease(k / 55)); dir = 1; T.side = -2.1; }
      else if (k < 80) { s = L - 6; dir = 1; }
      else { s = lerp(L - 6, -total - 200, ease((k - 80) / 70)); dir = 1; T.side = 2.1; }
    } else { const cyc = 70, k = T.t % cyc; dir = Math.floor(T.t / cyc) % 2 ? -1 : 1; s = (k / cyc) * (L + total * 2) - total; if (dir < 0) s = L - s; T.side = dir > 0 ? 2.5 : -2.5; }
    T.cars.forEach((m, i) => {
      const si = s - (i + 0.5) * T.len * (dir > 0 ? 1 : -1) * (T.metro ? 1 : 1);
      if (si < 0 || si > L) { m.visible = false; return; }
      m.visible = true; const q = sampleAt(T.tr.p, T.tr.cum, si);
      m.position.set(q.x - q.dz * T.side, T.tr.y, q.z + q.dx * T.side);
      m.rotation.y = -Math.atan2(q.dz, q.dx) + (dir > 0 ? 0 : Math.PI);
    });
  }
}

const sky = new Sky(); sky.scale.setScalar(10000); scene.add(sky);
const skyU = sky.material.uniforms;
skyU.uZenith = {value: new THREE.Color('#397bc1')}; skyU.uHorizon = {value: new THREE.Color('#c6ddeb')}; skyU.uDay = {value: 1};
sky.material.vertexShader = `varying vec3 vSkyDir; void main(){vec4 w=modelMatrix*vec4(position,1.0);vSkyDir=w.xyz-cameraPosition;gl_Position=projectionMatrix*viewMatrix*w;gl_Position.z=gl_Position.w;}`;
sky.material.fragmentShader = `uniform vec3 sunPosition,uZenith,uHorizon; uniform float uDay; varying vec3 vSkyDir;
void main(){vec3 d=normalize(vSkyDir);float h=pow(max(d.y,0.0),0.45);vec3 c=mix(uHorizon,uZenith,h);float sd=max(dot(d,normalize(sunPosition)),0.0);c+=vec3(1.0,0.82,0.6)*pow(sd,250.0)*0.3*uDay;c+=vec3(3.0,2.7,2.0)*smoothstep(0.99972,0.99994,sd)*uDay;gl_FragColor=vec4(c,1.0);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;
function skyGain(m, g) {
  m.uniforms.uGain = { value: g };
  m.fragmentShader = m.fragmentShader.replace('uniform vec3 up;', 'uniform vec3 up;\nuniform float uGain;').replace('gl_FragColor = vec4( retColor, 1.0 );', 'gl_FragColor = vec4( retColor * uGain, 1.0 );');
  m.needsUpdate = true;
}
skyGain(sky.material, 0.65);
skyU.turbidity.value = 2.5; skyU.rayleigh.value = 2.0; skyU.mieCoefficient.value = 0.003; skyU.mieDirectionalG.value = 0.82;
const envScene = new THREE.Scene(); const envSky = new Sky(); envSky.scale.setScalar(50); envScene.add(envSky); skyGain(envSky.material, 0.21);
const pmrem = new THREE.PMREMGenerator(renderer);
let envRT = null, lastEnvElev = 999;
const stars = (() => {
  const n = 2500, pos = new Float32Array(n * 3), r = mulberry(5);
  for (let i = 0; i < n; i++) { const u = r(), v = r() * 0.95, th = u * Math.PI * 2, ph = Math.acos(1 - v); pos[i * 3] = Math.sin(ph) * Math.cos(th) * 8000; pos[i * 3 + 1] = Math.cos(ph) * 8000; pos[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * 8000; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  p.layers.set(3); camera.layers.enable(3); scene.add(p); return p;
})();
const DECL = { spring: 9.5, summer: 21.5, autumn: -11.2, winter: -20.5 };
let season = 'summer', hour = 10.5, NIGHT = 0, autoTime = true, timeApplyAt = 0;
const SUN = new THREE.Vector3();
function sunVector(h) {
  const lat = 31.9 * Math.PI / 180, dec = DECL[season] * Math.PI / 180, H = (h - 11.85) * 15 * Math.PI / 180;
  const east = -Math.cos(dec) * Math.sin(H), north = Math.sin(dec) * Math.cos(lat) - Math.cos(dec) * Math.cos(H) * Math.sin(lat), up = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H);
  return new THREE.Vector3(east, up, -north).normalize();
}
function sunTimes() {
  const lat = 31.9 * Math.PI / 180, dec = DECL[season] * Math.PI / 180;
  const H0 = Math.acos(clamp((Math.sin(-0.83 * Math.PI / 180) - Math.sin(lat) * Math.sin(dec)) / (Math.cos(lat) * Math.cos(dec)), -1, 1)) * 180 / Math.PI / 15;
  const f = (t) => `${Math.floor(t)}:${String(Math.round((t % 1) * 60)).padStart(2, '0')}`;
  return [f(11.85 - H0), f(11.85 + H0)];
}
let groundMat = null, waterObj = null, waterSimple = null, poolSimple = null;
const SEASONS = {
  spring: { grass: '#7fa846', grassAmt: 0.55, snow: 0, turb: 2.4, ray: 2.7, cover: 0.38, part: 'petal', water: '#2a3c30', sunK: 1.0, haze: '#d5dfe7', expo: 0.86 },
  summer: { grass: '#4f7d33', grassAmt: 0.6, snow: 0, turb: 1.9, ray: 3.1, cover: 0.46, part: null, water: '#26352a', sunK: 1.06, haze: '#cad7e2', expo: 0.82 },
  autumn: { grass: '#9c9150', grassAmt: 0.62, snow: 0, turb: 1.8, ray: 2.9, cover: 0.28, part: 'leaf', water: '#2b382c', sunK: 1.0, haze: '#dad7cc', expo: 0.86 },
  winter: { grass: '#8a876f', grassAmt: 0.75, snow: 0.9, turb: 7.0, ray: 1.1, cover: 0.62, part: 'snow', water: '#434f50', sunK: 0.5, haze: '#ccd2d8', expo: 1.0 },
};
const LEAF_AMB = { value: 0.12 }, SHADE_AMB = { value: 0 }; // SHADE_AMB: what the sky-only light and the occlusion pass leave out on the ground under trees
const SEASON_U = { uSnow: { value: 0 }, uGrass: { value: new THREE.Color('#4c7c30') }, uGrassAmt: { value: 0.6 } };
const LAMP_U = { uLampMap: { value: null }, uLampBox: { value: new THREE.Vector4(0, 0, 1, 1) }, uLamps: { value: 0 } };
const SNOW_SPOT = '// snow lies on what is above this line';
function seasonPatch(mat) {
  if (!mat || !mat.isMeshStandardMaterial || mat.userData.seasonPatched) return;
  mat.userData.seasonPatched = true;
  // taken before the patch: three's default key is the source of onBeforeCompile, which is this same wrapper for
  // every material afterwards, and materials with different shaders would share whichever compiled first
  const prev = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(mat, sh, r);
    sh.uniforms.uSnow = SEASON_U.uSnow;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSnN; varying vec3 vSnP;')
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        { vec4 snp = vec4(transformed, 1.0); vec3 snn = objectNormal;
          #ifdef USE_INSTANCING
          snp = instanceMatrix * snp; snn = mat3(instanceMatrix) * snn;
          #endif
          vSnP = (modelMatrix * snp).xyz; vSnN = normalize(mat3(modelMatrix) * snn); }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uSnow; varying vec3 vSnN; varying vec3 vSnP;
      float snH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float snN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(snH(i), snH(i + vec2(1, 0)), f.x), mix(snH(i + vec2(0, 1)), snH(i + vec2(1, 1)), f.x), f.y); }`)
      .replace(sh.fragmentShader.includes(SNOW_SPOT) ? SNOW_SPOT : '#include <map_fragment>', (spot) => `${spot}
      if (uSnow > 0.0) {
        float up = smoothstep(0.3, 0.8, normalize(vSnN).y);
        float nz = snN(vSnP.xz * 0.3) * 0.6 + snN(vSnP.xz * 1.9) * 0.4;
        float sk = uSnow * up * smoothstep(0.18, 0.5, nz + uSnow * 0.3 - 0.12);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.92, 0.95), sk);
      }`)
      .replace('#include <common>', '#include <common>\n' + NIGHT_GLSL_HEAD).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>' + NIGHT_GLSL);
    Object.assign(sh.uniforms, LAMP_U);
  };
  mat.customProgramCacheKey = () => key + '|snow';
}
let CLOUDS = null;
function buildClouds() {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
    uniforms: { uTime, uCover: { value: 0.45 }, uSun: { value: SUN }, uSunCol: { value: new THREE.Color(1, 1, 1) }, uAmb: { value: new THREE.Color('#9fb0c4') }, uCam: { value: camera.position } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform float uTime, uCover; uniform vec3 uSun, uSunCol, uAmb, uCam; varying vec3 vW;
      float hs(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hs(i), hs(i + vec2(1, 0)), f.x), mix(hs(i + vec2(0, 1)), hs(i + vec2(1, 1)), f.x), f.y); }
      float fbm(vec2 p){ float a = 0.5, s = 0.0; mat2 r = mat2(0.8, 0.6, -0.6, 0.8); for (int i = 0; i < 6; i++) { s += a * ns(p); p = r * p * 2.03 + vec2(17.1, 9.2); a *= 0.5; } return s; }
      void main(){
        vec2 p = vW.xz * 0.00038 + vec2(uTime * 0.0035, uTime * 0.0014);
        float n = clamp((fbm(p) - 0.5) * 1.8 + 0.5, 0.0, 1.0);
        float d = smoothstep(1.0 - uCover, 1.0 - uCover + 0.32, n);
        if (d < 0.004) discard;
        float n2 = clamp((fbm(p + normalize(uSun.xz + 1e-4) * 0.05) - 0.5) * 1.8 + 0.5, 0.0, 1.0);
        float lit = clamp(0.7 + (n - n2) * 1.6, 0.25, 1.15);
        vec3 col = mix(uAmb, uSunCol, lit * 0.8) * (1.0 - d * 0.18);
        float dist = length(vW.xz - uCam.xz);
        float fade = 1.0 - smoothstep(8000.0, 20000.0, dist);
        gl_FragColor = vec4(col, d * fade * 0.94);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const geo = new THREE.PlaneGeometry(46000, 46000, 1, 1); geo.rotateX(-Math.PI / 2);
  CLOUDS = new THREE.Mesh(geo, mat); CLOUDS.position.y = 1800; CLOUDS.frustumCulled = false; CLOUDS.renderOrder = 2;
  CLOUDS.visible = false;
  scene.add(CLOUDS); NO_AO.push(CLOUDS);
}
let PART = null;
function buildParticles() {
  const N = 7000, pos = new Float32Array(N * 3), sd = new Float32Array(N);
  for (let i = 0; i < N; i++) { pos[i * 3] = rr(-110, 110); pos[i * 3 + 1] = rr(0, 70); pos[i * 3 + 2] = rr(-110, 110); sd[i] = rand(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(sd, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uType: { value: 0 }, uLight: { value: 1 } }]),
    vertexShader: `attribute float aSeed; uniform float uTime, uType; uniform vec3 uCam; varying float vS; varying float vRot;
      #include <fog_pars_vertex>
      void main(){
        float fall = uType > 1.5 ? 1.3 : (uType > 0.5 ? 1.6 : 0.9);
        vec3 p = position;
        p.y -= uTime * fall * (0.7 + aSeed * 0.6);
        p.x += sin(uTime * (0.6 + aSeed) + aSeed * 40.0) * (uType > 1.5 ? 1.2 : 3.0) + uTime * 0.8;
        p.z += cos(uTime * (0.5 + aSeed * 0.7) + aSeed * 20.0) * (uType > 1.5 ? 1.2 : 2.5);
        vec3 c = uCam; c.y = max(uCam.y - 25.0, 0.0);
        p.xz = mod(p.xz - c.xz + 110.0, 220.0) - 110.0 + c.xz;
        p.y = mod(p.y - c.y, 70.0) + c.y;
        vS = aSeed; vRot = uTime * (1.0 + aSeed * 2.0) + aSeed * 6.28;
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = (uType > 1.5 ? 0.16 : 0.22) * 900.0 / -mvPosition.z;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform float uType, uLight; varying float vS; varying float vRot;
      #include <fog_pars_fragment>
      void main(){
        vec2 q = gl_PointCoord - 0.5;
        float cs = cos(vRot), sn = sin(vRot); q = vec2(q.x * cs - q.y * sn, q.x * sn + q.y * cs);
        vec3 col; float a;
        if (uType > 1.5) { a = smoothstep(0.5, 0.15, length(q)); col = vec3(0.97, 0.98, 1.0); }
        else if (uType > 0.5) { a = step(length(q * vec2(1.0, 2.1)), 0.42); col = mix(vec3(0.95, 0.72, 0.12), vec3(0.78, 0.3, 0.1), vS); }
        else { a = step(length(q * vec2(1.0, 1.7)), 0.4); col = mix(vec3(1.0, 0.86, 0.9), vec3(0.98, 0.7, 0.8), vS); }
        if (a < 0.05) discard;
        gl_FragColor = vec4(col * uLight, a * 0.92);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  PART = new THREE.Points(g, mat); PART.frustumCulled = false; PART.visible = false; PART.layers.set(1);
  scene.add(PART); NO_AO.push(PART);
}
function updateParticles(dt) {
  if (!PART || !PART.visible) return;
  const u = PART.material.uniforms; u.uTime.value += dt; u.uCam.value.copy(camera.position);
}
let ICE = null, LOTUS = null;
function applyTime() {
  shadowDirty = true;
  const S = SEASONS[season];
  SUN.copy(sunVector(hour));
  const el = Math.asin(SUN.y) * 180 / Math.PI;
  NIGHT = 1 - smooth(-7, 3, el);
  const golden = smooth(-2, 4, el) * (1 - smooth(5, 20, el));
  skyU.sunPosition.value.copy(SUN);
  skyU.rayleigh.value = lerp(S.ray, S.ray + 1.0, golden);
  skyU.turbidity.value = lerp(S.turb, S.turb + 4, golden);
  skyU.mieCoefficient.value = season === 'winter' ? 0.008 : 0.003;
  const day = smooth(-3, 10, el);
  skyU.uDay.value = day;
  skyU.uZenith.value.set(season === 'winter' ? '#9fb7cb' : '#4289cf').lerp(new THREE.Color('#557ca2'), golden).lerp(new THREE.Color('#020817'), NIGHT);
  skyU.uHorizon.value.set(season === 'winter' ? '#d1d8dd' : '#bfd9eb').lerp(new THREE.Color('#e8b486'), golden * 0.85).lerp(new THREE.Color('#101b30'), NIGHT);
  sunLight.intensity = lerp(0, 3.95 * S.sunK, day) + NIGHT * 0.25;
  sunLight.color.setRGB(1, lerp(0.985, 0.6, golden), lerp(0.95, 0.36, golden)).lerp(new THREE.Color('#9fb4ff'), NIGHT);
  hemi.intensity = lerp(0.1, (1.0 + (1 - S.sunK) * 0.65) * 0.55, day) + NIGHT * 0.46;
  hemi.color.set('#c3d6ec').lerp(new THREE.Color('#ffd2a6'), golden * 0.5).lerp(new THREE.Color('#25314f'), NIGHT);
  hemi.groundColor.set(season === 'winter' ? '#8a8c90' : '#5f5c4a').lerp(new THREE.Color('#23272e'), NIGHT);
  const fog = new THREE.Color(S.haze).lerp(new THREE.Color('#e9b98c'), golden * 0.75).lerp(new THREE.Color('#0d1525'), NIGHT);
  scene.fog.color.copy(fog); scene.fog.density = lerp(season === 'winter' ? 0.00034 : season === 'autumn' ? 0.0002 : 0.00016, 0.00026, NIGHT);
  renderer.toneMappingExposure = lerp(S.expo * 0.82, 1.25, NIGHT);
  stars.material.opacity = NIGHT * (season === 'winter' ? 0.25 : 0.9);
  const rooms = 1 - smooth(-2, 9, el); // people switch their lights on well before it is dark, and the street lamps go with them
  if (LAMP_GLOW) LAMP_GLOW.material.opacity = smooth(0.3, 1, rooms) * lerp(0.6, 1, NIGHT);
  if (rooms > 0) LAMP_U.paint?.();
  LAMP_U.uLamps.value = LAMP_U.uLampMap.value ? rooms * 0.85 : 0;
  for (const { m, k } of NIGHT_MATS) {const on=m.userData.facade||m.userData.rooms?rooms:NIGHT;m.emissiveIntensity = on * k;if(m.userData.nightMap){const map=on>.001?m.userData.nightMap:null;if(m.emissiveMap!==map){m.emissiveMap=map;m.needsUpdate=true;}}}
  if (waterObj) {
    waterObj.material.uniforms.sunDirection.value.copy(SUN.y > 0 ? SUN : new THREE.Vector3(0.3, 0.4, 0.2).normalize());
    waterObj.material.uniforms.sunColor.value.copy(sunLight.color).multiplyScalar(day * 0.8 * S.sunK + 0.04);
    waterObj.material.uniforms.waterColor.value.set(S.water).lerp(new THREE.Color('#071012'), NIGHT);
  }
  poolSimple?.userData.light(sunLight, SUN, hemi, day, season);
  if (CLOUDS) {
    const u = CLOUDS.material.uniforms;
    u.uCover.value = S.cover;
    u.uSunCol.value.copy(sunLight.color).multiplyScalar(lerp(0.05, 1.25, day));
    u.uAmb.value.set(season === 'winter' ? '#a9b0b8' : '#a7b6c8').lerp(new THREE.Color('#e3a77e'), golden * 0.6).multiplyScalar(lerp(0.04, 0.95, day));
  }
  if (PART) PART.material.uniforms.uLight.value = lerp(0.12, 1.0, day);
  LEAF_AMB.value = lerp(0.02, season === 'winter' ? 0.2 : 0.22, day); SHADE_AMB.value = QUALITY === 'low' ? 0 : LEAF_AMB.value * 0.3;
  if ((Math.abs(el - lastEnvElev) > (autoTime ? 2.5 : 1.2) && !controls.active && !controls.zoomQ) || envSeason !== season) {
    lastEnvElev = el; envSeason = season;
    envSky.material.uniforms.sunPosition.value.copy(SUN);
    for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG']) envSky.material.uniforms[k].value = skyU[k].value;
    if (envRT) envRT.dispose();
    envRT = pmrem.fromScene(envScene, 0.04); scene.environment = envRT.texture;
  }
  const lab = $('#timeLabel'); const hh = Math.floor(hour), mm = Math.round((hour - hh) * 60) % 60;
  lab.textContent = `${hh}:${String(mm).padStart(2, '0')}`;
  $('#time').style.setProperty('--p', `${((hour - 5) / 17.5) * 100}%`);
  labelRenderer.domElement.classList.toggle('night', NIGHT > 0.5);
  if (UNDER.on) underFog();
}
let envSeason = '';
function tuneEnv() {
  const shiny = new Set([MAT.glassClear, MAT.glassRoof, MAT.solar, MAT.gold, MAT.greenhouse]);
  for (const m of [...SHADED.map((k) => MAT[k]), QUALITY === 'low' && waterSimple.material]) if (m && !m.userData.seasonPatched) footShade(m);
  scene.traverse((o) => {
    if (!o.material) return;
    for (const m of [].concat(o.material)) {
      if (!('envMapIntensity' in m)) continue;
      m.envMapIntensity = shiny.has(m) ? 0.9 : m.userData.facade ? 0.75 : m.userData.leaf ? 0.35 : 0.3;
      seasonPatch(m);
    }
  });
}
function applySeason() {
  const S = SEASONS[season];
  SEASON_U.uSnow.value = S.snow; SEASON_U.uGrass.value.set(S.grass); SEASON_U.uGrassAmt.value = S.grassAmt;
  if (PART) { PART.visible = !!S.part; PART.material.uniforms.uType.value = { petal: 0, leaf: 1, snow: 2 }[S.part] ?? 0; PART.geometry.setDrawRange(0, S.part === 'snow' ? 7000 : S.part === 'petal' ? 1600 : 1300); }
  if (ICE) ICE.visible = season === 'winter';
  if (LOTUS) LOTUS.forEach((m) => { m.visible = season === 'summer' || (season === 'spring' && m.userData.leafOnly); });
  applySeasonToTrees(); applyTime();
}

const LOAD_STATE={stages:[],completed:0,total:0,started:performance.now(),readyAt:null};
async function loadStage(label,work){
  if (DISPOSED) throw new Error('disposed');
  $('#loadMsg').textContent=`${label} · ${LOAD_STATE.completed}/${LOAD_STATE.total}`;
  await nextFrame();const start=performance.now();await work();
  LOAD_STATE.stages.push({label,ms:performance.now()-start});LOAD_STATE.completed++;
  $('#loadBar').style.width=(LOAD_STATE.completed/LOAD_STATE.total*100)+'%';
  $('#loading .bar').setAttribute('aria-valuenow',String(LOAD_STATE.completed));
}
function sceneTextures(){
  const textures=new Set();scene.traverse(o=>{for(const m of o.material?[].concat(o.material):[])for(const key of ['map','normalMap','roughnessMap','metalnessMap','alphaMap','emissiveMap'])if(m[key]?.isTexture)textures.add(m[key]);});
  return [...textures].sort((a,b)=>(b.image?.width||0)-(a.image?.width||0)); // a big one waits for whatever was sent before it
}
// Hands over the textures made so far, so that the graphics card works through them while the script goes on building. Comes
// after the last stage that reads a canvas back: such a read would wait for all of them.
const SENT=new Set();
function sendTextures(){if(renderer.initTexture){for(const texture of sceneTextures()){renderer.initTexture(texture);SENT.add(texture);}renderer.getContext().flush();}}
async function uploadSceneTextures(){
  if(!renderer.initTexture)return;
  const textures=sceneTextures().filter(texture=>!SENT.has(texture));let n=0;SENT.clear();
  for(const texture of textures){renderer.initTexture(texture);n++;if(n%6===0){$('#loadMsg').textContent=`上传贴图 ${n}/${textures.length} · ${LOAD_STATE.completed}/${LOAD_STATE.total}`;$('#loadBar').style.width=((LOAD_STATE.completed+n/textures.length)/LOAD_STATE.total*100)+'%';await nextFrame();}}
}
function paintTreeShade() {
  const { canvas, s } = GROUND, g = canvas.getContext('2d');
  const k = 3, ss = s / k, sh = cpuCanvas(Math.ceil(canvas.width / k), Math.ceil(canvas.height / k)), sg = sh.getContext('2d');
  sg.setTransform(ss, 0, 0, ss, -REG.x0 * ss, -REG.z0 * ss); sg.fillStyle = 'rgba(0,0,0,.42)';
  for (const t of TREES) { const r = SPECIES[t.type].rx * t.s * 0.7; sg.beginPath(); sg.arc(t.x, t.z, r, 0, 7); sg.fill(); }
  spreadShade(g, sh, k, s * 1.6, 0.5); g.getImageData(0, 0, 1, 1); // see paintGround
}
// A level rectangle with an opening for every ground entry marked `cut`; positions, normals and uv as before.
function openGround(geo) {
  const rings = HARD_GROUND.filter((q) => q.cut).map((q) => q.p); if (!rings.length) return geo;
  geo.computeBoundingBox(); const { min, max } = geo.boundingBox, y = min.y, w = max.x - min.x, d = max.z - min.z, V = (p) => new THREE.Vector2(p[0], p[1]);
  const outer = [[min.x, min.z], [max.x, min.z], [max.x, max.z], [min.x, max.z]].map(V), holes = rings.map((r) => (pArea(r) > 0 === pArea([[0, 0], [1, 0], [1, 1]]) > 0 ? r.slice().reverse() : r).map(V)), pts = [...outer, ...holes.flat()], idx = [];
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(outer, holes)) { const [p, q, r] = [pts[a], pts[b], pts[c]], n = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x); if (Math.abs(n) > 1e-3) idx.push(a, ...(n > 0 ? [c, b] : [b, c])); }
  const out = new THREE.BufferGeometry(); geo.dispose();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pts.flatMap((p) => [p.x, y, p.y]), 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(pts.flatMap(() => [0, 1, 0]), 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(pts.flatMap((p) => [(p.x - min.x) / w, 1 - (p.y - min.z) / d]), 2)); out.setIndex(idx); return out;
}
function buildGround() {
  const tex = new THREE.CanvasTexture(GROUND.canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = MAXANI;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true;
  let geo = new THREE.PlaneGeometry(REGW, REGH); geo.rotateX(-Math.PI / 2); geo.translate(REG.x0 + REGW / 2, 0, REG.z0 + REGH / 2); geo = openGround(geo);
  const det = canvasTex(noiseCanvas(256, 16, 3, 33, 0, 255), false);
  const courtMask=canvasTex(courtMaskCanvas(),false,false);CLEANUP.push(()=>courtMask.dispose());
  const near = (() => {
    // r: grass blades, g: fine grain for paving/asphalt, b: pebbles and stains
    const c = mkCanvas(512, 512), g = c.getContext('2d'), N = 512;
    g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, N, N);
    const id = g.getImageData(0, 0, N, N), d = id.data;
    for (let i = 0; i < N * N; i++) { d[i * 4 + 1] = 128 + (rand() - 0.5) * 70; d[i * 4] = 128 + (rand() - 0.5) * 40; d[i * 4 + 2] = 128 + (rand() - 0.5) * 30; }
    g.putImageData(id, 0, 0);
    g.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 9000; i++) {
      const x = rand() * N, y = rand() * N, l = rr(5, 16), a = rr(-0.5, 0.5), v = Math.floor(rr(40, 230));
      g.strokeStyle = `rgba(${v},128,128,${rr(0.5, 0.9)})`; g.lineWidth = rr(1, 2.2); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.sin(a) * l, y - Math.cos(a) * l); g.stroke();
      for (const [ox, oy] of [[-N, 0], [N, 0], [0, -N], [0, N]]) if ((x + ox > -20 && x + ox < N + 20) && (y + oy > -20 && y + oy < N + 20)) { g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + Math.sin(a) * l, y + oy - Math.cos(a) * l); g.stroke(); }
    }
    const id2 = g.getImageData(0, 0, N, N), e = id2.data;
    for (let i = 0; i < 260; i++) { const cx = rand() * N, cy = rand() * N, r = rr(1, 3.5), v = rand() < 0.5 ? 70 : 190; for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) if (x * x + y * y <= r * r) { const px = (Math.floor(cx + x) + N) % N, py = (Math.floor(cy + y) + N) % N; e[(py * N + px) * 4 + 2] = v; } }
    g.putImageData(id2, 0, 0);
    const t = canvasTex(c, false); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = MAXANI; return t;
  })();
  groundMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0 });
  groundMat.customProgramCacheKey = () => 'ground';
  groundMat.onBeforeCompile = (sh) => {
    sh.uniforms.uDetail = { value: det }; sh.uniforms.uNear = { value: near }; sh.uniforms.uCourtMask={value:courtMask};sh.uniforms.uCam = { value: camera.position }; sh.uniforms.uGrass = SEASON_U.uGrass; sh.uniforms.uGrassAmt = SEASON_U.uGrassAmt;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; uniform sampler2D uDetail; uniform sampler2D uNear; uniform sampler2D uCourtMask; uniform vec3 uCam; uniform vec3 uGrass; uniform float uGrassAmt;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float dd = distance(uCam, vWP); float kk = 1.0 - smoothstep(25.0, 260.0, dd);
        // The picture holds two pixels to the metre, one on phones. Up close an edge between two colours is drawn sharp again:
        // look across it on both sides and snap to the nearer one.
        float busy = 0.0; vec2 mts = vec2(textureSize(map, 0)), mpx = 1.0 / mts; float foot = max(length(dFdx(vMapUv * mts)), length(dFdy(vMapUv * mts)));
        if (foot < 0.6) {
          vec2 st = vMapUv * mts - 0.5, f = fract(st), f2 = f * f, f3 = f2 * f, w3 = f3 / 6.0, w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0, g1 = 1.0 - w0 - w1, g0 = w0 + w1;
          vec2 p0 = (st - f - 0.5 + w1 / g0) * mpx, p1 = (st - f + 1.5 + w3 / g1) * mpx; // a cubic B-spline in four reads: no steps along slanting edges
          vec3 a = textureLod(map, p0, 0.0).rgb, b = textureLod(map, vec2(p1.x, p0.y), 0.0).rgb, c = textureLod(map, vec2(p0.x, p1.y), 0.0).rgb, d = textureLod(map, p1, 0.0).rgb;
          vec3 mean = g0.y * (g0.x * a + g1.x * b) + g1.y * (g0.x * c + g1.x * d), gx = g0.y * (b - a) + g1.y * (d - c), gy = g0.x * (c - a) + g1.x * (d - b);
          float near2 = 1.0 - smoothstep(0.35, 0.6, foot);
          if (dot(gx, gx) + dot(gy, gy) > 0.00002) {
            // The two colours are the two ends of what lies around, not what lies along the slope of the blend: that slope turns
            // from texel to texel and drew teeth along every kerb.
            vec3 q[8]; float far2 = 0.0; vec3 ax = vec3(0.0);
            for (int i = 0; i < 8; i++) { float an = float(i) * 0.7853982; q[i] = textureLod(map, vMapUv + vec2(cos(an), sin(an)) * 1.9 * mpx, 0.0).rgb; vec3 e = q[i] - mean; float l = dot(e, e); if (l > far2) { far2 = l; ax = e; } }
            vec3 lo = mean, hi = mean; float pl = dot(mean, ax), ph = pl;
            for (int i = 0; i < 8; i++) { float l = dot(q[i], ax); if (l < pl) { pl = l; lo = q[i]; } if (l > ph) { ph = l; hi = q[i]; } }
            vec3 span = hi - lo; float s2 = dot(span, span), s1 = sqrt(max(s2, 1e-6)), t = dot(mean - lo, span) / max(s2, 1e-6), soft = clamp(foot * 0.6, 0.12, 0.5), thin = length(mean - lo - span * t) / s1; // a third colour between two stays as it is
            float edge = smoothstep(0.0012, 0.008, s2) * (1.0 - smoothstep(0.06, 0.22, thin));
            busy = smoothstep(0.0012, 0.008, s2) * near2;
            mean = mix(mean, lo + span * smoothstep(0.5 - soft, 0.5 + soft, t), edge);
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, mean, near2);
        }
        vec3 bare = diffuseColor.rgb;
        ${SNOW_SPOT}
        vec3 flatc = diffuseColor.rgb; float drift = clamp(distance(bare, flatc) * 5.0, 0.0, 1.0); float turf = clamp((flatc.g - max(flatc.r, flatc.b)) * 9.0, 0.0, 1.0);
        float det = texture2D(uDetail, vWP.xz * 0.23).r * 0.55 + texture2D(uDetail, vWP.xz * 0.047).r * 0.45, broad = texture2D(uDetail, vWP.xz * 0.0031).r;
        diffuseColor.rgb *= mix(1.0, 1.0 + (det - 0.5) * mix(0.2, 0.52, turf), kk) * (1.0 + (broad - 0.5) * mix(0.12, 0.4, turf));
        vec2 courtUv=(vWP.xz-vec2(${REG.x0.toFixed(1)},${REG.z0.toFixed(1)}))/vec2(${REGW.toFixed(1)},${REGH.toFixed(1)});
        float courtBounds=step(0.0,courtUv.x)*step(courtUv.x,1.0)*step(0.0,courtUv.y)*step(courtUv.y,1.0);
        vec3 courtTex=texture2D(uCourtMask,vec2(courtUv.x,1.0-courtUv.y)).rgb*courtBounds;
        float hardCourt=courtTex.r,brick=courtTex.b*(1.0-courtTex.r)*(1.0-smoothstep(16.0,42.0,dd));
        float gmx = max(diffuseColor.r, diffuseColor.b); float gr = clamp((diffuseColor.g - gmx) * 9.0, 0.0, 1.0)*(1.0-hardCourt);
        float glum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
        diffuseColor.rgb = mix(diffuseColor.rgb, uGrass * (0.42 + glum * 1.5), gr * uGrassAmt);
        diffuseColor.rgb *= mix(1.0, 0.66, smoothstep(0.42, 0.8, dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))));
        float kn = 1.0 - smoothstep(6.0, 70.0, dd);
        if (kn > 0.0) {
          vec3 nb = texture2D(uNear, vWP.xz * 0.55).rgb, nf = texture2D(uNear, vWP.xz * 1.9).rgb;
          float gm = max(gr, step(gmx + 0.02, diffuseColor.g) * 0.6)*(1.0-hardCourt);
          float blade = (nb.r - 0.5) * 0.55 + (nf.r - 0.5) * 0.35;
          float grain = (nf.g - 0.5) * 0.22 + (nb.b - 0.5) * 0.14;
          float lum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
          // light paving: 0.6 m slabs with thin joints; the darker avenues: courses of 0.3 by 0.6 m, no two slabs quite alike
          float lum0 = dot(flatc, vec3(0.3, 0.59, 0.11)); vec2 sz = lum0 > 0.31 ? vec2(0.6) : vec2(0.6, 0.3), sp = vWP.xz / sz; if (lum0 <= 0.31) sp.x += 0.5 * mod(floor(sp.y), 2.0);
          vec2 jd = min(fract(sp), 1.0 - fract(sp)) * sz; float joint = 1.0 - smoothstep(0.0, 0.02 + dd * 0.0008, min(jd.x, jd.y)), slab = fract(sin(dot(floor(sp), vec2(12.9898, 78.233))) * 43758.5) - 0.5;
          float pave = smoothstep(0.205, 0.25, lum0) * (1.0 - gm) * (1.0 - smoothstep(18.0, 40.0, dd)) * (1.0 - hardCourt) * (1.0 - min(brick, 1.0)) * (1.0 - busy * (1.0 - smoothstep(0.31, 0.38, lum0))) * (1.0 - drift);
          diffuseColor.rgb *= 1.0 + kn * (gm * blade + (1.0 - gm) * grain);
          diffuseColor.rgb *= 1.0 + pave * (slab * mix(0.16, 0.07, smoothstep(0.3, 0.42, lum0)) - joint * 0.18);
          if (brick > 0.0) {
            vec2 bp = vec2(vWP.x, vWP.z) / vec2(0.24, 0.12); bp.x += 0.5 * mod(floor(bp.y), 2.0);
            vec2 bj = min(fract(bp), 1.0 - fract(bp)) * vec2(0.24, 0.12); float tone = fract(sin(dot(floor(bp), vec2(12.9898, 78.233))) * 43758.5);
            diffuseColor.rgb *= 1.0 + brick * (1.0 - gm) * ((tone - 0.5) * 0.26 - 0.3 * (1.0 - smoothstep(0.004, 0.012, min(bj.x, bj.y))));
          }
        }`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * uShade;').replace('#include <common>', '#include <common>\nuniform float uShade;');
    sh.uniforms.uShade = SHADE_AMB;
  };
  if (DECKS) { // the ground picture, lifted onto the bridges
    const G = geo.attributes, Q = DECKS.attributes, n = G.position.count, uv = new Float32Array(Q.position.count * 2), join = (a, b) => { const o = new Float32Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
    for (let i = 0; i < Q.position.count; i++) { uv[i * 2] = (Q.position.getX(i) - REG.x0) / REGW; uv[i * 2 + 1] = 1 - (Q.position.getZ(i) - REG.z0) / REGH; }
    const idx = [...geo.index.array, ...Array.from(DECKS.index.array, (i) => i + n)];
    geo.setAttribute('uv', new THREE.BufferAttribute(join(G.uv.array, uv), 2)); geo.setAttribute('normal', new THREE.BufferAttribute(join(G.normal.array, Q.normal.array), 3)); geo.setAttribute('position', new THREE.BufferAttribute(join(G.position.array, Q.position.array), 3)); geo.setIndex(idx);
  }
  const mesh = new THREE.Mesh(geo, groundMat); mesh.receiveShadow = true; scene.add(mesh);
  { const ot = new THREE.CanvasTexture(OUTER.canvas); ot.colorSpace = THREE.SRGBColorSpace; ot.anisotropy = MAXANI;
    const og2 = new THREE.PlaneGeometry(OREG.x1 - OREG.x0, OREG.z1 - OREG.z0); og2.rotateX(-Math.PI / 2); og2.translate((OREG.x0 + OREG.x1) / 2, -0.12, (OREG.z0 + OREG.z1) / 2);
    const om = groundMat.clone(); om.map = ot; om.onBeforeCompile = groundMat.onBeforeCompile; om.customProgramCacheKey = groundMat.customProgramCacheKey;
    const o2 = new THREE.Mesh(openGround(og2), om); o2.receiveShadow = true; scene.add(o2); }
  const og = new THREE.PlaneGeometry(36000, 36000); og.rotateX(-Math.PI / 2);
  const oc = mkCanvas(1024, 1024), octx = oc.getContext('2d'); octx.fillStyle = '#8f9671'; octx.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 700; i++) { octx.save(); octx.translate(rand() * 1024, rand() * 1024); octx.rotate(-0.58 + rr(-0.15, 0.15)); octx.globalAlpha = 0.55; octx.fillStyle = pick(['#9d9d80', '#aba58f', '#8f9a72', '#a5a291', '#86926a', '#b4af9f', '#7f8c62', '#b9b6a8', '#c2beb2']); octx.fillRect(-rr(8, 30), -rr(6, 26), rr(16, 60), rr(12, 52)); octx.restore(); }
  octx.globalAlpha = 0.5; octx.globalCompositeOperation = 'soft-light'; octx.drawImage(noiseCanvas(256, 4, 4, 12, 40, 220), 0, 0, 1024, 1024);
  const ot = canvasTex(oc); ot.repeat.set(9, 9);
  const outer = new THREE.Mesh(openGround(og), new THREE.MeshStandardMaterial({ map: ot, roughness: 1 }));
  outer.position.y = -0.4; scene.add(outer);
}
function buildWater() {
  const shapes = [];
  for (const w of WATERS) for (const o of w.outer) {
    const sh = new THREE.Shape(o.map((q) => new THREE.Vector2(q[0], -q[1])));
    for (const h of w.inner) sh.holes.push(new THREE.Path(h.map((q) => new THREE.Vector2(q[0], -q[1]))));
    shapes.push(sh);
  }
  const geo = new THREE.ShapeGeometry(shapes);
  const N = 256, nc = mkCanvas(N, N), ng = nc.getContext('2d'), im = ng.createImageData(N, N);
  const hv = valueNoise(N, 8, 4, 2024), hgt = (x, y) => hv[((y + N) % N) * N + ((x + N) % N)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (hgt(x + 1, y) - hgt(x - 1, y)) * 1.8, dy = (hgt(x, y + 1) - hgt(x, y - 1)) * 1.8, l = Math.hypot(dx, dy, 1), i = (y * N + x) * 4;
    im.data[i] = (-dx / l * 0.5 + 0.5) * 255; im.data[i + 1] = (-dy / l * 0.5 + 0.5) * 255; im.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; im.data[i + 3] = 255;
  }
  ng.putImageData(im, 0, 0);
  const normals = new THREE.CanvasTexture(nc); normals.wrapS = normals.wrapT = THREE.RepeatWrapping;
  waterObj = new Water(withPool(THREE, geo, 0.32), { textureWidth: QP.water, textureHeight: QP.water, waterNormals: normals, sunDirection: SUN.clone(), sunColor: 0xffffff, waterColor: 0x26352a, distortionScale: 0.35, fog: true, alpha: 1 });
  waterObj.rotation.x = -Math.PI / 2; waterObj.position.y = 0.32; waterObj.material.uniforms.size.value = 1.2;
  const reflect = waterObj.onBeforeRender.bind(waterObj); let reflectionKey = '', reflectionStamp = 0;
  // 40 m cells that hold water: with none of them in view there is nothing to reflect, and when they only cover a
  // sliver of the picture 20 reflections a second are plenty
  const cells = new Map(), put = (x, z) => { const i = Math.floor(x / 40), j = Math.floor(z / 40), k = i + ',' + j; if (!cells.has(k)) cells.set(k, new THREE.Box3(new THREE.Vector3(i * 40, 0.3, j * 40), new THREE.Vector3(i * 40 + 40, 0.34, j * 40 + 40))); };
  for (const w of WATERS) for (const o of w.outer) {
    const ring = o.concat([o[0]]), cum = cumLen(ring), bb = pBox(o);
    for (let t = 0; t < cum[cum.length - 1]; t += 8) { const q = sampleAt(ring, cum, t); put(q.x, q.z); }
    for (let z = bb[1]; z < bb[3]; z += 20) { // row by row, inside between one crossing of the shore and the next
      const at = []; ring.forEach((a, i) => { const b = ring[i - 1]; if (b && (a[1] > z) !== (b[1] > z)) at.push((b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]); });
      at.sort((a, b) => a - b); for (let k = 0; k < at.length; k += 2) for (let x = bb[0] + Math.ceil((at[k] - bb[0]) / 20) * 20; x < at[k + 1]; x += 20) put(x, z);
    }
  }
  for (const q of poolSpots()) put(...q);
  const boxes = [...cells.values()], view = new THREE.Frustum(), vm = new THREE.Matrix4();
  const share = (cam) => { // solid angle of the water in view, in steradians
    view.setFromProjectionMatrix(vm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const p = cam.position; let a = 0;
    for (const b of boxes) if (view.intersectsBox(b)) { const d = Math.max(20, Math.hypot(b.min.x + 20 - p.x, p.y, b.min.z + 20 - p.z)); a += 1600 * Math.max(1, p.y) / (d * d * d); }
    return a;
  };
  // Drawn before the frame, not from inside it: a nested render has its own light state in three.js, so every material
  // was re-derived twice a frame, about half of all rendering time on the CPU.
  waterObj.onBeforeRender = () => { };
  waterObj.userData.reflect = (cam) => {
    const now = performance.now(), key = [...cam.position.toArray(), ...cam.quaternion.toArray(), cam.aspect, hour].map(v => Math.round(v * 1000)).join(',') + season;
    if (FILMING || key !== reflectionKey || now - reflectionStamp > 180) {
      const a = FILMING ? 1 : share(cam); if (!a || (a < 0.01 && now - reflectionStamp < 50)) return;
      reflectionKey = key; reflectionStamp = now; reflect(renderer, scene, cam);
    }
  };
  // Looked at from above, still water shows its own dark green, not the sky (Water.js reflects 30 % at any angle).
  waterObj.material.fragmentShader = waterObj.material.fragmentShader.replace('vec3( 0.1 ) + reflectionSample', 'vec3( 0.025 ) + reflectionSample').replace('float rf0 = 0.3;', 'float rf0 = 0.05;').replace('diffuseLight * 0.3', 'diffuseLight * 0.06');
  calmPool(waterObj.material);
  scene.add(waterObj);
  waterSimple = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#26352a', roughness: 0.06, metalness: 0 }));
  waterSimple.rotation.x = -Math.PI / 2; waterSimple.position.y = 0.32; waterSimple.visible = false; scene.add(waterSimple);
  poolSimple = plainPool(THREE, skyU); poolSimple.visible = false; scene.add(poolSimple);
  if (QUALITY === 'low') setWaterReflect(false);
  const ic = noiseCanvas(512, 6, 5, 404, 0, 255), icg = ic.getContext('2d'), id = icg.getImageData(0, 0, 512, 512);
  for (let i = 0; i < id.data.length; i += 4) { const v = id.data[i]; const a = clamp((v - 140) * 2.2, 0, 210); id.data[i] = 235 - (255 - v) * 0.12; id.data[i + 1] = 240 - (255 - v) * 0.1; id.data[i + 2] = 245; id.data[i + 3] = a; }
  icg.putImageData(id, 0, 0);
  const it = canvasTex(ic); it.repeat.set(1 / 120, 1 / 120);
  ICE = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: it, transparent: true, roughness: 0.3, metalness: 0.05, depthWrite: false }));
  ICE.rotation.x = -Math.PI / 2; ICE.position.y = 0.36; ICE.visible = false; ICE.renderOrder = 1; scene.add(ICE);
  buildLotus();
}
function buildLotus() {
  const small = () => WATERS.filter((w) => w.lotus !== false && Math.abs(pArea(w.outer[0])) < 26000);
  const plants = strew(small, (w) => {
    const pads = [], o = w.outer[0], area = Math.abs(pArea(o)), bb = w.bb;
    const n = Math.min(240, area / 24);
    const ring = o.concat([o[0]]), cum = cumLen(ring), L = cum[cum.length - 1];
    for (let i = 0; i < n; i++) {
      let x, z;
      { const q = sampleAt(ring, cum, (0.12 + rand() * 0.22) * L), cxp = (bb[0] + bb[2]) / 2, czp = (bb[1] + bb[3]) / 2, k = rr(0.015, 0.065); x = q.x + (cxp - q.x) * k; z = q.z + (czp - q.z) * k; }
      if (!inWater(x, z)) continue;
      pads.push([x, z, rr(0.35, 0.75), rand() * 6.28]);
      if (rand() < 0.08) pads.push([x + rr(-0.4, 0.4), z + rr(-0.4, 0.4), rr(0.6, 1.1)]);
    }
    return pads;
  });
  const isPad = (q) => q.length === 4, pads = plants.filter(isPad), flowers = plants.filter((q) => !isPad(q)); pads.was = plants.was.filter(isPad);
  const greens = carry(pads, () => pick(['#36602a', '#3f6a2f', '#4a7534', '#2f5a28']));
  const pg = new THREE.CircleGeometry(1, 14, 0.25, Math.PI * 2 - 0.5); pg.rotateX(-Math.PI / 2);
  const pm = new THREE.InstancedMesh(pg, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.55 }), pads.length);
  pads.forEach(([x, z, r, a], i) => { _e2.set(0, a, 0); _q2.setFromEuler(_e2); _m2.compose(_v2.set(x, 0.42, z), _q2, _s2.set(r * 0.62, 1, r * 0.62)); pm.setMatrixAt(i, _m2); pm.setColorAt(i, _c3.set(greens[i])); });
  const fg = new THREE.ConeGeometry(0.22, 0.32, 6, 1, true); fg.translate(0, 0.16, 0);
  const fm = new THREE.InstancedMesh(fg, new THREE.MeshStandardMaterial({ color: '#f2a6c2', roughness: 0.6, side: THREE.DoubleSide }), Math.max(1, flowers.length));
  flowers.forEach(([x, z, h], i) => { _m2.compose(_v2.set(x, 0.42 + h * 0.2, z), _q2.identity(), _s2.set(1, 1, 1)); fm.setMatrixAt(i, _m2); });
  fm.count = flowers.length;
  pm.receiveShadow = true; pm.userData.leafOnly = true;
  LOTUS = [pm, fm]; for (const m of LOTUS) { m.visible = false; m.layers.set(1); scene.add(m); }
}
const _m2 = new THREE.Matrix4(), _q2 = new THREE.Quaternion(), _v2 = new THREE.Vector3(), _s2 = new THREE.Vector3(), _e2 = new THREE.Euler(), _c3 = new THREE.Color();
function setWaterReflect(on) { waterObj.visible = on; waterSimple.visible = poolSimple.visible = !on; $('#t-water').setAttribute('aria-pressed', String(on)); }

const PICKABLE = [];
function raiseBuilding(b, idx) {
  OWNER = idx;
  const sp = b.cls.special;
  if (b.raise) b.raise(correctionKit(), b);
  else if (sp === 'library') buildLibrary(b);
  else if (sp === 'museum') return; // legacy pass only: nothing of it went into the planting
  else if (sp === 'conference') buildConference(b);
  else if (sp === 'gym') buildGym(b);
  else if (sp === 'greenhouse') buildGreenhouse(b);
  else if (sp === 'station') buildStation(b);
  else if (sp === 'xueyuan') buildXueyuan(b);
  else if (sp === 'admin') buildAdmin(b);
  else if (/^(hdorm|graduate|natatorium|activityConstruction)$/.test(sp)) return; // met by the first tree planting only; corrections/east.js raises these
  else if (sp === 'construction') buildConstruction(b);
  else if (sp === 'researchCenter') buildResearchCenter(b);
  else if (sp === 'coveredLab') buildCoveredLab(b);
  else if (sp === 'gardenService') buildGardenService(b);
  else buildGeneric(b, idx);
}
// The legacy pass spends the random draws of the roof plant and lists the lawns, courts and doorways the first tree
// planting kept clear; buildings that have been replaced are raised once in a dry run for it.
function legacyYards() {
  const live = new Set(BLD);
  inLegacyWorld(() => BLD.forEach((b, i) => {
    const sp = b.cls.special;
    if (!live.has(b)) dryRun(() => raiseBuilding(b, i));
    else if (sp === 'library' || sp === 'xueyuan' || /教学楼[A-E]/.test(b.name)) dryRun(() => raiseBuilding({ ...b }, i));
    else if (sp === 'researchCenter') { if (b.extra.researchId === 'chemistry') NO_TREE.push(CHEMISTRY_COURT); }
    else if (!sp && hasEntrance(b)) { const spot = entranceSpot(b); if (spot) NO_TREE.push(spot.clear); }
  }));
}
function buildBuildings() {
  const start = RAND; legacyYards(); const end = RAND;
  RAND = start; BLD.forEach(raiseBuilding); RAND = end;
  OWNER = -1;
  for (const b of BLD) {
    const m = b.name.match(/学生第([一二])食堂/); if (!m) continue;
    const e = edgeFacing(b.p, b.c[0] - 60, b.c[1] + 60, 10); if (!e) continue;
    addSign(`${m[1]}食堂`, e.a[0] + e.dx * 2.2, b.h - 4.5, e.a[1] + e.dz * 2.2, e.nx, e.nz, 6.5, { vertical: true, color: '#e9e6dc', family: '"Noto Serif SC", serif', metal: 0.1, glow: '#fff3d6' });
    b.label = `${m[1]}食堂`;
  }
  for (const b of BLD) {
    const m = b.name.match(/^(求.楼)/); if (!m || b.signed) continue;
    const e = (b.parts ? b.parts.slice(0, 2) : [b.p]).map((q) => edgeFacing(q, -300, -190, 10)).filter(Boolean).sort((u, v) => Math.hypot(u.mx + 300, u.mz + 190) - Math.hypot(v.mx + 300, v.mz + 190))[0]; if (!e) continue;
    addSign(m[1], e.a[0] + e.dx * 3 + e.nx * 0.1, Math.min(b.h - 5, (b.cls.fl || 5) * 4 - 4), e.a[1] + e.dz * 3 + e.nz * 0.1, e.nx, e.nz, 6, { vertical: true, color: '#f2efe6', metal: 0.1, glow: '#fff3d6' });
  }
}
// The largest merged meshes reach across campus and city, so they were never culled. Draw them by district instead:
// the parts share the vertex buffers and own a slice of the triangles. Picking and highlighting keep the whole mesh.
function splitMesh(mesh) {
  const g = mesh.geometry, P = g.attributes.position.array, X = g.index.array, bins = [];
  for (let i = 0; i < X.length; i += 3) {
    const x = (P[X[i] * 3] + P[X[i + 1] * 3] + P[X[i + 2] * 3]) / 3, z = (P[X[i] * 3 + 2] + P[X[i + 1] * 3 + 2] + P[X[i + 2] * 3 + 2]) / 3;
    const u = Math.floor((x - REG.x0) / REGW * 2), v = Math.floor((z - REG.z0) / REGH * 3), k = u < 0 || u > 1 || v < 0 || v > 2 ? 6 : v * 2 + u;
    (bins[k] ||= []).push(X[i], X[i + 1], X[i + 2]);
  }
  const box = new THREE.Box3(), p = new THREE.Vector3();
  return bins.filter(Boolean).map((ix) => {
    const part = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) part.setAttribute(k, a);
    part.setIndex(new THREE.BufferAttribute(X.constructor.from(ix), 1));
    box.makeEmpty(); for (const i of ix) box.expandByPoint(p.fromArray(P, i * 3)); part.boundingBox = box.clone(); part.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    const m = new THREE.Mesh(part, mesh.material); m.castShadow = mesh.castShadow; m.receiveShadow = true; m.layers.mask = mesh.layers.mask; m.userData.owner = mesh.userData.owner; return m;
  });
}
let DECKS = null; // carriageways of the bridges
function flushBuffers() {
  const keys = Object.keys(BUFS);
  separateCoplanar(Object.values(BUFS), (i) => /^(bridge|hedge:)/.test(keys[i])); // a curved deck lies above everything; lifting one of its strips would open a slit
  coverGrass();
  const meshes = [];
  for (const [k, B] of Object.entries(BUFS)) {
    if (!B.p.length) continue;
    let m = MAT[k] || MAT[k.replace(/^f:/, 'f:')];
    if (!m) {
      if (k === 'glass:roof') m = MAT.glassRoof ||= new THREE.MeshStandardMaterial({ color: '#9fc1cc', roughness: 0.05, metalness: 0.6, transparent: true, opacity: 0.75 });
      else if (k === 'glass:roofBlue') m = MAT[k] = new THREE.MeshStandardMaterial({ color: '#4f78a8', roughness: 0.12, metalness: 0.55 });
      else if (k === 'villaRoof') m = MAT.villaRoof ||= plainMat('#8f4b39', { roughness: 0.8, side: THREE.DoubleSide });
      else m = MAT[k] || plainMat('#bbbbbb');
    }
    const mesh = new THREE.Mesh(B.geo(), m);
    const transparent = m.transparent;
    mesh.castShadow = !transparent; mesh.receiveShadow = true;
    mesh.userData.owner = Int32Array.from(B.o);
    // flat on the ground or facing the sky: never in the lake's reflection, which renders layer 0 only
    if (k === 'curb' || k === 'paint' || k === 'seatRed' || k === 'seatBlue') mesh.layers.set(1);
    PICKABLE.push(mesh); if (k === 'bridgeRoad') DECKS = mesh.geometry; else meshes.push(mesh); // decks are drawn with the ground, see buildGround
  }
  // materials that are lit at night, reflect the sky or carry a shader of their own are drawn by themselves
  const own = new Set([...NIGHT_MATS.map((q) => q.m), MAT.solar, MAT.gold]), dim = new Set(SHADED.map((k) => MAT[k]));
  for (const mesh of mergePlain(THREE, meshes, { keep: (m) => own.has(m), shaded: (m) => (dim.has(m) ? footShade : null) })) {
    if (mesh.geometry.index.count > (QUALITY === 'low' ? 95000 : 115000)) for (const q of splitMesh(mesh)) scene.add(q); else scene.add(mesh);
  }
  // Facade textures are drawn on first use, just above. They used to spend 177856 draws of the shared stream here, in an
  // order that followed the buildings; each now has its own seed and the stream moves on by the old count.
  RAND = RAND + Math.imul(177856, 0x6D2B79F5) | 0;
  // roof plant: one mesh per district, left out of the lake's reflection and dropped when it is only specks
  for (const m of ROOF.bake()) { m.castShadow = m.receiveShadow = true; m.layers.set(1); m.userData.maxD = QUALITY === 'low' ? 420 : 900; scene.add(m); CHUNKS.push(m); AO_NEAR.push(m); }
  for (const k of Object.keys(BUFS)) delete BUFS[k]; // the builders' number arrays, a few hundred MB
  mergeSigns(THREE, SIGNS, { mkCanvas, canvasTex, nightMats: NIGHT_MATS });
  scene.add(SIGNS); NO_AO.push(SIGNS);
}

const LABELS = [];
const PLACES = [];
let labelsOn = true, selected = null;
function addLabel(text, x, y, z, o) {
  const el = document.createElement('div'); el.className = 'lbl off ' + (o.cls || '');
  el.style.setProperty('--c', o.color);
  const pin = elt('div', 'pin'), glyph = elt('span', 'glyph'); glyph.appendChild(svgIcon(o.icon)); pin.append(glyph, elt('span', 't', text)); el.appendChild(pin);
  el.addEventListener('pointerdown', (ev) => ev.stopPropagation());
  el.addEventListener('click', (ev) => { ev.stopPropagation(); o.onClick && o.onClick(); });
  const obj = new CSS2DObject(el); obj.center.set(0, 0); obj.position.set(x, y, z); scene.add(obj);
  const L = { el, pin: el.firstChild, obj, max: o.max || 900, place: o.place, prio: o.prio || 1, kind: /water/.test(o.cls) ? 'water' : /unit/.test(o.cls) ? 'unit' : 'poi', shown: false }; LABELS.push(L); return L;
}
function buildPlaces() {
  const seen = new Set();
  const dormGroups = {};
  BLD.forEach((b, i) => {
    const m = b.name.match(/^(文.苑)/);
    if (m) { (dormGroups[m[1]] ||= []).push(i); return; }
    const label = b.label || b.cls.label;
    if (!label || seen.has(label)) return; seen.add(label);
    const cat = b.cls.cat || 'teach';
    const major = /图书馆|行政楼|学院实验楼|体育馆|药学博物馆|食堂|教学楼|游泳馆/.test(label);
    PLACES.push({ name: label, cat, bld: [i], x: b.c[0], z: b.c[1], h: b.h, major, inferred: /inferred/.test(b.src || ''), viewFrom:b.coveredPassage?passageApproach(b.coveredPassage):b.viewFrom, viewTarget:b.coveredPassage?.centerline[0]||b.viewTarget, sub: b.cls.special === 'activityConstruction' ? '科学艺术中心 · 在建项目' : b.cls.special === 'natatorium' ? '室内恒温泳池 · 海鲸天悦运动健身中心' : undefined });
  });
  BLD.forEach((b, i) => { if (b.extra?.nolabel && b.name) { const p = PLACES.find((q) => q.name === b.name); if (p) p.bld.push(i); } });
  for (const [g, idx] of Object.entries(dormGroups)) {
    let x = 0, z = 0; idx.forEach((i) => { x += BLD[i].c[0]; z += BLD[i].c[1]; });
    PLACES.push({ name: g, cat: 'life', bld: idx, x: x / idx.length, z: z / idx.length, h: 22, dorm: true, sub: `学生公寓 · ${idx.length} 栋` });
  }
  const jing = WATERS.find((w) => w.name === '镜湖'), ming = WATERS.find((w) => w.name === '明湖');
  const wc = (w) => pCentroid(w.outer[0]);
  if (jing) { const [x, z] = wc(jing); PLACES.push({ name: '镜湖', cat: 'scenic', x, z, h: 2, water: true, sub: '正门内的景观湖', desc: '进入正门即可看到镜湖。湖面倒映着图书馆与行政楼，岸边遍植垂柳与樱花，西岸平台铺着环形石材，散着几座圆花坛；南侧湖湾有成排的石阶座位和一道贴水的窄步道，湖中三座小岛。', src: '水体与岛屿：OpenStreetMap；岸线与铺装：卫星影像（2026-12）；景观：去哪儿网游记、校园航拍', area: Math.abs(pArea(jing.outer[0])) }); }
  if (ming) { const [x, z] = wc(ming); PLACES.push({ name: '明湖', cat: 'scenic', x, z, h: 2, water: true, sub: '学院实验楼东侧的带状湖', desc: '自东北向西南蜿蜒的带状湖泊，东临实训楼与综合研发楼，西接学院实验楼的弧形办公翼；湖中有一座林木茂密的长岛，北岸有一条蓝色健身步道。', src: '岸线、岛与步道：卫星影像测量（2026-12）', area: Math.abs(pArea(ming.outer[0])) }); }
  PLACES.push({ name: '校内河道', cat: 'scenic', x: 58.5, z: 60, h: 2, sub: '贯穿校园的景观河', desc: '河道分隔教学区与学生公寓区，两岸是科研楼群与垂柳，车行桥和石拱桥跨河而过，东岸有木平台和灯柱。', src: '水体：OpenStreetMap；景观：去哪儿网实拍' });
  PLACES.push({ name: '正门', cat: 'gate', x: GATE.x, z: GATE.z, h: 6, major: true, sub: '龙眠大道 639 号', desc: '面向龙眠大道的主入口，门外即南京地铁 1 号线终点站“中国药科大学”站。校名石墙刻官方书法“中国药科大学”，墙后七根灯柱高低错落；两条车道夹着中轴，三座方框圆洞景墙“连中三元”沿中轴通向镜湖与图书馆。', src: '闸机与大门位置：OpenStreetMap；外观：去哪儿网实拍、“学习强国”图片' });
  const garden = D.g.filter((q) => q.k === 'grass' || q.k === 'meadow').map((q) => ({ q, c: pCentroid(q.p) })).filter(({ c }) => c[0] > 150 && c[1] < -600)[0];
  PLACES.push({ name: '药用植物园', cat: 'scenic', x: garden ? garden.c[0] : 320, z: garden ? garden.c[1] : -720, h: 4, major: true, sub: '校园北部，分东、西两区', desc: '药大最具特色的校园景观，栽培多种药用植物，东区有展示温室与管理用房，园内水塘曲径相连。', src: '位置：OpenStreetMap；简介：去哪儿网游记' });
  if (STADIUM) PLACES.push({ name: '体育场', cat: 'sport', x: STADIUM.cx, z: STADIUM.cz, h: 6, major: true, sub: '田径场 · 足球场 · 西看台', desc: INFO['体育场'].d, src: INFO['体育场'].s, links:[...STADIUM_STAND.links,...SPORTS_SOURCE.links] });
  PLACES.push(...sportsPlaces(COURTS, inCampus));
  PLACES.push({ name: '篮球场（东北角）', cat: 'sport', x: 626, z: -441, h: 3, sub: '3 片篮球场 · 影像参考布局', desc: '研究生公寓北侧的围网篮球场，南面隔路还有一片紫色地面的围网球场。场地数量与尺寸按影像近似示意。', src: '位置与画线：卫星影像（2026-12）' });
  PLACES.push({ name: '龙眠大道', cat: 'transit', x: -520, z: 330, h: 4, sub: '地铁 1 号线高架沿路而行' });
  PLACES.push({ name: GRADUATE_PHASE_FIVE.name, cat: 'life', x: GRADUATE_PHASE_FIVE.center[0], z: GRADUATE_PHASE_FIVE.center[1], h: 4, major: true, sub: '北门西侧 · 通知参考范围', referenceArea: GRADUATE_PHASE_FIVE.referenceArea, viewFrom: GRADUATE_PHASE_FIVE.viewFrom });
  PLACES.push(...JINGYE_PLACES);
  if (COASTER) PLACES.push({ name: COASTER_INFO.name, cat: 'scenic', x: COASTER.labelAt[0], z: COASTER.labelAt[2], h: COASTER.labelAt[1], major: true, sub: COASTER_INFO.sub, desc: COASTER_INFO.desc, src: COASTER_INFO.src, coaster: true, tags: '过山车胶囊飞车',
    viewFrom: [STATION_FOOTPRINT[0][0] - 9, COASTER.labelAt[2]], viewTarget: [COASTER.labelAt[0], COASTER.labelAt[2]] });
  mapNames();
  // What people type when they do not know the name.
  for (const p of PLACES) p.tags = [p.tags, p.dorm && '宿舍 公寓 寝室', p.cat === 'gate' && '校门 大门', p.name === '体育场' && '操场 田径场 跑道', /食堂/.test(p.name) && '餐厅 饭堂'].filter(Boolean).join(' ');
  for (const p of PLACES) {
    p.icon = iconFor(p); p.color = placeColor(p);
    p.label = addLabel(p.name, p.x, (p.h || 10) + (p.unit ? 1.5 : p.water ? 1 : 3), p.z, { cls: p.unit ? 'unit' : p.water ? 'water' : p.major ? 'major' : p.dorm ? '' : 'minor', color: p.color, icon: p.icon, max: p.unit ? 480 : p.major || p.water ? 2600 : p.dorm ? 1100 : 750, onClick: () => select(p), place: p, prio: /^图书馆$/.test(p.name) ? 12 : /^(正门|兴药楼|镜湖)$/.test(p.name) ? 11 : p.major ? 10 : p.water ? 9 : p.dorm ? 5 : p.unit ? 2 : 3 });
  }
}
const MAP_NAMES = {
  学院实验楼: ['兴药楼', '新大楼 · 一期 / 二期（学院实验楼）'], 会议中心: ['大礼堂', '学术报告厅 · 会议中心'], 同位素楼: ['核药中心'],
  '新建科研楼 A': ['成药性评价中心'], '新建科研楼 B': ['动物中心'], '新建科研楼 C': ['临床中心'], 综合门诊楼: ['医务室', '综合门诊楼'],
  理学楼: ['A 理学楼'], 分析楼: ['B 分析楼'], 化学楼: ['C 化学楼'], 生命科学楼: ['D 生命科学楼'], 中药科学楼: ['E 中药科学楼'], 药学科学楼: ['F 药学科学楼'], 综合研发楼: ['G 综合研发楼'],
  文德苑: ['文德苑', 'G11 · 学生公寓'],
};
function mapNames() {
  for (const p of PLACES) {
    const t = MAP_NAMES[p.name]; if (t) { p.name = t[0]; if (t[1]) p.sub = t[1]; }
    const m = p.name.match(/^教学楼([A-E]) · (求.楼)$/); if (m) { p.name = `${m[1]} ${m[2]}`; p.sub = `教学楼 ${m[1]}`; }
  }
  const groups = {};
  BLD.forEach((b, i) => {
    const m = b.name.match(/^(文.苑)(\d+)(?:、(\d+))?号楼/); if (!m || !DORM_LETTER[m[1]]) return;
    const code = DORM_LETTER[m[1]] + m[2] + (m[3] ? '·' + DORM_LETTER[m[1]] + m[3] : '');
    b.code = code; ((groups[code] ||= { g: m[1], n: m[2] + (m[3] ? '、' + m[3] : ''), idx: [] }).idx).push(i);
  });
  for (const [code, u] of Object.entries(groups)) {
    const bs = u.idx.map((i) => BLD[i]), x = bs.reduce((a, b) => a + b.c[0], 0) / bs.length, z = bs.reduce((a, b) => a + b.c[1], 0) / bs.length;
    PLACES.push({ name: code, cat: 'life', bld: u.idx, x, z, h: Math.max(...bs.map((b) => b.h)), unit: true, dormGroup: u.g, sub: `${u.g} ${u.n} 号楼 · 学生公寓` });
  }
  for (const p of PLACES) {
    if (!p.dorm) continue;
    p.dormGroup ||= p.name;
    const L = DORM_LETTER[p.name], summary = dormSummary(p.bld.map(i => BLD[i])), codes = summary.codes;
    p.dormCount = summary.count;
    if (L === 'H' && summary.numbers.length) { const ns = summary.numbers; p.name = `H${Math.min(...ns)}–${Math.max(...ns)} ${p.name}`; }
    else if (L) p.name = `${L} ${p.name}`;
    p.sub = `学生公寓 · ${summary.count} 栋${codes.length ? ` · ${codes.join(' ')}` : ''}`;
    if(p.dormGroup==='文德苑')p.sub='G11 · '+p.sub;
  }
  const med = BLD.findIndex((b) => !b.name && Math.hypot(b.c[0] - 301, b.c[1] - 114) < 12);
  if (med >= 0) { BLD[med].name = '医学楼'; PLACES.push({ name: '医学楼', cat: 'teach', bld: [med], x: BLD[med].c[0], z: BLD[med].c[1], h: BLD[med].h }); }
  const pt = (name, cat, x, z, h, sub, extra) => PLACES.push(Object.assign({ name, cat, x, z, h, sub, src: '名称与位置：校园地图标注；三维位置按地图换算，约略示意' }, extra));
  pt('北门', 'gate', 170, -881, 8, '晚 7 点关闭', { major: true });
  pt('西门', 'gate', -424, -319.5, 4, '西侧围墙门');
  pt('东门', 'gate', 512, 6, 4, '东侧围墙门，临医务室');
  pt('东南门', 'gate', 46, 595, 4, '体育场西侧');
  pt('菜鸟驿站', 'life', 353, -257, 6, '快递收发 · 文思苑西侧');
  pt('警务室', 'life', 330, -82, 6, '校园警务室 · 文枢苑与文昌苑之间');
  pt('樱花大道', 'scenic', 340, -505, 4, '河畔樱花步道');
  pt('旧馆', 'sport', 150, 590, 10, '体育场西看台');
  pt('1936广场', 'scenic', LIB_PLAZA.x, LIB_PLAZA.z, 3, '图书馆前广场', { major: true, desc: '图书馆正前方的大广场，以建校的 1936 年命名。大方格石材铺装，临湖一侧、正对图书馆大台阶处立着国旗旗杆，旁边有一块景观石，台阶两侧各有两排方形树池。' });
  const lib = BLD.findIndex((b) => b.name === '图书馆');
  if (lib >= 0) pt('药大文创', 'life', BLD[lib].c[0] - 16, BLD[lib].c[1] + 4, 6, '图书馆二楼', { bld: [lib], desc: '药大文创位于图书馆二楼。' });
}
function placeFacts(p) {
  const facts = buildingFacts(p, (p.bld || []).map(i => BLD[i]));
  if (p.area) facts.push(['模型水面', `约 ${Math.round(p.area).toLocaleString('zh-CN')} m²`]);
  return facts;
}
function select(p) {
  selected = p;
  for (const L of LABELS) L.el.classList.toggle('sel', L.place === p);
  $('#info').hidden = false;
  $('#infoName').textContent = p.name;
  const bs = p.bld ? p.bld.map((i) => BLD[i]) : [];
  const info = INFO[p.name] || INFO[bs[0]?.name] || INFO[p.dormGroup] || null;
  let sub = p.sub || '';
  if (!sub && bs[0]) { const raw = bs[0].name; sub = raw && raw !== p.name && !/^学生第/.test(raw) ? raw.split(' / ')[1] || '' : ''; }
  const parts = [CATS[p.cat]?.name]; if (sub) parts.push(sub); if (p.inferred) parts.push('位置为推断');
  $('#infoSub').textContent = parts.join(' · ');
  let desc = p.desc || info?.d || '';
  if (!desc && /求.楼|教学楼/.test(p.name)) desc = TEACH_DESC;
  if (!desc && /科学楼/.test(p.name)) desc = RIVER_LAB_DESC;
  if (!desc && /化学楼|分析楼|理学楼|经管文楼/.test(p.name)) desc = LAB_DESC;
  if (!desc && p.dorm) desc = DORM_DESC;
  $('#infoDesc').textContent = desc; $('#infoRide').hidden = !p.coaster;
  const facts = placeFacts(p), [lat, lon] = toLL(p.x, p.z);
  const cell = (k, v, wide) => { const d = elt('div'); if (wide) d.style.gridColumn = 'span 2'; d.append(elt('span', '', k), elt('b', '', v)); return d; };
  $('#infoFacts').replaceChildren(...facts.map(([k, v], i) => cell(k, v, facts.length % 2 && i === facts.length - 1)), cell('参考坐标（WGS84）', `约 ${lat.toFixed(5)}° N, ${lon.toFixed(5)}° E`, true));
  let src = p.src || info?.s || geometrySource(bs);
  const note = (text) => { src = src.replace(/。$/, '') + '。' + text; };
  if (bs.some((b) => /inferred/.test(b.src))) note(info?.nameConfirmed ? '三维位置与外形为近似重建。' : '名称与位置为推断，以学校公布为准。');
  else if (bs.some((b) => b.src === 'sat' && !b.osm)) note('OpenStreetMap 未收录，按卫星影像补建。');
  else if (bs.some((b) => b.redrawn) && !src.includes('卫星影像')) note('轮廓按卫星影像修正。');
  $('#infoSrc').textContent = src;
  for (const link of p.links || info?.links || []) {
    const a = elt('a', '', link.title); a.href = link.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
    $('#infoSrc').append(document.createElement('br'), a);
  }
  highlight(p);
  root.querySelectorAll('.row').forEach((el) => el.setAttribute('aria-current', String(el.dataset.name === p.name)));
}
let HL = null;
function highlight(p) {
  if (HL) { scene.remove(HL); const materials=new Set(); HL.traverse((o) => { o.geometry?.dispose(); if(o.material)materials.add(o.material); }); for(const m of materials)m.dispose(); const k = NO_AO.indexOf(HL); if (k >= 0) NO_AO.splice(k, 1); HL = null; }
  if (p.referenceArea) {
    const points = p.referenceArea.concat([p.referenceArea[0]]).map(([x,z])=>new THREE.Vector3(x,0.45,z));
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineDashedMaterial({ color:0xf0a536, dashSize:4, gapSize:3, depthTest:false, transparent:true, opacity:0.9 }));
    line.computeLineDistances(); line.renderOrder=20;
    HL=new THREE.Group(); HL.add(line); HL.material=line.material; HL.userData.t0=performance.now(); HL.userData.reference=true; scene.add(HL); NO_AO.push(HL);
    return;
  }
  if (!p.bld) return;
  const own = new Set(p.bld), pos = [], line = [];
  for (const m of PICKABLE) {
    const ow = m.userData.owner, P = m.geometry.attributes.position.array, X = m.geometry.index.array;
    for (let i = 0; i < ow.length; i++) if (own.has(ow[i])) for (let v = 0; v < 3; v++) { const a = X[i * 3 + v] * 3; pos.push(P[a], P[a + 1], P[a + 2]); }
  }
  for (const i of p.bld) {
    const b = BLD[i];
    for (const q of b.extra?.special === 'xueyuan' ? XY_PODS.map((d) => d.p) : b.parts || [b.p]) for (let k = 0; k < q.length; k++) { const a = q[k], c = q[(k + 1) % q.length]; line.push(a[0], 0.35, a[1], c[0], 0.35, c[1]); }
  }
  HL = new THREE.Group();
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const fill = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#2f8cff', transparent: true, opacity: 0.22, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(line, 3));
  const edge = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: '#0a84ff', transparent: true, opacity: 0.9 }));
  HL.add(fill, edge); HL.material = fill.material; HL.renderOrder = 10; HL.userData.t0 = performance.now(); scene.add(HL); NO_AO.push(HL);
}
function buildPlaceList() {
  const list = $('#placeList'), order = ['gate', 'teach', 'life', 'scenic', 'sport', 'transit'];
  const render = (q = '') => {
    list.replaceChildren();
    for (const cat of order) {
      const Q = q.toUpperCase(), items = PLACES.filter((p) => p.cat === cat && (!p.coaster || coasterOpen()) && (q ? p.name.toUpperCase().includes(Q) || p.tags?.includes(q) || (p.sub || '').includes(q) || (p.bld && p.bld.some((i) => BLD[i].name.includes(q))) : !p.unit));
      if (!items.length) continue;
      const h = document.createElement('h3'); h.textContent = CATS[cat].name; list.appendChild(h);
      items.sort((a, b) => (b.major ? 1 : 0) - (a.major ? 1 : 0) || a.name.localeCompare(b.name, 'zh-CN'));
      for (const p of items) {
        const btn = document.createElement('button'); btn.className = 'row'; btn.dataset.name = p.name;
        const meta = p.dorm ? `${p.dormCount} 栋` : p.bld ? buildingListMeta(p.bld.map(i => BLD[i])) : '';
        const glyph = elt('span', 'glyph'); glyph.style.setProperty('--c', p.color); glyph.appendChild(svgIcon(p.icon));
        btn.append(glyph, elt('span', 'name', p.name), elt('span', 'meta', meta));
        btn.addEventListener('click', () => { select(p); flyToPlace(p); if (innerWidth <= 760 || innerHeight <= 500) setSidebar(false); });
        list.appendChild(btn);
      }
    }
  };
  render(); $('#q').addEventListener('input', (e) => render(e.target.value.trim()));
}

let mode = 'orbit', tween = null, spin = null;
const _Y = new THREE.Vector3(0, 1, 0);
function flyTo(pos, tgt, dur = 1.8, done) {
  camera.userData.reviewLock = false; spin = null;
  if (REDUCED_MOTION.matches) dur = 0.001;
  tween = { t: 0, dur, p0: camera.position.clone(), t0: controls.target.clone(), p1: pos.clone(), t1: tgt.clone(), done };
}
function viewFor(p) {
  const areaBox = p.referenceArea ? pBox(p.referenceArea) : null;
  const r = areaBox ? Math.hypot(areaBox[2]-areaBox[0],areaBox[3]-areaBox[1]) : p.bld ? Math.max(...p.bld.map((i) => Math.hypot(BLD[i].bb[2] - BLD[i].bb[0], BLD[i].bb[3] - BLD[i].bb[1]))) : 120;
  const spread = p.dorm ? 160 : 0, h = p.h || 10;
  const dist = clamp(r * 1.5 + h * 1.6 + spread + 40, 70, 650);
  const dir = camera.position.clone().sub(controls.target); dir.y = 0; if (dir.lengthSq() < 1) dir.set(-1, 0, 1); dir.normalize();
  const tgt = new THREE.Vector3(p.x, h * 0.35, p.z);
  const pos = tgt.clone().addScaledVector(dir, dist * Math.cos(0.72)).add(new THREE.Vector3(0, dist * Math.sin(0.72), 0));
  return { pos, tgt };
}
function flyToPlace(p) { if (mode === 'walk') { walkToPlace(p); return; } if (mode === 'tour') setMode('orbit'); const v = viewFor(p); flyTo(v.pos, v.tgt, 2.2, () => { spin = { t: 0 }; }); }

const BGRID = new Grid(25);
const PGRID = new Grid(25);
const segDist = (x, z, s) => { const ex = s[2] - s[0], ez = s[3] - s[1], t = clamp(((x - s[0]) * ex + (z - s[1]) * ez) / (ex * ex + ez * ez || 1), 0, 1); return Math.hypot(x - s[0] - ex * t, z - s[1] - ez * t); };
function collisionGrids() {
  const probe = new Grid(10);
  WSEG.forEach((w, i) => { if (w[4] < 1.0 && w[5] > 2.2) probe.add(i, [Math.min(w[0], w[2]) - 2, Math.min(w[1], w[3]) - 2, Math.max(w[0], w[2]) + 2, Math.max(w[1], w[3]) + 2]); });
  // a building gets its mapped footprint as walls only when hardly any tall drawn wall lies inside or along it
  let backstops = 0;
  for (const b of BLD) {
    if (b.cls.special === 'station') continue;
    for (const q of groundFootprints(b)) {
      const bb = pBox(q), seen = new Set(); let per = 0, got = 0;
      for (let i = 0; i < q.length; i++) { const a = q[i], c = q[(i + 1) % q.length]; per += Math.hypot(c[0] - a[0], c[1] - a[1]); }
      for (let ci = Math.floor((bb[0] - 2) / 10); ci <= Math.floor((bb[2] + 2) / 10); ci++) for (let cj = Math.floor((bb[1] - 2) / 10); cj <= Math.floor((bb[3] + 2) / 10); cj++) {
        for (const k of probe.m.get(probe.k(ci, cj)) || []) {
          if (seen.has(k)) continue; seen.add(k);
          const w = WSEG[k], mx = (w[0] + w[2]) / 2, mz = (w[1] + w[3]) / 2;
          if (pip(mx, mz, q) || nearestOnPoly(mx, mz, q)[0] < 1.5) got += Math.hypot(w[2] - w[0], w[3] - w[1]);
        }
      }
      if (got < per * 0.4) { backstops++; for (let i = 0; i < q.length; i++) { const a = q[i], c = q[(i + 1) % q.length]; recWall(a[0], a[1], c[0], c[1], 0, Math.max(2, b.h)); } }
    }
  }
  WGRID = new Grid(10); CGRID = new Grid(20);
  WSEG.forEach((w, i) => WGRID.add(i, [Math.min(w[0], w[2]) - 1.1, Math.min(w[1], w[3]) - 1.1, Math.max(w[0], w[2]) + 1.1, Math.max(w[1], w[3]) + 1.1]));
  WCYL.forEach((c, i) => WGRID.add(~i, [c[0] - c[2] - 1.1, c[1] - c[2] - 1.1, c[0] + c[2] + 1.1, c[1] + c[2] + 1.1]));
  WCAPS.forEach((c, i) => { c.bb = pBox(c.p); CGRID.add(i, c.bb); });
  COLLISION_INFO = { walls: WSEG.length, caps: WCAPS.length, posts: WCYL.length, backstops };
}
let COLLISION_INFO = null;
// Building picks (crosshair aim, hover, click, spawn checks) used to raycast every merged building mesh, ~600k
// triangles, on the CPU: about 45 ms per ray on a desktop and several times that on a phone, ten times a second while
// exploring. An xz grid over the triangles lets a ray test only the cells it crosses, nearest cell first.
// The merged meshes are indexed (triangle i is owner[i]), sit untransformed in the scene and never move.
const PICK_CELL = 16;
let PICK_IDX = null;
function pickIndex() {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  const pos = PICKABLE.map((m) => m.geometry.attributes.position.array), ix = PICKABLE.map((m) => m.geometry.index.array);
  for (const P of pos) for (let i = 0; i < P.length; i += 3) { const x = P[i], z = P[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const nx = Math.floor((x1 - x0) / PICK_CELL) + 1, nz = Math.floor((z1 - z0) / PICK_CELL) + 1;
  const start = new Int32Array(nx * nz + 1);
  let mesh = null, tri = null;
  for (let pass = 0; pass < 2; pass++) {
    const fill = pass ? start.slice() : null;
    pos.forEach((P, m) => {
      const X = ix[m];
      for (let f = 0; f < X.length / 3; f++) {
        const a = X[f * 3] * 3, b = X[f * 3 + 1] * 3, c = X[f * 3 + 2] * 3;
        const i0 = Math.floor((Math.min(P[a], P[b], P[c]) - x0) / PICK_CELL), i1 = Math.floor((Math.max(P[a], P[b], P[c]) - x0) / PICK_CELL);
        const j0 = Math.floor((Math.min(P[a + 2], P[b + 2], P[c + 2]) - z0) / PICK_CELL), j1 = Math.floor((Math.max(P[a + 2], P[b + 2], P[c + 2]) - z0) / PICK_CELL);
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const c = j * nx + i;
          if (pass) { const k = fill[c]++; mesh[k] = m; tri[k] = f; } else start[c + 1]++;
        }
      }
    });
    if (!pass) { for (let c = 0; c < nx * nz; c++) start[c + 1] += start[c]; mesh = new Uint16Array(start[nx * nz]); tri = new Int32Array(start[nx * nz]); }
  }
  PICK_IDX = { x0, z0, nx, nz, start, mesh, tri, pos, ix, q: 0, stamp: ix.map((X) => new Uint32Array(X.length / 3)),
    side: PICKABLE.map((m) => (m.material.side === THREE.DoubleSide ? 2 : m.material.side === THREE.BackSide ? 1 : 0)) };
}
// Nearest building hit along a ray, shaped like a Raycaster hit ({ distance, point, object, faceIndex }), or null.
function pickRay(r, far = Infinity) {
  if (!PICK_IDX) pickIndex();
  const I = PICK_IDX, C = PICK_CELL, ox = r.origin.x, oy = r.origin.y, oz = r.origin.z;
  const L = Math.hypot(r.direction.x, r.direction.y, r.direction.z) || 1, dx = r.direction.x / L, dy = r.direction.y / L, dz = r.direction.z / L;
  const X1 = I.x0 + I.nx * C, Z1 = I.z0 + I.nz * C, flatX = Math.abs(dx) < 1e-12, flatZ = Math.abs(dz) < 1e-12;
  let t0 = 0, t1 = far;
  if (flatX) { if (ox < I.x0 || ox >= X1) return null; } else { const a = (I.x0 - ox) / dx, b = (X1 - ox) / dx; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); }
  if (flatZ) { if (oz < I.z0 || oz >= Z1) return null; } else { const a = (I.z0 - oz) / dz, b = (Z1 - oz) / dz; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); }
  if (t0 > t1) return null;
  let i = clamp(Math.floor((ox + dx * t0 - I.x0) / C), 0, I.nx - 1), j = clamp(Math.floor((oz + dz * t0 - I.z0) / C), 0, I.nz - 1);
  const si = dx > 0 ? 1 : -1, sj = dz > 0 ? 1 : -1, di = flatX ? Infinity : C / Math.abs(dx), dj = flatZ ? Infinity : C / Math.abs(dz);
  let ti = flatX ? Infinity : (I.x0 + (i + (dx > 0 ? 1 : 0)) * C - ox) / dx, tj = flatZ ? Infinity : (I.z0 + (j + (dz > 0 ? 1 : 0)) * C - oz) / dz;
  const q = ++I.q;
  let bt = far, bm = -1, bf = -1;
  for (;;) {
    const exit = Math.min(ti, tj, t1), c = j * I.nx + i;
    for (let k = I.start[c], e = I.start[c + 1]; k < e; k++) {
      const m = I.mesh[k], f = I.tri[k], S = I.stamp[m];
      if (S[f] === q) continue; S[f] = q;
      // Möller–Trumbore; det > 0 means the ray meets the front face
      const P = I.pos[m], X = I.ix[m], a = X[f * 3] * 3, b = X[f * 3 + 1] * 3, c2 = X[f * 3 + 2] * 3, ax = P[a], ay = P[a + 1], az = P[a + 2];
      const e1x = P[b] - ax, e1y = P[b + 1] - ay, e1z = P[b + 2] - az, e2x = P[c2] - ax, e2y = P[c2 + 1] - ay, e2z = P[c2 + 2] - az;
      const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz, sd = I.side[m];
      if (sd === 0 ? det <= 1e-12 : sd === 1 ? det >= -1e-12 : Math.abs(det) <= 1e-12) continue;
      const inv = 1 / det, sx = ox - ax, sy = oy - ay, sz = oz - az, u = (sx * px + sy * py + sz * pz) * inv;
      if (u < 0 || u > 1) continue;
      const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (dx * qx + dy * qy + dz * qz) * inv;
      if (v < 0 || u + v > 1) continue;
      const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
      if (t >= 0 && t < bt) { bt = t; bm = m; bf = f; }
    }
    if ((bm >= 0 && bt <= exit) || exit >= t1) break;
    if (ti < tj) { i += si; ti += di; if (i < 0 || i >= I.nx) break; } else { j += sj; tj += dj; if (j < 0 || j >= I.nz) break; }
  }
  return bm < 0 ? null : { distance: bt, point: new THREE.Vector3(ox + dx * bt, oy + dy * bt, oz + dz * bt), object: PICKABLE[bm], faceIndex: bf };
}
function initGrid() {
  BLD.forEach((b, i) => BGRID.add(i, b.bb));
  collisionGrids();
  pickIndex();
  rebuildPropGrid();
}
function rebuildPropGrid() {
  PGRID.m.clear();
  PROPS.forEach((q,i)=>{q.bb=pBox(q.p);q.skip=q.bikeIndex==null&&groundAt(...q.c)>.02;if(!q.skip&&q.inst!==false)PGRID.add(i,q.bb);});
}
function camFloor(x, z) {
  let top = groundAt(x, z);
  for (const [ox, oz] of [[0, 0], [2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]]) {
    const px = x + ox, pz = z + oz;
    for (const k of BGRID.at(px, pz)) { const b = BLD[k]; if (b.h > top && px >= b.bb[0] && px <= b.bb[2] && pz >= b.bb[1] && pz <= b.bb[3]) top = Math.max(top,buildingTopAt(b,px,pz,pip)); }
  }
  return top + 1.8;
}
// ---------- free exploration (first person) ----------
// An FPS controller: pointer-lock mouse look, Quake/Source-style ground friction and acceleration, jump with
// coyote time and input buffering, crouch, sprint, stepping onto low props, head bob, landing dip, sprint FOV
// kick and synthesized footsteps. Touch gets a floating stick on the left and look-drag on the right.
const WALK = {
  x: 0, z: 0, y: 0, vx: 0, vz: 0, vy: 0, yaw: 0, pitch: 0, ground: true, air: 0, jumpBuf: 0, crouch: 0, crouchOn: false,
  keys: new Set(), pad: { x: 0, y: 0 }, padRun: false, fov: 72, zoom: 0, zoomOn: false, trans: null, faceYaw: null,
  ph: 0, bobA: 0, stepY: 0, land: 0, landV: 0, roll: 0, kick: 0, sprint: false,
  locked: false, unlockT: 0, inspect: false, menu: false, noLock: TOUCH || !('requestPointerLock' in HTMLElement.prototype),
  sound: !TOUCH, sens: 0.0022, aim: null, aimOwn: -1, aimT: 0,
};
const WALK_R = 0.38, EYE = 1.65, EYE_LOW = 1.05, STEP_UP = 0.5, WALK_FOV = 72;
const MOVE = { run: 4.8, sprint: 8, crouch: 2.2, accel: 11, air: 1.8, friction: 7.5, stop: 2.2, gravity: 19, jump: 5.4 };
// Walls around (x, z) for a walker whose feet are at height `feet`: buildings always, props only when taller than a step.
function walkPolys(x, z, feet = groundAt(x, z)) {
  const out = [];
  for (const k of PGRID.at(x, z)) {
    const q = PROPS[k];
    if (!q.inst || q.top <= feet + STEP_UP || (q.base??0)>feet+1.7 || x < q.bb[0] - 2 || x > q.bb[2] + 2 || z < q.bb[1] - 2 || z > q.bb[3] + 2) continue;
    out.push(q.p);
  }
  return out;
}
function nearestOnPoly(x, z, q) {
  let md = Infinity, mx = 0, mz = 0;
  for (let i = 0; i < q.length; i++) {
    const a = q[i], e = q[(i + 1) % q.length], ex = e[0] - a[0], ez = e[1] - a[1];
    const t = clamp(((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1), 0, 1), px = a[0] + ex * t, pz = a[1] + ez * t, d = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (d < md) { md = d; mx = px; mz = pz; }
  }
  return [Math.hypot(x - mx, z - mz), mx, mz];
}
let TGRID = null;
// Collision radius of a tree: its trunk, or for a bush the dense middle of its crown.
const trunkR = (t) => t.type === 'shrub' ? SPECIES.shrub.rx * t.s * 0.5 : SPECIES[t.type].tr * t.s;
function trunkGrid() {
  TGRID = new Grid(10);
  TREES.forEach((t, i) => { const r = trunkR(t), e = r + WALK_R + 0.4; if (r > 0.05) TGRID.add(i, [t.x - e, t.z - e, t.x + e, t.z + e]); });
  LAMP_POS.forEach(([x, z], i) => { const e = 0.12 + WALK_R + 0.4; TGRID.add(~i, [x - e, z - e, x + e, z + e]); });
}
// Push a walker circle out of every wall and trunk it overlaps; moving into one therefore slides along it.
function walkResolve(x, z, feet, RR = WALK_R) {
  if (!TGRID) trunkGrid();
  for (let it = 0; it < 3; it++) {
    let moved = false;
    for (const k of TGRID.at(x, z)) {
      let cx, cz, R;
      if (k < 0) { [cx, cz] = LAMP_POS[~k]; R = 0.12 + RR; }
      else { const t = TREES[k]; if (t.type === 'shrub' && feet != null && feet > 0.8 * t.s) continue; cx = t.x; cz = t.z; R = trunkR(t) + RR + (t.type === 'shrub' ? 0 : 0.12); }
      const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz);
      if (d >= R) continue;
      const a = d > 1e-4 ? 1 / d : 0; x = cx + (a ? dx * a : 1) * (R + 0.01); z = cz + dz * a * (R + 0.01); moved = true;
    }
    if (PED_GRID && PEOPLE) for (const i of PED_GRID.at(x, z)) {
      const pd = PEOPLE.list[i], R = 0.28 + RR;
      if (feet != null && feet > (pd.cy || 0) + 1.4) continue;
      const dx = x - pd.cx, dz = z - pd.cz, d = Math.hypot(dx, dz);
      if (d >= R) continue;
      const a = d > 1e-4 ? 1 / d : 0; x = pd.cx + (a ? dx * a : 1) * (R + 0.01); z = pd.cz + dz * a * (R + 0.01); moved = true;
    }
    // parked cars are solid boxes (4.6 x 1.8 m) for walkers and for the car being driven
    if (CARS) for (let k = 0; k < CARS.parkedM.length; k++) {
      if (k === CARS.taken) continue;
      const e = CARS.parkedM[k].elements, cx = e[12], cz = e[14];
      if (Math.abs(x - cx) > 3.6 || Math.abs(z - cz) > 3.6) continue;
      const ca = e[0], sa = e[2], dx = x - cx, dz = z - cz, hx = 2.3 + RR, hz = 0.92 + RR;
      let lx = dx * ca + dz * sa, lz = -dx * sa + dz * ca;
      if (Math.abs(lx) >= hx || Math.abs(lz) >= hz) continue;
      if (hx - Math.abs(lx) < hz - Math.abs(lz)) lx = (lx < 0 ? -1 : 1) * (hx + 0.01); else lz = (lz < 0 ? -1 : 1) * (hz + 0.01);
      x = cx + lx * ca - lz * sa; z = cz + lx * sa + lz * ca; moved = true;
    }
    if (WGRID) {
      const f0 = feet ?? groundAt(x, z), swimmer = WALK.swim && RR === WALK_R && f0 > -1.6;
      for (const k of WGRID.at(x, z)) {
        if (k >= 0) {
          const w = WSEG[k];
          if (w[4] > f0 + 1.7 || w[5] <= f0 + STEP_UP || (swimmer && w[5] < WATER_Y + 0.7)) continue;
          const ex = w[2] - w[0], ez = w[3] - w[1], L2 = ex * ex + ez * ez, t = clamp(((x - w[0]) * ex + (z - w[1]) * ez) / L2, 0, 1);
          const px = w[0] + ex * t, pz = w[1] + ez * t, dx = x - px, dz = z - pz, d = Math.hypot(dx, dz);
          if (d >= RR) continue;
          let nx, nz; if (d > 1e-5) { nx = dx / d; nz = dz / d; } else { const l = Math.sqrt(L2); nx = -ez / l; nz = ex / l; }
          x = px + nx * (RR + 0.01); z = pz + nz * (RR + 0.01); moved = true;
        } else {
          const c = WCYL[~k];
          if (c[3] > f0 + 1.7 || c[4] <= f0 + STEP_UP) continue;
          const dx = x - c[0], dz = z - c[1], d = Math.hypot(dx, dz), R2 = c[2] + RR;
          if (d >= R2) continue;
          const a = d > 1e-4 ? 1 / d : 0; x = c[0] + (a ? dx * a : 1) * (R2 + 0.01); z = c[1] + dz * a * (R2 + 0.01); moved = true;
        }
      }
    }
    for (const o of NET.others.values()) {
      if (o.m === 4) continue; // up on the coaster
      const dx = x - o.x, dz = z - o.z;
      if (Math.abs(dx) > 3.6 || Math.abs(dz) > 3.6) continue;
      if (o.m === 2) {
        const ca = Math.cos(o.a), sa = Math.sin(o.a), hx = 2.3 + RR, hz = 0.92 + RR;
        let lx = dx * ca + dz * sa, lz = -dx * sa + dz * ca;
        if (Math.abs(lx) >= hx || Math.abs(lz) >= hz) continue;
        if (hx - Math.abs(lx) < hz - Math.abs(lz)) lx = (lx < 0 ? -1 : 1) * (hx + 0.01); else lz = (lz < 0 ? -1 : 1) * (hz + 0.01);
        x = o.x + lx * ca - lz * sa; z = o.z + lx * sa + lz * ca; moved = true;
      } else {
        const R2 = (o.m === 3 ? 0.55 : 0.3) + RR, d = Math.hypot(dx, dz);
        if (d >= R2) continue;
        const a = d > 1e-4 ? 1 / d : 0; x = o.x + (a ? dx * a : 1) * (R2 + 0.01); z = o.z + dz * a * (R2 + 0.01); moved = true;
      }
    }
    // cars moving on the roads are solid too
    if (CARS && CARS.live) for (const [cx, cz, ca, sa] of CARS.live) {
      if (Math.abs(x - cx) > 3.6 || Math.abs(z - cz) > 3.6) continue;
      const dx = x - cx, dz = z - cz, hx = 2.3 + RR, hz = 0.92 + RR;
      let lx = dx * ca + dz * sa, lz = -dx * sa + dz * ca;
      if (Math.abs(lx) >= hx || Math.abs(lz) >= hz) continue;
      if (hx - Math.abs(lx) < hz - Math.abs(lz)) lx = (lx < 0 ? -1 : 1) * (hx + 0.01); else lz = (lz < 0 ? -1 : 1) * (hz + 0.01);
      x = cx + lx * ca - lz * sa; z = cz + lx * sa + lz * ca; moved = true;
    }
    for (const q of walkPolys(x, z, feet)) {
      const [d, mx, mz] = nearestOnPoly(x, z, q), inside = pip(x, z, q);
      if (!inside && d >= RR) continue;
      let nx = x - mx, nz = z - mz; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
      if (inside) { nx = -nx; nz = -nz; }
      x = mx + nx * (RR + 0.01); z = mz + nz * (RR + 0.01); moved = true;
    }
    if (!moved) break;
  }
  return [x, z];
}
const onBridge = (x, z) => Boolean(bridgeAt(x, z));
const inRegion = (x, z) => x > REG.x0 + 5 && x < REG.x1 - 5 && z > REG.z0 + 5 && z < REG.z1 - 5;
const walkable = (x, z) => inRegion(x, z) && (!inWater(x, z) || onBridge(x, z));
// Lakes are 3.4 m deep below a surface at WATER_Y; in winter they are frozen and carry the walker on the ice.
const WATER_Y = 0.32, LAKE_BED = -3.4;
const frozen = () => Boolean(ICE && ICE.visible);
const isWet = (x, z) => inWater(x, z) && !onBridge(x, z) && !frozen();
// A swimmer can climb out onto the bank only from near the surface, not from the lake bed.
const canStand = (x, z) => inRegion(x, z) && (isWet(x, z) || !WALK.swim || WALK.y > -1.7);
function walkMove(dx, dz) {
  const f = WALK.y;
  let [nx, nz] = walkResolve(WALK.x + dx, WALK.z + dz, f);
  if (!canStand(nx, nz)) {
    const ax = walkResolve(WALK.x + dx, WALK.z, f), az = walkResolve(WALK.x, WALK.z + dz, f);
    if (Math.abs(dx) > 1e-4 && canStand(ax[0], ax[1])) [nx, nz] = ax;
    else if (Math.abs(dz) > 1e-4 && canStand(az[0], az[1])) [nx, nz] = az;
    else return;
  }
  if (throughWall(WALK.x, WALK.z, nx, nz, f)) return;
  WALK.x = nx; WALK.z = nz;
}
// Between a wall and a pillar closer than a walker is wide, one pushes the walker through the other.
function throughWall(x0, z0, x1, z1, f) {
  if (!WGRID || Math.hypot(x1 - x0, z1 - z0) < 1e-6) return false;
  const swimmer = WALK.swim && f > -1.6;
  for (const k of WGRID.at(x1, z1)) {
    if (k < 0) continue;
    const w = WSEG[k]; if (w[4] > f + 1.7 || w[5] <= f + STEP_UP || (swimmer && w[5] < WATER_Y + 0.7)) continue;
    const ex = w[2] - w[0], ez = w[3] - w[1], a = (x0 - w[0]) * ez - (z0 - w[1]) * ex, b = (x1 - w[0]) * ez - (z1 - w[1]) * ex;
    if (a * b >= 0) continue;
    const t = a / (a - b), s = ((x0 + (x1 - x0) * t - w[0]) * ex + (z0 + (z1 - z0) * t - w[1]) * ez) / (ex * ex + ez * ez);
    if (s >= 0 && s <= 1) return true;
  }
  return false;
}
// Highest surface under the walker it can stand on: terrain, bridges, steps, or a prop no taller than a step above the feet.
function floorAt(x, z, feet) {
  if (inWater(x, z) && !onBridge(x, z)) return frozen() ? 0.36 : LAKE_BED;
  let y = groundAt(x, z);
  const r = WALK_R * 0.6;
  for (const [ox, oz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) {
    const px = x + ox, pz = z + oz;
    if (CGRID) for (const k of CGRID.at(px, pz)) {
      const c = WCAPS[k];
      if (c.y > y && c.y <= feet + STEP_UP && px >= c.bb[0] && px <= c.bb[2] && pz >= c.bb[1] && pz <= c.bb[3] && pip(px, pz, c.p) && !c.h.some((hq) => pip(px, pz, hq))) y = c.y;
    }
    for (const k of PGRID.at(px, pz)) {
      const q = PROPS[k];
      if (q.inst && q.top > y && q.top <= feet + STEP_UP && px >= q.bb[0] && px <= q.bb[2] && pz >= q.bb[1] && pz <= q.bb[3] && pip(px, pz, q.p)) y = q.top;
    }
  }
  return y;
}
function walkSpot(x, z) {
  for (let r = 0; r < 200; r += 2) {
    const n = r ? Math.ceil(r * 1.2) : 1;
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, [qx, qz] = walkResolve(px, pz);
      if (Math.hypot(qx - px, qz - pz) < 0.05 && walkable(px, pz) && !pip(px, pz, ACTIVITY_CENTER.fence) && !camBlocked(px, groundAt(px, pz) + 1.0, pz)) return [px, pz];
    }
  }
  return [x, z];
}
const walkForward = () => [-Math.sin(WALK.yaw), -Math.cos(WALK.yaw)];
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
function enterWalk(x, z, yaw, o = {}) {
  exitCoaster();
  if(DRIVE.on)exitCar();
  if(RIDE.on)exitBike();
  [x, z] = walkSpot(x, z);
  const from = camera.position.clone(), q0 = camera.quaternion.clone(), fov0 = camera.fov, y = groundAt(x, z);
  Object.assign(WALK, { x, z, y, yaw, pitch: o.pitch ?? -0.04, vx: 0, vz: 0, vy: 0, ground: true, air: 0, jumpBuf: 0, faceYaw: null, stepY: 0, land: 0, landV: 0, roll: 0, swim: false });
  const q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(WALK.pitch, yaw, 0, 'YXZ'));
  WALK.trans = o.instant || REDUCED_MOTION.matches ? null : { t: 0, dur: o.dur || 1.5, p0: from, q0, q1, fov0, lift: Math.min(90, from.distanceTo(new THREE.Vector3(x, y + EYE, z)) * 0.25) };
  LOCK_EL.focus({preventScroll:true});
}
// Drop the walker where the view was centred, stepping back toward the camera until the way ahead is open.
function walkEntry() {
  const t = controls.target, d = new THREE.Vector3(); camera.getWorldDirection(d);
  let dx = d.x, dz = d.z, l = Math.hypot(dx, dz);
  if (l < 0.12) { dx = 0; dz = -1; l = 1; }
  dx /= l; dz /= l;
  const yaw = Math.atan2(-dx, -dz);
  const open = (x, z) => {
    for (let s = 0; s <= 14; s += 2) {
      const px = x + dx * s, pz = z + dz * s, [qx, qz] = walkResolve(px, pz);
      if (Math.hypot(qx - px, qz - pz) > 0.05 || !walkable(px, pz)) return false;
    }
    return true;
  };
  for (let back = 0; back <= 180; back += 4) { const x = t.x - dx * back, z = t.z - dz * back; if (open(x, z)) return { x, z, yaw }; }
  return { x: t.x, z: t.z, yaw };
}
// Distance from (x, z) to the nearest building wall within `r` metres (r when none is that close).
function wallGap(x, z, r = 20) {
  let m = r;
  for (const b of BLD) {
    if (b.cls.special === 'station' || x < b.bb[0] - r || x > b.bb[2] + r || z < b.bb[1] - r || z > b.bb[3] + r) continue;
    const ps = b.extra?.special === 'xueyuan' ? XY_PODS.map((q) => q.p).concat(XY_LINKS) : groundFootprints(b);
    for (const q of ps) { if (pip(x, z, q)) return 0; m = Math.min(m, nearestOnPoly(x, z, q)[0]); }
  }
  return m;
}
// Eye-level rays against the static scene (instanced trees, bikes and lamps ignored): the building ahead must not be
// much closer than planned, and nothing may crowd the walker from the sides or behind.
const SIGHT_RAY = new THREE.Raycaster();
// No trunk, bush or lamp post right in the face, and none within the first metres of the view.
function openAround(x, z, fx, fz) {
  if (!TGRID) trunkGrid();
  const seen = new Set();
  for (let s = 0; s <= 9; s += 1.5) for (const k of TGRID.at(x + fx * s, z + fz * s)) {
    if (seen.has(k)) continue; seen.add(k);
    let cx, cz, r;
    if (k < 0) { [cx, cz] = LAMP_POS[~k]; r = 0.15; } else { const t = TREES[k]; cx = t.x; cz = t.z; r = t.type === 'shrub' ? SPECIES.shrub.rx * t.s : trunkR(t); }
    const dx = cx - x, dz = cz - z, along = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
    if (Math.hypot(dx, dz) < r + 2.2) return false;
    if (along > 0 && along < 9 && side < r + 1.4) return false;
  }
  return true;
}
// Buildings come from the pick index; the few other plain meshes (ground, bridges, signs) go through the raycaster.
// Instanced meshes are left out up front: they never count, and three.js tests every instance of them.
function sightHit(far, rest) {
  SIGHT_RAY.far = far;
  const b = pickRay(SIGHT_RAY.ray, far);
  const h = SIGHT_RAY.intersectObjects(rest, false).find((q) => q.object.visible && q.object.layers.test(camera.layers));
  return h && (!b || h.distance < b.distance) ? h : b;
}
function sightOK(x, z, fx, fz, dist) {
  const rest = []; scene.traverse((q) => { if (q.isMesh && !q.isInstancedMesh && !q.userData.owner) rest.push(q); });
  const o = new THREE.Vector3(x, groundAt(x, z) + EYE, z), hitAt = (dx, dz, far) => {
    SIGHT_RAY.set(o, new THREE.Vector3(dx, 0, dz));
    const h = sightHit(far, rest);
    return h ? h.distance : far;
  };
  // open sky overhead: seen from above, the first solid surface must be the ground, not a roof the walker would stand under
  SIGHT_RAY.set(new THREE.Vector3(x, 150, z), new THREE.Vector3(0, -1, 0)); SIGHT_RAY.far = 160;
  for (const [ox, oz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
    SIGHT_RAY.ray.origin.set(x + ox, 150, z + oz);
    const top = sightHit(160, rest);
    if (top && top.point.y > groundAt(x + ox, z + oz) + 1.2) return false;
  }
  if (hitAt(fx, fz, dist) < Math.min(dist * 0.6, dist - 6)) return false;
  for (const [dx, dz, need] of [[fz, -fx, 3], [-fz, fx, 3], [-fx, -fz, 2.5], [(fx + fz) * 0.707, (fz - fx) * 0.707, 3], [(fx - fz) * 0.707, (fz + fx) * 0.707, 3]]) if (hitAt(dx, dz, need) < need) return false;
  return true;
}
// Where to stand to look at a place: in front of its main face, backed off until the wall is comfortably far away
// and nothing (wall, bush, post, water) is in the way of the first steps.
function placeFront(p) {
  if (p.viewFrom) { const [x,z]=walkSpot(...p.viewFrom),[tx,tz]=p.viewTarget||[p.x,p.z]; return { x,z,yaw:Math.atan2(x-tx,z-tz) }; }
  let x, z, nx, nz;
  const e = p.bld ? edgeFacing(BLD[p.bld[0]].p, BLD[p.bld[0]].c[0] - 100, BLD[p.bld[0]].c[1] + 100, 6) : null;
  if (e) { x = e.mx; z = e.mz; nx = e.nx; nz = e.nz; }
  else { const dx = WALK.x - p.x, dz = WALK.z - p.z, l = Math.hypot(dx, dz) || 1; x = p.x; z = p.z; nx = dx / l; nz = dz / l; }
  const yaw = Math.atan2(nx, nz), h = p.bld ? Math.max(...p.bld.map((i) => BLD[i].h)) : 10, want = clamp(h * 0.7, 12, 30);
  const clear = (px, pz) => { const [qx, qz] = walkResolve(px, pz); return Math.hypot(qx - px, qz - pz) < 0.05 && walkable(px, pz); };
  // straight out from the face first, then swinging round to either side, always looking back at the face
  for (const da of [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05]) {
    const c = Math.cos(da), sn = Math.sin(da), ux = nx * c - nz * sn, uz = nx * sn + nz * c;
    for (let s = Math.max(10, want * (da ? 0.8 : 1)); s <= 70; s += 2) {
      const px = x + ux * s, pz = z + uz * s;
      if (clear(px, pz) && wallGap(px, pz, 8) >= 8 && openAround(px, pz, -ux, -uz) && sightOK(px, pz, -ux, -uz, s)) return { x: px, z: pz, yaw: Math.atan2(ux, uz) };
    }
  }
  // boxed in on that side (a courtyard or forecourt): circle the place itself and take the first open spot facing it
  const cx = p.bld ? BLD[p.bld[0]].c[0] : p.x, cz = p.bld ? BLD[p.bld[0]].c[1] : p.z;
  for (let r = 24; r <= 110; r += 6) for (let i = 0; i < 24; i++) {
    const a = Math.atan2(nz, nx) + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 12, ux = Math.cos(a), uz = Math.sin(a), px = cx + ux * r, pz = cz + uz * r;
    if (clear(px, pz) && wallGap(px, pz, 8) >= 8 && openAround(px, pz, -ux, -uz) && sightOK(px, pz, -ux, -uz, r)) return { x: px, z: pz, yaw: Math.atan2(ux, uz) };
  }
  return { x: x + nx * want, z: z + nz * want, yaw };
}
function walkToPlace(p) {
  if (DRIVE.on) exitCar();
  if (RIDE.on) exitBike();
  const f = placeFront(p);
  enterWalk(f.x, f.z, f.yaw, { dur: Math.hypot(f.x - WALK.x, f.z - WALK.z) > 220 ? 1.8 : 1.1 });
}
// One fixed physics step: friction, acceleration toward the wished velocity, sliding collision, then gravity and floors.
function walkStep(h, wx, wz, wish) {
  const W = WALK;
  if (W.swim) {
    const k = Math.exp(-2.4 * h); W.vx *= k; W.vz *= k;
    if (wish > 0) { const add = wish - (W.vx * wx + W.vz * wz); if (add > 0) { const a = Math.min(5 * wish * h, add); W.vx += wx * a; W.vz += wz * a; } }
    if (W.vx || W.vz) walkMove(W.vx * h, W.vz * h);
    if (!isWet(W.x, W.z)) {
      // reached the bank: climb out onto it
      const fl = floorAt(W.x, W.z, W.y + 2.5); W.stepY -= fl - W.y; W.y = fl; W.vy = 0; W.swim = false; W.ground = true; W.air = 0;
      walkSound('stroke', 0.8); return;
    }
    const floatY = WATER_Y + 0.28 - EYE, dive = W.keys.has('KeyC') || W.crouchOn;
    if (W.jumpBuf > 0) { W.vy = Math.max(W.vy, 2.4); W.jumpBuf = 0; walkSound('stroke', 0.7); }
    if (dive) W.vy += (-1.7 - W.vy) * Math.min(1, h * 2.5);
    else W.vy += ((floatY - W.y) * 5 - W.vy * 2.6) * h;
    W.y += W.vy * h;
    if (W.y < LAKE_BED) { W.y = LAKE_BED; W.vy = Math.max(0, W.vy); }
    if (W.y > floatY + 0.6) W.vy -= MOVE.gravity * h;
    return;
  }
  if (W.ground) {
    const sp = Math.hypot(W.vx, W.vz);
    if (sp > 1e-3) { const k = Math.max(0, sp - Math.max(sp, MOVE.stop) * MOVE.friction * h) / sp; W.vx *= k; W.vz *= k; }
  }
  if (wish > 0) {
    const add = wish - (W.vx * wx + W.vz * wz);
    if (add > 0) { const a = Math.min((W.ground ? MOVE.accel : MOVE.air) * wish * h, add); W.vx += wx * a; W.vz += wz * a; }
  }
  if (W.vx || W.vz) {
    const px = W.x, pz = W.z;
    walkMove(W.vx * h, W.vz * h);
    // Keep only the velocity that actually moved the walker, so pushing into a wall never banks speed.
    const mx = (W.x - px) / h, mz = (W.z - pz) / h;
    if (Math.hypot(mx, mz) < Math.hypot(W.vx, W.vz) - 0.01) { W.vx = mx; W.vz = mz; }
  }
  W.jumpBuf = Math.max(0, W.jumpBuf - h);
  if (W.ground) {
    const fl = floorAt(W.x, W.z, W.y);
    if (fl < W.y - 0.36) { W.ground = false; W.air = 0; W.vy = 0; }
    else { W.stepY -= fl - W.y; W.y = fl; }
  } else W.air += h;
  if (W.jumpBuf > 0 && (W.ground || (W.air < 0.12 && W.vy <= 0))) {
    W.vy = MOVE.jump * (W.crouch > 0.5 ? 0.85 : 1); W.ground = false; W.air = 0.2; W.jumpBuf = 0;
    walkSound('jump');
  }
  if (!W.ground) {
    W.vy -= MOVE.gravity * h; W.y += W.vy * h;
    if (isWet(W.x, W.z) && W.y < WATER_Y - 0.25) { W.swim = true; W.ground = false; walkSound('splash', clamp(-W.vy / 6, 0.35, 1)); W.vy *= 0.35; return; }
    const fl = floorAt(W.x, W.z, W.y);
    if (W.y <= fl && W.vy <= 0) {
      const hit = -W.vy; W.y = fl; W.vy = 0; W.ground = true; W.air = 0;
      if (hit > 2.2) { W.landV -= Math.min(1.6, hit * 0.16); walkSound('land', Math.min(1, hit / 8)); }
    }
  }
}
function walkMotionPaused() {
  return WALK.menu || (!TOUCH && !WALK.locked && !WALK.noLock && !WALK.trans);
}
function updateWalk(dt) {
  if (walkMotionPaused()) return;
  if (COAST.on) { updateCoasterRide(dt); return; }
  if (DRIVE.on) { updateDrive(dt); return; }
  if (RIDE.on) { updateRide(dt); return; }
  const W = WALK, k = W.keys, live = TOUCH || W.locked || W.noLock;
  let f = 0, s = 0;
  if (live) {
    f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - W.pad.y;
    s = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) + W.pad.x;
  }
  const padMag = Math.min(1, Math.hypot(W.pad.x, W.pad.y)), mag = Math.min(1, Math.hypot(f, s));
  const crouch = live && (k.has('KeyC') || W.crouchOn);
  W.crouch += ((crouch ? 1 : 0) - W.crouch) * Math.min(1, dt * 10);
  W.sprint = live && !crouch && f > 0.3 && (k.has('ShiftLeft') || k.has('ShiftRight') || W.padRun);
  const [fx, fz] = walkForward(), rx = -fz, rz = fx;
  let wish = 0, wx = 0, wz = 0;
  if (mag > 0.05 && !W.trans) {
    const l = Math.hypot(f, s);
    wx = (fx * f + rx * s) / l; wz = (fz * f + rz * s) / l;
    wish = (W.swim ? (W.sprint ? 3.2 : 1.9) : W.sprint ? MOVE.sprint : crouch ? MOVE.crouch : MOVE.run) * (padMag > 0 && !W.sprint ? Math.min(1, padMag / 0.85) : 1);
  }
  const h = Math.min(dt, 0.05), n = Math.max(1, Math.ceil(h * 120));
  for (let i = 0; i < n; i++) walkStep(h / n, wx, wz, wish);
  if (W.faceYaw != null) {
    const d = angDiff(W.faceYaw, W.yaw);
    W.yaw += d * Math.min(1, dt * 3.5); if (Math.abs(d) < 0.01) W.faceYaw = null;
  }
  // camera feel: smoothed steps, landing spring, footstep-locked bob, strafe lean, sprint FOV kick, right-button zoom
  const still = REDUCED_MOTION.matches, e1 = Math.min(dt, 0.05);
  W.stepY *= Math.exp(-dt * 14);
  W.landV += (-90 * W.land - 13 * W.landV) * e1; W.land += W.landV * e1;
  const sp = W.ground ? Math.hypot(W.vx, W.vz) : 0, before = Math.floor(W.ph / Math.PI);
  W.ph += sp * dt / (0.62 + sp * 0.05) * Math.PI;
  if (Math.floor(W.ph / Math.PI) !== before && sp > 1 && !W.swim) walkSound('step', Math.min(1, sp / 6));
  W.bobA += ((still ? 0 : Math.min(1, sp / 5)) - W.bobA) * Math.min(1, dt * 8);
  const bobY = -Math.cos(W.ph * 2) * 0.042 * W.bobA * (W.sprint ? 1.35 : 1), bobX = Math.sin(W.ph) * 0.032 * W.bobA;
  W.roll += ((still ? 0 : -s * 0.016 * Math.min(1, Math.hypot(W.vx, W.vz) / 3)) - W.roll) * Math.min(1, dt * 6);
  W.zoom += ((W.zoomOn && live ? 1 : 0) - W.zoom) * Math.min(1, dt * 12);
  W.kick += ((W.sprint && sp > 5 && !still ? 1 : 0) - W.kick) * Math.min(1, dt * 5);
  if (W.swim) {
    W.strokeT = (W.strokeT || 0) + dt * Math.min(1.5, Math.hypot(W.vx, W.vz));
    if (W.strokeT > 1.4) { W.strokeT = 0; walkSound('stroke', 0.5); }
  }
  const eyeH = W.swim ? EYE + Math.sin(performance.now() / 600) * 0.035 : EYE + (EYE_LOW - EYE) * W.crouch;
  const eye = new THREE.Vector3(W.x + rx * bobX, W.y + eyeH + W.stepY + W.land + bobY, W.z + rz * bobX);
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(W.pitch, W.yaw, W.roll + Math.sin(W.ph) * 0.004 * W.bobA, 'YXZ'));
  const fov = W.fov * (1 - 0.55 * W.zoom) + 7 * W.kick;
  if (W.trans) {
    const T = W.trans; T.t = Math.min(1, T.t + dt / T.dur); const e = ease(T.t);
    camera.position.lerpVectors(T.p0, eye, e); camera.position.y += Math.sin(Math.PI * e) * T.lift;
    camera.quaternion.slerpQuaternions(T.q0, q, e);
    camera.fov = T.fov0 + (fov - T.fov0) * e; camera.updateProjectionMatrix();
    if (T.t >= 1) W.trans = null;
  } else {
    camera.position.copy(eye); camera.quaternion.copy(q);
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 12); camera.updateProjectionMatrix(); }
  }
  controls.target.set(W.x + fx * 20, W.y + EYE, W.z + fz * 20);
  setUnderwater(W.swim && camera.position.y < WATER_Y - 0.04);
  W.aimT -= dt;
  if (W.aimT <= 0) { W.aimT = 0.1; walkAim(); }
}
// ---- underwater: lake bed, the surface seen from below, dense green fog and a tint ----
const UNDER = { on: false, bed: null, top: null };
function underFog() { scene.fog.color.set('#16413d'); scene.fog.density = 0.12; }
function setUnderwater(on) {
  if (UNDER.on === on) return;
  UNDER.on = on;
  if (on && !UNDER.bed && waterObj) {
    const bt = canvasTex(noiseCanvas(256, 8, 4, 515, 40, 150)); bt.repeat.set(1 / 6, 1 / 6);
    UNDER.bed = new THREE.Mesh(waterObj.geometry, new THREE.MeshStandardMaterial({ color: '#4a5a3c', map: bt, roughness: 1 }));
    UNDER.bed.rotation.x = -Math.PI / 2; UNDER.bed.position.y = LAKE_BED - 0.02;
    UNDER.top = new THREE.Mesh(waterObj.geometry, new THREE.MeshBasicMaterial({ color: '#79b3ad', side: THREE.BackSide, transparent: true, opacity: 0.88, fog: false }));
    UNDER.top.rotation.x = -Math.PI / 2; UNDER.top.position.y = WATER_Y - 0.002;
    scene.add(UNDER.bed, UNDER.top);
  }
  if (UNDER.bed) UNDER.bed.visible = UNDER.top.visible = on;
  if (on) underFog(); else applyTime();
  $('#app').classList.toggle('underwater', on);
}
// ======================= driving =======================
const DRIVE = { on: false, k: -1, x: 0, z: 0, a: 0, y: 0, v: 0, vx: 0, vz: 0, r: 0, steer: 0, spin: 0, pitch: 0, roll: 0, vlPrev: 0, shake: 0, camA: 0, cam: 'chase', camYaw: 0, camPitch: 0.2, lookT: 0, root: null, wheels: [], snd: null, near: -1, gas: false, brake: false };
const VEH_FOCUS = new THREE.Vector3();
function nearCar() {
  if (!CARS) return -1;
  const [fx, fz] = walkForward(); let best = -1, bd = 1e9;
  CARS.parkedM.forEach((m, k) => {
    const e = m.elements, dx = e[12] - WALK.x, dz = e[14] - WALK.z, d = Math.hypot(dx, dz);
    if (d < 4.2 && (d < 2.6 || (dx * fx + dz * fz) / d > 0.2) && d < bd) { bd = d; best = k; }
  });
  return best;
}
function driveMesh() {
  if (DRIVE.root) return DRIVE.root;
  const cg = carGeometry({ noWheels: true }), root = new THREE.Group();
  DRIVE.bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.55 });
  const body = new THREE.Mesh(cg.body, DRIVE.bodyMat), trim = new THREE.Mesh(cg.trim, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.35 }));
  body.castShadow = true; root.add(body, trim);
  const dash = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 1.4), new THREE.MeshStandardMaterial({ color: '#202225', roughness: 0.8 })); dash.position.set(0.62, 0.98, 0); root.add(dash);
  const sw = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.022, 6, 20), new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.6 }));
  sw.position.set(0.32, 1.08, -0.36); sw.rotation.y = Math.PI / 2; sw.rotation.x = 0.35; root.add(sw); DRIVE.sw = sw;
  for (const [x, z] of [[1.4, -0.8], [1.4, 0.8], [-1.4, -0.8], [-1.4, 0.8]]) {
    const w = new THREE.Mesh(cg.wheel, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.3 }));
    w.position.set(x, 0.33, z); w.rotation.order = 'YXZ'; w.castShadow = true; root.add(w); DRIVE.wheels.push(w);
  }
  root.visible = false; scene.add(root); DRIVE.root = root; return root;
}
function enterCar(k) {
  const m = CARS.parkedM[k], e = m.elements, root = driveMesh();
  Object.assign(DRIVE, { on: true, k, x: e[12], z: e[14], a: Math.atan2(e[2], e[0]), v: 0, vx: 0, vz: 0, r: 0, steer: 0, pitch: 0, roll: 0, vlPrev: 0, shake: 0, camYaw: 0, camPitch: 0.2, lookT: 0, gas: false, brake: false });
  DRIVE.camA = DRIVE.a; DRIVE.camW = DRIVE.a + Math.PI; DRIVE.cam = 'chase';
  DRIVE.y = groundAt(DRIVE.x, DRIVE.z);
  DRIVE.bodyMat.color.copy(CARS.carCols[CARS.movers.length + k]);
  CARS.taken = k; root.visible = true;
  root.position.set(DRIVE.x,DRIVE.y,DRIVE.z);root.rotation.set(0,-DRIVE.a,0,'YXZ');
  DRIVE.wheels.forEach(w=>w.rotation.y=0);if(DRIVE.sw)DRIVE.sw.rotation.z=0;
  VEH_FOCUS.set(DRIVE.x,DRIVE.y+1,DRIVE.z);
  WALK.vx = WALK.vz = WALK.vy = 0; WALK.trans = null; setUnderwater(false);
  driveSound(true); walkHud(); LOCK_EL.focus({preventScroll:true});
  toast(TOUCH ? '摇杆往哪推，车就往哪开 · 往回拉刹车倒车 · ^ 手刹' : 'W 油门 · S 刹车/倒车 · A/D 转向 · 空格手刹 · Shift 加速 · V 视角 · E 下车', 4200);
}
function exitCar() {
  if (!DRIVE.on) return;
  const D = DRIVE, c = Math.cos(D.a), sn = Math.sin(D.a);
  _e.set(0, -D.a, 0); _q.setFromEuler(_e);
  CARS.parkedM[D.k] = new THREE.Matrix4().compose(new THREE.Vector3(D.x, groundAt(D.x,D.z), D.z), _q.clone(), new THREE.Vector3(1, 1, 1));
  CARS.grid = null; CARS.taken = -1; D.on = false; D.root.visible = false; driveSound(false);
  // step out on the driver's (left) side, facing the way the car points
  const [px, pz] = walkSpot(D.x + sn * 2.1, D.z - c * 2.1);
  Object.assign(WALK, { x: px, z: pz, y: floorAt(px, pz, 5), yaw: Math.atan2(-c, -sn), pitch: -0.05, vx: 0, vz: 0, vy: 0, ground: true, swim: false });
  walkHud();
}
function driveSound(on) {
  if (!on) { if (DRIVE.snd) { try { DRIVE.snd.o.stop(); DRIVE.snd.o2.stop(); DRIVE.snd.sq.stop(); } catch (_) { } DRIVE.snd = null; } return; }
  walkAudioWake(); if (!WALK.sound || !AUD || DRIVE.snd) return;
  const C = AUD.C, o = C.createOscillator(), o2 = C.createOscillator(), f = C.createBiquadFilter(), g = C.createGain();
  o.type = 'sawtooth'; o2.type = 'square'; o2.detune.value = 7; f.type = 'lowpass'; f.frequency.value = 380; g.gain.value = 0.0;
  o.connect(f); o2.connect(f); f.connect(g); g.connect(AUD.out); o.start(); o2.start();
  const nb = C.createBuffer(1, C.sampleRate, C.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const sq = C.createBufferSource(), sf = C.createBiquadFilter(), sg = C.createGain();
  sq.buffer = nb; sq.loop = true; sf.type = 'bandpass'; sf.frequency.value = 1700; sf.Q.value = 4; sg.gain.value = 0;
  sq.connect(sf); sf.connect(sg); sg.connect(AUD.out); sq.start();
  DRIVE.snd = { o, o2, f, g, sq, sg };
}
// Car handling: engine and brakes act along the nose; steering is rate-limited and loses lock with speed; the yaw rate
// follows the bicycle model through a short tyre lag, and sideways velocity bleeds away through grip, so the car carries
// a little slip in fast corners and slides on the handbrake. Walls take away only the velocity that points into them.
function camBlocked(x, y, z) {
  if (y < groundAt(x, z) + 0.35) return true;
  for (const k of BGRID.at(x, z)) {
    const b = BLD[k];
    if (y > b.h + 0.5 || x < b.bb[0] || x > b.bb[2] || z < b.bb[1] || z > b.bb[3]) continue;
    if (buildingSolidAt(b,x,z,y,pip)) return true;
  }
  return false;
}
// Third-person boom shared by the car and the bike. The mouse or a drag orbits it in world space, so it moves the way it
// reads on screen and stays where it was put; only after ~2 s without input, and only while the vehicle is moving, does
// it swing back behind the direction of travel (faster at speed). It pulls in when a wall or the ground is in the way.
function chaseCam(S, dt, o) {
  S.lookT += dt;
  const travel = o.speed > 2.2 && o.fwd ? Math.atan2(o.vz, o.vx) : o.heading;
  if (S.lookT > 2 && o.speed > 2.2) {
    S.camW += angDiff(travel + Math.PI, S.camW) * Math.min(1, dt * (1.1 + o.speed * 0.12));
    S.camPitch += (o.pitch0 - S.camPitch) * Math.min(1, dt * 1.5);
  }
  const pc = Math.cos(S.camPitch), ps = Math.sin(S.camPitch);
  const piv = new THREE.Vector3(o.x, o.y + o.height, o.z), dir = new THREE.Vector3(Math.cos(S.camW) * pc, ps, Math.sin(S.camW) * pc);
  let arm = o.dist;
  for (let t = 0.6; t <= o.dist; t += 0.35) { const q = piv.clone().addScaledVector(dir, t); if (camBlocked(q.x, q.y, q.z)) { arm = Math.max(1.0, t - 0.45); break; } }
  camera.position.lerp(piv.clone().addScaledVector(dir, arm), 1 - Math.exp(-dt * 18));
  if (o.shake) { camera.position.x += (Math.random() - 0.5) * o.shake; camera.position.y += (Math.random() - 0.5) * o.shake; }
  const la = o.lookAhead;
  camera.lookAt(o.x - Math.cos(S.camW) * la, o.y + o.height - 0.3, o.z - Math.sin(S.camW) * la);
}
// Looking around from a seat: the head turns with the mouse and stays turned; it eases back only while moving.
function seatLook(S, dt, moving, pitch0) {
  S.lookT += dt;
  if (S.lookT > 2 && moving) { S.camYaw *= Math.exp(-dt * 2); S.camPitch += (pitch0 - S.camPitch) * Math.min(1, dt * 2); }
}
function vehicleLook(S, dx, dy, k) {
  if (S.cam === 'chase') { S.camW += dx * k; S.camPitch = clamp(S.camPitch + dy * k, -0.12, 1.2); }
  else { S.camYaw = clamp(S.camYaw - dx * k, -2.4, 2.4); S.camPitch = clamp(S.camPitch - dy * k, -1.0, 0.9); }
  S.lookT = 0;
}
// Touch steering for vehicles: the stick points where to go on screen; the vehicle turns towards that heading and goes
// as hard as the stick is pushed. Pointing behind brakes, then reverses; letting go slows to a stop.
function stickDrive(a, vl, canReverse) {
  const px = WALK.pad.x, py = WALK.pad.y, mag = Math.min(1, Math.hypot(px, py));
  if (mag < 0.15) return [vl > 0.4 ? -0.3 : vl < -0.4 ? 0.3 : 0, 0];
  const d = new THREE.Vector3(); camera.getWorldDirection(d);
  const fl = Math.hypot(d.x, d.z) || 1, fx = d.x / fl, fz = d.z / fl, wx = fx * -py - fz * px, wz = fz * -py + fx * px;
  const tA = Math.atan2(wz, wx), diff = angDiff(tA, a);
  if (Math.abs(diff) > 2.2) {
    if (vl > 2.5) return [-mag, clamp(-diff * 1.5, -1, 1)];
    if (canReverse) return [-mag, clamp(angDiff(tA, a + Math.PI) * 2, -1, 1)];
    return [0.45 * mag, diff < 0 ? 1 : -1];
  }
  return [mag * (1 - smooth(0.9, 2.0, Math.abs(diff)) * 0.6), clamp(-diff * 2, -1, 1)];
}
function advanceDrive(h) {
  const D = DRIVE, k = WALK.keys, pad = WALK.pad, live = TOUCH || WALK.locked || WALK.noLock;
  const gas = live && (k.has('KeyW') || k.has('ArrowUp') || D.gas), brk = live && (k.has('KeyS') || k.has('ArrowDown') || D.brake);
  let thr = (gas ? 1 : 0) - (brk ? 1 : 0);
  let st = live ? clamp((k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) - (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (TOUCH ? 0 : pad.x), -1, 1) : 0;
  if (TOUCH) [thr, st] = stickDrive(D.a, D.vx * Math.cos(D.a) + D.vz * Math.sin(D.a), true);
  const hb = live && k.has('Space'), boost = live && (k.has('ShiftLeft') || k.has('ShiftRight')), max = boost ? 26 : 17;
  const c = Math.cos(D.a), sn = Math.sin(D.a), rx = -sn, rz = c;
  let vl = D.vx * c + D.vz * sn, vt = D.vx * rx + D.vz * rz;
  if (thr > 0) vl += (vl < -0.3 ? 12 : 8.6 * (1 - Math.max(0, vl) / max) + 0.5) * h;
  else if (thr < 0) { vl += (vl > 0.3 ? -13 : -4) * h; vl = Math.max(vl, -6); }
  else vl -= Math.sign(vl) * Math.min(Math.abs(vl), (0.5 + Math.abs(vl) * 0.1) * h);
  vl -= vl * Math.abs(vl) * 0.0011 * h;
  if (hb) vl -= Math.sign(vl) * Math.min(Math.abs(vl), 4.5 * h);
  const lock = 0.6 / (1 + Math.abs(vl) * 0.21), tgt = st * lock, rate = (Math.abs(tgt) < Math.abs(D.steer) || tgt * D.steer < 0 ? 4.2 : 2.4) * h;
  D.steer += clamp(tgt - D.steer, -rate, rate);
  const rDes = -vl / 2.75 * Math.tan(D.steer) * (hb ? 1.35 : 1);
  D.r += (rDes - D.r) * Math.min(1, h * (hb ? 2.6 : 8));
  // grip turns most of the scrubbed sideways speed back into forward speed, so a corner does not feel like braking
  const vt0 = vt; vt *= Math.exp(-h * (hb ? 1.3 : 9));
  if (!hb && Math.abs(vl) > 0.5) vl = Math.sign(vl) * Math.sqrt(vl * vl + 0.75 * (vt0 * vt0 - vt * vt));
  D.vx = c * vl + rx * vt; D.vz = sn * vl + rz * vt;
  D.a += D.r * h;
  // body motion: squat and dive with longitudinal acceleration, roll away from the corner
  const ax = (vl - D.vlPrev) / Math.max(h, 1e-3); D.vlPrev = vl;
  D.pitch += (clamp(ax * 0.0045, -0.045, 0.045) - D.pitch) * Math.min(1, h * 6);
  D.roll += (clamp(-vl * D.r * 0.006, -0.06, 0.06) - D.roll) * Math.min(1, h * 6);
  // move, then collide two body circles; remove only the velocity that drives into the obstacle
  const ca = Math.cos(D.a), sa = Math.sin(D.a);
  let nx = D.x + D.vx * h, nz = D.z + D.vz * h, px = 0, pz = 0, wet = false;
  for (const off of [1.3, -1.3]) {
    const cx = nx + ca * off, cz = nz + sa * off, [qx, qz] = walkResolve(cx, cz, groundAt(cx, cz) - 0.25, 0.92);
    if (Math.hypot(qx - cx, qz - cz) > Math.hypot(px, pz)) { px = qx - cx; pz = qz - cz; }
    if (isWet(cx, cz) || !inRegion(cx, cz)) wet = true;
  }
  if (wet) {
    nx = D.x; nz = D.z; const sp0 = Math.hypot(D.vx, D.vz);
    if (sp0 > 3) { walkSound('bump', Math.min(1, sp0 / 12)); D.shake = Math.min(1, sp0 / 12); }
    D.vx *= -0.15; D.vz *= -0.15; D.r *= 0.3;
  } else if (px || pz) {
    nx += px; nz += pz;
    const pl = Math.hypot(px, pz), ux = px / pl, uz = pz / pl, vn = D.vx * ux + D.vz * uz;
    if (vn < 0) {
      D.vx -= ux * vn * 1.2; D.vz -= uz * vn * 1.2; D.r *= 0.6;
      if (-vn > 2.5) { walkSound('bump', Math.min(1, -vn / 12)); D.shake = Math.min(1, -vn / 10); }
    }
  }
  D.x = nx; D.z = nz; D.y += (groundAt(D.x, D.z) - D.y) * Math.min(1, h * 10);
  vl = D.vx * ca + D.vz * sa; vt = -D.vx * sa + D.vz * ca; D.v = vl;
  const sp = Math.hypot(D.vx, D.vz);
  D.spin -= vl * h / 0.33;
  return {vl,vt,ca,sa,thr,sp};
}
function updateDrive(dt) {
  const D=DRIVE,h=Math.min(dt,.05);
  // Bound each body probe's travel well below its radius, including yaw.
  // Resolve physics in small steps; update the camera, mesh and audio once.
  const n=Math.max(1,Math.ceil((Math.hypot(D.vx,D.vz)+Math.abs(D.r)*1.3)*h/.2));
  let frame;for(let i=0;i<n;i++)frame=advanceDrive(h/n);
  const {vl,vt,ca,sa,thr,sp}=frame;
  const r = D.root; r.position.set(D.x, D.y, D.z);
  r.rotation.set(D.roll, -D.a, D.pitch, 'YXZ');
  D.wheels.forEach((w, i) => w.rotation.set(0, i < 2 ? D.steer : 0, D.spin, 'YXZ'));
  if (D.sw) D.sw.rotation.z = -D.steer * 3;
  WALK.x = D.x; WALK.z = D.z; WALK.y = D.y;
  VEH_FOCUS.set(D.x, D.y + 1, D.z);
  // camera
  D.shake *= Math.exp(-dt * 7);
  const shk = D.shake > 0.01 ? D.shake * 0.12 : 0;
  if (D.cam === 'chase') {
    chaseCam(D, dt, { x: D.x, y: D.y, z: D.z, vx: D.vx, vz: D.vz, heading: D.a, speed: sp, fwd: vl > 0, dist: 5.6 + Math.min(2.4, sp * 0.1), height: 1.35, pitch0: 0.2, lookAhead: 2.2 + Math.min(4, Math.max(0, vl) * 0.16), shake: shk });
  } else {
    seatLook(D, dt, sp > 2, 0);
    camera.position.set(D.x - ca * 0.32 + sa * 0.36 - clamp(D.r * vl * 0.004, -0.05, 0.05) * sa, D.y + 1.24 + (Math.random() - 0.5) * shk * 0.5, D.z - sa * 0.32 - ca * 0.36);
    camera.quaternion.setFromEuler(new THREE.Euler(D.camPitch - 0.05 + D.pitch * 0.5, -D.a - Math.PI / 2 + D.camYaw, -D.roll * 0.6, 'YXZ'));
  }
  const fov = (D.cam === 'chase' ? 66 : 74) + Math.min(12, sp * 0.45);
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix(); }
  controls.target.set(D.x + ca * 20, D.y + 1.2, D.z + sa * 20);
  const spd = $('#speedo b'); if (spd) spd.textContent = String(Math.round(Math.abs(vl) * 3.6));
  if (D.snd) {
    const t = AUD.C.currentTime, rpm = 38 + Math.abs(vl) * 5.5 % 40 + Math.abs(vl) * 2.2 + Math.max(0, thr) * 18;
    D.snd.o.frequency.setTargetAtTime(rpm, t, 0.08); D.snd.o2.frequency.setTargetAtTime(rpm * 0.5, t, 0.08);
    D.snd.f.frequency.setTargetAtTime(260 + Math.abs(vl) * 40 + Math.max(0, thr) * 300, t, 0.1);
    D.snd.g.gain.setTargetAtTime(WALK.sound ? 0.035 + Math.max(0, thr) * 0.03 + Math.abs(vl) * 0.0015 : 0, t, 0.1);
    D.snd.sg.gain.setTargetAtTime(WALK.sound ? clamp((Math.abs(vt) - 1.6) * 0.03, 0, 0.09) : 0, t, 0.05);
  }
}
// ======================= cycling =======================
// Any parked bike can be ridden: pedal, brake, steer, lean into turns, bunny-hop, ring the bell. First person shows the
// rider's own arms and pedalling legs; third person shows the whole rider. Riding into a lake throws the rider in.
const RIDE = { on: false, k: -1, x: 0, z: 0, a: 0, y: 0, v: 0, steer: 0, lean: 0, crank: 0, spin: 0, hop: 0, hopV: 0,
  cam: 'chase', camW: 0, camYaw: 0, camPitch: 0.24, lookT: 0, root: null, near: -1, tick: 0 };
function bikeSlot(k) { for (const c of BIKE_CHUNKS) { const j = c.userData.ids.indexOf(k); if (j >= 0) return [c, j]; } return [null, -1]; }
function nearBike() {
  const [fx, fz] = walkForward(); let best = -1, bd = 1e9;
  BIKE_SPOTS.forEach(([x, z], k) => {
    if (k === RIDE.k && RIDE.on) return;
    const dx = x - WALK.x, dz = z - WALK.z, d = Math.hypot(dx, dz);
    if (d < 2.6 && (d < 1.4 || (dx * fx + dz * fz) / d > 0.25) && d < bd) { bd = d; best = k; }
  });
  return best;
}
const limbTo = (m, a, b) => { const d = new THREE.Vector3().subVectors(b, a), l = d.length(); m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(l || 1)); m.scale.set(1, l, 1); };
function rideMesh() {
  if (RIDE.root) return RIDE.root;
  const root = new THREE.Group(), V = (x, y, z) => new THREE.Vector3(x, y, z);
  const frameMat = new THREE.MeshStandardMaterial({ color: '#1f8fe0', roughness: 0.45, metalness: 0.35 }), dark = new THREE.MeshStandardMaterial({ color: '#1a1b1d', roughness: 0.7 });
  const steel = new THREE.MeshStandardMaterial({ color: '#b7bcc2', roughness: 0.35, metalness: 0.8 });
  const unit = new THREE.CylinderGeometry(1, 1, 1, 8); unit.translate(0, 0, 0);
  const rod = (a, b, r, mat, parent = root) => { const m = new THREE.Mesh(unit, mat); m.scale.x = m.scale.z = r; limbTo(m, a, b); m.scale.x = m.scale.z = r; parent.add(m); m.castShadow = true; return m; };
  const wheel = () => {
    const g = new THREE.Group();
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.032, 8, 32), dark); g.add(t);
    const rimM = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.012, 6, 32), steel); g.add(rimM);
    for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2, sp = new THREE.Mesh(unit, steel); sp.scale.set(0.004, 0.3, 0.004); sp.position.set(Math.cos(a) * 0.15, Math.sin(a) * 0.15, 0); sp.rotation.z = a - Math.PI / 2; g.add(sp); }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 10), steel); hub.rotation.x = Math.PI / 2; g.add(hub);
    t.castShadow = true; return g;
  };
  const back = V(-0.52, 0.36, 0), crank = V(-0.05, 0.36, 0), seatTop = V(-0.22, 0.85, 0), front = V(0.52, 0.36, 0), stem = V(0.37, 0.84, 0);
  for (const [a, b] of [[back, crank], [back, seatTop], [seatTop, crank], [seatTop, stem], [crank, stem]]) rod(a, b, 0.024, frameMat);
  rod(V(-0.52, 0.36, 0.05), V(-0.22, 0.85, 0.02), 0.012, frameMat); rod(V(-0.52, 0.36, -0.05), V(-0.22, 0.85, -0.02), 0.012, frameMat);
  rod(seatTop, V(-0.25, 0.95, 0), 0.016, steel);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.06, 0.15), dark); seat.position.set(-0.26, 0.98, 0); root.add(seat);
  const rear = wheel(); rear.position.copy(back); root.add(rear);
  // steering assembly turns about the head tube
  const steerG = new THREE.Group(); steerG.position.copy(stem); root.add(steerG);
  const axis = new THREE.Vector3().subVectors(front, stem).normalize();
  rod(V(0, 0, 0), V(0.15, -0.48, 0.05), 0.014, frameMat, steerG); rod(V(0, 0, 0), V(0.15, -0.48, -0.05), 0.014, frameMat, steerG);
  rod(V(0, 0, 0), V(0.04, 0.18, 0), 0.018, steel, steerG);
  rod(V(0.04, 0.18, -0.29), V(0.04, 0.18, 0.29), 0.013, steel, steerG);
  for (const z of [-0.26, 0.26]) { const gr = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.1, 8), dark); gr.rotation.x = Math.PI / 2; gr.position.set(0.04, 0.18, z); steerG.add(gr); }
  const basket = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.2, 0.34), new THREE.MeshStandardMaterial({ color: '#2a2c2f', roughness: 0.6, wireframe: true })); basket.position.set(0.25, 0.1, 0); steerG.add(basket);
  const frontW = wheel(); frontW.position.set(0.15, -0.48, 0); steerG.add(frontW);
  // crank and pedals
  const crankG = new THREE.Group(); crankG.position.copy(crank); root.add(crankG);
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.01, 20), steel); ring.rotation.x = Math.PI / 2; ring.position.z = 0.06; crankG.add(ring);
  const pedals = [];
  for (const sd of [1, -1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.17, 0.02), steel); arm.position.set(0, -0.085 * sd, 0.09 * sd); crankG.add(arm);
    const pd = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.025, 0.08), dark); pd.position.set(0, -0.17 * sd, 0.14 * sd); crankG.add(pd); pedals.push(pd);
  }
  // rider: torso leaning over the bars, arms to the grips, legs solved to the pedals every frame
  const skin = new THREE.MeshStandardMaterial({ color: '#d9b08d', roughness: 0.75 }), shirt = new THREE.MeshStandardMaterial({ color: '#2f3b4c', roughness: 0.85 }), pants = new THREE.MeshStandardMaterial({ color: '#23272e', roughness: 0.85 });
  const rider = new THREE.Group(); root.add(rider);
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.13, 0.56, 12), shirt); torso.scale.z = 0.7; torso.position.set(-0.12, 1.24, 0); torso.rotation.z = -0.55; rider.add(torso);
  const head = new THREE.Group(); head.position.set(0.12, 1.6, 0); rider.add(head);
  head.add(new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), skin));
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.106, 14, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), new THREE.MeshStandardMaterial({ color: '#1d1714', roughness: 0.9 })); hair.position.y = 0.03; head.add(hair);
  const limbs = {};
  for (const sd of [1, -1]) {
    limbs['ua' + sd] = rod(V(0, 0, 0), V(0, 1, 0), 0.045, shirt, rider); limbs['fa' + sd] = rod(V(0, 0, 0), V(0, 1, 0), 0.038, skin, rider);
    limbs['th' + sd] = rod(V(0, 0, 0), V(0, 1, 0), 0.065, pants, rider); limbs['sh' + sd] = rod(V(0, 0, 0), V(0, 1, 0), 0.05, pants, rider);
  }
  Object.assign(RIDE, { root, rear, frontW, steerG, axis, crankG, pedals, rider, head, limbs, frameMat, shirt });
  root.visible = false; scene.add(root); return root;
}
function poseRider() {
  const R = RIDE, V = (x, y, z) => new THREE.Vector3(x, y, z), L = R.limbs;
  for (const sd of [1, -1]) {
    const sh = V(0.05, 1.4, 0.17 * sd), grip = V(0.41, 1.0, 0.25 * sd);
    grip.applyAxisAngle(new THREE.Vector3(0, 1, 0), 0).sub(V(0.37, 0.84, 0)).applyAxisAngle(R.axis, -R.steer).add(V(0.37, 0.84, 0));
    const elbow = sh.clone().lerp(grip, 0.5).add(V(-0.04, -0.06, 0.05 * sd));
    limbTo(L['ua' + sd], sh, elbow); L['ua' + sd].scale.x = L['ua' + sd].scale.z = 0.045;
    limbTo(L['fa' + sd], elbow, grip); L['fa' + sd].scale.x = L['fa' + sd].scale.z = 0.038;
    // two-bone leg: hip to pedal with 0.46 m thigh and shin, knee bent forward
    const ang = R.crank + (sd > 0 ? 0 : Math.PI), pedal = V(-0.05 - Math.sin(ang) * 0.17, 0.36 - Math.cos(ang) * 0.17, 0.14 * sd), hip = V(-0.25, 1.0, 0.1 * sd);
    const d = pedal.clone().sub(hip), dl = Math.min(d.length(), 0.9), mid = hip.clone().addScaledVector(d.clone().normalize(), dl / 2);
    const bend = Math.sqrt(Math.max(0, 0.46 * 0.46 - (dl / 2) * (dl / 2))), perp = new THREE.Vector3(-d.y, d.x, 0).normalize();
    if (perp.x < 0) perp.negate();
    const knee = mid.addScaledVector(perp, bend);
    limbTo(L['th' + sd], hip, knee); L['th' + sd].scale.x = L['th' + sd].scale.z = 0.065;
    limbTo(L['sh' + sd], knee, pedal); L['sh' + sd].scale.x = L['sh' + sd].scale.z = 0.05;
  }
}
function enterBike(k) {
  const [c, j] = bikeSlot(k); if (!c) return;
  rideMesh();
  const [x, z, a] = BIKE_SPOTS[k], col = new THREE.Color(); c.getColorAt(j, col);
  _m4.makeScale(0, 0, 0); c.setMatrixAt(j, _m4); c.instanceMatrix.needsUpdate = true;
  Object.assign(RIDE, { on: true, k, x, z, a, y: groundAt(x, z), v: 0, steer: 0, lean: 0, hop: 0, hopV: 0, cam: 'chase', camW: a + Math.PI, camYaw: 0, camPitch: 0.24, lookT: 0 });
  RIDE.frameMat.color.copy(col); RIDE.shirt.color.set(pick(['#f2f1ec', '#2f3b4c', '#7b8ea3', '#c48f8f', '#4a5a4c', '#d7b46a', '#9a3d3d']));
  RIDE.root.visible = true; WALK.vx = WALK.vz = WALK.vy = 0; WALK.trans = null; setUnderwater(false);
  syncParkedBike(k,false);
  RIDE.root.position.set(RIDE.x,RIDE.y,RIDE.z);RIDE.root.rotation.set(0,-RIDE.a,0,'YXZ');
  RIDE.head.visible=true;RIDE.steerG.quaternion.setFromAxisAngle(RIDE.axis,0);poseRider();
  VEH_FOCUS.set(RIDE.x,RIDE.y+1.1,RIDE.z);
  walkAudioWake(); walkHud(); LOCK_EL.focus({preventScroll:true});
  toast(TOUCH ? '摇杆转向 · 朝车后方拉住：先刹停，再低速后退 · 推出圈外加速 · ^ 小跳' : 'W 蹬车 · S 刹停后继续按住可后退 · A/D 转向 · Shift 加速 · 空格小跳 · B 车铃 · V 视角 · E 下车', 5200);
}
function exitBike(o = {}) {
  if (!RIDE.on) return;
  const R = RIDE, [c, j] = bikeSlot(R.k), c0 = Math.cos(R.a), s0 = Math.sin(R.a);
  if (c && !o.swim) {
    const lean = new THREE.Euler(-0.11, -R.a, 0, 'YXZ'); _q.setFromEuler(lean);
    _m4.compose(_v.set(R.x, groundAt(R.x, R.z), R.z), _q, _s.set(1, 1, 1)); c.setMatrixAt(j, _m4); c.instanceMatrix.needsUpdate = true; c.computeBoundingSphere();
    BIKE_SPOTS[R.k] = [R.x, R.z, R.a];
  } else { BIKE_SPOTS[R.k] = [1e9, 1e9, 0]; }
  syncParkedBike(R.k,Boolean(c&&!o.swim));
  R.on = false; R.root.visible = false;
  if (o.swim) {
    Object.assign(WALK, { x: R.x + c0 * 1.2, z: R.z + s0 * 1.2, y: 0, yaw: Math.atan2(-c0, -s0), vx: c0 * R.v * 0.5, vz: s0 * R.v * 0.5, vy: 1.5, ground: false, swim: false });
  } else {
    const [px, pz] = walkSpot(R.x + s0 * 0.9, R.z - c0 * 0.9);
    Object.assign(WALK, { x: px, z: pz, y: floorAt(px, pz, 5), yaw: Math.atan2(-c0, -s0), pitch: -0.05, vx: 0, vz: 0, vy: 0, ground: true, swim: false });
  }
  walkHud();
}
function updateRide(dt) {
  const R = RIDE, k = WALK.keys, pad = WALK.pad, live = TOUCH || WALK.locked || WALK.noLock, h = Math.min(dt, 0.05);
  let thr = live ? clamp((k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (TOUCH ? 0 : pad.y), -1, 1) : 0;
  let st = live ? clamp((k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) - (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (TOUCH ? 0 : pad.x), -1, 1) : 0;
  if (TOUCH) [thr, st] = stickDrive(R.a, R.v, true);
  const fast = live && (k.has('ShiftLeft') || k.has('ShiftRight') || WALK.padRun), max = fast ? 8.5 : 5.6;
  if (thr > 0.05) R.v += (2.9 * (1 - Math.max(0, R.v) / max) + 0.2) * thr * h;
  // Stop forward motion first; continued input backs the bike out of tight spots.
  else if (thr < -0.05) R.v = R.v > 0 ? Math.max(0, R.v - 6 * -thr * h) : Math.max(-0.8, R.v - 1.5 * -thr * h);
  R.v -= Math.sign(R.v) * Math.min(Math.abs(R.v), (0.18 + Math.abs(R.v) * 0.06) * h);
  const tgt = st * (0.62 - 0.44 * Math.min(1, Math.abs(R.v) / 7));
  R.steer += (tgt - R.steer) * Math.min(1, h * 7);
  R.a -= R.v / 1.05 * Math.tan(R.steer) * h;
  R.lean += (clamp(-Math.atan(R.v * R.v * Math.tan(R.steer) / 1.05 / 9.8) * 0.8, -0.4, 0.4) - R.lean) * Math.min(1, h * 4);
  // bunny hop
  if (WALK.jumpBuf > 0 && R.hop <= 0.001) { R.hopV = 2.8; WALK.jumpBuf = 0; walkSound('jump', 0.6); }
  WALK.jumpBuf = Math.max(0, WALK.jumpBuf - h);
  if (R.hop > 0 || R.hopV > 0) { R.hopV -= 15 * h; R.hop = Math.max(0, R.hop + R.hopV * h); if (R.hop === 0) { if (R.hopV < -2) walkSound('land', 0.4); R.hopV = 0; } }
  const c = Math.cos(R.a), sn = Math.sin(R.a);
  let nx = R.x + c * R.v * h, nz = R.z + sn * R.v * h, px = 0, pz = 0;
  for (const off of [0.5, -0.5]) {
    const cx = nx + c * off, cz = nz + sn * off, [rx, rz] = walkResolve(cx, cz, groundAt(cx, cz) + R.hop, 0.32);
    if (Math.hypot(rx - cx, rz - cz) > Math.hypot(px, pz)) { px = rx - cx; pz = rz - cz; }
  }
  if (isWet(nx + c * 0.6, nz + sn * 0.6) && R.v > 0.5) { walkSound('splash', 0.8); exitBike({ swim: true }); return; }
  if (!inRegion(nx, nz)) { nx = R.x; nz = R.z; R.v = 0; }
  const want = R.v * h; nx += px; nz += pz;
  const got = (nx - R.x) * c + (nz - R.z) * sn, ratio = Math.abs(want) > 1e-4 ? got / want : 1;
  if (ratio < 0.35) { if (Math.abs(R.v) > 2.5) walkSound('bump', 0.5); R.v *= 0.2; } else if (ratio < 0.98) R.v *= 1 - (1 - ratio) * 0.4;
  R.x = nx; R.z = nz; R.y += (groundAt(R.x, R.z) - R.y) * Math.min(1, h * 12);
  // drivetrain: wheels roll, cranks turn while pedalling, freewheel ticks while coasting
  R.spin -= R.v * h / 0.33;
  const pedal = thr > 0.05 && R.v > 0;
  if (pedal) R.crank += R.v * h / 0.33 / 2.4;
  R.tick += Math.abs(R.v) * h; if (!pedal && R.v > 1 && R.tick > 0.35) { R.tick = 0; walkSound('tick', 0.4); }
  const root = R.root; root.position.set(R.x, R.y + R.hop, R.z); root.rotation.set(R.lean, -R.a, 0, 'YXZ');
  R.rear.rotation.z = R.spin; R.frontW.rotation.z = R.spin;
  R.steerG.quaternion.setFromAxisAngle(R.axis, -R.steer);
  R.crankG.rotation.z = -R.crank; R.pedals.forEach((pd) => { pd.rotation.z = R.crank; });
  poseRider();
  WALK.x = R.x; WALK.z = R.z; WALK.y = R.y; VEH_FOCUS.set(R.x, R.y + 1.1, R.z);
  // camera: a chase boom behind the rider, or the rider's eyes (gentle pedalling bob, a little lean, head turned into the corner)
  R.head.visible = R.cam !== 'fp';
  const spd0 = Math.abs(R.v);
  if (R.cam === 'chase') {
    chaseCam(R, dt, { x: R.x, y: R.y + R.hop, z: R.z, vx: c * R.v, vz: sn * R.v, heading: R.a, speed: spd0, fwd: R.v > 0, dist: 3.5 + Math.min(1.5, spd0 * 0.12), height: 1.3, pitch0: 0.24, lookAhead: 1.2 + Math.min(2, Math.max(0, R.v) * 0.18) });
  } else {
    seatLook(R, dt, spd0 > 1.5, -0.14);
    const eye = new THREE.Vector3(0.1, 1.57 + Math.abs(Math.sin(R.crank)) * 0.012 * Math.min(1, R.v / 3), 0).applyEuler(new THREE.Euler(R.lean, -R.a, 0, 'YXZ'));
    camera.position.set(R.x + eye.x, R.y + R.hop + eye.y, R.z + eye.z);
    camera.quaternion.setFromEuler(new THREE.Euler(R.camPitch, -R.a - Math.PI / 2 + R.camYaw + R.steer * 0.35, -R.lean * 0.3, 'YXZ'));
  }
  const fov = (R.cam === 'chase' ? 64 : 74) + Math.min(9, Math.abs(R.v) * 0.8);
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix(); }
  controls.target.set(R.x + c * 20, R.y + 1.2, R.z + sn * 20);
  const spd = $('#speedo b'); if (spd) spd.textContent = String(Math.round(Math.abs(R.v) * 3.6));
}
// ======================= riding the coaster =======================
// The player takes the front row. phase: board (getting in) → count → ride → end (back at the platform) → leave (fading out).
// Views: the rider's eyes, a boom behind the train, and trackside cameras that hop ahead of it.
const COAST = { on: false, phase: '', near: false, rode: false, cam: 'fp', camYaw: 0, camPitch: 0, yaw: 0, pitch: 0, lookT: 9, lap: 0, go: 0, s0: 0, from: null, snap: true, boom: 3.6, side: null,
  g: 1, top: 0, gmax: 1, time: 0, name: '', nameT: 0, hudT: 0, fadeT: 0, sec: null, clack: 0, cheerAt: -9, snd: null };
const COAST_EYE = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() }, COAST_LOOK = new THREE.Quaternion(), COAST_Q = new THREE.Quaternion(), COAST_Q2 = new THREE.Quaternion(), COAST_BASE = new THREE.Quaternion();
const COAST_E = new THREE.Euler(0, 0, 0, 'YXZ'), COAST_M = new THREE.Matrix4(), COAST_V = [0, 1, 2, 3, 4].map(() => new THREE.Vector3()), COAST_RAY = new THREE.Ray(), SIDE_STOPS = [0, 1, 2, 3, 4, 5].map(() => new THREE.Vector3());
const COAST_VIEWS = { fp: ['tail', '车尾视角'], tail: ['side', '轨道旁视角'], side: ['fp', '第一排视角'] };
const coasterOpen = () => Boolean(COASTER && COASTER.group.visible);
const coasterAt = (s) => { const C = COASTER.C; return Math.floor((((s % C.length) + C.length) % C.length) / C.ds) % C.n; };
function nearCoaster() {
  if (!coasterOpen()) return false;
  const x = WALK.x, z = WALK.z; return pip(x, z, STATION_FOOTPRINT) || nearestOnPoly(x, z, STATION_FOOTPRINT)[0] < 3;
}
// Everything that jumps the player somewhere else happens behind a short fade to black. It runs on a timer, not on the
// frame clock, so pausing half way never leaves the screen black.
function coasterFade(then) {
  clearTimeout(COAST.fadeT); $('#coastFade').classList.add('on');
  COAST.fadeT = setTimeout(() => { if (DISPOSED) return; then(); $('#coastFade').classList.remove('on'); }, 340);
}
function enterCoaster() {
  if (!coasterOpen() || COAST.on) return;
  if (DRIVE.on) exitCar(); if (RIDE.on) exitBike();
  Object.assign(COAST, { on: true, phase: 'board', near: false, cam: REDUCED_MOTION.matches ? 'side' : 'fp', camYaw: 0, camPitch: 0, yaw: 0, pitch: 0, lookT: 9 });
  WALK.vx = WALK.vz = WALK.vy = 0;
  resetWalkInput(); walkAudioWake(); walkHud(); LOCK_EL.focus({ preventScroll: true });
  // the train is standing right here: just sit down; otherwise bring it in while the screen is black
  const b = COASTER.boardPoint, here = COASTER.atStation() && Math.hypot(camera.position.x - b.x, camera.position.z - b.z) < 40 && camera.position.y < 12;
  if (here && !REDUCED_MOTION.matches) seatCoaster(true); else coasterFade(() => seatCoaster(false));
}
function seatCoaster(glide) {
  if (!COAST.on) return;
  COASTER.recall(); COASTER.setRider(true); WALK.trans = null; WALK.swim = false; setUnderwater(false);
  COAST.from = glide ? { t: 0, p: camera.position.clone(), q: camera.quaternion.clone(), fov: camera.fov } : null;
  coasterCount(glide ? 4 : 3.4);
  if (TOUCH || WALK.noLock) toast('安全压杠已锁好 · 拖动画面看四周', 2600);
}
function coasterCount(wait) {
  Object.assign(COAST, { phase: 'count', go: wait, lap: COASTER.sim.laps, s0: COASTER.sim.s, side: null, snap: true, top: 0, gmax: 1, time: 0, name: '', nameT: 0, sec: null, hudT: 0 });
  $('#coastEnd').hidden = true;
}
function coasterAgain() { if (COAST.on && COAST.phase === 'end') { walkAudioWake(); coasterCount(3.2); } }
// Leaving mid-ride is always possible: a short fade, then the platform. The train finishes its lap without the player.
function leaveCoaster() {
  if (!COAST.on || COAST.phase === 'leave') return;
  COAST.phase = 'leave'; coasterFade(exitCoaster);
}
function exitCoaster() {
  if (!COAST.on) return;
  clearTimeout(COAST.fadeT); $('#coastFade').classList.remove('on');
  Object.assign(COAST, { on: false, phase: '', side: null, from: null }); COASTER.setRider(false); COASTER.sim.hold = false;
  const p = COASTER.exitPoint, y = floorAt(p.x, p.z, 4), [x, z] = walkResolve(p.x, p.z, y);
  Object.assign(WALK, { x, z, y: floorAt(x, z, y), yaw: p.yaw, pitch: 0, vx: 0, vz: 0, vy: 0, ground: true, swim: false, trans: null, stepY: 0 });
  camera.fov = WALK.fov; camera.updateProjectionMatrix();
  walkHud();
}
function rideCoaster() {
  if (!coasterOpen() || COAST.on) return;
  if (!$('#info').hidden) $('#infoClose').click();
  if (mode !== 'walk') { setMode('walk', COASTER.boardPoint); $('#toast').hidden = true; } else if (!TOUCH) walkLock();
  enterCoaster();
}
function nextCoasterView() { const [cam, name] = COAST_VIEWS[COAST.cam]; Object.assign(COAST, { cam, camYaw: 0, camPitch: 0, yaw: 0, pitch: 0, side: null, snap: true }); toast(name, 1400); }
// 画面选项 → 过山车: off takes away the drawing, its label, list entry, map line, collisions and boarding.
function setCoaster(on) {
  if (!COASTER) return;
  if (!on) { if (COAST.on) exitCoaster(); if (selected?.coaster) $('#infoClose').click(); }
  COASTER.group.visible = on; shadowDirty = true; coasterSolid(on);
  $('#t-coaster').setAttribute('aria-pressed', String(on));
  $('#q').dispatchEvent(new Event('input'));
}
// A collider parked at infinite height is out of everybody's reach, and the collision grids need no rebuild.
function coasterSolid(on) {
  const { walls, posts, caps } = COASTER.colliders, saved = COASTER.solidAt ||= { w: walls.map((w) => w[4]), p: posts.map((c) => c[3]), c: caps.map((c) => c.y) };
  walls.forEach((w, i) => { w[4] = on ? saved.w[i] : Infinity; }); posts.forEach((c, i) => { c[3] = on ? saved.p[i] : Infinity; }); caps.forEach((c, i) => { c.y = on ? saved.c[i] : Infinity; });
}

// ---- cameras ----
let CROWNS = null;
function crownAt(x, y, z, pad = 0.5) {
  if (!CROWNS) { CROWNS = new Grid(12); TREES.forEach((t, i) => { const r = SPECIES[t.type].rx * t.s + 1; CROWNS.add(i, [t.x - r, t.z - r, t.x + r, t.z + r]); }); }
  for (const i of CROWNS.at(x, z)) {
    const t = TREES[i], S = SPECIES[t.type], d = Math.hypot(x - t.x, z - t.z);
    if (y < (S.base + 2 * S.ry) * t.s + pad && d < (y > S.base * t.s - pad ? S.rx * t.s + pad : trunkR(t) + pad)) return true;
  }
  return false;
}
// May a camera be here: above ground and water, out of buildings, trees and the station, and clear of track and columns.
function coasterCamFree(x, y, z, track = 4.5) {
  if (!inRegion(x, z) || y < Math.max(groundAt(x, z), WATER_Y) + 1.2 || camBlocked(x, y, z) || crownAt(x, y, z)) return false;
  if (y < 12 && pip(x, z, STATION_FOOTPRINT)) return false;
  if (!track) return true;
  const P = COASTER.C.pos, r2 = track * track;
  for (let i = 0; i < P.length; i += 12) if ((P[i] - x) ** 2 + (P[i + 1] - y) ** 2 + (P[i + 2] - z) ** 2 < r2) return false;
  return !COASTER.colliders.posts.some((c) => Math.hypot(c[0] - x, c[1] - z) < 3);
}
function coasterSees(from, to) {
  const d = COAST_RAY.direction.subVectors(to, from), l = d.length(); d.divideScalar(l); COAST_RAY.origin.copy(from);
  if (pickRay(COAST_RAY, l - 1.5)) return false;
  for (let t = 2; t < l - 2; t += 2.5) if (crownAt(from.x + d.x * t, from.y + d.y * t, from.z + d.z * t, 0)) return false;
  return true;
}
// The next trackside spot: a little ahead of the train, on the other side than last time, with the train in plain sight
// when it arrives, passes and leaves.
function coasterSideCam() {
  const s = COASTER.sim.s, v = COASTER.sim.v, k0 = COAST.side && COAST.side.k > 0 ? -1 : 1, at0 = COAST_V[0], lead0 = clamp(v * 1.9, 16, 60), hold = clamp(v * 1.3, 12, 42);
  let spare = null;
  for (const lead of [lead0, lead0 * 1.35, lead0 * 0.65]) {
    // The train has to stay in sight from here until the next cut.
    const at = s + lead, e = COAST_M.elements, stops = SIDE_STOPS.map((p, i) => { COASTER.pose(s - 8 + (lead + hold + 8) * i / (SIDE_STOPS.length - 1), COAST_M); p.setFromMatrixPosition(COAST_M).y += 1; return p; });
    COASTER.pose(at, COAST_M);
    const l = Math.hypot(e[0], e[2]) || 1, nx = -e[2] / l, nz = e[0] / l;
    for (const [d, h] of [[12, 1.4], [15, 5], [9, -1.6], [21, 9], [13, 13], [30, 16], [16, 22], [36, 26]]) for (const k of [k0, -k0]) {
      const x = e[12] + nx * d * k, z = e[14] + nz * d * k, y = Math.max(Math.max(groundAt(x, z), WATER_Y) + 1.8, e[13] + h);
      if (!coasterCamFree(x, y, z)) continue;
      at0.set(x, y, z); let n = 0; while (n < stops.length && coasterSees(at0, stops[n])) n++;
      if (n === stops.length) return { x, y, z, k, until: at + hold };
      // otherwise the spot that keeps it longest, left just before the view closes
      if (n > (spare ? spare.n : 2)) spare = { x, y, z, k, n, until: s - 8 + (lead + hold + 8) * (n - 1) / (stops.length - 1) };
    }
  }
  if (spare) return spare;
  COASTER.pose(s + lead0, COAST_M); const e = COAST_M.elements;
  return { x: e[12] - 12, y: e[13] + 24, z: e[14] + 12, k: k0, until: s + lead0 + 20 };
}
function coasterCamera(dt) {
  const R = COAST, T = COASTER.sim, v = T.v, still = REDUCED_MOTION.matches, e = COAST_M.elements, [p, u, f, w] = COAST_V;
  seatLook(R, dt, v > 2, 0);
  const lk = R.snap ? 1 : 1 - Math.exp(-dt * 16); R.yaw += (R.camYaw - R.yaw) * lk; R.pitch += (R.camPitch - R.pitch) * lk;
  COAST_LOOK.setFromEuler(COAST_E.set(R.pitch, R.yaw, 0)); COASTER.eye(COAST_EYE);
  let fov, rate;
  if (R.cam === 'fp') {
    // look a little into the curve ahead, and take part of the banking out while the car is more or less upright
    COASTER.pose(T.s + clamp(v * 0.3, 0, 9), COAST_M); COAST_M.extractBasis(f, u, w); COAST_Q.copy(COAST_EYE.quat).slerp(COAST_Q2.setFromRotationMatrix(COAST_M.makeBasis(w, u, f.negate())), 0.4);
    const level = 0.35 * smooth(0.3, 0.8, w.set(0, 1, 0).applyQuaternion(COAST_Q).y);
    if (level > 0) COAST_Q.slerp(COAST_Q2.setFromRotationMatrix(COAST_M.lookAt(u.set(0, 0, 0), f.set(0, 0, -1).applyQuaternion(COAST_Q), w.set(0, 1, 0))), level);
    p.copy(COAST_EYE.pos); fov = 78 + (still ? 0 : Math.min(14, v * 0.4)); rate = 16;
  } else if (R.cam === 'tail') {
    let want = 1.9;
    for (const h of [4.2, 3]) { COASTER.pose(T.s - 27, COAST_M); if (coasterCamFree(e[12] + e[4] * h, e[13] + e[5] * h, e[14] + e[6] * h, 0)) { want = h; break; } }
    R.boom += (want - R.boom) * (R.snap ? 1 : Math.min(1, dt * 3.5));
    COASTER.pose(T.s - 27, COAST_M); u.set(e[4], e[5], e[6]); p.set(e[12], e[13], e[14]).addScaledVector(u, R.boom);
    u.lerp(w.set(0, 1, 0), 0.5 * smooth(0.2, 0.8, u.y)).normalize();
    COASTER.pose(T.s - 5, COAST_M); f.setFromMatrixPosition(COAST_M).addScaledVector(w.set(e[4], e[5], e[6]), 1.2);
    COAST_Q.setFromRotationMatrix(COAST_M.lookAt(p, f, u)); fov = 62 + (still ? 0 : Math.min(12, v * 0.35)); rate = 9;
  } else {
    if (!R.side || T.s > R.side.until) { R.side = coasterSideCam(); R.snap = true; }
    p.set(R.side.x, R.side.y, R.side.z); COASTER.pose(T.s - 6, COAST_M); f.setFromMatrixPosition(COAST_M).y += 1;
    COAST_Q.setFromRotationMatrix(COAST_M.lookAt(p, f, u.set(0, 1, 0))); fov = clamp(Math.atan(13 / p.distanceTo(f)) * 114.6, 20, 58); rate = 14;
  }
  if (camera.aspect < 1) fov = Math.min(98, fov * (1 + (1 - camera.aspect) * 0.36));
  if (R.snap) COAST_BASE.copy(COAST_Q); else COAST_BASE.slerp(COAST_Q, 1 - Math.exp(-dt * rate));
  camera.position.copy(p); camera.quaternion.copy(COAST_BASE).multiply(COAST_LOOK);
  if (R.cam === 'fp' && !still && v > 6) {
    const a = Math.min(1, (v / 34) ** 2), t = R.time;
    camera.position.addScaledVector(u.set(0, 1, 0).applyQuaternion(COAST_BASE), (Math.sin(t * 67) + Math.sin(t * 109 + 1)) * 0.006 * a);
    camera.quaternion.multiply(COAST_Q2.setFromEuler(COAST_E.set(Math.sin(t * 53) * 0.0014 * a, Math.sin(t * 41 + 2) * 0.0011 * a, Math.sin(t * 61 + 4) * 0.0016 * a)));
  }
  if (R.snap) camera.fov = fov; else camera.fov += (fov - camera.fov) * Math.min(1, dt * 4);
  R.snap = false;
  if (R.from) {
    const F = R.from; F.t = Math.min(1, F.t + dt / 0.9); const k = smooth(0, 1, F.t);
    camera.position.lerpVectors(F.p, u.copy(camera.position), k); camera.quaternion.slerpQuaternions(F.q, COAST_Q2.copy(camera.quaternion), k); camera.fov = F.fov + (fov - F.fov) * k;
    if (F.t >= 1) R.from = null;
  }
  camera.updateProjectionMatrix();
  controls.target.copy(camera.position).add(camera.getWorldDirection(u).multiplyScalar(20));
}

// ---- the ride itself, once a frame while it is not paused ----
function updateCoasterRide(dt) {
  const R = COAST, T = COASTER.sim, v = T.v, C = COASTER.C;
  if (R.phase === 'board') return;
  if (R.phase === 'count') {
    R.go -= dt;
    if (R.go <= 0) { R.phase = 'ride'; R.rode = true; COASTER.dispatch(); coasterShot('hiss', 0.7); }
  } else if (R.phase === 'ride') {
    R.time += dt; R.top = Math.max(R.top, v);
    if (T.laps > R.lap) {
      COASTER.recall(); R.phase = 'end'; R.go = 14;
      $('#coastStats').textContent = `最高 ${Math.round(R.top * 3.6)} km/h · 最大 ${R.gmax.toFixed(1)} G · 用时 ${Math.floor(R.time / 60)} 分 ${Math.floor(R.time % 60)} 秒`; $('#coastEnd').hidden = false;
    }
  } else if (R.phase === 'end') { R.go -= dt; if (R.go <= 0) leaveCoaster(); }
  coasterCamera(dt);
  WALK.x = COAST_EYE.pos.x; WALK.z = COAST_EYE.pos.z; WALK.y = COAST_EYE.pos.y - EYE; VEH_FOCUS.copy(COAST_EYE.pos);
  const i = coasterAt(T.s - 1), g = v > 0.5 ? C.gUp[i] : 1;
  R.g += (g - R.g) * Math.min(1, dt * 8); if (R.phase === 'ride') R.gmax = Math.max(R.gmax, R.g);
  coasterHud(dt, C.section[i]);
}
function coasterHud(dt, sec) {
  const R = COAST, T = COASTER.sim, set = (id, t) => { const el = $(id); if (el.textContent !== t) el.textContent = t; };
  // the section's name shows for a moment as the train rolls into it
  if (R.phase === 'ride' && sec.name && sec.id !== 'station' && sec.name !== R.name) { R.name = sec.name; R.nameT = 2.6; set('#coastName', sec.name); }
  R.nameT -= dt; $('#coastName').classList.toggle('on', R.nameT > 0 && R.phase !== 'end');
  const n = R.phase === 'count' ? Math.ceil(R.go) : 0, text = n > 0 && n <= 3 ? String(n) : R.phase === 'ride' && R.time < 0.9 ? '发车' : '';
  if ($('#coastCount').textContent !== text) { set('#coastCount', text); $('#coastCount').className = 'c-count ' + (n % 2 ? 'a' : 'b'); }
  R.hudT -= dt; if (R.hudT > 0) return; R.hudT = 0.1;
  set('#coastSpeed', String(Math.round(T.v * 3.6))); set('#coastHigh', String(Math.max(0, Math.round(COAST_EYE.pos.y)))); set('#coastG', R.g.toFixed(1));
  $('#coastBar').style.transform = `scaleX(${R.phase === 'end' ? 1 : clamp((T.s - R.s0) / COASTER.C.length, 0, 1).toFixed(4)})`;
}

// ---- sound: rolling, wind and one-shots, heard from the seat or from wherever the listener stands ----
const COAST_SHOTS = { // seconds, filter, from Hz, to Hz, Q, gain
  clack: [0.07, 'bandpass', 2300, 1300, 2, 0.34], hiss: [1.2, 'highpass', 4200, 2600, 0.5, 0.13], launch: [1.6, 'bandpass', 240, 2300, 0.8, 0.55],
};
function coasterSound(on) {
  if (!on) { if (COAST.snd) { try { COAST.snd.src.stop(); COAST.snd.bus.disconnect(); } catch (_) { } COAST.snd = null; } return; }
  if (!AUD || COAST.snd) return;
  const C = AUD.C, noise = C.createBuffer(1, C.sampleRate * 2, C.sampleRate), d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = C.createBufferSource(), bus = C.createGain(), pan = C.createStereoPanner ? C.createStereoPanner() : null; src.buffer = noise; src.loop = true; bus.gain.value = 0;
  const band = (type, f, q) => { const fl = C.createBiquadFilter(), g = C.createGain(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0; src.connect(fl); fl.connect(g); g.connect(bus); return { f: fl.frequency, g: g.gain }; };
  const S = COAST.snd = { src, bus, pan, noise, low: band('lowpass', 100, 0.7), roar: band('bandpass', 420, 2.5), wind: band('bandpass', 700, 0.6) };
  if (pan) { bus.connect(pan); pan.connect(AUD.out); } else bus.connect(AUD.out);
  src.start(); return S;
}
function coasterShot(kind, k = 1) {
  const S = COAST.snd; if (!S || !AUD) return;
  const C = AUD.C, t = C.currentTime;
  if (kind === 'cheer') { // a handful of voices sliding up and tailing off
    for (let i = 0; i < 5; i++) {
      const o = C.createOscillator(), fl = C.createBiquadFilter(), g = C.createGain(), f0 = 430 + i * 85 + Math.random() * 60, t0 = t + Math.random() * 0.3, len = 1.3 + Math.random() * 0.9;
      o.type = 'sawtooth'; o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(f0 * 1.55, t0 + 0.3); o.frequency.exponentialRampToValueAtTime(f0 * 1.05, t0 + len);
      fl.type = 'bandpass'; fl.frequency.value = 1050 + i * 210; fl.Q.value = 2.4;
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.045 * k, t0 + 0.18); g.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
      o.connect(fl); fl.connect(g); g.connect(S.bus); o.start(t0); o.stop(t0 + len + 0.05);
    }
    return;
  }
  const [len, type, f0, f1, q, gain] = COAST_SHOTS[kind], src = C.createBufferSource(), fl = C.createBiquadFilter(), g = C.createGain();
  src.buffer = S.noise; src.loop = true; fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(f1, t + len * 0.7);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain * k, t + (len > 1 ? 0.25 : 0.004)); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  src.connect(fl); fl.connect(g); g.connect(S.bus); src.start(t, Math.random()); src.stop(t + len + 0.02);
}
function updateCoasterSound(dt) {
  const R = COAST, T = COASTER.sim, v = T.v, seat = R.on && R.phase !== 'board' && R.cam !== 'side', [p, near, side] = COAST_V;
  if (mode !== 'walk' || !AUD || !WALK.sound || !coasterOpen()) { coasterSound(false); return; }
  let gap = 0;
  if (!seat) { gap = Infinity; for (const c of COASTER.cars) { const d = p.setFromMatrixPosition(c.matrix).distanceTo(camera.position); if (d < gap) { gap = d; near.copy(p); } } }
  if (gap > 190) { coasterSound(false); return; }
  const S = R.snd || coasterSound(true), t = AUD.C.currentTime, k = Math.min(1, v / 34), set = (a, x, c = 0.1) => a.setTargetAtTime(x, t, c);
  set(S.bus.gain, seat ? 1 : 1.15 / (1 + (gap / 15) ** 2));
  if (S.pan) set(S.pan.pan, seat ? 0 : clamp(near.sub(camera.position).normalize().dot(side.set(1, 0, 0).applyQuaternion(camera.quaternion)) * 0.85, -1, 1));
  set(S.low.g, v < 0.2 ? 0 : 0.1 + 0.62 * k); set(S.low.f, 85 + v * 8); set(S.roar.g, 0.2 * k * k); set(S.roar.f, 300 + v * 15);
  set(S.wind.g, seat ? 0.5 * k * k : 0.08 * k); set(S.wind.f, 420 + v * 36);
  const sec = COASTER.C.section[coasterAt(T.s - 1)], was = R.sec; R.sec = sec;
  if (sec.drive === 'lift' && v > 0.5) { R.clack += v * dt; if (R.clack > 0.85) { R.clack = 0; coasterShot('clack'); } }
  if (!was || was === sec) return;
  if (sec.drive === 'launch' && was.drive !== 'launch') coasterShot('launch');
  if (sec.drive === 'brake' && was.drive !== 'brake') coasterShot('hiss');
  if ((sec.id !== was.id && /^(drop|loop)$/.test(sec.id) || sec.drive === 'launch') && t - R.cheerAt > 5) { R.cheerAt = t; coasterShot('cheer', seat ? 0.8 : 1); }
}
// The train runs all day, seen or not. Pausing a ride (settings, lost pointer lock) stops it where it is.
function updateCoaster(dt) {
  if (!coasterOpen()) return;
  if (!(COAST.on && walkMotionPaused())) COASTER.update(dt);
  updateCoasterSound(dt);
}
// ======================= multiplayer =======================
// While exploring, the page syncs its own position four times a second through the host's presence API and gets the
// people nearby back. Others are drawn with a short delay and interpolated between updates, as walkers, swimmers,
// drivers or riders, with their nickname over their head; they are solid like everyone else. "隐身" keeps receiving
// others but stops showing you to them. Modes on the wire: 0 walk, 1 swim, 2 car, 3 bike, 4 on the coaster; a page that
// does not know a mode draws a standing person.
const PRESENCE_API = opts.presence || null;
const NET_PAL = ['#f1f1ef', '#1c1d20', '#9aa0a6', '#c9ccd0', '#2c4a7a', '#8c2a2a', '#4a4f55', '#e8e2d2', '#2f6d4f', '#c48f2a', '#7b8ea3', '#d7b46a'];
const NET = { generation: 0, on: false, busy: false, inflight: false, sid: null, key: null, name: '', t: 0, fail: 0, retry: 0, hidden: false, count: 0, shirt: 0, others: new Map(), greeted: false };
let NET_GEO = null;
const nearestPal = (col) => { let bi = 0, bd = 1e9; NET_PAL.forEach((h, i) => { _c2.set(h); const d = (_c2.r - col.r) ** 2 + (_c2.g - col.g) ** 2 + (_c2.b - col.b) ** 2; if (d < bd) { bd = d; bi = i; } }); return bi; };
function netGeo() {
  if (NET_GEO) return NET_GEO;
  NET_GEO = { car: carGeometry(), unit: new THREE.CylinderGeometry(1, 1, 1, 10), ball: new THREE.SphereGeometry(1, 14, 10), wheel: new THREE.TorusGeometry(0.33, 0.035, 6, 20),
    trim: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.35 }), skin: new THREE.MeshStandardMaterial({ color: '#dcb594', roughness: 0.7 }),
    hair: new THREE.MeshStandardMaterial({ color: '#1d1714', roughness: 0.9 }), pants: new THREE.MeshStandardMaterial({ color: '#2b3442', roughness: 0.85 }),
    dark: new THREE.MeshStandardMaterial({ color: '#1a1b1d', roughness: 0.7 }) };
  return NET_GEO;
}
function makeAvatar(name) {
  const G = netGeo(), root = new THREE.Group(), body = new THREE.Group();
  body.rotation.order = 'YXZ'; body.rotation.y = Math.PI / 2; root.add(body);
  const shirt = new THREE.MeshStandardMaterial({ color: '#2f6d9f', roughness: 0.85 });
  const cyl = (mat, r, len) => { const m = new THREE.Mesh(G.unit, mat); m.scale.set(r, len, r * 0.78); m.castShadow = true; return m; };
  const torso = cyl(shirt, 0.16, 0.56); torso.position.y = 1.14; body.add(torso);
  const head = new THREE.Mesh(G.ball, G.skin); head.scale.set(0.09, 0.11, 0.1); head.position.y = 1.6; body.add(head);
  const hair = new THREE.Mesh(G.ball, G.hair); hair.scale.set(0.096, 0.07, 0.1); hair.position.set(0, 1.665, -0.012); body.add(hair);
  const limbs = [];
  for (const sd of [1, -1]) {
    const hip = new THREE.Group(); hip.position.set(sd * 0.085, 0.86, 0); body.add(hip);
    const leg = cyl(G.pants, 0.062, 0.84); leg.position.y = -0.42; hip.add(leg);
    const shoulder = new THREE.Group(); shoulder.position.set(sd * 0.2, 1.38, 0); body.add(shoulder);
    const arm = cyl(shirt, 0.045, 0.58); arm.position.y = -0.29; shoulder.add(arm);
    limbs.push(hip, shoulder);
  }
  const carMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.55 });
  const car = new THREE.Group(); car.add(new THREE.Mesh(G.car.body, carMat), new THREE.Mesh(G.car.trim, G.trim)); car.visible = false; root.add(car);
  const bike = new THREE.Group(), frameMat = new THREE.MeshStandardMaterial({ color: '#1f8fe0', roughness: 0.45, metalness: 0.35 });
  for (const x of [-0.52, 0.52]) { const w = new THREE.Mesh(G.wheel, G.dark); w.position.set(x, 0.36, 0); bike.add(w); }
  for (const [a, b] of [[[-0.52, 0.36], [-0.05, 0.36]], [[-0.52, 0.36], [-0.22, 0.85]], [[-0.22, 0.85], [-0.05, 0.36]], [[-0.22, 0.85], [0.37, 0.84]], [[-0.05, 0.36], [0.37, 0.84]], [[0.37, 0.84], [0.52, 0.36]], [[0.37, 0.84], [0.41, 1.02]]]) {
    const r = new THREE.Mesh(G.unit, frameMat), dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
    r.scale.set(0.022, l, 0.022); r.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0); r.rotation.z = Math.atan2(-dx, dy); bike.add(r);
  }
  bike.visible = false; root.add(bike);
  const el = document.createElement('div'); el.className = 'plabel'; el.textContent = name;
  const tag = new CSS2DObject(el); tag.position.y = 2.05; root.add(tag);
  scene.add(root);
  return { root, body, limbs, car, carMat, bike, frameMat, tag, el, shirt, ph: Math.random() * 6, samples: [], x: 0, y: 0, z: 0, a: 0, m: 0, v: 0, last: 0 };
}
function netDrop(pid) {
  const o = NET.others.get(pid); if (!o) return;
  NET.others.delete(pid); o.tag.removeFromParent(); o.el.remove(); scene.remove(o.root); if (o.coast) scene.remove(o.coast);
  // The geometry, skin and trim are shared; only these three materials belong to this avatar.
  o.shirt.dispose(); o.carMat.dispose(); o.frameMat.dispose();
}
function netClear() { for (const pid of [...NET.others.keys()]) netDrop(pid); }
function netDisposeAssets() {
  if (!NET_GEO) return;
  const resources = new Set([...Object.values(NET_GEO), ...Object.values(NET_GEO.car)]);
  NET_GEO = null;
  for (const value of resources) if (typeof value?.dispose === 'function') value.dispose();
}
function netLeave(session) {
  if (!PRESENCE_API || !session?.sid || !session?.key) return;
  try { Promise.resolve(PRESENCE_API.leave({ sid: session.sid, key: session.key })).catch(() => {}); } catch (_) {}
}
const netCurrent = generation => !DISPOSED && mode === 'walk' && NET.generation === generation;
async function netStart() {
  if (DISPOSED || mode !== 'walk' || !PRESENCE_API || NET.on || NET.busy) return;
  const generation = ++NET.generation;
  NET.busy = true;
  try {
    const r = await PRESENCE_API.join();
    if (!netCurrent(generation)) { netLeave(r); return; }
    NET.busy = false;
    if (!r?.sid || !r?.key) { NET.retry = performance.now() + 20000; return; }
    Object.assign(NET, { on: true, sid: r.sid, key: r.key, name: r.name, fail: 0, retry: 0, t: 1, shirt: Math.floor(Math.random() * NET_PAL.length), greeted: false });
    netHud();
  } catch (_) {
    if (netCurrent(generation)) { NET.busy = false; NET.retry = performance.now() + 20000; }
  }
}
function netStop() {
  netLeave(NET);
  NET.generation++;
  Object.assign(NET, { on: false, busy: false, inflight: false, sid: null, key: null, count: 0, fail: 0, retry: 0, t: 0 });
  netClear(); netHud();
}
async function netSync() {
  const generation = NET.generation, sid = NET.sid, key = NET.key;
  NET.inflight = true;
  try {
    const r = await PRESENCE_API.sync({ sid, key, s: netState().map((v, i) => (i === 4 || i === 5 ? v : Math.round(v * 100) / 100)), h: NET.hidden });
    if (!netCurrent(generation) || !NET.on || NET.sid !== sid) return;
    NET.inflight = false; NET.fail = 0;
    if (r) netReceive(r);
  } catch (_) {
    if (!netCurrent(generation) || !NET.on || NET.sid !== sid) return;
    NET.inflight = false;
    if (++NET.fail >= 4) { netStop(); NET.retry = performance.now() + 6000; }
  }
}
function netState() {
  const paused=walkMotionPaused();
  if (COAST.on && COAST.phase !== 'board') {
    const p = COASTER.pose(COASTER.sim.s, new THREE.Matrix4()).elements;
    return [p[12], p[13], p[14], Math.atan2(p[2], p[0]), 4, NET.shirt, paused ? 0 : COASTER.sim.v];
  }
  if (DRIVE.on) return [DRIVE.x, DRIVE.y, DRIVE.z, angDiff(DRIVE.a, 0), 2, nearestPal(DRIVE.bodyMat.color), paused?0:DRIVE.v];
  if (RIDE.on) return [RIDE.x, RIDE.y + RIDE.hop, RIDE.z, angDiff(RIDE.a, 0), 3, nearestPal(RIDE.frameMat.color), paused?0:RIDE.v];
  const W = WALK;
  return [W.x, W.y, W.z, Math.atan2(-Math.cos(W.yaw), -Math.sin(W.yaw)), W.swim ? 1 : 0, NET.shirt, paused?0:Math.hypot(W.vx, W.vz)];
}
// Metres round the track of a point on it, finer than the track's own samples.
function trackS(x, y, z) {
  const C = COASTER.C, s = COASTER.nearestS(x, y, z), i = Math.round(s / C.ds) % C.n * 3;
  return i / 3 * C.ds + clamp((x - C.pos[i]) * C.tan[i] + (y - C.pos[i + 1]) * C.tan[i + 1] + (z - C.pos[i + 2]) * C.tan[i + 2], -C.ds, C.ds);
}
// Someone else on the coaster rides a car of their own along the track. Where that would sit inside the train drawn
// here, only the name is shown.
function drawRemoteRider(o, A, B, k) {
  const L = COASTER.C.length, wrap = (d) => ((d % L) + L * 1.5) % L - L / 2, s = A.m === 4 ? A.s + wrap(B.s - A.s) * k : B.s, gap = wrap(COASTER.sim.s - s);
  if (!o.coast) { o.coast = COASTER.remoteCar(); o.coast.matrixAutoUpdate = false; scene.add(o.coast); }
  const e = COASTER.pose(s, o.coast.matrix).elements; o.coast.matrixWorldNeedsUpdate = true;
  o.coast.visible = coasterOpen() && (gap < -3.5 || gap > 20);
  o.x = e[12]; o.y = e[13]; o.z = e[14]; o.root.position.set(o.x, o.y, o.z);
}
function netReceive(r) {
  if (DISPOSED || !NET.on || mode !== 'walk') return;
  const now = performance.now();
  NET.count = r.n || 0;
  for (const e of r.p || []) {
    const [pid, name, x, y, z, a, m, c, v] = e;
    let o = NET.others.get(pid);
    if (!o) { o = makeAvatar(name); Object.assign(o, { x, y, z, a }); NET.others.set(pid, o); }
    o.samples.push({ t: now, x, y, z, a, m, c, v, s: m === 4 && COASTER ? trackS(x, y, z) : 0 }); if (o.samples.length > 10) o.samples.shift();
    o.last = now;
  }
  for (const [pid, o] of NET.others) if (now - o.last > 2500) netDrop(pid);
  if (!NET.greeted && NET.count > 1) { NET.greeted = true; toast(`已联机 · ${NET.count} 人在线`, 2600); }
  netHud();
}
function netHud() {
  if (DISPOSED) return;
  const show = mode === 'walk' && NET.on;
  $('#netChip').hidden = !show; $('#netCount').textContent = String(Math.max(1, NET.count));
  $('#walkNet').hidden = !PRESENCE_API; $('#walkNet').textContent = NET.hidden ? '已隐身' : '联机可见';
  $('#walkNet').setAttribute('aria-pressed', String(!NET.hidden));
}
function updateNet(dt) {
  if (DISPOSED || !PRESENCE_API) return;
  if (mode !== 'walk') { if (NET.on || NET.busy || NET.inflight) netStop(); return; }
  if (!NET.on) { if (!NET.busy && performance.now() > NET.retry) netStart(); return; }
  NET.t += dt;
  if (NET.t >= 0.25 && !NET.inflight) {
    NET.t = 0; void netSync();
  }
  // draw everyone 300 ms in the past, interpolated between the two updates around that moment
  const tr = performance.now() - 300, cp = camera.position;
  for (const o of NET.others.values()) {
    const S = o.samples; if (!S.length) continue;
    let A = S[S.length - 1], B = A, k = 1;
    if (tr <= S[0].t) { A = B = S[0]; }
    else for (let i = 0; i < S.length - 1; i++) if (S[i].t <= tr && S[i + 1].t >= tr) { A = S[i]; B = S[i + 1]; k = (tr - A.t) / Math.max(1, B.t - A.t); break; }
    o.x = A.x + (B.x - A.x) * k; o.y = A.y + (B.y - A.y) * k; o.z = A.z + (B.z - A.z) * k; o.a = A.a + angDiff(B.a, A.a) * k; o.v = A.v + (B.v - A.v) * k; o.m = B.m;
    o.root.position.set(o.x, o.y, o.z); o.root.rotation.y = -o.a;
    const mm = o.m, spd = Math.abs(o.v), up = mm === 4 && COASTER;
    if (up) drawRemoteRider(o, A, B, k); else if (o.coast) o.coast.visible = false;
    o.car.visible = mm === 2; o.bike.visible = mm === 3; o.body.visible = mm !== 2 && !up;
    if (mm === 2) o.carMat.color.set(NET_PAL[B.c % NET_PAL.length]);
    else o.shirt.color.set(NET_PAL[(mm === 3 ? B.c + 3 : B.c) % NET_PAL.length]);
    if (mm === 3) o.frameMat.color.set(NET_PAL[B.c % NET_PAL.length]);
    o.ph += dt * (mm === 3 ? spd / 0.8 : 2 + spd * 3.2);
    const sw = mm === 0 ? Math.sin(o.ph) * 0.5 * Math.min(1, spd / 1.6) : 0;
    o.body.position.set(mm === 3 ? -0.22 : 0, mm === 3 ? 0.12 : 0, 0); o.body.rotation.x = mm === 3 ? 0.35 : 0;
    o.limbs.forEach((l, i) => {
      const leg = i % 2 === 0, sd = i < 2 ? 1 : -1;
      if (mm === 3) l.rotation.x = leg ? -1.25 + Math.sin(o.ph + (sd > 0 ? 0 : Math.PI)) * 0.35 : -0.9;
      else if (mm === 1) l.rotation.x = leg ? Math.sin(o.ph * 2 + sd) * 0.3 : Math.sin(o.ph + (sd > 0 ? 0 : Math.PI)) * 1.6;
      else l.rotation.x = (leg ? 1 : -0.8) * sw * sd;
    });
    const d = Math.hypot(o.x - cp.x, o.z - cp.z);
    o.el.style.display = d < 80 && (!up || coasterOpen()) ? '' : 'none'; o.el.style.opacity = String(clamp(1.4 - d / 60, 0.25, 1));
  }
}
// ---- aiming and inspecting buildings ----
function placeOf(own) {
  const pl = PLACES.find((q) => q.bld && q.bld.includes(own)); if (pl) return pl;
  const b = BLD[own]; if (!b || !b.name) return null;
  return { name: b.name, cat: b.cls.cat || 'teach', bld: [own], x: b.c[0], z: b.c[1], h: b.h };
}
function walkAim() {
  const live = !WALK.trans && (WALK.locked || WALK.noLock || TOUCH);
  if (live && nearCoaster()) {
    if (!COAST.near) { COAST.near = true; DRIVE.near = RIDE.near = -1; WALK.vehKey = 'k'; WALK.aimOwn = -2; WALK.aim = null; $('#xhair').classList.add('on'); $('#xhint').hidden = false; $('#xhintName').textContent = COAST.rode ? '再坐一次' : '坐过山车'; }
    return;
  }
  COAST.near = false;
  let car = live ? nearCar() : -1, bike = live ? nearBike() : -1;
  if (car >= 0 && bike >= 0) {
    const ce = CARS.parkedM[car].elements, [bx, bz] = BIKE_SPOTS[bike];
    if (Math.hypot(ce[12] - WALK.x, ce[14] - WALK.z) - 1.2 < Math.hypot(bx - WALK.x, bz - WALK.z)) bike = -1; else car = -1;
  }
  const key = car >= 0 ? 'c' + car : bike >= 0 ? 'b' + bike : '';
  if (key !== WALK.vehKey) {
    WALK.vehKey = key; DRIVE.near = car; RIDE.near = bike;
    if (key) { WALK.aimOwn = -2; WALK.aim = null; $('#xhair').classList.add('on'); $('#xhint').hidden = false; $('#xhintName').textContent = car >= 0 ? '上车' : '骑车'; return; }
    WALK.aimOwn = -3;
  }
  if (key) return;
  let own = -1;
  if (!WALK.trans && (WALK.locked || WALK.noLock)) {
    ndc.set(0, 0); ray.setFromCamera(ndc, camera);
    const hit = pickRay(ray.ray), o = hit ? hit.object.userData.owner?.[hit.faceIndex] : null;
    if (o != null && o >= 0 && hit.distance < 90) own = o;
  }
  if (own === WALK.aimOwn) return;
  WALK.aimOwn = own; WALK.aim = own >= 0 ? placeOf(own) : null;
  $('#xhair').classList.toggle('on', Boolean(WALK.aim));
  $('#xhint').hidden = !WALK.aim; if (WALK.aim) $('#xhintName').textContent = WALK.aim.name;
}
function walkInspect(p = WALK.aim) {
  if (COAST.on) return;
  if (p === WALK.aim && COAST.near) { WALK.vehKey = null; enterCoaster(); return; }
  if (DRIVE.on) { exitCar(); return; }
  if (RIDE.on) { exitBike(); return; }
  if (p === WALK.aim && DRIVE.near >= 0) { enterCar(DRIVE.near); DRIVE.near = -1; WALK.vehKey = null; return; }
  if (p === WALK.aim && RIDE.near >= 0) { enterBike(RIDE.near); RIDE.near = -1; WALK.vehKey = null; return; }
  if (!p) return;
  select(p); WALK.inspect = true; WALK.zoomOn = false;
  walkUnlock(); walkHud();
}
function walkPick(e) {
  screenRay(e);
  const hit = pickRay(ray.ray), own = hit ? hit.object.userData.owner?.[hit.faceIndex] : null;
  return own != null && own >= 0 && hit.distance < 400 ? placeOf(own) : null;
}
// ---- pointer lock ----
const LOCK_EL = renderer.domElement;
const isLocked = () => LOCK_EL.getRootNode().pointerLockElement === LOCK_EL;
let lockAttempt = 0, lockPending = false;
function walkDragFallback() {
  if (DISPOSED || mode !== 'walk' || WALK.menu || WALK.noLock || isLocked()) return;
  WALK.noLock = true; WALK.locked = false; WALK.keys.clear(); WALK.zoomOn = false;
  LOCK_EL.focus({ preventScroll: true });
  walkHud();
  toast('当前浏览器无法锁定鼠标：拖动看四周，WASD 移动，Esc 退出', 5200);
}
async function walkLock() {
  walkAudioWake();
  if (DISPOSED || WALK.menu || WALK.noLock || mode !== 'walk' || isLocked() || lockPending) return;
  const attempt = ++lockAttempt;
  const current = () => attempt === lockAttempt && !DISPOSED && mode === 'walk' && !WALK.menu;
  lockPending = true;
  try {
    try { await LOCK_EL.requestPointerLock({ unadjustedMovement: true }); }
    catch (_) {
      if (!current()) return;
      try { await LOCK_EL.requestPointerLock(); }
      catch (_) { if (current()) walkDragFallback(); }
    }
    if ((DISPOSED || mode !== 'walk' || WALK.menu) && isLocked()) document.exitPointerLock();
  } finally {
    if (attempt === lockAttempt) lockPending = false;
  }
}
function walkUnlock() { lockAttempt++; lockPending = false; if (isLocked()) document.exitPointerLock(); }
function walkLockChange() {
  const l = isLocked();
  if (l && (DISPOSED || mode !== 'walk' || WALK.menu)) { document.exitPointerLock(); return; }
  if (WALK.locked && !l) WALK.unlockT = performance.now();
  WALK.locked = l;
  $('#app').classList.toggle('locked', l && mode === 'walk');
  if (l) {
    if (WALK.inspect && !$('#info').hidden) $('#infoClose').click(); WALK.inspect = false;
    if (!WALK.hinted && !COAST.on) { WALK.hinted = true; toast('WASD 移动 · 空格跳 · Shift 冲刺 · C 蹲 · E 查看 · Esc 暂停', 3600); }
  }
  else { WALK.keys.clear(); WALK.zoomOn = false; }
  walkHud();
}
// Promise-based requests are handled above, including the raw-input retry.
// Older implementations return void and report failure through this event only.
function walkLockError() { if (!lockPending) walkDragFallback(); }
on(document, 'pointerlockchange', walkLockChange);
on(document, 'pointerlockerror', walkLockError);
function walkHud() {
  const on = mode === 'walk';
  const veh = DRIVE.on || RIDE.on, coast = on && COAST.on;
  $('#app').classList.toggle('coasting', coast); $('#coastHud').hidden = !coast; $('#coastPauseLeave').hidden = !coast;
  $('#walkPause h3').textContent = coast ? '过山车已暂停' : '自由探索';
  $('#speedo').hidden = !(on && veh); $('#carExit').hidden = !(on && veh && TOUCH); $('#walkCrouch').hidden = on && veh;
  if(on&&veh&&walkMotionPaused())$('#speedo b').textContent='0';
  $('#drvGas').hidden = $('#drvBrake').hidden = true;
  $('#vehView').hidden = !(on && veh && TOUCH);
  $('#xhair').hidden = !on || WALK.menu || veh || coast || (!TOUCH && !WALK.noLock && !WALK.locked);
  $('#walkPause').hidden = !on || WALK.menu || WALK.noLock || WALK.locked;
  $('#walkPause').classList.toggle('mini', WALK.inspect);
  $('#walkbtns').hidden = $('#walkpad').hidden = !(on && TOUCH && !WALK.menu && !coast);
  $('#walkSettings').hidden = !on || WALK.locked;
  $('#walkSettings').setAttribute('aria-expanded', String(WALK.menu));
  $('#walkSound').setAttribute('aria-pressed', String(WALK.sound));
  $('#walkSound').textContent = WALK.sound ? '音效 开' : '音效 关';
  syncWalkAudio();
  if (!on || $('#xhair').hidden) { WALK.aimOwn = -1; WALK.aim = null; COAST.near = false; $('#xhair').classList.remove('on'); $('#xhint').hidden = true; }
}
function resetWalkInput() {
  WALK.keys.clear(); WALK.jumpBuf=0; WALK.zoomOn=false;
  DRIVE.gas=DRIVE.brake=false;
  for(const id of WALK_PTR.keys()){try{LOCK_EL.releasePointerCapture(id);}catch(_){}}
  WALK_PTR.clear(); stickEnd();
}
function openWalkSettings() {
  if(mode!=='walk'||WALK.menu)return;
  WALK.menu=true; walkUnlock(); resetWalkInput(); netHud(); walkHud();
  $('#walkSettingsPanel').showModal();
}
function closeWalkSettings(resume=false) {
  WALK.menu=false;
  const panel=$('#walkSettingsPanel');if(panel.open)panel.close();
  resetWalkInput();walkHud();
  if(resume&&mode==='walk'){
    if(WALK.inspect&&!$('#info').hidden)$('#infoClose').click();
    WALK.inspect=false;walkHud();LOCK_EL.focus({preventScroll:true});walkLock();
  }
}
function keepWalkSettingsFocus(e) {
  if(e.key!=='Tab')return;
  const panel=e.currentTarget,buttons=[...panel.querySelectorAll('button:not([disabled]):not([hidden])')];
  const first=buttons[0],last=buttons[buttons.length-1],active=panel.getRootNode().activeElement;
  if(!first)return;
  if(e.shiftKey&&active===first){e.preventDefault();last.focus();}
  else if(!e.shiftKey&&active===last){e.preventDefault();first.focus();}
}
// ---- footsteps (synthesized, no audio files) ----
let AUD = null, GROUND_CTX = null;
function syncWalkAudio() {
  if(!AUD)return;
  const enabled=WALK.sound&&mode==='walk'&&!walkMotionPaused()&&!document.hidden;
  AUD.out.gain.setTargetAtTime(enabled ? .5 : 0,AUD.C.currentTime,.02);
}
on(document, 'visibilitychange', syncWalkAudio);
function walkAudioWake() {
  if (AUD === false || !WALK.sound) return;
  if (!AUD) {
    try {
      const C = new (window.AudioContext || window.webkitAudioContext)();
      const n = Math.floor(C.sampleRate * 0.3), buf = C.createBuffer(1, n, C.sampleRate), d = buf.getChannelData(0);
      let b = 0; for (let i = 0; i < n; i++) { b = b * 0.55 + (Math.random() * 2 - 1) * 0.45; d[i] = b * Math.pow(1 - i / n, 3); }
      const out = C.createGain(); out.gain.value = 0; out.connect(C.destination);
      AUD = { C, buf, out };
    } catch (_) { AUD = false; return; }
  }
  if (AUD.C.state === 'suspended') AUD.C.resume().catch(() => { });
  syncWalkAudio();
}
function walkAudioClose() { coasterSound(false); if (AUD) AUD.C.close().catch(() => { }); AUD = null; }
function surfaceHard() {
  const W = WALK;
  if (W.y > 0.05 || onBridge(W.x, W.z) || hardCourtAt(W.x,W.z)) return true;
  try {
    GROUND_CTX ||= GROUND.canvas.getContext('2d');
    const px = Math.floor((W.x - REG.x0) / REGW * GROUND.canvas.width), py = Math.floor((W.z - REG.z0) / REGH * GROUND.canvas.height);
    const [r, g, b] = GROUND_CTX.getImageData(px, py, 1, 1).data;
    return !(g > r * 1.06 && g > b * 1.12);
  } catch (_) { return true; }
}
function walkSound(kind, k = 1) {
  if (!WALK.sound || !AUD || AUD.C.state !== 'running') return;
  if (kind === 'bell') {
    const { C, out } = AUD, t = C.currentTime;
    for (const [f0, t0] of [[2350, 0], [2350, 0.16]]) for (const f of [f0, f0 * 1.5]) {
      const o = C.createOscillator(), g = C.createGain(); o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + t0); g.gain.exponentialRampToValueAtTime(f === f0 ? 0.22 : 0.08, t + t0 + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + t0 + 0.9);
      o.connect(g); g.connect(out); o.start(t + t0); o.stop(t + t0 + 0.95);
    }
    return;
  }
  if (kind === 'tick') {
    const { C, out } = AUD, t = C.currentTime, o = C.createOscillator(), g = C.createGain(); o.type = 'square'; o.frequency.value = 3200;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.03 * k, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.025);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.03);
    return;
  }
  if (kind === 'splash' || kind === 'stroke' || kind === 'bump') {
    const { C, buf, out } = AUD, t = C.currentTime, src = C.createBufferSource(), fl = C.createBiquadFilter(), g = C.createGain();
    const len = kind === 'splash' ? 0.7 : kind === 'bump' ? 0.25 : 0.32;
    src.buffer = buf; src.playbackRate.value = kind === 'bump' ? 0.5 : kind === 'splash' ? 0.6 : 0.9; src.loop = kind === 'splash';
    fl.type = kind === 'bump' ? 'lowpass' : 'bandpass'; fl.frequency.value = kind === 'bump' ? 220 : kind === 'splash' ? 900 : 1300; fl.Q.value = 0.7;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime((kind === 'splash' ? 0.7 : kind === 'bump' ? 0.9 : 0.22) * k, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    src.connect(fl); fl.connect(g); g.connect(out); src.start(t); src.stop(t + len + 0.05);
    return;
  }
  const { C, buf, out } = AUD, t = C.currentTime, hard = surfaceHard();
  const src = C.createBufferSource(), fl = C.createBiquadFilter(), g = C.createGain();
  src.buffer = buf; src.playbackRate.value = (hard ? 1.3 : 0.8) * (0.9 + Math.random() * 0.2);
  fl.type = hard ? 'bandpass' : 'lowpass'; fl.frequency.value = hard ? 1500 + Math.random() * 600 : 900 + Math.random() * 300; fl.Q.value = hard ? 1.4 : 0.6;
  const v = (kind === 'land' ? 0.6 : kind === 'jump' ? 0.22 : 0.16 + 0.16 * k) * (hard ? 1 : 0.8), len = kind === 'land' ? 0.22 : hard ? 0.09 : 0.16;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  src.connect(fl); fl.connect(g); g.connect(out); src.start(t); src.stop(t + len + 0.02);
  if (kind === 'land' || hard) {
    const o = C.createOscillator(), og = C.createGain();
    o.frequency.setValueAtTime(kind === 'land' ? 110 : 150, t); o.frequency.exponentialRampToValueAtTime(50, t + 0.08);
    og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(v * 0.5, t + 0.005); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    o.connect(og); og.connect(out); o.start(t); o.stop(t + 0.12);
  }
}
// ---- input ----
LOCK_EL.addEventListener('mousemove', (e) => {
  if (mode !== 'walk' || WALK.menu || !WALK.locked || WALK.trans) return;
  const mx = e.movementX || 0, my = e.movementY || 0;
  if (Math.abs(mx) > 400 || Math.abs(my) > 400) return; // some browsers send one bogus jump right after locking
  const k = WALK.sens * camera.fov / WALK_FOV;
  if (COAST.on) { vehicleLook(COAST, mx, my, k); return; }
  if (RIDE.on) { vehicleLook(RIDE, mx, my, k); return; }
  if (DRIVE.on) { vehicleLook(DRIVE, mx, my, k); return; }
  WALK.yaw -= mx * k; WALK.pitch = clamp(WALK.pitch - my * k, -1.5, 1.5); WALK.faceYaw = null;
});
const WALK_PTR = new Map();
const STICK_R = 52;
let stickC = null, stickId = null;
function stickAt(x, y, start) {
  const pad = $('#walkpad');
  if (start) {
    const pr = pad.parentElement.getBoundingClientRect();
    stickC = { x, y }; pad.style.left = (x - pr.left - pad.offsetWidth / 2) + 'px'; pad.style.top = (y - pr.top - pad.offsetHeight / 2) + 'px'; pad.style.bottom = 'auto';
    pad.classList.add('on');
  }
  let dx = (x - stickC.x) / STICK_R, dy = (y - stickC.y) / STICK_R; const l = Math.hypot(dx, dy);
  WALK.padRun = l > 1.25 && dy < -0.6 * l;
  if (l > 1) { dx /= l; dy /= l; }
  WALK.pad.x = dx; WALK.pad.y = dy;
  $('#walknub').style.transform = `translate(${dx * 36}px, ${dy * 36}px)`;
  pad.classList.toggle('run', WALK.padRun);
}
function stickEnd() {
  const pad = $('#walkpad');
  stickC = null; stickId = null; WALK.pad.x = WALK.pad.y = 0; WALK.padRun = false;
  pad.style.left = pad.style.top = pad.style.bottom = ''; pad.classList.remove('on', 'run'); $('#walknub').style.transform = '';
}
LOCK_EL.addEventListener('pointerdown', (e) => {
  if (mode !== 'walk' || WALK.menu) return;
  if (e.pointerType === 'mouse' && !WALK.noLock) {
    if (!WALK.locked) { walkLock(); return; }
    if (e.button === 0) walkInspect(); else if (e.button === 2) WALK.zoomOn = true;
    return;
  }
  walkAudioWake();
  const r = LOCK_EL.getBoundingClientRect();
  const stick = e.pointerType === 'touch' && stickId == null && !COAST.on && e.clientX - r.left < r.width * 0.42;
  WALK_PTR.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now(), stick });
  if (stick) { stickId = e.pointerId; stickAt(e.clientX, e.clientY, true); }
  try { LOCK_EL.setPointerCapture(e.pointerId); } catch (_) { }
});
LOCK_EL.addEventListener('pointermove', (e) => {
  if (mode !== 'walk' || WALK.menu) return;
  const p = WALK_PTR.get(e.pointerId); if (!p) return;
  if (p.stick) { stickAt(e.clientX, e.clientY); return; }
  const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
  if (WALK.trans) return;
  const k = (e.pointerType === 'touch' ? 0.0052 : 0.0035) * camera.fov / WALK_FOV;
  if (COAST.on) { vehicleLook(COAST, dx, dy, k); return; }
  if (RIDE.on) { vehicleLook(RIDE, dx, dy, k); return; }
  if (DRIVE.on) { vehicleLook(DRIVE, dx, dy, k); return; }
  WALK.yaw -= dx * k; WALK.pitch = clamp(WALK.pitch - dy * k, -1.5, 1.5); WALK.faceYaw = null;
});
function walkPointerEnd(e) {
  if (e.pointerType === 'mouse' && e.button === 2) WALK.zoomOn = false;
  const p = WALK_PTR.get(e.pointerId); if (!p) return;
  WALK_PTR.delete(e.pointerId);
  if (p.stick) { stickEnd(); return; }
  if (mode !== 'walk' || e.type !== 'pointerup') return;
  if (Math.hypot(e.clientX - p.x0, e.clientY - p.y0) < 8 && performance.now() - p.t0 < 300) { const pl = walkPick(e); if (pl) walkInspect(pl); }
}
LOCK_EL.addEventListener('pointerup', walkPointerEnd);
LOCK_EL.addEventListener('pointercancel', walkPointerEnd);
LOCK_EL.addEventListener('wheel', (e) => {
  if (mode !== 'walk' || WALK.menu) return;
  e.preventDefault();
  WALK.fov = clamp(WALK.fov * (1 + clamp(e.deltaY, -200, 200) * 0.0011), 40, 90);
}, { passive: false });
const keyTarget = (e) => (e.composedPath ? e.composedPath()[0] : e.target);
on(window, 'keydown', (e) => {
  if (mode !== 'walk' || WALK.menu) return;
  const t = keyTarget(e); if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
  // With pointer lock the browser's own Esc releases the mouse and pauses; Esc again leaves exploration.
  if (e.code === 'Escape' && COAST.on && WALK.noLock) { e.preventDefault(); openWalkSettings(); return; } // no mouse to release: settings are the pause
  if (e.code === 'Escape') { if (!WALK.locked && performance.now() - WALK.unlockT > 400) setMode('orbit'); return; }
  if (t && (/^(BUTTON|SUMMARY|A)$/.test(t.tagName) || t.isContentEditable) && !(COAST.on && /^Key/.test(e.code))) return;
  const live = WALK.locked || WALK.noLock;
  if (COAST.on) {
    if (/^(Space|Arrow)/.test(e.code)) e.preventDefault();
    if (!live || e.repeat) return;
    if (e.code === 'KeyE' || e.code === 'KeyF') leaveCoaster(); else if (e.code === 'KeyV') nextCoasterView(); else if (e.code === 'Space' || e.code === 'Enter') coasterAgain();
    return;
  }
  if (e.code === 'KeyE' || e.code === 'KeyF') { if (live && !e.repeat) walkInspect(); return; }
  if (RIDE.on && e.code === 'KeyV' && !e.repeat) { RIDE.cam = RIDE.cam === 'fp' ? 'chase' : 'fp'; RIDE.camYaw = 0; RIDE.camW = RIDE.a + Math.PI; RIDE.camPitch = RIDE.cam === 'fp' ? -0.14 : 0.24; RIDE.lookT = 9; return; }
  if (RIDE.on && e.code === 'KeyB' && !e.repeat) { walkSound('bell'); return; }
  if (DRIVE.on && e.code === 'KeyV' && !e.repeat) { DRIVE.cam = DRIVE.cam === 'chase' ? 'seat' : 'chase'; DRIVE.camYaw = 0; DRIVE.camW = DRIVE.a + Math.PI; DRIVE.camPitch = DRIVE.cam === 'chase' ? 0.2 : 0; DRIVE.lookT = 9; return; }
  if (e.code === 'Space') { e.preventDefault(); if (DRIVE.on) { if (live) WALK.keys.add('Space'); return; } if (live && !e.repeat) WALK.jumpBuf = 0.15; return; }
  if (!live) return;
  WALK.keys.add(e.code);
  if (/^Arrow/.test(e.code)) e.preventDefault();
});
on(window, 'keyup', (e) => WALK.keys.delete(e.code));
on(window, 'blur', () => { WALK.keys.clear(); WALK.zoomOn = false; });
$('#walkJump').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); WALK.jumpBuf = 0.15; if (DRIVE.on) WALK.keys.add('Space'); walkAudioWake(); });
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('#walkJump').addEventListener(ev, () => WALK.keys.delete('Space'));
$('#carExit').addEventListener('click', () => { exitCar(); exitBike(); });
$('#coastView').addEventListener('click', nextCoasterView);
$('#coastExit').addEventListener('click', leaveCoaster);
$('#coastLeave').addEventListener('click', leaveCoaster);
$('#coastAgain').addEventListener('click', coasterAgain);
$('#coastPauseLeave').addEventListener('click', () => { leaveCoaster(); walkLock(); });
$('#vehView').addEventListener('click', () => {
  const S = DRIVE.on ? DRIVE : RIDE.on ? RIDE : null; if (!S) return;
  S.cam = S.cam === 'chase' ? (S === DRIVE ? 'seat' : 'fp') : 'chase'; S.camYaw = 0; S.camW = S.a + Math.PI; S.camPitch = S.cam === 'chase' ? (S === DRIVE ? 0.2 : 0.24) : (S === DRIVE ? 0 : -0.14); S.lookT = 9;
});
for (const [id, key] of [['#drvGas', 'gas'], ['#drvBrake', 'brake']]) {
  const el = $(id);
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); DRIVE[key] = true; walkAudioWake(); try { el.setPointerCapture(e.pointerId); } catch (_) { } });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, () => { DRIVE[key] = false; });
}
$('#walkCrouch').addEventListener('click', (e) => { WALK.crouchOn = !WALK.crouchOn; e.currentTarget.setAttribute('aria-pressed', String(WALK.crouchOn)); });
$('#xhint').addEventListener('click', () => walkInspect());
$('#walkResume').addEventListener('click', () => walkLock());
$('#walkExit').addEventListener('click', () => setMode('orbit'));
$('#walkSettings').addEventListener('click', openWalkSettings);
$('#walkSettingsPause').addEventListener('click', openWalkSettings);
$('#walkSettingsDone').addEventListener('click', () => closeWalkSettings(true));
$('#walkSettingsExit').addEventListener('click', () => {
  setMode('orbit');
  LOCK_EL.focus({preventScroll:true});
});
$('#walkSettingsPanel').addEventListener('cancel', e => {e.preventDefault();closeWalkSettings(true);});
$('#walkSettingsPanel').addEventListener('keydown', keepWalkSettingsFocus);
CLEANUP.push(()=>{const panel=$('#walkSettingsPanel');if(panel?.open)panel.close();});
$('#walkNet').addEventListener('click', () => { NET.hidden = !NET.hidden; netHud(); toast(NET.hidden ? '已隐身：别人看不到你，你仍能看到别人' : '联机可见：附近的同学能看到你', 2200); });
$('#walkSound').addEventListener('click', (e) => {
  WALK.sound = !WALK.sound;
  if(WALK.sound){if(DRIVE.on)driveSound(true);else walkAudioWake();}else syncWalkAudio();
  e.currentTarget.setAttribute('aria-pressed', String(WALK.sound)); e.currentTarget.textContent = WALK.sound ? '音效 开' : '音效 关';
});
let TOUR = null;
function tourStops() {
  const lib = byName(/^图书馆$/), adm = byName(/^行政楼$/);
  const S = (title, text, cam, tgt) => ({ title, text, cam: new THREE.Vector3(...cam), tgt: new THREE.Vector3(...tgt) });
  return [
    S('正门 · 龙眠大道 639 号', '地铁 1 号线终点站就在门外。校名石墙刻着官方书法校名，墙后七根灯柱高低错落，三座圆洞景墙沿中轴通向镜湖。', [-403.4, 5, 316.3], [-382.2, 8, 289.5]),
    S('镜湖', '进门第一眼看到的湖。西岸是行政楼与会议中心，湖心三座小岛，岸边垂柳与樱花。', [-470, 48, 210], [-300, 4, 20]),
    S('中心广场与图书馆', '图书馆主楼 7 层，楼顶北侧立着“中国药科大学”红字；柱廊裙房前是宽阔台阶，西侧是药学博物馆的深灰石墙。', lib ? [lib.front.x * 0.4 + lib.c[0] * 0.6 - 25, 14, lib.front.z * 0.4 + lib.c[1] * 0.6 + 55] : [-240, 12, 40], lib ? [lib.c[0], 16, lib.c[1]] : [-160, 14, -60]),
    S('教学楼 A–E', '求知、求实、求真、求新、求同五栋教学楼沿镜湖东侧一字排开，中间的求真楼面朝校内河道，临河的白顶楼梯塔高出屋面。', [-330, 95, 300], [-110, 10, 70]),
    S('校内河道', '河道两岸是深灰面砖的学院科研楼群，石拱桥跨河而过，东岸有木平台和灯柱。', [10, 22, 170], [120, 8, -110]),
    S('明湖', '带状湖泊自东北向西南蜿蜒，湖心有岛，北岸蓝色健身步道。', [80, 80, -170], [-120, 0, -360]),
    S('兴药楼（新大楼）', '两个“A”形翼楼在西侧交汇，中庭分别覆盖玻璃天窗与光伏板；东侧三条白色弧形楼面向明湖与卵石纹广场。', [110, 150, -520], [-145, 0, -585]),
    ...(coasterOpen() ? [coasterStop(S)] : []),
    S('药用植物园', '校园北部的植物园分东西两区，东区有展示温室。', [180, 90, -540], [340, 4, -720]),
    S('学生公寓', '文萃、文轩、文菁、文澜、文枢、文昌、文思、文德等苑组团，一、二食堂位于组团之间。', [560, 120, 40], [300, 10, -150]),
    S('体育场', '蓝色塑胶跑道的田径场，西侧看台上方是连续拱形的白色膜结构顶棚。', [292, 12, 566], [150, 12, 540]),
    S('校园全景', '江宁校区总体规划占地两千余亩，2012 年 5 月建成启用，成为中国药科大学的中心校区。', [-1000, 820, 980], [-60, 0, -180]),
  ];
}
// Look across the lake at the loop, wherever the layout puts it.
function coasterStop(S) {
  const C = COASTER.C; let hi = -1;
  for (let i = 0; i < C.n; i++) if (C.section[i].loop && (hi < 0 || C.pos[i * 3 + 1] > C.pos[hi * 3 + 1])) hi = i;
  const [x, y, z] = hi < 0 ? COASTER.labelAt : C.pos.subarray(hi * 3, hi * 3 + 3);
  return S(COASTER_INFO.name, '只存在于这个三维校园里的虚构过山车：从兴药楼东侧出发，翻过明湖上的立环，再绕遍整个校园。走到站台就能坐。', [x + 78, y + 16, z + 62], [x, y * 0.6, z]);
}
// The running clock stands still during the tour, in daylight; one the visitor has set by hand stays where it is.
function startTour() {
  TOUR = { stops: tourStops(), i: -1, t: 0, phase: 'move', hour };
  if (autoTime && (hour < 8 || hour > 16.5)) { hour = 10.5; $('#time').value = hour; applyTime(); }
  $('#tourDots').replaceChildren(...TOUR.stops.map(() => elt('i')));
  nextStop(); $('#tourcap').hidden = false;
}
function nextStop() {
  TOUR.i++; if (TOUR.i >= TOUR.stops.length) { stopTour(); setMode('orbit'); return; }
  const s = TOUR.stops[TOUR.i];
  $('#tourTitle').textContent = s.title; $('#tourText').textContent = s.text;
  [...$('#tourDots').children].forEach((d, k) => d.classList.toggle('on', k === TOUR.i));
  flyTo(s.cam, s.tgt, TOUR.i === 0 ? 2.5 : 5.5, () => { TOUR.phase = 'dwell'; TOUR.t = 0; });
  TOUR.phase = 'move';
}
function stopTour() { if (TOUR && autoTime && hour !== TOUR.hour) { hour = TOUR.hour; $('#time').value = hour; applyTime(); } TOUR = null; tween = null; $('#tourcap').hidden = true; }

function setMode(m, at) {
  if (m === mode && m !== 'tour') return;
  const prev = mode; mode = m; spin = null;
  ['orbit', 'walk', 'tour'].forEach((k) => $('#m-' + k).setAttribute('aria-pressed', String(k === m)));
  $('#walkBtn').setAttribute('aria-pressed', String(m === 'walk'));
  if (prev === 'tour' && m !== 'tour') stopTour();
  if ((m === 'tour' || (m === 'walk' && TOUCH)) && !$('#info').hidden) $('#infoClose').click(); // the card would cover the caption, or the stick
  if (m === 'walk') {
    tween = null; controls.enabled = false;
    if (MEAS.on) measureSet(false);
    const e = at || walkEntry();
    WALK.fov = WALK_FOV; enterWalk(e.x, e.z, e.yaw);
    $('#app').classList.add('walking');
    if (innerWidth <= 760 || innerHeight <= 500) setSidebar(false);
    walkHud();
    if (TOUCH) toast('左侧拖动移动，推出圈外冲刺 · 右侧拖动看四周 · 点建筑查看', 5200);
    else if (WALK.noLock) toast('拖动看四周 · WASD 移动 · 空格跳 · Shift 冲刺 · Esc 退出', 5200);
    else walkLock();
    return;
  }
  controls.enabled = true;
  if (prev === 'walk') {
    closeWalkSettings(false);
    netStop();
    exitCoaster(); if (DRIVE.on) exitCar(); if (RIDE.on) exitBike(); setUnderwater(false);
    walkUnlock(); $('#app').classList.remove('walking', 'locked');
    WALK.keys.clear(); WALK.inspect = false; WALK.zoomOn = false; WALK.crouchOn = false;
    $('#walkCrouch').setAttribute('aria-pressed', 'false'); stickEnd(); walkHud(); walkAudioClose();
    const [fx, fz] = walkForward(), tgt = new THREE.Vector3(WALK.x + fx * 14, 0, WALK.z + fz * 14);
    camera.fov = 50; camera.updateProjectionMatrix();
    flyTo(new THREE.Vector3(tgt.x - fx * 120, 90, tgt.z - fz * 120), tgt, 1.4);
  }
  if (m === 'tour') startTour();
}

const mini = $('#minimap'), mctx = mini.getContext('2d');
let MINIBASE = null, MINITRACK = null;
function buildMinimap() {
  const c = mkCanvas(mini.width, mini.height), g = c.getContext('2d');
  g.drawImage(GROUND.canvas, 0, 0, c.width, c.height);
  const sx = c.width / REGW, sz = c.height / REGH;
  g.setTransform(sx, 0, 0, sz, -REG.x0 * sx, -REG.z0 * sz);
  g.fillStyle = 'rgba(40,44,48,.85)';
  for (const b of BLD) { if (b.extra?.special === 'xueyuan') continue; for (const p of b.parts || [b.p]) { g.beginPath(); tracePoly(g, p); g.fill(); } }
  for (const p of XY_PODS) { g.beginPath(); tracePoly(g, p.p); g.fill(); }
  for (const l of XY_LINKS) { g.beginPath(); tracePoly(g, l); g.fill(); }
  g.strokeStyle = 'rgba(179,65,43,.9)'; g.lineWidth = 4; g.beginPath(); tracePoly(g, CAMPUS); g.stroke();
  MINIBASE = c;
}
function drawMinimap() {
  if (!MINIBASE) return;
  mctx.setTransform(1, 0, 0, 1, 0, 0); mctx.drawImage(MINIBASE, 0, 0);
  const sx = mini.width / REGW, sz = mini.height / REGH;
  const px = (camera.position.x - REG.x0) * sx, pz = (camera.position.z - REG.z0) * sz;
  const dir = new THREE.Vector3(); camera.getWorldDirection(dir); const a = Math.atan2(dir.z, dir.x);
  const tx = controls.target.x, tz = controls.target.z, range = clamp(camera.position.distanceTo(controls.target) * 0.9, 60, 900);
  mctx.save(); mctx.translate((tx - REG.x0) * sx, (tz - REG.z0) * sz); mctx.rotate(a);
  mctx.fillStyle = 'rgba(255,255,255,.22)'; mctx.beginPath(); mctx.moveTo(0, 0); mctx.arc(0, 0, range * sx, -0.5, 0.5); mctx.closePath(); mctx.fill();
  mctx.restore();
  if (coasterOpen()) {
    if (!MINITRACK) { MINITRACK = new Path2D(); for (const [x, z] of COASTER.outline) MINITRACK.lineTo((x - REG.x0) * sx, (z - REG.z0) * sz); MINITRACK.closePath(); }
    const e = COASTER.cars[0].matrix.elements;
    mctx.lineJoin = 'round'; mctx.lineWidth = 4; mctx.strokeStyle = 'rgba(255,255,255,.75)'; mctx.stroke(MINITRACK); mctx.lineWidth = 2; mctx.strokeStyle = '#e0342c'; mctx.stroke(MINITRACK);
    mctx.fillStyle = '#e0342c'; mctx.strokeStyle = '#fff'; mctx.beginPath(); mctx.arc((e[12] - REG.x0) * sx, (e[14] - REG.z0) * sz, 5, 0, 7); mctx.fill(); mctx.stroke();
  }
  mctx.fillStyle = '#e2553a'; mctx.strokeStyle = '#fff'; mctx.lineWidth = 2;
  mctx.save(); mctx.translate(clamp(px, 4, mini.width - 4), clamp(pz, 4, mini.height - 4)); mctx.rotate(a);
  mctx.beginPath(); mctx.moveTo(9, 0); mctx.lineTo(-6, -6); mctx.lineTo(-3, 0); mctx.lineTo(-6, 6); mctx.closePath(); mctx.fill(); mctx.stroke(); mctx.restore();
}
mini.addEventListener('click', (e) => {
  const r = mini.getBoundingClientRect(), x = clamp(REG.x0 + (e.clientX - r.left) / r.width * REGW, -700, 870), z = clamp(REG.z0 + (e.clientY - r.top) / r.height * REGH, -1060, 845);
  if (mode === 'walk') { enterWalk(x, z, WALK.yaw, { dur: 1.6 }); return; }
  if (mode === 'tour') setMode('orbit');
  const off = camera.position.clone().sub(controls.target);
  flyTo(new THREE.Vector3(x, 0, z).add(off), new THREE.Vector3(x, 0, z), 1.2);
});
function updateHud() {
  const d = new THREE.Vector3(); camera.getWorldDirection(d);
  const brg = Math.atan2(d.x, -d.z) * 180 / Math.PI;
  $('#needle').style.transform = `rotate(${-brg}deg)`;
  const dist = camera.position.distanceTo(controls.target);
  if (mode === 'orbit') $('#dim').textContent = (camera.position.y-controls.target.y)/dist > 0.97 ? '3D' : '2D';
  const mpp = 2 * dist * Math.tan(camera.fov * Math.PI / 360) / stage.clientHeight;
  const nice = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((n) => n / mpp > 50) || 1000;
  $('#scaleBar').style.width = Math.round(nice / mpp) + 'px'; $('#scaleTxt').textContent = nice >= 1000 ? '1 km' : nice + ' m';
}
let toastT = 0;
function toast(msg, ms = 3800) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false; t.classList.remove('out');
  clearTimeout(toastT); toastT = setTimeout(() => { t.classList.add('out'); setTimeout(() => { t.hidden = true; }, 400); }, ms);
}
$('#compass').addEventListener('click', () => {
  if (mode === 'walk') { WALK.faceYaw = 0; return; }
  if (mode === 'tour') setMode('orbit');
  const t = controls.target.clone(), off = camera.position.clone().sub(t), hd = Math.hypot(off.x, off.z);
  flyTo(new THREE.Vector3(t.x, camera.position.y, t.z + hd), t, 1.0);
});

const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
let downXY = null;
const activePointers = new Set();
const GROUND_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function screenRay(e) { const r = renderer.domElement.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(ndc, camera); }
function groundPoint(e) { screenRay(e); const hit = pickRay(ray.ray); if (hit) return hit.point.clone(); const p = new THREE.Vector3(); return ray.ray.intersectPlane(GROUND_PLANE, p) ? p : null; }
const MEAS = { on: false, pts: [], line: null, lbls: [] };
function measureClear() {
  if (MEAS.line) { scene.remove(MEAS.line); MEAS.line.geometry.dispose(); MEAS.line = null; }
  for (const l of MEAS.lbls) scene.remove(l);
  MEAS.lbls = []; MEAS.pts = [];
}
function measureSet(on) {
  MEAS.on = on; $('#measure').setAttribute('aria-pressed', String(on)); stage.classList.toggle('cross', on);
  if (!on) measureClear(); else { if (mode !== 'orbit') setMode('orbit'); toast('依次点击地面测量距离，再按一次按钮结束'); }
}
function measureAdd(p) {
  MEAS.pts.push(p.clone().setY(p.y + 0.6));
  if (MEAS.line) { scene.remove(MEAS.line); MEAS.line.geometry.dispose(); }
  const g = new THREE.BufferGeometry().setFromPoints(MEAS.pts);
  MEAS.line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: '#0a84ff', depthTest: false, transparent: true }));
  MEAS.line.renderOrder = 20; scene.add(MEAS.line);
  const dot = document.createElement('div'); dot.className = 'measure-lbl'; dot.appendChild(document.createElement('span'));
  let tot = 0; for (let i = 1; i < MEAS.pts.length; i++) tot += Math.hypot(MEAS.pts[i].x - MEAS.pts[i - 1].x, MEAS.pts[i].z - MEAS.pts[i - 1].z);
  dot.firstChild.textContent = MEAS.pts.length === 1 ? '起点' : (tot >= 1000 ? (tot / 1000).toFixed(2) + ' km' : Math.round(tot) + ' m');
  for (const l of MEAS.lbls) l.element.classList.remove('total');
  if (MEAS.pts.length > 1) dot.classList.add('total');
  const o = new CSS2DObject(dot); o.center.set(0, 0); o.position.copy(MEAS.pts[MEAS.pts.length - 1]); scene.add(o); MEAS.lbls.push(o);
}
$('#measure').addEventListener('click', () => measureSet(!MEAS.on));
on(window, 'keydown', (e) => { if (e.code === 'Escape' && MEAS.on) measureSet(false); });
function zoomBy(k) {
  if (mode === 'walk') { WALK.fov = clamp(WALK.fov * (k < 1 ? 0.82 : 1.2), 34, 80); return; }
  if (mode === 'tour') setMode('orbit');
  const off = camera.position.clone().sub(controls.target), d = clamp(off.length() * k, controls.minDistance, controls.maxDistance);
  flyTo(controls.target.clone().add(off.setLength(d)), controls.target.clone(), 0.5);
}
$('#zIn').addEventListener('click', () => zoomBy(0.55));
$('#zOut').addEventListener('click', () => zoomBy(1.8));
$('#dim').addEventListener('click', () => {
  if (mode !== 'orbit') setMode('orbit');
  const t = controls.target.clone(), off = camera.position.clone().sub(t), d = off.length();
  const flat = off.y / d > 0.97;
  let pos;
  if (flat) { pos = new THREE.Vector3(t.x, t.y + d * Math.sin(0.9), t.z + d * Math.cos(0.9)); $('#dim').textContent = '2D'; }
  else { pos = new THREE.Vector3(t.x, t.y + d, t.z + 0.01); $('#dim').textContent = '3D'; }
  flyTo(pos, t, 0.9);
});
renderer.domElement.addEventListener('dblclick', (e) => {
  if (mode !== 'orbit' || MEAS.on) return;
  const p = groundPoint(e); if (!p) return;
  const off = camera.position.clone().sub(controls.target), d = Math.max(controls.minDistance, off.length() * 0.45);
  flyTo(p.clone().add(off.setLength(d)), p, 0.8);
});
let hoverT = 0;
renderer.domElement.addEventListener('pointermove', (e) => {
  if (mode !== 'orbit' || e.buttons || MEAS.on || TOUCH) return;
  const now = performance.now(); if (now - hoverT < 90) return;
  hoverT = now; screenRay(e);
  const hit = pickRay(ray.ray), own = hit ? hit.object.userData.owner?.[hit.faceIndex] : -1;
  stage.classList.toggle('pointer', own != null && own >= 0);
});
renderer.domElement.addEventListener('pointerdown', (e) => { if (mode === 'orbit' && e.button === 0 && !MEAS.on) stage.classList.add('grabbing'); });
on(window, 'pointerup', () => stage.classList.remove('grabbing'));
renderer.domElement.addEventListener('pointerdown', (e) => {
  activePointers.add(e.pointerId);
  if (activePointers.size === 1 && e.button === 0) downXY = {x:e.clientX,y:e.clientY,id:e.pointerId,dragged:false};
  else downXY = null;
  if (mode === 'tour') setMode('orbit');
});
renderer.domElement.addEventListener('pointermove', e => { if (downXY && Math.hypot(e.clientX-downXY.x,e.clientY-downXY.y)>5) downXY.dragged=true; });
renderer.domElement.addEventListener('pointercancel', e => { activePointers.delete(e.pointerId); downXY=null; });
renderer.domElement.addEventListener('pointerup', (e) => {
  activePointers.delete(e.pointerId);
  const tap = downXY; downXY = null;
  if (!tap || tap.id!==e.pointerId || tap.dragged || e.button!==0 || activePointers.size || mode !== 'orbit') return;
  if (MEAS.on) { const p = groundPoint(e); if (p) measureAdd(p); return; }
  screenRay(e);
  const hit = pickRay(ray.ray);
  if (!hit) return;
  const own = hit.object.userData.owner?.[hit.faceIndex];
  if (own == null || own < 0) return;
  const b = BLD[own];
  const p = PLACES.find((q) => q.bld && q.bld.includes(own));
  if (p) select(p);
  else select({ name: b.name || '未命名建筑', cat: b.cls.cat || 'teach', bld: [own], x: b.c[0], z: b.c[1], h: b.h });
});
$('#m-orbit').addEventListener('click', () => setMode('orbit'));
$('#m-walk').addEventListener('click', () => setMode('walk'));
$('#walkBtn').addEventListener('click', () => setMode(mode === 'walk' ? 'orbit' : 'walk'));
$('#infoWalk').addEventListener('click', () => { if (!selected) return; if (mode === 'walk') { walkToPlace(selected); if (TOUCH) $('#infoClose').click(); } else { const f = placeFront(selected); setMode('walk', f); } });
$('#m-tour').addEventListener('click', () => { if (mode === 'tour') { setMode('orbit'); return; } setMode('orbit'); setMode('tour'); });
function rotateTip() {
  const tip = $('#rotateTip'), portrait = matchMedia('(orientation: portrait)');
  let dismissed = false;
  try { dismissed = sessionStorage.getItem('campus3d-rotate-tip') === '1'; } catch (_) { }
  const update = () => { tip.hidden = dismissed || !TOUCH || !portrait.matches || innerWidth > 760; };
  const canLock = Boolean(screen.orientation && screen.orientation.lock && document.fullscreenEnabled);
  $('#rotateGo').hidden = !canLock;
  const close = () => { dismissed = true; try { sessionStorage.setItem('campus3d-rotate-tip', '1'); } catch (_) { } update(); };
  $('#rotateLater').addEventListener('click', close);
  $('#rotateGo').addEventListener('click', async () => {
    try { await $('#app').requestFullscreen({ navigationUI: 'hide' }); await screen.orientation.lock('landscape'); } catch (_) { }
    close();
  });
  on(portrait, 'change', update);
  update();
}
function setSidebar(open) { $('#sidebar').dataset.open = String(open); $('#m-menu').setAttribute('aria-pressed', String(open)); }
$('#m-menu').addEventListener('click', () => setSidebar($('#sidebar').dataset.open !== 'true'));
$('#infoClose').addEventListener('click', () => {
  $('#info').hidden = true; selected = null; highlight({});
  LABELS.forEach(L=>L.el.classList.remove('sel'));root.querySelectorAll('.row').forEach(el=>el.setAttribute('aria-current','false'));
  if(mode==='walk'){WALK.inspect=false;walkHud();}
  LOCK_EL.focus({preventScroll:true});
});
$('#infoRide').addEventListener('click', rideCoaster);
$('#infoFly').addEventListener('click', () => selected && flyToPlace(selected));
// Scrubbing takes the clock over: the running clock used to rewrite the slider under the finger every 120 ms
// (the thumb jumped back and forth) and wrapped 22:30 back to 5:00 (the thumb snapped to the left end).
let timeScrub = false;
const endTimeScrub = () => { timeScrub = false; };
$('#time').addEventListener('pointerdown', () => { timeScrub = true; setAutoTime(false); });
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture', 'change', 'blur']) $('#time').addEventListener(ev, endTimeScrub);
$('#time').addEventListener('input', (e) => { if (autoTime) setAutoTime(false); hour = parseFloat(e.target.value); applyTime(); });
function setAutoTime(on) { autoTime = on; const b = $('#timePlay'); b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-label', on ? '暂停时间流逝' : '开始时间流逝'); }
$('#timePlay').addEventListener('click', () => setAutoTime(!autoTime));
const SEASON_NAMES = { spring: '春', summer: '夏', autumn: '秋', winter: '冬' };
function setSeason(sn) { season = sn; root.querySelectorAll('[data-season]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.season === sn))); $('#seasonCycle').textContent = SEASON_NAMES[sn]; applySeason(); }
$('#seasonCycle').addEventListener('click', () => { const k = Object.keys(SEASON_NAMES); setSeason(k[(k.indexOf(season) + 1) % 4]); toast(SEASON_NAMES[season] + '季', 1400); });
$('#sceneOptionsToggle').addEventListener('click', () => {
  const on = $('#sceneOptions').classList.toggle('open');
  $('#sceneOptionsToggle').setAttribute('aria-expanded', String(on));
});
on(root, 'pointerdown', e => {
  if (!e.target.closest('#sceneOptions, #sceneOptionsToggle')) { $('#sceneOptions').classList.remove('open'); $('#sceneOptionsToggle').setAttribute('aria-expanded', 'false'); }
});
root.querySelectorAll('[data-season]').forEach((b) => b.addEventListener('click', () => {
  setSeason(b.dataset.season);
}));
$('#t-labels').addEventListener('click', (e) => { labelsOn = !labelsOn; e.currentTarget.setAttribute('aria-pressed', String(labelsOn)); labelRenderer.domElement.style.display = labelsOn ? '' : 'none'; });
$('#t-shadow').addEventListener('click', (e) => { const on = !sunLight.castShadow; sunLight.castShadow = on; renderer.shadowMap.enabled = on; scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); }); e.currentTarget.setAttribute('aria-pressed', String(on)); });
$('#t-water').addEventListener('click', () => setWaterReflect(!waterObj.visible));
$('#t-life').addEventListener('click', (e) => { const on = LIFE_ON = !LIFE_ON; LIFE.forEach((m) => { m.visible = on; }); TRAINS.forEach((T) => T.cars.forEach((c) => { c.userData.hide = !on; })); e.currentTarget.setAttribute('aria-pressed', String(on)); });
$('#t-coaster').addEventListener('click', () => setCoaster(!coasterOpen()));
if (!renderer.shadowMap.enabled) $('#t-shadow').setAttribute('aria-pressed', 'false');
const onResize = () => {
  if (DISPOSED || !stage.clientWidth || !stage.clientHeight) return;
  const w = stage.clientWidth, h = stage.clientHeight; setViewSize(w, h, viewPR); labelRenderer.setSize(w, h);
};
on(window, 'resize', onResize);
if (typeof ResizeObserver === 'function') { const ro = new ResizeObserver(onResize); ro.observe(stage); CLEANUP.push(() => ro.disconnect()); }

let last = performance.now(), frameN = 0;
const _lp = new THREE.Vector3();
function labelHidden(L) {
  const a = camera.position, b = L.obj.position, own = L.place?.bld || [];
  const len = a.distanceTo(b), n = Math.min(90, Math.ceil(len / 5));
  for (let i = 1; i < n * 0.97; i++) {
    const t = i / n, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, z = a.z + (b.z - a.z) * t;
    if (y > 130) continue;
    for (const k of BGRID.at(x, z)) {
      const B = BLD[k];
      if (y < B.h && !own.includes(k) && x >= B.bb[0] && x <= B.bb[2] && z >= B.bb[1] && z <= B.bb[3] && buildingSolidAt(B,x,z,y,pip)) return true;
    }
  }
  return false;
}
let labelRects = null, labelTick = 0;
const LABEL_UI = ['#sidebar', '#info:not([hidden])', '#dock', '.mapctl', '#mini', '#scale', '#tourcap:not([hidden])', '.legal'];
function updateLabels() {
  if (!labelsOn || COAST.on) return;
  if (!labelRects || labelTick++ % 5 === 0) { // measuring forces a layout: four times a second is enough for panels
    const sr = stage.getBoundingClientRect(); labelRects = { W: sr.width, H: sr.height, ui: [] };
    for (const q of LABEL_UI) for (const e of root.querySelectorAll(q)) { const r = e.getBoundingClientRect(); if (r.width > 1 && r.height > 1) labelRects.ui.push([r.left - sr.left - 6, r.right - sr.left + 6, r.top - sr.top - 6, r.bottom - sr.top + 6]); }
  }
  const { W, H } = labelRects, cp = camera.position, items = [], placed = labelRects.ui.slice();
  const scale = W < 760 ? 0.6 : 1;
  for (const L of LABELS) {
    const sel = L.el.classList.contains('sel'), d = cp.distanceTo(L.obj.position);
    if (L.place?.coaster && !coasterOpen()) { L.vis = false; continue; }
    L.vis = sel || d <= (mode === 'walk' ? Math.min(L.max, 420) : L.max) * scale;
    if (!L.vis) continue;
    _lp.copy(L.obj.position).project(camera);
    if (_lp.z > 1 || Math.abs(_lp.x) > 1.1 || Math.abs(_lp.y) > 1.1) { L.vis = false; continue; }
    if (!sel && labelHidden(L)) { L.vis = false; continue; }
    items.push({ L, x: (_lp.x + 1) / 2 * W, y: (1 - _lp.y) / 2 * H, pr: (sel ? 100 : L.prio) + (L.shown ? 0.8 : 0) - d * 0.002 });
  }
  items.sort((a, b) => b.pr - a.pr);
  for (const it of items) {
    const L = it.L;
    if (!L.w) { L.w = L.pin.offsetWidth; L.h = L.pin.offsetHeight; L.g = L.pin.firstChild.offsetWidth; }
    const w = L.w || 90, h = L.h || 22, g = L.g || 22;
    const r = L.kind === 'water' ? [it.x - w / 2 - 4, it.x + w / 2 + 4, it.y - h / 2 - 3, it.y + h / 2 + 3] : [it.x - g / 2 - 3, it.x - g / 2 + w + 5, it.y - h / 2 - 3, it.y + h / 2 + 3];
    if (r[0] < 6 || r[1] > W - 6 || r[2] < 6 || r[3] > H - 6 || placed.some((q) => r[0] < q[1] && r[1] > q[0] && r[2] < q[3] && r[3] > q[2])) L.vis = false; else placed.push(r);
  }
  for (const L of LABELS) { const on = !!L.vis; if (on !== L.shown) { L.shown = on; L.el.classList.toggle('off', !on); } }
}
const _sm = new THREE.Matrix4();
const SUN_DUSK = new THREE.Vector3(0.3, 0.6, 0.2).normalize();
function updateShadowCam() {
  if (!sunLight.castShadow) { // no shadows on phones, but the light must still come from the sun
    sunLight.target.position.set(0, 0, 0); sunLight.position.copy(SUN.y > 0.02 ? SUN : SUN_DUSK); return;
  }
  const c = mode === 'walk' ? camera.position : controls.target;
  const r = mode === 'walk' ? 120 : Math.min(700, 90 * Math.pow(1.2, Math.round(Math.log(clamp(camera.position.distanceTo(controls.target) * 0.8, 90, 700) / 90) / Math.log(1.2))));
  const cam = sunLight.shadow.camera;
  const desired=FILMING?QP.shadow:QUALITY==='high'?(PERF.lvl>=2?2048:4096):QP.shadow;
  if(desired!==sunLight.shadow.mapSize.x){sunLight.shadow.map?.dispose();sunLight.shadow.map=null;sunLight.shadow.mapSize.set(desired,desired);shadowDirty=true;}
  if (cam.right !== r) { cam.left = -r; cam.right = r; cam.top = r; cam.bottom = -r; cam.near = 1; cam.far = 4000; cam.updateProjectionMatrix(); shadowDirty = true; }
  const texel = (2 * r) / sunLight.shadow.mapSize.x, sx = Math.round(c.x / texel) * texel, sz = Math.round(c.z / texel) * texel;
  const slack = DRIVE.on || RIDE.on ? texel : r * 0.08; // your own car's or bike's shadow must not lag behind it
  if (Math.abs(SHADOW_AT.x - sx) > slack || Math.abs(SHADOW_AT.z - sz) > slack) shadowDirty = true;
  const dir = SUN.y > 0.02 ? SUN : SUN_DUSK;
  sunLight.target.position.set(sx, 0, sz); sunLight.position.set(sx + dir.x * 1500, dir.y * 1500, sz + dir.z * 1500);
}
let FILMING = false, REVIEW_PAUSED = false, FRAME_SAMPLE = null;
const VIEW_OFF = { x: 0, y: 0 };
// Keep the picked place in the part of the map the info card leaves free.
function updateViewOffset(dt) {
  const card = $('#info'), W = stage.clientWidth, H = stage.clientHeight;
  let tx = 0, ty = 0;
  if (!FILMING && mode !== 'walk' && card && !card.hidden && W && H) {
    const sr = stage.getBoundingClientRect(), r = card.getBoundingClientRect(), left = r.left - sr.left, top = r.top - sr.top;
    if (left > W * 0.4) tx = (W - left + 12) / 2;
    else if (top > H * 0.3) ty = (H - top + 12) / 2;
  }
  const k = Math.min(1, dt * 6);
  VIEW_OFF.x += (tx - VIEW_OFF.x) * k; VIEW_OFF.y += (ty - VIEW_OFF.y) * k;
  if (Math.abs(VIEW_OFF.x) < 0.5 && Math.abs(VIEW_OFF.y) < 0.5 && !tx && !ty) { if (camera.view && camera.view.enabled) camera.clearViewOffset(); return; }
  camera.setViewOffset(W, H, VIEW_OFF.x, VIEW_OFF.y, W, H);
}
function loop(now) {
  if (DISPOSED) return;
  if (FILMING || REVIEW_PAUSED) { last = now; RAF = requestAnimationFrame(loop); return; }
  if (document.hidden) { last = now; RAF = requestAnimationFrame(loop); return; }
  if ((TOUCH || REDUCED_MOTION.matches) && now - last < 1000 / 30 - 0.5) { RAF = requestAnimationFrame(loop); return; }
  const rdt = (now - last) / 1000, dt = Math.min(0.05, rdt); last = now; frameN++;
  if (frameN > 180 && rdt < 0.5) trackPerf(rdt);
  uTime.value += dt;
  if (autoTime && !timeScrub && mode !== 'tour') {
    hour += dt * (hour >= 19.5 || hour < 6.2 ? 1 / 4 : 1 / 12); if (hour > 22.5) hour = 5;
    if (now - timeApplyAt > 120) { timeApplyAt = now; $('#time').value = hour; applyTime(); }
  }
  updateCoaster(dt);
  if (spin && !tween && mode === 'orbit') { spin.t += dt; const off = camera.position.clone().sub(controls.target).applyAxisAngle(_Y, dt * 0.085 * Math.min(1, spin.t / 1.6)); camera.position.copy(controls.target).add(off); }
  if (tween) {
    tween.t += dt / tween.dur; const k = ease(Math.min(1, tween.t));
    camera.position.lerpVectors(tween.p0, tween.p1, k);
    const lift = Math.sin(Math.PI * Math.min(1, tween.t)) * Math.min(160, tween.p0.distanceTo(tween.p1) * 0.18);
    camera.position.y += lift;
    controls.target.lerpVectors(tween.t0, tween.t1, k);
    camera.lookAt(controls.target);
    if (tween.t >= 1) { const d = tween.done; tween = null; d && d(); }
  } else if (mode === 'orbit' && !camera.userData.reviewLock) controls.update(dt);
  else if (mode === 'walk') updateWalk(dt);
  if (mode === 'tour' && TOUR && TOUR.phase === 'dwell') {
    TOUR.t += dt;
    const s = TOUR.stops[TOUR.i], ang = dt * 0.05, off = camera.position.clone().sub(s.tgt); off.applyAxisAngle(new THREE.Vector3(0, 1, 0), ang); camera.position.copy(s.tgt).add(off); camera.lookAt(s.tgt);
    if (TOUR.t > 4.5) nextStop();
  }
  if (waterObj && waterObj.visible) waterObj.material.uniforms.time.value += dt * 0.5;
  else if (poolSimple) poolSimple.material.uniforms.uTime.value += dt * 0.5;
  updatePeople(dt, now / 1000); updateCars(dt); updateTrains(dt); updateChunks(); updateGrass(); updateNet(dt);
  TRAINS.forEach((T) => T.cars.forEach((c) => { if (c.userData.hide) c.visible = false; }));
  updateParticles(dt); updateTreeLOD(); updateTreeFade(dt);
  if (HL && !HL.userData.reference) HL.material.opacity = 0.16 + 0.08 * Math.sin((now - HL.userData.t0) * 0.004);
  updateShadowCam();
  updateViewOffset(dt);
  const submitStart = performance.now();
  renderFrame();
  if (FRAME_SAMPLE && now > FRAME_SAMPLE.start) {
    FRAME_SAMPLE.intervals.push(rdt*1000); FRAME_SAMPLE.submit.push(performance.now()-submitStart);
    if (FRAME_SAMPLE.intervals.length >= FRAME_SAMPLE.count) FRAME_SAMPLE.finish();
  }
  if (labelsOn) labelRenderer.render(scene, camera);
  if (frameN % 3 === 0) updateLabels();
  if (frameN % 6 === 0) { drawMinimap(); updateHud(); }
  RAF = requestAnimationFrame(loop);
}


async function boot() {
  try {
    const jobs=[
      ['载入校徽与字体',async()=>{await Promise.race([document.fonts.ready,new Promise(r=>setTimeout(r,1500))]);await imgReady(CALLI);}],
      ['准备材质',initMaterials],['绘制周边地表',paintOuter],['规划周边道路',()=>inLegacyWorld(buildOuterMask)],['建造周边建筑',()=>{inLegacyWorld(buildCity);OUT_BLD=LEGACY.OUT_BLD.filter((p)=>!CITY_GONE.has(p));}],
      ['绘制校园与施工区',async()=>{for(const coat of paintGround())await breathe();}],['规划步道与绿地',()=>{inLegacyWorld(()=>buildMask());buildMask(true);}],['建造校园建筑',buildBuildings],
      ['建造校门与施工设施',()=>{buildNortheastSite();buildCorrections();}],
      ['布置湖岸景观',()=>{lakeSteps();buildFlags();pavilion(-10,-150);pavilion(-38,-297);pavilion(-124,-274,2.6);pavilion(300,-760,2.8);pavilion(-268,45,2.2);}],
      ['建造桥梁与围栏',()=>{buildBridges();buildShoreline();buildFence();buildCurbs();}],['建造轨道与高架',buildRail],
      ['布置体育设施',()=>{buildSports();buildCourtFences();}],['构建远景',buildHills],['合并建筑与贴图',flushBuffers],['生成水面',buildWater],['建造过山车',buildRollerCoaster],
      ['布置校园树木',()=>inLegacyWorld(placeTrees)],['布置周边树木',()=>inLegacyWorld(placeOuterTrees)],['布置北侧林地苗圃',()=>inLegacyWorld(placeNorthTrees)],
      ['铺设地表与树荫',()=>{settleTrees();paintTreeShade();buildGround();}],['生成树木模型',()=>{buildTrees();buildGrass();sendTextures();}],
      ['布置绿篱与路灯',()=>{buildHedges();buildLamps();}],['布置单车',buildBikes],
      ['布置车辆与列车',()=>{buildCars();buildTrains();}],['准备行人与地标',()=>{initGrid();buildPeople();buildPlaces();buildPlaceList();buildMinimap();}],
      ['设置四季与光照',()=>{buildParticles();applySeason();tuneEnv();}],
      ['准备画面效果',()=>{AO_NEAR.push(...LIFE,...BIKE_CHUNKS);initComposer();updateTreeLOD(true);updateShadowCam();}],
      ['上传场景贴图',uploadSceneTextures],
      ['编译场景着色器',async()=>{
        // the campus is drawn into a linear, untoned target; compiling for the screen would build every program twice
        if(!renderer.compileAsync)return;
        const rt=new THREE.WebGLRenderTarget(1,1);renderer.setRenderTarget(rt);const ready=renderer.compileAsync(scene,camera);renderer.setRenderTarget(null);await ready;rt.dispose();
      }],
      ['绘制首帧',()=>{updatePeople(0,0);updateCars(0);updateTrains(0);renderFrame();labelRenderer.render(scene,camera);updateLabels();drawMinimap();updateHud();}],
    ];
    LOAD_STATE.total=jobs.length;$('#loading .bar').setAttribute('aria-valuemax',String(jobs.length));
    for(const [label,work] of jobs)await loadStage(label,work);
    for (const o of [...PICKABLE, ...CHUNKS, ...SIGNS.children, ...LABELS.map((L) => L.obj)]) { o.updateMatrix(); o.matrixAutoUpdate = false; }
    LOAD_STATE.readyAt=performance.now();$('#loadMsg').textContent=`准备就绪 · ${jobs.length}/${jobs.length}`;
    $('#loading').classList.add('done'); setTimeout(() => { $('#loading').hidden = true; }, 300);
    setSidebar(innerWidth > 760 && innerHeight > 500);
    rotateTip();
    setTimeout(() => toast(TOUCH ? '单指拖动平移 · 双指缩放旋转 · 点按建筑查看' : '拖动平移 · 右键或 Ctrl+拖动旋转倾斜 · 滚轮缩放 · 双击放大', 5200), 900);
    RAF = requestAnimationFrame(loop);
  } catch (err) {
    if (DISPOSED) return;
    console.error(err);
    $('#loadMsg').textContent = '加载失败，请刷新页面重试（' + (err && err.message ? err.message : err) + '）';
  }
}

correctLayout();
boot();
return function dispose() {
  if (DISPOSED) return;
  DISPOSED = true;
  cancelAnimationFrame(RAF);
  for (const fn of CLEANUP.splice(0)) { try { fn(); } catch (_) { } }
  try { walkUnlock(); walkAudioClose(); } catch (_) { }
  try { netStop(); netDisposeAssets(); } catch (_) { }
  try { controls.enabled = false; } catch (_) { }
  try {
    scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      for (const m of [].concat(o.material || [])) { for (const v of Object.values(m)) if (v && v.isTexture) v.dispose(); m.dispose(); }
    });
  } catch (_) { }
  try { composer && composer.dispose && composer.dispose(); } catch (_) { }
  try { renderer.dispose(); renderer.forceContextLoss(); } catch (_) { }
};
}
