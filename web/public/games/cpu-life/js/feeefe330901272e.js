const Cast=(()=>{
 const jobs=['经管学姐','室友','社团干事'];
 const notes=['上课坐第一排，书里夹着进货小票。最喜欢做的事是拉着你去小店看货架。','闹钟一响就说“再睡五分钟”，但你要上台讲题时，他总是第一个举手当听众。','背包里常年放着星图和一卷胶带。社团招新摊位的招牌被风吹跑过一次，她就记住了。'];
 const titles=['初春来信','雨后青绿','藤花满廊','晴空万里'];
 const lines=['开学第一天，把校园的每条路都走一遍吧。','等课上完了，骑车去湖边兜一圈。','我想在图书馆找个靠窗的座位。','从今天开始，这里就是我们的校园了。'];
 function art(k,extra=''){
   return '<i aria-hidden="true" class="acArt '+(k<4?'acHero':'acFriend')+' ac'+k+' '+extra+'"></i>'
 }
 function custom(i,look){return look&&(look.fit!==i||look.dye!==0||look.spec!==0||look.tone!==0||Face40.on(look))}
 function head(k){
   return '<i class="acBadge tint'+k+'" aria-hidden="true">'+art(k)+'</i>'
 }
 function face(i){
   return head(i+4)
 }
 function guide(){
   return art(4,'acGuide')
 }
 function player(){
   return LiveFace.icon(s)
 }
 function portrait(i,title,caption,img,night=false,bond=false){
   const points=s.life.bond[i];
   return '<div class="acScene acPeer'+i+(night?' acNight':'')+'" style="background-image:url('+img+')"><div class="acGlass"></div>'+
   (night?'<i class="acMeteor"></i>':'<i class="acLight"></i>')+
   art(i+4,'acLarge')+'<div class="acCopy"><small>'+caption+'</small><strong>'+title+'</strong>'+
   (bond?'<div class="acMeter"><span>好感 '+points+' / 10</span><div><i style="width:'+points*10+'%"></i></div></div>':'')+'</div></div>'
 }
 function meet(i){
   let bg=[ASSETS.rooms[5],ASSETS.rooms[0],ASSETS.park][i];
   return portrait(i,Life.peers[i],jobs[i],bg,i===2&&s.hour>=18,true)
 }
 function album(k){
   if(k<0||k>6||!Number.isInteger(k))k=s.skin;
   let mine=k===s.skin,j=k-4,peer=j>=0,who=peer?Life.peers[j]:Wardrobe.shapes[k],tag=peer?jobs[j]+'　·　好感 '+s.life.bond[j]+'/10':'初始造型　·　'+Wardrobe.clothes[k];
   let bg=[ASSETS.seasons[0],ASSETS.park,ASSETS.rooms[2],ASSETS.gate,ASSETS.rooms[5],ASSETS.rooms[0],ASSETS.park][k];
   let tabs=Array.from({length:7},(_,n)=>'<button data-cmd="cast" data-arg="'+n+'" aria-pressed="'+(k===n)+'" aria-label="'+(n<4?Wardrobe.shapes[n]:Life.peers[n-4])+'">'+head(n)+'</button>').join('');
   let links=peer?'<div class="pairs">'+button('thread','给'+who+'发消息',j)+button('peer','和'+who+'见面',j,'primary')+'</div>'+Youth.history(j):button('look','去试衣间换造型','','primary');
   pop('人物画册　·　'+(k+1)+' / 7','<section class="acCard tint'+k+'" style="background-image:url('+bg+')"><div class="acHaze"></div>'+
    '<div class="acIndex">'+(peer?'校园好友':'新生报到')+'　/　0'+(k+1)+'</div>'+(mine?'<canvas width="840" height="840" id="card410" aria-label="我的动态形象"></canvas>':art(k,'acFocus'))+'<div class="acSignature"><b>'+(mine?escapeText(s.nickname||who):who)+'</b><small>'+(mine?'我的形象　·　'+Wardrobe.clothes[s.style.fit]:tag)+'</small></div></section>'+
    (mine?'<div class="castSwitch"><button id="swap410">看特写</button><button id="pose410">换表情</button><button id="snap43">拍纪念照</button></div>':'')+'<div class="acPicker">'+tabs+'</div>'+Diary40.sheet(k)+'<p class="acStory">'+(peer?notes[j]:'「'+titles[k]+'」　'+lines[k])+'</p>'+links+button('done','合上画册'));
   if(mine)LiveFace.album(k,art(k,'acFocus'),who,tag);
 }
 function link(){return button('cast',icon('album')+'　人物画册 · 拍纪念照',s.skin,'artbtn whole')}
 return {art,custom,guide,face,player,portrait,meet,album,link}
})();

