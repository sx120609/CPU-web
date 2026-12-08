import { nativeScheduleStoreOf, NativeScheduleStore } from './NativeScheduleStore';
import { NativeScheduleCoupleModel } from './NativeScheduleCouple';
import { NativeScheduleSharingModel } from './NativeScheduleSharing';
import { SharedSchedule, sharedScheduleName, sharedScheduleSnapshot } from './ScheduleSharing';
import { COMMON_FREE_PERIODS, CommonFreeDay, commonFreeBusy, commonFreeClock, commonFreeDays, commonFreeDuration,
  commonFreePeriodTitle, commonFreeSpans, commonFreeTermDates, CommonFreeWindow } from './ScheduleCommonFree';
import { occurrenceDateText } from './ScheduleOccurrences';
import { scheduleAlpha, scheduleTodayDate, SCHEDULE_TABULAR_DIGITS } from './ScheduleStyle';

// 找共同空闲 (iOS 4.22 NativeCommonFreeView): pick whose timetables to compare, the dates, the shortest
// window worth having and the parts of the day (上午, 下午, 晚上, any of them together); the free times
// come out by date, each day drawn as a bar of classes and gaps. A window can become a 日程 from its
// start to its end.

// 至少空闲: half an hour to a whole working day, in half hours.
const MINIMUM_LEAST: number = 30;
const MINIMUM_MOST: number = 480;
const MINIMUM_STEP: number = 30;
const PARTNER_TINT: string = '#E2568A';
const SHARE_TINT: string = '#0D9488';

function shiftDate(date: string, days: number): string {
  return new Date(Date.UTC(Number(date.substring(0, 4)), Number(date.substring(5, 7)) - 1, Number(date.substring(8, 10)) + days))
    .toISOString().substring(0, 10);
}

@Component
export struct NativeCommonFree {
  @ObjectLink store: NativeScheduleStore;
  @ObjectLink couple: NativeScheduleCoupleModel;
  @ObjectLink sharing: NativeScheduleSharingModel;
  onAgenda?: (date: string, start: string, end: string) => void;
  onDone: () => void = () => undefined;
  @State private withPartner: boolean = true;
  @State private chosen: string[] = [];
  @State private from: string = '';
  @State private to: string = '';
  @State private minimum: number = 60;
  @State private periods: string[] = COMMON_FREE_PERIODS.slice();
  @State private days: CommonFreeDay[] = [];
  private mine?: NativeScheduleStore;

  aboutToAppear(): void {
    const today = scheduleTodayDate(Date.now());
    this.from = today;
    this.to = shiftDate(today, 6);
    const snapshot = this.store.completeSnapshot();
    this.mine = snapshot ? nativeScheduleStoreOf(snapshot) : this.store;
    // A share whose publisher stopped sharing is listed and can be compared, but is never picked by default.
    const live = this.sharing.library.schedules.filter((schedule: SharedSchedule) => !schedule.revoked);
    if (!this.couple.partnerStore()?.result && live.length) {
      const laid = live.find((schedule: SharedSchedule) => schedule.meta.code === this.couple.overlayCode);
      this.chosen = [(laid ?? live[0]).meta.code];
    }
    this.compute();
  }

