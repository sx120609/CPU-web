'use strict';
const Street=(()=>{
 const daily=[
  ['运动会开幕','操场边的摊位在集中采购。',0],
  ['周末返乡','不少同学想给家里捎一份套装。',2],
  ['社团远足','明天去郊游，出行包最抢手。',3],
  ['宿舍补货日','室友们约好一起来买日常用品。',1],
  ['志愿者集合','活动站在补充护理用品。',0],
  ['校园开放日','家长来访，家庭套装更受欢迎。',2],
  ['期末自习周','图书馆闭馆前迎来一波采购。',1]
 ];
 function cue(a){return daily[(a.day-1)%daily.length]}
 function quote(a,i){
  const g=GOODS[i],u=(a.day*7+i*13+Math.floor(a.day/7)*3)%11-5;
  let p=g.price+Math.round(u*g.price/49),q=g.price+Math.round((((a.day*5+i*7)%13)-5)*g.price/52);
  if(p===q)q+=2;
  return [p,q,Math.round((p+q)/2)]
 }
 function pressure(a,i,price){
  if(a.day===1)return 1;
  const avg=quote(a,i)[2],d=Math.max(-.22,Math.min(.18,(avg-price)/avg*.94));
  return (cue(a)[2]===i?1.18:1)*(1+d)
 }
 function snap(a){return [a.day,a.salesCount,a.revenue,a.expenses,a.profit]}
 function next(a){a.trade.days=[...a.trade.days,snap(a)].slice(-7)}
 function restore(a,b){
  const t=b.trade,d=t?.days,now=snap(a);let ok=Array.isArray(d)&&d.length&&d.length<=7&&d.every((r,j)=>{
    if(!Array.isArray(r)||r.length!==5||r[0]!==a.day-d.length+1+j||r[0]<1)return false;
    let after=d[j+1]||now;
    return Array.isArray(after)&&r.every((v,k)=>Number.isSafeInteger(v)&&Math.abs(v)<=1e9&&(k===4||v>=0&&v<=after[k]))
  });
  a.trade={days:ok?d.map(x=>x.slice()):[now],partial:ok&&Number.isInteger(t.partial)&&t.partial>=1&&t.partial<=a.day?t.partial:ok?0:a.open?a.day:0}
 }
 function rows(a){
  let list=a.trade.days;
  return list.map((d,k)=>{
   let end=list[k+1]||snap(a),[_,n,rev,fee,net]=d.map((z,i)=>end[i]-z);
   return {day:d[0],n,rev,fee,net,gross:net+fee,cost:rev-net-fee}
  })
 }
 const currency=n=>n<0?'−'+money(-n):money(n);
 function links(){
   const t=cue(s),today=rows(s).slice(-1)[0];
   return Five.shopBtn()+'<div class="streetLinks">'+button('street','<span>商圈比价</span><small>'+ (s.day===1?'开业体验日':t[0])+'  ›</small>',productIndex)+button('tradeBook','<span>七日账本</span><small>今日 '+currency(today.net)+'  ›</small>')+'</div>'
 }
 let focus=0,price=0;
 function sim(i,p){
  let a={...s,prices:s.prices.slice()};a.prices[i]=p;
  const g=GOODS[i],d=Engine.demand(a,i),r=Life.skill(s,0)?0:1;
  const units=x=>Math.max(0,Math.round(d+x));
  let demand=units(0),qty=Math.min(demand,s.stock[i]),net=qty*(p-g.cost);
  return {p,demand,qty,net,low:units(-r),high:units(r)}
 }
 function tag(t,v){return '<div><small>'+t+'</small><strong>'+v+'</strong></div>'}
 function update(){
  const j=focus,g=GOODS[j],avg=quote(s,j)[2],base=sim(j,s.prices[j]),r=sim(j,price),gap=r.net-base.net;
  $('tryPrice').textContent=money(price);
  $('streetSlider').value=price;
  const stock=s.stock[j];
  let delta=gap===0?'与原价预估毛利相同':(gap>0?'比原价多赚 ':'比原价少赚 ')+money(Math.abs(gap));
  const rate=Math.round((pressure(s,j,price)-1)*100);
  $('marketPressure').textContent=rate===0?'商圈和活动对需求无额外影响':'邻店报价和活动合计使需求'+(rate>0?'上升 ':'下降 ')+Math.abs(rate)+'%';
  let demand=r.low===r.high?r.demand:r.low+'–'+r.high;
  $('streetMetrics').innerHTML=tag('预计需求',demand+' 件')+tag('预计卖出',r.qty+' 件')+tag('预计毛利',money(r.net));
  let advice=!stock?'还没有库存。进货后才能成交。':r.demand>stock?'库存不足，按预估需求还缺 '+(r.demand-stock)+' 件。':!r.demand?'这个售价下可能没有顾客，试着降一点。':price===g.cost?'售价等于进价，每卖一件都没有毛利。':price>avg?'售价高于周边均价，留意销量变化。':'保持低价也要留心每件赚多少钱。';
  $('streetTip').textContent=delta+'。'+advice;
  let buttons=$('streetPlans').querySelectorAll('button')
  for(let b of buttons)b.setAttribute('aria-pressed',String(+b.dataset.arg===price));
  $('confirmPrice').disabled=s.prices[j]===price;
  $('confirmPrice').textContent=s.prices[j]===price?'与当前售价相同':'确认改为 '+money(price)+' / 件'
 }
 function board(i){
   if(!Life.supply(s,i)||!GOODS[i])i=0;
   focus=i;price=s.prices[i];
   const g=GOODS[i],day=cue(s),[p,q,avg]=quote(s,i);
   let story=s.day===1?'今天先熟悉定价。明天起，商圈报价和校园活动会影响需求。':day[1]+' '+GOODS[day[2]].name+'需求 +18%。';
   let tabs=GOODS.map((x,k)=>Life.supply(s,k)?button('street',x.name,k,k===i?'current':''):'').join('');
   let plans=[Math.min(p,q)-1,avg,Math.max(p,q)+Math.ceil(g.price*.075)].map((k,j)=>{
    let item=sim(i,k);
    return button('tryQuote','<small>'+['比邻店低','跟均价','提价'][j]+'</small><strong>'+money(k)+'</strong><small>毛利 '+money(item.net)+'</small>',k)
   }).join('');
   pop('商圈比价','<div class="street"><header><small>第 '+s.day+' 天　 /　客流 '+s.market+'%</small><b>'+(s.day===1?'开业体验日':day[0])+'</b><p>'+story+'</p></header><div class="streetTabs">'+tabs+'</div>'+
   '<div class="streetNums">'+tag('东门小铺',money(p))+tag('湖畔优选',money(q))+tag('我的货架',money(price))+'</div>'+
   '<div class="streetLine"><b>试试新价格</b><strong id="tryPrice"></strong></div>'+
   '<small>进价 '+money(g.cost)+'　·　库存 '+s.stock[i]+' 件　·　商圈均价 '+money(avg)+'</small>'+
   '<input id="streetSlider" class="slider" type="range" aria-label="试算单价" min="'+g.cost+'" max="'+3*g.cost+'" value="'+price+'">'+
   '<div class="streetPlans" id="streetPlans">'+plans+'</div><div class="streetNums streetCalc" id="streetMetrics"></div><p id="streetTip"></p><small id="marketPressure"></small>'+
   '<small>按一次常规营业估算。'+(Life.skill(s,0)?'已解锁精确预测。':'卖出件数和毛利按需求中间值估算，实际需求会浮动。')+(s.life.promo?'已计入本次促销。':'')+'</small>'+
   '<button id="confirmPrice" class="primary" data-cmd="confirmQuote"></button>'+button('done','取消试价，返回店铺')+
   '<details><summary>价格怎么影响销量？</summary><p>周边均价取两店报价的平均值，四舍五入到元。低于均价能吸引更多顾客，最多增加 18% 的需求。反过来，最多会流失 22%。校内活动和促销的加成单独相乘。</p><p>预计毛利 = 预计卖出件数 ×（售价 − 进价）。卖得多不一定赚得多。分店按同一行情计算，柜台预约另按顾客预算成交。</p></details></div>');
   $('streetSlider').oninput=e=>{price=Number(e.target.value);update()};update()
 }
 function book(day){
   let list=rows(s),r=list.find(a=>a.day===day)||list[list.length-1],max=Math.max(1,...list.map(x=>Math.abs(x.net)));
   const total=k=>list.reduce((a,b)=>a+b[k],0);
   let graph=list.map(v=>{
     let bar='<i style="height:'+Math.max(3,Math.round(47*Math.abs(v.net)/max))+'px"></i>';
     return '<button class="'+(v===r?'selected ':'')+(v.net<0?'red':v.net?'green':'zero')+'" data-cmd="tradeBook" data-arg="'+v.day+'" aria-label="第 '+v.day+' 天，利润 '+v.net+' 元"><span>'+(v.net>=0?bar:'')+'</span><span>'+(v.net<0?bar:'')+'</span><b>'+v.day+'日</b></button>'
   }).join('');
   let note=r.fee>r.gross?'当天的毛利没有覆盖费用，还差 '+money(-r.net)+'。':r.n===0?'这一天还没有销售。进货改变现金和库存，卖出才会结转成本。':'每件平均毛利 ¥'+(r.gross/r.n).toFixed(1)+'，销售毛利率 '+(r.rev?100*r.gross/r.rev:0).toFixed(1)+'%。';
   let partial=list.some(x=>x.day===s.trade.partial);
   pop('七日账本','<div class="street"><header><small>最近 '+list.length+' 个游戏日　·　累计经营利润</small><b>'+currency(total('net'))+'</b><p>共卖出 '+total('n')+' 件，收入 '+money(total('rev'))+'，经营费用 '+money(total('fee'))+'。</p></header>'+
   '<div class="streetGraph">'+graph+'</div><small>点日期查明细。绿色为盈利，橙色为亏损。'+(partial?'第 '+s.trade.partial+' 天从旧档首次载入时开始计算。':'')+'</small>'+
   sub('第 '+r.day+' 天　·　'+r.n+' 件')+
   [['营业收入',r.rev],['减去已售商品成本',r.cost],['销售毛利',r.gross],['减去经营费用',r.fee],['当日经营利润',r.net]].map(([k,v])=>'<div class="streetLine"><span>'+k+'</span><b>'+currency(v)+'</b></div>').join('')+
   notice(note)+'<small>合并总店、柜台和分店。开店、升级、宣传、促销、人工和配送计入费用，生活费及奖学金不计入经营收入。</small>'+button('done','回到店铺','','primary')+'</div>')
 }
 function receipt(a){
   let {rows,fee}=a,net=rows.reduce((acc,r)=>acc+r.n*(r.p-GOODS[r.i].cost),-fee);
   const missing=rows.filter(r=>r.before&&r.wanted>r.n).sort((x,y)=>(y.wanted-y.n)*(y.p-GOODS[y.i].cost)-(x.wanted-x.n)*(x.p-GOODS[x.i].cost)),miss=missing.reduce((t,r)=>t+r.wanted-r.n,0);
   const text=miss?('本轮备货的商品中，有 '+miss+' 件需求未满足。毛利损失最大的是'+GOODS[missing[0].i].name+'。'):rows.some(r=>r.before&&!r.wanted)?'有商品无人购买，去商圈看看其他店的报价。':rows.some(r=>r.n&&r.p===GOODS[r.i].cost)?'有商品按成本价售出，销量增加了，毛利没有增加。':'本轮有货的商品都满足了需求。可以在商圈试试其他定价。';
   return '<div class="street"><div class="streetLine"><b>'+(fee?'扣除委托费后':'本轮销售毛利')+'</b><strong>'+currency(net)+'</strong></div>'+
     rows.filter(r=>r.before).map(r=>'<div class="tradeItem"><div><b>'+GOODS[r.i].name+'</b><span>毛利 '+money((r.p-GOODS[r.i].cost)*r.n)+'</span></div><small>单价 '+money(r.p)+'　需求 '+r.wanted+'　售出 '+r.n+'　剩 '+(r.before-r.n)+'</small></div>').join('')+
     '<p>'+text+'</p></div>'+(miss?button('topUpLost','去补货 · '+GOODS[missing[0].i].name,missing[0].i,'primary whole'):'')+Five.commentCard()+links()
 }
 function handle(cmd,i){
   if(!s.open)return false;
   switch(cmd){
    case 'street':board(i);break;
    case 'tradeBook':book(i);break;
    case 'topUpLost':if(GOODS[i]&&Life.supply(s,i))Store.stock(i);break;
    case 'tryQuote':if($('streetSlider')){price=i;update()}break;
    case 'confirmQuote':if($('streetSlider')&&Life.supply(s,focus)){
     let r=Engine.act(s,'price',{i:focus,value:price});if(!r.ok){toast(r.msg);break}
     productIndex=focus;modal.close();render();toast(GOODS[focus].name+' 已改为 '+money(s.prices[focus])+' / 件')
    }break;
    default:return false
   }return true
 }
 return {links,restore,next,pressure,handle,receipt,rows,sim,quote}
})();

