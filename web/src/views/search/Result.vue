<template>
  <div
    class="sj sj-theme"
    :class="{
      'sj--embedded': embedded,
      'sj--docked': historyDocked,
      'is-fresh': auth.isLoggedIn && !messages.length,
      'is-composer-focused': composerFocused,
    }"
  >
    <aside
      v-if="auth.isLoggedIn && !tasksOpen && !xiaojianOpen && (historyDocked || historyOpen)"
      class="sj-side"
      :class="{ 'sj-side--overlay': !historyDocked }"
      :role="historyDocked ? undefined : 'dialog'"
      aria-label="历史对话"
    >
      <div v-if="!historyDocked" class="sj-side-head">
        <span class="sj-brand"><SparkMark /><b>拾间AI</b></span>
        <button v-if="!historyDocked" type="button" class="sj-icon-btn" aria-label="关闭历史对话" @click="historyOpen = false"><SjIcon name="x" /></button>
      </div>
      <div v-if="tasksAvailable" class="sj-switch" role="tablist" aria-label="拾间AI">
        <button type="button" role="tab" aria-selected="true" class="is-on">对话</button>
        <button type="button" role="tab" aria-selected="false" title="交给拾间AI 一件要做很多步的事" @click="openTasks">任务<em v-if="activeTaskCount">{{ activeTaskCount }}</em></button>
        <button type="button" role="tab" aria-selected="false" title="全天候替你留意，有事主动找你" @click="openXiaojian">拾小间</button>
      </div>
      <button type="button" class="sj-side-new" @click="startNewConversation()"><SjIcon name="plus" />新对话</button>
      <label v-if="sessions.length > 4" class="sj-side-search">
        <SjIcon name="search" />
        <input v-model="historyQuery" type="search" aria-label="搜索对话" placeholder="搜索" />
      </label>
      <div v-if="sessionGroups.length" class="sj-side-list">
        <section v-for="group in sessionGroups" :key="group.label">
          <h3>{{ group.label }}</h3>
          <div
            v-for="session in group.items"
            :key="session.id"
            class="sj-side-item"
            :class="{ 'is-active': session.id === activeSessionId }"
          >
            <form v-if="renamingId === session.id" class="sj-side-rename" @submit.prevent="finishRename">
              <input
                :ref="focusRename"
                v-model="renameDraft"
                maxlength="28"
                aria-label="对话名称"
                @blur="finishRename"
                @keydown.esc.prevent="renamingId = ''"
              />
            </form>
            <template v-else>
              <button type="button" class="sj-side-open" :title="session.title" @click="openConversation(session.id)">{{ session.title }}</button>
              <button type="button" class="sj-side-tool" aria-label="重命名" title="重命名" @click="startRename(session)"><SjIcon name="edit" /></button>
              <button type="button" class="sj-side-tool" aria-label="删除此对话" title="删除" @click="deleteConversation(session.id)"><SjIcon name="trash" /></button>
            </template>
          </div>
        </section>
      </div>
      <p v-else class="sj-side-empty">{{ historyQuery.trim() ? "没有找到" : "还没有对话" }}</p>
      <p class="sj-side-caption"><i :class="`is-${cloudSyncState}`"></i>{{ historyCaption }}</p>
    </aside>
    <transition name="sj-fade">
      <div v-if="auth.isLoggedIn && historyOpen && !historyDocked && !tasksOpen && !xiaojianOpen" class="sj-scrim" aria-hidden="true" @click="historyOpen = false"></div>
    </transition>

    <AgentTaskPanel
      v-if="tasksOpen"
      :key="initialTaskId"
      :initial-task-id="initialTaskId"
      :docked="historyDocked"
      :settings-version="settingsVersion"
      @close="closeTasks"
      @leave="leavePage"
      @active="activeTaskCount = $event"
      @settings="openSettings"
      @xiaojian="openXiaojian"
    >
      <template #result="{ text }">
        <div class="sj-markdown sj-prose" v-html="renderAssistantMarkdown(text)"></div>
      </template>
    </AgentTaskPanel>

    <XiaojianPanel
      v-else-if="xiaojianOpen && auth.isLoggedIn"
      :docked="historyDocked"
      :tasks-available="tasksAvailable"
      :settings-version="settingsVersion"
      @close="closeXiaojian"
      @leave="leavePage"
      @tasks="openTasks"
      @settings="openSettings"
    >
      <template #result="{ text }">
        <div class="sj-markdown sj-prose" v-html="renderAssistantMarkdown(text)"></div>
      </template>
    </XiaojianPanel>

    <section v-show="!tasksOpen && !xiaojianOpen" class="sj-main">
      <header class="sj-head">
        <template v-if="!historyDocked">
          <button v-if="!embedded" type="button" class="sj-icon-btn sj-exit" aria-label="返回" title="返回" @click="leavePage"><SjIcon name="back" /></button>
          <button type="button" class="sj-icon-btn" aria-label="查看历史对话" :disabled="!auth.isLoggedIn" @click="historyOpen = true"><SjIcon name="menu" /></button>
          <h1 class="sj-brand"><SparkMark /><b>拾间AI</b></h1>
        </template>
        <span class="sj-gap"></span>
        <button
          v-if="tasksAvailable && !historyDocked"
          type="button"
          class="sj-mode sj-tasks"
          :aria-label="activeTaskCount ? `任务，${activeTaskCount} 个正在进行` : '任务'"
          title="交给拾间AI 一件要做很多步的事"
          @click="openTasks"
        >
          <SjIcon name="task" /><span>任务</span><em v-if="activeTaskCount">{{ activeTaskCount }}</em>
        </button>
        <button v-if="tasksAvailable && !historyDocked" type="button" class="sj-icon-btn" aria-label="拾小间" title="拾小间：全天候替你留意" @click="openXiaojian"><SjIcon name="bell" /></button>
        <button v-if="auth.isLoggedIn" type="button" class="sj-icon-btn" aria-label="设置" title="设置" @click="openSettings()"><SjIcon name="gear" /></button>
        <button v-if="!historyDocked" type="button" class="sj-icon-btn" aria-label="新建对话" title="新建对话" :disabled="!messages.length" @click="startNewConversation"><SjIcon name="plus" /></button>
        <button v-if="embedded" type="button" class="sj-icon-btn" aria-label="在完整页面打开拾间AI" title="完整页面" @click="openFullPage"><SjIcon name="full" /></button>
        <button v-if="embedded" type="button" class="sj-icon-btn" aria-label="关闭拾间AI" @click="emit('close')"><SjIcon name="x" /></button>
      </header>

      <div v-if="!auth.isLoggedIn" class="sj-stage sj-gate">
        <h2 class="sj-hello"><SparkMark /><span>拾间AI</span></h2>
        <p>登录后即可开始对话，历史记录和每日额度会跟随账号同步。</p>
        <button type="button" class="sj-gate-btn" @click="goLogin">登录并继续</button>
      </div>

      <div v-else-if="!messages.length" class="sj-stage sj-welcome">
        <h2 class="sj-hello"><SparkMark /><span>{{ welcomeGreeting }}</span></h2>
        <AssistantToday :data="today" :busy="watchBusy" @ask="sendPrompt" @enable="setWatch(true)" @open="openTodayLink" />
      </div>

      <div
        v-else
        ref="conversationRef"
        class="sj-thread"
        aria-live="polite"
        @scroll.passive="handleConversationScroll"
        @wheel.passive="stopFollowing"
        @touchmove.passive="stopFollowing"
        @pointerdown.passive="stopFollowingOnScrollbar"
        @keydown="stopFollowingOnKey"
      >
        <div class="sj-thread-inner">
          <article v-for="message in messages" :key="message.id" class="sj-msg" :class="`sj-msg--${message.role}`">
            <template v-if="message.role === 'user'">
              <img v-if="messageThumbs[message.id]" class="sj-user-image" :src="messageThumbs[message.id]" alt="随问题发的图片" @click="openImageGallery([{ src: messageThumbs[message.id] }])" />
              <span v-else-if="message.imageText" class="sj-user-image-note"><SjIcon name="image" />图片</span>
              <div v-if="message.content && message.content !== IMAGE_ONLY" class="sj-user-bubble"><small v-if="message.about">{{ message.about }}</small>{{ message.content }}</div>
              <div class="sj-user-tools">
                <button type="button" :aria-label="copiedMessageId === message.id ? '已复制' : '复制问题'" title="复制" @click="copyMessage(message)"><SjIcon :name="copiedMessageId === message.id ? 'check' : 'copy'" /></button>
                <button v-if="message.id === lastUserMessageId && !assistantLoading" type="button" aria-label="修改问题" title="修改" @click="editLastQuestion"><SjIcon name="edit" /></button>
              </div>
            </template>
            <template v-else>
              <details v-if="!message.streaming && traceVisible(message)" class="sj-trace">
                <summary>{{ traceTitle(message) }}<SjIcon name="chev" /></summary>
                <ol><li v-for="step in message.steps" :key="step.id" :class="`is-${step.status}`">{{ step.label }}<em v-if="step.detail">{{ step.detail }}</em></li></ol>
                <p v-if="message.thought" class="sj-thought-full">{{ thoughtText(message) }}</p>
              </details>

              <ChemRich v-if="message.chem && message.content" class="sj-prose" :text="message.content" />
              <div
                v-else-if="message.content"
                class="sj-markdown sj-prose"
                :class="{ 'is-streaming': message.streaming }"
                v-html="renderAssistantMarkdown(message.content)"
              ></div>

              <div v-if="message.streaming" class="sj-live" role="status">
                <ol v-if="message.steps?.length" class="sj-live-steps">
                  <li v-for="step in doneSteps(message)" :key="step.id" :class="`is-${step.status}`"><SjIcon :name="step.status === 'done' ? 'check' : 'x'" /><span>{{ step.label }}<em v-if="step.detail">{{ step.detail }}</em></span></li>
                </ol>
                <div class="sj-live-now"><SparkMark class="is-busy" /><span>{{ message.streamStatus || "正在思考" }}<time v-if="liveSeconds >= 3">{{ liveSeconds }} 秒</time></span></div>
                <div v-if="message.thought && !message.content" class="sj-thought"><p>{{ thoughtText(message) }}</p></div>
              </div>

              <p v-if="message.chemProblems?.length" class="sj-chem-note">程序核对没有通过，机理图没有画出来：{{ message.chemProblems[0] }}</p>
              <ChemAnswer
                v-if="message.chem?.mechanism && !message.streaming"
                :mechanism="message.chem.mechanism"
                @context="useChemContext"
                @ready="followIfStuck"
              />

              <PersonalAgentCards
                v-if="!message.streaming && (message.proposals?.length || message.memoryChanges?.length)"
                :proposals="message.proposals"
                :proposal-states="message.proposalStates"
                :drafts="message.drafts"
                :memory-changes="message.memoryChanges"
                :streaming="message.streaming"
                @open-memories="memoriesOpen = true"
                @request-jwxt-reauth="openJwxtReauthFor(message)"
                @permissions-updated="(perms, retry) => handleInlinePermissionsUpdated(perms, retry, message)"
                @update-proposal-state="(idx, st) => updateMessageProposalState(message, idx, st)"
                @update-draft="(idx, draft) => updateMessageDraft(message, idx, draft)"
              />

              <div v-if="message.images?.length" class="sj-images">
                <button v-for="(image, index) in message.images" :key="image.url" type="button" :aria-label="`查看图片 ${index + 1}`" @click="openGeneratedImages(message.images || [], index)">
                  <img :src="image.url" :alt="image.alt" loading="lazy" />
                </button>
              </div>

              <div v-if="visibleLinks(message.actions).length" class="sj-actions">
                <button v-for="action in visibleLinks(message.actions)" :key="action.id" type="button" class="sj-action" @click="open(action)">
                  <span class="sj-action-icon"><AppIcon :legacy="action.icon" name="link" /></span>
                  <span class="sj-action-copy"><strong>{{ action.label }}</strong><small v-if="action.description">{{ action.description }}</small></span>
                  <SjIcon name="chev" />
                </button>
              </div>

              <div v-if="visibleLinks(message.sources).length" class="sj-sources">
                <template v-for="(source, index) in visibleLinks(message.sources)" :key="source.url">
                  <router-link v-if="source.url.startsWith('/')" :to="source.url" :title="source.title"><b>{{ index + 1 }}</b><span>{{ source.title }}</span></router-link>
                  <a v-else :href="source.url" :title="source.url" target="_blank" rel="noopener noreferrer nofollow"><b>{{ index + 1 }}</b><span>{{ source.title }}</span></a>
                </template>
              </div>

              <div v-if="!message.streaming && message.content" class="sj-msg-tools">
                <span v-if="message.chem?.mechanism && message.chem.source === 'ai'" class="sj-msg-note">AI 生成，未经审核<template v-if="(message.units ?? 0) > 1">，用了 {{ message.units }} 次</template></span>
                <span v-else-if="(message.units ?? 0) > 1" class="sj-msg-note">用了 {{ message.units }} 次</span>
                <span v-if="message.own" class="sj-msg-note" :title="ownUsageTitle(message.own)">{{ ownUsageText(message.own) }}</span>
                <button type="button" :aria-label="copiedMessageId === message.id ? '已复制' : '复制回答'" title="复制" @click="copyMessage(message)"><SjIcon :name="copiedMessageId === message.id ? 'check' : 'copy'" /></button>
                <template v-if="message.logId">
                  <button type="button" :aria-pressed="message.feedback === 'up'" aria-label="有帮助" title="有帮助" @click="rateMessage(message, 'up')"><SjIcon name="good" /></button>
                  <button type="button" :aria-pressed="message.feedback === 'down'" aria-label="没帮助" title="没帮助" @click="rateMessage(message, 'down')"><SjIcon name="bad" /></button>
                </template>
                <button v-if="message.id === lastAssistantMessageId && !assistantLoading" type="button" aria-label="重新回答" title="重新回答" :disabled="assistantQuotaExhausted" @click="rerunTurnFor(message.id, false, true)"><SjIcon name="repeat" /></button>
              </div>

              <div v-if="taskHandoffText && !message.streaming && message.id === lastAssistantMessageId" class="sj-handoff">
                <span>要连着做好几步的事，可以交给任务去做</span>
                <button type="button" @click="handOffToTask">交给任务做</button>
              </div>

              <div v-if="message.suggestions?.length && !message.streaming && message.id === lastAssistantMessageId" class="sj-followups">
                <button v-for="suggestion in message.suggestions" :key="suggestion" type="button" :disabled="assistantLoading || assistantQuotaExhausted" @click="sendPrompt(suggestion, message.chem ? { mode: 'chem' } : {})">{{ suggestion }}</button>
              </div>
            </template>
          </article>
        </div>
      </div>

      <div v-if="auth.isLoggedIn" class="sj-dock">
        <button v-if="messages.length && awayFromEnd" type="button" class="sj-to-end" aria-label="回到最新" title="回到最新" @click="scrollConversation(true, true)"><SjIcon name="chevdown" /></button>
        <div v-if="assistantError && !assistantLoading" class="sj-error" role="alert">
          <span>{{ assistantError }}</span>
          <button v-if="ownKeyFailed" type="button" @click="useSiteModelAndRetry">改用站内模型</button>
          <button type="button" @click="retryAssistant">重试</button>
        </div>
        <div
          class="sj-composer"
          :class="{ 'is-disabled': assistantQuotaExhausted }"
          @pointerdown.capture="captureConversationAnchor"
          @click="focusComposer"
          @dragover.prevent
          @drop.prevent="dropImage"
        >
          <div v-if="pendingImage || chemContext || editingId" class="sj-composer-top">
            <span v-if="pendingImage" class="sj-attach"><img :src="pendingImage.thumb" alt="要发送的图片" /><button type="button" aria-label="移除图片" @click.stop="pendingImage = null"><SjIcon name="x" /></button></span>
            <span v-if="chemContext" class="sj-chip"><span>{{ chemContext.label }}</span><button type="button" aria-label="不再追问这一处" @click.stop="chemContext = null"><SjIcon name="x" /></button></span>
            <span v-if="editingId" class="sj-chip"><span>修改上一个问题</span><button type="button" aria-label="取消修改" @click.stop="cancelEdit"><SjIcon name="x" /></button></span>
          </div>
          <textarea
            ref="composerRef"
            v-model="keywordInput"
            rows="1"
            :maxlength="MAX_QUESTION_CHARS"
            enterkeyhint="send"
            :placeholder="composerHint"
            :disabled="assistantQuotaExhausted"
            aria-label="给拾间AI发消息"
            @input="resizeComposer"
            @keydown="handleComposerKeydown"
            @paste="pasteImage"
            @focus="handleComposerFocus"
            @blur="handleComposerBlur"
          ></textarea>
          <div class="sj-composer-row">
            <button type="button" class="sj-icon-btn" aria-label="添加图片" title="拍照或添加图片" :disabled="assistantQuotaExhausted || imageBusy" @click.stop="fileRef?.click()"><SjIcon name="camera" /></button>
            <input ref="fileRef" type="file" accept="image/*" hidden @change="chooseImage" />
            <button
              v-if="chatKeyAvailable"
              type="button"
              class="sj-model-chip"
              :aria-expanded="modelSheetOpen"
              :title="ownKeyActive ? `用你的${chatOptions?.relay.name ?? '中转站'}密钥：${chatModel}` : '用拾间的额度；点开可以换成自己的密钥和模型'"
              @click.stop="modelSheetOpen = true"
            ><span>{{ ownKeyActive ? chatModel : "站内模型" }}</span><em v-if="ownKeyActive && chatEffortLabel">{{ chatEffortLabel }}</em><SjIcon name="chevdown" /></button>
            <span class="sj-gap"></span>
            <span v-if="keywordInput.length >= MAX_QUESTION_CHARS - 200" class="sj-quota">{{ keywordInput.length }}/{{ MAX_QUESTION_CHARS }}</span>
            <span
              v-else-if="assistantQuota && !ownKeyActive"
              class="sj-quota"
              :class="{ 'is-empty': assistantQuotaExhausted }"
              :title="`Lv.${assistantQuota.level} ${assistantQuota.levelName} · 今日已用 ${assistantQuota.used} 次 · 点数 ${assistantQuota.points}`"
            >{{ quotaLabel }}</span>
            <button v-if="assistantLoading" type="button" class="sj-send is-stop" aria-label="停止生成" title="停止生成" @click.stop="stopAssistant"><SjIcon name="stop" /></button>
            <button v-else type="button" class="sj-send" aria-label="发送" title="发送（Enter）" :disabled="!canSend" @click.stop="submitSearch()"><SjIcon name="up" /></button>
          </div>
        </div>
        <p class="sj-footnote">内容由 AI 生成，请注意甄别</p>
      </div>

      <div v-if="auth.isLoggedIn && !messages.length" class="sj-prompts">
        <button v-for="prompt in welcomePrompts" :key="prompt" type="button" class="sj-prompt" :disabled="assistantQuotaExhausted" @click="sendPrompt(prompt)">{{ prompt }}</button>
      </div>
      <p v-if="auth.isLoggedIn && !messages.length" class="sj-privacy">
        <template v-if="today?.watch.enabled">拾小间在替你留意（{{ watchLevelName }}）。<button type="button" @click="openXiaojian">打开拾小间</button><br /></template>
        <template v-if="personalModeOn">只在你提问时读取你授权的 {{ enabledScopeCount }} 项数据。<button type="button" @click="permissionsOpen = true">管理授权</button></template>
        <template v-else-if="agentStateLoaded">个人模式已关，不会读取你的课表、成绩等个人数据。<button type="button" @click="openPersonalMode">开启个人模式</button></template>
        <a href="/privacy.html#ai" target="_blank" rel="noopener noreferrer">隐私说明</a>
      </p>
    </section>

    <RelayModelSheet
      v-if="modelSheetOpen && chatOptions"
      floating
      :ctl="chatRelay"
      :selected="ownKeyActive ? chatModel : ''"
      :show-effort="ownKeyActive"
      :hide-list="!ownKeyActive"
      @pick="pickChatModel"
      @close="modelSheetOpen = false"
    >
      <template #top>
        <div class="sj-source">
          <div class="sj-seg" role="radiogroup" aria-label="对话用谁的额度">
            <button type="button" role="radio" :aria-checked="!ownKeyActive" :class="{ 'is-on': !ownKeyActive }" @click="setChatKeySource('site')">站内模型</button>
            <button type="button" role="radio" :aria-checked="ownKeyActive" :class="{ 'is-on': ownKeyActive }" @click="setChatKeySource('own')">我的{{ chatOptions.relay.name }}密钥</button>
          </div>
          <p v-if="!ownKeyActive">用拾间的额度，每问一次算一次，模型由拾间安排。</p>
          <p v-else>用你自己在{{ chatOptions.relay.name }}的额度和下面选的模型，不扣拾间额度；对话、任务、拾小间用同一个模型。</p>
          <p v-if="chatKeySource === 'own' && !chatOptions.key" class="is-warn">还没有填{{ chatOptions.relay.name }}密钥。<button type="button" @click="openKeySettings">去填密钥</button></p>
        </div>
      </template>
    </RelayModelSheet>

    <AssistantSettings
      v-if="auth.isLoggedIn && settingsOpen"
      :section="settingsSection"
      :personal="{ on: personalModeOn, scopes: enabledScopeCount, memories: agentMemories.length }"
      :in-xiaojian="xiaojianOpen"
      @close="settingsOpen = false"
      @changed="onSettingsChanged"
      @personal="onSettingsPersonal"
    />

    <PersonalAgentDrawers
      v-if="auth.isLoggedIn"
      v-model:permissions-open="permissionsOpen"
      v-model:memories-open="memoriesOpen"
      :permissions="agentPermissions"
      :memories="agentMemories"
      :consent-required="consentRequired"
      @update:permissions="agentPermissions = $event"
      @update:memories="agentMemories = $event"
      @request-consent="requestConsent"
    />

    <PersonalAgentConsentDialog
      v-if="auth.isLoggedIn"
      v-model="consentOpen"
      :permissions="agentPermissions"
      :version="consentVersion"
      @decided="handleConsentDecided"
    />

    <!-- 对话框要先挂上再打开：el-dialog 只在 modelValue 由假变真时触发 open，恢复流程靠它启动。 -->
    <JwxtReauthDialog
      v-if="auth.isLoggedIn"
      v-model="reauthDialogOpen"
      @restored="handleJwxtDialogRestored"
    />
  </div>
