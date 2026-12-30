function off42(v,x,r){return !!v&&(x+r<v.minX||x-r>v.maxX)}
const Fresh410=(()=>{
 const {sin,cos,abs}=Math;
 function egg(c,x,y,w,h,tone,r=0){
   c.beginPath();c.ellipse(x,y,w,h,r,0,6.284);c.fillStyle=tone;c.fill()
 }
 function path(c,points,col,w=0){
  c.beginPath();c.moveTo(points[0],points[1]);
  for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
  if(w){c.lineWidth=w;c.strokeStyle=col;c.stroke()}else{c.closePath();c.fillStyle=col;c.fill()}
 }
 function boat(c,u,dark){
  const x=209+38*sin(.23*u),y=440+sin(u*2.7)*1.15;
  c.save();c.translate(x,y);
  egg(c,0,.4,12.4,2.2,'#17475b81');
  for(let k=0;k<3;k++)egg(c,-1+sin(u*3+k)*2,2+k*1.8,7-k*2,.58,dark?'#ffd67188':'#e6f6e891');
  c.rotate(.041*sin(2*u));path(c,[-14,-8,-8,0,8,0,14,-8,-1,-4],dark?'#ffbc64':'#ffedcd');
  path(c,[-6,-5,1,-14,7,-5],'#fff6df');path(c,[1,-14,1,-3,7,-5],'#e2bb87');
  path(c,[-12,-7,7,-1,-8,0],'#d7774c');path(c,[13,-7,-7,0,8,0],'#fffde8');
  if(dark){c.globalCompositeOperation='screen';let q=c.createRadialGradient(0,-6,1,0,-6,19+sin(u*2));q.addColorStop(0,'#fff4b4fa');q.addColorStop(1,'#ff952900');c.fillStyle=q;c.fillRect(-23,-30,46,46)}
  c.restore()
 }
 function float(c,u,k,x,y,j){
  const m=u+4.81*j,dx=x+sin(m*1.18)*(k===1?36:20),dy=y+cos(m*1.95)*5+sin(m*2.7)*4;
  c.save();c.translate(dx,dy);
  if(k===2){
   c.rotate(m*1.89);
   path(c,[0,4,0,-1],'#a05e22',.85);
   c.scale(.7+.3*sin(m*2),1);path(c,[0,1,-7,-4,-5,-6,-1,-7,0,-5,1,-7,5,-6,7,-4],j%2?'#f7a037':'#ffdc5c');
   path(c,[-3,-5,0,0,4,-5],'#fff2a4',.62)
  }else{
   c.rotate(.88*cos(m*1.18)+.24*sin(2.4*m));
   const span=.20+.8*abs(cos((k?9:6)*m));
   for(let f of [-1,1]){
    c.save();c.scale(f*span,1);
    if(!k){
     let a=j%2?'#e4faff':'#fff7a5',b=j%2?'#4387bb':'#e27d48';
     egg(c,4,-2.3,5.3,3.4,b,-.61);egg(c,3,2,3.2,2.7,b,.72);
     egg(c,3.7,-2.3,4.22,2.75,a,-.6);egg(c,2.8,2.1,2.2,1.9,a,.5);
     egg(c,5.5,-3.8,1.15,1,'#fff');
    }else{
     egg(c,6,-4,6.5,1.9,'#f9ffffed',-.25);egg(c,6,-1,5.6,1.56,'#bcf1ffec',.10);
     path(c,[1,-2,11,-5],'#547b9577',.75)
    }
    c.restore()
   }
   if(k)path(c,[0,-5,0,6],'#c35332',1.95);
   egg(c,0,-1,1.05,3.43,k?'#e87045':'#56364b');egg(c,0,-4.2,1.22,1.21,'#35282b')
  }c.restore()
 }
 function snowman(c,u,x,y){
  c.save();c.translate(x,y);
  egg(c,2,0,18,3.8,'#29486140');
  for(let j of [-1,1])path(c,[j*8,-12,j*19,-19,j*21,-18],'#634633',1.5);
  egg(c,0,-10,12,11,'#b4d5e6');egg(c,-1,-11,11,10.5,'#fffef8');
  egg(c,0,-25,10,9.9,'#c7e1e8');egg(c,-.7,-25,9.6,9.1,'#fffefa');
  for(let j of [-1,1]){egg(c,j*4,-25,1.07,1.45,'#362b2e');egg(c,j*6.6,-22.5,1.8,.98,'#fba793')}
  path(c,[0,-24,6,-22,-.45,-21],'#e27925');egg(c,0,-34,8.6,6,'#cb4037');egg(c,-4,-39,2.9,2.6,'#fff');
  path(c,[-9,-32,0,-31,9,-33],'#a82932',3.8);
  path(c,[6,-17,13,-11,21,-13+2.2*sin(4*u)],'#cc3936',4.5);
  path(c,[-9,-18,0,-16.8,9,-18],'#e04739',4.65);
  for(let y of [-12,-6])egg(c,0,y,1.55,1.55,'#58565b');c.restore()
 }
 function scenery(c,a,t,lake,view){
  let k=seasonOf(a),u=Motion.slow.matches?1.54:t/1000,dark=a.hour>=18;
  c.save();c.lineCap='round';
  if(lake&&k!==3&&!off42(view,210,64))boat(c,u,dark);
  if(k===3){snowman(c,u,lake?390:278,lake?210:313)}
  else if(!dark&&a.weather!==1){
   const points=lake?[[157,195],[246,333],[523,314],[657,202]]:[[140,203],[280,314],[449,212],[635,318]];
   for(let i=0;i<points.length;i++)if(!off42(view,points[i][0],65))float(c,u,k,points[i][0],points[i][1],i+(lake?4:0))
  }c.restore()
 }
 let steps=[],lastX=0,lastY=0,next=1,scene='';
 function trail(c,a,t,x,y,moving){
  let k=seasonOf(a),snow=k===3,wx=k+'_'+a.weather+'_'+a.day;
  if(a.shot)return;
  if((!snow&&a.weather!==1)||Motion.slow.matches||a.plus.bike){steps.length=0;scene='';return}
  const diff=Math.hypot(x-lastX,y-lastY);
  if(scene!==wx||diff>43){steps.length=0;scene=wx;lastX=x;lastY=y}
  else if(moving&&diff>13){const dx=(x-lastX)/diff,dy=(y-lastY)/diff;
   steps.push([t,x+dy*3.4*next,y-dx*3.4*next,Math.atan2(dy,dx)]);lastX=x;lastY=y;next*=-1
  }
  const dur=snow?1575:550;
  while(steps.length&&t-steps[0][0]>dur)steps.shift();
  if(!steps.length)return;
  c.save();
  for(let [at,px,py,angle] of steps){
    const p=Math.max(0,(t-at)/dur);
    c.globalAlpha=.78*(1-p);
    if(snow){
     egg(c,px,py+1.3,4.9,2.48,'#fffafbca',angle);
     egg(c,px,py,4.5,2.34,'#587899ac',angle)
    }else{
     c.lineWidth=1.45-p*.9;c.strokeStyle='#e5f9ff';c.beginPath();c.ellipse(px,py,4+p*10,2.2+4*p,0,0,6.284);c.stroke();
     egg(c,px-5-p*4,py-13*sin(3.14*p),1,1.8,'#e7f6ff',-.42)
    }
  }c.restore()
 }
 return {scenery,trail}
})();