// Optional extension to version 5. Older saves start with empty letters and no running timer.
const Face40=(()=>{
 const params=['jaw','eye','space','smile','iris','cheek','pin','gaze','brow','fringe','ear'];
 const max=[4,4,4,4,4,3,3,3,3,3,3];
 const colors=['#493028','#bd7521','#2b9986','#5789ca','#9664bc'];
 const tones=['','#f46b64','#de7958','#e77c64'];
 function read(src){
   let out={};
   params.forEach((k,j)=>{let v=Array.isArray(src)?src[j]:src?.[k];out[k]=Number.isInteger(v)&&v<=max[j]&&v>=(j<4?-4:0)?v:0});
   return out
 }
 function pack(obj){return params.map(k=>obj?.[k]||0)}
 const on=obj=>params.some(k=>obj?.[k]);
 const wide=(face,style)=>face===3&&style.fit===3&&!style.tone&&!style.dye?1.1:1;
 function adjust(d,pose,face,style,eyes,anchor){
   let [x1,x2,y,,sx,sy]=eyes,scale=wide(face,style),[ax,ay]=anchor;
   if(pose===2||!on(style))return;
   let p=read(style),ox=107-ax*scale,oy=133-ay*scale;
   let mx=(x1+x2)/2,my=y+[18,17,16,16][face],gap=p.space*.8;
   let pts=pose?[[sx,sy]]:[[x1-gap,y],[x2+gap,y-(face===2?2:0)]];
   let w=428,h=340,raw=d.getImageData(0,0,w,h),dst=raw.data,src=dst.slice();
   let iris=p.iris?colors[p.iris].slice(1).match(/../g).map(a=>parseInt(a,16)):null;
   function sample(j,x,y){
     x=Math.max(0,Math.min(w-1.01,x));y=Math.max(0,Math.min(h-1.01,y));
     let col=x|0,row=y|0,fx=x-col,fy=y-row,l=(row*w+col)*4,r=l+4,b=l+w*4,t=b+4;
     for(let k=0;k<4;k++)dst[j+k]=(src[l+k]*(1-fx)+src[r+k]*fx)*(1-fy)+(src[b+k]*(1-fx)+src[t+k]*fx)*fy
   }
   if(p.jaw||p.eye||p.space||p.smile||p.iris||p.gaze||p.fringe)
   for(let v=86;v<310;v++)for(let u=70;u<360;u++){
     let x=((u+.5)/2-ox)/scale,z=((v+.5)/2-oy)/scale,j=(v*w+u)*4,rx=x-mx,ry=z-my;
     let idx=pose||x<mx?0:1,[ex,ey]=pts[idx],dx=x-ex,dy=z-ey;
     let dist=dx*dx*(pose?1.72:1)+dy*dy;
     const fall=Math.max(0,1-dist/289),strength=Math.min(1,1.8*fall);
     let shift=pose?0:idx?gap:-gap;
     let xf=(dx*.058*p.eye+shift)*strength,yf=dy*.071*p.eye*strength;
     if(p.gaze)yf+=strength*(p.gaze===2?(idx?dx:-dx)*.19:0)-strength*dy*[0,.28,.13,.21][p.gaze];
     if(!pose){
        const jaw=Math.max(0,1-(ry+1)**2/484)*Math.max(0,1-(rx/58)**4);
        xf+=rx*.048*p.jaw*jaw*Math.min(1,rx*rx/650);
        const smile=Math.max(0,1-(rx/18)**2-(ry/8)**2);
        yf-=(rx*rx/40-.52)*p.smile*.52*smile;
        xf+=rx*.036*p.smile*smile
     }
     if(p.fringe&&!pose&&z<y-7&&z>y-37&&Math.abs(rx)<39){
       const top=1-Math.pow(Math.abs((z-y+22)/15),2),side=Math.max(0,1-Math.pow(rx/39,4));
       const wave=p.fringe===1?Math.sin(rx*.36)*3.2:p.fringe===2?rx*.21:Math.min(8,Math.abs(rx)*.68-5);
       xf+=(p.fringe===2?-9:p.fringe===3?rx*.34:Math.cos(rx*.36)*1.9)*top*side;
       yf+=(wave+2)*top*side
     }
     if(xf||yf)sample(j,u-xf*scale*2,v-yf*scale*2);
     if(iris&&dist<Math.pow((pose?5.25:7.2)*(1+.065*p.eye),2)){
       let lum=.28*dst[j]+.59*dst[j+1]+.13*dst[j+2];
       let t=Math.min(.91,Math.max(0,(lum-10)/27),Math.max(0,(155-lum)/36));
       for(let i=0;i<3;i++)dst[j+i]=dst[j+i]*(1-t)+iris[i]*Math.min(1.15,lum/83)*t
     }
   }
   d.putImageData(raw,0,0);
   d.save();d.translate(ox,oy);d.scale(scale,scale);
   if(p.cheek){
     for(let [x,z] of (pose?[[sx+10,sy+10]]:[[mx-23,y+11],[mx+23,y+11]])){
       d.save();d.translate(x,z);d.scale(1,.57);
       let a=d.createRadialGradient(0,0,0,0,0,11);a.addColorStop(0,tones[p.cheek]+(p.cheek===3?'57':'bc'));a.addColorStop(1,tones[p.cheek]+'00');d.fillStyle=a;d.fillRect(-11,-11,22,22);d.restore();
       if(p.cheek===3){d.fillStyle='#793b2599';for(let [i,j] of [[-4,0],[0,1.7],[2,-1.6],[5,.8]]){d.beginPath();d.arc(x+i,z+j,.95,0,7);d.fill()}}
     }
   }
   if(p.ear){
    for(let x of pose?[sx+31]:[mx-39,mx+39]){
     let yy=(pose?sy:y)+14;d.fillStyle=['','#fff7cf','#d3f5dd','#ffbe50'][p.ear];d.strokeStyle='#89654c';d.lineWidth=1.2;
     d.beginPath();d.ellipse(x,yy,2.9,3.1,0,0,7);d.fill();d.stroke();
     if(p.ear>1){d.beginPath();d.moveTo(x,yy+1);d.lineTo(x,yy+5);d.stroke();d.beginPath();d.ellipse(x,yy+7,3.4,4.4,0,0,7);d.fill();d.stroke()}
    }
   }
   if(p.brow){
    d.strokeStyle='#492a25';d.lineCap='round';d.lineWidth=p.brow===2?2.6:1.55;
    for(let [ex,ey] of pts){
      let j=pose?1:ex<mx?-1:1;
      d.beginPath();d.moveTo(ex-7*j,ey-12);d.quadraticCurveTo(ex,ey-(p.brow===1?13:17),ex+7*j,ey-(p.brow===2?17:13));d.stroke()
    }
   }
   if(p.pin){
    d.translate(pose?sx+20:x2+11,(pose?sy:y)-(face===1?19:29));d.rotate(.28);
    d.shadowColor='#4c302266';d.shadowBlur=2;d.shadowOffsetY=1;d.lineWidth=1.2;
    if(p.pin===1){
      d.fillStyle='#ffdb65';d.strokeStyle='#ffffdd';d.beginPath();
      for(let i=0;i<10;i++){let a=i*Math.PI/5-Math.PI/2,r=i%2===0?9:4.4;d.lineTo(r*Math.cos(a),r*Math.sin(a))}d.closePath();d.fill();d.stroke()
    }else if(p.pin===2){
      for(let n=0;n<5;n++){d.rotate(Math.PI*.4);d.fillStyle='#ffd5dc';d.beginPath();d.ellipse(0,-5,3.7,5,0,0,7);d.fill()}
      d.fillStyle='#ffb14e';d.beginPath();d.arc(0,0,3,0,7);d.fill()
    }else{
      for(let i=0;i<2;i++){d.rotate(i?1.05:-.78);d.fillStyle=i?'#6bb69a':'#c0e5a6';d.strokeStyle='#f9ffe1';d.beginPath();d.ellipse(0,-5,4.1,7.1,0,0,7);d.fill();d.stroke()}
    }
   }
   d.restore()
 }
 return {pack,read,on,params,colors,adjust}
})();

