// Window grids of the centre: library, teaching buildings, labs. Colours and proportions are read off site photos.
// Each one is drawn on first use; see facade() in app.js for the canvas (eight bays by four storeys of 64 px).

const BRICK = '#8b8883';
// Lighter bricks scattered over the wall; they still show from a distance, where the brick pattern of the shader has faded.
const fleck = (P, n = 900) => { const { g } = P; for (let i = 0; i < n; i++) { const k = Math.imul(i + 1, 2654435761) >>> 0; g.fillStyle = k & 1024 ? 'rgba(214,212,206,.22)' : 'rgba(40,40,42,.14)'; g.fillRect(k % 509, (k >>> 9) % 253, 4, 1); } };
const GLASS = { c1: '#26394a', c2: '#62798a', mull: '#a9b2b6' };

// 图书馆 and 教学楼: grey brick without windows; 图书馆: the blue-grey curtain panes of the upper block, and the paired tall strips between the podium piers.
export const greyBrick = (K) => K.facade('greyBrick', { bw: 4, fh: 4, lit: 0, grain: 0.8, mottle: 0.05, solid: 1 }, (P) => { P.wall(BRICK, 0, 2600); fleck(P); });
export const libPane = (K) => K.facade('libPane', { bw: 1.45, fh: 3.3, lit: 0.45, warm: 0.3, fit: 1, relief: 0, at: [30, 24] }, (P) => {
  P.wall('#33434f', 0, 100); P.cell((x, y) => { P.win(x + 1, y + 1, 62, 62, { ...GLASS, mn: 1, tr: 0.7 }); P.g.fillStyle = '#a9b2b6'; P.g.fillRect(x, y, 3, 64); });
});
// Half a bay between the piers, every second one mirrored: two narrow windows side by side with a dark groove between them that
// runs on through the brick from one storey to the next (r49, s15).
export const libStrip = (K) => K.facade('libStrip', { bw: 4.03, fh: 4.1, lit: 0.5, fit: 1, grain: 0.8, mottle: 0.05, at: [3, 30] }, (P) => {
  P.wall('#827e7a', 0, 2600);
  P.cell((x, y, b, f) => {
    const [u, w] = b % 2 ? [8, 40] : [16, 40], up = f % 2 === 0, y0 = y + (up ? 0 : 14), h = up ? 39 : 50;
    for (const k of [0, 22.5]) { P.recess(x + u + k, y0, 17.5, h, '#5f5d5c', 0.35); P.win(x + u + k, y0, 17.5, h, { ...GLASS, mull: '#8d979b', mn: 1, tr: 0.64 }); P.g.fillStyle = '#8d979b'; P.g.fillRect(x + u + k, y0 + h * 0.3, 17.5, 1.5); }
    P.recess(x + u + 17.5, y, 4.5, 64, '#33373b', 1);
  });
});

// 药学博物馆 (r46): frameless panes held by fittings near their corners; the last bay has a round column behind it.
export const MUSEUM_PANE = [1.777, 1.87];
export const museumGlass = (K) => K.facade('museumGlass', { bw: MUSEUM_PANE[0], fh: MUSEUM_PANE[1], lit: 0.45, warm: 0.3, fit: 1, relief: 0, at: [30, 20] }, (P) => {
  P.wall('#69848a', 0, 100);
  P.cell((x, y, b) => {
    P.win(x, y, 64, 64, { c1: '#627d82', c2: '#738f93' });
    if (b === 7) { const c = P.g.createLinearGradient(x, 0, x + 64, 0); for (const [t, a] of [[0, 0.1], [0.3, 0.5], [0.55, 0.62], [0.9, 0.3], [1, 0.08]]) c.addColorStop(t, `rgba(190,205,200,${a})`); P.g.fillStyle = c; P.g.fillRect(x, y, 64, 64); }
    P.g.fillStyle = '#3a4f55'; P.g.fillRect(x, y, 64, 1.5); P.g.fillRect(x, y, 1.5, 64);
    P.g.fillStyle = 'rgba(214,222,222,.8)'; for (const [u, v] of [[6, 6], [58, 6], [6, 58], [58, 58]]) P.g.fillRect(x + u - 1, y + v - 1, 2, 2);
  });
});

// Pale glass with thin mullions: the end tower of 临床中心.
export const paleGlass = (K) => K.facade('paleGlass', { bw: 1.35, fh: 4.31, lit: 0.45, warm: 0.3, fit: 1, relief: 0, at: [30, 20] }, (P) => {
  P.wall('#7ba3a2', 0, 60); P.cell((x, y, b, f) => { P.win(x + 1, y + 1, 62, 62, { c1: '#4b6a6e', c2: '#98babb', mull: '#718687', mn: 1, tr: 0 }); if ((b * 3 + f * 5) % 7 === 0) { P.g.fillStyle = 'rgba(190,220,226,.35)'; P.g.fillRect(x + 5, y + 5, 54, 54); } });
});

