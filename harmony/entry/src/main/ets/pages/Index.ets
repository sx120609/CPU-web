import util from '@ohos.util';


import { NativeTabBar } from '../common/NativeTabBar';
import { NATIVE_TAB_BAR_HEIGHT, nativeNavigationBottomInset, nativeNavigationClearance } from '../common/NativeNavigationLayout';
import BuildProfile from 'BuildProfile';
import ConfigurationConstant from '@ohos.app.ability.ConfigurationConstant';
import preferences from '@ohos.data.preferences';
import deviceInfo from '@ohos.deviceInfo';
import window from '@ohos.window';
import fs from '@ohos.file.fs';
import { systemShare } from '@kit.ShareKit';
import { scheduleCalendar, scheduleSemesterCalendar } from '../schedule/ScheduleExport';
import { SCHEDULE_STYLES, normalizeScheduleStyle, scheduleStyleSubtitle, scheduleStyleTitle } from '../schedule/ScheduleStyle';
import { NativeScheduleSharing, NativeScheduleSharingModel, ShareApiReply, ShareApiRequest } from '../schedule/NativeScheduleSharing';
import { CoupleApiReply, CoupleApiRequest, CoupleWeekLayoutRow, NativeScheduleCouple,
  NativeScheduleCoupleModel } from '../schedule/NativeScheduleCouple';
import { SCHEDULE_GUIDE_VERSION } from '../schedule/ScheduleGuide';
import { NativeOverlayPicker } from '../schedule/NativeOverlayPicker';
import { NativeCommonFree } from '../schedule/NativeCommonFree';
import { NativeBackgroundCrop } from '../schedule/NativeBackgroundCrop';
import { DayShareCardData, dayShareCard, dayShareCardData, shareDayDate } from '../schedule/ScheduleDayShareCard';
import { removeAbandonedShareFiles, shareSnapshotImage } from '../schedule/ScheduleImageShare';
import { WeekShareData, weekShareData, weekShareImage } from '../schedule/ScheduleWeekShareImage';
import { occurrenceDateText } from '../schedule/ScheduleOccurrences';
import display from '@ohos.display';
import { findScheduleOverlap, PlacedCourseBlock, placeScheduleBlocks, scheduleOverlapKey, scheduleOverlapText } from '../schedule/SchedulePlacement';
import { sharedCourseCount, SharedSchedule, SharePublishBody, sharedScheduleSnapshot, sharePublishBody } from '../schedule/ScheduleSharing';
import { dormPagePath } from '../schedule/ScheduleDorm';
import { DormReply, DormRequest, NativeDormModel, NativeDormSheet } from '../schedule/NativeDormSheet';
import { PendingToggle, readCardBackground, readCardStyleChoice, saveCardBackground, saveCardStyleChoice,
  takePendingAgendaToggles } from '../common/ScheduleCardExtras';
import { agendaImageDataUrl } from '../schedule/NativeAgendaImage';
import { schedulePalette, scheduleCustomColor, scheduleCustomPaletteKey } from '../schedule/ScheduleVisuals';
import common from '@ohos.app.ability.common';
import webview from '@ohos.web.webview';
import promptAction from '@ohos.promptAction';
import photoAccessHelper from '@ohos.file.photoAccessHelper';
import picker from '@ohos.file.picker';
import abilityAccessCtrl, { Permissions } from '@ohos.abilityAccessCtrl';
import { APP_ORIGIN, APP_URL, USER_AGENT_SUFFIX, VERSION_CODE, VERSION_NAME, isAppOrigin, isHttpUrl, isInternalUrl, pageOwnsNavigation } from '../common/AppConfig';
import { NATIVE_STARTUP_POLICY } from '../common/NativeStartupPolicy';
import {
  HarmonyBridge,
  HarmonyJavaScriptProxy,
  NativePreviewImage,
  setActiveHarmonyBridge
} from '../common/HarmonyBridge';
import { restoreNativeScheduleCache } from '../schedule/NativeScheduleCache';
import { NativeWebHeader, NativeWebHeaderState, webPageColor } from '../common/NativeWebHeader';
import { NativeLoginGate, NativeLoginResponse, emptyNativeLoginResponse, parseNativeLoginResponse } from '../common/NativeLoginGate';
import { NativeSchedulePage } from '../schedule/NativeSchedulePage';
import { NativeCourseBlock, NativeScheduleCell, NativeScheduleRequest, NativeScheduleSemester, NativeScheduleSnapshot, NativeScheduleStore,
  SCHEDULE_ROW_HEIGHT_MAX, SCHEDULE_ROW_HEIGHT_MIN, SCHEDULE_ROW_HEIGHT_STEP, scheduleNormalizedRowHeight,
  scheduleNormalizedTextSize } from '../schedule/NativeScheduleStore';
import { CourseEditorRequest, NativeCourseEditor, NativeCourseEditorModel } from '../schedule/NativeCourseEditor';
import { NativeDeletedCourses } from '../schedule/NativeDeletedCourses';
import { NativeAgendaModel } from '../schedule/NativeAgenda';
import { NativeExamsModel } from '../schedule/NativeExams';
import { NativeExamsSheet } from '../schedule/NativeExamsSheet';
import { NativeAgendaEditor, NativeAgendaEditorModel } from '../schedule/NativeAgendaEditor';
import { syncAgendaReminders, syncClassAlarms } from '../schedule/NativeAgendaReminders';
import { ALARM_MORNING_FREE_DEFAULT, ALARM_MORNING_FREE_TIMES, ALARM_MORNING_LEADS, ALARM_NAP_FREE_DEFAULT, ALARM_NAP_FREE_TIMES,
  ALARM_NAP_LEADS, alarmClockText, alarmMeetings, alarmRingsOn, alarmSegmentText, planClassAlarms } from '../schedule/ScheduleClassAlarms';
import { scheduleTodayDate } from '../schedule/ScheduleStyle';
import { NativeAgendaItem, NativeAgendaPickEntry, NativeOccurrenceChange, NativeOccurrenceRequest, nativeScheduleStoreOf,
  ScheduleAdjustmentRow, scheduleAdjustmentRows } from '../schedule/NativeScheduleStore';
import { setNativeScheduleHostCallbacks, clearNativeScheduleHostCallbacks } from '../schedule/NativeScheduleHost';
import { ScheduleCardView } from '../schedulewidget/ScheduleCardView';
import { ScheduleWidgetBinding, initialScheduleWidgetBinding, readScheduleWidgetPreview, saveScheduleWidgetTheme, refreshAllScheduleForms, clearScheduleWidgetAccount, readScheduleWidgetSettings, saveLocalScheduleSnapshot,
  readScheduleWidgetDisplayOptions, saveScheduleWidgetDisplayOptions } from '../common/ScheduleWidgetService';
import { ScheduleWidgetDisplayOptions, defaultWidgetDisplayOptions } from '../common/ScheduleWidgetOptions';
import { ScheduleCardSettings } from '../schedule/ScheduleCardSettings';
import { CourseLiveViewModel, LiveViewRequests, LiveViewSaved, readLiveViewSaved } from '../schedule/CourseLiveViewModel';
import { CourseLiveViewService } from '../schedule/CourseLiveViewService';
import { CourseLiveViewPanel } from '../schedule/CourseLiveViewPanel';

// What an /agenda link asks for (web/src/router/index.ts): one item, a new one, or the list.
interface AgendaOpenRequest {
  item?: string;
  date?: string;
  start?: string;
  new?: boolean;
}

interface NativeLoginPending {
  resolve: (response: NativeLoginResponse) => void;
  timeoutId: number;
}

interface NativeWebTaskPending {
  resolve: (payload: string) => void;
  timeoutId: number;
}

interface SchedulePriorityReply {
  priority?: Record<string, number>;
  error?: string;
}

// CPUHarmonyEditor's `occurrence` action (harmony/bridge/editor.ts).
interface OccurrenceBridgeRequest {
  action: string;
  semester: string;
  keys: string[];
  date: string;
  change: NativeOccurrenceChange | null;
}

interface OccurrenceBridgeReply {
  saved?: boolean;
  error?: string;
}

@Entry
@Component
struct Index {
  private compatibilityScript: string = '';
  private navigationRevision: number = 0;
  private pendingWebNavigation: number = 0;
  @State private scheduleMounted: boolean = false;
  @State private nativeScheduleVisible: boolean = false;
  @State private scheduleLayerVisible: boolean = false;
  private scheduleRetireTimer: number = -1;
  @State private requiresLogin: boolean = false;
  private authGateTimer: number = -1;
  private initialShellDecided: boolean = false;
  private appearanceMode: string = 'system';
  private appliedAppearanceMode: string = '';
  private controller: webview.WebviewController = new webview.WebviewController();
  private bridge: HarmonyBridge = new HarmonyBridge();
  private webProxy: HarmonyJavaScriptProxy = new HarmonyJavaScriptProxy();
  private nativeLoginRequestSequence: number = 0;
  private pendingNativeLoginRequests: Map<string, NativeLoginPending> = new Map();
  @State private scheduleStore: NativeScheduleStore = new NativeScheduleStore();
  @State private editorModel: NativeCourseEditorModel = new NativeCourseEditorModel();
  // 日程 come through the site's bridge and are drawn on scheduleStore; see NativeAgenda.ets.
  private agendaModel?: NativeAgendaModel;
  @State private examsModel: NativeExamsModel = new NativeExamsModel();
  @State private examsVisible: boolean = false;
  // 自定义 theme colour (iOS 4.22): the last hue and lightness picked, kept for when 自定义 is chosen again.
  @State private customHue: number = 173;
  @State private customLight: number = 31;
  @State private adjustmentsOpen: boolean = false;
  // 日程 are added, edited and listed in a panel over the timetable.
  @State private agendaEditor: NativeAgendaEditorModel = new NativeAgendaEditorModel();
  @State private scheduleStyleVisible: boolean = false;
  // 叠加到我的课表.
  @State private overlayPickerVisible: boolean = false;
  // 找共同空闲.
  @State private commonFreeVisible: boolean = false;
  // 已删除的课程, with an edit session of its own.
  @State private deletedVisible: boolean = false;
  @State private deletedEditor: NativeCourseEditorModel = new NativeCourseEditorModel();
  // 调整范围 of the light or dark background ('' while closed).
  @State private cropTarget: string = '';
  // A desktop shortcut that asked for something (today | agenda | free), handled once the page is up.
  @StorageProp('scheduleShortcut') @Watch('runShortcut') private shortcut: string = '';
  // 网页上的“在 App 中打开”带来的站内路径（cpuweb://open?path=…），登录确认后打开。
  @StorageProp('appLinkPath') @Watch('openAppLink') private appLinkPath: string = '';
  // 卡片风格 (follow | classic | table | paper | board) and the photo behind the desktop cards.
  @State private cardStyleChoice: string = 'follow';
  @State private cardBackground: string = '';
  @State private cardVeil: number = 0.55;
  @State private cardOptions: ScheduleWidgetDisplayOptions = defaultWidgetDisplayOptions();
  // 宿舍课表, a native sheet over the timetable.
  @State private dormModel: NativeDormModel = new NativeDormModel();
  // 分享课表图片: the day card and the week, drawn off screen.
  private shareCard: DayShareCardData = { brand: '', title: '', subtitle: '', items: [], emptyText: '' };
  private weekShare?: WeekShareData;
  @State private sharingModel: NativeScheduleSharingModel = new NativeScheduleSharingModel();
  @State private coupleModel: NativeScheduleCoupleModel = new NativeScheduleCoupleModel();
  // 共享课表是别人的课表，不叠情侣课表：给它一个始终未绑定的。
  @State private noCouple: NativeScheduleCoupleModel = new NativeScheduleCoupleModel();
  private coupleSyncTimer: number = -1;
  // 课表所属的账号，交给宿舍课表页时让网页核对（换账号后旧课表不能传进新账号的宿舍）。
  private dormAccount: string = '';
  // 同一时段排了两门课的提示：已经提醒过的那几处。
  private overlapSeen: string[] = [];
  private overlapLoaded: boolean = false;
  // 别人共享的课表：只读，开在自己的 store 上，盖住整个页面。
  @State private sharedStore: NativeScheduleStore = new NativeScheduleStore();
  @State private sharedVisible: boolean = false;
  private sharedFromSheet: boolean = false;
  private webTaskSequence: number = 0;
  private pendingWebTasks: Map<string, NativeWebTaskPending> = new Map();
  private priorityRequestKey: string = '';
  @StorageLink('launchUrl') private launchUrl: string = APP_URL;
  @StorageLink('nativeTab') private selectedTab: number = 2;
  @StorageProp('systemTopInsetPx') private systemTopInsetPx: number = 0;
  @StorageProp('systemBottomInsetPx') @Watch('updateWebNavigationClearance') private systemBottomInsetPx: number = 0;
  @State private loading: boolean = true;
  @State private startupFinished: boolean = false;
  private startupTimer: number = -1;
  @State private failed: boolean = false;
  @State private webOverlayVisible: boolean = false;
  // The page shown has its own navigation (药苑之声): no native top bar or tab bar over it.
  @State private pageOwnsChrome: boolean = false;
  @State private webHeader: NativeWebHeaderState = new NativeWebHeaderState();
  @State private widgetPanelVisible: boolean = false;
  @State private courseLiveView: CourseLiveViewModel = new CourseLiveViewModel();
  private courseLiveViewTimer: number = -1;
  private courseLiveViewSignOut: number = -1;
  @StorageProp('appForeground') @Watch('courseLiveViewForegroundChanged') private appForeground: boolean = true;
  @State private widgetPreview: ScheduleWidgetBinding = initialScheduleWidgetBinding(2, 'schedule_upcoming');
  @State private lockPreview: ScheduleWidgetBinding = initialScheduleWidgetBinding(2, 'schedule_upcoming');
  @State private widgetFormName: string = 'schedule_upcoming';
  @State private widgetDimension: number = 2;
  private widgetPreviewRevision: number = 0;
  @State private widgetTheme: string = 'color-glass';
  @State private widgetConfigured: boolean = false;
  @State private widgetSettingsLoaded: boolean = false;
  @State private widgetAutoSetupAttempted: boolean = false;
  @State private savePanelVisible: boolean = false;
  @State private saveBusy: boolean = false;
  @State private pendingImageDataUrl: string = '';
  @State private pendingImageFileName: string = '';
  @State private imagePreviewVisible: boolean = false;
  @State private previewImages: NativePreviewImage[] = [];
  @State private previewIndex: number = 0;
  @State private previewScale: number = 1;
  @State private previewOffsetX: number = 0;
  @State private previewOffsetY: number = 0;
  @State private previewSaveBusy: boolean = false;
  private previewBaseScale: number = 1;
  private previewBaseOffsetX: number = 0;
  private previewBaseOffsetY: number = 0;

