/** 药学卷王的公开文章和公众号二维码。网页与微信工程共用，独立于站内通知服务号。 */
export const PHARMACY_WECHAT = {
  name: "药学卷王",
  summary: "微信公众号",
  icon: "forum",
  tone: "#07875a",
  url: "https://mp.weixin.qq.com/s/5uwNUAPD61QZoXxDSOaOkw",
  wechatQr: "/pharmacy-wechat.png",
} as const;

export function matchesPharmacyWechat(query: string) {
  const terms = query.trim().split(/\s+/u);
  const text = PHARMACY_WECHAT.name + PHARMACY_WECHAT.summary;
  return terms.some(term => term.length >= 2) && terms.every(term => text.includes(term));
}
