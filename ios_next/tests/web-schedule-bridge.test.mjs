import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { build } from '../../web/node_modules/esbuild/lib/main.js';

const webRoot = fileURLToPath(new URL('../../web/src', import.meta.url));
const mocks = {
  vue: 'export const watch = (_, callback) => { const previous = globalThis.changed; globalThis.changed = () => { previous?.(); callback(); }; };',
  '@/api/jwxt': 'export const jwxtApi = globalThis.api;',
  '@/stores/auth': 'export const useAuthStore = () => globalThis.auth;',
  '@/stores/jwxt': 'export const useJwxtStore = () => globalThis.jwxt;',
  './clientInfo': 'export const isNativeScheduleShell = () => globalThis.native; export const isIosNextNativeShell = isNativeScheduleShell;',
};
const bundle = await build({
  entryPoints: [`${webRoot}/utils/iosNextScheduleBridge.ts`], bundle: true, write: false,
  format: 'iife', globalName: 'bridge', platform: 'browser', alias: { '@': webRoot },
  plugins: [{ name: 'session-mocks', setup(builder) {
    builder.onResolve({ filter: /.*/ }, args => args.path in mocks ? { path: args.path, namespace: 'mock' } : undefined);
    builder.onLoad({ filter: /.*/, namespace: 'mock' }, args => ({ contents: mocks[args.path], loader: 'js' }));
  } }],
});
const sample = () => ({
  scope: 'week',
  semesters: [{ value: '2025-2026-2', label: '春季学期', current: true }],
  weeks: [{ value: '1', label: '第 1 周', current: true }], currentSemester: '2025-2026-2', currentWeek: '1',
  cells: [{ day: 1, bigSlot: 1, courses: [{ name: '药理学', weeks: '1-8周(单)', weekList: [], teacher: '张老师' }] }],
});
function setup({ ready = true, loggedIn = true, storage = new Map(), session } = {}) {
  const context = vm.createContext({ localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) }, Error,
    sessionStorage: session && { getItem: k => session.get(k) ?? null, setItem: (k, v) => session.set(k, v), removeItem: k => session.delete(k) }, setTimeout: (fn, ms) => setTimeout(fn, Math.min(ms, 5)), native: true, window: { CPUTimeNative: { authChanged() {} } },
    auth: { ready, user: loggedIn ? { id: 1 } : null, academicIdentity: 'undergraduate', isLoggedIn: loggedIn },
    jwxt: { isLoggedIn: true, hydrate() {}, async ensureSession() { return this.isLoggedIn; }, withSessionRetry: fn => fn() },
    api: { async schedule() { return { parsed: sample() }; }, async calendar() { return { parsed: null }; },
      async getScheduleEdits() { return { edits: { hidden: [], custom: [] } }; },
      async graduateSchedule() { return { parsed: sample() }; } },
  });
  vm.runInContext(bundle.outputFiles[0].text, context);
  const authReports = [];
  context.window.CPUTimeNative.authChanged = (value, canAccessAdmin) => {
    authReports.push(typeof value === 'object' ? value : { account: value, canAccessAdmin });
  };
  context.bridge.installIosNextScheduleBridge();
  context.authReports = authReports;
  return context;
}

test('normal browser never installs native data access', () => {
  const ctx = setup();
  delete ctx.window.CPUTimeNativeScheduleFetch;
  ctx.native = false;
  ctx.bridge.installIosNextScheduleBridge();
  assert.equal(ctx.window.CPUTimeNativeScheduleFetch, undefined);
});

test('native auth does not report a bootstrap guest before the Web session is ready', () => {
  const ctx = setup({ ready: false, loggedIn: false });
  assert.equal(ctx.authReports.length, 0);

  ctx.auth.ready = true;
  ctx.auth.user = { id: 1 };
  ctx.auth.isLoggedIn = true;
  ctx.changed();
  assert.equal(ctx.authReports.length, 1);
  assert.equal(ctx.authReports[0].account.length > 0, true);
});

test('Harmony refresh starts current-week and metadata reads together without a redundant status probe', async () => {
  const ctx = setup(); ctx.bridge.installIosNextScheduleBridge(undefined, { fastRefresh:true });
  const requested = []; let finishSchedule;
  ctx.jwxt.ensureSession = async options => { assert.equal(options.refresh,false); return true; };
  ctx.api.schedule = params => { requested.push(['schedule',params.week,params.refresh]);
    return new Promise(resolve=>finishSchedule=()=>resolve({parsed:sample()})); };
  ctx.api.calendar = async () => { requested.push(['calendar']);return {parsed:null}; };
  ctx.api.getScheduleEdits = async () => { requested.push(['edits']);return {edits:{hidden:[],custom:[]}}; };
  const pending=ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2','1',true);
  await new Promise(setImmediate);
  assert.equal(requested.length,3);assert.deepEqual(requested.find(r=>r[0]==='schedule'),['schedule','1','1']);
  finishSchedule();const result=await pending;
  assert.equal(result.error,undefined);assert.equal(result.data.currentWeek,'1');
});

test('parallel refresh does not hide a saved-edit error or accept a switched account', async () => {
  const ctx=setup();ctx.bridge.installIosNextScheduleBridge(undefined,{fastRefresh:true});
  ctx.api.getScheduleEdits=async()=>{throw new Error('修改记录不可用');};
  const failed=await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2','1',true);
  assert.equal(failed.error,'修改记录不可用');assert.equal(failed.data,undefined);
  ctx.api.getScheduleEdits=async()=>{ctx.auth.user.id=2;ctx.changed();return {edits:{hidden:[],custom:[]}};};
  const switched=await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2','1',true);
  assert.equal(switched.auth.authenticated,false);assert.equal(switched.data,undefined);
});

