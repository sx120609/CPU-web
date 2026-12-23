// 镜湖: the paved west terrace, the south bay with its narrow walk, the south island and the grey north pier.
// Read off satellite imagery (December 2026); planter, bench and rail heights are estimates.

const TERRACE = [[-390, 55], [-379, 56], [-364, 58.5], [-357.5, 58.5], [-357.5, 76], [-359, 86], [-363, 99], [-366, 94], [-373, 91], [-374, 97], [-383, 101], [-391, 96], [-392, 87], [-387, 80], [-391, 71], [-395, 62]];
const PLANTERS = [[-383, 63.5, 4], [-375.5, 76.5, 4], [-380.5, 92.5, 5.5]];
const ISLAND = [[-263, 70], [-254, 70], [-254, 92], [-256, 101], [-258, 104], [-260, 107], [-264, 106], [-265, 97], [-263.5, 88]];
const BAY = [[-309, 174], [-306, 181], [-296, 183], [-283, 183], [-275, 180], [-273, 175]];
const BAY_WALK = [[-308.4, 180.6], [-306.4, 178.6], [-298.6, 172], [-291, 169], [-285.7, 170.3], [-278.6, 174], [-273, 175.4], [-271, 176]];
const PIER = [[-256, 164.6], [-268.5, 156.5]], DECK = [[-347.5, -34], [-337, -34], [-337, -17.5], [-347.5, -17.5]], GANGWAY = [[-344.5, -40.5], [-339, -40.5], [-339, -34], [-344.5, -34]];
const GARDEN = [[-476, 48], [-440, 50], [-432, 70], [-416, 62], [-398, 60], [-396, 74], [-394, 100], [-388, 108], [-410, 108], [-428, 72], [-452, 60], [-470, 60]];
const SOUTH_BANK = [[-385, 104], [-370, 101], [-370, 118], [-362, 131], [-345, 139], [-345, 146], [-368, 141], [-380, 128]], WEST_BANK = [[-398, 14], [-378, 36], [-364, 56], [-378, 53], [-392, 44], [-404, 26]];
const MEADOW = [[-478, -36], [-455, -52], [-428, -44], [-405, -38], [-385, -46], [-362, -44], [-372, -26], [-395, -6], [-399, 8], [-404, 20], [-420, 14], [-445, 12], [-470, 14], [-484, 0]];
const BENCHES = [[[-341, 161], [-331.5, 172]], [[-329, 182], [-319, 193]], [[-309, 195], [-292, 200.5]]];
const flat = '#c9c6bd';

export const lake = {
  data(T) {
    const w = T.D.w.find((q) => q.ix === 1), ring = w.o[0], at = (x, z) => ring.findIndex((q) => q[0] === x && q[1] === z);
    const west = at(-361.9, 54.8), south = at(-368.7, 102.9), a = at(-315.1, 159.7), b = at(-249.6, 147);
    T.water(1, {
      o: [[...ring.slice(0, west + 1), [-357.5, 58.5], [-357.5, 76], [-359.5, 88], [-363, 99], ...ring.slice(south, a + 1), ...BAY, ...ring.slice(b)]],
      i: [ISLAND, ...w.i.slice(1)],
    });
    T.green(8, { p: ISLAND });
    for (const i of [6, 7, 8]) T.path(i, { bare: true }); // the rings round the planters are joints of the terrace
    T.addPath({ p: [[-342, -88], [-342, -40]], w: 5.5, col: '#c2beb4' }); T.addPath({ p: [[-321, 199], [-314, 190], [-308.4, 181]], w: 2.6, col: '#c2bdb2' });
    for (const key of ['lakeSteps', 'northPier', 'southBoardwalk']) T.drop(key);
  },
  ground: [
    { p: WEST_BANK, fill: '#566f42', tex: 'grass' }, { p: SOUTH_BANK, fill: '#566f42', tex: 'grass' }, { p: GARDEN, fill: '#5c7446', tex: 'grass' },
    { at: 'road', p: TERRACE, fill: flat, tex: 'pave', edge: ['#e2dfd6', 0.5], hard: true },
    { at: 'road', draw(g, P) { // joints in rings round the middle planter
      g.beginPath(); P.tracePoly(g, TERRACE); g.clip(); g.lineWidth = 1.2;
      for (let r = 6; r < 32; r += 2.6) { g.strokeStyle = (r / 2.6 | 0) % 2 ? '#dedbd2' : '#aca79b'; g.beginPath(); g.arc(-375.5, 76.5, r, 0, Math.PI * 2); g.stroke(); }
    } },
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
    // Grey decks over the water: slab, posts down to the bed and a light rail.
    const slab = (p) => { K.addPrism('concrete', p, 0.24, 0.5); K.addCap('concrete', p, 0.24, true); K.walk(p, 0.5); };
    const rail = (pts) => {
      for (const y of [0.95, 1.4]) K.addRibbon('metal', pts, 0.07, y, y + 0.07);
      const cum = K.cumLen(pts), n = Math.max(1, Math.round(cum.at(-1) / 2)); for (let k = 0; k <= n; k++) { const q = K.sampleAt(pts, cum, cum.at(-1) * k / n); K.addBox('metal', q.x, 0.5, q.z, 0.08, 0.08, 0.95); }
    };
    slab(DECK); slab(GANGWAY);
    rail([[-344.4, -39], [-344.4, -33.9], [-347.3, -33.9], [-347.3, -17.7], [-337.2, -17.7], [-337.2, -33.9], [-339.1, -33.9], [-339.1, -39]]);
    for (const x of [-346.8, -342.2, -337.7]) for (const z of [-33, -25.5, -18.3]) K.addCyl('concrete', x, -1.2, z, 0.2, 1.45, 8);
    for (const [line, w] of [[BAY_WALK, 1.6], [PIER, 1.8]]) {
      slab(K.offsetLine(line, w / 2).concat(K.offsetLine(line, -w / 2).reverse()));
      const cum = K.cumLen(line); for (let d = 1.5; d < cum.at(-1); d += 4) { const q = K.sampleAt(line, cum, d); K.addCyl('concrete', q.x, -1.2, q.z, 0.14, 1.4, 7); }
      for (const s of line === PIER ? [-1, 1] : [1]) rail(K.offsetLine(line, s * (w / 2 - 0.08)));
    }
  },
  plant(G) {
    G.area('mirror lake', (A) => {
      for (const [x, z] of PLANTERS) { A.put('cherry', x, z, 0.62); for (let k = 0; k < 3; k++) A.put('shrub', x + Math.cos(k * 2.1) * 2, z + Math.sin(k * 2.1) * 2, 0.45); }
      A.fill(ISLAND, 3.6, [['shrub', 3], ['willow', 1], ['camphor', 1]], { s: 0.55 });
      A.fill(SOUTH_BANK, 4.6, [['camphor', 3], ['willow', 2], ['cherry', 1], ['shrub', 2]], { s: 0.72 }); A.fill(WEST_BANK, 5, [['camphor', 3], ['willow', 1], ['cherry', 2], ['shrub', 2]], { s: 0.7 });
      A.fill(GARDEN, 5.6, [['camphor', 3], ['cherry', 2], ['maple', 1], ['shrub', 3]], { s: 0.72 });
      A.fill(MEADOW, 7, [['camphor', 4], ['cherry', 2], ['maple', 1], ['shrub', 2]], { s: 0.78 });
      A.put('shrub', -435, 29.5, 0.7);
    });
  },
};
