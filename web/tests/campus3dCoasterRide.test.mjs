// The shipped ride code (boarding, exit, pause, views, sound switch, presence) on the real track and train, without a GPU.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as THREE from 'three';
import { createCoaster, STATION_FOOTPRINT } from '../src/views/services/campus3d/coasterScene.js';
import { COASTER_INFO } from '../src/views/services/campus3d/rollerCoaster.js';

const source = readFileSync(new URL('../src/views/services/campus3d/app.js', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const cut = (from, to) => { const i = source.indexOf(from), j = source.indexOf(to, i); assert.ok(i >= 0 && j > i, from); return source.slice(i, j); };
const code = [
  cut('function seatLook(', '// Touch steering for vehicles'), cut('function walkMotionPaused(', 'function updateWalk('),
  cut('const trunkR =', 'function trunkGrid('), cut('function nearestOnPoly(', 'let TGRID'), cut('class Grid {', '\n}\n') + '\n}\n',
  cut('const smooth =', 'const ease'), cut('// ======================= riding the coaster', '// ---- aiming and inspecting buildings'),
].join('\n');

// The signs are painted on canvases, which node has not got; nothing here looks at them.
const pen = new Proxy({}, { get: (_t, k) => (k === 'measureText' ? () => ({ width: 1 }) : k.toString().startsWith('create') ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => pen }) };
const track = createCoaster({ low: true, nightMats: [], siteFree: () => true, groundAt: () => 0 });
const DOCK = track.sim.s;
function harness({ reduced = false, touch = false } = {}) {
  Object.assign(track.sim, { s: DOCK, v: 0, dwell: 4, hold: false, laps: 0 }); track.group.visible = true; track.update(0);
  const els = new Map(), timers = [], state = { toasts: [], hud: 0, locks: 0 };
  const el = () => { const classes = new Set(); return { hidden: true, textContent: '', style: {}, attrs: {}, classes, classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) }, setAttribute(k, v) { this.attrs[k] = v; }, dispatchEvent() { this.events = (this.events || 0) + 1; }, click() { this.hidden = true; } }; };
  const $ = (id) => els.get(id) || els.set(id, el()).get(id);
  const b = track.boardPoint, scene = new THREE.Scene();
  const ctx = vm.createContext({
    THREE, COASTER: track, STATION_FOOTPRINT, COASTER_INFO, $, scene, opts: { presence: { join() {}, sync() {}, leave() {} } }, CSS2DObject: class extends THREE.Object3D {}, document: { createElement: () => ({ style: {}, remove() {} }) },
    mode: 'walk', DISPOSED: false, TOUCH: touch, AUD: null, selected: null, shadowDirty: false, EYE: 1.65, WATER_Y: 0.32, TREES: [], SPECIES: {}, Event: class {}, performance: { now: () => state.now }, setTimeout: (f) => timers.push(f), clearTimeout: (n) => { if (n) timers[n - 1] = null; },
    WALK: { x: b.x, z: b.z, y: 0, yaw: 0, vx: 1, vz: 0, vy: 0, fov: 72, noLock: true, locked: false, menu: false, trans: null, sound: true }, DRIVE: { on: false }, RIDE: { on: false }, VEH_FOCUS: new THREE.Vector3(),
    REDUCED_MOTION: { matches: reduced }, camera: new THREE.PerspectiveCamera(72, 16 / 9), controls: { target: new THREE.Vector3() }, LOCK_EL: { focus() {} }, _c2: new THREE.Color(), carGeometry: () => ({ body: new THREE.BoxGeometry(), trim: new THREE.BoxGeometry() }),
    clamp: (v, lo, hi) => Math.max(lo, Math.min(hi, v)), angDiff: (p, q) => Math.atan2(Math.sin(p - q), Math.cos(p - q)), groundAt: () => 0, inRegion: () => true, pickRay: () => null, camBlocked: () => false, floorAt: () => 1, walkResolve: (x, z) => [x, z],
    pip: (x, z, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; },
    setUnderwater() {}, resetWalkInput() {}, walkAudioWake() {}, walkHud: () => state.hud++, walkLock: () => state.locks++, exitCar() {}, exitBike() {}, toast: (t) => state.toasts.push(t),
    setMode: (m, at) => { ctx.mode = m; ctx.WALK.x = at.x; ctx.WALK.z = at.z; },
  });
  state.now = 1000; ctx.camera.position.set(b.x, 1.65, b.z); vm.runInContext(code, ctx);
  const run = (c) => vm.runInContext(c, ctx);
  const h = { ctx, state, $, run, COAST: run('COAST'), NET: run('NET'), fade: () => { for (const f of timers.splice(0)) f?.(); },
    step: (seconds, dt = 1 / 30) => { for (let t = 0; t < seconds; t += dt) { run(`updateCoaster(${dt})`); if (h.COAST.on && !run('walkMotionPaused()')) run(`updateCoasterRide(${dt})`); } } };
  return h;
}
const at = (p, q, d) => Math.hypot(p.x - q.x, p.z - q.z) < d;

