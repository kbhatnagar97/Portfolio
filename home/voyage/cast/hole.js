// The black hole. Light around it follows Einstein's equation for a hole that does not spin.
// The paths depend only on how far away the camera is, so they are worked out once per distance and kept in a small table.
// Every pixel then looks up where its ray crosses the disc: once in front, once bent over the top, once more in the thin ring.
import * as THREE from 'three';
import { noisePicture } from '../../lib/noise.js';
import { SKY } from '../engine/sky.js';

const RAYS = 600, TURNS = 256, SWEEP = Math.PI * 3.25; // table: rays across, angle travelled down
export const EDGE = 1.5 * Math.sqrt(3); // rays closer to the middle than this never come back
const REACH = 1.16; // table covers a little more than the corners of the screen
const SAME = 1.5e-3; // how far the camera may move, in parts of its distance, before the table is worked out again

// how bent light travels: u is 1 / distance, and u'' = 1.5 u² - u
function bendTable(distance, widest, table, exit) {
  const u0 = 1 / distance, step = SWEEP / (TURNS - 1);
  for (let i = 0; i < RAYS; i++) {
    const s = (i / (RAYS - 1)) * 2 - 1, miss = s < 0 ? EDGE * (1 + s * s * s) : EDGE + (widest - EDGE) * s * s * s;
    let u = u0, v = Math.sqrt(Math.max(0, 1 / Math.max(miss * miss, 1e-5) - u0 * u0 * (1 - u0))), left = 0;
    exit[i] = SWEEP * 2;
    for (let j = 0; j < TURNS; j++) {
      table[j * RAYS + i] = u;
      if (u > 1.15) { u = Math.min(3, u + 0.3); continue; } // fell in
      if (left) { u += left * step; continue; } // flew away: keep going down in a line, so edges stay smooth
      const a1 = 1.5 * u * u - u, u2 = u + v * step * 0.5, v2 = v + a1 * step * 0.5;
      const a2 = 1.5 * u2 * u2 - u2, u3 = u + v2 * step * 0.5, v3 = v + a2 * step * 0.5;
      const a3 = 1.5 * u3 * u3 - u3, u4 = u + v3 * step, v4 = v + a3 * step, a4 = 1.5 * u4 * u4 - u4;
      const next = u + (step / 6) * (v + 2 * v2 + 2 * v3 + v4);
      v += (step / 6) * (a1 + 2 * a2 + 2 * a3 + a4);
      if (next <= 0) { exit[i] = (j + u / (u - next)) * step; left = v; }
      u = next;
    }
  }
}

