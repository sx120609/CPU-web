import { emptySharedLibrary, libraryAdopt, libraryMarkRevoked, libraryRefresh, libraryRemove, libraryRename, librarySave,
  normalizedShareCode, parseSharedLibrary, RawShareDocument, readSharedSchedule, SHARE_CODE_LENGTH, ScheduleShareMeta,
  shareInvitation, shareMetaFrom, shareOwnerName, SharePublishBody, SharedSchedule, SharedScheduleLibrary, sharedCourseCount,
  sharedScheduleName, sharedScheduleSummary, shareTimeLabel } from './ScheduleSharing';
import { ScheduleShareCodeField } from './ScheduleShareCodeField';

// Share codes: publishing the signed-in user's own timetable, and keeping the timetables other
// people shared with them (NativeScheduleSharingService and NativeScheduleSharingView on iOS).
//
// Publishing and revoking go through the site account, so the codes follow the account across
// devices. What somebody else shared is kept on this device only, under the account that imported
// it, and opens read-only: it never reaches the service cards or the timetable cache.

export interface ShareApiRequest {
  // mine | publish | revoke | meta | get
  action: string;
  code?: string;
  body?: SharePublishBody;
}
export interface ShareApiData extends RawShareDocument {
  shares?: RawShareDocument[];
}
export interface ShareApiReply {
  ok: boolean;
  // The HTTP status, or 0 when the request never got an answer.
  status: number;
  error?: string;
  data?: ShareApiData;
}
export type ShareApi = (request: ShareApiRequest) => Promise<ShareApiReply>;

@Observed
export class NativeScheduleSharingModel {
  visible: boolean = false;
  library: SharedScheduleLibrary = emptySharedLibrary();
  // The signed-in user's own share codes, newest first.
  mine: ScheduleShareMeta[] = [];
  // '' | load | publish | revoke | import
  busy: string = '';
  // '' is the list; 'import' the page that takes a code, shows what it is and saves it under a remark.
  page: string = '';
  error: string = '';
  notice: string = '';
  codeInput: string = '';
  preview?: SharedSchedule;
  remark: string = '';
  renameCode: string = '';
  renameText: string = '';
  private api?: ShareApi;
  private persistence?: (raw: string) => void;
  private refreshing: boolean = false;
  private generation: number = 0;

  attach(api: ShareApi, persistence: (raw: string) => void): void {
    this.api = api;
    this.persistence = persistence;
  }

  restore(raw: string): void {
    if (raw) this.library = parseSharedLibrary(raw);
  }

  /** Starts over when another account signs in; signing out keeps the saved copies for the next sign-in. */
  adopt(account: string): void {
    const next = libraryAdopt(this.library, account);
    if (next === this.library) return;
    this.generation += 1;
    this.mine = [];
    this.preview = undefined;
    this.codeInput = '';
    this.commit(next);
  }

  open(): void {
    this.error = '';
    this.notice = '';
    this.page = '';
    this.resetImport();
    this.visible = true;
    void this.loadMine();
    void this.refresh();
  }

  close(): void {
    this.visible = false;
    this.renameCode = '';
    this.error = '';
    this.notice = '';
  }

  /** The share code of `semester`, when one was published. */
  share(semester: string): ScheduleShareMeta | undefined {
    return this.mine.find((item: ScheduleShareMeta) => item.semester === semester);
  }

  async loadMine(): Promise<void> {
    if (!this.api) return;
    const generation = this.generation;
    const reply = await this.api({ action: 'mine' });
    if (generation !== this.generation || !reply.ok) return;
    this.mine = (reply.data?.shares ?? []).map((item: RawShareDocument) => shareMetaFrom(item))
      .filter((item: ScheduleShareMeta) => !!item.code);
  }

