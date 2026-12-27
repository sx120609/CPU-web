// What the lamps light up at night, without a single light source: one picture of the campus from above says how much lamp
// light arrives at every spot, and every surface adds it to its own colour (NIGHT_GLSL, patched in with the seasons). A pool
// under each street lamp, a strip before glazed fronts, a wash up a wall over its floodlights. Costs one texture read.
//
// Channels, each stored as a square root: r warm lamp light, g blue-white lamp light, b how high up it reaches (of TOP
// metres), a light thrown up walls. Night is the same everywhere: `uLamps` runs with the lit windows.
export const TOP = 14;

export const NIGHT_GLSL_HEAD = 'uniform sampler2D uLampMap; uniform vec4 uLampBox; uniform float uLamps;';
// P world position, N world normal; adds to totalEmissiveRadiance
export const NIGHT_GLSL = `
      if (uLamps > 0.0) {
        vec2 lq = (vSnP.xz - uLampBox.xy) * uLampBox.zw;
        vec4 lm = texture2D(uLampMap, lq); lm *= lm * step(0.0, min(min(lq.x, lq.y), min(1.0 - lq.x, 1.0 - lq.y)));
        vec3 ln = normalize(vSnN); float ly = max(vSnP.y, 0.0), lh = lm.b * ${TOP.toFixed(1)} + 0.01;
        float la = (0.62 + 0.38 * ln.y) * (1.0 - smoothstep(0.45 * lh, lh, ly));
        vec3 lc = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), diffuseColor.rgb, 0.55); // little colour is left at such brightness
        // Street lighting pools on the rough, darker asphalt and fades
        // towards the kerb. Keep roofs and the adjacent pale paths separate.
        float street = smoothstep(.62,.96,ln.y) * (1.-smoothstep(.8,3.2,ly))
                     * (1.-smoothstep(.04,.19,dot(lc,vec3(.3,.6,.1))));
        totalEmissiveRadiance += lc * uLamps * (la * (1.+2.15*street) * (vec3(1.0, 0.78, 0.51) * lm.r + vec3(0.72, 0.84, 1.0) * lm.g) + vec3(1.0, 0.80, 0.52) * lm.a * (1.0 - abs(ln.y)) * exp(-0.8 * ly) * 2.6);
      }`;

// box: [x0, z0, x1, z1] in metres; px: pixels per metre
export function createNightLight(box, px) {
  const [x0, z0] = box, W = Math.ceil((box[2] - x0) * px), H = Math.ceil((box[3] - z0) * px), A = new Float32Array(W * H * 4);
  // Light of strength k around the line from a to b, falling to nothing at r metres. `soft` is the height of the source: the
  // higher it hangs, the flatter the pool.
  function spread(a, b, { r = 12, k = 0.6, soft = 5, high = 6, cool = false, wall = false } = {}) {
    const ex = b[0] - a[0], ez = b[1] - a[1], l2 = ex * ex + ez * ez || 1, c = wall ? 3 : cool ? 1 : 0;
    const i0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - r - x0) * px)), i1 = Math.min(W - 1, Math.ceil((Math.max(a[0], b[0]) + r - x0) * px)), j0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - r - z0) * px)), j1 = Math.min(H - 1, Math.ceil((Math.max(a[1], b[1]) + r - z0) * px));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = x0 + (i + 0.5) / px, z = z0 + (j + 0.5) / px, t = Math.min(1, Math.max(0, ((x - a[0]) * ex + (z - a[1]) * ez) / l2)), d2 = ((x - a[0] - ex * t) ** 2 + (z - a[1] - ez * t) ** 2), q = d2 / (r * r); if (q >= 1) continue;
      const o = (j * W + i) * 4, v = k * (1 - q) ** 2 / (1 + d2 / (soft * soft));
      A[o + c] += v; if (!wall) A[o + 2] = Math.max(A[o + 2], high / TOP * Math.min(1, (1 - q) * 3));
    }
  }
  return {
    W, H, spread, pool: (x, z, o) => spread([x, z], [x, z], o),
    // eight bits a channel; warm and blue-white light share the brightness left to them where many pools meet
    pixels() { const P = new Uint8Array(A.length); for (let i = 0; i < A.length; i++) if (A[i]) P[i] = Math.round(255 * Math.sqrt(Math.min(1, i % 4 === 2 ? A[i] : 1 - Math.exp(-1.15 * A[i])))); return P; },
    box: [x0, z0, px / W, px / H],
  };
}

// Pool of a street lamp by the height of its head.
export const lampPool = (h) => (h > 8 ? { r: 24, k: 0.85, soft: 9, high: 10 } : h > 5 ? { r: 17, k: 0.8, soft: 6.2, high: 7.5 } : h === 4 ? { r: 17, k: 0.85, soft: 6.5, high: 5, cool: true } : h > 1.2 ? { r: 11, k: 0.6, soft: 4, high: 4.6 } : { r: 4.5, k: 0.5, soft: 1.6, high: 1.2 });