</template>

<script setup lang="ts">
import AppIcon from "@/components/common/AppIcon.vue";
import { computed, defineAsyncComponent, h, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { ElMessage } from "element-plus";
import {
  AgentRunGone,
  AgentStreamLost,
  JwxtSilentReauthSignal,
  OwnKeyChatError,
  type OwnChatUsage,
  searchApi,
  type AssistantToday as AssistantTodayData,
  type CampusAssistantAction,
  type CampusAssistantConversation,
  type CampusAssistantGeneratedImage,
  type CampusAssistantMessage,
  type CampusAssistantQuota,
  type CampusAssistantSource,
  type OrganicChemContext,
  type OrganicMechanism,
  type PersonalAgentResponse,
  type PersonalAgentStreamOptions,
  type PersonalAgentMemory,
  type PersonalAgentMemoryChange,
  type PersonalAgentPermissions,
  type PersonalAgentProposal,
  type PersonalAgentStep,
} from "@/api/search";
import { useAgendaStore } from "@/stores/agenda";
import { useAuthStore } from "@/stores/auth";
import { useJwxtStore } from "@/stores/jwxt";
import { useSiteStore } from "@/stores/site";
import PersonalAgentCards from "@/views/search/PersonalAgentCards.vue";
import AssistantToday from "@/views/search/AssistantToday.vue";
import SjIcon from "@/views/search/SjIcon.vue";
import PersonalAgentDrawers from "@/views/search/PersonalAgentDrawers.vue";
import { agentTaskApi, formatTokens, type AgentTaskOptions } from "@/api/agentTask";
import RelayModelSheet from "@/views/search/RelayModelSheet.vue";
import { formatUsd, useRelayModels } from "@/views/search/useRelayModels";
import PersonalAgentConsentDialog from "@/views/search/PersonalAgentConsentDialog.vue";
import JwxtReauthDialog from "@/components/jwxt/JwxtReauthDialog.vue";
import { getFormFactor } from "@/utils/formFactor";
import { isForumDestination } from "@/utils/nativeForumVisibility";
import { mergeAssistantHistorySessions } from "@/utils/assistantHistorySync";
import { compressImageFile } from "@/utils/imageUpload";
import { openImageGallery } from "@/utils/imageViewer";
import { renderMarkdown } from "@/utils/markdown";
import { normalizeAiTextControlEscapes } from "@/utils/markdownNormalize";

// 机理的引擎和播放器只在真的要画机理时才下载
const ChemAnswer = defineAsyncComponent(() => import("@/views/search/chem/ChemAnswer.vue"));
const ChemRich = defineAsyncComponent(() => import("@/views/search/chem/ChemRich.vue"));
const AgentTaskPanel = defineAsyncComponent(() => import("@/views/search/AgentTaskPanel.vue"));
const AssistantSettings = defineAsyncComponent(() => import("@/views/search/AssistantSettings.vue"));
const XiaojianPanel = defineAsyncComponent(() => import("@/views/search/XiaojianPanel.vue"));

const { embedded = false } = defineProps<{
  embedded?: boolean;
}>();
const emit = defineEmits<{
  close: [];
}>();

type ConversationMessage = CampusAssistantMessage & {
  id: number;
  actions?: CampusAssistantAction[];
  suggestions?: string[];
  images?: CampusAssistantGeneratedImage[];
  sources?: CampusAssistantSource[];
  steps?: PersonalAgentStep[];
  proposals?: PersonalAgentProposal[];
  proposalStates?: Record<number, "pending" | "applied" | "dismissed">;
  /** 用户在卡片里改过的草稿，按提案序号存。 */
  drafts?: Record<number, unknown>;
  memoryChanges?: PersonalAgentMemoryChange[];
  streaming?: boolean;
  streamStatus?: string;
  /** 有机机理：模型写的中间体，箭头在浏览器里推。 */
  chem?: { source: "library" | "ai"; mechanism: OrganicMechanism | null };
  /** 核对没过、没能画出来的原因。 */
  chemProblems?: string[];
  /** 模型的思考摘要，只存本机。 */
  thought?: string;
  /** 从提问到开始写回答用了多久（毫秒）。 */
  thinkMs?: number;
  /** 这次扣了几次。 */
  units?: number;
  /** 用自己的密钥回答的：模型、token 和按标价估的花费。 */
  own?: OwnChatUsage;
  logId?: number | null;
  feedback?: "up" | "down";
  /** 用户消息：随问题发的图片转成的文字、点了播放器里的哪一处、用的模式。 */
  imageText?: string;
  about?: string;
  chemContext?: OrganicChemContext;
  mode?: "auto" | "chem";
  /** 这个问题的回答还在服务端跑；离开再回来凭编号接上。 */
  run?: { id: string; at: number };
};

/** 一次提问除文字以外的内容。 */
type TurnOptions = {
  mode?: "auto" | "chem" | "follow";
  image?: { data: string; thumb: string } | null;
  chemContext?: { context: OrganicChemContext; label: string } | null;
  skipLibrary?: boolean;
  retriedAfterRecover?: boolean;
  /** 接上后台已经在跑的那次，不重新问。 */
  resumeRun?: { id: string; at: number };
};

type ConversationSession = {
  id: string;
  title: string;
  updatedAt: number;
  messages: ConversationMessage[];
};

const HISTORY_KEY = "campus-assistant-history:v1";
const ACTIVE_HISTORY_KEY = "campus-assistant-active:v1";
const DELETED_HISTORY_KEY = "campus-assistant-deleted:v1";
const LEGACY_HISTORY_OWNER_KEY = "campus-assistant-history-owner:v1";
const NEW_SESSION_SENTINEL = "__new__";
const MAX_SESSIONS = 20;
const MAX_MESSAGES_PER_SESSION = 60;
const MAX_LOCAL_TOMBSTONES = 500;
const MAX_QUESTION_CHARS = 2000;
/** 只发图片没写字时，消息正文用它占位（云端要求正文非空）。 */
const IMAGE_ONLY = "[图片]";
const MAX_HISTORY_ENTRY_CHARS = 8000;

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const jwxtStore = useJwxtStore();
const agendaStore = useAgendaStore();
function visibleLinks<T extends { url: string }>(links?: T[]): T[] {
  return (links || []).filter((link) => !auth.forumHidden || !isForumDestination(link.url));
}

const permissionsOpen = ref(false);
const memoriesOpen = ref(false);
const reauthDialogOpen = ref(false);
/** 哪条回答下的卡片打开了教务登录框，登录成功后重问那一条。 */
let reauthMessageId: number | null = null;
/** 授权状态从服务器读到之前不显示个人模式相关的内容，免得先闪一下默认值。 */
const agentStateLoaded = ref(false);
// 任务：只在完整页面里露出入口，悬浮窗太小放不下
const tasksAvailable = ref(false);
/** 任务是第二个模式，地址是 /search?mode=tasks：手机上的返回手势、浏览器后退都能退回对话。 */
const tasksOpen = computed(() => !embedded && route.name === "search" && route.query.mode === "tasks");
/** iOS 壳把 /search 拦成原生 AI，网页版拾间AI 在那边走 /search/ai。 */
function searchPath() {
  return route.path.startsWith("/search/ai") || document.documentElement.hasAttribute("data-cpu-ios-next") ? "/search/ai" : "/search";
}
/** 拾小间是拾间AI 里的第三个模式，地址是 /xiaojian（同一个页面组件）。 */
const xiaojianOpen = computed(() => !embedded && route.name === "xiaojian");
/** 从站内通知点进来要直接打开的任务。 */
const initialTaskId = ref("");
const activeTaskCount = ref(0);
const agentPermissions = ref<PersonalAgentPermissions>({
  enabled: true,
  schedule: true,
  academic: false,
  collab: true,
  campusLife: true,
  community: true,
  messages: false,
  memory: true,
});
const agentMemories = ref<PersonalAgentMemory[]>([]);
/** 还没同意当前版本的个人模式说明时，服务器不读个人数据，个人模式按关闭显示。 */
const consentRequired = ref(false);
const consentVersion = ref("");
const consentOpen = ref(false);
/** 这个页面里已经自动弹过一次说明，不再自动弹。 */
let consentPrompted = false;
const personalModeOn = computed(() => agentStateLoaded.value && agentPermissions.value.enabled && !consentRequired.value);
const enabledScopeCount = computed(() => {
  const p = agentPermissions.value;
  return [p.schedule, p.academic, p.collab, p.campusLife, p.community, p.messages].filter(Boolean).length;
});
const q = ref(embedded ? "" : ((route.query.q as string) ?? ""));
const keywordInput = ref("");
const assistantLoading = ref(false);
const assistantError = ref("");
const assistantQuota = ref<CampusAssistantQuota | null>(null);
const historyOpen = ref(false);
const cloudSyncState = ref<"local" | "syncing" | "ready" | "error">(
  auth.isLoggedIn ? "syncing" : "local",
);
const conversationRef = ref<HTMLElement | null>(null);
const sessions = ref<ConversationSession[]>(loadSessions());
const restoredSession = restoreActiveSession(sessions.value);
const activeSessionId = ref(restoredSession?.id || "");
const messages = ref<ConversationMessage[]>(cloneMessages(restoredSession?.messages || []));
let assistantSeq = 0;
let messageSeq = messages.value.reduce((max, item) => Math.max(max, item.id), 0);
let assistantController: AbortController | null = null;
const RUN_KEEP_MS = 60 * 60_000;
/** 正在生成的这次用了多少秒。 */
const liveSeconds = ref(0);
let liveStartedAt = 0;
let liveTimer = 0;
/** 正在改的那条机理；点停止时一并停下。 */
let repairTicket = "";
let scrollFrame = 0;
let cloudSyncTimer = 0;
let pendingCloudSession: ConversationSession | null = null;
let firstRouteSync = true;
let conversationAnchorScrollTop: number | null = null;
let conversationAnchorBottomGap: number | null = null;
let conversationAnchorLockUntil = 0;
let conversationAnchorFrame = 0;
let conversationAnchorReleaseTimer = 0;
// Visual-viewport height when the composer gained focus; restores wait until it really changes.
let composerViewportHeight: number | null = null;
let composerViewportMoved = false;
const composerFocused = ref(false);
let conversationAnchorRestoring = false;
const conversationAnchorTimers: number[] = [];
const CONVERSATION_BOTTOM_ANCHOR_THRESHOLD = 36;

const historyQuery = ref("");
const renamingId = ref("");
const renameDraft = ref("");
const chemContext = ref<{ context: OrganicChemContext; label: string } | null>(null);
const pendingImage = ref<{ data: string; thumb: string } | null>(null);
const imageBusy = ref(false);
const fileRef = ref<HTMLInputElement | null>(null);
/** 正在修改的那条用户消息。 */
const editingId = ref<number | null>(null);
/** 图片只在这次打开的页面里留着，不进历史记录。 */
const messageThumbs = reactive<Record<number, string>>({});
const messageImages = new Map<number, { data: string; thumb: string }>();
/**
 * 生成时跟到哪里：question 停在问题处（发出新问题、打开对话），end 一直跟到末尾（点了“回到最新”，
 * 或自己滚到了底），none 不跟。用户一动滚轮、手指、滚动条或翻页键就不再跟，不和用户抢。
 */
let follow: "question" | "end" | "none" = "question";
const awayFromEnd = ref(false);
const composerRef = ref<HTMLTextAreaElement | null>(null);
const copiedMessageId = ref<number | null>(null);
let copiedTimer = 0;

// 拾间AI的品牌标：一大一小两颗星芒
const SparkMark = () => h("svg", { class: "sj-spark", viewBox: "0 0 24 24", "aria-hidden": "true" }, [
  h("path", { class: "big", d: "M12 2.5c.6 4.6 2.9 6.9 7.5 7.5-4.6.6-6.9 2.9-7.5 7.5-.6-4.6-2.9-6.9-7.5-7.5 4.6-.6 6.9-2.9 7.5-7.5Z" }),
  h("path", { class: "small", d: "M18.5 15.5c.25 1.9 1.1 2.75 3 3-1.9.25-2.75 1.1-3 3-.25-1.9-1.1-2.75-3-3 1.9-.25 2.75-1.1 3-3Z" }),
]);

// 完整页面在宽屏上把历史对话常驻在左侧；悬浮窗和窄屏仍然用抽屉
const DOCKED_HISTORY_QUERY = "(min-width: 1024px)";
const dockedHistoryMedia = typeof window !== "undefined" && window.matchMedia
  ? window.matchMedia(DOCKED_HISTORY_QUERY)
  : null;
const wideViewport = ref(Boolean(dockedHistoryMedia?.matches));
const historyDocked = computed(() => !embedded && wideViewport.value);

// 示例问题只举本校开着的功能。个人模式开着时换成问本人数据的例子，最后一条固定讲 AI 额度。
const site = useSiteStore();
const welcomePrompts = computed(() => {
  const personal = todayPrompts.value;
  if (personal.length) return [...personal.slice(0, 3), "AI 额度怎么计算？"];
  const campus = personalModeOn.value
    ? [
        ...(site.moduleEnabled("academic") ? ["这周还有哪些课和日程？"] : []),
        ...(site.moduleEnabled("dormElectric") ? ["宿舍电费还剩多少？"] : []),
        "明晚七点提醒我去开组会",
      ]
    : [
        ...(site.moduleEnabled("dormElectric") ? ["宿舍电费在哪里查？"] : []),
        ...(site.moduleEnabled("voicehub") ? ["怎么打开药苑之声？"] : []),
        ...(site.moduleEnabled("academic") ? ["课表怎么导出到手机日历？"] : []),
      ];
  return [...campus.slice(0, 2), "苯的硝化机理", "AI 额度怎么计算？"];
});
// 拾间AI 首页的“今天”
const today = ref<AssistantTodayData | null>(null);
const watchBusy = ref(false);
const settingsOpen = ref(false);
const settingsSection = ref<"" | "proactive" | "key" | "abilities" | "profile">("");
/** 设置面板里改过东西就加一，任务面板据此重新读选项。 */
const settingsVersion = ref(0);
const watchLevelName = computed(() => ({ low: "少", normal: "适中", high: "多" })[today.value?.watch.level ?? "normal"]);

function openSettings(section: "" | "proactive" | "key" | "abilities" | "profile" = "") {
  settingsSection.value = section;
  settingsOpen.value = true;
}

function onSettingsChanged() {
  settingsVersion.value += 1;
  void loadToday(true);
  void loadChatKey();
}

// ------------------------------------------------------------------ 对话用自己的密钥
// 和任务、拾小间共用一把密钥、一个模型和同一个选模型面板；选了就记在这台设备上
const CHAT_KEY_SOURCE_STORAGE = "cpu-assistant-chat-key-source";
const chatOptions = ref<AgentTaskOptions | null>(null);
const chatKeySource = ref<"site" | "own">(readChatKeySource());
const modelSheetOpen = ref(false);
const ownKeyFailed = ref(false);
const chatKeyAvailable = computed(() => auth.isLoggedIn && Boolean(chatOptions.value?.enabled));
const ownKeyActive = computed(() => chatKeyAvailable.value && chatKeySource.value === "own" && Boolean(chatOptions.value?.key));
const chatModel = computed(() => chatOptions.value?.key?.model ?? "");
const chatRelay = useRelayModels({
  options: chatOptions,
  shownModel: chatModel,
  usingOwnKey: ownKeyActive,
  open: modelSheetOpen,
  onLoaded(result) {
    const key = chatOptions.value?.key;
    if (key && result.model) key.model = result.model;
  },
});
const chatEffortLabel = chatRelay.effortLabel;

function readChatKeySource(): "site" | "own" {
  try {
    return window.localStorage.getItem(CHAT_KEY_SOURCE_STORAGE) === "own" ? "own" : "site";
  } catch {
    return "site";
  }
}

function setChatKeySource(value: "site" | "own") {
  chatKeySource.value = value;
  ownKeyFailed.value = false;
  try {
    window.localStorage.setItem(CHAT_KEY_SOURCE_STORAGE, value);
  } catch {
    // 存不下就只在这次打开时有效
  }
  if (value === "own" && chatOptions.value?.key && !chatRelay.models.value.length) void chatRelay.load();
}

async function loadChatKey() {
  if (!auth.isLoggedIn) return;
  try {
    chatOptions.value = await agentTaskApi.options({ suppressErrorMessage: true, suppressAuthRedirect: true, suppressAuthMessage: true });
    if (!chatOptions.value.key) chatRelay.reset();
  } catch {
    chatOptions.value = null;
  }
}

/** 在面板里换模型：任务、拾小间也跟着用这个。 */
function pickChatModel(id: string) {
  const key = chatOptions.value?.key;
  if (!key || key.model === id) return;
  const before = key.model;
  key.model = id;
  ownKeyFailed.value = false;
  void agentTaskApi.setModel(id, { suppressErrorMessage: true }).catch(() => {
    key.model = before;
    ElMessage.warning("模型没换成，稍后再试");
  });
}

function openKeySettings() {
  modelSheetOpen.value = false;
  openSettings("key");
}

/** 自己的密钥这次用不了：改回站内模型，把刚才那个问题再问一遍。 */
async function useSiteModelAndRetry() {
  setChatKeySource("site");
  await retryAssistant();
}

function ownUsageText(own: OwnChatUsage) {
  const tokens = own.input + own.cached + own.output;
  const cost = own.listCostUsd > 0 ? ` · 约 ${formatUsd(own.listCostUsd)}` : "";
  return `${own.model} · ${formatTokens(tokens)} token${cost}`;
}

function ownUsageTitle(own: OwnChatUsage) {
  const relayName = chatOptions.value?.relay.name ?? "中转站";
  return `用你的${relayName}密钥，不扣拾间额度。输入 ${formatTokens(own.input + own.cached)}（其中命中缓存 ${formatTokens(own.cached)}），输出 ${formatTokens(own.output)}。花费按${relayName}的标价估，实际以它按你密钥所在分组扣的为准`;
}

function onSettingsPersonal(action: "permissions" | "memories" | "enable") {
  settingsOpen.value = false;
  if (action === "permissions") permissionsOpen.value = true;
  else if (action === "memories") memoriesOpen.value = true;
  else openPersonalMode();
}
let todayLoadedAt = 0;
const todayPrompts = computed(() => {
  const value = today.value?.snapshot;
  if (!value) return [];
  const list: string[] = [];
  const exam = value.exams[0];
  if (exam) list.push(`帮我排一下${exam.courseName}的复习`);
  if (value.days.some((day) => day.label === "明天" && day.courses.length)) list.push("明天的课几点出门合适？");
  if (value.todos.total > 0) list.push("我的待办先做哪件？");
  if (value.week && value.week.sessions > 0) list.push("这周的课和日程帮我过一遍");
  list.push("明晚七点提醒我去开组会");
  return list;
});

async function loadToday(force = false) {
  if (!auth.isLoggedIn) return;
  if (!force && Date.now() - todayLoadedAt < 5 * 60_000) return;
  todayLoadedAt = Date.now();
  try {
    today.value = await searchApi.assistantToday({ suppressErrorMessage: true, suppressAuthMessage: true, suppressAuthRedirect: true });
    // 后台还在查：过一会儿再拿一次
    if (today.value.watch.refreshing) window.setTimeout(() => { void loadToday(true); }, 12_000);
  } catch {
    todayLoadedAt = 0;
  }
}

async function setWatch(enabled: boolean) {
  if (watchBusy.value) return;
  watchBusy.value = true;
  try {
    await searchApi.setAssistantWatch(enabled);
    if (enabled) {
      if (today.value) today.value = { ...today.value, watch: { enabled: true, checkedAt: null, refreshing: true } };
      await loadToday(true);
    } else if (today.value) {
      today.value = { ...today.value, watch: { enabled: false, checkedAt: null, refreshing: false }, snapshot: null };
      ElMessage.success("拾小间不再替你留意，看过的记录一并清掉了");
    }
  } catch {
    ElMessage.error("没改成，稍后再试");
  } finally {
    watchBusy.value = false;
  }
}

function openTodayLink(link: string) {
  if (/^https?:/iu.test(link)) window.open(link, "_blank", "noopener");
  else void router.push(link);
}

const welcomeGreeting = computed(() => {
  const name = auth.user?.nickname?.trim();
  const hour = new Date().getHours();
  const hello = hour < 5 ? "夜深了" : hour < 11 ? "早上好" : hour < 13 ? "中午好" : hour < 18 ? "下午好" : "晚上好";
  return name ? `${hello}，${name}` : hello;
});
// 追问建议只挂在最新一条回答下，旧回答的建议已经过时
const lastAssistantMessageId = computed(() => (
  [...messages.value].reverse().find((item) => item.role === "assistant")?.id ?? null
));
const assistantQuotaExhausted = computed(() => (
  !ownKeyActive.value && assistantQuota.value !== null && assistantQuota.value.totalRemaining <= 0
));
const lastUserMessageId = computed(() => (
  [...messages.value].reverse().find((item) => item.role === "user")?.id ?? null
));
// 问的是要连着做几步、要定时、要上网翻或者要整理文件的事：最新回答下面露一行“交给任务做”，把这句话带过去。
const TASK_SHAPED = /(每天|每周|每晚|每早|定时|到点|提醒我|帮我(查|找|整理|下载|汇总|对比|比较|填|盯)|下载|整理成|汇总|表格|Excel|网页|批量|对比一下|一个个)/iu;
const taskHandoffText = computed(() => {
  if (embedded || !tasksAvailable.value || assistantLoading.value) return "";
  const question = [...messages.value].reverse().find((item) => item.role === "user")?.content?.trim() || "";
  return question.length >= 6 && TASK_SHAPED.test(question) ? question : "";
});

function handOffToTask() {
  try {
    window.sessionStorage.setItem("sj-task-handoff", taskHandoffText.value.slice(0, 2000));
  } catch {
    // 存不下就只打开任务
  }
  openTasks();
}
const canSend = computed(() => (
  (Boolean(keywordInput.value.trim()) || Boolean(pendingImage.value)) && !assistantQuotaExhausted.value && !imageBusy.value
));
const composerHint = computed(() => {
  if (assistantQuotaExhausted.value) return assistantQuota.value?.freePaused ? "今天的免费额度已发完，明天 00:00 恢复" : "今日额度和点数都已用完，明天 00:00 恢复";
  if (chemContext.value) return "追问这一处";
  return messages.value.length ? "继续提问" : "给拾间AI发消息";
});
const quotaLabel = computed(() => {
  const quota = assistantQuota.value;
  if (!quota) return "";
  return assistantQuotaOnPoints.value ? `点数 ${quota.points}` : `剩 ${quota.remaining} 次`;
});
// 只显示当前正在消耗的那一项（先扣日额度，用完再扣点数）
const assistantQuotaOnPoints = computed(() => (
  assistantQuota.value !== null && assistantQuota.value.remaining <= 0 && assistantQuota.value.points > 0
));
const historyCaption = computed(() => {
  if (!auth.isLoggedIn) return "记录保存在当前设备，登录后可同步到账号";
  if (cloudSyncState.value === "syncing") return "正在同步历史对话…";
  if (cloudSyncState.value === "error") return "云同步暂时不可用，本机记录已保留";
  return `已同步，保留最近 ${MAX_SESSIONS} 个`;
});
const sessionGroups = computed(() => {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const today = startOfToday.getTime();
  const day = 24 * 60 * 60 * 1000;
  const buckets: { label: string; since: number; items: ConversationSession[] }[] = [
    { label: "今天", since: today, items: [] },
    { label: "昨天", since: today - day, items: [] },
    { label: "近 7 天", since: today - 6 * day, items: [] },
    { label: "更早", since: Number.NEGATIVE_INFINITY, items: [] },
  ];
  const query = historyQuery.value.trim().toLowerCase();
  for (const session of sessions.value) {
    if (query && !session.title.toLowerCase().includes(query)
      && !session.messages.some((item) => item.content.toLowerCase().includes(query))) continue;
    buckets.find((bucket) => session.updatedAt >= bucket.since)!.items.push(session);
  }
  return buckets.filter((bucket) => bucket.items.length);
});

function embeddedStageKey() {
  return pendingImage.value || chemContext.value || editingId.value;
}

onMounted(() => {
  jwxtStore.hydrate();
  if (auth.isLoggedIn) {
    agendaStore.attach();
    void agendaStore.sync();
    void hydrateCloudSessions();
    void loadAssistantQuota();
    void loadPersonalAgentState();
    void loadTaskEntry();
    void loadChatKey();
    void loadToday(true);
  }
  window.visualViewport?.addEventListener("resize", handleComposerViewportChange);
  dockedHistoryMedia?.addEventListener("change", handleDockedHistoryMediaChange);
  resizeComposer();
  // 悬浮窗打开时恢复的上一段对话要直接落在最新一条消息上
  if (messages.value.length) scrollConversation(true);
  document.addEventListener("visibilitychange", handleVisibility);
  void resumePendingRun();
});

watch([keywordInput, () => messages.value.length === 0, embeddedStageKey], () => {
  void nextTick(resizeComposer);
});

watch(() => auth.isLoggedIn, (loggedIn) => {
  if (!loggedIn) {
    assistantQuota.value = null;
    agentMemories.value = [];
    agentStateLoaded.value = false;
    tasksAvailable.value = false;
    if (tasksOpen.value) void router.replace({ path: searchPath() });
    activeTaskCount.value = 0;
    historyOpen.value = false;
    permissionsOpen.value = false;
    memoriesOpen.value = false;
    consentOpen.value = false;
    consentRequired.value = false;
    consentPrompted = false;
    chatOptions.value = null;
    modelSheetOpen.value = false;
    cancelActiveAssistant();
    return;
  }
  void loadChatKey();
  agendaStore.attach();
  void agendaStore.sync();
  void hydrateCloudSessions();
  void resumePendingRun();
  void loadAssistantQuota();
  void loadPersonalAgentState();
  void loadTaskEntry();
});

watch(() => route.query.task, () => openTaskFromRoute());

watch(() => route.query.q, async (value) => {
  if (embedded) return;
  const keyword = String(value ?? "").trim();
  q.value = keyword;
  keywordInput.value = "";
  const isRestoredQuery = firstRouteSync
    && keyword
    && [...messages.value].reverse().find((item) => item.role === "user")?.content === keyword;
  firstRouteSync = false;
  if (!keyword) {
    scrollConversation();
    return;
  }
  if (isRestoredQuery) {
    scrollConversation(true);
    return;
  }
  if (!auth.isLoggedIn) return;
  // 问题不留在地址里：刷新不会重问，历史记录和服务器日志里也不会有问题原文。
  void router.replace({ name: "search" });
  await runQuery(keyword);
}, { immediate: true });

/** 上一条回答是有机机理：接下来的话可能是追问它。 */
function lastAnswerIsChem() {
  return Boolean([...messages.value].reverse().find((item) => item.role === "assistant")?.chem);
}

async function submitSearch(options: Pick<TurnOptions, "mode"> = {}) {
  if (!auth.isLoggedIn) {
    await goLogin();
    return;
  }
  if (assistantQuotaExhausted.value) {
    ElMessage.warning("今天的拾间 AI 额度和点数都已用完，日额度会在明天 00:00 自动恢复");
    return;
  }
  const keyword = keywordInput.value.trim();
  if ((!keyword && !pendingImage.value) || assistantLoading.value || imageBusy.value) return;
  const turn: TurnOptions = {
    mode: options.mode ?? (lastAnswerIsChem() ? "follow" : "auto"),
    image: pendingImage.value,
    chemContext: chemContext.value,
  };
  const editIndex = editingId.value === null ? -1 : messages.value.findIndex((item) => item.id === editingId.value);
  if (editIndex >= 0) messages.value = messages.value.slice(0, editIndex);
  editingId.value = null;
  keywordInput.value = "";
  pendingImage.value = null;
  chemContext.value = null;
  q.value = keyword;
  await runQuery(keyword, turn);
}

async function sendPrompt(prompt: string, options: Pick<TurnOptions, "mode"> = {}) {
  if (assistantLoading.value) return;
  keywordInput.value = prompt;
  await submitSearch(options);
}

/** 在播放器里点了箭头或原子：接下来的提问就是问它。 */
function useChemContext(context: OrganicChemContext, label: string) {
  chemContext.value = { context, label };
}

function editLastQuestion() {
  const message = messages.value.find((item) => item.id === lastUserMessageId.value);
  if (!message || assistantLoading.value) return;
  editingId.value = message.id;
  keywordInput.value = message.content === IMAGE_ONLY ? "" : message.content;
  pendingImage.value = messageImages.get(message.id) ?? null;
  void nextTick(() => composerRef.value?.focus());
}

function cancelEdit() {
  editingId.value = null;
  keywordInput.value = "";
  pendingImage.value = null;
}

async function attachImage(file: File | null | undefined) {
  if (!file || imageBusy.value) return;
  imageBusy.value = true;
  try {
    const base = { quality: 0.86, mimeType: "image/jpeg" as const };
    const [data, thumb] = await Promise.all([
      compressImageFile(file, { ...base, maxWidth: 1600, maxHeight: 4096, maxBytes: 2_500_000 }),
      compressImageFile(file, { ...base, quality: 0.8, maxWidth: 480, maxHeight: 480, maxBytes: 200_000 }),
    ]);
    pendingImage.value = { data, thumb };
    composerRef.value?.focus();
  } catch (error) {
    ElMessage.warning(error instanceof Error && error.message ? error.message : "这张图片打不开");
  } finally {
    imageBusy.value = false;
  }
}

function chooseImage(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  void attachImage(file);
}

function pasteImage(event: ClipboardEvent) {
  const file = [...(event.clipboardData?.files ?? [])].find((item) => item.type.startsWith("image/"));
  if (!file) return;
  event.preventDefault();
  void attachImage(file);
}

function dropImage(event: DragEvent) {
  void attachImage([...(event.dataTransfer?.files ?? [])].find((item) => item.type.startsWith("image/")));
}

async function openFullPage() {
  await router.push({ name: "search" });
  emit("close");
}

/** 手机上没有站点顶栏和底栏时的返回：有上一页就回去，直接打开的就回首页。 */
function leavePage() {
  if (window.history.state?.back) router.back();
  else void router.push({ name: "home" });
}

async function runQuery(keyword: string, options: TurnOptions = {}) {
  if (!auth.isLoggedIn) return;
  const history = messages.value
    .slice(-MAX_MESSAGES_PER_SESSION)
    .map(toHistoryEntry)
    .filter((item) => item.content);
  ensureActiveConversation(keyword || "图片提问");
  const id = ++messageSeq;
  messages.value.push({
    id,
    role: "user",
    content: keyword || IMAGE_ONLY,
    about: options.chemContext?.label,
    chemContext: options.chemContext?.context,
    mode: options.mode === "chem" ? "chem" : undefined,
  });
  if (options.image) {
    messageThumbs[id] = options.image.thumb;
    messageImages.set(id, options.image);
  }
  persistActiveConversation();
  scrollConversation(true);
  await askAssistant(keyword, history, options);
}

async function askAssistant(keyword: string, history: CampusAssistantMessage[], options: TurnOptions = {}) {
  const seq = ++assistantSeq;
  assistantController?.abort();
  assistantController = new AbortController();
  const controller = assistantController;
  const assistantMessageId = ++messageSeq;
  const userMessage = [...messages.value].reverse().find((item) => item.role === "user");
  const resuming = Boolean(options.resumeRun);
  const run = options.resumeRun ?? { id: createSessionId(), at: Date.now() };
  if (userMessage) userMessage.run = run;
  persistActiveConversation();
  const startedAt = run.at;
  startLiveClock(startedAt);
  messages.value.push({
    id: assistantMessageId,
    role: "assistant",
    content: "",
    steps: [],
    streaming: true,
    streamStatus: options.retriedAfterRecover ? "已恢复教务连接，正在重新分析" : resuming ? "正在接上" : "正在思考",
  });
  const assistantMessage = messages.value.find((item) => item.id === assistantMessageId)!;
  scrollConversation(true);
  assistantLoading.value = true;
  assistantError.value = "";
  ownKeyFailed.value = false;
  const putStep = (step: PersonalAgentStep) => {
    const list = [...(assistantMessage.steps ?? [])];
    const index = list.findIndex((item) => item.id === step.id);
    if (index >= 0) list[index] = step;
    else list.push(step);
    assistantMessage.steps = list;
  };
  const markThought = () => { assistantMessage.thinkMs ??= Date.now() - startedAt; };
  try {
    const streamOptions: PersonalAgentStreamOptions = {
      runId: run.id,
      signal: controller.signal,
      retriedAfterRecover: options.retriedAfterRecover,
      mode: options.mode,
      chemContext: options.chemContext?.context,
      skipLibrary: options.skipLibrary,
      image: options.image?.data,
      ...(ownKeyActive.value ? { keySource: "own" as const } : {}),
      onStep: (step) => {
        if (seq !== assistantSeq) return;
        putStep(step);
        if (step.tool === "chem") assistantMessage.chem ??= { source: "ai", mechanism: null };
        if (step.status === "running") assistantMessage.streamStatus = step.label;
        else if (assistantMessage.streamStatus === step.label) assistantMessage.streamStatus = step.tool === "chem" ? "写下一步" : "正在思考";
        scrollConversation();
      },
      onThought: (delta) => {
        if (seq !== assistantSeq) return;
        assistantMessage.thought = `${assistantMessage.thought ?? ""}${delta}`.slice(-6000);
      },
      onDelta: (delta) => {
        if (seq !== assistantSeq) return;
        markThought();
        assistantMessage.content += delta;
        assistantMessage.streamStatus = assistantMessage.chem ? "写中间体" : "正在回答";
        scrollConversation();
      },
      onHeartbeat: () => {
        if (seq === assistantSeq && /正在接上$/u.test(assistantMessage.streamStatus || "")) assistantMessage.streamStatus = "正在思考";
      },
    };
    const next = await receive(
      () => resuming ? searchApi.followAgentRun(run.id, streamOptions) : searchApi.streamPersonalAgent(keyword, history, streamOptions),
      controller.signal,
      () => {
        // 接上时服务端从头重放
        assistantMessage.content = "";
        assistantMessage.steps = [];
        assistantMessage.thought = undefined;
        assistantMessage.streamStatus = "网络断了，正在接上";
      },
    );
    if (seq !== assistantSeq) return;
    if (next.thinkMs) assistantMessage.thinkMs = next.thinkMs;
    markThought();
    applyResponse(assistantMessage, next);
    if (next.imageText && userMessage) userMessage.imageText = next.imageText;
    if (next.chem?.mechanism && !await verifyMechanism(assistantMessage, next, seq, controller.signal, putStep)) return;
    assistantMessage.streaming = false;
    if (userMessage) userMessage.run = undefined;
    if (next.memoryChanges?.length) {
      void loadPersonalAgentState();
    }
    persistActiveConversation();
    scrollConversation();
  } catch (error) {
    if (seq !== assistantSeq) return;
    if (error instanceof JwxtSilentReauthSignal && !options.retriedAfterRecover) {
      assistantMessage.streamStatus = "正在恢复学校统一认证";
      await jwxtStore.recoverSession(undefined, { force: true }).catch(() => false);
      if (seq !== assistantSeq || controller.signal.aborted) return;
      messages.value = messages.value.filter((item) => item.id !== assistantMessage.id);
      await askAssistant(keyword, history, { ...options, resumeRun: undefined, retriedAfterRecover: true });
      return;
    }
    if (userMessage && !(error instanceof AgentStreamLost)) userMessage.run = undefined;
    if (controller.signal.aborted) {
      // 用户主动停止：保留已经生成的部分，空回答直接撤掉
      assistantMessage.streaming = false;
      if (!assistantMessage.content.trim()) {
        messages.value = messages.value.filter((item) => item.id !== assistantMessage.id);
      }
      persistActiveConversation();
      return;
    }
    messages.value = messages.value.filter((item) => item.id !== assistantMessage.id);
    persistActiveConversation();
    ownKeyFailed.value = error instanceof OwnKeyChatError;
    assistantError.value = error instanceof AgentRunGone ? "上次的回答没有完成" : error instanceof OwnKeyChatError ? error.message : normalizeRequestError(error, "拾间AI暂时不可用");
  } finally {
    if (seq === assistantSeq) {
      assistantLoading.value = false;
      repairTicket = "";
      stopLiveClock();
      if (assistantController === controller) assistantController = null;
      void loadAssistantQuota();
    }
  }
}

/** 断了就重连：同一个编号只会接上，不会再问一遍。页面在后台时等回到前台。 */
async function receive(connect: () => Promise<PersonalAgentResponse>, signal: AbortSignal, onLost: () => void) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await connect();
    } catch (error) {
      if (signal.aborted || !(error instanceof AgentStreamLost) || attempt >= 6) throw error;
      onLost();
      await waitToReconnect(Math.min(8_000, 800 * 2 ** attempt), signal);
      if (signal.aborted) throw error;
    }
  }
}

