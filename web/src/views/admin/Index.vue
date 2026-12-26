<template>
  <WorkspaceShell
    title="管理后台"
    class="admin-workspace"
    back-to="/home"
    back-label="返回首页"
    :heading="current?.label"
    :items="filteredSections"
    :active="current?.key"
    @select="selectSection"
  >
    <template #tools>
      <WorkspaceSearch v-if="sections.length > 5" v-model="query" label="搜索管理分区" />
      <p v-if="query && !filteredSections.length" class="ws-empty">没有匹配的分区</p>
    </template>
    <template #footer>
      <div class="admin-links">
        <router-link v-if="auth.isAdmin" class="ws-item" to="/workshop/review"><AppIcon name="box" />创意工坊审核</router-link>
        <a v-if="canOpenVoiceHub" class="ws-item" href="/voicehub/dashboard"><AppIcon name="service" />药苑之声控制台</a>
        <p class="ws-caption">{{ auth.user?.nickname }} · {{ adminIdentityLabel }}</p>
      </div>
    </template>
    <template #actions>
      <el-select
        v-if="isPlatformAdmin && managedSchools.length > 1"
        :model-value="managedSchoolId"
        class="admin-school-select"
        aria-label="正在管理的学校"
        @change="switchManagedSchool"
      >
        <el-option v-for="item in managedSchools" :key="item.id" :label="'管理：' + item.brandName" :value="item.id" />
      </el-select>
      <button v-if="current?.key === 'overview'" type="button" class="ws-icon" aria-label="刷新概览" title="刷新概览" :disabled="overviewLoading" @click="loadOverview">
        <AppIcon name="sync" />
      </button>
    </template>

    <template v-if="current?.key === 'overview'">
      <el-alert
        v-if="overviewError"
        type="warning"
        :closable="false"
        show-icon
        class="overview-alert"
        :title="overviewError"
      >
        <template #default>
          <el-button size="small" :loading="overviewLoading" @click="loadOverview">重试</el-button>
        </template>
      </el-alert>

      <el-skeleton v-else-if="!overview" :rows="7" animated />
      <div v-else class="overview" v-loading="overviewLoading">
        <div class="ov-card">
          <div class="ov-num">{{ overview.users }}</div>
          <div class="ov-lbl">用户</div>
          <div class="ov-sub">{{ overview.banned || 0 }} 封禁 · {{ overview.todayLogins || 0 }} 今日登录</div>
        </div>
        <div class="ov-card">
          <div class="ov-num">{{ overview.topics }}</div>
          <div class="ov-lbl">帖子</div>
          <div class="ov-sub">{{ overview.todayTopics }} 今日新帖 · {{ overview.hiddenTopics || 0 }} 已隐</div>
        </div>
        <div class="ov-card">
          <div class="ov-num">{{ overview.replies }}</div>
          <div class="ov-lbl">回复</div>
        </div>
        <div class="ov-card">
          <div class="ov-num">{{ overview.boards }}</div>
          <div class="ov-lbl">板块</div>
          <div class="ov-sub">{{ overview.feeds }} 个同步源</div>
        </div>
        <div class="ov-card ov-card-wide">
          <div class="ov-card-head">
            <div>
              <div class="ov-num">{{ dailyActiveToday }}</div>
              <div class="ov-lbl">今日登录</div>
              <div class="ov-sub">{{ dailyActiveSummary }}</div>
            </div>
            <span class="ov-chip">按登录去重</span>
          </div>
          <DailyActiveChart
            v-if="dailyActiveSeries.length"
            class="ov-chart"
            :option="dailyActiveChartOption"
          />
        </div>
        <section class="ov-card ov-card-wide">
          <h2 class="ov-heading">客户端使用人数</h2>
          <dl class="ov-platforms">
            <div><dt>iOS</dt><dd>{{ overview.iosClients }}</dd></div>
            <div><dt>安卓</dt><dd>{{ overview.androidClients }}</dd></div>
            <div><dt>鸿蒙</dt><dd>{{ overview.harmonyClients }}</dd></div>
            <div>
              <dt>PC 客户端</dt><dd>{{ overview.desktopClients }}</dd>
              <dd class="ov-sub">今日登录 {{ overview.todayDesktopLogins }}</dd>
              <dd class="ov-sub">Windows / macOS</dd>
            </div>
            <div>
              <dt>微信小程序</dt><dd>{{ overview.miniProgramClients ?? 0 }}</dd>
              <dd class="ov-sub">今日登录 {{ overview.todayMiniProgramLogins ?? 0 }}</dd>
              <dd class="ov-sub">{{ miniProgramSummary }}</dd>
            </div>
          </dl>
          <h3 class="ov-heading">iOS 安装方式</h3>
          <dl class="ov-platforms ov-ios">
            <div>
              <dt>原生 App</dt><dd>{{ overview.iosNativeClients }}</dd>
              <dd class="ov-sub">今日登录 {{ overview.todayIosNativeLogins }}</dd>
            </div>
            <div>
              <dt>Safari 主屏幕版</dt><dd>{{ overview.iosPwaClients }}</dd>
              <dd class="ov-sub">今日登录 {{ overview.todayIosPwaLogins }}</dd>
            </div>
            <div><dt>历史未区分</dt><dd>{{ overview.iosUnclassifiedClients }}</dd></div>
          </dl>
          <p class="ov-sub">各项按账号去重，同一人可使用多种客户端。小程序单独统计前的登录记录计入网页。</p>
        </section>
      </div>
    </template>
    <div v-else-if="current?.pane" :key="current.key" class="admin-pane">
      <component :is="current.pane" />
      <HarmonyLiveViewPane v-if="current.key === 'harmony-clients'" />
    </div>
    <el-empty v-else :description="canOpenVoiceHub ? '在药苑之声控制台管理广播站' : '当前账号暂无可用的管理分区'">
      <a v-if="canOpenVoiceHub" class="admin-console-link" href="/voicehub/dashboard">进入药苑之声控制台</a>
      <router-link v-else class="admin-console-link" to="/home">返回首页</router-link>
    </el-empty>
  </WorkspaceShell>
