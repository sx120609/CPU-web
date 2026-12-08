<template>
  <section class="at-set sk">
    <h4>技能</h4>
    <p class="at-set-text">技能是一份 SKILL.md 说明书，教任务怎么做某一类事。任务会按名字和简介挑用得上的技能读进来照着做；里面的脚本只在你电脑上的拾间节点里跑，不在拾间服务器上运行。</p>

    <p v-if="loading" class="at-set-note">正在读取…</p>
    <p v-else-if="loadError" class="at-set-note">{{ loadError }}</p>
    <ul v-else-if="skills.length" class="sk-list">
      <li v-for="skill in skills" :key="skill.id">
        <span class="sk-text">
          <b>{{ skill.name }}</b>
          <small>{{ skill.description }}</small>
          <small class="sk-meta">{{ SOURCE_LABELS[skill.source] }}<template v-if="skill.files.length"> · 附带 {{ skill.files.length }} 个文件</template> · {{ day(skill.updatedAt) }}<template v-if="skill.sourceUrl"> · <a :href="skill.sourceUrl" target="_blank" rel="noopener noreferrer">来源</a></template></small>
        </span>
        <span class="sk-actions">
          <button type="button" class="sk-switch" role="switch" :aria-checked="skill.enabled" :aria-label="`${skill.enabled ? '停用' : '启用'} ${skill.name}`" :disabled="busy === skill.id" @click="toggle(skill)"><i></i></button>
          <button type="button" class="at-link-btn is-danger" :disabled="busy === skill.id" @click="remove(skill)">删除</button>
        </span>
      </li>
    </ul>
    <p v-else class="at-set-note">还没装技能。可以从下面的技能库挑，也可以上传或从 GitHub 装。</p>

    <div v-if="!loading && !loadError" class="sk-add">
      <span class="at-seg sk-tabs" role="tablist" aria-label="装技能的方式">
        <button v-for="tab in TABS" :key="tab.key" type="button" role="tab" :aria-selected="mode === tab.key" :class="{ 'is-on': mode === tab.key }" @click="mode = tab.key">{{ tab.label }}</button>
      </span>

      <ul v-if="mode === 'library'" class="sk-lib">
        <li v-for="item in library" :key="item.id">
          <span class="sk-text">
            <b>{{ item.name }}</b>
            <small>{{ item.description }}</small>
          </span>
          <button type="button" class="at-btn is-quiet" :disabled="installedNames.has(item.name) || busy === item.id" @click="installLibrary(item.id)">{{ installedNames.has(item.name) ? "已装" : "装上" }}</button>
        </li>
      </ul>

      <div v-else-if="mode === 'upload'" class="sk-pane">
        <p class="at-set-note">选一个 SKILL.md，或者装着它的 .zip（同一文件夹里的脚本、模板等文字文件会一起带上，图片和程序不带）。在你的浏览器里解压，只把文字传上来。</p>
        <input ref="fileRef" type="file" accept=".md,.zip" hidden @change="pickFile" />
        <button type="button" class="at-btn" :disabled="busy === 'upload'" @click="fileRef?.click()">{{ busy === "upload" ? "正在装…" : "选择文件" }}</button>
      </div>

      <form v-else class="sk-pane" @submit.prevent="installGithub">
        <p class="at-set-note">贴一个公开仓库里技能文件夹的链接，比如 github.com/作者/仓库/tree/main/skills/某个技能。由你的浏览器直接从 GitHub 取。</p>
        <div class="sk-row">
          <input v-model="githubUrl" type="url" inputmode="url" spellcheck="false" placeholder="https://github.com/…" aria-label="GitHub 链接" />
          <button type="submit" class="at-btn" :disabled="busy === 'github' || !githubUrl.trim()">{{ busy === "github" ? "正在取…" : "装上" }}</button>
        </div>
      </form>

      <p class="at-sheet-fine">别人写的技能可能让任务做你没想到的事。装之前看看内容，只装信得过的；它要在电脑上做的事仍按上面“拾小间能做的事”的档位来，该问你的照样会问。</p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { agentTaskApi, type AgentSkill, type AgentSkillInstallInput, type AgentSkillLibraryItem } from "@/api/agentTask";
import { SkillImportError, fetchGithubSkill, readSkillUpload } from "./skillImport";

/** 设置里的“技能”：已装的列表（开关、删除），加三种装法：技能库、上传、GitHub。 */
const quiet = { suppressErrorMessage: true } as const;
const SOURCE_LABELS: Record<AgentSkill["source"], string> = { library: "技能库", upload: "上传", github: "GitHub" };
const TABS = [
  { key: "library", label: "技能库" },
  { key: "upload", label: "上传" },
  { key: "github", label: "GitHub" },
] as const;

const skills = ref<AgentSkill[]>([]);
const library = ref<AgentSkillLibraryItem[]>([]);
const loading = ref(true);
const loadError = ref("");
const busy = ref("");
const mode = ref<(typeof TABS)[number]["key"]>("library");
const githubUrl = ref("");
const fileRef = ref<HTMLInputElement | null>(null);

const installedNames = computed(() => new Set(skills.value.map((skill) => skill.name)));
const DAY = new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", month: "numeric", day: "numeric" });
const day = (at: string) => DAY.format(new Date(at));

function errorText(error: unknown, fallback: string) {
  if (error instanceof SkillImportError) return error.message;
  const message = (error as { response?: { data?: { message?: string } } })?.response?.data?.message;
  return typeof message === "string" && message ? message : fallback;
}

