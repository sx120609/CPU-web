// Surfaces of 学院实验楼 and the building site north of it. Colours and spacings were measured in the aerial photographs r14
// and u01; K is the kit handed to build(K) and raise(K, b). Every function may be called again and returns the same key.

// Narrow windows one above the other beside a groove that runs the full height; bay 3.4 m.
export const slotFacade = (K) => K.facade('xySlot', { bw: 3.4, fh: 4.3, lit: 0.42, room: 1, warm: 0.5, relief: 0.8, at: [4, 4] }, ({ cell, wall, recess, win, g }) => {
  wall('#eff0ed', 0, 260);
  cell((x, y) => {
    g.fillStyle = 'rgba(96,100,102,.28)'; g.fillRect(x, y + 63, 64, 1); g.fillRect(x + 2, y, 1, 64);
    recess(x + 18, y, 7, 64, '#918d8b', 0.8);
    win(x + 25, y + 11, 16, 43, { c1: '#2b2a30', c2: '#4b535c', mull: '#8d9194', mn: 1, tr: 0.7 });
  });
});
// Dark curtain wall behind thin fins: 1.35 m bays, a dark spandrel at every floor, a column behind the glass every 10.8 m.
// The fins themselves are geometry on high quality and part of the picture on low.
export const finFacade = (K) => K.facade('xyFins', { bw: 1.35, fh: 4.3, lit: 0.6, warm: 0.7, room: 4, relief: 0, grain: 0, at: [30, 3] }, ({ cell, wall, win, g, e }) => {
  wall('#48565e', 0, 0);
  cell((x, y, b) => {
    win(x + 1, y + 8, 62, 49, { c1: '#35434f', c2: '#7c8a93', mn: 1 });
    g.fillStyle = '#7e898f'; g.fillRect(x, y + 24, 64, 1.6); g.fillRect(x, y + 7, 64, 1.2); g.fillRect(x, y + 57, 64, 1.2);
    g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect(x, y + 1, 64, 2);
    if (b === 3) { g.fillStyle = '#333d44'; g.fillRect(x + 20, y, 22, 64); e.fillStyle = '#000'; e.fillRect(x + 20, y, 22, 64); }
    const w = K.low ? 6 : 3; g.fillStyle = K.low ? '#cfd5d4' : '#59656b'; g.fillRect(x, y, w, 64); g.fillRect(x + 64 - 1, y, 1, 64); e.fillStyle = '#000'; e.fillRect(x, y, w, 64);
  });
});
// White sandwich panel huts of a building site: joints every 0.95 m, small sliding windows, a blue strip at the foot.
export const hutFacade = (K) => K.facade('hutPanel', { bw: 1.9, fh: 3, lit: 0.12, relief: 0, at: [4, 4] }, ({ cell, wall, win, g }) => {
  wall('#eceeec', 0, 120);
  cell((x, y, b) => {
    g.fillStyle = 'rgba(110,118,122,.55)'; g.fillRect(x, y, 1.4, 64); g.fillRect(x + 32, y, 1.4, 64);
    if (b % 4 === 3) { g.fillStyle = '#8e979c'; g.fillRect(x + 17, y + 18, 30, 46); g.fillStyle = '#dfe2e1'; g.fillRect(x + 19, y + 20, 26, 44); }
    else if (b % 2) win(x + 12, y + 17, 42, 24, { frame: '#f7f8f7', fw: 2, c1: '#33414b', c2: '#6d7d88', mull: '#f7f8f7', mn: 2 });
    g.fillStyle = '#3f6fae'; g.fillRect(x, y + 57, 64, 7);
  });
});