const SeasonData=(()=>{
 const minutes=[5,15,25,45],duration=x=>Number.isInteger(x)&&x>=1&&x<=180;
 function validDate(str){
   if(typeof str!=='string'||!/^(20\d{2})-\d\d-\d\d$/.test(str))return '';
   let t=Date.parse(str+'T00:00:00Z');return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===str?str:''
 }
 function read(raw,day=1){
  const a=raw&&typeof raw==='object'?raw:{},out={cards:[],together:-1,focus:null,total:0,history:[],plan:{},choice:25,buddy:0,lastCourse:-1};
  const nat=(x,max)=>Number.isInteger(x)&&x>=0&&x<=max;
  if(Array.isArray(a.cards))for(let id=0;id<9;id++){
   let pair=a.cards[id];
   if(!Array.isArray(pair)||!nat(pair[0],1)||!nat(pair[1],day)||pair[1]<1||pair[1]<=(out.cards[id-1]?.[1]||0))break;
   out.cards.push([pair[0],pair[1]])
  }
  if(nat(a.together,2)&&out.cards.length&&out.cards[out.cards.length-1][1]===day)out.together=a.together;
  if(nat(a.total,9999999))out.total=a.total;
  if(Array.isArray(a.history))out.history=a.history.filter(h=>Array.isArray(h)&&validDate(h[0])&&nat(h[1],14)&&duration(h[2])).slice(0,40).map(h=>[h[0],h[1],h[2],nat(h[3],2)?h[3]:-1]);
  for(let c=0;c<15;c++){const value=validDate(a.plan?.[c]);if(value)out.plan[c]=value}
  if(nat(a.lastCourse,14))out.lastCourse=a.lastCourse;
  if(a.buddy===-1||nat(a.buddy,2))out.buddy=a.buddy;
  if(duration(a.choice))out.choice=a.choice;
  const f=a.focus;
  if(f&&duration(f.min)&&nat(f.c,14)&&typeof f.uid==='string'&&/^[a-z0-9]{6,40}$/.test(f.uid)&&nat(f.left,f.min*60000)&&nat(f.end,4102444800000)){
    out.focus={min:f.min,c:f.c,buddy:nat(f.buddy,2)?f.buddy:-1,uid:f.uid,left:f.left,end:f.end,goal:typeof f.goal==='string'?f.goal.slice(0,48):''}
  }
  return out
 }
 return {minutes,validDate,read,duration}
})();

