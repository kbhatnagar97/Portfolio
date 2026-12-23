// The desert night over the city: a dome in the far band, deep blue black overhead, the city's glow on the horizon,
// the mountain ring as a dark silhouette band and a few stars. A capture of the same night with floodlight heads,
// lit towers and neon around it is filtered once at load into the environment the cars and glass reflect.
import {
  BackSide,
  BoxGeometry,
  BufferAttribute,
  CircleGeometry,
  Color,
  CubeCamera,
  CylinderGeometry,
  HalfFloatType,
  Mesh,
  PMREMGenerator,
  RawShaderMaterial,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  WebGLCoordinateSystem,
  WebGLCubeRenderTarget,
  type BufferGeometry,
  type Object3D,
  type PerspectiveCamera,
  type Texture,
  type WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { IBuildJob, IGpuResident, ILoadQuality } from '../contracts';
import type { IFarBand } from './far';
import { createRandom } from './random';

const DOME_RADIUS = 8000; // inside the band's 9 km far plane
const IN_VIEW = 0.95; // without a band the dome shrinks to this share of the camera's far plane
const CAPTURE_FAR = 10000;
const ENVIRONMENT = 0.6; // the dark of the capture stays dark on the paint, and its lamps and neon are bright enough to glint
const SKY_ORDER = -9; // after the rest of the band, so only open sky is shaded
const BLUR_SPLIT = 2; // the filter's blur steps before this run in one job, the rest in the next

// three's own pole axes for the filter's blur, in its order (PMREMGenerator 0.179 keeps them private)
const PHI = (1 + Math.sqrt(5)) / 2;
const POLE_AXES = [
  new Vector3(-PHI, 1 / PHI, 0), new Vector3(PHI, 1 / PHI, 0), new Vector3(-1 / PHI, 0, PHI), new Vector3(1 / PHI, 0, PHI),
  new Vector3(0, PHI, -1 / PHI), new Vector3(0, PHI, 1 / PHI), new Vector3(-1, 1, -1), new Vector3(1, 1, -1),
  new Vector3(-1, 1, 1), new Vector3(1, 1, 1),
];

// linear radiance; the glow is the city's light scattered in the desert air
const ZENITH = new Color(0.0014, 0.002, 0.0058);
const HIGH = new Color(0.0032, 0.0042, 0.0115);
const GLOW_WARM = new Color(0.05, 0.03, 0.03);
const GLOW_COOL = new Color(0.022, 0.017, 0.036);
const MOUNTAIN = new Color(0.0055, 0.0052, 0.0072);

/** The haze colour: far ground and towers fade toward the dark ranges, so the glow above them stays the bright part. */
export const HORIZON = MOUNTAIN.clone().multiplyScalar(1.6).add(GLOW_WARM.clone().lerp(GLOW_COOL, 0.5).multiplyScalar(0.15));

const vec3 = (c: Color) => `vec3( ${c.r.toFixed(5)}, ${c.g.toFixed(5)}, ${c.b.toFixed(5)} )`;

// shared by the dome and its capture: radiance for a view direction, mountains and stars included
const SKY_GLSL = /* glsl */ `
float skyHash( vec3 p ) {
  p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) );
  p += dot( p, p.yxz + 33.33 );
  return fract( ( p.x + p.y ) * p.z );
}
// pow is undefined for a negative base, so squares are written out
float skyBump( float x ) {
  return exp( -x * x );
}
// the ring of ranges round the valley, in radians of elevation by bearing: high to the west, a near ridge east
float skyRidge( float bearing ) {
  float r = 0.032;
  r += 0.016 * skyBump( ( bearing - 4.55 ) / 0.55 );
  r += 0.02 * skyBump( ( bearing - 1.35 ) / 0.22 );
  r += 0.008 * skyBump( ( bearing - 3.1 ) / 0.4 );
  r += 0.006 * sin( bearing * 7.0 + 1.3 ) + 0.004 * sin( bearing * 17.0 + 0.4 ) + 0.0025 * sin( bearing * 41.0 + 2.1 );
  r += 0.0012 * sin( bearing * 97.0 );
  return r;
}
vec3 skyRadiance( vec3 dir ) {
  float e = asin( clamp( dir.y, -1.0, 1.0 ) );
  float bearing = atan( dir.x, -dir.z ) + 3.14159265;
  float warmth = 0.55 + 0.45 * sin( bearing + 2.2 );
  vec3 glow = mix( ${vec3(GLOW_COOL)}, ${vec3(GLOW_WARM)}, warmth );
  float lift = max( e, 0.0 );
  vec3 sky = mix( ${vec3(HIGH)}, ${vec3(ZENITH)}, smoothstep( 0.15, 1.2, lift ) );
  sky += glow * ( exp( -lift / 0.07 ) + 0.28 * exp( -lift / 0.32 ) );
  // stars, few and faint over a lit city
  vec3 p = dir * 180.0;
  vec3 cell = floor( p );
  if ( skyHash( cell ) > 0.996 ) {
    vec3 star = cell + 0.5 + 0.3 * ( vec3( skyHash( cell + 7.1 ), skyHash( cell + 3.7 ), skyHash( cell + 1.3 ) ) - 0.5 );
    float d = length( p - star * ( length( p ) / length( star ) ) );
    float width = max( fwidth( p.x ) + fwidth( p.y ) + fwidth( p.z ), 0.02 ) * 0.6;
    sky += vec3( 0.9, 0.92, 1.0 ) * ( 0.08 + 0.3 * skyHash( cell + 9.0 ) ) * ( 1.0 - smoothstep( 0.0, width, d ) ) * smoothstep( 0.12, 0.4, lift );
  }
  float ridge = skyRidge( bearing );
  float edge = max( fwidth( e ), 1e-4 );
  float land = 1.0 - smoothstep( ridge - edge, ridge + edge, e );
  return mix( sky, ${vec3(MOUNTAIN)} + glow * 0.12, land );
}
`;

const VERTEX = /* glsl */ `
#include <common>
varying vec3 vSkyDir;
void main() {
  vSkyDir = normalize( position );
  #include <begin_vertex>
  #include <project_vertex>
}
`;

const FRAGMENT = /* glsl */ `
varying vec3 vSkyDir;
${SKY_GLSL}
void main() {
  gl_FragColor = vec4( skyRadiance( normalize( vSkyDir ) ), 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// Raw GLSL for the capture's city, as the built in unlit material costs milliseconds of shader assembly on the main thread.
const CAPTURE_VERTEX = /* glsl */ `
precision highp float;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
attribute vec3 position;
attribute vec3 color;
varying vec3 vColour;
void main() {
  vColour = color;
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}
`;

const CAPTURE_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vColour;
void main() {
  gl_FragColor = vec4( vColour, 1.0 );
}
`;

const createSkyMaterial = () =>
  new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, side: BackSide, depthWrite: false, fog: false });

