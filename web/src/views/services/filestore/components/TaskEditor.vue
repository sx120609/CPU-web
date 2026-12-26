<template>
  <el-drawer
    v-model="editorVisible"
    :direction="isMobileLayout ? 'btt' : 'rtl'"
    :size="isMobileLayout ? '100%' : 'min(1160px, 100vw)'"
    :with-header="false"
    :before-close="beforeClose"
    :class="['fs-editor', 'sj-theme', { 'cpu-sheet-full': isMobileLayout }]"
    append-to-body
  >
    <div class="fs-ed">
      <header class="fs-ed-head" :class="{ 'is-canvas': phase === 'canvas' }">
        <el-button text circle :icon="Close" aria-label="关闭" :disabled="saving" @click="requestClose" />
        <h2>{{ editorMode === "edit" ? "编辑任务" : "新建收集任务" }}</h2>
        <span class="fs-ed-spacer" />
        <template v-if="phase === 'canvas'">
          <label class="fs-ed-advanced" title="显示内部名称、检查规则、跳题、命名规则原文和配置复制">
            <el-switch v-model="advanced" size="small" />
            <span>高级</span>
          </label>
          <el-dropdown trigger="click" placement="bottom-end" @command="onMore">
            <el-button text :icon="MoreFilled" aria-label="更多" />
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item v-for="option in templateOptions" :key="option.key" :command="`template:${option.key}`">
                  套用「{{ option.label }}」
                </el-dropdown-item>
                <el-dropdown-item v-if="viewer?.isManager" divided command="save-template">把当前设置存为模板</el-dropdown-item>
                <el-dropdown-item v-if="editorMode === 'edit'" divided command="delete" class="fs-ed-danger">删除这个任务</el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
          <el-button type="primary" :loading="saving" @click="save">{{ editorMode === "edit" ? "保存" : isMobileLayout ? "创建" : "创建并生成链接" }}</el-button>
        </template>
      </header>

      <!-- 第一步：一句话说清要收什么 -->
      <div v-if="phase === 'compose'" class="fs-ed-body">
        <section class="fs-compose">
          <h1>要收什么？</h1>
          <p>用一句话说说交什么、文件怎么命名、什么时候截止，剩下的帮你配好，之后还能随手改。</p>
          <div class="fs-compose-box" :class="{ 'is-busy': drafting }">
            <el-input
              ref="promptInput"
              v-model="prompt"
              type="textarea"
              :autosize="{ minRows: 3, maxRows: 7 }"
              maxlength="500"
              :disabled="drafting"
              placeholder="比如：收药理学实验报告，PDF 或 Word，文件名用 姓名-学号，下周五晚上十点截止"
              @keydown.enter.exact.prevent="generateDraft"
            />
            <div class="fs-compose-actions">
              <div class="fs-compose-examples">
                <button v-for="example in examples" :key="example" data-cpu-button="surface" type="button" :disabled="drafting" @click="prompt = example">{{ example }}</button>
              </div>
              <el-button type="primary" size="large" :icon="MagicStick" :loading="drafting" :disabled="!prompt.trim()" @click="generateDraft">
                {{ drafting ? "正在配置…" : "帮我配好" }}
              </el-button>
            </div>
          </div>

          <div class="fs-compose-or"><span>或者直接开始</span></div>
          <div class="fs-compose-starts">
            <button data-cpu-button="surface" type="button" class="fs-compose-start" :disabled="drafting" @click="startBlank">
              <b>空白任务</b>
              <span>默认收姓名和学号，其他自己加</span>
            </button>
            <div v-for="option in templateOptions" :key="option.key" class="fs-compose-start-wrap">
              <button data-cpu-button="surface" type="button" class="fs-compose-start" :disabled="drafting" @click="startFromTemplate(option.template)">
                <b>{{ option.label }}</b>
                <span>{{ option.template.description || describeTemplate(option.template) }}</span>
              </button>
              <el-button
                v-if="option.custom && viewer?.isManager && option.template.id"
                class="fs-compose-start-delete"
                text
                circle
                size="small"
                :icon="Close"
                :aria-label="`删除模板 ${option.label}`"
                @click="deleteTemplate(option.template.id)"
              />
            </div>
          </div>
        </section>
      </div>

      <!-- 第二步：在提交页上直接改 -->
      <div v-else ref="bodyRef" class="fs-ed-body">
        <div class="fs-ed-layout">
          <main class="fs-page" aria-label="提交页">
            <p class="fs-page-caption"><el-icon aria-hidden="true"><View /></el-icon>这就是大家打开链接后看到的页面，点哪里改哪里</p>

            <div class="fs-page-card fs-page-hero">
              <el-input
                ref="titleInput"
                :model-value="draft.title"
                type="textarea"
                @update:model-value="draft.title = $event.replace(/[\r\n]+/g, ' ')"
                :autosize="{ minRows: 1, maxRows: 5 }"
                @keydown.enter="($event as KeyboardEvent).isComposing || $event.preventDefault()"
                class="fs-page-title"
                :class="{ 'is-error': titleError }"
                maxlength="80"
                placeholder="给任务起个名字"
                @input="titleError = false"
              />
              <p v-if="titleError" class="fs-page-error">先给任务起个名字</p>
              <el-input
                v-model="draft.description"
                class="fs-page-desc"
                type="textarea"
                :autosize="{ minRows: 1, maxRows: 8 }"
                maxlength="2000"
                placeholder="写几句说明（选填），比如交什么、有什么要求"
              />
              <div class="fs-page-chips">
                <el-popover v-model:visible="deadlineOpen" trigger="click" placement="bottom-start" :width="300" :teleported="!isMobileLayout">
                  <template #reference>
                    <button data-cpu-button="surface" type="button" class="fs-chip" :class="{ 'is-set': draft.deadline }">
                      <el-icon aria-hidden="true"><Clock /></el-icon>
                      {{ draft.deadline ? `截止 ${deadlineLabel}` : "不限截止时间" }}
                      <el-icon class="fs-chip-caret" aria-hidden="true"><ArrowDown /></el-icon>
                    </button>
                  </template>
                  <div class="fs-deadline">
                    <button v-for="option in deadlineOptions" :key="option.label" data-cpu-button="surface" type="button" @click="setDeadline(option.value)">
                      <b>{{ option.label }}</b><span>{{ option.hint }}</span>
                    </button>
                    <el-date-picker
                      v-model="draft.deadline"
                      type="datetime"
                      value-format="YYYY-MM-DDTHH:mm"
                      format="YYYY-MM-DD HH:mm"
                      placeholder="选一个具体时间"
                      :teleported="!isMobileLayout"
                    />
                    <button v-if="draft.deadline" data-cpu-button="surface" type="button" class="is-muted" @click="setDeadline('')">
                      <b>不设截止时间</b>
                    </button>
                  </div>
                </el-popover>
                <button
                  data-cpu-button="surface"
                  type="button"
                  class="fs-chip"
                  :class="draft.status === 'open' ? 'is-open' : 'is-closed'"
                  :title="draft.status === 'open' ? '点一下暂停收集' : '点一下重新开放'"
                  @click="draft.status = draft.status === 'open' ? 'closed' : 'open'"
                >
                  <span class="fs-chip-dot" aria-hidden="true" />{{ draft.status === "open" ? "正在收集" : "已暂停收集" }}
                </button>
              </div>
            </div>

            <section class="fs-page-card">
              <header class="fs-page-section-head">
                <h3>填写信息</h3>
                <p>用来认出是谁交的；同一个人再交一次会覆盖上一次</p>
              </header>
              <div class="fs-page-items">
                <EditorFieldItem
                  v-for="(field, index) in draft.fields"
                  :key="uid(field)"
                  :field="field"
                  :active="activeItem === `f${uid(field)}`"
                  :advanced="advanced"
                  :can-delete="draft.fields.length > 1"
                  :can-move-up="index > 0"
                  :can-move-down="index < draft.fields.length - 1"
                  :used-keys="draft.fields.filter((item) => item !== field).map((item) => item.key)"
                  :teleported="!isMobileLayout"
                  @activate="activeItem = `f${uid(field)}`"
                  @done="activeItem = null"
                  @remove="removeField(field)"
                  @rename-key="renameToken"
                  @move="(delta) => moveItem(draft.fields, index, delta)"
                />
              </div>
              <div class="fs-page-add">
                <span>添加</span>
                <button v-for="item in addableQuickFields" :key="item.key" data-cpu-button="surface" type="button" @click="addQuickField(item)">+ {{ item.label }}</button>
                <button data-cpu-button="surface" type="button" @click="addCustomField">+ 其他</button>
              </div>
            </section>

            <section class="fs-page-card">
              <header class="fs-page-section-head">
                <h3>顺便问一下 <small>选填</small></h3>
                <p>比如要不要纸质版、选的哪个题目；答案会出现在提交记录和导出表格里</p>
              </header>
              <div v-if="draft.surveyFields.length" class="fs-page-items">
                <EditorQuestionItem
                  v-for="(field, index) in draft.surveyFields"
                  :key="uid(field)"
                  :field="field"
                  :index="index"
                  :active="activeItem === `q${uid(field)}`"
                  :advanced="advanced"
                  :used-ids="draft.surveyFields.filter((item) => item !== field).map((item) => item.id)"
                  :questions="draft.surveyFields"
                  :teleported="!isMobileLayout"
                  @activate="activeItem = `q${uid(field)}`"
                  @done="activeItem = null"
                  @remove="removeQuestion(field)"
                  @duplicate="duplicateQuestion(index)"
                  @change-type="(type) => changeQuestionType(field, type)"
                  @rename-id="renameToken"
                  @move="(delta) => moveItem(draft.surveyFields, index, delta)"
                />
              </div>
              <button data-cpu-button="surface" type="button" class="fs-page-add-question" @click="addQuestion">
                <el-icon aria-hidden="true"><Plus /></el-icon>加一个问题
              </button>
            </section>

            <section class="fs-page-card">
              <header class="fs-page-section-head">
                <h3>上传文件</h3>
              </header>
              <div class="fs-page-drop" aria-hidden="true">
                <el-icon><UploadFilled /></el-icon>
                <span>点击选择或把文件拖到这里</span>
              </div>
              <p class="fs-page-rules">
                接收
                <el-popover trigger="click" placement="bottom-start" :width="340" :teleported="!isMobileLayout">
                  <template #reference>
                    <button data-cpu-button="surface" type="button" class="fs-inline-pick">{{ describeFileTypes(selectedTypes) }}<el-icon aria-hidden="true"><ArrowDown /></el-icon></button>
                  </template>
                  <div class="fs-types">
                    <button
                      data-cpu-button="option"
                      type="button"
                      class="fs-type"
                      :class="{ active: !selectedTypes.length }"
                      @click="draft.allowedTypes = ''"
                    >任意格式</button>
                    <button
                      v-for="group in fileTypeGroups"
                      :key="group.label"
                      data-cpu-button="option"
                      type="button"
                      class="fs-type"
                      :class="{ active: acceptsGroup(selectedTypes, group) }"
                      @click="toggleGroup(group.types)"
                    >{{ group.label }}</button>
                    <button
                      v-for="type in extraTypes"
                      :key="type"
                      data-cpu-button="option"
                      type="button"
                      class="fs-type active"
                      :title="`去掉 ${type}`"
                      @click="toggleGroup([type])"
                    >{{ type }} ×</button>
                    <div class="fs-types-other">
                      <el-input v-model="otherType" size="small" placeholder="其他格式，如 txt" @keydown.enter.prevent="addOtherType" />
                      <el-button size="small" :disabled="!parseTypeList(otherType).length" @click="addOtherType">添加</el-button>
                    </div>
                  </div>
                </el-popover>
                ，每人最多
                <el-input-number v-model="draft.maxCount" class="fs-inline-number" :min="1" :max="20" size="small" controls-position="right" />
                个，每个不超过
                <el-input-number v-model="draft.maxSizeMb" class="fs-inline-number" :min="1" :max="100" size="small" controls-position="right" />
                MB
              </p>
            </section>
          </main>

          <aside class="fs-side" aria-label="只有你能看到的设置">
            <p class="fs-side-caption"><el-icon aria-hidden="true"><Lock /></el-icon>以下只有你看得到</p>

            <section class="fs-side-card">
              <header>
                <h3>收到的文件叫什么</h3>
                <p>提交后自动改名，收齐不用再一个个改</p>
              </header>
              <NamingBuilder
                v-model="draft.renameTemplate"
                :tokens="namingTokens"
                :preview="renamePreview"
                result-label="例如"
                default-template="{name}-{student_id}"
                :advanced="advanced"
              />
              <p v-if="draft.maxCount > 1 && !draft.renameTemplate.includes('{index}')" class="fs-side-note">一个人交多个文件时，会自动在后面加 -1、-2。</p>
              <el-checkbox v-if="editorMode === 'edit' && renameChanged" v-model="draft.renameExistingFiles">已经收到的文件也改成新名字</el-checkbox>
            </section>

            <section v-if="draft.maxCount > 1 || advanced" class="fs-side-card">
              <header>
                <h3>打包下载时的文件夹</h3>
                <p>{{ draft.maxCount > 1 ? "每人的多个文件放进一个文件夹" : "每人只交 1 个文件时不建文件夹；改成多个文件后才用得上" }}</p>
              </header>
              <NamingBuilder
                v-model="draft.folderTemplate"
                :tokens="folderTokens"
                :preview="folderPreview"
                result-label="例如"
                default-template="{name}-{student_id}"
                :advanced="advanced"
              />
            </section>

            <section class="fs-side-card">
              <header>
                <h3>谁需要交 <small>选填</small></h3>
                <p>贴上名单，就能看到谁还没交，并一键复制催交名单</p>
              </header>
              <el-input
                v-model="draft.expectedEntries"
                type="textarea"
                :autosize="{ minRows: 4, maxRows: 12 }"
                :placeholder="`每行一个${rosterLabel}，可以直接从 Excel 复制一列粘贴`"
              />
              <div class="fs-roster-meta">
                <span v-if="rosterCount">{{ rosterCount }} 人</span>
                <span v-else>按{{ rosterLabel }}比对</span>
                <el-button v-if="rosterColumns" text type="primary" size="small" @click="keepRosterColumn">只保留{{ rosterLabel }}那一列</el-button>
              </div>
            </section>

            <section v-if="advanced" class="fs-side-card">
              <header>
                <h3>高级设置</h3>
                <p>打开“高级”后，字段和问题上会显示内部名称和检查规则，单选题可以设置跳题</p>
              </header>
              <label class="fs-side-field">
                <span>允许的扩展名（逗号分隔，留空表示任意格式）</span>
                <el-input v-model="draft.allowedTypes" class="fs-mono" placeholder="pdf,doc,docx" />
              </label>
              <div class="fs-side-field">
                <span>整套配置</span>
                <div class="fs-side-actions">
                  <el-button :icon="CopyDocument" @click="copyConfig">复制配置</el-button>
                  <el-button :icon="DocumentAdd" @click="pasteConfig">粘贴配置</el-button>
                </div>
                <small>包括填写信息、问题和跳题、文件要求、命名规则和名单，可以粘到别的任务里复用；任务名称、说明和截止时间不在其中。</small>
              </div>
            </section>
          </aside>
        </div>
      </div>
    </div>
  </el-drawer>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, toRaw, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { ArrowDown, Clock, Close, CopyDocument, DocumentAdd, Lock, MagicStick, MoreFilled, Plus, UploadFilled, View } from "@element-plus/icons-vue";
