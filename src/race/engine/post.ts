import {
  ACESFilmicToneMapping,
  type Camera,
  HalfFloatType,
  type IUniform,
  type Object3D,
  type PerspectiveCamera,
  RawShaderMaterial,
  type Scene,
  type Texture,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputShader } from 'three/examples/jsm/shaders/OutputShader.js';
import type { IDisposable, ITier } from '../contracts';

/** What the final pass needs each frame; the loop fills one preallocated object. */
export interface IPostFrame {
  speedKmh: number;
  tunnel: number; // 0..1, drives the exposure adaptation
  readonly exhaust: Vector3; // world position of the heat haze origin
  dt: number;
  timeS: number;
  calm: boolean;
}

export interface IPost extends IDisposable {
  readonly calls: number; // draw calls of the latest main pass
  readonly triangles: number;
  setSize(width: number, height: number): void;
  setTier(tier: ITier): void;
  compile(): Promise<void>; // with the frame's render target bound, so programs match the real frames
  upload(): void; // every geometry and texture of the scene, once, so nothing uploads mid lap
  render(frame: Readonly<IPostFrame>, warm?: boolean): void; // warm also runs bloom on tiers without it, to compile it
}

const EXPOSURE = 0.8;
const TUNNEL_EXPOSURE = 1.28;
// time constant: 95 percent of the way in 0.6 s, so the tunnel exit blows out and then settles
const ADAPT_S = 0.2;
const BLUR_FROM_KMH = 150;
const BLUR_FULL_KMH = 300;
const BLUR_MAX = 0.012; // share of the screen height at full speed
const BLOOM = { strength: 0.3, radius: 0.4, threshold: 0.9 };
const ACROSS = new Vector2(1, 0);
const DOWN = new Vector2(0, 1);

const FRAGMENT = /* glsl */ `
precision highp float;

uniform sampler2D tDiffuse;
uniform sampler2D tBloom;
uniform float uBloom;
uniform float uBlur;
uniform float uAspect;
uniform float uHaze;
uniform vec2 uHazeAt;
uniform float uTime;
uniform float uVignette;

#include <tonemapping_pars_fragment>
#include <colorspace_pars_fragment>

varying vec2 vUv;

void main() {
  vec2 uv = vUv;

  vec2 fromExhaust = (uv - uHazeAt) * vec2(uAspect, 1.0);
  float haze = uHaze * (1.0 - smoothstep(0.0, 0.08, length(fromExhaust)));
  uv += haze * 0.003 * vec2(sin(uv.y * 160.0 + uTime * 12.0), cos(uv.x * 120.0 + uTime * 9.0));

  vec4 color = texture2D(tDiffuse, uv);

  if (uBlur > 0.0) {
    vec2 fromCentre = uv - 0.5;
    float reach = uBlur * smoothstep(0.28, 0.5, length(fromCentre));
    vec2 tap = normalize(fromCentre * vec2(uAspect, 1.0) + 1e-5) * vec2(1.0 / uAspect, 1.0) * (reach / 7.0);
    for (int i = 1; i < 8; i++) color += texture2D(tDiffuse, uv - tap * float(i));
    color /= 8.0;
  }

  color.rgb += uBloom * texture2D(tBloom, uv).rgb;
  color.rgb *= 1.0 - uVignette * smoothstep(0.3, 0.75, length(vUv - 0.5));
  color.rgb = ACESFilmicToneMapping(color.rgb);
  color = sRGBTransferOETF(color);

  // interleaved gradient noise: a blue noise like dither that needs no texture
  float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  gl_FragColor = vec4(color.rgb + (noise - 0.5) / 255.0, 1.0);
}
`;

