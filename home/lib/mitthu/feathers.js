// Single feathers: the crest, wings, tail, collar and lashes. Each one is a curved leaf whose edge
// splits into barbs. A bunch is drawn in one go, and can open like a fan between two poses.
import { LIGHT, lightUniforms, softEdges } from './light.js';

import * as T from 'three';

const VERTEX = /* glsl */`
attribute vec3 aRoot, aRootOpen, aTip;
attribute vec4 aBase;              // colour at the root, and how much longer the feather gets when open
attribute vec4 aTurn, aTurnOpen, aSize, aKind;
uniform float uOpen;
uniform vec3 uSway;
varying vec2 vPlace;
varying vec3 vBase, vTip, vNormalW, vWorld, vAlong;
varying vec4 vKind;
varying float vLong;

vec3 turnBy(vec3 p, vec4 q) { return p + 2.0 * cross(q.xyz, cross(q.xyz, p) + q.w * p); }

void main() {
  float u = position.x, v = position.y;
  float len = aSize.x, wide = aSize.y, bend = aSize.z, sweep = aSize.w, blunt = aKind.y;
  // A slim quill that swells into the vane and closes at a rounded or pointed tip.
  float widest = mix(0.48, 0.64, blunt), over = clamp((v - widest) / (1.0 - widest), 0.0, 1.0), round2 = mix(1.25, 2.4, blunt);
  float outline = mix(0.20, 1.0, smoothstep(-0.02, widest, v)) * pow(max(0.0, 1.0 - pow(over, round2)), 1.0 / round2);
  float b = abs(bend) < 0.01 ? 0.01 : bend, s = abs(sweep) < 0.01 ? 0.01 : sweep;
  float x = u * outline * wide;
  vec3 p = vec3(x + len * (1.0 - cos(s * v)) / s, len * sin(b * v) / b * mix(1.0, sin(s * v) / (s * max(v, 1e-3)), 0.5), len * (1.0 - cos(b * v)) / b);
  float camber = -0.55 * u * u * outline * wide;
  vec3 out3 = vec3(0.0, -sin(b * v), cos(b * v));
  p += out3 * camber;
  vec3 n = normalize(out3 + vec3(1.0, 0.0, 0.0) * u * 0.75);
  vec3 along = vec3(sin(s * v), cos(b * v), sin(b * v));

  vec4 q = normalize(mix(aTurn, aTurnOpen * sign(dot(aTurn, aTurnOpen) + 1e-5), uOpen));
  vec3 placed = mix(aRoot, aRootOpen, uOpen) + turnBy(p * vec3(1.0, vec2(mix(1.0, aBase.w, uOpen))), q) + uSway * len * v * v;
  vPlace = vec2(u, v); vBase = aBase.rgb; vTip = aTip; vKind = aKind; vLong = len / max(wide, 1e-3);
  vNormalW = normalize(mat3(modelMatrix) * turnBy(n, q));
  vAlong = normalize(mat3(modelMatrix) * turnBy(along, q));
  vec4 w = modelMatrix * vec4(placed, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAGMENT = /* glsl */`
