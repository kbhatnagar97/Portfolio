// The skills of the drive model as pickups on the road: a spinning crystal in its group's colour floating in its lane,
// a soft glow round it, and on a catch a ring of light that runs out round the car while the crystal vanishes. Three
// instanced meshes share one caught-time attribute and animate in their shaders on game time, so a frame costs one
// uniform write. Nothing faces the camera close up, so the chase camera can drive straight through a pickup.
import {
  AdditiveBlending,
  Color,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  OctahedronGeometry,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { IDisposable, ITrack } from '../../race/contracts';
import type { IDriveToken } from '../drive-stage';

const LIFT = 1.1; // metres over the road
const RING_LIFT = 0.07; // just over the paint
const CRYSTAL_GAIN = 2.4; // linear radiance over the bloom threshold
const WAITING = -1; // caught time of a token still on the road
const LONG_GONE = -1e4; // caught before the view mounted

export interface IPickups extends IDisposable {
  readonly root: Group;
  /** Token i was caught by the car at `car` (on the road): its crystal vanishes and a ring of light runs out round the car. */
  burst(i: number, car: Readonly<Vector3>): void;
  /** Every token back on the road. */
  reset(): void;
  update(timeS: number): void;
}

/** Where a token sits: its lap point and its metres across the road. */
export type TTokenPlace = (token: Readonly<IDriveToken>, out: { s: number; d: number }) => void;

// seconds since the catch, or -1 while the token waits on the road
const AGE = /* glsl */ `
uniform float uTime;
attribute float aCaught;
float ageOf() { return aCaught < 0.0 && aCaught > -2.0 ? -1.0 : uTime - aCaught; }`;

const OUTPUT = /* glsl */ `
#include <tonemapping_fragment>
#include <colorspace_fragment>`;

// a soft disc that always faces the camera; it fades out close up and far away, and goes 0.15 s after a catch
const GLOW_VERTEX = /* glsl */ `${AGE}
varying vec2 vUv;
varying vec3 vColour;
varying float vStrength;
void main() {
  float age = ageOf();
  float life = age < 0.0 ? 1.0 : max(0.0, 1.0 - age / 0.15);
  vec4 centre = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float distance = -centre.z;
  vStrength = life * smoothstep(260.0, 140.0, distance) * smoothstep(2.5, 7.0, distance);
  centre.xy += position.xy * step(0.001, vStrength);
  vUv = uv * 2.0 - 1.0;
  vColour = instanceColor;
  gl_Position = projectionMatrix * centre;
}`;

const GLOW_FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec3 vColour;
varying float vStrength;
void main() {
  float glow = pow(max(0.0, 1.0 - length(vUv)), 2.2) * 0.9 * vStrength;
  if (glow < 0.004) discard;
  gl_FragColor = vec4(vColour * glow, 1.0);
  ${OUTPUT}
}`;

// lies flat on the road and runs out to 2.6 m round the car in 0.55 s after a catch, well short of the chase camera;
// collapsed to nothing the rest of the time
const RING_VERTEX = /* glsl */ `${AGE}
varying vec2 vAcross;
varying vec3 vColour;
varying float vLife;
void main() {
  float age = ageOf();
  float k = clamp(age / 0.55, 0.0, 1.0);
  vLife = age < 0.0 ? 0.0 : 1.0 - k;
  float radius = vLife > 0.0 ? 0.6 + 2.0 * (1.0 - (1.0 - k) * (1.0 - k)) : 0.0;
  vAcross = position.xz;
  vColour = instanceColor;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position * radius, 1.0);
}`;

const RING_FRAGMENT = /* glsl */ `
varying vec2 vAcross;
varying vec3 vColour;
varying float vLife;
void main() {
  float r = length(vAcross);
  float ring = smoothstep(0.68, 0.9, r) * (1.0 - smoothstep(0.9, 1.0, r));
  float glow = (ring * 1.8 + max(0.0, 1.0 - r) * 0.3) * vLife * vLife;
  if (glow < 0.004) discard;
  gl_FragColor = vec4(vColour * glow, 1.0);
  ${OUTPUT}
}`;

// spins on its own beat and bobs; on a catch it shrinks to nothing in 0.12 s
const CRYSTAL_MOTION = /* glsl */ `
#include <begin_vertex>
float phase = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.21;
float spin = uTime * 1.6 + phase;
transformed.xz = mat2(cos(spin), -sin(spin), sin(spin), cos(spin)) * transformed.xz;
float age = ageOf();
transformed *= age < 0.0 ? 1.0 : max(0.0, 1.0 - age / 0.12);
transformed.y += 0.12 * sin(uTime * 2.2 + phase);`;

const additive = (vertexShader: string, fragmentShader: string, uTime: { value: number }) =>
  new ShaderMaterial({ uniforms: { uTime }, vertexShader, fragmentShader, transparent: true, blending: AdditiveBlending, depthWrite: false });

export const createPickups = (
  track: ITrack,
  tokens: readonly Readonly<IDriveToken>[],
  placeOf: TTokenPlace,
  colours: readonly string[],
): IPickups => {
  const count = tokens.length;
  const time = { value: 0 };
  const caught = new InstancedBufferAttribute(new Float32Array(count), 1);
  const crystalGeometry = new OctahedronGeometry(0.42).scale(1, 1.35, 1);
  const glowGeometry = new PlaneGeometry(2.4, 2.4);
  const ringGeometry = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const geometries = [crystalGeometry, glowGeometry, ringGeometry];
  for (const geometry of geometries) geometry.setAttribute('aCaught', caught);

  const crystalMaterial = new MeshBasicMaterial();
  crystalMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${AGE}`)
      .replace('#include <begin_vertex>', CRYSTAL_MOTION);
  };
  crystalMaterial.customProgramCacheKey = () => 'home-drive-crystal';
  const glowMaterial = additive(GLOW_VERTEX, GLOW_FRAGMENT, time);
  const ringMaterial = additive(RING_VERTEX, RING_FRAGMENT, time);

  const crystals = new InstancedMesh(crystalGeometry, crystalMaterial, count);
  const glows = new InstancedMesh(glowGeometry, glowMaterial, count);
  const rings = new InstancedMesh(ringGeometry, ringMaterial, count);
  const meshes = [crystals, glows, rings];
  const root = new Group();
  root.name = 'skill pickups';
  root.add(...meshes);

  const at = { s: 0, d: 0 };
  const road = new Vector3();
  const matrix = new Matrix4();
  const colour = new Color();
  tokens.forEach((token, i) => {
    placeOf(token, at);
    track.toWorld(at.s, at.d, road);
    matrix.makeTranslation(road.x, road.y + LIFT, road.z);
    crystals.setMatrixAt(i, matrix);
    glows.setMatrixAt(i, matrix);
    colour.set(colours[token.group] ?? '#ffffff');
    glows.setColorAt(i, colour);
    rings.setColorAt(i, colour);
    crystals.setColorAt(i, colour.multiplyScalar(CRYSTAL_GAIN));
    caught.array[i] = token.caught ? LONG_GONE : WAITING;
  });
  for (const mesh of meshes) mesh.frustumCulled = false; // spread round the whole lap

  return {
    root,
    burst(i, car) {
      if (i < 0 || i >= count) return;
      caught.array[i] = time.value;
      caught.needsUpdate = true;
      // the car may still be easing into the lane: the ring runs out from the car, so the catch reads as the car's
      rings.setMatrixAt(i, matrix.makeTranslation(car.x, car.y + RING_LIFT, car.z));
      rings.instanceMatrix.needsUpdate = true;
    },
    reset() {
      caught.array.fill(WAITING);
      caught.needsUpdate = true;
    },
    update(timeS) {
      time.value = timeS;
    },
    dispose() {
      for (const geometry of geometries) geometry.dispose();
      for (const material of [crystalMaterial, glowMaterial, ringMaterial]) material.dispose();
      for (const mesh of meshes) mesh.dispose();
    },
  };
};
