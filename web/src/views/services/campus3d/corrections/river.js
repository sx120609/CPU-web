// The stream east of the labs: bank lines and the woods on both sides, from satellite imagery (December 2026).

const WEST = [[[236, -240], [242, -226], [230, -183], [221, -160], [204, -135], [187, -117], [174, -99], [144, -71], [126, -47], [106, -24], [97, -28], [129, -75], [173, -141], [202, -186]], [[80, 10], [62, 42], [40, 75], [20, 110], [4, 110], [28, 72], [46, 45], [66, 10]]];
const EAST = [[[258, -212], [256, -197], [241, -157], [230, -126], [214, -103], [193, -83], [162, -67], [149, -57], [135, -31], [118, -6], [144, 18], [165, -3], [203, -58], [228, -101], [260, -169], [278, -214]], [[112, 8], [98, 20], [87, 36], [54, 85], [40, 114], [66, 114], [98, 80], [144, 27]]];
const WOODS = [...WEST, ...EAST];
const MIX = [['camphor', 5], ['willow', 2], ['maple', 1], ['shrub', 2]];

export const river = {
  clear: WOODS,
  data(T) {
    const w = T.D.w.find((q) => q.ix === 5);
    // Both banks lie 5 m further east past 樱花苑; between there and the bridge only the west one does.
    T.water(5, { o: [w.o[0].map(([x, z], i) => [i >= 3 && i <= 6 || i >= 102 && i <= 108 ? x + 5 : x, z])] });
  },
  ground: WOODS.map((p) => ({ p, fill: '#4f6a3e', tex: 'grass' })),
  plant(G) {
    G.area('river woods', (A) => { for (const p of WOODS) A.fill(p, 5.6, MIX, { s: 0.92 }); });
    G.area('river belts', (A) => {
      const bank = [[62, 114], [48, 140], [36, 158], [10, 200], [-6, 230], [-28, 262], [-46, 292]], far = [[-6, 118], [-26, 150], [-52, 192], [-74, 230], [-92, 268], [-98, 298]];
      for (const line of [bank, far]) for (const [off, type] of [[-3.5, 'camphor'], [3.5, ['camphor', 'willow', 'shrub']]]) A.row(A.offsetLine(line, off), 7, type, { s: 0.8 });
      A.fill([[300, -430], [340, -430], [338, -385], [330, -368], [312, -372]], 7, MIX, { s: 0.8 });
    });
  },
};
