import { schoolizeText } from "@/utils/schoolText";
import { computed, inject, onBeforeUnmount, onMounted, ref, watch, type InjectionKey, type Ref } from "vue";
import { ElMessage } from "element-plus";
import { useRoute, useRouter } from "vue-router";
import { getToken } from "@/api/request";
import { toolsApi, type ServiceToolCode, type ToolMeta } from "@/api/tools";
import { serviceTools, type ServiceTool } from "@/data/serviceTools";
import { useAuthStore } from "@/stores/auth";
import { useJwxtStore } from "@/stores/jwxt";
import { useSiteStore } from "@/stores/site";
import { hidesClientDownloads, isStoreAppRestrictedViewer, shouldHideNativeMiniGames } from "@/utils/clientInfo";
import { detectVenueLaunchMode, openVenueReservationWithoutReferrer } from "@/utils/venueReservation";
import { readViewCache, writeViewCache } from "@/utils/viewCache";
import { RED_RESOURCES_PATH, useRedResources } from "./redResources/redResources";
import { PHARMACY_WECHAT, PHARMACY_WECHAT_OPEN } from "../../../../server/src/shared/pharmacyWechat";

// 校园小工具的可见性、登录要求与打开方式；服务页和“全部小工具”页共用。
export function useServiceTools() {
  const auth = useAuthStore();
  const site = useSiteStore();
  const router = useRouter();
  const toolMetas = ref<ToolMeta[]>([]);
  const toolsLoading = ref(false);
  const toolsError = ref("");
  let toolsLoadSeq = 0;
  let disposed = false;
  const toolsCacheKey = computed(() => `cpu-services-tools-v1:${auth.user?.id ? `user-${auth.user.id}` : "guest"}`);
  const toolAccessMap = computed(() => Object.fromEntries(toolMetas.value.map((item) => [item.code, item])));
  // 外校把「药大奶」「药大主题」这类说法换成本校简称（utils/schoolText.ts）。
  const localizeTool = (tool: ServiceTool): ServiceTool => ({
    ...tool,
    name: schoolizeText(tool.name, site.isDefaultSchool, site.schoolShortName),
    summary: schoolizeText(tool.summary, site.isDefaultSchool, site.schoolShortName),
    description: schoolizeText(tool.description, site.isDefaultSchool, site.schoolShortName),
  });
  const visibleTools = computed(() => serviceTools.filter((tool) => (
    toolAccessMap.value[tool.slug]?.isVisible !== false
    && site.toolEnabled(tool.slug)
    && !(tool.slug === "mini_games" && shouldHideNativeMiniGames(auth.isLoggedIn, auth.user?.username))
    // 课程点评跟随站点「课程点评」开关、本校模块和论坛可见性（与原导航项的条件一致）。
    && !(tool.slug === "coursereview" && !(
      site.features.coursereview && site.pathEnabled("/coursereview") && auth.canAccessForum && !auth.forumHidden
    ))
  )).map(localizeTool));

  onMounted(() => {
    disposed = false;
    restoreToolMetasCache();
    void loadToolMetas();
  });

  onBeforeUnmount(() => {
    disposed = true;
    toolsLoadSeq += 1;
  });

  watch(toolsCacheKey, (next, previous) => {
    if (disposed || next === previous) return;
    toolsLoadSeq += 1;
    toolMetas.value = [];
    restoreToolMetasCache();
    void loadToolMetas();
  });

  async function loadToolMetas() {
    const seq = ++toolsLoadSeq;
    toolsLoading.value = !toolMetas.value.length;
    toolsError.value = "";
    try {
      const next = await toolsApi.tools({ suppressErrorMessage: true });
      if (seq !== toolsLoadSeq) return;
      toolMetas.value = next;
      writeViewCache(toolsCacheKey.value, next);
    } catch (error) {
      if (seq !== toolsLoadSeq) return;
      if (!toolMetas.value.length) toolsError.value = normalizeToolsError(error);
    } finally {
      if (seq === toolsLoadSeq) toolsLoading.value = false;
    }
  }

  function restoreToolMetasCache() {
    const cached = readViewCache<ToolMeta[]>(
      toolsCacheKey.value,
      (value): value is ToolMeta[] => Array.isArray(value)
        && value.every((item) => Boolean(item) && typeof item === "object" && typeof (item as ToolMeta).code === "string"),
    );
    if (cached) toolMetas.value = cached;
    return cached;
  }

  function isLoginRequired(slug: string) {
    if (serviceTools.find((tool) => tool.slug === slug)?.accessPerItem) return false;
    return Boolean(toolAccessMap.value[slug]?.requireLogin);
  }

  function toolBadge(tool: ServiceTool) {
    if (tool.hideBadge || tool.accessPerItem) return "";
    return tool.badge ?? (isLoginRequired(tool.slug) ? "需登录" : "免登录");
  }

  function openTool(tool: ServiceTool) {
    if (tool.slug === "venue_reservation" && detectVenueLaunchMode({
      userAgent: navigator.userAgent,
      maxTouchPoints: navigator.maxTouchPoints,
      viewportWidth: window.innerWidth,
    }) === "wechat") {
      openVenueReservationWithoutReferrer();
      return;
    }
    router.push(tool.routeName === "service-tool-detail"
      ? { name: tool.routeName, params: { slug: tool.slug } }
      : { name: tool.routeName });
  }

  return {
    auth,
    toolMetas,
    toolsLoading,
    toolsError,
    visibleTools,
    loadToolMetas,
    isLoginRequired,
    toolBadge,
    openTool,
  };
}

