// Student dorms A-G as the bars they are. The 2021 outlines of 文轩/文菁/文萃/文澜 and 文枢/文昌 were traced round roof and
// shadow together, which made the slabs twice as deep. Roof outlines: satellite measurement 2026-12, +-1.5 m. Gabled ends,
// beige stair tower and white balcony frames: site photos (r02 文菁苑, r03 文昌苑, s22, s24); white and slate bands: r24.
// Floor counts are those of the first model, the two-floor annexes of 文思苑 are an estimate from their short shadows.
//
// bars [x0, z0, x1, z1]   gabled slabs, balconies on the south side, or the east side when they run north-south
// wings [cx, cz, L, W, ang]   the same at an angle, balconies on the +v side
// round / low   polygons: full height with a flat roof / single-storey links
// stair [x0, z0, x1]   tower on the north side rising above the roof     box [x, z]   small stair head at the north eave
const WING = -0.918, WING_B = -1.183;
export const SLABS = [
  ['文轩苑1号楼', 554190462, { bars: [[144, 187, 193, 196], [175, 195.8, 191, 204]], stair: [[150, 182.5, 158]] }],
  ['文轩苑2号楼', 554190461, { bars: [[130, 222, 159, 231], [158, 218.5, 176, 228]], low: [[[166, 203.5], [176, 203.5], [176, 219], [166, 219]]], stair: [[135.5, 219, 143.5]] }],
  ['文轩苑3号楼', 554190458, { bars: [[102, 203, 130, 212]], stair: [[108, 200, 116]] }],
  ['文轩苑4号楼', 554190456, { bars: [[72, 185.5, 101, 195]], stair: [[82, 181.5, 90]] }],
  ['文轩苑5号楼', 554190452, { bars: [[84.5, 147.5, 130, 157]], wings: [[73, 153.7, 22.5, 10, WING]], round: [[[117.5, 156.5], [121.5, 161.3], [124.1, 162.4], [126.8, 162.2], [128.9, 160.9], [130.6, 158], [133.4, 155.4], [134.6, 152.6], [134.6, 148], [129.5, 147.6]]], stair: [[91.7, 144.5, 100.5]] }],
  ['文轩苑6号楼', 554190449, { bars: [[113.5, 112, 142, 121]], wings: [[101.2, 117.5, 22.5, 10, WING]], stair: [[120.6, 108.9, 129]] }],
  ['文轩苑7号楼', 554190446, { bars: [[145, 131.3, 172, 140]], stair: [[150, 128, 158]] }],
  ['文轩苑8号楼', 554190443, { bars: [[174, 149.6, 205, 158], [190, 157.8, 205, 167]], stair: [[179, 146.6, 187]] }],
  ['文菁苑1号楼', 554190468, { bars: [[53, 346, 98, 355.5], [83, 355.3, 100, 365]], stair: [[60.5, 343, 69]] }],
  ['文菁苑2号楼', 554190469, { bars: [[13, 344, 41, 353.3]], stair: [[20.5, 340.9, 28]] }],
  ['文菁苑3号楼', 554190470, { bars: [[-17, 332, 12, 341]], wings: [[-16.6, 315.7, 21, 9.6, WING_B]], stair: [[-8.5, 329.2, -1]] }],
  ['文菁苑4号楼', 554190471, { bars: [[-1, 296, 45, 305.5]], wings: [[-1.2, 280, 21, 9.6, WING_B]], round: [[[29.7, 305], [31.4, 308.3], [33.1, 310], [36.2, 311.4], [39.2, 311.6], [41.5, 310.6], [43, 309.1], [45.7, 305.6], [47.4, 303.6], [48.4, 300], [47.6, 297], [44.6, 296.1]]], stair: [[5.7, 293.2, 14]],
    low: [[[-8.6, 291.5], [-0.6, 293.6], [-1, 303], [-7, 303.5]]] }],
  ['文菁苑5号楼', 554190473, { bars: [[12.6, 260.2, 42, 269.5]], wings: [[12.7, 245, 21, 9.6, WING_B]], stair: [[20, 257.2, 28]], low: [[[4, 256.5], [12.7, 258.5], [12.7, 267], [6, 267.5]]] }],
  ['文菁苑6号楼', 554190463, { bars: [[28, 225.3, 56, 234.5]], stair: [[34.5, 222, 43]] }],
  ['文菁苑7号楼', 554190464, { bars: [[57, 243.5, 87, 252.5]], stair: [[63.5, 240.3, 71.5]] }],
  ['文菁苑8号楼', 554190465, { bars: [[86, 262.7, 115, 271.5]], stair: [[92, 259.2, 99.5]] }],
  ['文菁苑9号楼', 554190466, { bars: [[67.5, 304.6, 113, 313.5]], round: [[[84.5, 313.3], [83.2, 314.9], [82.4, 317], [82.6, 319.1], [83.9, 321.1], [87, 322], [88.1, 322.7], [90.1, 326.7], [92.5, 327.8], [95.9, 327.8], [98.3, 327], [101.8, 322.9], [113, 322.9], [113, 313.3]]], stair: [[75, 301.2, 83]] }],
  ['', 554190467, { low: [[[111, 271.3], [121.5, 271.3], [121.5, 306], [114, 306], [114, 296], [109.5, 296], [109.5, 277], [111, 277]]] }],
  ['文萃苑1号楼', 554190435, { bars: [[234, 167.3, 274, 177], [233.7, 158, 249, 167.5]], stair: [[267, 163, 275]] }],
  ['文萃苑2号楼', 554190434, { bars: [[286, 157.5, 328, 168], [287, 148, 303, 157.7]], stair: [[322, 152.5, 330]] }],
  ['文萃苑3号楼', 554190437, { bars: [[291.5, 195.3, 314, 204], [313.8, 177.3, 323.7, 201]], stair: [[293, 192.4, 300]] }],
  ['文萃苑4号楼', 554190438, { bars: [[257, 240.4, 288, 250], [283, 235.4, 307.2, 244.2], [307, 218.3, 317.5, 241.5]], stair: [[284, 232.2, 292]] }],
  ['文萃苑5号楼', 554190440, { bars: [[207, 240, 246, 249.3], [204, 230, 219, 240.2]], stair: [[238.5, 236.7, 246]] }],
  ['文萃苑6号楼', 554190436, { bars: [[221, 203.8, 261, 212.7], [218, 194, 234, 204]], stair: [[239, 201, 247.5]] }],
  ['文澜苑1号楼', 554190476, { bars: [[143, 330.6, 199, 340], [143, 321, 158, 330.8]], stair: [[178, 327.3, 186.5]] }],
  ['文澜苑2号楼', 554190477, { bars: [[157, 295.3, 201, 304.8]], stair: [[185.5, 292, 194]] }],
  ['文澜苑2号楼', 554190478, { bars: [[204, 281.8, 240, 291]], stair: [[232, 278.7, 240]] }],
  ['文澜苑3号楼', 554190479, { bars: [[248, 281.8, 279, 291.2], [275, 291, 302, 302]], stair: [[247.6, 278.7, 255]] }],
  ['文澜苑4号楼', 554190480, { bars: [[242, 319, 271, 329], [266, 327.3, 295, 339]], stair: [[242, 315.5, 250]] }],
  ['文澜苑5号楼', 554190474, { bars: [[221, 354.3, 261, 364.3], [202, 363.8, 233, 374.3]], stair: [[222, 351.4, 230]] }],
  ['文澜苑6号楼', 554190475, { bars: [[150, 366.3, 194, 375.3], [128.5, 368.6, 155, 378], [128.5, 359, 145.5, 368.8]], stair: [[164, 363.5, 172]] }],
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
export const WENDE = { osm: 553917100, p: [[393, -387], [436, -387], [446, -377], [446, -361], [439, -359], [439, -350], [398, -350], [378, -367], [384, -374]], court: [[398, -374], [434, -374], [437, -370], [437, -361], [405, -361], [394, -370]] };

const box4 = ([x0, z0, x1, z1]) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
// Long axis u, balcony side v.
const frame = ([x0, z0, x1, z1]) => (x1 - x0 >= z1 - z0
  ? { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, L: x1 - x0, W: z1 - z0, ang: 0 } : { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, L: z1 - z0, W: x1 - x0, ang: -Math.PI / 2 });
function hull(points) {
  const s = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]), turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const half = (list) => { const o = []; for (const q of list) { while (o.length > 1 && turn(o[o.length - 2], o[o.length - 1], q) <= 0) o.pop(); o.push(q); } o.pop(); return o; };
  return half(s).concat(half(s.reverse()));
}