</template>

<script setup lang="ts">
import WorkspaceShell from "@/components/workspace/WorkspaceShell.vue";
import WorkspaceSearch from "@/components/workspace/WorkspaceSearch.vue";
import AppIcon from "@/components/common/AppIcon.vue";
import { computed, defineAsyncComponent, ref, onMounted } from "vue";
import type { EChartsOption } from "echarts";
import { useRoute, useRouter } from "vue-router";
import { useAuthStore } from "@/stores/auth";
import { useSiteStore } from "@/stores/site";
import { adminApi, type AdminOverview } from "@/api/admin";
import { adminSchool, setAdminSchool } from "@/utils/adminSchool";

const DailyActiveChart = defineAsyncComponent(() => import("./DailyActiveChart.vue"));
const UsersPane = defineAsyncComponent(() => import("./UsersPane.vue"));
const BoardsPane = defineAsyncComponent(() => import("./BoardsPane.vue"));
const TopicsPane = defineAsyncComponent(() => import("./TopicsPane.vue"));
const ForumReportsPane = defineAsyncComponent(() => import("./ForumReportsPane.vue"));
const AccountVerificationsPane = defineAsyncComponent(() => import("./AccountVerificationsPane.vue"));
const ManualReviewsPane = defineAsyncComponent(() => import("./ManualReviewsPane.vue"));
const LostFoundPane = defineAsyncComponent(() => import("./LostFoundPane.vue"));
const NavigationPane = defineAsyncComponent(() => import("./NavigationPane.vue"));
const FeedsPane = defineAsyncComponent(() => import("./FeedsPane.vue"));
const JwxtAgentsPane = defineAsyncComponent(() => import("./JwxtAgentsPane.vue"));
const ScheduleTermsPane = defineAsyncComponent(() => import("./ScheduleTermsPane.vue"));
const SchoolsPane = defineAsyncComponent(() => import("./SchoolsPane.vue"));
const ApnsPane = defineAsyncComponent(() => import("./ApnsPane.vue"));
const AnnouncementsPane = defineAsyncComponent(() => import("./AnnouncementsPane.vue"));
const ForumAdsPane = defineAsyncComponent(() => import("./ForumAdsPane.vue"));
const VipGiftCodesPane = defineAsyncComponent(() => import("./VipGiftCodesPane.vue"));
const LuckyDrawPane = defineAsyncComponent(() => import("./LuckyDrawPane.vue"));
const EpayPane = defineAsyncComponent(() => import("./EpayPane.vue"));
const SponsorPane = defineAsyncComponent(() => import("./SponsorPane.vue"));
const WechatServicePane = defineAsyncComponent(() => import("./WechatServicePane.vue"));
const AiManagementPane = defineAsyncComponent(() => import("./AiManagementPane.vue"));
const DeploymentPane = defineAsyncComponent(() => import("./DeploymentPane.vue"));
const DatabasePane = defineAsyncComponent(() => import("./DatabasePane.vue"));
const CloudUsagePane = defineAsyncComponent(() => import("./CloudUsagePane.vue"));
const IosClientsPane = defineAsyncComponent(() => import("./IosClientsPane.vue"));
const AndroidClientsPane = defineAsyncComponent(() => import("./AndroidClientsPane.vue"));
const HarmonyClientsPane = defineAsyncComponent(() => import("./HarmonyClientsPane.vue"));
const HarmonyLiveViewPane = defineAsyncComponent(() => import("./HarmonyLiveViewPane.vue"));
const DesktopInstallsPane = defineAsyncComponent(() => import("./DesktopInstallsPane.vue"));
const MediaStoragePane = defineAsyncComponent(() => import("./MediaStoragePane.vue"));
const FilestoreSettingsPane = defineAsyncComponent(() => import("./FilestoreSettingsPane.vue"));
const FeaturesPane = defineAsyncComponent(() => import("./FeaturesPane.vue"));

