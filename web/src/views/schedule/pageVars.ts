// 课表页面的底色、面板、文字和分隔线变量。课表主页面和只读的共享课表页面共用，
// 两边的深浅色就不会各改各的。课程颜色不在这里：那是各端共用的另一套。
export const SCHEDULE_THEME_STORAGE_KEY = "cpu-schedule-theme-v2";

export function scheduleSurfaceCssVars(input: {
  dark: boolean;
  hasBackground?: boolean;
  /** 背景图上那层遮罩的不透明度，0…1。 */
  overlayOpacity?: number;
}): Record<string, string> {
  const hasBackground = Boolean(input.hasBackground);
  const overlayOpacity = input.overlayOpacity ?? 0.84;
  // 页面未设置照片时直接使用站点表面色，课表配色只决定课程块和选中态。
  const overlay = input.dark
    ? `rgba(38, 38, 36, ${Math.max(0.22, overlayOpacity * 0.58)})`
    : `rgba(250, 249, 245, ${overlayOpacity})`;
  return {
    "--schedule-page-bg": "var(--cpu-bg)",
    "--schedule-bg-overlay": hasBackground ? overlay : "transparent",
    "--schedule-surface-bg": hasBackground ? "color-mix(in srgb, var(--cpu-card) 86%, transparent)" : "var(--cpu-card)",
    "--schedule-surface-bg-soft": hasBackground ? "color-mix(in srgb, var(--cpu-surface-soft) 86%, transparent)" : "var(--cpu-surface-soft)",
    "--schedule-text": "var(--cpu-text)",
    "--schedule-text-secondary": "var(--cpu-text-secondary)",
    "--schedule-text-muted": "var(--cpu-text-muted)",
    "--schedule-border": "var(--cpu-border-soft)",
    "--schedule-cell-bg": "color-mix(in srgb, var(--cpu-card) 50%, transparent)",
    "--schedule-cell-bg-strong": "color-mix(in srgb, var(--cpu-card) 84%, transparent)",
    "--schedule-cell-border": "var(--cpu-border-soft)",
    "--schedule-panel-shadow": "var(--cpu-shadow-sm)",
  };
}