import { filestoreApi, type FilestoreField, type FilestoreSurveyField, type FilestoreTemplate } from "@/api/filestore";
import type { QuestionnaireFieldType } from "@/api/tools";
import { useWorkspaceCompact } from "@/utils/workspaceLayout";
import EditorFieldItem from "./EditorFieldItem.vue";
import EditorQuestionItem from "./EditorQuestionItem.vue";
import NamingBuilder, { type NamingToken } from "./NamingBuilder.vue";
import {
  acceptsGroup,
  buildNamingTemplate,
  describeFileTypes,
  detectFieldFormat,
  duplicateSurveyId,
  fieldFormatPattern,
  fileTypeGroups,
  knownFileTypes,
  makeIdentityField,
  makeSurveyQuestion,
  parseNamingTemplate,
  parseTypeList,
  quickIdentityFields,
  sampleIdentityValue,
  sampleSurveyValue,
} from "../editorModel";
import {
  cloneFields,
  cloneSurveyFields,
  copyText,
  formatDateForInput,
  previewStoredFileName,
  renderFilestoreTemplate,
  requestErrorMessage,
} from "../shared";
import { useInjectedFilestoreWorkspace } from "../workspace";

const ADVANCED_KEY = "cpu-filestore-editor-advanced";
const IDENTITY_PRIORITY = ["student_id", "student_no", "exam_id", "id", "number", "no", "name", "group", "team", "姓名", "学号", "组别"];