const SHADER = `
precision highp float;
in vec2 q; out vec4 o;
uniform sampler2D bend, leave, noise;
uniform vec3 cam; uniform mat3 look; uniform vec2 shift, ptr;
uniform float tanF, aspect, time, far, widest, gain, pull, stir, inner, outer;
uniform vec4 lane; uniform vec3 wakes[8]; // lane: radius, angle of the first machine, how many, how strong
const float PI = 3.14159265, EDGE = ${EDGE.toFixed(7)}, SWEEP = ${SWEEP.toFixed(6)};

float column(float miss) {
  float s = miss < EDGE ? -pow(max(0.0, 1.0 - miss / EDGE), 1.0 / 3.0) : pow(min(1.0, (miss - EDGE) / (widest - EDGE)), 1.0 / 3.0);
  return ((s * 0.5 + 0.5) * ${(RAYS - 1).toFixed(1)} + 0.5) / ${RAYS.toFixed(1)};
}
float closeness(float c, float angle) { return textureLod(bend, vec2(c, (angle / SWEEP * ${(TURNS - 1).toFixed(1)} + 0.5) / ${TURNS.toFixed(1)}), 0.0).r; }
${SKY}

// one thin sheet of the gas. near: 0 for the middle of the disc, 1 at its upper and lower skin
vec4 gas(vec2 p, vec3 toEye, float near, float seed) {
  float r = length(p);
  vec2 d = p - ptr; float w = stir * exp(-dot(d, d) * 0.55); if (w > 0.003) { float t = w * 2.4, cs = cos(t), sn = sin(t); p = ptr + mat2(cs, sn, -sn, cs) * d * (1.0 - 0.22 * w); r = length(p); }
  float rim = r + pull * 0.7; if (rim < inner - 0.3 || r > outer) return vec4(0.0);
  float a = atan(p.y, p.x) / (2.0 * PI), lr = log(rim), body = smoothstep(inner - 0.3, inner + 0.25, rim) * (1.0 - smoothstep(outer * 0.52, outer, r));
  // gas near the hole goes round faster. Two copies take turns, so it never winds up into a blur
  float spin = 0.62 / (r * sqrt(r)) * (1.0 + pull * 1.5), T = 9.0; vec4 big = vec4(0.0), mid = vec4(0.0), fine = vec4(0.0), hair = vec4(0.0); float lit = 0.0;
  for (int k = 0; k < 2; k++) {
    float f = fract(time / T + float(k) * 0.5), weight = 1.0 - abs(f * 2.0 - 1.0), turn = a - spin * (f - 0.5) * T, drift = (time * 0.012 + pull * time * 0.05) + float(k) * 0.37 + seed;
    vec2 spiral = vec2(turn * 2.0 + lr * 0.55, lr * 0.62 + drift);
    vec4 A = texture(noise, spiral), B = texture(noise, vec2(turn * 5.0 + lr * 0.8, lr * 1.9 + drift * 1.7));
    big += weight * A; mid += weight * B; fine += weight * texture(noise, vec2(turn * 4.0 + lr * 0.5, rim * 0.5 + drift)); hair += weight * texture(noise, vec2(turn * 7.0 + lr * 1.2, rim * 1.9 + drift * 2.0));
    lit += weight * (B.r - texture(noise, vec2(turn * 5.0 + lr * 0.8, lr * 1.9 + drift * 1.7 - 0.035)).r);
  }
  float clumps = big.r * 0.62 + mid.g * 0.38, torn = smoothstep(0.40 + near * 0.14, 0.62 + near * 0.12, clumps + 0.2 * smoothstep(5.2, 2.8, rim) + (fine.b - 0.5) * 0.34);
  float threads = 0.16 + 2.6 * smoothstep(0.3, 0.8, fine.b * 0.62 + hair.b * 0.38) * (0.35 + 1.3 * smoothstep(0.25, 0.75, mid.r)) * (0.6 + 0.8 * hair.a);
  float amount = body * torn * mix(1.0, 0.55, near);
  float dust = smoothstep(0.52, 0.72, mid.g * 0.6 + big.g * 0.4) * smoothstep(3.6, 6.0, r); // cold lanes that block light
  // hot white inside, deep amber outside, and brighter where it comes toward us
  float speed = sqrt(0.5 / max(r - 1.0, 0.6)); vec3 way = vec3(-p.y, 0.0, p.x) / r; float beam = sqrt(max(0.05, 1.0 - 1.5 / r)) / (1.0 - speed * dot(way, toEye) * 0.92);
  float heat = pow(inner / rim, 1.35) * mix(1.0, beam, 0.8);
  vec3 color = mix(vec3(0.5, 0.06, 0.015), vec3(1.0, 0.27, 0.05), smoothstep(0.18, 0.5, heat)); color = mix(color, vec3(1.0, 0.6, 0.25), smoothstep(0.48, 0.9, heat)); color = mix(color, vec3(1.0, 0.9, 0.78), smoothstep(0.85, 1.4, heat));
  float power = pow(heat, 1.55) * 3.9 * beam * threads * (1.0 + clamp(lit * 4.5, -0.8, 1.6)) * (1.0 - 0.86 * dust) * (1.0 + w * 1.8 + pull * 0.6);
  power = power / (1.0 + power * 0.16);
  float sparks = 0.0; { vec2 g = vec2(a * 46.0 + lr * 9.0 - time * spin * 5.0, lr * 13.0 + time * (0.55 + pull * 2.0)); vec2 id = floor(g); id.x = mod(id.x, 46.0); vec2 f = fract(g) - 0.5; float h = hash(id + seed * 9.0); if (h > 0.945) sparks = exp(-dot(f * vec2(2.4, 9.0), f * vec2(2.4, 9.0)) * 6.0) * (h - 0.945) * 16.0; }
  // every machine ploughs a lane through the gas and drags its color behind it
  vec3 dragged = vec3(0.0); float off = r - lane.x;
  if (lane.w > 0.0 && abs(off) < 1.7) {
    float place = (lane.y - a * 2.0 * PI) / (2.0 * PI) * lane.z, slot = mod(floor(place), lane.z), behind = fract(place), wide = 0.2 + 0.62 * behind, rough = (fine.b - 0.5) * 0.5;
    float o1 = off + rough * wide, groove = exp(-o1 * o1 / (wide * wide)) * exp(-behind * 3.4) * smoothstep(0.0, 0.03, behind), crest = exp(-pow((abs(o1) - wide * 1.45) / (wide * 0.5), 2.0)) * exp(-behind * 2.2) * smoothstep(0.0, 0.05, behind);
    amount *= 1.0 - 0.8 * groove * lane.w;
    power *= 1.0 + crest * 1.5 * lane.w;
    dragged = wakes[int(slot)] * (crest * 1.1 + groove * 0.5) * (0.35 + threads * 0.5) * lane.w;
  }
  float alpha = clamp(amount * (0.72 + 0.5 * dust) * mix(1.0, 0.42, near), 0.0, 0.97);
  return vec4(color * power * alpha + dragged * body * (1.0 - near * 0.6) + vec3(1.0, 0.78, 0.45) * sparks * body * 5.0 * (1.0 - near), alpha);
}

void main() {
  vec2 at = q + shift; vec3 d = normalize(look * vec3(at.x * tanF * aspect, at.y * tanF, -1.0));
  vec3 e1 = cam / far; float away = dot(d, e1);
  if (away > -0.08) { o = vec4(skyAt(d), 1.0); return; } // looking the other way, light comes straight
  vec3 side = d - away * e1; float sine = max(length(side), 1e-5); vec3 e2 = side / sine;
  float miss = far * sine / sqrt(1.0 - 1.0 / far), c = column(miss);
  vec3 color = vec3(0.0); float open = 1.0;
  // the angle at which this ray goes through the plane of the disc, and then every half turn after that
  float cross0 = atan(-e1.y, e2.y); if (cross0 < 0.0) cross0 += PI; float tilt = length(vec2(e1.y, e2.y)), sgn = e1.y > 0.0 ? 1.0 : -1.0;
  for (int n = 0; n < 3; n++) {
    float turn = cross0 + PI * float(n), u = closeness(c, turn);
    if (u > 1.0) break;
    if (u < 0.03) continue;
    int sheets = n == 0 ? SHEETS : (n == 1 ? 2 : 1); float r = 1.0 / u, thick = (0.05 + 0.026 * r) * smoothstep(outer * 1.05, outer * 0.6, r);
    for (int k = 0; k < sheets; k++) {
      float h = sheets == 1 ? 0.0 : float(k) / float(sheets - 1) * 2.0 - 1.0, angle = turn + clamp(h * thick / (r * max(tilt, 0.05)), -0.35, 0.35);
      float ua = closeness(c, angle), ub = closeness(c, angle + 0.03); if (ua < 0.03 || ua > 1.0) continue;
      vec3 p = (cos(angle) * e1 + sin(angle) * e2) / ua, next = (cos(angle + 0.03) * e1 + sin(angle + 0.03) * e2) / max(ub, 0.02);
      vec4 g = gas(p.xz, normalize(p - next), abs(h), float(k) * 0.013);
      color += open * g.rgb * (n == 0 ? 1.0 : 1.25); open *= 1.0 - g.a; if (open < 0.02) break;
    }
    if (open < 0.02) break;
  }
  // a star exactly behind the hole would be drawn out into a full circle, which reads as a scratch, so there are no stars in that spot
  float out0 = texture(leave, vec2(c, 0.5)).r; bool past = miss > EDGE && open > 0.02;
  vec3 from = past ? normalize(cos(out0) * e1 + sin(out0) * e2) : d, lit = stars > 0.001 ? starsAt(from) * stars : vec3(0.0); // every pixel asks, so the star edges stay clean
  if (past) color += open * (airAt(from) + lit * smoothstep(0.002, 0.03, 1.0 + cos(out0)));
  // the ring where light circles the hole before it leaves
  float ring = abs(miss - EDGE * 1.004), wide = max(fwidth(miss) * 0.9, 0.012); float bright = 0.75 + 0.55 * dot(e2, look * vec3(-1.0, 0.0, 0.0));
  color += open * vec3(1.0, 0.74, 0.44) * bright * (1.7 * exp(-pow(ring / wide, 2.0)) + 0.10 * exp(-ring * 7.0) * step(EDGE, miss));
  color += vec3(1.0, 0.42, 0.12) * 0.045 * exp(-max(miss - EDGE, 0.0) * 0.55) * step(EDGE, miss) * (1.0 + pull * 2.0);
  o = vec4(color * gain, 1.0);
}`;

