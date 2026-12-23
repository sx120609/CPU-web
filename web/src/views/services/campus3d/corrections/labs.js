// Lab groups north and east of the library and the research area west of 学院实验楼, from satellite imagery (December 2026).
// Outlines and roofs are read off the picture; heights of the low sheds, canopies and wings are estimates.

const YARD = '#b1ada2', ASPHALT = '#5a5d60', PAVER = '#c9d2c6';
const box = (x0, x1, z0, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const RD = 553656877, TRAINING = 553656876, ECONOMICS = 553656887, STORE = 553656882;
const SLOPE = Math.atan2(0.956, -0.294); // 博文路 past the lab blocks

const OUTLINES = {
  553656884: { p: [[-388.5, -222], [-300, -222], [-306.3, -198.5], [-388.5, -198.5]], roof: 'roof:dark' }, // 化学楼
  553656885: { p: [[-413.3, -181], [-317.7, -155], [-322, -136], [-417.5, -163]], roof: 'roof:dark' }, // 分析楼
  553656886: { p: [[-429, -124], [-321, -124], [-321, -103], [-433, -103]] }, // 理学楼
  553656878: { p: [[44.5, -205.5], [118, -191], [131.5, -189], [128, -169.5], [41.5, -184.5]], roof: 'roof:light' }, // 药学科学楼
  553656879: { p: [[35.4, -164], [93, -141], [104, -136], [96.6, -118], [27.9, -147]], roof: 'roof:light' }, // 中药科学楼
  553656880: { p: [[16.2, -125], [63, -94.5], [71.3, -90], [62.6, -74.5], [5.5, -111]], roof: 'roof:light' }, // 生命科学楼
  [TRAINING]: { p: [[78.6, -333], [217, -333], [217, -314], [205, -314], [204, -316.5], [177, -316.5], [177, -311.5], [78.6, -311.5]], roof: 'roof:dark' }, // 实训楼
  [STORE]: { roof: 'roof:dark' }, 553656883: { roof: 'roof:dark' }, // 库房, 安评中心
  553656881: { p: box(-351, -319, -341.5, -328) }, // 同位素楼
};

// 综合研发楼: a long west bar, a lower dark block at its east end and two wings round a small court.
const RD_PARTS = [[box(36, 141, -256.5, -237), 6], [box(141, 147, -256.5, -211), 5], [box(147, 187, -251, -236), 5], [box(147, 187, -219, -211), 4], [box(175, 187, -236, -219), 4]];
function raiseResearch(K, b) {
  RD_PARTS.forEach(([p, fl], i) => K.block(b, { p, h: fl * 4, name: '', cls: { fl, towers: i ? 0 : 1, roof: i === 2 ? 'roof:dark' : 'roof:light', st: 'lab' } }));
  K.addCap('garden', K.insetPoly(box(147, 175, -236, -219), 0.6), 0.03);
  b.h = 24;
}
// 经管文楼: the slab, a two-storey front under white slats, and the low curved hall before it.
const EC_SLAB = [[-442, -79], [-351, -79], [-351, -69], [-442, -69]], EC_FRONT = box(-441, -353, -69, -60.5);
const EC_HALL = [[-424, -60.5], [-421, -54], [-414, -49.5], [-402, -48], [-385, -51], [-368, -56.5], [-361, -60.5]];
function raiseEconomics(K, b) {
  K.block(b, { p: EC_SLAB, name: '', cls: { towers: 1, roof: 'roof:dark' } });
  for (const [p, h] of [[EC_FRONT, 8], [EC_HALL, 4.6]]) { K.addWalls('f:lab', p, 0, h); K.addWalls('plinth', p, 0, 0.5); K.addCap('roof:mid', p, h); K.addParapet('trim:white', p, h, 0.4, 0.3); }
  for (let x = -439.5; x < -354; x += 2.4) K.addBox('trim:white', x, 8.9, -64.8, 0.5, 8.9, 0.3);
  for (const z of [-68.4, -61]) K.addBox('trim:white', -397, 8.55, z, 87, 0.3, 0.35);
  for (let i = 1; i < 26; i++) { // ribs fan out from the slab to the curved edge
    const u = i / 26, x = -424 + 63 * u, cum = K.cumLen(EC_HALL), q = K.sampleAt(EC_HALL, cum, cum.at(-1) * u);
    K.addBeam('trim:white', [x, 5.05, -60.4], [q.x, 5.05, q.z], 0.28);
  }
  b.h = 20;
}

// Rows of parked cars: centre, length, depth, angle, surface; `row` marks a single row.
const LOTS = [
  [[-439.7, -155.6], 58, 5.6, SLOPE, ASPHALT, 1], [[-454.8, -106.3], 24, 5.6, SLOPE, ASPHALT, 1], [[-467.4, -68], 36, 5.6, Math.atan2(0.939, -0.343), ASPHALT, 1],
  [[152, -160], 54, 16, Math.atan2(0.894, -0.447), '#a5a296'], [[166, -157], 50, 5.6, Math.atan2(0.846, -0.533), '#a5a296', 1],
  [[98.5, -274.2], 50, 5.6, 0, YARD, 1],
  ...[0, 1, 2, 3, 4].map((i) => [[-129.6 - 3.7 * i, -441.6 + 8.8 * i], 20, 5.6, 0.536, PAVER, 1]),
  [[-386.3, -332.5], 21, 5.6, Math.atan2(0.957, -0.29), ASPHALT, 1],
];
const yard = (p, fill = YARD, tex) => ({ p, fill, tex, hard: true });
const CORRIDOR = [[-318, -197], [-312.6, -185], [-309, -172], [-307, -160], [-306.9, -150], [-308, -130], [-310.6, -120], [-315, -110], [-321, -100], [-323.6, -94]];
const FAN = [[-338, -179], [-326, -186], [-319, -174.5], [-335, -171]];
const DENSE = [[-190, -335], [-180, -343], [-162, -337], [-162, -318], [-180, -312], [-190, -318]], NURSERY = [[-186, -312], [-158, -308], [-156, -285], [-165, -278], [-186, -285]];
const SHRUBS = [[-379, -341], [-366, -337], [-366, -312], [-384, -311], [-390, -318]];

export const labs = {
  clear: [box(48, 142, -234, -221)],
  data(T, lane) {
    for (const [id, patch] of Object.entries(OUTLINES)) T.building(+id, patch);
    T.building(RD, { p: [[36, -256.5], [147, -256.5], [147, -251], [187, -251], [187, -211], [141, -211], [141, -237], [36, -237]], parts: RD_PARTS.map(([p]) => p), raise: raiseResearch });
    T.building(ECONOMICS, { p: [[-442, -79], [-351, -79], [-351, -69], [-353, -69], [-353, -60.5], [-361, -60.5], ...EC_HALL.slice(1, -1).reverse(), [-424, -60.5], [-441, -60.5], [-441, -69], [-442, -69]], parts: [EC_SLAB, EC_FRONT, EC_HALL], raise: raiseEconomics });
    T.building('科研区临时设施（2025影像）', null);
    for (const [p, roof, h] of [[box(55, 67, -339, -331), 'roof:terrace', 3], [box(67, 74.2, -338, -321), 'roof:metalBlue', 3], [box(-312, -296, -418, -411), 'roof:terrace', 2.8], [box(-286, -266, -418, -407), 'roof:mid', 2.8]]) T.addBuilding({ name: '', p, st: 'shed', fl: 1, h, roof, cat: 'transit', nolabel: 1 });

    for (const i of [75, 76, 151, 153]) lane(i, { col: YARD, bare: true }); // part of the yard
    // Access road along the chemistry building and on to the safety centre.
    const line = [[-147.9, -467.3], [-150, -452], [-153.5, -440], [-156.5, -430], [-163, -420], [-166, -411], [-168.5, -403], [-172, -393], [-172, -374], [-178, -360], [-204.3, -355]];
    lane(156, { p: line.slice(0, 4), w: 6 }); T.addRoad({ p: line.slice(3), w: 4.5, col: '#aeaaa0', plain: true });
    T.addRoad({ p: [[-291.8, -403], [-262, -403], [-215, -402.5], [-188, -401], [-175, -393], [-172, -390]], w: 6, col: '#aeaaa0', plain: true });
    // West and north sides of 综合研发楼: clear of the building's corner and south of the parked cars.
    const rd = T.D.r.find((r) => r.ix === 99).p; lane(99, { p: [...rd.slice(0, rd.findIndex((q) => q[1] < -190)), [33.6, -200.3], [33, -225.1], [32.2, -256], [34, -263], [39.5, -266.8], [65.7, -266.8], [126.7, -267.2], [126.6, -268.8]] });
    lane(100, { p: [[65.8, -286.7], [65.7, -266.8]] }); lane(101, { p: [[127.9, -283], [126.7, -267.2]] });
    lane(98); lane(103);
    // Two tracks through the nursery wood, bare earth.
    T.road(67, { col: '#aba098', butt: 'end' });
    for (const i of [68, 69]) { T.addPath({ t: 'path', p: T.D.r.find((r) => r.ix === i).p, w: 2.6, col: '#a3957a' }); T.road(i, null); }
    T.addPath({ p: [[-377, -281], [-387, -271], [-388.5, -261], [-387, -250], [-397, -239], [-405, -231], [-408.5, -222], [-409, -215]], w: 2, col: '#c2bdb2' });
    T.addPath({ p: [[-340.5, -272], [-340.5, -223]], w: 5, col: '#c2bdb2' }); T.addPath({ p: CORRIDOR, w: 3.4, col: '#c2bdb2' });
    for (const [c, L, W, a, , row] of LOTS) T.addLanduse({ k: 'parking', p: T.rectPoly(...c, L, W, a), row });
  },
  ground: [
    yard([[-424, -222], [-418, -210], [-428, -172], [-438, -131], [-449, -92], [-456, -60], [-470, -32], [-483, -32], [-466, -90], [-456, -124], [-436, -190]], ASPHALT, 'asphalt'),
    yard([[-436, -198], [-240, -198], [-238, -171], [-262, -174], [-430, -174]]), yard([[-330, -190], [-316, -196], [-311, -178], [-318, -152], [-321, -124], [-345, -124], [-345, -176]]), yard(box(-346, -336, -103, -69)),
    yard([[150, -180], [160, -189.5], [180, -189], [190, -184], [132, -92], [114, -92]], '#a5a296'),
    yard([[78, -305], [180, -305], [180, -312], [210, -312], [210, -297], [190, -296], [78, -296]]), yard(box(39, 144, -277, -257)), yard(box(134, 192, -211, -200)),
    yard([[-137, -451], [-118.5, -440], [-131.5, -398], [-158, -406]], PAVER), yard([[-385, -368], [-380, -357], [-364, -351], [-358, -349], [-358, -338], [-385, -346], [-392, -343]], ASPHALT, 'asphalt'),
    yard(box(-356, -321, -430, -414)), yard([[-288, -325], [-240, -325], [-240, -312], [-267, -312], [-270, -286], [-288, -286]]), yard([[-318, -346], [-300, -346], [-297, -340], [-297, -328], [-318, -328]]),
    { p: NURSERY, fill: '#a4946c' }, { p: SHRUBS, fill: '#5f7d42', tex: 'grass' }, { p: DENSE, fill: '#4f6a3e', tex: 'grass' },
    { at: 'road', draw(g, P) {
      for (const [[x, z], L, W, a, fill, row] of LOTS) {
        P.fillPoly(g, P.rectPoly(x, z, L + 0.6, W + 0.6, a), fill);
        g.save(); g.translate(x, z); g.rotate(a); g.strokeStyle = 'rgba(245,244,238,.8)'; g.lineWidth = 0.15; g.beginPath();
        for (let u = -L / 2; u <= L / 2 + 0.1; u += 2.5) for (const s of row ? [1] : [-1, 1]) { g.moveTo(u, s * W / 2); g.lineTo(u, s * (W / 2 - 5.2)); }
        g.stroke(); g.restore();
      }
    } },
  ],
  build(K) {
    // Plant and lighter or darker strips on the flat roofs.
    const slab = (key, p, y) => K.addPrism(key, p, y, y + 0.22), at = (ob, u, v) => [ob.cx + ob.ux * u - ob.uz * v, ob.cz + ob.uz * u + ob.ux * v];
    const plant = (name, p, y, n) => {
      const rnd = K.rnd(name), ob = K.obb(p);
      for (let k = 0; k < n; k++) {
        const [x, z] = at(ob, (rnd() - 0.5) * (ob.L - 12), (Math.floor(rnd() * 3) - 1) * ob.W * 0.24);
        if (K.pip(x, z, K.insetPoly(p, 2))) K.addBox('equip', x, y, z, 1.6 + rnd() * 3.4, 1.2 + rnd() * 1.6, 0.9 + rnd() * 1.2, ob.ang, rnd() < 0.4 ? 'roof:light' : 'equip');
      }
    };
    plant('chemistry', OUTLINES[553656884].p, 24, 34); plant('analysis', OUTLINES[553656885].p, 24, 20); plant('science', OUTLINES[553656886].p, 24, 14);
    slab('roof:light', [[-413.2, -180.2], [-383, -172], [-387.6, -155.3], [-416.8, -163.5]].map(([x, z]) => [x + (x < -400 ? 1 : 0), z]), 24);
    for (const id of [553656878, 553656879, 553656880]) {
      const ob = K.obb(OUTLINES[id].p); for (const s of [-1, 1]) slab('roof:dark', K.rectPoly(...at(ob, s * (ob.L / 2 - 16), 0), 5, ob.W - 5, ob.ang), 24);
      plant('roof' + id, OUTLINES[id].p, 24, 10);
    }
    plant('rd', RD_PARTS[0][0], 24, 26);
    slab('roof:light', box(135, 176, -332.2, -312.3), 20); slab('roof:mid', box(204.5, 216, -332, -315), 20); plant('training', box(137, 174, -331, -313), 20.2, 16);
    for (let z = -331; z < -317; z += 1.5) K.addBox('stoneWarm', 189.7, 20.5, z, 26, 0.5, 0.25);
    slab('roof:light', box(-297, -287.5, -458, -425), 8);
    for (const z of [-452, -434]) K.addBox('equip', -292, 8.2, z, 4, 3, 1.4);
    slab('trim:white', box(-239.3, -234.5, -324, -309.5), 16.8);

    // Covered way from 化学楼 past 分析楼 to 理学楼: two flat canopies, a fan-shaped roof and a curved corridor on posts.
    const post = (x, z, h) => K.addCyl('metal', x, 0, z, 0.13, h, 8);
    for (const q of [box(-344, -338.5, -198.4, -176), box(-344.5, -338.5, -138.6, -124.1), FAN]) {
      K.addPrism('trim:white', q, 4.1, 4.4); K.addCap('trim:white', q, 4.1, true);
      for (const [x, z] of K.insetPoly(q, 0.5)) post(x, z, 4.1);
    }
    K.addRibbon('trim:white', CORRIDOR, 2.8, 4.02, 4.24);
    for (const s of [-1.2, 1.2]) { const side = K.offsetLine(CORRIDOR, s), cum = K.cumLen(side); for (let d = 1; d < cum.at(-1); d += 5.5) { const q = K.sampleAt(side, cum, d); post(q.x, q.z, 4.05); } }
  },
  plant(G) {
    G.area('labs', (A) => {
      A.row([[80, -292.5], [180, -291]], 6, 'metasequoia', { s: 0.6 });
      for (const z of [-231.5, -226.5]) A.row([[52, z], [138, z]], 5, 'camphor', { s: 0.5 });
      for (const [a, b] of [[[50, -164], [100, -150]], [[34, -110], [70, -88]], [[60, -211], [128, -198]]]) A.row([a, b], 6, 'cherry', { s: 0.6 });
      A.row([[-428, -97], [-352, -97]], 5, 'camphor', { s: 0.6 }); A.row([[-404, -152], [-330, -130]], 6, 'camphor', { s: 0.55 });
      A.row([[127, -92], [184, -182]], 6, 'camphor', { s: 0.7 });
    });
    G.area('research', (A) => {
      A.fill(DENSE, 4.6, [['camphor', 3], ['cedar', 1]], { s: 0.7 }); A.grid(NURSERY, 4, 4, ['shrub'], { s: 0.6 }); A.fill(SHRUBS, 3.4, [['shrub', 1]], { s: 0.6 });
      A.row([[-201, -350], [-201, -283]], 5, 'camphor', { s: 0.6 }); A.row([[-154, -358], [-154, -286]], 5, 'camphor', { s: 0.6 });
    });
  },
};
