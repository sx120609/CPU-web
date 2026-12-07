import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../web/package.json', import.meta.url));
const { transformSync } = require('esbuild');

function compile(path, mocks = {}, cache = new Map()) {
  const url = new URL(path, import.meta.url);
  if (cache.has(url.href)) return cache.get(url.href);
  const context = vm.createContext({ module: { exports: {} }, Date, Number, Error, require: id => {
    if (id in mocks) return mocks[id];
    if (id.startsWith('.')) return compile(new URL(`${id}.ets`, url).href, mocks, cache);
    throw Error(`Unexpected import ${id}`);
  } });
  const source = readFileSync(url, 'utf8').replaceAll('@Observed', '');
  vm.runInContext(transformSync(source, { loader: 'ts', format: 'cjs' }).code, context);
  cache.set(url.href, context.module.exports);
  return context.module.exports;
}
const timeline = compile('../entry/src/main/ets/schedule/CourseLiveViewTimeline.ets');
const modelModule = compile('../entry/src/main/ets/schedule/CourseLiveViewModel.ets');
const cloud = compile('../../server/src/services/harmonyLiveViewTimeline.ts');
const { CourseLiveViewModel, emptyLiveViewSaved, readLiveViewSaved, LiveViewRequests } = modelModule;
const plain = value => JSON.parse(JSON.stringify(value ?? null));
const MINUTE = 60000;
const LEAD = 15 * MINUTE;
const at = (text, date = '2026-11-30') => Date.parse(`${date}T${text}:00+08:00`);
const lesson = (name, start, end, location = 'A101', teacher = '示例教师', date) => ({ name, location, teacher, startAt: at(start, date), endAt: at(end, date) });
const morning = [lesson('药物设计学', '08:00', '09:40'), lesson('药理学', '09:55', '11:35', '江宁 C101'), lesson('人工智能药学', '13:30', '15:10', '机房 C301')];

test('classes half an hour apart share one live view, a longer break starts another', () => {
  const segments = timeline.liveSegments(morning, LEAD);
  assert.deepEqual(plain(segments.map(s => [s.announceAt, s.startAt, s.endAt, s.courses.length])),
    [[at('07:45'), at('08:00'), at('11:35'), 2], [at('13:15'), at('13:30'), at('15:10'), 1]]);
  const close = timeline.liveSegments([lesson('甲', '08:00', '09:40'), lesson('乙', '10:15', '11:55')], 30 * MINUTE);
  // 35 minutes apart: its own live view, never announced while the class before is on.
  assert.equal(close.length, 2);
  assert.equal(close[1].announceAt, at('09:45'));
});

test('no live view runs past eight hours, and what cannot be shown is left out', () => {
  const whole = Array.from({ length: 12 }, (_, n) => lesson(`课${n}`, `${String(8 + n).padStart(2, '0')}:00`, `${String(8 + n).padStart(2, '0')}:50`));
  const segments = timeline.liveSegments(whole, LEAD);
  for (const s of segments) assert.ok(s.endAt - s.announceAt <= timeline.LIVE_VIEW_MAX_MS);
  assert.equal(segments.flatMap(s => s.courses).length, 12);
  assert.equal(timeline.liveSegments([lesson('超长', '08:00', '16:00'), lesson('坏', '09:00', '09:00'), lesson(' ', '08:00', '09:00')], LEAD).length, 0);
});