const auth = useAuthStore();
const site = useSiteStore();
const route = useRoute();
const router = useRouter();
const isCoreStaff = computed(() => auth.user?.role === "admin" || auth.user?.role === "mod");
const canManageUsers = computed(() => isCoreStaff.value
  || auth.user?.voiceHubRole === "super_admin"
  || auth.user?.lostFoundRole === "super_admin");
const canManageLostFound = computed(() => isCoreStaff.value || !!auth.user?.lostFoundRole);
// 药苑之声这类按学校开关的功能：正在管理的学校开着才给入口。
const canOpenVoiceHub = computed(() => (auth.isMod || !!auth.user?.voiceHubRole) && managedSchoolHasModule("voicehub"));
const adminIdentityLabel = computed(() => {
  const labels: string[] = [];
  if (auth.user?.role === "admin") labels.push("站点超级管理员");
  else if (auth.user?.role === "mod") labels.push("论坛管理员");
  if (auth.user?.voiceHubRole === "super_admin") labels.push("药苑之声超级管理员");
  else if (auth.user?.voiceHubRole === "admin") labels.push("药苑之声管理员");
  if (auth.user?.lostFoundRole === "super_admin") labels.push("失物招领超级管理员");
  else if (auth.user?.lostFoundRole === "admin") labels.push("失物招领管理员");
  return labels.join(" / ") || "模块管理员";
});

// 全站设置和运维只给平台管理员；其他学校的管理员只看按学校划分过的页面。旧版服务端不返回 platformAdmin 时按原来的管理员处理。
const isPlatformAdmin = computed(() => auth.isAdmin && auth.user?.platformAdmin !== false);

// 平台管理员在这里切换正在管理的学校；后台的统计、用户、帖子、公告、AI 等按这所学校读写。
const managedSchools = ref<Array<{ id: string; brandName: string; modules: string[] }>>([]);
const ownSchoolId = computed(() => auth.user?.schoolId || site.school?.id || "");
const managedSchoolId = computed(() => adminSchool.value || ownSchoolId.value);
function managedSchoolHasModule(key: string) {
  const managed = managedSchools.value.find((item) => item.id === managedSchoolId.value);
  if (managed) return managed.modules.includes(key);
  return managedSchoolId.value === site.school?.id && (site.school?.modules ?? []).includes(key);
}
function switchManagedSchool(value: string) {
  setAdminSchool(value === ownSchoolId.value ? "" : value);
  // 各个面板各自缓存了数据，整页重新载入最稳。
  window.location.reload();
}

