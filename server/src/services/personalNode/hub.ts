import { randomUUID } from "node:crypto";
import type { Response } from "express";
import {
  PERSONAL_NODE_ACTION_FEATURE,
  PERSONAL_NODE_PROTOCOL_VERSION,
  PersonalNodeError,
  PersonalNodeErrorCode,
  type PersonalNodeAction,
  type PersonalNodeActionMap,
  type PersonalNodeHello,
  type PersonalNodeResult,
} from "./protocol";
import { qqBotDrainRequested } from "../../utils/qqbotDeploymentDrain";

/**
 * 在线的拾间节点，只放在内存里：一个账号同时只认最后连上的那台。
 * 主站重启（部署）时连接会断，节点自己重连。
 */

const HEARTBEAT_MS = 20_000;
const DEFAULT_TIMEOUT_MS: Record<PersonalNodeAction, number> = {
  "browser.open": 50_000,
  "browser.read": 20_000,
  "browser.links": 20_000,
  "files.write": 20_000,
  "files.read": 20_000,
  "files.list": 20_000,
  "browser.snapshot": 20_000,
  "browser.click": 40_000,
  "browser.type": 40_000,
  "browser.select": 30_000,
  "browser.back": 40_000,
  "files.download": 150_000,
  "browser.fetch": 90_000,
  "files.readBinary": 30_000,
};

interface PendingCommand {
  action: PersonalNodeAction;
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
  cleanup: () => void;
}

interface NodeSession {
  userId: number;
  hello: PersonalNodeHello;
  res: Response;
  connectedAt: number;
  heartbeat: NodeJS.Timeout;
  pending: Map<string, PendingCommand>;
  closed: boolean;
}

export interface PersonalNodeState {
  online: boolean;
  nodeId?: string;
  deviceName?: string;
  platform?: string;
  appVersion?: string;
  features?: string[];
  connectedAt?: string;
  /** 这次进程里最后一次见到它的时间；从没连过就没有。 */
  lastSeenAt?: string;
}

const sessions = new Map<number, NodeSession>();
const lastSeen = new Map<number, number>();
const listeners = new Set<(userId: number, online: boolean) => void>();

function write(res: Response, event: string, payload: unknown) {
  if (res.writableEnded || res.destroyed) return false;
  res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
  (res as Response & { flush?: () => void }).flush?.();
  return true;
}

function notify(userId: number, online: boolean) {
  for (const listener of listeners) {
    try { listener(userId, online); } catch { /* 监听方自己的错不影响连接 */ }
  }
}

function closeSession(session: NodeSession, code: string, message: string, bye?: string) {
  if (session.closed) return;
  session.closed = true;
  clearInterval(session.heartbeat);
  lastSeen.set(session.userId, Date.now());
  for (const [, command] of session.pending) {
    command.cleanup();
    command.reject(new PersonalNodeError(code, message));
  }
  session.pending.clear();
  if (bye) write(session.res, "bye", { reason: bye });
  if (!session.res.writableEnded) session.res.end();
  if (sessions.get(session.userId) === session) {
    sessions.delete(session.userId);
    notify(session.userId, false);
  }
}

/**
 * 蓝绿部署要退掉这个实例时，部署脚本先写下交接文件（和 QQBot 交接用的是同一个），再等这个实例端口上的
 * 连接走完才退它。节点的事件流是一直不断的长连接，不主动放手就永远走不完，后面的部署全被挡住。
 * 所以一看到交接文件就让节点断开：它过几秒重连，连到的是新实例。
 */
let drainRequested: () => boolean = qqBotDrainRequested;
let draining = false;
let drainWatch: NodeJS.Timeout | null = null;

export function personalNodesDraining() {
  if (!draining && drainRequested()) draining = true;
  return draining;
}

/** 看一眼要不要交接；要的话断开所有节点。返回这个实例是不是在交接中。 */
export function checkPersonalNodeDrain() {
  if (!personalNodesDraining()) return false;
  if (drainWatch) {
    clearInterval(drainWatch);
    drainWatch = null;
  }
  closeAllPersonalNodes("restart");
  return true;
}

function watchDeploymentDrain() {
  if (drainWatch || draining) return;
  drainWatch = setInterval(checkPersonalNodeDrain, 2_000);
  drainWatch.unref?.();
}

/** 节点连上来：接管这条响应当事件流，直到它断开。 */
export function attachPersonalNode(userId: number, hello: PersonalNodeHello, res: Response) {
  watchDeploymentDrain();
  const previous = sessions.get(userId);
  if (previous) {
    sessions.delete(userId);
    closeSession(previous, PersonalNodeErrorCode.replaced, "这个账号在另一台电脑上开了拾间节点", previous.hello.nodeId === hello.nodeId ? undefined : "replaced");
  }

  res.status(200);
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();

  const session: NodeSession = {
    userId,
    hello,
    res,
    connectedAt: Date.now(),
    heartbeat: setInterval(() => {
      if (!write(res, "ping", { at: Date.now() })) closeSession(session, PersonalNodeErrorCode.offline, "电脑上的拾间节点已断开");
    }, HEARTBEAT_MS),
    pending: new Map(),
    closed: false,
  };
  session.heartbeat.unref?.();
  sessions.set(userId, session);
  res.on("close", () => closeSession(session, PersonalNodeErrorCode.offline, "电脑上的拾间节点已断开"));
  write(res, "welcome", { protocol: PERSONAL_NODE_PROTOCOL_VERSION, heartbeatMs: HEARTBEAT_MS });
  notify(userId, true);
}

