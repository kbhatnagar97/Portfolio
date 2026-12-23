// The handles of gdd 13.2 and car-realism 4.4: the steering wheel, which is the journey hero wheel (src/journey/wheel)
// with its 3D buttons, rotaries and shift lights, carrying the car's live display on its screen; the shift paddles; the
// driver's gloves and sleeves; the helmet. Steering wheel space: origin at the hub, x right, y up, z toward the driver.
import {
  AdditiveBlending,
  Color,
  CustomBlending,
  Group,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  SrcAlphaFactor,
  Vector3,
  ZeroFactor,
  MeshPhysicalMaterial,
} from 'three';
import type { BufferGeometry, Material } from 'three';
import { SCREEN_Z } from '../../journey/wheel/model/dash';
import { DISPLAY, MM } from '../../journey/wheel/model/layout';
import { buildWheel } from '../../journey/wheel/model/wheel';
import type { IBuildJob } from '../contracts';
import { detailed, lerp, plate, se, setConst, steps, surface, toIndexed } from './geometry';
import { createHands } from './hands';
import { CAR_MASK } from './materials';
import type { ICarMaterials } from './materials';
import { keep } from './parts';
import { HELMET_CENTRE, STEERING_WHEEL_CENTRE, STEERING_WHEEL_TILT } from './spec';

const TAU = Math.PI * 2;
const TRIM_ATTRIBUTES = ['position', 'normal', 'color', 'aSurface'] as const;
const HERO_SCALE = 0.1; // the hero model counts 0.01 units a millimetre; the car counts metres
const SCREEN_LIFT_MM = 0.15; // the live display sits just over the hero screen it covers

/** Gives a trim piece its colour (sRGB hex), roughness and metalness. */
const finish = (geometry: BufferGeometry, hex: number, rough: number, metal = 0) => {
  const c = new Color(hex);
  setConst(geometry, 'color', [c.r, c.g, c.b]);
  setConst(geometry, 'aSurface', [rough, metal]);
  return keep(toIndexed(geometry), TRIM_ATTRIBUTES);
};

const CARBON_GLOSS = 0x1c1d21;
const PADDLE_TRAVEL = 7 * (Math.PI / 180);
const PADDLE_HINGE = [0.058, 0.0, -0.03] as const;

const paddle = () => {
  const [hx, hy, hz] = PADDLE_HINGE;
  const outline: [number, number][] = [
    [0.058, 0.0],
    [0.128, 0.012],
    [0.134, 0.05],
    [0.064, 0.036],
  ];
  return finish(plate(outline, 0.004, 'xy', hz, 0.006).translate(-hx, -hy, -hz), CARBON_GLOSS, 0.35);
};

// Helmet (car-realism 4.4): a superellipsoid shell whose texture runs around from the left, and a mirrored visor.
const HELMET = { ax: 0.118, ay: 0.135, az: 0.145, n: 2.3, chin: -0.62 };

const helmetRing = (offset: number, lon0: number, lon1: number) => (t: number) => {
  const lat = lerp(HELMET.chin, Math.PI / 2, t);
  const y = HELMET.ay * se(Math.sin(lat), HELMET.n);
  const c = se(Math.cos(lat), HELMET.n);
  return (v: number, out: Vector3) => {
    const lon = TAU * lerp(lon0, lon1, v);
    out.set(-(HELMET.ax + offset) * c * se(Math.cos(lon), HELMET.n), y, -(HELMET.az + offset) * c * se(Math.sin(lon), HELMET.n));
  };
};

