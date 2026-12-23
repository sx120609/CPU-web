import { dormFacades, dormMats, frame, rect4, wallMat, WIN } from './eastKit.js';
import { leanRoof, roofLine, tileFront, tileHeights } from './eastTile.js';

// Student dorms A-G as the bars they are. The 2021 outlines of 文轩/文菁/文萃/文澜 and 文枢/文昌 were traced round roof and
// shadow together, which made the slabs twice as deep. Roof outlines: satellite measurement 2026-12, +-1.5 m.
// Faces: 文萃/文轩/文菁/文澜 taupe tiles with white balcony frames (s24, r02, r44, r51; see eastTile.js);
// 文枢/文昌 clay tiles, every bay an open part with rails beside a part with a solid parapet (r03, s22, gables r24);
// 文思苑 grey-taupe brick with glazed stair slots between white double balconies (background of t23, north and east sides;
// the south side repeats the balconies as an assumption). Six storeys: counted for 文枢/文昌, from height and shadow for the others.
//
// bars [x0, z0, x1, z1, kind]   gabled slabs, balconies on the south side, or the east side when they run north-south;
//   'low' has four storeys, 'lean' four under a slate leaning against the slab behind (r44, s24)
// wings [cx, cz, L, W, ang]   low ones at an angle, balconies towards the river (r51)
// round / low   polygons: full height with a flat roof / single-storey links
// stair [x0, z0, x1]   tower on the north side rising above the roof     box [x, z]   small stair head at the north eave
const WING = -0.918, WING_B = -1.183;
export const SLABS = [
  ['文轩苑1号楼', 554190462, { bars: [[144, 187, 193, 196], [175, 195.8, 191, 204, 'lean']], stair: [[150, 182.5, 158]] }],
  ['文轩苑2号楼', 554190461, { bars: [[130, 222, 159, 231], [158, 218.5, 176, 228]], low: [[[166, 203.5], [176, 203.5], [176, 219], [166, 219]]], stair: [[135.5, 219, 143.5]] }],
  ['文轩苑3号楼', 554190458, { bars: [[102, 203, 130, 212]], stair: [[108, 200, 116]] }],
  ['文轩苑4号楼', 554190456, { bars: [[72, 185.5, 101, 195]], stair: [[82, 181.5, 90]] }],
  ['文轩苑5号楼', 554190452, { bars: [[84.5, 147.5, 130, 157]], wings: [[73, 153.7, 22.5, 10, WING]], round: [[[117.5, 156.5], [121.5, 161.3], [124.1, 162.4], [126.8, 162.2], [128.9, 160.9], [130.6, 158], [133.4, 155.4], [134.6, 152.6], [134.6, 148], [129.5, 147.6]]], stair: [[91.7, 144.5, 100.5]] }],
  ['文轩苑6号楼', 554190449, { bars: [[113.5, 112, 142, 121]], wings: [[101.2, 117.5, 22.5, 10, WING]], stair: [[120.6, 108.9, 129]] }],
  ['文轩苑7号楼', 554190446, { bars: [[145, 131.3, 172, 140]], stair: [[150, 128, 158]] }],
  ['文轩苑8号楼', 554190443, { bars: [[174, 149.6, 205, 158], [190, 157.8, 205, 167, 'lean']], low: [Array.from({ length: 16 }, (_, i) => [181.2 + Math.cos(i * Math.PI / 8) * 8.2, 167.4 + Math.sin(i * Math.PI / 8) * 8.2])], stair: [[179, 146.6, 187]] }],
  ['文菁苑1号楼', 554190468, { bars: [[53, 346, 98, 355.5], [83, 355.3, 100, 365, 'lean']], stair: [[60.5, 343, 69]] }],
  ['文菁苑2号楼', 554190469, { bars: [[13, 344, 41, 353.3]], stair: [[20.5, 340.9, 28]] }],
  ['文菁苑3号楼', 554190470, { bars: [[-17, 332, 12, 341]], wings: [[-16.6, 315.7, 21, 9.6, WING_B]], stair: [[-8.5, 329.2, -1]] }],
  ['文菁苑4号楼', 554190471, { bars: [[-1, 296, 45, 305.5]], wings: [[-1.2, 280, 21, 9.6, WING_B]], round: [[[29.7, 305], [31.4, 308.3], [33.1, 310], [36.2, 311.4], [39.2, 311.6], [41.5, 310.6], [43, 309.1], [45.7, 305.6], [47.4, 303.6], [48.4, 300], [47.6, 297], [44.6, 296.1]]], stair: [[5.7, 293.2, 14]],
    low: [[[-8.6, 291.5], [-0.6, 293.6], [-1, 303], [-7, 303.5]]] }],
  ['文菁苑5号楼', 554190473, { bars: [[12.6, 260.2, 42, 269.5]], wings: [[12.7, 245, 21, 9.6, WING_B]], stair: [[20, 257.2, 28]], low: [[[4, 256.5], [12.7, 258.5], [12.7, 267], [6, 267.5]]] }],
  ['文菁苑6号楼', 554190463, { bars: [[28, 225.3, 56, 234.5]], stair: [[34.5, 222, 43]] }],
  ['文菁苑7号楼', 554190464, { bars: [[57, 243.5, 87, 252.5]], stair: [[63.5, 240.3, 71.5]] }],
  ['文菁苑8号楼', 554190465, { bars: [[86, 262.7, 115, 271.5]], stair: [[92, 259.2, 99.5]] }],
  ['文菁苑9号楼', 554190466, { bars: [[67.5, 304.6, 113, 313.5], [101.8, 313.3, 113, 322.9, 'lean']], round: [[[84.5, 313.3], [83.2, 314.9], [82.4, 317], [82.6, 319.1], [83.9, 321.1], [87, 322], [88.1, 322.7], [90.1, 326.7], [92.5, 327.8], [95.9, 327.8], [98.3, 327], [101.8, 322.9], [101.8, 313.3]]], stair: [[75, 301.2, 83]] }],
  ['', 554190467, { low: [[[111, 271.3], [121.5, 271.3], [121.5, 306], [114, 306], [114, 296], [109.5, 296], [109.5, 277], [111, 277]]] }],
  ['文萃苑1号楼', 554190435, { bars: [[234, 167.3, 274, 177], [233.7, 158, 249, 167.5, 'low']], stair: [[267, 163, 275]] }],
  ['文萃苑2号楼', 554190434, { bars: [[286, 157.5, 328, 168], [287, 148, 303, 157.7, 'low']], stair: [[322, 152.5, 330]] }],
  ['文萃苑3号楼', 554190437, { bars: [[291.5, 195.3, 314, 204], [313.8, 177.3, 323.7, 201, 'low']], stair: [[293, 192.4, 300]] }],
  ['文萃苑4号楼', 554190438, { bars: [[257, 240.4, 288, 250], [283, 235.4, 307.2, 244.2], [307, 218.3, 317.5, 241.5, 'low']], stair: [[284, 232.2, 292]] }],
  ['文萃苑5号楼', 554190440, { bars: [[207, 240, 246, 249.3], [204, 230, 219, 240.2, 'low']], stair: [[238.5, 236.7, 246]] }],
  ['文萃苑6号楼', 554190436, { bars: [[221, 203.8, 261, 212.7], [218, 194, 234, 204, 'low']], stair: [[239, 201, 247.5]] }],
  ['文澜苑1号楼', 554190476, { bars: [[143, 330.6, 199, 340], [143, 321, 158, 330.8, 'low']], stair: [[178, 327.3, 186.5]] }],
  ['文澜苑2号楼', 554190477, { bars: [[157, 295.3, 201, 304.8]], stair: [[185.5, 292, 194]] }],
  ['文澜苑2号楼', 554190478, { bars: [[204, 281.8, 240, 291]], stair: [[232, 278.7, 240]] }],
  ['文澜苑3号楼', 554190479, { bars: [[248, 281.8, 279, 291.2], [275, 291, 302, 302]], stair: [[247.6, 278.7, 255]] }],
  ['文澜苑4号楼', 554190480, { bars: [[242, 319, 271, 329], [266, 327.3, 295, 339]], stair: [[242, 315.5, 250]] }],
  ['文澜苑5号楼', 554190474, { bars: [[221, 354.3, 261, 364.3], [202, 363.8, 233, 374.3]], stair: [[222, 351.4, 230]] }],
  ['文澜苑6号楼', 554190475, { bars: [[150, 366.3, 194, 375.3], [128.5, 368.6, 155, 378], [128.5, 359, 145.5, 368.8, 'low']], stair: [[164, 363.5, 172]] }],
];
export const BLOCKS = [
  ['文枢苑1号楼', 553917168, { bars: [[297, -98.6, 315.5, -89.6], [306, -100.4, 326, -92]], box: [[301, -98.6], [321, -100.4]] }],
  ['文枢苑2号楼', 553917163, { bars: [[228.5, -68, 258, -58.8], [252, -64, 284, -54.6], [278, -60, 304, -51.2], [231, -86.5, 244.5, -67.8]], box: [[235, -68], [275, -64], [299, -60]] }],
  ['文枢苑3号楼', 553917159, { bars: [[247, -106, 278, -96.4], [250.5, -125.5, 261, -105.8]], box: [[272, -106]] }],
  ['文枢苑4号楼', 553917151, { bars: [[265, -145.5, 298, -135.4], [268.6, -163.4, 278.5, -145.3]], box: [[291, -145.5]] }],
  ['文枢苑5号楼', 553917146, { bars: [[276, -180.5, 311, -170.4], [303, -177.6, 331, -167.6], [329, -175, 360, -165]], box: [[281, -180.5], [325, -177.6], [353, -175]] }],
  ['文枢苑6号楼', 553917155, { bars: [[313.5, -137, 344, -126.4], [326, -139.4, 358, -129]], box: [[318, -137], [343, -139.4]] }],
  ['文昌苑1号楼', 553917184, { bars: [[367, -114, 385, -104.6], [380, -116.4, 399.8, -106.8]], box: [[371, -114], [395, -116.4]] }],
  ['文昌苑2号楼', 553917192, { bars: [[379.4, -152.4, 412, -142.8], [406, -149.8, 440, -140], [436, -147, 461, -136]], box: [[383, -152.4], [433, -149.8], [457, -147]] }],
  ['文昌苑3号楼', 553917189, { bars: [[415, -107.4, 438.6, -98.2], [434.8, -121.6, 445.4, -107.2]], box: [[418, -107.4], [430.5, -107.4]] }],
  ['文昌苑4号楼', 553917181, { bars: [[393.4, -67, 418.4, -57.8], [413.8, -82.4, 424, -66.8]], box: [[397, -67], [410, -67]] }],
  ['文昌苑5号楼', 553917172, { bars: [[326.6, -32.4, 353, -23.6], [349, -29.8, 377, -19.8], [370.4, -26.6, 398.4, -16.4], [393, -42, 403.8, -26.4]], box: [[331, -32.4], [369, -29.8], [387.5, -26.6]] }],
  ['文昌苑6号楼', 553917177, { bars: [[330, -72.4, 378.6, -62.4]], box: [[337, -72.4], [373.5, -72.4]] }],
];
// White flat roofs with plant; the dark-roofed annexes are low.
export const STRIPED = [
  ['文思苑1号楼', 553917142, { bars: [[440.5, -196, 491, -183]] }],
  ['文思苑2号楼', 553917137, { bars: [[370, -244, 424.5, -231]] }],
  ['文思苑3号楼', 553917133, { bars: [[439, -237, 474.5, -221.5]] }],
  ['文思苑4号楼', 553917130, { bars: [[484.5, -239, 521, -223]], annex: [[506.5, -223.2], [496.9, -208.5], [507.6, -201], [521, -219.8], [521, -223.2]] }],
  ['文思苑5号楼', 553917112, { bars: [[326, -286, 380, -273.3]], annex: [[320.6, -277], [334.8, -277], [334.7, -263], [320.6, -263]] }],
  ['文思苑6号楼', 553917117, { bars: [[391.5, -286, 426, -273]] }],
  ['文思苑7号楼', 553917122, { bars: [[437, -279.5, 475.5, -266]] }],
  ['文思苑8号楼', 553917125, { bars: [[481.5, -279.5, 538, -266]], annex: [[521, -266.4], [536.8, -266.4], [536.8, -254], [521, -254]] }],
  ['文思苑9号楼', 553917104, { bars: [[351, -327.5, 406.5, -312.5]], annex: [[348.5, -319.5], [364, -319.5], [364, -303.3], [348.5, -303.3]] }],
  ['文思苑10号楼', 553917109, { bars: [[425.5, -327, 481, -313.5]], annex: [[480, -326], [492.8, -326], [505.5, -310.5], [505.5, -302.3], [494.2, -302.3], [481, -318]] }],
];

