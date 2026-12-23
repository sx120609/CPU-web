<template>
  <div class="th-chat">
    <header class="th-chat-head">
      <button type="button" class="th-chat-back" aria-label="返回" @click="goBack">
        <el-icon><ArrowLeft /></el-icon>
      </button>
      <div class="th-chat-title">
        <strong>{{ detail?.room.name || "社群" }}<em v-if="detail" class="th-chip is-brand">{{ detail.room.categoryLabel }}</em></strong>
        <span v-if="detail">{{ detail.visitorCount }} 位同学 · {{ detail.hostCount }} 位小艾绒<template v-if="detail.me"> · 我是 {{ detail.me.alias }}</template></span>
      </div>
      <el-dropdown v-if="detail" trigger="click" @command="onCommand">
        <el-button text aria-label="更多操作"><el-icon><MoreFilled /></el-icon></el-button>
        <template #dropdown>
          <el-dropdown-menu>
            <template v-if="detail.canModerate">
              <el-dropdown-item v-if="detail.room.status === 'active'" command="edit">编辑社群</el-dropdown-item>
              <el-dropdown-item command="members">成员管理</el-dropdown-item>
              <el-dropdown-item v-if="detail.room.status === 'active'" command="close">关闭社群</el-dropdown-item>
            </template>
            <el-dropdown-item v-if="detail.me" command="leave" :divided="detail.canModerate">退出社群</el-dropdown-item>
            <el-dropdown-item v-if="!detail.me && !detail.canModerate" command="noop" disabled>只读查看</el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </header>

    <div v-if="detail" class="th-help th-room-rules" role="note">
      <button type="button" class="th-help-summary" :aria-expanded="rulesExpanded" @click="rulesExpanded = !rulesExpanded">
        <span class="th-rules-line">只显示虚拟 ID · 不打听身份、不交换联系方式</span>
        <em>{{ rulesExpanded ? "收起" : "群规" }}</em>
      </button>
      <template v-if="rulesExpanded">
        <p>这里只显示虚拟 ID。请互相温柔以待，不要打听身份、交换联系方式或互加好友。长按一条消息（电脑上右键）可以引用回复。</p>
        <p v-if="detail.me?.role === 'visitor'">群管理员（小艾绒）担心你的状况时可能会私聊你，私聊只有你们两个人能看到，回不回复由你决定。</p>
        <p v-if="detail.room.intro">{{ detail.room.intro }}</p>
      </template>
    </div>

    <div ref="body" class="th-chat-body" aria-live="polite" @scroll.passive="scroller.onScroll">
      <div v-if="loading" class="th-empty">加载中…</div>
      <div v-else-if="error" class="th-empty"><p>{{ error }}</p><el-button @click="router.push('/treehole')">回到树洞</el-button></div>
      <template v-else>
        <el-button v-if="hasMore" class="th-chat-more" text size="small" :loading="loadingOlder" @click="loadOlder">查看更早的消息</el-button>
        <div v-if="!messages.length" class="th-system">还没有人说话，可以先打个招呼。</div>
        <template v-for="{ message, day, showAuthor, showTime } in lines" :key="message.id">
          <div v-if="day" class="th-day">{{ day }}</div>
          <div v-if="message.kind === 'notice'" class="th-system">{{ message.content }}</div>
          <div
            v-else
            class="th-msg"
            :class="{ 'is-mine': message.mine, 'is-grouped': !showAuthor, 'is-selected': selectedId === message.id, 'is-flash': flashId === message.id }"
            :data-mid="message.id"
          >
            <span v-if="!message.mine && showAuthor" class="th-msg-author" :class="{ 'is-host': message.isHost }">{{ message.alias }}{{ message.isHost ? "（管理员）" : "" }}</span>
            <div v-if="message.recalled && !message.content && !message.image" class="th-bubble is-recalled">消息已被管理员撤回</div>
            <div v-else-if="message.image" class="th-bubble th-bubble-image" :class="{ 'is-recalled': message.recalled, 'is-tappable': actionsOf(message).any }" v-on="pressOn(message.id)">
              <button v-if="message.quote" type="button" class="th-quote" @click.stop="jumpTo(message.quote)">
                <span class="th-quote-author">{{ message.quote.alias }}</span>
                <span class="th-quote-text">{{ quoteText(message.quote) }}</span>
              </button>
              <TreeholeImage :image="message.image" :mine="message.mine" />
              <div v-if="message.content" class="th-bubble-caption">{{ message.content }}</div>
              <button v-if="actionsOf(message).quote" type="button" class="th-bubble-quick" title="引用" aria-label="引用这条消息" @click.stop="startQuote(message)"><el-icon><ChatLineSquare /></el-icon></button>
            </div>
            <div v-else class="th-bubble" :class="{ 'is-recalled': message.recalled, 'is-tappable': actionsOf(message).any }" v-on="pressOn(message.id)">
              <button v-if="message.quote" type="button" class="th-quote" @click.stop="jumpTo(message.quote)">
                <span class="th-quote-author">{{ message.quote.alias }}</span>
                <span class="th-quote-text">{{ quoteText(message.quote) }}</span>
              </button>
              <span>{{ message.content }}</span>
              <button v-if="actionsOf(message).quote" type="button" class="th-bubble-quick" title="引用" aria-label="引用这条消息" @click.stop="startQuote(message)"><el-icon><ChatLineSquare /></el-icon></button>
            </div>
            <div v-if="showTime || selectedId === message.id || (message.recalled && message.content)" class="th-msg-tools">
              <span class="th-msg-time">{{ clockText(message.createdAt) }}<template v-if="message.recalled && message.content"> · 已撤回</template></span>
              <template v-if="selectedId === message.id">
                <button v-if="actionsOf(message).quote" type="button" class="th-msg-action" @click="startQuote(message)">引用</button>
                <button v-if="actionsOf(message).copy" type="button" class="th-msg-action is-plain" @click="copy(message)">复制</button>
                <button v-if="actionsOf(message).chat" type="button" class="th-msg-action" @click="startChat(message.memberId, message.alias)">私聊</button>
                <button v-if="actionsOf(message).recall" type="button" class="th-msg-action is-danger" @click="recall(message.id)">撤回</button>
              </template>
            </div>
          </div>
        </template>
        <div v-if="quoteTip.visible.value && detail?.me && detail.room.status === 'active' && messages.length" class="th-system th-tip">
          <span>{{ quoteTip.text }}</span><button type="button" @click="quoteTip.dismiss()">知道了</button>
        </div>
      </template>
    </div>
    <button v-if="scroller.unseen.value" type="button" class="th-jump" @click="scroller.toBottom(true)">
      <el-icon aria-hidden="true"><ArrowDown /></el-icon>{{ scroller.unseen.value }} 条新消息
    </button>

    <footer v-if="detail" class="th-chat-foot">
      <div v-if="detail.room.status !== 'active'" class="th-chat-closed">社群已关闭{{ detail.room.closeReason ? `：${detail.room.closeReason}` : "" }}</div>
      <div v-else-if="!detail.me" class="th-chat-closed">你正在以核心管理员身份查阅，查阅已记入操作日志。</div>
      <template v-else>
        <div v-if="quoting" class="th-quote-bar">
          <div class="th-quote-bar-copy">
            <strong>回复 {{ quoting.alias }}</strong>
            <span>{{ quoting.kind === "image" ? `[图片] ${quoting.content}` : quoting.content }}</span>
          </div>
          <button type="button" class="th-quote-bar-close" aria-label="取消引用" @click="quoting = null"><el-icon><Close /></el-icon></button>
        </div>
        <Composer ref="composer" :send="send" :draft-key="`room-${detail.room.id}`" :max-length="1000" placeholder="在这里说出来，大家都在" @focus="onComposerFocus" />
      </template>
    </footer>

    <RoomEditor v-if="detail?.canModerate" v-model="editorOpen" :room="detail.room" @saved="onEdited" />
    <el-drawer v-model="membersOpen" title="成员" size="min(100vw, 420px)" append-to-body>
      <div class="th-rows th-drawer-rows">
        <div v-for="member in members" :key="member.id" class="th-row">
          <div class="th-row-copy">
            <div class="th-row-title">
              {{ member.alias }}
              <em v-if="member.role === 'host'" class="th-chip is-brand">管理员</em>
              <em v-if="member.mine" class="th-chip">我</em>
            </div>
            <p class="th-meta"><span v-if="member.recommendedBy">{{ member.recommendedBy }} 推荐</span><span>{{ timeText(member.joinedAt) }} 进群</span></p>
          </div>
          <el-button v-if="member.canChat" size="small" text type="primary" @click="startChat(member.id, member.alias, member.chatSessionId)">{{ member.chatSessionId ? "继续私聊" : "私聊" }}</el-button>
          <el-button v-if="!member.mine && (member.role === 'visitor' || canRemoveHosts)" size="small" text type="danger" @click="removeMember(member.id, member.alias)">移出</el-button>
        </div>
      </div>
      <p v-if="detail?.isRoomAdmin" class="th-sub th-drawer-note">担心某位同学时可以私聊。私聊只有你和这位同学能看到（核心管理员可查阅），对方会收到提醒；需要时可以在私聊里标记高危转介。</p>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { ElMessage, ElMessageBox } from "element-plus";
