// The full-detail Blender tree is too dense to instance across the campus.
// Each packed tree keeps the branch graph and cells of its leaf-tip distribution.
// The same coordinates drive all seasons, including when the leaves are gone.
import * as THREE from 'three';
import { crownViews, treeRigs } from './treeField.js';

const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
const vector = (x, y, z) => new THREE.Vector3(x, y, z);
function geometry() {
  const p = [], n = [], uv = [], c = [], index = [];
  function vertex(pos, normal, u, v, ao) {
    p.push(pos.x, pos.y, pos.z); n.push(normal.x, normal.y, normal.z);
    uv.push(u, v); c.push(ao, ao, ao);
  }
  function quad(a, b, d, e) { index.push(a, b, d, a, d, e); }
  function finish() {
    if (!p.length) return null;
    const geo = new THREE.BufferGeometry();
    for (const [name, arr, size] of [['position',p,3],['normal',n,3],['uv',uv,2],['color',c,3]]) {
      geo.setAttribute(name, new THREE.Float32BufferAttribute(arr, size));
    }
    geo.setIndex(index); geo.computeBoundingSphere();
    return geo;
  }
  return { vertex, quad, index, finish, offset: () => p.length / 3 };
}

// Share the ring at each bend of the main stem. Restarting the tube at
// each segment leaves small wedges of sky visible through the bark.
function branches(target, points, radii, parents, bare) {
  const count = points.length, next = new Uint16Array(count);
  const main = Math.max(...radii), rings = [], arc = new Float32Array(count);
  const sides = bare ? 3 : 5;
  for (let i = 1; i < count; ++i) {
    const p = parents[i];
    if (!next[p] || radii[i] > radii[next[p]]) next[p] = i;
  }
  const ring = (pos, radius, axis, distance) => {
    const base = target.offset();
    const u = vector().crossVectors(axis, Math.abs(axis.y) < .88 ? Y : X).normalize();
    const v = vector().crossVectors(axis, u);
    for (let k = 0; k <= sides; ++k) {
      const a = k * Math.PI * 2 / sides;
      const n = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
      target.vertex(pos.clone().addScaledVector(n, radius), n, k / sides, distance * .57, .93);
    }
    return base;
  };
  for (let i = 1; i < count; ++i) {
    const p = parents[i], a = points[p], b = points[i], r = radii[i];
    if (bare && r < main * .25) continue;
    const axis = b.clone().sub(a);
    arc[i] = arc[p] + axis.length(); axis.normalize();
    const start = next[p] === i && rings[p] != null ? rings[p] :
      ring(a, p === 0 ? main : Math.min(radii[p], r * 1.34), axis, arc[p]);
    const tangent = next[i] ? points[next[i]].clone().sub(b).normalize().add(axis).normalize() : axis;
    const end = rings[i] = ring(b, next[i] ? r : .006, tangent, arc[i]);
    // Start at the closest pair of vertices to avoid a twist at a steep fork.
    const ref = vector().crossVectors(tangent, Math.abs(tangent.y) < .88 ? Y : X).normalize();
    const prev = rings[p] === start ? a.clone().sub(points[parents[p]]).normalize().add(axis).normalize() : axis;
    const old = vector().crossVectors(prev, Math.abs(prev.y) < .88 ? Y : X).normalize();
    const delta = Math.atan2(old.dot(vector().crossVectors(tangent, ref)), old.dot(ref));
    const offset = Math.round(delta * sides / (2 * Math.PI)) + sides;
    for (let k = 0; k < sides; ++k) {
      const j = end + ((k + offset) % sides);
      target.quad(start + k, start + k + 1, j + 1, j);
    }
  }
}

const corners = [[-1,-1],[1,-1],[1,1],[-1,1]];
function leaves(leaf, center, side, up, normal, tile, shade) {
  const j = leaf.offset(), u = (tile % 2) * .5, v = Math.floor(tile / 2) * .5;
  for (const [x, y] of corners) {
    const pos = center.clone().addScaledVector(side, x).addScaledVector(up, y);
    const n = normal.clone().addScaledVector(side, x * .26).addScaledVector(up, y * .17).normalize();
    leaf.vertex(pos, n, u + .25 * (x + 1), v + .25 * (y + 1), shade * (1 + y * .10));
  }
  leaf.quad(j, j + 1, j + 2, j + 3);
}

