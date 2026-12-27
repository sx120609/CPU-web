import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { Water } from 'three/addons/objects/Water.js';
import { skyPhases, lightCampus, aerialPerspective } from '../src/views/services/campus3d/skyLight.js';
import { finishGlazing } from '../src/views/services/campus3d/glazing.js';
import { calmPool } from '../src/views/services/campus3d/corrections/gatePool.js';
import { rippleMap, skyWater } from '../src/views/services/campus3d/lakeLight.js';
import { treeGeometry, crownGeometry } from '../src/views/services/campus3d/trees.js';
import { crownViews, leafColours, treeRigs } from '../src/views/services/campus3d/treeField.js';
import { canopyMap } from '../src/views/services/campus3d/groundCover.js';
import { composeView, views } from '../src/views/services/campus3d/viewfinder.js';
import { rideTreeLimits, reuseRideMirror } from '../src/views/services/campus3d/rideDetail.js';

function rng(seed) {
  return () => ((seed = Math.imul(seed, 1664525) + 1013904223 | 0) >>> 0) / 4294967296;
}

test('sunlight, blue hour and night stay continuous at sunset in every season', () => {
  const sky = Object.fromEntries(['uZenith','uHorizon','uDomeBase','uDomeRim','uSolar','uAureole']
    .map(k => [k, {value: new T.Color()}]));
  Object.assign(sky, { uHaze:{}, uSunGlow:{}, uSkyState:{value:new T.Vector4()}, sunPosition:{value:new T.Vector3()} });
  const fog = new T.FogExp2(), sun = new T.DirectionalLight(), hemi = new T.HemisphereLight(), renderer = {};
  for (const season of ['summer','autumn','winter','spring']) {
    let last = null;
    for (let el=-30; el<=80; el+=.25) {
      const r = T.MathUtils.degToRad(el);
      lightCampus(T,sky,season,new T.Vector3(Math.cos(r),Math.sin(r),0),el,sun,hemi,renderer,fog);
      const values = [sun.intensity,hemi.intensity,...sky.uHorizon.value.toArray(),renderer.toneMappingExposure];
      assert.ok(values.every(v=>Number.isFinite(v) && v >= 0));
      if (last) assert.ok(values.every((v,i)=>Math.abs(v-last[i]) < .14));
      last = values;
      assert.ok(Object.values(skyPhases(el)).every(v=>v>=0 && v<=1));
      assert.ok(fog.density>0 && fog.density<.001);
    }
  }
  assert.equal(skyPhases(-17).night,1);
  assert.ok(skyPhases(-4).dusk>0 && skyPhases(-4).night===0);
  assert.equal(skyPhases(45).light,1);
});

test('fog and glazing keep the material hook and share the live sky', () => {
  const m = new T.MeshStandardMaterial(), sky = { uHorizon:{value:new T.Color()} };
  m.customProgramCacheKey = () => 'base';
  m.onBeforeCompile = shader => finishGlazing(shader,sky);
  aerialPerspective(m,sky.uHorizon); aerialPerspective(m,sky.uHorizon);
  const shader = {fragmentShader:T.ShaderLib.standard.fragmentShader,uniforms:{}};
  m.onBeforeCompile(shader);
  assert.equal(m.customProgramCacheKey(),'base|air');
  assert.equal(shader.uniforms.uAirHorizon,sky.uHorizon);
  assert.equal(shader.uniforms.uHorizon,sky.uHorizon);
  assert.match(shader.fragmentShader,/campusSky\(V\)/);
  assert.match(shader.fragmentShader,/distanceInAir/);
  assert.match(shader.fragmentShader,/depthInWater/);
});

