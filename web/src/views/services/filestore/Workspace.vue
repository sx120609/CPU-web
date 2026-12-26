<template>
  <WorkspaceShell
    class="fs-workspace"
    title="文件收集"
    :heading="isMobileLayout ? '文件收集' : detail?.title || '文件收集工作台'"
    back-to="/services/tools/file_collect"
    back-label="返回文件收集"
    :active="tasks.length && selectedTaskId ? String(selectedTaskId) : ''"
    :show-list="isMobileLayout && !selectedTaskId && !denied && !loadError"
  >
    <template #tools="{ close }">
      <button type="button" class="ws-new" :disabled="loading || denied || !!loadError" @click="close(); openEditor()">
        <SjIcon name="plus" />新建收集任务
      </button>
      <WorkspaceSearch v-if="tasks.length" v-model="taskQuery" label="搜索任务" />
    </template>
    <template #sidebar="{ close }">
      <h2 class="ws-group">收集任务<span>{{ filteredTasks.length }}</span></h2>
      <el-skeleton v-if="loading && !tasks.length" :rows="4" animated />
      <button
        v-for="task in filteredTasks"
        :key="task.id"
        class="ws-item fs-task"
        type="button"
        :title="task.title"
        :aria-current="selectedTaskId === task.id ? 'page' : undefined"
        @click="close(); openTask(task.id)"
      >
        <i class="fs-dot" :class="task.status" aria-hidden="true" />
        <span>
          <b>{{ task.title }}</b>
          <small>{{ statusText(task.status) }} · {{ task.deadline ? '截止 ' + formatDateOnly(task.deadline) : '无截止时间' }}</small>
          <small v-if="viewer?.isSuperAdmin && task.createdBy">{{ formatCreator(task.createdBy) }}</small>
        </span>
      </button>
      <p v-if="!loading && !filteredTasks.length && !denied && !loadError" class="ws-empty">
        {{ tasks.length ? "没有匹配的任务，换个关键词试试。" : "还没有收集任务。" }}
      </p>
    </template>
    <template v-if="isMobileLayout && selectedTaskId" #back>
      <button type="button" class="ws-icon" aria-label="返回全部任务" @click="backToList"><SjIcon name="back" /></button>
    </template>
    <template v-if="detail" #actions>
      <TaskActions v-if="!isMobileLayout" />
      <el-dropdown trigger="click" placement="bottom-end" @command="onMore">
        <button type="button" class="ws-icon" aria-label="更多操作" title="更多操作"><el-icon aria-hidden="true"><MoreFilled /></el-icon></button>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item v-if="isMobileLayout" command="csv" :icon="Document">导出 CSV</el-dropdown-item>
            <el-dropdown-item v-if="isMobileLayout" command="zip" :icon="Download" :disabled="zipDownloading">下载 ZIP</el-dropdown-item>
            <el-dropdown-item v-if="viewer?.isSuperAdmin" command="owner" :icon="User">绑定创建者</el-dropdown-item>
            <el-dropdown-item command="repair" :icon="Tools" :disabled="repairing">修复乱码文件名</el-dropdown-item>
            <el-dropdown-item command="repair-remote" :icon="Tools" :disabled="repairing">修复云端文件名</el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </template>

    <section v-if="denied" class="fs-state" role="alert">
      <SjIcon name="lock" />
      <h2>暂时不能进入工作台</h2>
      <p>当前账号没有文件收集管理权限。公开提交链接仍可正常访问。</p>
      <el-button type="primary" @click="router.push('/services/tools')">返回小工具</el-button>
    </section>
    <section v-else-if="loadError || detailError" class="fs-state" role="alert">
      <h2>{{ loadError || detailError }}</h2>
      <el-button type="primary" :loading="loading || detailLoading" @click="retry">重试</el-button>
    </section>
    <el-skeleton v-else-if="(loading || detailLoading) && !detail" :rows="7" animated />
    <section v-else-if="!detail" class="fs-state">
      <el-icon aria-hidden="true"><FolderAdd /></el-icon>
      <h2>{{ tasks.length ? "选择收集任务" : "创建第一个收集任务" }}</h2>
      <p>创建后即可分享链接。提交者无需登录，上传的文件会按规则自动命名。</p>
      <el-button type="primary" :icon="Plus" @click="openEditor()">新建收集任务</el-button>
    </section>

    <div v-else ref="detailPanel" class="fs-detail">
      <section class="fs-info" aria-label="任务概况">
        <h2 v-if="isMobileLayout">{{ detail.title }}</h2>
        <div class="fs-meta">
          <span class="fs-status"><i class="fs-dot" :class="detail.status" aria-hidden="true" />{{ statusText(detail.status) }}</span>
          <span><el-icon aria-hidden="true"><Clock /></el-icon>{{ detail.deadline ? '截止 ' + formatDateTime(detail.deadline) : '未设置截止时间' }}</span>
          <span v-if="viewer?.isSuperAdmin"><el-icon aria-hidden="true"><User /></el-icon>{{ formatCreator(detail.createdBy) }}</span>
        </div>
        <p v-if="detail.description">{{ detail.description }}</p>
      </section>
      <TaskActions v-if="isMobileLayout" />
      <TaskMetrics />
      <TaskShareLinks />

      <div class="fs-bar">
        <nav class="ws-switch" aria-label="任务详情">
          <button v-for="item in tabs" :key="item.key" type="button" :aria-pressed="tab === item.key" @click="tab = item.key">
            {{ item.label }}<span v-if="item.count" class="ws-badge">{{ item.count }}</span>
          </button>
        </nav>
        <div v-if="tab === 'records'" class="fs-tools">
          <WorkspaceSearch v-model="submissionQuery" label="搜索姓名、编号或文件名" />
          <template v-if="!isMobileLayout">
            <el-button :icon="Document" @click="exportCsv">导出 CSV</el-button>
            <el-button :icon="Download" :loading="zipDownloading" :disabled="zipDownloading" @click="downloadZip">下载 ZIP</el-button>
          </template>
        </div>
      </div>
      <template v-if="tab === 'records'">
        <section v-if="!filteredSubmissions.length" class="fs-empty" role="status">
          <b>{{ detail.submissions?.length ? "没有匹配的提交" : "还没有人提交" }}</b>
          <span>{{ detail.submissions?.length ? "换个关键词再试。" : "分享提交链接或二维码后，提交记录会显示在这里。" }}</span>
        </section>
        <div v-else-if="isMobileLayout || useCards" class="fs-cards">
          <SubmissionCard v-for="submission in filteredSubmissions" :key="submission.id" :submission="submission" />
        </div>
        <SubmissionTable v-else />
      </template>
      <TaskChecklist v-else-if="tab === 'check'" />
      <TaskRules v-else />
    </div>

    <TaskEditor />
    <FileManagerDialog />
    <QrDialog />
    <SubmissionEditDialog />
    <BusyDialog />
  </WorkspaceShell>