/** Leaves the car's mask behind a material that brings its own shader, so the motion blur never smears it. */
const masked = (material: Material) => {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>\n${CAR_MASK}`);
  };
  material.customProgramCacheKey = () => 'cockpit-wheel';
};

/** Glass, glows and printed labels lie over masked parts: they blend as before and leave the mask under them alone. */
const overMask = (material: Material) => {
  const adds = material.blending === AdditiveBlending;
  material.blending = CustomBlending;
  material.blendSrc = SrcAlphaFactor;
  material.blendDst = adds ? OneFactor : OneMinusSrcAlphaFactor;
  material.blendSrcAlpha = ZeroFactor;
  material.blendDstAlpha = OneFactor;
  // the screen's glass: a driver reads it, so here it wears an anti glare film and no lamp ever covers the numbers
  if (adds && material instanceof MeshPhysicalMaterial) Object.assign(material, { roughness: 0.6, clearcoat: 0, envMapIntensity: 0.25 });
};

/** The hero wheel brings its own materials. */
const maskCar = (root: Group) =>
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const material = o.material as Material;
    (material.transparent ? overMask : masked)(material);
  });

export interface ICockpit {
  readonly wheel: Group; // in body space; tcam and cockpit views only
  readonly arms: Group; // in body space, seen with the wheel
  readonly helmet: Group; // in body space; hidden in the cockpit view, where the eye is inside it
  /** Wheel angle (positive turns left), shift paddle pulls 0..1, helmet lean and look angles. */
  pose(wheelAngle: number, upshift: number, downshift: number, lean: number, look: number): void;
  /** The shift lights at a share of their sweep, 0 to 1, eased over dt seconds. */
  lights(level: number, dt: number): void;
  dispose(): void;
}

const createCockpit = (materials: ICarMaterials, detail: number, anisotropy: number): ICockpit => {
  const wheel = new Group();
  wheel.position.fromArray(STEERING_WHEEL_CENTRE);
  wheel.rotation.x = STEERING_WHEEL_TILT;
  const hero = buildWheel(anisotropy);
  hero.root.scale.setScalar(HERO_SCALE);
  maskCar(hero.root);
  const displayGeometry = new PlaneGeometry(DISPLAY.w * MM, DISPLAY.h * MM).translate(DISPLAY.x * MM, DISPLAY.y * MM, (SCREEN_Z + SCREEN_LIFT_MM) * MM);
  masked(materials.display);
  const screen = new Mesh(displayGeometry, materials.display);
  hero.root.add(screen);
  const paddleGeometry = paddle();
  const right = new Mesh(paddleGeometry, materials.trim);
  const left = new Mesh(paddleGeometry, materials.trim);
  right.position.fromArray(PADDLE_HINGE);
  left.position.set(-PADDLE_HINGE[0], PADDLE_HINGE[1], PADDLE_HINGE[2]);
  left.scale.x = -1;
  const hands = createHands(materials.trim, detail);
  wheel.add(hero.root, right, left, hands.gloves);

  const helmet = new Group();
  helmet.name = 'helmet';
  wheel.name = 'steering wheel';
  const pivot = new Vector3(HELMET_CENTRE[0], HELMET_CENTRE[1] - 0.1, HELMET_CENTRE[2] + 0.02); // the neck
  helmet.position.copy(pivot);
  const rows = steps(detailed(32, detail, 12));
  const shellGeometry = surface(helmetRing(0, 0, 1), rows, detailed(56, detail, 20));
  const visorGeometry = surface(helmetRing(0.003, 0.15, 0.35), steps(detailed(8, detail, 4), 0.4, 0.57), detailed(18, detail, 8), {
    closedV: false,
  });
  for (const geometry of [shellGeometry, visorGeometry]) {
    geometry.translate(HELMET_CENTRE[0] - pivot.x, HELMET_CENTRE[1] - pivot.y, HELMET_CENTRE[2] - pivot.z);
  }
  visorGeometry.deleteAttribute('uv');
  helmet.add(new Mesh(shellGeometry, materials.helmet), new Mesh(visorGeometry, materials.visor));

  return {
    wheel,
    arms: hands.arms,
    helmet,
    pose(wheelAngle, upshift, downshift, lean, look) {
      wheel.rotation.z = wheelAngle;
      wheel.updateMatrix();
      hands.follow(wheel.matrix, wheelAngle);
      right.rotation.y = -PADDLE_TRAVEL * upshift;
      left.rotation.y = PADDLE_TRAVEL * downshift;
      helmet.rotation.set(0, look, lean);
    },
    lights(level, dt) {
      hero.sweep(level);
      hero.update(dt);
    },
    dispose() {
      for (const geometry of [paddleGeometry, shellGeometry, visorGeometry, displayGeometry]) geometry.dispose();
      hands.dispose();
      hero.root.remove(screen); // the car owns the display's material
      hero.dispose();
    },
  };
};

/** The load job that builds the steering wheel and the driver and hands the finished cockpit to `ready`. */
export const cockpitJobs = (detail: number, anisotropy: number, materials: () => ICarMaterials, ready: (cockpit: ICockpit) => void): IBuildJob[] => [
  {
    label: 'steering wheel',
    weight: 1,
    run: () => ready(createCockpit(materials(), detail, anisotropy)),
  },
];
