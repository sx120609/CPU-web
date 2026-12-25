// Self-contained integration check. Only binds loopback and uses disposable test certificates.
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {execFileSync,spawn} = require('node:child_process')
const https = require('node:https')
const net = require('node:net')
const {once} = require('node:events')
const assert = require('node:assert/strict')
const nginx = process.env.NGINX_BIN || 'nginx'
// Optional in the shared checkout. The exported mini program also runs alone.
let protect
if(process.argv.includes('--with-server')){
  process.env.JWT_SECRET='local-mp-proxy-test-only-0123456789abcdef'
  process.env.JWXT_SESSION_SYNC_KEY='local-mp-proxy-test-only-sync-0123456789abcdef'
  process.env.REDIS_ENABLED='false'
  protect=require('../../server/src/middleware/browserSession.ts').requestOriginAndCsrfProtection
  assert.equal(typeof protect,'function')
}
const dir = fs.mkdtempSync(path.join(os.tmpdir(),'cputime-mp-'))
const name = p=>path.join(dir,p)
function cert(host) {
  const args=['req','-x509','-nodes','-newkey','rsa:2048','-days','1','-subj','/CN='+host,
    '-keyout',name(host+'.key'),'-out',name(host+'.crt'),'-addext','subjectAltName=DNS:'+host]
  execFileSync(process.env.OPENSSL_BIN||'openssl',args,{stdio:'pipe'})
  return {key:fs.readFileSync(name(host+'.key')),cert:fs.readFileSync(name(host+'.crt'))}
}
async function listen(server) {
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  return server.address().port
}
let server,proc,seen=[],active='blue'
;(async()=>{
  const origin=cert('cputime.cn'),front=cert('miniapp.cputime.cn')
  server=https.createServer(origin,async (req,res)=>{
    let text=''
    for await (const c of req) text+=c
    seen.push({method:req.method,url:req.url,sni:req.socket.servername,headers:req.headers,text})
    res.setHeader('Set-Cookie','test=none')
    if(protect){
      req.get=key=>req.headers[key.toLowerCase()]
      protect(req,res,error=>{if(error)res.statusCode=error.status})
    }else if(req.method!=='GET' && req.headers['sec-fetch-site']==='cross-site')res.statusCode=403
    if(req.url==='/api/user/me')res.statusCode=401
    res.end(JSON.stringify({active}))
  })
  const upstream=await listen(server)
  const tmp=net.createServer()
  const port=await listen(tmp)
  await new Promise(done=>tmp.close(done))
  const locations=fs.readFileSync(path.join(__dirname,'miniapp.locations.conf'),'utf8')
     .replace('/etc/ssl/certs/ca-certificates.crt',name('cputime.cn.crt'))
     .replace('127.0.0.1:443;','127.0.0.1:'+upstream+';')
  fs.writeFileSync(name('nginx.conf'),'daemon off; master_process off; events {} http { access_log off; server { listen 127.0.0.1:'+port+' ssl; server_name miniapp.cputime.cn; ssl_certificate '+name('miniapp.cputime.cn.crt')+'; ssl_certificate_key '+name('miniapp.cputime.cn.key')+'; '+locations+' location ~* [.]png$ {return 404;} } }')
  fs.mkdirSync(name('logs'))
  const args=['-p',dir+'/','-c',name('nginx.conf')]
  execFileSync(nginx,[...args,'-t'],{stdio:'inherit'})
  proc=spawn(nginx,args,{stdio:['ignore','ignore','inherit']})
  const request=(path,method='GET',headers)=>new Promise((resolve,reject)=>{
    const r=https.request({host:'127.0.0.1',port,servername:'miniapp.cputime.cn',method,path,
      ca:front.cert,agent:false,headers:headers||{Host:'miniapp.cputime.cn',Cookie:'test=none','X-Forwarded-For':'192.0.2.1',
      'X-CPU-Auth-Mode':'cookie',Authorization:'Bearer example','X-Jwxt-Token':'example-only','Content-Type':'application/json'}},
      res=>{let body='';res.on('data',c=>body+=c);res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body}))})
    r.on('error',reject)
    r.end(method==='POST'?'{"test":"药大拾间"}':undefined)
  })
  for(let i=0;i<50;i++) {
    try { assert.equal((await request('/')).status,200);break }
    catch(e){if(e.code!=='ECONNREFUSED'||i===49)throw e;await new Promise(d=>setTimeout(d,50))}
  }
  const routes=['GET /api/ready','GET /api/schools/current','GET /api/home/summary','GET /api/topics/1/replies','GET /api/boards',
    'GET /api/courses/1/reviews','GET /api/lost-found/items/12','GET /api/services/dorm-electric','GET /api/tools/department-contacts',
    'GET /api/services/red-resources','GET /api/services/red-resources/spirit-lineage',
    'GET /api/jwxt/schedule?week=all','GET /api/jwxt/schedule-edits?semester=2026-2027-1','GET /api/jwxt/transcript.pdf?variant=ecert-zh',
    'GET /api/messages','GET /api/next-sync?collection=agenda','GET /api/schedule-shares/ABCDE234','GET /uploads/test.png',
    'POST /api/auth/login','POST /api/auth/sso-begin','POST /api/auth/sso-login','POST /api/user/mini-program/profile','POST /api/messages/33/read',
    'POST /api/next-sync','POST /api/topics','POST /api/replies','POST /api/likes/topic/21','POST /api/forum-reports','POST /api/lost-found/items/11/claims',
    'POST /api/schedule-shares','DELETE /api/schedule-shares/ABCDE234','POST /api/auth/logout']
  for (const line of routes){
    const [method,url]=line.split(' ')
    const n=seen.length
    const r=await request(url,method)
    assert.equal(r.status,200,line)
    assert.equal(r.headers['set-cookie'],undefined)
    assert.match(r.headers['cache-control'],/no-store/)
    assert.equal(seen.length,n+1)
    const latest=seen.at(-1)
    assert.equal(latest.sni,'cputime.cn')
    assert.equal(latest.method,method)
    assert.equal(latest.url,url)
    assert.equal(latest.headers.host,'cputime.cn')
    assert.equal(latest.headers.authorization,'Bearer example')
    assert.equal(latest.headers['x-jwxt-token'],'example-only')
    assert.equal(latest.headers['x-forwarded-for'],'127.0.0.1')
    assert.equal(latest.headers.cookie,undefined)
    assert.equal(latest.headers['x-cpu-auth-mode'],undefined)
    assert.equal(latest.text,method==='POST'?'{"test":"药大拾间"}':'')
  }
  assert.equal((await request('/api/user/me')).status,401)
  const {appid}=require('../project.config.json')
  const ref=v=>'https://servicewechat.com/'+appid+'/'+v+'/page-frame.html'
  const preview={Host:'miniapp.cputime.cn','Content-Type':'application/json','X-CPU-Client':'wechat-miniprogram',
    'X-CPU-School':'cpu','Sec-Fetch-Site':'cross-site','Sec-Fetch-Mode':'cors',Referer:ref('devtools')}
  const begin='/api/auth/sso-begin'
  for(const [url,method,extra] of [
    [begin,'POST',{}],
    ['/api/auth/sso-login','POST',{Origin:'https://servicewechat.com',Referer:ref('0')}],
    ['/api/user/mini-program/profile','POST',{Referer:ref('23'),Authorization:'Bearer example','Content-Type':'application/json; charset=UTF-8'}],
    ['/api/schedule-shares/ABCDE234','DELETE',{Authorization:'Bearer example'}]
  ]){
    const r=await request(url,method,{...preview,...extra})
    assert.equal(r.status,200,method+' '+url+' from WeChat')
    assert.equal(r.headers['set-cookie'],undefined)
    const {headers}=seen.at(-1)
    assert.equal(headers['sec-fetch-site'],undefined)
    assert.equal(headers.cookie,undefined)
    assert.equal(headers['x-cpu-auth-mode'],undefined)
    assert.equal(headers.authorization,extra.Authorization)
  }
  const blocked=[
    {Referer:''},{Referer:ref('0').replace(appid,'wx0000000000000000')},
    {Referer:ref('devtools').replace('.com/','.com.example.org/')},{Referer:ref('0')+'?unrelated'},
    {Origin:'https://other.example.org'},{Origin:'null'},{'Sec-Fetch-Mode':'navigate'},
    {'X-CPU-Client':''},{'X-CPU-School':'other'},{'Content-Type':'text/plain'},
    {'X-CPU-Auth-Mode':'cookie'},{Cookie:'session=example'}
  ]
  for(const extra of blocked){
    assert.equal((await request(begin,'POST',{...preview,...extra})).status,403,JSON.stringify(extra))
    assert.equal(seen.at(-1).headers['sec-fetch-site'],'cross-site')
  }
  await request('/api/ready','GET',preview)
  assert.equal(seen.at(-1).headers['sec-fetch-site'],'cross-site')
  await request(begin,'POST',{...preview,'Sec-Fetch-Site':'same-origin'})
  assert.equal(seen.at(-1).headers['sec-fetch-site'],'same-origin')
  assert.equal((await request(begin,'OPTIONS',preview)).status,404)
  console.log(protect?'Server requestOriginAndCsrfProtection':'Standalone check',
    'WeChat SSO, profile and DELETE passed, '+blocked.length+' cross-site cases denied, OPTIONS closed')
  active='green'
  assert.equal(JSON.parse((await request('/api/ready')).body).active,'green')
  const n=seen.length
  const excluded=[['/api/not-in-use','GET'],['/api/jwxt/schedule-edits','PUT'],['/api/topics/1','DELETE'],['/api/admin','GET'],
    ['/api/services/red-resources','POST'],['/api/services/red-resources/spirit-lineage','DELETE'],
    ['/api/services/red-resources/story/extra','GET'],['/api/services/red-resources/invalid--slug','GET']]
  for(const [url,method] of excluded){
    assert.equal((await request(url,method)).status,404)
  }
  assert.equal(seen.length,n)
  console.log(routes.length+' routes, 401, blue/green switch and '+excluded.length+' excluded requests passed')
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(async()=>{
  if (proc && proc.exitCode==null) {proc.kill('SIGQUIT');await once(proc,'exit')}
  if (server) server.close()
  fs.rmSync(dir,{recursive:true,force:true})
})
