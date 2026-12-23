// Corrections: main gate, 会议中心, south field, stadium, gym, dorm groups A–D, metro.
// See index.js for what a zone may export (data, layout, ground, build, clear, clearCity, plant).
// Positions and outlines: satellite measurement 2026-12 (about 1.5 m); heights and finishes from site photos.

// The buildings themselves: southCivic.js (行政楼, 会议中心), southGym.js, southStation.js (station, viaduct), southGate.js.
import { curve, tint, hedgeRow, hedgeKey } from './southKit.js';
import { raiseAdmin, raiseConference, hallRing, southGlass } from './southCivic.js';
import { raiseGym } from './southGym.js';
import { raiseStation, dressMetro } from './southStation.js';
import { GATE_AT, gateAt, paintGate, buildGate, plantGate, gateGarden, foldingGate, PATHS } from './southGate.js';
import { strokes } from './markings.js';

const disc = (x, z, r, n = 48) => Array.from({ length: n }, (_, i) => [x + Math.cos(i / n * Math.PI * 2) * r, z + Math.sin(i / n * Math.PI * 2) * r]);
const rect = (x0, x1, z0, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

// Kerb along any line, broken where a road or water crosses it.
const RW = { unclassified: 7, residential: 6, service: 4.5, tertiary: 9, secondary: 10 };
let MAP = null;
function kerb(K, line, { h = 0.13, w = 0.16, key = 'curb', piece = 4 } = {}) {
  const xs = line.map((q) => q[0]), zs = line.map((q) => q[1]), x0 = Math.min(...xs) - 12, x1 = Math.max(...xs) + 12, z0 = Math.min(...zs) - 12, z1 = Math.max(...zs) + 12;
  const cum = K.cumLen(line), L = cum[cum.length - 1], roads = MAP.r.filter((r) => !r.bare && r.p.some((a, i) => i && Math.min(a[0], r.p[i - 1][0]) < x1 && Math.max(a[0], r.p[i - 1][0]) > x0 && Math.min(a[1], r.p[i - 1][1]) < z1 && Math.max(a[1], r.p[i - 1][1]) > z0));
  const open = (q) => !K.inWater(q.x, q.z) && !roads.some((r) => { const half = (r.wide || r.w || RW[r.t] || 5) / 2 + 0.3; return r.p.some((a, i) => i && near(q, r.p[i - 1], a, half)); });
  let run = null;
  const flush = (end) => {
    if (run === null) return;
    for (let s = run; s < end - 0.2; s += piece) {
      const a = K.sampleAt(line, cum, s), b = K.sampleAt(line, cum, Math.min(end, s + piece));
      K.addBox(key, (a.x + b.x) / 2, 0, (a.z + b.z) / 2, Math.hypot(b.x - a.x, b.z - a.z) + 0.05, w, h, Math.atan2(b.z - a.z, b.x - a.x));
    }
    run = null;
  };
  for (let s = 0; s <= L; s += 1) if (open(K.sampleAt(line, cum, s))) run ??= s; else flush(s);
  flush(L);
}
function near(q, a, b, half) {
  const ex = b[0] - a[0], ez = b[1] - a[1], t = Math.max(0, Math.min(1, ((q.x - a[0]) * ex + (q.z - a[1]) * ez) / (ex * ex + ez * ez || 1)));
  return Math.hypot(q.x - a[0] - ex * t, q.z - a[1] - ez * t) < half;
}
const ringOf = (p) => [...p, p[0]];
// Trees in pits: planted even where the ground is paved.
const pits = (A, line, d, types, s = 1) => { const cum = A.cumLen(line); for (let t = d / 2, i = 0; t < cum[cum.length - 1]; t += d) { const q = A.sampleAt(line, cum, t); A.put(types[i++ % types.length], q.x, q.z, s); } };

// ---- 以仁路: brick boulevard from the west gate to 精业路 ----
const BRICK = '#8f7c72', RING_BRICK = '#a39a90';
const WEST_N = curve([[-403, -315], [-385, -311.5], [-360, -305.5], [-340, -299], [-322, -289.5], [-305, -277], [-289, -263.5], [-272, -248], [-255, -230], [-234, -200], [-217, -176.5], [-198, -155.5], [-178, -142], [-157, -132.5], [-120, -127], [-74, -123]]);
const WEST_S = curve([[-401, -284.5], [-385, -282.5], [-365, -279], [-345, -272], [-326, -263], [-309, -251], [-294, -236], [-279, -219], [-267, -199], [-256, -177], [-244, -156.5], [-218.5, -137], [-186, -119], [-157, -108], [-138, -103], [-108, -101], [-74, -99.5]]);
const WEST = [...WEST_N, ...[...WEST_S].reverse()];
const MEDIAN = curve([[-386, -299], [-370, -298], [-345, -291], [-325, -280], [-312, -269], [-310.5, -265.5], [-313.5, -264], [-319, -265.5], [-335, -275.5], [-360, -288], [-383, -293.5], [-387, -296], [-386, -299]], 3).slice(0, -1);
const RONDO = [-50.9, -100], RONDO_R = 25, ISLAND_R = 13.2;
const EAST_N = curve([[-29.5, -104.5], [0, -86.5], [40, -62.3], [84, -35.4], [89.5, -32.1]]), EAST_S = curve([[-38, -86.5], [-20, -73.5], [20, -44.6], [50, -22.8], [66.5, -10.6], [71.8, -7.4]]);
const EAST = [...EAST_N, ...[...EAST_S].reverse()];
const BED = curve([[-17.5, -83], [-13, -83], [20, -61.6], [45, -46.6], [61.5, -36.2], [63, -33], [59.5, -31.4], [43, -40.8], [18, -56.6], [-15, -79.6], [-17.5, -83]], 3).slice(0, -1);

function paintBrick(g, P) {
  // Lighter bands of setts across the carriageway, where the image shows them.
  P.fillPoly(g, P.circlePoly(...RONDO, RONDO_R, 72), RING_BRICK);
  g.strokeStyle = '#857a72'; for (const r of [16.6, 20.4, 24.2]) { g.lineWidth = r === 24.2 ? 0.9 : 0.6; g.beginPath(); g.arc(...RONDO, r, 0, 7); g.stroke(); }
  g.strokeStyle = 'rgba(133,122,114,.75)'; g.lineWidth = 0.5;
  for (let i = 0; i < 36; i++) { const c = Math.cos(i * Math.PI / 18), s = Math.sin(i * Math.PI / 18); g.beginPath(); g.moveTo(RONDO[0] + c * 16.6, RONDO[1] + s * 16.6); g.lineTo(RONDO[0] + c * 24.2, RONDO[1] + s * 24.2); g.stroke(); }
  P.fillPoly(g, P.circlePoly(...RONDO, ISLAND_R, 48), '#41542f');
  for (const p of [MEDIAN, BED]) { P.fillPoly(g, p, '#78955a'); g.fillStyle = P.grass; g.fill(); }
}

// ---- main gate, junction by the lake, 会议中心 and the south field ----
const JUNCTION = [[-357, 184], [-352, 181], [-344, 187], [-332, 196], [-318, 206], [-303, 214], [-293, 221], [-287, 233], [-300, 242], [-309, 244], [-317, 238], [-324, 229], [-334, 219], [-345, 211], [-356, 207], [-364, 212], [-371, 212], [-366, 200], [-360, 190]];
const HALL_RING = hallRing(curve);
const FORUM = [[-481, 104], [-460, 104], [-456, 100], [-448, 101], [-443, 106], [-436, 118], [-431, 122.5], [-410, 123.5], [-396, 143], [-418, 145], [-422, 148], [-422, 199], [-440, 202], [-484, 204], [-505, 199], [-505, 189], [-452, 192], [-440, 188], [-433, 178], [-433, 161], [-456, 161], [-485, 161], [-485, 104]];
const FORUM_BEDS = [rect(-461.5, -443.5, 114, 126), rect(-461.5, -443.5, 142, 154.5)];
const WEST_POND = [[-397, 196], [-393, 195], [-391, 208], [-395.5, 220], [-400, 232], [-404, 242], [-410, 250], [-418, 251.5], [-425, 250], [-434, 247], [-440, 244], [-436, 238], [-432, 234], [-425.5, 230], [-420, 226], [-412, 220], [-405, 214], [-400.5, 209]];
const WEST_MARSH = [[-468.8, 237.1], [-461.3, 235.4], [-454.2, 230.6], [-440.9, 229.2], [-426.8, 227], [-417.5, 222.7], [-408.6, 213], [-404.2, 205.5], [-400.2, 188.8], [-397.1, 180.5], [-393.2, 183.1], [-390.5, 198.5], [-390.9, 206.8], [-399.5, 230.1], [-410.3, 253.3], [-418.2, 260.5], [-434.2, 265.8], [-450, 260.8], [-473.6, 244.6], [-489.9, 231.8], [-492, 224], [-480.6, 226.6], [-475.3, 233.6]];
const EAST_MARSH = [[-319.3, 278.6], [-300.1, 283.3], [-293.9, 282.7], [-283.7, 276.6], [-281.7, 271.7], [-274.1, 268.5], [-265.9, 273.1], [-266.2, 283.9], [-269.4, 305.6], [-274.7, 312.3], [-281.4, 317.8], [-302.1, 318.6], [-313.8, 321], [-332.7, 311.4], [-336, 301.8], [-334.2, 292], [-327.5, 283]];
// The fitness path south of 济群路, made like the one along the lake (north.js); a round bed each side of the junction.
const STRIPED = curve([[-289, 246], [-280, 251], [-270, 257], [-252, 265], [-222, 276], [-203, 282], [-190, 285], [-172, 292], [-160, 295], [-140, 303], [-131, 311], [-128, 320], [-118, 325], [-108, 327]], 3);
const STRIPES = [[-2.5, -2.3, '#dcddd9'], [-2.3, -1.3, '#c4c7ca'], [-1.3, -0.75, '#5a6a88'], [-0.75, 2.3, '#9ab3d6'], [2.3, 2.5, '#dcddd9']];
const ROUND_BEDS = [[-352, 226, 5.5], [-327, 242, 4]], ISLAND = [-113.2, 308.5], YICHENG = [[-270.6, 233], [-253.3, 203.8]];
const CLINIC_ARC = curve([[482, 60], [479, 68], [472, 73], [465, 72], [458, 66], [453, 61]], 3);
function stripedPath(K) {
  const key = 'paint:lakePath';
  if (!K.MAT[key]) { const c = K.mkCanvas(256, 8), g = c.getContext('2d'); for (const [a, b, fill] of STRIPES) { g.fillStyle = fill; g.fillRect((a + 2.5) * 51.2, 0, (b - a) * 51.2 + 1, 8); } K.mat(key, '#ffffff', { map: K.canvasTex(c), roughness: 0.92, side: K.THREE.DoubleSide }); }
  const l = K.offsetLine(STRIPED, -2.35), r = K.offsetLine(STRIPED, 2.35), B = K.buf(key); for (let i = 0; i < STRIPED.length - 1; i++) B.quadO([l[i][0], 0.04, l[i][1], 0.004, 0], [l[i + 1][0], 0.04, l[i + 1][1], 0.004, 0], [r[i + 1][0], 0.04, r[i + 1][1], 0.996, 0], [r[i][0], 0.04, r[i][1], 0.996, 0], 0, 1, 0);
}
const POOLS = [[-307, 304, 8, 4.5], [-286, 300, 7, 4], [-294, 312, 6, 2.6], [-276, 285, 4.6, 6]];
const MEADOW = [[-255, 268], [-223, 279.5], [-191, 289], [-161, 298.5], [-143, 306], [-135, 313], [-131.5, 322], [-120, 328.5], [-114, 332], [-118, 350], [-128, 358], [-165, 352], [-176, 344], [-197, 333], [-212, 340], [-212, 352], [-250, 357], [-254, 330]];
const SOUTH_WOOD = [[-250, 357], [-212, 352], [-197, 333], [-176, 344], [-128, 358], [-118, 365], [-145, 440], [-160, 445], [-300, 349], [-333, 322], [-266, 322], [-255, 335]];
const VERGE = [[-345, 325], [-300, 356], [-164, 450], [-150, 472], [-190, 488], [-330, 392], [-352, 352]];
const MID_BRIDGE = [[-27, 131], [-14, 139.5], [10, 155], [35, 168.5], [22, 190], [13, 182], [0, 172.5], [-20, 157.5], [-36, 148]];

function paintForum(g, P) {
  P.fillPoly(g, FORUM, '#c9bcb0'); g.fillStyle = P.pave; g.fill();
  g.save(); g.beginPath(); P.tracePoly(g, FORUM); g.clip(); g.strokeStyle = 'rgba(108,98,90,.7)'; g.lineWidth = 0.4;
  for (let x = -508; x < -394; x += 6) P.traceLine(g, [[x, 98], [x, 206]]), g.stroke();
  for (let z = 100; z < 206; z += 6) P.traceLine(g, [[-508, z], [-394, z]]), g.stroke();
  g.restore();
}
// The square end of 以诚路: 24 m wide, from where the line stops to the edge of 济群路.
function avenueEnd() {
  const [a, b] = YICHENG, l = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], at = (s, v) => [a[0] + u[0] * s - u[1] * v, a[1] + u[1] * s + u[0] * v];
  return [at(3, -12), at(3, 12), at(-7, 12), at(-11.8, -12)];
}
function paintMeadow(g, P) {
  P.fillPoly(g, MEADOW, '#8b9157'); g.fillStyle = P.grass; g.fill();
  g.save(); g.beginPath(); P.tracePoly(g, MEADOW); g.clip();
  // Uneven regrowth: soft greener and barer patches, always the same.
  let s = 7; const rn = () => (s = (s * 16807) % 2147483647) / 2147483647;
  // (a soft edge by gradient: a blur filter would work through the picture 170 times)
  const soft = ['112,142,74,.55', '146,130,94,.5'].map((c) => { const f = g.createRadialGradient(0, 0, 0, 0, 0, 1); f.addColorStop(0.4, `rgba(${c})`); f.addColorStop(1, `rgba(${c.replace(/[.\d]+$/, '0')})`); return f; });
  for (let i = 0; i < 170; i++) { g.save(); g.translate(-255 + rn() * 140, 266 + rn() * 90); g.rotate(0.35); g.scale(6 + rn() * 11, 4 + rn() * 5); g.fillStyle = soft[i % 3 ? 0 : 1]; g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore(); }
  g.restore();
}
// Reed clumps: five blades each, one buffer for all of them.
function reeds(K, p, step, skip = () => false) {
  const key = K.mat('reed', '#93905a', { roughness: 1, side: K.THREE.DoubleSide }), rn = K.rnd('reeds ' + p[0]), bb = K.pBox(p), v = [], uv = [];
  for (let x = bb[0]; x < bb[2]; x += step) for (let z = bb[1]; z < bb[3]; z += step) {
    const cx = x + rn() * step, cz = z + rn() * step, h0 = 0.8 + rn() * 0.9;
    if (!K.pip(cx, cz, p) || skip(cx, cz) || K.inWater(cx, cz) || K.inCoasterWay(cx, cz, 2, 3.8)) continue;
    for (let i = 0; i < 5; i++) { const a = rn() * 6.28, r = 0.12 + rn() * 0.3, h = h0 * (0.7 + rn() * 0.4), px = cx + Math.cos(a) * r, pz = cz + Math.sin(a) * r, w = 0.07, t = 0.25 + rn() * 0.3; v.push(px - Math.sin(a) * w, 0, pz + Math.cos(a) * w, px + Math.sin(a) * w, 0, pz - Math.cos(a) * w, px + Math.cos(a) * t, h, pz + Math.sin(a) * t); uv.push(0, 0, 1, 0, 0.5, 1); }
  }
  const g = new K.THREE.BufferGeometry(); g.setAttribute('position', new K.THREE.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new K.THREE.Float32BufferAttribute(uv, 2)); K.addGeo(key, g); g.dispose();
}