  /**
   * Publishes a semester. A semester has one code: publishing again updates what that code shows
   * and tells whether anything changed. `body` throws when the timetable cannot be shared yet.
   */
  async publish(body: () => SharePublishBody): Promise<void> {
    if (!this.api || this.busy) return;
    this.error = '';
    this.notice = '';
    let payload: SharePublishBody;
    try {
      payload = body();
    } catch (error) {
      this.error = error instanceof Error ? error.message : '课表暂时不能分享';
      return;
    }
    const generation = this.generation;
    this.busy = 'publish';
    const reply = await this.api({ action: 'publish', body: payload });
    if (generation !== this.generation) return;
    this.busy = '';
    if (!reply.ok || !reply.data) { this.error = reply.error || '课表分享失败，请稍后再试'; return; }
    const meta = shareMetaFrom(reply.data);
    if (!meta.code) { this.error = '课表分享失败，请稍后再试'; return; }
    this.mine = [meta].concat(this.mine.filter((item: ScheduleShareMeta) => item.code !== meta.code));
    // An older server answers without these two; it always made a new code.
    this.notice = reply.data.created === false
      ? (reply.data.changed === false ? '分享的课表已经是最新的' : '已更新分享的课表，分享码不变')
      : '已生成分享码';
  }

  /** Withdraws a code. A code the server no longer has is already gone. */
  async revoke(code: string): Promise<void> {
    if (!this.api || this.busy) return;
    this.error = '';
    this.notice = '';
    const generation = this.generation;
    this.busy = 'revoke';
    const reply = await this.api({ action: 'revoke', code });
    if (generation !== this.generation) return;
    this.busy = '';
    if (!reply.ok && reply.status !== 404) { this.error = reply.error || '撤销失败，请稍后再试'; return; }
    this.mine = this.mine.filter((item: ScheduleShareMeta) => item.code !== code);
    this.notice = '已撤销，分享码不再有效';
  }

  /** 用分享码导入: a page of its own, starting empty. */
  startImport(): void {
    this.error = '';
    this.notice = '';
    this.resetImport();
    this.page = 'import';
  }

  leaveImport(): void {
    if (this.busy === 'import') return;
    this.error = '';
    this.page = '';
    this.resetImport();
  }

  /** What the code field holds now; what was looked up for another code goes. */
  setCode(code: string): void {
    if (code === this.codeInput) return;
    this.codeInput = code;
    this.preview = undefined;
    this.error = '';
  }

  /** Whether a share with this code is already saved. */
  saved(code: string): boolean {
    return this.library.schedules.some((item: SharedSchedule) => item.meta.code === code);
  }

  /** Downloads a share without keeping it, for the preview card. */
  async previewInput(): Promise<void> {
    if (!this.api || this.busy || this.codeInput.length !== SHARE_CODE_LENGTH) return;
    this.error = '';
    this.notice = '';
    this.preview = undefined;
    const code = normalizedShareCode(this.codeInput);
    if (!code) { this.error = '分享码是 8 位字母和数字，请检查后再试'; return; }
    const generation = this.generation;
    this.busy = 'import';
    // Whose share it is comes from the account's own list, never from the public nickname, which anyone can pick.
    if (!this.mine.length) await this.loadMine();
    if (generation !== this.generation) return;
    if (this.mine.some((item: ScheduleShareMeta) => item.code === code)) {
      this.busy = '';
      this.error = '这是你自己分享的课表，直接看自己的课表就可以';
      return;
    }
    const result = await this.download(code);
    if (generation !== this.generation) return;
    this.busy = '';
    // The code was changed while it was being looked up: the answer is for another one.
    if (code !== this.codeInput) return;
    if (result.schedule) {
      this.preview = result.schedule;
      const saved = this.library.schedules.find((item: SharedSchedule) => item.meta.code === code);
      this.remark = saved ? saved.remark : '';
    } else {
      this.error = result.status === 404 ? '没有找到这份共享课表，可能已被撤销' : result.error;
    }
  }

  /**
   * Saves the previewed share under the remark, which is typed, never filled in from the nickname:
   * it is how the share is told apart in the list. Importing a saved code again updates the copy.
   */
  savePreview(): void {
    if (!this.preview || !this.remark.trim()) return;
    this.commit(librarySave(this.library, this.preview, this.remark));
    this.page = '';
    this.resetImport();
  }

  private resetImport(): void {
    this.preview = undefined;
    this.codeInput = '';
    this.remark = '';
  }

  beginRename(schedule: SharedSchedule): void {
    this.renameCode = schedule.meta.code;
    this.renameText = schedule.remark;
  }

  finishRename(): void {
    if (this.renameCode) this.commit(libraryRename(this.library, this.renameCode, this.renameText));
    this.renameCode = '';
  }

  remove(code: string): void {
    this.commit(libraryRemove(this.library, code));
  }