const Engine=(()=>{
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)), num=(n,f,min,max)=>typeof n==='number'&&Number.isFinite(n)?clamp(Math.round(n),min,max):f;
function stories42(data,day){
 const valid=(x,max)=>Number.isInteger(x)&&x>=0&&x<=max;
 const out={mode:valid(data?.mode,3)?data.mode:0,view:valid(data?.view,4)?data.view:0,letters:[[],[],[]]};
 for(let i=0;i<3;i++){
  let seq=data?.letters?.[i],prev=0;if(!Array.isArray(seq))continue;
  for(let e of seq.slice(0,3)){
   if(!Array.isArray(e)||!valid(e[0],1)||!valid(e[1],day)||e[1]<=prev||!valid(e[2],2))break;
   prev=e[1];out.letters[i].push([e[0],e[1],e[2]])
  }
 }
 return out
}
function fresh(){return {version:5,v50:state50(),tales:stories42(null,1),days40:SeasonData.read(),practice:PracticeState.load(),trade:{days:[[1,0,0,0,0]],partial:0},calendar:Almanac.blank(),youth:Youth.blank(),plus:NX.def(),life:Life.init(),style:null,skin:null,nickname:"",major:0,units:COURSES.map(()=>0),scores:COURSES.map(()=>[-1,-1]),sitting:COURSES.map(()=>[0,0]),paper:null,day:1,hour:8,cash:1000,energy:100,knowledge:COURSES.map(()=>0),credits:0,rep:0,stock:GOODS.map(()=>0),prices:GOODS.map(g=>g.price),open:false,shopLevel:1,profit:0,revenue:0,expenses:0,salesCount:0,studyCount:0,room:0,quest:0,wrong:[],mastered:[],attempts:0,correct:0,logs:[{day:1,hour:8,text:'欢迎来到药大！先去教学楼上一节专业课吧。'}],scene:'campus',x:11,y:6,weather:0,market:100,sound:false,challengeDay:0,marketDay:0,lesson:0,examDay:{},research:0,history:[],activeQuiz:null};}
function normalize(input){if(!input||typeof input!=='object'||![1,2,3,4,5].includes(input.version))return null;const s=fresh();if(Number.isInteger(input.skin)&&input.skin>=0&&input.skin<4){s.skin=input.skin;s.nickname=safeName(input.nickname)}
for(const [k,min,max] of [['day',1,100000],['hour',8,22],['cash',0,1e9],['energy',0,100],['credits',0,QUESTIONS.length],['rep',0,100],['shopLevel',1,5],['profit',-1e9,1e9],['revenue',0,1e9],['expenses',0,1e9],['salesCount',0,1e9],['studyCount',0,1e9],['room',0,5],['quest',0,QUESTS.length],['attempts',0,1e9],['correct',0,1e9],['weather',0,2],['market',65,140],['challengeDay',0,100000],['marketDay',0,100000],['major',0,STUDIES.length-1],['lesson',0,COURSES.length-1],['research',0,1e9]])s[k]=num(input[k],s[k],min,max);
s.knowledge=s.knowledge.map((v,i)=>num(input.knowledge?.[i],v,0,999));s.stock=s.stock.map((v,i)=>num(input.stock?.[i],v,0,999));s.prices=s.prices.map((v,i)=>num(input.prices?.[i],v,GOODS[i].cost,GOODS[i].cost*3));
for(const k of ['open','sound'])s[k]=input[k]===true;
for(const k of ['wrong','mastered'])s[k]=Array.isArray(input[k])?[...new Set(input[k].filter(i=>Number.isInteger(i)&&i>=0&&i<QUESTIONS.length))]:[];
s.credits=s.mastered.length;s.correct=Math.min(s.correct,s.attempts);
s.scene=['campus','park',...PLACES.map(p=>p.id)].includes(input.scene)?input.scene:'campus';s.x=num(input.x,11,0,21);s.y=num(input.y,6,0,12);
if(!walkable(s.scene,s.x,s.y)){s.x=11;s.y=['campus','park'].includes(s.scene)?6:10}
s.logs=Array.isArray(input.logs)?input.logs.filter(l=>l&&typeof l.text==='string').slice(0,50).map(l=>({day:num(l.day,s.day,1,s.day),hour:num(l.hour,8,8,22),text:l.text.slice(0,250)})):s.logs;
s.history=Array.isArray(input.history)?input.history.filter(h=>h&&Number.isFinite(h.net)).slice(-30).map(h=>({day:num(h.day,s.day,1,s.day),net:num(h.net,0,-1e9,1e9)})):[];
s.activeQuiz=Number.isInteger(input.activeQuiz)&&QUESTIONS[input.activeQuiz]?input.activeQuiz:null;
s.tales=stories42(input.tales,s.day);s.days40=SeasonData.read(input.days40,s.day);s.practice=PracticeState.load(input.practice);Curriculum.restore(s,input);Life.restore(s,input);NX.restore(s,input);Youth.restore(s,input);Almanac.restore(s,input);Street.restore(s,input);if(!s.paper&&s.mastered.includes(s.activeQuiz)&&!s.wrong.includes(s.activeQuiz))s.activeQuiz=null;if(input.examDay&&typeof input.examDay==='object')for(const q of QUESTIONS){if(input.examDay[q.id]===s.day)s.examDay[q.id]=s.day;}
s.v50=state50(input.v50,s);
return s;}
function log(s,msg){s.logs.unshift({day:s.day,hour:s.hour,text:msg});s.logs=s.logs.slice(0,50);}
function use(s,h,e,c=0){if(s.hour+h>22)return '今天已经太晚了，回宿舍睡觉吧。';if(s.energy<e)return '体力不足，去宿舍休息或食堂吃饭。';if(s.cash<c)return '资金不足，需要先兼职赚取生活费。';s.hour+=h;s.energy-=e;s.cash-=c;return null;}
function result(s,msg,ok=true){if(ok){log(s,msg);while(s.quest<QUESTS.length&&QUESTS[s.quest][2](s)>=QUESTS[s.quest][3]){s.cash+=75;log(s,'达成成长目标「'+QUESTS[s.quest][0]+'」！奖励 ¥75');s.quest++;}}return {ok,msg};}
function demand(s,i){let g=GOODS[i];return ((g.base-(s.prices[i]-g.cost)*g.elastic)*(s.market/100)+s.rep/18+(s.shopLevel-1)*1.3+(s.life.bond[0]>=4?1:0))*(s.life.promo?1.4:1)*Street.pressure(s,i,s.prices[i])}
function act(s,id,arg=0,rng=Math.random){
if(s.activeQuiz!==null)return result(s,'请先完成当前考试。',false);
let err;const req=(h,e,c)=>use(s,h,e,c);
switch(id){
case 'study':case 'read':{if(!Number.isInteger(arg)||!COURSES[arg])return result(s,'请选择课程。',false);if(s.units[arg]>=20)return result(s,'已学完本课，打开章节目录即可免费复习。',false);err=req(2,id==='study'?15:10);if(err)break;let n=id==='study'?12:8;s.knowledge[arg]=clamp(s.knowledge[arg]+n,0,999);s.units[arg]++;s.studyCount++;s.lesson=arg;return result(s,COURSES[arg]+'学习完成，知识 +'+n+'。');}
case 'rest':err=req(1,0);if(err)break;s.energy=clamp(s.energy+(s.life.bond[1]>=4?40:28),0,100);return result(s,'在宿舍小憩，恢复体力。');
case 'eat':err=req(1,0,15);if(err)break;s.energy=clamp(s.energy+40,0,100);return result(s,'食堂用餐，体力 +40（上限100）。');
case 'work':err=req(3,22);if(err)break;s.cash+=100;return result(s,'完成校园兼职，收入 ¥100。');
case 'room':if(s.room>=5)return result(s,'宿舍已装饰到最高等级！',false);err=req(1,3,100+s.room*75);if(err)break;s.plus.owned.push([0,1,2,3,4].find(i=>!s.plus.owned.includes(i)));s.room++;return result(s,'宿舍装饰升级至 Lv.'+s.room+'。');
case 'sleep':{if(s.hour<12)return result(s,'现在还早，先学习或探索吧（12:00后可睡觉）。',false);s.history.push({day:s.day,net:s.profit});s.history=s.history.slice(-30);s.day++;s.days40.together=-1;Street.next(s);Moments.trigger(s,rng);s.hour=8;s.energy=100;s.examDay={};s.weather=Math.floor(rng()*3);s.market=75+Math.floor(rng()*61);if(s.day%7===1){s.cash+=250;log(s,'收到本周生活费 ¥250。');}if(s.day%7===1&&s.credits>=3){let award=Math.min(250,s.credits*10);s.cash+=award;log(s,'获得学业奖学金 ¥'+award);}if(rng()<.78){let ev=EVENTS[Math.floor(rng()*EVENTS.length)];let delta=Math.max(-s.cash,ev[2]);s.cash+=delta;s.knowledge[s.lesson]=clamp(s.knowledge[s.lesson]+ev[3],0,999);s.rep=clamp(s.rep+ev[4],0,100);log(s,ev[0]+'：'+ev[1]+(delta?' 资金 '+(delta>0?'+':'')+delta:'')+(ev[3]?' 知识 +'+ev[3]:'')+(ev[4]?' 声誉 +'+ev[4]:''));}return result(s,'新的一天开始！今日市场客流指数 '+s.market+'%。');}
case 'research':if(s.marketDay===s.day)return result(s,'今日已完成调研。',false);err=req(2,10);if(err)break;s.marketDay=s.day;s.research++;s.knowledge[3]=clamp(s.knowledge[3]+8,0,999);let rep=s.life.bond[2]>=4?5:3;s.rep=clamp(s.rep+rep,0,100);return result(s,'市场调研完成：今天客流指数 '+s.market+'%，营销知识 +8，声誉 +'+rep+'。');
case 'open':if(s.open)return result(s,'模拟药店已经开业。',false);if(s.credits<3)return result(s,'开店前需要获得至少3个学分。',false);err=req(2,10,600);if(err)break;s.open=true;s.v50.start=s.day;s.expenses+=600;s.profit-=600;return result(s,'恭喜！模拟药店正式开业。先采购，再设置售价。');
case 'buy':{let i=arg<9?arg%3:3,qty=5*(1+(arg<9?Math.floor(arg/3):arg-9));if(!Number.isInteger(arg)||arg<0||arg>11)return result(s,'无效采购',false);if(!s.open||!GOODS[i])return result(s,'请先开店。',false);if(!Life.supply(s,i))return result(s,'请先解锁该商品。',false);if(s.stock[i]+qty>999)return result(s,'商品库存已满。',false);err=req(1,4,GOODS[i].cost*qty);if(err)break;s.stock[i]+=qty;return result(s,'采购 '+GOODS[i].name+' ×'+qty+'，支出 ¥'+GOODS[i].cost*qty+'。');}
case 'price':{if(!s.open||!arg||!GOODS[arg.i]||!Number.isFinite(arg.value))return result(s,'无效售价。',false);s.prices[arg.i]=clamp(Math.round(arg.value),GOODS[arg.i].cost,GOODS[arg.i].cost*3);return {ok:true,msg:'售价已调整。'};}
case 'hire':{if(!s.open||s.life.staff||!Life.skill(s,1))return result(s,'先解锁店员排班，每家店只需招募一次。',false);err=req(1,4,60);if(err)break;s.life.staff=true;s.profit-=60;s.expenses+=60;return result(s,'店员到岗，可委托营业。')}
case 'promo':{if(!s.open||s.life.promo||!Life.skill(s,3))return result(s,'请先解锁校园促销，促销不能叠加。',false);let fee=Life.cost(s,25);err=req(1,4,fee);if(err)break;s.life.promo=true;s.profit-=fee;s.expenses+=fee;return result(s,'海报已贴出，下次营业需求提高 40%。')}
case 'delegate':case 'sell':{if(!s.open)return result(s,'请先开店。',false);if(!s.stock.some(n=>n>0))return result(s,'没有库存，请采购。',false);let delegated=id==='delegate';if(delegated&&!s.life.staff)return result(s,'请先招募店员。',false);let fee=delegated?15:0;err=req(delegated?1:2,delegated?2:12,fee);if(err)break;s.expenses+=fee;s.profit-=fee;let total=0,rev=0,margin=0,rows=[];for(let i=0;i<GOODS.length;i++){const g=GOODS[i];let wanted=Math.max(0,Math.round(demand(s,i)+(Life.skill(s,0)?0:rng()*2-1)));let n=Math.min(s.stock[i],wanted);rows.push({i,n,wanted,before:s.stock[i],p:s.prices[i]});s.stock[i]-=n;rev+=n*s.prices[i];margin+=n*(s.prices[i]-g.cost);total+=n;}s.life.promo=false;s.cash+=rev;s.revenue+=rev;s.profit+=margin;s.salesCount+=total;if(total)s.rep=clamp(s.rep+1,0,100);s.v50.trades.unshift([s.day,rows.map(r=>[r.before,r.wanted,r.n,r.p]),fee]);s.v50.trades.length=Math.min(7,s.v50.trades.length);return {receipt:{rows,fee},...result(s,(delegated?'委托费 ¥15。':'')+(total?'经营完成：售出 '+total+' 件，收入 ¥'+rev+'，毛利 ¥'+margin+'。':'没有成交。试试调整价格、营销或等待客流改善。'))}}
case 'marketing':if(!s.open)return result(s,'请先开店。',false);err=req(1,6,Life.cost(s,50));if(err)break;s.rep=clamp(s.rep+6,0,100);s.profit-=Life.cost(s,50);s.expenses+=Life.cost(s,50);return result(s,'合规宣传完成，声誉 +6。');
case 'upgrade':if(!s.open)return result(s,'请先开店。',false);if(s.shopLevel>=5)return result(s,'店铺已达到最高等级。',false);if(s.rep<s.shopLevel*4)return result(s,'需要提升声誉至 '+s.shopLevel*4+'。',false);{let fee=Life.cost(s,250+s.shopLevel*150);err=req(2,10,fee);if(err)break;s.shopLevel++;s.profit-=fee;s.expenses+=fee;return result(s,'店铺升级到 Lv.'+s.shopLevel+'！客流提升'+(s.shopLevel<=3?'，解锁新商品。':'。'));}
case 'paper':{let fail=Curriculum.start(s,Math.floor(arg/2),arg%2,rng,req);if(fail)return result(s,fail,false);return {ok:true,quiz:s.activeQuiz}}
case 'exam':{let q=Curriculum.pool(s,arg);if(!q.length)return result(s,'暂无可练习的题目，继续学习或明天重试错题。',false);err=req(1,8);if(err)break;let latest=q.filter(x=>UNITS[x.unit].n===s.units[arg]);if(latest.length)q=latest;s.activeQuiz=q[Math.floor(rng()*q.length)].id;return {ok:true,quiz:s.activeQuiz}}
case 'review':{if(!s.wrong.length)return result(s,'错题本是空的。',false);let q=s.wrong.find(i=>s.examDay[i]!==s.day);if(q===undefined)return result(s,'今天已练习这些错题，明天再来。',false);err=req(1,5);if(err)break;s.activeQuiz=q;return {ok:true,msg:'错题复习开始。',quiz:q};}
default:return result(s,'无效操作。',false);}
return result(s,err||'无法执行。',false);}
function answer(s,i){
let q=QUESTIONS[s.activeQuiz];if(s.activeQuiz===null||!q||!Number.isInteger(i)||i<0||i>=q.opts.length)return {ok:false,msg:'没有有效题目。'};
let good=i===q.correct,freshPoint=good&&!s.mastered.includes(q.id),a=s.paper;
s.activeQuiz=null;s.attempts++;s.examDay[q.id]=s.day;
if(good){s.correct++;s.wrong=s.wrong.filter(x=>x!==q.id);if(freshPoint){s.mastered.push(q.id);s.credits=s.mastered.length;s.cash+=25}}
else if(!s.wrong.includes(q.id))s.wrong.push(q.id);
if(a){a.responses.push(i);if(a.responses.length<10){s.activeQuiz=a.ids[a.responses.length];return {ok:true,more:true}}
let score=a.ids.reduce((n,id,j)=>n+(QUESTIONS[id].correct===a.responses[j]?10:0),0);
if(!s.v50.test&&!s.scores.some(r=>r.some(m=>m>=0)))s.v50.test=[s.day,a.c,score];
s.scores[a.c][a.k]=Math.max(s.scores[a.c][a.k],score);s.paper=null;
return {...result(s,COURSES[a.c]+(a.k?'期末':'期中')+'考试成绩 '+score+' 分。'),paper:a,score}}
return {...result(s,(good?'答对了！':'答错了。')+q.why+(freshPoint?' 学分 +1，奖励 ¥25。':'')),good,q,freshPoint}}
function walkable(scene,x,y){if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||x>=22||y<0||y>=13)return false;if(scene==='park')return Park.walk(x,y);if(scene==='campus')return x>0&&x<21&&y>0&&y<12&&(y>=5&&y<=7||x===7||x===15);
if(y<7||y>11)return false;
let span=({dorm:[3,4,5,5,5],class:[3,3,4,4,4],library:[0,3,4,5,6],canteen:[0,4,5,5,5],startup:[2,3,4,6,7],shop:[1,5,6,7,8]})[scene];
return !!span&&span[y-7]>0&&Math.abs(x-11)<=span[y-7]}
function nearest(s){if(s.scene!=='campus')return PLACES.find(p=>p.id===s.scene);return PLACES.find(p=>Math.abs(s.x-p.door[0])+Math.abs(s.y-p.door[1])===0)||null;}
function path(scene,x,y,tx,ty){if(!walkable(scene,tx,ty))return [];let queue=[[x,y,[]]],seen=new Set([x+','+y]);for(let j=0;j<queue.length;j++){let [cx,cy,p]=queue[j];if(cx===tx&&cy===ty)return p;for(let [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){let nx=cx+dx,ny=cy+dy,k=nx+','+ny;if(walkable(scene,nx,ny)&&!seen.has(k)){seen.add(k);queue.push([nx,ny,[...p,[nx,ny]]]);}}}return [];}
return {result,demand,fresh,normalize,act,answer,walkable,nearest,path,clamp,log};})();
if(typeof module!=='undefined')module.exports=Engine;
