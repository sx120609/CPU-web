// Detailed close-range actors for the existing walk, swim, car and bicycle modes.
// Distances are metres. Only a successful synchronous update replaces a fallback.
import { AnimationMixer, Color, Group, LoopOnce, LoopRepeat, Quaternion, Vector3 } from 'three';
import zhouUrl from './roaming/zhou.glb?url';
import linUrl from './roaming/lin.glb?url';
import xuUrl from './roaming/xu.glb?url';
import carUrl from './roaming/campus_car.glb?url';
import bikeUrl from './roaming/campus_bike.glb?url';

const files = [zhouUrl, linUrl, xuUrl, carUrl, bikeUrl];
const profiles = {
  low:  { cap: 3, crowd: 1, range: [14, 15, 27, 18], npcRange: 8 },
  med:  { cap: 7, crowd: 3, range: [22, 23, 44, 28], npcRange: 13 },
  high: { cap: 12, crowd: 6, range: [31, 32, 61, 39], npcRange: 19 },
};
const tau = Math.PI * 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const safe = (v, fallback = 0) => Number.isFinite(v) ? v : fallback;

// Assets own shared geometry, material maps and bind skeletons. A clone owns
// its bone textures and just the materials whose controls vary per player.
function release(root, shared, individual) {
  const resources = new Set(individual);
  root.traverse(node => {
    if (node.isSkinnedMesh) resources.add(node.skeleton);
    if (!shared || !node.isMesh) return;
    resources.add(node.geometry);
    resources.add(node.material);
    for (const value of Object.values(node.material)) if (value?.isTexture) resources.add(value);
  });
  for (const r of resources) {
    r.dispose?.();
    if (r.isTexture) r.image?.close?.();
  }
}

// The first atlas quadrant contains garments. Use bind-space height so the
// colour stays on the top during a stroke or a jump, away from skin and denim.
function dyeCloth(material, tint) {
  material.customProgramCacheKey = () => 'jiangning-garment-v1';
  material.onBeforeCompile = sh => {
    sh.uniforms.campusTint = { value: tint };
    sh.vertexShader = 'varying float campusTop;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ncampusTop = (uv.x < .5 && uv.y < .5) ? smoothstep(.92,1.063,position.y) : 0.;');
    sh.fragmentShader = 'varying float campusTop;\nuniform vec3 campusTint;\n' +
      sh.fragmentShader.replace('#include <map_fragment>', [
        '#include <map_fragment>',
        'float weave = dot(diffuseColor.rgb, vec3(.26,.61,.13));',
        'diffuseColor.rgb = mix(diffuseColor.rgb, campusTint * min(.93, .115 + weave * 1.86), campusTop * .74);',
      ].join('\n'));
  };
}

// Solve an elbow or knee in the unscaled rig. Preserve the end joint's world
// rotation, so a lowered pelvis doesn't tip the soles, or a turn twist a wrist.
function twoBoneSolver() {
  const upper = new Quaternion(), lower = new Quaternion();
  const link = new Vector3(), rest = new Vector3(), dir = new Vector3();
  return (start, mid, end, parent, line, pole, orientation) => {
    const a = mid.position.length(), b = end.position.length();
    const dist = clamp(line.length(), Math.abs(a-b)+.001, a+b-.0003);
    const along = (a*a - b*b + dist*dist) / (2*dist);
    line.normalize();
    pole.addScaledVector(line, -pole.dot(line)).normalize();
    link.copy(line).multiplyScalar(along).addScaledVector(pole, Math.sqrt(Math.max(0, a*a - along*along)));
    upper.setFromUnitVectors(rest.copy(mid.position).normalize(), dir.copy(link).normalize());
    lower.setFromUnitVectors(rest.copy(end.position).applyQuaternion(upper).normalize(),
      dir.copy(line).multiplyScalar(dist).sub(link).normalize()).multiply(upper);
    start.quaternion.copy(parent).invert().multiply(upper);
    mid.quaternion.copy(upper).invert().multiply(lower);
    end.quaternion.copy(lower).invert().multiply(orientation);
  };
}