// 桌面端与移动端服务页共用的数据与入口行为；两套页面只负责各自的排版。
// services/Index.vue 只调用一次并 provide 给两套页面：iPad 旋转跨过布局切换点时，
// 搜索词、电费对话框和已加载的工具配置都会保留，也不会重复请求。
export function useServicesPage() {
  const tools = useServiceTools();
  const redResources = useRedResources();
  const { auth } = tools;
  const jwxt = useJwxtStore();
  const router = useRouter();
  const route = useRoute();
  const site = useSiteStore();
  const electricOpen = ref(false);
  const pharmacyQrOpen = ref(false);
  // 移动端的搜索词；放在共享状态里，切换布局后切回来仍在。
  const keyword = ref("");
  let disposed = false;
  const academicDataUnavailable = computed(() => Boolean(auth.user?.studentSso && auth.academicIdentityUnavailable));
  const electricAvailable = computed(() => auth.isLoggedIn && site.features.electric);

  watch(
    [() => route.query.open, () => site.features.electric],
    ([quickOpen, electricEnabled]) => {
      if (quickOpen === "electric" && electricEnabled) electricOpen.value = true;
      if ((quickOpen === "network" || quickOpen === "desktop") && !hidesClientDownloads()) void router.push("/download");
    },
    { immediate: true },
  );

  onMounted(async () => {
    disposed = false;
    jwxt.hydrate();
    try {
      // 服务页只探测现有教务会话，不自动提交已保存的学校凭据。
      await jwxt.refreshStatus();
    } catch {
      if (!disposed) ElMessage.warning("教务登录状态暂时无法刷新，基础服务仍可继续使用");
    }
  });

  onBeforeUnmount(() => {
    disposed = true;
  });

  // 校园应用（融合门户）、公开入口、客户端下载都按学校档案给。
  const campusPortal = computed(() => site.campusPortalAvailable);
  /** 游客的公开校园入口（学校档案的 publicLinks）。 */
  const publicServiceLinks = computed(() => site.publicLinks);
  const clientApps = computed(() => site.clientAppsAvailable);
  const libraryAvailable = computed(() => site.pathEnabled("/library"));
  const redResourcesAvailable = computed(() => site.pathEnabled(RED_RESOURCES_PATH));
  /** 学校档案给的站外推荐入口；标了 hiddenInStoreApps 的在 iOS、鸿蒙 App 内不给游客和内网限制账号看。 */
  const visibleLinks = computed(() => {
    const restricted = isStoreAppRestrictedViewer(auth.isLoggedIn, auth.user?.username);
    return site.featuredLinks.filter((link) => !(restricted && link.hiddenInStoreApps));
  });
  // 用名称和二维码识别卡片，避免旧学校缓存覆盖指定文章或重复显示普通外链。
  const isPharmacyWechat = (link: { name: string; wechatQr?: string }) =>
    link.name === PHARMACY_WECHAT.name && link.wechatQr === PHARMACY_WECHAT.wechatQr;
  const hasPharmacyWechat = computed(() => visibleLinks.value.some(isPharmacyWechat));
  const featuredLinks = computed(() => visibleLinks.value.filter(link => !isPharmacyWechat(link)));
  watch([() => route.query.open, hasPharmacyWechat], ([open, available]) => {
    if (!available) pharmacyQrOpen.value = false;
    if (!available || open !== PHARMACY_WECHAT_OPEN) return;
    // 等学校资料到达再处理站内搜索跳转。消费参数后刷新页面不会重复弹出。
    pharmacyQrOpen.value = true;
    const query = { ...route.query };
    delete query.open;
    void router.replace({ path: route.path, query, hash: route.hash });
  }, { immediate: true });
  return {
    ...tools,
    redResources,
    redResourcesAvailable,
    jwxt,
    campusPortal,
    publicServiceLinks,
    featuredLinks,
    hasPharmacyWechat,
    pharmacyQrOpen,
    clientApps,
    libraryAvailable,
    electricOpen,
    electricAvailable,
    academicDataUnavailable,
    keyword,
  };
}

