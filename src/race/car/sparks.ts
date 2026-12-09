// Sparks: short hot streaks that fall and bounce, thrown by the floor's skid blocks at speed and by car to car contact.
// One fixed pool in the space its lines live in (car space under the player's car, world space for the rivals);
// nothing is allocated after the build.
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, LineBasicMaterial, LineSegments } from 'three';
import type { Vector3 } from 'three';

const HOT = new Color(0xffd27a);
const COOL = new Color(0xff7a1a);
const GLOW = 6; // linear HDR, so bloom catches them
const STREAK = 0.014; // seconds of travel drawn behind each spark
const GRAVITY = 9.81;
// contact sparks leave from the car's skin: a little inside the tyres' outer faces, and the wing tips at the ends
const SIDE_X = 0.92;
const END_Z = 2.55;

export interface ISparks {
  readonly lines: LineSegments;
  /** One spark at p moving at v; false when every slot is busy. */
  emit(p: Vector3, v: Vector3): boolean;
  update(dt: number): void;
  dispose(): void;
}

/** Car space start and velocity of one spark from the skid block at z, for a car moving at speed m/s. */
export const floorSpark = (z: number, speed: number, plank: number, p: Vector3, v: Vector3) => {
  p.set((Math.random() - 0.5) * 0.25, plank, z);
  // the road drags them back toward its own speed; a few bounce high
  v.set((Math.random() - 0.5) * 3, 0.5 + Math.random() ** 2 * 3, speed * (0.55 + Math.random() * 0.35));
};

/**
 * Car space start and velocity of one contact spark. side: 1 the car's left, -1 its right, 0 an end; end: -1 the nose,
 * 1 the tail. Side sparks fly outward from the scraped flank; end sparks spray across the touching wings.
 */
export const contactSpark = (side: number, end: number, speed: number, p: Vector3, v: Vector3) => {
  const drag = speed * (0.25 + Math.random() * 0.35);
  if (side !== 0) {
    // the car's left is -x
    const out = -Math.sign(side);
    p.set(out * SIDE_X, 0.12 + Math.random() * 0.3, (Math.random() - 0.5) * 3.2);
    v.set(out * (1.5 + Math.random() * 3.5), 0.6 + Math.random() * 2.4, drag);
    return;
  }
  p.set((Math.random() - 0.5) * 1.2, 0.08 + Math.random() * 0.25, end * END_Z);
  v.set((Math.random() - 0.5) * 5, 0.8 + Math.random() * 2.2, drag * 0.6);
};

export const createSparks = (pool: number): ISparks => {
  const position = new Float32Array(pool * 6);
  const colour = new Float32Array(pool * 6);
  const p = new Float32Array(pool * 3);
  const v = new Float32Array(pool * 3);
  const age = new Float32Array(pool);
  const life = new Float32Array(pool); // 0 marks a free slot
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('color', new BufferAttribute(colour, 3));
  const material = new LineBasicMaterial({ vertexColors: true, blending: AdditiveBlending, transparent: true, depthWrite: false });
  // visible until the first update, so the program compiles with the rest of the car instead of on the first spark
  const lines = new LineSegments(geometry, material);
  // positions change every frame, so fixed bounds would go stale
  lines.frustumCulled = false;
  let live = 0;
  let next = 0;

  return {
    lines,
    emit(at, velocity) {
      for (let n = 0; n < pool; n++) {
        const i = (next + n) % pool;
        if (life[i] > 0) continue;
        next = (i + 1) % pool;
        live++;
        age[i] = 0;
        life[i] = 0.15 + Math.random() * 0.2;
        const k = i * 3;
        p[k] = at.x;
        p[k + 1] = at.y;
        p[k + 2] = at.z;
        v[k] = velocity.x;
        v[k + 1] = velocity.y;
        v[k + 2] = velocity.z;
        return true;
      }
      return false;
    },
    update(dt) {
      if (live === 0) {
        lines.visible = false;
        return;
      }
      live = 0;
      for (let i = 0; i < pool; i++) {
        const k = i * 3;
        const o = i * 6;
        if (life[i] > 0 && (age[i] += dt) >= life[i]) life[i] = 0;
        if (life[i] === 0) {
          colour.fill(0, o, o + 6);
          continue;
        }
        live++;
        v[k + 1] -= GRAVITY * dt;
        p[k] += v[k] * dt;
        p[k + 1] += v[k + 1] * dt;
        p[k + 2] += v[k + 2] * dt;
        if (p[k + 1] < 0.005) {
          p[k + 1] = 0.005;
          v[k + 1] *= -0.3;
        }
        const t = age[i] / life[i];
        const fade = GLOW * (1 - t);
        for (let e = 0; e < 2; e++) {
          const w = o + e * 3;
          const tail = e * STREAK;
          position[w] = p[k] - v[k] * tail;
          position[w + 1] = p[k + 1] - v[k + 1] * tail;
          position[w + 2] = p[k + 2] - v[k + 2] * tail;
          colour[w] = (HOT.r + (COOL.r - HOT.r) * t) * fade;
          colour[w + 1] = (HOT.g + (COOL.g - HOT.g) * t) * fade;
          colour[w + 2] = (HOT.b + (COOL.b - HOT.b) * t) * fade;
        }
      }
      geometry.getAttribute('position').needsUpdate = true;
      geometry.getAttribute('color').needsUpdate = true;
      lines.visible = live > 0;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
};