export function dormData(T) {
  for (const [list, kind] of [[SLABS, 'white'], [BLOCKS, 'clay']]) for (const [name, osm, d] of list) {
    const slabs = (d.bars || []).map(frame).concat((d.wings || []).map(([cx, cz, L, W, ang]) => ({ cx, cz, L, W, ang })));
    const parts = slabs.map((s) => T.rectPoly(s.cx, s.cz, s.L, s.W, s.ang)), towers = (d.stair || []).map(([x0, z0, x1]) => {
      const bar = d.bars.find((q) => q[0] < (x0 + x1) / 2 && q[2] > (x0 + x1) / 2 && q[1] > z0 && q[1] < z0 + 6); return [x0, z0, x1, bar[1] + 3.2];
    });
    parts.push(...(d.round || []), ...towers.map((t) => box4([t[0], t[1], t[2], t[3] - 3])), ...(d.low || []));
    T.building(osm, { name, p: hull(parts.flat()), parts, src: 'sat', special: 'slabDorm', hip: 0, plan: { kind, slabs, round: d.round || [], low: d.low || [], towers, box: d.box || [] } });
  }
  for (const [, osm, d] of STRIPED) {
    const slabs = d.bars.map(frame), [x0, z0, x1] = d.bars[0], tower = [x1 - 3.4, z0, x1 + 2.6, z0 + 6.2], parts = d.bars.map(box4).concat(d.annex ? [d.annex] : [], [box4(tower)]);
    T.building(osm, { p: hull(parts.flat()), parts, src: 'sat', special: 'stripedDorm', plan: { slabs, annex: d.annex, tower, x0 } });
  }
  T.building(WENDE.osm, { p: WENDE.p, src: 'sat', special: 'courtDorm', plan: { court: WENDE.court } });
}