test('a change of water quality preserves the phase of every wave and the ice signal', () => {
  const map = rippleMap(T,rng(2024)), pixels = map.image.data;
  assert.equal(pixels.length,4*128*128);
  assert.equal(map.wrapS,T.RepeatWrapping);
  for (const channel of [0,2]) {
    let energy = 0;
    for (let i=channel; i<pixels.length; i+=4) energy += (pixels[i]-127.5)**2+(pixels[i+1]-127.5)**2;
    assert.ok(Math.abs(Math.sqrt(energy/(128*128))-42)<1);
  }
  const mesh = new Water(new T.PlaneGeometry(),{waterNormals:map}), snow = {value:0};
  calmPool(mesh.material);
  const simple = skyWater(T,mesh.material,{},snow);
  mesh.material.uniforms.time.value = 7.25;
  assert.equal(simple.uniforms.time.value,7.25);
  assert.equal(simple.uniforms.uSnow,mesh.material.uniforms.uSnow);
  assert.equal(simple.uniforms.normalSampler.value,map);
  assert.match(mesh.material.fragmentShader,/textureMatrix \* vec4\(ray/);
  assert.equal(simple.defines.SKY_ONLY,1);
});

test('all tree rigs produce finite geometry and keep lightweight distant crowns', () => {
  for (const [species, variants] of Object.entries(treeRigs)) {
    assert.equal(variants.length,3);
    assert.ok(leafColours[species]);
    assert.ok(crownViews[species]);
    const crown = crownGeometry(species);
    assert.equal(crown.index.count,18);
    for (let i=0; i<variants.length; ++i) {
      const t = treeGeometry(species,i,{shrub:species==='shrub',weep:species==='willow'},rng(i+1));
      assert.ok(t.leaf.index.count>0);
      if (species!=='shrub') assert.ok(t.wood);
      for (const g of Object.values(t).filter(Boolean)) {
        for (const attribute of Object.values(g.attributes)) assert.ok(attribute.array.every(Number.isFinite),species);
        assert.ok(g.index.array.every(n=>n<g.attributes.position.count));
        assert.ok(g.index.count<=4800);
      }
    }
  }
});

test('leaf litter stays near its own species and the map clips trees outside campus', () => {
  const trees = ['ginkgo','cherry','cedar'].map((type,i)=>({type,x:12.5+20*i,z:30.5,s:1}));
  const species = Object.fromEntries(trees.map(t=>[t.type,{rx:2}]));
  const map = canopyMap(T,[...trees,{...trees[0],x:-100}],species,{x0:0,x1:64,z0:0,z1:64},64);
  const read = x => Array.from(map.image.data.slice(4*(64*30+x),4*(64*30+x)+3));
  assert.deepEqual(read(12),[255,0,200]); assert.deepEqual(read(32),[0,255,200]);
  assert.deepEqual(read(52),[0,0,200]); assert.deepEqual(read(0),[0,0,0]);
});

test('live film cameras frame their targets on tall phones and landscape desktops', () => {
  const c = new T.PerspectiveCamera(), target = new T.Vector3();
  for (const [w,h] of [[393,852],[1280,720],[932,430]]) for (const view of views) {
    composeView(c,target,view,w,h,0,0,1);
    const p = target.clone().project(c);
    assert.ok(Math.abs(p.x)<.94 && Math.abs(p.y)<.94 && p.z>0,view[0]);
    assert.ok(c.fov>0 && c.fov<115);
    assert.equal(c.aspect,w/h);
    const q = c.quaternion.clone();
    composeView(c,target,view,w,h,.2,.1,2);
    assert.ok(q.angleTo(c.quaternion)>.1);
    assert.equal(c.zoom,2);
  }
});

test('the train keeps nearby crowns, staggers detail changes and culls tiny distant plants first', () => {
  const trees = Array.from({length: 128}, (_, i) => Object.freeze({s: .8 + .4 * (i%3) / 2, r:i/128}));
  const order = trees.map((_, i) => trees.length-1-i);
  const treesAt = quality => rideTreeLimits(order, trees, { rx:4.6, ry:3.4 }, quality);
  const high = treesAt('high'), med = treesAt('med'), low = treesAt('low');
  const shrubs = rideTreeLimits(order, trees, { rx:1.7, ry:.95, shrub:true }, 'high');
  assert.deepEqual(high, treesAt('high'));
  assert.deepEqual(high.slice(0,2), rideTreeLimits([127],trees,{rx:4.6,ry:3.4},'high'));
  assert.ok(new Set(high.filter((_,i) => i%2===0)).size > 100);
  for (let i=0; i<high.length; i+=2) {
    assert.ok(shrubs[i] < high[i] && shrubs[i+1] < high[i+1]);
    assert.ok(shrubs[i] > 14**2 && shrubs[i] < 32**2);
    assert.ok(low[i] > 24**2 && low[i] < med[i] && med[i] < high[i]);
    assert.ok(high[i] < 90**2);
    assert.ok(low[i+1] > 480**2 && low[i+1] < med[i+1] && med[i+1] < high[i+1]);
  }
});

test('the mirror yields a shadow frame but always refreshes after a cut, bank or timeout', () => {
  const last = new T.Matrix4().elements;
  const same = new T.Matrix4().makeTranslation(.5,0,0).elements;
  assert.equal(reuseRideMirror(2, 15, false, same, last), false);
  assert.equal(reuseRideMirror(2, 15, true, same, last), true);
  assert.equal(reuseRideMirror(2, 36, true, same, last), false);
  assert.equal(reuseRideMirror(.22, 38, false, same, last), true);
  assert.equal(reuseRideMirror(.22, 55, false, same, last), false);
  assert.equal(reuseRideMirror(.22, 55, true, same, last), true);
  assert.equal(reuseRideMirror(.01, 205, true, same, last), false);
  const cut = new T.Matrix4().makeTranslation(10,0,0);
  const bank = new T.Matrix4().makeRotationZ(.35);
  const turn = new T.Matrix4().makeRotationY(.3);
  const dive = new T.Matrix4().makeRotationX(-.3);
  for (const m of [cut, bank, turn, dive]) assert.equal(reuseRideMirror(.01, 5, true, m.elements, last),false);
});