test('boarding a waiting train counts down, leaves the station, comes back and offers another lap', () => {
  const h = harness();
  assert.ok(h.run('nearCoaster()')); h.run('enterCoaster()');
  assert.equal(h.COAST.phase, 'count'); assert.ok(track.sim.hold, 'the train waits for the player');
  h.step(1); assert.equal(track.sim.s, DOCK); h.step(1.2); assert.match(h.$('#coastCount').textContent, /^[123]$/);
  h.step(6); assert.equal(h.COAST.phase, 'ride'); assert.ok(track.sim.s > DOCK + 5);
  for (let i = 0; i < 400 && h.COAST.phase === 'ride'; i++) h.step(1);
  assert.equal(h.COAST.phase, 'end'); assert.equal(h.$('#coastEnd').hidden, false); assert.match(h.$('#coastStats').textContent, /最高 \d+ km\/h · 最大 [\d.]+ G/);
  assert.ok(h.COAST.top > 20); assert.equal(track.sim.s, DOCK);
  h.run('coasterAgain()'); assert.equal(h.COAST.phase, 'count'); assert.equal(h.$('#coastEnd').hidden, true);
  h.step(5); assert.equal(h.COAST.phase, 'ride');
});

test('a rider who does nothing after the lap is let off on the platform', () => {
  const h = harness(); h.run('enterCoaster()'); h.step(5); track.sim.s = track.C.length + DOCK - 0.2; h.step(1);
  assert.equal(h.COAST.phase, 'end'); h.step(15); h.fade();
  assert.equal(h.COAST.on, false); assert.ok(at(h.ctx.WALK, track.exitPoint, 0.1)); assert.equal(track.sim.hold, false);
});

test('a train that is out on the track is fetched behind a fade to black', () => {
  const h = harness(); track.sim.dwell = 0; track.sim.s = 900; track.sim.v = 20; h.run('enterCoaster()');
  assert.equal(h.COAST.phase, 'board'); assert.ok(h.$('#coastFade').classes.has('on'));
  const cam = h.ctx.camera.position.clone(); h.step(0.2); assert.ok(track.sim.s > 900, 'nothing jumps while it can be seen'); assert.ok(cam.equals(h.ctx.camera.position));
  h.fade(); assert.equal(track.sim.s, DOCK); assert.equal(h.COAST.phase, 'count'); assert.ok(!h.$('#coastFade').classes.has('on'));
});

test('the info card boards from the map view, closing the card', () => {
  const h = harness(); h.ctx.mode = 'orbit'; h.$('#info').hidden = false; h.ctx.camera.position.set(0, 200, 0);
  let closed = 0; h.$('#infoClose').click = () => { closed++; h.$('#info').hidden = true; };
  h.run('rideCoaster()'); assert.equal(closed, 1); assert.equal(h.ctx.mode, 'walk'); assert.equal(h.COAST.phase, 'board'); h.fade(); assert.equal(h.COAST.phase, 'count');
});