function tileMats(K) {
  if (K.dormTiles) return; K.dormTiles = true;
  // 12 cm facing tiles, and the same with the little square openings of the stair towers.
  const tiles = (name, holes) => {
    const c = K.mkCanvas(256, 256), g = c.getContext('2d'), rn = K.rnd(name); g.fillStyle = '#d9d9d9'; g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 8) for (let x = 0; x < 256; x += 16) { const v = 226 + rn() * 26 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, 15, 7); }
    if (holes) for (const cx of [64, 192]) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { g.fillStyle = '#26292c'; g.fillRect(cx - 33 + i * 24, 60 + j * 24, 15, 15); g.fillStyle = '#8f8f8f'; g.fillRect(cx - 33 + i * 24, 72 + j * 24, 15, 3); }
    return K.canvasTex(c);
  };
  K.mat('dorm:tile', '#efe0c6', { map: tiles('tiles'), roughness: 0.8 });
  K.mat('dorm:perf', '#e8d8bd', { map: tiles('perf', true), roughness: 0.8 });
  K.mat('dorm:clay', '#e0a07c', { map: tiles('clay'), roughness: 0.82 });
  const r = K.mkCanvas(256, 256), g = r.getContext('2d'); g.fillStyle = '#33373a'; for (const y of [198, 248]) g.fillRect(0, y, 256, 5); for (let x = 0; x < 256; x += 8) g.fillRect(x, 198, 3, 58);
  K.mat('dorm:rail', '#ffffff', { map: K.canvasTex(r), alphaTest: 0.35, roughness: 0.6 });
}

const at = (s, u, v) => [s.cx + Math.cos(s.ang) * u - Math.sin(s.ang) * v, s.cz + Math.sin(s.ang) * u + Math.cos(s.ang) * v];

function gable(K, s, h, end) {
  const rise = Math.min(2.5, s.W * 0.25), half = s.W / 2, eave = 0.45, slope = rise / half;
  const y = (x, z) => { const v = -(x - s.cx) * Math.sin(s.ang) + (z - s.cz) * Math.cos(s.ang); return h + rise - Math.abs(v) * slope; };
  for (const k of [-1, 1]) K.addSlopedPrism(end, [at(s, -s.L / 2, 0), at(s, s.L / 2, 0), at(s, s.L / 2, k * (half + eave)), at(s, -s.L / 2, k * (half + eave))], h - 0.32, y, 'roof:tileGrey');
  // white coping up both gables
  for (const e of [-1, 1]) for (const k of [-1, 1]) { const a = at(s, e * (s.L / 2 - 0.1), k * (half + eave)), b = at(s, e * (s.L / 2 - 0.1), 0); K.addBeam('trim:white', [a[0], y(...a) + 0.08, a[1]], [b[0], h + rise + 0.08, b[1]], 0.42); }
}

