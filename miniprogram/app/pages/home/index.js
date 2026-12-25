const {page,today,dayText}=require('../../lib/ui')
const {quick,topic,community}=require('../../lib/catalog')
const api=require('../../lib/api')
page({
  data:{quick,community,news:[],hot:[],date:''},
  onShareAppMessage(){return {title:'药大拾间 · 校园生活',path:'/pages/home/index',imageUrl:'/assets/campus.png'}},
  show(){
    this.setData({date:dayText(today())})
    return this.run(async()=>{
      const data=await api.read('/home/summary')
      return {news:data.announce.slice(0,5).map(topic),hot:data.hotTopics.slice(0,5).map(topic)}
    })
  }
})