// Forces every object visible and unculled for one draw, then restores both flags.
const drawAll = (renderer: WebGLRenderer, scene: Object3D, camera: Camera) => {
  const hidden: Object3D[] = [];
  const culled: Object3D[] = [];
  scene.traverse((object) => {
    if (!object.visible) hidden.push(object);
    if (object.frustumCulled) culled.push(object);
    object.visible = true;
    object.frustumCulled = false;
  });
  renderer.render(scene, camera);
  for (const object of hidden) object.visible = false;
  for (const object of culled) object.frustumCulled = true;
};

// Exposure eases toward the tunnel value inside and back outside (gdd 15.1).
const adapt = (exposure: number, { tunnel, dt }: Readonly<IPostFrame>) =>
  exposure + (EXPOSURE + (TUNNEL_EXPOSURE - EXPOSURE) * tunnel - exposure) * (1 - Math.exp(-dt / ADAPT_S));

/**
 * One render of the scene into one multisampled half float target per frame (one resolve), the bloom chain read from
 * the resolved texture, then a final pass on three's OutputShader that adds bloom, speed blur, heat haze, vignette,
 * dither and the exposure. Strengths are uniforms, so every tier runs the same programs.
 */
const targetPost = (renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): IPost => {
  // nothing reads the scene depth after the frame, so the resolve skips it
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, resolveDepthBuffer: false });
  target.texture.name = 'race.scene';
  // the pass supplies the chain's targets and materials; its own render() would blend back into the multisampled
  // target and resolve it a second time, so the final pass adds the bloom instead
  const bloom = new UnrealBloomPass(new Vector2(1, 1), BLOOM.strength, BLOOM.radius, BLOOM.threshold);
  bloom.compositeMaterial.uniforms.bloomRadius.value = BLOOM.radius;
  const highPass = bloom.highPassUniforms as Record<string, IUniform>;
  const bloomOut = bloom.renderTargetsHorizontal[0];
  const material = new RawShaderMaterial({
    name: 'race.output',
    uniforms: {
      tDiffuse: { value: target.texture },
      tBloom: { value: bloomOut.texture },
      uBloom: { value: 0 },
      toneMappingExposure: { value: EXPOSURE },
      uBlur: { value: 0 },
      uAspect: { value: 1 },
      uHaze: { value: 0 },
      uHazeAt: { value: new Vector2(0.5, 0.2) },
      uTime: { value: 0 },
      uVignette: { value: 0.15 },
    },
    vertexShader: OutputShader.vertexShader,
    fragmentShader: FRAGMENT,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new FullScreenQuad(material);
  const u = material.uniforms;
  const exhaust = new Vector3();
  let tier: ITier | null = null;
  let width = 1;
  let height = 1;
  let calls = 0;
  let triangles = 0;

  const sizeBloom = () => {
    // the chain starts at half the size it is given; tiers without bloom keep a small chain for the warm up
    const scale = (tier?.bloomScale || 0.25) * 2;
    bloom.setSize(Math.max(2, Math.round(width * scale)), Math.max(2, Math.round(height * scale)));
  };

  const pass = (target: WebGLRenderTarget) => {
    renderer.setRenderTarget(target);
    quad.render(renderer);
  };

  const runBloom = (input: Texture) => {
    highPass.tDiffuse.value = input;
    quad.material = bloom.materialHighPassFilter;
    pass(bloom.renderTargetBright);
    let source = bloom.renderTargetBright;
    for (let i = 0; i < bloom.nMips; i++) {
      const blur = bloom.separableBlurMaterials[i];
      quad.material = blur;
      blur.uniforms.colorTexture.value = source.texture;
      blur.uniforms.direction.value = ACROSS;
      pass(bloom.renderTargetsHorizontal[i]);
      blur.uniforms.colorTexture.value = bloom.renderTargetsHorizontal[i].texture;
      blur.uniforms.direction.value = DOWN;
      pass(bloom.renderTargetsVertical[i]);
      source = bloom.renderTargetsVertical[i];
    }
    quad.material = bloom.compositeMaterial;
    pass(bloomOut);
    quad.material = material;
  };

  return {
    get calls() {
      return calls;
    },
    get triangles() {
      return triangles;
    },
    setSize(w, h) {
      width = w;
      height = h;
      target.setSize(w, h);
      u.uAspect.value = w / h;
      sizeBloom();
    },
    setTier(next) {
      tier = next;
      const samples = Math.min(next.msaa, renderer.capabilities.maxSamples);
      if (samples !== target.samples) {
        // a disposed target reallocates on its next use, now with the new sample count
        target.dispose();
        target.samples = samples;
      }
      sizeBloom();
    },
    async compile() {
      renderer.setRenderTarget(target);
      const ready = renderer.compileAsync(scene, camera);
      renderer.setRenderTarget(null);
      await ready;
    },
    upload() {
      const small = new WebGLRenderTarget(4, 4, { type: HalfFloatType });
      renderer.setRenderTarget(small);
      drawAll(renderer, scene, camera);
      renderer.setRenderTarget(null);
      small.dispose();
    },
    render(frame, warm = false) {
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      // info resets on every render call, so these cover the main pass alone, the one the tier budgets count
      calls = renderer.info.render.calls;
      triangles = renderer.info.render.triangles;

      // full screen passes overwrite every pixel, so they skip the clear
      renderer.autoClear = false;
      const bloomOn = (tier?.bloomScale ?? 0) > 0;
      if (bloomOn || warm) runBloom(target.texture);
      u.uBloom.value = bloomOn ? 1 : 0;

      u.toneMappingExposure.value = adapt(u.toneMappingExposure.value, frame);
      const speedShare = Math.min(1, Math.max(0, (frame.speedKmh - BLUR_FROM_KMH) / (BLUR_FULL_KMH - BLUR_FROM_KMH)));
      u.uBlur.value = tier?.radialBlur && !frame.calm ? speedShare * BLUR_MAX : 0;
      exhaust.copy(frame.exhaust).project(camera);
      const onScreen = exhaust.z < 1 && Math.abs(exhaust.x) < 1.2 && Math.abs(exhaust.y) < 1.2;
      u.uHaze.value = tier?.haze && !frame.calm && onScreen ? 1 : 0;
      u.uHazeAt.value.set(exhaust.x * 0.5 + 0.5, exhaust.y * 0.5 + 0.5);
      u.uTime.value = frame.timeS;

      renderer.setRenderTarget(null);
      quad.render(renderer);
      renderer.autoClear = true;
    },
    dispose() {
      target.dispose();
      bloom.dispose();
      quad.dispose();
      material.dispose();
    },
  };
};

/** The scene straight to the antialiased canvas, tone mapped and encoded by three's own materials: no bloom, blur or haze. */
const canvasPost = (renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): IPost => {
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = EXPOSURE;
  let calls = 0;
  let triangles = 0;

  return {
    get calls() {
      return calls;
    },
    get triangles() {
      return triangles;
    },
    setSize() {},
    setTier() {},
    async compile() {
      renderer.setRenderTarget(null);
      await renderer.compileAsync(scene, camera);
    },
    upload() {
      // to the canvas under the poster: a render target would build programs without tone mapping that no frame uses
      renderer.setRenderTarget(null);
      drawAll(renderer, scene, camera);
    },
    render(frame) {
      renderer.toneMappingExposure = adapt(renderer.toneMappingExposure, frame);
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      calls = renderer.info.render.calls;
      triangles = renderer.info.render.triangles;
    },
    dispose() {},
  };
};

/**
 * gdd 15.2 without EffectComposer, whose cloned targets would double the multisampled memory (web-engineering 8.6).
 * Without EXT_color_buffer_float there is no half float target, so the scene draws straight to the canvas.
 */
export const createPost = (renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, floatBuffers: boolean): IPost =>
  floatBuffers ? targetPost(renderer, scene, camera) : canvasPost(renderer, scene, camera);
