// Matches web/src/utils/agentCredentialCrypto.ts. The school gateway decrypts the
// envelope. Supply BOTH secrets and the OAEP seed from WeChat's CSPRNG.
const forge = require('node-forge/lib/forge')
require('node-forge/lib/sha256')
require('node-forge/lib/aes')
require('node-forge/lib/rsa')
forge.options.usePureJavaScript = true
const b64 = value => forge.util.encode64(value).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
module.exports = async function encrypt(publicKey, credentials) {
  if (!wx.getRandomValues) throw new Error('请升级微信后使用学校登录')
  const bytes = await new Promise((resolve, reject) => wx.getRandomValues({
    length: 76,
    success: result => resolve(new Uint8Array(result.randomValues)),
    fail: () => reject(new Error('未能生成安全随机数，请重试'))
  }))
  if (bytes.length !== 76) throw new Error('随机数不足')
  const random = String.fromCharCode(...bytes)
  const key = random.slice(0, 32)
  const iv = random.slice(32, 44)
  const rsa = forge.pki.publicKeyFromAsn1(forge.asn1.fromDer(forge.util.decode64(publicKey)))
  if (rsa.n.bitLength() < 2048) throw new Error('学校登录公钥无效')
  const encryptedKey = rsa.encrypt(key, 'RSA-OAEP', {
    md: forge.md.sha256.create(), seed: random.slice(44)
  })
  const cipher = forge.cipher.createCipher('AES-GCM', key)
  cipher.start({ iv, additionalData: 'cpu-web:jwxt-agent-login:v1', tagLength: 128 })
  cipher.update(forge.util.createBuffer(forge.util.encodeUtf8(JSON.stringify(credentials))))
  if (!cipher.finish()) throw new Error('登录加密失败')
  return { version: 1, algorithm: 'rsa-oaep-sha256+aes-256-gcm',
    encryptedKey: b64(encryptedKey), iv: b64(iv),
    ciphertext: b64(cipher.output.getBytes() + cipher.mode.tag.getBytes()) }
}
