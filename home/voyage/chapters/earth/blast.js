// The strike. A shell of light rolls out from the newborn planet, seen as a ring that grows until it passes the camera, and sweeps the last of the blue river away with it.
import * as THREE from 'three';
import { createGrains } from '../../engine/grains.js';
import { LIGHT } from '../../engine/picture.js';

const TILT = 0.36; // how far the ring leans toward the camera, so that it is seen as a ring and passes just overhead
export const AXES = { a: new THREE.Vector3(1, 0, 0), b: new THREE.Vector3(0, Math.sin(TILT), Math.cos(TILT)), n: new THREE.Vector3(0, -Math.cos(TILT), Math.sin(TILT)) };

// grains riding the front of the ring, the slower ones strung out behind it
const RING = `
  float a = seed.x * 6.28318 + seed.w * 0.3, lag = seed.y * seed.y, r = max(0.0, front * (1.0 - lag * 0.32) - lag * 2.0), lead = 1.0 - lag;
  vec3 way = cos(a) * axisA + sin(a) * axisB; float high = seed.z - 0.5; high = high * abs(high) * 4.0 * (0.4 + r * 0.06);
  float flung = step(0.72, seed.w);
  if (flung > 0.5) { float up = seed.z * 2.0 - 1.0; way = normalize(way * sqrt(1.0 - up * up) + axisN * up); high = 0.0; r *= 0.97; } // dust thrown out every way, so some of it passes the lens
  g.at = way * r + axisN * high + vec3(sin(time * 0.7 + seed.w * 60.0), cos(time * 0.6 + seed.x * 70.0), sin(time * 0.5 + seed.y * 80.0)) * 0.1 * (1.0 + r * 0.04);
  float deep = pow(seed.w, 5.0);
  g.size = (0.014 + 0.07 * deep) * (1.0 + r * 0.012);
  g.color = mix(vec3(0.22, 0.5, 1.0), mix(vec3(1.0, 0.6, 0.22), vec3(1.0, 0.94, 0.82), lead * lead), smoothstep(0.1, 0.8, lead)) * (1.0 + 1.3 * lead * lead * lead);
  g.speed = way * rush * lead;
  g.power = amount * (0.35 + 1.5 * deep + lead) * smoothstep(0.0, 5.0, r) * mix(1.0, 0.22, flung);`;

// the river's last reach, from where the opening lets it go down to the planet. The front throws each grain outward as it passes
const RIVER = `
  float k = fract(seed.x - flow * 0.0035 * (0.6 + seed.w)), z = mix(104.0, 9.0, k), a = seed.y * 6.28318 + z * 0.045 + flow * 0.05;
  float r = mix(15.0, 9.0, smoothstep(40.0, 104.0, z)) * mix(0.42, 1.0, pow(seed.z, 0.55)), wave = sin(z * 0.16 - flow * 0.35 + a * 2.0);
  vec3 p = vec3(cos(a) * r * 1.25, sin(a) * r * 0.62 + wave * 0.8, z) + vec3(sin(time * 0.31 + seed.w * 70.0), cos(time * 0.27 + seed.x * 90.0), 0.0) * 0.2;
  float away = length(p), hit = max(0.0, front - away), thrown = 1.0 - exp(-hit * 0.09);
  p += normalize(p) * thrown * (10.0 + 26.0 * seed.w) + axisN * thrown * (seed.z - 0.5) * 14.0;
  g.at = p; float deep = pow(seed.w, 5.0); g.size = 0.018 + 0.085 * deep; float hue = fract(seed.w * 13.7);
  vec3 blue = mix(vec3(0.05, 0.24, 1.0), vec3(0.3, 0.8, 1.0), wave * 0.35 + 0.45);
  g.color = mix(hue < 0.82 ? blue : hue < 0.9 ? vec3(0.42, 0.3, 1.0) : hue < 0.96 ? vec3(0.8, 0.94, 1.0) : vec3(1.0, 0.62, 0.3), vec3(1.0, 0.8, 0.5), smoothstep(0.0, 3.0, hit) * (1.0 - thrown)) * (1.0 + 3.0 * smoothstep(0.0, 2.0, hit) * (1.0 - thrown));
  g.speed = normalize(p) * rush * (1.0 - thrown) * step(0.001, hit);
  g.power = (0.14 + 0.9 * deep) * smoothstep(0.0, 0.08, k) * smoothstep(1.0, 0.9, k) * river * (1.0 - smoothstep(0.55, 1.0, thrown));`;

// drawn only where nothing solid stands in front
const CLEAR = 'float z = texture2D(deep, gl_FragCoord.xy / lens.zw).r * 2.0 - 1.0; if (2.0 * lens.x * lens.y / (lens.y + lens.x - z * (lens.y - lens.x)) < vAway * 0.996) discard;';

