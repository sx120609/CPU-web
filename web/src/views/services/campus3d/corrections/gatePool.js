// The still water of the gate pool. With reflections on it is part of the lake's mirror (one picture for all water, see
// buildWater in app.js). Phones do not draw that picture: there the surface works out what it mirrors by itself, from the
// three ring walls, the two rows of ginkgos and the sky. Both are one draw call or none.
import { GATE_AT, POOL, POOL_Y, RINGS, RING_A, RING, GINKGO, ROW, gateAt } from './southGate.js';

const corners = () => [[POOL.a0, POOL.b0], [POOL.a1, POOL.b0], [POOL.a1, POOL.b1], [POOL.a0, POOL.b1]].map(([a, b]) => gateAt(a, b));
// Places along the pool, for the test whether any water is in view.
export const poolSpots = () => [0, 0.33, 0.67, 1].map((t) => gateAt(-0.5, POOL.b0 + (POOL.b1 - POOL.b0) * t));

// The lake lies in its local xy plane (y is minus z) at height `level`; the pool goes in a little deeper.
export function withPool(THREE, lake, level) {
  const n = lake.attributes.position.count, out = new THREE.BufferGeometry(), p = corners(), X = lake.index.array;
  const add = (name, size, extra) => { const src = lake.attributes[name].array, a = new Float32Array(src.length + extra.length); a.set(src); a.set(extra, src.length); out.setAttribute(name, new THREE.BufferAttribute(a, size)); };
  add('position', 3, p.flatMap(([x, z]) => [x, -z, POOL_Y - level])); add('normal', 3, p.flatMap(() => [0, 0, 1])); add('uv', 2, p.flatMap(([x, z]) => [x, -z]));
  const up = (p[1][0] - p[0][0]) * -(p[2][1] - p[0][1]) + (p[1][1] - p[0][1]) * (p[2][0] - p[0][0]) > 0, idx = up ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
  out.setIndex(new THREE.BufferAttribute(Uint32Array.from([...X, ...idx.map((i) => i + n)]), 1)); return out;
}

// Smooth water: small ripples only, and a mirror at any angle. The picture is that of the lake's level, so the pool looks it
// up as far above its own surface as the edge that was cut off there.
export function calmPool(material) {
  const swap = (s, a, b) => { if (!s.includes(a)) throw new Error('gate pool: the water shader has changed: ' + a); return s.replace(a, b); };
  material.vertexShader = swap(material.vertexShader, 'mirrorCoord = textureMatrix * mirrorCoord;', 'mirrorCoord.y += max( 0.0, 0.3 - mirrorCoord.y );\nmirrorCoord = textureMatrix * mirrorCoord;');
  let f = swap(material.fragmentShader, 'vec3 surfaceNormal = normalize( noise.xzy * vec3( 1.5, 1.0, 1.5 ) );', 'float still = step( worldPosition.y, 0.22 );\nfloat rough = mix( 1.5, 0.22, still );\nvec3 surfaceNormal = normalize( noise.xzy * vec3( rough, 1.0, rough ) );');
  f = swap(f, 'float rf0 = 0.05;', 'float rf0 = mix( 0.05, 0.42, still );'); f = swap(f, 'vec3( 0.025 ) + reflectionSample', 'vec3( mix( 0.025, 0.0, still ) ) + reflectionSample');
  material.fragmentShader = f;
}

