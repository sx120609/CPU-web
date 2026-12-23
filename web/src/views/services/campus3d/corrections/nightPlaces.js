// Squares, courts and entrances that are lit at night although no lamp of the model stands there. Only the light on the
// ground, on steps and on walls is drawn; how bright each place really is, is an estimate (one dusk photograph, r14).
// [from, to, options of spread() in nightLight.js]
import { at as front } from './library.js';
import { gateAt } from './southGate.js';
import { STATUE } from './teaching.js';

const gym = (u, v) => [-47 - 0.279 * u + 0.96 * v, 468 + 0.96 * u + 0.279 * v];
const court = (f, s) => [-83.85 + 0.861 * f + 0.509 * s, 106.75 + 0.509 * f - 0.861 * s];

export const NIGHT_PLACES = [
  // 图书馆: glazed ground floor, the great steps, the square before them
  [front(2, -0.5), front(43, -0.5), { r: 11, k: 0.42, soft: 4, high: 6 }], [front(71, -0.5), front(108, -0.5), { r: 11, k: 0.42, soft: 4, high: 6 }],
  [front(49, 2), front(66, 2), { r: 17, k: 0.55, soft: 7, high: 13 }], [front(12, -26), front(100, -26), { r: 34, k: 0.3, soft: 26, high: 5 }],
  // 学院实验楼: both glazed halls, the open ground floors under the rounded ends, the pale square
  ...[[[-112, -640], [-104, -612]], [[-145, -545], [-152, -520]], [[-172, -500], [-150, -500]]].map(([a, b]) => [a, b, { r: 16, k: 0.7, soft: 6, high: 7 }]),
  ...[[[-108, -604], [-93, -588]], [[-93, -588], [-99, -562]], [[-99, -562], [-118, -548]], [[-140, -508], [-129, -495]], [[-129, -495], [-126, -474]], [[-90, -646], [-62, -652]]].map(([a, b]) => [a, b, { r: 15, k: 0.55, soft: 6, high: 4.5 }]),
  ...[[[-60, -640], [-66, -580]], [[-72, -560], [-44, -520]], [[-100, -500], [-50, -470]]].map(([a, b]) => [a, b, { r: 25, k: 0.42, soft: 17, high: 3.5, cool: true }]),
  // 求真楼: portico, steps, the court down to the statue
  [court(18.5, -5), court(18.5, 5), { r: 13, k: 0.75, soft: 5, high: 12 }], [court(26, 0), court(54, 0), { r: 13, k: 0.24, soft: 9, high: 4 }], [STATUE, STATUE, { r: 6, k: 0.3, soft: 3, high: 5 }],
  // 文华苑: the curved front of the hall between blocks 2 and 3, and the two halls beside it
  [[454, -69], [436, -39], { r: 13, k: 0.75, soft: 5, high: 6 }], [[472.5, -69], [453.5, -35.5], { r: 10, k: 0.55, soft: 4, high: 5 }], [[451, -34.5], [437, -34.5], { r: 10, k: 0.55, soft: 4, high: 5 }], [[463, -92], [479, -114], { r: 9, k: 0.5, soft: 4, high: 5 }], [[541, -198], [566, -237], { r: 9, k: 0.4, soft: 4, high: 5 }],
  // main gate: floodlights before the name wall, the forecourt, both guard houses
  [gateAt(-5, 3.6), gateAt(3.4, 3.6), { r: 3.4, k: 0.6, soft: 2.4, wall: true }], [gateAt(-5.5, 5.2), gateAt(4, 5.2), { r: 7, k: 0.3, soft: 3.2, high: 1.2 }],
  [gateAt(-10, -5), gateAt(9, -5), { r: 13, k: 0.34, soft: 8, high: 6 }], [gateAt(-27, 5), gateAt(-20, 5), { r: 9, k: 0.4, soft: 4, high: 5 }], [gateAt(26, 5), gateAt(19, 5), { r: 9, k: 0.4, soft: 4, high: 5 }],
  // 行政楼 and 会议中心: the porch, the portal, the square between them
  [[-482, 107], [-466, 107], { r: 12, k: 0.6, soft: 5, high: 6 }], [[-455, 186], [-446, 176], { r: 13, k: 0.6, soft: 5, high: 10 }], [[-466, 122], [-452, 154], { r: 24, k: 0.36, soft: 15, high: 5 }],
  // the ring walls in the pool behind the gate, the court of 成药性评价中心, the river path, the deck on 镜湖, the round garden
  [gateAt(-0.5, -16), gateAt(-0.5, -68), { r: 11, k: 0.3, soft: 7, high: 7 }], [gateAt(-0.5, -16), gateAt(-0.5, -68), { r: 6, k: 0.3, soft: 5, wall: true }],
  [[-222, -482], [-208, -474], { r: 17, k: 0.42, soft: 8, high: 7 }], [[-24, 196], [-18, 240], { r: 11, k: 0.5, soft: 6, high: 3.5 }], [[-356, -52], [-348, -52], { r: 10, k: 0.32, soft: 6, high: 4 }], [[-30, -770], [-30, -770], { r: 15, k: 0.3, soft: 9, high: 3.5 }],
  // 体育馆: the two doors on the east side and the glazed north end
  [gym(-29, 38.6), gym(-23, 38.6), { r: 12, k: 0.8, soft: 5, high: 7 }], [gym(17, 38.6), gym(21, 38.6), { r: 10, k: 0.6, soft: 4, high: 6 }], [gym(-41, 6), gym(-41, 30), { r: 14, k: 0.45, soft: 6, high: 6 }],
];
