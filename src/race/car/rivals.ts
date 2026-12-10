// createRivals: the 11 rival cars as two instanced meshes, near and far, with one material and their teams' marks;
// ground shadows; contact sparks; and the driver tags above the car directly ahead of the player and any car alongside.
// Each frame every visible rival takes one instance slot of the mesh its distance picks. sync and update never allocate.
import {
  CanvasTexture,
  DynamicDrawUsage,
  Frustum,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  Sphere,
  Vector2,
  Vector3,
} from 'three';
import type { BufferGeometry, Material } from 'three';
import type { ICarSnapshot, IRivalState, TCreateRivals, TTierName } from '../contracts';
import { clamp, smoothstep } from './geometry';
import { lampGain } from './materials';
import type { ILight } from './materials';
import { createRivalMaterial } from './rival-material';
import { farMesh, nearMeshJobs } from './rival-mesh';
import { contactSpark, createSparks } from './sparks';
import { createRivalMarks, MAX_TAGS } from './tags';
import { createTeamMarks } from './team-marks';
import type { ITeamMarks } from './team-marks';
import { canvas, drawWheelAtlas, weave, wheelTexture } from './textures';

const TAU = Math.PI * 2;
const UP = new Vector3(0, 1, 0);
const NEAR_HYSTERESIS = 3; // metres either side of the tier's near distance, so a car at the boundary never flickers
const NEAR_DEFAULT: Record<TTierName, number> = { high: 70, medium: 45, low: 25 };
const CULL_RADIUS = 3.2; // a sphere round the car origin that holds the whole car
const SUN_SMOOTHING_S = 0.15;
const PULSE_HZ = 2; // rain light while harvesting, as the player's car
const WOBBLE = { angle: 0.3, hz: 1.6 };
const SPARKS = { pool: 96, perMs: 3, most: 30 };

// Tags (brief section 12): the car directly ahead within 150 m and any car alongside within 25 m, nothing else.
const TAG = {
  aheadM: 150,
  alongsideM: 25,
  fadeS: 0.3,
  near: [5, 8], // metres from the camera: gone at the first, whole from the second
  above: [5, 8], // camera height over the car: whole below the first, gone above the second, so the hero shot stays clean
  lift: 1.3, // anchor height over the car origin
  heightShare: 0.034, // tag height as a share of the stage height, between the pixel limits
  heightPx: [22, 32],
} as const;

const SHADOW = { width: 2.3, length: 5.8, opacity: 0.6 };

