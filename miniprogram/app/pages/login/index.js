const api = require('../../lib/api')
const {page,toast,dataset,go} = require('../../lib/ui')
const encrypt = require('../../lib/secure')
page({
  data:{mode:'school',agree:false,remember:false,waiting:false,captcha:'',needCaptcha:false,authStep:false,seconds:6,reset:0},
  load(){this.pending=null;this.ticket=0;this.closed=false},
  unload(){this.loginResult=null;this.closed=true;this.ticket++;this.pending=null;clearInterval(this.countdown)},
  change(e){
    if(this.data.waiting) return
    this.pending=null
    this.loginResult=null
    this.ticket++
    this.setData({mode:dataset(e).mode,error:'',captcha:'',needCaptcha:false,reset:this.data.reset+1})
  },
  check(e){this.setData({[dataset(e).field]:!!e.detail.value.length})},
  async begin() {
    const token=++this.ticket
    const info=await api.post('/auth/sso-begin',{},{guest:true,timeout:45000})
    if(this.closed || token!==this.ticket) return null
    if(!info.pendingId) throw Error('未能初始化校方认证，请重试')
    this.pending=info
    this.setData({captcha:info.captchaImage || '',needCaptcha:!!info.needCaptcha})
    return info
  },
  async refreshCaptcha(){
    if (this.data.waiting) return
    this.setData({waiting:true,error:''})
    this.pending=null
    try {await this.begin()}
    catch(e){this.setData({error:e.message})}
    finally{if(!this.closed) this.setData({waiting:false})}
  },
  async submit(e){
    if (this.data.waiting || this.closed) return
    if (!this.data.agree) return toast('请先阅读并同意协议')
    const values=e.detail.value
    const username=(values.username||'').trim(),password=values.password,captcha=(values.captcha||'').trim()
    if(!username || !password) return toast('请输入账号和密码')
    if(this.data.needCaptcha && !captcha) return toast('请输入图形验证码')
    const options={timeout:95000,guest:true}
    this.setData({waiting:true,error:''})
    try {
      let result
      if(this.data.mode==='school') {
        const pending=this.pending || await this.begin()
        if(!pending || this.closed) return
        if(pending.needCaptcha && !captcha) {
          this.setData({error:'请填写下方学校验证码，再次提交。'})
          return
        }
        const identity={username,password,...(captcha?{captcha}:{})}
        const body={pendingId:pending.pendingId,remember:this.data.remember}
        if (pending.credentialPublicKey) body.credentials=await encrypt(pending.credentialPublicKey,identity)
        else Object.assign(body,identity)
        if(this.closed) return
        result=await api.post('/auth/sso-login',body,options)
        if(this.closed) return
        if(!result.ok){
          if(result.captcha && result.captcha.pendingId) {
            this.pending={...pending,pendingId:result.captcha.pendingId,needCaptcha:true}
            this.setData({captcha:result.captcha.image,needCaptcha:true})
          } else {
            this.pending=null
            this.setData({captcha:'',needCaptcha:false})
          }
          this.setData({error:result.error || '未通过学校验证，请检查账号信息'})
          return
        }
      } else {
        result=await api.post('/auth/login',{username,password,schoolId:'cpu'},options)
        if(this.closed) return
      }
      this.pending=null
      this.loginResult=result
      // Don't expose session credentials to the rendering layer or read any
      // academic data before the user has explicitly agreed.
      if(result.user && result.user.studentSso && !result.user.dataAuthAgreedAt) {
        this.setData({authStep:true,seconds:6,captcha:'',needCaptcha:false})
        this.countdown=setInterval(()=>{
          this.setData({seconds:Math.max(0,this.data.seconds-1)})
          if(this.data.seconds===0)clearInterval(this.countdown)
        },1000)
      } else this.finish()
    } catch(err) {
      if (!this.closed) {
        this.pending=null
        this.setData({error:err.message,captcha:'',needCaptcha:false})
      }
    } finally { if(!this.closed) this.setData({waiting:false}) }
  },
  finish() {
    if(this.closed || !this.loginResult || (this.data.authStep && this.data.seconds>0)) return
    const result=this.loginResult
    const consent=this.data.authStep
    try {api.login(result,this.data.remember)}
    catch(e){this.loginResult=null;this.setData({authStep:false,error:e.message});return}
    this.loginResult=null
    if(consent) {
      api.post('/user/mini-program/profile',{dataAuthAgreed:true})
        .then(user=>api.updateProfile(user))
        .catch(()=>toast('本次已授权，跨端同步暂不可用'))
    }
    if(getCurrentPages().length>1) wx.navigateBack()
    else go('schedule')
  },
  cancel(){this.loginResult=null;clearInterval(this.countdown);wx.navigateBack({fail:()=>go('home')})}
})