/** Bakes a colour into every vertex, so the capture scene draws unlit with one program. */
const painted = (geometry: BufferGeometry, colour: Color) => {
  const count = geometry.getAttribute('position').count;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colour.toArray(colours, i * 3);
  return geometry.setAttribute('color', new BufferAttribute(colours, 3));
};

/** A block at a bearing from the origin, its broad face turned to the origin, standing on base. */
const standing = (bearing: number, radius: number, width: number, height: number, depth: number, base: number) =>
  new BoxGeometry(1, 1, 1)
    .translate(0, 0.5, 0)
    .scale(width, height, depth)
    .rotateY(-bearing)
    .translate(Math.sin(bearing) * radius, base, -Math.cos(bearing) * radius);

// What a car on the track sees round it at night: the dark road, the heads of the masts, neon and screens at street
// level, lit towers further out. Colours are linear radiance, many above 1 for the highlights.
const createCaptureGeometry = () => {
  const random = createRandom(97);
  const parts: BufferGeometry[] = [];
  parts.push(painted(new CircleGeometry(14, 32).rotateX(-Math.PI / 2).translate(0, -0.55, 0), new Color(0.05, 0.05, 0.056)));
  parts.push(painted(new CircleGeometry(4000, 48).rotateX(-Math.PI / 2).translate(0, -0.6, 0), new Color(0.006, 0.0055, 0.005)));
  for (let i = 0; i < 18; i++) {
    const bearing = (i / 18) * Math.PI * 2 + random() * 0.2;
    parts.push(painted(standing(bearing, 22 + random() * 26, 4, 1, 0.5, 14 + random() * 3), new Color(22, 21, 18.5)));
  }
  // the floodlit haze over the circuit, seen from inside: what gives the paint its sheen, as the bright sky does by day
  parts.push(painted(new CylinderGeometry(190, 190, 110, 32, 1, true).scale(-1, 1, 1).translate(0, 55, 0), new Color(0.55, 0.56, 0.64)));
  const neon = [new Color(6, 0.6, 4), new Color(0.5, 4.5, 6), new Color(6.5, 4, 0.9), new Color(1.5, 1, 6.5)];
  for (let i = 0; i < 16; i++) {
    const bearing = random() * Math.PI * 2;
    parts.push(painted(standing(bearing, 70 + random() * 90, 10 + random() * 16, 2 + random() * 6, 0.5, 4 + random() * 14), neon[i % neon.length]));
  }
  const windows = [new Color(0.16, 0.11, 0.065), new Color(0.12, 0.1, 0.085), new Color(0.2, 0.13, 0.07)];
  const crowns = [new Color(2, 1.9, 1.8), new Color(0.5, 1.8, 2.2), new Color(2.2, 0.6, 1.7), new Color(2.3, 1.6, 0.7)];
  for (let i = 0; i < 34; i++) {
    const bearing = (i / 34) * Math.PI * 2 + random() * 0.15;
    const radius = 220 + random() * 520;
    const height = 50 + random() * 170;
    const width = 40 + random() * 60;
    parts.push(painted(standing(bearing, radius, width, height, 30, -1), windows[i % windows.length]));
    if (random() < 0.4) parts.push(painted(standing(bearing, radius - 1, width + 2, 5, 32, height - 6), crowns[i % crowns.length]));
  }
  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return geometry;
};

