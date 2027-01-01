// Dust that goes with you from the first screen to the last. It fills a box around the camera that has no walls:
// what leaves on one side comes in on the other, so there is always something near the lens, and it never stops drifting.
import * as THREE from 'three';
import { createGrains } from './grains.js';

export function createDust({ small }) {
  const value = (v) => ({ value: v }), eye = value(new THREE.Vector3()), gone = value(new THREE.Vector3()), box = value(40), amount = value(1), tintA = value(new THREE.Color()), tintB = value(new THREE.Color()), aim = value(new THREE.Vector3(0, 0, -1)), push = value(0);
  const grains = createGrains({
    count: small ? 700 : 1700,
    uniforms: { eye, gone, box, amount, tintA, tintB, aim, push },
    declare: 'uniform vec3 eye, gone, tintA, tintB, aim; uniform float box, amount, push;',
    place: `
      vec3 sway = vec3(sin(time * 0.23 + seed.w * 41.0), sin(time * 0.19 + seed.x * 37.0), sin(time * 0.17 + seed.y * 43.0)) * 0.035 + vec3(0.006, 0.010, -0.004) * time;
      vec3 p = (fract(seed.xyz - gone + sway) - 0.5) * box; float off = length(p) / (box * 0.5);
      vec3 aside = p - aim * dot(p, aim); float deep = max(dot(p, aim), 0.001), near = length(aside) / deep;
      p += normalize(aside + 1e-5) * deep * 0.09 * push * exp(-near * near * 90.0); // it makes way for the pointer
      g.at = eye + p;
      g.size = box * (0.00035 + 0.0016 * pow(seed.w, 7.0));
      g.color = mix(tintA, tintB, fract(seed.w * 7.31));
      g.power = amount * smoothstep(1.0, 0.7, off) * (0.35 + 1.6 * pow(fract(seed.w * 3.7), 3.0)) * (0.7 + 0.3 * sin(time * (0.6 + seed.x) + seed.y * 60.0));`,
  });
  const scene = new THREE.Scene(), last = new THREE.Vector3();
  let known = false;
  scene.add(grains.mesh);
  return {
    scene, grains,
    set(ctx, air) {
      const p = ctx.camera.position;
      if (!known || last.distanceTo(p) > box.value * 40) last.copy(p);
      known = true;
      box.value = air.room[0];
      gone.value.addScaledVector(last.sub(p), -1 / box.value);
      gone.value.set(gone.value.x % 1, gone.value.y % 1, gone.value.z % 1);
      last.copy(p);
      eye.value.copy(p);
      amount.value = air.dust[0];
      tintA.value.fromArray(air.dustA);
      tintB.value.fromArray(air.dustB);
      aim.value.copy(ctx.ptr.ray);
      push.value = ctx.ptr.awake;
      grains.u.solid.value = air.dustSolid[0];
      grains.mesh.visible = air.dust[0] > 0.004;
      grains.set(ctx);
    },
  };
}