import { ArrowDown, ArrowLeft, ChatLineSquare, Close, MoreFilled } from "@element-plus/icons-vue";
import {
  treeholeApi,
  type TreeholeRoomDetail,
  type TreeholeRoomInfo,
  type TreeholeRoomMember,
  type TreeholeRoomMessage,
  type TreeholeRoomQuote,
} from "@/api/treehole";
import Composer from "./Composer.vue";
import RoomEditor from "./RoomEditor.vue";
import TreeholeImage from "./TreeholeImage.vue";
import { chatLines, clockText, copyMessageText, errorText, timeText, useChatScroll, useMessagePress, usePolling, useQuoteTip } from "./shared";
import "./treehole.css";

const route = useRoute();
const router = useRouter();
const roomId = computed(() => Number(route.params.id));

const detail = ref<TreeholeRoomDetail | null>(null);
const messages = ref<TreeholeRoomMessage[]>([]);
const hasMore = ref(false);
const loading = ref(true);
const loadingOlder = ref(false);
const error = ref("");
const body = ref<HTMLElement | null>(null);
const membersOpen = ref(false);
const editorOpen = ref(false);
const members = ref<TreeholeRoomMember[]>([]);
const rulesExpanded = ref(typeof window !== "undefined" && window.innerWidth >= 640);
const quoting = ref<TreeholeRoomMessage | null>(null);
const flashId = ref<number | null>(null);
const composer = ref<{ focus: () => void } | null>(null);