const isMobileLayout = useWorkspaceCompact();
const {
  viewer,
  saving,
  editorVisible,
  editorMode,
  originalRenameTemplate,
  templateOptions,
  draft,
  applyTemplate,
  normalizeSurveyField,
  saveTask,
  deleteTask,
  saveTemplateFromDraft,
  deleteTemplate,
} = useInjectedFilestoreWorkspace();

const phase = ref<"compose" | "canvas">("canvas");
const prompt = ref("");
const drafting = ref(false);
const advanced = ref(readAdvanced());
const activeItem = ref<string | null>(null);
const titleError = ref(false);
const deadlineOpen = ref(false);
const otherType = ref("");
const snapshot = ref("");
const bodyRef = ref<HTMLElement | null>(null);
const titleInput = ref<{ focus: () => void } | null>(null);
const promptInput = ref<{ focus: () => void } | null>(null);

const examples = [
  "收实验报告，PDF 或 Word，按 姓名-学号 命名，周五晚上截止",
  "收一寸证件照，只要 jpg 或 png，文件名用学号",
  "收课程论文，顺便问要不要打印纸质版",
];

const uids = new WeakMap<object, number>();
let nextUid = 1;
function uid(item: object) {
  const raw = toRaw(item);
  if (!uids.has(raw)) uids.set(raw, nextUid++);
  return uids.get(raw)!;
}

watch(activeItem, async (value) => {
  if (!value) return;
  await nextTick();
  bodyRef.value?.querySelector(".fs-item.is-active")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
});

watch(advanced, (value) => {
  try {
    localStorage.setItem(ADVANCED_KEY, value ? "1" : "0");
  } catch {
    // 隐私模式下写不进去也无所谓
  }
});