const area = (p) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
// Long axis u, balcony side v.
const bar = ([x0, z0, x1, z1, kind = 'main']) => (x1 - x0 >= z1 - z0 || kind === 'lean'
  ? { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, L: x1 - x0, W: z1 - z0, ang: 0, kind } : { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, L: z1 - z0, W: x1 - x0, ang: -Math.PI / 2, kind });
function hull(points) {
  const s = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]), turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const half = (list) => { const o = []; for (const q of list) { while (o.length > 1 && turn(o[o.length - 2], o[o.length - 1], q) <= 0) o.pop(); o.push(q); } o.pop(); return o; };
  return half(s).concat(half(s.reverse()));
}
const LOOK = {
  // open / solid: widths of the two halves of a bay; strip: bare wall between bays
  tile: { st: 'dormTile', win: WIN.tile },
  clay: { st: 'dormClay', win: WIN.clay, open: 2.7, solid: 1.4, strip: 1 },
};
const NAMED_TOWER = '文菁苑8号楼'; // r02 shows the letters on one tower of 文菁苑; which one is not known

export function dormData(T) {
  dormFacades(T);
  for (const [list, kind] of [[SLABS, 'tile'], [BLOCKS, 'clay']]) for (const [name, osm, d] of list) {
    const slabs = (d.bars || []).map(bar).concat((d.wings || []).map(([cx, cz, L, W, ang]) => ({ cx, cz, L, W, ang: ang + Math.PI, kind: 'low' })));
    const parts = slabs.map((s) => T.rectPoly(s.cx, s.cz, s.L, s.W, s.ang)), towers = (d.stair || []).map(([x0, z0, x1]) => {
      const b = d.bars.find((q) => q[0] < (x0 + x1) / 2 && q[2] > (x0 + x1) / 2 && q[1] > z0 && q[1] < z0 + 6); return [x0, z0, x1, b[1] + 3.2];
    });
    parts.push(...(d.round || []), ...towers.map((t) => rect4([t[0], t[1], t[2], t[3] - 3])), ...(d.low || []));
    T.building(osm, { name, p: hull(parts.flat()), parts, src: 'sat', raise: slabDorm, hip: 0, fl: 6, st: LOOK[kind].st, plan: { kind, slabs, round: d.round || [], low: d.low || [], towers, box: d.box || [] } });
  }
  for (const [, osm, d] of STRIPED) {
    const parts = d.bars.map(rect4).concat(d.annex ? [d.annex] : []);
    T.building(osm, { p: hull(parts.flat()), parts, src: 'sat', raise: brickDorm, fl: 6, st: 'dormBrick', plan: { slabs: d.bars.map(bar), annex: d.annex } });
  }
}

