<template>
  <section class="th-group">
    <h2 class="th-h2">开放与准入</h2>
    <div v-if="!form" class="th-empty"><p>加载中…</p></div>
    <form v-else class="th-form th-config" @submit.prevent="save">
      <el-checkbox v-model="form.open">向来访者开放（关闭时只有洞主和核心管理员能开启会话，已有会话不受影响）</el-checkbox>
      <el-checkbox v-model="form.studentOnly">仅限学校统一身份认证登录的同学</el-checkbox>

      <h2 class="th-h2 th-config-title">心理发展中心求助渠道</h2>
      <p class="th-sub">高危转介后会常驻显示在来访者的对话框上方，树洞首页底部也会显示。</p>
      <div class="th-field">
        <label for="th-config-name">机构名称</label>
        <el-input id="th-config-name" v-model="form.centerName" maxlength="40" />
      </div>
      <div class="th-field">
        <label for="th-config-hotline">热线电话</label>
        <el-input id="th-config-hotline" v-model="form.centerHotline" maxlength="120" placeholder="请填写经心理中心确认的号码" />
      </div>
      <div class="th-field">
        <label for="th-config-location">地点</label>
        <el-input id="th-config-location" v-model="form.centerLocation" maxlength="120" />
      </div>
      <div class="th-field">
        <label for="th-config-hours">开放时间</label>
        <el-input id="th-config-hours" v-model="form.centerHours" maxlength="120" />
      </div>
      <div class="th-field">
        <label for="th-config-guide">引导文案</label>
        <el-input id="th-config-guide" v-model="form.crisisGuide" type="textarea" :rows="3" maxlength="400" show-word-limit />
      </div>
      <div class="th-field">
        <label for="th-config-emergency">紧急提示</label>
        <el-input id="th-config-emergency" v-model="form.emergencyNote" type="textarea" :rows="2" maxlength="200" show-word-limit />
      </div>

      <h2 class="th-h2 th-config-title">线下倾诉与心理支持社群</h2>
      <div class="th-field">
        <label for="th-config-place">线下倾诉地点</label>
        <el-input id="th-config-place" v-model="form.bookingPlace" maxlength="120" placeholder="留空则用上面的机构名称和地点" />
      </div>
      <div class="th-field">
        <label for="th-config-rules">社群保密与伦理须知</label>
        <el-input id="th-config-rules" v-model="form.roomRules" type="textarea" :rows="6" maxlength="1000" show-word-limit placeholder="一行一条。留空则用默认须知" />
      </div>
      <div class="th-field">
        <label for="th-config-blocked">社群屏蔽词</label>
        <el-input id="th-config-blocked" v-model="form.roomBlockedWords" type="textarea" :rows="5" maxlength="3000" show-word-limit placeholder="一行一个，至少两个字" />
        <p class="th-sub">同学在社群里发的消息带有这些词就发不出去，会提示换个说法。常见粗口和全站违禁词已经内置，这里补充社团自己要拦的词；不分大小写，夹在词中间的空格和符号不影响。小艾绒发的消息不受限制。</p>
      </div>
      <div class="th-field">
        <el-checkbox v-model="form.roomAiReview">同学在社群发的文字再交给 AI 审核一遍</el-checkbox>
        <p class="th-sub">用来拦词库拦不住的内容：政治敏感话题、变着写法的辱骂、色情和广告。倾诉里的消极情绪、否定自己和想伤害自己的话不会拦。审核时只发送这条消息的文字，不带身份信息，也不留 AI 日志；发送会多等一两秒，审核服务出问题时直接放行。</p>
      </div>
      <div class="th-actions">
        <el-button type="primary" native-type="submit" :loading="saving">保存设置</el-button>
      </div>
    </form>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from "vue";
import { ElMessage } from "element-plus";
import { treeholeApi, type TreeholeConfig } from "@/api/treehole";

const form = ref<TreeholeConfig | null>(null);
const saving = ref(false);

async function save() {
  if (!form.value) return;
  saving.value = true;
  try {
    form.value = await treeholeApi.saveConfig(form.value);
    ElMessage.success("设置已保存");
  } finally {
    saving.value = false;
  }
}

onMounted(async () => {
  form.value = await treeholeApi.config();
});
</script>

<style scoped>
.th-config { max-width: 560px; margin-top: 8px; }
.th-config-title { margin-top: 12px; }
.th-config :deep(.el-checkbox) { margin: 0; min-height: 32px; height: auto; white-space: normal; }
.th-config :deep(.el-checkbox__label) { min-width: 0; overflow-wrap: anywhere; line-height: 1.6; }
</style>
