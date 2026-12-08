import { mkdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { NodeActionError } from "./personal-node-client";
import { resolveSystemPath } from "./personal-node-policy";

// 按补丁改文件，格式和 Codex 的 apply_patch 一样，模型都熟：
//
//   *** Begin Patch
//   *** Add File: notes/todo.md
//   +第一行
//   *** Update File: src/app.py
//   *** Move to: src/main.py        （可选，改名）
//   @@ def main():                  （可选，先找到这一行再往下对）
//    原样保留的行
//   -删掉的行
//   +加上的行
//   *** Delete File: old.txt
//   *** End Patch
//
// 一份补丁先在内存里全部对好，有一处对不上就一个文件都不动。
// 相对路径落在工作文件夹里；绝对路径、~ 开头或者跳出工作文件夹的要“完全权限”。

export const NODE_PATCH_MAX_CHARS = 400_000;
export const NODE_PATCH_MAX_FILES = 50;
const NODE_PATCH_MAX_FILE_BYTES = 4 * 1024 * 1024;
/** 没开完全权限时，工作文件夹里也不让补丁写出能双击运行的文件。 */
const RUNNABLE_EXTENSIONS = new Set(["exe", "bat", "cmd", "com", "ps1", "psm1", "vbs", "vbe", "js", "jse", "wsf", "wsh", "msi", "scr", "lnk", "reg", "hta", "app", "command", "sh"]);

export type PatchHunk = { header: string; lines: Array<{ kind: " " | "-" | "+"; text: string }>; endOfFile: boolean };

export type PatchOp =
  | { kind: "add"; path: string; content: string }
  | { kind: "delete"; path: string }
  | { kind: "update"; path: string; moveTo?: string; hunks: PatchHunk[] };

const bad = (message: string): NodeActionError => new NodeActionError("BAD_PATCH", message);

/** 把补丁文字拆成一个个文件操作；格式不对抛 BAD_PATCH。 */
export const parsePatch = (raw: string): PatchOp[] => {
  if (typeof raw !== "string" || !raw.trim()) throw bad("补丁是空的");
  if (raw.length > NODE_PATCH_MAX_CHARS) throw bad("补丁太长，分几次改");
  const lines = raw.replace(/\r\n?/gu, "\n").split("\n");
  let index = 0;
  while (index < lines.length && !lines[index].trim()) index += 1;
  if (lines[index]?.trim() !== "*** Begin Patch") throw bad("补丁要以 *** Begin Patch 开头");
  index += 1;
  const ops: PatchOp[] = [];
  let ended = false;
  while (index < lines.length) {
    const line = lines[index];
    if (line.trim() === "*** End Patch") { ended = true; break; }
    let match: RegExpExecArray | null;
    if ((match = /^\*\*\* Add File: (.+)$/u.exec(line))) {
      index += 1;
      const content: string[] = [];
      while (index < lines.length && !lines[index].startsWith("*** ")) {
        if (!lines[index].startsWith("+")) throw bad(`新建 ${match[1].trim()} 时每一行都要以 + 开头`);
        content.push(lines[index].slice(1));
        index += 1;
      }
      ops.push({ kind: "add", path: match[1].trim(), content: content.length ? `${content.join("\n")}\n` : "" });
      continue;
    }
    if ((match = /^\*\*\* Delete File: (.+)$/u.exec(line))) {
      ops.push({ kind: "delete", path: match[1].trim() });
      index += 1;
      continue;
    }
    if ((match = /^\*\*\* Update File: (.+)$/u.exec(line))) {
      const op: PatchOp = { kind: "update", path: match[1].trim(), hunks: [] };
      index += 1;
      const move = /^\*\*\* Move to: (.+)$/u.exec(lines[index] ?? "");
      if (move) { op.moveTo = move[1].trim(); index += 1; }
      let hunk: PatchHunk | null = null;
      while (index < lines.length) {
        const current = lines[index];
        if (current === "*** End of File") {
          if (hunk) hunk.endOfFile = true;
          index += 1;
          continue;
        }
        if (current.startsWith("*** ")) break;
        if (current.startsWith("@@")) {
          hunk = { header: current.replace(/^@@\s?/u, "").replace(/\s?@@.*$/u, "").trim(), lines: [], endOfFile: false };
          op.hunks.push(hunk);
          index += 1;
          continue;
        }
        if (!hunk) {
          hunk = { header: "", lines: [], endOfFile: false };
          op.hunks.push(hunk);
        }
        const kind = current[0];
        if (kind === " " || kind === "-" || kind === "+") hunk.lines.push({ kind, text: current.slice(1) });
        else if (current === "") {
          // 段尾多出来的空行不算上下文（模型常在 *** End Patch 前多空一行）
          let next = index + 1;
          while (next < lines.length && lines[next] === "") next += 1;
          const trailing = next >= lines.length || lines[next].startsWith("*** ") || lines[next].startsWith("@@");
          if (!trailing) hunk.lines.push({ kind: " ", text: "" });
        }
        else throw bad(`${op.path} 里有一行不是以空格、- 或 + 开头：${current.slice(0, 60)}`);
        index += 1;
      }
      if (!op.hunks.some((item) => item.lines.some((entry) => entry.kind !== " ")) && !op.moveTo) throw bad(`${op.path} 的改动是空的`);
      ops.push(op);
      continue;
    }
    if (!line.trim()) { index += 1; continue; }
    throw bad(`看不懂这一行：${line.slice(0, 60)}`);
  }
  if (!ended) throw bad("补丁要以 *** End Patch 结尾");
  if (!ops.length) throw bad("补丁里没有要改的文件");
  if (ops.length > NODE_PATCH_MAX_FILES) throw bad(`一次最多改 ${NODE_PATCH_MAX_FILES} 个文件`);
  return ops;
};

const sameLines = (a: string[], b: string[], at: number, normalize: (text: string) => string): boolean => {
  for (let offset = 0; offset < b.length; offset += 1) {
    if (normalize(a[at + offset] ?? "\u0000") !== normalize(b[offset])) return false;
  }
  return true;
};

/** 在 lines 里从 from 往后找 block；先原样，再忽略行尾空白，再忽略两头空白。 */
const findBlock = (lines: string[], block: string[], from: number, atEnd: boolean): number => {
  const tries: Array<(text: string) => string> = [(text) => text, (text) => text.trimEnd(), (text) => text.trim()];
  for (const normalize of tries) {
    if (atEnd) {
      const at = lines.length - block.length;
      if (at >= from && sameLines(lines, block, at, normalize)) return at;
    }
    for (let at = from; at + block.length <= lines.length; at += 1) {
      if (sameLines(lines, block, at, normalize)) return at;
    }
  }
  return -1;
};

/** 把一组改动用到原文上，返回新文字；对不上抛 BAD_PATCH。 */
export const applyHunks = (original: string, hunks: PatchHunk[], name: string): string => {
  const crlf = original.includes("\r\n");
  const endsWithNewline = original === "" || /\n$/u.test(original);
  const lines = original.replace(/\r\n/gu, "\n").replace(/\n$/u, "").split("\n");
  if (original === "") lines.length = 0;
  let cursor = 0;
  for (const hunk of hunks) {
    if (hunk.header) {
      const found = lines.findIndex((line, at) => at >= cursor && line.includes(hunk.header));
      if (found < 0) throw bad(`${name} 里找不到 “${hunk.header.slice(0, 60)}” 这一行`);
      cursor = found;
    }
    const before = hunk.lines.filter((line) => line.kind !== "+").map((line) => line.text);
    const after = hunk.lines.filter((line) => line.kind !== "-").map((line) => line.text);
    if (!before.length) {
      // 只有加的行：加在文件末尾（或者 @@ 那一行后面）
      const at = hunk.header ? cursor + 1 : lines.length;
      lines.splice(at, 0, ...after);
      cursor = at + after.length;
      continue;
    }
    const at = findBlock(lines, before, cursor, hunk.endOfFile);
    if (at < 0) {
      throw bad(`${name} 里对不上这一段（先用 computer_read 或 file_read 看一下现在的内容）：${before.slice(0, 3).join(" / ").slice(0, 120)}`);
    }
    lines.splice(at, before.length, ...after);
    cursor = at + after.length;
  }
  const text = lines.join("\n") + (endsWithNewline && lines.length ? "\n" : "");
  return crlf ? text.replace(/\n/gu, "\r\n") : text;
};

const extensionOf = (file: string): string => path.extname(file).slice(1).toLowerCase();

/** 补丁里的路径换成这台电脑上的位置，顺带看要不要完全权限。 */
export const resolvePatchPath = (
  raw: string, workspace: string, fullAccess: boolean, home = os.homedir(), platform = process.platform
): string => {
  const target = resolveSystemPath(raw, workspace, home, platform);
  if (!target) throw bad(`路径不对：${raw.slice(0, 80)}`);
  const tool = platform === "win32" ? path.win32 : path.posix;
  const relative = tool.relative(workspace, target);
  const inside = relative !== "" && !relative.startsWith("..") && !tool.isAbsolute(relative);
  if (!inside && !fullAccess) {
    throw new NodeActionError("NODE_UNSUPPORTED", `没开“完全权限”时补丁只能改工作文件夹里的文件：${raw.slice(0, 80)}`);
  }
  if (!fullAccess && RUNNABLE_EXTENSIONS.has(extensionOf(target))) {
    throw new NodeActionError("NODE_UNSUPPORTED", `没开“完全权限”时不能写能直接运行的文件：${raw.slice(0, 80)}`);
  }
  return target;
};

const readText = async (file: string, shown: string): Promise<string> => {
  let info;
  try {
    info = await stat(file);
  } catch {
    throw new NodeActionError("FILE_NOT_FOUND", `没有这个文件：${shown}`);
  }
  if (info.isDirectory()) throw bad(`这是个文件夹：${shown}`);
  if (info.size > NODE_PATCH_MAX_FILE_BYTES) throw bad(`${shown} 太大，补丁改不了`);
  const data = await readFile(file);
  if (data.subarray(0, 8192).includes(0)) throw bad(`${shown} 不是文本文件`);
  return data.toString("utf8").replace(/^﻿/u, "");
};

const exists = async (file: string): Promise<boolean> => stat(file).then(() => true, () => false);

/** files.patch：先全部算好，再一起写。 */
export const applyPatch = async (
  input: { patch?: unknown },
  context: { workspace: string; fullAccess: boolean }
): Promise<{ files: Array<{ path: string; change: "add" | "update" | "delete" | "move"; to?: string }> }> => {
  const ops = parsePatch(String(input.patch ?? ""));
  await mkdir(context.workspace, { recursive: true }).catch(() => undefined);
  type Planned = { op: PatchOp; target: string; moveTarget?: string; content?: string };
  const planned: Planned[] = [];
  const touched = new Set<string>();
  for (const op of ops) {
    const target = resolvePatchPath(op.path, context.workspace, context.fullAccess);
    if (touched.has(target)) throw bad(`同一份补丁里 ${op.path} 出现了两次，合成一段`);
    touched.add(target);
    if (op.kind === "add") {
      if (await exists(target)) throw bad(`${op.path} 已经有了：改它用 *** Update File`);
      planned.push({ op, target, content: op.content });
    } else if (op.kind === "delete") {
      await readText(target, op.path);
      planned.push({ op, target });
    } else {
      const original = await readText(target, op.path);
      const moveTarget = op.moveTo ? resolvePatchPath(op.moveTo, context.workspace, context.fullAccess) : undefined;
      if (moveTarget && moveTarget !== target && await exists(moveTarget)) throw bad(`${op.moveTo} 已经有了，换个名字`);
      planned.push({ op, target, moveTarget, content: applyHunks(original, op.hunks, op.path) });
    }
  }
  const files: Array<{ path: string; change: "add" | "update" | "delete" | "move"; to?: string }> = [];
  for (const item of planned) {
    if (item.op.kind === "delete") {
      await unlink(item.target);
      files.push({ path: item.target, change: "delete" });
      continue;
    }
    await mkdir(path.dirname(item.target), { recursive: true });
    await writeFile(item.target, item.content ?? "", "utf8");
    if (item.moveTarget && item.moveTarget !== item.target) {
      await mkdir(path.dirname(item.moveTarget), { recursive: true });
      await rename(item.target, item.moveTarget);
      files.push({ path: item.target, change: "move", to: item.moveTarget });
    } else {
      files.push({ path: item.target, change: item.op.kind === "add" ? "add" : "update" });
    }
  }
  return { files };
};
