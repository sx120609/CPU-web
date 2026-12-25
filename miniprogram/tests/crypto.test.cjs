const {test}=require('node:test')
const assert=require('node:assert/strict')
const crypto=require('node:crypto')
const vm=require('node:vm')
const fs=require('node:fs')
const bundle=fs.readFileSync(require.resolve('../app/lib/secure'),'utf8')
function load(wx) {
  const ctx={module:{exports:{}},setTimeout,clearTimeout,wx}
  vm.runInNewContext(bundle,ctx)
  return ctx.module.exports
}
const {publicKey,privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048})
const key=publicKey.export({type:'spki',format:'der'}).toString('base64')
const parse=value=>Buffer.from(value,'base64url')
test('Mini Program JS runtime without navigator, Buffer, window or Web Crypto bundles a compatible encrypted SSO envelope',async()=>{
  const encrypt=load({getRandomValues({length,success}){
    assert.equal(length,76)
    success({randomValues:Uint8Array.from(crypto.randomBytes(length)).buffer})
  }})
  const data={username:'模拟学号',password:'fixture-特殊字符🎧',captcha:'a7yn'}
  const r=await encrypt(key,data)
  assert.equal(r.version,1)
  assert.equal(r.algorithm,'rsa-oaep-sha256+aes-256-gcm')
  assert.ok(!JSON.stringify(r).includes(data.password))
  const symmetric=crypto.privateDecrypt({key:privateKey,padding:crypto.constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},parse(r.encryptedKey))
  const encrypted=parse(r.ciphertext),iv=parse(r.iv)
  assert.equal(iv.length,12)
  assert.equal(symmetric.length,32)
  const decrypt=crypto.createDecipheriv('aes-256-gcm',symmetric,iv)
  decrypt.setAAD(Buffer.from('cpu-web:jwxt-agent-login:v1'))
  decrypt.setAuthTag(encrypted.subarray(-16))
  const plain=Buffer.concat([decrypt.update(encrypted.subarray(0,-16)),decrypt.final()])
  assert.deepEqual(JSON.parse(plain.toString()),data)
  assert.notEqual((await encrypt(key,data)).iv,r.iv)
})
test('No silent fallback when platform randomness is unavailable, short or rejected',async()=>{
  await assert.rejects(load({})(key,{}),/请升级微信/)
  await assert.rejects(load({getRandomValues:o=>o.fail()})(key,{}),/随机数/)
  await assert.rejects(load({getRandomValues:o=>o.success({randomValues:new ArrayBuffer(5)})})(key,{}),/随机数不足/)
})
