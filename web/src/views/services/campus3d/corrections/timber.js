// Timber decks with an X-braced rail, brick-footed lantern pillars and benches: 校内河道 (r20, r32, s29) and the south bay of 镜湖 (s47).
import { greyBrick } from './facades-centre.js';

export const railWood = (K) => K.mat('timberRail', '#7a5340', { roughness: 0.85 });
const boards = (K) => {
  if (K.MAT.deckBoards) return 'deckBoards'; const s = K.low ? 256 : 512, c = K.mkCanvas(s, s), g = c.getContext('2d'), rn = K.mulberry(2207), n = 32, h = s / n;
  for (let i = 0; i < n; i++) { const v = 214 + rn() * 41 | 0; g.fillStyle = `rgb(${v},${v - 6},${v - 12})`; g.fillRect(0, i * h, s, h); g.fillStyle = 'rgba(30,18,10,.55)'; g.fillRect(0, i * h, s, Math.max(1, s / 512 * 2)); for (let k = 0; k < 3; k++) { g.fillStyle = `rgba(70,40,24,${rn() * 0.16})`; g.fillRect(rn() * s, i * h + rn() * h, s * 0.3, 1); } }
  return K.mat('deckBoards', '#8f7260', { map: K.canvasTex(c), roughness: 0.9 });
};
export const deckRing = (K, line, w) => K.offsetLine(line, w / 2).concat(K.offsetLine(line, -w / 2).reverse());

// Rail along a line: capped posts, two rails and a cross in every bay.
export function timberRail(K, line, y, { h = 1.05, bay = 2, cross = true } = {}) {
  const key = railWood(K), cum = K.cumLen(line), L = cum.at(-1), n = Math.max(1, Math.round(L / bay)), at = (k) => K.sampleAt(line, cum, L * k / n);
  for (let k = 0; k <= n; k++) {
    const q = at(k), a = Math.atan2(q.dz, q.dx); K.addBox(key, q.x, y - 0.3, q.z, 0.17, 0.17, h + 0.38, a, key); if (!K.low) K.addBox(key, q.x, y + h + 0.08, q.z, 0.23, 0.23, 0.05, a, key);
    if (k === n) break;
    const r = at(k + 1), P = (s, t) => [s.x, y + t, s.z];
    K.addBeam(key, P(q, h - 0.04), P(r, h - 0.04), 0.12); K.addBeam(key, P(q, 0.16), P(r, 0.16), 0.09);
    if (cross && !K.low) { K.addBeam(key, P(q, 0.2), P(r, h - 0.1), 0.07); K.addBeam(key, P(r, 0.2), P(q, h - 0.1), 0.07); }
    K.recWall(q.x, q.z, r.x, r.z, y - 0.3, y + h);
  }
}
export function timberFloor(K, ring, y) { const key = boards(K); K.addPrism(key, ring, y - 0.22, y, key); K.addCap(key, ring, y - 0.22, true); K.walk(ring, y); }
// Deck along a line, with posts down to the bed.
export function timberDeck(K, line, w, y, { rails = [-1, 1], posts = 4, ...rail } = {}) {
  const ring = deckRing(K, line, w), cum = K.cumLen(line); timberFloor(K, ring, y);
  for (let d = 1; d < cum.at(-1); d += posts) { const q = K.sampleAt(line, cum, d); for (const s of [-1, 1]) K.addCyl('concrete', q.x - q.dz * s * (w / 2 - 0.35), -1.2, q.z + q.dx * s * (w / 2 - 0.35), 0.13, y + 1, 6); }
  for (const s of rails) timberRail(K, K.offsetLine(line, s * (w / 2 - 0.1)), y, rail);
}
// Grey brick foot, white shaft, flat dark cap and a white lattice box hung on the side (dx, dz).
export function lanternPillar(K, x, z, dx, dz, h = 5.6) {
  const a = Math.atan2(dz, dx), brick = greyBrick(K), l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l;
  K.addBox(brick, x, -1, z, 1.15, 1.15, 3.1, a, 'stoneWarm'); K.addBox('trim:grey', x, 2.1, z, 1.24, 1.24, 0.1, a, 'trim:grey'); K.addBox('white', x, 2.2, z, 0.8, 0.8, h - 2.2, a);
  K.addBox('trim:grey', x, h, z, 1.05, 1.05, 0.14, a, 'trim:grey'); K.addBox('trim:grey', x, h + 0.14, z, 0.7, 0.7, 0.12, a, 'trim:grey');
  const bx = x + ux * 0.72, bz = z + uz * 0.72, y = 2.75, s = 0.86; K.addBox('dark', bx, y + 0.06, bz, s - 0.14, s - 0.14, s - 0.12, a, 'dark');
  const bar = (u, v, y0, L, W, H) => K.addBox('white', bx + ux * u - uz * v, y0, bz + uz * u + ux * v, L, W, H, a, 'white');
  if (K.low) { bar(0, 0, y, s - 0.08, s - 0.08, s); return; }
  for (const f of [0, 0.5, 1]) { bar(0, 0, y + (s - 0.09) * f, s, s, 0.09); K.addCap('white', K.rectPoly(bx, bz, s, s, a), y + (s - 0.09) * f, true); }
  for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) if (u || v) bar(u * (s / 2 - 0.05), v * (s / 2 - 0.05), y, 0.1, 0.1, s);
}
export function timberBench(K, x, z, a, y) {
  const key = railWood(K); K.addBox(key, x, y + 0.38, z, 1.5, 0.55, 0.12, a, key); K.addCap(key, K.rectPoly(x, z, 1.5, 0.55, a), y + 0.38, true); for (const s of [-1, 1]) K.addBox(key, x + Math.cos(a) * s * 0.55, y, z + Math.sin(a) * s * 0.55, 0.16, 0.45, 0.38, a);
}
