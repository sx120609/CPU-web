import { onBeforeUnmount, ref } from "vue";
import { cpuLifeApi, type CpuLifeSaveReceipt } from "@/api/cpuLife";
import { createLifeState, lifeScore, restoreLifeState, type LifeState } from "./cpuLifeEngine";

const PREFIX = "cpu-web:cpu-life:v1";
/** 有改动后等这么久再传云端，连续操作只传一次。 */
const PUSH_DELAY_MS = 6_000;
const RETRY_DELAY_MS = 30_000;
const LOAD_TIMEOUT_MS = 6_000;

export type LifeSyncStatus = "loading" | "guest" | "pending" | "syncing" | "saved" | "offline" | "rejected" | "conflict";

interface LocalSave {
  /** 本机这份进度是从云端第几版接着玩的。 */
  revision: number;
  /** 有还没传到云端的改动。 */
  dirty: boolean;
  state: LifeState;
}

export interface LifeConflict {
  /** guest：本机这份是登录前玩的。 */
  from: "device" | "guest";
  cloud: LifeState;
  revision: number;
  savedAt: string;
}

/** 站在哪儿不算进度。 */
const progress = (state: LifeState) => JSON.stringify({ ...state, scene: "campus", x: 0, y: 0 });
const same = (left: LifeState, right: LifeState) => progress(left) === progress(right);
const played = (state: LifeState) => state.day > 1 || state.attempts > 0 || state.studied > 0;