  aboutToAppear(): void {
    // The desktop cards' style and photo, for the 课表卡片 panel.
    void this.loadCardOptions();
    // A shortcut that launched the app: run it once the shell has settled.
    setTimeout(() => this.runShortcut(), 2500);
    this.scheduleMounted = this.selectedTab === 2;
    this.nativeScheduleVisible = false;
    this.scheduleLayerVisible = false;
    webview.WebviewController.setWebDebuggingAccess(BuildProfile.DEBUG);
    const contextForResources = AppStorage.get<common.UIAbilityContext>('abilityContext');
    if (contextForResources) {
      this.compatibilityScript = new util.TextDecoder('utf-8').decodeWithStream(
        contextForResources.resourceManager.getRawFileContentSync('NativeWebCompatibility.js'));
    }
    setActiveHarmonyBridge(this.bridge);
    const context = AppStorage.get<common.UIAbilityContext>('abilityContext');
    if (context) {
      this.bridge.attachContext(context);
      void preferences.getPreferences(context, { name: 'native_appearance' }).then(async (prefs) => {
        this.appearanceMode = String(await prefs.get('mode', 'system'));
        this.applyAppearance(this.appearanceMode, false);
      });
    }
    this.bridge.setSaveRequestHandler((dataUrl: string, fileName: string) => {
      this.pendingImageDataUrl = dataUrl;
      this.pendingImageFileName = fileName;
      this.saveBusy = false;
      this.savePanelVisible = true;
    });
    this.bridge.setPreviewRequestHandler((images: NativePreviewImage[], index: number) => {
      this.openImagePreview(images, index);
    });
    this.bridge.setWebCacheClearer(() => this.controller.removeCache(true));
    this.bridge.setWidgetConfigurationHandler((configured: boolean) => {
      this.widgetConfigured = configured;
      if (this.widgetPanelVisible) void this.loadWidgetPreview();
    });
    if (context) {
      void readScheduleWidgetSettings(context).then((settings) => {
        this.widgetConfigured = settings.configured;
        this.widgetTheme = settings.theme;
        this.widgetSettingsLoaded = true;
        if (this.scheduleStore.result && !this.widgetConfigured && !this.widgetAutoSetupAttempted) {
          this.widgetAutoSetupAttempted = true;
          this.configureScheduleWidget();
        }
      }).catch(() => {
        this.widgetSettingsLoaded = true;
      });
    }
    this.scheduleStore.attach(
      (request: NativeScheduleRequest) => this.requestSchedule(request),
      () => {
        if (this.scheduleStore.result && this.widgetSettingsLoaded && !this.widgetConfigured && !this.widgetAutoSetupAttempted) {
          this.widgetAutoSetupAttempted = true;
          this.configureScheduleWidget();
        }
        this.refreshSchedulePriorities();
        this.queueCoupleSync();
        this.checkScheduleOverlap();
      }
    );
    if (context) {
      // 卡片只读 App 写在本地的课表：每拿到一份快照就按日期展开写下，退出登录时删掉。
      this.attachCourseLiveView(context);
      this.scheduleStore.attachSnapshotListener((snapshot?: NativeScheduleSnapshot) => {
        this.courseLiveView.acceptSnapshot(snapshot, (cells: NativeScheduleCell[], day: number, week: number) =>
          this.scheduleStore.blocksInWeek(cells, day, week), this.viewingCurrentSemester());
        void saveLocalScheduleSnapshot(context, snapshot, (cells: NativeScheduleCell[], day: number, week: number) => {
          return this.scheduleStore.blocksInWeek(cells, day, week);
        }).catch(() => undefined);
      });
      restoreNativeScheduleCache(context, this.scheduleStore);
      this.restoreSharedSchedules(context);
      removeAbandonedShareFiles(context);
      // 冷启动先摆出本机缓存的课表，不等网页加载完、确认登录；网页随后回答未登录时照常换成登录页。
      if (this.selectedTab === 2 && this.scheduleStore.result) {
        this.scheduleMounted = true;
        this.nativeScheduleVisible = true;
        this.scheduleLayerVisible = true;
      }
    }
    this.sharingModel.attach((request: ShareApiRequest) => this.shareApi(request),
      (raw: string) => this.persistSharedSchedules(raw));
    this.coupleModel.attach((request: CoupleApiRequest) => this.coupleApi(request),
      (key: string, value: string) => this.persistCouple(key, value));
    this.dormModel.attach((request: DormRequest) => this.dormApi(request), (mark: string) => this.persistCouple('dorm', mark));
    // 对方的课表会在自己开着课表时更新。
    setInterval(() => { if (this.selectedTab === 2 && this.scheduleStore.result) void this.coupleModel.refresh(); }, 5 * 60 * 1000);
    this.editorModel.attach((id: string, payload: CourseEditorRequest) => this.runEditor(this.editorModel, id, payload),
      () => this.scheduleStore.load(true),
      (semester: string, priority: Record<string, number>) => this.scheduleStore.setPriorities(semester, priority));
    this.deletedEditor.idPrefix = 'deleted';
    this.deletedEditor.attach((id: string, payload: CourseEditorRequest) => this.runEditor(this.deletedEditor, id, payload),
      () => this.scheduleStore.load(true),
      (semester: string, priority: Record<string, number>) => this.scheduleStore.setPriorities(semester, priority));
    // 这次停课 / 调整这一次 / 恢复原安排, saved with the schedule edits through the page.
    this.scheduleStore.occurrenceSaver = async (request: NativeOccurrenceRequest): Promise<string> => {
      const raw = await this.runWebTask(`typeof window.CPUHarmonyEditor === 'function'
        ? window.CPUHarmonyEditor(${this.scriptLiteral({ action: 'occurrence', semester: request.semester, keys: request.keys,
          date: request.date, change: request.change ?? null } as OccurrenceBridgeRequest)}) : null`);
      try {
        const reply = JSON.parse(raw || 'null') as OccurrenceBridgeReply | null;
        if (reply?.saved) return '';
        return reply?.error || '没能保存，请检查网络后再试';
      } catch (_) {
        return '没能保存，请检查网络后再试';
      }
    };
    this.attachAgenda(context);
    this.attachExams(context);
    if (context) {
      void preferences.getPreferences(context, { name: 'native_schedule_style' }).then(async (prefs) => {
        this.scheduleStore.palette = String(await prefs.get('palette', 'color-glass'));
        this.scheduleStore.backgroundPath = String(await prefs.get('background', ''));
        this.scheduleStore.backgroundDarkPath = String(await prefs.get('backgroundDark', ''));
        this.scheduleStore.backgroundCrop = String(await prefs.get('crop', ''));
        this.scheduleStore.backgroundDarkCrop = String(await prefs.get('cropDark', ''));
        this.scheduleStore.backgroundOpacity = Number(await prefs.get('opacity', 0.18));
        this.scheduleStore.backgroundDarkOpacity = Number(await prefs.get('opacityDark', -1));
        this.customHue = Number(await prefs.get('customHue', 173));
        this.customLight = Number(await prefs.get('customLight', 31));
        // 打开课表时先看: a chosen view opens on every launch; the default ('') keeps the one left last time,
        // so nobody's timetable changes view on the update.
        const opening = String(await prefs.get('defaultView', ''));
        this.scheduleStore.defaultView = ['day', 'week', 'month'].includes(opening) ? opening : '';
        if (this.scheduleStore.defaultView) this.scheduleStore.setViewMode(this.scheduleStore.defaultView);
        // 2026-11 起推广「简约」：存着的「经典」（原来的默认）一次性换成简约；之后再选经典就保留，其他风格不动。
        let storedStyle = String(await prefs.get('style', 'minimal'));
        if (!Boolean(await prefs.get('minimalPromoted', false))) {
          if (storedStyle === 'classic') {
            storedStyle = 'minimal';
            await prefs.put('style', storedStyle);
          }
          await prefs.put('minimalPromoted', true);
          await prefs.flush();
        }
        this.scheduleStore.visualStyle = normalizeScheduleStyle(storedStyle);
        // 周六、周日两个开关都从原来的「显示周末」起步。
        const weekend = Boolean(await prefs.get('weekend', true));
        this.scheduleStore.showSaturday = Boolean(await prefs.get('saturday', weekend));
        this.scheduleStore.showSunday = Boolean(await prefs.get('sunday', weekend));
        this.scheduleStore.sundayFirst = Boolean(await prefs.get('sundayFirst', false));
        this.scheduleStore.rowHeight = scheduleNormalizedRowHeight(Number(await prefs.get('rowHeight', 100)));
        this.scheduleStore.textSize = scheduleNormalizedTextSize(String(await prefs.get('textSize', 'standard')));
        this.scheduleStore.compactLayout = Boolean(await prefs.get('compact', false));
        this.scheduleStore.showTeacher = Boolean(await prefs.get('teacher', false));
        this.scheduleStore.showOffWeek = Boolean(await prefs.get('offWeek', false));
        this.scheduleStore.showSlotTime = Boolean(await prefs.get('slotTime', true));
        this.scheduleStore.showBackToWeek = Boolean(await prefs.get('backToWeek', true));
        this.scheduleStore.showNowIndicator = Boolean(await prefs.get('now', true));
        this.scheduleStore.restorePriorities(String(await prefs.get('priorities', '')));
        this.coupleModel.restore(String(await prefs.get('coupleVisible', '1')) !== '0', String(await prefs.get('coupleSync', '')),
          String(await prefs.get('coupleWeekLayout', 'split')), String(await prefs.get('coupleStripHint', '')) === '1');
        // 「课表怎么用」每台设备自动弹一次；读到这个值之前（-1）不弹。
        this.scheduleStore.guideSeen = Math.max(0, Number(await prefs.get('guideSeen', 0)) || 0);
        this.restoreOverlay(String(await prefs.get('overlayCode', '')));
        this.dormModel.restore(String(await prefs.get('dormSync', '')));
        this.scheduleStore.alarmMorning = Number(await prefs.get('alarmMorning', 0)) || 0;
        this.scheduleStore.alarmNap = Number(await prefs.get('alarmNap', 0)) || 0;
        // 「没课」 rings for whoever turns an alarm on from now; an alarm already on keeps ringing on class days only.
        if (!(await prefs.has('alarmMorningFree'))) {
          await prefs.put('alarmMorningFree', this.scheduleStore.alarmMorning ? -1 : ALARM_MORNING_FREE_DEFAULT);
          await prefs.put('alarmNapFree', this.scheduleStore.alarmNap ? -1 : ALARM_NAP_FREE_DEFAULT);
          await prefs.flush();
        }
        this.scheduleStore.alarmMorningFree = Number(await prefs.get('alarmMorningFree', -1));
        this.scheduleStore.alarmNapFree = Number(await prefs.get('alarmNapFree', -1));
        this.scheduleStore.alarmHolidays = Boolean(await prefs.get('alarmHolidays', true));
        try { this.overlapSeen = JSON.parse(String(await prefs.get('overlapSeen', '[]'))) as string[]; } catch (_) { this.overlapSeen = []; }
        this.overlapLoaded = true;
        this.checkScheduleOverlap();
        this.scheduleStore.attachPriorityPersistence((raw: string) => {
          void prefs.put('priorities', raw).then(() => prefs.flush()).catch(() => undefined);
        });
      }).catch(() => undefined);
    }
    setNativeScheduleHostCallbacks({
      onReady: () => {
        this.scheduleStore.markBridgeReady();
        this.agendaModel?.refresh(true);
        this.examsModel.refresh(true);
        // Ticks made on the 日程 card while the app was closed go to the site now.
        if (context) {
          void takePendingAgendaToggles(context).then((pending: PendingToggle[]) => {
            pending.forEach((entry: PendingToggle) => this.agendaModel?.toggle(entry.id, entry.date, entry.done));
          });
        }
      },
      onAuthChanged: (scope: string) => {
        if (scope.trim()) this.resolveAuthenticated(false);
        else if (this.webHeader.contentReady && !this.webHeader.authenticated) this.scheduleLoginGate();
        // 日程跟着账号走：登录后重新读，退出后网页回答未登录时清掉。
        this.agendaModel?.refresh(true);
        // 考试也跟着账号走：没登录时网页回答未登录，本机那份随之清空。
        this.examsModel.refresh(true);
        this.courseLiveViewScope(scope);
        // 共享课表按账号分开存；换了身份（本科/研究生）还是同一个账号。
        this.sharingModel.adopt(scope.split(':')[0]);
        // Another account has another library: a timetable laid over from the old one goes.
        if (this.coupleModel.overlayCode) this.restoreOverlay(this.coupleModel.overlayCode);
        this.coupleModel.adopt(scope.split(':')[0]);
        this.dormModel.adopt(scope.split(':')[0]);
        this.dormAccount = scope.split(':')[0];
        if (!this.scheduleStore.handleAuthChanged(scope)) return;
        this.priorityRequestKey = '';
        this.closeSharedSchedule(false);
        this.sharingModel.close();
        this.editorModel.cancel();
        this.widgetPreviewRevision += 1;
        this.widgetPreview = initialScheduleWidgetBinding(this.widgetDimension, this.widgetFormName);
        this.lockPreview = initialScheduleWidgetBinding(2, 'schedule_upcoming');
        this.widgetPanelVisible = false;
        this.widgetAutoSetupAttempted = false;
        this.widgetConfigured = false;
        this.widgetSettingsLoaded = false;
        if (context) {
          void clearScheduleWidgetAccount(context).finally(() => {
            this.widgetSettingsLoaded = true;
            if (this.scheduleStore.result && !this.widgetAutoSetupAttempted) {
              this.widgetAutoSetupAttempted = true;
              this.configureScheduleWidget();
            }
          });
        }
      },
      onNavigate: (path: string) => this.handleNativeNavigation(path),
      onNavigationReady: (revision: number) => this.finishWebNavigation(revision),
      onWebOverlayChanged: (visible: boolean) => this.webOverlayVisible = visible,
      onHeaderChanged: (payload: string) => {
        try {
           this.webHeader = JSON.parse(payload) as NativeWebHeaderState;
           this.setPageOwnsChrome(pageOwnsNavigation(this.webHeader.path));
           if (this.webHeader.contentReady) this.finishStartup();
           if (this.webHeader.authenticated) this.resolveAuthenticated(false);
           else if (this.webHeader.contentReady) this.scheduleLoginGate();
           if (this.initialShellDecided && !this.nativeScheduleVisible && !this.pendingWebNavigation && !this.requiresLogin) {
             const rootIndex = ['/home', '/jwxt', '/schedule', '/services', '/profile'].indexOf(this.webHeader.path);
             if (rootIndex >= 0 && rootIndex !== 2) this.selectedTab = rootIndex;
          }
        } catch (_) {}
      },
      onResult: (id: string, payload: string) => this.scheduleStore.acceptResult(id, payload),
      onPrefetched: (payload: string) => this.scheduleStore.acceptPrefetched(payload),
      onWidgetSetupFailed: (message: string) => {
        this.widgetConfigured = false;
        promptAction.showToast({ message: message || '卡片配置失败' });
      },
      onAppearanceChanged: (mode: string) => this.applyAppearance(mode, false),
      onEditorResult: (id: string, payload: string) => {
        this.editorModel.accept(id, payload);
        this.deletedEditor.accept(id, payload);
      },
      onAgendaResult: (id: string, payload: string) => this.agendaModel?.accept(id, payload),
      onAgendaChanged: () => this.agendaModel?.refresh(true),
      onOpenAgenda: (request: string) => this.openAgendaRequest(request),
      onExamsResult: (id: string, payload: string) => this.examsModel.accept(id, payload),
      onNativeLoginResult: (id: string, payload: string) => this.acceptNativeLoginResult(id, payload),
      onWebTaskResult: (id: string, payload: string) => this.acceptWebTaskResult(id, payload)
    });
  }

  private bridgeMethods(): string[] {
    return [
      'getVersionCode',
      'getVersionName',
      'supportsScheduleWidget',
      'supportsInAppApkDownload',
      'supportsNativeUpdatePrompt',
      'copyText',
      'openExternalUrl',
      'downloadAndInstallApk',
      'getStorageUsage',
      'clearStorage',
      'previewImages',
      'saveImage',
      'saveImageUrl',
      'installScheduleWidget',
      'setScheduleWidgetTheme',
      'ready',
      'authChanged',
      'navigate',
      'navigationReady',
      'headerChanged',
      'scheduleResult',
      'nativeLoginResult',
      'webTaskResult',
      'schedulePrefetched',
      'scheduleWeekPrefetched',
      'widgetSetupFailed',
      'appearanceChanged',
      'webOverlayChanged',
      'editorResult',
      'agendaResult',
      'agendaChanged',
      'openAgenda',
      'examsResult'
    ];
  }

  private shouldOpenExternal(url: string): boolean {
    if (!url) return true;
    if (isHttpUrl(url)) {
      return !isAppOrigin(url);
    }
    return url.startsWith('tel:') || url.startsWith('mailto:') || url.startsWith('sms:');
  }

  private chooseFiles(event?: OnShowFileSelectorEvent): boolean {
    if (!event) return false;
    let mimeTypes: string[] = [];
    try {
      mimeTypes = event.fileSelector.getMimeTypes();
    } catch (_) {
      mimeTypes = [];
    }
    const accepted = [...mimeTypes, ...event.fileSelector.getAcceptType()]
      .flatMap((value: string) => value.split(/[,;\s]+/))
      .map((value: string) => value.trim().toLowerCase())
      .filter((value: string) => value.length > 0);
    const imageExtension = /\.(apng|avif|bmp|dng|gif|heic|heif|ico|jfif|jpe|jpeg|jpg|png|raw|svg|tif|tiff|webp)$/;
    const nonImageExtension = /\.(7z|apk|csv|doc|docx|epub|gz|json|md|mov|mp3|mp4|pdf|ppt|pptx|rar|tar|txt|wav|xls|xlsx|xml|zip)$/;
    const hasImageType = accepted.some((value: string) => value.startsWith('image/') || imageExtension.test(value));
    const hasNonImageType = accepted.some((value: string) => {
      if (value === '*' || value === '*/*') return false;
      if (value.startsWith('image/') || imageExtension.test(value)) return false;
      return value.includes('/') || nonImageExtension.test(value);
    });
    const imageOnly = hasImageType && !hasNonImageType;
    if (!imageOnly) {
      const context = AppStorage.get<common.UIAbilityContext>('abilityContext');
      if (!context) return false;
      const documentPicker = new picker.DocumentViewPicker(context);
      const options = new picker.DocumentSelectOptions();
      options.maxSelectNumber = event.fileSelector.getMode() === FileSelectorMode.FileOpenMultipleMode ? 20 : 1;
      documentPicker.select(options)
        .then((uris: string[]) => event.result.handleFileList(uris))
        .catch(() => event.result.handleFileList([]));
      return true;
    }

    const photoPicker = new photoAccessHelper.PhotoViewPicker();
    const options = new photoAccessHelper.PhotoSelectOptions();
    options.MIMEType = photoAccessHelper.PhotoViewMIMETypes.IMAGE_TYPE;
    options.maxSelectNumber = event.fileSelector.getMode() === FileSelectorMode.FileOpenMultipleMode ? 20 : 1;
    options.isPhotoTakingSupported = true;
    photoPicker.select(options)
      .then((result: photoAccessHelper.PhotoSelectResult) => {
        event.result.handleFileList(result.photoUris);
      })
      .catch(() => {
        event.result.handleFileList([]);
      });
    return true;
  }

  private async handleWebPermission(event: OnPermissionRequestEvent): Promise<void> {
    const origin = event.request.getOrigin();
    if (!isAppOrigin(origin)) {
      event.request.deny();
      return;
    }
    const resources = event.request.getAccessibleResource();
    const permissions: Permissions[] = [];
    if (resources.includes('TYPE_VIDEO_CAPTURE')) permissions.push('ohos.permission.CAMERA');
    if (resources.includes('TYPE_AUDIO_CAPTURE')) permissions.push('ohos.permission.MICROPHONE');
    if (permissions.length === 0) {
      event.request.grant(resources);
      return;
    }
    const context = AppStorage.get<common.UIAbilityContext>('abilityContext');
    if (!context) {
      event.request.deny();
      return;
    }
    try {
      const result = await abilityAccessCtrl.createAtManager().requestPermissionsFromUser(context, permissions);
      if (result.authResults.every((value: number) => value === 0)) event.request.grant(resources);
      else event.request.deny();
    } catch (_) {
      event.request.deny();
    }
  }

  private applyHarmonyUxPolicy(): void {
    const script = `
      (() => {
        document.documentElement.dataset.cpuPlatform = 'harmony';
        document.documentElement.dataset.cpuHarmonyNative = '1';
        const styleId = 'cpu-harmony-native-shell';
        let style = document.getElementById(styleId);
        if (!style) {
          style = document.createElement('style');
          style.id = styleId;
          document.head.appendChild(style);
        }
        style.textContent = [
          'html[data-cpu-harmony-native] { --cpu-harmony-bottom-clearance: ${this.bottomContentClearance()}px; --cpu-safe-area-inset-top: 0px; height: auto; min-height: 100%; overflow-x: hidden; overflow-y: auto; }',
          'html[data-cpu-harmony-native] body { height: auto; min-height: 100%; overflow-x: hidden; overflow-y: auto; }',
          'html[data-cpu-harmony-native] #app { height: auto; min-height: 100%; overflow: visible; }',
          'html[data-cpu-harmony-native] .layout-root > .mobile-tabbar,',
          'html[data-cpu-harmony-native] .layout-root > .topbar,',
          'html[data-cpu-harmony-native] .layout-root > .footer { display: none !important; }',
          'html[data-cpu-harmony-native] .layout-root { padding-bottom: 0 !important; }',
          'html[data-cpu-harmony-native] #boot-screen { display: none !important; }',
          'html[data-cpu-harmony-native] .layout-root { --layout-mobile-tabbar-reserve: var(--cpu-harmony-bottom-clearance); --liquid-tabbar-reserve: var(--cpu-harmony-bottom-clearance); }',
          'html[data-cpu-harmony-native] .forum-post-fab { bottom: calc(var(--cpu-harmony-bottom-clearance) + 8px) !important; }',
          'html[data-cpu-harmony-native] .layout-root > .main { padding-bottom: var(--cpu-harmony-bottom-clearance) !important; }',
          'html[data-cpu-harmony-native] .page-route-enter-active { transition: opacity 220ms ease-out !important; transform: none !important; filter: none !important; }',
          'html[data-cpu-harmony-native] .page-route-enter-from { opacity: .55 !important; }',
          'html[data-cpu-harmony-native] .page-route-enter-to { opacity: 1 !important; }',
          'html[data-cpu-harmony-native] .page-route-leave-active { display: none !important; }',
          '@media (prefers-reduced-motion: reduce) { html[data-cpu-harmony-native] .page-route-enter-active { transition: none !important; } }'
        ].join('\\n');

        const host = window.CPUHarmony;
        if (host) {
          const bridge = window.CPUTimeNative || {};
          bridge.ready = () => host.ready();
          bridge.authChanged = () => {
            let scope = '';
            try {
              const account = sessionStorage.getItem('cpu-auth-cache-scope');
              if (localStorage.getItem('cpu-authenticated') === '1' && account?.startsWith('user-')) {
                scope = account + ':' + (localStorage.getItem('cpu-academic-identity-v1') || 'undergraduate');
              }
            } catch (_) {}
            host.authChanged(scope);
          };
          bridge.navigate = path => host.navigate(String(path || ''));
          bridge.schedulePrefetched = value => host.schedulePrefetched(JSON.stringify(value));
          bridge.scheduleWeekPrefetched = value => host.scheduleWeekPrefetched(JSON.stringify(value));
          bridge.agendaChanged = () => host.agendaChanged();
          bridge.openAgenda = request => host.openAgenda(String(request || ''));
          bridge.loadSchedule = options => window.CPUTimeNativeScheduleFetch?.(
            options?.semester, options?.week, Boolean(options?.force)
          );
          bridge.openWebRoute = path => {
            const app = document.getElementById('app')?.__vue_app__;
            const router = app?.config?.globalProperties?.$router;
            if (router?.push) return router.push(path);
            // A page that is not the site's own app (药苑之声 is a separate one) has no site
            // router: load the route instead. The page load reports the navigation as ready.
            location.assign(path);
            return new Promise(() => undefined);
          };
          window.CPUTimeNative = bridge;
          try { if (sessionStorage.getItem('cpu-auth-cache-scope')?.startsWith('user-')) bridge.authChanged(); } catch (_) {}
          if (!window.__cpuHarmonyAppearanceObserver) {
            const update = () => host.appearanceChanged(document.documentElement.dataset.appearanceMode || 'system');
            window.__cpuHarmonyAppearanceObserver = new MutationObserver(update);
            window.__cpuHarmonyAppearanceObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-appearance-mode', 'data-theme'] });
            update();
          }

          ${this.compatibilityScript}

          // Older deployed Web bundles can install the timetable bridge while
          // omitting the login entry points. Keep the native surface usable by
          // filling only missing functions with the same Pinia auth actions.
          const nativeAuthStore = () => document.getElementById('app')?.__vue_app__?.config?.globalProperties?.$pinia?._s?.get('auth');
          const nativeLoginResult = (auth, ok, error = '') => ({
            ok,
            error: error || String(auth?.ssoError || ''),
            needCaptcha: Boolean(auth?.ssoNeedCaptcha),
            captchaImage: String(auth?.ssoCaptchaImage || ''),
            account: '',
            canAccessAdmin: false
          });
          if (typeof bridge.nativeLoginBegin !== 'function') {
            bridge.nativeLoginBegin = async () => {
              const auth = nativeAuthStore();
              if (!auth || typeof auth.ssoBegin !== 'function') {
                return nativeLoginResult(auth, false, '登录服务尚未就绪，请稍候重试');
              }
              try {
                await auth.ssoBegin({ silent: true });
                return nativeLoginResult(auth, true);
              } catch (error) {
                return nativeLoginResult(auth, false, error?.message || '统一认证暂时不可用，请稍后再试');
              }
            };
          }
          if (typeof bridge.nativeSsoLogin !== 'function') {
            bridge.nativeSsoLogin = async (username, password, captcha, remember) => {
              const auth = nativeAuthStore();
              if (!auth || typeof auth.ssoLogin !== 'function') {
                return nativeLoginResult(auth, false, '登录服务尚未就绪，请稍候重试');
              }
              try {
                const ok = await auth.ssoLogin(String(username || ''), String(password || ''),
                  String(captcha || '') || undefined, Boolean(remember));
                return nativeLoginResult(auth, Boolean(ok));
              } catch (error) {
                return nativeLoginResult(auth, false, error?.message || '登录暂时失败，请稍后再试');
              }
            };
          }
          if (typeof bridge.nativeAccountLogin !== 'function') {
            bridge.nativeAccountLogin = async (username, password) => {
              const auth = nativeAuthStore();
              if (!auth || typeof auth.login !== 'function') {
                return nativeLoginResult(auth, false, '登录服务尚未就绪，请稍候重试');
              }
              try {
                await auth.login(String(username || ''), String(password || ''));
                return nativeLoginResult(auth, true);
              } catch (error) {
                return nativeLoginResult(auth, false, error?.message || '登录暂时失败，请稍后再试');
              }
            };
          }

        }
      })();
    `;
    void this.controller.runJavaScript(script).catch(() => this.scheduleStore.markBridgeUnavailable('课表服务尚未就绪，请重试'));
  }

  private clearAuthGateTimer(): void {
    clearTimeout(this.authGateTimer);
    this.authGateTimer = -1;
  }

  private scheduleLoginGate(): void {
    if (this.requiresLogin || this.webHeader.authenticated) return;
    this.clearAuthGateTimer();
    this.authGateTimer = setTimeout(() => {
      this.authGateTimer = -1;
      if (!this.webHeader.authenticated && this.webHeader.contentReady) this.activateLoginGate();
    }, 800);
  }

  private activateLoginGate(): void {
    this.initialShellDecided = true;
    this.requiresLogin = true;
    this.nativeScheduleVisible = false;
    this.scheduleLayerVisible = false;
    this.pendingWebNavigation = 0;
  }

  private resolveAuthenticated(navigateHome: boolean): void {
    this.clearAuthGateTimer();
    const wasLoginGate = this.requiresLogin;
    this.initialShellDecided = true;
    this.requiresLogin = false;
    if (this.openAppLink()) return;
    if (wasLoginGate && navigateHome) {
      this.selectTab(0, '/home');
      return;
    }
    if (this.selectedTab === 2) {
      this.scheduleMounted = true;
      this.nativeScheduleVisible = true;
      this.scheduleLayerVisible = true;
      this.scheduleStore.load(false);
    }
  }

  private emptyNativeLoginResponse(error: string): NativeLoginResponse {
    return emptyNativeLoginResponse(error);
  }

  private parseNativeLoginResponse(raw: string): NativeLoginResponse {
    return parseNativeLoginResponse(raw);
  }

  private acceptNativeLoginResult(id: string, payload: string): void {
    const pending = this.pendingNativeLoginRequests.get(id);
    if (!pending) return;
    clearTimeout(pending.timeoutId);
    this.pendingNativeLoginRequests.delete(id);
    pending.resolve(this.parseNativeLoginResponse(payload));
  }

