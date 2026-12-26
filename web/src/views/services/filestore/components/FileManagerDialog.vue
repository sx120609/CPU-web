<template>
  <el-dialog
    v-model="fileManagerVisible"
    :fullscreen="isMobileLayout"
    width="760px"
    class="fs-files-dialog sj-theme"
    modal-class="cpu-overlay-above-native-bar"
    append-to-body
    :align-center="!isMobileLayout"
  >
    <template #header>
      <div class="fs-files-head">
        <b>文件管理</b>
        <span>{{ detail?.title }} · 共 {{ allFiles.length }} 个文件</span>
      </div>
    </template>

    <div class="fs-files-tools">
      <el-input v-model="fileQuery" :prefix-icon="Search" clearable aria-label="搜索文件名、姓名、编号" placeholder="文件名、姓名或编号" />
      <el-dropdown trigger="click" @command="onRepair">
        <el-button :loading="repairing" :icon="Tools" aria-label="修复文件名" title="修复文件名">修复文件名</el-button>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item command="local">修复乱码文件名</el-dropdown-item>
            <el-dropdown-item command="remote">修复云端文件名</el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </div>

    <div class="fs-files-list">
      <div v-if="!filteredFiles.length" class="fs-files-empty">
        <b>{{ allFiles.length ? "没有匹配文件" : "暂无文件" }}</b>
        <span>{{ allFiles.length ? "换个关键词再试。" : "提交者上传后会显示在这里。" }}</span>
      </div>
      <article v-for="item in filteredFiles" :key="item.file.id" class="fs-files-row">
        <FileBadge class="fs-file-badge" :name="item.file.storedName" :size="38" />
        <div class="fs-files-copy">
          <b :title="item.file.storedName">{{ item.file.storedName }}</b>
          <span>{{ item.owner }}<template v-if="item.identifier"> · {{ item.identifier }}</template> · <span class="fs-file-size">{{ formatBytes(item.file.size) }}</span></span>
        </div>
        <FileActions v-if="isMobileLayout" :file="item.file" />
        <div v-else class="fs-files-actions">
          <el-tooltip content="查看" placement="top" :disabled="!canHover">
            <el-button text :icon="View" aria-label="查看" @click="previewFile(item.file)" />
          </el-tooltip>
          <el-tooltip content="下载" placement="top" :disabled="!canHover">
            <el-button text :icon="Download" aria-label="下载" @click="downloadFile(item.file)" />
          </el-tooltip>
          <el-tooltip content="删除" placement="top" :disabled="!canHover">
            <el-button text type="danger" :icon="Delete" aria-label="删除" @click="deleteFile(item.file)" />
          </el-tooltip>
        </div>
      </article>
    </div>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { Delete, Download, Search, Tools, View } from "@element-plus/icons-vue";
import { formatBytes } from "@/views/services/fileCollectExport";
import { useWorkspaceCompact } from "@/utils/workspaceLayout";
import { useFormFactor } from "@/utils/formFactor";
import { useInjectedFilestoreWorkspace } from "../workspace";
import FileActions from "./FileActions.vue";
import FileBadge from "./FileBadge.vue";

const isMobileLayout = useWorkspaceCompact();
const formFactor = useFormFactor();
// Tap-only devices open tooltips on the emulated mouseenter and leave them hanging; the buttons carry aria-labels.
const canHover = computed(() => formFactor.value.canHover);
const {
  fileManagerVisible,
  fileQuery,
  detail,
  allFiles,
  filteredFiles,
  repairing,
  previewFile,
  downloadFile,
  deleteFile,
  repairFilenames,
  repairRemoteFilenames,
} = useInjectedFilestoreWorkspace();

function onRepair(command: "local" | "remote") {
  if (command === "remote") void repairRemoteFilenames();
  else void repairFilenames();
}
</script>

<style scoped lang="scss">
@use "../../../../styles/compact" as *;

.fs-files-head { display: flex; min-width: 0; flex-direction: column; gap: 2px; }
.fs-files-head b { font-size: var(--cpu-fs-l); font-weight: 700; }
.fs-files-head span { overflow: hidden; color: var(--cpu-text-secondary); font-size: var(--cpu-fs-xs); text-overflow: ellipsis; white-space: nowrap; }
.fs-files-tools { display: flex; gap: 8px; margin-bottom: 12px; }
.fs-files-tools .el-input { flex: 1; }
.fs-files-list {
  max-height: min(60vh, 560px);
  overflow-y: auto;
  border: 1px solid var(--cpu-border-soft);
  border-radius: var(--cpu-radius-l);
}
.fs-files-row { display: flex; align-items: center; gap: 11px; padding: 10px 8px 10px 12px; border-bottom: 1px solid var(--cpu-border-soft); }
.fs-files-row:last-child { border-bottom: 0; }
.fs-files-copy { display: flex; min-width: 0; flex: 1; flex-direction: column; gap: 2px; }
.fs-files-copy b { overflow: hidden; font-size: var(--cpu-fs-m); font-weight: 500; text-overflow: ellipsis; white-space: nowrap; }
.fs-files-copy span { overflow: hidden; color: var(--cpu-text-muted); font-size: var(--cpu-fs-xs); text-overflow: ellipsis; white-space: nowrap; }
.fs-files-actions { display: flex; flex: 0 0 auto; gap: 2px; }
.fs-files-actions .el-button { width: 34px; min-width: 34px; margin: 0; padding: 0; }
.fs-files-empty { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 36px 16px; color: var(--cpu-text-muted); font-size: var(--cpu-fs-xs); }
.fs-files-empty b { color: var(--cpu-text); font-size: var(--cpu-fs-m); }
:global(.fs-files-dialog.is-fullscreen .fs-files-list) { max-height: none; }
:global(.fs-files-dialog.is-fullscreen .el-dialog__body) { padding-bottom: calc(16px + env(safe-area-inset-bottom)); }

@include compact-layout {
  .fs-files-tools .el-button { min-width: 44px; min-height: 44px; padding-inline: 10px; }
  .fs-files-tools :deep(.el-input__inner) { font-size: 16px; }
  .fs-files-row { gap: 8px; padding: 8px; }
  .fs-files-copy b, .fs-files-copy > span { white-space: normal; overflow-wrap: anywhere; }
  .fs-files-copy b { word-break: keep-all; }
  .fs-files-copy .fs-file-size { white-space: nowrap; }
}
@media (max-width: 359px) {
  .fs-file-badge { display: none; }
}
@media (max-width: 480px) {
  .fs-files-tools .el-button :deep(> span) { display: none; }
}
</style>
