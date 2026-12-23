// 图书馆 and 药学博物馆: massing read off satellite imagery (December 2026), faces from site photos. Heights are estimates.
const FRAME = { x: -228.2, z: -50.1, dx: 0.849, dz: 0.528, nx: -0.528, nz: 0.849, ang: Math.atan2(0.528, 0.849) };
// a runs east along the front, d inwards from the line of the colonnades.
const at = (a, d) => [FRAME.x + FRAME.dx * a - FRAME.nx * d, FRAME.z + FRAME.dz * a - FRAME.nz * d];
const rect = (a0, a1, d0, d1) => [at(a0, d0), at(a1, d0), at(a1, d1), at(a0, d1)];
const ring = (...q) => q.map(([a, d]) => at(a, d));
export const LIBRARY = ring([0, 0], [44, 0], [44, 9], [74, 9], [74, 0], [110, 0], [110, 56], [86, 56], [86, 52], [17, 52], [17, 57], [-7, 57], [-7, 33], [17, 33], [17, 8.5], [0, 8.5]);
// Paving round the back, up to the car park.
export const BACK_YARD = ring([17, 57.4], [60, 60], [88, 56.4], [86, 52], [17, 52]);
export const GREEN_COURT = rect(0, 17, 8.5, 33);
export const LIBRARY_TREES = [[-213, -32], [-207, -26.5], [-201, -22], [-168, -1], [-161, 3.6], [-153, 7]];
export const MUSEUM = [[-248, -94], [-213, -74], [-222, -59], [-269, -63]];

