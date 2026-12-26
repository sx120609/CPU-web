<template>
  <WorkspaceShell
    title="小工具提醒规则"
    back-to="/messages?tab=settings"
    back-label="返回通知设置"
    :active="selected ? itemKey(selected) : ''"
    class="tool-reminder-page"
  >
    <template v-if="items.length" #tools>
      <WorkspaceSearch v-model="query" label="搜索提醒任务" />
    </template>
    <template #sidebar="{ close }">
      <h2 class="ws-group">提醒任务<span>{{ filteredItems.length }}</span></h2>
      <button
        v-for="item in filteredItems"
        :key="itemKey(item)"
        type="button"
        class="ws-item reminder-choice"
        :aria-current="item === selected ? 'page' : undefined"
        @click="close(); selectedKey = itemKey(item)"
      >
        <AppIcon :name="item.toolCode === 'file_collect' ? 'folder' : 'document'" />
        <span>{{ item.title }}<small>{{ item.toolName }} · {{ drafts[itemKey(item)].enabled ? '开启' : '关闭' }}</small></span>
      </button>
      <p v-if="!filteredItems.length && query" class="ws-empty">没有匹配的提醒任务</p>
    </template>
    <template #footer>
      <router-link class="ws-item" to="/services/tools/manage"><AppIcon name="tools" />小工具管理</router-link>
    </template>

    <section class="reminder-panel" v-loading="loading">
      <el-alert
        v-if="pageError"
        type="error"
        :closable="false"
        show-icon
        class="panel-alert"
        :title="pageError"
      >
        <template #default>
          <el-button size="small" :loading="loading" @click="loadPage">重试</el-button>
        </template>
      </el-alert>

      <template v-else>
        <div class="binding-strip">
          <div>
            <b>{{ bindingTitle }}</b>
            <span>{{ bindingHint }}</span>
          </div>
          <el-button v-if="!hasActiveChannel" type="primary" plain @click="router.push('/messages?tab=settings')">去绑定</el-button>
        </div>

        <el-empty v-if="!loading && !items.length" description="暂无可设置提醒的小工具">
          <el-button type="primary" @click="router.push('/services/tools/manage')">去发起小工具</el-button>
        </el-empty>

        <article v-else-if="selected" :key="itemKey(selected)" class="reminder-item">
          <div class="item-head">
            <div class="item-title">
              <span class="tool-badge">{{ selected.toolName }}</span>
              <h3>{{ selected.title }}</h3>
              <div class="item-meta">
                <span>{{ statusText(selected.status) }}</span>
                <span>{{ selected.metricLabel }}</span>
                <span>{{ selected.eventLabel }}</span>
              </div>
            </div>
            <el-switch
              v-model="drafts[itemKey(selected)].enabled"
              :aria-label="selected.title + '提醒'"
              inline-prompt
              active-text="开"
              inactive-text="关"
            />
          </div>

          <div class="setting-grid">
            <label class="setting-block">
              <span>提醒事件</span>
              <el-checkbox-group v-model="drafts[itemKey(selected)].events">
                <el-checkbox
                  v-for="event in selected.eventOptions"
                  :key="event.value"
                  :value="event.value"
                >
                  {{ event.label }}
                </el-checkbox>
              </el-checkbox-group>
            </label>

            <label class="setting-block">
              <span>触发时机</span>
              <el-radio-group v-model="drafts[itemKey(selected)].timing" class="timing-group">
                <el-radio-button value="instant">立即</el-radio-button>
                <el-radio-button value="after">指定时间后</el-radio-button>
                <el-radio-button value="deadline">截止前</el-radio-button>
              </el-radio-group>
            </label>

            <label v-if="drafts[itemKey(selected)].timing === 'after'" class="setting-block">
              <span>开始提醒时间</span>
              <el-date-picker
                v-model="drafts[itemKey(selected)].afterAt"
                type="datetime"
                placeholder="选择时间"
                style="width: 100%"
              />
            </label>

            <template v-if="drafts[itemKey(selected)].timing === 'deadline'">
              <label class="setting-block">
                <span>截止时间</span>
                <el-date-picker
                  v-model="drafts[itemKey(selected)].deadlineAt"
                  type="datetime"
                  placeholder="选择截止时间"
                  style="width: 100%"
                />
              </label>
              <label class="setting-block">
                <span>提前小时数</span>
                <el-input-number
                  v-model="drafts[itemKey(selected)].beforeDeadlineHours"
                  :min="1"
                  :max="720"
                  :step="1"
                  controls-position="right"
                  style="width: 160px"
                />
              </label>
            </template>
          </div>

          <div class="item-actions cpu-button-row">
            <el-button text @click="router.push(selected.manageLink)">
              <el-icon><Setting /></el-icon>
              管理
            </el-button>
            <el-button text @click="router.push(selected.link)">
              <el-icon><Link /></el-icon>
              打开
            </el-button>
            <el-button
              type="primary"
              :loading="savingKey === itemKey(selected)"
              :disabled="savingKey !== ''"
              @click="saveItem(selected)"
            >
              保存
            </el-button>
          </div>
        </article>
      </template>
    </section>
  </WorkspaceShell>