// the plane the ring lies in: a hard bright edge, and behind it a wide band of light torn into rays, gold where it is new and blue where it is old
const SHEET = {
  vertexShader: 'varying vec2 vUv; varying float vAway; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); vAway = gl_Position.w; }',
  fragmentShader: `precision highp float; varying vec2 vUv; varying float vAway; uniform float amount, time, front; uniform sampler2D deep, noise; uniform vec4 lens;
    void main() {
      ${CLEAR}
      vec2 p = vUv * 2.0 - 1.0; float d = length(p), a = atan(p.y, p.x), behind = max(0.96 - d, 0.0);
      float rays = texture2D(noise, vec2(a * 0.6, d * 0.4 - time * 0.01)).b, torn = texture2D(noise, vec2(a * 2.2 + 0.3, d * 1.5)).g;
      float edge = exp(-abs(d - 0.96) * 90.0), band = exp(-behind * 8.0) * step(d, 0.975), halo = exp(-max(d - 0.96, 0.0) * 40.0) * step(0.96, d);
      vec3 c = vec3(1.0, 0.9, 0.72) * edge * (1.2 + rays) + mix(vec3(0.16, 0.36, 1.0), vec3(1.0, 0.55, 0.2), exp(-behind * 5.0)) * band * (0.07 + 0.5 * rays * torn) + vec3(1.0, 0.55, 0.2) * halo * 0.1;
      gl_FragColor = vec4(c * amount * (1.0 - smoothstep(0.2, 0.9, clamp(front / 160.0, 0.0, 1.0)) * 0.6), 0.0);
    }`,
};

// the shell around it: light only where the look grazes it, so from outside it is a ring around the planet, and when it reaches the lens it fills the picture for a moment
const SHELL = {
  vertexShader: 'varying vec3 vN, vAt; varying float vAway; void main() { vec4 at = modelMatrix * vec4(position, 1.0); vAt = at.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * at; vAway = gl_Position.w; }',
  fragmentShader: `precision highp float; varying vec3 vN, vAt; varying float vAway; uniform float amount, time, front; uniform sampler2D deep, noise; uniform vec4 lens;
    void main() {
      ${CLEAR}
      vec3 n = normalize(vN); float graze = 1.0 - abs(dot(n, normalize(cameraPosition - vAt)));
      float rays = texture2D(noise, vec2(atan(n.y, n.x) * 0.8, n.z * 0.3 + time * 0.01)).b;
      vec3 c = vec3(1.0, 0.88, 0.66) * pow(graze, 6.0) * (0.6 + 1.7 * rays) + vec3(1.0, 0.5, 0.18) * pow(graze, 2.4) * 0.34 + vec3(0.2, 0.4, 1.0) * pow(graze, 1.3) * 0.1;
      gl_FragColor = vec4(c * amount * (1.0 - smoothstep(0.2, 0.9, clamp(front / 160.0, 0.0, 1.0)) * 0.5), 0.0);
    }`,
};
const light = (shader, uniforms) => new THREE.ShaderMaterial({ ...shader, uniforms, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });

export function createBlast({ small, noise }) {
  const value = (v) => ({ value: v }), group = new THREE.Group();
  const shared = { front: value(0), rush: value(0), axisA: value(AXES.a), axisB: value(AXES.b), axisN: value(AXES.n) }, amount = value(0), river = value(0), flow = value(0);
  const declare = 'uniform float front, rush, amount, river, flow; uniform vec3 axisA, axisB, axisN;';
  const ring = createGrains({ count: small ? 1300 : 3200, seed: 31, uniforms: { ...shared, amount, river, flow }, declare, place: RING });
  const tail = createGrains({ count: small ? 1000 : 2200, seed: 37, uniforms: { ...shared, amount, river, flow }, declare, place: RIVER });
  const sheetU = { amount: value(0), time: value(0), front: shared.front, deep: value(null), noise: value(noise), lens: value(new THREE.Vector4()) };
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), light(SHEET, sheetU)), shell = new THREE.Mesh(new THREE.SphereGeometry(1, small ? 48 : 96, small ? 32 : 64), light(SHELL, sheetU));
  sheet.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(AXES.a, AXES.b, AXES.n));
  for (const mesh of [sheet, shell]) { mesh.frustumCulled = false; mesh.layers.set(LIGHT); }
  group.add(tail.mesh, ring.mesh, sheet, shell);
  return {
    group,
    // front: how far the ring has come, in the scene's measure. power: how bright it is. blue: how much of the river is left. rush: how fast the front moves, in units a second
    set(ctx, { front, power, blue, rush }) {
      shared.front.value = front; shared.rush.value = rush; amount.value = power; river.value = blue;
      flow.value += ctx.dt * (1 + ctx.heat * 5);
      ring.mesh.visible = sheet.visible = shell.visible = power > 0.002;
      tail.mesh.visible = blue > 0.002;
      if (ring.mesh.visible) {
        ring.set(ctx);
        sheet.scale.setScalar(Math.max(0.01, front / 0.96));
        shell.scale.setScalar(Math.max(0.01, front));
        sheetU.amount.value = power * 0.9; sheetU.time.value = ctx.t; sheetU.deep.value = ctx.deep;
        sheetU.lens.value.set(ctx.camera.near, ctx.camera.far, ctx.W * ctx.D, ctx.H * ctx.D);
      }
      if (tail.mesh.visible) tail.set(ctx);
    },
  };
}
