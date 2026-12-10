// The game's own 3D bits (contracts IGame.view): confetti in the flag's and the team's colours showering across the
// frame over the player's car at the flag. One pool of points moves on frame time in preallocated arrays; calm motion or
// a zero particle share draws none.
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Group, Points, ShaderMaterial, Vector3 } from 'three';
import type { ICarState, IDisposable } from '../contracts';

const POOL = 900;
const RATE = 340; // pieces a second while the shower lasts, before the tier's share
const SHOWER_S = 2.4;
const LIFE_S = 3.6;
const FADE_S = 0.6;
const LEAD_S = 0.9; // the shower falls where the car will be this much later
const HEIGHT_M = 5;
const HEIGHT_SPAN_M = 6;
const SPREAD_M = 13; // wider than the road, so the chase camera sees it fall across the whole frame
const GRAVITY = 3.2;
const DRAG = 1.6; // per second, so pieces drift rather than drop
const SIZE_PX = 130; // point size at 1 m: a piece about 0.25 m across
// white, gold, Red Bull red and blue, magenta: bright enough to read against the night
const TINTS = [
  [1, 1, 1],
  [1, 0.78, 0.15],
  [0.95, 0.1, 0.16],
  [0.2, 0.45, 1],
  [1, 0.25, 0.75],
] as const;

const VERTEX = /* glsl */ `
attribute vec3 tint;
attribute float alpha;
attribute float angle;
attribute float flip;
uniform float uSize;
varying vec3 vTint;
varying float vAlpha;
varying vec2 vTurn;
varying float vFlip;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = alpha > 0.0 ? uSize / max(0.1, -mv.z) : 0.0;
  gl_Position = projectionMatrix * mv;
  vTint = tint;
  vAlpha = alpha;
  vTurn = vec2(cos(angle), sin(angle));
  vFlip = max(0.15, abs(flip));
}`;

const FRAGMENT = /* glsl */ `
varying vec3 vTint;
varying float vAlpha;
varying vec2 vTurn;
varying float vFlip;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  vec2 q = vec2(vTurn.x * p.x - vTurn.y * p.y, vTurn.y * p.x + vTurn.x * p.y);
  if (abs(q.x) > 0.34 || abs(q.y) > 0.34 * vFlip) discard;
  // a piece catches the light as it flips
  gl_FragColor = vec4(vTint * (0.55 + 0.45 * vFlip), vAlpha);
  #include <colorspace_fragment>
}`;

export interface IConfetti extends IDisposable {
  readonly root: Group;
  /** The flag: a shower ahead of the car for 2.4 s. */
  fire(): void;
  /** Every piece gone at once: a new race. */
  clear(): void;
  frame(frameDt: number): void;
  setEffects(share: number): void;
  setCalm(on: boolean): void;
}

export const createConfetti = (car: Readonly<ICarState>): IConfetti => {
  const root = new Group();
  root.name = 'game';
  const position = new Float32Array(POOL * 3);
  const velocity = new Float32Array(POOL * 3);
  const tint = Float32Array.from({ length: POOL * 3 }, (_, k) => TINTS[Math.floor(k / 3) % TINTS.length][k % 3]);
  const alpha = new Float32Array(POOL);
  const angle = new Float32Array(POOL);
  const flip = new Float32Array(POOL);
  const spin = new Float32Array(POOL);
  const phase = new Float32Array(POOL);
  const turn = new Float32Array(POOL);
  const age = new Float32Array(POOL).fill(LIFE_S);
  const geometry = new BufferGeometry();
  const attribute = (array: Float32Array, size: number) => new BufferAttribute(array, size).setUsage(DynamicDrawUsage);
  const attributes = [attribute(position, 3), attribute(alpha, 1), attribute(angle, 1), attribute(flip, 1)];
  geometry.setAttribute('position', attributes[0]);
  geometry.setAttribute('alpha', attributes[1]);
  geometry.setAttribute('angle', attributes[2]);
  geometry.setAttribute('flip', attributes[3]);
  geometry.setAttribute('tint', new BufferAttribute(tint, 3));
  const material = new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { uSize: { value: SIZE_PX } }, transparent: true, depthWrite: false });
  const points = new Points(geometry, material);
  points.name = 'confetti';
  points.frustumCulled = false;
  root.add(points);
  const forward = new Vector3();
  // per frame numbers on one object, so a frame boxes no double
  const shower = { left: 0, carry: 0, next: 0, alive: 0, share: 1, calm: false, x: 0, y: 0, z: 0 };

  const spawn = () => {
    const i = shower.next;
    shower.next = (i + 1) % POOL;
    position[i * 3] = shower.x + (Math.random() - 0.5) * 2 * SPREAD_M;
    position[i * 3 + 1] = shower.y + HEIGHT_M + Math.random() * HEIGHT_SPAN_M;
    position[i * 3 + 2] = shower.z + (Math.random() - 0.5) * 2 * SPREAD_M;
    velocity[i * 3] = (Math.random() - 0.5) * 4;
    velocity[i * 3 + 1] = 1 + Math.random() * 2;
    velocity[i * 3 + 2] = (Math.random() - 0.5) * 4;
    angle[i] = Math.random() * Math.PI * 2;
    spin[i] = (Math.random() - 0.5) * 12;
    phase[i] = Math.random() * Math.PI * 2;
    turn[i] = 4 + Math.random() * 6;
    age[i] = 0;
    alpha[i] = 1;
  };

  const confetti: IConfetti = {
    root,
    fire() {
      if (shower.calm || shower.share <= 0) return;
      shower.left = SHOWER_S;
      shower.carry = 0;
    },
    clear() {
      shower.left = 0;
      age.fill(LIFE_S);
      alpha.fill(0);
      for (const a of attributes) a.needsUpdate = true;
      shower.alive = 0;
    },
    frame(dt) {
      if (shower.left > 0) {
        forward.set(0, 0, -1).applyQuaternion(car.quaternion);
        shower.x = car.position.x + forward.x * car.speed * LEAD_S;
        shower.y = car.position.y;
        shower.z = car.position.z + forward.z * car.speed * LEAD_S;
        shower.carry += dt * RATE * shower.share;
        while (shower.carry >= 1) {
          spawn();
          shower.carry -= 1;
        }
        shower.left -= dt;
      }
      if (shower.alive === 0 && shower.left <= 0) return;
      const keep = Math.exp(-DRAG * dt);
      let alive = 0;
      for (let i = 0; i < POOL; i++) {
        if (age[i] >= LIFE_S) {
          alpha[i] = 0;
          continue;
        }
        alive++;
        age[i] += dt;
        velocity[i * 3] *= keep;
        velocity[i * 3 + 1] = velocity[i * 3 + 1] * keep - GRAVITY * dt;
        velocity[i * 3 + 2] *= keep;
        position[i * 3] += velocity[i * 3] * dt;
        position[i * 3 + 1] += velocity[i * 3 + 1] * dt;
        position[i * 3 + 2] += velocity[i * 3 + 2] * dt;
        angle[i] += spin[i] * dt;
        phase[i] += turn[i] * dt;
        flip[i] = Math.cos(phase[i]);
        alpha[i] = Math.min(1, (LIFE_S - age[i]) / FADE_S);
      }
      shower.alive = alive;
      for (let k = 0; k < attributes.length; k++) attributes[k].needsUpdate = true;
    },
    setEffects(share) {
      shower.share = Math.max(0, Math.min(1, share));
    },
    setCalm(on) {
      shower.calm = on;
      if (on) confetti.clear();
    },
    dispose() {
      root.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
  return confetti;
};
