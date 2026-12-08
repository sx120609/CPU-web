// The bundled 考试安排 bridge: the live site installs CPUTimeNativeExams only for CPUTimeNative/ user
// agents, so the HarmonyOS app brings its own over the same GET /api/jwxt/exams as the 考试 tab.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../../', import.meta.url));
const require = createRequire(`${root}web/package.json`);
const { build } = require('esbuild');

async function load() {
  const out = await build({
    stdin: { contents: "import { installHarmonyExams } from './harmony/bridge/exams'; globalThis.installHarmonyExams = installHarmonyExams;",
      resolveDir: root, loader: 'ts' },
    bundle: true, write: false, format: 'iife', platform: 'neutral', target: 'es2020',
    alias: { '@': `${root}web/src` },
    plugins: [{ name: 'stubs', setup(builder) {
      builder.onResolve({ filter: /^\.\/adapters$|^vue$|^@\/stores\/(auth|jwxt|site)$|^@\/api\/(jwxt|site|request)$|^\.\/clientInfo$/ },
        () => ({ path: 'stub', namespace: 'stub' }));
      builder.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ loader: 'js', contents:
        'export const useAuthStore = () => globalThis.auth; export const useJwxtStore = () => globalThis.jwxt;'
        + ' export const useSiteStore = () => globalThis.site; export const watch = () => () => {};'
        + ' export const jwxtApi = { exams: (params) => globalThis.examsCall(params) }; export const isNativeScheduleShell = () => true;'
        + ' export const isIosNextNativeShell = () => true; export const siteApi = {}; export const setSchoolChoice = () => {};'
        + ' export const liveApp = () => null;' }));
    } }],
  });
  new Function(out.outputFiles[0].text)();
}

test('reads 考试安排 with the class choice, and says when the school has none or 教务 is signed out', async () => {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  globalThis.window = globalThis;
  globalThis.auth = { isLoggedIn: true, ready: true, user: { id: 7 }, academicIdentity: 'undergraduate' };
  globalThis.jwxt = { isLoggedIn: true, withSessionRetry: (task) => task() };
  globalThis.site = { school: { academicViews: ['schedule', 'exams'] } };
  store.set('cpu-class-exam-choice-v1', JSON.stringify({ u7: { scheduleId: 's', classId: '12345678', groups: {}, savedAt: 1 } }));
  const calls = [];
  globalThis.examsCall = async (params) => {
    calls.push(params);
    return { parsed: { currentSemester: '2026-2027-1', list: [{ courseName: ' 药理学 ', examTime: '2027-01-05(09:00-11:00)', location: 'A201' },
      { courseName: '' }] } };
  };
  await load();
  globalThis.installHarmonyExams();
  const reply = await window.CPUTimeNativeExams({});
  assert.equal(reply.supported, true);
  assert.equal(reply.authenticated, true);
  assert.equal(reply.semester, '2026-2027-1');
  assert.ok(reply.account);
  assert.deepEqual(reply.list.map((row) => [row.courseName, row.examTime, row.location]), [['药理学', '2027-01-05(09:00-11:00)', 'A201']]);
  assert.deepEqual(calls[0], { classId: '12345678' });

  globalThis.examsCall = async () => { throw new Error('教务超时'); };
  assert.equal((await window.CPUTimeNativeExams({ semester: '2025-2026-2' })).error, '教务超时');
  globalThis.jwxt = { isLoggedIn: false };
  assert.deepEqual((await window.CPUTimeNativeExams({})).authenticated, false);
  // A school whose 教务 has no 考试安排: the app shows no entry.
  globalThis.site = { school: { academicViews: ['schedule'] } };
  assert.equal((await window.CPUTimeNativeExams({})).supported, false);
  // The default school's views when the server gives no list (多校 before academicViews): no 考试安排 either.
  globalThis.site = { school: {} };
  assert.equal((await window.CPUTimeNativeExams({})).supported, false);
  assert.match(readFileSync(`${root}harmony/entry/src/main/resources/rawfile/NativeWebCompatibility.js`, 'utf8'), /CPUTimeNativeExams/);
});