// Three spans per hanging spray. Light and motion reach the tips without
// turning the bank of willows into a set of straight parallel strips.
function willow(leaf, top, normal, size, tile, ao, range) {
  const a = Math.atan2(top.z, top.x) + range(-1.13,1.13);
  const out = vector(Math.cos(a),0,Math.sin(a)), side = vector(-out.z,0,out.x);
  const drift = range(-.16,.16), span = range(.16,.47), reach = range(.22,.74);
  const u = (tile%2)*.5, v = Math.floor(tile/2)*.5;
  for (const t of [0,.19,.51,1]) {
    const p = top.clone().addScaledVector(out,reach*(1-Math.exp(-5*t)));
    p.y += .16*reach*Math.sin(Math.min(5*t,Math.PI)) - size*t**1.18;
    p.addScaledVector(side,drift*size*t*t);
    const n = normal.clone().lerp(out,t*.61);
    n.y += .43-t;
    const j = leaf.offset();
    for (const sign of [-1,1]) {
      const at = p.clone().addScaledVector(side,sign*span*(1.02-t*.48));
      leaf.vertex(at,n.clone().addScaledVector(side,sign*.4).normalize(),
        u+.25*(sign+1),v+.5*(1-t),ao*(.84-.32*t));
    }
    if (t) leaf.quad(j-2,j-1,j+1,j);
  }
}

export function treeGeometry(species, variant, habit, random) {
  const data = Uint8Array.from(atob(treeRigs[species][variant]), c => c.charCodeAt(0));
  const points = [], radii = [], parents = [], limbCount = data[0];
  const wood = geometry(), leaf = geometry(), bare = geometry();
  let i = 1;
  // x,z in steps of 1/16 m, height in steps of 1/13 m. -8 allows low boughs below grade.
  const position = () => vector((data[i++] - 128) / 16, (data[i++] - 8) / 13, (data[i++] - 128) / 16);
  const range = (lo, hi) => lo + random() * (hi - lo);
  for (let j = 0; j < limbCount; ++j) {
    points.push(position()); radii.push(data[i++] / 384);
    parents.push(data[i++]);
  }
  if (!habit.shrub) {
    branches(wood, points, radii, parents, false);
    branches(bare, points, radii, parents, true);
  }
  while (i < data.length) {
    const center = position();
    const normal = vector(data[i++] - 128, data[i++] - 128, data[i++] - 128).normalize();
    const ao = data[i++] / 198, size = data[i++] / 30;
    const tile = Math.floor(random() * 4);
    if (habit.weep) {
      willow(leaf,center,normal,size,tile,ao,range);
      continue;
    }
    const axis = vector(range(-1, 1), range(-1, 1), range(-1, 1)).addScaledVector(normal, .94).normalize();
    const side = vector().crossVectors(axis, Math.abs(axis.y) < .97 ? Y : X).normalize();
    const up = vector().crossVectors(axis, side);
    const spin = random() * Math.PI;
    up.applyAxisAngle(axis, spin); side.applyAxisAngle(axis, spin);
    side.multiplyScalar(size * range(.43,.57)); up.multiplyScalar(size * range(.36,.52));
    leaves(leaf, center, side, up, normal, tile, ao);
    // Crossing sprigs close the centre of a tuft without a solid shell.
    if (random() < .30) {
      axis.multiplyScalar(size * .42);
      leaves(leaf, center, axis, up, normal, (tile + 1) % 4, ao * .87);
    }
  }
  return { wood: wood.finish(), leaf: leaf.finish(), bare: bare.finish() };
}

// Two orthogonal projections with real gaps between branches, plus the
// overhead view of the same species for the high map camera.
export function crownGeometry(species) {
  const [slot, span, height] = crownViews[species], g = geometry();
  for (let face = 0; face < 3; ++face) {
    const j = g.offset();
    for (const [x, y] of corners) {
      const top = face === 2;
      const h = top ? height * .66 : (y + 1) * height * .5;
      const p = vector(face === 1 ? 0 : x * span, h, (face === 1 ? -x : top ? -y : 0) * span);
      const n = top ? Y : vector(face === 0 ? x : .42, .77 + y * .51, face === 1 ? -x : .42).normalize();
      const u = ((slot % 2) * 3 + face + .5 + x * .497) / 6;
      const v = (3 - Math.floor(slot / 2) + .5 + y * .497) / 4;
      g.vertex(p, n, u, v, top ? 1 : .79 + y * .21);
    }
    g.quad(j, j + 1, j + 2, j + 3);
  }
  return g.finish();
}