function waitToReconnect(delay: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const check = () => {
      if (!signal.aborted && document.visibilityState === "hidden") return;
      document.removeEventListener("visibilitychange", check);
      resolve();
    };
    window.setTimeout(() => {
      document.addEventListener("visibilitychange", check);
      signal.addEventListener("abort", check, { once: true });
      check();
    }, delay);
  });
}

/** 打开页面、切回这个对话、回到前台：最后一个问题的回答还在后台跑就接上。 */
async function resumePendingRun() {
  if (!auth.isLoggedIn || assistantLoading.value) return;
  const last = messages.value.at(-1);
  if (last?.role !== "user" || !last.run) return;
  if (Date.now() - last.run.at > RUN_KEEP_MS) {
    last.run = undefined;
    return;
  }
  const history = messages.value.slice(0, -1).slice(-12).map(toHistoryEntry).filter((item) => item.content);
  const { keyword, options } = turnOf(last);
  await askAssistant(keyword, history, { ...options, resumeRun: last.run });
}

function handleVisibility() {
  if (document.visibilityState !== "visible") return;
  void resumePendingRun();
  if (!messages.value.length) void loadToday();
}

function startLiveClock(since: number) {
  window.clearInterval(liveTimer);
  liveStartedAt = since;
  const tick = () => { liveSeconds.value = Math.max(0, Math.floor((Date.now() - liveStartedAt) / 1000)); };
  tick();
  liveTimer = window.setInterval(tick, 1_000);
}

