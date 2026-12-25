// Explicit opt-in only. Opens one anonymous school sign-in page. No credentials,
// cookie jar, real submission, redirects, or logging of challenge data.
const assert=require('node:assert/strict')
const {runtime,result}=require('../tests/runtime.cjs')
const {appid}=require('../project.config.json')
const {respond,api,mount}=runtime()
const endpoints=new Set(['/api/auth/sso-begin','/api/auth/sso-login','/api/user/mini-program/profile'])
respond(o=>{
  const url=new URL(o.url)
  assert.equal(url.origin,'https://miniapp.cputime.cn')
  assert.ok(endpoints.has(url.pathname) && !url.search && !url.username && !url.password)
  assert.equal(o.method,'POST')
  assert.ok(JSON.stringify(o.data)==='{}')
  assert.deepEqual(Object.keys(o.header).map(k=>k.toLowerCase()).sort(),
    ['accept','content-type','x-cpu-client','x-cpu-school'])
  const headers={...o.header,'Sec-Fetch-Site':'cross-site','Sec-Fetch-Mode':'cors',
    Referer:'https://servicewechat.com/'+appid+'/devtools/page-frame.html'}
  fetch(url,{method:'POST',body:'{}',headers,redirect:'error',signal:AbortSignal.timeout(o.timeout)})
    .then(async r=>{
      const json=await r.json()
      console.log(url.pathname,r.status,json.code)
      assert.ok(!r.headers.has('set-cookie'))
      assert.match(r.headers.get('cache-control')||'',/no-store/)
      result(o,json.data,json.code,r.status,json.message)
    }).catch(()=>o.fail({errMsg:'SSO check failed'}))
})
;(async()=>{
  const p=mount('login')
  try {
    assert.equal(p.data.mode,'school')
    const info=await p.begin()
    assert.ok(typeof info?.pendingId==='string' && info.pendingId.length>=8)
    assert.equal(p.data.needCaptcha,!!info.needCaptcha)
    if(info.needCaptcha)assert.ok(p.data.captcha)
    console.log('School sign-in initialized. Captcha required:',!!info.needCaptcha,'Encryption key present:',!!info.credentialPublicKey)
  } finally { p.onUnload() }
  // The backend rejects this empty body before any school credential check.
  await assert.rejects(api.post('/auth/sso-login',{},{guest:true}),
    e=>e.status===400 && e.code===4000 && e.message==='缺少登录凭据')
  await assert.rejects(api.post('/user/mini-program/profile',{}),e=>e.status===401 && e.code===4001)
  console.log('Empty login and anonymous profile rejected as expected.')
})().catch(e=>{
  console.error('SSO check failed',e.status||'',e.code||'')
  process.exitCode=1
})
