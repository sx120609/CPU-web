// The grounds round 学院实验楼 and the two ponds: garage ramps, the lane and bays north of the building, car park south of it,
// paths, bicycle rows. Plan from the 2026-12 satellite tiles (about +-1.5 m, +-3 m close to the building, which hides or
// shades the rest) and the aerial photographs r14, u01 and s21; every height is an estimate.
import { smoothLine } from './northSites.js';
import { lit, pale } from './facades-north.js';
import { hedge } from './square.js';
import { RAMPS, rampGround, buildRamp } from './garageRamps.js';
import { ACTIVITY_CENTER } from '../constructionSites.js';

const ISLANDS = [[-284, -694.8], [351, -552]]; // the roundabouts
const PAVED = '#cbc7bd', ASPHALT = '#5c5f62', LAWN = '#78955a';
const lerp2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

// ---- north of the building ----
const LANE_N = [[-172, -689], [-165, -684], [-157, -681.6], [-140, -681.2], [-126, -682.6], [-116, -686.4], [-108, -691.6], [-102.5, -699]];
const PAD_W = [[-176, -687], [-164, -683], [-161.5, -678.6], [-163.4, -671.4], [-170, -669.6], [-175, -676]];
const BAYS = [[-136.5, -675.4, 39, 5.6, 0], [-168.2, -674.4, 7.8, 5.6, 0.785], [-106.4, -685.3, 7.6, 5.4, -0.62]];
const PAVED_N = [[[-97.4, -667.6], [-90.8, -686.6], [-79.6, -690], [-70.6, -684.2], [-82, -671.4], [-83.4, -670.2]], [[-88, -701.8], [-74, -704.8], [-57, -707.6], [-19, -713.2], [-19, -710.6], [-56, -704.6], [-74, -701.6], [-88, -698.8]]];
const STEPS = [[-79.6, -690], [-70.6, -684.2], [-56, -704.6], [-72, -703]];
// ---- south of it ----
const COURT_S = [[-237, -492.4], [-232, -491.4], [-166.4, -491.4], [-168.2, -480], [-167, -474.6], [-240, -474.6]];
const ISLES_S = [[[-231, -492], [-230.2, -485], [-227.4, -480], [-224.2, -478.4], [-220.8, -479.4], [-218.4, -483], [-217.8, -492]], [[-180.2, -492], [-179.8, -485.4], [-178.4, -481.4], [-176.8, -479.4], [-175, -481.4], [-174, -485.4], [-174, -492]]];
const ROWS_S = [[-198.5, -488.4, 35, 5.6, 0], [-201.5, -480.2, 20, 5, 0]], PLANTER = [[-211, -477.4], [-188, -477.4]];
const LOOP_S = [[-234, -474], [-234, -490], [-228, -506], [-222, -510.6], [-214, -511], [-204, -508.4], [-190, -503], [-177, -497.4], [-171.6, -491], [-170.4, -483], [-170.4, -474]];
// ---- ponds, meadow, garden west of the building ----
const POINT = [[-254, -612.6], [-249, -618], [-241, -622], [-231, -618.6], [-226.4, -614], [-230, -608.4], [-239, -604.6], [-248, -607.6]];
export const WEST_POND = [[-276, -653], [-271, -656], [-234, -657], [-229, -645], [-224, -635], [-222.4, -625], [-223, -617.4], [-225.4, -616.6], [-227, -620], [-231, -620.8], [-241, -624.4], [-249.4, -620], [-254.6, -613.6], [-252.6, -609.4], [-248.6, -606.6], [-243.4, -605.4], [-241, -603.4], [-243, -601.8], [-247, -602.2], [-252, -604.6], [-257, -609.8], [-262, -613.4], [-268, -615], [-278, -618], [-284, -621], [-283, -635], [-280, -645]];
const KIOSK = [-231.5, -627], KIOSK_WALK = [[-231.2, -629.2], [-228.6, -633], [-220.8, -633.4]], POINT_BRIDGE = [[-254.2, -602.4], [-248, -607.6]];
const WALK_W = [[[-222, -590.4], [-236, -590.6], [-242, -593.4], [-250, -600.2], [-260, -607.4], [-270, -610.4], [-280, -609.8], [-289, -611.6], [-295, -615], [-303, -621]], [[-238, -588], [-236, -575], [-241, -556], [-252, -541], [-262, -536.6], [-284, -540], [-296, -537], [-307, -532], [-316, -524], [-319.5, -512], [-319, -498], [-314, -492], [-307, -487], [-304, -479]],
  [[-295.5, -537], [-295.5, -531]], [[-286, -539], [-291, -530]], [[-311, -502], [-317.6, -497]]];
