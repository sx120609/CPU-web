import { CourseLiveViewModel } from './CourseLiveViewModel';
import { LIVE_VIEW_LEADS, liveClock } from './CourseLiveViewTimeline';

// 「上课实况窗」面板：开关、提前量和接下来的一节课。
@Component
export struct CourseLiveViewPanel {
  @ObjectLink model: CourseLiveViewModel;
  // Huawei's 调测设备管理 lists a phone by its push token: a long press on the title copies it.
  onCopyToken: (token: string) => void = () => undefined;

  build() {
    Scroll() {
      Column({ space: 18 }) {
        Text('上课实况窗').fontSize(20).fontWeight(FontWeight.Bold).fontColor($r('app.color.app_text_primary')).width('100%')
          .padding({ right: 44 }).id('live-view-title')
          .gesture(LongPressGesture({ duration: 800 }).onAction(() => {
            void this.model.pushToken().then((token: string) => this.onCopyToken(token));
          }))
        Column() {
          Row({ space: 12 }) {
            Column({ space: 2 }) {
              Text('显示课程实况窗').fontSize(15).fontColor($r('app.color.app_text_primary')).width('100%')
              Text('锁屏、通知中心和状态栏').fontSize(12).fontColor($r('app.color.app_text_secondary')).width('100%')
            }.layoutWeight(1)
            Toggle({ type: ToggleType.Switch, isOn: this.model.enabled })
              .selectedColor($r('app.color.app_accent')).hitTestBehavior(HitTestMode.None)
          }.width('100%').padding({ left: 14, right: 12, top: 12, bottom: 12 }).id('live-view-switch')
            .accessibilityGroup(true).accessibilityText(`显示课程实况窗，${this.model.enabled ? '已打开' : '已关闭'}`)
            // The row takes the tap: a switch that could not be turned on stays off.
            .onClick(() => { void this.model.setEnabled(!this.model.enabled); })
          Divider().color($r('app.color.app_divider')).margin({ left: 14 })
          Row({ space: 12 }) {
            Text('提前多久显示').fontSize(15).fontColor($r('app.color.app_text_primary')).layoutWeight(1)
            Row({ space: 2 }) {
              ForEach(LIVE_VIEW_LEADS, (lead: number) => {
                Text(`${lead} 分钟`).fontSize(13).width(72).height(32).textAlign(TextAlign.Center).borderRadius(8)
                  .fontColor(this.model.lead === lead ? $r('app.color.app_text_primary') : $r('app.color.app_text_secondary'))
                  .backgroundColor(this.model.lead === lead ? $r('app.color.app_surface') : Color.Transparent)
                  .id(`live-view-lead-${lead}`).accessibilitySelected(this.model.lead === lead)
                  .onClick(() => { void this.model.setLead(lead); })
              }, (lead: number) => String(lead))
            }.padding(2).borderRadius(10).backgroundColor($r('app.color.app_divider'))
          }.width('100%').padding({ left: 14, right: 12, top: 10, bottom: 10 })
        }.width('100%').borderRadius(16).backgroundColor($r('app.color.app_control')).clip(true)
        if (this.model.message) {
          Text(this.model.message).fontSize(13).fontColor('#B42318').width('100%').id('live-view-message')
        }
        if (this.model.preview) {
          Column({ space: 4 }) {
            Text(this.model.previewLabel).fontSize(12).fontColor($r('app.color.app_accent')).width('100%')
            Text(this.model.preview.name).fontSize(16).fontWeight(FontWeight.Bold).fontColor($r('app.color.app_text_primary'))
              .width('100%').maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis })
            Text(`${this.model.preview.location || '地点待定'} · ${liveClock(this.model.preview.startAt)}–${liveClock(this.model.preview.endAt)}`)
              .fontSize(13).fontColor($r('app.color.app_text_secondary')).width('100%')
          }.width('100%').padding(14).borderRadius(16).backgroundColor($r('app.color.app_control')).alignItems(HorizontalAlign.Start)
            .id('live-view-preview')
        }
        Text('快上课时显示时间、地点和老师，上课后显示进度，课间换成下一节，下课后自动收起。放假、调休、停课和调课都已算进去。')
          .fontSize(12).fontColor($r('app.color.app_text_tertiary')).width('100%')
        Text((this.model.enabled ? this.model.remote : this.model.cloud)
          ? '接下来两周的课程名称、地点、老师和时间会加密存到服务器，经华为推送发到这台手机；关掉或退出登录就删除。课程信息会出现在锁屏上。'
          : '由 App 自己更新：快上课时打开一次 App 才会显示，App 被关掉后不再更新。课程信息会出现在锁屏上。')
          .fontSize(12).fontColor($r('app.color.app_text_tertiary')).width('100%').id('live-view-note')
      }.padding({ left: 20, right: 20, top: 24, bottom: 40 }).width('100%')
    }.width('100%').height('100%').scrollBar(BarState.Off).align(Alignment.Top).backgroundColor($r('app.color.app_surface'))
  }
}
