// Where each colour sits on the coat. Every colour is a plain name in a look's palette, so any part can
// be given a new one at any time.
import { linear } from './math.js';

import * as T from 'three';

export const HEAD_COLOURS = ['crown', 'back', 'mask', 'low', 'bridge', 'blush'];
export const HEAD_COAT = /* glsl */`
uniform vec3 uZone[${HEAD_COLOURS.length}];
uniform vec3 uEye;                 // direction of his left eye; both sides are alike
vec3 coatColour(vec3 d) {
  vec3 m = vec3(abs(d.x), d.y, d.z), about = (m - uEye) * vec3(1.0, 0.94, 1.0);
  float eye = length(about), front = smoothstep(0.05, 0.42, d.z), above = smoothstep(-0.10, 0.22, about.y);
  vec3 c = mix(uZone[0], uZone[1], smoothstep(0.45, -0.70, d.z + 0.35 * d.y));

  c = mix(c, uZone[2], 0.36 * smoothstep(0.80, 0.42, eye) * smoothstep(-0.10, 0.45, d.z));

  // Pale round the eyes and up to the brows, but not on the outer side, where the crown comes down.
  float inner = smoothstep(0.93, 0.76, m.x + 0.18 * max(about.y, 0.0));
  c = mix(c, uZone[2], smoothstep(0.55, 0.40, eye) * inner);
  // Down the bridge of the beak the crown fades out.
  c = mix(c, uZone[4], smoothstep(0.50, 0.08, m.x) * smoothstep(0.74, 0.06, d.y) * front * 0.92);
  // Cream from just below the eyes, with a soft pale edge.
  float low = smoothstep(-0.10, -0.38, d.y + 0.05 * m.x + 0.22 * smoothstep(0.50, -0.10, d.z)) * smoothstep(-0.24, 0.20, d.z);
  c = mix(mix(c, uZone[2], smoothstep(0.0, 0.45, low)), uZone[3], smoothstep(0.20, 0.85, low));
  c *= mix(vec3(1.0), vec3(0.96, 0.86, 0.74), smoothstep(-0.55, -0.85, d.y) * low);
  c = mix(c, uZone[5], 0.88 * exp(-pow(length((m - vec3(0.722, -0.395, 0.568)) * vec3(1.0, 1.42, 1.0)) / 0.172, 4.0)));

  // The sockets: a soft hollow between eye and beak, shade against the lash line, a crease over the lid.
  c *= mix(vec3(1.0), 0.64 * c / max(max(c.r, max(c.g, c.b)), 1e-3), exp(-pow(length((m - vec3(0.415, 0.290, 0.862)) * vec3(1.20, 0.80, 1.0)) / 0.150, 2.0)));
  c *= 1.0 - 0.26 * smoothstep(0.42, 0.345, eye) * mix(0.25, 1.0, above);
  c *= 1.0 - 0.26 * exp(-pow((eye - 0.440) / 0.026, 2.0)) * above;
  // Soft shade where the beak grows out of the down.
  c *= mix(vec3(1.0), vec3(0.80, 0.70, 0.55), 0.75 * exp(-pow(length((d - vec3(0.0, -0.27, 0.96)) * vec3(1.0, 0.80, 0.6)) / 0.270, 4.0)));
  return c;
}`;

export const BODY_COLOURS = ['crown', 'back', 'belly', 'bellyLow', 'mask'];
export const BODY_COAT = /* glsl */`
uniform vec3 uZone[${BODY_COLOURS.length}];
vec3 coatColour(vec3 d) {
  vec3 cream = mix(uZone[2], uZone[3], smoothstep(0.25, -0.85, d.y));
  vec3 c = mix(uZone[0], uZone[1], smoothstep(0.25, -0.65, d.z));
  // Below the wings his sides are pale, and lower down sides and back both fade into the cream.
  c = mix(c, uZone[4], 0.62 * smoothstep(0.20, -0.22, d.y) * smoothstep(-0.45, 0.20, d.z));
  c = mix(c, cream, smoothstep(-0.24, -0.62, d.y));
  float wide = 0.76 + 0.12 * smoothstep(0.5, -0.6, d.y);
  return mix(c, cream, smoothstep(wide + 0.10, wide - 0.10, abs(d.x)) * smoothstep(-0.04, 0.26, d.z));
}`;

const vec = hex => new T.Vector3(...linear(hex));

/** The colours one coat needs, plus `recolour(palette)` to change them. */
export function coatUniforms(names, palette) {
  const zone = names.map(name => vec(palette[name]));
  return { uniforms: { uZone: { value: zone } }, recolour: change => names.forEach((name, i) => zone[i].copy(vec(change[name]))) };
}
