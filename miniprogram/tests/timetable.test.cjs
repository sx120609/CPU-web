const {test}=require('node:test')
const assert=require('node:assert/strict')
const {runtime,result,login}=require('./runtime.cjs')
const tt=require('../app/lib/timetable')
const s=require('../app/lib/shared')
const {results}=require('../app/lib/records')
const example=()=>require('../app/lib/example')('2026-12-18')
const row=(term,w,d)=>tt.dayItems(term,w,d,[],[])
test('China calendar, even weeks, consecutive slots, cross-year dates and current time',()=>{
  const t=tt.prepare(example())
  assert.equal(t.weeks.length,18)
  assert.equal(t.cal.weeks[7].days[4],'2026-12-18')
  assert.equal(t.cal.weeks[10].monday,'2027-01-04')
  assert.equal(s.agendaChinaClock(Date.parse('2026-12-31T16:01Z')).date,'2027-01-01')
  assert.equal(row(t,8,6).items.length,1)
  assert.equal(row(t,9,6).items.length,0)
  assert.equal(row(t,18,1).items.length,0)
  assert.equal(row(t,8,1).items[2].slot,'第 6–8 节')
  assert.equal(tt.timeLine(t.periods,480),0)
  assert.equal(tt.timeLine(t.periods,480+45),1)
  assert.equal(tt.timeLine(t.periods,750),-1)
  const grid=tt.monthGrid(t,'2026-12-18',[],[])
  assert.equal(grid.length,35)
  assert.equal(grid[0].date,'2026-11-30')
  assert.equal(grid.at(-1).date,'2027-01-03')
  assert.equal(grid.find(d=>d.date==='2026-12-18').count,2)
})
test('Imported edits hide one class, cancel one occurrence or move it to another date',()=>{
  const raw=example(),c=raw.parsed.cells[0].courses[0],key=s.courseEditKey(1,1,c)
  raw.edits={hidden:[key]}
  assert.equal(row(tt.prepare(raw),8,1).items.length,2)
  raw.edits={occurrences:[{key,date:'2026-12-14',cancelled:true}]}
  const t=tt.prepare(raw)
  assert.equal(row(t,8,1).items.length,2)
  assert.equal(row(t,9,1).items.length,3)
  raw.edits={occurrences:[{key,date:'2026-12-14',toDate:'2026-12-20',startSlot:5,endSlot:6,location:'E212'}]}
  const u=tt.prepare(raw)
  assert.equal(row(u,8,1).items.length,2)
  assert.deepEqual(row(u,8,7).items.map(x=>[x.name,x.first,x.last,x.place]),[['有机化学',5,6,'E212']])
  assert.equal(row(u,9,7).items.length,0)
})
test('Holidays keep exams and agenda, swaps use the source week including parity, invalid sources stay unknown',()=>{
  const raw=example()
  raw.calendar.adjustments=[{date:'2026-12-16',kind:'off',note:'校庆'},{date:'2026-12-20',kind:'swap',source:'2026-12-26'},{date:'2026-12-27',kind:'swap',source:'2026-12-19'},{date:'2026-12-15',kind:'swap',source:'2027-12-01'}]
  const t=tt.prepare(raw),exam=tt.exam({examTime:'2026年12月16日 9：30–11：00',courseName:'药剂学'})
  assert.equal(exam.start,'09:30')
  assert.equal(tt.exam({examTime:'2027年2月29日'}),null)
  const day=tt.dayItems(t,8,3,raw.agenda,[exam])
  assert.deepEqual(day.items.map(x=>x.type),['exam','agenda'])
  assert.equal(day.note,'校庆')
  assert.equal(row(t,8,7).items.length,0)
  assert.equal(row(t,9,7).items[0].name,'药事管理学')
  assert.equal(row(t,8,2).known,false)
  raw.parsed.scope='week'
  assert.equal(row(tt.prepare(raw),8,7).known,false)
})
test('Overlaps stay inspectable, priority determines the face of a grouped cell',()=>{
  const items=[[1,2,0],[2,3,4],[3,4,1],[5,6,1]].map(([first,last,priority],i)=>({first,last,priority,name:'课程'+i,type:'course'}))
  const groups=tt.blocks(items)
  assert.deepEqual(groups.map(x=>[x.name,x.extra,x.first,x.last]),[['课程1',2,1,4],['课程3',0,5,6]])
  assert.equal(groups[0].entries.length,3)
})
test('Missing dates do not fabricate course dates or claim unloaded weeks are empty',()=>{
  const raw=example()
  raw.parsed.scope='week'
  raw.parsed.weeks=[{value:'2'},{value:7},{value:-3},{value:'9.5'}]
  raw.parsed.currentWeek='not a number'
  raw.calendar={weeks:[{week:1,monday:'2026-02-30'},null],periods:[{start:'25:00',end:'99:00'}]}
  const t=tt.prepare(raw)
  assert.deepEqual(t.weeks,[2,7])
  assert.equal(t.periods.length,12)
  assert.equal(row(t,2,1).date,'')
  assert.equal(row(t,7,1).known,false)
  assert.throws(()=>tt.prepare({}),/数据不完整/)
})
test('Fetching a term uses the right API, falls back only on unsupported entire-semester requests and omits private metadata',async()=>{
  const env=runtime(),raw=example()
  env.api.login(login(),false)
  Object.assign(raw.parsed,{studentId:'must-not-persist',raw:'must-not-persist',scope:'week'})
  const params=[]
  env.respond(o=>{
    const p=o.url.split('/api')[1]
    params.push([p,{...o.data}])
    if(o.data.week==='all')return result(o,null,4000,422)
    if(p.endsWith('edits'))return result(o,{edits:{hidden:[]}})
    result(o,raw)
  })
  const fetched=await tt.fetchTerm({refresh:true})
  assert.deepEqual(params.slice(0,3),[['/jwxt/schedule',{refresh:'1',week:'all'}],['/jwxt/schedule',{refresh:'1'}],['/jwxt/schedule-edits',{semester:'示例学期'}]])
  assert.ok(!JSON.stringify(fetched).includes('must-not-persist'))
  await assert.rejects(tt.fetchTerm({week:12}),/这一周/)
  await assert.rejects(tt.fetchTerm({semester:'其他学期'}),/其他学期/)
  const grad=await tt.fetchTerm({graduate:true})
  assert.deepEqual(params.at(-2),['/jwxt/graduate-schedule',{}])
  assert.ok(tt.prepare(grad).all)
})
test('Graduate calendars distinguish known dates, estimates and explicitly calibrated Mondays, including extra course weeks',()=>{
  const raw=example()
  raw.parsed.currentSemester='2026-2027学年第一学期'
  raw.calendar=null
  raw.graduate=true
  raw.parsed.cells[0].courses[0].weeks='1-20周'
  const estimate=tt.prepare(raw)
  assert.equal(estimate.cal.source,'estimate')
  assert.equal(estimate.weeks.at(-1),20)
  raw.calendar=tt.anchoredWeeks('2026-09-07',18,'manual')
  const edited=tt.prepare(raw)
  assert.equal(edited.cal.source,'manual')
  assert.equal(edited.cal.weeks[0].monday,'2026-09-07')
  assert.equal(edited.weeks.at(-1),20)
  raw.calendar=null
  raw.parsed.currentSemester='2025-2026学年第一学期'
  assert.equal(tt.prepare(raw).cal.source,'official')
})
test('GPA merges retakes and excludes unfinished grades; room filters respect other bookings',()=>{
  const grades=results('grades',{list:[
    {courseName:'药剂学',score:'55',gpa:0,credits:3},{courseName:'药剂学',score:'90',gpa:4,credits:3},
    {courseName:'药理学',score:'80',gpa:3,credits:2},{courseName:'药化',score:'28',finalWeight:'70%',final:'0',credits:2}]})
  assert.equal(grades.rows.at(-1).value,'待出分')
  assert.deepEqual(grades.stats,[['课程记录',4],['计入学分','5'],['加权绩点','3.60']])
  const info={slots:[{periods:'1–2'},{periods:'3–4'}],rooms:[{name:'甲',states:['','课程']},{name:'乙',states:['借用','']},{name:'丙',states:[]}]}
  assert.deepEqual(results('free-rooms',info,0).rows.map(i=>i.name),['甲'])
  assert.deepEqual(results('free-rooms',info,1).rows.map(i=>i.name),['乙'])
})
test('Buildings with their own bells keep the real times through edits and joined rows',()=>{
  const raw=example()
  const periods=s.smallSlots.map(p=>({id:p.no,start:p.start,end:p.end}))
  Object.assign(periods[2],{start:'10:00',end:'10:45'});Object.assign(periods[3],{start:'10:55',end:'11:40'})
  const course=(startSlot,endSlot,location,more)=>({name:'药物化学',weeks:'全部周',weekList:[],startSlot,endSlot,location,...more})
  const served={customStartTime:'10:00',customEndTime:'11:40',bells:periods.slice(2,4)}
  raw.parsed.buildingBells=[{rooms:'^[A-C]\\d{3}(?!\\d)',periods,shifted:[3,4]}]
  raw.parsed.cells=[
    {day:1,bigSlot:1,courses:[course(1,2,'B211')]},{day:1,bigSlot:2,courses:[course(3,4,'B211',served)]},
    {day:2,bigSlot:2,courses:[course(3,4,'B211',served)]}]
  const key=s.courseEditKey(2,2,raw.parsed.cells[2].courses[0])
  raw.edits={hidden:[key],custom:[{id:'x',sourceKey:key,day:2,bigSlot:2,course:course(3,4,'D109')}]}
  const t=tt.prepare(raw),look=d=>row(t,8,d).items.map(x=>[x.slot,x.start,x.end])
  assert.deepEqual(look(1),[['第 1–4 节','08:00','11:40']])
  assert.deepEqual(look(2),[['第 3–4 节','09:55','11:35']])
})
