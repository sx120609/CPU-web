const {page}=require('../../lib/ui')
const red=require('../../lib/red')
page({
  data:{list:[],loaded:false,standalone:false},
  onShareAppMessage(){return {title:'红色资源',path:'/pages/redlist/index'}},
  show(){
    this.setData({standalone:getCurrentPages().length===1})
    return this.run(async()=>({list:await red.list(),loaded:true}))
  },
  clear(){if(this.active)this.reload()}
})
