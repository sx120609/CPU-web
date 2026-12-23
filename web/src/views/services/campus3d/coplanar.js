// Two faces of different objects in one plane flicker: the depth buffer cannot tell them apart. The smaller one is moved
// out along its normal, by MAX_SHIFT at most, so that nothing visibly leaves its body. Only faces that really overlap are
// moved, and every heap of overlapping faces counts for itself: what happens at the other end of campus does not matter.
export const MAX_SHIFT = 0.025;
const FLUSH = 0.006; // farther apart than this the depth buffer sorts them by itself

// Overlap of two triangles in the plane, by more than a hair; edges that merely touch do not count.
function overlap(T, a, b, slack = 0.01) {
  for (const [p, q] of [[a, b], [b, a]]) for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3, k = (i + 2) % 3, ex = T[p + j * 2] - T[p + i * 2], ey = T[p + j * 2 + 1] - T[p + i * 2 + 1], l = Math.hypot(ex, ey); if (l < 1e-9) return false;
    const nx = -ey / l, ny = ex / l, at = (o, v) => (T[o + v * 2] - T[p + i * 2]) * nx + (T[o + v * 2 + 1] - T[p + i * 2 + 1]) * ny, side = Math.sign(at(p, k)) || 1;
    if (Math.max(at(q, 0) * side, at(q, 1) * side, at(q, 2) * side) < slack) return false;
  }
  return true;
}

// bufs: [{ p, n, o }], triangle soup with owners; still(i) -> true for a buffer whose faces stay (they still push others).
// Changes p in place and returns the largest shift.
export function separateCoplanar(bufs, still = () => false, cap = MAX_SHIFT) {
  // Slabs laid on the ground plane rise out of it. The lower ones rise more, but never past the higher ones.
  for (const { p, n } of bufs) for (let o = 0; o < p.length; o += 9) {
    if (n[o + 1] > 0.99 && Math.abs(p[o + 1]) < 0.05 && Math.abs(p[o + 4]) < 0.05 && Math.abs(p[o + 7]) < 0.05) for (const k of [1, 4, 7]) p[o + k] = 0.03 + 0.4 * p[o + k];
  }
  const planeOf = ({ p, n }, o) => {
    const nx = n[o], ny = n[o + 1], nz = n[o + 2], d = nx * p[o] + ny * p[o + 1] + nz * p[o + 2];
    return ((Math.round(nx * 40) + 40) * 81 + Math.round(ny * 40) + 40) * 81 + Math.round(nz * 40) + 40 + 531441 * (Math.round(d * 40) + 400000);
  };
  const first = new Map(), planes = new Map(), subOf = (bi, i) => bi * 100000 + bufs[bi].o[i] + 1;
  bufs.forEach((B, bi) => { for (let i = 0, o = 0; o < B.p.length; i++, o += 9) {
    const k = planeOf(B, o), sub = subOf(bi, i), f = first.get(k);
    if (f === undefined) first.set(k, sub); else if (f !== sub) planes.set(k, []);
  } });
  first.clear();
  bufs.forEach((B, bi) => { for (let i = 0, o = 0; o < B.p.length; i++, o += 9) planes.get(planeOf(B, o))?.push(bi, o, subOf(bi, i)); });
  let most = 0;
  for (const list of planes.values()) most = Math.max(most, settle(bufs, list, still, cap));
  return most;
}

