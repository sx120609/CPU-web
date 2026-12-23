// 学院实验楼 as one winding block: two V-shaped wings around glazed atria, joined by three rounded, banded pods that stand on
// columns over the plaza. Plan read off the 2026-12 satellite tile (about +-3 m); facades, open ground floor, the tall white
// walls that hide the roof plant, the plant itself and the plaza from the aerial photographs in the research folder (r14, u01,
// r07, s21). Heights were measured with cameras fitted to those photographs, about +-1 m. Which tank or duct stands where is
// near enough, not surveyed. Five floors of 4.3 m as before.
import { apron, dark, fans, finFacade, lit, panel, plazaPaving, podApron, redRelief, sawGlass, screen, slotFacade, terrace } from './facades-north.js';

const FH = 4.3, H = 5 * FH, TOP = H + 4;

// Plaza side, north to south. `band` is a rounded pod, `fins` the glazed front of an atrium.
const EAST = [
  ['band', [[-43.5, -677], [-46.4, -665], [-52.5, -655.4], [-63, -648.6], [-77, -644.2], [-91, -640.7]]],
  ['fins', [[-91, -640.7], [-99, -611]]],
  ['band', [[-99, -611], [-87.5, -602.6], [-79, -592.4], [-77, -581], [-81.5, -567], [-90.5, -554.6], [-105, -546.4], [-131, -543.5]]],
  ['fins', [[-131, -543.5], [-141.5, -516.5]]],
  ['band', [[-141.5, -516.5], [-128, -508.4], [-117.6, -496.6], [-112.6, -483], [-113, -472.6]]],
];
// The white slotted walls of the wings, on from the southern tip back round to the northern one.
const BACK = [[-113, -472.6], [-125, -472.6], [-160, -498], [-222.5, -520.5], [-212.5, -560], [-209.5, -565.8], [-204, -568], [-99, -568], [-99, -582], [-113, -594], [-188.6, -613],
  [-190.5, -615], [-190.5, -664], [-188.5, -666], [-97, -665.5], [-75, -672], [-53, -677], [-43.5, -677]];
const ATRIUM_N = [[-168, -642], [-105, -641], [-115.5, -612], [-171, -633]], ATRIUM_S = [[-194, -542], [-143, -547], [-152, -520], [-195, -537]];
// Walls inside the roof, as tall as the outer ones: along both sides of each atrium, running on into the louvred screens
// that curve round the plant on the pods (about 8 m in from the edge).
const INNER = [
  { wall: [[-180.5, -647], [-93, -647.5]], screen: [[-93, -647.5], [-79, -651.6], [-66.5, -656], [-58, -661.6], [-53.4, -669], [-51.8, -676.6]] },
  { wall: [[-190.2, -637.4], [-104, -604.6]], screen: [[-104, -604.6], [-94, -598], [-88.2, -590.5], [-88.4, -585.6], [-92, -583.4], [-98.6, -582.4]] },
  { wall: [[-203, -551.5], [-128, -551.5]], screen: [[-98.6, -567.8], [-94, -565.4], [-95.4, -561.2], [-101, -556.4], [-109, -553], [-128, -551.5]] },
  { wall: [[-217.6, -540.4], [-146, -509.6]], screen: [[-146, -509.6], [-133, -501.8], [-125, -492.2], [-121, -481.6], [-121.4, -473.2]] },
];
// Raised rooms with bare concrete slabs: the ends of the wings, and the stair heads before the pods.
const ROOMS = [
  [[-190.1, -665.6], [-180.5, -665.6], [-180.5, -647], [-190.1, -647]], [[-190.1, -637], [-180.5, -633.4], [-182.6, -611.8], [-188.4, -613.2], [-190.1, -615]],
  [[-209.2, -565.4], [-203.8, -567.6], [-200.5, -567.6], [-200.5, -551.5], [-214.2, -551.5]], [[-222, -520.8], [-217.3, -540], [-208.6, -536.4], [-212.8, -517.5]],
  [[-106.5, -647.4], [-104, -657.8], [-90, -654.6], [-92.5, -647.6]], [[-124, -597], [-119.6, -610], [-108, -605.8], [-113.4, -594.4]], [[-159.6, -498.6], [-155, -513], [-146, -509.2], [-149.4, -490.8]],
];
// Roof bays between a wall and a curved screen, and the direction of the plant in each.
const BAYS = [
  [[[-92.9, -665.9], [-52.3, -678.3], [-53, -667.8], [-60.1, -660], [-92.9, -648.2]], -0.3], [[[-112.5, -593.8], [-104.7, -602.3], [-91.6, -595.8], [-88.9, -587.9], [-92.9, -582.7], [-98.8, -582]], 0.62],
  [[[-109.9, -568.7], [-97.4, -568.7], [-92.8, -564.2], [-98, -560], [-109.9, -555]], 0.03], [[[-147.9, -494.7], [-145.2, -507.8], [-132.1, -500], [-121.7, -484.2], [-121, -471.1], [-125.6, -471.1]], 0.7],
];
const ANNEXE = [[-96.5, -667.4], [-90, -685], [-81.5, -682], [-83.8, -671.2]], TOWER = [[-163, -497], [-150, -492], [-155, -477], [-167, -481]], LINK = [[-125, -596], [-113, -593], [-119.5, -568], [-133, -568]];

