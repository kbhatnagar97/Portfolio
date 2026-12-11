// The tokens of the drive model as pickups on the road: a skill is a spinning crystal in its group's colour floating in
// its lane, a bonus coin a spinning gold disc, each with a soft glow round it. On a catch the pickup vanishes, and a ring
// of light and a burst of shards run out round the car and travel with it. The instanced meshes share one
// caught-time attribute and animate in their shaders on game time, so a frame costs one uniform write. Nothing faces
// the camera close up, so the chase camera can drive straight through a pickup.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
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
const COIN_RADIUS = 0.4;
const COIN_GLOW = 0.25; // of a crystal's glow: a coin's wide face under a full glow blooms to a white blob
const WAITING = -1; // caught time of a token still on the road
const LONG_GONE = -1e4; // caught before the view mounted
const SHARDS = 10; // per pickup
// seconds a catch plays round the car. Its ring and shards ride with the car: left where the pickup was, they would be
// behind the camera within two frames at racing speed and show only as slivers flashing past the lens
const BURST_S = 0.55;
const SHARD_S = 0.45; // the shards are thrown, fall and fade a little sooner than the ring
const BURST_REACH_M = 2.6; // how far the ring and the shards run out from the car, well short of the chase camera
const RING_START_M = 0.6; // the ring's radius as the catch lands
const SHARD_DROP_M = 2.2; // how far a shard has fallen by the time it fades

