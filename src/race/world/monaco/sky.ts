import {
  BoxGeometry,
  BufferAttribute,
  CircleGeometry,
  Color,
  CubeCamera,
  Group,
  HalfFloatType,
  Mesh,
  MeshBasicMaterial,
  PMREMGenerator,
  Scene,
  SphereGeometry,
  Vector3,
  WebGLCoordinateSystem,
  WebGLCubeRenderTarget,
  type BufferGeometry,
  type Object3D,
  type PerspectiveCamera,
  type ShaderMaterial,
  type WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { IBuildJob, IGpuResident, ILoadQuality } from '../../contracts';
import { createRandom } from '../random';
import { GROUND_FILL, SKY_FILL, SUN_COLOR, SUN_DIRECTION, SUN_INTENSITY } from './sun';

// Preetham sky tuned for late afternoon: blue overhead, a pale warm haze and a glow round the sun.
const TURBIDITY = 4;
const RAYLEIGH = 1.5;
const MIE_COEFFICIENT = 0.005;
const MIE_G = 0.88;
const SKY_SCALE = 3000; // the cube camera's far plane must reach the corners of this box
const CAPTURE_FAR = 10000;
const CAPTURE_FILL = 0.6; // sky light on the capture scene's facades, which have no image based light of their own
// Tunnel reflections: 12 lamps on a ring round the car's lateral axis, warm and cool in turn, so turning the map
// by two lamp steps gives the same picture and the slide can wrap without a jump.
const LAMPS = 12;
const LAMP_STEP = (Math.PI * 2) / LAMPS;
const LAMP_SPACING = 6; // GDD 14.4: one reflection per light pool on the road
const ENV_FLOOR = 0.08; // reflections at the swap, half way through each portal
// Sky light on surfaces in the open. The capture's hazy sky is as bright as the sun on a horizontal, which lit every
// face alike; held at half, the sun's side of a building and the shade under a ledge read apart.
const OPEN_ENV = 0.5;

export interface ISky extends IGpuResident {
  light: number; // share of the open sky's reflections: rain cloud takes some of it
  readonly horizon: Color; // linear radiance just above the horizon, averaged round the compass: the fog colour
  jobs(): IBuildJob[];
  /** Crossfades city and tunnel reflections through a dark midpoint and slides the tunnel lamps past the car. */
  setTunnel(tunnel01: number, heading: number, s: number): void;
}

export interface ISkyDeps {
  readonly renderer: WebGLRenderer;
  readonly load: ILoadQuality;
  readonly scene: Scene;
}

// Sky.js constants, so the fog colour matches the background exactly.
const TOTAL_RAYLEIGH = [5.804542996261093e-6, 1.3562911419845635e-5, 3.0265902468824876e-5];
const MIE_CONST = [1.8399918514433978e14, 2.7798023919660528e14, 4.0790479543861094e14];
const CUTOFF_ANGLE = 1.6110731556870734;

/** CPU copy of the Sky.js shader for one view direction. */
const skyRadiance = (direction: Vector3, out: Color) => {
  const sun = SUN_DIRECTION;
  const sunE = 1000 * Math.max(0, 1 - Math.exp(-((CUTOFF_ANGLE - Math.acos(Math.min(1, Math.max(-1, sun.y)))) / 1.5)));
  const mie = 0.434 * (0.2 * TURBIDITY * 10e-18);
  const zenith = Math.acos(Math.max(0, direction.y));
  const inverse = 1 / (Math.cos(zenith) + 0.15 * Math.pow(93.885 - (zenith * 180) / Math.PI, -1.253));
  const cosTheta = direction.dot(sun);
  const rPhase = 0.05968310365946075 * (1 + Math.pow(cosTheta * 0.5 + 0.5, 2));
  const g2 = MIE_G * MIE_G;
  const mPhase = (0.07957747154594767 * (1 - g2)) / Math.pow(1 - 2 * MIE_G * cosTheta + g2, 1.5);
  const horizonBlend = Math.min(1, Math.max(0, Math.pow(1 - sun.y, 5)));
  const channel = (i: number) => {
    const betaR = TOTAL_RAYLEIGH[i] * RAYLEIGH;
    const betaM = mie * MIE_CONST[i] * MIE_COEFFICIENT;
    const fex = Math.exp(-(betaR * 8400 * inverse + betaM * 1250 * inverse));
    const ratio = (betaR * rPhase + betaM * mPhase) / (betaR + betaM);
    let lin = Math.pow(sunE * ratio * (1 - fex), 1.5);
    lin *= 1 + (Math.pow(sunE * ratio * fex, 0.5) - 1) * horizonBlend;
    const tex = (lin + 0.1 * fex) * 0.04 + [0, 0.0003, 0.00075][i];
    return Math.pow(tex, 1 / 2.4);
  };
  return out.setRGB(channel(0), channel(1), channel(2));
};

const createSkyMesh = () => {
  const sky = new Sky();
  sky.scale.setScalar(SKY_SCALE);
  const u = sky.material.uniforms;
  u.turbidity.value = TURBIDITY;
  u.rayleigh.value = RAYLEIGH;
  u.mieCoefficient.value = MIE_COEFFICIENT;
  u.mieDirectionalG.value = MIE_G;
  u.sunPosition.value.copy(SUN_DIRECTION);
  return sky;
};

const sunLight = new Color();
/** What three's Lambert material shows on a matte face lit by the sun and the capture's sky fill. */
const litBy = (albedo: Color) => (normal: Vector3, out: Color) =>
  out
    .lerpColors(GROUND_FILL, SKY_FILL, 0.5 + 0.5 * normal.y)
    .multiplyScalar(CAPTURE_FILL)
    .add(sunLight.copy(SUN_COLOR).multiplyScalar(SUN_INTENSITY * Math.max(0, normal.dot(SUN_DIRECTION))))
    .multiply(albedo)
    .multiplyScalar(1 / Math.PI);
const flat = (colour: Color) => () => colour;

/** Bakes a colour into every vertex from its normal, so the capture scenes draw unlit with one program. */
const painted = (geometry: BufferGeometry, colourAt: (normal: Vector3, out: Color) => Color) => {
  const normals = geometry.getAttribute('normal');
  const colours = new Float32Array(normals.count * 3);
  const normal = new Vector3();
  const colour = new Color();
  for (let i = 0; i < normals.count; i++) colourAt(normal.fromBufferAttribute(normals, i), colour).toArray(colours, i * 3);
  return geometry.setAttribute('color', new BufferAttribute(colours, 3));
};

/** A block standing on y -1 at a compass bearing from the origin, its broad face turned to the origin. */
const standing = (bearingDeg: number, radius: number, width: number, height: number, depth: number) => {
  const bearing = (bearingDeg * Math.PI) / 180;
  return new BoxGeometry(1, 1, 1)
    .translate(0, 0.5, 0)
    .scale(width, height, depth)
    .rotateY(-bearing)
    .translate(Math.sin(bearing) * radius, -1, -Math.cos(bearing) * radius);
};

const merged = (parts: BufferGeometry[]) => {
  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return geometry;
};

// Spike recipe: sky, a dark ground, and lit facades on the land side so paint reflects a city, not a void.
const createCityReflection = () => {
  const random = createRandom(97);
  const parts: BufferGeometry[] = [];
  // the coast runs along bearing 58 to 238: sea on the south east half, land on the north west half
  for (const [start, colour] of [[Math.PI, new Color(0.012, 0.03, 0.045)], [0, new Color(0.035, 0.032, 0.028)]] as const) {
    const half = new CircleGeometry(5000, 48, start, Math.PI).rotateZ(Math.PI * 0.18).rotateX(-Math.PI / 2).translate(0, -1, 0);
    parts.push(painted(half, flat(colour)));
  }
  const tints = ['#e9dcc0', '#d9b36c', '#e3a58e', '#f1efe9', '#d8c7a4', '#c46b4b'].map((tint) => new Color(tint));
  for (let i = 0; i < 28; i++) {
    // compass bearing 200 through west and north to 60: Monaco's land side
    const radius = 260 + random() * 120;
    const block = standing(200 + (i / 27) * 220, radius, 40 + random() * 50, 18 + random() * 45, 20 + random() * 20);
    parts.push(painted(block, litBy(tints[i % tints.length])));
  }
  const hills = new Color(0.03, 0.036, 0.026);
  for (let i = 0; i < 14; i++) parts.push(painted(standing(205 + (i / 13) * 215, 2200, 900, 180 + random() * 360, 300), flat(hills)));
  return merged(parts);
};

// GDD 15.1: a dim shell with floodlights high on the right, warm and cool in turn, and a fainter row on the left.
const createTunnelReflection = () => {
  const warm = new Color(6, 4.3, 2.6);
  const cool = new Color(3.6, 4, 4.8);
  const faint = new Color(1, 0.95, 0.85);
  // mirrored so its inside faces the camera, as the city scene's faces do, and both share one program
  const parts = [painted(new SphereGeometry(30, 24, 12).scale(-1, 1, 1), flat(new Color(0.16, 0.14, 0.115)))];
  for (let i = 0; i < LAMPS; i++) {
    const angle = i * LAMP_STEP;
    for (const [x, colour] of [[3.5, i % 2 ? warm : cool], [-4.5, faint]] as const) {
      const lamp = new BoxGeometry(0.4, 0.3, 1.1).rotateX(-angle).translate(x, Math.sin(angle) * 4.5, -Math.cos(angle) * 4.5);
      parts.push(painted(lamp, flat(colour)));
    }
  }
  return merged(parts);
};

/** PMREMGenerator steps that three 0.179 keeps private. */
interface IFilterInternals {
  _setSize(cubeSize: number): void;
  _allocateTargets(): WebGLRenderTarget;
  readonly _blurMaterial: ShaderMaterial;
  readonly _cubemapMaterial: ShaderMaterial;
}

export const createSky = (deps: ISkyDeps): ISky => {
  const { load, scene } = deps;
  const sky = createSkyMesh();
  const skyOnly = new Scene().add(sky);
  const captureMaterial = new MeshBasicMaterial({ vertexColors: true });
  const cityGeometry = createCityReflection();
  const tunnelGeometry = createTunnelReflection();
  const citySky = new Mesh(sky.geometry, sky.material);
  citySky.scale.copy(sky.scale);
  const cityBlocks = new Mesh(cityGeometry, captureMaterial);
  const tunnelLamps = new Mesh(tunnelGeometry, captureMaterial);
  // a cube capture looks every way, so culling would only cost bounding spheres
  for (const mesh of [sky, citySky, cityBlocks, tunnelLamps]) mesh.frustumCulled = false;
  const cityScene = new Scene().add(cityBlocks, citySky);
  const tunnelScene = new Scene().add(tunnelLamps);
  const background = new WebGLCubeRenderTarget(load.backgroundSize, { type: HalfFloatType, generateMipmaps: false });
  scene.background = background.texture;
  // each reflection scene is drawn into this cube, then filtered into its map; freed once both maps exist
  const capture = new WebGLCubeRenderTarget(load.envSize, { type: HalfFloatType, generateMipmaps: false });
  const cameras = new CubeCamera(1, CAPTURE_FAR, background); // only its six face cameras are used
  cameras.coordinateSystem = WebGLCoordinateSystem;
  cameras.updateCoordinateSystem();
  const faceCamera = (face: number) => cameras.children[face] as PerspectiveCamera;
  let pmrem: PMREMGenerator | null = null;
  // filtered into again after a context loss, so the scene's environment keeps the same textures
  let city: WebGLRenderTarget | null = null;
  let tunnel: WebGLRenderTarget | null = null;

  const horizon = new Color();
  const probe = new Vector3();
  const sample = new Color();
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    probe.set(Math.cos(a), 0.035, Math.sin(a)).normalize();
    horizon.add(skyRadiance(probe, sample));
  }
  horizon.multiplyScalar(1 / 72);

  /** Calls draw while a capture target is bound: programs drawn there differ from the screen's, without tone mapping
   * and with linear output. */
  const into = <T>(renderer: WebGLRenderer, target: WebGLCubeRenderTarget, draw: () => T, face = 0) => {
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(target, face);
    const result = draw();
    renderer.setRenderTarget(previous);
    return result;
  };

  // GDD 15.1: both maps from the same size of capture through the same filter, so swapping them at a portal reuses
  // the compiled programs. GDD 18: a program, a cube face or a filtering per job, each about 4 ms at most on a mid phone.
  const captureJobs = (renderer: WebGLRenderer): IBuildJob[] => {
    pmrem?.dispose();
    const filter = new PMREMGenerator(renderer);
    pmrem = filter;
    // every program compiles in parallel, and the first draw waits for them all, so no draw stalls on the driver
    const compiling: Promise<unknown>[] = [];
    const compile = (from: Object3D) => {
      compiling.push(into(renderer, capture, () => renderer.compileAsync(from, faceCamera(0))));
    };
    // Three creates the filter's blur shader once the filter has sized its targets, and compiles it at the first
    // filtering, a quarter second stall on ANGLE; taking that first step early lets it compile with the rest.
    const filterPrograms = () => {
      const internals = filter as unknown as IFilterInternals;
      internals._setSize(load.envSize);
      internals._allocateTargets().dispose();
      into(renderer, capture, () => filter.compileCubemapShader());
      return new Group().add(new Mesh(undefined, internals._cubemapMaterial), new Mesh(undefined, internals._blurMaterial));
    };
    const faces = (label: string, target: WebGLCubeRenderTarget, from: Scene): IBuildJob[] =>
      Array.from({ length: 6 }, (_, face) => ({
        label,
        weight: 1,
        run: () => into(renderer, target, () => renderer.render(from, faceCamera(face)), face),
      }));
    return [
      { label: 'sky', weight: 1, run: () => compile(skyOnly) },
      { label: 'reflections', weight: 1, run: () => compile(cityScene) },
      { label: 'reflections', weight: 1, run: () => compile(filterPrograms()) },
      {
        label: 'sky',
        weight: 1,
        run: async () => {
          await Promise.all(compiling);
        },
      },
      ...faces('sky', background, skyOnly),
      ...faces('reflections', capture, cityScene),
      {
        label: 'reflections',
        weight: 1,
        run: () => {
          city = filter.fromCubemap(capture.texture, city);
          scene.environment ??= city.texture;
        },
      },
      ...faces('tunnel reflections', capture, tunnelScene),
      {
        label: 'tunnel reflections',
        weight: 1,
        run: () => {
          tunnel = filter.fromCubemap(capture.texture, tunnel);
          filter.dispose();
          capture.dispose();
        },
      },
    ];
  };

  let light = 1;
  return {
    get light() {
      return light;
    },
    set light(share) {
      light = share;
    },
    horizon,
    jobs: () => captureJobs(deps.renderer),
    setTunnel(tunnel01, heading, s) {
      const inside = tunnel01 >= 0.5;
      const target = inside ? tunnel : city;
      if (target) scene.environment = target.texture;
      scene.environmentIntensity = inside ? ENV_FLOOR + (1 - ENV_FLOOR) * (2 * tunnel01 - 1) : light * OPEN_ENV - (light * OPEN_ENV - ENV_FLOOR) * 2 * tunnel01;
      // tilt the lamp ring back as the car moves, then turn the tube onto the road's heading
      if (inside) scene.environmentRotation.set((((s % (2 * LAMP_SPACING)) / (2 * LAMP_SPACING)) * 2 * LAMP_STEP), heading, 0, 'XYZ');
      else scene.environmentRotation.set(0, 0, 0);
    },
    async rebuildGpu(renderer) {
      for (const job of captureJobs(renderer)) await job.run();
    },
    dispose() {
      pmrem?.dispose();
      capture.dispose();
      background.dispose();
      city?.dispose();
      tunnel?.dispose();
      sky.geometry.dispose();
      sky.material.dispose();
      cityGeometry.dispose();
      tunnelGeometry.dispose();
      captureMaterial.dispose();
      scene.environment = null;
      scene.background = null;
    },
  };
};
