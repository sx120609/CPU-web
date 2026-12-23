import test from 'node:test';
import assert from 'node:assert/strict';
import { sceneContext } from './helpers/campus3dScene.mjs';

const { run } = sceneContext();
const reset = `for (const k of Object.keys(BUFS)) delete BUFS[k]; WSEG.length = LAMPS_SET.length = ROOF.LIST.length = 0;`;
// One building the way a corrections file raises it: own facade, faces by side and storey, roof, plant, ribbon wall and a lamp.
const raise = `(K, b) => {
  const main = K.facade('kitTest', { bw: 3.4, fh: 3.6, lit: 0.3, relief: 0 }, (P) => { P.wall('#77746f'); P.cell((x, y) => P.win(x + 8, y + 10, 30, 40, { mull: '#ffffff', mn: 2 })); });
  const p = [[0, 0], [68, 0], [68, 18], [0, 18]], h = 18;
  K.addFaces(p, { long: main, gable: 'concrete', ground: 'f:podium' }, 0, h);
  K.roofKit.style(p, { type: 'lab', skin: 'roof:slab' });
  K.addCap('roof:light', p, h); K.addParapet('trim:white', p, h, 1, 0.4); K.roofKit(p, h);
  const w = K.ribbonWall([[80, 0], [120, 0], [120, 15], [80, 15]], 0, 5, { closed: true, round: 3, ground: 'solid' });
  K.addCap(K.roofKit.skinKey('roof:slab'), w.line, 21); K.roofKit(w.line, 21, { type: 'research' });
  K.facadeLine(main, [[0, 30], [0, 40], [4, 50]], 0, 7.2);
  K.lamp(10, 60, 0, { double: true });
  return w;
}`;
const totals = () => JSON.parse(run(`JSON.stringify({ keys: Object.keys(BUFS), tris: Object.values(BUFS).reduce((a, B) => a + B.p.length / 9, 0), walls: WSEG.length, plant: ROOF.LIST.length, lamps: LAMPS_SET.length })`));

test('a corrections file reaches facades, faces, roofs, ribbon walls and lamps through K', () => {
  const top = run(`${reset} facadesReady = true; (${raise})(correctionKit(), {}).top`), t = totals();
  assert.ok(Math.abs(top - 22.1) < 1e-9);
  for (const k of ['f:kitTest', 'f:podium', 'concrete', 'roof:slab']) assert.ok(t.keys.includes(k), k);
  assert.ok(t.keys.some((k) => k.startsWith('rw:glass')) && !t.keys.includes('roof:light'));
  assert.ok(t.plant > 30 && t.lamps === 1 && t.walls > 20, JSON.stringify(t));
  assert.equal(run(`Object.values(BUFS).every((B) => { for (let i = 0; i < B.n.length; i += 3) if (!(Math.abs(Math.hypot(B.n[i], B.n[i + 1], B.n[i + 2]) - 1) < 1e-6)) return false; return true; })`), true);
});

test('raising it again gives the same thing, and a dry run leaves nothing', () => {
  const once = totals(); run(`${reset} (${raise})(correctionKit(), {}); 0`); assert.deepEqual(totals(), once);
  run(`dryRun(() => (${raise})(correctionKit(), {})); 0`); assert.deepEqual(totals(), once);
});
