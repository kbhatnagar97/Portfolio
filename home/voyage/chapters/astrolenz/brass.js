// Dark brass, and brass with a scale cut into it. The cuts are worked out by the shader, not read from a picture,
// so a degree mark stays a clean groove however close the lens comes. Figures and enamel come from a soft picture that is cut at its middle grey, which stays crisp too.
import * as THREE from 'three';

export const BRASS = '#96692a';
const CUT_WIDE = 0.0032, CUT_DEEP = 0.0034, RAISED = 0.0035; // in the scene's own measure

const DECLARE = /* glsl */`
  uniform vec3 uCount; uniform vec4 uTick, uLines; uniform vec2 uSize, uCut; uniform float uEdge, uRaise, uFigures; uniform sampler2D uReliefA, uReliefB; uniform vec3 uEnamel[12];
  struct Cut { float high, dark, glass, figure, pool; };
  float cutHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float cutNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(cutHash(i), cutHash(i + vec2(1.0, 0.0)), f.x), mix(cutHash(i + vec2(0.0, 1.0)), cutHash(i + vec2(1.0, 1.0)), f.x), f.y); }
  // the picture is in two halves, side by side round the ring
  vec2 figuresAt(vec2 uv, vec2 dx, vec2 dy) { vec2 q = vec2(fract(uv.x) * 2.0, uv.y); dx.x *= 2.0; dy.x *= 2.0; return q.x < 1.0 ? textureGrad(uReliefA, q, dx, dy).rg : textureGrad(uReliefB, vec2(q.x - 1.0, q.y), dx, dy).rg; }
  Cut cutAt(vec2 uv, vec2 dx, vec2 dy, float fine) {
    Cut c; c.high = 0.0; c.dark = 0.0; c.glass = 0.0; c.figure = 0.0; c.pool = 0.0;
    float v = uEdge > 1.5 ? min(uv.y, 1.0 - uv.y) : uEdge > 0.5 ? 1.0 - uv.y : uv.y, groove = 0.0;
    if (uCount.x > 0.5) {
      float x = uv.x * uCount.x, n = floor(x + 0.5), off = abs(x - n) / uCount.x * uSize.x;
      float len = mod(n, uCount.z) < 0.5 ? uTick.w : mod(n, uCount.y) < 0.5 ? uTick.z : uTick.y, soft = uCut.x / uSize.y;
      groove = (1.0 - smoothstep(0.0, uCut.x, off)) * smoothstep(uTick.x - soft, uTick.x, v) * (1.0 - smoothstep(uTick.x + len - soft, uTick.x + len, v)) * fine;
    }
    for (int i = 0; i < 4; i++) if (uLines[i] >= 0.0) groove = max(groove, 1.0 - smoothstep(0.0, uCut.x, abs(uv.y - uLines[i]) * uSize.y));
    c.high = -groove * uCut.y; c.dark = groove;
    if (uFigures > 0.5) {
      vec2 f = figuresAt(uv, dx, dy);
      c.figure = smoothstep(0.42, 0.58, f.r); c.glass = smoothstep(0.44, 0.56, f.g) * (1.0 - c.figure); c.pool = smoothstep(0.5, 0.98, f.g) * (1.0 - smoothstep(0.05, 0.45, f.r));
      c.high += smoothstep(0.3, 0.7, f.r) * uRaise - smoothstep(0.35, 0.65, f.g) * uRaise * 0.5;
    }
    return c;
  }
  vec3 cutNormal(vec3 at, vec3 n, vec2 slope, float facing) {
    vec3 sx = dFdx(at), sy = dFdy(at), r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1) * facing;
    return normalize(abs(det) * n - sign(det) * (slope.x * r1 + slope.y * r2));
  }`;

const MEASURE = /* glsl */`
  vec2 cutDx = dFdx(vUv), cutDy = dFdy(vUv); float cutFine = uCount.x > 0.5 ? smoothstep(1.3, 3.6, 1.0 / (uCount.x * max(1e-6, fwidth(vUv.x)))) : 1.0;
  Cut cut = cutAt(vUv, cutDx, cutDy, cutFine);
  float cutTurned = cutNoise(vec2(vUv.x * uSize.x * 2.0, vUv.y * uSize.y * 420.0)) * 0.7 + cutNoise(vUv * uSize * 5.0) * 0.3;`;

