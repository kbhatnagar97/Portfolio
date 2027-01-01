// The fluffy coat. Each furry form is wrapped in thin layers; every layer keeps only the slices of
// the strands that reach it. Strands lean along the comb direction and gather into soft pointed tufts.
// The skin the layers lie on and the loose wisps are grown by tools/bake-mitthu.mjs and read by shapes.js.
import { LIGHT, lightUniforms, softEdges } from './light.js';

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
  gl_FragColor = uStrands ? vec4(id.x, sqrt(best) * uCells * 0.5, id.y, 1.0) : vec4(d + toCentre, id.x);
}`;

/** A texture wrapped round a sphere: strand by strand detail, or the tufts that strands gather into. */
function cellMap(renderer, { cells, strands, size, seed }) {
  const target = new T.WebGLCubeRenderTarget(size, {
    // what a strand is told fits in ten bits. Where the middle of its tuft lies does not
    ...(strands ? { type: 'UNSIGNED_INT_2_10_10_10_REV', internalFormat: 'RGB10_A2' } : { type: T.HalfFloatType }), generateMipmaps: strands, depthBuffer: false,
    minFilter: strands ? T.LinearMipmapLinearFilter : T.NearestFilter,
    magFilter: strands ? T.LinearFilter : T.NearestFilter,
  });
  let there = false;
  const paint = () => {
    if (there) return;
    const material = new T.ShaderMaterial({
      side: T.BackSide, depthTest: false, blending: T.NoBlending,
      uniforms: { uCells: { value: cells }, uSeed: { value: seed }, uStrands: { value: strands } },
      vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: CELLS,
    });
    const scene = new T.Scene(), box = new T.Mesh(new T.BoxGeometry(2, 2, 2), material);
    scene.add(box);
    new T.CubeCamera(0.1, 10, target).update(renderer, scene);
    box.geometry.dispose(); material.dispose();
    there = true;
  };
  paint();
  // the largest pictures of the whole page: nobody far from him pays for them (voyage/engine/memory.js)
  Object.assign(target.texture.userData, { again: paint, drop() { target.dispose(); there = false; } });
  return target.texture;
}

const maps = new Map();
function mapFor(renderer, options) {
  const key = JSON.stringify(options);
  if (!maps.has(key)) maps.set(key, cellMap(renderer, options));
  return maps.get(key);
}

/** Two triangles for every square of the grid that gridDirections in math.js lays over a ball. */
function gridIndex(detail) {
  const row = detail + 1, index = new (6 * row * row > 65535 ? Uint32Array : Uint16Array)(36 * detail * detail);
  let at = 0;
  for (let face = 0; face < 6; face++) for (let j = 0; j < detail; j++) for (let i = 0; i < detail; i++) {
    const k = face * row * row + j * row + i;
    index.set([k, k + 1, k + row + 1, k, k + row + 1, k + row], at);
    at += 6;
  }
  return index;
}

/**
 * Layers of coat over a rounded form.
 *   skin     what the bake grew at every corner of the grid: position, normal, aDir (the way out from the middle),
 *            aComb (which way the coat lies, and how flat), aLength (how long it is there) and aTufted
 *            (1 where it gathers into little feathers, 0 where it is fine as velvet), and detail, how fine the grid is
 */
function coatGeometry(skin, layers) {
  const geometry = new T.InstancedBufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['aDir', 3], ['aComb', 3], ['aLength', 1], ['aTufted', 1]]) geometry.setAttribute(name, new T.BufferAttribute(skin[name], size));
  geometry.setIndex(new T.BufferAttribute(gridIndex(skin.detail), 1));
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
  vec3 fromCentre = d - tuft.xyz;
  float reach = length(fromCentre) * uTuftCells / (1.0 - gather);
  vec3 root = normalize(tuft.xyz + fromCentre / (1.0 - gather));
  vec4 strand = textureCube(uStrands, root);
  strand.g *= 2.0; // kept at half its size, or it would not fit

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

/** One narrow strip for every wisp the bake grew: where it is rooted, which way it leans, and its length, width, tone and tuftedness. */
function wispGeometry(wisps) {
  const rows = 5, position = [], index = [];
  for (let j = 0; j <= rows; j++) {
    position.push(-1, j / rows, 0, 1, j / rows, 0);
    if (j < rows) index.push(2 * j, 2 * j + 1, 2 * j + 3, 2 * j, 2 * j + 3, 2 * j + 2);
  }
  const geometry = new T.InstancedBufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(position), 3));
  geometry.setIndex(index);
  for (const [name, size] of [['aRoot', 3], ['aNormal', 3], ['aComb', 3], ['aDir', 3], ['aWisp', 4]]) geometry.setAttribute(name, new T.InstancedBufferAttribute(wisps[name], size));
  geometry.instanceCount = wisps.count;
  return geometry;
}

/**
 * A furry form ready to add to the rig.
 *   skin      the grid the coat is layered over, as in coatGeometry
 *   wisps     the loose wisps that soften its outline, if it has any
 *   pattern   shader source that defines `vec3 coatColour(vec3 dir)` and its uniforms
 *   blocker   index of the shadow stand-in this form belongs to
 *   hairs     true to show the wisps all over, for forms that are nothing but hair
 *   fine      dots along each side of the two pictures wrapped round the form: the one of its tufts and the one of its strands
 */
export function furryMesh(renderer, { skin, wisps }, { pattern, uniforms = {}, blocker = -1, layers = 40, tufts = 10, strands = 74, gather = 0.78, tuftDepth = 0.62, rootShade = 0.44, seed = 1, hairs = false, fine = [512, 1024] }) {
  const common = { ...lightUniforms(blocker), ...uniforms, uSway: { value: new T.Vector3() }, uRootShade: { value: rootShade } };
  const coat = COAT.replace('//PATTERN', pattern);
  const material = new T.ShaderMaterial({
    ...softEdges,
    uniforms: {
      ...common,
      uTufts: { value: mapFor(renderer, { cells: tufts, strands: false, size: fine[0], seed }) },
      uStrands: { value: mapFor(renderer, { cells: strands, strands: true, size: fine[1], seed: seed + 5 }) },
      uTuftCells: { value: tufts }, uGather: { value: gather }, uTuftDepth: { value: tuftDepth },
    },
    vertexShader: VERTEX,
    fragmentShader: coat + FRAGMENT,
  });
  const mesh = new T.Mesh(coatGeometry(skin, layers), material);
  mesh.frustumCulled = false;
  if (wisps) {
    const loose = new T.Mesh(wispGeometry(wisps), new T.ShaderMaterial({ ...softEdges, side: T.DoubleSide, uniforms: { ...common, uEverywhere: { value: hairs ? 1 : 0 } }, vertexShader: WISP_VERTEX, fragmentShader: coat + WISP_FRAGMENT }));
    loose.frustumCulled = false;
    mesh.add(loose);
  }
  return mesh;
}
