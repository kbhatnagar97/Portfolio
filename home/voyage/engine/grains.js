// Grains of light, seen through a real lens. In focus each one is a small glass bead with color running over it.
// Out of focus it opens into a soft disc with a bright rim. When it or the camera moves fast it draws a line.
// A chapter says where its grains are with a few lines of GLSL:
//   grain(seed, more) fills g.at (place), g.size (radius), g.color, g.power (0 hides it) and, if it moves by itself, g.speed (units a second)
import * as THREE from 'three';
import { LIGHT } from './picture.js';
import { rng } from './clock.js';

const FAINT = 0.012;
const VERTEX = `
  in vec4 seed, more; out vec2 q; out vec3 tint; out float power, half0, blurred, hue, radius, away;
  uniform float time, focusAt, opening, mostBlur, tall, solid; uniform vec3 moved;
  struct Grain { vec3 at; float size; vec3 color; float power; vec3 speed; };
  DECLARE
  void place(vec4 seed, vec4 more, inout Grain g) { PLACE }
  void main() {
    Grain g; g.at = vec3(0.0); g.size = 0.02; g.color = vec3(1.0); g.power = 1.0; g.speed = vec3(0.0);
    place(seed, more, g);
    vec4 v = modelViewMatrix * vec4(g.at, 1.0); float z = -v.z;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0); q = vec2(0.0); tint = g.color; power = 0.0; half0 = 0.0; blurred = 0.0; hue = seed.w; radius = 0.0; away = z;
    if (z < 0.06 || g.power < 0.002) return;
    vec4 c = projectionMatrix * v; float per = projectionMatrix[1][1] * 0.5 * tall, r = g.size * per / z, spread = min(opening * abs(z - focusAt) / z, mostBlur) * tall, dot0 = max(r, 0.55), wide = dot0 + spread, R = wide;
    vec2 aspect = vec2(projectionMatrix[1][1] / projectionMatrix[0][0], 1.0) * tall * 0.5, here = c.xy / c.w * aspect, way = vec2(0.0);
    vec4 was = modelViewMatrix * vec4(g.at - g.speed * 0.022 + moved, 1.0); // where it stood a moment ago, seen from where the camera stood
    if (was.z < -0.05) { vec4 k = projectionMatrix * was; way = here - k.xy / k.w * aspect; }
    float went = length(way), len = min(went, tall * 0.17); R = max(1.6, wide / (1.0 + len / tall * 7.0)); // a line is thinner than the disc it came from
    vec2 along = went > 0.3 ? way / went : vec2(1.0, 0.0), side = vec2(-along.y, along.x);
    half0 = len * 0.5 / R;
    q = vec2(position.x * (half0 + 1.0), position.y);
    vec2 at = here - along * len * 0.5 + along * q.x * R + side * q.y * R;
    blurred = spread / R; radius = R;
    power = g.power * min(1.0, r * r / 0.3) * pow(dot0 / wide, 1.15) / (1.0 + half0 * 0.55) * smoothstep(0.06, 0.4, z) * (1.0 - smoothstep(0.10, 0.22, wide / tall)); // one that sits right on the lens would fog everything, so its size counts before it is drawn out into a line
    power -= FAINT; if (power <= 0.0) return; // hundreds of discs too faint to see cost more than everything else together
    gl_Position = vec4(at / aspect * c.w, c.z, c.w);
  }`;