const COLOR = /* glsl */`
  // enamel is glass over metal that was engine turned first: fine waves show through it, and it lies deeper in the middle of a field
  float cutWaves = 0.5 + 0.5 * sin(vUv.x * uSize.x * 230.0 + sin(vUv.y * uSize.y * 70.0) * 2.4), cutSeen = smoothstep(1.5, 5.0, 0.0273 / max(1e-6, fwidth(vUv.x) * uSize.x));
  vec3 cutEnamel = uEnamel[int(clamp(floor(fract(vUv.x) * 12.0), 0.0, 11.0))] * mix(0.8, 0.62 + 0.5 * cutWaves, cutSeen) * mix(1.25, 0.8, cut.pool);
  diffuseColor.rgb *= 0.92 + 0.14 * cutTurned;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.5, cut.figure);
  diffuseColor.rgb = mix(diffuseColor.rgb, cutEnamel, cut.glass);
  diffuseColor.rgb *= mix(1.0, 0.07, cut.dark);`;

const ROUGH = /* glsl */`
  roughnessFactor = mix(roughnessFactor * (0.8 + 0.4 * cutTurned), 0.2, cut.figure);
  roughnessFactor = mix(roughnessFactor, 0.07, cut.glass);
  roughnessFactor = mix(roughnessFactor, 0.9, cut.dark);`;

const METAL = /* glsl */`metalnessFactor = mix(metalnessFactor, 0.0, cut.glass);`;

const NORMAL = /* glsl */`
  normal = cutNormal(-vViewPosition, normal, vec2(cutAt(vUv + cutDx, cutDx, cutDy, cutFine).high - cut.high, cutAt(vUv + cutDy, cutDx, cutDy, cutFine).high - cut.high), faceDirection);`;

const value = (v) => ({ value: v });
const empty = new THREE.Texture();

// around, across: how long and how wide the face is. ticks: how many round the ring, every which one is medium and long.
// lengths: how far the three kinds of tick reach across, as parts of the width, starting at `from`. edge: 'low', 'high' or 'both' sides.
// lines: grooves that run all the way round, as parts of the width. figures: [left half, right half] pictures, red raised, green enamel. enamel: twelve colors round the ring
export function engravedBrass({ around, across, ticks = 360, medium = 5, long = 10, lengths = [0.12, 0.2, 0.3], from = 0, edge = 'low', lines = [], figures = null, enamel = null, color = BRASS, rough = 0.3 }) {
  const u = {
    uCount: value(new THREE.Vector3(ticks, medium, long)), uTick: value(new THREE.Vector4(from, ...lengths)), uLines: value(new THREE.Vector4(...[...lines, -1, -1, -1, -1].slice(0, 4))), uSize: value(new THREE.Vector2(around, across)),
    uCut: value(new THREE.Vector2(CUT_WIDE, CUT_DEEP)), uEdge: value({ low: 0, high: 1, both: 2 }[edge]), uRaise: value(RAISED), uFigures: value(figures ? 1 : 0), uReliefA: value(figures?.[0] || empty), uReliefB: value(figures?.[1] || empty),
    uEnamel: value((enamel || Array(12).fill('#000')).map((c) => new THREE.Color(c))),
  };
  const material = new THREE.MeshPhysicalMaterial({ color, metalness: 1, roughness: rough });
  material.defines = { ...material.defines, USE_UV: '' };
  if (figures) material.userData.holds = figures; // only the shader knows of them
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${DECLARE}`)
      .replace('#include <map_fragment>', `${MEASURE}\n#include <map_fragment>\n${COLOR}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${ROUGH}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${METAL}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${NORMAL}`);
  };
  material.customProgramCacheKey = () => 'engraved brass';
  return material;
}

// the same metal without cuts: one for parts that were turned on a lathe, one polished
export const brass = (rough = 0.3, color = BRASS) => new THREE.MeshPhysicalMaterial({ color, metalness: 1, roughness: rough });
