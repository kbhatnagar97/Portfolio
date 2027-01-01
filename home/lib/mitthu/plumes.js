// The top coat: little pointed feathers laid over each other like roof tiles. Each one is a soft tuft
// of hairs that part towards the tip, so up close every strand can be seen.
import { add, cross, dot, mix, normalize, scale, seeded, smoothstep, sub, tangent } from './math.js';
import { LIGHT, lightUniforms, softEdges } from './light.js';
import { skinNormal } from './fur.js';
import { facing } from './feathers.js';
import { breath } from '../breath.js';

import * as T from 'three';

const VERTEX = /* glsl */`
attribute vec3 aRoot, aDir, aNormal;
attribute vec4 aTurn, aSize;       // size: length, half width, bend, sweep
attribute vec3 aKind;              // tone, seed, blunt: 0 a pointed end, 1 a round one
uniform vec3 uSway;
uniform float uRoot, uTipLight;    // brightness of the colour at the root and at the tip
uniform float uNeck, uWiden;       // width at the root as a share of the widest part; how much wider than cut
varying vec2 vPlace;
varying vec3 vBase, vTip, vNormalW, vSideW, vAlongW, vWorld, vDir, vSkinW;
varying vec4 vKind;                // seed, sunlight at the root, open sky at the root, blunt
${LIGHT}
//PATTERN
vec3 turnBy(vec3 p, vec4 q) { return p + 2.0 * cross(q.xyz, cross(q.xyz, p) + q.w * p); }

void main() {
  float u = position.x, v = position.y, len = aSize.x, wide = aSize.y * uWiden, b = aSize.z, s = aSize.w;
  float blunt = aKind.z, outline = mix(uNeck, 1.0, smoothstep(0.0, mix(0.48, 0.62, blunt), v)) * mix(1.0, mix(0.40, 0.90, blunt), smoothstep(0.52, 1.0, v));
  float curl = s * v;
  vec2 lie = len * vec2(1.0 - cos(curl), sin(curl)) / s + vec2(cos(curl), -sin(curl)) * u * outline * wide;
  float t = b * lie.y / len;
  vec3 out3 = vec3(0.0, -sin(t), cos(t));
  vec3 p = vec3(lie.x, len * sin(t) / b, len * (1.0 - cos(t)) / b);
  p -= out3 * 0.55 * u * u * outline * wide;                   // cupped, like a petal
  mat3 turn = mat3(modelMatrix);
  vec4 w = modelMatrix * vec4(aRoot + turnBy(p, aTurn) + uSway * len * v * v, 1.0);

  // Shade between feathers is deeper in colour, never grey; the tips catch the light.
  vec3 coat = coatColour(normalize(aDir)) * aKind.x;
  vBase = coat * mix(vec3(1.0), coat / max(max(coat.r, max(coat.g, coat.b)), 1e-3), 0.55) * uRoot;
  vTip = coat * uTipLight + 0.012;

  vec3 rootW = (modelMatrix * vec4(aRoot + aNormal * len * 0.4, 1.0)).xyz, skyward = normalize(turn * aNormal);
  vKind = vec4(aKind.y, softShadow(rootW, KEY_DIR), nearShade(rootW, skyward), blunt);
  vPlace = vec2(u, v); vDir = aDir; vWorld = w.xyz; vSkinW = skyward;
  vNormalW = normalize(turn * turnBy(out3, aTurn));
  vSideW = normalize(turn * turnBy(vec3(cos(curl), -sin(curl) * cos(t), -sin(curl) * sin(t)), aTurn));
  vAlongW = normalize(turn * turnBy(vec3(sin(curl), cos(curl) * cos(t), cos(curl) * sin(t)), aTurn));
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAGMENT = /* glsl */`
varying vec2 vPlace;
varying vec3 vBase, vTip, vNormalW, vSideW, vAlongW, vWorld, vDir, vSkinW;
varying vec4 vKind;
uniform float uHairs, uDeep, uStrand, uRagged, uHalo;
${LIGHT}
float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }

