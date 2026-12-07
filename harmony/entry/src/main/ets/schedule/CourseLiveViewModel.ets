import { LocalScheduleBlocks, LocalScheduleRecord, localScheduleRecord } from './NativeWidgetLocalSchedule';
import { NativeScheduleSnapshot } from './NativeScheduleStore';
import { LiveCourse, LiveFrame, LivePlanWindow, LiveSegment, LiveText, liveActivityId, liveClock, liveEndedText, liveFrameAt,
  livePlanWindow, liveSegmentAt, liveSegments, liveSequence, liveText, liveViewError, liveViewGone } from './CourseLiveViewTimeline';

// 「上课实况窗」（docs/harmony-live-view.md）。用户打开开关后，课程计划交给服务端，由 Push Kit 到点创建、更新、结束，
// App 不必在运行；服务端没配推送时由这里在 App 开着的时候自己做。

export interface LiveViewCard {
  id: number;
  sequence: number;
  // Rings: it appears, the next class is announced, or a room changed.
  alert: boolean;
  remaining: number;
  frame: LiveFrame;
  text: LiveText;
}

/** The system's side. Failures are Errors whose message is the system's code. */
export interface CourseLiveViewPlatform {
  enabled(): Promise<boolean>;
  start(card: LiveViewCard): Promise<void>;
  update(card: LiveViewCard): Promise<void>;
  // `finished`: the classes are over. Otherwise it was cut short and leaves nothing behind.
  stop(id: number, sequence: number, text: LiveText, finished: boolean): Promise<void>;
  // This phone's push token, empty when there is none to be had.
  token(): Promise<string>;
}

export interface LiveViewStatus {
  available: boolean;
  remote: boolean;
}

export interface LiveViewPlanBody {
  installationId: string;
  token: string;
  leadMinutes: number;
  from: number;
  to: number;
  courses: LiveCourse[];
}

export interface LiveViewPlanReply {
  remote: boolean;
  generation?: number;
  revoke?: string;
}

/** The site's side, through the signed-in page; undefined when it cannot be reached. */
export interface CourseLiveViewApi {
  status(): Promise<LiveViewStatus | undefined>;
  plan(body: LiveViewPlanBody): Promise<LiveViewPlanReply | undefined>;
  revoke(capability: string): Promise<boolean>;
}

export interface LiveViewSaved {
  installationId: string;
  // The account that switched it on; empty while it is off.
  owner: string;
  // What the server last said to that account, for a start without a network.
  available: boolean;
  lead: number;
  generation: number;
  // The server keeps it up to date.
  remote: boolean;
  // What was sent last and when, and what takes it back.
  digest: string;
  syncedAt: number;
  revoke: string;
  // The live view this phone put up itself.
  shownId: number;
  shownSegment: string;
  shownName: string;
  shownEnd: number;
  // A segment whose live view the user swiped away is left alone.
  dismissed: string;
}

export function emptyLiveViewSaved(installationId: string): LiveViewSaved {
  return { installationId, owner: '', available: false, lead: 15, generation: 0, remote: false, digest: '', syncedAt: 0, revoke: '',
    shownId: 0, shownSegment: '', shownName: '', shownEnd: 0, dismissed: '' };
}

/** What this phone kept, or a fresh start under `installationId`. */
export function readLiveViewSaved(raw: string, installationId: string): LiveViewSaved {
  const saved = emptyLiveViewSaved(installationId);
  try {
    const kept = JSON.parse(raw) as LiveViewSaved;
    if (!kept.installationId) return saved;
    saved.installationId = kept.installationId;
    saved.owner = kept.owner ?? '';
    saved.available = kept.available === true;
    saved.lead = kept.lead === 30 ? 30 : 15;
    saved.generation = kept.generation ?? 0;
    saved.remote = kept.remote === true;
    saved.digest = kept.digest ?? '';
    saved.syncedAt = kept.syncedAt ?? 0;
    saved.revoke = kept.revoke ?? '';
    saved.shownId = kept.shownId ?? 0;
    saved.shownSegment = kept.shownSegment ?? '';
    saved.shownName = kept.shownName ?? '';
    saved.shownEnd = kept.shownEnd ?? 0;
    saved.dismissed = kept.dismissed ?? '';
  } catch (_) {}
  return saved;
}

interface LiveViewRevoke {
  revoke: string;
}

