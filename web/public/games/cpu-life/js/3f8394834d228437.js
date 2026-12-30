const Room=(()=>{
 const order=[2,4,0,1,3],price=i=>100+75*i;
 let draft,active,origin;
 const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
 const default44=[[210,321],[608,410],[390,457],[110,440],[389,116]];
 function normalize(i,x,y,z){
  if(i===4)return [x<384?216:554,Math.round(clamp(y,x<384?117:149+z*.32,242)),z];
  const edge=Math.min(x,768-x), min=i===2?361:edge<106?375:edge<194?339:i?323:284;
  y=clamp(y,min,491);
  const h=NX.sizes[i]*z/100*(1+(y-426)*.00148);
  const reach=h*[.45,.54,.98,.45][i]+6;
  x=clamp(x,reach,768-reach);
  return [Math.round(x),Math.round(y),z]
 }
 function metric(p,i){
  let [a,b,k]=p.slots[i];
  if(a===default44[i][0]&&b===default44[i][1])[a,b]=NX.layout[i];
  let [x,y,z]=normalize(i,a,b,k);
  const front=x>300&&x<468,side=!front&&(i===1||i===3);
  const im=Art.props[front&&i===1?6:front&&i===3?7:i];
  const flip=side&&(i===1?x<384:x>384);
  let h=NX.sizes[i]*z/100*(i===4?1:1+(y-426)*.00148);
  if(i===1&&front)h*=.78;
  if(i===2)h*=.9+(y-423)*.001;
  let w=h*(im.naturalWidth||1)/(im.naturalHeight||1);
  if(i===2)w=h*2.07;
  if(i===4&&w>76){h*=76/w;w=76}
  return {i,x,y,h,w,im,flip,side,depth:i===4?-200:i===2?-100:y-h*(i===0?.06:.16)}
 }
 function list(p){return order.filter(i=>p.owned.includes(i)).map(i=>metric(p,i)).sort((a,b)=>a.depth-b.depth)}
 function shade(c,x,y,w,h,a,r=0){
  c.save();c.translate(x,y);c.rotate(r);c.scale(w,h);
  const g=c.createRadialGradient(0,0,0,0,0,1);
  g.addColorStop(0,'rgba(73,34,9,'+a+')');g.addColorStop(.58,'rgba(82,36,10,'+a*.58+')');g.addColorStop(1,'rgba(104,52,20,0)');
  c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore()
 }
 function paint(p,c,limit=999,near=false,hour=10){
  for(let o of list(p)){
   if((o.depth>limit)!==near)continue;
   const {i,x,y,w,h,im,flip,side}=o;
   if(!im.naturalWidth)continue;
   c.save();c.translate(x,y);
   if(i===4){
    shade(c,2,-h*.46,w*.66,h*.71,.48);
    c.translate(.5,1.6)
   }else if(i===2){
    shade(c,1,-h*.47,w*.57,h*.565,.6)
   }else{
    let k=i===0?.64:1,t=i===0?.07:i===1?.158:.13;
    shade(c,-.095*w,-h*t*.61,w*k*.69,h*(i===0?.166:.28),.28,-.14);
    shade(c,0,-h*t,w*k*.56,h*(i===0?.113:.235),.56,side?(x<384?-.125:.125):0);
    if(side){
     if(i===1){let sign=flip?-1:1;shade(c,-sign*w*.426,-h*.304,w*.086,h*.029,.78);shade(c,sign*w*.4,-h*.163,w*.084,h*.034,.7);shade(c,sign*w*.042,0,w*.106,h*.027,.74)}
     else{let sign=flip?-1:1;for(const [a,b] of [[-.435,.143],[-.143,.015],[.05,.03],[.23,.122],[.4,.225]])shade(c,sign*w*a,-h*b,w*.08,h*.023,.68)}
     const j=x<384?-1:1;
     shade(c,j*w*.11,-h*.034,w*.16,h*.04,.5);
     shade(c,-j*w*.38,-h*.286,w*.107,h*.04,.36)
    }
   }
   if(flip)c.scale(-1,1);
   if(i===2)c.globalAlpha=.92;
   c.drawImage(im,-w/2,-h,w,h);
   c.restore()
  }
 }
 function snapshot(){
  if(!draft||!$('arrange45'))return;
  let cv=$('arrange45'),c=cv.getContext('2d');
  c.setTransform(cv.width/768,0,0,cv.height/512,0,0);c.clearRect(0,0,768,512);
  c.imageSmoothingQuality='high';paint(draft,c);
  if(draft.owned.includes(active)){
   const {x,y,w,h,i}=metric(draft,active);
   c.save();c.translate(x,y);c.strokeStyle='#fffdf2';c.lineWidth=3;
   c.shadowColor='#23554699';c.shadowBlur=5;c.beginPath();
   if(i===4)c.rect(-w/2-4,-h-4,w+8,h+8);
   else c.ellipse(0,-(i===2?.485:i===0?.045:.12)*h,w*(i===0?.46:.556)+3,h*(i===2?.55:i===0?.144:.235),0,0,Math.PI*2);
   c.setLineDash([9,6]);c.stroke();c.restore();
   $('pose45').textContent=active===4?'墙面':active===1||active===3?(x<=300?'朝右':x>=468?'朝左':'朝前'):'地面'
  }else $('pose45').textContent='试摆'
 }
 function stage(){
  if(!draft||!$('studio'))return;
  let due=draft.owned.filter(i=>!s.plus.owned.includes(i)),cost=due.reduce((a,b)=>a+price(b),0);
  $('placeList').innerHTML=furniture.map((n,i)=>'<button data-item="'+i+'" class="'+(draft.owned.includes(i)&&active===i?'chosen':'')+'"><img src="'+ASSETS.props[i]+'" alt="">'+n+'<small>'+(s.plus.owned.includes(i)?'已购':draft.owned.includes(i)?'试摆中':'¥'+price(i))+'</small></button>').join('');
  $('sizeval').textContent=furniture[active]+' · '+draft.slots[active][2]+'%';
  $('sizeval').parentElement.hidden=!draft.owned.includes(active);
  $('roomscale').value=draft.slots[active][2];$('removeTrial').hidden=!due.includes(active);
  $('bill').textContent='余额 '+money(s.cash)+(cost?'　新购 '+due.length+' 件 · ¥'+cost+' · 1 小时 / 体力 −3':'　移动已购家具免费');
  $('applyRoom').textContent=cost?'支付 ¥'+cost+' 并保存布局':'保存布局';
  snapshot()
 }
 function setXY(x,y){draft.slots[active]=normalize(active,x,y,draft.slots[active][2])}
 function fresh(){
  active=s.plus.owned[0]??0;
  draft={slots:NX.copy(s.plus.slots),owned:[...s.plus.owned]};
  draft.slots=draft.slots.map(([x,y,k],i)=>x===default44[i][0]&&y===default44[i][1]?[NX.layout[i][0],NX.layout[i][1],k]:normalize(i,x,y,k))
 }
 function editor(){
  fresh();origin=null;
  pop('布置我的宿舍','<div id="studio"><img alt="" draggable="false" class="roomBg" src="'+ASSETS.rooms[0]+'"><canvas id="arrange45" width="1344" height="896"></canvas><span id="pose45"></span></div><small>点选家具再拖动。沙发和书桌会朝向房间中央，挂画自动贴墙。</small><div id="placeList"></div><label class="scaleBar"><b id="sizeval"></b><input aria-label="家具大小" type="range" min="65" max="135" step="5" id="roomscale"></label><div class="btnrow"><button id="removeTrial">撤下试摆</button><button id="resetRoom">还原位置</button><button id="undoRoom">撤销修改</button></div><small id="bill"></small><button id="applyRoom" class="primary"></button>');
  stage();
  const area=$('studio'),coord=e=>{let b=area.getBoundingClientRect();return [(e.clientX-b.left)*768/b.width,(e.clientY-b.top)*512/b.height]};
  for(let im of Art.props)if(!im.complete)im.addEventListener('load',snapshot,{once:true});
  $('placeList').onclick=e=>{let b=e.target.closest('button[data-item]');if(!b)return;active=+b.dataset.item;if(!draft.owned.includes(active))draft.owned.push(active);stage()};
  area.onpointerdown=e=>{
   if(origin)return;e.preventDefault();
   let [x,y]=coord(e);
   const hit=o=>Math.abs(o.x-x)<o.w/2+3&&y>=o.y-o.h-3&&y<=o.y+3;
   let items=list(draft).reverse(),it=items.find(o=>o.i===active&&hit(o))||items.find(hit);
   if(it)active=it.i;
   if(!draft.owned.includes(active))return;
   if(area.setPointerCapture&&area.hasPointerCapture&&e.isTrusted)area.setPointerCapture(e.pointerId);
   if(!it)setXY(x,y+metric(draft,active).h/2);
   let [u,b]=draft.slots[active];origin=[e.pointerId,u-x,b-y];stage()
  };
  area.onpointermove=e=>{if(!origin||origin[0]!==e.pointerId)return;let [x,y]=coord(e);setXY(x+origin[1],y+origin[2]);snapshot()};
  area.onpointercancel=area.onpointerup=area.onlostpointercapture=()=>{origin=null};
  $('roomscale').oninput=e=>{let a=draft.slots[active];a[2]=+e.target.value;setXY(a[0],a[1]);$('sizeval').textContent=furniture[active]+' · '+a[2]+'%';snapshot()};
  $('removeTrial').onclick=()=>{if(!s.plus.owned.includes(active))draft.owned=draft.owned.filter(i=>i!==active);active=draft.owned[0]??0;stage()};
  $('resetRoom').onclick=()=>{draft.slots=NX.copy(NX.layout);stage()};
  $('undoRoom').onclick=()=>{fresh();stage()};
  $('applyRoom').onclick=()=>{
   let due=draft.owned.filter(i=>!s.plus.owned.includes(i)),cost=due.reduce((a,b)=>a+price(b),0);
   if(cost&&!NX.spend(1,3,cost))return;
   s.plus.owned=[...draft.owned];s.plus.slots=NX.copy(draft.slots);s.room=draft.owned.length;s.plus.decorated=!!s.room;
   modal.close();NX.note('宿舍布局已保存'+(cost?'，新购家具 ¥'+cost:'。'));toast('布局已保存')
  }
 }
 function pack(p){
  if(!p?.owned?.length)return '';
  let values=[p.owned.reduce((a,i)=>a+(1<<i),0),...p.slots.flat()];
  return '~L'+values.map(v=>v.toString(36)).join('.')
 }
 function parse(raw,count){
  let p={owned:Array.from({length:count},(_,i)=>i),slots:NX.copy(NX.layout)};
  if(!raw)return p;
  let n=raw.split('.').map(v=>parseInt(v,36));if(n.length!==16||n.some(x=>!Number.isInteger(x))||n[0]>31)return null;
  p.owned=order.filter(i=>n[0]&(1<<i));if(p.owned.length!==count)return null;
  for(let i=0;i<5;i++){let [x,y,z]=n.slice(i*3+1,i*3+4);if(x<1||x>768||y<1||y>512||z<65||z>135)return null;p.slots[i]=[x,y,z]}
  return p
 }
 return {paint,editor,pack,parse}
})();
