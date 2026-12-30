import { NativeAgendaItem, NativeCourseBlock, NativeScheduleStore } from './NativeScheduleStore';
import { promptAction } from '@kit.ArkUI';
import { AGENDA_ALL_DAY_CHIP, AGENDA_ALL_DAY_GAP, AGENDA_ALL_DAY_MORE, agendaAllDay, agendaAllDayHeight, agendaAllDayShown, agendaAttached,
  agendaChipCaption, agendaChips, agendaDayNumber, agendaHeaderDot, agendaOn, NativeAgendaChip,
  NativeAgendaOccurrence } from './NativeAgenda';
import { scheduleCardTone } from './ScheduleVisuals';
import { scheduleAccent, scheduleCardLine, scheduleCell, scheduleCellBorder, scheduleGridMetrics, ScheduleGridMetrics, scheduleNameLines,
  schedulePlaceLines, scheduleSecondaryText, scheduleSurface, scheduleText, scheduleTint } from './ScheduleLayout';
import { PlacedCourseBlock, placeScheduleBlocks } from './SchedulePlacement';
import { COUPLE_ACCENT, NativeScheduleCoupleModel } from './NativeScheduleCouple';
import { coupleNoteLabel, couplePartnerSide, couplePersonTone, CoupleTint, mergeCoupleBlocks } from './ScheduleCouple';
import { scheduleAdjustmentText } from './ScheduleMonth';
import { ScheduleStyledDateHeader } from './ScheduleDateHeader';
import { scheduleAlpha, scheduleCleanLocation, scheduleClockLabel, scheduleClockMinutes, scheduleCourseAccent,
  scheduleCourseBorder, scheduleCourseFill, scheduleCoursePhase, scheduleCourseStatusLabel, ScheduleDayStatus,
  scheduleMetaText, scheduleNowOffset, scheduleNumeral, scheduleSession, scheduleSlotText, scheduleStyleAccent,
  scheduleStyleCanvas, scheduleStyleCellBorder, scheduleStyleCellSurface, scheduleStyleColumnGap,
  scheduleStyleCourseColor, scheduleStyleFont, scheduleStyleFramesPanel, scheduleStyleInk, scheduleStyleLayout,
  scheduleStylePanelSurface, scheduleStyleTextFont, scheduleThemeFill, scheduleThemeText, scheduleThemeTint,
  scheduleTodayDate, scheduleWeekday, SCHEDULE_TABULAR_DIGITS } from './ScheduleStyle';
import { ScheduleFireworks } from './ScheduleFireworks';
import { ChineseCalendar, OffDay, publishedHolidaysFromOffDays } from '../common/ChineseCalendar';
import { systemLunarDate } from '../common/SystemLunarCalendar';
import { NativeScheduleAdjustment } from './NativeScheduleStore';
import { ScheduleRenderMemo } from './ScheduleRenderMemo';

const DAYS: string[] = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
// Row gap and date-header height of the styled grids, as on iOS.
const STYLED_SLOT_GAP: number = 3;
const STYLED_HEADER: number = 48;
const OFF_BADGE: string = '#E11D48';
const SWAP_BADGE: string = '#C2410C';
// The room a course leaves at its bottom for the line that says what the partner is doing then.
const COUPLE_NOTE_SPACE: number = 17;
// The couple day: row height, row gap and the width of the axis in the middle.
const COUPLE_DAY_ROW: number = 50;
const COUPLE_DAY_GAP: number = 3;
const COUPLE_DAY_AXIS: number = 46;
// Height of the count a class carries for the 日程 that start during it.
const AGENDA_BADGE: number = 14;

// How a period's cell relates to the courses drawn over it.
interface SlotCover {
  occupied: boolean;
  // Course tiles cover the whole cell. Dark fills are translucent, so a cell left underneath would show through.
  covered: boolean;
  joinsBelow: boolean;
  joinsAbove: boolean;
}

// One node of the minimal style's day timeline: the courses that start together.
interface TimelineGroup {
  courses: PlacedCourseBlock[];
  // none | past | current | next
  phase: string;
  // Minutes left (current) or minutes until the start (next).
  minutes: number;
}

interface DaySection {
  title: string;
  courses: PlacedCourseBlock[];
}

@Component
export struct NativeScheduleBody {
  @ObjectLink store: NativeScheduleStore;
  // The couple timetable; a read-only shared timetable gets one that is not bound.
  @ObjectLink couple: NativeScheduleCoupleModel;
  @Prop view: NativeScheduleStore = new NativeScheduleStore();
  @Prop contentHeight: number = 540;
  @Prop pageWidth: number = 360;
  @Prop showDayStrip: boolean = true;
  onLogin: () => void = () => undefined;
  onAddSlot: (day: number, slot: number) => void = () => undefined;
  // The second argument is the weekday the course is shown on, which differs on a make-up day.
  onCourse: (block: NativeCourseBlock, shownDay: number) => void = () => undefined;
  // A course that can only be looked at from here: one that does not run this week (with a
  // note saying so), or one on the leading Sunday, which belongs to the week before.
  onPeek: (block: NativeCourseBlock, shownDay: number, note: string) => void = () => undefined;
  // A holiday's fireworks, while they play (the time they started).
  @State private fireworksAt: number = 0;
  @StorageLink('cpuFireworksShown') private fireworksShown: string = '';
  private lunar?: ChineseCalendar;
  private memo: ScheduleRenderMemo = new ScheduleRenderMemo();
  private lunarKey: string = '';

  aboutToAppear(): void {
    PersistentStorage.persistProp('cpuFireworksShown', '');
  }

  build() {
    Scroll() {
      Column() {
        if (this.showDayStrip && this.view.viewMode === 'day' && this.view.calendar) this.dayStrip()
        if (this.view.viewMode === 'day' && this.view.result && this.agendaDayEntries().length) this.agendaDayList()
        if (this.view.status === 'unauthorized') {
          this.stateCard('教务授权已失效', '请重新登录并完成教务授权后读取课表', '去登录', () => this.onLogin())
        } else if ((this.view.status === 'idle' || this.view.status === 'loading') && !this.view.result) {
          this.loadingCard()
        } else if (this.view.status === 'failed' && !this.view.result) {
          this.stateCard('课表暂时无法加载', this.view.errorMessage || '请检查网络连接后重试', '重新加载', () => this.store.load(true))
        } else if (this.view.result) {
          if (this.view.viewMode !== 'week' && this.couple.showing() && this.placed(this.view.selectedDay).length) {
            // Two timetables in one day: the same layout in every style.
            this.coupleDay()
          } else if (this.store.visualStyle !== 'classic') {
            if (this.view.viewMode === 'week') this.styledWeek()
            else this.styledDay()
          } else if (this.view.viewMode === 'week') this.weekSchedule()
          else if (this.placed(this.view.selectedDay).length) this.daySchedule()
          else if (this.festive()) this.restCard()
          else this.stateCard('这一天没有课程', this.emptyDayNote(), this.store.canEdit() ? '添加课程' : '', () => this.addAt(this.view.selectedDay, 1))
        }
      }.width('100%').padding({ bottom: 12 })
    }.width('100%').height('100%').scrollBar(BarState.Off).align(Alignment.Top)
  }

  // ---- Classic: glass cells and gradient cards ----

  @Builder
  private adjustmentBadge(day: number, size: number) {
    if (this.view.shownAdjustment(day)) {
      Text(this.view.shownAdjustment(day)?.kind === 'off' ? '休' : '班').fontSize(size - 4).fontWeight(600).fontColor('#FFFFFF')
        .width(size).height(size).textAlign(TextAlign.Center).borderRadius(3)
        .backgroundColor(this.view.shownAdjustment(day)?.kind === 'off' ? OFF_BADGE : SWAP_BADGE)
        .accessibilityLevel('no')
    }
  }

  @Builder
  private calendarDay(day: number, selected: boolean, dot: boolean) {
    Stack({ alignContent: Alignment.TopEnd }) {
      Column({ space: 1 }) {
        Text(DAYS[day - 1]).fontSize(11).fontWeight(600).fontColor(selected ? this.accentColor() : this.textColor()).maxLines(1)
        Text(this.dateLabel(day)).fontSize(9).fontColor(selected ? this.accentColor() : this.secondaryColor()).maxLines(1)
      }.width('100%').height(this.metrics().header).justifyContent(FlexAlign.Center).borderRadius(10)
        .backgroundColor(selected ? scheduleTint(this.accentColor(), 0.12) : (this.store.backgroundPath ? this.surfaceColor() : Color.Transparent))
        .border({ width: selected ? 0.8 : 0, color: scheduleTint(this.accentColor(), 0.3), radius: 10 })
      this.adjustmentBadge(day, 12)
      if (dot) this.agendaDot(day)
    }.width('100%').height(this.metrics().header)
  }

  @Builder
  private dayStrip() {
    Row({ space: 2 }) {
      ForEach([1,2,3,4,5,6,7], (day: number) => {
        Button() { this.calendarDay(day, day === this.view.selectedDay, true) }
          .type(ButtonType.Normal).height(this.metrics().header).layoutWeight(1).padding(0).borderRadius(10).backgroundColor(Color.Transparent)
          .accessibilityText(DAYS[day - 1] + ' ' + this.dateLabel(day)).accessibilitySelected(day === this.view.selectedDay)
          .onClick(() => this.store.selectDay(day))
      })
    }.width('100%').margin({ bottom: 8 })
  }