export interface IPickups extends IDisposable {
  readonly root: Group;
  /** Token i was caught: it bursts, and a ring of light runs out round the car. */
  burst(i: number): void;
  /** Every token back on the road. */
  reset(): void;
  /** car is the visitor's car on the road, which the catches still playing ride with. */
  update(timeS: number, car: Readonly<Vector3>): void;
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

// lies flat on the road and runs out to BURST_REACH_M round the car in BURST_S after a catch; collapsed to nothing the
// rest of the time
const RING_VERTEX = /* glsl */ `${AGE}
varying vec2 vAcross;
varying vec3 vColour;
varying float vLife;
void main() {
  float age = ageOf();
  float k = clamp(age / ${BURST_S.toFixed(2)}, 0.0, 1.0);
  vLife = age < 0.0 ? 0.0 : 1.0 - k;
  float radius = vLife > 0.0 ? ${RING_START_M.toFixed(2)} + ${(BURST_REACH_M - RING_START_M).toFixed(2)} * (1.0 - (1.0 - k) * (1.0 - k)) : 0.0;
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

// slivers thrown out and up from over the car for SHARD_S, to BURST_REACH_M at most, falling as they fade; a point the
// rest of the time
const SHARD_VERTEX = /* glsl */ `${AGE}
attribute vec3 aThrow;
varying vec3 vColour;
void main() {
  float age = ageOf();
  float k = clamp(age / ${SHARD_S.toFixed(2)}, 0.0, 1.0);
  float life = age < 0.0 ? 0.0 : 1.0 - k;
  vec3 flown = position * life + aThrow * (${BURST_REACH_M.toFixed(2)} * k * (2.0 - k)) - vec3(0.0, ${SHARD_DROP_M.toFixed(2)} * k * k, 0.0);
  vColour = instanceColor * life;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(flown, 1.0);
}`;

const SHARD_FRAGMENT = /* glsl */ `
varying vec3 vColour;
void main() {
  gl_FragColor = vec4(vColour * 2.4, 1.0);
  ${OUTPUT}
}`;

// a struck coin: a raised rim, a groove and a face, catching the light as it spins toward the camera; it turns on its
// own beat, bobs, and shrinks to nothing in 0.12 s on a catch
const COIN_VERTEX = /* glsl */ `${AGE}
varying vec2 vFace;
varying vec3 vColour;
varying float vSheen;
void main() {
  float phase = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.21;
  float spin = uTime * 2.4 + phase;
  mat2 turn = mat2(cos(spin), -sin(spin), sin(spin), cos(spin));
  float age = ageOf();
  vec3 p = position * (age < 0.0 ? 1.0 : max(0.0, 1.0 - age / 0.12));
  p.xz = turn * p.xz;
  p.y += 0.12 * sin(uTime * 2.2 + phase);
  vec3 facing = vec3(turn * vec2(0.0, 1.0), 0.0).xzy;
  vFace = position.xy / ${COIN_RADIUS.toFixed(2)};
  vColour = instanceColor;
  vSheen = pow(abs(normalize(normalMatrix * facing).z), 4.0);
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
}`;

const COIN_FRAGMENT = /* glsl */ `
varying vec2 vFace;
varying vec3 vColour;
varying float vSheen;
void main() {
  float r = length(vFace);
  float rim = smoothstep(0.8, 0.86, r);
  float groove = smoothstep(0.6, 0.66, r) * (1.0 - rim);
  gl_FragColor = vec4(vColour * (0.55 + 1.7 * vSheen) * (1.0 + 0.8 * rim - 0.55 * groove), 1.0);
  ${OUTPUT}
}`;

/** One pickup's shards: thin triangles, each with its own throw, fixed so every build bursts alike. */
const shardGeometry = () => {
  const position = new Float32Array(SHARDS * 9);
  const thrown = new Float32Array(SHARDS * 9);
  for (let i = 0; i < SHARDS; i++) {
    const turn = (i / SHARDS) * Math.PI * 2 + (i % 2) * 0.4;
    const rise = 0.25 + 0.5 * ((i * 7) % SHARDS) / SHARDS;
    const reach = Math.sqrt(1 - rise * rise);
    const out = [Math.cos(turn) * reach, rise, Math.sin(turn) * reach];
    // a sliver standing along its throw
    const corners = [
      [0, 0.16, 0],
      [-0.05, -0.1, 0.03],
      [0.05, -0.1, -0.03],
    ];
    corners.forEach((corner, v) => {
      position.set(corner, (i * 3 + v) * 3);
      thrown.set(out, (i * 3 + v) * 3);
    });
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('aThrow', new BufferAttribute(thrown, 3));
  return geometry;
};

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
  colourOf: (token: Readonly<IDriveToken>) => string,
): IPickups => {
  const count = tokens.length;
  const time = { value: 0 };
  const caught = new InstancedBufferAttribute(new Float32Array(count), 1);
  const crystalGeometry = new OctahedronGeometry(0.42).scale(1, 1.35, 1);
  const coinGeometry = new CylinderGeometry(COIN_RADIUS, COIN_RADIUS, 0.07, 24).rotateX(Math.PI / 2);
  const glowGeometry = new PlaneGeometry(2.4, 2.4);
  const ringGeometry = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const shardsGeometry = shardGeometry();
  const geometries = [crystalGeometry, coinGeometry, glowGeometry, ringGeometry, shardsGeometry];
  for (const geometry of geometries) geometry.setAttribute('aCaught', caught);

  const crystalMaterial = new MeshBasicMaterial();
  crystalMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${AGE}`)
      .replace('#include <begin_vertex>', CRYSTAL_MOTION);
  };
  crystalMaterial.customProgramCacheKey = () => 'journey-drive-crystal';
  const glowMaterial = additive(GLOW_VERTEX, GLOW_FRAGMENT, time);
  const ringMaterial = additive(RING_VERTEX, RING_FRAGMENT, time);
  const coinMaterial = new ShaderMaterial({ uniforms: { uTime: time }, vertexShader: COIN_VERTEX, fragmentShader: COIN_FRAGMENT });
  const shardMaterial = additive(SHARD_VERTEX, SHARD_FRAGMENT, time);
  shardMaterial.side = DoubleSide;

  // every mesh holds an instance per token, so they index alike; a crystal or a coin of the other kind has no size
  const crystals = new InstancedMesh(crystalGeometry, crystalMaterial, count);
  const coins = new InstancedMesh(coinGeometry, coinMaterial, count);
  const glows = new InstancedMesh(glowGeometry, glowMaterial, count);
  const rings = new InstancedMesh(ringGeometry, ringMaterial, count);
  const shards = new InstancedMesh(shardsGeometry, shardMaterial, count);
  const meshes = [crystals, coins, glows, rings, shards];
  const root = new Group();
  root.name = 'skill pickups';
  root.add(...meshes);

  const playing: number[] = []; // the tokens whose catch still plays round the car
  const at = { s: 0, d: 0 };
  const road = new Vector3();
  const matrix = new Matrix4();
  const none = new Matrix4().makeScale(0, 0, 0);
  const colour = new Color();
  tokens.forEach((token, i) => {
    const coin = token.skill === null;
    placeOf(token, at);
    track.toWorld(at.s, at.d, road);
    matrix.makeTranslation(road.x, road.y + LIFT, road.z);
    crystals.setMatrixAt(i, coin ? none : matrix);
    coins.setMatrixAt(i, coin ? matrix : none);
    glows.setMatrixAt(i, matrix);
    colour.set(colourOf(token));
    rings.setColorAt(i, colour);
    shards.setColorAt(i, colour);
    coins.setColorAt(i, colour);
    glows.setColorAt(i, colour.multiplyScalar(coin ? COIN_GLOW : 1));
    crystals.setColorAt(i, colour.set(colourOf(token)).multiplyScalar(CRYSTAL_GAIN));
    caught.array[i] = token.caught ? LONG_GONE : WAITING;
  });
  for (const mesh of meshes) mesh.frustumCulled = false; // spread round the whole lap

  return {
    root,
    burst(i) {
      if (i < 0 || i >= count) return;
      caught.array[i] = time.value;
      caught.needsUpdate = true;
      playing.push(i);
    },
    reset() {
      caught.array.fill(WAITING);
      caught.needsUpdate = true;
      playing.length = 0;
    },
    update(timeS, car) {
      time.value = timeS;
      if (playing.length === 0) return;
      let kept = 0;
      for (const i of playing) {
        rings.setMatrixAt(i, matrix.makeTranslation(car.x, car.y + RING_LIFT, car.z));
        shards.setMatrixAt(i, matrix.makeTranslation(car.x, car.y + LIFT, car.z));
        if (timeS - caught.array[i] < BURST_S) playing[kept++] = i;
      }
      playing.length = kept;
      rings.instanceMatrix.needsUpdate = true;
      shards.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      for (const geometry of geometries) geometry.dispose();
      for (const material of [crystalMaterial, coinMaterial, glowMaterial, ringMaterial, shardMaterial]) material.dispose();
      for (const mesh of meshes) mesh.dispose();
    },
  };
};