  /**
   * Checks every saved share once: a changed one is downloaded again, a withdrawn one is marked.
   * Anything else, being offline included, leaves the saved copy as it is.
   */
  async refresh(): Promise<void> {
    if (!this.api || this.refreshing) return;
    this.refreshing = true;
    const generation = this.generation;
    const live = this.library.schedules.filter((item: SharedSchedule) => !item.revoked);
    for (let index = 0; index < live.length && generation === this.generation; index += 1) {
      const saved = live[index];
      const code = saved.meta.code;
      const reply = await this.api({ action: 'meta', code });
      if (generation !== this.generation) break;
      if (reply.ok && reply.data && shareMetaFrom(reply.data).updatedAt === saved.meta.updatedAt) continue;
      // A server that predates the summary route answers 404 for every code. Only the share
      // itself being gone means revoked.
      if (!reply.ok && reply.status !== 404) continue;
      const result = await this.download(code);
      if (generation !== this.generation) break;
      if (result.schedule) this.commit(libraryRefresh(this.library, result.schedule));
      else if (result.status === 404) this.commit(libraryMarkRevoked(this.library, code));
    }
    this.refreshing = false;
  }

  private async download(code: string): Promise<ShareDownload> {
    const reply = await this.api!({ action: 'get', code });
    if (!reply.ok || !reply.data) return { status: reply.status, error: reply.error || '请求失败，请稍后再试' };
    try {
      return { status: reply.status, error: '', schedule: readSharedSchedule(reply.data, Date.now()) };
    } catch (error) {
      return { status: reply.status, error: error instanceof Error ? error.message : '这份共享课表无法读取' };
    }
  }

  private commit(next: SharedScheduleLibrary): void {
    this.library = next;
    this.persistence?.(next.account || next.schedules.length ? JSON.stringify(next) : '');
  }
}

interface ShareDownload {
  status: number;
  error: string;
  schedule?: SharedSchedule;
}

@Component
export struct NativeScheduleSharing {
  @ObjectLink model: NativeScheduleSharingModel;
  // The semester on screen and whether it can be published at all.
  @Prop semester: string = '';
  @Prop semesterLabel: string = '';
  @Prop canPublish: boolean = true;
  // Courses (by name) of the term on screen, from the whole-semester copy the timetable holds; -1 until it does.
  @Prop ownCourseCount: number = -1;
  @Prop origin: string = 'https://cputime.cn';
  publishBody: () => SharePublishBody = () => { throw new Error('整学期课表还没有加载完，请刷新课表后再试'); };
  onOpen: (schedule: SharedSchedule) => void = () => undefined;
  onCopy: (text: string) => void = () => undefined;
  onSend: (text: string) => void = () => undefined;
  // The code just copied; its button shows a check for a moment.
  @State private copied: string = '';
  private copiedTimer: number = -1;

  aboutToDisappear(): void {
    clearTimeout(this.copiedTimer);
  }

  build() {
    if (this.model.page === 'import') {
      this.importPage()
    } else {
      this.listPage()
    }
  }

  // ---- 共享课表 ----

  @Builder
  private listPage() {
    Scroll() {
      Column({ space: 18 }) {
        Text('共享课表').fontSize(22).fontWeight(FontWeight.Bold).fontColor($r('app.color.app_text_primary')).width('100%')
        if (this.model.error) {
          Text(this.model.error).fontSize(13).fontColor('#B42318').width('100%')
        } else if (this.model.notice) {
          Text(this.model.notice).fontSize(13).fontColor($r('app.color.app_accent')).width('100%')
        }
        this.mineSection()
        this.otherTermsSection()
        this.librarySection()
      }.width('100%').padding({ left: 20, right: 20, top: 32, bottom: 40 })
    }.width('100%').height('100%').scrollBar(BarState.Off).align(Alignment.Top).backgroundColor($r('app.color.app_surface'))
  }

  @Builder
  private sectionTitle(title: string) {
    Text(title).fontSize(14).fontWeight(600).fontColor($r('app.color.app_text_secondary')).width('100%').padding({ left: 4 })
  }

  @Builder
  private footnote(text: string) {
    Text(text).fontSize(12).fontColor($r('app.color.app_text_secondary')).width('100%').padding({ left: 4, right: 4 })
  }

