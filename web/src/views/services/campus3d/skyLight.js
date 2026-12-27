// Lighting for the campus, in linear sRGB. The Blender volume is baked once.
// Its opacity and incident light travel together, but the tint, the sun and
// the light received by buildings follow the clock in the browser.
import { cloudField } from './cloudField.js';

const skyVertex = /* glsl */`
  varying vec3 skyRay;
  void main() {
    skyRay = position;
    vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
    gl_Position = p.xyww;
  }
`;

// +Z is south. North is the middle column of the Cycles equirectangular bake.
// R = 1 - transmittance. G stores the square-root of scattering times coverage,
// B carries the separate, thinner veil. Texture coordinates cover 0–45°.
export const skyRadiance = /* glsl */`
  uniform sampler2D uField;
  uniform vec3 sunPosition, uZenith, uHorizon, uDomeBase, uDomeRim, uSolar, uAureole;
  uniform vec4 uSkyState;
  uniform float uSunGlow, uHaze;
  vec3 campusSky(vec3 ray) {
    float mu = dot(ray, sunPosition), up = max(0., ray.y);
    float sun = max(mu, 0.);
    float height = pow(up, .76);
    float skyMix = 1. - exp(-3.75 * height);
    vec3 air = mix(uHorizon, uZenith, skyMix);
    vec2 flatRay = ray.xz / max(.001, length(ray.xz));
    float toward = .5 + .5 * dot(flatRay, normalize(sunPosition.xz + .0001));
    air += uAureole * (pow(max(toward, .001), 4.) * exp(-up*6.) + pow(sun, 16.)*.55);
    air += uSolar * (.27*pow(sun, 60.) + .065*pow(sun, 9.) + .6*pow(sun, 510.));
    // Below the skyline the lighting probe receives a dim, neutral ground bounce.
    if (ray.y < 0.) {
      air = mix(air, uHorizon * vec3(.17, .166, .15), smoothstep(-.02, .2, -ray.y));
    } else {
      float azimuth = atan(ray.x, -ray.z + 1e-7) * .15915494 + .5 + uSkyState.x;
      float elevation = asin(min(up,.999999)) * 1.47;
      vec3 field = texture2D(uField, vec2(azimuth, clamp(elevation, .001, .999))).rgb;
      float cirrus = max(0., field.b - .53 * field.r) * 2.13;
      cirrus *= smoothstep(.03,.3, up) * (1.-smoothstep(.79,.997,elevation));
      float opacity = pow(field.r, .88);
      float scattering = max(0., field.g - .12*field.r) / (.88*max(field.r,.09));
      float light = smoothstep(.28,.86,scattering);
      float cloudAir = exp(-uHaze/max(.018, up)) * smoothstep(.027,.105,up);
      float through = 1. - .96*smoothstep(.93,.998,mu)*uSunGlow;
      opacity *= (1. - smoothstep(.93,1.,elevation))*cloudAir*uSkyState.y*through;
      vec3 rim = mix(uDomeBase, uDomeRim, light);
      rim += uSolar * pow(sun,32.) * (.33+.6*light);
      air = mix(air, uDomeRim, cirrus * uSkyState.z);
      air = mix(air, rim, opacity);
      float disc = smoothstep(.999952,.999988,mu);
      air += uSolar * (disc*8. + pow(sun, 3800.)*1.4);
    }
    return air;
  }
`;
const skyFragment = /* glsl */`
  varying vec3 skyRay;
  ${skyRadiance}
  void main() {
    gl_FragColor = vec4(campusSky(normalize(skyRay)), 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createCampusSky(T) {
  const field = new T.Texture();
  field.wrapS = T.RepeatWrapping;
  // No mip selection across the azimuth seam. The optical data covers roughly
  // one pixel per 5 arc minutes and is viewed from inside the dome.
  field.generateMipmaps = false;
  field.minFilter = field.magFilter = T.LinearFilter;
  field.colorSpace = T.NoColorSpace;
  const tone = () => ({ value: new T.Color() });
  const u = {
    uField: { value: field }, sunPosition: { value: new T.Vector3() },
    uZenith: tone(), uHorizon: tone(), uDomeBase: tone(), uDomeRim: tone(),
    uSolar: tone(), uAureole: tone(), uSkyState: { value: new T.Vector4() },
    uSunGlow: { value: 0 }, uHaze: { value: .12 },
  };
  const material = new T.ShaderMaterial({
    uniforms: u, vertexShader: skyVertex, fragmentShader: skyFragment,
    side: T.BackSide, depthWrite: false, fog: false,
  });
  const sky = new T.Mesh(new T.BoxGeometry(2, 2, 2), material);
  sky.frustumCulled = false;
  sky.renderOrder = 1000;
  const image = new Image();
  const ready = new Promise((resolve) => {
    image.onload = () => {
      field.image = image; field.needsUpdate = true;
      resolve();
    };
    // An unsupported WebP decoder must not block the scene.
    image.onerror = resolve;
    image.src = cloudField;
  });
  return { sky, u, field, ready };
}

const climate = {
  // transmittance distance in km, cloud cover, high veil, azimuth turn
  summer: [9.5, .94, .036, 0], autumn: [10, .86, .055, -.389],
  spring: [8, .95, .097, .118], winter: [6, .77, .37, -.184],
};
const sat = (x) => Math.max(0, Math.min(x, 1));
function smooth(a, b, x) {
  const t = sat((x-a)/(b-a));
  return t*t*(3-2*t);
}

// Civil twilight spans the time *after* direct sunlight has faded. Separating
// it from the night lamps leaves the outline of the campus visible at dusk.
export function skyPhases(elevation) {
  const light = smooth(-3, 12, elevation);
  const dusk = 1 - smooth(-9.5, 3, elevation);
  const night = 1 - smooth(-15, -4, elevation);
  const amber = smooth(-6, 2, elevation) * (1 - smooth(4, 16, elevation));
  return { light, dusk, night, amber };
}

export function lightCampus(T, u, season, sun, elevation, direct, hemi, renderer, fog) {
  const { light, dusk, night, amber } = skyPhases(elevation);
  const winter = season === 'winter';
  const [distance, cloud, veil, yaw] = climate[season];
  const c = (r, g, b) => new T.Color(r, g, b);
  const hue = (target, day, gold, blue, dark) => target.value.copy(day)
    .lerp(gold, amber).lerp(blue, dusk).lerp(dark, night);
  u.sunPosition.value.copy(sun);
  u.uHaze.value = 1.62 / (1.3 * distance);
  u.uSunGlow.value = smooth(-3, 3, elevation);
  u.uSkyState.value.set(yaw, cloud * (1 - .74*dusk) * (1 - .88*night), veil, 0);
  hue(u.uZenith, winter ? c(.56,.65,.82) : c(.009,.067,.268),
      c(.038,.106,.25), c(.026,.054,.142), c(.002,.005,.016));
  hue(u.uHorizon, winter ? c(1.42,1.46,1.51) : c(.62,.827,.98),
      c(.72,.53,.43), c(.175,.257,.56), c(.015,.024,.054));
  hue(u.uDomeBase, winter ? c(.60,.67,.72) : c(.205,.298,.401),
      c(.26,.201,.21), c(.066,.092,.151), c(.009,.013,.021));
  hue(u.uDomeRim, winter ? c(1.33,1.38,1.42) : c(1.76,1.68,1.59),
      c(1.50,.75,.36), c(.38,.269,.292), c(.030,.038,.064));
  u.uAureole.value.setRGB(.065,.046,.032).lerp(c(.81,.32,.072),amber)
    .lerp(c(.36,.104,.028),dusk).multiplyScalar(1-night);
  u.uSolar.value.setRGB(1.4,1.33,1.22).lerp(c(2.4,.84,.17),amber)
    .multiplyScalar(smooth(-2.4,.7,elevation)*(winter ? .22 : 1));
  direct.color.setRGB(1,.966,.902).lerp(c(1,.668,.344), amber)
    .lerp(c(.64,.73,1), dusk);
  direct.intensity = (winter ? 1.07 : 3.5) * light + .04*dusk;
  hemi.color.setRGB(.73,.849,1).lerp(c(.94,.961,1),winter?1:0)
    .lerp(c(.986,.83,.718),amber).lerp(c(.40,.56,.99),dusk);
  hemi.groundColor.setRGB(.52,.486,.437).lerp(c(.73,.77,.825),winter?1:0)
    .lerp(c(.51,.379,.266),amber).lerp(c(.284,.304,.412),dusk);
  hemi.intensity = (winter ? 2.08 : .77) * (1-dusk) + .29*dusk*(1-.78*night);
  renderer.toneMappingExposure = 1.10 + .116*amber + .25*dusk - .17*night;
  fog.color.copy(u.uHorizon.value).multiplyScalar(.50-.22*dusk);
  fog.density = 1 / (distance * 1000);
}

// A kilometre of air between the eye and a distant building also attenuates
// its dark surfaces. Keep the original denser underwater fog intact.
export function aerialPerspective(material, horizon) {
  if (!material.fog || material.userData.aerialPerspective) return;
  material.userData.aerialPerspective = true;
  const before = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.onBeforeCompile = (sh, renderer) => {
    before.call(material, sh, renderer);
    sh.uniforms.uAirHorizon = horizon;
    sh.fragmentShader = sh.fragmentShader.replace('#include <fog_pars_fragment>',
      '#include <fog_pars_fragment>\nuniform vec3 uAirHorizon;').replace('#include <fog_fragment>', `
      #ifdef USE_FOG
        float distanceInAir = max(0., vFogDepth - 2.) * fogDensity;
        float depthInWater = fogDensity * vFogDepth;
        float opticalDepth = fogDensity > .01 ? depthInWater * depthInWater
          : distanceInAir * (.29 + min(1.7, distanceInAir * 5.9));
        vec3 airColour = fogDensity > .01 ? fogColor :
          mix(fogColor, uAirHorizon, smoothstep(.36, 1.22, distanceInAir));
        gl_FragColor.rgb = mix(airColour, gl_FragColor.rgb, exp(-opticalDepth));
      #endif`);
  };
  material.customProgramCacheKey = () => key + '|air';
}
