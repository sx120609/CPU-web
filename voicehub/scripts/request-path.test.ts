import assert from 'node:assert/strict'
import test from 'node:test'
import { createApp, createError, defineEventHandler, getHeader, getMethod, sendError, toWebHandler } from 'h3'
import disabledUsers from '../server/api/admin/users/index.get'
import { getVoiceHubRoutePath } from '../server/utils/request-path'

// Exercise h3 in memory, with no site session, database, or external requests.
process.env.DATABASE_URL = 'postgres://test:test@127.0.0.1:1/unused'
process.env.REDIS_ENABLED = 'false'
delete process.env.REDIS_URL
Object.assign(globalThis, {
  createError, defineEventHandler, getHeader, getMethod, sendError,
  useRuntimeConfig: () => ({ app: { baseURL: '/voicehub/' } })
})
const { default: auth } = await import('../server/middleware/auth')
const { default: apiAuth } = await import('../server/middleware/api-auth')
const { ApiLogService } = await import('../server/services/apiLogService')

test('h3 解析后的同一路径执行相同鉴权，兼容代理保留或去除应用前缀', async t => {
  t.mock.method(console, 'log', () => {})
  const log = t.mock.method(ApiLogService, 'logAccess', async () => {})
  const app = createApp()
  app.use(apiAuth)
  app.use(auth)
  app.use(defineEventHandler(() => 'public'))
  const handle = toWebHandler(app)
  for (const prefix of ['', '/voicehub']) {
    for (const api of ['api', 'a%70i']) {
      for (const [route, expected] of [
        ['admin/users', 410], ['admin/stats', 401], ['open/songs', 401],
        ['open/schedules', 401], ['songs/public', 200]
      ] as const) {
        const path = `${prefix}/${api}/${route}/?q=ignored`
        const response = await handle(new Request('http://test.invalid' + path))
        assert.equal(response.status, expected, path)
      }
    }
  }
  assert.equal(log.mock.callCount(), 8)
})

test('移除查询串和单个尾斜杠，不重复解码或误删相似前缀', () => {
  assert.equal(getVoiceHubRoutePath({ path: '/api/x%20y/?a=1' }, '/'), '/api/x%20y')
  assert.equal(getVoiceHubRoutePath({ path: '/voicehub-other/api/x' }, 'voicehub/'), '/voicehub-other/api/x')
  assert.equal(getVoiceHubRoutePath({ path: '/voicehub/' }, '/voicehub/'), '/')
})

test('停用的用户列表入口不依赖中间件阻止读取', async () => {
  const app = createApp()
  app.use(disabledUsers)
  const response = await toWebHandler(app)(new Request('http://test.invalid/'))
  assert.equal(response.status, 410)
})
