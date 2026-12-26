<template>
  <div v-if="loading && !user" class="user-page">
    <div class="cpu-card state-card">正在加载用户资料...</div>
  </div>

  <div v-else-if="error && !user" class="user-page">
    <div class="cpu-card state-card">
      <el-empty :description="error">
        <el-button type="primary" :loading="loading" @click="load">重试</el-button>
      </el-empty>
    </div>
  </div>

  <div class="user-page" v-else-if="user">
    <button data-cpu-button="text" type="button" class="back-btn" @click="goBack">
      <el-icon><ArrowLeft /></el-icon>
      返回上一页
    </button>

    <div class="cpu-card profile-card" :class="[profileThemeClass, profileFrameClass]">
      <UserAvatar :size="64" class="avatar" :src="user.avatar" :name="user.nickname" :seed="user.id" :profile-frame="user.profileFrame" alt="用户头像" />
      <div>
        <h2 class="name">
          <el-tag v-if="user.vipActive" class="vip-tag" type="warning" effect="dark">VIP</el-tag>
          <DisplayNickname :name="user.nickname" />
          <UserVerificationBadge :verification="user.verification" />
          <el-tag v-if="user.role === 'admin'" size="small" type="danger">管理员</el-tag>
          <el-tag v-else-if="user.role === 'mod'" size="small" type="warning">论坛管理员</el-tag>
          <el-tag v-else-if="user.role === 'bot'" size="small" type="warning">系统账号</el-tag>
          <el-tag v-if="user.reputationLevel" size="small" type="warning" effect="plain">
            Lv.{{ user.reputationLevel.level }} {{ user.reputationLevel.name }}
          </el-tag>
        </h2>
        <p v-if="userRemark" class="user-remark"><span>我的备注</span><b>{{ userRemark }}</b></p>
        <p v-if="user.verification" class="verification-copy"><b>拾间认证</b>{{ user.verification.label }}</p>
        <p class="bio">{{ user.bio || "这个人还没写简介" }}</p>
        <div class="meta">
          <span v-if="user.college">{{ user.college }}</span>
          <span v-if="user.enrollYear">{{ user.enrollYear }} 级</span>
          <span>发帖 {{ user.postCount }}</span>
          <span>回复 {{ user.replyCount }}</span>
          <span>声望 {{ user.reputation }}</span>
          <span v-if="!hidesNativeCommerce() && user.sponsorAmount > 0" class="sponsor-badge">已赞助 ¥{{ formatMoney(user.sponsorAmount) }}</span>
        </div>
        <div v-if="user.id !== auth.user?.id && user.role !== 'bot'" class="profile-actions cpu-button-row">
          <el-button type="primary" plain @click="startDirectMessage">
            <el-icon><Message /></el-icon>
            站内私聊
          </el-button>
          <el-button v-if="auth.isLoggedIn" plain @click="reportOpen = true">举报用户</el-button>
          <el-button v-if="auth.isLoggedIn" type="danger" plain @click="blockProfile">屏蔽用户</el-button>
          <el-button plain @click="editUserRemark">{{ userRemark ? "修改备注" : "添加备注" }}</el-button>
        </div>
        <div v-if="auth.isMod" class="staff-panel">
          <UserModerationActions :user="user" display="inline" plain @updated="applyModerationUpdate" />
          <span v-if="user.status === 'muted'" class="staff-note">
            {{ user.mutedUntil ? `禁言至 ${fmtDate(user.mutedUntil)}` : "当前为禁言状态" }}
          </span>
        </div>
      </div>
    </div>

    <div class="cpu-card">
      <h3 class="cpu-section-title">TA 发布的帖子（{{ topics.length }}）</h3>
      <el-empty v-if="!topics.length" description="还没有发过帖子" />
      <div
        v-for="t in topics"
        :key="t.id"
        class="topic-line"
        role="button"
        tabindex="0"
        @click="openTopic(t.id)"
        @keydown.enter.prevent="openTopic(t.id)"
        @keydown.space.prevent="openTopic(t.id)"
      >
        <span class="tag" :style="{ '--board': t.board?.color || 'var(--cpu-primary)' }">{{ t.board?.name }}</span>
        <span v-if="t.isAnonymous" class="anon-tag">匿名</span>
        <span class="title">{{ t.title }}</span>
        <span class="meta">{{ fmtRelative(t.createdAt) }}</span>
      </div>
    </div>
  </div>
  <ContentReportDialog v-if="user" v-model="reportOpen" target-type="user" :target-id="user.id" :target-label="user.nickname" />
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { ArrowLeft, Message } from "@element-plus/icons-vue";
import UserAvatar from "@/components/common/UserAvatar.vue";
import DisplayNickname from "@/components/common/DisplayNickname.vue";
import UserVerificationBadge from "@/components/common/UserVerificationBadge.vue";
import UserModerationActions from "@/components/common/UserModerationActions.vue";
import { request } from "@/api/request";
import { directMessageApi, type DirectMessageRemarks } from "@/api/directMessage";
import { useAuthStore } from "@/stores/auth";
import { fmtDate, fmtRelative } from "@/utils/format";
import ContentReportDialog from "@/components/forum/ContentReportDialog.vue";
import { blockUser } from "@/utils/userBlock";
import { hidesNativeCommerce } from "@/utils/clientInfo";
import { promptDirectMessageRemark } from "@/utils/directMessageRemark";

