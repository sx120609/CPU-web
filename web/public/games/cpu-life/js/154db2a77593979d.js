const Motion=(()=>{
 const slow=matchMedia('(prefers-reduced-motion:reduce)');
 function line(c,color,size,...a){c.beginPath();c.moveTo(a[0],a[1]);for(let j=2;j<a.length;j+=2)c.lineTo(a[j],a[j+1]);c.lineCap='round';c.lineJoin='round';c.lineWidth=size;c.strokeStyle=color;c.stroke()}
 function dot(c,x,y,r,col){c.fillStyle=col;c.beginPath();c.arc(x,y,r,0,7);c.fill()}
 function cycle(c,t,on,flip,s){
  let phase=on?t/106:1.32,im=Wardrobe.draw(s,1);if(!im.naturalWidth)return;
  c.save();if(flip)c.scale(-1,1);
  for(let x of [-30,29]){
   dot(c,x,-18,18,'#303846');dot(c,x,-18,15.6,'#fff7e1');dot(c,x,-18,14.3,'#ebf7ee95');
   for(let k=0;k<5;k++){let a=Math.PI*k/5-phase*.88;line(c,'#8e9f98',.9,x-15*Math.cos(a),-18-15*Math.sin(a),x+15*Math.cos(a),-18+15*Math.sin(a))}
   dot(c,x,-18,3,'#516559')
  }
  const pants=['#516582','#625745','#484568','#34354a','#384053'][s.style?.fit??s.skin];
  function leg(a,k){
    let x=1+Math.cos(a)*9,y=-18-Math.sin(a)*9,b=-12-Math.cos(a)*4;
    line(c,k?'#352e32':'#302a28',12,10,-45,b,y-16,x,y-3);
    line(c,pants,10,10,-45,b,y-16,x,y-3);line(c,'#e3d3b4',5,x-6,y,x+3,y);line(c,'#fff7eb',4,x-6,y-2,x+3,y-2)
  }
  leg(phase+Math.PI,1);
  line(c,'#176654',3,-30,-18,-20,-44,0,-18,9,-42,29,-18,0,-18);
  line(c,'#33876f',3.5,-20,-41,9,-36);
  line(c,'#313646',2.7,-24,-54,-19,-53,-16,-45);line(c,'#513b31',4,3,-43,15,-43);
  dot(c,0,-18,6,'#314a49');dot(c,0,-18,3,'#f1c169');
  for(let j=0;j<3;j++)line(c,'#d5994d',4,-38-j,-41-j*4,-28+j,-41-j*4);
  let w=88*im.naturalWidth/im.naturalHeight;c.drawImage(im,0,0,im.naturalWidth,im.naturalHeight*.696,5-w/2,-102,w,61.25);
  leg(phase,0);c.restore()
 }
 function blink(c,im,s,w,h){
   let meta=im.blink;if(!meta)return;
   for(let [x,y,r] of meta){
    c.save();c.translate((x/im.naturalWidth-.5)*w,y*h/im.naturalHeight-h);c.scale(w/im.naturalWidth,h/im.naturalHeight);
    c.beginPath();c.ellipse(0,-1,r*.95,r*1.13,0,0,7);c.fillStyle=Wardrobe.paint[s.style?.tone||0];c.fill();
    c.beginPath();c.moveTo(-r*.8,-1);c.quadraticCurveTo(0,r*.65,r*.8,-1);c.lineWidth=2.2;c.strokeStyle='#47261f';c.stroke();c.restore()
   }
 }
 function actor(c,a,x,y,h,v,t,allowBike=true){
  let move=v.moving&&!slow.matches,bike=allowBike&&a.plus?.bike,dir=v.dir||'down',side=dir==='left'||dir==='right',p=dir==='up'?2:side?1:0;
  let im=Wardrobe.draw(a,p);if(!im.naturalWidth)return;
  let w=im.naturalWidth*h/im.naturalHeight,phi=v.gait??(t*.018),phase=Math.sin(phi);
  c.save();c.translate(x,y);
  c.fillStyle='#3827123b';c.beginPath();c.ellipse(0,0,bike?h*.58:w*.4,h*.055,0,0,Math.PI*2);c.fill();
  if(bike){c.scale(h/95,h/95);cycle(c,t,move,dir==='right',a);c.restore();return}
  if(dir==='right')c.scale(-1,1);
  if(move){
   let body=a.style?.fit??a.skin,hip=body===2?.78:.68,iy=hip*h,cy=im.naturalHeight*hip,bob=-(phase*phase)*h*.029;
   for(let j of [-1,1]){
    let k=j===1?0:.5,fold=side?j*phase*.485:0;
    c.save();c.translate(j*w*(body===2?.09:.074),iy-h+bob);
    c.rotate(fold);c.translate(-j*w*(body===2?.09:.074),Math.min(0,j*Math.cos(phi))*h*.045);
    c.drawImage(im,im.naturalWidth*k,cy-1,im.naturalWidth*.5,im.naturalHeight-cy+1,(k-.5)*w,-1,w/2,h-iy+1);c.restore()
   }
   c.transform(1,0,phase*(side?.013:.024),1,0,0);c.drawImage(im,0,0,im.naturalWidth,cy+1,-w/2,bob-h,w,iy+1)
  }else{
   if(!slow.matches){let u=Math.sin(t*.0026+(a.skin||0));c.scale(1-.006*u,1+.012*u)}c.drawImage(im,-w/2,-h,w,h);
   if(!p&&!slow.matches&&(t+351*a.skin)%3890<155)blink(c,im,a,w,h)
  }
  c.restore()
 }
 function vignette(n){
  let sleep=n==='sleep'||n==='rest',cv=document.createElement('canvas');cv.width=920;cv.height=246;cv.className='smallScene';cv.setAttribute('aria-label',sleep?'宿舍休息':'自习桌');
  let host=$('modalBody');if(!modal.open)return;
  host.prepend(cv);
  function animate(t){
   if(!cv.isConnected||!modal.open)return;
   let c=cv.getContext('2d');c.save();c.scale(2,2);
   let im=Art.rooms[sleep?0:s.scene==='class'?1:2];if(im.naturalWidth)c.drawImage(im,0,-72,460,307);
   c.fillStyle=sleep?'#122957b0':'#3d2b1b47';c.fillRect(0,0,460,123);
   let f=Wardrobe.draw(s),w=f.naturalWidth*153/f.naturalHeight;
   if(f.naturalHeight){
    c.save();c.translate(229,163);c.drawImage(f,-w/2,-153,w,153);
    if(sleep||t%3300<150)blink(c,f,s,w,153);c.restore()
   }
   if(sleep){
    line(c,'#ede6cf',40,0,119,460,119);line(c,'#527e8c',82,168,121,308,121);
    for(let i=0;i<3;i++){let b=(t*.00039+i/3)%1;c.font='bold '+(12+8*b)+'px serif';c.fillStyle='#fffad8';c.globalAlpha=Math.sin(Math.PI*b);c.fillText('Z',275+b*34,79-b*61)}
   }else{
    c.fillStyle='#b97b4b';c.fillRect(0,101,460,22);c.fillStyle='#eeb878';c.fillRect(0,101,460,4);
    for(let j of [-1,1]){c.beginPath();c.moveTo(230,91);c.lineTo(230+48*j,81);c.lineTo(230+45*j,106);c.lineTo(230,115);c.fillStyle=j===1?'#d3e6ce':'#fff4d1';c.fill();line(c,'#2d6451',4,230,114,230+45*j,106,230+48*j,83)}
    let k=266+Math.sin(t*.007)*6;line(c,'#bf5d35',3,k,100,k+9,75);dot(c,k+4,89,5,'#ffdbad')
   }
   c.restore();if(!slow.matches)setTimeout(()=>requestAnimationFrame(animate),65)
  }
  animate(performance.now())
 }
 return {actor,vignette,slow}
})();
