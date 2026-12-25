const {page,dayText,today}=require('../../lib/ui')
const {records,tool}=require('../../lib/catalog')
page({
  data:{records,date:'',links:[tool('我的课表','calendar-days','schedule'),tool('日程管理','calendar-check','agenda'),tool('课程点评','book-open-check','courses')]},
  show(){this.setData({date:dayText(today())})}
})
