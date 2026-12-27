// Same two wave bands as the Cycles lake (ground.py), packed into RG and BA.
// A sum of integer wave vectors closes on both boundaries. Tabulating their
// phase keeps the initialisation cheap and avoids sending another asset.
import { skyRadiance } from './skyLight.js';

export function rippleMap(T, random) {
  const n = 128, s = new Float32Array(n * n * 4);
  const wave = Float32Array.from({ length: n }, (_, i) => Math.sin(i * 2 * Math.PI / n));
  function band(channel, size, min, max) {
    const wind = .7;
    for (let k = 0; k < 64; ++k) {
      const angle = random() * Math.PI;
      const r = size / (min * (max / min) ** random());
      const dx = Math.round(Math.cos(angle) * r), dy = Math.round(Math.sin(angle) * r);
      const amp = (.25 + .75 * Math.abs(Math.cos(angle - wind)) ** 1.5) / Math.hypot(dx, dy);
      const start = Math.floor(n * random());
      for (let y = 0, i = channel; y < n; ++y) {
        for (let x = 0; x < n; ++x, i += 4) {
          const a = wave[(start + x * dx + y * dy) & (n - 1)] * amp;
          s[i] += a * dx; s[i + 1] += a * dy;
        }
      }
    }
    let power = 0;
    for (let i = channel; i < s.length; i += 4) power += s[i] ** 2 + s[i + 1] ** 2;
    const gain = 42 * n / Math.sqrt(power);
    for (let i = channel; i < s.length; i += 4) { s[i] *= gain; s[i + 1] *= gain; }
  }
  band(0, 5, .12, .7);
  band(2, 31, .8, 3.6);
  const map = new T.DataTexture(Uint8ClampedArray.from(s, v => v + 127.5), n, n);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

export const lakeFragment = /* glsl */`
  uniform sampler2D normalSampler;
  uniform float time, uSnow;
  uniform vec3 sunColor, sunDirection, waterColor;
  varying vec4 worldPosition;
  #include <common>
  #include <fog_pars_fragment>
  #ifdef SKY_ONLY
    ${skyRadiance}
  #else
    uniform sampler2D mirrorSampler;
    uniform mat4 textureMatrix;
    varying vec4 mirrorCoord;
    #include <packing>
    #include <bsdfs>
    #include <lights_pars_begin>
    #include <shadowmap_pars_fragment>
    #include <shadowmask_pars_fragment>
  #endif

  vec2 lakeSlope(vec2 p, float breeze) {
    mat2 turnA = mat2(.62161,.78333,-.78333,.62161);
    mat2 turnB = mat2(.82534,-.56464,.56464,.82534);
    vec2 a = texture2D(normalSampler, (p - vec2(.321,.271)*time)/5.).rg;
    vec2 b = texture2D(normalSampler, (turnA*p + vec2(.3395,.020)*time)/7.7).rg;
    vec2 c = texture2D(normalSampler, (p - vec2(.594,.926)*time)/31.).ba;
    vec2 d = texture2D(normalSampler, (turnB*p + vec2(.874,-.215)*time)/47.).ba;
    vec4 amp = mix(vec4(.008,.006,.006,.004), vec4(.034,.026,.017,.012), breeze);
    return 6.07 * (amp.x * (a-.5) + amp.y * ((b-.5)*turnA)
                 + amp.z * (c-.5) + amp.w * ((d-.5)*turnB));
  }
  void main() {
    vec2 p = vec2(worldPosition.x, -worldPosition.z);
    vec3 eyeDir = normalize(cameraPosition - worldPosition.xyz);
    float still = step(worldPosition.y, .22);
    float breeze = .81 * smoothstep(.33, .75, texture2D(normalSampler, p/790. + time * .00091).b);
    vec2 slope = lakeSlope(p, breeze) * mix(1., .16, still) * (1.-.76*uSnow);
    vec3 N = normalize(vec3(-slope.x, 1., slope.y));
    vec3 ray = reflect(-eyeDir, N);
    float cosine = clamp(dot(N, eyeDir), 0., 1.);
    float rf0 = mix( 0.05, 0.42, still );
    float fresnel = rf0 + (1.-rf0) * pow(1.-cosine, 5.);
    #ifdef SKY_ONLY
      // Phones still see the time of day and the sun in moving water without
      // rendering the campus for a second time.
      vec3 horizon = mix(waterColor, uHorizon*.19, .38);
      vec3 reflected = mix(horizon, campusSky(ray), smoothstep(.015,.139,ray.y));
      float visibleSun = 1.;
    #else
      // Project the reflection ray into the actual mirror camera. In particular,
      // the ripples stay horizontal on the lake when the roller coaster banks.
      vec2 uv = mirrorCoord.xy / mirrorCoord.w;
      vec4 skyUV = textureMatrix * vec4(ray, 0.);
      vec2 bent = skyUV.xy / max(.1,skyUV.w);
      vec2 edge = min(uv,1.-uv);
      float roll = smoothstep(0., .055, min(edge.x,edge.y));
      vec2 delta = clamp(bent - uv, -.13, .13);
      vec3 reflected = texture2D(mirrorSampler, clamp(uv + delta*roll*.63, .002, .998)).rgb;
      float visibleSun = getShadowMask();
    #endif
    float light = dot(reflect(-sunDirection, N), eyeDir);
    float glint = pow(max(0.,light), 1400.) * (1.3 + breeze * 5.0);
    vec3 depth = mix(waterColor, waterColor*vec3(.56,.62,.56), still);
    vec3 lake = depth * (.83 + .34*breeze) * (.76 + .24*visibleSun);
    // A sheltered stone basin has a visible bed and a much softer echo.
    reflected = mix(reflected, mix(reflected,waterColor,.35),still);
    vec3 colour = mix(lake, reflected, fresnel) + sunColor * visibleSun * glint;
    gl_FragColor = vec4(colour, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

// Reuse the same time, slope texture and weather, even when adaptive quality
// disables the planar reflection mid-ride. The small gate pool has its own proxy.
export function skyWater(T, mirror, sky, snow) {
  mirror.uniforms.uSnow = snow;
  const { normalSampler, time, sunColor, sunDirection, waterColor } = mirror.uniforms;
  return new T.ShaderMaterial({
    uniforms: {
      ...T.UniformsUtils.clone(T.UniformsLib.fog),
      ...sky, normalSampler, time, sunColor, sunDirection, waterColor, uSnow: snow,
    },
    defines: { SKY_ONLY: 1 }, fog: true,
    vertexShader: `
      varying vec4 worldPosition;
      #include <fog_pars_vertex>
      void main() {
        worldPosition = modelMatrix * vec4(position, 1.);
        vec4 mvPosition = viewMatrix * worldPosition;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: lakeFragment,
  });
}