const at = (s, u, v) => [s.cx + Math.cos(s.ang) * u - Math.sin(s.ang) * v, s.cz + Math.sin(s.ang) * u + Math.cos(s.ang) * v];

// Ridge a little towards the balconies, a coping of the wall's own tiles up both gables.
function gable(K, F, s, h, wall) {
  const half = s.W / 2, eave = 0.45, rv = s.W * 0.1, y = roofLine(s, { wall: h });
  const V = (x, z) => -(x - s.cx) * Math.sin(s.ang) + (z - s.cz) * Math.cos(s.ang), e = s.L / 2;
  for (const k of [-1, 1]) {
    const v = k * (half + eave); K.addSlopedPrism('trim:grey', [at(s, -e, rv), at(s, e, rv), at(s, e, v), at(s, -e, v)], h - 0.32, (x, z) => y(V(x, z)), 'roof:tileGrey');
    for (const q of [-1, 1]) { const u = q * (e + 0.02), o = u + q * 0.02, t = 0.4; // coping
      F.quad(wall, [o, v, h - 0.34, 0, 0], [o, rv, h - 0.1, 1, 0], [o, rv, y(rv) + 0.3, 1, 1], [o, v, y(v) + 0.3, 0, 1], [q, 0, 0]);
      F.quad(wall, [o, v, y(v) + 0.3, 0, 0], [o, rv, y(rv) + 0.3, 1, 0], [u - q * t, rv, y(rv) + 0.3, 1, 0.1], [u - q * t, v, y(v) + 0.3, 0, 0.1], [0, 0, 1]);
      if (!K.low) F.quad(wall, [u - q * t, v, y(v), 0, 0], [u - q * t, rv, y(rv), 1, 0], [u - q * t, rv, y(rv) + 0.3, 1, 0.1], [u - q * t, v, y(v) + 0.3, 0, 0.1], [-q, 0, 0]);
    }
  }
}