  @Builder
  private mineSection() {
    Column({ space: 8 }) {
      this.sectionTitle('分享我的课表')
      Column({ space: 12 }) {
        if (this.model.share(this.semester)) {
          Row({ space: 8 }) {
            Column({ space: 4 }) {
              Text(this.spaced(this.model.share(this.semester)?.code ?? '')).fontSize(26).fontWeight(FontWeight.Bold).fontFamily('monospace')
                .fontColor($r('app.color.app_text_primary')).width('100%').copyOption(CopyOptions.LocalDevice)
                .accessibilityText('分享码 ' + (this.model.share(this.semester)?.code ?? '').split('').join(' '))
              Text(this.ownLine()).fontSize(12).fontColor($r('app.color.app_text_secondary')).width('100%')
            }.layoutWeight(1)
            Stack() {
              SymbolGlyph(this.copied === this.model.share(this.semester)?.code ? $r('sys.symbol.checkmark') : $r('sys.symbol.square_on_square_fill'))
                .fontSize(19).fontColor([$r('app.color.app_accent')])
            }.width(44).height(44).borderRadius(22).id('schedule-share-copy-code')
              .accessibilityText('复制分享码').accessibilityDescription(this.copied ? '已复制' : '')
              .onClick(() => this.copyCode(this.model.share(this.semester)?.code ?? ''))
          }.width('100%')
          Row({ space: 8 }) {
            Button('复制邀请').type(ButtonType.Normal).height(40).layoutWeight(1).borderRadius(12).fontSize(14)
              .fontColor($r('app.color.app_on_accent')).backgroundColor($r('app.color.app_accent'))
              .onClick(() => this.onCopy(shareInvitation(this.model.share(this.semester)?.code ?? '', this.origin)))
            Button('发送').type(ButtonType.Normal).height(40).layoutWeight(1).borderRadius(12).fontSize(14)
              .fontColor($r('app.color.app_accent')).backgroundColor($r('app.color.app_accent_surface'))
              .onClick(() => this.onSend(shareInvitation(this.model.share(this.semester)?.code ?? '', this.origin)))
          }.width('100%')
          Row({ space: 8 }) {
            Button(this.model.busy === 'publish' ? '更新中' : '更新分享的课表').type(ButtonType.Normal).height(40).layoutWeight(1).borderRadius(12).fontSize(14)
              .fontColor($r('app.color.app_accent')).backgroundColor($r('app.color.app_surface')).enabled(!this.model.busy && this.canPublish)
              .onClick(() => { void this.model.publish(this.publishBody); })
            Button(this.model.busy === 'revoke' ? '撤销中' : '撤销').type(ButtonType.Normal).height(40).width(88).borderRadius(12).fontSize(14)
              .fontColor('#B42318').backgroundColor($r('app.color.app_surface')).enabled(!this.model.busy)
              .onClick(() => this.confirmRevoke(this.model.share(this.semester)?.code ?? ''))
          }.width('100%')
        } else {
          Text(this.canPublish ? '生成一个分享码，对方在药大拾间里输入，或打开链接，就能看到你这个学期的课表。之后你改了课表，再点一次更新即可，分享码不变。'
            : '课表还没有加载，暂时不能分享。')
            .fontSize(13).fontColor($r('app.color.app_text_secondary')).width('100%')
          Button(this.model.busy === 'publish' ? '生成中' : `分享 ${this.semesterLabel || this.semester || '本学期'} 的课表`)
            .type(ButtonType.Normal).height(44).width('100%').borderRadius(12).fontSize(15)
            .fontColor($r('app.color.app_on_accent')).backgroundColor($r('app.color.app_accent'))
            .enabled(!this.model.busy && this.canPublish).id('schedule-share-publish')
            .onClick(() => { void this.model.publish(this.publishBody); })
        }
      }.width('100%').padding(14).borderRadius(16).backgroundColor($r('app.color.app_control'))
    }.width('100%')
  }

