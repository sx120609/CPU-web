// Corrections: the northern third: north gate, phase-five site, 学院实验楼, its ponds, botanical garden.
// See index.js for what a zone may export (data, layout, ground, build, clear, clearCity, plant).

// East pond of 学院实验楼: dark open water with a timber deck on its south shore. The white footbridge off the deck runs on
// to (5.4, -640.5); it is only a paved approach for as long as the end of 博思路 (r[64]) still crosses its line.
const EAST_POND = [[-6, -686], [2, -688], [18, -687.5], [23, -682], [25.5, -672], [26, -662], [21, -655], [14, -651], [0, -655], [-6, -657], [-9, -662], [-9, -676]];
const EAST_DECK = [[-1, -656], [8, -655.5], [16, -652], [12, -649], [1, -649]];
const EAST_APPROACH = [[7.7, -649], [7.3, -647.2]];
const EAST_BANK = [[-9.6, -683], [-6, -688], [2, -690], [18, -689.5], [24.6, -683], [27.2, -672], [27.5, -661.5], [22, -654], [14, -649.6], [0, -653.6], [-7, -655.6], [-10.6, -661.6], [-10.6, -676]];

// Weathered decking, boards 25 cm wide. Caps are mapped at 8 m to the tile.
function greyBoards(K) {
  const c = K.mkCanvas(256, 512), g = c.getContext('2d'), rn = K.rnd('boards');
  for (let i = 0; i < 32; i++) {
    const v = 112 + rn() * 26; g.fillStyle = `rgb(${v + 8 | 0},${v | 0},${v - 11 | 0})`; g.fillRect(0, i * 16, 256, 16);
    g.fillStyle = 'rgba(30,26,22,.55)'; g.fillRect(0, i * 16, 256, 1.6); g.fillRect(rn() * 256, i * 16, 1.5, 16);
  }
  return K.mat('deck:grey', '#ffffff', { map: K.canvasTex(c), roughness: 0.9 });
}

export default {
  id: 'north',
  data(T) {
    T.addWater({ n: '', o: [T.chaikin(EAST_POND, 2)], lotus: false });
  },
  ground: [
    { at: 'lawn', p: EAST_BANK, fill: '#a39d84', tex: 'pebble' },
    { p: EAST_DECK, fill: '#8d8478', hard: true },
    { line: EAST_APPROACH, w: 2, fill: '#c9c8c0', hard: true },
  ],
  build(K) {
    K.addPrism(greyBoards(K), EAST_DECK, -0.6, 0.42); K.walk(EAST_DECK, 0.44);
  },
  plant(G) {
    G.area('east pond', (A) => A.row([[-8.5, -658], [-11, -664], [-11.4, -676], [-9, -685], [-3, -690.5]], 4.5, 'shrub', { s: 0.6 }));
  },
};
