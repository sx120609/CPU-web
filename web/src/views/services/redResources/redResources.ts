import { onBeforeUnmount, onMounted, ref } from "vue";
import { redResourcesApi, type RedResourceSummary } from "@/api/redResources";

export const RED_RESOURCES_TITLE = "红色资源";
export const RED_RESOURCES_PATH = "/services/red-resources";

/** 服务页栏目和列表页共用的目录数据。 */
export function useRedResources() {
  const items = ref<RedResourceSummary[]>([]);
  const loading = ref(true);
  const error = ref("");
  let seq = 0;

  async function load() {
    const current = ++seq;
    loading.value = true;
    error.value = "";
    try {
      const result = await redResourcesApi.list();
      if (current === seq) items.value = Array.isArray(result?.items) ? result.items : [];
    } catch {
      if (current === seq && !items.value.length) error.value = "内容暂时没有加载出来";
    } finally {
      if (current === seq) loading.value = false;
    }
  }

  onMounted(() => { void load(); });
  onBeforeUnmount(() => { seq += 1; });

  return { items, loading, error, load };
}

export function isRedResourceSlug(value: unknown): value is string {
  return typeof value === "string" && value.length <= 80 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}

/** 2026-12-25 → 2026年12月25日；格式不对时原样显示。 */
export function formatPublishedOn(value: string) {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || "");
  return parts ? `${parts[1]}年${Number(parts[2])}月${Number(parts[3])}日` : value || "";
}

/** 来源只认普通 https 链接，带账号信息的地址不做成链接。 */
export function sourceLink(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return { href: url.href, host: url.hostname.replace(/^www\./, "") };
  } catch {
    return null;
  }
}
