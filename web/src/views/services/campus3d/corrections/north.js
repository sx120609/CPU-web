// Corrections: the northern third: 明湖, 学院实验楼 with its plaza, ponds and meadow, the lake path, phase-five site,
// north gate, north-west corner, botanical garden.
// See index.js for what a zone may export (data, layout, ground, build, clear, clearCity, plant).
// Outlines were read off the 2026-12 satellite tiles (about +-1.5 m, +-3 m around 学院实验楼); heights are estimates.
import { xueyuanShape, raiseXueyuan, xueyuanBoxes, plazaRing, plazaIslands, buildPlaza } from './xueyuan.js';
import { smoothLine, siteData, siteGround, siteClear, buildSites, plantSites } from './northSites.js';
import { WEST_POND, EAST_DECK, groundsData, groundsGround, groundsClear, paintGrounds, buildGrounds, placeBikes, plantGrounds } from './northGrounds.js';
import { gardenData, gardenGround, gardenClear, buildGarden, plantGarden } from './northGarden.js';
import { researchClear } from './research.js';
import * as THREE from 'three';

// ---- 明湖 ----
const LAKE = [[26, -466], [25, -455], [20, -444], [6, -430], [-9, -417], [-22, -405], [-32, -392], [-46, -384], [-64, -380], [-105, -379], [-120, -368], [-130, -352], [-133, -338], [-131, -310], [-132, -285], [-137, -265], [-140, -262], [-147, -247], [-160, -240], [-180, -237], [-200, -232], [-213, -223], [-216, -212], [-217, -199], [-214, -186], [-201, -173], [-190, -163], [-170, -160], [-149, -155], [-132, -149], [-116, -144], [-98, -145], [-77, -140.5], [-60, -144], [-44, -157], [-26, -176], [-18, -191], [-15, -214], [-19, -230], [-29, -245], [-41, -261], [-45, -283], [-49.8, -299.4], [-22.8, -347], [24.3, -374.3], [34.9, -385.7], [49.8, -405.6], [51.1, -420.1], [41.4, -447], [37.3, -483.3], [51.3, -524], [64.3, -534.1], [85, -541.2], [124.7, -558.4], [134.5, -567.7], [158.6, -578.2], [202.9, -602.5], [244, -642.1], [231.8, -635.1], [201.9, -614.1], [162, -590], [130, -573], [115, -563], [100, -555], [80, -548], [65, -545], [50, -541], [40, -536], [33, -520], [26, -500]];
const ISLAND = [[-65, -374], [-60, -368], [-65, -352], [-72, -338], [-80, -326], [-87, -316], [-86, -300], [-83, -293], [-74, -283], [-72, -270], [-78, -256], [-85, -248], [-95, -243], [-97, -230], [-95, -211], [-98, -206], [-101, -188], [-114, -183], [-139, -172], [-150, -176], [-158, -168], [-173, -172], [-172, -180], [-190, -186], [-201, -193], [-209, -206], [-207, -222], [-180, -230], [-154, -234], [-142, -240], [-133, -250], [-129, -268], [-125, -285], [-124, -310], [-126, -338], [-124, -350], [-114, -367], [-100, -376]];
const LANDING = [[-175, -180], [-172, -170.5], [-157, -168.5], [-153, -177]];
// The lake path in three strips; the end of 博思路 used to be drawn along the same line.
const LAKE_PATH = [[-131, -391], [-120, -390], [-100, -393], [-80, -398], [-60, -404], [-40, -412], [-20, -425], [-10, -435], [0, -445], [8, -456], [12, -467], [14, -480], [17, -495], [21, -515], [25, -535], [28, -547], [33, -553], [45, -564], [58, -575], [66, -584], [75, -590], [84, -594], [93, -595], [110, -597], [125, -600], [133, -605], [140, -613], [150, -615], [160, -618], [172, -627], [182, -635], [192, -638], [203, -640], [210, -643], [215, -650], [222, -653], [226.4, -657.4], [228.4, -661]];

