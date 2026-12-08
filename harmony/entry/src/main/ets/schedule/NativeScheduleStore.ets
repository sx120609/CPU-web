export interface NativeScheduleSemester {
  value: string;
  label: string;
  current: boolean;
}

export interface NativeScheduleWeek {
  value: string;
  label: string;
  current: boolean;
}

export interface NativeScheduleCourse {
  name: string;
  nativeId?: string;
  teacher?: string;
  weeks: string;
  weekList: number[];
  location?: string;
  slotNote?: string;
  // The note the course arrived with; a merged block replaces `slotNote` with its period label.
  sourceNote?: string;
  startSlot?: number;
  endSlot?: number;
  sourceKey?: string;
  customId?: string;
  custom?: boolean;
  orphaned?: boolean;
  customStartTime?: string;
  customEndTime?: string;
  // The schedule-edit keys of the rows the site merged into this course (web bridge `editKeys`);
  // a single cancelled or moved meeting names the course by one of them.
  editKeys?: string[];
  // Set on a course shown in place of one meeting that was moved (调整这一次): the edit key of the
  // course it came from and the date it was meant for (server/src/shared/scheduleOccurrences.ts).
  occurrenceKey?: string;
  occurrenceFrom?: string;
  // The week text before a cancelled or moved meeting rewrote `weeks`; the edit key is built from it.
  sourceWeeks?: string;
}

/**
 * One meeting of a course changed on its own: 这次停课, or 调整这一次 to another date, other periods or
 * another room. Saved with the schedule edits; the site writes them into the timetable before it
 * reaches the app, and the snapshot lists them (`occurrenceChanges`).
 */
export interface NativeOccurrenceChange {
  key: string;
  // yyyy-MM-dd, the meeting as it was meant to be held.
  date: string;
  cancelled?: boolean;
  toDate?: string;
  startSlot?: number;
  endSlot?: number;
  location?: string;
  note?: string;
}

/** What `occurrenceSaver` sends: the change for every key, or none to put the meeting back. */
export interface NativeOccurrenceRequest {
  semester: string;
  keys: string[];
  date: string;
  change?: NativeOccurrenceChange;
}

// "06-07节" from the academic system and the merged blocks, "第 6-7 节" from a save with the note left empty.
const AUTO_SLOT_NOTE: RegExp = /^(第\s*\d+\s*(-\s*\d+)?\s*节|\d{1,2}(-\d{1,2})?节)$/;

/**
 * The note a person wrote for a course, or '' when the field only holds a generated period label
 * (Web `noteFromCourse`). `sourceNote` is the note the course arrived with; a merged block keeps its
 * period label in `slotNote`.
 */
export function scheduleCourseNote(sourceNote?: string, slotNote?: string): string {
  const note = (sourceNote ?? slotNote ?? '').trim();
  return AUTO_SLOT_NOTE.test(note) ? '' : note;
}

export interface NativeScheduleCell {
  day: number;
  bigSlot: number;
  courses: NativeScheduleCourse[];
}

/**
 * One of the user's 日程, as the site's bridge `CPUTimeNativeAgenda` returns it (the same records
 * as the Web page and 药大拾间 NEXT, rules in server/src/shared/agenda.ts). Dates are YYYY-MM-DD and
 * times HH:MM; a repeating item keeps the days it was ticked off in `doneDates`.
 */
/** One item on one day, as NativeAgenda's NativeAgendaOccurrence. */
export interface NativeAgendaPickEntry {
  item: NativeAgendaItem;
  date: string;
  done: boolean;
}

export interface NativeAgendaItem {
  id: string;
  /** "todo" for a deadline (作业、交表), "event" otherwise; the page keeps it on an edit. */
  kind?: string;
  title: string;
  date: string;
  start: string;
  end: string;
  location: string;
  note: string;
  remind: number;
  repeat: string;
  until: string;
  done: boolean;
  doneDates: string[];
  createdAt: number;
  /** "assistant" when 拾间AI filled it in (截图识别) and the user added it; the page defaults to "user". */
  origin?: string;
}

export interface NativeCalendarWeek {
  week: number;
  days: string[];
  monday: string;
  sunday: string;
}

// 学期配置的调休：off 放假，swap 这天上 source 那天的课。
export interface NativeScheduleAdjustment {
  date: string;
  kind: string;
  source?: string;
  note?: string;
}

/** One row of 调休安排: a date, 休 (off) or 班 (swap), and what happens that day. */
export interface ScheduleAdjustmentRow {
  date: string;
  kind: string;
  label: string;
  detail: string;
}

const ADJUSTMENT_WEEKDAYS: string[] = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function adjustmentDay(date: string): string {
  const parts = date.split('-').map((part: string) => Number(part));
  if (parts.length < 3 || parts.some((part: number) => !Number.isFinite(part))) return date;
  const weekday = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])).getUTCDay();
  return `${parts[1]}.${parts[2]} ${ADJUSTMENT_WEEKDAYS[weekday]}`;
}

