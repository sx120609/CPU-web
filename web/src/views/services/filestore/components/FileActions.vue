<template>
  <el-dropdown trigger="click" placement="bottom-end" @command="onFileAction">
    <el-button text :icon="MoreFilled" class="file-options" aria-label="文件操作" />
    <template #dropdown>
      <el-dropdown-menu>
        <el-dropdown-item command="preview" :icon="View">查看</el-dropdown-item>
        <el-dropdown-item command="download" :icon="Download">下载</el-dropdown-item>
        <el-dropdown-item command="delete" :icon="Delete" divided class="fs-danger-item">删除</el-dropdown-item>
      </el-dropdown-menu>
    </template>
  </el-dropdown>
</template>

<script setup lang="ts">
import { Delete, Download, MoreFilled, View } from "@element-plus/icons-vue";
import type { FilestoreFile } from "@/api/filestore";
import { useInjectedFilestoreWorkspace } from "../workspace";

const props = defineProps<{ file: FilestoreFile }>();
const { previewFile, downloadFile, deleteFile } = useInjectedFilestoreWorkspace();

function onFileAction(action: string) {
  if (action === "preview") void previewFile(props.file);
  else if (action === "download") void downloadFile(props.file);
  else if (action === "delete") void deleteFile(props.file);
}
</script>

<style scoped>
.file-options.el-button { width: 44px; height: 44px; margin: 0; padding: 0; }
:global(.fs-danger-item) { color: var(--cpu-danger) !important; }
</style>
