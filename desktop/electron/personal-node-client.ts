import { createEventStreamParser, reconnectDelayMs } from "./personal-node-policy";

// 拾间节点和主站之间的那条连接。只主动连出去：
//   POST /api/oauth/node/stream  报上自己是谁，拿到一条事件流收指令
//   POST /api/oauth/node/result  做完交回结果
// 不依赖 Electron，scripts/personal-node-test.cjs 用假的 fetch 直接测。

export const NODE_PROTOCOL_VERSION = 1;

export type NodeHello = {
  protocol: number;
  nodeId: string;
  deviceName: string;
  platform: string;
  appVersion: string;
  features: string[];
};

export type NodePhase =
  /** 没开 */
  | "off"
  /** 开了，但桌面端还没登录或登录已过期 */
  | "signed-out"
  | "connecting"
  | "online"
  /** 主站没有给这个账号开放任务功能 */
  | "unavailable"
  /** 桌面端版本和主站对不上 */
  | "outdated"
  /** 同一个账号在另一台电脑上开了节点，这台让位，不再自动抢回来 */
  | "replaced"
  /** 连不上，正在等下一次重试 */
  | "retrying";

export type NodeStatus = { phase: NodePhase; message: string; since: number };

export class NodeActionError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = "NodeActionError";
  }
}

export type NodeClientOptions = {
  origin: string;
  /** 当前可用的访问令牌；没登录返回 null。 */
  getToken: () => Promise<string | null>;
  /** 令牌被主站拒了：让上层去静默续一次。 */
  onUnauthorized?: () => Promise<void> | void;
  hello: () => NodeHello;
  execute: (action: string, input: unknown, signal: AbortSignal) => Promise<unknown>;
  onStatus: (status: NodeStatus) => void;
  /** 每执行完一条指令回调一次，界面上用来显示“最近在做什么”。 */
  onActivity?: (entry: { action: string; ok: boolean; at: number }) => void;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
  random?: () => number;
};

const defaultSleep = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(done, ms);
    function done(): void {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    }
    signal.addEventListener("abort", done, { once: true });
  });

const readMessage = async (response: Response, fallback: string): Promise<string> => {
  try {
    const payload = await response.json() as { message?: unknown; error?: { message?: unknown } };
    const message = payload?.message ?? payload?.error?.message;
    return typeof message === "string" && message.trim() ? message.trim().slice(0, 120) : fallback;
  } catch {
    return fallback;
  }
};

export type NodeClient = {
  start: () => void;
  stop: () => void;
  /** 登录状态变了、用户点了“重新连接”：不等重试计时，立刻再连。 */
  poke: () => void;
  status: () => NodeStatus;
};

