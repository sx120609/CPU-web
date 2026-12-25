// Only first-party requests. Never pass the campus token to another origin or a share link.
const ORIGIN = 'https://miniapp.cputime.cn'
// Public links are copied for the user. Only ORIGIN is used for network requests.
const WEBSITE = 'https://cputime.cn'
const STORE = 'cputime.wx.v1'
const CACHE = 'cputime.wx.term'
let current = null
let generation = 0
const listeners = new Set()
function get(key) { try { return wx.getStorageSync(key) } catch (_) { return null } }
function remove(key) { try { wx.removeStorageSync(key) } catch (_) {} }
function set(key, value) {
  try { wx.setStorageSync(key, value); return true } catch (_) { return false }
}
function userInfo(u) {
  return { id: u.id, nickname: String(u.nickname || ''), college: u.college || '',
    studentSso: !!u.studentSso, schoolId: u.schoolId || 'cpu', forumEnabled: !!u.forumEnabled }
}
function init() {
  current = null
  const saved = get(STORE)
  if (saved && saved.remember && saved.token && saved.user && saved.user.id && saved.user.schoolId === 'cpu' && saved.authorized) current = saved
  else { remove(STORE); remove(CACHE) }
}
function switchSession(next) {
  generation++
  current = next
  if(typeof getApp==='function') { const app=getApp(); if(app) delete app.sharedSchedule }
  remove(STORE)
  remove(CACHE)
  if (next && next.remember && !set(STORE, next)) {
    next.remember = false
    wx.showToast({title:'空间不足，仅本次登录',icon:'none'})
  }
  listeners.forEach(fn => fn(next ? 'login':'logout'))
}
function login(result, remember) {
  const token = result.siteToken || result.token
  const u = result.user
  if (!token || !u || !u.id || (u.schoolId && u.schoolId !== 'cpu')) throw Error('未取得药大拾间登录凭据')
  switchSession({token, jwxt: result.jwxtToken || '', user:userInfo(u), remember: !!remember, authorized:true})
}
function profile() { return current ? current.user : null }
function academic() { return !!(current && current.jwxt) }
function updateProfile(user) {
  if (!current || current.user.id !== user.id) return
  current.user = userInfo(user)
  if (current.remember) set(STORE,current)
}
function fail(message, status, code) {
  return Object.assign(new Error(message), {status, code})
}
function expireAcademic() {
  if (!academic()) return
  current.jwxt = ''
  remove(CACHE)
  if (current.remember && !set(STORE, current)) remove(STORE)
  listeners.forEach(fn => fn('schoolExpired'))
}
function discardDocument(path) {
  if(!path) return
  try {wx.getFileSystemManager().unlinkSync(path)} catch (_) {}
}
function transcript(variant) {
  if(!academic()) return Promise.reject(fail('请先通过学校认证',401,4011))
  if(!['ecert-zh','ecert-en','jwxt'].includes(variant)) return Promise.reject(Error('请选择成绩单版本'))
  const revision=generation
  return new Promise((resolve,reject)=>{
    wx.downloadFile({
      url:ORIGIN+'/api/jwxt/transcript.pdf?variant='+variant,timeout:90000,
      header:{'X-CPU-School':'cpu','X-CPU-Client':'wechat-miniprogram',Authorization:'Bearer '+current.token,'X-Jwxt-Token':current.jwxt},
      success(r) {
        const path=r.tempFilePath
        const stop=message=>{discardDocument(path);reject(Error(message))}
        if (revision!==generation || !academic())return stop('登录状态已变化')
        if (r.statusCode===401) {expireAcademic();return stop('请重新通过学校认证')}
        if (r.statusCode!==200 || !path)return stop('成绩单暂不可用，请稍后重试')
        try{
          const prefix=wx.getFileSystemManager().readFileSync(path,'ascii',0,5)
          if (prefix.slice(0,5)!=='%PDF-') return stop('学校未返回有效的 PDF 文件')
        }catch(_){return stop('无法读取成绩单，请升级微信后重试')}
        resolve(path)
      },
      fail(e){reject(Error(/domain/i.test(e.errMsg)?'请配置 miniapp.cputime.cn 下载域名':'未能获取成绩单，请稍后重试'))}
    })
  })
}
function request(path, method = 'GET', data = {}, options = {}) {
  if (!/^\/[a-z0-9][a-z0-9_/-]*$/i.test(path)) return Promise.reject(Error('请求地址不正确'))
  const session = options.guest ? null : current
  const revision = generation
  const header = {'X-CPU-School':'cpu', 'X-CPU-Client':'wechat-miniprogram', 'Accept':'application/json'}
  if (method !== 'GET') header['content-type'] = 'application/json'
  if (session) {
    header.Authorization = 'Bearer '+session.token
    if (session.jwxt && (path.startsWith('/jwxt/') || path === '/auth/logout')) header['X-Jwxt-Token'] = session.jwxt
  }
  return new Promise((resolve, reject) => {
    wx.request({
      url: ORIGIN + '/api' + path, method, header, data, timeout: options.timeout || 30000,
      success({statusCode, data: res}) {
        if (revision !== generation) return reject(fail('登录状态已变化',0,'CHANGED'))
        if (statusCode >= 200 && statusCode < 300 && res && res.code === 0) {
          if (header['X-Jwxt-Token'] && (!current || header['X-Jwxt-Token'] !== current.jwxt)) return reject(fail('学校授权已过期',401,4011))
          return resolve(res.data)
        }
        if (session && res) {
          if ((statusCode === 401 || statusCode === 409) && res.code === 4011 && header['X-Jwxt-Token'] && current.jwxt) {
            expireAcademic()
          } else if (statusCode === 401 && res.code === 4001) switchSession(null)
        }
        reject(fail(res && typeof res.message === 'string' && res.message ||
          (statusCode === 429 ? '操作太频繁，请稍后再试' : '服务暂不可用，请稍后再试'),statusCode,res && res.code))
      },
      fail(error) {
        if (revision !== generation) return reject(fail('登录状态已变化',0,'CHANGED'))
        reject(fail(/timeout/i.test(error.errMsg) ? '请求超时，请稍后重试' :
          /domain/i.test(error.errMsg) ? '请在微信公众平台配置 miniapp.cputime.cn 请求域名' : '网络连接失败，请检查网络后重试',0,'NETWORK'))
      }
    })
  })
}
const read = (path, data, opts) => request(path,'GET',data,opts)
const post = (path, data, opts) => request(path,'POST',data,opts)
function logout() {
  if (current) post('/auth/logout', {}, {timeout:12000}).catch(()=>{})
  switchSession(null)
}
function cached() {
  const entry = get(CACHE)
  if (entry && entry.term && academic() && current.remember && get('cpu.offline')===true && entry.owner === current.user.id && entry.stamp > Date.now() - 7*86400000 && entry.stamp <= Date.now()) return entry
  remove(CACHE)
  return null
}
function saveCache(term) {
  if (academic() && current.remember && get('cpu.offline') === true) set(CACHE, {owner:current.user.id,stamp:Date.now(),term})
}
module.exports = {ORIGIN, WEBSITE, transcript, discardDocument, init, login, logout, profile, updateProfile, academic, read, post, request, cached, saveCache,
  clearCache:()=>remove(CACHE), revision:()=>generation, watch(fn) {listeners.add(fn); return ()=>listeners.delete(fn)}, get, set}
