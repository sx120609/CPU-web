const Store=(()=>{
 let entered=-1,token='';
 const nick=['健康护理','日常保健','家庭套装','校园出行'],pos=[[91,140],[676,140],[91,254],[676,254]];
 const styles=[['青禾药房','#145d51','#e1f1d7'],['晚樱药房','#994c55','#ffe1d8'],['湖光药房','#345473','#cfeaed']];
 const people=['晚课前的小林','骑车来的学长','刚下课的同学','隔壁的辅导员','赶校车的同学','社团采购员'];
 const reasons=['周末运动会要用，能帮我看看吗？','我来帮室友一起采购。','准备回家，给家里带几套。','要去参加社会实践，想提前备好。'];
 function label(c,x,y,w,t,bg,fg,small=16){
  c.save();c.translate(x,y);c.shadowColor='#44270d64';c.shadowBlur=6;c.shadowOffsetY=3;c.fillStyle=bg;
  c.beginPath();c.moveTo(-w/2+14,-17);c.arcTo(w/2,-17,w/2,17,14);c.arcTo(w/2,17,-w/2,17,14);c.arcTo(-w/2,17,-w/2,-17,14);c.arcTo(-w/2,-17,w/2,-17,14);c.closePath();c.fill();c.shadowColor='transparent';c.fillStyle=fg;c.textAlign='center';c.font='bold '+small+'px "Noto Sans CJK SC",sans-serif';c.fillText(t,0,6,w-12);c.restore()
 }
 function queue(){
  let p=s.youth;
  if(p.queueDay!==s.day){p.queueDay=s.day;p.served=0;p.todayGain=0;p.orders=[]}
  return p
 }
 function order(j){
  let p=queue(),items=GOODS.map((g,i)=>Life.supply(s,i)?i:-1).filter(i=>i>=0);
  let i=p.orders[j]??items[(s.day+j)%items.length],who=(s.day*5+j*7)%6;
  return {i,who,q:1+(s.day+j*2)%3,cap:GOODS[i].price+((2*s.day+j*4)%9)-4}
 }
 function sprite(who){
    let picks=[[4,5,6,11,14,0],[4,5,6,8,14,0],[4,5,6,8,11,0],[4,5,6,8,11,14]];
    return picks[s.skin][who]
 }
 function draw(c,t,drawImg,px,py){
  let p=queue(),[name,col,tint]=styles[p.theme],left=3-p.served;
  c.fillStyle=col+'23';c.fillRect(0,0,768,512);
  if(p.theme){
   let pts=p.theme===1?['#ffd3d8','#fff2e4','#ef949a']:['#bfe1f8','#fff1bc','#91c8da'];
   for(let i=0;i<19;i++){
    let x=38+i*38,y=21+Math.sin(i*3.14/18)*27;
    c.fillStyle=pts[i%3];c.beginPath();c.moveTo(x-11,y);c.lineTo(x+10,y+2);c.lineTo(x,y+21);c.fill();
    if(i===0)continue;c.beginPath();c.moveTo(x-38,21+Math.sin((i-1)*3.14/18)*27);c.lineTo(x,y);c.strokeStyle='#eece9c';c.lineWidth=2;c.stroke()
   }
  }
  label(c,384,176,211,name+'  ·  Lv.'+s.shopLevel,col,'#fff8dd',19);
  label(c,384,240,175,left?'接待顾客  ·  '+left+' 位':'今日柜台已打烊','#fff4d4',col,17);
  const now=Motion.slow.matches?0:t;
  if(s.day+'-'+p.served!==token){entered=now;token=s.day+'-'+p.served}
  for(let j=left-1;j>=0;j--){
    let {who}=order(p.served+j),im=Art.actors[sprite(who)],x=274-j*58+Math.sin(now*.0015+j*3)*3,y=347+j*46;
    let step=Motion.slow.matches?0:Math.max(0,1-(now-entered-j*130)/840);
    x-=step*45;y+=step*36;
    if(Math.abs(px-x)<56&&Math.abs(py-y)<72)x-=54;
    drawImg(im,x,y+Math.sin(now*.002+j)*2,94+j*6,true);
    if(!j)label(c,x-58,y-89,62,'到我啦','#fffdf0',col,14)
  }
  pos.forEach(([x,y],i)=>{
   let active=Life.supply(s,i),stock=s.stock[i],hot=active&&i===productIndex;
   if(active){
    c.fillStyle='#412e25ac';c.fillRect(x-60,y+32,120,7);
    for(let k=0;k<Math.min(stock,6);k++){
      c.save();c.translate(x-55+k*19,y+14);c.fillStyle='#fffce2';c.fillRect(0,0,15,19);c.fillStyle=['#78a585','#ce8559','#709bd2','#cb9397'][i];c.fillRect(0,7,15,7);c.fillStyle='#fff';c.fillRect(6,8,2,5);c.fillRect(4,10,6,2);c.restore()
    }
   }
   label(c,x,y,156,nick[i]+' · '+(active?stock+' 件':i===3?'课程解锁':'Lv.3'),hot?col:active?'#fffdf5f7':'#493e38bd',hot?'#fff':active?col:'#f6edd5',16)
  });
  label(c,609,371,153,'布置店铺  ›',tint,col);
  if(p.branch)label(c,603,416,161,'湖畔分店  ›',col,'#fff')
 }
 function hit(x,y){
  if(!s.open){if(x>225&&x<536&&y<303){travel('startup');return true}return false}
  let shelf=pos.findIndex(([a,b])=>Math.abs(x-a)<113&&Math.abs(y-b)<55);
  if(shelf>=0){stock(shelf);return true}
  if(x>524&&y>341&&y<451){if(y>393&&s.youth.branch)branch();else decor();return true}
  if(x>212&&x<557&&y<291||x>85&&x<=337&&y<459&&y>284){counter();return true}
  return false
 }
 function tabline(){
   let p=queue();return '<div class="shoplinks">'+button('counter',icon('friends')+' 柜台 '+(3-p.served)+'/3')+button('decor',icon('shop')+' 店装')+button('branch',icon('pin')+' 分店')+'</div>'
 }
 function stock(i,from=false){
  let g=GOODS[i],ok=Life.supply(s,i);
  let back=from?button('counter','返回接待'):'';
  if(!ok)return pop(g.name,notice(i===3?'从医药商业、药剂学或中药与生药中任选一科，解锁「新供应商」后可采购。':'店铺升级到 Lv.'+(i+1)+' 后可采购。')+button('skills','查看课程能力')+button('done','返回店铺'));
  productIndex=i;render();
  pop('货架 · '+g.name,mini([['当前库存',s.stock[i]+' 件'],['进价',money(g.cost)],['可用资金',money(s.cash)]])+
    '<div class="saleQuote"><div class="lineapart"><b>每件售价</b><strong id="shelfPrice">'+money(s.prices[i])+'</strong></div><input id="shelfSlider" aria-label="货架售价" class="slider" type="range" min="'+g.cost+'" max="'+g.cost*3+'" value="'+s.prices[i]+'"><small id="shelfForecast">常规营业 · '+forecast(i)+'</small></div>'+
    (from?'':button('street','查看周边报价与试算毛利',i))+sub('补充库存')+'<div class="grid3">'+[5,10,15].map((n,k)=>button('stockUp',n+' 件<small>'+money(g.cost*n)+'</small>',i+4*k+(from?12:0))).join('')+'</div><small>采购一批消耗 1 小时、4 体力。调价即时保存。</small>'+back+button('done','回到店铺','','primary'));
  $('shelfSlider').oninput=e=>{Engine.act(s,'price',{i,value:+e.target.value});$('shelfPrice').textContent=money(s.prices[i]);$('shelfForecast').textContent='常规营业 · '+forecast(i);render()}
 }
 function counter(){
  let p=queue();if(!s.open||s.scene!=='shop')return travel('shop');
  if(p.served===3)return pop('今日柜台小结',notice('今天已接待 3 位顾客。柜台毛利 '+money(p.todayGain)+'。')+'<p>常规营业和委托店员可以继续使用。新的预约明天到店。</p>'+button('done','回到店铺','','primary'));
  let {i,q,cap,who}=order(p.served),g=GOODS[i],price=s.prices[i],cost=g.cost,available=s.stock[i]>=q;
  let offer=Math.min(price,cap),worth=q*(offer-cost);
  pop('预约柜台　'+(p.served+1)+' / 3','<div class="clientRow"><img alt="" src="'+ASSETS.actors[sprite(who)]+'"><div><small>'+people[who]+'</small><strong>'+g.name+' × '+q+'</strong><p>'+reasons[i]+' 每件预算 '+money(cap)+'。</p></div></div>'+
   mini([['库存',s.stock[i]+' 件'],['标价',money(price)],['成本',money(cost)]])+
   (available?notice('按每件 '+money(offer)+' 成交，入账 '+money(offer*q)+'，毛利 '+money(worth)+'。'+(price>cap?'本单让价，不改变货架标价。':''))+button('orderYes',price>cap?'同意让价并收款':'按标价收款',p.served,'primary'):
     notice('还差 '+(q-s.stock[i])+' 件，补货后可继续接待。'))+
   '<small>成交需 1 小时、4 体力，声誉 +1。每天另有三位预约顾客。</small>'+button('orderStock','查看货架 · 进货与调价',i)+button('orderNo','婉拒，跳过这一单',p.served)+button('done','稍后再接待'))
 }
 function serve(n,yes){
   let p=queue();if(s.scene!=='shop'||!s.open||p.served!==n||n>=3)return;
   let {i,q,cap}=order(n),g=GOODS[i],price=Math.min(cap,s.prices[i]),gain=(price-g.cost)*q;
   if(yes&&(s.stock[i]<q||!NX.spend(1,4)))return;
   if(!p.orders.length)p.orders=[0,1,2].map(k=>order(k).i);p.served++;
   if(yes){s.stock[i]-=q;s.cash+=price*q;s.revenue+=price*q;s.profit+=gain;s.salesCount+=q;s.rep=Math.min(100,s.rep+1);p.todayGain+=gain;NX.stats(s,1,0,1)}
   let note=yes?'柜台 · 售出 '+g.name+' × '+q+'，毛利 '+money(gain):'婉拒了这笔预约订单。';
   Engine.result(s,note);render();tone();
   pop(yes?'收款成功':'已婉拒',notice(note)+(yes?mini([['收款',money(price*q)],['成本',money(g.cost*q)],['毛利',money(gain)]]):'')+button('counter',p.served===3?'查看小结':'接待下一位','','primary')+button('done','回到店铺'))
 }
 function decor(){
  pop('布置店铺','<p>选择店名和配色，招牌、货架和挂旗会一起更换。换装免费。</p>'+styles.map(([n,c,t],i)=>button('theme','<span class="swatch" style="background:'+t+';color:'+c+'">'+icon('shop')+'</span><b>'+n+'</b>'+(s.youth.theme===i?'　✓':'')+'',''+i,'shopstyle')).join('')+button('branch','了解湖畔分店'))
 }
 function branch(){
  let p=s.youth,done=p.branchDay===s.day,can=s.shopLevel>=3&&s.cash>=800;
  if(!p.branch)return pop('开设湖畔分店','<img class="cover" src="'+ASSETS.park+'" alt="湖畔区">'+mini([['总店等级',s.shopLevel+' / 3'],['资金',money(s.cash)]])+
    notice('总店达到 3 级，支付 ¥800 并花 2 小时、10 体力开店。共享总店库存与标价，分店每天可营业一次，每次配送费 ¥15，消耗 1 小时、2 体力。')+
    (can?button('openBranch','支付 ¥800 并开设分店','','primary'):button('done','继续经营总店')));
  let a=estimate();
  let rows=a.ns.map((n,i)=>n?'<div class="lineapart"><span>'+GOODS[i].name+' × '+n+'</span><b>'+money(s.prices[i]*n)+'</b></div>':'').join('');
  pop('湖畔分店',mini([['累计营业',p.days+' 天'],['累计净收益',money(p.net)]])+'<small>分店净收益计入总利润，已扣开店费和配送费。</small>'+
    (done?notice('今天已完成配送，明天再来吧。'):sub('今日配货单')+(a.count?rows+notice('收入 '+money(a.rev)+'，成本 '+money(a.cost)+'，配送 ¥15。净收益 '+money(a.net)+'。')+
    button('deliver',(a.net<0?'亏损配送':'确认配送')+' · 1 小时 / 体力 −2','','primary'):notice('按当前库存与标价暂无订单，可先调价或进货。')))+button('go','回总店','shop'))
 }
 function estimate(){
   const ns=GOODS.map((g,i)=>Math.min(s.stock[i],Math.max(0,Math.round(Engine.demand(s,i)*.46/(s.life.promo?1.4:1))))),
   count=sum(ns),rev=sum(ns.map((n,i)=>n*s.prices[i])),cost=sum(ns.map((n,i)=>n*GOODS[i].cost));
   return {ns,count,rev,cost,net:rev-cost-15}
 }
 function handle(k,i){
  if(!s.open)return false;let p=s.youth;
  switch(k){
    case 'decor':decor();break;
    case 'theme':if(!styles[i])break;p.theme=i;modal.close();NX.note('店铺焕新 · '+styles[i][0]);break;
    case 'counter':counter();break;
    case 'orderStock':stock(i,true);break;
    case 'stockUp':{
      let j=i%4,k=Math.floor(i%12/4),v=Engine.act(s,'buy',j===3?9+k:j+3*k);
      if(!v.ok)return toast(v.msg),true;
      NX.after(s,'buy');stock(j,i>=12);tone();toast(v.msg);Frames.show('buy',j,v.msg);break
    }
    case 'orderYes':case 'orderNo':serve(i,k==='orderYes');break;
    case 'branch':branch();break;
    case 'openBranch':if(!p.branch&&s.shopLevel>=3&&NX.spend(2,10,800)){p.branch=true;p.net=-800;s.profit-=800;s.expenses+=800;NX.note('湖畔分店开业 · 开店费 ¥800');branch()}break;
    case 'deliver':{
     if(!p.branch||p.branchDay===s.day)break;let q=estimate();if(!q.count||!NX.spend(1,2,15))break;
     p.days++;p.net+=q.net;p.branchDay=s.day;s.stock=s.stock.map((a,i)=>a-q.ns[i]);s.revenue+=q.rev;s.salesCount+=q.count;s.expenses+=15;s.cash+=q.rev;s.profit+=q.net;
     Engine.result(s,'湖畔分店售出 '+q.count+' 件，净收益 '+money(q.net));render();tone();branch();Frames.play(['湖畔分店','已送出 '+q.count+' 件商品。',44]);break
    }
    default:return false
  }
  return true
 }
 return {draw,hit,tabline,handle,stock}
})();
