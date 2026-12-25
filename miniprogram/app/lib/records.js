const s=require('./shared')
const meta=(...fields)=>fields.filter(v=>v!=null && v!=='').join(' · ')
const label=(prefix,v)=>v==null || v===''?'':prefix+v
const unit=(v,text)=>v==null?'':v+text
const point=n=>Number.isFinite(n)?String(+n.toFixed(2)):'—'
function results(kind,r,index=0) {
  let list=r.list||[],stats=[],hint='',slots=[]
  if(kind==='free-rooms'){
    slots=(r.slots||[]).map(item=>[item.periods+' 节',item.start+'–'+item.end].join('  '))
    list=(r.rooms||[]).filter(room=>room.states[index]==='')
    hint='仅列出所选节次没有排课或借用记录的教室。'
  } else if(kind==='progress'){
    const t=r.totals||{}
    stats=[['已修必修',t.earnedMust],['已修选修',t.earnedOpt],['待修学分',point(t.leftMust+t.leftOpt)]]
    list=[...(r.uncompleted||[]),...(r.completed||[])]
  } else if(kind==='grades' && list.length) {
    const g=s.transcriptGradeStats(list)
    stats=[['课程记录',list.length],['计入学分',point(g.credits)],['加权绩点',g.credits ? g.gpa.toFixed(2) : '—']]
    hint='按药大拾间的成绩单规则计算，合并重修记录，排除未出总评的课程。'
  } else if(kind==='exams' && r.classSchedule && !r.classSchedule.class) {
    hint='学校还发布了按班级安排的考试。请在原客户端选定行政班后刷新，避免漏看。'
  }
  const rows=list.map((x,i)=>{
    let name=x.courseName,subtitle='',value='',detail=''
    if(kind==='grades' || kind==='midterm-grades'){
      value=kind==='grades'&&s.isPendingFinalGrade(x)?'待出分':(x.score != null && x.score!=='' ? String(x.score) : (x.midterm != null && x.midterm!=='' ? String(x.midterm) : '—'))
      subtitle=meta(x.semester,x.courseAttr || x.courseNature,unit(x.credits,' 学分'))
      detail=meta(label('平时 ',x.usual),label('期中 ',x.midterm),label('期末 ',x.final),label('绩点 ',x.gpa),x.teacher,x.remark)
    } else if(kind==='exams'){
      subtitle=x.examTime || '时间待公布'
      detail=meta(x.location,label('座位 ',x.seat),x.examName || x.examType)
    } else if(kind==='free-rooms'){
      name=x.name;value=unit(x.seats,' 座');subtitle=meta(x.building,x.type)
      detail='空闲节次　'+r.slots.filter((_,idx)=>x.states[idx]==='').map(p=>p.periods).join('、')
    } else if(kind==='pyfa' || kind==='progress'){
      subtitle=meta(x.semester,x.attr,x.examMethod,unit(x.credits,' 学分'),unit(x.hours,' 学时'))
      detail=meta(x.courseCode,x.unit)
      if(kind==='progress')value=x.passed?'已修':'待修'
    } else if(kind==='level-exams'){
      name=meta(x.name,x.subject);value=meta(x.score,x.grade);subtitle=meta(x.date,x.level);detail=meta(label('笔试 ',x.written),label('实操 ',x.practical),x.note)
    } else if(kind==='term-courses'){
      subtitle=meta(x.teacher,x.department,unit(x.credits,' 学分'));detail=(x.sessions||[]).join(' · ')
    } else if(kind==='textbooks'){
      name=x.title;value=unit(x.price,' 元');subtitle=meta(x.courseName,x.teacher);detail=meta(x.author,x.publisher,x.edition,label('ISBN ',x.isbn))
    }
    return {id:i,name:name||'暂无名称',subtitle,detail,value}
  })
  return {stats,hint,slots,rows}
}
module.exports={results}
