<template>
  <div class="at" :class="{ 'is-docked': docked, 'is-fresh': !current }">
    <!-- ================================================================ 侧栏 -->
    <aside v-if="docked || sideOpen" class="at-side" :class="{ 'is-overlay': !docked }" :role="docked ? undefined : 'dialog'" aria-label="任务">
      <div class="at-side-top">
        <div class="at-switch" role="tablist" aria-label="拾间AI">
          <button type="button" role="tab" aria-selected="false" @click="emit('close')">对话</button>
          <button type="button" role="tab" aria-selected="true" class="is-on">任务</button>
          <button type="button" role="tab" aria-selected="false" @click="emit('xiaojian')">拾小间</button>
        </div>
        <button v-if="!docked" type="button" class="at-icon-btn" aria-label="收起" @click="sideOpen = false"><SjIcon name="x" /></button>
      </div>

      <button type="button" class="at-side-new" :disabled="!options?.enabled" @click="openNew"><SjIcon name="plus" />新任务</button>

      <div class="at-side-list">
        <section v-if="options?.enabled">
          <h3>定时</h3>
          <div class="at-side-item is-sched" :class="{ 'is-off': !options.watch?.enabled }">
            <RouterLink class="at-side-open" to="/xiaojian" title="切到拾小间">
              <SjIcon name="bell" />
              <span class="at-sched-copy">
                <b>拾小间</b>
                <small>{{ proactiveText }}</small>
              </span>
            </RouterLink>
          </div>
          <div v-for="item in schedules" :key="item.id" class="at-side-item is-sched" :class="{ 'is-off': !item.enabled, 'is-active': openedSchedule?.id === item.id }">
            <button type="button" class="at-side-open" :title="item.goal" @click="openSchedule(item.id)">
              <SjIcon name="history" />
              <span class="at-sched-copy">
                <b>{{ item.goal }}</b>
                <small :class="{ 'is-warn': item.lastError }">{{ item.lastError ? "上次没跑成" : item.enabled ? `${item.when} · 下次 ${formatWhen(item.nextRunAt)}` : `${item.when} · 已停用` }}</small>
              </span>
            </button>
            <button type="button" class="at-side-tool" :aria-label="item.enabled ? '停用这个定时任务' : '启用这个定时任务'" :title="item.enabled ? '停用' : '启用'" :disabled="busy" @click="toggleSchedule(item)"><SjIcon :name="item.enabled ? 'pause' : 'play'" /></button>
          </div>
        </section>

        <section v-for="group in taskGroups" :key="group.label">
          <h3>{{ group.label }}</h3>
          <div v-for="task in group.items" :key="task.id" class="at-side-item" :class="{ 'is-active': current?.id === task.id }">
            <button type="button" class="at-side-open" :title="task.title || task.goal" @click="openTask(task.id)">
              <i class="at-mark" :class="markClass(task)" :aria-label="statusText(task)"></i>
              <span>{{ task.title || task.goal }}</span>
            </button>
            <button v-if="!isActive(task.status)" type="button" class="at-side-tool" aria-label="删除这个任务" title="删除" :disabled="busy" @click="removeTask(task)"><SjIcon name="trash" /></button>
          </div>
        </section>

        <p v-if="options?.enabled && !tasks.length && !schedules.length" class="at-side-empty">还没有任务</p>
      </div>

      <button v-if="options?.enabled" type="button" class="at-side-foot" @click="openSettings()">
        <i :class="options.key || options.platform ? 'is-ok' : 'is-off'"></i>
        <span>
          <b>{{ options.relay.name }}</b>
          <small>{{ footText }}</small>
        </span>
        <SjIcon name="gear" />
      </button>
    </aside>
    <div v-if="!docked && sideOpen" class="at-scrim" aria-hidden="true" @click="sideOpen = false"></div>

    <!-- ================================================================ 主区 -->
    <section class="at-main">
      <header class="at-head">
        <button v-if="!docked" type="button" class="at-icon-btn" aria-label="任务列表" @click="sideOpen = true"><SjIcon name="menu" /></button>
        <h2>{{ openedSchedule ? "定时任务" : current ? current.title || "任务" : "新任务" }}</h2>
        <span class="at-gap"></span>
        <button v-if="current && isActive(current.status) && localNodeOnline && nodeState" type="button" class="at-pill" @click="desktopNode.showBrowser">
          <i :class="{ 'is-live': nodeState.browsing }"></i>{{ nodeState.browsing ? "看它操作" : "AI 浏览器" }}
        </button>
        <span v-if="current && (isActive(current.status) || !lastAnswerKey)" class="at-usage" :title="usageTitle(current)">
          {{ usageText(current) }}
        </span>
        <button v-if="!docked && !current && options?.enabled" type="button" class="at-icon-btn" aria-label="设置" title="设置" @click="openSettings()"><SjIcon name="gear" /></button>
        <button v-if="!docked" type="button" class="at-icon-btn" aria-label="回到对话" title="回到对话" @click="emit('close')"><SjIcon name="ask" /></button>
      </header>

      <p v-if="loadError" class="at-stage at-plain" role="alert">{{ loadError }}<button type="button" class="at-link-btn" @click="reload">重试</button></p>
      <p v-else-if="!options" class="at-stage at-plain">正在读取…</p>
      <p v-else-if="!options.enabled" class="at-stage at-plain">任务功能暂未对你的账号开放。</p>

      <!-- ------------------------------------------------------------ 定时任务 -->
      <div v-else-if="openedSchedule" class="at-thread">
        <div class="at-thread-inner at-sched">
          <p class="at-sched-state" :class="{ 'is-off': !openedSchedule.enabled }">
            <SjIcon name="history" />{{ openedSchedule.enabled ? `${openedSchedule.when} · 下次 ${formatWhen(openedSchedule.nextRunAt)}` : `${openedSchedule.when} · 已停用` }}
          </p>
          <p v-if="openedSchedule.lastError" class="at-sched-error">上次没跑成：{{ openedSchedule.lastError }}</p>

          <form class="at-sched-form" @submit.prevent="saveSchedule">
            <label class="at-sched-field">
              <span>到点要做的事</span>
              <textarea v-model="schedDraft.goal" rows="4" maxlength="2000"></textarea>
            </label>
            <div class="at-sched-field">
              <span>什么时候</span>
              <div class="at-sched-when">
                <div class="at-seg" role="radiogroup" aria-label="重复">
                  <button type="button" role="radio" :aria-checked="schedDraft.kind === 'daily'" :class="{ 'is-on': schedDraft.kind === 'daily' }" @click="schedDraft.kind = 'daily'">每天</button>
                  <button type="button" role="radio" :aria-checked="schedDraft.kind === 'weekly'" :class="{ 'is-on': schedDraft.kind === 'weekly' }" @click="schedDraft.kind = 'weekly'">每周</button>
                </div>
                <input v-model="schedDraft.timeOfDay" type="time" aria-label="几点" />
              </div>
              <div v-if="schedDraft.kind === 'weekly'" class="at-sched-days" role="group" aria-label="每周哪几天">
                <button v-for="(name, index) in WEEKDAY_NAMES" :key="name" type="button" :aria-pressed="schedDraft.weekdays.includes(index + 1)" :class="{ 'is-on': schedDraft.weekdays.includes(index + 1) }" @click="toggleSchedDay(index + 1)">{{ name }}</button>
              </div>
            </div>
            <div class="at-sched-actions">
              <button type="submit" class="at-btn" :disabled="busy || !schedDirty || !schedValid">保存</button>
              <button type="button" class="at-btn is-quiet" :disabled="busy" @click="runScheduleNow">现在做一次</button>
              <button type="button" class="at-btn is-quiet" :disabled="busy" @click="toggleSchedule(openedSchedule)">{{ openedSchedule.enabled ? "停用" : "启用" }}</button>
              <span class="at-gap"></span>
              <button type="button" class="at-link-btn is-danger" :disabled="busy" @click="removeSchedule(openedSchedule)">删除</button>
            </div>
          </form>

          <section class="at-sched-runs">
            <h4>做过的</h4>
            <button v-for="task in scheduleRuns" :key="task.id" type="button" class="at-sched-run" @click="openTask(task.id)">
              <i class="at-mark" :class="markClass(task)" :aria-label="statusText(task)"></i>
              <span>{{ task.title || task.goal }}</span>
              <small>{{ formatWhen(task.createdAt) }}</small>
            </button>
            <p v-if="!scheduleRuns.length" class="at-set-note">{{ openedSchedule.lastRunAt ? "之前做过的记录已经清理掉了。" : "还没到点做过。" }}</p>
          </section>
        </div>
      </div>

      <template v-else>
        <!-- ---------------------------------------------------------- 新任务 -->
        <p v-if="!current && view === 'task'" class="at-stage at-plain">正在读取…</p>
        <div v-else-if="!current" class="at-stage">
          <h3 class="at-hello">交给拾间AI 一件事</h3>
        </div>

        <!-- ------------------------------------------------------------ 对话 -->
        <div v-else ref="threadRef" class="at-thread" aria-live="polite" @scroll.passive="onThreadScroll">
          <div class="at-thread-inner">
            <template v-for="item in items" :key="item.key">
              <div v-if="item.type === 'user'" class="at-msg is-user">
                <div class="at-bubble">{{ item.text }}</div>
              </div>

              <div v-else-if="item.type === 'work'" class="at-work" :class="{ 'is-live': item.live }">
                <details v-if="!item.live && item.tools > 0" class="at-fold">
                  <summary>{{ workSummary(item) }}<SjIcon name="chev" /></summary>
                  <ol class="at-rows">
                    <li v-for="step in item.rows" :key="step.seq" :class="rowClass(step)">
                      <p v-if="step.kind === 'note'">{{ step.label }}</p>
                      <template v-else>
                        <span class="at-row-mark"><SjIcon :name="rowIcon(step)" /></span>
                        <span class="at-row-copy">{{ step.label }}<em v-if="step.detail">{{ step.detail }}</em></span>
                      </template>
                    </li>
                  </ol>
                </details>
                <template v-else>
                  <details v-if="item.rows.length > LIVE_ROWS" class="at-fold">
                    <summary>前面 {{ item.rows.length - LIVE_ROWS }} 步<SjIcon name="chev" /></summary>
                    <ol class="at-rows">
                      <li v-for="step in item.rows.slice(0, -LIVE_ROWS)" :key="step.seq" :class="rowClass(step)">
                        <p v-if="step.kind === 'note'">{{ step.label }}</p>
                        <template v-else>
                          <span class="at-row-mark"><SjIcon :name="rowIcon(step)" /></span>
                          <span class="at-row-copy">{{ step.label }}<em v-if="step.detail">{{ step.detail }}</em></span>
                        </template>
                      </li>
                    </ol>
                  </details>
                  <ol class="at-rows">
                    <li v-for="step in item.rows.slice(-LIVE_ROWS)" :key="step.seq" :class="rowClass(step)">
                      <p v-if="step.kind === 'note'">{{ step.label }}</p>
                      <template v-else>
                        <span class="at-row-mark"><i v-if="step.status === 'running'" class="at-spin"></i><SjIcon v-else :name="rowIcon(step)" /></span>
                        <span class="at-row-copy">{{ step.label }}<em v-if="step.detail">{{ step.detail }}</em></span>
                      </template>
                    </li>
                  </ol>
                </template>
              </div>

              <article v-else-if="item.type === 'answer'" class="at-msg is-answer">
                <slot name="result" :text="item.text"></slot>
                <div class="at-msg-tools">
                  <button type="button" :aria-label="copiedKey === item.key ? '已复制' : '复制'" title="复制" @click="copyAnswer(item)"><SjIcon :name="copiedKey === item.key ? 'check' : 'copy'" /></button>
                  <button type="button" aria-label="下载成 Markdown 文件" title="下载" @click="downloadAnswer(item)"><SjIcon name="down" /></button>
                  <span class="at-msg-meta" :title="item.key === lastAnswerKey && !isActive(current.status) ? usageTitle(current) : undefined">AI 生成<template v-if="item.key === lastAnswerKey && !isActive(current.status)"> · {{ usageText(current) }}</template></span>
                </div>
                <div v-if="item.next.length && item.key === lastAnswerKey && !isActive(current.status) && current.status !== 'failed'" class="at-next" aria-label="接着可以做的事">
                  <button v-for="text in item.next" :key="text" type="button" :disabled="busy" @click="pickNext(text)">{{ text }}<SjIcon name="up2" /></button>
                </div>
              </article>

              <p v-else class="at-line">{{ item.text }}</p>
            </template>

            <div v-if="current.artifacts.length" class="at-files">
              <span>已存到电脑的工作文件夹</span>
              <ul>
                <li v-for="file in current.artifacts" :key="file.name"><SjIcon name="down" /><b>{{ file.name }}</b><small>{{ formatBytes(file.bytes) }}</small></li>
              </ul>
              <button v-if="localNodeOnline" type="button" class="at-link-btn" @click="desktopNode.openWorkspace">打开文件夹</button>
            </div>

            <!-- 正在做 -->
            <p v-if="isActive(current.status)" class="at-live">
              <i class="at-pulse"></i>
              <span>{{ liveText }}</span>
              <time>{{ elapsedText }}</time>
            </p>

            <!-- 停下来等你 -->
            <div v-else-if="current.status === 'paused'" class="at-card">
              <b>{{ statusText(current) }}</b>
              <p v-if="current.message">{{ current.message }}</p>
              <div class="at-card-actions">
                <template v-if="current.pauseReason === 'key'">
                  <button type="button" class="at-btn" @click="openSettings('key')">更换密钥</button>
                  <button type="button" class="at-btn is-quiet" :disabled="busy" @click="resume()">接着做</button>
                </template>
                <template v-else-if="current.pauseReason === 'balance'">
                  <a class="at-btn" :href="options.relay.topupUrl" target="_blank" rel="noopener" @click="openOutside($event, options.relay.topupUrl)">去充值<SjIcon name="out" /></a>
                  <button type="button" class="at-btn is-quiet" :disabled="busy" @click="resume()">充好了，接着做</button>
                </template>
                <template v-else-if="current.pauseReason === 'node'">
                  <button v-if="nodeState && !nodeState.enabled" type="button" class="at-btn" :disabled="nodeEnabling" @click="enableNode">{{ nodeEnabling ? "等你确认…" : "开启这台电脑的节点" }}</button>
                  <button v-else-if="nodeState && !localNodeConnecting" type="button" class="at-btn" @click="desktopNode.openSettings">去设置</button>
                  <span class="at-card-note">{{ nodeState && localNodeConnecting ? "正在连接这台电脑，连上后自动接着做" : "电脑连上后会自动接着做" }}</span>
                  <button type="button" class="at-btn is-quiet" :disabled="busy" @click="resume()">不等了，先做能做的</button>
                </template>
                <template v-else>
                  <span v-if="current.pauseReason === 'model'" class="at-card-note">在下面换一个模型再接着做</span>
                  <button type="button" class="at-btn" :disabled="busy" @click="resume()">接着做</button>
                </template>
              </div>
            </div>

            <div v-else-if="current.status === 'failed'" class="at-card">
              <b>没做成</b>
              <p>{{ current.message || "任务出错中断了。" }}</p>
              <div class="at-card-actions"><button type="button" class="at-btn" @click="openNew(current.goal)">用同样的要求再开一个</button></div>
            </div>

            <!-- 排着还没交给它的话 -->
            <div v-for="item in queuedItems" :key="item.key" class="at-msg is-user is-queued">
              <div class="at-bubble">{{ item.text }}</div>
              <small>{{ isActive(current.status) ? "排队中，它做完这一步就会看到" : "还没交给它，接着做时一起带上" }}</small>
            </div>
          </div>
        </div>

        <!-- ---------------------------------------------------------- 输入区 -->
        <div class="at-dock">
          <button v-if="current && awayFromEnd" type="button" class="at-to-end" aria-label="回到最新" title="回到最新" @click="scrollToEnd(true)"><SjIcon name="chevdown" /></button>

          <details v-if="current && plan.length && (isActive(current.status) || current.status === 'paused')" class="at-plan" :open="planOpen" @toggle="planOpen = ($event.target as HTMLDetailsElement).open">
            <summary>
              <SjIcon name="task" />
              <span>计划</span>
              <b>{{ planDone }}/{{ plan.length }}</b>
              <em v-if="!planOpen && planCurrent">{{ planCurrent }}</em>
              <SjIcon name="chev" />
            </summary>
            <ol>
              <li v-for="(entry, index) in plan" :key="index" :class="`is-${entry.state}`"><i><SjIcon v-if="entry.state === 'done'" name="check" /></i><span>{{ entry.text }}</span></li>
            </ol>
          </details>

          <div v-if="!sourceReady && !current" class="at-setup-hint">
            <span>任务用你自己在{{ options.relay.name }}的额度调用模型，先把密钥接上。</span>
            <button type="button" class="at-btn" @click="openSettings('key')">去接上</button>
          </div>

          <form class="at-composer" :class="{ 'is-disabled': composerDisabled }" @submit.prevent="submit" @click="focusComposer">
            <textarea
              ref="inputRef"
              v-model="draft"
              rows="1"
              maxlength="2000"
              enterkeyhint="send"
              :placeholder="placeholder"
              :disabled="composerDisabled"
              aria-label="给拾间AI 的任务"
              @input="resizeInput"
              @keydown="onInputKeydown"
            ></textarea>
            <div class="at-composer-row" @click.stop>
              <!-- 模型：点开是一整块面板 -->
              <button v-if="showModelChip" type="button" class="at-chip" :aria-expanded="menu === 'model'" :disabled="modelLocked" :title="modelLocked ? '任务进行中不能换模型' : '换模型'" @click="toggleMenu('model')"><span>{{ shownModel || "选模型" }}</span><em v-if="shownEffortLabel" class="at-chip-tag">{{ shownEffortLabel }}</em><SjIcon v-if="!modelLocked" name="chevdown" /></button>

              <span class="at-gap"></span>
              <button v-if="current && isActive(current.status)" type="button" class="at-send is-stop" aria-label="停止" title="停止" :disabled="stopping" @click="stopCurrent"><SjIcon name="stop" /></button>
              <button v-if="!current || !isActive(current.status) || draft.trim()" type="submit" class="at-send" :aria-label="sendLabel" :title="sendLabel" :disabled="!canSend"><SjIcon name="up" /></button>
            </div>
          </form>

          <p v-if="!current && limitNote" class="at-footnote is-note">{{ limitNote }}</p>
        </div>

        <div v-if="!current" class="at-examples">
          <button v-for="example in examples" :key="example" type="button" @click="useExample(example)">{{ example }}</button>
        </div>
        <div v-if="!current" class="at-fill"></div>
      </template>
    </section>

    <!-- ================================================================ 选模型 -->
    <div v-if="menu === 'model'" class="at-sheet-scrim" @click.self="menu = ''">
      <section class="at-sheet is-models" role="dialog" aria-label="选模型">
        <header>
          <h3>选模型</h3>
          <button type="button" class="at-icon-btn" aria-label="关闭" @click="menu = ''"><SjIcon name="x" /></button>
        </header>
        <label class="at-models-search"><SjIcon name="search" /><input v-model="modelQuery" type="search" placeholder="搜索模型" aria-label="搜索模型" /></label>
        <p v-if="modelPriceLegend && modelGroups.length" class="at-models-cap"><span>模型</span><span>{{ modelPriceLegend }}</span></p>
        <div ref="modelListRef" class="at-models" role="menu">
          <template v-for="group in modelGroups" :key="group.name">
            <p v-if="group.name" class="at-models-group">{{ group.name }}</p>
            <button v-for="id in group.models" :key="id" type="button" class="at-models-row" role="menuitemradio" :aria-checked="id === shownModel" :title="id" @click="pickModel(id)">
              <b>{{ id }}</b>
              <small v-if="modelPrice(id)">{{ modelPrice(id) }}</small>
              <i><SjIcon v-if="id === shownModel" name="check" /></i>
            </button>
          </template>
          <p v-if="!modelGroups.length" class="at-models-note">{{ modelsLoading ? "正在读取…" : modelsMessage || "没有找到" }}</p>
        </div>
        <div v-if="usingOwnKey && shownModel && models.includes(shownModel)" class="at-effort" aria-live="polite">
          <p><b>推理强度</b><span>{{ effortNote }}</span></p>
          <div v-if="shownEffortLevels.length" class="at-seg" role="radiogroup" aria-label="推理强度">
            <button type="button" role="radio" :aria-checked="!shownEffort" :class="{ 'is-on': !shownEffort }" :disabled="effortSaving" @click="pickEffort('')">自动</button>
            <button v-for="level in shownEffortLevels" :key="level" type="button" role="radio" :aria-checked="shownEffort === level" :class="{ 'is-on': shownEffort === level }" :disabled="effortSaving" @click="pickEffort(level)">{{ EFFORT_LABELS[level] }}</button>
          </div>
          <p v-else class="at-effort-empty">{{ effortDetecting.includes(shownModel) ? "正在检测这个模型认哪几档…" : "这个模型不能调推理强度，用它自己的默认。" }}</p>
          <p v-if="effortProblems[shownModel]" class="at-effort-problem">{{ effortProblems[shownModel] }}</p>
        </div>
        <footer class="at-models-foot">
          <p v-if="modelsMessage && modelGroups.length" class="is-warn">{{ modelsMessage }}</p>
          <p v-else-if="modelPriceNote"><b>{{ modelPriceNote.head }}</b>{{ modelPriceNote.rest }}</p>
          <div class="at-models-actions">
            <button type="button" class="at-link-btn" :disabled="modelsLoading" title="重新读取模型列表，并重新检测当前模型的推理强度" @click="refreshModels"><SjIcon name="repeat" />{{ modelsLoading ? "正在读取…" : "重新读取模型列表" }}</button>
            <span class="at-gap"></span>
            <button type="button" class="at-btn" @click="menu = ''">完成</button>
          </div>
        </footer>
      </section>
    </div>

  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import {
  AGENT_TASK_EFFORT_LABELS,
  agentTaskApi,
  readAgentTaskKeySource,
  followAgentTask,
  formatTokens,
  type AgentTask,
  type AgentTaskBalance,
  type AgentTaskEffort,
  type AgentTaskKeySource,
  type AgentTaskModelDetail,
  type AgentTaskOptions,
  type AgentTaskSchedule,
  type AgentTaskStep,
} from "@/api/agentTask";
import { getDesktopBridge } from "@/utils/clientInfo";
import { useDesktopNode } from "@/utils/desktopNode";
import { groupModels } from "@/utils/agentTaskModels";
import SjIcon from "./SjIcon.vue";