function tileSlab(K, b, s) {
  const { fh } = b.cls, key = 'f:dormTile', trim = 'dorm:tileTrim', F = frame(K, s.cx, s.cz, s.ang), e = s.L / 2, w = s.W / 2, H = tileHeights(s, b.cls.fl, fh), { slabs } = b.plan, own = slabs.indexOf(s);
  const hit = (u, v, list) => { const [x, z] = at(s, u, v); return list.some((q) => K.pip(x, z, q)); }, others = b.parts.filter((q, j) => j !== own), leans = b.parts.filter((q, j) => slabs[j]?.kind === 'lean' && j !== own);
  if (s.kind === 'lean') { leanRoof(K, F, s, key, trim, H); F.hit(-e, e, -w, w, 0, H.eave); }
  else {
    F.hit(-e, e, -w, w, 0, H.wall); F.line(key, -e, e, -w, 0, H.wall, -1); F.bare(key, -e, e, 0, w, 0, H.wall); gable(K, F, s, H.wall, trim);
    for (const q of [-1, 1]) { F.bare(key, -e, e, -w, w, 0, H.wall, q); if (!hit(q * (e + 1), -w * 0.1, others)) for (let f = 0; f < H.fl; f++) F.window(key, WIN.tile, q * (e + 0.03), -w * 0.1, f * fh + 0.95, { W: 0.95, H: 1.45, end: q }); }
  }
  K.addWalls('plinth', K.insetPoly(K.rectPoly(s.cx, s.cz, s.L, s.W, s.ang), -0.05), 0, 0.5);
  tileFront(K, F, s, key, H, fh, { free: (u) => !hit(u, w + 1.6, others), over: (u) => hit(u, w + 1.6, leans), ends: (q) => !hit(q * (e + 1), w, others) });
}