test('superseded schedule selections resolve as cancellation, not a user-facing error', async () => {
  const ctx = setup();
  const allResolvers = [];
  ctx.api.schedule = params => {
    if (params.week === 'all') {
      return new Promise(resolve => allResolvers.push(resolve));
    }
    return Promise.resolve({ parsed: sample() });
  };
  ctx.api.calendar = async () => ({ parsed: null });
  ctx.api.getScheduleEdits = async () => ({ edits: { hidden: [], custom: [] } });
  const first = ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1');
  while (allResolvers.length < 1) await new Promise(setImmediate);
  const second = ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '2');
  while (allResolvers.length < 2) await new Promise(setImmediate);

  allResolvers[1]({ parsed: sample() });
  const secondResult = await second;
  assert.equal(secondResult.cancelled, undefined);
  assert.equal(secondResult.error, undefined);
  assert.ok(secondResult.data);

  allResolvers[0]({ parsed: sample() });
  const firstResult = await first;
  assert.equal(firstResult.cancelled, true);
  assert.equal(firstResult.error, undefined);
});

test('a superseded selection cannot publish after its week request finishes', async () => {
  const ctx = setup();
  let releaseWeekOne;
  let weekOneStarted;
  const started = new Promise(resolve => { weekOneStarted = resolve; });
  ctx.api.schedule = params => {
    if (params.week === 'all') return Promise.resolve({ parsed: { ...sample(), scope: 'week', currentWeek: '3' } });
    if (params.week === '1') {
      return new Promise(resolve => {
        releaseWeekOne = () => resolve({ parsed: { ...sample(), currentWeek: '1' } });
        weekOneStarted();
      });
    }
    return Promise.resolve({ parsed: { ...sample(), currentWeek: params.week } });
  };
  const first = ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1');
  await started;
  const second = ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '2');
  const secondResult = await second;
  assert.equal(secondResult.error, undefined);
  assert.equal(secondResult.data.currentWeek, '2');

  releaseWeekOne();
  const firstResult = await first;
  assert.equal(firstResult.cancelled, true);
  assert.equal(firstResult.error, undefined);
});

test('native payload uses real schedule, custom courses and normalized odd weeks', async () => {
  const ctx = setup();
  ctx.api.getScheduleEdits = async () => ({ edits: { hidden: [], custom: [{ id: 'extra', day: 2, bigSlot: 3,
    course: { name: '自习', weeks: '全部周', weekList: [] } }] } });
  const result = await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1', false);
  assert.equal(result.auth.authenticated, true);
  assert.equal(result.periods.length, 12);
  assert.equal(result.periods[0].number, 1);
  assert.equal(result.periods[0].startTime, '08:00');
  assert.equal(result.periods[0].endTime, '08:45');
  assert.equal(result.periods[11].number, 12);
  assert.equal(result.periods[11].endTime, '22:00');
  assert.deepEqual(Array.from(result.data.cells[0].courses[0].weekList), [1, 3, 5, 7]);
  assert.match(result.data.cells[0].courses[0].nativeId, /^[a-f0-9-]{36}$/);
  assert.equal(result.data.cells[1].courses[0].name, '自习');
  assert.match(result.data.cells[1].courses[0].nativeId, /^[a-f0-9-]{36}$/);
});

test('an edited copy reaches the native shell in place of its original, also without a hidden key', async () => {
  // An older restore left the copy without the hidden key: the course showed twice, side by side.
  const ctx = setup();
  const course = { name: '分子生物学', weeks: '1-9周', weekList: [1, 2, 3, 4, 5, 6, 7, 8, 9],
    teacher: '胡文军', location: 'E204', startSlot: 2, endSlot: 4 };
  ctx.api.schedule = async () => ({ parsed: { ...sample(), cells: [{ day: 3, bigSlot: 1, courses: [course] }] } });
  const sourceKey = ['jwxt', 3, 1, 2, 4, course.name, course.teacher, course.location, course.weeks].join('|');
  ctx.api.getScheduleEdits = async () => ({ edits: { hidden: [], custom: [{ id: 'edited', sourceKey, day: 3, bigSlot: 1,
    course: { ...course } }] } });
  const result = await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1', false);
  const courses = result.data.cells.flatMap(cell => cell.courses);
  assert.equal(courses.length, 1);
  assert.equal(courses[0].customId, 'edited');
  assert.equal(courses[0].orphaned, false);
});