// ---- stadium and courts ----
const TURF = [[160.5, 458.5], [228, 458.5], [247, 465], [262, 480], [271, 500], [274.5, 520], [274.5, 590], [270, 610], [256, 630], [238, 641], [216, 645.5], [192, 641], [172, 633], [158, 627], [158, 459]];
const OVAL_PATH = curve([[279, 583], [276, 605], [264, 627], [244, 642], [216, 648.5], [190, 643.5], [172, 635.5], [158, 628.5]]);
const YARD = [[264, 400], [283.5, 400], [283.5, 525], [282.5, 585], [274.5, 585], [275, 510], [268, 483], [253, 467], [236, 459], [160, 458.6], [134, 458.6], [134, 451.4], [262, 451.4]];
const YARD_BED = curve([[258, 458], [274, 458], [276.5, 461], [277, 472], [274, 474.5], [268, 471], [259, 462], [258, 458]], 3).slice(0, -1);
const FOOTBALL = rect(295, 351.3, 402.5, 491);
const HOOPS = { 16: [348.5, 323.9], 17: [365.4, 323.9], 18: [382.2, 323.9], 13: [339.5, 353.4], 14: [356.4, 353.4], 15: [373.6, 353.4], 19: [315.7, 384.7], 20: [332.7, 384.7], 21: [349.7, 384.7], 22: [366.7, 384.7],
  23: [302.3, 507], 24: [319.5, 507], 25: [336.5, 507], 26: [292, 538.3], 27: [309, 538.3], 6: [292, 569.3], 28: [309, 569.3] };
