// Big, deep, glossy eyes. The iris sits below a clear dome, so it shifts as he turns; lids are cut
// from a second, slightly larger ball, so any shape from wide open to a happy squint is one curve.
import { add, linear, mix, normalize, scale, seeded } from './math.js';
import { LIGHT, lightUniforms, softEdges } from './light.js';
import { facing, featherBunch } from './feathers.js';

import * as T from 'three';

const LIDS = /* glsl */`
uniform vec2 uOpening;            // half width and half height of the open eye, on a ball of radius 1
uniform float uUpper, uLower;     // where each lid sits: 1 and -1 when wide open, equal when shut
float arch(float x) { float a = min(abs(x) / uOpening.x, 1.0); return pow(1.0 - pow(a, 2.3), 1.0 / 2.3); }
float upperEdge(float x) { return uOpening.y * uUpper * arch(x); }
float lowerEdge(float x) { return uOpening.y * uLower * arch(x); }
/** How far a point is outside the socket, the shape of the eye wide open. */
float socket(vec2 p) {
  vec2 q = abs(p) / uOpening;
  return (pow(pow(q.x, 2.3) + pow(q.y, 2.3), 1.0 / 2.3) - 1.0) * min(uOpening.x, uOpening.y);
}
/** How far a point is outside the opening the lids leave. Negative inside. */
float outside(vec2 p) {
  // Wide open, the eye is one rounded shape; nearly shut, it is the gap between two curves.
  float half2 = p.y > 0.0 ? uOpening.y * max(uUpper, 0.05) : uOpening.y * max(-uLower, 0.05);
  vec2 q = abs(p) / vec2(uOpening.x, half2);
  float round2 = (pow(pow(q.x, 2.3) + pow(q.y, 2.3), 1.0 / 2.3) - 1.0) * min(uOpening.x, half2);
  float over = abs(p.x) - uOpening.x;
  if (over > 0.0) return mix(length(vec2(over, p.y)), round2, smoothstep(0.15, 0.5, min(uUpper, -uLower)));
  float e = 0.004;
  float slopeUp = (upperEdge(p.x + e) - upperEdge(p.x - e)) / (2.0 * e), slopeLow = (lowerEdge(p.x + e) - lowerEdge(p.x - e)) / (2.0 * e);
  float gap = max((p.y - upperEdge(p.x)) / sqrt(1.0 + slopeUp * slopeUp), (lowerEdge(p.x) - p.y) / sqrt(1.0 + slopeLow * slopeLow));
  return mix(gap, round2, smoothstep(0.15, 0.5, min(uUpper, -uLower)));
}`;

const VERTEX = /* glsl */`
varying vec3 vBall, vWorld, vNormalW;
void main() {
  vBall = normalize(position);
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const BALL = /* glsl */`
varying vec3 vBall, vWorld, vNormalW;
uniform mat4 modelMatrix;
uniform vec3 uGaze, uIrisInner, uIrisOuter, uIrisGlow, uWhite;
uniform float uIris, uPupil, uSparkle;
${LIGHT}
${LIDS}
float hash(float n) { return fract(sin(n) * 43758.5453); }
float noise(float x) { float i = floor(x), f = fract(x); return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f)); }

/** A window mirrored in the eye: crisp and rounded. */
float glint(vec2 p, vec2 centre, vec2 size, float blur) {
  vec2 q = abs((p - centre) / size);
  return 1.0 - smoothstep(1.0 - blur, 1.0 + blur, length(q));
}