test('leaving in the middle of the ride puts the player on the platform and lets the train go on', () => {
  const h = harness(); h.run('enterCoaster()'); h.step(30); const s = track.sim.s; assert.ok(s > DOCK + 60);
  h.run('leaveCoaster();leaveCoaster()'); assert.ok(h.COAST.on, 'still aboard until the screen is black'); h.step(0.2); h.fade();
  assert.equal(h.COAST.on, false); assert.ok(at(h.ctx.WALK, track.exitPoint, 0.1)); assert.equal(h.ctx.WALK.y, 1); assert.equal(h.ctx.WALK.vy, 0); assert.equal(h.ctx.camera.fov, 72);
  h.step(1); assert.ok(track.sim.s > s); assert.ok(!h.$('#coastFade').classes.has('on'));
});

test('settings and a lost pointer lock freeze the train under the rider, but not for somebody walking', () => {
  const h = harness(); h.run('enterCoaster()'); h.step(20);
  for (const pause of [() => { h.ctx.WALK.menu = true; }, () => { h.ctx.WALK.menu = false; h.ctx.WALK.noLock = false; }]) {
    pause(); const s = track.sim.s, p = h.ctx.camera.position.clone(), t = h.COAST.time; h.step(3);
    assert.equal(track.sim.s, s); assert.ok(p.equals(h.ctx.camera.position)); assert.equal(h.COAST.time, t); assert.equal(h.run('netState()')[6], 0);
  }
  h.ctx.WALK.locked = true; const s = track.sim.s; h.step(0.5); assert.ok(track.sim.s > s);
  h.run('exitCoaster()'); h.ctx.WALK.locked = false; const free = track.sim.s; h.step(0.5); assert.ok(track.sim.s > free);
});

test('every view keeps the camera finite and upright enough; reduced motion starts outside without a field-of-view kick', () => {
  const h = harness(); h.run('enterCoaster()'); h.step(5); const up = new THREE.Vector3();
  for (let i = 0; i < 3; i++) {
    for (let k = 0; k < 40; k++) { h.step(0.5); assert.ok([...h.ctx.camera.position.toArray(), ...h.ctx.camera.quaternion.toArray(), h.ctx.camera.fov].every(Number.isFinite)); }
    if (h.COAST.cam === 'side') { up.set(0, 1, 0).applyQuaternion(h.ctx.camera.quaternion); assert.ok(up.y > 0); assert.ok(h.ctx.camera.position.y > 1.4); }
    h.run('nextCoasterView()');
  }
  const r = harness({ reduced: true }); r.run('enterCoaster()'); r.fade(); assert.equal(r.COAST.cam, 'side');
  r.run('nextCoasterView()'); track.sim.s = 238; track.sim.v = 28; r.COAST.phase = 'ride'; r.run('updateCoasterRide(.03)'); assert.equal(r.ctx.camera.fov, 78);
});

test('looking around is clamped by the seat and eases back while moving', () => {
  const h = harness(); h.run('enterCoaster()'); h.step(8); h.run('vehicleLook(COAST,-5000,0,.002)'); assert.equal(h.COAST.camYaw, 2.4);
  h.step(1.5); assert.ok(h.COAST.yaw > 2.2); h.step(4); assert.ok(Math.abs(h.COAST.yaw) < 0.1);
});

test('the scene option hides the coaster with its collisions and boarding, and brings both back', () => {
  const h = harness(), { walls, posts, caps } = track.colliders, before = JSON.stringify([walls, posts, caps.map((c) => c.y)]);
  h.run('enterCoaster();setCoaster(false)'); assert.equal(h.COAST.on, false); assert.equal(track.group.visible, false); assert.equal(h.run('nearCoaster()'), false);
  assert.ok(posts.length && posts.every((c) => c[3] === Infinity) && walls.every((w) => w[4] === Infinity) && caps.every((c) => c.y === Infinity));
  h.run('enterCoaster();rideCoaster()'); assert.equal(h.COAST.on, false); assert.equal(h.$('#t-coaster').attrs['aria-pressed'], 'false'); assert.equal(h.$('#q').events, 1, 'the place list is drawn again');
  h.run('setCoaster(true)'); assert.equal(JSON.stringify([walls, posts, caps.map((c) => c.y)]), before); assert.ok(h.run('nearCoaster()'));
});