export function getPersonalNodeState(userId: number): PersonalNodeState {
  const session = sessions.get(userId);
  const seen = lastSeen.get(userId);
  if (!session) return { online: false, ...(seen ? { lastSeenAt: new Date(seen).toISOString() } : {}) };
  return {
    online: true,
    nodeId: session.hello.nodeId,
    deviceName: session.hello.deviceName,
    platform: session.hello.platform,
    appVersion: session.hello.appVersion,
    features: [...session.hello.features],
    connectedAt: new Date(session.connectedAt).toISOString(),
  };
}

export function personalNodeSupports(userId: number, action: PersonalNodeAction) {
  const session = sessions.get(userId);
  return Boolean(session && session.hello.features.includes(PERSONAL_NODE_ACTION_FEATURE[action]));
}

/** 节点上线、下线时通知；返回取消订阅的函数。 */
export function onPersonalNodeChange(listener: (userId: number, online: boolean) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** 等节点连上（部署切换、网络抖动时它会自己重连）；到时间还没连上返回 false。 */
export function waitForPersonalNode(userId: number, timeoutMs: number, signal?: AbortSignal): Promise<boolean> {
  if (sessions.has(userId)) return Promise.resolve(true);
  if (signal?.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    const done = (value: boolean) => {
      clearTimeout(timer);
      off();
      signal?.removeEventListener("abort", onAbort);
      resolve(value);
    };
    const off = onPersonalNodeChange((id, online) => { if (id === userId && online) done(true); });
    const onAbort = () => done(false);
    const timer = setTimeout(() => done(false), timeoutMs);
    timer.unref?.();
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/** 让本人的节点做一个动作。节点不在线、不会这个动作、超时都抛 PersonalNodeError。 */
export function requestPersonalNode<A extends PersonalNodeAction>(
  userId: number,
  action: A,
  input: PersonalNodeActionMap[A]["input"],
  options: { signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<PersonalNodeActionMap[A]["output"]> {
  const session = sessions.get(userId);
  if (!session || session.closed) {
    return Promise.reject(new PersonalNodeError(PersonalNodeErrorCode.offline, "电脑上的拾间节点不在线"));
  }
  if (!session.hello.features.includes(PERSONAL_NODE_ACTION_FEATURE[action])) {
    return Promise.reject(new PersonalNodeError(
      PersonalNodeErrorCode.unsupported,
      PERSONAL_NODE_ACTION_FEATURE[action] === "browser.act" && session.hello.features.includes("files.binary")
        ? "用户在拾间节点里关掉了“允许操作网页”，现在只能读网页，不能点击和填写"
        : "电脑上的拾间节点版本太旧，还不支持这个操作，请更新桌面端",
    ));
  }
  if (options.signal?.aborted) {
    return Promise.reject(new PersonalNodeError(PersonalNodeErrorCode.cancelled, "已取消"));
  }
  const id = randomUUID();
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS[action];
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      const command = session.pending.get(id);
      if (!command) return;
      session.pending.delete(id);
      command.cleanup();
      write(session.res, "cancel", { id });
      reject(new PersonalNodeError(PersonalNodeErrorCode.cancelled, "已取消"));
    };
    const timer = setTimeout(() => {
      if (!session.pending.delete(id)) return;
      options.signal?.removeEventListener("abort", onAbort);
      write(session.res, "cancel", { id });
      reject(new PersonalNodeError(PersonalNodeErrorCode.timeout, "电脑上的拾间节点没有在规定时间内完成"));
    }, timeoutMs);
    timer.unref?.();
    session.pending.set(id, {
      action,
      resolve: resolve as (value: unknown) => void,
      reject,
      timer,
      cleanup: () => {
        clearTimeout(timer);
        options.signal?.removeEventListener("abort", onAbort);
      },
    });
    options.signal?.addEventListener("abort", onAbort, { once: true });
    if (!write(session.res, "command", { id, action, input, timeoutMs })) {
      closeSession(session, PersonalNodeErrorCode.offline, "电脑上的拾间节点已断开");
    }
  });
}

/** 节点交回结果。编号对不上（超时后才到、别的连接的）就丢掉。 */
export function handlePersonalNodeResult(userId: number, result: PersonalNodeResult) {
  const session = sessions.get(userId);
  if (!session || session.hello.nodeId !== result.nodeId) return false;
  const command = session.pending.get(result.id);
  if (!command) return false;
  session.pending.delete(result.id);
  command.cleanup();
  if (result.ok) command.resolve(result.output);
  else command.reject(new PersonalNodeError(result.error?.code || "NODE_ERROR", result.error?.message || "电脑上的拾间节点没能完成这个操作"));
  return true;
}

/** 主站要停了：告诉节点稍后重连。 */
export function closeAllPersonalNodes(reason = "restart") {
  for (const session of [...sessions.values()]) closeSession(session, PersonalNodeErrorCode.offline, "主站正在更新，节点稍后会自动连回来", reason);
}

export function resetPersonalNodesForTests(drainCheck: () => boolean = qqBotDrainRequested) {
  drainRequested = drainCheck;
  draining = false;
  if (drainWatch) clearInterval(drainWatch);
  drainWatch = null;
  for (const session of [...sessions.values()]) closeSession(session, PersonalNodeErrorCode.offline, "reset");
  sessions.clear();
  lastSeen.clear();
  listeners.clear();
}