async function load() {
  try {
    const result = await agentTaskApi.skills(quiet);
    skills.value = result.skills;
    library.value = result.library;
  } catch {
    loadError.value = "技能读不到，稍后再试";
  } finally {
    loading.value = false;
  }
}

async function install(input: AgentSkillInstallInput, key: string) {
  busy.value = key;
  try {
    const { skill } = await agentTaskApi.installSkill(input, quiet);
    skills.value = [skill, ...skills.value.filter((item) => item.id !== skill.id)];
    ElMessage.success(`装好了：${skill.name}`);
    return true;
  } catch (error) {
    ElMessage.error(errorText(error, "没装上，稍后再试"));
    return false;
  } finally {
    busy.value = "";
  }
}

const installLibrary = (libraryId: string) => install({ source: "library", libraryId }, libraryId);

async function pickFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  busy.value = "upload";
  try {
    const bundle = await readSkillUpload(file);
    await install({ source: "upload", ...bundle }, "upload");
  } catch (error) {
    busy.value = "";
    ElMessage.error(errorText(error, "文件读不出来"));
  }
}

async function installGithub() {
  const url = githubUrl.value.trim();
  if (!url) return;
  busy.value = "github";
  try {
    const bundle = await fetchGithubSkill(url);
    if (await install({ source: "github", sourceUrl: url, ...bundle }, "github")) githubUrl.value = "";
  } catch (error) {
    busy.value = "";
    ElMessage.error(errorText(error, "没取到"));
  }
}

async function toggle(skill: AgentSkill) {
  busy.value = skill.id;
  try {
    const { skill: next } = await agentTaskApi.setSkill(skill.id, !skill.enabled, quiet);
    skills.value = skills.value.map((item) => (item.id === skill.id ? next : item));
  } catch {
    ElMessage.error("没改成，稍后再试");
  } finally {
    busy.value = "";
  }
}

async function remove(skill: AgentSkill) {
  try {
    await ElMessageBox.confirm(`删掉技能“${skill.name}”？以后的任务就不会再用它。`, "删除技能", { confirmButtonText: "删除", cancelButtonText: "取消", type: "warning" });
  } catch {
    return;
  }
  busy.value = skill.id;
  try {
    await agentTaskApi.removeSkill(skill.id, quiet);
    skills.value = skills.value.filter((item) => item.id !== skill.id);
  } catch {
    ElMessage.error("没删掉，稍后再试");
  } finally {
    busy.value = "";
  }
}

onMounted(() => void load());
</script>

<style scoped src="./agentTask.css"></style>
<style scoped>
.sk .sk-tabs button.is-on { color: var(--cpu-text); background: var(--cpu-card); }
.sk .sk-lib .at-btn.is-quiet { color: var(--cpu-text); background: var(--sj-fill); }
.sk .sk-lib .at-btn, .sk .sk-pane .at-btn { display: inline-flex; flex: none; align-items: center; justify-content: center; height: 32px; padding: 0 14px; border-radius: 10px; font-size: 13px; white-space: nowrap; }
.sk .sk-pane .at-btn:not(.is-quiet) { color: var(--cpu-button-on-primary); background: var(--cpu-button-primary); font-weight: 500; }
.sk .sk-pane .at-btn { align-self: flex-start; }
.sk .sk-row .at-btn { height: 36px; }
.sk .sk-switch { position: relative; flex: none; width: 36px; height: 22px; padding: 0; border-radius: 11px; background: var(--sj-fill-2); transition: background-color 0.2s; }
.sk .sk-switch[aria-checked="true"] { background: var(--cpu-primary); }
.sk-switch i { position: absolute; top: 2px; left: 2px; width: 18px; height: 18px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgb(0 0 0 / 20%); transition: transform 0.2s; }
.sk-switch[aria-checked="true"] i { transform: translateX(14px); }
.sk-switch:disabled { opacity: 0.5; }
.sk-list, .sk-lib { display: flex; flex-direction: column; margin: 2px 0 0; padding: 0; list-style: none; }
.sk-list > li, .sk-lib > li { display: flex; align-items: center; gap: 12px; padding: 10px 0; border-top: 0.5px solid var(--cpu-border); }
.sk-list > li:first-child, .sk-lib > li:first-child { border-top: 0; }
.sk-text { display: flex; flex: 1; flex-direction: column; gap: 2px; min-width: 0; }
.sk-text b { color: var(--cpu-text); font-size: 13px; font-weight: 500; overflow-wrap: anywhere; }
.sk-text small { color: var(--cpu-text-muted); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
.sk-meta a { color: var(--cpu-primary); }
.sk-actions { display: flex; flex: none; align-items: center; gap: 12px; }
.sk-add { display: flex; flex-direction: column; gap: 10px; padding-top: 4px; }
.sk-tabs { align-self: flex-start; }
.sk-tabs button { min-width: 64px; padding: 0 10px; font-size: 12px; }
.sk-pane { display: flex; flex-direction: column; gap: 8px; }
.sk-row { display: flex; gap: 8px; }
.sk-row input { flex: 1; min-width: 0; height: 36px; padding: 0 12px; border: 0.5px solid var(--cpu-border); border-radius: 10px; color: var(--cpu-text); background: var(--cpu-card); font-size: 13px; }
.sk-row input:focus { border-color: var(--cpu-primary); outline: none; }

@media (max-width: 640px) {
  .sk-tabs { display: flex; align-self: stretch; }
  .sk-tabs button { flex: 1; }
}
</style>
