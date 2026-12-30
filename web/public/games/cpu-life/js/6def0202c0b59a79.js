// Portable visits. Only public fields and an optional nickname are encoded in a card.
const Post=(()=>{
 const souvenir=['春樱书签','夏夜星图','银杏小笺','雪人贴纸'];
 const wishes=['收下这片花瓣，愿你顺利通过下一场考试。','送你一片星空，忙完也记得抬头。','愿今天的每一笔小生意都有收获。','等下雪了，一起回学校看看吧。'];
 let guest='',which=0;
 function unpack(value){
  let str=String(value).trim().split('#visit=').pop();
  if(str.length>280)return null;let full=str,decor=str.match(/~L([a-z0-9.]+)$/);if(decor)str=str.slice(0,-decor[0].length);
  let m=str.match(/^CPU-V1-([0-3])([0-4])([0-3])([0-3])([0-2])([0-5])([0-5])([0-4])([0-3])([0-3])([0-3])(?:-([A-Za-z0-9%_.!~*'()-]+))?$/);
  if(!m)return null;
  let [skin,fit,tone,dye,spec,room,level,year,club,season,gift]=m.slice(1,12).map(Number);
  let nickname;try{nickname=safeName(decodeURIComponent(m[12]||''))}catch{return null}
  let interior=Room.parse(decor?.[1],room);if(!interior)return null;return {interior,skin,style:{fit,tone,dye,spec},room,level,year,club:club-1,season,gift,nickname,code:full}
 }
 function pack(p,gift,named){
  let a=p.style,name=named?safeName(p.nickname):'';
  let raw='CPU-V1-'+[p.skin,a.fit>4?3:a.fit,a.tone,a.dye,a.spec,p.room,p.open?p.shopLevel:0,p.life.year,p.life.club+1,seasonOf(p),gift].join('');
  try{if(name)raw+='-'+encodeURIComponent(name).replace(/~/g,'%7E')}catch{}
  return raw+(p.room===p.plus.owned.length?Room.pack(p.plus):'')
 }
 function outbox(){
  pop('寄一张校园明信片','<div class="friendRow"><img alt="" class="peer" src="'+Wardrobe.url(s)+'"><span>让同学来串门<small>卡片会带上造型、学年、季节、社团、宿舍装修与店铺等级。资金、答案和完整存档留在本机。</small></span></div>'+
  (s.nickname?'<label class="signcard"><input id="withName" type="checkbox"> 署上我的昵称「'+escapeText(s.nickname)+'」</label>':'')+sub('选一份纪念品')+'<div class="pairs">'+souvenir.map((x,i)=>button('gift',x,i)).join('')+'</div><small>纪念品不花钱，仅供收藏。收件人可以回寄自己的名片。</small>'+button('post','回到收件箱'))
 }
 function share(i){
  let code=pack(s,i,!!$('withName')?.checked),online=/^https?:$/.test(location.protocol),link=online?HostPage+'#visit='+code:code;
  pop('我的明信片 · '+souvenir[i],'<img class="cover" alt="" src="'+ASSETS.seasons[i]+'"><p>'+wishes[i]+'</p><textarea class="codefield" aria-label="我的明信片" id="duelLink" rows="3" readonly>'+escapeText(link)+'</textarea>'+button('dcopy',online?'复制拜访链接':'复制明信片码','','primary')+'<small>把上方内容发给同学，在「同学互动」里选择「明信片」即可打开。这是寄出时的校园快照。</small>'+button('outbox','重新搭配'))
 }
 function inbox(){
  let cards=s.life.cards.map(unpack).filter(Boolean),count=new Set(cards.map(c=>c.gift)).size;
  pop('同学互访 · 明信片',button('outbox','邀请同学来我的宿舍','','primary')+sub('打开同学的明信片')+'<input id="letter" class="codefield" placeholder="粘贴明信片码或拜访链接" aria-label="粘贴明信片码或拜访链接" maxlength="1800"><div class="err" id="mailerr"></div>'+button('openpost','去串门')+sub('我的纪念品 · '+count+' / 4')+
  '<div class="pairs">'+souvenir.map((x,i)=>'<div class="stamp '+(cards.some(c=>c.gift===i)?'got':'')+'">'+(cards.some(c=>c.gift===i)?'✓ ':'')+x+'</div>').join('')+'</div>'+sub('收藏的明信片 · '+cards.length+' / 8')+
  cards.map((g,i)=>button('postview','<span>'+escapeText(g.nickname||'药大同学')+' · '+Life.years[g.year]+'</span><b>'+souvenir[g.gift]+' ›</b>',i,'goalLine')).join('')+
  '<p class="muted">可查看同学分享时的宿舍、店铺和造型，拍一张双人合照。收藏保存在本机，可随主线存档一起导出。</p>'+button('duel','返回同学互动'))
 }
 function read(input,scene=0){
  let g=unpack(input);
  if(!g){if($('mailerr')&&modal.open)$('mailerr').textContent='这张明信片不完整，请重新粘贴。';else toast('明信片不完整，请重新分享。');return}
  guest=g.code;which=scene;
  const stored=s.life.cards.includes(guest);
  pop((g.nickname||'药大同学')+'的明信片','<div class="lineapart"><b>'+Life.years[g.year]+' · '+(Life.clubs[g.club]||'校园漫游')+'</b><small>'+souvenir[g.gift]+'</small></div>'+
   '<div id="postImage"></div><div class="seasonpick">'+button('postscene','宿舍',0,scene===0?'sel':'')+button('postscene','校园',1,scene===1?'sel':'')+(g.level?button('postscene','药店 Lv.'+g.level,2,scene===2?'sel':''):'')+'</div><small>左边是同学寄来的造型，右边是你。点击或长按图片可保存合照。</small>'+
   notice(wishes[g.gift])+(stored?button('unpost','移出收藏'):button('keep','收藏明信片与纪念品','','primary'))+button('outbox','回寄一张')+button('post','收件箱'));
  const dest=$('postImage');
  Promise.all([...Art.actors,...Art.rooms,...Art.bg,...Art.props].map(x=>x.decode?x.decode().catch(()=>{}):Promise.resolve())).then(()=>{
   if($('postImage')!==dest)return;
   let cv=document.createElement('canvas');cv.width=1200;cv.height=910;
   let ctx=cv.getContext('2d');ctx.fillStyle='#fff9e8';ctx.fillRect(0,0,1200,910);
   let bg=scene===1?Art.bg[g.season]:Art.rooms[scene===0?0:5];ctx.drawImage(bg,0,0,1200,800);
   function draw(im,x,y,h){let w=im.naturalWidth*h/im.naturalHeight;ctx.drawImage(im,x-w/2,y-h,w,h)}
   if(!scene){
    ctx.save();ctx.scale(1200/768,800/512);Room.paint(g.interior,ctx);ctx.restore();
   }
   if(scene===2)draw(Art.props[5],735,295,72);
   for(let [who,x] of [[g,462],[s,738]]){
    ctx.fillStyle='#342b233d';ctx.beginPath();ctx.ellipse(x,709,107,19,0,0,Math.PI*2);ctx.fill();draw(Wardrobe.draw(who),x,709,420)
   }
   ctx.fillStyle='#174c3d';ctx.font='bold 36px serif';ctx.fillText('药大人生   /   '+['来宿舍坐坐','钟楼下的合照','小店开张啦'][scene],45,867);
   ctx.fillStyle='#916b36';ctx.font='bold 28px sans-serif';ctx.textAlign='right';ctx.fillText(['春樱','盛夏','金秋','冬雪'][g.season]+'   ·   CPUlife',1155,864);
   let photo=document.createElement('img');photo.src=cv.toDataURL('image/png');photo.id='photo';photo.alt='双人合照';photo.onclick=()=>{let a=document.createElement('a');a.href=photo.src;a.download='CPUlife-同学合照.png';document.body.appendChild(a);a.click();a.remove()};dest.appendChild(photo)
  })
 }
 function handle(cmd,i){
  switch(cmd){
   case 'post':inbox();break;
   case 'outbox':outbox();break;
   case 'gift':share(i);break;
   case 'openpost':read($('letter').value);break;
   case 'postscene':read(guest,i);break;
   case 'postview':read(s.life.cards[i]);break;
   case 'keep':if(s.life.cards.length>=8){toast('收藏已满，先移出一张再收藏。');break}
    if(guest&&!s.life.cards.includes(guest)){s.life.cards.unshift(guest);save()}read(guest,which);break;
   case 'unpost':s.life.cards=s.life.cards.filter(c=>c!==guest);save();inbox();break;
   default:return false
  }
  return true
 }
 return {read,pack,unpack,handle}
})();
