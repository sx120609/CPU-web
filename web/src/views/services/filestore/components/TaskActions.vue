<template>
  <div v-if="detail" class="fs-actions" role="group" aria-label="任务操作">
    <button class="ws-icon" type="button" aria-label="编辑任务" title="编辑任务" @click="openEditor(detail)">
      <SjIcon name="edit" /><span>编辑任务</span>
    </button>
    <button class="ws-icon" type="button" aria-label="二维码" title="二维码" @click="qrVisible = true">
      <el-icon aria-hidden="true"><Grid /></el-icon><span>二维码</span>
    </button>
    <button class="ws-icon" type="button" aria-label="文件管理" title="文件管理" @click="openFileManager">
      <el-icon aria-hidden="true"><FolderOpened /></el-icon><span>文件管理</span>
    </button>
  </div>
</template>

<script setup lang="ts">
import { FolderOpened, Grid } from "@element-plus/icons-vue";
import SjIcon from "@/views/search/SjIcon.vue";
import { useInjectedFilestoreWorkspace } from "../workspace";

const { detail, qrVisible, openEditor, openFileManager } = useInjectedFilestoreWorkspace();
</script>

<style scoped>
.fs-actions { display: flex; gap: 6px; }
.fs-actions .ws-icon { display: flex; width: auto; padding: 0 10px; gap: 6px; align-items: center; font-size: 16px; }
.fs-actions span { font-size: 13px; white-space: nowrap; }
.fs-detail .fs-actions .ws-icon {
  flex: 1;
  height: 44px;
  padding: 0 4px;
  justify-content: center;
  background: var(--sj-fill);
  color: var(--cpu-text);
}
@media (max-width: 359px) {
  .fs-actions .ws-icon { gap: 4px; }
  .fs-actions span { font-size: 12px; }
}
</style>
