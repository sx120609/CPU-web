import { NativeScheduleCell, NativeScheduleStore } from './NativeScheduleStore';
import { HiddenCourse, NativeCourseEditorModel } from './NativeCourseEditor';
import { DeletedCourse, deletedCourseDetails, deletedCourses, deletedCourseSlotText } from './ScheduleDeletedCourses';

// 已删除的课程 (iOS 4.22, 更多 → 日历与日程): the academic courses deleted this term, each put back on its
// own with 恢复. It keeps an edit session of its own, apart from the course editor's: the session
// lists the hidden keys, and a restore ends it, so a new one is opened to list the rest.

@Component
export struct NativeDeletedCourses {
  @ObjectLink model: NativeCourseEditorModel;
  @ObjectLink store: NativeScheduleStore;
  // The key being put back; its button turns into a spinner.
  @State private restoring: string = '';
  // Keys put back while this page is open: gone from the list before the session that no longer has them arrives.
  @State private restored: string[] = [];

  aboutToAppear(): void {
    this.model.onSaved = () => {
      if (this.restoring) this.restored = this.restored.concat([this.restoring]);
      this.restoring = '';
      this.model.openSession(this.store);
    };
    this.model.openSession(this.store);
  }

  aboutToDisappear(): void {
    this.model.onSaved = undefined;
    this.model.cancel();
  }

  build() {
    Column() {
      Text('已删除的课程').fontSize(22).fontWeight(FontWeight.Bold).fontColor($r('app.color.app_text_primary')).width('100%')
        .padding({ left: 20, right: 64, top: 24, bottom: 6 })
      Scroll() {
        Column({ space: 10 }) {
          if (this.loading()) {
            Row() { LoadingProgress().width(28).height(28).color($r('app.color.app_text_secondary')) }
              .width('100%').justifyContent(FlexAlign.Center).padding({ top: 40, bottom: 40 })
          } else if (!this.store.result) {
            this.note('课表还没有加载完，请刷新后再试。')
          } else if (this.model.error && !this.model.session) {
            Text(this.model.error).fontSize(14).fontColor('#D92D20').width('100%').padding({ left: 4, right: 4 })
          } else if (!this.courses().length) {
            Column({ space: 6 }) {
              SymbolGlyph($r('sys.symbol.eye_slash')).fontSize(34).fontColor([$r('app.color.app_text_tertiary')]).margin({ bottom: 6 })
              Text('没有删除的课程').fontSize(16).fontWeight(600).fontColor($r('app.color.app_text_primary'))
              Text('删除的教务课程会收在这里，可随时恢复。').fontSize(14).fontColor($r('app.color.app_text_secondary'))
                .textAlign(TextAlign.Center)
            }.width('100%').padding({ top: 48, bottom: 48, left: 20, right: 20 })
          } else {
            Column() {
              ForEach(this.courses(), (course: DeletedCourse, index: number) => {
                Column() {
                  if (index > 0) Divider().color($r('app.color.app_divider')).margin({ left: 14 })
                  this.row(course)
                }.width('100%')
              }, (course: DeletedCourse) => course.key)
            }.width('100%').borderRadius(16).backgroundColor($r('app.color.app_control')).clip(true)
            this.note('恢复后，课程回到原时段；和别的课同时上时，轻点课程可选择优先显示哪门。')
          }
        }.width('100%').padding({ left: 16, right: 16, top: 10, bottom: 40 })
      }.width('100%').layoutWeight(1).scrollBar(BarState.Off).align(Alignment.Top)
    }.width('100%').height('100%').backgroundColor($r('app.color.app_surface'))
  }

  @Builder
  private row(course: DeletedCourse) {
    Row({ space: 12 }) {
      Column({ space: 2 }) {
        Text(course.name).fontSize(16).fontColor($r('app.color.app_text_primary')).width('100%')
        if (deletedCourseSlotText(course)) {
          Text(deletedCourseSlotText(course)).fontSize(12).fontColor($r('app.color.app_text_secondary')).width('100%')
        }
        if (deletedCourseDetails(course)) {
          Text(deletedCourseDetails(course)).fontSize(12).fontColor($r('app.color.app_text_secondary')).width('100%').maxLines(2)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
        }
      }.layoutWeight(1).accessibilityGroup(true)
      Stack() {
        if (this.restoring === course.key) {
          LoadingProgress().width(20).height(20).color($r('app.color.app_accent'))
        } else {
          Row() {
            Text('恢复').fontSize(13).fontWeight(600).fontColor($r('app.color.app_accent'))
          }.height(32).padding({ left: 14, right: 14 }).borderRadius(16).backgroundColor($r('app.color.app_accent_surface'))
            .opacity(this.restoring || this.model.busy ? 0.45 : 1)
        }
      }.height(32).constraintSize({ minWidth: 64 }).align(Alignment.End)
        .id('deleted-restore-' + course.name).accessibilityText('恢复' + course.name)
        .onClick(() => this.restore(course))
    }.width('100%').padding({ left: 14, right: 12, top: 10, bottom: 10 }).alignItems(VerticalAlign.Center)
  }

  @Builder
  private note(text: string) {
    Text(text).fontSize(12).fontColor($r('app.color.app_text_secondary')).width('100%').padding({ left: 4, right: 4 })
  }

  private loading(): boolean {
    return !!this.store.result && !this.model.session && !this.model.error;
  }

  private courses(): DeletedCourse[] {
    const cells: NativeScheduleCell[] = this.store.completeSnapshot()?.data?.cells ?? this.store.result?.cells ?? [];
    return deletedCourses(this.model.hidden.map((item: HiddenCourse) => item.key), cells)
      .filter((course: DeletedCourse) => !this.restored.includes(course.key));
  }

  private restore(course: DeletedCourse): void {
    if (this.restoring || this.model.busy || !this.model.session) return;
    this.restoring = course.key;
    this.model.submit('restoreHidden', course.key);
    this.watchFailure(course.key);
  }

  // A restore that comes back with an error says so and lets the list be tried again.
  private watchFailure(key: string): void {
    setTimeout(() => {
      if (this.restoring !== key) return;
      if (this.model.busy) { this.watchFailure(key); return; }
      if (this.model.error) {
        const message = this.model.error;
        this.restoring = '';
        AlertDialog.show({ title: '未能恢复', message, confirm: { value: '知道了', action: () => this.model.openSession(this.store) } });
      }
    }, 300);
  }
}