// Paving: past the lawn crescents of the pods up to the granite before the glazed fronts, with a strip north-east to the road
// and one south-west to the stair tower.
export const PLAZA = [[-85.2, -633], [-68, -638], [-52, -642.2], [-46.2, -643.4], [-38.5, -659], [-22, -688], [-18, -699], [-19, -710.4], [-10, -711.6], [-13, -700], [-17, -688.5], [-33, -659], [-40.2, -641.5], [-42.6, -635], [-47, -625], [-49, -611], [-43, -602], [-35, -593], [-29, -582], [-27.5, -570], [-31, -556], [-38, -546], [-48, -538], [-57, -523], [-60, -508], [-58, -498], [-52, -490], [-35, -480], [-20, -470],
  [-11, -457], [-6, -444], [-11, -440], [-15.5, -455], [-27, -469], [-42, -474.4], [-58, -472.4], [-72, -467.4], [-85, -461.4], [-96, -459], [-113, -458.8], [-132, -460], [-151, -462.6], [-151, -469], [-132, -466], [-114, -463.4], [-104.4, -464.6], [-103, -472], [-103, -482], [-105, -492.5], [-110, -503], [-117, -511], [-124.8, -516], [-119.6, -536.2], [-104, -538], [-91.5, -542.6], [-82, -551.4], [-77.4, -560], [-79.4, -566.5], [-76.4, -575.4], [-71.4, -580.6], [-69.6, -590], [-71.8, -601], [-79.5, -611], [-92, -616.4]];
const APRONS = [[[-91.2, -640.4], [-99.4, -611.4], [-91.6, -615.8], [-84.8, -633.4]], [[-131.2, -543.2], [-141.6, -516.8], [-124.4, -515.6], [-119.2, -536.6]]];
const GROVE = [[-98, -490], [-88, -500], [-73, -501], [-61, -493], [-56, -485], [-62, -477], [-78, -467], [-90, -467], [-98, -478]], BED = [[-111, -518], [-106, -529], [-97, -534], [-95, -529], [-100, -517], [-101, -510], [-107, -510]];
const oval = (cx, cz, a, b, ang) => Array.from({ length: 40 }, (_, i) => { const t = i / 20 * Math.PI, u = Math.cos(t) * a, v = Math.sin(t) * b; return [cx + u * Math.cos(ang) - v * Math.sin(ang), cz + u * Math.sin(ang) + v * Math.cos(ang)]; });
export const plazaIslands = (T) => ({ oval: oval(-63, -618, 12, 5, -1.22), lawn: oval(-79.5, -520, 14, 13, 0), bed: T.chaikin(BED, 2), grove: T.chaikin(GROVE, 2) });
export const plazaRing = (T) => T.chaikin(PLAZA, 2);
// Low planted arcs in the paving, and the red wall that ends them.
const ARCS = [[[-48, -580], [-45, -572], [-44, -566], [-48, -558]], [[-39, -577], [-37, -568], [-39, -556], [-46, -548], [-55, -543]], [[-42, -592], [-36, -585], [-32, -573]], [[-33, -560], [-37, -551], [-43, -544]]], RED_WALL = [[-48, -533], [-54, -526], [-59, -510]];
// Slim posts with a blue-white strip at the edges of the paving, read off r14.
const POSTS = [[-101.6, -508.5], [-94.6, -494], [-77, -507.2], [-97.4, -534.4], [-76.2, -575.2], [-45.6, -537], [-60.8, -632.2], [-70.6, -610.4], [-46, -616.4], [-32.2, -665.4], [-126, -458.8], [-148, -471.6], [-21, -468]];

function curve(K, pts, step = 2.2) {
  const c = new K.THREE.CatmullRomCurve3(pts.map(([x, z]) => new K.THREE.Vector3(x, 0, z)), false, 'centripetal');
  return c.getSpacedPoints(Math.max(2, Math.ceil(c.getLength() / step))).map((p) => [p.x, p.z]);
}
let shape = null;
export function xueyuanShape(K) {
  if (shape) return shape;
  const runs = EAST.map(([kind, pts]) => [kind, kind === 'band' ? curve(K, pts) : pts]);
  const east = runs.flatMap(([, p], i) => (i ? p.slice(1) : p));
  return (shape = { runs, east, outline: east.concat(BACK.slice(1, -1)) });
}

