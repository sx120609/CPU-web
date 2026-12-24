import { createError, defineEventHandler } from 'h3'

// 本站统一管理账号。即使中间件未执行，旧入口也不能读取用户表。
export default defineEventHandler(() => {
  throw createError({
    statusCode: 410,
    message: '用户资料与账号权限请在药大拾间管理'
  })
})
