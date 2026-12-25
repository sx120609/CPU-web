// Explicit, opt-in preview. No real user or school data, no network or storage.
const {agendaAddDays:add,agendaWeekday} = require('./shared')
const {sequence} = require('./timetable')
module.exports = function example(today) {
  const start = add(today,1-agendaWeekday(today)-7*7)
  const weeks = sequence(18).map(i=>({week:i+1,monday:add(start,7*i)}))
  const courses = [
    [1,1,2,'有机化学','A103','陈老师'],[1,3,4,'大学英语','B204','吴老师'],[1,6,8,'药物分析实验','实验楼 302','林老师'],
    [2,3,4,'生物化学','A206','王老师'],[2,5,6,'药理学','E103','陈老师'],[2,9,10,'药学文献检索','图书馆','杨老师'],
    [3,1,2,'药理学','E103','陈老师'],[3,5,8,'有机化学实验','实验楼 402','刘老师'],
    [4,1,2,'生物化学','A206','王老师'],[4,3,4,'药剂学','D301','郑老师'],[4,7,8,'体育','体育馆','李老师'],
    [5,3,4,'有机化学','A103','陈老师'],[5,5,6,'药剂学','D301','郑老师'],
    [6,1,2,'药事管理学','B305','吴老师','2-16双周']
  ]
  const cells = courses.map(([day,startSlot,endSlot,name,location,teacher,weeks='1-16周'])=>({
    day,bigSlot:Math.ceil(startSlot/2),courses:[{name,teacher,location,startSlot,endSlot,weeks,weekList:[]}]
  }))
  return {parsed:{cells,scope:'semester',currentSemester:'示例学期',currentWeek:'8',weeks:weeks.map(w=>({value:String(w.week)}))},
    calendar:{weeks},exams:[{examTime: add(start,54)+' 14:00-16:00',courseName:'药物分析',location:'A203'}],
    agenda:[{id:'sample01',date:add(start,51),title:'课题组讨论',start:'16:30',end:'17:30',location:'图书馆',repeat:'none',doneDates:[]}]}
}