function stopLiveClock() {
  window.clearInterval(liveTimer);
  liveTimer = 0;
  liveSeconds.value = 0;
}

function applyResponse(message: ConversationMessage, next: PersonalAgentResponse) {
  message.content = normalizeAiTextControlEscapes(next.answer);
  message.actions = next.actions;
  message.suggestions = next.suggestions;
  message.images = normalizeGeneratedImages(next.images);
  message.sources = normalizeAssistantSources(next.sources);
  message.steps = next.steps?.length ? next.steps : message.steps;
  message.proposals = next.proposals?.length ? next.proposals : undefined;
  message.memoryChanges = next.memoryChanges?.length ? next.memoryChanges : undefined;
  message.logId = next.logId ?? undefined;
  message.units = next.units;
  message.own = next.own;
  message.chem = next.chem ? { source: next.chem.source, mechanism: next.chem.mechanism } : undefined;
}

/**
 * 机理在浏览器里推箭头、核对守恒和规则；没过就带着原因让模型改，最多两次。
 * 仍不过时不画图，只留文字和原因。返回 false 表示这次提问已经被取代。
 */
async function verifyMechanism(
  message: ConversationMessage,
  first: PersonalAgentResponse,
  seq: number,
  signal: AbortSignal,
  putStep: (step: PersonalAgentStep) => void,
) {
  let current = first;
  for (let round = 1; current.chem?.mechanism; round += 1) {
    const label = "推箭头，核对守恒与规则";
    message.streamStatus = label;
    scrollConversation();
    let problems: string[];
    try {
      const { runMechanism } = await import("@/views/search/chem/engine/client");
      const result = await runMechanism(current.chem.mechanism);
      const { explainFailures } = await import("@/views/search/chem/engine/explain");
      problems = result.verdict === "reject" ? explainFailures(result) : [];
    } catch {
      // 这台设备算不动（旧 WebView、断网）：留着机理，播放器那边退回文字步骤
      return seq === assistantSeq;
    }
    if (seq !== assistantSeq) return false;
    putStep({ id: `verify-${round}`, tool: "chem", label, status: problems.length ? "error" : "done", detail: problems[0] });
    if (!problems.length) return true;
    const ticket = current.chem.ticket;
    const giveUp = () => {
      message.chem = { source: "ai", mechanism: null };
      message.chemProblems = problems.slice(0, 4);
    };
    if (!ticket) {
      giveUp();
      return true;
    }
    message.streamStatus = "核对未过，修改";
    repairTicket = ticket;
    const before = [...(message.steps ?? [])];
    try {
      current = await receive(() => searchApi.repairOrganicChem(ticket, problems.slice(0, 8), {
        signal,
        onDelta: () => {},
        onStep: (step) => {
          if (seq !== assistantSeq) return;
          putStep(step);
          message.streamStatus = step.status === "running" ? step.label : "写下一步";
          scrollConversation();
        },
      }), signal, () => { message.streamStatus = "网络断了，正在接上"; });
    } catch (error) {
      if (signal.aborted) throw error;
      giveUp();
      return seq === assistantSeq;
    }
    if (seq !== assistantSeq) return false;
    if (current.fallback) {
      giveUp();
      return true;
    }
    const { units } = message;
    applyResponse(message, current);
    message.units = units;
    message.steps = [...before, ...(current.steps ?? [])];
  }
  return true;
}

