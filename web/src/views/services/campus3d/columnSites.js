// What has already been built near the ground along the roller coaster, as a bitmap of half-metre cells: raised stones, kerbs,
// planters, steps, hedges, fences and pool rims. The coaster asks it before it sets a column down, so none of them needs
// listing by hand. Counted is every face that rises from the ground (a slab lying flat no higher than STEP may carry a foot,
// its edge may not) and every top between STEP and HEAD.
const N = 2, STEP = 0.25, HEAD = 3, C = 8;

// meshes: anything with `geometry` (position, optional index) in world coordinates; box: { x0, z0, x1, z1 }; path: the track as
// x, y, z, x, y, z ... Only what lies within `within` metres of it is looked at. Returns taken(x, z, reach in m).
export function builtNearGround(meshes, { x0, z0, x1, z1 }, path, within = 28) {
  const W = Math.ceil((x1 - x0) * N), H = Math.ceil((z1 - z0) * N), bits = new Uint8Array(W * H + 7 >> 3);
  const CW = Math.ceil((x1 - x0) / C), CH = Math.ceil((z1 - z0) / C), near = new Uint8Array(CW * CH), col = (x) => Math.max(0, Math.min(CW - 1, Math.floor((x - x0) / C))), row = (z) => Math.max(0, Math.min(CH - 1, Math.floor((z - z0) / C)));
  for (let i = 0; i < path.length; i += 3) for (let b = row(path[i + 2] - within), e = row(path[i + 2] + within); b <= e; b++) near.fill(1, b * CW + col(path[i] - within), b * CW + col(path[i] + within) + 1);
  const mark = (x, z) => { const i = Math.floor((x - x0) * N), j = Math.floor((z - z0) * N); if (i >= 0 && j >= 0 && i < W && j < H) { const q = j * W + i; bits[q >> 3] |= 1 << (q & 7); } };
  for (const { geometry: g } of meshes) {
    const P = g.attributes.position?.array, X = g.index?.array, n = X ? X.length : P ? P.length / 3 : 0;
    for (let o = 0; o + 2 < n; o += 3) {
      const a = (X ? X[o] : o) * 3, b = (X ? X[o + 1] : o + 1) * 3, c = (X ? X[o + 2] : o + 2) * 3, ya = P[a + 1], yb = P[b + 1], yc = P[c + 1];
      if (ya < 0.1 && yb < 0.1 && yc < 0.1 || ya > HEAD && yb > HEAD && yc > HEAD) continue;
      const ax = P[a], az = P[a + 2], bx = P[b], bz = P[b + 2], cx = P[c], cz = P[c + 2], xa = Math.min(ax, bx, cx), xb = Math.max(ax, bx, cx), za = Math.min(az, bz, cz), zb = Math.max(az, bz, cz);
      if (xb < x0 || xa > x1 || zb < z0 || za > z1) continue;
      const i0 = col(xa), i1 = col(xb), j0 = row(za), j1 = row(zb); let hit = false;
      for (let j = j0; j <= j1 && !hit; j++) for (let i = i0; i <= i1; i++) if (near[j * CW + i]) { hit = true; break; }
      if (!hit) continue;
      const ux = bx - ax, uy = yb - ya, uz = bz - az, vx = cx - ax, vy = yc - ya, vz = cz - az;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, level = Math.abs(ny) > 0.7 * Math.hypot(nx, ny, nz), least = level ? STEP : -1;
      if (level && ya < STEP && yb < STEP && yc < STEP) continue;
      const put = (s, t) => { const y = ya + uy * s + vy * t; if (y > least && y < HEAD) mark(ax + ux * s + vx * t, az + uz * s + vz * t); };
      // along the edges, then the cells whose middle lies on a face that covers ground
      const m = Math.ceil(Math.max(Math.hypot(ux, uz), Math.hypot(vx, vz), Math.hypot(vx - ux, vz - uz)) * N * 1.4) || 1;
      for (let k = 0; k <= m; k++) { const t = k / m; put(t, 0); put(0, t); put(1 - t, t); }
      if (Math.abs(ny) < 0.05) continue;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        if (!near[j * CW + i]) continue;
        const e0 = Math.max(xa, x0 + i * C), e1 = Math.min(xb, x0 + i * C + C), f1 = Math.min(zb, z0 + j * C + C);
        for (let z = Math.floor(Math.max(za, z0 + j * C) * N) / N + 0.5 / N; z < f1; z += 1 / N) for (let x = Math.floor(e0 * N) / N + 0.5 / N; x < e1; x += 1 / N) {
          const s = (vx * (z - az) - vz * (x - ax)) / ny, t = (uz * (x - ax) - ux * (z - az)) / ny; if (s >= 0 && t >= 0 && s + t <= 1) put(s, t);
        }
      }
    }
  }
  return (x, z, reach) => {
    const r = Math.ceil(reach * N), i0 = Math.floor((x - x0) * N), j0 = Math.floor((z - z0) * N);
    for (let j = Math.max(0, j0 - r); j <= Math.min(H - 1, j0 + r); j++) for (let i = Math.max(0, i0 - r); i <= Math.min(W - 1, i0 + r); i++) {
      const q = j * W + i; if (!(bits[q >> 3] >> (q & 7) & 1)) continue;
      const dx = Math.max(Math.abs(x0 + (i + 0.5) / N - x) - 0.5 / N, 0), dz = Math.max(Math.abs(z0 + (j + 0.5) / N - z) - 0.5 / N, 0); if (dx * dx + dz * dz < reach * reach) return true;
    }
    return false;
  };
}
