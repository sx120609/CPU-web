import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { sceneContext } from './helpers/campus3dScene.mjs';
import { applyCorrections } from '../src/views/services/campus3d/corrections/index.js';

const withZones = (...zones) => sceneContext({ globals: { applyCorrections: (D, tools) => applyCorrections(D, tools, zones) } });
const plain = (v) => JSON.parse(JSON.stringify(v));

test('the frozen inputs that scatter the trees, bikes and cars have not been edited', () => {
  const { run } = sceneContext({ variables: ['ZONES'] });
  const frozen = run(`({ D: LEGACY.D, BLD: LEGACY.BLD.map((b) => [b.name, b.p, b.parts, b.cls]), WATERS: LEGACY.WATERS.map((w) => [w.outer, w.inner]),
    rest: [LEGACY.CAMPUS, LEGACY.NE, LEGACY.GATE, LEGACY.PLAZAS, LEGACY.XY, LEGACY.SPORTS_PITCHES, ZONES, ACTIVITY_CENTER.site, VOLLEYBALL_PITCHES] })`);
  const text = JSON.stringify(frozen, (k, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v));
  assert.equal(createHash('sha1').update(text).digest('hex').slice(0, 12), '7d4dc53e2f85',
    'move things in corrections/, not in osm-data.json or the constants: every tree on campus is scattered with them');
});

test('a correction changes the live campus only, and frees the ground it takes', () => {
  const pond = [[0, -690], [20, -690], [20, -660], [0, -660]];
  const { run } = withZones({
    id: 'a',
    data(T) { T.road(0, null); T.addWater({ n: '', o: [pond] }); T.building('图书馆', { fl: 2 }); },
    ground: [{ p: [[100, -700], [110, -700], [110, -690], [100, -690]], fill: '#ccc', hard: true }],
  });
  const m = run('({ D, LEGACY, WATERS, BLD, CORR, inWater })'), lib = (l) => l.find((b) => b.name === '图书馆');
  assert.equal(m.D.r.length, m.LEGACY.D.r.length - 1);
  assert.equal(m.LEGACY.D.r[0].ix, 0);
  assert.equal(m.WATERS.length, m.LEGACY.WATERS.length + 1);
  assert.ok(m.inWater(10, -675) && m.CORR.taken(10, -675) && m.CORR.taken(20.5, -675) && !m.CORR.taken(23, -675));
  assert.ok(m.CORR.taken(105, -695), 'hard ground is kept clear');
  assert.notEqual(lib(m.BLD).h, lib(m.LEGACY.BLD).h);
  const [x, z] = lib(m.BLD).c;
  assert.ok(!m.CORR.taken(x, z), 'a new height on the same outline moves nothing');
});

test('things scattered along unchanged roads stay put and the shared stream ends where it did', () => {
  const scatter = `(() => { const place = (r) => r.p.map(([x, z]) => [x + rand(), z]); const all = strew(() => D.r, place); const looks = carry(all, () => rand());
    return { all: all.map((q, i) => [...q, looks[i]]), next: rand() }; })()`;
  const before = plain(withZones({ id: 'a' }).run(scatter));
  const after = plain(withZones({ id: 'a', data(T) { T.road(5, null); T.road(9, { col: '#777' }); T.addRoad({ p: [[1000, 0], [1010, 0]] }); } }).run(scatter));
  assert.equal(after.next, before.next);
  const old = new Set(before.all.map(String)), added = after.all.filter((q) => !old.has(String(q)));
  assert.deepEqual(added.map((q) => q[1]), [0, 0]);
  assert.ok(added.every((q) => q[0] >= 1000));
});

test('a lookup that finds nothing and an unknown drop key are errors', () => {
  for (const data of [(T) => T.road(99999, null), (T) => T.building('没有这栋楼', null), (T) => T.drop('nothing')]) assert.throws(() => withZones({ id: 'a', data }), /corrections/);
});

test('each planted area has a seed of its own', () => {
  const grow = (...names) => {
    const { run, ctx } = withZones({ id: 'a', plant(G) { for (const n of names) G.area(n, (A) => A.fill([[0, 0], [40, 0], [40, 40], [0, 40]], 6, [['camphor', 2], ['willow', 1]])); } });
    ctx.out = []; run('CORR.plant({ put: (t) => out.push(t), free: () => true, solid: () => false, dens: 1 })'); return plain(ctx.out);
  };
  const b = grow('b'), ab = grow('a', 'b');
  assert.ok(b.length > 20);
  assert.deepEqual(ab.slice(-b.length), b);
  assert.notDeepEqual(ab.slice(0, 5), b.slice(0, 5));
});

test('no lamp post stands on a carriageway or in a building', () => {
  const { run } = sceneContext({ variables: ['HARD_GROUND'] });
  run('buildBuildings();buildBridges()');
  const { poles, roads, houses } = run(`({ poles: seatLamps(D.r.flatMap((r) => { const out = [];
      for (const side of [1, -1]) { const line = offsetLine(r.p, side * (roadW(r) / 2 + 0.9)), cum = cumLen(line); for (let s = 5; s < cum.at(-1); s += 28) { const q = sampleAt(line, cum, s); out.push([q.x, q.z, 0, 6.5]); } }
      return out; })),
    roads: D.r.filter((r) => r.t !== 'proposed' && r.t !== 'construction').map((r) => ({ p: r.p, w: roadW(r) / 2 })), houses: BLD.filter((b) => b.cls.special !== 'station').flatMap((b) => solidFootprints(b)) })`);
  const { segDist, pip } = run('({ segDist, pip })');
  assert.ok(poles.length > 400, `${poles.length} lamps`);
  const onRoad = poles.filter(([x, z]) => roads.some((r) => r.p.some((a, i) => i > 0 && segDist(x, z, [...r.p[i - 1], ...a]) < r.w)));
  assert.deepEqual(plain(onRoad), []);
  assert.deepEqual(plain(poles.filter(([x, z]) => houses.some((p) => pip(x, z, p)))), []);
});

test('the stairs of the lake deck carry a walker over the water, between their two railings', () => {
  const { run } = sceneContext({ variables: ['WSEG'] });
  run('buildBuildings();buildBridges();buildCorrections()');
  const at = run('(x, z) => groundAt(x, z)'), wet = run('(x, z) => inWater(x, z)');
  assert.ok(wet(-341.7, -35.5), 'the upper steps stand over the lake');
  let last = at(-341.7, -46.5); assert.ok(last < 0.3);
  for (let z = -46; z <= -20; z += 0.25) { const y = at(-341.7, z); assert.ok(y >= last - 0.01 && y - last <= 0.5, `step from ${last} to ${y} at z ${z}`); last = y; }
  assert.ok(Math.abs(last - 2.2) < 0.01);
  const segs = run('WSEG'), blocked = (x) => segs.some((s) => Math.abs(s[0] - x) < 0.2 && Math.abs(s[2] - x) < 0.2 && Math.min(s[1], s[3]) < -38 && Math.max(s[1], s[3]) > -39);
  assert.ok(blocked(-344.4) && blocked(-339.1), 'a railing on each side');
});
