// Corrections: the north-east quarter, 文枢/文昌/文思/文德, high-rise dorms, clinic, pool, 福英路.
// See index.js for what a zone may export (data, layout, ground, build, clear, clearCity, plant).
// Outlines and ground surfaces: satellite measurement 2026-12, +-1.5 m. Heights of sheds and links are estimates.
import { dormData } from './eastDorms.js';
import { wendeData, wendeGround } from './wende.js';
import { graduateHouse, highDorm, highFacades, linkHall, waveFront } from './eastHigh.js';
import { activitySite, canteenOne, canteenTwo, COURT, natatorium, notched, poolPaint, sitePaint } from './eastSites.js';
import { crane } from './northSites.js';
import { ACTIVITY_CENTER } from '../constructionSites.js';
import { GRADUATE_PARTS } from '../graduateResidences.js';

const r4 = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const CONCRETE = '#aaa9a2', PALE = '#cfccc4', LANE = '#92938f', SOIL = '#7f6656';

// ---- North-east quarter ----
const BOAI_NORTH = [[376.2, -510.9], [418.9, -431.9], [420.4, -429.5], [473.1, -361], [489.5, -340.9], [537.2, -299.4], [548.2, -283], [553.1, -260.1], [549.6, -243.4], [490.7, -161.7], [472.4, -131.9], [436.6, -74.8], [404.2, 1.9]];
const SCRUB = [[385, -520], [400, -545], [450, -545], [500, -595], [545, -570], [551, -515], [551, -455], [515, -445], [470, -453], [440, -440], [432, -440], [396, -493]];
const GRAVEL = [[435, -432], [470, -453], [515, -445], [545, -455], [551, -438], [600, -438], [600, -390], [515, -390], [480, -385], [455, -410]];
const LOW_WALL = [[388, -502], [400, -487], [412, -468], [425, -448], [434, -436], [450, -412], [470, -388], [485, -363]];
const YARD = [[581, -346], [592, -348], [597, -355], [598, -374], [645, -376], [651, -370], [651, -335], [645, -326], [632, -325], [632, -330], [581, -331]];
const RING_ROAD = [[570, -381], [645, -381], [653, -377], [656, -368], [656, -300], [654, -285], [657, -272], [668, -262], [672, -250], [672, -238]];
const FORECOURT = [[486, -358], [493, -363], [507, -352], [527, -352], [527, -343], [563, -316], [566, -293], [560, -289], [549, -293], [530, -309], [505, -331], [492, -344]];
const BASKET = [[605, -474], [627, -474], [627, -441.5], [647, -441.5], [647, -410], [605, -410]];
const HOOPS = [[616, -456.5], [616, -425.5], [636.5, -425.5]];
const VIOLET = r4(666, -369, 700, -294.5), VIOLET_COURTS = [[674.5, -361], [692, -361], [674.5, -350], [692, -350], [674.5, -339.5], [692, -339.5], [674.5, -323.5], [674.5, -313], [674.5, -302]], TENNIS = [692, -313.5];
const COMPOUND = [r4(551.5, -513, 561, -441), r4(561, -514, 591, -505), r4(565, -496, 584, -486), r4(565, -484, 589, -475), r4(565, -449, 589, -441)];
const COMPOUND_YARD = [[561, -505], [590, -505], [590, -498], [601, -499], [604, -503], [626, -477], [605, -475], [605, -441], [561, -441]];
const CAR_PARK = [[572, -290], [642, -290], [642, -269], [578, -269], [572, -276]];
const SERVICE_YARD = [[658, -289], [691, -289], [691, -263], [675, -263], [658, -271]];

// ---- High-rise dorms, east gate, clinic ----
const PERIMETER = [[404.2, 1.9], [420, -4.4], [500, -6], [519, -30], [531, -52], [543, -76], [573, -118], [590, -138], [618, -166], [638, -188], [655, -213], [669, -230], [674, -245], [671, -255], [660, -262], [646, -264.6], [580, -264.6], [566, -265.6], [552, -268]];
const HIGH = ['文华苑1号楼', '文华苑2号楼', '文华苑3号楼', '文正苑4号楼', '文正苑5号楼'];
// The low community buildings between the slabs; photo r04 shows the one between 文华苑 2 and 3, its front in an S-curve.
const HALL_FRONT = waveFront([455, -71.2], [434, -36.8], 1);
const LINKS = [
  { p: [[488, -124.6], [505, -124.6], [490, -101], [482, -91], [463, -91], [470.5, -101], [478, -114]] },
  { p: [[471, -71.2], [458, -46], [452, -36.8], ...[...HALL_FRONT].reverse()], front: HALL_FRONT },
  { p: [[575.5, -250.5], [576.2, -235], [561, -209.5], [553, -196.7], [541, -196.7], [550.5, -209.5], [566, -236]] },
];
// The strip of that forecourt along 博爱路, 3 m wide.
const FORECOURT_KERB = [[[492, -344], [505, -331], [530, -309], [549, -293], [551, -295.4], [532, -311.4], [507, -333.4], [494.2, -346.2]]];
const VERGE = [[522, -10], [530, -36], [546, -68], [577, -112], [595, -132], [624, -162], [645, -185], [660, -208], [676, -214], [640, -167], [612, -131], [572, -71], [547, -27], [536, -8]];
const MEDICAL = [[263.4, 94], [333.6, 106.5], [330, 138], [309.3, 138], [311, 123.5], [257.6, 110.5]];