// Overlay the desktop crouch on either the idle or walking clip. Keep the
// authored ankle trajectory, including toe-off, as the hips move back and down.
function crouchPose(body) {
  const find = name => body.getObjectByName(name);
  const pelvis = find('pelvis'), trunk = ['chest', 'neck', 'head'].map(find);
  const sides = ['L', 'R'].map(s => ['hip', 'knee', 'foot', 'arm', 'elbow'].map(k => find(k+s)));
  const joints = [...trunk, ...sides.flat()];
  const saved = joints.map(() => new Quaternion());
  const origin = new Vector3(), shift = new Vector3(), line = new Vector3(), pole = new Vector3();
  const old = new Quaternion(), scratch = new Vector3(), solve = twoBoneSolver();
  const drop = .28 * (sides[0][1].position.length() + sides[0][2].position.length());
  return {
    restore() {
      pelvis.position.copy(origin);
      joints.forEach((joint, i) => joint.quaternion.copy(saved[i]));
    },
    apply(weight) {
      origin.copy(pelvis.position);
      joints.forEach((joint, i) => saved[i].copy(joint.quaternion));
      pelvis.position.add(shift.set(0, -drop, .057).multiplyScalar(weight));
      trunk[0].rotateX(-.38 * weight);
      trunk[1].rotateX(.13 * weight);
      trunk[2].rotateX(.21 * weight);
      for (let i = 0; i < 2; i++) {
        const [hip, knee, foot, arm, elbow] = sides[i], side = i === 0 ? -1 : 1;
        old.copy(pelvis.quaternion).multiply(hip.quaternion);
        line.copy(knee.position).applyQuaternion(old);
        line.add(scratch.copy(foot.position).applyQuaternion(old.multiply(knee.quaternion))).sub(shift);
        old.multiply(foot.quaternion);
        pole.set(side * (.136 + .114 * weight), -.018, -1);
        solve(hip, knee, foot, pelvis.quaternion, line, pole, old);
        arm.rotateX(.38 * weight).rotateZ(side * .118 * weight);
        elbow.rotateX(.445 * weight);
      }
    },
  };
}

// Track the rotating grips with both hands. Work in unscaled bicycle space,
// bypassing world matrices so this is also correct on leaning bikes and slopes.
function fitHandlebars(body, small) {
  const find = name => body.getObjectByName(name);
  const chest = find('chest'), pelvis = find('pelvis'), head = find('head');
  const arms = ['L', 'R'].map(s => ['clav', 'arm', 'elbow', 'wrist'].map(k => find(k + s)));
  if (!chest || !pelvis || !head || arms.flat().some(b => !b)) return null;
  const joints = [chest, head, ...arms[0].slice(1), ...arms[1].slice(1)];
  const saved = joints.map(() => new Quaternion());
  const x = new Vector3(1,0,0), y = new Vector3(0,1,0);
  const pivot = new Vector3(0,.695,-.656);
  const solve = twoBoneSolver();
  const [base, lean, steer, torso, frame, old, temp] = Array.from({ length: 7 }, () => new Quaternion());
  const [origin, target, shoulder, line, pole, scratch] = Array.from({ length: 6 }, () => new Vector3());
  let applied = false;
  return {
    restore() {
      if (applied) joints.forEach((b, i) => b.quaternion.copy(saved[i]));
      applied = false;
    },
    steer(angle) {
      if (Math.abs(angle) < .0005) return;
      joints.forEach((b, i) => saved[i].copy(b.quaternion));
      applied = true;
      base.copy(pelvis.quaternion).multiply(chest.quaternion);
      origin.copy(chest.position).applyQuaternion(pelvis.quaternion).add(pelvis.position);
      steer.setFromAxisAngle(y, angle);
      lean.setFromAxisAngle(x, -Math.abs(angle) * (small ? .254 : .053));
      chest.quaternion.premultiply(lean).multiply(temp.setFromAxisAngle(y, angle * .56));
      head.quaternion.premultiply(temp.setFromAxisAngle(y, -.44 * angle));
      torso.copy(pelvis.quaternion).multiply(chest.quaternion);
      for (let i = 0; i < 2; i++) {
        const [clav, arm, elbow, wrist] = arms[i];
        old.copy(base).multiply(clav.quaternion);
        target.copy(clav.position).applyQuaternion(base).add(origin);
        target.add(scratch.copy(arm.position).applyQuaternion(old));
        target.add(scratch.copy(elbow.position).applyQuaternion(old.multiply(arm.quaternion)));
        target.add(scratch.copy(wrist.position).applyQuaternion(old.multiply(elbow.quaternion)));
        target.sub(pivot).applyQuaternion(steer).add(pivot);
        old.multiply(wrist.quaternion).premultiply(steer);

        frame.copy(torso).multiply(clav.quaternion);
        shoulder.copy(clav.position).applyQuaternion(torso).add(origin);
        shoulder.add(scratch.copy(arm.position).applyQuaternion(frame));
        solve(arm, elbow, wrist, frame, line.subVectors(target, shoulder),
          pole.set(i === 0 ? -.138 : .138, -.246, .211), old);
      }
    },
  };
}


