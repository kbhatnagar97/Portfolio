// What lies behind everything: a plain color that turns into another toward the ground, thin mist, and stars that never go away on a cut.
import * as THREE from 'three';
import { noisePicture } from '../../lib/noise.js';

// the stars, and the whole sky with them, for anything else that has to paint what lies behind it
export const SKY = `
  uniform vec3 top, low, mist, up; uniform float stars, misty;
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  vec3 starsAt(vec3 d) {
    vec3 a = abs(d); vec2 f; float face; // on the six faces of a box around us, so none are squeezed at the poles
    if (a.x > a.y && a.x > a.z) { f = d.yz / a.x; face = d.x > 0.0 ? 1.0 : 2.0; } else if (a.y > a.z) { f = d.xz / a.y; face = d.y > 0.0 ? 3.0 : 4.0; } else { f = d.xy / a.z; face = d.z > 0.0 ? 5.0 : 6.0; }
    vec2 spread = fwidth(f); float px = max(spread.x, spread.y); if (px > 0.2) px = 0.0015; vec3 c = vec3(0.0);
    for (int k = 0; k < 3; k++) {
      float n = 24.0 + 32.0 * float(k); vec2 g = f * n, id = floor(g) + face * 71.0 + float(k) * 17.0, w = fract(g) - 0.5; float r = hash(id);
      if (r < 0.84) continue;
      vec2 off = (vec2(hash(id + 3.1), hash(id + 9.7)) - 0.5) * 0.8; float size = max(0.03, px * n * 1.1), l = length(w - off) / size, power = pow((r - 0.84) * 6.25, 5.0), hue = hash(id + 5.5);
      vec3 tint = hue < 0.5 ? mix(vec3(0.45, 0.66, 1.0), vec3(0.8, 0.9, 1.0), hue * 2.0) : mix(vec3(1.0, 0.95, 0.9), vec3(1.0, 0.7, 0.45), hue * 2.0 - 1.0);
      c += tint * exp(-l * l * 2.2) * (0.12 + power * 5.0) * min(1.0, 0.0011 / (size * size)) * (0.75 + 0.25 * sin(time * (0.7 + hue * 1.6) + r * 900.0));
    }
    return c;
  }
  // the noise picture is small, so its dots are rounded off by hand
  float soft(vec2 at) { vec2 n = vec2(textureSize(noise, 0)), p = at * n + 0.5, i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); return textureLod(noise, (i + f - 0.5) / n, 0.0).r; }
  float cloud(vec3 p, vec3 w) { return soft(p.yz) * w.x + soft(p.zx + 0.37) * w.y + soft(p.xy + 0.71) * w.z; } // from three sides, so nothing is stretched
  vec3 airAt(vec3 d) {
    float h = dot(d, up); vec3 c = mix(low, top, smoothstep(-0.55, 0.75, h));
    if (misty > 0.001) {
      vec3 w = d * d; w *= w; w /= w.x + w.y + w.z;
      float a = cloud(d * 0.13 + time * 0.0002, w), b = cloud(d * 0.31 + a * 0.16 - time * 0.0004, w), e = cloud(d * 0.80 + b * 0.14, w), thick = a * 0.42 + b * 0.36 + e * 0.22;
      thick = smoothstep(0.40, 0.72, thick); thick *= thick;
      c += (mist * (0.25 + 0.9 * e * e) + vec3(0.05, 0.01, 0.10) * smoothstep(0.5, 0.75, b)) * misty * thick;
    }
    return c;
  }
  vec3 skyAt(vec3 d) { return airAt(d) + (stars > 0.001 ? starsAt(d) * stars : vec3(0.0)); }`;