test('frames go from upcoming through class and break, and change exactly at their moments', () => {
  const [segment] = timeline.liveSegments(morning, LEAD);
  const phases = ['07:45', '07:59', '08:00', '09:39', '09:40', '09:54', '09:55', '11:34'].map(t => timeline.liveFrameAt(segment, at(t)))
    .map(f => [f.phase, f.course.name]);
  assert.deepEqual(plain(phases), [['upcoming', '药物设计学'], ['upcoming', '药物设计学'], ['inClass', '药物设计学'], ['inClass', '药物设计学'],
    ['break', '药理学'], ['break', '药理学'], ['inClass', '药理学'], ['inClass', '药理学']]);
  assert.equal(timeline.liveFrameAt(segment, at('08:50')).progress, 50);
  assert.equal(timeline.liveSegmentAt(timeline.liveSegments(morning, LEAD), at('11:35')), undefined);
  const changes = [];
  for (let now = at('07:00'); ;) {
    const next = timeline.liveNextChange(timeline.liveSegments(morning.slice(0, 2), LEAD), now);
    if (!next) break;
    changes.push(timeline.liveClock(next));
    now = next;
  }
  assert.deepEqual(plain(changes), ['07:45', '08:00', '08:15', '08:30', '08:45', '09:00', '09:15', '09:30', '09:40',
    '09:55', '10:10', '10:25', '10:40', '10:55', '11:10', '11:25', '11:35']);
});

test('titles keep what is happening and shorten the course', () => {
  const long = lesson('生物药剂学与药物动力学实验课程', '08:00', '09:40', '江宁 实验楼D201');
  const [segment] = timeline.liveSegments([long], LEAD);
  const upcoming = timeline.liveText(timeline.liveFrameAt(segment, at('07:50')), false);
  assert.ok(upcoming.title.endsWith('… 即将上课') && upcoming.title.length <= 16, upcoming.title);
  assert.equal(upcoming.capsuleContent, '实验楼D201');
  const moved = timeline.liveText(timeline.liveFrameAt(segment, at('07:50')), true);
  assert.ok(moved.title.endsWith(' 换教室'));
  const shown = location => { const t = timeline.liveText(timeline.liveFrameAt(timeline.liveSegments([lesson('甲', '08:00', '09:40', location)], LEAD)[0], at('07:50')), false);
    return [t.label, t.big, t.emphasis]; };
  assert.deepEqual(plain(shown('江宁 J2-105')), ['江宁', 'J2-105', '08:00–09:40']);
  assert.deepEqual(plain(shown('机房C301')), ['教室', '机房C301', '08:00–09:40']);
  assert.deepEqual(plain(shown('体育馆 2 号场')), ['', '', '体育馆 2 号场'], 'too long for the large type');
  assert.equal(timeline.liveRoom('体育馆 2 号场'), '体育馆2号场');
  assert.deepEqual(plain(shown('')), ['', '', '地点待定']);
  assert.equal(timeline.liveText(timeline.liveFrameAt(timeline.liveSegments([lesson('甲', '08:00', '09:00', '', '')], LEAD)[0], at('07:50')), false).emphasis, '地点待定');
});

test('the phone and the server run the same timeline', () => {
  const sets = [morning, [...morning].reverse(), [lesson('甲', '08:00', '10:00'), lesson('乙', '09:00', '09:30'), lesson('丙', '09:30', '11:00')],
    [lesson('甲', '08:00', '08:45'), lesson('乙', '08:55', '09:40', 'B2', ''), lesson('丙', '10:10', '11:00'), lesson('丁', '11:31', '12:00')],
    Array.from({ length: 13 }, (_, n) => lesson(`课程名称比较长的一门课${n}`, `${String(7 + n).padStart(2, '0')}:10`, `${String(7 + n).padStart(2, '0')}:55`)),
    [lesson('超长', '08:00', '16:00'), lesson('夜', '18:30', '21:05')], []];
  sets.push([lesson('甲', '08:00', '08:45', '体育馆 2 号场'), lesson('乙', '08:55', '09:40', '外语楼 208'), lesson('丙', '09:55', '10:40', '')]);
  for (const courses of sets) {
    for (const lead of [15, 30]) {
      const here = timeline.liveSegments(courses, lead * MINUTE), there = cloud.liveSegments(courses, lead * MINUTE);
      assert.deepEqual(plain(here), plain(there));
      for (let now = at('06:30'); now < at('22:30'); now += MINUTE) {
        assert.equal(timeline.liveNextChange(here, now) || undefined, cloud.liveNextChange(there, now));
        const a = timeline.liveSegmentAt(here, now), b = cloud.liveSegmentAt(there, now);
        assert.deepEqual(plain(a), plain(b));
        if (!a) continue;
        const frame = timeline.liveFrameAt(a, now);
        assert.deepEqual(plain(frame), plain(cloud.liveFrameAt(b, now)));
        for (const moved of [false, true]) assert.deepEqual(plain(timeline.liveText(frame, moved)), plain(cloud.liveText(cloud.liveFrameAt(b, now), moved)));
        for (const generation of [0, 1, 33]) assert.equal(timeline.liveActivityId(a, generation), cloud.liveActivityId(b, generation));
        assert.equal(timeline.liveSequence(now), cloud.liveSequence(now));
      }
      for (const c of courses) assert.deepEqual(plain(timeline.liveEndedText(c.name)), plain(cloud.liveEndedText(c.name)));
    }
  }
  for (const key of ['LIVE_VIEW_BREAK_MS', 'LIVE_VIEW_MAX_MS', 'LIVE_VIEW_TICK_MS', 'LIVE_VIEW_KEEP_SECONDS']) assert.equal(timeline[key], cloud[key]);
});

