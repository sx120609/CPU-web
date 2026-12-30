const Story=(()=>{
 const chapters=['刚拿到宿舍钥匙，社团招新的摊位已经从路口排到钟楼。','第一次把课堂里的数字写进自己的经营计划。','从第一张进货单开始，试着替一家店作决定。','在最后一次答辩之前，先想想毕业后的自己。'];
 const nextText=['升入大二','升入大三','升入大四','选择毕业去向'];
 const hero=i=>'<img class="cover" alt="" src="'+ASSETS.chapters[i]+'">';
 const goBack=()=>button('road','返回成长手册','','plain');
 const portrait=i=>i<3?Cast.face(i):'<img class="peer" alt="" src="'+ASSETS.actors[4+i]+'">';
 const fmt=(k,n)=>Math.min(n,k)+' / '+k;
 const pinned=i=>'<span class="seal">'+i+'</span>';
 const clubActs=[
  [['架好第一台望远镜','初次观星，体力 +18'],['在操场认星座','带新同学看星图，体力 +18'],['拍下月升','把照片留给天文角，体力 +18']],
  [['排迎新班次','接待新生，活动补贴 ¥60'],['策划跳蚤市场','把闲置物品带回摊位，活动补贴 ¥60'],['办校园歌会','核对舞台物资，活动补贴 ¥60']],
  [['图书整理','和同学整理还书架，声誉 +4'],['校园引路','在校门口为访客带路，声誉 +4'],['社区助老','教老人使用智能手机，声誉 +4']]
 ];
 const people=[
 ['经管学姐','熟客介绍 · 每种商品需求 +1',[
 ['我的店今晚要盘货，你肯来搭把手吗？',['一起清点货架','先按批次分箱'],['一件也没差！下次盘点还找你。','你分得真仔细，库房里一下子宽敞了。']],
 ['运动会要到了，摊位不大，只能带两箱东西。',['先问问参赛同学','翻一翻去年的销量'],['我还真没想到，志愿者也是顾客。','原来下午场比上午更热闹。以后有同学问起，我就推荐你的店。']],
 ['学弟学妹们想听开店的经验，你愿意讲哪一段？',['进太多货的教训','赚到的第一笔钱'],['我也压过一整箱的库存呢。','第一笔利润拿来请朋友吃饭，最开心。']]
 ]],
 ['室友','午间小憩 · 恢复 40 体力',[
 ['明早第一节课在最远的教室，我可不想迟到。',['一起去认路','约好互相叫醒'],['穿过图书馆就能少走五分钟！','那我定两个闹钟，你可别再按掉了。']],
 ['这道题我会算，可一上台讲就绕晕了。',['我来扮演听众','一起画张思维导图'],['能讲明白，总算踏实了。我去把宿舍的遮光帘装好。','这下思路清楚多了，午休也终于能睡好了。']],
 ['期末周的图书馆只剩下两个座位。',['坐窗边一起复习','给书桌留两张加油卡'],['窗外的树又开花了。时间过得真快。','我会把卡片夹在书里，一直留到毕业。']]
 ]],
 ['社团干事','调研协作 · 市场调研声誉 +5',[
 ['招新摊位的招牌刚被风吹跑了！',['一起去追招牌','去找绳子重新固定'],['跑得够快！晚一点就进水池了。','终于撑住了，快来摊位坐一会儿。']],
 ['下周要做一次问卷，在哪儿更能听到不同的声音？',['在不同时间走访食堂','分组跑几个宿舍区'],['我负责晚饭那一趟，以后调研咱们组队。','好办法，我再去联系两个社团来帮忙。']],
 ['活动结束了，这一箱照片要怎么留？',['做一本相册','每人送一张冲印照'],['给你留了第一页，写下那天的天气吧。','这一张是你帮我摆摊的照片，送给你。']]
 ]]];
 function spend(h,e,c=0){
  if(s.activeQuiz!==null){toast('请先完成当前题目。');return false}
  if(s.hour+h>22||s.energy<e){toast('时间或体力不足，回宿舍休息后再来吧。');return false}
  if(s.cash<c){toast('资金不够，可以先去食堂兼职。');return false}
  s.hour+=h;s.energy-=e;s.cash-=c;return true
 }
 function record(text){Engine.log(s,text);tone();render()}
 function friendList(){
  return Life.peers.map((p,i)=>button('peer',portrait(i)+'<span><b>'+p+'</b> · '+people[i][0]+'<small>'+people[i][1]+'</small></span><strong>'+s.life.bond[i]+'/10</strong>',i,'friendRow')).join('')
 }
 function peers(){pop('校园通讯录','<p class="muted">每人每天可以见一次。好感度达到 4 后，朋友会长期帮忙。</p>'+friendList()+button('peer','去看校园猫橘子',3)+Cast.link()+goBack())}
 function peer(i){
  let l=s.life;
  if(i===3)return pop('橘子 · 校园猫','<div class="friendRow">'+portrait(3)+'<span>今天的阳光刚好够晒两只前爪。<small>每天摸摸头恢复 4 体力，橘子会陪你散步到今天结束。</small></span></div>'+(l.catDay===s.day?notice('今天一起散步吧！下车后，橘子就会跟上来。'):button('pet','摸摸头','','primary'))+button('peers','打开通讯录'));
  let [who,perk,dialogs]=people[i],bond=l.bond[i],q=dialogs[Math.min(2,Math.floor(bond/2))];
  let later=bond>=6,free=l.met[i]!==s.day;
  pop(Life.peers[i]+' · '+who,Cast.meet(i)+'<p class="acPerk">'+(bond>=4?'已解锁':'好感度 4 解锁')+' · '+perk+'</p>'+
    (!free?notice('今天已经聊过啦，明天见！'):'<p class="question">'+(later?['走，去市场逛逛？','来宿舍一起吃夜宵吧！','今晚的社团活动，你来吗？'][i]:q[0])+'</p><small>1 小时 · 体力 −4　'+(bond>=10?'友情已满，声誉 +1':'好感度 +2')+'</small>'+(later?button('meet','一起去',i*2,'primary'):q[1].map((t,k)=>button('meet',t,2*i+k)).join('')))+
    Letters42.link(i)+(i===2?button('duel','去市集和好友比赛'):'')+button('peers','打开通讯录'))
 }
 function meet(j){
  let i=Math.floor(j/2),l=s.life,old=l.bond[i];if(l.met[i]===s.day||!spend(1,4))return;
  l.met[i]=s.day;l.bond[i]=Math.min(10,old+2);
  let name=Life.peers[i],msg=old<6?people[i][2][Math.floor(old/2)][2][j%2]:'有你在，平常的一天也值得记住。';
  if(old>=10)s.rep=Math.min(100,s.rep+1);
  record('和'+name+'见面，'+(old>=10?'声誉 +1':'好感度 '+l.bond[i]+' / 10'));
  pop(name+'的留言',Diary40.self(j%2===0?0:1,old<6?people[i][2][Math.floor(old/2)][1][j%2]:'好，一起去！')+Diary40.note(i,j%2?2:3,msg)+notice((old<4&&l.bond[i]>=4?'新能力 · '+people[i][1]+'<br>':'')+'好感度 '+l.bond[i]+' / 10')+button('peers','再约一位同学')+goBack());Frames.play(['和'+name+'见面',msg,old<6?27+i*3+Math.floor(old/2):[22,6,23][i]])
 }
 function clubs(){
  let l=s.life,j=l.club;
  if(j<0)return pop('百团招新',hero(0)+'<p>选一个喜欢的社团。报名后本局固定，每天可参加一次活动，所有社团都能走向任一结局。</p>'+Life.clubs.map((c,i)=>action('joinclub',c,['观星放松，恢复体力','协助筹备活动，获得补贴','提升声誉，计入志愿服务次数'][i],'报名',i,['star','friends','sprout'][i])).join('')+goBack());
  let a=clubActs[j][l.visits%3];
  pop(Life.clubs[j],hero(0)+'<p><b>第 '+(l.visits+1)+' 场 · '+a[0]+'</b></p>'+notice(a[1]+'。每次用时 2 小时。'+(l.visits===0?'首次参加还会获得校庆纪念衫。':''))+
  (l.lastClub===s.day?notice('今天已参加，下次活动明天开放。'):button('visit','参加本次活动','','primary'))+'<small>已参加 '+l.visits+' 场</small>'+goBack())
 }
 function visit(){
  let l=s.life,i=l.club;if(i===-1||l.lastClub===s.day||!spend(2,0))return;
  let a=clubActs[i][l.visits%3];if(i===0)s.energy=Math.min(100,s.energy+18);if(i===1)s.cash+=60;if(i===2){s.rep=Math.min(100,s.rep+4);s.plus.vol++}
  l.visits++;l.lastClub=s.day;record(Life.clubs[i]+' · '+a[0]+'。'+a[1]);
  pop('社团活动 · '+a[0],hero(0)+notice(a[1])+(l.visits===1?'<p>你领到了一件校庆纪念衫。打开头像里的「搭配造型」试穿吧。</p>'+button('look','去换装'):'')+goBack());Frames.play([Life.clubs[i],a[0],18+i*3+(l.visits-1)%3])
 }
 function skillPanel(){
  let html=Life.skills.map((n,i)=>'<div class="unitCard"><div class="lineapart"><b>'+n+'</b>'+pinned(Life.skill(s,i)?'已解锁':'待学习')+'</div><small>'+'任选一门，学完 1 节并答对 2 道不同题</small><p>'+Life.details[i]+'</p>'+skillOf.map((k,j)=>k===i?button('attend',COURSES[j]+' · '+learned(j)+' 题　›',j,'plain'):'').join('')+'</div>').join('');
  pop('课程与经营','同一项能力可以通过不同课程解锁，点击课程即可前往。'+html+button('go','前往模拟药店','shop')+goBack())
 }
 const cases=[
  [['柠檬茶预算','摊位费 120 元，每杯售价 8 元、成本 3 元。至少卖几杯才能保本？',['15 杯','24 杯','40 杯'],1,'每杯能分担 5 元摊位费，120 ÷ 5 = 24。'],['要不要降价','原价 8 元预计售出 50 杯，降到 7 元预计售出 60 杯。每杯成本 3 元，哪种定价毛利更高？',['8 元','7 元','一样高'],0,'原价毛利 250 元，降价后 240 元。'],['最后一轮路演','问卷只发给社团成员，能代表全校同学吗？',['能，人数够多就行','能，大家都是学生','还要补充其他群体样本'],2,'扩大样本来源，能减少只听到一种意见的风险。']],
  [['接收货品','清单有 40 盒护理用品，实收 38 盒。同事催你签字。',['直接按 40 盒登记','复点并记录差异，联系供货方','自己垫钱补两盒'],1,'把差异记录清楚，才能追踪补货和付款。'],['排班方案','午间结账区排队很长，整理货架的同事比较空闲。',['临时调整分工，再看等待时间','全部暂停服务','增加促销海报'],0,'把可调动的人手安排到瓶颈环节，再评估效果。'],['复盘经营','当月净利润为正，账上却缺现金。你先看什么？',['门牌颜色','本月营业额排名','应收款、存货和付款记录'],2,'利润与现金流发生的时间可能不同。']],
  [['收集证据','准备一份小调查，哪种记录最有帮助？',['保存原始记录和采样方式','只记最后结论','只保留符合预期的数据'],0,'保留原始记录，方便解释和核对结论。'],['分析结果','活动当天销量提高 20%，能直接归功于活动吗？',['能，销量提高就算有效','先比较对照时段并考虑客流变化','再把数字四舍五入'],1,'需要排除天气、客流、节假日等其他变化。'],['现场答辩','老师追问样本只有一个校区，结论能适用到哪里？',['所有大学都一样','只强调优点','说明局限，提出跨校区验证方案'],2,'说明证据适用的边界，给出下一步能验证的做法。']]
 ];
 const projectKey=['comp','intern','thesis'],projectNames=['校园商赛','药店轮岗','毕业论文'];
 function project(){
  let l=s.life,j=l.year-1;if(j<0||j>2)return road();
  let pos=l[projectKey[j]];
  if(pos===3)return pop(projectNames[j],hero(j+1)+notice('已完成全部三项任务。')+goBack());
  if(j===2&&l.topic<0)return pop('毕业论文 · 选题',hero(3)+'<p>选择毕业纪念卡上的研究方向。</p>'+Life.topics.map((v,i)=>button('topic',v,i)).join('')+goBack());
  let [title,prompt,opts]=cases[j][pos];
  if(j===2&&pos===1)prompt=['一次试饮后销量上升 20%，能直接归功于试饮吗？','调整补货周期后销量上升 20%，能直接归功于补货调整吗？','开展一次志愿活动后，参与人数上升 20%，能直接归功于新海报吗？'][l.topic];
  pop(projectNames[j]+' · '+(pos+1)+' / 3',hero(j+1)+'<div class="lineapart"><b>'+title+'</b><small>1 小时 · 体力 −5</small></div><p class="question">'+prompt+'</p>'+opts.map((x,i)=>button('projectAnswer','ABC'[i]+'　'+x,i,'opt')).join('')+goBack())
 }
 function solve(i){
  let l=s.life,j=l.year-1,key=projectKey[j],t=l[key];if(t>=3||!key||!spend(1,5))return;
  let q=cases[j][t],ok=q[3]===i,bonus=0;
  if(ok){l[key]++;if(l[key]===3){bonus=[200,300,500][j];s.cash+=bonus}}
  record(projectNames[j]+' · '+q[0]+(ok?'通过。':'需要再练习。')+(bonus?' 奖励 ¥'+bonus:''));
  pop(ok?'顺利通过':'再想一想',notice(q[4])+(bonus?'<p>'+projectNames[j]+'完成，获得 ¥'+bonus+'。</p>':button('casework',ok?'下一关':'再试一次','','primary'))+goBack())
 }
 function yearPanel(){
  let l=s.life,y=l.year,all=Life.done(s),req=Life.tasks(s),ready=req.filter(r=>r[1]>=r[2]).length;
  let timeline='<div class="milestones">'+[0,1,2,3].map((x)=>'<span class="'+(x===y?'now':x<y?'past':'')+'">'+(x<y?'✓ ':'')+Life.years[x]+'</span>').join('')+'</div>';
  let intro='<div class="yearCover">'+hero(Math.min(y,3))+'<div><small>'+Life.years[y]+(y<4?'　·　完成 '+ready+' / '+req.length:'　·　已解锁 '+l.collection.length+' 种结局')+'</small><strong>'+(y===4?Life.exits[l.career]:Track.target())+'</strong></div></div>';
  let list=req.map(([title,n,max,id])=>button(id==='class'||id==='startup'||id==='shop'?'go':id,'<span>'+title+'</span><b>'+fmt(max,n)+(n>=max?'　✓':'　›')+'</b>',id,n>=max?'goalLine passed':'goalLine')).join('');
  return intro+timeline+Almanac.bar()+(y<3?Track.routeBtn():'')+Moments.link()+(y===4?button('memory','查看我的毕业纪念卡','','primary whole')+button('careers','探索其他结局','','whole'):list+(all?button('advance',nextText[y]+icon('arrow'),'','primary whole'):'<small class="roadtip">达成全部条件即可'+nextText[y]+'。进度会累计。</small>'))+
  '<div class="pairs">'+button('clubs',icon('star')+(l.club<0?'社团招新':Life.clubs[l.club]))+button('peers',icon('friends')+'通讯录')+button('skills',icon('book')+'课程能力')+button('careers',icon('credit')+'结局图鉴')+'</div>'+
  Youth.link()+(l.legacy?notice('已保留旧版毕业纪念册。四年剧情从大一开始，学分与经营数据沿用旧档。'):'')+button('journal',icon('diary')+'　四年手记 · '+s.youth.notes.length+' 封来信','','whole')+albumLink()+sub('校园好友')+friendList()
 }
 function road(){if(modal.open)modal.close();tab='growth';render(true);if(matchMedia('(max-width:930px)').matches)document.querySelector('.tabs').scrollIntoView({block:'start'})}
 function advance(){
  let l=s.life,y=l.year;if(!Life.done(s))return toast('先完成本学年任务。');if(y>=3)return careers();
  s.plus.routes.push(s.plus.focus);l.stamps.push(s.day);l.year++;s.cash+=250;s.energy=100;
  record('升入'+Life.years[l.year]+'，领取新学年补贴 ¥250，体力恢复。');
  pop('你好，'+Life.years[l.year],hero(l.year)+'<h2>'+Track.target()+'</h2><p>'+(l.year<3?'打开成长手册，挑一个方向。完成过的实践会一直保留。':chapters[l.year])+'</p>'+notice('获得新学年补贴 ¥250，体力恢复。')+button('road','查看新学年任务','','primary'))
 }
 function careers(){
  let can=s.life.year>=3&&Life.done(s),l=s.life;
  pop('毕业去向 · '+l.collection.length+' / '+Life.exits.length,hero(3)+'<p>'+(can?'选择你想走的路。毕业后仍能继续生活，解锁更多结局。':'完成大四全部任务后，可以从符合条件的去向里自由选择。')+'</p>'+Life.options(s).map(([ok,n],i)=>'<button class="goalLine career" data-cmd="graduate" data-arg="'+i+'" '+(!can||!ok?'disabled':'')+'><span><b>'+Life.exits[i]+'</b><small>'+n+'</small></span><b>'+(l.collection.includes(i)?'已达成':ok&&can?'选择 ›':ok?'待毕业':'未达成')+'</b></button>').join('')+goBack())
 }
 function graduate(i){
  let l=s.life;if(l.year<3||!Life.done(s)||!Life.options(s)[i][0])return;
  if(l.year===3)l.stamps.push(s.day);l.year=4;l.career=i;
  if(!l.collection.includes(i))l.collection.push(i);
  record('毕业去向 · '+Life.exits[i]+'。');memory()
 }
 function memory(){
  if(s.life.year<4)return careers();
  let l=s.life,i=l.career,notes=['入职第一天，你收到了第一份独立负责的市场调研任务。','那本记满问题的课堂笔记，后来成了你的研究计划。','新店开张那天，你把第一张进货单装进了相框。','你和朋友把校园做过的公益活动带进了社区。','新一届商赛开幕，坐在台下帮学弟学妹改方案的人变成了你。','毕业那天，你把一本写满分工和排期的手册交给了新一届学生干部。'];
  pop('我的毕业纪念卡','<div id="memoryArt"></div><p>'+notes[i]+'</p><small id="meminfo">保存到本地或长按图片分享。卡片包含昵称与游戏成绩。</small>'+Five.albumLink()+button('seniorPic','毕业合影与学期回忆')+button('journal','打开四年手记')+button('downloadCard','保存纪念卡 · PNG','','primary')+button('careers','查看其他结局')+goBack());
  let img=new Image();img.onload=()=>{
    if(!$('memoryArt'))return;
    const c=document.createElement('canvas');c.width=1000;c.height=1160;const d=c.getContext('2d');
    d.fillStyle='#fffbef';d.fillRect(0,0,1000,1160);d.drawImage(img,0,0,1000,560);
    let g=d.createLinearGradient(0,245,0,560);g.addColorStop(0,'#11192700');g.addColorStop(1,'#132b30ed');d.fillStyle=g;d.fillRect(0,245,1000,315);
    const text=(t,x,y,size,ink='#173e36',font='sans-serif',w=880)=>{d.fillStyle=ink;d.font='bold '+size+'px '+font;d.fillText(t,x,y,w)};
    text('CPUlife   /   药大人生',65,418,29,'#ffe0a4');text('毕业纪念册',60,510,74,'white','serif');
    const p=Wardrobe.draw(s);let wide=282*p.naturalWidth/p.naturalHeight;
    d.beginPath();d.arc(814,674,137,0,7);d.fillStyle='#eddec3';d.fill();
    d.drawImage(p,814-wide/2,524,wide,282);
    text((s.nickname||'药大同学')+'  ·  '+Life.clubs[l.club],62,659,37,'#657562','sans-serif',604);
    text(Life.exits[i],60,748,60,'#194d41','serif',606);text('论文方向　'+Life.topics[l.topic]+'　·　'+Track.name(),62,823,32,'#926039');
    d.strokeStyle='#cebf9e';d.lineWidth=2;d.beginPath();d.moveTo(64,875);d.lineTo(936,875);d.stroke();
    ['学分','社团活动','经营利润','在校好友'].forEach((x,j)=>{let xx=64+j*224;text(x,xx,943,28,'#768271');text([s.credits,l.visits+' 次',money(s.profit),l.bond.filter(b=>b>0).length+' 位'][j],xx,1003,40,'#174d41','sans-serif',200)});
    text('于游戏第 '+l.stamps[3]+' 天毕业　　·　　中国药科大学校园模拟游戏',64,1110,26,'#687768');
    let pic=document.createElement('img');pic.src=c.toDataURL();pic.id='memento';pic.alt='毕业纪念卡 · '+Life.exits[i];$('memoryArt').innerHTML='';$('memoryArt').appendChild(pic)
  };img.src=ASSETS.chapters[3]
 }
 function shopOptions(){
  let extra=(Life.skill(s,1)?(s.life.staff?action('delegate','委托店员营业','由店员代班 · 工资 ¥15','1 小时 · 体力 −2','','friends'):action('hire','招募店员 · ¥60','一次招募，之后可以委托营业','1 小时 · 体力 −4','','friends')):'')+
    (Life.skill(s,3)?s.life.promo?notice('校园促销中 · 本次营业需求提高 40%'):action('promo','策划促销 · ¥'+Life.cost(s,25),'下次营业需求提高 40%','1 小时 · 体力 −4','','star'):'');
  return extra
 }
 function report(){
  if(!Life.skill(s,2))return '';
  return sub('利润表 · 累计')+mini([['营业收入',money(s.revenue)],['销售成本',money(s.revenue-s.profit-s.expenses)],['经营费用',money(s.expenses)],['经营利润',money(s.profit)]])+'<small>会计学已解锁，宣传、促销和升级费用按八折计算。</small>'
 }
 function strip(){
  let y=s.life.year,n=Life.tasks(s),k=n.filter(v=>v[1]>=v[2]).length;
  return button('road','<img alt="" src="'+ASSETS.chapters[Math.min(y,3)]+'"><span><small>'+Life.years[y]+(y===4?' · 我的纪念卡':' · 学年任务 '+k+'/'+n.length)+'</small><b>'+(y===4?Life.exits[s.life.career]:k===n.length?nextText[y]:Track.target())+'</b></span>'+icon('right'),'','storyStrip')
 }
 function handler(cmd,i){
  let l=s.life;
  switch(cmd){
   case 'road':road();break;
   case 'peers':peers();break;
   case 'peer':peer(i);break;
   case 'pet':if(l.catDay!==s.day){l.catDay=s.day;s.energy=Math.min(100,s.energy+4);record('摸摸校园猫橘子，充了会儿电。');modal.close();toast('橘子今天陪你散步。体力 +4，最多 100。')}break;
   case 'meet':meet(i);break;
   case 'clubs':clubs();break;
   case 'joinclub':if(l.club<0)pop('加入'+Life.clubs[i]+'？','每局只能选择一个社团。'+button('pickclub','确认加入',i,'primary')+button('clubs','再看看'));break;
   case 'pickclub':if(l.club<0){l.club=i;record('报名参加'+Life.clubs[i]+'。');clubs()}break;
   case 'visit':visit();break;
   case 'skills':skillPanel();break;
   case 'casework':project();break;
   case 'topic':if(l.year===3&&l.topic<0){l.topic=i;record('选择论文方向「'+Life.topics[i]+'」。');project()}break;
   case 'projectAnswer':solve(i);break;
   case 'advance':advance();break;
   case 'careers':careers();break;
   case 'graduate':graduate(i);break;
   case 'memory':memory();break;
   case 'downloadCard':{let p=$('memento');if(!p){toast('正在绘制纪念卡…');break}let a=document.createElement('a');a.href=p.src;a.download='CPUlife-毕业纪念卡.png';document.body.appendChild(a);a.click();a.remove();$('meminfo').textContent='如果浏览器未下载，请长按图片或右键另存。';break}
   default:return false
  }return true
 }
 return {handler,strip,yearPanel,peer,shopOptions,report}
})();