/** A soft dark oval, twice as long as wide, for the cars' ground shadows. */
const shadowTexture = () => {
  const { c, ctx } = canvas(64, 128);
  const g = ctx.createRadialGradient(32, 64, 4, 32, 64, 32);
  g.addColorStop(0, 'rgba(0,0,0,1)');
  g.addColorStop(0.6, 'rgba(0,0,0,0.75)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.setTransform(1, 0, 0, 2, 0, -64);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 128);
  return new CanvasTexture(c);
};

const RIVAL_WHEEL_ATLAS = 512;

interface IInstanced {
  readonly mesh: InstancedMesh;
  readonly rival: InstancedBufferAttribute;
  readonly spin: InstancedBufferAttribute;
  readonly motion: InstancedBufferAttribute;
}

const instanced = (geometry: BufferGeometry, material: Material, count: number, name: string): IInstanced => {
  const attribute = (size: number) => new InstancedBufferAttribute(new Float32Array(count * size), size).setUsage(DynamicDrawUsage);
  const rival = attribute(1);
  const spin = attribute(4);
  const motion = attribute(4);
  geometry.setAttribute('aRival', rival);
  geometry.setAttribute('aSpin', spin);
  geometry.setAttribute('aMotion', motion);
  const mesh = new InstancedMesh(geometry, material, count);
  mesh.name = name;
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  // instances move every frame and the cull below is per car, so the mesh's own bounds would only go stale
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.count = 0;
  return { mesh, rival, spin, motion };
};

export const createRivals: TCreateRivals = ({ renderer, load, fontsReady }, info) => {
  const count = info.length;
  const root = new Group();
  root.name = 'rivals';
  const light: ILight = { sun: { value: 1 }, sky: { value: 1 } };
  const marks = createRivalMarks(info, fontsReady);
  root.add(marks.tags);
  const sparks = createSparks(SPARKS.pool);
  root.add(sparks.lines);

  let nearGeometry: BufferGeometry | null = null;
  let near: IInstanced | null = null;
  let far: IInstanced | null = null;
  let shadows: InstancedMesh | null = null;
  let team: ITeamMarks | null = null;
  const owned: { dispose(): void }[] = [marks, sparks];

  // this frame's blend per rival
  const position = Array.from({ length: count }, () => new Vector3());
  const quaternion = Array.from({ length: count }, () => new Quaternion());
  const steer = new Float32Array(count);
  const speed = new Float32Array(count);
  const spin = new Float32Array(count * 4);

  // per rival presentation state
  const isNear = new Uint8Array(count);
  const tagAlpha = new Float32Array(count);
  const tagOrder = new Uint8Array(count);
  const tagDistance = new Float32Array(count);

  // tier
  let nearM = NEAR_DEFAULT.high;
  let share = 1;
  let lamps = 1;

  // scratch
  const frustum = new Frustum();
  const viewProjection = new Matrix4();
  const sphere = new Sphere();
  const matrix = new Matrix4();
  const wobble = new Quaternion();
  const turned = new Quaternion();
  const one = new Vector3(1, 1, 1);
  const shadowScale = new Vector3(SHADOW.width, 1, SHADOW.length);
  const at = new Vector3();
  const velocity = new Vector3();
  const forward = new Vector3();
  const stage = new Vector2();
  let clock = 0;

  const fill = (slot: number, k: number, target: IInstanced, rival: Readonly<IRivalState>, rainLight: number, blur: number) => {
    target.mesh.setMatrixAt(slot, matrix);
    target.rival.setX(slot, k);
    target.spin.setXYZW(slot, spin[k * 4] / TAU, spin[k * 4 + 1] / TAU, spin[k * 4 + 2] / TAU, spin[k * 4 + 3] / TAU);
    target.motion.setXYZW(slot, steer[k], rival.aero01, rainLight, blur);
  };

  const finish = (target: IInstanced | null, used: number) => {
    if (!target) return;
    target.mesh.count = used;
    target.mesh.visible = used > 0;
    target.mesh.instanceMatrix.needsUpdate = true;
    target.rival.needsUpdate = true;
    target.spin.needsUpdate = true;
    target.motion.needsUpdate = true;
  };

  /** Contact sparks from rival k's skin, in world space: the car's own motion carried into each spark. */
  const throwSparks = (k: number, rival: Readonly<IRivalState>) => {
    const end = rival.impactSide === 0 ? (rival.accelLong > 0 ? 1 : -1) : 0;
    forward.set(0, 0, -1).applyQuaternion(quaternion[k]).multiplyScalar(speed[k]);
    for (let n = Math.min(SPARKS.most, Math.ceil(rival.impact * SPARKS.perMs * share)); n > 0; n--) {
      contactSpark(rival.impactSide, end, speed[k], at, velocity);
      at.applyQuaternion(quaternion[k]).add(position[k]);
      velocity.applyQuaternion(quaternion[k]).add(forward);
      sparks.emit(at, velocity);
    }
  };

  /** Rival indices sorted far to near by tag distance, for the tags that want to show. */
  const sortTags = (wanted: number) => {
    for (let i = 1; i < wanted; i++) {
      const k = tagOrder[i];
      let j = i - 1;
      while (j >= 0 && tagDistance[tagOrder[j]] < tagDistance[k]) {
        tagOrder[j + 1] = tagOrder[j];
        j--;
      }
      tagOrder[j + 1] = k;
    }
  };

  return {
    root,
    jobs() {
      // a race without rivals (Monaco) builds and compiles nothing
      if (!count) return [];
      const teamMarks = createTeamMarks(info, load);
      team = teamMarks;
      owned.push(teamMarks.atlas);
      return [
        ...nearMeshJobs((geometry) => {
          nearGeometry = geometry;
        }),
        ...teamMarks.atlas.jobs(renderer),
        {
          label: 'rival far mesh and material',
          weight: 1,
          run: () => {
            if (!nearGeometry) throw new Error('rivals built out of order: no near mesh yet');
            const wheelAtlas = canvas(RIVAL_WHEEL_ATLAS, RIVAL_WHEEL_ATLAS).c;
            drawWheelAtlas(wheelAtlas);
            const wheel = wheelTexture(wheelAtlas, load, fontsReady);
            const carbon = weave(load);
            const material = createRivalMaterial(info, { weave: carbon, wheel, marks: marks.atlas }, teamMarks, light);
            near = instanced(nearGeometry, material, count, 'rivals near');
            far = instanced(farMesh(), material, count, 'rivals far');
            const shadowMap = shadowTexture();
            // the oval's alpha alone darkens the road; its colour is black
            const shadowMaterial = new MeshBasicMaterial({ map: shadowMap, transparent: true, opacity: SHADOW.opacity, depthWrite: false });
            shadowMaterial.polygonOffset = true;
            shadowMaterial.polygonOffsetFactor = -2;
            const plane = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0.02, 0);
            shadows = new InstancedMesh(plane, shadowMaterial, count);
            shadows.name = 'rival shadows';
            shadows.frustumCulled = false;
            shadows.instanceMatrix.setUsage(DynamicDrawUsage);
            shadows.count = 0;
            root.add(shadows, near.mesh, far.mesh);
            owned.push(nearGeometry, far.mesh.geometry, material, wheel, carbon, shadowMap, shadowMaterial, plane);
          },
        },
      ];
    },
    sync(field, alpha) {
      for (let k = 0; k < count; k++) {
        const prev: Readonly<ICarSnapshot> = field.prev[k];
        const curr = field.rivals[k];
        position[k].lerpVectors(prev.position, curr.position, alpha);
        quaternion[k].slerpQuaternions(prev.quaternion, curr.quaternion, alpha);
        steer[k] = prev.steer + (curr.steer - prev.steer) * alpha;
        speed[k] = prev.speed + (curr.speed - prev.speed) * alpha;
        for (let w = 0; w < 4; w++) {
          // spins are wrapped and a step turns less than π, so the short way round is the real one
          const from = prev.wheelSpin[w];
          const turn = from + (((curr.wheelSpin[w] - from + 3 * Math.PI) % TAU) - Math.PI) * alpha;
          spin[k * 4 + w] = turn - TAU * Math.floor(turn / TAU);
        }
      }
    },
    update(field, props, camera, frameDt) {
      const dt = frameDt;
      root.visible = field.enabled;
      if (!field.enabled || !near || !far || !shadows) return;
      clock += dt;
      light.sun.value += (props.sunVisibility - light.sun.value) * (dt > 0 ? 1 - Math.exp(-dt / SUN_SMOOTHING_S) : 1);
      light.sky.value = props.skyVisibility;

      camera.updateMatrixWorld();
      viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(viewProjection);
      const eye = camera.position;

      // the car directly ahead of the player in race order
      let ahead = -1;
      for (let place = 1; place < field.order.length; place++) {
        if (field.order[place] === 0) {
          ahead = field.order[place - 1] - 1;
          break;
        }
      }

      let nearUsed = 0;
      let farUsed = 0;
      let shadowUsed = 0;
      let wanted = 0;
      const sparking = props.effects && !props.calm && share > 0;
      for (let k = 0; k < count; k++) {
        const rival = field.rivals[k];
        const p = position[k];
        const distance = p.distanceTo(eye);

        // the driver tag fades toward showing or hiding, whether or not the car is in view
        const gap = rival.progress - field.playerProgress;
        const wants = (k === ahead && gap > 0 && gap <= TAG.aheadM) || Math.abs(gap) <= TAG.alongsideM;
        tagAlpha[k] = clamp(tagAlpha[k] + (wants ? 1 : -1) * (dt > 0 ? dt / TAG.fadeS : 1), 0, 1);

        if (sparking && rival.impact > 0) throwSparks(k, rival);

        sphere.center.copy(p).addScaledVector(UP, 0.5);
        sphere.radius = CULL_RADIUS;
        if (!frustum.intersectsSphere(sphere)) continue;

        const limit = isNear[k] ? nearM + NEAR_HYSTERESIS : nearM - NEAR_HYSTERESIS;
        isNear[k] = distance < limit ? 1 : 0;
        turned.copy(quaternion[k]);
        if (rival.spin01 > 0) {
          const angle = rival.spin01 * WOBBLE.angle * (props.calm ? 0.5 : 1) * Math.sin(TAU * WOBBLE.hz * clock + k);
          turned.multiply(wobble.setFromAxisAngle(UP, angle));
        }
        matrix.compose(p, turned, one);
        const kmh = speed[k] * 3.6;
        const blur = smoothstep(40, 80, kmh) + smoothstep(80, 120, kmh);
        const parked = speed[k] < 1;
        const blink = 0.5 + 0.5 * Math.cos(TAU * PULSE_HZ * clock + k);
        const rainLight = (props.calm || parked ? 1 : rival.harvesting ? blink : 0) * lamps;
        if (isNear[k]) fill(nearUsed++, k, near, rival, rainLight, blur);
        else fill(farUsed++, k, far, rival, rainLight, blur);
        matrix.compose(p, turned, shadowScale);
        shadows.setMatrixAt(shadowUsed++, matrix);

        if (tagAlpha[k] > 0) {
          tagDistance[k] = distance;
          tagOrder[wanted++] = k;
        }
      }
      finish(near, nearUsed);
      finish(far, farUsed);
      shadows.count = shadowUsed;
      shadows.visible = shadowUsed > 0;
      shadows.instanceMatrix.needsUpdate = true;
      sparks.update(dt);

      // the nearest few wanted tags, drawn far to near so the nearer one covers
      sortTags(wanted);
      const first = Math.max(0, wanted - MAX_TAGS);
      let slots = 0;
      for (let i = first; i < wanted; i++) {
        const k = tagOrder[i];
        const p = position[k];
        const alpha =
          tagAlpha[k] *
          smoothstep(TAG.near[0], TAG.near[1], tagDistance[k]) *
          (1 - smoothstep(TAG.above[0], TAG.above[1], eye.y - p.y));
        if (alpha <= 0.001) continue;
        marks.place(slots++, k, p.x, p.y + TAG.lift, p.z, alpha);
      }
      renderer.getSize(stage);
      marks.show(slots, clamp(stage.y * TAG.heightShare, TAG.heightPx[0], TAG.heightPx[1]), stage);
    },
    setTier(tier) {
      nearM = Number.isFinite(tier.rivalNearM) ? tier.rivalNearM : NEAR_DEFAULT[tier.name];
      share = tier.particles;
      lamps = lampGain(tier);
    },
    rebuildGpu() {
      // the team marks' canvas is freed after its upload; the other canvas textures upload again by themselves
      team?.atlas.rebuildGpu(renderer);
    },
    dispose() {
      for (const item of owned) item.dispose();
    },
  };
};
