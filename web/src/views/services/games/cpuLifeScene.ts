// 药大人生的画面：像素校园、六间室内和小人，全部画在 640×416 的画布上。
import { LIFE_PLACES, lifePlace, seasonOf, type LifePlace, type LifePlaceId, type LifeState } from "./cpuLifeEngine";
import shopUrl from "@/assets/cpu-life/shop.webp";

export const LIFE_MAP_WIDTH = 640;
export const LIFE_MAP_HEIGHT = 416;

/** 画面只用得到存档里的这几项，季节预览可以只给这些。 */
export type LifeSceneState = Pick<LifeState, "day" | "hour" | "scene" | "weather" | "open" | "shopLevel" | "stock" | "room">;

export interface LifeActor {
  x: number;
  y: number;
  target: readonly [number, number] | null;
  moving: boolean;
}

export interface LifeDrawOptions {
  /** 画布在屏幕上缩得很小时，把字放大一些。 */
  labelScale?: number;
  /** 当前目标在哪栋楼，门口上方画一个箭头。 */
  goal?: LifePlaceId | null;
  hideHero?: boolean;
}

const W = LIFE_MAP_WIDTH;
const H = LIFE_MAP_HEIGHT;
const TILE_W = 28;
const TILE_H = 32;
const OFFSET_X = 12;

let ctx: CanvasRenderingContext2D;
let foliageSeason = 0;
let campusCache: { key: string; canvas: HTMLCanvasElement } | null = null;

const shopArt = new Image();
/** 药店的底图到了以后，页面重画一遍。 */
export const lifeArtReady = new Promise<void>((resolve) => {
  shopArt.onload = () => resolve();
  shopArt.onerror = () => resolve();
  shopArt.src = shopUrl;
});

const pos = (x: number, y: number) => [OFFSET_X + x * TILE_W + TILE_W / 2, y * TILE_H + TILE_H / 2] as const;

export function lifeTileAt(px: number, py: number) {
  return [Math.floor((px - OFFSET_X) / TILE_W), Math.floor(py / TILE_H)] as const;
}