</template>

<script setup lang="ts">
import WorkspaceShell from "@/components/workspace/WorkspaceShell.vue";
import WorkspaceSearch from "@/components/workspace/WorkspaceSearch.vue";
import AppIcon from "@/components/common/AppIcon.vue";
import { computed, onMounted, reactive, ref } from "vue";
import { useRouter } from "vue-router";
import { ElMessage } from "element-plus";
import { Link, Setting } from "@element-plus/icons-vue";
import {
  toolsApi,
  type ToolReminderItem,
  type ToolReminderPage,
  type ToolReminderTiming,
} from "@/api/tools";

type ReminderDraft = {
  enabled: boolean;
  events: string[];
  timing: ToolReminderTiming;
  afterAt: Date | null;
  deadlineAt: Date | null;
  beforeDeadlineHours: number;
};

const router = useRouter();
const loading = ref(false);
const savingKey = ref("");
const pageError = ref("");
const page = ref<ToolReminderPage | null>(null);
const drafts = reactive<Record<string, ReminderDraft>>({});

const items = computed(() => page.value?.items ?? []);
const query = ref("");
const selectedKey = ref("");
const selected = computed(() => items.value.find((item) => itemKey(item) === selectedKey.value) ?? items.value[0]);
const filteredItems = computed(() => {
  const keyword = query.value.trim().toLowerCase();
  return keyword ? items.value.filter((item) => (item.title + item.toolName).toLowerCase().includes(keyword)) : items.value;
});
const hasActiveWechat = computed(() => Boolean(page.value?.wechatBinding?.enabled && page.value?.wechatBinding?.subscribed));
const hasActiveChannel = computed(() => hasActiveWechat.value);
const bindingTitle = computed(() => hasActiveWechat.value ? "提醒渠道：站内消息、微信服务号" : "提醒渠道：站内消息");
const bindingHint = computed(() => {
  return hasActiveChannel.value
    ? "符合策略的新消息会进站内消息，并通过微信服务号提醒你。"
    : "符合策略的新消息会进站内消息；绑定微信服务号后同时发到微信。";
});

onMounted(loadPage);

async function loadPage() {
  loading.value = true;
  pageError.value = "";
  try {
    const next = await toolsApi.toolReminders({ suppressErrorMessage: true });
    page.value = next;
    next.items.forEach(syncDraft);
  } catch (error) {
    page.value = null;
    pageError.value = requestMessage(error) || "小工具提醒加载失败，请稍后重试";
  } finally {
    loading.value = false;
  }
}