const Wardrobe=(()=>{
 const shapes=['高马尾','棒球帽','短发圆镜','蓬松短发'],clothes=['珊瑚外套','薄荷卫衣','丁香针织','藏青棒球服','校庆纪念衫','实验白袍','海盐学院','暖冬围巾','毕业礼服'];
 const paint=['#ffcda5','#ebae81','#c38359','#905037'],dye=['#473132','#8d5241','#262632','#965566'];
 const cache=new Map();
 const anchors=[[[55,110],[83,106],[54,117]],[[61,100],[83,103],[59,99]],[[70,103],[79,101],[66,105]],[[58,96],[69,96],[56,94]]];
 const cut=[
 [[17,99,35,108,48,112,61,112,74,109,90,117,95,134,119,134],[32,91,41,106,68,106,72,111,94,104,119,100,126,135,182,138],[0,115,29,109,41,127,43,139,73,139,77,116,94,107,110,110]],
 [[0,81,23,90,39,96,48,101,78,101,97,93,117,82],[0,80,38,85,54,102,73,104,93,102,136,95],[0,84,21,92,38,99,80,99,103,92,117,85]],
 [[0,110,39,111,51,102,64,103,86,102,107,108,133,103],[0,92,42,91,58,101,83,101,94,106,116,112,160,112],[0,100,27,109,96,109,133,100]],
 [[0,75,25,85,44,96,63,97,85,92,109,82,116,77],[0,76,30,86,43,96,59,96,71,99,118,94],[0,79,20,87,43,96,77,96,109,79]]
 ];
 const eyes=[[39,71,80,16,52,73],[47,79,70,16,57,70],[55,90,69,17,56,68],[43,75,67,16,45,66]];
 function canvas(w,h){let c=document.createElement('canvas');c.width=w;c.height=h;return c}
 function shade(im,face,body,part,pose,style){
  const c=canvas(im.naturalWidth,im.naturalHeight),d=c.getContext('2d',{willReadFrequently:true});
  d.drawImage(im,0,0);let data=d.getImageData(0,0,c.width,c.height),p=data.data;
  for(let j=0;j<p.length;j+=4){
   if(!p[j+3])continue;
   let r=p[j],g=p[j+1],b=p[j+2],x=(j/4%c.width)/2,y=Math.floor(j/4/c.width)/2;
   let skin=r>120&&r-g>16&&g-b>7&&r-b>35&&g>62;
   if(part===1&&((body===0&&y<203&&pose!==1)||(body===0&&pose===1&&y<184&&x>32)||(body===3&&y<184)||(body===2&&y>124&&y<166&&x>50&&x<78)))skin=false;
   if(skin&&style.tone){let [a,u,v]=[[1,1,1],[.91,.831,.763],[.76,.63,.56],[.59,.43,.38]][style.tone];p[j]=r*a;p[j+1]=g*u;p[j+2]=b*v}
   else if(part===0&&style.dye&&g<145&&r<177&&r>=g-1&&g<=b+22&&!(face===1&&y<49)){
    let f=[null,[34,13,1],[-15,-10,0],[33,4,20]][style.dye],w=Math.min(1,Math.max(0,(g-17)/40));
    for(let k=0;k<3;k++)p[j+k]+=f[k]*w
   }else if(part===1&&style.fit>4&&y>94&&y<175&&(!skin||b>r)){
    let l=.34*r+.46*g+.2*b;
    if(b>r||g>r||l>155&&!(r>b+61)){
     let target=[[223,237,242],[56,112,153],[130,56,49],[38,38,55]][style.fit-5],n=Math.max(.19,Math.min(1.15,(l-18)/54)),light=l>150;
     if(light)n=.83+(l-165)/215;
     if(light&&style.fit===6)target=[218,242,249];
     if(light&&style.fit===7)target=[202,143,89];
     if(l<34)n=.24;
     for(let i=0;i<3;i++)p[j+i]=target[i]*n
    }
   }else if(part===1&&style.fit===4&&y<182&&y>93&&b>=r&&b>g){
    let lum=.4*r+.6*g;p[j]=lum*.62;p[j+1]=lum*1.55;p[j+2]=lum*1.34
   }
  }
  d.putImageData(data,0,0);return c
 }
 function draw(s,pose=0){
  let face=s.skin,style=s.style||{fit:face,tone:0,dye:0,spec:0},body=style.fit>=4?3:style.fit;
  let key=[face,style.fit,style.tone,style.dye,style.spec,pose,...Face40.pack(style)].join('-');
  if(cache.has(key))return cache.get(key);
  let h=Art.actors[skins[face][pose]],b=Art.actors[skins[body][pose]];
  if(!h.naturalWidth||!b.naturalWidth)return h;
  let [bx,by]=anchors[body][pose],[hx,hy]=anchors[face][pose],scale=body===3?1.1:1;
  const c=canvas(428,656),d=c.getContext('2d',{willReadFrequently:true});d.scale(2,2);
  const CX=107,CY=133;
  d.imageSmoothingQuality='high';
  if(face===body&&style.fit<4&&!style.tone&&!style.dye){
   d.drawImage(h,CX-hx*scale,CY-hy*scale,h.naturalWidth*scale/2,h.naturalHeight*scale/2);
  }else{
   const torso=shade(b,face,body,1,pose,style),head=shade(h,face,body,0,pose,style);
   d.save();d.translate(CX,CY);d.scale(scale,scale);d.translate(-bx,-by);
   if(body===0){
     d.beginPath();
     if(pose===1){d.moveTo(0,by);d.lineTo(bx+12,by);d.lineTo(bx+36,by+18);d.lineTo(bx+55,by+24);d.lineTo(bx+65,by+45)}
     else{d.moveTo(0,by);d.lineTo(bx+9,by);d.lineTo(bx+26,by+10);d.lineTo(bx+43,by+33)}
     d.lineTo(210,by+51);d.lineTo(210,310);d.lineTo(0,310);d.closePath();d.clip()
   }
   if(body===2){d.beginPath();d.moveTo(bx-26,by);d.lineTo(bx+17,by);d.lineTo(bx+36,by+18);d.lineTo(200,by+18);d.lineTo(200,300);d.lineTo(0,300);d.lineTo(0,by+18);d.lineTo(bx-36,by+18);d.closePath();d.clip()}
   let start=by+([2,3,6,3][body]);
   d.drawImage(torso,0,start*2,torso.width,torso.height-start*2,0,start,torso.width/2,torso.height/2-start);d.restore();
   d.save();d.translate(CX,CY);const neck=d.createLinearGradient(0,-4,0,12);neck.addColorStop(0,['#ba7959','#995945','#7d4f35','#552f21'][style.tone]);neck.addColorStop(.91,paint[style.tone]);d.fillStyle=neck;
   d.beginPath();d.ellipse(0,2,11,10,0,0,Math.PI*2);d.fill();d.restore();
   let poly=cut[face][pose];d.save();d.translate(CX-hx,CY-hy);d.beginPath();d.moveTo(0,0);
   for(let i=0;i<poly.length;i+=2)d.lineTo(poly[i],poly[i+1]);d.lineTo(head.width/2,poly[poly.length-1]);d.lineTo(head.width/2,0);d.clip();d.drawImage(head,0,0,head.width/2,head.height/2);d.restore();
  }
  if(style.fit>=5){
   let f=style.fit;
   d.save();d.translate(CX,CY);d.lineCap='round';d.lineJoin='round';
   function fabric(p,col,edge='#413b46',lw=1.25){
    let a=new Path2D(p);
    if(col){d.fillStyle=col;d.fill(a)}
    if(edge){d.strokeStyle=edge;d.lineWidth=lw;d.stroke(a)}
   }
   if(f===7){
    fabric('M-18 12L-27 48L-10 52L-4 18Z','#a62b29','#6a2333');
    fabric('M-26 40L-10 44M-24 35L-9 39',null,'#f7cb83',2);
    fabric('M-22 0Q1 9 22 0L26 13Q0 24 -24 13Z','#c43435','#832134');
    fabric('M-21 7Q0 16 24 6M-7 5L-10 16M15 3L12 15',null,'#efaf5b',2)
   }else if(pose!==1){
    if(f===5||f===8){
     const main=f===5?'#eff7ff':'#2f3042',edge=f===5?'#5f768a':'#171623';
     fabric('M-32 70L-36 103L-4 106L0 97L5 106L35 101L31 71Z',main,edge);
     fabric('M-24 75L-31 98M-15 74L-14 103M19 74L23 100M0 76L0 99',null,f===5?'#bfd0da':'#48495e',2)
    }
    if(!pose){
     if(f===5){
      fabric('M-12 3L0 36L12 3L22 11L15 17L20 20L0 48L-20 19L-14 16L-20 8Z','#fff','#839bb1');
      fabric('M-6 8L7 8L3 15L6 24L0 36L-5 24L-3 16Z','#348777','#1b4051');
      fabric('M12 33H26V43L20 46L12 43Z','#f8faff','#90a6b6');fabric('M18 35V27M23 35V29',null,'#236f69',2.3);
      fabric('M0 48L0 85',null,'#92aabf',1.4)
     }else{
      const g=f===6;fabric('M-24 4L0 21L24 3L27 14L0 37L-26 14Z',g?'#204977':'#6f344b');
      fabric('M-23 9L0 28L24 9M-24 14L0 34L24 14',null,g?'#fffdea':'#ffd789',2);
      if(g)fabric('M-13 21L0 26L12 21L10 33L2 31L6 47L0 41L-7 47L-3 31L-12 34Z','#b63442','#79253d')
     }
    }else if(f===5)fabric('M-9 8L-3 35L-14 26Z','#fff','#718099')
   }
   d.restore()
  }

  if(style.fit===4&&pose!==1){
    d.save();d.translate(CX+(pose===0?14:0),CY+(pose===0?25:41));d.fillStyle='#fbdf95';d.strokeStyle='#986526';d.lineWidth=1.4;d.beginPath();d.arc(0,0,pose?11:6,0,7);d.fill();d.stroke();d.fillStyle='#115047';d.textAlign='center';d.font='bold '+(pose?9:6)+'px sans-serif';d.fillText(pose?'CPU':'药',0,pose?3:2);d.restore()
  }
  Face40.adjust(d,pose,face,style,eyes[face],anchors[face][pose]);
  if(style.spec&&pose<2){
    let [x1,x2,y,r,xs,ys]=eyes[face],sc=face===3&&body===3&&style.fit<4&&!style.tone&&!style.dye?1.1:1;
    d.save();d.translate(CX,CY);d.scale(sc,sc);d.translate(-hx,-hy);
    d.strokeStyle=style.spec===1?'#342635':'#d4a54c';d.fillStyle='rgba(196,234,248,.10)';d.lineWidth=2.6;
    if(!pose){d.beginPath();d.moveTo(x1+r-1,y-3);d.quadraticCurveTo((x1+x2)/2,y-6,x2-r+1,y-3);d.stroke();
    for(let x of [x1,x2]){d.beginPath();d.ellipse(x,y,r-2,14,0,0,Math.PI*2);d.fill();d.stroke()}}
    else{d.beginPath();d.ellipse(xs,ys,8,14,0,0,Math.PI*2);d.fill();d.stroke();d.beginPath();d.moveTo(xs+8,ys-3);d.lineTo(xs+32,ys-1);d.stroke()}
    d.restore()
  }
  let data=d.getImageData(0,0,c.width,c.height).data,l=214,t=328,r=0,end=0;
  for(let i=3;i<data.length;i+=4)if(data[i]>12){let n=(i-3)/4,x=(n%428)>>1,y=Math.floor(n/856);l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);end=Math.max(end,y)}
  if(!r)return h;
  let out=canvas(r-l+1,end-t+1),hd=out.hd=canvas(out.width*2,out.height*2);
  hd.getContext('2d').drawImage(c,-l*2,-t*2);out.getContext('2d').drawImage(hd,0,0,out.width,out.height);
  const q=face===3&&body===3&&style.fit<4&&!style.tone&&!style.dye?1.1:1;
  let [xA,xB,yA,,xs,ys]=eyes[face];
  out.center=[CX+((pose?xs:(xA+xB)*.5)-hx)*q-l,CY+((pose?ys:yA)-hy)*q-t,q];
  if(pose===0){
   let [x1,x2,y]=eyes[face],sc=face===3&&body===3&&style.fit<4&&!style.tone&&!style.dye?1.1:1;
   out.blink=[x1,x2].map((x,j)=>[CX+(x-hx+(style.space||0)*(j?.8:-.8))*sc-l,CY+(y-hy)*sc-t,8.8*sc*(1+.062*(style.eye||0))])
  }
  out.naturalWidth=out.width;out.naturalHeight=out.height;
  if(cache.size>23)cache.delete(cache.keys().next().value);cache.set(key,out);return out
 }
 function url(s){let o=draw(s);if(o.src)return o.src;if(!o.link)o.link=o.toDataURL();return o.link}
 return {shapes,paint,dye,clothes,draw,url}
})();
let dress=null,turn=0;
function chooseStyle(i){
 chosen=i;dress={fit:i,tone:0,spec:0,dye:0};turn=0;updateDress()
}
function drawCloseup(c,id,outfit,view,anim={}){
 const {full=false,icon=false,feel=0,joy=0,blink=0,breath=0,talk=0}=anim;
 const pose=full?view:view?1:0,im=Wardrobe.draw({skin:id,style:outfit},pose);
 if(!im.hd)return;
 const d=c.getContext('2d'),W=c.width,H=c.height,w=im.width,h=im.height;
 const [ex,ey,q]=im.center,side=pose===1,turned=!full&&view===1;
 d.setTransform(1,0,0,1,0,0);d.clearRect(0,0,W,H);d.imageSmoothingEnabled=true;d.imageSmoothingQuality='high';
 const focusX=side?ex+[38,26,28,27][id]*q:ex,wide=side?[175,149,148,140][id]:[150,134,141,132][id];
 const span=(icon?[122,117,122,114][id]:wide)*q;
 const scale=full?Math.min((W-4)/w,H*.969/h):W/span;
 const cx=full?w/2:focusX,cy=full?h:ey,baseline=full?H*.986:H*(icon?.604:.567);
 d.save();d.translate(W*.5,baseline+scale*(breath*(full?.28:.63)-joy*1.75+(feel===3?1:0)));
 d.scale(turned?-scale:scale,scale);
 if(feel===3)d.rotate(-.043);else if(feel===4||joy>.15)d.rotate(.028+.015*joy);
 if(full)d.scale(1,1+breath*.0023);
 d.translate(-cx,-cy);d.drawImage(im.hd,0,0,w,h);
 if(!pose){
  const mood=feel===2||joy>.5,flush=feel===3?.5:mood?.23:feel===4?.14:0;
  if(flush)for(let sign of [-1,1]){
    d.save();d.translate(ex+sign*23*q,ey+11*q);d.scale(q,q*.56);
    const g=d.createRadialGradient(0,0,0,0,0,12);g.addColorStop(0,'rgba(247,107,107,'+flush+')');g.addColorStop(1,'rgba(253,113,109,0)');d.fillStyle=g;d.fillRect(-13,-13,26,26);d.restore()
  }
  if(mood||feel===4||blink>.24){
   for(let [i,[x,y,r]] of im.blink.entries()){
    if(!mood&&!(i===1&&feel===4)&&blink<=.24)continue;
    d.save();d.translate(x,y-(id===2&&i===1?2:0));d.scale(q,q);r/=q;
    d.globalAlpha=mood||i===1&&feel===4?1:Math.min(1,(blink-.24)*2.7);
    const ink=['#ffd8b9','#eeb58a','#c88c66','#9c6448'][outfit.tone||0],g=d.createRadialGradient(0,0,r*.95,0,0,r*1.28);
    g.addColorStop(0,ink);g.addColorStop(1,ink+'00');d.fillStyle=g;d.beginPath();d.ellipse(0,0,r*1.13,r*1.19,0,0,7);d.fill();
    d.lineCap='round';d.lineWidth=1.7;d.strokeStyle='#4f2d23';d.beginPath();d.moveTo(-r*.75,1);d.quadraticCurveTo(0,mood||feel===4?-r*.66:r*.63,r*.75,1);d.stroke();d.restore()
   }
  }
  if(feel===1||mood||talk>.18){
   d.save();d.translate(ex,ey+q*[18,16,16,16][id]);d.scale(q,q);
   d.fillStyle='#753d34';d.beginPath();d.ellipse(0,.65,mood?9.8:feel===1?3.6:3.3,mood?3.65:feel===1?4:talk*2.8,0,0,7);d.fill();d.clip();
   d.fillStyle='#e9968e';d.beginPath();d.ellipse(0,3.7,6.5,2.7,0,0,7);d.fill();d.restore()
  }
 }
 d.restore()
}