function r(x: number, y: number, w: number, h: number, fill: string | CanvasGradient) {
  ctx.fillStyle = fill;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function label(text: string, x: number, y: number, back = "#284939", color = "#fff7d4", size = 12) {
  ctx.font = `bold ${size}px "Microsoft YaHei", "PingFang SC", sans-serif`;
  ctx.textAlign = "center";
  const width = Math.ceil(ctx.measureText(text).width) + size;
  const height = Math.round(size * 1.6);
  const top = y - Math.round(size * 1.2);
  r(x - width / 2, top, width, height, back);
  r(x - width / 2 + 2, top + 2, width - 4, 1, "#ffffff40");
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

function line(x: number, y: number, x2: number, y2: number, c: string, w = 1) {
  ctx.strokeStyle = c;
  ctx.lineWidth = w;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function bench(x: number, y: number) {
  r(x - 12, y + 4, 25, 4, "#70846a");
  r(x - 12, y - 4, 24, 3, "#9c6345");
  r(x - 12, y + 1, 24, 4, "#c9955c");
  r(x - 9, y + 4, 3, 5, "#524a3a");
  r(x + 6, y + 4, 3, 5, "#524a3a");
}

function lamp(x: number, y: number) {
  r(x - 6, y + 10, 12, 3, "#677d60");
  r(x - 1, y - 12, 3, 24, "#566561");
  r(x - 6, y - 17, 12, 9, "#394e46");
  r(x - 4, y - 15, 8, 5, "#f5e5ac");
  r(x - 7, y - 18, 14, 2, "#34473c");
}

function windowPane(x: number, y: number, w = 20, h = 24) {
  r(x - 2, y - 2, w + 4, h + 4, "#706f5d");
  r(x, y, w, h, "#658e9b");
  r(x + 2, y + 2, w - 4, h - 4, "#aeccd0");
  r(x + 2, y + 2, w - 4, 4, "#d8e6db");
  r(x + w / 2 - 1, y, 2, h, "#7b9f9f");
  r(x, y + h / 2, w, 2, "#7b9f9f");
  r(x - 3, y + h + 1, w + 6, 3, "#ede4be");
}

function foliage(x: number, y: number, sz: number, seed: number) {
  let palette = seed % 6 === 0 ? ["#925b57", "#c96e70", "#e88d89", "#ffb59e", "#ffdbb5"] : seed % 3 === 1 ? ["#20564b", "#32745c", "#429365", "#70b968", "#a0d66c"] : ["#285b43", "#437d49", "#6ba44f", "#9cc85b", "#c5df76"];
  if (foliageSeason === 1) palette = ["#134d43", "#237054", "#329456", "#71b54c", "#a8d958"];
  if (foliageSeason === 2) palette = seed % 3 ? ["#954a2d", "#c97822", "#eda328", "#ffcc3e", "#ffe58a"] : ["#812f23", "#bf4429", "#e76829", "#fb9750", "#ffd188"];
  if (foliageSeason === 3) palette = ["#36556b", "#50798a", "#84aaba", "#c1dce2", "#faffff"];
  function blob(x2: number, y2: number, w: number, h: number, col: string) {
    for (let j = -h; j < h; j += 3) {
      let radius = 3 * Math.round(w * Math.sqrt(Math.max(0, 1 - j * j / (h * h))) / 3);
      r(x2 - radius, y2, radius * 2, 3, col);
      y2 += 3;
    }
  }
  let rad = sz;
  r(x - rad * 0.55, y + 1, rad + 3, 4, "#427843");
  r(x - 4, y - 17, 9, 24, "#543f34");
  r(x - 2, y - 11, 3, 15, "#ac764a");
  blob(x, y - rad * 2, rad + 3, rad, palette[0]);
  for (const [a, b, w, h] of [[0, -2, 0.67, 0.55], [-0.44, -1.7, 0.64, 0.51], [0.44, -1.6, 0.58, 0.56], [0.08, -1.28, 0.75, 0.57], [-0.5, -1.03, 0.46, 0.36]]) {
    let u = x + Math.floor(rad * a), v = y + Math.floor(rad * b), rw = Math.round(rad * w), rh = Math.round(rad * h);
    blob(u, v, rw, rh, palette[1]);
    blob(u - 2, v - 2, rw - 2, rh - 2, palette[2]);
    blob(u - 3, v - 2, rw - 4, Math.floor(rh / 2), palette[3]);
    r(u - rw / 2, v, 4, 3, palette[4]);
    r(u + 1, v + 3, 3, 2, palette[4]);
  }
}

function flowerbed(x: number, y: number, w: number) {
  r(x - 1, y, w + 2, 12, "#426044");
  r(x, y - 2, w, 9, "#367350");
  r(x, y + 8, w, 3, "#cf9b74");
  for (let j = 0; j < w - 3; j += 4) {
    let f = (x + j * 7) % 13;
    r(x + j, y - 2 + f % 3, 3, 5, "#86b947");
    r(x + j, y + 3 - f % 6, 3, 3, ["#f18573", "#ffcf55", "#fff9bf", "#ffa3b9"][f % 4]);
  }
}

function facade(p: LifePlace, night: boolean, labelScale: number) {
  const mid = pos(...p.door)[0], top = p.y === 1, bottom = top ? 154 : 380, kind = p.id;
  let w = p.w * 28 - 12, x = p.x * 28 + 18, base = bottom - (top ? 76 : 64), e = x + w;
  const [roof, shade, light, wall, sill] = { dorm: ["#ca6242", "#7c4135", "#f69157", "#f8c287", "#b66347"], class: ["#458098", "#2d536f", "#85b8c5", "#ffe4aa", "#b87553"], library: ["#498974", "#2f5e54", "#83b89a", "#ffdfa7", "#bf8d5c"], canteen: ["#d8713c", "#8c4131", "#ffb057", "#f9d187", "#b75537"], startup: ["#537fa5", "#3e526b", "#98c0cb", "#d9e4d9", "#538695"], shop: ["#2b9a78", "#265955", "#86ceb0", "#fff1c7", "#4a9781"] }[kind];
  r(x - 3, base - 4, w + 13, bottom - base + 11, "#386346");
  r(x - 2, base, w + 4, bottom - base, "#5c4b3e");
  r(x, base, w, bottom - base - 3, wall);
  r(e - 9, base, 9, bottom - base - 3, "#674a393d");
  r(x, base, w, 7, "#7143394d");
  for (let y = base + 9; y < bottom - 7; y += 7) {
    for (let i = x + y % 2 * 8; i < e - 9; i += 18) r(i, y, 9, 2, "#89523c18");
  }
  r(x, bottom - 6, w, 4, sill);
  r(x - 2, bottom - 3, w + 4, 3, "#684d43");
  function pane(a: number, b: number, l: number, h: number) {
    r(a - 2, b - 2, l + 4, h + 5, sill);
    r(a, b, l, h, "#32475a");
    r(a + 1, b + 2, l - 2, h - 3, night ? "#f5b856" : "#57889f");
    r(a + 1, b + 4, l - 2, h - 8, night ? "#ffe397" : "#9dd6de");
    r(a + 2, b + 4, 4, 5, "#fffcdb");
    r(a + (l >> 1), b, 2, h, "#fff0c2");
    r(a, b + 6, l, 2, "#fff0c2");
    r(a - 3, b + h, l + 6, 3, "#fff1c6");
  }
  for (const a of [x + 10, e - 28]) {
    for (let i = 0; i < 2; i++) {
      let u = a + (i ? a === x + 10 ? 25 : -25 : 0);
      if (Math.abs(u + 9 - mid) < 22) continue;
      pane(u, base + 11, 18, 18);
      pane(u, bottom - 30, 18, 19);
    }
  }
  if (kind === "class" || kind === "library") {
    for (const u of [x + 1, mid - 23, mid + 15, e - 9]) {
      r(u, base, 9, bottom - base - 5, "#b48b62");
      r(u, base, 6, bottom - base - 5, "#fff0c0");
      r(u - 2, bottom - 11, 12, 6, "#eed49e");
      r(u - 2, base + 4, 12, 5, "#efcc8c");
    }
  }
  r(mid - 15, bottom - 36, 30, 34, sill);
  r(mid - 12, bottom - 33, 24, 32, "#273f48");
  for (const u of [mid - 10, mid + 1]) {
    r(u, bottom - 31, 9, 26, "#6a9eaa");
    r(u, bottom - 29, 9, 8, "#abd7d6");
    r(u, bottom - 14, 9, 7, "#426874");
    r(u + 3, bottom - 20, 3, 2, "#ffd987");
  }
  for (let i = 0; i < 3; i++) {
    r(mid - 19 - i * 3, bottom - 2 + i * 3, 38 + i * 6, 4, "#966f55");
    r(mid - 19 - i * 3, bottom - 2 + i * 3, 38 + i * 6, 2, "#f0d6a6");
  }
  let n = kind === "startup" ? 4 : 7;
  for (let j = 0; j < n; j++) {
    let u = x + (n - 1 - j) * 4 - 6, y = base - n * 5 + j * 5;
    r(u - 2, y, w + 2 * (x - u) + 4, 7, shade);
    r(u, y, w + 2 * (x - u), 4, roof);
    r(u, y, w + 2 * (x - u), 1, light);
    for (let k = u + 5; k < 2 * x + w - u; k += 10) r(k, y, 2, 4, "#3629463a");
  }
  r(x - 8, base, w + 16, 4, shade);
  r(x - 7, base, w + 14, 1, light);
  if (kind === "dorm") {
    for (const a of [x + 14, e - 42]) {
      r(a, base - 34, 28, 20, shade);
      r(a + 2, base - 32, 24, 17, wall);
      pane(a + 7, base - 30, 14, 12);
      r(a - 2, base - 37, 32, 5, shade);
    }
    flowerbed(x + 6, bottom - 9, 34);
    flowerbed(e - 38, bottom - 9, 32);
  }
  if (kind === "class") {
    let u = mid - 18;
    r(u - 2, 27, 40, 55, shade);
    r(u, 27, 36, 51, wall);
    for (let j = 0; j < 6; j++) {
      r(mid - 4 - j * 4, 8 + j * 4, 8 + j * 8, 5, shade);
      r(mid - 3 - j * 4, 8 + j * 4, 6 + j * 8, 3, roof);
      r(mid - 3 - j * 4, 8 + j * 4, 4, 3, light);
    }
    r(mid - 1, 0, 2, 10, "#73513c");
    r(mid, 1, 13, 5, "#e86548");
    r(mid - 10, 37, 20, 25, shade);
    r(mid - 13, 40, 26, 19, shade);
    r(mid - 8, 39, 16, 21, "#fff3cd");
    r(mid - 11, 42, 22, 15, "#fff3cd");
    r(mid - 1, 42, 2, 9, shade);
    r(mid, 49, 6, 2, shade);
    r(u - 3, 65, 42, 4, sill);
  }
  if (kind === "library") {
    for (let j = 0; j < 8; j++) {
      let l = 6 + j * 8;
      r(x + w / 2 - l, base - 24 + 4 * j, l * 2, 5, sill);
      r(x + w / 2 - l + 2, base - 24 + 4 * j, l * 2 - 4, 3, "#fff1c5");
    }
  }
  if (kind === "startup") {
    r(x + 40, base - 33, 80, 18, shade);
    r(x + 44, base - 30, 72, 13, "#85b7c0");
    for (let k = 0; k < 6; k++) r(x + 45 + k * 12, base - 30, 2, 13, "#c7e3df");
  }
  if (kind === "canteen" || kind === "shop") {
    for (let u = x - 2; u < e; u += 12) {
      let cc = (u - x + 2) % 24 === 0 ? roof : "#fff0c5";
      r(u, base + 12, 12, 15, cc);
      r(u + 1, base + 27, 10, 3, cc);
      r(u, base + 24, 12, 3, "#61442d38");
    }
  }
  if (kind === "shop") {
    r(mid - 15, base - 42, 30, 26, shade);
    r(mid - 13, base - 40, 26, 22, "#fffae6");
    r(mid - 3, base - 38, 6, 18, roof);
    r(mid - 9, base - 32, 18, 6, roof);
  }
  label(p.name, mid, base + 10, "#213d38", "#fffbe4", 14 * labelScale);
}

function campus(night: boolean, labelScale: number) {
  r(0, 0, W, H, ["#88bd5d", "#61b966", "#d7ac54", "#d6e9ed"][foliageSeason]);
  for (let i = 0; i < 2200; i++) {
    let x = i * 197 % 641, y = (i * i * 53 + 73 * i) % 419;
    r(x, y, 2 + i % 4, 2, foliageSeason === 3 ? "#faffff" : foliageSeason === 2 ? "#f6cd73" : ["#a8ce63", "#71ac59", "#b4d676", "#6caa58"][i % 4]);
  }
  function path(x: number, y: number, w: number, h: number) {
    r(x - 3, y - 3, w + 6, h + 6, "#6f9e50");
    r(x - 1, y - 1, w + 2, h + 2, "#c4a579");
    r(x, y, w, h, "#efd19a");
    for (let j = 0; j < h - 6; j += 8) for (let i = j % 16 === 0 ? 0 : 9; i < w - 16; i += 18) r(x + i, y + j, 16, 6, ["#f8deac", "#f7d69e", "#eacc98", "#f5daa3"][(i + j) % 7 % 4]);
  }
  for (const x of [196, 420]) path(x, 0, 28, H);
  path(0, 180, W, 58);
  for (const p of LIFE_PLACES) {
    const [dx, dy] = pos(...p.door);
    path(dx - 17, p.y === 1 ? 155 : 232, 34, p.y === 1 ? 27 : 30);
  }
  for (let i = 0; i < 28; i++) foliage(i * 24, 28 + i * 7 % 13, 20, i + 1);
  for (const p of LIFE_PLACES) facade(p, night, labelScale);
  for (const x of [15, 184, 234, 405, 463, 627]) for (const y of [95, 146, 313, 367]) foliage(x, y, 17 + (x + y) % 5, Math.floor((x + y) / 7));
  for (const x of [15, 172, 248, 401, 471, 627]) for (const y of [163, 266]) foliage(x, y, 15, (x + y) % 11);
  for (const x of [32, 128, 251, 366, 480, 566]) {
    flowerbed(x, 166, 39);
    flowerbed(x - 2, 244, 39);
  }
  for (const x of [69, 153, 262, 395, 490, 584]) {
    bench(x, 231);
    lamp(x + 9, 182);
  }
  for (let i = 0; i < 27; i++) foliage(i * 25, 432 + i % 3 * 6, 20, 1 + i % 9);
  for (const [x, y] of [[25, 207], [609, 210], [220, 312]]) {
    r(x - 4, y - 6, 15, 15, "#9d693c");
    r(x, y - 12, 10, 14, "#d89953");
    r(x - 8, y - 6, 7, 8, "#f5c888");
    r(x + 7, y - 10, 2, 2, "#342e31");
    r(x, y - 16, 3, 4, "#ad683c");
    r(x + 7, y - 16, 3, 4, "#ad683c");
  }
  sprite(92, 207, "#d98654", "#57382d", 0, false);
  sprite(518, 204, "#a86186", "#543c32", 1, false);
  sprite(435, 325, "#418995", "#563734", 0, false);
}

function shelf(x: number, y: number, w = 100) {
  r(x + 4, y + 5, w, 58, "#3c42334d");
  r(x, y, w, 58, "#805c42");
  r(x + 3, y + 3, w - 6, 51, "#b7895c");
  for (let j = 0; j < 3; j++) {
    r(x + 4, y + 6 + j * 16, w - 8, 14, "#584b3b");
    for (let i = 0; i < (w - 12) / 8; i++) {
      let c = ["#e6a66e", "#809ca2", "#d6cc8f", "#b88177", "#8ea76c"][(i * 3 + j) % 5];
      r(x + 7 + i * 8, y + 8 + j * 16, 6, 11, c);
      r(x + 8 + i * 8, y + 9 + j * 16, 4, 2, "#f4edcf");
    }
    r(x + 3, y + 19 + j * 16, w - 6, 3, "#c49c67");
  }
}

function desk(x: number, y: number, w = 74, kind = "desk") {
  r(x + 5, y + 6, w, 32, "#363b3038");
  r(x, y, w, 24, "#986c47");
  r(x + 2, y + 2, w - 4, 18, "#d4a66d");
  r(x, y + 19, w, 5, "#8e6242");
  r(x + 4, y + 24, 5, 12, "#72523b");
  r(x + w - 9, y + 24, 5, 12, "#72523b");
  if (kind === "desk") {
    r(x + 7, y + 6, 18, 11, "#f7edd3");
    r(x + 9, y + 9, 14, 1, "#84918b");
    r(x + 9, y + 12, 13, 1, "#84918b");
    r(x + w - 16, y + 5, 5, 12, "#577763");
  } else if (kind === "pc") {
    r(x + w / 2 - 12, y - 12, 24, 19, "#324844");
    r(x + w / 2 - 9, y - 9, 18, 12, "#88b7b0");
    r(x + w / 2 - 2, y + 7, 4, 6, "#556655");
    r(x + w / 2 - 9, y + 13, 18, 3, "#5c6b59");
  }
}

function rug(x: number, y: number, w: number, h: number, c = "#729b83") {
  r(x, y, w, h, "#b4a489");
  r(x + 3, y + 3, w - 6, h - 6, c);
  for (let xx = x + 9; xx < x + w - 8; xx += 12) {
    r(xx, y + 7, 5, 3, "#d9dfba");
    r(xx, y + h - 10, 5, 3, "#d9dfba");
  }
  r(x + 7, y + 12, w - 14, h - 24, "#ffffff18");
}

function plant(x: number, y: number) {
  r(x - 8, y + 3, 16, 13, "#b37855");
  r(x - 5, y + 6, 10, 8, "#d49b70");
  r(x - 3, y - 11, 6, 14, "#4f8f60");
  r(x - 13, y - 15, 12, 9, "#6eaa70");
  r(x + 2, y - 19, 12, 12, "#59965d");
  r(x - 5, y - 26, 10, 14, "#75b86e");
}

function room(s: LifeSceneState, labelScale: number) {
  const kind = s.scene;
  const wall = kind === "dorm" ? "#e3b89b" : kind === "startup" ? "#a6c3bd" : "#e2cea1";
  r(0, 0, W, H, "#263f35");
  r(12, 10, 616, 390, "#45594b");
  r(23, 19, 594, 370, "#c4a77e");
  r(23, 19, 594, 83, wall);
  r(23, 19, 594, 5, "#f5e9d0");
  r(23, 97, 594, 8, "#8e7556");
  r(24, 105, 592, 275, kind === "shop" ? "#d0dbc2" : "#d9b98c");
  for (let y = 106; y < 380; y += 18) {
    r(25, y, 590, 1, "#9d87644a");
    for (let x = 28 + (y % 36 === 16 ? 25 : 0); x < 616; x += 48) r(x, y, 1, 18, "#9d876440");
  }
  r(23, 378, 594, 11, "#a48d69");
  r(296, 379, 48, 10, "#b3a58a");
  for (let i = 0; i < 3; i++) {
    let x = 103 + i * 194;
    windowPane(x, 36, 83, 41);
  }
  for (const x of [38, 602]) plant(x, 119);
  if (kind === "dorm") {
    for (const x of [55, 490]) {
      r(x + 4, 109, 88, 100, "#ae8b6b");
      r(x, 102, 87, 100, "#8b6548");
      r(x + 4, 106, 79, 92, "#e6d9bc");
      r(x + 9, 111, 69, 17, "#fff4d5");
      r(x + 4, 135, 79, 60, x === 55 ? "#80a99d" : "#ce9b7c");
      r(x + 10, 141, 67, 5, "#ffffff50");
    }
    desk(225, 111, 85, "pc");
    desk(335, 111, 72, "desk");
    rug(220, 225, 200, 84, "#91ad85");
    shelf(53, 241, 80);
    if (s.room >= 1) plant(505, 259);
    if (s.room >= 2) {
      r(463, 241, 95, 48, "#aa836b");
      r(468, 245, 85, 31, "#d6ab99");
      r(476, 248, 25, 25, "#efd2b2");
      r(523, 248, 25, 25, "#b5c5a7");
    }
    if (s.room >= 3) rug(150, 310, 123, 47, "#c58f78");
    if (s.room >= 4) desk(474, 312, 88, "pc");
    if (s.room >= 5) {
      r(280, 31, 82, 40, "#6e907f");
      r(286, 36, 70, 28, "#b6d5bb");
      r(304, 43, 22, 12, "#efcf85");
    }
  } else if (kind === "class") {
    r(198, 28, 243, 49, "#446c57");
    r(203, 33, 233, 39, "#355942");
    line(213, 57, 428, 57, "#9bb79a");
    ctx.font = "bold 15px sans-serif";
    ctx.fillStyle = "#e2ecd9";
    ctx.textAlign = "center";
    ctx.fillText("经济与管理 · 今日课堂", 320, 52);
    desk(274, 103, 92, "desk");
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      desk(103 + i * 171, 169 + j * 61, 88);
      r(132 + i * 171, 202 + j * 61, 30, 12, "#7c9385");
    }
  } else if (kind === "library") {
    for (let i = 0; i < 3; i++) shelf(49 + i * 194, 106, 150);
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) desk(129 + i * 281, 209 + j * 75, 100, "desk");
    rug(280, 199, 80, 149, "#a8b989");
  } else if (kind === "canteen") {
    r(44, 107, 552, 50, "#a97750");
    r(49, 107, 542, 30, "#ddd0ad");
    for (let i = 0; i < 8; i++) {
      r(61 + i * 68, 110, 50, 21, "#727d68");
      r(65 + i * 68, 113, 42, 15, ["#e5b86c", "#8eb77d", "#ce9270"][i % 3]);
      r(71 + i * 68, 116, 15, 4, "#f6e3b3");
    }
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
      desk(73 + i * 185, 195 + j * 86, 114, "none");
      r(90 + i * 185, 174 + j * 86, 80, 12, "#829a80");
      r(90 + i * 185, 232 + j * 86, 80, 12, "#829a80");
    }
  } else if (kind === "startup") {
    r(169, 27, 303, 49, "#28574f");
    r(174, 32, 293, 39, "#d0e2cd");
    for (let i = 0; i < 6; i++) r(205 + i * 39, 66 - (i % 3 + 1) * 9, 23, (i % 3 + 1) * 9, "#619b81");
    for (let i = 0; i < 3; i++) desk(78 + i * 193, 119, 100, "pc");
    rug(178, 228, 285, 103, "#789e90");
    desk(238, 235, 163, "desk");
    shelf(48, 238, 100);
  }
  if (s.hour >= 18) {
    r(24, 20, 592, 359, "#493e652b");
    for (const x of [103, 491]) {
      r(x, 36, 83, 41, "#40536d");
      r(x + 5, 41, 28, 3, "#7a89a5");
      r(x + 41, 36, 2, 41, "#b2a180");
      r(x, 56, 83, 2, "#b2a180");
      r(x + 12, 43, 6, 6, "#fff0a7");
    }
  }
  label(lifePlace(s.scene as LifePlaceId).name, 320, 94, "#435e4c", "#fff6df", 13 * labelScale);
  sprite(568, 184, "#a87f65", "#56443b", 0, false);
  r(306, 370, 28, 7, "#f0e6c6");
}