/** PMREMGenerator steps that three 0.179 keeps private, run here one job at a time. */
interface IFilterInternals {
  _setSize(cubeSize: number): void;
  _allocateTargets(): WebGLRenderTarget;
  _textureToCubeUV(texture: Texture, target: WebGLRenderTarget): void;
  _blur(target: WebGLRenderTarget, lodIn: number, lodOut: number, sigma: number, poleAxis: Vector3): void;
  readonly _blurMaterial: ShaderMaterial;
  readonly _lodPlanes: readonly BufferGeometry[];
  readonly _sigmas: readonly number[];
}

export interface ISky extends IGpuResident {
  readonly dome: Mesh; // added to the scene; in the far band when there is one
  readonly horizon: Color; // the haze colour, linear
  // allocation and compiles first; the capture later, when the GPU has worked through them and its first draw is cheap
  jobs(): { readonly prepare: IBuildJob[]; readonly capture: IBuildJob[] };
  follow(camera: PerspectiveCamera): void;
  clear(on: boolean): void; // off under rain cloud, which hides the stars and the ranges
}

export interface ISkyDeps {
  readonly renderer: WebGLRenderer;
  readonly load: ILoadQuality;
  readonly scene: Scene;
  readonly band?: IFarBand; // without one (the track lab) the dome stays inside the camera's own far plane
}