function attach(root, key, person, vehicle, cloneRig, shadows, data) {
  const group = new Group();
  group.name = 'CampusRoamer';
  // The GLBs face -Z. Parent heading and wheel ground contact use +X.
  group.rotation.y = -Math.PI * .5;
  const body = person && cloneRig(person.scene);
  const ride = vehicle && vehicle.scene.clone(true);
  const bike = !!(ride && body);
  if (body) group.add(body);
  if (ride) group.add(ride);
  const mixer = body && new AnimationMixer(body);
  const actions = new Map();
  if (mixer) for (const clip of person.animations) actions.set(clip.name, mixer.clipAction(clip));
  const pack = body?.getObjectByName('Pack');
  const arms = bike && fitHandlebars(body, data.person === 1);
  const localMaterials = new Map();
  const paint = [], headlamps = [], tail = [], tint = new Color();
  const wheels = [], steering = [], pedals = [];
  const crank = ride?.getObjectByName('Crank');
  group.traverse(node => {
    if (node.name.startsWith('Wheel')) wheels.push(node);
    if (['ForkSteer','SteerL','SteerR'].includes(node.name)) steering.push(node);
    if (node.name === 'PedalL' || node.name === 'PedalR') pedals.push(node);
    if (!node.isMesh) return;
    node.castShadow = shadows || !!data.local;
    node.receiveShadow = true;
    const mat = node.material;
    const name = mat.name;
    if (name === 'Campus') {
      if (!ride && !data.local && data.paint != null) {
        const dyed = mat.clone();
        dyeCloth(dyed, tint);
        node.material = dyed;
        localMaterials.set(mat, dyed);
      }
      return;
    }
    const list = name === 'Paint' ? paint : name === 'Headlight' ? headlamps : name === 'Taillight' ? tail : null;
    if (!list) return;
    if (!localMaterials.has(mat)) {
      const owned = mat.clone();
      localMaterials.set(mat, owned);
      list.push(owned);
    }
    node.material = localMaterials.get(mat);
  });
  let previousPaint, lastAction = '', current = '', remaining = 0, elapsed = 0, turn = 0, phase = 0;
  let first = true, traveling = false;
  let stance, lowered = 0;
  const chooseClip = (d, v, dt) => {
    if (bike) return 'bike';
    if (d.mode === 1) {
      remaining = 0;
      lastAction = '';
      return 'swim';
    }
    const requested = d.action || '';
    if (requested !== lastAction) {
      lastAction = requested;
      if (requested === 'wave' || requested === 'jump') {
        remaining = actions.get(requested).getClip().duration;
        return requested;
      }
      if (requested === 'sit' || requested === 'crouch') remaining = 0;
    }
    remaining = Math.max(0, remaining - dt);
    if (remaining > 0 && (current !== 'wave' || v < .44)) return current;
    if (requested === 'sit') return 'sit';
    if (v < .105) return 'idle';
    if (requested === 'crouch') return 'walk';
    return v > (current === 'run' ? 2.31 : 2.65) ? 'run' : 'walk';
  };
  const pose = (d, v, yaw, dt, force) => {
    const name = chooseClip(d, v, dt);
    const action = actions.get(name);
    const moving = name === 'walk' || name === 'run';
    if (name !== current) {
      const prior = actions.get(current);
      const oneShot = name === 'wave' || name === 'jump';
      action.reset().setLoop(oneShot ? LoopOnce : LoopRepeat, oneShot ? 1 : Infinity);
      action.clampWhenFinished = oneShot;
      if (moving && traveling) {
        action.time = prior.time * action.getClip().duration / prior.getClip().duration;
      }
      action.play();
      if (prior) {
        if (name === 'swim' || current === 'swim') prior.stop();
        else action.crossFadeFrom(prior, name === 'jump' ? .072 : .17, false);
      }
      traveling = moving;
      current = name;
      force = true;
    }
    if (pack) pack.visible = d.mode !== 1 && d.pack !== false;
    // The existing network Y is measured at standing foot level, 1.37 m
    // below the surface while floating. Keep the dive displacement intact.
    body.position.y = d.mode === 1 ? safe(d.swimOffset, 1.08) : 0;
    elapsed += dt;
    const period = d.local || bike || state.distance < 8 ? 0 : state.distance < 17 ? .031 : .061;
    if (!force && elapsed < period) return;
    const rate = name === 'walk' ? clamp(v / 1.42, .33, 1.85)
      : name === 'run' ? clamp(v / 5.35, .64, 1.83)
      : name === 'swim' ? clamp(v / 1.31, .46, 1.72) : 1;
    action.setEffectiveTimeScale(bike ? 0 : rate);
    if (bike) action.time = phase / tau * action.getClip().duration;
    if (arms) arms.restore();
    // The mixer may skip tracks whose sampled values have not changed.
    if (lowered) stance.restore();
    mixer.update(elapsed);
    if (name === 'idle' || name === 'walk') {
      const target = d.action === 'crouch' ? 1 : 0;
      lowered = first ? target : clamp(lowered + (target ? 1 : -1) * 5 * elapsed, 0, 1);
      if (lowered) {
        stance ||= crouchPose(body);
        stance.apply(lowered * lowered * (3 - 2 * lowered));
      }
    } else lowered = 0;
    elapsed = 0;
    if (arms) arms.steer(yaw);
  };
  const state = {
    key, group, local: !!data.local, npc: !!data.npc, distance: 0, retiring: false,
    animate(d) {
      const dt = clamp(safe(d.dt), 0, .2), speed = safe(d.speed), v = Math.abs(speed);
      if (d.paint !== previousPaint && d.paint != null) {
        previousPaint = d.paint;
        tint.set(d.paint);
        for (const m of paint) m.color.copy(tint);
      }
      let yaw = 0;
      if (ride) {
        const lock = bike ? .62 - .44 * Math.min(1, v / 7) : .6 / (1 + v * .21);
        yaw = clamp(safe(d.steerRadians, clamp(safe(d.steer), -1, 1) * lock), -.62, .62);
        turn = (turn - speed * dt / (bike ? .344 : .365)) % tau;
        for (const wheel of wheels) wheel.rotation.x = turn;
        for (const pivot of steering) pivot.rotation.y = yaw;
        for (const m of headlamps) m.emissiveIntensity = d.lights ? 3.1 : .035;
        for (const m of tail) m.emissiveIntensity = d.brake ? 4.3 : d.lights ? 1.1 : .07;
        if (bike) {
          phase = ((safe(d.crank, phase + Math.max(0, speed) * dt / .792) % tau) + tau) % tau;
          if (crank) crank.rotation.x = -phase;
          for (const p of pedals) p.rotation.x = phase;
        }
      }
      if (body) pose(d, v, yaw, dt, first);
      first = false;
    },
    destroy() {
      group.removeFromParent();
      if (mixer) {
        mixer.stopAllAction();
        mixer.uncacheRoot(body);
      }
      release(group, false, localMaterials.values());
    },
  };
  root.add(group);
  return state;
}


