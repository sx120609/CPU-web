<template>
  <div class="msg-page">
    <DirectMessages v-if="tab === 'private' && !auth.forumHidden" @notices-read="onDirectNoticesRead">
      <template #modes="{ close }">
        <MessageModes :tab="tab" :unread="unreadCount" @select="close(); selectMessageMode($event)" />
      </template>
    </DirectMessages>
    <WorkspaceShell
      v-show="tab !== 'private'"
      class="message-workspace"
      title="消息中心"
      back-to="/home"
      back-label="返回首页"
      :items="noticeSections"
      :active="tab"
      :heading="tab === 'settings' ? '通知设置' : undefined"
      @select="tab = $event"
    >
      <template v-if="!compact" #tools="{ close }">
        <MessageModes :tab="tab" :unread="unreadCount" @select="close(); selectMessageMode($event)" />
      </template>
      <template #footer>
        <router-link to="/messages/tool-reminders" class="ws-item"><el-icon aria-hidden="true"><Bell /></el-icon>小工具提醒规则</router-link>
      </template>
      <template v-if="tab !== 'settings' && unreadCount" #actions>
        <el-button text :loading="markingAll" :disabled="markingAll" @click="readAll">全部标为已读</el-button>
      </template>

      <MessageModes v-if="compact" class="message-modes" :tab="tab" :unread="unreadCount" @select="selectMessageMode" />
      <div v-if="pageError" class="cpu-card page-error">
        <el-empty :description="pageError">
          <el-button type="primary" @click="loadPage">重试</el-button>
        </el-empty>
      </div>
      <div v-else class="message-panel" v-loading="loading">
        <MessageList
          v-if="tab !== 'settings' && tab !== 'private'"
          :list="filteredMessages(tab === 'all' ? '' : tab)"
          @read="onRead"
          @open="openNotification"
        />
        <div v-if="settings" v-show="tab === 'settings'" class="settings">
          <h4>通知渠道</h4>
          <div class="notify-channel-card wechat-channel-card" v-loading="wechatLoading">
            <div class="notify-channel-head">
              <div>
                <b>微信服务号</b>
                <span>绑定后可通过服务号接收已开启的站内通知。</span>
              </div>
              <el-tag :type="wechatChannelTagType" effect="plain">{{ wechatChannelStateText }}</el-tag>
            </div>
            <el-alert
              v-if="wechatProfileError"
              type="warning"
              :closable="false"
              show-icon
              class="notify-channel-alert"
              :title="wechatProfileError"
            >
              <template #default><el-button size="small" :loading="wechatLoading" @click="refreshWechatProfile">重试</el-button></template>
            </el-alert>
            <template v-else>
              <div class="notify-channel-grid wechat-channel-grid">
                <div><span>服务号</span><b>{{ wechatProfile?.accountName || "未配置" }}</b></div>
                <div><span>微信号</span><b>{{ wechatProfile?.wechatId || "未配置" }}</b></div>
                <div><span>账号状态</span><b>{{ wechatProfile?.binding ? (wechatProfile.binding.subscribed ? "已关注并绑定" : "已绑定，当前未关注") : "未绑定" }}</b></div>
              </div>
              <div v-if="wechatQr" class="channel-qr-box">
                <img :src="wechatQr.imageUrl" alt="微信服务号绑定二维码" />
                <div>
                  <b>使用微信扫码完成绑定</b>
                  <span>在微信中打开授权页后会立即确认；二维码有效期至 {{ formatNoticeTime(wechatQr.expiresAt) }}</span>
                </div>
              </div>
              <div v-else-if="!wechatProfile?.binding" class="channel-qr-box">
                <img src="/wechat-service-qrcode.png" :alt="`${wechatProfile?.accountName || '拾小间'}服务号二维码`" />
                <div>
                  <b>扫码关注 {{ wechatProfile?.accountName || "拾小间" }}</b>
                  <span v-if="wechatProfile?.wechatId">微信号：{{ wechatProfile.wechatId }}</span>
                  <span>关注后可在微信内打开本页授权绑定；也可点击下方“扫码绑定”生成专属二维码。</span>
                </div>
              </div>
              <p class="notify-channel-hint">
                {{ wechatProfile?.binding ? "当前账号已绑定微信服务号。" : "微信绑定不需要输入绑定码，请使用微信内授权或专属二维码。" }}
              </p>
              <el-alert
                v-if="wechatProfile?.binding?.subscribed && !wechatProfile.persistentNotificationAvailable"
                type="warning"
                :closable="false"
                show-icon
                class="notify-channel-alert"
                title="当前仅支持互动窗口内推送"
                description="请先向服务号发送一条文字消息，系统会立即补发近 48 小时内尚未送达的重要通知；只点击菜单的有效窗口仅为 1 分钟。"
              />
              <label class="notify-channel-toggle">
                <span>
                  <b>微信提醒</b>
                  <small>开启后，服务号会按照下方订阅偏好发送可用的提醒。</small>
                </span>
                <el-switch v-model="settings.wechatNotifyEnabled" />
              </label>
              <div
                v-if="wechatProfile?.binding && wechatProfile.subscriptionAvailable && isWechatBrowser"
                class="wechat-subscribe-card"
              >
                <div>
                  <b>一次性微信提醒</b>
                  <span>每次同意可接收下一条超出客服窗口的站内通知，由微信原生界面确认。</span>
                </div>
                <div ref="wechatSubscribeContainer" class="wechat-subscribe-button-host" />
                <small v-if="wechatSubscribeState">{{ wechatSubscribeState }}</small>
              </div>
              <div class="notify-channel-actions cpu-button-row">
                <el-button
                  v-if="!wechatProfile?.binding && isWechatBrowser"
                  type="primary"
                  :loading="wechatLoading"
                  :disabled="wechatLoading || !wechatProfile?.oauthAvailable"
                  @click="startWechatOauthBinding"
                >
                  微信内绑定
                </el-button>
                <el-button
                  v-if="!wechatProfile?.binding"
                  type="primary"
                  plain
                  :loading="wechatLoading"
                  :disabled="wechatLoading || !wechatProfile?.qrBindingAvailable"
                  @click="createWechatQr"
                >
                  {{ wechatQr ? "重新生成二维码" : "扫码绑定" }}
                </el-button>
                <el-button
                  v-if="wechatProfile?.binding"
                  type="danger"
                  plain
                  :loading="wechatLoading"
                  @click="unbindWechat"
                >
                  解绑微信
                </el-button>
                <el-button plain :loading="wechatLoading" @click="refreshWechatProfile">刷新状态</el-button>
              </div>
            </template>
          </div>
          <el-divider />
          <h4 v-if="!auth.forumHidden">订阅偏好</h4>
          <div v-if="!auth.forumHidden" class="switches">
            <label class="switch-item">
              <span>收到回复时</span>
              <el-switch v-model="settings.subscribeReply" />
            </label>
            <label class="switch-item">
              <span>收到点赞时</span>
              <el-switch v-model="settings.subscribeLike" />
            </label>
            <label class="switch-item">
              <span>校园公告更新</span>
              <el-switch v-model="settings.subscribeSchool" />
            </label>
            <label class="switch-item">
              <span>系统 / 站务通知</span>
              <el-switch v-model="settings.subscribeSystem" />
            </label>
          </div>
          <el-divider />
          <h4>小工具提醒</h4>
          <button data-cpu-button="surface" type="button" class="settings-action-row" @click="openToolReminderSettings">
            <span class="settings-action-icon">
              <el-icon><Bell /></el-icon>
            </span>
            <span class="settings-action-copy">
              <b>小工具提醒规则</b>
              <span>选择哪些问卷、文件收集和成绩表通过已启用的消息渠道提醒。</span>
            </span>
            <el-icon class="settings-action-arrow"><ArrowRight /></el-icon>
          </button>
          <el-button type="primary" :loading="saving" :disabled="saving" class="save-btn" @click="saveSettings">保存设置</el-button>
        </div>
        <el-empty v-else-if="tab === 'settings' && !loading" description="设置暂不可用" />
      </div>
    </WorkspaceShell>

    <el-dialog v-model="detailOpen" title="通知详情" width="min(620px, 94vw)" append-to-body class="notice-dialog sj-theme">
      <div v-if="activeNotice" class="notice-detail">
        <div class="notice-head">
          <h3 class="notice-title">{{ activeNotice.title }}</h3>
          <div class="notice-meta">{{ activeNotice.source || "校内" }} · {{ formatNoticeTime(activeNotice.createdAt) }}</div>
        </div>
        <p v-if="activeNoticeContent" class="notice-content">{{ activeNoticeContent }}</p>
        <div v-if="reviewStateText" class="review-state" :class="{ done: !canReviewActiveNotice }">
          {{ reviewStateText }}
        </div>

        <div v-if="activeNotice.payload?.riskScore !== undefined || activeNotice.payload?.reason" class="notice-risk">
          <span v-if="activeNotice.payload?.reason">审核说明：{{ activeNotice.payload.reason }}</span>
          <span v-else>系统判定这条内容需要进一步确认。</span>
        </div>

        <div v-if="activeNotice.payload?.title" class="notice-draft">
          <div class="draft-title">{{ activeNotice.payload.title }}</div>
          <div v-if="activeNotice.payload?.note" class="draft-note">{{ activeNotice.payload.note }}</div>
        </div>
      </div>
      <template #footer>
        <div class="notice-actions cpu-button-row">
          <el-button v-if="canOpenActiveNoticeTarget" @click="goNoticeLink">前往查看</el-button>
          <el-button
            v-if="canRequestManualReviewFromNotice"
            type="warning"
            :loading="requestingManualReview"
            :disabled="requestingManualReview"
            @click="requestManualReviewFromNotice"
          >
            申请人工复核
          </el-button>
          <el-button
            v-if="canReviewActiveNotice"
            type="success"
            :loading="reviewing"
            :disabled="reviewing"
            @click="approveFromNotice"
          >
            {{ reviewActionLabel }}通过
          </el-button>
          <el-button
            v-if="canReviewActiveNotice"
            type="warning"
            :loading="reviewing"
            :disabled="reviewing"
            @click="rejectFromNotice"
          >
            {{ reviewActionLabel }}驳回
          </el-button>
          <el-button @click="detailOpen = false">关闭</el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { navigateNoticeTarget } from "@/utils/noticeNavigation";