const props = defineProps<{
  /** 从通知点进来：直接打开这个任务。 */
  initialTaskId?: string;
  /** 设置面板里改过东西就加一：重新读选项。 */
  settingsVersion?: number;
  /** 宽屏：侧栏一直在；窄屏侧栏是抽屉。 */
  docked?: boolean;
}>();

const emit = defineEmits<{
  (event: "close"): void;
  /** 进行中的任务数变了，页面上的入口据此显示提示。 */
  (event: "active", count: number): void;
  /** 打开统一的设置面板；section 是先滚到哪一节。 */
  (event: "settings", section: "" | "proactive" | "key"): void;
  /** 切到拾小间。 */
  (event: "xiaojian"): void;
}>();

type PlanEntry = { text: string; state: "todo" | "doing" | "done" };
type Item =
  | { type: "user"; key: string; text: string; at: string }
  | { type: "work"; key: string; rows: AgentTaskStep[]; tools: number; live: boolean }
  | { type: "answer"; key: string; title: string; text: string; next: string[] }
  | { type: "line"; key: string; text: string };
type Menu = "" | "source" | "model" | "repeat" | "node";

/** 正在做的那一段最多露出几行，再早的折起来。 */
const LIVE_ROWS = 8;
const quiet = { suppressErrorMessage: true } as const;
const examples = [
  "排一份这两周的期末复习计划",
  "每天晚上把第二天的课发我",
  "查三家药企的校招截止时间",
];

