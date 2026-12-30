import { ref } from "vue";
import { createRouter, createWebHistory } from "vue-router";
import type { NavigationGuard, RouteLocationNormalized, RouteLocationRaw } from "vue-router";
import { ElMessage } from "element-plus";
import { useAuthStore } from "@/stores/auth";
import { useSiteStore } from "@/stores/site";
import type { FeatureKey } from "@/api/site";
import { boardApi } from "@/api/board";
import { topicApi } from "@/api/topic";
import {
  getDesktopBridge,
  hasDesktopAssistantTab,
  hidesClientDownloads,
  hidesNativeCommerce,
  isDesktopAssistantSurface,
  openNativeIosSponsor,
  isLikelyIosDevice,
  isNativeForumIntranetOnlyAccount,
  isNativeScheduleShell,
  shouldHideHarmonyAssistant,
  shouldHideNativeMiniGames,
} from "@/utils/clientInfo";
import { preloadScheduleBackgroundAsset } from "@/utils/scheduleBackgroundStorage";
import { readForumListRestoreState } from "@/utils/forumListRestore";
import { isForumDestination } from "@/utils/nativeForumVisibility";
import { isCompactLayoutNow } from "@/utils/formFactor";
import { forumListTarget, installForumListLayoutSync } from "@/utils/forumListRoute";
import { setDocumentTitle } from "@/utils/documentTitle";
import { dormScheduleLocation, scheduleDormLocation } from "@/utils/dormScheduleRoute";

const MainLayout = () => import("@/layouts/MainLayout.vue");
export const loadHomeView = () => import("@/views/Home.vue");
export const loadServicesView = () => import("@/views/services/Index.vue");
export const loadProfileView = () => import("@/views/profile/Index.vue");
export const loadJwxtView = () => import("@/views/jwxt/Index.vue");
export const loadScheduleView = async () => {
  const [view] = await Promise.all([
    import("@/views/Schedule.vue"),
    preloadScheduleBackgroundAsset().catch(() => null),
  ]);
  return view;
};

let primaryViewsPreload: Promise<unknown> | null = null;
export function preloadPrimaryViews() {
  if (!primaryViewsPreload) {
    primaryViewsPreload = Promise.allSettled([
      loadHomeView(),
      loadServicesView(),
      loadProfileView(),
    ]);
  }
  return primaryViewsPreload;
}

let educationViewsPreload: Promise<unknown> | null = null;
export function preloadEducationViews() {
  if (!educationViewsPreload) {
    // The app shells draw the timetable themselves: its large page would only compete with the first screen.
    educationViewsPreload = Promise.allSettled(isNativeScheduleShell() ? [loadJwxtView()] : [loadJwxtView(), loadScheduleView()]);
  }
  return educationViewsPreload;
}

const CACHE_FIRST_EDUCATION_ROUTES = new Set(["jwxt", "schedule"]);
/** iOS 原生壳（CpuTime）的 UA 标记；安卓 NEXT 也有原生拾间AI，但仍走原生 */
const IOS_SHELL_UA = /\bCPUWebIOSApp\//i;
const FORUM_LIST_ROUTES = new Set(["forum", "forum-hot", "forum-latest", "market", "board"]);
const HOME_ROUTES = new Set(["home", "native-restricted-home"]);

// 首页用完整站名做标题，其余页面是“页面名 · 药大拾间”。
// 新增可公开访问的页面时，也要在 server/src/services/seo.ts 登记标题、描述和是否收录。
function applyRouteTitle(to: RouteLocationNormalized) {
  if (!to.meta.title) return;
  setDocumentTitle(HOME_ROUTES.has(String(to.name)) ? null : String(to.meta.title));
}

function usesImmediateIosScroll() {
  return typeof navigator !== "undefined" && isLikelyIosDevice();
}

/**
 * 原生壳切换底部标签时会在 openWebRoute 外层设置 nativeNavigationDepth。
 * 标签切换是整页替换，不是站内向前导航：交叉淡入会把冻结在原滚动位置的
 * 旧页面和新页面叠在一起，看起来像两层内容同时闪动。
 */
function isNativeTabNavigation() {
  if (typeof window === "undefined") return false;
  const depth = Number((window as any).CPUTimeNative?.nativeNavigationDepth ?? 0);
  return Number.isFinite(depth) && depth > 0;
}

// iOS 的浏览器/原生壳已经为历史遍历提供手势反馈。只在站内向前导航时
// 播放网页入场动画，返回时让系统动画直接交接到最终页面。
export const iosRouteTransitionEnabled = ref(true);
let iosHistoryTraversalPending = false;
if (typeof window !== "undefined" && usesImmediateIosScroll()) {
  window.addEventListener("popstate", () => {
    iosHistoryTraversalPending = true;
  }, { capture: true });
}

