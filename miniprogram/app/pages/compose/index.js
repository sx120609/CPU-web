const {page,today,toast}=require('../../lib/ui')
const api=require('../../lib/api')
const forum=require('../../lib/forum')
page({
  data:{kind:'topic',boards:[],board:0,sending:false,date:'',today:'',time:'12:00'},
  load({kind}){
    kind=['lost','found'].includes(kind)?kind:'topic'
    wx.setNavigationBarTitle({title:{lost:'发布寻物',found:'发布招领',topic:'发布主题'}[kind]})
    this.setData({kind,date:today(),today:today()})
  },
  clear(){
    this.lastBody=null;this.submissionId=null
    this.setData({kind:['lost','found'].includes(this.query.kind)?this.query.kind:'topic',date:today(),today:today()})
  },
  show(){
    if(!api.profile() || this.data.kind!=='topic' || this.data.boards.length)return
    return this.run(async()=>{
      const boards=(await api.read('/boards')).filter(b=>!b.readOnly && b.type==='normal' && b.slug!=='lost-found')
      if(!boards.length)throw Error('当前没有能发布主题的板块')
      return {boards:boards.map(b=>({name:b.name,slug:b.slug}))}
    })
  },
  select(e){this.setData({board:+e.detail.value})},
  date(e){this.setData({date:e.detail.value})},
  time(e){this.setData({time:e.detail.value})},
  submit(e){
    if(this.data.sending)return
    const {kind,board,boards,date,time}=this.data
    const v=e.detail.value
    const title=v.title.trim(),content=v.content.trim()
    const topic=kind==='topic'
    if(title.length<2)return toast('名称至少 2 个字')
    if(topic && (!boards[board] || !content))return toast('请选择板块并填写正文')
    if(!topic && [v.campus,v.location,v.contact,...(kind==='found'?[v.storage]:[])].some(x=>x.trim().length<2))return toast('请补全校区、地点和联系方式等必填信息')
    const payload=topic ? {boardSlug:boards[board].slug,title,content} :
      {kind,itemName:title,description:content,campus:v.campus.trim(),location:v.location.trim(),contact:v.contact.trim(),
        storageLocation:(v.storage||'').trim(),happenedAt:date+'T'+time+':00+08:00',images:[]}
    wx.showModal({title:'确认发布？',content:topic?'内容会提交校园论坛审核。请勿发布个人隐私。':'请核对时间和地点，避免在公开描述中填写证件号码等隐私信息。',confirmText:'提交',
      success:async r=>{
        if (!r.confirm || this.data.sending) return
        this.setData({sending:true})
        try {
          const result=topic ? await forum.submission(this,'topic',payload) : await api.post('/lost-found/items',payload)
          const message=topic ? forum.resultText(result) : (result.status==='reviewing'?'已提交审核':'已提交')
          wx.navigateBack({success:()=>toast(message)})
        }catch(err){toast(err.message);this.setData({sending:false})}
      }})
  }
})
