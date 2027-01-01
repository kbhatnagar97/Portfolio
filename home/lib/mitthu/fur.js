// The fluffy coat. Each furry form is wrapped in thin layers; every layer keeps only the slices of
// the strands that reach it. Strands lean along the comb direction and gather into soft pointed tufts.
import { add, cross, normalize, scale, seeded, sub, tangent } from './math.js';
import { LIGHT, lightUniforms, softEdges } from './light.js';
import { breath } from '../breath.js';

import * as T from 'three';

const CELLS = /* glsl */`
varying vec3 vDir;
uniform float uCells, uSeed;
uniform bool uStrands;
vec3 hash33(vec3 p) { p = fract((p + uSeed) * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }

void main() {
  vec3 d = normalize(vDir), q = d * uCells, base = floor(q);
  float best = 1e9; vec3 toCentre = vec3(0.0), id = vec3(0.0);
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 cell = base + vec3(float(x), float(y), float(z)), r = hash33(cell);
    float height = length(cell + r);
    if (abs(height - uCells) > 0.5) continue;          // keep one layer of centres on the surface
    vec3 o = (cell + r) / height - d;
    float m = dot(o, o);
    if (m < best) { best = m; toCentre = o; id = hash33(cell + 17.0); }
  }
  gl_FragColor = uStrands ? vec4(id.x, sqrt(best) * uCells, id.y, id.z) : vec4(toCentre, id.x);
}`;

/** A texture wrapped round a sphere: strand by strand detail, or the tufts that strands gather into. */
function cellMap(renderer, { cells, strands, size, seed }) {
  const target = new T.WebGLCubeRenderTarget(size, {
    type: T.HalfFloatType, generateMipmaps: strands,
    minFilter: strands ? T.LinearMipmapLinearFilter : T.NearestFilter,
    magFilter: strands ? T.LinearFilter : T.NearestFilter,
  });
  const material = new T.ShaderMaterial({
    side: T.BackSide, depthTest: false, blending: T.NoBlending,
    uniforms: { uCells: { value: cells }, uSeed: { value: seed }, uStrands: { value: strands } },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: CELLS,
  });
  const scene = new T.Scene();
  const box = new T.Mesh(new T.BoxGeometry(2, 2, 2), material);
  scene.add(box);
  new T.CubeCamera(0.1, 10, target).update(renderer, scene);
  box.geometry.dispose(); material.dispose();
  return target.texture;
}

const maps = new Map();
function mapFor(renderer, options) {
  const key = JSON.stringify(options);
  if (!maps.has(key)) maps.set(key, cellMap(renderer, options));
  return maps.get(key);
}

/** Which way the skin faces at the point in direction `d`. */
export function skinNormal(surface, d) {
  const side = normalize(cross(Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], d)), up = cross(d, side), e = 0.012;
  const slope = axis => sub(surface(normalize(add(d, scale(axis, e)))), surface(normalize(sub(d, scale(axis, e)))));
  return normalize(cross(slope(side), slope(up)));
}

const FACES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

/**
 * Layers of coat over a rounded form.
 *   surface(dir)      the skin point in direction `dir`
 *   length(dir)       how long the coat is there
 *   comb(dir, normal) which way it lies, and how flat (0 stands up, 1 lies back)
 *   tufted(dir)       1 where it gathers into little feathers, 0 where it is fine as velvet
 */