/** The site's routes (server/src/routes/harmonyLiveView.ts). `request` answers the data as JSON text, or nothing. */
export class LiveViewRequests implements CourseLiveViewApi {
  private request: (method: string, path: string, body: string) => Promise<string>;

  constructor(request: (method: string, path: string, body: string) => Promise<string>) { this.request = request; }

  async status(): Promise<LiveViewStatus | undefined> {
    const raw = await this.request('GET', '', '');
    return raw ? JSON.parse(raw) as LiveViewStatus : undefined;
  }

  async plan(body: LiveViewPlanBody): Promise<LiveViewPlanReply | undefined> {
    const raw = await this.request('PUT', '/plan', JSON.stringify(body));
    return raw ? JSON.parse(raw) as LiveViewPlanReply : undefined;
  }

  async revoke(capability: string): Promise<boolean> {
    const body: LiveViewRevoke = { revoke: capability };
    return (await this.request('POST', '/revoke', JSON.stringify(body))) !== '';
  }
}

const RESYNC_MS: number = 12 * 3600000;

@Observed
export class CourseLiveViewModel {
  visible: boolean = false;
  busy: boolean = false;
  // The server offers it to this account.
  available: boolean = false;
  enabled: boolean = false;
  lead: number = 15;
  remote: boolean = false;
  message: string = '';
  // The server can look after it, so switching it on sends the classes there.
  cloud: boolean = false;
  // The class now or next, for the panel.
  preview?: LiveCourse;
  previewLabel: string = '';
  private account: string = '';
  private serverRemote: boolean = false;
  private record?: LocalScheduleRecord;
  private saved: LiveViewSaved = emptyLiveViewSaved('');
  private shownFrame: string = '';
  private shownPlace: string = '';
  private shownPhase: string = '';
  private shownStart: number = 0;
  private foreground: boolean = true;
  private queue: Promise<void> = Promise.resolve();
  private platform?: CourseLiveViewPlatform;
  private api?: CourseLiveViewApi;
  private persist: (saved: LiveViewSaved) => void = () => undefined;
  private clock: () => number = () => Date.now();

  attach(platform: CourseLiveViewPlatform, api: CourseLiveViewApi, saved: LiveViewSaved, persist: (saved: LiveViewSaved) => void,
    clock: () => number = () => Date.now()): void {
    this.platform = platform;
    this.api = api;
    this.saved = saved;
    this.persist = persist;
    this.clock = clock;
    this.publish();
    this.refresh();
  }

  /** `current` is false while another semester is on the screen: its classes are not today's. */
  acceptSnapshot(snapshot: NativeScheduleSnapshot | undefined, blocks: LocalScheduleBlocks, current: boolean = true): void {
    if (!snapshot || snapshot.error || !snapshot.auth?.authenticated) return;
    const account = (snapshot.auth.account ?? '').trim();
    if (!account) return;
    if (account !== this.account) {
      this.account = account;
      this.record = undefined;
      this.available = this.saved.owner === account && this.saved.available;
      // Switched on by another account on this phone: its classes go, its switch waits for it.
      if (this.saved.owner && this.saved.owner !== account) void this.withdraw(false);
      void this.refreshStatus();
    }
    this.publish();
    if (current) {
      const record = localScheduleRecord(snapshot, blocks, this.record);
      if (record) this.record = record;
    }
    this.refresh();
    void this.sync();
  }

  /** Nothing of the account stays on the lock screen. The switch comes back on with the same account. */
  signOut(): void {
    if (!this.account && !this.saved.revoke && !this.saved.shownId) return;
    this.account = '';
    this.record = undefined;
    this.available = false;
    this.preview = undefined;
    this.message = '';
    this.publish();
    void this.withdraw(false);
  }

  setForeground(value: boolean): void {
    this.foreground = value;
    if (value) { this.refresh(); void this.sync(); }
  }

  open(): void { this.visible = true; this.message = ''; this.refresh(); void this.refreshStatus(); }
  close(): void { this.visible = false; }

  async refreshStatus(): Promise<void> {
    const status = await this.api?.status();
    if (!status) return;
    this.available = status.available;
    this.serverRemote = status.remote;
    this.cloud = status.remote;
    if (this.account && this.saved.owner === this.account) this.saved.available = status.available;
    if (!status.remote) this.saved.remote = false;
    this.save();
    this.publish();
    await this.sync();
    this.refresh();
  }