  build() {
    Column() {
    // The title stays put: the sheet's close button floats over it, not over the list scrolling by.
    Row() {
      Text('找共同空闲').fontSize(22).fontWeight(FontWeight.Bold).fontColor($r('app.color.app_text_primary')).layoutWeight(1)
    }.width('100%').padding({ left: 16, right: 64, top: 24, bottom: 6 })
    Scroll() {
      Column({ space: 18 }) {
        Column({ space: 8 }) {
          this.title('和谁比', this.otherCount() === 0 ? '只看自己的空闲' : `共 ${this.otherCount() + 1} 人`)
          Scroll() {
            Row({ space: 10 }) {
              this.person('我', '我的课表', '', $r('sys.symbol.person_fill'), true, false, 'free-me', () => undefined)
              if (this.couple.bound()) {
                this.person(this.couple.status.partner.nickname || 'TA', this.couple.partnerStore()?.result ? '情侣课表' : '还没同步',
                  PARTNER_TINT, $r('sys.symbol.heart_fill'), this.withPartner && !!this.couple.partnerStore()?.result,
                  !!this.couple.partnerStore()?.result, 'free-partner', () => { this.withPartner = !this.withPartner; this.compute(); })
              }
              ForEach(this.sharing.library.schedules, (schedule: SharedSchedule) => {
                this.person(sharedScheduleName(schedule), schedule.revoked ? '已停止分享' : schedule.calendar.school || '分享课表',
                  SHARE_TINT, undefined, this.chosen.includes(schedule.meta.code), true, 'free-share-' + schedule.meta.code,
                  () => this.toggle(schedule.meta.code))
              }, (schedule: SharedSchedule) => schedule.meta.code + (schedule.revoked ? ':revoked' : ''))
            }.padding({ top: 2, bottom: 2 })
          }.scrollable(ScrollDirection.Horizontal).scrollBar(BarState.Off).width('100%')
          if (this.revokedChosen()) {
            this.footnote('已停止分享的课表不会再更新，比较的是最后保存的那份。')
          }
          if (!this.couple.bound() && !this.sharing.library.schedules.length) {
            this.footnote('保存同学的分享码或绑定情侣课表后，就能在这里一起比较。')
          }
        }.width('100%')
        Column({ space: 8 }) {
          this.title('查找范围', '')
          Column() {
            this.dateRow('开始日期', this.from, true)
            Divider().color($r('app.color.app_divider')).margin({ left: 14 })
            this.dateRow('截止日期', this.to, false)
            Divider().color($r('app.color.app_divider')).margin({ left: 14 })
            this.minimumRow()
            Divider().color($r('app.color.app_divider')).margin({ left: 14 })
            Column({ space: 4 }) {
              Row({ space: 8 }) {
                Text('查找时段').fontSize(15).fontColor($r('app.color.app_text_primary')).layoutWeight(1)
                ForEach(COMMON_FREE_PERIODS, (period: string) => { this.periodChip(period) }, (period: string) => period)
              }.width('100%')
              Text('每天 ' + commonFreeSpans(this.periods).map((span: number[]) => `${commonFreeClock(span[0])}–${commonFreeClock(span[1])}`)
                .join('、')).fontSize(12).fontColor($r('app.color.app_text_secondary')).width('100%')
                .fontFeature(SCHEDULE_TABULAR_DIGITS)
            }.width('100%').padding({ left: 14, right: 14, top: 8, bottom: 10 })
          }.width('100%').borderRadius(16).backgroundColor($r('app.color.app_control'))
        }.width('100%')
        Column({ space: 10 }) {
          this.title('空闲时段', `${this.total()} 个时段`)
          if (!this.days.length) {
            this.empty('所选日期不在大家都有课表的学期内，请选择共同学期内的日期。')
          } else if (!this.total()) {
            this.empty('试试缩短时长，或多选几个时段。')
          } else {
            ForEach(this.days.filter((day: CommonFreeDay) => day.windows.length > 0), (day: CommonFreeDay) => {
              this.dayCard(day)
            }, (day: CommonFreeDay) => day.date + ':' + day.windows.map((window: CommonFreeWindow) => window.start + '-' + window.end).join(',')
              + ':' + this.periods.join(','))
          }
          Text('比较的是各自的课表（含停课、调课和调休），不包括日程等个人安排。').fontSize(12)
            .fontColor($r('app.color.app_text_tertiary')).width('100%').padding({ left: 4, right: 4 })
        }.width('100%')
      }.width('100%').padding({ left: 16, right: 16, top: 12, bottom: 40 })
    }.width('100%').layoutWeight(1).scrollBar(BarState.Off).align(Alignment.Top)
    }.width('100%').height('100%').backgroundColor($r('app.color.app_surface'))
  }

  @Builder
  private title(text: string, trailing: string) {
    Row() {
      Text(text).fontSize(13).fontWeight(600).fontColor($r('app.color.app_text_secondary')).layoutWeight(1)
      if (trailing) Text(trailing).fontSize(13).fontColor($r('app.color.app_text_secondary')).fontFeature(SCHEDULE_TABULAR_DIGITS)
    }.width('100%').padding({ left: 4, right: 4 })
  }

  @Builder
  private footnote(text: string) {
    Text(text).fontSize(12).fontColor($r('app.color.app_text_secondary')).width('100%').padding({ left: 4, right: 4 })
  }