test('ids are the system\'s 32 bit integers and differ between segments and generations', () => {
  const ids = new Set();
  for (const segment of timeline.liveSegments(morning, LEAD)) for (let g = 0; g < 32; g++) ids.add(timeline.liveActivityId(segment, g));
  assert.equal(ids.size, 64);
  const far = timeline.liveSegments([lesson('甲', '08:00', '09:00', 'A', 'B', '2090-01-04')], LEAD)[0];
  assert.ok(timeline.liveActivityId(far, 31) < 2 ** 31 && timeline.liveSequence(far.startAt) < 2 ** 31);
});

test('a plan speaks for the days known from today on, and stops at the first gap', () => {
  const day = (date, courses) => ({ day: 1, label: '', date, week: 1, courses });
  const course = { name: '药理学', location: ' 江宁 A1 ', teacher: '王', startTime: '08:00', endTime: '09:40' };
  const record = { semester: 's', days: [day('2026-11-29', [course]), day('2026-11-30', [course, course]), day('2026-12-01', []), day('2026-12-03', [course])] };
  const window = timeline.livePlanWindow(record, at('10:00'));
  assert.equal(window.from, at('00:00'));
  assert.equal(window.to, at('00:00', '2026-12-02'));
  assert.deepEqual(plain(window.courses), [{ name: '药理学', location: '江宁 A1', teacher: '王', startAt: at('08:00'), endAt: at('09:40') }]);
  assert.equal(timeline.livePlanWindow({ semester: 's', days: [day('2026-12-03', [course])] }, at('10:00')), undefined);
  assert.equal(timeline.livePlanWindow(undefined, at('10:00')), undefined);
});

// ---- The model ----

const snapshot = (account = 'account-a', extra = {}) => ({
  version: 1, auth: { authenticated: true, account, identity: 'undergraduate' }, completeSemester: true,
  data: { currentSemester: '2026-2027-1', currentWeek: '13', cells: [] },
  calendar: { weeks: [{ week: 13, days: ['2026-11-30'] }], ...extra },
  periods: [{ number: 1, startTime: '08:00', endTime: '08:45' }, { number: 2, startTime: '08:55', endTime: '09:40' },
    { number: 3, startTime: '09:55', endTime: '10:40' }, { number: 4, startTime: '10:50', endTime: '11:35' }]
});
const blocks = (location = 'A101', second = true) => () => [
  { startSlot: 1, endSlot: 2, course: { name: '药物设计学', location, teacher: '示例教师' } },
  ...(second ? [{ startSlot: 3, endSlot: 4, course: { name: '药理学', location: 'C101', teacher: '示例教师' } }] : [])];
const drain = async () => { for (let i = 0; i < 12; i++) await new Promise(resolve => setImmediate(resolve)); };
const fail = code => () => Promise.reject(Error(String(code)));