watch(editorVisible, async (visible) => {
  if (!visible) return;
  phase.value = editorMode.value === "create" ? "compose" : "canvas";
  prompt.value = "";
  activeItem.value = null;
  titleError.value = false;
  otherType.value = "";
  takeSnapshot();
  await nextTick();
  if (phase.value === "compose") promptInput.value?.focus();
});

// ---- 第一步 ----

async function generateDraft() {
  const text = prompt.value.trim();
  if (!text || drafting.value) return;
  drafting.value = true;
  try {
    const result = await filestoreApi.draftTask(text);
    draft.title = result.title;
    draft.description = result.description;
    draft.deadline = result.deadline ? formatDateForInput(result.deadline) : "";
    draft.fields = cloneFields(result.fields);
    draft.surveyFields = cloneSurveyFields(result.surveyFields || []);
    draft.allowedTypes = result.fileRules.allowedTypes.join(",");
    draft.maxSizeMb = result.fileRules.maxSizeMb;
    draft.maxCount = result.fileRules.maxCount;
    draft.renameTemplate = result.renameTemplate;
    draft.folderTemplate = result.folderTemplate;
    enterCanvas();
    ElMessage.success("已按你的描述配好，检查一下，不对的地方点一下就能改");
  } catch (error) {
    ElMessage.error(requestErrorMessage(error, "AI 暂时没响应，可以先自己填"));
  } finally {
    drafting.value = false;
  }
}

function startBlank() {
  const used: string[] = [];
  draft.fields = quickIdentityFields.slice(0, 2).map((item) => {
    const field = makeIdentityField(item.label, item.key, used, item.pattern, item.placeholder);
    used.push(field.key);
    return field;
  });
  draft.surveyFields = [];
  draft.renameTemplate = "{name}-{student_id}";
  draft.folderTemplate = "{name}-{student_id}";
  if (prompt.value.trim() && !draft.title) draft.title = prompt.value.trim().slice(0, 40);
  enterCanvas();
}

function startFromTemplate(template: FilestoreTemplate) {
  applyTemplate(template);
  enterCanvas();
}

async function enterCanvas() {
  phase.value = "canvas";
  await nextTick();
  if (!draft.title.trim()) titleInput.value?.focus();
}

function describeTemplate(template: FilestoreTemplate) {
  return `${template.fields.map((field) => field.label).join("、")} · ${describeFileTypes(template.fileRules.allowedTypes)}`;
}

// ---- 截止时间 ----

function localValue(date: Date) {
  return formatDateForInput(date.toISOString());
}

function endOfDay(offsetDays: number) {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  date.setHours(23, 59, 0, 0);
  return date;
}

const deadlineOptions = computed(() => {
  const today = new Date().getDay();
  const toSunday = today === 0 ? 7 : 7 - today;
  return [
    { label: "今晚", hint: "今天 23:59", value: localValue(endOfDay(0)) },
    { label: "明晚", hint: "明天 23:59", value: localValue(endOfDay(1)) },
    { label: "这周日", hint: formatDeadline(localValue(endOfDay(toSunday))), value: localValue(endOfDay(toSunday)) },
    { label: "一周后", hint: formatDeadline(localValue(endOfDay(7))), value: localValue(endOfDay(7)) },
  ];
});

const deadlineLabel = computed(() => formatDeadline(draft.deadline));

function formatDeadline(value: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const weekday = "日一二三四五六"[date.getDay()];
  const time = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  return `${date.getMonth() + 1}月${date.getDate()}日 周${weekday} ${time}`;
}

function setDeadline(value: string) {
  draft.deadline = value;
  deadlineOpen.value = false;
}

// ---- 身份信息与问题 ----

const addableQuickFields = computed(() => {
  const keys = new Set(draft.fields.map((field) => field.key));
  const labels = new Set(draft.fields.map((field) => field.label));
  return quickIdentityFields.filter((item) => !keys.has(item.key) && !labels.has(item.label));
});

function addQuickField(item: (typeof quickIdentityFields)[number]) {
  draft.fields.push(makeIdentityField(item.label, item.key, draft.fields.map((field) => field.key), item.pattern, item.placeholder));
}

function addCustomField() {
  const field = makeIdentityField("", "field", draft.fields.map((item) => item.key));
  draft.fields.push(field);
  activeItem.value = `f${uid(draft.fields[draft.fields.length - 1])}`;
}

function removeField(field: FilestoreField) {
  const index = draft.fields.indexOf(field);
  if (index < 0 || draft.fields.length <= 1) return;
  draft.fields.splice(index, 1);
  dropToken(field.key);
  activeItem.value = null;
}

function addQuestion() {
  draft.surveyFields.push(makeSurveyQuestion("single", draft.surveyFields.map((field) => field.id)));
  activeItem.value = `q${uid(draft.surveyFields[draft.surveyFields.length - 1])}`;
}

function removeQuestion(field: FilestoreSurveyField) {
  const index = draft.surveyFields.indexOf(field);
  if (index < 0) return;
  draft.surveyFields.splice(index, 1);
  dropToken(field.id);
  pruneBranching();
  activeItem.value = null;
}

function moveItem<T>(list: T[], index: number, delta: number) {
  const target = index + delta;
  if (target < 0 || target >= list.length) return;
  const [item] = list.splice(index, 1);
  list.splice(target, 0, item);
  pruneBranching();
}

// 跳题只能往后跳；题目删掉或换了顺序后，指向不存在或前面题目的规则作废。
function pruneBranching() {
  const order = new Map(draft.surveyFields.map((field, index) => [field.id, index]));
  draft.surveyFields.forEach((field, index) => {
    if (!field.branching) return;
    const kept = Object.fromEntries(Object.entries(field.branching).filter(([option, rule]) => (
      (field.options || []).includes(option)
      && (rule.action === "end" || (order.get(rule.targetId || "") ?? -1) > index)
    )));
    field.branching = Object.keys(kept).length ? kept : undefined;
  });
}

function duplicateQuestion(index: number) {
  const source = draft.surveyFields[index];
  if (!source) return;
  draft.surveyFields.splice(index + 1, 0, {
    ...source,
    id: duplicateSurveyId(source.id, draft.surveyFields.map((field) => field.id)),
    label: source.label ? `${source.label}（副本）` : "",
    options: [...(source.options || [])],
    branching: undefined,
  });
  activeItem.value = `q${uid(draft.surveyFields[index + 1])}`;
}

