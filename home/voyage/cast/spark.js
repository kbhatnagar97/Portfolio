// The spark is the idea the story follows. Its gold line runs through every scene, a little ahead of you, so the eye always knows where to go next.
// The line is its own path, read off the scroll. Light runs along it even when nobody scrolls.
import * as THREE from 'three';
import { createGrains } from '../engine/grains.js';
import { LIGHT } from '../engine/picture.js';
import { damp, drift } from '../engine/clock.js';

const STEPS = 120, BEHIND = 1.3, AHEAD = 0.7; // screens of path drawn before and after where it is now

const LINE = {
  vertexShader: `attribute vec3 before, after; attribute vec2 way; uniform float tall, wide; varying vec2 vWay; varying float vAway;
    void main() {
      vWay = way; vec4 c = projectionMatrix * modelViewMatrix * vec4(position, 1.0), a = projectionMatrix * modelViewMatrix * vec4(before, 1.0), b = projectionMatrix * modelViewMatrix * vec4(after, 1.0);
      vec2 aspect = vec2(projectionMatrix[1][1] / projectionMatrix[0][0], 1.0), d = (b.xy / max(b.w, 0.01) - a.xy / max(a.w, 0.01)) * aspect; float l = length(d); vec2 side = l > 1e-5 ? vec2(-d.y, d.x) / l : vec2(0.0);
      float px = wide * clamp(3.2 / max(c.w, 0.3), 0.55, 2.4); c.xy += side / aspect * way.y * px * 2.0 / tall * c.w; if (a.w < 0.05 || b.w < 0.05) c.w = -1.0; vAway = c.w; gl_Position = c;
    }`,
  fragmentShader: `precision highp float; varying vec2 vWay; varying float vAway; uniform float time, power, run; uniform vec3 tint; uniform sampler2D deep; uniform vec4 lens;
    void main() { float z = texture2D(deep, gl_FragCoord.xy / lens.zw).r * 2.0 - 1.0; if (2.0 * lens.x * lens.y / (lens.y + lens.x - z * (lens.y - lens.x)) < vAway * 0.996) discard; float across = 1.0 - abs(vWay.y), s = vWay.x; // s: -1 far behind, 0 at the spark, 1 far ahead
      float body = s < 0.0 ? pow(1.0 + s, 1.7) : 0.16 * pow(1.0 - s, 1.2) * step(0.35, fract(s * 34.0 - time * 0.55));
      float pulse = exp(-pow(fract(s * 1.6 - time * 0.22) * 7.0 - 1.0, 2.0)) * 0.9; float a = (body * 0.55 + pulse * (0.15 + body)) * smoothstep(0.0, 0.65, across) * power;
      gl_FragColor = vec4(tint * a * 1.7 + vec3(1.0, 0.9, 0.7) * a * body * 0.7, a * 0.35); }`,
};

