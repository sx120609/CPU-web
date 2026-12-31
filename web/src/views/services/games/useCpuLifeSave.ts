import { onBeforeUnmount, ref } from "vue";
import { cpuLifeApi, type CpuLifeSaveReceipt } from "@/api/cpuLife";
import { CPU_LIFE_SAVE_VERSION, lifePlayed, lifeProgress, lifeSaveScore, repairLifeSave, upgradeLifeSave, type LifeSaveData } from "./cpuLifeSave";

const OLD_PREFIX = "cpu-web:cpu-life:v1";
const PREFIX = "cpu-web:cpu-life:v5";
/** 游戏自己的存储键，见 web/scripts/cpu-life-host.js。 */
const GAME_KEY = "yaoda-life.portable.v1";
/** 有改动后等这么久再传云端，连续操作只传一次。 */
const PUSH_DELAY_MS = 12_000;
const RETRY_DELAY_MS = 30_000;
const LOAD_TIMEOUT_MS = 6_000;

export type LifeSyncStatus = "loading" | "guest" | "pending" | "syncing" | "saved" | "offline" | "rejected" | "conflict";

interface LocalSave {
  /** 本机这份进度是从云端第几版接着玩的。 */
  revision: number;
  /** 有还没传到云端的改动。 */
  dirty: boolean;
  data: LifeSaveData;
}

export interface LifeConflict {
  /** guest：本机这份是登录前玩的。 */
  from: "device" | "guest";
  local: LifeSaveData;
  cloud: LifeSaveData;
  revision: number;
  savedAt: string;
}

/** 游戏页从 window.parent.__cpuLifeHost 取到的东西。 */
interface LifeHost {
  scope: string;
  /** 这份进度已经被换掉，游戏页不要再写本机。 */
  closed: boolean;
  changed: (text: string) => void;
}

declare global {
  interface Window {
    __cpuLifeHost?: LifeHost;
  }
}

const same = (left: LifeSaveData, right: LifeSaveData) => lifeProgress(left) === lifeProgress(right);

/**
 * 药大人生的存档：游戏每一步都写本机，登录后再合并着传云端；两边都有新进度时让玩家选。
 * frame 变一次，页面就重新加载一次游戏；0 表示还没挑好进度，先不加载。
 */
