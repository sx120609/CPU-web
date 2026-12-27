// Cameras from the campus film. All are live scene views, in site metres.
// Lens length and shift are relative to a 36 mm wide film gate.
export const views = [
  ['镜湖秋色','autumn',16.2,[-315,1.9,160],[-182,9,-30],40,0,0,{ fit:.98, lift:.035 }],
  ['图书馆','summer',14.8,[-150,1.7,62],[-180,13,-28],24,.08,0,{ fit:.84, x:.038 }],
  ['樱花小径','spring',15.6,[8,1.7,-290.6],[120,4,-283.6],32],
  ['银杏大道','autumn',10.6,[-378.7,1.6,283.2],[-357.7,3.6,251],22,0,0,{ fit:1.04, x:.103 }],
  ['求真楼','summer',9.4,[-60,1.7,141],[-86,9,116],24,0,0,{ fit:.85, x:.012 }],
  ['正门','summer',14.4,[-402,1.7,320],[-381,7,288],26,.04],
  ['初雪','winter',9.4,[-238,1.7,26],[-180,13,-40],24,.05,.008,{ fit:.84, clear:10 }],
  ['江宁校区','summer',15.8,[-450,95,230],[-170,8,-40],30],
  ['暮色','summer',19.25,[-450,95,230],[-170,8,-40],30],
  ['夜读','summer',19.5,[-213.4,1.7,24.2],[-176,13,-32],22,.05,0,{ fit:.74 }],
];
const seasons = { spring:'春', summer:'夏', autumn:'秋', winter:'冬' };
const two = (v) => String(v).padStart(2,'0');
const clamp = (v,a,b) => Math.max(a, Math.min(v,b));

export function composeView(camera, target, view, width, height, pan, tilt, zoom) {
  const [, , , [x,y,z], [tx,ty,tz], lens, shift = 0, offset = 0, portrait = {}] = view;
  const dist = Math.hypot(tx-x, tz-z);
  const rise = (ty-y)/dist * lens/36, level = Math.abs(rise) < .16;
  // Keep verticals parallel for architectural shots. Preserve more of the
  // skyline on a tall phone, instead of zooming in on a single window.
  const aspect = width/height, tall = clamp((1.38-aspect)/.84,0,1);
  const gate = width / clamp(aspect, 1.16 + ((portrait.fit ?? 1.16)-1.16)*tall, 2.1);
  const dx = offset + (portrait.x || 0)*tall;
  const dy = shift + (level ? rise : 0) + (portrait.lift || 0)*tall;
  camera.position.set(x,y,z); camera.up.set(0,1,0); target.set(tx,ty,tz);
  camera.lookAt(tx,level ? y : ty,tz);
  camera.rotateOnWorldAxis(camera.up, pan); camera.rotateX(tilt);
  camera.fov = 360/Math.PI * Math.atan(18 * gate / (lens * width));
  camera.zoom = zoom;
  camera.setViewOffset(width,height,dx * gate * 16/9,-dy * gate * 16/9,width,height);
  camera.updateProjectionMatrix(); camera.updateMatrixWorld();
}

function element(parent, name, attrs, text) {
  const item = document.createElement(name);
  for (const [k,v] of Object.entries(attrs)) item.setAttribute(k,v);
  if (text) item.textContent = text;
  parent.appendChild(item);
  return item;
}
function action(parent, id, name, path, label) {
  const button = element(parent,'button',{ type:'button', id, 'aria-label':name, title:name });
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24'); svg.setAttribute('aria-hidden','true');
  const icon = document.createElementNS(svg.namespaceURI,'path');
  icon.setAttribute('d',path); svg.appendChild(icon); button.appendChild(svg);
  if (label) element(button,'span',{},label);
  return button;
}