function slab(K, b, s, others, h) {
  const { kind } = b.plan, fh = b.cls.fh, fl = b.cls.fl, end = kind === 'clay' ? 'dorm:clay' : 'dorm:tile', p = K.rectPoly(s.cx, s.cz, s.L, s.W, s.ang), low = K.low;
  K.addWalls('f:' + b.cls.st, p, 0, h); K.addWalls('plinth', K.insetPoly(p, -0.05), 0, 0.65);
  for (const e of [-1, 1]) { const [x, z] = at(s, e * (s.L / 2 + 0.02), 0); K.addBox(end, x, 0, z, s.W + 0.06, 0.14, h - 0.1, s.ang + Math.PI / 2); }
  gable(K, s, h, end);
  // Balcony stacks between white fins, a tiled strip with the air conditioners in every gap.
  const n = Math.max(1, Math.round((s.L - 1.2) / 7.2)), d = (s.L - 1.2) / n, w = Math.min(4.7, d - 2.2), open = (u) => { const [x, z] = at(s, u, s.W / 2 + 1.6); return !others.some((q) => K.pip(x, z, q)); };
  for (let i = 0; i < n; i++) {
    const u = -s.L / 2 + 0.6 + (i + 0.5) * d; if (!open(u - w / 2) || !open(u + w / 2) || !open(u)) continue;
    const put = (key, du, dv, y, L, W, H) => { const [x, z] = at(s, u + du, s.W / 2 + dv); K.addBox(key, x, y, z, L, W, H, s.ang); };
    for (const k of [-1, 1]) put('trim:white', k * (w / 2 - 0.13), 0.75, 0, 0.26, 1.5, h + 0.35);
    put('trim:white', 0, 0.8, h + 0.1, w, 1.6, 0.25);
    for (let f = 1; f < fl; f++) {
      put('trim:white', 0, 0.72, f * fh - 0.3, w - 0.5, 1.44, 0.34);
      K.addWalls('dorm:rail', [at(s, u - w / 2 + 0.25, s.W / 2 + 1.38), at(s, u + w / 2 - 0.25, s.W / 2 + 1.38)], f * fh + 0.04, f * fh + 0.96);
    }
    if (i < n - 1 && open(u + d / 2)) {
      put(end, d / 2, 0.14, 0.65, 1.15, 0.28, h - 0.75);
      if (!low) for (let f = 1; f < fl; f++) put('equip', d / 2, 0.44, f * fh + 0.5, 0.8, 0.34, 0.56);
    }
  }
}

function door(K, x, z, nz = -1) {
  K.addBox('f:ribbonGlass', x, 0.12, z + nz * 0.08, 2.6, 0.12, 2.6); K.addBox('trim:white', x, 2.95, z + nz * 0.95, 4, 1.9, 0.24); K.addBox('stoneWarm', x, 0, z + nz * 0.9, 3.6, 1.8, 0.14);
}