import { ref, computed, onMounted, onBeforeUnmount, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { ElMessage, ElMessageBox } from "element-plus";
import { ArrowRight, Bell } from "@element-plus/icons-vue";
import { useWorkspaceCompact } from "@/utils/workspaceLayout";
import MessageModes from "./MessageModes.vue";
import WorkspaceShell from "@/components/workspace/WorkspaceShell.vue";
import MessageList from "@/components/messages/MessageList.vue";
import DirectMessages from "@/components/messages/DirectMessages.vue";
import { messageApi } from "@/api/message";
import { topicApi } from "@/api/topic";
import { authApi, type WechatProfile } from "@/api/auth";
import { useMessageStore } from "@/stores/message";
import { useAuthStore } from "@/stores/auth";
import { adminApi } from "@/api/admin";
import { fmtDate } from "@/utils/format";
import { forumContentExcerpt } from "@/utils/forumContent";
import { isWechatBrowser as detectWechatBrowser, mountWechatSubscribeButton } from "@/utils/wechatBridge";

const route = useRoute();
const router = useRouter();
const msg = useMessageStore();
const auth = useAuthStore();
const compact = useWorkspaceCompact();

const messageTabs = new Set(["all", "private", "reply", "like", "system", "service-tool", "lost-found", "settings"]);
type NoticeTab = "all" | "reply" | "like" | "system" | "service-tool" | "lost-found";
const noticeTabs: Array<{ key: NoticeTab; label: string; icon: string }> = [
  { key: "all", label: "全部通知", icon: "bell" },
  { key: "reply", label: "回复与提及", icon: "forum" },
  { key: "like", label: "点赞", icon: "like" },
  { key: "system", label: "系统与站务", icon: "announcement" },
  { key: "service-tool", label: "小工具", icon: "tools" },
  { key: "lost-found", label: "失物招领", icon: "box" },
];
const tab = ref(normalizeMessageTab(route.query.tab));
const noticeSections = computed(() => noticeTabs
  .filter((item) => !auth.forumHidden || !["reply", "like", "system"].includes(item.key))
  .map((item) => ({ ...item, badge: unreadForTab(item.key) })));
const list = ref<any[]>([]);
const settings = ref<any>(null);
const wechatProfile = ref<WechatProfile | null>(null);
const wechatLoading = ref(false);
const wechatProfileError = ref("");
const wechatQr = ref<{ imageUrl: string; expiresAt: string } | null>(null);
const wechatSubscribeContainer = ref<HTMLElement | null>(null);
const wechatSubscribeState = ref("");
const loading = ref(false);
const pageError = ref("");
const saving = ref(false);
const markingAll = ref(false);
const detailOpen = ref(false);
const activeNotice = ref<any | null>(null);
const reviewing = ref(false);
const requestingManualReview = ref(false);
const reviewTarget = ref<{ kind: "topic" | "reply"; id: number; title: string; aiReviewStatus: string; hidden: boolean; topicId?: number; reviewable: boolean } | null>(null);
const reviewTargetLoading = ref(false);
let loadSeq = 0;
let wechatProfileSeq = 0;
let reviewTargetSeq = 0;
let disposed = false;
let wechatQrPollTimer: ReturnType<typeof setTimeout> | null = null;
let wechatQrPollSeq = 0;
let disposeWechatSubscribeButton: (() => void) | null = null;

const unreadCount = computed(() => list.value.filter((item) => !item.readAt).length);
const isWechatBrowser = detectWechatBrowser();
const activeNoticeContent = computed(() => forumContentExcerpt(activeNotice.value?.content, 500));
const wechatChannelStateText = computed(() => {
  if (wechatProfileError.value) return "状态未知";
  if (!wechatProfile.value?.enabled) return "未启用";
  if (!wechatProfile.value.binding) return "未绑定";
  if (!wechatProfile.value.binding.enabled) return "已停用";
  return wechatProfile.value.binding.subscribed ? "已绑定" : "已取消关注";
});
const wechatChannelTagType = computed(() => {
  if (wechatProfileError.value) return "warning";
  if (!wechatProfile.value?.enabled || !wechatProfile.value.binding) return "info";
  return wechatProfile.value.binding.enabled && wechatProfile.value.binding.subscribed ? "success" : "warning";
});
onMounted(() => {
  disposed = false;
  void loadPage();
  void loadWechatProfile({ silent: true });
  if (route.query.wechat === "bound") {
    ElMessage.success("微信服务号绑定成功");
    router.replace({ query: { ...route.query, wechat: undefined } }).catch(() => null);
  } else if (route.query.wechat === "error") {
    ElMessage.error("微信绑定失败，请重新发起");
    router.replace({ query: { ...route.query, wechat: undefined } }).catch(() => null);
  }
});

onBeforeUnmount(() => {
  disposed = true;
  loadSeq += 1;
  wechatProfileSeq += 1;
  reviewTargetSeq += 1;
  loading.value = false;
  wechatLoading.value = false;
  saving.value = false;
  markingAll.value = false;
  reviewing.value = false;
  requestingManualReview.value = false;
  reviewTargetLoading.value = false;
  stopWechatQrPolling();
  disposeWechatSubscribeButton?.();
  disposeWechatSubscribeButton = null;
});

watch(() => route.query.tab, (value) => {
  const next = normalizeMessageTab(value);
  if (tab.value !== next) tab.value = next;
  const raw = typeof value === "string" ? value : "";
  if (raw && (raw === "all" || !messageTabs.has(raw))) {
    router.replace({ query: { ...route.query, tab: undefined } }).catch(() => null);
  }
}, { immediate: true });

watch(tab, (value) => {
  const nextQuery = {
    ...route.query,
    tab: value === "all" ? undefined : value,
    ...(value === "private" ? {} : directMessageQueryReset()),
  };
  if ((route.query.tab || "all") === (nextQuery.tab || "all")) return;
  router.replace({ query: nextQuery }).catch(() => null);
});

function selectMessageMode(value: "private" | "all" | "settings") {
  if (tab.value === "private" && value === "private") {
    void router.replace({ query: { ...route.query, ...directMessageQueryReset() } });
    return;
  }
  tab.value = value;
}

function directMessageQueryReset() {
  return {
    conversation: undefined,
    user: undefined,
    forumKind: undefined,
    forumId: undefined,
  };
}

async function reloadNoticeState() {
  if (disposed) return;
  const seq = ++loadSeq;
  const [nextList, nextSettings] = await Promise.all([
    messageApi.list(undefined, { cacheTtlMs: 0, suppressErrorMessage: true }),
    messageApi.settings({ suppressErrorMessage: true }),
  ]);
  if (disposed || seq !== loadSeq) return;
  list.value = nextList;
  settings.value = normalizeMessageSettings(nextSettings);
  pageError.value = "";
  msg.setNotices(list.value);
}

async function refreshNoticeStateAfterAction() {
  try {
    await reloadNoticeState();
  } catch (error) {
    if (disposed) return;
    ElMessage.warning(normalizeMessageActionError(error, "操作已完成，但消息列表刷新失败"));
  }
}

function filteredMessages(cat: string) {
  if (!cat) return list.value;
  return list.value.filter((n) => n.category === cat);
}

function unreadForTab(name: NoticeTab) {
  if (name === "all") return unreadCount.value;
  return list.value.filter((notice) => notice.category === name && !notice.readAt).length;
}

async function onRead(id: number) {
  if (disposed) return;
  try {
    await messageApi.read(id, { suppressErrorMessage: true });
    if (disposed) return;
    const n = list.value.find((x) => x.id === id);
    if (n) n.readAt = new Date().toISOString();
    msg.setNotices(list.value);
  } catch (error) {
    if (disposed) return;
    ElMessage.error(normalizeMessageActionError(error, "消息标记已读失败"));
  }
}

async function readAll() {
  if (disposed || !unreadCount.value || markingAll.value) return;
  markingAll.value = true;
  try {
    if (auth.forumHidden) {
      await Promise.all(list.value.filter((notice) => !notice.readAt)
        .map((notice) => messageApi.read(notice.id, { suppressErrorMessage: true })));
    } else {
      await messageApi.readAll({ suppressErrorMessage: true });
    }
    if (disposed) return;
    list.value.forEach((n) => (n.readAt = new Date().toISOString()));
    ElMessage.success("已全部已读");
    msg.setNotices(list.value);
  } catch (error) {
    if (disposed) return;
    ElMessage.error(normalizeMessageActionError(error, "全部已读失败"));
  } finally {
    if (!disposed) markingAll.value = false;
  }
}

async function saveSettings() {
  if (disposed || !settings.value || saving.value) return;
  saving.value = true;
  try {
    const { id, userId, ...payload } = settings.value;
    const nextSettings = await messageApi.updateSettings(payload, { suppressErrorMessage: true });
    if (disposed) return;
    settings.value = normalizeMessageSettings(nextSettings);
    ElMessage.success("已保存");
  } catch (error) {
    if (disposed) return;
    ElMessage.error(normalizeMessageActionError(error, "设置保存失败"));
  } finally {
    if (!disposed) saving.value = false;
  }
}

function openToolReminderSettings() {
  router.push("/messages/tool-reminders");
}

function onDirectNoticesRead(conversationId: number) {
  const readAt = new Date().toISOString();
  list.value.forEach((notice) => {
    if (
      notice.category === "direct-message"
      && Number(notice.payload?.conversationId || 0) === conversationId
      && !notice.readAt
    ) {
      notice.readAt = readAt;
    }
  });
  msg.setNotices(list.value);
}

async function loadWechatProfile(opts?: { silent?: boolean }) {
  if (disposed) return;
  const seq = ++wechatProfileSeq;
  wechatLoading.value = true;
  wechatProfileError.value = "";
  try {
    const profile = await authApi.wechatProfile({ suppressErrorMessage: true });
    if (disposed || seq !== wechatProfileSeq) return;
    wechatProfile.value = profile;
    if (profile.binding) {
      wechatQr.value = null;
      stopWechatQrPolling();
    }
    await nextTick();
    await initializeWechatSubscribeButton(profile);
  } catch (error) {
    if (disposed || seq !== wechatProfileSeq) return;
    wechatProfile.value = null;
    wechatProfileError.value = normalizeMessageActionError(error, "微信服务号状态加载失败");
    if (!opts?.silent) ElMessage.error(wechatProfileError.value);
  } finally {
    if (!disposed && seq === wechatProfileSeq) wechatLoading.value = false;
  }
}

async function initializeWechatSubscribeButton(profile: WechatProfile) {
  disposeWechatSubscribeButton?.();
  disposeWechatSubscribeButton = null;
  wechatSubscribeState.value = "";
  if (!isWechatBrowser || !profile.binding || !profile.subscriptionAvailable || !profile.subscriptionTemplateId) return;
  const container = wechatSubscribeContainer.value;
  if (!container) return;
  try {
    const config = await authApi.wechatJsSdkConfig(window.location.href, { suppressErrorMessage: true });
    if (disposed || container !== wechatSubscribeContainer.value) return;
    disposeWechatSubscribeButton = await mountWechatSubscribeButton(
      container,
      profile.subscriptionTemplateId,
      config,
      {
        onSuccess: () => {
          wechatSubscribeState.value = "已完成选择；同意后可接收下一条对应提醒。";
          ElMessage.success("微信提醒订阅状态已更新");
        },
        onError: () => {
          wechatSubscribeState.value = "微信未能打开订阅界面，请确认 JS 接口安全域名和模板配置。";
        },
      },
    );
  } catch (error) {
    if (!disposed) wechatSubscribeState.value = normalizeMessageActionError(error, "微信订阅按钮暂不可用");
  }
}

function refreshWechatProfile() {
  return loadWechatProfile();
}

async function startWechatOauthBinding() {
  if (disposed || wechatLoading.value) return;
  wechatLoading.value = true;
  try {
    const result = await authApi.createWechatOauthUrl({ suppressErrorMessage: true });
    window.location.assign(result.url);
  } catch (error) {
    if (!disposed) ElMessage.error(normalizeMessageActionError(error, "微信授权发起失败"));
    wechatLoading.value = false;
  }
}

async function createWechatQr() {
  if (disposed || wechatLoading.value) return;
  wechatLoading.value = true;
  try {
    wechatQr.value = await authApi.createWechatBindQr({ suppressErrorMessage: true });
    startWechatQrPolling();
  } catch (error) {
    if (!disposed) ElMessage.error(normalizeMessageActionError(error, "绑定二维码生成失败"));
  } finally {
    if (!disposed) wechatLoading.value = false;
  }
}

function startWechatQrPolling() {
  stopWechatQrPolling();
  const seq = ++wechatQrPollSeq;
  void pollWechatQrStatus(seq);
}

async function pollWechatQrStatus(seq: number) {
  if (disposed || seq !== wechatQrPollSeq || !wechatQr.value) return;
  if (new Date(wechatQr.value.expiresAt).getTime() <= Date.now()) {
    wechatQr.value = null;
    stopWechatQrPolling();
    return;
  }
  try {
    const profile = await authApi.wechatProfile({ suppressErrorMessage: true });
    if (disposed || seq !== wechatQrPollSeq || !wechatQr.value) return;
    if (profile.binding) {
      wechatProfile.value = profile;
      wechatProfileError.value = "";
      wechatQr.value = null;
      stopWechatQrPolling();
      ElMessage.success("微信服务号绑定成功");
      return;
    }
  } catch {
    // 下一轮继续确认，短暂网络错误不打断扫码流程。
  }
  if (seq === wechatQrPollSeq) {
    wechatQrPollTimer = setTimeout(() => void pollWechatQrStatus(seq), 1000);
  }
}

function stopWechatQrPolling() {
  wechatQrPollSeq += 1;
  if (!wechatQrPollTimer) return;
  clearTimeout(wechatQrPollTimer);
  wechatQrPollTimer = null;
}

async function unbindWechat() {
  if (disposed || wechatLoading.value) return;
  const confirmed = await ElMessageBox.confirm("确认解绑微信服务号？解绑后将不能通过微信接收提醒。", "解绑微信", { type: "warning" })
    .then(() => true)
    .catch(() => false);
  if (!confirmed) return;
  wechatLoading.value = true;
  try {
    await authApi.deleteWechatBinding({ suppressErrorMessage: true });
    await loadWechatProfile({ silent: true });
    if (!disposed) ElMessage.success("微信服务号绑定已解绑");
  } catch (error) {
    if (!disposed) ElMessage.error(normalizeMessageActionError(error, "解绑失败"));
  } finally {
    if (!disposed) wechatLoading.value = false;
  }
}


async function loadPage() {
  if (disposed) return;
  const seq = ++loadSeq;
  loading.value = true;
  pageError.value = "";
  try {
    const [nextList, nextSettings] = await Promise.all([
      messageApi.list(undefined, { suppressErrorMessage: true }),
      messageApi.settings({ suppressErrorMessage: true }),
    ]);
    if (disposed || seq !== loadSeq) return;
    list.value = nextList;
    settings.value = normalizeMessageSettings(nextSettings);
    msg.setNotices(list.value);
  } catch (error) {
    if (disposed || seq !== loadSeq) return;
    list.value = [];
    settings.value = null;
    pageError.value = normalizeMessageLoadError(error);
  } finally {
    if (!disposed && seq === loadSeq) loading.value = false;
  }
}

async function openNotification(item: any) {
  if (disposed) return;
  activeNotice.value = item;
  reviewTarget.value = null;
  detailOpen.value = true;
  const seq = ++reviewTargetSeq;
  const target = getReviewTargetFromNotice(item);
  if (!target || !auth.isMod) {
    reviewTargetLoading.value = false;
    return;
  }
  reviewTargetLoading.value = true;
  try {
    const nextTarget = await adminApi.reviewTarget(target.kind, target.id);
    if (disposed || seq !== reviewTargetSeq || activeNotice.value?.id !== item.id) return;
    reviewTarget.value = nextTarget;
  } catch {
    if (disposed || seq !== reviewTargetSeq || activeNotice.value?.id !== item.id) return;
    reviewTarget.value = null;
  } finally {
    if (!disposed && seq === reviewTargetSeq) reviewTargetLoading.value = false;
  }
}

const activeNoticeTargetLink = computed(() => resolveNoticeLink(activeNotice.value));
const canOpenActiveNoticeTarget = computed(() => Boolean(activeNoticeTargetLink.value));
const canRequestManualReviewFromNotice = computed(() => Boolean(
  auth.isLoggedIn &&
  !auth.user?.topicSubmissionLocked &&
  activeNotice.value?.payload?.type === "topic-ai-blocked" &&
  Number(activeNotice.value?.payload?.topicId) > 0
));

const canReviewActiveNotice = computed(() => {
  return Boolean(auth.isMod && reviewTarget.value?.reviewable);
});
const reviewActionLabel = computed(() => reviewTarget.value?.kind === "reply" ? "回复" : "帖子");
const reviewStateText = computed(() => {
  if (reviewTargetLoading.value) return "正在检查当前审核状态...";
  if (!reviewTarget.value) return "";
  return reviewTarget.value.reviewable
    ? `${reviewActionLabel.value}当前仍在待人工审核状态，可直接处理。`
    : `${reviewActionLabel.value}当前状态为「${reviewLabel(reviewTarget.value.aiReviewStatus)}」，不需要再次审核。`;
});

function goNoticeLink() {
  if (!activeNoticeTargetLink.value) return;
  detailOpen.value = false;
  navigateNoticeTarget(activeNoticeTargetLink.value, { assign: url => window.location.assign(url), push: url => router.push(url) });
}

async function requestManualReviewFromNotice() {
  if (disposed) return;
  const topicId = Number(activeNotice.value?.payload?.topicId || 0);
  if (!topicId) return;
  requestingManualReview.value = true;
  try {
    await topicApi.requestManualReview(topicId);
    if (disposed) return;
    await auth.fetchMe();
    if (disposed) return;
    await refreshNoticeStateAfterAction();
    if (disposed) return;
    detailOpen.value = false;
    ElMessage.success("已提交人工复核申请");
  } finally {
    if (!disposed) requestingManualReview.value = false;
  }
}

async function approveFromNotice() {
  const target = reviewTarget.value;
  if (disposed || !target?.reviewable) return;
  reviewing.value = true;
  try {
    if (target.kind === "reply") {
      await adminApi.updateReply(target.id, {
        aiReviewStatus: "approved_manual",
        manualReviewNote: "管理员通过消息中心审核通过",
      });
    } else {
      await adminApi.updateTopic(target.id, {
        aiReviewStatus: "approved_manual",
        manualReviewNote: "管理员通过消息中心审核通过",
      });
    }
    if (disposed) return;
    ElMessage.success("已审核通过");
    detailOpen.value = false;
    await refreshNoticeStateAfterAction();
  } finally {
    if (!disposed) reviewing.value = false;
  }
}

async function rejectFromNotice() {
  const target = reviewTarget.value;
  if (disposed || !target?.reviewable || reviewing.value) return;
  reviewing.value = true;
  try {
    let value = "";
    try {
      ({ value } = await ElMessageBox.prompt("填写驳回说明（选填）", "人工驳回", {
        inputPlaceholder: "例如：存在明显人身攻击 / 泄露隐私信息",
      }));
    } catch {
      return;
    }
    if (disposed) return;
    if (target.kind === "reply") {
      await adminApi.updateReply(target.id, {
        aiReviewStatus: "rejected_manual",
        manualReviewNote: value || "管理员通过消息中心人工驳回",
      });
    } else {
      await adminApi.updateTopic(target.id, {
        aiReviewStatus: "rejected_manual",
        manualReviewNote: value || "管理员通过消息中心人工驳回",
      });
    }
    if (disposed) return;
    ElMessage.success("已驳回");
    detailOpen.value = false;
    await refreshNoticeStateAfterAction();
  } finally {
    if (!disposed) reviewing.value = false;
  }
}

function getReviewTargetFromNotice(item: any): { kind: "topic" | "reply"; id: number } | null {
  const type = item?.payload?.type;
  if (type === "topic-manual-review-admin" && item?.payload?.topicId) {
    return { kind: "topic", id: Number(item.payload.topicId) };
  }
  if (type === "reply-manual-review-admin" && item?.payload?.replyId) {
    return { kind: "reply", id: Number(item.payload.replyId) };
  }
  return null;
}

function reviewLabel(status?: string) {
  if (status === "manual_requested") return "申请人工审核";
  if (status === "manual_reviewing") return "人工审核中";
  if (status === "approved_manual") return "人工已通过";
  if (status === "rejected_manual") return "人工已驳回";
  if (status === "blocked_ai") return "AI 拦截";
  if (status === "auto_passed") return "自动通过";
  return "未审核";
}

function resolveNoticeLink(item: any) {
  if (item?.link) return String(item.link);
  const payload = item?.payload;
  const topicId = Number(payload?.topicId || 0);
  const replyId = Number(payload?.replyId || 0);
  if (topicId && replyId) return `/forum/topic/${topicId}#reply-${replyId}`;
  if (topicId) return `/forum/topic/${topicId}`;
  return "";
}

function formatNoticeTime(value?: string) {
  return fmtDate(value, "YYYY-MM-DD HH:mm");
}

function normalizeMessageTab(value: unknown) {
  const tabName = typeof value === "string" ? value : "all";
  if (auth.forumHidden && ["private", "reply", "like", "system"].includes(tabName)) return "all";
  return messageTabs.has(tabName) ? tabName : "all";
}

function normalizeMessageLoadError(error: unknown) {
  const status = (error as { response?: { status?: number; data?: { message?: string } } })?.response?.status;
  if (status === 401) return "登录已过期，请重新登录";
  if (status && status < 500) {
    return (error as { response?: { data?: { message?: string } } })?.response?.data?.message || "消息加载失败";
  }
  return "消息加载失败，请稍后再试";
}

function normalizeMessageActionError(error: unknown, fallback: string) {
  const message = (error as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message
    || (error as { message?: string })?.message;
  return message || fallback;
}

function normalizeMessageSettings(value: any) {
  return {
    ...value,
    wechatNotifyEnabled: value?.wechatNotifyEnabled !== false,
  };
}
</script>

<style scoped lang="scss">
@use "../../styles/compact" as *;

.message-workspace { --ws-width: 920px; }
.message-modes { margin-bottom: 14px; }
.message-panel { min-height: 120px; }
.cpu-card {
  background: var(--cpu-card);
  border-radius: var(--cpu-radius-l);
  padding: 16px 20px;
}
.page-error {
  padding: 24px 16px;
}
.notice-detail { display: flex; flex-direction: column; gap: 12px; }
.notice-head {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
}
.notice-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: wrap;
}
.notice-title {
  margin: 0;
  font-size: var(--cpu-fs-l);
  line-height: 1.45;
  color: var(--cpu-text);
  overflow-wrap: anywhere;
}
.notice-meta {
  font-size: var(--cpu-fs-xs);
  color: var(--cpu-text-muted);
  line-height: 1.5;
  word-break: break-word;
}
.notice-content { margin: 0; color: var(--cpu-text-secondary); line-height: 1.75; white-space: pre-wrap; }
.review-state { font-size: var(--cpu-fs-s); color: var(--cpu-primary); background: var(--cpu-primary-soft); border: 1px solid var(--cpu-primary-soft); border-radius: var(--cpu-radius-m); padding: 10px 12px; }
.review-state.done { color: var(--cpu-text-secondary); background: var(--cpu-surface-subtle); border-color: var(--cpu-border-soft); }
.notice-risk { display: flex; flex-direction: column; gap: 6px; font-size: var(--cpu-fs-s); color: var(--cpu-accent); background: rgba(245, 158, 11, 0.12); border: 1px solid rgba(245, 158, 11, 0.34); border-radius: var(--cpu-radius-m); padding: 10px 12px; }
.notice-draft { border: 1px solid var(--cpu-border); border-radius: var(--cpu-radius-m); background: var(--cpu-surface-subtle); padding: 12px; }
.draft-title { font-size: var(--cpu-fs-m); font-weight: 500; color: var(--cpu-text); }
.draft-note { margin-top: 8px; font-size: var(--cpu-fs-s); color: var(--cpu-text-secondary); }

.settings h4 { margin: 8px 0 6px; color: var(--cpu-text); }
.hint { font-size: var(--cpu-fs-xs); color: var(--cpu-text-secondary); margin: 0 0 10px; }
.notify-channel-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px;
  border: 1px solid var(--cpu-border-soft);
  border-radius: var(--cpu-radius-m);
  background: var(--cpu-card);
}
.wechat-channel-card { margin-bottom: 12px; }
.wechat-channel-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.wechat-subscribe-card {
  display: grid;
  gap: 10px;
  padding: 12px;
  border: 1px solid color-mix(in srgb, #07c160 28%, var(--cpu-border-soft));
  border-radius: var(--cpu-radius-m);
  background: color-mix(in srgb, #07c160 6%, var(--cpu-card));
}
.wechat-subscribe-card > div:first-child { display: grid; gap: 4px; }
.wechat-subscribe-card b { color: var(--cpu-text); font-size: var(--cpu-fs-m); }
.wechat-subscribe-card span,
.wechat-subscribe-card small { color: var(--cpu-text-secondary); font-size: var(--cpu-fs-xs); line-height: 1.5; }
.wechat-subscribe-button-host { min-height: 42px; }
.channel-qr-box {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px;
  border: 1px solid var(--cpu-border-soft);
  border-radius: var(--cpu-radius-m);
  background: var(--cpu-bg-soft);
}
.channel-qr-box > img {
  display: block;
  width: 116px;
  height: 116px;
  border-radius: var(--cpu-radius-s);
  background: var(--cpu-card);
  object-fit: contain;
}
.channel-qr-box > div { display: grid; gap: 5px; min-width: 0; }
.channel-qr-box b { color: var(--cpu-text); font-size: var(--cpu-fs-m); }
.channel-qr-box span { color: var(--cpu-text-secondary); font-size: var(--cpu-fs-xs); line-height: 1.5; }
.notify-channel-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.notify-channel-head > div {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 4px;
}
.notify-channel-head b {
  color: var(--cpu-text);
  font-size: var(--cpu-fs-m);
  line-height: 1.35;
}
.notify-channel-head span,
.notify-channel-hint {
  color: var(--cpu-text-secondary);
  font-size: var(--cpu-fs-xs);
  line-height: 1.55;
}
.notify-channel-hint {
  margin: 0;
}
.notify-channel-alert {
  margin-top: 2px;
}
.notify-channel-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
.notify-channel-grid > div {
  min-width: 0;
  padding: 10px 12px;
  border: 1px solid var(--cpu-border-soft);
  border-radius: var(--cpu-radius-m);
  background: var(--cpu-surface-soft);
}
.notify-channel-grid span {
  display: block;
  margin-bottom: 5px;
  color: var(--cpu-text-secondary);
  font-size: var(--cpu-fs-xs);
}
.notify-channel-grid b {
  display: block;
  color: var(--cpu-text);
  font-size: var(--cpu-fs-m);
  line-height: 1.35;
  overflow-wrap: anywhere;
}
.notify-channel-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.notify-channel-actions .el-button {
  margin-left: 0 !important;
}
.notify-channel-toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px;
  border: 1px solid var(--cpu-border-soft);
  border-radius: var(--cpu-radius-m);
  background: var(--cpu-surface-soft);
}
.notify-channel-toggle > span {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 4px;
}
.notify-channel-toggle b {
  color: var(--cpu-text);
  font-size: var(--cpu-fs-m);
  line-height: 1.35;
}
.notify-channel-toggle small {
  color: var(--cpu-text-secondary);
  font-size: var(--cpu-fs-xs);
  line-height: 1.45;
}
.switches { display: flex; flex-direction: column; gap: 12px; }
.switch-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 14px;
  border: 1px solid var(--cpu-border-soft);
  border-radius: var(--cpu-radius-l);
  background: var(--cpu-surface-soft);
  color: var(--cpu-text);
  font-size: var(--cpu-fs-m);
}
.settings-action-row {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 62px;
  padding: 12px 14px;
  border: 1px solid var(--cpu-border-soft);
  border-radius: var(--cpu-radius-m);
  background: var(--cpu-card);
  color: inherit;
  cursor: pointer;
  text-align: left;
  transition: border-color 0.18s ease, background-color 0.18s ease, box-shadow 0.18s ease;
}
.settings-action-row:hover {
  border-color: color-mix(in srgb, var(--cpu-primary) 35%, transparent);
  background: color-mix(in srgb, var(--cpu-primary) 8%, transparent);
}
.settings-action-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 34px;
  width: 34px;
  height: 34px;
  border-radius: var(--cpu-radius-m);
  background: color-mix(in srgb, var(--cpu-primary) 10%, transparent);
  color: var(--cpu-primary);
}
.settings-action-copy {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  gap: 4px;
}
.settings-action-copy b {
  color: var(--cpu-text);
  font-size: var(--cpu-fs-m);
  line-height: 1.35;
}
.settings-action-copy span {
  color: var(--cpu-text-secondary);
  font-size: var(--cpu-fs-xs);
  line-height: 1.45;
  overflow-wrap: anywhere;
}
.settings-action-arrow {
  flex: 0 0 auto;
  color: var(--cpu-text-muted);
}
.save-btn {
  margin-top: 14px;
}