const LiveFace=(()=>{
 let prev='',hash='',loop=0,last=0,tap=0,now=null,cache='';
 const code=a=>[a.skin,a.style.fit,a.style.dye,a.style.tone,a.style.spec,...Face40.pack(a.style)].join('/');
 function icon(a){
   if(!Art.actors[skins[a.skin][0]].naturalWidth||!Art.actors[skins[a.style.fit>=4?3:a.style.fit][0]].naturalWidth)return Cast.art(a.skin);
   let k=code(a);if(hash!==k){
    let cv=document.createElement('canvas');cv.width=cv.height=164;drawCloseup(cv,a.skin,a.style,0,{icon:true});
    cache='<img class="my410" alt="" src="'+cv.toDataURL()+'">';hash=k
   }
   return cache
 }
 function profile(){let k=code(s);if(prev!==k||!$('profile').firstChild){$('profile').innerHTML=(Cast.player());prev=k}}
 function animate(t){
  loop=0;let n=now;
  if(!n||!modal.open||!n.canvas.isConnected||n.canvas.hidden||document.hidden||Motion.slow.matches)return;
  if(t-last>=54){
    const m=(t+740)%4110,blink=Math.max(0,1-Math.abs(m-2170)/134,1-Math.abs(m-2525)/105);
    const joy=t<tap?Math.min(1,(tap-t)/250):0;
    if(blink||n.was||joy||t<n.until||t-last>(n.full?126:112)){
     const speak=t<n.until?Math.max(0,Math.sin((t-n.since)/67))**1.6:0; drawCloseup(n.canvas,n.id,n.outfit,n.view,{blink,breath:Math.sin(t/780),look:Math.sin(t/1670+.5),joy,feel:n.feel,full:n.full,sway:t/560,talk:speak});n.was=blink||joy||speak;last=t
    }
  }
  loop=requestAnimationFrame(animate)
 }
 function cheer(){
   if(!now)return;if(now.canvas.id==='card410'&&$('pose410'))return $('pose410').click();tap=performance.now()+1420;
   if(Motion.slow.matches){let n=now;drawCloseup(n.canvas,n.id,n.outfit,n.view,{joy:1,full:n.full});setTimeout(()=>{if(n===now)drawCloseup(n.canvas,n.id,n.outfit,n.view,{feel:n.feel,full:n.full})},1200)}
 }
 function paint(canvas,id,outfit,view=0,feel=0){
  const full=canvas.classList.contains('full43'),since=performance.now(),until=canvas.id==='self42'||canvas.classList.contains('selfFace42')?since+1490:0;now={canvas,id,outfit,view,feel,full,since,until};tap=0;canvas.onclick=cheer;canvas.title='点一下，笑一笑';drawCloseup(canvas,id,outfit,view,{feel,full});
  if(!loop)loop=requestAnimationFrame(animate)
 }
 function album(id,orig,who,tag){
   const c=$('card410'),box=c.parentNode;let live=true;
   c.insertAdjacentHTML('beforebegin',orig);const art=c.previousElementSibling;art.style.display='none';
   const h=box.querySelector('.acSignature b'),sub=box.querySelector('.acSignature small'),name=h.textContent,what=sub.textContent;
   const season=seasonOf(s),names=['春日','盛夏','金秋','初雪'],moods=['浅笑','眨眼','开怀','害羞','惊喜'],poses=[0,4,2,3,1];
   let mode=0,mood=0;
   function show(){
    const full=mode===0;live=mode!==2;c.hidden=!live;art.style.display=live?'none':'';
    c.classList.toggle('full43',full);box.classList.toggle('portrait43',full);
    const label=box.querySelector('.acIndex');
    label.textContent=live?names[season]+'　·　'+moods[mood]:'新生报到　/　0'+(id+1);
    box.style.backgroundImage='url('+(live?ASSETS.seasons[season]:[ASSETS.seasons[0],ASSETS.park,ASSETS.rooms[2],ASSETS.gate][id])+')';
    h.textContent=live?name:who;sub.textContent=live?(full?Wardrobe.clothes[s.style.fit]:what):tag;
    $('swap410').textContent=['看特写','初始立绘','看全身'][mode];
    $('pose410').hidden=$('snap43').hidden=!live;
    if(live){
     const w=full?512:840;if(c.width!==w){c.width=w;c.height=full?1040:w}
     paint(c,id,s.style,0,poses[mood]);c.title='轻点更换表情'
    }
   }
   $('swap410').onclick=()=>{mode=(mode+1)%3;show()};
   $('pose410').onclick=()=>{mood=(mood+1)%poses.length;show()};
   $('snap43').onclick=()=>{
    const cv=document.createElement('canvas');cv.width=1080;cv.height=1440;
    const d=cv.getContext('2d'),im=Art.bg[season];if(!im.naturalWidth){toast('校园画面还在准备，请稍后再拍。');return}
    const fg=document.createElement('canvas');fg.width=960;fg.height=mode?960:1950;
    drawCloseup(fg,id,s.style,0,{feel:poses[mood],full:!mode});
    d.scale(3,3);d.fillStyle='#fffcf1';d.fillRect(0,0,360,480);
    d.save();d.beginPath();d.rect(11,11,338,391);d.clip();
    d.imageSmoothingQuality='high';d.drawImage(im,-123,-10,606,423);
    const wash=d.createLinearGradient(0,11,0,405);wash.addColorStop(0,'#194e4db5');wash.addColorStop(.34,'#ffe3a136');wash.addColorStop(.68,'#f5cb982b');wash.addColorStop(1,'#0e38376e');
    d.fillStyle=wash;d.fillRect(10,10,340,395);
    d.fillStyle='#fff9e8';d.font='bold 12px sans-serif';d.fillText('CPUlife    /    药大人生',25,37);
    d.textAlign='right';d.fillText(names[season]+'留影',333,37);d.textAlign='left';
    for(let j=0;j<22;j++){
     const x=25+(j*81)%314,y=57+(j*67)%331;if(Math.abs(x-180)<86)continue;
     d.save();d.translate(x,y);d.scale(.6+(j%6)/8,.6+(j%6)/8);d.fillStyle=j%2?'#fff9cccd':'#fffaf0a6';
     d.fill(new Path2D('M0 -7Q1 -1 6 0Q1 1 0 7Q-1 1 -6 0Q-1 -1 0 -7'));d.restore()
    }
    d.shadowColor='#462a375c';d.shadowOffsetY=10;d.shadowBlur=23;
    if(mode)d.drawImage(fg,2,58,356,356);else d.drawImage(fg,91,43,178,361.56);
    d.restore();d.fillStyle='#173f38';d.font='bold 23px sans-serif';d.fillText(name,21,438,215);
    d.font='12px sans-serif';d.fillStyle='#62716a';d.fillText('中国药科大学    /    第 '+s.day+' 天',22,460);
    d.textAlign='right';d.font='bold 14px sans-serif';d.fillStyle='#975338';d.fillText(Wardrobe.clothes[s.style.fit],337,439);d.font='12px sans-serif';d.fillText(moods[mood]+'  ✧',337,459);
    const uri=cv.toDataURL('image/png');
    pop('我的校园纪念照','<img alt="我的校园纪念照" id="pic43" src="'+uri+'"><a id="save43" download="CPUlife-'+s.day+'.png" href="'+uri+'">保存图片</a><small>也可以长按图片保存。纪念照包含你的游戏昵称。</small>'+button('cast','回到人物画册',id))
   };
   show()
 }
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!loop&&now)loop=requestAnimationFrame(animate)});
 document.getElementById('modal').addEventListener('close',()=>{if(!modal.open){now=null;cancelAnimationFrame(loop);loop=0}});
 return {paint,icon,profile,album}
})();

