const {page,dataset,go}=require('../../lib/ui')
const api=require('../../lib/api')
const {campus,community}=require('../../lib/catalog')
const {PHARMACY_WECHAT:account}=require('../../lib/shared')
const red=require('../../lib/red')
page({
  data:{campus,community,services:[],query:'',reds:[],redLoading:false,redError:'',redReady:false,
    accountName:account.name,qrOpen:false,qrError:false,articleUrl:''},
  // 必须在点击事件中直接交给微信，不经过业务接口，也不附带用户参数。
  openArticle(){
    if(this.openingArticle || this.data.qrOpen)return
    const attempt={}
    this.openingArticle=attempt
    const complete=()=>{if(this.openingArticle===attempt)this.openingArticle=null}
    const fail=err=>{
      if(this.openingArticle!==attempt)return
      complete()
      if(!this.active || /cancel/i.test(err?.errMsg||''))return
      this.setData({qrOpen:true,qrError:false,articleUrl:account.url})
    }
    if(typeof wx.openOfficialAccountArticle!=='function')return fail()
    try{wx.openOfficialAccountArticle({url:account.url,fail,complete})}
    catch(err){fail(err)}
  },
  hide(){this.openingArticle=null},
  showQr(){
    this.openingArticle=null
    this.setData({qrOpen:true,qrError:false,articleUrl:''})
  },
  closeQr(){this.setData({qrOpen:false,qrError:false,articleUrl:''})},
  qrFailed(){this.setData({qrError:true})},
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
