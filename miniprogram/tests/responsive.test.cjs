const {test}=require('node:test')
const assert=require('node:assert/strict')
const {runtime,tap}=require('./runtime.cjs')
const {weekHeight,calendarLimit}=require('../app/lib/schedule-layout')
const {windowLayout}=require('../app/lib/ui')

function observeWeek(e){
  const calls=[]
  e.wx.createSelectorQuery=()=>({
    select(selector){
      assert.equal(selector,'.weekBody')
      return {boundingClientRect(){}}
    },
    selectViewport(){return {scrollOffset(){}}},
    exec(done){calls.push((top,scrollTop=0)=>done([{top},{scrollTop}]))}
  })
  return calls
}

test('A partial split-window resize keeps valid axes and ignores repeat events',()=>{
  const e=runtime(),p=e.mount('schedule')
  try{
    p.preview()
    const initial=p.data.selectedDate
    const set=p.setData
    let writes=0
    p.setData=function(...args){writes++;return set.apply(this,args)}
    p.onResize({size:{windowWidth:0,windowHeight:NaN}})
    p.onResize({size:e.size(390,712)})
    assert.equal(writes,0)
    p.onResize({windowWidth:540})
    assert.deepEqual([p.data.w,p.data.h,p.data.layout],[540,712,'phone'])
    p.onResize({size:e.size(1024,642)})
    assert.ok(p.data.split)
    p.onResize({size:{windowHeight:1240}})
    assert.equal(p.data.layout,'pad portrait')
    assert.equal(p.data.selectedDate,initial)
    assert.equal(p.data.week,8)
    assert.equal(e.requests.length,0)
  }finally{p.onUnload()}
})
test('Fit uses the measured page position, keeps the time indicator aligned, and caches stable geometry',()=>{
  const e=runtime(),calls=observeWeek(e),p=e.mount('schedule')
  try{
    p.preview()
    assert.equal(calls.length,1)
    p.currentLine=4.5
    calls[0](82,68)
    assert.equal(p.data.rowHeight,46)
    assert.equal(p.data.nowTop,207)
    p.paint()
    assert.equal(p.data.rowHeight,46)
    assert.equal(calls.length,1)
    p.setData({warn:'教务数据正在同步'})
    p.fitWeek()
    assert.equal(calls.length,2)
    calls[1](240)
    assert.equal(p.data.rowHeight,39)
    p.onResize({size:e.size(1180,694)})
    calls[2](180)
    assert.equal(p.data.rowHeight,42)
  }finally{p.onUnload()}
})
test('Late measurements after rotation, switching views, hiding or leaving are ignored',()=>{
  const e=runtime(),calls=observeWeek(e),p=e.mount('schedule')
  try{
    p.preview()
    p.inspect(tap({day:1,index:0}))
    p.onResize({size:e.size(1180,694)})
    p.onResize({size:e.size(820,1054)})
    const newest=calls.at(-1)
    newest(210)
    const settled=p.data.rowHeight
    calls[1](520);calls[0](80)
    assert.equal(p.data.rowHeight,settled)
    assert.equal(p.data.detail.list[0].name,'有机化学')
    p.onResize({size:e.size(744,1007)})
    const previous=calls.at(-1)
    p.switchView(tap({view:'day'}))
    const dayHeight=p.data.rowHeight
    previous(500)
    assert.equal(p.data.rowHeight,dayHeight)
    p.switchView(tap({view:'week'}))
    p.onHide()
    const lastHeight=p.data.rowHeight
    calls.at(-1)(640)
    assert.equal(p.data.rowHeight,lastHeight)
    p.onShow()
    p.leave()
    calls.at(-1)(220)
    assert.ok(p.data.guest)
    assert.ok(!p.weekFit)
  }finally{p.onUnload()}
})
test('The timetable uses readable row minima, and accommodates short landscape iPads',()=>{
  for(const [w,h,top] of [[390,725,225],[744,1007,248],[820,1054,248],[1024,642,205],[1133,618,205],[1180,694,205],[1366,898,205]]){
    const screen=windowLayout({windowWidth:w,windowHeight:h})
    const size=weekHeight(screen,12,2,top)
    assert.ok(size*12+top+10<=h,w+'px')
    assert.ok(size>=33)
    assert.ok(weekHeight(screen,2,0,top)<=96)
    if (screen.wide && !screen.split) assert.ok(size*12+top+110<=h,'including two notes '+w)
  }
  assert.equal(weekHeight({wide:false,h:449},12,0,220),39)
  assert.equal(weekHeight({wide:true,h:450},12,0,190),33)
})
test('A compact month grid changes its visible labels without dropping events or the selected day',()=>{
  const e=runtime(),p=e.mount('schedule')
  try{
    p.preview()
    p.onResize({size:e.size(1024,596)})
    p.switchView(tap({view:'month'}))
    const date=p.data.selectedDate
    const counts=p.data.month.map(d=>d.count)
    assert.ok(p.data.limit<=2)
    assert.ok(p.data.month.some(d=>d.hidden>0))
    for(const d of p.data.month)assert.equal(d.labels.length+d.hidden,d.count)
    p.onResize({size:e.size(820,1054)})
    assert.equal(p.data.limit,3)
    assert.equal(p.data.selectedDate,date)
    assert.deepEqual(p.data.month.map(d=>d.count),counts)
    assert.equal(calendarLimit({split:true,h:670,readOnly:true},42),1)
    assert.equal(calendarLimit({split:true,h:670,readOnly:true},35),2)
    assert.equal(calendarLimit({split:true,h:900,readOnly:true},42),3)
    p.switchView(tap({view:'day'}))
    assert.ok(p.data.summary.includes(p.data.fullDate))
    assert.ok(p.data.summary.includes(String(p.data.selected.length)))
  }finally{p.onUnload()}
})