const Plaques410=(()=>{
 const boards=new Map(),x=110,y=32;
 function paint(dest,k,l,r,fn){
  let im=boards.get(k);
  if(!im){
   im=document.createElement('canvas');im.width=x*5;im.height=y*5;
   let brush=im.getContext('2d');brush.scale(2.5,2.5);fn(brush,x,y);
   if(boards.size>=36)boards.delete(boards.keys().next().value);
   boards.set(k,im)
  }
  dest.drawImage(im,l-x,r-y,2*x,2*y)
 }
 if(document.fonts&&document.fonts.addEventListener)document.fonts.addEventListener('loadingdone',()=>boards.clear());
 return {paint}
})();
const Breeze=(()=>{
 function oval(c,x,y,a,b,col,rot=0){
  c.beginPath();c.ellipse(x,y,a,b,rot,0,Math.PI*2);c.fillStyle=col;c.fill()
 }
 function pool(c,x,y,r,col){
  const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,col);g.addColorStop(1,'#ffb65800');c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2)
 }
function alive(c,a,t,lake,playerX,view){
  Fresh410.scenery(c,a,t,lake,view);
  const slow=Motion.slow.matches;
  if(slow)t=1540;Five.flora(c,a,t,lake,view);
  const u=t/1000,k=seasonOf(a),dark=a.hour>=18,wet=rain(a);
  c.save();
  if(!wet&&!dark&&!view.lean){
   const patches=lake?[[287,247],[592,249],[143,258]]:[[86,250],[336,257],[596,260]];
   c.save();c.globalCompositeOperation='multiply';
   for(let [x,y] of patches)if(!off42(view,x,82))for(let i=0;i<9;i++){
    let v=i*4.35,w=u*.92+v;
    oval(c,x+Math.cos(v)*65+Math.sin(w)*4,y+13*Math.sin(v)+2*Math.cos(w),9+4*Math.sin(v),3,'#33574010',Math.sin(w)*.3)
   }c.restore()
  }
  if(!view.baked&&a.hour>=16){
    let phase=Math.min(1,(a.hour-15)*.32);
    c.save();c.globalCompositeOperation='screen';c.globalAlpha=phase;
    for(let x of lake?[57,329,431,696]:[29,216,282,490,550,741]){
     let y=lake?(x===57?177:x===329?184:x===431?167:201):185;
     pool(c,x,y,17+Math.sin(u*1.4+x)*2,'#fff1a4b0');
     oval(c,x,y,2.6,4,'#fff8ca')
    }c.restore()
  }
  if(lake&&!off42(view,212,109)){
   // Reflections stay in the lake and on the near side of the bridge.
   c.save();c.beginPath();c.ellipse(205,462,73,25,-.04,0,7);c.ellipse(242,338,66,24,0,0,7);c.clip();
   for(let j=0;j<(view.lean?14:42);j++){
    let x=(j%2?195:238)+Math.sin(78*j)*62+Math.sin(u+.9*j)*5,y=(j%2?460:338)+Math.cos(j*85)*22;
    c.globalAlpha=(.5+.48*Math.sin(2*u+138*j))*.8;oval(c,x,y,3+2*Math.sin(j+u),.8,dark?'#fbe18d':'#fffdec')
   }c.restore();
   if(k!==3&&!dark){
     for(let bird=0;bird<2;bird++){
      let p=u*.32-.42*bird,b=209+Math.sin(p)*49,y=454+bird*13+Math.sin(u*2+bird)*1.4;
      c.save();c.translate(b,y);c.scale((Math.cos(p)>0?1:-1)*(bird?.66:1),bird?.66:1);
      c.strokeStyle='#eaf6d6bd';c.lineWidth=1;c.beginPath();c.ellipse(-7,1,11+Math.sin(p)*2,2.6,0,1.1,5.3);c.stroke();
      oval(c,0,0,8,2.4,'#395e5f66');
      oval(c,0,-3,7,3.8,bird?'#ffe89a':'#fff4dc',.15);oval(c,4,-7,3.8,4,bird?'#ffdf78':'#fffbf2');
      oval(c,-1,-3,4,2,bird?'#f4b34d':'#e2d8b9',.1);oval(c,5,-7.7,.72,.85,'#252c2b');oval(c,8,-6,2.5,1.2,'#d57625');c.restore()
     }
   }
  }else if(!lake&&!dark&&!wet&&!slow){
    c.strokeStyle='#283d45bd';c.lineWidth=1.7;
    for(let i=0;i<4;i++){
      let x=(18*u+1290)%1380-200-i*24,y=41+Math.sin(x*.019)*11+i*7,z=Math.sin(5*u+i*2)*4;
      if(x<0||x>790)continue;
      c.beginPath();c.moveTo(x-6,y-z);c.quadraticCurveTo(x-2,y-z,x,y+1);c.quadraticCurveTo(x+2,y-z,x+6,y-z);c.stroke()
    }
  }
  if(!slow&&(a.hour===8||a.hour===10||a.hour===12||a.hour===16||a.hour===18)){
    for(let i=0;i<2;i++){
     let x=(t*.029+(lake?476:120)+i*44)%1400-150,y=244+7*i;
     if(x<18||x>750||Math.abs(x-playerX)<61||off42(view,x,44))continue;
     let skin=(a.skin+1+i)%4;
     Motion.actor(c,{skin,style:{fit:(skin+2)%4,dye:1,tone:1,spec:i} },x,y,44-i*2,{moving:true,dir:'right'},t+124*i,false)
    }
  }
  c.restore()
}
function partner(c,a,t,x,y,facing,online){
 const who=a.days40?.together??-1;
 if(who<0||a.plus.bike||online)return;
 const im=Art.actors[who+4];if(!im?.naturalWidth)return;
 const dx=x<90?1:x>1446?-1:a.life.catDay===a.day?(facing==='left'?-1:1):facing==='left'?1:-1;
 const walk=v.moving&&!Motion.slow.matches,h=67,w=h*im.naturalWidth/im.naturalHeight;
 c.save();c.translate(x+dx*45,y-3);oval(c,0,1,15,4,'#203b3247');
 if(dx>0)c.scale(-1,1);
 c.drawImage(im,-w/2,-h-(walk?Math.abs(Math.sin(t*.021))*3:0),w,h);
 if(!a.shot){c.scale(dx>0?-1:1,1);c.font='bold 13px sans-serif';c.textAlign='center';c.lineCap='round';c.lineWidth=19;c.strokeStyle='#fff9dbea';c.beginPath();c.moveTo(-10,-80);c.lineTo(10,-80);c.stroke();c.fillStyle='#7e4a30';c.fillText(Life.peers[who],0,-75)}
 c.restore()
}

 const rain=a=>a.weather===1&&seasonOf(a)!==3;
 function ground(c,a,t,lake,view){
  c.save();let n=a.hour>=18,k=seasonOf(a),wet=rain(a);if(Motion.slow.matches)t=830;
  if(!view.baked&&!wet&&a.hour>=16&&!n){
   let g=c.createLinearGradient(0,0,0,480);g.addColorStop(0,'#f373815e');g.addColorStop(.46,'#ffac5933');g.addColorStop(1,'#58325147');c.fillStyle=g;c.fillRect(0,0,768,512);
   c.save();c.globalCompositeOperation='screen';pool(c,lake?168:600,-35,420,'#ffe48ecf');c.restore()
  }
  if(n&&!view.baked){
    c.save();c.globalCompositeOperation='screen';
    if(!lake)for(let [x,y] of [[64,114],[87,114],[165,114],[186,114],[76,151],[175,151],[314,118],[334,118],[437,118],[460,118],[316,154],[437,154],[589,152],[696,152],[74,368],[124,368],[178,368],[125,427],[384,429],[642,428]]){
      if(off42(view,x,25))continue;
      pool(c,x,y,24,'#ffae36b0');oval(c,x,y,6,9,'#ffdb7e69')
    }
    for(let x of lake?[58,339,434,703]:[29,216,282,490,550,741]){
      if(off42(view,x,60))continue;
      let y=lake?242:246;
      c.save();c.translate(x,y);c.scale(1,.36);pool(c,0,0,x===741?27:49,wet?'#ffe58bb0':'#ffc96180');c.restore();
      if(wet)for(let i=0;i<14;i++)oval(c,x+Math.sin(i*14+t*.002)*6,y-18+i*3.4,4+i%7,1,'#ffe79c76')
    }c.restore()
  }
  if(wet){
   for(let j=0;j<16;j++){
    let x=20+(j*137)%722;if(off42(view,x,34))continue;let y=lake?238+(j*23)%32:234+(j*13)%44;
    oval(c,x,y,15+j%4*5,2+j%3,n?'#c6dbff23':'#cee7ff55');
    let q=(t/1270+j*.39)%1;c.strokeStyle='rgba(255,255,255,'+(1-q)*.82+')';c.lineWidth=.9;c.beginPath();c.ellipse(x,y,2+q*12,1+q*3,0,0,7);c.stroke()
   }
  }
  if(!wet&&k===3){
   for(let i=0;i<70;i++)if(!off42(view,(i*139)%762,16))oval(c,(i*139)%762,(lake?(i%2?231:278):(i%2?228:284))+Math.sin(i*3.8)*2,5+i%11,1+i%3,n?'#d8ecff69':'#fffef8ad')
  }
  if(lake&&!wet&&!n){
   for(let j=0;j<2;j++){
    let p=t/5200+j*2.3,u=589+121*Math.cos(p),b=115+45*Math.sin(p),l=Math.sin(t/100+j)*3;
    if(b<93)continue;
    oval(c,u,b,4,1,'#312d305e');
    c.save();c.translate(u,b);c.strokeStyle='#32394b';c.lineWidth=1.7;c.lineCap='round';c.beginPath();c.moveTo(l,0);c.lineTo(0,-5);c.lineTo(-l,-1.3);c.stroke();
    oval(c,0,-7,2.4,4,j?'#fefcdb':'#297fa9');oval(c,0,-12,2.45,2.55,'#442d29');c.restore()
   }
  }
  c.restore()
 }
 function cover(c,x,y,t,flip){
   c.save();c.translate(x,y);c.rotate((flip?-.08:.08)+(Motion.slow.matches?0:Math.sin(t/430)*.025));c.scale(flip?-1:1,1);
   c.lineCap='round';c.lineWidth=2;c.strokeStyle='#905333';c.beginPath();c.moveTo(0,-30);c.lineTo(0,40);c.quadraticCurveTo(0,48,-6,41);c.stroke();
   for(let i=0;i<5;i++){
    let x=(i-2.5)*15;c.beginPath();c.moveTo(0,-26);c.quadraticCurveTo(x*.91,-25,x,2);c.quadraticCurveTo(x+7,7,x+15,2);c.quadraticCurveTo((x+15)*.91,-25,0,-26);c.closePath();
    c.fillStyle=['#dd7537','#ffc358','#fff0ad','#ffbf46','#d66e29'][i];c.fill();c.strokeStyle='#965726aa';c.lineWidth=.85;c.stroke()
   }
   oval(c,0,-27,2.5,2.1,'#b86436');c.restore()
 }
 function friend(c,a,v,x,y,t){
   if(a.life.catDay!==a.day||a.plus.bike||v.ghost)return;
   const im=Art.actors[7];if(!im.naturalWidth)return;
   let side=x<57?1:x>1479?-1:v.dir==='left'?1:-1,m=v.moving&&!Motion.slow.matches;
   let h=29,w=h*im.naturalWidth/im.naturalHeight;
   c.save();c.translate(x+side*37,Math.min(500,y+5));oval(c,0,0,w*.46,2.7,'#38240e42');
   if(side===1)c.scale(-1,1);if(m){c.translate(0,-Math.abs(Math.sin(t/93))*5);c.rotate(Math.sin(t/94)*.09)}
   c.drawImage(im,-w/2,-h,w,h);
   if(!m&&!a.shot){c.translate(2,-35);c.scale(.68,.68);c.fillStyle='#da5a54';c.beginPath();c.moveTo(0,6);c.bezierCurveTo(-16,-4,-4,-10,0,-4);c.bezierCurveTo(4,-10,16,-4,0,6);c.fill()}
   c.restore()
 }
 return {ground,cover,friend,rain,alive,partner}
})();

