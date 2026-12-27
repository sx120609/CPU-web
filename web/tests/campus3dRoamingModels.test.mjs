import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { setImmediate } from 'node:timers/promises';
import { Group, Vector3, Color } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Supply Vite's ?url imports to Node. Use the shipped meshes, skeletons and
// animation tracks; only image decoding and transport need browser substitutes.
const hooks = registerHooks({
  load(url, context, next) {
    if (!url.endsWith('.glb?url')) return next(url, context);
    return { format: 'module', shortCircuit: true, source: 'export default ' + JSON.stringify(url.slice(0, -4)) };
  },
});
const { createRoamingModels } = await import('../src/views/services/campus3d/roamingModels.js');
const { createDriverCabin } = await import('../src/views/services/campus3d/cockpit.js');
hooks.deregister();

const base = { mode: 0, person: 0, distance: 3, speed: 0, dt: 1/60, paint: 0x265040 };
function fixture(t, maxModels = 1) {
  const requests = new Map();
  const models = createRoamingModels({ quality: 'low', maxModels });
  let closed = 0;
  globalThis.self = globalThis;
  globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() { closed++; } });
  t.after(() => { models.dispose(); delete globalThis.self; delete globalThis.createImageBitmap; });
  t.mock.method(GLTFLoader.prototype, 'loadAsync', url => {
    const job = requests.get(url.split('/').pop());
    job.calls++;
    job.start.resolve(url);
    return job.finish.promise;
  });
  function download(file) {
    const job = { calls: 0, start: Promise.withResolvers(), finish: Promise.withResolvers() };
    requests.set(file, job);
    const complete = async () => {
      const bytes = await readFile(new URL(await job.start.promise));
      const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      const gltf = await new GLTFLoader().parseAsync(data, '');
      job.finish.resolve(gltf);
      await setImmediate();
      assert.equal(job.calls, 1);
    };
    complete.started = job.start.promise;
    return complete;
  }
  return { models, download, closed: () => closed };
}

test('the driver model is lazy, and the real steering, speedometer, throttle and wipers respond to controls',async t=>{
  const scene=new Group(),{download,closed}=fixture(t);
  const done=download('campus_cockpit.glb');
  const cabin=createDriverCabin({scene,quality:'low'});
  const car={root:new Group(),bodyMat:{color:new Color('#265040')},steer:.23,v:25,braking:false,power:.41};
  car.root.position.set(18,0,8);
  assert.equal(scene.children.length,0);
  assert.equal(cabin.update(car,0,false,false),false);
  await done();
  assert.equal(cabin.update(car,0,false,false),true);
  assert.equal(scene.children.length,1);
  const mesh=n=>scene.getObjectByName(n);
  assert.ok(scene.children[0].position.equals(car.root.position));
  assert.ok(Math.abs(mesh('Steering').rotation.x+2.03*.23)<.0001);
  assert.ok(Math.abs(mesh('SpeedNeedle').rotation.x)<.0001);
  const power=mesh('PowerNeedle').rotation.x;
  car.braking=true;car.v=0;cabin.wipe();
  cabin.update(car,1,true,false,performance.now()+665);
  assert.ok(mesh('SpeedNeedle').rotation.x<-2.1);
  assert.ok(mesh('PowerNeedle').rotation.x<power);
  assert.ok(mesh('Wipers').morphTargetInfluences[5]>.98);
  cabin.hide();assert.equal(scene.children[0].visible,false);
  cabin.dispose();cabin.dispose();
  assert.equal(scene.children.length,0);
  assert.equal(closed(),6);
});

test('a pending replacement leaves the existing rig intact until its fallback can take over', async t => {
  const { models, download, closed } = fixture(t);
  const first = download('zhou.glb'), second = download('lin.glb'), late = download('xu.glb');
  const crowd = new Group(), peer = new Group();
  const npc = () => models.update(1, crowd, { ...base, npc: true });
  const person = () => models.update(2, peer, { ...base, person: 1 });
  assert.equal(npc(), false);
  await first();
  assert.ok(npc());
  const original = crowd.children[0];
  let disposed = 0;
  original.traverse(o => {
    if (o.material?.name === 'Campus') o.material.addEventListener('dispose', () => disposed++);
  });
  for (let i = 0; i < 90; i++) {
    assert.equal(person(), false);
    assert.ok(npc());
    assert.equal(crowd.children[0], original);
  }
  assert.equal(disposed, 0);
  await second();
  assert.equal(person(), false);
  assert.equal(npc(), false);
  assert.equal(disposed, 1);
  assert.ok(person());
  models.drop(2);
  assert.equal(peer.children.length, 0);
  assert.equal(models.update(3, peer, { ...base, person: 2 }), false);
  await late.started;
  models.dispose();
  await late();
  models.dispose();
  assert.equal(peer.children.length, 0);
  assert.equal(closed(), 6, 'all three pairs of images are closed once, including the late load');
});

test('crouching keeps the standing and walking feet planted and restores the unmodified gait', async t => {
  const { models, download } = fixture(t, 2);
  const first = download('zhou.glb'), root = new Group(), reference = new Group();
  models.update(1, root, base);
  await first();
  const pos = (actor, name) => actor.getObjectByName(name).getWorldPosition(new Vector3());
  const gap = name => pos(root, name).distanceTo(pos(reference, name));
  for (const speed of [0, 1.2]) {
    for (let i = 0; i < 125; i++) {
      const action = i >= 20 && i < 105 ? 'crouch' : '';
      assert.ok(models.update(1, root, { ...base, action, speed }));
      assert.ok(models.update(2, reference, { ...base, speed }));
      assert.ok(gap('footL') < .001 && gap('toeR') < .001, 'same ankle and toe path within 1 mm');
      if (i >= 35 && i < 105) assert.ok(pos(reference, 'head').y - pos(root, 'head').y > .18);
    }
    assert.ok(gap('head') < .001 && gap('kneeR') < .001, 'no residual bend after release');
  }
});
