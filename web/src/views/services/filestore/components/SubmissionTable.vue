<template>
  <div v-if="detail" class="fs-d-table-wrap" role="region" aria-label="提交记录" tabindex="0">
    <table class="fs-d-table">
      <thead>
        <tr>
          <th>提交人</th>
          <th v-for="field in identityColumns" :key="field.key">{{ field.label }}</th>
          <th v-for="field in detail.surveyFields || []" :key="field.id">{{ field.label }}</th>
          <th>文件</th>
          <th>提交时间</th>
          <th><span class="fs-sr">操作</span></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="submission in filteredSubmissions" :key="submission.id">
          <td>
            <div class="fs-d-person">
              <span class="fs-d-avatar" aria-hidden="true">{{ submissionOwner(detail, submission).slice(0, 1) }}</span>
              <div>
                <b>{{ submissionOwner(detail, submission) }}</b>
                <small>IP {{ submission.ip || "-" }}</small>
              </div>
            </div>
          </td>
          <td v-for="field in identityColumns" :key="field.key" class="fs-d-mono">{{ submission.data[field.key] || "" }}</td>
          <td v-for="field in detail.surveyFields || []" :key="field.id">{{ formatSurveyAnswer(submission.answers?.[field.id]) }}</td>
          <td class="fs-d-files">
            <div v-for="file in submission.files" :key="file.id" class="fs-d-file">
              <FileBadge :name="file.storedName" :size="30" />
              <div class="fs-d-file-copy">
                <b :title="file.storedName">{{ file.storedName }}</b>
                <small :title="file.originalName">{{ file.originalName }} · {{ formatBytes(file.size) }}</small>
              </div>
              <div class="fs-d-file-actions">
                <el-tooltip content="查看" placement="top" :disabled="!canHover"><el-button text :icon="View" aria-label="查看" @click="previewFile(file)" /></el-tooltip>
                <el-tooltip content="下载" placement="top" :disabled="!canHover"><el-button text :icon="Download" aria-label="下载" @click="downloadFile(file)" /></el-tooltip>
                <el-tooltip content="删除文件" placement="top" :disabled="!canHover"><el-button text type="danger" :icon="Delete" aria-label="删除文件" @click="deleteFile(file)" /></el-tooltip>
              </div>
            </div>
          </td>
          <td class="fs-d-time">{{ formatDateTime(submission.createdAt) }}</td>
          <td class="fs-d-row-actions">
            <el-tooltip content="修改提交" placement="top" :disabled="!canHover">
              <el-button text :icon="EditPen" aria-label="修改提交" @click="openSubmissionEditor(submission)" />
            </el-tooltip>
            <el-tooltip content="删除提交" placement="top" :disabled="!canHover">
              <el-button text type="danger" :icon="CircleClose" aria-label="删除提交" @click="deleteSubmission(submission)" />
            </el-tooltip>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { CircleClose, Delete, Download, EditPen, View } from "@element-plus/icons-vue";
import { useFormFactor } from "@/utils/formFactor";
import { formatBytes } from "@/views/services/fileCollectExport";
import { formatDateTime, formatSurveyAnswer, submissionOwner } from "../shared";
import { useInjectedFilestoreWorkspace } from "../workspace";
import FileBadge from "./FileBadge.vue";

const { detail, filteredSubmissions, previewFile, downloadFile, deleteFile, openSubmissionEditor, deleteSubmission } = useInjectedFilestoreWorkspace();
const identityColumns = computed(() => (detail.value?.fields || []).filter((field) => field.key !== "name"));
const formFactor = useFormFactor();
const canHover = computed(() => formFactor.value.canHover);
</script>

<style scoped>
.fs-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.fs-d-table-wrap { position: relative; overflow-x: auto; overscroll-behavior-x: contain; }
.fs-d-table { width: 100%; border-collapse: collapse; font-size: var(--cpu-fs-s); }
.fs-d-table th {
  padding: 10px 14px;
  border-bottom: 1px solid var(--cpu-border-soft);
  background: var(--sj-hover);
  color: var(--cpu-text-secondary);
  font-size: var(--cpu-fs-xs);
  font-weight: 500;
  text-align: left;
  white-space: nowrap;
}
.fs-d-table td { padding: 12px 14px; border-bottom: 1px solid var(--cpu-border-soft); vertical-align: top; }
.fs-d-table tbody tr:last-child td { border-bottom: 0; }
.fs-d-table tbody tr:hover td { background: color-mix(in srgb, var(--cpu-surface-soft) 60%, transparent); }
.fs-d-person { display: flex; align-items: center; gap: 9px; white-space: nowrap; }
.fs-d-avatar { display: grid; width: 30px; height: 30px; flex: 0 0 auto; place-items: center; border-radius: 50%; background: var(--cpu-primary-soft); color: var(--cpu-primary); font-size: var(--cpu-fs-s); font-weight: 700; }
.fs-d-person b { display: block; font-weight: 500; }
.fs-d-person small { color: var(--cpu-text-muted); font-size: var(--cpu-fs-xs); }
.fs-d-mono { font-family: var(--cpu-font-mono); font-size: var(--cpu-fs-xs); white-space: nowrap; }
.fs-d-time { color: var(--cpu-text-secondary); white-space: nowrap; }
.fs-d-files { width: 100%; min-width: 310px; }
.fs-d-file { display: flex; align-items: center; gap: 9px; }
.fs-d-file + .fs-d-file { margin-top: 8px; }
.fs-d-file-copy { display: flex; min-width: 0; width: 0; flex: 1; flex-direction: column; }
.fs-d-file-copy b { overflow: hidden; font-weight: 500; text-overflow: ellipsis; white-space: nowrap; }
.fs-d-file-copy small { overflow: hidden; color: var(--cpu-text-muted); font-size: var(--cpu-fs-xs); text-overflow: ellipsis; white-space: nowrap; }
.fs-d-file-actions { display: flex; flex: 0 0 auto; }
.fs-d-file-actions .el-button,
.fs-d-table td > .el-button { width: 30px; min-width: 30px; min-height: 30px; margin: 0; padding: 0; }
.fs-d-row-actions { white-space: nowrap; }

@media (pointer: coarse) {
  .fs-d-file-actions .el-button,
  .fs-d-table td > .el-button { width: 44px; min-width: 44px; min-height: 44px; }
}
</style>
