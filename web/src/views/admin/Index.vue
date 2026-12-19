<template>
  <div class="admin-page">
    <div class="admin-head">
      <h1 class="title"><AppIcon name="tools" /> 管理后台</h1>
      <div class="user-tag">
        <el-select
          v-if="isPlatformAdmin && managedSchools.length > 1"
          :model-value="managedSchoolId"
          size="small"
          class="admin-school-select"
          aria-label="正在管理的学校"
          @change="switchManagedSchool"
        >
          <el-option v-for="item in managedSchools" :key="item.id" :label="`管理：${item.brandName}`" :value="item.id" />
        </el-select>
        <router-link v-if="auth.isAdmin" to="/workshop/review"><el-button size="small">创意工坊审核</el-button></router-link>
        <el-button v-if="canOpenVoiceHub" size="small" @click="openVoiceHubDashboard">
          药苑之声控制台
        </el-button>
        <el-tag :type="auth.user?.role === 'admin' ? 'danger' : 'warning'" size="small">
          {{ adminIdentityLabel }}
        </el-tag>
        <span class="me">{{ auth.user?.nickname }}</span>
      </div>
    </div>

    <el-alert
      v-if="isCoreStaff && overviewError"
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

    <!-- 概览数据 -->
    <div class="overview" v-if="isCoreStaff && overview" v-loading="overviewLoading">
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
        <div class="ov-num">{{ overview.iosClients }} / {{ overview.androidClients }} / {{ overview.harmonyClients }}</div>
        <div class="ov-lbl">iOS / 安卓 / 鸿蒙（使用人数）</div>
      </div>
      <div class="ov-card" title="使用人数按账号去重；同一账号用过两类客户端时会分别计入，两类人数不能直接相加。历史 iOS 记录无法区分安装方式，单独列为“未区分”。原生 App 的安装量、设备日活和版本分布见「iOS 客户端」页。">
        <div class="ov-num">{{ overview.iosNativeClients }} / {{ overview.iosPwaClients }}</div>
        <div class="ov-lbl">iOS 原生 / Safari 主屏幕版</div>
        <div class="ov-sub">{{ overview.todayIosNativeLogins }} / {{ overview.todayIosPwaLogins }} 今日登录</div>
        <div class="ov-sub">历史未区分 {{ overview.iosUnclassifiedClients }} 人 · 两类可重叠</div>
      </div>
      <div class="ov-card">
        <div class="ov-num">{{ overview.desktopClients }}</div>
        <div class="ov-lbl">PC 客户端</div>
        <div class="ov-sub">{{ overview.todayDesktopLogins }} 今日登录 · Windows / macOS</div>
      </div>
      <div class="ov-card" title="使用人数按账号去重。今日登录指当天在小程序登录过的账号，之后再用网页或 App 登录也照样计入。这项统计上线前的小程序登录记作网页，无法区分。">
        <div class="ov-num">{{ overview.miniProgramClients ?? 0 }}</div>
        <div class="ov-lbl">微信小程序（使用人数）</div>
        <div class="ov-sub">{{ overview.todayMiniProgramLogins ?? 0 }} 今日登录 · {{ miniProgramSummary }}</div>
      </div>
      <div class="ov-card">
        <div class="ov-num">{{ overview.feeds }} / {{ overview.boards }}</div>
        <div class="ov-lbl">同步源 / 板块</div>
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
    </div>

    <el-tabs v-model="tab" class="cpu-card">
      <el-tab-pane v-if="canManageUsers" name="users"><template #label><AppIcon name="user" /> 用户与模块权限</template><UsersPane v-if="tab === 'users'" /></el-tab-pane>
      <el-tab-pane name="boards" v-if="auth.isAdmin"><template #label><AppIcon name="board" /> 板块</template><BoardsPane v-if="tab === 'boards'" /></el-tab-pane>
      <el-tab-pane v-if="isCoreStaff" name="topics"><template #label><AppIcon name="document" /> 帖子</template><TopicsPane v-if="tab === 'topics'" /></el-tab-pane>
      <el-tab-pane v-if="isCoreStaff" name="forum-reports"><template #label><AppIcon name="shield" /> 举报</template><ForumReportsPane v-if="tab === 'forum-reports'" /></el-tab-pane>
      <el-tab-pane v-if="isCoreStaff" name="account-verifications"><template #label><AppIcon name="check" /> 拾间认证</template><AccountVerificationsPane v-if="tab === 'account-verifications'" /></el-tab-pane>
      <el-tab-pane v-if="isCoreStaff" name="manual-reviews"><template #label><AppIcon name="shield" /> 人工审核</template><ManualReviewsPane v-if="tab === 'manual-reviews'" /></el-tab-pane>
      <el-tab-pane v-if="canManageLostFound" name="lost-found"><template #label><AppIcon name="service" /> 失物招领</template><LostFoundPane v-if="tab === 'lost-found'" /></el-tab-pane>
      <el-tab-pane name="navigation" v-if="isPlatformAdmin"><template #label><AppIcon name="menu" /> 顶部导航</template><NavigationPane v-if="tab === 'navigation'" /></el-tab-pane>
      <el-tab-pane name="feeds" v-if="isPlatformAdmin"><template #label><AppIcon name="sync" /> 同步源</template><FeedsPane v-if="tab === 'feeds'" /></el-tab-pane>
      <el-tab-pane name="jwxt-agents" v-if="isPlatformAdmin"><template #label><AppIcon name="school" /> 教务节点</template><JwxtAgentsPane v-if="tab === 'jwxt-agents'" /></el-tab-pane>
      <el-tab-pane name="schools" v-if="auth.isAdmin"><template #label><AppIcon name="school" /> 学校与功能</template><SchoolsPane v-if="tab === 'schools'" /></el-tab-pane>
      <el-tab-pane name="schedule-terms" v-if="auth.isAdmin && site.pathEnabled('/schedule')"><template #label><AppIcon name="calendar" /> 课表校历</template><ScheduleTermsPane v-if="tab === 'schedule-terms'" /></el-tab-pane>
      <el-tab-pane name="apns" v-if="isPlatformAdmin"><template #label><AppIcon name="service" /> APNs 推送</template><ApnsPane v-if="tab === 'apns'" /></el-tab-pane>
      <el-tab-pane name="announcements" v-if="auth.isAdmin"><template #label><AppIcon name="announcement" /> 公告</template><AnnouncementsPane v-if="tab === 'announcements'" /></el-tab-pane>
      <el-tab-pane name="forum-ads" v-if="auth.isAdmin"><template #label><AppIcon name="promotion" /> 论坛广告</template><ForumAdsPane v-if="tab === 'forum-ads'" /></el-tab-pane>
      <el-tab-pane name="vip-gift-codes" v-if="isPlatformAdmin"><template #label><AppIcon name="gift" /> VIP 礼品码</template><VipGiftCodesPane v-if="tab === 'vip-gift-codes'" /></el-tab-pane>
      <el-tab-pane name="lucky-draw" v-if="isPlatformAdmin"><template #label><AppIcon name="gift" /> 抽奖活动</template><LuckyDrawPane v-if="tab === 'lucky-draw'" /></el-tab-pane>
      <el-tab-pane name="epay" v-if="isPlatformAdmin"><template #label><AppIcon name="card" /> 支付对接</template><EpayPane v-if="tab === 'epay'" /></el-tab-pane>
      <el-tab-pane name="sponsor" v-if="isPlatformAdmin"><template #label><AppIcon name="star" /> 赞助</template><SponsorPane v-if="tab === 'sponsor'" /></el-tab-pane>
      <el-tab-pane name="wechat" v-if="isPlatformAdmin"><template #label><AppIcon name="forum" /> 微信服务号</template><WechatServicePane v-if="tab === 'wechat'" /></el-tab-pane>
      <el-tab-pane name="ai" v-if="isPlatformAdmin"><template #label><AppIcon name="ai" /> AI 管理</template><AiManagementPane v-if="tab === 'ai'" /></el-tab-pane>
      <el-tab-pane name="deployment" v-if="isPlatformAdmin"><template #label><AppIcon name="promotion" /> 更新部署</template><DeploymentPane v-if="tab === 'deployment'" /></el-tab-pane>
      <el-tab-pane name="database" v-if="isPlatformAdmin"><template #label><AppIcon name="database" /> 数据备份</template><DatabasePane v-if="tab === 'database'" /></el-tab-pane>
      <el-tab-pane name="ios-clients" v-if="isPlatformAdmin"><template #label><AppIcon name="chart" /> iOS 客户端</template><IosClientsPane v-if="tab === 'ios-clients'" /></el-tab-pane>
      <el-tab-pane name="android-clients" v-if="isPlatformAdmin"><template #label><AppIcon name="mobile" /> 安卓客户端</template><AndroidClientsPane v-if="tab === 'android-clients'" /></el-tab-pane>
      <el-tab-pane name="harmony-clients" v-if="isPlatformAdmin"><template #label><AppIcon name="mobile" /> 鸿蒙客户端</template><template v-if="tab === 'harmony-clients'"><HarmonyClientsPane /><HarmonyLiveViewPane /></template></el-tab-pane>
      <el-tab-pane name="desktop-installs" v-if="isPlatformAdmin"><template #label><AppIcon name="desktop" /> 桌面端安装</template><DesktopInstallsPane v-if="tab === 'desktop-installs'" /></el-tab-pane>
      <el-tab-pane name="cloud-usage" v-if="isPlatformAdmin"><template #label><AppIcon name="chart" /> 云资源用量</template><CloudUsagePane v-if="tab === 'cloud-usage'" /></el-tab-pane>
      <el-tab-pane name="media-storage" v-if="isPlatformAdmin"><template #label><AppIcon name="folder" /> 媒体存储</template><MediaStoragePane v-if="tab === 'media-storage'" /></el-tab-pane>
      <el-tab-pane name="filestore-settings" v-if="isPlatformAdmin"><template #label><AppIcon name="box" /> 文件收集</template><FilestoreSettingsPane v-if="tab === 'filestore-settings'" /></el-tab-pane>
      <el-tab-pane name="features" v-if="isPlatformAdmin"><template #label><AppIcon name="settings" /> 功能开关</template><FeaturesPane v-if="tab === 'features'" /></el-tab-pane>
    </el-tabs>
  </div>