const LANDING = [[-242, -594], [-236, -593.4], [-222, -594.4], [-222, -587.6], [-232, -585.4], [-234.4, -580], [-238, -580], [-240.6, -588]];
const TERRACE = [[-307.4, -524], [-300, -527], [-295.6, -531.4], [-292.8, -529.6], [-295.4, -522], [-298, -518], [-302, -517], [-306.4, -517.6], [-305.8, -512], [-302.6, -506.8], [-305.8, -506.2], [-309.8, -510.4], [-311.2, -516.6]];
export const EAST_DECK = [[1, -656.6], [10, -655.2], [19, -652.5], [16, -649.4], [2, -652]];
const POND_RING = [[-8, -645], [-18.5, -663], [-20, -681.5], [-10, -691], [5, -692.5], [23, -691], [35, -685], [45, -679], [60, -679], [80, -683], [103, -688]], BOULDERS = [[-8, -657], [-10.4, -664], [-10.6, -676], [-8, -684], [-3, -689.4]];
const MEADOW_WALK = [[[-44, -638], [-29, -638.5], [-15, -641], [5, -641], [15, -638], [19, -634]], [[19, -634], [17, -610], [17, -585], [24, -566], [38, -566], [43, -600], [41, -633]], [[41, -633], [41.5, -635.5], [52, -639], [60, -641], [70, -648], [80, -655.5], [90, -665], [97, -675], [105, -688], [112, -696]]];
const BOLLARDS = [[-29, -637], [-20, -638.2], [-3, -639.6], [6, -639.4], [15, -639.8], [41, -637.2], [59, -639], [69, -645.4]]; // two more stand where the coaster station is
const GARDEN_WALK = [[-92, -735], [-85, -731], [-74, -730], [-67, -732], [-62, -742], [-58, -749], [-50, -755], [-42, -756], [-34, -753.5], [-28, -748.5], [-24, -740], [-24, -732], [-37, -715.5]], BAMBOO = [[-67, -731], [-61, -735], [-35, -750], [-38, -755], [-48, -751], [-64, -738]];
const PLOT = [[-94, -738], [-71, -737], [-68, -748], [-72, -759], [-95, -760]], SCULPTURE = [-40, -732.6], SLABS_SC = [[-46, -723], [-41, -728], [-34, -729]];
const SHORE_WALK = [[-228, -679], [-229, -663], [-226, -655], [-224.6, -646]];

// Rows of parked two-wheelers: line, spacing, share taken. Under the pods, along 药苑路, in the yard.
const YARD_W = [[-137, -451], [-158, -406]], YARD_E = [[-118.5, -440], [-131.5, -398]];
const BIKE_ROWS = [[[[-88, -700.4], [-75, -703.2]], 0.66, 0.9], [[[-57, -706.2], [-20, -711.8]], 0.66, 0.8], [[[-58, -718], [-48, -719.4]], 0.7, 0.8],
  ...[0.1, 0.3, 0.5, 0.7, 0.9].map((f) => [[lerp2(lerp2(YARD_W[0], YARD_E[0], f), lerp2(YARD_W[1], YARD_E[1], f), 0.05), lerp2(lerp2(YARD_W[0], YARD_E[0], f), lerp2(YARD_W[1], YARD_E[1], f), 0.95)], 0.85, 0.72])];
