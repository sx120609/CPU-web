import test from 'node:test';
import assert from 'node:assert/strict';
import { sceneContext } from './helpers/campus3dScene.mjs';

const { run } = sceneContext();
// Quads of one buffer as { u, v, y, len }: the extent of the texture and of the wall, and whether it is bare wall.
const quads = (code, key) => JSON.parse(run(`(() => { for (const k of Object.keys(BUFS)) delete BUFS[k]; ${code}; const B = BUFS['${key}'] || { p: [], u: [] }, out = [];
  for (let i = 0; i < B.p.length / 3; i += 6) { const n = [0, 1, 2, 3, 4, 5].map((k) => i + k), U = n.map((k) => B.u[k * 2]), V = n.map((k) => B.u[k * 2 + 1]), X = n.map((k) => B.p[k * 3]), Y = n.map((k) => B.p[k * 3 + 1]), Z = n.map((k) => B.p[k * 3 + 2]), d = (a) => Math.max(...a) - Math.min(...a);
    out.push({ bays: d(U) * 8, rows: d(V) * 4, start: Math.min(...U) % 1, y0: Math.min(...Y), y1: Math.max(...Y), len: Math.hypot(d(X), d(Z)) }); }
  return JSON.stringify(out); })()`));
const near = (a, b) => Math.abs(a - b) < 1e-6;

test('every face of a building carries whole bays and whole storeys', () => {
  const q = quads(`addWalls('f:plain', [[0, 0], [31, 0], [31, 13], [0, 13]], 0, 11.5)`, 'f:plain'), grid = q.filter((w) => w.rows > 0);
  assert.deepEqual(grid.map((w) => Math.round(w.bays * 1e6) / 1e6).sort(), [4, 4, 9, 9]);
  assert.ok(grid.every((w) => near(w.rows, 3) && near(w.start, 0) && near(w.y1, 10.8)), 'three storeys of 3.6 m, starting at a corner');
  const bare = q.filter((w) => !w.rows);
  assert.equal(bare.length, 4);
  assert.ok(bare.every((w) => near(w.y0, 10.8) && near(w.y1, 11.5) && w.bays === 0), 'bare wall above them');
});

test('short returns stay bare, curtain walls stretch, round corners share one run', () => {
  const step = quads(`addWalls('f:plain', [[0, 0], [20, 0], [20, 1.5], [40, 1.5], [40, 20], [0, 20]], 0, 7.2)`, 'f:plain').find((w) => near(w.len, 1.5));
  assert.equal(step.rows, 0);
  assert.ok(quads(`addWalls('f:glass', [[0, 0], [16, 0], [16, 16], [0, 16]], 0, 10)`, 'f:glass').every((w) => w.rows === 3 || near(w.rows, 3)), '10 m of glass is three storeys to the top');
  const round = quads(`addWalls('f:plain', Array.from({ length: 40 }, (_, i) => [Math.cos(i * Math.PI / 20) * 12, Math.sin(i * Math.PI / 20) * 12]), 0, 3.6)`, 'f:plain'), bays = round.reduce((s, w) => s + w.bays, 0);
  assert.equal(round.length, 40); assert.ok(near(bays, Math.round(bays)) && bays > 15, 'the ring closes on a whole number of windows');
});

test('a facade can be defined after the materials were made, once per name', () => {
  assert.equal(run(`facadesReady = true; facade('late', { bw: 3, fh: 3.5, lit: 0.2 }, () => {})`), 'f:late');
  assert.equal(run(`typeof Object.getOwnPropertyDescriptor(MAT, 'f:late').get`), 'function');
  assert.equal(run(`facade('late', { bw: 9 }, () => {}); FAC.late.bw`), 3, 'raising a building twice changes nothing');
  assert.throws(() => run(`facade('teach', {}, () => {})`), /built in/);
  assert.ok(quads(`addWalls('f:late', [[0, 0], [12, 0], [12, 12], [0, 12]], 0, 7)`, 'f:late').every((w) => near(w.bays, 4) && near(w.rows, 2)));
});

test('sides, ends, ground floor and top storey get their own material', () => {
  const build = `addFaces([[0, 0], [40, 0], [40, 12], [0, 12]], { long: 'f:lab', gable: 'concrete', ground: 'f:podium', top: { long: 'f:teach', gable: 'concrete' } }, 0, 20.5)`;
  assert.deepEqual(quads(build, 'f:lab').map((w) => [w.y0, w.y1, w.len]), [[4.5, 16.5, 40], [4.5, 16.5, 40]]);
  assert.equal(quads(build, 'f:podium').length, 4); assert.equal(quads(build, 'f:teach').length, 2); assert.equal(quads(build, 'concrete').length, 4);
  assert.equal(run(`WSEG.length = 0; ${build}; WSEG.length`), 4, 'one collision wall to a face');
});

test('faces without area are never emitted: their zero normal turns black at night', () => {
  assert.equal(run(`(() => { const B = new GB(); B.quadO([0, 0, 0], [1, 0, 0], [1, 1, 0], [1, 1, 0], 0, 0, 1); B.tri([0, 0, 0], [1, 1, 1], [2, 2, 2]); return B.p.length; })()`), 9);
});