const World=(()=>{
 const outside=()=>s.scene==='campus'||s.scene==='park';
 let left=0,top=0,z=1,transit=null,pending=null,targets=[];
 const isLake=()=>s.scene==='park';
 function cancel(){pending=null;transit=null}
 function zoom(delta,absolute){
  if(!outside())return;
  s.youth.zoom=NX.clamp(Math.round(absolute||s.youth.zoom+delta),100,185);
  save();draw();controls()
 }
 function controls(){
  $('roam').hidden=!outside();
  $('scale').textContent=s.youth.zoom+'%';
  $('bike').classList.toggle('isOn',s.plus.bike);$('bike').setAttribute('aria-pressed',String(s.plus.bike));
  $('bike').title=s.plus.bike?'下车步行':'骑上单车';
  $('zoomIn').disabled=s.youth.zoom>=185;$('zoomOut').disabled=s.youth.zoom<=100;
 }
 function lens(i){
  if(!outside()||transit||s.activeQuiz!==null)return;
  const labels=['此刻','晚霞','夜色','听雨','初雪','晨光','暮蓝'],a={...s,shot:true};
  if(i===1||i===2){a.hour=i===1?17:20;a.weather=0}if(i===5||i===6){a.hour=i===5?8:18;a.weather=0}
  if(i===3){a.weather=1;if(seasonOf(a)===3)a.day-=7}
  if(i===4){a.weather=0;a.day=22+a.day%7}
  if(!modal.open)pop('校园相机','');
  const panel=document.createElement('canvas');panel.width=1536;panel.height=1024;
  draw(performance.now(),panel,a);
  const url=panel.toDataURL('image/jpeg',.94);
  const btns=[0,5,1,6,2,3,4].map(k=>button('lens',labels[k],k,k===i?'primary':'')).join('');
  pop('校园相机','<img id="campusShot" src="'+url+'" alt="校园留影" style="display:block;width:100%;border-radius:15px"><div class="lensBar">'+btns+'</div><small>画面预览不会改变时间和天气。可以长按图片保存。</small><a class="photoSave" href="'+url+'" download="CPUlife-第'+s.day+'天-'+labels[i]+'.jpg">保存照片</a>'+button('done','回到校园'));
 }
 function draw(t,canvas=map,state=s){
  const s=state,map=canvas;if(!outside()){Art.draw(map,s,v,t);if(!s.shot){const c=canvas.getContext("2d");c.save();c.scale(canvas.width/768,canvas.height/512);Live.paint(c,t,...Art.xy(v.x,v.y,false),true);c.restore()}return}
  let at=isLake()?Park.xy(v.x,v.y):Art.xy(v.x,v.y,true),tx=at[0]+(isLake()?768:0),ty=at[1];
  if(transit){
   [tx,ty]=transit.path.at(progress());
  }
  z=s.youth.zoom/100;
  left=NX.clamp(tx-384/z,0,1536-768/z);top=NX.clamp(ty-290/z,0,512-512/z);
  const c=map.getContext('2d');c.save();
  c.scale(canvas.width/1536,canvas.height/1024);
  const lean=!s.shot&&economy43&&(v.moving||!!transit);
  const baked=Art.Avenue.scenery(c,s,left,top,z);
  c.scale(z,z);c.translate(-left*2,-top*2);
  function tile(lake){
   let offset=lake?768:0,active=lake===isLake(),a=active?s:{...s,scene:lake?'park':'campus',x:-5,y:6};
   let p=active?{...v}:{x:11,y:6};p.ghost=true;p.lean=lean;p.baked=baked;p.localX=tx-offset;p.localY=ty;p.minX=left-offset;p.maxX=p.minX+768/z;
   c.save();c.translate(offset*2,0);c.beginPath();c.rect(0,0,1536,1024);c.clip();
   if(lake)Park.draw(map,a,p,t);else Art.draw(map,a,p,t);c.restore()
  }
  if(left<768)tile(false);if(left+768/z>768)tile(true);
  c.scale(2,2);
  if(!lean&&baked&&(seasonOf(s)!==1||s.hour>=18||s.weather===1)){c.save();c.translate(left,top);c.scale(1/z,1/z);Art.air(c,s,t);c.restore()}
  if(baked)Sun43.animate(c,s,t,left,z,tx,ty);
  Fresh410.trail(c,s,t,tx,ty,v.moving||!!transit);
  Breeze.partner(c,s,t,tx,ty,v.dir,Live.online());if(!s.shot)Live.paint(c,t,tx,ty);
  {
   const dir=transit?(transit.east?'right':'left'):v.dir||'down',wet=Breeze.rain(s)&&!s.plus.bike;
   const pos={moving:!!transit||v.moving,dir,gait:v.gait};if(!s.shot){c.save();c.lineWidth=1.8;c.strokeStyle='#ffffffe0';c.fillStyle='#fffbd550';c.beginPath();c.ellipse(tx,ty,21,5.3,0,0,7);c.fill();c.stroke();c.restore()}Motion.actor(c,s,tx,ty,75,pos,t);
   Breeze.friend(c,s,pos,tx,ty,t);
   if(wet)Breeze.cover(c,tx+(dir==='left'?-18:18),ty-74,t,dir==='left');
   if(!s.shot){c.fillStyle='#ffce58';c.strokeStyle='#fff';c.lineWidth=2;c.beginPath();let h=Math.max(17,ty-(s.plus.bike?95:84)-(wet?26:0));c.moveTo(tx,h);c.lineTo(tx-9,h-11);c.lineTo(tx+9,h-11);c.closePath();c.fill();c.stroke()}
  }
  c.restore();
  if(s.shot)return;targets=[];
  if(!transit&&s.youth.zoom===100&&(left===0||left===768)){
   let east=left===0,x=east?684:6,y=239;
   c.save();c.scale(canvas.width/768,canvas.height/512);c.fillStyle='#fdf9edee';c.beginPath();c.moveTo(x+16,y);c.lineTo(x+62,y);c.arc(x+62,y+16,16,-Math.PI/2,Math.PI/2);c.lineTo(x+16,y+32);c.arc(x+16,y+16,16,Math.PI/2,Math.PI*1.5);c.fill();
   c.fillStyle='#185345';c.font='bold 16px "Noto Sans CJK SC",sans-serif';c.textAlign='center';c.fillText(east?'湖畔 →':'← 教学区',x+39,y+22);c.restore();targets=[x,y]
  }
 }
 function moveTo(lake,id){
   if(Frames.visible())return;if(transit)return retarget(lake,id);
   if(modal.open)modal.close();
   if(!outside())switchScene('campus');
   if(isLake()===lake){
    if(id==null)return navigate(11,6);
    if(typeof id==='object')return navigate(...id);
    if(lake)return Park.visit(id);
    return travel(id)
   }
   let east=!isLake();let dest=east?20:1;
   navigate(dest,6,'cross'+(east?'E':'W'));if(transit)transit.next=id;else pending=id
 }
 const paths=new Map();
 function crossing(lane){
  if(paths.has(lane))return paths.get(lane);
  const [x,y]=Art.xy(20,lane,true),[u,w]=Park.xy(1,lane),dx=768+u-x,dy=w-y;
  const ease=f=>f*f*(3-2*f),len=[0],n=32;
  for(let j=1;j<=n;j++)len.push(len[j-1]+Math.hypot(dx/n,dy*(ease(j/n)-ease((j-1)/n))));
  const path={length:len[n],at(f){
   const d=NX.clamp(f,0,1)*len[n];
   let j=1;while(j<n&&len[j]<d)j++;
   const k=(j-1+(d-len[j-1])/(len[j]-len[j-1]))/n;
   return [x+k*dx,y+ease(k)*dy]
  }};
  paths.set(lane,path);return path
 }
 function progress(){
  if(!transit)return null;
  const f=transit.done/transit.length;
  return transit.east?f:1-f
 }
 function cross(east,lane=6){
  const path=crossing(lane);
  transit={east,origin:s.scene,lane,next:pending,path,length:path.length,done:0};
  pending=null;arrival=null;v.target=null;v.moving=true;v.dir=east?'right':'left';
  return true
 }
 function retarget(east,next){
    if(transit.east!==east){
      transit.turn=true;transit.east=east;transit.done=transit.length-transit.done;v.dir=east?'right':'left'
    }
    transit.next=next;transit.dir=null
  }
  function manual(dir){
   pending=null;if(!transit)return;
   const hor=dir==='left'||dir==='right',reverse=hor&&(dir==='right')!==transit.east;
   retarget(hor?dir==='right':transit.east,null);
   if(!reverse)transit.dir=dir
  }
 function frame(distance){
  const m=transit,remain=m.length-m.done;
  if(distance<remain){m.done+=distance;return 0}
  transit=null;
  s.scene=m.east?'park':'campus';s.x=m.east?1:20;s.y=m.lane;
  v.x=s.x;v.y=s.y;
  Five.track();if(m.east!==(m.origin==='park'))refreshArea();else position();
  if(m.next!=null)moveTo(m.east,m.next);else if(m.dir&&!hold)step(m.dir);
  return distance-remain
 }
 function click(x,y){
  if(transit){
    let u=left+x/z,b=top+y/z,lake=u>=768;u-=lake?768:0;
    if(b>218&&b<290){
       let j=1;const X=m=>(lake?Park.xy(m,6):Art.xy(m,6,true))[0];
       for(let n=2;n<=20;n++)if(Math.abs(X(n)-u)<Math.abs(X(j)-u))j=n;
       return retarget(lake,[j,6])
    }
    return retarget(lake,lake?(u<384?0:1)+(b<235?0:2):PLACES[(u<246?0:u<520?1:2)+(b<240?0:3)].id)
   }
  if(!outside()){
   if(s.scene==='shop'&&Store.hit(x,y))return;
   return local(x,y)
  }
  if(targets.length&&x>=targets[0]&&x<=targets[0]+78&&y>=232&&y<279)return moveTo(!isLake(),[11,6]);
  let u=left+x/z,b=top+y/z,lake=u>=768;u-=lake?768:0;
  if(lake!==isLake()){
   if(b>225&&b<288){let j=1;for(let n=2;n<=20;n++){let X=m=>(lake?Park.xy(m,6):Art.xy(m,6,true))[0];if(Math.abs(X(n)-u)<Math.abs(X(j)-u))j=n}return moveTo(lake,[j,6])}
   return moveTo(lake,lake?(u<384?0:1)+(b<235?0:2):PLACES[(u<246?0:u<520?1:2)+(b<240?0:3)].id)
  }
  if(lake)return Park.click(u,b);
  local(u,b)
 }
 function local(x,y){
  const pick=Art.pick(s,x,y);if(pick.friend)return schoolmate(pick.friend);
  if(pick.id)return travel(pick.id);
  if(pick.cell)return navigate(...pick.cell);
  toast('请点击小路或选择目的地。')
 }
 function atlas(){
   pop('校园全景','<div class="viewPair"><img alt="教学区" src="'+ASSETS.seasons[seasonOf(s)]+'"><img alt="湖畔区" src="'+ASSETS.park+'"></div><small>两区沿东西大道相连。选一个地点，角色会自动走到那里。</small>'+sub('教学区')+'<div class="grid3">'+PLACES.map(p=>button('walkTo',p.name,p.id)).join('')+'</div>'+sub('湖畔区')+'<div class="pairs">'+Park.spots.map((p,i)=>button('walkLake',p,i)).join('')+'</div>'+button('ride',s.plus.bike?'下车步行':'换成骑行','','primary')+button('bus','换乘校车，直接到达')+'<small>地图内可以双指缩放，也可以用加减键。点倍率恢复原图。点相机可以隐藏地名，保存照片。</small>')
 }
 function handle(k,a,i){
  switch(k){
   case 'lens':lens(i||0);break;case 'atlas':atlas();break;
   case 'walkTo':moveTo(false,a);break;case 'walkAcross':moveTo(!isLake(),[11,6]);break;
   case 'walkLake':moveTo(true,i);break;
   case 'ride':s.plus.bike=!s.plus.bike;render();if(modal.open)atlas();else toast(s.plus.bike?'已骑上单车 · 移动速度提升':'已切换为步行');Frames.ride();break;
   case 'scale':zoom(0,100);break;
   case 'zoomIn':zoom(20);break;
   case 'zoomOut':zoom(-20);break;
   default:return false
  }return true
 }
 function init(){
  function fit(width){
   if(!width)return;
   const pixels=width*Math.min(width<620?2.45:3,window.devicePixelRatio||1);
   const w=Math.max(768,Math.min(1536,Math.round(pixels/96)*96));
   if(map.width===w)return;
   map.width=w;map.height=w*2/3;
   if(hasLook(s)&&$('welcome').hidden)draw(performance.now())
  }
  if(window.ResizeObserver)new ResizeObserver(rows=>fit(rows[0].contentRect.width)).observe(map);
  let nd=0,k=100,ignore=0;
  const dist=e=>Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);
  map.addEventListener('touchstart',e=>{if(e.touches.length===2&&outside()){nd=dist(e);k=s.youth.zoom;ignore=performance.now()+700;e.preventDefault()}},{passive:false});
  map.addEventListener('touchmove',e=>{if(nd&&e.touches.length===2&&outside()){e.preventDefault();ignore=performance.now()+600;let m=Math.round(k*dist(e)/nd);if(Math.abs(m-s.youth.zoom)>=3)zoom(0,m)}},{passive:false});
  map.addEventListener('touchcancel',()=>{nd=0;ignore=performance.now()+400});map.addEventListener('touchend',e=>{if(nd&&e.touches.length<2){ignore=performance.now()+400;nd=0}});
  map.addEventListener('wheel',e=>{if(outside()&&(e.ctrlKey||e.shiftKey)){e.preventDefault();zoom(e.deltaY>0?-10:10)}},{passive:false});
  map.onclick=e=>{if(performance.now()<ignore)return;let b=map.getBoundingClientRect();click((e.clientX-b.left)*768/b.width,(e.clientY-b.top)*512/b.height)}
 }
 return {outside,zoom,draw,controls,handle,frame,cancel,manual,moveTo,cross,crossing,progress,init,busy:()=>!!transit}
})();