// 导航、深链接和实际渲染的面板从同一份权限列表取值，搜索只过滤导航。
const sections = computed(() => [
  { key: "overview", label: "数据概览", icon: "chart", pane: null, allowed: isCoreStaff.value },
  { key: "users", label: "用户与模块权限", group: "社区与用户", icon: "user", pane: UsersPane, allowed: canManageUsers.value },
  { key: "account-verifications", label: "拾间认证", group: "社区与用户", icon: "check", pane: AccountVerificationsPane, allowed: isCoreStaff.value },
  { key: "boards", label: "板块", group: "社区与用户", icon: "board", pane: BoardsPane, allowed: auth.isAdmin },
  { key: "topics", label: "帖子", group: "社区与用户", icon: "document", pane: TopicsPane, allowed: isCoreStaff.value },
  { key: "forum-reports", label: "举报", group: "社区与用户", icon: "shield", pane: ForumReportsPane, allowed: isCoreStaff.value },
  { key: "manual-reviews", label: "人工审核", group: "社区与用户", icon: "shield", pane: ManualReviewsPane, allowed: isCoreStaff.value },
  { key: "lost-found", label: "失物招领", group: "社区与用户", icon: "service", pane: LostFoundPane, allowed: canManageLostFound.value },
  { key: "schools", label: "学校与功能", group: "校园服务", icon: "school", pane: SchoolsPane, allowed: auth.isAdmin },
  { key: "schedule-terms", label: "课表校历", group: "校园服务", icon: "calendar", pane: ScheduleTermsPane, allowed: auth.isAdmin && site.pathEnabled('/schedule') },
  { key: "announcements", label: "公告", group: "校园服务", icon: "announcement", pane: AnnouncementsPane, allowed: auth.isAdmin },
  { key: "forum-ads", label: "论坛广告", group: "校园服务", icon: "promotion", pane: ForumAdsPane, allowed: auth.isAdmin },
  { key: "filestore-settings", label: "文件收集", group: "校园服务", icon: "box", pane: FilestoreSettingsPane, allowed: isPlatformAdmin.value },
  { key: "navigation", label: "顶部导航", group: "站点设置", icon: "menu", pane: NavigationPane, allowed: isPlatformAdmin.value },
  { key: "features", label: "功能开关", group: "站点设置", icon: "settings", pane: FeaturesPane, allowed: isPlatformAdmin.value },
  { key: "feeds", label: "同步源", group: "站点设置", icon: "sync", pane: FeedsPane, allowed: isPlatformAdmin.value },
  { key: "jwxt-agents", label: "教务节点", group: "站点设置", icon: "school", pane: JwxtAgentsPane, allowed: isPlatformAdmin.value },
  { key: "ai", label: "AI 管理", group: "站点设置", icon: "ai", pane: AiManagementPane, allowed: isPlatformAdmin.value },
  { key: "wechat", label: "微信服务号", group: "站点设置", icon: "forum", pane: WechatServicePane, allowed: isPlatformAdmin.value },
  { key: "apns", label: "APNs 推送", group: "站点设置", icon: "service", pane: ApnsPane, allowed: isPlatformAdmin.value },
  { key: "lucky-draw", label: "抽奖活动", group: "活动与支付", icon: "gift", pane: LuckyDrawPane, allowed: isPlatformAdmin.value },
  { key: "vip-gift-codes", label: "VIP 礼品码", group: "活动与支付", icon: "gift", pane: VipGiftCodesPane, allowed: isPlatformAdmin.value },
  { key: "sponsor", label: "赞助", group: "活动与支付", icon: "star", pane: SponsorPane, allowed: isPlatformAdmin.value },
  { key: "epay", label: "支付对接", group: "活动与支付", icon: "card", pane: EpayPane, allowed: isPlatformAdmin.value },
  { key: "ios-clients", label: "iOS 客户端", group: "客户端", icon: "chart", pane: IosClientsPane, allowed: isPlatformAdmin.value },
  { key: "android-clients", label: "安卓客户端", group: "客户端", icon: "mobile", pane: AndroidClientsPane, allowed: isPlatformAdmin.value },
  { key: "harmony-clients", label: "鸿蒙客户端", group: "客户端", icon: "mobile", pane: HarmonyClientsPane, allowed: isPlatformAdmin.value },
  { key: "desktop-installs", label: "桌面端安装", group: "客户端", icon: "desktop", pane: DesktopInstallsPane, allowed: isPlatformAdmin.value },
  { key: "cloud-usage", label: "云资源用量", group: "运维", icon: "chart", pane: CloudUsagePane, allowed: isPlatformAdmin.value },
  { key: "media-storage", label: "媒体存储", group: "运维", icon: "folder", pane: MediaStoragePane, allowed: isPlatformAdmin.value },
  { key: "database", label: "数据备份", group: "运维", icon: "database", pane: DatabasePane, allowed: isPlatformAdmin.value },
  { key: "deployment", label: "更新部署", group: "运维", icon: "promotion", pane: DeploymentPane, allowed: isPlatformAdmin.value },
].filter((section) => section.allowed));
const query = ref("");
const filteredSections = computed(() => {
  const text = query.value.trim().toLowerCase();
  return text ? sections.value.filter((item) => [item.group, item.label, item.key].join(" ").toLowerCase().includes(text)) : sections.value;
});
const current = computed(() => {
  const tab = typeof route.query.tab === "string" ? route.query.tab : "";
  const key = ["ai-review", "ai-usage", "ai-quota"].includes(tab) ? "ai" : tab;
  return sections.value.find((item) => item.key === key) ?? sections.value[0];
});

