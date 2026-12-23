import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as THREE from 'three';
import { roofTools } from './helpers/campus3dRoofs.mjs';
import { roofStyle } from '../src/views/services/campus3d/roofKit.js';
import { lampParts, lampHeads } from '../src/views/services/campus3d/streetLamps.js';

const app = readFileSync(new URL('../src/views/services/campus3d/app.js', import.meta.url), 'utf8');
const slice = (a, b) => app.slice(app.indexOf(a), app.indexOf(b));
const ctx = vm.createContext({ THREE, FAC: {}, FLAGS: [], STEP_SURF: [], BRIDGES: [], BLD: [] });
vm.runInContext([slice('const clamp =', 'const LAT0 ='), slice('function pArea(', 'class Grid {'), slice('class GB {', 'function textCanvas(')].join('\n'), ctx);
const M = vm.runInContext('({ obb, pip, insetPoly, pArea, addWalls, addCap, addBox, addParapet, recWall, buf, BUFS, WSEG, dryRun, use: (r) => { ROOF = r; } })', ctx);
const kit = (over = {}) => { const [roof, ribbon] = roofTools({ ...M, ...over }); M.use(roof); return { roof, ribbon }; };
const bar = [[0, 0], [82, 0], [82, 20], [0, 20]], hall = [[0, 0], [80, 0], [80, 18], [48, 18], [48, 36], [80, 36], [80, 54], [0, 54], [0, 36], [32, 36], [32, 18], [0, 18]];
const vertices = (meshes) => meshes.flatMap((m) => { const p = m.geometry.attributes.position.array; return Array.from({ length: p.length / 3 }, (_, i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]); });

test('plant stays on the roof it was made for, also on an H plan', () => {
  for (const [p, type] of [[bar, 'research'], [hall, 'lab'], [bar, 'light'], [bar, 'teach']]) {
    const { roof } = kit(); roof(p, 24, { type, seed: 5 });
    assert.ok(roof.LIST.length > (type === 'teach' ? 5 : 15), `${type}: ${roof.LIST.length} parts`);
    for (const [x, y, z] of vertices(roof.bake())) { assert.ok(y > 23.9 && y < 31, `${type} at ${y}`); assert.ok(M.pip(x, z, p), `${type} leaves the roof at ${x},${z}`); }
  }
});

test('the same roof is planned the same way twice, and no face lacks an area or a normal', () => {
  const run = () => { const { roof } = kit(); roof(bar, 24, { type: 'research' }); return roof.bake(); };
  const a = run(), b = run(); assert.deepEqual(vertices(a), vertices(b));
  for (const m of a) {
    const p = m.geometry.attributes.position, n = m.geometry.attributes.normal, v = [0, 1, 2].map(() => new THREE.Vector3());
    for (let i = 0; i < p.count; i += 3) { v.forEach((q, k) => q.fromBufferAttribute(p, i + k)); assert.ok(new THREE.Triangle(...v).getArea() > 1e-8); for (let k = 0; k < 3; k++) assert.ok(Math.abs(Math.hypot(n.getX(i + k), n.getY(i + k), n.getZ(i + k)) - 1) < 0.05); }
  }
});

test('nothing is placed in the way of the coaster', () => {
  const inWay = (x, z, top, reach) => top > 20 && Math.abs(x - 41) < reach + 4, { roof } = kit({ inCoasterWay: inWay });
  roof(bar, 24, { type: 'research', seed: 5 });
  assert.ok(roof.LIST.length > 8);
  for (const [x] of vertices(roof.bake())) assert.ok(Math.abs(x - 41) > 5, `plant at ${x} beside the track`);
  assert.equal(roof.place('tank', 41, 24, 10), false);
});

test('a dry run takes the plant back with everything else', () => {
  const { roof } = kit(); roof(bar, 24, { type: 'lab' }); const n = roof.LIST.length, walls = M.WSEG.length;
  M.dryRun(() => roof(hall, 12, { type: 'research' }));
  assert.equal(roof.LIST.length, n); assert.equal(M.WSEG.length, walls);
});

test('roof surfaces run along the building and the outskirts keep the old ones', () => {
  const { roof } = kit(), c = Math.cos(0.5), s = Math.sin(0.5), turned = bar.map(([x, z]) => [x * c - z * s, x * s + z * c]);
  assert.deepEqual(roof.skin('roof:light', turned), ['roof:light', null]);
  const [key, frame] = roof.skin('roof:slab', turned); assert.equal(key, 'roof:slab');
  const uv = turned.map(frame); assert.ok(Math.abs(uv[0][1] - uv[1][1]) < 1e-9, 'joints follow the long side'); assert.ok(Math.abs(Math.abs(uv[1][0] - uv[0][0]) - 82 / 12) < 1e-9);
  assert.equal(roofStyle('化学楼').type, 'lab'); assert.equal(roofStyle('新建科研楼 B').skin, 'roof:slab'); assert.equal(roofStyle('').type, 'plain');
});

test('a ribbon wall faces outwards on rings of either direction and on open lines', () => {
  for (const ring of [bar, [...bar].reverse()]) {
    const { ribbon } = kit(); for (const k of Object.keys(M.BUFS)) delete M.BUFS[k];
    const w = ribbon(ring, 0, 5, { closed: true, round: 3, ground: 'solid', band: 2 }); assert.ok(Math.abs(w.top - 23) < 1e-9); assert.ok(w.line.length > 20);
    let out = 0;
    for (const [k, B] of Object.entries(M.BUFS)) for (let i = 0; i < B.p.length; i += 3) {
      assert.ok(Math.abs(Math.hypot(B.n[i], B.n[i + 1], B.n[i + 2]) - 1) < 1e-6, k);
      if (/glass/.test(k)) { out++; assert.ok(B.n[i] * (B.p[i] - 41) / 41 + B.n[i + 2] * (B.p[i + 2] - 10) / 10 > 0, 'glass looks out'); assert.ok(B.p[i + 1] > 4.2); }
    }
    assert.ok(out > 100);
  }
  const { ribbon } = kit(); for (const k of Object.keys(M.BUFS)) delete M.BUFS[k];
  ribbon([[0, 0], [0, 10], [2, 20]], 0, 3, { ground: 'open' });
  const glass = Object.entries(M.BUFS).find(([k]) => /glass/.test(k))[1]; assert.ok(glass.n.filter((_, i) => i % 3 === 0).every((x) => x > 0.9), 'the left hand is outside');
});

test('street lamps bend over the road, with a second arm behind only where asked', () => {
  const box = (g) => { const b = new THREE.Box3(); for (const [q] of g) { q.computeBoundingBox(); b.union(q.boundingBox); } return b; };
  const one = lampParts(THREE, 6.5), two = lampParts(THREE, 6.5, { double: true });
  assert.ok(box(one.head).min.z > 1.5 && box(one.pole).min.z > -0.3); assert.ok(box(two.head).min.z < -1.4);
  assert.equal(lampHeads(6.5).length, 1); assert.equal(lampHeads(6.5, true).length, 2); assert.equal(lampHeads(3.4)[0][1], 0);
});