function sprite(x: number, y: number, shirt = "#466fa5", hair = "#493b32", frame = 0, hero = true) {
  x = Math.round(x);
  y = Math.round(y);
  r(x - 10, y + 7, 20, 5, "#284c3c60");
  r(x - 7, y - 21, 14, 4, hair);
  r(x - 9, y - 17, 18, 5, hair);
  r(x - 8, y - 13, 16, 10, "#eac199");
  r(x - 10, y - 11, 3, 5, "#d9aa83");
  r(x + 7, y - 11, 3, 5, "#d9aa83");
  r(x - 5, y - 11, 2, 2, "#483e33");
  r(x + 3, y - 11, 2, 2, "#483e33");
  r(x - 2, y - 6, 4, 1, "#c98a70");
  r(x - 8, y - 2, 16, 11, shirt);
  r(x - 11, y, 4, 8, "#deb38c");
  r(x + 7, y, 4, 8, "#deb38c");
  r(x - 5, y - 1, 10, 3, "#ffffff37");
  r(x - 8, y + 7, 16, 3, "#394850");
  r(x - 7, y + 10, 5, 4 + (frame ? 2 : 0), "#37464a");
  r(x + 2, y + 10, 5, 4 + (frame ? 0 : 2), "#37464a");
  r(x - 8, y + 13 + (frame ? 2 : 0), 7, 3, "#2d3634");
  r(x + 1, y + 13 + (frame ? 0 : 2), 7, 3, "#2d3634");
  if (hero) {
    for (let i = 0; i < 5; i++) {
      r(x - 6 + i, y - 34 + i * 2, 12 - i * 2, 3, "#623f2b");
      r(x - 5 + i, y - 34 + i * 2, 10 - i * 2, 2, "#ffda42");
    }
    r(x - 6, y, 2, 7, "#f6d373");
    r(x + 4, y, 2, 7, "#f6d373");
  }
}