export type ServicesPage = ReturnType<typeof useServicesPage>;
export const servicesPageKey: InjectionKey<ServicesPage> = Symbol("services-page");

export function useInjectedServicesPage() {
  const page = inject(servicesPageKey);
  if (!page) throw new Error("services page state is not provided");
  return page;
}

// 小工具的管理入口：工具配置里可管理的，加上账号被单独授权的。
export function useToolManageEntry(toolMetas: Ref<ToolMeta[]>) {
  const router = useRouter();
  const permitted = ref<ServiceToolCode[]>([]);
  const manageable = computed(() => Array.from(new Set([
    ...toolMetas.value.filter((item) => item.canManage).map((item) => item.code),
    ...permitted.value,
  ])));
  const canManageAny = computed(() => manageable.value.length > 0);

  onMounted(async () => {
    if (!getToken()) return;
    try {
      const perms = await toolsApi.myPermissions({
        suppressAuthRedirect: true,
        suppressAuthMessage: true,
        suppressErrorMessage: true,
      });
      permitted.value = [...perms.toolCodes, ...(perms.adminToolCodes ?? [])];
    } catch {
      /* 没拿到授权信息时只按工具配置判断 */
    }
  });

  function canManageTool(code: string) {
    return manageable.value.includes(code as ServiceToolCode);
  }

  function openToolManage(code: ServiceToolCode) {
    if (code === "file_collect") {
      router.push("/services/tools/filestore");
      return;
    }
    router.push({ path: "/services/tools/manage", query: { tool: code } });
  }

  function openManage() {
    openToolManage(manageable.value[0] ?? "questionnaire");
  }

  return { canManageAny, canManageTool, openToolManage, openManage };
}

// 自定义标签沿用工具配置的色调；默认标签按是否需要登录区分。
export function toolBadgeTone(tool: ServiceTool, loginRequired: boolean) {
  if (tool.badge) return tool.badgeType === "success" ? "open" : "info";
  return loginRequired ? "login" : "open";
}

function normalizeToolsError(error: unknown) {
  const status = (error as { response?: { status?: number; data?: { message?: string } } })?.response?.status;
  if (status && status < 500) {
    return (error as { response?: { data?: { message?: string } } })?.response?.data?.message || "工具配置加载失败，已显示默认入口";
  }
  return "工具配置加载失败，已显示默认入口";
}
