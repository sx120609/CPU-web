'use strict';
function state50(v={},old=null){
 v=v||{};
 const num=(n,m=100000)=>Number.isInteger(n)&&n>=0&&n<=m?n:0,valid=(n,m)=>num(n,m)===n;
 const day=old?.day||1;
 const a={start:num(v.start,day),test:null,friend:null,seen:num(v.seen,day),played:num(v.played,day),album:num(v.album,255),bonus:num(v.bonus,15),days:{},visits:Array.from({length:8},(_,i)=>num(v.visits?.[i],1e8)),trades:[],mom:[],partial:old&&v.partial===undefined?true:!!v.partial};
 if(Array.isArray(v.test)&&v.test[0]&&valid(v.test[0],day)&&valid(v.test[1],14)&&valid(v.test[2],100))a.test=v.test.slice(0,3);
 if(Array.isArray(v.friend)&&v.friend[0]&&valid(v.friend[0],day)&&valid(v.friend[1],2))a.friend=v.friend.slice(0,2);
 if(Array.isArray(v.trades))for(let e of v.trades.slice(0,7)){
  if(!Array.isArray(e)||!valid(e[0],day)||!valid(e[2],100)||!Array.isArray(e[1])||e[1].length!==GOODS.length||!e[1].every(r=>Array.isArray(r)&&r.length===4&&r.every(x=>valid(x,1e4))&&r[2]<=r[0]&&r[2]<=r[1]))continue;
  a.trades.push([e[0],e[1],e[2]])
 }
 if(Array.isArray(v.mom))a.mom=v.mom.filter(m=>Array.isArray(m)&&valid(m[0],day)&&valid(m[1],7)&&valid(m[2],1)).slice(-28).map(m=>m.slice(0,3));
 if(v.days&&typeof v.days==='object')for(let d of Object.keys(v.days).sort().slice(-730)){if(SeasonData.validDate(d)&&valid(v.days[d],1e6))a.days[d]=v.days[d]}
 else if(old)for(let [dt,,min] of old.days40.history)a.days[dt]=(a.days[dt]||0)+min;
 return a
}

const $=id=>document.getElementById(id),map=$('map'),modal=$('modal');
const key='yaoda-life.portable.v1',backup=key+'.manual',money=n=>(n<0?'−':'')+'¥'+Math.abs(n).toLocaleString('zh-CN');
const escapeText=t=>String(t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const sum=a=>a.reduce((x,y)=>x+y,0), place=id=>PLACES.find(p=>p.id===id);
function loadSlot(slot){try{return Engine.normalize(JSON.parse(HostStore.getItem(slot)))}catch{return null}}
let s=loadSlot(key)||loadSlot(backup)||Engine.fresh(), tab='actions',course=s.lesson, timer,audio,hold,route=[],arrival=null;
const v={x:s.x,y:s.y,target:null,moving:false};
function save(slot=key){Five.track();NX.sync(s);try{HostStore.setItem(slot,JSON.stringify(s));$('saveState').textContent='✓ 进度已保存在本机';return true}catch{$('saveState').textContent='浏览器不让保存进度';return false}}
function toast(msg){(modal.open?modal:document.body).appendChild($('toast'));clearTimeout(timer);$('toast').hidden=false;$('toast').textContent=msg;timer=setTimeout(()=>$('toast').hidden=true,2900)}
function tone(hz=660){if(!s.sound)return;try{audio=audio||new AudioContext();audio.resume();let o=audio.createOscillator(),g=audio.createGain();o.type='triangle';o.frequency.value=hz;g.gain.setValueAtTime(.065,audio.currentTime);g.gain.exponentialRampToValueAtTime(.0001,audio.currentTime+.18);o.connect(g).connect(audio.destination);o.start();o.stop(audio.currentTime+.19)}catch{}}
function pop(title,html){Shelf.clearRead();modal.classList.remove('imm410');stop();$('toast').hidden=true;$('modalTitle').textContent=title;$('modalBody').innerHTML=html;$('closeModal').hidden=$('welcome').hidden&&s.activeQuiz!==null;if(!modal.open)modal.showModal();modal.scrollTop=0;
 const pic=$('modalBody').querySelector('.say40.reply img.feeling');
 if(pic&&hasLook(s)&&s.style){
   const c=document.createElement('canvas');c.width=c.height=220;c.className='feeling selfFace42';c.setAttribute('aria-label','我的形象');pic.replaceWith(c);
   LiveFace.paint(c,s.skin,s.style,0,3)
 }
}
modal.oncancel=e=>{if($('welcome').hidden&&s.activeQuiz!==null)e.preventDefault()};
$('closeModal').onclick=()=>modal.close();
function button(id,title,arg='',cls=''){return '<button class="'+cls+'" data-cmd="'+id+'" data-arg="'+arg+'">'+title+'</button>'}
function action(id,title,detail,cost='',arg='',pic='star'){return button(id,icon(pic)+'<span class="atext"><strong>'+title+'</strong><small>'+detail+'</small></span><span class="cost">'+cost+'</span>',arg,'action')}
const sub=t=>'<h3 class="section-title">'+t+'</h3>',notice=t=>'<div class="notice">'+t+'</div>';
function head(id,t,d){return '<div class="panel-head">'+icon(id)+'<div><h2>'+t+'</h2><div class="muted">'+d+'</div></div></div>'}
function mini(list){return '<div class="mini-grid">'+list.map(([a,b])=>'<div class="mini"><label>'+a+'</label><strong>'+b+'</strong></div>').join('')+'</div>'}
const go=(id,title)=>action('go',title||'前往'+place(id).name,place(id).desc,'',id,id);
const furniture=['绿植','双人沙发','编织地毯','电脑桌','风景挂画'];
const logList=n=>s.logs.slice(0,n).map(l=>'<div class="logitem"><small>第 '+l.day+' 天　'+l.hour+':00</small>'+escapeText(l.text)+'</div>').join('');

function talk(i,text){return '<div class="speech">'+(i?Cast.face(0):Cast.player())+'<div><b>'+(i?'小满 · 经管学姐':(s.nickname?escapeText(s.nickname)+'的手记':'我的校园手记'))+'</b>'+text+'</div></div>'}
document.documentElement.style.setProperty('--books','url('+location.origin+ASSETS.rooms[2]+')');
const Packed43=(()=>{
 const lut=new Uint8Array(128);
 for(let i=33,k=0;i<127;i++)if(i!==60&&i!==34&&i!==92)lut[i]=k++;
 function url(src){
  const pos=src.indexOf('|'),len=Number(src.slice(1,pos)),bytes=new Uint8Array(len);
  let word=0,bits=0,j=0,binary='';
  for(let i=pos+1;i<src.length;i+=2){
   word|=(lut[src.charCodeAt(i)]+91*lut[src.charCodeAt(i+1)])<<bits;bits+=13;
   while(bits>=8&&j<len){bytes[j++]=word&255;word>>>=8;bits-=8}
  }
  for(let i=0;i<len;i+=8192)binary+=String.fromCharCode.apply(null,bytes.subarray(i,i+8192));
  return (src[0]==='j'?'data:image/jpeg;base64,':'data:image/webp;base64,')+btoa(binary)
 }
 function album(data){
  const pics=[];for(let i=0;i<data.length;i++)Object.defineProperty(pics,i,{enumerable:true,get(){
   return data[i][0]==='w'?data[i]=url(data[i]):data[i]
  }});return pics
 }
 return {url,album}
})();

const Frames=(()=>{
 const key='cpulife.shutter.37', choices=[3,5,0];
 const art=Packed43.album(["/games/cpu-life/assets/7dc4bbace86bf401.webp","/games/cpu-life/assets/3e9877cacd079914.webp","/games/cpu-life/assets/bd768b084c089f88.webp","/games/cpu-life/assets/ed240b2be33bca3f.webp","/games/cpu-life/assets/7edd53f32ed750ce.webp","/games/cpu-life/assets/acd6c946bcd1b60a.webp","/games/cpu-life/assets/ee8ae5e32bfc4a64.webp","/games/cpu-life/assets/efe987b6b8b8c70d.webp","/games/cpu-life/assets/6e5c29ae4371399d.webp","/games/cpu-life/assets/c8981f7baf6682a8.webp","/games/cpu-life/assets/e8c4b602280e8036.webp","/games/cpu-life/assets/bbc52685ce219ae7.webp","/games/cpu-life/assets/daf855c8824376d9.webp","/games/cpu-life/assets/469e0b317d4ce93f.webp","/games/cpu-life/assets/40a285dbc3949a97.webp","/games/cpu-life/assets/faefed0b012a6143.webp","/games/cpu-life/assets/292f02973a065f15.webp","/games/cpu-life/assets/ed9396e2b67e4adf.webp","/games/cpu-life/assets/a7ad737b94a0647c.webp","/games/cpu-life/assets/f35c3b4fe5f6c896.webp","/games/cpu-life/assets/26ea717d54e5ae3b.webp","/games/cpu-life/assets/524c4096a6e02f4d.webp","/games/cpu-life/assets/7bc4bb0047a19d45.webp","/games/cpu-life/assets/f0bf275091ae2835.webp","/games/cpu-life/assets/8bec380cc076c536.webp","/games/cpu-life/assets/c6301ff77034ea74.webp","/games/cpu-life/assets/9d397077dc0a5a91.webp","/games/cpu-life/assets/8229cfdf241cae64.webp","/games/cpu-life/assets/6baef968bbb5b53b.webp","/games/cpu-life/assets/00c6bb3324ececf1.webp","/games/cpu-life/assets/3121fd930de5ca9a.webp","/games/cpu-life/assets/aa02ce8910d0fedf.webp","/games/cpu-life/assets/79913d7f66ef1235.webp","/games/cpu-life/assets/e5104a331f5c14a9.webp","/games/cpu-life/assets/5089e09fa584d10c.webp","/games/cpu-life/assets/72127023b8a03209.webp","/games/cpu-life/assets/ebf38806865e5a1d.webp","/games/cpu-life/assets/2c689ec00b42f5d4.webp","/games/cpu-life/assets/084d6281ff57ff09.webp","/games/cpu-life/assets/b6c0942022d42f0f.webp","/games/cpu-life/assets/06e90a0807c1a7d9.webp","/games/cpu-life/assets/7d2617109af25aa5.webp","/games/cpu-life/assets/58b5f8a11a1ab94f.webp","/games/cpu-life/assets/bb2a2be7d3722e75.webp","/games/cpu-life/assets/8d1b35290d01944c.webp"]);
 const classPhoto=i=>[0,0,2,0,0,1,1,1,1,1,2,8,2,1,0][i]??0;
 let duration=3,started=0,left=0,id=0,paused=false,ready=false,after=null,slide=-1;
 try{let val=HostStore.getItem(key);if(val!==null&&choices.includes(+val))duration=+val}catch{}
 const box=document.createElement('dialog');box.id='memoryShot';box.setAttribute('aria-label','校园留影');document.body.appendChild(box);
 const scenes={
  study:['教学楼','上课铃响了。',0],read:['图书馆','在窗边留了个座。',3],
  rest:['宿舍 · 小憩','把闹钟往后拨一点。',4],sleep:['宿舍 · 晚安','拉上床帘，明天见。',5],
  work:['食堂 · 值班','今天轮到我打菜。',7],eat:['食堂 · 用餐','一碗热腾腾的面，刚刚好。',6],
  open:['模拟药店 · 开业','第一天开门，请多关照。',9],sell:['模拟药店 · 营业','柜台前的一天结束了。',10],
  delegate:['模拟药店 · 委托','店员发来了今天的账单。',11],research:['创业中心 · 调研','走，去听听大家怎么说。',12],buy:['模拟药店 · 到货','新货到了。',17]
 };
 const visible=()=>box.open;
 function end(){
   cancelAnimationFrame(id);ready=false;const done=after;after=null;
   if(box.open)box.close();box.textContent='';if(done)done()
 }
 function tick(t){
   if(!box.open||paused||!ready)return;
   if(!document.hidden)left-=Math.min(Math.max(0,t-started),250);
   started=t;if(left<=0)return end();
   let ratio=left/((duration||3)*1000);
   if(slide!==-1&&ratio<.69){$('snapPhoto').src=art[slide];slide=-1}
   $('shotGauge').style.transform='scaleX('+ratio+')';
   $('shotSec').textContent=Math.ceil(left/1000)+' 秒';id=requestAnimationFrame(tick)
 }
 function run(){cancelAnimationFrame(id);if(!paused&&ready){started=performance.now();id=requestAnimationFrame(tick)}}
 function play(entry,force=false,done){
   if(!entry||(!duration&&!force)){if(done)done();return}
   if(box.open)end();
   let [place,caption,src,day=s.day,second=-1]=entry;
   let date='第 '+day+' 天　/　'+['春','夏','秋','冬'][Math.floor((day-1)/7)%4]+'　·　'+place;
   paused=force;left=(duration||3)*1000;after=done;slide=second;ready=false;
   box.innerHTML='<div class="still"><img id="snapPhoto" alt=""><div class="shotWords"><small>'+escapeText(date)+'</small><strong>'+escapeText(caption)+'</strong></div><div class="shotBar"><i id="shotGauge"></i></div></div><footer><small id="shotSec">'+(paused?'已暂停':duration+' 秒')+'</small><button id="holdShot">'+(paused?'播放':'暂停')+'</button><button id="skipShot">继续　›</button></footer>';
   const img=$('snapPhoto');img.alt=place+' · '+caption;
   img.onload=()=>{if(img!==$('snapPhoto')||ready)return;ready=true;run()};
   img.onerror=()=>{if(img===$('snapPhoto'))end()};
   img.src=typeof src==='number'?art[src]:src;
   if(second!==-1){let next=new Image();next.src=art[second]}
   $('skipShot').onclick=end;
   $('holdShot').onclick=()=>{
    paused=!paused;
    $('holdShot').textContent=paused?'播放':'暂停';
    $('shotSec').textContent=paused?'已暂停':Math.ceil(left/1000)+' 秒';
    run()
   };
   box.oncancel=e=>{e.preventDefault();end()};
   stop();box.showModal();box.scrollTop=0;
 }
 let purchased=null,buyDay=-1;
 function show(k,arg,summary){
   let v=scenes[k];if(!v)return;
   if(k==='buy'){if(purchased===s&&buyDay===s.day)return;purchased=s;buyDay=s.day}
   const caption=k==='study'||k==='read'?COURSES[arg]+' · '+UNITS[arg*20+s.units[arg]-1].name:
    ['work','buy','research'].includes(k)?summary.split(' 达成目标')[0]:v[1];
   play([v[0],caption,k==='study'?classPhoto(arg):v[2],k==='sleep'?s.day-1:s.day])
 }
 function bus(target,spot){if(visible())return;
   if(modal.open)modal.close();
   const lake=target==='park',night=s.hour>=18;
   const arrive=()=>{switchScene(target);if(lake&&Number.isInteger(spot))Park.visit(spot)};
   if(s.scene===target)return arrive();
   const endName=lake?'湖畔区':'教学区';
   play(['校车　→　'+endName,lake?(night?'湖面映着车灯，下一站，湖畔区。':'穿过柳荫，湖心桥就在窗外。'):(night?'教学楼还亮着灯，到站了。':'钟楼到了，别忘了拿书包。'),night?(lake?39:40):s.hour>=16?38:41,s.day,night?-1:lake?36:37],false,arrive)
 }
 function ride(){
   if(s.plus.bike)play(['校园单车','踩上踏板，沿着林荫道出发。',42])
 }
 function options(){
  return '<div class="shotSettings"><strong>行动留影</strong><div>'+choices.map(n=>button('photoTime',n?n+' 秒':'关闭',n,duration===n?'primary':'')).join('')+'</div></div>'
 }
 function set(n){if(choices.includes(n)){duration=n;try{HostStore.setItem(key,''+n)}catch{}settings()}}
 return {options,set,show,play,visible,end,bus,ride,photo:n=>art[n],classPhoto}
})();

const FocusRoom=(()=>{
 const perms=[[0,1,2],[1,2,0],[0,2,1],[2,1,0],[1,0,2],[2,0,1]];
 const ranges=['全册','前十节','后十节','已学章节','自测错题','收藏题'];
 let subject=0,kind=0,count=10,pending=null,saved=true,changed=false;
 function data(){return s.practice}
 const test=c=>data().papers[c],live=a=>a&&a.picks.length<a.ids.length;
 const isWrong=id=>(data().seen[id]||0)>3,inStar=id=>data().stars.includes(id);
 const pickText=(q,n)=>q.opts[(n-1)%3];
 const status=(n,id)=>n>3?'上次选了「'+pickText(BANK[id],n)+'」':'';
 const button2=(a,b)=>'<div class="frPair">'+a+b+'</div>';
 function recent(c){data().recents=[c,...data().recents.filter(k=>k!==c)]}
 function persist(){saved=save();changed=true}
 modal.addEventListener('close',()=>{if(!changed||!$('welcome').hidden)return;changed=false;if(!modal.open)render()});
 function resumeCard(){
  const c=data().recents.find(j=>live(test(j)));
  if(c===undefined)return '';
  const a=test(c);
  return button('resumeQuiz','<span>'+icon('book')+'</span><div><small>自习室 · 已答 '+a.picks.length+' / '+a.ids.length+'</small><b>'+COURSES[c]+'</b></div><em>接着答 ›</em>',c,'frContinue')
 }
 function banner(c){
  let all=BANK.filter(q=>q.course===c),touched=all.filter(q=>data().seen[q.id]),wrong=touched.filter(q=>isWrong(q.id)).length;
  const tip=touched.length===0?'第一组，从五题热身开始也好。':wrong?'回头再做一遍，看看卡在哪儿。':touched.length===all.length?'这一门的题都答对过啦。':'今天再认识几个知识点吧。';
  return '<div class="frHero">'+Cast.art(4+c%3,'frActor')+'<small>校园自习室　/　'+(c%3===0?'小满':c%3===1?'阿程':'乔乔')+'</small><b>'+COURSES[c]+'</b><span>'+tip+'</span><div><i style="width:'+Math.round(100*touched.length/all.length)+'%"></i></div><small>已练 '+touched.length+' / '+all.length+'　·　待订正 '+wrong+'</small></div>'
 }
 function filtered(c,k){
  return BANK.filter(q=>{if(q.course!==c)return false;
   let n=UNITS[q.unit].n;
   return k===1?n<=10:k===2?n>10:k===3?n<=s.units[c]:k===4?isWrong(q.id):k===5?inStar(q.id):true
  })
 }
 const check=id=>inStar(id)?'★ 已收藏':'☆ 收藏';
 function star(id){return '<button class="frStar" data-cmd="markPractice" data-arg="'+id+'" aria-pressed="'+inStar(id)+'">'+check(id)+'</button>'}
 const sumCorrect=p=>p.picks.filter((n,j)=>BANK[p.ids[j]].correct===n).length;
 function choose(c,mode=0){
  subject=COURSES[c]?c:0;kind=mode;pending=null;
  pop('自习室',School.select(subject,'mockPick')+'<div id="frOptions"></div>');
  options()
 }
 function options(){
  const c=subject,a=test(c),w=filtered(c,4).length,f=filtered(c,5).length;
  const sessions=data().recents.filter(j=>j!==c&&live(test(j)));
  const report=a&&!live(a)?button('showResult','上次自测　'+sumCorrect(a)+' / '+a.ids.length+'　·　查看解析',c,'frLast'):'';
  $('frOptions').innerHTML=banner(c)+(live(a)?button('resumeQuiz','接着答　第 '+(a.picks.length+1)+' / '+a.ids.length+' 题',c,'primary'):report)+
   '<div class="frPair">'+button('practiceList','错题本　'+w,4)+button('practiceList','收藏题　'+f,5)+'</div>'+
   '<div class="frPicker"><label>练习范围<select class="uniPick" id="frKind">'+ranges.map((t,j)=>'<option value="'+j+'" '+(kind===j?'selected':'')+'>'+t+'</option>').join('')+'</select></label><label>每组题量<select class="uniPick" id="frCount">'+[5,10,20].map(n=>'<option value="'+n+'" '+(count===n?'selected':'')+'>'+n+' 题</option>').join('')+'</select></label></div>'+
   '<div id="frStart"></div><small class="frSub">每题作答后都有解析。优先抽新题，不扣体力，不影响学分和绩点。</small>'+
   button2(button('practiceStats','复习记录'),button('sRelated','相关资料　›',c))+
   (sessions.length?sub('其他未完成的练习')+sessions.map(j=>button('resumeQuiz',COURSES[j]+' · 已答 '+test(j).picks.length+' / '+test(j).ids.length,j)).join(''):'');
  range()
 }
 function range(){
  const n=filtered(subject,kind).length,m=Math.min(count,n);
  $('frStart').innerHTML=m?button('testNow',(live(test(subject))?'另开一组':'开始自测')+'　·　'+m+' 题',0,live(test(subject))?'':'primary'):
  '<div class="frEmpty">'+(kind===3?'还没学过这一门，可以先选全册。':kind===4?'还没有待订正的错题。':'答题时点星号，把想回看的题放在这里。')+'</div>'
 }
 document.addEventListener('change',e=>{
  if(e.target.id==='mockPick'){subject=+e.target.value;kind=0;options()}
  if(e.target.id==='frKind'){kind=+e.target.value;range()}
  if(e.target.id==='frCount'){count=+e.target.value;range()}
 });
 function shuffle(a){for(let i=a.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
 function draw(){
  let prev=new Set(test(subject)?.ids||[]),seen=data().seen;
  const rank=id=>!seen[id]?0:isWrong(id)?1:2;
  const pool=shuffle(filtered(subject,kind)).sort((a,b)=>rank(a.id)-rank(b.id)||Number(prev.has(a.id))-Number(prev.has(b.id)));
  let ids=[],units=new Set(),reserve=[];
  for(let n=0;n<=2;n++){
    for(let q of pool.filter(q=>rank(q.id)===n)){
     if(units.has(q.unit))reserve.push(q.id);else {ids.push(q.id);units.add(q.unit)}
    }
    ids.push(...reserve);reserve=[]
  }
  return ids.slice(0,count)
 }
 function start(){
  if(!$('mockPick'))return;
  const c=+$('mockPick').value;
  if(c!==subject){subject=c;kind=0}
  let ids=draw();if(!ids.length)return options();
  if(live(test(c))){
   pending={ids,c,kind};
   return pop('替换这门课的进度？','<p>'+COURSES[c]+' 的上一组已答 '+test(c).picks.length+' / '+test(c).ids.length+' 题。另开一组会结束这组练习，已记录的错题和收藏会保留。</p>'+button('resumeQuiz','继续原来的练习',c,'primary')+button('confirmRound','另开一组',c)+button('mock','返回',c))
  }
  begin(c,ids,kind)
 }
 function begin(c,ids,k){
  if(!ids.length||live(test(c))&&pending?.c!==c)return;
  pending=null;subject=c;
  data().papers[c]={ids,picks:[],kind:k,orders:ids.map(()=>Math.floor(Math.random()*6))};
  recent(c);persist();ask(c)
 }
 function ask(c){
  subject=c;let p=test(c);
  if(!p)return choose(c);
  if(!live(p))return result(c);
  const pos=p.picks.length,q=BANK[p.ids[pos]],unit=UNITS[q.unit],n=p.ids.length;
  pop('自测　'+(pos+1)+' / '+n,'<div class="frProgress">'+p.ids.map((_,j)=>'<i class="'+(j===pos?'here':j<pos?'answered':'')+'"></i>').join('')+
    '</div><div class="frLine"><b>'+COURSES[c]+' · 第 '+unit.n+' 节</b>'+star(q.id)+'</div><p class="question">'+q.q+'</p>'+
    perms[p.orders[pos]].map((a,j)=>button('testAnswer','<i>'+'ABC'[j]+'</i><span>'+q.opts[a]+'</span>',a,'frAnswer')).join('')+
    '<details class="rxHint"><summary>先看知识点 · '+unit.name+'</summary><p>'+unit.def+'。</p></details>'+
    '<small class="frSub">'+(saved?'已保存 '+pos+' 题。选择一个选项，立即查看解析。':'浏览器不让保存进度，关掉页面会丢失。')+'</small>'+button('done',saved?'稍后继续':'暂时退出'))
 }
 function answer(n){
  const c=subject,p=test(c);
  if(!live(p)||![0,1,2].includes(n)||!modal.querySelector('.frAnswer'))return;
  const id=p.ids[p.picks.length];
  p.picks.push(n);
  data().seen[id]=n+1+(n!==BANK[id].correct?3:0);
  if(!live(p)){data().log.push([c,sumCorrect(p),p.ids.length]);data().log=data().log.slice(-60)}
  recent(c);persist();feedback(c)
 }
 function feedback(c){
  const p=test(c);if(!p||!p.picks.length)return choose(c);
  const j=p.picks.length-1,q=BANK[p.ids[j]],pick=p.picks[j],right=pick===q.correct,ord=perms[p.orders[j]],u=UNITS[q.unit];
  pop((right?'答对了':'再看一遍')+'　'+(j+1)+' / '+p.ids.length,
   '<div class="frLine"><b>'+COURSES[c]+' · '+u.name+'</b>'+star(q.id)+'</div>'+
   '<p class="question">'+q.q+'</p>'+
   '<section class="rxFeedback" aria-live="polite">'+
   (!right?'<div class="rxChosen">你选了 '+('ABC'[ord.indexOf(pick)])+'　'+q.opts[pick]+'</div>':'')+
   '<div class="rxGood">正确答案 '+('ABC'[ord.indexOf(q.correct)])+'　'+q.opts[q.correct]+'</div>'+
   '<p>'+q.why+'</p></section>'+
   button('frNext',live(p)?'下一题　›':'查看本组成绩',c,'primary')+
   '<details class="rxHint"><summary>回看知识点 · '+u.name+'</summary><p>'+u.def+'。</p><p>'+u.why+'。</p></details>'+
   (!saved?notice('浏览器不让保存进度，关掉页面会丢失。'):'')+button('done',live(p)?'稍后继续':'完成'))
 }
 function entry(q,pick,open=false){
   let u=UNITS[q.unit],correct=pick===q.correct;
   return '<details class="frDetail" '+(open?'open':'')+'><summary><strong>'+(pick==null?'☆':correct?'✓':'✗')+' '+u.name+'</strong>　'+q.q+'</summary>'+
    (pick!=null&&!correct?'<p class="frError">你选了　'+q.opts[pick]+'</p>':'')+'<p><b>答案　'+q.opts[q.correct]+'</b><br>'+q.why+'</p>'+
    '<div class="frNote"><small>第 '+u.n+' 节　'+u.name+'</small>'+u.def+'。</div>'+star(q.id)+'</details>'
 }
 function result(c){
  let p=test(c);if(!p||live(p))return;
  subject=c;
  const good=sumCorrect(p),miss=p.ids.length-good;
  pop('自测完成','<div class="frSummary"><small>'+COURSES[c]+' · '+ranges[p.kind]+'</small><b>'+good+' / '+p.ids.length+' 题正确</b><span>'+(miss?'先回看这 '+miss+' 道错题。':'全对！可以换个章节试试。')+'</span></div>'+
    (miss?button('redoTest','重练本组错题 · '+miss+' 题',c,'primary'):'')+button2(button('mock','返回自习室',c),button('sRelated','相关资料',c))+
    p.ids.map((id,j)=>entry(BANK[id],p.picks[j],BANK[id].correct!==p.picks[j])).join('')+button('done','完成'))
 }
 function notebook(k){
  const c=subject,bank=filtered(c,k);
  pop(COURSES[c]+' · '+(k===4?'错题本':'收藏题'),'<small>这里记录自测题，游戏考试错题仍在学业档案。自测订正后会自动移出错题本。</small>'+
   (bank.length?button2(button('practiceAgain','集中练习',k,'primary'),button('practiceExport','导出文本',k))+
    bank.map(q=>entry(q,data().seen[q.id]?((data().seen[q.id]-1)%3):null)).join(''):'<div class="frEmpty">'+(k===4?'没有待订正的题。':'点题目旁的星号就能收藏。')+'</div>')+button('mock','回到自习室',c))
 }
 function download(k){
  let qs=filtered(subject,k),label=COURSES[subject]+' · '+ranges[k];if(!qs.length)return toast('当前列表是空的');
  let rows=qs.map((q,i)=>(i+1)+'. '+q.q+'\n'+q.opts.map((v,j)=>'ABC'[j]+'. '+v).join('\n'));
  let keys=qs.map((q,i)=>(i+1)+'. '+q.opts[q.correct]+'　'+status(data().seen[q.id],q.id)+'\n'+q.why+'\n第 '+UNITS[q.unit].n+' 节 · '+UNITS[q.unit].name);
  const link=document.createElement('a');link.download='药大人生-'+label+'.txt';link.href=URL.createObjectURL(new Blob(['\uFEFF'+label+'（自编练习）\n\n'+rows.join('\n\n')+'\n\n答案与解析\n\n'+keys.join('\n\n')],{type:'text/plain;charset=utf-8'}));link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000)
 }
 function stats(){
  const x=data(),tot=Object.keys(x.seen).length;
  let list=COURSES.map((n,i)=>[i,filtered(i,0).filter(q=>x.seen[q.id]).length,filtered(i,4).length,filtered(i,5).length]).filter(t=>t[1]||t[3]||live(test(t[0]))).sort((a,b)=>b[2]-a[2]);
  pop('复习记录','<div class="frSummary"><small>自习室　/　15 门课程</small><b>已练 '+tot+' / '+BANK.length+' 题</b><span>待订正 '+Object.keys(x.seen).filter(isWrong).length+'　·　已收藏 '+x.stars.length+'</span></div>'+
    (list.length?list.map(([c,num,err,starred])=>button('mock','<b>'+COURSES[c]+'</b><small>已练 '+num+'　·　待订正 '+err+'　·　收藏 '+starred+'</small>',c,'frRecord')).join(''):'<p>完成第一道题后，这里就会显示各科进度。</p>')+
    (x.log.length?sub('最近完成的练习')+x.log.slice(-7).reverse().map(([c,r,t])=>'<div class="uniDay"><span>'+COURSES[c]+'</span><b>'+r+' / '+t+'</b></div>').join(''):'')+button('mock','返回自习室',subject))
 }
 function handle(cmd,i){
  switch(cmd){
   case 'mock':choose(i);break;
   case 'testNow':start();break;
   case 'testAnswer':answer(i);break;
   case 'frNext':ask(i);break;
   case 'showResult':result(i);break;
   case 'confirmRound':if(pending&&pending.c===i)begin(i,pending.ids,pending.kind);break;
   case 'redoTest':{let a=test(i);if(a&&!live(a))begin(i,a.ids.filter((id,j)=>BANK[id].correct!==a.picks[j]),4);break}
   case 'resumeQuiz':pending=null;ask(i);break;
   case 'practiceList':notebook(i);break;
   case 'practiceAgain':choose(subject,i);break;
   case 'practiceExport':download(i);break;
   case 'practiceStats':stats();break;
   case 'markPractice':{
    if(inStar(i))data().stars=data().stars.filter(t=>t!==i);else data().stars.push(i);
    modal.querySelectorAll('[data-cmd=markPractice][data-arg="'+i+'"]').forEach(el=>{el.setAttribute('aria-pressed',inStar(i));el.textContent=check(i)});
    persist();if(!saved)toast('浏览器不让保存进度');break
   }
   default:return false
  }
  return true
 }
 return {handle,resumeCard}
})();

const School=(()=>{
 const choices=(arr,i)=>arr.map((n,j)=>'<option value="'+j+'"'+(i===j?' selected':'')+'>'+escapeText(n)+'</option>').join('');
 function setup(){
  $('majorPick').innerHTML=choices(STUDIES.map(x=>x[0]),s.major);
 }
 function set(j,plan){
  if(!STUDIES[j])return;
  if(plan)s.plus.plan=STUDIES[j].slice(1).concat(-1,-1);
  if(s.major!==j||plan){course=STUDIES[j][1];s.lesson=course}
  s.major=j
 }
 function order(){
  return [...new Set([...STUDIES[s.major].slice(1),...COURSES.keys()])]
 }
 function select(i,id='classPick'){
  return '<select class="uniPick" aria-label="切换课程" id="'+id+'">'+order().map((j,k)=>(k===0?'<optgroup label="'+(s.major?'方向推荐':'经济管理')+'">':k===5?'</optgroup><optgroup label="跨专业选修">':'')+'<option value="'+j+'" '+(i===j?'selected':'')+'>'+COURSES[j]+' · '+s.units[j]+'/20</option>').join('')+'</optgroup></select>'
 }
 function switcher(){
  return '<div class="uniPickRow">'+select(course)+button('faculty','选修方向')+'</div>'
 }
 function menu(){
  const t=STUDIES[s.major];
  pop('选择学习方向','<div class="libraryIntro"><b>跨专业选课</b><small>游戏推荐课表，所有课程都能自由选修。换方向会保留已学章节、学分和成绩。</small></div><select class="uniPick" aria-label="学习方向" id="focusPick">'+choices(STUDIES.map(x=>x[0]),s.major)+'</select><div id="previewPlan"></div><label class="uniPlan"><input type="checkbox" id="newPlan">用推荐课程替换一周自习计划</label>'+button('focusOK','保存方向','','primary')+button('done','取消'));preview()
 }
 function preview(){
  $('previewPlan').innerHTML=STUDIES[+$('focusPick').value].slice(1).map((c,i)=>'<div class="lineapart uniDay"><span>周'+'一二三四五'[i]+'　'+COURSES[c]+'</span><small>'+s.units[c]+'/20 节</small></div>').join('')+'<small>周六、周日自由活动</small>'
 }
 document.addEventListener('change',e=>{
  if(e.target.id==='classPick'){course=+e.target.value;render(true)}
  if(e.target.id==='focusPick')preview()
 });
 function page(){
  let active=STUDIES[s.major],xs=order();
  const row=i=>'<div class="gradeRow"><div class="course"><div><strong>'+COURSES[i]+'</strong><small>'+s.units[i]+'/20 节 · 掌握 '+learned(i)+'/'+fullSize(i)+' 题</small></div>'+button('notes','目录',i)+button('attend','上课',i)+'</div>'+gradeLine(i)+'</div>';
  return Desk40.link()+FocusRoom.resumeCard()+'<div class="libraryIntro"><small>学业档案　/　'+COURSES.length+' 门课 · '+BANK.length+' 道游戏题</small><b>'+active[0]+'</b><small>已学 '+sum(s.units)+' / '+UNITS.length+' 节　·　'+s.credits+' 学分　·　绩点 '+Curriculum.gpa(s)+'</small></div><div class="pairs">'+button('faculty','切换方向')+button('mock','校园自习室',course,'primary')+'</div><div class="pairs">'+button('skills','经营能力')+button('rules','成绩规则')+'</div>'+button('shelf','期末资料　·　往年卷与笔记　›','','skillBtn')+
   '<details class="uniMist"><summary>错题本　'+s.wrong.length+' 题　·　累计答对 '+s.correct+' / '+s.attempts+' 次</summary>'+(s.wrong.length?go('library','去图书馆复习')+s.wrong.map(id=>{let q=QUESTIONS[id];return '<details><summary>'+COURSES[q.course]+' · '+q.q+'</summary><b>'+q.opts[q.correct]+'</b><p>'+q.why+'</p></details>'}).join(''):'游戏练习与考试中的错题会自动收录。')+'</details>'+sub(s.major?'方向推荐':'经济管理')+xs.slice(0,5).map(row).join('')+sub('跨专业选修')+xs.slice(5).map(row).join('')
 }
 function lesson(id,reward){
  let u=UNITS[id];
  pop(COURSES[u.c]+' · 第 '+u.n+' 节','<div class="lessonTitle">'+icon('book')+'<h2>'+u.name+'</h2></div>'+(reward?notice(reward):'')+'<p>'+u.def+'。</p>'+sub('想一想')+'<p>'+u.scene+'？</p><details class="idea"><summary>核对思路</summary><b>'+u.good+'</b><p>'+u.why+'。</p></details><div class="btnrow">'+button('notes','章节目录',u.c)+(s.scene==='class'&&available(u.c)&&s.hour<22&&s.energy>=8?button('again','随堂练习 · 1 小时',u.c,'primary'):button('done','学完了','','primary'))+'</div>')
 }
 function handle(cmd,i){
  switch(cmd){
   case 'faculty':menu();break;
   case 'focusOK':set(+$('focusPick').value,$('newPlan').checked);modal.close();render(true);toast('已选 · '+STUDIES[s.major][0]);break;
   default:return false
  }return true
 }
 return {setup,set,page,switcher,lesson,handle,select}
})();

const Shelf=(()=>{
 const scanUrls={"p1_0_0":"/games/cpu-life/papers/b96207be8763d1d0.webp","p1_0_728":"/games/cpu-life/papers/d83d9cef4fb197bb.webp","p1_1_0":"/games/cpu-life/papers/fc708f8afb4a3496.webp","p1_1_306":"/games/cpu-life/papers/1f214362aedadfa9.webp","p1_1_1028":"/games/cpu-life/papers/65ed917b5de486a3.webp","p14_0_0":"/games/cpu-life/papers/0bb6cedfca534e6f.webp","p14_0_728":"/games/cpu-life/papers/d7a9ae6cbbe8f062.webp","p14_1_0":"/games/cpu-life/papers/e3607b1b8afda49c.webp","p14_1_219":"/games/cpu-life/papers/28f9669ad9015ae7.webp","p14_1_941":"/games/cpu-life/papers/dfa35dd4940e172a.webp","d22_0":"/games/cpu-life/papers/4a3381a433d4f67f.webp","d22_797":"/games/cpu-life/papers/46090d5f16787d24.webp","d22_1554":"/games/cpu-life/papers/794a59b2fe0f7cbb.webp","d23_0":"/games/cpu-life/papers/283d7018da481160.webp","d23_797":"/games/cpu-life/papers/9ad5a5385aae8bab.webp","d26_0":"/games/cpu-life/papers/216d780822080369.webp","d26_797":"/games/cpu-life/papers/999aa6e5ef2063b2.webp","d26_1554":"/games/cpu-life/papers/6537c470bcc9369f.webp","r41_0_0":"/games/cpu-life/papers/2f6352c75b1be22a.webp","r41_0_728":"/games/cpu-life/papers/3d47af44fe33bc37.webp","r41_1_0":"/games/cpu-life/papers/19fdfd53ba61c6c6.webp","r41_1_706":"/games/cpu-life/papers/15cafd792b151854.webp","r41_2_0":"/games/cpu-life/papers/fbac5ac19ea115c7.webp","r41_2_276":"/games/cpu-life/papers/65b89809c829d1df.webp","r41_2_972":"/games/cpu-life/papers/84434e9d09982dfe.webp","r41_3_0":"/games/cpu-life/papers/f04c495eb2c96c7d.webp","r41_3_495":"/games/cpu-life/papers/ac5eff9f85a3c69e.webp","r41_4_0":"/games/cpu-life/papers/5e9095dea94c3f4e.webp","r41_4_664":"/games/cpu-life/papers/80d6784609fa1afb.webp","r41_5_0":"/games/cpu-life/papers/459d9accea63ef81.webp","r41_5_664":"/games/cpu-life/papers/b60b5e2e52fcacdc.webp","r41_6_0":"/games/cpu-life/papers/5c39f879a31287af.jpg","r41_6_664":"/games/cpu-life/papers/6522144cca025005.webp","r41_7_0":"/games/cpu-life/papers/dada1b303f346c53.webp","r41_7_664":"/games/cpu-life/papers/87fed8d580eb332e.webp","r41_8_0":"/games/cpu-life/papers/9222f18eb70d218c.webp","r41_8_664":"/games/cpu-life/papers/20d96a30274a6487.webp","d62_0":"/games/cpu-life/papers/bf7b6544f1c0315c.webp","d62_797":"/games/cpu-life/papers/ed084993cdb0c516.jpg","d64_0":"/games/cpu-life/papers/f508388300bed6a1.webp","d64_785":"/games/cpu-life/papers/703b821cc0aa1d79.webp","d64_1530":"/games/cpu-life/papers/a1ff49b8c7d0438e.webp","d64_2275":"/games/cpu-life/papers/ad47585e840c4789.webp","d64_3020":"/games/cpu-life/papers/37fb3eccadebe239.jpg","d67_0":"/games/cpu-life/papers/4eb78b49dd345ac5.webp","d67_797":"/games/cpu-life/papers/9d0cc1dacb765147.webp","d69_0":"/games/cpu-life/papers/2031297c41157c19.webp","d69_797":"/games/cpu-life/papers/ed084993cdb0c516.jpg","d70_0":"/games/cpu-life/papers/0d4c2cba06f556e1.webp","d70_797":"/games/cpu-life/papers/a93cee8a98e08d63.webp","d70_1554":"/games/cpu-life/papers/e6a0b1c519ae8212.webp","r71_0_0":"/games/cpu-life/papers/611eea76989ddd7d.jpg","r71_0_728":"/games/cpu-life/papers/f3c440a08bd69248.jpg","r71_1_0":"/games/cpu-life/papers/076460c1604ef0a2.jpg","r71_1_460":"/games/cpu-life/papers/b203af7f47f00d66.jpg","r71_2_0":"/games/cpu-life/papers/f006947aa9723212.jpg","r71_2_706":"/games/cpu-life/papers/140bd57365ca14d7.jpg","r71_3_0":"/games/cpu-life/papers/2fa46eb5e8d3c5dc.jpg","r71_3_438":"/games/cpu-life/papers/6d68c9db38ef3047.jpg","r71_4_0":"/games/cpu-life/papers/12a8f40e0f2bd086.jpg","r71_4_706":"/games/cpu-life/papers/8105e10dad6292a2.jpg","r71_5_0":"/games/cpu-life/papers/31a1295bc61c7ed7.jpg","r71_5_438":"/games/cpu-life/papers/a10df024e738f6f7.jpg","r71_6_0":"/games/cpu-life/papers/9e17283ed22006bc.jpg","r71_6_706":"/games/cpu-life/papers/2177d683d9d0f25b.jpg","r71_7_0":"/games/cpu-life/papers/6117ed6b816fbdef.jpg","r71_7_438":"/games/cpu-life/papers/a1828950ce434496.jpg","r72_0_0":"/games/cpu-life/papers/ceed2682efab206b.jpg","r72_1_0":"/games/cpu-life/papers/4de355cc238ce05a.jpg","d78_0":"/games/cpu-life/papers/4836aeddd17ea541.webp","d78_797":"/games/cpu-life/papers/8310f803b5725232.webp","d80_0":"/games/cpu-life/papers/04f5a20bb5243071.webp","d80_797":"/games/cpu-life/papers/2dec492f6da3359d.webp","d81_0":"/games/cpu-life/papers/e5250b42916f3253.webp","d81_797":"/games/cpu-life/papers/c5558918c4eff1c4.webp","d86_0":"/games/cpu-life/papers/23a856b939e8b4e5.jpg","d86_797":"/games/cpu-life/papers/2048043b55aff64a.webp","d86_1554":"/games/cpu-life/papers/8f71d0c773b0da40.webp","d86_2311":"/games/cpu-life/papers/a3c75d8a4f20bc86.webp","d86_3068":"/games/cpu-life/papers/3c2919ea23085a92.webp","d86_3825":"/games/cpu-life/papers/c8bf2fc50d28cedb.webp","d86_4582":"/games/cpu-life/papers/673f12de490bab80.jpg","d86_5339":"/games/cpu-life/papers/8cef4a0d98e71491.webp","d86_6096":"/games/cpu-life/papers/c940d9fdddb4b00e.webp","d86_6853":"/games/cpu-life/papers/5251c3beecc3243a.webp","d86_7610":"/games/cpu-life/papers/cde3dda0a687d14e.webp","d86_8367":"/games/cpu-life/papers/fc267bdc0f02635c.webp","d86_9124":"/games/cpu-life/papers/ced3699f1ae4a58f.webp","d87_0":"/games/cpu-life/papers/b205623ab1e1c393.webp","d87_797":"/games/cpu-life/papers/e50d18aa4400acc5.webp","d87_1554":"/games/cpu-life/papers/affd4aaf0eba62b8.webp","d87_2311":"/games/cpu-life/papers/2a14d73215ba2fac.webp","d87_3068":"/games/cpu-life/papers/b90d860adf8dadec.webp","d87_3825":"/games/cpu-life/papers/958dacb1a8a852b0.webp","d87_4582":"/games/cpu-life/papers/4a9106f3523e63c8.jpg","d87_5339":"/games/cpu-life/papers/23ba750e29ba00ca.webp","d87_6096":"/games/cpu-life/papers/3e0d1166948b7065.webp","d87_6853":"/games/cpu-life/papers/c53896e6a654031f.jpg","d87_7610":"/games/cpu-life/papers/474b04454615a091.webp","d87_8367":"/games/cpu-life/papers/5c6ce9f7f43af779.webp","d87_9124":"/games/cpu-life/papers/ced3699f1ae4a58f.webp","d89_0":"/games/cpu-life/papers/69e9e8b79a70410b.webp","d89_797":"/games/cpu-life/papers/1d20a4ac0b4c1ea5.webp","d90_0":"/games/cpu-life/papers/f32bb1a5968d7742.webp","d90_797":"/games/cpu-life/papers/ed084993cdb0c516.jpg","d91_0":"/games/cpu-life/papers/37a26dc58d67bec1.webp","d91_797":"/games/cpu-life/papers/ed084993cdb0c516.jpg","d92_0":"/games/cpu-life/papers/d1164197ce43d594.webp","d92_797":"/games/cpu-life/papers/ed084993cdb0c516.jpg","d101_0":"/games/cpu-life/papers/d97969165097580e.webp","d101_797":"/games/cpu-life/papers/0d156c05e18bed2b.webp","d101_1554":"/games/cpu-life/papers/57a3d07d1849c3fc.webp","d101_2311":"/games/cpu-life/papers/e182b376babbb963.webp","d101_3068":"/games/cpu-life/papers/ffbd52348afd0624.webp","d101_3825":"/games/cpu-life/papers/27c5054374c554bd.webp","d101_4582":"/games/cpu-life/papers/646e2acdf8018b62.webp","d101_5339":"/games/cpu-life/papers/cb78cffabcc99c91.webp","d108_0":"/games/cpu-life/papers/40d4dc66ca196689.webp","d108_797":"/games/cpu-life/papers/816470dd9c812f9b.webp","d108_1554":"/games/cpu-life/papers/b3f1b4baea6553e4.webp","d108_2311":"/games/cpu-life/papers/ed4b1bf971ac6ff6.webp","d108_3068":"/games/cpu-life/papers/da8c74c6eafada95.webp","d108_3825":"/games/cpu-life/papers/2f3e2eaf9a845ec9.webp","d108_4582":"/games/cpu-life/papers/317f37e107625477.webp","d108_5339":"/games/cpu-life/papers/d91c055807c84b4b.webp","d108_6096":"/games/cpu-life/papers/3e0d1166948b7065.webp","d111_0":"/games/cpu-life/papers/11f95a28e5fce3f8.webp","d111_797":"/games/cpu-life/papers/e396964636eaeace.webp","d111_1554":"/games/cpu-life/papers/93ba18740d8917c8.webp","d111_2311":"/games/cpu-life/papers/8f150cd37779237a.webp","d111_3068":"/games/cpu-life/papers/930af3528b0bcf23.webp","d111_3825":"/games/cpu-life/papers/11715fd3a77664ae.webp","d111_4582":"/games/cpu-life/papers/c7a2eb7ad63ac32d.webp","d111_5339":"/games/cpu-life/papers/9b485bbfa5760e41.webp","d111_6096":"/games/cpu-life/papers/3e0d1166948b7065.webp","d112_0":"/games/cpu-life/papers/c8f1d97130ffdc36.webp","d112_797":"/games/cpu-life/papers/ed084993cdb0c516.jpg","d114_0":"/games/cpu-life/papers/0b892d38d30b8514.webp","d114_797":"/games/cpu-life/papers/a19fbeddbdb82013.webp","d114_1554":"/games/cpu-life/papers/794a59b2fe0f7cbb.webp"};
 function scanBytes410(key){return scanUrls[key]}

 const scans=[{"id":"q1","c":"高等数学","g":"通识与基础","k":"期中","t":"2022–2023 上学期 A1卷 · 附自编解析","pages":[{"width":795,"parts":[["p1_0_0",728],["p1_0_728",396]]},{"width":795,"parts":[["p1_1_0",306],["p1_1_306",722],["p1_1_1028",96]]}]},{"id":"q14","c":"高等数学","g":"通识与基础","k":"期末","t":"2023–2024 上学期 A1卷 · 附自编解析","pages":[{"width":856,"parts":[["p14_0_0",728],["p14_0_728",483]]},{"width":856,"parts":[["p14_1_0",219],["p14_1_219",722],["p14_1_941",270]]}]},{"id":"q22","c":"生物化学","g":"通识与基础","k":"期末","t":"2023–2024 上学期 工院、中药、理基、生基 · 回忆版","pages":[{"width":794,"parts":[["d22_0",797],["d22_797",757],["d22_1554",715]]}]},{"id":"q23","c":"生物化学","g":"通识与基础","k":"期末","t":"2023.06 药学院 · 回忆版","pages":[{"width":794,"parts":[["d23_0",797],["d23_797",325]]}]},{"id":"q26","c":"人体解剖生理学","g":"通识与基础","k":"期末","t":"2023–2024 上学期 回忆版","pages":[{"width":794,"parts":[["d26_0",797],["d26_797",757],["d26_1554",715]]}]},{"id":"q41","c":"数理统计","g":"通识与基础","k":"期中","t":"2020 年 · 含参考答案","pages":[{"width":795,"parts":[["r41_0_0",728],["r41_0_728",396]]},{"width":795,"parts":[["r41_1_0",706],["r41_1_706",418]]},{"width":795,"parts":[["r41_2_0",276],["r41_2_276",696],["r41_2_972",152]]},{"width":795,"parts":[["r41_3_0",495],["r41_3_495",629]]},{"width":795,"parts":[["r41_4_0",664],["r41_4_664",460]]},{"width":795,"parts":[["r41_5_0",664],["r41_5_664",460]]},{"width":795,"parts":[["r41_6_0",664],["r41_6_664",460]]},{"width":795,"parts":[["r41_7_0",664],["r41_7_664",460]]},{"width":795,"parts":[["r41_8_0",664],["r41_8_664",460]]}]},{"id":"q62","c":"临床医学概论","g":"通识与基础","k":"期末","t":"2016 回忆版","pages":[{"width":794,"parts":[["d62_0",797],["d62_797",325]]}]},{"id":"q64","c":"药剂学","g":"药学","k":"期末","t":"2023–2024 上学期 多专业回忆版","pages":[{"width":794,"parts":[["d64_0",785],["d64_785",745],["d64_1530",745],["d64_2275",745],["d64_3020",55]]}]},{"id":"q65","c":"药剂学","g":"药学","k":"期末","t":"2023–2024 上学期 补考卷 · 含参考答案","body":"药剂23-24第一学期-补考卷\n\n一、名词解释（每题4分，共20分）\n1.药物剂型和药物制剂\n药物剂型：系指为适合于疾病的诊断、治疗或预防的需要而制备的不同给药形式，简称剂型。如片剂、胶囊剂、注射剂等。(2分)\n药物制剂：系指以剂型制成的具体的药品，简称制剂。如阿司匹林片、红霉素限膏剂等。(2分)\n2.Sterilization and Sterility\n灭菌(sterilization):系指用物理或化学等方法杀灭或除去所有致病和非致病微生物繁殖体和芽胞的手段。(2分)\n无菌(sterility):系指在任一指定物体、介质或环境中，不得存在任何活的微生物。(2分)\n3.缓释制剂和控释制剂\n缓释制剂：系指用药后能在较长时间内持续缓慢释放药物以达到长效作用的一类制剂，一般为一级释药过程，(2分)\n控释制剂：系指药物在预定时间内，以预定速度相定释放，使血浓长时间恒定维持在有效浓度范围的制剂。广义的控释制剂包活控制释药速度、方向和时间，靶向制剂、透支吸收制剂等都属于控释制剂的范毒。狭义的控释制剂指在预定时间内以零级或接近零级速度释放药物的制剂。(2分)\n4.Passive targeting preparation and Active targeting preparation\n被动靶向制剂(passive targeting preparation)即自然靶向制剂。载药做粒被单核-巨噬细胞系统的巨噬细胞（尤其是肝的Kupffer细胞）摄取，通过正常生理过程运送至肝、脾等器官。(2分)\n主动靶向制剂(active targeting preparation)是用修饰的药物载体作为“导弹”，将药物定向地运送到靶区浓集发挥药效。(2分)\n5.Solid dispersions and Liposomes\nSolid dispersions:固体分散体系将难溶性药物高度分散（分子、胶态、微晶或无定形状态)在另一固体载体（水溶性、难溶性、肠溶材料）中的新技术。(2分)\nLiposomes:脂质体系指将药物包封于类脂质双分子层内而形成的微型囊泡。(2分)\n二、单项选择题\n单选题干\n\n\n\n单选题答案\nEBDAD CBEAC\n三、多选题\n多选题干，注：多选、少选、不选均无分。每题一分，共五分\n\n\n多选题答案\nABCD\nBC\nABE\nACE\nABCD\n四、填空题\n\n填空题答案\n\n\n五、处方题(每小题10分，共20分)\n\n\n处方题答案\n\n\n六、简答题\n1.简述药物稳定性研究的意义及方法。(5分)\n答题要点：\n(1)稳定性研究的意义：通过稳定性试验，考察药物不同条件（如温度、湿度和光线下)制剂特性随时间变化的规律，预测制剂的稳定趋势，为制剂生产、包装、贮存和运输条件的确定和有效期提供依据(2分)\n(2)稳定性试验方法：影响因素试验、加速试验、长期试验(3分)\n2.试述环糊精包合物在药剂学中的主要应用。(5分，答5点以上，每点1分)\n答题要点：\n提高药物的溶解度及稳定性(1分)：使液体药物粉末化，防止挥发性成分挥发(1分)：掩盖药物的不良气味或味道(1分)：调节释放速率(1分)：提高药物的生物利用度(1分)：降低药物的刺激性和毒副作用(1分)。\n3.片剂制备过程中发生裂片的原因分析及解决措施。(8分)\n答题要点：\n(1)原因分析：物料细粉过多、易脆碎物料和易弹性变形的物料塑性差、工艺因素单冲压片机比旋转压片机易出现裂片、快速压片比慢速压片易出现裂片、凸面片剂比平面片剂易出现裂片、一次压缩比多次压缩易出现裂片。(5分)\n(2)解决措施：选用弹性小塑性大的铺料，选用适宜制粒方法、选用适\n宜压片机和操作参数。(3分)\n4.经皮给药制剂的特点及吸收途径(12分)答题要点：\n优点(4分)：\n1.避免了口服给药可能发生的肝首过效应及胃肠灭活效应：\n2.长时间维持恒定的血药浓度，避免峰谷现象，降低药物的青副作用：\n3.减少给药次数，而且患者可以自主用药，特别适合老人、婴儿及不宜口服的患者，提高患者的用药依从性：\n4.患者可以自主用药发现副作用时，可以随时中断给药。\n局限性(4分)：\n1.不适合剂量大的药物。\n2.不适合对皮肤产生刺激的药物\n3.存在皮肤的代谢与储库作用。\n吸收途径(4分)：1.表皮吸收途径、2.表皮附属器官吸收途径"},{"id":"q67","c":"药剂学","g":"药学","k":"期末","t":"2023–2024 上学期 研一回忆版","pages":[{"width":816,"parts":[["d67_0",797],["d67_797",258]]}]},{"id":"q69","c":"药物分析学","g":"药学","k":"期末","t":"2016 回忆版","pages":[{"width":794,"parts":[["d69_0",797],["d69_797",325]]}]},{"id":"q70","c":"药物分析学","g":"药学","k":"期末","t":"2023–2024 上学期 药剂等专业回忆版","pages":[{"width":794,"parts":[["d70_0",797],["d70_797",757],["d70_1554",632]]}]},{"id":"q71","c":"药物分析学","g":"药学","k":"期末","t":"2021–2022","pages":[{"width":542,"parts":[["r71_0_0",728],["r71_0_728",234]]},{"width":720,"parts":[["r71_1_0",460],["r71_1_460",502]]},{"width":720,"parts":[["r71_2_0",706],["r71_2_706",256]]},{"width":720,"parts":[["r71_3_0",438],["r71_3_438",524]]},{"width":720,"parts":[["r71_4_0",706],["r71_4_706",256]]},{"width":720,"parts":[["r71_5_0",438],["r71_5_438",524]]},{"width":720,"parts":[["r71_6_0",706],["r71_6_706",256]]},{"width":722,"parts":[["r71_7_0",438],["r71_7_438",524]]}]},{"id":"q72","c":"药物化学","g":"药学","k":"期中","t":"2022 回忆版","pages":[{"width":386,"parts":[["r72_0_0",578]]},{"width":578,"parts":[["r72_1_0",386]]}]},{"id":"q77","c":"药物化学","g":"药学","k":"期末","t":"2023–2024 下学期 · 回忆提要","body":"药物化学 23-24第二学期期末\n回忆\n看结构写名及用途 二甲双胍 奥美拉唑 米非司酮 氯丙嗪 诺氟沙星\n看名字写结构及用途 5-氟尿嘧啶 利巴韦林 克拉维酸 左旋多巴 吉非罗齐\n选择 10题\n名解 蛋白激酶 前药 软药 I相代谢 代谢拮抗\n代谢 毛果芸香碱在氢氧化钠溶液里的产物，氯雷他定活性产物 奥卡西平 地尔硫卓 氟奋乃静葵酸酯 忘了一个\n简答：炔雌醚的优化设计方法 西咪替丁发现途中的两种化合物和西咪替丁设计 二氢吡啶类SAR和比较化合物活性 忘了两个\n\n合成 3-苯-5-氯嗯呢合成地西泮 普萘洛尔合成 以苯酚为原料写出两种合成对乙酰氨基酚的方法"},{"id":"q78","c":"药物化学","g":"药学","k":"期末","t":"2023–2024 上学期 回忆版","pages":[{"width":794,"parts":[["d78_0",797],["d78_797",325]]}]},{"id":"q80","c":"生物药剂学与药物动力学","g":"药学","k":"期末","t":"2023–2024 上学期 · 回忆版","pages":[{"width":794,"parts":[["d80_0",797],["d80_797",325]]}]},{"id":"q81","c":"药品包装学","g":"药学","k":"期末","t":"2023–2024 上学期 · 回忆版","pages":[{"width":794,"parts":[["d81_0",797],["d81_797",325]]}]},{"id":"q86","c":"微生物学","g":"药学","k":"期末","t":"2014–2015 上学期 A卷 药院与中药院 · 不完整","pages":[{"width":794,"parts":[["d86_0",797],["d86_797",757],["d86_1554",757],["d86_2311",757],["d86_3068",757],["d86_3825",757],["d86_4582",757],["d86_5339",757],["d86_6096",757],["d86_6853",757],["d86_7610",757],["d86_8367",757],["d86_9124",30]]}]},{"id":"q87","c":"微生物学","g":"药学","k":"期末","t":"2014–2015 上学期 生命科学基地班","pages":[{"width":794,"parts":[["d87_0",797],["d87_797",757],["d87_1554",757],["d87_2311",757],["d87_3068",757],["d87_3825",757],["d87_4582",757],["d87_5339",757],["d87_6096",757],["d87_6853",757],["d87_7610",757],["d87_8367",757],["d87_9124",30]]}]},{"id":"q89","c":"微生物学","g":"药学","k":"期末","t":"2023 大题回忆版","pages":[{"width":794,"parts":[["d89_0",797],["d89_797",325]]}]},{"id":"q90","c":"微生物学与免疫学","g":"药学","k":"期末","t":"2016 回忆版","pages":[{"width":794,"parts":[["d90_0",797],["d90_797",325]]}]},{"id":"q91","c":"微生物学","g":"药学","k":"期末","t":"2023–2024 上学期 不考免疫版 · 回忆版","pages":[{"width":794,"parts":[["d91_0",797],["d91_797",325]]}]},{"id":"q92","c":"药理学","g":"药学","k":"期末","t":"2016 回忆版","pages":[{"width":794,"parts":[["d92_0",797],["d92_797",325]]}]},{"id":"q101","c":"化学制药工艺学","g":"药学","k":"期末","t":"2014–2015","pages":[{"width":794,"parts":[["d101_0",797],["d101_797",757],["d101_1554",757],["d101_2311",757],["d101_3068",757],["d101_3825",757],["d101_4582",757],["d101_5339",373]]}]},{"id":"q104","c":"中医药学概论","g":"中药学","k":"模拟","t":"年份不详 · 模拟试卷参考答案","body":"《中医药学概论》模拟试卷参考答案 \n\n一、名词解释题(每小题2分，共10分)\n1、阴阳：是宇宙中相互关联的事物和现象对立双方的属性概括。 \n2、气机： 气的运动。 \n3、津液： 人体内一切正常体液的总称，包括各脏腑形体官窍的内在液体及其正常的分泌物。是构成人体和维持生命活动的基本物质之一。 \n4、解表药： 以发散表邪、解除表证为主要作用的药物。 \n5、七情：喜、怒、忧、思、悲、恐、惊七种情志变化。\n二、写出下列药物的功效题(每题2分，共10分)\n1、麻黄: 发汗，平喘，利水。 \n2、石膏：清热泻火，除烦止渴，煅用收敛生肌。 \n3、茯苓：利水渗湿，健脾安神。 \n4、人参：大补元气，补脾益肺，生津止渴，安神益智。 5、川芎：活血行气，祛风止痛。\n三、填空题(每空1分，共40分)\n1、对世界本原持一元论、二元论、多元论的学说分别是精气学说、阴阳学说、五行学说；中医认为人体是以心为主宰，五脏为中心，结合六腑、形体官窍共同组成的一个有机整体。奇恒之腑形态上似腑，功能上似脏。\n2、中药“四大热药”是指附子、肉桂、干姜、吴茱萸\n3、五行相生的顺序是木生火，火生土，土生金，金生水，水生木 \n4、应用升降浮沉应遵循的原则是顺着病位 、 逆着病势。\n5、气的最基本运动形式是升 、降 、 出 、 入。。人体之气根据生成的来源可分先天之精气、后天之精气。 \n6、中医学理论体系的主要特点是整体观念、辨证论治。 \n7、茵陈是治疗_____黄疸_的要药；蒲公英是治疗___乳痈_的要药；鱼腥草是治疗___乳痈_的要药；金钱草是治疗__乳痈_的要药。 \n8、活血祛瘀药可分为活血止痛药、活血调经药、活血疗伤药、破血消癥药四大类。\n9、有“夏月麻黄”之称的药物是香薷；功能“引火下行”的药物是牛膝；有“舟楫之剂”之称的药物是牛膝；即能补血又能止血的药物是阿胶。 \n四、选择题(请将正确的选项写在下列的表格中，每小题1分，共20分)\n1、肺的主要生理功能是（ A ） \nA、司呼吸 B、主血脉 C、主疏泄 D、主升发 E、主纳气\n2、五行学说中“水”的特性是（ A ） \nA、润下 B、稼穑 C、炎上 D、从革 E、曲直 \n3、藏象学说的内容包含（ A ） \nA、五脏、六腑和奇恒之腑 B、内在组织器官的各种表象 C、五脏、六腑 \nD、五脏、六腑与经络 E、五脏的各种形象 \n4、脏与脏之间主要体现了“精血同源”关系是（ C ） \nA、心与肺 B、心与脾 C、肝与肾 D、脾与肾 E、心与肾\n5、发病的最基本原理是（ C ） \nA、正胜邪负 B、正胜邪退 C、正邪相搏 D、邪胜正负 E、邪正相持\n6、中医探求病因的主要方法是（ B ） \nA、辨病求因 B、辨症求因 C、问诊求因 D、相对性 E、直观性 \n7、主升清功能的脏腑是（ B ） \nA、肝 B、脾 C、肾 D、心 E、肺 \n8、和肾相为表里的是（ B ） \nA、大肠 B、膀胱 B、三焦 D、胆 E、小肠 \n9、归属内伤病因是（ A ） \nA、劳逸 B、医过 C、外伤 D、六淫 E、水湿痰饮 \n10、以下哪些是杏仁的主要功效（ A ） \nA、止咳平喘、润肠通便 B、发汗解表、止咳平喘 C、发汗解表、温通阳气 D、发汗解表、行气和中 E、发汗解表、祛暑化湿 \n11、利水渗湿药主要适应的病证是（ ） \nA、湿阻中焦 B、湿温初起 C、痰饮伏肺 D、水湿内停 E、风湿痹痛 \n12、共收载药物8980味的药学著作是（ ） \nA、《本草原始》 B、《新修本草》 C、《证类本草》 \nD、《本草纲目》 E、《中华本草》 \n13、行气止痛的要药是（ ） \nA、葛根 B、乳香 C、紫苏叶 D、木香 E、狗脊 \n14、清热药主要适用于（ ） \nA、表寒证 B、里寒证 C、表热证 D、阳虚证 E、里热证 \n15、属于十八反的是（ ） \nA、乌头与附子 B、人参与乌头 C、乌头与藜芦 D、半夏与乌头 E、乌头与甘草 \n16、下面哪味药有“气病之总司，女科之主帅”之称（ ） \nA、藿香 B、香薷 C、香附 D、沉香 E、小茴香 \n17、杜仲、桑寄生都具有的功效是（ ） \nA、补肝肾、益血 B、补肝肾、活血 C、补肝肾、利水 D、补肝肾、安胎 E、补肝肾、壮阳 \n18、活血化瘀药主要适用于（ ） \nA、血脱证 B、痰饮证 C、瘀血证 D、出血证 E、血虚证 \n19、麝香的功效是（ ） \nA、开窍醒神，破血逐瘀 B、开窍醒神，补血，保胎 \nC、开窍醒神，清热止痛，催产 \nD、开窍醒神，活血止痛，催产 E、开窍醒神，消肿生肌，抗肿瘤 \n20、肉苁蓉和锁阳共同的功效是（ ） \nA、滋阴补血 B、滋阴潜阳 C、补肾助阳 D、滋阴降火 E、祛风湿 \n五、问答题(每题10分，共20分)\n1、试述五味的定义？及其具体作用？（10分） \n五味指辛、甘（淡）、酸（涩）、苦、咸五种不同的药味。（3分） 辛：能散、能宣、能通。具有发散、行气、行血等作用。（1分） 甘：能补、能和、能缓。具有补虚扶弱、缓急和中、调和诸药、缓急止痛的作用。某些甘味药还有解药食中毒的作用。（1分） \n酸：能收、能涩。具有收敛固涩的作用。另外，酸能生津、安蛔，合甘味以化阴的作用，此与涩味不尽相同。（1分） \n苦：能泄、能燥。泄具有通泄(泻下大便)、清泄(清热泻火)和降泄(降泄肺胃上逆之气)作用；燥即燥湿，其中又有苦寒燥湿和苦温燥湿的不同。（1分） \n咸：能软、能下。具有软坚散结和泻下的作用。某些动物药的咸味是标示该药能走血分或入阴分。（1分） \n涩：能收敛固涩，与酸味 作用相似。（1分） 淡：能渗能利，具有渗利水湿的作用。（1分）\n2、心的生理功能是什么？心与形、窍、志液的关系？（10分） \n答案 （1）主血脉（2分）。主神志（2分）。 \n（2）在体合脉，其华在面（3分）。开窍于舌（1分）。在志为喜 （1分）。在液为汗（1分）"},{"id":"q105","c":"中医药学概论","g":"中药学","k":"复习","t":"年份不详 · 重点知识整理 · 众智慧医","body":"中医药概论重点知识整理资料（众智慧医）\n1.绪论\n中医学基本特点：整体观念和辨证论治\n中医学思维方法：援物比类，司外揣内，试探与反证\n最早药学专著：神农本草经。第一部药典：新修本草\n2.阴阳五行\n五行特性：\n木：木曰曲直，木具有能屈能伸、向上向外伸长舒展的特性，用来形容具有生长、升发、条达、舒畅等作用和性质的事物及现象\n火：火曰炎上，是指火具有温热、升腾、向上的特性\n土：土爰稼穑，土具有播种和收获的特性，是孕育、长养、承载万物的基础\n金：金曰从革，金具有坚劲、清肃、收杀的特性\n水：水曰润下，水具有滋润万物，向下流行的特性。\n相生相克：\n肝心脾肺肾，胆肠胃肠胱（三焦），目舌口鼻耳，怒喜思悲恐，风暑湿寒燥，春夏长夏秋冬\n阴阳：对自然界相互关联的某些事物或现象对立双方的概括。\n阴阳学说：阴阳对立，阴阳消长，阴阳互根，阴阳转化\n3.气血津液\n气的分类：元气（原气，真气，肾），宗气（大气，胸），营气（荣气，化血），卫气\n气的生理功能：推动，温煦，防御，固摄，气化\n气：构成人体和维持人体生命活动的精微物质，即精微之气。脏腑、经络的生理功能，即功能之气。\n津液：机体内一切正常水液的总称，包括各脏腑组织器官内的液体及其正常的分泌物，津液也是构成人体和维持人体生命活动的基本物质\n气血关系：气为血帅——气能生血，气能行血，气能摄血。血为气母——血能载气，血能养气。气与津液关系：气能生津，气能行津，气能摄津，津能载气。津血同源\n血的生理功能：具有营养和滋润全身的生理功能，此外，血是神的主要物质。\n4.脏腑经络\n心：主血脉：推动血液在脉管中运行以营养全身的功能。主神志：心对人体生命活动及精神、意识、思维活动起着主宰作用。在体合脉，在窍为舌，在志为喜，在液为汗，其华在面\n肺：主气、司呼吸、主声音：肺有主持、调节全身之气和呼吸之气的作用。主宣发肃降，通调水道：宣发指肺气向上升宣和向外布散的作用；肃降指肺气向下通降和使呼吸道保持洁净的作用；通调水道指肺通过宣发和肃降对体内水液的输布、运行和排泄起着疏通调节的作用。朝百脉，主治节：朝百脉指全身血液都通过百脉会聚于肺，然后在心气和肺气的共同作用下讲富含氢气的血液输布到全身。主治节是指肺具有治理调节全身脏腑及其功能的作用。在体合皮，在窍为鼻，在志为忧，在液为涕，其华在毛。\n脾：主运化，主升清，主统血。在体合肉、主四肢，在窍为口，在志为思，在液为涎，其华在唇。\n肝：主疏泄，主藏血。在体合筋，在窍为目，在志为怒，在液为相，其华在爪。\n肾：主藏精，主水，主纳气。在体合骨，在窍为耳和二阴，在志为恐，在液为唾，其华在发\n六腑：胆，胃，小肠，大肠，膀胱，三焦。\n胆：贮存和排泄胆汁，主决断\n胃：受纳、腐熟水谷，主通降\n小肠：受盛化物，泌别清浊\n大肠：传化糟粕\n膀胱：贮存和排泄尿液\n三焦：功能上主通行元气，运行水液。\n奇恒之腑：脑，髓，骨，脉，胆，女子胞。\n脑：主精神、意识、思维和感觉。女子胞：主月经和孕育胎儿。\n5.病因\n六淫：风，寒，暑，湿，燥，火。春风、夏暑（火），长夏湿，秋燥，冬寒\n六淫致病的共同特点：外感性，季节性，区域性，相兼性，转化性\n风邪：风为阳邪，其性开泄，易袭阳位。风性主动，善行而数变。风为百病之长，易兼诸邪\n寒邪：寒为阴邪，易伤阳气，寒性凝滞。寒性收引\n暑邪：暑为阳邪，其性炎热。暑性升散，易伤津耗气，暑易夹湿。\n湿邪：湿为阴邪，易阻遏阳气。湿性重浊。湿性黏滞，易阻气机。湿性趋下，易袭阴位\n燥邪：燥性干涩，易伤津液。燥易伤肺\n火邪：火为阳邪，其性炎上。火性燔灼，易伤津耗气。火性急迫，易生风动血。火毒结聚，易致肿疡。\n疫疠：又称瘟疫，疫气等，是一类具有强烈传染性的病邪\n致病特点：发病急骤，病情危笃。传染性强，病状相似。一气一病。\n七情：喜怒忧思悲恐惊\n致病特点：直接伤及内脏，影响脏腑气机：怒则气上，喜则气缓，悲则气消，恐则气下，惊则气乱，思则气结，忧则气郁，影响病情变化。\n饮食劳逸：饮食不节，劳逸过度。其他病因：痰饮，瘀血，外伤\n6.发病与病机\n发病：正气不足发病，邪气与发病，环境与发病——外环境与发病，内环境与发病\n病机：\n邪正盛衰——邪正盛衰与虚实变化：实证与虚症，虚实错杂，虚实真假。邪正盛衰与疾病转归：正胜邪退，邪胜正衰，正虚邪恋，邪去正虚。\n阴阳失调——阴阳偏盛：阳偏盛，阴偏盛。阴阳偏衰：阳偏衰，阴偏衰。阴阳互损：阴损及阳，阳损及阴。阴阳格拒：阴盛格阳，阳盛格阴。阴阳亡失：亡阳，亡阴\n7.四诊\n望面色：病理面色变化主要有青赤黄白黑五种。青主寒证、痛证、瘀血，惊风等病证。赤色通常主热证；黄色主脾虚气血不足、湿证等病证；白色主虚证、寒证、脱血、夺气等；黑色主肾虚、寒证、痛证、水饮、瘀血\n望舌苔：望舌苔蛀牙观察苔色和苔质两个方面的变化。苔色：白苔主表证、寒证；黄苔主里证、热证；灰黑苔既可主寒证，又可主热证。苔质：有厚薄、润燥、腐腻、剥落几种，分别可判断病位，病性，预后等\n8.辩证\n八纲辨证：阴阳，表里，寒热，虚实。\n表里辩证：（辨别病位内外和病势深浅的两个纲领）表证，里证，半表半里证\n寒热辩证：（辨别疾病性质的两个纲领）寒证是机体阴盛或阳虚所表现的证候。热证是机体阳盛或阴虚所表现的证候。\n寒热证关系：寒证与热证在一定条件下可相互转化，形成寒热转化证候，即寒证化热，热证转寒。寒证，热证在一定病理阶段所出现的某些表现与其本质相反的情况，称为寒热真假。\n虚实辩证：（辨别邪正盛衰的两个纲领）虚症，实证。\n虚证和实证的临床表现：虚证表现是多为久病，病程长，体质瘦弱，身倦神疲乏力，声低气短息微，隐隐作胀，疼痛绵绵，喜按，舌质娇嫩，舌苔薄少，脉象虚细无力。实证表现是多为新病，病程短，体质多壮实，神情烦躁，声高气粗，胀满，疼痛剧烈，拒按，舌质苍老，舌苔厚腻，脉象实大有力。\n阴阳辩证：（归类病证的纲领）阴证：里证，寒证，虚症。阳证：表证，热证，实证\n阴虚证，阳虚证，亡阴证，亡阳证\n阴证和阳证的临床表现：阴证精神萎靡，神疲乏力，面色淡白或晦暗，声低气微，畏寒肢冷，口淡不渴，小便清长大便稀溏，舌淡胖嫩，舌苔白润，脉象细弱或沉迟无力。阳证神志烦躁，面色红赤，语声粗壮，呼吸急促，发热，口渴引饮，小便黄赤，大便秘结，舌红苔黄，脉象浮、数、洪大有力。\n寒证和热证的临床表现：寒证表现是怕冷肢凉，冷痛喜温，面色白，口淡不渴或喜热饮，痰、涕、涎清稀，小便清长，大便稀溏，舌淡苔白而润滑，脉迟或紧；热证表现是发热面红，口渴，烦躁不宁，痰涕黏稠，大便干结，小便短黄，舌质红，脉数等。\n六经辨证：张仲景《伤寒论》，对外感病发生发展过程中所反映的证候进行分类归纳，以阴阳为纲，划分为三阴证（太阴，少阴，厥阴）和三阳证（太阳，阳明，少阳），用以说明病变部位，性质，正邪盛衰，病势趋向和六经病证之间传变关系的一种辩证方法\n卫气营血辩证：外感温热病的辩证纲领，是吧外感温热病在其发生发展过程中所表现的证候进行分析、归纳，概括为卫气营血四个不同阶段的证候类型，以说明病位深浅，病情轻重以及各阶段的病理变化和疾病传变规律的辩证方法。\n9.预防与治则\n预防\n未病先防：调摄精神，锻炼身体，注意起居，药物预防。\n既病防变：早起诊治，遏止传变。\n治则\n治病求本：正治与反治，治本与治标\n扶正与祛邪\n三因制宜：因时制宜，因地，因人\n正治与反治具体内容：\n10. 中药基本知识\n四气：寒热温凉四种药性，反映药物影响人体寒热变化以及阴阳盛衰的作用性质，中药的重要性能之一。确定依据：是以中医八纲中的寒热辩证为基础，依据患者服药后，药物对机体寒热病证的影响以及所产生寒热作用反应加以认识的。凡是能够减轻或消除热证的药物，称为寒凉药，能够减轻或消除寒证的药物的，称为温热药。\n五味：辛，甘，酸，苦，咸。用以反应药物补泻散敛等作用性质。作用特点：辛味具有散，行特性，有发散行气活血等特点。甘味具有部和缓特性，有补虚、和中缓急止痛、缓和药性和调和药味等作用。酸味具有敛、涩特性，具有收敛，固涩等作用。所以能收敛固涩，治疗滑脱证的止汗、敛肺止咳、涩肠止泻、止血、固精止带的药物，多标以酸味或涩味。苦味具有泄，燥的作用特点。咸味具有泄，燥特性，具有软坚散结或软坚泻下的作用。淡味具有渗，利特性，具有利水渗湿的作用。\n归经：药物对机体某一部位或某些部位（脏腑或经络）的选择性作用，是用以表示药物作用部位和作用范围的一种性能，有定位特点\n升降浮沉：表示药物作用趋向的一种性能。确定依据：是通过药物对病证的治疗效应加以认识和概括的。药物的作用趋向是与疾病的病势趋向相对而言。影响因素：药物的作用趋向可随炮制、配伍而发生改变。临床意义：可利用药物的升降浮沉性能，以纠正人体气机升降出入失调，使其恢复正常。\n七情配伍关系：单行，相须，相使，相畏，相杀，相恶，相反\n单行：两味药物配伍后，各自独行其是，互不影响临床效应的配伍关系。相须：性能功效类似的药物配合应用，可增强某种或某几种治疗效应。相使：性能功效有某种共性的药物配合，以一味药物为主，另一味药物为辅，辅药能提高主药的疗效。相畏：一味药物的毒副效应能被另一味药物降低或消除。相杀：指一味药物能降低或消除另一味药物的毒副效应。相恶：一味药物的某种或某几种治疗作用会被另一味药物削弱或消除。相反：两药合用后，能增强原有的毒副效应，或产生新的毒副作用。\n十八反：乌头反半夏，瓜蒌，贝母，白蔹，白及；甘草反海藻，大戟，芫花、甘遂；藜芦反人参，丹参，沙参，玄参，苦参，细辛，芍药\n十九畏：硫磺畏朴硝，水银畏砒霜，狼毒畏密陀僧，巴豆畏牵牛，丁香畏郁金，牙硝畏三棱，川乌、草乌畏犀角，人参畏五灵脂，官桂畏赤石脂\n中药炮制：根据临床用药目的，药材自身特点以及贮存，配方和制剂的要求，对药材进行加工处理的方法。\n中药炮制目的：增效，减毒，纠性，矫臭味，净药材\n常用中药\n解表药（发散风寒药）\n麻黄：发热解表，平喘，利尿消肿\n桂枝（孕妇慎用）：发汗解表，温通经脉，温助阳气\n生姜：发散风寒，温中止呕，温肺止咳\n紫苏：发汗解表，行气止呕\n荆芥：祛风解表，透疹止痒，止血\n防风：祛风解表，祛风湿、止痛，止痉\n羌活：祛风散寒，祛风湿，止痛\n细辛：祛风散寒解表，通鼻窍，止痛，温肺止咳\n解表药（发散风热药）\n薄荷：疏散风热，清头目，利咽喉，透疹，疏肝行气\n柴胡：发表退热，疏肝解郁，升阳举陷\n菊花：疏散风热，清肝明目，平肝阳\n桑叶：疏散风热，清肺润肺，清肝明目\n防风与羌活：相同点：二者均能发散风寒，祛风湿，止痛；不同点：防风还可以祛风以止痉\n柴胡与升麻：相同点：二者均能解表退热，升阳举陷。不同点：柴胡还可疏肝解郁，升麻还能清热解毒，透疹\n麻黄功效与应用：发汗解表：用于风寒表证表实无汗者。其发汗力强，故最宜于外感风寒，恶寒、发热而无汗者，并常宇桂枝配伍。平喘：用于各种喘咳气急病证。其平喘作用良好，常配伍于风寒，痰浊，热邪等所致喘咳气急。又因发汗解表，故宜于风寒表证兼有喘咳者。利尿消肿：用于水肿。本品利尿以消肿，又解表，适宜于水肿，小便不利兼风寒表证者。\n清热泻火药\n石膏：清热泻火，清肺胃热，收湿敛疮\n知母：清热泻火。清肺养阴润燥。清胃热，生津止渴。滋养肾阴\n栀子：清热泻火。清热利湿。凉血止血。清热解毒\n清热燥湿药\n黄芩：清热燥湿，清热泻火，清热解毒，凉血止血，清热安胎\n黄连：清热燥湿，清热泻火，清热解毒\n黄柏：清热燥湿，清热泻火，退虚热，清热解毒\n龙胆：清热燥湿，清热泻火\n清热解毒药\n金银花：清热解毒，疏散风热\n连翘：清热解毒，疏散风热\n清热凉血药\n生地黄：清热凉血，止血，养阴生津\n玄参：清热凉血，清热解毒散结，滋阴\n牡丹皮：清热凉血，活血化瘀，退虚热\n清虚热药\n青蒿：退虚热，解暑热，截疟\n地骨皮：退虚热，清泄肺热，凉血\n清热药分几类？主治哪些病证：清热药氛围清热泻火药，清热燥湿药，清热解毒药，清热凉血药，清虚热药，清热泻火药主治脏腑热证或温病气分证；清热燥湿药主治脏腑湿热病症；清热解毒药主治热毒诸证李清热凉血药主治血分热证或温病营血分证；清虚热药主治虚热证\n泻下药-攻下药\n大黄（孕妇慎用）：泻下通便，攻下积滞。泻火解毒，凉血止血，活血化瘀，清利湿热\n芒硝（孕妇慎用）：软坚泻下，清热消肿\n大黄与芒硝异同：相同点：泻下，清热。不同点：大黄泻下攻积，还能泻火解毒，凉血止血，活血化瘀，清热利湿，芒硝软坚泻下，兼清热消肿\n泻下药-润下药\n火麻仁：润肠通便\n郁李仁（孕妇慎用）：润肠通便，利水消肿\n牵牛子（峻下逐水药）：峻下逐水腿肿，泻下攻积，驱蛔虫\n祛风湿散寒药\n独活：祛风湿，发散风寒，止痛\n防己：祛风湿、止痛，利水消肿\n威灵仙：祛风湿，通经络，止痛。\n秦艽：祛风湿，清利湿热，退虚热\n桑寄生：祛风湿，补肝肾，强筋骨，安胎\n五加皮：祛风湿，强筋骨，利水消肿\n桑寄生与五加皮异同：相同：祛风湿，强筋骨，不同：桑寄生还能补肝肾，安胎，五加皮又能利水消肿\n独活与羌活：相同：均能祛风湿，止痛，解表，同可用治风寒湿痹。不同：独活药性温和，作用偏下偏里，解表之力不及羌活，祛风湿之力较强。羌活药性燥烈，作用偏上偏表，发散力强，善治外感风寒夹湿的头身疼痛以及上半身的风寒湿痹。\n化湿药\n苍术：燥湿健脾，祛风湿，解表\n广藿香：化湿，解表，止呕\n砂仁：化湿行气，温中止呕止泻，行气安胎\n利水渗湿药\n茯苓：利水渗湿，健脾补中，宁心安神\n薏苡仁（孕妇慎用）：利水渗湿，健脾，舒筋，清热排脓\n茵陈：利胆退黄，清利湿热\n温里药\n附子（孕妇慎用）：回阳救逆，补火助阳，散寒止痛\n干姜：温中散寒，回阳通脉，温肺化饮\n肉桂：补火助阳，散寒止痛，温通经脉，引火归原\n理气药\n厚朴：行气，燥湿，平喘\n枳实：破气消痞，化痰消积，治脾气虚\n陈皮：理气调中，燥湿化痰\n木香，行气止痛\n香附：疏肝解郁，调经解痛\n薤白：行气宽胸，理气调中\n消食药\n山楂：消食化积，活血化瘀\n神曲：消食化积\n麦芽：消食化积，回乳\n莱菔子：消食化积除胀，降气化痰。\n驱虫药\n槟榔：驱虫，行气消积，利水，截疟\n使君子：驱虫，消积\n苦楝皮：杀虫，清热燥湿，杀虫止痒。\n止血药\n白及：收敛止血，消肿生肌\n三七：华语止血，活血止痛，补虚\n三七功效主治：三七功能化瘀止血，活血定痛。用于人体内外各种出血证，具有止血不留瘀的特点。对初学兼有瘀滞者尤为适宜，对跌打损伤，瘀滞肿痛，长于止痛，可用于外伤及内脏初学瘀血疼痛\n活血化瘀药\n川芎：活血行气，祛风止痛\n延胡索（孕妇慎用）：活血行气止痛\n丹参：活血化瘀，凉血消痈，除烦安神\n桃仁：活血祛瘀，润肠通便，止咳平喘\n红花（孕妇忌用）：活血祛瘀，通经止痛，化瘀消斑\n郁金（孕妇慎用）：活血行气止痛，清心解郁，清热凉血，利胆退黄\n丹参功效主治：活血祛瘀，凉血消痈，养血安神。主治月经不调，痛经，经闭，产后瘀阻腹痛，心腹疼痛，疮痈肿痛，温热病病人营血的神昏及心悸失眠。\n化痰药\n半夏（孕妇慎用，毒）：燥湿化痰，降逆止呕，外用消肿止痛\n天南星（孕妇慎用，毒）：燥湿化痰，祛风止痉，外用消肿止痛\n川贝母：清热润肺，化痰止咳，散结消痈\n浙贝母：清热化痰，止咳，散结消痈\n止咳平喘药\n苦杏仁（小毒，婴儿慎用）：止咳平喘，润肠通便\n紫苏子：止咳平喘，润肠通便\n百部：润肺止咳，杀虫灭虱\n紫菀：化咳止痰\n苦杏仁与紫苏子异同：相同：都具有止咳平喘，润肠通便功效。不同：苦杏仁兼能宜肺，为治咳喘要药；紫苏子还兼能化痰\n安神药\n酸枣仁：养心安神，收敛止汗\n柏子仁：养心安神，润肠通便\n远志：宁心安神，化痰开窍，祛痰止咳，消散痈肿\n平肝潜阳药\n石决明：平肝潜阳，清肝明目\n牡蛎：平肝潜阳，镇静安神，软坚散结，收敛固涩\n石决明功效主治：具有平肝阳，清肝明目之功。主治肝阳上亢，头晕目眩；肝热目赤肿痛，视物昏花等\n息风止痉药\n羚羊角：息风止痉，平肝潜阳，清肝明目，清热解毒\n牛黄（孕妇慎用）：息风止痉，化痰开窍，清热解毒\n天麻：息风止痉，平抑肝阳，祛风通络，止痛\n开窍药\n麝香：开窍醒神，活血通经止痛，活血散结\n冰片：开窍醒神，清热消肿、止痛。\n收涩药\n五味子：敛肺滋肾，生津敛汗，涩精、止泻，宁心安神\n山茱萸：补益肝肾，收敛固涩\n补气药\n人参：大补元气，补肺脾益心肾之气，生津止渴，安神益智\n西洋参：补元气，补肺脾益心肾之气阴，生津止渴\n党参：补脾气，益肺气，生津，补血\n黄芪：补脾益气，利水消肿，补肺气，益卫固表，托毒生肌\n白术：补脾益气，燥湿利水。固表止汗，安胎\n甘草：补益心气，补脾气，止咳祛痰，缓急止痛，清热解毒，调和药性\n补血药\n当归：补血。活血化瘀，止痛。调经，润肠通便，\n熟地黄：补血，滋肾精养肝阴\n阿胶：补血，止血，滋养肺肾之阴\n何首乌：制首乌补血，制首乌益肾精，制、生首乌截疟，生首乌缓泻通便\n白芍：补血，平抑肝阳，缓急止痛，收敛止汗\n补阴药\n南沙参：补肺阴、清肺热。补胃阴、清胃热\n麦冬：补肺阴、清肺热。补胃阴、清胃热，养心阴、清心安神\n枸杞子：补肝肾阴，明目。益精血\n龟甲：补肝肾阴，潜阳，息风。健骨，止血，养血安神\n补阳药\n鹿茸：补肾阳，强筋骨，益精血。补血，托毒生肌\n淫羊藿：补肾阳。祛风湿，强筋骨。祛痰止咳平喘\n巴戟天：补肾阳，强筋骨；祛风湿。\n菟丝子：补肾阳，固精缩尿，止带止泻。明目，安胎\n杜仲：补肝肾，强筋骨，止痛。安胎，降血压\n紫河车：补肾阳，益肾精；补益肺气，补气血\n收涩药\n五味子：敛肺滋肾，生津敛汗，涩精、止泻，宁心安神\n黄芪与白术异同：相同：补脾气，利水，固表（止汗）。不同：黄芪长于升阳举陷，并可补肺气，托毒生肌；白术还能燥湿，安胎。\n利水利尿药：麻黄，郁李仁，茯苓，薏苡仁，茵陈，泽泻，猪苓，车前子，滑石，金钱草，芦根，黄芪，槟榔\n截疟药：青蒿，何首乌，槟榔\n安胎药：砂仁，黄芩，艾叶，桑寄生，白术，菟丝子，杜仲，续断\n调经：山楂，大黄，麝香，肉桂，川芎，香附，丹参，大血藤，当归\n止血药：白及，三七，荆芥，栀子，马齿苋，黄芩，阿胶，续断，龟甲，地黄，水牛角\n活血化瘀药：山楂，大黄，三七，川芎，延胡索，郁金，丹参，桃仁，红花，赤芍，当归，牡丹皮，大血藤，益母草\n安神：丹参，牡蛎，珍珠母，酸枣仁，柏子仁，茯苓，麦冬，人参，龟甲"},{"id":"q106","c":"中医药学概论","g":"中药学","k":"复习","t":"年份不详 · 名词解释","body":"中医药学概论名词解释\n1. 中医理论体系：以中国古代朴素的唯物论和辩证法思想阴阳、五行学说为科学方法论，以整体观念为指导思想，以脏腑经络的生理和病理为核心，以辩证论治为诊疗特点的医学理论体系。 \n2. 辩证论治：将四诊收集的资料通过分析综合辨清疾病的原因、性质、部位、邪正之间的关系，概括、判断为一定性质的证候，根据辩证结果，确定相应的治疗原则和方法。\n3. 阴阳学说：认为世界是物质的整体，一切事物不仅内部存在阴阳的对立统一，其发生、发展、变化都是阴阳对立统一的结果。\n4. 五行学说：是古代唯物论和辨证法思想。认为一切事物都是由木、火、土、金、水五种物质构成，各种事物和现象的发展变化都是五种物质不断运动和相互作用的结果。\n5. 气：气是构成人体和维持人体生命活动的基本物质。气是人体脏腑组织的功能活动。\n6. 血：血是循行于脉中的富有营养的红色液态物质，是构成人体和维持人体生命活动的基本物质。\n7. 津液：津液是人体正常水液。\n8. 脏腑：位于人体颅腔、胸腔腹腔的器官的总称，包括五脏六腑和奇恒之腑。\n9. 脏腑学说：研究人体脏腑组织器官的形态结构、生理活动规律及相互关系的学说。\n10. 五脏：心、肝、脾、肺、肾的合称。\n11. 六腑：胆、胃、大肠、小肠、膀胱、三焦的合称。\n12. 经络：是运行全身气血、联络脏腑肢节、沟通上下内外的通路，是经脉和络脉的总称，是人体结构的重要组成部分。\n13. 病因：导致人体发生疾病的原因。\n14. 外感病因：指由外而入，从肌表或口鼻侵入机体，引起外感疾病的致病因素。\n15. 六淫：风、寒、暑、湿、燥、火六种外感病邪的通称。\n16. 疫疠：又称瘟疫、疫气、疠气、异气、疫毒等，是一类具有强烈传染性的外邪。\n17. 痰饮：痰和饮都是人体水液代谢障碍所形成的病理产物。一般以较稠浊的称为痰，较清稀的称为饮。只是二者同出一源，故常并称为痰饮。\n18. 七情：指喜、怒、忧、思、悲、恐、惊七种正常的情志活动。分属于五脏，以喜怒思悲恐为代表，称五志。\n19. 瘀血：是指血行障碍，血液凝聚而形成的病理产物，包括瘀滞内结之血，离经之血，污秽之血。\n20. 病机：疾病发生、发展、变化的原理。\n21. 基本病机：疾病过程中病理变化的一般规律。\n22. 正气：是指人体正常功能及所产生的各种维护健康的能力。包括自我调节，抗邪防病，自我康复。\n23. 邪气：泛指各种致病因素。包括外界环境和体内产生的各种致病或损伤正气的因素。\n24. 实证：邪气盛而正气未衰，以邪气盛为矛盾主要方面的病理状态。\n25. 虚证：正气不足，抗病能力减弱，以正气不足主要矛盾的病理状态。\n26. 阴阳失调：在疾病过程中由于致病因素的作用，导致机体阴阳消长失去相对平衡，形成阴阳盛衰、互损、格拒、转化、亡失的病理变化。\n27. 四诊：指望、闻、问、切四种诊察病情的基本方法。\n28. 正治：指逆其证候性质而治的一种治疗法则。\n29. 反治：指顺从疾病假象而治的一种治疗法则。\n30. 中药的性能：中药药性是用来认识和概括中药作用性质的理论，是中药基本理论的核心部分，也是中药药性理论的简称。主要有四气、五味、归经、升降浮沉、毒性。\n31. 四气：指寒、热、温、凉（平）四种药性，是反映药物影响人体寒热病理变化以及阴阳盛衰的作用性质，是中药的重要性能之一。\n32. 五味：指辛、甘、酸、苦、咸五种药味，用以反映药物补泻散敛等作用性质，是中药性能的一部分。\n33. 归经：指药物对机体某一或某些部位（脏腑或经络）的选择性作用，是用以表示药物作用部位、作用范围的一种性能。\n34. 升降浮沉：表示药物作用趋向的一种性能。\n35. 毒性：指药物对机体的损害性，是反映药物安全程度的一种性能。\n36. 副作用：指药物在常用治疗剂量范围内出现的与治疗作用无关的不适反应，对人体危害不大，停药后容易消除。\n37. 不良反应：药物对人体产生的毒性或副作用。\n38. 道地药材：具有明显的地域性，生长环境适宜，品种优良，栽培（养殖）、加工合理，历史悠久，生产规模大，且质量优于其他产地的药材。\n39. 中药炮制：源于天然的中药材，在应用和制成剂型以前，根据临床用药目的，药材自身特点以及贮存、配方和制剂的要求所进行的必要的加工处理方法。\n40. 中药配伍：根据患者病情和药物的需要，以安全有效用药为目的，按照一定法则，将两味以上的药物配合应用，称为中药的配伍。\n41. 配伍禁忌：药物与药物配合后会发生复杂的化学反应，凡是药物合用后会使治疗效果降低或消除，或使原有毒性增强，或产生新的毒副反应，原则上不能合用，属配伍禁忌。\n42. 方剂：是在中医理论指导下，以辨证立法为依据，根据患者病情的需要，选择相宜的药物，酌定用量、用法，按照配伍原则，组合在一起的处方。\n43. 解表药：凡以发散表邪为主要作用，常用以治疗表证的药物，也叫发表药。\n44. 清热药：以清泻里热为主要作用，用以治疗里热证的药物；药性寒凉，味苦，具有沉降的作用趋向。\n45. 清热泻火药定义——以清泄气分或脏腑热邪为主要作用，常用以改善消除温热病气分证或脏腑实热证的药物。\n46. 清热燥湿药：以清除湿热为主要作用，常用以改善或消除湿热病症的药物\n47. 清热解毒药：以清热解毒为主要作用，常用以改善或消除热毒病症的药物。热毒证多见于外科疮疡、温热病以及其他火热炽盛者。\n48. 清热凉血药：以清热凉血为主要作用，常用于改善或消除营血分热证的药物，简称凉血药。\n49. 清虚热药：以清虚热为主要作用，用以改善或消除虚热证的药物，也叫退虚热药。\n50. 泻下药：凡能引起腹泻，或润滑大肠，促进排便的药物。性味无共性，主归大肠经，具有沉降的作用倾向。\n51. 攻下药：以泻下通便，攻下积滞为主要作用，常用以改善或消除便秘证以及胃肠里实积滞诸证的药物。\n52. 润下药：以润肠（缓泻）通便为主要作用，常用以改善或消除肠燥便秘证的药物。\n53. 峻下逐水药：泻下作用竣猛，以攻逐水饮为主要作用，常用以改善或消除水饮内停实证的药物，简称峻下药。\n54. 祛风湿药：凡以祛风湿为主要功效，常用于治疗风湿痹症的药物。祛风湿，是指祛除留滞于经络、肌肉、骨节的风湿邪气，以消除痹症疼痛的治疗作用。\n55. 温里药：凡以温里祛寒为主要作用，常用以治疗里寒证的药物，又叫祛寒药。\n56. 补虚药：凡以补虚扶弱、调节人体阴阳气血虚衰的病理偏向为主要作用，常用于治疗虚证的药物。\n57. 补气药：以补气、纠正人体脏气虚衰的病理偏向为主要作用，常用于改善或消除气虚证的药物。\n58. 活血化瘀药：凡以活血化瘀为主要作用，常用于治疗瘀血证的药物。活血化瘀指药物能促进血行，改善和消除瘀血病症的治疗作用。药力缓和的又称为和血或和营；活血作用强的，可称为破血、破瘀或逐瘀。\n59. 止血药：凡以制止体内外出血为主要作用，常用于治疗各种出血证的药物。\n60. 理气药：凡以疏畅气机为主要作用，常用于治疗气滞或气逆证的药物，也叫行气药；行气作用强的又称破气药。"},{"id":"q108","c":"天然药物化学","g":"中药学","k":"期末","t":"2008–2009 下学期 A卷","pages":[{"width":794,"parts":[["d108_0",797],["d108_797",757],["d108_1554",757],["d108_2311",757],["d108_3068",757],["d108_3825",757],["d108_4582",757],["d108_5339",757],["d108_6096",757]]}]},{"id":"q111","c":"生药学","g":"中药学","k":"期末","t":"2018 回忆版","pages":[{"width":794,"parts":[["d111_0",797],["d111_797",757],["d111_1554",757],["d111_2311",757],["d111_3068",757],["d111_3825",757],["d111_4582",757],["d111_5339",757],["d111_6096",757]]}]},{"id":"q112","c":"生药学","g":"中药学","k":"期末","t":"2016 回忆版","pages":[{"width":794,"parts":[["d112_0",797],["d112_797",325]]}]},{"id":"q114","c":"药学综合 349","g":"考研","k":"考研","t":"2024 回忆版 · 药理、药剂、法规","pages":[{"width":794,"parts":[["d114_0",797],["d114_797",757],["d114_1554",715]]}]}],all=scans.filter(x=>x.id!=='q0').concat(COURSES.map((c,co)=>({id:'g'+co,c,co,k:'复习',g:'自编讲义',t:'20 节知识点与例题解析'}))),prefs='cpulife.shelf.v1',kinds=['期末','期中','复习','模拟','考研','混合'];
 let status='',dbPromise,locals=[],favs=new Set(),q='',school='',kind='',year='',mode=0,limit=18;
 const esc=escapeText;
 const keys={
  q14:[
   ['D','柯西是法国数学家。其他三位均为中国数学家。'],
   ['B','在 0 < x < 1 上，x < exp(x²) < exp(x)。在相同区间积分，得到 I₃ < I₂ < I₁。'],
   ['B','分子、分母都趋于零。用洛必达法则化成 (eˣ−1)/(2x)，极限为 1/2。'],
   ['A','按严格单调递增理解，内点左侧函数值较小，右侧较大，因而没有极值。x³ 在 0 处既有驻点又有拐点，排除其余三项。'],
   ['A','原函数的定义给出 ∫g(x)dx = f(x) + C。'],
   ['C','令 u = e⁻ˣ，则 du = −e⁻ˣ dx，故得 −F(e⁻ˣ) + C。'],
   ['A','在 x = 1 处分段，第一段积分为 e−1，第二段为 ln 2，相加即可。'],
   ['D','对 arctan√x 求导得到 1/[2√x(1+x)]。原积分应为 2arctan√x + C。'],
   ['原卷 A、C 重复','按所示题面，两项均为 f′(ξ) = 0，不能唯一选定。以 f(x) = x 在 [−1,1] 上为例，端点值异号，但导数恒为 1。B、D 分别由积分中值定理和拉格朗日中值定理保证。'],
   ['B','二阶导数为 (x²−1)f(x)，仅在 x = ±1 处变号，所以 x = 2 不是拐点。'],
   ['(x+2)eˣ','先求一次导数得到 f(x) = (x+1)eˣ，再求一次导数。'],
   ['7','面积为 ∫₁² 3x² dx = 2³−1³。'],
   ['2','体积条件给出 h = 16/r²。有盖时表面积 S = 2πr² + 32π/r。令导数为零得到 r³ = 8，且此时取得最小值。'],
   ['1','变上限求导时乘上 2x。代入 x = 1，得到 2sin(π/6) = 1。'],
   ['0','被积函数为奇函数，积分区间关于零对称。'],
   ['2（按恒等式理解）','令 t = x²，可得左边等于右边的 m/2 倍。若只对某个给定函数成立且右侧恰好为零，则不能唯一确定 m。'],
   ['(0, 1)','x ≠ 0 时，导数为 1−1/∛x。在负半轴为正，0 到 1 为负，1 以后为正。'],
   ['原卷未显示积分上下限','无法据现有题面唯一确定。若原意为从 1 到 x 的积分，连续性给出区间平均值趋于 f(1)，再乘 x，极限为 f(1)。'],
   ['1/2','通分后得 (eˣ−1−x)/[x(eˣ−1)]。分子与 x²/2 等价，分母与 x² 等价。'],
   ['1 + 2 ln(3/2)','令 t = √x，积分变为从 1 到 2 对 2t²/(1+t) 积分。拆成 2t−2+2/(1+t)，代入上下限。'],
   ['2√x(ln x−2) + C','分部积分。取 u = ln x，dv = dx/√x，得到 2√x ln x − 2∫dx/√x。'],
   ['利用严格凹性','sin x 在 (0, π/2) 上二阶导数为负，图像严格位于两端点所连弦的上方。该弦方程为 y = 2x/π。'],
   ['m = 1/2，第二问用罗尔定理','第一问求导后化成 2m²−5m+2 = 0，根为 1/2、2，仅前者在区间内。第二问令 g(x) = e⁻ˣ f(x)，两端函数值都为 0。罗尔定理保证有内点 m 使 g′(m) = e⁻ᵐ[f′(m)−f(m)] = 0。']
  ],
  q1:[
   ['C','把式子写为 2·sin(2x)/(2x)，得到 2。'],
   ['B','arctan 是反正切函数，不能把 arc 当作一个单独的函数与 tan 复合。'],
   ['A','第 n 天截取 1/2ⁿ 尺，同时还剩 1/2ⁿ 尺。任意有限的 n 都有剩余。'],
   ['D','加减 f(1)，两项分别趋于 −f′(1)，共为 −4。'],
   ['D','ln(1+x) 与 x 的比值趋于 1。另两项常用等价式是 1−cos x 与 x²/2、√(1+x)−1 与 x/2。'],
   ['C（按卷面分段）','x = 1 的左右极限分别为 0 和 3。第三段写的是 x > 2，因此 x = 2 未定义，两侧极限均为 5，是可去间断点。'],
   ['A','可微意味着 Δy = dy + o(Δx)，两者之差是 Δx 的高阶无穷小。'],
   ['B','ln|x| 在正、负半轴上的导数均为 1/x，各区间的积分常数可不同。'],
   ['C','用链式法则，arcsin√x 的导数为 1/[2√x·√(1−x)]。'],
   ['1/e','先取对数，x ln(1−1/x) 趋于 −1，再取指数。'],
   ['x/4 + 1','导数在 4 处为 1/4。用点斜式 y−2 = (x−4)/4。'],
   ['−1','正弦函数的各阶导数每 4 阶循环。2022 除以 4 余 2，对应 −sin x。'],
   ['极限不存在','分子是 |sin x|。右极限为 1，左极限为 −1。'],
   ['1','分子分母同除以 x，再利用 sin x 有界。'],
   ['1','用参数求导，(dV/dr)/(dS/dr) = 4πr²/(8πr) = r/2，代入 r = 2。'],
   ['0','在 π/4 处，两个内函数的值均为 1/2，导数互为相反数，链式求导后抵消。'],
   ['14','分母在 −1 处为零。有限极限要求分子也为零，得 a = 4。再求分子的导数并在 −1 处取值，得 b = 10。'],
   ['0','绝对值不超过 x/(x²+1)，用夹逼定理。'],
   ['−e','代入 x = 0 得 y = 1。隐函数求导得 eʸ + xeʸy′ + y′ = 0，再代入该点。'],
   ['x = 1/2，第二问用零点定理','第一问解 x = 1−x。第二问令 g(x) = f(x)+x−1。它在闭区间连续，g(0) = −1，g(1) = 1，故区间内部至少有一个零点。'],
   ['在 x = 1 处不可导','f(1) = 2。右差商为 2，左差商为 [(1+h)²−2]/h，h 从左趋于 0 时该差商没有有限极限。']
  ]
 };
 const Pad410=(()=>{
  const root='cpulife.ink.410.',ns='http://www.w3.org/2000/svg',tmp=new Map();
  let r=null,page=null,key='',doc=null,mode=0,opened=false,svg=null,sheet=null,redo=[],draft=null,rows=[],native=false;
  function empty(){return {note:'',mark:[],ink:[],star:false,at:0}}
  function read(k){
   if(tmp.has(k))return tmp.get(k);
   try{
    const d=JSON.parse(HostStore.getItem(root+k));
    if(d&&Array.isArray(d.mark)&&Array.isArray(d.ink)&&typeof d.note==='string')return d
   }catch{}
   return empty()
  }
  function entries(){
   const all=[];for(const a of scans)for(let i=0;i<(a.pages?.length||1);i++){
    const k=a.id+'-'+i,d=read(k);if(d.star||d.note||d.ink.length||d.mark.length)all.push({a,i,k,d})
   }
   return all.sort((a,b)=>b.d.at-a.d.at)
  }
  function persist(){
   if(!doc||!key)return;
   doc.at=Date.now();tmp.set(key,doc);
   const has=doc.star||doc.note||doc.mark.length||doc.ink.length;
   try{if(has)HostStore.setItem(root+key,JSON.stringify(doc));else HostStore.removeItem(root+key);
    if($('inkSave'))$('inkSave').textContent='已保存在此浏览器'
   }catch{if($('inkSave'))$('inkSave').textContent='存储不足，仅本次有效';toast('浏览器未能保存批注，当前页面关闭后可能丢失。')}
   badge()
  }
  function badge(){
   if(!doc||!$('pen410'))return;
   const count=doc.ink.length+doc.mark.length;
   $('pen410').textContent=opened?'完成':doc.star?'★ 批注':count||doc.note?'批注 •':'批注';
   $('pen410').setAttribute('aria-pressed',opened);
   $('star410').setAttribute('aria-pressed',!!doc.star);$('star410').textContent=doc.star?'★':'☆';
   $('write410').textContent=doc.note?'笔记 •':'笔记';
   $('undo410').disabled=!(native||readKind==='text'?doc.mark:doc.ink).length;
   $('redo410').disabled=!redo.length
  }
  function detach(){
    leavePage();
    if($('inkHead'))$('inkHead').remove();if($('inkBar'))$('inkBar').remove();
    r=page=doc=svg=sheet=null;key='';rows=[];native=false;
    if($('inkList410'))$('inkList410').textContent=linkText()
  }
  function leavePage(){
   if(!r)return;draft=null;
   if(sheet){sheet.classList.remove('penMode','markMode');sheet.onclick=null}
   if(svg)svg.remove();svg=null;
   if($('inkBar'))$('inkBar').hidden=true;
   if($('inkNote'))$('inkNote').hidden=true;
   opened=false;mode=0;redo=[];badge()
  }
  function mount(a,container){
   r=a;page=container;native=!r.pages;
   $('closeModal').insertAdjacentHTML('beforebegin','<div id="inkHead">'+(s.days40.focus?'<span id="inkWatch"></span>':'')+'<button id="pen410" aria-pressed="false">批注</button></div>');
   container.insertAdjacentHTML('beforebegin','<div id="inkBar" hidden><div class="inkRow">'+
    '<button id="hl410">荧光笔</button><button id="penB410">手写</button><button id="undo410" aria-label="撤销" title="撤销">↶</button><button id="redo410" aria-label="重做" title="重做">↷</button><button id="star410" aria-label="本页书签" title="本页书签">☆</button><button id="write410">笔记</button></div>'+
    '<div id="inkTip"></div><div id="inkNote" hidden><textarea id="memo410" maxlength="700" rows="3" placeholder="这页哪里还没弄懂？" aria-label="本页笔记"></textarea><div><small id="inkSave">笔记仅保存在此浏览器</small><button id="save410">收起笔记</button></div></div></div>');
   $('pen410').onclick=()=>{if(!doc)return;opened=!opened;$('inkBar').hidden=!opened;$('inkNote').hidden=true;setMode(opened?1:0)};
   $('star410').onclick=()=>{doc.star=!doc.star;persist();toast(doc.star?'已放入「我的批注」':'已移除书签')};
   $('write410').onclick=()=>{let n=$('inkNote');n.hidden=!n.hidden;setMode(0);if(!n.hidden)$('memo410').focus()};
   $('memo410').oninput=e=>{doc.note=e.target.value;persist()};
   $('save410').onclick=()=>{$('inkNote').hidden=true;setMode(0)};
   $('hl410').onclick=()=>setMode(mode===1?0:1);
   $('penB410').onclick=()=>setMode(mode===2?0:2);
   $('undo410').onclick=()=>change(false);$('redo410').onclick=()=>change(true);
   if($('inkWatch'))Desk40.tick(true)
  }
  function change(forward){
   const items=svg?doc.ink:doc.mark,from=forward?redo:items;
   if(!from.length)return;
   (forward?items:redo).push(from.pop());persist();paint()
  }
  function setMode(k){
   mode=k;if(!sheet)return;
   if(k)$('inkNote').hidden=true;
   $('hl410').setAttribute('aria-pressed',k===1);$('penB410').setAttribute('aria-pressed',k===2);
   sheet.classList.toggle('penMode',!!(svg&&k));sheet.classList.toggle('markMode',!!(!svg&&k));
   $('inkTip').textContent=svg?(k?'拖动书写，再点一次笔或点「完成」可滚动。':'可拖动原卷，选择画笔开始标记。'):(k?'点题干或选项标重点，再点可取消。':'点荧光笔标重点，星号收藏本页。');
   if(svg)svg.style.pointerEvents=k?'auto':'none';
   badge()
  }
  function path(entry){
   const node=document.createElementNS(ns,'polyline');const hi=entry[0]===1;
   node.setAttribute('stroke',hi?'#ffd62c':'#1b539b');
   node.setAttribute('stroke-width',hi?'24':'3.1');node.setAttribute('opacity',hi?'.48':'.96');
   node.setAttribute('fill','none');node.setAttribute('stroke-linecap','round');node.setAttribute('stroke-linejoin','round');
   node.setAttribute('points',entry.slice(1).join(' '));svg.appendChild(node);return node
  }
  function paint(){
   if(!doc)return;
   if(svg){svg.textContent='';doc.ink.forEach(path)}
   else for(const el of rows)el.classList.toggle('hl410',doc.mark.includes(+el.dataset.line))
  }
  function point(e){
    const b=svg.getBoundingClientRect();
    return [Math.round(Math.max(0,Math.min(1,(e.clientX-b.left)/b.width))*1000),Math.round(Math.max(0,Math.min(1,(e.clientY-b.top)/b.height))*1000*sheet._aspect)]
  }
  function pen(e){
   if(!mode||draft||!e.isPrimary||e.button!==0)return;
   e.preventDefault();e.stopPropagation();
   if(doc.ink.length>=160){toast('本页已达 160 笔，可以先撤销部分笔迹。');return}
   try{svg.setPointerCapture(e.pointerId)}catch{}const xy=point(e),arr=[mode,...xy,...xy];
   draft={pointer:e.pointerId,node:path(arr),arr}
  }
  function move(e){
   if(!draft||draft.pointer!==e.pointerId)return;
   e.preventDefault();e.stopPropagation();const pts=draft.arr,[x,y]=point(e),len=pts.length;
   if(len>4095||Math.abs(pts[len-2]-x)+Math.abs(pts[len-1]-y)<1)return;
   pts.push(x,y);draft.node.setAttribute('points',pts.slice(1).join(' '))
  }
  function end(e){
   if(!draft||draft.pointer!==e.pointerId)return;
   if(e.type==='pointercancel'){draft.node.remove();draft=null;return}
   move(e);doc.ink.push(draft.arr);draft=null;redo=[];persist()
  }
  function refresh(){
   if(!r||!$('inkBar'))return;
   const again=opened,k=mode;leavePage();
   key=r.id+'-'+readIndex;doc=read(key);sheet=native?page:$('rxPage');rows=[];
   $('memo410').value=doc.note;$('inkSave').textContent='笔记仅保存在此浏览器';
   if(!native&&readKind==='scan'){
    const leaf=r.pages[readIndex];sheet._aspect=leaf.parts.reduce((v,b)=>v+b[1],0)/leaf.width;
    svg=document.createElementNS(ns,'svg');svg.id='svg410';svg.setAttribute('viewBox','0 0 1000 '+(1000*sheet._aspect));
    svg.setAttribute('preserveAspectRatio','none');svg.setAttribute('aria-hidden','true');
    svg.style.height='auto';svg.style.width='100%';svg.setAttribute('width','1000');svg.setAttribute('height',1000*sheet._aspect);
    sheet.appendChild(svg);
    svg.onpointerdown=pen;svg.onpointermove=move;svg.onpointerup=svg.onpointercancel=end;svg.onlostpointercapture=e=>{if(draft&&draft.pointer===e.pointerId){doc.ink.push(draft.arr);draft=null;redo=[];persist()}};
    for(let evt of ['touchstart','touchmove','touchend','dblclick','contextmenu'])svg.addEventListener(evt,e=>{e.stopPropagation();if(e.cancelable)e.preventDefault()},{passive:false});
   }else{
    rows=Array.from(sheet.querySelectorAll(native?'p[data-line]':'.rxQ,.rxOpts>div,.rxIndent,h3,aside'));
    if(!native)rows.forEach((a,i)=>a.dataset.line=stable45[key]?.[i]??i);
    if(!native)Five.pinRows(rows,key,r,sheet);
    sheet.onclick=e=>{
     if(!mode||!opened)return;
     const hit=e.target.closest('[data-line]');if(!hit||!sheet.contains(hit))return;
     const v=+hit.dataset.line,i=doc.mark.indexOf(v);
     if(i>=0)doc.mark.splice(i,1);else doc.mark.push(v);
     redo=[];persist();paint()
    }
   }
   $('penB410').hidden=!svg;
   $('hl410').textContent=svg?'荧光笔':'标重点';
   opened=again;$('inkBar').hidden=!again;setMode(again?k:0);paint()
  }
  const linkText=()=>{const n=entries().length;return '我的批注'+(n?' · '+n+' 页':'')};
  const link=()=>'<button id="inkList410" data-cmd="myInk">'+linkText()+'</button>';
  const signature='CPUlife-paper-v1';
  function writePad(){
   const pages=entries().map(({k,d})=>[k,d]);
   if(!pages.length)return toast('暂无批注');
   const a=document.createElement('a');a.download='药大人生-试卷批注-'+pages.length+'页.json';
   a.href=URL.createObjectURL(new Blob([JSON.stringify({format:signature,pages})],{type:'application/json'}));
   a.click();setTimeout(()=>URL.revokeObjectURL(a.href),8000)
  }
  async function readPad(e){
   const file=e.target.files?.[0];e.target.value='';if(!file)return;
   const btn=$('inkIn');
   try{
    if(file.size>12000000)throw Error();
    const data=JSON.parse(await file.text());
    if(!btn?.isConnected||!modal.open)return;
    if(data?.format!==signature||!Array.isArray(data.pages)||!data.pages.length||data.pages.length>100)throw Error();
    const valid=new Set(),batch=new Map();
    for(const a of scans)for(let i=0;i<(a.pages?.length||1);i++)valid.add(a.id+'-'+i);
    const number=(v,max)=>Number.isInteger(v)&&v>=0&&v<=max;
    for(const row of data.pages){
     if(!Array.isArray(row)||row.length!==2||!valid.delete(row[0]))throw Error();
     const [k,d]=row;
     if(typeof d?.note!=='string'||d.note.length>700||typeof d.star!=='boolean'||!number(d.at,Number.MAX_SAFE_INTEGER)||!Array.isArray(d.mark)||d.mark.length>20000||!d.mark.every(x=>number(x,20000))||!Array.isArray(d.ink)||d.ink.length>160)throw Error();
     if(!d.ink.every(t=>Array.isArray(t)&&[1,2].includes(t[0])&&t.length>=5&&t.length<=4097&&t.length%2===1&&t.every(x=>number(x,50000))))throw Error();
     if(d.note||d.star||d.ink.length||d.mark.length)batch.set(k,{note:d.note,star:d.star,at:d.at,mark:d.mark,ink:d.ink})
    }
    if(!batch.size)throw Error();
    const count=batch.size;for(const {k} of entries())batch.delete(k);
    if(!batch.size)return toast('这些卷页在本机已有批注，没有覆盖。');
    pop('导入试卷批注','<p>将补入 '+batch.size+' 页，跳过 '+(count-batch.size)+' 页已有批注。原有笔记和游戏进度都会保留。</p><button id="acceptPad" class="primary">确认导入</button>'+button('myInk','取消'));
    $('acceptPad').onclick=()=>{
     let added=0;
     try{
      for(let [k,d] of batch){
       if(HostStore.getItem(root+k))continue;
       HostStore.setItem(root+k,JSON.stringify(d));tmp.set(k,d);added++
      }
     }catch{list();return toast('存储不足，已导入 '+added+' 页。请保留备份。')}
     list();toast('已导入 '+added+' 页批注')
    }
   }catch{toast('请选用从「我的批注」导出的 JSON 文件。')}
  }

  function list(){
   const cards=entries().map(({a,i,k,d})=>button('toInk','<b>'+(d.star?'★　':'')+esc(a.c)+' · 第 '+(i+1)+' 页</b><small>'+esc(a.t)+'</small><span>'+esc(d.note||'')+'</span><small>文字重点 '+d.mark.length+'　原卷笔迹 '+d.ink.length+'</small>',k,'inkItem')).join('');
   pop('我的批注','<div class="rxAbout">这台设备的笔记、重点和书签保存在当前浏览器内，独立于游戏存档。换设备或替换网页前，可单独导出。点卡片回到卷页。</div><div class="pairs"><button id="inkOut" '+(cards?'':'disabled')+'>导出批注</button><button id="inkIn">导入批注</button></div><input id="padFile" hidden type="file" accept=".json,application/json">'+(cards||'<p>打开任意一份往年资料，点右上角的「批注」。可以在原卷手写，也可以在文字版点选重点。</p>')+button('done','返回资料'))
   $('inkOut').onclick=writePad;$('inkIn').onclick=()=>$('padFile').click();$('padFile').onchange=readPad
  }
  function goto(k){
    const record=entries().find(z=>z.k===k);if(!record)return;
    const {a,i,d}=record;if(a.id==='q0')openScan(a);else openItem(a.id);
    if(a.pages){
     preferType=d.mark.length>0||!d.ink.length;showPage(i);
     if(svg&&d.ink.length){
      const line=d.ink[0],w=sheet.clientWidth;
      page.scrollTop=line[2]*w/1000-70;page.scrollLeft=line[1]*w/1000-page.clientWidth*.4
     }
    }else if($('rxFind')){$('rxFind').value='';$('rxFind').oninput()}
    const highlighted=sheet.querySelector('.hl410');
    if(highlighted)page.scrollTop+=highlighted.getBoundingClientRect().top-page.getBoundingClientRect().top-68;
    if(d.note){$('pen410').click();$('inkNote').hidden=false;setMode(0)}
  }
  function inspect50(pages){
    if(!Array.isArray(pages)||pages.length>100)throw Error();
    const valid=new Set(),batch=new Map();
    for(const a of scans)for(let i=0;i<(a.pages?.length||1);i++)valid.add(a.id+'-'+i);
    const number=(v,max)=>Number.isInteger(v)&&v>=0&&v<=max;
    for(const row of pages){
     if(!Array.isArray(row)||row.length!==2||!valid.delete(row[0]))throw Error();
     const [k,d]=row;
     if(typeof d?.note!=='string'||d.note.length>700||typeof d.star!=='boolean'||!number(d.at,Number.MAX_SAFE_INTEGER)||!Array.isArray(d.mark)||d.mark.length>20000||!d.mark.every(x=>number(x,20000))||!Array.isArray(d.ink)||d.ink.length>160)throw Error();
     if(!d.ink.every(t=>Array.isArray(t)&&[1,2].includes(t[0])&&t.length>=5&&t.length<=4097&&t.length%2===1&&t.every(x=>number(x,50000))))throw Error();
     if(d.note||d.star||d.ink.length||d.mark.length)batch.set(k,{note:d.note,star:d.star,at:d.at,mark:d.mark,ink:d.ink})
    }
    for(let {k} of entries())batch.delete(k);
    return batch
  }
  return {entries,inspect50,tmp,root,mount,leavePage,refresh,detach,link,list,goto}
 })();

 function showKeys(r){
   Pad410.leavePage();
   const into=$('rxKeys'),pane=$('rxStage');
   if(!keys[r.id])return;
   if($('pen410'))$('pen410').hidden=into.hidden;
   if(!into.hidden){into.hidden=true;pane.hidden=false;$('rxSolutions').textContent='看解析';$('rxTools').hidden=false;return}
   if(!into.childElementCount){
    into.innerHTML='<div class="rxAbout">自编参考解答，按题号核对。原卷有歧义的地方已注明。</div>'+
      keys[r.id].map(([ans,reason],j)=>'<details class="frDetail" '+(!j?'open':'')+'><summary>第 '+(j+1)+' 题　'+esc(ans)+'</summary><p>'+esc(reason)+'</p></details>').join('')
   }
   pane.hidden=true;into.hidden=false;$('rxSolutions').textContent='回试卷';$('rxTools').hidden=true
 }
 const recentKey='cpulife.reading43';
 let recent=null;
 try{const r=JSON.parse(HostStore.getItem(recentKey));if(r&&all.some(x=>x.id===r.id)&&Number.isInteger(r.num)&&r.num>=0&&r.num<20)recent=r}catch{}
 function recentUI(){
   const r=recent&&all.find(a=>a.id===recent.id);
   if(!r)return '';
   return button('again43','<span>接着读　·　'+esc(r.c)+'</span><small>'+esc(r.t)+(r.pages?'　/　第 '+(recent.num+1)+' 页':r.body?'':'　/　第 '+(recent.num+1)+' 节')+'</small>',r.id,'recent43')
 }
 function memo43(){
  if(!active||!modal.open)return;
  let a=$('rxStage')||$('rxText');
  if(a&&!a.clientWidth)return;
  let pos={id:active.id,num:active.pages?readIndex:active.body?0:marks[active.id]||0};
  if(a){
   pos.x=a.scrollLeft/Math.max(1,a.scrollWidth-a.clientWidth);pos.y=a.scrollTop/Math.max(1,a.scrollHeight-a.clientHeight);
   if(active.body){
    pos.big=a.classList.contains('bigger');pos.term=$('rxFind').value.slice(0,150)
   }else Object.assign(pos,{zoom,fontPx,readKind,pageFit,bright,quadrant});
  }
  recent=pos;
  try{HostStore.setItem(recentKey,JSON.stringify(pos))}catch{}
 }
 let a43=0;
 function listen43(a){
  a.addEventListener('scroll',()=>{if(!a43)a43=requestAnimationFrame(()=>{a43=0;if(a.isConnected)memo43()})},{passive:true});
  a.addEventListener('touchend',memo43,{passive:true})
 }
 function resume43(){
   if(!recent)return;
   const saved=recent,r=all.find(i=>i.id===saved.id);
   if(!r)return;
   const before=q;q='';
   try{
    if(!r.body&&!r.pages){guide(r,saved.num);return}
    if(r.pages)openScan(r,saved);else{
      openText(r);
      if(saved.big)$('rxLarge').click();
      if(saved.term){$('rxFind').value=saved.term;$('rxFind').oninput()}
      locate43($('rxText'),saved)
    }
   }finally{q=before}
 }
 function locate43(a,mark){
  a.scrollTop=(a.scrollHeight-a.clientHeight)*(Number(mark.y)||0);
  a.scrollLeft=(a.scrollWidth-a.clientWidth)*(Number(mark.x)||0);memo43()
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden)memo43()});
 window.addEventListener('pagehide',memo43);
 modal.addEventListener('close',()=>{if(!modal.open&&$('recent43'))$('recent43').innerHTML=recentUI()});
 modal.addEventListener('cancel',memo43);
 modal.addEventListener('click',e=>{if(!active)return;if(e.target.closest('#closeModal,[data-cmd]'))memo43()},true);
 modal.addEventListener('click',e=>{if(active&&e.target.closest('#rxTools,#rxLarge'))memo43()});
 function openText(r){
  const sections=r.body.split('\n').map(line=>line.trim()).filter(Boolean),subject=pickCourse(r);
  const term=q.trim().split(/\s+/).find(x=>x&&r.body.includes(x)&&!r.c.includes(x))||'';
  const title=sections.shift()||r.c;
  pop(r.c+' · '+r.k,
    '<div class="rxCaption"><span>'+esc(title)+'</span>'+(subject===undefined?'':button('mock','做自测',subject))+'</div>'+
    '<div class="rxSearch"><input type="search" class="uniPick" id="rxFind" value="'+esc(term)+'" placeholder="搜正文，如 '+(r.c==='中医药学概论'?'阴阳':r.c==='药剂学'?'剂型':'名解')+'" aria-label="搜索正文"><button id="rxLarge">大字</button></div>'+
    '<div class="rxAbout" id="rxCount"></div><article id="rxText" tabindex="0"></article>'+button('done','返回资料'));
  modal.classList.add('rxModal');active=r;
  const box=$('rxText');
  readIndex=0;Pad410.mount(r,box);
  function update(){
    const val=$('rxFind').value.trim().toLowerCase();let n=0;
    box.innerHTML=sections.map((t,seq)=>{
      const i=t.toLowerCase().indexOf(val);if(i<0)return '';
      n++;let marked=val?esc(t.slice(0,i))+'<mark>'+esc(t.slice(i,i+val.length))+'</mark>'+esc(t.slice(i+val.length)):esc(t);
      return '<p data-line="'+seq+'"'+(/^[一二三四五六七八九十]+[、.]|^[0-9]+[.]\s*[^\d]{1,13}$/.test(t)?' class="rxLead"':'')+'>'+marked+'</p>'
    }).join('')||'<p>没找到匹配段落，换个词试试。</p>';
    $('rxCount').textContent=val?'找到 '+n+' 段，清空搜索框可看全文。':'同学共享资料 · 仅供课程复习，内容请以教材为准。';
    box.scrollTop=0;Pad410.refresh()
  }
  $('rxFind').oninput=()=>{update();memo43()};listen43(box);
  $('rxLarge').onclick=()=>{$('rxLarge').textContent=box.classList.toggle('bigger')?'标准':'大字'};
  update();memo43()
 }
 const readerKey='cpulife.leaf.37';
 let marks={},active=null,zoom=1,readIndex=0;
 try{const m=JSON.parse(HostStore.getItem(readerKey));if(m&&typeof m==='object'&&!Array.isArray(m))marks=m}catch{}
 function remember(r,page){
  marks[r.id]=page;
  try{HostStore.setItem(readerKey,JSON.stringify(marks))}catch{}
 }
 function pickCourse(r){
   if(r.co!=null)return r.co;
   return ({'高等数学':12,'药剂学':5,'生药学':6,'临床医学概论':7,'中医药学概论':6,'生物化学':8,'药物分析学':9,'专业英语（药理方向）':11,'有机化学':13,'数理统计':10,'药事法规':14})[r.c]
 }
 function clearRead(){
   Pad410.detach();
   modal.classList.remove('rxModal','rxGuideMode');active=null
 }
 modal.addEventListener('close',()=>{if(!modal.open)clearRead()});
 const scanBounds={"d0_0":[109,683,111,31],"p1_0_0":[112,671,94,15],"p1_1_0":[112,683,98,20],"p14_0_0":[130,738,98,21],"p14_1_0":[116,741,98,28],"d22_0":[85,704,89,15],"d23_0":[85,566,80,15],"d26_0":[85,705,89,15],"r41_0_0":[76,633,45,15],"r41_1_0":[76,718,44,18],"r41_2_0":[76,719,0,15],"r41_3_0":[79,717,44,14],"r41_4_0":[77,718,44,16],"r41_5_0":[79,571,881,15],"r41_6_0":[112,685,97,14],"r41_7_0":[112,667,89,13],"r41_8_0":[112,685,89,13],"r50_0_0":[196,1302,177,33],"r50_1_0":[195,1152,172,31],"r50_2_0":[196,1154,172,31],"r50_3_0":[197,1154,172,30],"r50_4_0":[197,1146,172,30],"d61_0":[110,688,101,15],"d62_0":[110,482,101,15],"d63_0":[110,682,101,15],"d64_0":[85,786,89,15],"d67_0":[89,723,70,16],"d69_0":[110,682,101,15],"d70_0":[85,704,89,15],"r71_0_0":[0,542,48,18],"r71_1_0":[0,720,0,21],"r71_2_0":[114,682,27,20],"r71_3_0":[0,720,0,22],"r71_4_0":[0,720,0,26],"r71_5_0":[0,720,0,32],"r71_6_0":[52,705,0,26],"r71_7_0":[0,715,0,28],"r72_0_0":[24,361,10,9],"r72_1_0":[44,530,122,12],"d74_0":[0,785,46,14],"d75_0":[110,737,46,16],"d76_0":[110,690,101,15],"d78_0":[85,631,89,15],"d80_0":[85,524,89,15],"d81_0":[85,484,89,15],"d86_0":[102,790,86,14],"d87_0":[102,692,86,15],"d89_0":[111,682,116,20],"d90_0":[110,682,101,15],"d91_0":[111,532,91,14],"d92_0":[110,683,101,15],"d100_0":[110,683,101,15],"d101_0":[110,683,95,14],"d108_0":[110,683,93,16],"d111_0":[110,683,94,14],"d112_0":[110,690,101,15],"d114_0":[85,704,90,15]},clearPages={"d70_0":"#药分期末回忆\n!2023—2024 第一学期 · 前人栽树，后人乘凉。按回忆稿整理，括号与题后文字为原稿线索，未经校对，不作标准答案。\n#药剂专业 · 选择\n!单独出卷，大部分总论，和往年题差异很大。\n药物检查遵循（安全性、有效性、均一性）\n质量源于设计 QbD\n以下哪项不是假药（假药和劣药的区分）\n麦芽酚反应颜色紫色\n坂口反应检查的是什么结构（精氨酸）\n链霉糖的特征鉴别麦芽酚\n茜素氟蓝鉴别药物（氟离子）\n异烟肼检查甾体的哪种羰基结构最快 C3\n热重分析法缩写 TGA\n哪项不是药品性状（溶出度 / 溶解度 / 吸光系数 / 比旋度）\n抗生素一般检查不包括哪项（鉴别反应 / 水解反应 / 热原检查 / 效价）\n维生素 E 含量测定方法 GC\n制剂检查时为排除抗氧化剂干扰会加入遮蔽剂（丙酮）\n红外光谱特别适用于鉴别（原料药、中药、制剂）\n各国药典多采用 HPLC 法测定甾体药物含量的原因。专属性强，有效排除杂质干扰\n根据 ChP，甾体药物含量测定一般采用什么方法 HPLC\n下列哪项不是红外的特点\n醋酸地塞米松用 HPLC 法测定含量时流动相为\n哪项不是片剂检查的项目\n硝苯地平的鉴别方法铈量法邻二氮菲橙红色 2--9\n#配伍\n1.〔原稿空缺〕\n#问答\n1. 体内分析的特点，体内样品加甲醇的作用。干扰物质多，取样量少，检测成分浓度低。溶剂沉淀法使蛋白沉淀\n2. 药物检验的步骤。取样、性状、鉴别、检查、含量测定、记录、报告\n3. 药物有哪些分析方法验证。容量分析法、光谱法、色谱法\n4. HPLC 的杂质检验有哪些方法。外标法、加校正因子和不加校正因子的主成分自身对照法、面积归一\n5. 酸性染料比色法的影响因素。酸碱度、酸性染料及其浓度、有机溶剂、水分的选择\n6. 含量均匀度和重量差异测定的目的是什么，两者的关系是什么，两者有什么差别。都是为了控制计量单位的均匀度，两者一般情况可相互替代互补，互斥关系\n#论述\n1. 根据题干，硫酸沙丁胺醇用什么方法检测含量？根据其性质为什么用这种方法？怎么得出来题中所给滴定度？此类药物还可以用哪些方法进行含量测定？醋酐和冰醋酸的作用？\n2. 分析方法的验证指标及意义\n#其他专业 · 药化\n选择题居然考了一个删掉的巴比妥的性质\n配伍题考维生素 ABCDE 的鉴别实验（三氯化铁、三氯化锑两次、糖反应？）\n计算题考双波长法（甲磺胺恶唑）、三点矫正法（公式了）\n综合分析给一页药典，然后对药典中每个句子出题。阿司匹林，干燥方法、为什么用中性乙醇、药品的标示量（HPLC）\n#临药 · 问答题\n1. 非水滴定的原理和条件\n2. 盐酸普萘洛尔原料药的三个鉴别实验设计（母核、水解反应、酸根性质）和含量测定实验，并简述原理\n3. 药物分析方法验证的目的，验证指标，项目\n4. 原料药和制剂的检查重点有哪些不同\n#计算题\n1. 杂质限度\n2. 利用吸光度计算药物标示百分含量\n#综合分析\n1. 复方磺胺甲恶唑片。复方制剂的特点？测溶出度还是崩解时限，为什么？为什么使用双波长及原理？\n2. 自身稀释对照法的原理。薄层色谱法的自身稀释对照法的杂质限度计算","d114_0":"#2024 年 349 回忆\n!按回忆稿整理，节选。\n#药理学 · 名词解释\n心衰、帕金森、允许反应、快动眼睡眠\n#简答\n胰岛素药理作用和不良反应\n氯丙嗪药理作用和作用机制\n受体的特点\n#论述题\n影响药物通过血脑屏障的因素\n大环内酯类抗生素药理作用、作用机制、不良反应\n#药剂学 · 名词解释\nGMP、溶出度、等渗透溶液、包合物\n#简答\nstoke's 理论延缓沉降速度的方法\n影响片剂成型的因素\n多肽蛋白质的使用途径和稳定性方法\n冷冻干燥法的定义以及制备冻干制剂的优缺点\n#处方\n研究了一个新的抗病毒药物注射剂，设计实验检测其有效期\n硝苯地平渗透泵片\n#药事法规 · 名词解释\n药事行政强制执行、有因检查、PIC/s、药品召回、药品注册\n#简答\n化学药品改良型新药的定义和分类\n基本医疗目录中药物的选择原则，医保支付方式和支付分类\n零售药品运输过程中的注意事项\n美国为加速仿制药研发与上市采取的措施\n案例分析。某药品零售企业安排职工到医院开具处方药，获得两种医疗制剂，问什么法，应该承担什么责任？\n当今社会，很多网上代购医疗制剂的热点新闻，问对代购医疗制剂加强监管的方式","p1_0_0":"#一、单项选择题\n!2022—2023 学年第一学期 · 每小题 4 分，共 36 分\n1. 极限 lim(x→0) sin(2x)/x =（　）。\n|0|1/2|2|∞\n2. 关于函数 arctan x，下列说法错误的是（　）。\n|它是有界函数|由 y = arc u 和 u = tan x 复合而成|lim(n→∞) arctan n = π/2|lim(x→∞) arctan x 不存在\n3.《庄子·天下篇》有“一尺之棰，日取其半，万世不竭。”关于这段话的理解，错误的是（　）。\n|2 天以后就取完了|蕴含了丰富的极限思想|第 10 天取了 1/2^10~ 尺|第 n 天取后剩下了 1/2^n~ 尺\n4. 已知 f(x) 在点 x = 1 处可导且 f′(1) = 2，则 lim(h→0) [f(1−h)−f(1+h)]/h =（　）。\n|4|−1|1|−4\n5. 关于 x → 0 的等价无穷小，下列说法正确的是（　）。\n|e^x~ ∼ 1 + x|1 − cos x ∼ x/2|√(1+x) − 1 ∼ x|ln(1+x) ∼ x\n6. 已知 f(x) 满足以下分段条件，它的间断点为（　）。\n>当 x \u003c 1 时，f(x) = 0。^;当 1 ≤ x \u003c 2 时，f(x) = 2x + 1。^;当 x > 2 时，f(x) = x² + 1。\n|x = 1|x = 2|x = 1 和 x = 2|没有\n7. 已知 f′(x₀) = 1，当自变量的增量 Δx → 0 时，那么 Δy − dy 是比 Δx（　）的无穷小。\n|高阶|等价|同阶但不等价|低阶\n8. 已知一个函数的微分为 (1/x) dx，那么该函数是（　）（选最佳的）。\n|ln(−x) + C|lnabs(x) + C|ln x + C|−1/x² + C\n9. 下列导数计算正确的是（　）。\n!选项见下一页","p1_1_0":"#第 9 题（续）\n9. 下列导数计算正确的是（　）。\n|(tan 2x)′ = 2 sec 2x|(arctan x²)′ = 2x/(1+x⁴)|(arcsin √x)′ = 1/[2√x · √(1−x)]|(sec(1/x))′ = (1/x²) sec(1/x) tan(1/x)\n#二、填空题\n!分值照原卷。每小题 3 分，共 32 分。\n10. 极限 lim(x→∞) (1−1/x)^x~ = ____。\n11. 函数 y = √x 在点 (4, 2) 处的切线方程为 y = ____。\n12. 已知 f(x) = sin x，那么 f^(2022)~(π/2) = ____。\n13. 极限 lim(x→0) √(1−cos²x)/x = ____。\n14. 极限 lim(x→∞) (2x + sin x)/(2x − sin x) = ____。\n15. V 和 S 分别是半径为 r 的球体积和表面积，那么 dV/dS 在 r = 2 时的值为 ____。\n16. 已知函数 f(x) 可导，F(x) = f(sin²x) + f(cos²x)，那么 F′(π/4) = ____。\n17. 已知极限 lim(x→−1) (x³−ax²−x+4)/(x+1) = b，那么 a + b = ____。\n#三、计算证明题\n!每小题 8 分，共 32 分\n18. 求极限 lim(x→∞) [x/(x²+1)] cos √x。\n19. 已知 xe^y~ + y = 1，求 x = 0 时的 y′。\n20. 已知函数 f(x) 在区间 [0,1] 上连续，且 f(0) = 0，f(1) = 1。\n>（1）如果 f(x) = x，求 x ∈ (0,1)，使得 f(x) = 1 − x。^;（2）证明至少存在一点 x ∈ (0,1)，使得 f(x) = 1 − x。\n21. 已知 x ≥ 1 时 f(x) = 2x，x \u003c 1 时 f(x) = x²。试利用导数的定义，判断 f(x) 在 x = 1 处是否可导。如果可导，求出导数的大小。如果不可导，请说明理由。","p14_0_0":"#一、单项选择题\n!2023—2024 学年第一学期 · 每小题 3 分，共 30 分\n1. 下列各项不是中国数学家的是（　）。\n|华罗庚|苏步青|熊庆来|柯西\n2. 已知 I₁ = ∫₀¹ e^x~ dx，I₂ = ∫₀¹ e^x²~ dx，I₃ = ∫₀¹ x dx，下列比较正确的是（　）。\n|I₁ \u003c I₂ \u003c I₃|I₃ \u003c I₂ \u003c I₁|I₁ \u003c I₃ \u003c I₂|I₂ \u003c I₁ \u003c I₃\n3. 极限 lim(x→0) [∫₀ˣ (e^t~−1) dt]/x² =（　）。\n|0|1/2|1|2\n4. 函数 f(x) 在区间 (a,b) 内可导，且单调增加，下列说法正确的是（　）。\n|无极值|无驻点|无拐点|f′(x) > 0\n5. 设在 (a,b) 内 f′(x) = g(x)，则下列各式一定成立的是（　）。\n|∫ g(x) dx = f(x) + C|f(x) = g(x) + C|[∫ f(x) dx]′ = [∫ g(x) dx]′|∫ f(x) dx = g(x) + C\n6. 已知 f(u) 的一个原函数为 F(u)，则 ∫ e^−x~ f(e^−x~) dx =（　）。\n|F(e^x~) + C|F(e^−x~) + C|−F(e^−x~) + C|F(e^−x~)/x + C\n7. 已知 1 ≤ x ≤ e 时 f(x) = 1/x，0 \u003c x \u003c 1 时 f(x) = e^x~，那么 ∫₀² f(x) dx =（　）。\n|e − 1 + ln 2|e + ln 2|e − 1 + 2 ln 2|e\n8. 下列各式中错误的是（　）。\n|∫ (cos x / sin²x) dx = −1/sin x + C|∫ 1/[x√(x²−1)] dx = arctan √(x²−1) + C|∫ [2x/(1+x²)] dx = ln(1+x²) + C|∫ 1/[√x(1+x)] dx = arctan √x + C\n9. 函数 f(x) 在区间 [a,b] 上连续，(a,b) 内可导，且 f(a) f(b) \u003c 0，若 ξ ∈ (a,b)，则下列说法不一定成立的是（　）。\n!选项见下一页","p14_1_0":"#第 9 题（续）\n9. 函数 f(x) 在区间 [a,b] 上连续，(a,b) 内可导，且 f(a) f(b) \u003c 0，若 ξ ∈ (a,b)，则下列说法不一定成立的是（　）。\n|f′(ξ) = 0|∫_a~^b~ f(x) dx = f(ξ)(b−a)|f′(ξ) = 0|f(b) − f(a) = f′(ξ)(b−a)\n!原卷 A、C 两项相同。\n10. 函数 f(x) = e^−x²/2~/√(2π) 的图像称为高斯曲线，关于它的描述错误的是（　）。\n|最大值为 f(0) = 1/√(2π)|(2, e^−2~/√(2π)) 是拐点|x 轴是其水平渐近线|∫ f(x) dx 存在，但不能表示为初等函数\n#二、填空题\n!每小题 3 分，共 24 分\n11. 已知 f(x) 的一个原函数为 xe^x~，那么 f′(x) = ____。\n12. 由 x = 1，x = 2，y = 0，y = 3x² 围成的图形的面积为 ____。\n13. 做一个体积为 16π 的圆柱形有盖茶杯，当底面半径为 ____，表面积最小。\n14. 如果 f(x) = ∫_0~^x²~ [sin(πt/6)/t] dt，那么 f′(1) = ____。\n15. 积分 ∫_−1~^1~ x³/[π√(4−x²)] dx = ____。\n16. 若函数 f(x) 在 [0,1] 上连续，且 m∫₀¹ x f(x²) dx = ∫₀¹ f(t) dt，m ≠ 0，则 m = ____。\n17. 函数 y = x − (3/2)x^2/3~ 的单调递减区间为 ____。\n#三、计算证明题\n!第 19 至 22 题每题 9 分，第 23 题 10 分，共 46 分\n19. 求极限 lim(x→0) [1/x − 1/(e^x~−1)]。\n20. 求积分 I = ∫₁⁴ [√x/(1+√x)] dx。\n21. 求积分 I = ∫ [(ln x)/√x] dx。\n22. 试证明不等式，当 x ∈ (0,π/2) 时，sin x > (2/π)x。\n23. 已知函数 f(x) 在区间 [0,1] 上连续，在 (0,1) 上可导，且 f(0) = f(1) = 0。\n>（1）若 f(x) = x√(1−x)，试在 (0,1) 内求一点 m，使得 f′(m) = f(m)。^;（2）证明至少存在一个点 m ∈ (0,1)，使得 f′(m) = f(m)。","d22_0":"#中药院、工学院\n!生化 23—24 第一学期期末回忆 · 前人栽树，后人乘凉\n#选择\n1. 丙酮酸羧化酶辅酶\n2. 原核生物 RNA 合成第一个氨基酸好像是。\n3. 1965 年\n4. 蚕豆病是什么缺乏什么酶\n5. CO 影响呼吸链机制\n6. 蛋白质含氮量\n7. 呼吸链的电子传递顺序\n8. 丙酮酸脱氢酶复合体的辅酶\n9. 人工牛胰岛素\n10. 别构酶曲线符不符合米氏方程\n#名词解释\n1. 丙氨酸–葡萄糖循环\n2. 糖异生\n3. 复制叉\n4. 核小体\n5. 蛋白质的变性\n6. 同工酶\n#大题\n1. 甘油三酯水解的酶，活化和所需的载体，β 氧化，软脂酸 ATP\n2. TCA 的 4 步脱氢，一步底物磷酸化，乙酰 CoA 的 ATP 的计算\n#理基、生基 · 选择\n1. 糖酵解中底物氧化磷酸化的一步\n2. 蛋白质合成终止的原因\n#简答题\n1. 蛋白质结构和功能关系（6 分），等电点计算（7 分）。\n2. 人在长期饥饿情况下体内代谢变化（20 分）。\n3. 严红高上课讲的 pKa 变化，题目纯英文。21 级的想说 1 和 3 去年也考了，1 看起来和去年题目应该完全一样，可能只改数字。3 不知道具体的但感觉可能会是去年原题或者反过来考，也都是纯英文。\n>半胱氨酸在疏水环境中 pKa 的变化，赖氨酸在负电荷环境中 pKa 的变化，组氨酸在正电荷环境中 pKa 的变化。","r72_0_0":"#2022 年第一学期药物化学期中考试题\n!回忆版 · 节选\n#一、根据结构写出药物的名字及临床用途\n1. 奥沙西泮　2. 芬乃静　3. 喷他佐辛　4. 盐酸伊托必利　5. 法莫替丁\n6. 盐酸苯海索　7. 布洛芬　8. 盐酸普萘洛尔　9. 西格列汀\n#二、根据药物名字写出结构以及临床用途\n1. 双氯芬酸钠　2. 奥美拉唑　3. 盐酸多巴酚丁胺　4. 苯巴比妥　5. 贝诺酯\n#三、单项选择题\n1. 关于去甲肾上腺素说法不正确的是（　）\n|去甲肾上腺素是内源性物质|去甲肾上腺素对 α₁ 和 α₂ 受体无选择性|去甲肾上腺素对 β₁ 和 β₂ 受体无选择性|主要临床作用是治疗周围循环衰竭\n2. 下列不属于苯二氮卓类的药物是（　）\n|地西泮|唑吡坦|三唑仑|咪达唑仑\n3. 以下属于抗帕金森病的药物是（　）\n|普拉克索|多奈哌齐|卡巴拉汀|帕罗西汀\n4. 下列属于胃动力药的是（　）\n|N 受体拮抗剂|NK₁ 受体拮抗剂|5-HT₃ 受体拮抗剂|5-HT₄ 受体拮抗剂\n5. 特非那定在体内的活性代谢物是（　）\n6. 痛风治疗药中，可通过抑制（　）活性，抑制尿酸生成。\n8. 阿托品的临床使用一般是（　）\n|左旋体|右旋体|外消旋体|内消旋体\n9. 词尾 -coxib（昔布）类药物作用于哪一个酶（　）\n|COX-1|黄嘌呤氧化酶|LOX|COX-2\n#四、名词解释\n1. 非甾体抗炎药　2. 质子泵抑制剂　3. H₁ 受体拮抗剂　4. 乙酰胆碱酯酶抑制剂\n#五、大题\n1. 药物化学的主要任务是什么？在发现阶段和研究阶段的具体研究内容是什么？\n2. 为什么要在地西泮上并入一个三氮唑（地西泮的结构改造和构效关系）？\n3. 抗精神病药物的分类，举出三类各自代表性药物，并简述为什么这类药物有锥体外系副作用。\n4. 为什么要研发环氧酶-2 抑制剂？以及研究这种抑制剂的安全问题是什么？简述其原因？","r72_1_0":"#五、大题（续）\n5. 吗啡的性质、改造位点以及改造位点的药物举例\n6. 简述什么是合理药物设计？西咪替丁的开发中怎么体现合理药物设计？\n7. 写出降糖药的分类，以及代表药物的通用名\n8. 肾上腺素和麻黄碱的结构差异，以及麻黄碱为什么作用效果弱，作用时间长，可以口服","d62_0":"#临床医学概论\n!2016.6.21 · 本页为当年回忆，题目不全。\n#一、填空\n1. SARS 农村（　）天，城镇（　）天上报\n2. 消化性溃疡的并发症\n#二、选择\n#三、简答\n#四、论述\n!原稿注明题型可能有混淆。\n1. 流感的诊断\n2. 甲亢的手术指征和风险\n3. 原发性酸碱失衡的类型\n4. 外科三大问题\n5. 肿瘤的同型性和异型性\n6. 慢性左心衰的临床表现\n7. 结核病的化学治疗方法","d67_0":"#药剂学\n!共四道题\n1. 简述辅料的作用及其功能化指标的意义，举例说明。\n2. 举例（三个）复杂口服液体制剂的处方特点。\n3. 智能化工程在制剂生产中有哪些意义？AI 人工智能与智能化工程有什么区别，对制剂生产有什么意义？\n4. 简述 3D 打印的关键技术，与传统制剂相比 3D 打印有哪些特点？","d69_0":"#药物分析\n!2016.6.27 · 计算题涉及杂质限度和百分含量（原料药）以及标示量的百分含量（制剂）。\n#一、名解\n!2 × 5\n有关物质、生物制品、恒重、药品标准\n#二、选择（单选、配伍）\n#三、简答\n1. 体内样品液相萃取的改进方面，固相萃取较液相萃取的优点\n2. 阿司匹林中游离水杨酸的检查方法，主要条件，杂质限量的计算原理\n3. 色谱系统适应性指标\n4. 某注射液的含量计算（标示量）\n5. 列举五个分析方法验证的内容并解释其含义\n6. 具体例子杂质限度计算（主要杂质、单个杂质、总杂质）\n7. 具体例子（内标物正 32 烷）校正因子含义？为何要测？如何计算？维 C 的含量\n8. 滴定法测阿司匹林的百分标示量","d92_0":"#药理学\n!2016.7.1 · 回忆版\n#问答题\n!5 × 6（其实就是名解）\n反向激动剂、水杨酸反应、有效不应期、多药耐药性、胰岛素抵抗、肾上腺作用的翻转\n#论述题\n!10 × 3\n1. 氯丙嗪引起帕金森综合征的机制和对策\n2. 洋地黄的正性肌力作用机制和特点\n3. 抗菌药耐药性的原理和合理使用抗菌药的原则","d80_0":"#药代动\n!2023—2024 第一学期期末\n#计算\n给 AUMC、AUC，要求计算清除率、MRT 和 Vss。\n#简答\n1. 需要 TDM 的药物特征\n2. 采样点设置和原则\n3. 药物代谢两相，主要酶系，药物代谢造成的影响\n4. 非房室模型优缺点\n#论述\n1. 设计三种生物等效性临床研究实验方案，有什么差异，适用范围\n2. 从 ADME 老年人给药药代动\n#名词解释\n1. 清除率\n2. Bioavailability\n3. 物料平衡\n4. PM（poor metabolizer）\n5. 生物等效性\n#填空\n#选择\n以下哪个是一相代谢\n小孩子药代动功能特征\n一期临床下列说法哪些正确\n从药物吸收、分布、代谢、排泄方面来分析老年人药物代谢的能力","d81_0":"#药品包装学\n!2023—2024 第一学期期末\n#名解\n1. 药品包装\n2. 水蒸气渗透系数\n3. 药品包装机械\n#选择\n#配伍\n!原稿未记下前两题题干。\n3. 药品包装机械的工作程序（PPT 原图）\n#问答\n1. 药品包装的保护性体现在哪些方面\n2. 退火的过程和注意事项\n3. 泡罩包装的原理\n4. 粉针剂的生产程序\n5. 氯化钠注射用瓶生产中用到的机械\n#论述\n1. 药品包装造型设计概念\n2. 给了一种包装，分析结构、材料、材料的特性","d112_0":"#生药学\n!2016.6.29 · 回忆版\n#一、填空\n!1 × 10\n1. 真实性鉴定包括（3 空）\n2. 给拉丁名写中文名，大黄？麝香？\n3. 新修本草经？\n4.《美国药典/处方集》英文名（　）\n5. 异黄酮与雌激素相似，又称（植物雌激素）\n6. 具有云锦纹的生药（　）\n#二、选择\n!1 × 10\n#三、判断\n!2 × 10\n#四、简答\n!5 × 6\n1. 金银花（给的拉丁名）的基原，化学成分，药理作用和功效\n2. 连线题（利血平、石杉碱甲、大青叶、斑蝥素……）\n3. 影响生药质量的因素\n4. 人参、三七（给的都拉丁名）的产地，含量测定的成分指标，功效\n5. 麻黄、黄连、丹参的用药部位，有效成分，药理作用\n6. 松贝的性状\n#五、论述\n!10 × 3\n1. 如何开发利用某濒危物种的生药资源\n2. 天麻如何鉴别\n3. 给蒽醌的结构，列举两个含有蒽醌成分的生药，两种鉴别含量测定的方法，其活性","d23_0":"#2023 年 6 月生化期末（药学院）\n!回忆版。判断题、选择题未记录题干。\n#名词解释\n1. 增色效应\n2. 氧化磷酸化\n3. 乳酸循环\n4. 顺式作用原件\n5. 核苷酸从头合成\n6. 分子伴侣\n#完成反应式\n1. 糖原到葡萄糖再到丙酮酸过程净产生多少分子 ATP？\n2. 赖氨酸等电点\n3. 脂肪酸 β 氧化两个脱氢过程\n4. 氨甲酰磷酸合成酶 1、2 的反应式\n5.〔原稿留空〕\n6. 甲硫氨酸循环\n#简答题\n1. 氨基酸与蛋白质结构，蛋白质一级结构推断\n2. 酶的可逆抑制，磺胺药抗菌机制\n3. 简述脂肪酸合成过程，脂肪酸合成和分解不完全可逆，分析两者异同\n4. DNA 聚合酶 1 和 3 的作用\n5.（附加）解释熊猫只吃竹子为什么还胖","d26_0":"#人解期末题目回忆录\n#名解\n阈电位、内因子、旁分泌、红细胞可塑变形性\n渗透性利尿、下丘脑合成垂体释放的激素\n牵涉痛、离体实验、辐射散热、单纯扩散、心肌工作细胞\n#填空题\n感光物质\n女性促性腺激素释放激素作用于垂体，垂体释放的激素\n交感神经兴奋，瞳孔、支气管\n人体四大组织\n细胞外液的组成\n血浆胶体渗透压的影响因素\n血浆粘滞性\n#简答题\n结合 Na⁺ 离子通道简述神经细胞和心肌细胞兴奋性的周期性变化\n动脉血压形成机制和影响因素\n什么是突触后抑制，什么是抑制性突触后电位和产生机制。什么是传入性侧支抑制，其生理功能是什么\n外髓渗透压梯度和内髓渗透压梯度形成机制\n什么是牵张反射，牵张反射的两种表现形式\n在呼吸过程中，增大无效腔会导致呼吸怎么变化以及变化的原因\n简述胰岛素和胰高血糖素的分泌调节\n#生基\n神经细胞和心肌细胞的兴奋性以及钠离子通道\n肺牵张反射和延长无效腔\n内外髓渗透梯度形成\n抑制性突触后电位、突触后抑制、侧支传入抑制和意义\n甲状腺激素分级调节\n动脉血压形成和影响因素","d78_0":"#药物化学期末\n!2023—2024 第一学期\n#认结构\n奥司他韦、硝酸异山梨酯、环磷酰胺、利奈唑胺、氨氯地平、头孢克肟、卡托普利、福美斯坦\n氯贝丁酯、布替萘芬（了解）\n#写结构\n己烯雌酚、环丙沙星、顺铂、硝酸甘油、齐多夫定\n#名解\n1. 构效关系\n2. 生物电子等排体\n3. 羟甲戊二酰还原酶抑制剂\n4. β 内酰胺酶抑制剂\n5. 类药性五原则\n#简答\n1. 抗高血压药的分类\n2. 抗病毒药的设计原理，举一例说明（没直接说代谢拮抗，让写出来）\n3. 青霉素为什么不耐酸碱酶，如何改造（耐酸耐酶广谱）\n4. 糖皮质激素构效关系\n5. 甲磺酸伊马替尼的结构，临床作用，特点，作用机制\n#合成\n吉非罗齐、氯丙嗪、雷尼替丁","d64_0":"#药剂（23-24 第一学期）\n!（记得的就分享分享呗）\n#名词解释\n1. 药典和 GCP\n2. 气雾剂和粉雾\n3. 脂质体和胶束（英文）\n4. 迟释制剂和控释制剂\n5. CMC 和 HLB\n6. 控释制剂和肠溶制剂（英文）\n#处方分析\n1. 吲哚美辛肠溶片（还有肠溶包衣液的制备）\n2. 油包水型乳剂（鞣酸）\n#填空\n1. 经皮给药制剂的粘度参数三个\n2. 乳剂按分散相大小分类三个，静脉注射乳剂属于哪一类\n3. 固体分散相的三个分类（固体溶液，简单低共融 balabala）\n4. 多晶型分类\n5. 栓剂定义，基质分类\n#简答题\n1. 热源的特点和消除方法\n2. N-W 方程及参数含义（？），结合方程叙述制备缓释制剂的思路\n3. 3 缓控释制剂的原理和特点 制备要点\n4. 靶向制剂的定义分类制备要点\n#药化专业\n名词解释\n>肠溶制剂，药典，GCP，溶出度，脂质体，HLB\n处方\n>阿昔洛韦软膏、阿莫西林分散片\n简答\n1. 药剂学任务和研究内容\n2. 固体分散体的优点和鉴定方法\n3. 制粒（干湿）\n4. 研究药物稳定性的目的，加速实验方法和目的\n#生基 · 2023 年药剂期末考试\n名解\n>药典、药用辅料、HBL、粉雾剂、注射剂、GCP、溶出度、肠溶制剂、脂质体、\n单选\n>关于 CRH 错误的是\n|CRH 是水溶性药物的固有属性|CRH 越大药物越容易溶于水\n以下不是固体分散体的特点（载药量大）\n可作为油包水型乳化剂的是（tween80）\n紫杉醇胶束溶液属于什么类型的靶向制剂\n处方分析\n>阿斯匹林分散片（低聚羟丙基纤维素 淀粉 微晶纤维素 阿斯帕坦\n>乳膏（乳化剂为十二烷基硫酸钠）\n多选\n3、以下属于非均相液体制剂的是（胃蛋白酶合剂、混悬剂等等）\n4、制剂中能提高药物稳定性的方法\n5、靶向制剂的质量检测指标\n药剂学的宗旨和主要任务\n制粒的目的，简要描述各种制粒工艺\n固体分散体的优点以及鉴别方法\n#理基\n名词解释\n>药剂学和 DDS^;HLB 和 CMC^;微囊和脂质体^;混悬剂和滴丸剂^;溶出和漏槽条件\n选择考到的\n>氮酮的特点 固体分散系统特点 置换价计算 肠溶包衣的辅料（问辅料不是问的包衣材料）软膏基质 冷冻干燥法特点（多） 液体制剂判断哪个是非均相（多）\n1. 列举甘油在四种剂型中发挥的作用\n2. 生物稳定性定义和稳定性试验内容\n3. 粉雾剂定义 在肺部吸收的影响因素 与注射疫苗相比有怎么样的前景（应用于新冠）\n4. 栓剂吸收的影响因素 与口服制剂特点对比\n5. 12-24h 半衰期药物释放的原理（应该就是缓控释五个原理）\n#药剂学研一\n!四个大题\n1. 简述辅料的作用及其功能化指标的意义，举例说明\n2. 举例（三个）复杂口服液体制剂的处方特点\n3. 智能化工程在制剂生产中有哪些意义？AI 人工智能与智能化工程有什么区别，对制剂生产有什么意义？\n4. 简述 3D 打印的关键技术，与传统制剂相比 3D 打印有哪些特点","d89_0":"#微生物学 23 年\n!简答题\n1. 链霉菌属哪种微生物，简述其菌丝体与生活史特点\n2. 为什么亚硝酸致癌，写出相关机制。\n3. 简要描述 dsDNA 的增殖过程\n4. 绘制生长曲线，并简述对实践的指导意义\n5. 鞭毛定义是什么，如何观察（用什么办法）eg. 支原体肺炎\n6. 微生物的增殖方式有哪些\n7. 为什么青霉素对支原体无效，请列举其他机制的抗生素\n8. 荚膜定义及作用\n9. 决定流感病毒的两种糖蛋白分别是\n10. 以 RNA 为例，简述病毒增殖的一般过程，根据核酸基因组类型和合成方法能将病毒分为哪些类型\n11. 比较人工主动免疫和人工被动免疫的区别","d90_0":"#微生物学与免疫学 2016.6.23 难度***\n!回忆版 · 节选\n#三 纠错题\n12 个错细菌结构图，流感病毒结构图，IgG 结构图，大肠杆菌结构图\n#五 简答论述\n1 青霉素 1 型超敏反应过程\n2 病毒的特点\n3 微生物生长曲线和应用\n4 类/内/外/抗毒素定义和区分？\n5 活化 T 细胞的过程\n6 人工诱变剂的例子和机制\n5 什么是抗生素？\n!末题编号按原稿保留。","d91_0":"#微生物（不考免疫版）23-24 第一学期\n!简答题\n1. 链霉菌属哪种微生物，菌丝体，生活史\n2. 为什么亚硝酸致癌（突变那块）\n3. ds DNA 增殖过程\n4. 生长曲线绘制，对实践的指导意义\n5. 鞭毛定义，如何观察\n材料：支原体肺炎\n微生物的增殖方式\n为什么青霉素对支原体无效，列举其他机制的抗生素\n荚膜定义及作用\n决定流感病毒的两种糖蛋白","r41_0_0":"#中国药科大学数理统计期中试卷\n!2019-2020 学年第二学期\n#一、选择题\n!每小题 3 分，共 30 分。 从 A、B、C、D 四个选项中选择一个正确答案填入空格中。\n1. 若各个变量值都扩大 2 倍，而频数都减少为原来的 1/3，则均值（　）\n|扩大 2 倍|减少 1/3|不变|不能预期均值的变化\n2. 设 A, B 为随机事件，若 P(A)=P(B)>0.5，则（　）\n|A, B 互斥|A, B 不互斥|A, B 相互独立|A, B 不独立\n3. 已知 P(AB)=0，则以下正确的是（　）\n|A 与 B 相互独立|A 与 B 互不相容|P(A)=0 或 P(B)=0|P(A−B)=P(A)\n4. 设随机变量 X ∼ B(2, p), Y ∼ B(3, p)，若 P(X ≥ 1)=5/9，则 P(Y ≥ 1)=（　）\n|19/27|9/27|1/20|2/3\n5. 设随机变量 X 可取无穷多个值 0, 1, 2, …，其概率分布为\n>P(X = k) = (3^k~/k!) e^−3~，k = 0, 1, 2, …\n则下式成立的是（　）\n|E(X) = D(X) = 3|E(X) = D(X) = 1/3|E(X) = 3，D(X) = 1/3|E(X) = 1/3，D(X) = 9","r41_1_0":"#一、选择题（续）\n6. 已知随机变量 X 服从区间 [5, 10] 上的均匀分布，则（　）\n|P(X² \u003c 9) = 0.3|P(X² \u003c 9) = 0.17|P(X² \u003c 9) = 0|“X=7” 是不可能事件\n7. 已知随机变量 X 和 Y 服从标准正态分布，则以下选项一定正确的是（　）\n|X + Y 服从正态分布|X² + Y² 服从卡方分布|X² 和 Y² 均服从卡方分布|X²/Y² 服从 F 分布\n8. 有 m 个球，随机地放在 n 个盒子中（m ≤ n，且每个大盒子可容纳所有小球），则某指定的 m 个盒子中各有一球的概率为（　）\n|m! / n^m~|C_n~^m~ m / n^m~|n! / m^n~|C_n~^m~ n! / m^n~\n9. 设 (X₁, X₂, …, Xₙ) 为总体 N(μ, σ²) 的一个样本，X̄ 和 S² 分别为样本均值和样本方差，则下列结论中不正确的是（　）\n|(X̄ − μ)/(S/√n) ∼ t(n−1)|(X̄ − μ)/σ ∼ N(0,1)|Σᵢ₌₁ⁿ (Xᵢ − μ)²/σ² ∼ χ²(n)|Σᵢ₌₁ⁿ (Xᵢ − X̄)²/σ² ∼ χ²(n−1)\n10. 设随机变量 X ∼ N(0,1)，对给定的 α ∈ (0,1)，数 u_α~ 满足 P(X > u_α~) = α。若 P(|X| \u003c x) = α，则 x 等于（　）\n|u_α/2~|u_1−α/2~|u_(1−α)/2~|u_1−α~\n#二、填空题\n!每小题 4 分，共 40 分\n1. 比较身高和体重两组数据变异度大小宜采用________。\n2. 设 A, B 为随机事件，P(A) + P(B) = 0.7, P(AB) = 0.3，则 P(AB̄) + P(ĀB) = ________。\n3. 已知连续随机变量 X 的概率密度函数为 f(x) = (1/√π) e^−x²+2x−1~，则 X 的数学期望和方差分别为________。","r41_2_0":"#二、填空题（续）\n!文字节选，沿用原题号。\n6. 设 X₁, X₂, …, X₆ 为总体 X ∼ N(0,1) 的一个样本，Y = (X₁ + X₂)² + (X₃ + X₄)² + (X₅ + X₆)²，如果 cY 服从 χ² 分布，则 c = ________。\n7. 设总体 X ∼ N(52,6.3²)，从总体中取容量为 36 的样本，样本均值为 X̄，则 P(50.8 \u003c X̄ \u003c 53.8) = ________。\n8. 设事件 A, B 仅发生一个的概率为 0.3，且 P(A) + P(B) = 0.5，则 A, B 至少有一个不发生的概率为________。\n9. 设 X₁, …, Xₙ 和 Y₁, …, Yₙ 分别来自于两个相互独立的正态总体 N(μ₁,σ²) 和 N(μ₂,σ²)，S₁² 和 S₂² 分别为两个样本方差，则统计量 (n−1)(S₁² + S₂²)/σ² 服从的分布是________。（写明分布的参数）\n10. 将一颗匀质的骰子在相同条件下重复投掷 60 次。如果随机变量 X 表示在 60 次投掷中的点数之和，那么 E(X) = ________。\n#三、计算题\n!每小题 10 分，共 30 分\n1. Pfeffer 等人最近提供了阿尔茨海默病发病率的估计，估计结果见下表。\n>假设从同一个社区随机选取了彼此不相关的三位老人，一位 77 岁男性、一位 76 岁女性和一位 82 岁女性。\n!见下一页表格。","r41_3_0":"#计算题 1 · 阿尔茨海默病的患病率\n!每百人中的患病数\n&年龄组/男性/女性|65–69/1.6/0|70–74/0/2.2|75–79/4.9/2.3|80–84/8.6/7.8|85+/35/27.9\n(1) 至少有一名女性患有阿尔茨海默病的概率是多少？\n(2) 三人中至少有一人有阿尔茨海默病的概率是多少？\n(3) 假设我们知道这三个人中只有一个患有阿尔茨海默病，但是我们不知道是哪一个，患者为女性的条件概率是多少？","r41_4_0":"#三、计算题（续）\n2. 设 X 的分布函数为\n>F(x) = A(1 − e^−x~)，x ≥ 0^;F(x) = 0，x \u003c 0\n求：(1) 常数 A；(2) P(1 ≤ X ≤ 3)；(3) 密度函数 f(x)；(4) E(X)。\n3. 将一个温度调节器（恒温器）设置为 d ℃，并放入一个装有液体的容器中，这样液体的温度 X 服从正态分布 X ∼ N(d, 0.5²)。\n>(1) 假设 d = 90，计算液体温度不超过 89 度的概率。\n>(2) 如果液体温度至少为 80℃ 的概率不低于 0.99，那么 d 至少应为多少？\n>(Φ(2) = 0.9773, Φ(2.33) = 0.99)","r41_5_0":"#附录\nu_0.025~ = 1.96，u_0.05~ = 1.65，t_0.025~(7) = 2.36，t_0.025~(8) = 2.306\nχ²_0.05~(24) = 36.42，χ²_0.025~(24) = 39.36，χ²_0.975~(24) = 12.4\nF_0.025~(8,8) = 4.43，F_0.05~(8,8) = 3.44，t_0.025~(16) = 2.12，t_0.025~(17) = 2.11\nt_0.025~(18) = 2.10\nΦ(1.96) = 0.975，Φ(1.71) = 0.956，Φ(1.14) = 0.873","r41_6_0":"#2020 数理统计期中试卷的答案解析\n选择题第 1 题的解析\n>设原来的各个变量值分别为 x₁，x₂，…，xₘ，对应的频数分别为 k₁，k₂，…，kₘ。经过变换，各个变量值分别变为 3x₁，3x₂，…，3xₘ，对应的频数分别变为 k₁/3，k₂/3，…，kₘ/3。记原来的均值为 x̄，变换后的均值为 ȳ。\n>ȳ = [(k₁/3)·3x₁ + … + (kₘ/3)·3xₘ] / (k₁/3 + … + kₘ/3)^;= 3(k₁x₁ + … + kₘxₘ) / (k₁ + … + kₘ)^;= 3x̄。\n>即均值变为原来的 3 倍或均值扩大了两倍，故选 A。\n选择题第 2 题的解析\n>因为 P(A)=P(B)>0.5，且 P(A+B)≤1，所以 P(AB)=P(A)+P(B)−P(A+B)>0.5+0.5−1=0，必有 AB≠∅，故选 B。\n选择题第 3 题的解析\n>因为 P(AB)=0，所以 P(A−B)=P(A)−P(AB)=P(A)，故选 D。\n>注：P(AB) = 0 有可能 AB ≠ ∅，也有可能 P(A) > 0，P(B) > 0。例如 X ∼ U(0,2)，A = {0≤X≤1}，B = {1≤X≤2}，有 P(AB) = 0，P(A) = P(B) = 1/2，AB = {X=1} ≠ ∅。\n选择题第 4 题的解析\n>因为 X ∼ B(2,p)，P(X≥1) = 5/9，所以 1−(1−p)² = 5/9。结合 0 \u003c p \u003c 1，得 p = 1/3。因为 Y ∼ B(3,p)，所以 P(Y≥1) = 1−P(Y=0) = 1−(1−p)³ = 19/27，故选 A。\n选择题第 5 题的解析\n>由题意知 X 服从 λ=3 的泊松分布，所以 E(X)=D(X)=λ=3，故选 A。\n选择题第 6 题的解析\n>因为 X 服从区间 [5,10] 上的均匀分布，所以 P(X²\u003c9)=P(−3\u003cX\u003c3)=0（因为 (−3,3)∩[5,10]=∅），故选 C。\n>注：由于 7 属于 [5,10]，所以“X=7”是可能发生的事件。\n选择题第 7 题的解析\n>因为随机变量 X 和 Y 服从标准正态分布，所以由卡方分布的定义知，X² ∼ χ²(1), Y² ∼ χ²(1)，故选 C。由于没有变量相互独立的条件，故其他选项不一定成立。\n选择题第 8 题的解析\n>因为 m 个球随机地放在 n 个盒子中（m ≤ n，且每个大盒子可容纳所有小球）总共有 n^m~ 种放法，每一种放法都是等可能的，且某指定的 m 个盒子中各有一球有 m! 种放法，所以某指定的 m 个盒子中各有一球的概率为 m! / n^m~，故选 A。\n选择题第 9 题的解析\n>由题意知，X̄ ∼ N(μ, σ²/n)，所以 (X̄−μ)/√(σ²/n) = √n·(X̄−μ)/σ ∼ N(0,1)，故选 B。\n选择题第 10 题的解析\n>由 X ∼ N(0,1), P(|X| \u003c x) = α，得 P(X > x) = (1−α)/2，所以 x = u_(1−α)/2~，故选 C。\n#填空题第 1 题的解析\n比较身高和体重这两组量纲不同的数据，宜采用变异系数。\n!原解析将题干中的“身高”写作“身体”。","r41_7_0":"#填空题解析（续）\n第 2 题\n>P((A+B)−AB) = P(A+B)−P(AB) = P(A)+P(B)−2P(AB) = 0.1。\n第 3 题\n>f(x) = [1 / (√(2π)·√(1/2))] exp[−(x−1)² / (2×1/2)]，是正态随机变量 X 的密度函数，其中 μ = 1，σ² = 1/2。\n>所以 E(X) = μ = 1，D(X) = σ² = 1/2。\n第 6 题\n>由 X₁，X₂，…，X₆ 为总体 X ∼ N(0,1) 的一个样本，知\n>(X₁+X₂−0)/√2 ∼ N(0,1)，^;(X₃+X₄−0)/√2 ∼ N(0,1)，^;(X₅+X₆−0)/√2 ∼ N(0,1)。\n>且这三个随机变量相互独立，所以\n>(X₁+X₂)²/2 + (X₃+X₄)²/2 + (X₅+X₆)²/2 = Y/2 ∼ χ²(3)，故 c = 1/2。\n第 7 题\n>P(50.8 \u003c X̄ \u003c 53.8)^;= Φ[(53.8−52)/√(6.3²/36)] − Φ[(50.8−52)/√(6.3²/36)]^;= Φ(1.71) − Φ(−1.14)^;= Φ(1.71) + Φ(1.14) − 1^;= 0.956 + 0.873 − 1 = 0.829。\n第 8 题\n>P((A+B)−AB) = P(A)+P(B)−2P(AB) = 0.3，P(A)+P(B) = 0.5，得 P(AB) = 0.1，故所求的概率为 1−P(AB) = 0.9。\n第 9 题\n>因为 (n−1)S₁²/σ² ∼ χ²(n−1)，(n−1)S₂²/σ² ∼ χ²(n−1)，且这两个随机变量相互独立，所以\n>(n−1)(S₁²+S₂²)/σ² ∼ χ²((n−1)+(n−1)) = χ²(2n−2)。\n第 10 题\n>设 Xᵢ 为第 i 次掷中的点数，有 E(X₁)=E(X₂)=⋯=E(X₆₀)，则 E(X)=E(X₁+X₂+⋯+X₆₀)=E(X₁)+E(X₂)+⋯+E(X₆₀)=60E(X₁)=210。\n>注：E(X₁) = 1 × 1/6 + 2 × 1/6 + ⋯ + 6 × 1/6 = 7/2。","r41_8_0":"#计算题第 1 题的解析\n设事件 A 为这位 77 岁男性患阿尔茨海默病，事件 B 为这位 76 岁女性患阿尔茨海默病，事件 C 为这位 82 岁女性患阿尔茨海默病，则由题意知事件 A、B、C 相互独立，且 P(A)=0.049，P(B)=0.023，P(C)=0.078。\n(1) 至少有一名女性患有阿尔茨海默病的概率是\n>P(B+C) = 1−(1−P(B))(1−P(C))^;= 0.099206 ≈ 0.099。\n>或 P(B+C) = P(B)+P(C)−P(BC)^;= P(B)+P(C)−P(B)P(C)^;= 0.099206 ≈ 0.099。\n(2) 三人中至少有一人患有阿尔茨海默病的概率是\n>P(A+B+C) = 1−(1−P(A))(1−P(B))(1−P(C))^;= 0.1426945171 ≈ 0.143。\n(3) 因为三人中只有一个人患有阿尔茨海默病的概率是\n>P(A)(1−P(B))(1−P(C))^;+ (1−P(A))P(B)(1−P(C))^;+ (1−P(A))(1−P(B))P(C)^;= 0.136777718\n>所以患者是女性的条件概率是\n>[(1−P(A))P(B)(1−P(C)) + (1−P(A))(1−P(B))P(C)] / 0.136777718 ≈ 0.673。\n>或者是 1 − P(A)(1−P(B))(1−P(C)) / 0.136777718 ≈ 0.673。\n!复核　第（2）问原解析写作 0.1426945171，按题给数据计算为 0.143344906，保留三位小数仍为 0.143。第（3）问原解析写作 0.673，按题给数据复算为 0.092638812 ÷ 0.136777718 ≈ 0.677。\n#计算题第 2 题的解析\n(1) 由 F(+∞) = lim_x→+∞~ F(x) = 1，得 A = 1。\n(2) P(1≤X≤3) = F(3)−F(1−0)^;= F(3)−F(1)^;= (1−e⁻³)−(1−e⁻¹)^;= e⁻¹−e⁻³（或 ≈ 0.318）。\n(3) 当 x > 0 时，f(x) = F′(x) = e⁻ˣ。当 x \u003c 0 时，f(x) = F′(x) = 0。F(x) 在 x = 0 处不可导（F′₋(0) = 0，F′₊(0) = 1），所以\n>f(x) = e⁻ˣ（x ≥ 0），f(x) = 0（x \u003c 0）。^;或 f(x) = e⁻ˣ（x > 0），f(x) = 0（x ≤ 0）。\n>注：当 F(x) 在 x = 0 处不可导时，f(0) 的值在理论上可取任意非负实数，实际计算时就近取值。\n(4) 方法一　因为 X 服从 λ=1 的指数分布，所以 E(X) = 1/λ = 1。\n>方法二　E(X) = ∫_−∞~^+∞~ xf(x) dx^;= ∫_0~^+∞~ xe⁻ˣ dx^;= [−xe⁻ˣ − e⁻ˣ]_0~^+∞~ = 1。\n#计算题第 3 题的解析\n(1) 因为液体的温度 X 有 X ∼ N(d,0.5²)，且 d = 90，所以液体温度不超过 89 度的概率为\n>P(X ≤ 89) = Φ[(89−90)/0.5]^;= 1−Φ(2) = 1−0.9773 = 0.0227。\n(2) 因为液体温度至少为 80℃ 的概率不低于 0.99。\n>所以 P(X ≥ 80) = 1−Φ[(80−d)/0.5] ≥ 0.99，即有 Φ[(80−d)/0.5] ≤ 0.01。\n>又因为 Φ(−2.33) = 1−Φ(2.33) = 0.01，且 Φ(x) 是单调增加函数，所以 (80−d)/0.5 ≤ −2.33，即 d ≥ 81.165，故 d 至少应为 81.165。","r71_0_0":"#中国药科大学　药物分析期末试卷（A 卷）\n!2021-2022 学年第一学期　药物制剂专业及卓工班\n#一、单项选择题\n!每小题 1 分，共 25 分。从 A、B、C、D 四个选项中选择一个正确答案填入空格中。\n1. 中国药典主要内容包括（　）\n|正文、含量测定、索引|凡例、制剂、原料|凡例、正文、附录、索引|前言、正文、附录\n2. 在用古蔡法检查砷盐时，导气管塞入醋酸铅棉花的目的是（　）\n|除去 I₂|除去 H₂S|除去 AsH₃|除去 SbH₃\n3. 硫酸普拉睾酮钠中硫酸盐检查的意义（　）\n|考察对有效物质的影响|考察对药物疗效有不利影响的杂质|考察对人体健康有害的物质|可以考核生产工艺是否正常和反映药物的纯度水平\n4. 药品检验工作的基本程序是（　）\n|取样、含量测定、检查|检查、鉴别、含量测定、写出报告|取样、鉴别、检查、含量测定、写出报告|鉴别、检查、写出报告","r71_1_0":"#一、单项选择题（续）\n5. 按药典规定，精密标定的滴定液（如氢氧化钠及其浓度）正确表示为（　）\n|氢氧化钠滴定液(0.1520M)|氢氧化钠滴定液(0.1524mol/L)|氢氧化钠滴定液(0.1520M/L)|0.1520M 氢氧化钠滴定液\n6. ChP2015 青蒿素的鉴别，取本品约 5mg，加无水乙醇 0.5ml 溶解后，加碘化钾试液 0.4ml，稀硫酸 2.5ml 与淀粉指示液 4 滴，立即呈紫色，是因为（　）\n|青蒿素结构中不含苯环|青蒿素具有内酯结构|青蒿素是具有过氧桥的化合物|青蒿素具有旋光性\n7. Chp2015 硫酸奎宁的含量测定采用非水溶液滴定法，用高氯酸滴定液进行滴定，硫酸奎宁与高氯酸滴定液的反应摩尔比为（　）\n|1:1|1:2|1:3|1:4\n8. 下列说法中错误的是（　）\n|硫酸奎宁采用绿奎宁反应鉴别。|盐酸氯丙嗪采用加硝酸显色进行鉴别。|巴比妥的鉴别实验中，加入氢氧化钠和醋酸铅，生成白色沉淀，加热后，沉淀变成黑色。|巴比妥的鉴别实验，加吡啶溶解后，加铜吡啶试液，即显紫色或生成紫色沉淀。\n9. 下列药物会发生光歧化作用的是（　）\n|葡萄糖|盐酸普鲁卡因|硝苯地平|维生素 C\n10. 拟肾上腺素类药物中特殊杂质酮体的检查方法，所利用的性质是（　）\n|酮体的 IR 吸收与主药有较大区别|酮体的 UV 吸收与主药有较大区别|酮体的还原性与主药有较大区别|酮体的酸碱性与主药有较大区别\n11. 下列化合物中酸性最强的是（　）\n|水杨酸|苯甲酸|苯酚|阿司匹林\n12. 下列哪个性质不是硝苯地平所具有的（　）\n|光歧化反应|二氢吡啶还原性|硝基氧化性|酚羟基显色","r71_2_0":"#一、单项选择题（续）\n13. 阿司匹林与碳酸钠试液加热水解，再加过量稀硫酸酸化后，则生成白色沉淀，并发出醋酸的臭气，其中白色沉淀是（　）\n|阿司匹林|阿司匹林钠盐|水杨酸|水杨酸钠\n14. 采用直接酸碱滴定法测定药物含量时，常选用“中性”溶剂溶解供试品，所谓“中性”指的是（　）\n|对所选用的指示剂显中性|pH 等于 7|除去酸性杂质|对酚酞显中性\n15. 下列哪个药物可以用与苯肼缩合反应来进行鉴别实验（　）\n|酮洛芬|阿司匹林|吡罗昔康|美洛昔康\n16. 关于酸性染料比色法，下列说法中错误的是（　）\n|常用的离子对试剂可以替代酸性染料比色法中的酸性染料，与弱碱性化合物形成离子对以供检测|酸性染料要能尽可能少的溶解在有机试剂中|适宜的水相的 pH 对于酸性染料比色法和离子对色谱法而言都非常重要|与被测物的紫外吸收相比，有色离子对的吸收光谱明显红移\n17. 下列药物的碱性溶液，加入铁氰化钾后，显蓝色荧光的是（　）\n|维生素 A|维生素 B₁|硫酸奎宁|阿司匹林\n18. 下列关于维生素 A 三点校正法的描述，不正确的是（　）\n|三点校正是为了消除其他组分对吸光度测定的干扰|当三点校正无法消除干扰时，应采用皂化或色谱方法除去干扰再测定|方法的前提之一杂质在 310-340nm 光吸收为线性且逐渐减小|为避免本品光降解，应配制后立即测定\n19. 下列药物与亚硝基铁氰化钠反应显蓝色的是（　）\n|黄体酮|氢化可的松|左炔诺孕酮|雌二醇\n20. 四氮唑比色法可以用于下列哪个药物的含量测定（　）\n|甲睾酮|氢化可的松|炔雌醇|黄体酮\n21. 可发生麦芽酚反应的药物是（　）\n|庆大霉素|头孢呋辛酯|链霉素|青霉素\n22. 下列药物中需要进行光学杂质控制的是（　）\n|磺胺甲噁唑|阿司匹林|对乙酰氨基酚|左氧氟沙星","r71_3_0":"#一、单项选择题（续）\n23. 四环素在酸性条件下的降解产物是（　）\n|差向四环素|脱水四环素|异四环素|去甲氧四环素\n24. 下列对原料药及制剂分析描述不正确的是（　）\n|原料药鉴别试验较多|药物制剂需进行剂型检查|原料药含量测定无需预处理|原料药和制剂的含量表示方法相同\n25. 当注射剂中有抗氧剂亚硫酸钠时，不会被干扰的方法是（　）\n|碘量法|铈量法|紫外分光光度法|亚硝酸钠法\n#二、配伍选择题\n!选择一个正确答案填入空格中，每题 5 分。\n1. 请选出下列药物中杂质检查所采用的色谱分离或检测条件：\n>地塞米松磷酸钠中的残留溶剂检查（　）\n>头孢呋辛酯的有关物质和异构体检查（　）\n>左氧氟沙星中右氧氟沙星的检查（　）\n>庆大霉素中庆大霉素 C 组分的检查（　）\n>青霉素中高分子杂质的检查（　）\n|反相液相色谱法-紫外检测|气相色谱法|反相液相色谱法-蒸发光散射检测|分子排阻色谱法|反相液相色谱法-配基交换型手性添加剂","r71_4_0":"#三、简答题\n!每小题 5 分，共 35 分\n1、简述阿司匹林含量测定方法的验证指标。\n2、鉴别试验的主要影响因素通常有哪些？\n3、简述中国药典四部通则收载的残留溶剂测定法。","r71_5_0":"#三、简答题（续）\n5、请设计合适的方法鉴别，司可巴比妥，苯巴比妥和硫喷妥钠。\n6、抗菌药物是临床最常用的药物，其不良反应主要是药物所致的过敏反应。研究证明，抗生素所致速发型过敏反应主要与药物中的高分子杂质有关。请简述 β-内酰胺类抗生素药物中高分子杂质的来源、分离方法及原理？","r71_6_0":"#三、简答题（续）\n7、维生素 C 的含量测定：取本品约 0.2g，精密称定，加新煮沸的冷水 100ml 与稀醋酸 10ml 使溶解，加淀粉指示液 1ml，立即用碘滴定液（0.05mol/L）滴定，至溶液显蓝色，在 30 秒内不褪。\n>（1）该含量测定方法利用了维生素 C 的何种性质，与其结构有何关系？（3 分）\n>（2）为何要使用新沸过的冷水？（1 分）\n>（3）为何要加入稀醋酸？（1 分）\n#四、计算题\n!每小题 5 分，共 10 分\n1、ChP2020 规定维生素 E 需检查游离生育酚：取本品 0.10g，加无水乙醇 5ml 溶解后，加二苯胺试液 1 滴，用硫酸铈滴定液（0.01mol/L）滴定，消耗硫酸铈滴定液（0.01mol/L）的量不得超过 1.0ml。每 1ml 硫酸铈滴定液（0.01mol/L）相当于 0.002154g 的游离生育酚，请计算游离生育酚的限量？（5 分）\n2、ChP2015 硫酸奎宁（分子式为：(C₂₀H₂₄N₂O₂)₂·H₂SO₄，分子量为 746.9）的含量测定法：取本品约 0.2g，精密称定为 0.2081g，加冰醋酸 10ml 溶解后，加醋酐 5ml 与结晶紫指示液 1～2 滴，用高氯酸滴定液（0.1005mol/L）滴定至溶液显蓝绿色，并将滴定的结果用空白试验校正，滴定液消耗体积为 8.35ml。\n>（1）计算高氯酸滴定液（0.1mol/L）对硫酸奎宁的滴定度。（2 分）\n>（2）求硫酸奎宁原料药的含量。（3 分）","r71_7_0":"#五、简答题\n!节选 · 每题 10 分\n1、概述体内样品的特质，以及体内药物分析的特点。","d108_0":"#天然药物化学期末考试卷 A\n!2008–2009 学年第二学期 · A 卷节选\n#二、名词解释（每题 2 分，共 10 分）\n1. 二次代谢产物\n2. FAB－MS\n3. 苷化位移\n4. 挥发油\n5. 两性生物碱\n#三、选择题（每题 2 分，共 20 分）\n1. 糖的端基碳原子的化学位移一般为（　）。\n|δppm＜50|δppm60–90|δppm90–110|δppm120–160\n2. 检查苦杏仁中氰苷常用的试剂是（　）\n|三氯化铁试剂|茚三酮试剂|古伯试剂|苦味酸-碳酸钠试剂\n3. 五味子素的结构类型为（　）\n|简单木脂素|简单香豆素|环木脂内酯|联苯环辛烯型木脂素\n4. 提取大黄中总蒽醌类成分常用的溶剂是（　）\n|乙醚|乙醇|水|CHCl_3~\n5. 从生源关系上看，萜类化合物由下列哪一物质生物合成而得（　）\n|甲戊二羟酸|莽草酸|异戊二烯|醋酸-丙二酸\n6. 分离和鉴定挥发油的最好方法是（　）\n|硅胶色谱|氧化铝色谱|聚酰胺色谱|气相色谱\n7. 可用于分离中性皂苷与酸性皂苷的方法是（　）\n|中性醋酸铅沉淀|碱性醋酸铅沉淀|分段沉淀法|胆甾醇沉淀法\n8. 在甲-Ⅰ型强心苷的水解中，为了得到完整的苷元，应采用（　）\n|3% 硫酸水解|0.05 mol/L 硫酸水解|Ca(OH)₂ 催化水解|酶催化水解\n9. 由 C、H、N 三种元素组成的小分子生物碱多数为（　）\n|气态|液态|固态|结晶\n10. 生物碱碱性最强的是（　）\n|伯胺生物碱|叔胺生物碱|仲胺生物碱|季铵生物碱\n#四、判断题（每题 1.5 分，共 15 分）\n1. 在单萜中，沸点随着双键的减少而降低。在含氧单萜中，醇比相应醛的沸点低。\n2. 正丁醇或戊醇对皂苷溶解度较好，是提取皂苷时常采用的溶剂\n3. 含有遇热不稳定成分的贵重药材，可浸渍法提取\n4. 凝胶色谱的原理是根据被分离分子含有羟基数目的不同达到分离，而不是根据分子量的差别。\n5. 卓酚酮是一类变形的单萜，其碳架不符合异戊二烯法则\n6. 生物碱酸水提取液处理常用的方法是阴离子交换树脂\n7. 丹参中治疗冠心病的醌类成分属于菲醌类\n8. 系统预试验的基本过程是制备供试液—试管或点滴反应—根据反应结果综合分析确定成分类型\n9. 目前从海参中分离的生物活性成分是多糖\n10. 在天然界存在的苷多数为 α-D-或 β-L-苷\n#五、比较题（每题 3 分，共 6 分）\n1. 硅胶薄层层析，以氯仿－甲醇（85∶5）展开，替告皂苷元、海可皂苷元、洛可皂苷元的 Rf 值大小顺序：____＞____＞____\n#六、鉴别下列各组化合物（每题 5 分，共 15 分）\n3. 螺甾醇型皂苷与呋甾醇型皂苷","d101_0":"#2014–2015 期末　中国药科大学《化学制药工艺》\n!根据笔记整理，保留原题号。简答部分为复习要点。\n#二、名词解释\n1. COD　在一定条件下，用强氧化剂氧化废水中的有机物质所消耗的氧量，常用的氧化剂有高锰酸钾和重铬酸钾。\n2. 外消旋混合物　同种对映体之间亲和力大于相反对映体之间亲和力，它们可分别结晶成（+）或（-）对映体的晶体。每一个晶格中只有一种对映体。{50% 时熔点最低，溶解度最高。}\n3. 对映体过量　在两个对映体混合物中，一个对映体 E1 过量的百分数。\n4. 枢轴中间体　用不同的途径合成的同一中间体。\n5. 环境容量　环境单元对污染物的承受量或负荷量。指的是自然环境可以通过大气水流的扩散、氧化，以及微生物的分解作用，将污染物化为无害物的能力。\n6. 生产周期　是指从合成反应的第一步开始到最后一步获得产品为止，生产同一批号的产品所需要的时间总和（以工作天数计）\n7. 闪点　易燃液体的蒸汽遇明火闪出火花的温度。\n8. “平顶型”反应　在最佳条件附近，反应条件波动时，收率基本不发生大的变化。\n9. 外消旋固溶体　当一个外消旋的相同构型分子和相反构型分子之间的亲和力相差不大，其分子排列是混乱，即在晶胞中含有不等量的两种对映异构体，也称“假外消旋体”。每个晶格中含有任意比例的光学异构体。{熔点、溶解度变化不大}\n10. “一勺烩”　在合成步骤变革中，如果一个反应所应用的溶剂和产生的副产物对下一步影响不太大时，就可以将两步或几步反应按照顺序，不经分离在同一个反应釜中进行的工艺。\n#四、逆向合成（3 × 4）\n1. 盐酸普萘洛尔\n2. 益康唑\n3. 哌替啶\n#五、合成（2 × 5）\n1. 以苯乙酮和哌啶为原料合成盐酸苯海索\n2. 以胡椒醛和哌啶为原料合成抗痛灵\n#六、分析论述题\n1. 普鲁卡因合成路线设计选择，为什么这样选择？书 P188\n2. 异烟酸　P200 例二\n#六、计算题\n1. 均匀设计表\n2. 反应转化率　反应产率　选择性\n#七、简答题\n1. 中试放大要解决的问题\n>（1）工艺路线、单元反应和操作方法的确定\n>（2）设备材质和型号的选择\n>（3）搅拌器型式和搅拌速度的确定\n>（4）反应条件的进一步研究\n>（5）工艺流程和操作方法的确定\n>（6）进行物料衡算\n>（7）安全生产和“三废防治”措施的研究\n>（8）原材料、中间体的物理性质和化工常数的测定\n>（9）原材料、中间体质量标准的制定\n>（10）消耗定额（单耗）、原材料成本、操作工时与生产周期等的确定\n2. 拆分剂的选择原则\n>（1）必须与消旋体容易形成非对映体异构盐，且易除去。\n>（2）在普通性溶剂中，所形成的非对映体异构盐的溶解度差别必须显著，至少二者之一必须能形成良好的晶体。\n>（3）拆分剂的来源要方便，价格要低，解析后回收率要高。\n>（4）拆分剂光学纯度要高，化学性质稳定性要好。\n符合下列条件，所形成的非对映异构盐物理化学性质差别较大，有利于拆分。\n>（1）酸碱性基团接近于手性中心，距离远拆分效果差。\n>（2）关键官能团附近有极性或可被极化的基团时，拆分能力强。\n>（3）增加酸碱性有利于非对映异构盐的生成（拆分弱酸、弱碱时尤其重要）。\n3. 绿色化学的原则\n>（1）防止废物的生成，比在其生成后再处理更好。\n>（2）设计的合成方法应使生产过程中采用的原料最大量地进入产品中。\n>（3）设计合成方法时，只要可能，不论原料、中间产物和最终产品均应对人体和环境无毒无害（包括极小毒性和无毒）。\n>（4）化工产品设计时必须使其具有高效的功能，同时也要减少其毒性。\n>（5）应尽可能避免使用溶剂、分离试剂等助剂，如不可避免，也要选用无毒无害的助剂。\n>（6）合成方法必须考虑过程中能耗对成本与环境的影响，应该设法降低能耗最好采用常温常压下的合成方法。\n>（7）在技术可行和经济合理的前提下，原料要采用可再生资源代替消耗性资源。\n>（8）在可能的条件下尽量不用不必要的衍生物，如限制性基团，保护／去保护作用，临时调变物理／化学工艺。\n>（9）合成方法中采用高选择性的催化剂比使用化学剂量助剂更优越。\n>（10）化工产品要在使用功能终结之后不应长久存留于环境中，要能分解成无害的产物。\n>（11）进一步发展分析方法，对危险性物质在生成前实行在线监测和控制。\n>（12）尽可能选择好化学生产过程的物质，使化学意外事故（包括渗透、爆炸、火灾等）的危险性降到最低程度。\n4. 相转移催化烷基化原理\n5. 减少处理三废的原则\n>首先是设计和选择合理的工艺路线，尽量避免使用毒害性大的原材料或产生毒性大的三废的工艺路线。当工艺路线确定后，对仍然会产生的三废进一步革新工艺（如更换原材料、改进操作方法、调整配料比、采用新技术等）使之减少。另外，还要考虑合理回收套用、综合利用，进一步减少三废。最后对不可避免的三废采取必要的处理方法，进行无害化处理。\n6. 均匀设计的优点和与正交设计的主要区别（参考书本）\n>试验次数大大减少。例如化工试验，欲找出最优产量或其它优化目标条件。试验因素 3 个，每因素在取值范围内均有 7 个试验点。\n>采用优选法：对多因素同时选优的试验，不适用。采用正交法：需做 49 次试验，方可找出最优产量或其它优化目标条件。采用均匀设计：只需做 7 次试验即可。\n>自动将各试验因素分类，自动将各试验因素分类为重要与次要，并将因素按重要性排序。过程数学化，通过电脑对结果与因素条件进行界定与预报（如天气预报），进而控制各因素。\n>区别 1. 正交设计可以估计出因素主效应和交互效应。但是均匀设计为非正交设计，只能从线性回归模型中得主效应和交互效应。\n>2. 正交设计适用于水平数不高的实验，均匀设计适用于水平数较高的实验。","d111_0":"#2018 年 12 月 28 日 · 药剂选修\n!生药学历年回忆版。按原笔记整理考点与题型，省略未记全的内容。\n1. 名词解释\n>生药、新修本草、星点、微量升华实验、道地药材。\n2. 选择、多选\n>考前一定要做往年期末试题。\n3. 配伍\n>药材对应果实。红花、甘草、洋金花、浙贝、五味子各自来自哪科？\n4. 结构\n>青蒿素、麻黄碱、延胡索乙素、大黄酸、蟾蜍毒配基。\n5. 简答（一题五分）\n>透化过程试剂作用。^;用实例说明显微化学定位实验。^;十八反。^;松贝、青贝、炉贝鉴别。^;味连、雅连、云连鉴别。^;四种气孔的代表植物以及结构简图。^;写 10 个生药的拉丁全称和部位拉丁文。^;猪苓、茯苓、大黄、黄柏、甘草的粉末鉴定。\n#2018 年 7 月 · 药学药分\n1. 名词解释\n>生药、道地药材、二体雄蕊、佛焰苞、乌金衣、显微化学定位。\n2. 单选 20 分。药材成分和分类。\n3. 多选 5 分。\n4. 配伍　药材的科、花萼、药用部位（10 分）\n5. 比较　红花和西红花的区别。\n6. 结构　青蒿素。\n>大题包括唇形科植物的特征，生药的记载方法，双子叶植物根和根茎结构的区别图，黄柏和甘草的鉴别。\n#2018 年 7 月 5 日\n简答题\n>1. 唇形科植物的植物特征，该科的两种药材及其功效。\n>2. 生药的收载项目。\n>3. 双子叶植物根茎和根类生药结构有何不同，各选一个，画出横切片简图。\n>4. 黄柏和甘草鉴别，写三种鉴别方法。\n>5. 给拉丁文写生药名、来源、功效、化学物质（蟾酥和黄连）。\n>6. 生药采收一般选择。\n>7. 一名便秘患儿服用大黄后便秘加重。大黄与其他几种中药同煮了 40 多分钟，结合课堂知识分析原因。\n名词解释\n>二体雄蕊、鹦哥嘴、显微化学鉴别、生药、道地药材、乌金衣。\n其他题型\n>给结构式写来源、药理作用、英文名。\n#2017 年 6 月 28 日 · 药学\n1. 名词解释（10 分）\n>菌核、四大怀药、生药、道地药材、通天眼、观音合掌、显微化学实验、晶鞘纤维、解理。\n2. 结构（5 × 2）\n>川芎嗪、延胡索乙素、黄芩苷、青蒿素。\n3. 拉丁文（3 个 5 分）\n>蟾酥、黄芩、冬虫夏草。\n4. 粉末鉴定并画出特征成分（10 分）\n>猪苓、茯苓、人参、黄柏、甘草、五味子、厚朴、薄荷、大青叶、半夏。\n5. 简答（一题五分，共 30 分）\n>1. 豆科植物形态特征、化学特征。^;2. 理化鉴别。^;3. 薄荷茎切片画图。^;4. 人参的形态特征，1 到 7 年生的叶子有什么变化？^;5. 生药采收的一般原则。^;6. 拉丁文。\n#2017 年 6 月 · 药分药学\n名词解释（1 × 10）\n>生药、道地药材、四大怀药、通天眼、晶鞘纤维、佛焰苞、观音合掌、解理、显微化学鉴定、菌核。\n选择题（1 × 20）、多选题（1 × 5）\n>生药的主要化学成分、生药学的英文、三氧化二砷的生药、同一基源及有强心功能的生药。\n配伍题（1 × 10）\n>二强雄蕊、二体雄蕊、合萼、花序及生药和科名配伍。\n配伍题（1 × 5）\n>红花、番红花，有活血化瘀的功能等。\n化学结构（2 × 5）\n>写名字、药理作用、英文名、来源。有川芎嗪、延胡索乙素、青蒿素、西贝碱。\n简答（5 × 6）\n>1. 豆科的植物学特征和化学成分特征。^;2. 洋金花、甘草、苦杏仁等的理化鉴别。^;3. 薄荷茎横切面。^;4. 人参的形态和 1–7 年的形态的不同。^;5. 给拉丁名写名字、产地、功效，分别为冬虫夏草、蟾酥、黄芪。^;6. 采收规则。\n显微鉴别（10 分）\n>猪苓、茯苓、半夏、人参、黄柏、五味子、薄荷、大青叶、厚朴。还要画显微图。\n#2017 年 6 月 · 药学日语班\n一、（10 分）\n>药用部位、中医功效、有效成分及药理作用。\n二、生药的基原（每种药 4 分，共 20 分）\n>科名、植物中文名、植物拉丁名、药用部位、化学成分、药理作用、中医效能。柴胡、黄连、甘草、人参、蟾酥。\n三、化学结构中文名、药理作用（10 分）\n>麦角新碱、延胡索乙素、芍药苷、牛磺熊去氧胆酸。\n四、单选（10 分）\n>药材来源、生物碱鉴别、何首乌的科、生石膏功效、三七的性状、贝母的主要化学成分。\n五、多选（5 分）\n>有逆皮层特征的生药、不能配伍使用的生药、含鞣质的科、含生物碱的生药、含草酸钙簇晶的生药。\n六、匹配（10 分）\n>果实类型、科属、性状和对应生药。\n七、药物匹配（15 分）\n>（1）乌头、附子^;（2）红花、番红花^;（3）人参、三七^;（4）五味子、枸杞^;（5）白芍、赤芍^;（6）黄柏、厚朴\n八、简答（20 分）\n>（1）药物炮制的意义。^;（2）现代生药学研究的任务。^;（3）影响生药品质的因素。^;（4）现代制剂开发流程、举出三个新药和用途。\n#2016 年 7 月 · 生药试题\n第四题　多选，5 个，5 分。\n第五题　名词解释（10 分）\n>生药、道地药材、新修本草、通天眼、显微化学定位试验。\n第六题\n>1. 关黄柏简图。^;2. 唇形科植物特征和化学特征。^;3. 三种地黄炮制品的功效，和炮制后颜色变化的原因。^;4. 中药炮制定义和目的。^;5. 理化鉴别黄芩、大黄、洋地黄叶、洋金花、黄连。^;6. 红花和番红花的比较。\n第七题　给结构写名字、来源、药理作用。\n第八题　粉末鉴别\n>半夏、大青叶、红花、猪苓、茯苓、人参、厚朴、薄荷、甘草、黄柏。\n#2016 年 1 月 · 药剂\n1. 给拉丁名写生药名、功效、产地（共 9 分）。\n2. 本草纲目作者，成书年代，药物数量，评价。4 分。\n3. 三种地黄（熟地黄，鲜地黄，生地黄）的区别，为什么他们做得不一样。\n4. 孢子植物等三大科是什么科，植物形态特征，写出三种代表生药。\n5. 透化片制作时所用两种溶液的作用。\n6. 道地药材概念。以下道地药材（人参、黄芩、甘草、当归）的产地。\n7. 红花、西红花鉴别。\n8. 生药学的概念、联系及区别。","d86_0":"#微生物学　期末试卷（A 卷）\n!中国药科大学　2014–2015 学年第一学期（中药学院、药学院各专业）\n!节选。题号和答案沿用原资料，点每题下方的「看批注」核对。\n#一、判断题（每题 1 分）\n1. 多数内毒素不耐热，对化学物质敏感。\n=×\n2. 半固体培养基穿刺试验可用来观察细菌的运动性。\n=√\n3. Bacillus subtilis 在环境恶劣的条件下能产生休眠体。\n=√\n4. R 质粒能使宿主菌具有抗药性，且能在同种、种间传播。\n=√\n5. 补体经典激活途径中 C5 转化酶是 C4b2b。\n=×　C5 转化酶为 C4b2b3b。\n7. 在溶源菌细胞中，前噬菌体将其基因组整合到宿主菌的核酸中。\n=√\n9. 兄弟姐妹间进行器官移植，引起主要排斥反应的抗原是 CD 抗原。\n=×　主要引起的是 HLA。\n10. 裂殖是 Saccharomyces cerevisiae 无性繁殖的主要形式。\n=×　原批注列出芽殖、裂殖、有性孢子。\n#三、单项选择题（每题 1 分）\n1. 关于外毒素的叙述，下列正确的一项是（　）。\n|主要来源于革兰阴性菌|其化学成分是蛋白质|其化学成分是脂多糖|只有当菌体死亡裂解后才释放出来\n=B\n2. 在细菌接合中能够传递遗传物质的结构是（　）。\n|菌毛|芽孢|鞭毛|荚膜\n=A\n3. 彻底否定自然发生说的科学家是（　）。\n|柯赫|列文虎克|达尔文|巴斯德\n=D　巴斯德，法国人，“微生物学之父”，设计了曲颈瓶实验。\n4. 存在于不同种属之间的共同抗原称为（　）。\n|异种抗原|交叉抗原|超抗原|异嗜性抗原\n=D\n5. Bacillus subtilis 和 Streptomyces 主要的繁殖方式分别为（　）。\n|无性二分裂和菌丝断裂|芽殖和菌丝断裂|芽殖和无性孢子|无性二分裂和无性孢子\n=D\n6. 抗病毒药物奥司他韦（商品名为达菲）的作用靶点是（　）。\n|HBV 的蛋白质合成|甲型 H1N1 的 NA|HIV 的逆转录酶|HBV 的吸附过程\n=B　神经氨酸酶抑制剂。\n7. 对于放线菌孢子的描述，正确的是（　）。\n|放线菌的休眠状态|一条菌丝上长一个孢子|是放线菌的繁殖方式|抵抗力强，可作为消毒灭菌指标\n=C　形成无性孢子是放线菌主要的繁殖方式。\n8. 现有一株大肠埃希菌突变株，不同于野生型菌株，它不能合成组氨酸，这一突变株称为（　）。\n|营养缺陷型|温度依赖型|原养型|抗性突变型\n=A\n10. 下列微生物在环境恶劣的条件下能产生休眠体的是（　）。\n|Streptomyces coelicolor　链霉菌|Escherichia coli　大肠杆菌|Penicillium chrysogenum　青霉菌|Bacillus subtilis　枯草芽孢杆菌\n=D\n11. 动物病毒感染宿主细胞后不可能出现的现象是（　）。\n|细胞病变效应|溶原性转变|红细胞吸附现象|包涵体形成\n=B\n13. 下列英文缩写含义错误的是（　）。\n|APC－抗原递呈细胞|IL－白细胞介素|Hfr－高频重组菌株|IFN－集落刺激因子\n=D　IFN 为干扰素，CSF 为集落刺激因子。\n16. 科学家在新鲜血液中发现一组能溶解细菌、酵母菌、原生动物及绵羊红血细胞等的球蛋白。下列推论中正确的是（　）。\n|这些蛋白质实质为 B 淋巴细胞分泌的抗体|这组蛋白质存在于血清中，抗原刺激会引起其含量的增加而激活免疫系统|这些蛋白质绝大多数以酶的形式存在|该组蛋白质是机体天然免疫防御的重要组成部分\n=D　非特异性免疫。\n18. 半抗原是指单独存在时无（　），但具有（　）的小分子物质。\n|多效性、免疫原性|免疫原性、免疫反应性|免疫反应性、记忆性|免疫反应性、免疫原性\n=B　免疫原性重在刺激，免疫反应性重在结合。\n19. 在无生命的培养基上能生长的最小的原核微生物是（　）。\n|支原体|衣原体|立克次氏体|螺旋体\n=A\n#四、多项选择题（每小题 2 分）\n3. 下列各项属于细胞因子的有（　）。\n|生长因子|干扰素|白细胞介素|细菌素\n=ABC\n4. 医疗用抗生素应具备的特点有（　）。\n|不容易产生抗药性|有较大的差异毒力|生物活性强且具有选择性|毒副作用小，不易引起超敏反应\n=BC\n5. 下列有关免疫球蛋白的特性描述正确的是（　）。\n|IgG 多以单体形式存在，是唯一能够通过胎盘的抗体|IgM 是分子量最大的免疫球蛋白，占血清免疫球蛋白总量的 80%|IgE 是正常血清中含量最少的免疫球蛋白，参与Ⅰ型超敏反应|SIgA 是粘膜抗感染的主要因素\n=ACD","d87_0":"#微生物学　期末试卷\n!中国药科大学　2014–2015 学年第一学期（生命科学基地班）\n#一、填空题（每空 0.5 分）\n表 1　微生物营养物质吸收四种方式比较\n>被动扩散：无载体蛋白。由高到低，动力为细胞内外浓度差，运输速度慢，平衡时内外相等。\n>协助扩散：有载体蛋白。由高到低，动力为细胞内外浓度差，运输速度快，平衡时内外相等。\n>主动运输：有载体蛋白。由低到高，动力为代谢能，运输速度快，平衡时内部浓度高。\n>基团移位：有载体蛋白。由低到高，动力为代谢能，运输速度快，平衡时内部浓度高。\n#五、简答题（节选）\n2. 简述青霉素引起的过敏性休克的发病机制。（Ⅰ级超敏反应）\n>原笔记将其分为致敏阶段、发敏阶段和效应阶段。\n6. 细菌有哪些特殊结构？每种结构请简述其主要的功能。\n>鞭毛：细菌的运动器官，作为细菌鉴定指标，鞭毛蛋白具有很强的抗原性。\n>菌毛：普通菌毛与细菌的吸附、致病有关，性菌毛有致育功能。\n>芽孢：不是细菌的繁殖方式，而是细菌的休眠方式。可作为灭菌指标。\n>荚膜：具有抵抗干燥的影响、抗吞噬、抗药物作用。可贮藏养料，堆积代谢废物，有黏附作用。\n#六、论述题 · 原笔记要点\n抗体的生物学活性\n>特异性结合抗原、激活补体、选择性传递、与细胞的 FcR 结合发挥生物效应。\n单克隆抗体的免疫用途\n>免疫诊断和免疫治疗。免疫疫苗的免疫用途有免疫预防。\n人工主动免疫与人工被动免疫的比较\n>相同点：方式为接种，结果为获得特异性免疫。\n>人工主动免疫：接种次数多（1–3 次），生效慢（2–3 周），维持时间长（数月到数年），主要用于预防。\n>人工被动免疫：接种次数少（1 次），生效快（立即），维持时间短（2–3 周），主要用于治疗和紧急预防。"},stable45={"q14-1":[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,23,24,25,26,27,28,29,30],"q22-0":[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,24,25,26,27,1051,30,31,32],"q23-0":[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,1044,22],"q26-0":[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,1042,19,20,21,22,23,24,25,26,27],"q41-2":[0,1025,2,3,4,5,6,7,8,9,10,11],"q41-3":[0,1,2,3,4],"q41-6":[0,2,1026,1027,1028,3,4,5,6,1033,7,1035,8,9,10,11,12,13,14,15,16,17,1046,18,19,20,1050,1051],"q41-7":[0,1,2,3,1028,1029,8,1031,1032,1033,1034,9,1036,10,1038,11,1040,1041,12,13,14],"q41-8":[0,1,2,1027,1028,1029,1030,4,1032,1033,1034,1035,1036,5,1038,1039,1040,1041,1042,1043,1044,6,7,1047,8,1049,1050],"q62-0":[0,1,2,3,4,6,7,8,9,10,11,12,13,14,15,1039],"q64-0":[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70],"q69-0":[0,1,2,3,1028,5,6,7,8,1033,10,11,12,13,14],"q70-0":[0,1025,2,3,4,5,6,8,9,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54],"q71-3":[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,1041,18,19,20,21,22,23,24,25,26,27,28],"q71-5":[0,2,3],"q71-7":[0,1025,2],"q72-0":[0,1025,2,3,1028,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,35,36,37,38,39,40,41,42,43,44,46,47,48,49,50,51,52],"q74-0":[0,1,1026,3,1028,1029,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,44,45,46,47,1072,1073,1074,1075,1076,1077,1078,1079,1080,1081,1082,1083,1084,1085,1086,1087,1088,1089,1090,1091,1092,1093,1094,1095,1096,1097,1098,1099,1100,1101,1102,1103,1104,1105,1106,1107,1108,1109,1110,1111,1112,1113,1114,1115,1116,1117,1118,1119,1120,1121,1122,1123,1124,1125,1126,1127,1128,1129,1130,1131,1132,1133,1134,1135,1136,1137,1138,1139,1140,1141,1142,1143,1144,1145,1146,1147,1148,1149,1150,1151,1152,1153,1154,1155,1156,1157,1158,1159,1160,1161,1162,1163,1164,1165,1166,1167,1168,1169,1170,1171,1172,1173,1174,1175,1176,1177,1178,1179,1180,1181,1182,1183,1184,1185,1186,1187,1188,1189,1190,1191,1192,1193,1194,1195,1196,1197,1198,1199,50,51,52,53,54,55,56,57,58,1209,1210,1211,1212,1213,1214,1215,1216,1217,1218,1219,1220,1221,1222,1223,1224,1225,1226,1227,1228,1229,1230,1231,1232,1233,1234,1235,1236,1237,1238,1239,1240,1241,1242,1243,1244,1245,1246,1247,1248,1249,1250,1251,1252,1253,1254,1255,1256,1257,1258,1259,1260,1261,1262,1263,1264,1265,1266,1267,1268,1269,1270,1271,1272,1273,1274,1275,1276,1277,1278,1279,1280,1281,1282,1283,1284,1285,1286,1287,1288,1289,1290,1291,1292,1293,1294,1295,1296,1297,1298,1299,1300,1301,1302,1303,1304,1305,1306,1307,1308,1309,59,1311,1312,1313,1314,1315,1316,1317,1318,1319,1320,1321,1322,1323,1324,1325,1326,1327,1328,1329,1330,1331,1332,1333,1334,1335,1336,1337,1338,1339,1340,1341,60,61,62,63,64,1347,1348,1349,1350,1351,1352,1353,1354,1355,1356,1357,1358,1359,1360,1361,1362,1363,1364,1365,1366,1367,1368,1369,1370,1371,1372,1373,1374,1375,1376,1377,1378,1379,1380,1381,1382,1383,1384,1385,1386,1387,1388,1389,1390,1391,1392,1393,1394,1395,1396,1397,1398,1399,1400,1401,1402,1403,1404,1405,1406,1407,1408,1409,1410,1411,1412,1413,1414,1415,1416,1417,1418,1419,1420,1421,1422,1423,1424,1425,1426,1427,1428,1429,1430,1431,1432,1433,1434,1435,1436,1437,1438,1439,1440,1441,1442,1443,1444,1445,1446,1447,1448,1449,1450,1451,1452,1453,1454,1455,1456,1457,1458,1459,1460,1461,1462,1463,1464,1465,1466,1467,1468,1469,1470,1471,1472,1473,1474,1475,1476,1477,1478],"q75-0":[0,1,1026,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30],"q76-0":[0,1,5,6,7,9,10,11,12,13,14,16,17,18],"q86-0":[0,1,1026,1027,1028,1029,1030,1031,1032,1033,1034,1035,1036,1037,1038,1039,1040,1041,1042,8,9,10,11,1047,1048,1049,1050,1051,1052,1053,1054,1055,1056,1057,1058,1059,1060,1061,1062,15,16,17,18,1067,1068,1069,1070,1071,1072,1073,1074,1075,1076,1077,1078,1079,1080,1081,1082,1083,1084,1085,1086,1087,1088,1089,1090,1091,1092,1093,1094,1095,1096,1097,1098,1099,1100,1101,1102,1103,1104,1105,1106,1107,1108,1109,1110,1111,1112,1113,1114,1115,1116,1117,1118,1119,1120,1121,1122],"q87-0":[0,1,1026,4,1028,1029,1030,1031,1032,9,1034,12,1036,1037,1038,1039,1040,1041,1042,1043,1044,1045,1046,1047,1048],"q90-0":[0,1025,4,5,7,8,9,10,11,12,13,1035,15],"q100-0":[0,1,2,4,5,6,7,8,9,1033,11,12,13],"q101-0":[0,1025,2,3,4,5,6,7,8,9,10,11,12,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,1052,1053,1054,1055,1056,1057,1058,1059,1060,1061,29,1063,1064,1065,1066,1067,1068,1069,1070,30,1072,1073,1074,1075,1076,1077,1078,1079,1080,1081,1082,1083,31,32,1086,33,1088,1089,1090,1091,1092],"q108-0":[0,1025,3,4,5,6,7,8,9,10,1034,1035,1036,1037,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,1069,1070,1071,1072,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,1093,62,63,65,66],"q111-0":[1024,1025,3,1027,1028,1029,6,1031,7,1033,9,1035,1036,11,1038,1039,1040,1041,1042,1043,1044,1045,13,1047,1048,1049,1050,1051,1052,1053,1054,1055,1056,1057,1058,16,1060,20,1062,23,1064,24,1066,25,1068,1069,1070,1071,1072,1073,1074,1075,1076,1077,1078,1079,1080,1081,1082,1083,1084,1085,1086,1087,1088,1089,1090,1091,1092,1093,1094,1095,1096,1097,1098,1099,1100,1101,1102,1103,1104,1105,1106,1107,1108,1109,1110,1111,1112,1113,1114,1115,1116,1117,1118],"q112-0":[0,1,2,3,4,5,6,7,8,1033,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26],"q114-0":[0,1025,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29]};
 scanBounds.p14_0_0[0]=106;
 const textsById={};
 for(const r of scans)if(r.pages&&r.pages.every(p=>clearPages[p.parts[0][0]])){
  textsById[r.id]=r.pages.map(p=>clearPages[p.parts[0][0]]).join('\n').replace(/^%[W0-9,]+$/gm,'')
 }
 function focusTerm(r){
  const v=(textsById[r.id]||'').toLowerCase();
  return q.trim().toLowerCase().split(/\s+/).find(t=>t&&v.includes(t)&&!(r.c+' '+r.t+' '+r.k).toLowerCase().includes(t))||''
 }
 function highlight(p,word){
  if(!word)return;
  const nodes=[],it=document.createTreeWalker(p,NodeFilter.SHOW_TEXT);
  while(it.nextNode())if(it.currentNode.data.toLowerCase().includes(word))nodes.push(it.currentNode);
  for(const n of nodes){
   const s=n.data,v=s.toLowerCase(),f=document.createDocumentFragment();
   let i=0,j;
   while((j=v.indexOf(word,i))>=0){
    f.appendChild(document.createTextNode(s.slice(i,j)));
    const m=document.createElement('mark');m.textContent=s.slice(j,j+word.length);f.appendChild(m);i=j+word.length
   }
   f.appendChild(document.createTextNode(s.slice(i)));n.parentNode.replaceChild(f,n)
  }
  const m=p.querySelector('mark');if(m?.closest('.ref45'))m.closest('.ref45').open=true;if(m)$('rxStage').scrollTop=Math.max(0,m.getBoundingClientRect().top-p.getBoundingClientRect().top-85)
 }
 let quadrant=0;
 function chooseColumn(i){
  const a=$('rxStage'),p=$('rxPage');
  quadrant=i;zoom=794/292;p.style.width=zoom*100+'%';pageFit='column';
  a.scrollLeft=(i%2?399:115)*p.clientWidth/794;
  a.scrollTop=(i<2?210:693)*p.clientWidth/794;uiScale()
 }
 function clarifyPhoto(im){
  if(!im.isConnected||!im.naturalWidth)return;
  const w=im.naturalWidth,h=im.naturalHeight;
  if(w*h>1800000)return;
  try{
   const c=document.createElement('canvas');c.width=w;c.height=h;
   const ctx=c.getContext('2d');ctx.drawImage(im,0,0);
   const pic=ctx.getImageData(0,0,w,h),d=pic.data,lum=new Uint8Array(w*h),sum=new Uint32Array((w+1)*(h+1));
   for(let y=0;y<h;y++){
    let row=0;for(let x=0;x<w;x++){
     const i=y*w+x,j=i*4;
     row+=lum[i]=(d[j]*77+d[j+1]*150+d[j+2]*29)>>8;
     sum[i+y+w+2]=sum[i+y+1]+row
    }
   }
   const r=Math.max(5,Math.round(w/75));
   for(let y=0;y<h;y++){
    const t=Math.max(y-r,0),b=Math.min(h,y+r+1),u=t*(w+1),v=b*(w+1);
    for(let x=0;x<w;x++){
     const l=Math.max(x-r,0),k=Math.min(w,x+r+1),i=y*w+x,j=i*4;
     const mean=(sum[v+k]-sum[u+k]-sum[v+l]+sum[u+l])/((k-l)*(b-t));
     const edge=x&&x<w-1&&y&&y<h-1?lum[i]-(lum[i-1]+lum[i+1]+lum[i-w]+lum[i+w])*.25:0;
     d[j]=d[j+1]=d[j+2]=246+.36*(lum[i]-211)+1.95*(lum[i]-mean)+.8*edge
    }
   }
   ctx.putImageData(pic,0,0);c.setAttribute('aria-hidden','true');im.parentNode.appendChild(c);im.parentNode.className='rxEnhanced'
  }catch{}
 }
 let fontPx=19,preferType=true,readKind='',pageFit='',bright=true,offsets={};
 try{fontPx=Math.max(15,Math.min(31,+HostStore.getItem('cpulife.print42')||19))}catch{}
 function sections45(p){
  const hs=Array.from(p.querySelectorAll('h3'));
  if(hs.length<3||p.textContent.length<720)return;
  const sel=document.createElement('select');sel.id='jump45';sel.setAttribute('aria-label','跳至本卷章节');
  sel.add(new Option('章节',''));
  hs.forEach((h,i)=>sel.add(new Option((i+1)+' · '+h.textContent,i)));
  sel.onchange=()=>{
   if(!sel.value)return;
   let h=hs[+sel.value],a=$('rxStage');a.scrollTop+=h.getBoundingClientRect().top-a.getBoundingClientRect().top-8;sel.value='';
  };
  $('rxView').after(sel)
 }

 function typeset(t){
   const math=s=>esc(s).replace(/\^;/g,'<br>').replace(/\^([^^~\n]+)~/g,'<sup>$1</sup>').replace(/_([^_~\s]+)~/g,'<sub>$1</sub>').replace('lnabs(x)','ln |x|');
   return t.split('\n').map(s=>{
    if(s.startsWith('='))return '<details class="ref45"><summary>看批注</summary><div>'+math(s.slice(1))+'</div></details>';
    if(s.startsWith('&'))return '<table class="tbl45">'+s.slice(1).split('|').map((r,i)=>'<tr>'+r.split('/').map(v=>(i?'<td>':'<th>')+math(v)+(i?'</td>':'</th>')).join('')+'</tr>').join('')+'</table>';
    let m=math(s.slice(1));
    if(s.startsWith('#'))return '<h3>'+m+'</h3>';
    if(s.startsWith('!'))return '<aside>'+m+'</aside>';
    if(s.startsWith('>'))return '<div class="rxIndent">'+m+'</div>';
    if(s.startsWith('|'))return '<div class="rxOpts">'+s.slice(1).split('|').map((v,i)=>'<div><b>'+String.fromCharCode(65+i)+'</b><span>'+math(v)+'</span></div>').join('')+'</div>';
    return '<div class="rxQ">'+math(s)+'</div>'
   }).join('')
 }
 function uiScale(){
  let typed=readKind==='text',val=typed?fontPx:zoom;
  $('rxSize').textContent=typed?val+' px':Math.round(val*100)+'%';
  $('rxMinus').disabled=val<=(typed?15:1);$('rxZoom').disabled=val>=(typed?31:5);
  $('rxStage').classList.toggle('rxPan',!typed&&zoom>1);
  $('rxView').textContent=typed?'看原卷':'文字版';
  $('rxTone').textContent=bright?'看原色':'增强对比';
  $('rxTone').hidden=$('rxFit').hidden=typed;
  $('rxFit').textContent=pageFit==='fit'?'看正文':'适宽';
  if($('rxColumn')){$('rxColumn').hidden=typed;$('rxColumn').value=pageFit==='column'?quadrant:'';}
  $('rxNote').textContent=typed?'文字版 · 可调字号':'双击或双指缩放';
 }
 function scanScale(v,x,y,dx=0,dy=0){
   const a=$('rxStage'),p=$('rxPage');if(!p||readKind==='text')return;
   if(x==null)x=a.clientWidth/2;if(y==null)y=a.clientHeight*.35;
   let w=p.getBoundingClientRect().width||1,b=a.scrollTop+y,c=a.scrollLeft+x;
   zoom=Math.min(5,Math.max(1,v));pageFit='free';p.style.width=(zoom*100)+'%';
   const ratio=p.getBoundingClientRect().width/w;
   a.scrollLeft=c*ratio-x-dx;a.scrollTop=b*ratio-y-dy;uiScale()
 }
 function scaleStep(d){
  if(readKind!=='text'){if(d===0)fitScan('body');else scanScale(zoom*Math.pow(1.32,d));return}
  const a=$('rxStage'),p=$('rxPage'),old=a.scrollTop,mid=old+a.clientHeight*.25;
  const item=Array.from(p.children).find(e=>e.offsetTop+e.offsetHeight>=mid)||p.lastChild;
  const f=(mid-item.offsetTop)/(item.offsetHeight||1);
  fontPx=d===0?19:Math.min(31,Math.max(15,fontPx+d*2));
  try{HostStore.setItem('cpulife.print42',fontPx)}catch{}
  p.style.fontSize=fontPx+'px';a.scrollTop=old?item.offsetTop+f*item.offsetHeight-a.clientHeight*.25:0;uiScale()
 }
 function fitScan(how,initial=false){
  const a=$('rxStage'),p=$('rxPage'),l=active.pages[readIndex],w=l.width;
  let [left,right,top]=scanBounds[l.parts[0][0]]||[0,w,0],y=a.scrollTop/p.clientWidth;
  if(top>250)top=0;
  zoom=how==='fit'?1:Math.min(2.3,Math.max(1,w/(right-left)));
  p.style.width=(100*zoom)+'%';pageFit=how;
  a.scrollLeft=p.clientWidth*(left+right)/(2*w)-a.clientWidth/2;
  a.scrollTop=(initial||!y?(how==='fit'?0:top/w):y)*p.clientWidth;
  uiScale()
 }
 function showPage(n,swap=false){
  Pad410.leavePage();
  if(!active)return;
  const r=active,pages=r.pages.length,a=$('rxStage');
  if(swap)offsets[readKind]=[a.scrollLeft,a.scrollTop,zoom,pageFit];else offsets={};
  readIndex=Math.min(pages-1,Math.max(0,n|0));remember(r,readIndex);
  $('rxPno').value=''+readIndex;
  $('rxBack').disabled=!readIndex;$('rxNext').disabled=readIndex===pages-1;
  const leaf=r.pages[readIndex],data=clearPages[leaf.parts[0][0]],p=document.createElement('div');p.id='rxPage';
  $('rxView').hidden=!data;readKind=preferType&&data?'text':'scan';
  $('jump45')?.remove();a.textContent='';a.appendChild(p);a.classList.toggle('rxScan',readKind==='scan');
  a.scrollTop=a.scrollLeft=0;
  if(readKind==='text'){
    p.className='rxPrint';p.style.fontSize=fontPx+'px';p.innerHTML=typeset(data);sections45(p);zoom=1;pageFit='print';highlight(p,focusTerm(r));
  }else{
   p.classList.toggle('rxContrast',bright);
   for(const [key,h] of leaf.parts){
    const im=document.createElement('img'),block=document.createElement('div');
    block.style.cssText='position:relative;height:0;padding-bottom:'+(100*h/leaf.width)+'%';
    im.width=leaf.width;im.height=h;im.alt=r.c+' · 第 '+(readIndex+1)+' 页';im.decoding='async';
    im.style.cssText='position:absolute;top:0;left:0;height:100%';
    if(['q0','q71','q72'].includes(r.id))im.onload=()=>clarifyPhoto(im);
    im.src=scanBytes410(key);
    block.appendChild(im);p.appendChild(block)
   }
   if(r.id==='q0'&&a.clientWidth<640)chooseColumn(0);else fitScan('body',true)
  }
  if(offsets[readKind]){
   const [x,y,z,m]=offsets[readKind];zoom=z;pageFit=m;
   if(readKind==='scan')p.style.width=zoom*100+'%'
  }
  uiScale();Pad410.refresh();if(offsets[readKind]){a.scrollLeft=offsets[readKind][0];a.scrollTop=offsets[readKind][1]}memo43()
 }
 function bindZoom(a){
  let last=0,lastX=0,lastY=0,drag=null,pair=null;
  function twice(x,y){
   const rect=a.getBoundingClientRect();
   if(pageFit==='free'&&zoom>1.6)fitScan('body');else scanScale(Math.max(2.5,zoom*1.7),x-rect.left,y-rect.top)
  }
  a.addEventListener('wheel',e=>{if(!(e.ctrlKey||e.metaKey))return;e.preventDefault();
   if(readKind==='text'){scaleStep(e.deltaY>0?-1:1);return}
   const b=a.getBoundingClientRect();scanScale(zoom*Math.exp(-e.deltaY*.004),e.clientX-b.left,e.clientY-b.top)
  },{passive:false});
  a.onpointerdown=e=>{
   if(readKind!=='scan'||e.pointerType!=='mouse'||e.button!==0||e.offsetX>=a.clientWidth&&e.target===a)return;
   a.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,a.scrollLeft,a.scrollTop]
  };
  a.onpointermove=e=>{if(drag&&e.pointerType==='mouse'&&e.buttons){a.scrollLeft=drag[2]-e.clientX+drag[0];a.scrollTop=drag[3]-e.clientY+drag[1]}};
  a.onpointercancel=a.onpointerup=a.onlostpointercapture=()=>{drag=null};
  a.ondblclick=e=>{if(readKind==='scan'&&performance.now()-last>500)twice(e.clientX,e.clientY)};
  function center(t){
   let b=a.getBoundingClientRect(),x=(t[0].clientX+t[1].clientX)/2-b.left,y=(t[0].clientY+t[1].clientY)/2-b.top;
   return {x,y,d:Math.max(10,Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY))}
  }
  a.addEventListener('touchstart',e=>{
   if(readKind!=='scan')return;
   if(e.touches.length===2){e.preventDefault();pair=center(e.touches);last=0;return}
   const t=e.touches[0],now=performance.now();
   if(last&&now-last<310&&Math.hypot(t.clientX-lastX,t.clientY-lastY)<22){e.preventDefault();twice(t.clientX,t.clientY);last=0}
   else{last=now;lastX=t.clientX;lastY=t.clientY}
  },{passive:false});
  a.addEventListener('touchmove',e=>{
    last=0;if(readKind!=='scan'||!pair||e.touches.length!==2)return;e.preventDefault();
    let m=center(e.touches);scanScale(zoom*m.d/pair.d,pair.x,pair.y,m.x-pair.x,m.y-pair.y);pair=m
  },{passive:false});
  a.ontouchend=a.ontouchcancel=()=>{pair=null};
  a.onkeydown=e=>{
   if(e.key==='+'||e.key==='='||e.key==='-'||e.key==='0'){e.preventDefault();scaleStep(e.key==='0'?0:e.key==='-'?-1:1)}
   if(zoom===1&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();let k=readIndex+(e.key==='ArrowLeft'?-1:1);if(k>=0&&k<active.pages.length)showPage(k)}
  }
 }
 function openScan(r,saved=null){
  if(!scanUrls[r.pages[0].parts[0][0]]){
   pop('正在载入原卷','<p id="scanWait">正在打开内置资料…</p>');
   document.addEventListener('DOMContentLoaded',()=>{if(modal.open&&$('scanWait'))openScan(r,saved)},{once:true});return
  }
  const course=pickCourse(r),total=r.pages.length;
  pop(r.c,'<div class="rxCaption"><span>'+r.k+'　'+esc(r.t)+'</span>'+
    (keys[r.id]?'<button id="rxSolutions">看解析</button>':'')+
    (course!==undefined?button('mock','做自测',course):'')+'</div>'+
    '<div id="rxStage" tabindex="0" aria-label="试卷正文，可滚动阅读"></div>'+
    '<div id="rxKeys" hidden></div><div id="rxTools"><div class="rxLine"><button id="rxView"></button><button id="rxFit"></button><button id="rxTone"></button><span id="rxNote"></span></div><div class="rxLine"><div class="rxGroup" '+(total===1?'hidden':'')+'><button id="rxBack" aria-label="上一页">‹</button><select id="rxPno" aria-label="选择页码">'+r.pages.map((v,j)=>'<option value="'+j+'">'+(j+1)+' / '+total+'</option>').join('')+'</select><button id="rxNext" aria-label="下一页">›</button></div><div class="rxGroup"><button id="rxMinus" aria-label="缩小">−</button><button id="rxSize" aria-label="恢复推荐大小"></button><button id="rxZoom" aria-label="放大">＋</button></div>'+button('done','返回')+'</div></div>');
  modal.classList.add('rxModal');active=r;zoom=1;preferType=saved?.readKind!=='scan';if(saved){bright=saved.bright!==false;if(Number.isInteger(saved.fontPx))fontPx=Math.min(31,Math.max(15,saved.fontPx))}
  Pad410.mount(r,$('rxStage'));
  if(r.id==='q0'){
    $('rxNote').outerHTML='<select aria-label="选择双页照片分栏" id="rxColumn"><option value="" disabled>分栏看</option><option value="0">左上 · 1</option><option value="1">右上 · 2</option><option value="2">左下 · 3</option><option value="3">右下 · 4</option></select><span id="rxNote" hidden></span>';
    $('rxColumn').onchange=e=>chooseColumn(+e.target.value)
  }
  if(keys[r.id])$('rxSolutions').onclick=()=>showKeys(r);
  $('rxBack').onclick=()=>showPage(readIndex-1);
  $('rxNext').onclick=()=>showPage(readIndex+1);
  $('rxPno').onchange=e=>showPage(+e.target.value);
  $('rxView').onclick=()=>{preferType=readKind!=='text';showPage(readIndex,true)};
  $('rxTone').onclick=()=>{bright=!bright;$('rxPage').classList.toggle('rxContrast',bright);uiScale()};
  $('rxFit').onclick=()=>fitScan(pageFit==='fit'?'body':'fit');
  $('rxMinus').onclick=()=>scaleStep(-1);$('rxZoom').onclick=()=>scaleStep(1);$('rxSize').onclick=()=>scaleStep(0);
  const word=focusTerm(r),hit=word?r.pages.findIndex(p=>(clearPages[p.parts[0][0]]||'').toLowerCase().includes(word)):-1;
  const a=$('rxStage');listen43(a);bindZoom(a);showPage(saved?saved.num:hit>=0?hit:marks[r.id]||0);
  if(saved){
   if(readKind==='scan'){
    zoom=Math.min(5,Math.max(1,Number(saved.zoom)||1));$('rxPage').style.width=(zoom*100)+'%';
    pageFit=['body','column','free','fit'].includes(saved.pageFit)?saved.pageFit:'free';quadrant=(saved.quadrant|0)&3;uiScale()
   }
   locate43(a,saved)
  }
 }

 function guide(r,page){
  let c=r.co,n=Math.max(0,Math.min(19,page|0)),u=UNITS[c*20+n];
  const qs=BANK.filter(q=>q.unit===u.id);
  const rows=qs.map((q,i)=>'<article class="rxExample"><strong>'+(i+1)+'. '+esc(q.q)+'</strong>'+
    q.opts.map((o,j)=>'<div>'+'ABC'[j]+'　'+esc(o)+'</div>').join('')+
    '<details '+(i?'':'open')+'><summary>答案与解析</summary><b>'+('ABC'[q.correct])+'　'+esc(q.opts[q.correct])+'</b><p>'+esc(q.why)+'</p></details></article>').join('');
  pop(COURSES[c]+' · 复习讲义','<div class="rxLessonNav"><button id="prevUnit" aria-label="上一节">‹</button><select class="uniPick" id="unitSelector" aria-label="切换章节">'+UNITS.slice(c*20,c*20+20).map((v,j)=>'<option '+(j===n?'selected':'')+' value="'+j+'">第 '+v.n+' 节　'+esc(v.name)+'</option>').join('')+'</select><button id="nextUnit" aria-label="下一节">›</button></div>'+
    '<div class="rxInsight"><small>核心概念　/　游戏自编</small><b>'+esc(u.def)+'。</b><p>'+esc(u.scene)+'</p>'+esc(u.good)+'。'+esc(u.why)+'。</div>'+
    button('mock','自测 · '+r.c,c,'primary')+sub('例题与解析 · '+qs.length+' 题')+rows+
    (n<19?button('nextGuide','下一节　›',c*20+n+1):button('done','读完了')));
  active=r;remember(r,n);memo43();
  $('prevUnit').disabled=!n;$('nextUnit').disabled=n===19;
  $('prevUnit').onclick=()=>guide(r,n-1);$('nextUnit').onclick=()=>guide(r,n+1);$('unitSelector').onchange=e=>guide(r,+e.target.value)
 }
 function openItem(id){
  const r=all.find(x=>x.id===id);
  if(r)r.body?openText(r):r.pages?openScan(r):guide(r,marks[id]||0)
 }

 const options=(values,current)=>values.map(t=>'<option '+(t===current?'selected':'')+' value="'+esc(t)+'">'+esc(t)+'</option>').join('');
 const jump=()=>{if(modal.open)modal.close();tab='shelf';stop();render(true);if(matchMedia('(max-width:930px)').matches)document.querySelector('.tabs').scrollIntoView({block:'start'})};
 try{favs=new Set(JSON.parse(HostStore.getItem(prefs)||'[]'))}catch{}
 const labels=['全部','期末','回忆','讲义','收藏','本机'];
 const related=COURSES.map((c,j)=>scans.find(r=>r.id!=='q0'&&pickCourse(r)===j)?.c||c);
 const orderByYear=r=>+(years(r.t).sort().pop())||0;
 function page(){
  return FocusRoom.resumeCard()+'<div class="shelfTop"><div><small>CPUlife　/　复习室</small><h2>期末资料</h2><p>'+scans.filter(r=>r.id!=='q0').length+' 份往年资料　·　15 门课讲义</p></div></div>'+
   '<div id="recent43">'+recentUI()+'</div>'+Pad410.link()+Five.studyLinks()+
   '<div class="rxAbout">搜题干可定位考点。文字版选录能辨认的题目，沿用原题号。点「看原卷」可对照和手写。</div>'+
   '<div class="pairs sheetPair">'+button('deskOpen',icon('book')+' 专注自习',99)+button('localAdd','＋ 导入资料')+'</div>'+
   '<div class="shelfNav">'+labels.map((t,i)=>button('sMode',t,i,mode===i?'on':'')).join('')+'</div>'+
   '<input class="uniPick" type="search" id="findFile" placeholder="搜索科目、卷别或文字资料中的知识点" aria-label="搜索资料" value="'+esc(q)+'">'+
   '<div class="shelfSelect"><select class="uniPick" aria-label="按课程筛选" id="subjectF"></select><select class="uniPick" id="yearF" aria-label="按年份筛选"></select><select class="uniPick" id="typeF" aria-label="按类型筛选"></select></div><div class="lineapart shelfLine"><small id="fileCount"></small>'+button('clearShelf','重置筛选','','plain')+'</div>'+
   '<div id="frJump"></div><div id="shelfResults"></div><details class="shelfTips"><summary>资料来源与本机保存</summary>卷页选自同学共享的《CPU复习资料与试卷汇总》（药学卷王），保留原稿题面、手写批注与已有答案。回忆版可能缺题或有误，供个人复习。讲义和自测为游戏自编，不能视作原卷答案。本机导入的文件与存档分开保存，清除浏览器数据前请备份原件。</details>'
 }
 const alias={'高等数学':'高数','有机化学':'有机 有化','无机化学':'无机','生物化学':'生化','分析化学':'分化','物理化学':'物化','马克思主义基本原理':'马原','毛泽东思想和中国特色社会主义理论体系概论':'毛概','思想道德与法治':'思修 思法','微生物学':'微生','药物化学':'药化','药物分析学':'药分','中医药学概论':'中概 中医药概论','生物药剂学与药物动力学':'药代动 药代动力学','仪器分析':'仪分','药事法规':'法规','数理统计':'数统','天然药物化学':'天药','大学物理':'大物','人体解剖生理学':'解生'};
 function years(t){
  let y=new Set(t.match(/(?:19|20)\d{2}/g)||[]);
  for(let x of t.matchAll(/((?:19|20)\d{2})[-–]((?:19|20)\d{2})/g))if(x[2]-x[1]<=30)for(let z=+x[1];z<=+x[2];z++)y.add(String(z));
  return y.size?[...y]:['年份不详']
 }
 function fill(){
  if(!$('shelfResults'))return;
  const items=[...locals,...all],subjects=[...new Set(items.map(x=>x.c))],ys=[...new Set(items.flatMap(x=>years(x.t)))].sort((a,b)=>(+b||0)-(+a||0));
  if(!subjects.includes(school))school='';
  if(!ys.includes(year))year='';
  $('subjectF').innerHTML='<option value="">全部科目</option>'+options(subjects,school);
  $('yearF').innerHTML='<option value="">年份</option>'+options(ys,year);
  $('typeF').innerHTML='<option value="">类型</option>'+options(kinds,kind);
  results()
 }
 function results(){
  if(!$('shelfResults'))return;
  const terms=q.toLowerCase().trim().split(/\s+/);
  let items=(mode===5?locals:[...locals,...all]).filter(r=>{
   if(school&&r.c!==school||year&&!years(r.t).includes(year)||kind&&r.k!==kind)return false;
   if(mode===1&&r.k!=='期末'||mode===2&&!r.t.includes('回忆')||mode===3&&r.co==null||mode===4&&!favs.has(r.id))return false;
   const desc=[r.c,alias[r.c],r.t,r.k,r.g,r.body||textsById[r.id]||'',years(r.t).join(' ')].join(' ').toLowerCase();
   return terms.every(x=>desc.includes(x))
  });
  if(mode!==5&&mode!==4){
   const rank=x=>x.k==='期末'?0:x.k==='期中'?1:2;
   const priority=STUDIES[s.major].slice(1).map(n=>related[n]);
   const index=x=>{let i=priority.indexOf(x.c);return i===-1?99:i};
   items.sort((a,b)=>rank(a)-rank(b)||orderByYear(b)-orderByYear(a)||index(a)-index(b));
   if(!school&&!q){
    let seen=new Set(),key=r=>r.c+':'+r.k,first=[],more=[];
    for(let t of items){(seen.has(key(t))?more:first).push(t);seen.add(key(t))}
    items=first.concat(more)
   }
  }
  let match=school||items.length&&items.every(t=>t.c===items[0].c)&&items[0].c;
  const pair={'数理统计':10,'药事法规':14,'高等数学':12,'药剂学':5,'中医药学概论':6,'生药学':6,'临床医学概论':7,'生物化学':8,'药物分析学':9,'专业英语（药理方向）':11,'有机化学':13};
  const courseMatch=COURSES.indexOf(match),j=courseMatch>=0?courseMatch:pair[match];
  if($('frJump'))$('frJump').innerHTML=Number.isInteger(j)?button('mock','相关自测 · '+COURSES[j]+'　›',j,'frRelated'):'';
  $('fileCount').textContent='共 '+items.length+' 项　·　'+(mode===5?'仅限本机':'本地阅读');
  $('shelfResults').innerHTML=items.slice(0,limit).map(r=>{
   const star=favs.has(r.id),builtin=!!r.body||!!r.pages||r.co!=null;
   return '<article class="shelfRow"><div class="lineapart"><small>'+esc(r.g)+'　/　'+r.k+'</small><button data-cmd="sStar" data-arg="'+r.id+'" class="sStar" aria-label="'+(star?'取消收藏':'收藏')+'" aria-pressed="'+star+'">'+(star?'★':'☆')+'</button></div><strong>'+esc(r.c)+'</strong><p>'+esc(r.t)+'</p><div class="shelfFoot"><small>'+(textsById[r.id]?'文字版 · 附原卷':r.body?'文字版 · 可搜索':r.pages?(r.pages.length>1?r.pages.length+' 页':'内置长卷'):r.co!=null?(r.co<5?100:60)+' 道例题':Math.ceil(r.size/1024)+' KB · 仅本机')+'</small>'+(builtin?button('sRead',r.body?'阅读正文':r.pages?(focusTerm(r)?'定位考点':marks[r.id]>0?'续读第 '+(marks[r.id]+1)+' 页':textsById[r.id]?'读文字版':'阅读原卷'):'看讲义',r.id):button('localFile','查看文件',r.id))+'</div></article>'
  }).join('')+(items.length>limit?button('sMore','继续查看 · 还有 '+(items.length-limit)+' 项'):'')+
  (items.length?'':'<div class="shelfEmpty">'+(mode===5&&!locals.length?(status||'暂无文件。用上方「导入资料」添加保存在设备上的原卷。'):mode===4&&!favs.size?'点资料旁的星号，放进收藏。':'没有匹配的资料，试试重置筛选。')+'</div>')
 }
 function reset(m){q=school=year=kind='';mode=m;limit=18}
 function db(){
  if(!dbPromise)dbPromise=new Promise((res,rej)=>{
   let req=indexedDB.open('CPULife_Review_1',1);
   req.onupgradeneeded=()=>req.result.createObjectStore('files',{keyPath:'id'});
   req.onerror=()=>rej(req.error);req.onsuccess=()=>res(req.result)
  });return dbPromise
 }
 async function readFiles(){
  try{
   let base=await db();
   locals=await new Promise((res,rej)=>{
    const request=base.transaction('files').objectStore('files').openCursor(null,'prev'),a=[];
    request.onsuccess=()=>{const cur=request.result;if(!cur)return res(a);let {file,...r}=cur.value;a.push(r);cur.continue()};request.onerror=()=>rej(request.error)
   })
  }catch{status='当前浏览器不支持保存导入资料，可继续阅读内置资料。'}
  fill()
 }
 async function storeFiles(arr,del){
  let base=await db();await new Promise((res,rej)=>{
   let tx=base.transaction('files','readwrite'),obj=tx.objectStore('files');
   tx.onabort=tx.onerror=()=>rej(tx.error);tx.oncomplete=()=>res();
   if(del)obj.delete(del);else arr.forEach(r=>obj.add(r))
  });await readFiles()
 }
 function add(){
  pop('导入本机资料','<p>支持 PDF、图片、Word、PPT、Excel、TXT 和 ZIP，可多选。建议按科目分批导入。</p><label>课程<input class="uniPick" id="localName" maxlength="40" placeholder="例如 管理学" value="'+esc(school)+'"></label><div class="pairs"><label>年份<input id="localYear" class="uniPick" inputmode="numeric" maxlength="4" placeholder="选填"></label><label>类别<select class="uniPick" id="localKind">'+options(kinds,kind||(mode===1?'期末':'复习'))+'</select></label></div><input id="localList" type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.zip"><small>同课程、同名且大小一致的文件会被跳过。文件只保存在当前浏览器，游戏存档不含这些文件。请保留原件。</small>'+button('localConfirm','保存到本机','','primary')+button('done','取消'))
 }
 let saving=false,previewURL;
 async function commit(){
  if(saving)return;
  let c=$('localName').value.trim(),yr=$('localYear').value.trim(),k=$('localKind').value,files=Array.from($('localList').files);
  if(!c||!files.length)return toast('请填写课程并选择文件');
  if(yr&&!/^(?:19|20)\d{2}$/.test(yr))return toast('年份填四位数字，或留空');
  if(files.some(f=>!f.size||!/[.](pdf|png|jpe?g|webp|txt|docx?|pptx?|xlsx?|zip)$/i.test(f.name)))return toast('含空文件或格式不支持');
  let input=$('localList'),seen=new Set(locals.map(r=>[r.c,r.t,r.size].join('|'))),now=Date.now();
  let arr=files.map((f,i)=>({id:'f'+now+'_'+i,c,k,t:(yr?yr+' · ':'')+f.name,g:'本机',size:f.size,file:f.slice()})).filter(r=>{let sig=[r.c,r.t,r.size].join('|');if(seen.has(sig))return false;seen.add(sig);return true});
  if(!arr.length)return toast('同科目下已保存同名、同大小的资料');
  saving=true;try{await storeFiles(arr);if(modal.open&&input===$('localList')){reset(5);jump()}toast('已保存 '+arr.length+' 份资料到本机')}catch{toast('无法保存，请检查浏览器权限或剩余空间')}finally{saving=false}
 }
 function release(){if(previewURL)URL.revokeObjectURL(previewURL);previewURL=null}
 modal.addEventListener('close',release);
 async function fileInfo(id){
  try{
   const b=await db(),r=await new Promise((ok,fail)=>{const t=b.transaction('files').objectStore('files').get(id);t.onsuccess=()=>ok(t.result);t.onerror=()=>fail(t.error)});
   if(!r)return readFiles();
   release();const ext=r.t.split('.').pop().toLowerCase(),type=({pdf:'application/pdf',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',png:'image/png',txt:'text/plain'})[ext]||'application/octet-stream';
   previewURL=URL.createObjectURL(r.file.slice(0,r.size,type));
   const display=type.startsWith('image/')?'<img src="'+previewURL+'" style="max-width:100%" alt="资料">':ext==='pdf'?'<iframe title="PDF 预览" style="width:100%;height:45vh;border:none" src="'+previewURL+'"></iframe>':ext==='txt'?'<pre style="white-space:pre-wrap">'+esc(await r.file.slice(0,90000).text())+'</pre>':'<p>保存原件后，用本机应用打开。</p>';
   pop(r.c+' · 本机','<p style="overflow-wrap:anywhere">'+esc(r.t)+'</p>'+display+'<a class="uniDownload" href="'+previewURL+'" download="'+esc(r.t)+'">保存原件</a>'+button('sDelete','移除本机副本',id,'danger')+button('done','返回'))
  }catch{toast('本机文件读取失败')}
 }
 function keep(){try{HostStore.setItem(prefs,JSON.stringify([...favs]))}catch{toast('收藏仅本次有效')}}
 document.addEventListener('input',e=>{if(e.target.id==='findFile'){q=e.target.value;limit=18;results()}});
 document.addEventListener('change',e=>{
  let id=e.target.id,val=e.target.value;
  if(id==='subjectF')school=val;else if(id==='yearF')year=val;else if(id==='typeF'){kind=val;if([1,3].includes(mode)){mode=0;render(true)}}else return;
  limit=18;results()
 });
 function handle(cmd,arg,i){
  switch(cmd){
   case 'myInk':Pad410.list();break;
   case 'toInk':Pad410.goto(arg);break;
   case 'again43':resume43();break;
   case 'sRead':openItem(arg);break;
   case 'nextGuide':guide(all.find(r=>r.co===Math.floor(i/20)),i%20);break;
   case 'shelf':reset(0);jump();break;
   case 'sRelated':reset(0);school=related[i]||'';jump();break;
   case 'localAdd':add();break;
   case 'localConfirm':commit();break;
   case 'localFile':fileInfo(arg);break;
   case 'sDelete':pop('移除已导入的副本','只会移除本浏览器中的这份资料，设备上的原件不受影响。'+button('sErase','确认移除',arg,'danger')+button('done','取消'));break;
   case 'sErase':storeFiles([],arg).then(()=>{favs.delete(arg);keep();modal.close();toast('已移除本机副本')}).catch(()=>toast('未能移除'));break;
   case 'sMode':mode=i;kind='';limit=18;if(i>=4)reset(i);render(true);break;
   case 'clearShelf':reset(0);render(true);break;
   case 'sMore':limit+=18;results();break;
   case 'sStar':if(favs.has(arg))favs.delete(arg);else favs.add(arg);keep();results();break;
   default:return false
  }return true
 }
 return {card50(code){
 const [id,p,line]=code.split('-'),r=scans.find(x=>x.id===id),k=id+'-'+p,leaf=r?.pages?.[+p];if(!leaf)return '';
 const root=document.createElement('div');root.innerHTML=typeset(clearPages[leaf.parts[0][0]]||'');
 const rows=Array.from(root.querySelectorAll('.rxQ,.rxOpts>div,.rxIndent,h3,aside'));
 let n=rows.find((e,i)=>(stable45[k]?.[i]??i)===+line);if(!n)return '';
 let h=n.outerHTML;n=n.nextElementSibling;
 while(n&&!n.matches('.rxQ,h3')){h+=n.outerHTML;n=n.nextElementSibling}
 return h
},
notes:Pad410,scanById:id=>scans.find(r=>r.id===id),revisit(id,n,row){
    let r=scans.find(a=>a.id===id);if(!r?.pages?.[n])return toast('这份卷页不在当前版本中');
    openScan(r);if(readIndex!==n)showPage(n);
    let stage=$('rxStage'),line=stage?.querySelector('[data-line="'+row+'"]');
    if(line){line.classList.add('picked50');stage.scrollTop+=line.getBoundingClientRect().top-stage.getBoundingClientRect().top-34}
  },page,fill,readFiles,handle,clearRead}
})();

const Songs=(()=>{
 let context,gain,bgm,ready=false,loading=false,enabled=true,volume=38;
 const pref='cpulife.song';
 try{let m=JSON.parse(HostStore.getItem(pref));if(typeof m?.on==='boolean')enabled=m.on;if(Number.isInteger(m?.v)&&m.v>=0&&m.v<=100)volume=m.v}catch{}
 function store(){try{HostStore.setItem(pref,JSON.stringify({on:enabled,v:volume}))}catch{}}
 const startToggle=document.createElement('label');
 startToggle.id='startSong';startToggle.innerHTML='<input id="withSong" type="checkbox"> 音乐';
 $('semStart').insertAdjacentElement('afterend',startToggle);
 $('withSong').checked=enabled;
 $('withSong').onchange=e=>{enabled=e.target.checked;store();refresh();if(ready)sync()};
 function refresh(){
   $('sound').innerHTML=icon((enabled&&volume>0)||s.sound?'volume':'mute');
   $('sound').title='湖边的午后 · 音乐与音效';
   $('withSong').checked=enabled;
   balance()
 }
 function balance(){
   let muted=modal.open&&!!$('modalBody').querySelector('.question'),w=enabled&&!document.hidden?volume/100*(muted?.32:1):0;
   if(gain&&context.state==='running')gain.gain.setTargetAtTime(w,context.currentTime,.09)
 }
 async function sync(){
  if(!ready)return;
  try{
   if(document.hidden||!enabled||volume===0){if(context&&context.state==='running')await context.suspend();return}
   if(!context){let C=window.AudioContext||window.webkitAudioContext;if(!C)return;context=new C();gain=context.createGain();gain.gain.value=0;gain.connect(context.destination)}
   if(context.state!=='running')await context.resume();
   if(!bgm&&!loading){
    loading=true;
    try{
     let data=new Uint8Array(await (await fetch("/games/cpu-life/assets/6d4add6eff5d04b2.mp3")).arrayBuffer());
     let clip=await context.decodeAudioData(data.buffer);
     bgm=context.createBufferSource();bgm.buffer=clip;bgm.loop=true;bgm.connect(gain);bgm.start()
    }finally{loading=false}
   }
   balance()
  }catch{enabled=false;store();refresh();toast('本次音乐未能播放，可在声音设置中重试')}
 }
 function panel(){
  pop('音乐与音效','<div class="libraryIntro"><small>CPUlife　/　校园原声</small><b>湖边的午后</b><small>钢琴与木吉他　·　循环播放</small></div>'+button('songToggle','背景音乐　'+(enabled?'开':'关'),0,enabled?'primary':'')+
  '<label>音乐音量　<b id="volOut">'+volume+'%</b><input type="range" id="volSong" class="bgVol" min="0" max="100" value="'+volume+'"></label>'+button('fxToggle','操作音效　'+(s.sound?'开':'关'))+'<small>答题时音乐自动降低，切到后台时暂停。</small>'+button('done','完成'));
  $('volSong').oninput=e=>{volume=+e.target.value;$('volOut').textContent=volume+'%';store();refresh();sync()}
 }
 function handle(cmd){
  if(cmd==='songToggle'){enabled=!enabled;if(enabled&&volume===0)volume=38;store();refresh();sync();panel();return true}
  if(cmd==='fxToggle'){s.sound=!s.sound;save();tone();refresh();panel();return true}
  return false
 }
 new MutationObserver(balance).observe($('modalBody'),{childList:true});
 modal.addEventListener('close',balance);
 document.addEventListener('visibilitychange',sync);
 window.addEventListener('pagehide',()=>{if(context)context.suspend().catch(()=>{})});
 window.addEventListener('pageshow',sync);
 function unlock(e){
  if(!e.isTrusted||(!$('welcome').hidden&&!e.target.closest?.('#enter')))return;
  ready=true;if(!bgm||context.state!=='running')sync()
 }
 document.addEventListener('click',unlock,true);
 document.addEventListener('keydown',e=>{if($('welcome').hidden||e.key==='Enter'&&$('nickname')===e.target){ready=true;if(!bgm||context.state!=='running')sync()}});
 return {play50(){if(!enabled||!volume){enabled=true;if(!volume)volume=38;store();refresh()}ready=true;sync()},handle,panel,refresh,get state(){return [context?.state,bgm?.buffer?.duration,gain?.gain.value,enabled,volume]}}
})();

const hasLook=o=>!!o&&Number.isInteger(o.skin)&&!!skins[o.skin];
let editing=false,chosen=null;
function openLooks(isEdit){
 if(modal.open)modal.close();stop();editing=isEdit&&hasLook(s);chosen=editing?s.skin:null;
 const w=$('welcome');w.hidden=false;$('app').hidden=true;w.style.backgroundImage='url("'+ASSETS.gate+'")';
 $('nickname').value=editing?s.nickname||'':'';
 $('enroll').textContent=editing?'我的学生证':s.day>1||s.studyCount||s.open?'欢迎回来':'新生报到';
 $('welcomeText').textContent=editing?'换个造型，继续今天的校园生活。':s.day>1||s.studyCount||s.open?'已找到第 '+s.day+' 天的存档，选好形象就能继续。':'从四个造型中选一个，还能捏脸、换装。';
 $('enter').innerHTML=(editing?'保存形象':s.day>1||s.studyCount||s.open?'继续游戏':'进入校园')+icon('arrow');
 $('reassure').textContent=editing?'在日记的人物画册里查看你的动态形象':'捏好的形象会出现在地图、头像和人物画册里';
 $('firstMode').value=String(s.tales.mode);$('modeLine').hidden=editing;
 School.setup();$('abortLook').hidden=!editing;$('semStart').hidden=!!editing;$('semToggle').checked=s.calendar.on;
 $('choices').innerHTML=skins.map((v,i)=>'<button data-avatar="'+i+'" type="button" aria-pressed="'+(chosen===i)+'">'+Cast.art(i)+'<img alt="" src="'+ASSETS.actors[v[0]]+'"><span class="acLabel">'+Wardrobe.shapes[i]+'</span></button>').join('');
 dress=editing?{...s.style}:null;turn=0;updateDress();$('enter').disabled=chosen===null;window.scrollTo(0,0)
}
$('choices').onclick=e=>{let b=e.target.closest('button[data-avatar]');if(!b||chosen===+b.dataset.avatar)return;chooseStyle(+b.dataset.avatar);
 for(let k of $('choices').children)k.setAttribute('aria-pressed',k===b?'true':'false');$('enter').disabled=false}
$('nickname').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)$('enter').click()}
$('abortLook').onclick=()=>{if(editing)showWorld()}
$('changeStyle').onclick=studio;
$('enter').onclick=()=>{if(chosen===null)return;if(!editing){s.tales.mode=+$('firstMode').value;tab=s.tales.mode===2?'shelf':'actions'}if(!editing)s.calendar.on=$('semToggle').checked;School.set(+$('majorPick').value,!editing&&!s.studyCount&&s.day===1);s.skin=chosen;s.style={...dress};s.nickname=safeName($('nickname').value);showWorld()}
function showWorld(){
 if(!hasLook(s))return openLooks(false);
 $('welcome').hidden=true;$('app').hidden=false;$('profile').style.display='';editing=false;window.scrollTo(0,0);
 render(true);if(s.activeQuiz!==null)quiz();else considerInvite();
}
function schoolmate(n){Story.peer(n-4)}
const Diary40=(()=>{
 const faces=["/games/cpu-life/assets/c98f00d7b14361c9.webp","/games/cpu-life/assets/b8fb532db319a033.webp","/games/cpu-life/assets/e3d4ba1f38524fa7.webp","/games/cpu-life/assets/fde79a9b1b2f94a5.webp","/games/cpu-life/assets/a69aeef5cbcb6df2.webp","/games/cpu-life/assets/4deb3954208dba6e.webp","/games/cpu-life/assets/496ccb3cfd06fc6b.webp","/games/cpu-life/assets/98865adc78c4c3fa.webp","/games/cpu-life/assets/5aea324adf224b53.webp","/games/cpu-life/assets/fdf7b630e1a43336.webp","/games/cpu-life/assets/e651f291556e78dd.webp","/games/cpu-life/assets/672fa7312c2d0ed8.webp"];
 const still=["/games/cpu-life/assets/00e2d30ca9f88c50.webp","/games/cpu-life/assets/42e113422a020a97.webp","/games/cpu-life/assets/bc3db0d3161b8815.webp","/games/cpu-life/assets/4e2597339ea377ed.webp","/games/cpu-life/assets/6126d4821eb30d0a.webp","/games/cpu-life/assets/dd103202883bfc09.webp","/games/cpu-life/assets/a154d2b182d8342f.webp","/games/cpu-life/assets/2a2f981991620ce4.webp","/games/cpu-life/assets/5f4e1d29d1e0dd6d.webp"];
 const pic=n=>n<9?still[n]:Frames.photo(n-9);
 const leads=["/games/cpu-life/assets/a14592dab4bd4e33.webp","/games/cpu-life/assets/9cc81e712dc0a484.webp","/games/cpu-life/assets/d2c2bc0d156c4700.webp","/games/cpu-life/assets/634940996fd6e615.webp","/games/cpu-life/assets/2785cc1025fc090c.webp","/games/cpu-life/assets/9e535c46f3e187a5.webp","/games/cpu-life/assets/40cd9a3c548524c8.webp","/games/cpu-life/assets/2cd0323c794a970b.webp","/games/cpu-life/assets/0cfac91946398152.webp","/games/cpu-life/assets/d1602f19e6e24aac.webp","/games/cpu-life/assets/ec495439bd2123a2.webp","/games/cpu-life/assets/b3e621fc0bb8204c.webp"];
 const name=i=>Life.peers[i];
 const mood=(i,n=0,cls='')=>'<img class="feeling '+cls+'" alt="'+name(i)+' · '+['微笑','担心','惊喜','开心'][n]+'" src="'+faces[n*3+i]+'">';

 const self=(j,text)=>'<div class="say40 reply"><img class="feeling" alt="我的表情" src="'+leads[j*4+s.skin]+'"><div><b>'+escapeText(s.nickname||'我')+'</b><p>'+text+'</p></div></div>';
 function sheet(k){return '<div class="emote40">'+Array.from({length:k<4?3:4},(_,n)=>k<4?'<img src="'+leads[n*4+k]+'" alt="'+['微笑','惊讶','开心'][n]+'">':mood(k-4,n)).join('')+'</div>'}
 const episodes=[
  [1,0,0,'初到药大','到哪儿了？我拎着两个箱子，在宿舍楼下转了三圈。你能认出我吧？',
   ['去宿舍碰头','我把蓝箱子举高一点。看到了吗？就是那个快被箱子压倒的人。','dorm',0],
   ['先吃饭，食堂见','我就猜到你饿了！靠窗那张桌子，给你留了个位子。','canteen',15]],
  [0,1,1,'长椅下的橘子','刚才长椅下面一直有动静，我找了半天才发现是只猫。它好像认识你。',
   ['蹲下来等它靠近','你刚蹲下它就翻肚皮了。怎么我等了十分钟它还躲着？','campus',1],
   ['给它拍张寻主照','刚发到校园墙就有人认出来了。原来它叫橘子，有人一直在照顾它。','campus',1]],
  [2,2,2,'雨停的那一分钟','湖面上有两道彩虹！带相机出来，我只剩最后一张底片了。',
   ['把最后一张留给湖面','水波一晃，照片里竟然有四道彩虹。我们给它起个名字吧。','bridge',2],
   ['给撑伞的人拍张照','每次都是我给别人拍。今天这张，洗出来记得送我一份。','bridge',2]],
  [1,5,1,'差点放弃的吉他','今晚要上台了。我刚刚又把最后四小节弹错了。能来听一遍吗？',
   ['坐第一排给他打拍子','你在台下比我还紧张吧？不过这次我一口气弹完了。','campus',5],
   ['一起把结尾改简单些','最后一个和弦落下的时候，我终于敢抬头了。原来大家都在笑。','campus',5]],
  [0,3,0,'书里的一朵花','义卖摊新收的旧书里，夹了一张压花书签。背面有一行字，像是写给谁的。',
   ['先去找捐书的学姐','她说这是大一那年在药大捡的第一片花瓣。她把它送给了我们。','library',3],
   ['抄下留言，替她珍藏','“下一页，也许是春天。”我找了个信封，把花和这句话装在了一起。','library',3]],
  [2,27,1,'天文角缺一张照片','我们要办一次小展览。没拍到流星，能用什么来讲那天的故事？',
   ['展出你拍的天空','我把照片排成了一条时间线，从雨后到月升。最后一张，是你指给我看的那颗星。','bridge',29],
   ['把大家看星星的样子留下来','我们围在一起认星座的那张，居然是大家投票选出的封面。','campus',28]],
  [1,4,2,'留一个位置','下雪了！我和乔乔堆了个雪人，刚好缺个名字。要不要来一起想？',
   ['叫它「早八」','那它可真自律，明天早上八点肯定还在原地。','campus',4],
   ['把围巾给它，再拍张照','好！等雪化了，至少我们还有这张合照。','campus',4]],
  [0,6,1,'小店最后一班','还剩一小箱没拆封的物资，等我们毕业以后，这家小店会怎么样？',
   ['给下一届留本手写账','我在第一页写了你的名字。第二页是我们第一次算错的那笔账。','startup',6],
   ['约学弟学妹现场交接','他们问的第一个问题，跟我们当年一模一样。你说巧不巧？','startup',6]],
  [2,7,0,'合影里的空位','三、二……先等一下！这张照片里怎么又少了一个人？',
   ['让相机倒计时，一起跑过去','十秒钟刚好够跑到你身边。快看，连风都把我的头发吹起来了！','campus',7],
   ['请路过的同学帮个忙','他连拍了三张。最后一张大家都笑场了，我偏偏最喜欢它。','campus',7]]
 ];
 function next(){
   let c=s.days40.cards,k=c.length;if(k>=9||c[k-1]?.[1]===s.day)return -1;
   if(k===6&&seasonOf(s)!==3&&s.life.year<3)return -1;
   if(k>=7&&s.life.year<3)return -1;
   return k
 }
 function before(k){
  let a=s.days40.cards[k-3]?.[0];if(a==null)return '';
  return [
   ['那天你帮我把箱子抬回宿舍。今天还想麻烦你一件事。','还记得食堂靠窗的座位吗？我把吉他放在那儿了。'],
   ['橘子现在看到我也会翻肚皮了。','你给橘子拍的照片，已经被贴在校园墙上了。'],
   ['你还留着那张湖上的彩虹吗？','我还留着你给我拍的那张撑伞照。'],
   ['你打拍子的样子，我还记得。','那段改过的结尾，我现在还在用。'],
   ['那片花瓣还夹在我的账本里。','那封压花信，后来一直放在小店柜台。'],
   ['从彩虹到月升那组照片，该加一张新的了。','上次展览的封面上，拿相机的人没能入镜。']
  ][k-3]?.[a]||''
 }
 function line(k){return k===6&&seasonOf(s)!==3?'翻到冬天堆雪人的照片了。我们一直没给它起名字，要不要补上？':episodes[k][4]}
 function card(k){
  const [who,img,m,title]=episodes[k];
  return '<section class="post40"><div class="pView"><img src="'+pic(img)+'" alt="'+title+'"><span>'+mood(who,m)+name(who)+' · '+title+'</span>'+button('mFold','收起')+'</div><div class="pNote"><p>'+line(k)+'</p><div>'+button('mGo','回消息'+icon('arrow'),'','primary')+button('mNext','自己逛逛','','plain')+'</div></div></section>'
 }
 const note=(i,m,text)=>'<div class="say40">'+mood(i,m)+'<div><b>'+name(i)+'</b><p>'+text+'</p></div></div>';
 function open(k){
   let row=episodes[k];if(!row)return;
   const [i,img,m,title]=row,done=s.days40.cards[k];
   if(done){let op=row[done[0]+5];return pop(title,'<img class="postPhoto40" src="'+pic(op[3])+'" alt="'+title+'"><small>第 '+done[1]+' 天</small>'+self(2,op[0])+note(i,3,op[1])+button('d40Book','翻回故事簿'))}
   if(next()!==k)return book();
   pop(title,note(i,m,before(k)+line(k))+row.slice(5).map((a,j)=>button('d40Pick',a[0],2*k+j,j?'':'primary')).join('')+button('done','先自己逛逛','','plain')+'<small>回复不消耗时间和体力。今天步行时，'+name(i)+'会陪你一起走。</small>')
 }
 function choose(n){
   const k=Math.floor(n/2),j=n%2;
   if(next()!==k||!episodes[k])return;
   const row=episodes[k],i=row[0],op=row[5+j],a=s.days40,bond=s.life.bond[i];a.cards.push([j,s.day]);a.together=i;
   s.life.bond[i]=Math.min(10,bond+1);NX.stats(s,4,0,-3);
   Engine.log(s,name(i)+' · '+row[3]+'。'+op[0]+'。');tone();render();
   let go=op[2],dest=go==='campus'?'一起去广场':go==='bridge'?'一起去湖心桥':'一起去'+place(go).name;
   pop(row[3],self(j?1:0,op[0])+note(i,j?2:3,op[1])+notice((bond<10?'好感 +1　':'')+'心情 +4　压力 −3')+button('d40Go',dest,k,'primary')+button('done','在附近逛逛'));
   Frames.play([name(i)+' · '+row[3],op[0],pic(op[3])])
 }
 function book(){
  let store=s.days40,k=next(),last=store.cards.length,j=store.together;
  pop('同行故事簿','<p class="d40Intro">校园里的小事，朋友都记得。已收藏 '+last+' / 9。</p>'+
   (j>=0?button('d40Alone','今天和'+name(j)+'同行 · 改为独自走走'):'')+
   (k>=0?button('d40Open',name(episodes[k][0])+' · '+episodes[k][3]+'　新消息',k,'primary'):
    last===9?notice('九段回忆都在这里了。'):notice(store.cards[last-1]?.[1]===s.day?'你们刚见过，明天再来看看。':last===6?'下一段故事在冬日或大四开启。':'下一段故事在大四开启。'))+
   store.cards.map((b,n)=>button('d40Open','<img src="'+pic(episodes[n][b[0]+5][3])+'" alt=""><span>'+episodes[n][3]+'<small>第 '+b[1]+' 天 · '+name(episodes[n][0])+'</small></span>'+icon('right'),n,'d40Memory')).join('')+
   button('done','合上故事簿'))
 }
 function link(){return button('mail42',icon('friends')+'　朋友来信 · '+s.tales.letters.reduce((n,l)=>n+l.length,0)+' / 9','','whole')+button('d40Book',icon('friends')+'　同行故事簿　'+s.days40.cards.length+' / 9'+(next()>=0?'　· 新消息':''),'','whole')}
 function handle(cmd,i){
   if(cmd==='d40Book')book();
   else if(cmd==='d40Open')open(i);
   else if(cmd==='d40Pick')choose(i);
   else if(cmd==='d40Go'){
     let r=s.days40.cards[i];if(!r)return true;
     let go=episodes[i][5+r[0]][2];modal.close();tab='actions';
     if(matchMedia('(max-width:930px)').matches)$('stats').scrollIntoView({block:'start'});
     if(go==='bridge')World.moveTo(true,[6,7]);else World.moveTo(false,go==='campus'?[11,6]:go)
   }
   else if(cmd==='d40Alone'){s.days40.together=-1;render();book()}
   else return false;
   return true
 }
 return {mood,pic,link,next,open,card,handle,note,self,sheet}
})();

const Letters42=(()=>{
 const all=[
  {
   title:'差三块钱',pictures:[22,17,28],mark:1,
   past:['你上次在长椅旁等橘子自己过来，我记得你特别有耐心。','上次你一张寻主照就找到了橘子的主人，这回也帮我看看？'],
   chapters:['收摊后的零钱盒','一笔奇怪的收入','第三张收据'],
   first:'义卖结束了。账上写着 86 块，我数了两遍，盒子里有 89 块。要不你来数第三遍？',
   middle:['你翻出来的那张小票，背面写着“替下一位付”。可他没写替谁付。','你问到的那位同学说，他多放了三块，想给下一个买书的人打个折。'],
   late:['接力签刚挂出去，已经有人续上第二棒了。有人问，能把这件事写进下一届的交接本吗？','我把你留的那本书放在摊位上。今天有人看完又送回来了，扉页多了一张纸条。你猜上面写了什么？'],
   choices:[
    [['把每张小票按时间排一遍','你看，最后一张卷进胶带里了。我回去拆开，明天告诉你。'],['我去问问最后来买书的同学','他还在图书馆门口等车！你先去，我把零钱盒收好。']],
    [['给下一本书挂张接力签','就写“有位同学替你付过三块钱”。不留名字。'],['买一本三块钱的旧书，给大家轮流看','我知道哪本合适。那本《小王子》，有人在里面画过一只猫。']],
    [['慢慢写，把这三天都记下来','那就从“我数了两遍零钱”写起。写到第三遍的时候，你来了。'],['留一页空白，让下个同学接着写','好。那我们只在页脚画两只小猫。以后谁认出来了，再讲给他听。']]
   ],
   gifts:['义卖手账','接力书签'],echo:['我又把零钱数了两遍。这次对了，居然有点失望。','接力签还在传，最后一页又有人画了一只猫。']
  },
  {
   title:'八秒钟的校园',pictures:[41,5,23],mark:0,
   past:['还认得开学那只蓝箱子吧？我一直没修它那个咔哒响的轮子。','还记得食堂靠窗那张桌子吗？我又去坐了。'],
   chapters:['空白的开场','戴上另一只耳机','播出前十分钟'],
   first:'我给校园广播剪的片头，开头空了八秒。你觉得，闭着眼睛怎么听出这是药大？',
   middle:['昨晚咱们录的车铃声里，有人边骑边喊“等一下”。我倒回去听了三遍。','食堂那一段录进去了两把勺子碰在一起的声音。后面还有句“这里有人吗”。'],
   late:['你坚持留下来的那句人声，主持人听了也喜欢。他问，片尾要报咱俩的名字吗？','你重新录的那段环境声放在开头，真有刚到学校的感觉。片尾还有两秒，你想怎么收？'],
   choices:[
    [['去校门口录一排自行车铃','我带录音笔，你来按铃。先说好，别按我那辆，哑的。'],['去食堂，听餐盘和勺子碰在一起','行，挑晚饭最后十分钟。顺便留两碗面，我饿了。']],
    [['留着吧，这句话才像校园','我也这么想。尤其是那句说完以后，旁边有人笑了。'],['重录一次，给听众留点想象','那就还是老地方。今天我保证，录音的时候不在旁边拆饼干。']],
    [['报上名字，我来念','可以！你念到我名字那儿，怎么笑得比我还大声。'],['最后只说一句“明天见”','刚播完，楼下就有人也跟着说了一句。听到了吗？']]
   ],
   gifts:['广播站署名卡','八秒声景卡'],echo:['刚刚有人听声音认出了你！下期还来吗？','今天从广播站出来，又有人跟我说了句“明天见”。']
  },
  {
   title:'没有星星的观星夜',pictures:[18,19,20],mark:2,
   past:['拍彩虹那天你选了湖面，我现在也总是习惯先往水里看。','你帮我拍的那张撑伞照，一直夹在星图里。'],
   chapters:['云量百分之百','一张给新生的星图','熄灯以前'],
   first:'望远镜架好了，云也到齐了。操场上还有七个新同学，背着包眼巴巴地看我。怎么办？',
   middle:['昨天你带大家把路灯连成北斗七星。有个新生真的画下来了，还来问能不能印成社团明信片。','昨晚你给他们指了天上的星星应该在哪儿。一早就有人发来一张手绘的空白星图，说想做明信片。'],
   late:['你画的七个点我拿去试印了。今天放晴，要不要带着卡片回操场？','你留的那个小窗口，正好框得住月亮。大家都说今晚想去操场再试试。'],
   choices:[
    [['用路灯摆一个北斗七星','第三盏坏了。没事，我站到那里去，举着手电筒。'],['闭上眼睛，听你讲星空的方位','那你站在我对面当北方。别走，我没有指南针。']],
    [['把七个人各自站的位置点上去','那一粒蓝点是你。我本来想画大一些，又怕你认出来。'],['把正中间剪成取景框','我剪歪了两张，第三张刚刚好。第一张歪的，留给我。']],
    [['去！这次换我给大家指方向','看，那个最先认出北斗的人，是你。下次招新，讲解就拜托你了。'],['带相机，把七个人都拍进去','这次记得开倒计时。你也在镜头里，才算一张完整的合照。']]
   ],
   gifts:['手绘星图','星空合照'],echo:['新来的同学在找那位会指北斗的学长或学姐。你有空吗？','你拍的合照我洗了两份，有一份在社团活动室的窗台上。']
  }
 ];
 const seq=i=>s.tales.letters[i],who=i=>Life.peers[i],done=i=>seq(i).length===3;
 const available=i=>!done(i)&&seq(i)[seq(i).length-1]?.[1]!==s.day;
 const memory=i=>s.days40.cards[all[i].mark]?.[0];
 function script(i,k){
  const a=all[i],m=seq(i),mark=m[0]?.[2]??(memory(i)==null?0:memory(i)+1);
  if(k===0)return (mark?a.past[mark-1]:'')+a.first;
  if(k===1)return a.middle[m[0][0]]+(i===0?'这笔钱要怎么用？':i===1?'要剪掉吗？':'你觉得哪种好？');
  return a.late[m[1][0]]
 }
 function status(i){
  const a=all[i],m=seq(i);
  return done(i)?'已珍藏 · '+a.gifts[m[2][0]]:available(i)?a.chapters[m.length]+'　›':'明天再续 · 第 '+(m.length+1)+' 封'
 }
 function link(i){
  const m=seq(i),j=m.length,a=all[i];
  return (j?'<p class="echo42">'+(j===3?a.echo[m[2][0]]:'上次你说“'+a.choices[j-1][m[j-1][0]][0]+'”。我记着呢。')+'</p>':'')+
   button('letter42',a.title+' · '+(available(i)?'读信':j===3?'看纪念品':'翻旧信'),i,'post42')
 }
 function book(){
  pop('朋友来信','<p class="tips42">每位朋友有三封信。回信后，下一封会在游戏里的第二天送到。随时都能回来看。</p>'+
   all.map((a,i)=>button('letter42',Diary40.mood(i,done(i)?3:0)+'<span><small>'+who(i)+'　'+seq(i).length+' / 3</small><b>'+a.title+'</b><strong>'+status(i)+'</strong></span>',i,'mail42')).join('')+
   button('done','收好信件','','plain'))
 }
 function stage(i,k,sub){
   const a=all[i],h=a.pictures[k];
   return '<div class="scene42" style="background-image:url('+Frames.photo(h)+')"><canvas id="self42" width="500" height="500" aria-label="我的表情"></canvas>'+Cast.art(i+4,'partner42')+'<em>'+sub+'</em></div>'
 }
 function show(i,k=seq(i).length){
  const a=all[i],m=seq(i);if(!a||k<0||k>m.length)return;
  if(k===3||!available(i)&&k===m.length)return history(i);
  const entry=m[k],choice=entry?a.choices[k][entry[0]]:null;
  const sub=(entry?'第 '+entry[1]+' 天　·　':'')+a.chapters[k],ready=!entry;
  const offer=a.choices[k].map((p,j)=>button('reply42',p[0],i*100+k*10+j,j?'letterB42':'primary')).join('');
  const after=choice?'<div class="myReply42">'+escapeText(s.nickname||'我')+'　·　'+choice[0]+'</div>'+Diary40.note(i,entry[0]?2:3,choice[1])+
   (k===2?'<div class="keepsake42">✦　'+a.gifts[entry[0]]+'　·　'+who(i)+'的纪念品</div>':''):'';
  pop(a.title+'　'+(k+1)+' / 3',stage(i,k,sub)+
    '<div class="speech42"><b>'+who(i)+'</b><p>'+script(i,k)+'</p></div>'+
    (ready?offer:after)+
    (m.length?button('archive42','翻看与'+who(i)+'的来信',i,'plain'):'')+button('mail42','所有来信','','plain'));
  LiveFace.paint($('self42'),s.skin,s.style,0,ready?[1,0,2][k]:entry[0]?3:2)
 }
 function history(i){
  const m=seq(i),a=all[i];if(!m.length)return show(i);
  const gift=m.length===3?a.gifts[m[2][0]]:'';
  pop(who(i)+' · '+a.title,
   (gift?stage(i,2,'纪念品 · '+gift)+Diary40.note(i,3,a.echo[m[2][0]]):'')+
   (!gift?(available(i)?button('letter42','打开新信 · '+a.chapters[m.length],i,'primary'):notice('下一封信明天到。')):'')+
   m.map(([j,d],k)=>button('read42','<b>第 '+d+' 天　'+a.chapters[k]+'</b><small>我说　'+a.choices[k][j][0]+'</small>',i*10+k,'record42')).join('')+
   button('mail42','所有来信')+button('done','回到校园','','primary'));
  if(gift)LiveFace.paint($('self42'),s.skin,s.style,0,2)
 }
 function reply(q){
   let i=Math.floor(q/100),k=Math.floor(q%100/10),j=q%10;
   if(!all[i]||j>1||k!==seq(i).length||!available(i)||s.activeQuiz!==null)return;
   let a=all[i],mark=memory(i);
   seq(i).push([j,s.day,mark==null?0:mark+1]);
   const before=s.life.bond[i];s.life.bond[i]=Math.min(10,before+1);NX.stats(s,3,0,-2);
   Engine.log(s,who(i)+' · '+a.chapters[k]+'。'+a.choices[k][j][0]+'。'+(k===2?'收到'+a.gifts[j]+'。':''));
   render();show(i,k);toast((before<10?'好感 +1　':'')+'心情 +3　压力 −2')
 }
 function handle(cmd,n){
   if(cmd==='mail42')book();
   else if(cmd==='letter42'&&all[n])show(n);
   else if(cmd==='archive42'&&all[n])history(n);
   else if(cmd==='read42'&&all[Math.floor(n/10)])show(Math.floor(n/10),n%10);
   else if(cmd==='reply42')reply(n);
   else return false;
   return true
 }
 return {handle,link}
})();

const Desk40=(()=>{
 let draft='',subject=0,lastTick='',finished='',claimed=new Set();
 function week410(d){
 if(!d.history.length)return '';
 let days=[],max=1,total=0;
 for(let j=6;j>=0;j--){
  let dt=new Date();dt.setHours(12,0,0,0);dt.setDate(dt.getDate()-j);
  let k=dt.getFullYear()+'-'+String(dt.getMonth()+1).padStart(2,'0')+'-'+String(dt.getDate()).padStart(2,'0');
  let m=d.history.reduce((a,h)=>h[0]===k?a+h[2]:a,0);
  days.push([j?'日一二三四五六'[dt.getDay()]:'今',m]);total+=m;max=Math.max(m,max)
 }
 return '<details class="week410"><summary>近七天自习　'+total+' 分钟</summary><div>'+days.map(([day,n])=>'<div><b>'+n+'</b><i style="height:'+Math.max(2,Math.round(55*n/max))+'px"></i>'+day+'</div>').join('')+'</div><small>按最近 40 条已领取的自习记录统计，单位为分钟。</small></details>'
}
function dial(f,ms){
 const done=ms<=0,paused=!f.end;
 $('readout410').textContent=fmt(ms);
 $('ring410').style.strokeDashoffset=(100*ms/(f.min*60000)).toFixed(2);
 $('status410').textContent=done?'这一段，完成了':paused?'暂停中':Five.together()?'双人自习中':'正在专注';
 const go=$('quietPause');go.dataset.cmd=done?'deskGet':'quietPause';
 go.innerHTML=done?'领取奖励':paused?'▶　继续':'Ⅱ　暂停';
 const txt=$('quote410');txt.textContent=f.buddy>=0?line(f,ms):done?'整理好书包，去外面走一走吧。':paused?'歇口气，再回来。':f.goal?'':'窗边给你留了一盏灯。';
 $('quiet410').classList.toggle('resting',paused||done);
 $('quiet410').classList.toggle('complete',done);
 if(done)$('quiet410').classList.remove('alone')
}
function immersive(){
 const f=F();if(!f)return;
 const motes=Array.from({length:9},(_,i)=>'<i style="left:'+(5+11*i)+'%;animation-delay:-'+(i*1.43)+'s;animation-duration:'+(7+i%4)+'s"></i>').join('');
 pop('沉浸自习','<div id="quiet410" data-view="'+s.tales.view+'" class="seat'+f.buddy+'"><div class="quietArt" style="background-image:url('+cover()+')">'+motes+'</div>'+
  '<header>'+button('deskOpen','‹ 自习室',99)+'<button data-cmd="nextRoom" id="nextRoom" title="点此换景">'+views[s.tales.view]+'　›</button><button data-cmd="quietView" id="simpler410">仅看时间</button></header>'+
  '<section><div class="quietLabel">'+escDesk(COURSES[f.c])+'　·　'+f.min+' 分钟</div>'+
  '<div class="clock410"><svg viewBox="0 0 210 210" aria-hidden="true"><circle cx="105" cy="105" r="100" fill="none" stroke="#fff3" stroke-width="2"/><circle cx="105" cy="105" r="91" fill="none" stroke="#fff5" stroke-width="3.5" pathLength="60" stroke-dasharray=".11 .89"/><circle id="ring410" cx="105" cy="105" r="100" fill="none" stroke="#ffe5a8" stroke-width="3.5" pathLength="100" stroke-dasharray="100 100" stroke-linecap="round" transform="rotate(-90 105 105)"/></svg>'+
  '<span id="status410"></span><strong id="readout410" class="'+(f.min>=60?'hours':'')+'" role="timer"></strong><span>'+withWhom(f.buddy)+'</span></div>'+
  '<div class="quietMessage"><b>'+escDesk(f.goal||'')+'</b><div id="quote410"></div></div>'+
  '<div class="quietControls"><button id="quietPause" data-cmd="quietPause"></button>'+button('sRelated','看资料',f.c)+button('done','收起')+'</div></section></div>');
 modal.classList.add('imm410');tick(true)
}
function escDesk(t){return escapeText(String(t))}

 const deskArt=["/games/cpu-life/assets/c8038dea387c8411.webp","/games/cpu-life/assets/2a07677e840fd043.webp","/games/cpu-life/assets/769b96123ba1841e.webp"];
 const seat=i=>i<0?Diary40.pic(8):deskArt[i];
 const views=['同桌','书海','雨夜','湖畔','晴窗'];
 const longViews=['窗边座位','图书馆','雨夜书桌','湖畔长椅','晴窗研习'];
 const title=()=>longViews[s.tales.view];
 function cover(j=s.tales.view,who=F()?.buddy??E().buddy){
   return j===2?Diary40.pic(8):j?Frames.photo([0,3,2,15,2][j]):who===-1?Frames.photo(43):seat(who)
 }
 const strip=()=>'<div class="vistas42" role="group" aria-label="选择自习背景">'+views.map((n,j)=>'<button data-arg="'+j+'" data-cmd="vista42" aria-pressed="'+(j===s.tales.view)+'" title="'+longViews[j]+'"><img src="'+cover(j)+'" alt="">'+n+'</button>').join('')+'</div>';
 function changeView(j){
   if(!views[j])return;
   s.tales.view=j;save();Play42.sync();
   if($('deskFace')){
    $('deskFace').style.backgroundImage='linear-gradient(90deg,#112c26d9 0%,#14242370 39%,transparent 65%),url('+cover()+')';
    for(const t of document.querySelectorAll('.vistas42 button'))t.setAttribute('aria-pressed',+t.dataset.arg===j);
    let info=$('room42');if(info)info.textContent=title()
   }
   if($('quiet410')){
    $('quiet410').dataset.view=j;
    $('nextRoom').textContent=views[j]+'　›';
    $('nextRoom').title=title()+' · 点击换景';
    document.querySelector('#quiet410 .quietArt').style.backgroundImage='url('+cover()+')';
    dial(F(),remaining(F()))
   }
 }

 const withWhom=i=>i<0?'独自自习':'和'+Life.peers[i]+'一起自习';
 const messages=[
 ['书摊开就算开始了。我也有一章要看。','我刚把书上的例子算了一遍。你那页看懂了吗？','我来收笔记，你再把最想记住的那一行看一遍。','先歇会儿，我帮你把书签夹好。','我把例题算完了。下次再来，还是坐这张桌子吧。'],
 ['我的手机先扣过去了。来，咱们各做一件事。','已经一半啦。窗外的雨声，听着还挺适合写作业的。','快到点了，我这边还剩最后一问。','去接杯水吧，我帮你看着书包。','这回我们都没早退。走，去食堂看看还有什么好吃的。'],
 ['我得画完这张星图。我们一起安静一会儿吧。','画到一半了，星星的位置终于对上了。','我快连完最后几颗星了。你也别忘了留个记号。','抬头看看窗外，眼睛也该歇一会儿了。','星图画好了。今晚这颗最亮的星，算我们一起点亮的。']
 ];
 const line=(f,ms)=>f.buddy<0?'':messages[f.buddy][!ms?4:!f.end?3:ms>f.min*30000?0:ms>f.min*6000?1:2];
 const E=()=>s.days40,F=()=>E().focus;
 const remaining=f=>Math.max(0,Math.min(f.left,f.end?f.end-Date.now():f.left));
 const fmt=ms=>{let x=Math.ceil(ms/1000),n=k=>String(k).padStart(2,'0');return (x>=3600?n(Math.floor(x/3600))+':':'')+n(Math.floor(x/60)%60)+':'+n(x%60)};
 const localDate=()=>{let d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
 const state=f=>!remaining(f)?'可领取':!f.end?'暂停中':'专注中';
 const reward=min=>(min>=5?'知识 +'+Math.floor(min/5)+'　':'')+'生活费 +¥'+min*2;
 function pickSeat(d){
   return '<div class="seat40" role="group" aria-label="自习同伴">'+[0,1,2,-1].map(i=>'<button data-cmd="deskBuddy" data-arg="'+i+'" aria-pressed="'+(d.buddy===i)+'">'+(i<0?'<span>'+icon('book')+'</span>':Diary40.mood(i,0))+(i<0?'独自':Life.peers[i])+'</button>').join('')+'</div>'
 }
 function minutes(d){
   return '<div class="mins40">'+SeasonData.minutes.map(m=>button('deskMin',m+' 分',m,d.choice===m?'primary':'')).join('')+'</div>'+
    '<label class="dur40">自定义时长<input type="number" inputmode="numeric" autocomplete="off" id="minutes40" min="1" max="180" step="1" required value="'+d.choice+'"><span>分钟</span></label>'+
    '<div class="durNote" id="durNote">可填 1～180 分钟。每满 5 分钟加 1 点知识。</div>'+
    '<input id="goal410" class="uniPick" aria-label="本次自习目标" placeholder="这次想完成什么？（选填）" maxlength="48">'+
    button('deskStart','开始专注　'+d.choice+' 分钟','','primary')+'<small><span id="gift40">奖励 '+reward(d.choice)+'。</span>按现实时间计时，关掉页面也算。不消耗游戏时间。</small>'
 }
 function timeInput(){
   const input=$('minutes40'),go=document.querySelector('[data-cmd=deskStart]'),d=E(),n=input.valueAsNumber,ok=SeasonData.duration(n)&&/^\d+$/.test(input.value);
   if(ok){d.choice=n;save()}
   go.disabled=!ok;go.textContent=ok?'开始专注　'+n+' 分钟':'请调整时长';
   $('durNote').textContent=ok?'可填 1～180 分钟。每满 5 分钟加 1 点知识。':'请输入 1 到 180 之间的整数。';
   $('durNote').classList.toggle('bad40',!ok);
   $('gift40').textContent=ok?'奖励 '+reward(n)+'。':'';
   for(let a of document.querySelectorAll('.mins40 button'))a.classList.toggle('primary',ok&&+a.dataset.arg===n);
   return ok
 }
 const wrong=c=>BANK.filter(q=>q.course===c&&(s.practice.seen[q.id]>3||s.wrong.includes(q.id))).map(q=>q.id);
 function tick(force=false){
   let f=F(),el=$('deskMin'),open=modal.open&&$('deskFace');
   if(!el)return;
   el.hidden=!f;if(!f){lastTick='';return}
   let ms=remaining(f),str=fmt(ms);
   let stamp=[f.c,str,f.end].join('/');if(!force&&stamp===lastTick)return;lastTick=stamp;
   el.textContent=ms?COURSES[f.c]+'　'+str+(f.end?'':' · 已暂停'):'自习完成 · 领奖';
   if(!ms&&finished!==f.uid&&$('welcome').hidden&&!document.hidden){
     finished=f.uid;
     if(s.activeQuiz===null){tone(790);if(!modal.open&&!Frames.visible())toast(COURSES[f.c]+'自习完成，点顶部领取奖励。')}
   }
   if($('inkWatch'))$('inkWatch').textContent=ms?(f.end?'◷ ':'暂停 ')+str:'自习完成';
   if(modal.open&&$('quiet410')){dial(f,ms);return}
   if(!open)return;
   if($('deskMsg')){let t=line(f,ms);if($('deskMsg').textContent!==t)$('deskMsg').textContent=t}
   if(!ms&&$('deskDigits'))return panel();
   if($('deskDigits')){
    $('deskDigits').textContent=str;
    $('dFill').style.width=(1-ms/(f.min*60000))*100+'%'
   }
 }
 function link(){
   const f=F();
   return button('deskOpen','<img src="'+seat(f?f.buddy:E().buddy)+'" alt=""><span><b>'+(f?COURSES[f.c]+' · '+state(f):'现实自习 · 番茄钟')+'</b><small>'+(f?'查看本次自习':E().total?'已专注 '+E().total+' 分钟　·　安排下一次':'选个同伴，定好时长，一起学习')+'</small></span>'+icon('right'),'','deskLink')
 }
 function plan(c){
   let p=E().plan[c],n=wrong(c).length,left=20-s.units[c],days=p?Math.round((Date.parse(p)-Date.parse(localDate()))/86400000):0;
   let hint=!p?'填入现实中的考试日期，按剩余天数分配复习量。':days<0?'考试日期已过，可以清空或重设。':
     (days?'还有 '+days+' 天。':'今天考试。')+(n?'今天先回看 '+Math.ceil(n/Math.max(days,1))+' 道错题。':left?'建议今天读 '+Math.ceil(left/Math.max(days,1))+' 节，再做一组题。':'章节已读完，今天试试整门课自测。');
   return '<div class="plan40"><label for="date40">考试日</label><input id="date40" type="date" value="'+(p||'')+'" min="2000-01-01" max="2099-12-31">'+(p?button('deskClear','清空','','plain'):'')+'</div><small id="planHint">'+hint+'</small>'
 }
 function panel(){
   let d=E(),f=F();if(f)subject=f.c;
   const c=subject,ms=f&&remaining(f),ready=f&&!ms,n=wrong(c).length;
   const buddy=f?f.buddy:d.buddy;
   let h='<div id="deskFace" class="'+(f?'inStudy':'')+'" style="background-image:linear-gradient(90deg,#112c26d9 0%,#14242370 39%,transparent 65%),url('+cover()+')"><small>'+withWhom(buddy)+'</small>'+
    (f?(ready?'<b>自习完成</b>':'<strong id="deskDigits" role="timer">'+fmt(ms)+'</strong><div><i id="dFill"></i></div>'):'<b id="room42">'+title()+'</b>')+
    '<small>'+(f?COURSES[c]+' · '+f.min+' 分钟'+(f.end?'':' · 已暂停'):'累计 '+d.total+' 分钟')+'</small></div>';
   h+=strip();
   if(f&&buddy>=0)h+='<div class="line40">'+Diary40.mood(buddy,ready?3:f.end?0:1)+'<div><b>'+Life.peers[buddy]+'</b><span id="deskMsg">'+line(f,ms)+'</span></div></div>';
   if(!f)h+=pickSeat(d)+'<div class="pick40">'+School.select(c,'deskCourse')+'</div>'+minutes(d)+plan(c);
   else if(ready)h+=button('deskGet','领取　'+reward(f.min),'','primary')+'<small>领取后会计入这门课的自习记录。</small>';
   else h+=button('immerse410','回到沉浸自习','','primary')+'<div class="pairs">'+button('deskPause',f.end?'暂停一下':'继续计时')+button('done','收起计时','','primary')+'</div><small>'+(f.end?'切到资料或关闭页面也会继续计时。':'已暂停，离开页面也会保留剩余时间。')+'点顶部的倒计时可回来。</small>';
   h+='<div class="pairs">'+button('sRelated','看本课资料',c)+button('mock','去自测',c)+'</div>'+
   (n?button('deskWrong','回看错题 · '+n+' 道',c):'')+
   (d.history.length?'<details class="deskRecent"><summary>自习记录 · 最近 '+d.history.length+' 次</summary>'+d.history.map(([dt,j,m,who])=>'<p>'+dt+'　'+COURSES[j]+'　'+m+' 分钟 · '+withWhom(who)+'</p>').join('')+'</details>':'');
   if(f&&!ready)h+=button('deskStop','结束本次自习','','plain');
   h+=week410(d)+Five.studyLinks();pop('窗边自习室',h);
   if(!f){
    $('goal410').value=draft;$('goal410').oninput=e=>{draft=e.target.value.slice(0,48)};
    $('minutes40').oninput=timeInput;
    $('deskCourse').onchange=()=>{d.lastCourse=subject=+$('deskCourse').value;save();panel()};
    $('date40').onchange=()=>{let v=SeasonData.validDate($('date40').value);if(v)d.plan[c]=v;else delete d.plan[c];save();panel()}
   }
   tick(true)
 }
 function showMistakes(c){
  let list=wrong(c);
  pop(COURSES[c]+' · 错题回看','<small>汇总随堂练习和自测错题，点题目看答案。回看不改变成绩。</small>'+list.map((id,i)=>{
    let q=BANK[id];return '<details class="deskErr"><summary>'+(i+1)+'. '+escapeText(q.q)+'</summary>'+q.opts.map((x,j)=>'<p class="'+(q.correct===j?'correct40':'')+'">'+'ABC'[j]+'　'+escapeText(x)+(q.correct===j?' ✓':'')+'</p>').join('')+'<small>'+escapeText(q.why)+'</small></details>'
  }).join('')+button('deskOpen','回到自习室'))
 }
 function claim(f){
   if(!f||remaining(f)||s.activeQuiz!==null)return;
   const id=key+'.study.'+f.uid;
   let used=claimed.has(id);
   try{used=used||!!HostStore.getItem(id);if(!used)HostStore.setItem(id,'1')}catch{}
   claimed.add(id);Five.stopPair(f);E().focus=null;
   if(used){render();return pop('本次已领取','这段自习在此浏览器中已经结算过了。'+button('done','知道了'))}
   Five.credit(localDate(),f.min);E().total+=f.min;E().history.unshift([localDate(),f.c,f.min,f.buddy]);E().history.length=Math.min(E().history.length,40);
   let n=s.knowledge[f.c];s.knowledge[f.c]=Math.min(999,n+Math.floor(f.min/5));s.cash=Math.min(1e9,s.cash+2*f.min);
   let text=COURSES[f.c]+' · '+withWhom(f.buddy)+' '+f.min+' 分钟，'+(s.knowledge[f.c]>n?'知识 +'+(s.knowledge[f.c]-n)+'，':'')+'生活费 +¥'+f.min*2+'。';
   Engine.log(s,text);render();tone(780);
   pop('自习结束',(f.buddy<0?'':Diary40.note(f.buddy,3,['你的笔记先放在这儿，我去帮你接杯水。','占座成功，任务完成。今天这顿饭我来选地方！','明天的这个时间，窗边还能见到你吗？'][f.buddy]))+notice(text)+button('done','回到校园','','primary')+(f.goal?notice('本次目标 · '+escapeText(f.goal)):'')+button('deskOpen','再学一会儿'))
 }
 function handle(k,i){
  const d=E(),f=F();
  switch(k){
   case 'vista42':changeView(i);break;
   case 'nextRoom':if(f&&$('quiet410'))changeView((s.tales.view+1)%views.length);break;
   case 'immerse410':if(f)immersive();else panel();break;
   case 'quietPause':if(f&&remaining(f)>0){Five.stopPair(f);f.left=remaining(f);f.end=f.end?0:Date.now()+f.left;save();tick(true)}else if(f)tick(true);break;
   case 'quietView':{let minimal=$('quiet410').classList.toggle('alone');$('simpler410').textContent=minimal?'完整显示':'仅看时间';break}
   case 'deskOpen':if(s.activeQuiz!==null){toast('请先完成当前答题');break}if(f&&remaining(f)&&i!==99){immersive();break}subject=f?.c??(Number.isInteger(i)&&i>=0&&i<15?i:d.lastCourse>=0?d.lastCourse:course);panel();break;
   case 'deskBuddy':if(!f&&Number.isInteger(i)&&i>=-1&&i<=2){d.buddy=i;save();panel()}break;
   case 'deskMin':if(!f&&$('minutes40')&&SeasonData.minutes.includes(i)){$('minutes40').value=i;timeInput()}break;
   case 'deskClear':delete d.plan[subject];save();panel();break;
   case 'deskWrong':showMistakes(i);break;
   case 'deskStart':if(!f&&$('minutes40')&&timeInput()){
    const min=d.choice,uid=Date.now().toString(36)+Math.random().toString(36).slice(2);
    d.lastCourse=subject;d.focus={uid,min,c:subject,buddy:d.buddy,left:min*60000,end:Date.now()+min*60000,goal:draft.trim()};draft='';render();immersive()
   }break;
   case 'deskPause':if(f&&remaining(f)){Five.stopPair(f);f.left=remaining(f);f.end=f.end?0:Date.now()+f.left;save();panel()}else if(f)panel();break;
   case 'deskStop':pop('结束本次自习？','提前结束不发放奖励。'+button('deskDrop','确定结束')+button('deskOpen','保留计时','','primary'));break;
   case 'deskDrop':if(f&&!remaining(f)){panel();break}Five.stopPair(f);d.focus=null;render();panel();break;
   case 'deskGet':claim(f);break;
   default:return false
  }return true
 }
 setInterval(()=>{if(!document.hidden&&F()&&$('welcome').hidden)tick()},500);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)tick(true)});
 return {link,handle,tick,cover,title,count:c=>wrong(c).length}
})();

const Muse=(()=>{
 let cursor=0,stamp='',quiet=false,idea=null;
 const key='cpulife.easyday';
 try{quiet=HostStore.getItem(key)==='off'}catch{}
 function ideas(){
  const pool=[],l=s.life,h=s.hour,e=s.energy,lake=s.scene==='park',ok=(d,n)=>h+d<=22&&e>=n;
  const add=(n,pic,title,why,cta,to,arg)=>pool.push({n,pic,title,why,cta,to,arg});
  const here=lake?4:0,stock=sum(s.stock);
  const i=[course,...STUDIES[s.major].slice(1),...COURSES.keys()].find(x=>s.units[x]<20);
  if(l.year<4&&Life.done(s))add(134,l.year===3?35:21,l.year===3?'准备好毕业了吗？':'去看看下一学年的安排？','这一年的目标都达成了，什么时候出发由你决定。','翻开成长手册','road');
  if(l.year>=1&&l.year<=2&&s.plus.focus<0)add(86,12,'想往哪个方向试试？','看看各条路线，选好以后还能换。','看看方向','paths');
  const letter=Youth.next();if(letter===0&&ok(2,8))add(h>=16?83:54,18,'乔乔借到了望远镜','她约你去操场看流星。先读读来信吧。','打开来信','letter',letter);
  if(h>=12)add(h>=21?200:e<8?98:1,5,'今天就到这里？','睡一觉，明早 8 点再出门。','回宿舍','dorm');
  if(h<22&&e<75){
    add(e<10?99:12,4,'回宿舍眯一会儿','留出 1 小时，恢复 '+(l.bond[1]>=4?40:28)+' 点体力。','回宿舍','dorm');
    if(s.cash>=15)add(h>=11&&h<=13||h>=17&&h<=19?115:28,6,'吃碗热面再走？','食堂还有座位。1 小时，花 ¥15。','去食堂','canteen')
  }
  if(s.open&&!stock&&s.cash>=GOODS[0].cost*5&&ok(1,4))add(93,17,'药店的货架空了','先补 5 件'+GOODS[0].name+'，要花 ¥'+GOODS[0].cost*5+'。','去药店','shop');
  if(s.open&&stock&&ok(2,12))add(61+(s.plus.focus===1?28:0),10,'今天开门做生意吗？','货架上有 '+stock+' 件商品。营业要 2 小时。','去药店','shop');
  if(!s.open&&s.credits>=3&&s.cash>=600&&ok(2,10))add(s.plus.focus===1?102:72,9,'试着开家小药店？','学分够了，留出 ¥600 就能申请。','去创业中心','startup');
  let job=s.cash<150||!s.open&&s.cash<600&&s.credits>=3;
  if(ok(3,22))add(job?95:15,7,'食堂窗口还缺个人','帮忙打 3 小时的饭，赚 ¥100。','去食堂','canteen');
  if(i!==undefined&&ok(2,15))add(!s.studyCount?96:h<11?80:42,Frames.classPhoto(i),'去听节'+COURSES[i]+'？','这节讲「'+UNITS[i*20+s.units[i]].name+'」，要 2 小时。','去教学楼','class',i);
  if(i!==undefined&&ok(2,10))add(40,3,'图书馆窗边还有空位','带上'+COURSES[i]+'，安静读上 2 小时。','去图书馆','library',i);
  if(ok(1,8)&&s.units[course]&&available(course))add(!s.credits?92:58,43,'刚学的还记得吗？','用 1 小时做道随堂练习，答对新题拿 1 学分。','去教学楼','class',course);
  const places=[
    [3,18,'搭地铁去实习','用 3 小时体验办公室生活，补贴 ¥135。'],
    [1,10,'去操场跑两圈？','花 1 小时跑步，换个好心情。'],
    [1,0,'去湖心桥吹吹风','沿湖走 1 小时，不耗体力，还能减压。'],
    [2,12,'来体育馆搭把手？','帮志愿队分发物资，留出 2 小时。']
  ];
  for(let j=0;j<4;j++){
    let [d,n,title,why]=places[j];
    if(s.plus.placeDay[j]!==s.day&&ok(d,n))add(j===2&&(e<20||s.plus.stress>=50)?111:j===0&&job?96:29+here*12+((s.day+j)%4)*4,13+j,title,why,'去'+Park.spots[j],'lake',j)
  }
  if(ok(1,4)){
    let j=[0,1,2].map(n=>(s.day+n)%3).find(n=>l.met[n]!==s.day);
    if(j!==undefined)add(47,27+j*3+Math.min(2,Math.floor(l.bond[j]/2)),'找'+Life.peers[j]+'聊会儿？','留出 1 小时，听听朋友的近况。','看看消息','peer',j)
  }
  if(l.lastClub!==s.day&&ok(2,0))add(h>=17?69:33,l.club<0?21:18+l.club*3+l.visits%3,l.club<0?'去招新摊逛逛？':'看看'+Life.clubs[l.club]+'的活动',l.club<0?'观星、办活动、做志愿，喜欢哪个再报名。':'今天的活动需要 2 小时。','看看社团','clubs');
  if(ok(2,10)&&s.marketDay!==s.day)add(20,12,'听听同学想买什么','花 2 小时做一次校园调研。','去创业中心','startup');
  let k=Diary40.next();if(k>=0&&h<21)add(k===0&&s.day===1?125:87,-1,'','','','tale',k);
  const mode=s.tales.mode;
  if(mode===1||mode===3)for(let a of pool){
   if(a.n>=98)continue;
   if(mode===1&&['tale','lake','peer','letter','clubs'].includes(a.to))a.n+=a.to==='tale'?42:24;
   if(mode===3){
    const goal=s.open?stock||s.cash>=GOODS[0].cost*5?'shop':'canteen':s.credits<3?'class':s.cash<600?'canteen':'startup';
    if(a.to===goal&&!(goal==='canteen'&&a.pic!==7))a.n+=75
   }
  }
  return pool.sort((a,b)=>b.n-a.n)
 }
 function card(){
  const now=[s.day,s.hour,s.scene,s.tales.mode,s.tales.letters.map(l=>l.length).join("-"),s.energy,s.cash,course,s.major,s.studyCount,s.credits,s.life.club,s.life.year,s.plus.focus,s.days40.cards.length].join();
  if(stamp!==now){cursor=0;stamp=now}
  const list=ideas();idea=quiet?null:list[cursor%list.length];
  if(!idea)return '<div class="hideIdeas">'+button('mFold',icon('sprout')+' 找点灵感','','plain')+'</div>';
  const a=idea;if(a.to==='tale')return Diary40.card(a.arg);
  return '<section class="muse"><div class="mArt"><img alt="" src="'+Frames.photo(a.pic)+'"><span>今天想怎么过？</span>'+button('mFold','收起')+'</div><div class="mText"><h2>'+a.title+'</h2><p>'+a.why+'</p><div>'+button('mGo',a.cta+icon('arrow'),'','primary')+(list.length>1?button('mNext','换一个','','plain'):'')+'</div></div></section>'
 }
 function handle(cmd){
  if(cmd==='mNext'||cmd==='mFold'){
   if(cmd==='mNext')cursor++;
   else{quiet=!quiet;try{HostStore.setItem(key,quiet?'off':'on')}catch{}}
   render();return true
  }
  if(cmd!=='mGo')return false;
  if(!idea)return true;let {to,arg}=idea;
  if(to==='tale')Diary40.open(arg);else if(to==='peer'||to==='clubs'||to==='road')Story.handler(to,arg);
  else if(to==='paths')Track.handle('choosePath');
  else if(to==='letter')Youth.handle('invite',arg);
  else{
   if(to==='class'||to==='library'){course=s.lesson=arg}
   if(matchMedia('(max-width:930px)').matches)$('stats').scrollIntoView({block:'start'});
   if(to==='lake')World.moveTo(true,arg);else World.moveTo(false,to)
  }
  return true
 }
 return {card,handle,target:()=>quiet?null:idea?.to}
})();
$('panel').addEventListener('toggle',e=>{
 const d=e.target;
 if(d.open&&d.hasAttribute('data-rooms'))for(const im of d.querySelectorAll('img[data-room]:not([src])'))im.src=ASSETS.rooms[+im.dataset.room]
},true);
function campusHome(){
 return FocusRoom.resumeCard()+Play42.ribbon()+Muse.card()+Five.postLink()+
 '<div class="mTrip">'+button('walkAcross',icon('compass')+' 步行去湖畔')+button('zone','乘校车去湖畔')+'</div>'+
 '<details class="mMore" data-rooms><summary>校园速达</summary><div class="jump">'+PLACES.map((p,i)=>button('go','<img data-room="'+i+'" alt=""><span>'+p.name+'</span>',p.id)).join('')+'</div></details>'+
 '<details class="mMore"><summary>邀约与学年计划</summary>'+Diary40.link()+Youth.link()+Almanac.bar(true)+Story.strip()+'</details>'+
 '<details class="mMore"><summary>相册与日记</summary>'+albumLink()+logList(2)+'</details>'
}

// Two peers, one ephemeral DataChannel. No STUN, relay, account or shared save.
const Live=(()=>{
 let pc=null,wire=null,host=false,stage='',code='',err='',other=null;
 let pulse=0,deadline=0,offline=0,lastPos='',lastGreeting=0,remoteUntil=0,waiting=false,invited=false,game=null;
 const validScene=n=>n==='campus'||n==='park'||!!place(n);
 const where=n=>n==='campus'?'教学区':n==='park'?'湖畔区':place(n)?.name||'校园';
 const active=()=>wire?.readyState==='open'&&stage==='play';
 const visible=()=>modal.open&&!!$('lnRoot');
 const guest=()=>escapeText(other?.nickname||'好友');
 function refresh(){if(visible())panel()}
 function label(){
  const el=$('duel');el.classList.toggle('lnOn',active());el.querySelector('span').textContent=active()?'双人校园':'同学互动';
  el.title=active()?'双人校园 · 正在联机':'同学互动';el.setAttribute('aria-label',el.title)
 }
 function leave(reason=''){
   const channel=wire,rtc=pc;
   Five.cut();pc=wire=null;stage='';code='';other=game=null;waiting=invited=false;err=reason;
   lastGreeting=remoteUntil=0;lastPos='';clearInterval(pulse);clearTimeout(deadline);clearTimeout(offline);
   if(channel)channel.close();if(rtc)rtc.close();label()
 }
 function lost(msg){
   let was=stage==='play';leave(msg);if(visible())panel();else if(was)toast(msg)
 }
 function send(type,...data){
   if(!active()||wire.bufferedAmount>524288)return false;
   try{wire.send(JSON.stringify([type,...data]));return true}catch{return false}
 }
 function sync(force=false){
  if(!active()||!hasLook(s)||!$('welcome').hidden)return;
  let p=[s.nickname||'同学',s.skin,s.style.fit>4?3:s.style.fit,s.style.dye,s.style.tone,s.style.spec,s.plus.bike?1:0,s.scene,+v.x.toFixed(2),+v.y.toFixed(2),v.dir||'down',v.moving?1:0,Face40.pack(s.style)];
  if(s.style.fit>4)p[12].push(s.style.fit);
  if(World.busy())p.push(+World.progress().toFixed(4));
  let key=JSON.stringify(p);
  if((key!==lastPos||force)&&send('walk',...p))lastPos=key
 }
 const rounds=g=>g?.mode==='shop'?4:3;
 const doneGame=g=>g&&g.me.length===rounds(g)&&g.them.length===rounds(g);
 const plans=[
  ['报到日','新生来买随身护理包，宿舍门口排起了队。',17,2],
  ['校运会','田径场散场，同学们顺路来店里补给。',23,3],
  ['雨天','雨越下越大，路过的同学少了许多。',10,2],
  ['返校日','老校友回来参加校园开放日，客流回升。',19,3]
 ];
 function buyer(n){return n%2===0}
 function localBuy(n){return game.local?buyer(n):host===buyer(n)}
 function bookShop(until=game.shown){
   let cash=128,left=0,count=0,entries=[];
   for(let i=0;i<until&&i<4;i++){
    let q=localBuy(i)?game.me[i]:game.them[i],p=localBuy(i)?game.them[i]:game.me[i];
    if(q==null||p==null)break;
    let [, ,d,e]=plans[i],want=Math.max(0,d+Number(game.seed[i])%5-2-(p-8)*e),sold=Math.min(left+q,want);
    cash+=sold*p-4*q;left+=q-sold;count+=sold;
    entries.push({q,p,want,sold,cash,left})
   }
   return {cash,left,count,entries}
 }
 function maxSupply(i){return Math.min(28,Math.floor(bookShop(i).cash/16)*4)}
 function suggestSupply(i){return Math.min(maxSupply(i),Math.max(0,Math.round((plans[i][2]-bookShop(i).left)/4)*4))}
 function getChoice(self,n){
   let picks=self?game.me:game.them,draft=self?game.mine:game.theirs;
   return picks[n]??draft[n]??(localBuy(n)===self?suggestSupply(n):8)
 }
 function showShop(){
   let n=game.shown,local=game.local,b=bookShop(),ready=game.me.length>n&&game.them.length>n;
   const intro='<div class="store40" style="background-image:linear-gradient(90deg,#102f2ede,transparent),url('+Diary40.pic(6)+')"><small>'+(local?'同屏双人':'联机合作')+'　/　共同账户</small><b>同行小药店</b></div>';
   if(n===4){
    let profit=b.cash-128,win=profit>=160&&b.count>=50;
    return intro+sub(win?'四天合伙挑战成功！':'四天营业结束')+mini([['净现金增加',money(profit)],['服务人数',b.count+' / 50'],['剩余库存',b.left+' 件']])+
     notice(win?'你们一起达成了两个目标。':(b.count<50?'客流高的日子，试着把售价调低一些。':'')+(profit<160?'最后一天少囤货，留在货架上的商品不会变成现金。':''))+
     b.entries.map((o,j)=>'<div class="resultRow"><b>'+plans[j][0]+'</b>　进 '+o.q+' 件 · 单价 ¥'+o.p+'<br>服务 '+o.sold+' / '+o.want+' 人　余额 ¥'+o.cash+'</div>').join('')+button('lnStopGame','合上账本','','primary')
   }
   const [title,story,d,e]=plans[n],role=localBuy(n),max=maxSupply(n);
   let h=intro+sub('第 '+(n+1)+' / 4 天　'+title);
   if(ready){
    const a=bookShop(n+1),o=a.entries[n];
    h+=mini([['采购','¥'+(o.q*4)],['销售','¥'+o.sold*o.p],['余额',money(o.cash)]])+notice('标价 ¥'+o.p+'，到店 '+o.want+' 人，卖了 '+o.sold+' 件。剩下 '+o.left+' 件'+(n===3?'不折现。':'留到明天。'))+
     '<p>累计服务 '+a.count+' / 50 人　现金增加 '+money(a.cash-128)+' / ¥160</p>'+button('lnNext',n===3?'查看合作成绩':'交换分工，下一天','','primary')
   }else{
    h+=mini([['可用现金',money(b.cash)],['库存',b.left+' 件'],['已服务',b.count+' 人']])+'<p>'+story+' 单价 ¥8 时预计有 '+(d-2)+'～'+(d+2)+' 人。每涨 ¥1 少 '+e+' 人，降价相反。</p>';
    for(let mine of [true,false]){
      let isBuyer=role===mine,value=getChoice(mine,n),fixed=(mine?game.me:game.them).length>n;
      let who=local?(mine?'同学 A':'同学 B'):(mine?'你':guest()),what=isBuyer?'进货':'定价',id=mine?'rxSelf':'rxOther';
      h+='<div class="rxDesk"><label for="'+id+'">'+who+' · '+what+'　<b id="'+id+'V"></b></label>'+
       ((!local&&!mine)||fixed?'<small'+(mine?'':' id="rxRemote"')+'>'+(fixed?'已确认':game.theirs[n]==null?'等搭档选择，当前为参考值':'搭档正在调整')+'</small>':
        '<input type="range" class="slider" id="'+id+'" min="'+(isBuyer?0:6)+'" max="'+(isBuyer?max:11)+'" step="'+(isBuyer?4:1)+'" value="'+value+'">')+'</div>'
    }
    h+='<div class="notice" id="shopGuess"></div>'+(game.me.length>n?'<small>已确认，等搭档提交。</small>':button('rxCommit',local?'两人确认营业':'确认我的选择','','primary'))+
     '<small>护理包成本 ¥4，库存结转。4 天累计服务 50 人，现金从 ¥128 增至 ¥288 即获胜。每天交换岗位，不动用主线资金。</small>'
   }
   return h+button('lnStopGame','结束合作','','plain')
 }
 function updateShop(){
    if(!$('shopGuess')||!game||game.mode!=='shop')return;
    let i=game.shown,r=localBuy(i),a=getChoice(true,i),b=getChoice(false,i),q=r?a:b,p=r?b:a,rec=bookShop(i),[, ,d,e]=plans[i];
    const demand=d-e*(p-8);
    $('rxSelfV').textContent=r?a+' 件':'¥'+a;$('rxOtherV').textContent=r?'¥'+b:b+' 件';
    if($('rxRemote')&&game.me.length===i)$('rxRemote').textContent=game.them.length>i?'已确认':game.theirs[i]==null?'等搭档选择，当前为参考值':'搭档正在调整';
    $('shopGuess').textContent='进货花费 ¥'+4*q+'，可售 '+(rec.left+q)+' 件。预计有 '+Math.max(0,demand-2)+'～'+(demand+2)+' 人来买。';
    if($('rxSelf'))$('rxSelf').oninput=()=>{let t=+$('rxSelf').value;game.mine[i]=t;if(!game.local)send('stock',game.seed,i,t,false);updateShop()};
    if(game.local&&$('rxOther'))$('rxOther').oninput=()=>{game.theirs[i]=+$('rxOther').value;updateShop()}
 }
 function commit(){
   if(!game||game.mode!=='shop'||!$('shopGuess')||game.shown>=4||game.me.length!==game.shown)return;
   let n=game.shown,a=getChoice(true,n),b=getChoice(false,n);
   if(game.local)game.them.push(b);
   else if(!send('stock',game.seed,n,a,true))return;
   game.me.push(a);panel()
 }
 function shipment([id,n,value,final]){
   if(!game||game.mode!=='shop'||game.local||id!==game.seed||n!==game.them.length||n>game.me.length||n>=4||!Number.isInteger(value)||typeof final!=='boolean')return;
   if(localBuy(n)?(value<6||value>11):(value<0||value>maxSupply(n)||value%4!==0))return;
   game.theirs[n]=value;if(final)game.them.push(value);
   if(game.shown!==n)return;
   if(final&&n<game.me.length)refresh();else updateShop()
 }
 function inviteButtons(){
   if(waiting)return notice('已发出邀请，等同学准备好。')+button('lnStopGame','取消邀请');
   if(invited)return button(invited==='shop'?'rxReady':'lnReady',invited==='shop'?'接受邀请 · 一起开药店':'接受邀请 · 柠檬茶对战','','primary')+button('lnStopGame','暂时不玩','','plain');
   return '<p>轮流负责采购和定价，四天共用一本账。</p>'+button('rxReady','邀请好友 · 合作开药店','','primary')+button('lnReady','邀请好友 · 柠檬茶对战')
 }
 function ready(mode){
   if(!active()||game||waiting||invited&&invited!==mode)return;
   if(send('ready',mode)){waiting=mode;maybeStart();panel()}
 }

 function receive(raw){
   if(typeof raw!=='string'||raw.length>550)return;
   let pkt;try{pkt=JSON.parse(raw)}catch{return}
   if(!Array.isArray(pkt)||!active())return;
   const [kind,...a]=pkt;if(kind==='f5'){Five.hear(a);return}
   if(kind==='walk'){
    let [name,skin,fit,dye,tone,spec,bike,scene,x,y,dir,m]=a;
    if(typeof name!=='string'||!validScene(scene)||!Number.isFinite(x)||!Number.isFinite(y)||x<1||x>20||y<1||y>11||
       ![skin,fit,dye,tone,spec,bike,m].every((v,j)=>Number.isInteger(v)&&v>=0&&v<=[3,4,3,3,2,1,1][j])||!['left','right','up','down'].includes(dir))return;
    const nickname=safeName(name.replace(/[\u202a-\u202e\u2066-\u2069]/g,'')),changed=other?.scene!==scene||other?.nickname!==nickname;
    const onEdge=(scene==='park'&&x===1||scene==='campus'&&x===20)&&[5,6,7].includes(y);
    const f=a[13],bridge=onEdge&&Number.isFinite(f)&&f>=0&&f<=1?World.crossing(y).at(f):null;
    let previous=null;
    if(other&&['campus','park'].includes(other.scene)){
     previous=remotePoint(other);
     const now=remotePoint({x,y,scene,bridge});
     if(Math.hypot(now[0]-previous[0],now[1]-previous[1])>150)previous=null
    }
    other={previous,bridge,nickname,skin,style:{fit:[5,6,7,8].includes(a[12]?.[11])?a[12][11]:fit,dye,tone,spec,...Face40.read(a[12])},scene,x,y,dir,moving:!!m,plus:{bike:!!bike},stamp:performance.now()};
    if(changed&&$('lnPlace'))$('lnPlace').textContent=nickname+' · '+where(scene);
    return
   }
   if(kind==='wave'){
     if(performance.now()<remoteUntil)return;
     remoteUntil=performance.now()+2900;toast((other?.nickname||'好友')+' 向你挥了挥手');return
   }

   if(kind==='stock'){shipment(a);return}
   if(kind==='ready'&&(!game||doneGame(game))){
     let mode=a[0];if(!['tea','shop'].includes(mode))return;
     if(game){invited=mode;return}
     if(waiting&&mode!==waiting){if(host)return;waiting=false}
     if(invited===mode)return;
     invited=mode;if(!waiting&&!visible())toast(mode==='shop'?'好友约你一起开药店，点「同学互动」看看。':'好友想一起摆摊，点「同学互动」赴约吧。');
     maybeStart();refresh();return
   }
   if(kind==='start'&&!host&&waiting&&!game&&typeof a[0]==='string'&&/^\d{6}$/.test(a[0])&&a[1]===waiting){
     start(a[0],waiting);return
   }
   if(kind==='cancel'){
     if(game&&!a[0]){invited=false;return}
     if(!game||a[0]===game.seed){waiting=invited=false;game=null;refresh();toast('好友结束了本局，可以继续逛校园。')}
     return
   }
   if(kind==='sell'&&game?.mode==='tea'){
     const [id,n,p,q]=a;
     if(id!==game.seed||n!==game.them.length||n>=3||n>game.me.length||!Number.isInteger(p)||p<5||p>12||!Number.isInteger(q)||q%5||q<5||q>45)return;
     game.them.push([p,q]);
     if(game.me.length>n)refresh();
     else if($('lnHint'))$('lnHint').textContent='好友已选好，等你出摊。'
   }
 }
 function maybeStart(){
   if(!waiting||waiting!==invited||!host||game)return;
   let id=String(100000+Math.floor(Math.random()*900000));
   if(send('start',id,waiting))start(id,waiting)
 }
 function start(seed,mode,local=false){waiting=invited=false;game={seed,me:[],them:[],shown:0,mode,local,mine:[],theirs:[]};if(local)return panel();refresh();if(!visible())toast('搭档准备好了，点「同学互动」开张吧。')}
 function bind(ch,rtc){
  if(wire||rtc!==pc||ch.label!=='cpulife40'){ch.close();return}
  wire=ch;
  ch.onmessage=e=>{if(ch===wire)receive(e.data)};
  ch.onerror=ch.onclose=()=>{if(ch===wire)lost('连接已断开。单人进度已保留，可重新邀请。')};
  ch.onopen=()=>{
   if(ch!==wire||stage==='play')return;
   clearTimeout(deadline);stage='play';code='';err='';label();refresh();
   sync(true);send('f5','hello');let k=0;pulse=setInterval(()=>sync(++k%20===0),95);
   if(!visible())toast('好友已连接，一起逛校园吧！')
  };
  if(ch.readyState==='open')ch.onopen()
 }
 function limit(r,ms){clearTimeout(deadline);deadline=setTimeout(()=>{if(pc===r&&!active())lost('未连上。保持双方页面开启，确认在同一局域网，重新发起邀请。')},ms)}
 function create(asHost){
   leave();host=asHost;stage='gather';refresh();
   const r=pc=new RTCPeerConnection({iceServers:[]});
   r.onconnectionstatechange=()=>{
    if(pc!==r)return;
    clearTimeout(offline);
    if(r.connectionState==='connected')Five.reconnect();if(r.connectionState==='disconnected')offline=setTimeout(()=>{if(pc===r&&r.connectionState==='disconnected')lost('连接超时，可以重新发出邀请。')},20000);
    if(['failed','closed'].includes(r.connectionState))lost('连接已中断，请确认网络允许设备互访。')
   };
   if(host)bind(r.createDataChannel('cpulife40',{ordered:true}),r);
   else r.ondatachannel=e=>bind(e.channel,r);
   limit(r,25000);return r
 }
 async function gather(r,mode){
   let desc=mode==='O'?await r.createOffer():await r.createAnswer();
   if(pc!==r)return;
   await r.setLocalDescription(desc);
   if(r.iceGatheringState!=='complete')await new Promise(ok=>{
    let timeout=setTimeout(end,5500);
    function end(){clearTimeout(timeout);r.removeEventListener('icegatheringstatechange',check);ok()}
    function check(){if(r.iceGatheringState==='complete')end()}
    r.addEventListener('icegatheringstatechange',check);check()
   });
   if(r!==pc||active())return;
   let sdp=r.localDescription.sdp;
   if(!/^a=candidate:.+ typ host\b/im.test(sdp))return lost('浏览器没找到可直连的网络地址。试试两边使用系统浏览器并连接同一个 Wi-Fi，或改用挑战码。');
   code='CPU40-'+mode+'-'+btoa(sdp);stage=host?'offer':'answer';limit(r,300000);refresh()
 }
 function decode(x,mode){
   const input=x.trim().replace(/\s+/g,'');
   if(input.length>32768||!input.startsWith('CPU40-'+mode+'-'))throw Error();
   const sdp=atob(input.slice(8)),lines=sdp.split(/\r?\n/);
   if(!sdp.startsWith('v=0')||lines.filter(l=>l.startsWith('m=')).length!==1||!/^m=application .+SCTP/im.test(sdp)||
     !/^a=candidate:.+ typ host\b/im.test(sdp)||lines.some(l=>l.startsWith('a=candidate:')&&!l.includes(' typ host')))throw Error();
   return {type:mode==='O'?'offer':'answer',sdp}
 }
 async function connect(which){
   const modes={new:'',join:'join',finish:'offer'};
   if(stage!==modes[which])return;
   let remote,r;
   try{if(which!=='new')remote=decode($('lnIn').value,which==='join'?'O':'A')}
   catch{err=which==='join'?'请粘贴完整的 CPU40-O- 邀请码。':'请粘贴本次邀请对应的 CPU40-A- 回执。';$('lnError').textContent=err;return}
   try{
    err='';
    if(which==='finish'){
     r=pc;stage='linking';refresh();await r.setRemoteDescription(remote);
     if(r===pc&&!active())limit(r,28000)
    }else{
     r=create(which==='new');
     if(remote)await r.setRemoteDescription(remote);
     if(r===pc)await gather(r,host?'O':'A')
    }
   }catch(e){if(!r||r===pc)lost('连接未建立。请用支持 WebRTC 的浏览器，重新交换本次的邀请和回执。')}
 }
 function link(){return button('lnPanel',icon('friends')+'　'+(game?.local?'继续同屏合伙':active()?'双人校园 · '+(game?'回到市集':invited?'好友邀请你摆摊':guest()+' 在线'):stage?'继续联机':'双人校园 · 合作开店与对战'),'','primary lnLink')}
 function panel(){
  const errLine='<div id="lnError" class="err" role="alert">'+escapeText(err)+'</div>';
  const stopBtn=button('lnStop',active()?'断开连接':'取消连接','','plain');
  const inBox=t=>'<textarea class="codefield" id="lnIn" rows="3" maxlength="32768" aria-label="'+t+'" placeholder="'+t+'" spellcheck="false"></textarea>'+errLine;
  const outBox='<textarea class="codefield" id="lnOut" readonly rows="2" aria-label="本次连接码">'+code+'</textarea>'+button('lnCopy',host?'复制邀请，发给同学':'复制回执，发回给对方','','primary');
  const safety='<small>只和认识的同学交换。连接码含网络连接信息，5 分钟内有效，别发到公开群。保持本页开启。</small>';
  let h='';
  if(game?.local)h=showShop();
  else if(active()){
   h='<div class="lnName"><i></i> <b id="lnPlace">'+guest()+' · '+(other?where(other.scene):'已连接')+'</b></div>';
   if(game)h+=game.mode==='shop'?showShop():market();
   else h+='<p>走到同一个地方，就能看见对方。各自的时间和存档独立。</p><div class="pairs">'+button('lnWave','挥挥手')+button('done','回到地图')+'</div>'+sub('今天一起玩什么？')+inviteButtons();
   h+=(!game?Five.peerPanel():'')+stopBtn
  }else if(!window.RTCPeerConnection)h=notice('当前浏览器不支持实时直连。请用系统浏览器打开，或试试异步挑战。')+button('duel','回到同学互动');
  else if(!stage)h='<div class="offer"><strong>结伴逛校园、合开药店、串门和双人自习</strong><p>两台设备打开同一版游戏，连上同一个 Wi-Fi。一人发邀请，另一人把回执发回来。校园网或访客网络可能禁止互访。</p></div>'+errLine+button('lnHost','发起邀请','','primary')+button('lnJoin','我收到了邀请')+'<small>好友能看到你的游戏昵称、造型、位置和互动。连接码含网络信息，只发给信任的朋友。存档留在本机。</small>'+button('duel','返回同学互动','','plain');
  else if(stage==='join')h='<p>粘贴好友刚发来的邀请。</p>'+inBox('CPU40-O-…')+button('lnAccept','生成回执','','primary')+safety+stopBtn;
  else if(stage==='offer')h='<p>把下面的邀请发给好友。请对方选择「我收到了邀请」，再把回执发给你。</p>'+outBox+inBox('在这里粘贴对方的回执 CPU40-A-…')+button('lnFinish','回执已填好，连接')+safety+stopBtn;
  else if(stage==='answer')h='<p>最后一步，把回执发回给邀请人，等对方粘贴后连接。</p>'+outBox+safety+stopBtn;
  else h=notice(stage==='gather'?'正在准备连接码…':'正在等对方上线…')+stopBtn;
  if(!stage&&!game)h+='<div class="local40">'+button('rxLocal','同屏双人 · 一起开店')+'<small>不方便联网时，两个人可以在一台设备上操作。</small></div>';pop(game?.local?'同屏双人 · 合作经营':'双人校园 · '+(active()?'已连接':'局域网直连'),'<div id="lnRoot">'+h+'</div>');
  if(game?.mode==='shop')updateShop();else if(active()&&game&&$('lnPrice'))calc()
 }
 function market(){
   const {seed,me,them,shown:n}=game;
   let done=me.length>n&&them.length>n;
   if(n===3){
    let a=tally(seed,me),b=tally(seed,them);
    return '<div class="offer"><strong>'+(a===b?'平局！':a>b?'你赢了！':'好友胜出')+'</strong><p>三天总利润　我 '+money(a)+'　好友 '+money(b)+'</p></div>'+
     me.map((v,i)=>'<p>'+baza(seed,i).title+'　'+money(receipt(seed,i,v).profit)+' / '+money(receipt(seed,i,them[i]).profit)+'</p>').join('')+button('lnStopGame','收摊回校园','','primary')
   }
   let x=baza(seed,n),h=sub('第 '+(n+1)+' 天 · '+x.title);
   if(done){
    let line=(who,pick)=>{let a=receipt(seed,n,pick);return '<div class="resultRow"><b>'+who+'　'+money(a.profit)+'</b><br>单价 ¥'+a.price+'，备货 '+a.num+' 杯，卖出 '+a.sold+' 杯</div>'};
    h+=line('我',me[n])+line(guest(),them[n])+button('lnNext',n===2?'查看总成绩':'准备下一天','','primary')
   }else if(me.length>n)h+=notice('已经出摊，等好友选好就能结算。');
   else h+='<p>'+x.tip+' ¥7 预计卖 '+x.base+' 杯，上下浮动 3 杯。涨 ¥1 少卖 '+x.loss+' 杯，降价则相反。</p><label for="lnPrice" id="lnP"></label><input class="slider" id="lnPrice" type="range" min="5" max="12" value="7"><label for="lnQty" id="lnQ"></label><input class="slider" id="lnQty" type="range" min="5" max="45" step="5" value="25"><div class="notice" id="lnCalc"></div><small id="lnHint">'+(them.length>n?'好友已选好，等你出摊。':'每杯成本 ¥3，剩余的茶不能过夜。')+'</small>'+button('lnSell','确认出摊','','primary');
   return h+button('lnStopGame','退出本局','','plain')
 }
 function calc(){
   const p=+$('lnPrice').value,q=+$('lnQty').value,x=baza(game.seed,game.shown),n=x.base-(p-7)*x.loss;
   $('lnP').textContent='每杯售价　¥'+p;$('lnQ').textContent='备货　'+q+' 杯';
   $('lnCalc').textContent='备货成本 ¥'+(q*3)+'　预计需求 '+Math.max(0,n-3)+'–'+Math.max(0,n+3)+' 杯';
   $('lnPrice').oninput=$('lnQty').oninput=calc
 }
 async function copy(){
   let el=$('lnOut');el.select();let ok=false;
   try{await navigator.clipboard.writeText(el.value);ok=true}catch{try{ok=document.execCommand('copy')}catch{}}
   toast(ok?'已复制，请私发给好友。':'已选中，请长按或按 Ctrl+C 复制。')
 }
 function handle(k){
   switch(k){
    case 'lnPanel':panel();break;
    case 'lnHost':connect('new');break;
    case 'lnJoin':stage='join';err='';panel();break;
    case 'lnCopy':copy();break;
    case 'lnAccept':connect('join');break;
    case 'lnFinish':connect('finish');break;
    case 'lnStop':leave();panel();break;
    case 'lnWave':if(lastGreeting&&Date.now()-lastGreeting<2600)break;if(send('wave')){lastGreeting=Date.now();toast('挥了挥手！')}break;

    case 'rxLocal':if(!stage&&!game)start(String(100000+Math.floor(Math.random()*900000)),'shop',true);break;
    case 'rxCommit':commit();break;
    case 'rxReady':ready('shop');break;
    case 'lnReady':ready('tea');break;
    case 'lnStopGame':if(!game?.local&&!doneGame(game)){send('cancel',game?.seed||'');invited=false}game=null;waiting=false;panel();break;
    case 'lnSell':if(game&&$('lnPrice')&&game.me.length===game.shown){
      let p=+$('lnPrice').value,q=+$('lnQty').value;
      if(send('sell',game.seed,game.shown,p,q)){game.me.push([p,q]);panel()}
    }break;
    case 'lnNext':if(game&&game.shown<Math.min(game.me.length,game.them.length)){game.shown++;panel()}break;
    default:return false
   }return true
 }
 function remotePoint(a){
  if(a.bridge)return a.bridge;
  if(a.scene==='park'){let [x,y]=Park.xy(a.x,a.y);return [768+x,y]}
  return Art.xy(a.x,a.y,a.scene==='campus')
 }
 function paint(c,t,tx,ty,inside=false){
   if(!active()||!other)return;
   const a=other,park=a.scene==='park',out=park||a.scene==='campus';
   if(inside?(a.scene!==s.scene):!out)return;
   let [x,y]=remotePoint(a);
   let h=inside?125:75;
   if(!Motion.slow.matches&&out&&a.previous){let f=NX.clamp((performance.now()-a.stamp)/95,0,1);x=a.previous[0]+f*(x-a.previous[0]);y=a.previous[1]+f*(y-a.previous[1])}
   if(Math.abs(x-tx)<h*.56&&Math.abs(y-ty)<h*.56)x+=(x>(out?1398:630)?-1:1)*h*.75;
   c.save();Motion.actor(c,a,x,y,h,{dir:a.dir,moving:a.moving&&performance.now()-a.stamp<270},t,out);
   let txt=remoteUntil>performance.now()?'你好呀！':a.nickname||'同学';
   c.textAlign='center';c.font='bold 15px sans-serif';let width=Math.min(156,c.measureText(txt).width+20);
   c.lineCap='round';c.lineWidth=23;c.strokeStyle='#773f38ed';let cx=Math.max(width/2,Math.min(1536-width/2,x)),cy=Math.max(15,y-h-17);
   c.beginPath();c.moveTo(cx-width/2+10,cy);c.lineTo(cx+width/2-10,cy);c.stroke();c.fillStyle='#fffae9';c.fillText(txt,cx,cy+5,width-10);c.restore()
 }
 addEventListener('pagehide',()=>leave());
 return {leave,send50:(...a)=>send("f5",...a),friend50:()=>other,handle,link,paint,online:active}
})();

// Asynchronous match: the invitation carries only the scenario and the three price/stock decisions.
const marketKey=key+'.campus-market.1';
function previousMatch(){
 try{
  let m=JSON.parse(HostStore.getItem(marketKey));
  const valid=a=>Array.isArray(a)&&a.length<=3&&a.every(p=>Array.isArray(p)&&p.length===2&&Number.isInteger(p[0])&&p[0]>=5&&p[0]<=12&&Number.isInteger(p[1])&&p[1]>=5&&p[1]<=45&&p[1]%5===0);
  if(m&&typeof m.seed==='string'&&/^\d{6}$/.test(m.seed)&&valid(m.plays)&&(m.opp===null||(valid(m.opp)&&m.opp.length===3)))return {seed:m.seed,plays:m.plays,opp:m.opp}
 }catch{}
 return null
}
let match=previousMatch(), invitation='', marketSaved=true;
function rememberMatch(){
 try{if(match)HostStore.setItem(marketKey,JSON.stringify(match));else HostStore.removeItem(marketKey);marketSaved=true}
 catch{marketSaved=false}
}
const bazaarDays=[['社团招新','新生在操场排队，柠檬茶很受欢迎。',30,3],['图书馆门口','复习周到了，大家更在意价格。',23,4],['校园音乐节','听众陆续进场，晚场客流比较大。',34,2],['周末小雨','行人稀少，大部分同学去了食堂。',16,3],['运动会','阳光很好，看台上坐满了人。',38,3],['午后自习','路过的同学大多刚吃完午饭。',20,2]];
function baza(seed,round){
 const j=Number(seed[round]),event=bazaarDays[(Number(seed[0])+round*(Number(seed[1])%2?5:1))%6];
 const base=event[2]+(j%3-1)*2;
 return {title:event[0],tip:event[1],base,loss:event[3],delta:Number(seed[3+round])%7-3}
}
function receipt(seed,k,play){
 let day=baza(seed,k),[price,num]=play,demand=Math.max(0,day.base+day.delta-(price-7)*day.loss),sold=Math.min(num,demand);
 return {profit:price*sold-3*num,sold,price,num,demand}
}
const tally=(seed,plays)=>sum(plays.map((p,i)=>receipt(seed,i,p).profit));
function codeOf(m){return 'CPU-'+m.seed+(m.plays.length===3?'-'+m.plays.map(([p,q])=>''+(p-5)+(q/5-1)).join(''):'')}
function parseMatch(input){
 let found=String(input).trim().toUpperCase().match(/(?:^|#CPU=)CPU-(\d{6})(?:-((?:[0-7][0-8]){3}))?$/);
 if(!found)return null;
 let opp=found[2]?found[2].match(/../g).map(pair=>[5+Number(pair[0]),5*(1+Number(pair[1]))]):null;
 return {seed:found[1],opp,plays:[]}
}
function considerInvite(){
 let hash=location.hash||'';if(hash.startsWith('#visit=')&&hash!==invitation){invitation=hash;return Post.read(hash)}
 if(hash===invitation||!/^#cpu=/i.test(hash))return;
 invitation=hash;
 let pending=parseMatch(hash);if(!pending)return toast('挑战链接不完整，请让同学重新分享。');
 duelLobby(codeOf({seed:pending.seed,plays:pending.opp||[]}))
}
window.addEventListener('hashchange',()=>{if($('welcome').hidden&&!modal.open)considerInvite()});
modal.addEventListener('close',()=>{if(!modal.open&&$('welcome').hidden&&s.activeQuiz===null)considerInvite()});
function duelLobby(load=''){
 let can=match&&match.plays.length<3;
 pop('同学互动',Live.link()+button('post',icon('friends')+'　明信片 · 串门与双人合照','','letterhead')+'<div class="offer"><strong>三天柠檬茶摊主赛</strong><p>每天决定卖多少钱、备多少杯。当天没卖掉的茶不能过夜，三天总利润高的人获胜。</p><span class="muted">异步挑战 · 不消耗主线时间、资金或体力</span></div>'+
 (match?button(can?'dcontinue':'dboard',can?'继续本局':'上局成绩与分享','','primary'):'')+
 button('dnew','发起一场新挑战','',match?'':'primary')+
 sub('接收好友的挑战')+'<input type="text" class="codefield" id="jointxt" aria-label="挑战码、成绩码或链接" placeholder="粘贴挑战码、成绩码或链接" maxlength="1800" value="'+escapeText(load)+'"><div class="err" id="joinerr" role="alert"></div>'+button('djoin','加入挑战或比成绩')+ '<p class="muted">玩完三天后，互发成绩码就能对比利润。'+(marketSaved?'本机单独保存最近一局，开新局前记得分享成绩。':'当前无法保存，离开前请复制成绩码。')+'</p>')
}
function newDuel(m){
 if(match&&match.plays.length>0&&match.plays.length<3){
  pop('重新开一局？','继续会结束尚未完成的市集挑战。'+button('dswitch','开始新挑战',codeOf({seed:m.seed,plays:m.opp||[]}),'primary')+button('dcontinue','继续上一局'));return
 }
 match=m;rememberMatch();dayPlan()
}
function dayPlan(){
 if(!match)return duelLobby();
 let n=match.plays.length;
 if(n>=3)return board();
 let x=baza(match.seed,n);
 pop('校园市集 · 第 '+(n+1)+' / 3 天','<div class="offer"><strong>'+x.title+'</strong><p>'+x.tip+'</p>定价 7 元预计需求 '+x.base+' 杯，上下浮动 3 杯。每涨 1 元，需求少 '+x.loss+' 杯，降价则相反。</div>'+
 '<div class="scorebar"><label for="saleP">每杯售价</label><b id="askP"></b></div><input id="saleP" class="slider" type="range" min="5" max="12" value="7">'+
 '<div class="scorebar"><label for="saleQ">今日备货 · 成本 3 元 / 杯</label><b id="askQ"></b></div><input id="saleQ" class="slider" type="range" min="5" max="45" step="5" value="25">'+
 '<div id="calcOut" class="notice"></div>'+button('dtrade','确认出摊','','primary')+button('dshare','邀请同学玩同一局')+'<p class="memo">本局 '+match.seed+'　累计利润 '+money(tally(match.seed,match.plays))+'</p>');
 const calc=()=>{let p=+$('saleP').value,q=+$('saleQ').value,b=x.base-(p-7)*x.loss;
 $('askP').textContent=p+' 元';$('askQ').textContent=q+' 杯';$('calcOut').textContent='进货 ¥'+(q*3)+' · 预计需求 '+Math.max(0,b-3)+'–'+Math.max(0,b+3)+' 杯'};
 $('saleP').oninput=$('saleQ').oninput=calc;calc()
}
function tradeTea(){
 if(!match||match.plays.length>=3||!$('saleP'))return;
 const p=+$('saleP').value,q=+$('saleQ').value,k=match.plays.length;
 let a=receipt(match.seed,k,[p,q]);match.plays.push([p,q]);rememberMatch();
 pop('第 '+(k+1)+' 天 · 收摊',mini([['实际需求',a.demand+' 杯'],['卖出',a.sold+' 杯'],['剩余',(q-a.sold)+' 杯'],['今日利润',money(a.profit)]])+notice('销售收入 '+money(p*a.sold)+'，减去今天的全部备货成本 '+money(q*3)+'。')+button('dcontinue',k===2?'查看总成绩':'准备下一天','','primary'))
}
function board(){
 if(!match||match.plays.length<3)return duelLobby();
 let {seed,plays,opp}=match,you=tally(seed,plays),other=opp?tally(seed,opp):0;
 pop('市集结算 · '+seed,'<div class="offer"><strong>'+(opp?(you===other?'平局！':you>other?'你领先 '+money(you-other):'好友领先 '+money(other-you)):'三天利润 '+money(you))+'</strong>'+(opp?'<p>我 '+money(you)+'　好友 '+money(other)+'</p>':'<p>把成绩发给同学，看看谁更会定价。</p>')+'</div>'+
 plays.map((p,i)=>{let a=receipt(seed,i,p),b=opp&&receipt(seed,i,opp[i]);return '<div class="resultRow"><b>'+baza(seed,i).title+'</b><br>我　单价 '+a.price+' 元，售出 '+a.sold+'/'+a.num+' 杯，利润 '+money(a.profit)+(b?'<br>好友　单价 '+b.price+' 元，售出 '+b.sold+'/'+b.num+' 杯，利润 '+money(b.profit):'')+'</div>'}).join('')+button('dshare','分享我的成绩','','primary')+button('duel','回到市集大厅'))
}
function shareRound(){
 if(!match)return duelLobby();let code=codeOf(match),online=/^https?:$/.test(location.protocol);
 let link=online?HostPage+'#cpu='+code:code;
 pop('分享给同学','<p>'+(match.plays.length===3?'对方玩完后会看到你们的成绩对比。让对方回传成绩码，你也能查看对比。':'这是同一场景的挑战码。完成三天后可再分享你的成绩。')+'</p><textarea class="codefield" id="duelLink" rows="2" readonly>'+escapeText(link)+'</textarea>'+button('dcopy',online?'复制挑战链接':'复制挑战码','','primary')+notice('挑战码　'+code+'<br>在「同学挑战」中输入即可。无需同时在线，不会分享存档和昵称。')+button('dcontinue',match.plays.length===3?'返回结算':'继续摆摊'))
}
async function copyRound(){
 let f=$('duelLink');f.focus();f.select();let ok=false;
 try{await navigator.clipboard.writeText(f.value);ok=true}catch{try{ok=document.execCommand('copy')}catch{}}
 toast(ok?'已复制，发给好友吧':'已选中，请长按或按 Ctrl+C 复制')
}
function joinRound(){if(/CPU-V1-/.test($('jointxt').value))return Post.read($('jointxt').value);
 let m=parseMatch($('jointxt').value);
 if(!m){$('joinerr').textContent='请检查挑战码，例如 CPU-123456。';return}
 if(match&&m.seed===match.seed){
  if(m.opp)match.opp=m.opp;
  rememberMatch();return dayPlan()
 }
 newDuel(m)
}

function albumLink(){return button('album',icon('album')+(s.life.legacy?'四季画册 · 旧版毕业留念':'四季画册 · 预览校园'),'','artbtn')}
function album(k=seasonOf(s)){
let grad=s.life.legacy;
pop(grad?'毕业纪念册':'药大四季 · 场景预览',(grad?'<img class="album" src="'+artPics[3]+'"><p class="memo">从第一次上课，到第 40 个学分。<br>毕业快乐！回到校园，还能继续学习和经营。</p>'+mini([['在校天数',s.day],['累计学分',s.credits],['答对题次',s.correct],['经营利润',money(s.profit)]]):'')+
'<div class="seasonpick">'+['春樱','盛夏','金秋','冬雪'].map((name,i)=>button('viewseason',name,i,i===k?'sel':'')).join('')+'</div><canvas id="preview" width="1536" height="1024"></canvas><div class="memo">每 7 天换季 · 预览不改变存档</div>'+talk(1,['教学楼旁的花开了。第一节课想选什么？','等天黑了再回来，草地上会亮起萤火虫。','银杏叶落了一地，要不要捡一片当书签？','外面下雪了！去食堂吃点热的吧。'][k])+button('done','回到游戏','','primary'));
Art.draw($('preview'),{...s,day:k*7+1,hour:[9,19,16,10][k],weather:0,scene:'campus'},{x:11,y:6},1337)
}
function learned(i){return s.mastered.filter(j=>QUESTIONS[j].course===i).length}
function available(i){return Curriculum.pool(s,i).length}
const scoreText=n=>n<0?'未考':n+' 分';
function gradeLine(i){let [m,f]=s.scores[i],p=Curriculum.pct(s,i);return '<div class="gradeLine"><span>期中 '+scoreText(m)+'</span><span>期末 '+scoreText(f)+'</span><b>'+(p===null?'待结课':p+' 分 · '+Curriculum.points(p).toFixed(1)+' 绩点')+'</b></div>'}
function classroom(library){let i=course,n=s.units[i],u=UNITS[i*20+n],av=available(i);
return School.switcher()+button('skills',Life.skills[skillOf[i]]+' · '+(Life.skill(s,skillOf[i])?'已解锁':'学 1 节并答对 2 题解锁'),'','skillBtn')+'<div class="unitCard"><div class="price-row"><b>'+COURSES[i]+'</b>'+button('notes','章节目录',i,'plain')+'</div><div class="track"><i style="width:'+n*5+'%"></i></div><div class="muted">已学 '+n+' / 20 节　掌握 '+learned(i)+' / '+fullSize(i)+' 题</div><small>知识 '+s.knowledge[i]+' · '+(s.knowledge[i]>=20?'可在随堂练习中查笔记，每天一次':'达到 20 后可在练习时查笔记')+'</small></div>'+
(n<20?action(library?'read':'study','第 '+(n+1)+' 节 · '+u.name,(library?'自主阅读 · 知识 +8':'上课学习 · 知识 +12'),'2 小时 · 体力 −'+(library?10:15),i,'book'):notice('课程已学完，可从章节目录回看全部案例。'))+
(library?action('review','复习错题','各科共 '+s.wrong.length+' 道 · 隔天可重试','1 小时 · 体力 −5','','diary')+go('class','去教学楼考试'):
action('exam','随堂练习',av?'还有 '+av+' 题可练 · 优先本节新题':n===0?'先学第一节课':'继续学习或隔天重练错题','1 小时 · 体力 −8',i,'credit')+sub('阶段考试')+gradeLine(i)+[0,1].map(k=>{
let locked=n<10*(k+1)||k&&s.scores[i][0]<0;
let info=n<10*(k+1)?'学完第 '+(k+1)*10+' 节后解锁':locked?'先完成期中考试':s.scores[i][k]===100?'已满分':s.sitting[i][k]===s.day?'明天可以重考':'10 道题 · 2 小时 · 体力 −16';
return button('paper','<b>'+(k?'期末':'期中')+'考试</b><small>'+info+'</small>',2*i+k,'paperBtn'+(locked?' muted':''))}).join('')+button('rules','查看评分规则','','plain'))+'<div class=pairs>'+button('mock','课程自测',i)+button('sRelated','相关资料 ↗',i)+'</div>'}
function academic(){return School.page()}
function scoring(){pop('成绩与绩点',notice('这里使用游戏自定的计分方法，与学校真实教务规则无关。')+'<p>每门课学完前 10 节可以考期中，学完 20 节且已考期中可以考期末。期中覆盖前半学期，期末覆盖全课。每次从 10 个不同章节各抽 1 题，优先抽未掌握的题。</p>'+sub('每场满分 100 分')+'<p>每题 10 分，每场每天可考一次，取最高分。普通练习不计入成绩。首次答对每道题获得 1 学分和 ¥25，重复答对不再奖励。</p>'+sub('自定四分制')+'<p>课程总评为期中 40% 加期末 60%。低于 60 分绩点为 0，60 分为 1.0，之后每分加 0.1，90 分起按 4.0 计。平均绩点按两场都考完的科目等权计算。</p>'+button('done','知道了','','primary'))}
function notes(i){let n=s.units[i];pop(COURSES[i]+' · 章节目录','<div class="muted">已学 '+n+' / 20 节 · 回看已学课程不扣体力和时间</div>'+UNITS.slice(i*20,i*20+20).map((u,j)=>(j%5===0?sub(i>=5?'第 '+(j+1)+' 至 '+(j+5)+' 节':['基础概念','经营应用','数据分析','综合决策'][j/5]):'')+(j<n?button('chapter','<span>'+u.n+'　'+u.name+'</span><small>掌握 '+s.mastered.filter(k=>QUESTIONS[k].unit===u.id).length+'/'+(i>=5?3:5)+'</small>',u.id,'chapterBtn'):'<div class="locked">'+u.n+'　'+u.name+(j===n?' · 下一节':'')+'</div>')).join('')+button('attend','前往教学楼',i,'primary'))}
function chapter(id,reward=''){if(id>=100)return School.lesson(id,reward);let u=UNITS[id],story=HISTORY.find(h=>h[0]===id),num=BANK.find(q=>q.unit===id&&q.level===3&&q.id>=50&&u.n>10&&q.q.endsWith('？')&&q.q!==''&&q.id===Math.max(...BANK.filter(t=>t.unit===id).map(t=>t.id)));
pop(COURSES[u.c]+' · 第 '+u.n+' 节','<div class="lessonTitle">'+icon('book')+'<h2>'+u.name+'</h2></div>'+(reward?notice(reward):'')+'<p>'+u.def+'。</p>'+sub('模拟情境')+'<p>'+u.scene+'。你会怎么做？</p><details class="idea"><summary>展开思路与易错点</summary><b>'+u.good+'。</b><p>'+u.why+'。注意避免「'+u.bad+'」的误区。</p></details>'+(num?'<details class="idea"><summary>计算示例</summary>'+num.q+'<p>'+num.why+'</p></details>':'')+(story?sub('真实案例 · '+story[1])+'<p>'+story[2]+'</p><a class="source" target="_blank" rel="noopener noreferrer" href="'+story[4]+'">'+story[3]+'</a>':'')+'<div class="btnrow">'+button('notes','章节目录',u.c)+(s.scene==='class'&&available(u.c)&&s.hour<22&&s.energy>=8?button('again','随堂练习 · 1 小时',u.c,'primary'):button('done','学完了','','primary'))+'</div>')}
function quiz(){let q=QUESTIONS[s.activeQuiz],a=s.paper;pop(a?COURSES[a.c]+(a.k?' · 期末':' · 期中')+'　'+(a.responses.length+1)+'/10':'随堂练习','<span class="tag">'+COURSES[q.course]+' · '+['基础','进阶','挑战'][q.level-1]+'</span><p class="question">'+q.q+'</p>'+q.opts.map((o,i)=>button('answer','ABC'[i]+'　'+o,i)).join('')+Moments.hint(q)+'<p class="muted">'+(a?'作答后自动进入下一题，全部完成后显示成绩。':'首次答对获得 1 学分和 ¥25。答错后次日可重试。')+'</p>')}
function judge(i){
let who=skillOf[QUESTIONS[s.activeQuiz].course],prior=Life.skill(s,who),before=s.credits,old=s.quest,r=Engine.answer(s,i);if(!r.ok)return;render();if(r.more){tone(520);return quiz()}
let a=r.paper,bonus=s.quest>old?notice('达成「'+QUESTS[old][0]+'」，额外获得 ¥75。'):'';
if(!prior&&Life.skill(s,who))bonus+=notice('解锁经营能力 · '+Life.skills[who]+'。'+Life.details[who]);if(Life.done(s)&&s.life.year<4)bonus+=button('road','学年任务已完成 · 查看成长手册','','primary');if(a){tone();return pop(COURSES[a.c]+(a.k?' · 期末':' · 期中'),'<div class="lessonTitle">'+icon('credit')+'<h2>本次 '+r.score+' 分</h2></div>'+gradeLine(a.c)+bonus+sub('逐题解析 · 成绩保留最高分')+a.ids.map((id,j)=>{let q=QUESTIONS[id],pick=a.responses[j];return '<details '+(pick!==q.correct||j===0?'open':'')+'><summary>'+(pick===q.correct?'✓ ':'✗ ')+q.q+'</summary>你选了「'+q.opts[pick]+'」<br><b>正确答案　'+q.opts[q.correct]+'</b><p>'+q.why+'</p></details>'}).join('')+button('done','完成','','primary'))}
tone(r.good?860:240);pop(r.good?'回答正确':'已加入错题本','<b>'+r.q.q+'</b>'+notice('正确答案　'+r.q.opts[r.q.correct])+'<p>'+r.q.why+'</p>'+sub(r.good?r.freshPoint?'学分 +1　奖励 ¥25':'已掌握 · 不重复计分':'明天可在图书馆复习')+bonus+(s.scene==='class'&&available(r.q.course)&&s.energy>=8&&s.hour<22?button('again','下一题 · 1 小时 / 体力 −8',r.q.course,'primary'):'')+button('done','结束练习'))}
let productIndex=0;function shopPanel(){
if(!s.open)return button('skills','课程与经营能力','','skillBtn')+notice('在教学楼获得 3 个学分，准备 ¥600 启动资金，就能在创业中心申请开店。')+go(s.credits<3?'class':'startup');
let here=s.scene==='shop';if(!Life.supply(s,productIndex))productIndex=0;let picks='<div class="goodsGrid">'+GOODS.map((g,i)=>'<button data-cmd="selectGoods" data-arg="'+i+'" class="'+(productIndex===i?'goodsOn':'')+'" '+(Life.supply(s,i)?'':'disabled')+'>'+g.name+'<small>'+(Life.supply(s,i)?'库存 '+s.stock[i]+' 件':i===3?'解锁新供应商':'Lv.'+(i+1)+' 解锁')+'</small></button>').join('')+'</div>';
let html=mini([['累计经营利润',money(s.profit)],['今日客流',s.market+'%'],['累计营业收入',money(s.revenue)],['库存成本',money(sum(s.stock.map((n,i)=>n*GOODS[i].cost)))]]);
if(!here)return html+Street.links()+go('shop','去药店经营')+button('skills','课程能力','','skillBtn')+Story.report()+ledger();
return '<div class="muted">店铺 Lv.'+s.shopLevel+'　客流 '+s.market+'%　利润 '+money(s.profit)+'</div>'+Store.tabline()+Street.links()+action('sell','开门营业','共 '+sum(s.stock)+' 件库存 · 所有商品一起销售','2 小时 · 体力 −12','','coin')+'<div class="tabPrices"><b>现金 '+money(s.cash)+'</b>'+button('skills','课程能力　'+Life.skills.filter((_,i)=>Life.skill(s,i)).length+' / 5 ›')+'</div>'+picks+GOODS.map((g,i)=>i!==productIndex?'':!Life.supply(s,i)?'<div class="muted locked">'+g.name+(i===3?' · 新供应商能力解锁':' · Lv.'+(i+1)+' 解锁')+'</div>':'<div class="product"><b>'+g.name+'</b>　库存 '+s.stock[i]+' 件<div class="price-row"><small>成本 ¥'+g.cost+'</small><b id="price'+i+'">售价 ¥'+s.prices[i]+'</b></div><input class="slider" aria-label="'+g.name+'售价" type="range" min="'+g.cost+'" max="'+g.cost*3+'" value="'+s.prices[i]+'" data-price="'+i+'"><small id="forecast'+i+'">'+forecast(i)+'</small>'+'<div class="little">'+[5,10,15].map((v,k)=>button('buy','买 '+v+' 件<small>¥'+(g.cost*v)+'</small>',i===3?9+k:i+3*k)).join('')+'</div><small>每次采购 1 小时 · 体力 −4</small>'+'</div>').join('')+Story.shopOptions()+action('marketing','合规宣传 · ¥'+Life.cost(s,50),'声誉 +6','1 小时 · 体力 −6','','rep')+(s.shopLevel<5?action('upgrade','店铺升级 · ¥'+Life.cost(s,250+150*s.shopLevel),'需 '+4*s.shopLevel+' 声誉 · 增加客流','2 小时 · 体力 −10','','shop'):'店铺已满级')+Story.report()+ledger()}
function forecast(i){let g=GOODS[i],d=Engine.demand(s,i);return (Life.skill(s,0)?'精确需求 '+Math.max(0,Math.round(d)):'预计需求 '+Math.max(0,Math.round(d-1))+'–'+Math.max(0,Math.round(d+1)))+' 件 · 单件毛利 ¥'+(s.prices[i]-g.cost)}
function ledger(){return sub('经营账本')+notice('累计售出 '+s.salesCount+' 件，毛利 '+money(s.profit+s.expenses)+'。扣除开店、配送、宣传、人工和升级费用 '+money(s.expenses)+'，经营利润 '+money(s.profit)+'。未售库存不计入销售成本。')}
const Play42=(()=>{
 const names=['综合体验','校园人生','专注学习','商业经营'],tags=['探索四年生活，平衡学业和经营','优先看朋友来信、社团和湖畔活动','打开就能自习、读卷、做题','跟进开店进度、补货和营业'];
 const pics=[0,21,3,10],focused=()=>s.tales.mode===2&&tab==='shelf';
 function menu(){
   if(!hasLook(s)||!$('welcome').hidden||s.activeQuiz!==null||Frames.visible())return;
   pop('今天想怎么玩？','<div class="modeGrid">'+names.map((n,j)=>'<button class="modeCard" data-cmd="pickMode" data-arg="'+j+'" aria-pressed="'+(j===s.tales.mode)+'"><img src="'+Frames.photo(pics[j])+'" alt=""><span><b>'+n+(j===s.tales.mode?'　✓':'')+'</b><small>'+tags[j]+'</small></span></button>').join('')+'</div><p class="tips42">四种玩法共用当前存档。点左上角的「药大人生」就能随时切换，计时不会中断。</p>'+button('done','继续当前玩法','','plain'))
 }
 function ribbon(){
   if(s.tales.mode===1)return button('mail42',icon('friends')+'<span>朋友来信</span><b>'+s.tales.letters.reduce((n,l)=>n+l.length,0)+' / 9　›</b>','','ribbon42');
   if(s.tales.mode!==3)return '';
   const want=s.open?'shop':s.credits<3?'class':s.cash<600?'canteen':'startup',info=s.open?'库存 '+sum(s.stock)+' 件 · 累计利润 '+money(s.profit):'开店学分 '+Math.min(3,s.credits)+' / 3　'+(s.cash>=600?'资金已备齐':'还差 '+money(600-s.cash));
   return button('go',icon('shop')+'<span>'+info+'</span><b>'+({class:'去学习',startup:'去开店',canteen:'去兼职',shop:'去药店'})[want]+' ›</b>',want,'ribbon42')
 }
 function hub(){
  const f=s.days40.focus,c=f?.c??(s.days40.lastCourse>=0?s.days40.lastCourse:course),topic=COURSES[c],scene=s.tales.view;
  const img=Desk40.cover(),n=Desk40.count(c);
  return '<div class="hero42" data-bg="'+scene+'" style="background-image:linear-gradient(0deg,#071e23ed,transparent 98%),url('+img+')"><small>自习室　/　'+Desk40.title()+'</small><div><h2>'+topic+'</h2><p>'+(f?escapeText(f.goal||'本次专注 '+f.min+' 分钟'):'已专注 '+s.days40.total+' 分钟　·　'+(n?n+' 道错题待复习':'今天想学点什么？'))+'</p>'+button('deskOpen',f?'查看计时':'去自习室',99,'primary')+'</div></div>'+
    '<div class="hubActions">'+button('mock',icon('book')+'本课自测',c)+button(n?'deskWrong':'sRelated',icon('credit')+(n?'错题回看':'本课资料'),c)+button('studyHome',icon('compass')+'回到地图')+'</div>'
 }
 let stamp=null;
 function sync(){
   let m=s.tales.mode,app=$('app'),h=$('hub42'),on=focused();
   $('modeName').textContent=names[m]+' ▾';$('modeSwitch').title='切换玩法 · '+names[m];app.dataset.play=m;
   app.classList.toggle('focus42',on);h.hidden=!on;
   if(on){
    const d=s.days40,k=[d.focus?.uid,d.focus?.goal,d.total,d.buddy,d.lastCourse,course,s.skin,s.tales.view,s.day,s.major,s.wrong.length,s.attempts,s.practice?.seen?.length].join('|');
    if(k!==stamp||!h.firstChild){h.innerHTML=hub();stamp=k}
   }else stamp=null
 }
 function handle(cmd,i){
   if(cmd==='modes42')menu();
   else if(cmd==='studyHome'){tab='actions';render(true);window.scrollTo(0,0)}
   else if(cmd==='pickMode'&&names[i]){
    if(s.activeQuiz!==null||!hasLook(s))return true;
    s.tales.mode=i;tab=i===2?'shelf':'actions';modal.close();stop();render(true);window.scrollTo(0,0);toast(names[i]+' · 已切换')
   }else return false;
   return true
 }
 $('modeSwitch').onclick=menu;
 $('modeSwitch').onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();menu()}};
 return {names,sync,handle,ribbon,focused}
})();

function panelHTML(){
if(tab==='growth')return Story.yearPanel()+Five.albumLink()+Diary40.link();
if(tab==='diary')return head('diary','校园日记','最近 50 条记录')+Five.albumLink()+Five.postLink(true)+Diary40.link()+Cast.link()+albumLink()+Youth.link()+button('journal','四年手记 · 生成长图','','whole')+button('goals','查看成长目标与成就','','plain')+logList(50);
if(tab==='shelf')return Shelf.page();if(tab==='book')return academic();
if(tab==='shop')return head('shop','模拟药店',s.open?'店铺 Lv.'+s.shopLevel:'等待开业')+shopPanel();
if(s.scene==='park')return Park.panel();let p=place(s.scene);if(!p)return campusHome();
let html=head(p.id,p.name,p.desc);if(p.id==='shop')html+=talk(1,s.open?'点两侧货架调价进货，点柜台接订单。开门营业仍可批量销售。':'先去创业中心申请开店，我帮你看进货单。');
switch(p.id){
case 'dorm':return html+action('sleep','睡到明天','12 点后可用 · 体力恢复至 '+(95+(s.plus.health>=75?5:0)-(s.plus.stress>=70?12:0))+'','次日 08:00','','dorm')+action('rest','午间小憩',s.life.bond[1]>=4?'体力 +40':'体力 +28','1 小时','','energy')+sub('宿舍装修 · '+s.room+'/5')+action('furnish','布置宿舍 · 家具店','拖动、调整大小，先试摆再决定购买','进入','','dorm')+notice('每 7 天收到 ¥250 生活费。获得 3 学分后，还能按学分领取奖学金。');
case 'class':case 'library':return html+(p.id==='library'?Desk40.link():'')+classroom(p.id==='library');
case 'canteen':return html+action('eat','食堂用餐 · ¥15','体力 +40','1 小时','','canteen')+action('work','校园兼职','收入 ¥100','3 小时 · 体力 −22','','coin');
case 'startup':return html+(s.open?go('shop'):action('open','申请开店 · ¥600','需要 3 学分，已有 '+s.credits+' 学分','2 小时 · 体力 −10','','shop'))+action('research','校园市场调研',s.marketDay===s.day?'今天已完成':'营销知识 +8 · 声誉 +'+(s.life.bond[2]>=4?5:3),'2 小时 · 体力 −10','','book')+action('case','商业挑战',s.challengeDay===s.day?'今天已挑战':'算出盈亏平衡点，赢 ¥60','每日一次','','star');
case 'shop':return html+shopPanel()}}
function render(reset=false){
if(!hasLook(s))return;
LiveFace.profile();$('profile').title=(s.nickname||'同学')+' · 更换形象';warm43();
const p=place(s.scene),q=QUESTS[s.quest];
$('season').textContent=['春','夏','秋','冬'][Math.floor((s.day-1)/7)%4]+'季 · '+Life.years[s.life.year];
$('clock').textContent='第 '+s.day+' 天　'+String(s.hour).padStart(2,'0')+':00';
$('stats').innerHTML=[['coin','资金',money(s.cash)],['energy','体力',s.energy+'/100'],['book','知识',sum(s.knowledge)],['credit','学分',s.credits],['rep','声誉',s.rep],['box','库存',sum(s.stock)]].map(([i,n,val])=>'<div class="metric"><i>'+icon(i)+'</i><div><label>'+n+'</label><strong>'+String(val).replace('/100','<em> / 100</em>')+'</strong></div></div>').join('');
Five.track();Status410.sync();Play42.sync();
$('weather').textContent=(s.hour>=18?'☾ 夜晚 · ':'')+(seasonOf(s)===3?'❄ 飘雪':['☀ 晴','☂ 小雨','☁ 多云'][s.weather]);
Songs.refresh();$('exit').hidden=!p;$('zone').hidden=!!p;$('zone').textContent=s.scene==='park'?'校车·教学区':'校车·湖畔';
$('quick').innerHTML=p?PLACES.map(a=>button('go',a.name,a.id,a===p?'active':'')).join(''):'';
$('quick').hidden=!p;
$('quest').textContent=q?'选做 · '+q[0]:'全部目标已完成';$('questDesc').textContent=q?q[1]:'继续经营或收集全部 '+BANK.length+' 个学分';$('questProgress').textContent=q?Math.min(q[2](s),q[3])+' / '+q[3]:'8 / 8';
document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));
Desk40.tick(true);World.controls();$('cellphone').classList.toggle('unread',Youth.next()>=0||Five.newMail());let y=$('panel').scrollTop;fillPanel();if(tab==='shelf')Shelf.fill();$('panel').scrollTop=reset?0:y;position();save();draw();
}
let areaIntro=null;
const Status410=(()=>{
 let pref=null;
 const compact=matchMedia('(max-width: 930px)');
 try{const v=HostStore.getItem('cpu.minimal410');if(v==='1'||v==='0')pref=v==='1'}catch{}
 const collapsed=()=>pref===null?compact.matches:pref;
 function sync(){
  const e=$('app'),box=$('stats'),brief=collapsed();
  e.classList.toggle('brief410',brief);
  let btn=$('toggle410');
  if(!btn){
   btn=document.createElement('button');btn.id='toggle410';btn.type='button';
   btn.onclick=()=>{
    pref=!collapsed();try{HostStore.setItem('cpu.minimal410',pref?'1':'0')}catch{}
    sync()
   };
   box.appendChild(btn)
  }
  btn.innerHTML=brief?'全部<span>⌄</span>':'精简<span>⌃</span>';
  btn.title=brief?'展开全部属性和完整插画':'只看资金、体力和学分，缩小插画';
  btn.setAttribute('aria-label',btn.title);btn.setAttribute('aria-expanded',String(!brief))
 }
 if(compact.addEventListener)compact.addEventListener('change',()=>{if($('toggle410'))sync()});
 return {sync}
})();

function fillPanel(canReuse=false){
 const host=$('panel'),html=panelHTML();
 const split=tab==='actions'&&World.outside()?html.indexOf('<div class="mTrip">'):-1;
 const intro=split<0?null:html.slice(0,split);
 const controls=host.querySelector('#areaChoices');
 if(canReuse&&intro!==null&&intro===areaIntro&&controls)controls.innerHTML=html.slice(split);
 else host.innerHTML=split<0?html:intro+'<div id="areaChoices">'+html.slice(split)+'</div>';
 areaIntro=intro
}

let brush43='',preJob43=0;
function warm43(){
 if(!s.style||!Number.isInteger(s.skin))return;
 const id=JSON.stringify([s.skin,s.style]);
 if(brush43===id)return;
 brush43=id;
 let tag=++preJob43,pose=0,tried=0;
 function idle(){
  if(tag!==preJob43)return;
  if(document.hidden||route.length||World.busy()||v.moving){if(tried++<36)setTimeout(idle,260);return}
  const a=Wardrobe.draw(s,[1,2,0][pose]);
  if(!a.naturalWidth&&tried++<16){setTimeout(idle,150);return}
  if(++pose<3)queue()
 }
 function queue(){if(window.requestIdleCallback)window.requestIdleCallback(idle,{timeout:1100});else setTimeout(idle,120)}
 queue()
}
function refreshArea(){
 $('zone').textContent=s.scene==='park'?'校车·教学区':'校车·湖畔';
 position();
 if(tab!=='actions')return;
 fillPanel(true)
}
function position(){
 let label,action;
 if(s.scene==='park'){
  let j=Park.near();label=j>=0?Park.spots[j]:'湖畔区';action=j>=0?'参加活动':'校车导航'
 }else{
  const p=Engine.nearest(s),outside=s.scene==='campus';
  label=outside?(p?p.name+' 门前':'校园广场'):p.name+' 内';
  action=outside?(p?'进入':'校园导航'):s.scene==='shop'&&s.open?'接待顾客':'查看行动'
 }
 if($('location').textContent!==label)$('location').textContent=label;
 if($('interact').textContent!==action)$('interact').textContent=action
}
function stop(){World.cancel();hold=null;route=[];arrival=null;v.target=null;v.moving=false;v.x=s.x;v.y=s.y}
function draw(t=performance.now()){if(!Play42.focused())World.draw(t)}
function switchScene(id){if(id.startsWith('cross'))return World.cross(id==='crossE');if(id.startsWith('out'))return Park.open(+id.slice(3));stop();v.dir='down';let p=place(s.scene);if(id==='park'){s.x=11;s.y=6}else if(id==='campus'){[s.x,s.y]=p?p.door:[11,6]}else{s.x=11;s.y=10}
s.scene=id;let loc=PLACES.findIndex(q=>q.id===id);if(loc!==-1)s.youth.visits|=1<<loc;tab='actions';stop();render(true);tone(520);if(map.animate&&!matchMedia('(prefers-reduced-motion:reduce)').matches)map.animate([{opacity:.52,transform:'scale(1.045)'},{opacity:1,transform:'scale(1)'}],{duration:310,easing:'ease-out'});
if(matchMedia('(max-width:930px)').matches){$('stats').scrollIntoView({block:'start',behavior:'auto'})}}
function travel(id){if(modal.open)modal.close();if(s.scene==='park')return World.moveTo(false,id==='campus'?[11,6]:id);if(s.scene!=='campus'||id==='campus')switchScene(id);else navigate(...place(id).door,id)}
function navigate(x,y,id=null){stop();let path=Engine.path(s.scene,s.x,s.y,x,y);if(!path.length){if(s.x===x&&s.y===y){if(id)switchScene(id)}else toast('这里无法通行，试试旁边的小路。');return}
route=path;arrival=id;v.target=[x,y]}
let last=0,mapInView=true;
if(window.IntersectionObserver)new IntersectionObserver(rows=>{mapInView=rows[0].isIntersecting},{rootMargin:'40px'}).observe(map);
function outdoorPoint(x,y){
 return s.scene==='park'?Park.xy(x,y):Art.xy(x,y,true)
}
function advance(dt){
 const outside=World.outside();
 let walked=0;
 let distance=outside?dt*36/(s.plus.bike?52:94):dt/94;
 while(distance>0){
  if(World.busy()){
   const prev=distance;distance=World.frame(distance);walked+=prev-distance;
   if(World.busy())break
  }else{
   const to=route[0];if(!to)break;
   const dx=to[0]-v.x,dy=to[1]-v.y;
   v.dir=Math.abs(dx)>Math.abs(dy)?(dx<0?'left':'right'):(dy<0?'up':'down');
   let d;
   if(outside){
    const a=outdoorPoint(v.x,v.y),b=outdoorPoint(...to);
    d=Math.hypot(b[0]-a[0],b[1]-a[1])
   }else d=Math.hypot(dx,dy);
   walked+=Math.min(distance,d)*(outside?1:32);
   if(d>distance){v.x+=dx*distance/d;v.y+=dy*distance/d;break}
   distance-=d;
   [s.x,s.y]=route.shift();v.x=s.x;v.y=s.y;position();
   if(!route.length){
    const id=arrival;arrival=null;v.target=null;
    if(id){
     if(id==='crossE'||id==='crossW')World.cross(id==='crossE');
     else{v.moving=false;save();switchScene(id);return}
    }
   }
  }
  if(!World.busy()&&!route.length){
   if(hold)step(hold.dir);
   if(!World.busy()&&!route.length)break
  }
 }
 if(walked)v.gait=((v.gait||0)+walked*.063)%(2*Math.PI);
 v.moving=World.busy()||!!route.length;
 if(!v.moving)save()
}
let idle42=0,economy43=false,slow43=0,fast43=0;
function wake42(){
 if(!idle42)return;
 clearTimeout(idle42);idle42=0;last=performance.now();requestAnimationFrame(frame)
}
function snooze42(){
 if(!idle42)idle42=setTimeout(wake42,250)
}
for(const event of ['pointerdown','keydown','click','visibilitychange'])document.addEventListener(event,wake42,true);
modal.addEventListener('close',wake42);
function frame(t){
 const dt=Math.min(50,Math.max(0,t-last));last=t;
 if(!document.hidden&&!modal.open&&!Frames.visible()&&$('welcome').hidden){
  if(Play42.focused()&&!World.busy()&&!route.length){snooze42();return}
  if(World.busy()||route.length){
   if(dt>=31){slow43++;fast43=0}else if(dt>0&&dt<23){fast43++;slow43=Math.max(0,slow43-1)}
   if(slow43>=7)economy43=true;else if(fast43>=52)economy43=false;
   advance(dt);if(!modal.open&&!Frames.visible()){draw(t);v.last=t}
  }else if(!mapInView){snooze42();return}else if(t-(v.last||0)>(Motion.slow.matches&&!Live.online()?200:World.outside()||s.scene==='shop'?60:118)){
   draw(t);v.last=t
  }
 }else {snooze42();return}
 requestAnimationFrame(frame)
}
const dirs={up:[0,-1],down:[0,1],left:[-1,0],right:[1,0]};
function step(dir){
 if(modal.open||World.busy()||Frames.visible()||!$('welcome').hidden)return;
 if(v.target){
  World.manual();arrival=null;v.target=null;
  if(v.x===s.x&&v.y===s.y)route=[];else route.length=Math.min(1,route.length)
 }
 if(route.length)return;
 const [dx,dy]=dirs[dir],x=s.x+dx,y=s.y+dy;
 if((s.scene==='campus'&&x===21||s.scene==='park'&&x===0)&&y>=5&&y<=7)return World.cross(s.scene==='campus',s.y);
 if(Engine.walkable(s.scene,x,y))route=[[x,y]];
 else if(!World.outside()&&dy===1&&s.y===11&&[10,11].includes(s.x))switchScene('campus')
}
function press(dir,source){
 if(modal.open||Frames.visible()||!$('welcome').hidden)return;
 hold={dir,source};if(World.busy())World.manual(dir);else step(dir)
}
function release(source){if(hold?.source===source)hold=null}
function interact(){if(modal.open||World.busy())return;if(s.scene==='shop'&&s.open&&s.y!==11)return Store.handle('counter');if(s.scene==='park')return Park.near()>=0?Park.open(Park.near()):Phone.handle('bus');let p=Engine.nearest(s);if(s.scene!=='campus'){if(s.y===11&&[10,11].includes(s.x))switchScene('campus');else{tab='actions';render(true);$('panel').scrollIntoView({block:'nearest'});$('panel').querySelector('button')?.focus({preventScroll:true})}}else if(p)switchScene(p.id);else pop('校园导航',PLACES.map(p=>go(p.id)).join(''))}
$('interact').onclick=interact;$('exit').onclick=()=>switchScene('campus');
World.init();
document.querySelectorAll('[data-dir]').forEach(b=>{
 b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);press(b.dataset.dir,e.pointerId)};
 b.onpointerup=b.onpointercancel=b.onlostpointercapture=e=>release(e.pointerId);
 b.onclick=e=>{if(!e.detail)step(b.dataset.dir)}
});
window.addEventListener('keyup',e=>release(e.key.toLowerCase()));
window.addEventListener('blur',()=>{hold=null});
function suspendWalk(){
 hold=null;last=performance.now();
 if((v.moving||World.busy()||route.length)&&hasLook(s))save()
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)suspendWalk();else last=performance.now()});
window.addEventListener('pagehide',suspendWalk);
window.addEventListener('keydown',e=>{if(Play42.focused()||!$('welcome').hidden||modal.open||Frames.visible()||e.ctrlKey||e.metaKey||e.altKey||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;let k=e.key.toLowerCase(),dir=({w:'up',a:'left',s:'down',d:'right',arrowup:'up',arrowleft:'left',arrowdown:'down',arrowright:'right'})[k];if(dir){e.preventDefault();if(!e.repeat)press(dir,k)}else if(World.outside()&&['+','=','-','0'].includes(k)){e.preventDefault();World.zoom(k==='-'?-10:10,k==='0'?100:0)}else if(k==='e'&&!e.repeat)interact();else if(k==='escape'&&s.scene!=='campus')switchScene('campus')});
function goals(){pop('成长目标',notice('按顺序完成，每达成一个目标奖励 ¥75。这些是个人挑战。进入「成长」完成学年任务，逐年升学，毕业后仍可继续经营。')+QUESTS.map(([n,d,f,b],i)=>'<div class="logitem"><b>'+(i<s.quest?'✓ ':i===s.quest?'★ ':'')+n+'</b>　'+(i<s.quest?'已达成':Math.min(f(s),b)+' / '+b)+'<br>'+d+'</div>').join(''))}
function execute(id,arg){if(Frames.visible())return;let old=s.quest,res=Engine.act(s,id,arg);if(!res.ok)return toast(res.msg);NX.after(s,id);render();tone();let msg=res.msg+(s.quest>old?' 达成目标，额外获得 ¥'+75*(s.quest-old)+'！':'');
if(res.quiz!==undefined){quiz();if(id==='paper')Frames.play(['教学楼 · 考试',COURSES[Math.floor(arg/2)]+(arg%2?' · 期末考试':' · 期中考试'),43]);return}
try{
if(id==='study'||id==='read'){chapter(arg*20+s.units[arg]-1,msg);return Motion.vignette(id)}
if(id==='rest'){pop('小憩片刻',notice(msg)+button('done','继续今天的安排','','primary'));return Motion.vignette(id)}if(id==='sleep'){pop('第 '+s.day+' 天 · 早安',talk(0,['又一个春天，带本书去树下坐坐。','夏天到了，傍晚出门看看萤火虫。','金黄的银杏叶飘到了宿舍窗前。','窗外下雪了，去食堂吃早餐吧。'][seasonOf(s)])+s.logs.filter(l=>l.day===s.day).map(l=>notice(escapeText(l.text))).join('')+Youth.link()+Moments.link()+button('done','开始新的一天','','primary'));return Motion.vignette(id)}
if(id==='open')return pop('开业成功',talk(1,'恭喜开张！第一次先少进一点货，看看今天的客流。')+notice(msg)+button('go','前往药店采购','shop','primary'));
if(id==='sell'||id==='delegate')return pop('营业结算',notice(msg)+Street.receipt(res.receipt)+ledger()+button('done','完成','','primary'));toast(msg)}finally{Frames.show(id,arg,msg)}}
document.querySelector('.quest').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();goals()}};
function settings(){let back=loadSlot(backup);pop('存档与设置',button('modes42','切换玩法 · '+Play42.names[s.tales.mode])+Five.packLinks()+Frames.options()+button('files','存档管理 · 三个位置')+button('look','形象与昵称 · '+escapeText(s.nickname||'同学'))+button('cast','我的立绘 · 拍纪念照',s.skin)+notice('登录后进度会自动存到云端，换设备可以接着玩。题签、卷面批注和下面的手动存档只保存在当前浏览器。')+button('backup','手动保存进度')+(back?button('restore','恢复手动存档 · 第 '+back.day+' 天 '+back.hour+':00'):'')+(location.protocol==='file:'?'':'')+button('reset','重新开始','','danger'))}
$('settings').onclick=settings;$('help').onclick=()=>pop('玩法说明', '<b>青春纪念版 · 5.0.0</b>'+Five.intro()+button('modes42','切换玩法 · 进度共用')+button('mail42','朋友来信 · 见见小满、阿程和乔乔')+notice('左上角游戏名可切换玩法。自习时，点顶部的场景名换景。「日记」里翻看同行故事簿。「学业」可以定时自习。双人头像里能约好友开店，也支持一台设备同屏玩。')+'<b>中国药科大学 · 跨专业选课</b>'+notice('「学业」可切换方向，进入自习室做 5、10 或 20 题，错题和收藏随存档保留。「资料」里能直接翻看往年卷和自编讲义。上课、吃饭等行动会展示留影，可在设置里调整时长。点「成长」可看四年任务，约同学、参加社团，查看结局。每科上 1 节课并答对 2 题，就能获得对应的店铺能力。通过「成长」选择五种发展方向，只有创业方向要求开店。答对 3 道不同的题，就能带着 ¥600 去创业中心。点「湖畔区」可以锻炼、实习、做志愿。顶部手机可排课、看流水、换乘校车或单独存档。')+'<p>点地图左上角的折叠地图可跨区寻路，旁边的单车可以加速。支持双指缩放、加减按钮和 Shift 加滚轮。沿东西大道可以从教学区步行到湖畔区。点击建筑会自动走到门口并进入。也能用方向键或 WASD 移动，E 互动，Esc 返回校园。手机可长按方向键。点路上的同学和猫咪可以互动。右上角头像可换装。「同学互动」里可以用明信片串门，或挑战三天柠檬茶经营赛。</p>'+sub('光影校园')+'<p>手机消息和日记里可以回复邀约。每天一次，回应会影响好友的下次来信。到访地点、完成湖畔活动可以收集足迹。日记中的四年手记能保存成长图。</p>'+sub('一天怎么安排')+'<p>每天 8 点起床，22 点后回宿舍睡觉。移动不消耗时间，离线时游戏暂停。体力不足可小憩或去食堂吃饭。</p>'+sub('经营提示')+'<p>先采购，再调整售价并开门营业。调价时查看预计需求，别让过多资金压在库存里。柜台每天有三位预约顾客，另计销量。点货架补货，3 级后可开分店。现金不足时可以去食堂兼职。</p>'+button('goals','查看成长目标')+button('done','知道了','','primary'));
$('sound').onclick=Songs.panel;
document.querySelector('.quest').onclick=goals;
function replaceState(a){Live.leave();productIndex=0;modal.close();stop();s=a;Five.reset();course=s.lesson;tab=s.tales.mode===2?'shelf':'actions';stop();showWorld();if(s.activeQuiz===null&&hasLook(s))toast('进度已载入')}
let incoming=null;
$('importFile').onchange=async e=>{let f=e.target.files[0];e.target.value='';if(!f)return;try{if(f.size>15000000)throw Error();let d=JSON.parse(await f.text());if(d?.format==='CPUlife5')return Five.importAll(d);if(f.size>500000||!Array.isArray(d.mastered)||!Array.isArray(d.stock)||!Array.isArray(d.knowledge)||!Number.isInteger(d.day)||!Number.isFinite(d.cash))throw Error();incoming=Engine.normalize(d);if(!incoming)throw Error();confirmLoad(incoming)}catch{pop('无法导入','文件格式或版本不兼容。原进度已保留。'+button('settings','返回存档设置'))}}
function confirmLoad(a){if(!a)return pop('无法读取','该存档已不存在。');incoming=a;pop('确认载入',notice('将覆盖当前自动存档。载入第 '+a.day+' 天、'+a.credits+' 学分、资金 '+money(a.cash)+' 的进度？')+button('load','确认载入','','primary')+button('done','取消'))}
document.oninput=e=>{let el=e.target;if(!el.matches('[data-price]'))return;let i=+el.dataset.price;Engine.act(s,'price',{i,value:+el.value});$('price'+i).textContent='售价 ¥'+s.prices[i];$('forecast'+i).textContent=forecast(i);save()};
document.onclick=e=>{let b=e.target.closest('button');if(!b)return;let {cmd,arg,tab:next}=b.dataset,i=+arg;
if(next){if(next==='shelf'&&s.tales.mode===2)stop();tab=next;render(true);return}if(!cmd)return;if(cmd.startsWith('f5'))return Five.doIt(cmd,arg,i);if(Letters42.handle(cmd,i))return;if(Play42.handle(cmd,i))return;if(Diary40.handle(cmd,i)||Desk40.handle(cmd,arg==null||arg===''?-1:i)||Muse.handle(cmd)||Live.handle(cmd,arg)||FocusRoom.handle(cmd,i)||Shelf.handle(cmd,arg,i)||School.handle(cmd,i)||Songs.handle(cmd,i)||Street.handle(cmd,i)||Almanac.handle(cmd,i)||Youth.handle(cmd,i)||Store.handle(cmd,i)||World.handle(cmd,arg,i)||Phone.handle(cmd,arg,i)||Track.handle(cmd,i)||Park.handle(cmd,i)||Moments.handle(cmd,i)||Post.handle(cmd,i)||Story.handler(cmd,i))return;
switch(cmd){
case 'selectGoods':if(Life.supply(s,i)){productIndex=i;render()}return;case 'look':return openLooks(true);
case 'cast':return Cast.album(i);case 'duel':return duelLobby();
case 'dnew':return newDuel(parseMatch('CPU-'+(100000+Math.floor(Math.random()*900000))));
case 'djoin':return joinRound();
case 'dswitch':match=parseMatch(arg);rememberMatch();return dayPlan();
case 'dcontinue':return dayPlan();
case 'dtrade':return tradeTea();
case 'dboard':return board();
case 'dshare':return shareRound();
case 'dcopy':return copyRound();
case 'again':modal.close();return execute('exam',i);
case 'album':return album();case 'viewseason':return album(Number(arg));
case 'go':return travel(arg);
case 'course':course=i;return render();
case 'attend':course=i;return travel('class');
case 'notes':return notes(i);
case 'goals':return goals();
case 'done':return modal.close();
case 'rules':return scoring();
case 'chapter':return chapter(i);
case 'answer':return judge(i);
case 'case':{if(s.challengeDay===s.day)return toast('今天已挑战，明天再来吧。');let n=10+s.day%7*5;return pop('商业挑战 · 盈亏平衡','<p>摊位费 ¥'+n*12+'，每件商品售价 ¥32、进价 ¥20。至少卖出几件才能收回摊位费？</p>'+[0,1,2].map(j=>{let a=n+(j-(s.day%3))*4;return button('solve',a+' 件',a)}).join(''))}
case 'solve':{if(s.challengeDay===s.day)return;s.challengeDay=s.day;let n=10+s.day%7*5,ok=n===i;if(ok)s.cash+=60;Engine.log(s,ok?'商业挑战成功，收入 ¥60。':'完成商业挑战，明天再来。');render();return pop(ok?'挑战成功 · 奖励 ¥60':'再接再厉',notice('每件贡献 ¥12，摊位费 ÷ 12 = '+n+' 件。')+button('done','完成'))}
case 'photoTime':return Frames.set(i);case 'settings':return settings();
case 'backup':{let ok=save(backup);return pop(ok?'已手动保存':'无法写入本机',ok?'已保存第 '+s.day+' 天的独立进度。':'请导出文件备份。')}
case 'restore':return confirmLoad(loadSlot(backup));
case 'reset':return pop('重新开始','将覆盖当前自动存档，手动存档仍会保留。'+button('new','确认重新开始','','danger')+button('done','取消'));
case 'new':{match=null;rememberMatch();return replaceState(Engine.fresh())}
case 'export':{let a=document.createElement('a');a.download='药大人生-第'+s.day+'天.json';a.href=URL.createObjectURL(new Blob([JSON.stringify(s)],{type:'application/json'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500);return}
case 'import':return $('importFile').click();
case 'load':if(incoming){if(!hasLook(incoming)){incoming.skin=s.skin;incoming.style={...s.style};if(!incoming.life.visits&&incoming.style.fit===4)incoming.style.fit=3;incoming.nickname=s.nickname}replaceState(incoming)}return;
default:execute(cmd,i)}};
const Five=(()=>{
 const B=button,H=escapeText,V=()=>s.v50, img=(i)=>Art.actors[4+i], isNat=(n,k)=>Number.isInteger(n)&&n>=0&&n<=k;
 const places=['教学区','湖畔',...PLACES.map(p=>p.name)];
 const card=(head,sub,cmd,arg='')=>B(cmd,'<span><b>'+head+'</b><small>'+sub+'</small></span><i>›</i>',arg,'row50');
 const info=(title,text)=>'<div class="info50"><b>'+title+'</b><p>'+text+'</p></div>';
 const pairs=(a,b)=>'<div class="pairs">'+a+b+'</div>';
 const notes=[
 [2,'开学的第一张照片','新生报到','校门前的银杏还没黄。想不想站在树下，四年后再拍一张？','替她举相机','把橘子抱到镜头前','乔乔给相纸留了白边，写上了今天的日期。','橘子抢了正中间的位置，镜头里只剩半截耳朵。'],
 [1,'等你来挑社团','百团招新','广场上有一架望远镜，还有人在教做草木书签。先去哪个摊位？','排队看月亮','压一枚叶子','月亮坑坑洼洼的，阿程偏说它像食堂的发糕。','书签留在了专业课的第一页，隔着纸也闻得到清香。'],
 [0,'最后一份小馄饨','晚自习前','我在食堂排到最后一碗了。想一起吃，还是拿去给没下课的同学？','多要一把勺子','送到教学楼','两人把汤分完才发现，连葱花也分得很均匀。','等在教室外的人笑了，递给你一包饼干。'],
 [1,'接力还缺一个人','校运会','跑道旁全是加油声。接最后一棒，还是帮忙记成绩？','站到起跑线','守在终点','最后十米听不清别人的喊声，只认得阿程的嗓门。','秒表跳停，四个人都跑出了这学期最好的成绩。'],
 [2,'风把灯谜吹乱了','湖畔灯会','桥边的灯笼被风吹得歪歪扭扭。一起去看看？','帮忙系灯笼','猜最后一条灯谜','灯影从桥这头亮到那头。','谜底是“明天”。你们把这两个字写进明信片。'],
 [0,'图书馆靠窗的位置','期末复习周','我旁边还空着一个位置。要不要把最难的一道题留给今天？','轮流讲一道题','交换复习提纲','小满把算错的那一行圈了出来，两人终于对上了答案。','提纲背面还有一句手写的“考试顺利”。'],
 [2,'借你的画笔用一下','社团义卖','义卖摊旁边有块空白的黑板。画什么能让路过的同学停下来？','画一只橘猫','画校园地图','第一位顾客买走了橘猫同款的帆布袋。','有同学沿着地图上的小路找到了摊位。'],
 [1,'晚霞就剩十分钟','湖畔散步','今天的云像一大块烤红薯。往桥上走，还是在树下等？','去桥上追晚霞','在树下听歌','霞光在湖心分成了两半，另一半被你装进相机。','一首歌刚好够天色暗下来。']
 ];
 let lastS=null,loc='',meta=null;
 function track(){
  if(!s||!hasLook(s))return;
  let a=V(),i=['campus','park',...PLACES.map(p=>p.id)].indexOf(s.scene);
  if(lastS!==s){lastS=s;loc=s.scene;if(!a.visits.some(Boolean)&&i>=0)a.visits[i]=1}
  if(loc!==s.scene){if(i>=0)a.visits[i]++;loc=s.scene}
  if(!a.friend){let f=s.life.met.findIndex(t=>t===s.day);if(f>=0&&!a.partial)a.friend=[s.day,f]}
  let egg=s.scene==='park'&&s.hour>=18?1:s.scene==='library'&&s.hour===8?2:s.scene==='dorm'&&s.hour>=20&&s.room>0?4:s.scene==='campus'&&s.life.catDay===s.day?8:0;
  if(egg&&!(a.bonus&egg)){a.bonus|=egg;Engine.log(s,'发现纪念贴纸 · '+eggNames[Math.log2(egg)]+'。在日记中查看。')}
 }
 const eggNames=['月下湖心','晨读第一排','留一盏灯','猫咪同桌'];
 function reset(){lastS=null;meta=null;clearTimeout(filmTimer);cut()}
 const item=()=>((s.day-1)%8),newMail=()=>V().seen!==s.day&&V().played!==s.day;
 function postLink(full=false){
  let [j,title,season]=notes[item()];
  if(!full&&!newMail())return '';
  return B('f5Mail',Cast.face(j)+'<span><small>'+Life.peers[j]+'　·　'+season+'</small><b>'+title+'</b></span><i>'+(V().played===s.day?'已收藏':newMail()?'新信':'查看')+'</i>','','row50 mail50')
 }
 function mail(){
  const a=V(),n=notes[item()],j=n[0],done=a.played===s.day;
  a.seen=s.day;save();$('cellphone').classList.toggle('unread',Youth.next()>=0);
  let m=a.mom[a.mom.length-1];
  pop(n[2],Diary40.note(j,0,n[3])+(done&&m?info(n[4+m[2]],n[6+m[2]]):'<small>赴约用 1 个游戏小时，同行者好感 +1，心情 +6。明天会有新信。</small>'+B('f5Pick',n[4],0,'primary')+B('f5Pick',n[5],1)+B('done','今天先忙自己的'))+
  sub('留在手账里的约定　'+[...Array(8)].filter((_,i)=>a.album>>i&1).length+' / 8')+a.mom.slice(-4).reverse().map(([d,k,p])=>info('第 '+d+' 天 · '+notes[k][1],notes[k][6+p])).join('')+B('f5Album','翻开纪念册'))
 }
 function pick(i){
  let a=V();if(!isNat(i,1)||a.played===s.day)return;
  if(s.hour>=22)return toast('时间太晚了，明天再约吧。');
  let n=notes[item()],f=n[0];a.mom.push([s.day,item(),i]);if(a.mom.length>28)a.mom.shift();a.played=s.day;a.album|=1<<item();
  s.hour++;s.life.bond[f]=Math.min(10,s.life.bond[f]+1);NX.stats(s,6,0,-2);
  if(!a.friend&&!a.partial)a.friend=[s.day,f];
  Engine.log(s,n[2]+' · '+n[6+i]);render();tone();mail()
 }
 function commentCard(){
  let d=V().trades[0];if(!d)return '';
  let r=report(d);
  return info('顾客留言　'+r[0]+' / 5',r[1])
 }
 function report([day,rows,fee]){
  let miss=0,high=0,n=0,profit=-fee,top=-1,amt=0,hot=-1,over=-1;
  rows.forEach(([stock,w,count,price],i)=>{
   if(!stock)return;
   let diff=price-Street.quote({day},i)[2],lack=w-count;
   n+=count;profit+=(price-GOODS[i].cost)*count;
   if(diff>high){high=diff;over=i}
   if(lack>miss){miss=lack;hot=i}
   if(count>amt){amt=count;top=i}
  });
  let msg=miss?'“想买的'+GOODS[hot].name+'卖完了，明天还会补货吗？”':high>2?'“'+GOODS[over].name+'在隔壁好像更便宜一些。”':n?'“买到了'+GOODS[top].name+'，下课顺路过来很方便。”':'“今天没有找到合适的东西。”';
  return [Math.max(1,5-(miss?1:0)-(high>2?1:0)-(n?0:2)),msg,profit,n,hot,miss,over,high]
 }
 function shopBtn(){let t=V().trades;return t.length?card('顾客回访 · '+report(t[0])[0]+' 分','查看最近 '+t.length+' 轮口碑与收益','f5Shop'):''}
 function market(){
  let t=V().trades,z=t.map(report),r=z[0];if(!r)return;
  const target=r[4]>=0?r[4]:r[6],suggest=r[4]>=0?GOODS[target].name+' 上一轮有 '+r[5]+' 件需求没满足，补货前先看今天的客流。':r[6]>=0?GOODS[target].name+' 上轮比两家同行的均价高 ¥'+r[7]+'，可以试算降价后能否增加毛利。':'上轮有货商品供应充足。观察滞销品，别把现金全压在库存上。';
  pop('店长手记',info('最近 '+t.length+' 轮　·　平均 '+(sum(z.map(q=>q[0]))/t.length).toFixed(1)+' 分',suggest)+(target>=0?B('street','看同行报价与定价试算',target,'primary'):'')+'<small>根据库存、定价和成交模拟评价。贡献为销售毛利扣除本轮委托费，完整费用见七日账本。</small>'+z.map((q,i)=>info('第 '+t[i][0]+' 天　'+q[0]+' 分　·　'+q[3]+' 件　·　'+money(q[2]),q[1])).join('')+B('tradeBook','打开七日账本'))
 }
 function lighting(c,h,t){
  c.save();const night=h>=18,late=h>=16&&!night;
  let g=c.createLinearGradient(60,0,710,485);g.addColorStop(0,night?'#1c275792':late?'#ffac4b31':'#ffdfa21c');g.addColorStop(.56,night?'#443d7340':late?'#ffda8638':'#fff9c215');g.addColorStop(1,night?'#211944a1':late?'#713a6635':'#fff4cd00');c.fillStyle=g;c.fillRect(0,0,768,512);
  if(night){
   c.save();c.beginPath();c.moveTo(309,202);c.lineTo(309,98);c.bezierCurveTo(309,1,456,1,456,98);c.lineTo(456,202);c.clip();c.fillStyle='#1426509c';c.fillRect(297,0,177,211);
   for(let k=0;k<18;k++){c.fillStyle='#ffffd7c9';c.fillRect(315+k*71%138,53+k*47%128,k%2+1,2)}c.restore()
  }
  c.globalCompositeOperation='screen';
  let x=night?166:377,y=night?311:123,r=night?222:315;
  g=c.createRadialGradient(x,y,2,x,y,r);g.addColorStop(0,night?'#ffb64d92':late?'#ffa5487c':'#fff2bd53');g.addColorStop(1,'#ffa03500');c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);
  if(!Motion.slow.matches)for(let i=0;i<14;i++){c.fillStyle='#fff6bfad';c.beginPath();c.arc(x-100+(47*i)%245+10*Math.sin(i+t/1561),y+140-(i*73+t/65)%230,1+i%2*.6,0,7);c.fill()}
  c.restore()
 }
 function flora(c,a,t,lake,view){
  if(view.lean||Motion.slow.matches||a.weather===1)return;
  let season=seasonOf(a);c.save();c.fillStyle=['#fff4f1cb','#fffda1b8','#ffb648dc','#ffffffdf'][season];
  for(let i=0;i<10;i++){
   let u=i+t*.001,x=20+(i*149)%697+Math.sin(u*.7)*26,y=season===1?229+40*Math.sin(u*.6):(i*79+t*(season===2?.034:.021))%524;
   if(x<view.minX-9||x>view.maxX+9)continue;
   c.beginPath();c.ellipse(x,y,season===2?5:2.7,1.1+1.1*Math.abs(Math.sin(u)),u,0,7);c.fill()
  }c.restore()
 }

 let sceneIndex=0,filmTimer=0,autoplay=false,sceneNonce=0;
 const albumLink=()=>B('f5Album','<span><small>CPUlife　·　拾光放映室</small><b>'+(s.life.year===4?'我的四年毕业纪念册':'青春纪念册')+'</b></span><i>▶</i>','','row50 book50');
 function person(c,im,x,y,h){
  if(!im?.naturalHeight)return;
  let w=h*im.naturalWidth/im.naturalHeight;
  c.fillStyle='#462f2442';c.beginPath();c.ellipse(x,y,w*.41,h*.045,0,0,7);c.fill();c.drawImage(im,x-w*.5,y-h,w,h)
 }
 function coverImage(c,im,w,h,fy=.52){
  if(!im.naturalWidth)return;
  let k=Math.max(w/im.naturalWidth,h/im.naturalHeight);
  c.drawImage(im,(w-k*im.naturalWidth)/2,(h-k*im.naturalHeight)*fy,k*im.naturalWidth,k*im.naturalHeight)
 }
 function facePhoto(i){
   let skin=[2,3,0][i],style={...Face40.read({}),fit:[4,3,0][i],spec:[0,1,0][i],tone:0,dye:[1,2,0][i],smile:2};
   let a=i===3?s:{skin,style};const im=Wardrobe.draw(a);if(im.hd){im.hd.naturalWidth=im.hd.width;im.hd.naturalHeight=im.hd.height}return im.hd||im
 }
 const reelPics=new Map();
 function still(code){
   if(!reelPics.has(code)){
    let im=new Image();im.src=code===-1?ASSETS.gate:code<0?ASSETS.chapters[-2-code]:Frames.photo(code);reelPics.set(code,im)
   }
   return reelPics.get(code)
 }
 function scenes(){
  let a=V(),l=s.life,grad=l.year===4,name=s.nickname||'药大同学',friends=Life.peers,best=l.bond.indexOf(Math.max(...l.bond)),frequent=a.visits.indexOf(Math.max(...a.visits)),courseBest=s.units.indexOf(Math.max(...s.units)),[td,tc,ts]=a.test||[],[fd,ff]=a.friend||[];
  const at=val=>'第 '+val+' 天',m=a.mom[a.mom.length-1],f=fd?ff:best;
  let stats=[s.credits+' 学分',s.days40.total+' 分钟自习',l.visits+' 次社团活动'];
  return [
   ['春　·　相遇',name+'的药大时光',grad?'从第一声上课铃到最后一次点名。':'今天是来到药大的第 '+s.day+' 天。',stats.join('　/　'),still(-1),0],
   ['夏　·　同行',fd?'那天认识了'+friends[f]:l.bond[f]?'和'+friends[f]+'一起':'留给朋友的位置',fd?at(fd)+'，我们在药大有了第一个共同的故事。':l.bond[f]?'不知从哪一天起，路上多了一个熟悉的身影。':'下一封信，也许就来自未来的好朋友。',m?notes[m[1]][6+m[2]]:'和同学聊聊天，邀请会留在这里。',still(-3),1,f],
   ['秋　·　书页',td?'第一张成绩单':'窗边的自习座位',td?at(td)+'，'+COURSES[tc]+'考了 '+ts+' 分。':s.units[courseBest]?COURSES[courseBest]+'读到了第 '+s.units[courseBest]+' 节。':'图书馆里，安静的时间也算数。','累计自习 '+s.days40.total+' 分钟，修得 '+s.credits+' 个学分。',still(3),5],
   ['实践　·　小店',s.open?'第一张进货单':'路过街角药店',a.start?at(a.start)+'，我拿出 600 元开了一家模拟药店。':s.open?'这家小店，还记得你做过的每一次选择。':'店铺的钥匙还在创业中心等你。',s.open?'共卖出 '+s.salesCount+' 件商品，累计经营利润 '+money(s.profit)+'。':'也可以只做一名快乐的顾客。',still(-4),5],
   ['冬　·　归处','回到我的宿舍',s.room?'精心挑选的 '+s.room+' 件装饰，摆成了喜欢的模样。':'窗前的光落在了刚翻开的书上。','夜深了。明早，还要去赶第一节课。',Art.rooms[0],3],
   ['足迹　·　途经',places[frequent]||'校园散步',a.visits[frequent]>1?'这里来过 '+a.visits[frequent]+' 次，是我最常去的地方之一。':'从这里出发，再走一遍校园里的小路。',(a.partial?'更新后记录 · ':'')+'走过 '+a.visits.filter(Boolean).length+' 处，集齐 '+eggNames.filter((x,k)=>a.bonus>>k&1).length+' 张隐藏贴纸。',still(42),5],
   ['冬　·　寄语','写给以后的我',l.topic>=0?'我的论文方向是「'+Life.topics[l.topic]+'」。':'有些问题，到毕业时才知道答案。',l.club>=0?Life.clubs[l.club]+'的故事，留在了校园里。':'还会有很多个今天，等着我慢慢填满。',still(19),5],
   [grad?'毕业　·　合照':'此刻　·　合照',grad?Life.exits[l.career]:'下一站，'+Life.years[l.year],(grad?'毕业于游戏第 '+(l.stamps[3]||s.day)+' 天':'游戏第 '+s.day+' 天')+'　·　'+name+'和小满、阿程、乔乔','我会记得，四季更迭时我们一起走过的路。',still(grad?-5:-1),4]
  ]
 }
 function printScene(j){
  const [tag,title,main,para,bg,mode,f]=scenes()[j],cv=document.createElement('canvas');
  cv.width=1080;cv.height=1280;const c=cv.getContext('2d');c.fillStyle='#faf6ea';c.fillRect(0,0,1080,1280);
  c.save();c.translate(30,30);c.beginPath();c.rect(0,0,1020,817);c.clip();
  let hero=facePhoto(3);
  if(mode===3){
   c.save();c.translate(-103,0);c.scale(817/512,817/512);c.drawImage(bg,0,0,768,512);Room.paint(s.plus,c,402,false,20);person(c,hero,405,402,144);Room.paint(s.plus,c,402,true,20);lighting(c,20,800);c.restore()
  }else{
   coverImage(c,bg,1020,817,mode===2?.6:.48);
   let shade=c.createLinearGradient(0,0,0,817);shade.addColorStop(0,'#173e3938');shade.addColorStop(.35,'#fff1cd00');shade.addColorStop(1,'#51342045');c.fillStyle=shade;c.fillRect(0,0,1020,817);
   if(mode===4){
    let haze=c.createLinearGradient(0,510,0,817);haze.addColorStop(0,'#41284d00');haze.addColorStop(1,'#271b3d85');c.fillStyle=haze;c.fillRect(0,510,1020,307);
    person(c,facePhoto(1),155,749,377);person(c,facePhoto(0),364,739,313);person(c,facePhoto(2),861,747,355);person(c,hero,603,776,389);person(c,img(3),295,801,101)
   }else if(mode===1){
    person(c,facePhoto(f),658,740,304);person(c,hero,372,760,336)
   }else if(mode===0){person(c,hero,515,740,350);person(c,img(3),683,773,108)}
  }
  c.restore();
  function write(t,x,y,size,color,w=936,weight='500'){c.fillStyle=color;c.font=weight+' '+size+'px "Noto Sans CJK SC","Microsoft YaHei",sans-serif';c.fillText(t,x,y,w)}
  c.fillStyle='#124b42';c.fillRect(30,60,304,65);write(tag,54,105,32,'#ffffee',261,'bold');
  write(title,65,946,64,'#164940',946,'bold');write(main,67,1025,37,'#294841');write(para,67,1090,35,'#50655d');
  c.fillStyle='#c6cdbd';c.fillRect(66,1151,948,2);
  write('CPUlife   /   药大人生     ·     '+(s.nickname||'同学'),68,1222,29,'#64786d',730);
  write('0'+(j+1)+'   /   08',877,1222,28,'#a66834',143,'bold');
  return cv.toDataURL('image/jpeg',.94)
 }
 async function slide(j){
  clearTimeout(filmTimer);const job=++sceneNonce;
  const el=$('still50');if(!el||!modal.open)return;
  sceneIndex=(j+8)%8;const row=scenes()[sceneIndex],pictures=[row[4],Wardrobe.draw(s),...Art.actors.slice(4,8)];
  await Promise.all(pictures.filter(Boolean).map(im=>im.naturalWidth?Promise.resolve():im.decode?im.decode().catch(()=>{}):Promise.resolve()));
  if(el!==$('still50')||job!==sceneNonce||!modal.open)return;
  try{
   const url=printScene(sceneIndex);el.src=url;el.alt=row.slice(0,4).join('　');
   $('keep50').href=url;$('keep50').download='药大人生-纪念册-0'+(sceneIndex+1)+'.jpg';
   $('idx50').textContent=(sceneIndex+1)+' / 8';
   if(!Motion.slow.matches&&el.animate)el.animate([{opacity:.55},{opacity:1}],{duration:350});
   if(sceneIndex===7)autoplay=false;
   $('play50').textContent=autoplay?'暂停':'播放';
   if(autoplay)filmTimer=setTimeout(()=>{if(document.hidden){autoplay=false;if($('play50'))$('play50').textContent='播放'}else slide(sceneIndex+1)},4400)
  }catch{toast('画面还在载入，请稍后再试')}
 }
 function album(run=false){
  clearTimeout(filmTimer);autoplay=run;
  let l=s.life;
  pop(l.year===4?'四年毕业纪念册':'我的青春纪念册',
    '<div class="movie50"><img id="still50" alt="正在冲印"><div class="strip50">'+B('f5Back','‹')+'<span id="idx50"></span><button data-cmd="f5Play" id="play50">播放</button>'+B('f5Fwd','›')+'</div></div>'+
    '<div class="pairs"><a class="photoSave" id="keep50">保存这一页</a>'+B('f5Music',Songs.state[3]?'原声设置':'开启原声')+'</div><small>每页停留约 4 秒，图片含游戏昵称。手机也可长按图片保存。</small>'+
    (l.year===4?B('seniorPic','查看毕业合影'):'')+sub('校园里的隐藏贴纸')+'<div class="eggs50">'+eggNames.map((n,k)=>'<span class="'+(V().bonus>>k&1?'got':'')+'">'+(V().bonus>>k&1?'✦ '+n:['夜访湖畔','晨读时分','布置后的夜晚','遇见橘子'][k])+'</span>').join('')+'</div>'+(V().partial?'<small>旧档没有记录的首次经历会用现有进度代替。足迹从本版开始计算。</small>':'')
  );slide(0)
 }
 function intro(){return info('5.0 · 青春纪念版','日记里能回放你的大学时光。资料里点题干旁的 ☆ 做题签。登录后进度自动存云端，题签和卷面批注留在当前浏览器。')+albumLink()}

 const PIN='cpulife.5.review';
 let pins=new Map(),mode50=0,offset50=0,month=0;
 function checkPins(a){
  if(!Array.isArray(a)||a.length>4000)throw Error();
  let out=new Map();
  for(const v of a){
   if(!Array.isArray(v)||typeof v[0]!=='string'||!/^q[1-9][0-9]{0,3}-[0-9]{1,2}-[0-9]{1,5}$/.test(v[0])||!isNat(v[1],3)||!v[1])throw Error();
   let [id,n]=v[0].split('-');if(Shelf.scanById(id)?.pages?.[+n])out.set(v[0],v[1]);
  }return out
 }
 try{pins=checkPins(JSON.parse(HostStore.getItem(PIN)||'[]'))}catch{}
 const kinds=['','收藏','疑难','已掌握'],levels=['☆','★','?','✓'];
 function pin(k,val){
  if(val&&pins.size>=4000&&!pins.has(k))return toast('题签已满，请清理已掌握的题目');
  if(val)pins.set(k,val);else pins.delete(k);
  try{HostStore.setItem(PIN,JSON.stringify([...pins]))}catch{toast('浏览器不让保存题签，关掉页面会丢失。')}
 }
 function pinRows(rows,key,r,box){
  if(r.id==='q0')return;
  for(let row of rows){
   if(!row.matches('.rxQ')||!row.textContent.trim())continue;
   const id=key+'-'+row.dataset.line;
   let el=document.createElement('button');el.type='button';el.className='pin50';
   function refresh(){
    let val=pins.get(id)||0;el.dataset.v=val;el.dataset.icon=levels[val];
    el.title=(val?kinds[val]+' · ':'')+'点此'+(val===3?'取消标记':'标为'+kinds[val+1]);el.setAttribute('aria-label',el.title)
   }
   el.onclick=e=>{e.preventDefault();e.stopPropagation();let m=((pins.get(id)||0)+1)%4;pin(id,m);refresh();toast(m?'已标为'+kinds[m]+'　·　再点切换状态':'已移除题签')};
   row.classList.add('hasPin50');row.prepend(el);refresh()
  }
 }
 function studyLinks(){return '<div class="pairs nav50">'+B('f5Pins','☆ 题签夹'+(pins.size?' · '+pins.size:''),0)+B('f5Cal','学习日历',0)+'</div>'}
 function quizPins(i=0){
  mode50=i;let list=[...pins].reverse().filter(([k,m])=>!i||m===i);
  if(offset50>=list.length)offset50=0;
  const here=list[offset50],q=here&&Shelf.card50(here[0]);
  const tabs='<div class="pills50">'+['全部',...kinds.slice(1)].map((v,k)=>B('f5Pins',v,k,k===mode50?'primary':'')).join('')+'</div>';
  let body='<p>翻开试卷文字版，点题干右侧的星号。再点可依次改为疑难、已掌握或移除。题签保存在当前浏览器。</p>'+B('shelf','回资料架选卷');
  if(here){
   let [id,n]=here[0].split('-'),r=Shelf.scanById(id);
   body='<small>'+H(r.c)+' · '+H(r.t)+' · 第 '+(+n+1)+' 页</small><div class="paper50 rxPrint">'+(q||'选中「回到原题」查看题面。')+'</div>'+
    '<div class="pills50">'+kinds.slice(1).map((v,k)=>B('f5Mark',v,k+1,k+1===here[1]?'primary':'')).join('')+B('f5Mark','移除',0)+'</div>'+
   '<input type="hidden" id="chosen50" value="'+here[0]+'">'+pairs(B('f5Prev','上一题'),B('f5Next','下一题'))+B('f5Return','回到原题 · 查看上下文与批注')+
   '<small>带图表、材料或多小题的题目请回原页阅读。只显示原资料已有的批注。</small>'
  }
  pop('题签夹'+(list.length?'　'+(offset50+1)+' / '+list.length:''),tabs+body)
 }
 const pad=n=>('0'+n).slice(-2);
 function stamp(dt=new Date()){return dt.getFullYear()+'-'+pad(dt.getMonth()+1)+'-'+pad(dt.getDate())}
 function credit(dt,m){
  let a=V().days;a[dt]=(a[dt]||0)+m;
  let keys=Object.keys(a).sort();if(keys.length>730)delete a[keys[0]]
 }
 function calendar(delta=0){
  let now=new Date(),today=stamp(now),d=V().days;
  if(delta===0)month=0;else month=NX.clamp(month+delta,-24,12);
  let at=new Date(now.getFullYear(),now.getMonth()+month,1),days=new Date(at.getFullYear(),at.getMonth()+1,0).getDate();
  const exams=Object.entries(s.days40.plan).sort((a,b)=>a[1].localeCompare(b[1])),tot=n=>{let v=new Date(now);v.setDate(v.getDate()-n);return d[stamp(v)]||0};
  let week=0,old=0,num=0;
  for(let i=0;i<7;i++){week+=tot(i);old+=tot(i+7);if(tot(i))num++}
  let markup=Array.from('一二三四五六日',x=>'<em>'+x+'</em>').join('')+'<i></i>'.repeat((at.getDay()+6)%7),count=0;
  for(let i=1;i<=days;i++){
   at.setDate(i);let dt=stamp(at),m=d[dt]||0,ex=exams.some(([,v])=>v===dt);count+=m;
   markup+='<button class="'+(dt===today?'today50 ':'')+(m?'had50 ':'')+(ex?'due50':'')+'" data-cmd="f5Day" data-arg="'+dt+'">'+i+'<small>'+(m?m:ex?'考试':'')+'</small></button>'
  }
  let upcoming=exams.filter(([,v])=>v>=today);
  pop('学习日历',info('近 7 天 · '+week+' 分钟','学习 '+num+' 天，'+(old===week?'与前 7 天持平。':'比前 7 天'+(week>old?'多 ':'少 ')+Math.abs(week-old)+' 分钟。'))+
  '<div class="strip50">'+B('f5Cal','‹',-1)+'<b>'+at.getFullYear()+' 年 '+(at.getMonth()+1)+' 月</b>'+B('f5Cal','›',1)+'</div><div class="grid50">'+markup+'</div>'+
  '<div id="day50">本月累计 '+count+' 分钟 · 点日期查看详情</div><small>以领取自习奖励的现实日期计入。旧档按已有记录补记，金点为考试日。</small>'+
  sub('接下来的考试')+(upcoming.map(([c,v])=>card(COURSES[c],v+'　·　'+(v===today?'今天考试':'还有 '+Math.round((Date.parse(v)-Date.parse(today))/86400000)+' 天')+'　查看计划','deskOpen',c)).join('')||'<p>在自习室选择课程，填写真实考试日期。</p>')+B('deskOpen','前往窗边自习室',99,'primary'))
 }
 function dayInfo(dt){
  let t=s.days40.history.filter(x=>x[0]===dt).map(x=>COURSES[x[1]]+' '+x[2]+' 分钟'),e=Object.entries(s.days40.plan).filter(x=>x[1]===dt).map(x=>COURSES[x[0]]+'考试');
  $('day50').textContent=dt+'　'+(V().days[dt]||0)+' 分钟　'+[...t,...e].join(' · ')
 }
 function packLinks(){return ''}
 function package50(){
  return {format:'CPUlife5',game:s,pages:Shelf.notes.entries().map(({k,d})=>[k,d]),pins:[...pins]}
 }
 function pack(){
  let data=package50(),a=document.createElement('a'),file=new Blob([JSON.stringify(data)],{type:'application/json'});
  if(file.size>15000000)return toast('批注较多，请在「我的批注」单独导出');
  a.download='CPUlife-'+stamp()+'-第'+s.day+'天.json';a.href=URL.createObjectURL(file);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  pop('整包备份',info('已生成备份文件','当前进度、学习记录、'+data.pages.length+' 页批注与 '+pins.size+' 个题签。请确认文件已下载。')+'<small>手动存档槽、个人导入的本机文件和联机连接不包含在内。恢复时将保留本机已有的同页批注。</small>'+B('settings','回到设置'))
 }
 function importAll(data){
  const g=data.game;if(!g||!Array.isArray(g.mastered)||!Array.isArray(g.stock)||!Array.isArray(g.knowledge)||!Number.isInteger(g.day)||!Number.isFinite(g.cash))throw Error();
  const incoming=Engine.normalize(g);if(!incoming||!hasLook(incoming))throw Error();
  let list=Shelf.notes.inspect50(data.pages),signs=checkPins(data.pins),next=new Map([...signs,...pins]);if(next.size>4000)throw Error();
  meta={incoming,list,next};
  pop('恢复整包备份',info('第 '+incoming.day+' 天　·　'+H(incoming.nickname||'同学'),'将替换当前游戏进度，补入 '+list.size+' 页批注、'+(next.size-pins.size)+' 个题签。本机同页批注及同题标记优先，手动存档槽保持原样。')+B('f5Load','确认恢复','','primary')+B('settings','取消'))
 }
 function loadAll(){
  if(!meta)return;let {incoming,list,next}=meta,pad=Shelf.notes,rollback=[];
  const write=(k,v)=>{rollback.push([k,HostStore.getItem(k)]);HostStore.setItem(k,JSON.stringify(v))};
  try{
   for(let [k,d] of list)write(pad.root+k,d);
   write(PIN,[...next]);write(key,incoming)
  }catch{
   for(let [k,v] of rollback.reverse())try{if(v==null)HostStore.removeItem(k);else HostStore.setItem(k,v)}catch{}
   return toast('浏览器无法写入，已取消恢复。请检查本机空间。')
  }
  pins=next;for(let [k,d] of list)pad.tmp.set(k,d);
  replaceState(incoming);toast('已恢复进度，题签与批注已合并。')
 }

 let readyPeer=false,inv=null,pairID='',visitor=null,messages=[],lastNote=0,lastRoom=0,lastHi=0,pairTimer;
 function cut(){
  readyPeer=false;pairID='';inv=visitor=null;messages=[];lastNote=lastRoom=0;clearTimeout(pairTimer);
  if(modal.open&&$('visitor50'))setTimeout(()=>{if(!Live.online()&&$('visitor50'))Live.handle('lnPanel')},0)
 }
 function stopPair(f){
  if(f&&pairID===f.uid){Live.send50('part',pairID);pairID=''}
 }
 function together(){return !!pairID&&pairID===s.days40.focus?.uid&&Live.online()}
 function rerender(){if(modal.open&&$('lnRoot'))Live.handle('lnPanel')}
 function reconnect(){if(Live.online()){Live.send50('hello');if(together())Live.send50('back',pairID)}}
 const timeID=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
 function openInvite(q){
  clearTimeout(pairTimer);inv=q;
  if(q)pairTimer=setTimeout(()=>{if(inv===q){inv=null;rerender();toast('自习邀请已过期。')}},60000)
 }
 function request(){
  const min=+$('peerMin50')?.value,c=+$('peerC50')?.value;
  if(inv||!readyPeer||s.days40.focus)return;
  if(!SeasonData.duration(min)||!isNat(c,14))return toast('请填入 1 至 180 的整数分钟数。');
  const id=timeID();
  if(!Live.send50('ask',id,min,c))return toast('连接不稳定，请稍后试试');
  openInvite({id,min,c,out:true});rerender()
 }
 function startPair(q){
  if(!q||s.days40.focus||s.activeQuiz!==null)return;
  const ms=q.min*60000;pairID=q.id;
  s.days40.focus={uid:q.id,min:q.min,c:q.c,buddy:-1,left:ms,end:Date.now()+ms,goal:'双人自习 · '+COURSES[q.c]};
  s.days40.lastCourse=q.c;openInvite(null);render();
  if($('lnRoot')&&modal.open)Desk40.handle('immerse410',0);else toast('双人自习已开始，点计时条查看。')
 }
 function accept(){
  if(!inv||inv.out||s.days40.focus||inv.pending)return;
  if(!Live.send50('ok',inv.id))return toast('连接中断，请重新邀请');
  inv.pending=true;rerender()
 }
 function hear(args){
  const [type,id,n,c]=args;if(!Live.online())return;
  if(type==='hello'||type==='hi'){
   readyPeer=true;if(type==='hello'&&Date.now()-lastHi>300){lastHi=Date.now();Live.send50('hi')}
   if(!$('peerMin50'))rerender();return
  }
  if(!readyPeer)return;
  if(type==='room'&&isNat(n,5)&&typeof id==='string'&&id.length<120&&(!id?!n:/^~L[0-9a-z.]+$/.test(id))){
   let p=Room.parse(id.slice(2),n);if(!p||Date.now()-lastRoom<900)return;
   lastRoom=Date.now();visitor=p;rerender();toast('收到好友的宿舍布置，去双人校园串门吧。');return
  }
  if(type==='note'&&typeof id==='string'&&id.length<=80&&Date.now()-lastNote>850){
   lastNote=Date.now();let msg=cleanText(id);if(!msg)return;
   addMsg('同学',msg);toast('同学留言 · '+msg);return
  }
  if(typeof id!=='string'||!/^[a-z0-9]{6,40}$/.test(id))return;
  if(type==='part'&&id===pairID){pairID='';toast('对方已结束同步，你的计时继续。');rerender();return}
  if(type==='back'){if(id!==pairID)Live.send50('part',id);return}
  if(type==='ask'&&SeasonData.duration(n)&&isNat(c,14)){
   if(inv||s.days40.focus||s.activeQuiz!==null){Live.send50('no',id);return}
   openInvite({id,min:n,c,out:false});toast('同学邀你自习 '+n+' 分钟，去双人校园回应。');rerender();return
  }
  if(!inv||id!==inv.id)return;
  if(type==='no'){openInvite(null);rerender();toast('对方当前不方便，邀请已结束。');return}
  if(s.days40.focus||s.activeQuiz!==null){Live.send50('no',id);openInvite(null);rerender();return}
  if(type==='ok'&&inv.out&&Live.send50('start',id))startPair(inv);
  else if(type==='start'&&!inv.out&&inv.pending)startPair(inv)
 }
 function peerPanel(){
  if(!readyPeer)return '<small>同步自习和分享宿舍需双方使用 5.0 版。</small>';
  let f=s.days40.focus,main=f?B('deskOpen',together()?'回到双人自习':'查看当前自习',99):inv?info((inv.out?'已发出邀请':'同学想和你一起学习'),'一起学'+COURSES[inv.c]+' · '+inv.min+' 分钟，邀请 1 分钟内有效。')+(!inv.out&&!inv.pending?B('f5Ok','接受并开始','','primary'):'')+B('f5No','取消邀请'):
  '<div class="join50"><select id="peerC50" aria-label="自习课程">'+COURSES.map((n,i)=>'<option value="'+i+'" '+(course===i?'selected':'')+'>'+n+'</option>').join('')+'</select><input type="number" id="peerMin50" min="1" max="180" value="'+s.days40.choice+'" aria-label="自习分钟"> 分钟</div>'+B('f5Ask','发起双人自习','','primary');
  return sub('两个人的自习室')+main+'<small>确认后同步开始，各自领取奖励。暂停或断线后改为独立计时。</small>'+sub('宿舍串门')+B('f5Send','把我的宿舍布置发给同学')+(visitor?B('f5Visit','去同学宿舍做客','','primary'):'')+thread()
 }
 const cleanText=t=>t.replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,48);
 function thread(){return '<div id="thread50">'+logMsg()+'</div><div class="join50"><input id="text50" maxlength="48" placeholder="给同学留句话" aria-label="留言">'+B('f5Note','发送')+B('f5Like','♡ 赞')+'</div><small>只在双方本次连接内可见，断开即清空。</small>'}
 function logMsg(){return messages.slice(-5).map(m=>'<p>'+H(m)+'</p>').join('')}
 function addMsg(name,msg){messages.push(name+'　'+msg);if(messages.length>8)messages.shift();if($('thread50'))$('thread50').innerHTML=logMsg()}
 function sendNote(like){
  let m=like?'♡ 给你点了个赞！':cleanText($('text50').value);
  if(!m)return toast('请先写一句留言');
  if(Date.now()-lastSent<1000)return toast('稍等一秒再发吧');
  if(Live.send50('note',m)){lastSent=Date.now();addMsg('我',m);if(!like)$('text50').value=''}else toast('连接已断开')
 }
 let lastSent=0;
 async function visit(){
  let o=Live.friend50();if(!visitor||!o)return toast('等待对方的位置同步');
  pop('同学的宿舍','<canvas width="1152" height="768" id="visitor50"></canvas>'+info(H(o.nickname||'同学')+'的房间',visitor.owned.length+' 件装饰　·　分享时的布局')+thread()+B('lnPanel','回到双人校园'));
  let cv=$('visitor50'),c=cv.getContext('2d');
  await Promise.all([Art.rooms[0],Wardrobe.draw(s),Wardrobe.draw(o)].map(im=>im.decode?im.decode().catch(()=>{}):Promise.resolve()));
  if(!cv.isConnected||!visitor)return;
  c.scale(1.5,1.5);c.drawImage(Art.rooms[0],0,0,768,512);Room.paint(visitor,c,375,false);person(c,Wardrobe.draw(o),329,375,129);person(c,Wardrobe.draw(s),438,375,129);Room.paint(visitor,c,375,true);lighting(c,s.hour,1900)
 }

 function doIt(cmd,arg,i){
  switch(cmd.slice(2)){
   case 'Mail':return mail();case 'Pick':return pick(i);
   case 'Album':return album(!Motion.slow.matches);
   case 'Music':if(Songs.state[3]&&Songs.state[4]){autoplay=false;return Songs.panel()}Songs.play50();return album(true);
   case 'Play':autoplay=!autoplay;return slide(autoplay&&sceneIndex===7?0:sceneIndex);
   case 'Fwd':case 'Back':autoplay=false;return slide(sceneIndex+(cmd==='f5Fwd'?1:-1));
   case 'Pins':offset50=0;return quizPins(i);
   case 'Mark':{let k=$('chosen50')?.value;if(!k)return;pin(k,i);if(!i&&offset50>0)offset50--;return quizPins(mode50)}
   case 'Next':case 'Prev':{let n=[...pins.values()].filter(x=>!mode50||x===mode50).length;offset50=(offset50+(cmd==='f5Next'?1:-1)+n)%n;return quizPins(mode50)}
   case 'Return':{let [id,n,row]=$('chosen50').value.split('-');return Shelf.revisit(id,+n,+row)}
   case 'Cal':return calendar(i);case 'Day':return dayInfo(arg);
   case 'Shop':return market();
   case 'Export':return pack();case 'Load':return loadAll();
   case 'Ask':return request();case 'Ok':return accept();case 'No':if(inv)Live.send50('no',inv.id);openInvite(null);return rerender();
   case 'Note':return sendNote(false);case 'Like':return sendNote(true);
   case 'Send':return toast(Live.send50('room',Room.pack(s.plus),s.plus.owned.length)?'已分享当前布局，好友可在双人校园查看。':'未发送，请检查连接');
   case 'Visit':return visit()
  }
 }
 return {facePhoto,doIt,track,reset,postLink,newMail,lighting,flora,shopBtn,commentCard,cut,stopPair,together,albumLink,studyLinks,packLinks,intro,peerPanel,pinRows,credit,importAll,hear,reconnect}

})();
Shelf.readFiles();if(s.tales.mode===2)tab='shelf';showWorld();requestAnimationFrame(frame);
Promise.all(Art.actors.map(im=>im.decode?im.decode().catch(()=>{}):Promise.resolve())).then(()=>{if(!$('welcome').hidden){if(chosen!==null)updateDress()}else if(hasLook(s))$('profile').innerHTML=Cast.player()});
