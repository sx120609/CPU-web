import type { H3Event } from 'h3'

// 与 h3 路由匹配使用同一条已解码路径。原始 URL 可能仍含转义字符，
// 也不能二次解码或用 URL 重新解析已解码的路径。
export function getVoiceHubRoutePath(event: Pick<H3Event, 'path'>, baseURL: string): string {
  const pathname = event.path.split('?', 1)[0].replace(/\/$/, '') || '/'
  // 兼容由反向代理保留或移除应用前缀的两种部署方式。
  const prefix = ('/' + baseURL).replace(/\/{2,}/g, '/').replace(/\/$/, '')
  if (!prefix) return pathname
  if (pathname === prefix) return '/'
  return pathname.startsWith(prefix + '/') ? pathname.slice(prefix.length) : pathname
}