async function setup({ remote = false, available = true, saved, time = '07:50', allowed = true, token = 'push-token' } = {}) {
  const calls = [];
  let now = at(time), kept;
  const platform = {
    enabled: async () => allowed, token: async () => token,
    start: async card => { calls.push(['start', card]); }, update: async card => { calls.push(['update', card]); },
    stop: async (id, sequence, text, finished) => { calls.push(['stop', id, text.title, finished]); }
  };
  const api = {
    reply: { remote: true, generation: 7, revoke: 'capability' }, state: { available, remote },
    status: async () => api.state, plan: async body => { calls.push(['plan', body]); return api.reply; },
    revoke: async value => { calls.push(['revoke', value]); return true; }
  };
  const model = new CourseLiveViewModel();
  model.attach(platform, api, saved ?? emptyLiveViewSaved('installation-0001'), value => { kept = plain(value); }, () => now);
  model.acceptSnapshot(snapshot(), blocks());
  await drain();
  const only = kind => calls.filter(c => c[0] === kind);
  return { model, calls, platform, api, only, kept: () => kept, time: async value => { now = at(value); model.refresh(); await drain(); } };
}

test('nothing is shown, sent or kept until the user switches it on', async () => {
  const { model, calls, time } = await setup({ remote: true });
  model.open(); await time('08:10');
  assert.equal(model.available, true);
  assert.equal(model.enabled, false);
  assert.deepEqual(calls, []);
});

test('it cannot be switched on while the server does not offer it or the system switch is off', async () => {
  const closed = await setup({ available: false });
  await closed.model.setEnabled(true); await drain();
  assert.equal(closed.model.enabled, false);
  const off = await setup({ allowed: false });
  await off.model.setEnabled(true); await drain();
  assert.equal(off.model.enabled, false);
  assert.match(off.model.message, /系统设置/);
  assert.deepEqual(off.calls, []);
});

test('with the server looking after it, the phone hands over its classes and shows nothing itself', async () => {
  const { model, only, time, kept } = await setup({ remote: true });
  await model.setEnabled(true); await drain();
  const [, body] = only('plan')[0];
  assert.deepEqual([body.leadMinutes, body.token, body.installationId, body.courses.length], [15, 'push-token', 'installation-0001', 2]);
  assert.equal(model.remote, true);
  assert.equal(kept().generation, 7);
  await time('08:00'); await time('09:45');
  assert.equal(only('start').length + only('update').length, 0);
  assert.equal(only('plan').length, 1, 'the same plan goes up once');
  model.acceptSnapshot(snapshot(), blocks('B202')); await drain();
  assert.equal(only('plan').length, 2, 'a changed room goes up at once');
  await model.setLead(30); await drain();
  assert.equal(only('plan').at(-1)[1].leadMinutes, 30);
});

test('without push the phone shows it itself, through class, break and the end', async () => {
  const { model, calls, only, time } = await setup();
  await model.setEnabled(true); await drain();
  assert.deepEqual(only('start').map(c => [c[1].frame.phase, c[1].alert]), [['upcoming', true]]);
  await time('07:55');
  assert.equal(calls.length, 1, 'nothing changed, nothing is sent');
  await time('08:00'); await time('08:16'); await time('09:40'); await time('09:55');
  assert.deepEqual(only('update').map(c => [c[1].frame.phase, c[1].frame.course.name, c[1].alert]),
    [['inClass', '药物设计学', false], ['inClass', '药物设计学', false], ['break', '药理学', true], ['inClass', '药理学', false]]);
  const sequences = calls.map(c => c[1].sequence);
  assert.deepEqual([...sequences].sort((a, b) => a - b), sequences);
  await time('11:35');
  assert.deepEqual(calls.at(-1), ['stop', only('start')[0][1].id, '药理学 已下课', true]);
  await time('11:50');
  assert.equal(only('start').length, 1);
});

test('a changed room rings and says so; a cancelled class takes it down', async () => {
  const { model, only } = await setup();
  await model.setEnabled(true); await drain();
  model.acceptSnapshot(snapshot(), blocks('B202')); await drain();
  assert.match(only('update')[0][1].text.title, /换教室$/);
  assert.equal(only('update')[0][1].alert, true);
  model.acceptSnapshot(snapshot('account-a', { adjustments: [{ date: '2026-11-30', kind: 'off' }] }), blocks()); await drain();
  assert.deepEqual(only('stop').map(c => c[3]), [false], 'cut short, it leaves nothing behind');
});