function campusImage(state: LifeSceneState, labelScale: number) {
  const night = state.hour >= 18;
  foliageSeason = seasonOf(state.day);
  const key = `${foliageSeason}-${night}-${labelScale}`;
  if (campusCache?.key === key) return campusCache.canvas;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const screen = ctx;
  ctx = canvas.getContext("2d")!;
  campus(night, labelScale);
  ctx = screen;
  campusCache = { key, canvas };
  return canvas;
}

function drawAir(state: LifeSceneState, time: number) {
  const season = seasonOf(state.day);
  const night = state.hour >= 18;
  if (state.hour >= 16 && !night) r(0, 0, W, H, "#fa86302e");
  for (let i = 0; i < [20, 12, 28, 54][season]; i += 1) {
    const x = (i * 137 + time / 78 + 9 * Math.sin(time / 800 + i)) % 646;
    const y = (i * 113 + time / (season === 1 ? 180 : 45) + Math.sin(time / 530 + i) * 6) % 420;
    if (season === 2) {
      r(x, y, 4, 2, "#ffc329");
      r(x + 1, y + 2, 2, 1, "#ea9522");
      r(x + 2, y + 3, 1, 2, "#a3652a");
    } else if (season === 1) {
      if (night) {
        r(x - 2, y - 2, 6, 6, "#ffea5c46");
        r(x, y, 2, 2, "#fff793");
      }
    } else {
      r(x, y, 3, 2, season === 3 ? "#ffffff" : "#ffa9b6");
      r(x + 1, y - 1, 2, 1, "#fffaf5");
    }
  }
  if (night) {
    r(0, 0, W, H, "#263b6950");
    for (const x of [81, 167, 274, 392, 500, 588]) r(x - 3, 168, 7, 6, "#f9e0a9");
  }
  if (state.weather === 2) r(0, 0, W, H, "#6e8da329");
  if (state.weather === 1 && season !== 3) {
    for (let i = 0; i < 30; i += 1) {
      const x = (i * 83 + Math.floor(time / 28) * 3) % W;
      const y = (i * 67 + Math.floor(time / 28) * 6) % H;
      line(x, y, x - 3, y + 9, "#d9edf5a0");
    }
  }
  if (night) {
    for (const x of [109, 334, 530]) {
      const glow = ctx.createRadialGradient(x, 154, 0, x, 154, 50);
      glow.addColorStop(0, "#ffd47c77");
      glow.addColorStop(1, "#ffdb7900");
      r(x - 50, 104, 100, 100, glow);
    }
  }
}

