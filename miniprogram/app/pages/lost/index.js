const {page,dataset,toast,go,shortTime}=require('../../lib/ui')
const api=require('../../lib/api')
const describe=r=>({id:r.id,topicId:r.topicId,kind:r.kind,title:r.itemName,desc:r.description,where:[r.campus,r.location].filter(Boolean).join(' · '),
  when:shortTime(r.happenedAt || r.publishedAt),status:r.status,storage:r.storageLocation,contact:r.contact||'',mine:r.mine,applied:!!r.myClaim})
page({
  data:{kind:'',q:'',list:[],loaded:false,item:null,pageNo:0,total:0,sending:false,filters:[{key:'',label:'全部'},{key:'lost',label:'寻物'},{key:'found',label:'招领'}]},
  show(){return this.search()},
  input(e){this.setData({q:e.detail.value})},
  select(e){this.setData({kind:dataset(e).kind});return this.search()},
  more(){return this.search(true)},
  search(append){
    const previous=append===true?this.data.list:[]
    const pageNo=append===true?this.data.pageNo+1:1
    if(!previous.length)this.setData({loaded:false,list:[]})
    return this.run(async()=>{
      const r=await api.read('/lost-found/items',{q:this.data.q.trim(),kind:this.data.kind,page:pageNo,size:18})
      return {list:previous.concat(r.list.map(describe)),total:r.total,pageNo,loaded:true}
    })
  },
  async inspect(e){
    try{this.setData({item:describe(await api.read('/lost-found/items/'+dataset(e).id))})}
    catch(err){toast(err.message)}
  },
  close(){this.setData({item:null})},
  publish(){
    if(!api.profile())return this.signIn()
    wx.showActionSheet({itemList:['我丢了东西','我捡到东西'],success:r=>go('compose',{kind:r.tapIndex?'found':'lost'})})
  },
  claim(e){
    const {message,contact}=e.detail.value
    const item=this.data.item
    if(message.trim().length<5 || contact.trim().length<2)return toast('请填写至少 5 字的说明和联系方式')
    wx.showModal({title:'发送认领信息？',content:'说明和联系方式将提交给该物品的发布人，供对方核实。',confirmText:'发送',success:async r=>{
      if(!r.confirm||this.data.sending)return
      this.setData({sending:true})
      try {await api.post('/lost-found/items/'+item.id+'/claims',{message,contact});toast('已提交');this.close()}
      catch(err){toast(err.message)}finally{this.setData({sending:false})}
    }})
  }
})