// Light bends round the hole, so whatever stands behind it is seen pushed outward, or not at all. For grains, in GLSL, and for one point, below
export const AROUND = `
  vec3 around(vec3 p, vec3 eye, inout float seen) {
    float far = length(eye); vec3 way = -eye / far; float z = dot(p - eye, way);
    if (z <= far) return p;
    vec3 foot = eye + way * z, off = p - foot; float b = max(length(off), 1e-4), straight = b * far / z, bent = 0.5 * (straight + sqrt(straight * straight + 8.0 * (z - far) * far / z));
    seen *= smoothstep(${(EDGE * 1.0).toFixed(3)}, ${(EDGE * 1.05).toFixed(3)}, bent);
    return foot + off / b * bent * z / far;
  }`;
const way0 = new THREE.Vector3(), foot = new THREE.Vector3();
export function aroundPoint(p, eye) {
  const far = eye.length(), z = way0.copy(eye).multiplyScalar(-1 / far).dot(foot.copy(p).sub(eye));
  if (z <= far) return p;
  foot.copy(eye).addScaledVector(way0, z);
  const off = p.sub(foot), b = Math.max(off.length(), 1e-4), straight = (b * far) / z, bent = 0.5 * (straight + Math.sqrt(straight * straight + (8 * (z - far) * far) / z));
  return p.multiplyScalar((bent * z) / far / b).add(foot);
}