test('presence mode 4: a rider is sent as a point on the track and drawn as a car gliding along it', () => {
  const h = harness(); h.run('enterCoaster()'); assert.equal(h.run('netState()')[4], 4); h.step(12);
  const sent = Array.from(h.run('netState()')), m = track.pose(track.sim.s, new THREE.Matrix4()).elements;
  assert.deepEqual(sent.slice(0, 3), [m[12], m[13], m[14]]); assert.equal(sent[4], 4); assert.equal(sent[6], track.sim.v);
  assert.ok(Math.abs(h.run(`trackS(${sent.slice(0, 3)})`) - track.sim.s) < 0.06);
  h.run('exitCoaster()'); track.sim.s = 900; h.NET.on = true;
  const push = (s) => { const e = track.pose(s, new THREE.Matrix4()).elements; h.ctx.packet = { n: 2, p: [['peer', '同学', e[12], e[13], e[14], 0, 4, 1, 20]] }; h.run('netReceive(packet)'); };
  push(track.C.length - 2); h.state.now += 250; push(3); h.state.now += 175;
  h.NET.inflight = true; h.run('updateNet(.016)'); const o = h.NET.others.get('peer'), p = new THREE.Vector3().setFromMatrixPosition(o.coast.matrix), want = track.pose(0.5, new THREE.Matrix4()).elements;
  assert.ok(o.coast.visible && !o.body.visible && !o.car.visible && !o.bike.visible); assert.ok(Math.hypot(p.x - want[12], p.y - want[13], p.z - want[14]) < 0.2, 'half way across the end of the lap');
  track.sim.s = track.C.length + 8; h.run('updateNet(.016)'); assert.equal(o.coast.visible, false, 'not inside the train drawn here');
  const e = [[ 'peer', '同学', 1, 0, 2, 0, 0, 1, 1 ]]; h.ctx.packet = { n: 2, p: e }; h.run('netReceive(packet)'); h.state.now += 400; h.run('updateNet(.016)');
  assert.ok(o.body.visible && !o.coast.visible); h.run("netDrop('peer')"); assert.ok(!h.ctx.scene.children.includes(o.coast));
});

test('sound follows the switch and the listener: near the track it is heard, far away or muted there are no nodes', () => {
  const h = harness(); let nodes = 0, stopped = 0; const param = () => ({ value: 0, setTargetAtTime(v) { this.value = v; }, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = () => ({ gain: param(), frequency: param(), Q: param(), pan: param(), connect() {}, disconnect() {}, start() { nodes++; }, stop() { stopped++; } });
  h.ctx.AUD = { C: { currentTime: 1, sampleRate: 64, createOscillator: node, createGain: node, createBiquadFilter: node, createBufferSource: node, createStereoPanner: node, createBuffer: (_c, n) => ({ getChannelData: () => new Float32Array(n) }) }, out: node() };
  h.step(0.1); assert.ok(h.COAST.snd); const near = h.COAST.snd.bus.gain.value; h.ctx.camera.position.x -= 60; h.step(0.05); assert.ok(h.COAST.snd.bus.gain.value < near / 4);
  h.ctx.WALK.sound = false; h.step(0.05); assert.equal(h.COAST.snd, null); h.ctx.WALK.sound = true; h.ctx.camera.position.x -= 900; h.step(0.05); assert.equal(h.COAST.snd, null);
  h.run('enterCoaster()'); h.fade(); h.step(0.1); const base = nodes; h.step(12); assert.ok(nodes > base + 10, 'the lift chain clacks'); h.ctx.mode = 'orbit'; h.step(0.05); assert.equal(h.COAST.snd, null); assert.ok(stopped > 0);
});
