import type { Response } from "express";

/**
 * 一次回答在服务端后台跑，和页面的连接分开：离开页面、切到别的对话、切后台、断网都不打断，
 * 回来时把已经产生的内容重放一遍再接着推。只有用户点“停止”才取消。
 * 只放在内存里：进程重启（部署）后就没有了，前端按“没有完成”处理。
 */

const KEEP_MS = 60 * 60_000;
const MAX_RUNNING_MS = 15 * 60_000;
const MAX_RUNS = 400;
const MAX_RUNNING_PER_USER = 3;
const HEARTBEAT_MS = 5_000;

type RunEvent = { event: string; payload: any };

export class AssistantRun {
  readonly controller = new AbortController();
  readonly startedAt = Date.now();
  finishedAt = 0;
  stoppedByUser = false;
  private readonly events: RunEvent[] = [];
  private readonly listeners = new Set<Response>();
  private readonly heartbeat: NodeJS.Timeout;
  private readonly deadline: NodeJS.Timeout;

  /** detachable 为 false（旧版前端没带编号）时，连接断了就取消，和以前一样。 */
  constructor(readonly id: string, readonly userId: number, readonly detachable: boolean) {
    this.heartbeat = setInterval(() => {
      for (const res of this.listeners) write(res, "heartbeat", { status: "generating", elapsedMs: Date.now() - this.startedAt });
    }, HEARTBEAT_MS);
    this.heartbeat.unref?.();
    this.deadline = setTimeout(() => this.abort("AI 请求超时，已取消"), MAX_RUNNING_MS);
    this.deadline.unref?.();
  }

  get signal() { return this.controller.signal; }
  get finished() { return this.finishedAt > 0; }

  emit(event: string, payload: any) {
    if (this.finished) return;
    const last = this.events.at(-1);
    if ((event === "delta" || event === "thought") && last?.event === event) last.payload = { delta: last.payload.delta + payload.delta };
    else if (event === "step") {
      // 同一步只留最新状态，位置不变
      const index = this.events.findIndex((item) => item.event === "step" && item.payload.id === payload.id);
      if (index >= 0) this.events[index] = { event, payload: { ...payload } };
      else this.events.push({ event, payload: { ...payload } });
    } else this.events.push({ event, payload });
    for (const res of this.listeners) write(res, event, payload);
  }

  /** 先重放，再跟着推；已经跑完的重放完就结束。 */
  attach(res: Response) {
    res.status(200);
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();
    write(res, "status", { status: "connected", elapsedMs: (this.finishedAt || Date.now()) - this.startedAt });
    for (const item of this.events) write(res, item.event, item.payload);
    if (this.finished) {
      res.end();
      return;
    }
    this.listeners.add(res);
    res.on("close", () => {
      this.listeners.delete(res);
      if (!this.detachable && !this.finished) this.abort("客户端已断开连接，AI 请求已取消");
    });
  }

  stop() {
    this.stoppedByUser = true;
    this.abort("用户已停止");
  }

  abort(reason: string) {
    if (!this.finished && !this.signal.aborted) this.controller.abort(new Error(reason));
  }

  finish() {
    if (this.finished) return;
    this.finishedAt = Date.now();
    clearInterval(this.heartbeat);
    clearTimeout(this.deadline);
    for (const res of this.listeners) if (!res.writableEnded) res.end();
    this.listeners.clear();
  }
}

function write(res: Response, event: string, payload: unknown) {
  if (res.writableEnded || res.destroyed) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
  (res as Response & { flush?: () => void }).flush?.();
}

const runs = new Map<string, AssistantRun>();
const keyOf = (userId: number, id: string) => `${userId}:${id}`;

function sweep() {
  const now = Date.now();
  for (const [key, run] of runs) if (run.finished && now - run.finishedAt > KEEP_MS) runs.delete(key);
  if (runs.size < MAX_RUNS) return;
  for (const [key, run] of runs) {
    if (runs.size < MAX_RUNS) break;
    if (run.finished) runs.delete(key);
  }
}

/** 只认本人的。 */
export function findAssistantRun(userId: number, id: string | undefined) {
  return id ? runs.get(keyOf(userId, id)) ?? null : null;
}

export function tooManyAssistantRuns(userId: number) {
  let running = 0;
  for (const run of runs.values()) if (run.userId === userId && !run.finished) running += 1;
  return running >= MAX_RUNNING_PER_USER;
}

export function startAssistantRun(userId: number, id: string | undefined) {
  sweep();
  const run = new AssistantRun(id ?? "", userId, Boolean(id));
  if (id) runs.set(keyOf(userId, id), run);
  return run;
}

/** 还没开始就失败了（额度不够、账号失效）：不留记录，可以用同一个编号重来。 */
export function dropAssistantRun(run: AssistantRun) {
  run.finish();
  if (run.id) runs.delete(keyOf(run.userId, run.id));
}

export function resetAssistantRunsForTests() {
  for (const run of runs.values()) run.finish();
  runs.clear();
}
