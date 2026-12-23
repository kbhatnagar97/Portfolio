import {
  ACESFilmicToneMapping,
  type Camera,
  DepthTexture,
  HalfFloatType,
  type IUniform,
  Matrix4,
  type Object3D,
  type PerspectiveCamera,
  type Quaternion,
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
import { GRADE } from '../world/surface';
import type { IDisposable, ITier } from '../contracts';
import { createMirror } from './mirror';

/** What the final pass needs each frame; the loop fills one preallocated object. */
export interface IPostFrame {
  speedKmh: number;
  readonly exhaust: Vector3; // world position of the heat haze origin
  readonly ground: Vector3; // the road under the player's car and how it lies, for the mirror
  readonly turned: Quaternion;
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

// linear HDR before exposure: sky, asphalt and paint stay under 1 so the dark sky never bands through the bloom chain
const EXPOSURE = 1;
const BLOOM = { strength: 0.5, radius: 0.55, threshold: 1, knee: 0.5 };
// Motion blur: every pixel smears along the way it really moved since the last frame, found from its depth and the last
// camera, as an open shutter would. The cars write alpha 0, so they stay sharp and never smear into the road round them.
const SHUTTER_S = 0.45 / 60; // how long the shutter stays open, whatever the frame rate
const BLUR_CAP = 0.035; // of the screen, so a whip of the camera never turns to soup
const CUT_M = 8; // the camera moved further than this in one frame: a cut, not driving
// the plume in metres at the exhaust's distance, so it is the same size on every screen
const HAZE = { radiusM: 1, shiftM: 0.015 };
const HIGH_PASS_INPUT = 'vec4 texel = texture2D( tDiffuse, vUv );';
const ACROSS = new Vector2(1, 0);
const DOWN = new Vector2(0, 1);

const FRAGMENT = /* glsl */ `
precision highp float;

uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform sampler2D tBloom;
uniform float uBloom;
uniform mat4 uBefore;
uniform float uShutter;
uniform float uAspect;
uniform vec2 uCameraRange;
uniform float uHaze;
uniform vec2 uHazeAt;
uniform float uHazeDepth;
uniform float uHazeRadius;
uniform float uHazeShift;
uniform float uTime;
uniform vec3 uGrade;
uniform float uRich;
uniform float uVignette;

#include <tonemapping_pars_fragment>
#include <colorspace_pars_fragment>

varying vec2 vUv;

// metres from the camera: three's perspectiveDepthToViewZ, which lives in a GLSL 3 only chunk
float sceneDepth(vec2 at) {
  float near = uCameraRange.x;
  float far = uCameraRange.y;
  return near * far / (far - texture2D(tDepth, at).x * (far - near));
}

// The plume trails behind the exhaust and rises past the wing: the body, from 0.9 m behind the exhaust to 6 m ahead
// of it, keeps still, and a body part in front of the exhaust hides the plume altogether.
float hazeAt(vec2 uv) {
  vec2 fromExhaust = (uv - uHazeAt) * vec2(uAspect, 1.0);
  float disc = 1.0 - smoothstep(0.0, uHazeRadius, length(fromExhaust));
  float depth = sceneDepth(uv);
  float air = 1.0 - smoothstep(uHazeDepth - 1.4, uHazeDepth - 0.9, depth) + smoothstep(uHazeDepth + 6.0, uHazeDepth + 8.0, depth);
  float open = step(uHazeDepth - 0.3, sceneDepth(uHazeAt));
  return disc * air * open;
}

void main() {
  vec2 uv = vUv;

  if (uHaze > 0.0) {
    float haze = uHaze * hazeAt(uv);
    uv += haze * uHazeShift * vec2(sin(uv.y * 160.0 + uTime * 12.0), cos(uv.x * 120.0 + uTime * 9.0));
  }

  vec4 color = texture2D(tDiffuse, uv);

  if (uShutter > 0.0 && color.a > 0.5) {
    vec4 before = uBefore * vec4(vec3(uv, texture2D(tDepth, uv).x) * 2.0 - 1.0, 1.0);
    vec2 moved = (uv - (before.xy / before.w * 0.5 + 0.5)) * uShutter;
    float far = length(moved * vec2(1.0, 1.0 / uAspect));
    if (far > 0.0007) {
      moved *= min(1.0, ${BLUR_CAP.toFixed(4)} / far);
      // each pixel starts its taps at its own offset, so eight of them never band
      float start = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
      vec3 sum = color.rgb;
      float weight = 1.0;
      for (int i = 0; i < 8; i++) {
        vec4 tap = texture2D(tDiffuse, uv + moved * ((float(i) + start) / 7.0 - 0.5));
        float open = clamp(tap.a, 0.0, 1.0);
        sum += tap.rgb * open;
        weight += open;
      }
      color.rgb = sum / weight;
    }
  }

  color.rgb += uBloom * texture2D(tBloom, uv).rgb;
  color.rgb *= 1.0 - uVignette * smoothstep(0.3, 0.75, length(vUv - 0.5));
  color.rgb = ACESFilmicToneMapping(color.rgb * uGrade);
  color.rgb = clamp(mix(vec3(dot(color.rgb, vec3(0.2126, 0.7152, 0.0722))), color.rgb, uRich), 0.0, 1.0);
  color = sRGBTransferOETF(color);

  // two interleaved gradient noises make a triangular dither of one step either way: no banding in a dark 8 bit sky
  float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float noise2 = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 17.0, vec2(0.06711056, 0.00583715))));
  gl_FragColor = vec4(color.rgb + (noise + noise2 - 1.0) / 255.0, 1.0);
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

/**
 * One render of the scene into one multisampled half float target per frame (one resolve, plus the depth on tiers
 * with haze), the bloom chain read from the resolved texture, then a final pass on three's OutputShader that adds
 * bloom, motion blur, heat haze, vignette, dither and the exposure. Strengths are uniforms, so every tier runs the
 * same programs, and the warm frames run the bloom chain on every tier, so a later step up compiles nothing.
 */
const targetPost = (renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): IPost => {
  // the haze reads the resolved depth; tiers without haze skip that resolve (setTier)
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthTexture: new DepthTexture(1, 1) });
  target.texture.name = 'race.scene';
  // the pass supplies the chain's targets and materials; its own render() would blend back into the multisampled
  // target and resolve it a second time, so the final pass adds the bloom instead
  const bloom = new UnrealBloomPass(new Vector2(1, 1), BLOOM.strength, BLOOM.radius, BLOOM.threshold);
  bloom.compositeMaterial.uniforms.bloomRadius.value = BLOOM.radius;
  const highPass = bloom.highPassUniforms as Record<string, IUniform>;
  // a soft knee: a highlight hovering at the threshold fades in and out instead of flickering
  highPass.smoothWidth.value = BLOOM.knee;
  const highPassMaterial = bloom.materialHighPassFilter;
  if (import.meta.env.DEV && !highPassMaterial.fragmentShader.includes(HIGH_PASS_INPUT)) throw new Error('post: bloom high pass input not found');
  // one NaN or infinite pixel would spread through the blur chain as a black block
  highPassMaterial.fragmentShader = highPassMaterial.fragmentShader.replace(
    HIGH_PASS_INPUT,
    `${HIGH_PASS_INPUT}
			texel = max( texel, vec4( 0.0 ) );
			if ( any( isnan( texel ) ) || any( isinf( texel ) ) ) texel = vec4( 0.0 );`,
  );
  const bloomOut = bloom.renderTargetsHorizontal[0];
  const material = new RawShaderMaterial({
    name: 'race.output',
    uniforms: {
      tDiffuse: { value: target.texture },
      tDepth: { value: target.depthTexture },
      tBloom: { value: bloomOut.texture },
      uBloom: { value: 0 },
      toneMappingExposure: { value: EXPOSURE },
      uBefore: { value: new Matrix4() },
      uShutter: { value: 0 },
      uAspect: { value: 1 },
      uCameraRange: { value: new Vector2(camera.near, camera.far) },
      uHaze: { value: 0 },
      uHazeAt: { value: new Vector2(0.5, 0.2) },
      uHazeDepth: { value: 1 },
      uHazeRadius: { value: 0 },
      uHazeShift: { value: 0 },
      uTime: { value: 0 },
      uVignette: { value: 0.15 },
      ...GRADE,
    },
    vertexShader: OutputShader.vertexShader,
    fragmentShader: FRAGMENT,
    depthTest: false,
    depthWrite: false,
  });
  const mirror = createMirror(renderer, scene);
  const quad = new FullScreenQuad(material);
  const u = material.uniforms;
  const exhaust = new Vector3();
  const exhaustInView = new Vector3();
  const eye = new Vector3();
  let tier: ITier | null = null;
  let width = 1;
  let height = 1;
  let calls = 0;
  let triangles = 0;
  const seen = new Matrix4(); // this frame's view and projection
  const last = new Matrix4(); // and the last one's
  const lastEye = new Vector3(Infinity, 0, 0);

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

  /** The plume's disc and ripple, metres at the exhaust's distance turned into shares of the screen height. */
  const aimHaze = (frame: Readonly<IPostFrame>) => {
    exhaustInView.copy(frame.exhaust).applyMatrix4(camera.matrixWorldInverse);
    exhaust.copy(frame.exhaust).project(camera);
    const onScreen = exhaust.z < 1 && Math.abs(exhaust.x) < 1.2 && Math.abs(exhaust.y) < 1.2;
    const distance = Math.max(camera.near, -exhaustInView.z);
    const perMetre = 1 / (2 * distance * Math.tan((camera.fov * Math.PI) / 360));
    u.uHaze.value = tier?.haze && !frame.calm && onScreen ? 1 : 0;
    u.uHazeAt.value.set(exhaust.x * 0.5 + 0.5, exhaust.y * 0.5 + 0.5);
    u.uHazeDepth.value = distance;
    u.uHazeRadius.value = HAZE.radiusM * perMetre;
    u.uHazeShift.value = HAZE.shiftM * perMetre;
    u.uCameraRange.value.set(camera.near, camera.far);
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
      mirror.setSize(w, h);
      sizeBloom();
    },
    setTier(next) {
      tier = next;
      target.resolveDepthBuffer = next.haze || next.motionBlur;
      mirror.setTier(next);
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
      mirror.render(camera, frame.ground, frame.turned);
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

      seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      eye.setFromMatrixPosition(camera.matrixWorld);
      const rolling = tier?.motionBlur && !frame.calm && frame.dt > 0 && eye.distanceTo(lastEye) < CUT_M;
      u.uShutter.value = rolling ? SHUTTER_S / frame.dt : 0;
      u.uBefore.value.copy(seen).invert().premultiply(last);
      last.copy(seen);
      lastEye.copy(eye);
      aimHaze(frame);
      u.uTime.value = frame.timeS;

      renderer.setRenderTarget(null);
      quad.render(renderer);
      renderer.autoClear = true;
    },
    dispose() {
      mirror.dispose();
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
    render() {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      calls = renderer.info.render.calls;
      triangles = renderer.info.render.triangles;
    },
    dispose() {},
  };
};

/**
 * The post pipeline without EffectComposer, whose cloned targets would double the multisampled memory.
 * Without EXT_color_buffer_float there is no half float target, so the scene draws straight to the canvas.
 */
export const createPost = (renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, floatBuffers: boolean): IPost =>
  floatBuffers ? targetPost(renderer, scene, camera) : canvasPost(renderer, scene, camera);