/**
 * 受功能开关控制的路由名 → feature key。
 * 动态板块 / 帖子详情由服务端根据所属板块类型继续拦截，避免直接输入 URL 绕过。
 */
const FEATURE_GATED: Record<string, FeatureKey> = {
  forum: "forum",
  "forum-hot": "forum",
  "forum-latest": "forum",
  post: "forum",
  "edit-post": "forum",
  market: "market",
  coursereview: "coursereview",
  course: "coursereview",
};

const LEGACY_FILE_COLLECTION_SUBMIT_PREFIX = "/services/tools/file-collections/";
const BlankRouteView = { render: () => null };

function firstRouteValue(value: unknown) {
  return Array.isArray(value) ? value[0] : value;
}

function forumMarketEnabled() {
  const site = useSiteStore();
  return site.loaded ? Boolean(site.features.market) : null;
}

/** Options for forumListTarget; the market channel only maps to its board while the feature is on. */
function forumListRouteOptions() {
  return { marketEnabled: forumMarketEnabled() };
}

// 手机 / 平板竖屏的论坛把最新、热榜、二手等做成 /forum?channel=…，桌面布局用独立路由；进入时按当前布局对齐。
const forumListLayoutGuard: NavigationGuard = (to) => (
  forumListTarget(to, isCompactLayoutNow(), forumListRouteOptions()) ?? true
);

