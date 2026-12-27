// The car frame is right-handed: +X forward, +Y up. Instruments live on
// the car, so the needles, map and mirrors move with the suspension.
import * as THREE from 'three';
import cockpitUrl from './roaming/campus_cockpit.glb?url';

function freeModel(root) {
  const resources=new Set();
  root.removeFromParent();
  root.traverse(obj=>{
    if (!obj.isMesh) return;
    resources.add(obj.geometry);
    for (const material of [].concat(obj.material)) {
      resources.add(material);
      for (const value of Object.values(material)) if (value?.isTexture) resources.add(value);
    }
  });
  for (const r of resources) {
    r.dispose?.();
    if (r.isTexture) r.image?.close?.();
  }
}
const fraction=x=>Math.max(0,Math.min(1,x));
const needle=value=>(250*fraction(value)-125)*Math.PI/180;

function instrumentMap(material, mapData) {
  if (!material?.map?.image || typeof document==='undefined' || !mapData) return null;
  const canvas=document.createElement('canvas');
  canvas.width=512;canvas.height=288;
  const g=canvas.getContext('2d');
  if (!g) return null;
  const cover=material.map, hud=cover.image, image=new THREE.CanvasTexture(canvas);
  image.flipY=false;image.colorSpace=THREE.SRGBColorSpace;
  image.minFilter=THREE.LinearFilter;image.generateMipmaps=false;
  material.emissiveMap=material.map=image;
  const {roads, water, buildings}=mapData;
  let at=-Infinity, px=Infinity, pz=Infinity, angle=Infinity;
  function trace(p,close) {
    if (!p?.length) return;
    g.moveTo(p[0][0],p[0][1]);
    for(let i=1;i<p.length;i++)g.lineTo(p[i][0],p[i][1]);
    if(close)g.closePath();
  }
  return {
    draw(d,now) {
      if (now-at<152 || (Math.abs(d.x-px)+Math.abs(d.z-pz)<.45 && Math.abs(angle-d.a)<.025)) return;
      px=d.x;pz=d.z;angle=d.a;at=now;
      g.fillStyle='#112635';g.fillRect(0,0,512,288);
      g.save();g.translate(256,123);g.scale(1.25,1.25);g.translate(-px,-pz);
      g.fillStyle='#245c7b';
      for(const w of water) {
        g.beginPath();for(const r of w.outer)trace(r,true);for(const r of w.inner)trace(r,true);g.fill('evenodd');
      }
      g.lineJoin='round';g.lineCap='round';g.beginPath();
      for(const r of roads)if(!r.bare&&r.t!=='proposed'&&r.t!=='construction')trace(r.p,false);
      g.lineWidth=5.7;g.strokeStyle='#496979';g.stroke();
      g.lineWidth=1.4;g.strokeStyle='#b9d6db';g.stroke();
      g.fillStyle='#29475a';g.strokeStyle='#577083';g.lineWidth=1.3;
      for(const b of buildings) {
        g.beginPath();for(const r of b.parts||[b.p])trace(r,true);g.fill();g.stroke();
      }
      g.restore();g.save();g.translate(256,123);g.rotate(d.a);
      g.fillStyle='#6af1d947';g.beginPath();g.arc(0,0,26,0,Math.PI*2);g.fill();
      g.fillStyle='#aefff4';g.strokeStyle='#0e514d';g.lineWidth=3;
      g.beginPath();g.moveTo(18,0);g.lineTo(-12,12);g.lineTo(-5,0);g.lineTo(-12,-12);g.closePath();g.stroke();g.fill();g.restore();
      // Preserve the original header, compass and climate controls.
      const tex=(x,y,w,h)=>g.drawImage(hud,x*1.5,y*1.5,w*1.5,h*1.5,x,y,w,h);
      tex(12,11,121,33);tex(435,12,65,26);tex(0,235,512,53);
      image.needsUpdate=true;
    },
    detach() { material.map=material.emissiveMap=cover;image.dispose(); },
  };
}

