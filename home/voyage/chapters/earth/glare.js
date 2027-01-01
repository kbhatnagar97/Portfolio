// A light so bright that the lens itself shows: a hot middle, a soft halo, one long streak and a few rays. Used for the strike and for the sun.
// tight: how small the hot middle is. rays: how much of the star around it shows, 0 for a sun as a camera in orbit sees it
import * as THREE from 'three';
import { LIGHT } from '../../engine/picture.js';

const SHADER = {
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `precision highp float; varying vec2 vUv; uniform vec3 tint; uniform float power, time, tight, rays;
    void main() {
      vec2 p = vUv; float d = length(p), a = atan(p.y, p.x);
      float core = exp(-d * d * 520.0 * tight) * 9.0, halo = exp(-d * 9.0) * 0.55 + exp(-d * 3.2) * 0.07;
      float streak = exp(-abs(p.y) * 120.0) * exp(-abs(p.x) * 2.6) * 0.8 * mix(0.45, 1.0, rays);
      float star = rays * (pow(abs(cos(a * 3.0 + 0.4)), 90.0) * 0.3 + pow(abs(cos(a * 7.0 + 1.1 + sin(time * 0.3) * 0.08)), 160.0) * 0.06) * exp(-d * 4.5);
      vec3 c = (vec3(1.0) * core + tint * (halo + streak + star)) * power * (1.0 - smoothstep(0.75, 1.0, d));
      gl_FragColor = vec4(c, 0.0);
    }`,
};

export function createGlare() {
  const u = { tint: { value: new THREE.Color('#ffffff') }, power: { value: 0 }, time: { value: 0 }, tight: { value: 1 }, rays: { value: 1 } };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ ...SHADER, uniforms: u, transparent: true, depthWrite: false, depthTest: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }));
  mesh.frustumCulled = false;
  mesh.layers.set(LIGHT);
  const facing = new THREE.Quaternion();
  return {
    mesh, u,
    // at: where it is, in the chapter's own space. wide: how large the whole glare is there. one: the chapter's place on the road
    set(ctx, one, at, wide, power) {
      mesh.visible = power > 0.002;
      if (!mesh.visible) return;
      mesh.position.copy(at);
      mesh.scale.setScalar(wide);
      mesh.quaternion.copy(facing.copy(one.turn).invert()).multiply(ctx.camera.quaternion);
      u.power.value = power;
      u.time.value = ctx.t;
    },
  };
}
