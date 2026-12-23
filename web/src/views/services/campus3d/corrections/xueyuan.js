// 学院实验楼 as one winding block: two V-shaped wings around glazed atria, joined by three rounded, banded pods that stand on
// columns over the plaza. Plan read off the 2026-12 satellite tile (about +-3 m); facades, open ground floor, roof plant and
// the planted plaza from the aerial photographs in the research folder (r07, r14, u01). Five floors of 4.3 m as before.
const FH = 4.3, H = 5 * FH;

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
// Louvred screens around the roof plant, set back from the rounded edge.
const SCREENS = [
  [[-187.5, -663], [-98, -662.4], [-75, -668.8], [-49.5, -674], [-52, -666], [-57.5, -659.4], [-66.5, -653.6], [-80, -649], [-98, -646], [-187.5, -646]],
  [[-187.5, -637], [-172, -630.4], [-117, -608], [-102, -606], [-92.4, -599], [-85.4, -589], [-88, -583.6], [-100, -586], [-113, -597.4], [-187.5, -616.4]],
  [[-203.5, -565], [-93, -565], [-97.5, -557.6], [-107.5, -551.8], [-128, -549.4], [-205, -551.4]],
  [[-211.6, -543.4], [-198, -537], [-154, -517], [-142.5, -511.4], [-131.6, -503.8], [-123.4, -494.4], [-118.8, -482.6], [-124, -479], [-159, -502.4], [-216, -522.4]],
];
const ANNEXE = [[-96.5, -667.4], [-90, -685], [-81.5, -682], [-83.8, -671.2]], TOWER = [[-163, -497], [-150, -492], [-155, -477], [-167, -481]], LINK = [[-125, -596], [-113, -593], [-119.5, -568], [-133, -568]];

export const PLAZA = [[-92, -640], [-60, -646], [-45, -643], [-48, -627], [-49, -611], [-43, -602], [-35, -593], [-29, -582], [-27.5, -570], [-31, -556], [-38, -546], [-48, -538], [-57, -523], [-60, -508], [-58, -498], [-52, -490], [-35, -480], [-20, -470],
  [-11, -457], [-6, -444], [-11, -440], [-16, -454], [-28, -466], [-42, -474], [-58, -473], [-72, -466], [-85, -461], [-104, -461], [-109, -472], [-107, -498], [-113, -511], [-128, -525], [-134, -538], [-105, -540], [-90, -551], [-82, -567], [-76, -578], [-72, -592], [-75, -604], [-86, -615], [-98, -618]];
