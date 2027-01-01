// Smooth parts: beak, tongue, feet and accessories. Soft like a petal underneath, with a polished
// surface that mirrors the studio window.
import { LIGHT, lightUniforms, softEdges } from './light.js';

import * as T from 'three';

const VERTEX = /* glsl */`
varying vec3 vPlace, vNormalW, vWorld;
void main() {
  vPlace = position;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAGMENT = /* glsl */`
varying vec3 vPlace, vNormalW, vWorld;
uniform float uRough, uPolish, uSoft, uMetal;
${LIGHT}
//PATTERN
void main() {
  vec3 v = normalize(cameraPosition - vWorld);
  vec3 n = normalize(vNormalW) * (gl_FrontFacing ? 1.0 : -1.0);
  vec3 albedo = surfaceColour(vPlace);
  float lit = softShadow(vWorld, KEY_DIR), open = nearShade(vWorld, n) * partShade(vPlace);
  float key = wrap(dot(n, KEY_DIR), uSoft);
  // The shaded side keeps a warm glow, as light carries through horn and skin.
  vec3 light = KEY * lit * (key + albedo * 0.30 * uSoft * (1.0 - key));
  light += FILL * wrap(dot(n, FILL_DIR), 0.4) * open + mix(GROUND, SKY, n.y * 0.5 + 0.5) * open;
  light += (RIM * max(dot(n, RIM_DIR), 0.0) + RIM2 * max(dot(n, RIM2_DIR), 0.0)) * 0.35 * open;
  vec3 colour = albedo * light;

  float facing = 1.0 - max(dot(n, v), 0.0);
  float fresnel = 0.04 + 0.96 * pow(facing, 5.0);
  vec3 h = normalize(KEY_DIR + v);
  colour += KEY * ggx(n, h, uRough) * 0.05 * max(dot(n, KEY_DIR), 0.0) * lit;
  vec3 seen = room(reflect(-v, n)) * open;
  colour += seen * fresnel * uPolish;
  // Metal has no colour of its own underneath: it tints whatever it mirrors.
  vec3 gold = albedo * (seen * 0.95 + 0.16) + mix(albedo, vec3(1.0), 0.35) * KEY * ggx(n, h, uRough) * 0.10 * lit;
  colour = mix(colour, gold, uMetal);
  gl_FragColor = vec4(colour, 1.0);
}`;

/** `pattern` defines `vec3 surfaceColour(vec3 place)` and may define `float partShade(vec3 place)`. */
export function smoothMaterial({ pattern, uniforms = {}, blocker = -1, rough = 0.38, polish = 0.9, soft = 0.45, metal = 0, side = T.FrontSide }) {
  if (!/float partShade/.test(pattern)) pattern += '\nfloat partShade(vec3 place) { return 1.0; }';
  return new T.ShaderMaterial({
    ...softEdges, side,
    uniforms: { ...lightUniforms(blocker), ...uniforms, uRough: { value: rough }, uPolish: { value: polish }, uSoft: { value: soft }, uMetal: { value: metal } },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT.replace('//PATTERN', pattern),
  });
}

/** A part the bake sculpted from soft clay (tools/mitthu/clay.js), as the mesh it came out as. */
export function sculpted({ position, normal, index }) {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new T.BufferAttribute(normal, 3));
  geometry.setIndex(new T.BufferAttribute(index, 1));
  return geometry;
}