export const router = createRouter({
  history: createWebHistory(),
  scrollBehavior(to, from, savedPosition) {
    // HomeMobile stores its position before opening a topic. Apply that value
    // during router navigation so the returning page never paints at scroll 0
    // before HomeMobile finishes loading its dynamic sections.
    if (to.name === "home" && !to.hash) {
      const restore = readForumListRestoreState<{ scrollY: number; savedAt: number }>(to.fullPath);
      const top = Number(restore?.scrollY);
      if (Number.isFinite(top) && top > 0) return { top, left: 0, behavior: "auto" as const };
    }

    // The forum list components restore their data asynchronously. Returning
    // the saved list position here prevents Vue Router's default `{ top: 0 }`
    // from running after that restore and snapping the page back to the top.
    if (FORUM_LIST_ROUTES.has(String(to.name)) && !to.hash) {
      const restore = readForumListRestoreState<{ scrollY: number; savedAt: number }>(to.fullPath);
      const top = Number(restore?.scrollY);
      if (Number.isFinite(top) && top > 0) return { top, left: 0, behavior: "auto" as const };
    }

    // 课程页里按老师筛选只改 ?teacher=，由页面自己滚到点评，这里不能再拉回顶部。
    if (to.name === "course" && from.name === "course" && to.params.id === from.params.id && !savedPosition) return false;

    const position = savedPosition
      ? savedPosition
      : to.hash
        ? { el: to.hash, behavior: "smooth" as const }
        : { top: 0 };

    // The outgoing page is fixed to its viewport position during the crossfade.
    return position;
  },
  routes: [
    { path: "/login", name: "login", component: () => import("@/views/Login.vue"), meta: { public: true, title: "登录" } },
    { path: "/register", name: "register", component: () => import("@/views/Register.vue"), meta: { public: true, title: "注册" } },
    { path: "/thanks", name: "thanks", component: () => import("@/views/thanks/Index.vue"), meta: { public: true, title: "致谢" } },
    // 药大拾间 NEXT invitation (invite-only builds); the code in the link unlocks the download.
    { path: "/next", name: "next-invite", component: () => import("@/views/NextInvite.vue"), meta: { public: true, title: "NEXT 测试版" } },
    {
      path: "/",
      component: MainLayout,
      redirect: "/home",
      children: [
        { path: "home", name: "home", component: loadHomeView, meta: { title: "首页", public: true } },
        { path: "home/services", name: "native-restricted-home", component: loadHomeView, meta: { title: "首页", public: true } },
        { path: "forum", name: "forum", component: () => import("@/views/forum/Index.vue"), beforeEnter: forumListLayoutGuard, meta: { title: "论坛", public: true } },
        { path: "forum/hot", name: "forum-hot", component: () => import("@/views/forum/Feed.vue"), beforeEnter: forumListLayoutGuard, meta: { title: "热榜", public: true } },
        { path: "forum/latest", name: "forum-latest", component: () => import("@/views/forum/Feed.vue"), beforeEnter: forumListLayoutGuard, meta: { title: "最新内容", public: true } },
        { path: "forum/b/market", name: "market", component: () => import("@/views/forum/Board.vue"), beforeEnter: forumListLayoutGuard, meta: { title: "二手交流", public: true } },
        { path: "forum/b/:slug", name: "board", component: () => import("@/views/forum/Board.vue"), meta: { title: "板块", public: true } },
        { path: "forum/topic/:id", name: "topic", component: () => import("@/views/forum/Topic.vue"), meta: { nativeChrome: "page", title: "帖子", public: true } },
        { path: "post", name: "post", component: () => import("@/views/forum/Post.vue"), meta: { nativeChrome: "page", title: "发帖" } },
        { path: "post/:id/edit", name: "edit-post", component: () => import("@/views/forum/Post.vue"), meta: { nativeChrome: "page", title: "编辑帖子" } },
        { path: "market", redirect: { name: "market" } },
        { path: "market/publish", redirect: { path: "/post", query: { board: "market", kind: "sell" } } },
        { path: "market/item/:id/edit", redirect: { name: "market" } },
        { path: "market/item/:id", redirect: { name: "market" } },
        { path: "market/mine", redirect: { name: "market" } },
        { path: "market/seller", redirect: { name: "market" } },
        { path: "market/messages", redirect: { name: "market" } },
        { path: "lost-found", name: "lost-found", component: () => import("@/views/lostFound/Index.vue"), meta: { title: "失物招领", public: true } },
        // 艾绒树洞：全部要登录；聊天页自己管满屏布局和输入框。
        { path: "treehole", name: "treehole", component: () => import("@/views/treehole/Index.vue"), meta: { title: "艾绒树洞" } },
        { path: "treehole/new", name: "treehole-new", component: () => import("@/views/treehole/NewSession.vue"), meta: { title: "留言倾诉" } },
        { path: "treehole/bookings", name: "treehole-bookings", component: () => import("@/views/treehole/Bookings.vue"), meta: { title: "预约线下倾诉" } },
        { path: "treehole/rooms", name: "treehole-rooms", component: () => import("@/views/treehole/Rooms.vue"), meta: { title: "心理支持社群" } },
        { path: "treehole/session/:id", name: "treehole-session", component: () => import("@/views/treehole/SessionChat.vue"), meta: { title: "艾绒树洞", fullHeightContent: true, fullWidthContent: true, chatPage: true } },
        { path: "treehole/room/:id", name: "treehole-room", component: () => import("@/views/treehole/RoomChat.vue"), meta: { title: "心理支持社群", fullHeightContent: true, fullWidthContent: true, chatPage: true } },
        { path: "treehole/host", name: "treehole-host", component: () => import("@/views/treehole/HostConsole.vue"), meta: { workspace: true, title: "洞主工作台" } },
        { path: "treehole/admin", name: "treehole-admin", component: () => import("@/views/treehole/AdminConsole.vue"), meta: { workspace: true, title: "树洞后台" } },
        { path: "coursereview", name: "coursereview", component: () => import("@/views/coursereview/Index.vue"), meta: { title: "课程点评", public: true } },
        { path: "coursereview/write", name: "course-review-write", component: () => import("@/views/coursereview/Write.vue"), meta: { nativeChrome: "page", title: "写点评" } },
        { path: "coursereview/:id", name: "course", component: () => import("@/views/coursereview/Course.vue"), meta: { title: "课程", public: true } },
        { path: "services", name: "services", component: loadServicesView, meta: { title: "校园服务", public: true } },
        { path: "services/tools", name: "service-tools", component: () => import("@/views/services/Tools.vue"), meta: { title: "校园小工具", public: true } },
        { path: "services/red-resources", name: "red-resources", component: () => import("@/views/services/redResources/Index.vue"), meta: { title: "红色资源", public: true } },
        { path: "services/red-resources/:slug", name: "red-resource", component: () => import("@/views/services/redResources/Article.vue"), meta: { title: "红色资源", public: true } },
        // 日程在课表里：旧链接和提醒通知打开课表的「日程与待办」，原生 App 交给原生课表
        // （`CPUTimeNative.openAgenda`）。只有还在用网页编辑日程的旧版原生 App 留在这个页面
        // （页面自己提示登录，不要先被带去登录页）。
        {
          path: "agenda",
          name: "agenda",
          component: () => import("@/views/Agenda.vue"),
          beforeEnter: (to) => {
            if (!isNativeScheduleShell()) return { name: "schedule", query: { ...to.query, agenda: "1" } };
            const shell = (window as any).CPUTimeNative;
            if (typeof shell?.openAgenda !== "function") return true;
            const text = (value: unknown) => (typeof value === "string" ? value : "");
            shell.openAgenda(JSON.stringify({
              item: text(to.query.item), date: text(to.query.date), start: text(to.query.start), new: Boolean(to.query.new),
            }));
            return false;
          },
          meta: { title: "日程", public: true },
        },
        { path: "workshop", name: "workshop", component: () => import("@/views/workshop/Index.vue"), meta: { title: "创意工坊", public: true } },
        { path: "workshop/develop", name: "workshop-develop", component: () => import("@/views/workshop/Develop.vue"), meta: { title: "工坊开发指南", public: true } },
        { path: "workshop/mine", name: "workshop-manage", component: () => import("@/views/workshop/Manage.vue"), meta: { workspace: true, title: "我的作品" } },
        { path: "workshop/review", name: "workshop-review", component: () => import("@/views/workshop/Review.vue"), meta: { workspace: true, title: "工坊审核", requireAdmin: true } },
        { path: "workshop/:id", name: "workshop-detail", component: () => import("@/views/workshop/Detail.vue"), meta: { title: "作品详情", public: true } },
        // 运行页铺满屏幕，路径和 meta 的要求同小游戏（见 data/miniGames.ts）；旧地址跳到新地址。
        { path: "workshop/:id/run", redirect: (to) => ({ name: "workshop-player", params: { id: to.params.id }, query: to.query }) },
        { path: "services/tools/yaoda-can-fly/workshop/:id", name: "workshop-player", component: () => import("@/views/workshop/Player.vue"), meta: { nativeChrome: "page", title: "创意工坊", public: true, fullWidthContent: true, immersive: true } },
        { path: "services/tools/assessment-form", name: "service-assessment-form", component: () => import("@/views/services/AssessmentFormTool.vue"), meta: { title: "综测填表工具", public: true } },
        { path: "services/tools/games", name: "service-games", component: () => import("@/views/services/games/Index.vue"), meta: { title: "小游戏", public: true, miniGame: true } },
        { path: "services/tools/yaoda-can-fly", name: "service-yaoda-can-fly", component: () => import("@/views/services/games/YaodaCanFly.vue"), meta: { nativeChrome: "page", title: "药大人能飞", public: true, fullWidthContent: true, miniGame: true, immersive: true } },
        // 已发布的原生壳只对 /services/tools/yaoda-can-fly 这个前缀隐藏自己的顶栏和底栏，其他游戏页也放在它下面。
        // 三维校园同样需要原生壳让出顶栏和底栏，所以借用这个前缀；它不是小游戏，不带 miniGame。
        { path: "services/tools/yaoda-can-fly/campus-3d", name: "service-campus-3d", component: () => import("@/views/services/Campus3D.vue"), meta: { nativeChrome: "page", title: "三维校园", public: true, fullWidthContent: true, immersive: true } },
        { path: "services/tools/campus-3d", redirect: { name: "service-campus-3d" } },
        { path: "services/tools/yaoda-can-fly/tomato-egg-noodles", name: "service-tomato-egg-noodles", component: () => import("@/views/services/games/TomatoEggNoodles.vue"), meta: { nativeChrome: "page", title: "番茄鸡蛋面", public: true, fullWidthContent: true, miniGame: true, immersive: true } },
        { path: "services/tools/yaoda-can-fly/zombie-defense", name: "service-zombie-defense", component: () => import("@/views/services/games/YaodaVsZombies.vue"), meta: { nativeChrome: "page", title: "药大人大战僵尸", public: true, fullWidthContent: true, miniGame: true, immersive: true } },
        { path: "services/tools/yaoda-can-fly/yaoda-nai", name: "service-yaoda-nai", component: () => import("@/views/services/games/MergeYaodaNai.vue"), meta: { nativeChrome: "page", title: "合成药大奶", public: true, fullWidthContent: true, miniGame: true, immersive: true } },
        { path: "services/tools/yaoda-can-fly/greedy-nailong", name: "service-greedy-nailong", component: () => import("@/views/services/games/GreedyNailong.vue"), meta: { nativeChrome: "page", title: "药大人能吃", public: true, fullWidthContent: true, miniGame: true, immersive: true } },
        { path: "services/tools/yaoda-can-fly/yaoda-mines", name: "service-yaoda-mines", component: () => import("@/views/services/games/YaodaMines.vue"), meta: { nativeChrome: "page", title: "清扫药大雷", public: true, fullWidthContent: true, miniGame: true, immersive: true } },
        { path: "services/tools/yaoda-can-fly/cpu-life", name: "service-cpu-life", component: () => import("@/views/services/games/CpuLife.vue"), meta: { nativeChrome: "page", title: "药大人生", public: true, fullWidthContent: true, miniGame: true, immersive: true } },
        { path: "services/tools/voicehub", name: "service-voicehub", component: () => import("@/views/services/VoiceHubLaunch.vue"), meta: { nativeChrome: "page", title: "药苑之声", public: true, fullWidthContent: true } },
        { path: "services/tools/manage", name: "service-tools-manage", component: () => import("@/views/services/ToolManage.vue"), meta: { workspace: true, title: "小工具管理" } },
        { path: "services/tools/qqbot-reminders", redirect: "/messages/tool-reminders" },
        { path: "services/tools/filestore", name: "service-filestore", component: () => import("@/views/services/filestore/Workspace.vue"), meta: { workspace: true, title: "文件收集" } },
        { path: "services/tools/filestore/submit/:slug", name: "service-filestore-submit", component: () => import("@/views/services/filestore/Submit.vue"), meta: { title: "文件提交", public: true } },
        { path: "services/tools/filestore/status/:slug", name: "service-filestore-status", component: () => import("@/views/services/filestore/Status.vue"), meta: { title: "成功名单", public: true } },
        { path: "services/tools/filestore-beta", redirect: "/services/tools/filestore" },
        { path: "services/tools/filestore-beta/submit/:slug", redirect: (to) => ({ name: "service-filestore-submit", params: { slug: to.params.slug } }) },
        { path: "services/tools/filestore-beta/status/:slug", redirect: (to) => ({ name: "service-filestore-status", params: { slug: to.params.slug } }) },
        { path: "services/tools/department_contacts", name: "service-department-contacts", component: () => import("@/views/services/DepartmentContacts.vue"), meta: { title: "部门联系", public: true } },
        { path: "services/tools/:slug", name: "service-tool-detail", component: () => import("@/views/services/ToolDetail.vue"), meta: { title: "校园小工具", public: true } },
        { path: "services/tools/questionnaires/:slug", name: "questionnaire-fill", component: () => import("@/views/services/QuestionnaireFill.vue"), meta: { title: "填写问卷", public: true } },
        { path: "services/tools/grade-checks/:slug", name: "grade-check-lookup", component: () => import("@/views/services/GradeCheckLookup.vue"), meta: { title: "成绩核对" } },
        { path: "services/tools/file-collections/:slug", name: "file-collection-submit", component: BlankRouteView, meta: { title: "文件提交", public: true } },
        { path: "library", name: "library", component: () => import("@/views/Library.vue"), meta: { title: "图书馆借阅" } },
        { path: "announcements", name: "announcements", component: () => import("@/views/announcements/Index.vue"), meta: { title: "校园公告", public: true } },
        { path: "jwxt", name: "jwxt", component: loadJwxtView, meta: { title: "教务数据", public: true } },
        { path: "schedule", name: "schedule", component: loadScheduleView, meta: { title: "课表", public: true, hideChrome: true, desktopHeader: true } },
        // 旧版 iOS 把邀请链接拼在了 /home 后面（/home/schedule?couple=1&code=…），已发出去的链接照样要能打开。
        { path: "home/schedule/:rest(.*)*", redirect: (to) => ({ path: to.path.replace(/^\/home/, ""), query: to.query, hash: to.hash }) },
        // 情侣课表已并入课表页；旧链接和邀请链接跳转到课表并打开情侣课表弹窗。
        { path: "schedule/couple", redirect: (to) => ({ path: "/schedule", query: { couple: "1", ...(typeof to.query.code === "string" ? { code: to.query.code } : {}) } }) },
        // 原生 App 的课表是原生画的，/schedule 会被原生接走；宿舍课表在原生壳里用这个独立页面。
        // 网页和其他客户端仍在课表页里打开宿舍课表弹窗。
        {
          path: "dorm-schedule",
          name: "dorm-schedule",
          component: () => import("@/views/DormSchedule.vue"),
          beforeEnter: (to) => (isNativeScheduleShell() ? true : scheduleDormLocation(to.query.code)),
          meta: { title: "宿舍课表" },
        },
        { path: "schedule/share/:code", name: "schedule-share", component: () => import("@/views/ScheduleShare.vue"), meta: { title: "共享课表", public: true } },
        // 使用教程：目录页只列章节，点进去才是那一章（views/guide/chapters.ts）。
        { path: "guide/:chapter?", name: "guide", component: () => import("@/views/guide/Page.vue"), meta: { title: "使用教程", public: true } },
        // 拾小间：拾间AI 里全天候替你留意的那个模式（与 /search 同一个页面组件，切换不重建）。
        {
          path: "xiaojian",
          name: "xiaojian",
          // iOS 壳只按路径前缀 /search/ai 收起原生顶栏和底栏，拾小间在 iOS 上走这个地址（见下面的守卫）
          alias: "search/ai/xiaojian",
          component: () => import("@/views/search/Result.vue"),
          meta: { title: "拾小间", fullHeightContent: true, chatPage: true, nativeChrome: "page" },
        },
        { path: "changelog", name: "changelog", component: () => import("@/views/changelog/Index.vue"), meta: { title: "更新日志", public: true } },
        // 抽奖活动：推文放短地址 /campaign（自动换成当前活动），打卡点二维码是 /campaign/<名字>?spot=<口令>。
        { path: "campaign/:slug?", name: "campaign", component: () => import("@/views/campaign/Index.vue"), meta: { title: "活动", public: true } },
        { path: "download", name: "download", component: () => import("@/views/Download.vue"), meta: { title: "客户端下载", public: true } },
        { path: "downloads", redirect: "/download" },
        {
          path: "search",
          name: "search",
          // iOS 壳只把 /search 当成原生 AI 拦下来；/search/ai 是同一个网页版拾间AI，给 iOS 用
          alias: "search/ai",
          component: () => import("@/views/search/Result.vue"),
          // 手机上像聊天页一样：不叠站点顶栏和底部标签栏，只留拾间AI 自己那一条。
          // nativeChrome: "page" 让安卓壳（含 NEXT）收起原生顶栏和底栏；鸿蒙壳看网页里没有站点顶栏也会收起；
          // iOS 壳按路径前缀 /search/ai 收（ShellTab.swift）。
          meta: { title: "拾间AI", public: true, fullHeightContent: true, chatPage: true, nativeChrome: "page" },
        },
        {
          path: "search/results",
          name: "site-search",
          component: () => import("@/views/search/SiteSearch.vue"),
          meta: { title: "站内搜索", public: true },
        },
        { path: "messages", name: "messages", component: () => import("@/views/messages/Index.vue"), meta: { workspace: true, title: "消息中心" } },
        { path: "messages/tool-reminders", name: "message-tool-reminders", component: () => import("@/views/services/ToolReminders.vue"), meta: { workspace: true, title: "小工具提醒规则" } },
        { path: "messages/qqbot-reminders", redirect: "/messages/tool-reminders" },
        { path: "profile", name: "profile", component: loadProfileView, meta: { title: "我的" } },
        { path: "profile/privacy", name: "privacy", component: () => import("@/views/profile/Privacy.vue"), meta: { title: "账号与隐私", public: true } },
        { path: "profile/storage", name: "storage", component: () => import("@/views/profile/Storage.vue"), meta: { title: "存储与缓存", public: true } },
        { path: "profile/verification", name: "profile-verification", component: () => import("@/views/profile/Verification.vue"), meta: { title: "拾间认证" } },
        { path: "vip", name: "vip", component: () => import("@/views/profile/Vip.vue"), meta: { title: "VIP 中心" } },
        { path: "sponsor", name: "sponsor", component: () => import("@/views/profile/SponsorWall.vue"), meta: { title: "支持拾间", public: true } },
        { path: "sponsor-wall", redirect: "/sponsor" },
        { path: "u/:id", name: "user", component: () => import("@/views/profile/User.vue"), meta: { title: "用户", public: true } },
        { path: "admin", name: "admin", component: () => import("@/views/admin/Index.vue"), meta: { workspace: true, title: "管理后台", requireMod: true } },
      ],
    },
    { path: "/:pathMatch(.*)*", component: () => import("@/views/NotFound.vue"), meta: { public: true } },
  ],
});

