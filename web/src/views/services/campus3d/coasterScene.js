// Draws the roller coaster described by rollerCoaster.js and runs its train. Geometry lives in its own group, apart from
// the merged campus buffers, so it can be switched off.
import * as THREE from 'three';
import { buildCoaster, sampleCoaster, nextSpeed, TRAIN, STATION } from './rollerCoaster.js';

// Ground the station takes up; trees, grass and lamps stay out of it. Heading of the track here is +z (south).
export const STATION_FOOTPRINT = Object.freeze([[STATION.x - 9, STATION.z0 - 4], [STATION.x + 9, STATION.z0 - 4], [STATION.x + 9, STATION.z1 + 4], [STATION.x - 9, STATION.z1 + 4]]);

export const RAIL_GAUGE = 0.62, SPINE_DROP = 0.95;

// ctx: { low, nightMats, siteFree(x, z) -> may a column stand here, groundAt(x, z) }
export function createCoaster(ctx) {
  const C = buildCoaster(), group = new THREE.Group(); group.name = 'coaster';
  const mats = {
    rail: new THREE.MeshStandardMaterial({ color: '#e0342c', roughness: 0.38, metalness: 0.35 }),
    post: new THREE.MeshStandardMaterial({ color: '#f3f4f2', roughness: 0.5, metalness: 0.2 }),
    red: new THREE.MeshStandardMaterial({ color: '#e23b30', roughness: 0.25, metalness: 0.1 }),
    cream: new THREE.MeshStandardMaterial({ color: '#fbf6e9', roughness: 0.3, metalness: 0.05 }),
    dark: new THREE.MeshStandardMaterial({ color: '#23262a', roughness: 0.7 }),
    light: new THREE.MeshStandardMaterial({ color: '#fff1cf', emissive: 0xffc46b, emissiveIntensity: 0, roughness: 0.4 }),
  };
  ctx.nightMats?.push({ m: mats.light, k: 2.6 });
  const v = (i) => { const k = ((i % C.n) + C.n) % C.n * 3; return { p: new THREE.Vector3().fromArray(C.pos, k), t: new THREE.Vector3().fromArray(C.tan, k), u: new THREE.Vector3().fromArray(C.up, k) }; };
  const add = (geo, mat, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = true; group.add(m); return m; };

  // ---- rails and spine, swept in chunks so off-screen track is culled ----
  const tube = (i0, i1, step, side, down, r, seg) => {
    const pos = [], nor = [], idx = []; let rows = 0;
    for (let i = i0; i <= i1; i += step) {
      const { p, t, u } = v(i), rt = new THREE.Vector3().crossVectors(t, u), c = p.clone().addScaledVector(rt, side).addScaledVector(u, -down);
      for (let k = 0; k <= seg; k++) { const a = k / seg * Math.PI * 2, n = rt.clone().multiplyScalar(Math.cos(a)).addScaledVector(u, Math.sin(a)); pos.push(c.x + n.x * r, c.y + n.y * r, c.z + n.z * r); nor.push(n.x, n.y, n.z); }
      if (rows) for (let k = 0; k < seg; k++) { const a = (rows - 1) * (seg + 1) + k, b = a + seg + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
      rows++;
    }
    return { pos, nor, idx };
  };
  const merge = (parts) => {
    const g = new THREE.BufferGeometry(), pos = [], nor = [], idx = [];
    for (const q of parts) { const o = pos.length / 3; for (const x of q.pos) pos.push(x); for (const x of q.nor) nor.push(x); for (const x of q.idx) idx.push(x + o); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); g.computeBoundingSphere(); return g;
  };
  const CH = 200, st = ctx.low ? 4 : 2;
  for (let i = 0; i < C.n; i += CH) {
    const e = Math.min(C.n, i + CH);
    add(merge([tube(i, e, st, RAIL_GAUGE, 0, 0.085, 6), tube(i, e, st, -RAIL_GAUGE, 0, 0.085, 6), tube(i, e, st, 0, SPINE_DROP, 0.27, ctx.low ? 6 : 9)]), mats.rail);
  }
  // ---- cross ties: a V from each rail to the spine ----
  const unit = new THREE.CylinderGeometry(1, 1, 1, 6), Y = new THREE.Vector3(0, 1, 0), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), W = new THREE.Vector3();
  const bar = (a, b, r) => { W.subVectors(b, a); const l = W.length(); Q.setFromUnitVectors(Y, W.divideScalar(l)); S.set(r, l, r); return new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), Q, S); };
  const instanced = (geo, mat, list, shadow = true) => {
    if (!list.length) return; const cells = new Map();
    for (const m of list) { const k = Math.floor(m.elements[12] / 160) + ',' + Math.floor(m.elements[14] / 160); (cells.get(k) || cells.set(k, []).get(k)).push(m); }
    for (const c of cells.values()) { const im = new THREE.InstancedMesh(geo, mat, c.length); c.forEach((m, i) => im.setMatrixAt(i, m)); im.castShadow = shadow; im.receiveShadow = true; im.computeBoundingSphere(); group.add(im); }
  };
  const ties = [];
  for (let i = 0; i < C.n; i += 3) {
    const { p, t, u } = v(i), rt = new THREE.Vector3().crossVectors(t, u), q = p.clone().addScaledVector(u, -SPINE_DROP);
    for (const s of [1, -1]) ties.push(bar(p.clone().addScaledVector(rt, RAIL_GAUGE * s), q, 0.05));
  }
  instanced(unit, mats.rail, ties, !ctx.low);

  // ---- columns ----
  const columns = [], posts = [], feet = [];
  const clearOfTrack = (x, z, top, i) => {
    for (let j = 0; j < C.n; j += 4) {
      const d = Math.min(Math.abs(j - i), C.n - Math.abs(j - i)); if (d < 24) continue;
      const y = C.pos[j * 3 + 1]; if (y - 2.5 > top) continue;
      if ((C.pos[j * 3] - x) ** 2 + (C.pos[j * 3 + 2] - z) ** 2 < 12) return false;
    }
    return true;
  };
  let lastAt = -99;
  for (let i = 0; i < C.n; i += 4) {
    const gap = (i - lastAt) * C.ds, { p, t, u } = v(i); if (gap < 15 || u.y < 0.35 || p.y < 1.9) continue;
    const top = p.clone().addScaledVector(u, -SPINE_DROP), h = top.y, side = new THREE.Vector3(-t.z, 0, t.x).normalize();
    const spread = h > 16 ? h * 0.17 : 0, legs = spread ? [side.clone().multiplyScalar(spread), side.clone().multiplyScalar(-spread)] : [new THREE.Vector3()];
    const ends = legs.map((o) => [top.x + o.x, top.z + o.z]);
    if (!ends.every(([x, z]) => ctx.siteFree(x, z, h) && clearOfTrack(x, z, h, i))) continue;
    lastAt = i;
    for (const [x, z] of ends) {
      const r = 0.2 + h * 0.007, foot = new THREE.Vector3(x, -0.4, z);
      posts.push(bar(foot, top, r)); feet.push(new THREE.Matrix4().compose(new THREE.Vector3(x, 0.3, z), new THREE.Quaternion(), new THREE.Vector3(r + 0.45, 0.7, r + 0.45)));
      columns.push([x, z, r + 0.45, 0, 1.2]);
    }
    if (spread && h > 22) for (const k of [0.36, 0.66]) posts.push(bar(new THREE.Vector3(ends[0][0], 0, ends[0][1]).lerp(top, k), new THREE.Vector3(ends[1][0], 0, ends[1][1]).lerp(top, k), 0.13));
  }
  instanced(new THREE.CylinderGeometry(1, 1, 1, 10), mats.post, posts); instanced(new THREE.CylinderGeometry(1, 1.15, 1, 12), mats.post, feet);

  // ---- train: capsule cars, red in front and cream behind ----
  const cars = [], half = (r, len, sgn) => { const g = new THREE.CapsuleGeometry(r, len, 6, 18); g.rotateZ(Math.PI / 2); g.scale(1, 0.62, 1); const P = g.attributes.position; for (let i = 0; i < P.count; i++) if (P.getX(i) * sgn < 0) P.setX(i, 0); g.computeVertexNormals(); return g; };
  const front = half(0.92, 0.95, 1), back = half(0.92, 0.95, -1), seat = new THREE.BoxGeometry(0.16, 0.75, 0.6);
  for (let k = 0; k < TRAIN.cars; k++) {
    const car = new THREE.Group(); const a = new THREE.Mesh(front, mats.red), b = new THREE.Mesh(back, mats.cream);
    a.position.y = b.position.y = 0.55; car.add(a, b);
    for (const x of [-0.1, -0.95]) for (const z of [-0.36, 0.36]) { const m = new THREE.Mesh(seat, mats.dark); m.position.set(x, 1.15, z); car.add(m); }
    car.traverse((o) => { if (o.isMesh) o.castShadow = true; }); car.matrixAutoUpdate = false; group.add(car); cars.push(car);
  }
  const dock = 34 / 2 + TRAIN.length / 2, sim = { s: dock, v: 0, dwell: 4, hold: false, laps: 0, acc: 0 };
  const smp = { p: [0, 0, 0], t: [0, 0, 0], u: [0, 0, 0], i: 0 }, X = new THREE.Vector3(), U = new THREE.Vector3(), R = new THREE.Vector3();
  function pose(s, m) {
    sampleCoaster(C, s, smp); X.fromArray(smp.t).normalize(); U.fromArray(smp.u); U.addScaledVector(X, -U.dot(X)).normalize(); R.crossVectors(X, U);
    return m.makeBasis(X, U, R).setPosition(smp.p[0], smp.p[1], smp.p[2]);
  }
  function place() { cars.forEach((c, k) => { pose(sim.s - k * TRAIN.pitch, c.matrix); c.matrixWorldNeedsUpdate = true; }); }
  function update(dt) {
    if (sim.dwell > 0) { if (!sim.hold) sim.dwell -= dt; if (sim.dwell > 0) return; sim.v = 0.6; }
    let left = Math.min(dt, 0.1); const from = sim.s;
    while (left > 1e-5) {
      const h = Math.min(left, 1 / 120), mid = Math.floor((((sim.s - TRAIN.length / 2) % C.length) + C.length) % C.length / C.ds) % C.n, d = Math.max(0.02, sim.v * h);
      sim.v = nextSpeed(sim.v, C.slope[mid], C.section[mid], d); sim.s += sim.v * h; left -= h;
    }
    if (from < C.length + dock && sim.s >= C.length + dock) { sim.s = dock; sim.v = 0; sim.dwell = 12; sim.laps++; }
    place();
  }
  place();
  // ---- what the rest of the page uses ----
  const atStation = () => sim.dwell > 0;
  // Bring the train to the platform and keep it there until dispatch().
  function recall() { sim.s = dock; sim.v = 0; sim.dwell = 1; sim.hold = true; place(); }
  function dispatch() { sim.hold = false; sim.dwell = Math.min(sim.dwell, 0.01); }
  const _e = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
  // Eyes of the player's seat (front row): out.pos, and out.quat looking down the track with the rider's own up.
  function eye(out) {
    pose(sim.s, _e); _e.extractBasis(_x, _y, _z);
    out.pos.setFromMatrixPosition(_e).addScaledVector(_y, 1.62).addScaledVector(_x, -0.1).addScaledVector(_z, -0.36);
    out.quat.setFromRotationMatrix(_e.makeBasis(_z, _y, _x.negate())); return out;
  }
  function setRider() { }
  function nearestS(x, y, z) {
    let b = 0, d = Infinity; for (let i = 0; i < C.n; i++) { const q = (C.pos[i * 3] - x) ** 2 + (C.pos[i * 3 + 1] - y) ** 2 + (C.pos[i * 3 + 2] - z) ** 2; if (q < d) { d = q; b = i; } } return b * C.ds;
  }
  // A single occupied car for someone else riding; the caller poses its matrix with pose().
  function remoteCar() { const g = cars[0].clone(); g.matrixAutoUpdate = false; return g; }
  const outline = []; for (let i = 0; i < C.n; i += 8) outline.push([C.pos[i * 3], C.pos[i * 3 + 2]]);
  return { C, group, cars, sim, update, pose, mats, atStation, recall, dispatch, eye, setRider, nearestS, remoteCar, outline,
    colliders: { walls: [], posts: columns, caps: [] },
    boardPoint: { x: STATION.x - 6, z: (STATION.z0 + STATION.z1) / 2, yaw: -Math.PI / 2 }, exitPoint: { x: STATION.x - 7, z: STATION.z1, yaw: Math.PI / 2 },
    labelAt: [STATION.x, 9, (STATION.z0 + STATION.z1) / 2] };
}