function slab(K, b, s, others, h) {
  const k = LOOK.clay, { fh, fl } = b.cls, key = 'f:' + k.st, F = frame(K, s.cx, s.cz, s.ang), e = s.L / 2, w = s.W / 2, low = K.low, D = 1.5, T = 0.36, white = 'dorm:frame', trim = 'dorm:clayTrim';
  const blocked = (u, v) => { const [x, z] = at(s, u, v); return others.some((q) => K.pip(x, z, q)); };
  // body: windows on the rear, bare tiles behind the balconies, two staggered columns of windows on each gable
  F.hit(-e, e, -w, w, 0, h); F.line(key, -e, e, -w, 0, h, -1); F.bare(key, -e, e, 0, w, 0, h); K.addWalls('plinth', K.insetPoly(K.rectPoly(s.cx, s.cz, s.L, s.W, s.ang), -0.05), 0, 0.5);
  for (const q of [-1, 1]) {
    F.bare(key, -e, e, -w, w, 0, h, q); if (blocked(q * (e + 1), 0)) continue;
    for (let f = 0; f < fl; f++) for (const [v, dy] of [[-w * 0.42, 1.0], [w * 0.2, 2.2]]) if (f * fh + dy + 1.7 < h + 0.4 && !blocked(q * (e + 1), v)) F.window(key, k.win, q * (e + 0.03), v, f * fh + dy, { W: 0.95, H: 1.45, end: q });
  }
  gable(K, F, s, h, trim);
  const wide = k.open + k.solid + 3 * T, n = Math.max(1, Math.round((s.L - 0.5 + k.strip) / (wide + k.strip))), scale = (s.L - 0.5 - (n - 1) * k.strip) / (n * wide), seed = Math.abs(Math.round(s.cx * 3 + s.cz * 7));
  const free = (u) => !blocked(u, w + 1.6);
  for (let i = 0; i < n; i++) {
    const a = -e + 0.25 + i * (wide * scale + k.strip), P = T * scale, u1 = a + P, u2 = u1 + k.open * scale, u3 = u2 + P, u4 = u3 + k.solid * scale, z = u4 + P, o = w + D;
    if (!free(a) || !free((a + z) / 2) || !free(z)) continue;
    F.hit(a, z, w, o, 0, h);
    for (const [p, q] of [[a, u1], [u2, u3], [u4, z]]) F.box(white, p, q, w, o, 0, h - 0.3, 'flr');
    F.box(white, a, z, w - 0.1, o + 0.04, h - 0.34, h + 0.06, 'flrtd');
    for (let f = 0; f < fl; f++) {
      const y = f * fh, [p0, p1, q0, q1] = [u1, u2, u3, u4], door = Math.min(1.9, (p1 - p0) * 0.72);
      F.window(key, k.win, (p0 + p1) / 2, w + 0.02, y + 0.12, { W: door, H: 2.3 }); F.window(key, k.win, (q0 + q1) / 2, w + 0.02, y + 0.95, { W: Math.min(1.5, (q1 - q0) * 0.8), H: 1.5 });
      if (!f) { for (const [p, q] of [[u1, u2], [u3, u4]]) { if (!low) F.box(white, p, q, o - 0.12, o - 0.02, 0, 0.5, 'ft'); F.sheet('dorm:rail', p, q, o - 0.06, 0.5, fh - 0.28, [0, 0, (q - p) / 2, 0.5]); } continue; }
      F.box(white, u1, u4, w, o - 0.05, y - 0.28, y + 0.02, low ? 'fd' : 'fdt');
      F.sheet('dorm:rail', p0, p1, o - 0.12, y + 0.04, y + 1.08, [0, 0.5, (p1 - p0) / 2, 1]);
      F.box(white, q0, q1, o - 0.14, o - 0.02, y, y + 1.3, low ? 'f' : 'ft');
      const r = (seed + i * 13 + f * 7) % 9;
      if (r < (low ? 4 : 6)) { // condenser on a shelf over the parapet
        const m = (q0 + q1) / 2 + (r % 2 ? 0.1 : -0.1), g = o - 0.42, Y = y + 1.95; F.sheet('dorm:ac', m - 0.42, m + 0.42, g + 0.3, Y, Y + 0.58, [0, 0, 1, 1]);
        if (!low) { F.box(white, m - 0.42, m + 0.42, g, g + 0.3, Y, Y + 0.58, 'lr'); F.box(white, m - 0.5, m + 0.5, g - 0.05, g + 0.36, Y - 0.07, Y, 'fd'); }
      }
      if (!low && r % 4 === 1) { const c = (seed + i * 5 + f * 3) % 4; F.sheet('dorm:cloth', p0 + 0.1, p1 - 0.1, o - 0.45, y + 1.35, y + 2.5, [c % 2 * 0.5 + 0.004, (c >> 1) * 0.5, c % 2 * 0.5 + 0.496, (c >> 1) * 0.5 + 0.496]); }
    }
    if (!low && i < n - 1 && free(z + k.strip)) F.box(white, z + k.strip / 2 - 0.08, z + k.strip / 2 + 0.08, w, w + 0.14, 0, h - 0.35, 'flr'); // downpipe
  }
}

