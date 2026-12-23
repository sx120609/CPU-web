// The stream east of the labs: bank lines and the woods on both sides, from satellite imagery (December 2026), the timber
// decks on its east bank and the ground at both ends of the stone bridge (r20, r32, s29, r38).
import { timberDeck, timberFloor, timberRail, lanternPillar, timberBench } from './timber.js';
import { boulder } from './shapes.js';

const WEST = [[[236, -240], [242, -226], [230, -183], [221, -160], [204, -135], [187, -117], [174, -99], [144, -71], [126, -47], [106, -24], [97, -28], [129, -75], [173, -141], [202, -186]], [[80, 10], [62, 42], [40, 75], [20, 110], [4, 110], [28, 72], [46, 45], [66, 10]]];
const EAST = [[[258, -212], [256, -197], [241, -157], [230, -126], [214, -103], [193, -83], [162, -67], [149, -57], [135, -31], [118, -6], [144, 18], [165, -3], [203, -58], [228, -101], [260, -169], [278, -214]], [[112, 8], [98, 20], [87, 36], [54, 85], [40, 114], [66, 114], [98, 80], [144, 27]]];
const WOODS = [...WEST, ...EAST];
const MIX = [['camphor', 5], ['willow', 2], ['maple', 1], ['shrub', 2]];