  // Codes of other terms: the server's count is of meetings, not courses, so only the term shows.
  @Builder
  private otherTermsSection() {
    if (this.model.mine.some((item: ScheduleShareMeta) => item.semester !== this.semester)) {
      Column({ space: 8 }) {
        this.sectionTitle('其他学期的分享码')
        Column() {
          ForEach(this.model.mine.filter((item: ScheduleShareMeta) => item.semester !== this.semester), (item: ScheduleShareMeta, index: number) => {
            Column() {
            if (index > 0) Divider().color($r('app.color.app_divider')).margin({ left: 14 })
            Row({ space: 10 }) {
              Column({ space: 3 }) {
                Text(this.spaced(item.code)).fontSize(16).fontWeight(600).fontFamily('monospace').fontColor($r('app.color.app_text_primary')).width('100%')
                Text(item.semester).fontSize(12).fontColor($r('app.color.app_text_secondary')).width('100%')
              }.layoutWeight(1)
              Text('撤销').fontSize(13).fontWeight(600).fontColor('#B42318').padding(8)
                .onClick(() => { if (!this.model.busy) this.confirmRevoke(item.code); })
            }.width('100%').padding({ left: 14, right: 6, top: 10, bottom: 10 })
            }.width('100%')
          }, (item: ScheduleShareMeta) => item.code + item.updatedAt)
        }.width('100%').borderRadius(16).backgroundColor($r('app.color.app_control'))
      }.width('100%')
    }
  }

  // 共享给我的课表: the saved ones, then 用分享码导入.
  @Builder
  private librarySection() {
    Column({ space: 8 }) {
      this.sectionTitle('共享给我的课表')
      Column() {
        ForEach(this.model.library.schedules, (schedule: SharedSchedule) => {
          Column() {
            this.sharedRow(schedule)
            Divider().color($r('app.color.app_divider')).margin({ left: 58 })
          }.width('100%')
        }, (schedule: SharedSchedule) => [schedule.meta.code, schedule.meta.updatedAt, schedule.fetchedAt, schedule.remark,
          schedule.revoked ? 1 : 0, this.model.renameCode === schedule.meta.code ? 1 : 0].join('|'))
        Row({ space: 12 }) {
          Stack() { SymbolGlyph($r('sys.symbol.plus')).fontSize(17).fontColor([$r('app.color.app_accent')]) }
            .width(34).height(34)
          Text('用分享码导入').fontSize(16).fontColor($r('app.color.app_accent')).layoutWeight(1)
          SymbolGlyph($r('sys.symbol.chevron_right')).fontSize(14).fontColor([$r('app.color.app_text_tertiary')])
        }.width('100%').padding({ left: 12, right: 14, top: 10, bottom: 10 }).id('schedule-share-import')
          .accessibilityGroup(true).accessibilityText('用分享码导入')
          .onClick(() => this.model.startImport())
      }.width('100%').borderRadius(16).backgroundColor($r('app.color.app_control')).clip(true)
      this.footnote('轻点打开对方的课表，只能查看。别人分享的课表只保存在这台设备上，不会进入桌面卡片，也不会和你自己的课表混在一起。')
    }.width('100%')
  }