  @Builder
  private weekSchedule() {
    Column({ space: 4 }) {
      Row({ space: this.metrics().gap }) {
        Text('节次').fontSize(10).fontColor(this.secondaryColor()).width(this.metrics().axis).height(this.metrics().header).textAlign(TextAlign.Center)
          .borderRadius(10).backgroundColor(this.store.backgroundPath ? this.surfaceColor() : Color.Transparent)
        ForEach(this.columns(), (day: number) => {
          Button() { this.calendarDay(day, this.view.shownIsToday(day), false) }
            .type(ButtonType.Normal).height(this.metrics().header).layoutWeight(1).padding(0).backgroundColor(Color.Transparent).borderRadius(10)
            .responseRegion({ x: 0, y: -4, width: '100%', height: 44 })
            .accessibilitySelected(this.view.shownIsToday(day))
            .accessibilityText(DAYS[day - 1] + '，' + this.dateLabel(day) + this.adjustmentSpoken(day) + '，查看当天课程')
            .onClick(() => this.openDay(day))
        }, (day: number) => String(day))
      }.width('100%')
      if (this.allDayHeight() > 0) {
        Row({ space: this.metrics().gap }) {
          this.allDayAxis(this.metrics().axis, this.secondaryColor())
          ForEach(this.columns(), (day: number) => {
            Column() { this.allDayCell(day) }.layoutWeight(1).height(this.allDayHeight())
          }, (day: number) => String(day))
        }.width('100%')
      }
      Row({ space: this.metrics().gap }) {
        Stack({ alignContent: Alignment.TopStart }) {
          Column() { ForEach(this.view.slots(), (slot: number) => { this.slotAxis(slot, false) }) }.width('100%')
          if (this.nowMarkY('week', 0) >= 0) {
            this.nowBadge('week')
          }
        }.width(this.metrics().axis)
        ForEach(this.columns(), (day: number) => {
          Stack({ alignContent: Alignment.TopStart }) {
            Column() {
              ForEach(this.view.slots(), (slot: number) => {
                Column().width('100%').height(this.metrics().weekRow).margin({ bottom: slot < this.view.slotCount() ? this.metrics().gap : 0 })
                  .backgroundColor(this.view.shownIsToday(day) ? this.todayCellColor() : this.cellColor()).borderRadius(8)
                  .border({ width: 0.6, color: scheduleCellBorder(this.store.dark), radius: 8,
                    style: this.view.shownAdjustment(day)?.kind === 'off' ? BorderStyle.Dashed : BorderStyle.Solid })
                  .accessibilityText(DAYS[day - 1] + '第' + slot + '节，添加课程')
                  .onClick(() => this.addAt(day, slot))
              })
            }.width('100%')
            ForEach(this.tiles(day, false), (block: PlacedCourseBlock) => {
              Button() {
              Stack({ alignContent: Alignment.Bottom }) {
              Column({ space: block.endSlot === block.startSlot || this.store.compactLayout ? 1 : 2 }) {
                if (this.tileTag(block)) this.cardTag(this.tileTag(block), this.cardText(block))
                Text(block.course.name).fontSize(this.fs(this.metrics().nameSize)).fontWeight(FontWeight.Bold)
                  .decoration({ type: block.whole.cancelled ? TextDecorationType.LineThrough : TextDecorationType.None })
                  .minFontSize(this.fs(this.metrics().nameSize)).maxFontSize(this.fs(this.metrics().nameSize))
                  .heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST)
                  .fontColor(this.cardText(block)).width('100%').textAlign(TextAlign.Center)
                  // Every line the card has room for once the classroom and teacher below it are set.
                  .lineHeight(scheduleCardLine(this.fs(this.metrics().nameSize))).maxLines(this.classicNameLines(block, day))
                  .textOverflow({ overflow: TextOverflow.Ellipsis })
                if (block.course.location) {
                  Text('@' + scheduleCleanLocation(block.course.location)).fontSize(this.fs(this.metrics().locationSize)).fontWeight(600)
                    .minFontSize(this.fs(this.metrics().locationSize)).maxFontSize(this.fs(this.metrics().locationSize)).heightAdaptivePolicy(TextHeightAdaptivePolicy.MIN_FONT_SIZE_FIRST)
                    .fontColor(this.cardText(block)).width('100%').textAlign(TextAlign.Center)
                    .lineHeight(scheduleCardLine(this.fs(this.metrics().locationSize)))
                    .maxLines(block.endSlot === block.startSlot ? 1 : 2).textOverflow({ overflow: TextOverflow.Ellipsis }).opacity(0.94)
                }
                if (this.store.showTeacher && (block.course.teacher ?? '').trim() && block.endSlot > block.startSlot) {
                  Text((block.course.teacher ?? '').trim()).fontSize(this.fs(this.metrics().locationSize)).fontWeight(500)
                    .lineHeight(scheduleCardLine(this.fs(this.metrics().locationSize)))
                    .fontColor(this.cardText(block)).width('100%').textAlign(TextAlign.Center)
                    .maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).opacity(0.94)
                }
              }.width('100%').height('100%')
                .justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Center)
                .padding({ left: 1, right: 1, top: block.endSlot === block.startSlot || this.store.compactLayout ? 1 : 3,
                  bottom: (block.endSlot === block.startSlot || this.store.compactLayout ? 1 : 3) + (this.tileNoted(block) ? COUPLE_NOTE_SPACE : 0) })
              if (this.tileNoted(block)) this.coupleNote(block, day)
              this.agendaBadge(block, day, false, this.cardText(block))
              }.width('100%').height('100%')
              }.type(ButtonType.Normal).width(this.weekColumn() / block.lanes - 2)
                .height((block.endSlot - block.startSlot + 1) * this.weekStride() - this.metrics().gap - 2)
                .padding(0).clip(true).borderRadius(this.metrics().courseRadius)
                .backgroundColor(Color.Transparent)
                .linearGradient({ angle: 180, colors: [[this.cardTop(block), 0], [this.cardBottom(block), 1]] })
                .backdropBlur(10)
                .border({ width: this.store.palette === 'color-glass' ? 1 : 1.5, color: this.cardBorder(block), radius: this.metrics().courseRadius })
                .shadow({ radius: 3, offsetY: 1, color: this.store.dark ? '#3D000000' : '#0D2C3E5E' })
                .position({ x: block.lane * this.weekColumn() / block.lanes + 1, y: (block.startSlot - 1) * this.weekStride() + 1 })
                .opacity(this.tileOpacity(block)).grayscale(block.whole.cancelled ? 1 : 0)
                .accessibilityText((block.offWeek ? '非本周，' : '') + this.courseAccessibility(block, day))
                .onClick(() => this.openTile(block, day))
            })
            this.agendaColumn(day, false)
            if (this.view.shownIsToday(day) && this.nowMarkY('week', day) >= 0) {
              this.nowLine('week', day)
            }
          }.height(this.weekStride() * this.view.slotCount() - this.metrics().gap).layoutWeight(1)
        }, (day: number) => String(day))
      }.width('100%').alignItems(VerticalAlign.Top)
    }.width('100%')
  }

  @Builder
  private slotAxis(slot: number, dayView: boolean) {
    Column({ space: 1 }) {
      Text(String(slot)).fontSize(11).fontWeight(600).fontColor(this.textColor())
      if (this.showsSlotTime(dayView)) {
        Text(this.view.slotStart(slot) || '—').fontSize(8).fontColor(this.secondaryColor())
        Text(this.view.slotEnd(slot) || '—').fontSize(8).fontColor(this.secondaryColor())
      }
    }.height(dayView ? this.metrics().dayRow : this.metrics().weekRow).margin({ bottom: slot < this.view.slotCount() ? (dayView ? this.metrics().dayGap : this.metrics().gap) : 0 })
      .width('100%').justifyContent(FlexAlign.Center)
  }

  @Builder
  private daySchedule() {
    Row({ space: this.metrics().dayGap }) {
      Stack({ alignContent: Alignment.TopStart }) {
        Column() { ForEach(this.view.slots(), (slot: number) => { this.slotAxis(slot, true) }) }.width('100%')
        if (this.nowMarkY('day', 0) >= 0) {
          this.nowBadge('day')
        }
      }.width(this.metrics().dayAxis)
      Stack({ alignContent: Alignment.TopStart }) {
        Column() {
          ForEach(this.view.slots(), (slot: number) => {
            Column().width('100%').height(this.metrics().dayRow).margin({ bottom: slot < this.view.slotCount() ? this.metrics().dayGap : 0 })
              .backgroundColor(this.cellColor()).borderRadius(12)
              .border({ width: 0.6, color: scheduleCellBorder(this.store.dark), radius: 12 })
              .accessibilityText('第' + slot + '节，添加课程')
              .onClick(() => this.addAt(this.view.selectedDay, slot))
          })
        }.width('100%')
        ForEach(this.placed(this.view.selectedDay), (block: PlacedCourseBlock) => {
          Button() {
            Column({ space: block.endSlot === block.startSlot ? 2 : 5 }) {
              if (this.tileTag(block)) this.cardTag(this.tileTag(block), this.cardText(block))
              Text(block.course.name).fontSize(block.endSlot === block.startSlot ? 14 : 17).fontWeight(FontWeight.Bold)
                .decoration({ type: block.whole.cancelled ? TextDecorationType.LineThrough : TextDecorationType.None })
                .fontColor(this.cardText(block)).width('100%')
                .maxLines(block.endSlot === block.startSlot ? 1 : block.endSlot - block.startSlot < 2 ? 2 : 3).textOverflow({ overflow: TextOverflow.Ellipsis })
              Text([block.course.location ? '@' + scheduleCleanLocation(block.course.location) : '', block.course.teacher].filter((value: string | undefined) => !!value).join(' · ') || '地点待确认')
                .fontSize(12).fontWeight(FontWeight.Medium).fontColor(this.cardText(block)).width('100%').maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis })
              if (block.endSlot > block.startSlot) {
                Text((block.course.slotNote || `第 ${block.startSlot}–${block.endSlot} 节`) + this.timeRangeSuffix(block)).fontSize(11)
                  .fontColor(this.cardText(block)).opacity(0.86).width('100%').maxLines(1)
              }
            }.width('100%').height('100%').padding({ left: block.lanes > 1 ? 8 : 14, right: block.lanes > 1 ? 8 : 14, top: block.endSlot === block.startSlot ? 3 : 6, bottom: block.endSlot === block.startSlot ? 3 : 6 })
              .justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Start)
          }.type(ButtonType.Normal).width(this.dayColumn() / block.lanes - 2)
            .height((block.endSlot - block.startSlot + 1) * this.dayStride() - this.metrics().dayGap - 2)
            .padding(0).clip(true).borderRadius(14).backgroundColor(Color.Transparent)
            .linearGradient({ angle: 180, colors: [[this.cardTop(block), 0], [this.cardBottom(block), 1]] })
            .backdropBlur(10)
            .border({ width: this.store.palette === 'color-glass' ? 1 : 1.5, color: this.cardBorder(block), radius: 14 })
            .shadow({ radius: 3, offsetY: 1, color: this.store.dark ? '#3D000000' : '#0D2C3E5E' })
            .position({ x: block.lane * this.dayColumn() / block.lanes + 1, y: (block.startSlot - 1) * this.dayStride() + 1 })
            .opacity(this.tileOpacity(block)).grayscale(block.whole.cancelled ? 1 : 0)
            .accessibilityText(this.courseAccessibility(block, this.view.selectedDay)).onClick(() => this.openTile(block, this.view.selectedDay))
        })
        if (this.nowMarkY('day', 0) >= 0) {
          this.nowLine('day', 0)
        }
      }.layoutWeight(1).height(this.dayStride() * this.view.slotCount() - this.metrics().dayGap)
    }.width('100%').alignItems(VerticalAlign.Top)
  }

  // ---- 日程 ----

  @Builder
  private allDayAxis(width: number, color: string) {
    Text('全天').fontSize(10).fontWeight(600).fontColor(color).width(width).height(this.allDayHeight())
      .textAlign(TextAlign.Center).accessibilityLevel('no')
  }

  // One day of the 全天 row: dashed chips like the timed items, and "+N" opening the day view.
  @Builder
  private allDayCell(day: number) {
    Column({ space: AGENDA_ALL_DAY_GAP }) {
      ForEach(this.allDayShownFor(day), (entry: NativeAgendaOccurrence) => {
        Button() {
          Text((entry.done ? '✓ ' : '') + entry.item.title).fontSize(9).fontWeight(600).fontColor(this.agendaInk())
            .fontFamily(scheduleStyleTextFont(this.store.visualStyle))
            .textAlign(scheduleStyleLayout(this.store.visualStyle).centered ? TextAlign.Center : TextAlign.Start)
            .lineHeight(11).maxLines(2).textOverflow({ overflow: TextOverflow.Ellipsis }).width('100%')
            .decoration({ type: entry.done ? TextDecorationType.LineThrough : TextDecorationType.None })
            .padding({ left: 3, right: 3 })
        }.type(ButtonType.Normal).padding(0).clip(true).width('100%').height(AGENDA_ALL_DAY_CHIP)
          .borderRadius(this.agendaRadius()).backgroundColor(this.agendaFill())
          .border({ width: 1, color: scheduleAlpha(this.agendaInk(), 0.6), radius: this.agendaRadius(), style: BorderStyle.Dashed })
          .opacity(entry.done ? 0.55 : 1)
          .accessibilityText('全天日程，' + entry.item.title + (entry.done ? '，已完成' : ''))
          .onClick(() => this.store.agendaOpen?.(entry.item.id, entry.date))
      }, (entry: NativeAgendaOccurrence) => entry.item.id + ':' + entry.date + ':' + (entry.done ? 1 : 0))
      if (this.allDayMore(day) > 0) {
        Text('+' + this.allDayMore(day)).fontSize(10).fontWeight(600).fontColor(scheduleMetaText(this.store.dark))
          .width('100%').height(AGENDA_ALL_DAY_MORE).textAlign(TextAlign.Center).borderRadius(5)
          .accessibilityText('还有 ' + this.allDayMore(day) + ' 项全天日程，查看当天')
          .onClick(() => this.openDay(day))
      }
    }.width('100%').padding({ top: AGENDA_ALL_DAY_GAP, bottom: AGENDA_ALL_DAY_GAP })
  }

  private allDayShownFor(day: number): NativeAgendaOccurrence[] {
    const entries = agendaAllDay(this.shownAgenda(), this.view.shownRawDate(day));
    return entries.slice(0, agendaAllDayShown(entries.length));
  }

  private allDayMore(day: number): number {
    const count = agendaAllDay(this.shownAgenda(), this.view.shownRawDate(day)).length;
    return count - agendaAllDayShown(count);
  }

  // A dot on a day with all-day items or to-dos still open.
  @Builder
  private agendaDot(day: number) {
    if (this.shownAgenda().length && agendaHeaderDot(this.shownAgenda(), this.view.shownRawDate(day))) {
      Circle().width(5).height(5).fill(scheduleThemeFill(this.store.palette))
        .position({ x: 4, y: 4 }).hitTestBehavior(HitTestMode.None).accessibilityLevel('no')
    }
  }

  // The day's timed items in free time over one week column, at their clock time (NapTable's cells). An
  // item that starts during a class is a count on that class's card instead (agendaBadge).
  // The geometry is read here rather than passed in: a builder's arguments are taken once, so a passed row
  // height would keep the first layout's value after the grid settles or resizes.
  @Builder
  private agendaColumn(day: number, styled: boolean) {
    ForEach(this.agendaChipsFor(day, styled).filter((chip: NativeAgendaChip) => !chip.beside), (chip: NativeAgendaChip) => {
      Button() {
        Column({ space: 1 }) {
          if (chip.height >= 26) {
            Text(this.agendaCaption(chip.entry)).fontSize(8).fontWeight(500).fontColor(this.agendaInk()).opacity(0.8)
              .fontFamily(scheduleStyleTextFont(this.store.visualStyle)).maxLines(1).width('100%')
              .textAlign(scheduleStyleLayout(this.store.visualStyle).centered ? TextAlign.Center : TextAlign.Start)
          }
          Text(chip.entry.item.title).fontSize(9).fontWeight(600).fontColor(this.agendaInk())
            .fontFamily(scheduleStyleTextFont(this.store.visualStyle))
            .textAlign(scheduleStyleLayout(this.store.visualStyle).centered ? TextAlign.Center : TextAlign.Start)
            .lineHeight(11).maxLines(Math.max(1, Math.floor((chip.height - (chip.height >= 26 ? 14 : 4) - (chip.entries.length > 1 ? 11 : 0)) / 11)))
            .textOverflow({ overflow: TextOverflow.Ellipsis }).width('100%')
          if (chip.entries.length > 1 && chip.height >= 30) {
            Text(`等 ${chip.entries.length} 项`).fontSize(8).fontWeight(600).fontColor(this.agendaInk()).maxLines(1).width('100%')
              .textAlign(scheduleStyleLayout(this.store.visualStyle).centered ? TextAlign.Center : TextAlign.Start)
          }
        }.width('100%').height('100%')
          .alignItems(scheduleStyleLayout(this.store.visualStyle).centered ? HorizontalAlign.Center : HorizontalAlign.Start)
          .justifyContent(FlexAlign.Start)
          .padding({ left: 3, right: 3, top: 2, bottom: 2 })
      }.type(ButtonType.Normal).padding(0).clip(true)
        .width(this.agendaWidth(styled) - 2).height(chip.height)
        .position({ x: 1, y: chip.y })
        .borderRadius(this.agendaRadius()).backgroundColor(this.agendaFill())
        .border({ width: 1, color: scheduleAlpha(this.agendaInk(), 0.6), radius: this.agendaRadius(), style: BorderStyle.Dashed })
        .accessibilityText(chip.entries.length > 1 ? `${chip.entries.length} 项日程，` + chip.entries.map((entry: NativeAgendaOccurrence) =>
          entry.item.start + ' ' + entry.item.title).join('，')
          : '日程，' + chip.entry.item.title + '，' + chip.entry.item.start + (chip.entry.item.end ? ' 至 ' + chip.entry.item.end : ''))
        .onClick(() => this.openAgendaEntries(chip.entries))
    }, (chip: NativeAgendaChip) => chip.entries.map((entry: NativeAgendaOccurrence) => entry.item.id).join(',') + ':' + chip.entry.date + ':' + chip.y + ':' + chip.height)
  }

  // On a class's card: the 日程 that start during it, as a calendar mark and a count (NapTable). The
  // class's name stays readable; the quick look lists them under 「这节课的日程」.
  @Builder
  private agendaBadge(block: PlacedCourseBlock, day: number, styled: boolean, ink: string) {
    if (this.badgeEntries(block, day, styled).length) {
      Column() {
        Row({ space: 1 }) {
          SymbolGlyph($r('sys.symbol.calendar')).fontSize(8).fontColor([ink])
          Text(String(this.badgeEntries(block, day, styled).length)).fontSize(9).fontWeight(FontWeight.Bold).fontColor(ink)
            .fontFeature(SCHEDULE_TABULAR_DIGITS)
        }.height(AGENDA_BADGE).padding({ left: 3, right: 4 }).borderRadius(AGENDA_BADGE / 2)
          .backgroundColor(scheduleAlpha(ink, 0.14))
          .responseRegion({ x: -6, y: -6, width: '100%', height: AGENDA_BADGE + 12 })
          .accessibilityText(`${this.badgeEntries(block, day, styled).length} 项日程在这节课时间`)
          .onClick(() => this.openAgendaEntries(this.badgeEntries(block, day, styled)))
      }.width('100%').height('100%').justifyContent(FlexAlign.End).alignItems(HorizontalAlign.End)
        .padding({ right: 2, bottom: 2 + (this.tileNoted(block) ? COUPLE_NOTE_SPACE : 0) })
        .hitTestBehavior(HitTestMode.Transparent)
    }
  }

  // The day view's list of the user's own items, above the classes in every style.
  @Builder
  private agendaDayList() {
    Column() {
      Row() {
        Text('日程').fontSize(11).fontWeight(600).fontColor(this.secondaryColor()).layoutWeight(1)
        Text(`${this.agendaDayEntries().length} 项`).fontSize(11).fontColor(this.secondaryColor())
      }.width('100%').padding({ left: 12, right: 12, top: 8, bottom: 2 })
      ForEach(this.agendaDayEntries(), (entry: NativeAgendaOccurrence) => {
        Row() {
          Text(entry.item.start ? (entry.item.end ? `${entry.item.start}–${entry.item.end}` : entry.item.start) : '全天')
            .fontSize(12).fontWeight(600).fontColor(this.themeText()).width(84).maxLines(1)
          Stack() {
            if (entry.done) Text('✓').fontSize(10).fontColor('#FFFFFF')
          }.width(16).height(16).borderRadius(8).margin({ right: 8 })
            .backgroundColor(entry.done ? scheduleThemeFill(this.store.palette) : Color.Transparent)
            .border({ width: entry.done ? 0 : 1.5, color: this.secondaryColor(), radius: 8 })
            .responseRegion({ x: -10, y: -11, width: 36, height: 38 })
            .accessibilityText(entry.done ? '标为未完成' : '标为完成')
            .visibility(this.store.isExamEntry(entry.item.id) ? Visibility.Hidden : Visibility.Visible)
            .onClick(() => { if (!this.store.isExamEntry(entry.item.id)) this.store.agendaToggle?.(entry.item.id, entry.date, !entry.done); })
          Text(entry.item.title).fontSize(14).fontColor(this.textColor()).layoutWeight(1).maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
            .decoration({ type: entry.done ? TextDecorationType.LineThrough : TextDecorationType.None })
          if (entry.item.location) {
            Text(entry.item.location).fontSize(12).fontColor(this.secondaryColor()).maxLines(1)
              .textOverflow({ overflow: TextOverflow.Ellipsis }).constraintSize({ maxWidth: 110 }).margin({ left: 8 })
          }
        }.width('100%').height(38).padding({ left: 12, right: 12 }).opacity(entry.done ? 0.55 : 1)
          .onClick(() => this.store.agendaOpen?.(entry.item.id, entry.date))
      }, (entry: NativeAgendaOccurrence) => entry.item.id + ':' + entry.date + ':' + (entry.done ? 1 : 0))
    }.width('100%').padding({ bottom: 4 }).margin({ bottom: 10 }).borderRadius(14).backgroundColor(this.surfaceColor())
      .border({ width: 0.6, color: scheduleCellBorder(this.store.dark), radius: 14 })
  }

  private agendaChipsFor(day: number, styled: boolean): NativeAgendaChip[] {
    return this.remember<NativeAgendaChip[]>(`chips:${day}:${styled}`, () => this.layAgendaChips(day, styled));
  }

  private layAgendaChips(day: number, styled: boolean): NativeAgendaChip[] {
    if (!this.shownAgenda().length) return [];
    const slots = this.view.slots();
    return agendaChips(this.shownAgenda(), this.view.shownRawDate(day),
      slots.map((slot: number) => this.view.slotStart(slot)), slots.map((slot: number) => this.view.slotEnd(slot)),
      styled ? this.cellRow(false) : this.metrics().weekRow, styled ? STYLED_SLOT_GAP : this.metrics().gap, this.agendaRanges(day));
  }

  // The periods a day's classes take, once each: what the column's 日程 make way for.
  private agendaRanges(day: number): number[][] {
    return this.remember<number[][]>(`ranges:${day}`, () => this.dayRanges(day));
  }

  private dayRanges(day: number): number[][] {
    const ranges: number[][] = [];
    this.placed(day).forEach((block: PlacedCourseBlock) => {
      if (!ranges.some((range: number[]) => range[0] === block.startSlot && range[1] === block.endSlot)) {
        ranges.push([block.startSlot, block.endSlot]);
      }
    });
    return ranges;
  }

  // What a course card counts: the items that start during its periods. With several courses side by side
  // over the same periods, the rightmost carries the count.
  private badgeEntries(block: PlacedCourseBlock, day: number, styled: boolean): NativeAgendaOccurrence[] {
    if (!this.shownAgenda().length || block.offWeek || this.view.viewMode !== 'week' || block.lane !== block.lanes - 1) return [];
    const index = this.agendaRanges(day).findIndex((range: number[]) => range[0] === block.startSlot && range[1] === block.endSlot);
    return index < 0 ? [] : agendaAttached(this.agendaChipsFor(day, styled), index);
  }

  private agendaCaption(entry: NativeAgendaOccurrence): string {
    const slots = this.view.slots();
    return agendaChipCaption(entry, slots.map((slot: number) => this.view.slotStart(slot)), slots.map((slot: number) => this.view.slotEnd(slot)));
  }

  // One item opens its editor; several (a merged cell, a class's count) open the list to pick from.
  private openAgendaEntries(entries: NativeAgendaOccurrence[]): void {
    if (entries.length === 1) this.store.agendaOpen?.(entries[0].item.id, entries[0].date);
    else if (entries.length > 1) this.store.agendaPick?.(entries);
  }

  private agendaWidth(styled: boolean): number {
    return styled ? this.columnWidth(false) : this.weekColumn();
  }

  private agendaDayEntries(): NativeAgendaOccurrence[] {
    if (!this.shownAgenda().length) return [];
    return agendaOn(this.shownAgenda(), this.view.shownRawDate(this.view.selectedDay));
  }

  // ---- "Now" ----

  // The current time in a theme-colour capsule on the period axis of `grid` (see nowMarkY). Like the agenda
  // chips, the marks read their position here: passed in, it would stay where the grid first put it while
  // the clock in the capsule moved on, so a page opened in class kept the mark in that period all day.
  @Builder
  private nowBadge(grid: string) {
    Text(scheduleClockLabel(this.store.nowMinutes)).fontSize(10).fontWeight(600).fontColor('#FFFFFF').maxLines(1)
      .height(16).padding({ left: 4, right: 4 }).borderRadius(8).backgroundColor(scheduleThemeFill(this.store.palette))
      .position({ x: 0, y: this.nowMarkY(grid, 0) - 8 }).width(this.nowBadgeWidth(grid)).textAlign(TextAlign.Center)
      .hitTestBehavior(HitTestMode.None).accessibilityLevel('no')
  }

  // A theme-colour line across today's column with a dot at its leading end.
  @Builder
  private nowLine(grid: string, day: number) {
    Row() {
      Circle().width(7).height(7).fill(scheduleThemeFill(this.store.palette)).margin({ left: -3.5 })
      Column().height(1.5).layoutWeight(1).backgroundColor(this.themeText())
    }.width(this.nowLineWidth(grid)).height(7).position({ x: 0, y: this.nowMarkY(grid, day) - 3.5 })
      .hitTestBehavior(HitTestMode.None).accessibilityLevel('no')
  }

  // Where "now" sits down a grid: week and day are the classic views, styledWeek and styledDay the styled
  // views' period axes, and column and dayColumn one column of a styled week or of the styled day; -1 hides it.
  private nowMarkY(grid: string, day: number): number {
    if (grid === 'week') return this.weekNowY(this.metrics().weekRow, this.metrics().gap);
    if (grid === 'day') return this.dayNowY(this.metrics().dayRow, this.metrics().dayGap);
    if (grid === 'styledWeek') {
      const y = this.weekNowY(this.styledRow(), STYLED_SLOT_GAP);
      return y < 0 ? -1 : this.styledHead() + y;
    }
    if (grid === 'styledDay') return this.dayNowY(this.cellRow(true), STYLED_SLOT_GAP);
    return this.columnNowY(day, grid === 'dayColumn');
  }

  private nowBadgeWidth(grid: string): number {
    if (grid === 'week') return this.metrics().axis;
    if (grid === 'day') return this.metrics().dayAxis;
    return grid === 'styledWeek' ? this.styledAxis() : 48;
  }

  private nowLineWidth(grid: string): number {
    if (grid === 'week') return this.weekColumn();
    if (grid === 'day') return this.dayColumn();
    return this.columnWidth(grid === 'dayColumn');
  }

  private nowY(rowHeight: number, gap: number): number {
    if (!this.store.showNowIndicator || this.store.nowMinutes < 0) return -1;
    const slots = this.view.slots();
    return scheduleNowOffset(this.store.nowMinutes, slots.map((slot: number) => this.view.slotStart(slot)),
      slots.map((slot: number) => this.view.slotEnd(slot)), rowHeight, gap);
  }

  // Only a week that holds today, among the days on screen, marks "now".
  private weekNowY(rowHeight: number, gap: number): number {
    return this.columns().some((day: number) => this.view.shownIsToday(day)) ? this.nowY(rowHeight, gap) : -1;
  }

  private dayNowY(rowHeight: number, gap: number): number {
    return this.view.shownIsToday(this.view.selectedDay) ? this.nowY(rowHeight, gap) : -1;
  }

  // ---- Styled week (minimal, grid, table, paper, board) ----

  @Builder
  private styledWeek() {
    if (this.store.visualStyle === 'paper') {
      // Paper frames its panel with a heavy outer and a fine inner rule.
      Column() {
        Column() { this.styledWeekContent() }.width('100%').padding(3)
          .border({ width: 0.6, color: scheduleAlpha(this.ink(), 0.24) })
      }.width('100%').padding(2).backgroundColor(this.panelColor())
        .border({ width: 1.2, color: scheduleAlpha(this.ink(), 0.6), radius: 2 })
    } else {
      Column() { this.styledWeekContent() }.width('100%').padding(this.panelPad())
        .backgroundColor(this.panelColor())
        .borderRadius(this.store.visualStyle === 'minimal' || this.store.visualStyle === 'grid' ? 20 : scheduleStyleLayout(this.store.visualStyle).cornerRadius)
        .border({ width: this.store.visualStyle === 'table' ? 0.6 : scheduleStyleFramesPanel(this.store.visualStyle) ? 1 : 0,
          color: scheduleStyleCellBorder(this.store.dark),
          radius: this.store.visualStyle === 'minimal' || this.store.visualStyle === 'grid' ? 20 : scheduleStyleLayout(this.store.visualStyle).cornerRadius })
    }
  }

  @Builder
  private styledWeekContent() {
    Stack({ alignContent: Alignment.TopStart }) {
      if (this.store.visualStyle === 'minimal') {
        // The minimal style's hairlines between periods, right of the period axis.
        ForEach(this.view.slots(), (slot: number) => {
          if (slot < this.view.slotCount() || slot === 1) {
            Column().height(0.4).backgroundColor(scheduleStyleCellBorder(this.store.dark))
              .width(Math.max(0, this.bodyWidth() - 2 * this.panelPad() - this.styledAxis() - 2))
              .position({ x: this.styledAxis() + 2,
                y: slot === 1 && this.view.slotCount() > 1 ? this.styledHead() - 0.5 : this.styledHead() + slot * this.styledStride() - STYLED_SLOT_GAP / 2 })
              .hitTestBehavior(HitTestMode.None)
          }
        })
      }
      Row({ space: scheduleStyleColumnGap(this.store.visualStyle) }) {
        Column() {
          // The headers carry only the day of the month; the month reads here, as on a calendar.
          Text(this.monthLabel()).fontSize(11).fontWeight(FontWeight.Bold).fontColor(scheduleMetaText(this.store.dark))
            .fontFamily(scheduleStyleFont(this.store.visualStyle))
            .width('100%').height(STYLED_HEADER).textAlign(TextAlign.Center)
          if (this.allDayHeight() > 0) this.allDayAxis(this.styledAxis(), scheduleMetaText(this.store.dark))
          ForEach(this.view.slots(), (slot: number) => {
            Column() { this.styledSlotLabel(slot) }.width('100%').height(this.styledRow())
              .justifyContent(FlexAlign.Center).margin({ bottom: slot < this.view.slotCount() ? STYLED_SLOT_GAP : 0 })
              .border({ width: { top: this.store.visualStyle === 'table' ? 0.6 : 0 }, color: scheduleStyleCellBorder(this.store.dark) })
          })
        }.width(this.styledAxis())
        ForEach(this.columns(), (day: number) => { this.styledColumn(day, false) }, (day: number) => String(day))
      }.alignItems(VerticalAlign.Top)
      if (this.nowMarkY('styledWeek', 0) >= 0) {
        this.styledWeekNowLine()
        this.nowBadge('styledWeek')
      }
    }.width('100%')
  }

  // "Now" across the whole styled week, above the courses, as NapTable draws it in every style (iOS 4.22);
  // its mark echoes the style: a dot clear of the line (minimal), a small bar (grid, table), a diamond in
  // vermilion (paper), or a ring on a half-clear band of the canvas (board).
  @Builder
  private styledWeekNowLine() {
    Stack({ alignContent: Alignment.Start }) {
      if (this.store.visualStyle === 'board') {
        Column().width('100%').height(3).backgroundColor(scheduleAlpha(this.canvasOrWhite(), 0.55))
      }
      Column().width('100%').height(this.nowCapThin() ? 1 : 1.5).backgroundColor(this.nowInk())
      if (this.store.visualStyle === 'grid' || this.store.visualStyle === 'table') {
        Column().width(3).height(7).backgroundColor(this.nowInk()).offset({ x: -1.5 })
      } else if (this.store.visualStyle === 'paper') {
        Column().width(4).height(4).backgroundColor(this.nowInk()).rotate({ angle: 45 }).offset({ x: -2 })
      } else if (this.store.visualStyle === 'board') {
        Circle().width(7).height(7).fill(this.canvasOrWhite()).stroke(this.nowInk()).strokeWidth(1.5).offset({ x: -7 })
      } else {
        Circle().width(7).height(7).fill(scheduleThemeFill(this.store.palette)).offset({ x: -7 })
      }
    }.width(this.styledWeekWidth()).height(7)
      .position({ x: this.styledAxis() + scheduleStyleColumnGap(this.store.visualStyle),
        y: this.nowMarkY('styledWeek', 0) - 3.5 })
      .hitTestBehavior(HitTestMode.None).accessibilityLevel('no')
  }
  private nowCapThin(): boolean {
    return this.store.visualStyle === 'grid' || this.store.visualStyle === 'table' || this.store.visualStyle === 'paper';
  }
  private nowInk(): string {
    return this.store.visualStyle === 'paper' ? scheduleStyleAccent('paper', this.store.dark, this.themeText()) : this.themeText();
  }
  private styledWeekWidth(): number {
    const gap = scheduleStyleColumnGap(this.store.visualStyle);
    return Math.max(0, this.dayCount() * (this.columnWidth(false) + gap) - gap);
  }

  @Builder
  private styledSlotLabel(slot: number) {
    if (this.store.visualStyle === 'minimal') {
      // Start and end under the number, as the other styles; a short row sets them a size down.
      Text(String(slot)).fontSize(this.styledRow() >= 42 ? 14 : 13).fontWeight(FontWeight.Bold).fontColor(this.ink())
      if (this.store.showSlotTime) {
        Text(this.view.slotStart(slot) || '—').fontSize(this.styledRow() >= 42 ? 10 : 9).fontWeight(600)
          .fontColor(scheduleMetaText(this.store.dark)).margin({ top: this.styledRow() >= 42 ? 3 : 0 })
        Text(this.view.slotEnd(slot) || '—').fontSize(this.styledRow() >= 42 ? 10 : 9).fontWeight(500)
          .fontColor(scheduleMetaText(this.store.dark)).opacity(0.75)
      }
    } else if (this.store.visualStyle === 'board') {
      // The board's axis leads with the time; without times it reads 第N节 alone.
      if (this.store.showSlotTime) {
        if (this.startsSession(slot)) {
          Text(scheduleSession(this.view.slotStart(slot))).fontSize(8).fontWeight(FontWeight.Bold).fontColor(this.ink())
        }
        Text(this.view.slotStart(slot) || '—').fontSize(12).fontWeight(FontWeight.Bold).fontColor(this.ink()).fontFamily('monospace').maxLines(1)
        Text(`第${slot}节`).fontSize(8).fontColor(this.ink())
      } else {
        Text(`第${slot}节`).fontSize(10).fontWeight(FontWeight.Bold).fontColor(this.ink())
      }
    } else {
      Text(this.store.visualStyle === 'paper' ? scheduleNumeral(slot) : String(slot))
        .fontSize(this.store.visualStyle === 'paper' ? 12 : 13).fontWeight(FontWeight.Bold).fontColor(this.ink())
        .fontFamily(scheduleStyleFont(this.store.visualStyle))
      if (this.store.showSlotTime) {
        Text(this.view.slotStart(slot) || '—').fontSize(9).fontColor(this.ink()).fontFamily(scheduleStyleFont(this.store.visualStyle))
        Text(this.view.slotEnd(slot) || '—').fontSize(9).fontColor(this.ink()).fontFamily(scheduleStyleFont(this.store.visualStyle))
      }
    }
  }

  // One day of a styled week grid, and the grid column of the styled day view.
  @Builder
  private styledColumn(day: number, dayRow: boolean) {
    Column() {
      if (!dayRow) {
        Stack({ alignContent: Alignment.TopEnd }) {
          this.styledDateHeader(day)
          if (this.store.visualStyle === 'minimal' && this.view.shownAdjustment(day)) {
            Column() { this.adjustmentBadge(day, 12) }.margin({ right: 2 })
          }
        }.width('100%').height(STYLED_HEADER)
          .accessibilityGroup(true)
          .accessibilityText(scheduleWeekday(day) + ' ' + this.dateLabel(day) + this.adjustmentSpoken(day) + '，查看当天课程')
          .onClick(() => this.openDay(day))
        if (this.allDayHeight() > 0) {
          Column() { this.allDayCell(day) }.width('100%').height(this.allDayHeight()).padding({ left: 2, right: 2 })
        }
      }
      Stack({ alignContent: Alignment.TopStart }) {
        Column() {
          ForEach(this.view.slots(), (slot: number) => { this.styledCell(day, slot, dayRow) })
        }.width('100%')
        // Only the grid style runs the "now" line beneath its course tiles.
        if (dayRow && this.store.visualStyle === 'grid' && this.nowMarkY('dayColumn', day) >= 0) {
          this.nowLine('dayColumn', day)
        }
        ForEach(this.tiles(day, dayRow), (block: PlacedCourseBlock) => { this.styledTile(block, day, dayRow) })
        if (!dayRow) this.agendaColumn(day, true)
        if (dayRow && this.store.visualStyle !== 'grid' && this.nowMarkY('dayColumn', day) >= 0) {
          this.nowLine('dayColumn', day)
        }
      }.width('100%').height(this.columnHeight(dayRow))
    }.width(this.columnWidth(dayRow)).backgroundColor(dayRow ? Color.Transparent : this.columnBackground(day))
      .borderRadius(this.store.visualStyle === 'minimal' ? 12 : 0)
  }

  @Builder
  private styledDateHeader(day: number) {
    ScheduleStyledDateHeader({ visualStyle: this.store.visualStyle, dark: this.store.dark, palette: this.store.palette,
      day: day, date: this.dayOfMonth(day), today: this.view.shownIsToday(day), adjustment: this.view.shownAdjustment(day)?.kind ?? '' })
  }

  // One empty period of a styled column, on the shared row pitch.
  @Builder
  private styledCell(day: number, slot: number, dayRow: boolean) {
    if (scheduleStyleLayout(this.store.visualStyle).grid === 'cells') {
      Column().width('100%').height(this.cellRow(dayRow)).margin({ bottom: slot < this.view.slotCount() ? STYLED_SLOT_GAP : 0 })
        .backgroundColor(this.cover(day, slot).covered ? Color.Transparent
          : this.view.shownIsToday(day) && !dayRow ? scheduleThemeTint(this.store.palette, 0.12)
          : scheduleStyleCellSurface(!!this.store.backgroundPath, this.store.dark))
        .borderRadius(scheduleStyleLayout(this.store.visualStyle).cornerRadius)
        .border({ width: this.cover(day, slot).covered ? 0 : 1, color: scheduleStyleCellBorder(this.store.dark),
          radius: scheduleStyleLayout(this.store.visualStyle).cornerRadius,
          style: this.view.shownAdjustment(day)?.kind === 'off' ? BorderStyle.Dashed : BorderStyle.Solid })
        .accessibilityText(scheduleWeekday(day) + '第' + slot + '节，空节次').accessibilityLevel(this.cover(day, slot).occupied ? 'no' : 'auto')
        .onClick(() => this.addAt(day, slot))
    } else if (scheduleStyleLayout(this.store.visualStyle).grid === 'table') {
      // Every shared edge is ruled once; a rule that would cross a course spanning several periods is left out.
      Column().width('100%').height(this.cellRow(dayRow) + (slot < this.view.slotCount() ? STYLED_SLOT_GAP : 0))
        .backgroundColor(this.view.shownIsToday(day) && !dayRow ? scheduleThemeTint(this.store.palette, 0.08) : Color.Transparent)
        .border({ width: { top: this.cover(day, slot).joinsAbove ? 0 : 0.6, left: 0.6 }, color: scheduleStyleCellBorder(this.store.dark) })
        .accessibilityText(scheduleWeekday(day) + '第' + slot + '节，空节次').accessibilityLevel(this.cover(day, slot).occupied ? 'no' : 'auto')
        .onClick(() => this.addAt(day, slot))
    } else if (scheduleStyleLayout(this.store.visualStyle).grid === 'sessions') {
      // The heavy rule between morning, afternoon and evening always runs through; the hairline is
      // left out inside a multi-period course.
      Column().width('100%').height(this.cellRow(dayRow)).margin({ bottom: slot < this.view.slotCount() ? STYLED_SLOT_GAP : 0 })
        .border({ width: { top: this.startsSession(slot) ? 2 : this.cover(day, slot).joinsAbove ? 0 : 0.5 },
          color: scheduleAlpha(this.ink(), this.startsSession(slot) ? 0.65 : 0.12) })
        .accessibilityText(scheduleWeekday(day) + '第' + slot + '节，空节次').accessibilityLevel(this.cover(day, slot).occupied ? 'no' : 'auto')
        .onClick(() => this.addAt(day, slot))
    } else {
      Column().width('100%').height(this.cellRow(dayRow)).margin({ bottom: slot < this.view.slotCount() ? STYLED_SLOT_GAP : 0 })
        .border({ width: { bottom: this.store.visualStyle === 'minimal' || this.cover(day, slot).joinsBelow || slot >= this.view.slotCount() ? 0 : 0.5 },
          color: scheduleAlpha(this.ink(), 0.16) })
        .accessibilityText(scheduleWeekday(day) + '第' + slot + '节，空节次').accessibilityLevel(this.cover(day, slot).occupied ? 'no' : 'auto')
        .onClick(() => this.addAt(day, slot))
    }
  }

  @Builder
  private styledTile(block: PlacedCourseBlock, day: number, dayRow: boolean) {
    Stack({ alignContent: Alignment.TopStart }) {
      Column({ space: this.tileTiny(block, dayRow) ? 0 : this.tileCompact(dayRow) ? 1 : this.tileSmall(block, dayRow) ? 2 : 4 }) {
        if (this.tileTag(block)) this.cardTag(this.tileTag(block), this.tileInk(block, day))
        if (scheduleStyleLayout(this.store.visualStyle).course === 'departure' && !this.tileTiny(block, dayRow)) {
          Row({ space: 3 }) {
            // The board has no fill and no bar, so a small course-colour mark sits beside the start time.
            // A person's card in the week grid is filled in their colour already and has no room for it.
            if (!this.tileTight(block, dayRow)) {
              Column().width(this.tileSmall(block, dayRow) ? 5 : 7).height(this.tileSmall(block, dayRow) ? 5 : 7).borderRadius(1)
                .backgroundColor(this.coupleTintOf(block) ? this.tileAccent(block)
                  : scheduleCourseAccent(scheduleStyleCourseColor(block.course.name, this.store.palette),
                    this.tileInverse(block, day) ? !this.store.dark : this.store.dark))
            }
            Text(this.blockStart(block)).fontSize(this.tileSmall(block, dayRow) || this.tileTight(block, dayRow) ? 10 : 14)
              .fontWeight(FontWeight.Bolder)
              .fontFamily('monospace').fontColor(this.tileInk(block, day)).maxLines(1)
          }
        }
        Text(block.course.name).fontSize(this.tileFont(this.tileNameSize(block, dayRow), dayRow)).fontWeight(600)
          .decoration({ type: block.whole.cancelled ? TextDecorationType.LineThrough : TextDecorationType.None })
          .fontFamily(scheduleStyleTextFont(this.store.visualStyle)).fontColor(this.tileInk(block, day))
          // In the week, every line the tile has room for once the place and teacher below are set.
          .lineHeight(dayRow ? 0 : scheduleCardLine(this.tileFont(this.tileNameSize(block, dayRow), dayRow)))
          .maxLines(dayRow ? (this.tileShort(block, dayRow) ? 1 : 2) : this.tileNameLines(block, day))
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .textAlign(this.tileCentered(dayRow) ? TextAlign.Center : TextAlign.Start).width('100%')
        if (scheduleCleanLocation(block.course.location)) {
          Text('@' + scheduleCleanLocation(block.course.location))
            .fontSize(this.tileFont(this.tileDetailSize(block, dayRow), dayRow))
            .lineHeight(dayRow ? 0 : scheduleCardLine(this.tileFont(this.tileDetailSize(block, dayRow), dayRow)))
            .fontWeight(FontWeight.Medium).fontFamily(scheduleStyleTextFont(this.store.visualStyle)).fontColor(this.tileInk(block, day))
            .maxLines(this.tileShort(block, dayRow) || dayRow ? 1 : 2).textOverflow({ overflow: TextOverflow.Ellipsis })
            .textAlign(this.tileCentered(dayRow) ? TextAlign.Center : TextAlign.Start).width('100%')
        }
        if (!dayRow && this.store.showTeacher && (block.course.teacher ?? '').trim() && !this.tileShort(block, dayRow)) {
          Text((block.course.teacher ?? '').trim())
            .fontSize(this.tileFont(this.tileDetailSize(block, dayRow), dayRow))
            .lineHeight(scheduleCardLine(this.tileFont(this.tileDetailSize(block, dayRow), dayRow)))
            .fontWeight(FontWeight.Medium).fontFamily(scheduleStyleTextFont(this.store.visualStyle)).fontColor(this.tileInk(block, day))
            .maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis })
            .textAlign(this.tileCentered(dayRow) ? TextAlign.Center : TextAlign.Start).width('100%')
        }
      }.width('100%').height('100%')
        .alignItems(this.tileCentered(dayRow) ? HorizontalAlign.Center : HorizontalAlign.Start)
        .justifyContent(this.tileCentered(dayRow) || dayRow ? FlexAlign.Center : FlexAlign.Start)
        .padding({ left: this.tileStripe() + (dayRow ? 12 : this.tileSmall(block, dayRow) || this.tileTight(block, dayRow) ? 3 : 7),
          right: (dayRow ? 12 : this.tileSmall(block, dayRow) || this.tileTight(block, dayRow) ? 3 : 7)
            + (dayRow && block.lanes === 1 && this.tileStatus(block, day) ? 84 : 0),
          top: this.tileTiny(block, dayRow) ? 1 : this.tileCompact(dayRow) ? 2 : this.tileShort(block, dayRow) ? 3 : 6,
          bottom: (this.tileTiny(block, dayRow) ? 1 : this.tileCompact(dayRow) ? 2 : this.tileShort(block, dayRow) ? 3 : 6)
            + (this.tileNoted(block) ? COUPLE_NOTE_SPACE : 0) })
      if (this.tileNoted(block)) {
        Column() { this.coupleNote(block, day) }.width('100%').height('100%').justifyContent(FlexAlign.End)
      }
      if (this.tileStripe() > 0) {
        Column().width(this.tileStripe()).height('100%').backgroundColor(this.tileAccent(block))
      }
      if (!dayRow) this.agendaBadge(block, day, true, this.tileInk(block, day))
      if (dayRow && block.lanes === 1 && this.tileStatus(block, day) && this.store.visualStyle !== 'minimal') {
        Row() {
          Text(this.tileStatus(block, day)).fontSize(11).fontWeight(600).fontColor(this.themeText()).textAlign(TextAlign.End).maxLines(2)
        }.width('100%').height('100%').justifyContent(FlexAlign.End).padding({ right: 10 }).hitTestBehavior(HitTestMode.None)
      }
    }.width(this.tileWidth(block, dayRow)).height(this.tileHeight(block, dayRow))
      .clip(true).borderRadius(scheduleStyleLayout(this.store.visualStyle).cornerRadius)
      .backgroundColor(this.tileBackground(block, day))
      .border({ width: this.tileBorderWidth(block, day),
        color: this.tileCurrent(block, day) ? this.themeText() : this.tileAccent(block),
        radius: scheduleStyleLayout(this.store.visualStyle).cornerRadius })
      .position({ x: this.tileInset(block) + block.lane * this.columnWidth(dayRow) / block.lanes,
        y: (block.startSlot - 1) * (this.cellRow(dayRow) + STYLED_SLOT_GAP) + this.tileInset(block) })
      .opacity(this.tileOpacity(block)).grayscale(block.whole.cancelled ? 1 : 0)
      .accessibilityGroup(true).accessibilityText((block.offWeek ? '非本周，' : '') + this.courseAccessibility(block, day))
      .onClick(() => this.openTile(block, day))
  }

  // Under a course of the user's: 一起 with a heart for a class both attend, or "TA 课名" in the
  // partner's colour for a course of theirs then. Tapping the latter shows the partner's course.
  @Builder
  private coupleNote(block: PlacedCourseBlock, day: number) {
    Row({ space: 2 }) {
      if (block.owner === 'both') {
        SymbolGlyph($r('sys.symbol.heart_fill')).fontSize(9).fontColor([COUPLE_ACCENT])
        Text('一起').fontSize(9).fontWeight(600).fontColor(COUPLE_ACCENT).maxLines(1)
      } else {
        Text('TA').fontSize(8).fontWeight(FontWeight.Bolder).fontColor(this.couple.tint('ta', this.store.dark).text).maxLines(1)
        Text(coupleNoteLabel(block.notes ?? [])).fontSize(9).fontWeight(600).fontColor(this.couple.tint('ta', this.store.dark).text)
          .maxLines(1).textOverflow({ overflow: TextOverflow.Clip }).wordBreak(WordBreak.BREAK_ALL).layoutWeight(1)
      }
    }.height(15).padding({ left: 3, right: 1 }).borderRadius(8).margin({ left: 1, right: 1, bottom: 2 })
      .backgroundColor(block.owner === 'both' ? (this.store.dark ? '#3D2530' : '#FDEDF3') : this.couple.tint('ta', this.store.dark).fill)
      .border({ width: 0.5, radius: 8,
        color: scheduleAlpha(block.owner === 'both' ? COUPLE_ACCENT : this.couple.tint('ta', this.store.dark).text, 0.25) })
      .accessibilityGroup(true)
      .accessibilityText(block.owner === 'both' ? '一起上' : 'TA ' + coupleNoteLabel(block.notes ?? []))
      .onClick(() => {
        const notes = block.notes ?? [];
        if (block.owner !== 'both' && notes.length) this.onPeek(notes[0].whole, day, this.couple.partnerName() + ' 的课');
        else this.openTile(block, day);
      })
  }

  // ---- Couple day: the time axis in the middle, the user on its left, the partner on its right ----

  @Builder
  private coupleDay() {
    Column() {
      Row({ space: 6 }) {
        Row() { this.couplePerson('我', 'me') }.layoutWeight(1).justifyContent(FlexAlign.Center)
        Text('节次').fontSize(11).fontWeight(600).fontColor(this.coupleMeta()).width(COUPLE_DAY_AXIS).textAlign(TextAlign.Center)
        Row() { this.couplePerson(this.couple.partnerName(), 'ta') }.layoutWeight(1).justifyContent(FlexAlign.Center)
      }.width('100%').height(30)
      Stack({ alignContent: Alignment.TopStart }) {
        Row({ space: 6 }) {
          this.coupleSide(false)
          Column({ space: COUPLE_DAY_GAP }) {
            ForEach(this.view.slots(), (slot: number) => {
              // The period running now takes the theme colour.
              Column({ space: 1 }) {
                Text(String(slot)).fontSize(13).fontWeight(FontWeight.Bold)
                  .fontColor(slot === this.coupleCurrentSlot() ? '#FFFFFF' : this.coupleInk())
                Text(this.view.slotStart(slot) || '—').fontSize(10)
                  .fontColor(slot === this.coupleCurrentSlot() ? '#FFFFFF' : this.coupleMeta())
              }.width('100%').height(COUPLE_DAY_ROW).justifyContent(FlexAlign.Center).borderRadius(12)
                .backgroundColor(slot === this.coupleCurrentSlot() ? scheduleThemeFill(this.store.palette) : scheduleAlpha(this.coupleInk(), 0.05))
                .accessibilityGroup(true).accessibilityText(`第 ${slot} 节，${this.view.slotStart(slot)} 至 ${this.view.slotEnd(slot)}`)
            }, (slot: number) => String(slot))
          }.width(COUPLE_DAY_AXIS)
          this.coupleSide(true)
        }.width('100%').alignItems(VerticalAlign.Top)
        if (this.dayNowY(COUPLE_DAY_ROW, COUPLE_DAY_GAP) >= 0) {
          Column().width('100%').height(1.5).backgroundColor(scheduleAlpha(this.themeText(), 0.8))
            .position({ x: 0, y: this.dayNowY(COUPLE_DAY_ROW, COUPLE_DAY_GAP) }).hitTestBehavior(HitTestMode.None)
        }
      }.width('100%')
    }.width('100%').padding({ bottom: 8 })
  }

  @Builder
  private couplePerson(name: string, owner: string) {
    Text(name).fontSize(12).fontWeight(FontWeight.Bold).fontColor(this.couple.tint(owner, this.store.dark).text).maxLines(1)
      .textOverflow({ overflow: TextOverflow.Ellipsis }).padding({ left: 14, right: 14, top: 2, bottom: 2 }).borderRadius(12)
      .backgroundColor(this.couple.tint(owner, this.store.dark).fill)
      .border({ width: 1, color: this.couple.tint(owner, this.store.dark).border, radius: 12 })
  }

  // One person's side: a faint cell per period and that person's courses over them.
  @Builder
  private coupleSide(partner: boolean) {
    Stack({ alignContent: Alignment.TopStart }) {
      Column({ space: COUPLE_DAY_GAP }) {
        ForEach(this.view.slots(), (slot: number) => {
          Column().width('100%').height(COUPLE_DAY_ROW).borderRadius(12).backgroundColor(scheduleAlpha(this.coupleInk(), 0.03))
            .accessibilityText('第' + slot + '节，添加课程').accessibilityLevel(partner ? 'no' : 'auto')
            .onClick(() => { if (!partner) this.addAt(this.view.selectedDay, slot); })
        }, (slot: number) => String(slot))
      }.width('100%')
      ForEach(this.coupleSideBlocks(partner), (block: PlacedCourseBlock) => { this.coupleDayTile(block, partner) },
        (block: PlacedCourseBlock) => block.id + '|' + block.lane + '|' + block.lanes)
    }.layoutWeight(1).height(this.view.slotCount() * (COUPLE_DAY_ROW + COUPLE_DAY_GAP) - COUPLE_DAY_GAP)
  }

  @Builder
  private coupleDayTile(block: PlacedCourseBlock, partner: boolean) {
    Row({ space: 5 }) {
      // A bar of the person's colour down the leading edge.
      Column().width(3).height('100%').borderRadius(2).backgroundColor(this.couple.tint(partner ? 'ta' : 'me', this.store.dark).border)
      Column({ space: 2 }) {
        Row({ space: 3 }) {
          Text(block.course.name).fontSize(block.lanes > 1 ? 12 : 14).fontWeight(600)
            .fontColor(this.couple.tint(partner ? 'ta' : 'me', this.store.dark).text)
            .maxLines(block.endSlot === block.startSlot ? 1 : 2).textOverflow({ overflow: TextOverflow.Ellipsis }).layoutWeight(1)
          if (block.owner === 'both') SymbolGlyph($r('sys.symbol.heart_fill')).fontSize(11).fontColor([COUPLE_ACCENT])
        }.width('100%').alignItems(VerticalAlign.Top)
        if (scheduleCleanLocation(block.course.location)) {
          Text('@' + scheduleCleanLocation(block.course.location)).fontSize(11).opacity(0.86)
            .fontColor(this.couple.tint(partner ? 'ta' : 'me', this.store.dark).text).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).width('100%')
        }
        if (block.endSlot > block.startSlot) {
          Text(`${this.blockStart(block)}–${this.blockEnd(block)}`).fontSize(11).opacity(0.86)
            .fontColor(this.couple.tint(partner ? 'ta' : 'me', this.store.dark).text).maxLines(1).width('100%')
        }
      }.layoutWeight(1).height('100%').justifyContent(FlexAlign.Center)
    }.padding({ left: 4, right: block.lanes > 1 ? 4 : 8, top: 5, bottom: 5 })
      .width(this.coupleSideWidth() / block.lanes - (block.lanes > 1 ? 2 : 0))
      .height((block.endSlot - block.startSlot + 1) * (COUPLE_DAY_ROW + COUPLE_DAY_GAP) - COUPLE_DAY_GAP)
      .borderRadius(12).clip(true)
      .backgroundColor(this.couple.tint(partner ? 'ta' : 'me', this.store.dark).fill)
      .border({ width: 0.5, radius: 12, color: scheduleAlpha(this.couple.tint(partner ? 'ta' : 'me', this.store.dark).border, 0.55) })
      .position({ x: block.lane * this.coupleSideWidth() / block.lanes, y: (block.startSlot - 1) * (COUPLE_DAY_ROW + COUPLE_DAY_GAP) })
      .opacity(this.tileOpacity(block)).grayscale(block.whole.cancelled ? 1 : 0)
      .accessibilityGroup(true).accessibilityText((partner ? 'TA 的课，' : '') + this.spokenLabel(block, this.view.selectedDay))
      .onClick(() => {
        if (partner) this.onPeek(block.whole, this.view.selectedDay, this.couple.partnerName() + ' 的课');
        else this.openTile(block, this.view.selectedDay);
      })
  }

  // The small outlined label on a course: 非本周, or TA on the partner's.
  @Builder
  private cardTag(label: string, color: ResourceColor) {
    Text(label).fontSize(8).fontWeight(600).fontColor(color).maxLines(1)
      .padding({ left: 3, right: 3 }).border({ width: 0.5, color: color, radius: 3 })
  }

  // ---- Styled day ----

  @Builder
  private styledDay() {
    if (!this.placed(this.view.selectedDay).length && this.store.visualStyle !== 'grid' && this.store.visualStyle !== 'table') {
      // Minimal, paper and board show the rest card on a free day; grid and table keep their empty
      // rows so a course can still be added there.
      this.restCard()
    } else if (this.store.visualStyle === 'minimal' && !this.couple.showing()) {
      this.timelineDay()
    } else if (this.store.visualStyle === 'grid' || this.couple.showing()) {
      // Also the day of the couple timetable in every style: on a grid a course gives up half
      // its width only to one of the other person's.
      Row({ space: 8 }) {
        Stack({ alignContent: Alignment.TopStart }) {
          Column() {
            ForEach(this.view.slots(), (slot: number) => {
              Column() { this.styledSlotLabel(slot) }.width('100%').height(this.cellRow(true)).justifyContent(FlexAlign.Center)
                .margin({ bottom: slot < this.view.slotCount() ? STYLED_SLOT_GAP : 0 })
            })
          }.width('100%')
          if (this.nowMarkY('styledDay', 0) >= 0) {
            this.nowBadge('styledDay')
          }
        }.width(48)
        this.styledColumn(this.view.selectedDay, true)
      }.width('100%').alignItems(VerticalAlign.Top).margin({ top: 8 })
    } else if (this.store.visualStyle === 'table') {
      this.tableDay()
    } else if (this.store.visualStyle === 'paper') {
      this.paperDay()
    } else {
      this.boardDay()
    }
  }

  // Minimal: courses in order of their start time, with no rows reserved for empty periods.
  @Builder
  private timelineDay() {
    Column({ space: 20 }) {
      ForEach(this.timelineGroups(), (group: TimelineGroup, index: number) => {
        Row({ space: 12 }) {
          // The rail runs outside the times; the node sits level with the first line of the time.
          Stack({ alignContent: Alignment.TopStart }) {
            Column().width(1).backgroundColor(group.phase === 'past' || group.phase === 'current'
              ? scheduleAlpha(this.themeText(), 0.6) : scheduleAlpha(scheduleMetaText(this.store.dark), 0.25))
              .height(this.timelineHeight(group) + (index < this.timelineGroups().length - 1 ? 20 : 0) - (index === 0 ? 28 : 0))
              .position({ x: 6, y: index === 0 ? 28 : 0 })
            Circle().width(group.phase === 'none' ? 5 : 9).height(group.phase === 'none' ? 5 : 9)
              .fill(group.phase === 'next' ? this.canvasOrPage() : group.phase === 'none'
                ? scheduleAlpha(scheduleMetaText(this.store.dark), 0.6) : group.phase === 'current'
                ? scheduleThemeFill(this.store.palette) : scheduleAlpha(this.themeText(), 0.6))
              .stroke(group.phase === 'next' ? this.themeText() : Color.Transparent).strokeWidth(group.phase === 'next' ? 1.5 : 0)
              .position({ x: group.phase === 'none' ? 4 : 2, y: group.phase === 'none' ? 25.5 : 23.5 })
          }.width(13).height(this.timelineHeight(group)).accessibilityLevel('no')
          // The start time leads; the end time and the periods step back beneath it. In class or
          // next up, the third line becomes a countdown.
          Column({ space: 3 }) {
            Text(this.blockStart(group.courses[0])).fontSize(17).fontWeight(600).maxLines(1)
              .fontColor(group.phase === 'current' || group.phase === 'next' ? this.themeText()
                : group.phase === 'past' ? scheduleMetaText(this.store.dark) : this.ink())
            Text(this.groupEnd(group)).fontSize(12).fontWeight(FontWeight.Medium).fontColor(scheduleMetaText(this.store.dark)).maxLines(1)
            if (this.timelineStatus(group)) {
              Text(this.timelineStatus(group)).fontSize(10).fontWeight(600).fontColor(this.themeText()).maxLines(1)
                .padding({ left: 5, right: 5, top: 2, bottom: 2 }).borderRadius(9)
                .backgroundColor(scheduleThemeTint(this.store.palette, 0.12)).margin({ top: 2 })
            } else {
              Text(this.groupSlots(group)).fontSize(10).fontWeight(FontWeight.Medium).fontColor(scheduleMetaText(this.store.dark)).margin({ top: 2 }).maxLines(1)
            }
          }.width(66).alignItems(HorizontalAlign.End).padding({ top: 17 })
          Column({ space: 10 }) {
            ForEach(group.courses, (block: PlacedCourseBlock) => { this.timelineCard(block, group.courses.length > 1) })
          }.layoutWeight(1)
        }.width('100%').alignItems(VerticalAlign.Top)
      })
    }.width('100%').padding({ top: 12, left: 4, right: 4 })
  }

  // The minimal day card: a pale tint held by a light edge and a soft shadow.
  @Builder
  private timelineCard(block: PlacedCourseBlock, showsSlots: boolean) {
    Stack({ alignContent: Alignment.TopEnd }) {
      Column({ space: 7 }) {
        Text(block.course.name).fontSize(17).fontWeight(this.blockPhase(block, this.view.selectedDay) === 'completed' ? FontWeight.Medium : 600)
          .fontColor(this.courseAccent(block.course.name)).maxLines(2).textOverflow({ overflow: TextOverflow.Ellipsis }).width('100%')
          .padding({ right: this.blockPhase(block, this.view.selectedDay) === 'completed' ? 26 : 0 })
        if (this.courseDetail(block)) {
          Text(this.courseDetail(block)).fontSize(13).fontColor(this.courseAccent(block.course.name)).maxLines(1)
            .textOverflow({ overflow: TextOverflow.Ellipsis }).width('100%')
        }
        if (showsSlots) {
          // The left column already names the periods; a card repeats them only when several courses start together.
          Text(`${scheduleSlotText(block.startSlot, block.endSlot)} · ${this.blockStart(block)}–${this.blockEnd(block)}`).fontSize(11)
            .fontWeight(FontWeight.Medium).maxLines(1).width('100%')
            .fontColor(this.blockPhase(block, this.view.selectedDay) === 'completed' ? scheduleMetaText(this.store.dark) : this.courseAccent(block.course.name))
        }
      }.width('100%').height('100%').justifyContent(FlexAlign.Center).alignItems(HorizontalAlign.Start)
        .padding({ left: 18, right: 18, top: 14, bottom: 14 })
      if (this.blockPhase(block, this.view.selectedDay) === 'completed') {
        Text('✓').fontSize(13).fontWeight(FontWeight.Bold).fontColor(this.courseAccent(block.course.name))
          .width(25).height(25).textAlign(TextAlign.Center).borderRadius(8)
          .backgroundColor(scheduleAlpha(this.courseAccent(block.course.name), this.store.dark ? 0.2 : 0.12))
          .border({ width: 1, color: scheduleAlpha(this.courseAccent(block.course.name), 0.22), radius: 8 })
          .rotate({ angle: 10 }).margin({ right: 12, top: 10 }).accessibilityLevel('no')
      }
    }.width('100%').height(this.cardHeight()).borderRadius(20)
      .backgroundColor(scheduleCourseFill(scheduleStyleCourseColor(block.course.name, this.store.palette), this.store.dark, !!this.store.backgroundPath))
      .border({ width: 1, radius: 20, color: this.blockPhase(block, this.view.selectedDay) === 'completed'
        ? scheduleAlpha(scheduleMetaText(this.store.dark), 0.16)
        : scheduleCourseBorder(scheduleStyleCourseColor(block.course.name, this.store.palette), this.store.dark) })
      // A finished card has no shadow. Targeting API 26, a 0 radius draws a hard-edged one; a negative radius draws none.
      .shadow({ radius: this.blockPhase(block, this.view.selectedDay) === 'completed' ? -1 : 7, offsetY: 3,
        color: this.store.dark ? '#2E000000' : '#12000000' })
      .opacity(this.tileOpacity(block)).grayscale(block.whole.cancelled ? 1 : 0)
      .accessibilityGroup(true).accessibilityText(this.spokenLabel(block, this.view.selectedDay))
      .onClick(() => this.onCourse(block.whole, this.view.selectedDay))
  }

  @Builder
  private tableDay() {
    Column() {
      Row() {
        Text('节').width(28).textAlign(TextAlign.Center).fontSize(12).fontWeight(600).fontColor(this.ink())
        Text('时间').width(58).textAlign(TextAlign.Center).fontSize(12).fontWeight(600).fontColor(this.ink())
        Text('课程').layoutWeight(1).padding({ left: 8 }).fontSize(12).fontWeight(600).fontColor(this.ink())
        Text('教室').width(80).padding({ left: 6 }).fontSize(12).fontWeight(600).fontColor(this.ink())
      }.width('100%').height(32).backgroundColor(scheduleAlpha(this.ink(), 0.06))
      ForEach(this.view.slots(), (slot: number) => {
        Row() {
          Text(String(slot)).width(28).textAlign(TextAlign.Center).fontSize(12).fontWeight(FontWeight.Bold).fontColor(this.ink())
          Column({ space: 3 }) {
            Text(this.view.slotStart(slot) || '—').fontSize(10).fontFamily('monospace').fontColor(this.ink())
            Text(this.view.slotEnd(slot) || '—').fontSize(10).fontFamily('monospace').fontColor(this.ink())
          }.width(58).height('100%').justifyContent(FlexAlign.Center)
            .border({ width: { left: 0.5, right: 0.5 }, color: scheduleStyleCellBorder(this.store.dark) })
          if (!this.blocksAt(this.view.selectedDay, slot).length) {
            Row() {
              Text('—').layoutWeight(1).padding({ left: 8 }).fontSize(13).fontColor(scheduleMetaText(this.store.dark))
              Text('—').width(80).height('100%').padding({ left: 6 }).fontSize(13).fontColor(scheduleMetaText(this.store.dark))
                .border({ width: { left: 0.5 }, color: scheduleStyleCellBorder(this.store.dark) })
            }.layoutWeight(1).height('100%')
              .accessibilityGroup(true).accessibilityText('第 ' + slot + ' 节，空节次')
              .onClick(() => this.addAt(this.view.selectedDay, slot))
          } else {
            Column() {
              ForEach(this.blocksAt(this.view.selectedDay, slot), (block: PlacedCourseBlock) => {
                Row() {
                  Column().width(3).height('100%').backgroundColor(this.courseAccent(block.course.name))
                  Column({ space: 3 }) {
                    Text(block.course.name).fontSize(14).fontWeight(600).fontColor(this.courseAccent(block.course.name))
                      .maxLines(2).textOverflow({ overflow: TextOverflow.Ellipsis }).width('100%')
                    // The status belongs to the course, so it is written once, on its first period.
                    if (slot > block.startSlot) {
                      Text('续课').fontSize(10).fontColor(this.courseAccent(block.course.name)).width('100%')
                    } else if (this.tileStatus(block, this.view.selectedDay)) {
                      Text(this.tileStatus(block, this.view.selectedDay)).fontSize(10).fontColor(this.courseAccent(block.course.name)).maxLines(1).width('100%')
                    }
                  }.layoutWeight(1).padding({ left: 5, right: 5 }).justifyContent(FlexAlign.Center).height('100%')
                  Text(scheduleCleanLocation(block.course.location) || '—').fontSize(12).fontColor(this.courseAccent(block.course.name))
                    .maxLines(3).textOverflow({ overflow: TextOverflow.Ellipsis })
                    .width(80).height('100%').padding({ left: 6, right: 6 })
                    .border({ width: { left: 0.5 }, color: scheduleStyleCellBorder(this.store.dark) })
                }.width('100%').height(this.tableRow())
                  .backgroundColor(scheduleCourseFill(scheduleStyleCourseColor(block.course.name, this.store.palette), this.store.dark))
                  .opacity(this.tileOpacity(block)).grayscale(block.whole.cancelled ? 1 : 0)
                  .accessibilityGroup(true).accessibilityText(this.spokenLabel(block, this.view.selectedDay))
                  .onClick(() => this.onCourse(block.whole, this.view.selectedDay))
              })
            }.layoutWeight(1)
          }
        }.width('100%').height(Math.max(1, this.blocksAt(this.view.selectedDay, slot).length) * this.tableRow())
          .border({ width: { bottom: slot < this.view.slotCount() ? 0.5 : 0 }, color: scheduleStyleCellBorder(this.store.dark) })
      })
    }.width('100%').margin({ top: 8 }).backgroundColor(this.panelColor())
      .border({ width: 0.6, color: scheduleStyleCellBorder(this.store.dark) })
  }

  @Builder
  private paperDay() {
    Column() {
      Column() {
        ForEach(this.daySections(), (section: DaySection, sectionIndex: number) => {
          Row({ space: 10 }) {
            Text(section.title).fontSize(13).fontWeight(FontWeight.Bold).fontFamily('serif').fontColor(this.ink())
            Column().height(0.5).layoutWeight(1).backgroundColor(scheduleAlpha(this.ink(), 0.2))
          }.width('100%').height(40).padding({ left: 12, right: 12 }).accessibilityLevel('no')
          ForEach(section.courses, (block: PlacedCourseBlock, index: number) => {
            Row({ space: 10 }) {
              Column({ space: 4 }) {
                Text(this.blockStart(block)).fontSize(20).fontWeight(FontWeight.Bold).fontFamily('serif').fontColor(this.ink()).maxLines(1)
                Text(this.blockEnd(block)).fontSize(12).fontFamily('serif').fontColor(this.ink()).maxLines(1)
              }.width(64).alignItems(HorizontalAlign.Start)
              Column().width(2).height(this.cardHeight() - 32).backgroundColor(this.courseAccent(block.course.name))
              Column({ space: 5 }) {
                Text(block.course.name).fontSize(17).fontWeight(600).fontFamily('serif').fontColor(this.ink())
                  .maxLines(2).textOverflow({ overflow: TextOverflow.Ellipsis }).width('100%')
                if (scheduleCleanLocation(block.course.location)) {
                  Text('@' + scheduleCleanLocation(block.course.location)).fontSize(14).fontFamily('serif').fontColor(this.ink()).maxLines(1).width('100%')
                }
                Text(scheduleSlotText(block.startSlot, block.endSlot)).fontSize(10).fontFamily('serif').fontColor(this.ink()).width('100%')
                if (this.tileStatus(block, this.view.selectedDay)) {
                  Text(this.tileStatus(block, this.view.selectedDay)).fontSize(12).fontWeight(600).fontFamily('serif')
                    .fontColor(this.styleAccent()).maxLines(1).width('100%')
                }
              }.layoutWeight(1)
            }.width('100%').height(this.cardHeight()).padding({ left: 12, right: 12 })
              // The last row closes the list; one more rule there would sit on the panel's edge.
              .border({ width: { bottom: sectionIndex === this.daySections().length - 1 && index === section.courses.length - 1 ? 0 : 0.5 },
                color: scheduleAlpha(this.ink(), 0.15) })
              .opacity(this.tileOpacity(block)).grayscale(block.whole.cancelled ? 1 : 0)
              .accessibilityGroup(true).accessibilityText(this.spokenLabel(block, this.view.selectedDay))
              .onClick(() => this.onCourse(block.whole, this.view.selectedDay))
          })
        })
      }.width('100%').padding(9).border({ width: 0.6, color: scheduleAlpha(this.ink(), 0.24) })
    }.width('100%').padding(3).margin({ top: 8 }).backgroundColor(this.panelColor())
      .border({ width: 1.2, color: scheduleAlpha(this.ink(), 0.6), radius: 2 })
  }

  // The board's day view: what is on now, what comes next and how long is left. Any other day,
  // and a day with the "now" indicator off, has no "now" and shows one plain timetable instead.
  @Builder
  private boardDay() {
    Column() {
      if (this.dayStatus(this.view.selectedDay).now >= 0) {
        Row({ space: 8 }) {
          Text('现在').fontSize(11).fontWeight(FontWeight.Bold).fontFamily('monospace').fontColor(scheduleAlpha(this.ink(), 0.72)).letterSpacing(2)
          Text(scheduleClockLabel(this.store.nowMinutes, true)).fontSize(16).fontWeight(FontWeight.Bold).fontFamily('monospace').fontColor(this.ink())
          Blank()
          Text(this.boardRemaining()).fontSize(12).fontWeight(FontWeight.Medium).fontFeature(SCHEDULE_TABULAR_DIGITS).fontColor(scheduleAlpha(this.ink(), 0.72)).maxLines(1)
        }.width('100%').height(36).padding({ left: 12, right: 12 }).accessibilityGroup(true)
        ForEach(this.phaseBlocks('current'), (block: PlacedCourseBlock) => { this.boardHero(block) })
        if (this.phaseBlocks('upcoming').length) {
          this.boardHeading('接下来', true)
          ForEach(this.phaseBlocks('upcoming'), (block: PlacedCourseBlock, index: number) => {
            this.boardRow(block, index === 0, index === this.phaseBlocks('upcoming').length - 1)
          })
        }
        if (this.phaseBlocks('completed').length) {
          this.boardHeading('已结束', false)
          ForEach(this.phaseBlocks('completed'), (block: PlacedCourseBlock) => {
            // A finished course folds down to one quiet line.
            Row({ space: 12 }) {
              Text(this.blockStart(block)).fontSize(14).fontWeight(600).fontFamily('monospace').fontColor(scheduleAlpha(this.ink(), 0.62)).width(82)
              Text(block.course.name).fontSize(14).fontColor(scheduleAlpha(this.ink(), 0.62)).maxLines(1)
                .textOverflow({ overflow: TextOverflow.Ellipsis }).layoutWeight(1)
              if (scheduleCleanLocation(block.course.location)) {
                Text(scheduleCleanLocation(block.course.location)).fontSize(12).fontColor(scheduleAlpha(this.ink(), 0.62)).maxLines(1)
              }
            }.width('100%').height(Math.max(34, this.cardHeight() * 0.34)).padding({ left: 12, right: 12 })
              .opacity(this.tileOpacity(block)).grayscale(block.whole.cancelled ? 1 : 0)
              .accessibilityGroup(true).accessibilityText(this.spokenLabel(block, this.view.selectedDay))
              .onClick(() => this.onCourse(block.whole, this.view.selectedDay))
          })
        }
      } else {
        this.boardHeading('课程安排', true)
        ForEach(this.placed(this.view.selectedDay), (block: PlacedCourseBlock, index: number) => {
          this.boardRow(block, false, index === this.placed(this.view.selectedDay).length - 1)
        })
      }
    }.width('100%').padding({ top: 8, bottom: 8 }).margin({ top: 8 }).backgroundColor(this.panelColor())
  }

  @Builder
  private boardHeading(title: string, ruled: boolean) {
    Column({ space: 6 }) {
      Text(title).fontSize(11).fontWeight(FontWeight.Bold).fontFamily('monospace').letterSpacing(2)
        .fontColor(scheduleAlpha(this.ink(), 0.72)).width('100%').padding({ left: 12, right: 12 })
      // The heavy rule that opens a list. 已结束 is a quieter footer and goes without.
      Column().width('100%').height(2).backgroundColor(ruled ? scheduleAlpha(this.ink(), 0.65) : Color.Transparent)
    }.width('100%').height(40).justifyContent(FlexAlign.End)
  }

  // The course in progress, inverted: time range, name, room and teacher, time left and progress.
  @Builder
  private boardHero(block: PlacedCourseBlock) {
    Column() {
      Row({ space: 8 }) {
        Text(`正在上 · ${scheduleSlotText(block.startSlot, block.endSlot)}`).fontSize(11).fontWeight(FontWeight.Bold)
          .letterSpacing(1).fontColor(scheduleAlpha(this.canvasOrWhite(), 0.72)).maxLines(1)
        Blank()
        Text(`还剩 ${this.blockRemaining(block)} 分`).fontSize(13).fontWeight(FontWeight.Bold).fontFeature(SCHEDULE_TABULAR_DIGITS)
          .fontColor(scheduleThemeText(this.store.palette, !this.store.dark)).maxLines(1)
      }.width('100%')
      Blank()
      Text(`${this.blockStart(block)} — ${this.blockEnd(block)}`).fontSize(30).fontWeight(FontWeight.Bold).fontFamily('monospace')
        .fontColor(this.canvasOrWhite()).maxLines(1).width('100%')
      Blank()
      Row({ space: 7 }) {
        Column().width(9).height(9).borderRadius(1.5)
          .backgroundColor(scheduleCourseAccent(scheduleStyleCourseColor(block.course.name, this.store.palette), !this.store.dark))
        Text(block.course.name).fontSize(17).fontWeight(FontWeight.Bold).fontColor(this.canvasOrWhite())
          .maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).layoutWeight(1)
      }.width('100%')
      if (this.heroDetail(block)) {
        Text(this.heroDetail(block)).fontSize(14).fontColor(scheduleAlpha(this.canvasOrWhite(), 0.72))
          .maxLines(1).width('100%').margin({ top: 3 })
      }
      Blank()
      Stack({ alignContent: Alignment.Start }) {
        Column().width('100%').height(3).backgroundColor(scheduleAlpha(this.canvasOrWhite(), 0.25))
        Column().width(`${Math.round(this.blockProgress(block) * 100)}%`).height(3)
          .backgroundColor(scheduleThemeText(this.store.palette, !this.store.dark))
      }.width('100%').height(3)
    }.width('100%').height(Math.max(148, this.cardHeight() * 1.38)).padding(14).margin({ bottom: 4 })
      .backgroundColor(this.ink())
      .accessibilityGroup(true).accessibilityText(this.spokenLabel(block, this.view.selectedDay))
      .onClick(() => this.onCourse(block.whole, this.view.selectedDay))
  }

  // A course still to come, or any course in the plain timetable: the start time leads, with the
  // end time under it.
  @Builder
  private boardRow(block: PlacedCourseBlock, isNext: boolean, last: boolean) {
    Row({ space: 12 }) {
      Column({ space: 1 }) {
        Text(this.blockStart(block)).fontSize(24).fontWeight(FontWeight.Bold).fontFamily('monospace').fontColor(this.ink()).maxLines(1)
        Text(this.blockEnd(block)).fontSize(12).fontWeight(FontWeight.Medium).fontFamily('monospace')
          .fontColor(scheduleAlpha(this.ink(), 0.72)).maxLines(1)
      }.width(82).alignItems(HorizontalAlign.Start)
      Column({ space: 4 }) {
        Row({ space: 7 }) {
          Column().width(9).height(9).borderRadius(1.5).backgroundColor(this.courseAccent(block.course.name))
          Text(block.course.name).fontSize(17).fontWeight(600).fontColor(this.ink())
            .maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).layoutWeight(1)
        }.width('100%')
        Text([scheduleCleanLocation(block.course.location), scheduleSlotText(block.startSlot, block.endSlot)]
          .filter((value: string) => !!value).join(' · ')).fontSize(12)
          .fontColor(scheduleAlpha(this.ink(), 0.72)).maxLines(1).width('100%')
      }.layoutWeight(1)
      if (this.boardNote(block, isNext)) {
        Text(this.boardNote(block, isNext)).fontSize(12).fontWeight(600).fontFeature(SCHEDULE_TABULAR_DIGITS).maxLines(1)
          .fontColor(isNext && this.blockPhase(block, this.view.selectedDay) !== 'completed' ? this.themeText() : scheduleAlpha(this.ink(), 0.72))
      }
    }.width('100%').height(Math.max(68, this.cardHeight() * 0.66)).padding({ left: 12, right: 12 })
      .border({ width: { bottom: last ? 0 : 0.5 }, color: scheduleAlpha(this.ink(), 0.15) })
      .opacity(this.tileOpacity(block)).grayscale(block.whole.cancelled ? 1 : 0)
      .accessibilityGroup(true).accessibilityText(this.spokenLabel(block, this.view.selectedDay))
      .onClick(() => this.onCourse(block.whole, this.view.selectedDay))
  }

  // The rest card of a day with no courses: a dozing cloud in the theme colour.
  @Builder
  private restCard() {
    Stack() {
    Column() {
      Column({ space: 24 }) {
        // Drawn on a 116 × 88 grid, as on iOS, and scaled to 184 × 140 vp.
        Stack({ alignContent: Alignment.TopStart }) {
          Circle().width(this.restUnit(78)).height(this.restUnit(78)).position({ x: this.restUnit(15), y: this.restUnit(4) })
            .fill(scheduleAlpha(this.restAccent(), this.store.dark ? 0.10 : 0.05))
          Ellipse().width(this.restUnit(65)).height(this.restUnit(5)).position({ x: this.restUnit(24), y: this.restUnit(75) })
            .fill(scheduleAlpha(this.restAccent(), this.store.dark ? 0.10 : 0.07))
          Circle().width(this.restUnit(29)).height(this.restUnit(29)).position({ x: this.restUnit(65), y: this.restUnit(11) })
            .fill(scheduleAlpha(this.restAccent(), this.store.dark ? 0.48 : 0.24))
          Path().width(184).height(140)
            .commands(this.restPath([['M', 32, 67], ['C', 11, 67, 10, 39, 30, 37], ['C', 29, 15, 60, 11, 66, 30],
              ['C', 76, 26, 87, 32, 85, 42], ['C', 105, 43, 103, 67, 84, 67], ['Z']]))
            .fill(this.store.dark ? '#333333' : '#FFFFFF').stroke(scheduleAlpha(this.restAccent(), this.store.dark ? 0.35 : 0.20)).strokeWidth(1.2)
          Path().width(184).height(140)
            .commands(this.restPath([['M', 41, 48], ['Q', 46, 54, 51, 48], ['M', 63, 48], ['Q', 68, 54, 73, 48]]))
            .fill(Color.Transparent).stroke(scheduleAlpha(this.restAccent(), this.store.dark ? 0.85 : 0.70)).strokeWidth(1.8)
            .strokeLineCap(LineCapStyle.Round)
        }.width(184).height(140).accessibilityLevel('no')
          .overlay(this.fireworksButton(), { align: Alignment.TopEnd, offset: { x: 18, y: -10 } })
        Column({ space: 10 }) {
          Text('这天没有课程').fontSize(20).fontWeight(600).fontColor(this.ink()).fontFamily(scheduleStyleFont(this.store.visualStyle))
          Text(this.emptyDayNote() || this.greeting() || '留点时间，做喜欢的事').fontSize(14).fontColor(scheduleMetaText(this.store.dark))
            .fontFamily(scheduleStyleFont(this.store.visualStyle)).textAlign(TextAlign.Center)
        }
        if (this.store.canEdit()) {
          Button('添加课程').type(ButtonType.Capsule).height(40).fontSize(13).fontColor(this.restAccent())
            .backgroundColor(scheduleAlpha(this.restAccent(), this.store.dark ? 0.2 : 0.1))
            .onClick(() => this.addAt(this.view.selectedDay, 1))
        }
      }.width('100%').constraintSize({ maxWidth: 360 }).padding({ left: 24, right: 24, top: 32, bottom: 32 })
        .borderRadius(this.store.visualStyle === 'minimal' ? 32 : 2)
        .backgroundColor(scheduleStyleCanvas(this.store.visualStyle, this.store.dark) && !this.store.backgroundPath
          ? scheduleStyleCanvas(this.store.visualStyle, this.store.dark) : scheduleSurface(this.store.dark, !!this.store.backgroundPath))
        .border({ width: 1, radius: this.store.visualStyle === 'minimal' ? 32 : 2,
          color: scheduleAlpha(scheduleStyleCanvas(this.store.visualStyle, this.store.dark) ? this.ink() : this.themeText(), this.store.dark ? 0.14 : 0.1) })
    }.width('100%').constraintSize({ minHeight: Math.max(360, this.contentHeight - 24) })
      .justifyContent(FlexAlign.Center).padding({ left: 12, right: 12 })
      if (this.fireworksAt > 0) {
        ScheduleFireworks({ startedAt: this.fireworksAt }).width('100%').height('100%').hitTestBehavior(HitTestMode.None)
      }
    }.width('100%').onAppear(() => this.autoFireworks())
  }

  // ---- A holiday: greeting and fireworks ----

  @Builder
  private fireworksButton() {
    if (this.festive()) {
      Stack() { SymbolGlyph($r('sys.symbol.firework')).fontSize(26).fontColor(['#EC4899']) }
        .width(44).height(44).id('schedule-fireworks')
        .accessibilityText(this.greeting() + '，放烟花')
        .onClick(() => this.fireworksAt = Date.now())
    }
  }

  // The first time a holiday is opened in a year, the fireworks go off by themselves.
  private autoFireworks(): void {
    if (!this.festive()) return;
    const key = `${this.greeting()}@${new Date().getFullYear()}`;
    if (this.fireworksShown === key) return;
    this.fireworksShown = key;
    setTimeout(() => this.fireworksAt = Date.now(), 400);
  }

  // 「国庆快乐」 on a public holiday, from the calendar's days off and the built-in holiday rules.
  private greeting(): string {
    if (this.store.debugGreeting) return this.store.debugGreeting;
    const date = this.view.shownRawDate(this.view.selectedDay);
    if (!date) return '';
    const offDays: OffDay[] = (this.view.calendar?.adjustments ?? [])
      .filter((item: NativeScheduleAdjustment) => item.kind === 'off')
      .map((item: NativeScheduleAdjustment): OffDay => ({ date: item.date, note: item.note ?? '' }));
    const key = JSON.stringify(offDays);
    if (!this.lunar || key !== this.lunarKey) {
      this.lunar = new ChineseCalendar(systemLunarDate, publishedHolidaysFromOffDays(offDays));
      this.lunarKey = key;
    }
    return this.lunar.restGreeting(date);
  }

  // A festive holiday: fireworks, not for 清明.
  private festive(): boolean {
    const greeting = this.greeting();
    return !!greeting && !greeting.startsWith('清明') && this.view.viewMode === 'day';
  }

  // ---- Data ----

  // Reading the timetables here, cached value or not, keeps every element that asks redrawn when they change.
  private remember<T>(key: string, compute: () => T): T {
    if (!this.view || !this.store || !this.couple) return compute();
    return this.memo.get<T>(key, compute);
  }

  // 日程 and 考试 as drawn, and the days the week shows: asked for by nearly every cell, worked out once a pass.
  private shownAgenda(): NativeAgendaItem[] {
    return this.remember<NativeAgendaItem[]>('agenda', () => this.store.agendaShown());
  }

  private columns(): number[] {
    return this.remember<number[]>('columns', () => this.view.weekColumns());
  }

  // The day's courses as drawn; with the couple timetable, the partner's of the same date beside them.
  private placed(day: number): PlacedCourseBlock[] {
    return this.remember<PlacedCourseBlock[]>(`placed:${day}`, () => this.placeDay(day));
  }

  private placeDay(day: number): PlacedCourseBlock[] {
    const own = placeScheduleBlocks(this.view.shownBlocks(day).concat(this.view.cancelledBlocks(day)), this.store.displayPriorities());
    if (!this.couple.showing()) return own;
    const none: Record<string, number> = {};
    return mergeCoupleBlocks(own, placeScheduleBlocks(this.couple.blocksOn(this.view.shownRawDate(day), this.view.periods), none));
  }

  // The couple day: the user's side holds the user's courses, the partner's side everything of theirs.
  private coupleSideBlocks(partner: boolean): PlacedCourseBlock[] {
    const merged = this.placed(this.view.selectedDay);
    return partner ? couplePartnerSide(merged) : merged.filter((block: PlacedCourseBlock) => block.owner !== 'ta');
  }
  private coupleSideWidth(): number { return Math.max(40, (this.bodyWidth() - COUPLE_DAY_AXIS - 12) / 2); }
  private coupleInk(): string { return this.store.visualStyle === 'classic' ? this.textColor() : this.ink(); }
  private coupleMeta(): string { return this.store.visualStyle === 'classic' ? this.secondaryColor() : scheduleMetaText(this.store.dark); }
  // The period that is running right now on the day shown, or 0.
  private coupleCurrentSlot(): number {
    if (!this.view.shownIsToday(this.view.selectedDay) || !this.store.showNowIndicator || this.store.nowMinutes < 0) return 0;
    const now = this.store.nowMinutes;
    return this.view.slots().find((slot: number) => {
      return scheduleClockMinutes(this.view.slotStart(slot)) <= now && now <= scheduleClockMinutes(this.view.slotEnd(slot));
    }) ?? 0;
  }
  // What the partner is doing during this course goes on a line at its bottom. Three or more side
  // by side leave two characters a line: no room for it there.
  private tileNoted(block: PlacedCourseBlock): boolean {
    return !block.offWeek && block.lanes < 3 && this.couple.showing() && (block.owner === 'both' || (block.notes ?? []).length > 0);
  }

  // What a week column draws: the courses that do not run this week first, under the others.
  private tiles(day: number, dayRow: boolean): PlacedCourseBlock[] {
    const placed = this.placed(day);
    if (dayRow || this.view.viewMode !== 'week' || !this.view.showOffWeek) return placed;
    const none: Record<string, number> = {};
    // A course that does not run this week only fills periods both people have free.
    const ghosts = placeScheduleBlocks(this.view.offWeekBlocks(day), none).filter((ghost: PlacedCourseBlock) => {
      return !placed.some((block: PlacedCourseBlock) => block.owner === 'ta' && block.startSlot <= ghost.endSlot && ghost.startSlot <= block.endSlot);
    });
    ghosts.forEach((block: PlacedCourseBlock) => {
      block.offWeek = true;
      block.id = 'off-' + block.id;
    });
    return ghosts.concat(placed);
  }

  private openTile(block: PlacedCourseBlock, day: number): void {
    if (block.offWeek) this.onPeek(block.whole, day, '这门课本周不上');
    else if (block.owner === 'ta') this.onPeek(block.whole, day, this.couple.partnerName() + ' 的课');
    else if (this.view.leadsWeek(day)) this.onPeek(block.whole, day, '这是上一周周日的课，切到上一周可以编辑。');
    else this.onCourse(block.whole, day);
  }

  // A header tap opens that day; the leading Sunday is a day of the week before.
  private openDay(day: number): void {
    if (this.view.leadsWeek(day)) {
      const date = this.view.shownRawDate(day);
      if (date) this.store.openDate(date);
      return;
    }
    this.store.selectDay(day);
    this.store.setViewMode('day');
  }

  // Display settings: text size applies to week cards only.
  private fs(size: number): number { return Math.round(size * this.store.textScale() * 2) / 2; }
  private tileFont(size: number, dayRow: boolean): number { return dayRow ? size : this.fs(size); }
  private tileCompact(dayRow: boolean): boolean { return !dayRow && this.store.compactLayout; }
  private showsSlotTime(dayView: boolean): boolean { return dayView || this.store.showSlotTime; }

  private blocksAt(day: number, slot: number): PlacedCourseBlock[] {
    return this.placed(day).filter((block: PlacedCourseBlock) => block.startSlot <= slot && slot <= block.endSlot);
  }

  private cover(day: number, slot: number): SlotCover {
    const covering = this.blocksAt(day, slot);
    const lanes: number[] = [];
    covering.forEach((block: PlacedCourseBlock) => { if (!lanes.includes(block.lane)) lanes.push(block.lane); });
    return { occupied: covering.length > 0,
      // Side-by-side courses that do not fill the row leave the rest of the cell showing.
      covered: covering.length > 0 && lanes.length >= covering[0].lanes,
      joinsBelow: covering.some((block: PlacedCourseBlock) => block.endSlot > slot),
      joinsAbove: covering.some((block: PlacedCourseBlock) => block.startSlot < slot) };
  }

  private addAt(day: number, slot: number): void {
    // The leading Sunday belongs to the week before; a course added here would land in this week.
    const course = this.store.canEdit() && !this.view.leadsWeek(day);
    // A 日程 goes on the day itself, at the period's start; on the user's own timetable only.
    const date = this.view.shownRawDate(day);
    if (this.store.agendaAvailable && this.store.agendaNew && agendaDayNumber(date) >= 0) {
      const title = `${scheduleWeekday(day)} · 第${slot}节`;
      const agenda: promptAction.Button = { text: '添加日程', color: '#0F766E' };
      const options: promptAction.ActionMenuOptions = course
        ? { title: title, buttons: [agenda, { text: '添加课程', color: '#0F766E' }] } : { title: title, buttons: [agenda] };
      promptAction.showActionMenu(options)
        .then((result: promptAction.ActionMenuSuccessResponse) => {
          if (result.index === 0) this.store.agendaNew?.(date, this.view.slotStart(slot));
          else if (course) this.onAddSlot(this.view.shownSlot(day).day, slot);
        }).catch(() => undefined);
      return;
    }
    // On a make-up day the new course belongs to the weekday being made up.
    if (course) this.onAddSlot(this.view.shownSlot(day).day, slot);
  }

  private startsSession(slot: number): boolean {
    return slot <= 1 || scheduleSession(this.view.slotStart(slot - 1)) !== scheduleSession(this.view.slotStart(slot));
  }

  // A custom course may carry its own clock times; they win over the bell schedule.
  private blockStart(block: PlacedCourseBlock): string {
    const custom = (block.course.customStartTime ?? '').trim();
    return scheduleClockMinutes(custom) >= 0 ? custom : (this.view.slotStart(block.startSlot) || '—');
  }

  private blockEnd(block: PlacedCourseBlock): string {
    const custom = (block.course.customEndTime ?? '').trim();
    return scheduleClockMinutes(custom) >= 0 ? custom : (this.view.slotEnd(block.endSlot) || '—');
  }

  private dayStatus(day: number): ScheduleDayStatus {
    // The share picture is drawn still: nothing has passed, nothing is on now.
    if (this.view.picture) return { now: -1, completedBefore: -1 };
    const date = this.view.shownRawDate(day);
    const today = scheduleTodayDate(Date.now());
    const isToday = !!date && date === today;
    return { now: isToday && this.store.showNowIndicator ? this.store.nowMinutes : -1,
      completedBefore: !date ? -1 : date < today ? 24 * 60 : isToday ? this.store.nowMinutes : -1 };
  }

  private blockPhase(block: PlacedCourseBlock, day: number): string {
    return scheduleCoursePhase(this.dayStatus(day), this.blockStart(block), this.blockEnd(block));
  }

  private tileStatus(block: PlacedCourseBlock, day: number): string {
    if (block.whole.cancelled) return '已停课';
    return scheduleCourseStatusLabel(this.dayStatus(day), this.blockStart(block), this.blockEnd(block));
  }

  private tileCurrent(block: PlacedCourseBlock, day: number): boolean {
    return !block.offWeek && !block.whole.cancelled && this.blockPhase(block, day) === 'current';
  }

  private blockRemaining(block: PlacedCourseBlock): number {
    return Math.max(1, scheduleClockMinutes(this.blockEnd(block)) - this.store.nowMinutes);
  }

  private blockProgress(block: PlacedCourseBlock): number {
    const start = scheduleClockMinutes(this.blockStart(block));
    const end = scheduleClockMinutes(this.blockEnd(block));
    return end > start ? Math.min(1, Math.max(0, (this.store.nowMinutes - start) / (end - start))) : 0;
  }

  private phaseBlocks(phase: string): PlacedCourseBlock[] {
    return this.placed(this.view.selectedDay).filter((block: PlacedCourseBlock) => this.blockPhase(block, this.view.selectedDay) === phase);
  }

  private boardRemaining(): string {
    const remaining = this.phaseBlocks('current').length + this.phaseBlocks('upcoming').length;
    return remaining > 0 ? `今天还有 ${remaining} 门课` : '今天的课上完了';
  }

  // The trailing edge of a board row: a countdown for the next course, and 已结束 for a finished
  // course in the plain timetable. Every other row leaves it empty; the times already lead.
  private boardNote(block: PlacedCourseBlock, isNext: boolean): string {
    if (block.whole.cancelled) return '已停课';
    if (this.blockPhase(block, this.view.selectedDay) === 'completed') return '已结束';
    const start = scheduleClockMinutes(this.blockStart(block));
    const now = this.dayStatus(this.view.selectedDay).now;
    if (isNext && now >= 0 && start > now) {
      const wait = start - now;
      return wait < 60 ? `${wait} 分钟后` : wait % 60 === 0 ? `${wait / 60} 小时后` : `${Math.floor(wait / 60)} 小时 ${wait % 60} 分后`;
    }
    return '';
  }

  private heroDetail(block: PlacedCourseBlock): string {
    return [scheduleCleanLocation(block.course.location), (block.course.teacher ?? '').trim()]
      .filter((value: string) => !!value).join(' · ');
  }

  private courseDetail(block: PlacedCourseBlock): string {
    const location = scheduleCleanLocation(block.course.location);
    return [location ? '@' + location : '', (block.course.teacher ?? '').trim()].filter((value: string) => !!value).join(' · ');
  }

  private timelineGroups(): TimelineGroup[] {
    const groups: TimelineGroup[] = [];
    this.placed(this.view.selectedDay).forEach((block: PlacedCourseBlock) => {
      const last = groups.length ? groups[groups.length - 1] : undefined;
      if (last && last.courses[0].startSlot === block.startSlot) last.courses.push(block);
      else groups.push({ courses: [block], phase: 'none', minutes: 0 });
    });
    const status = this.dayStatus(this.view.selectedDay);
    const ranges: number[][] = groups.map((group: TimelineGroup): number[] => {
      let end = -1;
      group.courses.forEach((block: PlacedCourseBlock) => { end = Math.max(end, scheduleClockMinutes(this.blockEnd(block))); });
      return [scheduleClockMinutes(this.blockStart(group.courses[0])), end];
    });
    if (status.now < 0) {
      // A past day: everything is finished, without a "now" to count from.
      groups.forEach((group: TimelineGroup, index: number) => {
        if (status.completedBefore >= 0 && ranges[index][1] >= 0 && ranges[index][1] <= status.completedBefore) group.phase = 'past';
      });
      return groups;
    }
    const inClass = ranges.some((range: number[]) => range[0] >= 0 && range[0] <= status.now && status.now <= range[1]);
    let foundNext = false;
    groups.forEach((group: TimelineGroup, index: number) => {
      const range = ranges[index];
      if (range[0] < 0 || range[1] < 0) return;
      if (status.now > range[1]) { group.phase = 'past'; return; }
      if (status.now >= range[0]) { group.phase = 'current'; group.minutes = range[1] - status.now; return; }
      if (!inClass && !foundNext) { foundNext = true; group.phase = 'next'; group.minutes = range[0] - status.now; }
    });
    return groups;
  }

  private timelineHeight(group: TimelineGroup): number {
    return group.courses.length * this.cardHeight() + (group.courses.length - 1) * 10;
  }

  private timelineStatus(group: TimelineGroup): string {
    if (group.phase === 'current') return `还剩 ${Math.max(1, group.minutes)} 分`;
    if (group.phase !== 'next') return '';
    return group.minutes < 60 ? `${Math.max(1, group.minutes)} 分钟后` : `约 ${Math.round(group.minutes / 60)} 小时后`;
  }

  private groupEnd(group: TimelineGroup): string {
    let latest = group.courses[0];
    group.courses.forEach((block: PlacedCourseBlock) => { if (block.endSlot > latest.endSlot) latest = block; });
    return this.blockEnd(latest);
  }

  private groupSlots(group: TimelineGroup): string {
    let end = group.courses[0].endSlot;
    group.courses.forEach((block: PlacedCourseBlock) => { end = Math.max(end, block.endSlot); });
    const start = group.courses[0].startSlot;
    return start === end ? `第 ${start} 节` : `${start}–${end} 节`;
  }

  private daySections(): DaySection[] {
    const sections: DaySection[] = [];
    ['上午', '下午', '晚上', '课程'].forEach((title: string) => {
      const courses = this.placed(this.view.selectedDay).filter((block: PlacedCourseBlock) => scheduleSession(this.blockStart(block)) === title);
      if (courses.length) sections.push({ title, courses });
    });
    return sections;
  }

  private emptyDayNote(): string {
    const adjustment = this.view.shownAdjustment(this.view.selectedDay);
    if (adjustment) return scheduleAdjustmentText(adjustment);
    return this.store.visualStyle === 'classic' ? (this.store.canEdit() ? '可以切换日期，或添加个人课程' : '可以切换日期查看其他课程') : '';
  }

  private adjustmentSpoken(day: number): string {
    const adjustment = this.view.shownAdjustment(day);
    return adjustment ? (adjustment.kind === 'off' ? '，休息' : '，补班') : '';
  }

  private timeRangeSuffix(block: PlacedCourseBlock): string {
    const start = this.blockStart(block);
    const end = this.blockEnd(block);
    return start !== '—' && end !== '—' ? ` · ${start}-${end}` : '';
  }

  private courseAccessibility(block: PlacedCourseBlock, day: number): string {
    return (block.owner === 'ta' ? 'TA 的课，' : '') + DAYS[day - 1] + '，' + block.course.name + '，第' + block.startSlot + '至'
      + block.endSlot + '节，' + scheduleCleanLocation(block.course.location);
  }

  // "高等数学，教室 A101，第 1–2 节，08:00 至 09:40，已结束"
  private spokenLabel(block: PlacedCourseBlock, day: number): string {
    const location = scheduleCleanLocation(block.course.location);
    return [block.course.name, location ? '教室 ' + location : '', scheduleSlotText(block.startSlot, block.endSlot),
      `${this.blockStart(block)} 至 ${this.blockEnd(block)}`, this.tileStatus(block, day)]
      .filter((value: string) => !!value).join('，');
  }

  // A course that does not run this week and a cancelled meeting are drawn faded.
  private tileOpacity(block: PlacedCourseBlock): number {
    return block.whole.cancelled ? 0.55 : block.offWeek ? 0.5 : 1;
  }

  // ---- Geometry ----

  private metrics(): ScheduleGridMetrics {
    // The classic week's 全天 row (and the gap under it) comes out of the height the periods share.
    const allDay = this.allDayHeight();
    return scheduleGridMetrics(this.pageWidth, this.contentHeight - (allDay > 0 ? allDay + 4 : 0), this.view.slotCount(), this.store.rowScale());
  }
  // A week's row of all-day items and to-dos without a time, under the dates; 0 without any.
  private allDayHeight(): number {
    return this.remember<number>('allDay', () => this.measureAllDay());
  }

  private measureAllDay(): number {
    if (this.view.viewMode !== 'week' || !this.shownAgenda().length) return 0;
    return agendaAllDayHeight(this.shownAgenda(), this.columns().map((day: number) => this.view.shownRawDate(day)));
  }
  // The styled week's dates and 全天 row together, above its first period.
  private styledHead(): number { return STYLED_HEADER + this.allDayHeight(); }
  private weekStride(): number { return this.metrics().weekRow + this.metrics().gap; }
  private dayStride(): number { return this.metrics().dayRow + this.metrics().dayGap; }
  private bodyWidth(): number { return Math.max(0, Math.min(this.pageWidth, 720) - 2 * this.metrics().inset); }
  private dayCount(): number { return Math.max(1, this.columns().length); }
  private weekColumn(): number {
    return Math.max(12, (this.bodyWidth() - this.metrics().axis - this.dayCount() * this.metrics().gap) / this.dayCount());
  }
  private dayColumn(): number { return Math.max(12, this.bodyWidth() - this.metrics().dayAxis - this.metrics().dayGap); }

  // The table's rules run along the panel edge, so it takes no padding.
  private panelPad(): number { return this.store.visualStyle === 'table' ? 0 : this.store.visualStyle === 'paper' ? 5 : 6; }
  private styledAxis(): number { return this.pageWidth <= 390 ? 38 : 42; }
  private styledStride(): number { return this.styledRow() + STYLED_SLOT_GAP; }
  private styledRow(): number {
    const count = Math.max(1, this.view.slotCount());
    // A whole day fits above the tab bar on a phone, as in the classic grid.
    return Math.max(34, (this.contentHeight - this.styledHead() - 2 * this.panelPad() - (count - 1) * STYLED_SLOT_GAP - 18) / count)
      * this.store.rowScale();
  }
  private cardHeight(): number { return this.pageWidth <= 390 ? 96 : 108; }
  private tableRow(): number { return Math.max(58, this.cardHeight() * 0.6); }
  private cellRow(dayRow: boolean): number { return dayRow ? Math.max(48, this.cardHeight() * 0.52) : this.styledRow(); }
  private columnHeight(dayRow: boolean): number {
    const count = Math.max(1, this.view.slotCount());
    return count * this.cellRow(dayRow) + (count - 1) * STYLED_SLOT_GAP;
  }
  private columnWidth(dayRow: boolean): number {
    if (dayRow) return Math.max(24, this.bodyWidth() - 56);
    return Math.max(24, (this.bodyWidth() - 2 * this.panelPad() - this.styledAxis()
      - this.dayCount() * scheduleStyleColumnGap(this.store.visualStyle)) / this.dayCount());
  }
  private columnNowY(day: number, dayRow: boolean): number {
    return this.view.shownIsToday(day) ? this.nowY(this.cellRow(dayRow), STYLED_SLOT_GAP) : -1;
  }

  // Grid tiles are the cell itself; table tiles sit just inside the rules; the rest keep 1 vp all round.
  private tileInset(block: PlacedCourseBlock): number {
    return this.store.visualStyle === 'table' ? 0.5 : this.store.visualStyle === 'grid' && block.lanes === 1 ? 0 : 1;
  }
  private tileWidth(block: PlacedCourseBlock, dayRow: boolean): number {
    return Math.max(12, this.columnWidth(dayRow) / block.lanes - this.tileInset(block) * 2);
  }
  private tileHeight(block: PlacedCourseBlock, dayRow: boolean): number {
    // Table rules sit at the top of each period, so a tile reaches across the row gap to the next one.
    const reach = this.store.visualStyle === 'table' && block.endSlot < this.view.slotCount() ? STYLED_SLOT_GAP : 0;
    return Math.max(34, (block.endSlot - block.startSlot + 1) * this.cellRow(dayRow)
      + (block.endSlot - block.startSlot) * STYLED_SLOT_GAP + reach - this.tileInset(block) * 2);
  }
  private tileShort(block: PlacedCourseBlock, dayRow: boolean): boolean { return this.tileHeight(block, dayRow) < 64; }
  private tileSmall(block: PlacedCourseBlock, dayRow: boolean): boolean {
    return !dayRow && (this.tileShort(block, dayRow) || this.columnWidth(dayRow) / block.lanes < 70);
  }
  // A one-period tile on a phone: the tightest padding, so the classroom still shows below the name.
  private tileTiny(block: PlacedCourseBlock, dayRow: boolean): boolean { return !dayRow && this.tileHeight(block, dayRow) < 46; }
  // Three characters of a course name fit on one line of a week tile on a 360 vp phone.
  private tileNameSize(block: PlacedCourseBlock, dayRow: boolean): number {
    if (dayRow) return 15;
    if (!this.tileSmall(block, dayRow)) return 13;
    const inner = this.tileWidth(block, dayRow) - this.tileStripe() - 6;
    return Math.max(9, Math.min(11, Math.floor(inner / 3 * 2) / 2));
  }
  private tileDetailSize(block: PlacedCourseBlock, dayRow: boolean): number {
    return dayRow ? 12 : this.tileSmall(block, dayRow) ? Math.min(9, this.tileNameSize(block, dayRow) - 1) : 11;
  }
  // The count of 日程 at a card's foot, and what the partner does then, both stay clear of the text.
  private tileFoot(block: PlacedCourseBlock, day: number, styled: boolean): number {
    return (this.tileNoted(block) ? COUPLE_NOTE_SPACE : 0) + (this.badgeEntries(block, day, styled).length ? AGENDA_BADGE : 0);
  }
  // The lines of a week tile's name: the paddings, gaps and rows are those of styledTile.
  private tileNameLines(block: PlacedCourseBlock, day: number): number {
    const small = this.tileSmall(block, false);
    const tiny = this.tileTiny(block, false);
    const short = this.tileShort(block, false);
    const compact = this.tileCompact(false);
    const space = tiny ? 0 : compact ? 1 : small ? 2 : 4;
    const side = small || this.tileTight(block, false) ? 3 : 7;
    const detail = this.tileFont(this.tileDetailSize(block, false), false);
    const place = scheduleCleanLocation(block.course.location);
    let used = (tiny ? 1 : compact ? 2 : short ? 3 : 6) * 2 + this.tileFoot(block, day, true);
    if (this.tileTag(block)) used += 11 + space;
    if (scheduleStyleLayout(this.store.visualStyle).course === 'departure' && !tiny) {
      used += (small || this.tileTight(block, false) ? 13 : 18) + space;
    }
    if (place) {
      const width = this.tileWidth(block, false) - this.tileStripe() - side * 2;
      used += schedulePlaceLines('@' + place, detail, width, short ? 1 : 2) * scheduleCardLine(detail) + space;
    }
    if (this.store.showTeacher && (block.course.teacher ?? '').trim() && !short) used += scheduleCardLine(detail) + space;
    return scheduleNameLines(this.tileHeight(block, false), used, this.tileFont(this.tileNameSize(block, false), false));
  }
  // The same for a card of the classic week.
  private classicNameLines(block: PlacedCourseBlock, day: number): number {
    const single = block.endSlot === block.startSlot;
    const tight = single || this.store.compactLayout;
    const space = tight ? 1 : 2;
    const detail = this.fs(this.metrics().locationSize);
    const place = scheduleCleanLocation(block.course.location);
    // The border is drawn inside the card.
    const border = this.store.palette === 'color-glass' ? 1 : 1.5;
    let used = (tight ? 1 : 3) * 2 + border * 2 + this.tileFoot(block, day, false);
    if (this.tileTag(block)) used += 11 + space;
    if (place) {
      const width = this.weekColumn() / block.lanes - 2 - 2 - border * 2;
      used += schedulePlaceLines('@' + place, detail, width, single ? 1 : 2) * scheduleCardLine(detail) + space;
    }
    if (this.store.showTeacher && (block.course.teacher ?? '').trim() && !single) used += scheduleCardLine(detail) + space;
    return scheduleNameLines((block.endSlot - block.startSlot + 1) * this.weekStride() - this.metrics().gap - 2, used,
      this.fs(this.metrics().nameSize));
  }
  private tileCentered(dayRow: boolean): boolean { return scheduleStyleLayout(this.store.visualStyle).centered && !dayRow; }
  // The course-colour bar on the leading edge; the text clears it by the same amount.
  // The board's start time in a person's bordered card of the merged week grid: the full-size time
  // was cut off at the card's edge («08:0»), so it is set small, without the colour mark, on a narrow margin.
  private tileTight(block: PlacedCourseBlock, dayRow: boolean): boolean {
    return !dayRow && this.store.visualStyle === 'board' && !!this.coupleTintOf(block);
  }

  private tileStripe(): number {
    const course = scheduleStyleLayout(this.store.visualStyle).course;
    return course === 'stripe' ? 3 : course === 'ink' ? 2 : 0;
  }

  // ---- Colours ----

  // The couple timetable colours by person, in every style, instead of the style's own course colour.
  private coupleTintOf(block: PlacedCourseBlock): CoupleTint | undefined {
    return block.owner && !block.offWeek && this.couple.showing() ? this.couple.tint(block.owner, this.store.dark) : undefined;
  }
  private tileTag(block: PlacedCourseBlock): string {
    if (block.whole.cancelled) return '已停课';
    if (block.course.occurrenceFrom && !block.offWeek) return '调';
    return block.offWeek ? '非本周' : block.owner === 'ta' && block.endSlot > block.startSlot && block.lanes === 1 ? 'TA' : '';
  }
  private tileAccent(block: PlacedCourseBlock): string {
    return this.coupleTintOf(block)?.border ?? scheduleCourseAccent(scheduleStyleCourseColor(block.course.name, this.store.palette), this.store.dark);
  }
  private tileBorderWidth(block: PlacedCourseBlock, day: number): number {
    const width = scheduleStyleLayout(this.store.visualStyle).borderWidth;
    if (this.coupleTintOf(block)) return this.tileCurrent(block, day) ? 2 : Math.max(1, width);
    return width > 0 ? (this.tileCurrent(block, day) ? 2 : width) : 0;
  }
  private cardText(block: PlacedCourseBlock): string { return this.coupleTintOf(block)?.text ?? this.toneText(block.course.name); }
  private cardTop(block: PlacedCourseBlock): string { return this.coupleTintOf(block)?.fill ?? this.toneFill(block.course.name); }
  private cardBottom(block: PlacedCourseBlock): string { return this.coupleTintOf(block)?.fill ?? this.toneBottom(block.course.name); }
  private cardBorder(block: PlacedCourseBlock): string { return this.coupleTintOf(block)?.border ?? this.toneBorder(block.course.name); }

  private tileInverse(block: PlacedCourseBlock, day: number): boolean {
    // Three or more side by side leave two characters a line: no inverted "now" tile there.
    return this.store.visualStyle === 'board' && this.tileCurrent(block, day) && !this.coupleTintOf(block) && block.lanes < 3;
  }
  private tileInk(block: PlacedCourseBlock, day: number): string {
    if (this.coupleTintOf(block)) return this.coupleTintOf(block)?.text ?? this.ink();
    if (this.tileInverse(block, day)) return this.canvasOrWhite();
    return this.store.visualStyle === 'paper' || this.store.visualStyle === 'board' ? this.ink() : this.courseAccent(block.course.name);
  }
  private tileBackground(block: PlacedCourseBlock, day: number): string {
    if (this.coupleTintOf(block)) return this.coupleTintOf(block)?.fill ?? '#00000000';
    if (this.tileInverse(block, day)) return this.ink();
    const course = scheduleStyleLayout(this.store.visualStyle).course;
    const color = scheduleStyleCourseColor(block.course.name, this.store.palette);
    if (course === 'card' || course === 'stripe') return scheduleCourseFill(color, this.store.dark, !!this.store.backgroundPath);
    // Paper keeps its ink text; the course colour is only a faint wash.
    if (course === 'ink') return scheduleCourseFill(color, this.store.dark, !!this.store.backgroundPath, 0.7);
    return '#00000000';
  }
  private columnBackground(day: number): string {
    if (this.store.visualStyle === 'minimal' && this.view.shownIsToday(day)) return scheduleThemeTint(this.store.palette, this.store.dark ? 0.15 : 0.08);
    if (this.store.visualStyle === 'paper' && this.view.shownIsToday(day)) return scheduleAlpha(this.styleAccent(), this.store.dark ? 0.10 : 0.07);
    // A weekend column is greyed in the table; one worked as a make-up day stays plain.
    if (this.store.visualStyle === 'table' && day >= 6 && this.view.shownAdjustment(day)?.kind !== 'swap') return scheduleAlpha(this.ink(), 0.035);
    return '#00000000';
  }
  private ink(): string { return scheduleStyleInk(this.store.visualStyle, this.store.dark); }
  // A 日程 item on the grid takes the style's typeface, corners and ink, as its classes do; the dashed
  // outline tells it from a class.
  private agendaInk(): string {
    return this.store.visualStyle === 'paper' || this.store.visualStyle === 'board' ? this.ink() : this.themeText();
  }
  private agendaRadius(): number { return Math.min(scheduleStyleLayout(this.store.visualStyle).cornerRadius, 6); }
  private agendaFill(): string {
    // The board's classes have no fill, and paper's only a faint wash.
    const course = scheduleStyleLayout(this.store.visualStyle).course;
    if (course === 'departure') return '#00000000';
    if (course === 'ink') return scheduleThemeTint(this.store.palette, this.store.dark ? 0.16 : 0.09);
    return scheduleThemeTint(this.store.palette, this.store.dark ? 0.32 : 0.18);
  }
  private themeText(): string { return scheduleThemeText(this.store.palette, this.store.dark); }
  private styleAccent(): string { return scheduleStyleAccent(this.store.visualStyle, this.store.dark, this.themeText()); }
  private restAccent(): string { return this.styleAccent(); }
  private restUnit(value: number): number { return value * 184 / 116; }
  // Path commands are in px: the drawing's grid units are scaled to vp and then to px.
  private restPath(commands: Array<Array<string | number>>): string {
    const scale = this.getUIContext().vp2px(184 / 116);
    return commands.map((command: Array<string | number>) => {
      return command.map((part: string | number) => typeof part === 'number' ? String(Math.round(part * scale * 10) / 10) : part).join(' ');
    }).join(' ');
  }
  private canvasOrWhite(): string { return scheduleStyleCanvas(this.store.visualStyle, this.store.dark) || '#FFFFFF'; }
  private canvasOrPage(): string { return this.store.dark ? '#15181C' : '#F8FBFF'; }
  private courseAccent(name: string): string {
    return scheduleCourseAccent(scheduleStyleCourseColor(name, this.store.palette), this.store.dark);
  }
  private panelColor(): string {
    const canvas = scheduleStyleCanvas(this.store.visualStyle, this.store.dark);
    if (canvas && !this.store.backgroundPath) return canvas;
    return scheduleStylePanelSurface(!!this.store.backgroundPath, this.store.dark, this.store.shownOpacity());
  }

  private monthLabel(): string {
    const date = this.view.shownRawDate(this.columns()[0] ?? 1);
    return date.length >= 10 ? `${Number(date.substring(5, 7))}月` : '节次';
  }
  private dayOfMonth(day: number): string {
    const date = this.view.shownRawDate(day);
    return date.length >= 10 ? String(Number(date.substring(8, 10))) : '–';
  }
  private dateLabel(day: number): string {
    // The column's own date: the leading Sunday is the day before that Monday.
    const raw = this.view.shownRawDate(day);
    const date = raw.length >= 10 ? raw.substring(5) : raw;
    return date ? date.replace('-', '.') : '—';
  }
  private textColor(): string { return scheduleText(this.store.dark); }
  private secondaryColor(): string { return scheduleSecondaryText(this.store.dark); }
  private surfaceColor(): string { return scheduleSurface(this.store.dark, !!this.store.backgroundPath); }
  private cellColor(): string { return scheduleCell(this.store.dark); }
  private todayCellColor(): string { return this.store.dark ? scheduleCell(this.store.dark, true) : '#7AE8F6F3'; }
  private accentColor(): string { return scheduleAccent(this.store.palette, this.store.dark); }
  private toneBorder(name: string): string { return scheduleCardTone(name, this.store.palette, this.store.dark).border; }
  private toneText(name: string): string { return scheduleCardTone(name, this.store.palette, this.store.dark).text; }
  private toneAccent(name: string): string { return this.toneText(name); }
  private toneFill(name: string): string { return scheduleCardTone(name, this.store.palette, this.store.dark).top; }
  private toneBottom(name: string): string { return scheduleCardTone(name, this.store.palette, this.store.dark).bottom; }
  @Builder
  private loadingCard() {
    Column({ space: 14 }) {
      LoadingProgress()
        .width(34)
        .height(34)
        .color($r('app.color.app_accent'))
      Text('正在加载课表')
        .fontSize(17)
        .fontWeight(FontWeight.Medium)
        .fontColor(this.textColor())
      Text(this.store.bridgeReady ? '正在从教务服务读取最新安排' : '正在恢复登录状态与课表服务')
        .fontSize(13)
        .fontColor(this.secondaryColor())
        .textAlign(TextAlign.Center)
    }
    .width('100%')
    .constraintSize({ minHeight: 260 })
    .justifyContent(FlexAlign.Center)
    .padding(24)
    .backgroundColor(this.surfaceColor())
    .borderRadius(16)
  }

  @Builder
  private stateCard(title: string, message: string, action: string, callback: () => void) {
    Column({ space: 12 }) {
      Text(title)
        .fontSize(17)
        .fontWeight(FontWeight.Medium)
        .fontColor(this.textColor())
      Text(message)
        .fontSize(13)
        .fontColor(this.secondaryColor())
        .textAlign(TextAlign.Center)
      if (action) {
        Button(action)
          .type(ButtonType.Capsule)
          .height(44)
          .fontSize(13)
          .fontColor('#FFFFFF')
          .backgroundColor('#166F63')
          .onClick(() => callback())
      }
    }
    .width('100%')
    .constraintSize({ minHeight: 220 })
    .justifyContent(FlexAlign.Center)
    .padding(24)
    .backgroundColor(this.surfaceColor())
    .borderRadius(16)
  }

}
