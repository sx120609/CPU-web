import test from 'node:test';
import assert from 'node:assert/strict';
import east from '../src/views/services/campus3d/corrections/east.js';
import {wendeData,WENDE_COURT,WENDE_WING_STOREYS} from '../src/views/services/campus3d/corrections/wende.js';

const pip=(x,z,p)=>{let s=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const [a,b]=p[i],[c,d]=p[j];if(b>z!==d>z&&x<(c-a)*(z-b)/(d-b)+a)s=!s;}return s;};
let patch;wendeData({building:(id,q)=>{assert.equal(id,553917100);patch=q;}});

test('文德苑 is a seven-storey slab with a lower wing, open to the sky in the middle',()=>{
  const [slab,wing]=patch.parts,blocks=[];
  assert.equal(patch.fl,7);assert.ok(WENDE_WING_STOREYS<7);
  const b={p:patch.p,cls:{fl:7,fh:3.2}};
  const kit={block:(_,q)=>blocks.push(q),lerp:(p,q,t)=>p+(q-p)*t,buf:()=>({quadO(){}})};for(const k of ['addBox','addCyl','facadeLine','recWall','light'])kit[k]=()=>{};
  patch.raise(kit,b);
  assert.deepEqual(blocks.map(q=>q.p),[wing,slab]);assert.ok(Math.abs(blocks[1].h-22.4)<1e-9);assert.ok(blocks[0].h<blocks[1].h/2);assert.ok(b.h>=blocks[1].h);
  for(const [x,z] of [[415,-369],[405,-370],[434,-366]]){assert.ok(pip(x,z,patch.p));assert.ok(!pip(x,z,slab)&&!pip(x,z,wing),`court at ${x},${z}`);}
  for(const p of patch.parts)for(const [x,z] of p)assert.ok(patch.p.some(q=>Math.hypot(q[0]-x,q[1]-z)<1e-9)||pip(x,z-.01,patch.p)||pip(x,z+.01,patch.p),`${x},${z} inside the outline`);
  assert.ok(east.ground.some(q=>q.p===WENDE_COURT&&q.hard));
});
