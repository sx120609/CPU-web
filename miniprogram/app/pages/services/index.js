const {page,dataset,go}=require('../../lib/ui')
const api=require('../../lib/api')
const {campus,community}=require('../../lib/catalog')
const {PHARMACY_WECHAT:account}=require('../../lib/shared')
const red=require('../../lib/red')
page({
  data:{campus,community,services:[],query:'',reds:[],redLoading:false,redError:'',redReady:false,
    accountName:account.name,qrOpen:false,articleHint:'',manualUrl:'',qrError:false},
  // 微信要求在用户点击时同步调用。链接和二维码随包提供，跳转不依赖登录或网络预加载。
  openArticle(){
    if(this.openingArticle)return
    if(typeof wx.openOfficialAccountArticle!=='function'){
      this.setData({qrOpen:true,articleHint:'当前微信版本无法直接打开文章，可复制链接或扫码查看。'})
      return
    }
    this.openingArticle=true
    const failed=err=>{
      this.openingArticle=false
      if(!this.active || /cancel/i.test(err?.errMsg||''))return
      this.setData({qrOpen:true,articleHint:'文章暂时无法打开，可复制链接或扫码查看。'})
    }
    try{
      wx.openOfficialAccountArticle({
        url:account.url,fail:failed,
        complete:()=>{this.openingArticle=false}
      })
    }catch(err){failed(err)}
  },
  hide(){this.openingArticle=false},
  showQr(){this.setData({qrOpen:true,articleHint:'',manualUrl:'',qrError:false})},
  closeQr(){this.setData({qrOpen:false,articleHint:'',manualUrl:'',qrError:false})},
  qrFailed(){this.setData({qrError:true})},
  copyArticle(){
    wx.setClipboardData({data:account.url,fail:()=>{
      if(this.active && this.data.qrOpen)this.setData({articleHint:'请长按下方链接复制。',manualUrl:account.url})
    }})
  },
  show(){
    return Promise.all([this.loadRed(),this.loadServices()])
  },
  // 红色资源单独加载：它失败时不影响办事指南，反过来也一样
  async loadRed(){
    const id=this.redSerial=(this.redSerial||0)+1
    this.setData({redLoading:true,redError:''})
    let patch
    try{patch={reds:(await red.list()).slice(0,3),redReady:true}}
    catch(e){patch={redError:e.message || '加载失败'}}
    if(this.redSerial===id)this.setData({...patch,redLoading:false})
  },
  clear(){if(this.active)this.loadRed()},
  unload(){this.redSerial=(this.redSerial||0)+1},
  loadServices(){
    return this.run(async()=>{
      const result=await api.read('/services')
      return {services:result.filter(x=>x.url!=='/jwxt').map(({id,name,description,owner})=>({id,name,description,owner}))}
    })
  },
  openService(e){go('service',{id:dataset(e).id})}
})