const GROVE = [[-98, -490], [-88, -500], [-73, -501], [-61, -493], [-56, -485], [-62, -477], [-78, -467], [-90, -467], [-98, -478]], BED = [[-111, -518], [-106, -529], [-97, -534], [-95, -529], [-100, -517], [-101, -510], [-107, -510]];
const oval = (cx, cz, a, b, ang) => Array.from({ length: 40 }, (_, i) => { const t = i / 20 * Math.PI, u = Math.cos(t) * a, v = Math.sin(t) * b; return [cx + u * Math.cos(ang) - v * Math.sin(ang), cz + u * Math.sin(ang) + v * Math.cos(ang)]; });
export const plazaIslands = (T) => ({ oval: oval(-63, -618, 12, 5, -1.22), lawn: oval(-79.5, -520, 14, 13, 0), bed: T.chaikin(BED, 2), grove: T.chaikin(GROVE, 2) });
export const plazaRing = (T) => T.chaikin(PLAZA, 2);
// Low planted arcs in the paving, and the red wall that ends them.
const ARCS = [[[-48, -580], [-45, -572], [-44, -566], [-48, -558]], [[-39, -577], [-37, -568], [-39, -556], [-46, -548], [-55, -543]], [[-42, -592], [-36, -585], [-32, -573]], [[-33, -560], [-37, -551], [-43, -544]]], RED_WALL = [[-48, -533], [-54, -526], [-59, -510]];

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
  const { runs, east, outline } = xueyuanShape(K), { buf, recWall, FAC, low } = K, rn = K.mulberry(20261223);
  // Upright strip along an open line. Outside is on the left hand walking the outline, hence the default normal.
  const wall = (key, line, y0, y1, { v0 = 0, back = false, hit = true } = {}) => {
    if (key.startsWith('f:')) { K.facadeLine(key, line, y0, y1, { back, hit, abs: v0 > 0 }); return; }
    const B = buf(key), f = FAC[key.slice(2)], su = f ? f.bw * 8 : 4, sv = f ? f.fh * 4 : 4; let d = 0;
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i], c = line[i + 1], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz); if (l < 0.02) continue;
      const s = back ? -1 : 1; if (hit) recWall(a[0], a[1], c[0], c[1], y0, y1);
      B.quadO([a[0], y0, a[1], d / su, v0 / sv], [c[0], y0, c[1], (d + l) / su, v0 / sv], [c[0], y1, c[1], (d + l) / su, (v0 + y1 - y0) / sv], [a[0], y1, a[1], d / su, (v0 + y1 - y0) / sv], dz / l * s, 0, -dx / l * s);
      d += l;
    }
  };
  const shelf = (key, a, c, y, up = 1) => { const B = buf(key); for (let i = 0; i < a.length - 1; i++) B.quadO(...[a[i], a[i + 1], c[i + 1], c[i]].map((q) => [q[0], y, q[1], q[0] / 8, q[1] / 8]), 0, up, 0); };
  // Lines are walked clockwise on the map, so an inward offset is positive.
  const inward = (line, d) => K.offsetLine(line, d);
  const coping = (key, line, y, h, t = 0.3) => { const inn = inward(line, t); wall(key, line, y, y + h); wall(key, inn, y, y + h, { back: true, hit: false }); shelf(key, line, inn, y + h); };

  // ---- wings ----
  wall('f:slot', BACK, 0, H); wall('plinth', inward(BACK, -0.06), 0, 0.7, { hit: false }); coping('trim:white', BACK, H, 1.1);
  K.addCap('roof:mid', outline, H, false, [ATRIUM_N, ATRIUM_S]);

  // ---- pods and glazed fronts over the open ground floor ----
  const inner = inward(east, 4.6), close = (p, axis, v) => { const q = [...p]; q[axis] = v; return q; };
  const ground = [close(inner[0], 1, -677), ...inner, close(inner[inner.length - 1], 1, -472.6)];
  wall('f:ribbonGlass', ground, 0, FH - 0.4); shelf('trim:white', east, inner, FH - 0.4, -1);
  const lip = inward(east, -1.3); K.addCap('deck', lip.concat([...ground].reverse()), 0.1); wall('stoneWarm', lip, 0, 0.1, { hit: false });
  for (const [kind, line] of runs) {
    if (kind === 'fins') {
      const fascia = inward(line, -1.1);
      wall('f:fins', line, FH - 0.4, H + 1.3); wall('trim:white', inward(line, 0.3), H, H + 1.3, { back: true, hit: false }); shelf('trim:white', line, inward(line, 0.3), H + 1.3);
      wall('trim:white', fascia, FH - 0.5, FH + 0.05, { hit: false }); shelf('trim:white', fascia, line, FH + 0.05); shelf('trim:white', fascia, line, FH - 0.5, -1);
      continue;
    }
    const glass = inward(line, 0.32);
    for (let f = 1; f <= 4; f++) {
      const y = f * FH;
      wall('trim:white', line, y - 0.4, y + 1.35); shelf('trim:white', line, glass, y + 1.35); shelf('trim:white', line, glass, y + FH - 0.4, -1);
      wall('f:ribbonGlass', glass, y + 1.35, y + FH - 0.4, { v0: y + 1.35, hit: false });
    }
    wall('trim:white', line, H - 0.4, H + 0.55); wall('trim:white', glass, H, H + 0.55, { back: true, hit: false }); shelf('trim:white', line, glass, H + 0.55);
    // the thin white edge that caps every pod's end
    for (const q of [line[0], line[line.length - 1]]) K.addBox('trim:white', q[0], FH - 0.4, q[1], 0.35, 0.35, H - FH + 0.95, 0);
  }
  const feet = inward(east, 1.5), cum = K.cumLen(feet), L = cum[cum.length - 1];
  for (let t = 4; t < L; t += 8.2) { const q = K.sampleAt(feet, cum, t); K.addCyl('white', q.x, 0.1, q.z, 0.36, FH - 0.5, low ? 8 : 12); }

  // ---- roof ----
  for (const p of SCREENS) K.addParapet('trim:grey', p, H, 2.3, 0.22);
  // northern atrium: a sawtooth of blue glass; southern one: dark louvres
  const across = (Q, t) => [[K.lerp(Q[0][0], Q[1][0], t), K.lerp(Q[0][1], Q[1][1], t)], [K.lerp(Q[3][0], Q[2][0], t), K.lerp(Q[3][1], Q[2][1], t)]];
  for (const Q of [ATRIUM_N, ATRIUM_S]) { K.addCap('trim:dark', Q, H - 0.5); K.addParapet('trim:white', K.insetPoly(Q, -0.2), H - 0.5, 1.4, 0.2); }
  const sky = buf('glass:roofBlue'), rib = buf('white'), teeth = 10;
  for (let i = 0; i < teeth; i++) {
    const [a, d] = across(ATRIUM_N, (i + 0.06) / teeth), [e, g] = across(ATRIUM_N, (i + 0.94) / teeth), y0 = H - 0.1, y1 = H + 1.9;
    sky.quadO([...[a[0], y0, a[1]], 0, 0], [...[d[0], y0, d[1]], 1, 0], [g[0], y1, g[1], 1, 1], [e[0], y1, e[1], 0, 1], 0, 1, 0);
    rib.quadO([e[0], y0, e[1]], [g[0], y0, g[1]], [g[0], y1, g[1]], [e[0], y1, e[1]], 1, 0, 0); rib.quadO([e[0], y0, e[1]], [g[0], y0, g[1]], [g[0], y1, g[1]], [e[0], y1, e[1]], -1, 0, 0);
    for (const [p, q] of [[a, e], [d, g]]) { rib.quadO([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [q[0], y1, q[1]], 0, 0, 1); rib.quadO([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [q[0], y1, q[1]], 0, 0, -1); }
    K.addBeam('white', [a[0], y0 + 0.05, a[1]], [d[0], y0 + 0.05, d[1]], 0.16); K.addBeam('white', [e[0], y1, e[1]], [g[0], y1, g[1]], 0.16);
    const n = low ? 3 : 6; for (let k = 1; k < n; k++) { const s = k / n; K.addBeam('white', [K.lerp(a[0], d[0], s), y0 + 0.05, K.lerp(a[1], d[1], s)], [K.lerp(e[0], g[0], s), y1 + 0.02, K.lerp(e[1], g[1], s)], 0.09); }
  }
  for (let i = 1; i < 26; i++) { const [a, d] = across(ATRIUM_S, i / 26); K.addBeam(i % 2 ? 'trim:grey' : 'trim:dark', [a[0], H + 0.15, a[1]], [d[0], H + 0.15, d[1]], i % 2 ? 0.5 : 0.8); }
  // plant: fume stacks on air handlers with white ducts between them, condensers behind the glazed fronts and along the pods
  const lanes = [[[-184, -658.5], [-100, -658]], [[-184, -651], [-100, -650.5]], [[-93, -658], [-58, -665.5]], [[-184, -628.5], [-118, -604]], [[-184, -621.5], [-116, -601]], [[-108, -599.5], [-93, -592]],
    [[-201, -561], [-100, -561]], [[-201, -555], [-112, -555]], [[-207, -537], [-160, -515.5]], [[-209, -528], [-162, -508]], [[-150, -509], [-132, -497], [-124, -484]]];
  for (const lane of lanes) {
    const c = K.cumLen(lane), len = c[c.length - 1], step = low ? 8.5 : 5.2; let last = null;
    for (let t = 2; t < len - 1; t += step * (0.85 + rn() * 0.3)) {
      const q = K.sampleAt(lane, c, t), a = Math.atan2(q.dz, q.dx), big = rn() < 0.3;
      K.addBox('equip', q.x, H, q.z, big ? 4.2 : 2.8, big ? 2.6 : 1.8, big ? 2.3 : 1.3, a, 'roof:light');
      const u = (rn() - 0.5) * 1.4, x = q.x - q.dz * 1.7 + q.dx * u, z = q.z + q.dx * 1.7 + q.dz * u, h = 1.9 + rn() * 1.6;
      K.addCyl('white', x, H, z, 0.42, h, low ? 6 : 9); K.addCyl('equip', x, H + h, z, 0.62, 0.35, low ? 6 : 9, 0.5);
      if (last) K.addBeam('white', [last[0], H + 1.75, last[1]], [x, H + 1.75, z], 0.5);
      last = rn() < 0.2 ? null : [x, z];
    }
  }
  const condensers = (line, off, t0, t1) => { const l = inward(line, off), c = K.cumLen(l), len = c[c.length - 1]; for (let t = len * t0; t < len * t1; t += 1.35) { const q = K.sampleAt(l, c, t); K.addBox('white', q.x, H, q.z, 1.0, 0.8, 1.35, Math.atan2(q.dz, q.dx), 'equip'); } };
  for (const [kind, line] of runs) { if (kind === 'fins') { condensers(line, 3, 0.08, 0.92); condensers(line, 6, 0.08, 0.92); } else { condensers(line, 1.9, 0.2, 0.34); condensers(line, 1.9, 0.55, 0.72); } }

  // ---- glazed boxes: northern annexe on piers, link across the court, southern stair tower ----
  const ring = (p) => p.concat([p[0]]), cw = (p) => (K.pArea(p) > 0 ? p : [...p].reverse());
  const box = (p0, y0, y1) => {
    const p = cw(p0); wall('f:fins', ring(p), y0, y1); K.addParapet('trim:white', p, y1, 0.5, 0.35); K.addCap('roof:mid', p, y1 - 0.9);
    if (y0 > 1) { K.addCap('trim:white', p, y0, true); wall('trim:white', ring(K.insetPoly(p, -0.05)), y0, y0 + 0.5, { hit: false }); for (const q of K.insetPoly(p, 0.7)) K.addCyl('white', q[0], 0, q[1], 0.42, y0, 10); }
  };
  box(ANNEXE, FH - 0.2, H + 1.6); box(LINK, 0, H - 0.8); box(TOWER, 0, H + 1.2);

  const [p0, p1] = runs[1][1], l = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), nx = (p1[1] - p0[1]) / l, nz = -(p1[0] - p0[0]) / l;
  K.addSign('学院实验楼', (p0[0] + p1[0]) / 2 + nx * 1.15, FH + 0.95, (p0[1] + p1[1]) / 2 + nz * 1.15, nx, nz, 2.1, { color: '#ffffff', family: '"Noto Sans SC", sans-serif', weight: 700, metal: 0 });
  b.h = H + 2.3; b.area = Math.abs(K.pArea(outline)) + [ANNEXE, TOWER, LINK].reduce((a, p) => a + Math.abs(K.pArea(p)), 0);
}
export const xueyuanBoxes = [ANNEXE, TOWER, LINK];

