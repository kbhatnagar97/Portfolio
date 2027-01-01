// What his gold visor mirrors on the flight: the river running away ahead of him, the spark's line, and the eight worlds that wait at the end of it.
// The astronaut is shared by the whole page, so the mirror is laid into his own visor paint and shows only while this chapter says so.
import * as THREE from 'three';

const WORLDS = 8;
// The picture itself, in the shader's own words, so the helmet's glass can show the very same thing while the lens goes through it
export const RIVER = `
  uniform vec3 riverAhead, trailFrom, worldTints[${WORLDS}]; uniform vec4 worldsAt[${WORLDS}]; uniform float mirrorSeen, mirrorStamp, mirrorFlow;
  float chance(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  // the river as he sees it: discs of light streaming out of one far point
  vec3 riverMirrored(vec3 r, vec3 s) {
    vec3 side = normalize(cross(riverAhead, vec3(0.0, 1.0, 0.0))), over = cross(side, riverAhead);
    float along = dot(r, riverAhead), round0 = atan(dot(r, over), dot(r, side)), off = acos(clamp(along, -1.0, 1.0)), deep = log(tan(clamp(off, 0.003, 3.1) * 0.5));
    vec3 c = vec3(0.04, 0.12, 0.5) * exp(-off * off * 1.4) + vec3(0.5, 0.75, 1.0) * exp(-off * off * 60.0) * 0.9;
    for (int layer = 0; layer < 3; layer++) {
      float n = layer == 0 ? 12.0 : layer == 1 ? 20.0 : 34.0, k = n / 6.28318;
      vec2 q = vec2(round0 * k, deep * k - mirrorFlow * (0.5 + 0.35 * float(layer))), cell = floor(q) + float(layer) * 31.0, f = fract(q) - 0.5;
      float seed = chance(cell);
      if (seed > 0.62) continue;
      vec2 at = (vec2(chance(cell + 3.1), chance(cell + 7.7)) - 0.5) * 0.44; float size = 0.15 + 0.2 * chance(cell + 1.3), d = length(f - at) / size;
      vec3 tint = seed < 0.44 ? mix(vec3(0.05, 0.24, 1.0), vec3(0.3, 0.8, 1.0), chance(cell + 5.0)) : seed < 0.52 ? vec3(0.42, 0.3, 1.0) : seed < 0.58 ? vec3(0.8, 0.94, 1.0) : vec3(1.0, 0.62, 0.3);
      c += tint * smoothstep(1.0, 0.84, d) * (0.4 + 0.8 * smoothstep(0.45, 0.95, d)) * (0.35 + 0.9 * chance(cell + 9.0)) * smoothstep(0.015, 0.12, off) * smoothstep(2.6, 1.2, off);
    }
    // the worlds, each a bead with a bright rim, the nearer the bigger
    for (int i = 0; i < ${WORLDS}; i++) {
      float d = sqrt(max(0.0, 2.0 - 2.0 * dot(r, worldsAt[i].xyz))) / worldsAt[i].w;
      c = mix(c, worldTints[i] * (0.5 + 1.7 * smoothstep(0.5, 0.95, d)) + 0.25 * exp(-d * d * 9.0), smoothstep(1.0, 0.88, d));
      c += worldTints[i] * exp(-d * d * 0.5) * 0.3;
    }
    // the gold line, from where it passes him to the spark
    vec3 across = normalize(cross(s, trailFrom)); float run = atan(dot(r, cross(across, s)), dot(r, s)), far = acos(clamp(dot(s, trailFrom), -1.0, 1.0));
    c += vec3(1.0, 0.7, 0.3) * exp(-pow(dot(r, across) / 0.006, 2.0)) * step(0.0, run) * smoothstep(far, far * 0.5, run) * 2.4;
    return c;
  }`;
const PAINT = `{ float mine = mirrorSeen * step(abs(time - mirrorStamp), 0.25); if (mine > 0.0) c = mix(c, c * 0.3 + riverMirrored(r, s) * vec3(1.0, 1.25, 2.1), mine); }
  `;
const HEAD = 'precision highp float;', BEFORE = 'vec3 gold =';

// worlds: where the eight worlds stand. tints: their colors. Gives back nothing to draw: it only repaints his visor, once it has met him
export function createMirror({ worlds, tints }) {
  const value = (v) => ({ value: v });
  const u = { riverAhead: value(new THREE.Vector3(0, 0, 1)), trailFrom: value(new THREE.Vector3(1, 0, 0)), worldsAt: value(worlds.map(() => new THREE.Vector4(0, 0, 1, 0.01))), worldTints: value(tints.map((tint) => new THREE.Color(tint))), mirrorSeen: value(0), mirrorStamp: value(-1e9), mirrorFlow: value(0) };
  const to = new THREE.Vector3();
  let flow = 0;
  return {
    u,
    // man: the astronaut. A visor painted some other way than we know is left alone
    attach(man) {
      const paint = man.visor.material;
      if (!paint.isShaderMaterial || paint.uniforms.mirrorSeen || !paint.fragmentShader.includes(HEAD) || !paint.fragmentShader.includes(BEFORE)) return;
      Object.assign(paint.uniforms, u);
      paint.fragmentShader = paint.fragmentShader.replace(HEAD, HEAD + RIVER).replace(BEFORE, PAINT + BEFORE);
      paint.needsUpdate = true;
    },
    // seen: how much of the mirror shows. at: where his helmet is. next: the place the river runs to. behind: a place on the spark's line that he has passed
    set(ctx, { seen, at, next, behind }) {
      flow += ctx.dt * (0.35 + ctx.heat * 2.2);
      u.mirrorSeen.value = seen;
      u.mirrorStamp.value = ctx.t;
      u.mirrorFlow.value = flow;
      u.riverAhead.value.copy(next).sub(at).normalize();
      u.trailFrom.value.copy(behind).sub(at).normalize();
      worlds.forEach((place, i) => { const far = to.copy(place).sub(at).length(); u.worldsAt.value[i].set(to.x / far, to.y / far, to.z / far, 0.03 + 5 / far); });
    },
  };
}
