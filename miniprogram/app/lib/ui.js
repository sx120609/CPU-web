const api = require('./api')
const { agendaChinaClock, agendaWeekday } = require('./shared')
const week = ['一','二','三','四','五','六','日']
// A split-view drag can briefly report a missing dimension or a zero-size
// window. Keep the last usable viewport until the next real resize arrives.
function windowLayout(size, previous = {}) {
  const current = size || (wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()) || {}
  const extent = (value, prior, fallback) => Number.isFinite(value) && value > 0 ? value : prior || fallback
  const w = extent(current.windowWidth, previous.w, 375)
  const h = extent(current.windowHeight, previous.h, 640)
  const wide = w >= 700, split = w >= 960 && w > h
  return {w,h,wide,split,layout:split?'pad landscape':wide?'pad portrait':'phone'}
}
function dayText(date) {
  const parts = date.split('-')
  return Number(parts[1])+'月'+Number(parts[2])+'日  周'+week[agendaWeekday(date)-1]
}
const today = () => agendaChinaClock(Date.now()).date
const toast = title => wx.showToast({title:String(title || '操作失败'),icon:'none',duration:2300})
const go = (id,params={}) => {
  const url = '/pages/'+id+'/index'
  const query = Object.keys(params).map(k=>encodeURIComponent(k)+'='+encodeURIComponent(params[k])).join('&')
  if (['home','academic','schedule','services','me'].includes(id)) wx.switchTab({url})
  else wx.navigateTo({url:url+(query?'?'+query:''), fail:()=>toast('页面层级过多，请先返回')})
}
const copy = value => wx.setClipboardData({data:String(value), fail:()=>toast('复制失败，请长按文字复制')})
const dataset = e => e.currentTarget.dataset
function plain(s) {
  return String(s || '').replace(/<br\s*\/?>|<\/p>/gi,'\n').replace(/<[^>]+>/g,'')
    .replace(/!\[.*?\]\([^)]+\)/g,'[图片]').replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g,'$1 $2')
    .replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/\n{3,}/g,'\n\n').trim()
}
function shortTime(time) {
  const t = Date.parse(time)
  if (!Number.isFinite(t)) return ''
  const d = new Date(t+28800000).toISOString()
  return (d.slice(0,10) === today() ? '今天' : d.slice(5,10))+' '+d.slice(11,16)
}
function page(def) {
  const {data={},load,show,hide,resize,refresh,unload,clear,academicPage,...methods} = def
  const fresh = () => JSON.parse(JSON.stringify(data))
  Page({
    data: {layout:'phone',wide:false,split:false,loading:false,error:'',user:null,school:false,...fresh()},
    onLoad(q) {
      this.active = true
      this.serial = 0
      this.query = q || {}
      this.setData({...windowLayout(),user:api.profile(),school:api.academic()})
      this.off = api.watch(reason=>{
        if (reason==='schoolExpired' && !academicPage) {
          this.setData({school:false})
          return
        }
        this.serial++
        this.setData({...fresh(),user:api.profile(),school:api.academic(),error:reason==='schoolExpired'?'学校登录已过期，请重新登录':'',loading:false})
        if (clear) clear.call(this, reason)
      })
      if (load) load.call(this, {...this.query})
    },
    onResize(e = {}) {
      const next = windowLayout(e.size || e, this.data)
      if (next.w === this.data.w && next.h === this.data.h) return
      this.setData(next)
      if (resize) resize.call(this)
    },
    onShow() {
      this.active = true
      this.setData({...windowLayout(null,this.data),user:api.profile(),school:api.academic()})
      if (show) return show.call(this)
    },
    onHide() { this.active=false; if (hide) hide.call(this) },
    onUnload() { this.active=false; this.serial++; this.off(); if(unload) unload.call(this) },
    onPullDownRefresh() {
      Promise.resolve().then(()=>this.reload()).catch(err=>toast(err.message)).finally(()=>wx.stopPullDownRefresh())
    },
    reload() { const fn = refresh || show; if (fn) return fn.call(this,true) },
    async run(fn) {
      const id = ++this.serial
      this.setData({loading:true,error:''})
      try {
        const patch = await fn(()=>this.serial === id)
        if (this.serial === id && patch) this.setData(patch)
      } catch (e) {
        if (this.serial === id) this.setData({error:e.message || '加载失败',school:api.academic()})
      } finally {
        if (this.serial === id) this.setData({loading:false})
      }
    },
    open(e) {
      const {page,kind,id,date} = dataset(e)
      const params={}
      if(kind) params.kind=kind
      if(id) params.id=id
      if(date) params.date=date
      go(page,params)
    },
    signIn(){go('login')},
    copy(e){copy(dataset(e).value)},
    noop(){},
    ...methods
  })
}
module.exports = {page,week,dayText,windowLayout,toast,today,go,dataset,copy,plain,shortTime}