const COURT_GROUND = [rect(339, 391.3, 306, 339), rect(329.5, 391.3, 338.6, 368.6), rect(306, 376, 368.4, 401.4), rect(350.5, 396.5, 256.6, 306.4)];
const SAND = rect(354, 388.5, 230, 255.8);
const STADIUM_WOOD = [[68, 586], [76, 572], [92, 574], [122, 571], [131, 592], [140, 608], [155, 632], [168, 643], [190, 652], [216, 657.5], [243, 652], [262, 644], [272, 654], [262, 680], [245, 705], [228, 714], [210, 710], [170, 688], [130, 662], [100, 645], [86, 638], [68, 606]];
const SCRUB = [[284, 588], [300, 582], [318, 584], [324, 585], [304, 627], [284, 662], [275, 655], [281, 620]], GROVE = [[353, 403], [376, 403], [373, 430], [367, 462], [359, 485], [353, 490]];

function paintField(g, P) {
  // Long jump beside the back straight; three badminton courts on the volleyball platform.
  for (const [p, c] of [[rect(268.3, 271, 520, 584.5), '#565cad'], [rect(267.2, 272, 509.5, 520), '#cbb98f'], [rect(268, 272, 584.5, 594.5), '#cbb98f']]) { P.fillPoly(g, p, c); g.strokeStyle = 'rgba(240,240,235,.8)'; g.lineWidth = 0.2; g.beginPath(); P.tracePoly(g, p); g.stroke(); }
  for (const z of [266, 281.8, 297.5]) {
    P.fillPoly(g, rect(388.6, 393.8, z - 6.4, z + 6.4), '#5a94a8'); g.strokeStyle = 'rgba(245,245,240,.95)'; g.lineWidth = 0.1;
    g.strokeRect(388.6, z - 6.4, 5.2, 12.8); for (const d of [0, -2, 2]) P.traceLine(g, [[388.6, z + d], [393.8, z + d]]), g.stroke();
  }
}

// ---- gym and the south-east avenue ----
const AVENUE = [[99, 394], [95, 405], [92, 418], [88, 440], [84, 460], [79, 484], [70, 512], [67, 535], [63, 550], [57, 560], [49, 572], [42, 582], [38, 589], [53, 598], [62, 590], [67, 580], [74, 570], [78, 568], [91, 568], [93, 533], [93, 520], [98, 500], [103, 480], [108, 460], [112, 440], [114, 420], [119, 398]];
const STAND_PLAZA = [[78, 568], [66, 550], [78, 535], [93, 533.5], [131, 535], [131, 568], [91, 568]], GATE_APRON = [[18, 585], [28, 583], [38, 589], [56, 601], [62, 612], [61, 628], [30, 612], [12, 600]];
const GYM_YARD = [[-24, 421], [5, 416], [20, 419], [46, 421], [36, 458], [29, 468], [21, 503], [12, 533], [8, 536], [-12, 530], [-46, 517], [-20, 517], [2.7, 443.7]], GYM_CROSS = [[28, 470], [79, 484], [83, 510], [70, 513], [20, 498], [0, 491], [1, 470]];
const NORTH_YARD = [[-60, 404], [-5, 405], [20, 414], [42, 420], [12, 424], [-27, 420], [-62, 410]];
const LAWN_N = [[46, 421], [91, 415], [79, 483], [29, 468], [36, 458]], LAWN_S = [[21, 503], [70, 514], [66, 540], [57, 556], [47, 572], [8, 536], [12, 533]];
const STRIPS = [[[24, 424], [30, 427], [22, 455], [16, 453]], [[2, 502], [6.5, 504], [0, 530.5], [-7, 528]]];
const GYM_WOODS = [[[-135, 474], [-122, 478], [-107, 480], [-100, 497], [-72, 510], [-48, 523], [-20, 526], [-8, 534], [6, 541], [20, 555], [38, 575], [38, 586], [25.9, 581.5], [6.7, 590], [-64.5, 543.5], [-136, 495]],
  [[-4, 388], [5, 374], [45, 391], [98, 401], [94, 414], [45, 418], [15, 412], [-4, 403]], [[-10, 357], [47, 380], [47, 372], [20, 360], [-5, 350]], [[201, 379], [235, 379], [262, 370], [288, 360], [262, 381], [202, 392]],
  [[120, 403], [200, 401], [262, 391], [272, 388], [272, 398], [262, 404], [132, 408], [121, 408]]];
const HUT = [[-110.5, 447.5], [-101.5, 450], [-109, 475.5], [-119.5, 472]], QUADRANT = 554190481;

// Below the station the columns stand in the planted strip between the two carriageways of 龙眠大道; the western one runs beside them.
const underStation = (u, v) => [-325.35 + 0.83 * u - 0.5577 * v, 403.2 + 0.5577 * u + 0.83 * v];
const MEDIAN_S = [underStation(-86, -7.2), underStation(80, -7.2), underStation(80, 6.3), underStation(-86, 6.3)];

const GYM_BAYS = [strokes([45, 421.5], [35, 457], -5, -1.4, 2.6), strokes([20, 503.5], [11, 532], -5, -1.5, 2.6), strokes([-22, 406.5], [36, 419.5], -1.4, 5, 2.7), strokes([69.5, 515], [65.5, 540], 5, 1.4, 2.7)];
function paintGym(g, P) {
  // Trodden and paved lines across the lawns.
  g.lineCap = 'round'; g.strokeStyle = '#bcb3a0'; g.lineWidth = 1.2;
  for (const l of [[[57, 419.5], [54, 452]], [[34, 457.5], [83.5, 463]], [[17, 511], [40, 522], [62, 533], [67, 533.5]]]) { P.traceLine(g, l); g.stroke(); }
}

