const api=require('../../lib/api')
const {page,dataset,toast,shortTime,plain,go}=require('../../lib/ui')
page({
  data:{list:[],marking:false},
  show(){
    if(!api.profile())return
    return this.run(async()=>{
      const result=await api.read('/messages')
      return {list:result.map(n=>({id:n.id,title:n.title||'站内消息',text:plain(n.content || n.body || n.message),
        when:shortTime(n.createdAt),read:!!n.readAt,topicId:Number(n.payload && n.payload.topicId)||0}))}
    })
  },
  async read(e){
    const i=+dataset(e).index,n=this.data.list[i]
    try{
      if(!n.read){await api.post('/messages/'+n.id+'/read');this.setData({['list['+i+'].read']:true})}
      if(n.topicId)go('article',{id:n.topicId})
    }catch(err){toast(err.message)}
  },
  async all(){
    if(this.data.marking)return
    this.setData({marking:true})
    try{await api.post('/messages/read-all');await this.reload()}catch(e){toast(e.message)}
    finally{this.setData({marking:false})}
  }
})
