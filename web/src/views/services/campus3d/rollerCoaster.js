// 「胶囊飞车」—— a fictional roller coaster around the whole campus. Nothing like it exists on the real campus.
// This module is pure numbers (no three.js): the layout, the banking and the ride physics, so tests can check them.
//
// The layout is written the way a coaster engineer reads it: a list of sections, each saying how far the track runs and
// which pitch and heading it ends on. Curvature ramps in and out inside every section, so forces never jump.
// Heading: 0 = +x (east), 90 = +z (south), -90 = north. Up is +y; lake level is 0.32.

export const COASTER_INFO = Object.freeze({
  name: '胶囊飞车',
  sub: '虚构设施 · 现实校园里没有',
  desc: '贯穿整个校园的过山车，只存在于这个三维校园里。从兴药楼东侧草坪出发，提升到 50 米高俯冲进明湖，翻过立环，沿图书馆前的大道飞向镜湖和正门，绕过体育场，掠过宿舍楼顶，再从药用植物园和北侧树林回到站台。',
  src: '虚构的彩蛋设施，不是学校建筑，也没有建设计划。可在画面选项里关闭显示。',
});

export const GRAVITY = 9.81;
export const TRAIN = Object.freeze({ cars: 6, pitch: 3.1, length: 6 * 3.1 });
export const STATION = Object.freeze({ x: 30, z0: -628, z1: -594, y: 1.3 });
const LIFT_SPEED = 8, LAUNCH_SPEED = 3.2, STATION_SPEED = 3.4, BRAKE_SPEED = 10;
const DRAG0 = 0.12, DRAG2 = 0.0003;            // rolling resistance and air drag, m/s² and 1/m
const DS = 0.5;                                // sample spacing along the finished track

const RAD = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smoother = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// Share of a section's turn completed at t: the turning rate rises over the first 35 %, holds, and falls over the last.
function eased(t, e = 0.35) {
  const k = 1 / (1 - e);
  if (t < e) return k * t * t / (2 * e);
  if (t > 1 - e) return 1 - k * (1 - t) * (1 - t) / (2 * e);
  return k * (t - e / 2);
}
// A loop drawn as a teardrop: gentle at the bottom where the train is fast, tight at the top where it is slow.
const teardrop = (t, c = 0.6) => t - c * Math.sin(2 * Math.PI * t) / (2 * Math.PI);

export const SECTIONS = Object.freeze([
  { id: 'station', name: '站台', len: 34 },
  { id: 'lift', name: '提升坡', len: 17, pitch: 29, drive: 'lift' },
  { id: 'lift', len: 82, drive: 'lift' },
  { id: 'lift', len: 19, pitch: -2, drive: 'lift' },
  { id: 'crest', name: '最高点', len: 42, pitch: -4, heading: 130, drive: 'crest' },
  { id: 'drop', name: '第一俯冲', len: 36, pitch: -66 },
  { id: 'drop', len: 51.4, pitch: 0 },
  { id: 'loop', name: '明湖立环', len: 58, heading: 104 },
  { id: 'loop', len: 110, loop: true, shift: 6.5 },
  { id: 'loop', len: 16 },
]);
// After the loop the track is a smooth curve through these points: [x, y, z, section starting here].
export const TOUR = Object.freeze([
  [-80, 2.4, -245], [-82, 2.6, -200], [-72, 7, -152], [-57, 20, -98, { id: 'library', name: '图书馆大道' }], [-68, 9, -52],
  [-95, 6.5, -8, { id: 'library', drive: 'launch', target: 28 }], [-122, 7, 38], [-147, 8, 80, { id: 'mirror', name: '镜湖' }], [-176, 12.5, 107], [-215, 10, 115], [-256, 3.4, 115], [-300, 2.7, 109], [-342, 5, 93],
  [-388, 15, 100, { id: 'gate', name: '正门' }], [-420, 20, 144], [-404, 11, 202], [-355, 15.5, 250], [-303, 2.6, 292], [-250, 6, 314, { id: 'woods', name: '南侧树林', drive: 'launch', target: 36 }], [-175, 8, 346, { id: 'woods' }], [-112, 20, 388],
  [-37, 35, 413, { id: 'gym', name: '体育馆上空' }], [16, 21, 480], [54, 9.7, 556], [98, 3, 606, { id: 'stadium', name: '体育场' }], [150, 5, 648], [205, 14, 668], [258, 5, 648], [303, 4, 600], [340, 14, 522],
  [366, 4, 442, { id: 'stadium', drive: 'launch', target: 33 }], [392, 4, 372], [408, 6, 304], [420, 14, 238, { id: 'dorms', name: '宿舍区' }], [431, 24, 176], [424, 12, 104], [419, 18, 30], [425.5, 8, -35, { id: 'dorms', drive: 'launch', target: 33 }],
  [442, 7, -72], [459.5, 7, -101], [477, 7, -129], [495.5, 7.5, -158.5], [519, 9.5, -190, { id: 'dorms' }], [546, 19, -226], [559, 31, -262], [547, 32.5, -293], [521, 29.5, -318], [492, 29, -346], [461, 32, -382], [422, 18, -440], [395, 7.5, -490, { id: 'garden', name: '药用植物园', drive: 'launch', target: 29 }],
  [380, 17, -548], [344, 6.5, -608, { id: 'garden' }], [310, 12.5, -664], [277, 2.4, -736], [250, 12, -800], [205, 22, -848],
  [150, 9, -866, { id: 'forest', name: '北侧树林', drive: 'launch', target: 28 }], [100, 20, -862, { id: 'forest' }], [48, 7, -854], [-5, 20, -850], [-58, 7, -852], [-112, 17, -852], [-170, 10, -838], [-206, 2.6, -798], [-200, 3.4, -758], [-164, 10, -736],
  [-112, 12, -732], [-72, 11.6, -732, { id: 'brake', name: '刹车段', drive: 'brake' }], [-30, 10.6, -729], [8, 7.8, -710], [27, 3.8, -678], [30, 1.9, -658, { id: 'approach', name: '进站', drive: 'approach' }],
]);

