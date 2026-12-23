// What all zones share: faces in one plane, clipped hedges, the picture of lamp light.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_SHIFT, separateCoplanar } from '../src/views/services/campus3d/coplanar.js';
import { createNightLight, lampPool, NIGHT_GLSL } from '../src/views/services/campus3d/nightLight.js';
import { NIGHT_PLACES } from '../src/views/services/campus3d/corrections/nightPlaces.js';
import { sceneContext } from './helpers/campus3dScene.mjs';

// a horizontal square at height y, as two triangles of one owner
const slab = (B, owner, x, z, w, y = 2) => {
  for (const t of [[[0, 0], [0, 1], [1, 1]], [[0, 0], [1, 1], [1, 0]]]) { for (const [i, j] of t) { B.p.push(x + i * w, y, z + j * w); B.n.push(0, 1, 0); } B.o.push(owner); }
};
const make = () => ({ p: [], n: [], o: [] });
const heights = (B, quad) => [...new Set(B.p.filter((_, i) => i % 3 === 1).slice(quad * 6, quad * 6 + 6))];

test('faces in one plane move apart only where they overlap', () => {
  const A = make(), B = make();
  slab(A, 1, 0, 0, 10); slab(B, 2, 2, 2, 3); // a small slab on a large one
  slab(A, 3, 20, 0, 5); slab(B, 4, 25, 0, 5); // side by side, sharing an edge
  slab(A, 5, 200, 0, 5); // alone, far away in the same plane
  separateCoplanar([A, B]);
  assert.deepEqual(heights(A, 0), [2]); assert.equal(heights(B, 0).length, 1, 'both halves move together');
  assert.ok(heights(B, 0)[0] > 2.004 && heights(B, 0)[0] <= 2 + MAX_SHIFT + 1e-9);
  for (const [buf, q] of [[A, 1], [B, 1], [A, 2]]) assert.deepEqual(heights(buf, q), [2]);
});

test('the shift never exceeds the cap, however many faces share a plane', () => {
  assert.ok(MAX_SHIFT <= 0.03);
  const bufs = []; for (let i = 0; i < 60; i++) { const B = make(); slab(B, i, (i % 6) * 0.2 + Math.floor(i / 6) * 50, 0, 8 - (i % 6)); bufs.push(B); }
  assert.ok(separateCoplanar(bufs) <= MAX_SHIFT + 1e-9);
  const tops = bufs.map((B) => heights(B, 0)[0]); assert.ok(Math.max(...tops) <= 2 + MAX_SHIFT + 1e-9);
  for (let i = 0; i < 60; i += 6) { const heap = tops.slice(i, i + 6).sort((a, b) => a - b); for (let k = 1; k < 6; k++) assert.ok(heap[k] - heap[k - 1] > 0.004, 'all six are told apart'); assert.deepEqual(heap, tops.slice(0, 6).sort((a, b) => a - b), 'every heap counts for itself'); }
});

test('faces that must stay push the others away', () => {
  const A = make(), B = make(); slab(A, 1, 0, 0, 2); slab(B, 2, 0, 0, 9);
  separateCoplanar([A, B], (i) => i === 0);
  assert.deepEqual(heights(A, 0), [2]); assert.ok(heights(B, 0)[0] > 2.004);
});

test('no face of the built campus moves more than the cap, and hedges are whole', () => {
  const { run } = sceneContext();
  const out = JSON.parse(run(`(() => { buildBuildings(); buildCorrections(); const keys = Object.keys(BUFS), list = Object.values(BUFS);
    let flat = 0; for (const [k, B] of Object.entries(BUFS)) if (k.startsWith('hedge:')) for (let o = 0; o < B.p.length; o += 9) { const p = B.p, u = [0, 1, 2].map((i) => p[o + 3 + i] - p[o + i]), v = [0, 1, 2].map((i) => p[o + 6 + i] - p[o + i]); if (Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) < 1e-6 || !B.n.slice(o, o + 9).every(Number.isFinite)) flat++; }
    const before = list.map((B) => Float64Array.from(B.p)), most = separateCoplanar(list, (i) => keys[i].startsWith('hedge:')); let real = 0;
    list.forEach((B, k) => { for (let o = 0; o < B.p.length; o += 3) { const d = Math.hypot(B.p[o] - before[k][o], B.p[o + 1] - before[k][o + 1], B.p[o + 2] - before[k][o + 2]); if (d > real) real = d; } });
    return JSON.stringify({ most, real, flat, hedges: keys.filter((k) => k.startsWith('hedge:')).length }); })()`));
  assert.ok(out.hedges > 2); assert.equal(out.flat, 0, 'no hedge face without area');
  assert.ok(out.most > 0 && out.most <= MAX_SHIFT + 1e-9, `shift ${out.most}`);
  assert.ok(out.real <= 0.06, `with the lift of ground slabs ${out.real}`);
});

test('lamp light: pools under lamps, dark in between, washes on walls', () => {
  const N = createNightLight([0, 0, 200, 100], 1); assert.equal(N.W * N.H, 20000);
  N.pool(50, 50, lampPool(6.5)); N.pool(120, 50, lampPool(4)); N.spread([160, 40], [180, 40], { r: 3, k: 1, wall: true });
  const P = N.pixels(), at = (x, z) => [...P.subarray((z * N.W + x) * 4, (z * N.W + x) * 4 + 4)];
  assert.ok(at(50, 50)[0] > 150 && at(50, 50)[1] === 0); assert.ok(at(120, 50)[1] > 130 && at(120, 50)[0] === 0, 'path lamps by the lake are cooler');
  assert.deepEqual(at(85, 50), [0, 0, 0, 0]); assert.ok(at(170, 40)[3] > 150 && at(170, 40)[0] === 0);
  assert.match(NIGHT_GLSL, /uLamps > 0\.0/, 'free by day');
});

test('every place lit at night lies on campus', () => {
  const { run } = sceneContext(), b = JSON.parse(run('JSON.stringify(pBox(CAMPUS))'));
  for (const [from, to] of NIGHT_PLACES) for (const [x, z] of [from, to]) assert.ok(x > b[0] - 15 && x < b[2] + 15 && z > b[1] - 15 && z < b[3] + 15, `${x}, ${z}`);
});