export function placeBikes(K, pods) {
  const rn = K.mulberry(20261225), rows = [...BIKE_ROWS, [K.offsetLine(pods[0], 3), 0.7, 0.66], [K.offsetLine(pods[2], 3), 0.7, 0.45]], list = [];
  for (const [line, step, share] of rows) { const c = K.cumLen(line), L = c[c.length - 1]; let k = 0; for (let t = 1.2; t < L - 1; t += step, k++) { const q = K.sampleAt(line, c, t), r = rn(), w = (rn() - 0.5) * 0.24, v = (rn() - 0.5) * 0.3; if (r > share || K.low && k % 4) continue; list.push([q.x - q.dz * v, q.z + q.dx * v, Math.atan2(q.dz, q.dx) + Math.PI / 2 + w + (r < share / 2 ? Math.PI : 0)]); } }
  K.bikes(list); K.noBikes([[-185, -613], [-183, -603], [-130, -588], [-128, -598]]);
}

// A roundabout closer to its island: the ring of the map runs along the outer kerb. Roads that end on it follow.
function tighten(T, i, r, w) {
  const old = T.D.r.find((q) => q.ix === i).p, n = old.length - 1, cx = old.slice(0, n).reduce((s, p) => s + p[0], 0) / n, cz = old.slice(0, n).reduce((s, p) => s + p[1], 0) / n;
  const move = (p) => { const d = Math.hypot(p[0] - cx, p[1] - cz) / r; return [cx + (p[0] - cx) / d, cz + (p[1] - cz) / d]; }, on = (p) => old.some((q) => q[0] === p[0] && q[1] === p[1]);
  T.road(i, { p: old.map(move), w });
  for (const q of T.D.r) if (q.ix !== i && (on(q.p[0]) || on(q.p[q.p.length - 1]))) T.road(q.ix, { p: q.p.map((p, k) => (k && k < q.p.length - 1 || !on(p) ? p : move(p))) });
}

export function groundsData(T) {
  T.addRoad({ t: 'residential', p: LANE_N, w: 6, col: '#66696b', plain: 1 }); T.addRoad({ t: 'residential', p: LOOP_S, w: 4.2, col: '#66696b', plain: 1 });
  for (const [x, z, l, w, a] of [...BAYS, ...ROWS_S]) T.addLanduse({ k: 'parking', p: T.rectPoly(x, z, l, w, a), row: 1 });
  for (const p of [[[-181, -684.6], [-181, -667]], [[-160, -678], [-160, -667]], [[-92, -686.6], [-103, -692.6]]]) T.addPath({ p, w: 2, col: PAVED });
  T.addPath({ p: [[-73.6, -679.4], [-56.9, -678.2]], w: 2.5, col: '#cfccc4' });
  for (const p of WALK_W) T.addPath({ p: smoothLine(p), w: p.length > 3 ? 2.4 : 1.6, col: '#cfccc4' });
  for (const p of MEADOW_WALK) T.addPath({ p: smoothLine(p), w: 2, col: '#cdc9bf' });
  T.addPath({ p: smoothLine(POND_RING), w: 1.5, col: '#6b655c' });
  T.path(62, null); T.addPath({ p: smoothLine(GARDEN_WALK), w: 1.8, col: '#c4bfb3' }); T.addPath({ p: SLABS_SC, w: 1.4, col: '#d3d0c8' });
  T.addPath({ p: SHORE_WALK, w: 1.5, col: '#cfccc4' });
  tighten(T, 44, 11.4, 6.8); tighten(T, 45, 11.4, 6.8);
}