async function coatGeometry({ surface, length, comb, tufted = () => 1 }, layers, detail) {
  const position = [], normal = [], dirs = [], combs = [], lengths = [], tufting = [], index = [];
  for (const face of FACES) {
    const u = Math.abs(face[1]) > 0.5 ? [1, 0, 0] : normalize(cross([0, 1, 0], face));
    const v = cross(face, u);
    const first = position.length / 3;
    for (let j = 0; j <= detail; j++) for (let i = 0; i <= detail; i++) {
      if (!i) await breath();
      const a = Math.tan((i / detail * 2 - 1) * Math.PI / 4), b = Math.tan((j / detail * 2 - 1) * Math.PI / 4);
      const d = normalize(add(face, add(scale(u, a), scale(v, b))));
      const p = surface(d), n = skinNormal(surface, d);
      position.push(...p); normal.push(...n); dirs.push(...d);
      combs.push(...tangent(comb(d, n), n)); lengths.push(length(d)); tufting.push(tufted(d));
      if (i < detail && j < detail) {
        const k = first + j * (detail + 1) + i;
        index.push(k, k + 1, k + detail + 2, k, k + detail + 2, k + detail + 1);
      }
    }
  }
  const geometry = new T.InstancedBufferGeometry();
  const put = (name, data, size) => geometry.setAttribute(name, new T.BufferAttribute(new Float32Array(data), size));
  put('position', position, 3); put('normal', normal, 3); put('aDir', dirs, 3); put('aComb', combs, 3); put('aLength', lengths, 1); put('aTufted', tufting, 1);
  geometry.setIndex(index);
  // Outermost layer first: strands already drawn in front save the chip from shading what they hide.
  const layer = new Float32Array(layers + 1).map((_, i) => 1 - i / layers);
  geometry.setAttribute('aLayer', new T.InstancedBufferAttribute(layer, 1));
  geometry.instanceCount = layers + 1;
  return geometry;
}

const VERTEX = /* glsl */`
attribute vec3 aDir, aComb;
attribute float aLength, aLayer, aTufted;
uniform vec3 uSway;
varying vec3 vDir, vNormalO, vWorld, vComb;
varying float vLayer, vLength, vTufted;
void main() {
  float h = aLayer, lean = min(length(aComb), 1.4);
  vec3 p = position + aLength * (normal * h * (1.0 - 0.46 * lean * h) + (aComb + uSway) * h * h * 0.9);
  vDir = aDir; vNormalO = normal; vComb = aComb; vLayer = h; vLength = aLength; vTufted = aTufted;
  vec4 w = modelMatrix * vec4(p, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const COAT = /* glsl */`
