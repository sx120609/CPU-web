function tool(title,icon,page,kind,note) {return {title,icon,page,kind:kind||'',note:note||''}}
const records=[
  tool('成绩查询','chart-column','record','grades','成绩明细与加权绩点'),
  tool('考试安排','file-check-2','record','exams','时间、考场与座位'),
  tool('空教室','door-open','record','free-rooms','按日期和节次找教室'),
  tool('教学周历','calendar-range','calendar'),
  tool('期中成绩','clipboard-list','record','midterm-grades'),
  tool('学业进度','chart-column','record','progress'),
  tool('培养方案','scroll-text','record','pyfa'),
  tool('等级考试','badge-check','record','level-exams'),
  tool('学期课程','book-open','record','term-courses'),
  tool('教材查询','library','record','textbooks')
]
const quick=[
  tool('校园公告','megaphone','feed','announce'),records[0],records[1],records[2],
  tool('我的日程','calendar-check','agenda'),tool('电费查询','zap','electricity'),tool('部门联系','contact','contacts'),tool('失物招领','backpack','lost')
]
const campus=[quick[5],quick[6],quick[7],records[2],quick[4],records[3],tool('共享课表','share-2','share'),tool('课程点评','book-open-check','courses')]
const community=[quick[0],tool('校园论坛','messages-square','feed','forum'),tool('二手交流','arrow-left-right','feed','market'),tool('消息中心','bell','messages')]
const mine=[quick[4],community[3],campus[6],tool('显示与缓存','settings-2','settings')]
const info=[tool('隐私政策','shield-check','legal','privacy'),tool('用户协议','file-text','legal','terms'),tool('社区治理规则','scroll-text','legal','community-rules'),tool('关于药大拾间','circle-help','legal','about')]
const {plain,shortTime}=require('./ui')
function topic(t) {
  return {id:t.id,title:t.title || '校园动态',summary:plain(t.content).slice(0,110),
    from:t.board && t.board.name || '校园',when:shortTime(t.createdAt)}
}
module.exports={records,quick,campus,community,mine,info,topic,tool}