// 轮询用的进度：只跟着服务端给的批次走。自己刚发出的消息不算，否则夹在上次轮询和它之间的对方消息会被跳过。
let syncedId = 0;
function advanceSynced(list: Array<{ id: number }>) {
  for (const message of list) if (message.id > syncedId) syncedId = message.id;
}

// 群管理员（洞主）之间不能互相移出，核心管理员可以。
const canRemoveHosts = computed(() => Boolean(detail.value?.isCoreAdmin));

const scroller = useChatScroll(body);
const scrollToBottom = () => scroller.toBottom();
const lines = computed(() => chatLines(messages.value, (message) => (message.kind === "notice" ? "notice" : String(message.memberId))));

/** 合并消息，返回其中新增的条数。 */
function mergeMessages(incoming: TreeholeRoomMessage[]) {
  if (!incoming.length) return 0;
  const byId = new Map(messages.value.map((message) => [message.id, message]));
  let added = 0;
  for (const message of incoming) {
    if (!byId.has(message.id)) added += 1;
    byId.set(message.id, message);
  }
  messages.value = [...byId.values()].sort((a, b) => a.id - b.id);
  return added;
}

/** 选中一条消息后能做什么：成员可以引用，群管理员可以私聊发消息的同学，管理员可以撤回别人的消息。 */
function actionsOf(message: TreeholeRoomMessage) {
  const value = detail.value;
  const live = Boolean(value) && value!.room.status === "active" && !message.recalled;
  const quote = live && Boolean(value!.me);
  const chat = live && value!.isRoomAdmin && !message.isHost && !message.mine;
  const recall = Boolean(value?.canModerate) && !message.mine && !message.recalled;
  const copy = !message.recalled && Boolean(message.content);
  return { quote, chat, recall, copy, any: quote || chat || recall || copy };
}

// 长按（电脑上右键，点一下也行）选中消息，下面才出现“引用”“私聊”“撤回”，不在每条消息下面都摆按钮。
const { selectedId, handlers: pressOn } = useMessagePress(body, (id) => {
  const message = messages.value.find((item) => item.id === id);
  return Boolean(message) && actionsOf(message!).any;
});
const quoteTip = useQuoteTip();

async function copy(message: TreeholeRoomMessage) {
  const copied = await copyMessageText(message.content);
  selectedId.value = null;
  if (copied) ElMessage.success("已复制");
  else ElMessage.warning("没能复制，可以手动选中文字");
}

function quoteText(quote: TreeholeRoomQuote) {
  if (quote.state === "recalled") return "消息已撤回";
  if (quote.state === "hidden") return "你进群之前的消息";
  return quote.text;
}