varying vec3 vDir, vNormalO, vWorld, vComb;
varying float vLayer, vLength, vTufted;
uniform mat4 modelMatrix;
uniform float uRootShade;
${LIGHT}
//PATTERN
// Light on soft plumage: up is 0 at the skin and 1 at the tips, depth is how much sky a point sees.
vec3 plumage(vec3 albedo, vec3 bump, float up, float depth) {
  mat3 turn = mat3(modelMatrix);
  vec3 n = normalize(turn * normalize(vNormalO + bump + vComb * 0.30 * up));
  vec3 v = normalize(cameraPosition - vWorld);
  float lit = softShadow(vWorld, KEY_DIR), open = nearShade(vWorld, n) * depth;
  float key = 1.06 * pow(wrap(dot(n, KEY_DIR), 0.22), 1.4);
  vec3 light = KEY * key * lit * mix(depth, 1.0, 0.35);
  light += FILL * wrap(dot(n, FILL_DIR), 0.45) * open;
  light += mix(GROUND, SKY, n.y * 0.5 + 0.5) * open;
  // Shade is never grey: some light always carries through the down and picks up its colour.
  light += (0.10 + 0.22 * albedo) * (1.0 - key * lit) * mix(0.5, 1.0, depth);
  // Where strands are thin, light shines through them: warm, and more colourful than the surface.
  vec3 glow = albedo * albedo * 0.9 + albedo * 0.35;
  float edge = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.2);
  vec3 through = RIM * clamp(dot(n, RIM_DIR) * 0.7 + 0.5, 0.0, 1.0) + RIM2 * clamp(dot(n, RIM2_DIR) * 0.7 + 0.5, 0.0, 1.0);
  vec3 colour = albedo * light + glow * through * edge * up * open;
  colour += halo(albedo, normalize(turn * vNormalO), v) * up * open;
  // A faint silky shine along each strand.
  vec3 along = normalize(turn * (vNormalO * 0.6 + vComb));
  float side = dot(along, normalize(KEY_DIR + v));
  return colour + KEY * 0.05 * pow(max(0.0, 1.0 - side * side), 24.0) * lit * up;
}`;

const FRAGMENT = /* glsl */`
uniform samplerCube uTufts, uStrands;
uniform float uTuftCells, uGather, uTuftDepth;
void main() {
  float h = vLayer;
  vec3 d = normalize(vDir);
  vec4 tuft = textureCube(uTufts, d);
  // Undo the gathering: which strand, rooted where, passes through this point at this height?
  float gather = uGather * vTufted * h * h;
  vec3 fromCentre = -tuft.xyz;
  float reach = length(fromCentre) * uTuftCells / (1.0 - gather);
  vec3 root = normalize(d + tuft.xyz + fromCentre / (1.0 - gather));
  vec4 strand = textureCube(uStrands, root);

  float tall = mix(0.62, 1.0, strand.r) * mix(1.0, mix(0.70, 1.0, tuft.w) * (1.0 - 0.62 * smoothstep(0.18, 0.78, reach)), vTufted);
  float t = h / tall;
  float thickness = mix(0.92, 0.10, t * t);
  float soft = clamp(fwidth(strand.g) * 0.75, 0.04, 0.6);
  float cover = t > 1.0 ? 0.0 : smoothstep(thickness + soft, thickness - soft, strand.g);
  if (h < 0.001) cover = 1.0;
  if (cover < 0.03) discard;

  // Where the coat runs out it must look like the skin beside it, or its last layers draw a hard edge.
  float up = clamp(h / 0.85, 0.0, 1.0) * smoothstep(0.0, 0.06, vLength);
  vec3 bump = fromCentre * uTuftCells * uTuftDepth * vTufted;
  vec3 albedo = coatColour(root);
  albedo *= 1.0 - 0.55 * vTufted;                    // the down beneath the feathers is in their shade
  // Each little tuft has its own tone, darker at the root and paler at the tip.
  albedo *= mix(1.0, 0.84 + 0.30 * tuft.w, vTufted) * (1.0 + 0.28 * (strand.b - 0.5) * smoothstep(0.0, 0.05, vLength));
  albedo = mix(albedo, albedo * 1.16 + 0.035 * vTufted, smoothstep(0.45, 1.0, t) * mix(0.4, 1.0, vTufted));
  float depth = mix(mix(0.72, uRootShade, vTufted), 1.0, smoothstep(0.0, 1.0, up)) * mix(1.0, 0.74, smoothstep(0.30, 0.8, reach) * (1.0 - up) * vTufted);
  depth = mix(1.0, depth, smoothstep(0.0, 0.08, vLength));
  vec3 colour = plumage(albedo, bump, up, depth);
  gl_FragColor = vec4(colour, cover);
}`;

// Loose wisps that stand a little proud of the layers. They appear only along the outline, always
// flat to the viewer, so the edge breaks into real tips instead of ending where the layers end.
const WISP_VERTEX = /* glsl */`
attribute vec3 aRoot, aNormal, aComb, aDir;
attribute vec4 aWisp;             // length, width, tone, tufted
uniform vec3 uSway;
uniform float uEverywhere;
varying vec3 vDir, vNormalO, vWorld, vComb;
varying float vLayer, vLength, vTufted, vTone, vAcross;
void main() {
  float h = position.y, lean = min(length(aComb), 1.4), len = aWisp.x;
  vec3 p = aRoot + len * (aNormal * h * (1.0 - 0.34 * lean * h) + (aComb + uSway) * h * h * 0.9);
  vec3 along = aNormal * (1.0 - 0.68 * lean * h) + aComb * 1.8 * h;
  vec4 w = modelMatrix * vec4(p, 1.0);
  vec3 toViewer = normalize(cameraPosition - w.xyz);
  vec3 side = normalize(cross(mat3(modelMatrix) * along, toViewer));
  float outline = max(uEverywhere, smoothstep(0.78, 0.45, dot(normalize(mat3(modelMatrix) * aNormal), toViewer)));
  w.xyz += side * position.x * aWisp.y * outline * pow(1.0 - h, 0.65) * length(modelMatrix[1].xyz);
  vDir = aDir; vNormalO = aNormal; vComb = aComb; vLayer = h; vLength = len; vTufted = aWisp.w; vTone = aWisp.z; vAcross = position.x;
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const WISP_FRAGMENT = /* glsl */`
varying float vTone, vAcross;
void main() {
  vec3 albedo = coatColour(normalize(vDir)) * vTone;
  albedo = mix(albedo, albedo * 1.12, smoothstep(0.4, 1.0, vLayer));
  float up = clamp(vLayer * 1.15, 0.0, 1.0);
  vec3 colour = plumage(albedo, vec3(0.0), up, mix(0.62, 1.0, up));
  gl_FragColor = vec4(colour, smoothstep(1.0, 0.72, abs(vAcross)));
}`;

async function wispGeometry({ surface, length, comb, tufted = () => 1 }, count, width, seed) {
  const random = seeded(seed), rows = 5, position = [], index = [];
  for (let j = 0; j <= rows; j++) {
    position.push(-1, j / rows, 0, 1, j / rows, 0);
    if (j < rows) index.push(2 * j, 2 * j + 1, 2 * j + 3, 2 * j, 2 * j + 3, 2 * j + 2);
  }
  const roots = [], normals = [], combs = [], dirs = [], wisps = [];
  for (let i = 0; i < count; i++) {
    if (i % 64 === 0) await breath();
    // An even spiral over the ball, jittered: no clumps, no rows.
    const y = 1 - 2 * (i + random()) / count, a = i * 2.399963 + random() * 0.6, r = Math.sqrt(1 - y * y);
    const d = [Math.cos(a) * r, y, Math.sin(a) * r], n = skinNormal(surface, d), long = length(d);
    if (long < 0.03) continue;
    roots.push(...surface(d)); normals.push(...n); dirs.push(...d);
    combs.push(...add(tangent(comb(d, n), n), [(random() - 0.5) * 0.28, (random() - 0.5) * 0.28, (random() - 0.5) * 0.28]));
    wisps.push(long * (0.90 + 0.22 * random() ** 2), width * (0.6 + 0.8 * random()), 0.88 + 0.26 * random(), tufted(d));
  }
  const geometry = new T.InstancedBufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(position), 3));
  geometry.setIndex(index);
  const put = (name, data, size) => geometry.setAttribute(name, new T.InstancedBufferAttribute(new Float32Array(data), size));
  put('aRoot', roots, 3); put('aNormal', normals, 3); put('aComb', combs, 3); put('aDir', dirs, 3); put('aWisp', wisps, 4);
  geometry.instanceCount = wisps.length / 4;
  return geometry;
}

