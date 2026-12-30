const Phone=(()=>{
 const days=['周一','周二','周三','周四','周五','周六','周日'];
 const today=()=> (s.day-1)%7;
 const now=()=>days[today()]+'　'+String(s.hour).padStart(2,'0')+':00';
 const apps=[['friends','消息','messages'],['book','课表','sched'],['diary','校园墙','wall'],['coin','校园卡','wallet'],['compass','校车','bus'],['sprout','状态','well'],['star','同学互动','duel'],['credit','方向','choosePath'],['dorm','宿舍','myHome'],['box','存档','files'],['hall','成长','road'],['wide','全屏','wide']];
 const avatars=i=>Cast.face(i);
 const back=()=>button('phone',icon('left')+'  返回手机','','backphone');
 const contact=(i)=>['小满','阿程','乔乔'][i];
 const sid=i=>key+'.manual.'+i;
 function home(){
  let i=s.plus.plan[today()],n=i<0?'今天自由安排':COURSES[i];
  pop('校园手机','<div class="handset" style="background-image:linear-gradient(#0a263455,#163b2e19 36%,#081e18b8),url('+ASSETS.gate+')"><div class="status"><b>CPUlife　·　'+days[today()]+'</b><span>'+icon('energy')+' 体力 '+s.energy+'%</span></div><div class="bigtime">'+String(s.hour).padStart(2,'0')+':00</div><div class="pdate">'+NX.curr()+'　'+$('weather').textContent+'</div><button class="nextplan" data-cmd="sched">'+icon('book')+'<span><small>今日课表</small><b>'+n+'</b></span>'+icon('right')+'</button><div class="apps">'+apps.map(([k,t,cmd],j)=>button(cmd,'<span>'+icon(k)+'</span>'+t,'','appIcon color'+j+(j===0&&Youth.next()>=0?' unread':''))).join('')+'</div><span class="homebar"></span></div>')
 }
 function messages(){
  let l=s.life;
  pop('消息 · 校园联系人','<small>游戏内角色消息，角色会随时段换地点。</small>'+Five.postLink(true)+Youth.link()+button('journal','四年手记 · 查看收藏')+button('cast','人物画册 · 查看立绘',4)+Life.peers.map((n,i)=>button('thread',avatars(i)+'<span><b>'+n+'</b><small>'+Park.whereabouts(i)+' · 好感度 '+l.bond[i]+' / 10</small></span>'+icon('right'),i,'friendRow')).join('')+button('clubs','社团群 · '+(Life.clubs[l.club]||'百团招新'))+button('post','明信片收件箱 · '+l.cards.length+'/8')+back())
 }
 const greetings=['先看你想走哪条路。读研也好，做公益也好，不开店一样可以毕业。','给自己留个休息的下午吧，作业不会跑掉的。','有空来看看社团活动吗？第一次参加就能领到校庆纪念衫。'];
 const reply=['把项目具体拆成小目标，今天先做完一件就好。','复习累了就休息一下，明天再来一起练习。','下次社团活动我给你留个位置！'];
 function thread(i){
  let contacted=s.plus.metHere[i]===s.day;
  pop(contact(i)+' · 对话','<div class="chat"><small>'+now()+'</small><div>'+avatars(i)+'<p>我现在在'+Park.whereabouts(i)+'。'+greetings[i]+'</p></div>'+
  (contacted?'<div class="sent"><p>最近有点忙，能给我加个油吗？</p></div><div>'+avatars(i)+'<p>'+reply[i]+'</p></div>':'')+'</div>'+
  (contacted?notice('收到鼓励 · 心情 +4'):button('greet','发消息请对方给我加油',i,'primary'))+
  Letters42.link(i)+Youth.link(i)+Youth.history(i)+button('peer','约见'+contact(i)+' · 推进好友剧情',i)+button('trip','前往'+Park.whereabouts(i),Park.friend(i,s.hour))+button('messages','回到消息列表')) 

 }
 function sched(){
  let p=s.plus;
  pop('一周课表','<p class="muted">这是你的每周自习计划。点击任意一天可以修改课程，实际上课才消耗时间和体力。</p>'+days.map((d,i)=>button('editPlan','<b>'+d+(today()===i?' · 今天':'')+'</b><span>'+(COURSES[p.plan[i]]||'自由活动')+'　›</span>',i,'goalLine '+(i===today()?'passed':''))).join('')+(p.plan[today()]>=0?button('attend','去上'+COURSES[p.plan[today()]],p.plan[today()],'primary'):button('zoneGo','去湖边走走','park','primary'))+back())
 }
 function wall(){
  let p=s.plus;
  pop('校园墙 · 校内动态','<small>第 '+s.day+' 天的游戏动态 · 离线模拟</small>'+
  '<div class="postItem"><b>学生会 · '+(Park.eventDay()?Park.festival():'下场校园活动')+'</b><p>'+(Park.eventDay()?'今天见！参加活动可积累声誉。':'第 '+(s.day+3-s.day%3)+' 天有新活动，一起去看看吧。')+'</p>'+(Park.eventDay()&&p.festival!==s.day?button('fest','查看活动','','plain'):'')+'</div>'+
   '<div class="postItem"><b>社区志愿队 · 今日招募</b><p>体育馆还缺人手，能来帮忙吗？</p>'+button('trip','去体育馆',3,'plain')+'</div>'+
   '<div class="postItem"><b>经管学习互助组</b><p>今晚大家一起整理课堂笔记。分享笔记能积累声誉，每天一次。</p>'+(p.posts.includes(s.day)?'<small>已分享 · 声誉 +1</small>':button('shareNote','分享笔记 · 1 小时','','plain'))+'</div>'+back())
 }
 function wallet(){
  let log=s.plus.moneyLog,plus=0,less=0;
  for(let [d,h,v] of log)if(d===s.day)v>0?plus+=v:less-=v;
  pop('校园卡 · 资金流水','<div class="moneyCard"><small>CPUlife　校园模拟账户</small><strong>'+money(s.cash)+'</strong><span>今日入账 '+money(plus)+'　支出 '+money(less)+'</span></div>'+
  sub('最近 40 次余额变动')+'<small>同一次行动的奖励和费用合并记录。仅统计本版记录的变动。</small>'+
  (log.length?log.map(([d,h,v,t])=>'<div class="cashLine"><div><small>第 '+d+' 天 · '+h+':00</small>'+escapeText(t)+'</div><b class="'+(v>0?'green':'amber')+'">'+(v>0?'+':'')+money(v)+'</b></div>').join(''):notice('还没有流水，第一笔上课奖励会出现在这里。'))+back())
 }
 function well(){
  let p=s.plus;
  pop('今日状态',mini([['心情',p.mood+'/100'],['健康',p.health+'/100'],['压力',p.stress+'/100'],['体力',s.energy+'/100']])+notice('压力达 70，次日少恢复 12 体力。健康达 75，睡醒多恢复 5 体力。心情达 90，湖边散步多恢复 6 体力。')+button('trip','去田径场锻炼',1)+button('trip','湖边散步缓解压力',2)+button('go','回宿舍小憩','dorm')+back())
 }
 function bus(){
  pop('校内出行','<img class="cover" src="'+Frames.photo(s.hour>=18?39:36)+'" alt="校园巴士"><small>校车免费，到站后可步行前往目的地。骑行可加快地图移动速度。</small>'+button('cycle',s.plus.bike?'骑行中 · 改为步行':'使用校园单车 · 1.8 倍速度')+button('zoneGo','校车 · 教学区','campus')+button('zoneGo','校车 · 湖畔区','park')+sub('湖畔区站点')+'<div class="pairs">'+Park.spots.map((z,i)=>button('toStop',z,i)).join('')+'</div>'+back())
 }
 function files(){
  pop('存档管理','<small>自动存档会跟随当前游戏。下方是三份独立的手动快照。</small>'+Five.packLinks()+[1,2,3].map(i=>{
   let a=loadSlot(sid(i));return '<div class="unitCard"><div class="lineapart"><b>存档 '+i+'</b><small>'+(a?escapeText(a.nickname||'同学')+' · 第 '+a.day+' 天':'空位置')+'</small></div>'+(a?'<small>'+Life.years[a.life.year]+' / '+Track.name(a)+' / '+a.credits+' 学分</small>':'')+'<div class="btnrow">'+button('writeSlot',a?'覆盖':'保存',i)+(a?button('readSlot','读取',i):'')+'</div></div>'}).join('')+button('settings','设置与导入导出')+back())
 }
 async function wide(){
  if(modal.open)modal.close();
  try{if(document.fullscreenElement)await document.exitFullscreen();else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();else throw Error()}catch{toast('此浏览器未提供网页全屏，可横屏使用。')}
 }
 function handle(k,arg,i){
   switch(k){
    case 'phone':home();break;
    case 'messages':messages();break;
    case 'thread':thread(i);break;
    case 'greet':if(s.plus.metHere[i]!==s.day){s.plus.metHere[i]=s.day;NX.stats(s,4);NX.note('收到'+contact(i)+'的鼓励，心情 +4。')}thread(i);break;
    case 'sched':sched();break;
    case 'editPlan':pop('安排'+days[i],COURSES.concat(['自由活动']).map((n,j)=>button('planSet',n,(COURSES.length+1)*i+j,(j===COURSES.length?-1:j)===s.plus.plan[i]?'chosen':'')).join('')+button('sched','返回课表'));break;
    case 'planSet':{let m=COURSES.length+1;s.plus.plan[Math.floor(i/m)]=i%m===m-1?-1:i%m;}save();sched();break;
    case 'wallet':wallet();break;
    case 'wall':wall();break;
    case 'shareNote':if(!s.plus.posts.includes(s.day)&&NX.spend(1,0)){s.plus.posts.push(s.day);s.plus.posts=s.plus.posts.slice(-10);s.rep=Math.min(100,s.rep+1);NX.note('在学习互助组分享笔记，声誉 +1。');wall()}break;
    case 'bus':bus();break;
    case 'zoneGo':Frames.bus(arg);break;
    case 'toStop':Frames.bus('park',i);break;
    case 'cycle':s.plus.bike=!s.plus.bike;render();bus();Frames.ride();break;
    case 'well':well();break;
    case 'myHome':travel('dorm');break;
    case 'furnish':Room.editor();break;
    case 'files':files();break;
    case 'writeSlot':if(loadSlot(sid(i)))pop('覆盖存档 '+i+'？','原来的这一份手动存档将被替换。'+button('commitSlot','确认覆盖',i,'danger')+button('files','返回'));else if(save(sid(i)))files();else toast('浏览器不让保存进度。');break;
    case 'commitSlot':if(save(sid(i)))files();else toast('浏览器不让保存进度。');break;
    case 'readSlot':confirmLoad(loadSlot(sid(i)));break;
    case 'wide':wide();break;
    default:return false
   }return true
 }
 return {handle}
})();
