const api = require('./api')
const shared = require('./shared')
let memory
let flight
function reset() { memory = null; flight = null }
api.watch(reset)
async function pull(revision) {
  const map = new Map()
  let cursor = ''
  const seen = new Set()
  for (;;) {
    const page = await api.read('/next-sync', cursor ? {collection:'agenda',cursor} : {collection:'agenda'})
    if (revision !== api.revision()) throw Error('登录状态已变化')
    for (const row of page.records) {
      if (row.collection !== 'agenda') continue
      const item = shared.normalizeAgendaItem(row.data)
      if (row.deleted) map.delete(row.id)
      else if (item && item.id === row.id) map.set(row.id,{...item,updatedAt:row.updatedAt})
    }
    if (!page.more) break
    if (!page.cursor || seen.has(page.cursor)) throw Error('日程同步未完成，请稍后刷新')
    cursor = page.cursor
    seen.add(cursor)
  }
  return Array.from(map.values())
}
async function list(force) {
  if (!api.profile()) return []
  if (!force && memory && Date.now()-memory.time < 60000) return memory.items
  if (flight) return flight
  const rev = api.revision()
  const req = pull(rev)
  flight = req
  try {
    const items = await req
    if (rev !== api.revision()) throw Error('登录状态已变化')
    // A successful write invalidates every read that began before it.
    if (flight !== req) return list()
    memory = {time:Date.now(),items}
    return items
  } finally { if (flight === req) flight = null }
}
async function save(value, deleted = false) {
  const now = Date.now()
  const updatedAt = Math.max(now,(Number(value.updatedAt) || 0)+1)
  const item = shared.normalizeAgendaItem({...value,updatedAt,createdAt:value.createdAt || now})
  if (!item) throw Error('请输入日程标题')
  const record = {collection:'agenda',id:item.id,updatedAt,deleted}
  if (!deleted) record.data = item
  const result = await api.post('/next-sync',{records:[record]})
  reset()
  if (result.newer.length) throw Error('其他设备有更新的日程，请刷新后重试')
  if (result.rejected.length || !result.applied.some(a=>a.id===item.id)) throw Error('未能保存日程，请检查时间或重新登录')
}
module.exports = {list,save,reset}
