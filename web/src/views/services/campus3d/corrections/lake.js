// 镜湖: the paved west terrace, the south bay with its narrow walk, the south island and the grey north pier.
// Read off satellite imagery (December 2026); planter, bench and rail heights are estimates.
import { timberDeck } from './timber.js';
import { hedge } from './square.js';

const TERRACE = [[-390, 55], [-379, 56], [-364, 58.5], [-357.5, 58.5], [-357.5, 76], [-359, 86], [-363, 99], [-366, 94], [-373, 91], [-374, 97], [-383, 101], [-391, 96], [-392, 87], [-387, 80], [-391, 71], [-395, 62]];
const PLANTERS = [[-383, 63.5, 4], [-375.5, 76.5, 4], [-380.5, 92.5, 5.5]];
const ISLAND = [[-263, 70], [-254, 70], [-254, 92], [-256, 101], [-258, 104], [-260, 107], [-264, 106], [-265, 97], [-263.5, 88]];
const ISLETS = [[[-273.5, 20.5], [-275.5, 25.5], [-273, 33.5], [-268, 40], [-262.5, 39.5], [-262, 35], [-266, 26]], [[-265.5, 43], [-267, 50], [-266.5, 60], [-264, 67], [-259.5, 65.5], [-257.2, 57], [-259, 48], [-262, 43.5]]];
const BAY = [[-309, 174], [-306, 181], [-296, 183], [-283, 183], [-275, 180], [-273, 175]];
const BAY_WALK = [[-308.4, 180.6], [-306.4, 178.6], [-298.6, 172], [-291, 169], [-285.7, 170.3], [-278.6, 174], [-273, 175.4], [-271, 176]];
const PIER = [[-256, 164.6], [-268.5, 156.5]], DECK = [[-347.5, -34], [-337, -34], [-337, -17.5], [-347.5, -17.5]];
const GARDEN = [[-476, 48], [-440, 50], [-432, 70], [-416, 62], [-398, 60], [-396, 74], [-394, 100], [-388, 108], [-410, 108], [-428, 72], [-452, 60], [-470, 60]];
const SOUTH_BANK = [[-385, 104], [-370, 101], [-370, 118], [-362, 131], [-345, 139], [-345, 146], [-368, 141], [-380, 128]], WEST_BANK = [[-398, 14], [-378, 36], [-364, 56], [-378, 53], [-392, 44], [-404, 26]];
const MEADOW = [[-478, -36], [-455, -52], [-428, -44], [-405, -38], [-385, -46], [-362, -44], [-372, -26], [-395, -6], [-399, 8], [-404, 20], [-420, 14], [-445, 12], [-470, 14], [-484, 0]];
const BENCHES = [[[-341, 161], [-331.5, 172]], [[-329, 182], [-319, 193]], [[-309, 195], [-292, 200.5]]];
const flat = '#c9c6bd', ROUND_BED = [-410.5, 50.5, 8.5], RING = [[-420, 40], [-411, 38], [-402, 41], [-400.5, 50], [-402, 60], [-410, 65], [-427, 68], [-428, 64], [-420.5, 58]];
const CRESCENTS = [[[-445, 45], [-438, 49.5], [-430, 52], [-424, 51]], [[-424, -30], [-418, -28], [-411, -29]], [[-420, 6], [-415, 8], [-411, 13]]];
const HEDGES = [[[-399, 40], [-397.5, 50], [-399, 61]], [[-409, 3], [-405, 10], [-406, 17]]];

