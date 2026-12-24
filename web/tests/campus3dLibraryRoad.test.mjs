import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as THREE from 'three';
import * as metadata from '../src/views/services/campus3d/placeMetadata.js';
import * as construction from '../src/views/services/campus3d/constructionSites.js';
import * as research from '../src/views/services/campus3d/researchCenters.js';
import * as graduate from '../src/views/services/campus3d/graduateResidences.js';
import * as access from '../src/views/services/campus3d/coveredAccess.js';
import * as corrections from '../src/views/services/campus3d/corrections/index.js';

const base=new URL('../src/views/services/campus3d/',import.meta.url);
const source=readFileSync(new URL('app.js',base),'utf8');
const data=JSON.parse(readFileSync(new URL('osm-data.json',base),'utf8'));
const outer=JSON.parse(readFileSync(new URL('osm-outer.json',base),'utf8'));
const fn=name=>{const s=source.indexOf(`function ${name}(`),e=source.indexOf('\nfunction ',s+1);return source.slice(s,e);};
const ctx=vm.createContext({
  THREE,...metadata,...construction,...research,...access,...corrections,...graduate,opts:{data,outer},root:{querySelector(){}},matchMedia:()=>({matches:false}),navigator:{hardwareConcurrency:8},
  MAT:{stone:{},stoneWarm:{},'roof:light':{}},plainMat:()=>({}),baseAO:x=>x,
  // Roof clutter and lettering do not affect eye-level wall crossings; ground
  // walls, portico, terraces, columns, flags and rock geometry execute unchanged.
  roofClutter(){},addSign(){},addImageSign(){},NIGHT_MATS:[],uTime:{value:0},mkCanvas:()=>({getContext:()=>({fillRect(){}})}),canvasTex:()=>({repeat:{set(){}}}),FLAGS:[],LIB_PLAZA:{},LIB_TREES:[],STEP_SURF:[],
});
vm.runInContext([
  source.slice(source.indexOf('const D ='),source.indexOf('const stage =')),
  source.slice(source.indexOf('class GB {'),source.indexOf('function textCanvas(')),
  fn('framedUpper'),fn('addGeo'),source.slice(source.indexOf('function addDisc('),source.indexOf('const STEP_SURF =')),
  source.slice(source.indexOf('const correctionKit ='),source.indexOf('function buildCorrections(')),
  'const addFenceRect=0,inCoasterWay=0,boardwalk=0,pavilion=0,roadBridge=0,groundAt=0,inWater=0; const library=BLD.find(b=>b.name==="图书馆"); library.raise(correctionKit(),library);',
].join('\n'),ctx);
const model=vm.runInContext('({D,BUFS,WSEG,sampleAt,cumLen})',ctx);
const oldManual=[[-278,245],[-250,200],[-206,154],[-194.5,141],[-186,114],[-172.4,60.6],[-160,20],[-140,0],[-108,-36],[-89,-58],[-66,-84]];
function wallHits(path) {
  const hits=[];
  for(let i=1;i<path.length;i++) {
    const a=path[i-1],b=path[i],dx=b[0]-a[0],dz=b[1]-a[1];
    for(const w of model.WSEG) {
      if(w[4]>=1.3||w[5]<=1.3)continue;
      const ex=w[2]-w[0],ez=w[3]-w[1],den=dx*ez-dz*ex;
      if(Math.abs(den)<1e-9)continue;
      const u=((w[0]-a[0])*ez-(w[1]-a[1])*ex)/den,v=((w[0]-a[0])*dz-(w[1]-a[1])*dx)/den;
      if(u>0&&u<1&&v>=0&&v<=1)hits.push([a[0]+dx*u,a[1]+dz*u]);
    }
  }
  return hits;
}

test('the former manual Yicheng line crosses actual library walls at pedestrian height',()=>{
  assert.ok(wallHits(oldManual).length>0,'fixture must reproduce the old rendered collision, not merely a footprint overlap');
});

test('Yicheng uses the image-supported source centerline without crossing library walls',()=>{
  const road=model.D.r.find(r=>r.n==='以诚路'),original=data.r.find(r=>r.n==='以诚路');
  // The paving ends square at 济群路, 14 m short of the junction node; the rest of the line is the source's, and so is
  // the direction of the shortened end. A bare link joins the two for walking.
  assert.deepEqual(Array.from(road.p,p=>Array.from(p)).slice(1),original.p.slice(1));
  const [[x,z],[x0,z0],[x1,z1]]=[road.p[0],...original.p],l=Math.hypot(x1-x0,z1-z0);
  assert.ok(Math.abs((x-x0)*(z1-z0)-(z-z0)*(x1-x0))/l<.1);
  assert.ok(Math.abs(Math.hypot(x-x0,z-z0)-13.7)<.3);
  assert.ok(model.D.r.some(r=>r.bare&&r.p.length===2&&Math.hypot(r.p[0][0]-x0,r.p[0][1]-z0)<.01&&Math.hypot(r.p[1][0]-x,r.p[1][1]-z)<.01));
  assert.equal(wallHits(road.p).length,0);
  assert.equal(road.wide,24,'retains the paved boulevard, not a newly narrowed road');
});

test('the source centerline is also clear in the generated triangle mesh',()=>{
  const meshes=Object.values(model.BUFS).map(b=>new THREE.Mesh(b.geo(),new THREE.MeshBasicMaterial({side:THREE.DoubleSide})));
  meshes.forEach(m=>m.updateMatrixWorld());
  const road=model.D.r.find(r=>r.n==='以诚路'),c=model.cumLen(road.p),L=c[c.length-1];
  const ray=new THREE.Raycaster();
  for(let s=0;s<L;s+=0.5){
    const a=model.sampleAt(road.p,c,s),b=model.sampleAt(road.p,c,Math.min(L,s+0.5));
    const dir=new THREE.Vector3(b.x-a.x,0,b.z-a.z),length=dir.length();
    ray.set(new THREE.Vector3(a.x,1.3,a.z),dir.normalize());ray.far=length;
    // The ring with the lettering 我是中国药大人 stands on a lawn in the middle of the avenue since November 2026.
    if(Math.hypot((a.x+b.x)/2+264,(a.z+b.z)/2-221.8)<5)continue;
    assert.equal(ray.intersectObjects(meshes,false).length,0,`wall crossing near ${a.x},${a.z}`);
  }
  meshes.forEach(m=>{m.geometry.dispose();m.material.dispose();});
});
