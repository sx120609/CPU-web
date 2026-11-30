import { liveViewManager } from '@kit.LiveViewKit';
import { wantAgent } from '@kit.AbilityKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { pushService } from '@kit.PushKit';
import { CourseLiveViewPlatform, LiveViewCard } from './CourseLiveViewModel';
import { LIVE_VIEW_KEEP_SECONDS, LiveText, liveClock } from './CourseLiveViewTimeline';

// 课程提醒场景，华为 2026 年 11 月开放。要 AGC 的实况窗权益，没有时系统回 1003500005。
export const COURSE_LIVE_VIEW_EVENT: string = 'SCHEDULE';
export const COURSE_LIVE_VIEW_COLOR: string = '#FF0F8F7F';
const ICON: string = 'course_live_view.png';
const TRACK_COLOR: string = '#19000000';

function richText(text: LiveText): liveViewManager.RichText[] {
  const content: liveViewManager.RichText[] = [];
  if (text.emphasis) content.push({ text: text.emphasis, textColor: COURSE_LIVE_VIEW_COLOR });
  if (text.detail) content.push({ text: text.detail });
  return content;
}

export function courseLiveViewPayload(card: LiveViewCard): liveViewManager.LiveView {
  const frame = card.frame;
  const progress: liveViewManager.ProgressLayout = {
    layoutType: liveViewManager.LayoutType.LAYOUT_TYPE_PROGRESS, progress: frame.progress,
    color: COURSE_LIVE_VIEW_COLOR, backgroundColor: TRACK_COLOR,
    indicatorType: liveViewManager.IndicatorType.INDICATOR_TYPE_UNDISPLAYED,
    lineType: liveViewManager.LineType.LINE_TYPE_NORMAL_SOLID_LINE, nodeIcons: [ICON, ICON]
  };
  const times: liveViewManager.FlightLayout = {
    layoutType: liveViewManager.LayoutType.LAYOUT_TYPE_FLIGHT,
    firstTitle: liveClock(frame.course.startAt), firstContent: '上课',
    lastTitle: liveClock(frame.course.endAt), lastContent: '下课', spaceIcon: ICON
  };
  const timer: liveViewManager.TimerCapsule = {
    type: liveViewManager.CapsuleType.CAPSULE_TYPE_TIMER, status: 1, icon: ICON, backgroundColor: COURSE_LIVE_VIEW_COLOR,
    time: card.remaining, isCountdown: true, isPaused: false, content: card.text.capsuleContent
  };
  const label: liveViewManager.TextCapsule = {
    type: liveViewManager.CapsuleType.CAPSULE_TYPE_TEXT, status: 1, icon: ICON, backgroundColor: COURSE_LIVE_VIEW_COLOR,
    title: card.text.capsuleTitle, content: card.text.capsuleContent
  };
  const inClass = frame.phase === 'inClass';
  return {
    id: card.id, event: COURSE_LIVE_VIEW_EVENT, sequence: card.sequence, isMute: !card.alert,
    liveViewData: {
      primary: { title: card.text.title, content: richText(card.text), keepTime: LIVE_VIEW_KEEP_SECONDS, layoutData: inClass ? progress : times },
      capsule: inClass ? timer : label
    }
  };
}

function failure(error: Object): Error {
  const code = (error as BusinessError).code;
  return new Error(String(code ?? Number((error as Error).message)));
}

export class CourseLiveViewService implements CourseLiveViewPlatform {
  private pushToken: string = '';

  async enabled(): Promise<boolean> {
    try { return await liveViewManager.isLiveViewEnabled(); } catch (error) { throw failure(error as Object); }
  }

  async token(): Promise<string> {
    if (this.pushToken) return this.pushToken;
    try { this.pushToken = await pushService.getToken(); } catch (_) { this.pushToken = ''; }
    return this.pushToken;
  }

  async start(card: LiveViewCard): Promise<void> {
    try { this.check(await liveViewManager.startLiveView(await this.payload(card))); } catch (error) { throw failure(error as Object); }
  }

  async update(card: LiveViewCard): Promise<void> {
    try { this.check(await liveViewManager.updateLiveView(await this.payload(card))); } catch (error) { throw failure(error as Object); }
  }

  async stop(id: number, sequence: number, text: LiveText): Promise<void> {
    try {
      const shown = await liveViewManager.getActiveLiveView(id);
      const known = shown.sequence ?? 0;
      // 4294967295 is the system's "no version".
      shown.sequence = known > 2147483646 ? sequence : Math.max(sequence, known + 1);
      shown.isMute = true;
      shown.liveViewData.primary.title = text.title;
      shown.liveViewData.primary.content = richText(text);
      shown.liveViewData.primary.keepTime = LIVE_VIEW_KEEP_SECONDS;
      this.check(await liveViewManager.stopLiveView(shown));
    } catch (error) { throw failure(error as Object); }
  }

  private async payload(card: LiveViewCard): Promise<liveViewManager.LiveView> {
    const payload = courseLiveViewPayload(card);
    payload.liveViewData.primary.clickAction = await wantAgent.getWantAgent({
      wants: [{ bundleName: 'cn.lizmt.cpuweb', abilityName: 'EntryAbility', uri: 'cpuweb://schedule?source=liveview' }],
      actionType: wantAgent.OperationType.START_ABILITY, requestCode: 1170941,
      actionFlags: [wantAgent.WantAgentFlags.UPDATE_PRESENT_FLAG]
    });
    return payload;
  }

  private check(result: liveViewManager.LiveViewResult): void {
    if (result.resultCode !== 0) throw new Error(String(result.resultCode));
  }
}