  private clearPendingNativeLoginRequests(): void {
    for (const pending of this.pendingNativeLoginRequests.values()) {
      clearTimeout(pending.timeoutId);
      pending.resolve(this.emptyNativeLoginResponse('登录页面已关闭，请重试'));
    }
    this.pendingNativeLoginRequests.clear();
  }

  private runNativeLogin(expression: string, timeoutMs: number = 15000): Promise<NativeLoginResponse> {
    const id = `native-login-${++this.nativeLoginRequestSequence}`;
    const requestId = JSON.stringify(id);
    return new Promise<NativeLoginResponse>((resolve) => {
      const timeoutId = setTimeout(() => {
        this.acceptNativeLoginResult(id, '{"ok":false,"error":"登录服务响应超时，请重试"}');
      }, timeoutMs);
      this.pendingNativeLoginRequests.set(id, { resolve, timeoutId });
      const script = `
        (() => {
          const finish = (value) => {
            let payload = '{}';
            try { payload = JSON.stringify(value || {}); } catch (_) {}
            window.CPUHarmony?.nativeLoginResult?.(${requestId}, payload);
          };
          try {
            Promise.resolve(${expression})
              .then(finish)
              .catch(error => finish({ ok: false, error: error?.message || '登录暂时失败，请稍后再试' }));
          } catch (error) {
            finish({ ok: false, error: error?.message || '登录暂时失败，请稍后再试' });
          }
        })();
      `;
      void this.controller.runJavaScript(script).catch(() => {
        this.acceptNativeLoginResult(id, '{"ok":false,"error":"登录服务尚未就绪，请稍候重试"}');
      });
    });
  }

  private nativeLoginBegin(): Promise<NativeLoginResponse> {
    return this.runNativeLogin(`typeof window.CPUTimeNative?.nativeLoginBegin === 'function'
      ? window.CPUTimeNative.nativeLoginBegin()
      : { ok: false, error: '登录服务尚未就绪，请稍候重试' }`);
  }

  private nativeSsoLogin(username: string, password: string, captcha: string, remember: boolean): Promise<NativeLoginResponse> {
    const user = JSON.stringify(username);
    const secret = JSON.stringify(password);
    const code = JSON.stringify(captcha);
    const keep = remember ? 'true' : 'false';
    return this.runNativeLogin(`typeof window.CPUTimeNative?.nativeSsoLogin === 'function'
      ? window.CPUTimeNative.nativeSsoLogin(${user}, ${secret}, ${code}, ${keep}, { nativeMfa: true })
      : { ok: false, error: '登录服务尚未就绪，请稍候重试' }`).then((response: NativeLoginResponse) => {
      if (response.ok) {
        this.webHeader.authenticated = true;
        this.resolveAuthenticated(true);
      }
      return response;
    });
  }

  /** 多学校：可选学校（网页还是旧版时 schools 为空，登录页不显示学校选择）。 */
  private nativeLoginSchools(): Promise<NativeLoginResponse> {
    return this.runNativeLogin(`typeof window.CPUTimeNative?.nativeLoginSchools === 'function'
      ? window.CPUTimeNative.nativeLoginSchools().then(list => ({ ok: true, school: list.current, schools: list.schools }))
      : { ok: false, schools: [] }`);
  }

  private nativeChooseSchool(schoolId: string): Promise<NativeLoginResponse> {
    const id = JSON.stringify(schoolId);
    return this.runNativeLogin(`typeof window.CPUTimeNative?.nativeChooseSchool === 'function'
      ? window.CPUTimeNative.nativeChooseSchool(${id})
      : { ok: false, error: '登录服务尚未就绪，请稍候重试' }`, 45000);
  }

  /** 查一次扫码状态；服务端最长挂 60 秒。done 时网页已经登录。 */
  private nativeMfaPoll(): Promise<NativeLoginResponse> {
    return this.runNativeLogin(`typeof window.CPUTimeNative?.nativeMfaPoll === 'function'
      ? window.CPUTimeNative.nativeMfaPoll()
      : { ok: false, status: 'failed', error: '验证已过期，请重新登录' }`, 75000).then((response: NativeLoginResponse) => {
      if (response.status === 'done') {
        this.webHeader.authenticated = true;
        this.resolveAuthenticated(true);
      }
      return response;
    });
  }

  private nativeMfaRefresh(): Promise<NativeLoginResponse> {
    return this.runNativeLogin(`typeof window.CPUTimeNative?.nativeMfaRefresh === 'function'
      ? window.CPUTimeNative.nativeMfaRefresh()
      : { ok: false, error: '验证已过期，请重新登录' }`, 30000);
  }

  private nativeMfaCancel(): void {
    void this.runNativeLogin(`typeof window.CPUTimeNative?.nativeMfaCancel === 'function'
      ? window.CPUTimeNative.nativeMfaCancel()
      : { ok: true }`, 8000);
  }

  private nativeAccountLogin(username: string, password: string): Promise<NativeLoginResponse> {
    const user = JSON.stringify(username);
    const secret = JSON.stringify(password);
    return this.runNativeLogin(`typeof window.CPUTimeNative?.nativeAccountLogin === 'function'
      ? window.CPUTimeNative.nativeAccountLogin(${user}, ${secret})
      : { ok: false, error: '登录服务尚未就绪，请稍候重试' }`).then((response: NativeLoginResponse) => {
      if (response.ok) {
        this.webHeader.authenticated = true;
        this.resolveAuthenticated(true);
      }
      return response;
    });
  }

  private acceptWebTaskResult(id: string, payload: string): void {
    const pending = this.pendingWebTasks.get(id);
    if (!pending) return;
    clearTimeout(pending.timeoutId);
    this.pendingWebTasks.delete(id);
    pending.resolve(payload);
  }

  private clearPendingWebTasks(): void {
    for (const pending of this.pendingWebTasks.values()) {
      clearTimeout(pending.timeoutId);
      pending.resolve('');
    }
    this.pendingWebTasks.clear();
  }

  // 在已登录的网页会话里跑一段表达式，结果以 JSON 文本回来；失败或超时回空串。
  private runWebTask(expression: string, timeoutMs: number = 40000): Promise<string> {
    const id = `web-task-${++this.webTaskSequence}`;
    const requestId = JSON.stringify(id);
    return new Promise<string>((resolve) => {
      const timeoutId = setTimeout(() => this.acceptWebTaskResult(id, ''), timeoutMs);
      this.pendingWebTasks.set(id, { resolve, timeoutId });
      const script = `
        (() => {
          const finish = (value) => {
            let payload = '';
            try { payload = JSON.stringify(value === undefined ? null : value); } catch (_) {}
            window.CPUHarmony?.webTaskResult?.(${requestId}, payload);
          };
          try {
            Promise.resolve(${expression}).then(finish).catch(() => finish(null));
          } catch (_) {
            finish(null);
          }
        })();
      `;
      void this.controller.runJavaScript(script).catch(() => this.acceptWebTaskResult(id, ''));
    });
  }

  // JSON 文本直接当作脚本里的字面量用；U+2028/2029 在旧引擎里会断行。
  private scriptLiteral(value: Object): string {
    return JSON.stringify(value).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  }

  private async shareApi(request: ShareApiRequest): Promise<ShareApiReply> {
    const unavailable: ShareApiReply = { ok: false, status: 0, error: '共享课表服务尚未就绪，请稍后重试' };
    const raw = await this.runWebTask(`typeof window.CPUHarmonyShares === 'function'
      ? window.CPUHarmonyShares(${this.scriptLiteral(request)}) : null`);
    try {
      const reply = JSON.parse(raw || 'null') as ShareApiReply | null;
      return reply && typeof reply.ok === 'boolean' ? reply : unavailable;
    } catch (_) {
      return unavailable;
    }
  }

  private async coupleApi(request: CoupleApiRequest): Promise<CoupleApiReply> {
    const unavailable: CoupleApiReply = { ok: false, status: 0, error: '情侣课表服务尚未就绪，请稍后重试' };
    const raw = await this.runWebTask(`typeof window.CPUHarmonyCouple === 'function'
      ? window.CPUHarmonyCouple(${this.scriptLiteral(request)}) : null`);
    try {
      const reply = JSON.parse(raw || 'null') as CoupleApiReply | null;
      return reply && typeof reply.ok === 'boolean' ? reply : unavailable;
    } catch (_) {
      return unavailable;
    }
  }

  // 自己的课表里同一时段排了两门课：多半是教务数据有误，第一次看到时提醒一下，同一处只提醒一次。
  private checkScheduleOverlap(): void {
    const store = this.scheduleStore;
    if (!this.overlapLoaded || !store.result || store.status !== 'loaded' || this.selectedTab !== 2) return;
    let week: PlacedCourseBlock[] = [];
    [1, 2, 3, 4, 5, 6, 7].forEach((day: number) => {
      // A meeting the user moved is their own doing, not the academic system's.
      week = week.concat(placeScheduleBlocks(store.displayBlocks(day).filter((block: NativeCourseBlock) => !block.course.occurrenceFrom),
        store.displayPriorities()));
    });
    const notice = findScheduleOverlap(week);
    if (!notice) return;
    const key = scheduleOverlapKey(store.prioritySemester(), notice);
    if (this.overlapSeen.includes(key)) return;
    this.overlapSeen = this.overlapSeen.concat([key]).slice(-40);
    const context = AppStorage.get<common.UIAbilityContext>('abilityContext');
    if (context) {
      void preferences.getPreferences(context, { name: 'native_schedule_style' }).then(async (prefs) => {
        await prefs.put('overlapSeen', JSON.stringify(this.overlapSeen));
        await prefs.flush();
      }).catch(() => undefined);
    }
    AlertDialog.show({ title: '同一时间排了两门课', message: scheduleOverlapText(notice),
      confirm: { value: '知道了', action: () => undefined } });
  }

  // The course editor's requests go to the page's CPUHarmonyEditor; the answer comes back by id.
  private runEditor(model: NativeCourseEditorModel, id: string, payload: CourseEditorRequest): void {
    const requestId = JSON.stringify(id);
    const request = JSON.stringify(payload);
    void this.controller.runJavaScript(`
      Promise.resolve(window.CPUHarmonyEditor?.(${request}) || { error: '课程编辑器尚未就绪，请重试' })
        .then(value => window.CPUHarmony.editorResult(${requestId}, JSON.stringify(value)))
        .catch(() => window.CPUHarmony.editorResult(${requestId}, JSON.stringify({error:'课程操作失败，请重试'})));
    `).catch(() => model.accept(id, '{"error":"网页会话尚未就绪"}'));
  }

  // 叠加到我的课表 is kept by share code; a code no longer in the library lays nothing over.
  private restoreOverlay(code: string): void {
    const schedule = code ? this.sharingModel.library.schedules.find((item: SharedSchedule) => item.meta.code === code) : undefined;
    if ((schedule?.meta.code ?? '') !== this.coupleModel.overlayCode || schedule) this.coupleModel.setOverlay(schedule);
  }

  private persistCouple(key: string, value: string): void {
    const context = AppStorage.get<common.UIAbilityContext>('abilityContext');
    if (!context) return;
    void preferences.getPreferences(context, { name: 'native_schedule_style' }).then(async (prefs) => {
      await prefs.put(key === 'visible' ? 'coupleVisible' : key === 'overlay' ? 'overlayCode' : key === 'dorm' ? 'dormSync'
        : key === 'weekLayout' ? 'coupleWeekLayout' : key === 'stripHint' ? 'coupleStripHint' : 'coupleSync', value);
      await prefs.flush();
    }).catch(() => undefined);
  }

  // 情侣课表：课表稳定几秒后读一次绑定状态，并把当前学期的整学期课表（含个人修改）传给对方。
  private queueCoupleSync(): void {
    clearTimeout(this.coupleSyncTimer);
    this.coupleSyncTimer = setTimeout(() => {
      const store = this.scheduleStore;
      if (!store.result || !store.bridgeReady || store.status !== 'loaded') return;
      // 宿舍课表也用这一份：在宿舍里时上传。
      void this.offerDormSchedule();
      this.refreshClassAlarms();
      void this.coupleModel.refresh().then(() => {
        if (!this.viewingCurrentSemester()) return;
        void this.coupleModel.sync((): SharePublishBody => this.sharePublishBody());
      });
    }, 4000);
  }

  // 上课闹钟 for the next seven days, from the whole term; turned off they are taken down.
  private refreshClassAlarms(): void {
    const context = AppStorage.get<common.UIAbilityContext>('abilityContext');
    if (!context) return;
    const store = this.scheduleStore;
    if (!store.alarmMorning && !store.alarmNap) { syncClassAlarms(context, []); return; }
    const complete = store.completeSnapshot();
    if (!complete || !this.viewingCurrentSemester()) return;
    const term = nativeScheduleStoreOf(complete);
    const start = term.calendar?.semesterStart ?? '';
    const end = term.calendar?.semesterEnd ?? '';
    syncClassAlarms(context, planClassAlarms((date: string) => alarmMeetings(term, date), scheduleTodayDate(Date.now()),
      store.alarmMorning, store.alarmNap, Date.now(), {
        morningFree: store.alarmMorningFree, napFree: store.alarmNapFree,
        // Only days of the term ring: a vacation is not a day without class.
        rings: (date: string) => (!start || date >= start) && (!end || date <= end)
          && alarmRingsOn(date, term.adjustmentOnDate(date)?.kind ?? '', store.alarmHolidays)
      }));
  }

  private async loadCardOptions(): Promise<void> {
    const context = AppStorage.get<common.UIAbilityContext>('abilityContext');
    if (!context) return;
    this.cardStyleChoice = await readCardStyleChoice(context);
    const background = await readCardBackground(context);
    this.cardBackground = background[0];
    this.cardVeil = Number(background[1]) || 0.55;
    this.cardOptions = await readScheduleWidgetDisplayOptions(context);
  }

  // 卡片面板里改了一项显示开关：存下来，刷新桌面上的卡片和面板里的样张。
  private async updateCardOptions(options: ScheduleWidgetDisplayOptions): Promise<void> {
    const context = AppStorage.get<common.UIAbilityContext>('abilityContext');
    if (!context) return;
    this.cardOptions = options;
    await saveScheduleWidgetDisplayOptions(context, options);
    void refreshAllScheduleForms(context).catch(() => undefined);
    void this.loadWidgetPreview(true);
  }

  private async chooseCardStyle(choice: string): Promise<void> {
    const context = AppStorage.get<common.UIAbilityContext>('abilityContext');
    if (!context) return;
    this.cardStyleChoice = choice;
    await saveCardStyleChoice(context, choice);
    await refreshAllScheduleForms(context).catch(() => undefined);
  }

  private async setCardBackground(path: string, veil: number): Promise<void> {
    const context = AppStorage.get<common.UIAbilityContext>('abilityContext');
    if (!context) return;
    this.cardBackground = path;
    await saveCardBackground(context, path, veil);
    await refreshAllScheduleForms(context).catch(() => undefined);
  }

  // A photo behind the desktop cards, kept small: cards have little memory.
  private async chooseCardBackground(): Promise<void> {
    const context = AppStorage.get<common.UIAbilityContext>('abilityContext');
    if (!context) return;
    try {
      const photoPicker = new photoAccessHelper.PhotoViewPicker();
      const options = new photoAccessHelper.PhotoSelectOptions();
      options.MIMEType = photoAccessHelper.PhotoViewMIMETypes.IMAGE_TYPE;
      options.maxSelectNumber = 1;
      const selected = await photoPicker.select(options);
      if (!selected.photoUris.length) return;
      const data = await agendaImageDataUrl(selected.photoUris[0]);
      const target = `${context.filesDir}/card-background-${Date.now()}.jpg`;
      const bytes = new util.Base64Helper().decodeSync(data.substring(data.indexOf(',') + 1));
      const file = fs.openSync(target, fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC);
      try { fs.writeSync(file.fd, bytes.buffer); } finally { fs.closeSync(file); }
      await this.setCardBackground(target, this.cardVeil);
    } catch (_) {
      promptAction.showToast({ message: '图片读取失败' });
    }
  }

  // 在 App 中打开：课表直接切到原生课表（壳自己发起的跳转网页不会再转回来），宿舍邀请和其他页面交给网页路由。
  // 还在启动判定或登录页时先留着。
  private openAppLink(): boolean {
    const path = this.appLinkPath;
    if (!path || this.requiresLogin || !this.initialShellDecided) return false;
    AppStorage.set('appLinkPath', '');
    let pathname = path;
    const query = pathname.indexOf('?');
    if (query >= 0) pathname = pathname.substring(0, query);
    const hash = pathname.indexOf('#');
    if (hash >= 0) pathname = pathname.substring(0, hash);
    const under = (prefix: string): boolean => pathname === prefix || pathname.startsWith(prefix + '/');
    if (pathname === '/schedule' && path.indexOf('dorm=1') < 0) {
      // Already on the timetable: the caller (login, launch) shows it as usual.
      if (this.selectedTab === 2) return false;
      this.selectTab(2);
      return true;
    }
    let index = 4;
    if (pathname === '/' || under('/home') || under('/forum') || under('/market') || under('/search') || under('/post')) {
      index = 0;
    } else if (under('/jwxt')) {
      index = 1;
    } else if (under('/services')) {
      index = 3;
    }
    this.selectTab(index, path);
    return true;
  }

  // 桌面快捷方式: 今日课表, 添加日程 and 找共同空闲 (resources/base/profile/shortcuts_config.json).
  private runShortcut(): void {
    const action = this.shortcut;
    if (!action || this.requiresLogin) return;
    AppStorage.set('scheduleShortcut', '');
    this.selectTab(2);
    setTimeout(() => {
      if (action === 'today') {
        this.scheduleStore.returnToCurrentWeek();
        this.scheduleStore.setViewMode('day');
      } else if (action === 'agenda') {
        this.agendaEditor.openNew(scheduleTodayDate(Date.now()), '');
      } else if (action === 'free') {
        this.commonFreeVisible = true;
      } else if (action === 'agendaList') {
        this.agendaEditor.openList();
      }
    }, 400);
  }

  // 只交正在进行的学期：翻看往年学期时不能用它覆盖服务端的本学期课表。
  private viewingCurrentSemester(): boolean {
    const store = this.scheduleStore;
    const current = store.semesterOptions().find((item: NativeScheduleSemester) => item.current)?.value ?? '';
    return !current || current === store.prioritySemester();
  }

  // 宿舍课表 is native (NativeDormSheet): while the user is in a dorm, the term running now (with personal
  // changes) goes up through the page; the same content again only after twelve hours.
  private async offerDormSchedule(force: boolean = false): Promise<boolean> {
    const store = this.scheduleStore;
    if (this.requiresLogin || !store.result || !store.bridgeReady || store.status !== 'loaded') return false;
    if (!this.viewingCurrentSemester()) return false;
    return this.dormModel.sync((): SharePublishBody => this.sharePublishBody(), force);
  }

  // Opens over the timetable; an invite link's code is filled in for joining.
  private openDormSchedule(code: string = ''): void {
    if (this.requiresLogin) return;
    this.selectTab(2);
    void this.offerDormSchedule();
    this.dormModel.open(code);
  }

  private async dormApi(request: DormRequest): Promise<DormReply> {
    const raw = await this.runWebTask(`typeof window.CPUHarmonyDorm === 'function'
      ? window.CPUHarmonyDorm(${this.scriptLiteral(request)}) : null`, 60000);
    try {
      const reply = JSON.parse(raw || 'null') as DormReply | null;
      if (reply) return reply;
    } catch (_) {}
    const missing: DormReply = { error: '宿舍课表服务尚未就绪，请稍后重试', status: 0 };
    return missing;
  }

  // 重叠课程谁显示在前面，随个人修改存在服务端；每次拿到新的课表数据读一次。
  private refreshSchedulePriorities(): void {
    const store = this.scheduleStore;
    const semester = store.prioritySemester();
    if (store.status !== 'loaded' || !store.result || !store.bridgeReady || !semester || store.source === 'graduate') return;
    const key = `${semester}|${store.lastUpdatedAt}`;
    if (key === this.priorityRequestKey) return;
    this.priorityRequestKey = key;
    void this.runWebTask(`typeof window.CPUHarmonyEditor === 'function'
      ? window.CPUHarmonyEditor({ action: 'priority', semester: ${JSON.stringify(semester)} }) : null`).then((raw: string) => {
      let reply: SchedulePriorityReply | null = null;
      try { reply = JSON.parse(raw || 'null') as SchedulePriorityReply | null; } catch (_) { reply = null; }
      if (reply && reply.priority && !reply.error) {
        if (this.priorityRequestKey === key) store.setPriorities(semester, reply.priority);
      } else if (this.priorityRequestKey === key) {
        // 读不到就保持已知的：课表只是把重叠的课并排显示。下次数据更新再试。
        this.priorityRequestKey = '';
      }
    });
  }

  private sharedSchedulesPath(context: common.UIAbilityContext): string {
    return context.filesDir + '/shared-schedules.json';
  }

  private restoreSharedSchedules(context: common.UIAbilityContext): void {
    try {
      const path = this.sharedSchedulesPath(context);
      if (fs.accessSync(path) && fs.statSync(path).size <= 16 * 1024 * 1024) this.sharingModel.restore(fs.readTextSync(path));
    } catch (_) {}
  }

  private persistSharedSchedules(raw: string): void {
    const context = AppStorage.get<common.UIAbilityContext>('abilityContext');
    if (!context) return;
    const path = this.sharedSchedulesPath(context);
    try {
      if (!raw) { if (fs.accessSync(path)) fs.unlinkSync(path); return; }
      const temporary = path + '.tmp';
      const file = fs.openSync(temporary, fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC);
      try { fs.writeSync(file.fd, raw); } finally { fs.closeSync(file); }
      fs.renameSync(temporary, path);
    } catch (_) {
      promptAction.showToast({ message: '共享课表保存失败，请重试' });
    }
  }