// Walls that are not window grids take the same share of sky light as the ones that are.
export const lit = (K, key) => { K.MAT[key].userData.facade = true; return key; };
const tile = (K, key, color, W, H, draw, opt = {}) => {
  if (K.MAT[key]) return key;
  const { turn, wall, like, ...rest } = opt; if (like) { K.mat(key, color, { map: K.MAT[like(K)].map, roughness: 0.8, ...rest }); return key; } // same picture in another colour
  const s = K.low ? 0.5 : 1, c = K.mkCanvas(W * s, H * s), g = c.getContext('2d'); g.scale(s, s); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); draw(g, W, H, K.mulberry(20261224 + key.length * 97));
  const map = K.canvasTex(c); if (turn) { map.repeat.set(turn[0], turn[0]); map.rotation = turn[1]; }
  K.mat(key, color, { map, roughness: 0.8, ...rest }); return wall ? lit(K, key) : key;
};
const stains = (g, W, H, rn, n, a, size = 60) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${rn() < 0.7 ? '40,34,34' : '255,250,245'},${rn() * a})`; g.beginPath(); g.ellipse(rn() * W, rn() * H, 6 + rn() * size, 4 + rn() * size * 0.5, rn() * 3, 0, 7); g.fill(); } };

// 4 x 4 m of white cladding, joints every metre and every 1.33 m, faint streaks.
export const panel = (K) => tile(K, 'xy:panel', '#e2e7e5', 256, 256, (g, W, H, rn) => {
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(70,76,78,${rn() * 0.04})`; g.fillRect(rn() * W, rn() * 120, 1 + rn() * 3, 40 + rn() * 90); }
  g.fillStyle = 'rgba(98,108,112,.4)'; for (let x = 0; x < W; x += 64) g.fillRect(x, 0, 1.4, H); for (const y of [0, 85, 170]) g.fillRect(0, y, W, 1.2);
}, { roughness: 0.62, wall: true });
// Flat roofs around the plant, and the pod terraces with a dark joint every 3 m (12 x 12 m to the tile).
export const terrace = (K) => tile(K, 'xy:terrace', '#6f6c6b', 512, 512, (g, W, H, rn) => {
  for (let i = 0; i < 4; i++) { const v = 238 + rn() * 17 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(i * 128, 0, 128, H); }
  // dried puddles along the sheets, rust and dust
  for (let i = 0; i < 90; i++) { const x = Math.floor(rn() * 4) * 128 + rn() * 90, y = rn() * H, h = 20 + rn() * 120; g.fillStyle = `rgba(${['44,38,36', '96,70,52', '255,250,244'][Math.floor(rn() * 3)]},${0.03 + rn() * 0.09})`; for (const o of [0, -H]) g.fillRect(x, y + o, 8 + rn() * 34, h); }
  g.fillStyle = 'rgba(26,22,24,.6)'; for (let x = 0; x < W; x += 128) g.fillRect(x, 0, 4, H); g.fillStyle = 'rgba(26,22,24,.28)'; g.fillRect(0, 250, W, 2);
}, { roughness: 0.95 });
// Blue glass of the northern atrium: a pale seam every 1.1 m and one across at 60 % of the slope. One tile is 4.4 m wide.
export const sawGlass = (K) => tile(K, 'xy:saw', '#ffffff', 256, 256, (g, W, H, rn) => {
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { const k = 0.93 + rn() * 0.14, y = j ? 102 : 0, gr = g.createLinearGradient(0, y, 0, y + (j ? 154 : 102)); const c = (r, q, b) => `rgb(${r * k | 0},${q * k | 0},${b * k | 0})`; gr.addColorStop(0, c(104, 150, 192)); gr.addColorStop(1, c(84, 130, 174)); g.fillStyle = gr; g.fillRect(i * 64, y, 64, j ? 154 : 102); }
  g.fillStyle = '#b7c7df'; for (let x = 0; x < W; x += 64) g.fillRect(x, 0, 4, H); g.fillRect(0, 100, W, 5); g.fillRect(0, 0, W, 5); g.fillRect(0, 250, W, 6);
}, { roughness: 0.22, metalness: 0.18, side: K.THREE.DoubleSide });
// Louvred screen in front of the plant on the pods: 3 m to the tile, a post in each, rails top and bottom.
export const screen = (K) => tile(K, 'xy:screen', '#ecf0ef', 256, 256, (g, W, H) => {
  g.fillStyle = '#eef1f0'; g.fillRect(0, 0, W, H); g.fillStyle = 'rgba(74,84,88,.36)'; for (let x = 8; x < W; x += 12.8) g.fillRect(x, 10, 4.2, H - 20);
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, 12); g.fillRect(0, H - 12, W, 12); g.fillRect(0, 0, 8, H); g.fillStyle = 'rgba(70,80,84,.35)'; g.fillRect(0, 12, W, 2); g.fillRect(8, 12, 2, H - 24);
}, { roughness: 0.6, wall: true });
export const dark = (K) => { K.mat('xy:dark', '#48565e', { roughness: 0.35, metalness: 0.15 }); return lit(K, 'xy:dark'); };

