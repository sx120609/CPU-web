// Corrections to the 2021 map snapshot, read off satellite imagery and site photos.
//
// osm-data.json and the constants in app.js describe the campus as it was first modelled. Those inputs also seed every
// tree, bush, bike and parked car through one shared random stream, so they stay FROZEN: do not edit osm-data.json, NE,
// EXTRA, PLAZAS, XY, GATE, ZONES, ACTIVITY_CENTER, VOLLEYBALL_PITCHES or courtyardParts to move something. Describe the
// change here instead. app.js then keeps two worlds: LEGACY, which only feeds the random stream, and the live one, which
// is what gets painted, built and walked on. An edit in one place therefore moves nothing anywhere else, and the zones
// can be filled in any order. campus3dCorrections.test.mjs fails when a frozen input changes.
//
// ZONES (one file each; keep to your own): north.js, east.js, south.js, centre.js. A zone default-exports, all optional
// but `id`:
//
//   data(T)     Change map data. Look entries up by their index in the untouched osm-data.json (`r[13]` -> T.road(13)), by
//               name, by OSM id for buildings, or with a predicate; a lookup that finds nothing throws. A patch of null
//               removes the entry. Entries are replaced, never mutated: do not write to T.D yourself.
//                 T.road(i, patch|null)     T.addRoad({ t: 'service', n: '', p: [[x, z], ...] })     real carriageways
//                 T.path(i, patch|null)     T.addPath({ t: 'footway', p })                           walkers use these
//                   optional looks for both: w (width, m), col (surface colour), plain (no centre line), bare (routing
//                   only: no surface, kerb or marks, because the zone paints its own), butt ('start' or 'end': that end is square), noLamps
//                 T.water(i, { o: [ring], i: [island rings], n, lotus: false }|null)   T.addWater({ n, o, i })
//                 T.green(i, patch|null)    T.addGreen({ k: 'wood|scrub|meadow|grass|park', p })     colour only, see plant
//                 T.square / T.landuse / T.pitch (same form)   T.addSquare({ p })  T.addLanduse({ k: 'parking', p })
//                 T.building(id|name, { p, parts, fl, h, st, roof, trim, special, name, label, cat, ... }|null)
//                 T.addBuilding({ name, p, fl, h, st, roof, cat, nolabel: 1 })   `parts` draws several bars as one building
//                 T.northEast({ site: null, beds, parking, ... })   T.campus(ring): fence line and campus outline
//                 T.drop('pavilion@-124,-274')   leave out something app.js builds by itself; keys are in DROPPABLE
//   layout(T)   Change what app.js lays out later: T.gate({ x, z, a0, a1 }), T.plazas({ xueyuan, xyLawns, rondo }),
//               T.xueyuan({ labs, pods, glass }), T.bridge([x, z], patch|null) (BRIDGE_SPEC entry nearest to the point).
//   ground      Paint, a list of { at, p: ring | line: points, w, fill, tex, edge: [colour, width], hard, draw(g, P) }.
//               at: 'lawn' (over the greens), 'paving' (under kerbs, paths and roads; the default), 'road' (over roads and
//               marks), 'top' (over water edges and building pads). tex: 'pave' | 'pebble' | 'grass'. hard: true for
//               anything people walk on: no trees, hedges, benches, bikes, grass blades or coaster columns there. feet: true lets
//               columns stand on it all the same (a yard, a verge), feet: [rings] only inside those; edges: [rings] and
//               solids: [rings] name kerbs and things in it that no column may stand on. cut: true (needs p) leaves an opening in the ground
//               mesh, for a zone that puts a floor of its own below. Paint only, no collision.
//   build(K)    Geometry: K.addPrism/addWalls/addCap/addBox/addCyl/addBeam/addRibbon/addParapet/addHipRoof/addSign/
//               addFenceRect/boardwalk/pavilion, K.walk(ring, y) for a raised surface people stand on (rise <= 0.5 m, or
//               steps), K.mat(key, colour, options) for a new material
//               (K.mkCanvas and K.canvasTex for a texture of your own; caps are mapped at 8 m to the tile). Everything with one key is one draw call, so
//               reuse keys: concrete, stone, stoneWarm, granite, trim:white, trim:grey, white, metal, dark, wood (red-
//               brown), deck (pale slabs), garden, roof:light, roof:mid, roof:metal, roof:metalBlue, roof:tileGrey, f:plain, f:shed, f:labw, glassClear.
//               K.facade(name, { bw, fh, lit, ... }, (P) => ...) defines a window grid of your own and returns its key 'f:name'
//               (see facade() in app.js; T.facade when a building is given it as `st`). K.addFaces(b, { long, gable, ground,
//               top }, y0, y1, { pick, groundH, topH }) gives long sides, ends, ground floor and top storey their own;
//               K.facadeLine(key, line, y0, y1, { back, hit, abs }) runs a window grid along an open or curved line.
//               K.ribbonWall(line, y0, floors, opt) builds panel bands and flat window strips on a ring or a curved line and returns
//               the outline to roof over (ribbonWall.js). K.roofKit(ring, y, { type }) puts plant on a flat roof, K.roofKit.style(ring,
//               { type, skin }) chooses both before K.block or K.addCap draws that very ring, K.roofKit.skinKey('roof:slab') is a
//               roof surface by itself (roofKit.js). K.lamp(x, z, yaw, { h, double, y }) sets a street lamp; it leans towards +z at
//               yaw 0; h 4 is a slim post with a blue-white strip, h up to 1.2 a bollard. K.bikes([[x, z, yaw], ...]) parks
//               K.light(from, to, { r, k, soft, high, cool, wall }) lights the ground and walls around a spot or a line at night (nightLight.js).
//               bicycles (about 480 triangles each), K.noBikes(ring) takes away the scattered ones in a ring.
//               K.time is the clock uniform for running water (jingye.js).
//               Walls, posts and tops collide by themselves. Whole buildings belong in data(): they get picking and labels.
//   clear       Rings (or { p, only: ['camphor'] }) whose old trees go. Trees standing in changed water, roads, paths,
//               buildings and hard ground go without being listed, as do hedges, benches, bikes and cars.
//   clearCity   Rings whose invented off-campus blocks go.
//   plant(G)    New trees. G.area('name', (A) => ...) gives each area its own seed, so later edits stay local:
//                 A.fill(ring, spacing, mix, { s, holes })   A.row(points, spacing, type | [types], { s, off })
//                 A.grid(ring, du, dv, type, { s, ang })     A.put(type, x, z, s)   mix: [['camphor', 5], ['willow', 2]]
//               fill, row and grid skip water, roads, buildings and hard ground; put only skips water and buildings, for
//               tree pits in paving. Counts follow the quality level. Trees in the coaster's way go afterwards.
//               Types: camphor willow cherry ginkgo metasequoia cedar maple shrub.
//
// Never call the shared rand()/rr()/pick(); K.rnd('name') and A.rnd are private generators. Shared helpers in T, K and A:
// rectPoly circlePoly roundedRect chaikin offsetLine insetPoly obb pip pBox pArea pCentroid cumLen sampleAt edgeFacing.
//
// Checking an edit: scenecheck.mjs of the campus3d review kit (not in this repository) writes every tree, bike, car and
// buffer after boot and diffs two builds; only things near the edit may show up. Two exceptions: the 250 walkers are dealt
// out anew whenever the walkable network changes, and coaster columns look for free ground, which can fell a tree nearby.
import north from './north.js';
import east from './east.js';
import south from './south.js';
import centre from './centre.js';

