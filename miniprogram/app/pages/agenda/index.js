const api=require('../../lib/api')
const store=require('../../lib/agenda')
const s=require('../../lib/shared')
const {page,dayText,today,dataset,toast}=require('../../lib/ui')
page({
  data:{date:'',dates:[],items:[],limit:40,total:0,all:false,edit:null,saving:false,repeats:s.AGENDA_REPEAT_CHOICES,reminders:s.AGENDA_REMIND_CHOICES},
  load(q){
    this.items=[]
    this.date(s.agendaDayNumber(q.date)!==null?q.date:today())
  },
  clear(){this.items=[];this.setData({date:today()});this.date(today())},
  show(force){
    if(!api.profile() || this.data.edit)return
    return this.run(async current=>{
      const items=await store.list(force)
      if(!current())return
      this.items=items
      this.draw()
      if (this.query.add){delete this.query.add;this.add()}
      else if(this.query.id){const item=this.items.find(i=>i.id===this.query.id);delete this.query.id;if(item)this.edit(item)}
    })
  },
  date(date){
    const first=s.agendaAddDays(date,1-s.agendaWeekday(date))
    this.setData({date,limit:40,fullDate:dayText(date),dates:Array.from({length:7},(_,i)=>{
      const d=s.agendaAddDays(first,i)
      return {date:d,weekday:'一二三四五六日'[i],number:Number(d.slice(-2)),today:d===today()}
    })})
    this.draw()
  },
  draw(){
    const {date,all}=this.data
    const visible=this.items.filter(i=>all||s.agendaOccursOn(i,date))
      .map(i=>({id:i.id,date:i.date,title:i.title,start:i.start,end:i.end,location:i.location,note:Array.from(i.note).slice(0,140).join(''),repeat:i.repeat,checked:s.agendaDoneOn(i,date),rule:s.AGENDA_REPEAT_CHOICES.find(x=>x.value===i.repeat).label}))
      .sort((a,b)=>Number(a.checked)-Number(b.checked)|| (all?a.date.localeCompare(b.date):0) ||a.start.localeCompare(b.start))
    this.setData({items:visible.slice(0,this.data.limit),total:visible.length})
  },
  pick(e){this.setData({all:false});this.date(e.detail.value || dataset(e).date || today())},
  move(e){this.setData({all:false});this.date(s.agendaAddDays(this.data.date,+dataset(e).delta))},
  more(){this.setData({limit:this.data.limit+40});this.draw()},
  filter(){this.setData({all:!this.data.all,limit:40});this.draw()},
  add(){this.edit({id:s.newAgendaId(),date:this.data.date,repeat:'none',title:'',note:'',location:'',start:'',end:'',remind:-1})},
  edit(item){
    if(!item)return
    const reminders=s.AGENDA_REMIND_CHOICES.slice()
    if(!reminders.some(r=>r.value===item.remind))reminders.push({value:item.remind,label:s.agendaRemindLabel(item.remind)})
    this.setData({edit:{...item},reminders,remindIndex:reminders.findIndex(r=>r.value===item.remind),repeatIndex:s.AGENDA_REPEAT_CHOICES.findIndex(r=>r.value===item.repeat)})
  },
  openItem(e){this.edit(this.items.find(i=>i.id===dataset(e).id))},
  field(e){
    const key=dataset(e).key,val=e.detail.value
    if(key==='repeat')this.setData({repeatIndex:Number(val),'edit.repeat':s.AGENDA_REPEAT_CHOICES[+val].value})
    else if(key==='remind')this.setData({remindIndex:Number(val),'edit.remind':this.data.reminders[+val].value})
    else this.setData({['edit.'+key]:val})
  },
  clearUntil(){this.setData({'edit.until':''})},
  clearTime(){this.setData({'edit.start':'','edit.end':''})},
  close(){if(!this.data.saving)this.setData({edit:null})},
  toggle(e){
    const item=this.items.find(i=>i.id===dataset(e).id)
    if(!item)return
    const date=this.data.date
    return this.write(s.agendaWithDone(item,date,!s.agendaDoneOn(item,date)))
  },
  save(){
    const item=this.data.edit
    if(!item || !item.title.trim())return toast('请填写日程标题')
    if(!item.date && (item.start || item.repeat!=='none' || item.remind!==-1))return toast('请先选择日程日期')
    if(item.end && (!item.start || item.end<=item.start))return toast('结束时间须晚于开始时间')
    if(item.until && item.repeat!=='none' && item.until<item.date)return toast('结束日期早于开始日期')
    return this.write(item,false,true)
  },
  remove(){
    const item=this.data.edit
    wx.showModal({title:'确认删除日程？',content:item.repeat==='none'?'删除会同步至其他设备。':'整条重复日程及完成记录都会删除。',confirmText:'删除',confirmColor:'#b64343',
      success:r=>{if(r.confirm)this.write(item,true,true)}})
  },
  async write(item,deleted=false,editing=false){
    if(this.data.saving)return
    this.setData({saving:true})
    try{
      await store.save(item,deleted)
      if(editing){
        this.setData({edit:null})
        if(!deleted && item.date){this.setData({all:false});this.date(item.date)}
      }
      this.items=this.items.filter(i=>i.id!==item.id)
      if(!deleted)this.items.push(s.normalizeAgendaItem(item))
      this.draw()
      await this.reload()
    }catch(e){toast(e.message)}
    finally{this.setData({saving:false})}
  }
})
