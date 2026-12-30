const Park=(()=>{
 const spots=['药大地铁站','田径场','湖心桥','体育馆'],illustrations=['去市区做一班短期实习','参加运动训练，提升健康','在湖边走一圈舒缓压力','帮助社区开展志愿活动'];
 const doors=[[6,5],[16,5],[6,7],[16,7]],icons=['diary','energy','sprout','friends'],events=['百团游园会','校园运动会','校庆志愿日','迎新灯会'];
 const back=new Image();back.src=ASSETS.park;
 const eventDay=()=>s.day%3===0||s.day===1,festival=()=>events[Math.floor(s.day/3)%4];
 function walk(x,y){return x>0&&x<21&&y>0&&y<12&&(y>=5&&y<=7||x===11)}
 function near(){return doors.findIndex(([x,y])=>s.x===x&&s.y===y)}
 const laneY=[0,51,95,135,181,239,254,270,326,384,436,488];
 function xy(x,y){const i=Math.floor(y);return [384+(x-11)*36,laneY[i]+((laneY[i+1]??laneY[i])-laneY[i])*(y-i)]}
 function friend(i,h){const hours=[[0,2,-1,3],[3,-1,0,2],[-1,3,2,0]],idx=h<11?0:h<14?1:h<18?2:3;return hours[i][idx]}
 function whereabouts(i){return spots[friend(i,s.hour)]||'教学区广场'}
 function draw(cv,a,v,t){
  let d=cv.getContext('2d');d.save();if(v.baked!=null)d.scale(2,2);else d.scale(cv.width/768,cv.height/512);
  if(!back.naturalWidth){d.fillStyle='#d9e5ce';d.fillRect(0,0,768,512);d.restore();return}
  if(!v.baked){d.drawImage(Art.Avenue.lake(seasonOf(a)),0,0,768,512);Art.Avenue.paint(d,a,true)}
  let night=a.hour>=18,w=a.weather;
  if(!v.baked){  d.fillStyle=night?'#14234391':a.hour>=16?'#ff984333':w===1?'#34578049':w===2?'#42537526':'#0000';d.fillRect(0,0,768,512);}
  
  if(night&&!v.baked)for(let [x,y] of [[57,177],[329,184],[431,167],[696,201],[329,347],[437,403],[423,42]]){
   let g=d.createRadialGradient(x,y,1,x,y,43);g.addColorStop(0,'#fff5b6');g.addColorStop(.21,'#ffbc5b7d');g.addColorStop(1,'#ffa23200');d.fillStyle=g;d.fillRect(x-43,y-43,86,86)
  }
  d.strokeStyle='#fffff995';d.lineWidth=1.4;for(let i=0;i<13;i++){let x=121+(i*57)%167,y=435+(i*17)%50,q=t/630+i;d.beginPath();d.moveTo(x+7*Math.sin(q),y);d.lineTo(x+13+Math.sin(q+.8)*10,y);d.stroke()}
  function lakeLabel410(d,x,y,z,green){d.font='bold 17px "Microsoft YaHei",sans-serif';let dx=d.measureText(z).width/2;d.lineWidth=32;d.lineCap='round';d.strokeStyle=green?'#145747':'#fffdf2f7';d.shadowColor='#412c1650';d.shadowBlur=7;d.beginPath();d.moveTo(x-dx,y);d.lineTo(x+dx,y);d.stroke();d.shadowBlur=0;d.fillStyle=green?'#fffce2':'#233c31';d.textAlign='center';d.fillText(z,x,y+6)}
  function label(x,y,z,green){if(off42(v,x,98))return;
   Plaques410.paint(d,'l'+z+green,x,y,(b,i,j)=>lakeLabel410(b,i,j,z,green))
  }
  Breeze.ground(d,a,t,true,v);Breeze.alive(d,a,t,true,v.localX??xy(v.x,v.y)[0],v);if(!a.shot)spots.forEach((z,i)=>label(i%2?588:193,i<2?126:381,z,a.scene===s.scene&&near()===i));
  let [x,y]=v.localX==null?xy(v.x,v.y):[v.localX,v.localY];
  function hero(im,c,b,h,mirror){if(off42(v,c,54))return;
   if(!im||!im.naturalWidth)return;
   let w=im.naturalWidth*h/im.naturalHeight;
   d.save();d.translate(c,b);if(mirror)d.scale(-1,1);
   d.fillStyle='#48342055';d.beginPath();d.ellipse(0,0,w*.46,h*.065,0,0,Math.PI*2);d.fill();d.drawImage(im,-w/2,-h,w,h);d.restore()
  }
  for(let i=0;i<3;i++){
   let j=friend(i,a.hour);if(j<0||a.days40?.together===i&&!a.plus.bike)continue;let [u,b]=xy(...doors[j]),r=u+(j%2?45:-45)+Math.sin(t/2700+i)*21;
   if(Math.abs(x-r)>29||Math.abs(b-y)>50)hero(Art.actors[i+4],r,b+Math.sin(t/400+i),52,i===2)
  }
  if(v.target){let [tx,ty]=xy(...v.target);d.fillStyle='#fffbd4cf';d.beginPath();d.ellipse(tx,ty,13,5,0,0,7);d.fill()}
  if(!v.ghost){let h=76;let p=v.dir==='up'?2:['left','right'].includes(v.dir)?1:0;
  let shelter=Breeze.rain(a)&&!a.plus.bike;if(!a.shot){d.save();if(shelter)d.translate(0,-26);d.fillStyle='#ffcf69';d.beginPath();d.moveTo(x,y-h-7);d.lineTo(x-8,y-h-17);d.lineTo(x+8,y-h-17);d.fill();
  d.restore()}Motion.actor(d,a,x,y,h,v,t);Breeze.friend(d,a,v,x,y,t);if(shelter)Breeze.cover(d,x+(v.dir==="left"?-18:18),y-h+1,t,v.dir==="left")}
  if(!v.baked&&(seasonOf(a)!==1||night||w===1))Art.air(d,a,t+4150);
  d.restore()
 }
 function click(x,y){
  for(let i=0;i<3;i++){
   let j=friend(i,s.hour);if(j<0||s.days40?.together===i&&!s.plus.bike)continue;let [u,b]=xy(...doors[j]),r=u+(j%2?45:-45)+Math.sin(performance.now()/2700+i)*21;
   if(Math.abs(r-x)<15&&y>b-53&&y<b+3)return Story.peer(i)
  }
  if(x>356&&x<412){let ty=6;for(let i=1;i<12;i++)if(Math.abs(y-xy(11,i)[1])<Math.abs(y-xy(11,ty)[1]))ty=i;return navigate(11,ty)}
  if(y>=229&&y<=279)return navigate(NX.clamp(11+Math.round((x-384)/36),1,20),6);
  visit((x<384?0:1)+(y<230?0:2))
 }
 function visit(j){
  if(modal.open)modal.close();
  if(j<0)return World.moveTo(false,[11,6]);
  if(s.scene!=='park')return World.moveTo(true,j);
  navigate(...doors[j],'out'+j)
 }
 const charges=['3 小时 · 体力 −18','1 小时 · 体力 −10','1 小时 · 不耗体力','2 小时 · 体力 −12'];
 const reward=i=>['实习补贴 ¥135 · 计入职业经历','健康 +12 · 心情 +6 · 压力 −10','心情 +12 · 压力 −16 · 体力 +'+(s.plus.mood>=90?18:12),'服务次数 +1 · 声誉 +4 · 心情 +8'][i];
 function open(i){
  let ready=s.plus.placeDay[i]!==s.day;
  pop(spots[i],'<div class="corner" style="background-position:'+(i%2?100:0)+'% '+(i<2?0:100)+'%;background-image:url('+ASSETS.park+')"></div><h2>'+illustrations[i]+'</h2><p>'+reward(i)+'</p>'+notice(ready?charges[i]:'今天已参加，明天可以再来。')+
   (ready?button('explore','参加活动',i,'primary'):'')+[0,1,2].map(k=>friend(k,s.hour)===i?button('peer','和'+Life.peers[k]+'聊聊天',k):'').join('')+(eventDay()&&i===1&&s.plus.festival!==s.day?button('fest',festival()):'')+button('done','回到湖畔区'))
 }
 function act(i){
  let p=s.plus;if(s.scene!=='park'||p.placeDay[i]===s.day||!NX.spend([3,1,1,2][i],[18,10,0,12][i]))return;
  let earned=reward(i);p.placeDay[i]=s.day;p.visits[i]++;s.youth.visits|=1<<(6+i);
  if(i===0){p.work++;s.cash+=135;NX.stats(s,0,0,4)}
  if(i===1)NX.stats(s,6,12,-10);
  if(i===2){s.energy=Math.min(100,s.energy+(p.mood>=90?18:12));NX.stats(s,12,0,-16)}
  if(i===3){p.vol++;s.rep=Math.min(100,s.rep+4);NX.stats(s,8,0,-2)}
  NX.note(spots[i]+' · '+earned);pop('今日足迹 · '+spots[i],notice(earned)+button('road','查看学年进度')+button('done','继续散步','','primary'));Frames.play([spots[i],illustrations[i],13+i])
 }
 function fest(){
  if(!eventDay()||s.plus.festival===s.day)return toast('本次校园活动已结束。');
  let n=Math.floor(s.day/3)%4;
  pop(festival(),'<img class="cover" alt="" src="'+ASSETS.chapters[n]+'"><p>'+['和乔乔一起搭招新摊，替新同学画一张校园地图。','和阿程跑完最后一棒，你们班拿到了一枚接力赛奖牌。','接待回校的老校友，听他们说过去的药大。','用纸灯拼出一片星空，拍一张照片留念。'][n]+'</p>'+notice('2 小时 · 体力 −8　心情 +10、声誉 +3'+(n===2?'，志愿次数 +1':''))+button('festgo','加入活动','','primary'))
 }
 function panel(){return Play42.ribbon()+Muse.card()+Five.postLink()+'<div class="mTrip">'+button('walkAcross','步行回教学区')+button('zone','乘校车回教学区')+'</div>'+(eventDay()&&s.plus.festival!==s.day?button('fest','今日限定 · '+festival()+'　›','','letterhead'):'')+
 spots.map((z,i)=>action('trip',z,illustrations[i],s.plus.placeDay[i]===s.day?'今天已参加':charges[i],i,icons[i])).join('')+
 (s.youth.branch?button('branch','经营湖畔分店','','whole'):'')+sub('同学在哪里')+Life.peers.map((p,i)=>button('peer',p+' · '+whereabouts(i),i,'goalLine')).join('')}
 function handle(k,i){
  if(k==='trip')visit(i);
  else if(k==='explore')act(i);
  else if(k==='zone')Frames.bus(s.scene==='park'?'campus':'park');
  else if(k==='fest')fest();
  else if(k==='festgo'){
   if(s.plus.festival!==s.day&&eventDay()&&NX.spend(2,8)){
    s.plus.festival=s.day;NX.stats(s,10,0,-5);s.rep=Math.min(100,s.rep+3);
    if(Math.floor(s.day/3)%4===2)s.plus.vol++;
    NX.note('参加'+festival()+' · 声誉 +3');modal.close();toast('活动完成，已记入校园日记。');Frames.play(['校园活动',festival(),[33,14,25,ASSETS.chapters[3]][Math.floor(s.day/3)%4]])
   }
  }else return false;
  return true
 }
 return {back,xy,panel,click,visit,open,near,draw,walk,whereabouts,friend,handle,spots,eventDay,festival}
})();