// ---- 文枢/文昌/文思 surroundings ----
const SPINE = [[311, -86], [326, -78], [322, -24], [293, -24], [306, -40], [311, -60]];
const SQUARE = r4(331, -122, 366, -80), GARDEN = r4(337, -118, 358.5, -90);
const G_PLAZA = [[411, -334], [424, -339], [426, -320], [441, -314], [441, -309], [459, -292], [434, -291], [430, -305], [421, -318], [402, -300], [422, -297], [422, -295], [388, -296], [410, -316]];
const PSY_PLAZA = [[344, -199], [364, -222], [375, -229], [392.5, -229.5], [406, -219.5], [407, -184.5], [376, -184.5]];
const PITS = [[377, -207], [382, -211], [387, -216.5], [387.5, -206], [383, -202], [392.5, -211], [397.5, -215], [394, -202]];

// ---- Pool and east edge ----
const POOL = [[369, 136], [422.5, 144], [407.5, 216.5], [355.5, 207.5]];
const LOOP = [[361, 117], [371, 118], [388, 122.5], [411, 128], [423, 132], [429, 139], [430, 150], [426, 168], [421, 195], [417, 210], [409, 220], [390, 218.5], [368, 213.5], [353, 211], [343, 212]];
const POOL_BAYS = [[433, 150], [440, 150], [427, 212], [420, 212]];
const NETTED = [[374, 112], [392, 110], [443, 114.5], [443, 135], [432, 133], [410, 127], [385, 121]];
const WHITE_HOUSE = [[394, 95], [439, 95], [439, 107], [435, 107], [435, 113], [394, 113]];
const YIREN_EAST = [[115.9, 6.3], [148.1, 24.4], [261.4, 67], [371.7, 84], [398, 87], [439.8, 90.5], [463, 93.5], [486, 96]];
// Fence between the south field and the east gate. Its line south of z 235 is only probable: it runs 5 m further out than
// the image suggests and joins the old one at z 418, clear of the low pass of the (fictional) roller coaster.
const EAST_FENCE = [[384.7, 452.4], [393.5, 418], [398, 370], [406, 345], [412, 320], [417, 290], [423, 260], [429, 235], [431, 200], [438, 165], [442, 140], [444, 120], [443, 100], [460, 102], [470, 84.5], [487, 83.5], [500.6, 50.2], [511.4, 16], [512, 9.5], [512, 1], [519, -9]];
const ROADSIDE = [[460, 102], [483, 102], [466, 158], [449, 222], [437, 272], [420, 345], [402, 424], [393.5, 418], [398, 370], [406, 345], [412, 320], [417, 290], [423, 260], [429, 235], [431, 200], [438, 165], [442, 140], [444, 120], [443, 100]];
const EDGE_PATH = [[379, 432], [371, 450], [363, 479], [357, 500], [350, 519], [344.5, 531], [338, 548], [330, 566]];

// ---- Canteens ----
const CANTEEN1 = [[141, 53], [128.3, 81.7], [215.1, 118.2], [228.5, 86], [176, 65], [174.5, 66.8]];
const CANTEEN2 = [[212, -43.5], [278, -18.5], [262.5, 24.5], [189.5, -3.5]];
// Planted ground between the lane along 二食堂 and 以仁路, cut by a path; the paved strips along both canteens.
const TREE_PLAZA = [[170, 6], [262, 43], [259, 58.5], [163, 22.5]], PLAZA_PATH = [[189, 7], [179, 31]];
const C2_YARD = [[189.5, -3.5], [262.5, 24.5], [278, -18.5], [282.5, -29], [296, -30], [296, -20], [290, -5], [287, 8], [281, 22], [275, 40], [266, 62], [260.5, 42.5], [168, 5.2], [170, -2]];
const C1_APRON = [[136, 39], [160, 46.5], [226, 72], [234, 77], [229, 87], [176, 65], [174.5, 66.8], [141, 53], [134, 56]];
// Low flat halls between the slabs: dark or grey roofs on the satellite image, 3-4 m by their shadows; the last one is the least certain.
const LOW_HALLS = [r4(296, -86, 310, -63), r4(326, -59, 339, -42), r4(367, -102, 380, -89), r4(377, -136, 391, -124)];

