import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../web/package.json', import.meta.url));
const { transformSync } = require('esbuild');

// Each module only imports types from the store, so it runs on its own.
const load = (path) => {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8').replace('@Observed', '');
  const context = vm.createContext({ module: { exports: {} } });
  vm.runInContext(transformSync(source, { loader: 'ts', format: 'cjs' }).code, context);
  return context.module.exports;
};
const exams = load('../entry/src/main/ets/schedule/NativeExams.ets');
const agenda = load('../entry/src/main/ets/schedule/NativeAgenda.ets');
const store = load('../entry/src/main/ets/schedule/NativeScheduleStore.ets');
const json = (value) => JSON.parse(JSON.stringify(value));
const exam = (fields) => ({ courseName: '药理学', examTime: '', location: '', seat: '', examType: '', examName: '', courseCode: '',
  semester: '2026-2027-1', ...fields });
const item = (fields) => ({ id: 'abcdef123456', title: '事', date: '', start: '', end: '', location: '', note: '', remind: -1,
  repeat: 'none', until: '', done: false, doneDates: [], createdAt: 0, ...fields });

test('exam times read the way the 考试 tab reads them, for every school\'s wording', () => {
  assert.deepEqual(json(exams.examTimeOf('2026-07-08(09:00-12:00)')), { date: '2026-07-08', start: '09:00', end: '12:00' });
  assert.deepEqual(json(exams.examTimeOf('2027-01-05 9:30~11:30')), { date: '2027-01-05', start: '09:30', end: '11:30' });
  assert.deepEqual(json(exams.examTimeOf('2027年1月6日 第3-4节')), { date: '2027-01-06', start: '', end: '' });
  assert.deepEqual(json(exams.examTimeOf('2027/01/07 14:00')), { date: '2027-01-07', start: '14:00', end: '' });
  // An end earlier than the start is not an end.
  assert.deepEqual(json(exams.examTimeOf('2027-01-08 14:00-09:00')), { date: '2027-01-08', start: '14:00', end: '' });
  assert.equal(exams.examTimeOf('第18周 周三'), null);
  assert.equal(exams.examTimeOf('2027-02-30 09:00'), null);
});

test('the same exam keeps its id; a moved one gets a new one', () => {
  const first = exams.examId(exam({ examTime: '2027-01-05 09:30~11:30' }));
  assert.equal(first, exams.examId(exam({ examTime: '2027-01-05 09:30~11:30', location: '别处' })));
  assert.notEqual(first, exams.examId(exam({ examTime: '2027-01-06 09:30~11:30' })));
  assert.ok(first.startsWith('exam:'));
  assert.ok(exams.examIsNative(first));
});

test('only exams still ahead become 日程, soonest first', () => {
  const list = [
    exam({ courseName: '有机化学', examTime: '2027-01-07 14:00-16:00', location: '教学楼 B305', seat: '41', examType: '期末考试' }),
    exam({ courseName: '药理学', examTime: '2027-01-05(09:00-11:00)' }),
    exam({ courseName: '大学英语', examTime: '2027-01-01(09:00-11:00)' }),
    exam({ courseName: '体育' }),
  ];
  const items = exams.examAgendaItems(list, '2027-01-04');
  assert.deepEqual(json(items.map((entry) => [entry.title, entry.date, entry.start, entry.end])),
    [['考试 · 药理学', '2027-01-05', '09:00', '11:00'], ['考试 · 有机化学', '2027-01-07', '14:00', '16:00']]);
  assert.equal(items[0].remind, 1440);
  // 考试安排 lists the dated exams ahead first, then the undated ones, then the past ones.
  assert.deepEqual(json(exams.examsOrdered(list, '2027-01-04').map((entry) => entry.courseName)), ['药理学', '有机化学', '体育', '大学英语']);
  assert.equal(exams.examCountdown('2027-01-05', '2027-01-04'), '明天');
});

