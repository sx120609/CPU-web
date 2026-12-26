import { computed, onScopeDispose, ref } from "vue";
import { useFormFactor } from "./formFactor";

/** 与 MainLayout 的通栏顶导航分界一致。窄桌面窗口也要给内容让出侧栏的位置。 */
export function useWorkspaceDocked() {
  const media = typeof window !== "undefined" ? window.matchMedia?.("(min-width: 1024px)") : undefined;
  const docked = ref(Boolean(media?.matches));
  const sync = (event: MediaQueryListEvent) => { docked.value = event.matches; };
  media?.addEventListener("change", sync);
  onScopeDispose(() => media?.removeEventListener("change", sync));
  return docked;
}

// 手机横屏可能超过 768px。旋转时仍使用同一个列表、详情和输入框，避免自动选中任务。
export function useWorkspaceCompact() {
  const formFactor = useFormFactor();
  return computed(() => formFactor.value.compact || formFactor.value.device === "phone");
}
