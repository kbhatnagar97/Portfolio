// The sea of light round the hole: up to 409,600 grains, every one on its own orbit.
// It parts for the pointer like water, a press sends a wave through all of it, and it always finds its way back.
//
// Where a grain belongs is worked out from its number alone. Only how far it was pushed from there, and how fast it still
// moves, is remembered, in two small pictures on the graphics chip. So the processor does nothing, however many there are.
import * as THREE from 'three';
import { AROUND } from './hole.js';
import { compileFor } from '../engine/compile.js';
import { LIGHT } from '../engine/picture.js';

const INNER = 3.0, OUTER = 46; // the sea reaches from the last safe orbit to far behind the lens
const WAVE_SPEED = 9, WAVE_LASTS = 4.2; // a pressed wave: units a second, and seconds until it has run out
const LONGEST_STEP = 1 / 30;

// where a grain belongs, by its number. born: 0 when everything still sits in one point, 1 when the sea lies calm
const ORBIT = `
  uniform float flow, born; uniform int side;
  const float TURN = 6.2831853;
  vec4 chance(int id) {
    uvec4 v = uvec4(uint(id)) * uvec4(1664525u, 22695477u, 1103515245u, 134775813u) + uvec4(1013904223u, 1u, 12345u, 1u);
    v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
    v ^= v >> 16u;
    v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
    return vec4(v) / 4294967295.0;
  }
  float reachOf(vec4 s) { return mix(${INNER.toFixed(1)}, ${OUTER.toFixed(1)}, pow(s.x, 1.9)); }
  float swellAt(vec2 p, float r) {
    float far = smoothstep(4.0, 15.0, r), t = flow;
    float w = sin(p.x * 0.62 + p.y * 0.30 - t * 0.55) * 0.5 + sin(p.y * 0.85 - p.x * 0.36 + t * 0.42) * 0.34 + sin((p.x + p.y) * 1.55 + t * 0.8) * 0.13;
    return w * mix(0.10, 0.62, far);
  }
  vec3 homeOf(int id, vec4 s) {
    float r = reachOf(s), a = s.y * TURN + flow * 2.6 / (r * sqrt(r));
    // every orbit is a little long, and each is turned a little further than the one inside it: that alone draws the spiral arms
    vec2 p = vec2(cos(a) * r, sin(a) * r * 0.86); float lean = log(r) * 3.4 - flow * 0.012, c = cos(lean), n = sin(lean); p = mat2(c, n, -n, c) * p;
    float loose = (s.z - 0.5) * 2.0, spray = loose * abs(loose) * abs(loose) * (0.16 + r * 0.05);
    vec3 home = vec3(p.x, swellAt(p, r) + spray, p.y);
    if (born >= 1.0) return home;
    // the start: all of it bursts out of one point as a ball, passes the lens, and settles flat
    float k = clamp(born * 1.45 - s.w * 0.3, 0.0, 1.0), out1 = 1.0 - pow(1.0 - k, 3.0) * cos(k * 5.0), high = s.z * 2.0 - 1.0;
    float wind = (1.0 - k) * (1.0 - k) * 9.0 / sqrt(r), cw = cos(wind), sw = sin(wind);
    vec3 ball = vec3(home.x * cw - home.z * sw, high * r * 0.75, home.x * sw + home.z * cw);
    return mix(ball, home, smoothstep(0.15, 0.95, k)) * max(0.0, out1);
  }`;

const FULL = 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }';

// one short moment for every grain: its home pulls it back, the pointer shoves it aside and drags it along, a wave lifts it
const PUSHED = `precision highp float; precision highp int;
  layout(location = 0) out vec4 newOff; layout(location = 1) out vec4 newSpeed;
  uniform highp sampler2D offs, speeds; uniform vec3 rayAt, rayWay, sweep; uniform vec4 wave; uniform float dt, push;
  ${ORBIT}
  void main() {
    ivec2 me = ivec2(gl_FragCoord.xy); int id = me.y * side + me.x; vec4 s = chance(id);
    vec4 off = texelFetch(offs, me, 0), speed = texelFetch(speeds, me, 0); vec3 at = homeOf(id, s) + off.xyz, v = speed.xyz;
    v -= off.xyz * (1.1 + 1.6 * s.w) * dt;
    v *= exp(-(0.9 + 0.5 * s.z) * dt);
    float lit = off.w * exp(-1.1 * dt);
    vec3 w = at - rayAt; float deep = dot(w, rayWay);
    if (push > 0.01 && deep > 0.2) {
      vec3 aside = w - rayWay * deep; float away = length(aside), reach = 0.22 + deep * 0.075, near = 1.0 - away / reach;
      if (near > 0.0) {
        vec3 n = aside / max(away, 1e-3);
        v += (n * vec3(1.0, 0.45, 1.0) * near * 15.0 + cross(rayWay, n) * near * 8.0) * (0.35 + 0.06 * min(deep, 14.0)) * push * dt + sweep * min(deep, 14.0) * near * 1.3 * push;
        lit = max(lit, near * push * push);
      }
    }
    if (wave.w > 0.0) {
      vec2 d = at.xz - wave.xy; float r = length(d), band = exp(-pow((r - wave.z) * 1.15, 2.0)) * wave.w;
      v += vec3(d.x / max(r, 1e-3) * 5.0, 15.0, d.y / max(r, 1e-3) * 5.0) * band * dt;
      lit = max(lit, band * 0.9);
    }
    off.xyz += v * dt;
    newOff = vec4(off.xyz, lit); newSpeed = vec4(v, 0.0);
  }`;

