// Corrections: road surfaces, library and museum, teaching buildings, research area, labs, 镜湖, river, 格致路.
// See index.js for what a zone may export (data, layout, ground, build, clear, clearCity, plant).
// Outlines are read off satellite imagery (0.54 m to the pixel, December 2026): good to 1.5-3 m, heights are estimates.

// ---- road surfaces ----
// Most lanes are pale concrete without a centre line; 济群路, 龙眠大道, 福英路, 格致路 and the pool loop stay asphalt.
const CONCRETE = '#aeaaa0', PALE = '#c3c8bd', PINKISH = '#aba098', SLABS = [];
const LANES = [17, 73, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 91, 93, 99, 102, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115, 116, 117, 118, 119, 120, 121, 122, 147, 148, 174];
const LAKE_EAST = [[61, -445], [66.5, -430], [67, -410], [64, -392], [54, -375]];
const JINGYE_NORTH = [[232.6, -253.9], [270.9, -332], [299.4, -389.4], [322, -440], [330, -465], [337, -490], [344, -520], [344.5, -540.6]];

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
const GEZHI_WOODS = [[[350, -905], [400, -930], [560, -935], [640, -840], [720, -700], [640, -590], [590, -600], [510, -700]], [[640, -590], [724, -672], [813, -559], [714, -501]]];

export default {
  id: 'centre',
  clear: GEZHI_WOODS,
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
    const south = { t: 'service', n: '', p: inner.p.slice(cut), w: 7.5, col: CONCRETE, plain: true }; T.addRoad(south); SLABS.push(south);
    lane(74, { p: JINGYE_NORTH, w: 8.5, col: PINKISH });
    const east = T.D.r.find((r) => r.ix === 66), a = east.p.findIndex((q) => q[1] > -445), b = east.p.findIndex((q) => q[1] > -370);
    lane(66, { p: east.p.slice(0, a).concat(LAKE_EAST, east.p.slice(b)), col: '#bdbbb2' });
    lane(134, { w: 14 }); lane(135, { w: 14 });

    const gezhi = T.D.r.find((r) => r.ix === 169), two = { t: 'secondary', n: '格致路', ow: 1, ln: 3, w: 9.5 };
    T.road(169, { p: gezhi.p.slice(0, 15) });
    T.addRoad({ ...two, p: alongGezhi(0.25) }); T.addRoad({ ...two, p: alongGezhi(15.75).reverse() });
  },
  layout(T) {
    T.bridge([259, -241], { W: 16, walk: false, flare: 0, sw: 0, road: 'bridgeConcrete', fascia: 'concrete' });
  },
  ground: [
    ...GEZHI_WOODS.map((p) => ({ p, fill: '#4f6a3e', tex: 'grass' })),
    // Joints of the concrete lanes, 5 m apart.
    { at: 'road', draw(g, P) { g.lineCap = 'butt'; g.setLineDash([0.3, 4.7]); g.strokeStyle = 'rgba(84,80,70,.3)'; for (const r of SLABS) { P.traceLine(g, r.p); g.lineWidth = r.w || 4.5; g.stroke(); } } },
    { at: 'road', line: alongGezhi(8), w: 4.6, fill: '#5f7d42', tex: 'grass', edge: ['#c4c1b8', 0.25] },
    { at: 'road', line: alongGezhi(21.5), w: 1.6, fill: '#bdb8ac', hard: true },
  ],
  plant(G) {
    G.area('gezhi median', (A) => A.row(alongGezhi(8), 5, 'camphor', { s: 0.62 }));
    G.area('gezhi verge', (A) => { A.row(alongGezhi(25), 8, 'metasequoia', { s: 0.9 }); for (const p of GEZHI_WOODS) A.fill(p, 8.5, [['camphor', 5], ['cedar', 2], ['metasequoia', 1]], { s: 0.95 }); });
  },
};