function startQuote(message: TreeholeRoomMessage) {
  quoting.value = message;
  selectedId.value = null;
  quoteTip.dismiss();
  composer.value?.focus();
}

let flashTimer: ReturnType<typeof setTimeout> | null = null;
/** 点引用跳到原消息；原消息还没加载（在更早的记录里）时提示一句。 */
function jumpTo(quote: TreeholeRoomQuote) {
  if (quote.state === "hidden") return;
  const target = body.value?.querySelector<HTMLElement>(`[data-mid="${quote.id}"]`);
  if (!target) {
    ElMessage.info(hasMore.value ? "原消息在更早的记录里，点上面的“查看更早的消息”可以翻到" : "原消息已经不在这里了");
    return;
  }
  target.scrollIntoView({ block: "center", behavior: "smooth" });
  flashId.value = quote.id;
  if (flashTimer) clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { flashId.value = null; }, 1600);
}

function markRecalled(ids: Set<number>) {
  messages.value = messages.value.map((message) => {
    if (ids.has(message.id)) return { ...message, recalled: true, content: "", image: null, quote: null };
    if (message.quote && ids.has(message.quote.id)) return { ...message, quote: { ...message.quote, state: "recalled" as const, text: "" } };
    return message;
  });
  if (quoting.value && ids.has(quoting.value.id)) quoting.value = null;
}

// 键盘弹起时先等可视区域缩小，再贴底。
function onComposerFocus() {
  if (scroller.nearBottom()) window.setTimeout(() => void scroller.toBottom(), 300);
}

let stopResizeTracking: () => void = () => undefined;
onBeforeUnmount(() => {
  stopResizeTracking();
  if (flashTimer) clearTimeout(flashTimer);
});

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const result = await treeholeApi.room(roomId.value);
    detail.value = result;
    messages.value = result.messages;
    syncedId = 0;
    advanceSynced(result.messages);
    hasMore.value = result.hasMore;
    loading.value = false;
    await scrollToBottom();
    stopResizeTracking();
    stopResizeTracking = scroller.keepBottomOnResize();
  } catch (cause) {
    error.value = errorText(cause, "社群不存在或你不在群里");
    loading.value = false;
  }
}

async function poll() {
  if (!detail.value || loading.value) return;
  const settle = scroller.beforeIncoming();
  const id = roomId.value;
  const result = await treeholeApi.roomMessages(id, { after: syncedId });
  if (id !== roomId.value) return;
  advanceSynced(result.messages);
  detail.value.room = result.room;
  if (!result.memberActive && detail.value.me) {
    detail.value.me = null;
    ElMessage.warning("你已不在这个社群里");
  }
  if (!detail.value.me) quoting.value = null;
  if (result.recalledIds.length) markRecalled(new Set(result.recalledIds));
  await settle(mergeMessages(result.messages));
}

usePolling(poll, () => (detail.value?.room.status === "active" ? 3_000 : 30_000));

async function loadOlder() {
  const first = messages.value[0];
  if (!first) return;
  loadingOlder.value = true;
  const el = body.value;
  const previousHeight = el?.scrollHeight ?? 0;
  try {
    const result = await treeholeApi.roomMessages(roomId.value, { before: first.id });
    hasMore.value = result.hasMore;
    mergeMessages(result.messages);
    await nextTick();
    if (el) el.scrollTop = el.scrollHeight - previousHeight;
  } finally {
    loadingOlder.value = false;
  }
}

async function send(payload: { content: string; imageId: number | null }) {
  const message = await treeholeApi.sendRoom(roomId.value, { ...payload, replyToId: quoting.value?.id ?? null });
  quoting.value = null;
  mergeMessages([message]);
  await scrollToBottom();
}

