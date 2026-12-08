import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFile, mkdir, readdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { NodeActionError } from "./personal-node-client";
import {
  clampInt,
  clipOutput,
  dangerousCommandReason,
  NODE_RUN_DEFAULT_TIMEOUT_SEC,
  NODE_RUN_MAX_COMMAND_CHARS,
  NODE_RUN_MAX_TIMEOUT_SEC,
  NODE_RUN_OUTPUT_CHARS,
  NODE_SYSTEM_LIST_LIMIT,
  NODE_SYSTEM_MAX_READ_BYTES,
  NODE_SYSTEM_MAX_WRITE_CHARS,
  resolveSystemPath
} from "./personal-node-policy";

// 拾间节点的“完全权限”：用户在这台电脑上明确打开之后，任务可以运行命令、读写任意位置的文件。
// 这里没有任何 Electron 依赖，命令就是当前用户身份下的一个普通子进程，不提权。
// 默认关着；没开的时候 personal-node.ts 不会走到这里。

/** 输出先留开头这么多，后面的只留最近的一段。 */
const HEAD_BYTES = 48 * 1024;
const TAIL_BYTES = 96 * 1024;

const cancelled = (): NodeActionError => new NodeActionError("NODE_CANCELLED", "已取消");

export const fsError = (error: unknown, target: string): NodeActionError => {
  const code = (error as NodeJS.ErrnoException | undefined)?.code ?? "";
  if (code === "ENOENT") return new NodeActionError("FILE_NOT_FOUND", `没有这个路径：${target}`);
  if (code === "EACCES" || code === "EPERM") return new NodeActionError("NODE_ACTION_FAILED", `系统不让访问这个位置：${target}`);
  if (code === "EISDIR") return new NodeActionError("NODE_ACTION_FAILED", `这是个文件夹：${target}`);
  if (code === "ENOTDIR") return new NodeActionError("NODE_ACTION_FAILED", `这不是文件夹：${target}`);
  if (code === "EBUSY") return new NodeActionError("NODE_ACTION_FAILED", `这个文件正被别的程序占着：${target}`);
  return new NodeActionError("NODE_ACTION_FAILED", `操作没做成：${(error instanceof Error ? error.message : String(error)).slice(0, 160)}`);
};

export const pathOf = (raw: unknown, workspace: string, fallback?: string): string => {
  const target = resolveSystemPath(raw ?? fallback, workspace, os.homedir());
  if (!target) throw new NodeActionError("BAD_FILE_NAME", "路径不对：要写绝对路径，或者相对工作文件夹的路径");
  return target;
};

type Shell = { file: string; args: string[]; cleanup: () => void };

export const shellOf = async (command: string): Promise<Shell> => {
  if (process.platform !== "win32") {
    return { file: process.platform === "darwin" ? "/bin/zsh" : "/bin/bash", args: ["-lc", command], cleanup: () => undefined };
  }
  // 命令先写成一个临时脚本再交给 PowerShell：直接从命令行给的话，报错会变成一坨 XML，也受命令行长度限制。
  // 管道里默认按系统代码页输出，中文会乱，所以开头先改成 UTF-8；进度条关掉。
  const script = "$ProgressPreference='SilentlyContinue';"
    + "[Console]::OutputEncoding=[System.Text.Encoding]::UTF8;$OutputEncoding=[System.Text.Encoding]::UTF8;\n"
    + command
    // 最后一条是外部程序时把它的退出码原样带出来
    + "\nif (-not $?) { if ($LASTEXITCODE) { exit $LASTEXITCODE } else { exit 1 } }\n";
  const file = path.join(os.tmpdir(), `shijian-run-${randomUUID()}.ps1`);
  // 带 BOM：Windows 自带的 PowerShell 读没有 BOM 的脚本会按系统代码页，中文就坏了
  await writeFile(file, `\uFEFF${script}`, "utf8");
  return {
    file: path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
    args: ["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", file],
    cleanup: () => { void unlink(file).catch(() => undefined); }
  };
};

