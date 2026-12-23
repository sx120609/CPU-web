// 药学博物馆 (photos r46, s15, r26, s02, u01): a wedge falling from its tall west end to the library. Pale stone on the two
// ends and the back runs on into the roof edge; between them stand a brick wall with the name and a wall of glass, and
// a deep dark recess follows. Heights and widths come from two camera fits (r46 and s15) that agree within a metre.
import { greyBrick, libPane, teachGrid, MUSEUM_PANE } from './facades-centre.js';
import { frameStone } from './library.js';
import { pierced } from './openings.js';

const WEST = 21.4, EAST = 15.2, EDGE = 1.95;

export function raiseMuseum(K, b) {
  const { edgeFacing, edgeOutward, addBox, addCap, addWalls, addSlopedPrism, addSign, insetPoly, clamp } = K;
  const P = b.p, front = edgeFacing(P, b.c[0], b.c[1] + 120, 18), west = front.a[0] < front.b[0] ? front.a : front.b, east = west === front.a ? front.b : front.a, L = front.len;
  const ux = (east[0] - west[0]) / L, uz = (east[1] - west[1]) / L, nx = front.nx, nz = front.nz, fa = Math.atan2(uz, ux);
  const hf = (x, z) => WEST - (WEST - EAST) * clamp(((x - west[0]) * ux + (z - west[1]) * uz) / L, -0.1, 1.2);
  const F = (u, o) => [west[0] + ux * u + nx * o, west[1] + uz * u + nz * o];
  const fbox = (key, u0, u1, o0, o1, y0, h, cap) => { const [x, z] = F((u0 + u1) / 2, (o0 + o1) / 2); addBox(key, x, y0, z, u1 - u0, o1 - o0, h, fa, cap); };
  frameStone(K);
  const g0 = 10, g1 = g0 + 13 * MUSEUM_PANE[0], o = -1.35, brick = greyBrick(K), pane = libPane(K), glass = teachGrid(K);

  // ---- brick core, with the recess between the end of the glass and the library ----
  const n0 = g1 + 0.3, n1 = L - 1.8, deep = -5.6, core = insetPoly(P, 1.6), corner = core.findIndex((q) => Math.hypot(q[0] - east[0], q[1] - east[1]) < 4), west2 = core.findIndex((q) => Math.hypot(q[0] - west[0], q[1] - west[1]) < 4);
  const bay = [F(n1, -1.6), F(n1, deep), F(n0, deep), F(n0, -1.6)], body = (corner + 1) % core.length === west2 ? [...core.slice(0, corner + 1), ...bay, ...core.slice(corner + 1)] : [...core.slice(0, west2 + 1), ...bay.reverse(), ...core.slice(west2 + 1)];
  addSlopedPrism(brick, body, 0, (x, z) => hf(x, z) - 1.2, brick); addWalls('plinth', insetPoly(body, -0.05), 0, 0.7); fbox('trim:dark', n0, n0 + 0.06, deep, -1.6, 0.4, 11.5); addCap('deck', [F(n0, 0), F(n0, deep), F(n1, deep), F(n1, 0)], 0.06);

  // ---- roof slab and the stone faces under it ----
  const slab = insetPoly(P, -0.4), B = K.buf('libFrame'), near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 4;
  for (const [key, off, ny] of [['roof:light', 0, 1], ['libFrame', -EDGE, -1]]) { const Q = K.buf(key), p = slab.map(([x, z]) => [x, hf(x, z) + off, z, x / 8, z / 8]); for (let i = 1; i < p.length - 1; i++) Q.quadO(p[0], p[i], p[i + 1], p[i + 1], 0, ny, 0); }
  const fall = (a, c, nxo, nzo) => { const l = Math.hypot(c[0] - a[0], c[1] - a[1]) / 4, y = (q) => hf(...q); B.quadO([a[0], y(a) - EDGE, a[1], 0, 0], [c[0], y(c) - EDGE, c[1], l, 0], [c[0], y(c), c[1], l, EDGE / 4], [a[0], y(a), a[1], 0, EDGE / 4], nxo, 0, nzo); };
  for (let i = 0; i < slab.length; i++) {
    const e = edgeOutward(slab, i), w = near(e.a, west) || near(e.b, west), r = near(e.a, east) || near(e.b, east), turn = w ? near(e.b, west) : r ? near(e.b, east) : e.a[0] > e.b[0]; // walked from the front, or from the west along the back
    const s = turn ? { a: e.b, b: e.a, dx: -e.dx, dz: -e.dz } : e, at = (u, d) => [s.a[0] + s.dx * u + e.nx * d, s.a[1] + s.dz * u + e.nz * d], top = (u) => hf(...at(u, 0)), len = e.len;
    const back = (h, d, h0 = h.y1) => { const q = [at(h.u0 - 0.02, -d), at(h.u1 + 0.02, -d)]; const Q = K.buf(pane), y1 = (u) => (typeof h0 === 'function' ? h0(u) : h0), n = Math.max(1, Math.round((h.u1 - h.u0) / 1.45)) / 8; Q.quadO([q[0][0], h.y0, q[0][1], 0, 0], [q[1][0], h.y0, q[1][1], n, 0], [q[1][0], y1(h.u1), q[1][1], n, 0.25], [q[0][0], y1(h.u0), q[0][1], 0, 0.25], e.nx, 0, e.nz); };
    if (w && r) { fall(e.a, e.b, e.nx, e.nz); continue; }
    if (w) { // west end, three storeys: two windows, seven slots, two small windows; its foot is cut away at the front corner
      const holes = [15.5, 11, 6.3].flatMap((y) => [...[6.7, 9].map((u) => ({ u0: u, u1: u + 1, y0: y - 1.3, y1: y + 1.3 })), ...Array.from({ length: 7 }, (_, k) => ({ u0: 13.8 + k * 1.6, u1: 14.7 + k * 1.6, y0: y - 1.45, y1: y + 1.45 })), ...[29, 32.4].map((u) => ({ u0: u, u1: u + 1.3, y0: y - 0.7, y1: y + 0.7 }))]);
      holes.forEach((h) => { h.deep = 0.35; back(h, 0.35); });
      pierced(K, 'libFrame', at, 2.6, len, 0, top, holes); pierced(K, 'libFrame', at, 0, 2.6, 4.05, top, [], { hit: false });
      const T = 0.85, low = [at(0, 0), at(2.6, 0), at(2.6, -T), at(0, -T)]; addCap('libFrame', low, 4.05, true);
      { const [p, q] = [at(2.6, 0), at(2.6, -1.9)]; B.quadO([p[0], 0, p[1], 0, 0], [q[0], 0, q[1], 0.475, 0], [q[0], 4.05, q[1], 0.475, 1.01], [p[0], 4.05, p[1], 0, 1.01], -s.dx, 0, -s.dz); }
    } else if (r) { // end towards the library: three windows, one above the other
      const holes = [[10.9, 13], [5.2, 7.7], [1.3, 3.8]].map(([y0, y1]) => ({ u0: 3.1, u1: 4.5, y0, y1, deep: 0.3 })); holes.forEach((h) => back(h, 0.3)); pierced(K, 'libFrame', at, 0, len, 0, top, holes);
    } else { // back: two rows of tall slots in three groups, the upper heads follow the roof, and a dark opening at the ground
      const holes = [0.24, 0.44, 0.625].flatMap((t) => Array.from({ length: 4 }, (_, k) => len * t + k * 1.8).flatMap((u) => [{ u0: u, u1: u + 1.25, y0: 5.2, y1: 8.4, deep: 0.4 }, { u0: u, u1: u + 1.25, y0: 11, y1: (v) => top(v) - 1.6, deep: 0.4 }]));
      holes.push({ u0: len * 0.17, u1: len * 0.36, y0: 0, y1: 3.6, deep: 1.2 }); holes.forEach((h) => back(h, h.deep)); const end = len * 0.82;
      pierced(K, 'libFrame', at, 0, end, 0, top, holes); fall(at(end, 0), at(len, 0), e.nx, e.nz);
      const [p, q] = [at(end, 0), at(end, -2)]; B.quadO([p[0], 0, p[1], 0, 0], [q[0], 0, q[1], 0.5, 0], [q[0], top(end), q[1], 0.5, top(end) / 4], [p[0], top(end), p[1], 0, top(end) / 4], s.dx, 0, s.dz);
    }
  }
  { // the west end shows its thickness to the front as a stone fin
    const [a, c, d] = [F(-0.4, 0.4), F(0.85, 0.4), F(0.85, o)], y = (q) => hf(...q); B.quadO([a[0], 4.05, a[1], 0, 1.01], [c[0], 4.05, c[1], 0.31, 1.01], [c[0], y(c), c[1], 0.31, y(c) / 4], [a[0], y(a), a[1], 0, y(a) / 4], nx, 0, nz);
    B.quadO([c[0], 4.05, c[1], 0, 1.01], [d[0], 4.05, d[1], 0.44, 1.01], [d[0], y(d), d[1], 0.44, y(d) / 4], [c[0], y(c), c[1], 0, y(c) / 4], ux, 0, uz);
  }

  // ---- front ----
  const wall = (key, u0, u1, y0, uv) => { const a = F(u0, o), c = F(u1, o), Q = K.buf(key), ya = hf(...a) - EDGE, yc = hf(...c) - EDGE; Q.quadO([a[0], y0, a[1], ...uv(u0, y0)], [c[0], y0, c[1], ...uv(u1, y0)], [c[0], yc, c[1], ...uv(u1, yc)], [a[0], ya, a[1], ...uv(u0, ya)], nx, 0, nz); };
  wall(brick, 0.6, g0, 0, (u, y) => [u / 32, y / 16]);
  // Panes fixed at their corners, thirteen across; the sixth and the eleventh show a round column behind them (r46). The
  // joints, the fittings and the columns are drawn: the skin has no frame.
  const lane = [4, 5, 6, 4, 5, 7, 6, 4, 5, 6, 7, 5, 4]; // cells of the facade, the seventh with the column
  lane.forEach((k, i) => { const p = g0 + i * MUSEUM_PANE[0]; wall(glass, p, p + MUSEUM_PANE[0], 0.4, (u, y) => [(k + (u - p) / MUSEUM_PANE[0]) / 8, (y + 0.21) / MUSEUM_PANE[1] / 4]); });
  fbox('plinth', g0, g1, o - 0.3, o + 0.06, 0, 0.4); { const q = F(g1 + 0.05, o - 0.1); addBox('dark', q[0], 0.4, q[1], 0.1, 0.24, hf(...q) - EDGE - 0.4, fa); }
  fbox('libFrame', 0.9, 28.3, o, 1.8, 3.75, 1.05, 'libFrame'); addCap('libFrame', [F(0.9, o), F(28.3, o), F(28.3, 1.8), F(0.9, 1.8)], 3.75, true);
  fbox('libFrame', 1.8, 6.4, -1.3, 0.6, 0, 3.75);
  for (const [y, h] of [[10, 2.4], [4.95, 2.1]]) { fbox('dark', 7.42, 8.48, o - 0.4, o + 0.02, y - 0.08, h + 0.16); fbox(pane, 7.5, 8.4, o - 0.4, o + 0.04, y, h); fbox('metal', 7.5, 8.4, o, o + 0.07, y + h * 0.48, 0.05); }
  // entrance under the end of the canopy
  for (const u of [17.6, 20.6]) fbox('trim:white', u - 0.12, u + 0.12, o, o + 0.5, 0, 2.9); fbox('trim:white', 17.48, 20.72, o, o + 0.5, 2.9, 0.24, 'trim:white'); fbox(pane, 17.7, 20.5, o, o + 0.08, 0.05, 2.85);
  const sign = { color: '#ffffff', metal: 0, family: '"Noto Sans SC", sans-serif', glow: '#fff2d0' };
  { const [x, z] = F(5.7, o + 0.07); addSign('药学博物馆', x, 13.3, z, nx, nz, 8.4, { ...sign, vertical: true, fs: 110, weight: 900 }); }
  { const [x, z] = F(4.2, o + 0.07), m = addSign('Pharmaceutical Museum', x, 11.6, z, nx, nz, 0.8, { ...sign, fs: 90, gap: 0.03, weight: 700 }); if (m) { m.scale.setScalar(8.2 / m.geometry.parameters.width); m.rotation.z = -Math.PI / 2; } } // the line beside it reads downwards (r46)

  // ---- brick wedge on the roof: level on top, its end towards the library full of windows (s15) ----
  {
    const s = F(17, -12.5), c = F(39, -2.6), e = F(43.6, -15.6), top = 19, [q] = [Math.hypot(e[0] - c[0], e[1] - c[1])], at = (u, d) => { const vx = (e[0] - c[0]) / q, vz = (e[1] - c[1]) / q, k = Math.sign(vx * ux + vz * uz) >= 0 ? 1 : -1; return [c[0] + vx * u - vz * d * k, c[1] + vz * u + vx * d * k]; };
    addSlopedPrism(brick, [s, c, e], 15.1, () => top, 'roof:mid');
    for (const [p, r] of [[0.06, 0.47], [0.53, 0.95]]) { const i = at(q * p, 0.05), j = at(q * r, 0.05), y = (v) => hf(...v) + 0.35, n = Math.round(q * (r - p) / 1.45) / 8, out = at(0, 1); K.buf(pane).quadO([i[0], y(i), i[1], 0, 0], [j[0], y(j), j[1], n, 0], [j[0], 18, j[1], n, 0.25], [i[0], 18, i[1], 0, 0.25], out[0] - c[0], 0, out[1] - c[1]); }
  }
  b.h = WEST + 0.6;
}
