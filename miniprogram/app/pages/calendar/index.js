const api=require('../../lib/api')
const {page,today}=require('../../lib/ui')
const {normalizeCalendar}=require('../../lib/timetable')
page({
  academicPage:true,
  data:{weeks:[],terms:[],term:0},
  show(){
    if(!api.academic())return
    return this.run(async()=>{
      const option=this.data.terms[this.data.term]
      const raw=(await api.read('/jwxt/calendar',option?{semester:option.value}:{})).parsed
      const cal=normalizeCalendar(raw,0),adjustments=cal.adjustments||[]
      return {terms:raw.semesters||[],term:Math.max(0,(raw.semesters||[]).findIndex(t=>t.value===raw.currentSemester)),
        weeks:cal.weeks.map(w=>({week:w.week,start:w.days[0],end:w.days[6],today:w.days.includes(today()),
          notes:adjustments.filter(a=>w.days.includes(a.date)).map(a=>a.date.slice(5)+' '+(a.note || (a.kind==='off'?'休息':'补 '+a.source+' 的课')))}))}
    })
  },
  change(e){this.setData({term:Number(e.detail.value),weeks:[]});return this.reload()}
})
