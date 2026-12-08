import { normalizedShareCode, SHARE_CODE_LENGTH, shareCodeTyped } from './ScheduleSharing';

// 对方的分享码 (iOS 4.22 NativeShareCodeField, after NapTable's ShareCodeTextField): eight cells, one
// per character. One text field spans them with its own text, caret and selection see-through, so
// typing, deleting and the paste menu behave as in any text field while the cells show the code.

const CELL_GAP: number = 6;

@Component
export struct ScheduleShareCodeField {
  // The code so far, upper case, eight characters at most.
  @Prop @Watch('syncText') code: string = '';
  @Prop editable: boolean = true;
  onCode: (code: string) => void = () => undefined;
  onSubmit: () => void = () => undefined;
  // What the hidden field holds; put back to the code a moment after an edit the code did not take.
  @State private text: string = '';
  @State private focused: boolean = false;

  aboutToAppear(): void {
    this.text = this.code;
  }

  build() {
    Column({ space: 10 }) {
      Text('对方的分享码').fontSize(14).fontColor($r('app.color.app_text_secondary')).width('100%').padding({ left: 4 })
      Stack() {
        Row({ space: CELL_GAP }) {
          ForEach(this.cells(), (index: number) => {
            Text(this.code.charAt(index)).fontSize(24).fontWeight(600).fontFamily('monospace')
              .fontColor($r('app.color.app_text_primary')).textAlign(TextAlign.Center)
              .layoutWeight(1).height('100%').borderRadius(10).backgroundColor($r('app.color.app_control'))
              .border({ width: this.focused && index === this.caret() ? 1.5 : 1, radius: 10,
                color: this.focused && index === this.caret() ? $r('app.color.app_accent') : $r('app.color.app_divider') })
          }, (index: number) => String(index))
        }.width('100%').height('100%').hitTestBehavior(HitTestMode.None)
        TextInput({ text: this.text })
          .width('100%').height('100%').padding(0).borderRadius(10)
          .backgroundColor(Color.Transparent).fontColor(Color.Transparent).placeholderColor(Color.Transparent)
          .caretColor(Color.Transparent).selectedBackgroundColor(Color.Transparent)
          .maxLength(200).enterKeyType(EnterKeyType.Go).enabled(this.editable)
          .id('schedule-share-code').accessibilityText('对方的分享码')
          .onFocus(() => this.focused = true)
          .onBlur(() => this.focused = false)
          .onPaste((content: string, event: PasteEvent) => {
            // A pasted share link or a code written with spaces or dashes becomes the code itself.
            const pasted = normalizedShareCode(content);
            if (!pasted) return;
            event.preventDefault?.();
            this.accept(pasted, pasted);
          })
          .onChange((value: string) => this.accept(value, shareCodeTyped(this.code, value)))
          .onSubmit(() => {
            // A whole code goes: the keyboard steps aside for the preview below.
            if (this.code.length === SHARE_CODE_LENGTH) this.getUIContext().getFocusController().clearFocus();
            this.onSubmit();
          })
      }.width('100%').height(56)
    }.width('100%')
  }

  // The code changed from outside (cleared after an import): the field follows.
  private syncText(): void {
    if (shareCodeTyped('', this.text) !== this.code) this.text = this.code;
  }

  private cells(): number[] {
    const list: number[] = [];
    for (let index = 0; index < SHARE_CODE_LENGTH; index += 1) list.push(index);
    return list;
  }

  // The cell the next character goes into; the last one once the code is whole.
  private caret(): number {
    return Math.min(this.code.length, SHARE_CODE_LENGTH - 1);
  }

  private accept(raw: string, code: string): void {
    this.text = raw;
    if (code !== this.code) this.onCode(code);
    if (raw !== code) setTimeout(() => { this.text = code; }, 0);
  }
}