const LEAF = { spring: '#a9cf62', summer: '#5f9a3c', autumn: '#eec024', winter: '#6d6458' };
export function plainPool(THREE, sky) {
  const p = corners(), g = new THREE.BufferGeometry(), v = (k) => [p[k][0], POOL_Y, p[k][1]], f = (x) => x.toFixed(3);
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 2, 3].flatMap(v), 3));
  const m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, fog: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uZenith: sky.uZenith, uHorizon: sky.uHorizon, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSun: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() }, uLeaf: { value: new THREE.Color() }, uBare: { value: 0 }, uTime: { value: 0 } },
    vertexShader: `varying vec3 vP;
      #include <fog_pars_vertex>
      void main() { vP = (modelMatrix * vec4(position, 1.0)).xyz; vec4 mvPosition = viewMatrix * vec4(vP, 1.0); gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `uniform vec3 uZenith, uHorizon, uSunDir, uSun, uAmb, uLeaf; uniform float uBare, uTime; varying vec3 vP;
      #include <common>
      #include <fog_pars_fragment>
      float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + 1.0), f.x), f.y); }
      // rays and points in the frame of the gate: x along the wall, y up, z outward
      vec3 frame(vec3 q) { return vec3(q.x * 0.837 + q.z * 0.548, q.y, -q.x * 0.548 + q.z * 0.837); }
      vec3 stone(vec3 n, vec3 at) { return vec3(0.52, 0.55, 0.54) * (0.92 + 0.12 * n2(at.xy * vec2(3.0, 1.4) + at.z)) * (uAmb + uSun * max(0.0, dot(n, uSunDir))); }
      bool solid(vec2 q) { return abs(q.x) < ${f(RING.W)} && q.y < ${f(RING.H)} && length(q - vec2(0.0, ${f(RING.Y)})) > ${f(RING.R)}; }
      void ring(float b, vec3 o, vec3 d, inout float best, inout vec3 col) {
        float s = -sign(d.z), t = (b + s * ${f(RING.D)} - o.z) / d.z; if (t < 0.0 || t > best) return;
        vec3 q = o + d * t; vec2 w = vec2(q.x - ${f(RING_A)}, q.y);
        if (solid(w)) { best = t; col = stone(vec3(-0.548 * s, 0.0, 0.837 * s), q); return; }
        vec3 e = q + d * abs(${f(2 * RING.D)} / d.z); if (solid(vec2(e.x - ${f(RING_A)}, e.y)) && abs(w.x) < ${f(RING.W)} && w.y < ${f(RING.H)}) { best = t; col = vec3(0.62, 0.6, 0.57) * (uAmb + uSun * 0.25); }
      }
      void trees(float a, vec3 o, vec3 d, inout float best, inout vec3 col) {
        float t = (a - o.x) / d.x; if (t < 0.0 || t > best) return; vec3 q = o + d * t; if (q.z > ${f(ROW[0] + 2.4)} || q.z < ${f(ROW[ROW.length - 1] - 2.4)}) return;
        float k = (${f(ROW[0])} - q.z) / 4.0, i = floor(k + 0.5), x = (k - i) * 4.0, size = 0.85 + 0.3 * h2(vec2(i, a)); if (abs(${f(ROW[0])} - i * 4.0 + 32.0) < 1.4) return;
        float grain = n2(q.zy * 2.6 + a) * 0.6 + n2(q.zy * 6.5) * 0.4, y = (q.y - 5.6 * size) / (3.6 * size), crown = x * x / (4.6 * size) + y * y;
        if (uBare < 0.5 && crown < 0.55 + grain * 0.75) { best = t; col = uLeaf * (0.45 + 0.9 * grain) * (uAmb * 1.3 + uSun * (0.32 + 0.3 * y)); }
        else if (abs(x) < mix(0.17, 0.06, clamp(q.y / 6.0, 0.0, 1.0)) && q.y < 7.0) { best = t; col = (q.y < 1.2 ? vec3(0.8, 0.78, 0.74) : vec3(0.16, 0.12, 0.09)) * (uAmb + uSun * 0.35); }
      }
      void main() {
        vec3 v = normalize(vP - cameraPosition); vec2 r = vec2(n2(vP.xz * 1.3 + uTime * 0.25), n2(vP.zx * 1.3 - uTime * 0.21)) - 0.5;
        float far = smoothstep(4.0, 40.0, distance(vP, cameraPosition)); vec3 n = normalize(vec3(r.x * 0.018 * (1.0 - 0.6 * far), 1.0, r.y * 0.018 * (1.0 - 0.6 * far))), m = reflect(v, n); m.y = max(m.y, 0.004);
        vec3 o = frame(vP - vec3(${f(GATE_AT[0])}, 0.0, ${f(GATE_AT[1])})), d = frame(m); d.x = abs(d.x) < 1e-4 ? 1e-4 : d.x; d.z = abs(d.z) < 1e-4 ? 1e-4 : d.z;
        vec3 col = mix(uHorizon, uZenith, pow(m.y, 0.45));
        float edge = 0.15 + 0.12 * n2(vec2(atan(m.x, m.z) * 14.0, 0.5)) + 0.05 * n2(vec2(atan(m.x, m.z) * 60.0, 2.0)); // the trees of the garden behind
        if (m.y < edge) col = mix(vec3(0.05, 0.1, 0.03), vec3(0.13, 0.24, 0.07), n2(vec2(atan(m.x, m.z) * 40.0, m.y * 40.0))) * (uAmb * 1.4 + uSun * 0.55);
        float best = 1e4; ${GINKGO.map((a) => `trees(${f(a)}, o, d, best, col);`).join(' ')} ${RINGS.map((b) => `ring(${f(b)}, o, d, best, col);`).join(' ')}
        float c = max(0.0, dot(-v, n)), k = 0.3 + 0.7 * pow(1.0 - c, 3.0); vec3 deep = vec3(0.016, 0.034, 0.034) * (uAmb + uSun) * 1.3;
        gl_FragColor = vec4(mix(deep, col, k), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  g.setIndex([0, 1, 2, 0, 2, 3]); g.computeBoundingSphere(); const mesh = new THREE.Mesh(g, m); mesh.name = 'gatePool';
  mesh.userData.light = (sun, dir, hemi, day, season) => { const u = m.uniforms; u.uSunDir.value.copy(dir); u.uSun.value.copy(sun.color).multiplyScalar(sun.intensity / Math.PI); u.uAmb.value.copy(hemi.color).multiplyScalar(hemi.intensity / Math.PI + 0.1 * day + 0.01); u.uLeaf.value.set(LEAF[season]); u.uBare.value = season === 'winter' ? 1 : 0; };
  return mesh;
}
