const Moments=(()=>{
 const scenes=[
 ['早八的闹钟','出门时才发现，室友还在睡。宿舍离教学楼有点远。',['留张纸条，带上两人的课本','阿程好感 +1','你给后排留了一个座位。下课时，桌角多了一盒牛奶。','bond',1],['先去占座，顺便整理知识点','当前课程知识 +6','老师在黑板上画的那张图，终于能自己画出来了。','study']],
 ['食堂拼桌','食堂坐满了人，小满端着饭盘找空位。你身边正好还有一把椅子。',['请她坐下聊聊开店','小满好感 +1','她拿出手机，给你看自己第一次进货的清单。','bond',0],['拼桌做一次食堂客流小调查','市场营销知识 +6','原来快到整点的时候，窗口前会突然排起长队。','marketing']],
 ['操场的流星雨','乔乔正为今晚的观星活动发愁，云层遮住了半边天空。',['一起排练雨天备用节目','乔乔好感 +1','第一颗星星露出来时，大家正在做星座卡片。','bond',2],['给参加活动的人画引路牌','声誉 +2','拐角处的手绘路牌比空中的星星更醒目。','rep']],
 ['跳蚤市场','一本旧课本里夹着两张电影票。摊主正忙着给同学找零。',['帮忙照看一会儿摊位','兼职收入 ¥35','临走前你把票还给了摊主。她把今天的第一笔收入分给了你。','cash'],['和室友一起找课本的主人','阿程好感 +1','原来是学长留下的纪念票。你们三个人聊了好久。','bond',1]],
 ['雨天的小店','下课时突然落雨，半条街的同学都挤到了屋檐下。',['帮大家借几把伞','声誉 +2','傍晚，伞架上多了一张认真写的感谢卡。','rep'],['记录下雨时经过的人数','市场营销知识 +6','你在手账里给雨天单独留了一页。','marketing']],
 ['校庆招募','校庆志愿者还缺几个人，乔乔把报名链接发给了你。',['和乔乔一起排接待班次','乔乔好感 +1','你们在迎新牌后面写下了自己的名字。','bond',2],['替学院拍一组校园照片','摄影补贴 ¥35','几天后，这组照片被贴在了学院走廊。','cash']],
 ['灯还亮着','自习室快关门了。小满正在核对一份算了三遍的账。',['和她一起找差额','小满好感 +1','终于找到了，是同一笔进货被记了两次。','bond',0],['整理错题发进学习群','当前课程知识 +6','同学在下面补了一条更简洁的解法。','study']],
 ['迎新义卖','宣传板上只剩下一格空白，学弟问你要写点什么。',['公开每一笔义卖去向','声誉 +2','有人特意绕回来，把表格拍下来发给了朋友。','rep'],['介绍最受欢迎的三个摊位','市场营销知识 +6','卖得最快的东西，原来都能一句话讲清用途。','marketing']]
 ];
 function trigger(s,rng){
  let l=s.life;if(s.day>2&&rng()>.64){l.scene=-1;return}
  let n=Math.floor(rng()*scenes.length);if(n===l.lastScene)n=(n+1)%scenes.length;l.lastScene=n;l.scene=n;
 }
 function link(){let x=scenes[s.life.scene];return x?button('chance','今日偶遇 · '+x[0]+'　›','','letterhead'):''}
 function open(){
  let x=scenes[s.life.scene];if(!x)return;
  pop('校园偶遇 · '+x[0],'<p class="question">'+x[1]+'</p>'+x.slice(2).map((a,i)=>button('respond',a[0]+'<small>'+a[1]+'</small>',i,'opt')).join('')+'<small>可以稍后在「成长」里决定，今天结束时失效。</small>')
 }
 function choose(i){
  let x=scenes[s.life.scene],a=x?.[2+i];if(!a)return;
  let k=a[3];s.life.scene=-1;
  if(k==='bond')s.life.bond[a[4]]=Math.min(10,s.life.bond[a[4]]+1);
  if(k==='cash')s.cash+=35;
  if(k==='rep')s.rep=Math.min(100,s.rep+2);
  if(k==='study'||k==='marketing'){let n=k==='study'?s.lesson:3;s.knowledge[n]=Math.min(999,s.knowledge[n]+6)}
  Engine.log(s,x[0]+' · '+a[0]+'。'+a[1]);render();
  pop(x[0],'<p>'+a[2]+'</p>'+notice(a[1]+'（好感度上限 10，声誉上限 100）')+button('done','记进校园日记','','primary'))
 }
 function hint(q){
  if(s.paper||s.knowledge[q.course]<20)return '';
  let l=s.life;if(l.hintDay===s.day)return l.hintId===q.id?notice('课堂笔记 · 可以排除选项 '+('ABC'[(q.correct+1+q.id%2)%3])+'。'):'<small>今天已查过课堂笔记，明天再用。</small>';
  return button('hint',icon('book')+'　翻课堂笔记 · 排除一项','','plain')
 }
 function handle(k,i){
  if(k==='chance'){open();return true}
  if(k==='respond'){choose(i);return true}
  if(k==='hint'){let q=QUESTIONS[s.activeQuiz];if(q&&!s.paper&&s.knowledge[q.course]>=20&&s.life.hintDay!==s.day){s.life.hintId=q.id;s.life.hintDay=s.day;save();quiz()}return true}
  return false
 }
 return {trigger,link,hint,handle}
})();