export const ZONES = [north, east, south, centre];
export const DROPPABLE = ['northeastSite', 'lakeSteps', 'bankWalk', 'northPier', 'southBoardwalk', 'bluePath', 'rondoIsland',
  'pavilion@-10,-150', 'pavilion@-38,-297', 'pavilion@-124,-274', 'pavilion@300,-760', 'pavilion@-268,45'];
const CLASS_KEYS = new Set(['fl', 'h', 'fh', 'st', 'roof', 'trim', 'special', 'cat', 'label', 'ph', 'towers', 'hip', 'group']);

export function seedOf(text) { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return h >>> 0; }

// `world` is a live view of the variables in app.js: assigning world.BLD replaces the binding there.
export function applyCorrections(D, tools, zones = ZONES) {
  const { world, legacy, pip, pBox, pCentroid } = tools, dropped = new Set(), geo = tools.shapes;

  // ---- map data ----
  const find = (list, key, what) => {
    const k = typeof key === 'function' ? list.findIndex(key) : typeof key === 'number' ? list.findIndex((q) => q.ix === key) : list.findIndex((q) => q.n === key);
    if (k < 0) throw new Error(`corrections: no ${what} ${key}`);
    return k;
  };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const swap = (list, k, next) => next ? list.map((q, i) => (i === k ? next : q)) : list.filter((q, i) => i !== k);
  // A new look on the same line or outline is still the same thing to whatever was scattered along it.
  const patched = (old, patch, shape) => { const q = { ...old, ...patch }; delete q.like; if (shape.every((k) => same(q[k], old[k]))) q.like = old.like || old; return q; };
  const editor = (key, what, shape) => (at, patch) => { const k = find(D[key], at, what); D[key] = swap(D[key], k, patch && patched(D[key][k], patch, shape)); };
  const adder = (key, extra) => (q) => { D[key] = [...D[key], { ...extra, ...q }]; };
  const wet = (w) => ({ name: w.n, outer: w.o, inner: w.i || [], bb: pBox(w.o[0]), lotus: w.lotus });
  const building = (key) => {
    const list = world.BLD, k = typeof key === 'function' ? list.findIndex(key) : typeof key === 'number' ? list.findIndex((b) => b.osm === key) : list.findIndex((b) => b.name === key);
    if (k < 0) throw new Error(`corrections: no building ${key}`);
    return k;
  };
  const T = {
    ...geo, D, facade: tools.facade,
    road: editor('r', 'road', ['p', 'w', 'wide', 't', 'ln', 'ow']), addRoad: adder('r', { t: 'service', n: '' }),
    path: editor('pa', 'path', ['p', 'w', 't']), addPath: adder('pa', { t: 'footway', n: '' }),
    green: editor('g', 'green', ['p']), addGreen: adder('g', {}),
    square: editor('sq', 'square', ['p']), addSquare: adder('sq', {}),
    landuse: editor('lu', 'land use', ['p', 'k']), addLanduse: adder('lu', {}),
    pitch: editor('pi', 'pitch', ['p']), addPitch: adder('pi', { k: 'pitch' }),
    water(at, patch) {
      const k = find(D.w, at, 'water'), next = patch && { ...D.w[k], ...patch };
      D.w = swap(D.w, k, next); world.WATERS = swap(world.WATERS, k, next && wet(next));
    },
    addWater(q) { D.w = [...D.w, q]; world.WATERS = [...world.WATERS, wet(q)]; },
    building(key, patch) {
      const k = building(key), old = world.BLD[k];
      if (!patch) { world.BLD = swap(world.BLD, k, null); return; }
      const b = { ...old, cls: { ...old.cls } };
      if (patch.fl && !patch.h) delete b.cls.h;
      if (patch.st && !patch.fh) delete b.cls.fh;
      for (const [q, v] of Object.entries(patch)) (CLASS_KEYS.has(q) ? b.cls : b)[q] = v;
      if (patch.p && !patch.parts) delete b.parts;
      if (patch.p && b.osm) b.redrawn = true; // the card names both sources
      delete b.like; if (same(b.p, old.p) && same(b.parts, old.parts)) b.like = old.like || old;
      world.BLD = swap(world.BLD, k, tools.measure(b));
    },
    addBuilding(e) { world.BLD = [...world.BLD, tools.measure(tools.extraBuilding({ src: 'sat', cat: 'teach', ...e }))]; },
    northEast(patch) {
      const old = world.NE; world.NE = { ...old, ...patch };
      if ('parking' in patch) { world.NE.parking = patch.parking || []; D.lu = D.lu.filter((l) => !old.parking.includes(l.p)).concat(world.NE.parking.map((p) => ({ k: 'parking', p }))); }
    },
    campus(ring) { world.CAMPUS = ring; },
    drop(key) { if (!DROPPABLE.includes(key)) throw new Error(`corrections: cannot drop ${key}`); dropped.add(key); },
  };
  for (const z of zones) z.data?.(T);

  const L = {
    ...geo,
    gate(patch) { world.GATE = { ...world.GATE, ...patch }; tools.gateAreas(); },
    plazas(patch) { world.PLAZAS = { ...world.PLAZAS, ...patch }; },
    xueyuan(patch) {
      world.XY = { ...world.XY, ...patch };
      world.XY_PODS = world.XY.pods.map((p) => ({ p, fl: 5 })); world.XY_LINKS = world.XY.labs.map((l) => l.p).concat(world.XY.glass);
      world.BLD = world.BLD.map((b) => (b.extra?.special === 'xueyuan' ? { ...b } : b));
    },
    bridge([x, z], patch) {
      const list = tools.bridges(), d = list.map((s) => Math.hypot(s.x - x, s.z - z)), k = d.indexOf(Math.min(...d));
      if (d[k] > 25) throw new Error(`corrections: no bridge near ${x},${z}`);
      list.splice(k, 1, ...(patch ? [{ ...list[k], ...patch }] : []));
    },
  };

  // ---- what changed on the ground ----
  const rings = zones.flatMap((z) => z.clear || []).map((q) => (Array.isArray(q) ? { p: q } : q)).map((q) => ({ ...q, bb: pBox(q.p) }));
  const cityRings = zones.flatMap((z) => z.clearCity || []);
  const ground = zones.flatMap((z) => z.ground || []), hard = ground.filter((q) => q.hard);
  let grid = null;
  // Everything new or moved, with the margin a tree has to keep from it. Has to be surveyed in the live world.
  const changed = () => {
    if (grid) return grid;
    grid = new tools.Grid(20); const items = grid.items = [];
    const put = (q, bb, pad) => { grid.add(items.length, [bb[0] - pad, bb[1] - pad, bb[2] + pad, bb[3] + pad]); items.push({ ...q, bb, seg: q.a && [...q.a, ...q.b] }); };
    const area = (p, pad, holes = []) => put({ p, pad, holes }, pBox(p), pad), line = (p, half) => { for (let i = 0; i < p.length - 1; i++) put({ a: p[i], b: p[i + 1], half }, pBox([p[i], p[i + 1]]), half); };
    const fresh = (now, was) => { const old = new Set(was); return now.filter((q) => !old.has(q) && !q.like); };
    for (const w of fresh(world.WATERS, legacy.WATERS)) for (const o of w.outer) area(o, 1, w.inner);
    for (const r of fresh(D.r, legacy.D.r)) line(r.p, tools.roadW(r) / 2 + 1);
    for (const r of fresh(D.pa, legacy.D.pa)) line(r.p, tools.pathW(r) / 2 + 1);
    for (const b of fresh(world.BLD, legacy.BLD)) for (const p of tools.footprints(b)) area(p, 2);
    for (const q of fresh(D.sq, legacy.D.sq)) area(q.p, 1);
    for (const l of fresh(D.lu, legacy.D.lu)) if (l.k === 'parking') area(l.p, 1);
    for (const k of ['xueyuan', 'gate']) if (world.PLAZAS[k] !== legacy.PLAZAS[k]) area(world.PLAZAS[k], 1);
    if (world.GATE !== legacy.GATE) for (const p of world.GATE_FORE) area(p, 1);
    for (const q of hard) if (q.p) area(q.p, 1); else line(q.line, q.w / 2 + 1);
    return grid;
  };
  const taken = (x, z) => { const G = changed(); return G.items.length > 0 && G.at(x, z).some((i) => {
    const q = G.items[i];
    const m = q.half || q.pad; if (x < q.bb[0] - m || x > q.bb[2] + m || z < q.bb[1] - m || z > q.bb[3] + m) return false;
    if (q.seg) return tools.segDist(x, z, q.seg) < q.half;
    if (pip(x, z, q.p) && !q.holes.some((h) => pip(x, z, h))) return true;
    return tools.nearestOnPoly(x, z, q.p)[0] < q.pad;
  }); };

  return {
    hard, marks: ground.flatMap((q) => q.marks || []), taken, survey: changed, kept: (key) => !dropped.has(key),
    layout() { for (const z of zones) z.layout?.(L); },
    keepsTree: (t) => !taken(t.x, t.z) && !rings.some((q) => t.x > q.bb[0] && t.x < q.bb[2] && t.z > q.bb[1] && t.z < q.bb[3] && (!q.only || q.only.includes(t.type)) && pip(t.x, t.z, q.p)),
    cityGone(p) { const c = pCentroid(p); return [c, ...p].some(([x, z]) => taken(x, z) || cityRings.some((q) => pip(x, z, q))); },
    paint(g, at, P) {
      for (const q of ground) {
        if ((q.at || 'paving') !== at || q.marks) continue;
        g.save();
        if (q.draw) q.draw(g, P);
        else {
          const outline = () => { if (q.p) { g.beginPath(); P.tracePoly(g, q.p); } else P.traceLine(g, q.line); };
          const lay = (style) => { outline(); if (q.p) { g.fillStyle = style; g.fill(); } else { g.strokeStyle = style; g.lineWidth = q.w; g.stroke(); } };
          if (q.edge && q.line) { outline(); g.strokeStyle = q.edge[0]; g.lineWidth = q.w + 2 * q.edge[1]; g.stroke(); }
          lay(q.fill); if (q.tex) lay(P[q.tex]);
          if (q.edge && q.p) { outline(); g.strokeStyle = q.edge[0]; g.lineWidth = q.edge[1]; g.stroke(); }
        }
        g.restore();
      }
    },
    build(kit) { for (const z of zones) z.build?.({ ...geo, ...kit, rnd: (name) => tools.mulberry(seedOf(z.id + '/' + name)) }); },
    // `free` is the live test for open ground, `solid` the one for water and buildings only.
    plant(kit) {
      for (const z of zones) z.plant?.({ area(name, fn) { fn(planter(tools, kit, tools.mulberry(seedOf(z.id + '/' + name)))); } });
    },
  };
}