// ---- east bank: a deck along the water with four lantern pillars, a pergola platform and a round walled garden ----
const DECK = [[-46, 261.5], [-47.5, 264], [-51.5, 270], [-55, 277], [-58.5, 284], [-61.5, 292], [-62, 297]], PILLARS = [[-51.5, 266], [-55.5, 272], [-59, 277.5], [-62, 283.5]];
const PLATFORM = [[-43.5, 239.5], [-39, 235], [-33.4, 242], [-37, 246]], GARDEN_C = [-52, 291], GARDEN_PATH = [[-48, 292], [-42, 299]], LINK = [[-35.1, 244.1], [-37, 251], [-43.4, 262]];
const ZEBRAS = [[-25.5, 131], [-36, 149], [30, 171], [22, 185]];
// Still water inside the bend of the deck (r20). Both satellite pictures show its bed dry, 278 to 288 along z; the outline is read off that.
const POOL = [[-50.4, 272], [-53.6, 277.7], [-57, 284.7], [-59.6, 291.5], [-59.2, 293.4], [-57.4, 293.2], [-56.9, 290.4], [-55.4, 287.4], [-52.4, 286], [-49.2, 286.4], [-47.6, 284.8], [-48.2, 281.6], [-49.1, 278], [-49, 274.4]];
const ROCKS = [[-58.9, 294.3, 0.62], [-57.6, 294.4, 0.5], [-57.9, 293.7, 0.42], [-56.4, 293.4, 0.55], [-59.9, 294.9, 0.4]];
function buildBank(K) {
  const y = 0.45; timberDeck(K, DECK, 4.5, y, { rails: [], posts: 4 });
  const side = (d) => { const p = K.offsetLine(DECK, d), q = K.offsetLine(DECK, -d), w = (r) => r.reduce((s, v) => s + v[0] - v[1] * 0.5, 0); return w(p) < w(q) ? p : q; }; // the water lies to the west
  timberRail(K, side(2.1), y, { h: 1 });
  for (const [x, z] of PILLARS) { const n = [-0.87, -0.5]; lanternPillar(K, x + 0.3, z + 0.15, ...n); }
  for (const [x, z, a] of [[-50.3, 271.5, -1.05], [-53.6, 278.2, -1.1], [-57.2, 285.4, -1.15]]) timberBench(K, x + 0.9, z + 0.5, a, y);
  // platform with four white columns under a beam
  timberFloor(K, PLATFORM, y); timberRail(K, [PLATFORM[3], PLATFORM[0], PLATFORM[1], PLATFORM[2]], y, { h: 1 });
  const c = [[-42, 239.6], [-39.2, 236.8], [-36.6, 240], [-39.4, 242.2]]; for (const [x, z] of c) { K.addCyl('white', x, -1, z, 0.17, 5.2, K.low ? 8 : 12); }
  for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4]; K.addBeam('white', [a[0], 4.3, a[1]], [b[0], 4.3, b[1]], 0.26); }
  for (const [px, pz, r] of ROCKS) boulder(K, px, pz, r);
  // garden in a low round wall
  const [gx, gz] = GARDEN_C, n = K.low ? 16 : 28; K.addPrism('stoneWarm', K.circlePoly(gx, gz, 4, n), 0, 0.42); K.addPrism('garden', K.circlePoly(gx, gz, 3.6, n), 0.38, 0.48);
}
const HEADS = [[[-13, 142.5], [-31, 138.5], [-38, 149.5], [-25, 156.5]], [[12, 183], [17, 187], [31, 179.5], [24, 166], [15, 160.5]]]; // paved ground at both ends of the bridge
export const river = {
  clear: [...HEADS, [[-24, 141], [14, 159], [22, 186], [-20, 164]], ...WOODS, [[-44, 258], [-56, 280], [-64, 298], [-52, 300], [-44, 290], [-42, 270]], [[-46, 239], [-39, 232], [-30.5, 242], [-37, 249.5]]],
  data(T) {
    for (const i of [15, 130, 131]) T.road(i, { bare: true, noLamps: true }); // slabs run from kerb to kerb across the bridge
    const w = T.D.w.find((q) => q.ix === 5);
    // Both banks lie 5 m further east past 樱花苑; between there and the bridge only the west one does.
    T.addWater({ n: '', o: [POOL], i: [], lotus: false });
    T.water(5, { o: [w.o[0].map(([x, z], i) => [i >= 3 && i <= 6 || i >= 102 && i <= 108 ? x + 5 : x, z])] });
  },
  ground: [
    ...WOODS.map((p) => ({ p, fill: '#4f6a3e', tex: 'grass' })),
    { line: DECK, w: 6, fill: '#6b7a50', hard: true }, { p: PLATFORM, fill: '#6b7a50', hard: true },
    ...HEADS.map((p) => ({ p, fill: '#cfcabb', tex: 'pave', hard: true })),
    { line: GARDEN_PATH, w: 1.8, fill: '#c2bdb2', hard: true }, { line: LINK, w: 1.8, fill: '#c2bdb2', hard: true },
    { at: 'road', draw(g) { // zebra crossings at the four corners of the bridge
      const dirs = [[0.52, 0.85], [0.52, 0.85], [0.55, 0.835], [0.55, 0.835]];
      ZEBRAS.forEach(([x, z], i) => { const [ux, uz] = dirs[i].map((v, k) => (k ? v : -v)); g.save(); g.translate(x, z); g.rotate(Math.atan2(uz, ux)); g.fillStyle = 'rgba(246,245,240,.9)'; for (let v = -3.4; v <= 3.4; v += 0.95) g.fillRect(-2, v - 0.24, 4, 0.48); g.restore(); });
    } },
  ],
  build(K) {
    buildBank(K);
    for (const [x, z, yaw] of [[-25.8, 157.2, 2.6], [-16, 139.6, 2.6], [13, 185, 2.6], [23.4, 163.4, 2.6]]) K.lamp(x, z, yaw, { h: 7, double: true }); // beside the road, not on the deck
  },
  plant(G) {
    G.area('river woods', (A) => { for (const p of WOODS) A.fill(p, 5.6, MIX, { s: 0.92 }); });
    G.area('river belts', (A) => {
      const bank = [[62, 114], [48, 140], [36, 158], [10, 200], [-6, 230], [-28, 262], [-46, 292]], far = [[-6, 118], [-26, 150], [-52, 192], [-74, 230], [-92, 268], [-98, 298]];
      for (const line of [bank, far]) for (const [off, type] of [[-3.5, 'camphor'], [3.5, ['camphor', 'willow', 'shrub']]]) A.row(A.offsetLine(line, off), 7, type, { s: 0.8 });
      for (let k = 0; k < 7; k++) A.put(k % 3 ? 'shrub' : 'cherry', GARDEN_C[0] + Math.cos(k * 0.9) * 2.3, GARDEN_C[1] + Math.sin(k * 0.9) * 2.3, k % 3 ? 0.5 : 0.5);
      A.fill([[300, -430], [340, -430], [338, -385], [330, -368], [312, -372]], 7, MIX, { s: 0.8 });
    });
  },
};