test('native payload keeps bracketed parity markers separate for week filtering', async () => {
  const ctx = setup();
  ctx.api.schedule = async () => ({ parsed: {
    ...sample(),
    currentWeek: '2',
    cells: [{ day: 3, bigSlot: 1, courses: [
      { name: '单周课', weeks: '1-8周[单]', weekList: [] },
      { name: '双周课', weeks: '1-8周【双】', weekList: [] },
      { name: '单双课', weeks: '1-8周单双', weekList: [] },
    ] }],
  } });
  const result = await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '2');
  const courses = result.data.cells[0].courses;
  assert.deepEqual(Array.from(courses.find(course => course.name === '单周课').weekList), [1, 3, 5, 7]);
  assert.deepEqual(Array.from(courses.find(course => course.name === '双周课').weekList), [2, 4, 6, 8]);
  assert.deepEqual(Array.from(courses.find(course => course.name === '单双课').weekList), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test('legacy nested schedule fields are normalized for the native shell', async () => {
  const ctx = setup();
  ctx.api.schedule = async () => ({ parsed: { data: {
    semesterList: [{ id: '2024-2025-2', name: '春季学期', selected: '1' }],
    weekOptions: [{ code: '7', text: '第 7 周', current: 1 }],
    currentSemester: '2024-2025-2',
    currentWeek: 7,
    scheduleCells: [{ weekday: '2', section: '3', items: [{
      courseName: '实验课', jsmc: '李老师', jxcd: '实验室 201', zc: '1-8周(单)', jc: '第5-6节',
    }] }],
  } } });
  const result = await ctx.window.CPUTimeNativeScheduleFetch('2024-2025-2', '7');
  const cell = result.data.cells[0];
  const course = cell.courses[0];
  assert.equal(cell.day, 2);
  assert.equal(cell.bigSlot, 3);
  assert.equal(course.name, '实验课');
  assert.equal(course.teacher, '李老师');
  assert.equal(course.location, '实验室 201');
  assert.deepEqual(Array.from(course.weekList), [1, 3, 5, 7]);
  assert.equal(course.startSlot, 5);
  assert.equal(course.endSlot, 6);
  assert.equal(result.data.semesters[0].current, true);
  assert.equal(result.data.weeks[0].value, '7');
});

test('legacy week options default to the first week when no current marker exists', async () => {
  const ctx = setup();
  ctx.api.schedule = async () => ({ parsed: { data: {
    semesterList: [{ id: '2024-2025-2', name: '春季学期' }],
    weekOptions: [
      { code: '1', text: '第 1 周' },
      { code: '2', text: '第 2 周' },
    ],
    scheduleCells: [{ weekday: '1', section: '1', items: [{ courseName: '线性代数' }] }],
  } } });
  const result = await ctx.window.CPUTimeNativeScheduleFetch('2024-2025-2');
  assert.equal(result.data.currentWeek, '1');
  assert.equal(result.data.weeks[0].current, true);
  assert.equal(result.data.weeks[1].current, false);
});

test('historical semester responses cannot replace the session semester selector', async () => {
  const ctx = setup();
  const currentSemesters = [1, 2, 3, 4, 5].map((value) => ({
    value: `term-${value}`, label: `第 ${value} 个学期`, current: value === 1,
  }));
  const historicalSemesters = [...currentSemesters,
    { value: 'term-6', label: '历史学期 6', current: false },
    { value: 'term-7', label: '历史学期 7', current: false },
    { value: 'term-8', label: '历史学期 8', current: false },
  ];
  ctx.api.schedule = async (params) => ({ parsed: {
    ...sample(),
    semesters: params.semester === 'term-5' ? historicalSemesters : currentSemesters,
    currentSemester: params.semester || 'term-1',
  } });
  const first = await ctx.window.CPUTimeNativeScheduleFetch('term-1', '1');
  assert.equal(first.data.semesters.length, 5);

  // A JWXT status recovery must not make the next response authoritative.
  ctx.jwxt.isLoggedIn = false;
  ctx.changed();
  ctx.jwxt.isLoggedIn = true;
  ctx.changed();
  const historical = await ctx.window.CPUTimeNativeScheduleFetch('term-5', '1');
  assert.deepEqual(Array.from(historical.data.semesters, (item) => item.value),
    currentSemesters.map((item) => item.value));
});

test('legacy grid and flat course lists become native cells', async () => {
  const ctx = setup();
  ctx.api.schedule = async () => ({ parsed: {
    grid: [[null, { courseName: '高等数学', day: 1, bigSlot: 2, zc: '1-4周' }]],
    courses: [{ courseName: '大学英语', weekday: '3', lesson: '4', weeks: '2-6周' }],
    currentWeek: '2',
  } });
  const result = await ctx.window.CPUTimeNativeScheduleFetch('2024-2025-2', '2');
  assert.deepEqual(
    Array.from(result.data.cells, (cell) => [cell.day, cell.bigSlot, cell.courses[0].name]),
    [[1, 2, '高等数学'], [3, 4, '大学英语']],
  );
});

test('native course identity stays stable when teacher or room changes', async () => {
  const storage = new Map();
  const first = setup({ storage });
  const firstResult = await first.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1', false);

  const second = setup({ storage });
  second.api.schedule = async () => {
    const changed = sample();
    changed.cells[0].courses[0].teacher = '李老师';
    changed.cells[0].courses[0].location = '教学楼 201';
    return { parsed: changed };
  };
  const secondResult = await second.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1', false);

  assert.equal(
    firstResult.data.cells[0].courses[0].nativeId,
    secondResult.data.cells[0].courses[0].nativeId,
  );
});
test('unauthenticated sessions never request academic records', async () => {
  const ctx = setup();
  ctx.jwxt.isLoggedIn = false;
  ctx.api.schedule = () => { throw new Error('must not request'); };
  const result = await ctx.window.CPUTimeNativeScheduleFetch();
  assert.equal(result.auth.authenticated, false);
  assert.equal(result.data, undefined);
});
test('account changes discard an in-flight response', async () => {
  const ctx = setup();
  ctx.api.schedule = async () => { ctx.auth.user.id = 2; ctx.changed(); return { parsed: sample() }; };
  const result = await ctx.window.CPUTimeNativeScheduleFetch();
  assert.equal(result.auth.authenticated, false);
  assert.equal(result.data, undefined);
});
test('graduate identity uses graduate schedule and calendar without undergraduate edits', async () => {
  const ctx = setup();
  ctx.auth.academicIdentity = 'graduate';
  ctx.api.schedule = ctx.api.getScheduleEdits = () => { throw new Error('wrong identity API'); };
  const result = await ctx.window.CPUTimeNativeScheduleFetch();
  assert.equal(result.source, 'graduate');
  assert.ok(result.calendar.weeks.length);
});
test('saved-edit failure is explicit rather than silently showing original courses', async () => {
  const ctx = setup();
  ctx.api.getScheduleEdits = async () => { throw new Error('修改记录暂时不可用'); };
  const result = await ctx.window.CPUTimeNativeScheduleFetch();
  assert.equal(result.error, '修改记录暂时不可用');
  assert.equal(result.data, undefined);
});

test('undergraduate semester fetch includes future weeks and deduplicates repeated courses', async () => {
  const ctx = setup();
  const requested = [];
  ctx.api.schedule = async (params) => {
    requested.push(params.week);
    const data = sample();
    data.weeks = [1, 2, 3].map(value => ({ value: String(value), label: String(value) }));
    data.cells[0].courses[0].weeks = '1-3周';
    if (params.week === '3') data.cells[0].courses.push({ name: '第三周实验', weeks: '3周', weekList: [] });
    return { parsed: data };
  };
  const completed = new Promise(resolve => { ctx.window.CPUTimeNative.schedulePrefetched = resolve; });
  const first = await ctx.window.CPUTimeNativeScheduleFetch(undefined, '1');
  assert.equal(first.completeSemester, false);
  assert.deepEqual(requested, ['all']);
  const result = await completed;
  assert.equal(result.completeSemester, true);
  assert.deepEqual(requested, ['all', '2', '3']);
  assert.equal(result.data.cells[0].courses.length, 2);
});

test('parallel source records remain distinct for explicit conflict selection', async () => {
  const ctx = setup();
  ctx.api.schedule = async () => ({ parsed: {
    ...sample(),
    currentSemester: '2025-2026-2',
    cells: [
      { day: 3, bigSlot: 2, courses: [
        { name: '药理学实验', teacher: '张老师', location: '实验楼(201)', weeks: '1-8周', weekList: [1,2,3,4,5,6,7,8], startSlot: 3, endSlot: 4 },
        { name: '药理学实验', teacher: '张', location: '201', weeks: '2、4、6、8周', weekList: [2,4,6,8], sourceKey: 'jwxt-record-b', startSlot: 3, endSlot: 4 },
        { name: '药理学实验', teacher: '张老师', location: '实验楼 201', weeks: '1-8周', weekList: [1,2,3,4,5,6,7,8], startSlot: 3, endSlot: 3 },
        { name: '药理学实验', teacher: '张 老师', location: '实验楼201', weeks: '2、4、6、8周', weekList: [2,4,6,8], sourceKey: 'jwxt-record-c', startSlot: 3, endSlot: 3 },
        { name: '药理学实验', teacher: '李老师', location: '实验楼 201', weeks: '1-8周', weekList: [1,2,3,4,5,6,7,8], startSlot: 3, endSlot: 4 },
        { name: '药理学实验', teacher: '张老师', location: '实验楼 201', weeks: '1-8周', weekList: [1,2,3,4,5,6,7,8], startSlot: 5, endSlot: 6 },
      ] },
      { day: 3, bigSlot: 2, courses: [
        { name: '药理学实验', teacher: '张老师', location: '实验楼 201', weeks: '1-8周', weekList: [1,2,3,4,5,6,7,8], startSlot: 3, endSlot: 4 },
      ] },
    ],
  } });
  const result = await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1');
  const courses = result.data.cells.find(cell => cell.day === 3 && cell.bigSlot === 2).courses;
  assert.equal(courses.length, 7);
  assert.deepEqual(Array.from(courses.find(course => course.teacher === '张老师').weekList), [1,2,3,4,5,6,7,8]);
  assert.equal(courses.some(course => course.teacher === '李老师'), true);
});

test('ambiguous rows with different source records remain available for selection', async () => {
  const ctx = setup();
  ctx.api.schedule = async () => ({ parsed: {
    ...sample(),
    currentSemester: '2025-2026-2',
    cells: [
      { day: 3, bigSlot: 1, courses: [{ name: '实验课', teacher: '张老师', location: '实验楼(201)', weeks: '1-8周', weekList: [1,2,3,4,5,6,7,8], startSlot: 3, endSlot: 4 }] },
      { day: 3, bigSlot: 2, courses: [{ name: '实验课', teacher: '张', location: '201', weeks: '2、4、6、8周', weekList: [2,4,6,8], startSlot: 3, endSlot: 4 }] },
    ],
  } });
  const result = await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1');
  const courses = result.data.cells.flatMap(cell => cell.day === 3 ? cell.courses : []);
  assert.equal(courses.length, 2);
  assert.deepEqual(Array.from(courses[0].weekList), [1,2,3,4,5,6,7,8]);
});

test('different explicit source ids never merge based on a week subset', async () => {
  const ctx = setup();
  ctx.api.schedule = async () => ({ parsed: {
    ...sample(),
    currentSemester: '2025-2026-2',
    cells: [{ day: 3, bigSlot: 2, courses: [
      { name: '实验课', teacher: '张老师', location: '实验楼201', weeks: '1-8周', weekList: [1,2,3,4,5,6,7,8], sourceKey: 'jwxt:data-jxbid:row-a', startSlot: 3, endSlot: 4 },
      { name: '实验课', teacher: '张', location: '201', weeks: '2、4、6、8周', weekList: [2,4,6,8], sourceKey: 'jwxt:data-jxbid:row-b', startSlot: 3, endSlot: 4 },
    ] }],
  } });
  const result = await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1');
  const courses = result.data.cells.flatMap(cell => cell.day === 3 ? cell.courses : []);
  assert.equal(courses.length, 2);
  assert.deepEqual(Array.from(courses[0].weekList), [1,2,3,4,5,6,7,8]);
});

test('failed background work preserves the first week and retries only missing weeks', async () => {
  const ctx = setup();
  let fail = true;
  const requests = [];
  ctx.api.schedule = async (params) => {
    requests.push(params.week);
    if (params.week === '3' && fail) throw new Error('第三周读取失败');
    const data = sample();
    data.weeks = [1, 2, 3].map(value => ({ value: String(value) }));
    return { parsed: data };
  };
  let updates = 0;
  ctx.window.CPUTimeNative.schedulePrefetched = () => { updates++; };
  const first = await ctx.window.CPUTimeNativeScheduleFetch(undefined, '1');
  assert.ok(first.data);
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(updates, 0);
  fail = false;
  const completed = new Promise(resolve => { ctx.window.CPUTimeNative.schedulePrefetched = resolve; });
  await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1');
  await completed;
  assert.deepEqual(requests, ['all', '2', '3', '3']);
});

test('verified semester rules require one timetable request for every week selection', async () => {
  const ctx = setup();
  let calls = 0;
  let editCalls = 0;
  ctx.api.schedule = async (params) => {
    calls++;
    assert.equal(params.week, 'all');
    return { parsed: { ...sample(), scope: 'semester', currentWeek: '' } };
  };
  ctx.api.getScheduleEdits = async () => { editCalls++; return { edits: {} }; };
  const result = await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1');
  assert.equal(result.completeSemester, true);
  const later = await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '12');
  assert.equal(later.data.currentWeek, '12');
  assert.equal(calls, 1);
  assert.equal(editCalls, 1);
});

test('foreground requests share a background request for the same week', async () => {
  const ctx = setup();
  let release;
  let started;
  const waiting = new Promise(resolve => { started = resolve; });
  let weekTwoCalls = 0;
  ctx.api.schedule = async (params) => {
    const data = sample();
    data.weeks = [1, 2].map(value => ({ value: String(value) }));
    if (params.week === '2') {
      weekTwoCalls++;
      started();
      await new Promise(resolve => { release = resolve; });
    }
    return { parsed: data };
  };
  await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1');
  await waiting;
  const second = ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '2');
  release();
  assert.ok((await second).data);
  assert.equal(weekTwoCalls, 1);
});