function selectSection(key: string) {
  if (key === current.value?.key) return;
  void router.replace({ query: { ...route.query, tab: key } });
}

const overview = ref<AdminOverview | null>(null);
const overviewLoading = ref(false);
const overviewError = ref("");
const dailyActiveSeries = computed(() => overview.value?.dailyActiveSeries ?? []);
const dailyActiveToday = computed(() => dailyActiveSeries.value[dailyActiveSeries.value.length - 1]?.count ?? overview.value?.todayLogins ?? 0);
const dailyActivePeak = computed(() => dailyActiveSeries.value.reduce((max, item) => Math.max(max, item.count), 0));
const dailyActiveAverage = computed(() => {
  if (!dailyActiveSeries.value.length) return 0;
  const total = dailyActiveSeries.value.reduce((sum, item) => sum + item.count, 0);
  return Math.round((total / dailyActiveSeries.value.length) * 10) / 10;
});
const dailyActiveSummary = computed(() => {
  if (!dailyActiveSeries.value.length) return "近 30 天按每日登录去重统计";
  const trackedDays = dailyActiveSeries.value.filter((item) => item.count > 0).length;
  if (trackedDays <= 1) return "近 30 天按每日登录去重统计，历史数据会逐步累计";
  return `近 30 天日均 ${dailyActiveAverage.value} · 峰值 ${dailyActivePeak.value}`;
});
// Older servers send no mini program series; the chart then keeps its single line.
const miniProgramSeries = computed(() => {
  const counts = new Map((overview.value?.miniProgramLoginSeries ?? []).map((item) => [item.date, item.count]));
  return overview.value?.miniProgramLoginSeries ? dailyActiveSeries.value.map((item) => counts.get(item.date) ?? 0) : null;
});
const miniProgramSummary = computed(() => {
  const counts = overview.value?.miniProgramLoginSeries?.map((item) => item.count) ?? [];
  if (!counts.some((count) => count > 0)) return "近 30 天暂无记录";
  const average = Math.round((counts.reduce((sum, count) => sum + count, 0) / counts.length) * 10) / 10;
  return `近 30 天日均 ${average} · 峰值 ${Math.max(...counts)}`;
});
const dailyActiveChartOption = computed<EChartsOption>(() => {
  const lastIndex = Math.max(0, dailyActiveSeries.value.length - 1);
  const miniCounts = miniProgramSeries.value;
  return {
    animation: false,
    legend: {
      show: Boolean(miniCounts),
      top: 0,
      right: 0,
      itemWidth: 14,
      itemHeight: 8,
      textStyle: { color: "#64748b", fontSize: 11 },
    },
    grid: {
      left: 8,
      right: 8,
      top: miniCounts ? 30 : 20,
      bottom: 16,
      containLabel: true,
    },
    tooltip: {
      trigger: miniCounts ? "axis" : "item",
      confine: true,
      backgroundColor: "rgba(15, 23, 42, 0.92)",
      borderWidth: 0,
      padding: [8, 10],
      textStyle: {
        color: "#f8fafc",
        fontSize: 12,
      },
      formatter: (params: any) => {
        const items = Array.isArray(params) ? params : [params];
        const date = String(items[0]?.data?.fullDate || items[0]?.name || "");
        const lines = items.map((item: any) => {
          const count = Number(item?.data?.value ?? item?.value ?? 0);
          return item?.seriesName === "微信小程序" ? `其中微信小程序：${count}` : `登录人数：${count}`;
        });
        return [date, ...lines].join("<br/>");
      },
    },
    xAxis: {
      type: "category",
      boundaryGap: false,
      data: dailyActiveSeries.value.map((item) => item.date.slice(5).replace("-", "/")),
      axisTick: { show: false },
      axisLine: {
        lineStyle: { color: "#dbe4f0" },
      },
      axisLabel: {
        color: "#94a3b8",
        fontSize: 10,
        interval: (index: number) => index === 0 || index === lastIndex || index % 7 === 0,
      },
    },
    yAxis: {
      type: "value",
      minInterval: 1,
      splitNumber: 3,
      axisLabel: {
        color: "#94a3b8",
        fontSize: 10,
      },
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: {
        lineStyle: {
          color: "rgba(148, 163, 184, 0.18)",
          type: "dashed",
        },
      },
    },
    series: [
      {
        name: "全部登录",
        type: "line",
        smooth: true,
        symbol: "circle",
        symbolSize: 7,
        showSymbol: true,
        data: dailyActiveSeries.value.map((item, index) => ({
          value: item.count,
          fullDate: item.date,
          // Today's point in the line's own blue: green belongs to the mini program line.
          itemStyle: index === lastIndex
            ? {
                color: miniCounts ? "#1d4ed8" : "#10b981",
                borderColor: miniCounts ? "#dbeafe" : "#ecfdf5",
                borderWidth: 2,
              }
            : undefined,
        })),
        lineStyle: {
          width: 3,
          color: "#3b82f6",
        },
        itemStyle: {
          color: "#ffffff",
          borderColor: "#3b82f6",
          borderWidth: 2,
        },
        areaStyle: {
          color: "rgba(59, 130, 246, 0.10)",
        },
        emphasis: {
          // With two lines the tooltip compares them, so neither should fade on hover.
          focus: miniCounts ? "none" : "series",
          scale: true,
          itemStyle: {
            color: "#1d4ed8",
            borderColor: "#dbeafe",
            borderWidth: 3,
          },
        },
      },
      ...(miniCounts ? [{
        name: "微信小程序",
        type: "line" as const,
        smooth: true,
        symbol: "circle",
        symbolSize: 8,
        showSymbol: false,
        data: miniCounts.map((count, index) => ({ value: count, fullDate: dailyActiveSeries.value[index]?.date })),
        lineStyle: { width: 2, color: "#06a050" },
        itemStyle: { color: "#06a050", borderColor: "#ffffff", borderWidth: 2 },
      }] : []),
    ],
  };
});

