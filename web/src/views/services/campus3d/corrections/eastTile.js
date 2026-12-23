// Fronts and roofs of the tiled dormitories 文轩/文菁/文萃/文澜, after three photographs: the graduation of 2023 seen from
// the air (the clearest: bays, sloping white cheeks, slate over the balconies), the river from the south bridge and the
// yard at dawn. The top storey has a wide balcony in every bay; on the storeys below the balconies sit half a bay aside, under
// the strips of bare tiles, a railing between two solid parapets. Lower blocks carry two storeys less, by the same photographs and
// by their shadows on the satellite image (about 0.65 of the main slabs').
import { WIN } from './eastKit.js';

export const LOW_STOREYS = 4;
const D = 1.5, P = 0.28, white = 'dorm:frame', slate = 'roof:tileGrey';

// Height of the slate at v; +v is the balcony side. The wall goes up a little beyond the last storey, so that the white eave
// lies at the height read off the photographs: 19 m on the main slabs, a good 13 m on the low ones (+-1 m).
export function roofLine(s, h) {
  if (s.kind === 'lean') { const top = h.top, fall = (top - h.eave) / (s.W + D + 0.12); return (v) => top - (v + s.W / 2) * fall; }
  const rise = Math.min(2.5, s.W * 0.25), half = s.W / 2, rv = s.W * 0.1; return (v) => h.wall + rise - (v > rv ? (v - rv) / (half - rv) : (rv - v) / (half + rv)) * rise;
}
export const tileHeights = (s, fl, fh) => (s.kind === 'main' ? { fl, wall: fl * fh + 0.8 }
  : s.kind === 'low' ? { fl: LOW_STOREYS, wall: LOW_STOREYS * fh + 1.3 } : { fl: LOW_STOREYS, eave: LOW_STOREYS * fh + 0.4, top: (fl - 1) * fh - 0.1 });

// One bay's end of the roof: slate down to a white eave, a white cheek standing over it on either side.
function eave(K, F, a, z, w, y) {
  const o = w + D + 0.12, low = K.low, S = (u, v) => { const [x, q] = F.at(u, v); return [u, v, y(v), x / 8, q / 8]; }, E = y(o);
  F.quad(slate, S(a, w + 0.45), S(z, w + 0.45), S(z, o), S(a, o), [0, 0.5, 1]);
  F.quad(white, [a, o, E - 0.5, 0, 0], [z, o, E - 0.5, 1, 0], [z, o, E, 1, 0.12], [a, o, E, 0, 0.12], [0, 1, 0]);
  F.quad(white, [a, w, y(w) - 0.45, 0, 0], [z, w, y(w) - 0.45, 1, 0], [z, o, E - 0.5, 1, 0.4], [a, o, E - 0.5, 0, 0.4], [0, 0, -1]);
  for (const [u0, u1, out] of [[a - 0.02, a + P, 0], [z - P, z + 0.02, 1]]) {
    const v0 = w - 1.1, v1 = o + 0.05, t = 0.3, A = y(v0), B = y(v1), wall = (u, n) => F.quad(white, [u, v0, A - 0.1, 0, 0], [u, v1, B - 0.55, 0.7, 0], [u, v1, B + t, 0.7, 0.2], [u, v0, A + t, 0, 0.2], [n, 0, 0]);
    F.quad(white, [u0, v0, A + t, 0, 0], [u1, v0, A + t, 0.1, 0], [u1, v1, B + t, 0.1, 0.7], [u0, v1, B + t, 0, 0.7], [0, 0.4, 1]); F.quad(white, [u0, v1, B - 0.55, 0, 0], [u1, v1, B - 0.55, 0.1, 0], [u1, v1, B + t, 0.1, 0.2], [u0, v1, B + t, 0, 0.2], [0, 1, 0]);
    wall(out ? u1 : u0, out ? 1 : -1); if (!low) { wall(out ? u0 : u1, out ? -1 : 1); F.quad(white, [u0, v0, A, 0, 0], [u1, v0, A, 0.1, 0], [u1, v0, A + t, 0.1, 0.1], [u0, v0, A + t, 0, 0.1], [0, -1, 0]); }
  }
}