// White slabs with grey ones strewn in rows, 8 m to the tile.
function plazaMat(K) {
  const N = K.low ? 512 : 1024, c = K.mkCanvas(N, N), g = c.getContext('2d'), rn = K.rnd('plaza'), u = N / 16;
  g.fillStyle = '#dedcd6'; g.fillRect(0, 0, N, N);
  for (let i = 0; i < 16; i++) for (let j = 0; j < 8; j++) { const v = 214 + rn() * 18 | 0; g.fillStyle = `rgb(${v},${v - 1},${v - 5})`; g.fillRect(i * u, (j + (i % 2) / 2) * 2 * u, u, 2 * u); }
  for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) if (rn() < 0.82) { const y = (j + (i * 0.37) % 1) * 4 * u, h = (rn() < 0.6 ? 2 : 3) * u; g.fillStyle = ['#a7a8aa', '#97999d', '#b6b5b2'][Math.floor(rn() * 3)]; for (const o of [0, -N]) g.fillRect(i * u + 1, y + o, u - 2, h); }
  g.fillStyle = 'rgba(70,68,64,.28)'; for (let i = 0; i < 16; i++) { g.fillRect(i * u, 0, 1.6, N); for (let j = 0; j < 8; j++) g.fillRect(i * u, (j + (i % 2) / 2) * 2 * u, u, 1.6); }
  return K.mat('pavePlaza', '#d2d1cd', { map: K.canvasTex(c), roughness: 0.92 });
}
export function buildPlaza(K) {
  const isl = plazaIslands(K);
  K.addCap(plazaMat(K), plazaRing(K), 0.04, false, Object.values(isl));
  for (const p of Object.values(isl)) K.addParapet('stoneWarm', p, 0, 0.16, 0.22);
  for (const a of ARCS) K.addRibbon('garden', curve(K, a, 3), 1.3, 0, 0.48, 'stoneWarm');
  K.addRibbon(K.mat('roof:hutRed', '#a5615a', { roughness: 0.6, side: K.THREE.DoubleSide }), curve(K, RED_WALL, 2.4), 0.45, 0, 1.15);
}
