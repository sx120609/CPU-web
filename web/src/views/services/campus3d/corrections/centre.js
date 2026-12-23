// Corrections: road surfaces, library and museum, teaching buildings, research area, labs, 镜湖, river, 格致路.
// See index.js for what a zone may export (data, layout, ground, build, clear, clearCity, plant).
// Outlines are read off satellite imagery (0.54 m to the pixel, December 2026): good to 1.5-3 m, heights are estimates.
import { LIBRARY, GREEN_COURT, BACK_YARD, MUSEUM, raiseLibrary, raiseMuseum } from './library.js';
import { TEACHING, teachingGround, teachingClear, buildPlanters, plantTeaching } from './teaching.js';
import { squareGround, buildSquare, plantSquare, FORECOURT_CLEAR, BEDS_CLEAR } from './square.js';
import { labs } from './labs.js';
import { lake } from './lake.js';
import { river } from './river.js';

// ---- road surfaces ----
// Most lanes are pale concrete without a centre line; 济群路, 龙眠大道, 福英路, 格致路 and the pool loop stay asphalt.
const CONCRETE = '#aeaaa0', PALE = '#c3c8bd', PINKISH = '#aba098', SLABS = [], AVENUE = [];
const STREET = '#8f8a84';
const LANES = [17, 73, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 91, 93, 102, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115, 116, 117, 118, 119, 120, 121, 122, 147, 148, 174];
const LAKE_EAST = [[61, -445], [66.5, -430], [67, -410], [64, -392], [54, -375]];
const JINGYE_NORTH = [[232.6, -253.9], [270.9, -332], [299.4, -389.4], [322, -440], [330, -465], [337, -490], [344, -520], [344.4, -539.2]];

// ---- 格致路 ----
// Two carriageways between 玉树路 and 福英路, a planted median between them. `o` is the drift from the mapped line.
const GEZHI = [[330.1, -906.4], [503.8, -680.2], [723, -388.8], [753, -350.7], [769, -332.1], [780.8, -316.6], [789.9, -304.4]];
const alongGezhi = (off) => {
  const line = []; for (let i = 0; i < GEZHI.length - 1; i++) { const [a, b] = [GEZHI[i], GEZHI[i + 1]], n = i < 2 ? 6 : 1; for (let k = 0; k < n; k++) line.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } line.push(GEZHI.at(-1));
  return line.map(([x, z], i) => {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), o = 3 * Math.min(1, Math.max(0, (x - 450) / 145)) + off;
    return [x + (b[1] - a[1]) / l * o, z - (b[0] - a[0]) / l * o];
  });
};
// Woods beyond it; the tilled strips of the first version are gone there.
// Where 玉树路 meets the two carriageways: one asphalt surface, `s` metres along 格致路 and `o` to its north-east.
const crossing = (s, o) => [330.1 + 0.609 * s + 0.793 * o, -906.4 + 0.793 * s - 0.609 * o];
const GEZHI_CROSSING = [crossing(-30, 5), crossing(-18, 8), crossing(-10, 14), crossing(-6, 18.5), crossing(-2.5, 21), crossing(3, 21.6), crossing(12, 21.3), crossing(12, 11), crossing(9.4, 9.7), crossing(8.2, 8), crossing(9.4, 6.3), crossing(12, 5), crossing(16, 5), crossing(16, -4.8), [331.5, -894.5], [327.5, -898], [322, -901.4], [316.1, -902.9], [304, -903.8], [306, -912.5], [310.4, -913.4], [313, -915.6], [313.9, -919.3], crossing(-30, -5)];
const fromCrossing = (off) => { const l = alongGezhi(off); return [crossing(10.5, off), ...l.slice(1)]; };
const GEZHI_WOODS = [[[350, -905], [400, -930], [560, -935], [640, -840], [720, -700], [640, -590], [590, -600], [510, -700]], [[640, -590], [724, -672], [813, -559], [714, -501]]];

// ---- library and museum ----
const PAVE = '#c9c5bb', CAR_PARK = [[-148, -101], [-108, -98], [-107, -92], [-119, -71], [-127, -66], [-166, -90]], CAR_ROWS = [[-125.5, -86.5], 27, 17, Math.atan2(0.9, -0.42)];
// One paved yard from both openings on 以仁路 through to the car park, with the planted bed inside it.
const YARD_BACK = [[-212, -129], [-204, -129.5], [-200, -124], [-190, -117], [-184, -110], [-160, -100], [-150, -92], [-166, -80], [-178, -84], [-200, -92], [-226, -92], [-230, -99]], INNER_BED = [[-222, -112], [-214, -112], [-203, -101], [-203, -96], [-222, -95]], STREET_BED = [[-208, -126], [-203, -126], [-191, -116], [-194, -114]];
const EAST_WOOD = [[-108, -102], [-78, -102], [-78, -55], [-104, -55], [-104, -64], [-95, -66], [-95, -90], [-108, -92]], CLEARING = [[-115, -88], [-97, -88], [-97, -66], [-115, -66]], ENDS = [[[-213, -134], [-201, -134], [-203, -122], [-214, -122]], [[-192, -119], [-184, -116], [-181, -107], [-189, -108]]];
const NORTH_BED = [[-182, -115], [-152, -108], [-150, -101], [-163, -98], [-181, -107]];
const MUSEUM_TERRACE = [[-296, -30], [-286, -34], [-273, -20], [-263, -3], [-274, -1], [-281, -16]], MUSEUM_SQUARE = [[-265, -29], [-256, -23], [-260, -15], [-270, -20]];