/**
 * A furry form ready to add to the rig.
 *   form      { surface, length, comb } as in coatGeometry
 *   pattern   shader source that defines `vec3 coatColour(vec3 dir)` and its uniforms
 *   blocker   index of the shadow stand-in this form belongs to
 *   wisps     how many loose wisps soften the outline
 *   hairs     true to show the wisps all over, for forms that are nothing but hair
 */
export async function furryMesh(renderer, form, { pattern, uniforms = {}, blocker = -1, layers = 40, detail = 24, tufts = 10, strands = 74, gather = 0.78, tuftDepth = 0.62, rootShade = 0.44, seed = 1, wisps = 0, wispWidth = 0.012, hairs = false }) {
  const common = { ...lightUniforms(blocker), ...uniforms, uSway: { value: new T.Vector3() }, uRootShade: { value: rootShade } };
  const coat = COAT.replace('//PATTERN', pattern);
  const material = new T.ShaderMaterial({
    ...softEdges,
    uniforms: {
      ...common,
      uTufts: { value: mapFor(renderer, { cells: tufts, strands: false, size: 512, seed }) },
      uStrands: { value: mapFor(renderer, { cells: strands, strands: true, size: 1024, seed: seed + 5 }) },
      uTuftCells: { value: tufts }, uGather: { value: gather }, uTuftDepth: { value: tuftDepth },
    },
    vertexShader: VERTEX,
    fragmentShader: coat + FRAGMENT,
  });
  const mesh = new T.Mesh(await coatGeometry(form, layers, detail), material);
  mesh.frustumCulled = false;
  if (wisps) {
    const loose = new T.Mesh(await wispGeometry(form, wisps, wispWidth, seed + 40), new T.ShaderMaterial({ ...softEdges, side: T.DoubleSide, uniforms: { ...common, uEverywhere: { value: hairs ? 1 : 0 } }, vertexShader: WISP_VERTEX, fragmentShader: coat + WISP_FRAGMENT }));
    loose.frustumCulled = false;
    mesh.add(loose);
  }
  return mesh;
}
