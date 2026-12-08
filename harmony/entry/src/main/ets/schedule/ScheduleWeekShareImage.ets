import { NativeCalendarWeek, NativeScheduleSemester, NativeScheduleStore } from './NativeScheduleStore';
import { NativeScheduleCoupleModel } from './NativeScheduleCouple';
import { NativeScheduleBody } from './NativeScheduleBody';
import { scheduleGridMetrics } from './ScheduleLayout';
import { scheduleMetaText, scheduleStyleAccent, scheduleStyleCanvas, scheduleStyleFont, scheduleThemeText } from './ScheduleStyle';

// 分享这一周 (iOS 4.22 exportScheduleImage, after NapTable): the week the week view shows (a hidden
// weekend stays hidden) on a phone-shaped canvas, 520 wide with a 32 inset, the rows stretched until
// the picture is about 5:9. It is drawn still, in the timetable's style and colours: no today, no
// "now", no 日程, no partner, so the picture reads the same whenever it is opened. Classic is drawn
// light; the other styles keep the appearance on screen. Rendered off screen with componentSnapshot.

export const WEEK_SHARE_WIDTH: number = 520;
const WEEK_SHARE_INSET: number = 32;
const WEEK_SHARE_HEIGHT: number = WEEK_SHARE_WIDTH * 9 / 5;
// The title block and the space under it.
const WEEK_SHARE_HEADER: number = 82;

export interface WeekShareData {
  brand: string;
  // "2026-2027学年第一学期 · 第 10 周".
  subtitle: string;
  // "11.09 - 11.15"; empty without a calendar.
  range: string;
  // The week as it is drawn: a still copy of the timetable (NativeScheduleStore.pictureWeek).
  store: NativeScheduleStore;
  // Never bound: the partner's courses stay out of the picture.
  couple: NativeScheduleCoupleModel;
}

function shortDate(value: string): string {
  const parts = (value ?? '').split('-');
  return parts.length >= 3 ? `${parts[parts.length - 2]}.${parts[parts.length - 1]}` : value;
}

/** The picture of the week on screen, or undefined before a timetable is there. */
export function weekShareData(store: NativeScheduleStore, brand: string): WeekShareData | undefined {
  if (!store.result) return undefined;
  const week = store.selectedWeek || store.result.currentWeek;
  const number = Number(week) || 0;
  const semester = store.prioritySemester();
  const title = (store.result.semesters ?? []).find((item: NativeScheduleSemester) => item.value === semester)?.label || semester;
  const item = (store.calendar?.weeks ?? []).find((entry: NativeCalendarWeek) => entry.week === number);
  return {
    brand,
    subtitle: [title, number ? `第 ${number} 周` : ''].filter((part: string) => !!part).join(' · '),
    range: item?.monday && item?.sunday ? `${shortDate(item.monday)} - ${shortDate(item.sunday)}` : '',
    store: store.pictureWeek(week),
    couple: new NativeScheduleCoupleModel()
  };
}

function gridWidth(): number { return WEEK_SHARE_WIDTH - 2 * WEEK_SHARE_INSET; }
// The width the grid is laid out for: the page around it carries the grid's own inset on both sides.
function gridPageWidth(): number {
  const width = gridWidth();
  return width + 2 * scheduleGridMetrics(width + 20, 600).inset;
}
function gridHeight(): number { return WEEK_SHARE_HEIGHT - 2 * WEEK_SHARE_INSET - WEEK_SHARE_HEADER; }

function canvasColor(store: NativeScheduleStore): string {
  return scheduleStyleCanvas(store.visualStyle, store.dark) || (store.dark ? '#121417' : '#F6F9FD');
}

@Builder
export function weekShareImage(data: WeekShareData) {
  Column({ space: 18 }) {
    Row({ space: 12 }) {
      Column({ space: 4 }) {
        Text(data.brand).fontSize(28).fontWeight(FontWeight.Bold).fontFamily(scheduleStyleFont(data.store.visualStyle))
          .fontColor(scheduleStyleAccent(data.store.visualStyle, data.store.dark, scheduleThemeText(data.store.palette, data.store.dark)))
        Text(data.subtitle).fontSize(16).fontWeight(FontWeight.Medium).fontColor(scheduleMetaText(data.store.dark)).maxLines(1)
      }.alignItems(HorizontalAlign.Start).layoutWeight(1)
      if (data.range) {
        Text(data.range).fontSize(15).fontWeight(600).fontColor(scheduleMetaText(data.store.dark)).margin({ top: 10 })
      }
    }.width('100%').alignItems(VerticalAlign.Top)
    Column() {
      NativeScheduleBody({ store: data.store, couple: data.couple, view: data.store, contentHeight: gridHeight(),
        pageWidth: gridPageWidth(), showDayStrip: false })
    }.width(gridWidth()).height(gridHeight())
  }.width(WEEK_SHARE_WIDTH).constraintSize({ minHeight: WEEK_SHARE_HEIGHT }).padding(WEEK_SHARE_INSET)
    .alignItems(HorizontalAlign.Start).backgroundColor(canvasColor(data.store))
}