/** 药大人生的存档：每一步都写本机，登录后再合并着传云端；两边都有新进度时让玩家选。 */
export function useCpuLifeSave(onReceipt: (receipt: CpuLifeSaveReceipt) => void) {
  const state = ref<LifeState>(createLifeState());
  const status = ref<LifeSyncStatus>("loading");
  const detail = ref("");
  const conflict = ref<LifeConflict | null>(null);
  let userId: number | null = null;
  let revision = 0;
  let dirty = false;
  let timer = 0;
  let pushing = false;
  let session = 0;
  let closed = false;

  const slot = (id: number | null) => `${PREFIX}:save:${id ?? "guest"}`;

  function readLocal(id: number | null): LocalSave | null {
    try {
      const raw = JSON.parse(localStorage.getItem(slot(id)) || "null");
      const restored = restoreLifeState(raw?.state);
      return restored ? { revision: Math.max(0, Math.floor(Number(raw.revision) || 0)), dirty: raw.dirty === true, state: restored } : null;
    } catch {
      return null;
    }
  }

  function writeLocal() {
    // 离开页面后才回来的结果不写本机：玩家可能已经重新进来接着玩了。
    if (closed) return;
    try {
      localStorage.setItem(slot(userId), JSON.stringify({ revision, dirty, state: state.value }));
      const best = Number(localStorage.getItem(`${PREFIX}:best`)) || 0;
      localStorage.setItem(`${PREFIX}:best`, String(Math.max(best, lifeScore(state.value))));
    } catch {
      // 浏览器不让写本机存储时，登录用户仍有云端存档。
    }
  }

  function adopt(next: LifeState, nextRevision: number, nextDirty: boolean) {
    state.value = next;
    revision = nextRevision;
    dirty = nextDirty;
    writeLocal();
    if (dirty) schedule(500);
  }

  /** 进入页面或切换账号时调用：挑出该接着玩的那份进度。 */
  async function open(id: number | null) {
    const current = ++session;
    window.clearTimeout(timer);
    userId = id;
    conflict.value = null;
    detail.value = "";
    const local = readLocal(id);
    state.value = local?.state ?? createLifeState();
    revision = local?.revision ?? 0;
    dirty = local?.dirty ?? false;
    if (id === null) {
      status.value = "guest";
      return;
    }
    status.value = "loading";
    try {
      // 网络不好时最多等几秒，先用本机进度开始；之后保存时再和云端核对。
      const cloud = await Promise.race([
        cpuLifeApi.load(),
        new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error("timeout")), LOAD_TIMEOUT_MS)),
      ]);
      if (current !== session) return;
      const cloudState = cloud ? restoreLifeState(cloud.data) : null;
      status.value = "saved";
      const guest = readLocal(null);
      if (cloud && cloudState) {
        if (local && same(local.state, cloudState)) adopt(cloudState, cloud.revision, false);
        else if (local && dirty && local.revision !== cloud.revision) conflict.value = { from: "device", cloud: cloudState, revision: cloud.revision, savedAt: cloud.savedAt };
        else if (guest && played(guest.state) && !dirty) {
          state.value = guest.state;
          conflict.value = { from: "guest", cloud: cloudState, revision: cloud.revision, savedAt: cloud.savedAt };
        } else if (!local || local.revision !== cloud.revision) adopt(cloudState, cloud.revision, false);
        else if (dirty) schedule(500);
      } else {
        // 云端没有进度：把本机的传上去；这个账号没玩过，就接上登录前的进度。
        const useGuest = guest && played(guest.state) && !(local && played(local.state));
        const source = useGuest ? guest.state : state.value;
        adopt(source, cloud?.revision ?? 0, played(source));
        if (useGuest) forgetGuest();
      }
      if (conflict.value) status.value = "conflict";
    } catch {
      if (current !== session) return;
      status.value = "offline";
      if (dirty) schedule(RETRY_DELAY_MS);
    }
  }

  function forgetGuest() {
    try {
      localStorage.removeItem(slot(null));
    } catch {
      // 同上。
    }
  }

  /** 每走一步调用一次。 */
  function touch() {
    dirty = true;
    writeLocal();
    if (userId === null || conflict.value) return;
    if (status.value !== "syncing") status.value = "pending";
    schedule(PUSH_DELAY_MS);
  }

  function schedule(delay: number) {
    if (closed) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void push(), delay);
  }

  async function push() {
    window.clearTimeout(timer);
    if (userId === null || !dirty || pushing || conflict.value) return;
    const current = session;
    pushing = true;
    dirty = false;
    status.value = "syncing";
    try {
      const receipt = await cpuLifeApi.save(revision, JSON.parse(JSON.stringify(state.value)));
      if (current !== session) return;
      revision = receipt.revision;
      detail.value = "";
      status.value = dirty ? "pending" : "saved";
      writeLocal();
      if (!closed) onReceipt(receipt);
      if (dirty) schedule(PUSH_DELAY_MS);
    } catch (error) {
      if (current !== session) return;
      dirty = true;
      writeLocal();
      const response = (error as { response?: { status?: number; data?: { message?: string } } }).response;
      if (response?.status === 409) await findConflict(current);
      else if (response?.status === 400) {
        status.value = "rejected";
        detail.value = response.data?.message || "进度没有通过校验";
      } else {
        status.value = "offline";
        schedule(RETRY_DELAY_MS);
      }
    } finally {
      pushing = false;
    }
  }

  async function findConflict(current: number) {
    try {
      const cloud = await cpuLifeApi.load();
      if (current !== session) return;
      const cloudState = cloud ? restoreLifeState(cloud.data) : null;
      if (cloud && cloudState && same(state.value, cloudState)) {
        // 上一次其实传成功了，只是没收到回复。
        status.value = "saved";
        adopt(state.value, cloud.revision, false);
      } else if (cloud && cloudState) {
        conflict.value = { from: "device", cloud: cloudState, revision: cloud.revision, savedAt: cloud.savedAt };
        status.value = "conflict";
      } else {
        revision = cloud?.revision ?? 0;
        schedule(500);
      }
    } catch {
      status.value = "offline";
      schedule(RETRY_DELAY_MS);
    }
  }

  function resolveConflict(choice: "cloud" | "local") {
    const pending = conflict.value;
    if (!pending) return;
    conflict.value = null;
    status.value = choice === "cloud" ? "saved" : "pending";
    if (choice === "cloud") adopt(pending.cloud, pending.revision, false);
    else adopt(state.value, pending.revision, true);
    if (pending.from === "guest") forgetGuest();
  }

  function restart() {
    state.value = createLifeState();
    touch();
  }

  /** 切到后台或离开页面时马上传，不等合并。 */
  function flush() {
    if (dirty) void push();
  }

  const handleVisibility = () => {
    if (document.visibilityState === "hidden") flush();
  };
  document.addEventListener("visibilitychange", handleVisibility);
  onBeforeUnmount(() => {
    document.removeEventListener("visibilitychange", handleVisibility);
    flush();
    closed = true;
    window.clearTimeout(timer);
  });

  return { state, status, detail, conflict, open, touch, push, resolveConflict, restart };
}