export const dormBuilders = {
  slabDorm(K, b) {
    tileMats(K);
    const { slabs, round, low, towers, box } = b.plan, h = b.cls.fl * b.cls.fh;
    slabs.forEach((s, i) => slab(K, b, s, b.parts.filter((q, j) => j !== i), h));
    for (const p of round) { K.addWalls('f:' + b.cls.st, p, 0, h); K.addWalls('plinth', K.insetPoly(p, -0.05), 0, 0.65); K.addCap('roof:tileGrey', p, h + 0.25); K.addParapet('trim:white', p, h, 0.55, 0.3); }
    for (const p of low) { K.addWalls('f:plain', p, 0, 3.6); K.addWalls('plinth', K.insetPoly(p, -0.05), 0, 0.5); K.addCap('roof:dark', p, 3.6); K.addParapet('trim:white', p, 3.6, 0.5, 0.25); }
    for (const [x0, z0, x1, z1] of towers) {
      const p = box4([x0, z0, x1, z1]); K.addWalls('dorm:perf', p, 0, h + 2.5); K.addWalls('plinth', K.insetPoly(p, -0.05), 0, 0.65);
      K.addCap('roof:dark', p, h + 2.5); K.addParapet('trim:white', p, h + 2.5, 0.35, 0.28); door(K, (x0 + x1) / 2, z0);
    }
    for (const [x, z] of box) {
      const p = box4([x - 3.7, z - 0.25, x + 3.7, z + 3.4]); K.addWalls('dorm:clay', p, h - 0.4, h + 2.2); K.addCap('roof:light', p, h + 2.2); K.addParapet('trim:white', p, h + 2.2, 0.3, 0.25); door(K, x, z);
    }
    if (!slabs.length) b.h = 4.1; else b.h = h + 2.85;
    b.area = b.parts.reduce((a, p) => a + Math.abs(K.pArea(p)), 0);
  },
  stripedDorm(K, b) {
    const { slabs, annex, tower } = b.plan, { fl, fh } = b.cls, h = fl * fh;
    const banded = (p, top, floors) => {
      K.addWalls('f:dormStripe', p, 0, top); K.addWalls('plinth', K.insetPoly(p, -0.05), 0, 0.65);
      for (let f = 1; f <= floors; f++) K.addWalls('trim:white', K.insetPoly(p, -0.22), f * fh - 0.8, f * fh + 0.05);
    };
    for (const s of slabs) {
      const p = K.rectPoly(s.cx, s.cz, s.L, s.W, s.ang); banded(p, h, fl);
      K.addCap('roof:light', p, h); K.addParapet('trim:white', p, h, 0.9, 0.25);
      // Pairs of white roof houses joined by a lower duct run, pale collectors along the south edge.
      const n = Math.round((s.L - 7) / 10.4), d = (s.L - 7) / n;
      for (let i = 0; i < n; i++) {
        const u = -s.L / 2 + (i + 0.5) * d, put = (key, du, v, L, W, H, y = h) => { const [x, z] = at(s, u + du, v); K.addBox(key, x, y, z, L, W, H, s.ang); };
        put('white', -2.4, -s.W * 0.14, 3.4, s.W * 0.5, 2.3); put('white', 2.6, -s.W * 0.14, 3.4, s.W * 0.5, 2.3); put('white', 0.1, -s.W * 0.27, 2, 1.8, 1.3);
        if (!K.low) for (const du of [-3.4, -1, 1.4, 3.8]) put('equip', du, s.W * 0.31, 1.7, 1.5, 0.5, h + 0.15);
      }
    }
    { const p = box4(tower); banded(p, h + 2.7, fl); K.addCap('roof:light', p, h + 2.7); K.addParapet('trim:white', p, h + 1.9, 1.1, 0.3); door(K, tower[2] - 1.9, tower[1]); }
    if (annex) { const p = annex, y = 2 * fh; banded(p, y, 2); K.addCap('roof:dark', p, y); K.addParapet('trim:white', p, y, 0.5, 0.3); }
    b.h = h + 3; b.area = b.parts.slice(0, -1).reduce((a, p) => a + Math.abs(K.pArea(p)), 0);
  },
  // 文德苑: a ring of rooms round a closed court.
  courtDorm(K, b) {
    const { fl, fh } = b.cls, { court } = b.plan, h = fl * fh, inner = K.insetPoly(court, 0.22);
    K.addWalls('f:dormStripe', b.p, 0, h); K.addWalls('f:dormStripe', court, 0, h, undefined, true); K.addWalls('plinth', K.insetPoly(b.p, -0.05), 0, 0.65);
    for (let f = 1; f <= fl; f++) { K.addWalls('trim:white', K.insetPoly(b.p, -0.22), f * fh - 0.75, f * fh); K.addWalls('trim:white', inner, f * fh - 0.75, f * fh, undefined, true); }
    K.addCap('roof:dark', b.p, h, false, [court]); K.addParapet('trim:white', b.p, h, 0.9, 0.3); K.addWalls('trim:white', court, h, h + 0.9); K.addCap('garden', K.insetPoly(court, 1.4), 0.03);
    for (const [x, z] of [[415, -383.4], [441.6, -369], [420, -355.6], [391.4, -365.6]]) K.addBox('equip', x, h, z, 4.6, 3, 1.9, x < 400 ? 0.7 : 0);
    const e = K.edgeFacing(b.p, 418, -330, 9), a = Math.atan2(e.dz, e.dx);
    K.addBox('f:ribbonGlass', e.mx + e.nx * 0.1, 0.12, e.mz + e.nz * 0.1, 5, 0.14, 2.8, a); K.addBox('trim:white', e.mx + e.nx * 1.5, 3.2, e.mz + e.nz * 1.5, 7, 3, 0.3, a);
    b.h = h + 1.9; b.area = Math.abs(K.pArea(b.p)) - Math.abs(K.pArea(court));
  },
};
