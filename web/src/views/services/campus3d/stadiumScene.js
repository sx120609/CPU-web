// The running track, its football pitch and the west stand, modelled after school photographs of 2023-06, 2025-11 and
// 2026-03 on the outline measured from satellite pictures (stadiumStand.js). Everything is built in a local frame:
// x along the home straight to the south, y up, z from the middle of the pitch towards the stand.
import * as THREE from 'three';
import { Builder } from './coasterScene.js';
import { STADIUM_STAND as Q, standRow, standTop, standRoof, standAisles } from './stadiumStand.js';

const C = { wall: '#d9d3c6', slab: '#c4c0b6', tread: '#aeaaa0', aisle: '#5b97c6', steel: '#f1f2f1', rail: '#b9bfc3', pipe: '#b5b1a6', lip: '#dcd8ce', room: '#8f8c84', frame: '#a9b0b3', dark: '#23272b', louvre: '#4a5056', block: '#9fa9ab', maroon: '#6d3a34', glass: '#2c3a42', post: '#cfcac0', black: '#17191b' };
const SEAT = ['#b01f30', '#2a69bd', '#cfae66', '#1f7f5c'];
const DECK = Q.deck, FRONT = Q.frontOffset;
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// 105 x 68 m pitch and eight lanes of 1.22 m around it. Drawn by the shader, so every line stays sharp at any distance.
const ST = 84.39 / 2, R0 = 36.5, LANE = 1.22, R1 = R0 + 8 * LANE, TURF = 55.9;   // TURF: end of the carpet behind the goals

function surfaceMaterial(canvasTex, mkCanvas) {
  // r: blades of turf, g: rubber granules
  const N = 256, c = mkCanvas(N, N), g = c.getContext('2d'); let s = 77; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  g.fillStyle = 'rgb(120,128,128)'; g.fillRect(0, 0, N, N);
  for (let i = 0; i < 5200; i++) {
    const x = rnd() * N, y = rnd() * N, l = 3 + rnd() * 8, a = rnd() * 6.28, v = Math.floor(50 + rnd() * 190); g.strokeStyle = `rgba(${v},128,128,.8)`; g.lineWidth = 0.8 + rnd();
    for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) { if (x + ox < -12 || x + ox > N + 12 || y + oy < -12 || y + oy > N + 12) continue; g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l); g.stroke(); }
  }
  const im = g.getImageData(0, 0, N, N); for (let i = 0; i < N * N; i++) im.data[i * 4 + 1] = clamp(128 + (rnd() + rnd() - 1) * 120, 0, 255); g.putImageData(im, 0, 0);
  const tex = canvasTex(c, false), m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, emissive: 0xfff1d8, emissiveIntensity: 0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFib = { value: tex };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vF;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvF = position.xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vF; uniform sampler2D uFib;
      float fH(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
      float fN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(fH(i), fH(i + vec2(1, 0)), f.x), mix(fH(i + vec2(0, 1)), fH(i + vec2(1, 1)), f.x), f.y); }
      // share of the pixel covered by a line of half-width w at distance d, for a pixel fw wide
      float fL(float d, float w, float fw) { return clamp(w + 0.5 * fw - abs(d), 0.0, min(2.0 * w, fw)) / fw; }
      float fBox(vec2 p, vec2 b) { vec2 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); }`)
      .replace('#include <map_fragment>', `
      {
        vec2 p = vF, ap = abs(p); float px = max(length(fwidth(p)) * 0.8, 1e-4), near = 1.0 - smoothstep(0.012, 0.12, px);
        vec3 fib = texture2D(uFib, p * 0.62).rgb, fib2 = texture2D(uFib, p.yx * 2.1).rgb;
        float big = fN(p * 0.09) * 0.6 + fN(p * 0.31 + 7.0) * 0.4, rd = length(vec2(max(ap.x - ${ST.toFixed(3)}, 0.0), p.y)), turfD = max(ap.x - ${TURF.toFixed(2)}, rd - ${(R0 - 0.6).toFixed(2)}); float line = 0.0; vec3 col;   // the carpet runs on to the kerb, behind the goals to a straight edge
        if (turfD < 0.0) {
          float band = step(0.5, fract(p.x / 17.72 + 0.25));
          col = mix(vec3(0.058, 0.122, 0.034), vec3(0.066, 0.137, 0.038), band) * (0.86 + 0.28 * big);
          // worn mouths and centre, and black infill showing between the blades
          float wear = max(1.0 - smoothstep(2.0, 9.0, length((ap - vec2(49.0, 0.0)) * vec2(1.2, 0.8))), 0.6 * (1.0 - smoothstep(2.0, 11.0, length(p))));
          col = mix(col, vec3(0.088, 0.125, 0.052), wear * 0.45 * fN(p * 1.3));
          float bl = (fib.r - 0.47) * 0.9 + (fib2.r - 0.47) * 0.8; col *= 1.0 + near * bl * 1.15; col += near * max(0.0, bl - 0.28) * vec3(0.06, 0.085, 0.03);
          float r = length(p), pen = length(ap - vec2(41.5, 0.0));
          line = max(line, fL(r - 9.15, 0.06, px)); line = max(line, fL(fBox(p, vec2(52.44, 33.94)), 0.06, px));
          line = max(line, step(ap.y, 34.0) * fL(p.x, 0.06, px)); line = max(line, 1.0 - smoothstep(0.11, 0.11 + px, min(r, pen)));
          vec2 gl = vec2(ap.x - 52.5, p.y); line = max(line, step(ap.x, 52.5) * max(fL(fBox(gl, vec2(16.5, 20.16)), 0.06, px), fL(fBox(gl, vec2(5.5, 9.16)), 0.06, px)));
          line = max(line, step(ap.x, 36.0) * fL(pen - 9.15, 0.06, px)); line = max(line, step(max(ap.x - 52.5, ap.y - 34.0), 0.0) * fL(length(ap - vec2(52.5, 34.0)) - 1.0, 0.06, px));
          col = mix(col, vec3(0.80, 0.82, 0.78), line * 0.9);
        } else {
          float x = (rd - ${R0.toFixed(2)}) / ${LANE.toFixed(2)}, k = clamp(floor(x + 0.5), 0.0, 8.0);
          bool home = p.y > ${R0.toFixed(2)} && ap.x < 62.0, lanes = x > 0.0 && x < 8.0;
          // the whole width of the home straight is laid in fresh deep blue, bend corners included; the older bends, the
          // back straight and the areas behind the goals have faded, least on the two inner lanes
          bool fresh = p.y > ${(R0 - 0.6).toFixed(2)};
          col = fresh ? vec3(0.043, 0.128, 0.42) : mix(vec3(0.072, 0.158, 0.40), vec3(0.118, 0.198, 0.385), x < 0.0 ? 0.8 : smoothstep(1.0, 4.5, x));
          col *= 0.88 + 0.24 * big; col = mix(col, vec3(0.13, 0.20, 0.42), 0.22 * fN(p * vec2(0.05, 0.6)) * (lanes ? 1.0 : 0.5));
          if (!fresh) col = mix(col, vec3(0.27, 0.33, 0.44), 0.26 * smoothstep(0.45, 0.9, fN(p * 0.17 + 3.0)) * (x < 0.0 ? 1.0 : 0.45));
          col *= 1.0 + near * ((fib2.g - 0.5) * 0.9 + (fib.g - 0.5) * 0.5);
          line = fL((x - k) * ${LANE.toFixed(2)}, 0.026, px);
          if (home) { float hx = (p.y - ${R0.toFixed(2)}) / ${LANE.toFixed(2)}, hk = clamp(floor(hx + 0.5), 0.0, 8.0); line = max(line, fL((hx - hk) * ${LANE.toFixed(2)}, 0.026, px)); }
          float across = step(${R0.toFixed(2)}, p.y) * step(p.y, ${R1.toFixed(2)});
          line = max(line, across * fL(p.x - ${ST.toFixed(3)}, 0.026, px)); line = max(line, across * fL(p.x + ${(100 - ST).toFixed(3)}, 0.026, px));
          // staggered start of the 400 m, hurdle and relay ticks along the straights
          if (p.y < 0.0 && lanes) { float t = fract(p.x / 9.14); line = max(line, step(0.86, abs(fract(x) - 0.5) * 2.0) * fL((t - 0.5) * 9.14, 0.05, px) * 0.8); }
          col = mix(col, vec3(0.78, 0.82, 0.86), line * 0.92);
        }
        diffuseColor.rgb = col;
      }
      #include <map_fragment>`)   // last, so that snow lies on top
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { vec2 a = (vF - vec2(-46.0, -14.0)) / 52.0, b = (vF - vec2(46.0, -14.0)) / 52.0; totalEmissiveRadiance *= diffuseColor.rgb * (0.12 + exp(-dot(a, a)) + exp(-dot(b, b))); }`);
  };
  m.customProgramCacheKey = () => 'stadium-field'; m.userData.tex = tex;
  return m;
}

function surfaceGeometry() {
  const s = new THREE.Shape(), r = R1 + 0.7, X = 67.5, back = FRONT + 0.3, a = Math.acos((X - ST) / r);   // the apron up to the stand joins the bend where it leaves it
  s.moveTo(-ST, -r); s.lineTo(ST, -r); s.absarc(ST, 0, r, -Math.PI / 2, a, false); s.lineTo(X, back); s.lineTo(-X, back); s.lineTo(-X, Math.sin(a) * r); s.absarc(-ST, 0, r, Math.PI - a, Math.PI * 1.5, false);
  const g = new THREE.ShapeGeometry(s, 40), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i), 0.03, p.getY(i));
  const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; }
  g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: p.count * 3 }, (_, i) => +(i % 3 === 1)), 3)); g.computeBoundingSphere(); return g;
}

// Sunlight that comes through the cloth: on its underside, and as a soft fill on the steel below it.
function throughCloth(m, k, cloth) {
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
      { ${cloth ? 'float f = gl_FrontFacing ? 0.0 : max(dot(directionalLights[0].direction, -normal), 0.0) * 0.8 + 0.2;' : 'float f = 1.0;'}
        reflectedLight.indirectDiffuse += BRDF_Lambert(material.diffuseColor) * directionalLights[0].color * f * ${k.toFixed(3)}; }
      #endif`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= diffuseColor.rgb;');   // lamps under the roof light things in their own colour
  };
  m.customProgramCacheKey = () => 'stadium-' + (cloth ? 'cloth' : 'fill') + k;
  return m;
}