// Worlds: every app is one of the opening's glass grains, grown so large that you fly into it. From far away it is a globe
// with a thin bright rim, inside it is a plain colored room, and its skin is thin air: the light only depends on how much of it you look through.
const MOST = 2, SKIN = 3.2;
const WORLDS = `
  uniform vec3 eye, sun; uniform vec4 ball[${MOST}]; uniform vec3 ballTop[${MOST}], ballLow[${MOST}], ballTint[${MOST}];
  vec3 film(float x) { return 0.5 + 0.5 * cos(6.28318 * (x + vec3(0.0, 0.33, 0.67))); }
  vec3 worldsAt(vec3 d, vec3 c) {
    for (int i = 0; i < ${MOST}; i++) {
      float R = ball[i].w; if (R <= 0.0) continue;
      vec3 from = eye - ball[i].xyz; float b = dot(from, d), off = dot(from, from), q = off - R * R, inner = b * b - q, height = sqrt(off) - R;
      float miss = sqrt(max(0.0, off - b * b)) - R; if (b < 0.0 && miss > 0.0 && height > 0.0) c += ballTint[i] * exp(-miss / (R * 0.10)) * 0.2 * smoothstep(0.0, R * 0.5, height);
      if (inner <= 0.0) continue;
      float root = sqrt(inner), s2 = root - b, s1 = max(0.0, -b - root); if (s2 <= 0.0) continue;
      float thick = 1.0 - exp(-(s2 - s1) / ${SKIN.toFixed(1)}), out_ = smoothstep(0.0, R * 0.9, height);
      vec3 room = mix(ballLow[i], ballTop[i], smoothstep(-0.6, 0.7, dot(d, up)));
      if (out_ > 0.0) {
        vec3 n = normalize(from + d * s1); float face = max(0.0, -dot(n, d)), h = dot(n, up);
        float a = textureLod(noise, vec2(atan(n.z, n.x) * 0.159 + time * 0.002, h * 0.35), 0.0).r, w = textureLod(noise, vec2(atan(n.z, n.x) * 0.32 - time * 0.003 + a * 0.2, h * 1.3 + a * 0.35), 0.0).g;
        vec3 skin = mix(ballLow[i], ballTop[i], smoothstep(0.25, 0.75, w)) * (0.16 + 0.82 * smoothstep(-0.35, 0.9, dot(n, sun)));
        skin += pow(1.0 - face, 3.0) * (film(face * 1.7 + a * 0.4 + float(i) * 0.3) * 0.55 + ballTint[i] * 0.5) + pow(max(0.0, dot(reflect(d, n), sun)), 60.0) * 0.9;
        room = mix(room, skin, out_);
      }
      c = mix(c, room, thick);
    }
    return c;
  }`;
const VERTEX = 'out vec2 q; void main() { q = position.xy; gl_Position = vec4(position.xy, 1.0, 1.0); }';
const FRAGMENT = `precision highp float; in vec2 q; out vec4 o;
  uniform mat4 unproject; uniform mat3 turn; uniform float time; uniform sampler2D noise;
  ${SKY} ${WORLDS}
  void main() { vec4 far = unproject * vec4(q, 1.0, 1.0); vec3 d = normalize(turn * (far.xyz / far.w)); o = vec4(worldsAt(d, skyAt(d)), 1.0); }`;

export function createSky() {
  const value = (v) => ({ value: v });
  const u = { unproject: value(new THREE.Matrix4()), turn: value(new THREE.Matrix3()), top: value(new THREE.Color()), low: value(new THREE.Color()), mist: value(new THREE.Color()), up: value(new THREE.Vector3(0, 1, 0)), stars: value(1), misty: value(0), time: value(0), noise: value(noisePicture()) };
  const list = (make) => value(Array.from({ length: MOST }, make)), worlds = { eye: value(new THREE.Vector3()), sun: value(new THREE.Vector3(0, 1, 0)), ball: list(() => new THREE.Vector4()), ballTop: list(() => new THREE.Color()), ballLow: list(() => new THREE.Color()), ballTint: list(() => new THREE.Color()) };
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...u, ...worlds }, vertexShader: VERTEX, fragmentShader: FRAGMENT, depthTest: false, depthWrite: false, toneMapped: false }));
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  return {
    scene, u, worlds,
    // air holds the space between the worlds. What is inside them, worlds.js has set
    set(air, camera, up, time) {
      u.unproject.value.copy(camera.projectionMatrixInverse);
      u.turn.value.setFromMatrix4(camera.matrixWorld);
      u.top.value.fromArray(air.top);
      u.low.value.fromArray(air.low);
      u.mist.value.fromArray(air.mist);
      u.up.value.copy(up);
      u.stars.value = air.stars[0];
      u.misty.value = air.misty[0];
      u.time.value = time;
    },
  };
}