// ---- west edge: the river in its cut, the levee road, sheds and the housing across the water ----
const RIVER = [[-292, -935], [-297, -905], [-313.5, -850], [-326, -805], [-340, -760], [-358, -700], [-374, -645], [-388, -600], [-397.5, -570], [-406, -540], [-414, -510], [-432.5, -450], [-441, -420], [-450, -390], [-459, -360], [-476, -300], [-482, -280], [-490, -245], [-536.5, -100]];
// Two and a half metres west of the reading, which has the road under the fence line.
const LEVEE = [[-247.5, -946], [-256, -932], [-273, -896], [-280.5, -870], [-288, -845], [-303, -797], [-319, -744], [-333, -692], [-347, -641], [-357, -600], [-366, -570], [-375, -540], [-384, -510], [-409, -420], [-419, -390], [-443, -300], [-447.7, -280], [-468, -220], [-491, -136], [-505.5, -91], [-522, -19], [-545, 40]].map(([x, z]) => [x - 2.6, z - 0.7]);
const BANKS = [[-313.5, -951], [-318, -935], [-359, -790], [-405, -640], [-450, -495], [-470, -418], [-518, -256], [-570, -85], [-598, 5], [-616, 64], [-643, 155], [-600, 155], [-576, 112], [-560, 78], ...[...LEVEE].reverse()];
const SHEDS = [[[-335, -617], [-325, -615], [-328, -600], [-327, -585], [-341, -583]], [[-354, -549], [-344, -546], [-352, -517], [-361, -519]], [[-361, -516], [-353, -514], [-357, -495], [-362, -486], [-370, -486], [-366, -503]], [[-371, -484], [-364, -482], [-375, -451], [-382, -453]], [[-382, -450], [-375, -448], [-382, -427], [-390, -428]], [[-390, -425], [-382, -423], [-387, -400], [-397, -400]]];
const HOUSING = [[-620, -955], [-355, -940], [-413, -715], [-450, -600], [-508, -400], [-568, -215], [-620, -60]];
const WEST_BELTS = [[[-438, -285], [-462, -200], [-482, -125], [-494, -95], [-515, -40], [-522, 0], [-504, -4], [-472, -92], [-461, -125], [-441, -190], [-418, -285]], [[-329, -640], [-320, -638], [-346, -545], [-371, -455], [-392, -378], [-402, -380], [-381, -455], [-356, -545]]];

// ---- off campus, east of 福英路 ----
const PONDS = [[[519, 137], [549, 141], [540, 237], [524, 322], [551, 331], [542, 381], [465, 370], [486, 260], [492, 214]], [[530, 118], [599, 139], [576, 214], [561, 268], [551, 264], [550, 143], [528, 132]]];
const FIELDS = [[[656, -133], [748, -64], [735, -20], [690, 35], [650, 112], [542, 80], [556, 30], [590, -40], [622, -90]], [[668, -150], [756, -80], [770, -290], [735, -232], [694, -182]], [[513, 100], [606, 130], [560, 300], [558, 400], [446, 384], [462, 300], [486, 200]]];
const EAST_CITY = [[640, -340], [790, -340], [790, 760], [300, 760], [400, 560], [440, 400], [480, 200], [520, 75], [580, -30]];
const YARD_STRIP = [[437, 512], [500, 530], [490, 566], [474, 600], [462, 631], [388, 602], [402, 577], [415, 545]], MALL = [[612, 155], [750, 190], [746, 292], [688, 285], [655, 240], [602, 226]];
const TOWERS = [[549, 494], [606, 522], [530, 553], [654, 553], [576, 590], [698, 588], [505, 615], [544, 657], [479, 669], [463, 724]], TOWERS_N = [[571, 441], [641, 465], [588, 373], [653, 389], [704, 419], [730, 379], [607, 321], [612, 265], [675, 284], [733, 306]], LONG_SLABS = [[636, 625], [679, 676], [563, 712], [722, 722], [737, 629]];

// ---- metro depot and station ----
const PODIUM_SLABS = [[-520, 361], [-540, 387], [-478, 426], [-448, 403], [-555, 428], [-498, 465], [-575, 456], [-514, 496], [-424, 465], [-336, 477], [-366, 503], [-355, 559], [-397, 573], [-467, 529]];
const TRAIN_SHEDS = [[[-287, 502], [-250, 533], [-280, 583], [-319, 549]], [[-312, 579], [-267, 604], [-300, 661], [-349, 638]]];
const DEPOT = [[-262.3, 508.7], [-235.1, 510.7], [-207.7, 544.5], [-155.5, 599.9], [-124.6, 617.5], [-100.2, 628.6], [-58.7, 635.1], [-26.2, 641.2], [-48, 676.9], [-140.3, 667.9], [-207.2, 676.4], [-252.8, 681.5], [-296, 668], [-300, 660], [-267, 604], [-300, 585], [-280, 583], [-250, 533]];

function paintDepot(g, P) {
  P.fillPoly(g, DEPOT, '#6b625c'); g.save(); g.beginPath(); P.tracePoly(g, DEPOT); g.clip();
  for (const [a, b, n] of [[[-252, 536], [-278, 580], 9], [[-269, 607], [-298, 658], 10]]) for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, end = [-60, 650 + i * 0.8], line = [];
    for (let k = 0; k <= 16; k++) { const s = k / 16, w = 1 - s, c1 = [x + 70, z + 42], c2 = [-150, 632 + i * 1.6]; line.push([0, 1].map((j) => w ** 3 * [x, z][j] + 3 * w * w * s * c1[j] + 3 * w * s * s * c2[j] + s ** 3 * end[j])); }
    P.traceLine(g, line); g.strokeStyle = '#8b827a'; g.lineWidth = 2.4; g.stroke(); g.strokeStyle = '#4d4844'; g.lineWidth = 1.5; g.stroke(); g.strokeStyle = '#7d746d'; g.lineWidth = 1; g.stroke();
  }
  g.restore();
}
// A plain residential block: walls, parapet or hipped roof, stair heads.
function block(K, x, z, L, W, ang, y, floors, wall, roof) {
  const p = K.rectPoly(x, z, L, W, ang), h = y + floors * 3;
  K.addWalls('f:' + wall, p, y, h);
  if (roof) { K.addHipRoof(roof, p, h, 2.4, 4.2); return; }
  K.addCap('roof:light', p, h); K.addParapet('trim:white', p, h, 1.1, 0.3);
  for (const s of [-0.27, 0.27]) K.addPrism('f:' + wall, K.rectPoly(x + Math.cos(ang) * L * s, z + Math.sin(ang) * L * s, 7, W * 0.55, ang), h, h + 3.6, 'roof:light');
}