// Moulded bucket seat, facing -z; the far one is just its pan and its back.
function seatGeometry(far) {
  const prof = far ? [[-0.2, 0.4], [0.17, 0.4], [0.25, 0.76]] : [[-0.215, 0.35], [-0.2, 0.41], [-0.02, 0.385], [0.13, 0.39], [0.19, 0.45], [0.235, 0.64], [0.25, 0.77], [0.275, 0.76]];
  const xs = far ? [[-0.215, 0], [0.215, 0]] : [[-0.225, 0.045], [-0.17, 0], [0.17, 0], [0.225, 0.045]], pos = [], ix = [];
  for (const [z, y] of prof) for (const [x, up] of xs) { const lean = clamp((y - 0.45) / 0.3, 0, 1); pos.push(x * (y > 0.7 ? 0.93 : 1), y + up * (1 - lean), z - up * lean); }
  const w = xs.length; for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < w - 1; i++) { const a = j * w + i; ix.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); }
  if (!far) { const n = pos.length / 3; pos.push(-0.06, 0, 0.1, 0.06, 0, 0.1, 0.06, 0.39, 0.06, -0.06, 0.39, 0.06); ix.push(n, n + 2, n + 1, n, n + 3, n + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}

// ctx: { low, mkCanvas, canvasTex(canvas, srgb, repeat), nightMats }
export function createStadium(ob, ctx) {
  const { low, mkCanvas, canvasTex } = ctx, group = new THREE.Group(); group.name = 'stadium';
  const west = -ob.uz < 0 ? 1 : -1, X = new THREE.Vector3(ob.ux, 0, ob.uz), Z = new THREE.Vector3(-ob.uz * west, 0, ob.ux * west);
  if (X.clone().cross(new THREE.Vector3(0, 1, 0)).dot(Z) < 0) X.negate();                             // keep the frame right-handed
  group.matrix.makeBasis(X, new THREE.Vector3(0, 1, 0), Z).setPosition(ob.cx, 0, ob.cz); group.matrix.decompose(group.position, group.quaternion, group.scale); group.updateMatrixWorld(true);
  const solid = throughCloth(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0, emissive: 0xfff1d8, emissiveIntensity: 0 }), 0.05, false), steel = throughCloth(new THREE.MeshStandardMaterial({ color: C.steel, roughness: 0.5, metalness: 0 }), 0.16, false);
  const meshes = {}, add = (name, geo, mat, { shadow = true, layer = 0, parent = group } = {}) => {
    geo.deleteAttribute('aGlow'); geo.deleteAttribute('aMark'); if (!mat.vertexColors) geo.deleteAttribute('color');
    const m = new THREE.Mesh(geo, mat); m.name = 'stadium-' + name; m.castShadow = shadow; m.receiveShadow = true; m.layers.set(layer); parent.add(m); meshes[name] = m; return m;
  };
  const world = (x, z) => { const v = new THREE.Vector3(x, 0, z).applyMatrix4(group.matrixWorld); return [v.x, v.z]; };

  // ---- playing surface ----
  const field = surfaceMaterial(canvasTex, mkCanvas), fm = add('field', surfaceGeometry(), field, { shadow: false }); fm.renderOrder = -1;
  {
    // lane numbers at the finish, read by the runners
    const c = mkCanvas(1024, 128), g = c.getContext('2d'); g.fillStyle = '#f2f4f5'; g.font = '700 118px "Noto Sans SC", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i < 8; i++) g.fillText(String(8 - i), 64 + i * 128, 68);
    const geo = new THREE.PlaneGeometry(8 * LANE, LANE); geo.rotateX(-Math.PI / 2); geo.rotateY(Math.PI / 2); geo.translate(0, 0.045, (R0 + R1) / 2);
    const a = geo.clone(); a.translate(ST - 1.6, 0, 0); const b = geo; b.translate(ST - 100 - 1.6, 0, 0);
    const mat = new THREE.MeshStandardMaterial({ map: canvasTex(c, true, false), transparent: true, depthWrite: false, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    for (const [i, q] of [a, b].entries()) add('lane' + i, q, mat, { shadow: false, layer: 1 });
  }

  // ---- the stand: treads, walls, booth, ground floor ----
  const B = new Builder(24000), steps = [], rows = Q.modelRows, zOf = (k) => FRONT + Q.walk + k * Q.modelRowDepth;
  const y0 = (k) => DECK + 0.2 + k * Q.modelRowRise, half = (k) => Math.sqrt(Math.max(0, (Q.topRow - zOf(k) - Q.modelRowDepth) / Q.topCurve));
  const DOOR = { from: 1, to: 8, w: 1.4 }, doorU = (s, i, z) => s * (standAisles(z)[i] - (i === 1 ? 2.1 : -2.2));
  const inDoor = (u, k) => k >= DOOR.from && k < DOOR.to && [1, 2].some((i) => Math.abs(Math.abs(u) - doorU(1, i, zOf(4))) < DOOR.w);
  const inBooth = (u, k) => k < 5 && Math.abs(u) < 5.6, gangway = (u, k) => (k === 4 || k === 5) && Math.abs(u) < doorU(1, 1, zOf(4)) - DOOR.w;
  const kind = (u, z) => { const a = standAisles(z), q = Math.abs(u); for (const [i, c2] of a.entries()) if (Math.abs(q - c2) < Q.aisle / 2) return -1; return q < a[1] ? 0 : q < a[2] ? 1 : q < a[3] ? 2 : 3; };
  // Past the last seats, behind a raking wall, bare tiers two rows high run on to the ends (seen at the north end; the
  // south end is taken to match, no photograph shows it).
  const END = Q.seatEnd;
  for (let k = 0; k < rows; k++) {
    const z = zOf(k), h = half(k), z1 = z + Q.modelRowDepth, cuts = [-h, h]; if (h > END) cuts.push(-END, END);
    for (const a of standAisles(z)) for (const s of [-1, 1]) for (const d of [-1, 1]) { const u = s * a + d * Q.aisle / 2; if (Math.abs(u) < h) cuts.push(u); }
    if (k < 6) cuts.push(-5.6, 5.6); if (k >= DOOR.from && k < DOOR.to) for (const s of [-1, 1]) for (const i of [1, 2]) for (const d of [-1, 1]) cuts.push(doorU(s, i, zOf(4)) + d * DOOR.w);
    cuts.sort((a, b) => a - b);
    for (let i = 0; i < cuts.length - 1; i++) {
      const a = cuts[i], b = cuts[i + 1], m = (a + b) / 2; if (b - a < 0.02 || inDoor(m, k) || inBooth(m, k)) continue;
      if (Math.abs(m) > END) continue;
      const y = y0(k), aisle = kind(m, z + 0.4) < 0, gang = gangway(m, k), yy = gang ? y0(4) : y;
      B.paint(aisle ? C.aisle : C.tread, 0, 0.85);
      const foot = k === 6 && gangway(m, 5) ? y0(4) - 0.05 : yy - Q.modelRowRise - 0.05;   // down to the cross walk
      if (!(gang && k === 5)) B.quad([b, foot, z], [a, foot, z], [a, yy, z], [b, yy, z]);
      B.quad([a, yy, z1], [b, yy, z1], [b, yy, z], [a, yy, z]);
      if (aisle) { B.block(a, yy, z + Q.modelRowDepth / 2, b, yy + Q.modelRowRise / 2, z1); continue; }
      if (gang) continue;
      if (k === 6 && Math.abs(m) < doorU(1, 1, zOf(4))) { B.paint(C.wall); B.block(a, y0(4), z - 0.12, b, y + 0.55, z + 0.06); }
      steps.push([a, b, z, y, k]);
    }
  }
  // rear walk, its wall following the curve, and the outer face down to the low annex behind
  const N = 48, U = Math.sqrt((Q.topRow - FRONT - Q.walk) / Q.topCurve), curve = [];
  for (let i = 0; i <= N; i++) { const u = lerp(-U, U, i / N), z = standTop(u), y = standRow(z) + 0.05; curve.push([u, y, z]); }
  const strip = (dz0, dy0, dz1, dy1, flip) => { for (let i = 0; i < N; i++) { const p = (c, dz, dy) => [c[0], dy === null ? 0 : c[1] + dy, c[2] + dz], a = p(curve[i], dz0, dy0), b = p(curve[i + 1], dz0, dy0), c = p(curve[i + 1], dz1, dy1), d = p(curve[i], dz1, dy1); flip ? B.quad(b, a, d, c) : B.quad(a, b, c, d); } };
  // The slab begins where the last row at that place ends, so its front edge is stepped like the rows, with a riser below.
  {
    const cuts = curve.map((c) => c[0]), on = (u) => { const t = clamp((u + U) / (2 * U) * N, 0, N), i = Math.min(N - 1, Math.floor(t)); return [0, 1, 2].map((j) => lerp(curve[i][j], curve[i + 1][j], t - i)); };
    for (let k = 0; k < rows; k++) cuts.push(-half(k), half(k)); cuts.push(-END, END);
    const back = (u) => on(u)[2] + 1.95; for (let k = 0; k < rows; k += 2) { let a = END, b = U; if (back(a) < zOf(k) || back(b) > zOf(k)) continue; for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (back(m) > zOf(k)) a = m; else b = m; } cuts.push(-a, a); }
    cuts.sort((a, b) => a - b);
    for (let i = 0; i < cuts.length - 1; i++) {
      const a = on(cuts[i]), b = on(cuts[i + 1]); if (b[0] - a[0] < 1e-3) continue;
      const m = (a[0] + b[0]) / 2; let k = 0;
      if (Math.abs(m) > END) { B.paint(C.slab, 0, 0.85); for (; zOf(k) < back(m); k += 2) { const z = zOf(k), y = y0(k), d = k ? y0(k - 2) : DECK, z1 = zOf(k + 2); B.quad([b[0], d, z], [a[0], d, z], [a[0], y, z], [b[0], y, z]); B.quad([a[0], y, Math.min(z1, back(a[0]))], [b[0], y, Math.min(z1, back(b[0]))], [b[0], y, z], [a[0], y, z]); } continue; }
      while (k < rows && half(k) > Math.abs(m)) k++;
      const z = zOf(k), y = k ? y0(k - 1) : DECK; B.paint(C.tread, 0, 0.9); B.quad([a[0], a[1], a[2] + 1.95], [b[0], b[1], b[2] + 1.95], [b[0], b[1], z], [a[0], a[1], z]);
      B.paint(C.slab, 0, 0.85); B.quad([b[0], y, z], [a[0], y, z], [a[0], a[1], z], [b[0], b[1], z]);
    }
    for (let k = 0; k < rows; k++) if (half(k) < END) for (const s of [-1, 1]) { const u = s * half(k), y = y0(k), t = on(u)[1], z = zOf(k), z1 = z + Q.modelRowDepth; s > 0 ? B.quad([u, y, z], [u, y, z1], [u, t, z1], [u, t, z]) : B.quad([u, y, z1], [u, y, z], [u, t, z], [u, t, z1]); }
  }
  B.paint(C.wall, 0, 0.8); strip(1.95, 0, 1.95, 1.3, true); strip(2.2, 1.3, 1.95, 1.3, false); strip(2.2, null, 2.2, 1.3, false);
  for (const s of [-1, 1]) { const c = s < 0 ? curve[0] : curve[N]; B.block(Math.min(c[0], c[0] + s * 0.3), 0, FRONT, Math.max(c[0], c[0] + s * 0.3), c[1] + 1.1, c[2] + 2.2); }

  // slanting walls beside the gangways, with their doorways
  const slab = (u, th, zy) => { for (let i = 0; i < zy.length - 1; i++) { const [za, ya, ba] = zy[i], [zb, yb, bb] = zy[i + 1], l = u - th / 2, r = u + th / 2; B.quad([l, ba, za], [l, bb, zb], [l, yb, zb], [l, ya, za]); B.quad([r, bb, zb], [r, ba, za], [r, ya, za], [r, yb, zb]); B.quad([l, ya, za], [l, yb, zb], [r, yb, zb], [r, ya, za]); if (!i) B.quad([r, ba, za], [l, ba, za], [l, ya, za], [r, ya, za]); if (i === zy.length - 2) B.quad([l, bb, zb], [r, bb, zb], [r, yb, zb], [l, yb, zb]); } };
  for (const s of [-1, 1]) { const u = s * (END + 0.12), z = standTop(END) + 1.95; B.paint(C.wall, 0, 0.8); slab(u, 0.24, [[FRONT + Q.walk + 0.95, y0(1) + 0.3, DECK], [z, standRow(z) + 0.75, DECK]]); }   // raking wall past the last seats
  const zd0 = zOf(DOOR.from), zd1 = zOf(DOOR.to), floor = y0(DOOR.from);
  for (const s of [-1, 1]) for (const i of [1, 2]) {
    const u = doorU(s, i, zOf(4)), top = y0(DOOR.to) + 0.75;
    B.paint(C.wall, 0, 0.8); for (const d of [-1, 1]) slab(u + d * DOOR.w, 0.2, [[zd0 - 0.1, floor + 0.95, DECK], [zd0 + 3.4, top, DECK], [zd1 + 0.2, top, DECK]]);
    B.paint(C.slab); B.quad([u - DOOR.w, floor, zd1], [u + DOOR.w, floor, zd1], [u + DOOR.w, floor, zd0], [u - DOOR.w, floor, zd0]); B.quad([u + DOOR.w, DECK, zd0], [u - DOOR.w, DECK, zd0], [u - DOOR.w, floor, zd0], [u + DOOR.w, floor, zd0]);
    B.paint(C.wall); B.block(u - DOOR.w, floor + 2.25, zd1 - 0.9, u + DOOR.w, top, zd1 + 0.1); B.paint(C.dark); B.quad([u + DOOR.w, floor, zd1 - 0.02], [u - DOOR.w, floor, zd1 - 0.02], [u - DOOR.w, floor + 2.3, zd1 - 0.02], [u + DOOR.w, floor + 2.3, zd1 - 0.02]);
  }
  // commentary booth under the red sloping sign, between two raking walls
  const zb0 = zOf(1) + 0.3, zb1 = zOf(5), wb = 3.85, yb = 6.75, yt = 8.65;
  const sheet = (z) => yb + 0.1 + (z - zb0 + 0.5) / (zb1 - zb0 + 0.5) * (yt - yb);                  // underside of the red sheet
  B.paint(C.slab, 0, 0.85); B.quad([-5.6, DECK, zb0 + 0.02], [5.6, DECK, zb0 + 0.02], [5.6, DECK, FRONT + Q.walk], [-5.6, DECK, FRONT + Q.walk]);
  B.paint(C.wall, 0, 0.8); B.quad([wb, DECK, zb0], [-wb, DECK, zb0], [-wb, sheet(zb0), zb0], [wb, sheet(zb0), zb0]); B.quad([-wb, DECK, zb1], [wb, DECK, zb1], [wb, sheet(zb1), zb1], [-wb, sheet(zb1), zb1]); for (const s of [-1, 1]) { slab(s * 5.5, 0.22, [[zb0 - 1.1, DECK + 1.1, DECK], [zb0 - 0.4, DECK + 1.3, DECK], [zb1, standRow(zb1) + 1.0, DECK]]); B.quad(...(s > 0 ? [[wb, DECK, zb1], [wb, DECK, zb0], [wb, sheet(zb0), zb0], [wb, sheet(zb1), zb1]] : [[-wb, DECK, zb0], [-wb, DECK, zb1], [-wb, sheet(zb1), zb1], [-wb, sheet(zb0), zb0]])); }
  for (let i = 0; i < 8; i++) for (const s of [-1, 1]) { B.paint(C.slab); const z = zb0 + i * (zb1 - zb0) / 8, y = DECK + (i + 1) * (standRow(zb1) - DECK) / 8; B.block(Math.min(s * wb, s * 5.4), DECK, z, Math.max(s * wb, s * 5.4), y, z + (zb1 - zb0) / 8 + 0.01); }
  // the one window, high under the roof: a curtain on the left, bars across the right part (graduation photograph of 2023)
  { const [a, b, c, d] = [-1.6, 1.3, 5.45, 6.25], z = zb0 - 0.02; B.paint(C.glass, 0, 0.2); B.block(a, c, z, b, d, zb0); B.paint('#8794b0', 0, 0.9); B.block(b - 0.42, c, z - 0.01, b, d, zb0); B.paint(C.frame, 0, 0.4);
    for (const [u0, u1, v0, v1] of [[a - 0.05, b + 0.05, d, d + 0.05], [a - 0.05, b + 0.05, c - 0.05, c], [a - 0.05, a, c, d], [b, b + 0.05, c, d], [-0.62, -0.57, c, d], [0.42, 0.47, c, d]]) B.block(u0, v0, zb0 - 0.05, u1, v1, zb0);
    for (let i = 1; i < 5; i++) B.block(a, c + i * 0.16 - 0.015, zb0 - 0.045, -0.6, c + i * 0.16 + 0.015, zb0 - 0.02); }
  B.paint(C.lip, 0, 0.75); B.block(-wb - 0.14, yb - 0.1, zb0 - 0.52, wb + 0.14, yb + 0.1, zb0 + 0.02);   // concrete lip that carries the lower edge of the sheet
  B.paint('#7d2026', 0, 0.8); B.quad([-wb - 0.02, sheet(zb1), zb1], [-wb - 0.02, sheet(zb0), zb0], [wb + 0.02, sheet(zb0), zb0], [wb + 0.02, sheet(zb1), zb1]); for (const s of [-1, 1]) { const u = s * wb, w = u + s * 0.02, q = [[u, sheet(zb0 - 0.5), zb0 - 0.5], [u, sheet(zb1), zb1], [w, sheet(zb1) + 0.04, zb1], [w, sheet(zb0 - 0.5) + 0.04, zb0 - 0.5]]; B.quad(...(s > 0 ? q.reverse() : q)); }

  // Ground floor: a colonnade between deep cross walls in front of a recessed wall, glazed entrances in its third bays;
  // towards the ends the wall comes forward. Windows and door there are read off the north end in a photograph of 2023;
  // the south end is taken to match.
  const bay = Q.roofHalfLength * 2 / Q.bays, wallZ = FRONT + 2.3, open = Q.colonnade, H = U + 0.3, head = DECK - 0.7, plinth = 0.05, lobby = 6.1;
  const box = (u0, u1, v0, v1, z0, z1) => B.block(Math.min(u0, u1), v0, z0, Math.max(u0, u1), v1, z1);
  B.paint(C.slab, 0, 0.85); B.quad([-H, DECK, FRONT + Q.walk + 0.02], [H, DECK, FRONT + Q.walk + 0.02], [H, DECK, FRONT], [-H, DECK, FRONT]);
  B.paint(C.wall, 0, 0.8); B.block(-open, DECK - 0.85, FRONT, open, DECK + 0.18, FRONT + 0.25); B.quad([-open, head, FRONT + 0.2], [open, head, FRONT + 0.2], [open, head, wallZ], [-open, head, wallZ]);
  for (const s of [-1, 1]) {
    let from = open; B.paint(C.wall, 0, 0.8);
    for (const [c, hw, v0, v1] of Q.openings) {
      const a = c - hw, b = c + hw, z = FRONT + 0.6; B.paint(C.wall, 0, 0.8); box(s * from, s * a, 0, DECK + 0.18, FRONT, z); box(s * a, s * b, v1, DECK + 0.18, FRONT, z); if (v0 > 0.1) box(s * a, s * b, 0, v0, FRONT, z); from = b;
      if (v0 < 0.1) { B.paint(C.slab); box(s * a, s * b, 0, plinth, FRONT, z); B.paint(C.dark, 0, 0.6); box(s * a, s * b, v0, v1, z - 0.04, z); continue; }
      const mid = lerp(v0, v1, 0.55); B.paint(C.block, 0, 0.35); box(s * a, s * b, v0, mid, z - 0.06, z); B.paint(C.dark); box(s * a, s * b, mid, v1, z - 0.04, z); B.paint(C.louvre);
      for (let i = 1; i < 9; i++) box(s * lerp(a, b, i / 9) - 0.012, s * lerp(a, b, i / 9) + 0.012, v0, mid, z - 0.075, z - 0.05); for (let i = 1; i < 5; i++) box(s * a, s * b, lerp(v0, mid, i / 5) - 0.012, lerp(v0, mid, i / 5) + 0.012, z - 0.075, z - 0.05);
      B.paint(C.block); for (let i = 0; i < 5; i++) box(s * a, s * b, lerp(mid, v1, (i + 0.25) / 5), lerp(mid, v1, (i + 0.6) / 5), z - 0.14, z - 0.03);
    }
    B.paint(C.wall, 0, 0.8); box(s * from, s * H, 0, DECK + 0.18, FRONT, FRONT + 0.6); box(s * Q.railEnd, s * H, DECK + 0.18, DECK + 1.35, FRONT, FRONT + 0.25);   // past the handrail the wall goes on as a parapet
    box(s * open, s * (open + 0.3), 0, head, FRONT + 0.3, wallZ + 0.1);
  }
  B.paint(C.wall, 0, 0.8); for (let i = -4; i <= 5; i++) box((i - 0.5) * bay - 0.375, (i - 0.5) * bay + 0.375, 0, head, FRONT + 0.03, wallZ + 0.05);
  B.paint(C.slab, 0, 0.7); B.quad([-open, plinth, wallZ], [open, plinth, wallZ], [open, plinth, FRONT], [-open, plinth, FRONT]); B.quad([open, 0, FRONT], [-open, 0, FRONT], [-open, plinth, FRONT], [open, plinth, FRONT]);
  const panes = new Builder(200); panes.paint('#ffffff');
  for (let i = -4; i <= 4; i++) {
    const a = i === -4 ? -open : i * bay - bay / 2 + 0.375, b = i === 4 ? open : i * bay + bay / 2 - 0.375;
    if (Math.abs(i) !== 3) { B.paint(C.maroon, 0, 0.8); B.block(a, 0, wallZ, b, 1.0, wallZ + 0.1); B.paint(C.block, 0, 0.35); B.block(a, 1.0, wallZ, b, 2.05, wallZ + 0.1); B.paint(C.louvre); for (let j = 0; j < 14; j++) B.block(lerp(a, b, j / 14), 1.0, wallZ - 0.03, lerp(a, b, j / 14) + 0.04, 2.05, wallZ); for (const y of [1.0, 1.35, 1.7, 2.02]) B.block(a, y, wallZ - 0.03, b, y + 0.04, wallZ); B.paint(C.dark); B.block(a, 2.05, wallZ + 0.02, b, head, wallZ + 0.1); B.paint(C.louvre); for (let j = 0; j < 5; j++) B.block(a, 2.15 + j * 0.17, wallZ - 0.05, b, 2.2 + j * 0.17, wallZ + 0.02); continue; }
    // entrance: panes in slim frames, a beam over the doors, and a plain room behind (what is in it is not known)
    const z1 = FRONT + lobby; B.paint(C.room, 0, 0.9); B.quad([a, plinth, z1], [b, plinth, z1], [b, plinth, wallZ], [a, plinth, wallZ]); B.quad([b, plinth, z1], [a, plinth, z1], [a, head, z1], [b, head, z1]); B.quad([a, head, wallZ], [b, head, wallZ], [b, head, z1], [a, head, z1]);
    B.quad([a, plinth, z1], [a, plinth, wallZ], [a, head, wallZ], [a, head, z1]); B.quad([b, plinth, wallZ], [b, plinth, z1], [b, head, z1], [b, head, wallZ]);
    B.paint(C.frame, 0, 0.4); for (let j = 0; j <= 5; j++) box(lerp(a, b, j / 5) - 0.04, lerp(a, b, j / 5) + 0.04, plinth, head, wallZ - 0.06, wallZ + 0.04); box(a, b, 2.2, 2.32, wallZ - 0.07, wallZ + 0.05); box(a, b, plinth, plinth + 0.1, wallZ - 0.05, wallZ + 0.03); box(a, b, head - 0.08, head, wallZ - 0.05, wallZ + 0.03);
    panes.quad([b, plinth, wallZ], [a, plinth, wallZ], [a, head, wallZ], [b, head, wallZ]);
  }
  const glass = new THREE.MeshStandardMaterial({ color: '#b9cdd0', roughness: 0.08, metalness: 0.35, transparent: true, opacity: 0.32, depthWrite: false }); glass.userData.seasonPatched = true;
  add('glass', panes.geometry(), glass, { shadow: false, layer: 1 }).visible = false;                     // drawn close by only, see update()
  // low annex behind the raked part, up to the measured outline
  const rear = (u) => FRONT + Q.bodyDepth * Math.max(0, 1 - (u / Q.bodyHalfLength) ** 2); B.paint(C.wall, 0, 0.8);
  for (let i = 0; i < N; i++) { const a = curve[i], b = curve[i + 1], ra = Math.max(a[2] + 2.2, rear(a[0])), rb = Math.max(b[2] + 2.2, rear(b[0])); B.quad([a[0], 0, ra], [b[0], 0, rb], [b[0], 3.4, rb], [a[0], 3.4, ra]); B.quad([a[0], 3.4, ra], [b[0], 3.4, rb], [b[0], 3.4, b[2] + 2.2], [a[0], 3.4, a[2] + 2.2]); }
  // No photograph shows the back; it gets the plain treatment of the ends: piers on the roof grid and louvred windows.
  for (let i = 0; i < Q.bays; i++) for (const mid of [0, 0.5]) {
    const u = -Q.roofHalfLength + (i + mid) * bay, zr = Math.max(standTop(u) + 2.2, rear(u)), zt = standTop(u) + 2.2, top = standRow(standTop(u)) + 1.2, tilt = (z) => { const e = 0.5; return Math.atan2(z(u + e) - z(u - e), 2 * e); };
    const facing = (cz, slope, hw, d, ya, yb2) => { const c = Math.cos(slope), s = Math.sin(slope); B.box([u, (ya + yb2) / 2, cz], [c * hw, 0, s * hw], [0, (yb2 - ya) / 2, 0], [-s * d, 0, c * d]); };
    const s0 = tilt((q) => Math.max(standTop(q) + 2.2, rear(q))), s1 = tilt((q) => standTop(q) + 2.2);
    if (!mid) { B.paint(C.wall, 0, 0.8); facing(zr, s0, 0.3, 0.16, 0, 3.4); if (top > 4.4) facing(zt, s1, 0.3, 0.16, 3.4, top); }
    else { B.paint(C.louvre, 0, 0.6); facing(zr, s0, 1.7, 0.05, 1.2, 2.6); B.paint(C.slab); facing(zr, s0, 1.85, 0.12, 1.05, 1.2); if (top > 8) { B.paint(C.glass, 0, 0.3); facing(zt, s1, 2.4, 0.05, 5.2, 6.8); B.paint(C.slab); facing(zt, s1, 2.55, 0.12, 5.05, 5.2); } }
  }
  // columns stand on the rear walk and carry the rafters
  const cols = []; for (let i = 0; i <= Q.bays; i++) { const u = -Q.roofHalfLength + i * bay, z = standTop(u) + 1.05, t = clamp((Q.rear(u) - z) / (Q.rear(u) - Q.front(u)), 0.05, 0.9); cols.push({ u, z, t }); }
  for (const { u, z, t } of cols) { const top = standRoof(u, t, 0)[1] - 2.0; B.paint(C.post, 0, 0.75); B.bar([u, 0, z], [u, top, z], 0.42, low ? 8 : 14, 0.42, true); B.paint(C.black); B.block(u - 0.62, top - 1.35, z - 0.75, u - 0.22, top - 0.45, z - 0.4); }
  add('body', B.geometry(), solid);

  // ---- railings ----
  B.paint(C.rail, 0, 0.4); const ry = DECK + 0.18, seg = low ? 4 : 6;
  // along the front edge a stout pipe on posts, with a thinner one half way down
  B.paint(C.pipe, 0, 0.5); for (const [y, r] of [[0.45, 0.026], [0.92, 0.06]]) B.bar([-Q.railEnd, ry + y, FRONT + 0.12], [Q.railEnd, ry + y, FRONT + 0.12], r, r > 0.05 ? seg + 2 : seg, r, true); for (let u = -Math.floor(Q.railEnd / 2) * 2; u <= Q.railEnd; u += 2) B.bar([u, ry, FRONT + 0.12], [u, ry + 0.9, FRONT + 0.12], 0.032, seg); B.paint(C.rail, 0, 0.4);
  for (const s of [-1, 1]) { const z = zOf(6) - 0.03, y = y0(6) + 0.55, a = s * 5.7, b = s * (doorU(1, 1, zOf(4)) - DOOR.w); B.bar([a, y + 0.42, z], [b, y + 0.42, z], 0.03, seg); for (let j = 0; j <= 4; j++) B.bar([lerp(a, b, j / 4), y, z], [lerp(a, b, j / 4), y + 0.42, z], 0.022, 4); }
  add('rails', B.geometry(), solid, { layer: 1, shadow: !low });

  // ---- roof: membrane, rafters, arched purlins ----
  const ns = low ? 6 : 10, nt = low ? 8 : 12, pos = [], uv = [], ix = [];
  for (let b = 0; b < Q.bays; b++) { const f = pos.length / 3; for (let j = 0; j <= nt; j++) for (let i = 0; i <= ns; i++) { pos.push(...standRoof(-Q.roofHalfLength + (b + i / ns) * bay, j / nt, i / ns)); uv.push(i / ns, j / nt); } for (let j = 0; j < nt; j++) for (let i = 0; i < ns; i++) { const a = f + j * (ns + 1) + i, c = a + ns + 1; ix.push(a, a + 1, c, a + 1, c + 1, c); } }
  const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); mg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); mg.setIndex(ix); mg.computeVertexNormals();
  const cloth = mkCanvas(256, 512), cg = cloth.getContext('2d'); cg.fillStyle = '#fff'; cg.fillRect(0, 0, 256, 512); { const g = cg.createLinearGradient(0, 0, 256, 0); g.addColorStop(0, 'rgba(70,72,70,.42)'); g.addColorStop(0.09, 'rgba(90,92,90,.08)'); g.addColorStop(0.91, 'rgba(90,92,90,.08)'); g.addColorStop(1, 'rgba(70,72,70,.42)'); cg.fillStyle = g; cg.fillRect(0, 0, 256, 512); }
  cg.fillStyle = 'rgba(60,62,66,.5)'; for (const x of [85, 170]) cg.fillRect(x, 0, 1.5, 512); for (const t of Q.purlins) cg.fillRect(0, (1 - t) * 510, 256, 2);
  const membrane = throughCloth(new THREE.MeshStandardMaterial({ map: canvasTex(cloth, true, false), color: '#f3f3f0', roughness: 0.6, side: THREE.DoubleSide, emissive: 0xffffff, emissiveIntensity: 0 }), 0.34, true);
  ctx.nightMats?.push({ m: membrane, k: 0.16 }, { m: solid, k: 0.3 }, { m: field, k: 0.9 }); add('membrane', mg, membrane);
  const seg2 = low ? 4 : 6, main = (a, b, r) => B.bar(a, b, r, seg2), web = new Builder(16000), thin = (a, b, r) => web.bar(a, b, r, 4);
  const depth = (t, tc) => 0.4 + 1.35 * (t < tc ? Math.sqrt(clamp(t / tc, 0, 1)) : Math.pow(clamp((1 - t) / (1 - tc), 0, 1), 0.8));
  for (const { u, z, t: tc } of cols) {
    const n = low ? 10 : 16, at = (t, dx, dy) => { const p = standRoof(u, clamp(t, 0, 1), 0); return [p[0] + dx, p[1] + dy, p[2]]; };
    for (let j = 0; j < n; j++) {
      const a = j / n, b = (j + 1) / n, da = depth(a, tc), db = depth(b, tc), w = 0.38;
      for (const s of [-1, 1]) { main(at(a, s * w, 0.02), at(b, s * w, 0.02), 0.085); thin(at(a, s * w, 0.02), at((a + b) / 2, 0, -(da + db) / 2), 0.04); thin(at((a + b) / 2, 0, -(da + db) / 2), at(b, s * w, 0.02), 0.04); }
      main(at(a, 0, -da), at(b, 0, -db), 0.11);
    }
    // the front ends poke out past the cloth; struts fan out from the head of the column; slim ties hold the tail down
    const f = at(1, 0, -0.1), g = at(0.93, 0, -0.35); main(g, [f[0], f[1] + 0.45, f[2] - 0.75], 0.17);
    const head = [u, standRoof(u, tc, 0)[1] - 2.0, z]; for (const dt of [-0.16, 0.16]) { const t = clamp(tc + dt, 0.02, 1); main(head, at(t, 0, -depth(t, tc)), 0.1); } for (const s of [-1, 1]) main(head, at(tc, s * 0.38, 0), 0.09);
    const tail = at(0.05, 0, -0.5), zt = standTop(u) + 2.1; main(tail, [u, standRow(standTop(u)) + 1.3, zt], 0.06);
  }
  for (let b = 0; b < Q.bays; b++) for (const t of Q.purlins) {
    const front = t === 1, n = low ? 8 : front ? 14 : 12, d = front ? 0.55 : 0.42, p = (s, dy) => { const q = standRoof(-Q.roofHalfLength + (b + s) * bay, t, s); return [q[0], q[1] + dy, q[2] - (front ? 0.12 : 0)]; };
    for (let i = 0; i < n; i++) { const a = i / n, c = (i + 1) / n, m = (a + c) / 2, up = front ? 0.3 : -0.06; main(p(a, up), p(c, up), front ? 0.075 : 0.05); main(p(a, up - d), p(c, up - d), front ? 0.075 : 0.05); if (!low || front) { thin(p(a, up), p(m, up - d), 0.028); thin(p(m, up - d), p(c, up), 0.028); } }
  }
  add('truss', B.geometry(), steel); add('web', web.geometry(), steel, { shadow: false, layer: 1 });

  // ---- lettering ----
  const text = (w, h, px, draw, bg) => { const c = mkCanvas(Math.round(w * px), Math.round(h * px)), g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); draw(g, c.width, c.height); const map = canvasTex(c, true, false), m = new THREE.MeshStandardMaterial({ map, roughness: 0.75, emissive: 0xfff1d8, emissiveMap: map, emissiveIntensity: 0 }); ctx.nightMats?.push({ m, k: 0.4 }); return m; };
  const spread = (g, s, W, y, pad) => { const ch = [...s], step = (W - pad * 2) / ch.length; ch.forEach((q, i) => g.fillText(q, pad + (i + 0.5) * step, y)); };
  const sign = text(7.7, 2.75, 96, (g, W, h) => { g.fillStyle = '#f4efe6'; g.font = `700 ${h * 0.47}px "KaiTi", "Kaiti TC", "STKaiti", "Kaiti SC", "Noto Serif SC", serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.strokeStyle = '#f4efe6'; g.lineWidth = h * 0.016; g.lineJoin = 'round'; const f = g.fillText.bind(g); spread({ fillText: (q, x, y) => { f(q, x, y); g.strokeText(q, x, y); } }, '精業濟群', W, h * 0.54, W * 0.08); }, '#c0232b');   // brush lettering on the photographs; Kaiti is the nearest hand most devices have in the old forms
  { const l = Math.hypot(zb1 - zb0 + 0.5, yt - yb), geo = new THREE.PlaneGeometry(7.7, l); geo.rotateX(-Math.PI / 2 + Math.atan2(yt - yb, zb1 - zb0 + 0.5)); geo.rotateY(Math.PI); geo.translate(0, (yb + yt) / 2 + 0.12, (zb0 - 0.5 + zb1) / 2); add('sign', geo, sign, { layer: 1, shadow: false }); }
  const slogan = text(42, 0.78, low ? 48 : 96, (g, W, h) => { g.fillStyle = '#f6d94a'; g.font = `700 ${h * 0.68}px "Noto Sans SC", "Microsoft YaHei", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; spread(g, '广泛开展全民健身活动　加快推进体育强国建设　落实全民健身国家战略　不断提高人民健康水平', W, h * 0.53, h); }, '#c9222a');
  { const geo = new THREE.PlaneGeometry(42, 0.78); geo.rotateY(Math.PI); geo.translate(0, DECK - 0.42, FRONT - 0.03); add('slogan', geo, slogan, { layer: 1, shadow: false }); }

  // ---- seats ----
  const near = seatGeometry(false), far = seatGeometry(true), plastic = throughCloth(new THREE.MeshStandardMaterial({ roughness: 0.62, side: THREE.DoubleSide, emissive: 0xfff1d8, emissiveIntensity: 0 }), 0.13, false), cells = new Map(), M = new THREE.Matrix4(), col = new THREE.Color();
  for (const [a, b, z, y, k] of steps) {
    const pitch = 0.5, n = Math.floor((b - a - 0.1) / pitch), pad = (b - a - n * pitch) / 2, sec = kind((a + b) / 2, z + 0.4);
    for (let i = 0; i < n; i++) { const u = a + pad + (i + 0.5) * pitch, key = Math.floor((u + 80) / 20); if (!cells.has(key)) cells.set(key, []); cells.get(key).push([u, y, z + 0.52, sec, ((i * 7 + k * 13) % 11) / 11]); }
  }
  ctx.nightMats?.push({ m: plastic, k: 0.4 });
  sign.userData.seasonPatched = solid.userData.seasonPatched = plastic.userData.seasonPatched = steel.userData.seasonPatched = true;   // no snow under a roof
  const seats = []; let count = 0;
  for (const list of cells.values()) {
    const pair = [near, far].map((g, f) => { const m = new THREE.InstancedMesh(g, plastic, list.length); m.name = f ? 'stadium-seats-far' : 'stadium-seats'; list.forEach(([u, y, z, s, r], i) => { m.setMatrixAt(i, M.makeTranslation(u, y, z)); m.setColorAt(i, col.set(SEAT[s]).multiplyScalar(0.9 + r * 0.2)); }); m.receiveShadow = true; m.castShadow = !low && !f; m.layers.set(1); m.computeBoundingSphere(); m.visible = !!f; group.add(m); return m; });
    seats.push(pair); count += list.length;
  }

  // ---- goals, corner flags, floodlights ----
  const G = new Builder(6000); G.paint('#f6f7f6', 0, 0.35);
  for (const s of [-1, 1]) {
    const x = s * 52.5; for (const v of [-3.66, 3.66]) { G.bar([x, 0, v], [x, 2.5, v], 0.06, 8); G.bar([x, 2.44, v], [x + s * 0.9, 2.44, v], 0.03, 5); G.bar([x + s * 0.9, 2.44, v], [x + s * 2, 0.05, v], 0.03, 5); G.bar([x, 0.05, v], [x + s * 2, 0.05, v], 0.03, 5); }
    G.bar([x, 2.44, -3.66], [x, 2.44, 3.66], 0.06, 8); G.bar([x + s * 2, 0.05, -3.66], [x + s * 2, 0.05, 3.66], 0.03, 5);
    for (const v of [-34, 34]) { G.paint('#e9c22f'); G.bar([x, 0, v], [x, 1.5, v], 0.025, 5); G.paint('#d8342b'); G.quad([x, 1.12, v], [x + 0.42, 1.2, v], [x + 0.42, 1.42, v], [x, 1.5, v], true); G.paint('#f6f7f6', 0, 0.35); }
  }
  const lamps = new Builder(3000); lamps.paint('#ffffff');
  for (const x of Q.masts) {
    const v = -60; G.paint('#c3c8cb', 0, 0.45); G.bar([x, 0, v], [x, 25, v], 0.34, 10, 0.16); G.block(x - 0.5, 0, v - 0.5, x + 0.5, 0.35, v + 0.5);
    for (const y of [23.4, 24.6]) { G.bar([x - 2.1, y, v + 0.3], [x + 2.1, y, v + 0.3], 0.06, 5); for (let i = 0; i < 4; i++) { const u = x - 1.8 + i * 1.2; G.paint('#54595d'); G.box([u, y, v + 0.6], [0.36, 0, 0], [0, 0.3, 0.17], [0, -0.1, 0.18]); lamps.box([u, y - 0.09, v + 0.77], [0.31, 0, 0], [0, 0.25, 0.14], [0, -0.012, 0.022]); G.paint('#c3c8cb', 0, 0.45); } }
    G.bar([x - 1.9, 23.2, v + 0.3], [x, 21, v], 0.05, 5); G.bar([x + 1.9, 23.2, v + 0.3], [x, 21, v], 0.05, 5);
  }
  add('goals', G.geometry(), solid, { layer: 1 });
  const lampMat = new THREE.MeshStandardMaterial({ color: '#dfe5e8', roughness: 0.25, emissive: 0xfff4dd, emissiveIntensity: 0 }); ctx.nightMats?.push({ m: lampMat, k: 2.6 }); add('lamps', lamps.geometry(), lampMat, { layer: 1, shadow: false });
  {
    const c = mkCanvas(128, 128), g = c.getContext('2d'); g.clearRect(0, 0, 128, 128); g.strokeStyle = 'rgba(250,250,250,.95)'; g.lineWidth = 3; for (let i = 0; i <= 128; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 128); g.moveTo(0, i); g.lineTo(128, i); g.stroke(); }
    const net = new THREE.MeshStandardMaterial({ map: canvasTex(c), transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.9 }), p = [], t = [], idx = [];
    const face = (a, b, d, e, w, h) => { const i = p.length / 3; p.push(...a, ...b, ...d, ...e); t.push(0, 0, w * 2, 0, w * 2, h * 2, 0, h * 2); idx.push(i, i + 1, i + 2, i, i + 2, i + 3); };
    for (const s of [-1, 1]) { const x = s * 52.5, q = (dx, y, v) => [x + s * dx, y, v]; face(q(2, 0.05, -3.66), q(2, 0.05, 3.66), q(0.9, 2.44, 3.66), q(0.9, 2.44, -3.66), 7.3, 2.6); face(q(0.9, 2.44, -3.66), q(0.9, 2.44, 3.66), q(0, 2.44, 3.66), q(0, 2.44, -3.66), 7.3, 0.9); for (const v of [-3.66, 3.66]) face(q(0, 0.05, v), q(2, 0.05, v), q(0.9, 2.44, v), q(0, 2.44, v), 1.6, 2.4); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2)); geo.setIndex(idx); geo.computeVertexNormals(); add('nets', geo, net, { layer: 1, shadow: false });
  }

  const at = new THREE.Vector3(), reach = low ? 22 : 60;
  // Seats close by are drawn whole; from afar only pan and back. The fine lattice goes when it would only shimmer.
  function update(camera) {
    for (const [a, b] of seats) { at.copy(a.boundingSphere.center).applyMatrix4(group.matrixWorld); const n = at.distanceTo(camera.position) < a.boundingSphere.radius + reach; a.visible = n; b.visible = !n; }
    at.setFromMatrixPosition(group.matrixWorld); const d = at.distanceTo(camera.position); meshes.web.visible = d < (low ? 160 : 330); meshes.rails.visible = meshes.nets.visible = d < (low ? 220 : 480); meshes.glass.visible = d < (low ? 110 : 160);
  }
  const posts = [...cols.map(({ u, z }) => [...world(u, z), 0.45, 0, 16]), ...Q.masts.map((x) => [...world(x, -60), 0.36, 0, 25]), ...[-1, 1].flatMap((s) => [-3.66, 3.66].map((v) => [...world(s * 52.5, v), 0.08, 0, 2.5]))];
  return { group, meshes, update, seats: count, colliders: { posts } };
}
