// One copper coin, large. Its faces are struck: the dies in strike.js are heights, and here they become real relief (the surface is pushed out),
// fine shading (the slope of every edge), and wear: bright where fingers reach, dark and dull where they do not. Its edge is reeded.
import * as THREE from 'three';
import { heads, tails } from './strike.js';
import { painted } from '../../../lib/painted.js';
import { breath } from '../../../lib/breath.js';
import { compileFor } from '../../engine/compile.js';

export const RADIUS = 2.25, HALF = 0.15, REEDS = 180; // half its thickness is measured to the flat of a face
const RELIEF = 0.03; // how far the mesh really rises: more than this and the polar mesh shows steps along sharp edges
const STEEP = 15; // the light reads a deeper strike than the mesh has: low enough that a broad swell still turns the light, not only an edge
const EDGE_AT = 0.22; // how high the die stands where a face meets the edge: the rim has fallen back to the flat there

const FLAT = 'in vec3 position; out vec2 at; void main() { at = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
// from heights to slopes. Fine scratches and pits are added first, so the light has something to catch on up close. Alpha keeps how deep a place lies below what is around it
const SLOPES = `precision highp float; in vec2 at; out vec4 o; uniform sampler2D die; uniform float px, steep, size;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
  float high(vec2 p) {
    float h = 0.0; // the die comes in 256 steps: averaged over a few pixels so the steps do not show as contour lines
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) h += texture(die, p + vec2(i, j) * px * 1.5).r;
    h /= 9.0;
    vec2 c = p - 0.5; float r = length(c), a = atan(c.y, c.x);
    h += (noise(p * 1500.0) - 0.5) * 0.004 + (noise(p * 420.0) - 0.5) * 0.004; // the grain of the metal
    h += (noise(vec2(a * 260.0, r * 9.0)) - 0.5) * 0.004; // lines the die's own polishing left, running outward
    float nick = noise(p * 46.0 + 7.0); h -= smoothstep(0.82, 0.88, nick) * 0.016 * noise(p * 300.0); // small knocks
    vec2 s = vec2(p.x * 0.93 + p.y * 0.37, p.y * 0.93 - p.x * 0.37); h -= smoothstep(0.985, 1.0, noise(vec2(s.x * 900.0, s.y * 14.0))) * 0.014; // a few long scratches
    return h;
  }
  void main() {
    float l = high(at - vec2(px, 0.0)), r = high(at + vec2(px, 0.0)), d = high(at - vec2(0.0, px)), u = high(at + vec2(0.0, px));
    float l2 = high(at - vec2(px * 3.0, 0.0)), r2 = high(at + vec2(px * 3.0, 0.0)), d2 = high(at - vec2(0.0, px * 3.0)), u2 = high(at + vec2(0.0, px * 3.0));
    vec3 n = normalize(vec3((l - r) * 0.65 + (l2 - r2) * 0.35 / 3.0, (d - u) * 0.65 + (d2 - u2) * 0.35 / 3.0, 2.0 * px * steep));
    float here = high(at), round0 = 0.0;
    // how far a place lies below what stands around it, near and far: dirt gathers beside a letter and in the lap of a broad swell alike
    float turned = hash(at * 913.0) * 6.2832; // every place looks around itself at its own angle, or the dirt would lie in rings
    for (int i = 0; i < 18; i++) { float a = float(i) * 0.349 + turned; round0 += texture(die, at + vec2(cos(a), sin(a)) * px * size * (i % 3 == 0 ? 0.008 : i % 3 == 1 ? 0.017 : 0.045)).r; }
    o = vec4(n * 0.5 + 0.5, clamp(0.5 + (round0 / 18.0 - here) * 2.2, 0.0, 1.0));
  }`;

// gives back slopesOf(die) once the chip has its program ready, so painting them does not hold up the page
async function createSlopes(renderer, size) {
  const scene = new THREE.Scene(), eye = new THREE.Camera(), uniforms = { die: { value: null }, px: { value: 1 / size }, steep: { value: STEEP }, size: { value: size } };
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FLAT, fragmentShader: SLOPES, uniforms, depthTest: false }));
  sheet.frustumCulled = false;
  scene.add(sheet);
  const target = () => { const to = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); to.texture.anisotropy = 8; return to; };
  const sample = target();
  await compileFor(renderer, sample, scene, eye);
  sample.dispose();
  return (die) => {
    const to = target();
    let there = false;
    const paint = () => {
      if (there) return;
      const was = renderer.getRenderTarget();
      uniforms.die.value = die;
      renderer.setRenderTarget(to);
      renderer.render(scene, eye);
      renderer.setRenderTarget(was);
      there = true;
    };
    paint();
    // nobody far from the coin pays for its slopes: they are painted from the die again (voyage/engine/memory.js)
    Object.assign(to.texture.userData, { again: paint, drop() { to.dispose(); there = false; } });
    return to.texture;
  };
}

