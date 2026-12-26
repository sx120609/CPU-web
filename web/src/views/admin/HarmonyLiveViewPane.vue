<template>
  <section class="settings-card" v-loading="loading">
    <div class="pane-head">
      <div>
        <h2>上课实况窗</h2>
        <p>鸿蒙课程提醒实况窗。华为的正式权限批下来之前只开放给管理员和测试账号；手机还要在 AGC 的调测设备名单里，否则会提示“还没有获准使用”。</p>
      </div>
      <el-tag :type="form.configured ? 'success' : 'info'">{{ form.configured ? "云端推送已配置" : "云端推送未配置" }}</el-tag>
    </div>
    <el-alert v-if="error" type="error" :closable="false" show-icon :title="error" class="mb" />
    <el-form label-width="130px" class="config-form">
      <el-form-item label="开放给">
        <el-radio-group v-model="form.mode">
          <el-radio-button value="off">不开放</el-radio-button>
          <el-radio-button value="admin">管理员和测试账号</el-radio-button>
          <el-radio-button value="on">所有人</el-radio-button>
        </el-radio-group>
      </el-form-item>
      <el-form-item label="测试账号">
        <el-input v-model="testerText" type="textarea" :rows="3" placeholder="学号，一行一个；也可以写 #用户编号" />
        <p class="hint">“管理员和测试账号”时，这些账号也能打开上课实况窗，用来在借来的手机上测。{{ testerNames }}</p>
      </el-form-item>
      <el-form-item label="服务账号密钥">
        <el-input v-model="form.keyPath" placeholder="服务器上的服务账号密钥 JSON 路径" />
        <p class="hint">不填时由 App 在打开期间自己更新。</p>
      </el-form-item>
      <el-form-item label="按测试消息发">
        <el-switch v-model="form.testMessage" />
        <p class="hint">华为正式权限批下来之前保持打开，每天最多 1000 条。</p>
      </el-form-item>
    </el-form>
    <p class="state">已开启 {{ form.devices }} 台{{ form.lastError ? `；最近一次发送失败：${form.lastError}` : "" }}</p>
    <div class="actions"><el-button type="primary" :loading="saving" :disabled="loading" @click="save">保存实况窗设置</el-button></div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { ElMessage } from "element-plus";
import { adminApi, type HarmonyLiveViewSettings } from "@/api/admin";

const loading = ref(false);
const saving = ref(false);
const error = ref("");
const form = reactive<HarmonyLiveViewSettings>({ mode: "off", testers: [], keyPath: "", testMessage: true, configured: false, devices: 0, lastError: null, lastErrorAt: null });
const testerText = ref("");
const testerNames = computed(() => form.testers.length ? `现在：${form.testers.map((item) => `${item.nickname || item.username}（${item.username}）`).join("、")}` : "");

function apply(value: Partial<HarmonyLiveViewSettings>) {
  Object.assign(form, value);
  testerText.value = form.testers.map((item) => item.username).join("\n");
}

async function load() {
  loading.value = true; error.value = "";
  try { apply(await adminApi.harmonyLiveView({ cacheTtlMs: 0 })); }
  catch (e) { error.value = e instanceof Error ? e.message : "实况窗设置加载失败"; }
  finally { loading.value = false; }
}
async function save() {
  saving.value = true; error.value = "";
  try {
    apply(await adminApi.updateHarmonyLiveView({ mode: form.mode, keyPath: form.keyPath.trim(), testMessage: form.testMessage,
      testers: testerText.value.split(/[\s,，、]+/).map((item) => item.trim()).filter(Boolean) }));
    ElMessage.success("实况窗设置已保存");
  } catch (e) { error.value = e instanceof Error ? e.message : "实况窗设置保存失败"; }
  finally { saving.value = false; }
}
onMounted(load);
</script>

<style scoped>
.settings-card { margin-top: 16px; background: var(--cpu-card); border: 1px solid var(--cpu-border-soft); border-radius: 8px; padding: 18px; }
.pane-head, .actions { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.pane-head { margin-bottom: 18px; } h2 { margin: 0; font-size: 18px; } p { margin: 4px 0 0; color: var(--cpu-text-secondary); font-size: 13px; }
.mb { margin-bottom: 14px; } .config-form { max-width: 720px; }
.hint { width: 100%; line-height: 1.5; } .state { overflow-wrap: anywhere; }
.actions { justify-content: flex-end; margin-top: 18px; }
@media (max-width: 600px) {
  .config-form :deep(.el-form-item) { flex-direction: column; }
  .config-form :deep(.el-form-item__label) { width: 100% !important; justify-content: flex-start; }
  .config-form :deep(.el-radio-group) { display: grid; grid-template-columns: minmax(0, 1fr); width: 100%; }
  .config-form :deep(.el-radio-button__inner) { width: 100%; justify-content: center; }
  .pane-head, .actions { flex-wrap: wrap; }
}
</style>