</template>

<script setup lang="ts">
import AppIcon from "@/components/common/AppIcon.vue";
import { computed, defineAsyncComponent, ref, onMounted, watch } from "vue";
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
const PLATFORM_ADMIN_TABS = new Set(["navigation", "feeds", "jwxt-agents", "apns", "announcements", "vip-gift-codes", "lucky-draw", "epay", "sponsor", "wechat", "ai", "deployment", "database", "ios-clients", "android-clients", "harmony-clients", "desktop-installs", "cloud-usage", "media-storage", "filestore-settings", "features"]);

function allowedAdminTab(value: string) {
  if (PLATFORM_ADMIN_TABS.has(value)) return isPlatformAdmin.value;
  if (value === "users") return canManageUsers.value;
  if (value === "lost-found") return canManageLostFound.value;
  if (value === "deployment") return auth.isAdmin;
  if (value === "forum-ads") return auth.isAdmin;
  if (value === "vip-gift-codes") return auth.isAdmin;
  if (value === "schedule-terms") return auth.isAdmin;
  if (value === "schools") return auth.isAdmin;
  if (value === "apns") return auth.isAdmin;
  if (value === "ios-clients") return auth.isAdmin;
  if (value === "android-clients") return auth.isAdmin;
  if (value === "harmony-clients") return auth.isAdmin;
  if (value === "desktop-installs") return auth.isAdmin;
  return isCoreStaff.value;
}