  private openSharing(): void {
    if (!this.scheduleStore.result) {
      promptAction.showToast({ message: '请先加载课表' });
      return;
    }
    this.sharingModel.open();
  }

  // 只读地打开一份共享课表：自己的 store，不请求网络，样式跟着自己的课表。
  private openSharedSchedule(schedule: SharedSchedule): void {
    const store = new NativeScheduleStore();
    const snapshot = JSON.stringify(sharedScheduleSnapshot(schedule, Date.now()));
    store.readOnly = true;
    store.dark = this.scheduleStore.dark;
    store.palette = this.scheduleStore.palette;
    store.visualStyle = this.scheduleStore.visualStyle;
    store.copyDisplay(this.scheduleStore);
    store.copyBackground(this.scheduleStore);
    store.attach((request: NativeScheduleRequest) => {
      if (request.id) store.acceptResult(request.id, snapshot);
    }, () => undefined);
    store.markBridgeReady();
    this.sharedFromSheet = this.sharingModel.visible;
    this.sharingModel.visible = false;
    this.sharedStore = store;
    this.sharedVisible = true;
  }

  private closeSharedSchedule(reopenSheet: boolean): void {
    if (!this.sharedVisible) return;
    this.sharedVisible = false;
    this.sharedStore = new NativeScheduleStore();
    if (reopenSheet && this.sharedFromSheet) this.sharingModel.visible = true;
    this.sharedFromSheet = false;
  }

  // Courses (by name) of the term the share code is for, from the whole-semester copy; -1 until it is there.
  private ownShareCourseCount(): number {
    const snapshot = this.scheduleStore.completeSnapshot();
    return snapshot?.completeSemester && snapshot.data ? sharedCourseCount(snapshot.data.cells) : -1;
  }

  private sharePublishBody(): SharePublishBody {
    return sharePublishBody(this.scheduleStore.completeSnapshot(), this.scheduleStore.periods);
  }

  private sendText(content: string): void {
    const context = AppStorage.get<common.UIAbilityContext>('abilityContext');
    if (!context) return;
    try {
      const data = new systemShare.SharedData({ utd: 'general.plain-text', content });
      const controller = new systemShare.ShareController(data);
      void controller.show(context, { selectionMode: systemShare.SelectionMode.SINGLE })
        .catch(() => promptAction.showToast({ message: '分享面板暂时不可用' }));
    } catch (_) {
      promptAction.showToast({ message: '分享面板暂时不可用' });
    }
  }

  private selectedSemesterLabel(): string {
    const value = this.scheduleStore.prioritySemester();
    const parts = value.split('-');
    if (parts.length === 3 && parts[0].length === 4 && parts[1].length === 4) {
      return `${parts[0]}–${parts[1].substring(2)} ${parts[2] === '1' ? '秋' : parts[2] === '2' ? '春' : '夏'}`;
    }
    return value;
  }

  private handleNativeNavigation(path: string): void {
    if (this.requiresLogin) return;
    // 应用内打开的宿舍邀请链接打开原生宿舍课表，并填好宿舍码。
    const dormPage = dormPagePath(path);
    if (dormPage) {
      this.openDormSchedule(dormPage.indexOf('code=') >= 0 ? dormPage.substring(dormPage.indexOf('code=') + 5) : '');
      return;
    }
    if (path === '/schedule' || path.startsWith('/schedule?')) {
      this.navigationRevision += 1;
      this.pendingWebNavigation = 0;
      this.scheduleMounted = true;
      this.nativeScheduleVisible = true;
      clearTimeout(this.scheduleRetireTimer);
      this.scheduleLayerVisible = true;
      this.selectedTab = 2;
      if (path.includes('refresh=1')) {
        this.scheduleStore.selectedSemester = '';
        this.scheduleStore.selectedWeek = '';
        this.scheduleStore.result = undefined;
        this.scheduleStore.calendar = undefined;
        this.scheduleStore.load(true);
      } else {
        this.scheduleStore.load(false);
      }
    }
  }

  private requestSchedule(request: NativeScheduleRequest): void {
    if (!request.id) {
      const semester = JSON.stringify(request.semester);
      const week = JSON.stringify(request.week);
      const script = `window.CPUTimeNativeSchedulePrioritize?.(${semester}, ${week});`;
      void this.controller.runJavaScript(script).catch(() => undefined);
      return;
    }
    const id = JSON.stringify(request.id);
    const semester = request.semester ? JSON.stringify(request.semester) : 'undefined';
    const week = request.week ? JSON.stringify(request.week) : 'undefined';
    const force = request.force ? 'true' : 'false';
    const script = `
      (() => {
        const id = ${id};
        const fetchSchedule = window.CPUTimeNativeScheduleFetch || window.CPUTimeNative?.loadSchedule;
        if (typeof fetchSchedule !== 'function') {
          window.CPUHarmony.scheduleResult(id, JSON.stringify({
            version: 1, auth: { authenticated: true }, error: '课表桥尚未准备好'
          }));
          return;
        }
        const task = window.CPUTimeNativeScheduleFetch
          ? window.CPUTimeNativeScheduleFetch(${semester}, ${week}, ${force})
          : fetchSchedule({ semester: ${semester}, week: ${week}, force: ${force} });
        Promise.resolve(task).then(value => {
          window.CPUHarmony.scheduleResult(id, JSON.stringify(value));
        }).catch(error => {
          window.CPUHarmony.scheduleResult(id, JSON.stringify({
            version: 1,
            auth: { authenticated: true },
            error: error?.message || '课表暂时无法加载，请重试'
          }));
        });
      })();
    `;
    void this.controller.runJavaScript(script).catch(() => {
      this.scheduleStore.acceptResult(
        request.id,
        '{"version":1,"auth":{"authenticated":true},"error":"网页会话尚未准备好"}'
      );
    });
  }

  /** 日程: requests through the page, a saved copy for the first frame, and system reminders. */
  private attachAgenda(context?: common.UIAbilityContext): void {
    const model = new NativeAgendaModel(this.scheduleStore);
    this.agendaModel = model;
    let saved: preferences.Preferences | undefined;
    model.attach((id: string, payload: string) => {
      const requestId = JSON.stringify(id);
      void this.controller.runJavaScript(`
        Promise.resolve(typeof window.CPUTimeNativeAgenda === 'function' ? window.CPUTimeNativeAgenda(${payload}) : { missing: true })
          .then(value => window.CPUHarmony.agendaResult(${requestId}, JSON.stringify(value)))
          .catch(() => window.CPUHarmony.agendaResult(${requestId}, '{"missing":true}'));
      `).catch(() => model.accept(id, '{"missing":true}'));
    }, (raw: string) => {
      if (!saved) return;
      void saved.put('items', raw).then(() => saved?.flush())
        .then(() => { if (context) void refreshAllScheduleForms(context).catch(() => undefined); }).catch(() => undefined);
    }, (_items: NativeAgendaItem[]) => {
      if (context) syncAgendaReminders(context, this.scheduleStore.agendaShown());
    });
    this.agendaEditor.attach(model);
    this.scheduleStore.agendaOpen = (id: string, _date: string) => {
      if (this.scheduleStore.isExamEntry(id)) this.openExams();
      else this.openAgendaItem(id);
    };
    this.scheduleStore.agendaNew = (date: string, start: string) => this.agendaEditor.openNew(date, start);
    this.scheduleStore.agendaList = () => this.agendaEditor.openList();
    this.scheduleStore.agendaPick = (entries: NativeAgendaPickEntry[]) => this.agendaEditor.openPick(entries);
    this.scheduleStore.agendaHomework = (course: string, date: string, start: string) => this.agendaEditor.openHomework(course, date, start);
    this.scheduleStore.agendaToggle = (id: string, date: string, done: boolean) => model.toggle(id, date, done);
    if (!context) return;
    void preferences.getPreferences(context, { name: 'native_agenda' }).then(async (prefs) => {
      saved = prefs;
      model.restore(String(await prefs.get('items', '')));
    }).catch(() => undefined);
  }

  /** 考试安排: requests through the page, a saved copy for the first frame; the exams join the 日程. */
  private attachExams(context?: common.UIAbilityContext): void {
    const model = this.examsModel;
    model.bind(this.scheduleStore);
    let saved: preferences.Preferences | undefined;
    model.attach((id: string, payload: string) => {
      const requestId = JSON.stringify(id);
      void this.controller.runJavaScript(`
        Promise.resolve(typeof window.CPUTimeNativeExams === 'function' ? window.CPUTimeNativeExams(${payload}) : { missing: true })
          .then(value => window.CPUHarmony.examsResult(${requestId}, JSON.stringify(value)))
          .catch(() => window.CPUHarmony.examsResult(${requestId}, '{"missing":true}'));
      `).catch(() => model.accept(id, '{"missing":true}'));
    }, (raw: string) => {
      if (!saved) return;
      // The 日程 card reads the exams beside the 日程 (ScheduleCardExtras).
      void saved.put('exams', JSON.stringify(this.scheduleStore.examItems)).then(() => saved?.put('examCache', raw))
        .then(() => saved?.flush())
        .then(() => { if (context) void refreshAllScheduleForms(context).catch(() => undefined); }).catch(() => undefined);
    }, () => {
      if (context) syncAgendaReminders(context, this.scheduleStore.agendaShown());
    });
    this.scheduleStore.examsOpen = () => this.openExams();
    if (!context) return;
    void preferences.getPreferences(context, { name: 'native_agenda' }).then(async (prefs) => {
      saved = prefs;
      model.restore(String(await prefs.get('examCache', '')));
    }).catch(() => undefined);
  }

  /** 考试安排 over the timetable: a list with a countdown. */
  private openExams(): void {
    this.examsModel.refresh();
    this.examsVisible = true;
  }

  /** One 日程 in the editor over the timetable; one not loaded yet opens 日程与待办 instead. */
  private openAgendaItem(id: string): void {
    const item = this.scheduleStore.agendaItems.find((entry: NativeAgendaItem) => entry.id === id);
    if (item) this.agendaEditor.openItem(item);
    else this.agendaEditor.openList();
  }

  /** `CPUTimeNative.openAgenda`: an /agenda link (a notification, a message) opens over the timetable. */
  private openAgendaRequest(raw: string): void {
    let request: AgendaOpenRequest | undefined;
    try { request = JSON.parse(raw) as AgendaOpenRequest; } catch (_) { request = undefined; }
    this.selectTab(2);
    if (request?.item) this.openAgendaItem(request.item);
    else if (request?.new) this.agendaEditor.openNew(request.date ?? '', request.start ?? '');
    else this.agendaEditor.openList();
  }

  private selectTab(index: number, destination?: string): void {
    if (index < 0 || index > 4) return;
    if (this.requiresLogin) return;
    const routes: string[] = ['/home', '/jwxt', '/schedule', '/services', '/profile'];
    if (index === this.selectedTab && !destination && (index === 2 || this.webHeader?.path === routes[index])) return;
    const revision = ++this.navigationRevision;
    this.selectedTab = index;
    if (index === 2) {
      this.pendingWebNavigation = 0;
      this.scheduleMounted = true;
      this.nativeScheduleVisible = true;
      clearTimeout(this.scheduleRetireTimer);
      this.scheduleLayerVisible = true;
      this.scheduleStore.load(false);
      this.agendaModel?.refresh();
      this.examsModel.refresh();
      return;
    }
    this.pendingWebNavigation = revision;
    const path = destination ?? routes[index];
    const route = JSON.stringify(path);
    const script = `
      (() => {
        const path = ${route};
        const openRoute = window.CPUHarmonyOpenTab || window.CPUTimeNative?.openWebRoute;
        if (typeof openRoute === 'function') {
          Promise.resolve(openRoute(path)).then(() => {
            requestAnimationFrame(() => requestAnimationFrame(() => window.CPUHarmony.navigationReady(${revision})));
          }).catch(() => window.CPUHarmony.navigationReady(${revision}));
        } else if (location.pathname !== path) {
          location.assign(path);
        } else {
          requestAnimationFrame(() => window.CPUHarmony.navigationReady(${revision}));
        }
      })();
    `;
    void this.controller.runJavaScript(script).catch(() => {
      if (revision === this.navigationRevision) this.controller.loadUrl(`https://cputime.cn${path}`);
    });
  }

  private finishWebNavigation(revision: number): void {
    if (revision !== this.pendingWebNavigation || revision !== this.navigationRevision || this.selectedTab === 2) return;
    this.pendingWebNavigation = 0;
    this.nativeScheduleVisible = false;
    clearTimeout(this.scheduleRetireTimer);
    this.scheduleRetireTimer = setTimeout(() => {
      if (!this.nativeScheduleVisible) this.scheduleLayerVisible = false;
    }, 240);
  }

  private beginStartupWait(): void {
    if (this.startupFinished) return;
    clearTimeout(this.startupTimer);
    this.startupTimer = setTimeout(() => {
      if (!this.startupFinished) { this.failed = true; this.loading = false; }
    }, 20000);
  }

  private finishStartup(): void {
    if (this.startupFinished) return;
    clearTimeout(this.startupTimer);
    this.startupFinished = true;
    this.failed = false;
  }

  // ---- 客户端统计 ----
  // 后台「鸿蒙客户端」页的数据来源：设备型号、系统与应用版本、几项课表设置。安装标识是本机生成的
  // 随机编号，只存在应用自己的首选项里，不读取 OAID、UDID 等设备标识。请求从站点页面里发出，
  // 带着网页的登录会话，所以登录后的上报能对上账号；半小时内不重复发。
  private clientStatsSentAt: number = 0;

  private reportClientStats(): void {
    const context = AppStorage.get<common.UIAbilityContext>('abilityContext');
    if (!context || !isAppOrigin(this.controller.getUrl())) return;
    const now = Date.now();
    if (now - this.clientStatsSentAt < 30 * 60 * 1000) return;
    this.clientStatsSentAt = now;
    void preferences.getPreferences(context, { name: 'native_client_stats' }).then(async (prefs) => {
      let installId = String(await prefs.get('installId', ''));
      if (!installId) {
        installId = util.generateRandomUUID(true);
        await prefs.put('installId', installId);
        await prefs.flush();
      }
      const body = JSON.stringify(clientStatsHeartbeat(installId, this.appearanceMode, this.scheduleStore));
      const script = `
        (() => {
          const cookie = name => {
            const item = document.cookie.split(';').map(value => value.trim()).find(value => value.startsWith(name + '='));
            return item ? decodeURIComponent(item.slice(name.length + 1)) : '';
          };
          fetch('/api/app-clients/harmony/heartbeat', {
            method: 'POST', credentials: 'same-origin',
            headers: {
              'Content-Type': 'application/json',
              'X-CPU-Auth-Mode': 'cookie',
              'X-CPU-Client': 'harmony-app',
              'X-CSRF-Token': cookie('__Host-cpu-csrf') || cookie('cpu-csrf')
            },
            body: ${JSON.stringify(body)}
          }).catch(() => undefined);
        })();
      `;
      await this.controller.runJavaScript(script);
    }).catch(() => { this.clientStatsSentAt = 0; });
  }

  // ---- 上课实况窗（CourseLiveViewModel，docs/harmony-live-view.md） ----

  private attachCourseLiveView(context: common.UIAbilityContext): void {
    const api = new LiveViewRequests((method: string, path: string, body: string) => this.liveViewRequest(method, path, body));
    void preferences.getPreferences(context, { name: 'native_live_view' }).then(async (prefs) => {
      const saved = readLiveViewSaved(String(await prefs.get('state', '{}')), util.generateRandomUUID(true));
      this.courseLiveView.attach(new CourseLiveViewService(), api, saved, (state: LiveViewSaved) => {
        prefs.put('state', JSON.stringify(state)).then(() => prefs.flush()).catch(() => undefined);
      });
      this.courseLiveView.setForeground(this.appForeground);
      this.courseLiveViewTimer = setInterval(() => this.courseLiveView.refresh(), 15000);
    }).catch(() => undefined);
  }

  /** The answer's data as JSON text; empty when the page is not the site's, or the request failed. */
  private async liveViewRequest(method: string, path: string, body: string): Promise<string> {
    if (!isAppOrigin(this.controller.getUrl())) return '';
    const raw = await this.runWebTask(`(async () => {
      const cookie = name => {
        const item = document.cookie.split(';').map(value => value.trim()).find(value => value.startsWith(name + '='));
        return item ? decodeURIComponent(item.slice(name.length + 1)) : '';
      };
      const response = await fetch('/api/harmony-live-view${path}', {
        method: '${method}', credentials: 'same-origin', cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          'X-CPU-Auth-Mode': 'cookie',
          'X-CPU-Client': 'harmony-app',
          'X-CSRF-Token': cookie('__Host-cpu-csrf') || cookie('cpu-csrf')
        }${body ? `, body: ${this.scriptLiteral(body)}` : ''}
      });
      const value = await response.json();
      return response.ok && value.code === 0 ? value.data : null;
    })()`, 20000);
    return raw === 'null' ? '' : raw;
  }

  // An empty scope is also what a page says before it knows who is signed in: wait for it to have said so.
  private courseLiveViewScope(scope: string): void {
    clearTimeout(this.courseLiveViewSignOut);
    if (scope.trim()) { void this.courseLiveView.refreshStatus(); return; }
    this.courseLiveViewSignOut = setTimeout(() => {
      if (this.webHeader.contentReady && !this.webHeader.authenticated) this.courseLiveView.signOut();
    }, 6000);
  }

  private courseLiveViewForegroundChanged(): void {
    this.courseLiveView.setForeground(this.appForeground);
  }

  private configureScheduleWidget(): void {
    const theme = JSON.stringify(this.widgetTheme);
    const script = `
      (async () => {
        const cookie = name => {
          const item = document.cookie.split(';').map(value => value.trim()).find(value => value.startsWith(name + '='));
          return item ? decodeURIComponent(item.slice(name.length + 1)) : '';
        };
        try {
          const response = await fetch('/api/jwxt/schedule-widget-tokens', {
            method: 'POST', credentials: 'same-origin',
            headers: {
              'Content-Type': 'application/json',
              'X-CPU-Auth-Mode': 'cookie',
              'X-CPU-Client': 'harmony-app',
              'X-CSRF-Token': cookie('__Host-cpu-csrf') || cookie('cpu-csrf')
            },
            body: JSON.stringify({ name: 'HarmonyOS 原生卡片' })
          });
          const body = await response.json();
          if (!response.ok || body.code !== 0) throw new Error(body.message || '配置失败，请先完成教务授权');
          window.CPUHarmony.installScheduleWidget(JSON.stringify({ endpoint: body.data.endpoint, theme: ${theme} }));
        } catch (error) {
          window.CPUHarmony.widgetSetupFailed(error?.message || '卡片配置失败');
        }
      })();
    `;
    void this.controller.runJavaScript(script).catch(() => {
      this.widgetConfigured = false;
    });
  }