test('account changes stop old background work before it can publish', async () => {
  const ctx = setup();
  let release;
  let started;
  const waiting = new Promise(resolve => { started = resolve; });
  let updates = 0;
  ctx.window.CPUTimeNative.schedulePrefetched = () => { updates++; };
  ctx.api.schedule = async (params) => {
    const data = sample();
    data.weeks = [1, 2].map(value => ({ value: String(value) }));
    if (params.week === '2') { started(); await new Promise(resolve => { release = resolve; }); }
    return { parsed: data };
  };
  await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1');
  await waiting;
  ctx.auth.user.id = 2;
  ctx.changed();
  release();
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(updates, 0);
});

test('manual refresh bypasses the server cache once, not once per teaching week', async () => {
  const ctx = setup();
  const requests = [];
  ctx.api.schedule = async (params) => {
    requests.push(params);
    return { parsed: { ...sample(), weeks: [1, 2, 3].map(value => ({ value: String(value) })) } };
  };
  const completed = new Promise(resolve => { ctx.window.CPUTimeNative.schedulePrefetched = resolve; });
  await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1', true);
  await completed;
  assert.equal(requests.filter(item => item.refresh === '1').length, 1);
});

test('an old server without scope is retried through the old weekly contract', async () => {
  const ctx = setup();
  const requests = [];
  ctx.api.schedule = async (params) => {
    requests.push(params.week);
    const data = sample();
    delete data.scope;
    if (params.week === 'all') data.cells = []; // Unsupported sentinel must not poison the visible cache.
    return { parsed: data };
  };
  const result = await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '3');
  assert.deepEqual(requests, ['all', '3']);
  assert.equal(result.data.cells[0].courses[0].name, '药理学');
  assert.equal(result.completeSemester, false);
});