/**
 * 新版桌面端里“拾间AI”是单独的常驻标签：它只显示拾间AI，别的页面交给主站标签；
 * 主站标签里去拾间AI 整页的导航则切到那个标签。悬浮的拾间AI 小窗是页面里的组件，不走路由，不受影响。
 * 旧版桌面端和普通浏览器没有这些桥，返回 undefined，照常走后面的守卫。
 */
function routeForDesktopTabs(to: RouteLocationNormalized, from: RouteLocationNormalized): RouteLocationRaw | false | undefined {
  const initial = from.matched.length === 0;
  if (isDesktopAssistantSurface()) {
    // 拾小间是拾间AI 的一个模式（同一个页面组件），也留在这个标签里
    if (to.name === "search" || to.name === "xiaojian") return undefined;
    // 拾间AI 页自己被后面的守卫改去了别处（本校没开、功能关着）：就在这个标签里显示那一页。
    // 再送回 /search 只会被同一条守卫再改走，来回转个不停。
    if (to.redirectedFrom?.name === "search") return undefined;
    const bridge = getDesktopBridge();
    if (typeof bridge?.openInSite !== "function") return undefined;
    try {
      bridge.openInSite(to.fullPath);
    } catch {
      return undefined;
    }
    return initial ? { name: "search", replace: true } : false;
  }
  if (to.name === "search" && hasDesktopAssistantTab()) {
    try {
      getDesktopBridge()?.openAssistant?.(to.fullPath);
    } catch {
      return undefined;
    }
    // 登录页带着 redirect=/search 回来时不能停在登录页上
    return initial || from.name === "login" ? { name: "home", replace: true } : false;
  }
  return undefined;
}