  @Builder
  private sharedRow(schedule: SharedSchedule) {
    Column({ space: 8 }) {
      Row({ space: 12 }) {
        Row({ space: 12 }) {
          Stack() { SymbolGlyph($r('sys.symbol.person_2_fill')).fontSize(15).fontColor([$r('app.color.app_accent')]) }
            .width(34).height(34).borderRadius(17).backgroundColor($r('app.color.app_accent_surface'))
          Column({ space: 2 }) {
            Text(sharedScheduleName(schedule)).fontSize(16).fontWeight(500).fontColor($r('app.color.app_text_primary'))
              .maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis }).width('100%')
            Text(schedule.revoked ? '分享已撤销，不会再更新' : sharedScheduleSummary(schedule, Date.now())).fontSize(12)
              .fontColor(schedule.revoked ? '#C2410C' : $r('app.color.app_text_secondary')).maxLines(2).width('100%')
          }.layoutWeight(1)
        }.layoutWeight(1)
          .accessibilityGroup(true).accessibilityText('打开 ' + sharedScheduleName(schedule) + ' 的课表')
          .onClick(() => this.onOpen(schedule))
        // 备注 and 移除 in plain sight.
        Row() {
          Stack() { SymbolGlyph($r('sys.symbol.square_and_pencil')).fontSize(16).fontColor([$r('app.color.app_accent')]) }
            .width(40).height(32).accessibilityText(`编辑共享课表「${sharedScheduleName(schedule)}」的备注`)
            .onClick(() => this.model.beginRename(schedule))
          Divider().vertical(true).height(14).color($r('app.color.app_text_tertiary')).opacity(0.5)
          Stack() { SymbolGlyph($r('sys.symbol.trash')).fontSize(16).fontColor(['#D92D20']) }
            .width(40).height(32).accessibilityText(`移除共享课表「${sharedScheduleName(schedule)}」`)
            .onClick(() => this.confirmRemove(schedule))
        }.borderRadius(16).backgroundColor($r('app.color.app_divider'))
      }.width('100%')
      if (this.model.renameCode === schedule.meta.code) {
        Row({ space: 8 }) {
          TextInput({ text: this.model.renameText, placeholder: '备注' }).height(40).layoutWeight(1).maxLength(20)
            .backgroundColor($r('app.color.app_surface')).borderRadius(12).defaultFocus(true)
            .onChange((value: string) => this.model.renameText = value).onSubmit(() => this.model.finishRename())
          Button('完成').type(ButtonType.Normal).height(40).borderRadius(12).fontSize(13)
            .fontColor($r('app.color.app_on_accent')).backgroundColor($r('app.color.app_accent'))
            .onClick(() => this.model.finishRename())
        }.width('100%').padding({ left: 46 })
      }
    }.width('100%').padding({ left: 12, right: 10, top: 10, bottom: 10 })
  }

  // ---- 用分享码导入 ----

  @Builder
  private importPage() {
    Column() {
      Row({ space: 2 }) {
        Row({ space: 2 }) {
          SymbolGlyph($r('sys.symbol.chevron_left')).fontSize(18).fontColor([$r('app.color.app_accent')])
          Text('共享课表').fontSize(15).fontColor($r('app.color.app_accent'))
        }.height(40).padding({ left: 8, right: 10 }).id('schedule-share-back')
          .accessibilityGroup(true).accessibilityText('返回共享课表')
          .onClick(() => this.model.leaveImport())
      }.width('100%').padding({ left: 8, top: 18, right: 64 })
      Text(this.model.preview ? '确认课表' : '用分享码导入').fontSize(22).fontWeight(FontWeight.Bold)
        .fontColor($r('app.color.app_text_primary')).width('100%').padding({ left: 20, right: 20, bottom: 6 })
      Scroll() {
        Column({ space: 18 }) {
          Column({ space: 8 }) {
            ScheduleShareCodeField({ code: this.model.codeInput,
              onCode: (code: string) => this.model.setCode(code),
              onSubmit: () => { void this.model.previewInput(); } })
            Row({ space: 6 }) {
              SymbolGlyph($r('sys.symbol.arrow_2_circlepath')).fontSize(13).fontColor([$r('app.color.app_text_secondary')])
              Text('对方更新课表后，会自动同步。').fontSize(12).fontColor($r('app.color.app_text_secondary'))
            }.width('100%').padding({ left: 4, top: 2 })
            this.footnote('分享码由对方在「课表 → 更多 → 共享课表」里生成，也可以直接粘贴分享链接。')
          }.width('100%')
          Column({ space: 8 }) {
            Button() {
              Row({ space: 8 }) {
                Text('预览课表').fontSize(15).fontWeight(600).fontColor($r('app.color.app_on_accent'))
                if (this.model.busy === 'import') LoadingProgress().width(18).height(18).color($r('app.color.app_on_accent'))
              }
            }.type(ButtonType.Normal).height(44).width('100%').borderRadius(12).backgroundColor($r('app.color.app_accent'))
              .enabled(!this.model.busy && this.model.codeInput.length === SHARE_CODE_LENGTH)
              .opacity(!this.model.busy && this.model.codeInput.length === SHARE_CODE_LENGTH ? 1 : 0.45)
              .id('schedule-share-preview')
              .onClick(() => {
                this.getUIContext().getFocusController().clearFocus();
                void this.model.previewInput();
              })
            if (this.model.error) {
              Row({ space: 6 }) {
                SymbolGlyph($r('sys.symbol.exclamationmark_triangle')).fontSize(13).fontColor(['#D92D20'])
                Text(this.model.error).fontSize(12).fontColor('#D92D20').layoutWeight(1)
              }.width('100%').padding({ left: 4, right: 4 })
            }
          }.width('100%')
          if (this.model.preview) {
            this.previewSection(this.model.preview)
          }
        }.width('100%').padding({ left: 20, right: 20, top: 10, bottom: 40 })
      }.width('100%').layoutWeight(1).scrollBar(BarState.Off).align(Alignment.Top)
    }.width('100%').height('100%').backgroundColor($r('app.color.app_surface'))
  }

  @Builder
  private previewSection(preview: SharedSchedule) {
    Column({ space: 18 }) {
      Column({ space: 8 }) {
        this.sectionTitle('这份课表')
        Column() {
          this.fact('来自', shareOwnerName(preview.meta) || '没有留昵称', false)
          this.fact('学期', preview.meta.semester || '—', true)
          this.fact('课程', `${sharedCourseCount(preview.cells)} 门`, true)
          this.fact('教学周', `${preview.calendar.weeks.length} 周`, true)
        }.width('100%').borderRadius(16).backgroundColor($r('app.color.app_control'))
        if (this.model.saved(preview.meta.code)) {
          this.footnote('这份课表已添加。更新后换成对方现在的课表，备注保留。')
        }
      }.width('100%')
      Column({ space: 8 }) {
        this.sectionTitle('备注')
        Column() {
          TextInput({ text: this.model.remark, placeholder: '输入课表备注' }).height(48).maxLength(20).width('100%')
            .backgroundColor(Color.Transparent).borderRadius(0).padding({ left: 14, right: 14 })
            .id('schedule-share-remark').accessibilityText('课表备注')
            .onChange((value: string) => this.model.remark = value)
            .onSubmit(() => this.model.savePreview())
          Divider().color($r('app.color.app_divider')).margin({ left: 14 })
          Text(this.model.saved(preview.meta.code) ? '更新' : '确认导入').fontSize(16).fontWeight(600)
            .fontColor($r('app.color.app_accent')).opacity(this.model.remark.trim() ? 1 : 0.4)
            .width('100%').height(48).padding({ left: 14, right: 14 }).id('schedule-share-confirm')
            .accessibilityText(this.model.saved(preview.meta.code) ? '更新' : '确认导入')
            .onClick(() => this.model.savePreview())
        }.width('100%').borderRadius(16).backgroundColor($r('app.color.app_control'))
        this.footnote('备注仅自己可见，填好才能导入，用来在列表里认出这份课表。')
      }.width('100%')
    }.width('100%')
  }

  @Builder
  private fact(label: string, value: string, divided: boolean) {
    if (divided) Divider().color($r('app.color.app_divider')).margin({ left: 14 })
    Row({ space: 12 }) {
      Text(label).fontSize(15).fontColor($r('app.color.app_text_primary'))
      Text(value).fontSize(15).fontColor($r('app.color.app_text_secondary')).layoutWeight(1).textAlign(TextAlign.End)
        .maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis })
    }.width('100%').padding({ left: 14, right: 14, top: 12, bottom: 12 })
  }

  private ownLine(): string {
    const share = this.model.share(this.semester);
    const parts: string[] = [this.semesterLabel || this.semester];
    if (this.ownCourseCount >= 0) parts.push(`${this.ownCourseCount} 门课`);
    const updated = shareTimeLabel(share?.updatedAt ?? '');
    if (updated) parts.push(`更新于 ${updated}`);
    return parts.filter((part: string) => !!part).join(' · ');
  }

  private copyCode(code: string): void {
    if (!code) return;
    this.onCopy(code);
    this.copied = code;
    clearTimeout(this.copiedTimer);
    this.copiedTimer = setTimeout(() => { if (this.copied === code) this.copied = ''; }, 1500);
  }

  // "ABCD EFGH": easier to read aloud and to type.
  private spaced(code: string): string {
    return code.length === 8 ? code.substring(0, 4) + ' ' + code.substring(4) : code;
  }

  private confirmRevoke(code: string): void {
    if (!code) return;
    AlertDialog.show({ title: '撤销分享码', message: '撤销后这个分享码立刻失效，已经保存了它的人不会再收到更新。',
      primaryButton: { value: '取消', action: () => undefined },
      secondaryButton: { value: '撤销', fontColor: '#B42318', action: () => { void this.model.revoke(code); } } });
  }

  private confirmRemove(schedule: SharedSchedule): void {
    AlertDialog.show({ title: `移除共享课表「${sharedScheduleName(schedule)}」？`, message: '仅从你的列表移除，不影响对方课表。',
      primaryButton: { value: '取消', action: () => undefined },
      secondaryButton: { value: '移除课表', fontColor: '#B42318', action: () => this.model.remove(schedule.meta.code) } });
  }
}