  async setEnabled(value: boolean): Promise<void> {
    if (this.busy) return;
    if (!value) {
      this.message = '';
      await this.withdraw(true);
      return;
    }
    if (!this.available || !this.account || !this.platform) { this.message = '实况窗还没有开放'; return; }
    this.busy = true;
    try {
      if (!(await this.platform.enabled())) { this.message = liveViewError(1003500004); return; }
      this.message = '';
      this.saved.owner = this.account;
      this.saved.available = true;
      this.saved.generation += 1;
      this.saved.dismissed = '';
      this.saved.digest = '';
      this.save();
      this.publish();
    } catch (error) {
      this.message = liveViewError(Number((error as Error).message));
      return;
    } finally {
      this.busy = false;
    }
    await this.sync(true);
    this.refresh();
  }

  async pushToken(): Promise<string> { return this.platform ? this.platform.token() : ''; }

  async setLead(value: number): Promise<void> {
    if (this.saved.lead === value) return;
    this.saved.lead = value;
    this.save();
    this.publish();
    this.refresh();
    await this.sync(true);
  }

  /** Hands the next two weeks to the server, when they changed or half a day has passed. */
  async sync(force: boolean = false): Promise<void> {
    if (!this.active() || !this.serverRemote) return;
    const window = livePlanWindow(this.record, this.clock());
    if (!window) return;
    const digest = this.planDigest(window);
    if (!force && digest === this.saved.digest && this.clock() - this.saved.syncedAt < RESYNC_MS) return;
    await this.enqueue(async () => {
      if (!this.active() || !this.platform || !this.api) return;
      if (!force && digest === this.saved.digest && this.clock() - this.saved.syncedAt < RESYNC_MS) return;
      const owner = this.saved.owner;
      const token = await this.platform.token();
      if (!token || !this.active()) return;
      const reply = await this.api.plan({ installationId: this.saved.installationId, token, leadMinutes: this.saved.lead,
        from: window.from, to: window.to, courses: window.courses });
      if (!reply) return;
      if (reply.remote && reply.revoke && this.saved.owner !== owner) {
        // Switched off while it was on its way.
        await this.api.revoke(reply.revoke);
        return;
      }
      // Both must not look after the same live view: this phone's own goes first.
      if (reply.remote) await this.takeDown();
      this.saved.remote = reply.remote;
      this.saved.generation = reply.generation ?? this.saved.generation;
      this.saved.revoke = reply.revoke ?? this.saved.revoke;
      this.saved.digest = reply.remote ? digest : '';
      this.saved.syncedAt = this.clock();
      this.save();
      this.publish();
    });
  }

  /** Every quarter of a minute while the app runs, and whenever something changed. */
  refresh(): void {
    const now = this.clock();
    const window = livePlanWindow(this.record, now);
    const segments = liveSegments(window?.courses ?? [], this.saved.lead * 60000);
    this.describe(segments, now);
    if (!this.active() || this.saved.remote) {
      // Not before it is known whose phone this is: after a restart the one on the screen stays.
      if (this.saved.shownId && this.account && !this.active()) void this.enqueue(() => this.takeDown());
      return;
    }
    if (!window) return;
    void this.enqueue(() => this.showLocally(segments));
  }