function door(K, x, z, nz = -1) {
  K.addBox('f:ribbonGlass', x, 0.12, z + nz * 0.08, 2.6, 0.12, 2.6); K.addBox('trim:white', x, 2.95, z + nz * 0.95, 4, 1.9, 0.24); K.addBox('stoneWarm', x, 0, z + nz * 0.9, 3.6, 1.8, 0.14);
}

function wallMats(K) {
  wallMat(K, 'dorm:tileTrim', '#8e8170', { roughness: 0.85 }); wallMat(K, 'dorm:clayTrim', '#bf8a6c', { roughness: 0.85 }); wallMat(K, 'dorm:brickTrim', '#a39c90', { roughness: 0.85 }); wallMat(K, 'dorm:frame', '#e9e6dd', { roughness: 0.8 });
}

function slabDorm(K, b) {
  dormMats(K); wallMats(K);
  const { slabs, round, low, towers, box, kind } = b.plan, h = b.cls.fl * b.cls.fh, key = 'f:' + b.cls.st, trim = kind === 'clay' ? 'dorm:clayTrim' : 'dorm:tileTrim';
  slabs.forEach((s, i) => (kind === 'tile' ? tileSlab(K, b, s) : slab(K, b, s, b.parts.filter((q, j) => j !== i), h)));
  for (const p of round) { K.addWalls(key, p, 0, h); K.addWalls('plinth', K.insetPoly(p, -0.05), 0, 0.5); K.addCap('roof:tileGrey', p, h + 0.25); K.addParapet(trim, p, h, 0.55, 0.3); }
  for (const p of low) { K.addWalls('f:plain', p, 0, 3.6); K.addWalls('plinth', K.insetPoly(p, -0.05), 0, 0.5); K.addCap('roof:dark', p, 3.6); K.addParapet('trim:white', p, 3.6, 0.5, 0.25); }
  for (const [x0, z0, x1, z1] of towers) { // blank but for the small square holes on the left half of the north face; its top slopes down from the eave (s24)
    const d = z1 - z0 - 3.2, Y = h + 0.5, H = Y - 1.2, F = frame(K, (x0 + x1) / 2, z0, Math.PI), w = (x1 - x0) / 2;
    F.hit(-w, w, -d, 0, 0, H); F.sheet('dorm:perf', -w, w, 0, 0, H, [0, 0, 1, Math.round(H / 1.6)]);
    for (const q of [-1, 1]) { F.bare(key, -w, w, -d, 0, 0, H, q); F.quad(trim, [q * w, -d, H, 0, 0], [q * w, 0, H, 1, 0], [q * w, 0, H + 0.02, 1, 0], [q * w, -d, Y, 0, 0.3], [q, 0, 0]); }
    F.quad(trim, [-w, -d, Y, 0, 0], [w, -d, Y, 2, 0], [w, 0, H + 0.02, 2, 1], [-w, 0, H + 0.02, 0, 1], [0, 0.4, 1]); F.quad('roof:dark', [0.3 - w, -d, Y + 0.03, 0, 0], [w - 0.3, -d, Y + 0.03, 1, 0], [w - 0.3, -0.3, H + 0.17, 1, 0.4], [0.3 - w, -0.3, H + 0.17, 0, 0.4], [0, 0.4, 1]);
    if (b.name === NAMED_TOWER) { const [x, z] = F.at(w * 0.52, 0.02); K.addSign('文菁苑', x, H - 5.4, z, 0, -1, 5.6, { color: '#f4f2ec', metal: 0.1, rough: 0.6, vertical: true, gap: 0.2 }); }
  }
  for (const [x, z] of box) {
    const p = rect4([x - 3.7, z - 0.25, x + 3.7, z + 3.4]); K.addWalls(trim, p, h - 0.4, h + 2.2); K.addCap('roof:light', p, h + 2.2); K.addParapet(trim, p, h + 2.2, 0.3, 0.25); door(K, x, z);
  }
  if (b.name === '文昌苑1号楼') communityRoom(K);
  b.h = !slabs.length ? 4.1 : kind === 'tile' ? h + 3.4 : h + 2.85;
  b.area = b.parts.reduce((a, p) => a + Math.abs(area(p)), 0);
}