// `free(u)`: nothing stands in front of the wall at u; `over(u)`: a lean-to does, and the top storey looks out over it.
export function tileFront(K, F, s, key, H, fh, { free, over, ends }) {
  const y = roofLine(s, H), e = s.L / 2, w = s.W / 2, o = w + D, fl = H.fl, top = (fl - 1) * fh, low = K.low, packed = s.kind !== 'main', seed = Math.abs(Math.round(s.cx * 3 + s.cz * 7)), win = WIN.tile, done = [];
  const open = (a, z) => free(a) && free((a + z) / 2) && free(z), pane = (u, Y, W, Hh) => F.window(key, win, u, w + 0.02, Y, { W, H: Hh });
  const fin = (u, y1, W = P, f = 'flr') => F.box(white, u, u + W, w, o, 0, y1, f), slabAt = (a, z, Y, f = 'fdt') => F.box(white, a, z, w, o - 0.03, Y - 0.28, Y + 0.04, low ? f.replace('t', '') : f);
  const solid = (a, z, Y) => F.box(white, a, z, o - 0.14, o - 0.02, Y, Y + 1.25, low ? 'f' : 'fbt'), rail = (a, z, Y) => F.sheet('dorm:rail', a, z, o - 0.1, Y + 0.04, Y + 1.08, [0, 0.5, (z - a) / 2, 1]);
  const bars = (a, z) => { if (!low) F.box(white, a, z, o - 0.12, o - 0.02, 0, 0.5, 'ft'); F.sheet('dorm:rail', a, z, o - 0.06, low ? 0.05 : 0.5, fh - 0.28, [0, 0, (z - a) / 2, 0.5]); };
  const things = (a, z, Y, r) => { // a condenser on its shelf, washing
    if (r % 9 < (low ? 3 : 5)) { const m = r % 2 ? z - 0.5 : a + 0.5, g = o - 0.42, q = Y + 1.95; F.sheet('dorm:ac', m - 0.42, m + 0.42, g + 0.3, q, q + 0.58, [0, 0, 1, 1]); if (!low) { F.box(white, m - 0.42, m + 0.42, g, g + 0.3, q, q + 0.58, 'lr'); F.box(white, m - 0.5, m + 0.5, g - 0.05, g + 0.36, q - 0.07, q, 'fd'); } }
    if (!low && r % 4 === 1) { const c = r % 3; F.sheet('dorm:cloth', a + 0.1, Math.min(z - 0.1, a + 2.3), o - 0.45, Y + 1.35, Y + 2.5, [c % 2 * 0.5 + 0.004, (c >> 1) * 0.5, c % 2 * 0.5 + 0.496, (c >> 1) * 0.5 + 0.496]); }
  };
  const attic = (a, z, i) => { // top storey of a bay
    eave(K, F, a, z, w, y); const m = (a + z) / 2, W = z - a, r = seed + i * 13; rail(a + P, z - P, top); if (!packed) solid(m - W * 0.28, m + W * 0.28, top);
    for (const d of [-1, 1]) pane(m + d * W * 0.24, top + 0.12, Math.min(1.7, W * 0.32), 2.15); things(a + P, z - P, top, r); if (top <= 14) F.hit(a, z, w, o, top, H.fl * fh);
  };
  if (packed) {
    const n = Math.max(1, Math.round(s.L / 7.2)), d = s.L / n;
    for (let i = 0; i < n; i++) {
      const a = -e + i * d + 0.1, z = a + d - 0.2, m = (a + z) / 2, g = 0.55; if (!open(a, z)) continue; done.push([a - 0.1, z + 0.1]);
      attic(a, z, i); F.hit(a, z, w, o, 0, top); fin(a, y(o) - 0.4); fin(z - P, y(o) - 0.4); fin(m - g - 0.22, top - 0.28, 0.22); fin(m + g, top - 0.28, 0.22);
      for (let f = 0; f < fl; f++) {
        const Y = f * fh; if (f) slabAt(a, z, Y, f === fl - 1 && !packed ? 'fd' : 'fdt'); if (f === fl - 1) break;
        for (const [p, q, k] of [[a + P, m - g - 0.22, 0], [m + g + 0.22, z - P, 1]]) { if (f) { solid(p, q, Y); things(p, q, Y, seed + i * 13 + f * 7 + k * 3); } else bars(p, q); pane((p + q) / 2, Y + 0.95, Math.min(1.5, (q - p) * 0.7), 1.5); }
        rail(m - g, m + g, Y); pane(m, Y + 0.12, 0.85, 2.2);
      }
    }
  } else {
    const n = Math.max(1, Math.round((s.L - 2.7) / 6.9)), k = (s.L - 0.3) / (n * 6.9 + 2.4), B = 4.5 * k, S = 2.4 * k, N = 1.05 * k, A = (i) => -e + 0.15 + S + i * (B + S);
    for (let i = 0; i < n; i++) {
      const a = A(i), z = a + B, m = (a + z) / 2; if (!open(a, z)) continue; done.push([a, z]);
      attic(a, z, i); fin(a, y(o) - 0.4); fin(z - P, y(o) - 0.4); slabAt(a + N, z - N, top);
      for (let f = 0; f < fl - 1; f++) pane(m - B * 0.12, f * fh + 0.95, 0.95, 1.45);
    }
    for (let i = 0; i <= n; i++) { // balconies under the strips, a narrow piece of either neighbour included
      const a = i ? A(i - 1) + B : -e, z = i < n ? A(i) : e, u0 = i ? a - N : a, u1 = i < n ? z + N : z; if (!open(u0, u1)) continue; done.push([a, z]);
      F.hit(u0, u1, w, o, 0, top); if (i) fin(u0, top - 0.28, 0.22, low ? 'fl' : 'flr'); if (i < n) fin(u1 - 0.22, top - 0.28, 0.22, low ? 'fr' : 'flr'); if (!i) fin(-e, top - 0.28, 0.2); if (i === n) fin(e - 0.2, top - 0.28, 0.2);
      pane((a + z) / 2, top + 1, 0.85, 1.25);
      for (let f = 0; f < fl; f++) {
        const Y = f * fh, r = seed + i * 13 + f * 7; if (f) slabAt(u0, u1, Y); if (f === fl - 1) break;
        if (f) { rail(a, z, Y); things(a, z, Y, r); } else bars(a, z); pane((a + z) / 2, Y + 0.12, Math.min(1.7, (z - a) * 0.75), 2.3);
        for (const [p, q] of [i && [u0 + 0.22, a], i < n && [z, u1 - 0.22]].filter(Boolean)) { solid(p, q, Y); if (!low) pane((p + q) / 2, Y + 0.95, Math.min(0.7, (q - p) * 0.9), 1.45); }
      }
      for (const q of [i ? 0 : -1, i === n ? 1 : 0]) if (q && ends(q)) { // white wall closing the balconies on the gable, square openings in it (2023, dawn)
        const g = q * (e + 0.03); F.box(white, Math.min(g, q * e), Math.max(g, q * e), w - 1.5, o, 0, top + 0.04, q < 0 ? 'l' : 'r'); for (const f of [fl - 2, fl - 3]) F.window(key, win, q * (e + 0.05), w, f * fh + 0.9, { W: 1.5, H: 1.4, end: q });
      }
    }
  }
  for (let i = 0, n = Math.floor((s.L - 1) / 1.95), u; i < n; i++) { // what no balcony covers has plain windows
    u = -e + s.L * (i + 0.5) / n; if (done.some(([a, z]) => u > a - 0.8 && u < z + 0.8)) continue;
    if (free(u)) for (let f = 0; f < fl; f++) pane(u, f * fh + 0.95, 0.9, 1.45); else if (over(u)) pane(u, top + 0.95, 0.9, 1.35);
  }
}