const SHOWN = `
  uniform highp sampler2D offs; uniform highp sampler2D deepMap; uniform vec3 eye; uniform vec4 lens, hush; uniform float time, amount, clear, quiet, focusAt, opening, mostBlur, tall, most;
  out vec3 tint; out float soft;
  ${ORBIT} ${AROUND}
  void main() {
    int id = gl_VertexID; vec4 s = chance(id), off = texelFetch(offs, ivec2(id % side, id / side), 0);
    vec3 home = homeOf(id, s); float r = reachOf(s), seen = 1.0;
    vec4 v = modelViewMatrix * vec4(around(home + off.xyz, eye, seen), 1.0); float z = -v.z;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; tint = vec3(0.0); soft = 0.0;
    if (z < 0.08) return;
    vec4 c = projectionMatrix * v; vec2 at = c.xy / c.w; if (abs(at.x) > 1.1 || abs(at.y) > 1.1) return;
    float bead = pow(fract(s.w * 31.7), 7.0), size = (0.0038 + 0.0105 * bead) * projectionMatrix[1][1] * tall / z, spread = min(opening * abs(z - focusAt) / z, mostBlur) * tall * 2.0, wide = max(size, 1.1) + spread;
    float power = amount * seen * min(1.0, size * size * 0.9) * pow(max(size, 1.1) / wide, 1.6) * smoothstep(0.08, 0.7, z);
    power *= 1.0 - clear * (1.0 - smoothstep(focusAt * 0.9, focusAt * 1.25, z)); // nothing floats between the lens and what it is looking at
    vec2 gap = abs(at - hush.xy) / hush.zw; power *= 1.0 - quiet * (1.0 - smoothstep(0.85, 1.3, max(gap.x, gap.y))); // and behind words it is dark
    // hot and golden near the hole, and deeper and deeper blue the further out it lies, paler on the crests
    float crest = smoothstep(-0.35, 0.55, home.y), pick = fract(s.z * 17.3);
    vec3 blue = mix(vec3(0.03, 0.13, 1.0), vec3(0.16, 0.62, 1.0), crest), gold = mix(vec3(1.0, 0.36, 0.07), vec3(1.0, 0.74, 0.36), pick);
    vec3 color = mix(gold * 0.7, blue, smoothstep(5.0, 9.5, r + (s.w - 0.5) * 4.0));
    color = pick > 0.965 ? vec3(1.0, 0.42, 0.30) : pick > 0.93 ? vec3(0.62, 0.34, 1.0) : pick > 0.87 ? vec3(0.72, 0.90, 1.0) : color;
    color = mix(color, vec3(0.62, 0.92, 1.0) * 1.4, clamp(off.w, 0.0, 1.0) * 0.65);
    power *= (0.55 + 0.9 * crest + 2.6 * bead) * (1.0 + 2.4 * off.w) * (0.72 + 0.28 * sin(time * (0.7 + s.z * 1.6) + s.x * 90.0));
    if (born < 1.0) power *= mix(0.05, 1.0, smoothstep(0.35, 1.0, born)) * (1.0 + 1.6 * (1.0 - born)); // packed together each one gives less, or the burst would be a white hole
    if (power < 0.006) return;
    float there = texture(deepMap, at * 0.5 + 0.5).r * 2.0 - 1.0, wall = 2.0 * lens.x * lens.y / (lens.y + lens.x - there * (lens.y - lens.x));
    if (wall < z) return; // something solid stands in front
    tint = color * power; soft = smoothstep(5.0, 11.0, wide); gl_PointSize = min(wide * 1.7, most); gl_Position = c;
  }`;
const DOT = `precision highp float; in vec3 tint; in float soft; out vec4 o;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0) discard;
    float sharp = exp(-d * d * 3.4) * 1.5, disc = (1.0 - smoothstep(0.9, 1.0, d)) * (0.5 + 0.8 * smoothstep(0.4, 0.92, d)); // far out of focus, a flat disc with a bright rim
    o = vec4(tint * mix(sharp, disc, soft), 0.0);
  }`;

const value = (v) => ({ value: v });

