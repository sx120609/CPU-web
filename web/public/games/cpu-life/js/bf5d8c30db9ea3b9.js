const ASSETS={"gate":"/games/cpu-life/assets/1f31fe052feafe6e.webp","heroes":[null,null,null,null],"seasons":["/games/cpu-life/assets/f0a62d695f8f14bf.webp","/games/cpu-life/assets/4054863a199499d1.webp","/games/cpu-life/assets/9bd5ea1d00b7b164.webp","/games/cpu-life/assets/215fe497ad9317ce.webp"],"rooms":["/games/cpu-life/assets/5eb09d750f934cf5.webp","/games/cpu-life/assets/59e34a884c7090ac.webp","/games/cpu-life/assets/0541d6e00dcfd3ab.webp","/games/cpu-life/assets/e2661072378c34d8.webp","/games/cpu-life/assets/0ec104c414f26969.webp","/games/cpu-life/assets/bbcd91865eb066c9.webp"],"actors":["/games/cpu-life/assets/9ce08725d694f27d.webp","/games/cpu-life/assets/38506de5ca0e81e2.webp","/games/cpu-life/assets/c031870646145c96.webp","/games/cpu-life/assets/169dd1598986dc3c.webp","/games/cpu-life/assets/b1d509f787b170dc.webp","/games/cpu-life/assets/3b09c89dc7f5906e.webp","/games/cpu-life/assets/eb923b48fb4d3aed.webp","/games/cpu-life/assets/d0b434561baa096f.webp","/games/cpu-life/assets/47b72d31ff815e89.webp","/games/cpu-life/assets/489873f4cab9987f.webp","/games/cpu-life/assets/f8d16127f668a97f.webp","/games/cpu-life/assets/e5321e05b6f0eb90.webp","/games/cpu-life/assets/392062ae4fb22f01.webp","/games/cpu-life/assets/25b50d7882b8e97b.webp","/games/cpu-life/assets/65924e0cc9073c72.webp","/games/cpu-life/assets/4e19609a893729af.webp","/games/cpu-life/assets/627b2225f3b49945.webp"],"props":["/games/cpu-life/assets/1200cd6f3d1b46c6.webp","/games/cpu-life/assets/98c2998837819ecb.webp","/games/cpu-life/assets/1f34ebb35da505ce.webp","/games/cpu-life/assets/eae1554344197fbe.webp","/games/cpu-life/assets/01b83779752b766b.webp","/games/cpu-life/assets/306125be62568429.webp","/games/cpu-life/assets/f300247c3c39cab4.webp","/games/cpu-life/assets/a4718fb781b7eccf.webp"],"chapters":["/games/cpu-life/assets/ad61b382f113fbcf.webp","/games/cpu-life/assets/d09589232cc0329b.webp","/games/cpu-life/assets/ee42b290d1a858a8.webp","/games/cpu-life/assets/721323e9dc22345f.webp"],"park":"/games/cpu-life/assets/40055b4d63c3cc03.webp"};
const artPics=[null,ASSETS.actors[4],null,ASSETS.chapters[3]];
const seasonOf=s=>Math.floor((s.day-1)/7)%4;
const skins=[[8,9,10],[11,12,13],[14,15,16],[0,1,2]];
const names=['珊瑚橙','薄荷绿','丁香紫','藏青蓝'];
function safeName(str){return typeof str==='string'?Array.from(str.trim().replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,'')).slice(0,10).join(''):''}
const Sun43=(()=>{
 const posts=[[29,185],[217,185],[282,185],[490,185],[550,185],[741,185],[826,180],[1107,173],[1199,171],[1191,53],[1111,319],[1196,319],[811,449],[1098,444],[1212,441]];
 function key(a){return a.hour*4+(a.weather||0)}
 function light(c,a){
  const k=seasonOf(a),h=a.hour,wet=a.weather===1&&k!==3,over=a.weather===2,rise=h<11,gold=h>=15&&h<18,blue=h===18,night=h>=18;
  c.save();c.scale(2,2);
  function fill(style){c.fillStyle=style;c.fillRect(0,0,1536,512)}
  function wash(top,mid,low){
   let g=c.createLinearGradient(0,0,0,512);g.addColorStop(0,top);g.addColorStop(.52,mid);g.addColorStop(1,low);fill(g)
  }
  function glow(x,y,w,r,tint,alpha=1){
   c.save();c.translate(x,y);c.scale(1,r/w);let g=c.createRadialGradient(0,0,0,0,0,w);g.addColorStop(0,tint);g.addColorStop(.37,tint.slice(0,7)+'63');g.addColorStop(1,tint.slice(0,7)+'00');
   c.globalAlpha=alpha;c.fillStyle=g;c.fillRect(-w,-w,2*w,2*w);c.restore()
  }
  if(night){
   if(blue)wash('#4e3f8691','#3e427666','#252656a6');
   else wash('#071642be','#0d20409d','#0a1339cf');
   if(wet)fill('#16345038');
   c.globalCompositeOperation='screen';
   if(blue)glow(1050,-100,1200,466,'#ff9267b9',.74);
   glow(946,441,169,135,'#348eaa65',.47);
   for(const [x,y] of [[76,117],[176,117],[78,151],[177,151],[317,114],[437,114],[317,158],[437,158],[589,157],[696,157],[74,368],[124,368],[178,368],[125,427],[384,429],[642,428],[888,128],[1054,128],[967,123],[1371,369],[1368,402],[1227,43],[1497,37]]){
    glow(x,y,33,37,'#ff9830df',.58);glow(x,y,13,20,'#ffe375eb',.68)
   }
  }else if(wet)wash('#38557e71','#42618048','#424b7455');
  else if(over)wash('#394b743b','#5364781c','#3245782f');
  else{
   if(gold)wash(h===17?'#f381615e':'#ffb85a33','#faac4e1f','#5c345546');
   else if(rise)wash('#fff29f26','#fff9e109','#51579622');
   else wash('#fff8da0f','#fff3ca06','#1d586318');
   const angle=(h-12)*.49,offset=angle*85;
   c.save();c.globalCompositeOperation='screen';
   for(let x of [150,620,1120,1510]){
    if(rise||gold){
     glow(x+offset,-88,360,364,gold?'#ffb136ed':'#fff8bfca',gold?.78:.5);
     const beam=c.createLinearGradient(0,0,0,426);beam.addColorStop(0,gold?'#ffca6366':'#fff5c340');beam.addColorStop(1,'#fff1ae00');
     for(let [a,b] of [[-74,13],[-45,57],[23,7],[48,21]]){
      const start=x+offset+a,end=start-angle*126;
      c.fillStyle=beam;c.globalAlpha=gold?.43:.33;c.beginPath();c.moveTo(start,-1);c.lineTo(start+b,-1);c.lineTo(end+b*1.6,427);c.lineTo(end-b*.3,427);c.fill()
     }
    }
   }
   c.restore();
   c.fillStyle=gold?'#36213e21':'#28594a17';
   for(let i=0;i<60;i++){
    let x=30+i*26+Math.cos(i*8)*24;if(Math.abs(x-768)>47&&((x+120)%255)<143)continue;
    c.beginPath();c.ellipse(x,229+Math.sin(i*.72)*10,12+i%19,3+i%5,-angle*.12,0,Math.PI*2);c.fill()
   }
  }
  if(h>=16){
   c.globalCompositeOperation='screen';const power=h===16?.36:h===17?.68:1;
   for(const [x,y] of posts){
    glow(x,y,43,49,'#ffa22ada',power*.7);
    glow(x,y,15,18,'#ffe885fc',power);
    glow(x,y+55,32,8,'#ffb133aa',power*.84);
    if(y<160||y>200)continue;
    glow(x,y+65,48,17,'#ffc66980',power*.93);
    if(wet){for(let j=0;j<13;j++){c.fillStyle='#fdd58260';c.fillRect(x+Math.cos(j*7)*4-3,y+49+j*2.65,3+j%6,1.1)}}
   }
  }
  c.restore()
 }
 function animate(c,a,t,left,z,x,y){
  const reduced=Motion.slow.matches,night=a.hour>=18,wet=a.weather===1&&seasonOf(a)!==3;
  if(reduced)t=2100;
  c.save();
  if(a.hour>=16){
   for(const [m,n] of posts){
    if(m<left-12||m>left+768/z+12)continue;
    c.fillStyle='#fff7c4';c.globalAlpha=(.8+.18*Math.sin(t*.0015+n+m))*(night?1:.58);
    c.beginPath();c.ellipse(m,n,2.7,4.4,0,0,7);c.fill()
   }
  }
  if(!wet&&!a.weather&&(a.hour<11||a.hour>14)){
   c.fillStyle=night?'#fff998':'#fffde3';
   for(let i=0;i<46;i++){
    const j=25+((i*719)%1510)+Math.sin(t*.0007+i)*10;
    if(j<left-3||j>left+768/z+3)continue;
    const u=1.2+Math.sin(.0018*t+i*9);
    c.globalAlpha=u*.33;
    const n=(night?198:54)+(i*41)%(night?92:208)+Math.sin(.0008*t+4*i)*8;
    c.beginPath();c.ellipse(j,n,u*.82,u*.82,0,0,7);c.fill()
   }
  }
  if(!wet){
   let sx=night?0:(12-a.hour)*4;
   if(night){
    let near=posts.reduce((p,b)=>Math.abs(b[0]-x)<Math.abs(p[0]-x)&&b[1]>150&&b[1]<206?b:p,posts[0]);
    sx=Math.max(-13,Math.min(13,(x-near[0])*.16))
   }
   c.globalAlpha=.94;c.fillStyle=night?'#120c2b5c':'#462b452e';
   c.beginPath();c.ellipse(x+sx,y+4,15+Math.abs(sx),5,Math.atan2(3,Math.abs(sx)+12)*Math.sign(sx),0,7);c.fill()
  }
  c.restore()
 }
 return {key,light,animate}
})();
const Art=(()=>{
const W=768,H=512,images={},locs=['dorm','class','library','canteen','startup','shop'],cx=[126,384,642];
let ctx;const activeSpots=[];
function img(src){if(!images[src]){let im=new Image();images[src]=im;im.src=src}return images[src]}
function ready(im){return im&&im.naturalWidth>0}
const bg=ASSETS.seasons.map(img),rooms=ASSETS.rooms.map(img),actors=ASSETS.actors.map(img),props=ASSETS.props.map(img)
function xy(x,y,campus){
 if(!campus)return [W/2+(x-11)*32,94+32*y];
 let xs=[0,34,80,126,157,190,220,246,283,316,348,384,420,454,486,520,560,603,642,684,734,768],ys=[0,45,91,133,180,238,266,284,332,385,438,493,512];
 const lerp=(a,k)=>{let i=Math.floor(k);return a[i]+(a[i+1]-a[i])*(k-i)};
 return [lerp(xs,x),lerp(ys,y)]
}
function pick(s,x,y){
 const campus=s.scene==='campus';
 if(campus){
  for(let spot of activeSpots)if(Math.abs(x-spot.x)<spot.r&&y>spot.y-spot.h&&y<=spot.y+3)return {friend:spot.id}
  if(y<222||y>293){
   if(Math.abs(x-246)>15&&Math.abs(x-520)>15){
    let p=PLACES[(x<246?0:x<520?1:2)+(y>293?3:0)];return {id:p.id}
   }
  }
 }else if(x>320&&x<448&&y>=448)return {id:'campus'};
 let min=Infinity,d=null;
 for(let i=1;i<=20;i++)for(let j=1;j<=11;j++)if(Engine.walkable(s.scene,i,j)){
 const [a,b]=xy(i,j,campus),v=Math.hypot(a-x,b-y);if(v<min){min=v;d=[i,j]}}
 return {cell:min<110?d:null}
}
function round(x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath()}
function oval(x,y,w,h,c,theta=0){ctx.beginPath();ctx.ellipse(x,y,w,h,theta,0,Math.PI*2);ctx.fillStyle=c;ctx.fill()}
function light(x,y,r,c){let gr=ctx.createRadialGradient(x,y,1,x,y,r);gr.addColorStop(0,c);gr.addColorStop(1,'rgba(255,201,78,0)');ctx.fillStyle=gr;ctx.fillRect(x-r,y-r,r*2,r*2)}
function tagInk410(ctx,t,x,y,active,dot){
 ctx.save();ctx.translate(x,y);
 ctx.font='bold 17px "PingFang SC","Microsoft YaHei","Noto Sans CJK SC","Noto Sans CJK JP",sans-serif';
 let w=Math.ceil(ctx.measureText(t).width)+25+(dot?14:0);
 ctx.shadowColor='#22190f60';ctx.shadowBlur=10;ctx.shadowOffsetY=4;
 ctx.beginPath();ctx.moveTo(-w/2+15,-15);ctx.lineTo(w/2-15,-15);ctx.arc(w/2-15,0,15,-Math.PI/2,Math.PI/2);ctx.lineTo(-w/2+15,15);ctx.arc(-w/2+15,0,15,Math.PI/2,Math.PI*1.5);ctx.closePath();ctx.fillStyle=active?'#17594e':'#fffcf0f7';ctx.fill();
 ctx.shadowColor='transparent';ctx.lineWidth=1.25;ctx.strokeStyle=active?'#ffe3a4':'#ecd6aa';ctx.stroke();
 if(dot){ctx.beginPath();ctx.arc(-w/2+13,0,4,0,6.284);ctx.fillStyle=active?'#ffcf70':'#449576';ctx.fill()}
 ctx.fillStyle=active?'#fffdf4':'#233e33';ctx.textBaseline='middle';ctx.textAlign='center';ctx.fillText(t,dot?6:0,1);ctx.restore()
}
function tag(t,x,y,active=false,dot=false){
 Plaques410.paint(ctx,'c'+t+active+dot,x,y,(b,i,j)=>tagInk410(b,t,i,j,active,dot))
}
function drawImg(im,x,y,h,flip=false,shadow=true){
 if(!ready(im))return;
 let w=im.naturalWidth*h/im.naturalHeight;
 if(shadow)oval(x,y-1,w*.52,Math.min(7,h*.077),'#45302340');
 ctx.save();ctx.translate(x,y);if(flip)ctx.scale(-1,1);ctx.drawImage(im,-w/2,-h,w,h);ctx.restore()
}
function atmosphere(k,t,weather){
 if(weather===1&&k!==3){
 ctx.strokeStyle='#eff6ffad';ctx.lineWidth=1.35;ctx.beginPath()
 for(let i=0;i<94;i++){let y=(t*.48+79*i)%540;let x=(171*i+805-y*.22)%799;ctx.moveTo(x,y);ctx.lineTo(x-3,y+12)}
 ctx.stroke();return}
 let n=[26,14,28,54][k];
 for(let i=0;i<n;i++){
 let u=t/850+i*73, x=(i*113+155+t*.011+19*Math.sin(u*.81))%802-17, y=(i*181+t*(.018+(i%5)*.005)+6*Math.sin(u))%544-15;
 if(k===0)oval(x,y,3.9,1.8,'#ffccdcda',u);
 if(k===1){light(x,y,9,'#fcff9566');oval(x,y,1.7,1.7,'#fffed0')}
 if(k===2){ctx.save();ctx.translate(x,y);ctx.rotate(u);ctx.fillStyle=i%2?'#ffca31':'#ed8627';ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,6,-2.7,-.35);ctx.lineTo(0,1.7);ctx.fill();ctx.restore()}
 if(k===3)oval(x,y,i%3+1,i%3+1,'#fffefaed')
 }}
function roomExtras(s,t,depth){
 if(s.scene==='dorm'){
 Room.paint(s.plus,ctx,depth,false,s.hour)
 }
 if(s.scene==='class'){
 ctx.textAlign='center';ctx.fillStyle='#fffbeada';ctx.font='bold 25px "Noto Serif CJK SC",serif';ctx.fillText(COURSES[typeof course==='number'?course:s.lesson],382,91);
 ctx.font='16px sans-serif';ctx.fillText('已学 '+s.units[typeof course==='number'?course:s.lesson]+' / 20 节',382,124)
 }
 if(s.scene==='shop'){if(s.open){drawImg(props[5],477,191,43,false,false);Store.draw(ctx,t,drawImg,...xy(s.x,s.y,false))}else tag('去申请开店  ›',384,257,true)}
 if(s.scene!=='dorm')tag('返回校园  ↓',384,483,true)
}
// The two painted tiles share one section of paving. Build that section once per season
// below weather, people and light. The edge of the leaves follows the tree crowns.
const Avenue=(()=>{
 const cache=[],r=67,N=r*2,H=1024,W=2*N;
 const colorCache=[];
 function lake(k){
   const image=Park.back;
   if(!image.naturalWidth||k<2)return image;
   if(colorCache[k])return colorCache[k];
   const layer=document.createElement('canvas');layer.width=image.naturalWidth;layer.height=image.naturalHeight;
   const g=layer.getContext('2d',{willReadFrequently:true});
   g.drawImage(image,0,0);
   const map=g.getImageData(0,0,layer.width,layer.height),v=map.data;
   for(let i=0;i<v.length;i+=4){
     let x=i/4%layer.width/layer.width,y=Math.floor(i/4/layer.width)/layer.height;
     if(x>.59&&x<.97&&y>.147&&y<.304)continue;
     let r=v[i],b=v[i+2],m=v[i+1],p=ease((m-b-4)/25)*ease((m-r+28)/32);
     if(y>.44&&y<.535)p*=ease(Math.max((.448-y)*130,(y-.518)*123));
     if(!p)continue;
     if(k===2){
       const hue=15*Math.sin(x*108+y*12)+8*Math.sin(y*83+x*8);
       v[i]+=p*(m*1.28+18-r);v[i+1]+=p*(hue-.29*m);v[i+2]+=p*(.22*m-b)
     }else{
       let frost=ease((m-74)/101),shade=m*.73;
       let L=shade+(1-shade/255)*frost*247;
       v[i]+=(L-r)*p;v[i+1]+=(L+4-m)*p;v[i+2]+=(L+14-b)*p
     }
   }
   g.putImageData(map,0,0);return colorCache[k]=layer
 }

 const ease=x=>{x=Math.min(1,Math.max(0,x));return x*x*(3-2*x)};
 function make(k){
   const a=Art.bg[k],b=lake(k);
   if(!a.naturalWidth||!(b.naturalWidth||b.width))return;
   const cv=document.createElement('canvas');cv.width=W;cv.height=H;
   const d=cv.getContext('2d',{willReadFrequently:true});
   d.imageSmoothingQuality='high';
   d.drawImage(a,N-1536,0,1536,1024);d.drawImage(b,N,0,1536,1024);
   const src=d.getImageData(0,0,W,H).data,out=d.createImageData(W,H);
   for(let j=0;j<H;j++){
    let y=j/2,wave=7*Math.sin(y*.067)+3.5*Math.sin(y*.22)+1.5*Math.cos(y*.7)+1.1*Math.cos(y*1.8);
    for(let i=0;i<W;i++){
     let x=(i-N)/2,f=ease((x+r)/(2*r)),road=ease((y-205)/21)*ease((305-y)/25);
     let t=228+6*f,bot=285-14*f;
     let to=(top,bottom)=>y<t?y+(top-t)*ease((y-195)/(t-195)):y>bot?y+(bottom-bot)*ease((327-y)/(327-bot)):top+(bottom-top)*(y-t)/(bot-t);
     let left=2*to(228,285),right=2*to(234,271);
     const mix=ease(.5+(x-wave*(1-road))/(15+72*road));
     const l=(Math.floor(left)*W+(i<N?i:W-1-i))*4,h=(Math.floor(right)*W+(i>=N?i:W-1-i))*4;
     let n=(j*W+i)*4;
     for(let u=0;u<3;u++){
       let q=l+u,p=h+u;
       out.data[n+u]=(1-mix)*(src[q]+(src[q+4*W]-src[q]||0)*(left%1))+mix*(src[p]+(src[p+4*W]-src[p]||0)*(right%1));
     }
     out.data[n+3]=Math.round(255*ease((r-Math.abs(x))/7))
    }
   }
   d.putImageData(out,0,0);return cache[k]=cv
 }
 function paint(c,a,lake){
  let k=seasonOf(a),patch=cache[k]||make(k);
  if(patch)c.drawImage(patch,lake?-r:768-r,0,2*r,512)
 }
 let panorama=null,season=-1,stamp=-1;
 function scenery(c,a,left,top,z){
  const k=seasonOf(a);
  if(!panorama||season!==k||stamp!==Sun43.key(a)){
   if(!Art.bg[k].naturalWidth||!Park.back.naturalWidth)return false;
   const join=cache[k]||make(k);
   if(!join)return false;
   const cv=panorama||document.createElement('canvas');
   if(!panorama){cv.width=3072;cv.height=1024}
   const d=cv.getContext('2d');
   d.imageSmoothingEnabled=true;d.imageSmoothingQuality='high';
   d.drawImage(Art.bg[k],0,0,1536,1024);
   d.drawImage(lake(k),1536,0,1536,1024);
   d.drawImage(join,1536-N,0);
   Sun43.light(d,a);stamp=Sun43.key(a);
   panorama=cv;season=k
  }
  c.imageSmoothingEnabled=true;c.imageSmoothingQuality='low';
  c.drawImage(panorama,2*left,2*top,1536/z,1024/z,0,0,1536,1024);
  return true
 }
 return {paint,lake,scenery}
})();

function draw(canvas,s,visual,t=0){
 const campus=s.scene==='campus',main=canvas.id!=='preview',k=seasonOf(s),night=s.hour>=18;
 const back=campus?bg[k]:rooms[locs.indexOf(s.scene)];
 ctx=canvas.getContext('2d');ctx.save();if(visual.baked!=null)ctx.scale(2,2);else ctx.scale(canvas.width/W,canvas.height/H);
 ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality=visual.baked?'low':'high';
 if(!ready(back)){ctx.fillStyle='#dae7da';ctx.fillRect(0,0,W,H);ctx.restore();if(!main)back.onload=()=>draw(canvas,s,visual,t);return}
 if(!visual.baked){ctx.drawImage(back,0,0,W,H);if(campus&&main)Avenue.paint(ctx,s,false)}
 if(!visual.baked&&(night||s.hour>=16||(s.weather&&campus))){
 ctx.fillStyle=night?(campus?'#14234391':'#42295336'):s.hour>=16?'#ff984333':s.weather===1?'#34578049':'#42537526';ctx.fillRect(0,0,W,H);
 if(night&&campus)for(let x of [29,216,282,490,550,741]){light(x,185,x===741?27:48,'#ffb035c4');oval(x,185,3,5,'#fff5b9')}
 if(night&&!campus)light(377,125,270,'#ffce884d')
 }
 let[x,y]=visual.localX==null?xy(visual.x,visual.y,campus):[visual.localX,visual.localY];
 if(main&&!s.shot)activeSpots.length=0;
 if(campus){
 Breeze.ground(ctx,s,t,false,visual);if(main)Breeze.alive(ctx,s,t,false,x,visual);let next=['class','class','startup','shop','shop','class','shop','class'][s.quest];
 if(s.plus.focus!==1&&s.quest>=2){let d=Life.tasks(s).find(a=>a[1]<a[2]);next=d?.[3]==='class'?'class':d?.[3]==='partJob'?'canteen':null}if(s.hour>=21||s.energy<8)next='dorm';
 if(main&&s.scene==='campus')next=Muse.target();if(!s.shot)for(let i=0;i<6;i++){if(off42(visual,cx[i%3],102))continue;let p=PLACES[i];tag(p.name,cx[i%3],i<3?122:390,p.id===next,true)}
 const phase=(t/75)%1536;
 const people=[[4,s.hour<12?600:s.hour<17?171:365,252,55,s.hour>=17],[7,130,271,29,false],[5,Math.abs(phase-768),282,56,phase>=768],[6,Math.abs((phase+519)%1536-768),248,51,(phase+519)%1536>=768]];
 for(let [id,n,m,h,mirror] of people){if(off42(visual,n,54))continue;if(id>=4&&id<=6&&s.days40?.together===id-4&&!s.plus.bike)continue;if(id===7&&s.life.catDay===s.day&&!s.plus.bike)continue;if(id!==7&&Park.friend(id-4,s.hour)>=0)continue;
 if(Math.abs(x-n)<35&&Math.abs(y-m)<62)continue;
 drawImg(actors[id],n,m-(id===5||id===6?Math.abs(Math.sin(t/152))*2:0),h,mirror);
 if(main&&!s.shot)activeSpots.push({id,x:n,y:m,r:Math.max(17,h*.31),h});
 }
 if(visual.target){let [a,b]=xy(...visual.target,true);oval(a,b,13,5,'#fff8d085');oval(a,b,8,3,'#e4a639')}
 }else roomExtras(s,t,y);
 if(!visual.ghost&&Number.isInteger(s.skin)&&skins[s.skin]){
 let poses=skins[s.skin],dir=visual.dir||'down';
 let moving=visual.moving,side=dir==='left'||dir==='right';
 let actor=poses[dir==='up'?2:side?1:0];
 if(s.skin===3&&side&&(!moving||Math.sin(t*.029)<0))actor=3;
 let h=campus?75:126+(y-398)*.29;
 if(!campus&&y>440)h=138;
 let foot=y-1-(moving?Math.abs(Math.sin(t*.026))*3.3:0);
 if(main&&!s.shot){
 oval(x,y,23,7,'#ffffffab');oval(x,y,19,5,'#d4a23a9a');
 }
 Motion.actor(ctx,s,x,y-1,h,visual,t,campus);
 if(campus){Breeze.friend(ctx,s,visual,x,y,t);if(!s.plus.bike&&Breeze.rain(s))Breeze.cover(ctx,x+(dir==="left"?-18:18),foot-h+1,t,dir==="left")}
 if(main&&!s.shot){
 const top=Math.max(15,foot-h-(campus&&s.weather===1&&k!==3?41:17)+Math.sin(t/320)*2);
 ctx.save();ctx.translate(x,top);ctx.beginPath();ctx.moveTo(-9,-5);ctx.lineTo(9,-5);ctx.lineTo(0,6);ctx.closePath();ctx.fillStyle='#ffc84a';ctx.lineJoin='round';ctx.lineWidth=3;ctx.strokeStyle='#fff9ea';ctx.stroke();ctx.fill();ctx.restore()
 }}
 if(s.scene==='dorm'){Room.paint(s.plus,ctx,y,true,s.hour);Five.lighting(ctx,s.hour,t);tag('返回校园  ↓',384,483,true)}
 if(!visual.baked&&campus&&(k!==1||night||s.weather===1))atmosphere(k,Motion.slow.matches?1680:t,s.weather);
 ctx.restore()
}
function air(c,a,t){let prev=ctx;ctx=c;atmosphere(seasonOf(a),Motion.slow.matches?1680:t,a.weather);ctx=prev}return {draw,pick,xy,actors,props,rooms,bg,air,Avenue}
})();
