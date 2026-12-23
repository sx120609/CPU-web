import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as metadata from '../src/views/services/campus3d/placeMetadata.js';
import * as graduate from '../src/views/services/campus3d/graduateResidences.js';
import { sceneContext } from './helpers/campus3dScene.mjs';

const {run}=sceneContext({globals:{groundAt:()=>0}});
const model=run(`const building=BLD.find(b=>b.name===GRADUATE_RESIDENCE.name);OWNER=BLD.indexOf(building);building.raise(correctionKit(),building);OWNER=-1;BLD.forEach((b,i)=>BGRID.add(i,b.bb));
  ({building,BUFS,pArea,pip,camBlocked,camFloor,INFO})`);
const c=graduate.GRADUATE_RESIDENCE;
const points={north:[540,-366],link:[526,-342],south:[596,-305]};

test('two slabs, a low hall between them, a stair and a low wing keep two dorm identities',()=>{
  const b=model.building,area=p=>Math.abs(model.pArea(p));
  assert.deepEqual(Array.from(b.volumes,v=>v.role),['north','link','south','stair','wing']);
  assert.deepEqual(Array.from(b.parts),Array.from(b.volumes,v=>v.p),'walls, paint and picking use the volumes');
  for(const role of ['north','south'])assert.ok(area(b.volumes.find(v=>v.role===role).p)>1300,`${role} slab`);
  for(const [role,point] of Object.entries(points)) {
    assert.equal(b.volumes.filter(v=>model.pip(...point,v.p)).length,1);
    assert.ok(model.pip(...point,b.volumes.find(v=>v.role===role).p));
  }
  assert.deepEqual(metadata.dormSummary([b]).codes,['H6','H7']);
});

test('rendered roof heights and camera occupancy agree over the low link and both towers',()=>{
  const meshes=Object.values(model.BUFS).map(b=>new THREE.Mesh(b.geo(),new THREE.MeshBasicMaterial({side:THREE.DoubleSide})));
  meshes.forEach(m=>m.updateMatrixWorld());
  for(const [role,[x,z]] of Object.entries(points)) {
    const roof=role==='link'?c.modelLinkRoof:c.modelTowerRoof;
    const ray=new THREE.Raycaster(new THREE.Vector3(x,40,z),new THREE.Vector3(0,-1,0));
    const hits=ray.intersectObjects(meshes,false);
    assert.ok(hits.length);
    assert.ok(Math.abs(hits[0].point.y-roof)<1e-5,`${role} rendered roof`);
    assert.ok(model.camBlocked(x,1.65,z),`${role} remains solid at ground level`);
    assert.equal(model.camBlocked(x,12,z),role!=='link',`${role} upper airspace`);
    const parapet=role==='link'?c.modelLinkParapet:c.modelTowerParapet;
    assert.ok(Math.abs(model.camFloor(x,z)-(roof+parapet+1.8))<1e-8,`${role} camera floor`);
  }
  meshes.forEach(m=>{m.geometry.dispose();m.material.dispose();});
});

test('the lower connection no longer produces a wall across mid-height sightlines',()=>{
  const meshes=Object.values(model.BUFS).map(b=>new THREE.Mesh(b.geo(),new THREE.MeshBasicMaterial({side:THREE.DoubleSide})));
  meshes.forEach(m=>m.updateMatrixWorld());
  const ray=new THREE.Raycaster(new THREE.Vector3(500,12,-336),new THREE.Vector3(1,0,0),0,65);
  assert.equal(ray.intersectObjects(meshes,false).length,0);
  ray.ray.origin.y=1.65;
  assert.ok(ray.intersectObjects(meshes,false).length>0,'ground wall is retained');
  meshes.forEach(m=>{m.geometry.dispose();m.material.dispose();});
});

test('details keep heights, ground registration and individual building numbers qualified',()=>{
  const info=model.INFO[c.name];
  assert.match(info.d,/尚未确认南北单栋与楼号/);
  assert.match(info.s,/模型估算/);
  assert.match(info.s,/屋顶侧向偏移未作为基底坐标/);
  assert.ok(info.links.some(s=>s.url.includes('a209587')));
  const facts=metadata.buildingFacts({unit:true},[model.building]);
  assert.ok(facts.some(([k,v])=>k==='模型体量'&&v==='两栋主体 · 低层连接体'));
  assert.ok(facts.some(([k])=>k==='模型高度'));
});
