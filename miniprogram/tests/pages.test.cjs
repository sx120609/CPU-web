const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {runtime,result,login,tap,appDir}=require('./runtime.cjs')
const ui=require('../app/lib/ui'),tt=require('../app/lib/timetable'),s=require('../app/lib/shared')
const example=()=>require('../app/lib/example')(ui.today())
const cfg=require('../app/app.json'),project=require('../project.config.json')
const local=k=>path.join(appDir,k)
test('AppID, HTTPS, phone portrait, tablet resizing, all page methods, links and icons',()=>{
  assert.equal(project.appid,'wx5e05f0b78a401bc9')
  assert.equal(project.setting.urlCheck,true)
  assert.equal(project.setting.ignoreUploadUnusedFiles,false)
  assert.equal(cfg.window.pageOrientation,'portrait')
  assert.equal(cfg.resizable,true)
  assert.equal(cfg.darkmode,true)
  assert.equal(cfg.pages.length,new Set(cfg.pages).size)
  assert.equal(cfg.tabBar.list.length,5)
  for(const tab of cfg.tabBar.list){
    assert.ok(cfg.pages.includes(tab.pagePath))
    for(const icon of [tab.iconPath,tab.selectedIconPath])assert.ok(fs.statSync(local(icon)).size>0)
  }
  for(const items of Object.values(require('../app/lib/catalog')).filter(Array.isArray)){
    for(const item of items) {
      assert.ok(cfg.pages.includes('pages/'+item.page+'/index'))
      assert.ok(fs.existsSync(local('assets/'+item.icon+'.png')))
    }
  }
  const e=runtime()
  for(const route of cfg.pages){
    for(const ext of ['.js','.wxml','.json','.wxss'])assert.ok(fs.existsSync(local(route+ext)))
    const p=e.mount(route.split('/')[1])
    try{
      const markup=fs.readFileSync(local(route+'.wxml'),'utf8')+fs.readFileSync(local('templates/base.wxml'),'utf8')
      for(const [,handler] of markup.matchAll(/\b(?:catch|bind):?[a-z]+="(\w+)"/g))assert.equal(typeof p[handler],'function',route+' missing '+handler)
      for(const [,icon] of markup.matchAll(/src="(\/assets\/[a-z0-9-]+\.png)"/g))assert.ok(fs.existsSync(local(icon)),icon)
      for(const [,page] of markup.matchAll(/data-page="([a-z]+)"/g))assert.ok(cfg.pages.includes('pages/'+page+'/index'),page)
      for(const [w,h,tag] of [[320,620,'phone'],[390,720,'phone'],[680,900,'phone'],[744,1030,'pad portrait'],[820,1050,'pad portrait'],[1024,650,'pad landscape'],[1366,880,'pad landscape']]){
        p.onResize({size:e.size(w,h)})
        assert.equal(p.data.layout,tag,route)
      }
    }finally{p.onUnload()}
  }
})
test('Guest preview is offline, rotation keeps the chosen day, scrolling and leaving work',async()=>{
  const e=runtime(),p=e.mount('schedule')
  try{
    await p.onShow()
    assert.ok(p.data.guest)
    p.preview()
    assert.equal(p.data.week,8)
    assert.equal(p.data.total,14)
    assert.ok(p.data.readOnly)
    p.inspect(tap({day:1,index:0}))
    assert.equal(p.data.detail.list[0].name,'有机化学')
    p.close()
    const chosen=p.data.selectedDate
    p.onResize({size:e.size(1180,690)})
    assert.equal(p.data.split,true)
    assert.equal(p.data.selectedDate,chosen)
    p.chooseDay(tap({day:3}))
    assert.equal(p.data.view,'week')
    p.onResize({size:e.size(820,1060)})
    assert.equal(p.data.focus,3)
    p.chooseDay(tap({day:1}))
    assert.equal(p.data.view,'day')
    p.step(-1)
    assert.equal(p.data.week,7)
    assert.equal(p.data.focus,7)
    p.step(1)
    assert.equal(p.data.week,8)
    p.switchView(tap({view:'week'}))
    p.touch({touches:[{clientX:160,clientY:100}]})
    p.swipe({changedTouches:[{clientX:40,clientY:105}]})
    assert.equal(p.data.total,13)
    p.today()
    assert.equal(p.data.selectedDate,ui.today())
    p.switchView(tap({view:'month'}))
    assert.ok(p.data.month.some(x=>x.date===ui.today()))
    await p.reload()
    await p.leave()
    assert.equal(p.data.guest,true)
    assert.equal(p.data.days.length,0)
    assert.equal(e.requests.length,0)
    assert.equal(e.store.size,0)
  }finally{p.onUnload()}
})
test('Refresh from the schedule action sheet fetches the owner’s timetable and edits, agenda and exams',async()=>{
  const e=runtime(),raw=example()
  e.api.login(login(),true)
  e.api.set('cpu.offline',true)
  e.respond(o=>{
    if(o.url.endsWith('/schedule'))return result(o,raw)
    if(o.url.endsWith('/schedule-edits'))return result(o,{edits:{}})
    if(o.url.endsWith('/next-sync'))return result(o,{records:raw.agenda.map(i=>({collection:'agenda',id:i.id,data:i})),more:false})
    if(o.url.endsWith('/exams'))return result(o,{parsed:{list:raw.exams}})
    throw Error('Unexpected API')
  })
  const p=e.mount('schedule')
  try{
    await p.onShow()
    assert.equal(p.data.error,'')
    assert.equal(p.data.extras.length,2)
    const saved=e.api.cached().term
    assert.ok(!saved.exams && !saved.agenda)
    let refresh
    e.wx.showActionSheet=o=>{refresh=o.success({tapIndex:4})}
    p.more()
    await refresh
    assert.equal(e.requests.filter(r=>r.url.endsWith('/schedule')&&r.data.refresh==='1').length,1)
    assert.equal(p.data.loading,false)
    assert.ok(!JSON.stringify(p.onShareAppMessage()).includes('示例学期'))
    e.api.login(login(2),true)
    assert.equal(p.data.ready,false)
    assert.deepEqual(p.data.selected,[])
    assert.equal(p.term,null)
  }finally{p.onUnload()}
})
test('Share card carries an explicitly selected published code and opens an isolated read-only schedule',async()=>{
  const e=runtime(),raw=example(),term=tt.prepare(raw)
  const code='ABCD2345'
  const shareDoc={...s.buildSharePublishBody({semester:term.semester,schedule:raw.parsed,calendar:term.cal}),owner:'示例用户',code}
  e.respond(o=>result(o,shareDoc))
  const p=e.mount('share',{code:'abcd-2345'})
  try{
    assert.equal(p.data.code,code)
    const click={from:'button',target:{dataset:{code}}}
    assert.equal(p.onShareAppMessage(click).path,'/pages/share/index')
    p.setData({list:[{code}]})
    assert.equal(p.onShareAppMessage(click).path,'/pages/share/index?code='+code)
    assert.equal(p.onShareAppMessage({from:'menu'}).path,'/pages/share/index')
    assert.equal(p.onShareAppMessage({from:'button',target:{dataset:{code:'ABCD2222'}}}).path,'/pages/share/index')
    await p.read()
    assert.equal(e.getNext(),'/pages/schedule/index')
    const table=e.mount('schedule')
    try{
      await table.onShow()
      assert.ok(table.data.readOnly)
      assert.equal(table.data.total,14)
      assert.equal(table.data.extras.length,0)
      assert.equal(e.app.sharedSchedule,undefined)
      assert.ok(!JSON.stringify(table.onShareAppMessage()).includes(code))
      await table.leave()
      assert.ok(table.data.guest)
    }finally{table.onUnload()}
  }finally{p.onUnload()}
})
test('Publishing excludes notes, agenda, grades and exam metadata, with a confirmation before sending',async()=>{
  const e=runtime(),raw=example()
  raw.parsed.cells[0].courses[0].slotNote='private-tag'
  raw.agenda[0].title='private-tag'
  raw.exams[0].courseName='private-tag'
  e.api.login(login(),false)
  const p=e.mount('share')
  try{
    let dialog,published
    e.wx.showModal=opts=>{dialog=opts}
    e.respond(o=>{
      if(o.url.endsWith('/schedule'))return result(o,raw)
      if(o.url.endsWith('/schedule-edits'))return result(o,{edits:{}})
      if(o.url.endsWith('/mine'))return result(o,{shares:[]})
      if(o.url.endsWith('/schedule-shares')){published=o.data;return result(o,{code:'ABCD2345'})}
      throw Error('Unknown request')
    })
    p.publish()
    assert.equal(e.requests.length,0)
    await dialog.success({confirm:true})
    assert.ok(published)
    assert.deepEqual(Object.keys(published).sort(),['calendar','schedule','semester'])
    assert.ok(!JSON.stringify(published).includes('private-tag'))
    assert.equal(dialog.title,'分享码 ABCD2345')
  }finally{p.onUnload()}
})
test('External pictures and traversal are dropped, anonymous posts do not reveal the actual author',()=>{
  const forum=require('../app/lib/forum')
  const v=forum.body({id:1,isAnonymous:true,author:{nickname:'保密'},content:'![x](https://other.example/uploads/a.jpg) ![y](https://cputime.cn/uploads/b.jpg) ![z](/uploads/%2e%2e/c.jpg)'})
  assert.deepEqual(v.pictures,['https://miniapp.cputime.cn/uploads/b.jpg'])
  assert.equal(v.author,'匿名同学')
})