function layout() {
  const pts = [], marks = [];
  let x = STATION.x, y = STATION.y, z = STATION.z0, pitch = 0, heading = 90, s = 0;
  const push = (sec, roll = 0) => pts.push({ x, y, z, sec, roll });
  const step = 0.25;
  for (const sec of SECTIONS) {
    const p1 = sec.pitch ?? pitch, h1 = sec.heading ?? heading, n = Math.round(sec.len / step), h = sec.len / n;
    const rx = -Math.sin(heading * RAD), rz = Math.cos(heading * RAD);
    marks.push({ sec, at: pts.length });
    let done = 0;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      push(sec, (sec.roll || 0) * smoother(i / n));
      const p = (sec.loop ? 360 * teardrop(t) : pitch + (p1 - pitch) * eased(t)) * RAD, a = (heading + (h1 - heading) * eased(t)) * RAD;
      const side = (sec.shift || 0) * smoother((i + 1) / n);
      x += Math.cos(p) * Math.cos(a) * h + rx * (side - done); y += Math.sin(p) * h; z += Math.cos(p) * Math.sin(a) * h + rz * (side - done);
      done = side; s += h;
    }
    pitch = sec.loop ? 0 : p1; heading = h1;
  }
  // C2 cubic through the tour points, leaving the last section and meeting the station in line with both
  const p = pitch * RAD, a = heading * RAD, d0 = [Math.cos(p) * Math.cos(a), Math.sin(p), Math.cos(p) * Math.sin(a)];
  const P = [[x, y, z], [x + d0[0] * 12, y + d0[1] * 12, z + d0[2] * 12], ...TOUR, [STATION.x, STATION.y, STATION.z0 - 14], [STATION.x, STATION.y, STATION.z0]];
  const n = P.length, h = [], S = [0, 1, 2].map(() => []);
  for (let i = 0; i < n - 1; i++) h.push(Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1], P[i + 1][2] - P[i][2]));
  for (let k = 0; k < 3; k++) {
    const A = [0], B = [1], C = [0], R = [d0[k]], m = S[k];
    for (let i = 1; i < n - 1; i++) { A.push(1 / h[i - 1]); B.push(2 / h[i - 1] + 2 / h[i]); C.push(1 / h[i]); R.push(3 * ((P[i][k] - P[i - 1][k]) / h[i - 1] ** 2 + (P[i + 1][k] - P[i][k]) / h[i] ** 2)); }
    A.push(0); B.push(1); C.push(0); R.push([0, 0, 1][k]);
    for (let i = 1; i < n; i++) { const w = A[i] / B[i - 1]; B[i] -= w * C[i - 1]; R[i] -= w * R[i - 1]; }
    m[n - 1] = R[n - 1] / B[n - 1]; for (let i = n - 2; i >= 0; i--) m[i] = (R[i] - C[i] * m[i + 1]) / B[i];
  }
  let sec = SECTIONS[SECTIONS.length - 1];
  for (let i = 0; i < n - 1; i++) {
    if (P[i][3]) sec = P[i][3];
    const c = Math.round(h[i] / step);
    for (let j = 0; j < c; j++) {
      const t = j / c, t2 = t * t, t3 = t2 * t, q = [0, 1, 2].map((k) => (2 * t3 - 3 * t2 + 1) * P[i][k] + (t3 - 2 * t2 + t) * h[i] * S[k][i] + (3 * t2 - 2 * t3) * P[i + 1][k] + (t3 - t2) * h[i] * S[k][i + 1]);
      pts.push({ x: q[0], y: q[1], z: q[2], sec, roll: 0 });
    }
  }
  return pts;
}