</template>

<script setup lang="ts">
import { computed, provide, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { Clock, Document, Download, FolderAdd, MoreFilled, Plus, Tools, User } from "@element-plus/icons-vue";
import WorkspaceShell from "@/components/workspace/WorkspaceShell.vue";
import WorkspaceSearch from "@/components/workspace/WorkspaceSearch.vue";
import SjIcon from "@/views/search/SjIcon.vue";
import { useWorkspaceCompact } from "@/utils/workspaceLayout";
import BusyDialog from "./components/BusyDialog.vue";
import FileManagerDialog from "./components/FileManagerDialog.vue";
import QrDialog from "./components/QrDialog.vue";
import SubmissionCard from "./components/SubmissionCard.vue";
import SubmissionEditDialog from "./components/SubmissionEditDialog.vue";
import SubmissionTable from "./components/SubmissionTable.vue";
import TaskActions from "./components/TaskActions.vue";
import TaskChecklist from "./components/TaskChecklist.vue";
import TaskEditor from "./components/TaskEditor.vue";
import TaskMetrics from "./components/TaskMetrics.vue";
import TaskRules from "./components/TaskRules.vue";
import TaskShareLinks from "./components/TaskShareLinks.vue";
import { formatCreator, formatDateOnly, formatDateTime, statusText } from "./shared";
import { filestoreWorkspaceKey, useFilestoreWorkspace } from "./workspace";

const router = useRouter();
const route = useRoute();
const isMobileLayout = useWorkspaceCompact();
const workspace = useFilestoreWorkspace({ autoSelectFirst: computed(() => !isMobileLayout.value) });
provide(filestoreWorkspaceKey, workspace);
const {
  loading, denied, loadError, detailLoading, detailError, repairing, zipDownloading, viewer,
  tasks, detail, selectedTaskId, taskQuery, submissionQuery, filteredTasks, filteredSubmissions,
  load, openTask, clearTaskQuery, openEditor, exportCsv, downloadZip,
  repairFilenames, repairRemoteFilenames, bindTaskOwner,
} = workspace;

// 侧栏、分屏和浏览器缩放都会改变记录区宽度。窄内容区改用卡片，保留每条记录的全部字段。
const detailPanel = ref<HTMLElement>();
const useCards = ref(false);
watch(detailPanel, (panel, _, onCleanup) => {
  if (!panel) return;
  const sync = () => { useCards.value = panel.clientWidth < 850; };
  sync();
  if (typeof ResizeObserver === "undefined") return;
  const observer = new ResizeObserver(sync);
  observer.observe(panel);
  onCleanup(() => observer.disconnect());
});

const tab = ref<"records" | "check" | "rules">("records");
const tabs = computed(() => [
  { key: "records" as const, label: "提交记录", count: detail.value?.submissions?.length || 0 },
  { key: "check" as const, label: "名单核对", count: detail.value?.stats?.missing?.length || 0 },
  { key: "rules" as const, label: "任务规则", count: 0 },
]);

watch(selectedTaskId, () => { tab.value = "records"; });

function retry() {
  if (detailError.value && selectedTaskId.value) openTask(selectedTaskId.value);
  else void load();
}

function backToList() {
  const back = (window.history.state as { back?: string | null } | null)?.back;
  if (back && back.split("?")[0] === route.path && !router.resolve(back).query.task) router.back();
  else clearTaskQuery();
}

function onMore(command: "csv" | "zip" | "owner" | "repair" | "repair-remote") {
  if (command === "csv") void exportCsv();
  else if (command === "zip") void downloadZip();
  else if (command === "owner") void bindTaskOwner();
  else if (command === "repair") void repairFilenames();
  else void repairRemoteFilenames();
}
</script>

<style scoped>
.fs-workspace { --ws-width: 1228px; }
.ws .fs-task { align-items: flex-start; }
.fs-task .fs-dot { margin-top: 7px; }
.fs-task b, .fs-task small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fs-task b { font-weight: 500; }
.fs-task small { font-size: 12px; color: var(--cpu-text-secondary); font-weight: 400; }
.fs-dot { flex: none; width: 7px; height: 7px; border-radius: 50%; background: var(--cpu-primary); }
.fs-dot.closed { background: var(--cpu-text-muted); }
.fs-state, .fs-empty { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 48px 8px; text-align: center; }
.fs-state { padding-top: 15vh; }
.fs-state > :is(svg, .el-icon) { color: var(--cpu-primary); font-size: 32px; }
.fs-state h2 { margin: 0; font-size: 20px; font-weight: 500; }
.fs-state p, .fs-empty span { margin: 0 0 12px; color: var(--cpu-text-secondary); font-size: 13px; }
.fs-detail { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
.fs-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr)); gap: 12px; align-items: start; }
.fs-info { overflow-wrap: anywhere; }
.fs-info h2 { margin: 0 0 6px; font-size: 18px; line-height: 1.4; font-weight: 600; }
.fs-meta, .fs-meta span { display: flex; align-items: center; gap: 6px; }
.fs-meta { flex-wrap: wrap; gap: 6px 18px; color: var(--cpu-text-secondary); font-size: 13px; }
.fs-status { color: var(--cpu-text); font-weight: 500; }
.fs-info p { margin: 6px 0 0; white-space: pre-line; }
.fs-bar { display: flex; align-items: center; flex-wrap: wrap; justify-content: space-between; gap: 10px; padding-top: 6px; }
.fs-bar .ws-switch button { padding-inline: 12px; }
.fs-tools { display: flex; align-items: center; min-width: 0; gap: 8px; }
.fs-tools .ws-search { width: 228px; }
.fs-tools .el-button { margin: 0; }
.fs-detail > :is(.fs-rules, .fs-d-table-wrap) { background: var(--cpu-card); border: 1px solid var(--cpu-border-soft); border-radius: 14px; }
.fs-detail > .fs-rules { padding: 10px 16px; }
@media (max-width: 1140px) {
  .fs-tools { flex: 1 1 100%; }
  .fs-tools .ws-search { flex: 1; width: auto; }
}
@media (max-width: 768px) {
  .fs-detail { gap: 12px; }
  .fs-bar .ws-switch { flex: 1; }
  .fs-bar .ws-switch button { padding-inline: 4px; }
  .fs-meta { gap: 4px 12px; font-size: 12px; }
}
@media (max-width: 359px) {
  .fs-bar .ws-switch button { gap: 2px; font-size: 12px; }
}
</style>
