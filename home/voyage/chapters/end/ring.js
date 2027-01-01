// The blue ring of grains round the black hole, the same one the page opened in. It lifts where the pointer touches it.
import * as THREE from 'three';
import { createGrains } from '../../engine/grains.js';
import { AROUND } from '../../cast/hole.js';

const RING = `
  float band = seed.x, r = mix(9.4, 25.0, pow(band, 0.72)), a = seed.y * 6.28318 + flow * 3.1 / (r * sqrt(r)) + seed.w * 0.4;
  float swell = sin(a * 3.0 - flow * 0.10 + r * 0.55) * 0.5 + sin(a * 5.0 + flow * 0.07 - r * 0.31) * 0.3;
  vec3 p = vec3(cos(a) * r, 0.0, sin(a) * r);
  float thick = 0.35 + (r - 9.0) * 0.16, high = (seed.z - 0.5) * 2.0; p.y = high * abs(high) * thick * 1.6 + swell * (0.35 + (r - 9.0) * 0.09);
  p += vec3(sin(time * 0.4 + seed.w * 70.0), sin(time * 0.33 + seed.x * 90.0), cos(time * 0.37 + seed.y * 80.0)) * 0.07;
  vec2 off = p.xz - poke.xy; float near = exp(-dot(off, off) * 0.35) * poke.z; p.y += near * (1.1 + sin(length(off) * 5.0 - time * 5.0) * 0.5); p.xz += normalize(off + 1e-4) * near * 0.5;
  float seen = 1.0; g.at = around(p, eye, seen);
  float deep = pow(seed.w, 5.0);
  g.size = 0.011 + 0.052 * deep + 0.02 * near;
  float hue = fract(seed.w * 13.7);
  vec3 blue = mix(vec3(0.05, 0.22, 1.0), vec3(0.25, 0.75, 1.0), smoothstep(-0.8, 0.8, swell) * 0.7 + 0.3 * fract(seed.z * 7.7));
  g.color = hue < 0.80 ? blue : hue < 0.88 ? vec3(0.45, 0.28, 1.0) : hue < 0.94 ? vec3(0.75, 0.92, 1.0) : hue < 0.975 ? vec3(1.0, 0.55, 0.25) : vec3(1.0, 0.28, 0.55);
  g.color *= 1.0 + near * 2.0;
  g.power = seen * (0.45 + 1.5 * deep) * smoothstep(0.0, 0.08, band) * (0.75 + 0.25 * sin(time * (0.8 + seed.z) + seed.x * 99.0)) * amount;
  vec4 on = projectionMatrix * modelViewMatrix * vec4(g.at, 1.0); vec2 from = abs(on.xy / on.w - calm.xy) / calm.zw;
  g.power *= (1.0 - still * (1.0 - smoothstep(0.85, 1.3, max(from.x, from.y)))) * (1.0 - front * (1.0 - smoothstep(3.6, 6.0, on.w)));`; // the last two lines: behind the words the grains go out, so the words stand on plain dark, and none drifts between the lens and his picture

export function createRing({ small }) {
  const value = (v) => ({ value: v }), flow = value(0), eye = value(new THREE.Vector3()), poke = value(new THREE.Vector3()), amount = value(1), calm = value(new THREE.Vector4(0, 0, 1, 1)), still = value(0), front = value(0);
  const grains = createGrains({ count: small ? 3000 : 8000, seed: 3, uniforms: { flow, eye, poke, amount, calm, still, front }, declare: `uniform float flow, amount, still, front; uniform vec3 eye, poke; uniform vec4 calm; ${AROUND}`, place: RING });
  return {
    mesh: grains.mesh, poke: poke.value,
    // here: the camera, measured from the hole. much: 0 hides the ring. box: the words' place in pixels, middle and half size. quiet: how much the grains keep out of it. shown: how much his picture is there
    set(ctx, here, much, [x, y, w, h], quiet, shown) {
      front.value = shown;
      calm.value.set((x / ctx.W) * 2 - 1, 1 - (y / ctx.H) * 2, (w / ctx.W) * 2, (h / ctx.H) * 2);
      still.value = quiet;
      flow.value += ctx.dt * (1 + ctx.heat * 5);
      eye.value.copy(here);
      amount.value = much;
      grains.mesh.visible = much > 0.003;
      if (grains.mesh.visible) grains.set(ctx);
    },
  };
}
