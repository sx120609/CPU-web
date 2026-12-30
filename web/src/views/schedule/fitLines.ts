import type { ObjectDirective } from "vue";

/**
 * 课表格子里的课名、日程标题：格子放得下几行就显示几行，放不下才用省略号。
 *
 * 样式表里的 -webkit-line-clamp 只能写死行数，和格子有多高没有关系，长格子下半截空着、
 * 字却被省略号截掉。这里按格子的实际高度算行数；样式表里的行数留作没有脚本时的退路。
 */

/** 高度里放得下几整行，至少一行。半个像素的误差不算放不下。 */
export function fittingLineCount(height: number, lineHeight: number) {
  if (!(lineHeight > 0) || !Number.isFinite(height)) return 1;
  return Math.max(1, Math.floor((height + 0.5) / lineHeight));
}

export interface BlockTextMetrics {
  /** 去掉内边距后的高度 */
  height: number;
  gap: number;
  nameLine: number;
  /** 课名以外的各行（标记、地点、教师）现在的高度 */
  others: number[];
  /** 地点在 others 里的位置和它一行的高度 */
  detail: { index: number; line: number } | null;
}

/** 课名几行；课名连两行都放不下时，地点让成一行。 */
export function blockTextLines({ height, gap, nameLine, others, detail }: BlockTextMetrics) {
  const linesBeside = (rows: number[]) =>
    fittingLineCount(height - rows.reduce((sum, row) => sum + row + gap, 0), nameLine);
  const name = linesBeside(others);
  if (name >= 2 || !detail || others[detail.index] <= detail.line + 0.5) return { name, detailToOneLine: false };
  const trimmed = others.map((row, index) => (index === detail.index ? detail.line : row));
  return { name: linesBeside(trimmed), detailToOneLine: true };
}

const CLAMP = "-webkit-line-clamp";

/** 旧内核里，带 zoom 的元素量出来的尺寸是缩放前的。 */
const measuresZoomed = typeof Element !== "undefined" && "currentCSSZoom" in Element.prototype;

function zoomOf(style: CSSStyleDeclaration) {
  const zoom = Number.parseFloat(style.getPropertyValue("zoom"));
  return zoom > 0 ? zoom : 1;
}

function lineHeightOf(style: CSSStyleDeclaration) {
  const line = Number.parseFloat(style.lineHeight);
  return (line > 0 ? line : Number.parseFloat(style.fontSize) * 1.2) * zoomOf(style);
}

function nameOf(tile: HTMLElement) {
  return tile.querySelector<HTMLElement>(":scope > strong") ?? tile.querySelector<HTMLElement>(":scope > span");
}

function measure(tile: HTMLElement, name: HTMLElement) {
  const style = getComputedStyle(tile);
  const padding = Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom);
  const others: number[] = [];
  let detail: BlockTextMetrics["detail"] = null;
  let detailElement: HTMLElement | null = null;
  for (const child of Array.from(tile.children) as HTMLElement[]) {
    if (child === name) continue;
    const childStyle = getComputedStyle(child);
    if (childStyle.display === "none" || childStyle.position === "absolute") continue;
    if (!detail && child.tagName === "SPAN") {
      detail = { index: others.length, line: lineHeightOf(childStyle) };
      detailElement = child;
    }
    others.push(child.getBoundingClientRect().height * (measuresZoomed ? 1 : zoomOf(childStyle)));
  }
  const lines = blockTextLines({
    height: tile.clientHeight - padding,
    gap: Number.parseFloat(style.rowGap) || 0,
    nameLine: lineHeightOf(getComputedStyle(name)),
    others,
    detail,
  });
  return { name, detailElement, lines };
}

function fit(tiles: Iterable<HTMLElement>) {
  // 先统一写、再统一量、最后统一写，一整周的格子只重排两次。
  const pending: Array<{ tile: HTMLElement; name: HTMLElement }> = [];
  for (const tile of tiles) {
    const name = nameOf(tile);
    if (!name || !tile.clientHeight) continue;
    // 课名先收成一行，地点才量得到没被挤扁的高度。
    name.style.setProperty(CLAMP, "1");
    for (const child of tile.querySelectorAll<HTMLElement>(":scope > span")) {
      if (child !== name) child.style.removeProperty(CLAMP);
    }
    pending.push({ tile, name });
    fittedText.set(tile, tile.textContent ?? "");
  }
  for (const { name, detailElement, lines } of pending.map(({ tile, name }) => measure(tile, name))) {
    name.style.setProperty(CLAMP, String(lines.name));
    if (lines.detailToOneLine) detailElement?.style.setProperty(CLAMP, "1");
  }
}

const watchedNames = new WeakMap<HTMLElement, HTMLElement>();
const fittedText = new WeakMap<HTMLElement, string>();
let observer: ResizeObserver | null = null;
let queued: Set<HTMLElement> | null = null;

function queue(tile: HTMLElement) {
  if (queued) {
    queued.add(tile);
    return;
  }
  queued = new Set([tile]);
  requestAnimationFrame(() => {
    const tiles = queued ?? [];
    queued = null;
    fit(tiles);
  });
}

function sharedObserver() {
  observer ??= new ResizeObserver((entries) => {
    const resized = new Set<HTMLElement>();
    for (const { target } of entries) {
      if (watchedNames.has(target as HTMLElement)) resized.add(target as HTMLElement);
    }
    // 格子没变、只有字变了（改了文字大小）：下一帧再量，免得在回调里又触发自己。
    for (const { target } of entries) {
      const tile = target.parentElement;
      if (tile && !resized.has(target as HTMLElement) && !resized.has(tile) && watchedNames.has(tile)) queue(tile);
    }
    if (resized.size) fit(resized);
  });
  return observer;
}

function watch(tile: HTMLElement) {
  const name = nameOf(tile);
  const previous = watchedNames.get(tile);
  if (!name || previous === name) return;
  const shared = sharedObserver();
  if (previous) shared.unobserve(previous);
  else shared.observe(tile);
  shared.observe(name);
  watchedNames.set(tile, name);
}

function unwatch(tile: HTMLElement) {
  const name = watchedNames.get(tile);
  if (!name) return;
  observer?.unobserve(tile);
  observer?.unobserve(name);
  watchedNames.delete(tile);
  name.style.removeProperty(CLAMP);
  for (const child of tile.querySelectorAll<HTMLElement>(":scope > span")) child.style.removeProperty(CLAMP);
}

/** `v-fit-lines`，或 `v-fit-lines="条件"`：条件不成立时用样式表里的行数。 */
export const vFitLines: ObjectDirective<HTMLElement, boolean | undefined> = {
  mounted(tile, { value }) {
    if (value !== false && typeof ResizeObserver !== "undefined") watch(tile);
  },
  updated(tile, { value }) {
    if (value === false || typeof ResizeObserver === "undefined") {
      unwatch(tile);
      return;
    }
    watch(tile);
    // 课名、地点换了而大小没变时，观察器不会响。滑动翻周时页面每帧都在更新，字没变就不重排。
    if (fittedText.get(tile) !== (tile.textContent ?? "")) queue(tile);
  },
  beforeUnmount: unwatch,
};