void main() {
  float u = vPlace.x, v = vPlace.y, seed = vKind.x * 57.0;
  float across = (u * 0.5 + 0.5) * uHairs, hair = floor(across), f = fract(across) - 0.5;
  float px = fwidth(across) * 0.7, fine = clamp(1.35 - px * 2.4, 0.0, 1.0);
  float r = hash(hair + seed), tone = hash(hair * 3.1 + seed * 1.7);

  // Hairs in the middle reach furthest. Each thins towards its own end, and the gaps open up there.
  float blunt = vKind.w, round2 = 1.0 - sqrt(max(0.0, 1.0 - 0.96 * u * u));
  float end = 1.0 - mix(0.13, 0.08, blunt) * uRagged * r * fine - mix(0.26 * u * u, 0.24 * round2, blunt), t = v / end;
  float halfHair = mix(0.5 + 2.5 * px, 0.06, smoothstep(mix(0.50, 0.74, blunt), 1.03, t));
  float cover = smoothstep(halfHair + px, halfHair - px, abs(f)) * smoothstep(1.0, 1.0 - max(fwidth(t) * 1.5, 0.02), t);
  cover *= smoothstep(0.0, max(fwidth(u) * 1.5, 0.02), 1.0 - abs(u));
  if (cover < 0.04) discard;

  float front = gl_FrontFacing ? 1.0 : -1.0;
  vec3 n = normalize(vNormalW * front + vSideW * (u * 0.62 + f * 1.05 * fine));
  vec3 toEye = normalize(cameraPosition - vWorld);
  vec3 albedo = mix(vBase, vTip, smoothstep(0.08, 0.92, v + (tone - 0.5) * 0.30));
  albedo *= 1.0 + uStrand * (mix(0.5, tone, fine) - 0.5) * 2.0;
  albedo *= 1.0 - 1.6 * uStrand * smoothstep(0.26, 0.5, abs(f)) * fine;

  float depth = mix(uDeep, 1.0, smoothstep(0.02, 0.72, v)), sun = vKind.y, sky = vKind.z * depth;
  float key = wrap(dot(n, KEY_DIR), 0.40);
  vec3 light = KEY * key * sun * mix(depth, 1.0, 0.25);
  light += FILL * wrap(dot(n, FILL_DIR), 0.45) * sky + mix(GROUND, SKY, n.y * 0.5 + 0.5) * sky;
  light += (0.08 + 0.20 * albedo) * (1.0 - key * sun) * depth;
  // Light passes through the thin tips, warmer and more colourful than the surface.
  vec3 glow = albedo * albedo * 0.9 + albedo * 0.35;
  float edge = pow(1.0 - clamp(dot(n, toEye), 0.0, 1.0), 2.2);
  vec3 through = RIM * wrap(dot(n, RIM_DIR), 0.5) + RIM2 * wrap(dot(n, RIM2_DIR), 0.5);
  vec3 colour = albedo * light + glow * through * edge * v * depth * vKind.z;
  colour += halo(albedo, normalize(vSkinW), toEye) * mix(0.35, 1.0, v) * depth * vKind.z * uHalo;
  float side = dot(vAlongW, normalize(KEY_DIR + toEye));
  colour += KEY * 0.055 * pow(max(0.0, 1.0 - side * side), 20.0) * sun * v * (0.4 + tone);

  gl_FragColor = vec4(colour, cover);
}`;

function leaf(across, along) {
  const position = [], index = [];
  for (let j = 0; j <= along; j++) for (let i = 0; i <= across; i++) {
    position.push(i / across * 2 - 1, j / along, 0);
    if (i < across && j < along) { const k = j * (across + 1) + i; index.push(k, k + 1, k + across + 2, k, k + across + 2, k + across + 1); }
  }
  return { position: new Float32Array(position), index };
}

/**
 * Draws a list of tufts. Each one: { root, dir, normal, along, face, length, width, bend, sweep, tone, seed, blunt },
 * where `along` is the way it grows, `face` the way its upper side looks and `dir` picks its colour.
 *   pattern   shader source that defines `vec3 coatColour(vec3 dir)` and its uniforms
 *   deep      how dark it gets between them, 0 black to 1 no shade
 *   root, tip how bright the colour is at each end; strand is how much neighbouring hairs differ,
 *             ragged how uneven their ends are, halo how much they pale towards the outline
 */
export function tufts(list, { pattern, uniforms = {}, blocker = -1, hairs = 7, deep = 0.36, root = 0.62, tip = 1.16, strand = 0.18, neck = 0.40, ragged = 1, halo = 1, across = 4, along = 7 }) {
  const shape = leaf(across, along), geometry = new T.InstancedBufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(shape.position, 3));
  geometry.setIndex(shape.index);
  const put = (name, size, pick) => geometry.setAttribute(name, new T.InstancedBufferAttribute(new Float32Array(list.flatMap(pick)), size));
  put('aRoot', 3, t => t.root); put('aDir', 3, t => t.dir); put('aNormal', 3, t => t.normal); put('aTurn', 4, t => facing(t.along, t.face).toArray());
  put('aSize', 4, t => [t.length, t.width, t.bend || 0.01, t.sweep || 0.01]); put('aKind', 3, t => [t.tone, t.seed, t.blunt || 0]);
  geometry.instanceCount = list.length;
  const mesh = new T.Mesh(geometry, new T.ShaderMaterial({
    ...softEdges, side: T.DoubleSide, vertexShader: VERTEX.replace('//PATTERN', pattern), fragmentShader: FRAGMENT,
    uniforms: { ...lightUniforms(blocker), ...uniforms, uSway: { value: new T.Vector3() }, uHairs: { value: hairs }, uDeep: { value: deep }, uRoot: { value: root }, uTipLight: { value: tip }, uStrand: { value: strand }, uNeck: { value: neck }, uWiden: { value: 1 }, uHalo: { value: halo }, uRagged: { value: ragged } },
  }));
  mesh.frustumCulled = false;
  return mesh;
}

/** Directions spread evenly over a ball along a spiral, jittered: no clumps, no rows. */
function spiral(count, random, jitter) {
  return Array.from({ length: count }, (_, i) => {
    const y = 1 - 2 * (i + random()) / count, a = i * 2.399963 + (random() - 0.5) * jitter, r = Math.sqrt(Math.max(0, 1 - y * y));
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  });
}

/**
 * Tufts all over a rounded form.
 *   form      { surface, comb, plumed, lift } where plumed(dir) is their size there, 0 for none, and lift(dir), if given, scales the lift
 *   lift      how far they stand away from the skin at the root, in radians
 *   bend      how much they curl back towards the skin along their length
 *   wild      how much they stray from the comb direction
 *   varied    how much lighter or darker one tuft is than the next
 *   locks     { count, pull, shade }: neighbours lean together into this many locks all round, with shade between them
 */
export async function plumage(form, { count, length: long, width, lift = 0.5, bend = 0.55, wild = 0.22, blunt = 0, varied = 0.24, locks, seed = 1, ...material }) {
  const random = seeded(seed), list = [], flowAt = (d, n) => normalize(tangent(form.comb(d, n), n));
  const centres = locks ? spiral(locks.count, seeded(seed + 70), 1.6).map(d => {
    const n = skinNormal(form.surface, d);
    return { d, tip: add(form.surface(d), scale(flowAt(d, n), long * 1.15)), tone: random() };
  }) : [];
  let done = 0;
  for (const d of spiral(count, random, 0.5)) {
    if (done++ % 32 === 0) await breath();
    const size = form.plumed(d);
    if (size < 0.12) continue;
    const root = form.surface(d), n = skinNormal(form.surface, d), flow = flowAt(d, n), side = cross(n, flow);
    const stray = (random() - 0.5) * 2 * wild, up = lift * (form.lift?.(d) ?? 1) * (0.75 + 0.5 * random());
    let lie = add(scale(flow, Math.cos(stray)), scale(side, Math.sin(stray))), tone = random(), shade = 1;
    if (locks) {
      const lock = centres.reduce((best, c) => dot(c.d, d) > dot(best.d, d) ? c : best), away = Math.acos(Math.min(1, dot(lock.d, d))) * Math.sqrt(locks.count) / 2;
      lie = normalize(add(scale(lie, 1 - locks.pull), scale(normalize(tangent(sub(lock.tip, root), n)), locks.pull)));
      tone = mix(tone, lock.tone, 0.6); shade = 1 - locks.shade * smoothstep(0.35, 1.0, away);
    }
    list.push({
      root, dir: d, normal: n,
      along: add(scale(lie, Math.cos(up)), scale(n, Math.sin(up))), face: add(scale(n, Math.cos(up)), scale(lie, -Math.sin(up))),
      length: long * size * (0.82 + 0.36 * random()), width: width * (0.4 + 0.6 * size) * (0.8 + 0.4 * random()),
      bend: -bend * (0.7 + 0.6 * random()), sweep: (random() - 0.5) * 0.5, tone: (1 + varied * (tone - 0.5)) * shade, seed: random(), blunt: Math.min(1, blunt * (0.7 + 0.6 * random())),
    });
  }
  const mesh = tufts(shuffled(list, seeded(seed + 9)), material);
  mesh.userData.all = list.length;                   // detail() in the rig may draw only a share of them
  return mesh;
}

function shuffled(list, random) {
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  return list;
}
