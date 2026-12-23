// Walls of white panel bands and flat window strips, floor over floor: 学院实验楼 (r14), 成药性评价中心 (t24, t26) and
// 临床中心 are all built this way. A strip is set back behind the panels, with a lip on the sill and a fin over the head;
// mullions, transom and blinds are in one texture per kind of glass; roomLights() in app.js picks the rooms that are lit.

const PANEL = 'rw:panel', TILE = [4.8, 2.4];

export function createRibbonWall(ctx) {
  const { MAT, THREE, plainMat, mkCanvas, canvasTex, mulberry, seedOf, buf, recWall, pArea, nightMats, roomLights = (m) => m, low } = ctx;

  let panelTex = null; // one picture for every colour, so that they can be drawn together
  const panelMat = (color) => {
    const key = `${PANEL}${color}`; if (!MAT[key]) MAT[key] = plainMat(color, { map: panelTex ||= drawPanel(), roughness: 0.62 }); return key;
  };
  const drawPanel = () => {
    const s = low ? 1 : 2, c = mkCanvas(256 * s, 128 * s), g = c.getContext('2d'), rn = mulberry(seedOf('ribbon panel')); g.scale(s, s);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const v = 246 + rn() * 9 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(i * 64, j * 32, 64, 32); }
    for (let i = 0; i < 46; i++) { g.fillStyle = `rgba(80,84,84,${rn() * 0.035})`; g.fillRect(rn() * 254, rn() * 90, 1 + rn() * 2, 10 + rn() * 34); }
    g.fillStyle = 'rgba(143,153,156,.3)'; for (let i = 0; i < 4; i++) { g.fillRect(i * 64, 0, 1, 128); g.fillRect(0, i * 32, 256, 1); }
    return canvasTex(c);
  };
  // Eight bays by two storeys, `h` metres of glass high; walls with a ground floor of 'bays' have its windows in a third row.
  const glassMat = ({ glass, mull, bw, transom, lit, blank, blankColor, slit, pale, ground }, h) => {
    const key = `rw:glass:${glass.join()}${mull}${bw}${transom}${lit}${blank}${blankColor}${slit ? `s${slit}` : ''}${pale ? `p${pale}` : ''}`, rows = ground === 'bays' ? 3 : 2; if (MAT[key]) return key;
    const s = low ? 0.5 : 1, c = mkCanvas(512 * s, 128 * rows * s), e = mkCanvas(256, 64 * rows), g = c.getContext('2d'), n = e.getContext('2d'), rn = mulberry(seedOf(key)), px = 64 / bw, py = 128 / h; g.scale(s, s); n.scale(0.5, 0.5);
    n.fillStyle = '#000'; n.fillRect(0, 0, 512, 128 * rows);
    const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), dim = (hex, k) => `rgb(${rgb(hex).map((v) => Math.min(255, v * k) | 0)})`;
    for (let f = 0; f < 2; f++) {
      for (let b = 0; b < 8; b++) {
        const x = b * 64, y = f * 128, solid = blank && (Array.isArray(blank) ? blank.includes(b) : b % blank === blank - 1);
        if (solid) { g.fillStyle = blankColor; g.fillRect(x, y, 64, 128); continue; }
        const k = 0.94 + rn() * 0.12, tone = pale && (b === 2 || b === 4) ? [pale, pale] : glass, gr = g.createLinearGradient(0, y, 0, y + 128); gr.addColorStop(0, dim(tone[1], k)); gr.addColorStop(1, dim(tone[0], k)); g.fillStyle = gr; g.fillRect(x, y, 64, 128);
        const blind = rn() < 0.13; if (blind) { g.fillStyle = 'rgba(212,214,208,.62)'; g.fillRect(x, y, 64, 128 * (0.22 + rn() * 0.2)); }
        if (lit) { n.globalAlpha = 0.72 + rn() * 0.28; n.fillStyle = '#fff'; n.fillRect(x, y, 64, 128); n.globalAlpha = 1; if (blind) { n.fillStyle = 'rgba(0,0,0,.45)'; n.fillRect(x, y, 64, 40); } }
        // a recessed strip lies in the shade of the band above it
        const sh = g.createLinearGradient(0, y, 0, y + 0.45 * py); sh.addColorStop(0, slit ? 'rgba(8,12,16,.3)' : 'rgba(8,12,16,.5)'); sh.addColorStop(1, 'rgba(8,12,16,0)'); g.fillStyle = sh; g.fillRect(x, y, 64, 0.45 * py);
        for (const [q, w, v, t] of [[g, Math.max(2.2, 0.05 * px), Math.max(1.8, 0.05 * py), Math.max(2, 0.12 * py)]]) {
          q.fillStyle = mull; q.fillRect(x - w / 2, y, w, 128); q.fillRect(x + 64 - w / 2, y, w, 128); q.fillRect(x, y + 128 - v, 64, v); q.fillRect(x, y, 64, v); if (transom) q.fillRect(x, y + 128 * transom - t / 2, 64, t);
        }
        if (slit) { // the low row over the blade: some of its panes are louvres; the blade hides its lower frame
          if (b > 5) { g.fillStyle = '#3b3539'; g.fillRect(x + 2, y + 2, 60, slit * py - 2); n.fillStyle = '#000'; n.fillRect(x, y, 64, slit * py); }
          g.fillStyle = mull; g.fillRect(x, y + slit * py - 0.06 * py, 64, 0.12 * py); n.fillStyle = '#000'; n.fillRect(x, y + (slit - 0.06) * py, 64, 0.12 * py);
        }
        n.fillStyle = '#000'; n.fillRect(x - 1.5, y, 3, 128); if (transom) n.fillRect(x, y + 128 * transom - 3, 64, 6);
      }
    }
    if (rows > 2) for (let b = 0; b < 8; b++) { // windows of the ground floor: dark frames, a top light, neutral glass, a louvre here and there
      const x = b * 64, y = 256, k = 0.9 + rn() * 0.2, louvre = b === 5, gr = g.createLinearGradient(0, y, 0, y + 128); gr.addColorStop(0, dim('#93a5a6', k)); gr.addColorStop(0.36, dim('#74888b', k)); gr.addColorStop(1, dim('#4c5c60', k)); g.fillStyle = gr; g.fillRect(x, y, 64, 128);
      if (louvre) { g.fillStyle = '#4a4f52'; g.fillRect(x, y, 64, 44); g.fillStyle = '#2b2f31'; for (let q = 4; q < 44; q += 6) g.fillRect(x, y + q, 64, 2.5); }
      if (lit) { n.globalAlpha = 0.72 + rn() * 0.28; n.fillStyle = '#fff'; n.fillRect(x, y + (louvre ? 46 : 0), 64, 128); n.globalAlpha = 1; }
      for (const [q, v] of [[g, mull], [n, '#000']]) { q.fillStyle = v; q.fillRect(x, y, 4, 128); q.fillRect(x + 60, y, 4, 128); q.fillRect(x, y, 64, 4); q.fillRect(x, y + 124, 64, 4); q.fillRect(x, y + 42, 64, 5); }
    }
    const m = MAT[key] = new THREE.MeshStandardMaterial({ map: canvasTex(c), roughness: 0.26, metalness: 0.12, emissive: 0xffffff, emissiveIntensity: 0 });
    m.userData.nightMap = canvasTex(e); m.userData.facade = true; roomLights(m, lit, 0.25, bw < 2 ? 4 : 2, rows); nightMats.push({ m, k: 1.2 }); return key;
  };
  // A closed ground floor: panels with groups of three tall slits, 12 m to the tile.
  const groundMat = (color, h) => {
    const key = `rw:ground${color}`; if (MAT[key]) return key;
    const s = low ? 0.5 : 1, c = mkCanvas(1024 * s, 256 * s), e = mkCanvas(256, 64), g = c.getContext('2d'), n = e.getContext('2d'), px = 1024 / 12, py = 256 / h, rn = mulberry(seedOf(key)); g.scale(s, s); n.scale(0.25, 0.25);
    n.fillStyle = '#000'; n.fillRect(0, 0, 1024, 256); g.fillStyle = '#fbfbfa'; g.fillRect(0, 0, 1024, 256);
    g.fillStyle = 'rgba(143,153,156,.36)'; for (let x = 0; x < 12; x += 1.2) g.fillRect(x * px, 0, 1.6, 256); for (let y = 0; y < h; y += 0.6) g.fillRect(0, y * py, 1024, 1.4);
    for (let b = 0; b < 2; b++) for (let k = 0; k < 3; k++) {
      const x = (1.5 + b * 6 + k * 1.15) * px, y = 0.75 * py, w = 0.82 * px, t = 2.35 * py; g.fillStyle = '#a7adae'; g.fillRect(x - 3, y - 3, w + 6, t + 6);
      const gr = g.createLinearGradient(0, y, 0, y + t); gr.addColorStop(0, '#465661'); gr.addColorStop(1, '#27323b'); g.fillStyle = gr; g.fillRect(x, y, w, t); g.fillStyle = 'rgba(8,12,16,.4)'; g.fillRect(x, y, w, 0.2 * py); g.fillStyle = '#9ba4a7'; g.fillRect(x, y + t * 0.3, w, 2.4);
      if (b) { n.fillStyle = '#ffe9b0'; n.globalAlpha = 0.6 + rn() * 0.4; n.fillRect(x, y, w, t); n.globalAlpha = 1; }
    }
    const m = MAT[key] = plainMat(color, { map: canvasTex(c), roughness: 0.62, emissive: 0xffffff, emissiveIntensity: 0 }); m.userData.nightMap = canvasTex(e); m.userData.rooms = true; nightMats.push({ m, k: 1 }); return key;
  };

  // Mitred copy of a line `d` metres to the outside.
  const shift = (p, d, closed, s) => p.map((b, i) => {
    const a = closed || i ? p[(i - 1 + p.length) % p.length] : null, c = closed || i < p.length - 1 ? p[(i + 1) % p.length] : null, N = (q, r) => { const l = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1; return [(r[1] - q[1]) / l * s, -(r[0] - q[0]) / l * s]; };
    const n = a && N(a, b), m = c && N(b, c), u = n || m, v = m || n, x = u[0] + v[0], z = u[1] + v[1], l = Math.hypot(x, z) || 1, k = d / Math.max(0.4, (x * u[0] + z * u[1]) / l);
    return [b[0] + x / l * k, b[1] + z / l * k];
  });
  // Put two points into a ring; returns their places in the new ring and the ring.
  const cutRing = (p, pts) => {
    let q = p.slice();
    const put = (c) => {
      let best = [1e9]; q.forEach((a, i) => { const b = q[(i + 1) % q.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((c[0] - a[0]) * dx + (c[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))), e = [a[0] + dx * t, a[1] + dz * t], d = Math.hypot(c[0] - e[0], c[1] - e[1]); if (d < best[0]) best = [d, i, e]; });
      q.splice(best[1] + 1, 0, best[2]); return best[2];
    };
    const [a, b] = pts.map(put); return [q.indexOf(a), q.indexOf(b), q];
  };
  // Round the outer corners of a ring; inner corners stay sharp.
  const rounded = (p, r) => {
    const A = Math.sign(pArea(p));
    return p.flatMap((b, i) => {
      const a = p[(i + p.length - 1) % p.length], c = p[(i + 1) % p.length], ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1], l = Math.hypot(ux, uz), n = Math.hypot(vx, vz);
      const turn = (ux * vz - uz * vx) / (l * n) * A; if (turn < 0.2 || l < 2 || n < 2) return [b];
      const d = Math.min(r, l * 0.45, n * 0.45), q = [b[0] - ux / l * d, b[1] - uz / l * d], e = [b[0] + vx / n * d, b[1] + vz / n * d], N = low ? 3 : 6;
      return Array.from({ length: N + 1 }, (_, k) => { const t = k / N, s = 1 - t; return [s * s * q[0] + 2 * s * t * b[0] + t * t * e[0], s * s * q[1] + 2 * s * t * b[1] + t * t * e[1]]; });
    });
  };

  // line      open line, walked with the outside on the left hand as in corrections/xueyuan.js (side: -1 for the other
  //           hand), or a ring with closed: true
  // y0        foot of the wall, `floors` storeys of `fh` metres above it
  // sill/head panel height above and below each floor level; the glass is what is left between them
  // recess, fin, lip   how far the glass lies back, the fin over it and the sill lip stand out;
  //           finDrop hangs the fin below the head as a free rail; blade: metres a pair of sunshade blades stands out, one
  //           under the band (crown: false leaves it out) and one `slit` metres lower with a low row of panes between them;
  //           they take the place of the fin
  // under     [colour, height] of another panel colour directly over the window heads
  // glass     [bottom, top] colours; bw bay width; transom 0-1 from the top or 0; lit share of rooms at night;
  //           blank: n turns every n-th bay into a panel of blankColor, or a list picks among the eight bays of the picture; pale: colour of single back-painted panes
  // ground    'ribbon' like the others, 'solid' (panels with slit windows), 'open' (nothing drawn, a soffit above), 'glass' or
  //           'bays': windows in groups, set back between piers, by bays { unit, pier, n, w, gap, sill, h, head, depth }
  // doors     [{ at: [x, z], w, depth, blank }] recesses in the piers of 'bays' up to their head: open at the back, for the caller
  //           to fill, or blank with a closed back wall; `alone` on one of them leaves the windows out of that wall
  // gap       [from, to] two points on a ring: between them, going round it, only the ground floor and the parapet are drawn
  // band      metres of plain panel above the last floor level: the parapet, whose inner face starts at roofY
  // round     radius for the outer corners of a ring
  // Returns { line, inner, top }: the outline really drawn (roof and soffit must use it) and the glass line.
  return function ribbonWall(line, y0, floors, opt = {}) {
    const o = { closed: false, side: 1, fh: 4.2, sill: 1, head: 0.75, recess: 0.3, fin: 0.16, finDrop: 0, lip: 0.1, bw: 1.4, transom: 0.36, glass: ['#293642', '#596974'], mull: '#aeb9bd', lit: 0.3, blank: 0, blankColor: '#8f9599', pale: '', slit: 0, blade: 0, crown: true, under: null, panel: '#dcdfde', ground: 'ribbon', band: 1.1, wall: 0.4, round: 0, hit: true, ...opt };
    let p = line; if (o.closed && o.round) p = rounded(p, o.round);
    let open = () => false; if (o.gap) { const [a, b, q] = cutRing(p, o.gap); p = q; open = (i) => (a < b ? i >= a && i < b : i >= a || i < b); }
    const s = o.closed ? (pArea(p) > 0 ? 1 : -1) : o.side, n = p.length, m = o.closed ? n : n - 1, next = (i) => (i + 1) % n;
    const cum = [0]; for (let i = 0; i < m; i++) cum.push(cum[i] + Math.hypot(p[next(i)][0] - p[i][0], p[next(i)][1] - p[i][1]));
    const total = cum[m], scale = (unit) => Math.max(1, Math.round(total / unit)) / total; // whole bays along the wall, so a ring closes on a mullion
    const inner = shift(p, -o.recess, o.closed, s), top = y0 + floors * o.fh + o.band, roofY = o.roofY ?? y0 + floors * o.fh;
    const nrm = Array.from({ length: m }, (_, i) => { const a = p[i], b = p[next(i)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l * s, -(b[0] - a[0]) / l * s]; });
    const area = (a, b, c) => Math.hypot((b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
    const quad = (B, a, b, c, d, nx, ny, nz) => { if (area(a, b, c) > 1e-5 && area(a, c, d) > 1e-5) B.quadO(a, b, c, d, nx, ny, nz); };
    let upper = false; // drawing something the gap leaves out
    const strip = (key, q, ya, yb, U, va, vb, back = 1, u0 = 0) => { const B = buf(key); for (let i = 0; i < m; i++) { if (upper && open(i)) continue; const a = q[i], b = q[next(i)]; quad(B, [a[0], ya, a[1], cum[i] * U + u0, va], [b[0], ya, b[1], cum[i + 1] * U + u0, va], [b[0], yb, b[1], cum[i + 1] * U + u0, vb], [a[0], yb, a[1], cum[i] * U + u0, vb], nrm[i][0] * back, 0, nrm[i][1] * back); } };
    const ledge = (key, q, r, y, up) => { const B = buf(key); for (let i = 0; i < m; i++) { if (upper && open(i)) continue; const a = q[i], b = q[next(i)], c = r[next(i)], d = r[i]; quad(B, [a[0], y, a[1], cum[i] / 4.8, 0], [b[0], y, b[1], cum[i + 1] / 4.8, 0], [c[0], y, c[1], cum[i + 1] / 4.8, 0.05], [d[0], y, d[1], cum[i] / 4.8, 0.05], 0, up, 0); } };
    const panel = panelMat(o.panel), glassKey = (h) => glassMat(o, h), course = (key, ya, yb) => { if (yb - ya > 0.02) strip(key, p, ya, yb, 1 / TILE[0], ya / TILE[1], yb / TILE[1]); };
    const band = (ya, yb, head = false) => { const h = head && o.under ? Math.min(o.under[1], yb - ya) : 0; if (h) course(panelMat(o.under[0]), ya, ya + h); course(panel, ya + h, yb); };
    const lipLine = !low && o.lip > 0 && shift(p, o.lip, o.closed, s), finLine = !low && !o.blade && o.fin > 0 && shift(p, o.fin, o.closed, s), bladeLine = o.blade > 0 && shift(p, o.blade, o.closed, s);
    const ends = (ya, yb) => { if (o.closed) return; const B = buf(panel); for (const [i, k] of [[0, 0], [n - 1, m - 1]]) { const a = p[i], b = inner[i], dx = nrm[k][1] * (i ? 1 : -1), dz = -nrm[k][0] * (i ? 1 : -1); for (const g of [1, -1]) quad(B, [a[0], ya, a[1], 0, 0], [b[0], ya, b[1], 0.06, 0], [b[0], yb, b[1], 0.06, 0.5], [a[0], yb, a[1], 0, 0.5], dx * g, 0, dz * g); } };

    // ends of the blades beside a gap or at the ends of an open line
    const bladeEnds = (r, ya, yb) => { const B = buf(panel); for (let i = 0; i < m; i++) { if (open(i)) continue; for (const [k, j, d] of [[i, (i - 1 + m) % m, -1], [next(i), next(i), 1]]) { if (o.closed ? !open(j) : d < 0 ? i > 0 : i < m - 1) continue; const a = bladeLine[k], b = r[k], N = nrm[i]; quad(B, [a[0], ya, a[1], 0, 0], [b[0], ya, b[1], 0.1, 0], [b[0], yb, b[1], 0.1, 0.05], [a[0], yb, a[1], 0, 0.05], -N[1] * s * d, 0, N[0] * s * d); } } };
    // Ground floor of piers with groups of windows set back between them.
    const groundBays = (ya, yb) => {
      const q = { unit: 6.2, pier: 1.6, n: 3, w: 1, gap: 0.4, sill: 1.2, h: 2.45, head: 4, depth: 0.45, ...o.bays }, B = buf(panel), G = buf(glassKey(o.fh - o.sill - o.head)), yh = ya + q.head;
      for (let i = 0; i < m; i++) {
        const a = p[i], b = p[next(i)], L = Math.hypot(b[0] - a[0], b[1] - a[1]), N = nrm[i]; if (L < 0.01) continue; const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
        const V = (t, y, d = 0) => [a[0] + ux * t - N[0] * d, y, a[1] + uz * t - N[1] * d, (cum[i] + t) / TILE[0], y / TILE[1]], face = (t0, t1, y0, y1, d = 0) => quad(B, V(t0, y0, d), V(t1, y0, d), V(t1, y1, d), V(t0, y1, d), N[0], 0, N[1]);
        const niche = (t0, t1, y0, d) => { for (const [t, g] of [[t0, 1], [t1, -1]]) quad(B, V(t, y0), [...V(t, y0, d).slice(0, 3), (cum[i] + t + d) / TILE[0], y0 / TILE[1]], [...V(t, yh, d).slice(0, 3), (cum[i] + t + d) / TILE[0], yh / TILE[1]], V(t, yh), ux * g, 0, uz * g); quad(B, V(t0, yh), V(t1, yh), V(t1, yh, d), V(t0, yh, d), 0, -1, 0); };
        const doors = (o.doors || []).map((D) => ({ ...D, t: (D.at[0] - a[0]) * ux + (D.at[1] - a[1]) * uz, off: Math.abs((D.at[0] - a[0]) * N[0] + (D.at[1] - a[1]) * N[1]) })).filter((D) => D.off < 1 && D.t > D.w / 2 && D.t < L - D.w / 2).sort((c, d) => c.t - d.t), W = q.n * q.w + (q.n + 1) * q.gap;
        let at = 0; const runs = [];
        for (const D of doors) { const t0 = D.t - D.w / 2, t1 = D.t + D.w / 2; niche(t0, t1, ya, D.depth); if (D.blank) face(t0, t1, ya, yh, D.depth); runs.push([at, t0]); at = t1; }
        runs.push([at, L]);
        for (const [r0, r1] of runs) {
          const free = r1 - r0, n = doors.some((D) => D.alone) ? 0 : Math.floor((free - q.pier) / q.unit + 0.35 * (free > W + q.pier));
          if (n < 1 || (W + q.pier * 0.6) * n > free) { face(r0, r1, ya, yh); continue; }
          const step = free / n; at = r0;
          for (let k = 0; k < n; k++) {
            const c = r0 + step * (k + 0.5), half = Math.min(step - q.pier, W + 1) / 2, t0 = c - half, t1 = c + half, d = q.depth, y0 = ya + q.sill, y1 = y0 + q.h; face(at, t0, ya, yh); at = t1;
            niche(t0, t1, ya, d); face(t0, t1, ya, y0, d); face(t0, t1, y1, yh, d);
            let x = c - W / 2 + q.gap, last = t0; for (let w = 0; w < q.n; w++, x += q.w + q.gap) { face(last, x, y0, y1, d); const u = (k * 3 + w + i * 5) % 8 / 8, P = (t, y, e, v) => [...V(t, y, d + 0.06).slice(0, 3), e, v]; quad(G, P(x, y0, u, 0.002), P(x + q.w, y0, u + 0.125, 0.002), P(x + q.w, y1, u + 0.125, 0.331), P(x, y1, u, 0.331), N[0], 0, N[1]); last = x + q.w; }
            face(last, t1, y0, y1, d);
          }
          face(at, r1, ya, yh);
        }
      }
      course(panel, yh, yb);
    };

    const start = Math.abs(Math.round(p[0][0] * 7.3) * 31 + Math.round(p[0][1] * 5.7) * 17 + Math.round(y0)) % 61; // rooms are lit by bay number, so every wall begins at another
    let from = y0;
    for (let f = 0; f < floors; f++) {
      const y = y0 + f * o.fh, next1 = y + o.fh;
      if (!f && o.ground === 'solid') { strip(groundMat(o.panel, o.fh), p, y, next1 - o.head, scale(12), 0, 1 - o.head / o.fh); from = next1 - o.head; continue; }
      if (!f && o.ground === 'bays') { groundBays(y, next1); from = next1; continue; }
      if (!f && o.ground === 'open') { from = next1 - o.head; ledge(panel, p, inner, from + 0.06, -1); continue; } // off the level of the soffit, or separateCoplanar() sets it far below the band
      const sill = !f && o.ground === 'glass' ? y + 0.25 : y + o.sill, head = next1 - o.head;
      upper = f > 0; band(from, sill, f > 0); ledge(panel, p, inner, sill, 1); if (!bladeLine || !o.crown) ledge(panel, p, inner, head, -1); ends(sill, head);
      strip(glassKey(head - sill), inner, sill, head, scale(o.bw * 8), ...(o.ground === 'bays' ? [(1 + f % 2) / 3 + 0.003, (2 + f % 2) / 3 - 0.003] : [f / 2 + 0.004, f / 2 + 0.496]), 1, start);
      if (lipLine) { ledge(panel, lipLine, p, sill, 1); strip(panel, lipLine, sill - 0.07, sill, 1 / TILE[0], 0.01, 0.03); ledge(panel, lipLine, p, sill - 0.07, -1); }
      if (finLine) { const g = head - o.finDrop, r = o.finDrop ? inner : p; ledge(panel, finLine, r, g + 0.07, 1); strip(panel, finLine, g, g + 0.07, 1 / TILE[0], 0.01, 0.03); ledge(panel, finLine, r, g, -1); }
      if (bladeLine) for (const [g, r, t] of [[head - 0.02, p, 0.12], [head - o.slit - 0.12, inner, 0.12]].slice(o.crown ? 0 : 1)) { if (!low || r === inner) ledge(panel, bladeLine, r, g + t, 1); strip(panel, bladeLine, g, g + t, 1 / TILE[0], 0.01, 0.05); ledge(panel, bladeLine, inner, g, -1); bladeEnds(r, g, g + t); }
      upper = false; from = head;
    }
    band(from, top, true);
    // parapet: coping and inner face
    const back = shift(p, -o.wall, o.closed, s); ledge(panel, p, back, top, 1); if (top - roofY > 0.05) strip(panel, back, roofY, top, 1 / TILE[0], roofY / TILE[1], top / TILE[1], -1);
    if (o.hit) for (let i = 0; i < m; i++) recWall(...p[i], ...p[next(i)], o.ground === 'open' ? y0 + o.fh - o.head : y0, top);
    return { line: p, inner, top };
  };
}