test('a legacy server rejecting all-weeks falls back, but auth failures never do', async () => {
  for (const status of [400, 401]) {
    const ctx = setup();
    const requests = [];
    ctx.api.schedule = async (params) => {
      requests.push(params.week);
      if (params.week === 'all') throw Object.assign(new Error('unsupported'), { status });
      return { parsed: sample() };
    };
    const result = await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1');
    if (status === 400) {
      assert.deepEqual(requests, ['all', '1']);
      assert.ok(result.data);
    } else {
      assert.deepEqual(requests, ['all']);
      assert.equal(result.data, undefined);
    }
  }
});

test('unknown scope never claims a complete semester from a course week range', async () => {
  const ctx = setup();
  ctx.api.schedule = async () => ({ parsed: { ...sample(), scope: 'unknown', weeks: [] } });
  let updates = 0;
  ctx.window.CPUTimeNative.schedulePrefetched = () => { updates++; };
  const result = await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1');
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(result.completeSemester, false);
  assert.equal(updates, 0);
});

test('prefetch starts beside the visible week and publishes each week before semester completion', async () => {
  const ctx = setup();
  const requests = [];
  const warmed = [];
  ctx.api.schedule = async (params) => {
    requests.push(params.week);
    const data = sample();
    data.currentWeek = params.week === 'all' ? '5' : params.week;
    data.weeks = Array.from({ length: 9 }, (_, index) => ({ value: String(index + 1) }));
    return { parsed: data };
  };
  ctx.window.CPUTimeNative.scheduleWeekPrefetched = value => {
    assert.equal(value.completeSemester, false);
    warmed.push(value.data.currentWeek);
  };
  const completed = new Promise(resolve => { ctx.window.CPUTimeNative.schedulePrefetched = resolve; });
  await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '5');
  await completed;
  assert.deepEqual(requests.slice(0, 5), ['all', '6', '4', '7', '3']);
  assert.deepEqual(warmed.slice(0, 4), ['6', '4', '7', '3']);
  assert.equal(warmed.length, 8);
});