test('Validated semester anchors change only the active view and are removed on account changes',async()=>{
  const e=runtime(),raw=example()
  e.api.login(login(),true)
  const p=e.mount('schedule')
  try{
    raw.parsed.currentSemester='2026-2027学年第一学期'
    raw.calendar=null
    raw.graduate=true
    p.accept(raw,8,1)
    assert.equal(p.data.calibration,'estimate')
    const initial=p.data.selectedDate
    p.calibrate(tap({},'2026-09-08'))
    assert.match(e.notices.at(-1),/周一/)
    assert.equal(p.data.selectedDate,initial)
    p.calibrate(tap({},'2026-09-07'))
    assert.equal(p.data.selectedDate,'2026-10-26')
    assert.equal(p.data.calibration,'manual')
    assert.equal(p.data.week,8)
    p.resetDates()
    assert.equal(p.data.selectedDate,initial)
    p.calibrate(tap({},'2026-09-07'))
    e.api.login(login(2),false)
    assert.equal(p.customStart.size,0)
    assert.equal(p.snapshot,null)
    assert.equal(e.requests.length,0)
  }finally{p.onUnload()}
})
test('Normal phone and iPad viewports show the twelfth period and retain details on rotation',()=>{
  const e=runtime(),p=e.mount('schedule')
  try{
    p.preview()
    p.inspect(tap({day:1,index:0}))
    for(const [w,h,overhead] of [[390,725,224],[744,1007,250],[820,1054,250],[1024,642,213],[1180,694,213],[1366,898,213]]){
      p.onResize({size:e.size(w,h)})
      assert.equal(p.data.days.length,7)
      assert.equal(p.data.slots.length,12)
      assert.equal(p.data.detail.list[0].name,'有机化学')
      assert.ok(p.data.rowHeight*12+overhead<=h,w+'px')
    }
  }finally{p.onUnload()}
})
