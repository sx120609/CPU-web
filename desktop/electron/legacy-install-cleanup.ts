import { app } from "electron";
import { stat } from "node:fs/promises";
import originalFs from "original-fs";
import path from "node:path";

// 0.3.33 及以前的自装器覆盖正在运行的旧版时，只能把旧文件改名成 *.old-xxx 让路，
// 异常退出时还会留下 *.installing-xxx 暂存文件。换成 NSIS 安装包后不再产生这些文件，
// 但从旧版升上来的安装目录里可能还有，正常启动时顺手清掉。

const LEFTOVER_PATTERN = /\.(old|installing)-[a-z0-9-]+$/;

// 用 original-fs 走目录：Electron 的 fs 补丁会把 app.asar（以及 app.asar.old-xxx）当成
// 包内目录解析。这里不能切 process.noAsar —— 递归要走一会儿，
// 期间应用正在从 app.asar 加载页面，全局开关会让它们一起读不到。
const sweepDir = async (dir: string): Promise<void> => {
  for (const item of await originalFs.promises.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const full = path.join(dir, item.name);
    if (item.isDirectory()) await sweepDir(full);
    else if (item.isFile() && LEFTOVER_PATTERN.test(item.name)) {
      await originalFs.promises.rm(full, { force: true }).catch(() => undefined);
    }
  }
};

export const sweepReplacedFiles = async (): Promise<void> => {
  const dir = path.dirname(app.getPath("exe"));
  // 旧自装器正在暂存新文件时别去动它们
  if (await stat(path.join(dir, ".install.lock")).then(() => true, () => false)) return;
  await sweepDir(dir).catch(() => undefined);
};
