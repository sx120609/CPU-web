import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Water } from 'three/addons/objects/Water.js';
import { mergePlain } from '../src/views/services/campus3d/mergePlain.js';
import { withPool, calmPool, plainPool, poolSpots } from '../src/views/services/campus3d/corrections/gatePool.js';
import { gateAt, POOL, POOL_Y } from '../src/views/services/campus3d/corrections/southGate.js';

test('the pool joins the mirror of the lake, faces up and lies inside its kerbs', () => {
  const square = new THREE.Shape([[0, 0], [10, 0], [10, 10], [0, 10]].map((p) => new THREE.Vector2(...p))), lake = new THREE.ShapeGeometry([square]), all = withPool(THREE, lake, 0.32);
  const n = lake.attributes.position.count, P = all.attributes.position, X = all.index.array;
  assert.equal(P.count, n + 4); assert.equal(X.length, lake.index.count + 6);
  const at = (i) => new THREE.Vector3(P.getX(i), P.getZ(i) + 0.32, -P.getY(i)); // as buildWater turns and lifts it
  for (let i = 0; i < 4; i++) assert.ok(Math.abs(at(n + i).y - POOL_Y) < 1e-6);
  for (let t = lake.index.count; t < X.length; t += 3) { const [a, b, c] = [at(X[t]), at(X[t + 1]), at(X[t + 2])]; assert.ok(b.sub(a).cross(c.sub(a)).y > 0, 'seen from above'); }
  const [x, z] = gateAt(POOL.a0, POOL.b0); assert.ok(at(n).distanceTo(new THREE.Vector3(x, POOL_Y, z)) < 1e-3);
  assert.equal(poolSpots().length, 4);
});

test('the still water still finds the lines it changes in the water shader', () => {
  const w = new Water(new THREE.PlaneGeometry(1, 1), { textureWidth: 4, textureHeight: 4 }), m = w.material;
  m.fragmentShader = m.fragmentShader.replace('vec3( 0.1 ) + reflectionSample', 'vec3( 0.025 ) + reflectionSample').replace('float rf0 = 0.3;', 'float rf0 = 0.05;');
  calmPool(m); assert.match(m.fragmentShader, /mix\( 0\.05, 0\.42, still \)/); assert.match(m.vertexShader, /0\.3 - mirrorCoord\.y/);
});

test('the pool without a mirror takes its light from the sun, the sky and the season', () => {
  const sky = { uZenith: { value: new THREE.Color('#4289cf') }, uHorizon: { value: new THREE.Color('#bfd9eb') } }, pool = plainPool(THREE, sky), u = pool.material.uniforms;
  assert.equal(u.uZenith, sky.uZenith);
  pool.userData.light(new THREE.DirectionalLight('#ffffff', 3), new THREE.Vector3(0, 1, 0), new THREE.HemisphereLight('#ffffff', '#000000', 0.5), 1, 'winter');
  assert.ok(u.uSun.value.r > 0.9 && u.uBare.value === 1);
});

test('ground light travels with the vertices and leaves gloss and colour alone', () => {
  const map = new THREE.Texture(), mk = (fill, roughness, metalness) => { const m = new THREE.MeshStandardMaterial({ map, roughness, metalness }); m.userData.fill = fill; return new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), m); };
  const opts = { keep: () => false, shaded: () => null }, [one] = mergePlain(THREE, [mk(0, 0.82, 0.12), mk(1 / 3, 0.86, 0.12), mk(0.67, 1, 0), mk(1, 0.65, 0.08)], opts), T = one.geometry.attributes.aTint;
  [[82, 12, 0], [86, 12, 1], [100, 0, 2], [65, 8, 3]].forEach(([r, m, f], k) => { const a = T.array[k * 24 * 4 + 3], hi = a >> 8, lo = a & 255; assert.deepEqual([hi & 127, lo & 127, (hi >> 7) * 2 + (lo >> 7)], [r, m, f]); });
  assert.notEqual(mergePlain(THREE, [mk(1, 0.5, 0)], opts)[0].material.map, null);
  assert.ok(mergePlain(THREE, [mk(1, 0.5, 0)], opts)[0].geometry.attributes.aTint, 'a single one still gets its fill');
  assert.ok(!mergePlain(THREE, [mk(0, 0.5, 0)], opts)[0].geometry.attributes.aTint);
});