export function createDriverCabin({scene,renderer,quality,mapData,load}={}) {
  const rear=new THREE.PerspectiveCamera(38,3.26,.72,193);
  const look=new THREE.Vector3();
  let model, waiting, brokenUntil=0, disposed=false, panel, rearTarget, rearMat, mirror, originalMirror;
  let lastRear=-Infinity,wipeAt=-Infinity,lastPaint=-1;
  const mats=new Map(), nodes={};
  function request() {
    if(disposed||model||waiting||performance.now()<brokenUntil)return;
    waiting=Promise.resolve().then(async()=>{
      if(load)return load(cockpitUrl);
      const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
      if(!disposed)return new GLTFLoader().loadAsync(cockpitUrl);
    }).then(gltf=>{
      const root=gltf?.scene;
      if(!root)return;
      if(disposed){freeModel(root);return;}
      root.traverse(o=>{
        if(o.name)nodes[o.name]=o;
        if(!o.isMesh)return;
        o.castShadow=false;o.receiveShadow=false;
        for(const m of [].concat(o.material))mats.set(m.name,m);
      });
      if(!nodes.Steering || !nodes.SpeedNeedle || !nodes.PowerNeedle || !nodes.Wipers) {
        freeModel(root);throw Error('Incomplete driver model');
      }
      panel=instrumentMap(mats.get('Navigation'),mapData);
      mirror=nodes.RearMirror;
      originalMirror=mirror?.material;
      root.visible=false;scene.add(root);
      model=root;
    }).catch(()=>{brokenUntil=performance.now()+30000;}).finally(()=>{waiting=null;});
  }
  function hide() {
    if(model)model.visible=false;
    wipeAt=-Infinity;lastRear=-Infinity;
  }
  function reflect(d,now,fast) {
    if(!mirror || quality!=='high' || !renderer) return;
    if(!fast){
      mirror.material=originalMirror;
      lastRear=-Infinity;
      return;
    }
    if(now-lastRear<136)return;
    lastRear=now;
    if(!rearTarget) {
      rearTarget=new THREE.WebGLRenderTarget(384,118,{depthBuffer:true,stencilBuffer:false});
      rearTarget.texture.repeat.set(-1,-1);rearTarget.texture.offset.set(1,1);
      rearMat=new THREE.MeshBasicMaterial({map:rearTarget.texture,side:THREE.DoubleSide,color:0xd1d9df});
    }
    const current=renderer.getRenderTarget(),shadows=renderer.shadowMap.needsUpdate;
    const x=Math.cos(d.a),z=Math.sin(d.a);
    rear.position.set(d.x-x*1.2,d.y+1.31,d.z-z*1.2);
    rear.lookAt(look.set(d.x-x*18,d.y+1.07,d.z-z*18));
    model.visible=false;renderer.shadowMap.needsUpdate=false;
    try {
      renderer.setRenderTarget(rearTarget);renderer.clear();renderer.render(scene,rear);
      mirror.material=rearMat;
    } finally {
      renderer.setRenderTarget(current);renderer.shadowMap.needsUpdate=shadows;model.visible=true;
    }
  }
  function update(d,night,lights,fast,now=performance.now()) {
    if(disposed)return false;
    if(!model){request();return false;}
    model.position.copy(d.root.position);model.quaternion.copy(d.root.quaternion);
    model.visible=true;
    const paint=d.bodyMat.color.getHex();
    if(paint!==lastPaint){mats.get('Paint')?.color.copy(d.bodyMat.color);lastPaint=paint;}
    nodes.Steering.rotation.x=-d.steer*2.03;
    nodes.SpeedNeedle.rotation.x=needle(Math.abs(d.v)*3.6/180);
    nodes.PowerNeedle.rotation.x=needle(d.braking ? .02 : .054+.51*Math.abs(d.power||0)+.44*Math.abs(d.v)/26);
    const sweep=fraction((now-wipeAt)/1330);
    const blade=.5-.5*Math.cos(sweep*2*Math.PI);
    const weights=nodes.Wipers.morphTargetInfluences;
    if(weights)for(let i=0;i<weights.length;i++)weights[i]=Math.max(0,1-Math.abs(6*blade-i-1));
    const emissive=(name,power)=>{const m=mats.get(name);if(m)m.emissiveIntensity=power;};
    emissive('Cabin',1+night*2.55);
    emissive('InteriorLight',.27+night*.48);
    emissive('Headlight',lights?2.96:.025);
    emissive('Taillight',d.braking?4.3:lights?1.18:.072);
    emissive('Navigation',.94-night*.4);
    emissive('Instruments',1.03-night*.26);
    panel?.draw(d,now);
    reflect(d,now,fast);
    return true;
  }
  return {
    hide,update,
    wipe(){wipeAt=performance.now();},
    dispose(){
      if(disposed)return;
      disposed=true;
      if(mirror)mirror.material=originalMirror;
      panel?.detach();rearMat?.dispose();rearTarget?.dispose();
      if(model)freeModel(model);
      mats.clear();model=null;
    },
  };
}