function resample(raw) {
  const n = raw.length, cum = [0];
  for (let i = 0; i < n; i++) { const a = raw[i], b = raw[(i + 1) % n]; cum.push(cum[i] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)); }
  const length = cum[n], m = Math.round(length / DS), ds = length / m, out = [];
  for (let i = 0, j = 0; i < m; i++) {
    const s = i * ds; while (cum[j + 1] < s) j++;
    const a = raw[j], b = raw[(j + 1) % n], t = (s - cum[j]) / (cum[j + 1] - cum[j] || 1);
    let r1 = b.roll; if (b.sec !== a.sec) r1 = a.sec.roll || 0;
    out.push({ p: [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t], sec: a.sec, roll: a.roll + (r1 - a.roll) * t });
  }
  return { out, length, ds, m };
}

const smoothRing = (v, radius) => {
  const n = v.length, w = [], out = new Array(n);
  let sum = 0; for (let k = -radius; k <= radius; k++) { const g = Math.exp(-2 * (k / radius) ** 2); w.push(g); sum += g; }
  for (let i = 0; i < n; i++) { let a = 0; for (let k = -radius; k <= radius; k++) a += v[(i + k + n) % n] * w[k + radius]; out[i] = a / sum; }
  return out;
};

export function buildCoaster() {
  const { out, length, ds, m } = resample(layout());
  const at = (i) => out[(i % m + m) % m];
  // positions: a light blur removes the last sub-centimetre kinks at section joints
  for (let k = 0; k < 3; k++) { const v = smoothRing(out.map((o) => o.p[k]), 3); out.forEach((o, i) => { o.p[k] = v[i]; }); }
  for (let i = 0; i < m; i++) { const a = at(i - 1).p, b = at(i + 1).p; out[i].t = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]); }
  for (let i = 0; i < m; i++) { const a = at(i - 1).t, b = at(i + 1).t; out[i].k = [0, 1, 2].map((j) => (b[j] - a[j]) / (2 * ds)); }
  for (let j = 0; j < 3; j++) { const v = smoothRing(out.map((o) => o.k[j]), 4); out.forEach((o, i) => { o.k[j] = v[i]; }); }

  // speed of the whole train at every point, for its middle at s
  const half = Math.round(TRAIN.length / 2 / ds), slope = out.map((_, i) => { let a = 0; for (let k = -half; k <= half; k++) a += at(i + k).t[1]; return a / (2 * half + 1); });
  const speed = new Array(m); let v = LAUNCH_SPEED;
  for (let i = 0; i < m; i++) { speed[i] = v; v = nextSpeed(v, slope[i], out[i].sec, ds); }

  // banking: carry a twist-free frame along the track, then turn it so riders are pressed into their seats
  let up = [0, 1, 0]; const base = [];
  for (let i = 0; i < m; i++) { const t = out[i].t, d = dot(up, t); up = unit([up[0] - d * t[0], up[1] - d * t[1], up[2] - d * t[2]]); base.push(up); }
  const angle = []; let prev = 0;
  for (let i = 0; i < m; i++) {
    const { t, k, sec, roll } = out[i], b = base[i], side = cross(t, b);
    let want;
    if (sec.loop) want = unit([k[0], k[1], k[2]]);
    else {
      const level = unit([-t[0] * t[1], 1 - t[1] * t[1], -t[2] * t[1]]), right = cross(t, level), v2 = speed[i] ** 2;
      const lat = dot(k, right) * v2, press = Math.max(GRAVITY * 0.55, GRAVITY * Math.hypot(t[0], t[2]) + dot(k, level) * v2 * 0.6);
      const flat = sec.id === 'station' || sec.id === 'lift' ? 0 : 1, bank = clamp(Math.atan2(lat, press) * 0.92, -78 * RAD, 78 * RAD) * flat;
      want = [0, 1, 2].map((j) => level[j] * Math.cos(bank) + right[j] * Math.sin(bank));
    }
    let a = Math.atan2(dot(want, side), dot(want, b)); a += 2 * Math.PI * Math.round((prev - a) / (2 * Math.PI));
    if (sec.loop && Math.abs(a - prev) > 0.6) a = prev;
    prev = a; angle.push(a);
  }
  // The carried frame comes back to the start turned by some angle; count that in, so the blur can run past the ends.
  const t0 = out[0].t, d0 = dot(up, t0), end = unit([up[0] - d0 * t0[0], up[1] - d0 * t0[1], up[2] - d0 * t0[2]]);
  const twist = Math.atan2(dot(base[0], cross(t0, end)), dot(base[0], end)), turn = twist + 2 * Math.PI * Math.round((angle[m - 1] - angle[0] - twist) / (2 * Math.PI)), R = 28;
  const soft = angle.map((_, i) => {
    let a = 0, w = 0;
    for (let k = -R; k <= R; k++) { const j = i + k, g = Math.exp(-2 * (k / R) ** 2); a += (angle[(j + m) % m] + (j >= m ? turn : j < 0 ? -turn : 0)) * g; w += g; }
    return a / w;
  });
  const pos = new Float32Array(m * 3), tan = new Float32Array(m * 3), ups = new Float32Array(m * 3), section = new Array(m);
  const gUp = new Float32Array(m), gSide = new Float32Array(m);
  for (let i = 0; i < m; i++) {
    const { p, t, k, sec, roll } = out[i], b = base[i], side = cross(t, b), a = soft[i] + roll * RAD;
    const u = [0, 1, 2].map((j) => b[j] * Math.cos(a) + side[j] * Math.sin(a)), r = cross(t, u), v2 = speed[i] ** 2;
    pos.set(p, i * 3); tan.set(t, i * 3); ups.set(u, i * 3); section[i] = sec;
    gUp[i] = (dot(k, u) * v2 + GRAVITY * u[1]) / GRAVITY; gSide[i] = (dot(k, r) * v2 + GRAVITY * r[1]) / GRAVITY;
  }
  return { n: m, ds, length, pos, tan, up: ups, section, slope: Float32Array.from(slope), speed: Float32Array.from(speed), gUp, gSide };
}