/** The term's holidays and make-up days by date, the last entry for a date winning, as the timetable reads them (iOS 4.22). */
export function scheduleAdjustmentRows(list: NativeScheduleAdjustment[]): ScheduleAdjustmentRow[] {
  const byDate: Map<string, NativeScheduleAdjustment> = new Map<string, NativeScheduleAdjustment>();
  list.forEach((item: NativeScheduleAdjustment) => {
    if (item && item.date && (item.kind === 'off' || item.kind === 'swap')) byDate.set(item.date, item);
  });
  const rows: ScheduleAdjustmentRow[] = [];
  byDate.forEach((item: NativeScheduleAdjustment) => {
    const note = (item.note ?? '').trim();
    const detail = item.kind === 'swap' && !item.source ? '补班，课程待确认'
      : note ? note : item.kind === 'off' ? '放假，不上课' : `上 ${adjustmentDay(item.source ?? '')}的课`;
    rows.push({ date: item.date, kind: item.kind, label: adjustmentDay(item.date), detail });
  });
  return rows.sort((a: ScheduleAdjustmentRow, b: ScheduleAdjustmentRow) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
}

// 桥接层规整过的节次时间（snapshot.periods）。
export interface NativeSchedulePeriod {
  number: number;
  startTime: string;
  endTime: string;
}

export interface NativeCalendarPeriod {
  id: number;
  name?: string;
  start: string;
  end: string;
}

// Compatibility for old servers without period configuration. Configured periods
// take precedence; their count and times drive the grid, editor and exports.
const BUNDLED_PERIODS: NativeSchedulePeriod[] = [
  { number: 1, startTime: '08:00', endTime: '08:45' },
  { number: 2, startTime: '08:55', endTime: '09:40' },
  { number: 3, startTime: '09:55', endTime: '10:40' },
  { number: 4, startTime: '10:50', endTime: '11:35' },
  { number: 5, startTime: '13:30', endTime: '14:15' },
  { number: 6, startTime: '14:25', endTime: '15:10' },
  { number: 7, startTime: '15:25', endTime: '16:10' },
  { number: 8, startTime: '16:20', endTime: '17:05' },
  { number: 9, startTime: '18:30', endTime: '19:15' },
  { number: 10, startTime: '19:25', endTime: '20:10' },
  { number: 11, startTime: '20:20', endTime: '21:05' }
];

export interface NativeScheduleCalendar {
  periods?: NativeCalendarPeriod[];
  source?: string;
  semesters?: NativeScheduleSemester[];
  currentSemester?: string;
  currentWeek: number;
  semesterStart: string;
  semesterEnd: string;
  weeks: NativeCalendarWeek[];
  adjustments?: NativeScheduleAdjustment[];
  // The school's name (web bridge `withSchool`); a shared timetable carries its publisher's.
  school?: string;
}

export interface NativeScheduleResult {
  source?: string;
  semesters: NativeScheduleSemester[];
  weeks: NativeScheduleWeek[];
  currentSemester: string;
  currentWeek: string;
  cells: NativeScheduleCell[];
}

interface NativeScheduleAuth {
  authenticated: boolean;
  account?: string;
  identity?: string;
}

export interface NativeScheduleSnapshot {
  version: number;
  completeSemester?: boolean;
  source?: string;
  fetchedAt?: number | string;
  periods?: NativeSchedulePeriod[];
  data?: NativeScheduleResult;
  calendar?: NativeScheduleCalendar;
  auth: NativeScheduleAuth;
  error?: string;
  // The single meetings cancelled or moved this term, already written into `data`. Absent from a
  // site that cannot keep them; 调整这一次 and 这次停课 are hidden then.
  occurrenceChanges?: NativeOccurrenceChange[];
}

export interface NativeScheduleRequest {
  id: string;
  semester: string;
  week: string;
  force: boolean;
}

export interface NativeCourseBlock {
  day: number;
  bigSlot: number;
  startSlot: number;
  endSlot: number;
  course: NativeScheduleCourse;
  // A meeting cancelled with 这次停课: drawn where it would have been, grey and struck through.
  cancelled?: NativeOccurrenceChange;
}

/** A course's own [start, end] when it does not follow the periods; empty when it has none or they are not valid. */
export function ownCourseTime(course: NativeScheduleCourse): string[] {
  const minutes = (value?: string): number => {
    const match = /^(\d{1,2}):(\d{2})$/.exec((value ?? '').trim());
    if (!match) return -1;
    const hours = Number(match[1]);
    const minute = Number(match[2]);
    return hours <= 23 && minute <= 59 ? hours * 60 + minute : -1;
  };
  const start = minutes(course.customStartTime);
  const end = minutes(course.customEndTime);
  if (start < 0 || end <= start) return [];
  const text = (value: number): string => `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
  return [text(start), text(end)];
}

// 某一天在校历里的位置：第几教学周的星期几。
export interface NativeScheduleDaySlot {
  week: number;
  day: number;
}

interface NativeScheduleCacheEntry {
  snapshot: NativeScheduleSnapshot;
  savedAt: number;
}

interface PersistedScheduleCache {
  version: number;
  accountScope: string;
  semester: string;
  week: string;
  day: number;
  viewMode: string;
  snapshots: NativeScheduleSnapshot[];
}

export type NativeScheduleStatus = 'idle' | 'loading' | 'loaded' | 'unauthorized' | 'failed';
export type NativeScheduleRequester = (request: NativeScheduleRequest) => void;
export type NativeScheduleChangeListener = () => void;
// 拿到登录后的课表快照（整学期或单周）时收到快照；退出登录、换账号时收到 undefined。
export type NativeScheduleSnapshotListener = (snapshot?: NativeScheduleSnapshot) => void;

const VIEW_MODES: string[] = ['week', 'day', 'month'];

const CACHE_LIFETIME_MS: number = 30 * 24 * 60 * 60 * 1000;
const MAX_SEMESTERS: number = 4;

@Observed
export class NativeScheduleStore {
  status: NativeScheduleStatus = 'idle';
  result?: NativeScheduleResult;
  calendar?: NativeScheduleCalendar;
  periods: NativeSchedulePeriod[] = BUNDLED_PERIODS.slice();
  selectedSemester: string = '';
  selectedWeek: string = '';
  selectedDay: number = (new Date().getDay() || 7);
  detailVisible: boolean = false;
  weekPickerVisible: boolean = false;
  palette: string = 'color-glass';
  dark: boolean = false;
  // The background in light appearance; the dark one, when set, replaces it in dark appearance.
  backgroundPath: string = '';
  backgroundDarkPath: string = '';
  // The part of each photo shown, "x,y,w,h" in fractions of the image; empty fills the screen centred.
  backgroundCrop: string = '';
  backgroundDarkCrop: string = '';
  backgroundOpacity: number = 0.18;
  // How strongly the photo shows in dark mode; -1 follows the light one (iOS 4.22 sets them apart).
  backgroundDarkOpacity: number = -1;
  // 打开课表时先看: the view a launch opens on (day, week or month); '' keeps the one left last time.
  defaultView: string = '';
  viewMode: string = 'week';
  errorMessage: string = '';
  lastUpdatedAt: number = 0;
  source: string = '';
  bridgeReady: boolean = false;
  dataRevision: number = 0;
  // 自己的日程，画在自己的课表上（共享课表和预览里为空）。打开和勾选交给 Index 接上的回调。
  agendaItems: NativeAgendaItem[] = [];
  // 考试安排 still ahead, as read-only 日程 (NativeExams.ets); never saved or sent as 日程.
  examItems: NativeAgendaItem[] = [];
  // The school's 教务 has exams (the site's academicViews); 「更多 → 考试安排」 shows only then.
  examsSupported: boolean = false;
  // Opens 考试安排.
  examsOpen?: () => void;
  agendaOpen?: (id: string, date: string) => void;
  agendaToggle?: (id: string, date: string, done: boolean) => void;
  // 新建一条日程（date 为空是不设日期的待办）和打开「日程与待办」；站点答复过已登录时 agendaAvailable 为真。
  agendaNew?: (date: string, start: string) => void;
  agendaList?: () => void;
  // Several items at one place on the grid (a merged cell, a class's count): the list to pick from.
  // Each entry has the shape of NativeAgenda's NativeAgendaOccurrence.
  agendaPick?: (entries: NativeAgendaPickEntry[]) => void;
  // 记作业: a to-do titled 「课程名：」 due when the class next meets (`date` at `start`, empty for none).
  agendaHomework?: (course: string, date: string, start: string) => void;
  agendaAvailable: boolean = false;
  // 微信也提醒。
  agendaRelay: boolean = false;
  // 上课闹钟: minutes before the first morning class and the first one after the noon break; 0 is off.
  alarmMorning: number = 0;
  alarmNap: number = 0;
  // 「没课」 times (minutes since midnight, -1 off) and 节假日响铃 (iOS 4.22).
  alarmMorningFree: number = -1;
  alarmNapFree: number = -1;
  alarmHolidays: boolean = true;
  // The acceptance harness's holiday (`--ps holiday 国庆快乐`): every free day greets with it.
  debugGreeting: string = '';
  // 只读：别人共享的课表。不加载也不保存个人修改，不写卡片和本地缓存。
  readOnly: boolean = false;
  // 分享这一周的图片：画成静止的样子，没有“今天”和“现在”，什么时候打开都一样。
  picture: boolean = false;
  // 课表风格（ScheduleStyle.ets），与配色、深浅色互不影响。
  visualStyle: string = 'minimal';
  // 显示设置：只影响周视图怎么画。默认值就是加这些开关之前的样子。
  showSaturday: boolean = true;
  showSunday: boolean = true;
  // 一周从周日开始：第一列是周一前一天的那个周日（属于上一个教学周）。
  sundayFirst: boolean = false;
  // 周视图格子高度的百分比，100 是刚好铺满一屏。
  rowHeight: number = 100;
  textSize: string = 'standard';
  compactLayout: boolean = false;
  showTeacher: boolean = false;
  // 本周不上的课，淡显在本周空着的节次里。
  showOffWeek: boolean = false;
  showSlotTime: boolean = true;
  showBackToWeek: boolean = true;
  showNowIndicator: boolean = true;
  // 「课表怎么用」这台设备看过的版本；-1 表示还没读到（验收壳里一直是 -1，指引不会自己弹出）。
  guideSeen: number = -1;
  // 课表时区（Asia/Shanghai）里现在是当天第几分钟，由页面每分钟写入；-1 表示未知。
  nowMinutes: number = -1;
  completeSemester: boolean = false;
  // 月视图：所选日期与所显示月份里的任意一天，yyyy-MM-dd。
  selectedDate: string = '';
  monthAnchor: string = '';
  priorityRevision: number = 0;
  // Single meetings cancelled or moved this term; undefined when the site cannot keep them.
  occurrenceChanges?: NativeOccurrenceChange[];
  // Saves a single-meeting change through the signed-in page; resolves to '' or an error to show.
  occurrenceSaver?: (request: NativeOccurrenceRequest) => Promise<string>;

  private requester?: NativeScheduleRequester;
  private listener?: NativeScheduleChangeListener;
  private cache: Map<string, NativeScheduleCacheEntry> = new Map<string, NativeScheduleCacheEntry>();
  private navigationSemesters: NativeScheduleSemester[] = [];
  private navigationWeeks: NativeScheduleWeek[] = [];
  private activeRequestId: string = '';
  private requestGeneration: number = 0;
  private pendingKey: string = '';
  private pendingForce: boolean = false;
  private refreshBarrier: number = 0;
  private requestTimer: number = -1;
  private accountScope: string = '';
  private persistence?: (raw: string) => void;
  private snapshotListener?: NativeScheduleSnapshotListener;
  // 重叠课程的显示优先级：学期 -> (课程名键 -> 优先级)。随个人修改一起读回来，
  // 存在本机，下次打开时课表不会在修改到达后重新排一遍。
  private prioritiesBySemester: Map<string, Record<string, number>> = new Map<string, Record<string, number>>();
  private priorityPersistence?: (raw: string) => void;

  attachPersistence(writer: (raw: string) => void): void { this.persistence = writer; }

  /**
   * What the timetable draws as 日程: the user's items and the exams still ahead. An exam the user
   * already added from the site's 考试 tab (id `ex…`, 「考试：课程 @考场」) is drawn once, as theirs.
   */
  agendaShown(): NativeAgendaItem[] {
    if (!this.examItems.length) return this.agendaItems;
    const own = this.agendaItems.filter((item: NativeAgendaItem) => item.id.startsWith('ex') && item.title.startsWith('考试：'));
    return this.agendaItems.concat(this.examItems.filter((exam: NativeAgendaItem) => {
      const course = exam.title.replace(/^考试 · /, '');
      return !own.some((item: NativeAgendaItem) => item.date === exam.date
        && (item.title === `考试：${course}` || item.title.startsWith(`考试：${course} @`)));
    }));
  }

  /** An exam from 教务 drawn as 日程: it opens 考试安排 and cannot be ticked. */
  isExamEntry(id: string): boolean { return id.startsWith('exam:'); }

  /** The photo behind the timetable in the current appearance: the dark one in dark mode when there is one. */
  shownBackground(): string { return this.dark && this.backgroundDarkPath ? this.backgroundDarkPath : this.backgroundPath; }

  shownBackgroundCrop(): string { return this.dark && this.backgroundDarkPath ? this.backgroundDarkCrop : this.backgroundCrop; }

  /** The photo's strength in the current appearance. */
  shownOpacity(): number { return this.dark && this.backgroundDarkOpacity >= 0 ? this.backgroundDarkOpacity : this.backgroundOpacity; }

  copyBackground(from: NativeScheduleStore): void {
    this.backgroundPath = from.backgroundPath;
    this.backgroundDarkPath = from.backgroundDarkPath;
    this.backgroundCrop = from.backgroundCrop;
    this.backgroundDarkCrop = from.backgroundDarkCrop;
    this.backgroundOpacity = from.backgroundOpacity;
    this.backgroundDarkOpacity = from.backgroundDarkOpacity;
  }

  attachSnapshotListener(listener: NativeScheduleSnapshotListener): void { this.snapshotListener = listener; }

  restoreCache(raw: string): void {
    if (this.result || this.accountScope || !raw) return;
    try {
      const saved = JSON.parse(raw) as PersistedScheduleCache;
      if (saved.version !== 1 || !saved.accountScope || !Array.isArray(saved.snapshots)) return;
      saved.snapshots.forEach((snapshot: NativeScheduleSnapshot) => {
        const time = this.snapshotTime(snapshot);
        if (snapshot.version === 1 && snapshot.auth?.authenticated && !snapshot.error &&
          snapshot.data && Array.isArray(snapshot.data.cells) && snapshot.fetchedAt &&
          Number.isFinite(time) && time <= Date.now() && Date.now() - time <= CACHE_LIFETIME_MS) this.remember(snapshot);
      });
      const entry = this.freshCache(saved.semester, saved.week);
      if (!entry) { this.cache.clear(); return; }
      this.accountScope = saved.accountScope;
      this.selectedSemester = saved.semester;
      this.selectedWeek = saved.week;
      this.selectedDay = saved.day >= 1 && saved.day <= 7 ? saved.day : (new Date().getDay() || 7);
      this.viewMode = VIEW_MODES.includes(this.defaultView) ? this.defaultView
        : VIEW_MODES.includes(saved.viewMode) ? saved.viewMode : 'week';
      this.applySnapshot(entry.snapshot, true);
      this.snapshotListener?.(entry.snapshot);
    } catch (_) { this.cache.clear(); }
  }

  private persistCache(): void {
    if (!this.persistence || this.readOnly) return;
    const snapshots: NativeScheduleSnapshot[] = [];
    this.cache.forEach((entry: NativeScheduleCacheEntry) => snapshots.push(entry.snapshot));
    const saved: PersistedScheduleCache = { version: 1, accountScope: this.accountScope,
      semester: this.selectedSemester, week: this.selectedWeek, day: this.selectedDay,
      viewMode: this.viewMode, snapshots };
    this.persistence(this.accountScope && snapshots.length ? JSON.stringify(saved) : '');
  }

  attach(requester: NativeScheduleRequester, listener: NativeScheduleChangeListener): void {
    this.requester = requester;
    this.listener = listener;
  }

  markBridgeReady(): void {
    this.bridgeReady = true;
    this.notify();
    if (this.status === 'idle' || this.status === 'failed' ||
      (this.status === 'loading' && !this.activeRequestId)) this.load(false);
  }

  markBridgeUnavailable(message: string = ''): void {
    this.bridgeReady = false;
    this.cancelRequest();
    if (message) this.fail(message);
  }

  private cancelRequest(): void {
    this.activeRequestId = '';
    this.pendingKey = '';
    this.pendingForce = false;
    clearTimeout(this.requestTimer);
  }

  load(force: boolean): void {
    if (!force) {
      const cached = this.freshCache(this.selectedSemester, this.selectedWeek);
      if (cached) {
        if (this.status === 'loaded' && this.result === cached.snapshot.data && !this.errorMessage) return;
        this.cancelRequest();
        this.applySnapshot(cached.snapshot, true);
        return;
      }
    }
    const key = `${this.selectedSemester}|${this.selectedWeek}`;
    if (this.activeRequestId && this.pendingKey === key && (!force || this.pendingForce)) return;
    this.cancelRequest();
    if (force) {
      this.refreshBarrier = Date.now();
    }
    if (!this.bridgeReady || !this.requester) {
      if (!this.result) this.status = 'loading';
      this.notify();
      return;
    }
    this.requestGeneration += 1;
    this.activeRequestId = `schedule-${Date.now()}-${this.requestGeneration}`;
    this.pendingKey = key;
    this.pendingForce = force;
    const requestId = this.activeRequestId;
    this.requestTimer = setTimeout(() => {
      if (this.activeRequestId !== requestId) return;
      this.cancelRequest();
      this.fail('请求超时，请检查网络后重试');
    }, 60000);
    this.status = 'loading';
    this.errorMessage = '';
    this.notify();
    this.requester({
      id: this.activeRequestId,
      semester: this.selectedSemester,
      week: this.selectedWeek,
      force
    });
  }

  selectSemester(value: string): void {
    const semester = value.trim();
    if (!semester || semester === this.selectedSemester) return;
    this.selectedSemester = semester;
    this.navigationWeeks = [];
    this.selectedWeek = '';
    this.result = undefined;
    this.calendar = undefined;
    this.load(false);
  }

  selectWeek(value: string): void {
    const week = value.trim();
    if (!week || week === this.selectedWeek) return;
    this.selectedWeek = week;
    this.cancelRequest();
    const cached = this.freshCache(this.selectedSemester, week);
    if (cached) {
      this.applySnapshot(cached.snapshot, true);
      this.notifyPriority();
      return;
    }
    this.result = undefined;
    this.load(false);
  }

  selectDay(day: number): void {
    if (day < 1 || day > 7 || this.selectedDay === day) return;
    this.selectedDay = day;
    this.notify();
  }

  setViewMode(mode: string): void {
    const normalized = VIEW_MODES.includes(mode) ? mode : 'week';
    if (this.viewMode === normalized) return;
    this.viewMode = normalized;
    if (normalized === 'month') this.seedMonthSelection(false);
    this.notify();
  }

  canEdit(): boolean {
    return !this.readOnly && this.source !== 'graduate';
  }

  // ---- 显示优先级 ----

  attachPriorityPersistence(writer: (raw: string) => void): void { this.priorityPersistence = writer; }

  restorePriorities(raw: string): void {
    if (!raw) return;
    try {
      const saved = JSON.parse(raw) as Record<string, Record<string, number>>;
      Object.keys(saved).forEach((semester: string) => {
        const cleaned = this.cleanPriorities(saved[semester]);
        if (Object.keys(cleaned).length) this.prioritiesBySemester.set(semester, cleaned);
      });
      this.priorityRevision += 1;
    } catch (_) {}
  }

  prioritySemester(): string {
    return this.selectedSemester || this.result?.currentSemester || '';
  }

  displayPriorities(): Record<string, number> {
    const empty: Record<string, number> = {};
    return this.prioritiesBySemester.get(this.prioritySemester()) ?? empty;
  }

  setPriorities(semester: string, priorities?: Record<string, number>): void {
    if (this.readOnly || !semester) return;
    const cleaned = this.cleanPriorities(priorities);
    const empty: Record<string, number> = {};
    if (JSON.stringify(this.prioritiesBySemester.get(semester) ?? empty) === JSON.stringify(cleaned)) return;
    if (Object.keys(cleaned).length) this.prioritiesBySemester.set(semester, cleaned);
    else this.prioritiesBySemester.delete(semester);
    this.priorityRevision += 1;
    this.persistPriorities();
    this.listener?.();
  }

  private cleanPriorities(priorities?: Record<string, number>): Record<string, number> {
    const cleaned: Record<string, number> = {};
    if (!priorities || typeof priorities !== 'object') return cleaned;
    Object.keys(priorities).sort().forEach((key: string) => {
      const value = Number(priorities[key]);
      if (key && Number.isInteger(value) && value > 0) cleaned[key] = value;
    });
    return cleaned;
  }

  private persistPriorities(): void {
    if (!this.priorityPersistence) return;
    const saved: Record<string, Record<string, number>> = {};
    this.prioritiesBySemester.forEach((value: Record<string, number>, key: string) => { saved[key] = value; });
    this.priorityPersistence(this.prioritiesBySemester.size ? JSON.stringify(saved) : '');
  }

  // 整学期快照：发布共享课表时用，只有单周数据时返回 undefined。
  completeSnapshot(): NativeScheduleSnapshot | undefined {
    const semester = this.prioritySemester();
    return semester ? this.cache.get(`${semester}|*`)?.snapshot : undefined;
  }

  returnToCurrentWeek(): void {
    this.cancelRequest();
    this.selectedSemester = '';
    this.navigationWeeks = [];
    this.selectedWeek = '';
    this.selectedDay = new Date().getDay() || 7;
    this.result = undefined;
    this.calendar = undefined;
    this.load(false);
  }

  acceptResult(id: string, raw: string): void {
    if (!id || id !== this.activeRequestId) return;
    const refreshed = this.pendingForce;
    this.cancelRequest();
    let snapshot: NativeScheduleSnapshot;
    try {
      snapshot = JSON.parse(raw) as NativeScheduleSnapshot;
    } catch (_) {
      this.fail('课表数据无法读取');
      return;
    }
    if (!snapshot.auth?.authenticated) {
      this.cache.clear();
      this.detailVisible = false;
      this.weekPickerVisible = false;
      this.refreshBarrier = Date.now();
      this.status = 'unauthorized';
      this.navigationWeeks = [];
      this.errorMessage = '';
      this.result = undefined;
      this.calendar = undefined;
      this.notify();
      this.snapshotListener?.(undefined);
      return;
    }
    if (snapshot.error) {
      this.fail(snapshot.error);
      return;
    }
    if (snapshot.version !== 1 || !snapshot.data || !Array.isArray(snapshot.data.cells)) {
      this.fail('教务系统未返回有效课表');
      return;
    }
    if (this.selectedSemester && snapshot.data.currentSemester !== this.selectedSemester) {
      this.fail('教务系统返回了其他学期的课表，请重新选择');
      return;
    }
    if (refreshed) {
      const obsolete: string[] = [];
      this.cache.forEach((_entry: NativeScheduleCacheEntry, key: string) => {
        if (key.startsWith(snapshot.data!.currentSemester + '|')) obsolete.push(key);
      });
      obsolete.forEach((key: string) => this.cache.delete(key));
    }
    this.remember(snapshot);
    this.applySnapshot(snapshot, false);
    this.snapshotListener?.(snapshot);
  }

  acceptPrefetched(raw: string): void {
    let snapshot: NativeScheduleSnapshot;
    try {
      snapshot = JSON.parse(raw) as NativeScheduleSnapshot;
    } catch (_) {
      return;
    }
    if (snapshot.version !== 1 || !snapshot.auth?.authenticated || !snapshot.data || snapshot.error) return;
    const time = this.snapshotTime(snapshot);
    if (time < this.refreshBarrier || Date.now() - time > CACHE_LIFETIME_MS) return;
    let known = false;
    let newer = false;
    this.cache.forEach((entry: NativeScheduleCacheEntry) => {
      if (entry.snapshot.data?.currentSemester === snapshot.data?.currentSemester) {
        known = true;
        if (entry.savedAt > time) newer = true;
      }
    });
    if (!known || newer) return;
    this.remember(snapshot);
    this.snapshotListener?.(snapshot);
    if (snapshot.completeSemester && !this.activeRequestId && snapshot.data.currentSemester === this.selectedSemester) {
      this.applySnapshot(snapshot, false);
    }
  }

  handleAuthChanged(scope: string = ''): boolean {
    if (scope && scope === this.accountScope) return false;
    this.accountScope = scope;
    this.requestGeneration += 1;
    this.cancelRequest();
    this.refreshBarrier = Date.now();
    this.cache.clear();
    this.result = undefined;
    this.navigationSemesters = [];
    this.navigationWeeks = [];
    this.calendar = undefined;
    this.detailVisible = false;
    this.weekPickerVisible = false;
    this.selectedSemester = '';
    this.selectedWeek = '';
    this.errorMessage = '';
    this.lastUpdatedAt = 0;
    this.status = 'idle';
    this.completeSemester = false;
    this.selectedDate = '';
    this.monthAnchor = '';
    if (this.prioritiesBySemester.size) {
      this.prioritiesBySemester.clear();
      this.priorityRevision += 1;
      this.persistPriorities();
    }
    this.persistCache();
    this.snapshotListener?.(undefined);
    if (this.bridgeReady && this.requester) {
      this.load(false);
      return true;
    }
    this.notify();
    return true;
  }

  visibleCells(): NativeScheduleCell[] {
    if (!this.result) return [];
    const week = Number(this.selectedWeek || this.result.currentWeek);
    const visible: NativeScheduleCell[] = [];
    this.result.cells.forEach((cell: NativeScheduleCell) => {
      const courses = cell.courses.filter((course: NativeScheduleCourse) => {
        return !course.weekList?.length || !Number.isFinite(week) || course.weekList.includes(week);
      });
      if (courses.length > 0) visible.push({ day: cell.day, bigSlot: cell.bigSlot, courses });
    });
    return visible;
  }

  blocksForDay(day: number): NativeCourseBlock[] {
    return this.mergedBlocks(this.visibleCells(), day);
  }

  // ---- 校历：日期、调休与可见的星期 ----

  weekNumber(): number {
    return Number(this.selectedWeek || this.result?.currentWeek || 0);
  }

  // 当前所选周某天的完整日期（yyyy-MM-dd），校历没有时为空串。
  rawDate(day: number): string {
    const week = this.weekNumber();
    return this.calendar?.weeks?.find((item: NativeCalendarWeek) => item.week === week)?.days?.[day - 1] ?? '';
  }

  dateSlot(date: string): NativeScheduleDaySlot | undefined {
    if (!date) return undefined;
    const weeks = this.calendar?.weeks ?? [];
    for (let index = 0; index < weeks.length; index += 1) {
      const day = (weeks[index].days ?? []).indexOf(date);
      if (day >= 0) return { week: weeks[index].week, day: day + 1 };
    }
    return undefined;
  }

  adjustmentOnDate(date: string): NativeScheduleAdjustment | undefined {
    if (!date) return undefined;
    return (this.calendar?.adjustments ?? []).find((item: NativeScheduleAdjustment) => {
      return item.date === date && (item.kind === 'off' || item.kind === 'swap');
    });
  }

  adjustment(day: number): NativeScheduleAdjustment | undefined {
    return this.adjustmentOnDate(this.rawDate(day));
  }

  // 调课日上的是别的日子的课：课程实际属于哪一周的星期几。添加、编辑课程按它算。
  effectiveSlot(day: number): NativeScheduleDaySlot {
    const adjustment = this.adjustment(day);
    const source = adjustment?.kind === 'swap' ? this.dateSlot(adjustment.source ?? '') : undefined;
    return source ?? { week: this.weekNumber(), day };
  }

  // 课表页上这一天实际显示的课：放假日为空，调课日是被调来那天的课。
  displayBlocks(day: number): NativeCourseBlock[] {
    if (!this.result) return [];
    const adjustment = this.adjustment(day);
    if (!adjustment) return this.blocksForDay(day);
    if (adjustment.kind === 'off') return [];
    const source = this.dateSlot(adjustment.source ?? '');
    return source ? this.blocksInWeek(this.result.cells, source.day, source.week) : [];
  }

  // 任意日期的课（月视图用）；不在教学周内的日期没有课。
  blocksOnDate(date: string): NativeCourseBlock[] {
    if (!this.result) return [];
    const slot = this.dateSlot(date);
    if (!slot) return [];
    const adjustment = this.adjustmentOnDate(date);
    if (adjustment?.kind === 'off') return [];
    if (adjustment?.kind === 'swap') {
      const source = this.dateSlot(adjustment.source ?? '');
      return source ? this.blocksInWeek(this.result.cells, source.day, source.week) : [];
    }
    return this.blocksInWeek(this.result.cells, slot.day, slot.week);
  }

  // 隐藏周末时，周末只要是调休日或者有课就仍然显示：藏起来等于把课藏了。
  visibleDays(): number[] {
    const days: number[] = [1, 2, 3, 4, 5];
    [6, 7].forEach((day: number) => {
      if ((day === 6 ? this.showSaturday : this.showSunday) || this.adjustment(day) || this.displayBlocks(day).length) days.push(day);
    });
    return days;
  }

  // ---- 显示设置 ----

  copyDisplay(from: NativeScheduleStore): void {
    this.showSaturday = from.showSaturday;
    this.showSunday = from.showSunday;
    this.sundayFirst = from.sundayFirst;
    this.rowHeight = from.rowHeight;
    this.textSize = from.textSize;
    this.compactLayout = from.compactLayout;
    this.showTeacher = from.showTeacher;
    this.showOffWeek = from.showOffWeek;
    this.showSlotTime = from.showSlotTime;
    this.showBackToWeek = from.showBackToWeek;
    this.showNowIndicator = from.showNowIndicator;
  }

  resetDisplay(): void {
    this.copyDisplay(new NativeScheduleStore());
  }

  displayIsDefault(): boolean {
    return this.rowHeight === 100 && this.textSize === 'standard' && !this.compactLayout && !this.showTeacher
      && !this.showOffWeek && this.showSlotTime && this.showNowIndicator && this.showBackToWeek
      && this.showSaturday && this.showSunday && !this.sundayFirst;
  }

  textScale(): number { return scheduleDisplayTextScale(this.textSize, this.compactLayout); }
  rowScale(): number { return scheduleNormalizedRowHeight(this.rowHeight) / 100; }

  // 周视图里排在首列的周日：它是周一的前一天，属于上一个教学周。
  leadsWeek(day: number): boolean {
    return this.sundayFirst && this.viewMode === 'week' && day === 7;
  }

  // 下面几个 shown* 是周视图某一列实际对应的日期、调休和课程；不是首列周日时和原来的一样。
  shownRawDate(day: number): string {
    return this.leadsWeek(day) ? scheduleShiftDate(this.rawDate(1), -1) : this.rawDate(day);
  }

  shownAdjustment(day: number): NativeScheduleAdjustment | undefined {
    return this.adjustmentOnDate(this.shownRawDate(day));
  }

  shownBlocks(day: number): NativeCourseBlock[] {
    return this.leadsWeek(day) ? this.blocksOnDate(this.shownRawDate(day)) : this.displayBlocks(day);
  }

  shownIsToday(day: number): boolean {
    if (this.picture) return false;
    if (!this.leadsWeek(day)) return this.isToday(day);
    const date = this.shownRawDate(day);
    return !!date && date === this.todayDate();
  }

  shownSlot(day: number): NativeScheduleDaySlot {
    if (!this.leadsWeek(day)) return this.effectiveSlot(day);
    return this.dateSlot(this.shownRawDate(day)) ?? { week: 0, day };
  }

  // 周视图从左到右画哪几天。
  weekColumns(): number[] {
    return scheduleWeekColumns(this.showSaturday, this.showSunday, this.sundayFirst && this.viewMode === 'week',
      (day: number) => !!this.shownAdjustment(day) || this.shownBlocks(day).length > 0);
  }

  // 这一列里「非本周」的课：只有整学期课表里才有别的周的课；放假和调课日按日期另有安排，不填。
  offWeekBlocks(day: number): NativeCourseBlock[] {
    if (!this.showOffWeek || !this.result || this.shownAdjustment(day)) return [];
    const week = this.leadsWeek(day) ? this.shownSlot(day).week : this.weekNumber();
    if (!week) return [];
    const other: NativeScheduleCell[] = [];
    this.result.cells.forEach((cell: NativeScheduleCell) => {
      const courses = cell.courses.filter((course: NativeScheduleCourse) => {
        return !!course.weekList?.length && !course.weekList.includes(week);
      });
      if (courses.length > 0) other.push({ day: cell.day, bigSlot: cell.bigSlot, courses });
    });
    return scheduleOffWeekBlocks(this.mergedBlocks(other, day), this.shownBlocks(day), week);
  }

  // ---- 单次停课、调课 ----

  /** The site keeps single-meeting changes, and this is the user's own timetable. */
  occurrencesEditable(): boolean {
    return !this.readOnly && this.source !== 'graduate' && Array.isArray(this.occurrenceChanges);
  }

  /** The meetings cancelled on the date this column shows, at the periods they would have taken. */
  cancelledBlocks(day: number): NativeCourseBlock[] {
    const changes = this.occurrenceChanges ?? [];
    if (this.readOnly || !this.result || !changes.length) return [];
    return this.cancelledOnDate(this.shownRawDate(day), day, this.shownSlot(day).day);
  }

  /** The same for any date (month view, exports); `day` is the weekday it is drawn as. */
  cancelledOnDate(date: string, day: number, sourceDay: number = day): NativeCourseBlock[] {
    const changes = (this.occurrenceChanges ?? []).filter((change: NativeOccurrenceChange) => change.cancelled === true && change.date === date);
    if (this.readOnly || !this.result || !date || !changes.length) return [];
    const blocks: NativeCourseBlock[] = [];
    const seen: string[] = [];
    const maxSlot = this.slotCount();
    changes.forEach((change: NativeOccurrenceChange) => {
      for (const cell of this.result?.cells ?? []) {
        if (cell.day !== sourceDay) continue;
        const course = cell.courses.find((item: NativeScheduleCourse) => (item.editKeys ?? []).includes(change.key));
        if (!course) continue;
        const id = (course.editKeys ?? [change.key])[0] + '@' + change.date;
        if (seen.includes(id)) break;
        seen.push(id);
        const startSlot = Math.max(1, Math.min(maxSlot, Number(course.startSlot) || cell.bigSlot * 2 - 1));
        const endSlot = Math.max(startSlot, Math.min(maxSlot, Number(course.endSlot) || cell.bigSlot * 2));
        blocks.push({ day, bigSlot: cell.bigSlot, startSlot, endSlot, course, cancelled: change });
        break;
      }
    });
    return blocks;
  }

  /**
   * Cancels or moves one meeting of the course saved under `keys` (one per row the site merged into
   * it), or with no `change` puts it back. Reloads the timetable once the site has it.
   */
  async changeOccurrence(keys: string[], date: string, change?: NativeOccurrenceChange): Promise<string> {
    const saver = this.occurrenceSaver;
    if (!saver || !keys.length || !date) return '这项功能需要更新网站后才能使用';
    const semester = this.prioritySemester();
    // Changes made in quick succession are saved one after another, in the order they were made
    // (iOS 4.22), so a later one never lands before an earlier one on the same course.
    const run = (): Promise<string> => saver({ semester, keys, date, change });
    const next = this.occurrenceQueue.then(run, run);
    this.occurrenceQueue = next.catch((): string => '');
    this.occurrencePending += 1;
    let message = '';
    try { message = await next; } catch (_) { message = '没能保存，请检查网络后再试'; }
    this.occurrencePending -= 1;
    if (!message) this.occurrenceSaved = true;
    // The timetable is read again once, after the last change in the queue.
    if (!this.occurrencePending && this.occurrenceSaved) {
      this.occurrenceSaved = false;
      this.load(true);
    }
    return message;
  }
  private occurrenceQueue: Promise<string> = Promise.resolve('');
  private occurrencePending: number = 0;
  private occurrenceSaved: boolean = false;

  // ---- 月视图 ----

  private todayDate(): string {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }

  // 进入月视图时默认选中：今天在本学期内就选今天，否则选所选周里当前选中的那一天。
  seedMonthSelection(reset: boolean): void {
    if (this.selectedDate && this.monthAnchor && !reset) return;
    const today = this.todayDate();
    this.selectedDate = this.dateSlot(today) ? today : (this.rawDate(this.selectedDay) || today);
    this.monthAnchor = this.selectedDate;
  }

  selectDate(date: string): void {
    if (!date || date === this.selectedDate) return;
    this.selectedDate = date;
    if (date.substring(0, 7) !== this.monthAnchor.substring(0, 7)) this.monthAnchor = date;
    this.listener?.();
  }

  moveMonth(delta: number): void {
    const anchor = this.monthAnchor || this.todayDate();
    const next = new Date(Date.UTC(Number(anchor.substring(0, 4)), Number(anchor.substring(5, 7)) - 1 + delta, 1));
    this.monthAnchor = next.toISOString().substring(0, 10);
    this.listener?.();
  }

  // 月视图里点「日视图」：跳到那一天所在的教学周。学期外的日期不能跳。
  openDate(date: string): boolean {
    const slot = this.dateSlot(date);
    if (!slot) return false;
    this.viewMode = 'day';
    this.selectedDay = slot.day;
    if (String(slot.week) !== this.selectedWeek) this.selectWeek(String(slot.week));
    else this.notify();
    return true;
  }

  // 任意一周某天的课块，合并规则与课表页一致；小组件按日期展开整学期时用。
  blocksInWeek(cells: NativeScheduleCell[], day: number, week: number): NativeCourseBlock[] {
    const visible: NativeScheduleCell[] = [];
    cells.forEach((cell: NativeScheduleCell) => {
      const courses = cell.courses.filter((course: NativeScheduleCourse) => {
        return !course.weekList?.length || course.weekList.includes(week);
      });
      if (courses.length > 0) visible.push({ day: cell.day, bigSlot: cell.bigSlot, courses });
    });
    return this.mergedBlocks(visible, day);
  }

  private mergedBlocks(cells: NativeScheduleCell[], day: number): NativeCourseBlock[] {
    const blocks: NativeCourseBlock[] = [];
    const maxSlot = this.slotCount();
    cells.filter((cell: NativeScheduleCell) => cell.day === day).forEach((cell: NativeScheduleCell) => {
      cell.courses.forEach((course: NativeScheduleCourse) => {
        const fallbackStart = Math.max(1, Math.min(maxSlot, cell.bigSlot * 2 - 1));
        const fallbackEnd = Math.max(fallbackStart, Math.min(maxSlot, cell.bigSlot * 2));
        const startSlot = Math.max(1, Math.min(maxSlot, Number(course.startSlot) || fallbackStart));
        const endSlot = Math.max(startSlot, Math.min(maxSlot, Number(course.endSlot) || fallbackEnd));
        const block: NativeCourseBlock = { day, bigSlot: cell.bigSlot, startSlot, endSlot, course };
        const index = blocks.findIndex((candidate: NativeCourseBlock) => this.canMergeBlocks(candidate, block));
        if (index < 0) {
          blocks.push({ day, bigSlot: Math.ceil(startSlot / 2), startSlot, endSlot,
            course: this.courseWithRange(course, startSlot, endSlot) });
          return;
        }
        const previous = blocks[index];
        previous.endSlot = Math.max(previous.endSlot, endSlot);
        previous.bigSlot = Math.ceil(previous.startSlot / 2);
        previous.course = this.courseWithRange(previous.course, previous.startSlot, previous.endSlot, course);
      });
    });
    return blocks.sort((left: NativeCourseBlock, right: NativeCourseBlock) => left.startSlot - right.startSlot);
  }

  private canMergeBlocks(left: NativeCourseBlock, right: NativeCourseBlock): boolean {
    if (left.course.customId || right.course.customId) return left.course.customId === right.course.customId
      && this.rangesOverlap(left, right);
    const sameName = this.identityPart(left.course.name) === this.identityPart(right.course.name);
    const sameTeacher = this.teachersCompatible(left.course.teacher, right.course.teacher);
    const sameLocation = this.locationsCompatible(left.course.location, right.course.location);
    const overlaps = this.rangesOverlap(left, right);
    const adjacent = left.endSlot + 1 === right.startSlot || right.endSlot + 1 === left.startSlot;
    const leftIdentity = this.explicitIdentity(left.course);
    const rightIdentity = this.explicitIdentity(right.course);
    if (leftIdentity && rightIdentity && leftIdentity !== rightIdentity) return false;
    return sameName && sameTeacher && sameLocation && (overlaps || adjacent);
  }

  private rangesOverlap(left: NativeCourseBlock, right: NativeCourseBlock): boolean {
    return left.startSlot <= right.endSlot && right.startSlot <= left.endSlot;
  }

  private teachersCompatible(left?: string, right?: string): boolean {
    const a = this.teacherIdentity(left);
    const b = this.teacherIdentity(right);
    return !a || !b || a === b;
  }

  private locationsCompatible(left?: string, right?: string): boolean {
    const a = this.locationIdentity(left);
    const b = this.locationIdentity(right);
    return !a || !b || a === b;
  }

  private explicitIdentity(course: NativeScheduleCourse): string {
    if (course.sourceKey) return `source:${course.sourceKey}`;
    if (course.nativeId && (course.nativeId.startsWith('source:') || course.nativeId.startsWith('custom:'))) {
      return course.nativeId;
    }
    return '';
  }

  private identityPart(value?: string): string {
    return (value ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, '')
      .replace(/[.,，。:：;；/\\()[\]{}【】_—–~～-]+/g, '');
  }

  private teacherIdentity(value?: string): string {
    return this.identityPart(value).replace(/(?:其他正高级|其他副高级|正高级|副高级|主任医师|副主任医师|高级实验师|副研究员|实验师|研究员|副教授|教授|讲师|助教|未评级)$/u, '');
  }

  private locationIdentity(value?: string): string {
    const compact = this.identityPart(value);
    const match = compact.match(/[a-z]?\d{2,4}[a-z]?$/i);
    if (!match) return compact;
    const prefix = compact.slice(0, compact.length - match[0].length);
    if (!prefix || !/[a-z0-9]$/i.test(prefix)) return match[0];
    return compact;
  }

  // A note someone wrote wins over the period label of the other half of a merged block.
  private sourceNote(course: NativeScheduleCourse, next?: NativeScheduleCourse): string | undefined {
    const own = course.sourceNote ?? course.slotNote;
    const other = next?.sourceNote ?? next?.slotNote;
    return scheduleCourseNote(own) ? own : scheduleCourseNote(other) ? other : own ?? other;
  }

  /** What the editor and the course details show as the note. */
  courseNote(course?: NativeScheduleCourse): string {
    return scheduleCourseNote(course?.sourceNote, course?.slotNote);
  }

  private slotLabel(start: number, end: number): string {
    const first = String(start).padStart(2, '0');
    return start === end ? `${first}节` : `${first}-${String(end).padStart(2, '0')}节`;
  }

  private courseWithRange(course: NativeScheduleCourse, startSlot: number, endSlot: number, next?: NativeScheduleCourse): NativeScheduleCourse {
    const weekList: number[] = [];
    (course.weekList ?? []).forEach((week: number) => {
      if (!weekList.includes(week)) weekList.push(week);
    });
    (next?.weekList ?? []).forEach((week: number) => {
      if (!weekList.includes(week)) weekList.push(week);
    });
    weekList.sort((a: number, b: number) => a - b);
    return { name: course.name, nativeId: course.nativeId ?? next?.nativeId, teacher: course.teacher ?? next?.teacher, weeks: weekList.length ? this.weekText(weekList) : (course.weeks || next?.weeks || ''), weekList,
      location: course.location ?? next?.location, slotNote: this.slotLabel(startSlot, endSlot),
      sourceNote: this.sourceNote(course, next), startSlot, endSlot,
      sourceKey: course.sourceKey, customId: course.customId, custom: course.custom, orphaned: course.orphaned,
      customStartTime: course.customStartTime ?? next?.customStartTime, customEndTime: course.customEndTime ?? next?.customEndTime,
      editKeys: this.mergedKeys(course.editKeys, next?.editKeys), occurrenceKey: course.occurrenceKey ?? next?.occurrenceKey,
      occurrenceFrom: course.occurrenceFrom ?? next?.occurrenceFrom, sourceWeeks: course.sourceWeeks ?? next?.sourceWeeks };
  }

  private mergedKeys(left?: string[], right?: string[]): string[] | undefined {
    if (!left?.length && !right?.length) return undefined;
    const keys: string[] = [];
    (left ?? []).concat(right ?? []).forEach((key: string) => { if (key && !keys.includes(key)) keys.push(key); });
    return keys;
  }

  private weekText(values: number[]): string {
    if (!values.length) return '';
    const ranges: string[] = [];
    let start = values[0];
    let end = values[0];
    values.slice(1).forEach((value: number) => {
      if (value === end + 1) { end = value; return; }
      ranges.push(start === end ? `${start}` : `${start}-${end}`);
      start = value; end = value;
    });
    ranges.push(start === end ? `${start}` : `${start}-${end}`);
    return `${ranges.join('、')}周`;
  }

  semesterOptions(): NativeScheduleSemester[] {
    return this.navigationSemesters;
  }

  weekOptions(): NativeScheduleWeek[] {
    return this.result?.weeks ?? this.navigationWeeks;
  }

  previewWeek(week: string): NativeScheduleStore {
    const preview = new NativeScheduleStore();
    preview.dataRevision = this.dataRevision;
    preview.selectedSemester = this.selectedSemester;
    preview.selectedWeek = week;
    preview.selectedDay = this.selectedDay;
    preview.viewMode = this.viewMode;
    preview.calendar = this.calendar;
    preview.periods = this.periods;
    preview.source = this.source;
    preview.readOnly = this.readOnly;
    preview.copyDisplay(this);
    preview.completeSemester = this.completeSemester;
    preview.occurrenceChanges = this.occurrenceChanges;
    // Adjacent pages may only display a matching cached week or a complete term.
    const cached = this.freshCache(this.selectedSemester, week);
    preview.result = week === this.selectedWeek ? this.result : cached?.snapshot.data;
    preview.status = week === this.selectedWeek ? this.status : preview.result ? 'loaded' : 'loading';
    preview.errorMessage = week === this.selectedWeek ? this.errorMessage : '';
    return preview;
  }

  /**
   * The week as 分享这一周 draws it (iOS 4.22): this timetable's style, colours, priorities and shown
   * days, at the standard row height and text size, without courses of other weeks, today or now.
   * Classic is drawn light; the other styles keep the appearance on screen.
   */
  pictureWeek(week: string): NativeScheduleStore {
    const picture = this.previewWeek(week);
    picture.picture = true;
    picture.readOnly = true;
    picture.viewMode = 'week';
    picture.visualStyle = this.visualStyle;
    picture.palette = this.palette;
    picture.dark = this.visualStyle === 'classic' ? false : this.dark;
    picture.prioritiesBySemester = this.prioritiesBySemester;
    picture.priorityRevision = this.priorityRevision;
    picture.rowHeight = 100;
    picture.textSize = 'standard';
    picture.compactLayout = false;
    picture.showOffWeek = false;
    picture.showNowIndicator = false;
    return picture;
  }

  selectedSemesterIndex(): number {
    return Math.max(0, this.semesterOptions().findIndex((item: NativeScheduleSemester) => item.value === this.selectedSemester));
  }

  selectedWeekIndex(): number {
    return Math.max(0, this.weekOptions().findIndex((item: NativeScheduleWeek) => item.value === this.selectedWeek));
  }

  canMoveWeek(delta: number): boolean {
    const index = this.weekOptions().findIndex((item: NativeScheduleWeek) => item.value === this.selectedWeek);
    return index >= 0 && index + delta >= 0 && index + delta < this.weekOptions().length;
  }

  moveWeek(delta: number): void {
    if (!this.canMoveWeek(delta)) return;
    this.selectWeek(this.weekOptions()[this.selectedWeekIndex() + delta].value);
  }

  dayDate(day: number): string {
    const week = Number(this.selectedWeek || this.result?.currentWeek || 0);
    const calendarWeek = this.calendar?.weeks?.find((item: NativeCalendarWeek) => item.week === week);
    const value = calendarWeek?.days?.[day - 1] ?? '';
    return value.length >= 10 ? value.substring(5) : value;
  }

  isToday(day: number): boolean {
    const week = Number(this.selectedWeek || this.result?.currentWeek || 0);
    const value = this.calendar?.weeks?.find((item: NativeCalendarWeek) => item.week === week)?.days?.[day - 1];
    if (!value) return false;
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    return value === today;
  }

  currentWeekValue(): string {
    if (this.calendar?.currentWeek) return String(this.calendar.currentWeek);
    const current = this.weekOptions().find((item: NativeScheduleWeek) => item.current);
    return current?.value ?? this.result?.currentWeek ?? '';
  }

  slotCount(): number {
    return this.periods.reduce((count: number, period: NativeSchedulePeriod) => Math.max(count, period.number), 1);
  }

  slots(): number[] {
    const slots: number[] = [];
    for (let number = 1; number <= this.slotCount(); number++) slots.push(number);
    return slots;
  }

  slotStart(number: number): string {
    return this.periods.find((period: NativeSchedulePeriod) => period.number === number)?.startTime ?? '';
  }

  slotEnd(number: number): string {
    return this.periods.find((period: NativeSchedulePeriod) => period.number === number)?.endTime ?? '';
  }

  // A course that does not follow the periods starts and ends at its own time (both HH:MM, end after start).
  blockStart(block: NativeCourseBlock): string {
    const own = ownCourseTime(block.course);
    return own.length ? own[0] : this.slotStart(block.startSlot);
  }

  blockEnd(block: NativeCourseBlock): string {
    const own = ownCourseTime(block.course);
    return own.length ? own[1] : this.slotEnd(block.endSlot);
  }

  private snapshotPeriods(snapshot: NativeScheduleSnapshot): NativeSchedulePeriod[] {
    const configured = snapshot.calendar?.periods?.map((period: NativeCalendarPeriod): NativeSchedulePeriod =>
      ({ number: period.id, startTime: period.start, endTime: period.end }));
    const valid = (configured?.length ? configured : snapshot.periods ?? [])
      .filter((period: NativeSchedulePeriod) => Number.isInteger(period.number) && period.number >= 1 && period.number <= 30)
      .sort((left: NativeSchedulePeriod, right: NativeSchedulePeriod) => left.number - right.number);
    return valid.length ? valid : BUNDLED_PERIODS.slice();
  }

  private applySnapshot(snapshot: NativeScheduleSnapshot, fromCache: boolean): void {
    if (!snapshot.data) return;
    this.rememberNavigationSemesters(snapshot);
    this.result = snapshot.data;
    this.navigationWeeks = snapshot.data.weeks;
    this.calendar = snapshot.calendar;
    this.completeSemester = snapshot.completeSemester === true;
    this.periods = this.snapshotPeriods(snapshot);
    this.occurrenceChanges = Array.isArray(snapshot.occurrenceChanges) ? snapshot.occurrenceChanges : undefined;
    if (!this.selectedSemester) this.selectedSemester = snapshot.data.currentSemester;
    if (!this.selectedWeek) {
      this.selectedWeek = snapshot.data.currentWeek || (snapshot.calendar?.currentWeek ? String(snapshot.calendar.currentWeek) : '');
    }
    this.source = snapshot.source ?? snapshot.data.source ?? '';
    this.lastUpdatedAt = this.snapshotTime(snapshot);
    this.errorMessage = '';
    this.status = 'loaded';
    if (!fromCache && this.selectedDay < 1) this.selectedDay = 1;
    this.notify();
  }

  private rememberNavigationSemesters(snapshot: NativeScheduleSnapshot): void {
    const canonical = this.uniqueSemesters(snapshot.calendar?.semesters?.length
      ? snapshot.calendar.semesters
      : snapshot.data?.semesters);
    // A term selected from the picker is a data request, not a new authority
    // for the picker. Older JWXT pages sometimes echo course/history filters as
    // bogus term options. Keep the last verified option set while switching,
    // otherwise one broken historic response can turn five real terms into a
    // long, unusable list. A fresh automatic/current-term load is allowed to
    // replace it so the list can advance naturally when a new term begins.
    if (!this.navigationSemesters.length || !this.selectedSemester) {
      this.navigationSemesters = canonical;
    }
  }

  private uniqueSemesters(items?: NativeScheduleSemester[]): NativeScheduleSemester[] {
    const values: NativeScheduleSemester[] = [];
    const indexByValue: Map<string, number> = new Map<string, number>();
    items?.forEach((item: NativeScheduleSemester) => {
      const value = item.value.trim();
      if (!value) return;
      const index = indexByValue.get(value);
      if (index === undefined) {
        indexByValue.set(value, values.length);
        values.push({ value, label: item.label || value, current: item.current });
      } else if (item.current) {
        values[index].current = true;
      }
    });
    return values;
  }

  private fail(message: string): void {
    this.errorMessage = message || '课表暂时无法加载，请重试';
    this.status = this.result ? 'loaded' : 'failed';
    this.notify();
  }

  private remember(snapshot: NativeScheduleSnapshot): void {
    if (!snapshot.data) return;
    const semester = snapshot.data.currentSemester;
    const week = snapshot.data.currentWeek;
    const entry: NativeScheduleCacheEntry = { snapshot, savedAt: this.snapshotTime(snapshot) };
    if (snapshot.completeSemester) {
      const obsoleteKeys: string[] = [];
      this.cache.forEach((_value: NativeScheduleCacheEntry, key: string) => {
        if (key.startsWith(`${semester}|`)) obsoleteKeys.push(key);
      });
      obsoleteKeys.forEach((key: string) => this.cache.delete(key));
      this.cache.set(`${semester}|*`, entry);
    } else {
      this.cache.set(`${semester}|${week}`, entry);
    }
    this.trimCache();
    this.dataRevision += 1;
    this.persistCache();
  }

  private freshCache(semester: string, week: string): NativeScheduleCacheEntry | undefined {
    if (!semester) return undefined;
    const entry = this.cache.get(`${semester}|*`) ?? this.cache.get(`${semester}|${week}`);
    if (!entry) return undefined;
    if (Date.now() - entry.savedAt > CACHE_LIFETIME_MS) {
      this.cache.delete(`${semester}|*`);
      this.cache.delete(`${semester}|${week}`);
      return undefined;
    }
    return entry;
  }

  private trimCache(): void {
    const semesters: string[] = [];
    this.cache.forEach((_value: NativeScheduleCacheEntry, key: string) => {
      const semester = key.split('|')[0];
      if (!semesters.includes(semester)) semesters.push(semester);
    });
    while (semesters.length > MAX_SEMESTERS) {
      const oldest = semesters.shift();
      if (!oldest) break;
      const keys: string[] = [];
      this.cache.forEach((_value: NativeScheduleCacheEntry, key: string) => {
        if (key.startsWith(`${oldest}|`)) keys.push(key);
      });
      keys.forEach((key: string) => this.cache.delete(key));
    }
  }

  private snapshotTime(snapshot: NativeScheduleSnapshot): number {
    if (typeof snapshot.fetchedAt === 'number') return snapshot.fetchedAt;
    if (typeof snapshot.fetchedAt === 'string') {
      const parsed = Date.parse(snapshot.fetchedAt);
      if (Number.isFinite(parsed)) return parsed;
    }
    return Date.now();
  }

  private notifyPriority(): void {
    if (!this.requester || !this.selectedSemester || !this.selectedWeek) return;
    this.requester({
      id: '',
      semester: this.selectedSemester,
      week: this.selectedWeek,
      force: false
    });
  }

  private notify(): void {
    this.persistCache();
    this.listener?.();
  }
}

// ---- 显示设置的规则（不依赖界面，测试直接调用） ----

export const SCHEDULE_ROW_HEIGHT_MIN = 70;
export const SCHEDULE_ROW_HEIGHT_MAX = 180;
export const SCHEDULE_ROW_HEIGHT_STEP = 5;

export function scheduleNormalizedRowHeight(value: number): number {
  if (!Number.isFinite(value)) return 100;
  const stepped = Math.round(value / SCHEDULE_ROW_HEIGHT_STEP) * SCHEDULE_ROW_HEIGHT_STEP;
  return Math.min(SCHEDULE_ROW_HEIGHT_MAX, Math.max(SCHEDULE_ROW_HEIGHT_MIN, stepped));
}

export function scheduleNormalizedTextSize(value: string): string {
  return value === 'small' || value === 'large' ? value : 'standard';
}

// 紧凑排版再收一点，好让同一格里多放一行。
export function scheduleDisplayTextScale(size: string, compact: boolean): number {
  const base = size === 'small' ? 0.88 : size === 'large' ? 1.16 : 1;
  return base * (compact ? 0.92 : 1);
}

// 周视图从左到右画哪几天（1 是周一，7 是周日）。关掉的周六、周日只要 keeps 说那天有课或调休就留着。
export function scheduleWeekColumns(showSaturday: boolean, showSunday: boolean, sundayFirst: boolean,
  keeps: (day: number) => boolean): number[] {
  const days: number[] = [1, 2, 3, 4, 5];
  if (showSaturday || keeps(6)) days.push(6);
  if (showSunday || keeps(7)) {
    if (sundayFirst) days.unshift(7);
    else days.push(7);
  }
  return days;
}

// yyyy-MM-dd 前后挪几天；读不出日期时返回空串。
export function scheduleShiftDate(date: string, days: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return '';
  const moved = new Date(Date.UTC(Number(date.substring(0, 4)), Number(date.substring(5, 7)) - 1, Number(date.substring(8, 10)) + days));
  return moved.toISOString().substring(0, 10);
}

function scheduleBlocksOverlap(left: NativeCourseBlock, right: NativeCourseBlock): boolean {
  return left.startSlot <= right.endSlot && right.startSlot <= left.endSlot;
}

// 离这一周最近的一次上课：先看后面的周，再看已经过去的周；-1 表示没有别的周。
function scheduleOccurrenceDistance(weeks: number[], week: number): number {
  let upcoming = -1;
  let past = -1;
  weeks.forEach((value: number) => {
    if (value > week && (upcoming < 0 || value < upcoming)) upcoming = value;
    if (value < week && value > past) past = value;
  });
  if (upcoming > 0) return upcoming - week;
  return past > 0 ? 1000 + week - past : -1;
}

// 某一天里要淡显的「非本周」课程：这一周不上，而且它的节次本周是空的；同一格只留最近要上的那一门。
export function scheduleOffWeekBlocks(candidates: NativeCourseBlock[], taken: NativeCourseBlock[], week: number): NativeCourseBlock[] {
  const ranked: NativeCourseBlock[] = candidates.filter((block: NativeCourseBlock) => {
    const weeks = block.course.weekList ?? [];
    if (!weeks.length || weeks.includes(week)) return false;
    if (scheduleOccurrenceDistance(weeks, week) < 0) return false;
    return !taken.some((item: NativeCourseBlock) => scheduleBlocksOverlap(item, block));
  });
  ranked.sort((left: NativeCourseBlock, right: NativeCourseBlock) => {
    return scheduleOccurrenceDistance(left.course.weekList ?? [], week) - scheduleOccurrenceDistance(right.course.weekList ?? [], week)
      || left.startSlot - right.startSlot;
  });
  const chosen: NativeCourseBlock[] = [];
  ranked.forEach((block: NativeCourseBlock) => {
    if (!chosen.some((item: NativeCourseBlock) => scheduleBlocksOverlap(item, block))) chosen.push(block);
  });
  return chosen;
}

/** A read-only store showing one snapshot, laid out with its own calendar (exports, comparisons). */
export function nativeScheduleStoreOf(snapshot: NativeScheduleSnapshot): NativeScheduleStore {
  const store = new NativeScheduleStore();
  const raw = JSON.stringify(snapshot);
  store.readOnly = true;
  store.attach((request: NativeScheduleRequest) => { if (request.id) store.acceptResult(request.id, raw); }, () => undefined);
  store.markBridgeReady();
  return store;
}
