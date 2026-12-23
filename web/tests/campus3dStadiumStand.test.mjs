import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {sceneContext} from './helpers/campus3dScene.mjs';
import {STADIUM_STAND as spec,stadiumStandLayout,standRow,standTop,standAisles} from '../src/views/services/campus3d/stadiumStand.js';
import {createStadium} from '../src/views/services/campus3d/stadiumScene.js';

const pen=()=>new Proxy({},{get:(o,k)=>k in o?o[k]:k==='createLinearGradient'?()=>({addColorStop(){}}):k==='getImageData'?(x,y,w,h)=>({data:new Uint8ClampedArray(w*h*4)}):()=>{}});
const mkCanvas=(width,height)=>{const g=pen();return {width,height,getContext:()=>g};},canvasTex=c=>new THREE.Texture(c);
const world=sceneContext({globals:{mkCanvas,canvasTex}});
world.run(`STADIUM=obb(D.pi.find(q=>q.s==='soccer'&&pCentroid(q.p)[0]<250).p);`);
const ob=world.run('STADIUM'),layout=stadiumStandLayout(ob),built=createStadium(ob,{low:false,mkCanvas,canvasTex,nightMats:[]});
world.ctx.standPosts=built.colliders;world.run('standColliders(STADIUM,standPosts);collisionGrids();rebuildPropGrid();');
const m=world.run('({WCYL,INFO,walkResolve,walkSpot,pip})');
built.group.updateMatrixWorld(true);
const down=(object,x,z)=>new THREE.Raycaster(new THREE.Vector3(x,60,z),new THREE.Vector3(0,-1,0)).intersectObject(object);

test('fifteen narrower canopy bays follow the dated roof silhouette instead of a straight oversized rectangle',()=>{
  assert.equal(spec.bays,15);
  const backMid=layout.roof(7,.5,0),backEnd=layout.roof(0,0,0),frontMid=layout.roof(7,.5,1),frontEnd=layout.roof(0,0,1);
  assert.ok(backEnd[0]-backMid[0]>11,'rear outline curves east at the end');
  assert.ok(frontEnd[0]-frontMid[0]>1,'front edge also tapers');
  assert.ok(frontMid[0]-backMid[0]>frontEnd[0]-backEnd[0]+8);
  // Read off the satellite measurement of 2026-12 (about 1.5 m).
  // This verifies the chosen projected silhouette, not its true ground footprint.
  assert.ok(Math.abs(backMid[0]-131.2)<1.5);
  assert.ok(Math.abs(frontMid[0]-154.7)<1.5);
  assert.ok(Math.abs(layout.roof(0,0,0)[2]-491.7)<1.5);
  assert.ok(Math.abs(layout.roof(14,1,0)[2]-612.7)<1.5);
});

test('the cloth covers each bay where the layout says, rises to the front and arches between the rafters',()=>{
  const cloth=built.meshes.membrane;
  for(let bay=0;bay<15;bay++)for(const t of [.25,.75]){
    const p=layout.roof(bay,.5,t),hits=down(cloth,p[0],p[2]);assert.ok(hits.length,`bay ${bay+1}`);assert.ok(Math.abs(hits[0].point.y-p[1])<.12);
    assert.ok(p[1]-(layout.roof(bay,0,t)[1]+layout.roof(bay,1,t)[1])/2>.8);assert.ok(layout.roof(bay,.5,1)[1]-layout.roof(bay,.5,0)[1]>2);
  }
  for(const mesh of Object.values(built.meshes))assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite),mesh.name);
});

test('seats fill four colour blocks below the roof, leaving aisles, doorways and the booth free',()=>{
  const seats=[],M=new THREE.Matrix4(),c=new THREE.Color();
  built.group.traverse(o=>{if(o.name==='stadium-seats')for(let i=0;i<o.count;i++){o.getMatrixAt(i,M);o.getColorAt(i,c);seats.push({u:M.elements[12],y:M.elements[13],z:M.elements[14],c:c.getHSL({}).h});}});
  assert.equal(seats.length,built.seats);assert.ok(seats.length>2500&&seats.length<4500);
  assert.ok(new Set(seats.map(s=>s.c.toFixed(2))).size>=4);
  for(const s of seats){
    const row=s.z-.52;assert.ok(row<standTop(s.u),'inside the curved upper edge');assert.ok(Math.abs(s.y-standRow(row))<.02);
    for(const a of standAisles(row))assert.ok(Math.abs(Math.abs(s.u)-a)>spec.aisle/2,'no seat in an aisle');
    assert.ok(!(Math.abs(s.u)<3.8&&s.z<64.1),'no seat inside the booth');
  }
  // far copies replace the near ones, never both
  const camera=new THREE.PerspectiveCamera();
  for(const [x,z] of [[ob.cx,ob.cz],[145,552],[900,-900]]){camera.position.set(x,5,z);built.update(camera);let shown=0;built.group.traverse(o=>{if(o.isInstancedMesh&&o.visible)shown+=o.count;});assert.equal(shown,built.seats);}
});

