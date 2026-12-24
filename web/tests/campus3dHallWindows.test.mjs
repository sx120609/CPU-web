import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// The lake side of 求真楼 is not square to the building's axis: its windows have to follow the wall, not the axis.
const source=readFileSync(new URL('../src/views/services/campus3d/corrections/teaching.js',import.meta.url),'utf8');
const front=JSON.parse(source.match(/front: (\[\[-91, 85\].*?\]\]) \}/)[1]);
const start=source.indexOf('  const [r0, r1] ='),end=source.indexOf('\n',source.indexOf('for (const y of [4.8, 8.7, 12.6, 16.5])'));

test('every pane on the lake side of 求真楼 sits on the face of the wall',()=>{
  assert.ok(start>0&&end>start);
  const made=[],noop=()=>{},addBox=(key,x,y,z,L,W,H,ang)=>made.push({key,x,y,z,L,W,H,ang});
  new Function('block','addBox','pane','box','addCap','rect','ptC','addCyl',source.slice(start,end))(front,addBox,'pane',noop,noop,noop,()=>[0,0],noop);
  const [a,b]=[front[0],front[3]],l=Math.hypot(b[0]-a[0],b[1]-a[1]),u=[(b[0]-a[0])/l,(b[1]-a[1])/l],panes=made.filter(q=>q.key==='pane');
  assert.equal(panes.length,9);
  for(const q of panes)for(const e of [-1,1]){
    const x=q.x+Math.cos(q.ang)*q.L/2*e,z=q.z+Math.sin(q.ang)*q.L/2*e,out=-(x-a[0])*u[1]+(z-a[1])*u[0],along=(x-a[0])*u[0]+(z-a[1])*u[1];
    assert.ok(Math.abs(out-.05)<1e-6,`${out} m from the wall`);assert.ok(along>0&&along<l,'inside the length of the wall');
  }
  const [cx,cz]=[(front[1][0]+front[2][0])/2,(front[1][1]+front[2][1])/2];
  for(const q of made)assert.ok(-(q.x-a[0])*u[1]+(q.z-a[1])*u[0]>0&&-(cx-a[0])*u[1]+(cz-a[1])*u[0]<0,'outside, away from the rest of the block');
});