export default {
  id: 'centre',
  clear: [...GEZHI_WOODS, NORTH_BED, FORECOURT_CLEAR, BEDS_CLEAR, ...teachingClear, ...labs.clear, ...river.clear, ...lake.clear, YARD_BACK, ...ENDS],
  data(T) {
    const lane = (i, patch) => {
      const r = T.D.r.find((q) => q.ix === i); if (!r || r.col) return; // taken over by the zone it lies in
      T.road(i, { col: CONCRETE, plain: true, ...patch }); SLABS.push(T.D.r.find((q) => q.ix === i));
    };
    for (const i of LANES) lane(i);
    for (const i of [54, 55, 56, 127]) lane(i, { col: PALE });
    lane(16, { w: 10 }); lane(162, { w: 7.5 }); lane(163, { w: 7.5 });
    // 福英路 side of 精勤路: 4.5 m past 文枢, 7.5 m from the canteen down to the middle bridge.
    const inner = T.D.r.find((r) => r.ix === 61), cut = inner.p.findIndex((q) => q[1] > 24);
    lane(61, { p: inner.p.slice(0, cut + 1) });
    const south = { t: 'service', n: '', p: inner.p.slice(cut), w: 7.5, col: '#808282', plain: true }; T.addRoad(south); // asphalt from here on
    lane(74, { p: JINGYE_NORTH, w: 8.5, col: PINKISH, butt: 'end' });
    const east = T.D.r.find((r) => r.ix === 66), a = east.p.findIndex((q) => q[1] > -445), b = east.p.findIndex((q) => q[1] > -370);
    lane(66, { p: east.p.slice(0, a).concat(LAKE_EAST, east.p.slice(b)), col: '#bdbbb2' });
    T.road(8, { col: STREET, plain: true }); AVENUE.push(T.D.r.find((q) => q.ix === 8)); // 以诚路: grey slabs, no centre line (r49)
    lane(58, { col: '#b9b6ac' }); lane(134, { w: 14 }); lane(135, { w: 14 });

    labs.data(T, lane); lake.data(T); river.data(T);
    for (const [id, patch] of Object.entries(TEACHING)) T.building(+id, patch);
    T.building(548293595, { p: LIBRARY, raise: raiseLibrary }); T.building(548473491, { p: MUSEUM, raise: raiseMuseum });
    T.addLanduse({ k: 'parking', p: T.rectPoly(...CAR_ROWS[0], ...CAR_ROWS.slice(1)) });
    T.addRoad({ p: [[-207.5, -127], [-222, -103], [-216, -94]], w: 6, col: PAVE, plain: true }); T.addRoad({ p: [[-188, -114], [-180, -103], [-168, -96]], w: 6, col: PAVE, plain: true });
    T.building((b) => b.extra?.roof === 'villaRoof' && Math.abs(b.c[0] + 383) < 3, { roof: 'roof:light', hip: 0 });
    for (const p of [[[-10, -144], [-11, -140], [-15, -135], [-20, -130], [-25, -126]], [[-3, -160], [-5.5, -153], [-5.5, -147]]]) T.addPath({ p, w: 2, col: '#c2bdb2' });
    T.addPath({ p: [[-322, -87], [-301, -76], [-295, -71.5], [-283, -65], [-278, -61]], w: 2.5, col: '#c2bdb2' });

    const gezhi = T.D.r.find((r) => r.ix === 169), two = { t: 'secondary', n: '格致路', ow: 1, ln: 3, w: 9.5 };
    T.road(169, { p: gezhi.p.slice(0, 15) });
    T.addRoad({ ...two, p: alongGezhi(0.25) }); T.addRoad({ ...two, p: alongGezhi(15.75).reverse() });
  },
  layout(T) {
    T.bridge([259, -241], { W: 16, walk: false, flare: 0, sw: 0, road: 'bridgeConcrete', fascia: 'concrete' });
  },
  ground: [
    ...squareGround, ...teachingGround, ...labs.ground, ...lake.ground, ...river.ground,
    ...GEZHI_WOODS.map((p) => ({ p, fill: '#4f6a3e', tex: 'grass' })),
    ...[BACK_YARD, CAR_PARK, [[-166, -90], [-127, -66], [-127, -50], [-178, -82]]].map((p) => ({ p, fill: '#b9b6ac', hard: true })), { p: YARD_BACK, fill: '#b9b6ac', hard: true }, ...[INNER_BED, STREET_BED].map((p) => ({ p, fill: '#5f7d42', tex: 'grass', edge: ['#c4c1b8', 0.3] })), { p: CLEARING, fill: '#7f9455', tex: 'grass' }, { p: GREEN_COURT, fill: '#6f8f4c', tex: 'grass' },
    { at: 'road', draw(g, P) { // the car park is concrete too; bays along both sides
      const [[x, z], L, W, a] = CAR_ROWS; P.fillPoly(g, P.rectPoly(x, z, L + 0.6, W + 0.6, a), '#b9b6ac');
      g.translate(x, z); g.rotate(a); g.strokeStyle = 'rgba(245,244,238,.85)'; g.lineWidth = 0.15; g.beginPath();
      for (let u = -L / 2; u <= L / 2 + 0.1; u += 2.5) for (const s of [-1, 1]) { g.moveTo(u, s * W / 2); g.lineTo(u, s * (W / 2 - 5.2)); } g.stroke();
    } },
    { p: MUSEUM_TERRACE, fill: PAVE, tex: 'pave', edge: ['#e4e1d8', 0.5], hard: true }, { p: MUSEUM_SQUARE, fill: PAVE, tex: 'pave', edge: ['#e4e1d8', 0.5], hard: true },
    // Joints of the concrete lanes, 5 m apart.
    { at: 'road', draw(g, P) { g.lineCap = 'butt'; g.setLineDash([0.3, 4.7]); g.strokeStyle = 'rgba(84,80,70,.3)'; for (const r of SLABS) { P.traceLine(g, r.p); g.lineWidth = r.w || 4.5; g.stroke(); } } },
    // Slab courses of 以诚路, three metres apart.
    { at: 'road', draw(g, P) { const r = AVENUE[0]; g.lineCap = 'butt'; g.strokeStyle = 'rgba(62,56,50,.3)'; g.lineWidth = 0.3; for (let o = -9; o <= 9; o += 3) { P.traceLine(g, P.offsetLine(r.p, o)); g.stroke(); } g.setLineDash([0.3, 2.7]); P.traceLine(g, r.p); g.lineWidth = 23; g.stroke(); } },
    { at: 'road', p: GEZHI_CROSSING, fill: '#43464a', hard: true },
    { at: 'road', draw(g, P) { g.fillStyle = 'rgba(240,240,235,.8)'; for (const [a, b] of [[-4.2, 4.6], [11.6, 19.8]]) for (let o = a; o < b; o += 1.1) P.fillPoly(g, [crossing(17, o), crossing(21, o), crossing(21, o + 0.5), crossing(17, o + 0.5)], 'rgba(240,240,235,.8)'); } },
    { at: 'road', line: fromCrossing(8), w: 4.6, fill: '#5f7d42', tex: 'grass', edge: ['#c4c1b8', 0.25] },
    { at: 'road', line: fromCrossing(21.5), w: 1.6, fill: '#bdb8ac', hard: true },
  ],
  build(K) { buildSquare(K); buildPlanters(K); labs.build(K); lake.build(K); river.build(K); },
  plant(G) {
    plantTeaching(G); labs.plant(G); lake.plant(G); river.plant(G);
    G.area('square', plantSquare);
    G.area('library', (A) => {
      A.fill([[-213.5, -78], [-210.5, -76], [-215.5, -59.5], [-218.5, -60.5]], 2.2, [['shrub', 1]], { s: 0.45 });
      A.fill(GREEN_COURT, 7, [['camphor', 1], ['maple', 1], ['shrub', 3]], { s: 0.5 });
      A.fill(NORTH_BED, 6, [['camphor', 3], ['cherry', 1], ['shrub', 2]], { s: 0.75 });
    });
    G.area('back yard', (A) => { A.fill(INNER_BED, 4.2, [['camphor', 2], ['maple', 1], ['shrub', 3]], { s: 0.6 }); A.fill(STREET_BED, 3.6, [['shrub', 2], ['cherry', 1]], { s: 0.55 }); A.fill(EAST_WOOD, 5.4, [['camphor', 4], ['maple', 1]], { s: 0.85 }); });
    G.area('gezhi median', (A) => A.row(alongGezhi(8), 5, 'camphor', { s: 0.62 }));
    G.area('gezhi verge', (A) => { A.row(alongGezhi(25), 8, 'metasequoia', { s: 0.9 }); for (const p of GEZHI_WOODS) A.fill(p, 8.5, [['camphor', 5], ['cedar', 2], ['metasequoia', 1]], { s: 0.95 }); });
  },
};
