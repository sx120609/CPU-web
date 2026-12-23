import test from 'node:test';
import assert from 'node:assert/strict';
import { sceneContext } from './helpers/campus3dScene.mjs';
import { RAMPS, rampGround, rampSurface } from '../src/views/services/campus3d/corrections/garageRamps.js';

const area = (p) => Math.abs(p.reduce((s, [x, z], i) => { const [a, b] = p[(i + 1) % p.length]; return s + x * b - a * z; }, 0)) / 2;

test('both garage ramps go down at a gradient a car can drive, to a depth a van fits into', () => {
  for (const r of RAMPS) {
    assert.ok(Math.abs(r.floor(0)) < 1e-9);
    let steepest = 0;
    for (let s = 0; s < r.len; s += 0.25) { const g = (r.floor(s) - r.floor(s + 0.25)) / 0.25; assert.ok(g > -1e-9, 'never up again'); steepest = Math.max(steepest, g); }
    assert.ok(steepest > 0.09 && steepest <= 0.151, `gradient ${steepest}`);
    const underRoof = r.floor(r.len * (1 - r.cover)); // the lowest edge above hangs 0.25 m below the ground or stands above it
    assert.ok((r.glass ? 0 : -0.25) - underRoof > 2.2, `head room ${-underRoof}`);
    assert.ok(Math.abs(r.floor(r.len) + r.depth) < 1e-6, 'level before the shutter');
  }
});

test('the floor people walk on follows the stations without a step', () => {
  const st = [0, 1, 2, 3].map((i) => ({ a: [i * 2, 0], b: [i * 2 + 0.4, 5], y: -i * 0.3 })), y = rampSurface(st);
  assert.ok(Math.abs(y(0.2, 2.5)) < 1e-9); assert.ok(Math.abs(y(3.2, 2.5) + 0.45) < 1e-9); assert.ok(Math.abs(y(6.2, 2.5) + 0.9) < 1e-9);
  assert.equal(y(-1, 2.5), 0); assert.ok(Math.abs(y(9, 2.5) + 0.9) < 1e-9);
  for (let x = 0; x < 6; x += 0.05) assert.ok(Math.abs(y(x, 2) - y(x + 0.05, 2)) < 0.01);
});

test('the ground is open over the ramps and nowhere else', () => {
  const { run, ctx } = sceneContext({ functions: ['openGround'] });
  const cuts = rampGround.filter((q) => q.cut).map((q) => q.p); assert.equal(cuts.length, 2);
  ctx.cuts = cuts;
  const g = run(`(() => { HARD_GROUND = cuts.map((p) => ({ cut: true, p })); const g = new THREE.PlaneGeometry(1000, 1000); g.rotateX(-Math.PI / 2); g.translate(0, -0.12, -400); const o = openGround(g);
    return { p: [...o.attributes.position.array], u: [...o.attributes.uv.array], i: [...o.index.array] }; })()`);
  let open = 1e6;
  for (let k = 0; k < g.i.length; k += 3) {
    const [a, b, c] = [0, 1, 2].map((j) => g.i[k + j] * 3), up = (g.p[b + 2] - g.p[a + 2]) * (g.p[c] - g.p[a]) - (g.p[b] - g.p[a]) * (g.p[c + 2] - g.p[a + 2]);
    assert.ok(up > 0, `every face looks up and has an area: ${up} ${[a, b, c].map((q) => [g.p[q], g.p[q + 2]])}`); open -= up / 2;
  }
  assert.ok(Math.abs(open - area(cuts[0]) - area(cuts[1])) < 1, `${open}`);
  for (let i = 0; i < g.p.length / 3; i++) { assert.ok(Math.abs(g.u[i * 2] - (g.p[i * 3] + 500) / 1000) < 1e-4); assert.ok(Math.abs(g.u[i * 2 + 1] - (100 - g.p[i * 3 + 2]) / 1000) < 1e-4); }
});
