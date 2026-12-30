<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { cpuLifeApi, type CpuLifeLeaderboard } from "@/api/cpuLife";
import UserAvatar from "@/components/common/UserAvatar.vue";
import { MINI_GAMES_PATH } from "@/data/miniGames";
import { useAuthStore } from "@/stores/auth";
import { useSchoolText } from "@/utils/schoolText";
import { LIFE_SCORE_RULES, lifeSaveScore, type LifeSaveData } from "./cpuLifeSave";
import { useCpuLifeSave, type LifeSyncStatus } from "./useCpuLifeSave";

// 游戏本体是 web/public/games/cpu-life/ 里的独立页面，这里管登录、云存档、排行和成就。
const GAME_PAGE = "/games/cpu-life/index.html";
const AUTH_TIMEOUT_MS = 5_000;

type Dialog = "conflict" | "ranking" | "achievements" | "rejected";
const TITLES: Record<Dialog, string> = {
  conflict: "接着玩哪一份",
  ranking: "全校排行",
  achievements: "成就",
  rejected: "进度没有存到云端",
};
const SYNC_TEXT: Record<LifeSyncStatus, string> = {
  loading: "正在读取",
  guest: "登录后云端保存",
  pending: "等待保存",
  syncing: "正在保存",
  saved: "已存云端",
  offline: "没连上，稍后重试",
  rejected: "没存上，查看原因",
  conflict: "有两份进度",
};

const st = useSchoolText();
const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const frameEl = ref<HTMLIFrameElement | null>(null);
const dialogEl = ref<HTMLElement | null>(null);
const dialog = ref<Dialog | null>(null);
const loaded = ref(false);
const board = ref<CpuLifeLeaderboard | null>(null);
const boardLoading = ref(false);
const boardError = ref("");
const toast = ref("");
let toastTimer = 0;
const notices: string[] = [];
let entered = false;

const { status, detail, conflict, frame, open, push, resolveConflict } = useCpuLifeSave({
  onReceipt: (receipt) => {
    for (const item of receipt.newlyUnlocked) notices.push(`${item.icon} 成就「${st(item.title)}」`);
    showNotice();
  },
});

// 邀请同学、校园卡的链接带着 #…，只在第一次加载时交给游戏。
const entryHash = route.hash;
const frameUrl = computed(() => GAME_PAGE + (frame.value === 1 ? entryHash : ""));
const syncAction = computed(() => status.value === "guest" || status.value === "rejected" || status.value === "offline");

function showNotice() {
  if (toast.value || !notices.length) return;
  toast.value = notices.shift()!;
  toastTimer = window.setTimeout(() => {
    toast.value = "";
    toastTimer = window.setTimeout(showNotice, 250);
  }, 2600);
}

function handleSync() {
  if (status.value === "guest") goToLogin();
  else if (status.value === "rejected") dialog.value = "rejected";
  else if (status.value === "offline") void push();
}

function openBoard(next: "ranking" | "achievements") {
  dialog.value = next;
  void loadBoard();
}

async function loadBoard() {
  if (boardLoading.value) return;
  boardLoading.value = true;
  boardError.value = "";
  try {
    await push();
    board.value = await cpuLifeApi.leaderboard();
  } catch {
    boardError.value = "没有连上服务器，稍后再试";
  } finally {
    boardLoading.value = false;
  }
}

function closeDialog() {
  // 两份进度必须选一份才能接着玩。
  if (dialog.value === "conflict") return;
  dialog.value = null;
}

function choose(choice: "cloud" | "local") {
  dialog.value = null;
  resolveConflict(choice);
}

function onFrameLoad() {
  loaded.value = true;
  if (!dialog.value) frameEl.value?.focus();
}

function reload() {
  window.location.reload();
}

function leave() {
  void router.push(MINI_GAMES_PATH);
}

function goToLogin() {
  void router.push({ name: "login", query: { redirect: router.currentRoute.value.fullPath } });
}

function saveLine(data: LifeSaveData) {
  return `第 ${data.day} 天 · ${data.mastered?.length ?? 0} 学分 · 资金 ¥${data.cash} · 成长值 ${lifeSaveScore(data)}`;
}

function formatTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(date);
}

function handleKey(event: KeyboardEvent) {
  if (event.key === "Escape" && dialog.value) closeDialog();
}

watch(conflict, (value) => {
  if (value) dialog.value = "conflict";
});
watch(frame, () => {
  loaded.value = false;
});
watch(dialog, async (value) => {
  await nextTick();
  if (value) dialogEl.value?.focus();
  else frameEl.value?.focus();
});
watch(() => auth.user?.id ?? null, enter);

function enter(id: number | null) {
  entered = true;
  dialog.value = null;
  board.value = null;
  void open(id);
}

onMounted(async () => {
  document.documentElement.classList.add("yaoda-flight-open");
  window.addEventListener("keydown", handleKey);
  // 刷新页面时登录状态还在路上，等它回来再开局，免得先打开没登录时的进度。
  if (auth.token && !auth.user) {
    await Promise.race([auth.fetchMe(), new Promise((resolve) => window.setTimeout(resolve, AUTH_TIMEOUT_MS))]);
  }
  if (!entered) enter(auth.user?.id ?? null);
});
onBeforeUnmount(() => {
  entered = true;
  document.documentElement.classList.remove("yaoda-flight-open");
  window.removeEventListener("keydown", handleKey);
  window.clearTimeout(toastTimer);
});
</script>