// side: the grains fill a square picture this wide, so there are side times side of them
export function createSea(renderer, { side = 512 } = {}) {
  const memory = () => new THREE.WebGLRenderTarget(side, side, { count: 2, type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
  let now = memory(), next = memory(), calm = false; // calm: both pictures are there and say that nobody has touched the sea yet
  const shared = { flow: value(0), born: value(1), side: value(side) };

  const push = { ...shared, offs: value(null), speeds: value(null), rayAt: value(new THREE.Vector3()), rayWay: value(new THREE.Vector3(0, 0, -1)), sweep: value(new THREE.Vector3()), wave: value(new THREE.Vector4()), dt: value(0), push: value(0) };
  const flat = new THREE.Camera(), sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: push, vertexShader: FULL, fragmentShader: PUSHED, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending })), stage = new THREE.Scene();
  sheet.frustumCulled = false;
  stage.add(sheet);

  const u = { ...shared, offs: value(null), deepMap: value(null), eye: value(new THREE.Vector3()), lens: value(new THREE.Vector4()), time: value(0), amount: value(1), clear: value(0), hush: value(new THREE.Vector4(0, 0, 1, 1)), quiet: value(0), focusAt: value(10), opening: value(0), mostBlur: value(0.02), tall: value(900), most: value(90) };
  const shape = new THREE.BufferGeometry();
  shape.setDrawRange(0, side * side); // the grains have no corners of their own, only a number
  const mesh = new THREE.Points(shape, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, vertexShader: SHOWN, fragmentShader: DOT, transparent: true, depthWrite: false, depthTest: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }));
  mesh.frustumCulled = false;
  mesh.layers.set(LIGHT);

  const wave = { age: WAVE_LASTS, x: 0, z: 0 }, before = new THREE.Vector3(), inside = new THREE.Vector3(), turned = new THREE.Matrix4(), clear = new THREE.Color();

  const settle = () => {
    const was = renderer.getRenderTarget(), alpha = renderer.getClearAlpha();
    renderer.getClearColor(clear);
    renderer.setClearColor(0, 0);
    for (const memory of [now, next]) { renderer.setRenderTarget(memory); renderer.clear(); }
    renderer.setClearColor(clear, alpha);
    renderer.setRenderTarget(was);
    calm = true;
  };
  mesh.userData.holds = [{ dispose() { now.dispose(); next.dispose(); calm = false; } }];

  const step = (dt) => {
    if (!calm) settle();
    push.offs.value = now.textures[0];
    push.speeds.value = now.textures[1];
    push.dt.value = dt;
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(next);
    renderer.render(stage, flat);
    renderer.setRenderTarget(was);
    [now, next] = [next, now];
  };

  return {
    mesh, u, count: side * side,
    warm: () => compileFor(renderer, now, stage, flat),
    // a wave that runs out from a place on the water
    press(x, z) { Object.assign(wave, { age: 0, x, z }); },
    // part: how many of the grains are shown, for a slower graphics chip
    few(part) { shape.setDrawRange(0, Math.max(1, Math.round(side * side * part))); },
    // finger: { way, strength } where the pointer, or the ghost that stands in for it, points from the lens
    // clear: 1 when something in focus must not be covered by grains that are nearer
    // hush: [x, y, half the width, half the height], a place on the screen in pixels that stays dark for words. quiet: how dark, 0 to 1
    // blurred: how much of the lens's own blur the grains take
    set(ctx, { flow, born = 1, amount = 1, clear = 0, hush = null, quiet = 0, blurred = 1, finger }) {
      const dt = Math.min(ctx.dt, LONGEST_STEP), { camera } = ctx;
      shared.flow.value = flow;
      shared.born.value = born;
      wave.age = Math.min(WAVE_LASTS, wave.age + dt);
      const spent = wave.age / WAVE_LASTS;
      push.wave.value.set(wave.x, wave.z, 0.4 + wave.age * WAVE_SPEED, spent < 1 ? (1 - spent) ** 2 : 0);
      // everything is measured in the chapter's own space, where the hole is the middle
      turned.copy(ctx.inverse);
      push.rayAt.value.copy(camera.position).applyMatrix4(turned);
      inside.copy(finger.way).transformDirection(turned);
      push.sweep.value.copy(inside).sub(before.lengthSq() ? before : inside);
      if (push.sweep.value.length() > 0.5) push.sweep.value.set(0, 0, 0); // the camera jumped, nobody moved a hand that fast
      before.copy(inside);
      push.rayWay.value.copy(inside);
      push.push.value = finger.strength;
      if (dt > 0) step(dt);
      u.offs.value = now.textures[0];
      u.deepMap.value = ctx.deep;
      u.eye.value.copy(push.rayAt.value);
      u.lens.value.set(camera.near, camera.far, 0, 0);
      u.time.value = ctx.t;
      u.amount.value = amount;
      u.clear.value = clear;
      u.quiet.value = quiet;
      if (hush) { const [x, y, w, h] = hush; u.hush.value.set((x / ctx.W) * 2 - 1, 1 - (y / ctx.H) * 2, (w / ctx.W) * 2, (h / ctx.H) * 2); }
      u.focusAt.value = ctx.lens.focusAt;
      u.opening.value = ctx.lens.opening * blurred;
      u.mostBlur.value = ctx.lens.mostBlur;
      u.tall.value = ctx.H * ctx.D * 0.5;
      u.most.value = 80 * ctx.D;
    },
  };
}
