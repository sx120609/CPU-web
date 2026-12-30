const Youth=(()=>{
 function blank(){
  return {zoom:100,theme:0,branch:false,days:0,net:0,branchDay:0,queueDay:0,served:0,orders:[],todayGain:0,notes:[],visits:0}
 }
 function restore(a,b){
  let p=a.youth,o=b.youth||{};
  for(let [key,min,max] of [['zoom',100,185],['theme',0,2],['days',0,a.day],['branchDay',0,a.day],['queueDay',0,a.day],['served',0,3],['net',-1e8,1e9],['todayGain',0,1e7],['visits',0,1023]]){
    if(Number.isInteger(o[key])&&o[key]>=min&&o[key]<=max)p[key]=o[key]
  }
  p.branch=a.open&&o.branch===true&&a.shopLevel>=3;
  if(Array.isArray(o.orders)&&o.orders.length===3&&o.orders.every(i=>Number.isInteger(i)&&i>=0&&i<=3))p.orders=o.orders.slice();
  const seen=new Set();
  if(Array.isArray(o.notes))for(let entry of o.notes.slice(-60)){
    if(!Array.isArray(entry)||entry.length!==4||!entry.every(Number.isInteger))continue;
    let [id,c,d,y]=entry;
    if(id>=0&&id<events.length&&c>=0&&c<=2&&d>=1&&d<=a.day&&y>=0&&y<=4&&!seen.has(id)&&!p.notes.some(r=>r[2]===d)){seen.add(id);p.notes.push(entry.slice())}
  }
 }
 // 四学年的来信，分别对应好友、场景、标题、邀请、回应和纪念物
 const events=[
  [2,4,'今晚，去看流星','星空社借到了两架望远镜。今晚操场见？我多带了一块野餐垫。','一起去操场认星座','云散了一小会儿。你还没许完愿，那道光就不见了。乔乔把手绘星图塞进你的书里。','手绘星图'],
  [1,0,'军训后的第一顿饭','食堂二楼有新窗口。走，一起去排队？','和室友拼一桌','两个人点了四道菜，最后没吃完的是那碗免费的汤。','饭卡贴纸'],
  [0,1,'第一场班会','你愿意试着当一次学习委员吗？我可以坐第一排给你打气。','上台说说自己的想法','台下有人点头。你记下大家最希望开设的三场学习分享会。','竞选手稿'],
  [1,3,'晚自习散场','自习室要关门了，在门口等你，一起走回去吧。','一起走过长廊','阿程一边讲起家乡，一边把刚做好的思维导图发给了你。','折页笔记'],
  [2,4,'社团交接那一天','老社长把钥匙留给我们了。这学期的第一次观测想交给你来带。','接过社团钥匙','你把两架望远镜搬回操场，这一回你教新生找到了北极星。','社团钥匙'],
  [0,5,'一件物品，一页药史','校庆展板还有一格空白。要不要一起去问问老校友，第一份实习是什么样的？','给校友做口述访谈','相机快没电了，校友把一枚旧胸牌摆到镜头前，说起了第一天上班。','老照片'],
  [1,2,'湖边义卖','募捐摊位的收据和现金差了五块钱，能来帮我一起核一遍吗？','一起核对收支','少记的五块钱是一张压在纸箱下的找零单。你们重新贴出了明细。','义卖收据'],
  [0,3,'第一封面试邮件','明天面试，来图书馆陪我练一轮自我介绍好不好？','交换简历做模拟面试','小满删掉了“善于沟通”，换成了一次解决排班冲突的经历。','批注简历'],
  [2,2,'一堂手机课','社区的爷爷奶奶想学用手机坐地铁。你负责画路线，我来演示？','一起去做志愿者','下课后，有位奶奶自己找到了回家的车次。她给你画了一个大大的勾。','手绘路线'],
  [1,5,'实习结束前','我的报告被打回来三次了。你能帮我找找问题吗？','重新整理调查数据','你们把不同口径的数据分开，终于说清了客流下降的原因。','工牌挂绳'],
  [2,4,'最后一次观星','要毕业啦。大家都说回老地方再看一晚星星，来吗？','在操场给学弟学妹留句话','这次你没有急着许愿，慢慢看着身边的人把望远镜收好。','观测日志'],
  [0,3,'答辩前夜','我整理了几个老师可能问的问题。我们抽签，谁先当答辩老师？','一起演练答辩','小满问你调查结果能否推广，你翻到附录，第一次说得很从容。','答辩签条'],
  [1,0,'把宿舍装进行李箱','床底还有个纸箱，都是这四年攒的票根。来挑几张吧。','坐下来整理旧物','你拿走食堂小票，阿程挑了张皱巴巴的电影票。一叠票根很轻，翻完却要很久。','旧电影票'],
  [2,6,'快门响之前','校门口就差你了。我们把学士帽再抛一次吧。','赶去拍合照','有人没看镜头，有人闭了眼，最后大家偏偏最喜欢这一张。','毕业合照']
 ];
 const years=[0,4,7,10,14],names=['初到药大','接过接力棒','走向校外','毕业季','再回校园'];
 const awards=['好友 +2 · 心情 +10 · 声誉 +2','本课知识 +12 · 压力 +4','生活费 +¥100 · 兼职 +1'];
 function next(){
  const l=s.life.year,p=s.youth;
  if(p.notes.some(q=>q[2]===s.day))return -1;
  let start=years[Math.min(l,3)],end=years[Math.min(l,3)+1];
  for(let i=start;i<end;i++)if(!p.notes.some(r=>r[0]===i))return i;
  if(l===4)for(let i=0;i<events.length;i++)if(!p.notes.some(r=>r[0]===i))return i;
  return -1
 }
 function poster(i){
  let [friend,scene,title]=events[i],img=scene===6?ASSETS.gate:scene===4?ASSETS.park:scene===5?ASSETS.chapters[1]:scene===2?ASSETS.chapters[0]:ASSETS.rooms[scene];
  return Cast.portrait(friend,title,Life.peers[friend]+'　/　'+Life.years[s.life.year],img,scene===4)
 }
 function link(i=-1){
   let n=next();if(n<0||i>=0&&events[n][0]!==i)return '';
   const who=events[n][0];return button('invite',Cast.face(who)+'<span><small>'+Life.peers[who]+' 发来邀约</small><b>'+events[n][2]+'</b></span>'+icon('right'),n,'inviteLink')
 }
 function follow(i){
  let old=s.youth.notes.filter(n=>n[0]<i&&events[n[0]][0]===events[i][0]).slice(-1)[0];
  if(!old)return '';
  return old[1]===0?'还记得那份「'+events[old[0]][6]+'」吗？我一直留着。':old[1]===1?'上次你留在图书馆，后来那门课怎么样啦？':'上次你赶着去兼职，这回有空吗？'
 }
 function invitation(i){
   if(i!==next()||i<0)return book();
   let e=events[i];
   pop('好友来信',poster(i)+'<p class="envelope">'+follow(i)+e[3]+'</p>'+
    [e[4],'留在图书馆复习'+COURSES[s.lesson],'去食堂做一班兼职'].map((a,k)=>button('invitePick','<b>'+a+'</b><small>'+['2 小时 · 体力 −8','2 小时 · 体力 −10','3 小时 · 体力 −22'][k]+'　'+awards[k]+(k===0&&i===8?' · 志愿 +1':'')+'</small>',i*3+k,'invitePick')).join('')+
    '<small>每天最多回应一次。未处理的邀约会保留到本学年结束，毕业后可以补看。</small>'+button('done','稍后回复'))
 }
 function choice(n){
  let i=Math.floor(n/3),k=n%3;if(i!==next())return;
  const e=events[i],p=s.youth,f=e[0];
  if(!NX.spend([2,2,3][k],[8,10,22][k]))return;
  if(k===0){
   s.life.bond[f]=Math.min(10,s.life.bond[f]+2);s.rep=Math.min(100,s.rep+2);NX.stats(s,10,0,-8);
   if(i===8)s.plus.vol++
  }else if(k===1){s.knowledge[s.lesson]=Math.min(999,s.knowledge[s.lesson]+12);NX.stats(s,0,0,4)}
  else{s.cash+=100;s.plus.work++;NX.stats(s,0,0,3)}
  let item=[i,k,s.day,s.life.year];p.notes.push(item);
  NX.note('给'+Life.peers[f]+'的回复 · '+reply(item));
  pop('第 '+s.day+' 天 · 已记入手记',poster(i)+'<p>'+ending(item)+'</p>'+notice(awards[k]+(!k?' · 收到「'+e[6]+'」':''))+button('journal','翻开四年手记')+button('done','回到校园','','primary'))
  const still=k===1?3:k===2?7:[18,6,null,null,19,12,22,3,26,13,19,29,null,artPics[3]][i];if(still!=null)Frames.play([e[2],reply(item),still])
 }
 function reply([i,k]){return k===0?events[i][4]:k===1?'在图书馆复习':'去食堂兼职'}
 function ending([i,k]){
   if(k===0)return events[i][5];
   return Life.peers[events[i][0]]+(k===1?'发来一张现场照片，附上一句“等你考完再约”。你在笔记本上画了一颗小星星。':'在食堂打烊前过来等你。今天没赶上活动，却有人陪你走回了宿舍。')
 }
 function history(i){
  let rec=s.youth.notes.filter(r=>events[r[0]][0]===i);
  return rec.length?sub('我们的聊天记录')+rec.slice(-4).map(r=>'<div class="record"><small>第 '+r[2]+' 天 · '+events[r[0]][2]+'</small>我想'+reply(r)+'。<p>'+ending(r)+'</p></div>').join(''):''
 }
 function book(){
   let p=s.youth;
   const labels=PLACES.map(t=>t.name).concat(Park.spots);
   let html='<div class="booktop"><small>CPUlife　·　光影校园</small><h2>'+escapeText(s.nickname||'药大同学')+'的四年手记</h2><p>'+p.notes.length+' 封来信　'+p.notes.filter(a=>a[1]===0).length+' 件纪念物　'+labels.filter((_,i)=>p.visits&(1<<i)).length+' 个足迹</p></div>'+link()+
    sub('足迹 · 到访室内或参加湖畔活动收集')+'<div class="stamps">'+labels.map((n,i)=>'<span class="'+(p.visits&(1<<i)?'stamped':'')+'">'+n+'</span>').join('')+'</div>';
   for(let y=0;y<=s.life.year;y++){
    let rec=p.notes.filter(a=>a[3]===y);
    html+=sub(Life.years[y]+' · '+names[y])+(rec.length?rec.map(r=>'<div class="record"><small>第 '+r[2]+' 天　'+Life.peers[events[r[0]][0]]+'　'+(r[1]===0?'收藏 · '+events[r[0]][6]:reply(r))+'</small><b>'+events[r[0]][2]+'</b><p>'+ending(r)+'</p></div>').join(''):'<small>这一页还没有写下故事。</small>')
   }
   pop('四年手记',html+button('printBook','保存手记 · 长图','','primary')+button('done','合上手记'))
 }
 function picture(){
   const a=s.youth.notes,cv=document.createElement('canvas');cv.width=900;cv.height=650+182*a.length;let c=cv.getContext('2d');
   c.fillStyle='#fdf9eb';c.fillRect(0,0,900,cv.height);
   let photo=Art.bg[seasonOf(s)];if(photo.naturalWidth)c.drawImage(photo,0,-135,900,600);
   let g=c.createLinearGradient(0,115,0,427);g.addColorStop(0,'#0c292500');g.addColorStop(1,'#0c2925e8');c.fillStyle=g;c.fillRect(0,0,900,465);
   function text(v,x,y,size,col='#214337',bold=false){c.font=(bold?'bold ':'')+size+'px "Noto Sans CJK SC",sans-serif';c.fillStyle=col;c.fillText(v,x,y,792)}
   text('CPUlife    /    光影校园',54,300,26,'#ffdda0',true);
   text((s.nickname||'药大同学')+'的四年手记',52,376,52,'#fffdfa',true);
   text((s.life.club<0?'自由探索':Life.clubs[s.life.club])+'　·　'+s.credits+' 学分　·　'+(s.life.year===4?Life.exits[s.life.career]:Track.name()),56,433,26,'#fff');
   for(let [j,r] of a.entries()){
    let [i,k,d,y]=r,e=events[i],v=523+182*j;
    text(Life.years[y]+' · 第 '+d+' 天    /    '+e[2],55,v,31,'#154f44',true);
    let story=Array.from(ending(r));for(let u=0;u<2;u++)text(story.slice(31*u,31*u+31).join(''),55,v+42+35*u,24);
    text(Life.peers[e[0]]+'　·　'+(k===0?'收藏了'+e[6]:reply(r)),54,v+126,22,'#9b6330')
   }
   text('中国药科大学校园模拟游戏     /     第 '+s.day+' 天',55,cv.height-54,24,'#527068');
   let url=cv.toDataURL('image/jpeg',.91);
   pop('手记长图','<img id="yearPhoto" alt="四年手记" style="width:100%;border-radius:14px" src="'+url+'"><small>图片包含昵称和选择记录。可以长按保存。</small><a class="photoSave" download="CPUlife-青春手记.jpg" href="'+url+'">下载长图</a>'+button('journal','返回手记'))
 }
 function handle(k,i){
   if(k==='invite')invitation(i);
   else if(k==='invitePick')choice(i);
   else if(k==='journal')book();
   else if(k==='printBook')picture();
   else return false;return true
 }
 return {blank,restore,next,link,history,handle}
})();