export function useCpuLifeSave(options: { onReceipt: (receipt: CpuLifeSaveReceipt) => void }) {
  const frame = ref(0);
  let frames = 0;
  const status = ref<LifeSyncStatus>("loading");
  const detail = ref("");
  const conflict = ref<LifeConflict | null>(null);
  let userId: number | null = null;
  let data: LifeSaveData | null = null;
  let revision = 0;
  let dirty = false;
  let timer = 0;
  let pushing = false;
  let session = 0;
  let closed = false;

  const scopeOf = (id: number | null) => (id === null ? "guest" : `u${id}`);
  const gameKey = (id: number | null) => `${PREFIX}:${scopeOf(id)}:${GAME_KEY}`;
  const metaKey = (id: number | null) => `${PREFIX}:${scopeOf(id)}:sync`;
  const oldKey = (id: number | null) => `${OLD_PREFIX}:save:${id ?? "guest"}`;

  /** 十二月第一版留在本机的存档。 */
  function readOld(id: number | null) {
    return JSON.parse(localStorage.getItem(oldKey(id)) || "null");
  }

  function oldState(id: number | null): unknown {
    try {
      return readOld(id)?.state;
    } catch {
      return null;
    }
  }

  function readLocal(id: number | null): LocalSave | null {
    try {
      const raw = localStorage.getItem(gameKey(id));
      if (raw) {
        const saved = upgradeLifeSave(JSON.parse(raw));
        const meta = JSON.parse(localStorage.getItem(metaKey(id)) || "{}");
        if (saved) return { revision: Math.max(0, Math.floor(Number(meta.revision) || 0)), dirty: meta.dirty !== false, data: saved };
      }
      const old = readOld(id);
      const upgraded = upgradeLifeSave(old?.state);
      return upgraded ? { revision: Math.max(0, Math.floor(Number(old.revision) || 0)), dirty: old.dirty === true, data: upgraded } : null;
    } catch {
      return null;
    }
  }

  function writeMeta() {
    // 离开页面后才回来的结果不写本机：玩家可能已经重新进来接着玩了。
    if (closed) return;
    try {
      localStorage.setItem(metaKey(userId), JSON.stringify({ revision, dirty }));
      if (!data) return;
      const best = Number(localStorage.getItem(`${OLD_PREFIX}:best`)) || 0;
      localStorage.setItem(`${OLD_PREFIX}:best`, String(Math.max(best, lifeSaveScore(data))));
    } catch {
      // 浏览器不让写本机存储时，登录用户仍有云端存档。
    }
  }

  function closeGame() {
    if (window.__cpuLifeHost) window.__cpuLifeHost.closed = true;
    frame.value = 0;
  }

  function startGame() {
    closeGame();
    const host: LifeHost = {
      scope: scopeOf(userId),
      closed: false,
      changed: (text) => {
        if (!host.closed) changed(text);
      },
    };
    window.__cpuLifeHost = host;
    frame.value = ++frames;
  }

  /** 换成这一份进度，写到游戏读的位置。 */
  function adopt(next: LifeSaveData | null, nextRevision: number, nextDirty: boolean) {
    closeGame();
    data = next;
    revision = nextRevision;
    dirty = nextDirty;
    try {
      if (next) localStorage.setItem(gameKey(userId), JSON.stringify(next));
      else localStorage.removeItem(gameKey(userId));
    } catch {
      // 同上。
    }
    writeMeta();
    if (dirty) schedule(500);
  }

  /** 进入页面或切换账号时调用：挑出该接着玩的那份进度，再加载游戏。 */
  async function open(id: number | null) {
    const current = ++session;
    window.clearTimeout(timer);
    userId = id;
    conflict.value = null;
    detail.value = "";
    let local = readLocal(id);
    adopt(local?.data ?? null, local?.revision ?? 0, false);
    dirty = local?.dirty ?? false;
    writeMeta();
    if (id === null) {
      status.value = "guest";
      startGame();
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
      const cloudData = cloud ? upgradeLifeSave(cloud.data) : null;
      const guest = readLocal(null);
      if (guest) guest.data = repairLifeSave(guest.data, [oldState(null)]);
      const repaired = local && repairLifeSave(local.data, [cloud?.data, oldState(id)]);
      if (local && repaired && repaired !== local.data) {
        local = { ...local, data: repaired, dirty: true };
        adopt(repaired, local.revision, true);
      }
      status.value = "saved";
      if (cloud && cloudData) {
        const upgraded = cloudData !== cloud.data;
        if (local && same(local.data, cloudData)) adopt(cloudData, cloud.revision, upgraded);
        else if (local && dirty && local.revision !== cloud.revision) conflict.value = { from: "device", local: local.data, cloud: cloudData, revision: cloud.revision, savedAt: cloud.savedAt };
        else if (guest && lifePlayed(guest.data) && !dirty && !same(guest.data, cloudData)) conflict.value = { from: "guest", local: guest.data, cloud: cloudData, revision: cloud.revision, savedAt: cloud.savedAt };
        else if (!local || local.revision !== cloud.revision || !dirty) adopt(cloudData, cloud.revision, upgraded);
        else schedule(500);
      } else {
        // 云端没有进度：把本机的传上去；这个账号没玩过，就接上登录前的进度。
        const useGuest = guest && lifePlayed(guest.data) && !(local && lifePlayed(local.data));
        const chosen = useGuest ? guest.data : local?.data ?? null;
        adopt(chosen, cloud?.revision ?? 0, Boolean(chosen && lifePlayed(chosen)));
        if (useGuest) forgetGuest();
      }
      if (conflict.value) status.value = "conflict";
      else startGame();
    } catch {
      if (current !== session) return;
      status.value = "offline";
      if (dirty) schedule(RETRY_DELAY_MS);
      startGame();
    }
  }

  function forgetGuest() {
    try {
      for (const key of [gameKey(null), metaKey(null), oldKey(null)]) localStorage.removeItem(key);
    } catch {
      // 同上。
    }
  }

  /** 游戏每次存档都会叫一声；只是走动不算改动。 */
  function changed(text: string) {
    if (closed) return;
    let next: LifeSaveData;
    try {
      next = JSON.parse(text) as LifeSaveData;
    } catch {
      return;
    }
    const moved = !data || !same(data, next);
    data = next;
    if (!moved) return;
    dirty = true;
    writeMeta();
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
    // 旧版存档要等游戏自己换成新版格式再传。
    if (userId === null || data?.version !== CPU_LIFE_SAVE_VERSION || !dirty || pushing || conflict.value) return;
    const current = session;
    pushing = true;
    dirty = false;
    status.value = "syncing";
    try {
      const receipt = await cpuLifeApi.save(revision, data);
      if (current !== session) return;
      revision = receipt.revision;
      detail.value = "";
      status.value = dirty ? "pending" : "saved";
      writeMeta();
      if (!closed) options.onReceipt(receipt);
      if (dirty) schedule(PUSH_DELAY_MS);
    } catch (error) {
      if (current !== session) return;
      dirty = true;
      writeMeta();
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
      // 传的时候切换了账号，新账号的改动等这一次结束再传。
      if (current !== session && dirty) schedule(500);
    }
  }

  async function findConflict(current: number) {
    try {
      const cloud = await cpuLifeApi.load();
      if (current !== session || !data) return;
      const cloudData = cloud ? upgradeLifeSave(cloud.data) : null;
      if (cloud && cloudData && same(data, cloudData)) {
        // 上一次其实传成功了，只是没收到回复。
        status.value = "saved";
        revision = cloud.revision;
        dirty = false;
        writeMeta();
      } else if (cloud && cloudData) {
        conflict.value = { from: "device", local: data, cloud: cloudData, revision: cloud.revision, savedAt: cloud.savedAt };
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
    // 弹出选择后游戏还可能写过一次，设备上的进度以最新的为准。
    const local = pending.from === "device" && data ? data : pending.local;
    adopt(choice === "cloud" ? pending.cloud : local, pending.revision, choice === "local");
    if (pending.from === "guest") forgetGuest();
    startGame();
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
    delete window.__cpuLifeHost;
    window.clearTimeout(timer);
  });

  return { status, detail, conflict, frame, open, push, resolveConflict };
}
