// Buildings are collected per material key, and every key used to be a draw call of its own. Most of those materials differ
// only in colour and gloss: they are drawn together here, with both stored per vertex. One group per picture (or none),
// side, foot shading and share of sky light (userData.facade and .leaf, see tuneEnv). The meshes that come in stay as they are for picking and highlighting; their vertex arrays become
// views into the shared ones, so nothing is kept twice.
// userData.fill (0 to 1, in thirds): light thrown back by the ground onto walls and soffits that never see the sun.
const MAPS = ['normalMap', 'bumpMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap', 'aoMap', 'lightMap', 'displacementMap'];

export const isPlain = (m) => m.isMeshStandardMaterial && !m.isMeshPhysicalMaterial && !m.transparent && !m.alphaTest && !m.vertexColors && !m.flatShading && !m.emissive.getHex() && !Object.hasOwn(m, 'onBeforeCompile') && !MAPS.some((k) => m[k]);

// colour in rgb; a carries roughness and metalness in hundredths, the top bit of each byte the two bits of the fill
function tintMaterial(THREE, like, footShade) {
  const m = new THREE.MeshStandardMaterial({ map: like.map, side: like.side }); m.userData.facade = like.userData.facade; m.userData.leaf = like.userData.leaf;
  if (footShade) footShade(m);
  const prev = footShade ? m.onBeforeCompile : null;
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(m, sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aTint; varying vec3 vTint; varying vec3 vGloss;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTint = aTint.rgb; float tg = floor(aTint.a * 65535.0 + 0.5); vec2 tb = vec2(floor(tg / 256.0), mod(tg, 256.0)), tf = step(127.5, tb); vGloss = vec3((tb - tf * 128.0) * 0.01, (tf.x * 2.0 + tf.y) / 3.0);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTint; varying vec3 vGloss;')
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( vTint, opacity );')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vGloss.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vGloss.y;')
      .replace('#include <lights_fragment_end>', `#if NUM_HEMI_LIGHTS > 0
      irradiance += vGloss.z * (1.0 - 0.6 * max(0.0, inverseTransformDirection(normal, viewMatrix).y)) * dot(hemisphereLights[0].skyColor, vec3(0.3, 0.4, 0.3)) * vec3(2.2, 2.15, 2.0);
      #endif
      #include <lights_fragment_end>`);
  };
  m.customProgramCacheKey = () => (footShade ? 'tintFoot' : 'tint');
  return m;
}

// meshes: [Mesh]; keep(material) -> true for one that must stay by itself; shaded(material) -> footShade or null.
// Returns the meshes to draw, in the order of their first member.
export function mergePlain(THREE, meshes, { keep, shaded }) {
  const groups = new Map(), out = [];
  for (const mesh of meshes) {
    const m = mesh.material;
    if (!isPlain(m) || keep(m)) { out.push(mesh); continue; }
    const k = [m.map?.uuid || '', m.side, mesh.layers.mask, shaded(m) ? 1 : 0, !!m.userData.facade, !!m.userData.leaf].join('|'); let g = groups.get(k);
    if (!g) { groups.set(k, g = []); out.push(g); }
    g.push(mesh);
  }
  return out.map((g) => {
    if (g.isMesh) return g;
    if (g.length === 1 && !g[0].material.userData.fill) return g[0];
    let nv = 0, ni = 0; for (const { geometry: q } of g) { nv += q.attributes.position.count; ni += q.index.count; }
    const map = g[0].material.map, pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = map && new Float32Array(nv * 2), tint = new Uint16Array(nv * 4), idx = new (nv < 65536 ? Uint16Array : Uint32Array)(ni);
    let v = 0, i = 0;
    for (const { geometry: q, material: m } of g) {
      const n = q.attributes.position.count, X = q.index.array, c = m.color, t = [c.r, c.g, c.b].map((x) => Math.round(x * 65535)); const f = Math.round((m.userData.fill || 0) * 3); t.push((Math.round(m.roughness * 100) + (f & 2) * 64) * 256 + Math.round(m.metalness * 100) + (f & 1) * 128);
      for (const [k, a, s] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2]]) {
        if (!a) continue;
        a.set(q.attributes[k].array, v * s); q.setAttribute(k, new THREE.BufferAttribute(a.subarray(v * s, (v + n) * s), s));
      }
      for (let k = 0; k < n; k++) tint.set(t, (v + k) * 4);
      for (let k = 0; k < X.length; k++) idx[i + k] = X[k] + v;
      v += n; i += X.length;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); if (uv) geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('aTint', new THREE.BufferAttribute(tint, 4, true)); geo.setIndex(new THREE.BufferAttribute(idx, 1)); geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, tintMaterial(THREE, g[0].material, shaded(g[0].material)));
    mesh.castShadow = g[0].castShadow; mesh.receiveShadow = true; mesh.layers.mask = g[0].layers.mask; mesh.name = 'plain';
    mesh.userData.owner = new Int32Array(0); /* rays go to the meshes that came in */ return mesh;
  });
}