test('a native cache hit reprioritizes the next background week without a foreground fetch', async () => {
  const ctx = setup();
  const requests = [];
  ctx.api.schedule = async (params) => {
    requests.push(params.week);
    const data = sample();
    data.currentWeek = params.week === 'all' ? '5' : params.week;
    data.weeks = Array.from({ length: 8 }, (_, index) => ({ value: String(index + 1) }));
    return { parsed: data };
  };
  ctx.window.CPUTimeNative.scheduleWeekPrefetched = value => {
    if (value.data.currentWeek === '6') ctx.window.CPUTimeNativeSchedulePrioritize('2025-2026-2', '6');
  };
  const completed = new Promise(resolve => { ctx.window.CPUTimeNative.schedulePrefetched = resolve; });
  await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '5');
  await completed;
  assert.deepEqual(requests.slice(0, 3), ['all', '6', '7']);
  assert.equal(requests.filter(value => value === '6').length, 1);
});

test('an iOS refresh that cannot reach 教务 says so instead of keeping the grid silently', async () => {
  const ctx = setup();
  ctx.bridge.installIosNextScheduleBridge(undefined, { reportRefreshFailures: true });
  ctx.jwxt.isLoggedIn = false;
  ctx.jwxt.authorizationExpired = true;
  const refresh = await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1', true, false);
  assert.equal(refresh.auth.authenticated, true);
  assert.match(refresh.error, /教务授权已失效，课表没有更新/);
  assert.equal(refresh.data, undefined);

  // Quiet revalidation and ordinary loads keep the existing contract.
  const background = await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1', true, true);
  assert.equal(background.auth.authenticated, false);
  const ordinary = await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1', false, false);
  assert.equal(ordinary.auth.authenticated, false);
});

test('an iOS refresh reports why 教务 did not answer', async () => {
  const ctx = setup();
  ctx.bridge.installIosNextScheduleBridge(undefined, { reportRefreshFailures: true });
  ctx.api.schedule = async () => { throw new Error('教务暂时没有返回课表，课表没有更新，请稍后再刷新。'); };
  const refresh = await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1', true, false);
  assert.equal(refresh.auth.authenticated, true);
  assert.equal(refresh.error, '教务暂时没有返回课表，课表没有更新，请稍后再刷新。');
});