function drawGoal(place: LifePlace, time: number) {
  const [x] = pos(...place.door);
  const y = (place.y === 1 ? 104 : 330) + Math.round(Math.sin(time / 220) * 3);
  for (let i = 0; i < 9; i += 1) r(x - 11 + i, y + i * 2, 22 - i * 2, 3, "#5b2a1c");
  for (let i = 0; i < 8; i += 1) r(x - 9 + i, y + 1 + i * 2, 18 - i * 2, 2, i < 3 ? "#ff9a76" : "#f2603c");
}

export function drawLife(canvas: HTMLCanvasElement, state: LifeSceneState, actor: LifeActor, time: number, options: LifeDrawOptions = {}) {
  const context = canvas.getContext("2d");
  if (!context) return;
  ctx = context;
  ctx.imageSmoothingEnabled = false;
  const labelScale = options.labelScale ?? 1;
  if (state.scene === "campus") {
    ctx.drawImage(campusImage(state, labelScale), 0, 0);
    drawAir(state, time);
    if (options.goal) drawGoal(lifePlace(options.goal), time);
  } else if (state.scene === "shop" && shopArt.naturalWidth) {
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(shopArt, 0, 0, W, H);
    ctx.imageSmoothingEnabled = false;
    if (state.hour >= 18) r(0, 0, W, H, "#51265322");
    label(state.open ? `${state.shopLevel} 级 · 库存 ${state.stock.reduce((sum, count) => sum + count, 0)} 件` : "尚未开业", 320, 183, undefined, undefined, 12 * labelScale);
  } else {
    room(state, labelScale);
  }
  if (state.scene !== "campus") label("↓ 出口", 320, 398, undefined, undefined, 12 * labelScale);
  if (actor.target) {
    const [x, y] = pos(...actor.target);
    r(x - 9, y - 9, 18, 2, "#f7e3a5");
    r(x - 9, y + 7, 18, 2, "#f7e3a5");
    r(x - 9, y - 9, 2, 18, "#f7e3a5");
    r(x + 7, y - 9, 2, 18, "#f7e3a5");
  }
  if (options.hideHero) return;
  const [px, py] = pos(actor.x, actor.y);
  ctx.save();
  ctx.translate(Math.round(px), Math.round(py));
  ctx.scale(1.24, 1.24);
  sprite(0, 0, "#557ea6", "#493b34", actor.moving ? Math.floor(time / 120) % 2 : 0, true);
  ctx.restore();
}