  build() {
    Stack({ alignContent: Alignment.Bottom }) {
      Column().width('100%').height('100%')
        .backgroundColor(this.requiresLogin ? $r('app.color.app_background') : webPageColor(this.webHeader))
        .hitTestBehavior(HitTestMode.None)
      Column() {
        Stack() {
          Column() {
          NativeWebHeader({ state: this.webHeader, blocked: this.requiresLogin || this.webOverlayVisible || this.loading,
            onAction: (action: string) => this.handleHeaderAction(action) })
            .visibility(this.webHeader.visible && !this.requiresLogin && !this.pageOwnsChrome ? Visibility.Visible : Visibility.None)
          Web({
            src: this.launchUrl,
            controller: this.controller,
            renderMode: RenderMode.ASYNC_RENDER
          })
        .width('100%')
        .layoutWeight(1)
        .accessibilityLevel(this.nativeScheduleVisible || this.requiresLogin ? 'no-hide-descendants' : 'auto')
        .hitTestBehavior(this.nativeScheduleVisible || this.requiresLogin ? HitTestMode.None : HitTestMode.Default)
        .javaScriptAccess(true)
        .javaScriptOnDocumentStart([{ script: NATIVE_STARTUP_POLICY, scriptRules: ['*'] }])
        .domStorageAccess(true)
        .databaseAccess(true)
        .fileAccess(true)
        .onlineImageAccess(true)
        .mixedMode(MixedMode.None)
        .metaViewport(true)
        .initialScale(100)
        .textZoomRatio(100)
        .onControllerAttached(() => {
          try {
            const current = this.controller.getUserAgent()
              .replace(/\sCPUTimeNative\/[^\s]+/g, '')
              .replace(/\sCPUWebHarmonyApp(?:Version)?\/[^\s]+/g, '');
            this.controller.setCustomUserAgent(`${current} ${USER_AGENT_SUFFIX}`);
          } catch (_) {
            // Keep the system user agent if the controller is not ready yet.
          }
        })
        .javaScriptProxy({
          object: this.webProxy,
          name: 'CPUHarmony',
          methodList: this.bridgeMethods(),
          controller: this.controller
        })
        .onPageBegin((event) => {
          this.setPageOwnsChrome(pageOwnsNavigation(event?.url ?? ''));
          this.loading = true;
          this.beginStartupWait();
          this.failed = false;
          this.webOverlayVisible = false;
          this.scheduleStore.markBridgeUnavailable();
        })
        .onPageEnd((event) => {
          this.setPageOwnsChrome(pageOwnsNavigation(event?.url ?? this.controller.getUrl()));
          this.loading = false;
          this.applyHarmonyUxPolicy();
          this.reportClientStats();
          if (this.pendingWebNavigation) {
            const revision = this.pendingWebNavigation;
            void this.controller.runJavaScript(`requestAnimationFrame(() => requestAnimationFrame(() => window.CPUHarmony.navigationReady(${revision})));`);
          }
        })
        .onErrorReceive((event) => {
          if (!event.request.isMainFrame()) return;
          this.loading = false;
          this.failed = true;
          this.scheduleStore.markBridgeUnavailable('网络连接失败，请重新打开页面');
          this.finishWebNavigation(this.pendingWebNavigation);
        })
        .onLoadIntercept((event) => {
          const url = event?.data?.getRequestUrl?.() ?? '';
          if (this.shouldOpenExternal(url)) {
            this.bridge.openExternalUrl(url);
            return true;
          }
          return false;
        })
        .onPermissionRequest((event) => void this.handleWebPermission(event))
        .onDownloadStart((event) => this.bridge.openExternalUrl(event.url))
        .onShowFileSelector((event) => this.chooseFiles(event))
          }.width('100%').height('100%')

          if (this.scheduleMounted) {
            NativeSchedulePage({
              store: this.scheduleStore,
              couple: this.coupleModel,
              onCouple: () => this.coupleModel.open(),
              onOverlay: () => this.overlayPickerVisible = true,
              onCommonFree: () => this.commonFreeVisible = true,
              onDeleted: () => this.deletedVisible = true,
              onCalendar: () => this.chooseCalendarExport(),
              onDorm: () => this.openDormSchedule(),
              onAgenda: () => this.agendaEditor.openList(),
              bottomClearance: this.bottomContentClearance(),
              topInset: this.getUIContext().px2vp(this.systemTopInsetPx),
              onLogin: () => {
                this.selectTab(1);
                const script = `window.CPUTimeNative?.openWebRoute?.('/jwxt?reauthorize=1&redirect=/schedule');`;
                void this.controller.runJavaScript(script).catch(() => this.controller.loadUrl('https://cputime.cn/login'));
              },
              onWidgets: () => { this.widgetPanelVisible = true; void this.loadWidgetPreview(); },
              liveViewAvailable: this.courseLiveView.available,
              liveViewEnabled: this.courseLiveView.enabled,
              onLiveView: () => this.courseLiveView.open(),
              onTools: () => this.openCourseEditor(),
              onEdit: (block: NativeCourseBlock) => this.openCourseEditor(block),
              onAddSlot: (day: number, slot: number) => this.openCourseEditor(undefined, day, slot),
              onStyle: () => this.scheduleStyleVisible = true,
              onAppearance: () => this.chooseAppearance(),
              onShare: () => this.shareSchedule(),
              onExport: () => { void this.exportSchedule(); },
              onSharing: () => this.openSharing(),
              guideAllowed: this.scheduleGuideAllowed(),
              onGuideSeen: () => this.saveGuideSeen(),
              onClassic: () => { this.scheduleStore.visualStyle = 'classic'; this.saveScheduleStyle(); }
            }).opacity(this.nativeScheduleVisible ? 1 : 0)
              .translate({ y: this.nativeScheduleVisible ? 0 : 8 })
              .animation({ duration: 220, curve: Curve.EaseOut })
              .visibility(this.scheduleLayerVisible ? Visibility.Visible : Visibility.Hidden)
              .enabled(this.nativeScheduleVisible && !this.requiresLogin)
              .accessibilityLevel(this.nativeScheduleVisible && !this.requiresLogin ? 'auto' : 'no-hide-descendants')
              .hitTestBehavior(this.nativeScheduleVisible && !this.requiresLogin ? HitTestMode.Default : HitTestMode.None)
          }

      if (!this.startupFinished && !this.failed && !this.nativeScheduleVisible && !this.requiresLogin) {
        Column({ space: 16 }) {
          LoadingProgress().width(28).height(28).color($r('app.color.app_accent'))
          Text('正在打开校园服务')
            .fontSize(14)
            .fontColor($r('app.color.app_text_secondary'))
        }
        .width('100%')
        .height('100%')
        .justifyContent(FlexAlign.Center)
        .alignItems(HorizontalAlign.Center)
        .backgroundColor($r('app.color.start_window_background'))
      }

      if (this.failed && !this.nativeScheduleVisible && !this.requiresLogin) {
        Column({ space: 16 }) {
          Text('页面暂时无法打开')
            .fontSize(20)
            .fontWeight(FontWeight.Bold)
            .fontColor($r('app.color.app_text_primary'))

          Text('请检查网络连接，或稍后重试。')
            .fontSize(14)
            .fontColor($r('app.color.app_text_secondary'))

          Button('重新打开')
            .onClick(() => {
              this.failed = false;
              this.loading = true;
              this.controller.loadUrl(APP_URL);
            })
        }
        .width('100%')
        .height('100%')
        .padding(24)
        .justifyContent(FlexAlign.Center)
        .alignItems(HorizontalAlign.Center)
        .backgroundColor($r('app.color.app_background'))
      }

      if (this.requiresLogin) {
        NativeLoginGate({
          onBegin: () => this.nativeLoginBegin(),
          onSsoLogin: (username: string, password: string, captcha: string, remember: boolean) => this.nativeSsoLogin(username, password, captcha, remember),
          onAccountLogin: (username: string, password: string) => this.nativeAccountLogin(username, password),
          onOpenPolicy: (path: string) => this.bridge.openExternalUrl(`https://cputime.cn${path}`),
          onLoadSchools: () => this.nativeLoginSchools(),
          onChooseSchool: (schoolId: string) => this.nativeChooseSchool(schoolId),
          onMfaPoll: () => this.nativeMfaPoll(),
          onMfaRefresh: () => this.nativeMfaRefresh(),
          onMfaCancel: () => this.nativeMfaCancel(),
          onSaveQr: (dataUrl: string) => this.bridge.commitImageSave(dataUrl, '统一认证二维码.png'),
          onOpenScanApp: (url: string) => this.bridge.openAppLink(url)
        })
      }
        }
        .width('100%')
        .layoutWeight(1)

      }
      .width('100%')
      .height('100%')
      .padding({ top: this.getUIContext().px2vp(this.systemTopInsetPx) })

      Column() {
        this.bottomNavigation()
      }.width('100%').height(NATIVE_TAB_BAR_HEIGHT + this.bottomBarInset()).align(Alignment.Bottom)
        .padding({ bottom: this.bottomBarInset() })
        .visibility(!this.requiresLogin && (this.nativeScheduleVisible || this.pendingWebNavigation > 0 || (this.startupFinished && this.webHeader.visible && !this.webOverlayVisible && !this.pageOwnsChrome)) ? Visibility.Visible : Visibility.Hidden)
        .hitTestBehavior(HitTestMode.Default)

      if (this.sharedVisible && !this.requiresLogin) {
        Column() {
          NativeSchedulePage({
            store: this.sharedStore,
            couple: this.noCouple,
            bottomClearance: this.bottomBarInset() + 8,
            topInset: this.getUIContext().px2vp(this.systemTopInsetPx),
            onClose: () => this.closeSharedSchedule(true)
          })
        }
        .width('100%')
        .height('100%')
        .padding({ top: this.getUIContext().px2vp(this.systemTopInsetPx) })
        .backgroundColor($r('app.color.app_background'))
        .transition(TransitionEffect.OPACITY.animation({ duration: 200, curve: Curve.EaseOut }))
      }

      if (this.imagePreviewVisible && this.previewImages.length > 0) {
        Column() {
          Row() {
            Button('关闭')
              .type(ButtonType.Normal)
              .width(64).height(40).borderRadius(20)
              .accessibilityText('关闭图片预览')
              .fontSize(14)
              .fontColor('#FFFFFF')
              .backgroundColor('rgba(255, 255, 255, 0.16)')
              .onClick(() => this.closeImagePreview())

            Blank()
              .layoutWeight(1)

            Text(`${this.previewIndex + 1} / ${this.previewImages.length}`)
              .fontSize(14)
              .fontColor('#FFFFFF')

            Blank()
              .layoutWeight(1)

            if (this.previewSaveBusy) {
              Button('保存中')
                .type(ButtonType.Capsule)
                .height(38)
                .fontSize(13)
                .fontColor('#FFFFFF')
                .backgroundColor('#168776')
                .enabled(false)
            } else {
              SaveButton({
                icon: SaveIconStyle.LINES,
                text: SaveDescription.SAVE_TO_GALLERY,
                buttonType: ButtonType.Capsule
              })
                .height(38)
                .fontSize(13)
                .fontColor('#FFFFFF')
                .iconColor('#FFFFFF')
                .backgroundColor('#168776')
                .onClick((_event: ClickEvent, result: SaveButtonOnClickResult) => {
                  if (result === SaveButtonOnClickResult.SUCCESS) {
                    void this.commitPreviewImageSave();
                  } else {
                    promptAction.showToast({ message: '未获得保存授权' });
                  }
                })
            }
          }
          .width('100%')
          .padding({
            left: 14,
            right: 14,
            top: 10 + this.getUIContext().px2vp(this.systemTopInsetPx),
            bottom: 8
          })
          .alignItems(VerticalAlign.Center)

          Stack() {
            Image(this.currentPreviewImage().url)
              .width('100%')
              .height('100%')
              .objectFit(ImageFit.Contain)
              .scale({ x: this.previewScale, y: this.previewScale })
              .translate({ x: this.previewOffsetX, y: this.previewOffsetY })
              .gesture(
                GestureGroup(
                  GestureMode.Parallel,
                  PinchGesture({ fingers: 2 })
                    .onActionStart(() => {
                      this.previewBaseScale = this.previewScale;
                    })
                    .onActionUpdate((event: GestureEvent) => {
                      this.previewScale = this.clampScale(this.previewBaseScale * event.scale);
                      if (this.previewScale <= 1.02) this.resetPreviewTransform();
                    }),
                  PanGesture({ fingers: 1, direction: PanDirection.All, distance: 2 })
                    .onActionStart(() => {
                      this.previewBaseOffsetX = this.previewOffsetX;
                      this.previewBaseOffsetY = this.previewOffsetY;
                    })
                    .onActionUpdate((event: GestureEvent) => {
                      if (this.previewScale > 1.02) {
                        this.previewOffsetX = this.previewBaseOffsetX + event.offsetX;
                        this.previewOffsetY = this.previewBaseOffsetY + event.offsetY;
                      }
                    })
                    .onActionEnd((event: GestureEvent) => this.onPreviewPanEnd(event))
                )
              )
              .gesture(
                TapGesture({ count: 2 })
                  .onAction(() => {
                    if (this.previewScale > 1.02) {
                      this.resetPreviewTransform();
                    } else {
                      this.previewScale = 2;
                    }
                  })
              )

            if (this.previewImages.length > 1 && this.previewIndex > 0) {
              Button('<')
                .type(ButtonType.Circle)
                .fontSize(20)
                .fontColor('#FFFFFF')
                .backgroundColor('rgba(255, 255, 255, 0.18)')
                .position({ x: 14, y: '46%' })
                .onClick(() => this.changePreviewImage(-1))
            }

            if (this.previewImages.length > 1 && this.previewIndex < this.previewImages.length - 1) {
              Button('>')
                .type(ButtonType.Circle)
                .fontSize(20)
                .fontColor('#FFFFFF')
                .backgroundColor('rgba(255, 255, 255, 0.18)')
                .position({ x: '86%', y: '46%' })
                .onClick(() => this.changePreviewImage(1))
            }
          }
          .width('100%')
          .layoutWeight(1)
          .clip(true)

          Text(this.currentPreviewImage().title)
            .width('100%')
            .padding({ left: 20, right: 20, top: 8, bottom: 12 + this.getUIContext().px2vp(this.systemBottomInsetPx) })
            .fontSize(13)
            .fontColor('rgba(255, 255, 255, 0.76)')
            .textAlign(TextAlign.Center)
            .maxLines(2)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
        }
        .width('100%')
        .height('100%')
        .backgroundColor('#05070A')
      }

      if (this.savePanelVisible) {
        Column() {
          Blank()
            .layoutWeight(1)
            .width('100%')
            .onClick(() => {
              if (!this.saveBusy) this.closeSavePanel();
            })

          Column({ space: 14 }) {
            Row() {
              Column({ space: 4 }) {
                Text('保存图片')
                  .fontSize(18)
                  .fontWeight(FontWeight.Bold)
                  .fontColor($r('app.color.app_text_primary'))

                Text('请点击下方系统按钮授权保存到相册')
                  .fontSize(13)
                  .fontColor($r('app.color.app_text_secondary'))
              }
              .alignItems(HorizontalAlign.Start)
              .layoutWeight(1)

              Button('取消')
                .type(ButtonType.Normal)
                .fontSize(14)
                .fontColor($r('app.color.app_text_secondary'))
                .backgroundColor($r('app.color.app_control'))
                .enabled(!this.saveBusy)
                .onClick(() => this.closeSavePanel())
            }
            .width('100%')
            .alignItems(VerticalAlign.Center)

            if (this.pendingImageFileName) {
              Text(this.pendingImageFileName)
                .width('100%')
                .fontSize(12)
                .fontColor($r('app.color.app_text_tertiary'))
                .maxLines(1)
                .textOverflow({ overflow: TextOverflow.Ellipsis })
            }

            if (this.saveBusy) {
              Button('保存中')
                .type(ButtonType.Capsule)
                .width('100%')
                .height(48)
                .fontSize(16)
                .fontWeight(FontWeight.Medium)
                .fontColor('#FFFFFF')
                .backgroundColor('#168776')
                .enabled(false)
            } else {
              SaveButton({
                icon: SaveIconStyle.LINES,
                text: SaveDescription.SAVE_TO_GALLERY,
                buttonType: ButtonType.Capsule
              })
                .width('100%')
                .height(48)
                .fontSize(16)
                .fontWeight(FontWeight.Medium)
                .fontColor('#FFFFFF')
                .iconColor('#FFFFFF')
                .backgroundColor('#168776')
                .onClick((_event: ClickEvent, result: SaveButtonOnClickResult) => {
                  if (result === SaveButtonOnClickResult.SUCCESS) {
                    void this.commitPendingImageSave();
                  } else {
                    promptAction.showToast({ message: '未获得保存授权' });
                  }
                })
            }
          }
          .width('100%')
          .padding({
            left: 20,
            right: 20,
            top: 18,
            bottom: 24
          })
          .backgroundColor($r('app.color.app_surface'))
          .borderRadius({
            topLeft: 22,
            topRight: 22
          })
        }
        .width('100%')
        .height('100%')
        .backgroundColor('rgba(15, 23, 42, 0.36)')
      }

    }
    .width('100%')
    .height('100%')
    .bindContentCover(this.cropTarget !== '', this.backgroundCropCover(), { modalTransition: ModalTransition.DEFAULT,
      onDisappear: () => { if (this.cropTarget) this.finishBackgroundCrop(undefined); } })
    .bindSheet(this.editorModel.visible || this.scheduleStyleVisible || this.widgetPanelVisible || this.sharingModel.visible
      || this.coupleModel.sheetVisible || this.agendaEditor.visible || this.overlayPickerVisible || this.commonFreeVisible
      || this.deletedVisible || this.dormModel.visible || this.courseLiveView.visible || this.examsVisible,
      this.nativePanelSheet(), {
      height: SheetSize.LARGE, showClose: true, dragBar: true,
      onWillDismiss: (action: DismissSheetAction) => {
        if (!this.editorModel.busy && !this.agendaEditor.busy && !this.deletedEditor.busy) action.dismiss();
      },
      onDisappear: () => {
        this.editorModel.cancel(); this.scheduleStyleVisible = false; this.widgetPanelVisible = false; this.widgetPreviewRevision += 1;
        this.sharingModel.close();
        this.coupleModel.close();
        this.agendaEditor.close();
        this.commonFreeVisible = false;
        this.deletedVisible = false;
        this.dormModel.close();
        this.courseLiveView.close();
        this.examsVisible = false;
        if (this.overlayPickerVisible) {
          this.overlayPickerVisible = false;
          // A share removed from the library meanwhile is no longer laid over.
          this.restoreOverlay(this.coupleModel.overlayCode);
        }
      }
    })
  }

  // 「课表怎么用」只在用户正看着自己的课表、上面没有别的面板时自己弹出。
  private scheduleGuideAllowed(): boolean {
    return this.nativeScheduleVisible && this.startupFinished && !this.requiresLogin && !this.failed && !this.sharedVisible
      && this.cropTarget === '' && !(this.editorModel.visible || this.scheduleStyleVisible || this.widgetPanelVisible
      || this.sharingModel.visible || this.coupleModel.sheetVisible || this.agendaEditor.visible || this.overlayPickerVisible
      || this.commonFreeVisible || this.deletedVisible || this.dormModel.visible || this.courseLiveView.visible || this.examsVisible);
  }

  private saveGuideSeen(): void {
    const context = AppStorage.get<common.UIAbilityContext>('abilityContext');
    if (!context) return;
    void preferences.getPreferences(context, { name: 'native_schedule_style' }).then(async (prefs) => {
      await prefs.put('guideSeen', SCHEDULE_GUIDE_VERSION);
      await prefs.flush();
    }).catch(() => undefined);
  }

  private openCourseEditor(block?: NativeCourseBlock, day?: number, slot?: number): void {
    if (!this.scheduleStore.result || this.scheduleStore.source === 'graduate') {
      promptAction.showToast({ message: '请先加载本科课表，研究生课表暂不支持个人修改' });
      return;
    }
    this.scheduleStore.detailVisible = false;
    const snapshot = this.scheduleStore.result;
    const revision = this.navigationRevision;
    setTimeout(() => {
      if (this.selectedTab !== 2 || revision !== this.navigationRevision || this.scheduleStore.result !== snapshot) return;
      this.editorModel.open(this.scheduleStore, block, day, slot);
    }, 250);
  }

  @Builder
  private nativePanelSheet() {
    if (this.courseLiveView.visible) {
      CourseLiveViewPanel({ model: this.courseLiveView,
        onCopyToken: (token: string) => promptAction.showToast({ message: !token ? '拿不到推送令牌，检查网络后再试'
          : this.bridge.copyText(token) ? '推送令牌已复制' : '复制失败' }) })
    } else if (this.examsVisible) {
      NativeExamsSheet({ model: this.examsModel })
    } else if (this.widgetPanelVisible) {
      this.widgetSettingsPanel()
    } else if (this.editorModel.visible) {
      NativeCourseEditor({ model: this.editorModel })
    } else if (this.agendaEditor.visible) {
      NativeAgendaEditor({ model: this.agendaEditor, store: this.scheduleStore })
    } else if (this.sharingModel.visible) {
      NativeScheduleSharing({
        model: this.sharingModel,
        semester: this.scheduleStore.prioritySemester(),
        semesterLabel: this.selectedSemesterLabel(),
        canPublish: !!this.scheduleStore.result,
        ownCourseCount: this.ownShareCourseCount(),
        origin: APP_ORIGIN,
        publishBody: (): SharePublishBody => this.sharePublishBody(),
        onOpen: (schedule: SharedSchedule) => this.openSharedSchedule(schedule),
        onCopy: (text: string) => { if (this.bridge.copyText(text)) promptAction.showToast({ message: '已复制，可以发给对方了' }); },
        onSend: (text: string) => this.sendText(text)
      })
    } else if (this.dormModel.visible) {
      NativeDormSheet({ model: this.dormModel, dark: this.scheduleStore.dark,
        publishBody: (): SharePublishBody => this.sharePublishBody() })
    } else if (this.deletedVisible) {
      NativeDeletedCourses({ model: this.deletedEditor, store: this.scheduleStore })
    } else if (this.commonFreeVisible) {
      NativeCommonFree({ store: this.scheduleStore, couple: this.coupleModel, sharing: this.sharingModel,
        onAgenda: this.scheduleStore.agendaAvailable
          ? (date: string, start: string, end: string) => this.agendaEditor.openNew(date, start, false, end) : undefined,
        onDone: () => this.commonFreeVisible = false })
    } else if (this.overlayPickerVisible) {
      NativeOverlayPicker({ couple: this.coupleModel, sharing: this.sharingModel,
        onDone: () => this.overlayPickerVisible = false,
        onOpenSharing: () => { this.overlayPickerVisible = false; setTimeout(() => this.openSharing(), 350); },
        onOpenCouple: () => { this.overlayPickerVisible = false; setTimeout(() => this.coupleModel.open(), 350); } })
    } else if (this.coupleModel.sheetVisible) {
      NativeScheduleCouple({
        model: this.coupleModel,
        dark: this.scheduleStore.dark,
        nowMinutes: this.scheduleStore.nowMinutes,
        origin: APP_ORIGIN,
        onCopy: (text: string) => { if (this.bridge.copyText(text)) promptAction.showToast({ message: '已复制，可以发给 TA 了' }); },
        onSend: (text: string) => this.sendText(text)
      })
    } else {
      this.scheduleStyleSheet()
    }
  }

  @Builder
  private paletteChoices(selected: string, widget: boolean) {
    Scroll() {
      Row({ space: 4 }) {
        ForEach(['color-glass','green','blue','teal','indigo','violet','orange','rose','slate'], (theme: string) => {
          Button() {
            Column({ space: 6 }) {
              Stack() {
                Circle().width(32).height(32).fill(Color.Transparent)
                  .stroke(selected === theme ? $r('app.color.app_accent') : Color.Transparent).strokeWidth(1.5)
                if (theme === 'color-glass') {
                  Column().width(24).height(24).borderRadius(12)
                    .linearGradient({ angle: 135, colors: [['#78C9AF', 0], ['#74A5F5', 0.35], ['#B696E9', 0.65], ['#EC9BB7', 1]] })
                } else {
                  Circle().width(24).height(24).fill(this.widgetThemeColor(theme))
                }
              }.width(36).height(36)
              Text(this.widgetThemeLabel(theme)).fontSize(10)
                .fontColor(selected === theme ? $r('app.color.app_text_primary') : $r('app.color.app_text_secondary'))
            }
          }.type(ButtonType.Normal).width(48).height(64).padding(0).backgroundColor(Color.Transparent)
            .accessibilityText(this.widgetThemeLabel(theme) + '配色').accessibilitySelected(selected === theme)
            .onClick(() => {
              if (widget) { void this.updateWidgetTheme(theme); }
              else { this.scheduleStore.palette = theme; this.saveScheduleStyle(); }
            })
        })
        if (!widget) {
          Button() {
            Column({ space: 6 }) {
              Stack() {
                Circle().width(32).height(32).fill(Color.Transparent)
                  .stroke(scheduleCustomColor(selected) ? $r('app.color.app_accent') : Color.Transparent).strokeWidth(1.5)
                Column().width(24).height(24).borderRadius(12)
                  .sweepGradient({ center: [12, 12], colors: [['#E5484D', 0], ['#F5A524', 0.17], ['#30A46C', 0.33], ['#0091FF', 0.5],
                    ['#6E56CF', 0.67], ['#D6409F', 0.83], ['#E5484D', 1]] })
              }.width(36).height(36)
              Text('自定义').fontSize(10)
                .fontColor(scheduleCustomColor(selected) ? $r('app.color.app_text_primary') : $r('app.color.app_text_secondary'))
            }
          }.type(ButtonType.Normal).width(48).height(64).padding(0).backgroundColor(Color.Transparent)
            .accessibilityText('自定义配色').accessibilitySelected(!!scheduleCustomColor(selected))
            .onClick(() => {
              this.scheduleStore.palette = scheduleCustomPaletteKey(this.customHue, this.customLight);
              this.saveScheduleStyle();
            })
        }
      }.padding({ left: 2, right: 2 })
    }.width('100%').height(70).scrollable(ScrollDirection.Horizontal).scrollBar(BarState.Off)
  }

