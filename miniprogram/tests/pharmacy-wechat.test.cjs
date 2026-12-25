const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {runtime,login,appDir}=require('./runtime.cjs')

test('guests and students can open the QR without requests, navigation or clipboard access',()=>{
  for(const signedIn of [false,true]){
    const env=runtime()
    if(signedIn)env.api.login(login(),false)
    env.wx.setClipboardData=()=>assert.fail('Viewing the QR must not change the clipboard')
    const p=env.mount('services')
    try{
      assert.equal(p.data.accountName,'药学卷王')
      assert.equal(p.data.qrOpen,false)
      p.showQr()
      assert.equal(p.data.qrOpen,true)
      assert.equal(p.data.qrError,false)
      p.closeQr()
      assert.equal(p.data.qrOpen,false)
      assert.equal(env.requests.length,0)
      assert.equal(env.getNext(),undefined)
    }finally{p.onUnload()}
  }
})

test('the entire account card has one QR action, with no external link or article actions',()=>{
  const read=ext=>fs.readFileSync(path.join(appDir,'pages/services/index.'+ext),'utf8')
  const wxml=read('wxml')
  const account=require('../app/lib/shared').PHARMACY_WECHAT
  assert.equal(account.url,'/services?open=pharmacy-wechat')
  assert.equal(account.wechatQr,'/pharmacy-wechat.png')
  assert.doesNotMatch(wxml+read('js')+JSON.stringify(account),/https?:|文章|openOfficialAccountArticle|copyArticle/)
  const entry=wxml.match(/<button [^>]*accountEntry[^>]*>[\s\S]*?<\/button>/)?.[0]
  assert.ok(entry)
  assert.match(entry,/bindtap="showQr"/)
  assert.match(entry,/查看二维码/)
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
