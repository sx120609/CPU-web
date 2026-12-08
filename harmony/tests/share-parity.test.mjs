// iOS 4.22's 分享图片, 用分享码导入 and 已删除的课程, on the pure parts the Harmony pages are drawn from.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../web/package.json', import.meta.url));
const { transformSync } = require('esbuild');

function compileTree(path, cache = new Map()) {
  const url = new URL(path, import.meta.url);
  if (cache.has(url.href)) return cache.get(url.href);
  const source = readFileSync(url, 'utf8').replace('@Observed', '');
  const context = vm.createContext({ module: { exports: {} }, setTimeout, clearTimeout,
    require: id => compileTree(new URL(`${id}.ets`, url).href, cache) });
  vm.runInContext(transformSync(source, { loader: 'ts', format: 'cjs' }).code, context);
  cache.set(url.href, context.module.exports);
  return context.module.exports;
}
const plain = value => JSON.parse(JSON.stringify(value));
const schedule = name => compileTree(`../entry/src/main/ets/schedule/${name}.ets`);
const sharing = schedule('ScheduleSharing');
const deleted = schedule('ScheduleDeletedCourses');
const { NativeScheduleStore } = schedule('NativeScheduleStore');
// The day card's helpers, without the @Builder that closes the file.
const dayCard = (() => {
  const url = new URL('../entry/src/main/ets/schedule/ScheduleDayShareCard.ets', import.meta.url);
  const source = readFileSync(url, 'utf8');
  const cut = source.lastIndexOf('@Builder');
  assert.ok(cut > 0, 'dayShareCard stays the last thing in its file');
  const context = vm.createContext({ module: { exports: {} },
    require: id => id.startsWith('.') ? compileTree(new URL(`${id}.ets`, url).href) : {} });
  vm.runInContext(transformSync(source.substring(0, cut), { loader: 'ts', format: 'cjs' }).code, context);
  return context.module.exports;
})();

test('the share code field takes typing one character at a time and a pasted code or link at once', () => {
  assert.equal(sharing.SHARE_CODE_LENGTH, 8);
  assert.equal(sharing.shareCodeTyped('', 'a'), 'A');
  assert.equal(sharing.shareCodeTyped('ABC', 'ABCd'), 'ABCD');
  // Anything but letters and digits is dropped as it is typed; the ninth character is not taken.
  assert.equal(sharing.shareCodeTyped('ABC', 'ABC-'), 'ABC');
  assert.equal(sharing.shareCodeTyped('ABCD2345', 'ABCD23456'), 'ABCD2345');
  // Deleting works from the end.
  assert.equal(sharing.shareCodeTyped('ABCD', 'ABC'), 'ABC');
  // Pasted: a spaced or dashed code, or the share link.
  assert.equal(sharing.shareCodeTyped('', 'abcd-2345'), 'ABCD2345');
  assert.equal(sharing.shareCodeTyped('AB', 'ABCD 2345'), 'ABCD2345');
  assert.equal(sharing.shareCodeTyped('', 'https://cputime.cn/schedule/share/abcd2345?from=qq'), 'ABCD2345');
  // A paste that is no code keeps what can be read, up to eight.
  assert.equal(sharing.shareCodeTyped('', 'hello, world 2026'), 'HELLOWOR');
});

test('a shared timetable counts courses by name and says when this device received it', () => {
  const cells = [
    { day: 1, bigSlot: 1, courses: [{ name: '药理学' }, { name: ' 药理学 ' }] },
    { day: 3, bigSlot: 2, courses: [{ name: '药剂学' }, { name: '' }] },
    { day: 5, bigSlot: 1, courses: [{ name: '药理学' }] }];
  assert.equal(sharing.sharedCourseCount(cells), 2);
  assert.equal(sharing.sharedCourseCount([]), 0);
  // 2026-12-08 14:30 and 2025-12-31 23:59 in Shanghai.
  const now = Date.UTC(2026, 11, 8, 6, 30);
  assert.equal(sharing.shareReceivedLabel(now, now), '更新于 12月8日 14:30');
  assert.equal(sharing.shareReceivedLabel(Date.UTC(2025, 11, 31, 15, 59), now), '更新于 2025年12月31日 23:59');
  assert.equal(sharing.shareReceivedLabel(0, now), '');
  const saved = (remark, owner) => ({ meta: { code: 'ABCD2345', owner, semester: 'fall', courseCount: 9, createdAt: '', updatedAt: '' },
    remark, cells, fetchedAt: now, revoked: false, calendar: { weeks: [] } });
  assert.equal(sharing.sharedScheduleSummary(saved('室友', '阿青'), now), '来自 阿青 · 2 门课 · 更新于 12月8日 14:30');
  // The nickname is not repeated under itself.
  assert.equal(sharing.sharedScheduleSummary(saved('', '阿青'), now), '2 门课 · 更新于 12月8日 14:30');
});

