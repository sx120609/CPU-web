/** 各端共用指定文章地址，之前分享的公众号二维码直达地址仍然有效。 */
export const PHARMACY_WECHAT_OPEN = "pharmacy-wechat";
export const PHARMACY_WECHAT_QR_URL = "/services?open=" + PHARMACY_WECHAT_OPEN;
export const PHARMACY_WECHAT = {
  name: "药学卷王",
  summary: "微信公众号",
  icon: "forum",
  tone: "#07875a",
  url: "https://mp.weixin.qq.com/s/7gzDV-QRvUuQZtyLluEoCg",
  wechatQr: "/pharmacy-wechat.png",
} as const;

export function matchesPharmacyWechat(query: string) {
  const terms = query.trim().split(/\s+|(?=微信|公众号|二维码|文章)/u);
  const text = PHARMACY_WECHAT.name + PHARMACY_WECHAT.summary + "二维码";
  return terms.some(term => term.length >= 2 && text.includes(term))
    && terms.every(term => term === "文章" || text.includes(term));
}