test('one the user swiped away stays away, and the next one still comes', async () => {
  const { model, platform, only, time } = await setup();
  await model.setEnabled(true); await drain();
  platform.update = fail(1003500009);
  await time('08:00'); await time('08:30'); await time('09:41');
  assert.equal(only('start').length, 1);
  assert.equal(model.message, '');
});

test('it is put up only while the app is in use', async () => {
  const { model, only, time } = await setup();
  model.setForeground(false);
  await model.setEnabled(true); await drain();
  assert.equal(only('start').length, 0);
  await time('08:05');
  model.setForeground(true); await drain();
  assert.equal(only('start').length, 1);
});

test('after a restart the one on the screen is updated, not put up twice', async () => {
  const first = await setup();
  await first.model.setEnabled(true); await drain();
  const again = await setup({ saved: readLiveViewSaved(JSON.stringify(first.kept()), 'other'), time: '08:20' });
  assert.deepEqual(again.calls.map(c => c[0]), ['update']);
  assert.equal(again.calls[0][1].id, first.calls[0][1].id);
  const kept = { ...first.kept(), shownId: 0, shownSegment: '' };
  const lost = await setup({ saved: kept, time: '07:40' });
  lost.platform.start = fail(1003500006);
  await lost.time('07:50'); await lost.time('08:01');
  assert.deepEqual(lost.calls.map(c => c[0]), ['update'], 'already there under this id');
});

test('switching it off takes it down here and on the server, and stays off', async () => {
  const local = await setup();
  await local.model.setEnabled(true); await drain();
  await local.model.setEnabled(false); await drain();
  assert.equal(local.only('stop').length, 1);
  await local.time('08:10');
  assert.equal(local.only('start').length, 1);
  assert.equal(local.kept().owner, '');
  const remote = await setup({ remote: true });
  await remote.model.setEnabled(true); await drain();
  await remote.model.setEnabled(false); await drain();
  assert.deepEqual(remote.only('revoke'), [['revoke', 'capability']]);
  assert.equal(remote.only('stop').length, 1, 'the one the server put up goes too');
  assert.equal(remote.kept().revoke, '');
});

test('signing out clears the lock screen and the server; the same account finds its switch on again', async () => {
  const { model, only, kept } = await setup({ remote: true });
  await model.setEnabled(true); await drain();
  model.signOut(); await drain();
  assert.equal(only('revoke').length, 1);
  assert.equal(model.enabled, false);
  assert.equal(kept().owner, 'account-a');
  model.acceptSnapshot(snapshot(), blocks()); await drain();
  assert.equal(model.enabled, true);
  assert.equal(only('plan').length, 2);
});

test('another account never sees or sends the first one\'s classes', async () => {
  const { model, only } = await setup();
  await model.setEnabled(true); await drain();
  model.acceptSnapshot(snapshot('account-b'), blocks('B103')); await drain();
  assert.equal(model.enabled, false);
  assert.equal(only('stop').length, 1);
  assert.equal(only('start').length, 1);
});

test('switched off while the plan was on its way, what the server took is taken back', async () => {
  const { model, api, only } = await setup({ remote: true });
  let release;
  api.plan = () => new Promise(resolve => { release = () => resolve(api.reply); });
  const on = model.setEnabled(true); await drain();
  const off = model.setEnabled(false); await drain();
  release(); await on; await off; await drain();
  assert.deepEqual(only('revoke'), [['revoke', 'capability']]);
  assert.equal(model.enabled, false);
});

test('a revocation that failed is kept and tried again', async () => {
  const { model, api, only, kept } = await setup({ remote: true });
  await model.setEnabled(true); await drain();
  const revoke = api.revoke;
  api.revoke = async () => false;
  await model.setEnabled(false); await drain();
  assert.equal(kept().revoke, 'capability');
  api.revoke = revoke;
  await model.setEnabled(false); await drain();
  assert.equal(only('revoke').length, 1);
  assert.equal(kept().revoke, '');
});

