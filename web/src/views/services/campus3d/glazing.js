import { skyRadiance } from './skyLight.js';

// P.win writes the roughness and metalness of the glass into the existing
// material map. Use them as a mask, leaving stone, mullions and signs alone.
// Keep the same film of sky in both quality tiers, including the water mirror.
const glazing = /* glsl */`
  float pane = smoothstep(.028,.138,metalnessFactor)
             * (1. - smoothstep(.4,.72,roughnessFactor));
  vec2 cell = vMapUv * vec2(8., 4.);
  vec2 footprint = fwidth(cell);
  if (pane > .005) {
    vec3 normalW = inverseTransformDirection(normal, viewMatrix);
    vec3 viewW = inverseTransformDirection(normalize(vViewPosition), viewMatrix);
    vec3 V = reflect(-viewW,normalW);
    float theta = clamp(dot(normalW,viewW),0.,1.);
    float reflectance = .115 + .73 * pow(1.-theta, 4.);
    float seed = faR(floor(cell)+vec2(.87,.54));
    // Small deviations in a pane's mounting break up long strips of glass.
    V.y += (seed-.5)*.023;
    V = normalize(V);
    vec3 sky = campusSky(V);
    float crown = smoothstep(.10, .41, V.y + vWY*.008);
    vec3 landscape = uHorizon * mix(vec3(.068,.086,.057),vec3(.29,.28,.253),crown);
    vec3 reflection = mix(landscape, sky, smoothstep(-.045,.16,V.y+.002*vWY));
    // A recess behind each bay, with a reveal that changes side as the eye moves.
    vec2 behind = fract(cell + vec2(dot(viewW.xz, normalW.zx*vec2(1.,-1.)), viewW.y)
                                  * .24 / max(.34,theta));
    vec2 dist = min(behind,1.-behind);
    vec2 fillet = smoothstep(vec2(0.),.045+footprint,dist);
    float reveal = mix(.61,1.,fillet.x * fillet.y);
    float detail = 1. - smoothstep(.12,.46,max(footprint.x,footprint.y));
    float blind = smoothstep(.23,.29,behind.y) * smoothstep(.68,.78,seed);
    vec3 tint = vec3(.97,.96,.90);
    vec3 room = max(vec3(0.), outgoingLight-totalEmissiveRadiance);
    room = mix(room,vec3(dot(room,vec3(.24,.60,.16))),.39) * tint * (.51 + .36*seed);
    room *= mix(.86,reveal,detail);
    room += uHorizon * blind * vec3(.046,.038,.032) * detail;
    // Existing per-room switches still determine which windows light up.
    float fixture = 1.-smoothstep(.011,.038+footprint.y,abs(behind.y-.72));
    float jamb = 1.-smoothstep(.012,.029+footprint.x,abs(behind.x-.25));
    float edgeLight = smoothstep(.73,.98,behind.x)*smoothstep(.3,.85,seed);
    vec3 lit = totalEmissiveRadiance * mix(1.,(.41+seed*.94+fixture*1.53+edgeLight*.79)*(1.-.48*jamb),detail);
    vec3 glass = mix(room, reflection, reflectance) + lit;
    outgoingLight = mix(outgoingLight, glass, pane);
  }
`;

export function finishGlazing(shader, sky) {
  Object.assign(shader.uniforms, sky);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\n' + skyRadiance)
    .replace('#include <opaque_fragment>', glazing + '\n#include <opaque_fragment>');
}