const long = (p) => { let k = 0, best = 0; p.forEach((a, i) => { const b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > best) { best = l; k = i; } }); const a = p[k], b = p[(k + 1) % p.length]; return Math.atan2(b[1] - a[1], b[0] - a[0]); };
// A fence rectangle with an opening of `w` metres in the middle of side `k`: out along the ring and back again.
function gated(p, k, w = 3) {
  const a = p[k], b = p[(k + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), q = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const line = [q(0.5 + w / 2 / l), ...p.slice(k + 1), ...p.slice(0, k + 1), q(0.5 - w / 2 / l)];
  return line.concat(line.slice(1, -1).reverse());
}

// Cleared ground going back to weeds: tan and grey patches over the grass.
function gravel(g, P) {
  g.beginPath(); P.tracePoly(g, GRAVEL); g.clip(); g.fillStyle = '#8b8a66'; g.fillRect(430, -460, 175, 75);
  const v = (i) => { const q = Math.sin(i * 127.1) * 43758.5453; return q - Math.floor(q); };
  for (let i = 0; i < 420; i++) { const x = 432 + v(i) * 170, z = -456 + v(i + 900) * 68; g.fillStyle = [x > 540 ? 'rgba(158,152,140,.5)' : 'rgba(176,164,122,.4)', 'rgba(112,124,76,.4)', 'rgba(168,159,139,.45)'][i % 3]; g.beginPath(); g.ellipse(x, z, 2 + v(i + 50) * 9, 1.5 + v(i + 70) * 5, v(i + 30) * 3, 0, 7); g.fill(); }
  g.fillStyle = P.grass; g.fillRect(430, -460, 175, 75);
}
// Chain link in a frame, 4 m to the tile. Rings from gated() run out and back, so both sides are drawn.
function chainLink(K) {
  const c = K.mkCanvas(256, 256), g = c.getContext('2d'); g.strokeStyle = g.fillStyle = '#2f5b46'; g.lineWidth = 1.5;
  for (let i = -256; i < 256; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 256, 256); g.moveTo(i, 256); g.lineTo(i + 256, 0); g.stroke(); }
  g.fillRect(0, 0, 5, 256); g.fillRect(0, 0, 256, 4); g.fillRect(0, 126, 256, 3); g.fillRect(0, 251, 256, 5);
  return K.mat('courtMesh', '#ffffff', { map: K.canvasTex(c), alphaTest: 0.4, roughness: 0.7 });
}
function basketball(g, P) {
  g.fillStyle = '#b97a6b'; g.beginPath(); P.tracePoly(g, BASKET); g.fill();
  for (const [x, z] of HOOPS) {
    g.fillStyle = '#47686b'; g.fillRect(x - 7.5, z - 14, 15, 28); g.fillStyle = '#c08475'; for (const s of [-1, 1]) g.fillRect(x - 2.45, s > 0 ? z + 8.2 : z - 14, 4.9, 5.8);
    g.strokeStyle = 'rgba(245,245,240,.95)'; g.lineWidth = 0.1; g.strokeRect(x - 7.5, z - 14, 15, 28);
    g.beginPath(); g.moveTo(x - 7.5, z); g.lineTo(x + 7.5, z); g.stroke(); g.beginPath(); g.arc(x, z, 1.8, 0, 7); g.stroke();
    for (const s of [-1, 1]) { g.strokeRect(x - 2.45, s > 0 ? z + 8.2 : z - 14, 4.9, 5.8); g.beginPath(); g.arc(x, z + s * 12.4, 6.75, s > 0 ? Math.PI * 1.08 : Math.PI * 0.08, s > 0 ? Math.PI * 1.92 : Math.PI * 0.92); g.stroke(); }
  }
}
function violet(g, P) {
  g.fillStyle = '#7f7fc0'; g.beginPath(); P.tracePoly(g, VIOLET); g.fill();
  const line = () => { g.strokeStyle = 'rgba(245,245,250,.95)'; g.lineWidth = 0.09; };
  for (const [x, z] of VIOLET_COURTS) {
    g.fillStyle = '#9a9ad2'; g.fillRect(x - 7.25, z - 3.5, 14.5, 7); g.fillStyle = '#d9b08f'; g.fillRect(x - 2.6, z - 3.05, 5.2, 6.1);
    line(); g.strokeRect(x - 6.7, z - 3.05, 13.4, 6.1); g.beginPath(); for (const u of [-2.6, 2.6]) { g.moveTo(x + u, z - 3.05); g.lineTo(x + u, z + 3.05); } for (const s of [-1, 1]) { g.moveTo(x + s * 2.6, z); g.lineTo(x + s * 6.7, z); } g.stroke();
  }
  const [x, z] = TENNIS; g.fillStyle = '#6d6fb4'; g.fillRect(x - 5.485, z - 11.885, 10.97, 23.77); line();
  g.strokeRect(x - 5.485, z - 11.885, 10.97, 23.77); g.strokeRect(x - 4.115, z - 11.885, 8.23, 23.77);
  g.beginPath(); for (const s of [-1, 1]) { g.moveTo(x - 4.115, z + s * 6.4); g.lineTo(x + 4.115, z + s * 6.4); } g.moveTo(x, z - 6.4); g.lineTo(x, z + 6.4); g.stroke();
}
// A crossing over a road running at `ang`: `w` across the carriageway, `d` along it.
function zebra(g, x, z, ang, w, d) { g.save(); g.translate(x, z); g.rotate(ang); g.fillStyle = 'rgba(242,242,238,.9)'; for (let v = -w / 2 + 0.3; v < w / 2 - 0.3; v += 0.95) g.fillRect(-d / 2, v, d, 0.48); g.restore(); }
// Marked bays along a line: `d` deep, on both sides when two is set.
function bays(g, a, b, d, step = 2.6) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l; g.strokeStyle = 'rgba(244,244,240,.85)'; g.lineWidth = 0.13;
  for (let t = 0; t <= l; t += step) { g.beginPath(); g.moveTo(a[0] + ux * t, a[1] + uz * t); g.lineTo(a[0] + ux * t - uz * d, a[1] + uz * t + ux * d); g.stroke(); }
}

function sheds(T, list) { for (const [p, o] of list) T.addBuilding({ name: '', p, st: 'shed', fl: 1, h: 3.4, roof: 'roof:light', cat: 'transit', nolabel: 1, src: 'sat', ...o }); }