const view = ref<"new" | "task">("new");
const sideOpen = ref(false);
const menu = ref<Menu>("");
const options = ref<AgentTaskOptions | null>(null);
const tasks = ref<AgentTask[]>([]);
const schedules = ref<AgentTaskSchedule[]>([]);
/** 普通的定时任务（“主动找我”不占名额）。 */
const plainSchedules = computed(() => schedules.value.filter((item) => !item.proactive));
const current = ref<AgentTask | null>(null);
const steps = ref<AgentTaskStep[]>([]);
const loadError = ref("");
const busy = ref(false);
const stopping = ref(false);
const draft = ref("");
const keySource = ref<AgentTaskKeySource>("own");
const model = ref("");
const models = ref<string[]>([]);
const modelQuery = ref("");
const modelListRef = ref<HTMLElement | null>(null);
/** 弹层上方地方不够：底下那段价钱说明收成一行，把高度让给列表。 */
const modelsMessage = ref("");
const modelsLoading = ref(false);
const keyStatus = ref<AgentTaskBalance | null>(null);
const modelDetails = ref<Record<string, AgentTaskModelDetail>>({});
const repeat = ref(false);
const repeatKind = ref<"daily" | "weekly">("daily");
const repeatDays = ref<number[]>([1, 2, 3, 4, 5]);
const repeatTime = ref("08:00");
/** 接着做时要换的模型；空着表示不换。 */
const resumeModel = ref("");
const planOpen = ref(false);
const copiedKey = ref("");
const awayFromEnd = ref(false);
const outsideNote = ref("");
const now = ref(Date.now());
const threadRef = ref<HTMLElement | null>(null);
const inputRef = ref<HTMLTextAreaElement | null>(null);

let follow: AbortController | null = null;
let listTimer = 0;
let clockTimer = 0;
let copiedTimer = 0;
let nodeSyncTimer = 0;
/** 做完时还排着话的任务，自动接着做过一次就不再自动。 */
const autoResumed = new Set<string>();

const isActive = (status: string) => status === "queued" || status === "running";

// ------------------------------------------------------------------ 这台电脑
// 页面开在新版桌面端里时，这台电脑的节点状态由桌面端直接给，不用等服务器那边的在线状态。
// 旧版桌面端和普通浏览器里 nodeState 一直是 null。
const nodeUnseen = ref(false);
const desktopNode = useDesktopNode((next, previous) => {
  // 节点刚连上或刚断开：服务器记的在线状态要重新读一次才跟着变
  const online = next.phase === "online";
  if (previous && (previous.phase === "online") === online) return;
  syncNodeOptions(online, 3);
});
const nodeState = desktopNode.state;
const nodeEnabling = desktopNode.enabling;
const localNodeOnline = computed(() => nodeState.value?.phase === "online");
// 桌面端说连上了、服务器还没认到的那一小会儿也算“正在连接”
const localNodeConnecting = computed(() => Boolean(nodeState.value?.enabled) && (nodeState.value?.phase === "connecting" || nodeState.value?.phase === "online"));
// 选项是后读到的（面板刚打开）：那时桌面端早就连上了，不会再有状态变化来触发核对，这里补上
const nodeMismatch = computed(() => Boolean(options.value) && localNodeOnline.value && !options.value?.node.online);
watch(nodeMismatch, (mismatch) => {
  if (mismatch) syncNodeOptions(true, 3);
  else nodeUnseen.value = false;
});

