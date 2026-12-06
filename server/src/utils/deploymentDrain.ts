import { qqBotDrainRequested } from "./qqbotDeploymentDrain";

/**
 * 蓝绿部署换版本时，部署程序先把流量切到新实例，再写下交接文件（和 QQBot 交接用的是同一个），
 * 然后等旧实例端口上的连接走完才回收它。不会自己结束的长连接（节点事件流、任务进度流）要在这里登记：
 * 旧实例一看到交接文件就把它们结束掉，客户端重连时连到的是新实例，发布不用等它们。
 */

type Closer = () => void;

const closers = new Set<Closer>();
let requested: () => boolean = qqBotDrainRequested;
let draining = false;
let watch: NodeJS.Timeout | null = null;

/** 这个实例是不是正在被新版本替换。 */
export function deploymentDraining() {
  if (!draining && requested()) draining = true;
  return draining;
}

/** 看一眼要不要交接；要的话结束所有登记过的长连接。返回这个实例是不是在交接中。 */
export function checkDeploymentDrain() {
  if (!deploymentDraining()) return false;
  if (watch) {
    clearInterval(watch);
    watch = null;
  }
  for (const close of [...closers]) {
    closers.delete(close);
    try { close(); } catch { /* 一条连接关不掉不影响其余的 */ }
  }
  return true;
}

/**
 * 登记一条长连接的结束办法，返回取消登记的函数（连接自己结束时调用）。
 * 已经在交接中时立刻结束它。
 */
export function onDeploymentDrain(close: Closer) {
  if (deploymentDraining()) {
    try { close(); } catch { /* 同上 */ }
    return () => {};
  }
  closers.add(close);
  if (!watch) {
    watch = setInterval(checkDeploymentDrain, 2_000);
    watch.unref?.();
  }
  return () => {
    closers.delete(close);
    if (!closers.size && watch) {
      clearInterval(watch);
      watch = null;
    }
  };
}

export function resetDeploymentDrainForTests(check: () => boolean = qqBotDrainRequested) {
  requested = check;
  draining = false;
  if (watch) clearInterval(watch);
  watch = null;
  closers.clear();
}