function changeQuestionType(field: FilestoreSurveyField, type: QuestionnaireFieldType) {
  field.type = type;
  if (type === "rating") {
    field.min = undefined;
    field.max = undefined;
  }
  normalizeSurveyField(field);
}

// 字段、问题删掉或改了内部名称时，命名规则里对应的部分跟着变。
function rewriteTemplates(rewrite: (template: string) => string) {
  draft.renameTemplate = rewrite(draft.renameTemplate);
  draft.folderTemplate = rewrite(draft.folderTemplate);
}

function dropToken(key: string) {
  rewriteTemplates((template) => {
    const parsed = parseNamingTemplate(template);
    if (!parsed) return template;
    const parts = parsed.parts.filter((part) => part.kind !== "token" || part.key !== key);
    return parts.length === parsed.parts.length ? template : buildNamingTemplate(parts, parsed.sep);
  });
}

function renameToken(from: string, to: string) {
  for (const field of draft.surveyFields) {
    if (!field.branching) continue;
    for (const rule of Object.values(field.branching)) {
      if (rule.action === "jump" && rule.targetId === from) rule.targetId = to;
    }
  }
  const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  rewriteTemplates((template) => template.replace(new RegExp(`\\{${escaped}(?=[}|])`, "g"), `{${to}`));
}

// ---- 文件格式 ----

const selectedTypes = computed(() => parseTypeList(draft.allowedTypes));
const extraTypes = computed(() => selectedTypes.value.filter((type) => !knownFileTypes.has(type)));

function toggleGroup(types: string[]) {
  const current = selectedTypes.value;
  const on = types.some((type) => current.includes(type));
  const next = on ? current.filter((type) => !types.includes(type)) : [...current, ...types];
  draft.allowedTypes = Array.from(new Set(next)).join(",");
}

function addOtherType() {
  const types = parseTypeList(otherType.value);
  if (!types.length) return;
  draft.allowedTypes = Array.from(new Set([...selectedTypes.value, ...types])).join(",");
  otherType.value = "";
}

// ---- 文件命名 ----

const namingTokens = computed<NamingToken[]>(() => [
  ...folderTokens.value,
  ...draft.surveyFields.map((field, index) => ({ key: field.id, label: field.label || `问题 ${index + 1}` })),
  { key: "original", label: "原文件名" },
  ...(draft.maxCount > 1 ? [{ key: "index", label: "序号" }] : []),
]);
const folderTokens = computed<NamingToken[]>(() => draft.fields.map((field) => ({ key: field.key, label: field.label || field.key })));

const sampleData = computed(() => ({
  ...Object.fromEntries(draft.surveyFields.map((field) => [field.id, sampleSurveyValue(field)])),
  ...Object.fromEntries(draft.fields.map((field) => [field.key, sampleIdentityValue(field)])),
}));
const sampleExt = computed(() => selectedTypes.value.find((type) => type !== "doc") || "pdf");
const renamePreview = computed(() => {
  const first = previewStoredFileName(draft.renameTemplate, sampleData.value, `实验报告终版.${sampleExt.value}`, 1, draft.maxCount);
  if (draft.maxCount <= 1) return first;
  return `${first}、${previewStoredFileName(draft.renameTemplate, sampleData.value, `实验报告终版.${sampleExt.value}`, 2, draft.maxCount)}`;
});
const folderPreview = computed(() => `${renderFilestoreTemplate(draft.folderTemplate, sampleData.value)}/`);
const renameChanged = computed(() => Boolean(originalRenameTemplate.value) && draft.renameTemplate.trim() !== originalRenameTemplate.value);

// ---- 名单 ----

const rosterField = computed(() => {
  for (const key of IDENTITY_PRIORITY) {
    const field = draft.fields.find((item) => item.key === key);
    if (field) return field;
  }
  return draft.fields[0];
});
const rosterLabel = computed(() => rosterField.value?.label || "学号");
const rosterLines = computed(() => draft.expectedEntries.split(/\r?\n/).map((line) => line.trim()).filter(Boolean));
const rosterCount = computed(() => rosterLines.value.length);
const rosterColumns = computed(() => rosterLines.value.some((line) => /\t|,|，/.test(line)));

// 从 Excel 复制多列时，挑出最像身份信息的那一列。
function keepRosterColumn() {
  const rows = rosterLines.value.map((line) => line.split(/\t|,|，/).map((cell) => cell.trim()));
  const width = Math.max(...rows.map((row) => row.length));
  const field = rosterField.value;
  const format = field ? detectFieldFormat(field.pattern) : null;
  let pattern: RegExp | null = null;
  try {
    pattern = field?.pattern ? new RegExp(field.pattern) : null;
  } catch {
    pattern = null;
  }
  const looksRight = (value: string) => {
    if (!value) return false;
    if (pattern) return pattern.test(value);
    if (format?.kind === "any" && /姓名|名字/.test(field?.label || "")) return new RegExp(fieldFormatPattern("chinese_name")).test(value);
    return /^\d{4,}$/.test(value);
  };
  let best = 0;
  let bestScore = -1;
  for (let column = 0; column < width; column += 1) {
    const score = rows.filter((row) => looksRight(row[column] || "")).length;
    if (score > bestScore) {
      best = column;
      bestScore = score;
    }
  }
  draft.expectedEntries = rows.map((row) => row[best] || "").filter((value) => value && (bestScore === 0 || looksRight(value))).join("\n");
  ElMessage.success(`已只保留${rosterLabel.value}，共 ${rosterLines.value.length} 人`);
}

// ---- 保存与关闭 ----

function takeSnapshot() {
  snapshot.value = JSON.stringify(toRaw(draft));
}

function isDirty() {
  return phase.value === "canvas" && JSON.stringify(toRaw(draft)) !== snapshot.value;
}

async function confirmDiscard() {
  if (!isDirty()) return true;
  return ElMessageBox.confirm("改动还没保存，确定不要了吗？", "放弃修改", {
    confirmButtonText: "不要了",
    cancelButtonText: "继续编辑",
    type: "warning",
    modalClass: "cpu-overlay-above-native-bar",
  }).then(() => true).catch(() => false);
}

async function beforeClose(done: () => void) {
  if (saving.value) return;
  if (await confirmDiscard()) done();
}