// K here is the kit of buildXueyuan in app.js: buffers, collision and the usual builders, with the building as owner.
export function raiseXueyuan(K, b) {
  const { runs, east, outline } = xueyuanShape(K), { buf, recWall, low, roofKit: R } = K, rn = K.mulberry(20261223), more = K.mulberry(20270103);
  const PANEL = panel(K), DARK = dark(K), ROOF = terrace(K), SLAB = R.skinKey('roof:warm'), SCREEN = screen(K), SLOT = slotFacade(K), FINS = finFacade(K);
  // Upright strip along an open line. Outside is on the left hand walking the outline, hence the default normal.
  const wall = (key, line, y0, y1, { back = false, hit = true, su = 4, sv = 4 } = {}) => {
    if (key.startsWith('f:')) { K.facadeLine(key, line, y0, y1, { back, hit, abs: true }); return; }
    const B = buf(key); let d = 0;
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i], c = line[i + 1], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz); if (l < 0.02) continue;
      const s = back ? -1 : 1; if (hit) recWall(a[0], a[1], c[0], c[1], y0, y1);
      B.quadO([a[0], y0, a[1], d / su, 0], [c[0], y0, c[1], (d + l) / su, 0], [c[0], y1, c[1], (d + l) / su, (y1 - y0) / sv], [a[0], y1, a[1], d / su, (y1 - y0) / sv], dz / l * s, 0, -dx / l * s);
      d += l;
    }
  };
  const shelf = (key, a, c, y, up = 1) => { const B = buf(key); for (let i = 0; i < a.length - 1; i++) B.quadO(...[a[i], a[i + 1], c[i + 1], c[i]].map((q) => [q[0], y, q[1], q[0] / 8, q[1] / 8]), 0, up, 0); };
  const inward = (line, d) => K.offsetLine(line, d); // lines are walked clockwise on the map, so an inward offset is positive
  const unit = (a, c) => { const l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; return [(c[0] - a[0]) / l, (c[1] - a[1]) / l, l]; }, on = (a, u, t, v = 0) => [a[0] + u[0] * t - u[1] * v, a[1] + u[1] * t + u[0] * v];
  const upright = (key, a, c, y0, y1) => { const [ux, uz] = unit(a, c), B = buf(key); B.quadO([a[0], y0, a[1], 0, 0], [c[0], y0, c[1], 0.1, 0], [c[0], y1, c[1], 0.1, 1], [a[0], y1, a[1], 0, 1], uz, 0, -ux); };
  // A free wall seen from both sides, with a coping.
  const thick = (line, y0, y1, t, key = PANEL, opt = {}) => {
    const inn = inward(line, t), n = line.length - 1; wall(key, line, y0, y1, { hit: false, ...opt }); wall(key, inn, y0, y1, { back: true, hit: false, ...opt }); shelf('trim:white', line, inn, y1);
    upright(PANEL, inn[0], line[0], y0, y1); upright(PANEL, line[n], inn[n], y0, y1);
  };

  // ---- wings: windows in four rows above each other, a plain band that hides the plant, a closed ground floor ----
  const T = 0.35, holes = { 13: [[8.5, 28], [48, 27]] }; // recessed openings in the long north wall, in metres from its west end (s21)
  // the wall stands half a metre before the end of each pod, behind a dark recess
  const tipS = [-118.4, -472.1], tipN = [-49, -677.5], back = [tipS, [-125.2, -472.1], ...BACK.slice(2, -2), [-53, -677.5], tipN];
  for (let i = 0; i < back.length - 1; i++) {
    const a = back[i], c = back[i + 1], u = unit(a, c), L = u[2], open = holes[i] || [];
    const solid0 = i === 13 || i === 6 ? 8 : 0, solid1 = [2, 9].includes(i) ? 8 : 0;
    const n = Math.max(0, Math.floor((L - solid0 - solid1 - 0.6) / 3.4 + 0.01)), from = solid0 + (L - solid0 - solid1 - n * 3.4) / 2, to = from + n * 3.4;
    const plain = (t0, t1, y0, y1) => { if (t1 - t0 > 0.02) wall(PANEL, [on(a, u, t0), on(a, u, t1)], y0, y1, { hit: false }); };
    if (n) wall(SLOT, [on(a, u, from), on(a, u, to)], FH, H, { hit: false }); plain(0, from, FH, H); plain(to, L, FH, H);
    // one column of windows in the solid end of a wing
    for (const [t0, len] of [[0, solid0], [L - solid1, solid1]]) if (len) wall(SLOT, [on(a, u, t0 + 3, -0.04), on(a, u, t0 + 6.4, -0.04)], FH, H, { hit: false });
    let t = 0;
    for (const [o, w] of open) {
      plain(t, o, 0.3, FH); plain(o, o + w, 3.2, FH); const p = on(a, u, o), q = on(a, u, o + w), r = on(a, u, o, 1.6), s = on(a, u, o + w, 1.6);
      wall(DARK, [r, s], 0, 3.2, { hit: false }); upright(PANEL, p, r, 0, 3.2); upright(PANEL, s, q, 0, 3.2); shelf('trim:grey', [p, q], [r, s], 3.2, -1);
      for (let k = 1; k * 4.5 < w; k++) { const m = on(a, u, o + k * 4.5, 0.4); K.addBox('trim:grey', m[0], 0, m[1], 0.4, 0.4, 3.2, Math.atan2(u[1], u[0])); }
      t = o + w;
    }
    plain(t, L, 0.3, FH);
    if (!open.length) wall('granite', [on(a, u, 0, -0.08), on(a, u, L, -0.08)], 0, 0.3, { hit: false }), shelf('granite', [on(a, u, 0, -0.08), on(a, u, L, -0.08)], [a, c], 0.3);
    recWall(...a, ...c, 0, TOP);
  }
  wall(PANEL, back, H, TOP, { hit: false }); const inBack = inward(back, T); wall(PANEL, inBack, H, TOP, { back: true, hit: false }); shelf('trim:white', back, inBack, TOP);
  // both ends of the wall: a slab half a metre thick with the dark recess behind it
  for (const [p, s] of [[tipS, 1], [tipN, -1]]) {
    const q = [p[0], p[1] - s * 0.5], e = [p[0] + 1.3, p[1] - s * 0.5]; upright(PANEL, s > 0 ? q : p, s > 0 ? p : q, 0, TOP);
    const m = [p[0], p[1] - s * 1.6], w = [e[0], p[1] - s * 1.6]; wall(DARK, s > 0 ? [w, m] : [m, w], 0, TOP - 0.4, { hit: false }); upright(DARK, ...(s > 0 ? [m, q] : [q, m]), 0, TOP - 0.4); upright(DARK, ...(s > 0 ? [e, w] : [w, e]), 0, TOP - 0.4);
    recWall(...p, ...m, 0, TOP); recWall(...m, ...w, 0, TOP);
  }
  K.addCap(ROOF, outline, H, false, []);

  // ---- pods and glazed fronts over the open ground floor ----
  const inner = inward(east, 4.6), close = (p, axis, v) => { const q = [...p]; q[axis] = v; return q; };
  const ground = [close(inner[0], 1, -676), ...inner, close(inner[inner.length - 1], 1, -473.6)];
  wall(FINS, ground, 0, FH - 0.28);
  for (const [kind, line] of runs) {
    if (kind === 'fins') {
      const fascia = inward(line, -1.1), cap = inward(line, 0.4), foot = inward(line, 4.7), [ux, uz, L] = unit(...line);
      shelf('trim:white', line, foot, FH - 0.4, -1);
      wall(FINS, line, FH, H, { hit: false }); wall(DARK, line, H, TOP - 0.35, { hit: false }); wall('trim:white', line, TOP - 0.35, TOP, { hit: false }); wall(PANEL, cap, H, TOP, { back: true, hit: false }); shelf('trim:white', line, cap, TOP);
      wall('trim:white', fascia, FH - 0.5, FH + 0.05, { hit: false }); shelf('trim:white', fascia, line, FH + 0.05); shelf('trim:white', fascia, line, FH - 0.5, -1); recWall(...line[0], ...line[1], FH - 0.5, TOP);
      fins([line[0][0], line[0][1]], [ux, uz], L, FH + 0.05, TOP); continue;
    }
    // the bands turn the corner at the two tips and run on for 3.5 m
    const tip = line === runs[0][1] ? [[-47.6, -677], ...line] : line === runs[4][1] ? [...line, [-117, -472.6]] : line;
    const pod = K.ribbonWall(tip, 0, 5, { fh: FH, sill: 1.35, head: 0.4, ground: 'open', band: 1.4, recess: 0.3, roofY: H, transom: 0.5, panel: '#dbe2e1', glass: ['#36454f', '#71828b'], mull: '#aeb9bd', lit: 0.3, fin: 0.12, lip: 0.1 }); lit(K, 'rw:panel#dbe2e1');
    shelf('trim:white', pod.inner, inward(tip, 4.7), FH - 0.29, -1);
    if (!low) { const rail = inward(line, 1.1); for (let i = 0; i < rail.length - 1; i++) { K.addBeam('white', [rail[i][0], H + 1.9, rail[i][1]], [rail[i + 1][0], H + 1.9, rail[i + 1][1]], 0.05); if (i % 2) K.addBeam('white', [rail[i][0], H, rail[i][1]], [rail[i][0], H + 1.9, rail[i][1]], 0.05); } }
  }
  const feet = inward(east, 1.5), cum = K.cumLen(feet), L0 = cum[cum.length - 1];
  for (let t = 2.4; t < L0; t += 8.2) { const q = K.sampleAt(feet, cum, t); K.addCyl('white', q.x, 0.06, q.z, 0.36, FH - 0.46, low ? 8 : 12); }
  // thin fins before the dark glass: 8 cm wide, 35 cm deep, every 1.35 m
  function fins(a, u, L, y0, y1) {
    if (low) return; const B = buf('trim:white'), n = Math.round(L / 1.35), nx = u[1], nz = -u[0], P = (t, d, y) => [a[0] + u[0] * t + nx * d, y, a[1] + u[1] * t + nz * d];
    for (let i = 0; i <= n; i++) {
      const t = L * i / n, s = t - 0.04, e = t + 0.04, d = 0.35;
      B.quadO(P(s, d, y0), P(e, d, y0), P(e, d, y1), P(s, d, y1), nx, 0, nz); B.quadO(P(s, 0, y0), P(s, d, y0), P(s, d, y1), P(s, 0, y1), -u[0], 0, -u[1]); B.quadO(P(e, 0, y0), P(e, d, y0), P(e, d, y1), P(e, 0, y1), u[0], 0, u[1]);
      B.quadO(P(s, 0, y1), P(e, 0, y1), P(e, d, y1), P(s, d, y1), 0, 1, 0);
    }
  }

  // ---- roof: tall inner walls, louvred screens with a braced frame behind, raised rooms ----
  INNER.forEach(({ wall: w, screen: q }) => {
    thick(w, H, TOP, 0.35); const line = curve(K, q, low ? 3.4 : 2.4); thick(line, H, TOP, 0.12, SCREEN, { su: 3, sv: 4 });
    if (low) return;
    const inn = inward(line, 1.1), c = K.cumLen(inn), len = c[c.length - 1], n = Math.round(len / 2.6);
    for (let i = 0; i < n; i++) { const p = K.sampleAt(inn, c, len * i / n), r = K.sampleAt(inn, c, len * (i + 1) / n), y = [H + 0.1, TOP - 0.3]; K.addBeam('white', [p.x, y[i % 2], p.z], [r.x, y[(i + 1) % 2], r.z], 0.1); K.addBeam('white', [p.x, y[1], p.z], [r.x, y[1], r.z], 0.1); }
  });
  // the edge of the middle pod towards the court between the wings
  thick([[-98.8, -568], [-98.8, -582]], H, H + 1.4, 0.3);
  const cw = (p) => (K.pArea(p) > 0 ? p : [...p].reverse()), ring = (p) => p.concat([p[0]]);
  for (const q of ROOMS) { const p = cw(q); K.addWalls(PANEL, p, H, H + 3.5); K.addCap(SLAB, p, H + 3.3); K.addParapet('trim:white', p, H + 3.3, 0.22, 0.24); }
  // a door in each of them
  for (const [x, z, a] of [[-180.4, -656, 0], [-181.3, -622, 0.1], [-200.4, -560, 0], [-210, -529, 0.36], [-104.6, -652.6, 0.24], [-120.6, -604, 0.4], [-152.8, -500.6, 1.2]]) K.addBox('trim:dark', x, H, z, 0.12, 1.2, 2.2, a);

  // northern atrium: twelve teeth with their high edge and white back to the west, blue glass falling to the east
  const across = (Q, t) => [[K.lerp(Q[0][0], Q[1][0], t), K.lerp(Q[0][1], Q[1][1], t)], [K.lerp(Q[3][0], Q[2][0], t), K.lerp(Q[3][1], Q[2][1], t)]];
  const sky = buf(sawGlass(K)), rib = buf(PANEL), teeth = 12, y0 = H + 0.6, y1 = H + 2.7;
  for (let i = 0; i < teeth; i++) {
    const [a, d] = across(ATRIUM_N, (i + 0.02) / teeth), [e, g] = across(ATRIUM_N, (i + 0.98) / teeth), W = Math.hypot(a[0] - d[0], a[1] - d[1]) / 4.4;
    sky.quadO([a[0], y1, a[1], 0, 1], [d[0], y1, d[1], W, 1], [g[0], y0, g[1], W, 0], [e[0], y0, e[1], 0, 0], 0.4, 1, 0);
    rib.quadO([a[0], H, a[1], 0, 0], [d[0], H, d[1], W, 0], [d[0], y1, d[1], W, 0.6], [a[0], y1, a[1], 0, 0.6], -1, 0, 0);
    rib.quadO([e[0], H, e[1], 0, 0], [g[0], H, g[1], W, 0], [g[0], y0, g[1], W, 0.14], [e[0], y0, e[1], 0, 0.14], 1, 0, 0);
    for (const [p, q, s] of [[a, e, -1], [d, g, 1]]) rib.quadO([p[0], H, p[1], 0, 0], [q[0], H, q[1], 1, 0], [q[0], y0, q[1], 1, 0.14], [p[0], y1, p[1], 0, 0.6], 0, 0, s);
    if (!low) K.addBeam('white', [a[0], y1 + 0.03, a[1]], [d[0], y1 + 0.03, d[1]], 0.12);
  }
  // southern one: ten rails of tilted rooflights along the south wall, pale on one side and dark on the other
  {
    const [o, , e, s] = [ATRIUM_S[0], ATRIUM_S[1], ATRIUM_S[2], ATRIUM_S[3]], u = unit(s, e), Q = ATRIUM_S, pale = buf(K.mat('xy:light', '#bdb3b5', { roughness: 0.75 })), dk = buf('trim:dark'), depth = 27, rows = 10; void o;
    for (let r = 0; r < rows; r++) {
      const v = -(0.4 + r * depth / rows), w = 1.9, hit = [];
      for (let i = 0; i < 4; i++) { const p = Q[i], q = Q[(i + 1) % 4], f = (c) => (c[0] - s[0]) * -u[1] + (c[1] - s[1]) * u[0], a = f(p) - (v - w / 2), c = f(q) - (v - w / 2); if (a * c < 0) { const k = a / (a - c), x = K.lerp(p[0], q[0], k), z = K.lerp(p[1], q[1], k); hit.push((x - s[0]) * u[0] + (z - s[1]) * u[1]); } }
      if (hit.length < 2) continue; const [t0, t1] = [Math.min(...hit), Math.max(...hit)];
      K.addBeam('trim:grey', [...on(s, u, t0, v + 0.25)].reduce((q, c, i) => (i ? [q[0], H + 0.55, c] : [c]), []), [...on(s, u, t1, v + 0.25)].reduce((q, c, i) => (i ? [q[0], H + 0.55, c] : [c]), []), 0.18);
      for (let t = t0 + 0.3; t + 3 < t1 + 0.6; t += 3.35) {
        const P = (dt, dv, y) => { const q = on(s, u, t + dt, v + dv); return [q[0], y, q[1]]; }, lo = H + 0.6, hi = H + 1.7;
        pale.quadO(P(0.85, 0, hi), P(0.85, -w, hi), P(2.45, -w, lo), P(2.45, 0, lo), u[0], 1, u[1]); dk.quadO(P(0, 0, lo), P(0, -w, lo), P(0.85, -w, hi), P(0.85, 0, hi), -u[0], 0.4, -u[1]);
        pale.quadO(P(0, 0, lo), P(0.85, 0, hi), P(2.45, 0, lo), P(1.2, 0, lo), -u[1], 0, u[0]); if (!low) pale.quadO(P(0, -w, lo), P(0.85, -w, hi), P(2.45, -w, lo), P(1.2, -w, lo), u[1], 0, -u[0]);
      }
    }
  }
  const pipe = (pts, w = 0.3) => R.run(pts.map(([x, z, y = 0.5]) => [x, H + y, z]), w, 0, { bend: 0.6 });
  for (const o of low ? [0] : [0, 0.6]) { pipe([[-199, -548.4 + o], [-141, -548.6 + o], [-139, -546 + o]]); pipe([[-203, -537.8 + o], [-150, -515 + o], [-146, -516.6 + o]]); pipe([[-178, -645.4 + o], [-106, -645 + o]]); pipe([[-176, -634.4 - o], [-116, -610.6 - o]]); }

  // ---- plant ----
  // One wing: a round duct that jogs from side to side, tanks in pairs hung on it, a stack every 14 m, small units between.
  const tank = (x, z, tint) => R.place('tank', x, H, z, rn() * 6, [0.92, 0.95, 0.92], tint);
  // `add` puts a part only where nothing stands yet, clear of the walls and screens; it tries a step to either side first.
  const fill = [], WALLS = [...INNER.flatMap((q) => [q.wall, curve(K, q.screen)]), BACK, ...ROOMS.map((q) => q.concat([q[0]]))].flatMap((l) => l.slice(1).map((e, i) => [l[i], e]));
  const plot = (kind, x, z, g, s) => { const [l, w] = R.SIZE[kind], [sx, , sz] = Array.isArray(s) ? s : [s, s, s]; return K.rectPoly(x, z, l * sx + 0.1, w * sz + 0.1, g); };
  const apart = (A, B) => [A, B].some((Q) => Q.some((a, i) => { const e = Q[(i + 1) % Q.length], f = (p) => p.map((v) => (v[0] - a[0]) * (e[1] - a[1]) - (v[1] - a[1]) * (e[0] - a[0])), u = f(A), v = f(B); return Math.max(...u) < Math.min(...v) || Math.max(...v) < Math.min(...u); }));
  const add = (kind, x, z, g, s, tint) => [0, 0.7, -0.7].some((d) => {
    const px = x + Math.cos(g) * d, pz = z + Math.sin(g) * d, q = plot(kind, px, pz, g, s), near = R.LIST.filter((e) => e[0] !== 'run' && Math.abs(e[2] - H) < 1 && Math.hypot(e[1] - px, e[3] - pz) < 5);
    return q.every((c) => K.pip(...c, outline)) && WALLS.every(([a, b]) => Math.hypot((a[0] + b[0]) / 2 - px, (a[1] + b[1]) / 2 - pz) > Math.hypot(b[0] - a[0], b[1] - a[1]) / 2 + 3 || apart(q, [a, b])) && near.every((e) => apart(q, plot(e[0], e[1], e[3], e[4], [e[5], e[6], e[7]]))) && R.place(kind, px, H, pz, g, s, tint);
  });
  const wing = (a, c, half) => {
    const u = unit(a, c), L = u[2], y = H + 3.2, P = (t, v, h = y) => { const q = on(a, u, t, v); return [q[0], h, q[1]]; }, w = typeof half === 'function' ? half : () => half, jog = (k) => (k % 2 ? 0.3 : -0.3);
    let side = 0; const trunk = [P(0.6, jog(0) * w(0))];
    for (let t = 9; t < L - 4; t += 9) { side++; trunk.push(P(t, jog(side - 1) * w(t)), P(t, jog(side) * w(t))); }
    trunk.push(P(L - 0.6, jog(side) * w(L))); R.run(trunk, 0.9, 0, { bend: 0.7, tint: 1.04 });
    const at = (t) => jog(Math.min(side, Math.floor(t / 9))) * w(t);
    let k = 0;
    for (let t = 2; t < L - 1; t += 4.5, k++) for (const s of [-1, 1]) {
      const v = s * (w(t) - 1.5), q = P(t + (s > 0 ? 0.6 : 0), v), r = rn();
      if (r < 0.8 && tank(q[0], q[2], 0.96 + rn() * 0.08)) { const f = P(t + (s > 0 ? 0.6 : 0), at(t)); if (low) R.run([f, q], 0.7, 0, { bend: 0.4 }); else R.run([f, q, [q[0], H + 2.7, q[2]]], 0.72, 0, { bend: 0.8, tint: 1.02 }); }
      else R.place(r < 0.92 ? 'ahu' : 'vent', q[0], H, q[2], Math.atan2(u[1], u[0]), 0.8, 1);
      if (k % 2 === (s > 0 ? 1 : 0)) { const m = P(t + 2.3, s * (w(t) - 1.2) * (0.5 + rn() * 0.5)); if (rn() < 0.14) K.addBox('roof:metalBlue', m[0], H, m[2], 1.3, 1, 0.9, rn() * 3); else R.place('vrf', m[0], H, m[2], Math.atan2(u[1], u[0]) + (rn() < 0.5 ? 0 : 1.57), [1.1, 0.85, 1.1], 0.8 + rn() * 0.2); }
    }
    for (let t = 6; t < L - 2; t += 14) { const v = -at(t) * 0.5, q = P(t, v); if (R.place('stack', q[0], H, q[2], 0, [0.8, 1.12, 0.8], 0.98)) R.run([P(t, at(t)), [q[0], y, q[2]]], 0.8, 0, { bend: 0.3 }); }
    // the gaps between: smaller tanks, outdoor units and vents, by a sequence of their own once everything else stands
    fill.push(() => { for (let t = 2, i = 0; t < L - 1; t += low ? 6.4 : 2.1, i++) for (const s of [-1, 1]) {
      const g = Math.atan2(u[1], u[0]), q = P(t, s * (w(t) - 1.4)), m = P(t + 0.6, s * (w(t) - 3.5)), z = 0.6 + more() * 0.16, r = more();
      if (r < 0.7 && add('tank', q[0], q[2], g, [z, 0.7 + more() * 0.14, z], 0.9 + more() * 0.12)) { if (!low) R.run([[q[0], H + 2, q[2]], P(t, s * (w(t) - 2.7), H + 2), P(t, s * (w(t) - 2.7), H + 0.3)], 0.32, 0, { bend: 0.4 }); }
      else add('vrf', q[0], q[2], g, 1, 0.95);
      if (i % 2 === (s > 0 ? 0 : 1)) add(['vent', 'vrf', 'ahu'][Math.floor(more() * 3)], m[0], m[2], g + (more() < 0.5 ? 0 : 1.57), 0.7 + more() * 0.2, 0.85 + more() * 0.15);
    } });
    if (!low) for (const s of [-1, 1]) R.run([P(1, s * (w(0) - 0.3), H + 0.35), P(L - 1, s * (w(L) - 0.3), H + 0.35)], 0.24, 0, {});
  };
  wing([-178.5, -656.4], [-106.5, -656.2], 8); wing([-88, -658.6], [-60, -667], (t) => 6 - t * 0.06);
  wing([-179, -624], [-124.5, -604], (t) => 8.6 - t * 0.055); wing([-199, -559.8], [-112, -559.8], 7);
  wing([-209, -527.8], [-161, -507.2], (t) => 8.6 - t * 0.02);
  // chillers behind the glazed fronts: white frames in the north, two dark rows in the south
  const cool = (a, c, n, cells, w, y, white) => {                                      // n frames in a row, each with two lines of `cells` fans on top
    const u = unit(a, c), g = Math.atan2(u[1], u[0]), L = u[2] / n - 0.5, B = buf(fans(K)), v0 = white ? 0 : 0.5;
    for (let i = 0; i < n; i++) {
      const t = u[2] * i / n, m = on(a, u, t + L / 2), y0 = H + 0.55, y1 = H + y; K.addBox(white ? 'trim:white' : 'xy:dark', m[0], y0, m[1], L, w, y1 - y0, g); for (const [p, q] of low ? [] : [[0.3, -1], [0.3, 1], [L - 0.3, -1], [L - 0.3, 1]]) { const e = on(a, u, t + p, q * (w / 2 - 0.2)); K.addBeam('trim:grey', [e[0], H, e[1]], [e[0], y0, e[1]], 0.14); }
      for (const s of [-1, 0]) { const P = (d, v, tu, tv) => { const q = on(a, u, t + d, v); return [q[0], y1 + 0.02, q[1], tu, tv]; }; B.quadO(P(0, s * w / 2, 0, v0), P(L, s * w / 2, cells / 8, v0), P(L, (s + 1) * w / 2, cells / 8, v0 + 0.5), P(0, (s + 1) * w / 2, 0, v0 + 0.5), 0, 1, 0); }
    }
  };
  cool([-98.4, -639.2], [-105.8, -613.2], 3, 8, 2.2, 2.4, true); cool([-101.8, -639.6], [-105.4, -626.8], 1, 9, 2.2, 2.4, true);
  cool([-133.4, -545.4], [-143.6, -519], 5, 5, 2, 1.7, false); cool([-136, -546], [-146, -520], 5, 5, 2, 1.7, false);
  // outdoor units on the pods: two deep, a group near each end
  const cabinets = (line, off, t, n, rows = 2) => { const l = inward(line, off), c = K.cumLen(l), len = c[c.length - 1]; for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) { const q = K.sampleAt(l, c, len * t + i * 1.2), g = Math.atan2(q.dz, q.dx); R.place('vrf', q.x - q.dz * r * 1.35, H + 0.15, q.z + q.dx * r * 1.35, g, 1, 1.06); } };
  cabinets(runs[0][1], 4.6, 0.14, 3); cabinets(runs[0][1], 4.8, 0.42, 7); cabinets(runs[0][1], 4.8, 0.62, 7); cabinets(runs[2][1], 4.4, 0.1, 7); cabinets(runs[2][1], 4.6, 0.34, 5); cabinets(runs[2][1], 4.6, 0.56, 6); cabinets(runs[4][1], 4.4, 0.7, 6); cabinets(runs[4][1], 4.4, 0.56, 4);
  // in the yards behind the screens
  const yard = (x, z, a, n, rows, tint = 1) => { for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) R.place('vrf', x + Math.cos(a) * i * 1.25 - Math.sin(a) * r * 2.2, H, z + Math.sin(a) * i * 1.25 + Math.cos(a) * r * 2.2, a, 1, tint); };
  yard(-66.5, -664.6, 2.7, 6, 2); yard(-83, -655, 2.86, 6, 1); yard(-142, -497, 0.4, 7, 3); yard(-133, -485, 0.6, 5, 2); yard(-103.6, -597, 0.7, 5, 3, 0.62); yard(-109, -561.6, 0.05, 6, 2, 0.7);
  R.place('stack', -96.6, H, -592.4, 0, [0.8, 1.05, 0.8]); R.place('stack', -131, H, -492.4, 0, [0.8, 1.05, 0.8]); R.run([[-131, H + 2.6, -492.4], [-139, H + 2.6, -489.6]], 0.8, 0, {});

  fill.forEach((f) => f());
  // behind the screens the plant stands close together: tanks, air handlers and outdoor units in rows, a duct above some
  for (const [x, z, a, n, rows] of [[-72.5, -659.5, 2.72, 4, 2], [-104.5, -589.5, 0.62, 4, 3], [-108.4, -563.6, 0.03, 5, 2], [-142.5, -491.5, 0.5, 6, 4], [-126.4, -481.4, 1.2, 4, 2], [-80, -663.4, 2.8, 5, 2]]) {
    const c = Math.cos(a), d = Math.sin(a), P = (t, v, h) => [x + c * t - d * v, H + h, z + d * t + c * v]; let k = 0;
    for (let r = 0; r < rows; r++) for (let i = 0; i < n; i += low ? 2 : 1) { const q = P(i * 2.1, r * 2.3, 0); if (add(['tank', 'vrf', 'ahu', 'vrf'][(i + r) % 4], q[0], q[2], a, 0.72 + more() * 0.2, 0.86 + more() * 0.1) && !r) k = i; }
    if (!low && k > 1) R.run([P(0, 0, 1.6), P(0, 0, 2.7), P(k * 2.1, 0, 2.7), P(k * 2.1, 0, 1.6)], 0.46, 0, { bend: 0.5 });
  }
  // the bays between the walls and the curved screens are packed to the tip (r07, s21): a grid over each bay, ducts above
  for (const [ring, a] of BAYS) {
    const c = Math.cos(a), d = Math.sin(a), T = ring.map(([x, z]) => x * c + z * d), V = ring.map(([x, z]) => z * c - x * d), t0 = Math.min(...T), t1 = Math.max(...T), v1 = Math.max(...V); let r = 0;
    for (let v = Math.min(...V) + 0.8; v < v1; v += low ? 3.4 : 2.05, r++) {
      const line = []; let i = 0;
      for (let t = t0 + 0.8 + (r % 2) * 0.5; t < t1; t += low ? 3.6 : 1.95, i++) {
        const x = t * c - v * d, z = t * d + v * c, size = 0.7 + more() * 0.2; if (!K.pip(x, z, ring)) continue; line.push([x, z]);
        add(['tank', 'vrf', 'vent', 'vrf', 'ahu', 'tank'][(i + r * 2) % 6], x, z, a + (more() < 0.3 ? 1.57 : 0), size, 0.88 + more() * 0.12);
      }
      if (!low && r % 2 && line.length > 3) { const [p, q] = [line[0], line.at(-1)]; R.run([[p[0], H + 0.3, p[1]], [p[0], H + 2.5, p[1]], [q[0], H + 2.5, q[1]], [q[0], H + 0.3, q[1]]], 0.5, 0, { bend: 0.5, tint: 1.02 }); }
    }
  }
  // pipe bundles round the two atria, on short sleepers
  const bundle = (a, c, n, side) => {
    const u = unit(a, c), g = Math.atan2(u[1], u[0]); for (let k = 0; k < (low ? 1 : n); k++) { const y = 0.42 + (k % 3 === 1 ? 0.12 : 0), w = [0.3, 0.2, 0.36, 0.2][k % 4]; R.run([on(a, u, k * 1.1, side * k * 0.5), on(a, u, u[2] - k * 0.7, side * k * 0.5)].map(([x, z]) => [x, H + y, z]), w, 0, {}); }
    if (!low) for (let t = 2; t < u[2]; t += 5) { const [x, z] = on(a, u, t, side * (n - 1) * 0.25); K.addBox('trim:grey', x, H, z, 0.16, n * 0.5, 0.24, g); }
  };
  bundle([-199, -549.8], [-137, -550], 3, 1); bundle([-201, -535.4], [-151.5, -514.6], 3, -1); bundle([-176, -643.4], [-107, -643.2], 3, 1); bundle([-174, -635.4], [-117.4, -613.4], 2, 1); bundle([-138.8, -543.2], [-147.8, -520.6], 3, 1);

  // ---- glazed boxes: northern annexe on piers, link across the court, southern stair tower ----
  const box = (p0, foot, top, beam) => {
    const p = cw(p0), r = ring(p), inn = K.insetPoly(p, 0.4); wall(FINS, r, foot, H - (H > top ? H - top : 0), { hit: foot < 1 }); wall(DARK, r, H, top - 0.35, { hit: false }); wall('trim:white', r, top - 0.35, top, { hit: false });
    K.addWalls(PANEL, inn, top - 3, top, undefined, true); K.addCap('trim:white', p, top, false, [inn]); K.addCap(ROOF, inn, top - 3);
    for (let i = 0; i < p.length; i++) { const a = p[i], u = unit(a, p[(i + 1) % p.length]); fins(a, [u[0], u[1]], u[2], foot, top); }
    if (beam) K.addBeam('trim:white', [(p[0][0] + p[1][0]) / 2, top - 0.35, (p[0][1] + p[1][1]) / 2], [(p[2][0] + p[3][0]) / 2, top - 0.35, (p[2][1] + p[3][1]) / 2], 0.6);
    if (foot > 1) {
      const lip = K.insetPoly(p, -0.9); K.addWalls('trim:white', lip, foot - 0.35, foot); K.addCap('trim:white', lip, foot, false, [p]); K.addCap('trim:white', lip, foot - 0.35, true);
      for (const q of K.insetPoly(p, 0.7)) K.addBox('white', q[0], 0, q[1], 0.75, 0.75, foot - 0.35, 0.3);
    }
  };
  box(ANNEXE, FH, H + 2.8, false); box(LINK, 0, H + 2.4, true); box(TOWER, 0, H + 2.4, true);

  b.h = TOP; b.area = Math.abs(K.pArea(outline)) + [ANNEXE, TOWER, LINK].reduce((a, p) => a + Math.abs(K.pArea(p)), 0);
}
export const xueyuanBoxes = [ANNEXE, TOWER, LINK];

