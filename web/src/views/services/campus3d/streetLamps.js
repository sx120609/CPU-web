// Street lamps as they stand on campus (r38, r08, r20, s30): a white tapered pole that bends over into a long arm braced
// by a second, thinner tube, with a flat oval head. By the main gate and the middle bridge a shorter arm hangs over the
// footway at two thirds of the height. Path lamps (h <= 5) keep their small lantern, except the two heights seen on the
// plaza of 学院实验楼 (r14): 4 m is a slim post with a blue-white strip, anything up to 1.2 m a bollard. Local +z is the
// side of the road.
const at = (g, x, y, z) => { g.translate(x, y, z); return g; };

// [height, offset along +z] of every light, for the glow
export const lampHeads = (h, double = false) => (h > 5 ? [[h - 0.06, 2.05], ...(double ? [[h * 0.69 - 0.06, -1.45]] : [])] : h === 4 ? [[3.1, 0]] : h <= 1.2 ? [[h - 0.1, 0]] : [[h + 0.25, 0]]);

function tube(THREE, pts, r0, r1, seg) {
  const pos = [], nor = [], ring = pts.map(([y, z], i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), ty = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l, r = r0 + (r1 - r0) * i / (pts.length - 1);
    return Array.from({ length: seg }, (_, k) => { const t = k / seg * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), n = [c, -tz * s, ty * s]; return [[n[0] * r, y + n[1] * r, z + n[2] * r], n]; });
  });
  for (let i = 0; i < ring.length - 1; i++) for (let k = 0; k < seg; k++) {
    const a = ring[i][k], b = ring[i][(k + 1) % seg], c = ring[i + 1][(k + 1) % seg], d = ring[i + 1][k];
    for (const v of [a, d, c, a, c, b]) { pos.push(...v[0]); nor.push(...v[1]); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g;
}

// Lists of [geometry, shade] for mergeColored(): what is painted and what shines.
export function lampParts(THREE, h, { double = false, low = false } = {}) {
  const pole = [], head = [];
  if (h === 4) {
    pole.push([at(new THREE.BoxGeometry(0.2, 4, 0.13), 0, 2, 0), 0.75]); pole.push([at(new THREE.BoxGeometry(0.36, 0.06, 0.36), 0, 0.03, 0), 0.6]);
    head.push([at(new THREE.BoxGeometry(0.09, 1.9, 0.15), 0, 2.95, 0), 1]);
    return { pole, head, cool: true };
  }
  if (h <= 1.2) {
    pole.push([at(new THREE.CylinderGeometry(0.08, 0.08, h - 0.2, 7, 1, true), 0, (h - 0.2) / 2, 0), 0.45]); pole.push([at(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 7), 0, h - 0.025, 0), 0.45]);
    head.push([at(new THREE.CylinderGeometry(0.07, 0.07, 0.15, 7, 1, true), 0, h - 0.125, 0), 1]);
    return { pole, head };
  }
  if (h > 5) {
    const seg = low ? 5 : 8, bend = h * 0.8;
    pole.push([at(new THREE.BoxGeometry(0.34, 0.12, 0.34), 0, 0.06, 0), 1]);
    pole.push([tube(THREE, [[0.1, 0], [bend, 0]], 0.1, 0.062, seg), 1]);
    const arm = (y0, y1, reach, dir) => {
      const q = (t, u) => [y0 + (y1 - y0) * t, reach * u * dir], up = dir > 0 ? 1 : -1;
      pole.push([tube(THREE, low ? [q(0, 0), q(0.62, 0.14), q(1, 0.86)] : [q(0, 0), q(0.4, 0.045), q(0.7, 0.24), q(1, 0.86)], 0.055, 0.034, low ? 4 : 6), 1]);
      if (!low) pole.push([tube(THREE, [q(-0.18, 0), q(0.32, 0.17), q(0.84, 0.6)], 0.022, 0.018, 4), 1]);
      const z = reach * dir, tilt = Math.atan2(y1 - y0, reach) * -0.32 * up;
      const cap = low ? new THREE.BoxGeometry(0.26, 0.09, 0.66) : new THREE.SphereGeometry(1, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2); if (!low) cap.scale(0.15, 0.1, 0.37); cap.rotateX(tilt); pole.push([at(cap, 0, y1 + 0.02, z), 1]);
      const pan = new THREE.BoxGeometry(low ? 0.2 : 0.23, 0.035, low ? 0.5 : 0.58); pan.rotateX(tilt); head.push([at(pan, 0, y1 + (low ? -0.03 : 0.005), z), 1]);
    };
    arm(bend, h, 2.05, 1); if (double) arm(h * 0.57, h * 0.69, 1.45, -1);
  } else {
    pole.push([at(new THREE.CylinderGeometry(0.14, 0.17, 0.35, 8), 0, 0.175, 0), 1]);
    pole.push([at(new THREE.CylinderGeometry(0.045, 0.06, h, 6, 1, true), 0, h / 2, 0), 1]);
    pole.push([at(new THREE.CylinderGeometry(0.17, 0.17, 0.04, 8), 0, h + 0.02, 0), 1]);
    head.push([at(new THREE.CylinderGeometry(0.15, 0.12, 0.42, 8), 0, h + 0.25, 0), 1]);
    pole.push([at(new THREE.CylinderGeometry(0.03, 0.2, 0.14, 8, 1, true), 0, h + 0.53, 0), 1]);
  }
  return { pole, head };
}
