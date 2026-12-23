import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {builtNearGround} from '../src/views/services/campus3d/columnSites.js';

const box={x0:-100,z0:-100,x1:100,z1:100},path=[];for(let x=-90;x<=90;x+=5)path.push(x,12,0);
const slab=(w,h,d,x,y,z)=>{const g=new THREE.BoxGeometry(w,h,d);g.translate(x,y,z);return {geometry:g};};

test('no column on or against a planter, a kerb or a wall, but on open ground and on a low slab away from its edge',()=>{
  const planter=slab(12,.9,6,0,.45,0),kerb=slab(.15,.13,20,20,.065,0),fence={geometry:new THREE.PlaneGeometry(10,2).translate(-20,1,0)},yard=slab(12,.18,12,50,.09,0),roof=slab(10,.3,10,-50,6,0);
  const taken=builtNearGround([planter,kerb,fence,yard,roof],box,path);
  for(const [x,z] of [[0,0],[5.5,2],[6.6,0],[20.5,3],[-20,.6],[-16,-.6],[55.5,0]])assert.ok(taken(x,z,.95),`${x},${z}`);
  for(const [x,z] of [[7.6,0],[0,4.6],[22,0],[-20,2],[50,0],[-50,0]])assert.ok(!taken(x,z,.95),`${x},${z}`);
});

test('a raised sheet is marked all over, a triangle far wider than the strip along the track included',()=>{
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(new Float32Array([-90,.6,-90,-90,.6,90,90,.6,0]),3));
  const taken=builtNearGround([{geometry:g}],box,path);
  for(let x=-85;x<80;x+=3.7)assert.ok(taken(x,0,.95),`${x}`);
  assert.ok(!taken(80,80,.95));
});