@include compact-layout {
  .switch-item {
    padding: 12px;
  }

  .notify-channel-head {
    align-items: flex-start;
  }

  .notify-channel-grid {
    grid-template-columns: 1fr;
  }

  .channel-qr-box { align-items: flex-start; }

  .settings-action-row {
    min-height: 0;
    padding: 12px;
  }

  .settings {
    display: flex;
    flex-direction: column;
  }

  .settings h4 {
    margin: 6px 2px 9px;
    font-size: var(--cpu-fs-l);
  }

  .settings :deep(.el-divider) {
    margin: 16px 0 10px;
  }

  .notify-channel-card,
  .switch-item,
  .settings-action-row {
    border-radius: var(--cpu-radius-m);
  }

  .notify-channel-card {
    background: var(--cpu-card);
    box-shadow: var(--cpu-shadow-sm);
  }

  .settings .el-button {
    width: 100%;
  }

  .notice-head {
    gap: 4px;
  }

  .notice-title {
    font-size: var(--cpu-fs-l);
  }

  .notice-actions {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 118px), 1fr));
    gap: 8px;
    width: 100%;
  }

  .notice-actions :deep(.el-button) {
    width: 100%;
    min-width: 0;
    margin-left: 0;
    padding-inline: 10px;
  }

  .notice-actions :deep(.el-button > span) {
    white-space: nowrap;
  }
}

/* Kept on the plain phone query: a bare :deep() cannot sit under the compact-layout :where(html) copy
   (the scope attribute would land on <html>). */
@media (max-width: 768px) {
  :deep(.notice-dialog) {
    width: 100% !important;
    max-width: 100% !important;
    margin-top: 4dvh;
  }

  :deep(.notice-dialog .el-dialog) {
    border-radius: var(--cpu-radius-l);
    overflow: hidden;
  }

  :deep(.notice-dialog .el-dialog__header) {
    padding: 16px 16px 8px;
    margin-right: 0;
  }

  :deep(.notice-dialog .el-dialog__body) {
    padding: 10px 16px 12px;
  }

  :deep(.notice-dialog .el-dialog__footer) {
    padding: 0 16px 16px;
  }
}

@media (max-width: 420px) {
  .notify-channel-toggle,
  .switch-item,
  .notify-channel-actions {
    align-items: flex-start;
    flex-direction: column;
  }

  .notify-channel-actions .el-button {
    width: 100%;
  }

  .channel-qr-box { flex-direction: column; }

  .settings-action-arrow {
    display: none;
  }
}

</style>
