// A wall with real holes in it, for faces whose few openings are read off photographs one by one.
// `at(u, o)` gives [x, z] for u metres along the wall and o metres out of it; `top` is a height or a function of u.
// holes: { u0, u1, y0, y1, deep }; y0 and y1 may be functions of u (a head that follows the roof). The reveals are `deep`
// metres long, 0 leaves them out. What closes the hole at the back is up to the caller.
export function pierced(K, key, at, u0, u1, y0, top, holes = [], { tile = 4, hit = true } = {}) {
  const B = K.buf(key), val = (q, u) => (typeof q === 'function' ? q(u) : q), a = at(u0, 0), b = at(u0, 1), nx = b[0] - a[0], nz = b[1] - a[1], e = at(u0 + 1, 0), tx = e[0] - a[0], tz = e[1] - a[1];
  const P = (u, y, o = 0, v = u) => { const [x, z] = at(u, o); return [x, y, z, v / tile, y / tile]; };
  const face = (p, q, lo, hi) => { const l = [val(lo, p), val(lo, q)], h = [val(hi, p), val(hi, q)]; if (h[0] - l[0] < 0.01 && h[1] - l[1] < 0.01) return; B.quadO(P(p, l[0]), P(q, l[1]), P(q, h[1]), P(p, h[0]), nx, 0, nz); };
  const cuts = [...new Set([u0, u1, ...holes.flatMap((h) => [h.u0, h.u1])])].filter((u) => u >= u0 && u <= u1).sort((p, q) => p - q);
  let from = u0;
  for (let i = 0; i < cuts.length - 1; i++) {
    const p = cuts[i], q = cuts[i + 1], m = (p + q) / 2, list = holes.filter((h) => h.u0 < m && h.u1 > m).sort((s, t) => val(s.y0, m) - val(t.y0, m)), next = i + 2 < cuts.length && !list.length && !holes.some((h) => h.u0 < (q + cuts[i + 2]) / 2 && h.u1 > (q + cuts[i + 2]) / 2);
    if (next) continue; // plain stretches run on
    let lo = y0; for (const h of list) { face(from, q, lo, h.y0); lo = h.y1; } face(from, q, lo, top); from = q;
  }
  for (const h of holes) if (h.deep) {
    const { u0: p, u1: q, deep: d } = h, l = [val(h.y0, p), val(h.y0, q)], t = [val(h.y1, p), val(h.y1, q)];
    B.quadO(P(p, l[0]), P(p, l[0], -d, p + d), P(p, t[0], -d, p + d), P(p, t[0]), tx, 0, tz); B.quadO(P(q, l[1]), P(q, l[1], -d, q + d), P(q, t[1], -d, q + d), P(q, t[1]), -tx, 0, -tz);
    const flat = (y, s) => { const g = (u, o, k) => { const [x, z] = at(u, o); return [x, y[k], z, u / tile, o / tile]; }; B.quadO(g(p, 0, 0), g(q, 0, 1), g(q, -d, 1), g(p, -d, 0), 0, s, 0); }; flat(t, -1); if (l[0] > y0 + 0.02) flat(l, 1);
  }
  if (hit) K.recWall(...at(u0, 0), ...at(u1, 0), y0, Math.max(val(top, u0), val(top, u1)));
}
