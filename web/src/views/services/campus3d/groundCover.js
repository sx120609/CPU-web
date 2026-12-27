// A small planting density map in site coordinates. Its channels record
// ginkgos, flowering cherries and general overhead cover, independently of
// the road and playing-field masks used for walking and picking.
export function canopyMap(T, trees, species, bounds, size) {
  const px = size / (bounds.x1 - bounds.x0), py = size / (bounds.z1 - bounds.z0);
  const cells = new Uint8Array(size * size * 4);
  for (const tree of trees) {
    const x = (tree.x - bounds.x0) * px - .5, y = (tree.z - bounds.z0) * py - .5;
    const r = species[tree.type].rx * tree.s;
    const channel = tree.type === 'ginkgo' ? 0 : tree.type === 'cherry' ? 1 : -1;
    const reach = Math.max(1.6, r * (channel >= 0 ? 2.4 : 1.35));
    const right = Math.min(size - 1, x + reach * px), bottom = Math.min(size - 1, y + reach * py);
    for (let j = Math.max(0, Math.ceil(y - reach * py)); j <= bottom; ++j) {
      for (let i = Math.max(0, Math.ceil(x - reach * px)); i <= right; ++i) {
        const d2 = ((i-x)/px) ** 2 + ((j-y)/py) ** 2;
        const k = 4 * (j * size + i);
        const shade = Math.max(0, 1 - d2 / (1.22 * r*r));
        cells[k+2] = Math.min(255, cells[k+2] + 200 * shade*shade);
        if (channel >= 0) {
          const cover = Math.max(0, 1 - d2 / (reach*reach));
          cells[k+channel] = Math.min(255, cells[k+channel] + 255 * cover*cover);
        }
      }
    }
  }
  const map = new T.DataTexture(cells, size, size);
  map.generateMipmaps = true;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.needsUpdate = true;
  return map;
}

// Four metres of leaf litter, with a little shadow cast under each fan.
// A separate repeat frequency and direction are used for spring petals.
export function litterTile(canvas, rand) {
  const n = canvas.width, g = canvas.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, n, n);
  for (let i = 0; i < 960; ++i) {
    const x = n*rand(), y = n*rand(), angle = rand() * Math.PI * 2;
    const size = n * (.011 + rand() * .014), light = Math.floor(107 + 148*rand());
    for (const dx of [-n,0,n]) for (const dy of [-n,0,n]) {
      if (x+dx < -28 || x+dx > n+28 || y+dy < -28 || y+dy > n+28) continue;
      g.save(); g.translate(x + dx,y + dy); g.rotate(angle); g.scale(size, size);
      g.beginPath(); g.moveTo(0, .26); g.lineTo(-.66, -.38);
      g.quadraticCurveTo(-.33, -.77, -.07, -.67);
      g.lineTo(0, -.5); g.lineTo(.06, -.67);
      g.quadraticCurveTo(.38, -.76, .76, -.35);
      g.closePath(); g.lineWidth = .19; g.strokeStyle = '#181818'; g.stroke();
      g.fillStyle = 'rgb(' + light + ',' + light + ',' + light + ')'; g.fill();
      g.restore();
    }
  }
  return canvas;
}

export const turfColour = /* glsl */`
  vec3 cover = texture2D(uCanopy, courtUv).rgb * courtBounds;
  float patches = texture2D(uDetail, vWP.xz * .0087).r;
  float dry = smoothstep(.24,.72, .65*patches + .35*broad);
  vec3 meadow = uGrass * (0.41 + 1.79*glum);
  meadow *= mix(vec3(.69,.82,.81), vec3(1.34,1.17,1.06), dry);
  meadow *= (1. + .91*(det-.50)*kk) * (1. - .36*cover.b);
  diffuseColor.rgb = mix(diffuseColor.rgb, meadow, gr * uGrassAmt);
`;

export const groundLitter = /* glsl */`
  if (uFall != 0. && dd < 55.) {
    bool gold = uFall > 0.;
    float density = gold ? cover.r : cover.g;
    vec2 uv = mat2(.8,.6,-.6,.8) * vWP.xz * (gold ? .26 : .55);
    float shape = texture2D(uLitter, uv).r;
    float point = texture2D(uLitter, (uv.yx+.51)*1.12).r;
    float a = max(shape,point * .89*smoothstep(.36,.96,density));
    vec3 leaf = gold ? mix(vec3(.27,.102,.006), vec3(.98,.76,.093),a)
                     : mix(vec3(.51,.19,.25),vec3(1.,.76,.81),a);
    float edge = smoothstep(.14,.38,a);
    float where = smoothstep(.16,.88, density + (.5-patches)*.42);
    float blend = where * (1.-smoothstep(15.,55.,dd)) * (1.-hardCourt) * (.26+.74*gr) * (gold ? .95 : .47);
    diffuseColor.rgb *= 1.-blend * .38 * smoothstep(.02,.08,a);
    diffuseColor.rgb = mix(diffuseColor.rgb,leaf, edge*blend);
  }
`;