export function viewfinder({ app, rail, camera, target, enter, setLight, leave }) {
  const trigger = action(rail,'viewsOpen','校园取景','M3 7h4l2-3h6l2 3h4v13H3z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0');
  trigger.className = 'glass round';
  const panel = element(app,'section',{ class:'views', tabindex:'-1', hidden:'', 'aria-label':'校园取景' });
  const surface = element(panel,'div',{ class:'views-pan', 'aria-hidden':'true' });
  const back = action(panel,'viewsBack','返回地图','M14 5l-7 7 7 7','返回地图');
  const reset = action(panel,'viewsReset','恢复取景角度','M4 5v5h5M4 10a8 8 0 1 1 1 7');
  const caption = element(panel,'div',{ class:'views-caption', 'aria-live':'polite', 'aria-atomic':'true' });
  const meta = element(caption,'div',{}), title = element(caption,'strong',{});
  const nav = element(panel,'div',{ class:'views-nav' });
  const prev = action(nav,'viewsPrev','上一处','M15 5l-7 7 7 7');
  const count = element(nav,'span',{});
  const next = action(nav,'viewsNext','下一处','M9 5l7 7-7 7');
  const pointer = new Map();
  let index = 0, pan = 0, tilt = 0, zoom = 1, saved;
  const render = () => {
    if (!saved || !app.clientWidth || !app.clientHeight) return;
    composeView(camera,target,views[index],app.clientWidth,app.clientHeight,pan,tilt,zoom);
  };
  function center() {
    pan = tilt = 0; zoom = 1; pointer.clear(); render();
  }
  function show(i) {
    index = (i+views.length)%views.length;
    const [name, season, time] = views[index], minutes = Math.round(time * 60);
    title.textContent = name;
    meta.textContent = seasons[season] + '  ·  ' + two(Math.floor(minutes/60)) + ':' + two(minutes%60);
    count.textContent = two(index+1) + ' / ' + two(views.length);
    center();
    setLight(season,time);
  }
  function open() {
    if (saved) return;
    saved = { camera: camera.clone(), target: target.clone(), scene: enter() };
    app.classList.add('framing'); panel.hidden = false;
    show(index); panel.focus({ preventScroll:true });
  }
  function close() {
    if (!saved) return;
    app.classList.remove('framing'); panel.hidden = true;
    const old = saved; saved = null; pointer.clear();
    camera.copy(old.camera, false); target.copy(old.target);
    if (app.clientHeight) camera.aspect = app.clientWidth / app.clientHeight;
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    leave(old.scene); trigger.focus({ preventScroll:true });
  }
  trigger.onclick = open; back.onclick = close; reset.onclick = center;
  next.onclick = () => show(index+1); prev.onclick = () => show(index-1);
  panel.addEventListener('keydown', e => {
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowLeft') show(index-1);
    else if (e.key === 'ArrowRight') show(index+1);
    else if (e.key === 'Home') center();
    else return;
    e.preventDefault(); e.stopPropagation();
  });
  const point = e => [e.clientX,e.clientY];
  const distance = () => {
    const [[x,y],[a,b]] = pointer.values();
    return Math.max(1,Math.hypot(x-a,y-b));
  };
  surface.onpointerdown = e => {
    if (e.button !== 0) return;
    panel.focus({preventScroll:true});
    surface.setPointerCapture(e.pointerId); pointer.set(e.pointerId,point(e));
  };
  surface.onlostpointercapture = e => pointer.delete(e.pointerId);
  surface.onpointermove = e => {
    const p = pointer.get(e.pointerId); if (!p) return;
    const span = pointer.size === 2 ? distance() : 0;
    pointer.set(e.pointerId,point(e));
    if (span) zoom = clamp(zoom * distance()/span,.75,4);
    else if (pointer.size === 1) {
      const step = camera.fov * Math.PI / (180 * Math.max(1,app.clientHeight) * zoom);
      pan += (e.clientX-p[0])*step; tilt = clamp(tilt+(e.clientY-p[1])*step,-1.16,1.16);
    }
    render();
  };
  surface.ondblclick = center;
  surface.addEventListener('wheel', e => {
    e.preventDefault(); zoom = clamp(zoom*Math.exp(-e.deltaY*.0012),.75,4); render();
  },{ passive:false });
  return {
    render,
    get active() { return !!saved; },
    get clearRadius() { return saved ? views[index][8]?.clear ?? 0 : 0; },
  };
}
