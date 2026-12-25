const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {runtime,login,tap,appDir}=require('./runtime.cjs')
const url='https://mp.weixin.qq.com/s/7gzDV-QRvUuQZtyLluEoCg'

test('one user tap sends only the exact public link to WeChat for guests and students',()=>{
  for(const signedIn of [false,true]){
    const env=runtime(),calls=[]
    if(signedIn)env.api.login(login(),false)
    env.wx.openOfficialAccountArticle=o=>calls.push(o)
    const p=env.mount('services')
    try{
      p.openArticle()
      p.openArticle()
      assert.equal(calls.length,1)
      assert.equal(calls[0].url,url)
      assert.ok(Object.values(calls[0]).every(v=>v===url || typeof v==='function'))
      calls[0].complete()
      p.openArticle()
      assert.equal(calls.length,2)
      calls[1].fail({errMsg:'openOfficialAccountArticle:fail cancel'})
      calls[1].complete()
      assert.equal(p.data.qrOpen,false)
      assert.equal(p.data.articleUrl,'')
      assert.equal(env.requests.length,0)
      assert.equal(env.getNext(),undefined)
    }finally{p.onUnload()}
  }
})

test('unsupported or failed open lets the user copy the same link only on request',()=>{
  for(const mode of ['unsupported','failure','exception']){
    const env=runtime(),copied=[]
    if(mode==='failure')env.wx.openOfficialAccountArticle=o=>o.fail({errMsg:'openOfficialAccountArticle:fail'})
    if(mode==='exception')env.wx.openOfficialAccountArticle=()=>{throw Error('unavailable')}
    env.wx.setClipboardData=o=>copied.push(o.data)
    const p=env.mount('services')
    try{
      p.openArticle()
      assert.equal(p.data.qrOpen,true)
      assert.equal(p.data.articleUrl,url)
      assert.deepEqual(copied,[])
      p.copy(tap({value:p.data.articleUrl}))
      assert.deepEqual(copied,[url])
      p.closeQr()
      p.showQr()
      assert.equal(p.data.articleUrl,'')
      assert.equal(env.requests.length,0)
    }finally{p.onUnload()}
  }
})

test('late article callbacks never override the separate QR dialog or reopen a hidden page',()=>{
  const env=runtime(),calls=[]
  env.wx.openOfficialAccountArticle=o=>calls.push(o)
  const p=env.mount('services')
  try{
    p.openArticle()
    p.showQr()
    calls[0].fail({})
    assert.equal(p.data.articleUrl,'')
    p.closeQr()
    p.openArticle()
    calls[0].complete()
    p.openArticle()
    assert.equal(calls.length,2)
    p.onHide()
    calls[1].fail({})
    assert.equal(p.data.qrOpen,false)
  }finally{p.onUnload()}
})

test('guests and students can open the QR without requests, navigation or clipboard access',()=>{
  for(const signedIn of [false,true]){
    const env=runtime()
    if(signedIn)env.api.login(login(),false)
    env.wx.setClipboardData=()=>assert.fail('Viewing the QR must not change the clipboard')
    env.wx.openOfficialAccountArticle=()=>assert.fail('Viewing the QR must not open an article')
    const p=env.mount('services')
    try{
      assert.equal(p.data.accountName,'药学卷王')
      assert.equal(p.data.qrOpen,false)
      p.showQr()
      assert.equal(p.data.articleUrl,'')
      assert.equal(p.data.qrOpen,true)
      assert.equal(p.data.qrError,false)
      p.closeQr()
      assert.equal(p.data.qrOpen,false)
      assert.equal(env.requests.length,0)
      assert.equal(env.getNext(),undefined)
    }finally{p.onUnload()}
  }
})

test('the card has distinct article and QR controls, with a bundled long-pressable image',()=>{
  const read=ext=>fs.readFileSync(path.join(appDir,'pages/services/index.'+ext),'utf8')
  const wxml=read('wxml')
  const account=require('../app/lib/shared').PHARMACY_WECHAT
  assert.equal(account.url,url)
  assert.equal(account.wechatQr,'/pharmacy-wechat.png')
  assert.match(wxml,/<button class="accountArticle" bindtap="openArticle"/)
  assert.match(wxml,/<button class="accountQr" bindtap="showQr"/)
  assert.match(wxml,/wx:if="{{articleUrl}}"[\s\S]*?bindtap="copy" data-value="{{articleUrl}}"/)
  assert.equal(wxml.match(/bindtap="openArticle"/g)?.length,1)
  assert.equal(wxml.match(/bindtap="showQr"/g)?.length,1)
  assert.match(wxml,/<image [^>]*src="\/assets\/pharmacy-wechat\.png"[^>]*show-menu-by-longpress/)
  const png=fs.readFileSync(path.join(appDir,'assets/pharmacy-wechat.png'))
  assert.equal(png.toString('ascii',1,4),'PNG')
  assert.equal(png.readUInt32BE(16),png.readUInt32BE(20))
  assert.ok(png.readUInt32BE(16)>=246)
})

test('the QR remains open across iPad rotation and a failed image can be retried',()=>{
  const env=runtime(),p=env.mount('services')
  try{
    p.showQr()
    for (const [w,h] of [[320,568],[744,1133],[1180,820],[1366,1024],[390,844]]) {
      p.onResize({size:env.size(w,h)})
      assert.equal(p.data.qrOpen,true)
    }
    p.qrFailed()
    assert.equal(p.data.qrError,true)
    p.closeQr()
    p.showQr()
    assert.equal(p.data.qrError,false)
    assert.equal(env.requests.length,0)
  }finally{p.onUnload()}
})
