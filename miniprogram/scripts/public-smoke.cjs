// Run explicitly using Node 24. Public reads only except for an unauthenticated,
// empty profile request. No credentials, browser state or campus user data.
const {runtime,result}=require('../tests/runtime.cjs')
const assert=require('node:assert/strict')
const {respond,api,mount}=runtime()
const {appid}=require('../project.config.json')
const statuses=[]
respond(o=>{
  const url=new URL(o.url)
  assert.equal(url.origin,'https://miniapp.cputime.cn')
  assert.equal(o.header.Authorization,undefined)
  assert.equal(o.header['X-Jwxt-Token'],undefined)
  const args={method:o.method,headers:o.header,signal:AbortSignal.timeout(o.timeout),redirect:'error'}
  if(o.method==='GET')url.search=new URLSearchParams(o.data)
  else {
    assert.equal(o.method,'POST')
    assert.equal(url.pathname,'/api/user/mini-program/profile')
    assert.deepEqual(o.data,{})
    // Simulate the DevTools metadata so a proxy regression fails with 403.
    args.headers={...o.header,'Sec-Fetch-Site':'cross-site','Sec-Fetch-Mode':'cors',
      Referer:'https://servicewechat.com/'+appid+'/devtools/page-frame.html'}
    args.body='{}'
  }
  fetch(url,args).then(async r=>{
    const json=await r.json()
    statuses.push([o.method,url.pathname.replace(/\/\d+/g,'/:id'),r.status,json.code])
    assert.match(r.headers.get('cache-control')||'',/no-store/)
    result(o,json.data,json.code,r.status,json.message)
  }).catch(e=>{console.error(url.pathname.split('/').slice(0,3).join('/'),e.message);o.fail({errMsg:e.message})})
})
;(async()=>{
  const ready=await api.read('/ready')
  assert.equal(ready.ready,true)
  if(process.argv[2])assert.equal(ready.commit,process.argv[2])
  console.log('miniapp ready',ready.commit)
  await api.read('/schools/current')
  let article,service
  for(const name of ['home','feed','services','contacts','lost','courses','article','service']){
    if((name==='article'&&!article)||(name==='service'&&!service))continue
    const page=mount(name,{id:name==='service'?service:article})
    await page.onShow()
    if(page.data.error){console.log(name,'failed',statuses.at(-1));process.exitCode=1}
    if(name==='home')article=page.data.news[0]?.id
    if(name==='services'){
      service=page.data.services[0]?.id
      assert.equal(page.data.redError,'','红色资源目录读取失败')
      const first=page.data.reds[0]
      assert.ok(first?.slug,'红色资源需要至少一篇文章')
      const detail=mount('redread',{id:first.slug})
      try{
        await detail.onShow()
        assert.equal(detail.data.article?.title,first.title)
        assert.ok(detail.data.article.sections.length && detail.data.article.sources.length)
        assert.equal(detail.onShareAppMessage().path,'/pages/redread/index?id='+first.slug)
      }finally{detail.onUnload()}
    }
    if(name==='courses' && page.data.list[0]){
      await page.reviews(page.data.list[0])
      if(page.data.error){console.log('reviews failed',statuses.at(-1));process.exitCode=1}
    }
    console.log(name, page.data.error?'failed':'OK',page.data.list?.length??page.data.services?.length??page.data.news?.length??'')
    page.onUnload()
  }
  await assert.rejects(api.read('/courses'),e=>e.status===403&&e.code===4003)
  await assert.rejects(api.read('/jwxt/schedule'),e=>e.status===401&&e.code===4011)
  await assert.rejects(api.post('/user/mini-program/profile',{}),e=>e.status===401&&e.code===4001)
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>{console.table(statuses)})
