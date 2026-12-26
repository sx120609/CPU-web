<template>
  <el-dialog v-model="qrVisible" title="提交二维码" width="360px" class="fs-qr-dialog sj-theme" modal-class="cpu-overlay-above-native-bar" append-to-body align-center>
    <div class="fs-qr">
      <img v-if="qrImageUrl && !failed" :src="qrImageUrl" alt="提交二维码" width="220" height="220" @error="failed = true">
      <div v-else-if="failed" role="status" class="fs-qr-error">
        二维码加载失败，可以先复制提交链接。
        <el-button @click="failed = false">重新加载</el-button>
      </div>
      <b>{{ detail?.title }}</b>
      <p v-if="!failed">扫码即可打开提交页，提交者不需要登录。</p>
      <code>{{ submitUrl }}</code>
    </div>
    <template #footer>
      <el-button @click="qrVisible = false">关闭</el-button>
      <el-button type="primary" :icon="CopyDocument" @click="copyLink('submit')">复制链接</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { ref, watch } from "vue";
import { CopyDocument } from "@element-plus/icons-vue";
import { useInjectedFilestoreWorkspace } from "../workspace";

const { qrVisible, qrImageUrl, detail, submitUrl, copyLink } = useInjectedFilestoreWorkspace();
const failed = ref(false);
watch([qrVisible, qrImageUrl], () => { failed.value = false; });
</script>

<style scoped>
.fs-qr { display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; }
.fs-qr-error { display: grid; gap: 12px; padding: 12px; }
.fs-qr img { width: min(220px, 100%); height: auto; aspect-ratio: 1; margin-bottom: 6px; padding: 8px; border: 1px solid var(--cpu-border-soft); border-radius: var(--cpu-radius-l); background: white; }
.fs-qr b { overflow-wrap: anywhere; font-size: var(--cpu-fs-m); font-weight: 700; }
.fs-qr p { margin: 0; color: var(--cpu-text-secondary); font-size: var(--cpu-fs-xs); }
.fs-qr code {
  max-width: 100%;
  margin-top: 4px;
  padding: 6px 10px;
  border-radius: var(--cpu-radius-m);
  background: var(--cpu-surface-soft);
  color: var(--cpu-text-secondary);
  font-family: var(--cpu-font-mono);
  font-size: var(--cpu-fs-xs);
  overflow-wrap: anywhere;
}
</style>
