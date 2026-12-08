import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, stat } from "node:fs/promises";

import { NodeActionError } from "./personal-node-client";
import { dangerousCommandReason, NODE_RUN_MAX_COMMAND_CHARS } from "./personal-node-policy";
import { fsError, killTree, pathOf, shellOf } from "./personal-node-system";

// 后台命令（system.start / poll / stop）：开发服务器、长时间的下载和计算。
// 跟 system.run 一样是当前用户身份下的普通子进程，要“完全权限”；
// 同时最多 4 条，输出只留最近 256 KB，关掉节点、关掉完全权限或退出应用时全部停掉。

export const NODE_BACKGROUND_MAX = 4;
const KEEP_BYTES = 256 * 1024;
const POLL_CHARS = 20_000;
/** 结束了的命令输出再留一小时，任务可以回来看。 */
const KEEP_FINISHED_MS = 60 * 60_000;

type Job = {
  id: string;
  command: string;
  cwd: string;
  child: ChildProcess;
  startedAt: number;
  finishedAt: number;
  exitCode: number | null;
  running: boolean;
  /** 累计收到过多少字；buffer 只留最后 KEEP_BYTES。 */
  total: number;
  buffer: string;
};

export const createBackgroundJobs = () => {
  const jobs = new Map<string, Job>();

  const prune = (): void => {
    const now = Date.now();
    for (const job of jobs.values()) {
      if (!job.running && now - job.finishedAt > KEEP_FINISHED_MS) jobs.delete(job.id);
    }
  };

  const start = async (input: { command?: unknown; cwd?: unknown }, context: { workspace: string }) => {
    prune();
    const command = typeof input.command === "string" ? input.command.trim() : "";
    if (!command) throw new NodeActionError("NODE_ACTION_FAILED", "命令是空的");
    if (command.length > NODE_RUN_MAX_COMMAND_CHARS) throw new NodeActionError("NODE_ACTION_FAILED", "命令太长：把脚本先写成文件，再运行那个文件");
    const refused = dangerousCommandReason(command);
    if (refused) throw new NodeActionError("NODE_REFUSED", refused);
    if ([...jobs.values()].filter((job) => job.running).length >= NODE_BACKGROUND_MAX) {
      throw new NodeActionError("NODE_BUSY", `后台已经有 ${NODE_BACKGROUND_MAX} 条命令在跑，先用 computer_stop 停掉用不着的`);
    }
    const cwd = pathOf(input.cwd, context.workspace, context.workspace);
    await mkdir(context.workspace, { recursive: true }).catch(() => undefined);
    try {
      if (!(await stat(cwd)).isDirectory()) throw new NodeActionError("NODE_ACTION_FAILED", `这不是文件夹：${cwd}`);
    } catch (error) {
      throw error instanceof NodeActionError ? error : fsError(error, cwd);
    }
    const { file, args, cleanup } = await shellOf(command);
    const child = spawn(file, args, {
      cwd,
      env: process.env,
      windowsHide: true,
      detached: process.platform !== "win32",
      stdio: ["ignore", "pipe", "pipe"]
    });
    const job: Job = { id: randomUUID().slice(0, 8), command, cwd, child, startedAt: Date.now(), finishedAt: 0, exitCode: null, running: true, total: 0, buffer: "" };
    const collect = (chunk: Buffer): void => {
      const text = chunk.toString("utf8");
      job.total += text.length;
      job.buffer += text;
      if (job.buffer.length > KEEP_BYTES) job.buffer = job.buffer.slice(job.buffer.length - KEEP_BYTES);
    };
    child.stdout?.on("data", collect);
    child.stderr?.on("data", collect);
    const finish = (code: number | null): void => {
      if (!job.running) return;
      job.running = false;
      job.exitCode = code;
      job.finishedAt = Date.now();
      // Windows 上脚本文件要等 PowerShell 退出了才能删
      setTimeout(cleanup, 5_000).unref?.();
    };
    child.on("error", (error) => { collect(Buffer.from(`\n命令没能启动：${error.message.slice(0, 160)}\n`)); finish(null); });
    child.on("close", (code) => finish(code));
    jobs.set(job.id, job);
    return { id: job.id, cwd, startedAt: new Date(job.startedAt).toISOString() };
  };

  const poll = (input: { id?: unknown; offset?: unknown }) => {
    const job = jobs.get(String(input.id ?? ""));
    if (!job) throw new NodeActionError("NOT_FOUND", "没有这条后台命令（可能已经结束很久，或者节点重启过）");
    const firstKept = job.total - job.buffer.length;
    const asked = typeof input.offset === "number" && Number.isFinite(input.offset) ? Math.max(0, Math.floor(input.offset)) : 0;
    const from = Math.max(asked, firstKept);
    const text = job.buffer.slice(from - firstKept, from - firstKept + POLL_CHARS).replace(/\r\n/gu, "\n");
    return {
      id: job.id,
      running: job.running,
      exitCode: job.exitCode,
      output: text,
      nextOffset: from + Math.min(POLL_CHARS, job.buffer.length - (from - firstKept)),
      dropped: asked < firstKept,
      command: job.command.slice(0, 200)
    };
  };

  const stop = (input: { id?: unknown }) => {
    const job = jobs.get(String(input.id ?? ""));
    if (!job) throw new NodeActionError("NOT_FOUND", "没有这条后台命令");
    const wasRunning = job.running;
    if (wasRunning) killTree(job.child.pid);
    return { id: job.id, stopped: wasRunning };
  };

  /** 关节点、关完全权限、退出应用时调用。 */
  const stopAll = (): void => {
    for (const job of jobs.values()) if (job.running) killTree(job.child.pid);
  };

  const list = () => [...jobs.values()].map((job) => ({ id: job.id, command: job.command.slice(0, 120), running: job.running, startedAt: job.startedAt }));

  return { start, poll, stop, stopAll, list };
};