export const killTree = (pid: number | undefined): void => {
  if (!pid) return;
  try {
    if (process.platform === "win32") {
      spawn("taskkill", ["/pid", String(pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" }).on("error", () => undefined);
    } else {
      process.kill(-pid, "SIGKILL");
    }
  } catch {
    // 已经退出了
  }
};

export type SystemRunOutput = {
  exitCode: number | null;
  output: string;
  truncated: boolean;
  timedOut: boolean;
  cwd: string;
  durationMs: number;
};

/** 在这台电脑上跑一条命令（Windows 是 PowerShell，macOS 是 zsh，Linux 是 bash），等它结束，交回输出。 */
export const systemRun = async (
  input: { command?: unknown; cwd?: unknown; timeoutSec?: unknown },
  context: { workspace: string; signal: AbortSignal }
): Promise<SystemRunOutput> => {
  const command = typeof input.command === "string" ? input.command.trim() : "";
  if (!command) throw new NodeActionError("NODE_ACTION_FAILED", "命令是空的");
  if (command.length > NODE_RUN_MAX_COMMAND_CHARS) {
    throw new NodeActionError("NODE_ACTION_FAILED", "命令太长：把脚本先写成文件，再运行那个文件");
  }
  const refused = dangerousCommandReason(command);
  if (refused) throw new NodeActionError("NODE_REFUSED", refused);
  const cwd = pathOf(input.cwd, context.workspace, context.workspace);
  await mkdir(context.workspace, { recursive: true }).catch(() => undefined);
  try {
    if (!(await stat(cwd)).isDirectory()) throw new NodeActionError("NODE_ACTION_FAILED", `这不是文件夹：${cwd}`);
  } catch (error) {
    throw error instanceof NodeActionError ? error : fsError(error, cwd);
  }
  const timeoutMs = clampInt(input.timeoutSec, NODE_RUN_DEFAULT_TIMEOUT_SEC, 5, NODE_RUN_MAX_TIMEOUT_SEC) * 1000;
  if (context.signal.aborted) throw cancelled();

  const { file, args, cleanup } = await shellOf(command);
  const startedAt = Date.now();
  return new Promise<SystemRunOutput>((resolve, reject) => {
    const head: Buffer[] = [];
    const tail: Buffer[] = [];
    let headBytes = 0;
    let tailBytes = 0;
    let dropped = false;
    let timedOut = false;
    let settled = false;

    const child = spawn(file, args, {
      cwd,
      env: process.env,
      windowsHide: true,
      detached: process.platform !== "win32",
      stdio: ["ignore", "pipe", "pipe"]
    });

    const collect = (chunk: Buffer): void => {
      if (headBytes < HEAD_BYTES) {
        const room = HEAD_BYTES - headBytes;
        head.push(chunk.subarray(0, room));
        headBytes += Math.min(room, chunk.length);
        if (chunk.length <= room) return;
        chunk = chunk.subarray(room);
      }
      tail.push(chunk);
      tailBytes += chunk.length;
      while (tail.length > 1 && tailBytes - tail[0].length >= TAIL_BYTES) {
        tailBytes -= tail[0].length;
        tail.shift();
        dropped = true;
      }
    };
    child.stdout?.on("data", collect);
    child.stderr?.on("data", collect);

    const finish = (exitCode: number | null, failure?: Error): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      context.signal.removeEventListener("abort", onAbort);
      cleanup();
      if (failure) {
        reject(failure);
        return;
      }
      const text = Buffer.concat(head).toString("utf8")
        + (dropped ? "\n…（中间的输出太多，省略了一段）…\n" : "")
        + Buffer.concat(tail).toString("utf8");
      const clipped = clipOutput(text.replace(/\r\n/gu, "\n").replace(/^\uFEFF/u, ""), NODE_RUN_OUTPUT_CHARS);
      resolve({
        exitCode,
        output: clipped.text,
        truncated: dropped || clipped.truncated,
        timedOut,
        cwd,
        durationMs: Date.now() - startedAt
      });
    };

    const onAbort = (): void => {
      killTree(child.pid);
      finish(null, cancelled());
    };
    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child.pid);
      // 进程树杀掉以后管道会关，close 事件里交结果；万一关不掉，再等两秒直接交
      setTimeout(() => finish(null), 2000).unref?.();
    }, timeoutMs);
    context.signal.addEventListener("abort", onAbort, { once: true });

    child.on("error", (error) => finish(null, new NodeActionError("NODE_ACTION_FAILED", `命令没能启动：${error.message.slice(0, 160)}`)));
    child.on("close", (code) => finish(timedOut ? null : code));
  });
};

