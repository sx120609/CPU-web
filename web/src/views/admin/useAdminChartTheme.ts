import { computed } from "vue";
import { useAppearanceStore } from "@/stores/appearance";

/** Canvas 不解析 CSS 变量。随站点外观切换，重新读取工作台实际使用的颜色。 */
export function useAdminChartTheme() {
  const appearance = useAppearanceStore();
  return computed(() => {
    const darkMode = appearance.isDark;
    const style = getComputedStyle(document.querySelector(".admin-workspace") ?? document.documentElement);
    const color = (token: string) => style.getPropertyValue(token).trim();
    const axis = {
      axisLabel: { color: color("--cpu-text-muted"), fontSize: 12, hideOverlap: true },
      axisLine: { lineStyle: { color: color("--cpu-border") } },
      splitLine: { lineStyle: { color: color("--cpu-border-soft") } },
    };
    return {
      darkMode,
      legend: { textStyle: { color: color("--cpu-text-secondary"), fontSize: 12 } },
      categoryAxis: axis,
      valueAxis: axis,
      timeAxis: axis,
    };
  });
}
