const {page,dataset,toast}=require('../../lib/ui')
const api=require('../../lib/api')
page({
  data:{views:[{key:'day',label:'日'},{key:'week',label:'周'},{key:'month',label:'月'}],colors:[{key:'multi',label:'多彩'},{key:'mono',label:'青绿'}]},
  show(){this.setData({color:api.get('cpu.color')||'multi',view:api.get('cpu.view')||'week',offline:api.get('cpu.offline')===true})},
  choose(e){
    const {key,value}=dataset(e)
    if (api.set('cpu.'+key,value)) this.setData({[key]:value})
    else toast('未能保存设置')
  },
  cache(e){
    const enabled=!!e.detail.value
    if(!enabled)api.clearCache()
    if(api.set('cpu.offline',enabled))this.setData({offline:enabled})
    else toast('未能保存设置')
  },
  clearCache(){api.clearCache();toast('已清除离线课表')}
})
