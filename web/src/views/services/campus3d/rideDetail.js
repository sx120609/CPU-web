// A wide, moving seat sees much less of each crown than a still portrait.
// Distances are in metres. Keep thresholds deterministic for each plant so
// whole rows never change meshes at once. No change to positions or hitboxes.
const seats = {
  high: { detail: 68, horizon: 1150 },
  med:  { detail: 53, horizon: 900 },
  low:  { detail: 41, horizon: 730 },
};

export function rideTreeLimits(items, trees, species, quality) {
  const { detail, horizon } = seats[quality];
  const extent = Math.max(species.rx, species.ry * .78);
  const limits = new Float32Array(items.length * 2);
  for (let i = 0; i < items.length; ++i) {
    const t = trees[items[i]];
    const size = Math.max(.68, Math.min(1.12, .54 + extent * t.s * .115));
    const vary = .84 + .32 * t.r;
    const near = detail * (species.shrub ? .37 : size) * vary;
    const far = horizon * (species.shrub ? .28 : size) * vary;
    limits[2*i] = near * near;
    limits[2*i+1] = far * far;
  }
  return limits;
}

// The 40 m shore cells overestimate coverage, especially behind trees.
// Keep the last world-space projection between updates. Prefer a frame
// without a shadow pass, but never delay indefinitely on slow devices.
export function reuseRideMirror(area, age, shadowDue, current, previous) {
  const period = area < .02 ? 160 : area < .14 ? 80 : area < .48 ? 48 : area < .85 ? 30 : 0;
  if (age >= period && (!shadowDue || age >= Math.max(32, period + 22))) return false;

  // Never stretch a stale reflection across a hard cut or a banked turn.
  for (const i of [0, 8]) {
    const dot = current[i] * previous[i] + current[i+1] * previous[i+1] + current[i+2] * previous[i+2];
    if (dot < .987) return false;
  }
  const dx = current[12] - previous[12], dy = current[13] - previous[13], dz = current[14] - previous[14];
  return dx * dx + dy * dy + dz * dz < (area > .85 ? 1.4 : 36);
}