  // A person to compare with: a round badge (a symbol, or the name's first character), the name and a
  // line under it. The ones that can be turned off carry a check while chosen.
  @Builder
  private person(name: string, detail: string, tint: string, symbol: Resource | undefined, selected: boolean, toggles: boolean,
    id: string, action: () => void) {
    Column({ space: 5 }) {
      Stack({ alignContent: Alignment.BottomEnd }) {
        Stack() {
          if (symbol) {
            SymbolGlyph(symbol).fontSize(19).fontColor([selected ? '#FFFFFF' : (tint || $r('app.color.app_accent'))])
          } else {
            Text(name.substring(0, 1)).fontSize(18).fontWeight(600).fontColor(selected ? '#FFFFFF' : tint)
          }
        }.width(46).height(46).borderRadius(23)
          .backgroundColor(tint ? (selected ? tint : scheduleAlpha(tint, 0.14)) : $r('app.color.app_accent'))
        if (selected && toggles) {
          Stack() { SymbolGlyph($r('sys.symbol.checkmark_circle_fill')).fontSize(16).fontColor([tint]) }
            .width(18).height(18).borderRadius(9).backgroundColor('#FFFFFF').offset({ x: 3, y: 3 })
        }
      }.width(46).height(46)
      Text(name).fontSize(12).fontWeight(600).fontColor($r('app.color.app_text_primary')).maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis }).padding({ left: 4, right: 4 })
      Text(detail).fontSize(10).fontColor($r('app.color.app_text_secondary')).maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis }).padding({ left: 4, right: 4 })
    }.width(80).padding({ top: 10, bottom: 10 }).borderRadius(16)
      .backgroundColor($r('app.color.app_control'))
      .border({ width: 1.5, color: selected && toggles ? scheduleAlpha(tint, 0.6) : Color.Transparent, radius: 16 })
      .opacity(toggles || id === 'free-me' ? 1 : 0.55)
      .id(id).accessibilityGroup(true).accessibilitySelected(selected).accessibilityText(name + '，' + detail)
      .onClick(() => { if (toggles) action(); })
  }

  @Builder
  private dateRow(label: string, value: string, start: boolean) {
    Row() {
      Text(label).fontSize(15).fontColor($r('app.color.app_text_primary')).layoutWeight(1)
      Text(occurrenceDateText(value)).fontSize(15).fontWeight(600).fontColor($r('app.color.app_accent'))
    }.width('100%').padding({ left: 14, right: 14, top: 12, bottom: 12 }).id(start ? 'free-from' : 'free-to')
      .onClick(() => this.pickDate(start))
  }

  // 至少空闲, with a stepper of half hours.
  @Builder
  private minimumRow() {
    Row({ space: 10 }) {
      Text('至少空闲').fontSize(15).fontColor($r('app.color.app_text_primary')).layoutWeight(1)
      Text(commonFreeDuration(this.minimum)).fontSize(15).fontColor($r('app.color.app_text_secondary')).fontFeature(SCHEDULE_TABULAR_DIGITS)
      Row() {
        this.stepButton('−', this.minimum > MINIMUM_LEAST, 'free-minimum-less', -MINIMUM_STEP)
        Divider().vertical(true).height(16).color($r('app.color.app_text_tertiary')).opacity(0.5)
        this.stepButton('+', this.minimum < MINIMUM_MOST, 'free-minimum-more', MINIMUM_STEP)
      }.height(32).borderRadius(9).backgroundColor($r('app.color.app_divider'))
    }.width('100%').padding({ left: 14, right: 14, top: 8, bottom: 8 })
  }

  @Builder
  private stepButton(label: string, enabled: boolean, id: string, delta: number) {
    Text(label).fontSize(20).fontWeight(500).width(44).height(32).textAlign(TextAlign.Center)
      .fontColor(enabled ? $r('app.color.app_text_primary') : $r('app.color.app_text_tertiary'))
      .id(id).accessibilityText(delta < 0 ? '缩短' : '延长')
      .onClick(() => {
        if (!enabled) return;
        this.minimum = Math.max(MINIMUM_LEAST, Math.min(MINIMUM_MOST, this.minimum + delta));
        this.compute();
      })
  }

  // Multiple choice; the last chosen part of the day cannot be turned off.
  @Builder
  private periodChip(period: string) {
    Text(commonFreePeriodTitle(period)).fontSize(14).fontWeight(this.periods.includes(period) ? 600 : 400)
      .fontColor(this.periods.includes(period) ? $r('app.color.app_accent') : $r('app.color.app_text_primary'))
      .padding({ left: 13, right: 13 }).height(32).borderRadius(16)
      .backgroundColor(this.periods.includes(period) ? $r('app.color.app_accent_surface') : $r('app.color.app_divider'))
      .id('free-period-' + period).accessibilitySelected(this.periods.includes(period))
      .onClick(() => {
        if (!this.periods.includes(period)) this.periods = COMMON_FREE_PERIODS.filter((item: string) => item === period || this.periods.includes(item));
        else if (this.periods.length > 1) this.periods = this.periods.filter((item: string) => item !== period);
        else return;
        this.compute();
      })
  }

  @Builder
  private dayCard(day: CommonFreeDay) {
    Column({ space: 12 }) {
      Row({ space: 8 }) {
        Text(occurrenceDateText(day.date)).fontSize(16).fontWeight(600).fontColor($r('app.color.app_text_primary'))
        if (this.relative(day.date)) {
          Text(this.relative(day.date)).fontSize(11).fontWeight(600).fontColor($r('app.color.app_accent')).padding({ left: 7, right: 7, top: 2, bottom: 2 })
            .borderRadius(9).backgroundColor($r('app.color.app_accent_surface'))
        }
        Blank()
        Text(`${day.windows.length} 个时段`).fontSize(12).fontColor($r('app.color.app_text_secondary'))
      }.width('100%')
      this.bar(day)
      Column({ space: 8 }) {
        ForEach(day.windows, (window: CommonFreeWindow) => {
          Row({ space: 12 }) {
            Column().width(4).height(34).borderRadius(2).linearGradient({ angle: 180, colors: [['#14B8A6', 0], ['#0F766E', 1]] })
            Column({ space: 2 }) {
              Text(`${commonFreeClock(window.start)} – ${commonFreeClock(window.end)}`).fontSize(16).fontWeight(600)
                .fontColor($r('app.color.app_text_primary')).fontFeature(SCHEDULE_TABULAR_DIGITS)
              Text(commonFreeDuration(window.end - window.start)).fontSize(12).fontColor($r('app.color.app_text_secondary'))
            }.layoutWeight(1).alignItems(HorizontalAlign.Start)
            if (this.onAgenda) {
              Row({ space: 4 }) {
                SymbolGlyph($r('sys.symbol.calendar_badge_plus')).fontSize(14).fontColor([$r('app.color.app_accent')])
                Text('建日程').fontSize(13).fontWeight(600).fontColor($r('app.color.app_accent'))
              }.height(30).padding({ left: 10, right: 12 }).borderRadius(15).backgroundColor($r('app.color.app_accent_surface'))
                .accessibilityGroup(true).accessibilityText(`在 ${commonFreeClock(window.start)} 到 ${commonFreeClock(window.end)} 建日程`)
                .onClick(() => {
                  const date = window.date;
                  const start = commonFreeClock(window.start);
                  const end = commonFreeClock(window.end);
                  this.onDone();
                  setTimeout(() => this.onAgenda?.(date, start, end), 400);
                })
            }
          }.width('100%')
        }, (window: CommonFreeWindow) => window.date + '@' + window.start + '-' + window.end)
      }.width('100%')
    }.width('100%').padding(14).borderRadius(16).backgroundColor($r('app.color.app_control'))
  }

  // The day from the start to the end of the chosen time of day: classes grey, free windows in the
  // brand colour, and the hours at both ends and in the middle under it.
  @Builder
  private bar(day: CommonFreeDay) {
    Column({ space: 4 }) {
      Stack({ alignContent: Alignment.TopStart }) {
        Column().width('100%').height(10).backgroundColor($r('app.color.app_divider'))
        ForEach(this.busyShown(day), (range: number[]) => {
          Column().width(`${this.share(range[1] - range[0])}%`).height(10).borderRadius(3).backgroundColor($r('app.color.app_text_tertiary'))
            .opacity(0.45).position({ x: `${this.share(range[0] - this.earliest())}%`, y: 0 })
        }, (range: number[]) => range.join('-'))
        ForEach(day.windows, (window: CommonFreeWindow) => {
          Column().width(`${Math.max(1, this.share(window.end - window.start))}%`).height(10).borderRadius(3)
            .linearGradient({ angle: 90, colors: [['#14B8A6', 0], ['#0F766E', 1]] })
            .position({ x: `${this.share(window.start - this.earliest())}%`, y: 0 })
        }, (window: CommonFreeWindow) => window.date + '@' + window.start)
      }.width('100%').height(10).borderRadius(5).clip(true)
      Row() {
        Text(commonFreeClock(this.earliest())).fontSize(10).fontColor($r('app.color.app_text_tertiary')).fontFeature(SCHEDULE_TABULAR_DIGITS)
        Blank()
        Text(commonFreeClock(Math.floor((this.earliest() + this.latest()) / 2))).fontSize(10).fontColor($r('app.color.app_text_tertiary'))
          .fontFeature(SCHEDULE_TABULAR_DIGITS)
        Blank()
        Text(commonFreeClock(this.latest())).fontSize(10).fontColor($r('app.color.app_text_tertiary')).fontFeature(SCHEDULE_TABULAR_DIGITS)
      }.width('100%')
    }.width('100%').accessibilityLevel('no')
  }

  // The classes inside the bar, cut to its ends.
  private busyShown(day: CommonFreeDay): number[][] {
    const earliest = this.earliest();
    const latest = this.latest();
    return day.busy.map((range: number[]) => [Math.max(range[0], earliest), Math.min(range[1], latest)])
      .filter((range: number[]) => range[1] > range[0]);
  }

  private earliest(): number {
    const spans = commonFreeSpans(this.periods);
    return spans.length ? spans[0][0] : 8 * 60;
  }

  private latest(): number {
    const spans = commonFreeSpans(this.periods);
    return spans.length ? spans[spans.length - 1][1] : 22 * 60 + 30;
  }

  private share(minutes: number): number {
    return Math.max(0, Math.min(100, minutes * 100 / Math.max(1, this.latest() - this.earliest())));
  }

  @Builder
  private empty(detail: string) {
    Column({ space: 6 }) {
      SymbolGlyph($r('sys.symbol.calendar')).fontSize(30).fontColor([$r('app.color.app_text_tertiary')]).margin({ bottom: 4 })
      Text('没有合适的时段').fontSize(16).fontWeight(600).fontColor($r('app.color.app_text_primary'))
      Text(detail).fontSize(14).fontColor($r('app.color.app_text_secondary')).textAlign(TextAlign.Center)
    }.width('100%').padding({ top: 28, bottom: 28, left: 20, right: 20 }).borderRadius(16).backgroundColor($r('app.color.app_control'))
  }

  private toggle(code: string): void {
    this.chosen = this.chosen.includes(code) ? this.chosen.filter((item: string) => item !== code) : this.chosen.concat([code]);
    this.compute();
  }

  private revokedChosen(): boolean {
    return this.sharing.library.schedules.some((schedule: SharedSchedule) => schedule.revoked && this.chosen.includes(schedule.meta.code));
  }

  private otherCount(): number {
    return (this.withPartner && this.couple.partnerStore()?.result ? 1 : 0) + this.chosen.length;
  }

  private total(): number {
    let total = 0;
    this.days.forEach((day: CommonFreeDay) => { total += day.windows.length; });
    return total;
  }

  private relative(date: string): string {
    const today = scheduleTodayDate(Date.now());
    return date === today ? '今天' : date === shiftDate(today, 1) ? '明天' : '';
  }

  private participants(): NativeScheduleStore[] {
    const list: NativeScheduleStore[] = [];
    if (this.mine) list.push(this.mine);
    const partner = this.couple.partnerStore();
    if (this.withPartner && partner?.result) list.push(partner);
    this.sharing.library.schedules.forEach((schedule: SharedSchedule) => {
      if (this.chosen.includes(schedule.meta.code)) list.push(nativeScheduleStoreOf(sharedScheduleSnapshot(schedule, Date.now())));
    });
    return list;
  }

  private compute(): void {
    const stores = this.participants();
    const now = new Date(Date.now() + 8 * 3600000);
    this.days = commonFreeDays(stores.map((store: NativeScheduleStore) => commonFreeTermDates(store.calendar?.weeks ?? [])),
      (date: string) => {
        let ranges: number[][] = [];
        stores.forEach((store: NativeScheduleStore) => { ranges = ranges.concat(commonFreeBusy(store, date)); });
        return ranges;
      }, this.from, this.to, commonFreeSpans(this.periods), this.minimum, scheduleTodayDate(Date.now()),
      now.getUTCHours() * 60 + now.getUTCMinutes());
  }

  private pickDate(start: boolean): void {
    const value = start ? this.from : this.to;
    DatePickerDialog.show({ start: new Date(2020, 0, 1), end: new Date(2035, 11, 31), selected: new Date(`${value}T12:00:00`),
      onDateAccept: (picked: Date) => {
        const date = `${picked.getFullYear()}-${String(picked.getMonth() + 1).padStart(2, '0')}-${String(picked.getDate()).padStart(2, '0')}`;
        if (start) { this.from = date; if (this.to < date) this.to = date; }
        else this.to = date < this.from ? this.from : date;
        this.compute();
      } });
  }
}
