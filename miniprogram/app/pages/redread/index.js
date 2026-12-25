const {page}=require('../../lib/ui')
const red=require('../../lib/red')
page({
  data:{article:null,missing:false},
  onShareAppMessage(){
    const {article}=this.data
    return article?{title:article.title,path:'/pages/redread/index?id='+article.slug}:{title:'红色资源',path:'/pages/redlist/index'}
  },
  // 从后台或复制来源后回来不重新请求，保留阅读位置
  show(){if(!this.data.article&&!this.data.missing)return this.fetch()},
  refresh(){return this.fetch()},
  clear(){if(this.active)this.fetch()},
  fetch(){
    const slug=this.query.id
    if(!red.validSlug(slug)){this.setData({missing:true});return}
    return this.run(async()=>{
      try{return {article:await red.detail(slug),missing:false}}
      catch(e){
        if(e.status===404||e.status===400)return {article:null,missing:true}
        throw e
      }
    })
  },
  all(){
    const pages=getCurrentPages(),previous=pages[pages.length-2]
    if(previous&&previous.route==='pages/redlist/index')wx.navigateBack()
    // 直达正文时用目录替换本页，避免返回键又打开同一篇。
    else wx.redirectTo({url:'/pages/redlist/index'})
  }
})
