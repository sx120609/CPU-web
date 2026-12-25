/** 服务页与搜索都只展示药学卷王的公众号二维码，独立于站内通知服务号。 */
export const PHARMACY_WECHAT_OPEN = "pharmacy-wechat";
export const PHARMACY_WECHAT = {
  name: "药学卷王",
  summary: "微信公众号",
  icon: "forum",
  tone: "#07875a",
  url: "/services?open=" + PHARMACY_WECHAT_OPEN,
  wechatQr: "/pharmacy-wechat.png",
} as const;

export function matchesPharmacyWechat(query: string) {
  const terms = query.trim().split(/\s+/u);
  const text = PHARMACY_WECHAT.name + PHARMACY_WECHAT.summary + "二维码";
  return terms.some(term => term.length >= 2) && terms.every(term => text.includes(term));
}