// White paving with slim grey dashes, all lying the same way (x 0.43, z -0.90 on the ground), 12 m to the tile.
export const plazaPaving = (K) => tile(K, 'pavePlaza', '#ffffff', 1024, 1024, (g, N, _, rn) => {
  const m = N / 12, rows = 14, h = N / rows;
  g.fillStyle = '#dcdad8'; g.fillRect(0, 0, N, N);
  for (let r = 0; r < rows; r++) {
    for (let x = 0; x < 5; x++) { const v = 214 + rn() * 13 | 0; g.fillStyle = `rgb(${v},${v - 1},${v - 2})`; g.fillRect((x + (r % 2) / 2) * 2.4 * m, r * h, 2.4 * m, h); if (x === 4) g.fillRect((x + (r % 2) / 2) * 2.4 * m - N, r * h, 2.4 * m, h); }
    const o = ((r * 0.39) % 1) * 6 + rn() * 0.7;
    for (let k = 0; k < 2; k++) { const x = (o + k * 6 + (rn() - 0.5) * 1.6) * m; g.fillStyle = ['#888b90', '#7f8389', '#767a81', '#94969a'][Math.floor(rn() * 4)]; for (const w of [-N, 0, N]) g.fillRect(x + w, r * h + 0.17 * m, 2.35 * m, 0.55 * m); }
    g.fillStyle = 'rgba(84,84,86,.22)'; g.fillRect(0, r * h, N, 1.4); for (let x = 0; x < 5; x++) g.fillRect((x + (r % 2) / 2) * 2.4 * m, r * h, 1.2, h);
  }
}, { roughness: 0.92, turn: [8 / 12, Math.atan2(-0.9, 0.43)] });
// Flush granite in front of the glazed fronts and under the pods, 8 m to the tile.
const granite = (key, color, like) => (K) => tile(K, key, color, 512, 512, (g, W, H, rn) => {
  for (let i = 0; i < 10; i++) for (let j = 0; j < 20; j++) { const v = 232 + rn() * 23 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(i * 51.2, j * 25.6, 51.2, 25.6); }
  g.fillStyle = 'rgba(50,50,52,.3)'; for (let i = 0; i < 10; i++) g.fillRect(i * 51.2, 0, 1.2, H); for (let j = 0; j < 20; j++) g.fillRect(0, j * 25.6, W, 1.2);
}, { roughness: 0.9, like });
export const apron = granite('xy:apron', '#9a9c9d'), podApron = granite('xy:podApron', '#888c91', apron);
// The dark red wall on the plaza: a blocky relief. The lettering on the real one cannot be read in any photograph.
export const redRelief = (K) => tile(K, 'xy:red', '#ffffff', 1024, 128, (g, W, H, rn) => {
  g.fillStyle = '#5a1f1a'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 26; i++) for (let j = 0; j < 3; j++) {
    const x = 6 + i * 39 + rn() * 5, y = 16 + j * 34 + rn() * 4; if (rn() < 0.12) continue;
    for (let k = 0; k < 5; k++) { const w = 6 + rn() * 20, h = 3 + rn() * 6; const px = x + rn() * (28 - w), py = y + rn() * (24 - h); g.fillStyle = 'rgba(28,8,6,.55)'; g.fillRect(px + 1.5, py + 1.5, w, h); g.fillStyle = rn() < 0.5 ? '#7a3a30' : '#6c2d25'; g.fillRect(px, py, w, h); }
  }
  g.fillStyle = '#9a3b2a'; g.fillRect(0, 0, W, 5);
}, { roughness: 0.7, side: K.THREE.DoubleSide });
// Pale slabs of steps, small bridges and decks: 8 m to the tile, a joint every metre.
export const pale = (K) => tile(K, 'xy:pale', '#d4d2cb', 256, 256, (g, W, H, rn) => {
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { const v = 234 + rn() * 21 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(i * 32, j * 32, 32, 32); }
  g.fillStyle = 'rgba(60,60,58,.28)'; for (let i = 0; i < 8; i++) { g.fillRect(i * 32, 0, 1, H); g.fillRect(0, i * 32, W, 1); }
}, { roughness: 0.88, wall: true });
// Freshly poured floor slabs: a pour joint every 8 m, trowel marks and patches that are still wet. 16 m to the tile, turned a little.
const pour = (key, color, like) => (K) => tile(K, key, color, 512, 512, (g, W, H, rn) => {
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const v = 226 + rn() * 26 | 0; g.fillStyle = `rgb(${v},${v},${v - 3})`; g.fillRect(i * 256, j * 256, 256, 256); }
  stains(g, W, H, rn, 60, 0.13, 34); for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(38,40,42,${0.12 + rn() * 0.16})`; g.beginPath(); g.ellipse(60 + rn() * 390, 60 + rn() * 390, 12 + rn() * 34, 8 + rn() * 20, rn() * 3, 0, 7); g.fill(); }
  g.strokeStyle = 'rgba(255,255,255,.12)'; for (let i = 0; i < 40; i++) { g.beginPath(); g.arc(rn() * W, rn() * H, 14 + rn() * 30, rn() * 6, rn() * 6 + 1.5); g.stroke(); }
  g.fillStyle = 'rgba(48,46,44,.5)'; for (const x of [0, 256]) { g.fillRect(x, 0, 2, H); g.fillRect(0, x, W, 2); }
}, { roughness: 0.94, turn: [0.5, 0.03], like });
export const poured = pour('xy:poured', '#b6b4ad'), pouredDark = pour('xy:pouredDark', '#74777a', poured), pouredWhite = pour('xy:pouredWhite', '#dddcd7', poured);
// Reinforcement laid out before the pour: bars every 25 cm both ways, 4 m to the tile.
export const rebar = (K) => tile(K, 'xy:rebar', '#ffffff', 256, 256, (g, W, H, rn) => {
  g.fillStyle = '#b9b2a6'; g.fillRect(0, 0, W, H); for (let i = 0; i < 16; i++) { g.fillStyle = 'rgba(40,30,24,.35)'; g.fillRect(i * 16 + 5, 0, 3, H); g.fillStyle = rn() < 0.5 ? '#6e4a38' : '#5b4236'; g.fillRect(i * 16 + 3, 0, 3, H); g.fillRect(0, i * 16 + 3, W, 3); }
}, { roughness: 0.95, turn: [2, 0] });
// Condenser fans seen from above, eight to the tile: white frames in the lower half, dark ones in the upper.
export const fans = (K) => tile(K, 'xy:fans', '#ffffff', 512, 128, (g) => {
  for (let j = 0; j < 2; j++) for (let i = 0; i < 8; i++) {
    const x = i * 64, y = j * 64, [frame, rim, hole, blade] = j ? ['#d9dcdc', '#f4f5f4', '#23272a', '#5a6064'] : ['#5b5f66', '#7a7e86', '#1b1c20', '#3c4046'];
    g.fillStyle = frame; g.fillRect(x, y, 64, 64); g.fillStyle = 'rgba(30,34,38,.4)'; g.fillRect(x, y, 1.5, 64); g.fillRect(x, y, 64, 1.5);
    g.fillStyle = rim; g.beginPath(); g.arc(x + 32, y + 32, 27, 0, 7); g.fill(); g.fillStyle = hole; g.beginPath(); g.arc(x + 32, y + 32, 23.5, 0, 7); g.fill();
    g.strokeStyle = blade; g.lineWidth = 7; for (let k = 0; k < 5; k++) { const a = k * 1.257 + i; g.beginPath(); g.moveTo(x + 32 + Math.cos(a) * 5, y + 32 + Math.sin(a) * 5); g.lineTo(x + 32 + Math.cos(a + 0.5) * 19, y + 32 + Math.sin(a + 0.5) * 19); g.stroke(); }
    g.fillStyle = frame; g.beginPath(); g.arc(x + 32, y + 32, 6, 0, 7); g.fill();
  }
}, { roughness: 0.7 });
// Close-grown leaves, 2 x 2 m: light tips over dark gaps.
export const leaves = (key, color, like) => (K) => tile(K, key, color, 128, 128, (g, W, H, rn) => {
  g.fillStyle = '#8c8c8c'; g.fillRect(0, 0, W, H); for (let i = 0; i < 520; i++) { const v = (i < 180 ? 60 : 150) + rn() * 100 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.ellipse(rn() * W, rn() * H, 3 + rn() * 4, 2 + rn() * 2.4, rn() * 3, 0, 7); g.fill(); }
}, { roughness: 0.95, like });
export const yellowLeaves = leaves('xy:yellowHedge', '#b3b352'), redLeaves = leaves('xy:redHedge', '#8a443c', yellowLeaves), wineLeaves = leaves('xy:wine', '#7c2c50', yellowLeaves);