// One integration step of the train's speed over `ds` metres, with whatever the section does to it.
export function nextSpeed(v, slope, sec, ds) {
  let a = -GRAVITY * slope - DRAG0 - DRAG2 * v * v;
  const reach = (target, power) => clamp((target * target - v * v) / (2 * ds), -power, power);
  if (sec.id === 'station') a = reach(LAUNCH_SPEED, 1.6);
  else if (sec.drive === 'lift') a = reach(LIFT_SPEED, 2.2);
  else if (sec.drive === 'crest' && v < LIFT_SPEED * 0.8) a = Math.max(a, 0.4);
  else if (sec.drive === 'launch' && v < sec.target) a = reach(sec.target, 8);
  else if (sec.drive === 'brake' && v > BRAKE_SPEED) a = Math.max(-7.5, reach(BRAKE_SPEED, 7.5));
  else if (sec.drive === 'approach') a = reach(STATION_SPEED, 2.6);
  return Math.sqrt(Math.max(2.2 * 2.2, v * v + 2 * a * ds));
}

// Everything about the point `s` metres round the track, interpolated. `out` arrays are reused by the caller.
export function sampleCoaster(C, s, out = { p: [0, 0, 0], t: [0, 0, 0], u: [0, 0, 0], i: 0 }) {
  const f = ((s % C.length) + C.length) % C.length / C.ds, i = Math.floor(f) % C.n, j = (i + 1) % C.n, k = f - Math.floor(f);
  for (let a = 0; a < 3; a++) {
    out.p[a] = C.pos[i * 3 + a] * (1 - k) + C.pos[j * 3 + a] * k;
    out.t[a] = C.tan[i * 3 + a] * (1 - k) + C.tan[j * 3 + a] * k;
    out.u[a] = C.up[i * 3 + a] * (1 - k) + C.up[j * 3 + a] * k;
  }
  out.i = i; return out;
}