function normalizeAdminTab(value: string) {
  return ["ai-review", "ai-usage", "ai-quota"].includes(value) ? "ai" : value;
}

function defaultAdminTab() {
  const requested = typeof route.query.tab === "string" ? normalizeAdminTab(route.query.tab) : "";
  if (requested && allowedAdminTab(requested)) return requested;
  if (canManageUsers.value) return "users";
  if (canManageLostFound.value) return "lost-found";
  return "topics";
}

const tab = ref(defaultAdminTab());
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

function openVoiceHubDashboard() {
  window.location.href = "/voicehub/dashboard";
}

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

watch(() => route.query.tab, (next) => {
  const normalized = typeof next === "string" ? normalizeAdminTab(next) : "";
  if (normalized && normalized !== tab.value && allowedAdminTab(normalized)) {
    tab.value = normalized;
  }
});

watch(tab, (next) => {
  if (route.query.tab === next) return;
  router.replace({
    query: {
      ...route.query,
      tab: next,
    },
  }).catch(() => null);
});
</script>

<style scoped>
.admin-page { display: flex; flex-direction: column; gap: 16px; }
.admin-head { display: flex; justify-content: space-between; align-items: center; }
.title { margin: 0; font-size: 24px; }
.user-tag { display: flex; gap: 8px; align-items: center; }
.admin-school-select { width: 160px; }
.me { font-size: 13px; color: var(--cpu-text-secondary); }
.overview-alert :deep(.el-alert__content) {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
}