async function requestClose() {
  if (await confirmDiscard()) editorVisible.value = false;
}

function localProblem(): { message: string; item?: string; title?: boolean } | null {
  if (!draft.title.trim()) return { message: "先给任务起个名字", title: true };
  for (const field of draft.fields) {
    if (!field.label.trim()) return { message: "有一项填写信息还没起名字", item: `f${uid(field)}` };
    if (field.pattern) {
      try {
        new RegExp(field.pattern);
      } catch {
        return { message: `「${field.label}」的检查规则写得不对`, item: `f${uid(field)}` };
      }
    }
  }
  const labels = draft.fields.map((field) => field.label.trim());
  if (new Set(labels).size !== labels.length) return { message: "填写信息里有两项名字重复了" };
  for (const field of draft.surveyFields) {
    if (!field.label?.trim()) return { message: "有一个问题还没写内容", item: `q${uid(field)}` };
    if ((field.type === "single" || field.type === "multiple") && (field.options || []).filter((option) => option.trim()).length < 2) {
      return { message: `「${field.label}」至少要两个选项`, item: `q${uid(field)}` };
    }
  }
  return null;
}

async function save() {
  const problem = localProblem();
  if (problem) {
    ElMessage.warning(problem.message);
    if (problem.title) {
      titleError.value = true;
      bodyRef.value?.scrollTo({ top: 0, behavior: "smooth" });
      titleInput.value?.focus();
    } else if (problem.item) {
      activeItem.value = problem.item;
    }
    return;
  }
  for (const field of draft.surveyFields) {
    if (field.options) field.options = field.options.map((option) => option.trim()).filter(Boolean);
  }
  await saveTask();
}

const CONFIG_KIND = "cpu-filestore-config";

async function copyConfig() {
  const config = {
    kind: CONFIG_KIND,
    version: 1,
    fields: draft.fields,
    surveyFields: draft.surveyFields,
    fileRules: { allowedTypes: selectedTypes.value, maxSizeMb: draft.maxSizeMb, maxCount: draft.maxCount },
    renameTemplate: draft.renameTemplate,
    folderTemplate: draft.folderTemplate,
    expectedEntries: draft.expectedEntries,
  };
  try {
    await copyText(JSON.stringify(config, null, 2));
    ElMessage.success("配置已复制，可以粘到别的任务里");
  } catch {
    ElMessage.warning("复制失败，请稍后重试");
  }
}

async function pasteConfig() {
  const text = await ElMessageBox.prompt("把复制的配置粘贴到这里。会替换现在的填写信息、问题、文件要求、命名规则和名单。", "粘贴配置", {
    confirmButtonText: "应用",
    cancelButtonText: "取消",
    inputType: "textarea",
    inputPlaceholder: "{ \"kind\": \"cpu-filestore-config\", ... }",
    modalClass: "cpu-overlay-above-native-bar",
  }).then(({ value }) => String(value || "")).catch(() => null);
  if (text === null) return;
  let config: Record<string, any>;
  try {
    config = JSON.parse(text);
  } catch {
    ElMessage.error("这段内容不是有效的配置");
    return;
  }
  if (!config || config.kind !== CONFIG_KIND || !Array.isArray(config.fields) || !config.fields.length) {
    ElMessage.error("这段内容不是文件收集的配置");
    return;
  }
  draft.fields = cloneFields(config.fields);
  draft.surveyFields = cloneSurveyFields(Array.isArray(config.surveyFields) ? config.surveyFields : []);
  const rules = config.fileRules || {};
  draft.allowedTypes = parseTypeList(Array.isArray(rules.allowedTypes) ? rules.allowedTypes.join(",") : String(rules.allowedTypes || "")).join(",");
  draft.maxSizeMb = Math.min(100, Math.max(1, Number(rules.maxSizeMb) || 20));
  draft.maxCount = Math.min(20, Math.max(1, Math.round(Number(rules.maxCount) || 1)));
  if (typeof config.renameTemplate === "string" && config.renameTemplate.trim()) draft.renameTemplate = config.renameTemplate.trim().slice(0, 120);
  if (typeof config.folderTemplate === "string" && config.folderTemplate.trim()) draft.folderTemplate = config.folderTemplate.trim().slice(0, 120);
  if (typeof config.expectedEntries === "string") draft.expectedEntries = config.expectedEntries;
  pruneBranching();
  activeItem.value = null;
  ElMessage.success("配置已应用，记得保存");
}

async function onMore(command: string) {
  if (command.startsWith("template:")) {
    const option = templateOptions.value.find((item) => `template:${item.key}` === command);
    if (!option) return;
    const ok = await ElMessageBox.confirm(
      `会用「${option.label}」替换现在的填写信息、问题、文件要求和命名方式，任务名称和说明保留。`,
      "套用模板",
      { confirmButtonText: "套用", cancelButtonText: "取消", modalClass: "cpu-overlay-above-native-bar" },
    ).then(() => true).catch(() => false);
    if (ok) {
      applyTemplate(option.template);
      activeItem.value = null;
    }
    return;
  }
  if (command === "save-template") await saveTemplateFromDraft();
  if (command === "delete") await deleteTask();
}

function readAdvanced() {
  try {
    return localStorage.getItem(ADVANCED_KEY) === "1";
  } catch {
    return false;
  }
}

</script>

<style scoped lang="scss">
@use "../../../../styles/compact" as *;

.fs-ed { display: flex; height: 100%; flex-direction: column; background: var(--cpu-bg); color: var(--cpu-text); }

.fs-ed-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: calc(10px + var(--cpu-safe-area-inset-top, 0px)) 16px 10px 10px;
  border-bottom: 1px solid var(--cpu-border-soft);
  background: var(--cpu-card);
}
.fs-ed-head h2 { margin: 0; font-size: var(--cpu-fs-l); font-weight: 600; }
.fs-ed-head .el-button { margin: 0; }
.fs-ed-spacer { flex: 1; }
.fs-ed-advanced { display: inline-flex; align-items: center; gap: 6px; margin-right: 4px; color: var(--cpu-text-secondary); font-size: var(--cpu-fs-s); cursor: pointer; }
:global(.fs-ed-danger) { color: var(--cpu-danger) !important; }

.fs-ed-body { min-height: 0; flex: 1; overflow-y: auto; overscroll-behavior: contain; }