export function createSpark({ small }) {
  const scene = new THREE.Scene(), at = new THREE.Vector3(), value = (v) => ({ value: v }), u = { time: value(0), power: value(1), tall: value(900), wide: value(1.6), run: value(0), tint: value(new THREE.Color('#ffb648')), deep: value(null), lens: value(new THREE.Vector4()) };
  const n = STEPS * 2, lists = { position: new Float32Array(n * 3), before: new Float32Array(n * 3), after: new Float32Array(n * 3) }, way = new Float32Array(n * 2), index = [], g = new THREE.BufferGeometry();
  for (let i = 0; i < STEPS; i++) for (const s of [0, 1]) way.set([0, s * 2 - 1], (i * 2 + s) * 2);
  for (let i = 0; i < STEPS - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  for (const [name, list] of Object.entries(lists)) g.setAttribute(name, new THREE.BufferAttribute(list, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('way', new THREE.BufferAttribute(way, 2).setUsage(THREE.DynamicDrawUsage));
  g.setIndex(index);
  const additive = { transparent: true, depthWrite: false, depthTest: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation };
  const line = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...LINE, uniforms: u, side: THREE.DoubleSide, ...additive }));
  line.frustumCulled = false;
  line.layers.set(LIGHT);

  const head = value(new THREE.Vector3()), size = value(0.05), power = value(1), shed = value(new THREE.Vector3());
  const grains = createGrains({
    count: small ? 90 : 190, seed: 21, uniforms: { head, size, bright: power, shed }, declare: 'uniform vec3 head, shed; uniform float size, bright;',
    place: `
      if (seed.w < 0.012) { g.at = head; g.size = size * 0.55; g.color = vec3(1.0, 0.82, 0.5) * 2.6; g.power = bright; } // the spark itself
      else {
        float age = fract(seed.x + time * (0.22 + seed.y * 0.3)); vec3 way = normalize(vec3(sin(seed.y * 91.0), cos(seed.z * 73.0), sin(seed.w * 57.0)) + 0.001);
        g.at = head + shed * age * 0.5 + way * size * (0.4 + age * 7.0) + vec3(sin(time * 1.3 + seed.z * 50.0), cos(time * 1.1 + seed.x * 50.0), sin(time + seed.y * 50.0)) * size * age * 1.6;
        g.size = size * 0.055 * (1.0 + seed.z); g.color = mix(vec3(1.0, 0.72, 0.3), vec3(1.0, 0.34, 0.08), age) * 1.7; g.power = bright * (1.0 - age) * smoothstep(0.0, 0.08, age);
      }`,
  });
  scene.add(line, grains.mesh);
  const last = new THREE.Vector3(), wobble = new THREE.Vector3(), points = Array.from({ length: STEPS }, () => new THREE.Vector3());
  let known = false;

  return {
    scene, at, tint: u.tint.value,
    // path(p, out): where the spark is at any place on the road. size: how big it is here
    set(ctx, { path, bright, big }) {
      scene.visible = bright > 0.004;
      wobble.set(drift(ctx.t * 2.1, 11), drift(ctx.t * 1.9, 12), drift(ctx.t * 1.7, 13)).multiplyScalar(big * 2.2);
      path(ctx.p, at).add(wobble);
      if (!known) { last.copy(at); known = true; }
      shed.value.x = damp(shed.value.x, last.x - at.x, 6, ctx.dt); shed.value.y = damp(shed.value.y, last.y - at.y, 6, ctx.dt); shed.value.z = damp(shed.value.z, last.z - at.z, 6, ctx.dt);
      shed.value.clampLength(0, big * 30);
      last.copy(at);
      if (!scene.visible) return;
      for (let i = 0; i < STEPS; i++) {
        const s = i / (STEPS - 1), along = s < 0.72 ? -((1 - s / 0.72) ** 1.4) : (s - 0.72) / 0.28, near = Math.exp(-Math.abs(along) * 9);
        path(ctx.p + (along < 0 ? along * BEHIND : along * AHEAD), points[i]).addScaledVector(wobble, near);
        way[i * 4] = way[i * 4 + 2] = along;
      }
      for (let i = 0; i < STEPS; i++) for (const side of [0, 3]) { points[i].toArray(lists.position, i * 6 + side); points[Math.max(0, i - 1)].toArray(lists.before, i * 6 + side); points[Math.min(STEPS - 1, i + 1)].toArray(lists.after, i * 6 + side); }
      for (const name of [...Object.keys(lists), 'way']) g.attributes[name].needsUpdate = true;
      u.time.value = ctx.t;
      u.deep.value = ctx.deep;
      u.lens.value.set(ctx.camera.near, ctx.camera.far, ctx.W * ctx.D, ctx.H * ctx.D);
      u.power.value = Math.min(1, bright);
      u.tall.value = ctx.H * ctx.D;
      u.wide.value = 1.7 * ctx.D;
      head.value.copy(at);
      size.value = big;
      power.value = bright;
      grains.set(ctx);
    },
  };
}
