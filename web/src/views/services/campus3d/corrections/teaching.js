// 教学楼 A-E on satellite imagery (December 2026): two courts each instead of one, and 求真楼 as a front block with a
// lower rear one. Storeys, facades, stair towers and the portico stay as built from photos in app.js.

// Rectangles in a building's own frame, metres: u from corner o along dir, v to the side `side` of it.
const frame = ([x, z], [ux, uz], side) => (u0, u1, v0, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([u, v]) => [x + ux * u - uz * side * v, z + uz * u + ux * side * v]);
// parts: [wing, wing, end, end, link, ...stair towers]; `low` blocks stay below the roof line.
const block = (parts, o) => Object.assign(parts, { body: 5, tw: [true, true], front: -1, ...o });

const a = frame([-189, 167], [0.845, 0.534], 1);
const b = frame([-173.2, 141.7], [0.8406, 0.5416], -1);
const d = frame([-90.3, 13.6], [0.841, 0.541], 1);
const e = frame([-45.6, -52.7], [0.845, 0.5355], 1);
const outline = (r, u, v) => r(0, u, 0, v);

export const TEACHING = {
  553656896: { p: outline(a, 90, 46.4), parts: block([a(0, 90, 0, 13), a(0, 90, 33.4, 46.4), a(0, 13, 13, 33.4), a(77, 90, 13, 33.4), a(36, 50, 13, 33.4)], { courts: [a(13, 36, 13, 33.4), a(50, 77, 13, 33.4)] }) },
  553656895: { p: [...b(0, 92, 0, 44.4).slice(0, 3), ...b(0, 14.4, 44.4, 57.8).slice(1)], parts: block([b(0, 92, 0, 11), b(28, 92, 31.4, 44.4), b(0, 14.4, 11, 44.4), b(78, 92, 11, 31.4), b(42, 54, 11, 31.4), b(0, 14.4, 44.4, 57.8)], { courts: [b(14.4, 42, 11, 31.4), b(54, 78, 11, 31.4)], low: [[b(14.4, 28, 33, 43), 8]], roof: ['roof:light', 'roof:mid', 'roof:light', 'roof:light', 'roof:light'] }) },
  553656893: { p: [...d(0, 101, 0, 47).slice(0, 3), ...d(0, 14.6, 47, 60).slice(1)], parts: block([d(0, 101, 0, 13), d(14.6, 101, 34, 47), d(0, 14.6, 13, 47), d(87, 101, 13, 34), d(41, 55, 13, 34), d(0, 14.6, 47, 60)], { courts: [d(14.6, 41, 13, 34), d(55, 87, 13, 34)], roof: Array(5).fill('roof:light') }) },
  553656894: { p: [...e(0, 23.4, 0, 6).slice(0, 2), ...e(23.4, 87.5, 6, 50).slice(0, 3), e(0, 1, 0, 50)[3]], parts: block([[...e(0, 23.4, 0, 6).slice(0, 2), ...e(23.4, 87.5, 6, 19).slice(0, 3), e(0, 23.4, 0, 19)[3]], e(0, 87.5, 37, 50), e(0, 14, 19, 37), e(74, 87.5, 19, 37), e(33, 46, 19, 37)], { courts: [e(14, 33, 19, 37)], bare: [e(46, 74, 19, 37)] }) },
  553656892: { p: [[-91, 85], [-76, 93.5], [-75.5, 101], [-62.7, 110], [-71, 124.5], [-85, 113.5], [-91.7, 120], [-107.5, 110.3]], placed: true,
    front: [[-91, 85], [-76, 93.5], [-91.7, 120], [-107.5, 110.3]], low: [[[[-75.5, 101], [-62.7, 110], [-71, 124.5], [-85, 113.5]], 8.5], [[[-79.6, 99.5], [-75.5, 101], [-85, 113.5], [-87.6, 113]], 5]] },
};

const PAVE = '#c4c0b6';
export const FORECOURT = [[-158, 66], [-136, 81], [-122, 91], [-117, 101], [-107, 108], [-91, 84], [-101, 73], [-111, 72], [-121, 65], [-142, 55]];
const GROVE = [[-244, 208], [-230, 210], [-170, 240], [-138, 258], [-112, 250], [-112, 272], [-128, 279], [-150, 280], [-190, 256], [-225, 232], [-244, 220]];
// Low planters on an 8 m grid in the outer half of the forecourt; the coaster passes 7 m above, so nothing tall.
export const PLANTERS = [];
for (let f = 0; f < 5; f++) for (let s = -1.5; s < 2; s++) PLANTERS.push([-121 - 0.838 * f * 8 - 0.546 * s * 7, 82 - 0.546 * f * 8 + 0.838 * s * 7]);

export const teachingGround = [
  { p: FORECOURT, fill: PAVE, tex: 'pave', edge: ['#dedbd2', 0.4], hard: true },
  { draw(g, P) { // light strips every 5 m across the axis of 求真楼
    g.beginPath(); P.tracePoly(g, FORECOURT); g.clip(); g.strokeStyle = '#e6e3da'; g.lineWidth = 0.7;
    for (let f = 0; f < 72; f += 5) { const x = -99 - 0.838 * f, z = 97.6 - 0.546 * f; g.beginPath(); g.moveTo(x - 24 * 0.546, z + 24 * 0.838); g.lineTo(x + 24 * 0.546, z - 24 * 0.838); g.stroke(); }
  } },
  { p: GROVE, fill: '#567140', tex: 'grass' },
];
export function buildPlanters(K) {
  const ang = Math.atan2(0.546, 0.838);
  for (const [x, z] of PLANTERS) if (K.pip(x, z, FORECOURT)) { K.addBox('stoneWarm', x, 0, z, 2, 2, 0.42, ang, 'garden'); K.addBox('redPlant', x, 0.42, z, 1.5, 1.5, 0.45, ang); }
}
export function plantTeaching(G) {
  // Tree rows in the strips between the blocks, and the grove south of 求知楼.
  G.area('teaching strips', (A) => {
    for (const [p, q, type] of [[[-84, 4], [-2, 57], 'camphor'], [[-79, -4], [-8, 42], 'camphor'], [[-186, 158], [-106, 209], 'camphor'], [[-178, 148], [-100, 198], 'camphor'], [[-42, -62], [28, -17], 'metasequoia'], [[-68, -18], [-56, -38], 'cherry']]) A.row([p, q], 6.5, type, { s: 0.72 });
    A.row([[-60, 131], [-45, 141]], 6, 'cherry', { s: 0.7 });
  });
  G.area('grove', (A) => A.grid(GROVE, 4.8, 5.4, ['camphor', 'camphor', 'cherry'], { s: 0.62, ang: Math.atan2(0.54, 0.84) }));
}
