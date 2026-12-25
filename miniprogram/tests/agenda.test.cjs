const {test}=require('node:test')
const assert=require('node:assert/strict')
const {runtime,result,login,tap}=require('./runtime.cjs')
const store=require('../app/lib/agenda')
const s=require('../app/lib/shared')
const date='2026-12-18'
const item=(id,title)=>({id,date,title,repeat:'daily',start:'08:00',end:'09:00',createdAt:100,updatedAt:110})
const row=i=>({id:i.id,collection:'agenda',updatedAt:i.updatedAt,data:i})
function setup(){
  const e=runtime()
  e.api.login(login(),false)
  return e
}
test('Agenda coalesces a paginated sync, ignores other collections and wrong IDs and honors deletions',async()=>{
  const e=setup()
  const a=row(item('item0001','delete')),b=row(item('item0002','stay'))
  e.respond(o=>{
    assert.equal(o.data.collection,'agenda')
    if(!o.data.cursor)return result(o,{records:[a,b,{...b,collection:'conversation'},{...b,id:'item0009'}],cursor:'one',more:true})
    assert.equal(o.data.cursor,'one')
    result(o,{records:[{...a,deleted:true},{...b,updatedAt:200}],more:false})
  })
  const [first,second]=await Promise.all([store.list(),store.list()])
  assert.deepEqual(first,second)
  assert.deepEqual(first.map(x=>[x.title,x.updatedAt]),[['stay',200]])
  assert.equal((await store.list()).length,1)
  assert.equal(e.requests.length,2)
  e.respond(o=>result(o,{records:[],cursor:'duplicate',more:true}))
  await assert.rejects(store.list(true),/同步未完成/)
})
test('A late pull after a write cannot overwrite the updated list',async()=>{
  const e=setup(),old=item('same0001','before'),updated={...old,title:'after'}
  let late
  e.respond(o=>{
    if(o.method==='POST')return result(o,{newer:[],rejected:[],applied:[{id:updated.id}]})
    if(!late){late=o;return}
    result(o,{records:[row(updated)],more:false})
  })
  const pending=store.list(true)
  await store.save(updated)
  result(late,{records:[row(old)],more:false})
  assert.equal((await pending)[0].title,'after')
  assert.equal((await store.list())[0].title,'after')
})
test('Cross-device conflicts are visible, deletion is a tombstone and done status is per occurrence',async()=>{
  const e=setup(),base=s.normalizeAgendaItem(item('repeat01','学习'))
  const done=s.agendaWithDone(base,date,true)
  assert.equal(s.agendaDoneOn(done,date),true)
  assert.equal(s.agendaDoneOn(done,'2026-12-19'),false)
  assert.equal(s.agendaOccursOn({...done,until:date},'2026-12-19'),false)
  e.respond(o=>result(o,{newer:[row(base)],rejected:[],applied:[]}))
  await assert.rejects(store.save(done),/其他设备/)
  e.respond(o=>result(o,{newer:[],rejected:[{id:done.id}],applied:[]}))
  await assert.rejects(store.save(done),/未能保存/)
  e.respond(o=>result(o,{newer:[],rejected:[],applied:[{id:done.id}]}))
  await store.save(done,true)
  const record=e.requests.at(-1).data.records[0]
  assert.ok(record.deleted)
  assert.equal('data' in record,false)
  assert.ok(record.updatedAt>done.updatedAt)
})
test('The editor validates input, saves and reloads, then toggles and deletes the right item',async()=>{
  const e=setup(),p=e.mount('agenda',{date,add:'1'})
  const saved=new Map()
  e.respond(o=>{
    if(o.method==='POST'){
      const r=o.data.records[0]
      if(r.deleted)saved.delete(r.id)
      else saved.set(r.id,r)
      return result(o,{newer:[],rejected:[],applied:[{id:r.id}]})
    }
    result(o,{records:[...saved.values()],more:false})
  })
  try{
    await p.onShow()
    assert.ok(p.data.edit)
    p.save()
    assert.equal(saved.size,0)
    p.field(tap({key:'title'},'课堂汇报'))
    p.field(tap({key:'start'},'11:00'))
    p.field(tap({key:'end'},'10:30'))
    p.save()
    assert.match(e.notices.at(-1),/结束时间/)
    assert.equal(saved.size,0)
    p.field(tap({key:'end'},'11:30'))
    await p.save()
    assert.equal(p.data.items.length,1)
    const id=p.data.items[0].id
    await p.toggle(tap({id}))
    assert.equal(p.data.items[0].checked,true)
    p.openItem(tap({id}))
    e.wx.showModal=o=>o.success({confirm:true})
    p.remove()
    await new Promise(r=>setImmediate(r))
    assert.equal(saved.size,0)
    assert.equal(p.data.items.length,0)
  }finally{p.onUnload()}
})
test('Large repeating agendas do not send full notes and completion histories to the list view',async()=>{
  const e=setup(),p=e.mount('agenda',{date})
  const entries=Array.from({length:600},(_,i)=>row({...item('long'+(1000+i),'复习'),note:'甲'.repeat(1000),doneDates:[date]}))
  e.respond(o=>result(o,{records:entries,more:false}))
  try{
    await p.onShow()
    assert.equal(p.data.total,600)
    assert.equal(p.data.items.length,40)
    p.more()
    assert.equal(p.data.items.length,80)
    assert.ok(Buffer.byteLength(JSON.stringify(p.data))<150000)
    p.openItem(tap({id:'long1000'}))
    assert.equal(p.data.edit.note.length,1000)
    assert.deepEqual(p.data.edit.doneDates,[date])
  }finally{p.onUnload()}
})