onMounted(() => {
  if (isCoreStaff.value) loadOverview();
  if (isPlatformAdmin.value) {
    adminApi.schools({ cacheTtlMs: 0 }).then((result) => {
      managedSchools.value = result.schools.map((item) => ({ id: item.id, brandName: item.brandName, modules: item.modules.filter((module) => module.enabled).map((module) => module.key) }));
      // 管理的学校被删掉或从未存在时回到自己学校。
      if (adminSchool.value && !result.schools.some((item) => item.id === adminSchool.value)) setAdminSchool("");
    }).catch(() => undefined);
  }
});

async function loadOverview() {
  if (!isCoreStaff.value) return;
  overviewLoading.value = true;
  overviewError.value = "";
  try {
    overview.value = await adminApi.overview({ suppressErrorMessage: true });
  } catch (error) {
    overview.value = null;
    overviewError.value = requestMessage(error) || "后台概览加载失败";
  } finally {
    overviewLoading.value = false;
  }
}

function requestMessage(error: unknown) {
  if (typeof error !== "object" || error === null) return "";
  const responseMessage = (error as { response?: { data?: { message?: unknown } } }).response?.data?.message;
  if (typeof responseMessage === "string") return responseMessage;
  return error instanceof Error ? error.message : "";
}

</script>