function updateDress(){
 let visible=chosen!==null;
 $('changeStyle').hidden=!visible;
 if(!visible)return;
 if(!(modal.open&&$('tailor')))for(let k of $('choices').children){let i=+k.dataset.avatar;k.classList.toggle('acCustom',i===chosen&&!!Cast.custom(i,dress));k.setAttribute('aria-pressed',i===chosen?'true':'false');k.querySelector('img').src=i===chosen?Wardrobe.url({skin:chosen,style:dress}):ASSETS.actors[skins[i][0]]}
 let front=$('turnPic');if(!front)return;
 let hd=$('faceHD'),closeup=$('tailor').classList.contains('zoomed');const full=hd.classList.contains('full43');front.hidden=closeup||full;hd.hidden=!front.hidden;
 if(front.hidden){if(hd.width!==(full?448:960)){hd.width=full?448:960;hd.height=full?910:960}hd.setAttribute('aria-label',full?'我的全身立绘':'五官特写');LiveFace.paint(hd,chosen,dress,turn)}else{let im=Wardrobe.draw({skin:chosen,style:dress},turn);if(im.hd){front.width=im.hd.width;front.height=im.hd.height;front.getContext('2d').drawImage(im.hd,0,0)}}
 for(let b of document.querySelectorAll('#tailor [data-tune]')){b.value=dress[b.dataset.tune]||0;b.setAttribute('aria-valuetext',b.value);b.parentNode.querySelector('b').setAttribute('data-num',+b.value>0?'+'+b.value:b.value)}
 for(let b of document.querySelectorAll('#tailor [data-part]'))b.setAttribute('aria-pressed',+b.dataset.value===(b.dataset.part==='skin'?chosen:dress[b.dataset.part])?'true':'false');
 $('specText').textContent=chosen===2?'短发造型自带圆镜，可更换镜框颜色。':'';
}
function studio(){
 if(chosen===null)return;
 let prev={...dress},before=chosen,ok=false;
 Object.assign(dress,Face40.read(dress));turn=0;
 const row=(k,title,labels,colors)=>'<div class="strow"><b>'+title+'</b><div>'+labels.map((x,i)=>'<button type="button" data-part="'+k+'" data-value="'+i+'" aria-label="'+x+'" '+(k==='fit'&&i===4&&s.life.visits===0?'disabled title="参加一次社团活动解锁"':'')+'>'+(colors?'<i style="background:'+colors[i]+'"></i>':'')+x+'</button>').join('')+'</div></div>';
 const sliders=['脸型','眼睛','眼距','笑意'].map((n,i)=>{
  let k=Face40.params[i];
  return '<label class="tune40"><b>'+n+'</b><span>'+['窄','小','近','淡'][i]+'</span><input type="range" min="-4" max="4" step="1" data-tune="'+k+'" aria-label="'+n+'"><span>'+['圆','大','远','浓'][i]+'</span></label>'
 }).join('');
 const tpl='<div id="tailor"><div class="stage"><button id="turnL" aria-label="向左转">'+icon('left')+'</button><canvas id="turnPic" role="img" aria-label="造型预览"></canvas><canvas width="960" height="960" id="faceHD" role="img" aria-label="五官特写" hidden></canvas><button id="turnR" aria-label="向右转">'+icon('right')+'</button></div>'+
 '<div class="mode40"><button type="button" id="full40">穿搭</button><button type="button" id="zoom40">捏脸</button><button type="button" id="out43">全身</button><button type="button" id="roll40">随机</button></div>'+
 '<div id="fit40">'+row('skin','发型',Wardrobe.shapes)+row('dye','发色',['原色','栗棕','墨黑','莓紫'],Wardrobe.dye)+row('fit','服装',Wardrobe.clothes)+(s.life.visits?'':'<small>第一次参加社团活动，解锁校庆纪念衫。</small>')+
 row('tone','肤色',['原色','暖杏','小麦','深棕'],Wardrobe.paint)+row('spec','眼镜',['原样','黑框','金框'])+'<small id="specText"></small></div>'+
 '<div id="face40" hidden>'+sliders+row('iris','瞳色',['原色','琥珀','松绿','海蓝','藤紫'],Face40.colors)+row('cheek','脸颊',['原样','桃粉','杏橙','雀斑'])+row('pin','发饰',['无','星星','樱花','新芽'])+'<details class="lookMore"><summary>更多细节　眼型 / 眉毛 / 刘海 / 耳饰</summary>'+row('gaze','眼型',['圆杏','月牙','猫眼','清冷'])+row('brow','眉形',['微弯','平眉','英气','细柳'])+row('fringe','刘海',['原样','碎发','斜分','两绺'])+row('ear','耳饰',['无','珍珠','铃兰','琥珀'])+'</details>'+'</div>'+
 '<div class="fitSave"><button type="button" id="reset40">还原</button><button type="button" class="primary" id="styleOK">用这套造型</button></div></div>';
 pop('自定义人物',tpl);
 const reset=()=>{if(!ok){chosen=before;dress=prev;updateDress()}modal.removeEventListener('close',reset)};
 modal.addEventListener('close',reset);
 function show(closeup,full=false){
   $('faceHD').classList.toggle('full43',full);$('out43').setAttribute('aria-pressed',full);
   $('fit40').hidden=closeup;$('face40').hidden=!closeup;
   $('full40').setAttribute('aria-pressed',!closeup&&!full);$('zoom40').setAttribute('aria-pressed',closeup);
   $('tailor').classList.toggle('zoomed',closeup);
   $('roll40').textContent='随机';
   $('reset40').textContent=closeup?'重置捏脸':'还原搭配';
   turn=0;modal.scrollTop=0;updateDress()
 }
 $('out43').onclick=()=>show(false,true);$('zoom40').onclick=()=>show(true);$('full40').onclick=()=>show(false);
 $('tailor').onclick=e=>{let p=e.target.closest('[data-part]');if(!p)return;
  let k=p.dataset.part,v=+p.dataset.value;if(k==='skin')chosen=v;else dress[k]=v;updateDress()};
 for(let b of $('face40').querySelectorAll('[data-tune]'))b.oninput=()=>{dress[b.dataset.tune]=+b.value;updateDress()};
 $('roll40').onclick=()=>{
  let pick=n=>Math.floor(Math.random()*n);
  if($('face40').hidden){chosen=pick(4);Object.assign(dress,{tone:pick(4),fit:(s.life.visits?[0,1,2,3,4,5,6,7,8]:[0,1,2,3,5,6,7,8])[pick(s.life.visits?9:8)],dye:pick(4),spec:pick(3)})}
  else Object.assign(dress,Face40.read([pick(5)-3,pick(5)-2,pick(3)-1,pick(5)-1,pick(5),pick(4),pick(4),pick(4),pick(3),0,pick(4)]));
  turn=0;updateDress()
 };
 $('reset40').onclick=()=>{
   if($('face40').hidden){chosen=before;for(let k of ['dye','tone','fit','spec'])dress[k]=prev[k]}
   else Object.assign(dress,Face40.read());
   turn=0;updateDress()
 };
 $('turnL').onclick=()=>{turn=(turn+2)%3;updateDress()};$('turnR').onclick=()=>{turn=(turn+1)%3;updateDress()};
 $('styleOK').onclick=()=>{ok=true;modal.close();updateDress()};show(false)
}
