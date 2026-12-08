// iOS 4.22: changes to single meetings made in quick succession are saved one after another.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../web/package.json', import.meta.url));
const { transformSync } = require('esbuild');
const source = readFileSync(new URL('../entry/src/main/ets/schedule/NativeScheduleStore.ets', import.meta.url), 'utf8').replace('@Observed', '');
const context = vm.createContext({ module: { exports: {} } });
vm.runInContext(transformSync(source, { loader: 'ts', format: 'cjs' }).code, context);

test('quick successive meeting changes are saved in order and read back once', async () => {
  const store = new context.module.exports.NativeScheduleStore();
  const started = []; const finish = []; let loads = 0;
  store.load = () => { loads += 1; };
  store.occurrenceSaver = (request) => new Promise((resolve) => { started.push(request.date); finish.push(resolve); });
  const first = store.changeOccurrence(['k1'], '2026-12-08');
  const second = store.changeOccurrence(['k1'], '2026-12-09');
  await new Promise(setImmediate);
  // The second waits for the first.
  assert.deepEqual([...started], ['2026-12-08']);
  finish[0]('');
  await new Promise(setImmediate);
  assert.deepEqual([...started], ['2026-12-08', '2026-12-09']);
  assert.equal(loads, 0);
  finish[1]('冲突了');
  assert.equal(await first, '');
  assert.equal(await second, '冲突了');
  // One read after the queue drains, since a change in it was saved.
  assert.equal(loads, 1);
  // A failure does not stop the next one.
  store.occurrenceSaver = () => Promise.reject(new Error('offline'));
  assert.equal(await store.changeOccurrence(['k1'], '2026-12-10'), '没能保存，请检查网络后再试');
  store.occurrenceSaver = () => Promise.resolve('');
  assert.equal(await store.changeOccurrence(['k1'], '2026-12-11'), '');
  assert.equal(loads, 2);
});