// ---------- 图标 ----------

export type LifeIcon = "coin" | "energy" | "book" | "diary" | "credit" | "star" | "box" | "logo" | LifePlaceId;

const icons = new Map<LifeIcon, string>();

/** 18×18 的像素图标，第一次用到时一起画好。 */
export function lifeIcon(name: LifeIcon) {
  if (!icons.size) paintIcons();
  return icons.get(name) ?? "";
}

function paintIcons() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 18;
  const g = canvas.getContext("2d")!;
  const ink = "#3c4144", gold = "#ffc34a", cream = "#fff4c7", green = "#58b57a", blue = "#62a2df", red = "#f17763";
  const p = (x: number, y: number, w: number, h: number, fill: string) => {
    g.fillStyle = fill;
    g.fillRect(x, y, w, h);
  };
  const block = (x: number, y: number, w: number, h: number, fill: string) => {
    p(x + 1, y, w - 2, h, ink);
    p(x, y + 1, w, h - 2, ink);
    p(x + 1, y + 1, w - 2, h - 2, fill);
  };
  const shape = (rows: string[], palette: Record<string, string>) => rows.forEach((row, y) => [...row].forEach((key, x) => {
    if (palette[key]) p(x + 1, y + 1, 1, 1, palette[key]);
  }));
  const put = (...names: LifeIcon[]) => {
    for (const name of names) icons.set(name, canvas.toDataURL());
    g.clearRect(0, 0, 18, 18);
  };
  block(4, 1, 10, 16, "#ba732e");
  block(2, 3, 14, 12, gold);
  p(4, 2, 10, 13, gold);
  p(5, 2, 7, 1, cream);
  p(3, 5, 1, 7, cream);
  p(5, 13, 8, 2, "#ef9137");
  p(7, 5, 4, 7, "#bc7429");
  p(8, 5, 2, 6, "#ffe78b");
  put("coin");
  shape(["", "  ####    ####", " #rrrr#  #rrrr#", "#rwwrrr##rrrrrr#", "#rwrrrrrrrrrrrr#", "#rrrrrrrrrrrrrr#", "#rrrrrrrrrrrrrd#", " #rrrrrrrrrrrd#", "  #rrrrrrrrrd#", "   #rrrrrrrd#", "    #rrrrrd#", "     #rrrd#", "      #rd#", "       ##"], { "#": ink, r: red, w: "#ffe7ce", d: "#b84952" });
  put("energy");
  for (const [name, color] of [["book", blue], ["diary", "#bc916c"]] as const) {
    block(2, 2, 14, 15, "#ffe8c6");
    p(4, 12, 11, 3, cream);
    block(2, 1, 14, 13, color);
    p(4, 2, 1, 11, "#356186");
    p(7, 4, 6, 3, cream);
    p(7, 12, 3, 5, red);
    put(name);
  }
  shape(["", "       ##", "     ##bb##", "   ##bbbbbb##", " ##bbbbbbbbbb##", "#bbbbbbbbbbbbbb#", " ##bbbbbbbbbb###", "  ###bbbbbb## g#", "  #bb##bb##b# g#", "  #bbb####bb# g#", "  #bbbbbbbbb# gg", "   ##bbbbb##  gg", "     #####"], { "#": ink, b: "#58749b", g: gold });
  put("credit", "class");
  shape(["       ##", "       ##", "      #yy#", "      #yy#", "     #yyyy#", "#####yyyyyy#####", "#ywwyyyyyyyyyyy#", " #yyyyyyyyyyyy#", "  #yyyyyyyyyd#", "   #yyyyyyyd#", "   #yyyyyyyd#", "   #yyyyyyyd#", "  #yyyy##yyyd#", "  #yy##  ##yd#", "  ###      ###"], { "#": ink, y: gold, w: cream, d: "#dd8a33" });
  put("star");
  block(1, 5, 16, 11, "#c58b53");
  block(1, 2, 16, 6, "#e2a75e");
  p(3, 3, 12, 1, cream);
  p(8, 3, 2, 8, cream);
  p(4, 12, 5, 2, "#936044");
  put("box");
  block(1, 7, 16, 7, "#d68a63");
  block(1, 3, 3, 13, "#9f7059");
  block(14, 6, 3, 10, "#9f7059");
  p(4, 6, 4, 4, cream);
  p(8, 5, 6, 5, blue);
  p(9, 5, 5, 1, "#aeebf0");
  put("dorm");
  for (let j = 0; j < 4; j++) {
    const x = 1 + j * 4, y = [3, 1, 5, 2][j];
    p(x, y, 4, 16 - y, ink);
    p(x + 1, y + 1, 2, 14 - y, [red, gold, green, blue][j]);
    p(x + 1, y + 3, 2, 1, cream);
  }
  put("library");
  for (let i = 0; i < 3; i++) {
    p(5 + i * 3, 2, 1, 4, "#916541");
    p(6 + i * 3, 1, 1, 2, "#916541");
  }
  block(1, 7, 16, 4, cream);
  block(3, 9, 12, 5, red);
  p(4, 9, 10, 2, red);
  p(5, 14, 8, 2, ink);
  p(5, 10, 3, 1, cream);
  put("canteen");
  block(6, 9, 6, 8, "#91b4b7");
  block(4, 1, 10, 11, gold);
  block(3, 3, 12, 7, gold);
  p(5, 2, 8, 9, gold);
  p(6, 3, 2, 4, cream);
  p(7, 12, 4, 1, ink);
  put("startup");
  block(1, 4, 16, 13, green);
  block(5, 1, 8, 5, green);
  p(6, 3, 6, 3, green);
  p(8, 6, 2, 8, cream);
  p(5, 9, 8, 2, cream);
  put("shop");
  block(1, 1, 16, 16, green);
  p(2, 2, 14, 2, "#95d783");
  p(3, 14, 12, 2, "#308367");
  p(7, 4, 4, 10, cream);
  p(4, 7, 10, 4, cream);
  put("logo");
}
