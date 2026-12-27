// Draws the roller coaster described by rollerCoaster.js and runs its train. Geometry lives in its own group, apart from
// the merged campus buffers, so it can be switched off. Everything is derived from the finished track, never from the
// layout's own numbers, so the route can change without touching this file.
import * as THREE from 'three';
import { buildCoaster, sampleCoaster, nextSpeed, TRAIN, STATION } from './rollerCoaster.js';

// Ground the station takes up; trees, grass and lamps stay out of it. Heading of the track here is +z (south).
export const STATION_FOOTPRINT = Object.freeze([[STATION.x - 9, STATION.z0 - 4], [STATION.x + 9, STATION.z0 - 4], [STATION.x + 9, STATION.z1 + 4], [STATION.x - 9, STATION.z1 + 4]]);

export const RAIL_GAUGE = 0.62, SPINE_DROP = 0.95;     // half the gauge; spine centre below the rails
const RAIL_R = 0.075, SPINE_R = 0.25, WATER_Y = 0.32, LAKE_BED = -3.4;
const COL = { red: '#d92f27', rail: '#f1ece0', post: '#eceeec', concrete: '#b9b6ae', paver: '#cfcbc1', cream: '#f8f1df', dark: '#26292d', steel: '#8d949a', yellow: '#e9b92f', glass: '#1f3440', led: '#ffe2b0', skin: '#dcb594', hair: '#1d1714', pants: '#2b3442' };
const DEG = Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// One vertex format for everything solid: colour, a night glow with roughness in its fourth byte, and a mark: the place
// along the track for light strips, -2 / -3 for head and tail lamps, -4 for windows that are dark by day, -10 for riders'
// arms, -1 for everything else. A stretch of track with its
// ties, columns and lights is then a single draw call.
const HEX = new Map();
function rgb(hex) { let c = HEX.get(hex); if (!c) { const k = new THREE.Color(hex); c = [k.r * 255, k.g * 255, k.b * 255]; HEX.set(hex, c); } return c; }
export class Builder {
  constructor(n = 16000) { this.alloc(n); this.idx = new Uint32Array(n * 3); this.nv = this.ni = 0; this.paint('#ffffff'); }
  alloc(n) {
    const old = this.pos ? [this.pos, this.nor, this.col, this.glow, this.mark] : null;
    this.cap = n; this.pos = new Float32Array(n * 3); this.nor = new Float32Array(n * 3); this.col = new Uint8Array(n * 4); this.glow = new Uint8Array(n * 4); this.mark = new Float32Array(n);
    if (old) [this.pos, this.nor, this.col, this.glow, this.mark].forEach((a, i) => a.set(old[i]));
  }
  // colour, night glow as a share of `glowHex`, roughness
  paint(hex, glow = 0, rough = 0.45, glowHex = COL.led, mark = -1) { const c = rgb(hex), g = rgb(glowHex); this.c = [c[0], c[1], c[2], g[0] * glow, g[1] * glow, g[2] * glow, rough * 255]; this.m = mark; return this; }
  v(x, y, z, nx, ny, nz) {
    const i = this.nv++; if (i >= this.cap) this.alloc(this.cap * 2);
    const a = i * 3, b = i * 4, c = this.c; this.pos[a] = x; this.pos[a + 1] = y; this.pos[a + 2] = z; this.nor[a] = nx; this.nor[a + 1] = ny; this.nor[a + 2] = nz;
    this.col[b] = c[0]; this.col[b + 1] = c[1]; this.col[b + 2] = c[2]; this.col[b + 3] = 255; this.glow[b] = c[3]; this.glow[b + 1] = c[4]; this.glow[b + 2] = c[5]; this.glow[b + 3] = c[6]; this.mark[i] = this.m;
    return i;
  }
  tri(a, b, c) { if (this.ni + 3 > this.idx.length) { const o = this.idx; this.idx = new Uint32Array(o.length * 2); this.idx.set(o); } this.idx[this.ni++] = a; this.idx[this.ni++] = b; this.idx[this.ni++] = c; }
  // four corners counter-clockwise as seen from the front
  quad(a, b, c, d, twoSided = false) {
    // across the diagonals, so that two corners may coincide; a face without area is left out, as a zero normal shows black
    const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return; nx /= l; ny /= l; nz /= l;
    const i = this.v(...a, nx, ny, nz); this.v(...b, nx, ny, nz); this.v(...c, nx, ny, nz); this.v(...d, nx, ny, nz); this.tri(i, i + 1, i + 2); this.tri(i, i + 2, i + 3);
    if (twoSided) this.quad(d, c, b, a);
  }
  // round bar from a to b
  bar(a, b, r, seg = 6, r2 = r, caps = false) {
    let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    let ux, uy, uz; if (Math.abs(dy) < 0.9) { const k = Math.hypot(dx, dz); ux = -dz / k; uy = 0; uz = dx / k; } else { const k = Math.hypot(dy, dz); ux = 0; uy = dz / k; uz = -dy / k; }
    const vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux, first = this.nv, off = seg === 4 ? Math.PI / 4 : 0;
    for (let k = 0; k <= seg; k++) {
      const t = k / seg * Math.PI * 2 + off, c = Math.cos(t), s = Math.sin(t), nx = ux * c + vx * s, ny = uy * c + vy * s, nz = uz * c + vz * s;
      this.v(a[0] + nx * r, a[1] + ny * r, a[2] + nz * r, nx, ny, nz); this.v(b[0] + nx * r2, b[1] + ny * r2, b[2] + nz * r2, nx, ny, nz);
    }
    for (let k = 0; k < seg; k++) { const i = first + k * 2; this.tri(i, i + 2, i + 1); this.tri(i + 1, i + 2, i + 3); }
    if (caps) for (const [p, q, n] of [[a, r, -1], [b, r2, 1]]) {
      const m = this.v(p[0], p[1], p[2], dx * n, dy * n, dz * n);
      for (let k = 0; k <= seg; k++) { const t = k / seg * Math.PI * 2 + off, c = Math.cos(t), s = Math.sin(t); this.v(p[0] + (ux * c + vx * s) * q, p[1] + (uy * c + vy * s) * q, p[2] + (uz * c + vz * s) * q, dx * n, dy * n, dz * n); }
      for (let k = 0; k < seg; k++) if (n > 0) this.tri(m, m + 1 + k, m + 2 + k); else this.tri(m, m + 2 + k, m + 1 + k);
    }
  }
  // round bar through a row of points with the corners mitred, open at the ends; no two points in a row may lie straight above each other
  tube(P, r, seg = 6) {
    const first = this.nv, n = P.length, dir = (i) => { const a = P[i], b = P[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l]; };
    for (let i = 0; i < n; i++) {
      const d = dir(Math.max(0, i - 1)), e = dir(Math.min(n - 2, i)), t = [d[0] + e[0], d[1] + e[1], d[2] + e[2]], l = Math.hypot(...t), k = 2 / l, x = t[0] / l, y = t[1] / l, z = t[2] / l, h = Math.hypot(x, z), u = [-z / h, 0, x / h], v = [y * u[2], z * u[0] - x * u[2], -y * u[0]];
      for (let q = 0; q <= seg; q++) { const a = q / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), nx = u[0] * c + v[0] * s, ny = v[1] * s, nz = u[2] * c + v[2] * s; this.v(P[i][0] + nx * r * k, P[i][1] + ny * r * k, P[i][2] + nz * r * k, nx, ny, nz); }
    }
    for (let i = 0; i < n - 1; i++) for (let q = 0; q < seg; q++) { const a = first + i * (seg + 1) + q, b = a + seg + 1; this.tri(a, a + 1, b); this.tri(a + 1, b + 1, b); }
  }
  // box round centre c with half-axes x, y, z (right-handed)
  box(c, x, y, z) {
    const p = (i, j, k) => [c[0] + x[0] * i + y[0] * j + z[0] * k, c[1] + x[1] * i + y[1] * j + z[1] * k, c[2] + x[2] * i + y[2] * j + z[2] * k];
    this.quad(p(1, -1, 1), p(1, -1, -1), p(1, 1, -1), p(1, 1, 1)); this.quad(p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1));
    this.quad(p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1)); this.quad(p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1));
    this.quad(p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1)); this.quad(p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1));
  }
  block(x0, y0, z0, x1, y1, z1) { this.box([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], [(x1 - x0) / 2, 0, 0], [0, (y1 - y0) / 2, 0], [0, 0, (z1 - z0) / 2]); }
  ball(x, y, z, rx, ry = rx, rz = rx, w = 10, h = 7, v1 = Math.PI) {
    const first = this.nv;
    for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) {
      const a = i / w * Math.PI * 2, b = j / h * v1, nx = Math.cos(a) * Math.sin(b), ny = Math.cos(b), nz = Math.sin(a) * Math.sin(b), l = Math.hypot(nx / rx, ny / ry, nz / rz);
      this.v(x + nx * rx, y + ny * ry, z + nz * rz, nx / rx / l, ny / ry / l, nz / rz / l);
    }
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const a = first + j * (w + 1) + i, b = a + w + 1; if (j) this.tri(a, a + 1, b); if (j < h - 1 || v1 < 3) this.tri(a + 1, b + 1, b); }
  }
  // cut off the triangles written so far; join() puts such cuts back in any order
  cut() { const c = this.idx.slice(0, this.ni); this.ni = 0; return c; }
  join(...cuts) { for (const c of cuts) { while (this.ni + c.length > this.idx.length) { const o = this.idx; this.idx = new Uint32Array(o.length * 2); this.idx.set(o); } this.idx.set(c, this.ni); this.ni += c.length; } }
  // the vertices written so far as a geometry; the builder starts again empty
  geometry() {
    const g = new THREE.BufferGeometry(), n = this.nv, A = THREE.BufferAttribute;
    g.setAttribute('position', new A(this.pos.slice(0, n * 3), 3)); g.setAttribute('normal', new A(this.nor.slice(0, n * 3), 3));
    g.setAttribute('color', new A(this.col.slice(0, n * 4), 4, true)); g.setAttribute('aGlow', new A(this.glow.slice(0, n * 4), 4, true)); g.setAttribute('aMark', new A(this.mark.slice(0, n), 1));
    g.setIndex(new A(n < 65536 ? Uint16Array.from(this.idx.subarray(0, this.ni)) : this.idx.slice(0, this.ni), 1)); g.computeBoundingSphere();
    this.nv = this.ni = 0; return g;
  }
}