// Lettering: every sign is a picture on a plane of its own. Packed on shared pages they take one draw call a page.
// Gloss, night glow and `own` (enamel that stays bright in the shade) differ from sign to sign and go into the vertices; NIGHT drives the whole page (k 1.2 as before).
export function mergeSigns(THREE, group, { mkCanvas, canvasTex, nightMats }, W = 2048, maxH = 2048, pad = 6) {
  const list = group.children.filter((m) => m.isMesh), pics = [...new Set(list.map((m) => m.material.map.image))].sort((a, b) => b.height - a.height), pages = [], at = new Map();
  let page = null, x = 0, y = 0, row = 0;
  for (const p of pics) {
    const w = p.width, h = p.height;
    if (page && x + w + pad > W) { x = 0; y += row; row = 0; }
    if (!page || y + h + pad > maxH) { pages.push(page = { h: 0, pics: [] }); x = y = row = 0; }
    at.set(p, [page, x, y]); page.pics.push([p, x, y]); x += w + pad; row = Math.max(row, h + pad); page.h = Math.max(page.h, y + h + pad);
  }
  for (const pg of pages) {
    const c = mkCanvas(W, pg.h), g = c.getContext('2d'); for (const [p, px, py] of pg.pics) g.drawImage(p, px, py);
    const mine = list.filter((m) => at.get(m.material.map.image)[0] === pg), n = mine.length, pos = new Float32Array(n * 12), nor = new Float32Array(n * 12), uv = new Float32Array(n * 8), gloss = new Uint8Array(n * 12), glow = new Float32Array(n * 12), idx = [];
    const v = new THREE.Vector3();
    mine.forEach((m, k) => {
      m.updateMatrix(); const G = m.geometry.attributes, q = m.material, [, px, py] = at.get(q.map.image), w = q.map.image.width, h = q.map.image.height, lit = (nightMats.find((e) => e.m === q)?.k || 0) / 1.2;
      for (let i = 0; i < 4; i++) {
        v.fromBufferAttribute(G.position, i).applyMatrix4(m.matrix).toArray(pos, k * 12 + i * 3); v.fromBufferAttribute(G.normal, i).transformDirection(m.matrix).toArray(nor, k * 12 + i * 3);
        uv[k * 8 + i * 2] = (px + G.uv.getX(i) * w) / W; uv[k * 8 + i * 2 + 1] = 1 - (py + (1 - G.uv.getY(i)) * h) / pg.h;
        gloss[k * 12 + i * 3] = q.roughness * 255; gloss[k * 12 + i * 3 + 1] = q.metalness * 255; gloss[k * 12 + i * 3 + 2] = (q.userData.own || 0) * 255; [q.emissive.r, q.emissive.g, q.emissive.b].forEach((c2, j) => { glow[k * 12 + i * 3 + j] = c2 * lit; });
      }
      for (const i of m.geometry.index.array) idx.push(k * 4 + i);
      const e = nightMats.findIndex((r) => r.m === q); if (e >= 0) nightMats.splice(e, 1);
      group.remove(m); m.geometry.dispose(); q.map.dispose(); q.dispose();
    });
    const t = canvasTex(c, true, false), geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('aGloss', new THREE.BufferAttribute(gloss, 3, true)); geo.setAttribute('aGlow', new THREE.BufferAttribute(glow, 3)); geo.setIndex(idx); geo.computeBoundingSphere();
    const m = new THREE.MeshStandardMaterial({ map: t, transparent: true, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aGloss; attribute vec3 aGlow; varying vec3 vGloss; varying vec3 vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGloss = aGloss; vGlow = aGlow;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGloss; varying vec3 vGlow;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vGloss.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vGloss.y;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance = totalEmissiveRadiance * vGlow + diffuseColor.rgb * vGloss.z;');
    };
    m.customProgramCacheKey = () => 'signs';
    nightMats.push({ m, k: 1.2 }); const mesh = new THREE.Mesh(geo, m); mesh.name = 'signs'; group.add(mesh);
  }
}