test('no push token, no network or another semester on the screen changes nothing that is shown', async () => {
  const tokenless = await setup({ remote: true, token: '' });
  await tokenless.model.setEnabled(true); await drain();
  assert.equal(tokenless.only('plan').length, 0);
  assert.equal(tokenless.only('start').length, 1, 'shown by the phone instead');
  const offline = await setup({ remote: true });
  await offline.model.setEnabled(true); await drain();
  offline.api.status = async () => undefined; offline.api.plan = async () => undefined;
  await offline.model.refreshStatus(); await drain();
  assert.equal(offline.model.remote, true);
  const plans = offline.only('plan').length;
  offline.model.acceptSnapshot({ ...snapshot(), data: { currentSemester: '2025-2026-1', currentWeek: '1', cells: [] } }, () => [], false); await drain();
  assert.equal(offline.only('plan').length, plans);
});

test('the push token of the phone is there to be copied, or is nothing', async () => {
  assert.equal(await (await setup()).model.pushToken(), 'push-token');
  assert.equal(await (await setup({ token: '' })).model.pushToken(), '');
  assert.equal(await new CourseLiveViewModel().pushToken(), '');
});

test('the routes answer through the page, or not at all', async () => {
  const asked = [];
  const api = new LiveViewRequests(async (method, path, body) => { asked.push([method, path, body]); return path === '/plan' ? '{"remote":false}' : ''; });
  assert.equal(await api.status(), undefined);
  assert.deepEqual(plain(await api.plan({ installationId: 'x' })), { remote: false });
  assert.equal(await api.revoke('c'), false);
  assert.deepEqual(asked, [['GET', '', ''], ['PUT', '/plan', '{"installationId":"x"}'], ['POST', '/revoke', '{"revoke":"c"}']]);
});

test('the card is the 课程提醒 scenario with its templates, and nothing but public class facts', () => {
  const kinds = { LayoutType: { LAYOUT_TYPE_PROGRESS: 3, LAYOUT_TYPE_PICKUP: 4, LAYOUT_TYPE_FLIGHT: 5 }, LineType: { LINE_TYPE_THICK_SOLID_LINE: 2 },
    IndicatorType: { INDICATOR_TYPE_UNDISPLAYED: 0 }, CapsuleType: { CAPSULE_TYPE_TEXT: 1, CAPSULE_TYPE_TIMER: 2 } };
  const service = compile('../entry/src/main/ets/schedule/CourseLiveViewService.ets', {
    '@kit.LiveViewKit': { liveViewManager: kinds }, '@kit.AbilityKit': { wantAgent: {} }, '@kit.PushKit': { pushService: {} }, '@kit.BasicServicesKit': {} });
  const [segment] = timeline.liveSegments(morning, LEAD);
  const card = now => { const frame = timeline.liveFrameAt(segment, now);
    return { id: 1, sequence: 2, alert: true, remaining: frame.until - now, frame, text: timeline.liveText(frame, false) }; };
  const before = service.courseLiveViewPayload(card(at('07:50')));
  assert.deepEqual([before.event, before.isMute, before.liveViewData.primary.layoutData.layoutType, before.liveViewData.capsule.type], ['SCHEDULE', false, 4, 2]);
  assert.deepEqual([before.liveViewData.primary.layoutData.content, before.liveViewData.capsule.content], ['A101', 'A101']);
  for (const name of ['capsule', 'door', 'cup', 'arrow', 'start', 'end']) readFileSync(new URL(`../entry/src/main/resources/rawfile/live_${name}.png`, import.meta.url));
  const during = service.courseLiveViewPayload(card(at('08:50')));
  assert.deepEqual([during.liveViewData.primary.layoutData.layoutType, during.liveViewData.primary.layoutData.progress, during.liveViewData.capsule.time], [3, 50, 50 * MINUTE]);
  for (const payload of [before, during]) assert.ok(payload.liveViewData.primary.content.every(part => part.text.trim()));
});