export const createNodeClient = (options: NodeClientOptions): NodeClient => {
  const doFetch = options.fetchImpl ?? fetch;
  const sleep = options.sleep ?? defaultSleep;
  let status: NodeStatus = { phase: "off", message: "", since: Date.now() };
  let run: AbortController | undefined;
  let wake: AbortController | undefined;

  const setStatus = (phase: NodePhase, message = ""): void => {
    if (status.phase === phase && status.message === message) return;
    status = { phase, message, since: Date.now() };
    try { options.onStatus(status); } catch { /* 界面的错不影响连接 */ }
  };

  const postResult = async (token: string, body: Record<string, unknown>, signal: AbortSignal): Promise<void> => {
    for (let attempt = 0; attempt < 3 && !signal.aborted; attempt += 1) {
      try {
        const response = await doFetch(new URL("/api/oauth/node/result", options.origin).toString(), {
          method: "POST",
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)])
        });
        // 4xx 重发也没用（多半是那条指令已经超时作废）
        if (response.ok || (response.status >= 400 && response.status < 500)) return;
      } catch {
        // 网络抖了，下面等一下再发
      }
      await sleep(800 * (attempt + 1), signal);
    }
  };

  /** 连一次，直到这条流断开。返回下一步怎么办。 */
  const connectOnce = async (token: string, signal: AbortSignal): Promise<
    { next: "retry"; quick?: boolean; connected: boolean } | { next: "wait"; ms: number } | { next: "halt" }
  > => {
    const hello = options.hello();
    const stream = new AbortController();
    const linked = AbortSignal.any([signal, stream.signal]);
    const running = new Map<string, AbortController>();
    let connected = false;
    let bye = "";
    let heartbeatMs = 20_000;
    let lastEventAt = Date.now();
    const watchdog = setInterval(() => {
      // 连续三个心跳周期没动静，多半是中间哪一层把连接悄悄掐了
      if (Date.now() - lastEventAt > heartbeatMs * 3 + 5000) stream.abort();
    }, 5000);

    const handleCommand = (payload: { id?: unknown; action?: unknown; input?: unknown; timeoutMs?: unknown }): void => {
      const id = typeof payload.id === "string" ? payload.id : "";
      const action = typeof payload.action === "string" ? payload.action : "";
      if (!id || !action || running.has(id)) return;
      const controller = new AbortController();
      running.set(id, controller);
      // 上限要比主站给下载留的时间（150 秒）长，不然大文件还没下完这边先掐了
      const limit = Math.min(Math.max(Number(payload.timeoutMs) || 20_000, 1000), 180_000);
      // 主站那头到点就不等了，这边也别再占着浏览器
      const timer = setTimeout(() => controller.abort(), limit);
      void (async () => {
        let body: Record<string, unknown>;
        try {
          const output = await options.execute(action, payload.input ?? {}, controller.signal);
          body = { nodeId: hello.nodeId, id, ok: true, output };
        } catch (error) {
          const code = error instanceof NodeActionError ? error.code : "NODE_ERROR";
          const message = error instanceof Error ? error.message : String(error);
          body = { nodeId: hello.nodeId, id, ok: false, error: { code, message: message.slice(0, 280) } };
        }
        clearTimeout(timer);
        running.delete(id);
        try { options.onActivity?.({ action, ok: body.ok === true, at: Date.now() }); } catch { /* 同上 */ }
        // 被取消的指令主站已经不等了，结果不用交
        if (!controller.signal.aborted || body.ok === true) await postResult(token, body, signal);
      })();
    };

    try {
      const response = await doFetch(new URL("/api/oauth/node/stream", options.origin).toString(), {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "text/event-stream" },
        body: JSON.stringify(hello),
        signal: linked
      });
      if (response.status === 401) {
        setStatus("signed-out", "登录已过期，正在重新登录");
        await options.onUnauthorized?.();
        return { next: "wait", ms: 30_000 };
      }
      if (response.status === 403) {
        setStatus("unavailable", await readMessage(response, "拾间AI 任务暂未对这个账号开放"));
        return { next: "wait", ms: 10 * 60_000 };
      }
      if (response.status === 400) {
        setStatus("outdated", await readMessage(response, "桌面端版本和主站对不上，请更新桌面端"));
        return { next: "wait", ms: 30 * 60_000 };
      }
      if (!response.ok || !response.body) return { next: "retry", connected: false };

      const parse = createEventStreamParser(({ event, data }) => {
        lastEventAt = Date.now();
        const payload = (data ?? {}) as Record<string, unknown>;
        if (event === "welcome") {
          connected = true;
          const beat = Number(payload.heartbeatMs);
          if (Number.isFinite(beat) && beat >= 1000) heartbeatMs = Math.min(beat, 120_000);
          setStatus("online");
        } else if (event === "command") {
          handleCommand(payload);
        } else if (event === "cancel") {
          running.get(String(payload.id ?? ""))?.abort();
        } else if (event === "bye") {
          bye = String(payload.reason ?? "");
        }
      });
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        lastEventAt = Date.now();
        parse(decoder.decode(value, { stream: true }));
      }
    } catch {
      // 断了；下面统一按重连处理
    } finally {
      clearInterval(watchdog);
      for (const controller of running.values()) controller.abort();
      running.clear();
      stream.abort();
    }
    if (bye === "replaced") {
      setStatus("replaced", "这个账号在另一台电脑上开启了拾间节点");
      return { next: "halt" };
    }
    // 主站自己说要重启（部署切换）：很快就能连回去，不走退避
    return { next: "retry", quick: bye !== "", connected };
  };

  const loop = async (signal: AbortSignal): Promise<void> => {
    let attempt = 0;
    while (!signal.aborted) {
      wake = new AbortController();
      const pause = AbortSignal.any([signal, wake.signal]);
      let token: string | null = null;
      try { token = await options.getToken(); } catch { token = null; }
      if (signal.aborted) return;
      if (!token) {
        setStatus("signed-out", "登录后自动连接");
        await sleep(30_000, pause);
        continue;
      }
      if (status.phase !== "online") setStatus("connecting");
      const outcome = await connectOnce(token, signal);
      if (signal.aborted) return;
      if (outcome.next === "halt") {
        // 等用户点“在这台电脑上接管”
        await sleep(24 * 60 * 60_000, pause);
        attempt = 0;
        continue;
      }
      if (outcome.next === "wait") {
        await sleep(outcome.ms, pause);
        continue;
      }
      attempt = outcome.connected ? 0 : attempt + 1;
      setStatus("retrying", outcome.quick ? "主站正在更新，马上连回去" : "连接断开，正在重连");
      await sleep(outcome.quick ? 2000 : reconnectDelayMs(attempt, options.random), pause);
    }
  };

  return {
    start: () => {
      if (run) return;
      run = new AbortController();
      const current = run;
      void loop(current.signal).finally(() => {
        if (run === current) run = undefined;
      });
    },
    stop: () => {
      run?.abort();
      run = undefined;
      wake?.abort();
      setStatus("off");
    },
    poke: () => wake?.abort(),
    status: () => status
  };
};