// 桌面端两个标签之间的交接单独挂一条守卫，排在主守卫前面。主守卫的源码被几处测试整段取出来单独运行，
// 不能引用它外面的函数。
function installDesktopTabRouting(target: typeof router) {
  target.beforeEach((to, from) => routeForDesktopTabs(to, from));
}
installDesktopTabRouting(router);

// Registered ahead of the guard below, so a layout flip while that guard awaits never cancels the navigation.
installForumListLayoutSync(router, forumListRouteOptions);

router.beforeEach(async (to, from) => {
  const legacyInvite = legacyHarmonyInviteLocation(to.path, to.query);
  if (legacyInvite) return { ...legacyInvite, replace: true };
  if (hidesClientDownloads() && /^\/downloads?(\/|$)/.test(to.path)) {
    return { path: "/services", replace: true };
  }
  // 新版 iOS App 用原生赞助页（Apple 内购）：/sponsor 链接打开它，网页留在原处。
  if (/^\/(sponsor|sponsor-wall)(\/|$)/.test(to.path) && openNativeIosSponsor()) {
    return from.matched.length ? false : { path: "/profile", replace: true };
  }
  if (hidesNativeCommerce() && /^\/(vip|sponsor|sponsor-wall)(\/|$)/.test(to.path)) {
    return { path: "/profile", replace: true };
  }
  const nativeShell = (window as any).CPUTimeNative;
  // 宿舍邀请链接（/schedule?dorm=1&code=…）在原生壳里交给原生课表会丢掉宿舍码，改去宿舍课表页。
  if (to.path === "/schedule" && to.query.dorm === "1" && isNativeScheduleShell()) {
    return { ...dormScheduleLocation(to.query.code), replace: true };
  }
  if (to.path === "/schedule" && isNativeScheduleShell() && typeof nativeShell?.navigate === "function") {
    nativeShell.navigate(to.fullPath);
    return false;
  }
  if (usesImmediateIosScroll()) {
    iosRouteTransitionEnabled.value = !iosHistoryTraversalPending && !isNativeTabNavigation();
    iosHistoryTraversalPending = false;
  }
  const auth = useAuthStore();
  const site = useSiteStore();
  if (import.meta.env.DEV && to.name === "profile-verification" && to.query.preview === "organization-verification") {
    return true;
  }
  // 课表和教务页必须先渲染本地缓存；站内会话探测放到后台，不能阻塞路由首屏。
  // 按学校开关的功能：本校没开的页面不让进，管理员也一样（数据本来就不属于本校）。
  // 放在课表等直出页之前，但从不等待：学校信息还没到时先放行，拉到后若当前页不可用再退回首页。
  const schoolSite = useSiteStore();
  // 客户端下载页、NEXT 邀请页只给拾间 App 服务的学校（学校档案的 clientApps）。
  const clientAppPage = (path: string) => /^\/(?:downloads?|next)(?:\/|$)/.test(path);
  const schoolAllows = (path: string) => schoolSite.pathEnabled(path) && (!clientAppPage(path) || schoolSite.clientAppsAvailable);
  if (schoolSite.loaded) {
    if (schoolSite.failed) void schoolSite.fetch();
    if (!schoolAllows(to.path)) {
      ElMessage.info("本校暂未开放这个功能");
      return { name: "home", replace: true };
    }
  } else {
    void schoolSite.fetch().then(() => router.isReady()).then(() => {
      if (schoolAllows(router.currentRoute.value.path)) return;
      ElMessage.info("本校暂未开放这个功能");
      void router.replace({ name: "home" });
    });
  }

  if (to.name && CACHE_FIRST_EDUCATION_ROUTES.has(String(to.name))) {
    applyRouteTitle(to);
    if (!auth.ready) void auth.fetchMe({ probe: true });
    return true;
  }
  // HttpOnly Cookie 无法由前端直接读取；首次导航静默探测一次真实会话。
  // 游客的 401 不提示、不跳转，避免公开页面被错误抢到登录页。
  if (!auth.ready) await auth.fetchMe({ probe: true });

  if (to.name === "search" && shouldHideHarmonyAssistant(Boolean(auth.user), auth.user?.username)) {
    return { name: "services", replace: true };
  }
  if (to.path === "/search" && isNativeScheduleShell() && typeof nativeShell?.openAssistant === "function") {
    // iOS 先用网页版拾间AI（任务、主动找我、个人模式都在网页上），不交给原生界面
    if (IOS_SHELL_UA.test(navigator.userAgent)) return { path: "/search/ai", query: to.query, hash: to.hash, replace: true };
    nativeShell.openAssistant();
    return false;
  }
  if (to.path === "/xiaojian" && IOS_SHELL_UA.test(navigator.userAgent)) {
    return { path: "/search/ai/xiaojian", query: to.query, hash: to.hash, replace: true };
  }

  if (auth.forumHidden && isForumDestination(to.path)) {
    return { name: "home", replace: true };
  }
  if (auth.forumHidden && to.name === "messages"
    && (["private", "reply", "like", "system"].includes(String(to.query.tab || ""))
      || ["conversation", "user", "forumKind", "forumId"].some((key) => key in to.query))) {
    return { name: "messages", replace: true };
  }
  applyRouteTitle(to);

  const nativeForumRestricted = isNativeForumIntranetOnlyAccount(auth.user?.username);
  if (to.name === "home" && nativeForumRestricted) {
    return { name: "native-restricted-home", replace: true };
  }
  if (to.name === "native-restricted-home" && !nativeForumRestricted) {
    return { name: "home", replace: true };
  }

  if (to.meta.miniGame && shouldHideNativeMiniGames(Boolean(auth.user), auth.user?.username)) {
    return { name: "services", replace: true };
  }

  if (
    /^\/(?:forum|market|post|coursereview)(?:\/|$)/.test(to.path)
    && nativeForumRestricted
  ) {
    ElMessage.info("该功能仅限连接内网使用");
    return { name: "home", replace: true };
  }

  // 模块管理权限不限制主站导航；后台权限由对应路由和接口检查。
  const requestedManageTool = firstRouteValue(to.query.tool);
  if (to.name === "service-tools-manage" && requestedManageTool === "file_collect") {
    return { name: "service-filestore" };
  }

  if (to.fullPath.startsWith(LEGACY_FILE_COLLECTION_SUBMIT_PREFIX)) {
    const target = to.fullPath.slice(LEGACY_FILE_COLLECTION_SUBMIT_PREFIX.length);
    window.location.replace(`/services/tools/filestore/submit/${target}`);
    return false;
  }

  // 功能开关 gate：admin / mod 不受限（便于在关闭期间巡查）
  const featureName = to.name ? FEATURE_GATED[String(to.name)] : undefined;
  if (featureName && (!site.loaded || site.failed)) await site.fetch();
  if (featureName && !site.features[featureName]) {
    if (auth.token && !auth.user) await auth.fetchMe();
    const isStaff = auth.user?.role === "admin" || auth.user?.role === "mod";
    if (!isStaff) {
      ElMessage.info("该功能当前不可用");
      return { name: "home" };
    }
  }

  if (/^\/(?:forum|market|coursereview)(?:\/|$)/.test(to.path)) {
    // 有功能开关的页面上面已经重试过，不再等第二次。
    if (!site.loaded || (site.failed && !featureName)) await site.fetch();
    if (!auth.canAccessForum) {
      let publicAnnouncement = false;
      try {
        if (to.name === "board") {
          publicAnnouncement = (await boardApi.detail(String(to.params.slug), { suppressErrorMessage: true })).type === "announce";
        } else if (to.name === "topic") {
          publicAnnouncement = (await topicApi.detail(Number(to.params.id), { suppressErrorMessage: true })).board?.type === "announce";
        }
      } catch {
        publicAnnouncement = false;
      }
      if (!publicAnnouncement) return { name: "login", query: { redirect: to.fullPath } };
    }
  }

  // 公开页：游客也能看
  if (to.meta.public) {
    if (auth.token && !auth.user) void auth.fetchMe();
    return true;
  }
  // 需登录
  if (!auth.token) {
    return { name: "login", query: { redirect: to.fullPath } };
  }
  if (!auth.user) {
    await auth.fetchMe();
    if (!auth.user) return { name: "login", query: { redirect: to.fullPath } };
  }
  // 管理后台：主站管理人员、模块超级管理员，以及失物招领管理员可进对应分区。
  if (to.meta.requireAdmin && auth.user?.role !== "admin") {
    return { name: "workshop" };
  }
  if (to.meta.requireMod) {
    if (!auth.canAccessModuleAdmin) {
      return { name: "home" };
    }
  }
  return true;
});

/**
 * 旧版鸿蒙 App 把邀请链接拼在了带参数的启动地址后面：
 * /home?client=harmony-app&appVersionCode=33&appVersionName=3.2.0/schedule?couple=1&code=…
 * 课表路径落进了 appVersionName 里。这里把它还原成真正的课表地址，并丢掉本不属于浏览器的客户端参数。
 */
function legacyHarmonyInviteLocation(path: string, query: Record<string, unknown>) {
  if (path !== "/home" || typeof query.appVersionName !== "string") return null;
  const match = /(\/schedule(?:\/share\/[A-Za-z0-9]+)?)(?:\?(.*))?$/.exec(query.appVersionName);
  if (!match) return null;
  const restored: Record<string, string> = {};
  for (const [key, value] of new URLSearchParams(match[2] || "")) restored[key] = value;
  for (const [key, value] of Object.entries(query)) {
    if (typeof value === "string" && !["client", "appVersionCode", "appVersionName"].includes(key)) restored[key] = value;
  }
  return { path: match[1], query: restored };
}
