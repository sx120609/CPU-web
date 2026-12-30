export function isPublicCdnAsset(relativePath: string) {
  const normalized = relativePath.replace(/\\/gu, "/").replace(/^\/+|\/+$/gu, "");
  if (!normalized || normalized.startsWith("assets/") || normalized.startsWith(".vite/")) return false;
  if (normalized.startsWith("splash/")) return /^splash\/ios-launch-v6-\d+x\d+\.png$/u.test(normalized);
  // 药大人生的脚本、图片、音乐和卷页，文件名就是内容哈希。
  if (/^games\/cpu-life\/(?:assets|js|papers)\/[0-9a-f]{16}\.(?:css|jpg|js|mp3|png|webp)$/u.test(normalized)) return true;
  if (/^(?:brand|downloads)\//u.test(normalized)) return /\.(?:avif|gif|jpe?g|png|svg|webp)$/iu.test(normalized);
  return /^(?:apple-touch-icon-v\d+|icon-(?:192|512)-v\d+|icon-huawei-standard-\d+|image-placeholder|wechat-service-qrcode)\.(?:png|svg)$/iu.test(normalized);
}