const paintBand = (g, P, line, w, fill) => { P.traceLine(g, line); g.strokeStyle = fill; g.lineWidth = w; g.stroke(); };
export const groundsGround = [
  { at: 'lawn', line: BOULDERS, w: 2.6, fill: '#a39d84', tex: 'pebble' },
  { p: EAST_DECK, fill: '#6f665d', hard: true }, { p: LANDING, fill: PAVED, tex: 'pave', hard: true }, { p: TERRACE, fill: '#d2cfc7', tex: 'pave', hard: true, edge: ['#e2dfd7', 0.4] },
  { p: [[-156.4, -680.4], [-140, -680.4], [-126, -681.4], [-117, -685], [-116.6, -672.4], [-156.4, -672.4]], fill: ASPHALT, hard: true }, { p: [[-113.6, -689], [-105.6, -694.6], [-101.2, -686.6], [-107.8, -681]], fill: ASPHALT, hard: true },
  ...ISLANDS.map(([x, z]) => ({ p: Array.from({ length: 28 }, (_, i) => [x + Math.cos(i * Math.PI / 14) * 7.9, z + Math.sin(i * Math.PI / 14) * 7.9]), fill: LAWN, tex: 'grass', hard: true })),
  { p: PAD_W, fill: ASPHALT, hard: true, edge: ['#b8b5ad', 0.5] }, ...PAVED_N.map((p) => ({ p, fill: PAVED, tex: 'pave', hard: true })), { p: STEPS, fill: '#c9c9c4', hard: true },
  { p: COURT_S, fill: ASPHALT, hard: true, edge: ['#b8b5ad', 0.5], feet: true }, { p: PLOT, fill: '#a2906c' },
  { p: [[-139.6, -452.6], [-138, -466], [-131.6, -466], [-133, -449]], fill: '#a0938d', tex: 'pave', hard: true }, { line: [[-159, -404.6], [-131, -395.8], [-128, -390]], w: 3, fill: '#a0938d', tex: 'pave', hard: true },
  { p: [[-360, -432], [-296, -432], [-296, -402], [-360, -402]], fill: '#b1ada2', hard: true },
  { p: [[-242, -410], [-238, -410], [-238, -404], [-242, -404]], fill: PAVED, tex: 'pave', hard: true }, { p: [[-231, -410], [-224, -410], [-224, -404], [-231, -404]], fill: PAVED, tex: 'pave', hard: true },
  ...rampGround,
];
export const paintGrounds = (g, P, T) => {
  const green = (p) => { P.fillPoly(g, p, LAWN); g.fillStyle = P.grass; g.fill(); g.strokeStyle = '#c9c5ba'; g.lineWidth = 0.35; g.stroke(); };
  for (const p of ISLES_S) green(p);
  P.fillPoly(g, T.rectPoly(-199.5, -477.4, 23.4, 1.6, 0), '#6f9350');
  for (const [line] of BIKE_ROWS.slice(3)) { P.traceLine(g, line); g.strokeStyle = 'rgba(96,104,98,.34)'; g.lineWidth = 1.9; g.stroke(); }   // the marked rows of the yard
};
export const groundsClear = [[...ACTIVITY_CENTER.fence.slice(0, 9), [261, 60], [264, 38], [284, -26]], WEST_POND, PLOT, TERRACE, [[-46, -722], [-32, -722], [-32, -737], [-46, -737]], [[-276, -500], [-222, -560], [-218, -550], [-250, -480], [-280, -478]], [[-238, -494], [-166, -494], [-166, -474], [-238, -474]],
  ...ISLANDS.map(([x, z]) => Array.from({ length: 16 }, (_, i) => [x + Math.cos(i * Math.PI / 8) * 9.6, z + Math.sin(i * Math.PI / 8) * 9.6]))];