// Front of the low hall south of 文昌苑 1: a white room with a deep flat canopy, its glazed door at the east end, and the blue
// board of the community beside it (r03). That it is this hall and not one of the other three follows from the picture: the
// sun is on the front, a garden lies to its right, and the rooms on the board are on the ground floor of block F1.
const ROOM = [367, -102, 380, -89];
function communityRoom(K) {
  const [x0, z0, x1, z1] = ROOM, W = 'dorm:frame', B = 'trim:dark', F = frame(K, (x0 + x1) / 2, z1, 0), E = frame(K, x1, (z0 + z1) / 2, -Math.PI / 2), e = (x1 - x0) / 2, d = [e - 4.05, e - 0.45], low = K.low;
  F.box(W, -e, d[0], 0, 0.08, 0, 3.2, 'fr'); F.box(W, d[1], e + 0.05, 0, 0.08, 0, 3.2, 'flr'); E.box(W, -e, e, 0, 0.05, 0, 3.6, 'fr'); E.window('f:dormClay', WIN.clay, -3.6, 0.07, 0.8, { W: 1.5, H: 2 });
  F.box(W, -e - 0.05, e + 0.05, 0, 1.5, 3.2, 4.3, 'flrd'); F.box(B, -e - 0.1, e + 0.1, 0, 1.55, 4.3, 4.38, 'flrtd');
  F.line('f:ribbonGlass', d[0], d[1], 0.03, 0.05, 2.55); F.box(B, d[0], d[1], 0, 0.14, 2.52, 3.15, 'flrd'); // the dark board over the door shows running text
  for (const u of [d[0], d[0] + 0.75, d[1] - 0.83, d[1] - 0.08]) F.box(B, u, u + 0.08, 0, 0.1, 0.02, 2.52, low ? 'f' : 'flr'); F.box(B, d[0], d[1], 0, 0.1, 1.98, 2.06, low ? 'f' : 'ftd'); F.box(B, d[0], d[1], 0, 0.1, 0.02, 0.1, 'f');
  K.mat('dorm:board', '#1660b4', { roughness: 0.55 }); { const [x, z] = F.at(e + 2.1, 2); K.addBox(W, x, 0.08, z, 2.5, 0.16, 0.2); K.addBox('dorm:board', x, 0.28, z, 3, 0.22, 1.05); ['文昌苑', '观澜社区'].forEach((t, i) => K.addSign(t, x + 0.1, 1.05 - i * 0.44, z, 0, 1, 0.4, { color: '#ffffff', metal: 0, rough: 0.7, family: '"Noto Sans SC", sans-serif' })); }
  { const [x, z] = F.at(e + 4.3, 2.1); K.addBox('dorm:board', x, 0, z, 0.95, 0.24, 2.3); K.addBox(W, x - 0.06, 0.5, z + 0.13, 0.68, 0.03, 1.1); }
}