// copper as a coin wears: the high points rubbed bright and smooth, the low ones gone brown, dull and a little green
const WEAR = `
  { vec4 struck = texture2D(normalMap, vNormalMapUv); float low = struck.a - 0.5, lies = smoothstep(0.015, 0.16, low), rubbed = smoothstep(0.02, 0.14, -low);
    vec2 p = vNormalMapUv; float stain = sin(p.x * 17.0 + sin(p.y * 13.0) * 2.0) * sin(p.y * 19.0 + sin(p.x * 11.0) * 2.0) * 0.5 + 0.5;
    vec3 copper = mix(vec3(0.86, 0.45, 0.27), vec3(0.78, 0.37, 0.22), stain), bright = vec3(1.0, 0.7, 0.48), brown = mix(vec3(0.12, 0.055, 0.035), vec3(0.09, 0.15, 0.12), smoothstep(0.5, 0.9, stain) * 0.7);
    diffuseColor.rgb = mix(mix(copper, bright, rubbed * 0.85), brown, lies * 0.9);
    wearRough = mix(mix(0.3 + 0.1 * stain, 0.17, rubbed), 0.8, lies); wearMetal = mix(1.0, 0.5, lies); }`;

function copper(slope, die) {
  const material = new THREE.MeshPhysicalMaterial({ color: '#ffffff', metalness: 1, roughness: 0.4, normalMap: slope, normalScale: new THREE.Vector2(1, 1), displacementMap: die, displacementScale: RELIEF, displacementBias: 0, envMapIntensity: 1.15 });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'float wearRough = 0.4, wearMetal = 1.0;\nvoid main() {')
      .replace('#include <color_fragment>', `#include <color_fragment>\n${WEAR}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = wearRough;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = wearMetal;');
  };
  return material;
}

// a round face as rings of points, close enough together for the die to push them into relief
function faceGeometry(rings, around) {
  const at = [], uv = [], index = [];
  for (let j = 0; j <= rings; j++) for (let i = 0; i <= around; i++) {
    const r = j / rings, a = (i / around) * Math.PI * 2, x = Math.cos(a) * r, y = Math.sin(a) * r;
    at.push(x * RADIUS, y * RADIUS, 0);
    uv.push(0.5 + x * 0.5, 0.5 + y * 0.5);
  }
  for (let j = 0; j < rings; j++) for (let i = 0; i < around; i++) { const a = j * (around + 1) + i, b = a + around + 1; if (j) index.push(a, b + 1, a + 1); index.push(a, b, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(at.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
  g.setIndex(index);
  return g;
}

// the edge: a band of rounded ridges, running in to meet both faces. Every ridge is bright on its crest and dark in the groove beside it
function edgeGeometry(per) {
  const high = HALF + EDGE_AT * RELIEF, rows = [[-high, 0, 0], [-high + 0.03, 1, 1], [0, 1, 1], [high - 0.03, 1, 1], [high, 0, 0]], around = REEDS * per, at = [], tone = [], index = [], bright = new THREE.Color('#f2a77a'), dark = new THREE.Color('#5a2c18');
  const c = new THREE.Color();
  for (const [z, deep, out] of rows) for (let i = 0; i <= around; i++) {
    const a = (i / around) * Math.PI * 2, ridge = Math.pow(0.5 + 0.5 * Math.cos(a * REEDS), 0.6), r = RADIUS + out * 0.012 + deep * ridge * 0.022;
    at.push(Math.cos(a) * r, Math.sin(a) * r, z);
    c.copy(dark).lerp(bright, deep ? 0.25 + 0.75 * ridge : 0.8);
    tone.push(c.r, c.g, c.b);
  }
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < around; i++) { const a = j * (around + 1) + i, b = a + around + 1; index.push(a, a + 1, b + 1, a, b + 1, b); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(tone, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// The coin stands in the plane of x and y. Heads looks along +z, tails along -z
export async function createCoin(renderer, { small }) {
  const size = small ? 1024 : 2048, g = new THREE.Group(), [rings, around] = small ? [64, 180] : [110, 300], slopesOf = await createSlopes(renderer, size);
  const face = (draw, way) => {
    // a die is grey, so one number a dot says all of it
    const die = painted(size, size, draw, { color: false });
    die.format = THREE.RedFormat;
    die.anisotropy = 1;
    // striking a die again would hold the page up for longer than a picture lasts, so the card keeps its small copy. The slopes are painted from it
    die.userData.drop = () => {};
    const mesh = new THREE.Mesh(faceGeometry(rings, around), copper(slopesOf(die), die));
    mesh.position.z = way * HALF;
    mesh.rotation.y = way > 0 ? 0 : Math.PI;
    g.add(mesh);
    return mesh;
  };
  const front = face(heads, 1);
  await breath();
  const back = face(tails, -1);
  await breath();
  const edge = new THREE.Mesh(edgeGeometry(small ? 6 : 10), new THREE.MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, metalness: 1, roughness: 0.34, envMapIntensity: 1.15 }));
  g.add(edge);
  return { g, front, back, edge };
}