export const lake = {
  clear: [[[-433, 19], [-427, 19], [-427, 25], [-433, 25]], RING, ...CRESCENTS.map((l) => l.map(([x, z]) => [x, z - 2.4]).concat(l.map(([x, z]) => [x, z + 2.4]).reverse()))],
  data(T) {
    const w = T.D.w.find((q) => q.ix === 1), ring = w.o[0], at = (x, z) => ring.findIndex((q) => q[0] === x && q[1] === z);
    const west = at(-361.9, 54.8), south = at(-368.7, 102.9), a = at(-315.1, 159.7), b = at(-249.6, 147);
    T.water(1, {
      o: [[...ring.slice(0, west + 1), [-357.5, 58.5], [-357.5, 76], [-359.5, 88], [-363, 99], ...ring.slice(south, a + 1), ...BAY, ...ring.slice(b)]],
      i: [ISLAND, ...ISLETS, w.i[2].map(([x, z]) => [x > -294 && z < -3 ? x + 5 : x, z])],
    });
    T.green(8, { p: ISLAND }); T.green(7, { p: ISLETS[0] }); T.addGreen({ k: 'scrub', p: ISLETS[1] });
    for (const i of [6, 7, 8]) T.path(i, { bare: true }); // the rings round the planters are joints of the terrace
    T.addPath({ p: [[-342, -88], [-342, -40]], w: 5.5, col: '#c2beb4' }); T.addPath({ p: [[-321, 199], [-314, 190], [-308.4, 181]], w: 2.6, col: '#c2bdb2' });
    for (const key of ['lakeSteps', 'northPier', 'southBoardwalk', 'pavilion@-268,45']) T.drop(key);
  },
  ground: [
    { p: WEST_BANK, fill: '#566f42', tex: 'grass' }, { p: SOUTH_BANK, fill: '#566f42', tex: 'grass' }, { p: GARDEN, fill: '#5c7446', tex: 'grass' },
    { at: 'road', p: TERRACE, fill: flat, tex: 'pave', edge: ['#e2dfd6', 0.5], hard: true },
    { at: 'road', draw(g, P) { // joints in rings round the middle planter
      g.beginPath(); P.tracePoly(g, TERRACE); g.clip(); g.lineWidth = 1.2;
      for (let r = 6; r < 32; r += 2.6) { g.strokeStyle = (r / 2.6 | 0) % 2 ? '#dedbd2' : '#aca79b'; g.beginPath(); g.arc(-375.5, 76.5, r, 0, Math.PI * 2); g.stroke(); }
    } },
    { at: 'road', line: [[-210.5, 50], [-206, 53], [-201, 57]], w: 6, fill: '#c2bdb2', hard: true }, // the lake path widens here
    { p: RING, fill: flat, tex: 'pave', edge: ['#e2dfd6', 0.4], hard: true }, { draw(g, P) { P.fillPoly(g, P.circlePoly(...ROUND_BED, 40), '#5c7446'); } },
    ...CRESCENTS.map((line) => ({ line, w: 4.4, fill: flat, tex: 'pave', edge: ['#e2dfd6', 0.4], hard: true })),
    { at: 'road', draw(g, P) { P.fillPoly(g, P.circlePoly(-435, 29.5, 12.2, 40), '#8a705a'); } },
    ...BENCHES.map(([[ax, az], [bx, bz]]) => { const l = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / l * 4.4, nz = (bx - ax) / l * 4.4; return { p: [[ax - nx, az - nz], [bx - nx, bz - nz], [bx + nx, bz + nz], [ax + nx, az + nz]], fill: '#8e8d72', tex: 'grass', hard: true }; }),
  ],
  build(K) {
    const ringWall = (x, z, r) => { K.addCyl('stoneWarm', x, 0, z, r, 0.45, 28); K.addPrism('garden', K.circlePoly(x, z, r - 0.4, 28), 0.4, 0.5); };
    for (const [x, z, r] of PLANTERS) ringWall(x, z, r);
    for (const [p, q] of BENCHES) {
      const L = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / L, uz = (q[1] - p[1]) / L, a = Math.atan2(uz, ux);
      for (const v of [-3.6, -1.2, 1.2, 3.6]) K.addBox('stoneWarm', (p[0] + q[0]) / 2 - uz * v, 0, (p[1] + q[1]) / 2 + ux * v, L, 0.5, 0.44, a, 'deck');
    }
    // Viewing deck on the north shore: a thick pale slab above a recessed dark base, stairs on the gangway (s15). Height estimated.
    const y = 2.2, slab = (p, y0) => { K.addPrism('stone', p, y0 - 0.55, y0, 'deck'); K.addCap('stone', p, y0 - 0.55, true); K.walk(p, y0); };
    slab(DECK, y); K.addPrism('granite', K.insetPoly(DECK, 1.3), -1.2, y - 0.55);
    const rail = (pts, h = (() => y)) => {
      const cum = K.cumLen(pts), n = Math.max(1, Math.round(cum.at(-1) / 1.6)), at = (k) => { const q = K.sampleAt(pts, cum, cum.at(-1) * k / n); return [q.x, h(q.x, q.z), q.z]; };
      for (let k = 0; k <= n; k++) { const a = at(k); K.addBox('metal', ...a, 0.07, 0.07, 1.05, 0); if (k < n) { const b = at(k + 1); for (const t of [1.02, 0.7, 0.38]) K.addBeam('metal', [a[0], a[1] + t, a[2]], [b[0], b[1] + t, b[2]], t > 1 ? 0.08 : 0.045); K.recWall(a[0], a[2], b[0], b[2], 0, y + 1); } }
    };
    rail([[-344.6, -33.8], [-347.3, -33.8], [-347.3, -17.7], [-337.2, -17.7], [-337.2, -33.8], [-338.9, -33.8]]);
    const [z0, z1] = [-46, -34], n = 13, up = (z) => y * K.clamp((z - z0) / (z1 - z0), 0, 1), stairs = [[-344.5, z0], [-339, z0], [-339, z1], [-344.5, z1]];
    for (let k = 0; k < n; k++) K.addBox('stoneWarm', -341.75, 0, z0 + (k + 0.5) * (z1 - z0) / n, 5.5, (z1 - z0) / n, y * (k + 1) / (n + 1), 0, 'deck');
    K.walk(stairs, (x, z) => Math.max(0.01, up(z))); // a deck, not steps on the ground: its upper half stands over the lake
    for (const x of [-344.4, -339.1]) rail([[x, z0 + 0.3], [x, z1]], (_, z) => up(z));
    const stones = K.rnd('deck stones'); for (let k = 0; k < 9; k++) K.addCyl('granite', -335.4 + stones() * 1.6, -0.3, -33 + k * 1.7, 0.5 + stones() * 0.5, 0.7 + stones() * 0.6, 7, 0.3);
    // Timber walks with a heavy rail on both sides (s47)
    timberDeck(K, BAY_WALK, 1.8, 0.5, { bay: 1.5, cross: false }); timberDeck(K, PIER, 2, 0.5, { bay: 1.5, cross: false });
    // low hedge on the lake side of the west garden
    const lime = hedge(K, 'lime'); for (const h of HEDGES) K.addPrism(lime, K.offsetLine(h, 0.5).concat(K.offsetLine(h, -0.5).reverse()), 0, 0.6);
  },
  plant(G) {
    G.area('mirror lake', (A) => {
      for (const [x, z] of PLANTERS) { A.put('cherry', x, z, 0.62); for (let k = 0; k < 3; k++) A.put('shrub', x + Math.cos(k * 2.1) * 2, z + Math.sin(k * 2.1) * 2, 0.45); }
      for (const p of ISLETS) A.fill(p, 4, [['shrub', 3], ['willow', 2], ['camphor', 1]], { s: 0.6 });
      A.fill(ISLAND, 3.6, [['shrub', 3], ['willow', 1], ['camphor', 1]], { s: 0.55 });
      A.fill(SOUTH_BANK, 4.6, [['camphor', 3], ['willow', 2], ['cherry', 1], ['shrub', 2]], { s: 0.72 }); A.fill(WEST_BANK, 5, [['camphor', 3], ['willow', 1], ['cherry', 2], ['shrub', 2]], { s: 0.7 });
      A.fill(GARDEN, 5.6, [['camphor', 3], ['cherry', 2], ['maple', 1], ['shrub', 3]], { s: 0.72 });
      A.fill(MEADOW, 7, [['camphor', 4], ['cherry', 2], ['maple', 1], ['shrub', 2]], { s: 0.78 });
      A.put('shrub', -435, 29.5, 0.7); A.put('camphor', ROUND_BED[0], ROUND_BED[1], 0.7); for (let k = 0; k < 6; k++) A.put('shrub', ROUND_BED[0] + Math.cos(k * 1.05) * 5.4, ROUND_BED[1] + Math.sin(k * 1.05) * 5.4, 0.5);
    });
  },
};