test('iOS automatic revalidation keeps the cached timetable quiet on a service failure, then can update again', async () => {
  const ctx = setup();
  ctx.bridge.installIosNextScheduleBridge(undefined, { reportRefreshFailures: true });
  let unavailable = false;
  ctx.api.schedule = async () => {
    if (unavailable) throw new Error('Network Error');
    return { parsed: { ...sample(), scope: 'semester' } };
  };
  assert.ok((await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1')).data);
  unavailable = true;
  const background = await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1', true, true);
  assert.equal(background.cancelled, true);
  assert.equal(background.error, undefined);
  assert.equal(background.data, undefined, 'A failed revalidation must not invent fresh data');
  const manual = await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1', true, false);
  assert.match(manual.error, /课表没有更新.*Network Error/);
  unavailable = false;
  const recovered = await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1', true, true);
  assert.ok(recovered.data);
  assert.equal(recovered.error, undefined);
  assert.equal(recovered.cancelled, undefined);
});

test('iOS automatic revalidation waits quietly when the cookie profile probe is unavailable', async () => {
  const ctx = setup({ ready: false });
  ctx.bridge.installIosNextScheduleBridge(undefined, { reportRefreshFailures: true });
  ctx.auth.fetchMe = async () => {};
  const background = await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1', true, true);
  assert.equal(background.cancelled, true);
  assert.equal(background.error, undefined);
  const manual = await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1', true, false);
  assert.match(manual.error, /课表服务暂时连不上/);
});

test('an iOS automatic revalidation still reports a changed or signed-out account', async () => {
  const ctx = setup();
  ctx.bridge.installIosNextScheduleBridge(undefined, { reportRefreshFailures: true });
  ctx.api.schedule = async () => {
    ctx.auth.isLoggedIn = false;
    ctx.auth.user = null;
    ctx.changed();
    throw new Error('请先登录');
  };
  const result = await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1', true, true);
  assert.equal(result.auth.authenticated, false);
  assert.equal(result.cancelled, undefined);
  assert.equal(result.data, undefined);
});

test('other native shells retain their service-error contract during background reads', async () => {
  const ctx = setup();
  ctx.api.schedule = async () => { throw new Error('Network Error'); };
  const result = await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1', true, true);
  assert.equal(result.error, 'Network Error');
  assert.equal(result.cancelled, undefined);
});

test('Android and Harmony bridges keep reporting an expired session as unauthorized', async () => {
  const ctx = setup();
  ctx.jwxt.isLoggedIn = false;
  const refresh = await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1', true, false);
  assert.equal(refresh.auth.authenticated, false);
});

const returnedRefresh = () => new Map([['cpu-native-schedule-refresh',
  JSON.stringify({ semester: '2025-2026-2', week: '1', at: Date.now() })]]);

test('a refresh brought back from another page forces the first timetable request', async () => {
  const session = returnedRefresh();
  const ctx = setup({ session });
  const requests = [];
  ctx.api.schedule = async params => { requests.push(params); return { parsed: { ...sample(), scope: 'semester' } }; };
  const result = await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1', false);
  assert.ok(result.data);
  assert.equal(requests[0].refresh, '1');
  assert.equal(session.has('cpu-native-schedule-refresh'), false);
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(requests.length, 1);
});

test('a returned refresh that native never asks for is fetched and handed over', async () => {
  const ctx = setup({ session: returnedRefresh() });
  const requests = [];
  const pushed = [];
  ctx.api.schedule = async params => { requests.push(params); return { parsed: { ...sample(), scope: 'semester' } }; };
  ctx.window.CPUTimeNative.schedulePrefetched = snapshot => pushed.push(snapshot);
  for (let n = 0; n < 40 && !pushed.length; n++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(requests[0]?.refresh, '1');
  assert.equal(pushed.length, 1);
  assert.equal(pushed[0].completeSemester, true);
  assert.equal(pushed[0].data.currentSemester, '2025-2026-2');
});

test('an old or missing returned refresh changes nothing', async () => {
  const session = new Map([['cpu-native-schedule-refresh', JSON.stringify({ semester: '2025-2026-2', week: '1', at: Date.now() - 10 * 60 * 1000 })]]);
  const ctx = setup({ session });
  const requests = [];
  ctx.api.schedule = async params => { requests.push(params); return { parsed: { ...sample(), scope: 'semester' } }; };
  await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1', false);
  assert.equal(requests[0].refresh, undefined);
  assert.equal(session.has('cpu-native-schedule-refresh'), false);
});

test('a returned refresh superseded while sign-in settles is fetched again, unforced, and handed over', async () => {
  for (const nativeAsks of [false, true]) {
    const ctx = setup({ session: returnedRefresh() });
    const requests = [];
    const pushed = [];
    let settling = true;
    ctx.jwxt.ensureSession = async function () {
      // The page's first session check updates the account fields once.
      if (settling) { settling = false; ctx.changed(); }
      return this.isLoggedIn;
    };
    ctx.api.schedule = async params => { requests.push(params); return { parsed: { ...sample(), scope: 'semester' } }; };
    ctx.window.CPUTimeNative.schedulePrefetched = snapshot => pushed.push(snapshot);
    if (nativeAsks) {
      const first = await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1', false);
      assert.equal(first.cancelled, true);
    }
    for (let n = 0; n < 60 && !pushed.length; n++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.deepEqual(requests.map(item => item.refresh), ['1', undefined]);
    assert.equal(pushed.length, 1);
    assert.ok(pushed[0].data);
  }
});

test('native login hands scan verification and the scan guide to the native page', async () => {
  const ctx = setup({ loggedIn: false });
  const bridge = ctx.window.CPUTimeNative;
  const guide = { kind: 'qr', app: { name: 'ScanApp', androidPackage: 'example.scan' } };
  Object.assign(ctx.auth, {
    cancelSsoMfa() { this.ssoNeedMfa = false; this.ssoMfaNative = false; this.ssoMfaQr = ''; this.ssoMfaGuide = null; },
    ssoLogin: async () => {
      Object.assign(ctx.auth, { ssoNeedMfa: true, ssoMfaQr: 'data:image/png;base64,AA==', ssoMfaGuide: guide, ssoError: 'scan needed' });
      return false;
    },
  });
  bridge.__loginSchool = () => ({ id: 'school-b', name: 'School B', brandName: 'B 拾间', ssoLogin: true });

  const native = await bridge.nativeSsoLogin('u', 'p', '', true, { nativeMfa: true });
  assert.equal(ctx.auth.ssoMfaNative, true);
  assert.equal(native.needMfa, true);
  assert.equal(native.mfaQr, 'data:image/png;base64,AA==');
  assert.equal(native.mfaGuide.app.androidPackage, 'example.scan');
  assert.equal(native.error, '');
  assert.equal(native.school.brandName, 'B 拾间');

  ctx.auth.ssoPollMfa = async () => 'scanned';
  assert.equal((await bridge.nativeMfaPoll()).status, 'scanned');
  ctx.auth.ssoPollMfa = async () => { ctx.auth.ssoError = 'rejected'; return 'failed'; };
  const failed = await bridge.nativeMfaPoll();
  assert.equal(failed.status, 'failed');
  assert.equal(failed.error, 'rejected');
  assert.equal(ctx.auth.ssoNeedMfa, false);

  // An older shell passes no options: the Web dialog keeps handling the scan.
  await bridge.nativeSsoLogin('u', 'p', '', true);
  assert.equal(ctx.auth.ssoMfaNative, false);
  assert.equal((await bridge.nativeSsoLogin('u', 'p', '', true)).needMfa, false);
});

const schoolsBundle = await build({
  entryPoints: [`${webRoot}/utils/nativeLoginSchools.ts`], bundle: true, write: false,
  format: 'iife', globalName: 'schools', platform: 'browser', alias: { '@': webRoot },
  plugins: [{ name: 'school-mocks', setup(builder) {
    const schoolMocks = {
      '@/stores/auth': 'export const useAuthStore = () => globalThis.auth;',
      '@/stores/site': 'export const useSiteStore = () => globalThis.site;',
      '@/api/site': 'export const siteApi = { schools: async () => globalThis.schoolList };',
      '@/api/request': 'export const setSchoolChoice = id => { globalThis.schoolChoice = id; };',
      './clientInfo': 'export const isNativeScheduleShell = () => true;',
    };
    builder.onResolve({ filter: /.*/ }, args => args.path in schoolMocks ? { path: args.path, namespace: 'school-mock' } : undefined);
    builder.onLoad({ filter: /.*/, namespace: 'school-mock' }, args => ({ contents: schoolMocks[args.path], loader: 'js' }));
  } }],
});

test('native login lists every configured school and switches the school choice', async () => {
  let begun = 0;
  const context = vm.createContext({
    window: { CPUTimeNative: { nativeLoginBegin: async () => { begun += 1; return { ok: true, school: context.window.CPUTimeNative.__loginSchool() }; } } },
    auth: { cancelSsoMfa() { this.cancelled = true; }, ssoError: 'old' },
    site: { loaded: true, school: { id: 'school-a', ssoLogin: true }, brandName: 'A 拾间', schoolName: 'School A',
      async fetch() { this.school = { id: context.schoolChoice, ssoLogin: context.schoolChoice !== 'school-c' }; this.brandName = `${context.schoolChoice} 拾间`; } },
    schoolList: [
      { id: 'school-a', name: 'School A', shortName: 'A', brandName: 'A 拾间', ssoLogin: true },
      { id: 'school-b', name: 'School B', shortName: 'B', brandName: 'B 拾间', ssoLogin: true },
      { id: 'school-c', name: 'School C', shortName: 'C', brandName: 'C 拾间', ssoLogin: false },
    ],
  });
  vm.runInContext(schoolsBundle.outputFiles[0].text, context);
  context.schools.installNativeLoginSchools();
  const bridge = context.window.CPUTimeNative;

  const listed = await bridge.nativeLoginSchools();
  assert.deepEqual(listed.schools.map(item => item.id), ['school-a', 'school-b', 'school-c']);
  assert.equal(listed.schools[2].ssoLogin, false);
  assert.equal(listed.current.id, 'school-a');

  const chosen = await bridge.nativeChooseSchool('school-b');
  assert.equal(context.schoolChoice, 'school-b');
  assert.equal(context.auth.cancelled, true);
  assert.equal(context.auth.ssoError, '');
  assert.equal(begun, 1);
  assert.equal(chosen.school.brandName, 'school-b 拾间');

  // A school without SSO login does not start an SSO challenge.
  const plain = await bridge.nativeChooseSchool('school-c');
  assert.equal(begun, 1);
  assert.equal(plain.school.ssoLogin, false);
});

test('courses without a fixed time reach the native timetable beside the cells', async () => {
  const ctx = setup();
  const unscheduled = [{ name: '毕业实习', weeks: '1-16周', note: '实践课程', credits: 8 }];
  ctx.api.schedule = async () => ({ parsed: { ...sample(), unscheduled } });
  const snapshot = await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1', true);
  assert.equal(snapshot.error, undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(snapshot.data.unscheduled)), unscheduled);
  // They never become grid cells.
  assert.ok(snapshot.data.cells.every(cell => cell.courses.every(course => course.name !== '毕业实习')));
});

test('staggered bells follow the edited room and the merged period range', async () => {
  const ctx = setup();
  const own = { 3: ['10:00', '10:45'], 4: ['10:55', '11:40'] };
  const buildingBells = [{ rooms: '^(?:教学楼)?[A-C]\\d{3}(?!\\d)', shifted: [3, 4],
    periods: [['08:00', '08:45'], ['08:55', '09:40'], ['09:55', '10:40'], ['10:50', '11:35']]
      .map(([start, end], i) => ({ id: i + 1, start: own[i + 1]?.[0] ?? start, end: own[i + 1]?.[1] ?? end })) }];
  const bells = buildingBells[0].periods.slice(2);
  const course = (name, startSlot, endSlot, location, more = {}) => ({ name, weeks: '1周', weekList: [1], teacher: '张老师', startSlot, endSlot, location, ...more });
  const served = { customStartTime: '10:00', customEndTime: '11:40', bells };
  const moved = course('药剂学', 3, 4, '教学楼B211', served);
  const source = { ...sample(), buildingBells, cells: [
    { day: 1, bigSlot: 2, courses: [moved] },
    { day: 2, bigSlot: 1, courses: [course('药理学', 1, 2, '教学楼A101', { sourceKey: 'x' })] },
    { day: 2, bigSlot: 2, courses: [course('药理学', 3, 4, '教学楼A101', { sourceKey: 'x', ...served })] },
  ] };
  ctx.api.schedule = async () => ({ parsed: structuredClone(source) });
  ctx.api.getScheduleEdits = async () => ({ edits: { hidden: ['hide'], custom: [
    { id: 'c1', day: 3, bigSlot: 2, course: course('自习', 3, 4, 'C204') },
    { id: 'c2', day: 4, bigSlot: 2, course: course('讲座', 3, 4, 'C204', { customStartTime: '10:10', customEndTime: '11:00' }) },
  ] } });
  const read = async () => {
    const result = await ctx.window.CPUTimeNativeScheduleFetch('2025-2026-2', '1', true);
    assert.equal(result.error, undefined);
    return Object.fromEntries(result.data.cells.flatMap(c => c.courses.map(x => [x.name, [x.startSlot, x.endSlot, x.customStartTime, x.customEndTime]])));
  };
  assert.deepEqual(await read(), { 药剂学: [3, 4, '10:00', '11:40'], 药理学: [1, 4, '08:00', '11:40'], 自习: [3, 4, '10:00', '11:40'], 讲座: [3, 4, '10:10', '11:00'] });
  // What the server sends iOS builds that cannot schedule their own bells: no rule, no computed times.
  delete source.buildingBells;
  for (const cell of source.cells) for (const item of cell.courses) { delete item.customStartTime; delete item.customEndTime; delete item.bells; }
  assert.deepEqual(await read(), { 药剂学: [3, 4, undefined, undefined], 药理学: [1, 4, undefined, undefined], 自习: [3, 4, undefined, undefined], 讲座: [3, 4, '10:10', '11:00'] });
});
