const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {runtime,login,tap,appDir}=require('./runtime.cjs')

const url='https://mp.weixin.qq.com/s/5uwNUAPD61QZoXxDSOaOkw'
test('service tap directly passes the public article to WeChat for guests and students',()=>{
  for(const signedIn of [false,true]){
    const env=runtime(),calls=[]
    if(signedIn)env.api.login(login(),false)
    env.wx.openOfficialAccountArticle=options=>{calls.push(options)}
    const p=env.mount('services')
    try{
      assert.equal(p.data.accountName,'药学卷王')
      p.openArticle()
      assert.equal(calls.length,1,'the native API must be called within the tap')
      assert.equal(calls[0].url,url)
      assert.ok(Object.values(calls[0]).every(v=>v===url || typeof v==='function'))
      p.openArticle()
      assert.equal(calls.length,1)
      calls[0].complete()
      p.openArticle()
      assert.equal(calls.length,2)
      calls[1].fail({errMsg:'openOfficialAccountArticle:fail cancel'})
      calls[1].complete()
      assert.equal(p.data.qrOpen,false)
      assert.equal(env.requests.length,0)
    }finally{p.onUnload()}
  }
})

test('unsupported clients and failed opens offer the QR and a manual link without copying silently',()=>{
  for(const mode of ['unsupported','failure','exception']){
    const env=runtime(),copied=[]
    if(mode==='failure')env.wx.openOfficialAccountArticle=o=>o.fail({errMsg:'openOfficialAccountArticle:fail'})
    if(mode==='exception')env.wx.openOfficialAccountArticle=()=>{throw Error('unavailable')}
    env.wx.setClipboardData=o=>copied.push(o.data)
    const p=env.mount('services')
    try{
      p.openArticle()
      assert.equal(p.data.qrOpen,true)
      assert.match(p.data.articleHint,/复制链接/)
      assert.deepEqual(copied,[])
      p.copyArticle()
      p.copy(tap({value:p.data.accountName}))
      assert.deepEqual(copied,[url,'药学卷王'])
      env.wx.setClipboardData=o=>o.fail()
      p.copyArticle()
      assert.equal(p.data.manualUrl,url)
      p.closeQr()
      assert.equal(p.data.qrOpen,false)
      assert.equal(p.data.manualUrl,'')
      assert.equal(env.requests.length,0)
    }finally{p.onUnload()}
  }
})

test('the separate QR stays open across iPad rotation and has a bundled long-pressable image',()=>{
  const env=runtime(),p=env.mount('services')
  try{
    const wxml=fs.readFileSync(path.join(appDir,'pages/services/index.wxml'),'utf8')
    assert.match(wxml,/bindtap="openArticle"/)
    assert.match(wxml,/bindtap="showQr"/)
    assert.match(wxml,/<image [^>]*src="\/assets\/pharmacy-wechat\.png"[^>]*show-menu-by-longpress/)
    const png=fs.readFileSync(path.join(appDir,'assets/pharmacy-wechat.png'))
    assert.equal(png.toString('ascii',1,4),'PNG')
    assert.equal(png.readUInt32BE(16),png.readUInt32BE(20))
    assert.ok(png.readUInt32BE(16)>=205)
    p.showQr()
    for (const [w,h] of [[320,568],[744,1133],[1180,820],[1366,1024],[390,844]]) {
      p.onResize({size:env.size(w,h)})
      assert.equal(p.data.qrOpen,true)
      assert.equal(p.data.articleHint,'')
    }
    p.qrFailed()
    assert.equal(p.data.qrError,true)
    p.closeQr()
    p.showQr()
    assert.equal(p.data.qrError,false)
    assert.equal(env.requests.length,0)
  }finally{p.onUnload()}
})