/** 群管理员私聊群里的某位同学：先写一句开场白，再进到这段一对一对话里。 */
async function startChat(memberId: number, alias: string, sessionId: number | null = null) {
  if (sessionId) {
    router.push(`/treehole/session/${sessionId}`);
    return;
  }
  const result = await ElMessageBox.prompt(
    `会单独开一段只有你和 ${alias} 能看到的对话（核心管理员可查阅），对方会收到提醒。你依然看不到对方的真实身份。`,
    `私聊 ${alias}`,
    {
      confirmButtonText: "发送",
      cancelButtonText: "取消",
      inputType: "textarea",
      inputPlaceholder: "先写一句开场白，说明来意。比如：看到你刚才在群里说的话，有点担心你，想单独和你聊聊。",
      inputValidator: (value: string) => {
        const length = (value || "").trim().length;
        return (length >= 2 && length <= 1000) || "开场白写 2 到 1000 个字";
      },
    },
  ).catch(() => null);
  if (!result) return;
  const content = String(result.value).trim();
  const chat = await treeholeApi.chatWithMember(roomId.value, memberId, content);
  if (chat.existing) {
    // 已经有一段没结束的私聊：不重复开，把刚写的话放进那边的输入框。
    try { sessionStorage.setItem(`cpu-treehole-draft:session-${chat.id}`, content); } catch { /* 存不了就算了 */ }
    ElMessage.info(`你和 ${alias} 已经有一段私聊，刚写的话放在输入框里了`);
  }
  selectedId.value = null;
  membersOpen.value = false;
  router.push(`/treehole/session/${chat.id}`);
}

function goBack() {
  if (window.history.state?.back) router.back();
  else router.push(detail.value?.me?.role === "host" ? "/treehole/host?tab=rooms" : detail.value?.me ? "/treehole/rooms" : "/treehole/admin?tab=rooms");
}

async function onEdited(result: { id: number } | TreeholeRoomInfo) {
  if (detail.value && "name" in result) detail.value.room = result;
  await poll();
}

async function onCommand(command: string) {
  if (command === "edit") {
    editorOpen.value = true;
    return;
  }
  if (command === "members") {
    members.value = await treeholeApi.roomMembers(roomId.value);
    membersOpen.value = true;
    return;
  }
  if (command === "close") {
    const result = await ElMessageBox.prompt("关闭后成员都无法再进入，聊天记录会留存在后台。", "关闭社群", {
      confirmButtonText: "关闭",
      cancelButtonText: "取消",
      inputPlaceholder: "关闭原因",
      inputValidator: (value: string) => (value && value.trim().length >= 2) || "请写明关闭原因",
    }).catch(() => null);
    if (!result) return;
    await treeholeApi.closeRoom(roomId.value, String(result.value).trim());
    ElMessage.success("社群已关闭");
    await load();
    return;
  }
  if (command === "leave") {
    const confirmed = await ElMessageBox.confirm(detail.value?.me?.role === "host"
      ? "退出后不再是这个社群的管理员，可以从社群列表重新加入。"
      : "退出后可以从社群列表重新加入，但看不到之前的消息，虚拟 ID 也可能会变。", "退出社群？", {
      confirmButtonText: "退出",
      cancelButtonText: "取消",
    }).then(() => true, () => false);
    if (!confirmed) return;
    await treeholeApi.leaveRoom(roomId.value);
    ElMessage.success("已退出");
    router.push(detail.value?.me?.role === "host" ? "/treehole/host?tab=rooms" : "/treehole");
  }
}

async function recall(messageId: number) {
  const confirmed = await ElMessageBox.confirm("撤回后其他人看不到这条消息，核心管理员会收到违规记录。", "撤回这条消息？", {
    confirmButtonText: "撤回",
    cancelButtonText: "取消",
  }).then(() => true, () => false);
  if (!confirmed) return;
  await treeholeApi.recallRoomMessage(roomId.value, messageId);
  selectedId.value = null;
  markRecalled(new Set([messageId]));
}

async function removeMember(memberId: number, alias: string) {
  const result = await ElMessageBox.prompt(`把 ${alias} 移出社群，核心管理员会收到违规记录。`, "移出成员", {
    confirmButtonText: "移出",
    cancelButtonText: "取消",
    inputPlaceholder: "移出原因",
    inputValidator: (value: string) => (value && value.trim().length >= 2) || "请写明原因",
  }).catch(() => null);
  if (!result) return;
  await treeholeApi.removeMember(roomId.value, memberId, String(result.value).trim());
  members.value = await treeholeApi.roomMembers(roomId.value);
  await poll();
}

watch(roomId, load);
onMounted(load);
</script>

<style scoped>
.th-room-rules {
  border-color: var(--cpu-border-soft);
  background: var(--cpu-surface-soft);
  color: var(--cpu-text-secondary);
  font-size: var(--cpu-fs-xs);
}
.th-room-rules p { margin-top: 6px; }
.th-room-badge :deep(.el-badge__content) { top: 6px; }
.th-drawer-note { margin: 12px 2px 0; }
.th-drawer-rows { margin-top: 12px; border: 1px solid var(--cpu-border-soft); border-radius: var(--cpu-radius-m); overflow: hidden; }
</style>