void main() {
  mat3 turn = mat3(modelMatrix);
  vec3 ball = normalize(vBall), v = normalize(cameraPosition - vWorld);
  if (ball.z < 0.0 || socket(ball.xy) > 0.012) discard;
  vec3 vLocal = normalize(v * turn);
  vec3 gaze = normalize(uGaze);
  vec3 across = normalize(cross(vec3(0.0, 1.0, 0.0), gaze)), upward = cross(gaze, across);

  // Follow the view ray through the clear dome down to the iris.
  float plane = sqrt(1.0 - uIris * uIris) - 0.05;
  vec3 ray = refract(-vLocal, ball, 1.0 / 1.30);
  float travel = (plane - dot(ball, gaze)) / min(dot(ray, gaze), -0.05);
  vec3 hit = ball + ray * travel;
  vec2 iris = vec2(dot(hit, across), dot(hit, upward)) / uIris;
  float r = length(iris), angle = atan(iris.y, iris.x);
  float onSurface = length(ball - gaze * dot(ball, gaze)) / uIris;
  float soft = fwidth(r) + 0.012;

  float fibres = noise(angle * 17.0 + 3.0) * 0.4 + noise(angle * 41.0 + r * 3.0) * 0.35 + noise(angle * 83.0) * 0.25;
  // Nearly black at the top, warm brown round the middle, and amber where light pools at the bottom.
  vec3 colour = mix(uIrisInner, uIrisOuter, smoothstep(0.55, 0.80, r));
  colour = mix(colour, uIrisGlow, smoothstep(0.10, -0.95, iris.y) * smoothstep(0.50, 0.84, r));
  colour *= (0.66 + 0.68 * fibres) * mix(1.0, 0.42, smoothstep(-0.30, 0.80, iris.y)) * mix(1.0, 0.16, smoothstep(0.84, 1.0, r));
  // A little of the sky, faintly violet, caught in the upper part of the iris.
  colour += vec3(0.16, 0.13, 0.34) * smoothstep(0.35, 0.95, dot(iris, normalize(vec2(-0.85, 0.52)))) * smoothstep(1.0, 0.75, r) * 0.80;
  colour = mix(colour, vec3(0.006, 0.005, 0.009), 1.0 - smoothstep(uPupil - 0.05, uPupil + 0.04, r));
  colour += vec3(0.010, 0.026, 0.050) * smoothstep(0.85, 0.10, length(iris - vec2(-0.12, 0.42))) * smoothstep(-0.10, 0.25, iris.y);

  vec3 n = normalize(vNormalW);
  float upper = upperEdge(ball.x), lower = lowerEdge(ball.x);
  float shade = mix(0.46, 1.0, smoothstep(0.0, 0.34, upper - ball.y)) * mix(0.80, 1.0, smoothstep(0.0, 0.16, ball.y - lower));
  shade *= mix(0.70, 1.0, smoothstep(0.0, 0.22, -outside(ball.xy)));
  vec3 light = (KEY * wrap(dot(n, KEY_DIR), 0.6) + FILL * wrap(dot(n, FILL_DIR), 0.5) + mix(GROUND, SKY, n.y * 0.5 + 0.5)) * shade;
  vec3 white = uWhite * light * mix(vec3(1.0, 0.90, 0.88), vec3(1.0), smoothstep(0.0, 0.16, -outside(ball.xy)));
  float irisMask = 1.0 - smoothstep(1.0 - soft, 1.0 + soft, onSurface);
  vec3 picture = mix(white, colour * (light * 0.62 + 0.55), irisMask);

  // The dome bulges over the iris, which bends reflections there.
  vec3 domed = normalize(ball + (ball - gaze * dot(ball, gaze)) * 0.55 * irisMask);
  vec3 nWorld = normalize(turn * domed);
  vec3 nView = normalize(mat3(viewMatrix) * nWorld);
  float facing = 1.0 - max(dot(nWorld, v), 0.0);
  picture += mix(GROUND, SKY, reflect(-v, nWorld).y * 0.5 + 0.5) * (0.02 + 0.70 * pow(facing, 4.0)) * shade;
  vec3 gazeView = normalize(mat3(viewMatrix) * (turn * gaze));
  vec2 about = nView.xy - gazeView.xy * 0.72;
  float big = glint(about, vec2(0.185, 0.255) * uSparkle, vec2(0.142, 0.150) * uSparkle, 0.09);
  float seen = smoothstep(0.02, -0.02, outside(ball.xy));
  picture += vec3(1.0, 0.99, 0.96) * big * 3.2 * seen;
  gl_FragColor = vec4(picture, 1.0);
}`;

const LID = /* glsl */`
varying vec3 vBall, vWorld, vNormalW;
uniform vec3 uLid, uLidLow, uRim, uWater;
uniform float uSide;
${LIGHT}
${LIDS}
void main() {
  vec3 ball = normalize(vBall);
  if (ball.z < 0.0) discard;
  float away = outside(ball.xy), rim = socket(ball.xy);
  float soft = fwidth(away) + 0.002;
  // The dark line is fullest along the upper lid and at the outer corner, like kajal.
  float top = smoothstep(-0.45, 0.55, ball.y / uOpening.y), outer = smoothstep(-0.9, 0.7, ball.x * uSide / uOpening.x);
  float width = mix(0.012, 0.140, top) * mix(0.20, 0.76, outer) + 0.008 * outer;
  // Beyond the line the soft down of the face takes over.
  float cover = smoothstep(-soft, soft, away) * smoothstep(width + 0.020, width - 0.012, rim);
  if (cover < 0.03) discard;
  vec3 n = normalize(vNormalW), v = normalize(cameraPosition - vWorld);
  vec3 light = KEY * wrap(dot(n, KEY_DIR), 0.45) * mix(0.55, 1.0, softShadow(vWorld, KEY_DIR));
  light += FILL * wrap(dot(n, FILL_DIR), 0.45) + mix(GROUND, SKY, n.y * 0.5 + 0.5);
  float line = max(1.0 - smoothstep(width - 0.012 - soft, width + 0.020 + soft, away), smoothstep(-0.020, 0.0, rim));
  vec3 colour = mix(uLidLow, uLid, smoothstep(-0.7, 0.1, ball.y / uOpening.y)) * light * mix(0.86, 1.0, smoothstep(0.03, 0.22, away));
  vec3 edge = mix(uWater, uRim, smoothstep(-0.85, -0.05, ball.y / uOpening.y));
  float shine = pow(max(dot(n, normalize(KEY_DIR + v)), 0.0), 40.0) * 0.10 * top;
  colour = mix(colour, edge * light + shine, line);
  gl_FragColor = vec4(colour, cover);
}`;

/** Many fine short lashes along the upper lid, longest at the outer corner. */
function makeLashes({ radius, opening, lashes = 96 }, rim, side) {
  const dark = linear(rim), random = seeded(17);
  return featherBunch(Array.from({ length: lashes }, (_, i) => {
    const t = (i + 0.7 * (random() - 0.5)) / (lashes - 1), x = mix(-0.80, 0.95, Math.max(0, Math.min(1, t)) ** 0.8) * opening[0];
    const y = opening[1] * (1 - (Math.abs(x) / opening[0]) ** 2.3) ** (1 / 2.3);
    const out = normalize([x / opening[0] ** 2, y / opening[1] ** 2, 0]), place = add([x, y, 0], scale(out, 0.012 + 0.016 * t));
    const root = [place[0] * side, place[1], Math.sqrt(Math.max(0.01, radius * radius * 1.055 - place[0] ** 2 - place[1] ** 2))];
    const along = [(out[0] + 0.40 * t + 0.35 * (random() - 0.5)) * side, out[1], 0.42];
    return { root, turn: facing(along, [0, 0.9, -0.5]), length: radius * (0.09 + 0.11 * t) * (0.6 + 0.7 * random()), width: radius * 0.014, bend: 0.5, sweep: 0.7 * side, base: dark, tip: dark, fray: 0, blunt: 0.1, hairy: 1 };
  }), { blocker: 0, across: 2, along: 5, gloss: 0 });
}

/** One eye in its socket. `side` is 1 for his left eye, -1 for his right. */
export function makeEye(look, side) {
  const { centre, radius, axis, opening, iris, pupil, sparkle = 1 } = look.eye;
  const c = look.colours;
  const lids = { uOpening: { value: new T.Vector2(opening[0] / radius, opening[1] / radius) }, uUpper: { value: 1 }, uLower: { value: -1 } };
  const colour = hex => ({ value: new T.Vector3(...linear(hex)) });
  const ball = new T.Mesh(new T.SphereGeometry(radius, 64, 48), new T.ShaderMaterial({
    ...softEdges, vertexShader: VERTEX, fragmentShader: BALL,
    uniforms: {
      ...lightUniforms(0), ...lids, uGaze: { value: new T.Vector3(0, 0, 1) }, uIris: { value: iris / radius }, uPupil: { value: pupil }, uSparkle: { value: sparkle },
      uIrisInner: colour(c.irisInner), uIrisOuter: colour(c.irisOuter), uIrisGlow: colour(c.irisGlow), uWhite: colour(c.eyeWhite),
    },
  }));
  const lid = new T.Mesh(new T.SphereGeometry(radius * 1.022, 64, 48), new T.ShaderMaterial({
    ...softEdges, vertexShader: VERTEX, fragmentShader: LID,
    uniforms: { ...lightUniforms(0), ...lids, uLid: colour(c.lid), uLidLow: colour(c.low), uRim: colour(c.rim), uWater: colour(c.water), uSide: { value: side } },
  }));
  const socket = new T.Group();
  socket.position.set(centre[0] * side, centre[1], centre[2]);
  socket.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), new T.Vector3(...normalize([axis[0] * side, axis[1], axis[2]])));
  const lashes = new T.Group();
  lashes.add(makeLashes(look.eye, c.rim, side));
  socket.add(ball, lid, lashes);
  const highest = Math.asin(opening[1] / radius);

  const inverse = socket.quaternion.clone().invert();
  return {
    object: socket,
    /** Looks along `direction`, given in the head's own space. */
    look(direction) { ball.material.uniforms.uGaze.value.copy(direction).applyQuaternion(inverse).normalize(); },
    /** open: 1 wide, 0 shut. smile: 0 shuts like sleep, 1 shuts into a happy curve. */
    lids(open, smile) {
      const meet = -0.42 + 0.86 * smile;
      lids.uUpper.value = meet + (1 - meet) * open;
      lids.uLower.value = meet + (-1 - meet) * Math.min(1, open * (1 - 0.35 * smile));
      lashes.rotation.x = highest - Math.asin(Math.max(-0.99, Math.min(0.99, opening[1] / radius * lids.uUpper.value)));
    },
    pupil(size) { ball.material.uniforms.uPupil.value = size; },
    recolour(palette) { lid.material.uniforms.uLid.value.set(...linear(palette.lid)); lid.material.uniforms.uLidLow.value.set(...linear(palette.low)); },
  };
}