/** 思考摘要：去掉标记，只留文字。 */
function thoughtText(message: ConversationMessage) {
  return (message.thought ?? "").replace(/[*#`]/gu, "").replace(/\n{3,}/gu, "\n\n").trim();
}

/** 生成时已经做完的步骤，一条条往下加；正在做的那条在下面的状态行里。 */
function doneSteps(message: ConversationMessage) {
  return (message.steps ?? []).filter((step) => step.status !== "running");
}

function traceVisible(message: ConversationMessage) {
  return Boolean(message.steps?.length || message.thought);
}

function traceTitle(message: ConversationMessage) {
  return message.thinkMs ? `思考了 ${Math.max(1, Math.round(message.thinkMs / 1000))} 秒` : "思考过程";
}

async function rateMessage(message: ConversationMessage, rating: "up" | "down") {
  if (!message.logId || message.feedback === rating) return;
  const previous = message.feedback;
  message.feedback = rating;
  try {
    await searchApi.sendAssistantFeedback(message.logId, rating, { suppressErrorMessage: true });
    persistActiveConversation();
  } catch {
    message.feedback = previous;
    ElMessage.warning("反馈没有发出去，稍后再试");
  }
}

const PROPOSAL_LABELS: Record<string, string> = {
  "agenda.create": "新建日程",
  "agenda.update": "修改日程",
  "agenda.complete": "完成日程",
  "agenda.delete": "删除日程",
  "forum.post": "发帖",
  "forum.reply": "回帖",
  "lostfound.post": "失物招领",
  "dm.send": "私信",
  "messages.readAll": "全部已读",
};
const PROPOSAL_STATE_LABELS = { applied: "已确认", dismissed: "已放弃", pending: "未处理" } as const;

/**
 * 发给服务端的历史只有正文。回答里给过的卡片后来被确认还是放弃了，模型看不到，
 * 会以为日程还没加、提醒用户别重复确认；这里在正文后附一行卡片状态。
 */
function toHistoryEntry(message: ConversationMessage): CampusAssistantMessage {
  const cards = (message.proposals || [])
    .map((proposal, index) => {
      const label = PROPOSAL_LABELS[proposal.type];
      if (!label) return "";
      const title = "title" in proposal && proposal.title
        ? proposal.title
        : "item" in proposal ? proposal.item.title : "itemName" in proposal ? proposal.itemName : "";
      const state = PROPOSAL_STATE_LABELS[message.proposalStates?.[index] ?? "pending"];
      return `${label}${title ? `「${title}」` : ""}：${state}`;
    })
    .filter(Boolean);
  const image = message.imageText ? `\n\n[图片内容]\n${message.imageText}` : "";
  const status = cards.length ? `\n\n[卡片状态] ${cards.join("；")}` : "";
  const content = `${message.content}${image}${status}`.trim().slice(0, MAX_HISTORY_ENTRY_CHARS);
  return { role: message.role, content };
}

async function loadPersonalAgentState() {
  if (!auth.isLoggedIn) return;
  try {
    const state = await searchApi.getPersonalAgentState({
      suppressErrorMessage: true,
      suppressAuthMessage: true,
      suppressAuthRedirect: true,
    });
    agentPermissions.value = state.permissions;
    agentMemories.value = state.memories;
    consentRequired.value = Boolean(state.consent?.required);
    consentVersion.value = state.consent?.version || "";
    agentStateLoaded.value = true;
    // 第一次用个人模式：先说明读什么、发给谁，同意后才开启。自己关掉过的不再自动弹。
    if (consentRequired.value && consentVersion.value && state.permissions.enabled && !consentPrompted) {
      consentPrompted = true;
      consentOpen.value = true;
    }
  } catch {
    // 读不到时不显示个人模式入口，提问仍按服务器上的设置处理
  }
}

function requestConsent() {
  if (!consentVersion.value) return;
  permissionsOpen.value = false;
  consentOpen.value = true;
}

/** 顶部胶囊和欢迎页的“开启个人模式”：没同意过说明时先弹说明，否则打开授权面板。 */
async function loadTaskEntry() {
  if (embedded) return;
  try {
    const options = await agentTaskApi.options({ suppressErrorMessage: true, suppressAuthRedirect: true, suppressAuthMessage: true });
    tasksAvailable.value = options.enabled;
    activeTaskCount.value = options.openTasks;
    openTaskFromRoute();
  } catch {
    tasksAvailable.value = false;
  }
}

function openTasks() {
  historyOpen.value = false;
  if (embedded || tasksOpen.value) return;
  void router.push({ path: searchPath(), query: { mode: "tasks" } });
}

/** 从任务切回对话：从对话进来的就退一步，直接打开的换成对话。 */
function closeTasks() {
  const back = window.history.state?.back;
  if (typeof back === "string" && /^\/search(\/ai)?$/.test(back)) router.back();
  else void router.replace({ path: searchPath() });
}

function openXiaojian() {
  historyOpen.value = false;
  if (embedded) {
    emit("close");
    void router.push({ name: "xiaojian" });
    return;
  }
  if (!xiaojianOpen.value) void router.push({ name: "xiaojian" });
}

function closeXiaojian() {
  if (window.history.state?.back === "/search" || window.history.state?.back === "/search/ai") router.back();
  else void router.replace({ path: searchPath() });
}

/** 地址里带 ?task=：打开任务面板并定位到那个任务，然后把参数从地址里去掉。 */
function openTaskFromRoute() {
  const wanted = typeof route.query.task === "string" ? route.query.task : "";
  if (embedded || !wanted || !tasksAvailable.value) return;
  initialTaskId.value = wanted;
  historyOpen.value = false;
  void router.replace({ path: searchPath(), query: { mode: "tasks" } });
}

function openPersonalMode() {
  if (consentRequired.value && consentVersion.value) requestConsent();
  else permissionsOpen.value = true;
}

function handleConsentDecided(nextPerms: PersonalAgentPermissions, agreed: boolean) {
  agentPermissions.value = nextPerms;
  if (agreed) consentRequired.value = false;
}

watch(() => permissionsOpen.value || memoriesOpen.value, (open) => {
  if (open) void loadPersonalAgentState();
});

function updateMessageProposalState(
  message: ConversationMessage,
  idx: number,
  state: "pending" | "applied" | "dismissed",
) {
  message.proposalStates = {
    ...(message.proposalStates || {}),
    [idx]: state,
  };
  persistActiveConversation();
}

function updateMessageDraft(message: ConversationMessage, idx: number, draft: unknown) {
  message.drafts = { ...(message.drafts || {}), [idx]: draft };
  persistActiveConversation();
}

/**
 * 重问某条回答对应的问题。这条回答是最后一条时就地重答；更早的回答则在末尾重新问一遍，
 * 不删掉之后的对话。开了授权后重问还允许服务端要求静默恢复教务登录；
 * 刚在登录框里登录完（retriedAfterRecover）就不再恢复。
 */
async function rerunTurnFor(messageId: number | null, retriedAfterRecover = false, fresh = false) {
  if (assistantLoading.value) {
    ElMessage.info("等这条回答结束后再试");
    return;
  }
  if (assistantQuotaExhausted.value) {
    ElMessage.warning("今天的拾间 AI 额度和点数都已用完，日额度会在明天 00:00 自动恢复");
    return;
  }
  const answerIdx = messageId == null ? -1 : messages.value.findIndex((item) => item.id === messageId);
  const endIdx = answerIdx >= 0 ? answerIdx : messages.value.length;
  const userIdx = messages.value.slice(0, endIdx).map((m) => m.role).lastIndexOf("user");
  if (userIdx < 0) return;
  const userMessage = messages.value[userIdx];
  const { keyword, options } = turnOf(userMessage, messages.value[answerIdx]);
  if (!keyword && !options.image) return;
  options.retriedAfterRecover = retriedAfterRecover;
  // 点“重新回答”时不再给内置机理，让模型重写
  options.skipLibrary = fresh;
  const isLatestTurn = answerIdx < 0 || answerIdx === messages.value.length - 1;
  if (!isLatestTurn) {
    await runQuery(keyword, options);
    return;
  }
  const history = messages.value
    .slice(0, userIdx)
    .slice(-MAX_MESSAGES_PER_SESSION)
    .map(toHistoryEntry)
    .filter((item) => item.content);
  messages.value = messages.value.slice(0, userIdx + 1);
  persistActiveConversation();
  await askAssistant(keyword, history, options);
}

/** 重问一条消息时带上当时的图片、模式和追问位置；图片已经转成文字的直接用文字。 */
function turnOf(user: ConversationMessage, answer?: ConversationMessage): { keyword: string; options: TurnOptions } {
  const keyword = user.imageText ? `${user.content}\n\n[图片内容]\n${user.imageText}`.trim().slice(0, MAX_QUESTION_CHARS) : user.content.trim();
  return {
    keyword,
    options: {
      mode: user.mode === "chem" || answer?.chem ? "chem" : "auto",
      image: user.imageText ? null : messageImages.get(user.id) ?? null,
      chemContext: user.chemContext ? { context: user.chemContext, label: user.about ?? "" } : null,
    },
  };
}

function handleInlinePermissionsUpdated(
  nextPerms: PersonalAgentPermissions,
  retryCurrent: boolean,
  message: ConversationMessage,
) {
  agentPermissions.value = nextPerms;
  agentStateLoaded.value = true;
  if (retryCurrent) void rerunTurnFor(message.id);
}

function openJwxtReauthFor(message: ConversationMessage) {
  reauthMessageId = message.id;
  reauthDialogOpen.value = true;
}

function handleJwxtDialogRestored() {
  const target = reauthMessageId;
  reauthMessageId = null;
  void rerunTurnFor(target, true);
}

async function loadAssistantQuota() {
  if (!auth.isLoggedIn) {
    assistantQuota.value = null;
    return;
  }
  try {
    assistantQuota.value = await searchApi.assistantQuota({
      suppressErrorMessage: true,
      suppressAuthMessage: true,
      suppressAuthRedirect: true,
    });
  } catch {
    assistantQuota.value = null;
  }
}

async function goLogin() {
  const redirect = embedded ? "/search" : route.fullPath;
  await router.push({ name: "login", query: { redirect } });
  if (embedded) emit("close");
}

async function retryAssistant() {
  if (assistantQuotaExhausted.value) {
    ElMessage.warning("今天的拾间 AI 额度和点数都已用完，日额度会在明天 00:00 自动恢复");
    return;
  }
  const user = [...messages.value].reverse().find((item) => item.role === "user");
  // 连接断了、回答还在服务端：先接上，不重新问
  if (user?.run && messages.value.at(-1) === user) return resumePendingRun();
  const { keyword, options } = user ? turnOf(user) : { keyword: q.value.trim(), options: {} as TurnOptions };
  if ((!keyword && !options.image) || assistantLoading.value) return;
  const history = messages.value
    .filter((item, index) => !(index === messages.value.length - 1 && item.role === "user"))
    .slice(-12)
    .map(toHistoryEntry)
    .filter((item) => item.content);
  await askAssistant(keyword, history, options);
}

function handleComposerKeydown(event: Event | KeyboardEvent) {
  if (!(event instanceof KeyboardEvent)) return;
  if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
  event.preventDefault();
  void submitSearch();
}

function stopAssistant() {
  if (!assistantLoading.value) return;
  stopRun(messages.value);
  if (repairTicket) void searchApi.stopAgentRun(repairTicket, { suppressErrorMessage: true }).catch(() => {});
  assistantController?.abort();
}

/** 真的不要了：让服务端也停下。 */
function stopRun(list: ConversationMessage[]) {
  const pending = [...list].reverse().find((item) => item.role === "user" && item.run);
  if (!pending?.run) return;
  void searchApi.stopAgentRun(pending.run.id, { suppressErrorMessage: true }).catch(() => {});
  pending.run = undefined;
}

function resizeComposer() {
  const element = composerRef.value;
  if (!element) return;
  element.style.height = "auto";
  element.style.height = `${element.scrollHeight}px`;
}

function focusComposer(event: MouseEvent) {
  if ((event.target as HTMLElement).closest("button, input")) return;
  composerRef.value?.focus();
}

async function copyMessage(message: ConversationMessage) {
  try {
    await navigator.clipboard.writeText(message.content);
  } catch {
    ElMessage.warning("复制失败，请长按文字手动复制");
    return;
  }
  copiedMessageId.value = message.id;
  window.clearTimeout(copiedTimer);
  copiedTimer = window.setTimeout(() => {
    copiedMessageId.value = null;
  }, 1600);
}

function handleDockedHistoryMediaChange(event: MediaQueryListEvent) {
  wideViewport.value = event.matches;
  if (event.matches) historyOpen.value = false;
}

function captureConversationAnchor() {
  if (!isMobileComposerViewport()) return;
  const element = conversationRef.value;
  if (!element) return;
  rememberConversationAnchor(element);
}

function handleComposerFocus() {
  if (!isMobileComposerViewport()) return;
  if (conversationAnchorScrollTop === null) captureConversationAnchor();
  composerFocused.value = true;
  window.clearTimeout(conversationAnchorReleaseTimer);
  // No restore yet: a touch laptop with a hardware keyboard never moves the viewport, and
  // pulling the thread back right after focus would fight its wheel scroll. The keyboard's
  // visualViewport resize starts the restore instead (handleComposerViewportChange).
  composerViewportHeight = readComposerViewportHeight();
}

function handleComposerBlur() {
  if (!composerFocused.value) return;
  // Only re-anchor on blur when this focus actually opened an on-screen keyboard.
  if (composerViewportMoved) {
    conversationAnchorLockUntil = performance.now() + 420;
    scheduleConversationAnchorRestore();
  }
  window.clearTimeout(conversationAnchorReleaseTimer);
  conversationAnchorReleaseTimer = window.setTimeout(() => {
    releaseConversationAnchor();
  }, 460);
}

function handleComposerViewportChange() {
  if (!composerFocused.value || conversationAnchorScrollTop === null) return;
  const height = readComposerViewportHeight();
  if (composerViewportHeight !== null && Math.abs(height - composerViewportHeight) < 1) return;
  composerViewportHeight = height;
  composerViewportMoved = true;
  conversationAnchorLockUntil = performance.now() + 520;
  scheduleConversationAnchorRestore();
}

function readComposerViewportHeight() {
  return window.visualViewport?.height ?? window.innerHeight;
}

function handleConversationScroll() {
  updateAwayFromEnd();
  if (
    !composerFocused.value
    || conversationAnchorRestoring
    || performance.now() < conversationAnchorLockUntil
  ) return;
  const element = conversationRef.value;
  if (element) rememberConversationAnchor(element);
}

function rememberConversationAnchor(element: HTMLElement) {
  const maxScrollTop = Math.max(0, element.scrollHeight - element.clientHeight);
  const scrollTop = Math.max(0, Math.min(element.scrollTop, maxScrollTop));
  const bottomGap = Math.max(0, maxScrollTop - scrollTop);
  conversationAnchorScrollTop = scrollTop;
  conversationAnchorBottomGap = bottomGap <= CONVERSATION_BOTTOM_ANCHOR_THRESHOLD
    ? bottomGap
    : null;
}

function scheduleConversationAnchorRestore() {
  clearConversationAnchorTimers();
  for (const delay of [0, 90, 220, 380]) {
    conversationAnchorTimers.push(window.setTimeout(restoreConversationAnchor, delay));
  }
}

function restoreConversationAnchor() {
  if (conversationAnchorScrollTop === null) return;
  if (conversationAnchorFrame) cancelAnimationFrame(conversationAnchorFrame);
  conversationAnchorFrame = requestAnimationFrame(() => {
    conversationAnchorFrame = 0;
    void nextTick(() => {
      const element = conversationRef.value;
      if (!element || conversationAnchorScrollTop === null) return;
      conversationAnchorRestoring = true;
      const maxScrollTop = Math.max(0, element.scrollHeight - element.clientHeight);
      const targetScrollTop = conversationAnchorBottomGap === null
        ? Math.min(conversationAnchorScrollTop, maxScrollTop)
        : Math.max(0, maxScrollTop - conversationAnchorBottomGap);
      element.scrollTop = targetScrollTop;
      if (conversationAnchorBottomGap !== null) {
        conversationAnchorScrollTop = targetScrollTop;
      }
      requestAnimationFrame(() => {
        conversationAnchorRestoring = false;
      });
    });
  });
}

function releaseConversationAnchor() {
  composerFocused.value = false;
  composerViewportHeight = null;
  composerViewportMoved = false;
  conversationAnchorScrollTop = null;
  conversationAnchorBottomGap = null;
  conversationAnchorLockUntil = 0;
  conversationAnchorRestoring = false;
  window.clearTimeout(conversationAnchorReleaseTimer);
  conversationAnchorReleaseTimer = 0;
  clearConversationAnchorTimers();
  if (conversationAnchorFrame) cancelAnimationFrame(conversationAnchorFrame);
  conversationAnchorFrame = 0;
}

function clearConversationAnchorTimers() {
  while (conversationAnchorTimers.length) {
    window.clearTimeout(conversationAnchorTimers.pop());
  }
}

// Any touch-first device can raise an on-screen keyboard (iPad in landscape, the floating
// widget included), not only the compact layout.
function isMobileComposerViewport() {
  const formFactor = getFormFactor();
  return formFactor.compact || formFactor.touchPrimary;
}

async function startNewConversation() {
  cancelActiveAssistant();
  resetComposer();
  messages.value = [];
  activeSessionId.value = "";
  assistantError.value = "";
  q.value = "";
  historyOpen.value = false;
  markNewSession();
  if (!embedded && route.query.q) await router.replace({ name: "search" });
}

async function openConversation(sessionId: string) {
  const session = sessions.value.find((item) => item.id === sessionId);
  if (!session) return;
  cancelActiveAssistant();
  resetComposer();
  activeSessionId.value = session.id;
  messages.value = cloneMessages(session.messages);
  messageSeq = messages.value.reduce((max, item) => Math.max(max, item.id), messageSeq);
  assistantError.value = "";
  q.value = "";
  historyOpen.value = false;
  rememberActiveSession(session.id);
  scrollConversation(true);
  void resumePendingRun();
  if (!embedded && route.query.q) await router.replace({ name: "search" });
}

async function deleteConversation(sessionId: string) {
  recordConversationDeletion(sessionId);
  stopRun(sessions.value.find((item) => item.id === sessionId)?.messages ?? []);
  if (pendingCloudSession?.id === sessionId) {
    pendingCloudSession = null;
    window.clearTimeout(cloudSyncTimer);
    cloudSyncTimer = 0;
  }
  sessions.value = sessions.value.filter((item) => item.id !== sessionId);
  writeSessions();
  if (activeSessionId.value === sessionId) await startNewConversation();
  if (auth.isLoggedIn) {
    void syncConversationDeletion(sessionId).catch(() => {});
  }
}

function resetComposer() {
  keywordInput.value = "";
  pendingImage.value = null;
  chemContext.value = null;
  editingId.value = null;
  awayFromEnd.value = false;
}

function startRename(session: ConversationSession) {
  renamingId.value = session.id;
  renameDraft.value = session.title;
}

function focusRename(element: unknown) {
  if (element instanceof HTMLInputElement && document.activeElement !== element) {
    element.focus();
    element.select();
  }
}

function finishRename() {
  const id = renamingId.value;
  if (!id) return;
  renamingId.value = "";
  const session = sessions.value.find((item) => item.id === id);
  const title = renameDraft.value.trim().slice(0, 28);
  if (!session || !title || title === session.title) return;
  session.title = title;
  session.updatedAt = Date.now();
  writeSessions();
  queueCloudSync(session);
}

function ensureActiveConversation(firstMessage: string) {
  if (activeSessionId.value && sessions.value.some((item) => item.id === activeSessionId.value)) return;
  const id = createSessionId();
  const session: ConversationSession = {
    id,
    title: firstMessage.trim().slice(0, 28) || "新对话",
    updatedAt: Date.now(),
    messages: [],
  };
  sessions.value.unshift(session);
  activeSessionId.value = id;
  rememberActiveSession(id);
}

function persistActiveConversation() {
  const session = sessions.value.find((item) => item.id === activeSessionId.value);
  if (!session) return;
  const storedMessages = messages.value
    .filter((item) => item.content.trim() && !item.streaming)
    .slice(-MAX_MESSAGES_PER_SESSION)
    .map(({ streaming: _streaming, ...item }) => ({ ...item }));
  session.messages = cloneMessages(storedMessages);
  session.updatedAt = Date.now();
  sessions.value = [
    session,
    ...sessions.value.filter((item) => item.id !== session.id),
  ].slice(0, MAX_SESSIONS);
  writeSessions();
  rememberActiveSession(session.id);
  queueCloudSync(session);
}

/** 离开页面、切对话：只断开连接，回答在服务端继续，回来再接上。 */
function cancelActiveAssistant() {
  assistantSeq += 1;
  repairTicket = "";
  stopLiveClock();
  assistantController?.abort();
  assistantController = null;
  assistantLoading.value = false;
}

function updateAwayFromEnd() {
  const element = conversationRef.value;
  if (!element) return;
  const gap = element.scrollHeight - element.scrollTop - element.clientHeight;
  awayFromEnd.value = gap > 240;
  // 自己滚到了底：接着跟
  if (follow === "none" && gap < 8) follow = "end";
}

function stopFollowing() {
  follow = "none";
}

function stopFollowingOnScrollbar(event: PointerEvent) {
  const element = conversationRef.value;
  if (element && event.target === element && event.offsetX >= element.clientWidth) stopFollowing();
}

function stopFollowingOnKey(event: KeyboardEvent) {
  if (["PageUp", "PageDown", "Home", "End", "ArrowUp", "ArrowDown", " "].includes(event.key)) stopFollowing();
}

/** 机理图画好后高度会变，还在跟着的话重新对一次位置。 */
function followIfStuck() {
  scrollConversation();
}

/** force：发出新问题、打开对话、点“回到最新”；其余时候只在还跟着的时候滚。 */
function scrollConversation(force = false, toEnd = false) {
  if (force) follow = toEnd ? "end" : "question";
  if (follow === "none") return;
  if (scrollFrame) cancelAnimationFrame(scrollFrame);
  scrollFrame = requestAnimationFrame(() => {
    scrollFrame = 0;
    void nextTick(() => {
      const element = conversationRef.value;
      if (!element || follow === "none") return;
      const maxScrollTop = Math.max(0, element.scrollHeight - element.clientHeight);
      // 回答比一屏长时停在问题处，从头读；要看末尾有“回到最新”
      const questions = element.querySelectorAll<HTMLElement>(".sj-msg--user");
      const question = questions[questions.length - 1];
      // 停靠布局下顶栏浮在对话上面（assistant.css 里那条渐隐），问题要停在它下面
      const headroom = historyDocked.value ? 62 : 16;
      const target = question && follow === "question" ? Math.min(maxScrollTop, Math.max(0, question.offsetTop - headroom)) : maxScrollTop;
      element.scrollTop = composerFocused.value && conversationAnchorBottomGap !== null
        ? Math.min(target, Math.max(0, maxScrollTop - conversationAnchorBottomGap))
        : target;
      updateAwayFromEnd();
      if (composerFocused.value) {
        rememberConversationAnchor(element);
      }
    });
  });
}

function loadSessions(): ConversationSession[] {
  try {
    migrateLegacyHistoryForCurrentUser();
    const deletedIds = new Set(Object.keys(readConversationDeletions()));
    const parsed = JSON.parse(localStorage.getItem(currentHistoryKey()) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.id === "string" && typeof item.title === "string" && Array.isArray(item.messages))
      .filter((item) => !deletedIds.has(item.id))
      .map((item) => ({
        id: item.id,
        title: item.title.slice(0, 28) || "历史对话",
        updatedAt: Number(item.updatedAt) || 0,
        messages: cloneMessages(item.messages),
      }))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, MAX_SESSIONS);
  } catch {
    return [];
  }
}

function restoreActiveSession(items: ConversationSession[]) {
  let activeId = "";
  try { activeId = localStorage.getItem(currentActiveHistoryKey()) || ""; } catch { /* ignore */ }
  if (activeId === NEW_SESSION_SENTINEL) return null;
  return items.find((item) => item.id === activeId) || items[0] || null;
}

function cloneMessages(items: unknown[]): ConversationMessage[] {
  if (!Array.isArray(items)) return [];
  return items
    .filter((item): item is ConversationMessage => (
      Boolean(item)
      && typeof (item as ConversationMessage).id === "number"
      && ["user", "assistant"].includes((item as ConversationMessage).role)
      && typeof (item as ConversationMessage).content === "string"
    ))
    .map((item) => ({
      id: item.id,
      role: item.role,
      content: (item.role === "assistant" ? normalizeAiTextControlEscapes(item.content) : item.content).slice(0, 4000),
      actions: Array.isArray(item.actions) ? item.actions.slice(0, 3).map((action) => ({ ...action })) : undefined,
      suggestions: Array.isArray(item.suggestions) ? item.suggestions.slice(0, 3).map(String) : undefined,
      images: normalizeGeneratedImages(item.images),
      sources: normalizeAssistantSources(item.sources),
      steps: Array.isArray(item.steps) ? item.steps.slice(0, 28).map((s) => ({ ...s })) : undefined,
      proposals: Array.isArray(item.proposals) ? item.proposals.slice(0, 8) : undefined,
      proposalStates: item.proposalStates && typeof item.proposalStates === "object" ? { ...item.proposalStates } : undefined,
      drafts: item.drafts && typeof item.drafts === "object" ? { ...item.drafts } : undefined,
      memoryChanges: Array.isArray(item.memoryChanges) ? item.memoryChanges.slice(0, 4) : undefined,
      chem: item.chem && typeof item.chem === "object"
        ? { source: item.chem.source === "library" ? "library" : "ai", mechanism: item.chem.mechanism ?? null }
        : undefined,
      chemProblems: Array.isArray(item.chemProblems) ? item.chemProblems.slice(0, 4).map(String) : undefined,
      units: typeof item.units === "number" ? item.units : undefined,
      own: item.own && typeof item.own === "object" && typeof item.own.model === "string" ? { ...item.own } : undefined,
      thinkMs: typeof item.thinkMs === "number" ? item.thinkMs : undefined,
      thought: typeof item.thought === "string" ? item.thought.slice(0, 6000) : undefined,
      logId: typeof item.logId === "number" ? item.logId : undefined,
      feedback: item.feedback === "up" || item.feedback === "down" ? item.feedback : undefined,
      imageText: typeof item.imageText === "string" ? item.imageText.slice(0, 3000) : undefined,
      about: typeof item.about === "string" ? item.about : undefined,
      chemContext: item.chemContext && typeof item.chemContext === "object" ? { ...item.chemContext } : undefined,
      mode: item.mode === "chem" ? "chem" : undefined,
      run: item.run && typeof item.run.id === "string" && typeof item.run.at === "number" ? { id: item.run.id, at: item.run.at } : undefined,
    }));
}

function renderAssistantMarkdown(content: string) {
  return renderMarkdown(normalizeAiTextControlEscapes(content));
}

function normalizeGeneratedImages(value: unknown): CampusAssistantGeneratedImage[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const images = value
    .filter((item): item is CampusAssistantGeneratedImage => (
      Boolean(item)
      && typeof item.url === "string"
      && /^\/uploads\/assistant-generated\/\d{4}\/\d{2}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:png|jpg)$/u.test(item.url)
      && typeof item.alt === "string"
    ))
    .slice(0, 1)
    .map((item) => ({
      url: item.url,
      alt: item.alt.trim().slice(0, 200) || "拾间AI生成的图片",
    }));
  return images.length ? images : undefined;
}