function planter(tools, { put, free, solid, dens }, rnd) {
  const { pip, pBox, cumLen, sampleAt, offsetLine } = tools.shapes, thin = Math.sqrt(dens), one = (t) => (Array.isArray(t) ? t[Math.floor(rnd() * t.length)] : t);
  const mixed = (mix) => { let t = rnd() * mix.reduce((a, b) => a + b[1], 0); for (const [k, v] of mix) if ((t -= v) <= 0) return k; return mix[0][0]; };
  const plant = (type, x, z, s) => put({ type, x, z, s: s * (0.85 + rnd() * 0.3), r: rnd(), rot: rnd() * 6.28, v: Math.floor(rnd() * 3) });
  const A = {
    ...tools.shapes, rnd, free,
    put(type, x, z, s = 1) { if (!solid(x, z)) plant(type, x, z, s); },
    fill(p, spacing, mix, { s = 1, holes = [] } = {}) {
      const bb = pBox(p), d = spacing / thin;
      for (let x = bb[0]; x < bb[2]; x += d) for (let z = bb[1]; z < bb[3]; z += d) {
        const px = x + rnd() * d, pz = z + rnd() * d, type = typeof mix === 'string' ? mix : mixed(mix);
        if (pip(px, pz, p) && !holes.some((h) => pip(px, pz, h)) && free(px, pz)) plant(type, px, pz, s);
      }
    },
    row(line, spacing, type, { s = 1, off = 0 } = {}) {
      const l = off ? offsetLine(line, off) : line, cum = cumLen(l), d = spacing / thin;
      for (let t = d / 2; t < cum[cum.length - 1]; t += d) { const q = sampleAt(l, cum, t), k = one(type); if (free(q.x, q.z)) plant(k, q.x, q.z, s); }
    },
    grid(p, du, dv, type, { s = 1, ang = 0 } = {}) {
      const bb = pBox(p), cx = (bb[0] + bb[2]) / 2, cz = (bb[1] + bb[3]) / 2, R = Math.hypot(bb[2] - bb[0], bb[3] - bb[1]) / 2, c = Math.cos(ang), n = Math.sin(ang);
      for (let u = -Math.floor(R / du) * du; u <= R; u += du) for (let v = -Math.floor(R / dv) * dv; v <= R; v += dv) {
        const x = cx + u * c - v * n, z = cz + u * n + v * c; if (!pip(x, z, p)) continue;
        const k = one(type); if (rnd() < dens && free(x, z)) plant(k, x, z, s);
      }
    },
  };
  return A;
}