/**
 * The caller owns parent, movement, labels and the fallback meshes. Update this
 * object once per visible key and pass dt in seconds. Drop keys on departure.
 * data.local has priority, while data.npc is limited to a smaller nearby set.
 */
export function createRoamingModels({ quality = 'med', maxModels, onError } = {}) {
  const profile = profiles[quality] || profiles.med;
  const cap = Math.max(1, Math.floor(safe(maxModels, profile.cap)));
  const active = new Map(), cache = new Map();
  let disposed = false, modules = null, cloneRig;
  function request(index) {
    const prior = cache.get(index);
    if (prior && (!prior.retryAt || prior.retryAt > Date.now())) return prior.template;
    const entry = {};
    cache.set(index, entry);
    // Shared requests never attach a mesh themselves. Recheck the key's mode
    // and budget on the next update, even if an earlier download just finished.
    modules ||= Promise.all([
      import('three/addons/loaders/GLTFLoader.js'),
      import('three/addons/utils/SkeletonUtils.js'),
    ]);
    const imports = modules;
    imports.then(([{ GLTFLoader }, rig]) => {
      if (disposed) return null;
      cloneRig = rig.clone;
      return new GLTFLoader().loadAsync(files[index]);
    }).then(template => {
      if (!template) return;
      if (disposed) release(template.scene, true);
      else entry.template = template;
    }).catch(error => {
      if (disposed) return;
      entry.retryAt = Date.now() + 30000;
      if (!cloneRig && modules === imports) modules = null;
      onError?.(error);
    });
    return null;
  }
  function drop(key) {
    const item = active.get(key);
    if (!item) return;
    active.delete(key);
    item.destroy();
  }
  function room(d, distance) {
    if (!d.npc && active.size < cap) return true;
    let candidates = 0, farthest = -1, victim;
    for (const item of active.values()) {
      if (item.local || (d.npc && !item.npc)) continue;
      candidates++;
      const score = item.distance + (item.npc ? 8 : 0);
      if (score > farthest) { victim = item; farthest = score; }
    }
    if (active.size < cap && candidates < profile.crowd) return true;
    // Return a possible replacement without changing it. The new model can
    // still have a slow download, or be waiting for a retry after a failure.
    if (victim && (d.local || (!d.npc && victim.npc) || distance + (d.npc ? 8 : 0) < farthest * .69)) {
      return victim;
    }
    return false;
  }
  function update(key, parent, data) {
    if (disposed) return false;
    const mode = data.mode ?? 0;
    let state = active.get(key);
    if (!parent || data.firstPerson || mode < 0 || mode > 3 || !Number.isInteger(mode)) {
      if (state) drop(key);
      return false;
    }
    const distance = data.distance ?? 0;
    const person = clamp(Math.trunc(safe(data.person)), 0, 2);
    const variant = mode === 2 ? 'car' : mode === 3 ? person + 3 : person;
    const range = data.npc ? profile.npcRange : profile.range[mode];
    if (!data.local && (!Number.isFinite(distance) || distance > range * (state ? 1.17 : 1))) {
      if (state) drop(key);
      return false;
    }
    if (state && (state.retiring || state.key !== variant || state.npc !== !!data.npc || state.local !== !!data.local)) {
      drop(key);
      if (state.retiring) return false;
      state = null;
    }
    if (!state) {
      const slot = room(data, distance);
      if (!slot) return false;
      const body = mode !== 2 ? request(person) : null;
      const vehicle = mode >= 2 ? request(mode === 2 ? 3 : 4) : null;
      if ((mode !== 2 && !body) || (mode >= 2 && !vehicle)) return false;
      if (slot !== true) {
        // Let the previous caller reveal its fallback on its next update.
        slot.retiring = true;
        return false;
      }
      state = attach(parent, variant, body, vehicle, cloneRig, quality !== 'low', data);
      active.set(key, state);
    }
    if (state.group.parent !== parent) parent.add(state.group);
    state.distance = distance;
    state.animate(data);
    return true;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const key of active.keys()) drop(key);
    for (const entry of cache.values()) if (entry.template) release(entry.template.scene, true);
    cache.clear();
  }
  return { update, drop, dispose };
}
