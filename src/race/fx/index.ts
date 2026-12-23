// What the cars and the weather throw into the air and onto the road: tyre smoke, spray, skid marks and rain. It reads
// the drawn poses every frame and owns no game state; the weather's strength comes from fx/weather.ts.
import { Color, Group, Vector3, type PerspectiveCamera, type Quaternion } from 'three';
import type { ICarState, ICarView, IFieldState, IDisposable, ITier, TVenueId } from '../contracts';
import { FRONT_AXLE, REAR_AXLE } from '../car/spec';
import { createPuffs, SMOKE, SPRAY } from './puffs';
import { createRain } from './rain';
import { createSkids } from './skids';
import { weather } from './weather';

export interface IFx extends IDisposable {
  readonly root: Group;
  update(view: ICarView, car: Readonly<ICarState>, field: Readonly<IFieldState>, camera: PerspectiveCamera, light: number, dt: number): void;
  setTier(tier: ITier): void;
  setCalm(on: boolean): void;
  clear(): void;
}

const POOL = 520;
const NEAR_M = 130; // rivals further from the camera than this throw nothing anyone would see
const TYRES = [
  { x: -FRONT_AXLE.x, z: FRONT_AXLE.z, half: 0.14 },
  { x: FRONT_AXLE.x, z: FRONT_AXLE.z, half: 0.14 },
  { x: -REAR_AXLE.x, z: REAR_AXLE.z, half: 0.18 },
  { x: REAR_AXLE.x, z: REAR_AXLE.z, half: 0.18 },
] as const;
const AIR: Readonly<Record<TVenueId, { smoke: number; spray: number }>> = {
  vegas: { smoke: 0x8f949f, spray: 0x8a96ad },
  monaco: { smoke: 0xc9c7c4, spray: 0xaab4c2 },
};

export const createFx = (venue: TVenueId): IFx => {
  const root = new Group();
  root.name = 'fx';
  const smoke = createPuffs(POOL, new Color(AIR[venue].smoke));
  const spray = createPuffs(POOL, new Color(AIR[venue].spray));
  const rain = createRain();
  const skids = createSkids(4);
  root.add(skids.mesh, spray.mesh, smoke.mesh, rain.lines);
  const at = new Vector3();
  const across = new Vector3();
  const forward = new Vector3();
  const owed = new Float32Array(16); // puffs each car is due, a fraction carried over
  let share = 1;
  let calm = false;

  const wheel = (k: number, position: Readonly<Vector3>, turned: Readonly<Quaternion>) => at.set(TYRES[k].x, 0.02, TYRES[k].z).applyQuaternion(turned).add(position);

  /** A plume from behind the rear tyres, thicker with speed and water. */
  const plume = (id: number, position: Readonly<Vector3>, turned: Readonly<Quaternion>, speed: number, dt: number) => {
    const wet = weather.wet;
    if (wet < 0.05 || speed < 14) return;
    owed[id] += dt * share * wet * Math.min(46, speed * 0.62);
    forward.set(0, 0, -1).applyQuaternion(turned);
    while (owed[id] >= 1) {
      owed[id]--;
      wheel(2 + (Math.random() < 0.5 ? 0 : 1), position, turned);
      at.x += (Math.random() - 0.5) * 0.7;
      at.y += 0.15 + Math.random() * 0.35;
      at.z += (Math.random() - 0.5) * 0.7;
      const drag = speed * (0.42 + Math.random() * 0.25);
      if (!spray.emit(SPRAY, at, forward.x * drag + (Math.random() - 0.5) * 2.5, 1.6 + Math.random() * 2.6, forward.z * drag + (Math.random() - 0.5) * 2.5, 0.6 + Math.min(1, speed / 60))) break;
    }
  };

  const burn = (k: number, position: Readonly<Vector3>, turned: Readonly<Quaternion>, speed: number, amount: number, dt: number) => {
    if (calm || Math.random() > dt * 60 * share * amount) return;
    wheel(k, position, turned);
    forward.set(0, 0, -1).applyQuaternion(turned);
    smoke.emit(SMOKE, at, forward.x * speed * 0.25 + (Math.random() - 0.5), 0.5 + Math.random() * 0.5, forward.z * speed * 0.25 + (Math.random() - 0.5), Math.min(1, amount));
  };

  return {
    root,
    update(view, car, field, camera, light, dt) {
      rain.update(camera, calm ? weather.rain * 0.4 : weather.rain, share, dt);
      if (dt > 0) {
        const { position, quaternion } = view.pose;
        across.set(1, 0, 0).applyQuaternion(quaternion);
        const dry = 1 - weather.wet * 0.85;
        for (let k = 0; k < 4; k++) {
          const amount = car.tyres[k];
          skids.draw(k, wheel(k, position, quaternion), across, TYRES[k].half, Math.min(0.75, amount * 0.9) * dry * (car.speed > 2 ? 1 : 0));
          if (amount > 0.18) burn(k, position, quaternion, car.speed, amount * dry, dt);
        }
        skids.flush();
        plume(0, position, quaternion, car.speed, dt);
        if (field.enabled) {
          for (let r = 0; r < field.rivals.length; r++) {
            const rival = field.rivals[r];
            if (rival.position.distanceToSquared(camera.position) > NEAR_M * NEAR_M) continue;
            plume(r + 1, rival.position, rival.quaternion, rival.speed, dt);
            if (rival.slip > 0.25) burn(2 + (r % 2), rival.position, rival.quaternion, rival.speed, rival.slip * dry, dt);
          }
        }
      }
      smoke.update(dt, light);
      spray.update(dt, light);
    },
    setTier(tier) {
      share = tier.particles;
    },
    setCalm(on) {
      calm = on;
    },
    clear() {
      smoke.clear();
      spray.clear();
      skids.clear();
    },
    dispose() {
      smoke.dispose();
      spray.dispose();
      rain.dispose();
      skids.dispose();
    },
  };
};
