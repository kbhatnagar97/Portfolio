// Floor sparks of gdd 13.5 and car-realism 9.8: a titanium skid block touches the road and throws short streaks
// that fall back from the car. Car space, one fixed pool, nothing allocated after the build.
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, LineBasicMaterial, LineSegments, Sphere, Vector3 } from 'three';
import { PLANK_UNDERSIDE } from './spec';

const POOL = 96;
const HOT = new Color(0xffd27a);
const COOL = new Color(0xff7a1a);
const GLOW = 6; // linear HDR, so bloom catches them
const STREAK = 0.014; // seconds of travel drawn behind each spark
const GRAVITY = 9.81;

export interface ISparks {
  readonly lines: LineSegments;
  /** Throws count sparks from the skid block at z, for a car moving at speed m/s. */
  burst(count: number, speed: number, z: number): void;
  update(dt: number): void;
  dispose(): void;
}

export const createSparks = (): ISparks => {
  const position = new Float32Array(POOL * 6);
  const colour = new Float32Array(POOL * 6);
  const p = new Float32Array(POOL * 3);
  const v = new Float32Array(POOL * 3);
  const age = new Float32Array(POOL);
  const life = new Float32Array(POOL); // 0 marks a free slot
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('color', new BufferAttribute(colour, 3));
  geometry.boundingSphere = new Sphere(new Vector3(0, 0.3, 4), 9); // fixed: positions change every frame
  const material = new LineBasicMaterial({ vertexColors: true, blending: AdditiveBlending, transparent: true, depthWrite: false });
  // visible until the first update, so the program compiles with the rest of the car instead of on the first spark
  const lines = new LineSegments(geometry, material);
  let live = 0;

  return {
    lines,
    burst(count, speed, z) {
      for (let i = 0; i < POOL && count > 0; i++) {
        if (life[i] > 0) continue;
        count--;
        live++;
        age[i] = 0;
        life[i] = 0.15 + Math.random() * 0.2;
        const k = i * 3;
        p[k] = (Math.random() - 0.5) * 0.25;
        p[k + 1] = PLANK_UNDERSIDE;
        p[k + 2] = z;
        // the road drags them back toward its own speed; a few bounce high
        v[k] = (Math.random() - 0.5) * 3;
        v[k + 1] = 0.5 + Math.random() ** 2 * 3;
        v[k + 2] = speed * (0.55 + Math.random() * 0.35);
      }
    },
    update(dt) {
      if (live === 0) {
        lines.visible = false;
        return;
      }
      live = 0;
      for (let i = 0; i < POOL; i++) {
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
