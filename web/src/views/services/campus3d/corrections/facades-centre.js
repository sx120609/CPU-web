// Window grids of the centre: library, teaching buildings, labs. Colours and proportions are read off site photos.
// Each one is drawn on first use; see facade() in app.js for the canvas (eight bays by four storeys of 64 px).

const GLASS = { c1: '#26394a', c2: '#62798a', mull: '#a9b2b6' };

// 图书馆: dark brick, the blue-grey curtain panes of the upper block, and the paired tall strips between the podium piers.
export const libBrick = (K) => K.facade('libBrick', { bw: 4, fh: 4, lit: 0, grain: 0.8, mottle: 0.05, solid: 1 }, (P) => P.wall('#75716e', 0, 2600));
export const libPane = (K) => K.facade('libPane', { bw: 1.45, fh: 3.3, lit: 0.45, warm: 0.3, fit: 1, relief: 0, at: [30, 24] }, (P) => {
  P.wall('#33434f', 0, 100); P.cell((x, y) => { P.win(x + 1, y + 1, 62, 62, { ...GLASS, mn: 1, tr: 0.7 }); P.g.fillStyle = '#a9b2b6'; P.g.fillRect(x, y, 3, 64); });
});
export const libStrip = (K) => K.facade('libStrip', { bw: 3.55, fh: 4.1, lit: 0.5, fit: 1, grain: 0.8, mottle: 0.05, at: [3, 30] }, (P) => {
  P.wall('#75716e', 0, 2600);
  P.cell((x, y, b, f) => { for (const u of [9, 37]) { P.win(x + u, f % 2 ? y : y + 6, 18, f % 2 ? 60 : 58, { ...GLASS, mull: '#8d979b', mn: 1, tr: 0.62 }); P.band(x + u, y + (f % 2 ? 58 : 62), 18, 3, '#4a4f54'); } });
});