<template>
  <main class="cl-shell" aria-label="药大人生">
    <header class="cl-head">
      <button data-cpu-button="surface" type="button" class="cl-square" aria-label="返回小游戏" @click="leave">←</button>
      <button v-if="syncAction" data-cpu-button="surface" type="button" class="cl-sync action" @click="handleSync">{{ SYNC_TEXT[status] }}</button>
      <span v-else class="cl-sync" role="status">{{ SYNC_TEXT[status] }}</span>
      <button data-cpu-button="surface" type="button" class="cl-tab" @click="openBoard('ranking')">排行</button>
      <button data-cpu-button="surface" type="button" class="cl-tab" @click="openBoard('achievements')">成就</button>
    </header>

    <div class="cl-stage">
      <iframe
        v-if="frame"
        :key="frame"
        ref="frameEl"
        :src="frameUrl"
        title="药大人生"
        allow="autoplay; clipboard-read; clipboard-write; fullscreen; web-share"
        @load="onFrameLoad"
      />
      <p v-if="!loaded" class="cl-loading">正在打开校园</p>
    </div>

    <Transition name="cl-toast">
      <p v-if="toast" class="cl-toast" role="status">{{ toast }}</p>
    </Transition>

    <div v-if="dialog" class="cl-shade" @click.self="closeDialog">
      <section ref="dialogEl" class="cl-dialog" role="dialog" aria-modal="true" :aria-label="TITLES[dialog]" tabindex="-1">
        <header>
          <h2>{{ TITLES[dialog] }}</h2>
          <button v-if="dialog !== 'conflict'" data-cpu-button="surface" type="button" class="cl-square" aria-label="关闭" @click="closeDialog">×</button>
        </header>

        <div v-if="dialog === 'conflict' && conflict" class="cl-content">
          <p>{{ conflict.from === "guest" ? "你登录前也玩过，两份进度只能留一份。" : "你在别的设备上也玩过，两份进度只能留一份。" }}没选的那份会被覆盖。</p>
          <div class="cl-saves">
            <button data-cpu-button="surface" type="button" @click="choose('cloud')"><b>云端的进度</b><span>{{ saveLine(conflict.cloud) }}</span><small>{{ formatTime(conflict.savedAt) }} 保存</small></button>
            <button data-cpu-button="surface" type="button" @click="choose('local')"><b>{{ conflict.from === "guest" ? "登录前的进度" : "这台设备的进度" }}</b><span>{{ saveLine(conflict.local) }}</span></button>
          </div>
        </div>

        <div v-else-if="dialog === 'rejected'" class="cl-content">
          <p>{{ detail }}</p>
          <p class="cl-hint">这台设备上的进度还在，可以接着玩。</p>
          <button data-cpu-button="surface" type="button" class="cl-button" @click="reload">刷新页面</button>
        </div>

        <div v-else-if="dialog === 'ranking'" class="cl-content">
          <p v-if="board" class="cl-hint">{{ board.totalPlayers }} 人上榜<template v-if="board.me">，你排第 {{ board.me.rank }}</template>。同分时用的天数少的排前面。</p>
          <ol v-if="board?.leaderboard.length" class="cl-ranking">
            <li v-for="entry in board.leaderboard" :key="entry.userId" :class="{ me: board.me?.userId === entry.userId }">
              <span>{{ entry.rank }}</span>
              <UserAvatar :size="36" :src="entry.avatar" :name="entry.name" :seed="entry.userId" :alt="entry.name + '的头像'" />
              <div><b>{{ entry.name }}</b><small>{{ entry.bestCredits }} 学分 · 第 {{ entry.bestDay }} 天</small></div>
              <strong>{{ entry.bestScore }}</strong>
            </li>
          </ol>
          <p v-else class="cl-hint">{{ boardError || (boardLoading ? "正在读取" : "还没有人上榜") }}</p>
          <button v-if="status === 'guest'" data-cpu-button="surface" type="button" class="cl-button" @click="goToLogin">登录后上排行</button>
          <details class="cl-rules">
            <summary>成长值怎么算</summary>
            <ul><li v-for="rule in LIFE_SCORE_RULES" :key="rule">{{ rule }}</li></ul>
          </details>
        </div>

        <div v-else-if="dialog === 'achievements'" class="cl-content">
          <ul v-if="board" class="cl-badges">
            <li v-for="item in board.achievements" :key="item.code" :class="{ unlocked: item.unlocked }">
              <span>{{ item.icon }}</span>
              <div><b>{{ st(item.title) }}</b><small>{{ st(item.description) }}</small></div>
              <i>{{ item.unlocked ? "已达成" : `${item.progress}/${item.target}` }}</i>
            </li>
          </ul>
          <p v-else class="cl-hint">{{ boardError || "正在读取" }}</p>
          <button v-if="status === 'guest'" data-cpu-button="surface" type="button" class="cl-button" @click="goToLogin">登录后记录成就</button>
        </div>
      </section>
    </div>
  </main>
</template>

<style scoped src="./cpuLife.css"></style>
