const {page}=require('../../lib/ui')
const api=require('../../lib/api')
page({
  data:{result:null},
  show(){
    if(!api.profile()) return
    return this.run(async()=>{
      const r=await api.read('/services/dorm-electric')
      const rows=[['剩余电量',r.remainKwh,'度'],['累计用电',r.usedKwh,'度'],['电价',r.price,'元/度'],['最近抄表',r.lastUpdate,'']]
        .filter(x=>x[1]!=null).map(([label,value,unit])=>({label,value:value+' '+unit}))
      return {result:{where:[r.area,r.building,r.floor,r.room].filter(Boolean).join(' · '),balance:r.balance==null?'暂无数据':'¥ '+Number(r.balance).toFixed(2),rows}}
    })
  }
})
