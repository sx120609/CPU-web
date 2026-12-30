'use strict';
const Almanac=(()=>{
 const names=['大一上','大一下','大二上','大二下','大三上','大三下','大四上','大四下'],limits=[3,10,17,25,34,43,51,61];
 // Title, scene, two choices, and the consequences remembered later.
 const stories=[
 ['第一次班会','班会快结束了，黑板上的两个职位还空着。阿程从后排递来一张纸条，“你敢上去，我就给你投票。”',
 ['竞选学习委员','小满',1,'你拿着粉笔，写下第一场高数互助课的时间。'],
 ['竞选副班长','阿程',2,'你把全班的名字抄了一遍，回宿舍才发现漏了自己。']],
 ['星空社的天台','乔乔盯着手机里的云图。“今晚八成看不到星星。已经有二十个人在楼下等了，怎么办？”',
 ['借教室办一堂星图课','乔乔',1,'灯一关，投影里的星空落在白墙上。有人偷偷把手机的闪光灯打开了。'],
 ['带大家去操场等一等','阿程',1,'散场前云层裂开一条缝，大家总算看见了木星。']],
 ['药店门前的十分钟','你和小满准备参加商学院的商业策划大赛。你们想弄清楚，为什么同学宁愿走远路，也很少进校门口这家店。',
 ['蹲点记录排队时间','小满',2,'午休时最长的队伍里，有九个人只想买一包纸巾。'],
 ['找离店的同学聊聊','乔乔',1,'好几个人在门口转了一圈，因为看不清价签又走了。']],
 ['路演前一晚','打印店还有十分钟关门。评委只给三分钟展示时间，你得删掉一半幻灯片。',
 ['带着成本表上台','小满',2,'评委问起回本时间，你翻到准备好的那一页。散场后，老板要走了复印件。'],
 ['请阿程扮演顾客','阿程',1,'阿程临场加了一句“同学，能快点吗”，前排的评委都笑了。']],
 ['同仁医院的志愿背心','早上七点，服务台已经挤满了人。队长让你在大厅和自助机旁选一个岗位。',
 ['陪老人认路','乔乔',0,'你把电梯旁的银杏树画在纸上。老人说，这回他自己也能找到了。'],
 ['帮忙操作自助机','阿程',1,'你用彩笔把常用按钮圈出来，交班时发现说明纸上又多了两个圈。']],
 ['轮岗的最后一天','药企实习快结束了，带教老师问你希望留下一份怎样的交接材料。',
 ['整理一页操作说明','小满',1,'下一批实习生入职那天，你的说明被贴在了桌边。'],
 ['给新人做一次演练','阿程',2,'第一次演练就卡住了。第二遍，所有人都知道该先去找谁。']],
 ['答辩之前','导师翻到论文的最后一页，问你能不能用一句话讲清楚，这四年最想解决的是什么问题。',
 ['回门店核对旧账','小满',2,'你把估算和真实账目画在同一张纸上，第一次看清了两条线之间的距离。'],
 ['回访当年的志愿者','乔乔',1,'那张皱巴巴的指路图还夹在值班本里。后来的人补上了无障碍通道。']],
 ['最后一次点名','拍毕业照的摄影师收起三脚架，班群又跳出一条消息。“还差一张我们自己的照片，去哪儿拍？”',
 ['回教学楼门口','阿程',1,'你和阿程又坐回第一排，等快门响起的时候，谁也没有说话。'],
 ['去湖心桥吹晚风','乔乔',1,'乔乔提议大家朝同一个方向看。倒数到一，只有橘子看向镜头。']]
 ];
 const echoes=[['互助课结束后，小满帮你借到了投影仪。','班级通讯录派上了用场，你很快联系到了每一个人。'],['你们决定试试午间快速结账。','你们打算换一套更清楚的价签。'],['你想起那位认路的老人，先画出了流程图。','你带着志愿服务时做的图解，打算让新人也试一试。'],['论文交稿后，你把那张曲线图留给了下一届。','答辩结束时，乔乔给你发来了新版指路图。']];
 const blank=()=>({on:false,picks:Array(8).fill(-1),dates:Array(8).fill(0)});
 function restore(a,b){
   let f=a.calendar,u=b.calendar;if(!u||typeof u!=='object')return;
   f.on=u.on===true;
   for(let j=0;j<Math.min(8,a.life.year*2+2);j++){
    let k=u.picks?.[j],d=u.dates?.[j];
    if((k!==0&&k!==1)||!Number.isInteger(d)||d<1||d>a.day||(j%2&&(f.picks[j-1]<0||d<=f.dates[j-1])))continue;
    f.picks[j]=k;f.dates[j]=d
   }
 }
 function current(a){let y=a.life.year*2;return y>=8?-1:a.calendar.picks[y]===-1?y:a.calendar.picks[y+1]===-1?y+1:-1}
 function goal(a){
   if(!a.calendar.on||a.life.year>=4)return [];
   let j=current(a);return [[j<0?'两学期活动已完成':names[j]+' · '+stories[j][0],j<0?2:j%2,2,'semesters']]
 }
 function waiting(j){return (j%2&&s.calendar.dates[j-1]>=s.day)?'下学期的故事明天开放，先过完今天吧。':s.credits<limits[j]?'累计 '+limits[j]+' 学分后开放，还差 '+(limits[j]-s.credits)+' 学分。':s.hour>20||s.energy<8?'需要 2 小时和 8 体力。休息好再来吧。':''}
 function bar(home=false){
  let f=s.calendar,j=current(s),y=s.life.year;
  if(home&&(!f.on||j<0))return '';
  if(y===4)return button('seniorPic',icon('friends')+'　毕业合影与学期回忆','','primary whole');
  if(!f.on)return button('semesters',icon('diary')+'　体验八学期故事','','whole');
  return button('semesters','<span><small>'+(j<0?'本学年故事已完成':names[j]+'　·　'+(waiting(j)?'查看安排':'可以参加'))+'</small><b>'+(j<0?'翻看学期记录':stories[j][0])+'</b></span>'+icon('right'),'','termNotice')
 }
 function memory(){
  let f=s.calendar;
  return f.picks.map((pick,j)=>pick===-1?'':'<div class="termNote"><small>'+names[j]+'　·　第 '+f.dates[j]+' 天</small><b>'+stories[j][2+pick][0]+'</b><p>'+stories[j][2+pick][3]+'</p></div>').join('')
 }
 const gains=['志愿记录 +1','声誉 +4','生活费 +¥100'];
 function open(){
  if(s.life.year===4)return group();
  let j=current(s),f=s.calendar,now=s.life.year*2,idx=j<0?now+1:j,ev=stories[idx],out='';
  if(!f.on){
   out='<p>从'+Life.years[s.life.year]+'开始，每年多两段校园故事。每段花 2 小时、8 体力。上下学期至少间隔一个游戏日，完成当年的两段故事才能升学。</p>'+notice('已经完成的活动和获得的奖励会保留。随时可以切回快速模式。')+button('semMode','开启八学期模式',1,'primary')
  }else if(j>=0){
   let wait=waiting(j);
   let intro=j%2?echoes[(j-1)/2][f.picks[j-1]]:'';
   out='<p class="termText">'+intro+ev[1]+'</p>';
   if(wait)out+=notice(wait)+button('go',s.credits<limits[j]?'去教学楼':'回宿舍',s.credits<limits[j]?'class':'dorm','primary');
   else out+='<small>2 小时　·　体力 −8　·　好感上限 10</small>'+ev.slice(2).map(([title,who,q],k)=>button('semPick','<span><b>'+title+'</b><small>'+who+'好感 +1　·　'+gains[q]+'</small></span>'+icon('right'),2*j+k,'termChoice')).join('')
  }else out=notice('本学年两段故事已经结束。回到成长手册查看剩余任务。');
  let heading=f.on?(j<0?Life.years[s.life.year]+' · 学年留念':ev[0]):'八个学期，八次选择';
  let row=names.map((n,i)=>'<span class="'+(f.picks[i]>=0?'tDone':j===i&&f.on?'tNow':'')+'">'+(f.picks[i]>=0?'✓ ': '')+n+'</span>').join('');
  pop('学期手册','<div class="termArt"><img alt="" src="'+ASSETS.chapters[s.life.year]+'"><b>'+heading+'</b></div><div class="termRow">'+row+'</div>'+out+button('road','返回成长手册')+memory()+(f.on?button('semConfirm','切换到快速模式'):''))
 }
 function choose(code){
  let j=current(s),f=s.calendar,k=code%2;
  if(!f.on||j<0||Math.floor(code/2)!==j||![0,1].includes(k)||waiting(j)||s.activeQuiz!==null)return open();
  let [action,who,q,answer]=stories[j][2+k],id=Life.peers.indexOf(who);
  s.energy-=8;s.hour+=2;f.picks[j]=k;f.dates[j]=s.day;
  let bond=s.life.bond[id],rep=s.rep;
  s.life.bond[id]=Math.min(10,bond+1);
  if(q===0)s.plus.vol++;else if(q===1)s.rep=Math.min(100,rep+4);else s.cash+=100;
  Engine.log(s,names[j]+' · '+action+'。');render();
  pop(names[j]+' · '+action,'<p class="termText">'+answer+'</p>'+notice(who+(bond===10?'好感已满':'好感 +1')+'　·　'+(q===1?'声誉 +'+(s.rep-rep):gains[q]))+button('semesters',j%2?'打开学年记录':'查看下学期安排')+button('road','回到成长手册','','primary'))
 }
 function group(){
  if(s.life.year!==4)return;
  let lake=s.calendar.picks[7]===1,canvas=document.createElement('canvas');canvas.width=1280;canvas.height=1040;
  const d=canvas.getContext('2d');
  pop('我们的毕业照','<div id="seniorPhoto">正在整理合影…</div>'+button('memory','我的毕业纪念卡')+memory()+button('road','返回成长手册'));
  const area=$('seniorPhoto'),pic=new Image();
  pic.onload=()=>{
   if(area!==$('seniorPhoto'))return;
   d.fillStyle='#fffaf0';d.fillRect(0,0,1280,1040);
   let w=pic.naturalWidth,h=pic.naturalHeight;
   if(!lake)d.drawImage(pic,0,0,w,h,28,28,1224,766);else d.drawImage(pic,lake?w*.045:w*.23,lake?h*.48:0,w*.53,h*.51,28,28,1224,766);
   if(lake){
    d.save();d.beginPath();d.rect(28,28,1224,766);d.clip();
    const wood=d.createLinearGradient(0,555,0,794);wood.addColorStop(0,'#ac7651');wood.addColorStop(.43,'#efc589');wood.addColorStop(1,'#cea372');
    d.fillStyle=wood;d.fillRect(28,575,1224,220);
    for(let r=0;r<6;r++){
     let y=575+r*27+r*r*3;d.fillStyle='#80503288';d.fillRect(28,y,1224,3);d.fillStyle='#fff2bf96';d.fillRect(28,y+3,1224,3);
     for(let i=0;i<48;i++){d.fillStyle='#99613436';d.fillRect((i*97+r*61)%1250,y+8+i*7%20,24+i%9*7,1.7)}
    }
    for(let x=30;x<1280;x+=53){d.fillStyle='#8a5238';d.fillRect(x,476,15,101);d.fillStyle='#d09b64';d.fillRect(x,476,10,101)}
    for(let y of [466,552]){d.fillStyle='#795033';d.fillRect(28,y,1224,22);d.fillStyle='#b87e4c';d.fillRect(28,y,1224,13);d.fillStyle='#f4cb89';d.fillRect(28,y,1224,6)}
    for(let x=64;x<1280;x+=282){d.fillStyle='#855138';d.fillRect(x,434,35,154);d.fillStyle='#c18552';d.fillRect(x,434,25,154);d.fillStyle='#684536';d.fillRect(x-6,434,47,13);d.fillStyle='#ffe1a3';d.fillRect(x-6,430,47,6);d.beginPath();d.arc(x+17,420,14,0,7);d.fillStyle='#dfad70';d.fill()}
    d.restore()
   }
   let g=d.createLinearGradient(0,400,0,794);g.addColorStop(0,'#fff5de00');g.addColorStop(1,'#76472457');d.fillStyle=g;d.fillRect(28,400,1224,394);
   function person(image,x,y,height){
    let size=height*image.naturalWidth/image.naturalHeight;if(!Number.isFinite(size)||!size)return;
    d.beginPath();d.ellipse(x,y,size*.42,16,0,0,Math.PI*2);d.fillStyle='#31281b50';d.fill();d.save();d.translate(x,y);if(image===Art.actors[5])d.scale(-1,1);d.drawImage(image,-size/2,-height,size,height);d.restore()
   }
   person(Five.facePhoto(1),259,711,355);person(Five.facePhoto(0),508,710,323);person(Five.facePhoto(2),1011,714,351);person(Five.facePhoto(3),750,740,373);person(Art.actors[7],920,759,132);
   function line(t,y,font,color){d.font=font+'px "Noto Sans CJK SC", sans-serif';d.fillStyle=color;d.fillText(t,66,y,1150)}
   line('毕业留影   /   '+(lake?'湖心桥':'教学楼')+'     ·     '+(s.nickname||'新同学')+'、小满、阿程、乔乔和橘子',873,38,'#164d41');
   line('第 '+(s.life.stamps[3]||s.day)+' 天     '+Life.exits[s.life.career]+'     /     '+s.credits+' 学分     ·     '+s.life.visits+' 次社团活动',948,31,'#826340');
   let url=canvas.toDataURL('image/jpeg',.94);area.innerHTML='<img id="gradTogether" style="display:block;width:100%;border-radius:13px" alt="毕业留影" src="'+url+'"><small>含游戏昵称和成绩，可以长按图片保存。</small><a download="CPUlife-毕业合影.jpg" class="photoSave" href="'+url+'">保存合影</a>'
  };
  pic.src=lake?ASSETS.park:ASSETS.gate
 }
 function handle(cmd,i){
   switch(cmd){
    case 'semesters':open();break;
    case 'semPick':choose(i);break;
    case 'seniorPic':group();break;
    case 'semConfirm':pop('换回快速模式？',notice('升学不再要求完成学期活动。记录和奖励保留，升学后不能回头补做。')+button('semMode','换回快速模式',0,'primary')+button('semesters','继续八学期模式'));break;
    case 'semMode':if(s.life.year<4){s.calendar.on=i===1;render();open()}break;
    default:return false
   }return true
 }
 return {blank,restore,goal,current,bar,handle}
})();

