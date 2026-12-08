export interface NativeScheduleHostCallbacks {
  onReady: () => void;
  onAuthChanged: (scope: string) => void;
  onNavigate: (path: string) => void;
  onNavigationReady: (revision: number) => void;
  onResult: (id: string, payload: string) => void;
  onPrefetched: (payload: string) => void;
  onWidgetSetupFailed: (message: string) => void;
  onAppearanceChanged: (mode: string) => void;
  onEditorResult: (id: string, payload: string) => void;
  onNativeLoginResult: (id: string, payload: string) => void;
  onWebTaskResult: (id: string, payload: string) => void;
  onWebOverlayChanged: (visible: boolean) => void;
  onHeaderChanged: (payload: string) => void;
  /** A reply of the site's 日程 bridge, and the page telling that an item changed. */
  onAgendaResult?: (id: string, payload: string) => void;
  onAgendaChanged?: () => void;
  // A page asked for one 日程, a new one or 日程与待办 (JSON from the Web router's /agenda).
  onOpenAgenda?: (request: string) => void;
  /** A reply of the page's 考试安排 bridge (CPUTimeNativeExams). */
  onExamsResult?: (id: string, payload: string) => void;
}

let activeCallbacks: NativeScheduleHostCallbacks | undefined;
let pendingScheduleOpen: boolean = false;

export function setNativeScheduleHostCallbacks(callbacks: NativeScheduleHostCallbacks): void {
  activeCallbacks = callbacks;
  if (pendingScheduleOpen) {
    pendingScheduleOpen = false;
    callbacks.onNavigate('/schedule?source=deeplink');
  }
}

export function clearNativeScheduleHostCallbacks(): void {
  activeCallbacks = undefined;
}

export function requestNativeScheduleOpen(): void {
  if (activeCallbacks) activeCallbacks.onNavigate('/schedule?source=deeplink');
  else pendingScheduleOpen = true;
}

export class NativeScheduleHost {
  headerChanged(payload: string): void { activeCallbacks?.onHeaderChanged(payload); }
  navigationReady(revision: number): void { activeCallbacks?.onNavigationReady(revision); }
  webOverlayChanged(visible: boolean): void { activeCallbacks?.onWebOverlayChanged(visible); }
  editorResult(id: string, payload: string): void { activeCallbacks?.onEditorResult(id, payload); }
  agendaResult(id: string, payload: string): void { activeCallbacks?.onAgendaResult?.(id ?? '', payload ?? ''); }
  agendaChanged(): void { activeCallbacks?.onAgendaChanged?.(); }
  openAgenda(request: string): void { activeCallbacks?.onOpenAgenda?.(request ?? ''); }
  examsResult(id: string, payload: string): void { activeCallbacks?.onExamsResult?.(id ?? '', payload ?? ''); }
  nativeLoginResult(id: string, payload: string): void { activeCallbacks?.onNativeLoginResult(id, payload); }
  webTaskResult(id: string, payload: string): void { activeCallbacks?.onWebTaskResult(id ?? '', payload ?? ''); }
  appearanceChanged(mode: string): void {
    activeCallbacks?.onAppearanceChanged(mode);
  }
  ready(): void {
    activeCallbacks?.onReady();
  }

  authChanged(scope: string = ''): void {
    activeCallbacks?.onAuthChanged(scope);
  }

  navigate(path: string): void {
    activeCallbacks?.onNavigate(path ?? '');
  }

  scheduleResult(id: string, payload: string): void {
    activeCallbacks?.onResult(id ?? '', payload ?? '');
  }

  schedulePrefetched(payload: string): void {
    activeCallbacks?.onPrefetched(payload ?? '');
  }

  scheduleWeekPrefetched(payload: string): void {
    activeCallbacks?.onPrefetched(payload ?? '');
  }

  widgetSetupFailed(message: string): void {
    activeCallbacks?.onWidgetSetupFailed(message ?? '');
  }
}