// Standard material reading that vertex format. By day the glow stands in for light bounced about under the canopy.
// `rider` adds what the seated figures need: shirt colour and arms.
function solidMaterial(U, rider = false) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.12, roughness: 0.5, emissive: 0xffffff, emissiveIntensity: 0 });
  m.userData.lacquer = !rider;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      #define ARM vec2(${SHOULDER[0].toFixed(3)}, ${SHOULDER[1].toFixed(3)})
      attribute vec4 aGlow; attribute float aMark; uniform float uTrain, uLoop; varying vec4 vGlow; varying float vDay, vContact;
      ${rider ? 'attribute vec4 iRider; attribute float aShirt;' : 'attribute vec2 iLamp;'}`)
      .replace('#include <color_vertex>', `#include <color_vertex>
      vContact = 0.;
      #ifdef USE_COLOR_ALPHA
        vContact = 1.-color.a;
        vColor.a = 1.;
      #endif
      vGlow = aGlow; vDay = aMark < -3.5 && aMark > -5.0 ? 0.0 : 1.1;
      ${rider ? 'if (aShirt > 0.5) vColor.rgb = iRider.rgb;' : `if (aMark < -2.5) vGlow.rgb *= iLamp.y; else if (aMark < -1.5) vGlow.rgb *= iLamp.x;
      else if (aMark >= 0.0) { float d = abs(mod(aMark - uTrain + 0.5 * uLoop, uLoop) - 0.5 * uLoop); vGlow.rgb *= 0.55 + 0.45 * exp(-d * d / 3200.0); }`}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      ${rider ? `float arm = aMark < -9.0 ? iRider.w * 2.05 : 0.0; float ac = cos(arm), as = sin(arm);
      if (arm != 0.0) objectNormal.xy = vec2(objectNormal.x * ac - objectNormal.y * as, objectNormal.x * as + objectNormal.y * ac);` : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      ${rider ? 'if (arm != 0.0) { vec2 q = transformed.xy - ARM; transformed.xy = ARM + vec2(q.x * ac - q.y * as, q.x * as + q.y * ac); }' : ''}`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vGlow; varying float vDay, vContact;')
      .replace('#include <roughnessmap_fragment>', `
        // The tread and guide wheels leave satin steel visible through the
        // enamel. Their contact bands follow the banked frame of the track.
        float aa = min(.18,fwidth(vContact)*.65);
        float wear = smoothstep(.79-aa,.94+aa,vContact)
                   * (1.-smoothstep(18.,74.,length(vViewPosition)));
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.50,.49,.47),wear);
        float roughnessFactor = mix(vGlow.a,.238,wear);`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = mix(metalness,.91,wear);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance = max(totalEmissiveRadiance, vec3(vDay)) * vGlow.rgb;');
  };
  m.customProgramCacheKey = () => 'coaster' + (rider ? 'R' : 'S');
  return m;
}

// Car frame: x forward, y up, z right, the rails at y = 0. Two rows of two.
const ROWS = [0.36, -0.76], SEAT_Z = 0.36, HIP = 0.68, HEAD = 1.47, SHOULDER = [-0.07, 1.2];
const EYE = [ROWS[0] + 0.03, 1.5, -SEAT_Z];

function carGeometry(low) {
  const B = new Builder(6000), CY = 0.62, RY = 0.47, RZ = 0.9, MID = 0.52, NOSE = 0.9, L = MID + NOSE, na = low ? 14 : 22;
  const f = (x) => { const d = Math.max(0, Math.abs(x) - MID) / NOSE; return Math.sqrt(Math.max(0, 1 - d * d)); };
  const open = (x) => { const d = Math.abs(x + 0.15) / 1.08; return d >= 1 ? 0 : 66 * DEG * Math.pow(1 - d * d * d * d, 0.6); };       // half-angle of the cockpit opening
  const shell = (xs, k, inside) => {
    const first = B.nv;
    for (const x of xs) for (let i = 0; i <= na; i++) {
      const w = open(x), a = w + (Math.PI * 2 - w * 2) * i / na, r = f(x) * k, y = RY * r * Math.cos(a), z = RZ * r * Math.sin(a), ex = Math.max(0, Math.abs(x) - MID) * Math.sign(x);
      let nx = ex / NOSE ** 2, ny = y / RY ** 2, nz = z / RZ ** 2; if (r < 1e-3) { nx = Math.sign(x); ny = nz = 0; } const l = (Math.hypot(nx, ny, nz) || 1) * (inside ? -1 : 1);
      B.v(x, CY + y, z, nx / l, ny / l, nz / l);
    }
    for (let j = 0; j < xs.length - 1; j++) for (let i = 0; i < na; i++) { const a = first + j * (na + 1) + i, b = a + na + 1; if (inside) { B.tri(a, b, a + 1); B.tri(b, b + 1, a + 1); } else { B.tri(a, a + 1, b); B.tri(b, a + 1, b + 1); } }
  };
  const nose = (low ? [0, 0.3, 0.55, 0.75, 0.88, 0.96, 1] : [0, 0.14, 0.28, 0.42, 0.55, 0.67, 0.77, 0.86, 0.925, 0.97, 0.992, 1]).map((t) => MID + NOSE * t);
  const frontX = [0, 0.26, ...nose], backX = [...nose.map((x) => -x).reverse(), -0.26, 0];
  B.paint(COL.red, 0.1, 0.2, COL.red); shell(frontX, 1, false); B.paint(COL.cream, 0.05, 0.24); shell(backX, 1, false);
  B.paint('#3a3d42', 0.05, 0.8); const inX = [-1.2, -1.05, -0.8, -0.4, 0, 0.4, 0.7, 0.88, 0.92]; shell(inX, 0.94, true);
  // rubber trim round the opening, and the seam between the halves of the capsule
  const edge = []; for (let i = 0; i <= (low ? 10 : 18); i++) { const x = -1.22 + 2.13 * i / (low ? 10 : 18), w = open(x); edge.push([x, CY + RY * f(x) * Math.cos(w) + 0.005, RZ * f(x) * Math.sin(w)]); }
  B.paint(COL.dark, 0, 0.6); for (const s of [1, -1]) B.tube(edge.map(([x, y, z]) => [x, y, z * s]), 0.028, 5);
  B.paint('#c9ccd0', 0, 0.3); { const w = open(0), n = low ? 10 : 18; let p = null; for (let i = 0; i <= n; i++) { const a = w + (Math.PI * 2 - w * 2) * i / n, q = [CY + RY * 1.012 * Math.cos(a), RZ * 1.012 * Math.sin(a)]; if (p) B.quad([0.035, p[0], p[1]], [-0.035, p[0], p[1]], [-0.035, q[0], q[1]], [0.035, q[0], q[1]], true); p = q; } }
  // light line along both flanks
  B.paint(COL.cream, 0.55, 0.4); for (const s of [1, -1]) { const a = 108 * DEG, y = CY + RY * Math.cos(a), z = RZ * Math.sin(a) + 0.012; const q = [[-0.5, y - 0.018, z * s], [0.5, y - 0.018, z * s], [0.5, y + 0.018, z * s], [-0.5, y + 0.018, z * s]]; if (s > 0) B.quad(...q); else B.quad(q[1], q[0], q[3], q[2]); }
  // seats, headrests and lap bars
  for (const x of ROWS) for (const z of [-SEAT_Z, SEAT_Z]) {
    B.paint('#30343a', 0.02, 0.75); B.block(x - 0.24, 0.3, z - 0.25, x + 0.26, 0.6, z + 0.25); B.block(x + 0.26, 0.305, z - 0.16, x + 0.56, 0.326, z + 0.16);   // the seat and the tread the feet stand on
    B.box([x - 0.29, 0.95, z], [0.065, -0.012, 0], [-0.07, 0.38, 0], [0, 0, 0.25]);
    B.paint('#c33a31', 0.06, 0.6, COL.red); B.box([x - 0.33, 1.41, z], [0.05, 0, 0], [0, 0.11, 0], [0, 0, 0.13]);
    if (!low) for (const s of [-1, 1]) B.box([x - 0.21, 0.98, z + s * 0.22], [0.07, 0, 0], [-0.05, 0.3, 0], [0, 0, 0.035]);
    B.paint('#33373c', 0, 0.4); B.bar([x + 0.52, 0.42, z], [x + 0.34, 0.97, z], 0.026, 6); B.bar([x + 0.34, 0.97, z], [x + 0.2, 0.93, z], 0.026, 6);
    B.paint(COL.yellow, 0, 0.5); B.bar([x + 0.33, 0.975, z - 0.21], [x + 0.33, 0.975, z + 0.21], 0.026, 6, 0.026, true);
    B.paint('#33373c', 0, 0.8); B.box([x + 0.16, 0.9, z], [0.075, -0.02, 0], [0.01, 0.04, 0], [0, 0, 0.17]);
  }
  // running gear: a bogie at each end with road, side and upstop wheels gripping each rail
  for (const x of [-0.88, 0.88]) {
    B.paint(COL.dark, 0, 0.6); B.block(x - 0.09, 0.17, -0.8, x + 0.09, 0.31, 0.8);
    for (const s of [-1, 1]) {
      const g = RAIL_GAUGE * s, out = g + s * (RAIL_R + 0.2);
      B.paint('#3b3f45', 0, 0.45); B.bar([x - 0.17, RAIL_R + 0.13, out - s * 0.06], [x, -RAIL_R - 0.09, out - s * 0.06], 0.045, 5, 0.045, true); B.bar([x + 0.17, RAIL_R + 0.13, out - s * 0.06], [x, -RAIL_R - 0.09, out - s * 0.06], 0.045, 5, 0.045, true); B.bar([x - 0.24, RAIL_R + 0.13, out - s * 0.06], [x + 0.24, RAIL_R + 0.13, out - s * 0.06], 0.05, 5, 0.05, true);
      const wheel = (cx, cy, cz, ax, r, w) => { const h = [cx - ax[0] * w, cy - ax[1] * w, cz - ax[2] * w], k = [cx + ax[0] * w, cy + ax[1] * w, cz + ax[2] * w]; B.paint('#3a2f2a', 0, 0.7); B.bar(h, k, r, low ? 8 : 12, r, true); if (!low) { B.paint('#d8d8d4', 0, 0.4); B.bar([h[0] - ax[0] * 0.01, h[1] - ax[1] * 0.01, h[2] - ax[2] * 0.01], [k[0] + ax[0] * 0.01, k[1] + ax[1] * 0.01, k[2] + ax[2] * 0.01], r * 0.5, 8, r * 0.5, true); } };
      for (const d of [-0.17, 0.17]) wheel(x + d, RAIL_R + 0.13, g, [0, 0, 1], 0.13, 0.05);
      if (!low) wheel(x, 0, g + s * (RAIL_R + 0.1), [0, 1, 0], 0.1, 0.04);
      wheel(x, -RAIL_R - 0.09, g, [0, 0, 1], 0.09, 0.05);
    }
  }
  B.paint(COL.dark, 0, 0.6); B.bar([-L - 0.3, 0.42, 0], [-L + 0.15, 0.42, 0], 0.05, 6);
  // lamps: only the first car's head lamps and the last car's tail lamps are lit
  for (const s of [-1, 1]) {
    // set square to the hull where it curves away, so that the whole lens stands clear of it
    const lz = 0.4, lx = MID + NOSE * Math.sqrt(1 - (lz / RZ) ** 2), nx = (lx - MID) / NOSE ** 2, nz = lz / RZ ** 2, l = Math.hypot(nx, nz), p = (e, d) => [e * (lx + nx / l * d), CY, s * (lz + nz / l * d)];
    B.paint(COL.steel, 0, 0.3); B.bar(p(1, -0.06), p(1, 0.035), 0.105, 12, 0.105, true); B.bar(p(-1, -0.06), p(-1, 0.03), 0.09, 12, 0.09, true);
    B.paint('#fffdf4', 1, 0.15, '#fff1d6', -2); B.bar(p(1, 0.02), p(1, 0.05), 0.085, 12, 0.085, true);
    B.paint('#8e1613', 1, 0.2, '#ff2a1c', -3); B.bar(p(-1, 0.02), p(-1, 0.045), 0.075, 10, 0.075, true);
  }
  return B.geometry();
}

// A seated rider in car coordinates with the seat at x = 0, z = 0; the eye sits inside the head, whose back faces vanish.
function riderGeometry(low, shirtHex = null) {
  const B = new Builder(1500), shirt = [], s0 = () => B.nv, wear = (from) => { for (let i = from; i < B.nv; i++) shirt[i] = 1; }, seg = low ? 5 : 7;
  let a = s0(); B.paint(shirtHex || '#ffffff', 0.03, 0.88); B.bar([-0.02, HIP - 0.04, 0], [-0.06, HIP + 0.26, 0], 0.15, 10, 0.165); B.bar([-0.06, HIP + 0.26, 0], [-0.07, 1.2, 0], 0.165, 10, 0.15); B.ball(-0.07, 1.2, 0, 0.15, 0.09, 0.2, 10, 4, Math.PI / 2);
  for (const s of [-1, 1]) B.ball(SHOULDER[0], SHOULDER[1], s * 0.185, 0.062, 0.062, 0.062, 7, 5);
  wear(a);
  B.paint(COL.pants, 0.03, 0.85); for (const s of [-1, 1]) { B.bar([-0.02, HIP, s * 0.09], [0.4, HIP + 0.05, s * 0.1], 0.085, seg, 0.065); B.ball(0.4, HIP + 0.05, s * 0.1, 0.066, 0.066, 0.066, 6, 4); B.bar([0.4, HIP + 0.05, s * 0.1], [0.38, 0.385, s * 0.1], 0.062, seg, 0.045); }
  B.paint('#e8e8e4', 0.02, 0.7); for (const s of [-1, 1]) B.block(0.31, 0.325, s * 0.1 - 0.045, 0.56, 0.4, s * 0.1 + 0.045);
  B.paint(COL.skin, 0.04, 0.7); B.bar([-0.06, 1.24, 0], [-0.04, 1.4, 0], 0.052, 7); B.ball(-0.015, HEAD, 0, 0.1, 0.12, 0.09, low ? 8 : 12, low ? 6 : 9);
  B.paint(COL.hair, 0, 0.9); B.ball(-0.03, HEAD + 0.03, 0, 0.108, 0.112, 0.1, low ? 8 : 12, 5, Math.PI * 0.52); B.ball(-0.055, HEAD + 0.01, 0, 0.085, 0.1, 0.093, 8, 5);
  // arms rest on the lap bar; the shader swings everything marked -10 round the shoulder
  for (const s of [-1, 1]) {
    const e = [0.14, 0.98, s * 0.21], h = [0.35, 1.0, s * 0.17];
    a = s0(); B.paint(shirtHex || '#ffffff', 0.03, 0.88, COL.led, -10); B.bar([SHOULDER[0], SHOULDER[1], s * 0.2], [SHOULDER[0] + (e[0] - SHOULDER[0]) * 0.75, SHOULDER[1] + (e[1] - SHOULDER[1]) * 0.75, e[2]], 0.058, seg, 0.05, true); wear(a);
    B.paint(COL.skin, 0.04, 0.7, COL.led, -10); B.bar([SHOULDER[0] + (e[0] - SHOULDER[0]) * 0.7, SHOULDER[1] + (e[1] - SHOULDER[1]) * 0.7, e[2]], e, 0.042, seg, 0.04); B.ball(e[0], e[1], e[2], 0.041, 0.041, 0.041, 7, 5); B.bar(e, h, 0.04, seg, 0.032); B.ball(h[0] + 0.02, h[1], h[2], 0.05, 0.036, 0.042, 6, 5);
  }
  const n = B.nv, g = B.geometry(), S = new Uint8Array(n); if (!shirtHex) for (let i = 0; i < n; i++) S[i] = shirt[i] || 0; g.setAttribute('aShirt', new THREE.BufferAttribute(S, 1)); return g;
}

// ctx: { low, nightMats, siteFree(x, z) -> may a column stand here, groundAt(x, z), isWet(x, z)?, inWater(x, z)?, solid(x, y, z)? -> inside a building }
export function createCoaster(ctx) {
  const C = buildCoaster(), group = new THREE.Group(), low = Boolean(ctx.low), n = C.n, ds = C.ds; group.name = 'coaster';
  const inWater = ctx.inWater || (() => false), isWet = ctx.isWet || inWater;
  const U = { uTrain: { value: 0 }, uLoop: { value: C.length } };
  const mats = { solid: solidMaterial(U), rider: solidMaterial(U, true) };
  ctx.nightMats?.push({ m: mats.solid, k: 2.2 }, { m: mats.rider, k: 2.2 });
  const add = (geo, mat, o = {}) => { const m = new THREE.Mesh(geo, mat); m.castShadow = o.shadow ?? true; m.receiveShadow = true; if (o.layer) m.layers.set(o.layer); m.matrixAutoUpdate = false; group.add(m); return m; };
  const wrap = (i) => ((i % n) + n) % n;

  // ---- frames: right vector per sample, and the rows worth drawing (closer together where the track bends) ----
  const T = C.tan, V = C.up, R = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const k = i * 3; R[k] = T[k + 1] * V[k + 2] - T[k + 2] * V[k + 1]; R[k + 1] = T[k + 2] * V[k] - T[k] * V[k + 2]; R[k + 2] = T[k] * V[k + 1] - T[k + 1] * V[k]; }
  const at = (i, side, up, along = 0) => { const k = wrap(i) * 3; return [C.pos[k] + R[k] * side + V[k] * up + T[k] * along, C.pos[k + 1] + R[k + 1] * side + V[k + 1] * up + T[k + 1] * along, C.pos[k + 2] + R[k + 2] * side + V[k + 2] * up + T[k + 2] * along]; };
  const vec = (A, i, s = 1) => { const k = wrap(i) * 3; return [A[k] * s, A[k + 1] * s, A[k + 2] * s]; };
  const apart = (A, i, j) => { const a = wrap(i) * 3, b = wrap(j) * 3; return A[a] * A[b] + A[a + 1] * A[b + 1] + A[a + 2] * A[b + 2]; };
  const bend = Math.cos((low ? 5 : 2.6) * DEG), twist = Math.cos((low ? 8 : 5) * DEG), stride = Math.round((low ? 8 : 5) / ds);
  const rowsOf = (i0, i1) => { const out = [i0]; let a = i0; for (let i = i0 + 1; i < i1; i++) if (i + 1 - a > stride || apart(T, a, i + 1) < bend || apart(V, a, i + 1) < twist) { out.push(i); a = i; } out.push(i1); return out; };
  const B = new Builder(24000);
  // a tube along the track, `side` and `down` off the rail plane
  // the coarse copy, every other row and side of it, goes to `far`
  const tube = (rows, side, down, r, seg, far) => {
    const first = B.nv;
    for (const i of rows) {
      const k = wrap(i) * 3, c = at(i, side, -down);
      for (let j = 0; j <= seg; j++) {
        const a = j / seg * Math.PI * 2, x = Math.cos(a), y = Math.sin(a);
        const nx = R[k] * x + V[k] * y, ny = R[k + 1] * x + V[k + 1] * y, nz = R[k + 2] * x + V[k + 2] * y;
        const index = B.v(c[0] + nx * r, c[1] + ny * r, c[2] + nz * r, nx, ny, nz);
        // This vertex format is opaque. Store the contact profile in the
        // spare alpha byte so the train-distance attribute stays untouched.
        if (side !== 0) B.col[4*index + 3] = Math.round(255 * (1-Math.max(y, .91*Math.abs(x))));
      }
    }
    for (let q = 0; q < rows.length - 1; q++) for (let j = 0; j < seg; j++) { const a = first + q * (seg + 1) + j, b = a + seg + 1; B.tri(a, b, a + 1); B.tri(b, b + 1, a + 1); }
    const last = rows.length - 1; for (let q = 0; q < last; q += 2) { const e = Math.min(last, q + 2); for (let j = 0; j < seg; j += 2) { const a = first + q * (seg + 1) + j, b = first + e * (seg + 1) + j; far.push(a, b, a + 2, b, b + 2, a + 2); } }
  };
  // a flat ribbon between two (side, up) points of the cross-section; its front is to the left of a -> b seen along the track
  const ribbon = (rows, a, b, mark = false) => {
    const first = B.nv, dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), nx = -dy / l, ny = dx / l;
    for (const i of rows) { const k = wrap(i) * 3, p = at(i, a[0], a[1]), q = at(i, b[0], b[1]), N = [R[k] * nx + V[k] * ny, R[k + 1] * nx + V[k + 1] * ny, R[k + 2] * nx + V[k + 2] * ny]; if (mark) B.m = wrap(i) * ds; B.v(...p, ...N); B.v(...q, ...N); }
    for (let q = 0; q < rows.length - 1; q++) { const i = first + q * 2; B.tri(i, i + 1, i + 2); B.tri(i + 1, i + 3, i + 2); }
  };
  const boxOn = (i, side, up, hl, hs, hu, along = 0) => B.box(at(i, side, up, along), vec(T, i, hl), vec(V, i, hu), vec(R, i, hs));

  // ---- where columns may go ----
  // Every member is checked against the space the train sweeps, along the whole track.
  const CELL = 4, near = new Map(), cellKey = (x, z) => (Math.floor(x / CELL) + 4096) * 8192 + Math.floor(z / CELL) + 4096;
  for (let i = 0; i < n; i += 2) { const x = C.pos[i * 3], z = C.pos[i * 3 + 2]; for (let a = Math.floor((x - 3.4) / CELL); a <= Math.floor((x + 3.4) / CELL); a++) for (let b = Math.floor((z - 3.4) / CELL); b <= Math.floor((z + 3.4) / CELL); b++) { const k = (a + 4096) * 8192 + b + 4096, l = near.get(k); if (l) l.push(i); else near.set(k, [i]); } }
  const fouls = (a, b, r, i) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), m = Math.max(1, Math.ceil(l / 0.6));
    for (let s = 0; s <= m; s++) {
      const f = s / m, x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f, z = a[2] + (b[2] - a[2]) * f;
      for (const j of near.get(cellKey(x, z)) || []) {
        const k = j * 3, dx = x - C.pos[k], dy = y - C.pos[k + 1], dz = z - C.pos[k + 2]; if (dx * dx + dy * dy + dz * dz > 16) continue;
        if (Math.abs(dx * T[k] + dy * T[k + 1] + dz * T[k + 2]) > 0.7) continue;
        const side = Math.abs(dx * R[k] + dy * R[k + 1] + dz * R[k + 2]), up = dx * V[k] + dy * V[k + 1] + dz * V[k + 2], own = Math.min(Math.abs(j - i), n - Math.abs(j - i)) * ds < 9;
        if (own ? side < 1.1 + r && up > -0.38 - r && up < 2.6 + r : side < (up > 0.3 - r ? 2.05 : 1.6) + r && up > -1.4 - r && up < 3 + r) return true;
      }
    }
    return false;
  };
  const F = STATION_FOOTPRINT, inStation = (x, z) => x > F[0][0] - 1 && x < F[1][0] + 1 && z > F[0][1] && z < F[2][1] + 1;
  const siteMemo = new Map(), site = (x, z) => { const k = Math.round(x * 2) * 65536 + Math.round(z * 2); let v = siteMemo.get(k); if (v === undefined) siteMemo.set(k, v = !inStation(x, z) && Boolean(ctx.siteFree(x, z))); return v; };
  const towers = [], columns = [];
  // members: [a, b, radius, end radius]; feet: [x, z, radius]
  const tryTower = (i, members, feet, extra) => {
    for (const [a, b, r] of members) if (fouls(a, b, r, i)) return false;
    for (const f of feet) if (!site(f[0], f[1])) return false;
    if (ctx.solid && members.some(([a, b]) => [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9].some((k) => a[1] + (b[1] - a[1]) * k > 1 && ctx.solid(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k)))) return false;
    towers.push({ i, members, feet, ...extra }); return true;
  };
  const lateral = (i) => { const k = wrap(i) * 3; let x = -T[k + 2], z = T[k], l = Math.hypot(x, z); if (l < 0.2) { x = R[k]; z = R[k + 2]; l = Math.hypot(x, z) || 1; } return [x / l, z / l]; };
  const place = (i, tier) => {
    const top = at(i, 0, -SPINE_DROP), h = top[1], [lx, lz] = lateral(i), fx = lz, fz = -lx, r = 0.17 + h * 0.0055;
    const foot = (a, b = 0) => [top[0] + lx * a + fx * b, -0.6, top[2] + lz * a + fz * b];
    const legs = (a, b, s = 0, q = 0) => {
      const A = foot(a, s), D = foot(b, q), rr = r * 0.92, m = [[A, top, rr, rr * 0.8], [D, top, rr, rr * 0.8]], up = (p, k) => [p[0] + (top[0] - p[0]) * k, p[1] + (top[1] - p[1]) * k, p[2] + (top[2] - p[2]) * k];
      for (const k of h > 34 ? [0.24, 0.48, 0.7] : h > 20 ? [0.34, 0.66] : [0.55]) m.push([up(A, k), up(D, k), 0.1 + h * 0.0012]);
      return tryTower(i, m, [[A[0], A[2], rr], [D[0], D[2], rr]], { top, tall: true });
    };
    if (tier === 0) {
      if (h < 14.5) return tryTower(i, [[foot(0), top, r]], [[top[0], top[2], r]], { top });
      for (const k of [0.17, 0.13, 0.22]) if (legs(h * k, -h * k)) return true;
      return false;
    }
    if (tier === 1) {
      for (const o of [1.7, -1.7, 2.6, -2.6, 3.8, -3.8]) { const f = foot(o), y = h - 0.35 - Math.abs(o) * 0.22; if (y > 0.8 && h < 24 && tryTower(i, [[f, [f[0], y, f[2]], r * 1.1], [[f[0], y - 0.15, f[2]], top, r * 0.8, 0.17]], [[f[0], f[2], r * 1.1]], { top, arm: true })) return true; }
      if (h > 7) for (const [a, b] of [[0.2, 0.34], [0.34, 0.2], [0.12, 0.42], [0.42, 0.12], [0.34, 0.34], [0.05, 0.36], [0.36, 0.05]]) if (legs(h * a, -h * b)) return true;
      return false;
    }
    if (tier === 3) {   // nothing free below the track or on both sides of it: an A-frame that leans in from one side
      if (h > 6) for (const a of [5, 6.5, 8, 10]) for (const s of [1, -1]) for (const w of [3, 4.2, 2.2]) if (a < h * 0.7 && legs(a * s, a * s, w, -w)) return true;
      return false;
    }
    for (const [a, b] of [[3, 3], [3, 5], [5, 3], [5, 5], [3, 7.5], [7.5, 3], [7, 7], [4, 9.5], [9.5, 4], [9, 9]]) {
      if (h < 2.4) break; const A = foot(a), D = foot(-b), y = h - SPINE_R - 0.22;
      if (tryTower(i, [[A, [A[0], y + 0.25, A[2]], r * 1.1], [D, [D[0], y + 0.25, D[2]], r * 1.1], [[A[0], y, A[2]], [D[0], y, D[2]], 0.26]], [[A[0], A[2], r * 1.1], [D[0], D[2], r * 1.1]], { top, portal: true })) return true;
    }
    if (h > 9) for (const s of [4, -4, 7, -7]) for (const [a, b] of [[0.17, 0.17], [0.3, 0.12], [0.12, 0.3]]) if (legs(h * a, -h * b, s, s)) return true;
    return false;
  };
  // Upside-down stretches: a straddling frame over the crown and an A-frame leaning in from outside on each flank.
  const upright = (i) => V[wrap(i) * 3 + 1], loops = [];
  for (let i = 0; i < n; i++) if (upright(i) < 0.3 && upright(i - 1) >= 0.3) { let j = i; while (upright(j) < 0.3 && j < i + n) j++; let c = i; for (let k = i; k < j; k++) if (C.pos[wrap(k) * 3 + 1] > C.pos[wrap(c) * 3 + 1]) c = k; if (upright(c) < -0.7) loops.push([i, j, c]); }
  for (const [a, b, c] of loops) {
    const crown = at(c, 0, -SPINE_DROP - 0.55), h = crown[1], [lx, lz] = lateral(c), r = 0.34;
    const stand = (k, m, q) => {
      const A = [crown[0] + lx * h * k + lz * q, -0.6, crown[2] + lz * h * k - lx * q], D = [crown[0] - lx * h * m + lz * q, -0.6, crown[2] - lz * h * m - lx * q];
      const P = [crown[0] + lx * 2, crown[1], crown[2] + lz * 2], Q = [crown[0] - lx * 2, crown[1], crown[2] - lz * 2];
      return tryTower(c, [[A, P, r, 0.24], [D, Q, r, 0.24], [P, Q, 0.24]], [[A[0], A[2], r], [D[0], D[2], r]], { top: crown, crown: true });
    };
    frame: for (const q of [0, 4, -4, 8, -8]) for (const [k, m] of [[0.22, 0.22], [0.28, 0.28], [0.2, 0.34], [0.34, 0.2], [0.34, 0.34], [0.16, 0.42], [0.42, 0.16], [0.44, 0.44]]) if (stand(k, m, q)) break frame;
    for (const [from, to, step] of [[c, a, -1], [c, b, 1]]) {
      let q = c; while (q !== to && upright(q) < -0.45) q += step;
      const S = at(q, 0, -SPINE_DROP), k = wrap(q) * 3, l = Math.hypot(V[k], V[k + 2]) || 1, ox = -V[k] / l, oz = -V[k + 2] / l; let ok = false;
      for (const d of [5, 7, 9, 11, 3.5, 13]) { for (const w of [3.2, 4.4, 5.6, 2.6]) {
        const p = (s) => [S[0] + ox * d - oz * w * s, -0.6, S[2] + oz * d + ox * w * s], A = p(1), D = p(-1), m = (P, t) => [P[0] + (S[0] - P[0]) * t, P[1] + (S[1] - P[1]) * t, P[2] + (S[2] - P[2]) * t];
        if ((ok = tryTower(q, [[A, S, 0.28, 0.2], [D, S, 0.28, 0.2], [m(A, 0.3), m(D, 0.3), 0.13], [m(A, 0.62), m(D, 0.62), 0.12]], [[A[0], A[2], 0.28], [D[0], D[2], 0.28]], { top: S }))) break;
      } if (ok) break; }
    }
  }
  const inLoop = (i) => loops.some(([a, b]) => i >= a - 6 && i < b + 6), gaps = [], GAP = [9, 17].map((m) => Math.round(m / ds)), WANT = Math.round(12.5 / ds);
  const fits = (i) => { const k = i * 3; return V[k + 1] > 0.32 && C.pos[k + 1] - SPINE_DROP > 0.55 && !inLoop(i) && !(C.section[i].id === 'station'); };
  const order = []; for (let d = 0; d <= GAP[1] - GAP[0]; d++) for (const g of d ? [WANT + d, WANT - d] : [WANT]) if (g >= GAP[0] && g <= GAP[1]) order.push(g);
  for (let last = -WANT; last < n - GAP[0];) {
    let hit = -1;
    for (const tier of [0, 1, 2, 3]) { for (const g of order) { const i = last + g; if (i >= 0 && i < n && fits(i) && place(i, tier)) { hit = i; break; } } if (hit >= 0) break; }
    for (let i = last + GAP[1] + 1; hit < 0 && i < n; i++) if (fits(i) && (place(i, 0) || place(i, 1) || place(i, 2) || place(i, 3))) hit = i;
    if (hit < 0) break;
    if ((hit - last) * ds > 20 && last > 0 && !inLoop(wrap((last + hit) >> 1))) gaps.push({ a: last, b: hit,  from: Math.round(last * ds), to: Math.round(hit * ds), len: Math.round((hit - last) * ds), y: Math.round(C.pos[wrap((last + hit) >> 1) * 3 + 1]), sec: C.section[hit].id });
    last = hit;
  }

  // ---- track, columns and fittings, one mesh per stretch so what is off screen is skipped ----
  const CHUNK = Math.round((low ? 260 : 190) / ds), chunks = Math.ceil(n / CHUNK), tie = Math.round((low ? 3 : 1.5) / ds), railSeg = low ? 4 : 6, drive = (i) => C.section[wrap(i)].drive;
  const lift = []; for (let i = 0; i < n; i++) if (drive(i) === 'lift') lift.push(i);
  const liftA = lift.length ? lift[0] : 0, liftB = lift.length ? lift[lift.length - 1] : -1;
  const pier = (x, z, r, later) => {
    const wet = inWater(x, z), wide = r + 0.42;
    B.paint(COL.concrete, 0, 0.9); if (wet) { B.bar([x, LAKE_BED - 0.3, z], [x, 0.95, z], wide + 0.1, 14, wide + 0.02, true); B.paint('#8b8f8a', 0, 0.95); B.bar([x, 0.1, z], [x, 0.5, z], wide + 0.13, 14, wide + 0.11, true); }
    else B.bar([x, -0.5, z], [x, 0.32, z], wide + 0.08, 12, wide, true);
    const y = wet ? 0.95 : 0.32; B.paint(COL.steel, 0, 0.5); B.bar([x, y, z], [x, y + 0.07, z], r + 0.24, 12, r + 0.24, true);
    if (!low) later.push(() => { B.paint(COL.steel, 0, 0.5); for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; B.bar([x + Math.cos(a) * (r + 0.15), y, z + Math.sin(a) * (r + 0.15)], [x + Math.cos(a) * (r + 0.15), y + 0.15, z + Math.sin(a) * (r + 0.15)], 0.035, 4, 0.035, true); } });
    columns.push([x, z, wide + 0.05, wet ? LAKE_BED : 0, y], [x, z, r + 0.05, wet ? LAKE_BED : 0, 6]);
  };
  // spans too long for the spine alone (over roofs, roads and bridges) carry a shallow truss beneath it
  const truss = (a, b, i0, i1) => {
    const m = Math.max(3, Math.round((b - a) * ds / 4.5)), depth = (k) => SPINE_DROP + SPINE_R + 1.15 * Math.min(1, 1.6 * Math.sin(Math.PI * k / m)); let p = null;
    B.paint(COL.red, 0.03, 0.4, '#ff5a3c');
    for (let k = 0; k <= m; k++) {
      const i = Math.round(a + (b - a) * k / m), q = at(i, 0, k % m ? -depth(k) : -SPINE_DROP);
      if (p && wrap(i) >= i0 && wrap(i) < i1) { B.bar(p, q, 0.12, 7); const j = Math.round(a + (b - a) * (k - 0.5) / m); B.bar(p, at(j, 0, -SPINE_DROP), 0.07, 5); B.bar(q, at(j, 0, -SPINE_DROP), 0.07, 5); }
      p = q;
    }
  };
  const drawTower = ({ i, members, feet, top, crown, portal }, later) => {
    const seg = low ? 7 : 10;
    for (const f of feet) pier(...f, later);
    B.paint(COL.post, 0.015, 0.42);
    members.forEach(([a, b, r, r2 = r], k) => {
      B.bar(a, b, r, r < 0.16 ? 6 : seg, r2, portal || crown);
      const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      if (!low && k < feet.length && l > 14) later.push(() => { B.paint(COL.post, 0.015, 0.42); for (let s = 10; s < l - 3; s += 10) { const p = (d) => [0, 1, 2].map((q) => a[q] + (b[q] - a[q]) * (s + d) / l), rr = r + (r2 - r) * s / l; B.bar(p(-0.09), p(0.09), rr + 0.07, seg, rr + 0.07, true); } });
    });
    // the saddle that clamps the spine
    B.paint(COL.post, 0.02, 0.4);
    if (crown) B.bar(top, at(i, 0, -SPINE_DROP), 0.2, 8);
    boxOn(i, 0, -SPINE_DROP, crown || portal ? 0.34 : 0.28, SPINE_R + 0.06, SPINE_R + 0.05);
    if (portal) B.bar([top[0], top[1] - SPINE_R - 0.3, top[2]], top, 0.2, 8);
  };
  // From far off a mesh draws only the first `far` indices, close up everything from `near` on.
  const FAR = low ? 170 : 330, lod = (m, near, far) => {
    const g = m.geometry, c = g.boundingSphere, end = g.index.count, pick = (cam) => { const e = cam.matrixWorld.elements, d = Math.hypot(e[12] - c.center.x, e[13] - c.center.y, e[14] - c.center.z) - c.radius; if (d > FAR) g.setDrawRange(0, far); else g.setDrawRange(near, end - near); };
    m.onBeforeRender = (_r, _s, cam) => pick(cam); m.onBeforeShadow = (_r, _o, cam) => pick(cam);
  };
  // fins stand between the rails where the train is still being pushed or slowed
  const fins = new Map(); { let run = 0, prev = -999; for (let i = 0; i < n; i += Math.round((low ? 2 : 1) / ds)) { const q = C.section[i], kind = q.drive === 'launch' && C.speed[i] < q.target * 0.985 ? 'launch' : q.drive === 'brake' && C.speed[i] > 7.4 ? 'brake' : null; if (!kind) continue; if ((i - prev) * ds > 60) run = 0; prev = i; if (++run <= 130) fins.set(i, kind); } }
  const fin = (i, kind) => {
    if (kind === 'launch') {
      B.paint('#2f6fa8', 0.05, 0.5, '#7fc4ff'); for (const o of [-0.15, 0.15]) boxOn(i, o, 0, 0.42, 0.035, 0.1);
      B.paint('#dff1ff', 0.9, 0.4, '#8fd0ff'); boxOn(i, 0, -0.06, 0.05, 0.05, 0.015);
    } else { B.paint('#b98a52', 0, 0.35); for (const o of [-0.2, 0.2]) boxOn(i, o, 0, 0.44, 0.012, 0.11); }
    B.paint('#454a50', 0, 0.6); boxOn(i, 0, -0.1, 0.4, 0.22, 0.025);
  };
  for (let c = 0; c < chunks; c++) {
    const i0 = c * CHUNK, i1 = Math.min(n, i0 + CHUNK), rows = rowsOf(i0, i1), far = [], later = [];
    B.paint(COL.rail, 0.02, 0.3); tube(rows, RAIL_GAUGE, 0, RAIL_R, railSeg, far); tube(rows, -RAIL_GAUGE, 0, RAIL_R, railSeg, far);
    B.paint(COL.red, 0.04, 0.275, '#ff5a3c'); tube(rows, 0, SPINE_DROP, SPINE_R, low ? 6 : 10, far);
    const fine = B.cut();
    // light strips on both shoulders of the spine
    B.paint('#fff3dc', 0.62, 0.4, '#ffdca6'); const sx = SPINE_R * 0.93, sy = -SPINE_DROP + SPINE_R * 0.52;
    ribbon(rows, [sx - 0.02, sy + 0.05], [sx + 0.03, sy - 0.05], true); ribbon(rows, [-sx - 0.03, sy - 0.05], [-sx + 0.02, sy + 0.05], true);
    for (const t of towers) if (wrap(t.i) >= i0 && wrap(t.i) < i1) drawTower(t, later);
    for (const g of gaps) if (g.b >= i0 && g.a < i1) truss(g.a, g.b, i0, i1);
    const both = B.cut();
    B.paint(COL.red, 0.03, 0.4, '#ff5a3c');
    for (let i = Math.ceil(i0 / tie) * tie; i < i1; i += tie) {
      for (const s of [1, -1]) B.bar(at(i, RAIL_GAUGE * s, -0.02), at(i, 0.1 * s, -SPINE_DROP + 0.12), 0.05, low ? 3 : 5);
      if (!low) B.bar(at(i, -RAIL_GAUGE, -0.05), at(i, RAIL_GAUGE, -0.05), 0.045, 4);
    }
    for (const f of later) f(); for (let i = i0; i < i1; i++) if (fins.has(i)) fin(i, fins.get(i));
    const detail = B.cut(); B.join(far, both, fine, detail);
    lod(add(B.geometry(), mats.solid), far.length, far.length + both.length);
  }

  // ---- lift hill fittings, left out of the lake's reflection ----
  if (liftB > liftA) {
    const rows = rowsOf(liftA, liftB), walk = rowsOf(Math.min(liftB, liftA + Math.round(4 / ds)), liftB), W0 = 1.34, W1 = 2.18, WY = -0.34, up = (p, h) => [p[0], p[1] + h, p[2]], later = [];
    B.paint('#4a4f55', 0, 0.6); ribbon(rows, [-0.13, -0.13], [0.13, -0.13]); ribbon(rows, [0.13, -0.13], [0.13, -0.24]); ribbon(rows, [-0.13, -0.24], [-0.13, -0.13]); ribbon(rows, [0.13, -0.24], [-0.13, -0.24]);
    if (!low) later.push(() => {
      // chain links, then the ratchet the anti-rollback pawls drop into
      B.paint('#1d1f22', 0, 0.35); for (let i = liftA; i < liftB; i++) for (const o of [0, ds / 2]) boxOn(i, 0, -0.1, 0.085, o ? 0.03 : 0.055, 0.03, o);
      B.paint(COL.steel, 0, 0.4); ribbon(rows, [-0.36, -0.12], [-0.28, -0.12]);
      for (let i = liftA; i < liftB; i++) { const a = at(i, -0.36, -0.12), b = at(i, -0.28, -0.12), p = at(i, -0.36, -0.03, 0.3), q = at(i, -0.28, -0.03, 0.3), e = at(i, -0.36, -0.12, 0.33), g = at(i, -0.28, -0.12, 0.33); B.quad(a, b, q, p, true); B.quad(p, q, g, e, true); }
    });
    // catwalk with steps and a handrail
    B.paint('#7e858b', 0.02, 0.7); ribbon(walk, [W0, WY], [W1, WY]); ribbon(walk, [W1, WY - 0.05], [W0, WY - 0.05]);
    B.paint(COL.yellow, 0.02, 0.5); ribbon(walk, [W0, WY + 0.06], [W0, WY - 0.09]); ribbon(walk, [W0, WY - 0.09], [W0, WY + 0.06]); ribbon(walk, [W1, WY - 0.09], [W1, WY + 0.06]); ribbon(walk, [W1, WY + 0.06], [W1, WY - 0.09]);
    if (!low) later.push(() => { B.paint('#959ca2', 0.02, 0.7); for (let i = walk[0]; i < liftB; i++) if (T[i * 3 + 1] > 0.12) { const [x, y, z] = at(i, (W0 + W1) / 2, WY + 0.08), l = Math.hypot(T[i * 3], T[i * 3 + 2]) || 1, fx = T[i * 3] / l, fz = T[i * 3 + 2] / l; B.box([x, y, z], [fx * 0.14, 0, fz * 0.14], [0, 0.015, 0], [-fz * 0.34, 0, fx * 0.34]); } });
    const posts = []; for (let i = walk[0]; i <= liftB; i += Math.round(2 / ds)) posts.push(i);
    B.paint(COL.post, 0.02, 0.45); for (let k = 0; k < posts.length; k++) { const p = at(posts[k], W1, WY); B.bar(p, up(p, 1.08), 0.022, 4); if (k) { const q = at(posts[k - 1], W1, WY); for (const h of [0.56, 1.08]) B.bar(up(q, h), up(p, h), h > 1 ? 0.026 : 0.018, low ? 3 : 5); } if (k % 2 === 0) B.bar(at(posts[k], 0.2, -SPINE_DROP), at(posts[k], W1 - 0.05, WY - 0.08), 0.04, 4); }
    B.paint('#fff3dc', 0.8, 0.4); for (let k = 2; k < posts.length; k += 4) { const p = at(posts[k], W1, WY); B.ball(p[0], p[1] + 1.16, p[2], 0.06, 0.06, 0.06, 6, 5); }
    const far = B.ni; for (const f of later) f(); lod(add(B.geometry(), mats.solid, { layer: 1, shadow: !low }), 0, far);
  }
  // ---- station ----
  const walls = [], caps = [], dockS = trainDock(C), zDock = at(Math.round(dockS / ds), 0, 0)[2];
  const X0 = STATION.x, Z0 = STATION.z0 + 0.6, Z1 = STATION.z1 - 0.6, TOP = STATION.y + 0.3, EDGE = 1.26, HALF = 6.5, ZM = (Z0 + Z1) / 2, W = X0 - HALF, E = X0 + HALF;
  const signs = buildStation();
  function buildStation() {
    const rail = (pts, y0 = TOP, h = 1.05, solid = null) => {
      for (let i = 0; i < pts.length - 1; i++) {
        const [a, b] = [pts[i], pts[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(1, Math.round(l / 1.9)), p = (t, y) => [a[0] + (b[0] - a[0]) * t, (a[2] ?? y0) + ((b[2] ?? y0) - (a[2] ?? y0)) * t + y, a[1] + (b[1] - a[1]) * t];
        B.paint(COL.post, 0.02, 0.4); B.bar(p(0, h), p(1, h), 0.032, 6, 0.032, true); for (const k of [0.36, 0.68]) B.bar(p(0, h * k), p(1, h * k), 0.018, 4);
        for (let k = 0; k <= m; k++) B.bar(p(k / m, 0), p(k / m, h), 0.026, 5);
        const base = solid ?? y0; walls.push([a[0], a[1], b[0], b[1], base, Math.max(a[2] ?? y0, b[2] ?? y0) + h]);
      }
    };
    // floor in tiles that glow a little under the lamps after dark
    const lamps = [-3.4, 3.4], slab = (x0, x1, z0, z1, y, hex, tile = 1.7) => {
      const nx = Math.max(1, Math.round((x1 - x0) / tile)), nz = Math.max(1, Math.round((z1 - z0) / tile)), at = (x, z) => { const d = Math.min(...lamps.map((l) => Math.abs(x - X0 - l))), e = Math.max(0, Math.abs(z - ZM) - 13); B.paint(hex, 0.17 * Math.exp(-d * d / 14) * Math.exp(-e * e / 14), 0.85); return B.v(x, y, z, 0, 1, 0); };
      const first = B.nv; for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) at(x0 + (x1 - x0) * i / nx, z0 + (z1 - z0) * j / nz);
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = first + j * (nx + 1) + i, b = a + nx + 1; B.tri(a, b, a + 1); B.tri(b, b + 1, a + 1); }
    };
    const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], cap = (x0, z0, x1, z1, y) => caps.push({ p: rect(x0, z0, x1, z1), h: [], y });
    // apron, pit and the two platforms
    B.paint('#a9a69d', 0, 0.95); B.block(W - 2.9, -0.2, Z0 - 0.6, E + 0.7, 0.05, Z1 + 3.4); slab(W - 2.9, W, Z0 - 0.6, Z1 + 3.4, 0.055, '#a9a69d');
    B.paint('#6d6c68', 0, 0.95); B.block(X0 - EDGE, 0, Z0, X0 + EDGE, 0.07, Z1);
    for (const [x0, x1] of [[W, X0 - EDGE], [X0 + EDGE, E]]) {
      B.paint(COL.concrete, 0.05, 0.9); B.block(x0 + 0.12, 0, Z0 + 0.12, x1 - (x0 === W ? 0 : 0.12), TOP - 0.22, Z1 - 0.12);
      B.paint('#dedad0', 0.02, 0.8); B.block(x0, TOP - 0.22, Z0, x1, TOP - 0.004, Z1);
      slab(x0, x1, Z0, Z1, TOP, COL.paver); cap(x0, Z0, x1, Z1, TOP);
      const e = x0 === W ? X0 - EDGE : X0 + EDGE, s = x0 === W ? -1 : 1, a = Math.min(e, e + s * 0.12), b = Math.max(e, e + s * 0.12);
      B.paint(COL.yellow, 0.12, 0.7); B.block(Math.min(e + s * 0.42, e + s * 0.6), TOP, Z0, Math.max(e + s * 0.42, e + s * 0.6), TOP + 0.012, Z1); B.paint('#f3efe4', 0.3, 0.6); B.block(a, TOP, Z0, b, TOP + 0.014, Z1);
    }
    // light line under the west lip
    B.paint('#fff3dc', 0.75, 0.4); B.block(W - 0.012, TOP - 0.3, Z0, W + 0.02, TOP - 0.24, Z1);
    // steps up from the lawn
    const SZ = 2.6, risers = Math.ceil(TOP / 0.2), rise = TOP / risers, tread = 0.34, foot = W - tread * (risers - 1);
    for (let k = 1; k < risers; k++) {
      const x = foot + tread * (k - 1), y = rise * k; B.paint('#d8d4ca', 0.03, 0.85); B.block(x, 0, ZM - SZ, W, y, ZM + SZ); cap(x, ZM - SZ, x + tread, ZM + SZ, y);
      B.paint('#fff3dc', 0.6, 0.5); B.block(x - 0.008, y - 0.06, ZM - SZ + 0.1, x + 0.01, y - 0.03, ZM + SZ - 0.1);
    }
    for (const s of [-1, 1]) rail([[foot, ZM + SZ * s, rise], [W, ZM + SZ * s, TOP]], TOP, 0.95, 0);
    // ramp along the west face, its landing beside the steps
    const RW = 1.6, land = ZM + SZ, rTop = land + 2.2, rEnd = Z1 + 2.6, rw = W - RW, rn = Math.ceil(TOP / 0.1);
    B.paint('#cfcabf', 0.03, 0.9); B.quad([rw, TOP, rTop], [W, TOP, rTop], [W, TOP, land], [rw, TOP, land]); B.quad([rw, 0.02, rEnd], [W, 0.02, rEnd], [W, TOP, rTop], [rw, TOP, rTop]);
    B.paint(COL.concrete, 0.05, 0.9); B.quad([rw, 0, land], [rw, 0, rTop], [rw, TOP, rTop], [rw, TOP, land]); B.quad([rw, 0, rTop], [rw, 0, rEnd], [rw, 0.02, rEnd], [rw, TOP, rTop]); B.quad([W, 0, land], [rw, 0, land], [rw, TOP, land], [W, TOP, land]); B.quad([W, 0, rEnd], [W, 0, rTop], [W, TOP, rTop], [W, 0.02, rEnd]);
    cap(rw, land, W, rTop, TOP); for (let k = 0; k < rn; k++) { const a = rTop + (rEnd - rTop) * k / rn, b = rTop + (rEnd - rTop) * (k + 1) / rn; cap(rw, a, W, b, TOP * (1 - (k + 0.5) / rn)); }
    rail([[W, land], [rw, land], [rw, rTop], [rw, rEnd, 0.02]], TOP, 1.0, 0); rail([[W - 0.04, rTop], [W - 0.04, rEnd, 0.02]], TOP, 1.0, 0);
    // platform railings, open at the steps and the landing
    rail([[X0 - EDGE - 0.1, Z0], [W, Z0], [W, ZM - SZ]], TOP, 1.05, 0); rail([[W, rTop], [W, Z1], [X0 - EDGE - 0.1, Z1]], TOP, 1.05, 0);
    rail([[X0 + EDGE + 0.1, Z0], [E, Z0], [E, Z1], [X0 + EDGE + 0.1, Z1]], TOP, 1.05, 0);
    walls.push([X0 - EDGE - 0.32, Z0, X0 - EDGE - 0.32, Z1, 0, TOP + 1.2], [X0 + EDGE, Z0, X0 + EDGE, Z1, 0, TOP + 1.2]);
    // loading gates, one leaf per row, with lanes behind them
    const GX = X0 - EDGE - 0.32, rowsZ = []; for (let k = 0; k < TRAIN.cars; k++) for (const x of ROWS) rowsZ.push(zDock - k * TRAIN.pitch + x);
    rowsZ.sort((a, b) => a - b); const y1 = TOP + 1.02;
    for (const z of rowsZ) {
      B.paint(COL.red, 0.05, 0.35, '#ff5a3c'); B.bar([GX, y1, z - 0.4], [GX, y1, z + 0.4], 0.03, 6); B.bar([GX, TOP + 0.18, z - 0.4], [GX, TOP + 0.18, z + 0.4], 0.03, 6); for (const d of [-0.4, -0.2, 0, 0.2, 0.4]) B.bar([GX, TOP + 0.18, z + d], [GX, y1, z + d], Math.abs(d) > 0.3 ? 0.03 : 0.014, 5);
      for (const d of [-0.5, 0.5]) { B.paint(COL.post, 0.03, 0.4); B.bar([GX, TOP, z + d], [GX, y1 + 0.1, z + d], 0.045, 8, 0.045, true); B.paint('#7fe0a0', 0.7, 0.4, '#7dffb0'); B.ball(GX, y1 + 0.14, z + d, 0.04, 0.04, 0.04, 6, 4); }
    }
    const zA = rowsZ[0] - 0.5, zB = rowsZ[rowsZ.length - 1] + 0.5; rail([[GX, Z0], [GX, zA]]); rail([[GX, zB], [GX, Z1]]);
    for (let k = 0; k <= TRAIN.cars; k++) { const z = zDock - (k - 0.5) * TRAIN.pitch - 0.2; rail([[GX - 0.75, z], [GX - 2.75, z]], TOP, 0.98); }
    // operator's booth across the track
    const bx0 = X0 + 3.1, bx1 = X0 + 5.9, bz0 = zDock - 2.4, bz1 = zDock + 1.0, by = TOP + 2.75;
    B.paint(COL.cream, 0.04, 0.6); B.block(bx0, TOP, bz0, bx1, TOP + 1.0, bz1); B.block(bx0, by - 0.3, bz0, bx1, by, bz1); for (const [x, z] of [[bx0, bz0], [bx0, bz1], [bx1, bz0], [bx1, bz1]]) B.block(x - 0.06, TOP, z - 0.06, x + 0.06, by, z + 0.06);
    B.paint(COL.glass, 0.3, 0.08, '#ffdfae', -4); B.block(bx0 + 0.03, TOP + 1.0, bz0 + 0.03, bx1 - 0.03, by - 0.3, bz1 - 0.03);
    B.paint(COL.red, 0.03, 0.4); B.block(bx0 - 0.22, by, bz0 - 0.22, bx1 + 0.22, by + 0.14, bz1 + 0.22);
    B.paint(COL.dark, 0, 0.6); B.block(bx0 - 0.5, TOP + 0.86, bz0 + 0.5, bx0, TOP + 0.98, bz1 - 0.5); for (let k = 0; k < 5; k++) { B.paint(['#e23b30', '#6fce7c', '#f0c23c', '#6fce7c', '#e23b30'][k], 0.8, 0.4, ['#ff4a3a', '#7dffa0', '#ffd45a', '#7dffa0', '#ff4a3a'][k]); B.bar([bx0 - 0.25, TOP + 0.98, bz0 + 0.8 + k * 0.42], [bx0 - 0.25, TOP + 1.03, bz0 + 0.8 + k * 0.42], 0.05, 8, 0.05, true); }
    walls.push([bx0, bz0, bx0, bz1, TOP, by], [bx0, bz0, bx1, bz0, TOP, by], [bx0, bz1, bx1, bz1, TOP, by]);
    // the canopy is a capsule lying over the track: red half, cream half
    const CW = HALF + 0.35, CH = 2.5, CY = TOP + 3.05, CL = (Z1 - Z0) / 2 - 3.4, CE = 4.1, na = low ? 14 : 24, ne = low ? 5 : 9;
    const shell = (z0, z1, k, inside, end) => {
      const first = B.nv, m = end ? ne : 6;
      for (let j = 0; j <= m; j++) { const t = j / m, b = end ? t * Math.PI / 2 : 0, z = end ? z0 + (z1 - z0) * Math.sin(b) : z0 + (z1 - z0) * t, w = end ? Math.cos(b) : 1; for (let i = 0; i <= na; i++) { const a = Math.PI * i / na, x = Math.cos(a) * w, y = Math.sin(a) * w; let nx = x / CW, ny = y / CH, nz = end ? Math.sin(b) / CE * Math.sign(z1 - z0) : 0; const l = (Math.hypot(nx, ny, nz) || 1) * (inside ? -1 : 1); if (inside) { const g = 0.1 + 0.1 * Math.exp(-(((Math.abs(x) - 0.5) * 3) ** 2)); const q = rgb(COL.led); B.c[3] = q[0] * g; B.c[4] = q[1] * g; B.c[5] = q[2] * g; } B.v(X0 + x * CW * k, CY + y * CH * k, end && inside ? z0 + (z - z0) * k : z, nx / l, ny / l, nz / l); } }
      const flip = (z1 > z0) !== inside; for (let j = 0; j < m; j++) for (let i = 0; i < na; i++) { const a = first + j * (na + 1) + i, b = a + na + 1; if (flip) { B.tri(a, a + 1, b); B.tri(b, a + 1, b + 1); } else { B.tri(a, b, a + 1); B.tri(b, b + 1, a + 1); } }
    };
    for (const [s, hex] of [[1, COL.red], [-1, COL.cream]]) {
      B.paint(hex, hex === COL.red ? 0.06 : 0.025, 0.28, hex); shell(ZM, ZM + CL * s, 1, false, false); shell(ZM + CL * s, ZM + (CL + CE) * s, 1, false, true);
      B.paint('#f4efe2', 0.1, 0.7); shell(ZM, ZM + CL * s, 0.975, true, false); shell(ZM + CL * s, ZM + (CL + CE) * s, 0.975, true, true);
      // rim
      B.paint(COL.post, 0.03, 0.4); let p = null; for (let i = 0; i <= (low ? 12 : 24); i++) { const a = Math.PI * i / (low ? 12 : 24), q = [X0 + Math.cos(a) * CW, CY, ZM + s * (CL + CE * Math.sin(a))]; if (p) B.bar(p, q, 0.11, 6); p = q; } for (const x of [-CW, CW]) B.bar([X0 + x, CY, ZM], [X0 + x, CY, ZM + CL * s], 0.11, 6);
    }
    { let p = null; B.paint('#d9dadb', 0.02, 0.35); for (let i = 0; i <= na; i++) { const a = Math.PI * i / na, q = [X0 + Math.cos(a) * (CW + 0.03), CY + Math.sin(a) * (CH + 0.03)]; if (p) B.quad([p[0], p[1], ZM + 0.16], [p[0], p[1], ZM - 0.16], [q[0], q[1], ZM - 0.16], [q[0], q[1], ZM + 0.16]); p = q; } }
    const ribs = [-CL + 0.4, -CL * 0.52, CL * 0.52, CL - 0.4], cx = HALF - 0.45, ca = Math.acos(cx / (CW * 0.97));
    for (const d of ribs) {
      const z = ZM + d; let p = null; B.paint(COL.post, 0.05, 0.4);
      for (const s of [-1, 1]) { const x = X0 + s * cx, y = CY + Math.sin(ca) * CH * 0.97; B.bar([x, TOP, z], [x, y, z], 0.13, 10, 0.1); B.bar([x, TOP, z], [x, TOP + 0.12, z], 0.24, 10, 0.24, true); B.bar([x, TOP + 2.2, z], [x - s * 1.5, CY + CH * 0.74, z], 0.06, 6); columns.push([x, z, 0.2, TOP, CY]); }
      for (let i = 0; i <= 14; i++) { const a = ca + (Math.PI - 2 * ca) * i / 14, q = [X0 + Math.cos(a) * CW * 0.965, CY + Math.sin(a) * CH * 0.965, z]; if (p) B.bar(p, q, 0.09, 6); p = q; }
    }
    // lamp lines under the vault
    B.paint('#fffaf0', 1, 0.4, '#ffe7c2'); for (const s of [-1, 1]) { const x = X0 + s * 3.4, y = CY + CH * Math.sqrt(1 - (3.4 / CW) ** 2) * 0.96 - 0.12; B.block(x - 0.09, y - 0.05, ZM - CL, x + 0.09, y, ZM + CL); }
    // sign frames; the lettering itself is textured
    const faces = [], SW = 9.6, SH = 2.1, SY = CY + 1.25, pill = (x, s) => {
      const H = SH / 2, L = SW / 2 - H, ring = []; for (let i = 0; i <= 28; i++) { const a = (i <= 14 ? -Math.PI / 2 + Math.PI * i / 14 : Math.PI / 2 + Math.PI * (i - 15) / 13); ring.push([(i <= 14 ? L : -L) + Math.cos(a) * H, Math.sin(a) * H]); }
      B.paint(COL.post, 0.03, 0.4); for (const d of [-SW * 0.3, SW * 0.3]) { B.bar([x, 0, ZM + d], [x, SY - H * 0.6, ZM + d], 0.1, 8); B.bar([x, SY, ZM + d], [X0 + (x < X0 ? -1 : 1) * CW * 0.93, CY + CH * 0.36, ZM + d], 0.05, 5); columns.push([x, ZM + d, 0.15, 0, CY]); }
      ring.push(ring[0]); for (let i = 0; i < ring.length - 1; i++) { const a = ring[i], b = ring[i + 1], q = (p, o) => [x + o, SY + p[1], ZM + p[0]]; B.paint('#e9e4d6', 0.05, 0.4); B.quad(q(a, 0.14), q(b, 0.14), q(b, -0.14), q(a, -0.14), true); B.paint('#fff3dc', 0.8, 0.4); B.bar(q([a[0] * 1.012, a[1] * 1.05], s * 0.12), q([b[0] * 1.012, b[1] * 1.05], s * 0.12), 0.045, 5); }
      faces.push({ x: x + s * 0.15, s, ring, uv: (p) => [(p[0] * -s + SW / 2) / SW, 0.5 + (p[1] + H) / SH * 0.5], c: [ZM, SY] });
      B.paint('#c9c5ba', 0, 0.7); const m = B.v(x - s * 0.13, SY, ZM, -s, 0, 0), q0 = B.nv; for (const p of ring) B.v(x - s * 0.13, SY + p[1], ZM + p[0], -s, 0, 0); for (let i = 0; i < ring.length - 1; i++) if (s > 0) B.tri(m, q0 + i, q0 + i + 1); else B.tri(m, q0 + i + 1, q0 + i);
    };
    pill(foot - 0.35, -1); pill(E + 0.9, 1);
    // the notice by the steps
    const nz = ZM - SZ - 2.0, nx = W - 1.3; B.paint(COL.post, 0.03, 0.4); for (const d of [-0.85, 0.85]) { B.bar([nx, 0, nz + d], [nx, 2.05, nz + d], 0.04, 6); columns.push([nx, nz + d, 0.08, 0, 2]); } B.paint(COL.red, 0.03, 0.5); B.block(nx - 0.02, 0.85, nz - 0.92, nx + 0.04, 2.0, nz + 0.92);
    walls.push([nx, nz - 0.9, nx, nz + 0.9, 0, 2]);
    faces.push({ x: nx - 0.03, s: -1, ring: [[-0.86, -0.52], [0.86, -0.52], [0.86, 0.52], [-0.86, 0.52], [-0.86, -0.52]], uv: (p) => [(p[0] + 0.86) / 1.72 * 0.42, (p[1] + 0.52) / 1.04 * 0.5], c: [nz, 1.425] });
    // tyres that roll the train in and out
    B.paint(COL.dark, 0, 0.8); for (let z = Z0 + 1; z < Z1; z += low ? 6 : 3) B.bar([X0 - 0.12, STATION.y - 0.18, z], [X0 + 0.12, STATION.y - 0.18, z], 0.2, 10, 0.2, true);
    B.paint(COL.steel, 0, 0.6); for (let z = Z0 + 1; z < Z1; z += 4) B.block(X0 - 0.35, 0, z - 0.12, X0 + 0.35, STATION.y - SPINE_DROP - 0.1, z + 0.12);
    add(B.geometry(), mats.solid, { layer: 1 });
    return faces;
  }
  // sign lettering and the notice share one texture
  {
    const cv = document.createElement('canvas'), k = low ? 0.5 : 1; cv.width = 1536 * k; cv.height = 672 * k; const g = cv.getContext('2d'); g.scale(k, k);
    const font = '"PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif', H = 336; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#d8281f'; g.fillRect(0, 0, 768, H); g.fillStyle = '#fbf4e2'; g.fillRect(768, 0, 768, H);
    g.font = `900 246px ${font}`; g.fillStyle = '#fff8e8'; g.fillText('胶', 250, H / 2 + 8); g.fillText('囊', 552, H / 2 + 8); g.fillStyle = '#d8281f'; g.fillText('飞', 984, H / 2 + 8); g.fillText('车', 1286, H / 2 + 8);
    g.fillStyle = '#fbf7ec'; g.fillRect(0, H, 645, H); g.fillStyle = '#d8281f'; g.fillRect(0, H, 645, 104);
    g.fillStyle = '#fff8e8'; g.font = `800 64px ${font}`; g.fillText('虚构设施', 322, H + 54); g.fillStyle = '#33383d'; g.font = `600 40px ${font}`;
    ['胶囊飞车只在这个三维校园里，', '现实校园里没有，', '也没有建设计划。'].forEach((t, i) => g.fillText(t, 322, H + 154 + i * 60));
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    mats.sign = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0, roughness: 0.5 });
    mats.sign.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = max(emissive, vec3(0.5));'); }; ctx.nightMats?.push({ m: mats.sign, k: 0.75 });
    const pos = [], nor = [], uv = [], idx = [];
    for (const f of signs) {
      const m = pos.length / 3; for (const p of [[0, 0], ...f.ring]) { pos.push(f.x, f.c[1] + p[1], f.c[0] + p[0]); nor.push(f.s, 0, 0); uv.push(...f.uv(p)); }
      for (let i = 1; i < f.ring.length; i++) if (f.s < 0) idx.push(m, m + i, m + i + 1); else idx.push(m, m + i + 1, m + i);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeBoundingSphere();
    mats.sign.shadowSide = THREE.DoubleSide; add(geo, mats.sign, { layer: 1 }); // the ring round the letters alone would cast a hollow shadow
  }

  // ---- train: capsule cars and their riders, two instanced meshes ----
  const cars = []; for (let k = 0; k < TRAIN.cars; k++) { const o = new THREE.Object3D(); o.matrixAutoUpdate = false; group.add(o); cars.push(o); }
  const bodyGeo = carGeometry(low), riderGeo = riderGeometry(low), rows = TRAIN.cars * ROWS.length;
  const lampAttr = new Float32Array(TRAIN.cars * 2); lampAttr[0] = 1; lampAttr[TRAIN.cars * 2 - 1] = 1; bodyGeo.setAttribute('iLamp', new THREE.InstancedBufferAttribute(lampAttr, 2));
  const body = new THREE.InstancedMesh(bodyGeo, mats.solid, TRAIN.cars);
  // seat 0 is the player's: front row, left. About two thirds of the others are taken.
  const seats = [{ car: 0, x: ROWS[0], z: -SEAT_Z, shirt: '#2f6fb0', lazy: 0, mine: true }], SHIRTS = ['#f2f1ec', '#2f3b4c', '#7b8ea3', '#e6b84a', '#4f7d5a', '#b8c7d6', '#c4564c', '#e9e7e1', '#6a5f8a', '#d98a4a', '#3f8f9a', '#9a3d3d'];
  for (let r = 0, h = 7; r < rows; r++) for (const z of [-SEAT_Z, SEAT_Z]) { h = (h * 73 + 41) % 101; if (r === 0 && z < 0) continue; if (r > 0 && h % 3 === 0) continue; seats.push({ car: r >> 1, x: ROWS[r & 1], z, shirt: SHIRTS[h % SHIRTS.length], lazy: h % 5 === 0 ? 0 : 0.8 + (h % 7) / 18 }); }
  const people = new THREE.InstancedMesh(riderGeo, mats.rider, seats.length), riderAttr = new Float32Array(seats.length * 4); let rider = false;
  seats.forEach((s, i) => { const c = new THREE.Color(s.shirt); riderAttr.set([c.r, c.g, c.b, 0], i * 4); s.arm = 0; });
  const riderBuf = new THREE.InstancedBufferAttribute(riderAttr, 4); riderBuf.setUsage(THREE.DynamicDrawUsage); riderGeo.setAttribute('iRider', riderBuf);
  for (const m of [body, people]) { m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), TRAIN.length / 2 + 4); group.add(m); }

  const dock = dockS, sim = { s: dock, v: 0, dwell: 4, hold: false, laps: 0, acc: 0 };
  const smp = { p: [0, 0, 0], t: [0, 0, 0], u: [0, 0, 0], i: 0 }, X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4();
  function pose(s, m) {
    sampleCoaster(C, s, smp); X.fromArray(smp.t).normalize(); Y.fromArray(smp.u); Y.addScaledVector(X, -Y.dot(X)).normalize(); Z.crossVectors(X, Y);
    return m.makeBasis(X, Y, Z).setPosition(smp.p[0], smp.p[1], smp.p[2]);
  }
  function put(dt) {
    cars.forEach((c, k) => { pose(sim.s - k * TRAIN.pitch, c.matrix); c.matrixWorldNeedsUpdate = true; body.setMatrixAt(k, c.matrix); });
    seats.forEach((s, i) => {
      const e = cars[s.car].matrix.elements; M.copy(cars[s.car].matrix); const m = M.elements;
      for (let a = 0; a < 3; a++) m[12 + a] += e[a] * s.x + e[8 + a] * s.z;
      if (s.mine && !rider) for (let a = 0; a < 12; a++) m[a] = 0;
      people.setMatrixAt(i, M);
      // hands go up over the top and stay up while the car falls
      const want = e[1] < -0.28 && sim.v > 4 ? s.lazy : 0; s.arm += (want - s.arm) * Math.min(1, dt * (want ? 5 : 2.6)); riderAttr[i * 4 + 3] = s.arm * (0.97 + 0.03 * Math.sin(sim.s * 0.6 + i * 2));
    });
    body.instanceMatrix.needsUpdate = people.instanceMatrix.needsUpdate = riderBuf.needsUpdate = true;
    const q = cars[TRAIN.cars >> 1].matrix.elements; body.boundingSphere.center.set(q[12], q[13], q[14]); people.boundingSphere.center.copy(body.boundingSphere.center);
    U.uTrain.value = ((sim.s - TRAIN.length / 2) % C.length + C.length) % C.length;
  }
  function update(dt) {
    spray?.step(dt);
    if (sim.dwell > 0) { if (!sim.hold) sim.dwell -= dt; if (sim.dwell > 0) return; sim.v = 0.6; }
    let left = Math.min(dt, 0.1); const from = sim.s;
    while (left > 1e-5) {
      const h = Math.min(left, 1 / 120), mid = Math.floor((((sim.s - TRAIN.length / 2) % C.length) + C.length) % C.length / ds) % n, d = Math.max(0.02, sim.v * h);
      sim.v = nextSpeed(sim.v, C.slope[mid], C.section[mid], d); sim.s += sim.v * h; left -= h;
    }
    if (from < C.length + dock && sim.s >= C.length + dock) { sim.s = dock; sim.v = 0; sim.dwell = 12; sim.laps++; }
    put(dt);
  }

  // ---- spray where the train skims the lake ----
  const spray = createSpray();
  function createSpray() {
    const N = low ? 240 : 900, G = 9.8, a0 = new Float32Array(N * 4).fill(-99), a1 = new Float32Array(N * 4), geo = new THREE.BufferGeometry();
    const A0 = new THREE.BufferAttribute(a0, 4), A1 = new THREE.BufferAttribute(a1, 4); A0.setUsage(THREE.DynamicDrawUsage); A1.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); geo.setAttribute('aFrom', A0); geo.setAttribute('aVel', A1); geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const mat = mats.spray = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: { value: 0 }, uH: { value: 900 }, uLight: { value: 1 } },
      vertexShader: `attribute vec4 aFrom, aVel; uniform float uT, uH; varying float vA;
        void main() { vec4 q = aFrom; float t = uT - q.w, life = aVel.w; vA = t < 0.0 || t > life ? 0.0 : (1.0 - t / life) * min(1.0, t * 14.0);
          vec3 p = q.xyz + aVel.xyz * t * (1.0 - 0.28 * t); p.y -= ${(G / 2).toFixed(2)} * t * t; if (p.y < ${WATER_Y.toFixed(2)}) vA *= 0.25; p.y = max(p.y, ${(WATER_Y + 0.02).toFixed(2)});
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = vA > 0.0 ? clamp((0.16 + t * 0.6) * projectionMatrix[1][1] * uH / -mv.z, 1.0, 90.0) : 0.0; }`,
      fragmentShader: `uniform float uLight; varying float vA; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = (1.0 - smoothstep(0.1, 1.0, d)) * vA * 0.55; if (a < 0.01) discard; gl_FragColor = vec4(vec3(0.93, 0.97, 1.0) * uLight, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }` });
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.visible = false; pts.layers.set(1); pts.renderOrder = 5; group.add(pts);
    pts.onBeforeRender = (r) => { mat.uniforms.uH.value = (r.getRenderTarget()?.height || r.domElement.height) / 2; mat.uniforms.uLight.value = 1.15 - 0.95 * clamp(mats.solid.emissiveIntensity / 2.2, 0, 1); };
    let at = 0, t = 0, until = -1, debt = 0;
    const emit = (x, y, z, vx, vy, vz, life) => { a0.set([x, y, z, t], at * 4); a1.set([vx, vy, vz, life], at * 4); at = (at + 1) % N; };
    return { step(dt) {
      if (dt > 0.2) return; t += dt; mat.uniforms.uT.value = t;
      if (sim.v > 8) {
        let any = false;
        for (const k of [0, TRAIN.cars >> 1, TRAIN.cars - 1]) {
          const e = cars[k].matrix.elements, y = e[13]; if (y > 3.6 || !isWet(e[12], e[14])) continue;
          any = true; debt += dt * sim.v * (low ? 2.4 : 9) * clamp((4.2 - y) / 1.8, 0.35, 1);
          while (debt > 1) { debt--; const s = Math.random() < 0.5 ? -1 : 1, b = Math.random() * 2.6 - 1.3, o = 0.5 + Math.random() * 0.7, k2 = 1.4 + Math.random() * 3, along = sim.v * (0.12 + Math.random() * 0.22);
            emit(e[12] + e[0] * b + e[8] * o * s, WATER_Y, e[14] + e[2] * b + e[10] * o * s, e[8] * s * k2 + e[0] * along, 2.6 + Math.random() * 3.6, e[10] * s * k2 + e[2] * along, 0.7 + Math.random() * 0.6); }
        }
        if (any) { until = t + 1.5; A0.needsUpdate = A1.needsUpdate = true; }
      }
      pts.visible = t < until;
    } };
  }
  put(1);

  // ---- what the rest of the page uses ----
  const atStation = () => sim.dwell > 0;
  // Bring the train to the platform and keep it there until dispatch().
  function recall() { sim.s = dock; sim.v = 0; sim.dwell = 1; sim.hold = true; put(1); }
  function dispatch() { sim.hold = false; sim.dwell = Math.min(sim.dwell, 0.01); }
  const _e = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
  // Eyes of the player's seat (front row, left): out.pos, and out.quat looking down the track with the rider's own up.
  function eye(out) {
    pose(sim.s, _e); _e.extractBasis(_x, _y, _z);
    out.pos.setFromMatrixPosition(_e).addScaledVector(_x, EYE[0]).addScaledVector(_y, EYE[1]).addScaledVector(_z, EYE[2]);
    out.quat.setFromRotationMatrix(_e.makeBasis(_z, _y, _x.negate())); return out;
  }
  // The player's own figure. It suits every view: from the seat the eye is inside the head, which is drawn from outside
  // only, so what is left to see is a lap and hands on the bar; those stay put, raised arms would fill the view.
  function setRider(on) { rider = Boolean(on); put(1); }
  function nearestS(x, y, z) {
    let b = 0, d = Infinity; for (let i = 0; i < n; i++) { const q = (C.pos[i * 3] - x) ** 2 + (C.pos[i * 3 + 1] - y) ** 2 + (C.pos[i * 3 + 2] - z) ** 2; if (q < d) { d = q; b = i; } } return b * ds;
  }
  // A single occupied car for someone else riding; the caller poses its matrix with pose(). Geometry is shared.
  let remote = null;
  function remoteCar() {
    remote ||= [bodyGeo, riderGeometry(low, '#c4564c')];
    const g = new THREE.Group(), a = new THREE.Mesh(remote[0], mats.solid), b = new THREE.Mesh(remote[1], mats.rider); b.position.set(ROWS[0], 0, -SEAT_Z); a.castShadow = b.castShadow = true; g.add(a, b); g.matrixAutoUpdate = false; return g;
  }
  const outline = []; for (let i = 0; i < n; i += 8) outline.push([C.pos[i * 3], C.pos[i * 3 + 2]]);
  return { C, group, cars, sim, update, pose, mats, atStation, recall, dispatch, eye, setRider, nearestS, remoteCar, outline, towers, gaps,
    colliders: { walls, posts: columns, caps },
    boardPoint: { x: W - 4.6, z: ZM, yaw: -Math.PI / 2 }, exitPoint: { x: W + 1.6, z: ZM, yaw: Math.PI / 2 },
    labelAt: [X0, TOP + 7.4, ZM] };
}

// Where the front car stops: the train centred along the platform.
function trainDock(C) { let i = 0; while (i < C.n && C.section[i].id === 'station') i++; return i * C.ds / 2 + (TRAIN.cars - 1) * TRAIN.pitch / 2; }
