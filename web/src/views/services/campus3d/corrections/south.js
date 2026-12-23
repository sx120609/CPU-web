// Corrections: main gate, 会议中心, south field, stadium, gym, dorm groups A–D, metro.
// See index.js for what a zone may export (data, layout, ground, build, clear, clearCity, plant).
// Positions and outlines: satellite measurement 2026-12 (about 1.5 m); heights and finishes from site photos.

// Smooth open line through the points.
function curve(p, n = 4) {
  const out = [], at = (i) => p[Math.max(0, Math.min(p.length - 1, i))];
  for (let i = 0; i < p.length - 1; i++) for (let k = 0; k < n; k++) {
    const t = k / n, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    out.push([0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t)));
  }
  return [...out, p[p.length - 1]];
}
const disc = (x, z, r, n = 48) => Array.from({ length: n }, (_, i) => [x + Math.cos(i / n * Math.PI * 2) * r, z + Math.sin(i / n * Math.PI * 2) * r]);
const rect = (x0, x1, z0, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

// Kerb along any line, broken where a road or water crosses it.
const RW = { unclassified: 7, residential: 6, service: 4.5, tertiary: 9, secondary: 10 };
let MAP = null;
function kerb(K, line, { h = 0.13, w = 0.16, key = 'curb', piece = 4 } = {}) {
  const cum = K.cumLen(line), L = cum[cum.length - 1], roads = MAP.r.filter((r) => !r.bare);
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
const RONDO = [-52.9, -102.4], RONDO_R = 25, ISLAND_R = 13.8;
const EAST_N = curve([[-29.5, -104.5], [0, -86.5], [40, -62.3], [84, -35.4]]), EAST_S = curve([[-38, -86.5], [-20, -73.5], [20, -44.6], [50, -22.8], [66.5, -10.6]]);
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

export default {
  id: 'south',
  data(T) {
    MAP = T.D;
    // Routing keeps its lines; the paving is painted from the outlines above.
    T.road(6, { bare: true, w: 23 }); for (const i of [42, 47]) T.road(i, { bare: true, w: 10 });
    T.road(43, { bare: true, w: 7 });
    T.road(46, { bare: true, w: 10, p: [[-404, -295], [-394.2, -291.6], [-341.2, -278], [-311.1, -258], [-289.7, -244.1], [-296.5, -260.3], [-312, -277.6], [-331.4, -290], [-350.1, -297.5], [-387.6, -307.5], [-401, -312]] });
    T.road(11, { p: [[-287.7, -682.2], [-351.9, -472.8], [-368.6, -418.3], [-374, -401.2], [-383, -372], [-387, -358], [-391.5, -340], [-398, -320], [-401, -312], [-404, -295], [-406, -290], [-410.8, -280.4], [-435.4, -190.5], [-455.8, -124.3], [-465.7, -91.9], [-498.4, -2.4]] });
    T.road(160, { p: [[-441.3, -323.6], [-401, -312]] });
    T.drop('rondoIsland');
  },
  layout(L) {
    L.bridge([102.5, -2.5], { W: 16, sw: 2.3 });
  },
  ground: [
    { p: EAST, fill: BRICK },
    ...[WEST, EAST, disc(...RONDO, RONDO_R)].map((p) => ({ at: 'road', p, fill: BRICK, brick: 1, hard: true })),
    { at: 'road', draw: paintBrick },
  ],
  build(K) {
    for (const l of [WEST_N, WEST_S, EAST_N, EAST_S]) kerb(K, l); for (const p of [MEDIAN, BED]) kerb(K, ringOf(p), { piece: 2 });
    kerb(K, ringOf(K.circlePoly(...RONDO, ISLAND_R, 48)), { h: 0.3, w: 0.3, key: 'granite' });
    // Ring road kerb: open towards the three arms of 以仁路.
    const arc = (a0, a1) => Array.from({ length: 25 }, (_, i) => { const a = a0 + (a1 - a0) * i / 24; return [RONDO[0] + Math.cos(a) * RONDO_R, RONDO[1] + Math.sin(a) * RONDO_R]; });
    kerb(K, arc(-2.2, -0.12)); kerb(K, arc(0.85, 2.95));
  },
  clear: [disc(...RONDO, RONDO_R + 1)],
  plant(G) {
    G.area('west gate median', (A) => { for (const [x, z] of [[-331, -279.5], [-326, -275], [-321.5, -271.5]]) A.put('camphor', x, z, 0.75); pits(A, curve([[-376, -295], [-350, -287], [-336, -281]]), 6, ['shrub'], 0.5); });
    G.area('west gate rows', (A) => { A.row(WEST_N.slice(0, 26), 8, 'camphor', { off: -3.2 }); A.row(WEST_S, 8, 'camphor', { off: 3.4 }); });
    G.area('rondo', (A) => {
      for (const [r, n] of [[12.3, 34], [9.6, 26], [6.8, 18], [4, 10], [1.2, 3]]) for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + r; A.put('shrub', RONDO[0] + Math.cos(a) * r, RONDO[1] + Math.sin(a) * r, 0.75); }
    });
    G.area('bed', (A) => { const l = curve([[-11, -80], [19, -59], [44, -43.7], [58, -34.5]]); pits(A, l, 11, ['camphor', 'cherry', 'camphor'], 0.6); pits(A, l, 3, ['shrub'], 0.6); });
    G.area('east rows', (A) => { A.row(EAST_N, 8, 'camphor', { off: -3.2, s: 0.9 }); A.row(EAST_S, 8, 'camphor', { off: 3.2, s: 0.9 }); });
  },
};