// Slate leaning against the taller slab behind it.
export function leanRoof(K, F, s, key, wall, H) {
  const y = roofLine(s, H), e = s.L / 2, w = s.W / 2, f = w + 0.45, S = (u, v) => { const [x, q] = F.at(u, v); return [u, v, y(v), x / 8, q / 8]; };
  F.quad(slate, S(-e, -w), S(e, -w), S(e, f), S(-e, f), [0, 0.3, 1]); F.quad('trim:grey', [-e, f, y(f) - 0.3, 0, 0], [e, f, y(f) - 0.3, 1, 0], [e, f, y(f), 1, 0.1], [-e, f, y(f), 0, 0.1], [0, 1, 0]); F.quad('trim:grey', [-e, w, y(f) - 0.3, 0, 0], [e, w, y(f) - 0.3, 1, 0], [e, f, y(f) - 0.3, 1, 0.1], [-e, f, y(f) - 0.3, 0, 0.1], [0, 0, -1]);
  const eaveY = y(w); F.bare(key, -e, e, 0, w, 0, eaveY);
  for (const q of [-1, 1]) {
    F.bare(key, -e, e, -w, w, 0, eaveY - 0.4, q); const o = q * (e + 0.02), t = 0.3;
    F.quad(wall, [o, -w, eaveY - 0.4, 0, 0], [o, w, eaveY - 0.4, 1, 0], [o, w, eaveY + t, 1, 0.2], [o, -w, y(-w) + t, 0, 1], [q, 0, 0]);
    F.quad(wall, [o, -w, y(-w) + t, 0, 0], [o, f, y(f) + t, 1, 0], [o - q * 0.35, f, y(f) + t, 1, 0.1], [o - q * 0.35, -w, y(-w) + t, 0, 0.1], [0, 0.2, 1]);
    if (!K.low) F.quad(wall, [o - q * 0.35, -w, y(-w), 0, 0], [o - q * 0.35, f, y(f), 1, 0], [o - q * 0.35, f, y(f) + t, 1, 0.1], [o - q * 0.35, -w, y(-w) + t, 0, 0.1], [-q, 0, 0]);
  }
  return y;
}