// Offsets from the centre line: white kerbs, a pale walk, a dark line and the light blue track known from the photographs.
const PATH_STRIPS = [[-2.5, -2.3, '#dcddd9'], [-2.3, -1.3, '#c4c7ca'], [-1.3, -0.75, '#5a6a88'], [-0.75, 2.3, '#9ab3d6'], [2.3, 2.5, '#dcddd9']];
// Crisp surface over the painted path: one strip of quads, the stripes come from a small texture.
function lakePath(K) {
  const c = K.mkCanvas(256, 8), g = c.getContext('2d'); for (const [a, b, fill] of PATH_STRIPS) { g.fillStyle = fill; g.fillRect((a + 2.5) * 51.2, 0, (b - a) * 51.2 + 1, 8); }
  const line = smoothLine(LAKE_PATH), l = K.offsetLine(line, -2.5), r = K.offsetLine(line, 2.5), p = [], u = [], v = (q, s) => { p.push(q[0], 0.04, q[1]); u.push(s / 0.12, 0); };
  for (let i = 0; i < line.length - 1; i++) { v(l[i], 0.004); v(r[i + 1], 0.996); v(r[i], 0.996); v(l[i], 0.004); v(l[i + 1], 0.004); v(r[i + 1], 0.996); }
  const G = new K.THREE.BufferGeometry(); G.setAttribute('position', new K.THREE.Float32BufferAttribute(p, 3)); G.setAttribute('uv', new K.THREE.Float32BufferAttribute(u, 2));
  K.addGeo(K.mat('paint:lakePath', '#ffffff', { map: K.canvasTex(c), roughness: 0.92, side: K.THREE.DoubleSide }), G);
}

// ---- meadow and ponds east and west of 学院实验楼 ----
// East pond: dark open water with a timber deck on its south shore and a white footway to the trodden path.
const EAST_POND = [[-6, -686], [2, -688], [18, -687.5], [23, -682], [25.5, -672], [26, -662], [21, -655], [14, -651], [0, -655], [-6, -657], [-9, -662], [-9, -676]];
const BOSI_END = [[-144.7, -354.4], [-138, -368.1], [-129.8, -382.6], [-126.5, -388.4]];
const LAB_WALK = [[-14, -712], [-15.4, -699], [-20, -688], [-36, -659], [-43.5, -643]]; // the paved strip to 药苑路, for the walkers
const GROVE_S = [[-50, -440], [-46, -455], [-35, -462], [-25, -467], [-15, -462], [-13, -450], [-15, -437], [-25, -428], [-45, -425], [-52, -432]];
const ROAD_BELT = [[-6, -711], [57, -711], [110, -702], [137, -696], [175, -683.5], [215, -668], [240, -655.5], [225, -650], [200, -662], [150, -685], [110, -697], [60, -703], [10, -705]];
const STREAM_BELT = [[88, -604], [128, -606], [146, -620], [172, -632], [200, -646], [215, -648], [236, -642], [204, -617], [163, -592.5], [131, -575.5], [100, -557.5], [80, -551], [62, -548], [44, -541], [36, -548], [58, -568], [78, -586]];

// ---- west court of 学院实验楼 ----
const COURT_W = [[-219, -649], [-190, -649], [-190, -634], [-219, -634]];

// Weathered decking, boards 25 cm wide. Caps are mapped at 8 m to the tile.
function greyBoards(K) {
  const c = K.mkCanvas(256, 512), g = c.getContext('2d'), rn = K.rnd('boards');
  for (let i = 0; i < 32; i++) {
    const v = 100 + rn() * 24; g.fillStyle = `rgb(${v + 10 | 0},${v | 0},${v - 10 | 0})`; g.fillRect(0, i * 16, 256, 16);
    g.fillStyle = 'rgba(30,26,22,.55)'; g.fillRect(0, i * 16, 256, 1.6); g.fillRect(rn() * 256, i * 16, 1.5, 16);
  }
  return K.mat('deck:grey', '#ffffff', { map: K.canvasTex(c), roughness: 0.9 });
}
const S = { THREE };
let geo = null;                                                                     // plan helpers, handed over by data()
const paintLine = (g, P, line, w, fill) => { P.traceLine(g, line); g.strokeStyle = fill; g.lineWidth = w; g.stroke(); };