/* 第一步 */
.fs-compose { display: flex; width: min(680px, 100%); flex-direction: column; gap: 14px; margin: 0 auto; padding: 56px 20px 40px; }
.fs-compose h1 { margin: 0; font-size: var(--cpu-fs-xxl, 24px); font-weight: 700; }
.fs-compose > p { margin: 0; color: var(--cpu-text-secondary); font-size: var(--cpu-fs-m); line-height: 1.7; }
.fs-compose-box {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--cpu-border);
  border-radius: var(--cpu-radius-l);
  background: var(--cpu-card);
  box-shadow: var(--cpu-shadow-sm);
  transition: border-color 0.15s, box-shadow 0.15s;
}
.fs-compose-box:focus-within { border-color: var(--cpu-primary); box-shadow: 0 0 0 3px var(--cpu-primary-soft); }
.fs-compose-box.is-busy { opacity: 0.85; }
.fs-compose-box :deep(.el-textarea__inner) { padding: 4px; border: 0; background: transparent; box-shadow: none; font-size: var(--cpu-fs-l); line-height: 1.6; resize: none; }
.fs-compose-actions { display: flex; align-items: flex-end; gap: 12px; }
.fs-compose-examples { display: flex; min-width: 0; flex: 1; flex-wrap: wrap; gap: 6px; }
.fs-compose-examples button {
  max-width: 100%;
  padding: 4px 10px;
  border: 0;
  border-radius: var(--cpu-radius-pill);
  background: var(--cpu-surface-soft);
  color: var(--cpu-text-secondary);
  font: inherit;
  font-size: var(--cpu-fs-xs);
  text-align: left;
  cursor: pointer;
}
.fs-compose-examples button:hover { color: var(--cpu-primary); }
.fs-compose-actions .el-button { flex: 0 0 auto; margin: 0; }
.fs-compose-or { display: flex; align-items: center; gap: 12px; margin-top: 18px; color: var(--cpu-text-muted); font-size: var(--cpu-fs-s); }
.fs-compose-or::before,
.fs-compose-or::after { height: 1px; flex: 1; background: var(--cpu-border-soft); content: ""; }
.fs-compose-starts { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 10px; }
.fs-compose-start-wrap { position: relative; }
.fs-compose-start {
  display: flex;
  width: 100%;
  height: 100%;
  flex-direction: column;
  gap: 4px;
  padding: 12px 14px;
  border: 1px solid var(--cpu-border-soft);
  border-radius: var(--cpu-radius-l);
  background: var(--cpu-card);
  color: var(--cpu-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.fs-compose-start:hover { border-color: var(--cpu-primary); }
.fs-compose-start b { font-size: var(--cpu-fs-m); font-weight: 600; }
.fs-compose-start span { color: var(--cpu-text-muted); font-size: var(--cpu-fs-xs); line-height: 1.5; }
.fs-compose-start-delete { position: absolute; top: 6px; right: 6px; }

/* 第二步 */
.fs-ed-layout { display: grid; grid-template-columns: minmax(0, 1fr) 360px; align-items: start; gap: 20px; padding: 20px 24px 40px; }

.fs-page { display: flex; min-width: 0; flex-direction: column; gap: 12px; }
.fs-page-caption,
.fs-side-caption { display: flex; align-items: center; gap: 6px; margin: 0; color: var(--cpu-text-muted); font-size: var(--cpu-fs-xs); }
.fs-page-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 16px;
  border: 1px solid var(--cpu-border-soft);
  border-radius: var(--cpu-radius-l);
  background: var(--cpu-card);
  box-shadow: var(--cpu-shadow-sm);
}
.fs-page-hero { gap: 6px; padding: 18px 16px; }
.fs-page-title :deep(.el-textarea__inner),
.fs-page-desc :deep(.el-textarea__inner) { padding-left: 4px; background: transparent; box-shadow: none; }
.fs-page-title :deep(.el-textarea__inner:hover),
.fs-page-desc :deep(.el-textarea__inner:hover) { background: var(--cpu-surface-soft); }
.fs-page-title :deep(.el-textarea__inner:focus),
.fs-page-desc :deep(.el-textarea__inner:focus) { background: var(--cpu-card); box-shadow: 0 0 0 1px var(--cpu-primary) inset; }
.fs-page-title :deep(.el-textarea__inner) { resize: none; line-height: 1.5; color: var(--cpu-text); font-size: var(--cpu-fs-xl); font-weight: 700; }
.fs-page-title.is-error :deep(.el-textarea__inner) { box-shadow: 0 0 0 1px var(--cpu-danger) inset; }
.fs-page-error { margin: 0 4px; color: var(--cpu-danger); font-size: var(--cpu-fs-xs); }
.fs-page-desc :deep(.el-textarea__inner) { color: var(--cpu-text-secondary); font-size: var(--cpu-fs-m); line-height: 1.7; resize: none; }
.fs-page-chips { display: flex; flex-wrap: wrap; gap: 8px; padding: 4px 4px 0; }
.fs-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 12px;
  border: 1px solid var(--cpu-border);
  border-radius: var(--cpu-radius-pill);
  background: var(--cpu-card);
  color: var(--cpu-text-secondary);
  font: inherit;
  font-size: var(--cpu-fs-s);
  cursor: pointer;
}
.fs-chip:hover { border-color: var(--cpu-primary); color: var(--cpu-primary); }
.fs-chip.is-set { color: var(--cpu-text); }
.fs-chip-caret { font-size: 12px; opacity: 0.6; }
.fs-chip-dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
.fs-chip.is-open { border-color: color-mix(in srgb, var(--cpu-success) 40%, transparent); color: var(--cpu-success); }
.fs-chip.is-closed { color: var(--cpu-text-muted); }

.fs-deadline { display: flex; flex-direction: column; gap: 4px; }
.fs-deadline > button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 10px;
  border: 0;
  border-radius: var(--cpu-radius-m);
  background: transparent;
  color: var(--cpu-text);
  font: inherit;
  font-size: var(--cpu-fs-s);
  cursor: pointer;
}
.fs-deadline > button:hover { background: var(--cpu-surface-soft); }
.fs-deadline > button b { font-weight: 500; }
.fs-deadline > button span { color: var(--cpu-text-muted); font-size: var(--cpu-fs-xs); }
.fs-deadline > button.is-muted b { color: var(--cpu-text-secondary); font-weight: 400; }
.fs-deadline :deep(.el-date-editor) { width: 100%; margin: 4px 0; }

