const {page,go}=require('../../lib/ui')
const {topic}=require('../../lib/catalog')
const api=require('../../lib/api')
page({
  data:{kind:'announce',list:[],loaded:false,sort:'new',boards:[],board:0,q:'',pageNo:0,total:0},
  load(q){
    const kind=['forum','market'].includes(q.kind)?q.kind:'announce'
    const title={announce:'校园公告',market:'二手交流',forum:'校园论坛'}[kind]
    wx.setNavigationBarTitle({title})
    this.setData({kind,title})
  },
  clear(){this.setData({kind:['forum','market'].includes(this.query.kind)?this.query.kind:'announce'})},
  show(){return this.fetch(false)},
  input(e){this.setData({q:e.detail.value})},
  more(){return this.fetch(true)},
  sort(){this.setData({sort:this.data.sort==='new'?'hot':'new'});return this.reload()},
  select(e){this.setData({board:+e.detail.value});return this.reload()},
  post(){go('compose',{kind:'topic'})},
  fetch(append){
    if(this.data.kind!=='announce'&&!api.profile())return
    const {kind,q,sort,board}=this.data
    const previous=append?this.data.list:[]
    const pageNo=append?this.data.pageNo+1:1
    if(!append)this.setData({list:[],loaded:false})
    return this.run(async()=>{
      let boards=this.data.boards
      if(!boards.length && kind!=='market'){
        const data=await api.read('/boards')
        boards=[{slug:'',name:'全部板块'},...data.filter(x=>kind==='announce'?x.type==='announce':['normal','question'].includes(x.type)).map(x=>({name:x.name,slug:x.slug}))]
      }
      const query={page:pageNo,size:16,sort}
      if(q.trim())query.q=q.trim()
      if(kind==='market')query.board='market'
      else if(boards[board] && boards[board].slug)query.board=boards[board].slug
      else if(kind==='announce')query.type='announce'
      const result=await api.read('/topics',query)
      return {boards,loaded:true,pageNo,list:previous.concat(result.list.map(topic)),total:result.total}
    })
  }
})
