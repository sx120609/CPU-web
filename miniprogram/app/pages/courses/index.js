const api=require('../../lib/api')
const {topic}=require('../../lib/catalog')
const {page,dataset}=require('../../lib/ui')
page({
  data:{list:[],q:'',loaded:false,pageNo:0,total:0,course:null,reviews:[],sort:'hot'},
  show(){if(!api.profile())return;return this.data.course?this.reviews(this.data.course):this.search()},
  input(e){this.setData({q:e.detail.value})},
  sort(){this.setData({sort:this.data.sort==='hot'?'recommend':'hot'});return this.search()},
  more(){return this.search(true)},
  search(append){
    const prev=append===true?this.data.list:[]
    const pageNo=prev.length?this.data.pageNo+1:1
    if(!prev.length)this.setData({loaded:false,list:[]})
    return this.run(async()=>{
      const r=await api.read('/courses',{q:this.data.q.trim(),sort:this.data.sort,page:pageNo,size:20})
      const items=r.items.map(c=>({id:c.id,name:c.name,code:c.code,unit:c.college,category:c.category,
        teachers:(c.teachers||[]).map(t=>t.name).join('、'),count:c.stats.count,score:Number(c.stats.recommend).toFixed(1)}))
      return {list:prev.concat(items),pageNo,total:r.total,loaded:true}
    })
  },
  select(e){return this.reviews(this.data.list[dataset(e).index])},
  reviews(course,more=false){
    const page=more?this.data.reviewPage+1:1
    const previous=more?this.data.reviews:[]
    this.setData({course,reviews:previous})
    return this.run(async()=>{
      const r=await api.read('/courses/'+course.id+'/reviews',{page,size:16})
      return {reviews:previous.concat(r.list.map(x=>topic(x.topic))),reviewPage:page,reviewCount:r.total}
    })
  },
  nextReviews(){return this.reviews(this.data.course,true)},
  close(){this.serial++;this.setData({course:null,error:'',loading:false})}
})