export default {
  id: 'east',
  data(T) {
    dormData(T); wendeData(T);
    // 福英路 side of the north-east quarter: the construction site of the first model has gone.
    T.northEast({ site: null, parking: null, wenzhengYard: null });
    T.road(13, { p: BOAI_NORTH });
    T.addGreen({ k: 'scrub', p: SCRUB });
    T.addRoad({ p: RING_ROAD, w: 6, col: LANE, plain: true });
    T.building('文正苑6、7号楼', { p: [[507, -373], [577, -373], [577, -352], [529, -350], [566, -319], [637, -319], [637, -293], [560, -293], [511, -345]], parts: GRADUATE_PARTS.map((v) => v.p), src: 'sat', plan: {}, st: 'highDark', raise: graduateHouse });
    for (let i = 0; i < 4; i++) T.building((b) => b.extra?.st === 'shed' && b.extra.fl === 1 && b.src === 'sat' && Math.abs(b.c[0] - 566) < 1, null);
    sheds(T, COMPOUND.map((p) => [p, {}]));
    sheds(T, [[r4(613, -409, 665, -390), { h: 3.8, roof: 'roof:metalBlue', st: 'plain' }], [r4(605.5, -409, 613, -390), { h: 3.4, st: 'plain' }], [r4(672, -291, 689, -278), { h: 4, st: 'plain', roof: 'roof:dark' }]]);
    T.addLanduse({ k: 'parking', p: r4(574, -290, 642, -279.6) }); T.addLanduse({ k: 'parking', p: r4(578, -279.4, 642, -269) });

    highFacades(T); for (const name of HIGH) T.building(name, { raise: highDorm, st: 'highTeal', fl: /文华/.test(name) ? 6 : 8 });
    LINKS.forEach(({ p, front }, i) => { T.addBuilding({ name: '', p, st: 'hallTeal', fl: 1, h: 5.6, cat: 'life', nolabel: 1, tag: 'link' + i }); T.building((b) => b.extra?.tag === 'link' + i, { raise: linkHall, plan: { front, out: 1 } }); });
    T.addRoad({ n: '', p: PERIMETER, w: 6.5, col: LANE, plain: true });
    T.addRoad({ p: [[500, -6], [506, 3], [512, 5.2], [523, 6]], w: 3.6, bare: true }); // the east gate is for people on foot
    for (const p of [[[490.7, -161.7], [560, -164], [614, -165]], [[585, -225], [640, -225]], [[604, -165], [613, -174], [611, -185], [614, -194.5], [625, -210], [628.5, -222.5]], [[509, -119], [572, -119]], [[473, -64], [534, -64]], [[505, -42], [525, -42]]]) T.addRoad({ p, w: 5.5, col: LANE, plain: true });
    T.building('后勤保卫楼', { p: r4(416.5, 13, 474, 22), roof: 'roof:dark', src: 'sat' }); T.building('综合门诊楼', { p: r4(408.5, 45, 461, 54), roof: 'roof:mid', src: 'sat' });
    sheds(T, [[r4(409.5, 64, 440.5, 73), { h: 4.4 }], [r4(399, 65.5, 408, 74.5), { h: 4, roof: 'roof:metalBlue' }], [r4(410, 55.6, 425, 61.5), { h: 3.4, roof: 'roof:metal' }]]);
    T.building(554190433, { p: MEDICAL, fl: 3, h: 9.6, st: 'plain', roof: 'roof:mid', hip: 0, src: 'sat', label: '' });

    T.water(6, null);
    T.road(93, { p: [[431.9, -254], [370, -254.6]] }); T.road(91, { p: [[421.5, -320.8], [431.4, -304.9], [431.9, -260.5], [431.9, -254], [432.2, -242.7], [431.7, -224.9]] });
    T.road(86, { p: [[315.1, -70.1], [312.6, -61.6], [293.8, -61.6], [293.2, -82.5], [278.7, -91]], w: 2.6 }); LOW_HALLS.forEach((p, i) => sheds(T, [[p, { h: i ? 3.6 : 4, st: 'plain', roof: i % 2 ? 'roof:dark' : 'roof:mid' }]]));
    for (const i of [77, 78, 80, 81, 82, 83, 84, 85, 89, 90, 91, 92, 93, 94, 95, 96, 164, 165]) T.road(i, { col: '#aeaaa0', plain: true });
    sheds(T, [[r4(339, -264, 368, -250), { h: 4, roof: 'roof:mid', st: 'plain' }], [r4(323, -260, 337, -250), { h: 3.4, roof: 'roof:metalBlue' }], [r4(406, -231.5, 425, -219), { h: 4, st: 'plain', roof: 'roof:dark' }], [r4(407.5, -218, 425, -187), { h: 4, st: 'plain' }]]);

    T.building('游泳馆', { p: POOL, src: 'sat', raise: natatorium });
    T.addRoad({ p: LOOP, w: 6 }); T.road(49, { p: YIREN_EAST.slice(0, 4), w: 9, col: '#77797a' }); T.addRoad({ p: YIREN_EAST.slice(3), w: 12, col: '#c4c1b8', plain: true, butt: 'end' });
    sheds(T, [[WHITE_HOUSE, { h: 7, st: 'plain' }], [r4(390, 95, 394, 107), { h: 3.4, st: 'plain' }], [r4(347.5, 92.5, 359, 104.5), { h: 4, roof: 'roof:metalBlue' }]]);
    T.addLanduse({ k: 'parking', p: POOL_BAYS, row: 1 });
    const c = T.D.campus, a = c.findIndex((q) => q[0] === 384.7), z = c.findIndex((q) => q[0] === 500.6);
    T.campus([...c.slice(0, a), ...EAST_FENCE, ...c.slice(z + 1)]);
    T.addPath({ p: EDGE_PATH, w: 2 });

    T.building('学生第一食堂', { p: CANTEEN1, src: 'sat', raise: canteenOne }); T.building('学生第二食堂', { p: CANTEEN2, src: 'sat', raise: canteenTwo, plan: { notch: notched(CANTEEN2) } });
    // The site of the activity centre took in the lane beside it; the way along the canteen stays open and has no roof.
    T.building('大学生活动中心', { p: ACTIVITY_CENTER.fence, raise: activitySite }); T.road(52, null); T.road(24, null); T.road(72, { p: [[169.3, -2], [267, 37.4]] });
    T.road(166, { p: [[207.5, -57], [290, -28.6], [313.6, -28.2]] }); T.road(77, { p: [[371.4, -182.9], [366.1, -159.4], [365.7, -140.1], [365.4, -122.8], [330.3, -122.7], [330.3, -116.6], [330.1, -87], [315.1, -70.1], [313.6, -28.2]] }); T.path((q) => q.n === '二食堂东侧防护通道', { n: '二食堂东侧通道' });
    for (const i of [162, 163]) T.road(i, { col: '#808282', plain: true, w: 7.5 }); // the river road on the dormitory side is asphalt
    T.road(128, { col: '#77797a' });
    for (const i of [19, 21]) T.green(i, { k: 'wood' });
  },
  ground: [
    ...wendeGround,
    { at: 'lawn', draw: gravel }, { at: 'lawn', p: ROADSIDE, fill: '#7d8459', tex: 'grass' },
    { at: 'lawn', p: YARD, fill: SOIL, tex: 'grass', edge: ['#8a9a62', 1.6] },
    { at: 'lawn', p: VERGE, fill: '#93866a', tex: 'grass' },
    { at: 'lawn', p: [[347, 216], [395, 226], [415, 224], [418, 229], [347, 229]], fill: '#8d7a62', tex: 'grass' },
    { at: 'lawn', p: [[333, 145], [352, 146], [334, 225], [331, 255], [320, 255], [322, 215], [326, 175]], fill: '#4f6a3e', tex: 'grass' },
    { at: 'lawn', p: [[-3, 388], [50, 400], [92, 408], [92, 418], [40, 421], [5, 410]], fill: '#4f6a3e', tex: 'grass' },
    { at: 'lawn', p: [[125, 382], [260, 380], [300, 350], [312, 330], [300, 342], [250, 372]], fill: '#4f6a3e', tex: 'grass' },
    { line: [[392, -506], [403, -491], [415.5, -472], [428, -452], [437, -440], [453, -416], [473, -392], [489, -367]], w: 2.6, fill: '#9d9179' },
    { p: FORECOURT, fill: '#d3d4cb', tex: 'pave', hard: true, edge: ['#b3aea3', 0.4], feet: FORECOURT_KERB },
    { p: [[494, -360.6], [505, -352.6], [500, -350.4]], fill: '#7da352', tex: 'grass', edge: ['#efece4', 0.4] },
    { p: COMPOUND_YARD, fill: '#c8c0ac', hard: true }, { line: [[613, -495], [634, -511]], w: 7, fill: '#c8c0ac', hard: true }, { p: r4(598, -441, 604.6, -384), fill: '#c9c6ba', hard: true },
    { p: BASKET, hard: true, draw: basketball }, { p: VIOLET, hard: true, draw: violet },
    { p: SERVICE_YARD, fill: '#bdb9ad', hard: true },
    { at: 'road', draw(g, P) { g.fillStyle = '#9b9e98'; g.beginPath(); P.tracePoly(g, CAR_PARK); g.fill(); bays(g, [574, -290], [641, -290], 5); bays(g, [641, -279.5], [576, -279.5], 5); bays(g, [577, -279.5], [641, -279.5], 5); bays(g, [641, -269.2], [579, -269.2], 5); } },

    { line: [[561, -252], [557.7, -237.5], [498.8, -155.9], [480.6, -126.2], [444.8, -69], [424, -20]], w: 13, fill: '#a5a49c', tex: 'pave', hard: true, feet: true }, // verge under the street trees
    { p: r4(503, 1, 520, 9), fill: '#cfcac0', tex: 'pave', hard: true },
    { p: [[416, 24], [484, 24], [484, -2], [477, -2], [477, 24], [477, 28], [405, 28], [405, 40], [484, 40], [484, 28]], fill: '#bab6aa', hard: true },
    { draw(g) { g.strokeStyle = '#d2cbb9'; g.lineWidth = 2; g.beginPath(); g.arc(474.7, 49, 5.6, 0, 7); g.stroke(); g.beginPath(); g.moveTo(475, 40); g.lineTo(475, 43.4); g.moveTo(480, 51.5); g.lineTo(480.5, 61); g.stroke(); } },
    { p: r4(405, 74, 446, 85), fill: '#b3aa98', hard: true, feet: true },

    { p: SPINE, fill: PALE, tex: 'pave', hard: true }, { p: SQUARE, fill: PALE, tex: 'pave', hard: true }, { at: 'road', p: GARDEN, fill: '#5e7a42', tex: 'grass', edge: ['#efece4', 0.5] },
    { p: G_PLAZA, fill: PALE, tex: 'pave', hard: true }, { at: 'road', draw(g, P) { g.fillStyle = '#5e7a42'; g.strokeStyle = '#efece4'; g.lineWidth = 0.5; g.beginPath(); g.arc(421, -306, 7.6, 0, 7); g.fill(); g.fillStyle = P.grass; g.fill(); g.stroke(); } },
    { p: PSY_PLAZA, fill: '#c3bfb4', tex: 'pave', hard: true },
    { at: 'paving', draw(g) { for (const [x, z] of PITS) { g.fillStyle = '#efece4'; g.fillRect(x - 1.3, z - 1.3, 2.6, 2.6); g.fillStyle = '#5b4a37'; g.fillRect(x - 1.05, z - 1.05, 2.1, 2.1); } } },
    { draw(g) { g.fillStyle = PALE; g.beginPath(); g.moveTo(52, 258); g.lineTo(80, 258); g.lineTo(80, 286); g.lineTo(52, 286); g.fill(); g.fillStyle = '#567a3c'; g.strokeStyle = '#efece4'; g.lineWidth = 0.6; g.beginPath(); g.arc(66, 272, 11, 0, 7); g.fill(); g.stroke(); } },

    { at: 'lawn', p: NETTED, fill: '#5f8a86', tex: 'grass' }, { at: 'road', p: [[478, 89.1], [488.5, 90.3], [484.4, 101.8], [478, 101.1]], fill: '#c4c1b8', hard: true },
    { p: [[372, 88], [440, 95], [440, 97], [390, 95], [390, 108], [374, 111], [362, 114], [360, 92]], fill: '#c4c1b8', hard: true },
    { p: [[352, 206], [367, 131], [426, 139.6], [424, 150], [411, 219], [398, 219]], fill: '#c7c5bd', tex: 'pave', hard: true },
    { p: [[369, 136], [422.5, 144], [424, 133], [370.5, 121.5], [365, 124], [343.5, 205], [355.5, 207.5]], hard: true, draw: poolPaint },
    { at: 'road', draw(g, P) { g.fillStyle = '#a9afa6'; g.beginPath(); P.tracePoly(g, POOL_BAYS); g.fill(); bays(g, [440, 150], [427, 212], 6); } },

    { at: 'road', p: C2_YARD, fill: '#66504d', hard: true, feet: true }, { p: C1_APRON, fill: '#b5b0a6', tex: 'pave', hard: true },
    { at: 'road', draw(g, P) { // white line of the two-wheeler strip, planted ground with its paths
      g.fillStyle = '#5f5238'; g.beginPath(); P.tracePoly(g, TREE_PLAZA); g.fill(); g.strokeStyle = '#d9d6cd'; g.lineWidth = 0.35; g.stroke();
      g.strokeStyle = '#b7aa98'; g.lineWidth = 5; P.traceLine(g, PLAZA_PATH); g.stroke();
      g.strokeStyle = 'rgba(225,221,212,.8)'; g.lineWidth = 0.14; P.traceLine(g, [[187, 2.6], [259, 30.2]]); g.stroke();
    } },
    { line: PLAZA_PATH, w: 5, fill: '#b7aa98', hard: true },
    { at: 'top', p: COURT, fill: '#8d8c84', tex: 'pave' }, { at: 'top', draw(g, P) { g.save(); g.translate(154.4, 81.3); g.rotate(0.37); g.beginPath(); g.ellipse(0, 0, 7.4, 3.6, 0, 0, 7); g.fillStyle = '#55703c'; g.fill(); g.fillStyle = P.grass; g.fill(); g.strokeStyle = '#d3cfc4'; g.lineWidth = 0.5; g.stroke(); g.restore(); } },
    { at: 'top', draw: sitePaint },
    // crossings of 以仁路 and at its bridge; parallel parking along the river on both banks
    { at: 'road', draw(g) {
      zebra(g, 141.3, 20.6, 0.51, 9, 4); zebra(g, 256.5, 65.1, 0.36, 10, 6); zebra(g, 74, -9, -0.89, 7, 3.6); zebra(g, 87, -13, 0.52, 9, 3.6);
      for (const [a, b] of [[[112, 58], [52, 135]], [[52, 135], [20, 190]], [[20, 190], [-10, 240]]]) bays(g, a, b, 2.3, 6);
      bays(g, [-10, 125], [27, 62], 2.3, 6);
    } },
    // island at the middle bridge, the small walk on the bank south of it
    { at: 'road', draw(g) { const q = [[30, 181], [34, 175.5], [40, 173.5], [46, 177], [49, 185], [48.6, 192], [40, 194], [32, 192.5], [28.5, 187]]; g.beginPath(); q.forEach((a, i) => { const b = q[(i + 1) % q.length], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (!i) { const z = q[q.length - 1]; g.moveTo((z[0] + a[0]) / 2, (z[1] + a[1]) / 2); } g.quadraticCurveTo(...a, ...m); }); g.closePath(); g.fillStyle = '#56713a'; g.fill(); g.strokeStyle = '#a08b7c'; g.lineWidth = 2.2; g.stroke(); } },
    ...[[[-60, 314.5], [-55, 317], [-53, 321], [-53.5, 326], [-61, 331]], [[-61, 331], [-46, 325], [-45.5, 314], [-41, 306]], [[-50, 326.5], [-49.5, 316], [-54, 317]]].map((line) => ({ line, w: 1.6, fill: '#c9c3b5', hard: true })),
    { p: r4(121.6, 254, 127, 309), fill: '#cfccc2', tex: 'pave', hard: true }, // in front of the shops at 文菁苑
  ],
  build(K) {
    // Low walls and fences of the north-east quarter.
    K.addRibbon('concrete', LOW_WALL, 0.24, 0, 1.5); K.addRibbon('concrete', [[691, -263], [691, -289.5], [658, -289.5], [658, -280]], 0.24, 0, 2);
    const mesh = chainLink(K); K.addWalls(mesh, gated(BASKET, 5), 0, 4); K.addWalls(mesh, gated(VIOLET, 3), 0, 4); K.addWalls(mesh, [[666.2, -332], [696, -332]], 0, 4);
    for (const [x, z] of HOOPS) for (const s of [-1, 1]) { K.addCyl('metal', x, 0, z + s * 14.9, 0.1, 3.3, 6); K.addBeam('metal', [x, 3.3, z + s * 14.9], [x, 3.3, z + s * 13.75], 0.1); K.addBox('white', x, 2.95, z + s * 13.7, 1.8, 0.1, 1.05); }
    const net = (x, z, along, half, top) => { for (const s of [-1, 1]) K.addCyl('metal', along ? x + s * half : x, 0, along ? z : z + s * half, 0.05, top + 0.05, 6); for (const y of [top, top - 0.7]) K.addBeam('white', along ? [x - half, y, z] : [x, y, z - half], along ? [x + half, y, z] : [x, y, z + half], 0.05); K.addWalls(mesh, along ? [[x - half, z], [x + half, z]] : [[x, z - half], [x, z + half]], top - 0.7, top); };
    for (const [x, z] of VIOLET_COURTS) net(x, z, false, 3.3, 0.95); net(...TENNIS, true, 6.4, 1.05);

    // East gate: two posts of a plain gate for people on foot, its form is not known. 以仁路: a white gatehouse on either
    // side, a small roof at the southern one, the gate line between them (satellite, +-1.5 m).
    for (const z of [1, 9.5]) K.addBox('stoneWarm', 512, 0, z, 1.1, 1.1, 3.2, 0.15);
    K.addBox('f:plain', 474.5, 0, 84.5, 4, 8.5, 3.4, 0.2, 'roof:light'); K.addBox('f:plain', 463.5, 0, 101, 4, 7, 3.4, 0.2, 'roof:light'); K.addBox('trim:white', 468.5, 3, 98.5, 4, 3, 0.3, 0.2); K.addCyl('metal', 470, 0, 99.4, 0.08, 3, 6); K.addCyl('metal', 469.9, 0, 97.8, 0.08, 3, 6);
    K.addBox('equip', 470, 0, 90.4, 0.5, 0.5, 1.1, 0.2); K.addBox('equip', 466.4, 0, 96.6, 0.5, 0.5, 1.1, 0.2); K.addBeam('trim:white', [470, 1, 90.4], [468.7, 1, 93], 0.1);
    // stone balls at the west end of the bridge of 以仁路
    for (let i = 0; i < 8; i++) { const x = 62 + 16 * i / 7, z = -6 - 22 * i / 7; K.addCyl('stone', x, 0, z, 0.2, 0.2, K.low ? 6 : 8, 0.34); K.addCyl('stone', x, 0.2, z, 0.34, 0.2, K.low ? 6 : 8); K.addCyl('stone', x, 0.4, z, 0.34, 0.24, K.low ? 6 : 8, 0.12); }
    crane(K, 324, 61.4, 25, 30, -2.2); // seen on the satellite image; height and reach are estimates

    // Plant and collectors on 一食堂, the canopy along its south side.
    const a1 = long(CANTEEN1);
    for (let t = 0; t < 1; t += 0.1) for (const v of K.low ? [3.6] : [2.4, 5.2]) { const x = 180 + 46 * t - 0.38 * v, z = 68 + 19 * t + 0.92 * v; K.addBox('equip', x, 18.5, z, 4.4, 2.1, 0.12, a1, 'solar'); }
    const [c0, c1] = [[127.4, 84.4], [213.6, 120.6]], L = Math.hypot(c1[0] - c0[0], c1[1] - c0[1]), ux = (c1[0] - c0[0]) / L, uz = (c1[1] - c0[1]) / L;
    K.addBox('trim:white', (c0[0] + c1[0]) / 2, 4, (c0[1] + c1[1]) / 2, L, 5, 0.32, Math.atan2(uz, ux)); for (let t = 4; t < L; t += 8.2) K.addCyl('metal', c0[0] + ux * t - uz * 1.9, 0, c0[1] + uz * t + ux * 1.9, 0.12, 4, 8);
  },
  clear: [[[126.7, 80.9], [216.6, 118.6], [213.7, 125.5], [123.8, 87.8]]], // the canopy along the first canteen
  plant(G) {
    G.area('ne scrub', (A) => { A.fill(SCRUB, 15, [['shrub', 5], ['camphor', 1], ['maple', 1]], { s: 0.8 }); A.fill(GRAVEL, 17, 'shrub', { s: 0.6 }); });
    G.area('boai road', (A) => { for (const off of [-5.6, 5.6]) A.row([[386, -493], [418.9, -431.9], [448, -393]], 7.5, 'camphor', { off, s: 1.05 }); });
    G.area('graduate yard', (A) => { A.row([[600, -377.6], [645, -377.6]], 5, 'camphor', { s: 0.55 }); A.row([[571, -299], [571, -291], [640, -291]], 8, 'camphor', { s: 0.7 }); A.fill([[540, -350], [575, -350], [575, -334], [566, -322]], 9, 'shrub', { s: 0.7 }); });
    G.area('high dorms', (A) => {
      A.row([[446, -4], [500, -6], [519, -30], [543, -76], [573, -118], [618, -166], [655, -213]], 8, 'camphor', { off: 6.4, s: 0.7 });
      for (const [p, n] of [[[[455, -56], [522, -56]], 9], [[[505, -108], [560, -108]], 9], [[[505, -154], [566, -154]], 10]]) A.row(p, n, ['camphor', 'cherry'], { s: 0.6 });
    });
    G.area('verge', (A) => A.fill(VERGE, 8, [['camphor', 3], ['shrub', 2], ['maple', 1]], { s: 0.65 }));
    G.area('clinic', (A) => { A.fill([[488, 6], [500, 10], [486, 56], [462, 60], [464, 40], [486, 38]], 7, [['camphor', 3], ['cherry', 2], ['shrub', 2]], { s: 0.7 }); A.fill([[447, 58], [480, 62], [470, 81], [448, 81]], 7, [['camphor', 3], ['shrub', 2]], { s: 0.75 }); });
    G.area('garden square', (A) => { A.fill(GARDEN, 6.2, [['camphor', 4], ['maple', 1], ['shrub', 3]], { s: 0.8 }); });
    G.area('wensi', (A) => { for (const [x, z] of PITS) A.put('camphor', x, z, 0.6); A.fill([[414.5, -308], [421, -312.5], [427.5, -306], [421, -299.5]], 4, 'shrub', { s: 0.7 }); });
    G.area('island', (A) => { A.fill([[58, 266], [66, 262], [74, 266], [75, 276], [66, 282], [57, 277]], 6, [['camphor', 3], ['shrub', 2]], { s: 0.8 }); });
    G.area('pool front', (A) => { for (const [x, z, s] of [[379, 127, 0.4], [394, 130, 0.35], [362.5, 139, 0.4], [357, 163, 0.35], [352, 187, 0.4]]) A.put('camphor', x, z, s); });
    G.area('bridge island', (A) => { A.fill([[33, 180], [38, 176], [44, 178], [46, 185], [45, 190.5], [35, 190.5], [31.5, 186]], 4.6, [['camphor', 3], ['shrub', 2]], { s: 0.75 }); });
    G.area('dorm woods', (A) => { for (const p of [[[-3, 388], [50, 400], [92, 408], [92, 418], [40, 421], [5, 410]], [[125, 382], [260, 380], [300, 350], [312, 330], [300, 342], [250, 372]], [[333, 145], [352, 146], [334, 225], [331, 255], [320, 255], [322, 215], [326, 175]]]) A.fill(p, 8.5, [['camphor', 5], ['metasequoia', 1], ['shrub', 1]]); });
    G.area('east edge', (A) => {
      A.row([[446, 116], [444.5, 140], [440.5, 165], [433.5, 200], [431, 235]], 6, 'camphor', { off: 3.5, s: 0.65 }); A.fill([[383, 436], [376, 452], [369, 480], [364, 500], [366, 502], [388, 452]], 6.5, [['camphor', 3], ['shrub', 2]], { s: 0.7 });
      A.fill(ROADSIDE, 9, [['camphor', 3], ['shrub', 2]], { s: 0.65 });
    });
    // 以仁路 under its trees; on the planted ground beside it straight rows of trees and clipped shrubs, cut by the path
    G.area('yiren trees', (A) => { for (const off of [-6.6, 6.6]) A.row([[155, 27.2], [261.4, 67], [300, 73]], 6.5, 'camphor', { off, s: 0.95 }); });
    G.area('canteen plaza', (A) => {
      const [ux, uz] = [0.935, 0.352], d = [(PLAZA_PATH[1][0] - PLAZA_PATH[0][0]), (PLAZA_PATH[1][1] - PLAZA_PATH[0][1])], l = Math.hypot(...d);
      for (let j = 0; j < 4; j++) for (let u = 4; u < 100; u += 5.6) { const x = 164 + ux * u + uz * (4.1 * j + 2.6), z = 25.4 + uz * u - ux * (4.1 * j + 2.6); if (Math.abs((x - PLAZA_PATH[0][0]) * d[1] - (z - PLAZA_PATH[0][1]) * d[0]) / l > 3.6 && x < 260) A.put(['camphor', 'maple', 'shrub', 'camphor'][j], x, z, [0.62, 0.42, 1.05, 0.6][j]); }
    });
  },
};
