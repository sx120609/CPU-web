const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {runtime,login,result,tap,appDir}=require('./runtime.cjs')

const base='https://miniapp.cputime.cn/api/services/red-resources'
const summary={slug:'spirit-lineage',title:'阅读标题',summary:'导读',category:'历史文化',publishedOn:'2026-12-25'}
const article={...summary,sections:[{heading:'第一节',paragraphs:['第一段','第二段']}],
  sources:[{name:'原文',url:'https://example.org/note'},{name:'不可信',url:'http://example.org/'},
    {name:'不合规',url:'https://username@example.org/'}]}

test('services, catalogue and shared article use public, credential-free reads',async()=>{
  const env=runtime()
  env.api.login(login(),false)
  env.respond(o=>{
    if(o.url.endsWith('/api/services'))return result(o,[{id:12,name:'办事指南'}])
    assert.ok([base,base+'/'+summary.slug].includes(o.url))
    assert.equal(o.method,'GET')
    assert.equal(o.header.Authorization,undefined)
    assert.equal(o.header['X-Jwxt-Token'],undefined)
    result(o,o.url===base?{items:[summary]}:article)
  })
  const services=env.mount('services'),list=env.mount('redlist'),detail=env.mount('redread',{id:summary.slug})
  try{
    await services.onShow()
    assert.equal(services.data.reds[0].title,summary.title)
    assert.equal(services.data.services.length,1)
    services.open(tap({page:'redlist'}))
    assert.equal(env.getNext(),'/pages/redlist/index')
    await list.onShow()
    assert.equal(list.data.list[0].day,'2026年12月25日')
    assert.equal(list.onShareAppMessage().path,'/pages/redlist/index')
    list.open(tap({page:'redread',id:summary.slug}))
    await detail.onShow()
    assert.equal(env.getNext(),detail.onShareAppMessage().path)
    assert.equal(detail.onShareAppMessage().path,'/pages/redread/index?id=spirit-lineage')
    assert.deepEqual(detail.data.article.sections[0].paragraphs,article.sections[0].paragraphs)
    assert.deepEqual(detail.data.article.sources.map(s=>s.url),['https://example.org/note','',''])
    let copied
    env.wx.setClipboardData=({data})=>{copied=data}
    detail.copy(tap({value:detail.data.article.sources[0].url}))
    assert.equal(copied,article.sources[0].url)
    const n=env.requests.length
    detail.onHide()
    detail.onResize({size:{windowWidth:1180,windowHeight:820}})
    await detail.onShow()
    assert.equal(env.requests.length,n)
    assert.equal(detail.data.article.slug,summary.slug)
    let destination
    env.wx.redirectTo=({url})=>{destination=url}
    env.wx.navigateBack=()=>{destination='back'}
    global.getCurrentPages=()=>[{route:'pages/redlist/index'},detail]
    detail.all()
    assert.equal(destination,'back')
    for(const pages of [[{route:'pages/services/index'},detail],[detail]]){
      destination=''
      global.getCurrentPages=()=>pages
      detail.all()
      assert.equal(destination,'/pages/redlist/index')
    }
    global.getCurrentPages=()=>[list]
    await list.onShow()
    assert.equal(list.data.standalone,true)
    list.open(tap({page:'services'}))
    assert.equal(env.getNext(),'/pages/services/index')
  }finally{for(const page of [services,list,detail])page.onUnload()}
})

test('the independent section can fail and retry without hiding campus services',async()=>{
  const env=runtime(),p=env.mount('services')
  let offline=true
  env.respond(o=>{
    if(o.url!==base)return result(o,[{id:3,name:'办事指南'}])
    if(offline)return o.fail({errMsg:'timeout'})
    return result(o,{items:[summary,{...summary,slug:'../outside'}]})
  })
  try{
    await p.onShow()
    assert.ok(p.data.redError)
    assert.equal(p.data.services[0].name,'办事指南')
    assert.equal(p.data.error,'')
    offline=false
    await p.loadRed()
    assert.equal(p.data.redError,'')
    assert.deepEqual(p.data.reds.map(r=>r.slug),[summary.slug])
    assert.equal(env.requests.filter(o=>o.url!==base).length,1)
  }finally{p.onUnload()}
})

test('invalid article links stay on device and unavailable articles offer the catalogue',async()=>{
  const env=runtime()
  for(const id of [undefined,'../other','a/b','https://example.org','a?x=y','item--two','%2f','SPIRIT','x'.repeat(81)]){
    const invalid=env.mount('redread',{id})
    try{await invalid.onShow();assert.ok(invalid.data.missing)}finally{invalid.onUnload()}
  }
  assert.equal(env.requests.length,0)
  env.respond(o=>result(o,null,4004,404,'未找到'))
  const p=env.mount('redread',{id:'deleted'})
  try{
    await p.onShow()
    assert.equal(p.data.missing,true)
    assert.equal(p.data.article,null)
    assert.equal(p.onShareAppMessage().path,'/pages/redlist/index')
  }finally{p.onUnload()}
})

test('resource pages are registered and the service entry is a peer of the tools section',()=>{
  const pages=require('../app/app.json').pages
  for(const p of ['redlist','redread'])assert.ok(pages.includes('pages/'+p+'/index'))
  const read=file=>fs.readFileSync(path.join(appDir,file),'utf8')
  assert.match(read('pages/services/index.wxml'),/常用工具[\s\S]*?红色资源[\s\S]*?data-page="redlist"/)
  assert.match(read('templates/red.wxml'),/data-page="redread" data-id="{{item.slug}}"/)
})
