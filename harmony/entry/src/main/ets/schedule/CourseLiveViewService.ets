import { liveViewManager } from '@kit.LiveViewKit';
import { wantAgent } from '@kit.AbilityKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { pushService } from '@kit.PushKit';
import { CourseLiveViewPlatform, LiveViewCard } from './CourseLiveViewModel';
import { LIVE_VIEW_KEEP_SECONDS, LiveText, liveClock } from './CourseLiveViewTimeline';

// 课程提醒场景，华为 2026 年 11 月开放。要 AGC 的实况窗权益，没有时系统回 1003500005。
export const COURSE_LIVE_VIEW_EVENT: string = 'SCHEDULE';
export const COURSE_LIVE_VIEW_COLOR: string = '#FF0F8F7F';
// Drawn in harmony/art/live-view. The server names the same files.
const CAPSULE_ICON: string = 'live_capsule.png';
const DOOR: string = 'live_door.png';
const CUP: string = 'live_cup.png';
const PILL: string = 'live_pill.png';
const NODE_ICONS: string[] = ['live_start.png', 'live_bell.png'];
const TRACK_COLOR: string = '#19000000';
const UNDERLINE_COLOR: string = '#FFF59E0B';

function richText(text: LiveText): liveViewManager.RichText[] {
  const content: liveViewManager.RichText[] = [];
  if (text.emphasis) content.push({ text: text.emphasis, textColor: COURSE_LIVE_VIEW_COLOR });
  if (text.detail) content.push({ text: text.detail });
  return content;
}

function progressLayout(progress: number): liveViewManager.ProgressLayout {
  return {
    layoutType: liveViewManager.LayoutType.LAYOUT_TYPE_PROGRESS, progress,
    color: COURSE_LIVE_VIEW_COLOR, backgroundColor: TRACK_COLOR,
    // The pill travels along the line until the bell.
    indicatorType: progress < 100 ? liveViewManager.IndicatorType.INDICATOR_TYPE_OVERLAY : liveViewManager.IndicatorType.INDICATOR_TYPE_UNDISPLAYED,
    indicatorIcon: PILL,
    lineType: liveViewManager.LineType.LINE_TYPE_THICK_SOLID_LINE, nodeIcons: NODE_ICONS
  };
}

export function courseLiveViewPayload(card: LiveViewCard): liveViewManager.LiveView {
  const frame = card.frame;
  const times: liveViewManager.FlightLayout = {
    layoutType: liveViewManager.LayoutType.LAYOUT_TYPE_FLIGHT,
    firstTitle: liveClock(frame.course.startAt), firstContent: '上课',
    lastTitle: liveClock(frame.course.endAt), lastContent: '下课', spaceIcon: PILL
  };
  const room: liveViewManager.PickupLayout = {
    layoutType: liveViewManager.LayoutType.LAYOUT_TYPE_PICKUP, title: card.text.label, content: card.text.big,
    underlineColor: UNDERLINE_COLOR, descPic: frame.phase === 'break' ? CUP : DOOR
  };
  const timer: liveViewManager.TimerCapsule = {
    type: liveViewManager.CapsuleType.CAPSULE_TYPE_TIMER, status: 1, icon: CAPSULE_ICON, backgroundColor: COURSE_LIVE_VIEW_COLOR,
    time: card.remaining, isCountdown: true, isPaused: false, content: card.text.capsuleContent
  };
  const label: liveViewManager.TextCapsule = {
    type: liveViewManager.CapsuleType.CAPSULE_TYPE_TEXT, status: 1, icon: CAPSULE_ICON, backgroundColor: COURSE_LIVE_VIEW_COLOR,
    title: card.text.capsuleTitle, content: card.text.capsuleContent
  };
  const inClass = frame.phase === 'inClass';
  return {
    id: card.id, event: COURSE_LIVE_VIEW_EVENT, sequence: card.sequence, isMute: !card.alert,
    liveViewData: {
      primary: { title: card.text.title, content: richText(card.text), keepTime: LIVE_VIEW_KEEP_SECONDS, 
        layoutData: inClass ? progressLayout(frame.progress) : card.text.big ? room : times },
      // A countdown to the class or to its end, unless there is something to say.
      capsule: card.text.capsuleTitle && !inClass ? label : timer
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

  async stop(id: number, sequence: number, text: LiveText, finished: boolean): Promise<void> {
    try {
      const shown = await liveViewManager.getActiveLiveView(id);
      const known = shown.sequence ?? 0;
      // 4294967295 is the system's "no version".
      shown.sequence = known > 2147483646 ? sequence : Math.max(sequence, known + 1);
      shown.isMute = true;
      shown.liveViewData.primary.title = text.title;
      shown.liveViewData.primary.content = richText(text);
      shown.liveViewData.primary.layoutData = progressLayout(100);
      // Over: it stays in the notification panel for a while. Cut short: it goes at once.
      shown.liveViewData.primary.keepTime = finished ? LIVE_VIEW_KEEP_SECONDS : 0;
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