  private async showLocally(segments: LiveSegment[]): Promise<void> {
    if (!this.active() || this.saved.remote || !this.platform) return;
    const now = this.clock();
    const segment = liveSegmentAt(segments, now);
    if (this.saved.shownId && (!segment || segment.key !== this.saved.shownSegment)) await this.takeDown();
    if (!segment || segment.key === this.saved.dismissed) return;
    const frame = liveFrameAt(segment, now);
    const shown = this.saved.shownId !== 0;
    if (shown && frame.key === this.shownFrame) return;
    // The system lets an app put one up only while it is in use.
    if (!shown && !this.foreground) return;
    const relocated = shown && this.shownPhase === frame.phase && this.shownStart === frame.course.startAt
      && this.shownPlace !== frame.course.location;
    const id = shown ? this.saved.shownId : liveActivityId(segment, this.saved.generation);
    const card: LiveViewCard = { id, sequence: liveSequence(now), frame, remaining: Math.max(0, frame.until - now),
      alert: relocated || !shown || (frame.phase !== 'inClass' && this.shownPhase !== '' && this.shownPhase !== frame.phase),
      text: liveText(frame, relocated && frame.phase !== 'inClass') };
    try {
      if (shown) await this.platform.update(card);
      else await this.platform.start(card);
    } catch (error) {
      const code = Number((error as Error).message);
      if (shown && liveViewGone(code)) {
        this.saved.dismissed = segment.key;
        this.forget();
        return;
      }
      // Already there under this id: it was put up before the app was restarted.
      if (shown || code !== 1003500006) throw error as Error;
    }
    this.saved.shownId = id;
    this.saved.shownSegment = segment.key;
    this.saved.shownName = segment.courses[segment.courses.length - 1].name;
    this.saved.shownEnd = segment.endAt;
    this.shownFrame = frame.key;
    this.shownPhase = frame.phase;
    this.shownStart = frame.course.startAt;
    this.shownPlace = frame.course.location;
    this.message = '';
    this.save();
    if (!this.active()) await this.takeDown();
  }

  private async takeDown(): Promise<void> {
    if (!this.saved.shownId || !this.platform) return;
    const now = this.clock();
    try {
      await this.platform.stop(this.saved.shownId, liveSequence(now), liveEndedText(this.saved.shownName || '课程'), now >= this.saved.shownEnd);
    } catch (error) {
      if (!liveViewGone(Number((error as Error).message))) throw error as Error;
    }
    this.forget();
  }

  private forget(): void {
    this.saved.shownId = 0;
    this.saved.shownSegment = '';
    this.saved.shownName = '';
    this.saved.shownEnd = 0;
    this.shownFrame = '';
    this.shownPhase = '';
    this.shownStart = 0;
    this.shownPlace = '';
    this.save();
  }

  /** Takes everything down, here and on the server. `off` also turns the switch off. */
  private async withdraw(off: boolean): Promise<void> {
    const capability = this.saved.revoke;
    const remoteId = this.remoteShownId();
    if (off) this.saved.owner = '';
    this.saved.remote = false;
    this.saved.digest = '';
    this.save();
    this.publish();
    await this.enqueue(async () => {
      await this.takeDown();
      if (remoteId && this.platform) {
        try { await this.platform.stop(remoteId, liveSequence(this.clock()), liveEndedText('课程'), false); } catch (_) {}
      }
      if (!capability || !this.api) return;
      // Kept until the server has it: tried again with the next withdrawal or sync.
      if (await this.api.revoke(capability) && this.saved.revoke === capability) { this.saved.revoke = ''; this.save(); }
    });
  }

  /** The live view the server has put up by now, if any. */
  private remoteShownId(): number {
    if (!this.saved.remote) return 0;
    const now = this.clock();
    const segments = liveSegments(livePlanWindow(this.record, now)?.courses ?? [], this.saved.lead * 60000);
    const segment = liveSegmentAt(segments, now);
    return segment ? liveActivityId(segment, this.saved.generation) : 0;
  }

  private active(): boolean {
    return this.available && this.account !== '' && this.saved.owner === this.account;
  }

  private planDigest(window: LivePlanWindow): string {
    return JSON.stringify([window.from, window.to, this.saved.lead, window.courses]);
  }

  private describe(segments: LiveSegment[], now: number): void {
    const courses: LiveCourse[] = [];
    segments.forEach((segment: LiveSegment) => segment.courses.forEach((course: LiveCourse) => courses.push(course)));
    const course = courses.find((item: LiveCourse) => item.endAt > now);
    this.preview = course;
    this.previewLabel = !course ? '' : course.startAt <= now ? '正在上课'
      : course.startAt - now < 86400000 && new Date(course.startAt + 28800000).getUTCDate() === new Date(now + 28800000).getUTCDate()
        ? `今天 ${liveClock(course.startAt)}` : '下一节课';
  }

  private publish(): void {
    this.enabled = this.account !== '' && this.saved.owner === this.account;
    this.lead = this.saved.lead;
    this.remote = this.saved.remote;
  }

  private save(): void { this.persist(this.saved); }

  private enqueue(task: () => Promise<void>): Promise<void> {
    const next = this.queue.then(task).catch((error: Error) => { this.message = liveViewError(Number(error.message)); });
    this.queue = next;
    return next;
  }
}
