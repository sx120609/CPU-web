const {page,go,toast,dataset,copy,shortTime}=require('../../lib/ui')
const api=require('../../lib/api')
const s=require('../../lib/shared')
const tt=require('../../lib/timetable')
page({
  data:{code:'',list:[],busy:false},
  onShareAppMessage(event){
    const target=event && event.from==='button' && event.target
    const code=s.normalizeShareCode(target && target.dataset && target.dataset.code)
    // Only a deliberate tap on a published share can include its code.
    const allowed=code && this.data.list.some(item=>item.code===code)
    return {title:allowed?'药大拾间 · 查看我的共享课表':'药大拾间 · 共享课表',
      path:'/pages/share/index'+(allowed?'?code='+code:''),imageUrl:'/assets/campus.png'}
  },
  load(q){this.setData({code:s.normalizeShareCode(q.code)||''})},
  show(){
    if(!api.profile())return
    return this.run(async()=>{
      const r=await api.read('/schedule-shares/mine')
      return {list:r.shares.map(x=>({code:x.code,semester:x.semester,time:shortTime(x.updatedAt)}))}
    })
  },
  input(e){this.setData({code:e.detail.value})},
  async read(){
    const code=s.normalizeShareCode(this.data.code)
    if(!code)return toast('请填写有效的 8 位分享码')
    if(this.data.busy)return
    this.setData({busy:true})
    try{
      const r=s.readSharedSchedule(await api.read('/schedule-shares/'+code))
      getApp().sharedSchedule={...r.meta,schedule:r.schedule,calendar:r.calendar}
      go('schedule')
    }catch(e){toast(e.message)}
    finally{this.setData({busy:false})}
  },
  publish(){
    if(this.data.busy)return
    wx.showModal({title:'分享本学期课表？',content:'持码人可以查看整个学期的课程、教师、上课地点和时间。再次发布会更新已有分享码。不会分享日程、成绩和考试。',confirmText:'确认分享',success:async r=>{
      if(!r.confirm)return
      this.setData({busy:true})
      try{
        const raw=await tt.fetchTerm({graduate:api.get('cpu.graduate')===true,refresh:true})
        const term=tt.prepare(raw)
        if(term.cal.source==='estimate')throw Error('校历日期尚未确认，暂不能分享')
        if(!term.all || !term.cal.weeks.length || !term.cells.length || raw.stale)throw Error('本学期的完整课表暂不可用')
        const body=s.buildSharePublishBody({semester:term.semester,schedule:{cells:term.cells},calendar:term.cal})
        for (const cell of body.schedule.cells)for(const course of cell.courses)delete course.slotNote
        const response=await api.post('/schedule-shares',body)
        await this.reload()
        wx.showModal({title:'分享码 '+response.code,content:'只发给你信任的人，可随时在本页撤销。',confirmText:'复制',success:v=>{if(v.confirm)copy(response.code)}})
      }catch(e){toast(e.message)}
      finally{this.setData({busy:false})}
    }})
  },
  revoke(e){
    const code=dataset(e).code
    wx.showModal({title:'撤销分享？',content:'撤销后，其他人将不能通过 '+code+' 获取新的课表副本。',confirmText:'撤销',success:async r=>{
      if(!r.confirm)return
      try{await api.request('/schedule-shares/'+code,'DELETE');await this.reload()}catch(err){toast(err.message)}
    }})
  }
})