  @Builder
  private scheduleStyleSheet() {
    Scroll() {
      Column({ space: 20 }) {
        Text('课表样式').fontSize(22).fontWeight(FontWeight.Bold).fontColor($r('app.color.app_text_primary')).width('100%')
        Column({ space: 10 }) {
          Row({ space: 12 }) {
            Stack() {
            SymbolGlyph(this.scheduleStore.defaultView === 'day' ? $r('sys.symbol.list_bullet')
              : this.scheduleStore.defaultView === 'month' ? $r('sys.symbol.calendar')
              : this.scheduleStore.defaultView === 'week' ? $r('sys.symbol.square_grid_2x2') : $r('sys.symbol.clock'))
              .fontSize(18).fontColor([Color.White])
            }.width(32).height(32).borderRadius(9).backgroundColor('#2563EB')
            Column({ space: 2 }) {
              Text('打开课表时先看').fontSize(16).fontWeight(600).fontColor($r('app.color.app_text_primary')).width('100%')
              Text(this.scheduleStore.defaultView === 'day' ? '按时间查看一天的课程和日程。'
                : this.scheduleStore.defaultView === 'month' ? '按月查看安排，再点进某一天。'
                : this.scheduleStore.defaultView === 'week' ? '并排查看一周课程，方便找空档。' : '上次离开时看的是哪个，就打开哪个。')
                .fontSize(12).fontColor($r('app.color.app_text_secondary')).width('100%')
            }.layoutWeight(1)
          }.width('100%')
          Row({ space: 2 }) {
            ForEach(['', 'day', 'week', 'month'], (mode: string) => {
              Text(mode === 'day' ? '日' : mode === 'month' ? '月' : mode === 'week' ? '周' : '上次的')
                .fontSize(13).layoutWeight(1).height(30).textAlign(TextAlign.Center).borderRadius(8)
                .fontWeight(this.scheduleStore.defaultView === mode ? 600 : 400)
                .fontColor(this.scheduleStore.defaultView === mode ? $r('app.color.app_text_primary') : $r('app.color.app_text_secondary'))
                .backgroundColor(this.scheduleStore.defaultView === mode ? $r('app.color.app_surface') : Color.Transparent)
                .id('default-view-' + (mode || 'last')).accessibilitySelected(this.scheduleStore.defaultView === mode)
                .onClick(() => { this.scheduleStore.defaultView = mode; this.saveScheduleStyle(); })
            }, (mode: string) => mode)
          }.width('100%').padding(2).borderRadius(10).backgroundColor($r('app.color.app_divider'))
        }.width('100%').padding(14).borderRadius(16).backgroundColor($r('app.color.app_control'))
        Column({ space: 8 }) {
          Text('课表风格').fontSize(14).fontWeight(FontWeight.Medium).fontColor($r('app.color.app_text_primary')).width('100%')
          Column() {
            ForEach(SCHEDULE_STYLES, (style: string, index: number) => {
              Row({ space: 12 }) {
                Column({ space: 3 }) {
                  Text(scheduleStyleTitle(style)).fontSize(16).fontWeight(600).fontColor($r('app.color.app_text_primary')).width('100%')
                  Text(scheduleStyleSubtitle(style)).fontSize(12).fontColor($r('app.color.app_text_secondary')).width('100%')
                }.layoutWeight(1)
                if (this.scheduleStore.visualStyle === style) {
                  SymbolGlyph($r('sys.symbol.checkmark_circle_fill')).fontSize(20).fontColor([$r('app.color.app_accent')])
                }
              }.width('100%').padding({ left: 14, right: 14, top: 10, bottom: 10 })
                .border({ width: { top: index > 0 ? 0.5 : 0 }, color: $r('app.color.app_divider') })
                .accessibilityGroup(true).accessibilityText(scheduleStyleTitle(style) + '，' + scheduleStyleSubtitle(style))
                .accessibilitySelected(this.scheduleStore.visualStyle === style)
                .onClick(() => { this.scheduleStore.visualStyle = style; this.saveScheduleStyle(); })
            }, (style: string) => style)
          }.width('100%').borderRadius(16).backgroundColor($r('app.color.app_control')).clip(true)
          Text('课表风格不改变课程数据、课程配色或背景图片。').fontSize(12).fontColor($r('app.color.app_text_tertiary')).width('100%')
        }.width('100%')
        Column({ space: 8 }) {
          Text('课程格子').fontSize(14).fontWeight(FontWeight.Medium).fontColor($r('app.color.app_text_primary')).width('100%')
        Column() {
          Row({ space: 12 }) {
            Text('格子高度').fontSize(16).fontColor($r('app.color.app_text_primary')).layoutWeight(1)
            Text(this.scheduleStore.rowHeight + '%').fontSize(13).fontColor($r('app.color.app_text_secondary'))
          }.width('100%').padding({ left: 14, right: 14, top: 10 })
          Slider({ value: this.scheduleStore.rowHeight, min: SCHEDULE_ROW_HEIGHT_MIN, max: SCHEDULE_ROW_HEIGHT_MAX, step: SCHEDULE_ROW_HEIGHT_STEP })
            .selectedColor($r('app.color.app_accent')).width('100%').padding({ left: 8, right: 8 })
            .accessibilityText('格子高度')
            .onChange((value: number) => { this.scheduleStore.rowHeight = scheduleNormalizedRowHeight(value); this.saveScheduleStyle(); })
          Row({ space: 12 }) {
            Text('文字大小').fontSize(16).fontColor($r('app.color.app_text_primary')).layoutWeight(1)
            Row({ space: 2 }) {
              ForEach(['small', 'standard', 'large'], (size: string) => {
                Button(size === 'small' ? '小' : size === 'large' ? '大' : '标准').type(ButtonType.Normal).height(30).borderRadius(8)
                  .padding({ left: 14, right: 14 }).fontSize(13)
                  .fontWeight(this.scheduleStore.textSize === size ? 600 : 400)
                  .fontColor(this.scheduleStore.textSize === size ? $r('app.color.app_accent') : $r('app.color.app_text_secondary'))
                  .backgroundColor(this.scheduleStore.textSize === size ? $r('app.color.app_surface') : Color.Transparent)
                  .accessibilitySelected(this.scheduleStore.textSize === size)
                  .onClick(() => { this.scheduleStore.textSize = size; this.saveScheduleStyle(); })
              }, (size: string) => size)
            }.padding(2).borderRadius(10).backgroundColor($r('app.color.app_divider'))
          }.width('100%').padding({ left: 14, right: 14, top: 8, bottom: 8 })
            .border({ width: { top: 0.5 }, color: $r('app.color.app_divider') })
          Row({ space: 12 }) {
            Text('紧凑排版').fontSize(16).fontColor($r('app.color.app_text_primary')).layoutWeight(1)
            Toggle({ type: ToggleType.Switch, isOn: this.scheduleStore.compactLayout }).selectedColor($r('app.color.app_accent'))
              .accessibilityText('紧凑排版')
              .onChange((value: boolean) => { this.scheduleStore.compactLayout = value; this.saveScheduleStyle(); })
          }.width('100%').padding({ left: 14, right: 14, top: 8, bottom: 8 })
            .border({ width: { top: 0.5 }, color: $r('app.color.app_divider') })
          Row({ space: 12 }) {
            Text('显示老师').fontSize(16).fontColor($r('app.color.app_text_primary')).layoutWeight(1)
            Toggle({ type: ToggleType.Switch, isOn: this.scheduleStore.showTeacher }).selectedColor($r('app.color.app_accent'))
              .accessibilityText('显示老师')
              .onChange((value: boolean) => { this.scheduleStore.showTeacher = value; this.saveScheduleStyle(); })
          }.width('100%').padding({ left: 14, right: 14, top: 8, bottom: 8 })
            .border({ width: { top: 0.5 }, color: $r('app.color.app_divider') })
          Row({ space: 12 }) {
            Text('显示非本周课程').fontSize(16).fontColor($r('app.color.app_text_primary')).layoutWeight(1)
            Toggle({ type: ToggleType.Switch, isOn: this.scheduleStore.showOffWeek }).selectedColor($r('app.color.app_accent'))
              .accessibilityText('显示非本周课程')
              .onChange((value: boolean) => { this.scheduleStore.showOffWeek = value; this.saveScheduleStyle(); })
          }.width('100%').padding({ left: 14, right: 14, top: 8, bottom: 8 })
            .border({ width: { top: 0.5 }, color: $r('app.color.app_divider') })
          Text('本周不上的课淡显在空着的节次里。').fontSize(12).fontColor($r('app.color.app_text_secondary'))
            .width('100%').padding({ left: 14, right: 14, bottom: 10 })
        }.width('100%').borderRadius(16).backgroundColor($r('app.color.app_control')).clip(true)
        }.width('100%')
        Column({ space: 8 }) {
          Text('课表网格').fontSize(14).fontWeight(FontWeight.Medium).fontColor($r('app.color.app_text_primary')).width('100%')
        Column() {
          Row({ space: 12 }) {
            Text('显示节次时间').fontSize(16).fontColor($r('app.color.app_text_primary')).layoutWeight(1)
            Toggle({ type: ToggleType.Switch, isOn: this.scheduleStore.showSlotTime }).selectedColor($r('app.color.app_accent'))
              .accessibilityText('显示节次时间')
              .onChange((value: boolean) => { this.scheduleStore.showSlotTime = value; this.saveScheduleStyle(); })
          }.width('100%').padding({ left: 14, right: 14, top: 8, bottom: 8 })
          Row({ space: 12 }) {
            Text('高亮当前节次').fontSize(16).fontColor($r('app.color.app_text_primary')).layoutWeight(1)
            Toggle({ type: ToggleType.Switch, isOn: this.scheduleStore.showNowIndicator }).selectedColor($r('app.color.app_accent'))
              .accessibilityText('高亮当前节次')
              .onChange((value: boolean) => { this.scheduleStore.showNowIndicator = value; this.saveScheduleStyle(); })
          }.width('100%').padding({ left: 14, right: 14, top: 8, bottom: 8 })
            .border({ width: { top: 0.5 }, color: $r('app.color.app_divider') })
          Row({ space: 12 }) {
            Text('显示回到本周按钮').fontSize(16).fontColor($r('app.color.app_text_primary')).layoutWeight(1)
            Toggle({ type: ToggleType.Switch, isOn: this.scheduleStore.showBackToWeek }).selectedColor($r('app.color.app_accent'))
              .accessibilityText('显示回到本周按钮')
              .onChange((value: boolean) => { this.scheduleStore.showBackToWeek = value; this.saveScheduleStyle(); })
          }.width('100%').padding({ left: 14, right: 14, top: 8, bottom: 8 })
            .border({ width: { top: 0.5 }, color: $r('app.color.app_divider') })
          Row({ space: 12 }) {
            Text('显示周六').fontSize(16).fontColor($r('app.color.app_text_primary')).layoutWeight(1)
            Toggle({ type: ToggleType.Switch, isOn: this.scheduleStore.showSaturday }).selectedColor($r('app.color.app_accent'))
              .accessibilityText('显示周六')
              .onChange((value: boolean) => { this.scheduleStore.showSaturday = value; this.saveScheduleStyle(); })
          }.width('100%').padding({ left: 14, right: 14, top: 8, bottom: 8 })
            .border({ width: { top: 0.5 }, color: $r('app.color.app_divider') })
          Row({ space: 12 }) {
            Text('显示周日').fontSize(16).fontColor($r('app.color.app_text_primary')).layoutWeight(1)
            Toggle({ type: ToggleType.Switch, isOn: this.scheduleStore.showSunday }).selectedColor($r('app.color.app_accent'))
              .accessibilityText('显示周日')
              .onChange((value: boolean) => { this.scheduleStore.showSunday = value; this.saveScheduleStyle(); })
          }.width('100%').padding({ left: 14, right: 14, top: 8, bottom: 8 })
            .border({ width: { top: 0.5 }, color: $r('app.color.app_divider') })
          Text('关闭后，周六、周日有课或调休时仍会显示。').fontSize(12).fontColor($r('app.color.app_text_secondary'))
            .width('100%').padding({ left: 14, right: 14, bottom: 10 })
          Row({ space: 12 }) {
            Text('周日排在首列').fontSize(16).fontColor($r('app.color.app_text_primary')).layoutWeight(1)
            Toggle({ type: ToggleType.Switch, isOn: this.scheduleStore.sundayFirst }).selectedColor($r('app.color.app_accent'))
              .accessibilityText('周日排在首列').enabled(this.scheduleStore.showSunday)
              .onChange((value: boolean) => { this.scheduleStore.sundayFirst = value; this.saveScheduleStyle(); })
          }.width('100%').padding({ left: 14, right: 14, top: 8, bottom: 8 })
            .border({ width: { top: 0.5 }, color: $r('app.color.app_divider') })
          Text('第一列是周一前一天的那个周日。').fontSize(12).fontColor($r('app.color.app_text_secondary'))
            .width('100%').padding({ left: 14, right: 14, bottom: 10 })
        }.width('100%').borderRadius(16).backgroundColor($r('app.color.app_control')).clip(true)
          Button('恢复默认').height(40).width('100%').fontSize(13)
            .fontColor($r('app.color.app_text_secondary')).backgroundColor(Color.Transparent)
            .enabled(!this.scheduleStore.displayIsDefault())
            .onClick(() => { this.scheduleStore.resetDisplay(); this.saveScheduleStyle(); })
        }.width('100%')
        if (this.coupleModel.together()) {
          // 情侣课表或叠加课表在用时才有这一项：周视图并排还是合并。
          Column() {
            CoupleWeekLayoutRow({ model: this.coupleModel })
          }.width('100%').padding({ left: 14, right: 14 }).borderRadius(16).backgroundColor($r('app.color.app_control'))
        }
        Column({ space: 8 }) {
          Text('课程配色').fontSize(14).fontWeight(FontWeight.Medium).fontColor($r('app.color.app_text_primary')).width('100%')
          this.paletteChoices(this.scheduleStore.palette, false)
          if (scheduleCustomColor(this.scheduleStore.palette)) {
            Column() {
              Row({ space: 12 }) {
                Text('色相').fontSize(15).fontColor($r('app.color.app_text_primary')).layoutWeight(1)
                Circle().width(18).height(18).fill(scheduleCustomColor(this.scheduleStore.palette))
              }.width('100%').padding({ left: 14, right: 14, top: 10 })
              Slider({ value: this.customHue, min: 0, max: 359, step: 1 })
                .selectedColor(scheduleCustomColor(this.scheduleStore.palette)).width('100%').padding({ left: 8, right: 8 })
                .accessibilityText('自定义颜色的色相')
                .onChange((value: number) => this.pickCustomColor(value, this.customLight))
              Text('深浅').fontSize(15).fontColor($r('app.color.app_text_primary')).width('100%').padding({ left: 14, right: 14 })
              Slider({ value: this.customLight, min: 22, max: 58, step: 1 })
                .selectedColor(scheduleCustomColor(this.scheduleStore.palette)).width('100%').padding({ left: 8, right: 8, bottom: 6 })
                .accessibilityText('自定义颜色的深浅')
                .onChange((value: number) => this.pickCustomColor(this.customHue, value))
            }.width('100%').borderRadius(16).backgroundColor($r('app.color.app_control')).clip(true)
            Text('自定义颜色只保存在本机。').fontSize(12).fontColor($r('app.color.app_text_tertiary')).width('100%')
          }
        }.width('100%')
        if (this.scheduleStore.calendar?.adjustments?.length) {
          Column({ space: 8 }) {
            Text('假期与调休').fontSize(14).fontWeight(FontWeight.Medium).fontColor($r('app.color.app_text_primary')).width('100%')
            Column() {
              Row({ space: 12 }) {
                SymbolGlyph($r('sys.symbol.calendar')).fontSize(18).fontColor([$r('app.color.app_accent')])
                Text('查看生效安排').fontSize(16).fontColor($r('app.color.app_text_primary')).layoutWeight(1)
                Text(scheduleAdjustmentRows(this.scheduleStore.calendar?.adjustments ?? []).length + ' 天').fontSize(13)
                  .fontColor($r('app.color.app_text_secondary'))
                SymbolGlyph(this.adjustmentsOpen ? $r('sys.symbol.chevron_up') : $r('sys.symbol.chevron_down')).fontSize(14)
                  .fontColor([$r('app.color.app_text_tertiary')])
              }.width('100%').padding({ left: 14, right: 14, top: 12, bottom: 12 })
                .accessibilityGroup(true).accessibilityText('查看生效安排').id('style-adjustments')
                .onClick(() => this.adjustmentsOpen = !this.adjustmentsOpen)
              if (this.adjustmentsOpen) {
                ForEach(scheduleAdjustmentRows(this.scheduleStore.calendar?.adjustments ?? []), (row: ScheduleAdjustmentRow) => {
                  Row({ space: 12 }) {
                    Text(row.kind === 'off' ? '休' : '班').fontSize(11).fontWeight(FontWeight.Bold).fontColor('#FFFFFF')
                      .width(22).height(22).textAlign(TextAlign.Center).borderRadius(6)
                      .backgroundColor(row.kind === 'off' ? '#16A34A' : '#DC2626')
                    Text(row.label).fontSize(15).fontColor($r('app.color.app_text_primary'))
                    Text(row.detail).fontSize(13).fontColor($r('app.color.app_text_secondary')).layoutWeight(1)
                      .textAlign(TextAlign.End).maxLines(2)
                  }.width('100%').padding({ left: 14, right: 14, top: 9, bottom: 9 })
                    .border({ width: { top: 0.5 }, color: $r('app.color.app_divider') })
                    .accessibilityGroup(true).accessibilityText((row.kind === 'off' ? '放假 ' : '补班 ') + row.label + '，' + row.detail)
                }, (row: ScheduleAdjustmentRow) => row.date)
              }
            }.width('100%').borderRadius(16).backgroundColor($r('app.color.app_control')).clip(true)
            Text('本学期课表采用的放假和调休安排，只能查看。').fontSize(12).fontColor($r('app.color.app_text_tertiary')).width('100%')
          }.width('100%')
        }
        Column({ space: 12 }) {
          Text('背景图片').fontSize(14).fontWeight(FontWeight.Medium).fontColor($r('app.color.app_text_primary')).width('100%')
          Column() {
            this.backgroundRow('浅色背景', false)
            Divider().color($r('app.color.app_divider')).margin({ left: 14 })
            this.backgroundRow('深色背景', true)
          }.width('100%').borderRadius(16).backgroundColor($r('app.color.app_control')).clip(true)
          Text('深色背景不设时，深色模式也用浅色背景。照片只保存在本机。').fontSize(12)
            .fontColor($r('app.color.app_text_tertiary')).width('100%')
          if (this.scheduleStore.backgroundPath) {
            // 浅色、深色各自的浓淡（iOS 4.22）；深色没调过时跟浅色一样。
            Text('浅色模式下背景可见度').fontSize(13).fontColor($r('app.color.app_text_secondary')).width('100%')
            Slider({ value: this.scheduleStore.backgroundOpacity * 100, min: 5, max: 35, step: 1 })
              .selectedColor($r('app.color.app_accent')).accessibilityText('浅色模式下背景可见度')
              .onChange((value: number) => { this.scheduleStore.backgroundOpacity = value / 100; this.saveScheduleStyle(); })
            Text('深色模式下背景可见度').fontSize(13).fontColor($r('app.color.app_text_secondary')).width('100%')
            Slider({ value: (this.scheduleStore.backgroundDarkOpacity >= 0 ? this.scheduleStore.backgroundDarkOpacity
              : this.scheduleStore.backgroundOpacity) * 100, min: 5, max: 35, step: 1 })
              .selectedColor($r('app.color.app_accent')).accessibilityText('深色模式下背景可见度')
              .onChange((value: number) => { this.scheduleStore.backgroundDarkOpacity = value / 100; this.saveScheduleStyle(); })
          }
        }.width('100%')
      }.width('100%').padding({ left: 20, right: 20, top: 32, bottom: 40 })
    }.height('100%').width('100%').scrollBar(BarState.Off).backgroundColor($r('app.color.app_surface'))
  }