// 文思苑. Units of about 17.5 m: a glazed stair slot between brick cheeks in the middle of each, white double balconies where
// two units meet, single ones at the corners. The slots are on the north side only.
function brickDorm(K, b) {
  dormMats(K); K.mat('dorm:slot', '#ffffff', { roughness: 0.3, metalness: 0.1, map: slotTex(K) }); wallMats(K);
  const { slabs, annex } = b.plan, { fl, fh } = b.cls, h = fl * fh, low = K.low, key = 'f:dormBrick', white = 'dorm:frame', brick = 'dorm:brickTrim';
  for (const s of slabs) {
    const F = frame(K, s.cx, s.cz, s.ang), e = s.L / 2, w = s.W / 2, n = Math.max(2, Math.round(s.L / 17.5)), d = s.L / n, B = 1.25;
    F.hit(-e, e, -w, w, 0, h); K.addWalls('plinth', K.insetPoly(K.rectPoly(s.cx, s.cz, s.L, s.W, s.ang), -0.05), 0, 0.5);
    for (const q of [-1, 1]) F.bare(key, -e, e, -w, w, 0, h, q);
    K.addCap('roof:light', K.rectPoly(s.cx, s.cz, s.L, s.W, s.ang), h); K.addParapet(brick, K.rectPoly(s.cx, s.cz, s.L, s.W, s.ang), h, 0.9, 0.25);
    for (const side of [-1, 1]) {
      const G = side > 0 ? F : frame(K, s.cx, s.cz, s.ang + Math.PI);
      G.bare(key, -e, e, 0, w, 0, h);
      for (let i = 0; i <= n; i++) { // balconies
        const c = -e + i * d, x0 = i === 0 ? -e - 0.05 : i === n ? e - 4.6 : c - 3.5, z = i === 0 ? -e + 4.6 : i === n ? e + 0.05 : c + 3.5, m = (x0 + z) / 2, o = w + B, twin = i > 0 && i < n, P = 0.3;
        G.hit(x0, z, w, o, 0, h);
        for (const p of twin ? [x0, m - P / 2, z - P] : [x0, z - P]) G.box(white, p, p + P, w, o, 0, h - 0.3, 'flr');
        for (let f = 0; f <= fl; f++) {
          const y = f * fh; if (f) G.box(white, x0, z, w, o + 0.02, y - 0.35, y + 0.02, f === fl ? 'flrdt' : low ? 'fd' : 'fdt'); if (f === fl) break;
          for (const [p, q] of twin ? [[x0 + P, m - P / 2], [m + P / 2, z - P]] : [[x0 + P, z - P]]) { G.window(key, WIN.wensi, (p + q) / 2, w + 0.03, y + 0.1, { W: q - p - 0.3, H: 2.6 }); G.sheet('dorm:rail', p, q, o - 0.08, y + 0.03, y + 1.08, [0, 0.5, (q - p) / 2, 1]); }
          if (!low && (i * 5 + f * 3 + side) % 7 === 2) G.sheet('dorm:cloth', x0 + 0.5, x0 + 2.7, o - 0.4, y + 1.4, y + 2.5, [0.004, 0, 0.496, 0.496]);
        }
      }
      for (let i = 0; i < n; i++) {
        const c = -e + (i + 0.5) * d, g = [c - (d / 2 - 3.5) * 0.56, c + (d / 2 - 3.5) * 0.56];
        if (side > 0) g.push(c - 0.9, c + 0.9);
        for (let f = 0; f < fl; f++) for (const u of g) G.window(key, WIN.wensi, u, w + 0.03, f * fh + 1, { W: 0.95, H: 1.5 });
        if (side > 0) continue;
        const H = h + 1.5; // stair slot
        G.box(brick, c - 1.75, c - 1.2, w, w + 0.45, 0, H, 'flr'); G.box(brick, c + 1.2, c + 1.75, w, w + 0.45, 0, H, 'flr'); G.box(brick, c - 1.75, c + 1.75, w - 2.4, w + 0.45, H, H + 0.3, 'flrbtd'); G.box(brick, c - 1.75, c + 1.75, w - 2.4, w, h, H, 'blr');
        G.sheet('dorm:slot', c - 1.2, c + 1.2, w + 0.1, 0, H, [0, 0, 1, H / fh / 2]); G.hit(c - 1.75, c + 1.75, w, w + 0.45, 0, H);
        const [x, z] = G.at(c, w + 1); K.addBox(white, x, 2.7, z, 3, 1.5, 0.2, s.ang); K.addBox('stoneWarm', x, 0, z, 3.4, 1.6, 0.14, s.ang);
      }
    }
    for (let i = 0; i < n; i++) { // open portal frame of each unit, a few collectors along the south edge
      const c = -e + (i + 0.5) * d, a = c - 4, z = c + 4, y = h + 2.5;
      for (const [u, v] of [[a, -3.4], [z - 0.4, -3.4], [a, 1.2], [z - 0.4, 1.2]]) F.box(white, u, u + 0.4, v, v + 0.4, h, y, 'fblr');
      for (const v of [-3.4, 1.2]) F.box(white, a, z, v, v + 0.4, y, y + 0.45, 'fblrtd'); for (const u of [a, z - 0.4]) F.box(white, u, u + 0.4, -3, 1.2, y, y + 0.45, 'lrtd');
      if (!low) for (const u of [-5.4, -1.8, 1.8, 5.4]) { const [x, q] = F.at(c + u, w - 2.4); K.addBox('equip', x, h + 0.15, q, 2.6, 1.5, 0.4, s.ang, 'solar'); }
    }
  }
  if (annex) { const y = 2 * fh; K.addWalls(key, annex, 0, y); K.addWalls('plinth', K.insetPoly(annex, -0.05), 0, 0.5); K.addCap('roof:mid', annex, y); K.addParapet(brick, annex, y, 0.6, 0.3); }
  b.h = h + 2.95; b.area = b.parts.reduce((a, p) => a + Math.abs(area(p)), 0);
}
// Dark stair glass with white transoms, two storeys to the tile.
function slotTex(K) {
  const c = K.mkCanvas(64, 256), g = c.getContext('2d'); g.fillStyle = '#3c484d'; g.fillRect(0, 0, 64, 256);
  for (let y = 0; y < 256; y += 32) { g.fillStyle = ['#46545a', '#38444a', '#4d5c61', '#3f4c51'][y / 32 % 4]; g.fillRect(0, y, 64, 32); g.fillStyle = '#dcdedb'; g.fillRect(0, y, 64, y % 128 ? 2.5 : 7); }
  g.fillStyle = '#dcdedb'; g.fillRect(31, 0, 2, 256); return K.canvasTex(c);
}