test('an exam is reminded a day ahead and again 30 minutes before it starts', () => {
  const [ahead] = exams.examAgendaItems([exam({ examTime: '2027-01-05(09:00-11:00)', location: '教学楼 A201' })], '2027-01-04');
  const from = Date.UTC(2027, 0, 4, 0 - 8);
  const reminders = agenda.agendaReminders([ahead], from, from + 3 * 86400000, 30);
  assert.deepEqual(json(reminders.map((reminder) => [reminder.at, reminder.title, reminder.text])), [
    [Date.UTC(2027, 0, 4, 9 - 8), '日程提醒 · 考试 · 药理学', '明天 · 09:00–11:00 · 教学楼 A201'],
    [Date.UTC(2027, 0, 5, 8 - 8, 30), '考试提醒 · 药理学', '30 分钟后开考 · 教学楼 A201'],
  ]);
});

test('an exam the user added from the 考试 tab shows once, as theirs', () => {
  const [native, other] = exams.examAgendaItems([exam({ examTime: '2027-01-05(09:00-11:00)' }),
    exam({ courseName: '有机化学', examTime: '2027-01-07 14:00' })], '2027-01-04');
  const added = item({ id: 'ex1a2b3c4d5e', title: '考试：药理学 @教学楼 A201', date: '2027-01-05', start: '09:00' });
  const timetable = new store.NativeScheduleStore();
  timetable.agendaItems = [added];
  timetable.examItems = [native, other];
  assert.deepEqual(json(timetable.agendaShown().map((entry) => entry.id)), [added.id, other.id]);
  assert.equal(agenda.examAlreadyInAgenda(native, [added]), true);
  assert.equal(agenda.examAlreadyInAgenda(other, [added]), false);
  // Another day, or an item the user wrote themselves, is not the same exam.
  assert.equal(agenda.examAlreadyInAgenda(native, [{ ...added, date: '2027-01-06' }]), false);
  assert.equal(agenda.examAlreadyInAgenda(native, [{ ...added, id: 'abcdef123456' }]), false);
  assert.ok(timetable.isExamEntry(native.id));
});

test('the model keeps one account\'s list, keeps it when 教务 is out of reach and drops it on sign-out', () => {
  const timetable = new store.NativeScheduleStore();
  const model = new exams.NativeExamsModel();
  const requests = []; let saved = ''; let changed = 0;
  model.bind(timetable);
  model.attach((id) => requests.push(id), (raw) => { saved = raw; }, () => { changed += 1; });
  model.refresh(true);
  const future = new Date(Date.now() + 8 * 3600000 + 5 * 86400000).toISOString().substring(0, 10);
  model.accept(requests[0], JSON.stringify({ supported: true, authenticated: true, account: 'a', semester: 's',
    list: [{ courseName: '药理学', examTime: `${future} 09:00-11:00` }, { courseName: '' }] }));
  assert.equal(model.list.length, 1);
  assert.equal(timetable.examsSupported, true);
  assert.equal(timetable.examItems.length, 1);
  assert.equal(JSON.parse(saved).account, 'a');
  // Throttled unless forced.
  model.refresh();
  assert.equal(requests.length, 1);
  model.refresh(true);
  model.accept(requests[1], JSON.stringify({ supported: true, authenticated: true, account: 'a', error: '教务超时' }));
  assert.equal(model.error, '教务超时');
  assert.equal(timetable.examItems.length, 1);
  // A restored copy shows at once.
  const again = new exams.NativeExamsModel();
  const other = new store.NativeScheduleStore();
  again.bind(other);
  again.restore(saved);
  assert.equal(other.examItems.length, 1);
  model.refresh(true);
  model.accept(requests[2], JSON.stringify({ supported: true, authenticated: false }));
  assert.equal(timetable.examItems.length, 0);
  assert.equal(model.list.length, 0);
  // A school without 考试安排 hides the entry.
  model.refresh(true);
  model.accept(requests[3], JSON.stringify({ supported: false }));
  assert.equal(timetable.examsSupported, false);
  assert.ok(changed >= 3);
});
