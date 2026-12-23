// 文德苑 (G11), rebuilt from the satellite image of 2026-12: a bent slab along the south side and a lower wing round a court.
// Seven storeys: the lift list of 2026 (7 stops, 20 m of travel) and somebody who knows the campus. Outline +-3 m. The three
// storeys of the wing, the colour and the windows are estimates; there is no photograph of this building.
import { frame } from './eastKit.js';

const SLAB = [[378, -365], [386, -373], [404, -361], [446, -361], [445, -349], [396, -350]];
const WING = [[388, -371.7], [391.5, -381], [399, -387], [436.5, -387], [447, -377], [446, -361], [438, -361], [438, -371], [432, -377], [403, -377], [397, -365.7]];
const HULL = [[378, -365], [386, -373], [391.5, -381], [399, -387], [436.5, -387], [447, -377], [446, -361], [445, -349], [396, -350]];
export const WENDE_COURT = [[397, -365.7], [403, -377], [432, -377], [438, -371], [438, -361], [404, -361]];
export const WENDE_WING_STOREYS = 3;

export function wendeData(T) {
  T.building(553917100, { p: HULL, parts: [SLAB, WING], fl: 7, st: 'dormWhite', trim: 'trim:white', roof: 'roof:dark', hip: 0, src: 'sat', raise: raiseWende });
}
function raiseWende(K, b) {
  const h = b.cls.fl * b.cls.fh;
  K.block(b, { p: WING, doors: true, h: WENDE_WING_STOREYS * b.cls.fh, cls: { fl: WENDE_WING_STOREYS } });
  K.block(b, { p: SLAB, doors: true, h });
  // Doors: the main one in the south front, one from the slab into the court. Their places are estimates.
  for (const [p, q, t, main] of [[SLAB[4], SLAB[5], 0.5, true], [SLAB[3], SLAB[2], 0.42, false]]) {
    const F = frame(K, K.lerp(p[0], q[0], t), K.lerp(p[1], q[1], t), Math.atan2(p[1] - q[1], p[0] - q[0]) + (main ? 0 : Math.PI)), w = main ? 2.1 : 1.1, H = 2.75, step = main ? 1.6 : 0.8;
    F.box('trim:white', -w - 0.9, w + 0.9, -0.02, 0.1, 0, 2.86, 'flrt'); F.line('f:ribbonGlass', -w, w, 0.13, 0.15, H);
    for (const u of [-w, 0, w]) F.box('metal', u - 0.05, u + 0.05, 0.1, 0.2, 0.15, H, 'flr'); F.box('metal', -w - 0.05, w + 0.05, 0.1, 0.2, H, H + 0.1, 'fd'); F.box('metal', -w, w, 0.1, 0.17, 0.15, 0.3, 'ft');
    for (const u of [-0.16, 0.16]) F.box('trim:grey', u - 0.02, u + 0.02, 0.2, 0.25, 0.95, 1.45, 'flr');
    { const [x, z] = F.at(0, step), c = F.at(0, step * 0.95); K.addBox('stoneWarm', x, 0, z, 2 * w + 1.8, 2 * step, 0.14, F.ang); K.addBox('trim:white', c[0], 2.86, c[1], 2 * w + 1.8, 1.9 * step, 0.18, F.ang, 'trim:white'); F.box('trim:white', -w - 0.9, w + 0.9, 0, 1.9 * step, 2.86, 2.86, 'd'); }
    if (main) { for (const u of [-w - 0.6, w + 0.6]) { const [x, z] = F.at(u, 2.8); K.addCyl('metal', x, 0, z, 0.08, 2.86, 8); } K.light(F.at(-1.4, 1.8), F.at(1.4, 1.8), { r: 8, k: 0.6, soft: 3.4, high: 4.6 }); }
  }
  b.h = h + 1.1;
}
export const wendeGround = [{ p: [[417.4, -349.6], [423.6, -349.5], [423.5, -341.5], [417.3, -341.6]], fill: '#bdb9ae', tex: 'pave', hard: true }, { p: WENDE_COURT, fill: '#b5b2aa', tex: 'pave', hard: true }];