export function buildGrounds(K) {
  for (const r of RAMPS) buildRamp(K, r);
  // four broad steps from the footway up to the paving below the annexe
  const [A, B, C, D] = STEPS, n = 4, W = pale(K);
  for (let i = 0; i < n; i++) { const t0 = i / n, t1 = (i + 1) / n, h = 0.36 - i * 0.09, q = [lerp2(A, D, t0), lerp2(B, C, t0), lerp2(B, C, t1), lerp2(A, D, t1)]; K.addPrism(W, q, 0, h); K.walk(q, h); }
  K.addPrism(W, PAVED_N[0], 0, 0.36); K.walk(PAVED_N[0], 0.36);
  for (const p of ISLES_S) K.addParapet('stoneWarm', p, 0, 0.13, 0.18);
  K.addParapet('stoneWarm', K.rectPoly(-199.5, -477.4, 23.6, 1.8, 0), 0, 0.3, 0.2); K.addRibbon(hedge(K, 'green'), PLANTER, 1.3, 0, 0.75);
  // west pond: a white platform, a railed walk to it and a short white bridge to the wooded point
  const rail = (line, y, key = 'white') => { for (let i = 0; i < line.length - 1; i++) { const a = line[i], b = line[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(1, Math.round(l / 1.6)); K.recWall(...a, ...b, y, y + 1.05); for (const [h, w] of [[1.02, 0.08], [0.6, 0.045], [0.3, 0.045]]) K.addBeam(key, [a[0], y + h, a[1]], [b[0], y + h, b[1]], w); for (let k = 0; k <= m; k++) { const p = lerp2(a, b, k / m); K.addBeam(key, [p[0], y, p[1]], [p[0], y + 1.02, p[1]], 0.07); } } };
  const deck = (line, w, y, bars = line) => { const l = K.offsetLine(line, w / 2), r = K.offsetLine(line, -w / 2), ring = [...l, ...r.slice().reverse()]; K.addPrism(W, ring, y - 0.2, y); K.walk(ring, y + 0.02); rail(K.offsetLine(bars, w / 2 - 0.08), y); rail(K.offsetLine(bars, 0.08 - w / 2), y); const c = K.cumLen(line); for (let t = 0.6; t < c[c.length - 1]; t += 3) { const q = K.sampleAt(line, c, t); for (const s of [-1, 1]) K.addCyl('white', q.x - q.dz * s * (w / 2 - 0.15), -0.6, q.z + q.dx * s * (w / 2 - 0.15), 0.09, y + 0.45, 6); } };
  const P = K.rectPoly(...KIOSK, 4.6, 4.6, -0.5); K.addPrism(W, P, 0.24, 0.48); K.walk(P, 0.5); for (const q of K.insetPoly(P, 0.4)) K.addCyl('white', q[0], -0.6, q[1], 0.14, 0.86, 7);
  { const e = K.insetPoly(P, 0.12); rail([[-230.1, -629.2], e[0], e[1], e[2], [-231.85, -629.4]], 0.48); }   // open at the corner where the walk arrives
  deck(KIOSK_WALK, 1.5, 0.48, [[-230.9, -629.64], ...KIOSK_WALK.slice(1)]); deck(POINT_BRIDGE, 1.8, 0.48);
  // east pond: dark boards, a railing on the water side, eight slabs that lead to it, boulders on the west and north banks
  const EDGE = K.insetPoly(EAST_DECK, 0.15); rail([EDGE[0], EDGE[1], EDGE[2], EDGE[3]], 0.42, 'dark');
  for (let i = 0; i < 8; i++) { const p = lerp2([6.4, -642.4], [8.5, -649.6], i / 7), q = K.rectPoly(p[0], p[1], 2.2, 0.76, 0.28), y = i > 5 ? 0.16 * (i - 5) - 0.02 : 0.07; K.addPrism(W, q, 0, y); if (y > 0.1) K.walk(K.insetPoly(q, -0.15), y); }
  const rn = K.mulberry(711), rock = new K.THREE.IcosahedronGeometry(1, 0), c = K.cumLen(BOULDERS), L = c[c.length - 1];
  for (let t = 0.5; t < L; t += K.low ? 2.6 : 1.3) { const q = K.sampleAt(BOULDERS, c, t), s = 0.35 + rn() * 0.55, v = (rn() - 0.5) * 1.5, g = rock.clone(); g.rotateX(rn() * 3).rotateY(rn() * 6).scale(s * (1 + rn() * 0.6), s * 0.62, s).translate(q.x - q.dz * v, s * 0.2, q.z + q.dx * v); K.addGeo(lit(K, K.mat('xy:rock', '#a8a297', { roughness: 0.95 })), g); if (s > 0.6) K.recWall(q.x - s, q.z, q.x + s, q.z, 0, s * 0.8); }
  // white sculpture on a plinth beside 药苑路: seen in one photograph, subject unknown, so a neutral shape
  const [sx, sz] = SCULPTURE; K.addBox(W, sx, 0, sz, 2.5, 1.5, 0.55, 0.15); const arc = new K.THREE.TorusGeometry(1, 0.24, K.low ? 6 : 10, K.low ? 14 : 26, 4.5); arc.rotateZ(0.9).scale(0.85, 1.25, 0.8).rotateY(-0.15).translate(sx, 1.95, sz); K.addGeo(W, arc);
  K.addBox(hedge(K, 'lime'), sx + 0.4, 0, sz + 2.6, 5, 2, 0.5, 0.15); K.addBox('wood', sx - 4.4, 0.38, sz + 3.4, 1.8, 0.45, 0.08, 0.6); K.addBox('concrete', sx - 4.4, 0, sz + 3.4, 1.4, 0.3, 0.38, 0.6);
  K.addPrism(W, K.rectPoly(-225.4, -646.4, 3, 3, 0.3), 0, 0.14);
  K.addRibbon(hedge(K, 'red'), Array.from({ length: 9 }, (_, i) => [ISLANDS[0][0] + Math.cos(0.4 + i * 0.3) * 5.4, ISLANDS[0][1] + Math.sin(0.4 + i * 0.3) * 5.4]), 1.1, 0, 0.5);
  for (const [x, z] of BOLLARDS) K.lamp(x, z, 0, { h: 1 });
}

export function plantGrounds(G) {
  G.area('west pond', (A) => {
    A.fill(POINT, 5, [['metasequoia', 3], ['camphor', 2]], { s: 0.85 });
    A.fill([[-290, -626], [-287, -650], [-275, -660], [-234, -661], [-232, -672], [-233, -684], [-262, -686], [-280, -678], [-292, -655]], 6, [['metasequoia', 3], ['camphor', 3], ['maple', 1]], { s: 0.9 });
    A.row([[-215.6, -676], [-215.6, -652]], 4.6, 'shrub', { s: 0.5 }); A.row([[-214.6, -632], [-214.6, -600]], 4.6, 'shrub', { s: 0.5 });
  });
  G.area('north lane', (A) => { A.row([[-158, -687.4], [-135, -689], [-110, -694.8]], 5.2, 'camphor', { s: 0.62 }); A.row([[-159, -685.6], [-135, -686.6], [-116, -691]], 3.4, 'shrub', { s: 0.6 }); A.row([[-54, -699], [-26, -704]], 6.5, 'shrub', { s: 0.75 }); });
  G.area('bamboo', (A) => A.fill(BAMBOO, 2.1, 'shrub', { s: 1.5 }));
  G.area('garden plot', (A) => A.grid(PLOT, 5.5, 5.5, 'shrub', { s: 0.42 }));
  G.area('court south', (A) => { for (const [x, z, s] of [[-223, -500, 0.5], [-208, -504, 0.45], [-204, -498, 0.55], [-192.5, -498, 0.55]]) A.put('camphor', x, z, s); for (const [x, z] of [[-226, -487], [-222, -484], [-177, -485]]) A.put('shrub', x, z, 0.6); });
  // read off r14: two small trees at the mouth of the ramp, low shrubs along its south-east wall
  G.area('garage ramp', (A) => { A.put('camphor', -253.4, -487.6, 0.4); A.put('camphor', -249.4, -495.4, 0.42); A.row([[-246.6, -500], [-235.6, -518.6], [-221.4, -550]], 3.4, 'shrub', { s: 0.42 }); });
  // the court of 成药性评价中心, from a photograph taken in winter: small maples behind the bust, shrubs beside the pebbles
  G.area('research court', (A) => { A.put('maple', -199.4, -443.4, 0.42); A.put('maple', -214.6, -449.2, 0.42); A.put('maple', -217.6, -443.6, 0.34); for (const [x, z] of [[-198.2, -455], [-203.6, -454.6], [-213.6, -454.4], [-206.8, -459]]) A.put('shrub', x, z, 0.3); });
  G.area('roundabouts', (A) => { for (const [x, z, s] of [[348, -553.4, 0.6], [352.4, -556, 0.62], [347.6, -549.6, 0.5], [350.4, -546.6, 0.55], [356, -551, 0.5]]) A.put('shrub', x, z, s); });
}