export function buildPlaza(K) {
  const isl = plazaIslands(K), { runs } = xueyuanShape(K), PAVE = plazaPaving(K);
  K.addCap(PAVE, plazaRing(K), 0.04, false, Object.values(isl));
  for (const p of Object.values(isl)) K.addParapet('stoneWarm', p, 0, 0.12, 0.15);
  // flush granite from the glazed fronts to the paving, and round the open ground floor of the pods
  for (const p of APRONS) K.addCap(apron(K), p, 0.07);
  for (const [kind, line] of runs) { const out = kind === 'band' ? K.offsetLine(line, -2.6) : line, inn = K.offsetLine(line, 4.8); K.addCap(podApron(K), [...out, ...inn.reverse()], 0.055); }
  for (const a of ARCS) K.addRibbon('garden', curve(K, a, 3), 1.3, 0, 0.17, 'stoneWarm');
  // red wall, both faces and the top
  const red = redRelief(K), line = curve(K, RED_WALL, 2.4), inn = K.offsetLine(line, 0.4), c = K.cumLen(line), len = c[c.length - 1], B = K.buf(red);
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i], e = line[i + 1], d = inn[i], g = inn[i + 1], l = Math.hypot(e[0] - a[0], e[1] - a[1]), nx = (e[1] - a[1]) / l, nz = -(e[0] - a[0]) / l, u0 = c[i] / len, u1 = c[i + 1] / len, h = 2.5; K.recWall(...a, ...e, 0, h); K.recWall(...d, ...g, 0, h);
    B.quadO([a[0], 0, a[1], u0, 0], [e[0], 0, e[1], u1, 0], [e[0], h, e[1], u1, 1], [a[0], h, a[1], u0, 1], nx, 0, nz); B.quadO([d[0], 0, d[1], u1, 0], [g[0], 0, g[1], u0, 0], [g[0], h, g[1], u0, 1], [d[0], h, d[1], u1, 1], -nx, 0, -nz);
    B.quadO([a[0], h, a[1], u0, 0.98], [e[0], h, e[1], u1, 0.98], [g[0], h, g[1], u1, 0.99], [d[0], h, d[1], u0, 0.99], 0, 1, 0);
    for (const [p, q, s] of [[a, d, -1], [e, g, 1]]) if (i === (s < 0 ? 0 : line.length - 2)) B.quadO([p[0], 0, p[1], 0, 0], [q[0], 0, q[1], 0.02, 0], [q[0], h, q[1], 0.02, 1], [p[0], h, p[1], 0, 1], nz * -s, 0, nx * s);
  }
  for (const [x, z] of POSTS) K.lamp(x, z, 0, { h: 4 });
}