test('已删除的课程 lists each deleted academic course once, and not one an edited copy stands in for', () => {
  const kept = 'jwxt|3|4|7|8|有机化学实验|刘老师|实验楼B105|1-16周';
  const edited = 'jwxt|1|1|1|2|药物设计学|王老师|A101|1-20周';
  const single = 'jwxt|5|3|5|5|大学体育||体育馆|2,4,6周';
  const cells = [{ day: 1, bigSlot: 2, courses: [{ name: '药物设计学（改）', sourceKey: edited }] }];
  const list = plain(deleted.deletedCourses([kept, edited, kept, single, '', 'custom:abc'], cells));
  assert.deepEqual(list.map(course => course.key), [kept, single, 'custom:abc']);
  const [first, second, other] = list;
  assert.deepEqual([first.name, first.day, first.startSlot, first.endSlot, first.teacher, first.location, first.weeks],
    ['有机化学实验', 3, 7, 8, '刘老师', '实验楼B105', '1-16周']);
  assert.equal(deleted.deletedCourseSlotText(first), '周三 第7-8节');
  assert.equal(deleted.deletedCourseDetails(first), '1-16周 · 刘老师 · 实验楼B105');
  assert.equal(deleted.deletedCourseSlotText(second), '周五 第5节');
  assert.equal(deleted.deletedCourseDetails(second), '2,4,6周 · 体育馆');
  // A key in another form is shown as it is, with no time.
  assert.equal(other.name, 'custom:abc');
  assert.equal(deleted.deletedCourseSlotText(other), '');
  // Periods missing from the key come from its big slot.
  const bare = deleted.deletedCourseOf('jwxt|2|3|||形势与政策|||1-8周');
  assert.deepEqual([bare.startSlot, bare.endSlot, bare.weeks], [5, 6, '1-8周']);
  assert.equal(deleted.deletedCourseOf('jwxt|9|1|1|2||||').name, '未命名课程');
  assert.equal(deleted.deletedCourseOf('jwxt|9|1|1|2||||').day, 0);
});

const weekDays = start => Array.from({ length: 7 }, (_, index) => new Date(Date.UTC(2026, 8, start + index)).toISOString().slice(0, 10));
function loadedStore() {
  const store = new NativeScheduleStore();
  store.attach(request => { if (request.id) store.acceptResult(request.id, JSON.stringify({
    version: 1, completeSemester: true, fetchedAt: Date.now(), auth: { authenticated: true },
    data: { currentSemester: 'fall', currentWeek: '2', semesters: [{ value: 'fall', label: '秋', current: true }],
      weeks: [1, 2, 3].map(week => ({ value: String(week), label: `第${week}周`, current: week === 2 })),
      cells: [
        { day: 4, bigSlot: 2, courses: [{ name: '周四课', weeks: '', weekList: [2], startSlot: 3, endSlot: 4 }] },
        { day: 6, bigSlot: 1, courses: [{ name: '周六课', weeks: '', weekList: [3], startSlot: 1, endSlot: 2 }] }] },
    calendar: { currentWeek: 2, semesterStart: '2026-09-07', semesterEnd: '2026-09-27', adjustments: [],
      weeks: [1, 2, 3].map(week => ({ week, days: weekDays(7 * week), monday: weekDays(7 * week)[0], sunday: weekDays(7 * week)[6] })) },
  })); }, () => {});
  store.markBridgeReady();
  return store;
}

test('the week picture is a still copy: no today, no now, standard rows, classic always light', () => {
  const store = loadedStore();
  store.dark = true;
  store.visualStyle = 'classic';
  store.rowHeight = 140;
  store.textSize = 'large';
  store.compactLayout = true;
  store.showOffWeek = true;
  const picture = store.pictureWeek(store.selectedWeek);
  assert.equal(picture.picture, true);
  assert.equal(picture.readOnly, true);
  assert.equal(picture.viewMode, 'week');
  assert.equal(picture.dark, false);
  assert.deepEqual([picture.rowHeight, picture.textSize, picture.compactLayout, picture.showOffWeek, picture.showNowIndicator],
    [100, 'standard', false, false, false]);
  assert.equal(picture.result, store.result);
  assert.equal(picture.shownIsToday(4), false);
  // The other styles keep the appearance on screen; the timetable itself is untouched.
  store.visualStyle = 'minimal';
  assert.equal(store.pictureWeek(store.selectedWeek).dark, true);
  assert.equal(store.picture, false);
  assert.equal(store.rowHeight, 140);
});

test('分享图片 → 这一天 shares the day on screen, or in the week view today or the first day with classes', () => {
  const store = loadedStore();
  store.viewMode = 'day';
  store.selectDay(6);
  assert.equal(dayCard.shareDayDate(store), store.rawDate(6));
  store.viewMode = 'week';
  const date = dayCard.shareDayDate(store);
  const days = store.calendar.weeks.find(week => week.week === 2).days;
  // Week 2 of the fixture is in the past: its first day with a class, Thursday.
  if (days.includes(new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10))) assert.ok(days.includes(date));
  else assert.equal(date, days[3]);
});