const reportOpen = ref(false);
async function blockProfile() { if (await blockUser("user", user.value.id)) { topics.value = []; await router.replace("/profile/privacy"); } }
const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const user = ref<any>(null);
const topics = ref<any[]>([]);
const loading = ref(false);
const error = ref("");
const userRemark = ref("");
let loadSeq = 0;
const profileThemeClass = computed(() => user.value?.profileTheme ? `profile-theme-${user.value.profileTheme}` : "");
const profileFrameClass = computed(() => user.value?.profileFrame ? `profile-frame-${user.value.profileFrame}` : "");

watch(() => route.params.id, () => {
  void load();
}, { immediate: true });

async function load() {
  const seq = ++loadSeq;
  const id = Number(route.params.id);
  if (!Number.isFinite(id) || id <= 0) {
    user.value = null;
    topics.value = [];
    error.value = "用户不存在或已被删除";
    return;
  }
  loading.value = true;
  error.value = "";
  user.value = null;
  topics.value = [];
  userRemark.value = "";
  try {
    const [nextUser, nextTopics, nextRemarks] = await Promise.all([
      request.get<any>(`/user/${id}`, undefined, { suppressErrorMessage: true }),
      request.get<any[]>(`/user/${id}/topics`, undefined, { suppressErrorMessage: true }),
      auth.isLoggedIn && id !== auth.user?.id
        ? directMessageApi.remarks([id], { cacheTtlMs: 0, suppressErrorMessage: true }).catch((): DirectMessageRemarks => ({ remarks: {} }))
        : Promise.resolve<DirectMessageRemarks>({ remarks: {} }),
    ]);
    if (seq !== loadSeq) return;
    user.value = nextUser;
    topics.value = nextTopics;
    userRemark.value = nextRemarks.remarks[String(id)] || "";
  } catch (loadError) {
    if (seq !== loadSeq) return;
    user.value = null;
    topics.value = [];
    error.value = normalizeUserLoadError(loadError);
  } finally {
    if (seq === loadSeq) loading.value = false;
  }
}

function applyModerationUpdate(patch: Record<string, unknown>) {
  if (!user.value) return;
  Object.assign(user.value, patch);
}

function formatMoney(value: number | string) {
  const n = Number(value);
  return Number.isFinite(n) ? n.toFixed(2) : "0.00";
}

function goBack() {
  if (window.history.length > 1) {
    router.back();
    return;
  }
  router.push("/forum");
}

function openTopic(id: number) {
  router.push(`/forum/topic/${id}`);
}

function startDirectMessage() {
  if (!user.value) return;
  if (!auth.isLoggedIn) {
    router.push({ name: "login", query: { redirect: route.fullPath } });
    return;
  }
  router.push({ path: "/messages", query: { tab: "private", user: String(user.value.id) } });
}

async function editUserRemark() {
  if (!user.value) return;
  if (!auth.isLoggedIn) {
    router.push({ name: "login", query: { redirect: route.fullPath } });
    return;
  }
  const result = await promptDirectMessageRemark({
    userId: user.value.id,
    nickname: user.value.nickname,
    currentRemark: userRemark.value,
  });
  if (result.changed) userRemark.value = result.remark || "";
}

function normalizeUserLoadError(loadError: unknown) {
  const status = (loadError as { response?: { status?: number; data?: { message?: string } } })?.response?.status;
  if (status === 404) return "用户不存在或已被删除";
  if (status && status < 500) {
    return (loadError as { response?: { data?: { message?: string } } })?.response?.data?.message || "用户资料加载失败";
  }
  return "用户资料加载失败，请稍后再试";
}
</script>

