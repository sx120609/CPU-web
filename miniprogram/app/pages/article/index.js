const {page,dataset,toast}=require('../../lib/ui')
const api=require('../../lib/api')
const forum=require('../../lib/forum')
const reasons=[['广告或诈骗','spam_or_fraud'],['辱骂或骚扰','harassment'],['令人不适','sexual_or_disturbing'],['违法或危险','illegal_or_dangerous'],['泄露隐私','privacy'],['虚假信息','misinformation']]
page({
  data:{topic:null,replies:[],reply:'',sending:false,voting:false,limit:25},
  load(q){this.id=Number(q.id)},
  show(){
    return this.run(async()=>{
      if(!Number.isSafeInteger(this.id)||this.id<=0)throw Error('无效主题')
      const path='/topics/'+this.id
      const t=await api.read(path)
      const replies=t.replyCount>0 ? await api.read(path+'/replies') : []
      this.replies=replies
      return {topic:{...forum.body(t),title:t.title,from:t.board && t.board.name || '',replyCount:t.replyCount,
        url:api.WEBSITE+'/forum/topic/'+this.id},replies:replies.slice(0,this.data.limit).map(forum.body),total:replies.length}
    })
  },
  clear(){this.replies=[];this.lastBody=null},
  more(){
    const limit=this.data.limit+25
    this.setData({limit,replies:this.replies.slice(0,limit).map(forum.body)})
  },
  preview(e){wx.previewImage({urls:this.data.topic.pictures,current:dataset(e).url})},
  input(e){this.setData({reply:e.detail.value})},
  async reply(){
    if(this.data.sending)return
    const content=this.data.reply.trim()
    if(!content)return toast('请先填写回复')
    this.setData({sending:true})
    try{
      const r=await forum.submission(this,'reply',{topicId:this.id,content})
      toast(forum.resultText(r))
      this.lastBody=null
      this.setData({reply:''})
      await this.reload()
    }catch(e){toast(e.message)}
    finally{this.setData({sending:false})}
  },
  async like(){
    if(!api.profile())return this.signIn()
    if(this.data.voting)return
    this.setData({voting:true})
    try{
      const result=await api.post('/likes/topic/'+this.id)
      this.setData({'topic.likeCount':result.likeCount})
      toast(result.liked?'已点赞':'已取消点赞')
    }catch(e){toast(e.message)}
    finally{this.setData({voting:false})}
  },
  report(e){
    if(!api.profile())return this.signIn()
    const {id,type}=dataset(e)
    wx.showActionSheet({itemList:reasons.map(r=>r[0]),success:r=>{
      wx.showModal({title:'提交举报？',content:reasons[r.tapIndex][0],confirmText:'提交',success:async v=>{
        if(!v.confirm)return
        try {await api.post('/forum-reports',{targetType:type,targetId:Number(id),reason:reasons[r.tapIndex][1]});toast('已提交举报')}
        catch(err){toast(err.message)}
      }})
    }})
  }
})
