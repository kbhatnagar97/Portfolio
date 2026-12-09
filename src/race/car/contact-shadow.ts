// Contact shadow of gdd 13.6, after three's webgl_shadow_contact example: the shadow caster seen from the road up
// through a depth material that writes darkness by nearness, blurred twice, shown on a plane under the car.
// Everything happens in car space, so a bake stays valid wherever the car is.
import {
  Color,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  MeshDepthMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  UniformsUtils,
  WebGLRenderTarget,
} from 'three';
import type { BufferGeometry, Matrix4, WebGLRenderer } from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { HorizontalBlurShader } from 'three/examples/jsm/shaders/HorizontalBlurShader.js';
import { VerticalBlurShader } from 'three/examples/jsm/shaders/VerticalBlurShader.js';

const WIDTH = 3; // across the car, x
const LENGTH = 6; // along the car, z
const HEIGHT = 0.7; // capture height
const DARKNESS = 1.2;
// gdd 13.6 blur 3.5 in the example's units (1/256 of the plane) across its width, held in metres so both axes and tiers match
const BLUR_M = (3.5 * WIDTH) / 256;
// the asphalt stands up to 5 cm proud of track.toWorld at the crown (world/road/layout.ts): clear it by 2 mm
const LIFT = 0.052;

const DEPTH_OUT = 'gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );';

export interface IContactShadow {
  readonly plane: Mesh;
  /** Compiles the bake's shaders, off the main thread where the browser offers parallel compiling. */
  compile(renderer: WebGLRenderer): Promise<unknown>;
  /** Renders the caster at the given body pose; restores the renderer's target and clear colour. */
  bake(renderer: WebGLRenderer, body: Matrix4): void;
  dispose(): void;
}

const blurMaterial = (shader: typeof HorizontalBlurShader | typeof VerticalBlurShader) =>
  new ShaderMaterial({ ...shader, uniforms: UniformsUtils.clone(shader.uniforms), depthTest: false, depthWrite: false });

export const createContactShadow = (caster: BufferGeometry, size: number): IContactShadow => {
  const target = new WebGLRenderTarget(size / 2, size);
  const blurTarget = new WebGLRenderTarget(size / 2, size);
  target.texture.generateMipmaps = blurTarget.texture.generateMipmaps = false;

  const depth = new MeshDepthMaterial({ side: DoubleSide });
  depth.onBeforeCompile = (shader) => {
    if (import.meta.env.DEV && !shader.fragmentShader.includes(DEPTH_OUT)) throw new Error('contact shadow: depth output not found');
    shader.fragmentShader = shader.fragmentShader.replace(
      DEPTH_OUT,
      `gl_FragColor = vec4( vec3( 0.0 ), ( 1.0 - fragCoordZ ) * ${DARKNESS.toFixed(2)} );`,
    );
  };
  depth.customProgramCacheKey = () => 'car-contact-depth';

  const scene = new Scene();
  const casterMesh = new Mesh(caster, depth);
  casterMesh.matrixAutoUpdate = false;
  scene.add(casterMesh);
  // looks up from the road: image x is the car's x, image y the car's z
  const camera = new OrthographicCamera(-WIDTH / 2, WIDTH / 2, LENGTH / 2, -LENGTH / 2, 0, HEIGHT);
  camera.rotation.x = Math.PI / 2;
  camera.updateMatrixWorld();

  const horizontal = blurMaterial(HorizontalBlurShader);
  const vertical = blurMaterial(VerticalBlurShader);
  const quad = new FullScreenQuad();
  const blur = (renderer: WebGLRenderer, metres: number) => {
    quad.material = horizontal;
    horizontal.uniforms.tDiffuse.value = target.texture;
    horizontal.uniforms.h.value = metres / WIDTH;
    renderer.setRenderTarget(blurTarget);
    quad.render(renderer);
    quad.material = vertical;
    vertical.uniforms.tDiffuse.value = blurTarget.texture;
    vertical.uniforms.v.value = metres / LENGTH;
    renderer.setRenderTarget(target);
    quad.render(renderer);
  };

  const geometry = new PlaneGeometry(WIDTH, LENGTH).rotateX(-Math.PI / 2);
  const uv = geometry.getAttribute('uv');
  const position = geometry.getAttribute('position');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i) / WIDTH + 0.5, position.getZ(i) / LENGTH + 0.5);
  geometry.translate(0, LIFT, 0);
  const material = new MeshBasicMaterial({ map: target.texture, transparent: true, depthWrite: false });
  const plane = new Mesh(geometry, material);

  const clearColour = new Color();
  return {
    plane,
    compile(renderer) {
      // programs depend on the target they draw into, so compile against the bake's own; the blur passes join the
      // caster for the moment, as three compiles what a scene holds
      const previous = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      const passes = [new Mesh(geometry, horizontal), new Mesh(geometry, vertical)];
      scene.add(...passes);
      const ready = renderer.compileAsync(scene, camera);
      scene.remove(...passes);
      renderer.setRenderTarget(previous);
      return ready;
    },
    bake(renderer, body) {
      const previous = renderer.getRenderTarget();
      renderer.getClearColor(clearColour);
      const clearAlpha = renderer.getClearAlpha();
      casterMesh.matrix.copy(body);
      casterMesh.matrixWorldNeedsUpdate = true;
      renderer.setRenderTarget(target);
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      renderer.render(scene, camera);
      blur(renderer, BLUR_M);
      blur(renderer, BLUR_M * 0.4);
      renderer.setRenderTarget(previous);
      renderer.setClearColor(clearColour, clearAlpha);
    },
    dispose() {
      target.dispose();
      blurTarget.dispose();
      depth.dispose();
      horizontal.dispose();
      vertical.dispose();
      quad.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
};