// Pale podium slabs with 5 m joints, turned to the building. Caps are mapped at 8 m to the tile.
function slabs(K) {
  const c = K.mkCanvas(256, 256), g = c.getContext('2d'); g.fillStyle = '#e0dcc4'; g.fillRect(0, 0, 256, 256);
  const rn = K.mulberry(5); for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${rn() < 0.5 ? '120,112,88' : '255,252,238'},.10)`; g.fillRect(rn() * 256, rn() * 256, 3 + rn() * 14, 3 + rn() * 14); }
  g.fillStyle = 'rgba(112,104,80,.55)'; g.fillRect(0, 0, 256, 5); g.fillRect(0, 0, 5, 256);
  const t = K.canvasTex(c); t.repeat.set(1.6, 1.6); t.rotation = FRAME.ang; return t;
}
const frameStone = ({ MAT, baseAO, plainMat }) => { MAT.libFrame ||= baseAO(plainMat('#cbc6bd', { map: MAT.stoneWarm.map, roughness: 0.85 })); };

export function raiseLibrary(K, b) {
  const { addBox, addWalls, addCap, addPrism, addCyl, addDisc, addParapet, addSlopedPrism, addGeo, addSign, framedUpper, insetPoly, rectPoly, pip, clamp, mulberry, THREE, MAT, plainMat } = K;
  const { dx, dz, nx, nz } = FRAME, fang = FRAME.ang;
  const box = (key, a0, a1, d0, d1, y0, h, cap) => { const [x, z] = at((a0 + a1) / 2, (d0 + d1) / 2); addBox(key, x, y0, z, a1 - a0, d1 - d0, h, fang, cap); };
  frameStone(K);
  MAT.libTerrace ||= plainMat('#ffffff', { map: slabs(K), roughness: 0.92 });
  MAT.libSkylight ||= plainMat('#27364d', { roughness: 0.18, metalness: 0.35 });
  const podH = 9.6, top = 33.6, lintel = 1.6;
  // Podium wings: glass set back behind free pillars, a stone lintel under a pale slab roof.
  const wing = (walls, roof, holes = []) => {
    addWalls('f:libPodium', walls, 0, podH - lintel); addWalls('plinth', insetPoly(walls, -0.05), 0, 0.6);
    addWalls('libFrame', roof, podH - lintel, podH); addCap('libFrame', roof, podH - lintel, true, holes); addCap('libTerrace', roof, podH, false, holes); addParapet('libFrame', roof, podH, 0.9, 0.35);
    for (const h of holes) { addWalls('f:libPodium', h, 0, podH, undefined, true); addParapet('libFrame', insetPoly(h, -0.35), podH, 0.9, 0.35); }
  };
  wing(ring([0, 3.4], [26, 3.4], [26, 52], [17, 52], [17, 57], [-7, 57], [-7, 33], [17, 33], [17, 8.5], [0, 8.5]), ring([0, 0], [44, 0], [44, 4.2], [26, 4.2], [26, 52], [17, 52], [17, 57], [-7, 57], [-7, 33], [17, 33], [17, 8.5], [0, 8.5]));
  wing(ring([76, 3.4], [110, 3.4], [110, 56], [86, 56], [86, 9], [76, 9]), ring([74, 0], [110, 0], [110, 56], [86, 56], [86, 4.2], [74, 4.2]), [rect(92, 101, 14, 28)]);
  for (let a = 0.6; a < 44; a += 5.35) box('libFrame', a - 0.6, a + 0.6, 0, 1.4, 0, podH - lintel);
  for (let a = 74.6; a < 105; a += 5.35) box('libFrame', a - 0.6, a + 0.6, 0, 1.4, 0, podH - lintel);
  // East end: a stone block with tall slots, the solid corner of the podium.
  box('libFrame', 106.4, 110.3, -0.3, 56.3, 0, podH - 0.02); box('libFrame', 106.4, 110.3, -0.3, 3.4, podH - 0.02, 0.9);
  for (const d of [8, 12.5, 26, 30.5, 44, 48.5]) for (const y of [1.2, 5.3]) box('f:ribbonGlass', 110.28, 110.42, d, d + 2.2, y, 3);
  // Low roof lights and vents along the inner edge of the two podium roofs.
  for (const d of [8, 16, 24, 32, 40]) box('equip', 87.6, 89.8, d, d + 4.2, podH, 0.7, 'roof:light');
  const tp = rect(26, 86, 4, 52);
  framedUpper(tp, podH, top, 5, 'stoneFacade', 'f:ribbonGlass', 'libFrame');
  addCap('stoneFacade', tp, podH, true); addCap('roof:light', tp, top); addParapet('libFrame', tp, top, 1.0, 0.4);
  // Roof: dark skylight over the atrium, two lines of plant along the back and in front of it.
  addPrism('trim:grey', rect(44.4, 65.6, 11.9, 26.1), top, top + 0.7); addPrism('libSkylight', rect(45, 65, 12.5, 25.5), top + 0.7, top + 1.5);
  for (let d = 15.7; d < 25; d += 3.3) box('trim:grey', 45, 65, d - 0.06, d + 0.06, top + 1.5, 0.08);
  for (let a = 48.9; a < 65; a += 4) box('trim:grey', a - 0.06, a + 0.06, 12.5, 25.5, top + 1.5, 0.1);
  box('equip', 70, 77, 13, 20, top, 3.2, 'roof:mid'); box('equip', 28.5, 36, 8, 14, top, 3.2, 'roof:mid');
  for (let a = 32; a < 82; a += 3.6) { box('equip', a, a + 2.5, 43.6, 46, top, 1.5); if (a < 78 && a > 34) box('equip', a, a + 2.5, 47.6, 49.6, top, 1.3); }
  for (let a = 42; a < 60; a += 3.4) box('equip', a, a + 2.4, 6.4, 8.8, top, 1.4);
  box('trim:grey', 32, 82, 41.4, 41.7, top, 2.2);
  // East face of the tower: a tall recess with a glazed bay.
  box('libFrame', 77.5, 86.8, 3.2, 52.8, podH, top - podH + 1.0);
  box('f:ribbonGlass', 80.6, 83.6, 3.05, 3.2, podH + 2, top - podH - 4);
  box('f:ribbonGlass', 86.8, 86.95, 19, 29, podH + 1.6, top - podH - 3.2);
  for (let y = podH + 6.4; y < top - 2; y += 4.8) box('libFrame', 86.8, 87.1, 19, 29, y, 0.35);
  addWalls('museumGlass', rect(28, 84, 9.5, 50), 0, podH);
  for (let a = 28.6; a <= 84; a += 7.7) box('libFrame', a - 0.75, a + 0.75, 5, 6.5, 0, podH);
  for (let a = 28.6; a <= 84; a += 5.4) box('libFrame', a - 0.6, a + 0.6, 49.9, 51.2, 0, podH); box('libFrame', 28, 84, 49.9, 50.3, 0, 1.1); box('libFrame', 28, 84, 49.9, 50.6, 4.6, 0.8);
  // Main steps, 27 of them, up to the entrance terrace between the two colonnades.
  const terH = 4.8, t0 = 45, t1 = 73, s0 = 50.5, s1 = 67, dT = 7.6, stD = 8.4, n = 27;
  box('stoneWarm', t0, t1, -dT, 9.5, 0, terH, 'deck');
  for (const [p, q] of [[t0, s0], [s1, t1]]) { box('glassClear', p, q, -dT, -dT + 0.12, terH, 1.05); box('metal', p, q, -dT - 0.02, -dT + 0.14, terH + 1.05, 0.07); }
  for (const a of [t0, t1]) { box('glassClear', a - 0.06, a + 0.06, -dT, 0, terH, 1.05); box('metal', a - 0.08, a + 0.08, -dT, 0, terH + 1.05, 0.07); }
  for (let k = 0; k < n; k++) { const d0 = -dT - (n - k) * stD / n; box('stone', s0, s1, d0, d0 + stD / n + 0.02, 0, terH * (k + 1) / n, 'stoneWarm'); }
  const out = (x, z) => (x - at(0, 0)[0]) * nx + (z - at(0, 0)[1]) * nz, rise = (x, z) => terH * (1 - clamp((out(x, z) - dT) / stD, 0, 1));
  for (const a of [s0 - 0.4, s1 + 0.4]) { const [x, z] = at(a, -dT - stD / 2); addSlopedPrism('libFrame', rectPoly(x, z, stD, 0.8, Math.atan2(nz, nx)), 0, (px, pz) => 1.0 + rise(px, pz), 'libFrame'); }
  { const [x, z] = at(56, 3.1); addSign('图 书 馆', x, podH + 0.9, z, nx, nz, 1.5, { color: '#c9a24a', fs: 120, metal: 0.6, rough: 0.45 }); }
  {
    const [sx, sz] = at(56, 6), y0 = top + 1.0, sw = 34;
    for (let t = -0.5; t <= 0.5001; t += 1 / 6) addBox('metal', sx + dx * sw * t, y0, sz + dz * sw * t, 0.22, 0.22, 4.4, fang, 'metal');
    for (const yy of [y0 + 0.3, y0 + 4.2]) addBox('metal', sx, yy, sz, sw, 0.18, 0.18, fang, 'metal');
    addSign('中国药科大学', sx + nx * 0.25, y0 + 2.7, sz + nz * 0.25, nx, nz, 5.2, { color: '#c21c26', fs: 170, gap: 0.12, metal: 0.05, rough: 0.65, glow: '#ff3030', family: '"Noto Serif SC", "Songti SC", serif' });
  }
  {
    const [x, z] = at(8, -24), h = 18;
    addBox('stoneWarm', x, 0, z, 2.2, 2.2, 0.3, fang, 'stoneWarm'); addBox('granite', x, 0.3, z, 1.1, 1.1, 0.35, fang, 'granite');
    addCyl('metal', x, 0.65, z, 0.14, h - 0.65, 12, 0.075); addDisc('gold', x, h, z, 0.15, 0.28, 10);
    K.FLAGS.push({ x, z, top: h - 0.25, ang: fang });
  }
  for (const [x, z] of LIBRARY_TREES) { addBox('stoneWarm', x, 0, z, 1.8, 1.8, 0.18, fang, 'garden'); }
  {
    const rock = new THREE.IcosahedronGeometry(1, 1), pp = rock.attributes.position, rn = mulberry(1936);
    for (let i = 0; i < pp.count; i++) { const k = 0.82 + rn() * 0.36; pp.setXYZ(i, pp.getX(i) * k, pp.getY(i) * k, pp.getZ(i) * k); }
    rock.scale(2.6, 1.3, 1.5); rock.rotateY(fang + 0.4); const [x, z] = at(20, -43); rock.translate(x, 0.9, z); addGeo('granite', rock); rock.dispose();
  }
  // Stepped beds in front of the east wing.
  for (let k = 0; k < 3; k++) {
    const [x, z] = at(101 - k * 1.6, -9 - k * 1.4), w = 15 - k * 3.5, d = 4 - k * 0.6;
    addBox('stoneWarm', x, 0, z, w, d, 0.45 * (k + 1), fang, k % 2 ? 'redPlant' : 'garden');
  }
  { const tq = rect(t0, t1, -dT, 9.5), sq = rect(s0, s1, -dT - stD, -dT); K.STEP_SURF.push((x, z) => pip(x, z, tq) ? terH : pip(x, z, sq) ? Math.max(0.01, rise(x, z)) : 0); }
  { const [x, z] = at(58, -46); b.front = { x, z }; }
  b.h = top + 7.6;
}

// 药学博物馆 (photo r46): a wedge falling from its tall west end to the library, stone frame, glass front, dark wall with
// the vertical name.
export function raiseMuseum(K, b) {
  const { edgeFacing, edgeOutward, addBox, addWalls, addBeam, addSlopedPrism, addSign, insetPoly, clamp } = K;
  const P = b.p, front = edgeFacing(P, b.c[0], b.c[1] + 120, 18), west = front.a[0] < front.b[0] ? front.a : front.b, east = west === front.a ? front.b : front.a, L = front.len;
  const ux = (east[0] - west[0]) / L, uz = (east[1] - west[1]) / L, nx = front.nx, nz = front.nz, fa = Math.atan2(uz, ux);
  const hf = (x, z) => 17.6 - 6.4 * clamp(((x - west[0]) * ux + (z - west[1]) * uz) / L, -0.1, 1.15);
  const F = (u, o) => [west[0] + ux * u + nx * o, west[1] + uz * u + nz * o];
  const fbox = (key, u0, u1, o0, o1, y0, h, cap) => { const [x, z] = F((u0 + u1) / 2, (o0 + o1) / 2); addBox(key, x, y0, z, u1 - u0, o1 - o0, h, fa, cap); };
  frameStone(K);
  const body = insetPoly(P, 1.6);
  addSlopedPrism('stoneFacade', body, 0, (x, z) => hf(x, z) - 1.2, 'stoneFacade'); addWalls('plinth', insetPoly(body, -0.05), 0, 0.7);
  // Roof slab: deep pale fascia all round, overhanging the walls.
  const slab = insetPoly(P, -0.4), B = K.buf('libFrame');
  for (let i = 0; i < slab.length; i++) {
    const e = edgeOutward(slab, i), y = (q) => hf(q[0], q[1]);
    B.quadO([e.a[0], y(e.a) - 1.5, e.a[1], 0, 0], [e.b[0], y(e.b) - 1.5, e.b[1], e.len / 4, 0], [e.b[0], y(e.b), e.b[1], e.len / 4, .4], [e.a[0], y(e.a), e.a[1], 0, .4], e.nx, 0, e.nz);
  }
  for (const [key, off, ny] of [['roof:light', 0, 1], ['libFrame', -1.5, -1]]) { const Q = K.buf(key); const p = slab.map(([x, z]) => [x, hf(x, z) + off, z, x / 8, z / 8]); for (let i = 1; i < p.length - 1; i++) Q.quadO(p[0], p[i], p[i + 1], p[i + 1], 0, ny, 0); }
  // Glass front between the dark wall and the library side, with its mullions.
  const g0 = L * 0.27, g1 = L * 0.93, o = -1.25, wall = (key, u0, u1, y0, drop) => { const a = F(u0, o), c = F(u1, o), Q = K.buf(key); Q.quadO([a[0], y0, a[1], 0, 0], [c[0], y0, c[1], 1, 0], [c[0], hf(...c) - drop, c[1], 1, 1], [a[0], hf(...a) - drop, a[1], 0, 1], nx, 0, nz); };
  wall('museumGlass', g0, g1, 0.4, 1.5);
  for (let u = g0; u <= g1 + 0.01; u += (g1 - g0) / 14) { const q = F(u, o + 0.06); addBeam('metal', [q[0], 0.4, q[1]], [q[0], hf(...q) - 1.5, q[1]], 0.09); }
  for (let y = 2.2; y < 15.6; y += 1.8) { const end = Math.min(g1, L * (17.6 - 1.5 - y) / 6.4); if (end <= g0 + 1) break; const p = F(g0, o + 0.06), q = F(end, o + 0.06); addBeam('metal', [p[0], y, p[1]], [q[0], y, q[1]], 0.07); }
  // West end: stone fin from roof to ground; low canopy running across the wall and most of the glass.
  { const e = F(0.6, -1), y = hf(...e); addBox('libFrame', e[0], 0, e[1], 2, 2.8, y - 0.1, fa); }
  fbox('libFrame', 1, L * 0.76, -1.6, 1.6, 3.6, 0.7);
  fbox('libFrame', 1, 3.2, -1.2, 1.2, 0, 3.6); for (const y of [4.9, 10.6]) fbox('f:ribbonGlass', g0 - 3.4, g0 - 2.2, o - 0.4, o + 0.12, y, 2);
  { const [x, z] = F(L * 0.135, -1.5); addSign('药学博物馆', x, 10.2, z, nx, nz, 7.6, { vertical: true, color: '#e8e4da', fs: 110, metal: 0.1, glow: '#fff2d0' }); }
  // Roof monitor near the low end.
  { const [x, z] = F(L * 0.7, -15); addBox('stoneFacade', x, hf(x, z) - 1, z, 12, 5, 3.6, fa, 'roof:mid'); }
  b.h = 19;
}