/** 服务器那边认到这台电脑可能比桌面端晚一拍，没对上就隔一会儿再读，最多几次。 */
function syncNodeOptions(online: boolean, attempts: number) {
  window.clearTimeout(nodeSyncTimer);
  if (!options.value || options.value.node.online === online) {
    nodeUnseen.value = false;
    return;
  }
  if (attempts <= 0) {
    // 桌面端说连上了，读了几次服务器都没认到：多半是桌面端登录的不是这个账号
    nodeUnseen.value = online;
    return;
  }
  nodeSyncTimer = window.setTimeout(() => {
    void loadOptions().catch(() => undefined).then(() => {
      if ((nodeState.value?.phase === "online") === online) syncNodeOptions(online, attempts - 1);
    });
  }, attempts === 3 ? 800 : 2500);
}

async function enableNode() {
  await desktopNode.enable();
}

// ------------------------------------------------------------------ 对话
const queuedSteps = computed(() => steps.value.filter((step) => step.kind === "user" && step.status === "running"));
const queuedItems = computed(() => queuedSteps.value.map((step) => ({ key: `q${step.seq}`, text: step.label })));

/** 最后一份成果：用量和“AI 生成”标在它下面，不再占顶栏和输入框下面的位置。 */
const lastAnswerKey = computed(() => {
  for (let index = items.value.length - 1; index >= 0; index -= 1) {
    const item = items.value[index];
    if (item.type === "answer") return item.key;
  }
  return "";
});

const items = computed<Item[]>(() => {
  const task = current.value;
  if (!task) return [];
  const list: Item[] = [];
  let work: AgentTaskStep[] = [];
  const flush = () => {
    if (!work.length) return;
    list.push({ type: "work", key: `w${work[0].seq}`, rows: work, tools: work.filter((step) => step.kind === "tool").length, live: false });
    work = [];
  };
  let sawUser = false;
  let sawAnswer = false;
  const last = steps.value[steps.value.length - 1];
  for (const step of steps.value) {
    if (step.kind === "plan") continue;
    if (step.kind === "user") {
      // 还排着的放到最后单独画
      if (step.status === "running") continue;
      flush();
      sawUser = true;
      list.push({ type: "user", key: `u${step.seq}`, text: step.label, at: step.at });
      continue;
    }
    if (step.kind === "answer") {
      flush();
      sawAnswer = true;
      list.push({ type: "answer", key: `a${step.seq}`, title: step.label, text: step.detail, next: [] });
      continue;
    }
    if (step.kind === "next") {
      // 成果后面跟着的“接着可以做的事”：挂到刚交的那份成果上
      const answer = list[list.length - 1];
      if (answer?.type === "answer") answer.next = parseNext(step.label);
      continue;
    }
    if (step.kind === "system") {
      if (step.label === "开始" || step.label === "完成") continue;
      // 现在正停在这儿的那句，下面的卡片会说
      if (step.status === "blocked") {
        if (step === last && task.status === "paused") continue;
        flush();
        list.push({ type: "line", key: `l${step.seq}`, text: step.label });
        continue;
      }
      if (step.label === "已停止") {
        flush();
        list.push({ type: "line", key: `l${step.seq}`, text: "已停止" });
        continue;
      }
    }
    work.push(step);
  }
  flush();
  // 这次改版之前开的任务没有记对话：拿目标和成果补上
  if (!sawUser) list.unshift({ type: "user", key: "goal", text: task.goal, at: task.createdAt });
  if (!sawAnswer && task.result) list.push({ type: "answer", key: "result", title: task.title, text: task.result, next: [] });
  const tail = list[list.length - 1];
  if (tail?.type === "work" && isActive(task.status)) tail.live = true;
  return list;
});

const plan = computed<PlanEntry[]>(() => {
  for (let index = steps.value.length - 1; index >= 0; index -= 1) {
    const step = steps.value[index];
    if (step.kind !== "plan") continue;
    try {
      const value = JSON.parse(step.label);
      if (Array.isArray(value)) return value.filter((entry) => entry && typeof entry.text === "string") as PlanEntry[];
    } catch { /* 不是 JSON 就当没有计划 */ }
    return [];
  }
  return [];
});
const planDone = computed(() => plan.value.filter((entry) => entry.state === "done").length);
const planCurrent = computed(() => plan.value.find((entry) => entry.state === "doing")?.text ?? plan.value.find((entry) => entry.state === "todo")?.text ?? "");

function workSummary(item: Extract<Item, { type: "work" }>) {
  const failed = item.rows.filter((step) => step.kind === "tool" && (step.status === "error" || step.status === "blocked")).length;
  return failed ? `做了 ${item.tools} 步，其中 ${failed} 步没成` : `做了 ${item.tools} 步`;
}

function rowClass(step: AgentTaskStep) {
  return [`is-${step.kind}`, `is-${step.status}`];
}

function rowIcon(step: AgentTaskStep) {
  if (step.kind === "system") return "info";
  if (step.status === "error" || step.status === "blocked") return "x";
  const tool = step.tool;
  if (tool === "notify_me") return "up";
  if (tool.startsWith("task_schedule_") || tool === "proactive_set") return "repeat";
  if (tool.startsWith("agenda_")) return "task";
  if (tool === "campus_knowledge_search") return "search";
  if (tool.startsWith("memory_")) return "lib";
  if (tool === "web_search") return "search";
  if (tool.startsWith("web_") || tool === "page_back") return "link";
  if (tool.startsWith("page_")) return "edit";
  if (tool === "doc_read" || tool === "file_read" || tool === "file_list") return "lib";
  if (tool === "file_save" || tool === "file_download") return "down";
  if (tool === "computer_run") return "term";
  if (tool === "computer_read" || tool === "computer_list") return "lib";
  if (tool === "computer_write") return "edit";
  return "check";
}

const liveText = computed(() => {
  const task = current.value;
  if (!task) return "";
  if (task.status === "queued") return "排队中，马上开始";
  const running = [...steps.value].reverse().find((step) => step.kind === "tool" && step.status === "running");
  return running ? "正在做这一步" : "正在想下一步";
});

