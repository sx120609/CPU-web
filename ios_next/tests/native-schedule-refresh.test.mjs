import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const sourceURL = new URL('../CpuTime/CpuTime/NativeScheduleView.swift', import.meta.url);

test('native schedule keeps vertical scrolling native and exposes refresh in the more sheet', async () => {
  const source = await readFile(sourceURL, 'utf8');
  const storeSource = await readFile(new URL('../CpuTime/CpuTime/NativeScheduleStore.swift', import.meta.url), 'utf8');
  const webSource = await readFile(new URL('../CpuTime/CpuTime/HybridWebView.swift', import.meta.url), 'utf8');
  assert.match(source, /ScrollView\(\.vertical\)/);
  assert.match(source, /\.scrollBounceBehavior\(\.basedOnSize, axes: \.vertical\)/);
  assert.doesNotMatch(source, /Button\(action: refresh\)/);
  // 更多 opens with quick actions; refreshing is the first.
  assert.match(source, /scheduleToolTile\("刷新", systemImage: "arrow\.clockwise"/);
  assert.doesNotMatch(webSource, /UIRefreshControl|WebViewRefreshController/);
  assert.match(webSource, /func refreshCurrentPage\(\)/);
  assert.match(source, /TabView\(selection: \$weekPageSelection\)/);
  assert.match(source, /TabView\(selection: \$dayPageSelection\)/);
  assert.doesNotMatch(source, /NativeScheduleRefreshScrollView\(onRefresh:/);
  assert.match(storeSource, /public func refresh\(\) async \{\s*await load\(semester: selectedSemester, week: selectedWeek, force: true\)/s);
});

test('a day page is drawn again only when what it shows changes', async () => {
  const source = await readFile(sourceURL, 'utf8');
  const styled = await readFile(new URL('../CpuTime/CpuTime/ScheduleStyledDayViews.swift', import.meta.url), 'utf8');
  const couple = await readFile(new URL('../CpuTime/CpuTime/NativeCoupleDayView.swift', import.meta.url), 'utf8');
  assert.match(source, /ScheduleStyledDayContent\(source: source, view: ScheduleStyledDayView\([\s\S]*?\)\)\s*\.equatable\(\)/);
  assert.match(source, /ScheduleCoupleDayContent\(source: source, view: ScheduleCoupleDayView\([\s\S]*?\)\)\s*\.equatable\(\)/);
  // The callbacks are kept with the page: what they capture is compared too.
  const pageSource = styled.slice(styled.indexOf('struct ScheduleDayPageSource'), styled.indexOf('struct ScheduleStyledDayContent'));
  for (const field of ['storeID', 'result', 'week', 'date']) {
    assert.match(pageSource, new RegExp(`let ${field}: `), field);
  }
  // Every value the day is drawn from.
  const content = styled.slice(styled.indexOf('struct ScheduleStyledDayContent'), styled.indexOf('// MARK: - Minimal: timeline'));
  for (const field of ['day', 'blocks', 'clocks', 'slotCount', 'nowMinutes', 'completedBeforeMinutes', 'cardHeight',
    'emptyNote', 'holidayGreeting', 'emptyHeight', 'showLocation', 'showTeacher', 'agenda']) {
    assert.match(content, new RegExp(`a\\.${field} == b\\.${field}`), field);
  }
  const coupleContent = couple.slice(couple.indexOf('struct ScheduleCoupleDayContent'));
  for (const field of ['layer', 'mine', 'theirs', 'clocks', 'nowMinutes', 'showLocation']) {
    assert.match(coupleContent, new RegExp(`a\\.${field} == b\\.${field}`), field);
  }
});