function openGeneratedImages(images: CampusAssistantGeneratedImage[], index: number) {
  openImageGallery(images.map((image, imageIndex) => ({
    src: image.url,
    title: image.alt || `拾间AI生成图片 ${imageIndex + 1}`,
    alt: image.alt,
  })), index, { className: "cpu-ai-image-viewer" });
}

function normalizeAssistantSources(value: unknown): CampusAssistantSource[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const seen = new Set<string>();
  const sources = value
    .filter((item): item is CampusAssistantSource => Boolean(
      item
      && typeof item.url === "string"
      // 网页来源，或拾间AI 引用的论坛帖子、同步公告（站内路径）。
      && (/^https?:\/\/[^\s<>"']+$/iu.test(item.url) || /^\/forum\/topic\/\d{1,10}$/u.test(item.url))
      && typeof item.title === "string",
    ))
    .map((item) => ({
      url: item.url.trim().slice(0, 500),
      title: item.title.trim().slice(0, 120) || "网页来源",
    }))
    .filter((item) => {
      if (seen.has(item.url)) return false;
      seen.add(item.url);
      return true;
    })
    .slice(0, 5);
  return sources.length ? sources : undefined;
}

function writeSessions() {
  try { localStorage.setItem(currentHistoryKey(), JSON.stringify(sessions.value)); } catch { /* ignore */ }
}

function rememberActiveSession(sessionId: string) {
  try { localStorage.setItem(currentActiveHistoryKey(), sessionId); } catch { /* ignore */ }
}

function markNewSession() {
  try { localStorage.setItem(currentActiveHistoryKey(), NEW_SESSION_SENTINEL); } catch { /* ignore */ }
}

/**
 * 云端只同步对话文字；步骤、卡片和草稿只存在本机。合并云端记录后按同一角色、同一内容
 * 把这些字段接回去，否则每次打开页面卡片都会消失。
 */
function restoreLocalOnlyMessageFields(merged: ConversationSession, local: ConversationSession | undefined): ConversationSession {
  if (!local) return merged;
  const pool = local.messages.filter((item) => (
    item.steps || item.proposals || item.memoryChanges || item.drafts || item.thinkMs || item.logId || item.about || item.mode || item.chemProblems || item.run
  ));
  if (!pool.length) return merged;
  const used = new Set<ConversationMessage>();
  return {
    ...merged,
    messages: merged.messages.map((message) => {
      const match = pool.find((item) => !used.has(item) && item.role === message.role && item.content === message.content);
      if (!match) return message;
      used.add(match);
      return {
        ...message,
        steps: match.steps,
        proposals: match.proposals,
        proposalStates: match.proposalStates,
        drafts: match.drafts,
        memoryChanges: match.memoryChanges,
        chemProblems: match.chemProblems,
        units: match.units,
        own: match.own,
        thinkMs: match.thinkMs,
        thought: match.thought,
        logId: match.logId,
        feedback: match.feedback,
        about: match.about,
        chemContext: match.chemContext,
        mode: match.mode,
        run: match.run,
      };
    }),
  };
}

async function hydrateCloudSessions() {
  cloudSyncState.value = "syncing";
  try {
    const cloudSessions = await searchApi.listAssistantConversations({
      suppressErrorMessage: true,
    });

    for (const item of cloudSessions) {
      if (item.deletedAt) recordConversationDeletion(item.id, item.deletedAt);
    }
    const deletedIds = new Set(Object.keys(readConversationDeletions()));
    // Re-read current state after the request. A conversation may have been
    // deleted while the cloud list was in flight, so the pre-request snapshot
    // must never be merged back in.
    const localSessions = sessions.value
      .filter((item) => !deletedIds.has(item.id))
      .map(toCloudConversation);
    const liveCloudSessions = cloudSessions
      .filter((item) => !item.deletedAt && !deletedIds.has(item.id))
      .map(normalizeConversationSession)
      .filter((item): item is ConversationSession => Boolean(item));
    const localById = new Map(sessions.value.map((item) => [item.id, item]));
    sessions.value = mergeAssistantHistorySessions(
      localSessions.map(normalizeConversationSession).filter((item): item is ConversationSession => Boolean(item)),
      liveCloudSessions,
      deletedIds,
      MAX_SESSIONS,
    ).map((item) => restoreLocalOnlyMessageFields(item, localById.get(item.id)));
    writeSessions();

    const activeMarker = readActiveSessionMarker();
    if (!messages.value.length && activeMarker !== NEW_SESSION_SENTINEL) {
      const restored = restoreActiveSession(sessions.value);
      if (restored) {
        activeSessionId.value = restored.id;
        messages.value = cloneMessages(restored.messages);
        messageSeq = messages.value.reduce((max, item) => Math.max(max, item.id), messageSeq);
        rememberActiveSession(restored.id);
        scrollConversation(true);
      }
    }

    const cloudMap = new Map(
      cloudSessions
        .filter((item) => !item.deletedAt)
        .map((item) => [item.id, item.updatedAt]),
    );
    for (const local of localSessions) {
      if ((cloudMap.get(local.id) ?? -1) >= local.updatedAt) continue;
      const saved = await searchApi.saveAssistantConversation(local, {
        suppressErrorMessage: true,
      });
      applyCloudSaveResult(saved);
    }
    const staleCloudIds = cloudSessions
      .filter((item) => !item.deletedAt && deletedIds.has(item.id))
      .map((item) => item.id);
    if (staleCloudIds.length) {
      await Promise.allSettled(staleCloudIds.map((id) => syncConversationDeletion(id)));
    }
    cloudSyncState.value = "ready";
  } catch {
    cloudSyncState.value = "error";
  }
}

function queueCloudSync(session: ConversationSession) {
  if (!auth.isLoggedIn || !session.messages.length || isConversationDeleted(session.id)) return;
  pendingCloudSession = normalizeConversationSession(toCloudConversation(session));
  window.clearTimeout(cloudSyncTimer);
  cloudSyncTimer = window.setTimeout(() => {
    cloudSyncTimer = 0;
    void flushCloudSync();
  }, 240);
}

async function flushCloudSync() {
  if (!auth.isLoggedIn || !pendingCloudSession) return;
  const pending = pendingCloudSession;
  pendingCloudSession = null;
  if (isConversationDeleted(pending.id)) return;
  try {
    const saved = await searchApi.saveAssistantConversation(toCloudConversation(pending), {
      suppressErrorMessage: true,
    });
    applyCloudSaveResult(saved);
    cloudSyncState.value = "ready";
  } catch {
    cloudSyncState.value = "error";
  }
}

function toCloudConversation(session: ConversationSession): CampusAssistantConversation {
  return {
    id: session.id,
    title: session.title.slice(0, 80) || "历史对话",
    updatedAt: session.updatedAt,
    messages: cloneMessages(session.messages)
      .filter((item) => item.content.trim())
      .slice(-MAX_MESSAGES_PER_SESSION)
      .map(({
        streaming: _streaming,
        streamStatus: _streamStatus,
        steps: _steps,
        proposals: _proposals,
        proposalStates: _proposalStates,
        drafts: _drafts,
        memoryChanges: _memoryChanges,
        chemProblems: _chemProblems,
        units: _units,
        own: _own,
        thinkMs: _thinkMs,
        thought: _thought,
        logId: _logId,
        feedback: _feedback,
        about: _about,
        chemContext: _chemContext,
        mode: _mode,
        run: _run,
        ...item
      }) => item),
  };
}

function normalizeConversationSession(input: CampusAssistantConversation): ConversationSession | null {
  if (!input || input.deletedAt || typeof input.id !== "string" || !Array.isArray(input.messages)) return null;
  const normalizedMessages = cloneMessages(input.messages);
  if (!normalizedMessages.length) return null;
  return {
    id: input.id,
    title: String(input.title || "").slice(0, 80) || "历史对话",
    updatedAt: Number(input.updatedAt) || Date.now(),
    messages: normalizedMessages,
  };
}

function readActiveSessionMarker() {
  try { return localStorage.getItem(currentActiveHistoryKey()) || ""; } catch { return ""; }
}

function currentHistoryKey() {
  return auth.user?.id ? `${HISTORY_KEY}:user:${auth.user.id}` : HISTORY_KEY;
}

function currentActiveHistoryKey() {
  return auth.user?.id ? `${ACTIVE_HISTORY_KEY}:user:${auth.user.id}` : ACTIVE_HISTORY_KEY;
}

function currentDeletedHistoryKey() {
  return auth.user?.id ? `${DELETED_HISTORY_KEY}:user:${auth.user.id}` : DELETED_HISTORY_KEY;
}

function readConversationDeletions(): Record<string, number> {
  try {
    const parsed = JSON.parse(localStorage.getItem(currentDeletedHistoryKey()) || "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed)
        .filter(([id, timestamp]) => id && Number.isFinite(Number(timestamp)))
        .map(([id, timestamp]) => [id, Number(timestamp)]),
    );
  } catch {
    return {};
  }
}

function recordConversationDeletion(sessionId: string, deletedAt = Date.now()) {
  const current = readConversationDeletions();
  current[sessionId] = Math.max(current[sessionId] || 0, deletedAt);
  const entries = Object.entries(current)
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_LOCAL_TOMBSTONES);
  try {
    localStorage.setItem(currentDeletedHistoryKey(), JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // A failed persistence write must not block the optimistic local removal.
  }
}

function isConversationDeleted(sessionId: string) {
  return Boolean(readConversationDeletions()[sessionId]);
}

async function syncConversationDeletion(sessionId: string) {
  try {
    const result = await searchApi.deleteAssistantConversation(sessionId, {
      suppressErrorMessage: true,
    });
    recordConversationDeletion(sessionId, result.deletedAt || Date.now());
    cloudSyncState.value = "ready";
  } catch {
    cloudSyncState.value = "error";
    throw new Error("history deletion sync failed");
  }
}

function applyCloudSaveResult(saved: CampusAssistantConversation) {
  if (!saved.deletedAt) return;
  recordConversationDeletion(saved.id, saved.deletedAt);
  sessions.value = sessions.value.filter((item) => item.id !== saved.id);
  writeSessions();
  if (activeSessionId.value === saved.id) void startNewConversation();
}

function migrateLegacyHistoryForCurrentUser() {
  const userId = auth.user?.id;
  if (!userId) return;
  const scopedHistoryKey = currentHistoryKey();
  if (localStorage.getItem(scopedHistoryKey)) return;
  const owner = localStorage.getItem(LEGACY_HISTORY_OWNER_KEY);
  if (owner && owner !== String(userId)) return;
  const legacyHistory = localStorage.getItem(HISTORY_KEY);
  if (!legacyHistory) return;
  localStorage.setItem(scopedHistoryKey, legacyHistory);
  const legacyActive = localStorage.getItem(ACTIVE_HISTORY_KEY);
  if (legacyActive) localStorage.setItem(currentActiveHistoryKey(), legacyActive);
  localStorage.setItem(LEGACY_HISTORY_OWNER_KEY, String(userId));
}

function createSessionId() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeRequestError(error: unknown, fallback: string) {
  const response = (error as { response?: { status?: number; data?: { message?: string } } })?.response;
  if (response?.status && response.status < 500) return response.data?.message || fallback;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

function open(item: any) {
  const url = typeof item?.url === "string" ? item.url.trim() : "";
  if (!url) {
    ElMessage.warning("该入口暂未配置链接");
    return;
  }
  if ((item?.requireLogin || item?.needSso) && !auth.isLoggedIn) {
    router.push({ name: "login", query: { redirect: url } });
    return;
  }
  if (url.startsWith("/")) {
    router.push(url);
    return;
  }
  if (url.startsWith("tel:") || url.startsWith("mailto:")) {
    window.location.href = url;
    return;
  }
  if (/^https?:\/\//i.test(url)) {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  ElMessage.warning("该入口链接格式暂不支持");
}

onBeforeUnmount(() => {
  document.removeEventListener("visibilitychange", handleVisibility);
  cancelActiveAssistant();
  if (scrollFrame) cancelAnimationFrame(scrollFrame);
  releaseConversationAnchor();
  window.visualViewport?.removeEventListener("resize", handleComposerViewportChange);
  dockedHistoryMedia?.removeEventListener("change", handleDockedHistoryMediaChange);
  window.clearTimeout(copiedTimer);
  window.clearTimeout(cloudSyncTimer);
  if (pendingCloudSession) void flushCloudSync();
});
</script>

<style src="./sjTheme.css"></style>
<style scoped src="./assistant.css"></style>