function settle(bufs, list, still, cap) {
  const N = list.length / 3, T = new Float64Array(N * 6), dist = new Float64Array(N), lo = new Float64Array(N), hi = new Float64Array(N), v0 = new Float64Array(N), v1 = new Float64Array(N);
  const B0 = bufs[list[0]], o0 = list[1], [nx, ny, nz] = [B0.n[o0], B0.n[o0 + 1], B0.n[o0 + 2]];
  const h = Math.hypot(nx, nz), U = h > 0.1 ? [nz / h, 0, -nx / h] : [1, 0, 0], V = [ny * U[2] - nz * U[1], nz * U[0] - nx * U[2], nx * U[1] - ny * U[0]];
  for (let t = 0; t < N; t++) {
    const { p } = bufs[list[t * 3]], o = list[t * 3 + 1];
    for (let v = 0; v < 3; v++) { const x = p[o + v * 3], y = p[o + v * 3 + 1], z = p[o + v * 3 + 2]; T[t * 6 + v * 2] = x * U[0] + y * U[1] + z * U[2]; T[t * 6 + v * 2 + 1] = x * V[0] + y * V[1] + z * V[2]; dist[t] += (x * nx + y * ny + z * nz) / 3; }
    lo[t] = Math.min(T[t * 6], T[t * 6 + 2], T[t * 6 + 4]); hi[t] = Math.max(T[t * 6], T[t * 6 + 2], T[t * 6 + 4]);
    v0[t] = Math.min(T[t * 6 + 1], T[t * 6 + 3], T[t * 6 + 5]); v1[t] = Math.max(T[t * 6 + 1], T[t * 6 + 3], T[t * 6 + 5]);
  }
  const order = Array.from({ length: N }, (_, t) => t).sort((a, b) => lo[a] - lo[b]), pairs = []; let open = [];
  for (const t of order) {
    let k = 0;
    for (const s of open) {
      if (hi[s] <= lo[t] + 0.01) continue; open[k++] = s;
      if (list[s * 3 + 2] !== list[t * 3 + 2] && v0[s] < v1[t] - 0.01 && v0[t] < v1[s] - 0.01 && Math.abs(dist[s] - dist[t]) < FLUSH && overlap(T, s * 6, t * 6)) pairs.push(s, t);
    }
    open.length = k; open.push(t);
  }
  if (!pairs.length) return 0;
  // Triangles of one object that share a corner move together, or a quad would tear along its diagonal.
  const up = Int32Array.from({ length: N }, (_, t) => t), root = (t) => { while (up[t] !== t) t = up[t] = up[up[t]]; return t; }, corner = new Map();
  for (let t = 0; t < N; t++) for (let v = 0; v < 3; v++) {
    const k = `${list[t * 3 + 2]},${Math.round(T[t * 6 + v * 2] * 500)},${Math.round(T[t * 6 + v * 2 + 1] * 500)}`, s = corner.get(k);
    if (s === undefined) corner.set(k, t); else up[root(t)] = root(s);
  }
  const area = new Float64Array(N), near = new Map(), rank = new Map(), heap = new Map();
  for (let t = 0; t < N; t++) { const q = t * 6; area[root(t)] += Math.abs((T[q + 2] - T[q]) * (T[q + 5] - T[q + 1]) - (T[q + 3] - T[q + 1]) * (T[q + 4] - T[q])) / 2; }
  for (let i = 0; i < pairs.length; i += 2) { const a = root(pairs[i]), b = root(pairs[i + 1]); if (a === b) continue; if (!near.has(a)) near.set(a, new Set()); if (!near.has(b)) near.set(b, new Set()); near.get(a).add(b); near.get(b).add(a); }
  const fixed = (t) => still(list[t * 3]);
  const faces = [...near.keys()].sort((a, b) => fixed(b) - fixed(a) || area[b] - area[a] || a - b);
  for (const f of faces) { let r = 0; if (!fixed(f)) for (const g of near.get(f)) if (rank.has(g)) r = Math.max(r, rank.get(g) + 1); rank.set(f, r); }
  for (const f of faces) { // the highest rank in each heap sets the size of its steps
    if (heap.has(f)) continue; const all = [f]; heap.set(f, null); for (const g of all) for (const q of near.get(g)) if (!heap.has(q)) { heap.set(q, null); all.push(q); }
    const step = cap / Math.max(1, ...all.map((g) => rank.get(g))); for (const g of all) heap.set(g, step);
  }
  let most = 0;
  for (let t = 0; t < N; t++) {
    const f = root(t), off = (rank.get(f) || 0) * (heap.get(f) || 0); if (!off) continue; most = Math.max(most, off);
    const { p, n } = bufs[list[t * 3]], o = list[t * 3 + 1];
    for (let v = 0; v < 9; v += 3) { p[o + v] += n[o] * off; p[o + v + 1] += n[o + 1] * off; p[o + v + 2] += n[o + 2] * off; }
  }
  return most;
}