/** 把文件内容读成文字：先按 UTF-8，不行再按中文 Windows 常见的 GB18030。 */
const decodeText = (data: Buffer): string => {
  for (const encoding of ["utf-8", "gb18030"]) {
    try {
      return new TextDecoder(encoding, { fatal: true }).decode(data);
    } catch {
      // 换下一种
    }
  }
  return data.toString("utf8");
};

export const systemRead = async (
  input: { path?: unknown; offset?: unknown; maxChars?: unknown },
  context: { workspace: string }
): Promise<unknown> => {
  const target = pathOf(input.path, context.workspace);
  let data: Buffer;
  try {
    const info = await stat(target);
    if (info.isDirectory()) throw new NodeActionError("NODE_ACTION_FAILED", `这是个文件夹：${target}`);
    if (info.size > NODE_SYSTEM_MAX_READ_BYTES) {
      throw new NodeActionError("FILE_TOO_LARGE", `这个文件有 ${Math.round(info.size / 1024 / 1024)} MB，直接读不了：用命令取其中一段`);
    }
    data = await readFile(target);
  } catch (error) {
    throw error instanceof NodeActionError ? error : fsError(error, target);
  }
  if (data.subarray(0, 8192).includes(0)) {
    throw new NodeActionError("NODE_ACTION_FAILED", "这不是文本文件，不能直接读：需要的话用命令处理它");
  }
  const text = decodeText(data).replace(/^\uFEFF/u, "");
  const offset = clampInt(input.offset, 0, 0, Math.max(0, text.length));
  const limit = clampInt(input.maxChars, 20_000, 200, 100_000);
  const content = text.slice(offset, offset + limit);
  return { path: target, content, offset, totalChars: text.length, truncated: offset + content.length < text.length };
};

export const systemWrite = async (
  input: { path?: unknown; content?: unknown; append?: unknown },
  context: { workspace: string }
): Promise<unknown> => {
  const target = pathOf(input.path, context.workspace);
  if (typeof input.content !== "string") throw new NodeActionError("EMPTY_FILE", "没有给要写的内容");
  if (input.content.length > NODE_SYSTEM_MAX_WRITE_CHARS) throw new NodeActionError("FILE_TOO_LARGE", "内容太多，分几次写（后面几次用追加）");
  try {
    const existed = await stat(target).then((info) => {
      if (info.isDirectory()) throw new NodeActionError("NODE_ACTION_FAILED", `这是个文件夹：${target}`);
      return true;
    }, () => false);
    await mkdir(path.dirname(target), { recursive: true });
    if (input.append === true) await appendFile(target, input.content, "utf8");
    else await writeFile(target, input.content, "utf8");
    return { path: target, bytes: Buffer.byteLength(input.content, "utf8"), existed, appended: input.append === true };
  } catch (error) {
    throw error instanceof NodeActionError ? error : fsError(error, target);
  }
};

export const systemList = async (input: { path?: unknown }, context: { workspace: string }): Promise<unknown> => {
  const target = pathOf(input.path, context.workspace, context.workspace);
  try {
    const all = await readdir(target, { withFileTypes: true });
    all.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name));
    const entries: Array<{ name: string; dir: boolean; bytes: number; modifiedAt: string }> = [];
    for (const entry of all.slice(0, NODE_SYSTEM_LIST_LIMIT)) {
      const dir = entry.isDirectory();
      try {
        const info = await stat(path.join(target, entry.name));
        entries.push({ name: entry.name, dir, bytes: dir ? 0 : info.size, modifiedAt: info.mtime.toISOString() });
      } catch {
        // 读不到属性的（系统文件、断掉的链接）只报名字
        entries.push({ name: entry.name, dir, bytes: 0, modifiedAt: "" });
      }
    }
    return { path: target, entries, truncated: all.length > entries.length };
  } catch (error) {
    throw error instanceof NodeActionError ? error : fsError(error, target);
  }
};
