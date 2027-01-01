// One studio lights every part of the bird, so feathers, beak and eyes sit in the same soft daylight.
// All lighting is worked out in world space; the bird turns, the lights stay.

import * as T from 'three';

/** Round stand-ins for the big forms. They cast the soft shadows between head, body and wings. */
export const MAX_BLOCKERS = 5;

export const shared = {
  uTime: { value: 0 },
  uBlockers: { value: Array.from({ length: MAX_BLOCKERS }, () => new T.Vector4(0, -99, 0, 0.001)) },
};

export const LIGHT = /* glsl */`
uniform vec4 uBlockers[${MAX_BLOCKERS}];
uniform float uIgnore;            // the blocker this part belongs to, which must not shade itself

const vec3 KEY_DIR  = vec3(0.436, 0.655, 0.617);
const vec3 KEY      = vec3(1.00, 0.925, 0.80) * 1.42;
const vec3 FILL_DIR = vec3(-0.845, 0.169, 0.507);
const vec3 FILL     = vec3(0.86, 0.94, 1.00) * 0.20;
const vec3 RIM_DIR  = vec3(-0.487, 0.487, -0.725);
const vec3 RIM      = vec3(1.00, 0.95, 0.88) * 1.05;
const vec3 RIM2_DIR = vec3(0.70, 0.30, -0.65);
const vec3 RIM2     = vec3(0.90, 0.97, 1.00) * 0.55;
const vec3 SKY      = vec3(0.96, 0.98, 1.00) * 0.36;
const vec3 GROUND   = vec3(1.00, 0.82, 0.64) * 0.38;

float softShadow(vec3 p, vec3 dir) {
  float lit = 1.0;
  for (int i = 0; i < ${MAX_BLOCKERS}; i++) {
    if (abs(float(i) - uIgnore) < 0.5) continue;
    vec3 to = uBlockers[i].xyz - p;
    float along = dot(to, dir);
    if (along < 0.0) continue;
    float miss = sqrt(max(0.0, dot(to, to) - along * along)) - uBlockers[i].w;
    float soft = 0.10 + 0.34 * along;
    lit *= mix(0.30, 1.0, smoothstep(-soft, soft, miss));
  }
  return lit;
}

float nearShade(vec3 p, vec3 n) {
  float open = mix(0.76, 1.0, smoothstep(-0.05, 0.75, p.y));      // the ground takes some light away
  for (int i = 0; i < ${MAX_BLOCKERS}; i++) {
    if (abs(float(i) - uIgnore) < 0.5) continue;
    vec3 to = uBlockers[i].xyz - p;
    float l = max(length(to), 1e-4);
    float size = uBlockers[i].w / max(l, uBlockers[i].w);
    open *= 1.0 - 0.72 * clamp(0.35 + 0.65 * dot(n, to / l), 0.0, 1.0) * size * size;
  }
  return open;
}

/** What a shiny surface sees: a warm room, one tall window and a softer one opposite. */
vec3 room(vec3 r) {
  vec3 c = mix(vec3(0.62, 0.47, 0.36), vec3(0.93, 0.95, 0.96), smoothstep(-0.75, 0.75, r.y));
  c = mix(c, vec3(0.30, 0.33, 0.36), smoothstep(0.0, 0.5, 0.42 - abs(r.y + 0.12)) * 0.25);
  vec2 w = vec2(dot(r, normalize(cross(vec3(0.0, 1.0, 0.0), KEY_DIR))), dot(r, normalize(cross(KEY_DIR, cross(vec3(0.0, 1.0, 0.0), KEY_DIR)))));
  float window = step(0.0, dot(r, KEY_DIR)) * smoothstep(0.36, 0.26, abs(w.x)) * smoothstep(0.42, 0.32, abs(w.y));
  c += vec3(1.0, 0.97, 0.90) * window * 3.4;
  c += vec3(0.85, 0.94, 1.0) * smoothstep(0.80, 0.93, dot(r, FILL_DIR)) * 1.1;
  return c;
}

float ggx(vec3 n, vec3 h, float rough) {
  float a = rough * rough, a2 = a * a, d = max(dot(n, h), 0.0);
  float q = d * d * (a2 - 1.0) + 1.0;
  return a2 / (3.14159 * q * q);
}

/** Feathers seen edge-on let the daylight behind them through, so a fluffy form pales towards its outline. */
vec3 halo(vec3 albedo, vec3 skin, vec3 toEye) { return (albedo * 0.34 + 0.085) * pow(1.0 - clamp(dot(skin, toEye), 0.0, 1.0), 1.5); }

float wrap(float d, float w) { return clamp((d + w) / (1.0 + w), 0.0, 1.0); }
`;

/** Values every part's material needs, on top of its own. */
export const lightUniforms = (ignore = -1) => ({ uBlockers: shared.uBlockers, uTime: shared.uTime, uIgnore: { value: ignore } });

/**
 * Coverage goes out as alpha for the graphics chip's own edge smoothing, while the stored alpha is
 * always set to 0, which this renderer reads as "painted" (see stage.js). That keeps fluffy edges
 * clean on a see-through page.
 */
export const softEdges = {
  alphaToCoverage: true,
  transparent: false,
  blending: T.CustomBlending,
  blendEquation: T.AddEquation, blendSrc: T.OneFactor, blendDst: T.ZeroFactor,
  blendEquationAlpha: T.AddEquation, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.ZeroFactor,
};
