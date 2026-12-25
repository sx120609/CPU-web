const {page}=require('../../lib/ui')
const api=require('../../lib/api')
page({
  data:{entry:null,link:''},
  show(){
    return this.run(async()=>{
      const entry=(await api.read('/services')).find(x=>x.id===Number(this.query.id))
      if(!entry) throw Error('该服务已下线')
      const link=entry.url.startsWith('/')&&!entry.url.startsWith('//')?api.WEBSITE+entry.url:entry.url
      return {entry,link:/^https?:\/\/[^\s/]+/i.test(link)?link:''}
    })
  }
})