export const createSky = (deps: ISkyDeps): ISky => {
  const { load, scene, band } = deps;
  const domeGeometry = new SphereGeometry(DOME_RADIUS, 48, 24);
  const domeMaterial = createSkyMaterial();
  if (band) {
    domeMaterial.onBeforeCompile = (shader) => band.patch(shader);
    domeMaterial.customProgramCacheKey = () => 'world-sky-band';
  }
  const dome = new Mesh(domeGeometry, domeMaterial);
  dome.name = 'sky';
  band?.add(dome);
  dome.frustumCulled = false;
  dome.renderOrder = SKY_ORDER;
  scene.add(dome);

  const captureSky = new Mesh(domeGeometry, createSkyMaterial());
  const captureMaterial = new RawShaderMaterial({ vertexShader: CAPTURE_VERTEX, fragmentShader: CAPTURE_FRAGMENT });
  const captureGeometry = createCaptureGeometry();
  const captureCity = new Mesh(captureGeometry, captureMaterial);
  // a cube capture looks every way, so culling would only cost bounding spheres
  for (const mesh of [captureSky, captureCity]) mesh.frustumCulled = false;
  // drawn apart, the city first so the sky behind it is skipped
  const cityScene = new Scene().add(captureCity);
  const skyScene = new Scene().add(captureSky);
  const nothing = new Scene();
  const capture = new WebGLCubeRenderTarget(load.envSize, { type: HalfFloatType, generateMipmaps: false });
  const cameras = new CubeCamera(1, CAPTURE_FAR, capture); // only its six face cameras are used
  cameras.coordinateSystem = WebGLCoordinateSystem;
  cameras.updateCoordinateSystem();
  const faceCamera = (face: number) => cameras.children[face] as PerspectiveCamera;
  let pmrem: PMREMGenerator | null = null;
  // filtered into again after a context loss, so the scene's environment keeps the same texture
  let environment: WebGLRenderTarget | null = null;

  const into = <T>(renderer: WebGLRenderer, target: WebGLRenderTarget, draw: () => T, face = 0) => {
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(target, face);
    const result = draw();
    renderer.setRenderTarget(previous);
    return result;
  };

  // One program, one face or one filter step per job: a program's first draw reads its uniforms back from the GPU,
  // the costly part, so no job holds two first draws.
  const captureJobs = (renderer: WebGLRenderer): { prepare: IBuildJob[]; capture: IBuildJob[] } => {
    // without float colour buffers neither the capture nor the filter can render; the hemisphere fill lights alone
    if (!renderer.extensions.has('EXT_color_buffer_float')) return { prepare: [], capture: [] };
    pmrem?.dispose();
    const filter = new PMREMGenerator(renderer);
    pmrem = filter;
    const internals = filter as unknown as IFilterInternals;
    const compiling: Promise<unknown>[] = [];
    const compile = (from: Object3D) => {
      compiling.push(into(renderer, capture, () => renderer.compileAsync(from, faceCamera(0))));
    };
    const draw = (from: Scene, face: number, clear: boolean) =>
      into(
        renderer,
        capture,
        () => {
          const autoClear = renderer.autoClear;
          renderer.autoClear = clear;
          renderer.render(from, faceCamera(face));
          renderer.autoClear = autoClear;
        },
        face,
      );
    let target: WebGLRenderTarget | null = null;
    // three's own filtering loop, cut into a range of its blur steps
    const blur = (from: number, to: number) => {
      const out = target;
      if (!out) return;
      const steps = internals._lodPlanes.length;
      const sigmas = internals._sigmas;
      const autoClear = renderer.autoClear;
      renderer.autoClear = false;
      into(renderer, out, () => {
        for (let i = Math.max(1, from); i < Math.min(steps, to); i++) {
          const sigma = Math.sqrt(sigmas[i] * sigmas[i] - sigmas[i - 1] * sigmas[i - 1]);
          internals._blur(out, i - 1, i, sigma, POLE_AXES[(steps - i - 1) % POLE_AXES.length]);
        }
      });
      renderer.autoClear = autoClear;
    };
    const preparing: IBuildJob[] = [
      // binding the cube target the first time allocates its six faces
      { label: 'sky', weight: 1, run: () => into(renderer, capture, () => undefined) },
      { label: 'sky', weight: 1, run: () => compile(cityScene) },
      { label: 'sky', weight: 1, run: () => compile(skyScene) },
      {
        label: 'sky',
        weight: 1,
        // three compiles the filter's shaders at the first filtering; sizing the filter first lets them compile now
        run: () => {
          internals._setSize(load.envSize);
          // allocating also makes the blur's own target and material; after a context loss the old output is kept
          const fresh = internals._allocateTargets();
          if (environment) fresh.dispose();
          target = environment ?? fresh;
          into(renderer, capture, () => filter.compileCubemapShader());
        },
      },
      { label: 'sky', weight: 1, run: () => compile(new Mesh(undefined, internals._blurMaterial)) },
      { label: 'sky', weight: 1, run: () => Promise.all(compiling).then(() => {}) },
    ];
    const capturing: IBuildJob[] = [
      // the page's first render compiles three's render path; an empty pass first takes part of that off the first draw
      { label: 'reflections', weight: 1, run: () => draw(nothing, 0, true) },
      { label: 'reflections', weight: 1, run: () => draw(cityScene, 0, false) },
      { label: 'reflections', weight: 1, run: () => draw(skyScene, 0, false) },
      ...[1, 2, 3, 4, 5].map((face) => ({
        label: 'reflections',
        weight: 1,
        run: () => {
          draw(cityScene, face, true);
          draw(skyScene, face, false);
        },
      })),
      {
        label: 'reflections',
        weight: 1,
        run: () => {
          const out = target;
          if (out) into(renderer, out, () => internals._textureToCubeUV(capture.texture, out));
        },
      },
      { label: 'reflections', weight: 1, run: () => blur(1, BLUR_SPLIT) },
      {
        label: 'reflections',
        weight: 1,
        run: () => {
          if (!target) return;
          const filtered = target;
          blur(BLUR_SPLIT, Infinity);
          // what three's own filtering leaves behind
          filtered.scissorTest = false;
          filtered.viewport.set(0, 0, filtered.width, filtered.height);
          environment = filtered;
          scene.environment = filtered.texture;
          scene.environmentIntensity = ENVIRONMENT;
          filter.dispose();
          // the filtered target keeps what the capture saw; a rebuild after a context loss allocates the capture again
          capture.dispose();
        },
      },
    ];
    return { prepare: preparing, capture: capturing };
  };

  return {
    dome,
    clear(on) {
      dome.visible = on;
    },
    horizon: HORIZON,
    jobs: () => captureJobs(deps.renderer),
    follow(camera) {
      dome.position.copy(camera.position);
      if (!band) dome.scale.setScalar((camera.far * IN_VIEW) / DOME_RADIUS);
    },
    async rebuildGpu(renderer) {
      const { prepare, capture } = captureJobs(renderer);
      for (const job of [...prepare, ...capture]) await job.run();
    },
    dispose() {
      pmrem?.dispose();
      capture.dispose();
      environment?.dispose();
      domeGeometry.dispose();
      domeMaterial.dispose();
      captureSky.material.dispose();
      captureGeometry.dispose();
      captureMaterial.dispose();
      scene.remove(dome);
      scene.environment = null;
    },
  };
};