const turnStartedAt = computed(() => {
  const task = current.value;
  if (!task) return 0;
  const users = items.value.filter((item) => item.type === "user") as Array<Extract<Item, { type: "user" }>>;
  const first = users.length > 1 ? users[users.length - 1].at : task.startedAt ?? task.createdAt;
  const time = new Date(first).getTime();
  return Number.isFinite(time) ? time : 0;
});
const elapsedText = computed(() => {
  if (!turnStartedAt.value) return "";
  const seconds = Math.max(0, Math.floor((now.value - turnStartedAt.value) / 1000));
  if (seconds < 60) return `${seconds} 秒`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} 分 ${seconds % 60} 秒`;
  return `${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分`;
});

// ------------------------------------------------------------------ 侧栏
function markClass(task: AgentTask) {
  if (isActive(task.status)) return "is-running";
  if (task.status === "paused") return "is-paused";
  if (task.status === "failed") return "is-failed";
  return "is-idle";
}

const taskGroups = computed(() => {
  const groups: Array<{ label: string; items: AgentTask[] }> = [];
  const add = (label: string, list: AgentTask[]) => { if (list.length) groups.push({ label, items: list }); };
  const waiting = tasks.value.filter((task) => task.status === "paused" && task.pauseReason !== "node");
  const going = tasks.value.filter((task) => isActive(task.status) || (task.status === "paused" && task.pauseReason === "node"));
  const rest = tasks.value.filter((task) => !waiting.includes(task) && !going.includes(task));
  const dayStart = new Date();
  dayStart.setHours(0, 0, 0, 0);
  const today = dayStart.getTime();
  const at = (task: AgentTask) => new Date(task.updatedAt).getTime();
  add("等你处理", waiting);
  add("进行中", going);
  add("今天", rest.filter((task) => at(task) >= today));
  add("昨天", rest.filter((task) => at(task) < today && at(task) >= today - 86_400_000));
  add("更早", rest.filter((task) => at(task) < today - 86_400_000));
  return groups;
});

const footText = computed(() => {
  const value = options.value;
  if (!value) return "";
  if (!value.key) return value.platform ? "站内线路（仅管理员）" : "还没接上，点这里填密钥";
  return keyStatusText.value || `密钥 ${value.key.hint}`;
});

// ------------------------------------------------------------------ 用量和价钱
function formatUsd(value: number) {
  if (value >= 100) return `$${Math.round(value)}`;
  if (value >= 0.01) return `$${value.toFixed(2)}`;
  return value > 0 ? `$${value.toFixed(4)}` : "$0";
}

function formatPrice(value: number) {
  return `$${Number(value.toFixed(value < 1 ? 3 : 2))}`;
}

/** 这次任务花了多少：中转站实际扣的优先，其次按标价估。 */
function costText(task: AgentTask) {
  if (task.keySource !== "own") return "";
  if (task.costUsd && task.costUsd > 0) return `约 ${formatUsd(task.costUsd)}`;
  if (task.listCostUsd && task.listCostUsd > 0) return `标价约 ${formatUsd(task.listCostUsd)}`;
  return "";
}

function usageText(task: AgentTask) {
  const text = `${formatTokens(task.usedTokens)} token`;
  const cost = costText(task);
  return cost ? `${text} · ${cost}` : text;
}

function usageTitle(task: AgentTask) {
  const source = task.keySource === "platform" ? "站内线路" : options.value?.relay.name ?? "中转站";
  const tokens = `${source} · ${task.model}。输入 ${formatTokens(task.inputTokens)}（其中命中缓存 ${formatTokens(task.cachedTokens)}），输出 ${formatTokens(task.outputTokens)}`;
  if (task.keySource !== "own") return tokens;
  const relayName = options.value?.relay.name ?? "中转站";
  if (task.costUsd && task.costUsd > 0) return `${tokens}。花费按${relayName}密钥额度的前后变化算，同一把密钥同时在别处用会算多`;
  if (task.listCostUsd && task.listCostUsd > 0) return `${tokens}。花费按${relayName}的标价估，实际以它按你密钥所在分组扣的为准`;
  return tokens;
}

/** 列表里每个模型后面的价钱（输入 / 输出）：认得出密钥所在分组时按那个分组的倍率折好。 */
function modelPrice(id: string) {
  const detail = modelDetails.value[id];
  const price = detail?.price;
  if (!price) return "";
  const ratio = detail.applied?.ratio ?? 1;
  if (price.input !== null && price.output !== null) return `${formatPrice(price.input * ratio)} / ${formatPrice(price.output * ratio)}`;
  if (price.perRequest !== null) return price.perRequest > 0 ? `${formatPrice(price.perRequest * ratio)} / 次` : "免费";
  return "";
}

/** 价钱那一列是什么：列表上方说一次，每行就不用重复“输入、输出”。 */
const modelPriceLegend = computed(() => {
  const shown = modelGroups.value.flatMap((group) => group.models).map((id) => modelDetails.value[id]).filter((detail) => detail?.price);
  if (!shown.length) return "";
  return shown.some((detail) => detail?.applied) ? "输入 / 输出，美元每百万 token，按你的密钥折算" : "输入 / 输出，美元每百万 token，标价";
});

function appliedGroupText(detail: AgentTaskModelDetail) {
  const applied = detail.applied;
  if (!applied) return "";
  const times = applied.ratio === 1 ? "按标价" : `标价的 ${applied.ratio} 倍`;
  if (applied.source === "key") return `密钥在“${applied.group}”分组，${times}`;
  if (applied.source === "recent") return `这把密钥上次用它走的是“${applied.group}”分组，${times}`;
  const highest = Math.max(...detail.groups.map((group) => group.ratio));
  const other = highest > applied.ratio ? `；不通时换到别的分组，最高 ${highest} 倍` : "";
  return `自动分组，先走“${applied.group}”，${times}${other}`;
}

/** 当前模型的价钱细节：第一句是价钱，后面是怎么算的。 */
const modelPriceNote = computed(() => {
  const detail = modelDetails.value[shownModel.value];
  const price = detail?.price;
  if (!price || !options.value) return null;
  const ratio = detail.applied?.ratio ?? 1;
  const parts: string[] = [];
  if (price.input !== null) parts.push(`输入 ${formatPrice(price.input * ratio)}`);
  if (price.output !== null) parts.push(`输出 ${formatPrice(price.output * ratio)}`);
  if (price.cacheRead !== null) parts.push(`命中缓存 ${formatPrice(price.cacheRead * ratio)}`);
  if (!parts.length && price.perRequest === null) return null;
  const base = parts.length ? parts.join(" · ") : price.perRequest ? `每次请求 ${formatPrice(price.perRequest * ratio)}` : "免费";
  const extra = parts.length && price.perRequest !== null ? ` · 另加每次请求 ${formatPrice(price.perRequest * ratio)}` : "";
  const head = `${shownModel.value}：${base}${extra}`;
  const varies = price.varies ? "长上下文或分时段价格不同" : "";
  const sentence = (list: string[]) => {
    const text = list.filter(Boolean).join("，");
    return text ? `${text}。` : "";
  };
  if (detail.applied) return { head, rest: sentence([varies]) + sentence([appliedGroupText(detail)]) };
  const ratios = [...new Set(detail.groups.map((group) => group.ratio))];
  const ratioText = ratios.length && ratios.some((value) => value !== 1)
    ? `再乘密钥所在分组的倍率（${ratios.length > 1 ? `${ratios[0]}–${ratios[ratios.length - 1]}` : ratios[0]}）`
    : "";
  return { head, rest: sentence([`${options.value.relay.name}标价`, varies, ratioText]) };
});

const keyStatusText = computed(() => {
  const status = keyStatus.value;
  if (!status) return "";
  const account = status.accountRemainingUsd ?? null;
  const own = status.keyRemainingUsd ?? null;
  const parts: string[] = [];
  if (status.unlimited) parts.push(account !== null ? `钱包余额约 ${formatUsd(account)}` : "密钥不限额");
  else if (own !== null && account !== null && Math.abs(own - account) >= 0.01) parts.push(`密钥额度剩约 ${formatUsd(own)}`, `钱包余额约 ${formatUsd(account)}`);
  else if (own !== null) parts.push(`密钥额度剩约 ${formatUsd(own)}`);
  else if (status.remainingUsd !== null) parts.push(`余额约 ${formatUsd(status.remainingUsd)}`);
  if (status.modelLimits?.length) parts.push(`只能用 ${status.modelLimits.length} 个模型`);
  return parts.join(" · ");
});

function statusText(task: AgentTask) {
  if (task.status === "queued") return "排队中";
  if (task.status === "running") return "正在做";
  if (task.status === "done") return "做完了";
  if (task.status === "failed") return "没做成";
  if (task.status === "stopped") return "已停止";
  if (task.pauseReason === "limit") return "先停下了";
  if (task.pauseReason === "key") return "密钥用不了，先停下了";
  if (task.pauseReason === "balance") return "余额不够，先停下了";
  if (task.pauseReason === "model") return "模型用不了，先停下了";
  if (task.pauseReason === "node") return "等电脑连上";
  return "先停下了";
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** 下一次什么时候跑：今天 / 明天 / 几月几日，加时间。 */
function formatWhen(iso: string) {
  const date = new Date(iso);
  const today = new Date();
  const days = Math.round((new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 86_400_000);
  const time = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  if (days === 0) return `今天 ${time}`;
  if (days === 1) return `明天 ${time}`;
  return `${date.getMonth() + 1} 月 ${date.getDate()} 日 ${time}`;
}

// ------------------------------------------------------------------ 输入区
const sourceReady = computed(() => {
  const value = options.value;
  if (!value) return false;
  return keySource.value === "platform" ? Boolean(value.platform) : Boolean(value.key && model.value);
});
const showModelChip = computed(() => {
  const task = current.value;
  if (task) return true;
  return keySource.value === "own" && Boolean(options.value?.key);
});
/** 任务进行中、站内线路的任务：模型换不了。 */
const modelLocked = computed(() => {
  const task = current.value;
  return Boolean(task && (isActive(task.status) || task.keySource !== "own" || task.status === "failed"));
});
const shownModel = computed(() => {
  const task = current.value;
  if (!task) return model.value;
  return modelLocked.value ? task.model : resumeModel.value || task.model;
});
/** 选模型的列表：按厂商分组，同一系列里新版本在前，出图模型不列。 */
const EFFORT_LABELS = AGENT_TASK_EFFORT_LABELS;
const effortSaving = ref(false);
/** 这次用自己的密钥（站内线路不调推理强度）。 */
const usingOwnKey = computed(() => Boolean(options.value?.key) && (current.value ? current.value.keySource !== "platform" : keySource.value !== "platform"));
const shownEffortLevels = computed<AgentTaskEffort[]>(() => modelDetails.value[shownModel.value]?.effortLevels ?? []);
const shownEffort = computed<AgentTaskEffort | "">(() => {
  const value = options.value?.key?.efforts?.[shownModel.value];
  return value && shownEffortLevels.value.includes(value) ? value : "";
});
const shownEffortLabel = computed(() => (usingOwnKey.value && shownEffort.value ? EFFORT_LABELS[shownEffort.value] : ""));

async function pickEffort(level: AgentTaskEffort | "") {
  const id = shownModel.value;
  const key = options.value?.key;
  if (!id || !key || effortSaving.value || shownEffort.value === level) return;
  effortSaving.value = true;
  const before = { ...(key.efforts ?? {}) };
  // 先改页面上的，失败再改回来
  const next = { ...before };
  if (level) next[id] = level;
  else delete next[id];
  key.efforts = next;
  try {
    const result = await agentTaskApi.setEffort(id, level, quiet);
    key.efforts = result.efforts;
  } catch {
    key.efforts = before;
  } finally {
    effortSaving.value = false;
  }
}

const modelGroups = computed(() => groupModels(models.value, modelDetails.value, { selected: shownModel.value, query: modelQuery.value }));
const composerDisabled = computed(() => current.value?.status === "failed");

const placeholder = computed(() => {
  const task = current.value;
  if (!task) return "想让它做什么？要定时就直接说，比如“每天晚上把第二天课表发我”";
  if (isActive(task.status)) return "再说一句，它做完这一步就会看到";
  if (task.status === "paused") return "可以补一句要求再接着做";
  if (task.status === "failed") return "这个任务没做成";
  return "接着说，让它补充或改一改";
});

const sendLabel = computed(() => {
  const task = current.value;
  if (!task) return repeat.value ? "保存定时任务" : "开始";
  return isActive(task.status) ? "发给它（排队）" : "发送";
});

const limitNote = computed(() => {
  const value = options.value;
  if (!value) return "";
  if (!repeat.value && value.openTasks >= value.maxOpenTasks) return `已有 ${value.openTasks} 个任务在进行，等一个做完再开`;
  if (repeat.value && plainSchedules.value.length >= value.maxSchedules) return `定时任务最多 ${value.maxSchedules} 个`;
  return "";
});

const canSend = computed(() => {
  const value = options.value;
  if (!value?.enabled || busy.value) return false;
  const text = draft.value.trim();
  const task = current.value;
  if (!task) {
    if (view.value !== "new" || text.length < 4 || !sourceReady.value) return false;
    if (repeat.value) return plainSchedules.value.length < value.maxSchedules && /^\d{2}:\d{2}$/u.test(repeatTime.value) && (repeatKind.value === "daily" || repeatDays.value.length > 0);
    return value.openTasks < value.maxOpenTasks;
  }
  if (task.status === "failed") return false;
  if (isActive(task.status)) return text.length > 0;
  return task.status === "paused" ? true : text.length > 0;
});

function toggleMenu(name: Menu) {
  menu.value = menu.value === name ? "" : name;
  if (menu.value === "model") {
    modelQuery.value = "";
    if (!models.value.length) void loadModels();
    void nextTick(revealSelectedModel);
  }
}

/** 打开模型列表时把当前选的那个滚到看得见的地方，连同它那一组的组名。 */
function revealSelectedModel() {
  const list = modelListRef.value;
  const row = list?.querySelector<HTMLElement>('[aria-checked="true"]');
  if (!list || !row) return;
  // 列表是定位容器，offsetTop 就是在列表里的位置
  const top = row.offsetTop;
  if (top + row.offsetHeight <= list.clientHeight) return;
  let header: Element | null = row.previousElementSibling;
  while (header && !header.classList.contains("at-models-group")) header = header.previousElementSibling;
  const headerTop = header instanceof HTMLElement ? header.offsetTop : top;
  list.scrollTop = top - headerTop + row.offsetHeight <= list.clientHeight ? headerTop : top - (list.clientHeight - row.offsetHeight) / 2;
}

function closeMenuOnOutside(event: PointerEvent) {
  if (!menu.value) return;
  const target = event.target as Element | null;
  if (target?.closest?.(".at-chipwrap, .at-sheet")) return;
  menu.value = "";
}

// 选了模型面板不关：下面的推理强度马上换成这个模型的档位，接着选；点“完成”、X、遮罩或按 Esc 才关
function pickModel(id: string) {
  if (current.value) resumeModel.value = id;
  else model.value = id;
}

function closeMenuOnEscape(event: KeyboardEvent) {
  if (event.key !== "Escape" || !menu.value) return;
  menu.value = "";
  event.stopPropagation();
}

// ------------------------------------------------------------------ 推理强度：档位从服务端来，没测过的模型现测
const EFFORT_FRESH_MS = 30 * 86_400_000;
const effortDetecting = ref<string[]>([]);
const effortProblems = ref<Record<string, string>>({});
const effortAsked = new Set<string>();

function effortDue(id: string) {
  const detail = modelDetails.value[id];
  if (!detail || detail.effortSource === "admin") return false;
  if (!detail.effortCheckedAt) return true;
  return Date.now() - Date.parse(detail.effortCheckedAt) > EFFORT_FRESH_MS;
}

async function detectEffort(id: string, force = false) {
  if (!id || !options.value?.key || !usingOwnKey.value || effortDetecting.value.includes(id)) return;
  if (!force && (effortAsked.has(id) || !effortDue(id))) return;
  effortAsked.add(id);
  effortDetecting.value = [...effortDetecting.value, id];
  try {
    const result = await agentTaskApi.detectEffort(id, force, quiet);
    const detail = modelDetails.value[id];
    if (detail) {
      modelDetails.value = {
        ...modelDetails.value,
        [id]: { ...detail, effortLevels: result.effortLevels, effortSource: result.effortSource, effortCheckedAt: result.effortCheckedAt },
      };
    }
    effortProblems.value = { ...effortProblems.value, [id]: result.problem ? `这次没测成：${result.problem}` : "" };
  } catch (error) {
    effortProblems.value = { ...effortProblems.value, [id]: error instanceof Error && error.message ? error.message : "这次没测成，稍后再试" };
  } finally {
    effortDetecting.value = effortDetecting.value.filter((item) => item !== id);
  }
}

const effortNote = computed(() => {
  const id = shownModel.value;
  const detail = modelDetails.value[id];
  const head = `${id} 想得越久越准，也越慢、越费 token。每个模型分开记。`;
  if (effortDetecting.value.includes(id) && detail?.effortLevels?.length) return `${head}正在重新检测档位…`;
  if (detail?.effortSource === "admin") return `${head}档位由管理员设定。`;
  if (detail?.effortSource === "probe" && detail.effortCheckedAt) {
    const at = new Date(detail.effortCheckedAt);
    return `${head}档位是 ${at.getMonth() + 1} 月 ${at.getDate()} 日实测的。`;
  }
  if (detail?.effortSource === "builtin") return `${head}档位按官方文档。`;
  return head;
});

// 面板开着、换到一个没测过的模型时自动测一次（测过且没过期的不测）
watch([() => menu.value, shownModel, () => models.value.length], ([open, id]) => {
  if (open === "model" && id && models.value.includes(id)) void detectEffort(id);
});

/** “重新读取模型列表”：列表和当前模型的档位一起重新拿。 */
async function refreshModels() {
  await loadModels(true);
  if (shownModel.value && models.value.includes(shownModel.value)) void detectEffort(shownModel.value, true);
}

function focusComposer() {
  inputRef.value?.focus();
}

function resizeInput() {
  const element = inputRef.value;
  if (!element) return;
  element.style.height = "auto";
  element.style.height = `${Math.min(208, Math.max(44, element.scrollHeight))}px`;
}

function onInputKeydown(event: KeyboardEvent) {
  if (event.key !== "Enter" || event.shiftKey || event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  if (canSend.value) void submit();
}

function useExample(example: string) {
  draft.value = example;
  void nextTick(() => { resizeInput(); focusComposer(); });
}

// ------------------------------------------------------------------ 读数据
function reportActive() {
  emit("active", tasks.value.filter((task) => isActive(task.status)).length);
}

function mergeTask(task: AgentTask) {
  const index = tasks.value.findIndex((item) => item.id === task.id);
  // 列表里不放成果正文
  const row = { ...task, result: "" };
  if (index >= 0) tasks.value[index] = row;
  else tasks.value.unshift(row);
  reportActive();
}

async function loadModels(fresh = false) {
  if (!options.value?.key || modelsLoading.value) return;
  modelsLoading.value = true;
  try {
    const result = await agentTaskApi.models(fresh, quiet);
    models.value = result.models;
    modelDetails.value = result.details ?? {};
    modelsMessage.value = result.message;
    // 服务端给的默认和页面上记着的不一样（默认模型换过）：没另选过的就跟着换
    const saved = options.value?.key;
    if (saved && result.model && saved.model !== result.model) {
      if (model.value === saved.model) model.value = result.model;
      saved.model = result.model;
    }
    if (!model.value || (result.models.length && !result.models.includes(model.value))) model.value = result.model;
  } catch {
    modelsMessage.value = "模型列表暂时读不到，稍后再试";
  } finally {
    modelsLoading.value = false;
    // 列表是开着面板时才读回来的：把选中的那个滚出来
    if (menu.value === "model") void nextTick(revealSelectedModel);
  }
}

async function loadBalance() {
  if (!options.value?.key) {
    keyStatus.value = null;
    return;
  }
  keyStatus.value = await agentTaskApi.balance(quiet).catch(() => null);
}

async function loadOptions() {
  const value = await agentTaskApi.options(quiet);
  options.value = value;
  if (!value.platform) keySource.value = "own";
  else if (!value.key) keySource.value = "platform";
  else keySource.value = readAgentTaskKeySource();
  if (value.key) {
    if (!model.value) model.value = value.key.model;
    void loadModels();
    void loadBalance();
  } else {
    models.value = [];
    model.value = "";
    keyStatus.value = null;
  }
}

async function loadList() {
  const [list, repeats] = await Promise.all([agentTaskApi.list(quiet), agentTaskApi.schedules(quiet)]);
  tasks.value = list.tasks;
  schedules.value = repeats.schedules;
  reportActive();
}

async function reload() {
  loadError.value = "";
  try {
    await Promise.all([loadOptions(), loadList()]);
  } catch (error) {
    loadError.value = error instanceof Error && error.message ? error.message : "任务读不到，稍后再试";
  }
}

// ------------------------------------------------------------------ 跟着任务
function stopFollow() {
  follow?.abort();
  follow = null;
}

const wait = (ms: number, signal: AbortSignal) => new Promise<void>((resolve) => {
  const timer = window.setTimeout(resolve, ms);
  signal.addEventListener("abort", () => { window.clearTimeout(timer); resolve(); }, { once: true });
});

function nearEnd() {
  const thread = threadRef.value;
  return !thread || thread.scrollHeight - thread.scrollTop - thread.clientHeight < 160;
}

function onThreadScroll() {
  awayFromEnd.value = !nearEnd();
}

async function scrollToEnd(force = false) {
  if (!force && !nearEnd()) return;
  await nextTick();
  const thread = threadRef.value;
  if (thread) thread.scrollTop = thread.scrollHeight;
  awayFromEnd.value = false;
}

function putStep(step: AgentTaskStep) {
  const index = steps.value.findIndex((item) => item.seq === step.seq);
  if (index >= 0) steps.value[index] = step;
  else {
    steps.value.push(step);
    // 进度流重连时可能乱序补到前面的，按序号排回去
    if (steps.value.length > 1 && steps.value[steps.value.length - 2].seq > step.seq) steps.value.sort((a, b) => a.seq - b.seq);
  }
}

/** 跟着任务的进展；任务停下后这条流会结束，等电脑重连的那种暂停隔一会儿再看一眼。 */
async function followTask(id: string) {
  stopFollow();
  const controller = new AbortController();
  follow = controller;
  let failures = 0;
  while (!controller.signal.aborted) {
    try {
      await followAgentTask(id, {
        onSnapshot: (detail) => {
          const stick = nearEnd();
          current.value = detail.task;
          steps.value = detail.steps;
          mergeTask(detail.task);
          void scrollToEnd(stick);
        },
        onTask: (task) => {
          const stick = nearEnd();
          current.value = task;
          mergeTask(task);
          if (stick) void scrollToEnd(true);
        },
        onStep: (step) => {
          const stick = nearEnd();
          putStep(step);
          // 任务自己设了、改了、删了定时任务：定时列表跟着变
          if (step.kind === "tool" && step.status === "done" && /^(?:task_schedule_(?:create|update|delete)|proactive_set)$/u.test(step.tool)) {
            void agentTaskApi.schedules(quiet).then((result) => { schedules.value = result.schedules; }).catch(() => undefined);
          }
          if (stick) void scrollToEnd(true);
        },
      }, controller.signal);
      failures = 0;
    } catch (error) {
      if (controller.signal.aborted) return;
      failures += 1;
      if (failures >= 6) {
        loadError.value = error instanceof Error && error.message ? error.message : "任务进度读不到，稍后再试";
        return;
      }
    }
    if (controller.signal.aborted) return;
    const task = current.value;
    if (!task) return;
    if (isActive(task.status)) await wait(Math.min(10_000, 1500 * (failures + 1)), controller.signal);
    else if (task.status === "paused" && task.pauseReason === "node") await wait(8000, controller.signal);
    else return;
  }
}

async function openTask(id: string) {
  openedScheduleId.value = "";
  view.value = "task";
  sideOpen.value = false;
  menu.value = "";
  current.value = tasks.value.find((task) => task.id === id) ?? null;
  steps.value = [];
  draft.value = "";
  loadError.value = "";
  resumeModel.value = "";
  // 已经停下的任务，计划默认收着
  planOpen.value = !current.value || isActive(current.value.status);
  awayFromEnd.value = false;
  void nextTick(resizeInput);
  void followTask(id);
}

function openNew(prefill?: unknown) {
  stopFollow();
  openedScheduleId.value = "";
  view.value = "new";
  sideOpen.value = false;
  menu.value = "";
  current.value = null;
  steps.value = [];
  draft.value = typeof prefill === "string" ? prefill : "";
  void loadOptions().catch(() => undefined);
  void nextTick(() => { resizeInput(); focusComposer(); });
}

// ------------------------------------------------------------------ 动作
function parseNext(label: string): string[] {
  try {
    const value: unknown = JSON.parse(label);
    if (!Array.isArray(value)) return [];
    return value.filter((entry): entry is string => typeof entry === "string" && entry.trim().length > 0).map((entry) => entry.trim()).slice(0, 4);
  } catch {
    return [];
  }
}

/** 点成果下面的建议：当成用户的下一句话接着做。 */
function pickNext(text: string) {
  if (busy.value) return;
  draft.value = text;
  void submit();
}

async function submit() {
  if (!canSend.value) return;
  const task = current.value;
  if (!task) return create();
  const text = draft.value.trim();
  if (!isActive(task.status)) return resume({ message: text });
  busy.value = true;
  try {
    const sent = await agentTaskApi.sendMessage(task.id, text, quiet);
    draft.value = "";
    void nextTick(resizeInput);
    // 进度流通常已经把这一句推过来了；没推到就自己先补上
    if (!steps.value.some((step) => step.seq === sent.seq)) putStep({ seq: sent.seq, kind: "user", tool: "", label: text, status: "running", detail: "", at: new Date().toISOString() });
    void scrollToEnd(true);
  } catch (error) {
    // 刚好做完停下了：改成接着做
    const latest = await agentTaskApi.get(task.id, quiet).catch(() => null);
    if (latest && current.value?.id === task.id) {
      current.value = latest.task;
      steps.value = latest.steps;
      mergeTask(latest.task);
      if (!isActive(latest.task.status) && latest.task.status !== "failed") {
        busy.value = false;
        return resume({ message: text });
      }
    }
    ElMessage.warning(error instanceof Error && error.message ? error.message : "没发出去，稍后再试");
  } finally {
    busy.value = false;
  }
}

async function create() {
  const value = options.value;
  if (!value) return;
  busy.value = true;
  const input = {
    goal: draft.value.trim(),
    tokenLimit: 0,
    keySource: keySource.value,
    ...(keySource.value === "own" && model.value !== value.key?.model ? { model: model.value } : {}),
  };
  try {
    if (repeat.value) {
      const { schedule } = await agentTaskApi.createSchedule({
        ...input,
        kind: repeatKind.value,
        timeOfDay: repeatTime.value,
        weekdays: repeatKind.value === "weekly" ? repeatDays.value : [],
      });
      schedules.value.push(schedule);
      draft.value = "";
      repeat.value = false;
      void nextTick(resizeInput);
      ElMessage.success(`定时任务已保存：${schedule.when}`);
    } else {
      const { task } = await agentTaskApi.create({ ...input, ...(keySource.value === "own" ? { model: model.value } : {}) });
      // 这次选了别的模型：记成默认，下次不用再选
      const saved = value.key;
      if (keySource.value === "own" && saved && saved.model !== model.value) {
        const chosen = model.value;
        void agentTaskApi.setModel(chosen, quiet).then(() => { saved.model = chosen; }).catch(() => undefined);
      }
      value.openTasks += 1;
      mergeTask(task);
      await openTask(task.id);
    }
  } catch {
    // 原因已经由请求层提示过
    void loadOptions().catch(() => undefined);
  } finally {
    busy.value = false;
  }
}

/** 接着做：可以带一句话、换模型。 */
async function resume(extra: { message?: string } = {}) {
  const task = current.value;
  if (!task || busy.value) return;
  const nextModel = task.keySource === "own" && resumeModel.value && resumeModel.value !== task.model ? resumeModel.value : "";
  busy.value = true;
  try {
    const detail = await agentTaskApi.resume(task.id, {
      message: extra.message ?? "",
      // 早先带着上限开的任务，接着做时一并去掉
      ...(task.tokenLimit > 0 ? { tokenLimit: 0 } : {}),
      ...(nextModel ? { model: nextModel } : {}),
    });
    current.value = detail.task;
    steps.value = detail.steps;
    mergeTask(detail.task);
    if (extra.message) draft.value = "";
    resumeModel.value = "";
    planOpen.value = true;
    void nextTick(resizeInput);
    void scrollToEnd(true);
    void followTask(task.id);
  } catch {
    // 同上
  } finally {
    busy.value = false;
  }
}

async function stopCurrent() {
  const task = current.value;
  if (!task || stopping.value) return;
  stopping.value = true;
  try {
    await agentTaskApi.stop(task.id);
    // 正在跑的那一步收尾后状态才会变，进度流会把最终状态推过来；这里兜底再读一次
    window.setTimeout(() => {
      if (current.value?.id === task.id && isActive(current.value.status)) {
        void agentTaskApi.get(task.id, quiet).then((detail) => {
          current.value = detail.task;
          steps.value = detail.steps;
          mergeTask(detail.task);
        }).catch(() => undefined);
      }
    }, 4000);
  } catch {
    // 同上
  } finally {
    stopping.value = false;
  }
}

async function removeTask(task: AgentTask) {
  if (busy.value) return;
  try {
    await ElMessageBox.confirm("删掉之后过程和成果都找不回来；已经存到电脑上的文件不受影响。", "删除这个任务", {
      confirmButtonText: "删除",
      cancelButtonText: "取消",
      type: "warning",
    });
  } catch {
    return;
  }
  busy.value = true;
  try {
    await agentTaskApi.remove(task.id);
    tasks.value = tasks.value.filter((item) => item.id !== task.id);
    reportActive();
    if (current.value?.id === task.id) openNew();
  } catch {
    // 同上
  } finally {
    busy.value = false;
  }
}

async function toggleSchedule(item: AgentTaskSchedule) {
  if (busy.value) return;
  busy.value = true;
  try {
    const { schedule } = await agentTaskApi.updateSchedule(item.id, { enabled: !item.enabled });
    schedules.value = schedules.value.map((entry) => (entry.id === schedule.id ? schedule : entry));
  } catch {
    // 同上
  } finally {
    busy.value = false;
  }
}

async function removeSchedule(item: AgentTaskSchedule) {
  if (busy.value) return;
  try {
    await ElMessageBox.confirm("以后不再自动开这个任务；已经做过的任务和成果都留着。", "删除这个定时任务", {
      confirmButtonText: "删除",
      cancelButtonText: "取消",
      type: "warning",
    });
  } catch {
    return;
  }
  busy.value = true;
  try {
    await agentTaskApi.removeSchedule(item.id);
    schedules.value = schedules.value.filter((entry) => entry.id !== item.id);
  } catch {
    // 同上
  } finally {
    busy.value = false;
  }
}

// ------------------------------------------------------------------ 设置
function openSettings(section: "" | "proactive" | "key" = "") {
  sideOpen.value = false;
  menu.value = "";
  emit("settings", section);
}

watch(() => props.settingsVersion, () => {
  model.value = "";
  void loadOptions().catch(() => undefined);
});

const proactiveText = computed(() => {
  const value = options.value?.watch;
  if (!value?.enabled) return "还没开始留意 · 点开看看";
  const level = { low: "少", normal: "适中", high: "多" }[value.level];
  return `${level} · ${value.useModel && options.value?.key ? "什么时候找你由 AI 判断" : "有变化就提醒"}`;
});

// ------------------------------------------------------------------ 定时任务详情
const WEEKDAY_NAMES = ["一", "二", "三", "四", "五", "六", "日"];
const openedScheduleId = ref("");
const openedSchedule = computed(() => schedules.value.find((item) => item.id === openedScheduleId.value) ?? null);
const schedDraft = ref({ goal: "", kind: "daily" as "daily" | "weekly", timeOfDay: "08:00", weekdays: [] as number[] });
const scheduleRuns = computed(() => {
  const id = openedScheduleId.value;
  return id ? tasks.value.filter((task) => task.scheduleId === id).slice(0, 20) : [];
});
const schedDirty = computed(() => {
  const item = openedSchedule.value;
  if (!item) return false;
  const draft = schedDraft.value;
  return draft.goal.trim() !== item.goal
    || draft.kind !== item.kind
    || draft.timeOfDay !== item.timeOfDay
    || (draft.kind === "weekly" && [...draft.weekdays].sort().join(",") !== [...item.weekdays].sort().join(","));
});
const schedValid = computed(() => {
  const draft = schedDraft.value;
  return draft.goal.trim().length >= 4 && /^\d{2}:\d{2}$/u.test(draft.timeOfDay) && (draft.kind === "daily" || draft.weekdays.length > 0);
});

function resetSchedDraft() {
  const item = openedSchedule.value;
  if (!item) return;
  schedDraft.value = { goal: item.goal, kind: item.kind, timeOfDay: item.timeOfDay, weekdays: [...item.weekdays] };
}

function openSchedule(id: string) {
  stopFollow();
  sideOpen.value = false;
  menu.value = "";
  current.value = null;
  steps.value = [];
  view.value = "new";
  openedScheduleId.value = id;
  resetSchedDraft();
}

function toggleSchedDay(day: number) {
  const days = schedDraft.value.weekdays;
  schedDraft.value.weekdays = days.includes(day) ? days.filter((item) => item !== day) : [...days, day].sort();
}

async function saveSchedule() {
  const item = openedSchedule.value;
  if (!item || busy.value || !schedDirty.value || !schedValid.value) return;
  busy.value = true;
  try {
    const draft = schedDraft.value;
    const { schedule } = await agentTaskApi.updateSchedule(item.id, {
      goal: draft.goal.trim(),
      kind: draft.kind,
      timeOfDay: draft.timeOfDay,
      weekdays: draft.kind === "weekly" ? draft.weekdays : [],
    });
    schedules.value = schedules.value.map((entry) => (entry.id === schedule.id ? schedule : entry));
    resetSchedDraft();
    ElMessage.success("改好了");
  } catch {
    // 原因已经由请求层提示过
  } finally {
    busy.value = false;
  }
}

/** 不等到点，现在照这个定时任务开一个任务。 */
async function runScheduleNow() {
  const item = openedSchedule.value;
  if (!item || busy.value) return;
  busy.value = true;
  try {
    const { task } = await agentTaskApi.create({
      goal: item.goal,
      tokenLimit: 0,
      keySource: item.keySource,
      ...(item.keySource === "own" && item.model ? { model: item.model } : {}),
    });
    mergeTask(task);
    openedScheduleId.value = "";
    await openTask(task.id);
  } catch {
    // 同上
  } finally {
    busy.value = false;
  }
}

/**
 * 去中转站的链接（注册、充值、建密钥）。在桌面客户端里交给系统浏览器开：
 * 那边有用户自己的登录状态和密码管理器，中转站的人机验证也只在正常浏览器里过得去。
 */
function openOutside(event: Event, url: string) {
  const open = getDesktopBridge()?.openExternalUrl;
  if (typeof open !== "function") return;
  event.preventDefault();
  open(url);
  outsideNote.value = "已经用系统浏览器打开。在那边办完，回到这里接着填。";
}

// ------------------------------------------------------------------ 成果
async function copyAnswer(item: Extract<Item, { type: "answer" }>) {
  try {
    await navigator.clipboard.writeText(item.text);
    copiedKey.value = item.key;
    window.clearTimeout(copiedTimer);
    copiedTimer = window.setTimeout(() => { copiedKey.value = ""; }, 1800);
  } catch {
    ElMessage.warning("复制没成功，可以手动选中复制");
  }
}

function downloadAnswer(item: Extract<Item, { type: "answer" }>) {
  const title = item.title || current.value?.title || "拾间AI 任务";
  const name = `${title.replace(/[\\/:*?"<>|\s]+/gu, " ").trim().slice(0, 40) || "拾间AI 任务"}.md`;
  const url = URL.createObjectURL(new Blob([item.text], { type: "text/markdown;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

watch(() => current.value?.status, (status, previous) => {
  const task = current.value;
  if (!task || !status) return;
  // 做完了：计划收起来，把地方让给成果
  if (previous && isActive(previous) && !isActive(status)) {
    planOpen.value = false;
    void loadOptions().catch(() => undefined);
  }
  // 做完的那一刻还排着话（没赶上交给它）：自动接着做一次
  if (status === "done" && queuedSteps.value.length && !autoResumed.has(task.id)) {
    autoResumed.add(task.id);
    void resume();
  }
});

onMounted(async () => {
  document.addEventListener("pointerdown", closeMenuOnOutside, true);
  document.addEventListener("keydown", closeMenuOnEscape);
  clockTimer = window.setInterval(() => {
    if (current.value && isActive(current.value.status)) now.value = Date.now();
  }, 1000);
  await reload();
  if (props.initialTaskId && tasks.value.some((task) => task.id === props.initialTaskId)) {
    void openTask(props.initialTaskId);
  } else {
    // 有正在做或等着处理的就直接打开它，省一步
    const active = tasks.value.find((task) => isActive(task.status)) ?? tasks.value.find((task) => task.status === "paused" && task.pauseReason !== "node");
    if (active) void openTask(active.id);
    else void nextTick(focusComposer);
  }
  listTimer = window.setInterval(() => {
    if (schedules.value.some((item) => item.enabled) || tasks.value.some((task) => isActive(task.status) || (task.status === "paused" && task.pauseReason === "node"))) {
      void loadList().catch(() => undefined);
    }
  }, 10_000);
});

onBeforeUnmount(() => {
  document.removeEventListener("pointerdown", closeMenuOnOutside, true);
  document.removeEventListener("keydown", closeMenuOnEscape);
  stopFollow();
  window.clearInterval(listTimer);
  window.clearInterval(clockTimer);
  window.clearTimeout(copiedTimer);
  window.clearTimeout(nodeSyncTimer);
});
</script>

<style scoped src="./agentTask.css"></style>
