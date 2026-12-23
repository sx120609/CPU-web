// 文德苑 (G11), rebuilt from the satellite image of 2026-12: a bent slab along the south side and a lower wing round a court.
// Seven storeys: the lift list of 2026 (7 stops, 20 m of travel) and somebody who knows the campus. Outline +-3 m. The three
// storeys of the wing, the colour and the windows are estimates; there is no photograph of this building.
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
  K.block(b, { p: WING, h: WENDE_WING_STOREYS * b.cls.fh, cls: { fl: WENDE_WING_STOREYS } });
  K.block(b, { p: SLAB, h });
  b.h = h + 1.1;
}
export const wendeGround = [{ p: WENDE_COURT, fill: '#b5b2aa', tex: 'pave', hard: true }];