function syncDraft(item: ToolReminderItem) {
  drafts[itemKey(item)] = {
    enabled: item.enabled,
    events: [...(item.config?.events?.length ? item.config.events : item.eventOptions.map((event) => event.value))],
    timing: item.config?.timing ?? "instant",
    afterAt: toDate(item.config?.afterAt),
    deadlineAt: toDate(item.config?.deadlineAt || item.deadlineAt),
    beforeDeadlineHours: item.config?.beforeDeadlineHours ?? 24,
  };
}

async function saveItem(item: ToolReminderItem) {
  const key = itemKey(item);
  const draft = drafts[key];
  if (!draft || savingKey.value) return;
  savingKey.value = key;
  try {
    const updated = await toolsApi.updateToolReminder(item.targetType, item.targetId, {
      enabled: draft.enabled,
      events: draft.events,
      timing: draft.timing,
      afterAt: toIso(draft.afterAt),
      deadlineAt: toIso(draft.deadlineAt),
      beforeDeadlineHours: draft.beforeDeadlineHours,
    });
    const index = items.value.findIndex((current) => itemKey(current) === key);
    if (page.value && index >= 0) page.value.items.splice(index, 1, updated);
    // 其他任务可能还有未保存的改动。
    syncDraft(updated);
    ElMessage.success(updated.enabled ? "提醒设置已保存" : "已关闭该提醒");
  } finally {
    savingKey.value = "";
  }
}

function itemKey(item: ToolReminderItem) {
  return `${item.targetType}:${item.targetId}`;
}

function statusText(status: string) {
  if (status === "open") return "开放中";
  if (status === "draft") return "草稿";
  if (status === "closed") return "已关闭";
  return status || "未知状态";
}

function toDate(value?: string | null) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

function toIso(value: Date | null) {
  return value && Number.isFinite(value.getTime()) ? value.toISOString() : null;
}

function requestMessage(error: unknown) {
  return (error as { response?: { data?: { message?: string } }; message?: string }).response?.data?.message
    || (error as { message?: string }).message
    || "";
}
</script>

<style scoped>
.tool-reminder-page { --ws-width: 928px; }
.reminder-panel { min-height: 280px; }
.reminder-choice span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.reminder-choice small { display: block; font-size: 12px; color: var(--cpu-text-secondary); font-weight: 400; }

.panel-alert {
  margin-bottom: 14px;
}

.binding-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
  border-radius: var(--cpu-radius-m);
  background: var(--sj-fill);
  color: var(--cpu-text);
  margin-bottom: 16px;
}

.binding-strip div {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.binding-strip span {
  font-size: var(--cpu-fs-s);
  color: var(--cpu-text-secondary);
}

.reminder-item {
  border: 1px solid var(--cpu-border-soft);
  border-radius: var(--cpu-radius-m);
  padding: 16px;
  background: var(--cpu-card);
}

.item-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
}

.item-title {
  overflow-wrap: anywhere;
  min-width: 0;
}

.tool-badge {
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 8px;
  border-radius: var(--cpu-radius-s);
  background: var(--sj-fill);
  color: var(--cpu-text-secondary);
  font-size: var(--cpu-fs-xs);
  font-weight: 700;
}

.item-title h3 {
  margin: 8px 0 6px;
  font-size: var(--cpu-fs-l);
  line-height: 1.35;
  color: var(--cpu-text);
}

.item-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  color: var(--cpu-text-secondary);
  font-size: var(--cpu-fs-s);
}

.setting-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  margin-top: 16px;
}

.setting-block {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.setting-block > span {
  color: var(--cpu-text-secondary);
  font-size: var(--cpu-fs-s);
  font-weight: 700;
}

.timing-group {
  display: flex;
  flex-wrap: wrap;
}

.item-actions {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 8px;
  margin-top: 16px;
}

@media (max-width: 720px) {
  .binding-strip {
    align-items: stretch;
    flex-direction: column;
  }

  .setting-grid {
    grid-template-columns: 1fr;
  }

  .item-actions {
    justify-content: stretch;
  }

  .item-actions .el-button {
    flex: 1;
  }
}
</style>