.overview {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 12px;
  /* 和图表同一行的小卡片不跟着图表拉高。 */
  align-items: start;
}
.ov-card {
  background: var(--cpu-card);
  border: 1px solid var(--cpu-border-soft);
  border-radius: 8px;
  padding: 14px 16px;
  min-width: 0;
}
.ov-card-wide {
  grid-column: span 2;
  background:
    radial-gradient(circle at top right, rgba(59, 130, 246, 0.12), transparent 30%),
    linear-gradient(135deg, var(--cpu-surface-subtle) 0%, var(--cpu-card) 54%, rgba(59, 130, 246, 0.08) 100%);
}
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
  background: rgba(37, 99, 235, 0.1);
  color: #1d4ed8;
  font-size: 11px;
  font-weight: 600;
}
.ov-num { font-size: 24px; font-weight: 700; color: var(--cpu-primary); line-height: 1; white-space: nowrap; }
.ov-lbl { font-size: 12px; color: var(--cpu-text-secondary); margin-top: 4px; }
.ov-sub { font-size: 11px; color: var(--cpu-text-secondary); margin-top: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ov-chart {
  margin-top: 10px;
  height: 180px;
  width: 100%;
}
.cpu-card {
  background: var(--cpu-card);
  border: 1px solid var(--cpu-border-soft);
  border-radius: 12px;
  padding: 12px 16px;
  box-shadow: 0 2px 12px rgba(0,0,0,0.04);
}

.cpu-card:hover {
  transform: none;
  box-shadow: 0 2px 12px rgba(0,0,0,0.04);
}

@media (max-width: 1100px) {
  .overview { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .ov-card-wide { grid-column: span 3; }
}

@media (max-width: 720px) {
  .admin-page { gap: 12px; }
  .admin-head { align-items: flex-start; gap: 10px; flex-direction: column; }
  .title { font-size: 21px; }
  .user-tag { width: 100%; justify-content: space-between; }
  .overview { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ov-card { padding: 12px; }
  .ov-num { font-size: 21px; }
  .ov-card-wide { grid-column: span 2; }
  .ov-card-head {
    flex-direction: column;
    gap: 8px;
  }
  .ov-chip {
    align-self: flex-start;
  }
  .ov-chart {
    height: 160px;
  }
  .cpu-card {
    margin: 0 -4px;
    padding: 8px 8px 12px;
    border-radius: 10px;
  }
  .cpu-card :deep(.el-tabs__header) {
    margin-bottom: 10px;
    overflow: hidden;
  }
  .cpu-card :deep(.el-tabs__nav-wrap) {
    height: 40px;
    max-height: 40px;
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: none;
    -webkit-overflow-scrolling: touch;
    overscroll-behavior-x: contain;
    overscroll-behavior-y: none;
    touch-action: pan-x;
  }
  .cpu-card :deep(.el-tabs__nav-wrap::-webkit-scrollbar) {
    display: none;
  }
  .cpu-card :deep(.el-tabs__nav-scroll) {
    height: 40px;
    max-height: 40px;
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: none;
    -webkit-overflow-scrolling: touch;
    overscroll-behavior-x: contain;
    overscroll-behavior-y: none;
    touch-action: pan-x;
  }
  .cpu-card :deep(.el-tabs__nav-scroll::-webkit-scrollbar) {
    display: none;
  }
  .cpu-card :deep(.el-tabs__nav) {
    float: none;
    width: max-content;
    min-width: 100%;
    white-space: nowrap;
  }
  .cpu-card :deep(.el-tabs__item) {
    height: 38px;
    padding: 0 12px;
    font-size: 13px;
  }
}

@media (max-width: 420px) {
  .overview { grid-template-columns: 1fr; }
  .ov-card-wide { grid-column: span 1; }
}
</style>