const FRAGMENT = `precision highp float;
  in vec2 q; in vec3 tint; in float power, half0, blurred, hue, radius, away; out vec4 o; uniform float solid; uniform sampler2D deep; uniform vec4 lens; // lens: near, far, width and height of the picture
  void main() {
    vec2 p = vec2(sign(q.x) * max(abs(q.x) - half0, 0.0), q.y); float d = length(p);
    if (d > 1.0 || power < 0.0005) discard;
    float z = texture(deep, gl_FragCoord.xy / lens.zw).r * 2.0 - 1.0, wall = 2.0 * lens.x * lens.y / (lens.y + lens.x - z * (lens.y - lens.x)), clear = smoothstep(-0.004, 0.02, (wall - away) / away);
    if (clear <= 0.0) discard; // something solid stands in front
    vec3 c; float a;
    vec3 disc; { // out of focus: a flat disc, brighter at its rim, its colors parting a little there
      vec3 edge = smoothstep(vec3(1.0, 0.975, 0.95), vec3(0.94, 0.915, 0.89), vec3(d));
      disc = tint * edge * (0.5 + 0.75 * smoothstep(0.45, 0.93, d)) + tint.zxy * edge * 0.10;
    }
    if (radius < 3.5) { c = tint * exp(-d * d * 3.2) * 1.6; a = exp(-d * d * 3.2); }
    else { // in focus: glass
      vec3 n = vec3(p, sqrt(max(0.0, 1.0 - d * d))); float rim = pow(1.0 - n.z, 2.2);
      vec3 film = 0.5 + 0.5 * cos(6.28318 * (vec3(0.0, 0.33, 0.67) + n.z * 1.15 + n.y * 0.22 + hue * 2.0));
      float core = exp(-dot(p + vec2(0.16, 0.2), p + vec2(0.16, 0.2)) * 3.4), light = pow(max(0.0, dot(n, normalize(vec3(-0.5, 0.65, 0.7)))), 46.0), under = pow(max(0.0, dot(n, normalize(vec3(0.55, -0.6, 0.45)))), 7.0);
      c = tint * (0.16 + core * 0.95) + mix(tint, film, 0.72) * (rim * 1.5 + under * 0.55) + vec3(light * 3.0);
      a = 1.0 - smoothstep(1.0 - 2.2 / radius, 1.0, d); c *= a;
    }
    float soft = smoothstep(0.12, 0.62, blurred);
    c = mix(c, disc, soft); a = mix(a, 1.0 - smoothstep(0.93, 1.0, d), soft);
    o = vec4(c * power, a * min(1.0, power) * solid) * clear;
  }`;

// solid: 0 adds light, as sparks do in the dark. 1 covers what is behind, for bright rooms
export function createGrains({ count, place, declare = '', uniforms = {}, seed = 7, more = () => [0, 0, 0, 0], solid = 0 }) {
  const random = rng(seed), seeds = new Float32Array(count * 4), extra = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) { for (let k = 0; k < 4; k++) seeds[i * 4 + k] = random(); extra.set(more(i, random), i * 4); }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
  g.setAttribute('more', new THREE.InstancedBufferAttribute(extra, 4));
  g.instanceCount = count;
  const value = (v) => ({ value: v }), u = { time: value(0), focusAt: value(10), opening: value(0), mostBlur: value(0.02), tall: value(900), solid: value(solid), moved: value(new THREE.Vector3()), deep: value(null), lens: value(new THREE.Vector4()), ...uniforms };
  const material = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, vertexShader: VERTEX.replace('FAINT', FAINT.toFixed(4)).replace('DECLARE', declare).replace('PLACE', place), fragmentShader: FRAGMENT, transparent: true, depthWrite: false, depthTest: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation });
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.layers.set(LIGHT);
  return {
    mesh, u, count,
    // ctx: what the world hands every chapter each picture
    set(ctx) {
      u.time.value = ctx.t;
      u.focusAt.value = ctx.lens.focusAt;
      u.opening.value = ctx.lens.opening;
      u.mostBlur.value = ctx.lens.mostBlur;
      u.tall.value = ctx.H * ctx.D;
      u.moved.value.copy(ctx.moved);
      u.deep.value = ctx.deep;
      u.lens.value.set(ctx.camera.near, ctx.camera.far, ctx.W * ctx.D, ctx.H * ctx.D);
    },
    few(part) { g.instanceCount = Math.max(1, Math.round(count * part)); },
  };
}