varying vec2 vPlace;
varying vec3 vBase, vTip, vNormalW, vWorld, vAlong;
varying vec4 vKind;
varying float vLong;
uniform float uGloss;
${LIGHT}
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  float u = vPlace.x, v = vPlace.y, fray = vKind.x, seed = vKind.z, hairy = vKind.w;
  // Barbs run forward and outward from the quill.
  float barb = (v * vLong * 1.15 - abs(u) * 0.95) * 9.0 + seed * 31.0;
  float lines = noise(vec2(barb * 2.3, abs(u) * 1.5 + seed * 7.0));
  float strandLines = noise(vec2(u * 13.0 + seed * 19.0, v * 2.2));
  float streak = mix(lines, strandLines, smoothstep(0.1, 0.45, hairy));
  float cut = fray * (0.06 + 0.50 * noise(vec2(barb * 0.75, seed * 5.0 + step(0.0, u) * 3.0))) * smoothstep(0.15, 0.8, v);
  float edge = 1.0 - abs(u) - cut;
  float ends = 1.0 - v - hairy * 0.42 * noise(vec2(u * 7.0 + seed * 11.0, 0.5));
  float gaps = hairy * smoothstep(0.35, 1.0, v) * 0.75 - noise(vec2(u * 9.0 + seed * 23.0, v * 0.8));
  float cover = smoothstep(0.0, max(fwidth(edge) * 1.4, 0.03), edge) * smoothstep(0.0, max(fwidth(ends) * 1.2, 0.02), ends);
  cover *= 1.0 - smoothstep(-0.05, 0.10, gaps);
  if (cover < 0.04) discard;

  vec3 v3 = normalize(cameraPosition - vWorld);
  vec3 n = normalize(vNormalW) * (gl_FrontFacing ? 1.0 : -1.0);
  n = normalize(n + vAlong * (streak - 0.5) * mix(0.16, 0.35, hairy));
  vec3 albedo = mix(vBase, vTip, smoothstep(0.12, 0.92, v + (streak - 0.5) * 0.25));
  albedo *= mix(0.90 + 0.20 * streak, 0.78 + 0.44 * streak, hairy);
  // A fine pale quill with shade along it, and light catching the soft edges.
  float vane = (1.0 - hairy) * (1.0 - smoothstep(0.80, 1.0, v)), quill = exp(-u * u * 900.0) * vane;
  albedo *= 1.0 - 0.24 * (exp(-u * u * 40.0) - exp(-u * u * 900.0)) * vane;
  albedo = mix(albedo, albedo * 1.35 + 0.07, max(quill * 0.75, 0.45 * smoothstep(0.62, 1.0, abs(u)) * (1.0 - hairy)));

  float lit = softShadow(vWorld, KEY_DIR);
  float depth = mix(0.52, 1.0, smoothstep(0.0, 0.55, v)) * mix(0.66, 1.0, smoothstep(0.0, 0.35, 1.0 - abs(u)));
  float open = nearShade(vWorld, n) * depth;
  vec3 light = KEY * wrap(dot(n, KEY_DIR), 0.42) * lit * mix(depth, 1.0, 0.4);
  light += FILL * wrap(dot(n, FILL_DIR), 0.45) * open + mix(GROUND, SKY, n.y * 0.5 + 0.5) * open;
  vec3 glow = albedo * albedo * 0.9 + albedo * 0.30;
  vec3 through = KEY * max(-dot(n, KEY_DIR), 0.0) * 0.45 * lit + RIM * max(-dot(n, RIM_DIR), 0.0) * 0.35;
  float rim = pow(1.0 - max(dot(n, v3), 0.0), 2.5);
  vec3 colour = albedo * light + glow * through + glow * (RIM * wrap(dot(n, RIM_DIR), 0.5) + RIM2 * wrap(dot(n, RIM2_DIR), 0.5)) * rim * 0.7 * depth;
  float side = dot(vAlong, normalize(KEY_DIR + v3));
  colour += KEY * uGloss * pow(max(0.0, 1.0 - side * side), 18.0) * lit * (0.5 + streak);
  gl_FragColor = vec4(colour, cover);
}`;

function leaf(across, along) {
  const position = [], index = [];
  for (let j = 0; j <= along; j++) for (let i = 0; i <= across; i++) {
    position.push(i / across * 2 - 1, 1 - (1 - j / along) ** 1.8, 0);
    if (i < across && j < along) { const k = j * (across + 1) + i; index.push(k, k + 1, k + across + 2, k, k + across + 2, k + across + 1); }
  }
  return { position: new Float32Array(position), index };
}

/** The turn that points a feather along `along` with its face towards `face`. */
export function facing(along, face) {
  const y = new T.Vector3(...along).normalize();
  const x = new T.Vector3().crossVectors(y, new T.Vector3(...face)).normalize();
  const z = new T.Vector3().crossVectors(x, y);
  return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z));
}

/**
 * A bunch of feathers. Each one: { root, turn, rootOpen?, turnOpen?, length, width, bend, sweep,
 * base, tip, fray, blunt, hairy } with colours as linear [r, g, b].
 */
export function featherBunch(feathers, { blocker = -1, across = 6, along = 12, gloss = 0.05 } = {}) {
  const shape = leaf(across, along), geometry = new T.InstancedBufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(shape.position, 3));
  geometry.setIndex(shape.index);
  const put = (name, size, pick) => geometry.setAttribute(name, new T.InstancedBufferAttribute(new Float32Array(feathers.flatMap(pick)), size));
  put('aRoot', 3, f => f.root); put('aRootOpen', 3, f => f.rootOpen ?? f.root);
  put('aTurn', 4, f => f.turn.toArray()); put('aTurnOpen', 4, f => (f.turnOpen ?? f.turn).toArray());
  put('aSize', 4, f => [f.length, f.width, f.bend ?? 0, f.sweep ?? 0]);
  put('aBase', 4, f => [...f.base, f.stretch ?? 1]); put('aTip', 3, f => f.tip);
  put('aKind', 4, (f, i) => [f.fray ?? 0.3, f.blunt ?? 0.5, (i * 0.618034) % 1, f.hairy ?? 0]);
  geometry.instanceCount = feathers.length;
  const mesh = new T.Mesh(geometry, new T.ShaderMaterial({
    ...softEdges, side: T.DoubleSide, vertexShader: VERTEX, fragmentShader: FRAGMENT,
    uniforms: { ...lightUniforms(blocker), uOpen: { value: 0 }, uSway: { value: new T.Vector3() }, uGloss: { value: gloss } },
  }));
  mesh.frustumCulled = false;
  /** New colours for every feather, as [root, tip] pairs; each feather keeps its own small difference in tone. */
  const tones = feathers.map(f => f.tone ?? 1);
  mesh.recolour = pairs => {
    const { aBase, aTip } = geometry.attributes;
    pairs.forEach(([base, tip], i) => { for (let k = 0; k < 3; k++) { aBase.array[4 * i + k] = base[k] * tones[i]; aTip.array[3 * i + k] = tip[k] * tones[i]; } });
    aBase.needsUpdate = aTip.needsUpdate = true;
  };
  return mesh;
}
