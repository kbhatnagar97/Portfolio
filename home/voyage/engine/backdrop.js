// A costly full-screen picture, painted at fewer pixels than the page and laid behind everything else in a chapter.
import * as THREE from 'three';
import { compileFor } from './compile.js';

// it stands at a distance of its own, so the lens can bring it into focus
const SHOW = { vertexShader: 'out vec2 uv0; uniform float deep; void main() { uv0 = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, deep, 1.0); }', fragmentShader: 'precision highp float; in vec2 uv0; out vec4 o; uniform sampler2D map; uniform float gain; void main() { o = vec4(texture(map, uv0).rgb * gain, 1.0); }' };

export function createBackdrop(renderer, quad, { part = 0.62 } = {}) {
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }), scene = new THREE.Scene(), flat = new THREE.Camera(), value = (v) => ({ value: v });
  scene.add(quad);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, ...SHOW, uniforms: { map: value(target.texture), gain: value(1), deep: value(1) }, depthFunc: THREE.AlwaysDepth, depthWrite: true, toneMapped: false }));
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  mesh.userData.holds = [target, scene];
  return {
    mesh, texture: target.texture,
    warm: () => compileFor(renderer, target, scene, flat),
    // away: how far off it seems to be
    paint(ctx, away) {
      const { near, far } = ctx.camera;
      mesh.material.uniforms.deep.value = away ? (far + near - (2 * far * near) / away) / (far - near) : 1;
      const w = Math.max(2, Math.round(ctx.W * ctx.D * part)), h = Math.max(2, Math.round(ctx.H * ctx.D * part));
      if (target.width !== w || target.height !== h) target.setSize(w, h);
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.setRenderTarget(target);
      renderer.render(scene, flat);
      renderer.setRenderTarget(null);
    },
  };
}