  // 上课闹钟: off, or one of the leads. Short labels, so 「1.5小时」 fits a fifth of a phone's width on one line.
  @Builder
  private alarmRow(title: string, leads: number[], value: number, morning: boolean) {
    Column({ space: 8 }) {
      Text(title + '，提前多久响').fontSize(15).fontColor($r('app.color.app_text_primary')).width('100%')
      Row({ space: 2 }) {
        ForEach([0].concat(leads), (lead: number) => {
          Text(lead ? alarmSegmentText(lead) : '关')
            .fontSize(12).layoutWeight(1).height(30).textAlign(TextAlign.Center).borderRadius(8)
            .fontColor(lead === value ? $r('app.color.app_text_primary') : $r('app.color.app_text_secondary'))
            .backgroundColor(lead === value ? $r('app.color.app_surface') : Color.Transparent)
            .id((morning ? 'alarm-morning-' : 'alarm-nap-') + lead)
            .onClick(() => {
              if (morning) this.scheduleStore.alarmMorning = lead; else this.scheduleStore.alarmNap = lead;
              this.saveScheduleStyle();
              this.refreshClassAlarms();
            })
        }, (lead: number) => String(lead))
      }.width('100%').padding(2).borderRadius(10).backgroundColor($r('app.color.app_divider'))
    }.width('100%').padding({ left: 14, right: 14, top: 10, bottom: 10 })
  }

  @Builder
  private alarmCardHead(title: string, detail: string, icon: Resource, tint: string) {
    Row({ space: 12 }) {
      Stack() {
        SymbolGlyph(icon).fontSize(18).fontColor([Color.White])
      }.width(32).height(32).borderRadius(9).backgroundColor(tint)
      Column({ space: 2 }) {
        Text(title).fontSize(16).fontWeight(600).fontColor($r('app.color.app_text_primary')).width('100%')
        Text(detail).fontSize(12).fontColor($r('app.color.app_text_secondary')).width('100%')
      }.layoutWeight(1)
    }.width('100%').padding({ left: 14, right: 14, top: 12 })
  }

  // 「没课」: a day with no class in this half of the day rings at a set time, or not at all.
  @Builder
  private alarmFreeRow(title: string, times: number[], value: number, morning: boolean) {
    Column({ space: 8 }) {
      Text(title + '，几点响').fontSize(15).fontColor($r('app.color.app_text_primary')).width('100%')
      Row({ space: 2 }) {
        ForEach([-1].concat(times), (time: number) => {
          Text(time < 0 ? '不响' : alarmClockText(time))
            .fontSize(12).layoutWeight(1).height(30).textAlign(TextAlign.Center).borderRadius(8)
            .fontColor(time === value ? $r('app.color.app_text_primary') : $r('app.color.app_text_secondary'))
            .backgroundColor(time === value ? $r('app.color.app_surface') : Color.Transparent)
            .id((morning ? 'alarm-morning-free-' : 'alarm-nap-free-') + time)
            .onClick(() => {
              if (morning) this.scheduleStore.alarmMorningFree = time; else this.scheduleStore.alarmNapFree = time;
              this.saveScheduleStyle();
              this.refreshClassAlarms();
            })
        }, (time: number) => String(time))
      }.width('100%').padding(2).borderRadius(10).backgroundColor($r('app.color.app_divider'))
    }.width('100%').padding({ left: 14, right: 14, top: 4, bottom: 10 })
      .border({ width: { top: 0.5 }, color: $r('app.color.app_divider') })
  }

  // One appearance's photo: choose, frame (调整范围) or remove. The dark one needs a light one first.
  @Builder
  private backgroundRow(title: string, dark: boolean) {
    Row({ space: 8 }) {
      Column({ space: 2 }) {
        Text(title).fontSize(15).fontColor($r('app.color.app_text_primary')).width('100%')
        Text((dark ? this.scheduleStore.backgroundDarkPath : this.scheduleStore.backgroundPath)
          ? ((dark ? this.scheduleStore.backgroundDarkCrop : this.scheduleStore.backgroundCrop) ? '已设置 · 自定范围' : '已设置 · 铺满屏幕')
          : (dark ? '用浅色背景' : '未设置')).fontSize(12).fontColor($r('app.color.app_text_secondary')).width('100%')
      }.layoutWeight(1)
      if (dark ? this.scheduleStore.backgroundDarkPath : this.scheduleStore.backgroundPath) {
        Text('调整范围').fontSize(13).fontColor($r('app.color.app_accent')).padding(6).id(dark ? 'background-crop-dark' : 'background-crop-light')
          .onClick(() => this.openBackgroundCrop(dark))
        Text('移除').fontSize(13).fontColor('#B42318').padding(6)
          .onClick(() => this.removeScheduleBackground(dark))
      }
      Text('选择').fontSize(13).fontWeight(600).fontColor($r('app.color.app_accent')).padding(6)
        .enabled(!dark || !!this.scheduleStore.backgroundPath).opacity(!dark || this.scheduleStore.backgroundPath ? 1 : 0.4)
        .id(dark ? 'background-choose-dark' : 'background-choose-light')
        .onClick(() => { void this.chooseScheduleBackground(dark); })
    }.width('100%').padding({ left: 14, right: 8, top: 10, bottom: 10 })
  }

  // 调整范围 covers the screen; the style sheet steps aside while it is open and comes back after.
  private openBackgroundCrop(dark: boolean): void {
    this.scheduleStyleVisible = false;
    setTimeout(() => { this.cropTarget = dark ? 'dark' : 'light'; this.updateSystemBars(); }, 350);
  }

  private finishBackgroundCrop(crop: string | undefined): void {
    if (crop !== undefined) {
      if (this.cropTarget === 'dark') this.scheduleStore.backgroundDarkCrop = crop;
      else this.scheduleStore.backgroundCrop = crop;
      this.saveScheduleStyle();
    }
    this.cropTarget = '';
    this.updateSystemBars();
    setTimeout(() => this.scheduleStyleVisible = true, 350);
  }

  @Builder
  private backgroundCropCover() {
    NativeBackgroundCrop({ path: this.cropTarget === 'dark' ? this.scheduleStore.backgroundDarkPath : this.scheduleStore.backgroundPath,
      crop: this.cropTarget === 'dark' ? this.scheduleStore.backgroundDarkCrop : this.scheduleStore.backgroundCrop,
      aspect: this.screenAspect(),
      onDone: (crop: string) => this.finishBackgroundCrop(crop), onCancel: () => this.finishBackgroundCrop(undefined) })
  }

  // Width over height of what the photo covers: the whole screen, status bar and tab bar included.
  private screenAspect(): number {
    try {
      const shown = display.getDefaultDisplaySync();
      return shown.height > 0 ? shown.width / shown.height : 0.46;
    } catch (_) {
      return 0.46;
    }
  }

  private pickCustomColor(hue: number, lightness: number): void {
    this.customHue = Math.round(hue);
    this.customLight = Math.round(lightness);
    this.scheduleStore.palette = scheduleCustomPaletteKey(this.customHue, this.customLight);
    this.saveScheduleStyle();
  }

  private saveScheduleStyle(): void {
    const context = AppStorage.get<common.UIAbilityContext>('abilityContext');
    if (!context) return;
    void preferences.getPreferences(context, { name: 'native_schedule_style' }).then(async (prefs) => {
      await prefs.put('palette', this.scheduleStore.palette);
      await prefs.put('background', this.scheduleStore.backgroundPath);
      await prefs.put('backgroundDark', this.scheduleStore.backgroundDarkPath);
      await prefs.put('crop', this.scheduleStore.backgroundCrop);
      await prefs.put('cropDark', this.scheduleStore.backgroundDarkCrop);
      await prefs.put('opacity', this.scheduleStore.backgroundOpacity);
      await prefs.put('opacityDark', this.scheduleStore.backgroundDarkOpacity);
      await prefs.put('defaultView', this.scheduleStore.defaultView);
      await prefs.put('customHue', this.customHue);
      await prefs.put('customLight', this.customLight);
      await prefs.put('style', this.scheduleStore.visualStyle);
      await prefs.put('saturday', this.scheduleStore.showSaturday);
      await prefs.put('sunday', this.scheduleStore.showSunday);
      await prefs.put('sundayFirst', this.scheduleStore.sundayFirst);
      await prefs.put('rowHeight', this.scheduleStore.rowHeight);
      await prefs.put('textSize', this.scheduleStore.textSize);
      await prefs.put('compact', this.scheduleStore.compactLayout);
      await prefs.put('teacher', this.scheduleStore.showTeacher);
      await prefs.put('offWeek', this.scheduleStore.showOffWeek);
      await prefs.put('slotTime', this.scheduleStore.showSlotTime);
      await prefs.put('backToWeek', this.scheduleStore.showBackToWeek);
      await prefs.put('now', this.scheduleStore.showNowIndicator);
      await prefs.put('alarmMorning', this.scheduleStore.alarmMorning);
      await prefs.put('alarmNap', this.scheduleStore.alarmNap);
      await prefs.put('alarmMorningFree', this.scheduleStore.alarmMorningFree);
      await prefs.put('alarmNapFree', this.scheduleStore.alarmNapFree);
      await prefs.put('alarmHolidays', this.scheduleStore.alarmHolidays);
      await prefs.flush();
    }).catch(() => promptAction.showToast({ message: '样式保存失败，请重试' }));
  }

  // Removing the light photo takes the dark one along: a dark photo needs a light one to fall back on.
  private removeScheduleBackground(dark: boolean = false): void {
    const gone: string[] = dark ? [this.scheduleStore.backgroundDarkPath]
      : [this.scheduleStore.backgroundPath, this.scheduleStore.backgroundDarkPath];
    if (!dark) { this.scheduleStore.backgroundPath = ''; this.scheduleStore.backgroundCrop = ''; }
    this.scheduleStore.backgroundDarkPath = '';
    this.scheduleStore.backgroundDarkCrop = '';
    this.saveScheduleStyle();
    gone.forEach((previous: string) => this.deleteBackgroundFile(previous));
  }

  private deleteBackgroundFile(previous: string): void {
    const context = AppStorage.get<common.UIAbilityContext>('abilityContext');
    if (!context) return;
    const prefix = `file://${context.filesDir}/schedule-background-`;
    if (previous.startsWith(prefix) && /^\d+\.jpg$/.test(previous.substring(prefix.length))) {
      try { fs.unlinkSync(previous.substring(7)); } catch (_) {}
    }
  }

  private async chooseScheduleBackground(dark: boolean = false): Promise<void> {
    const context = AppStorage.get<common.UIAbilityContext>('abilityContext');
    if (!context) return;
    try {
      const photoPicker = new photoAccessHelper.PhotoViewPicker();
      const options = new photoAccessHelper.PhotoSelectOptions();
      options.MIMEType = photoAccessHelper.PhotoViewMIMETypes.IMAGE_TYPE;
      options.maxSelectNumber = 1;
      const selected = await photoPicker.select(options);
      if (!selected.photoUris.length) return;
      const source = fs.openSync(selected.photoUris[0], fs.OpenMode.READ_ONLY);
      const target = `${context.filesDir}/schedule-background-${Date.now()}.jpg`;
      try {
        if (fs.statSync(source.fd).size > 15 * 1024 * 1024) throw new Error('请选择小于 15 MB 的背景图片');
        fs.copyFileSync(source.fd, target);
      } finally { fs.closeSync(source); }
      const previous = dark ? this.scheduleStore.backgroundDarkPath : this.scheduleStore.backgroundPath;
      if (dark) { this.scheduleStore.backgroundDarkPath = `file://${target}`; this.scheduleStore.backgroundDarkCrop = ''; }
      else { this.scheduleStore.backgroundPath = `file://${target}`; this.scheduleStore.backgroundCrop = ''; }
      this.saveScheduleStyle();
      this.deleteBackgroundFile(previous);
      // Straight on to framing the new photo.
      this.openBackgroundCrop(dark);
    } catch (error) {
      promptAction.showToast({ message: error instanceof Error ? error.message : '图片读取失败' });
    }
  }

  private chooseAppearance(): void {
    void promptAction.showActionMenu({
      title: '应用外观', buttons: [
        { text: '跟随系统', color: '#168776' },
        { text: '浅色', color: '#168776' },
        { text: '深色', color: '#168776' }
      ]
    }).then((result) => this.applyAppearance(['system', 'light', 'dark'][result.index], true))
      .catch(() => undefined);
  }

  private handleHeaderAction(action: string): void {
    const roots: string[] = ['/home', '/jwxt', '/schedule', '/services', '/profile'];
    if (action === 'home') { this.selectTab(0); return; }
    if (action === 'refresh') {
      this.controller.refresh();
      return;
    }
    const root = roots[this.selectedTab] || '/home';
    // The site's own app handles the header through its router. A page outside it (药苑之声 is a
    // separate app) has no such handler, so the header acts there by loading site routes: back
    // steps through that page's own history and leaves from its first page.
    const script = `
      (() => {
        const action = ${JSON.stringify(action)};
        const root = ${JSON.stringify(root)};
        if (typeof window.CPUHarmonyHeaderAction === 'function') {
          window.CPUHarmonyHeaderAction(action, root);
          return 'handled';
        }
        if (action === 'back') {
          const back = window.history.state?.back;
          if (typeof back === 'string' && back) window.history.back();
          else location.assign(root);
          return 'handled';
        }
        if (action === 'messages') { location.assign('/messages'); return 'handled'; }
        if (action === 'login') { location.assign('/login'); return 'handled'; }
        return 'outside';
      })();
    `;
    void this.controller.runJavaScript(script).then((result: string) => {
      if (action === 'more' && result.includes('outside')) this.showOutsidePageMenu(root);
    }).catch(() => promptAction.showToast({ message: '页面尚未就绪，请重试' }));
  }

  // 「更多」on a page outside the site's own app, where the site's drawer does not exist.
  private showOutsidePageMenu(root: string): void {
    const names: string[] = ['首页', '教务', '课表', '服务', '我的'];
    promptAction.showActionMenu({
      title: '更多',
      buttons: [
        { text: '刷新页面', color: '#168776' },
        { text: '返回' + (names[this.selectedTab] || '首页'), color: '#168776' },
        { text: '消息', color: '#168776' },
        { text: '回到首页', color: '#168776' }
      ]
    }).then((result) => {
      if (result.index === 0) this.controller.refresh();
      else if (result.index === 1) this.selectTab(this.selectedTab, root);
      else if (result.index === 2) this.selectTab(this.selectedTab, '/messages');
      else if (result.index === 3) this.selectTab(0);
    }).catch(() => undefined);
  }

  private applyAppearance(value: string, updateWeb: boolean): void {
    const mode = value === 'dark' || value === 'light' ? value : 'system';
    const context = AppStorage.get<common.UIAbilityContext>('abilityContext');
    if (!context) return;
    this.appearanceMode = mode;
    if (this.appliedAppearanceMode !== mode) {
      this.appliedAppearanceMode = mode;
      context.getApplicationContext().setColorMode(mode === 'dark' ? ConfigurationConstant.ColorMode.COLOR_MODE_DARK :
        mode === 'light' ? ConfigurationConstant.ColorMode.COLOR_MODE_LIGHT : ConfigurationConstant.ColorMode.COLOR_MODE_NOT_SET);
    }
    const dark = mode === 'dark' || (mode === 'system' && context.config.colorMode === ConfigurationConstant.ColorMode.COLOR_MODE_DARK);
    this.scheduleStore.dark = dark;
    this.sharedStore.dark = dark;
    this.updateSystemBars();
    void preferences.getPreferences(context, { name: 'native_appearance' }).then(async (prefs) => {
      await prefs.put('mode', mode);
      await prefs.flush();
    }).catch(() => undefined);
    if (updateWeb) {
      const encodedMode = JSON.stringify(mode);
      void this.controller.runJavaScript(`document.getElementById('app')?.__vue_app__?.config?.globalProperties?.$pinia?._s?.get('appearance')?.setMode(${encodedMode});`)
        .catch(() => undefined);
    }
  }

  // 分享课表图片 (iOS 4.22): the view on screen comes first, the day in the day view and the week otherwise.
  private shareSchedule(): void {
    if (!this.scheduleStore.result) {
      promptAction.showToast({ message: '请先加载课表' });
      return;
    }
    const date = shareDayDate(this.scheduleStore);
    const week: promptAction.Button = { text: '这一周', color: '#168776' };
    const day: promptAction.Button = { text: `这一天（${occurrenceDateText(date)}）`, color: '#168776' };
    const buttons: [promptAction.Button, promptAction.Button?] = !date ? [week]
      : this.scheduleStore.viewMode === 'day' ? [day, week] : [week, day];
    promptAction.showActionMenu({ title: '分享课表图片', buttons })
      .then((result: promptAction.ActionMenuSuccessResponse) => {
        if (buttons[result.index] === week) void this.shareWeekImage();
        else if (date) void this.shareDayCard(date);
      }).catch(() => undefined);
  }

  @Builder
  private shareCardBuilder() {
    dayShareCard(this.shareCard)
  }

  @Builder
  private weekShareBuilder() {
    if (this.weekShare) weekShareImage(this.weekShare)
  }

  private async shareDayCard(date: string): Promise<void> {
    const context = AppStorage.get<common.UIAbilityContext>('abilityContext');
    if (!context) return;
    this.shareCard = dayShareCardData(this.scheduleStore, date, '拾间课表');
    const message = await shareSnapshotImage(context, this.getUIContext(), () => { this.shareCardBuilder() }, `拾间课表-${date}-日课表.png`);
    if (message) promptAction.showToast({ message });
  }

  private async shareWeekImage(): Promise<void> {
    const context = AppStorage.get<common.UIAbilityContext>('abilityContext');
    const data = weekShareData(this.scheduleStore, '拾间课表');
    if (!context || !data) return;
    this.weekShare = data;
    const message = await shareSnapshotImage(context, this.getUIContext(), () => { this.weekShareBuilder() },
      `拾间课表-第${data.store.selectedWeek}周-周课表.png`);
    if (message) promptAction.showToast({ message });
  }

  // 导出日历文件: the week on screen, or the whole term (which the system calendar can import).
  private chooseCalendarExport(): void {
    promptAction.showActionMenu({ title: '导出日历文件', buttons: [
      { text: `这一周（第 ${this.scheduleStore.selectedWeek} 周）`, color: '#168776' },
      { text: '整学期', color: '#168776' }
    ] }).then((result: promptAction.ActionMenuSuccessResponse) => { void this.exportSchedule(result.index === 1); })
      .catch(() => undefined);
  }

  private async exportSchedule(wholeTerm: boolean = false): Promise<void> {
    const context = AppStorage.get<common.UIAbilityContext>('abilityContext');
    if (!context || !this.scheduleStore.result) {
      promptAction.showToast({ message: '请先加载课表' });
      return;
    }
    try {
      const complete = this.scheduleStore.completeSnapshot();
      if (wholeTerm && !complete) throw new Error('整学期课表还没有加载完，请刷新课表后再试');
      const calendar = wholeTerm && complete ? scheduleSemesterCalendar(nativeScheduleStoreOf(complete)) : scheduleCalendar(this.scheduleStore);
      const viewPicker = new picker.DocumentViewPicker(context);
      const options = new picker.DocumentSaveOptions();
      options.newFileNames = [wholeTerm ? `课表-${this.scheduleStore.selectedSemester}-整学期.ics`
        : `课表-${this.scheduleStore.selectedSemester}-第${this.scheduleStore.selectedWeek}周.ics`];
      const uris = await viewPicker.save(options);
      if (!uris.length) return;
      const file = fs.openSync(uris[0], fs.OpenMode.READ_WRITE | fs.OpenMode.TRUNC);
      try { fs.writeSync(file.fd, calendar); } finally { fs.closeSync(file); }
      promptAction.showToast({ message: '日历文件已保存' });
    } catch (error) {
      promptAction.showToast({ message: error instanceof Error ? error.message : '日历导出失败' });
    }
  }

  @Builder
  private bottomNavigation() {
    Row() {
      NativeTabBar({ selected: this.selectedTab, dark: this.scheduleStore.dark,
        onSelect: (index: number) => this.selectTab(index) })
    }.width('100%').padding({ left: 16, right: 16 }).justifyContent(FlexAlign.Center)
  }
  private bottomBarInset(): number {
    return nativeNavigationBottomInset(this.getUIContext().px2vp(this.systemBottomInsetPx));
  }

  private bottomContentClearance(): number {
    // No tab bar over a page with its own navigation, so nothing to keep clear of.
    if (this.pageOwnsChrome) return 0;
    return nativeNavigationClearance(this.getUIContext().px2vp(this.systemBottomInsetPx));
  }

  private setPageOwnsChrome(value: boolean): void {
    if (value === this.pageOwnsChrome) return;
    this.pageOwnsChrome = value;
    this.updateWebNavigationClearance();
  }

  private updateWebNavigationClearance(): void {
    void this.controller.runJavaScript(`document.documentElement.style.setProperty('--cpu-harmony-bottom-clearance', '${this.bottomContentClearance()}px')`).catch(() => undefined);
  }

  // keep：换显示开关时不先退回「正在同步」，样张直接换成新的，不闪。
  private async loadWidgetPreview(keep: boolean = false): Promise<void> {
    const revision = ++this.widgetPreviewRevision;
    const context = AppStorage.get<common.UIAbilityContext>('abilityContext');
    if (!context) return;
    if (!keep) this.widgetPreview = initialScheduleWidgetBinding(this.widgetDimension, this.widgetFormName);
    const preview = await readScheduleWidgetPreview(context, this.widgetDimension, this.widgetFormName);
    if (revision !== this.widgetPreviewRevision || !this.widgetPanelVisible) return;
    this.widgetPreview = preview;
    const lockPreview = await readScheduleWidgetPreview(context, 2, 'schedule_upcoming');
    if (revision === this.widgetPreviewRevision && this.widgetPanelVisible) this.lockPreview = lockPreview;
  }

  private selectWidgetLayout(name: string): void {
    this.widgetFormName = name;
    this.widgetDimension = name === 'schedule_upcoming' ? 2 : name === 'schedule_today' ? 3 : 4;
    void this.loadWidgetPreview();
  }

  private async updateWidgetTheme(theme: string): Promise<void> {
    this.widgetTheme = theme;
    const context = AppStorage.get<common.UIAbilityContext>('abilityContext');
    if (!context) return;
    await saveScheduleWidgetTheme(context, theme);
    void refreshAllScheduleForms(context);
    void this.loadWidgetPreview();
  }

