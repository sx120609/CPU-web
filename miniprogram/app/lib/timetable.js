const s = require('./shared')
const api = require('./api')
const {week: weekdays} = require('./ui')
const add = s.agendaAddDays
const sequence = n => Array.from({length:n},(_,i)=>i)
const pad = n => ('0'+n).slice(-2)
const dateLabel = date => date ? Number(date.slice(5,7))+'/'+Number(date.slice(-2)) : ''
function normalizeCalendar(raw, total) {
  if (!raw || !Array.isArray(raw.weeks)) return {weeks:[],adjustments:[]}
  const byWeek = new Map()
  for (const w of raw.weeks) {
    const week = w && Number(w.week)
    if (!Number.isInteger(week) || week<1 || week>64 || byWeek.has(week)) continue
    const anchors = Array.isArray(w.days) ? w.days.slice(0,7).map(v=>s.agendaDayNumber(v)===null?'':v) : []
    let days = s.normalizeCalendarWeekDays(anchors)
    if (!days[0] && s.agendaWeekday(w.monday)===1) days = sequence(7).map(i=>add(w.monday,i))
    if (days.length===7 && s.agendaWeekday(days[0])===1) byWeek.set(week,{week,monday:days[0],sunday:days[6],days})
  }
  const weeks=Array.from(byWeek.values()).sort((a,b)=>a.week-b.week)
  const adjustments=(Array.isArray(raw.adjustments)?raw.adjustments:[]).filter(a=>a && (a.kind==='off'||a.kind==='swap') && s.agendaDayNumber(a.date)!==null)
  return s.extendCalendarWeeks({...raw,weeks,adjustments},total)
}
function anchoredWeeks(start,count,source) {
  return {source,semesterStart:start,semesterEnd:add(start,count*7-1),
    weeks:sequence(count).map(i=>({week:i+1,monday:add(start,i*7)}))}
}
function graduateCalendar(data,total) {
  const official=s.officialGraduateSemesterCalendarFor(data.currentSemester)
  if(official)return anchoredWeeks(official.start,Math.max(total,official.weeks),'official')
  const descriptor=s.parseSemesterDescriptor(data.currentSemester)
  if(!descriptor)return null
  return anchoredWeeks(s.semesterAnchorMonday(descriptor),total,'estimate')
}
function prepare(snapshot) {
  const {parsed,calendar,edits,graduate} = snapshot
  if (!parsed || !Array.isArray(parsed.cells) || !parsed.currentSemester) throw Error('课表数据不完整，请重新同步')
  const validWeek = n=>Number.isInteger(n) && n>0 && n<=64
  const options = (parsed.weeks || []).map(i=>+i.value).filter(validWeek)
  const current = [+parsed.currentWeek,Number(calendar && calendar.currentWeek), ...options, 1].find(validWeek)
  let total = Math.max(...options,current)
  if(parsed.scope==='semester' || graduate){
    for(const cell of parsed.cells)for(const c of cell.courses){
      for(const i of s.normalizedCourseWeekList(c))if(validWeek(i))total=Math.max(total,i)
    }
  }
  let cal = normalizeCalendar(calendar,total)
  if(!cal.weeks.length && graduate) cal=normalizeCalendar(graduateCalendar(parsed,total),total)
  const weeks = [...new Set(options.concat(cal.weeks.map(w=>w.week),current))].sort((a,b)=>a-b)
  if (!weeks.length) weeks.push(total)
  const periods = Array.isArray(cal.periods) && cal.periods.length && cal.periods.length<=48 && cal.periods.every((p,i)=>
    p && (p.id==null || Number(p.id)===i+1) && s.agendaClockMinutes(p.start)!==null &&
    s.agendaClockMinutes(p.end)>s.agendaClockMinutes(p.start)) ?
    cal.periods.map((p,i)=>({no:i+1,start:p.start,end:p.end})) : s.smallSlots
  const changes = s.normalizeScheduleEditsState(edits)
  const edited = s.editedScheduleCells(parsed,changes)
  const cells = s.withBuildingBells(s.applyOccurrenceChanges(edited,changes.occurrences,cal.weeks),parsed.buildingBells)
  const terms = (parsed.semesters || []).filter(t=>t.value)
  if (!terms.some(t=>t.value===parsed.currentSemester)) terms.unshift({label:parsed.currentSemester,value:parsed.currentSemester})
  return {cal,weeks,periods,cells,terms,semester:parsed.currentSemester, current,
    all:parsed.scope === 'semester' || !!graduate, unscheduled:parsed.unscheduled || [], priority:s.normalizeSchedulePriority(edits && edits.priority) || {}}
}
function color(key) {
  let h = 0
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return h % 8
}
function courses(term,week,day) {
  const result = []
  const max = term.periods.length
  for (const cell of term.cells) {
    if (cell.day !== day) continue
    for (const c of cell.courses) {
      if (!s.courseMatchesWeek(c,week)) continue
      const a = Math.min(max,Math.max(1,cell.bigSlot*2-1))
      const b = Math.min(max,a+1)
      let first = Math.min(max,Math.max(1,Number(c.startSlot) || a))
      let last = Math.min(max,Math.max(first,Number(c.endSlot) || b))
      if (last < a || first > b) { first=a; last=b }
      const key = [c.name,c.location,c.teacher,c.weeks,c.customId,c.bells ? '' : c.customStartTime].join('|')
      result.push({key,first,last,name:c.name,teacher:c.teacher || '',place:c.location || '',weeks:c.weeks || '',
        start:c.customStartTime, end:c.customEndTime, note:s.noteFromCourse(c), tone:color(c.name),type:'course',
        priority:Number(term.priority[s.schedulePriorityKey(c.name)]) || 0})
    }
  }
  const merged = []
  for (const c of result.sort((a,b)=>a.first-b.first || a.last-b.last)) {
    const prev = merged.find(x=>x.key===c.key && x.last+1>=c.first)
    if (prev) {
      if (c.last > prev.last) { prev.last=c.last; prev.end=c.end }
    }
    else merged.push(c)
  }
  return merged.map(c=>({...c,start:c.start || term.periods[c.first-1].start,end:c.end || term.periods[c.last-1].end,
    slot:'第 '+c.first+(c.last!==c.first?'–'+c.last:'')+' 节'}))
}
function exam(row) {
  const raw = String(row.examTime || '')
  const match = raw.match(/(20\d\d)[年.\/-](\d{1,2})[月.\/-](\d{1,2})/)
  if (!match) return null
  const date = match[1]+'-'+pad(match[2])+'-'+pad(match[3])
  if (s.agendaDayNumber(date)===null) return null
  const times = (raw.match(/\d{1,2}[:：]\d{2}/g)||[]).map(t=>t.replace('：',':').padStart(5,'0'))
  return {date,name:row.courseName,start:times[0] || '',end:times[1] || '',place:row.location || '',
    note:[row.examName,row.seat ? '座位 '+row.seat : '',raw].filter(Boolean).join(' · '),type:'exam',tone:8,slot:'考试'}
}
function dayItems(term,week,day,agenda,exams) {
  const w = term.cal.weeks.find(v=>v.week===week)
  const date = w ? w.days[day-1] : ''
  const adj = date && (term.cal.adjustments||[]).find(a=>a.date===date)
  const swapped = adj && adj.kind==='swap' ? s.weekdayOf(adj.source,term.cal.weeks) : null
  const source = swapped || {week,day}
  const known = adj && adj.kind==='off' ? true :
    !(adj && adj.kind==='swap' && !swapped) && (term.all || source.week === term.current)
  const items = known && (!adj || (adj.kind==='swap' && swapped)) ? courses(term,source.week,source.day) : []
  if (date) {
    for (const e of exams) if (e.date === date) items.push(e)
    for (const a of agenda) if (s.agendaOccursOn(a,date)) items.push({type:'agenda',tone:9,name:a.title,start:a.start,end:a.end,
      place:a.location,note:a.note,done:s.agendaDoneOn(a,date),id:a.id,slot:'日程'})
  }
  items.sort((a,b)=>String(a.start).localeCompare(String(b.start)) || (b.priority||0)-(a.priority||0))
  return {date,day,week,weekday:weekdays[day-1],number:date ? Number(date.slice(-2)) : '',known,items,
    adj:adj ? (adj.kind==='off'?'休':'补'):'',note:adj ? adj.note || (adj.kind==='off'?'当天停课':swapped?'补 '+adj.source+' 的课':'待确认补课来源') : ''}
}
function monthGrid(term,selected,agenda,exams) {
  if (!selected) return []
  const first = selected.slice(0,7)+'-01'
  const [y,m] = first.split('-').map(Number)
  const start = 1-s.agendaWeekday(first)
  const count = Math.ceil((new Date(Date.UTC(y,m,0)).getUTCDate()-start)/7)*7
  return sequence(count).map(i=>{
    const date = add(first,i+start)
    const ref = s.weekdayOf(date,term.cal.weeks)
    const d = ref && dayItems(term,ref.week,ref.day,agenda,exams)
    const items = d ? d.items : []
    return {date,number:Number(date.slice(-2)),dim:date.slice(0,7)!==selected.slice(0,7), disabled:!d,unknown:!!d && !d.known,
      adj:d && d.adj, labels:items.slice(0,3).map((item,index)=>({index,tone:item.tone,name:item.name})),count:items.length}
  })
}
// A group represents a connected set of overlapping periods. On a small
// screen keep the names legible and let a tap reveal every meeting.
function blocks(items) {
  const groups=[]
  for (const c of items.filter(x=>x.type==='course').sort((a,b)=>a.first-b.first || b.priority-a.priority)) {
    const g=groups[groups.length-1]
    if (!g || g.last<c.first) groups.push({first:c.first,last:c.last,entries:[c]})
    else { g.last=Math.max(g.last,c.last); g.entries.push(c) }
  }
  return groups.map(g=>{
    const c=g.entries.slice().sort((a,b)=>b.priority-a.priority)[0]
    return {...g,name:c.name,place:c.place,tone:c.tone,teacher:c.teacher,extra:g.entries.length-1}
  })
}
function timeLine(periods,now) {
  for (let i=0;i<periods.length;i++) {
    const a=s.agendaClockMinutes(periods[i].start),b=s.agendaClockMinutes(periods[i].end)
    if (a!==null && b>a && now>=a && now<=b) return i+(now-a)/(b-a)
  }
  return -1
}
async function fetchTerm({semester,graduate,refresh,week}={}) {
  const params = {}
  if (semester) params.semester=semester
  if (refresh) params.refresh='1'
  if (!graduate) params.week=week ? String(week) : 'all'
  const route=graduate?'/jwxt/graduate-schedule':'/jwxt/schedule'
  let result
  try {result=await api.read(route,params,{timeout:60000})}
  catch(e) {
    if (params.week!=='all' || ![400,422].includes(e.status)) throw e
    delete params.week
    result=await api.read(route,params,{timeout:60000})
  }
  const p = result && result.parsed
  if (!p || !p.currentSemester || !Array.isArray(p.cells)) throw Error('暂时取不到有效课表')
  if (semester && p.currentSemester!==semester) throw Error('教务返回了其他学期的数据')
  if (week && p.scope!=='semester' && !graduate && +p.currentWeek!==+week) throw Error('暂时取不到这一周的课表')
  const {edits}=await api.read('/jwxt/schedule-edits',{semester:p.currentSemester})
  // Deliberately omit raw upstream metadata, account and student identifiers.
  const {cells,semesters,weeks,currentSemester,currentWeek,unscheduled,scope,buildingBells}=p
  const parsed={cells,semesters,weeks,currentSemester,currentWeek,unscheduled,scope,buildingBells}
  const cal=result.calendar
  const calendar=cal && {weeks:cal.weeks,periods:cal.periods,adjustments:cal.adjustments,currentWeek:cal.currentWeek,semesterStart:cal.semesterStart,semesterEnd:cal.semesterEnd}
  return {parsed,calendar,edits,graduate:!!graduate,stale:!!result.stale,syncedAt:result.syncedAt}
}
module.exports = {anchoredWeeks,prepare,fetchTerm,dayItems,blocks,monthGrid,timeLine,exam,dateLabel,sequence,normalizeCalendar}