<style scoped>
.admin-workspace { --ws-width: 1360px; }
.admin-console-link { display: inline-flex; align-items: center; min-height: 44px; color: var(--cpu-primary); }
.admin-school-select { width: min(38vw, 180px); }
.admin-links { border-top: 1px solid var(--cpu-border-soft); padding-top: 8px; }
.admin-links p { margin-block: 8px 0; }
.admin-pane {
  min-width: 0;
  border-radius: 16px;
  padding: 16px;
  background: var(--cpu-card);
  border: 1px solid var(--cpu-border-soft);
}
.admin-pane :deep(.el-pagination) { max-width: 100%; flex-wrap: wrap; gap: 6px; }
.admin-pane :deep(.el-table) { max-width: 100%; }
/* 客户端统计共用的日期筛选。小屏保留全部日期范围和刷新入口。 */
.admin-pane :deep(.head-actions) { min-width: 0; max-width: 100%; flex-wrap: wrap; }
.admin-pane :deep(.head-actions .el-radio-group) { max-width: 100%; }
@media (max-width: 480px) {
  .admin-pane :deep(.head-actions .el-radio-group) { width: 100%; flex-wrap: wrap; }
  .admin-pane :deep(.head-actions .el-radio-button) { flex: 1 0 72px; }
  .admin-pane :deep(.head-actions .el-radio-button__inner) { width: 100%; justify-content: center; padding-inline: 6px; }
}
.overview-alert :deep(.el-alert__content) {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
}

.overview {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}
.ov-card {
  background: var(--cpu-card);
  border: 1px solid var(--cpu-border-soft);
  border-radius: 14px;
  padding: 16px 18px;
  min-width: 0;
}
.ov-card-wide { grid-column: 1 / -1; }
.ov-card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.ov-chip {
  flex: none;
  padding: 4px 10px;
  border-radius: 999px;
  background: var(--sj-fill);
  color: var(--cpu-text-secondary);
  font-size: 12px;
  font-weight: 600;
}
.ov-num { font-size: 24px; font-weight: 600; font-variant-numeric: tabular-nums; line-height: 1.3; overflow-wrap: anywhere; }
.ov-lbl { font-size: 13px; color: var(--cpu-text-secondary); margin-top: 4px; }
.ov-sub { font-size: 12px; color: var(--cpu-text-muted); margin-top: 3px; }
.ov-heading { font-size: 15px; font-weight: 600; margin: 0; }
.ov-platforms { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 12px; margin: 12px 0; }
.ov-platforms dt { font-size: 13px; color: var(--cpu-text-secondary); }
.ov-platforms dd { margin: 0; overflow-wrap: anywhere; }
.ov-platforms dd:first-of-type { font-size: 20px; font-weight: 600; font-variant-numeric: tabular-nums; }
.ov-platforms + .ov-heading { border-top: 1px solid var(--cpu-border-soft); padding-top: 14px; }
.ov-ios { grid-template-columns: repeat(3, minmax(0, 1fr)); }
p.ov-sub { margin: 0; }
.ov-chart { margin-top: 10px; height: 200px; width: 100%; }
@media (max-width: 720px) {
  .overview { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .ov-card { padding: 12px; }
  .ov-num { font-size: 19px; }
  .ov-platforms { grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 10px 6px; }
  .ov-platforms > div { grid-column: span 2; }
  .ov-platforms > div:nth-child(n+4) { grid-column: span 3; }
  .ov-platforms dd:first-of-type { font-size: 18px; }
  .ov-ios { display: flex; flex-direction: column; }
  .ov-ios > div { display: flex; flex-wrap: wrap; gap: 6px; align-items: baseline; }
  .ov-ios dt { flex: 1; }
  .ov-ios dd:first-of-type { font-size: 15px; }
  .ov-card-head { flex-wrap: wrap; gap: 6px; }
  .ov-chart { height: 160px; }
  .admin-pane { background: transparent; border: 0; padding: 0; }
  .admin-pane :deep(.el-dialog:not(.is-fullscreen)) { max-width: calc(100vw - 24px); }
  .admin-pane :deep(.el-pagination .el-pager) { max-width: 100%; overflow-x: auto; }
  .admin-links .ws-caption { margin-top: 4px; }
}
@media (max-width: 600px) {
  .admin-workspace :deep(.ws-head) { flex-wrap: wrap; }
  .admin-school-select { order: 1; width: 100%; margin: 0 6px 4px 10px; }
}
@media (max-height: 500px) {
  .admin-links { max-height: 28dvh; overflow-y: auto; padding-top: 0; }
}
</style>
