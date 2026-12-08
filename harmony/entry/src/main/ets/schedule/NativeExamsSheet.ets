import { examCountdown, examDaysUntil, examKindText, examPlace, examsOrdered, examTimeOf, NativeExam, NativeExamsModel,
  NativeExamTime } from './NativeExams';

const WEEKDAYS: string[] = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function todayDate(): string { return new Date(Date.now() + 8 * 3600000).toISOString().substring(0, 10); }

/** "1月5日 周二 09:30–11:30", or what 教务 wrote when it holds no date. */
export function examTimeText(exam: NativeExam): string {
  const time: NativeExamTime | null = examTimeOf(exam.examTime);
  if (!time) return exam.examTime || '时间待定';
  const weekday = WEEKDAYS[new Date(`${time.date}T00:00:00Z`).getUTCDay()];
  const clock = !time.start ? '' : !time.end ? ` ${time.start}` : ` ${time.start}–${time.end}`;
  return `${Number(time.date.substring(5, 7))}月${Number(time.date.substring(8, 10))}日 ${weekday}${clock}`;
}

// 考试安排 (iOS NativeExamListView): what is ahead first, with how far off each is; the past ones folded
// under 已结束. A row opens in place to show the seat and the kind of exam; nothing here can be edited.
@Component
export struct NativeExamsSheet {
  @ObjectLink model: NativeExamsModel;
  @State private open: string = '';
  @State private pastOpen: boolean = false;

  build() {
    Column({ space: 12 }) {
      Row() {
        Text('考试安排').fontSize(22).fontWeight(FontWeight.Bold).fontColor($r('app.color.app_text_primary')).layoutWeight(1)
        Text('刷新').fontSize(14).fontWeight(600).fontColor($r('app.color.app_accent')).padding(8).id('exams-refresh')
          .onClick(() => this.model.refresh(true))
      }.width('100%').height(44).padding({ right: 42 })
      Scroll() {
        Column({ space: 12 }) {
          if (this.model.error) {
            Text(this.model.error).fontSize(13).fontColor('#C2410C').width('100%').padding(12).borderRadius(12)
              .backgroundColor($r('app.color.app_control'))
          }
          Text('接下来').fontSize(14).fontWeight(600).fontColor($r('app.color.app_text_secondary')).width('100%').padding({ left: 4 })
          Column() {
            if (!this.ahead().length) {
              Text(this.model.supported || this.model.list.length ? '教务还没有排出接下来的考试' : '正在读取教务的考试安排…')
                .fontSize(14).fontColor($r('app.color.app_text_secondary')).width('100%').padding(14)
            }
            ForEach(this.ahead(), (exam: NativeExam, index: number) => { this.row(exam, index > 0) },
              (exam: NativeExam) => exam.semester + exam.courseName + exam.examTime + exam.location)
          }.width('100%').borderRadius(16).backgroundColor($r('app.color.app_control')).clip(true)
          Text('有日期的考试会画进课表和月历，前一天和开考前 30 分钟提醒。数据来自教务，以教务和学院通知为准。')
            .fontSize(12).fontColor($r('app.color.app_text_tertiary')).width('100%').padding({ left: 4, right: 4 })
          if (this.past().length) {
            Row() {
              Text(`已结束 · ${this.past().length}`).fontSize(14).fontWeight(600).fontColor($r('app.color.app_text_secondary'))
                .layoutWeight(1)
              Text(this.pastOpen ? '收起' : '展开').fontSize(13).fontColor($r('app.color.app_accent'))
            }.width('100%').padding({ left: 4, right: 4, top: 4, bottom: 4 }).id('exams-past')
              .onClick(() => this.pastOpen = !this.pastOpen)
            if (this.pastOpen) {
              Column() {
                ForEach(this.past(), (exam: NativeExam, index: number) => { this.row(exam, index > 0) },
                  (exam: NativeExam) => exam.semester + exam.courseName + exam.examTime + exam.location)
              }.width('100%').borderRadius(16).backgroundColor($r('app.color.app_control')).clip(true).opacity(0.75)
            }
          }
        }.width('100%').padding({ bottom: 16 })
      }.layoutWeight(1).width('100%').scrollBar(BarState.Off).align(Alignment.Top)
    }.width('100%').height('100%').padding({ left: 16, right: 16, top: 24, bottom: 28 })
      .backgroundColor($r('app.color.app_surface'))
  }

  @Builder
  private row(exam: NativeExam, divided: boolean) {
    Column({ space: 8 }) {
      Row({ space: 12 }) {
        Column({ space: 3 }) {
          Text(exam.courseName).fontSize(16).fontWeight(600).fontColor($r('app.color.app_text_primary')).width('100%')
          Text(examTimeText(exam)).fontSize(13).fontColor($r('app.color.app_text_secondary')).width('100%')
          if (examPlace(exam)) {
            Text(examPlace(exam)).fontSize(12).fontColor($r('app.color.app_text_secondary')).width('100%').maxLines(2)
          }
        }.layoutWeight(1)
        if (examTimeOf(exam.examTime)) {
          Text(examCountdown(examTimeOf(exam.examTime)?.date ?? '', todayDate())).fontSize(14).fontWeight(600)
            .fontColor(this.countdownColor(exam))
        }
      }.width('100%').alignItems(VerticalAlign.Top)
      if (this.open === this.examKey(exam)) {
        Column({ space: 6 }) {
          if (exam.seat) this.detail('座位', exam.seat)
          if (examKindText(exam)) this.detail('类型', examKindText(exam))
          if (exam.examTime) this.detail('教务原文', exam.examTime)
          Text('考试安排来自教务，不能在这里修改；有变动时以教务和学院通知为准。').fontSize(11)
            .fontColor($r('app.color.app_text_tertiary')).width('100%')
        }.width('100%').padding({ top: 2 })
      }
    }.width('100%').padding(14)
      .border({ width: { top: divided ? 0.5 : 0 }, color: $r('app.color.app_divider') })
      .accessibilityGroup(true)
      .accessibilityText(`${exam.courseName}，${examTimeText(exam)}，${examPlace(exam)}`)
      .onClick(() => this.open = this.open === this.examKey(exam) ? '' : this.examKey(exam))
  }

  @Builder
  private detail(title: string, value: string) {
    Row({ space: 12 }) {
      Text(title).fontSize(12).fontColor($r('app.color.app_text_secondary')).width(56)
      Text(value).fontSize(13).fontColor($r('app.color.app_text_primary')).layoutWeight(1)
    }.width('100%').alignItems(VerticalAlign.Top)
  }

  private examKey(exam: NativeExam): string { return exam.semester + '|' + exam.courseName + '|' + exam.examTime; }

  private ahead(): NativeExam[] {
    const today = todayDate();
    return examsOrdered(this.model.list, today).filter((exam: NativeExam) => (examTimeOf(exam.examTime)?.date ?? '9') >= today);
  }

  private past(): NativeExam[] {
    const today = todayDate();
    return examsOrdered(this.model.list, today).filter((exam: NativeExam) => (examTimeOf(exam.examTime)?.date ?? '9') < today);
  }

  // Three days or less red, a week orange, later the theme colour; past grey.
  private countdownColor(exam: NativeExam): ResourceColor {
    const days = examDaysUntil(examTimeOf(exam.examTime)?.date ?? '', todayDate());
    if (!Number.isFinite(days) || days < 0) return $r('app.color.app_text_secondary');
    return days <= 3 ? '#DC2626' : days <= 7 ? '#C2410C' : $r('app.color.app_accent');
  }
}