const VERTEX = 'out vec2 q; void main() { q = position.xy; gl_Position = vec4(position.xy, 1.0, 1.0); }';

// sheets: how many layers of gas lie on top of each other
// sky: the uniforms of the sky it bends
export function createHole(renderer, { sheets = 5, sky }) {
  const table = new Float32Array(RAYS * TURNS), exit = new Float32Array(RAYS), smooth = renderer.extensions.has('OES_texture_float_linear');
  const data = (values, w, h) => {
    const t = new THREE.DataTexture(smooth ? values : new Uint16Array(values.length), w, h, THREE.RedFormat, smooth ? THREE.FloatType : THREE.HalfFloatType);
    t.magFilter = t.minFilter = THREE.LinearFilter;
    return t;
  };
  const bend = data(table, RAYS, TURNS), leave = data(exit, RAYS, 1);
  const upload = (t, values) => { if (!smooth) values.forEach((v, i) => (t.image.data[i] = THREE.DataUtils.toHalfFloat(v))); t.needsUpdate = true; };
  const value = (v) => ({ value: v });
  const u = {
    bend: value(bend), leave: value(leave), noise: value(noisePicture()), cam: value(new THREE.Vector3()), look: value(new THREE.Matrix3()), shift: value(new THREE.Vector2()), ptr: value(new THREE.Vector2(99, 99)),
    tanF: value(1), aspect: value(1), time: value(0), far: value(1), widest: value(1), gain: value(1), pull: value(0), stir: value(0), inner: value(2.75), outer: value(8.8),
    lane: value(new THREE.Vector4(7, 0, 8, 0)), wakes: value(Array.from({ length: 8 }, () => new THREE.Color(0, 0, 0))),
    top: sky.top, low: sky.low, mist: sky.mist, up: sky.up, stars: sky.stars, misty: sky.misty,
  };
  const material = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, vertexShader: VERTEX, fragmentShader: SHADER.replace('SHEETS', String(sheets)), depthTest: false, depthWrite: false, toneMapped: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  quad.renderOrder = -10;
  const way = new THREE.Vector3(), toward = new THREE.Vector3();
  let known = 0, knownWide = 0;

  return {
    quad, u,
    // camera: any camera, in a space where the hole is the middle and as big as here
    aim(camera, time) {
      const far = camera.position.length(), tan = Math.tan((camera.fov * Math.PI) / 360), view = camera.view?.enabled ? camera.view : null, shiftX = view ? (-view.offsetX * 2) / view.fullWidth : 0, shiftY = view ? (view.offsetY * 2) / view.fullHeight : 0;
      const corner = Math.atan(Math.hypot(tan * camera.aspect * (1 + Math.abs(shiftX)), tan * (1 + Math.abs(shiftY)))), off = way.set(0, 0, -1).applyQuaternion(camera.quaternion).angleTo(toward.copy(camera.position).negate());
      const widest = Math.max(EDGE * 1.3, ((far * Math.sin(Math.min(1.5, corner + off))) / Math.sqrt(1 - 1 / far)) * REACH);
      if (Math.abs(far - known) > far * SAME || widest > knownWide || widest < knownWide * 0.6) {
        known = far;
        knownWide = widest * 1.12;
        bendTable(far, knownWide, table, exit);
        upload(bend, table);
        upload(leave, exit);
      }
      u.cam.value.copy(camera.position).setLength(known);
      u.look.value.setFromMatrix4(camera.matrixWorld);
      u.shift.value.set(-shiftX, -shiftY);
      u.tanF.value = tan;
      u.aspect.value = camera.aspect;
      u.time.value = time;
      u.far.value = known;
      u.widest.value = knownWide;
    },
  };
}