test('every vertex in use has a unit normal, since a zero one turns into black blocks once the night glow is blurred',()=>{
  built.group.traverse(o=>{
    if(!o.isMesh)return;const n=o.geometry.attributes.normal,p=o.geometry.attributes.position,ix=o.geometry.index?.array??[...Array(n.count).keys()];
    for(const i of ix){const l=Math.hypot(n.getX(i),n.getY(i),n.getZ(i));if(!(Math.abs(l-1)<.02))assert.fail(`${o.name} vertex ${i} at ${[p.getX(i),p.getY(i),p.getZ(i)].map(v=>v.toFixed(2))}: ${l}`);}
  });
});

test('the local frame is not mirrored: the stand lies to the west and lettering reads the right way',()=>{
  assert.ok(built.group.matrixWorld.determinant()>0);
  const hit=down(built.meshes.body,143,552);assert.ok(hit.length&&hit[0].point.y>9);assert.equal(down(built.meshes.body,2*ob.cx-143,552).length,0);
});

test('the tapered body leaves the track-side strip clear while the columns remain solid',()=>{
  for(let z=475;z<=627;z+=.5){const q=m.walkResolve(160,z,0,.38);assert.ok(Math.hypot(q[0]-160,q[1]-z)<1e-6,`front strip at ${z}`);}
  const columns=m.WCYL.filter(c=>c[2]===.45);assert.equal(columns.length,16);
  for(const c of columns){const q=m.walkResolve(c[0],c[1],0,.38);assert.ok(Math.hypot(q[0]-c[0],q[1]-c[1])>.38);}
  assert.ok(m.pip(130,551,layout.footprint));assert.equal(m.pip(130,485,layout.footprint),false,'curved ends do not retain a rectangular wall');
});

test('stadium details distinguish observed form from estimated heights and seat rows',()=>{
  const info=m.INFO['体育场'];assert.ok(info.s.includes('15段'));
  assert.ok(info.s.includes('高度、座席排数'));assert.ok(info.s.includes('近似重建'));assert.ok(info.s.includes('背面没有照片'));
  assert.ok(spec.links.some(s=>s.url==='https://jjh.cpu.edu.cn/article/17192'));
});

test('a jump target inside the solid stand base is moved outside instead of trapping a walker in the floor',()=>{
  assert.ok(m.pip(145,551,layout.footprint));
  const point=m.walkSpot(145,551);assert.equal(m.pip(...point,layout.footprint),false);
  const resolved=m.walkResolve(...point,0,.38);assert.ok(Math.hypot(point[0]-resolved[0],point[1]-resolved[1])<1e-6);
});

test('the seats end where the photograph of the north end shows them, and each window beyond has a room behind it',()=>{
  const M=new THREE.Matrix4(),seats=[];
  built.group.traverse(o=>{if(o.isInstancedMesh&&o.name==='stadium-seats')for(let i=0;i<o.count;i++){o.getMatrixAt(i,M);seats.push(M.elements[12]);}});
  assert.ok(seats.length>1000);for(const u of seats)assert.ok(Math.abs(u)<spec.seatEnd,`seat at ${u}`);
  const eye=new THREE.Vector3(),dir=new THREE.Vector3(1,0,0);
  for(const [u,,sill,head] of spec.openings)for(const s of [-1,1]){
    const z=ob.cz+s*u,look=(y)=>new THREE.Raycaster(eye.set(ob.cx+20,y,z).clone(),dir.clone().negate()).intersectObject(built.meshes.body)[0]?.point.x;
    const open=look((sill+head)/2),wall=look(head+.4);assert.ok(wall-open>.4,`opening at ${s*u}: ${wall} ${open}`);
  }
});
