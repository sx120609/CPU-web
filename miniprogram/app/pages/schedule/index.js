const api = require('../../lib/api')
const {page,dayText,today,dataset,go,toast} = require('../../lib/ui')
const s = require('../../lib/shared')
const tt = require('../../lib/timetable')
const {weekHeight,weekKey,calendarLimit} = require('../../lib/schedule-layout')
const agenda = require('../../lib/agenda')
const guestTools = [
  {title:'校园公告',icon:'megaphone',page:'feed',kind:'announce'},
  {title:'部门联系',icon:'contact',page:'contacts'},
  {title:'共享课表',icon:'share-2',page:'share'},
  {title:'校园服务',icon:'layout-grid',page:'services'}
]
const initial = {ready:false,guest:false,preview:false,readOnly:false,days:[],detail:null,selected:[],month:[],
  view:'week',warn:'',origin:'',terms:[],termIndex:0,weekIndex:0,dates:true,graduate:false,weekOptions:[],anchor:'',calibration:'',
  extras:[],extraCount:0,fullDate:'',currentDate:'',focus:0,slots:[],unscheduled:[],labels:['一','二','三','四','五','六','日']}
page({
  academicPage:true,
  data:{...initial,guestTools,views:[{key:'day',label:'日'},{key:'week',label:'周'},{key:'month',label:'月'}]},
  load() {
    this.resetModel()
    this.setData({view:api.get('cpu.view')||'week'})
  },
  clear(){
    this.resetModel()
    this.setData({guest:!api.academic(),view:api.get('cpu.view')||'week',currentDate:dayText(today()),selectedDate:'',termLabel:'',periodTitle:'',range:'',summary:'',note:'',total:0})
  },
  resetModel(){
    this.weekFit=null
    this.snapshot=null;this.customStart=new Map()
    this.term=null; this.model=[]; this.notes=[]; this.exams=[]; this.week=1; this.day=1; this.point=null; this.lastFetch=0; this.seq=(this.seq||0)+1
    this.source='mine'; this.shareCode=null; this.graduate=api.get('cpu.graduate')===true
  },
  show(force) {return this.present(force)},
  present(force) {
    clearInterval(this.timer)
    this.timer=setInterval(()=>{if(this.term) this.paint()},60000)
    this.setData({color:api.get('cpu.color') || 'multi',currentDate:dayText(today()),graduate:this.graduate})
    const app=getApp()
    if (app.sharedSchedule) {
      const value=app.sharedSchedule
      delete app.sharedSchedule
      this.resetModel()
      this.source='share'
      this.shareCode=value.code
      this.setData({readOnly:true,guest:false,preview:false,warn:'',detail:null,origin:(value.owner || '好友')+' 的共享课表',error:'',loading:false})
      this.accept({parsed:{...value.schedule,scope:'semester'},calendar:value.calendar})
      return
    }
    if (this.source!=='mine') {this.paint();return}
    if (!api.academic()) {
      this.setData({guest:true,ready:false,loading:false})
      return
    }
    this.setData({guest:false})
    if (!this.term) {
      const cached=api.cached()
      if (cached && cached.term && !!cached.term.graduate===this.graduate) {
        try {this.accept(cached.term); this.setData({warn:'正在显示上次同步的课表'})} catch (_) {api.clearCache()}
      }
    }
    if (!this.term || force || Date.now()-this.lastFetch>300000)
      return this.sync(this.term && this.term.semester,!!force,this.term && !this.term.all ? this.week : undefined)
    this.paint()
    this.updateAgenda()
  },
  hide(){this.weekFit=null;clearInterval(this.timer)},
  unload(){clearInterval(this.timer);this.seq++},
  resize(){this.point=null;this.paint()},
  refresh(){
    if (this.source==='sample') return
    if (this.source==='share') return this.run(async()=>{
      const value=s.readSharedSchedule(await api.read('/schedule-shares/'+this.shareCode))
      if (this.source==='share') this.accept({parsed:{...value.schedule,scope:'semester'},calendar:value.calendar},this.week,this.day)
    })
    return this.present(true)
  },
  async updateAgenda(){
    const seq=this.seq
    try {
      const items=await agenda.list()
      if (this.seq===seq){this.notes=items;this.paint()}
    } catch (_) {if(this.seq===seq) this.setData({warn:'日程暂未更新，下拉重试'},()=>this.fitWeek())}
  },
  async sync(semester,refresh=false,week,day,resetDate=false) {
    const seq=++this.seq
    this.setData({error:'',loading:true,detail:null})
    try {
      const snapshot=await tt.fetchTerm({semester,graduate:this.graduate,refresh,week})
      if (seq!==this.seq || !api.academic()) return
      const same=this.term && this.term.semester===snapshot.parsed.currentSemester
      if (!same) this.exams=[]
      const warnings=snapshot.stale ? ['教务暂未更新，显示上次同步的课表'] : []
      this.setData({warn:warnings.join(' · ')})
      this.accept(snapshot,week || (same && !resetDate && this.week),day || (same && !resetDate && this.day))
      this.lastFetch=Date.now()
      api.saveCache(snapshot)
      const epoch=this.lastFetch
      const supplement = async (promise,prop,label) => {
        try {
          const result = await promise
          if(seq===this.seq && epoch===this.lastFetch) {this[prop]=result;this.paint()}
        } catch (_) {
          if(seq===this.seq) {warnings.push(label+'未同步');this.setData({warn:warnings.join(' · '),school:api.academic()},()=>this.fitWeek())}
        }
      }
      const jobs=[supplement(agenda.list(refresh),'notes','日程')]
      if(!this.graduate) jobs.push(supplement(api.read('/jwxt/exams',{semester:this.term.semester})
        .then(r=>r.parsed.list.map(tt.exam).filter(Boolean)),'exams','考试'))
      await Promise.all(jobs)
    } catch(e) {
      if(seq===this.seq) this.setData({error:e.message,school:api.academic(),guest:!api.academic() && !this.term})
    } finally { if (seq===this.seq) this.setData({loading:false},()=>this.fitWeek()) }
  },
  accept(snapshot,week,day) {
    const key=snapshot.parsed.currentSemester
    const start=this.customStart.get(key)
    this.snapshot=snapshot
    let term=tt.prepare(snapshot)
    if(start && (term.cal.source==='estimate'|| !term.cal.weeks.length)) {
      term=tt.prepare({...snapshot,calendar:tt.anchoredWeeks(start,Math.max(...term.weeks),'manual')})
    }
    this.term=term
    const now=s.weekdayOf(today(),term.cal.weeks)
    this.week=term.weeks.includes(+week) ? +week : (now && term.all ? now.week : term.current)
    if (!term.weeks.includes(this.week)) this.week=term.weeks[0]
    this.day=Number.isInteger(day) && day>=1 && day<=7 ? day : (now ? now.day : 1)
    const termIndex=term.terms.findIndex(t=>t.value===term.semester)
    this.setData({ready:true,terms:term.terms,termIndex,
      calibration:this.source!=='mine'?'':!term.cal.weeks.length?'missing':['estimate','manual'].includes(term.cal.source)?term.cal.source:'',
      anchor:term.cal.weeks.length?term.cal.weeks[0].monday:today(),termLabel:term.terms[termIndex].label || term.semester,
      weekOptions:term.weeks.map(w=>'第 '+w+' 周'),slots:term.periods,unscheduled:term.unscheduled.map((row,index)=>({...row,index}))})
    this.paint()
  },
  paint() {
    if (!this.term) return
    const term=this.term
    const {date,minutes}=s.agendaChinaClock(Date.now())
    const days=tt.sequence(7).map(i=>{
      const d=tt.dayItems(term,this.week,i+1,this.notes,this.exams)
      const blocks=tt.blocks(d.items)
      return {...d,today:d.date===date,blocks,events:d.items.filter(x=>x.type!=='course')}
    })
    const chosen=days[this.day-1]
    const dates=!!chosen.date
    let view=['day','week','month'].includes(this.data.view) ? this.data.view : 'week'
    if(view==='month' && !dates) view='week'
    const events=days.flatMap(d=>d.events.map(it=>({day:d.day,weekday:d.weekday,name:it.name,slot:it.slot,tone:it.tone,start:it.start})))
    const extras=events.slice(0,12).map((row,index)=>({...row,index}))
    const selected=chosen.items.map(({name,start,end,slot,tone,place,teacher,done},index)=>
      ({index,name,start:start||'',end:end||'',slot,tone,place:place||'',teacher:teacher||'',done:!!done}))
    const key=weekKey(this.data,term.periods.length,extras.length)
    if (view!=='week' || (this.weekFit && this.weekFit.key!==key)) this.weekFit=null
    const height=(this.weekFit && this.weekFit.height) || weekHeight(this.data,term.periods.length,extras.length)
    const month=view==='month' || (this.data.wide && view==='day') ? tt.monthGrid(term,chosen.date,this.notes,this.exams) : []
    const now=days.some(d=>d.today) ? tt.timeLine(term.periods,minutes) : -1
    const limit=view==='month' ? calendarLimit(this.data,month.length) : 3
    for (const d of month) {
      d.hidden=Math.max(0,d.count-limit)
      if (d.labels.length>limit) d.labels=d.labels.slice(0,limit)
    }
    const total=days.reduce((a,d)=>a+d.items.filter(i=>i.type==='course').length,0)
    const fullDate=dates ? dayText(chosen.date) : '周'+chosen.weekday
    const weekTitle='第 '+this.week+' 周'
    const periodTitle=view==='month' ? chosen.date.slice(0,4)+'年'+Number(chosen.date.slice(5,7))+'月' : weekTitle
    const range=dates ? tt.dateLabel(days[0].date)+' – '+tt.dateLabel(days[6].date) : '教务未提供日期'
    const summary=view==='day' ? fullDate+' · '+(chosen.known ? selected.length+' 项安排' : '待同步') :
      (view==='month' ? weekTitle : range)+' · '+total+' 次课'
    this.model=days
    this.currentLine=now
    this.setData({view,dates,days:days.map(d=>({...d,items:[],events:[],blocks:d.blocks.map(b=>({...b,entries:[]})),eventCount:d.events.length})),
      week:this.week,weekIndex:term.weeks.indexOf(this.week),focus:this.day,selected,known:chosen.known,
      nowTop:now<0?-1:Math.round(now*height),month,extras,extraCount:events.length,rowHeight:height,
      total,selectedDate:chosen.date,fullDate,today:date,note:chosen.note,periodTitle,range,summary,limit},
      ()=>this.fitWeek())
  },
  fitWeek(){
    if (!this.active || !this.term || this.data.view!=='week' || this.data.guest || !wx.createSelectorQuery) return
    const periods=this.term.periods.length, extras=this.data.extras.length
    const key=weekKey(this.data,periods,extras)
    if (this.weekFit && this.weekFit.key===key) return
    const pending=this.weekFit={key}
    const query=wx.createSelectorQuery()
    query.select('.weekBody').boundingClientRect()
    query.selectViewport().scrollOffset()
    query.exec(result=>{
      // Ignore callbacks from a previous orientation, hidden page or old account.
      if (!this.active || this.weekFit!==pending || this.data.view!=='week') return
      const bounds=result && result[0], viewport=result && result[1]
      const top=bounds && bounds.top + (viewport && viewport.scrollTop || 0)
      if (!Number.isFinite(top) || top<=0) {this.weekFit=null;return}
      const rowHeight=weekHeight(this.data,periods,extras,top)
      pending.height=rowHeight
      if (rowHeight!==this.data.rowHeight) {
        const now=this.currentLine
        this.setData({rowHeight,nowTop:now<0 ? -1 : Math.round(now*rowHeight)})
      }
    })
  },
  onShareAppMessage(){return {title:'药大拾间 · 课表与日程',path:'/pages/schedule/index',imageUrl:'/assets/campus.png'}},
  preview(){
    this.resetModel()
    this.source='sample'
    const example=require('../../lib/example')(today())
    this.notes=example.agenda;this.exams=example.exams.map(tt.exam)
    this.setData({guest:false,readOnly:true,preview:true,origin:'示例课表 · 仅供体验',error:'',warn:'',loading:false})
    this.accept(example)
  },
  leave(){
    this.resetModel()
    this.setData({...initial,view:api.get('cpu.view')||'week'})
    return this.present()
  },
  calibrate(e){
    if(!this.snapshot || !this.data.calibration || this.source!=='mine')return
    const date=e.detail.value
    if(s.agendaDayNumber(date)===null || s.agendaWeekday(date)!==1)return toast('请选择第一教学周的周一')
    this.customStart.set(this.term.semester,date)
    this.accept(this.snapshot,this.week,this.day)
  },
  resetDates(){
    if(!this.snapshot || this.data.calibration!=='manual')return
    this.customStart.delete(this.term.semester)
    this.accept(this.snapshot,this.week,this.day)
  },
  chooseTerm(e){if(!this.data.readOnly) return this.sync(this.term.terms[+e.detail.value].value)},
  chooseWeek(e){this.jump(this.term.weeks[+e.detail.value],this.day)},
  switchView(e) {
    const view=dataset(e).view
    if(view==='month' && !this.data.dates) return toast('该学期暂无可用校历')
    this.setData({view})
    this.paint()
  },
  jump(week,day) {
    if (!this.term || !Number.isInteger(day) || day<1 || day>7 || !this.term.weeks.includes(week)) return toast('已到学期边界')
    if (!this.term.all && this.term.current!==week && this.source==='mine') return this.sync(this.term.semester,false,week,day)
    this.week=week;this.day=day;this.paint()
  },
  chooseDate(e) {
    const ref=s.weekdayOf(dataset(e).date,this.term.cal.weeks)
    if(ref) this.jump(ref.week,ref.day)
  },
  chooseDay(e) {
    const day=Number(dataset(e).day)
    if (this.data.view==='week'&&!this.data.split) this.setData({view:'day'})
    this.jump(this.week,day)
  },
  today(){
    const d=s.weekdayOf(today(),this.term.cal.weeks)
    if(d) this.jump(d.week,d.day)
    else if(this.source==='mine' && this.data.dates) return this.sync(undefined,false,undefined,undefined,true)
    else toast('今天不在该学期校历内')
  },
  move(e){this.step(Number(dataset(e).by))},
  step(n) {
    const index=this.term.weeks.indexOf(this.week)
    if (this.data.view==='month') {
      const [year,month]=this.data.selectedDate.split('-').map(Number)
      const target=new Date(Date.UTC(year,month-1+n,1)).toISOString().slice(0,7)
      const d=this.term.cal.weeks.flatMap(w=>w.days).find(v=>v.startsWith(target))
      if (!d) return toast('已到学期边界')
      const ref=s.weekdayOf(d,this.term.cal.weeks)
      return this.jump(ref.week,ref.day)
    }
    if(this.data.view==='day') {
      const next=this.day+n
      return this.jump(this.term.weeks[index+(next>7?1:next<1?-1:0)],(next+6)%7+1)
    }
    this.jump(this.term.weeks[index+n],this.day)
  },
  touch(e){this.point=e.touches.length===1?e.touches[0]:null},
  swipe(e){
    if (!this.point || !e.changedTouches[0]) return
    const x=e.changedTouches[0].clientX-this.point.clientX, y=e.changedTouches[0].clientY-this.point.clientY
    this.point=null
    if(Math.abs(x)>65 && Math.abs(x)>Math.abs(y)*1.6) this.step(x>0?-1:1)
  },
  inspect(e){
    const {day,index}=dataset(e)
    const d=this.model[Number(day)-1]
    if(!d || !d.blocks[Number(index)])return
    const list=d.blocks[Number(index)].entries.map((it,index)=>({...it,index}))
    this.day=d.day;this.paint()
    this.setData({detail:{title:d.date?dayText(d.date):'周'+d.weekday,list}})
  },
  seeItem(e){
    const day=this.model[this.day-1]
    const item=day && day.items[+dataset(e).index]
    if (!item)return
    if (item.type==='agenda' && !this.data.readOnly) return go('agenda',{date:this.data.selectedDate,id:item.id})
    this.setData({detail:{title:this.data.fullDate,list:[{...item,index:0}]}})
  },
  close(){this.setData({detail:null})},
  addAgenda(){
    this.close()
    go('agenda',{date:this.data.selectedDate || today(),add:1})
  },
  more(){
    const tools=this.data.readOnly ? ['退出当前课表','显示设置'] :
      ['我的日程','共享课表',this.graduate?'切换到本科生课表':'切换到研究生课表','显示设置','刷新课表']
    wx.showActionSheet({itemList:tools,success:r=>{
      if (this.data.readOnly) return r.tapIndex===0 ? this.leave() : go('settings')
      if (r.tapIndex===2) {
        this.graduate=!this.graduate
        api.set('cpu.graduate',this.graduate)
        this.resetModel();api.clearCache()
        this.setData({...initial,graduate:this.graduate})
        return this.sync()
      }
      if(r.tapIndex===4) return this.reload()
      go(['agenda','share','','settings'][r.tapIndex])
    }})
  }
})