.fs-page-section-head { display: flex; flex-direction: column; gap: 2px; padding: 0 4px 4px; }
.fs-page-section-head h3 { margin: 0; font-size: var(--cpu-fs-l); font-weight: 600; }
.fs-page-section-head h3 small,
.fs-side-card h3 small { margin-left: 4px; color: var(--cpu-text-muted); font-size: var(--cpu-fs-xs); font-weight: 400; }
.fs-page-section-head p { margin: 0; color: var(--cpu-text-muted); font-size: var(--cpu-fs-xs); }
.fs-page-items { display: flex; flex-direction: column; gap: 4px; }
.fs-page-add { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 4px; color: var(--cpu-text-muted); font-size: var(--cpu-fs-s); }
.fs-page-add button {
  height: 28px;
  padding: 0 10px;
  border: 1px dashed var(--cpu-border);
  border-radius: var(--cpu-radius-pill);
  background: transparent;
  color: var(--cpu-text);
  font: inherit;
  font-size: var(--cpu-fs-s);
  cursor: pointer;
}
.fs-page-add button:hover { border-color: var(--cpu-primary); color: var(--cpu-primary); }
.fs-page-add-question {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 40px;
  border: 1px dashed var(--cpu-border);
  border-radius: var(--cpu-radius-m);
  background: transparent;
  color: var(--cpu-text-secondary);
  font: inherit;
  font-size: var(--cpu-fs-s);
  cursor: pointer;
}
.fs-page-add-question:hover { border-color: var(--cpu-primary); color: var(--cpu-primary); }

.fs-page-drop {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 22px 12px;
  border: 1.5px dashed var(--cpu-border);
  border-radius: var(--cpu-radius-m);
  background: var(--cpu-surface-soft);
  color: var(--cpu-text-muted);
  font-size: var(--cpu-fs-s);
}
.fs-page-drop .el-icon { font-size: 28px; }
.fs-page-rules { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 4px 4px 0; color: var(--cpu-text-secondary); font-size: var(--cpu-fs-m); line-height: 2; }
.fs-inline-pick {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 30px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--cpu-radius-m);
  background: var(--cpu-primary-soft);
  color: var(--cpu-primary);
  font: inherit;
  font-size: var(--cpu-fs-m);
  font-weight: 500;
  cursor: pointer;
}
.fs-inline-number { width: 88px; }
.fs-types { display: flex; flex-wrap: wrap; gap: 6px; }
.fs-type {
  height: 30px;
  padding: 0 12px;
  border: 1px solid var(--cpu-border);
  border-radius: var(--cpu-radius-pill);
  background: var(--cpu-card);
  color: var(--cpu-text);
  font: inherit;
  font-size: var(--cpu-fs-s);
  cursor: pointer;
}
.fs-type:hover { border-color: var(--cpu-primary); }
.fs-type.active { border-color: var(--cpu-primary); background: var(--cpu-primary); color: #fff; }
.fs-types-other { display: flex; width: 100%; gap: 6px; margin-top: 4px; }
.fs-types-other .el-button { margin: 0; }
.fs-mono :deep(input) { font-family: var(--cpu-font-mono); }

.fs-side { position: sticky; top: 0; display: flex; min-width: 0; flex-direction: column; gap: 12px; }
.fs-side-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px;
  border: 1px solid var(--cpu-border-soft);
  border-radius: var(--cpu-radius-l);
  background: var(--cpu-card);
}
.fs-side-card header { display: flex; flex-direction: column; gap: 2px; }
.fs-side-card h3 { margin: 0; font-size: var(--cpu-fs-m); font-weight: 600; }
.fs-side-card header p { margin: 0; color: var(--cpu-text-muted); font-size: var(--cpu-fs-xs); }
.fs-side-field { display: flex; flex-direction: column; gap: 6px; }
.fs-side-field > span { color: var(--cpu-text-secondary); font-size: var(--cpu-fs-s); }
.fs-side-field small { color: var(--cpu-text-muted); font-size: var(--cpu-fs-xs); line-height: 1.6; }
.fs-side-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.fs-side-actions .el-button { margin: 0; }
.fs-side-note { margin: 0; color: var(--cpu-text-muted); font-size: var(--cpu-fs-xs); }
.fs-roster-meta { display: flex; align-items: center; justify-content: space-between; color: var(--cpu-text-muted); font-size: var(--cpu-fs-xs); }
.fs-roster-meta .el-button { margin: 0; }

:global(.fs-editor .el-drawer__body) { padding: 0; }
:global(.fs-editor.el-drawer.btt) { border-radius: 0; }

@media (max-width: 1100px) {
  .fs-ed-layout { grid-template-columns: minmax(0, 1fr); }
  .fs-side { position: static; }
}

@include compact-layout {
  // 编辑器铺满屏幕，iOS 的悬浮标签栏盖在滚动区末尾，末尾要能滚到它上面。
  .fs-ed { --fs-ed-bottom: max(env(safe-area-inset-bottom, 0px), var(--cpu-ios-bottom-clearance, 0px)); }
  .fs-ed-head { gap: 4px; padding-right: 10px; }
  .fs-ed-head h2 { overflow: hidden; font-size: var(--cpu-fs-m); text-overflow: ellipsis; white-space: nowrap; }
  .fs-ed-head.is-canvas h2 { display: none; }
  .fs-ed-head .el-button.is-circle, .fs-ed-head :deep(.el-button.is-text) { width: 44px; min-height: 44px; padding: 0; }
  .fs-ed-advanced { white-space: nowrap; }
  .fs-compose { padding: 28px 16px calc(32px + var(--fs-ed-bottom)); }
  .fs-compose-actions { flex-direction: column; align-items: stretch; }
  .fs-ed-layout { padding: 12px 12px calc(32px + var(--fs-ed-bottom)); }
  .fs-page-card,
  .fs-side-card { padding: 12px; }
  // 16px 以下 iOS 会在聚焦时放大页面
  .fs-ed-body :deep(.el-input__inner),
  .fs-ed-body :deep(.el-textarea__inner) { font-size: var(--cpu-fs-l); }
}
</style>