export default {
  id: 'north',
  data(T) {
    geo = T; S.offsetLine = T.offsetLine;
    // 明湖 reaches further west; the wood in its middle is one long island. The stream at the north end stays.
    T.water(0, { o: [LAKE], i: [ISLAND] });
    for (const k of ['bankWalk', 'bluePath', 'pavilion@-38,-297', 'pavilion@-124,-274']) T.drop(k);
    T.addWater({ n: '', o: [T.chaikin(EAST_POND, 2)], lotus: false });
    T.addWater({ n: '', o: [T.chaikin(WEST_POND, 1)], lotus: false });
    // 博思路 ends at the south-west corner of the meadow; from there on the lake path takes its line.
    T.road(64, { p: T.D.r.find((r) => r.ix === 64).p.slice(0, 13), col: '#aeaaa0', plain: true, butt: 'end' }); T.road(154, null);
    T.addPath({ p: BOSI_END, w: 3, col: '#cfcbc0' });
    T.road(155, { p: [[-287.8, -472.5], [-247.2, -533.1], [-235.4, -553.2], [-227.8, -570.2], [-222.5, -586.8], [-219.6, -588.8], [-138, -589.4]], col: '#c3c0b7', w: 5, plain: 1 });
    T.addRoad({ p: [[-222, -686], [-221, -668], [-219, -648], [-218, -625], [-218, -591]], col: '#cfcdc5', w: 7, plain: 1 });
    T.addPath({ p: smoothLine(LAKE_PATH), w: 4.7, bare: 1, noFoot: 1 });
    T.addPath({ p: LAB_WALK, w: 4, bare: 1 });
    // Ways across the plaza for the walkers; the paving itself is built below.
    for (const p of [[[-52, -641], [-54, -620], [-60, -600], [-58, -570], [-70, -545], [-60, -528], [-66, -508], [-52, -484], [-30, -474], [-14, -455], [-8, -441]], [[-101, -520], [-104, -500], [-102, -480], [-90, -464], [-60, -470], [-52, -484]], [[-95, -631], [-75, -610], [-62, -590]]]) T.addPath({ p: smoothLine(p), w: 3, bare: 1 });
    for (const i of [4, 5, 6]) T.green(i, { k: 'meadow' });
    groundsData(T); siteData(T); gardenData(T);
    T.building('学院实验楼', { p: xueyuanShape(S).outline, viewFrom: [-46, -604], viewTarget: [-110, -590] });
  },
  layout(T) {
    T.plazas({ xueyuan: plazaRing(T), xyLawns: [] });
    T.xueyuan({ labs: [], pods: [xueyuanShape(S).outline], glass: xueyuanBoxes, raise: raiseXueyuan });
  },
  ground: [
    ...siteGround, ...gardenGround, ...groundsGround,
    { p: COURT_W, fill: '#b9b6ac', tex: 'pave', hard: true },
    { at: 'paving', draw(g, P) {
      const line = smoothLine(LAKE_PATH), at = (o) => P.offsetLine(line, o);
      paintLine(g, P, line, 5.5, '#b9b7ad'); for (const [a, b, fill] of PATH_STRIPS) paintLine(g, P, at((a + b) / 2), b - a, fill);
    } },
    { at: 'road', draw(g, P) {
      paintGrounds(g, P, geo);
      // planted strips between the plaza and the pods, then the paving with its islands
      const out = P.offsetLine(xueyuanShape(S).east, -3.6); P.traceLine(g, out); g.strokeStyle = '#6f9350'; g.lineWidth = 5.4; g.stroke(); g.strokeStyle = P.grass; g.stroke();
      P.fillPoly(g, plazaRing(geo), '#cfcdc7'); g.strokeStyle = '#ece9e1'; g.lineWidth = 0.6; g.stroke();
      for (const p of Object.values(plazaIslands(geo))) { P.fillPoly(g, p, '#75994f'); g.fillStyle = P.grass; g.fill(); }
    } },
    { at: 'top', p: [[-128, -579], [-119, -579], [-99, -580], [-99, -568], [-133, -568]], fill: '#a9a69c' },
  ],
  build(K) {
    K.addPrism(greyBoards(K), EAST_DECK, -0.6, 0.42); K.walk(EAST_DECK, 0.44);
    K.addPrism('stoneWarm', LANDING, -0.8, 0.45); K.addPrism('stoneWarm', K.rectPoly(-33, -284, 8, 4, 1.25), 0, 0.4);
    buildPlaza(K); buildGrounds(K); buildSites(K); buildGarden(K);
    { const { runs } = xueyuanShape(K); placeBikes(K, [runs[0][1], runs[2][1], runs[4][1]]); }
    lakePath(K);
  },
  clear: [...researchClear, ...siteClear, ...gardenClear, ...groundsClear, LAKE, ISLAND, [[16.5, -712.1], [99.5, -703.4], [146.4, -692.1], [194.4, -673.4], [234.6, -653.7], [214.5, -629.7], [155.1, -591.5], [108.2, -572.7], [64, -564.3], [33.4, -538], [15.9, -475.8], [7.6, -462.6], [4.5, -453.8], [-36, -423.9], [-70.2, -407.4], [-93.3, -399.1], [-127.1, -392.2], [-140, -470], [-60, -475]],
    [[-228, -690], [-172, -688], [-118, -692], [-40, -712], [-30, -640], [-190, -640], [-228, -640]]],
  plant(G) {
    plantSites(G); plantGarden(G); plantGrounds(G);
    const WOOD = [['camphor', 6], ['maple', 1.2], ['cedar', 1], ['cherry', 1], ['willow', 1.2], ['shrub', 1.2]];
    G.area('lake island', (A) => { A.fill(ISLAND, 6.6, WOOD, { s: 0.95 }); A.row(A.insetPoly(ISLAND, 2.2).concat([A.insetPoly(ISLAND, 2.2)[0]]), 7, ['willow', 'shrub', 'willow', 'maple'], { s: 0.85 }); });
    G.area('lake west bank', (A) => A.fill([[-134, -352], [-137, -338], [-135, -310], [-136, -285], [-141, -266], [-151, -250], [-162, -244], [-182, -241], [-203, -236], [-217, -226], [-220, -212], [-221, -198], [-217, -184], [-203, -170], [-226, -196], [-231, -212], [-228, -232], [-212, -250], [-186, -254], [-164, -248], [-153, -258], [-145, -280], [-142, -310], [-144, -342], [-138, -362], [-126, -376]], 5.5, [['camphor', 3], ['willow', 3], ['maple', 1], ['shrub', 3]], { s: 0.8 }));
    G.area('lake south bank', (A) => A.fill([[-201, -169], [-188, -159], [-168, -156], [-147, -151], [-130, -145], [-114, -140], [-98, -141], [-77, -136.5], [-62, -139], [-68, -132], [-80, -127], [-154, -133], [-188, -156]], 5, [['willow', 3], ['camphor', 2], ['shrub', 4], ['cherry', 1]], { s: 0.75 }));
    G.area('lake east bank', (A) => A.fill([[-15, -190], [-11, -214], [-15, -231], [-26, -248], [-38, -264], [-41, -284], [-30, -276], [-18, -250], [-6, -228], [-6, -200], [-22, -166], [-40, -151], [-24, -174]], 6, [['willow', 3], ['camphor', 2], ['shrub', 2]], { s: 0.8 }));
    G.area('meadow road belt', (A) => A.fill(ROAD_BELT, 7, [['camphor', 5], ['cherry', 1], ['maple', 1]]));
    G.area('meadow stream belt', (A) => A.fill(STREAM_BELT, 6.4, [['camphor', 4], ['willow', 2], ['maple', 1.4], ['metasequoia', 1], ['shrub', 2]], { s: 0.9 }));
    G.area('lake path bank', (A) => { A.fill([[24, -466], [21, -443], [4, -426], [-22, -402], [-34, -388], [-64, -376.5], [-108, -375.5], [-118, -385], [-98, -389], [-62, -399.5], [-38, -408], [-16, -422], [4, -442], [16, -462]].map(([x, z]) => [x, z]), 6, [['willow', 2], ['maple', 1], ['shrub', 4], ['camphor', 1]], { s: 0.7 }); });
    G.area('meadow grove', (A) => { A.fill(GROVE_S, 5.6, [['maple', 2], ['camphor', 3], ['cherry', 1]], { s: 0.75 }); for (const [x, z] of [[125, -670], [155, -662], [100, -642], [145, -630]]) A.put('shrub', x, z, 1.1); });
    G.area('young trees by the meadow', (A) => A.grid([[-133, -446], [-108, -448], [-102, -430], [-104, -398], [-124, -396]], 5, 5, 'shrub', { s: 0.75, ang: 0.25 }));
    G.area('plaza', (A) => {
      const isl = plazaIslands(A); for (const [k, n] of [['grove', 15], ['bed', 7]]) for (let i = 0, t = 0; i < n && t < 200; t++) { const bb = A.pBox(isl[k]), x = bb[0] + A.rnd() * (bb[2] - bb[0]), z = bb[1] + A.rnd() * (bb[3] - bb[1]); if (A.pip(x, z, A.insetPoly(isl[k], 2.4))) { A.put(k === 'bed' || i % 3 === 2 ? 'shrub' : i % 3 ? 'maple' : 'camphor', x, z, k === 'bed' ? 0.8 : 0.72); i++; } }
      for (const [x, z] of [[-64, -613], [-61, -622], [-65, -609]]) A.put('shrub', x, z, 0.7);
    });
    G.area('lab lawns', (A) => { A.grid([[-212, -626], [-190, -611], [-140, -597], [-212, -596]], 9, 9, 'shrub', { s: 0.6, ang: 0.3 }); });
  },
};