  @Builder
  private widgetSettingsPanel() {
    Scroll() {
      Column({ space: 20 }) {
        Text('课表卡片').fontSize(22).fontWeight(FontWeight.Bold)
          .fontColor($r('app.color.app_text_primary')).width('100%')
        Text(this.widgetConfigured ? '使用教务课表，点击卡片查看课程' : '连接教务课表后即可使用')
          .fontSize(13).fontColor($r('app.color.app_text_secondary')).width('100%')
        Row({ space: 6 }) {
          ForEach(['schedule_upcoming', 'schedule_today', 'schedule_two_day'], (name: string) => {
            Button(name === 'schedule_upcoming' ? '临近课程' : name === 'schedule_today' ? '今日课表' : '两日课表')
              .type(ButtonType.Normal).height(34).layoutWeight(1).fontSize(12).padding(0).borderRadius(17)
              .fontColor(this.widgetFormName === name ? $r('app.color.app_text_primary') : $r('app.color.app_text_secondary'))
              .backgroundColor(this.widgetFormName === name ? $r('app.color.app_surface') : Color.Transparent)
              .accessibilitySelected(this.widgetFormName === name).onClick(() => this.selectWidgetLayout(name))
          })
        }.width('100%').padding(3).backgroundColor($r('app.color.app_control')).borderRadius(20)
        if (this.widgetFormName !== 'schedule_two_day') {
          Row({ space: 8 }) {
            ForEach(this.widgetFormName === 'schedule_upcoming' ? [2,3] : [3,4], (dimension: number) => {
              Button(dimension === 2 ? '小号' : dimension === 3 ? '中号' : '大号').height(32).fontSize(12)
                .fontColor($r('app.color.app_accent'))
                .backgroundColor(this.widgetDimension === dimension ? $r('app.color.app_accent_surface') : Color.Transparent)
                .onClick(() => { this.widgetDimension = dimension; void this.loadWidgetPreview(); })
            })
          }.width('100%').justifyContent(FlexAlign.Center)
        }
        Row() {
          ScheduleCardView({
            state: this.widgetPreview.state, title: this.widgetPreview.title, subtitle: this.widgetPreview.subtitle,
            leftTitle: this.widgetPreview.leftTitle, rightTitle: this.widgetPreview.rightTitle,
            primaryCourses: this.widgetPreview.primaryCourses, secondaryCourses: this.widgetPreview.secondaryCourses,
            footer: this.widgetPreview.footer, theme: this.widgetPreview.theme, accent: this.widgetPreview.accent,
            semester: this.widgetPreview.semester, currentWeek: this.widgetPreview.currentWeek,
            primaryWeek: this.widgetPreview.primaryWeek, secondaryWeek: this.widgetPreview.secondaryWeek,
            primaryRemaining: this.widgetPreview.primaryRemaining, secondaryRemaining: this.widgetPreview.secondaryRemaining,
            dimension: this.widgetDimension, variant: this.widgetPreview.variant, layout: this.widgetPreview.layout,
            mode: this.widgetPreview.mode, dayNote: this.widgetPreview.dayNote, badge: this.widgetPreview.badge,
            restTitle: this.widgetPreview.restTitle, restDetail: this.widgetPreview.restDetail,
            lockLine: this.widgetPreview.lockLine, leadLabel: this.widgetPreview.leadLabel,
            trailLabel: this.widgetPreview.trailLabel, rightNote: this.widgetPreview.rightNote,
            lunar: this.widgetPreview.lunar, badgeStatutory: this.widgetPreview.badgeStatutory,
            rightLunar: this.widgetPreview.rightLunar, rightBadge: this.widgetPreview.rightBadge,
            rightBadgeStatutory: this.widgetPreview.rightBadgeStatutory,
            textSize: this.widgetPreview.textSize, showProgress: this.widgetPreview.showProgress,
            showWeek: this.widgetPreview.showWeek, hideCompleted: this.widgetPreview.hideCompleted,
            countdown: this.widgetPreview.countdown, primaryEmpty: this.widgetPreview.primaryEmpty,
            previewLabel: this.widgetPreview.previewLabel, previewDetail: this.widgetPreview.previewDetail,
            previewCourses: this.widgetPreview.previewCourses, previewCount: this.widgetPreview.previewCount,
            previewSummary: this.widgetPreview.previewSummary
          })
            // 按手机桌面上卡片的实际大小预览（2×2 约 149×149，2×4 约 320×149，4×4 约 320×340），
            // 文字大小和放得下几门课才和桌面上一样。
            .width(this.widgetDimension === 2 ? 149 : 320)
            .height(this.widgetDimension === 4 ? 340 : 149)
            .clip(true).borderRadius(22).border({ width: 0.5, color: $r('app.color.app_divider') })
        }.width('100%').justifyContent(FlexAlign.Center)
        ScheduleCardSettings({ options: this.cardOptions,
          onChange: (options: ScheduleWidgetDisplayOptions) => { void this.updateCardOptions(options); } })
        Text('外观').fontSize(14).fontWeight(FontWeight.Medium).fontColor($r('app.color.app_text_primary')).width('100%')
        Column({ space: 8 }) {
          Text('课程配色').fontSize(13).fontColor($r('app.color.app_text_secondary')).width('100%')
          this.paletteChoices(this.widgetTheme, true)
        }.width('100%')
        Column({ space: 8 }) {
          Text('卡片风格').fontSize(13).fontColor($r('app.color.app_text_secondary')).width('100%')
          Row({ space: 2 }) {
            ForEach(['follow', 'classic', 'table', 'paper', 'board'], (choice: string) => {
              Text(choice === 'follow' ? '跟随课表' : choice === 'classic' ? '经典' : choice === 'table' ? '表格' : choice === 'paper' ? '素笺' : '站牌')
                .fontSize(12).layoutWeight(1).height(30).textAlign(TextAlign.Center).borderRadius(8)
                .fontColor(this.cardStyleChoice === choice ? $r('app.color.app_text_primary') : $r('app.color.app_text_secondary'))
                .backgroundColor(this.cardStyleChoice === choice ? $r('app.color.app_surface') : Color.Transparent)
                .id('card-style-' + choice)
                .onClick(() => { void this.chooseCardStyle(choice); })
            }, (choice: string) => choice)
          }.width('100%').padding(2).borderRadius(10).backgroundColor($r('app.color.app_divider'))
          Text('经典、简约和格子在卡片上是同一个样子；表格、素笺、站牌各有纸色和边框。').fontSize(12)
            .fontColor($r('app.color.app_text_tertiary')).width('100%')
        }.width('100%')
        Column({ space: 8 }) {
          Text('卡片背景').fontSize(13).fontColor($r('app.color.app_text_secondary')).width('100%')
          Row({ space: 8 }) {
            Button(this.cardBackground ? '换一张照片' : '从相册选择').type(ButtonType.Normal).height(40).layoutWeight(1).borderRadius(12)
              .fontSize(13).fontColor($r('app.color.app_accent')).backgroundColor($r('app.color.app_control'))
              .onClick(() => { void this.chooseCardBackground(); })
            if (this.cardBackground) {
              Button('移除').type(ButtonType.Normal).height(40).width(72).borderRadius(12).fontSize(13)
                .fontColor('#B42318').backgroundColor($r('app.color.app_control'))
                .onClick(() => { void this.setCardBackground('', this.cardVeil); })
            }
          }.width('100%')
          if (this.cardBackground) {
            Text('照片上的底色').fontSize(13).fontColor($r('app.color.app_text_secondary')).width('100%')
            Slider({ value: this.cardVeil * 100, min: 15, max: 85, step: 5 }).selectedColor($r('app.color.app_accent'))
              .onChange((value: number, mode: SliderChangeMode) => {
                this.cardVeil = value / 100;
                if (mode === SliderChangeMode.End) void this.setCardBackground(this.cardBackground, this.cardVeil);
              })
          }
        }.width('100%')
        Button(this.widgetConfigured ? '刷新卡片' : '连接教务课表').width('100%').height(44).fontSize(14)
          .fontColor($r('app.color.app_on_accent')).backgroundColor($r('app.color.app_accent'))
          .onClick(() => { this.widgetAutoSetupAttempted = true; this.configureScheduleWidget(); })
        Text('添加到桌面').fontSize(14).fontWeight(FontWeight.Medium).fontColor($r('app.color.app_text_primary')).width('100%')
        Text('长按桌面的药大拾间图标，选择「卡片」，挑选样式后添加。')
          .fontSize(13).fontColor($r('app.color.app_text_secondary')).width('100%')
        Text('锁屏卡片').fontSize(14).fontWeight(FontWeight.Medium).fontColor($r('app.color.app_text_primary')).width('100%')
        Text('在支持的设备上，通过系统锁屏编辑页添加。')
          .fontSize(13).fontColor($r('app.color.app_text_secondary')).width('100%')
        Column({ space: 12 }) {
          Row({ space: 12 }) {
            Column() { this.lockCardPreview('lock-circular') }
              .width(72).height(72).backgroundColor('#35443C').borderRadius(36)
            Column() { this.lockCardPreview('lock-rectangular') }
              .layoutWeight(1).height(86).backgroundColor('#35443C').borderRadius(18)
          }.width('100%')
          Column() { this.lockCardPreview('lock-inline') }
            .width('100%').height(42).backgroundColor('#35443C').borderRadius(14)
        }.width('100%')
        Column({ space: 8 }) {
          Text('日程').fontSize(14).fontWeight(FontWeight.Medium).fontColor($r('app.color.app_text_primary')).width('100%')
          Text('“日程”卡片列出待办和接下来两周的日程，点圆圈直接勾选完成；文字大小跟上面的设置。')
            .fontSize(13).fontColor($r('app.color.app_text_secondary')).width('100%')
        }.width('100%')
        Column({ space: 8 }) {
          Text('上课闹钟').fontSize(14).fontWeight(FontWeight.Medium).fontColor($r('app.color.app_text_primary')).width('100%')
          // One card per alarm, as iOS 4.22's alarm page: with a class, and on a day without one.
          Column() {
            this.alarmCardHead('早起闹钟', '早课早起，没课多睡一会儿', $r('sys.symbol.alarm'), '#F59E0B')
            this.alarmRow('上午有课 · 第一节前', ALARM_MORNING_LEADS, this.scheduleStore.alarmMorning, true)
            if (this.scheduleStore.alarmMorning) {
              this.alarmFreeRow('上午没课', ALARM_MORNING_FREE_TIMES, this.scheduleStore.alarmMorningFree, true)
            }
          }.width('100%').borderRadius(16).backgroundColor($r('app.color.app_control')).clip(true)
          Column() {
            this.alarmCardHead('午休闹钟', '休息一下，下午也有精神', $r('sys.symbol.moon'), '#6366F1')
            this.alarmRow('下午有课 · 午休后第一节前', ALARM_NAP_LEADS, this.scheduleStore.alarmNap, false)
            if (this.scheduleStore.alarmNap) {
              this.alarmFreeRow('下午没课', ALARM_NAP_FREE_TIMES, this.scheduleStore.alarmNapFree, false)
            }
          }.width('100%').borderRadius(16).backgroundColor($r('app.color.app_control')).clip(true)
          Row({ space: 12 }) {
            Column({ space: 2 }) {
              Text('节假日响铃').fontSize(16).fontColor($r('app.color.app_text_primary')).width('100%')
              Text(this.scheduleStore.alarmHolidays ? '周末和放假的日子按「没课」的时间响' : '周末和放假不响，补班照常响')
                .fontSize(12).fontColor($r('app.color.app_text_secondary')).width('100%')
            }.layoutWeight(1)
            Toggle({ type: ToggleType.Switch, isOn: this.scheduleStore.alarmHolidays }).selectedColor($r('app.color.app_accent'))
              .accessibilityText('节假日响铃').id('alarm-holidays')
              .onChange((value: boolean) => { this.scheduleStore.alarmHolidays = value; this.saveScheduleStyle(); this.refreshClassAlarms(); })
          }.width('100%').padding({ left: 14, right: 14, top: 10, bottom: 10 }).borderRadius(16).backgroundColor($r('app.color.app_control'))
          Text('闹钟按课表自动排好未来 7 天，放假、调休、停课和调课都会跟着变；响铃一分钟，可以「再睡 5 分钟」。和日程提醒共用系统给每个应用的 30 条提醒，闹钟优先。')
            .fontSize(12).fontColor($r('app.color.app_text_tertiary')).width('100%')
        }.width('100%')
      }.width('100%').padding({left: 20, right: 20, top: 32, bottom: 40})
    }.width('100%').height('100%').scrollBar(BarState.Off).backgroundColor($r('app.color.app_surface'))
  }

  @Builder
  private lockCardPreview(variant: string) {
    ScheduleCardView({ state: this.lockPreview.state, subtitle: this.lockPreview.subtitle,
      leftTitle: this.lockPreview.leftTitle, primaryCourses: this.lockPreview.primaryCourses,
      primaryWeek: this.lockPreview.primaryWeek, footer: this.lockPreview.footer,
      dayNote: this.lockPreview.dayNote, restTitle: this.lockPreview.restTitle, restDetail: this.lockPreview.restDetail,
      lockLine: this.lockPreview.lockLine, trailLabel: this.lockPreview.trailLabel,
      lockTitle: this.lockPreview.lockTitle, lockDay: this.lockPreview.lockDay,
      variant, dimension: 2, layout: 'upcoming' })
  }

  private widgetThemeLabel(theme: string): string {
    const labels: Map<string, string> = new Map<string, string>([
      ['color-glass', '多彩'], ['green', '青绿'], ['blue', '蓝色'], ['teal', '湖蓝'], ['indigo', '靛粉'],
      ['violet', '紫色'], ['orange', '橙色'], ['rose', '玫红'], ['slate', '石墨']
    ]);
    return labels.get(theme) ?? theme;
  }

  private widgetThemeColor(theme: string): string {
    const colors: Map<string, string> = new Map<string, string>([
      ['color-glass', '#799989'], ['green', '#168776'], ['blue', '#2563EB'], ['teal', '#0891B2'],
      ['indigo', '#DB2777'], ['violet', '#7C3AED'], ['orange', '#EA580C'], ['rose', '#E11D48'], ['slate', '#475569']
    ]);
    return colors.get(theme) ?? '#376FD6';
  }

  private closeSavePanel(): void {
    this.savePanelVisible = false;
    this.saveBusy = false;
    this.pendingImageDataUrl = '';
    this.pendingImageFileName = '';
  }

  private openImagePreview(images: NativePreviewImage[], index: number): void {
    this.previewImages = images;
    this.previewIndex = Math.max(0, Math.min(index, images.length - 1));
    this.resetPreviewTransform();
    this.imagePreviewVisible = true;
    this.updateSystemBars();
  }

  private closeImagePreview(): void {
    this.imagePreviewVisible = false;
    this.previewImages = [];
    this.previewIndex = 0;
    this.previewSaveBusy = false;
    this.resetPreviewTransform();
    this.updateSystemBars();
  }

  private updateSystemBars(): void {
    const context = AppStorage.get<common.UIAbilityContext>('abilityContext');
    if (!context) return;
    // The image preview and the background framing editor are black screens: light status bar text on them.
    const blackout = this.imagePreviewVisible || this.cropTarget !== '';
    const dark = this.scheduleStore.dark || blackout;
    void window.getLastWindow(context).then((mainWindow) => mainWindow.setWindowSystemBarProperties({
      // Every page draws its own colour up there.
      statusBarColor: '#00000000',
      statusBarContentColor: dark ? '#FFFFFF' : '#202722',
      navigationBarColor: '#00000000', navigationBarContentColor: dark ? '#FFFFFF' : '#172033'
    })).catch(() => undefined);
  }

  private currentPreviewImage(): NativePreviewImage {
    return this.previewImages[this.previewIndex] ?? {
      url: '',
      title: '',
      fileName: 'image.png'
    };
  }

  private changePreviewImage(delta: number): void {
    const next = this.previewIndex + delta;
    if (next < 0 || next >= this.previewImages.length) return;
    this.previewIndex = next;
    this.resetPreviewTransform();
  }

  private resetPreviewTransform(): void {
    this.previewScale = 1;
    this.previewOffsetX = 0;
    this.previewOffsetY = 0;
    this.previewBaseScale = 1;
    this.previewBaseOffsetX = 0;
    this.previewBaseOffsetY = 0;
  }

  private clampScale(value: number): number {
    if (value < 1) return 1;
    if (value > 5) return 5;
    return value;
  }

  private onPreviewPanEnd(event: GestureEvent): void {
    if (this.previewScale > 1.02) return;
    if (event.offsetY > 100 && Math.abs(event.offsetY) > Math.abs(event.offsetX) * 1.4) this.closeImagePreview();
    else if (event.offsetX <= -72) this.changePreviewImage(1);
    else if (event.offsetX >= 72) this.changePreviewImage(-1);
  }

  private async commitPreviewImageSave(): Promise<void> {
    if (this.previewSaveBusy) return;
    const image = this.currentPreviewImage();
    this.previewSaveBusy = true;
    try {
      const ok = await this.bridge.commitImageUrlSave(image.url, image.fileName);
      if (!ok) {
        promptAction.showToast({ message: '保存图片失败' });
      }
    } finally {
      this.previewSaveBusy = false;
    }
  }

  private async commitPendingImageSave(): Promise<void> {
    if (this.saveBusy) return;
    this.saveBusy = true;
    try {
      const ok = await this.bridge.commitImageSave(this.pendingImageDataUrl, this.pendingImageFileName);
      if (ok) this.closeSavePanel();
    } finally {
      this.saveBusy = false;
    }
  }

  onBackPress(): boolean {
    if (this.overlayPickerVisible || this.commonFreeVisible || this.deletedVisible || this.dormModel.visible) {
      this.overlayPickerVisible = false;
      this.commonFreeVisible = false;
      this.deletedVisible = false;
      this.dormModel.close();
      return true;
    }
    if (this.coupleModel.sheetVisible) {
      this.coupleModel.close();
      return true;
    }
    if (this.sharingModel.visible) {
      // 用分享码导入 steps back to the list first.
      if (this.sharingModel.page === 'import') this.sharingModel.leaveImport();
      else this.sharingModel.close();
      return true;
    }
    if (this.sharedVisible) {
      if (this.sharedStore.detailVisible || this.sharedStore.weekPickerVisible) {
        this.sharedStore.detailVisible = false;
        this.sharedStore.weekPickerVisible = false;
      } else {
        this.closeSharedSchedule(true);
      }
      return true;
    }
    if (this.editorModel.visible || this.scheduleStyleVisible) {
      if (this.editorModel.busy) return true;
      this.editorModel.cancel();
      this.scheduleStyleVisible = false;
      return true;
    }
    if (this.courseLiveView.visible) {
      this.courseLiveView.close();
      return true;
    }
    if (this.widgetPanelVisible) {
      this.widgetPanelVisible = false;
      this.widgetPreviewRevision += 1;
      return true;
    }
    if (this.imagePreviewVisible) {
      this.closeImagePreview();
      return true;
    }
    if (this.savePanelVisible) {
      this.closeSavePanel();
      return true;
    }
    if (this.scheduleStore.detailVisible || this.scheduleStore.weekPickerVisible) {
      this.scheduleStore.detailVisible = false;
      this.scheduleStore.weekPickerVisible = false;
      return true;
    }
    if (this.selectedTab === 2) {
      return false;
    }
    if (this.webOverlayVisible) {
      void this.controller.runJavaScript(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));`)
        .catch(() => undefined);
      return true;
    }
    // Outside the site's own app the system back gesture steps through that page's history and
    // leaves from its first page, instead of jumping to the timetable.
    void this.controller.runJavaScript(`(() => {
      if (typeof window.CPUHarmonyBack !== 'function' && !document.getElementById('app')?.__vue_app__) {
        const back = window.history.state?.back;
        if (typeof back === 'string' && back) window.history.back();
        else location.assign(${JSON.stringify(['/home', '/jwxt', '/schedule', '/services', '/profile'][this.selectedTab] || '/home')});
        return;
      }
      Promise.resolve(window.CPUHarmonyBack?.()).then(handled => {
        if (handled === false || handled === undefined) window.CPUHarmony.navigate('/schedule');
      });
    })();`).catch(() => this.selectTab(2));
    return true;
  }

  aboutToDisappear(): void {
    clearInterval(this.courseLiveViewTimer);
    clearTimeout(this.courseLiveViewSignOut);
    clearTimeout(this.scheduleRetireTimer);
    clearTimeout(this.startupTimer);
    this.clearPendingNativeLoginRequests();
    this.clearPendingWebTasks();
    this.scheduleStore.markBridgeUnavailable();
    clearNativeScheduleHostCallbacks();
    setActiveHarmonyBridge(undefined);
  }
}

// What the heartbeat to /api/app-clients/harmony/heartbeat carries (server/src/services/harmonyClientStats.ts).
interface ClientStatsHeartbeat {
  installId: string;
  deviceBrand: string;
  deviceModel: string;
  deviceType: string;
  systemVersion: string;
  apiVersion: number;
  appVersion: string;
  appBuild: string;
  appearanceMode: string;
  scheduleStyle: string;
  schedulePalette: string;
  customBackground: boolean;
  customDisplay: boolean;
}

function clientStatsHeartbeat(installId: string, appearanceMode: string, store: NativeScheduleStore): ClientStatsHeartbeat {
  return {
    installId,
    deviceBrand: deviceInfo.brand || 'unknown',
    deviceModel: deviceInfo.productModel || 'unknown',
    deviceType: deviceInfo.deviceType || 'unknown',
    systemVersion: deviceInfo.displayVersion || deviceInfo.osFullName || 'unknown',
    apiVersion: deviceInfo.sdkApiVersion,
    appVersion: VERSION_NAME,
    appBuild: String(VERSION_CODE),
    appearanceMode: appearanceMode === 'dark' || appearanceMode === 'light' ? appearanceMode : 'system',
    scheduleStyle: store.visualStyle,
    schedulePalette: store.palette,
    customBackground: !!store.backgroundPath,
    customDisplay: !store.displayIsDefault()
  };
}