<style scoped>
.user-page { display: flex; flex-direction: column; gap: 16px; }
.state-card {
  min-height: 220px;
  display: grid;
  place-items: center;
  color: var(--cpu-text-muted);
}
.back-btn {
  width: fit-content;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--cpu-primary);
  font-size: var(--cpu-fs-m);
  font-weight: 500;
  cursor: pointer;
}
.cpu-card { background: var(--cpu-card); border-radius: var(--cpu-radius-l); padding: 20px 24px; }
.profile-card { display: flex; align-items: flex-start; gap: 16px; }
.profile-card.profile-theme-mint { background: linear-gradient(135deg, #ecfdf5, #ffffff); }
.profile-card.profile-theme-sunset { background: linear-gradient(135deg, #fff7ed, #ffffff); }
.profile-card.profile-theme-ocean { background: linear-gradient(135deg, #eff6ff, #ffffff); }
.profile-card.profile-theme-lavender { background: linear-gradient(135deg, #f5f3ff, #ffffff); }
:global(html[data-theme="dark"] .profile-card.profile-theme-mint) { background: linear-gradient(135deg, rgba(16, 185, 129, .18), var(--cpu-card) 72%); }
:global(html[data-theme="dark"] .profile-card.profile-theme-sunset) { background: linear-gradient(135deg, rgba(249, 115, 22, .16), var(--cpu-card) 72%); }
:global(html[data-theme="dark"] .profile-card.profile-theme-ocean) { background: linear-gradient(135deg, rgba(59, 130, 246, .18), var(--cpu-card) 72%); }
:global(html[data-theme="dark"] .profile-card.profile-theme-lavender) { background: linear-gradient(135deg, rgba(139, 92, 246, .18), var(--cpu-card) 72%); }
.profile-card.profile-frame-gold { border: 2px solid #f5c451; }
.profile-card.profile-frame-neon { border: 2px solid #8b5cf6; box-shadow: 0 0 18px rgba(139, 92, 246, .24); }
.profile-card.profile-frame-campus { border: 2px solid var(--cpu-primary); }
.avatar { font-size: var(--cpu-fs-xl); font-weight: 500; flex-shrink: 0; }
.name { min-width: 0; margin: 0; font-size: var(--cpu-fs-xl); display: flex; align-items: center; gap: 8px; }
.name :deep(.display-nickname) { min-width: 0; overflow-wrap: anywhere; }
.vip-tag { letter-spacing: .08em; font-weight: 700; }
.verification-copy { display: flex; align-items: center; gap: 7px; margin: 5px 0 8px; color: var(--cpu-hue-blue-ink); font-size: var(--cpu-fs-xs); }
.verification-copy b { padding: 2px 6px; border-radius: var(--cpu-radius-pill); background: color-mix(in srgb, #1d9bf0 10%, var(--cpu-card)); font-size: var(--cpu-fs-xs); }
.user-remark { display: flex; align-items: center; gap: 7px; margin: 6px 0; color: var(--cpu-text-secondary); font-size: var(--cpu-fs-xs); }
.user-remark span { padding: 2px 6px; border-radius: var(--cpu-radius-pill); background: var(--cpu-primary-soft); color: var(--cpu-primary); font-size: var(--cpu-fs-xs); }
.user-remark b { color: var(--cpu-text); font-size: var(--cpu-fs-s); }
.bio { font-size: var(--cpu-fs-s); color: var(--cpu-text-secondary); margin: 0 0 8px; }
.meta { display: flex; gap: 12px; font-size: var(--cpu-fs-xs); color: var(--cpu-text-secondary); flex-wrap: wrap; }
.profile-actions { margin-top: 12px; }
.staff-panel { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin-top: 12px; }
.staff-note { font-size: var(--cpu-fs-xs); color: var(--cpu-text-secondary); }
.sponsor-badge { color: var(--cpu-accent); font-weight: 700; }

.topic-line {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 4px;
  border-bottom: 1px dashed var(--cpu-border-soft);
  cursor: pointer;
  border-radius: var(--cpu-radius-s);
  min-width: 0;
  overflow: hidden;
  background: transparent;
  transition: background-color .16s ease;
}
.topic-line:last-child { border-bottom: none; }
.topic-line:focus-visible {
  outline: 2px solid var(--cpu-primary);
  outline-offset: 2px;
}
.tag { background: color-mix(in srgb, var(--board) 12%, var(--cpu-card)); color: color-mix(in srgb, var(--board) 28%, var(--cpu-text)); font-size: var(--cpu-fs-xs); padding: 2px 6px; border-radius: var(--cpu-radius-s); flex-shrink: 0; }
.anon-tag { color: var(--cpu-text-secondary); font-size: var(--cpu-fs-xs); font-weight: 500; }
.title { font-size: var(--cpu-fs-m); flex: 1; min-width: 0; overflow-wrap: anywhere; }
.topic-line .meta { font-size: var(--cpu-fs-xs); color: var(--cpu-text-muted); flex-shrink: 0; }
.cpu-section-title { font-size: var(--cpu-fs-l); font-weight: 500; margin: 0 0 12px; }

@media (hover: hover) and (pointer: fine) {
  .topic-line:hover { background: var(--cpu-surface-soft); }
}

.topic-line:active { background: var(--cpu-surface-soft); }

@media (max-width: 640px) {
  .cpu-card {
    border-radius: var(--cpu-radius-m);
    padding: 14px;
  }

  .profile-card {
    gap: 12px;
  }

  .name {
    font-size: var(--cpu-fs-xl);
    flex-wrap: wrap;
  }

  .staff-panel {
    align-items: flex-start;
    flex-direction: column;
  }

  .topic-line {
    align-items: flex-start;
    flex-wrap: wrap;
    gap: 8px;
    padding: 12px 2px;
  }

  .title {
    flex-basis: 100%;
    order: 3;
    white-space: normal;
    line-height: 1.45;
  }

  .topic-line .meta {
    margin-left: auto;
  }
}
</style>
