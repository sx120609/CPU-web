import { jwxtScopedStorageKey } from "@/utils/jwxtCache";
import { todayKey } from "./calendar";
import type { CacheEnvelope, LastState } from "./types";

export const SCHEDULE_CACHE_TTL = 12 * 60 * 60 * 1000;
export const DEFAULT_LAST_STATE_CACHE_BASE = "cpu-schedule-last-state-v1";
export const JWXT_PANE_LAST_STATE_CACHE_BASE = "cpu-jwxt-schedule-view-state-v1";

const SCHEDULE_CACHE_BASE = "cpu-schedule-cache-v3";
const CALENDAR_CACHE_BASE = "cpu-schedule-calendar-v2";
const LAST_CACHE_BASE = "cpu-schedule-last-cache-key-v1";

type ReadStorageLike = Pick<Storage, "getItem">;

function browserReadStorage(): ReadStorageLike | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function buildScheduleCacheKey(input: {
  scope: string;
  semester?: string | null;
  week?: string | number | null;
  currentSemester?: string | null;
  currentWeek?: string | number | null;
  calendarWeek?: string | number | null;
  graduate?: boolean;
}) {
  const semester = input.semester || input.currentSemester || "current";
  const week = input.graduate
    ? "all"
    : (input.week || input.calendarWeek || input.currentWeek || "current");
  return jwxtScopedStorageKey(SCHEDULE_CACHE_BASE, input.scope, semester, week);
}

export function scheduleCalendarCacheKey(scope: string, semester?: string | null) {
  return jwxtScopedStorageKey(CALENDAR_CACHE_BASE, scope, semester || "current");
}

export function scheduleLastStateCacheKey(scope: string, base = DEFAULT_LAST_STATE_CACHE_BASE) {
  return jwxtScopedStorageKey(base, scope);
}

export function scheduleLastCacheKey(scope: string) {
  return jwxtScopedStorageKey(LAST_CACHE_BASE, scope);
}

export function readCache<T>(key: string, storage: ReadStorageLike | null = browserReadStorage()): CacheEnvelope<T> | null {
  if (!key) return null;
  try {
    const raw = storage?.getItem(key);
    if (!raw) return null;
    const parsedValue = JSON.parse(raw);
    if (!parsedValue || typeof parsedValue.savedAt !== "number") return null;
    return parsedValue as CacheEnvelope<T>;
  } catch {
    return null;
  }
}

export function writeCache<T>(key: string, data: T): CacheEnvelope<T> | null {
  if (!key) return null;
  const envelope = { savedAt: Date.now(), data };
  try {
    localStorage.setItem(key, JSON.stringify(envelope));
  } catch {
    /* ignore */
  }
  return envelope;
}

export function isStale(savedAt: number, ttl = SCHEDULE_CACHE_TTL) {
  return !savedAt || Date.now() - savedAt > ttl;
}

/** Invalidate a semester only after a refresh succeeds, preserving offline data on failure. */
export function clearSemesterScheduleCache<T>(completeKey: string, memory: Map<string, T>) {
  if (!completeKey.endsWith(":all")) return;
  const prefix = completeKey.slice(0, -3);
  for (const key of memory.keys()) {
    if (key.startsWith(prefix)) memory.delete(key);
  }
  try {
    for (let index = localStorage.length - 1; index >= 0; index--) {
      const key = localStorage.key(index);
      if (key?.startsWith(prefix)) localStorage.removeItem(key);
    }
  } catch { /* Memory remains usable when storage is unavailable. */ }
}

export function readStoredLastState(key: string): LastState | null {
  if (!key) return null;
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) as LastState : null;
  } catch {
    return null;
  }
}

export function writeStoredLastState(key: string, state: LastState) {
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify({ ...state, day: todayKey() }));
  } catch {
    /* ignore */
  }
}

/** 上次看的周次只在当天有效，隔天再打开回到本周。 */
export function isLastStateFromToday(state: LastState, today = todayKey()) {
  return state.day === today;
}

export function readStoredLastScheduleCacheKey(key: string, storage: ReadStorageLike | null = browserReadStorage()) {
  if (!key) return "";
  try {
    return storage?.getItem(key) || "";
  } catch {
    return "";
  }
}

export function readLatestScheduleCache<T>(
  scopes: string[],
  storage: ReadStorageLike | null = browserReadStorage(),
) {
  const seen = new Set<string>();
  let latest: { scope: string; key: string; envelope: CacheEnvelope<T> } | null = null;
  for (const scope of scopes) {
    const normalizedScope = String(scope || "").trim();
    if (!normalizedScope || seen.has(normalizedScope)) continue;
    seen.add(normalizedScope);
    const key = readStoredLastScheduleCacheKey(scheduleLastCacheKey(normalizedScope), storage);
    const envelope = readCache<T>(key, storage);
    if (!key || !envelope?.data) continue;
    if (!latest || envelope.savedAt > latest.envelope.savedAt) {
      latest = { scope: normalizedScope, key, envelope };
    }
  }
  return latest;
}

export function writeStoredLastScheduleCacheKey(key: string, value: string) {
  if (!key || !value) return;
  try {
    localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}