const Life=(()=>{
 const clubs=['星空社','学生会','志愿服务队'];
 const peers=['小满','阿程','乔乔'];
 const years=['大一','大二','大三','大四','毕业后'],themes=['新生的第一张社团卡','第一次站上商赛舞台','药店里的实习手记','答辩后的那束花','青春纪念册'];
 const skills=['需求预测','店员排班','成本控制','校园促销','新供应商'];
 const details=['开门前能看到准确的需求件数。','招募店员后可委托营业，每次 1 小时、2 体力、15 元。','宣传和升级费用省 20%，解锁利润表。','策划一次活动，下次营业的预计需求提高 40%。','接入新供应商，可采购校园出行包，不限店铺等级。'];
 const limits=[12,28,46,64];
 const topics=['校园消费行为','门店存货管理','公益项目运营'];
 const exits=['医药企业管培生','读研深造','社区药店合伙人','校园公益项目发起人','复合型创业导师','校园活动策划人'];
 function init(){return {scene:-1,lastScene:-1,hintDay:0,hintId:-1,cards:[],year:0,club:-1,visits:0,lastClub:0,met:[0,0,0],bond:[0,0,0],catDay:0,comp:0,intern:0,topic:-1,thesis:0,career:-1,collection:[],staff:false,promo:false,stamps:[],legacy:false}}
 const num=(x,min,max,def=min)=>Number.isInteger(x)&&x>=min&&x<=max?x:def;
 function restore(s,input){
  let d=s.life,l=input.life||{},sty=input.style||{};if(Array.isArray(l.cards))d.cards=[...new Set(l.cards.filter(c=>typeof c==="string"&&c.startsWith("CPU-V1-")&&Post.unpack(c)))].slice(0,8);
  for(let [k,n,max] of [["scene",-1,7],["lastScene",-1,7],["hintDay",0,s.day],["hintId",-1,BANK.length-1],['year',0,4],['club',-1,2],['visits',0,100000],['lastClub',0,s.day],['catDay',0,s.day],['comp',0,3],['intern',0,3],['topic',-1,2],['thesis',0,3],['career',-1,5]])d[k]=num(l[k],n,max);
  d.met=d.met.map((_,i)=>num(l.met?.[i],0,s.day));d.bond=d.bond.map((_,i)=>num(l.bond?.[i],0,10));
  for(let k of ['staff','promo','legacy'])d[k]=l[k]===true;
  d.stamps=Array.isArray(l.stamps)?l.stamps.slice(0,4).map(x=>num(x,1,s.day)):[];d.collection=exits.map((_,i)=>i).filter(i=>Array.isArray(l.collection)&&l.collection.includes(i));
  if(input.version<3&&s.credits>=40)d.legacy=true;
  if(d.year===4&&d.career<0)d.year=3;
  if(d.topic<0)d.thesis=0;
  if(s.skin!==null)s.style={fit:sty.fit===4&&!d.visits?s.skin:num(sty.fit,0,8,s.skin),dye:num(sty.dye,0,3),spec:num(sty.spec,0,2),tone:num(sty.tone,0,3),...Face40.read(sty)};
 }
 const mastered=(s,i)=>s.mastered.filter(k=>QUESTIONS[k].course===i).length;
 const skill=(s,i)=>skillOf.some((x,j)=>x===i&&s.units[j]>0&&mastered(s,j)>=2);
 const cost=(s,n)=>skill(s,2)?Math.round(.80*n):n;
 const supply=(s,i)=>i===3?skill(s,4):i<s.shopLevel;
 function tasks(s){
  let l=s.life,j=l.year;
  if(j>=4)return [];
  let req=Track.tasks(s)||[
  [['报名一个社团',l.club>=0?1:0,1,'clubs'],['参加社团活动',l.visits,1,'clubs'],['结识一位同学',l.bond.filter(x=>x>0).length,1,'peers']],
  [['在创业中心开店',s.open?1:0,1,'startup'],['累计售出商品',s.salesCount,15,'shop'],['完成校园商赛',l.comp,3,'casework']],
  [['解锁课程能力',skills.filter((_,i)=>skill(s,i)).length,3,'skills'],['店铺等级',s.shopLevel,2,'shop'],['实习轮岗',l.intern,3,'casework']],
  [['期中考试最高分',Math.max(0,...s.scores.map(a=>a[0])),60,'class'],['毕业论文与答辩',l.thesis,3,'casework']]
  ][j];
  return [['累计学分',s.credits,limits[j],'class'],...req,...Almanac.goal(s)]
 }
 function done(s){return tasks(s).every(x=>x[1]>=x[2])}
 function options(s){
  let bonds=s.life.bond.filter(x=>x>=4).length,mid=Math.max(...s.scores.map(x=>x[0]));
  return [[true,'完成四年任务即可'],[(mid>=80&&s.credits>=75)||(s.plus.progress[1]===3&&mid>=70),'完成研究汇报且期中达 70 分，或期中达 80 分且有 75 学分'],[s.shopLevel>=3&&s.profit>=1000,'药店达到 3 级，经营利润至少 1,000 元'],[(s.life.visits>=4&&bonds>=2)||s.plus.vol>=4,'志愿服务 4 次，或参加 4 次社团活动且两人好感度达 4'],[s.credits>=90&&s.profit>=2000&&bonds>=3&&skills.every((_,i)=>skill(s,i)),'90 学分，经营利润达到 2,000 元，三人好感度都达 4，解锁全部课程能力'],[s.plus.progress[4]===3||s.plus.progress[5]===3||(s.life.visits>=6&&bonds>=3),'完成竞选或校庆项目，或参加 6 次社团活动且三人好感度都达 4']]
 }
 return {clubs,peers,years,themes,skills,details,limits,topics,exits,init,restore,mastered,skill,cost,supply,tasks,done,options}
})();
