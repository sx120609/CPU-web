import test from 'node:test';
import assert from 'node:assert/strict';
import centre from '../src/views/services/campus3d/corrections/centre.js';
import {RONDO,RING_ROAD,JINGYE_PLACES,buildJingye,jingyeGround,lawnRing} from '../src/views/services/campus3d/corrections/jingye.js';

// The avenue south of 求真楼, where the ring with the lettering 我是中国药大人 stands: its line and half its width.
const A=[-270.6,233],B=[-253.3,203.8],HALF=12,l=Math.hypot(B[0]-A[0],B[1]-A[1]),u=[(B[0]-A[0])/l,(B[1]-A[1])/l];
const along=([x,z])=>(x-A[0])*u[0]+(z-A[1])*u[1],aside=([x,z])=>-(x-A[0])*u[1]+(z-A[1])*u[0];

function build(low){
  const bufs={},walls=[],MAT={},nightMats=[],color=()=>({r:.9,setScalar(){},multiplyScalar(){}}),noop=()=>{};
  const g=new Proxy({},{get:(_,k)=>k==='createLinearGradient'||k==='createRadialGradient'?()=>({addColorStop:noop}):noop,set:()=>true});
  class Material{constructor(o){Object.assign(this,o);this.userData={};}}
  const K={low,MAT,nightMats,time:{value:0},THREE:{MeshStandardMaterial:Material,DoubleSide:2},mkCanvas:(width,height)=>({width,height,getContext:()=>g}),canvasTex:()=>({repeat:{set:noop}}),
    mulberry:(s)=>()=>(s=(s*16807)%2147483647)/2147483647,mat:(k)=>{MAT[k]??={color:color(),userData:{}};return k;},buf:(k)=>(bufs[k]??={p:[],n:[],u:[],o:[],cur:-1}),recWall:(...q)=>walls.push(q)};
  for(const k of ['addCyl','addBox','addPrism','addCap','light'])K[k]=noop;
  buildJingye(K);return {bufs,walls,MAT,nightMats};
}

for(const low of [false,true])test(`the lettering, the ring and the ding are sound geometry (${low?'low':'high'} quality)`,()=>{
  const {bufs,nightMats,MAT}=build(low);
  for(const [k,b] of Object.entries(bufs)){
    assert.equal(b.p.length,b.n.length,k);assert.equal(b.p.length/3,b.u.length/2,k);assert.equal(b.p.length/9,b.o.length,k);
    assert.ok([...b.p,...b.n,...b.u].every(Number.isFinite),`${k} is finite`);
    for(let i=0;i<b.n.length;i+=3)assert.ok(Math.abs(Math.hypot(b.n[i],b.n[i+1],b.n[i+2])-1)<1e-3,`${k} has unit normals`);
  }
  const f=bufs.jyLetter.p,top=[],from=[];for(let i=0;i<f.length;i+=3){top.push(f[i+1]);from.push(aside([f[i],f[i+2]]));}
  assert.ok(Math.min(...top)>.25&&Math.max(...top)<1.75,'the letters stand on the rim and under the ring');
  assert.ok(Math.max(...from)-Math.min(...from)>4,'seven letters take up the front of the rim');
  assert.ok(nightMats.some(q=>q.m===MAT.jyLetter)&&nightMats.some(q=>q.m===MAT.jyGold),'letters and ring are lit at night');
  const d=bufs.jyDing.p,ys=d.filter((_,i)=>i%3===1);assert.ok(Math.abs(Math.max(...ys)-3.98)<.01&&Math.min(...ys)>=1.32,'the ding stands on its plinth');
});

test('the lawn leaves a way past on both sides, clear of the junction and of 济群路',()=>{
  for(const q of lawnRing(80)){assert.ok(Math.abs(aside(q))<HALF-4.5,`${q} leaves room`);assert.ok(along(q)>1&&along(q)<l-8,`${q} between the two junctions`);}
  const {walls}=build(true),c=JINGYE_PLACES[0];
  assert.ok(walls.filter(w=>Math.hypot(w[0]-c.x,w[1]-c.z)<4).length>=12,'nobody walks through the ring');
});

test('the square lies inside its ring road and is painted with the avenue',()=>{
  const {walls}=build(true);assert.equal(walls.filter(w=>Math.hypot(w[0]-RONDO[0],w[1]-RONDO[1])<10).length,6);assert.ok(RING_ROAD>18);
  for(const q of jingyeGround)assert.ok(centre.ground.includes(q));
  assert.match(JINGYE_PLACES[0].desc,/我是中国药大人/);for(const p of JINGYE_PLACES)assert.ok(p.src&&p.links[0].url.startsWith('https://news.cpu.edu.cn/'));
});
