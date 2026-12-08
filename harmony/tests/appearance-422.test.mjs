// iOS 4.22's appearance settings in the HarmonyOS timetable: a custom theme colour carried in the
// palette key, the light and dark photo strengths, the view a launch opens on, and 调休安排.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../web/package.json', import.meta.url));
const { transformSync } = require('esbuild');
function compile(path, dependencies = {}) {
  const context = vm.createContext({ module: { exports: {} }, require: name => dependencies[name] });
  const source = readFileSync(new URL(path, import.meta.url), 'utf8').replace('@Observed', '');
  vm.runInContext(transformSync(source, { loader: 'ts', format: 'cjs' }).code, context);
  return context.module.exports;
}
const palettes = compile('../entry/src/main/ets/schedule/SchedulePalettes.ets');
const visuals = compile('../entry/src/main/ets/schedule/ScheduleVisuals.ets', { './SchedulePalettes': palettes });
const store = compile('../entry/src/main/ets/schedule/NativeScheduleStore.ets');

test('a custom colour rides in the palette key and builds a whole single-colour palette', () => {
  const key = visuals.scheduleCustomPaletteKey(173, 31);
  assert.match(key, /^custom-[0-9A-F]{6}$/);
  const brand = visuals.scheduleCustomColor(key);
  assert.equal(brand, '#' + key.slice(7));
  const palette = visuals.schedulePalette(key);
  assert.equal(palette.accent, brand);
  assert.equal(palette.courseBorder, brand);
  assert.notEqual(palette.courseBg.toUpperCase(), brand);
  // Hues wrap, lightness is held to what still carries white text and tints.
  assert.equal(visuals.scheduleCustomPaletteKey(533, 31), key);
  assert.equal(visuals.scheduleCustomPaletteKey(173, 99), visuals.scheduleCustomPaletteKey(173, 62));
  assert.equal(visuals.scheduleCustomColor('custom-12345'), '');
  assert.equal(visuals.scheduleCustomColor('blue'), '');
  assert.equal(visuals.schedulePalette('blue').key, 'blue');
});

test('the photo has its own strength in dark mode, following the light one until set', () => {
  const timetable = new store.NativeScheduleStore();
  timetable.backgroundOpacity = 0.2;
  timetable.dark = true;
  assert.equal(timetable.shownOpacity(), 0.2);
  timetable.backgroundDarkOpacity = 0.1;
  assert.equal(timetable.shownOpacity(), 0.1);
  timetable.dark = false;
  assert.equal(timetable.shownOpacity(), 0.2);
});

test('调休安排 lists each date once, last entry winning, in the timetable\'s words', () => {
  const rows = store.scheduleAdjustmentRows([
    { date: '2026-10-11', kind: 'swap', source: '2026-10-07' },
    { date: '2026-10-01', kind: 'off', note: '国庆节' },
    { date: '2026-10-02', kind: 'off' },
    { date: '2026-10-02', kind: 'off', note: '国庆节' },
    { date: '2026-09-28', kind: 'swap' },
    { date: '2026-10-05', kind: 'other' },
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(rows.map((row) => [row.date, row.kind, row.label, row.detail]))), [
    ['2026-09-28', 'swap', '9.28 周一', '补班，课程待确认'],
    ['2026-10-01', 'off', '10.1 周四', '国庆节'],
    ['2026-10-02', 'off', '10.2 周五', '国庆节'],
    ['2026-10-11', 'swap', '10.11 周日', '上 10.7 周三的课'],
  ]);
});

test('a launch opens the chosen view rather than the one left last time', () => {
  const source = readFileSync(new URL('../entry/src/main/ets/schedule/NativeScheduleStore.ets', import.meta.url), 'utf8');
  assert.match(source, /VIEW_MODES\.includes\(this\.defaultView\) \? this\.defaultView/);
  const index = readFileSync(new URL('../entry/src/main/ets/pages/Index.ets', import.meta.url), 'utf8');
  assert.match(index, /this\.scheduleStore\.setViewMode\(this\.scheduleStore\.defaultView\)/);
  assert.match(index, /prefs\.put\('defaultView'/);
});