export default {
  id: 'south',
  data(T) {
    MAP = T.D;
    // West edge. South of the measured reach the old east bank stays and only the far bank comes in, back to full width by 龙眠大道.
    const old = T.D.w.find((q) => q.ix === 12).o[0], east = T.offsetLine(RIVER, -7.25), west = T.offsetLine(RIVER, 7.25), at = (p) => old.findIndex((q) => q[0] === p[0] && q[1] === p[1]);
    const a = at([-575.9, 64.4]), b = at([-270.7, -928.4]), c = at([-430.4, -536.7]), d = at([-687.8, 308.6]);
    if (east[0][0] < west[0][0] || a < 0 || !(a < b && b < c && c < d)) throw new Error('south: the river outline has changed');
    T.water(12, { o: [[...old.slice(0, a + 1), ...[...east].reverse(), ...old.slice(b + 1, c), ...west, [-591.5, 64.4], [-664, 293], ...old.slice(d + 1)]] });
    SHEDS.forEach((p, i) => T.addBuilding({ name: `西侧平房 ${i + 1}`, p, fl: 1, h: 3, st: 'shed', roof: 'roof:light', nolabel: 1 }));
    // East of 福英路.
    T.addRoad({ t: 'secondary', w: 18, p: [[512, 88], [640, 135], [750, 170]] }); T.addRoad({ t: 'tertiary', w: 10, p: [[649, -141], [657, -135], [749, -65]] });
    // Depot: a low deck that carries the housing, not two solid blocks.
    for (const id of [860286968, 860286969]) T.building(id, { fl: 1, h: 7, st: 'shed', roof: 'roof:mid', hip: 0, towers: 0 });
    TRAIN_SHEDS.forEach((p, i) => T.addBuilding({ name: `地铁停车库 ${i + 1}`, p, fl: 1, h: 9, st: 'shed', roof: 'roof:light', cat: 'transit', nolabel: 1 }));
    T.building('体育馆', { raise: raiseGym });
    T.building(857774704, { raise: raiseStation, p: [[-387.3, 350.2], [-322.4, 394.3], [-267.5, 430.7], [-279.4, 448.2], [-333.5, 411.2], [-399.2, 367.7]].map(([x, z]) => [x + 8, z + 4]) });
    T.path(60, { p: [[-328, 358], [-302, 373.6]] }); T.path(61, { p: [[-342, 429], [-314, 447.5]] });
    T.path(63, { p: [[-300, 371], [-302, 373.6], [-315, 394.3]] }); T.path(64, { p: [[-300, 371], [-326, 357]] }); T.path(65, { p: [[-333, 412], [-345, 431], [-354.3, 442.9]] });
    { const r = T.D.r.find((q) => q.ix === 171); T.road(171, { p: r.p.map(([x, z]) => (x > -440 && x < -150 ? [x - 0.5577 * 2.4, z + 0.83 * 2.4] : [x, z])) }); }
    // The avenue and the gym forecourt are paved from the outlines above; the lines stay for walking and driving.
    T.road(18, { bare: true, w: 21, p: [[109.6, 398.6], [101, 430], [95, 460], [87.5, 494.3], [83.8, 510.5], [77, 545], [62, 572], [46.4, 595.1], [30.1, 622]] });
    T.road(149, { bare: true }); T.road(150, { p: [[-60.5, 411.3], [-63.7, 409.9], [-64.5, 406.2], [-48.4, 345.4]] });
    T.addRoad({ bare: true, p: [[83.8, 510.5], [2.3, 491.2], [-1.2, 488], [-1.6, 480.9], [1.1, 471.1], [9.6, 444.4], [8.2, 430.8], [3, 425.4], [-60.5, 411.3]] });
    T.building(QUADRANT, { fl: 2, h: 6.5, st: 'plain', roof: 'roof:dark', hip: 0, towers: 0 });
    T.addBuilding({ name: '体育馆西侧平房', p: HUT, fl: 1, h: 3, st: 'shed', roof: 'roof:light', nolabel: 1 });
    T.pitch(1, { p: rect(181.3, 250.6, 499.1, 605.4) }); T.pitch(0, { p: FOOTBALL }); T.pitch(5, { p: rect(143.2, 257.2, 412.5, 451) });
    for (const [i, [x, z]] of Object.entries(HOOPS)) T.pitch(+i, { p: rect(x - 8.5, x + 8.5, z - 15.4, z + 15.4) });
    // The six volleyball bays of sportsGrounds.js, on their measured places.
    for (let i = 0; i < 6; i++) { const x = [357, 369.2, 381.2][i % 3], z = i < 3 ? 269.3 : 294.4; T.addPitch({ s: 'volleyball', n: '', id: `volleyball-${i + 1}`, p: rect(x - 6, x + 6, z - 12.4, z + 12.4) }); }
    // 会议中心 and 行政楼 stand further east and south than on the map; the ring road behind them is free again.
    T.building(548931192, { p: HALL_RING, raise: raiseConference }); T.building(548931191, { p: rect(-540, -459, 87, 103), fl: 8, raise: raiseAdmin });
    // The avenue 以诚路 stops square at 济群路: the last stretch is painted below, this line only joins the two for walking.
    const avenue = T.D.r.find((r) => r.ix === 8); T.road(8, { p: [YICHENG[0], ...avenue.p.slice(1)] }); T.addRoad({ bare: true, w: 10, n: '以诚路', p: [avenue.p[0], YICHENG[0]] });
    T.road(60, { w: 9.8 }); // the island is 8.8 m in radius
    T.addPath({ p: STRIPED, w: 4.7, bare: 1, noFoot: 1 });
    for (const p of PATHS) T.addPath({ p: p.map(([a, b]) => gateAt(a, b)), w: 1.7, col: '#8d8e8b' });
    T.addPath({ p: CLINIC_ARC, w: 2 }); T.addPath({ p: disc(-466.5, 57.5, 5, 20).concat([[-461.5, 57.5]]), w: 1.5 }); T.addPath({ p: curve([[-416, -343], [-415, -320], [-411, -297]], 3), w: 2.2 });
    T.addLanduse({ k: 'parking', p: rect(-422.5, -417.5, 157, 198), row: 1 }); T.addLanduse({ k: 'parking', p: rect(455, 498, 1, 7), row: 1 });
    T.square(2, null);
    T.road(63, { col: '#cbbdb0', w: 6, plain: true, p: [[-314.6, 228.6], [-306, 221], [-300, 215], [-291.7, 208], [-282.8, 204], [-276, 202], [-267, 201], [-258, 201.5], [-253.3, 203.8]] });
    for (const i of [15, 130, 131]) T.road(i, { col: '#c0bdb4', plain: true });
    T.water(2, { o: [T.chaikin(WEST_POND, 1)], lotus: false }); T.water(8, null);
    T.water(3, { o: POOLS.map(([x, z, a, b]) => T.circlePoly(x, z, 1, 22).map(([px, pz], i) => [x + (px - x) * a * (1 + 0.16 * Math.sin(i * 1.7)), z + (pz - z) * b * (1 + 0.16 * Math.cos(i * 1.3))])), lotus: false });
    // Routing keeps its lines; the paving is painted from the outlines above.
    T.road(6, { bare: true, w: 23 }); for (const i of [42, 47]) T.road(i, { bare: true, w: 10 });
    T.road(43, { bare: true, w: 7 }); T.road(8, { butt: 'start' });
    // Between 精业路 and the river bridge the boulevard is pale paving.
    T.road(128, { w: 12, col: '#c4c1b8', plain: true }); T.road(129, { p: [[89.7, -11.2], [83.3, -16.3]], w: 12, col: '#c4c1b8', plain: true, butt: 'end' });
    T.road(97, { col: '#aeaaa0', plain: true, butt: 'end' });
    T.road(46, { bare: true, w: 10, p: [[-404, -295], [-394.2, -291.6], [-341.2, -278], [-311.1, -258], [-289.7, -244.1], [-296.5, -260.3], [-312, -277.6], [-331.4, -290], [-350.1, -297.5], [-387.6, -307.5], [-401, -312]] });
    T.road(11, { p: [[-287.22, -683.86], [-351.9, -472.8], [-368.6, -418.3], [-374, -401.2], [-383, -372], [-387, -358], [-391.5, -340], [-398, -320], [-401, -312], [-404, -295], [-406, -290], [-410.8, -280.4], [-435.4, -190.5], [-455.8, -124.3], [-465.7, -91.9], [-498.4, -2.4]] });
    T.road(160, { p: [[-441.3, -323.6], [-401, -312]] });
    T.drop('rondoIsland');
  },
  layout(L) {
    L.gate({ x: GATE_AT[0], z: GATE_AT[1], a0: -33, a1: 32 });
    L.bridge([102.5, -2.5], { W: 16, sw: 2.3, road: 'bridgeConcrete' });
    // Only the middle of the footbridge is over water now; the ends still reach across both banks.
    L.bridge([-472.5, -334.5], { x: -466, z: -332, spans: 1, ramp: 12 });
  },
  ground: [
    { at: 'lawn', p: BANKS, fill: '#4f8a35', tex: 'grass' }, { at: 'paving', line: LEVEE, w: 4, fill: '#a3a199', edge: ['#8a8f72', 0.8] },
    ...FIELDS.map((p) => ({ at: 'lawn', p, fill: '#7f8a58', tex: 'grass' })), ...PONDS.map((p) => ({ at: 'paving', p, fill: '#3f5a2c', edge: ['#6d7550', 2.4] })),
    ...[[[446.5, 282], [474.5, 165], [512, 62], [560, -28], [617, -112], [728, -247]], [[395.5, 480], [416, 412], [446.5, 282]]].map((line) => ({ at: 'lawn', line, w: 14, fill: '#64803f', tex: 'grass' })),
    { at: 'lawn', p: YARD_STRIP, fill: '#bdbab2', tex: 'pave' }, { at: 'paving', draw: paintDepot },
    ...GYM_WOODS.map((p) => ({ at: 'lawn', p, fill: '#4f6a3e', tex: 'grass' })), ...[LAWN_N, LAWN_S].map((p) => ({ at: 'lawn', p, fill: '#7f9455', tex: 'grass' })),
    ...[[NORTH_YARD, '#b9ad9b', true], [GYM_YARD, '#c3c1bd', [[[-8, 450], [12, 450], [12, 468], [-8, 466]]]], [GYM_CROSS, '#c3c1bd'], [AVENUE, '#cfcac0'], [STAND_PLAZA, '#cfcac0'], [GATE_APRON, '#c6c1b7']].map(([p, fill, feet]) => ({ at: 'road', p, fill, tex: 'pave', hard: true, feet })), // columns: the service yard, and close by the gym's south-east corner
    { at: 'road', draw: paintGym }, { marks: GYM_BAYS },
    { at: 'lawn', p: YARD, fill: '#c9c5bb', tex: 'pave', hard: true }, { at: 'lawn', line: OVAL_PATH, w: 6, fill: '#c9c5bb', tex: 'pave', hard: true },
    { at: 'lawn', p: TURF, fill: '#2f5a42', turf: 1, hard: true }, { at: 'lawn', p: YARD_BED, fill: '#6b8a4c', tex: 'grass' },
    { at: 'lawn', p: rect(134.7, 262.5, 412.5, 451), fill: '#8f98cc', hard: true }, { at: 'lawn', p: rect(283.5, 295, 401, 524), fill: '#c98a77', hard: true },
    ...COURT_GROUND.map((p) => ({ at: 'lawn', p, fill: '#d3ab9a', hard: true })), { at: 'lawn', p: rect(283.5, 345.5, 491, 523), fill: '#c79888', hard: true }, { at: 'lawn', p: rect(283.5, 318, 522, 585.5), fill: '#c79888', hard: true },
    { at: 'lawn', p: SAND, fill: '#cdc09a', hard: true }, { at: 'lawn', p: FOOTBALL, fill: '#1f4c2c', turf: 1, hard: true },
    { at: 'lawn', p: STADIUM_WOOD, fill: '#4f6a3e', tex: 'grass' }, { at: 'lawn', p: SCRUB, fill: '#5d7845', tex: 'grass' }, { at: 'lawn', p: GROVE, fill: '#55713f', tex: 'grass' },
    { draw: paintField },
    { at: 'lawn', draw: paintMeadow },
    ...[[-24.6, -13.7], [11.9, 22.6]].map(([a0, a1]) => ({ p: [gateAt(a0, -3), gateAt(a1, -3), gateAt(a1, 8.4), gateAt(a0, 8.4)], fill: '#6d7276', edge: ['#6d7276', 1.2], hard: true })), // the carriageways widen up to the pavement
    { at: 'road', p: [gateAt(-33, 8.7), gateAt(32, 8.7), gateAt(32, 33), gateAt(-33, 33)], hard: true, draw() {} }, // one surface up to 龙眠大道, no kerbs across it
    { draw: (g, P) => paintGate(g, P, { a0: -33, a1: 32 }) },
    { draw(g, P) { P.traceLine(g, STRIPED); g.strokeStyle = '#b9b7ad'; g.lineWidth = 5.3; g.stroke(); for (const [a, b, fill] of STRIPES) { P.traceLine(g, P.offsetLine(STRIPED, (a + b) / 2)); g.strokeStyle = fill; g.lineWidth = b - a; g.stroke(); } } },
    ...ROUND_BEDS.map(([x, z, r]) => ({ p: disc(x, z, r), fill: '#5d6a3f', tex: 'grass', edge: ['#b9b6ac', 0.7] })), { p: disc(...ISLAND, 8.8), fill: '#7d9a58', tex: 'grass', hard: true },
    { at: 'road', p: avenueEnd(), fill: '#8f8a84' },
    { at: 'lawn', p: SOUTH_WOOD, fill: '#4f6a3e', tex: 'grass' }, { at: 'lawn', p: VERGE, fill: '#4f6a3e', tex: 'grass' },
    { at: 'lawn', p: WEST_MARSH, fill: '#7f9a63', tex: 'grass' }, { at: 'lawn', p: EAST_MARSH, fill: '#6b5a45' },
    { p: rect(-541, -460, 64, 73), fill: '#aaa69d', tex: 'pave', hard: true },
    { at: 'road', p: MEDIAN_S, fill: '#5f7a45', tex: 'grass', edge: ['#b9b6ac', 0.3] },
    { p: FORUM, fill: '#c9bcb0', hard: true }, { draw: paintForum },
    ...FORUM_BEDS.map((p) => ({ p, fill: '#6d6048' })),
    { at: 'road', p: MID_BRIDGE, fill: '#c0bdb4', tex: 'pave', hard: true },
    { at: 'road', line: [[90.3, -26.1], [76.3, -6.5]], w: 7, fill: '#54575a' }, // 精业路 across the mouth of the boulevard
    { at: 'road', line: [[-222, 267], [-245, 259.5], [-277.6, 244.8], [-307, 235]], w: 7.4, fill: '#54575a' }, { at: 'road', p: JUNCTION, fill: '#66686a', hard: true },
    { p: EAST, fill: BRICK },
    ...[WEST, EAST, disc(...RONDO, RONDO_R)].map((p, i) => ({ at: 'road', p, fill: BRICK, brick: 1, hard: true, feet: i > 1 && [disc(...RONDO, ISLAND_R - 1.5)] })), // a column may stand on the green island
    { at: 'road', draw: paintBrick },
  ],
  build(K) {
    buildGate(K); dressMetro(K, MAP.rl, K.rectPoly(-325.35, 403.2, 144.5, 21.2, Math.atan2(0.5577, 0.83))); stripedPath(K);
    for (const [x, z, r] of ROUND_BEDS) { const n = 14, p = []; for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * 6.2832; p.push([x + Math.cos(a) * r, z + Math.sin(a) * r]); } hedgeRow(K, hedgeKey(K, 'deep'), [...p, p[0]], 0.8, 0.7); }
    const rn = K.rnd('blocks'), pick = (a) => a[Math.floor(rn() * a.length)], roads = MAP.r.filter((r) => r.p.some(([x, z]) => x < -350 && z < 0 && x > -900));
    // Housing across the river: five and six storeys, tiled roofs.
    const c = Math.cos(0.08), s = Math.sin(0.08), clearOf = (p, x, z, L) => p.every((q) => K.pip(...q, HOUSING)) && ![...p, [x, z], [x - L / 4, z], [x + L / 4, z]].some(([qx, qz]) => roads.some((r) => r.p.some((e, i) => i && near({ x: qx, z: qz }, r.p[i - 1], e, 7))));
    for (let v = -470; v < 470; v += 37) for (let u = -190; u < 190;) {
      const L = [54, 46, 38].find((l) => { const m = u + l / 2, x = -480 + m * c - v * s, z = -510 + m * s + v * c; return clearOf(K.rectPoly(x, z, l, 15, 0.08), x, z, l); });
      if (!L) { u += 4; continue; }
      const m = u + L / 2; block(K, -480 + m * c - v * s, -510 + m * s + v * c, L, 12, 0.08, 0, 5 + Math.round(rn()), pick(['city', 'cityB', 'cityW']), pick(['roof:tileRed', 'roof:tileGrey', 'roof:tileRed'])); u += L + 13;
    }
    TOWERS.forEach(([x, z], i) => block(K, x, z, 47, 14, -0.297, 0, 22 + (i * 5) % 8, ['city', 'cityB', 'cityW'][i % 3])); TOWERS_N.forEach(([x, z], i) => block(K, x, z, 47, 14, 0.349, 0, 21 + (i * 3) % 7, ['cityW', 'city'][i % 2]));
    for (const [x, z] of LONG_SLABS) block(K, x, z, 72, 15, -0.436, 0, 18, 'cityB');
    K.addWalls('f:cityG', MALL, 0, 18); K.addCap('roof:light', MALL, 18); K.addParapet('trim:grey', MALL, 18, 1.2, 0.4);
    for (const [x, z, l, w] of [[650, 195, 24, 12], [700, 215, 30, 14], [725, 262, 18, 12]]) K.addBox('roof:mid', x, 18, z, l, w, 3, 0.25);
    for (const [x, z, l, w] of [[462, 541, 46, 24], [450, 574, 48, 22], [428, 601, 50, 16]]) { const p = K.rectPoly(x, z, l, w, 0.35); K.addWalls('f:shed', p, 0, 7); K.addCap('roof:light', p, 7); K.addParapet('trim:grey', p, 7, 0.6, 0.3); }
    PODIUM_SLABS.forEach(([x, z], i) => block(K, x, z, 68, 15, 0.576, 7, 10 + i % 3, ['cityW', 'city'][i % 2]));
    // The middle bays of the train sheds are roofed in grey translucent sheet.
    for (const [a, b, c, d] of TRAIN_SHEDS) { const on = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; K.addPrism('roof:mid', [on(a, d, 0.36), on(b, c, 0.36), on(b, c, 0.67), on(a, d, 0.67)], 9, 9.25, 'roof:mid'); }
    for (const p of [LAWN_N, LAWN_S]) kerb(K, ringOf(p));
    kerb(K, AVENUE.slice(0, 13)); kerb(K, [...AVENUE.slice(17)]);
    for (const p of STRIPS) { K.addPrism('curb', p, 0, 0.2); const q = K.insetPoly(p, 0.5); K.addPrism(hedgeKey(K, 'deep'), q, 0.2, 0.9); }
    const E = [0.96, 0.279], ang = Math.atan2(E[1], E[0]), at = (u, v) => [9.5 + E[0] * u - E[1] * v, 480 + E[1] * u + E[0] * v];
    for (const u of [-3.8, 0, 3.8]) for (const v of [-3.9, 0, 3.9]) { const [x, z] = at(u, v); K.addBox('stoneWarm', x, 0, z, 2.4, 2.4, 0.45, ang); K.addPrism(hedgeKey(K, 'deep'), K.rectPoly(x, z, 1.9, 1.9, ang), 0.45, 0.78); }
    for (const [x, z] of [[27.5, 485.5], [44.5, 490]]) K.addBox('granite', x, 0, z, 13, 1.2, 0.45, ang);
    // Landing behind the stand, reached by four steps; the first surface that fits counts, so the top one goes in first.
    for (let k = 3; k >= 0; k--) { const p = rect(112.6 + k * 1.1, 128.5, 543.5, 559); K.addPrism('stoneWarm', p, k * 0.3, (k + 1) * 0.3, 'deck'); K.walk(p, (k + 1) * 0.3); }
    for (const z of [543.8, 558.7]) { K.addBeam('metal', [117, 2.2, z], [128, 2.2, z], 0.07); for (let x = 117; x <= 128; x += 2.2) K.addCyl('metal', x, 1.2, z, 0.035, 1, 5); }
    // South-east gate: guard room with windows on three sides, low wall and a folding gate drawn half open.
    const ga = Math.atan2(8.5, 14), { t } = tint(K), gu = [Math.cos(ga), Math.sin(ga)], room = (u, v) => [56.5 + gu[0] * u - gu[1] * v, 599.5 + gu[1] * u + gu[0] * v];
    K.addBox('south:stone', 56.5, 0, 599.5, 4.5, 4.5, 3, ga, 'roof:light'); t.box('#8f918f', 56.5, 0, 599.5, 4.62, 4.62, 0.35, ga); t.box('#e3e1dc', 56.5, 3, 599.5, 5.4, 5.4, 0.3, ga); t.on('#cfccc5', (k) => K.addCap(k, K.rectPoly(56.5, 599.5, 5.4, 5.4, ga), 3, true));
    for (const l of [[room(1.7, 2.28), room(-1.7, 2.28)], [room(-2.28, 1.7), room(-2.28, -1.7)], [room(-1.7, -2.28), room(1.7, -2.28)]]) K.facadeLine(southGlass(K), l, 1, 2.6, { hit: false });
    K.addBox('south:stone', 62, 0, 602.6, 9, 0.5, 1.6, ga); K.addBox('south:stone', 38, 0, 588.6, 1, 1, 2.4, ga); foldingGate(K, [45.2, 593.4], [53.8, 598.5]);
    K.addBox('roof:metalBlue', -20, 6.55, 397.4, 7.5, 12.5, 0.12, 0.02);
    kerb(K, ringOf(YARD_BED), { piece: 2 });
    K.addFenceRect([[295, 440], [295, 402.5], [351.3, 402.5], [351.3, 491], [295, 491], [295, 444]], 4, true);
    K.addFenceRect([[369, 255.8], [354, 255.8], [354, 230], [388.5, 230], [388.5, 255.8], [373, 255.8]], 3, true);
    // Canopy over the west end of the tennis courts.
    K.addPrism('membrane', rect(135, 142, 420.5, 444.5), 3, 3.18); for (let z = 421.5; z < 445; z += 7.3) for (const x of [135.6, 141.4]) K.addCyl('metal', x, 0, z, 0.07, 3, 6);
    for (const p of FORUM_BEDS) kerb(K, ringOf(p), { h: 0.35, w: 0.45, key: 'stoneWarm' });
    kerb(K, [...JUNCTION.slice(1, 8)]); kerb(K, JUNCTION.slice(9, 16));
    reeds(K, WEST_MARSH, 1.9); reeds(K, EAST_MARSH, 1.5);
    for (const l of [WEST_N, WEST_S, EAST_N, EAST_S]) kerb(K, l); for (const p of [MEDIAN, BED]) kerb(K, ringOf(p), { piece: 2 });
    kerb(K, ringOf(K.circlePoly(...RONDO, ISLAND_R, 48)), { h: 0.3, w: 0.3, key: 'granite' });
    // Ring road kerb: open towards the three arms of 以仁路.
    const arc = (a0, a1) => Array.from({ length: 25 }, (_, i) => { const a = a0 + (a1 - a0) * i / 24; return [RONDO[0] + Math.cos(a) * RONDO_R, RONDO[1] + Math.sin(a) * RONDO_R]; });
    kerb(K, arc(-2.2, -0.12)); kerb(K, arc(0.85, 2.95));
  },
  clearCity: [HOUSING, EAST_CITY],
  clear: [BANKS, LAWN_N, LAWN_S, MEADOW, WEST_MARSH, EAST_MARSH, gateGarden, disc(...ISLAND, 9.4), disc(-451, 113, 1), disc(-432, 151, 1), disc(...RONDO, RONDO_R + 1)],
  plant(G) {
    G.area('west belts', (A) => WEST_BELTS.forEach((p, i) => A.fill(p, i ? 6 : 7, [['camphor', 5], ['metasequoia', 1], ['shrub', 2]], { s: 0.85 })));
    G.area('west housing', (A) => A.fill(HOUSING, 19, [['camphor', 4], ['shrub', 1]], { s: 0.8 }));
    G.area('福英路', (A) => { A.row([[395.5, 480], [416, 412], [446.5, 282], [474.5, 165], [512, 62], [560, -28], [617, -112], [728, -247]], 8, 'camphor', { s: 0.6 }); A.row([[409, 535], [441, 420], [470, 290], [499, 172], [508, 130]], 8, 'camphor', { s: 0.85 }); A.row([[543, 60], [583, -15], [640, -100]], 8, 'camphor', { s: 0.85 }); A.row([[675, -145], [752, -240]], 8, 'camphor', { s: 0.85 }); });
    G.area('ponds', (A) => { for (const p of PONDS) A.row(A.insetPoly(p, -5), 9, ['willow', 'camphor', 'shrub'], { s: 0.8 }); for (const p of FIELDS.slice(0, 2)) A.fill(p, 22, 'shrub', { s: 0.7 }); });
    G.area('east blocks', (A) => { for (const p of [[[440, 420], [760, 560], [760, 740], [440, 740]], [[570, 240], [660, 250], [760, 310], [760, 470], [560, 430]]]) A.fill(p, 17, [['camphor', 3], ['shrub', 1]], { s: 0.8 }); });
    G.area('gym lawns', (A) => { for (const [x, z] of [[32, 469.5], [38.5, 472], [45, 473], [51, 475], [57, 477], [63, 478.5], [69, 480], [75, 481.5], [23, 499.5], [29.5, 501], [36, 503.5], [42, 505], [48, 507], [54, 508.5], [60, 511], [66, 513]]) A.put('camphor', x, z, 0.42); A.fill([[30, 536], [58, 545], [47, 568], [24, 547]], 6, [['cherry', 2], ['camphor', 1]], { s: 0.6 }); });
    GYM_WOODS.forEach((p, i) => G.area('gym wood ' + i, (A) => A.fill(p, 6.5, [['camphor', 5], ['metasequoia', 1], ['shrub', 2]], { s: 0.92 })));
    G.area('avenue', (A) => { A.row([[122, 408], [114, 450], [104, 490], [97, 530]], 7, 'camphor', { off: -2, s: 0.8 }); });
    G.area('stadium wood', (A) => { for (let d = 6; d < 60; d += 7) A.row(A.offsetLine(curve([[60, 560], [128, 596], [140, 612], [158, 634], [190, 650], [216, 655], [244, 649], [268, 632]]), d).filter((q) => A.pip(q[0], q[1], STADIUM_WOOD)), 6.5, ['camphor', 'camphor', 'metasequoia']); });
    G.area('stadium scrub', (A) => A.fill(SCRUB, 6, [['shrub', 3], ['camphor', 1]]));
    G.area('stadium grove', (A) => A.fill(GROVE, 6, [['camphor', 3], ['cherry', 1]], { s: 0.85 }));
    G.area('stand row', (A) => { for (const off of [0, 5]) A.row(curve([[143 - off, 477], [131 - off, 494], [123 - off, 512], [119 - off, 526]]), 4, 'camphor', { s: 0.7 }); });
    G.area('yard bed', (A) => { for (const [x, z] of [[263, 461.5], [269, 463], [273.5, 468], [272, 461]]) A.put('camphor', x, z, 0.55); });
    G.area('gate garden', plantGate);
    G.area('station verge', (A) => A.row([[-150, 19.2], [150, 19.2]].map(([u, v]) => underStation(u, v)), 10, 'camphor', { s: 0.8 }));
    G.area('roundabout', (A) => { for (const [x, z] of [[-115, 305], [-116.4, 303.4], [-113.6, 303.2], [-115.4, 307.2], [-113.4, 306.4]]) A.put('shrub', x, z, 0.8); });
    G.area('junction beds', (A) => { for (const [x, z, r] of ROUND_BEDS) A.fill(disc(x, z, r - 1.6), 2.2, 'shrub', { s: 0.6 }); });
    G.area('forum', (A) => { for (const p of FORUM_BEDS) for (const dx of [2.8, 7, 11.2, 15.4]) for (const dz of [3.2, 9]) A.put('camphor', p[0][0] + dx, p[0][1] + dz, 0.62); A.fill([[-450, 192], [-433, 180], [-433, 162], [-452, 170], [-440, 180]], 4, [['camphor', 1], ['shrub', 2]], { s: 0.7 }); });
    G.area('meadow clumps', (A) => { A.fill(A.circlePoly(-237, 301, 17, 20), 5.5, [['camphor', 4], ['metasequoia', 1]]); A.fill(A.circlePoly(-150, 335, 14, 20), 5.5, 'camphor'); });
    G.area('south wood', (A) => A.fill(SOUTH_WOOD, 7.5, [['camphor', 4], ['metasequoia', 2], ['maple', 1]]));
    G.area('verge', (A) => A.fill(VERGE, 7, [['camphor', 4], ['cedar', 1], ['shrub', 2]], { holes: [rect(-331, -294, 357, 395)] }));
    G.area('marsh edge', (A) => { A.row(ringOf(EAST_MARSH), 8, ['willow', 'camphor', 'shrub'], { off: 3 }); A.row(ringOf(WEST_MARSH), 9, ['camphor', 'shrub'], { off: -3 }); });
    G.area('west gate median', (A) => { for (const [x, z] of [[-331, -279.5], [-326, -275], [-321.5, -271.5]]) A.put('camphor', x, z, 0.75); pits(A, curve([[-376, -295], [-350, -287], [-336, -281]]), 6, ['shrub'], 0.5); });
    G.area('west gate rows', (A) => { A.row(WEST_N.slice(0, 26), 8, 'camphor', { off: -3.2 }); A.row(WEST_S, 8, 'camphor', { off: 3.4 }); });
    G.area('rondo', (A) => {
      for (const [r, n] of [[12.3, 34], [9.6, 26], [6.8, 18], [4, 10], [1.2, 3]]) for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + r; A.put('shrub', RONDO[0] + Math.cos(a) * r, RONDO[1] + Math.sin(a) * r, 0.75); }
    });
    G.area('bed', (A) => { const l = curve([[-11, -80], [19, -59], [44, -43.7], [58, -34.5]]); pits(A, l, 11, ['camphor', 'cherry', 'camphor'], 0.6); pits(A, l, 3, ['shrub'], 0.6); });
    G.area('east rows', (A) => { A.row(EAST_N, 8, 'camphor', { off: -3.2, s: 0.9 }); A.row(EAST_S, 8, 'camphor', { off: 3.2, s: 0.9 }); });
  },
};