// 教学楼: warm grey brick. Body: a slot and a three-pane window to the bay (r38). Top storey towards 求真楼: a deep band of tall
// panes between pale piers. Top storey elsewhere: narrow windows in threes (r20). Lake ends: a white grid over dark glass (s02).
const PANES = { c1: '#2b3942', c2: '#6d818b', mull: '#dcdcd6' };
export const teachBody = (K) => K.facade('teachBody', { bw: 4.1, fh: 4, lit: 0.3, room: 1, warm: 0.2, grain: 0.9, mottle: 0.1, at: [3, 3] }, (P) => {
  P.wall(BRICK, 0, 2600); fleck(P); P.cell((x, y) => { P.win(x + 5, y + 14, 8, 38, { ...PANES, mn: 1, tr: 0.5 }); P.win(x + 24, y + 13, 31, 39, { ...PANES, frame: '#c9cac5', fw: 1, mn: 3, tr: 0.33 }); });
});
export const teachBand = (K) => K.facade('teachBand', { bw: 4.1, fh: 4, lit: 0.3, room: 1, warm: 0.2, grain: 0.9, mottle: 0.1, at: [3, 62] }, (P) => {
  P.wall(BRICK, 0, 1200); fleck(P); P.cell((x, y) => { P.recess(x, y + 5, 64, 55, '#8d8e8b', 0.8); P.win(x + 12, y + 10, 26, 47, { ...PANES, mn: 2, tr: 0.36 }); P.win(x + 44, y + 10, 15, 47, { ...PANES, mn: 1, tr: 0.36 }); P.g.fillStyle = '#e4e4df'; P.g.fillRect(x, y + 5, 7, 55); P.hh.fillStyle = '#c8c8c8'; P.hh.fillRect(x, y + 5, 7, 55); });
});
export const teachSlots = (K) => K.facade('teachSlots', { bw: 4.1, fh: 4, lit: 0.3, room: 1, warm: 0.2, grain: 0.9, mottle: 0.1, at: [3, 3] }, (P) => {
  P.wall(BRICK, 0, 2600); fleck(P); P.cell((x, y) => { for (const u of [8, 27, 46]) P.win(x + u, y + 12, 10, 36, { ...PANES, frame: '#d5d5cf', fw: 1, mn: 1, tr: 0.5 }); });
});
export const teachGrid = (K) => K.facade('teachGrid', { bw: 2.9, fh: 3.95, lit: 0.35, room: 1, warm: 0.2, fit: 1, at: [3, 3] }, (P) => {
  // the top storey is one lattice between the columns; below it a thinner post halves the bay, two dark lights stand over a grey
  // panel, and a pale sill and an open slit close each storey (s43)
  P.wall('#8f9293', 0, 500); P.cell((x, y, b, f) => {
    if (!f) { P.win(x, y + 2, 64, 53, { ...PANES, c1: '#3a4a52', c2: '#55666c', mn: 4, tr: 0.2 }); P.g.fillStyle = '#d3d6d3'; P.g.fillRect(x, y + 39, 64, 2); P.g.fillRect(x, y, 64, 3); }
    else { P.recess(x + 6, y, 58, 44, '#6d7275', 0.8); for (const u of [8, 37]) P.win(x + u, y + 2, 25, 40, { ...PANES, c1: '#33424a', c2: '#4b5b61', mn: 2, tr: 0.18 }); P.g.fillStyle = '#d9dbd7'; P.g.fillRect(x, y, 6, 57); P.hh.fillStyle = '#c8c8c8'; P.hh.fillRect(x, y, 6, 57); }
    P.g.fillStyle = '#d9dbd7'; P.g.fillRect(x, y + 55, 64, 3); P.recess(x, y + 58, 64, 6, '#33383b', 1);
  });
});

// 化学楼, 分析楼, 理学楼 and 经管文楼: rows of dark windows between short white piers under a thin shelf (s15).
export const labRow = (K) => K.facade('labRow', { bw: 4, fh: 4, lit: 0.32, room: 1, warm: 0.2, grain: 0.8, mottle: 0.05, at: [3, 3] }, (P) => {
  P.wall('#7a7774', 0, 2600); fleck(P); P.cell((x, y, b) => { for (const u of [0, 32]) { P.win(x + u + 4, y + 18, 27, 25, { ...GLASS, mull: '#8d979b', mn: 2, tr: 0.4 }); P.g.fillStyle = '#dededa'; P.g.fillRect(x + u, y + 17, 4, 27); P.hh.fillStyle = '#c0c0c0'; P.hh.fillRect(x + u, y + 17, 4, 27); } if (b % 4 !== 3) P.band(x, y + 14, 64, 3, '#dcdcd8'); });
});
