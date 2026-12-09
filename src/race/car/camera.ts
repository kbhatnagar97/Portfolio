// The camera rig (gdd 12): chase, roof and cockpit cameras, the calm camera that replaces the chase, and the intro,
// finish and finale shots. Positions come only from the view's interpolated pose and anchors, so the camera never
// jitters against the car. Springs and lags run on frame time; a cut (a new mode or shot, a seek, a portrait flip)
// snaps them. update never allocates.
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { ICameraRig, ICarView, ITrackCoord, TCameraMode, TCameraShot, TCreateCameraRig } from '../contracts';
import { ROCK, ROCK_TOP, WATER_Y } from '../world/site';
import { clamp, lerp, smoothstep } from './geometry';
import { DEG, MAX_ROAD_WHEEL } from './spec';

const TOP_SPEED = 85; // m/s: fields of view widen by (v / 85)^1.5 toward their top speed value
const FOV_RATE = 3; // per second
const NEAR = 0.25;
const ONBOARD_NEAR = 0.08; // the roof camera sits about 0.25 m from the helmet crown
// gdd 12.1 gives portrait values for the chase only; no other camera is allowed narrower than it, or a phone held
// upright would crop the car in the shots and the steering wheel onboard
const PORTRAIT_FOV = 70;

const CHASE = {
  landscape: { back: 6, up: 1.6, fov: 44, widen: 8 },
  portrait: { back: 7.5, up: 2.4, fov: PORTRAIT_FOV, widen: 6 },
} as const;
const AHEAD = 10;
const AIM_UP = 0.8;
const D_LAG_S = 0.3;
const SURGE = { omega: 6, damping: 0.8, perAccel: 0.04, min: -1.2, max: 0.5 }; // metres per m/s² of accelLong
const SHAKE = { yaw: 1 * DEG, pitch: 1 * DEG, roll: 1.8 * DEG, hz: 16, onboard: 0.6 };
const CALM = { back: 9, up: 3.4, ahead: 24, follow: 0.3, fov: 44 }; // follow: share of the gap closed per 60 Hz frame
const ROOF = { fov: 58, widen: 6, pitch: -2 * DEG, body: 0.5 };
const COCKPIT = { fov: 66, widen: 6, pitch: -4 * DEG, look: 6 * DEG };
const INTRO = { distance: 7, height: 1.2, from: 45 * DEG, orbit: 2 * DEG, seconds: 5, aim: 0.45, fov: 35 };
const FINISH = { s: 15, height: 0.5, inside: 0.5, aim: 0.5, fov: 30 };
const FINALE = { seconds: 2, fov: 44 };
// the intro orbit swings 7 m out from the car, past the hairpin's barriers into the street walls; this far inside the
// barrier faces the rails and fence posts beside the lens stay out of the frame too
const CORRIDOR_MARGIN = 1.6;

// Port Hercule's basin between the north quay pontoons and the dike (world/harbour.ts), 60 m above the water
const HARBOUR_HIGH = new Vector3(330, WATER_Y + 60, 60);
// the Rock's cliff face half way up, so the harbour fills the lower part of the frame
const ROCK_AIM = new Vector3(
  ROCK.reduce((sum, [x]) => sum + x, 0) / ROCK.length,
  ROCK_TOP / 2,
  ROCK.reduce((sum, [, z]) => sum + z, 0) / ROCK.length,
);

const hash = (n: number) => {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
};
/** Smooth value noise in -1..1 with a new value every unit of t. */
const noise = (t: number) => {
  const i = Math.floor(t);
  const f = t - i;
  return lerp(hash(i), hash(i + 1), f * f * (3 - 2 * f));
};

export const createCameraRig: TCreateCameraRig = ({ track, reducedMotion }) => {
  const camera = new PerspectiveCamera(CHASE.landscape.fov, 1, NEAR, 1500);
  const aim = new Vector3();
  const calmEye = new Vector3();
  const calmAim = new Vector3();
  const riseFrom = new Vector3();
  const riseAim = new Vector3();
  const turn = new Quaternion();
  const coord: ITrackCoord = { s: 0, d: 0, height: 0 };
  const finishEye = track.toWorld(FINISH.s, FINISH.inside - track.tables.wallRight[FINISH.s], new Vector3());
  finishEye.y += FINISH.height;

  let mode: TCameraMode = 'chase';
  let shot: TCameraShot = 'intro';
  let calm = reducedMotion;
  let portrait = false;
  let cut = true;
  let rising = false;
  let fov: number = CHASE.landscape.fov;
  let dCam = 0;
  let surge = 0;
  let surgeRate = 0;
  let shotS = 0;
  let clock = 0;

  const wide = (fovDeg: number) => (portrait ? Math.max(fovDeg, PORTRAIT_FOV) : fovDeg);

  /** The chase camera's fore and aft give: a spring toward a lag proportional to longitudinal acceleration. */
  const stepSurge = (accelLong: number, dt: number, snap: boolean) => {
    const goal = clamp(SURGE.perAccel * accelLong, SURGE.min, SURGE.max);
    if (snap) {
      surge = goal;
      surgeRate = 0;
      return;
    }
    const steps = Math.ceil(dt * 240);
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      surgeRate += (SURGE.omega * SURGE.omega * (goal - surge) - 2 * SURGE.damping * SURGE.omega * surgeRate) * h;
      surge += surgeRate * h;
    }
    surge = clamp(surge, SURGE.min, SURGE.max);
  };

  /** Pulls the eye back between the barriers, so no building stands between the lens and the car in a narrow street. */
  const keepInCorridor = (hintS: number) => {
    track.project(camera.position, hintS, coord);
    const i = Math.floor(track.wrap(coord.s));
    const d = clamp(coord.d, CORRIDOR_MARGIN - track.tables.wallRight[i], track.tables.wallLeft[i] - CORRIDOR_MARGIN);
    if (d !== coord.d) track.toWorld(coord.s, d, camera.position).y += coord.height;
  };

  /** Places the camera for this frame and returns its target field of view. */
  const place = (view: ICarView, speedShare: number, dt: number, snap: boolean) => {
    const { pose, anchors } = view;
    if (shot === 'intro') {
      const angle = INTRO.from + (calm ? 0 : Math.min(shotS, INTRO.seconds) * INTRO.orbit);
      const { distance } = INTRO;
      camera.position.set(-Math.sin(angle) * distance, INTRO.height, -Math.cos(angle) * distance).applyQuaternion(pose.quaternion).add(pose.position);
      keepInCorridor(pose.s);
      camera.lookAt(aim.set(0, INTRO.aim, 0).applyQuaternion(pose.quaternion).add(pose.position));
      return wide(INTRO.fov);
    }
    if (shot === 'finish') {
      camera.position.copy(finishEye);
      camera.lookAt(aim.copy(pose.position).setY(pose.position.y + FINISH.aim));
      return wide(FINISH.fov);
    }
    if (shot === 'finale') {
      const t = rising ? smoothstep(0, FINALE.seconds, shotS) : 1;
      camera.position.lerpVectors(riseFrom, HARBOUR_HIGH, t);
      camera.lookAt(aim.lerpVectors(riseAim, ROCK_AIM, t));
      return wide(FINALE.fov);
    }
    if (mode === 'tcam') {
      // mounted on the airbox: it rides the body's heave but takes only half its roll and pitch
      anchors.tcam.getWorldPosition(camera.position);
      anchors.tcam.getWorldQuaternion(turn);
      camera.quaternion.slerpQuaternions(pose.quaternion, turn, ROOF.body);
      camera.rotateX(ROOF.pitch);
      return wide(ROOF.fov) + ROOF.widen * speedShare;
    }
    if (mode === 'cockpit') {
      anchors.cockpit.getWorldPosition(camera.position);
      anchors.cockpit.getWorldQuaternion(camera.quaternion);
      camera.rotateY(COCKPIT.look * clamp(pose.steer / MAX_ROAD_WHEEL, -1, 1));
      camera.rotateX(COCKPIT.pitch);
      return wide(COCKPIT.fov) + COCKPIT.widen * speedShare;
    }
    if (calm) {
      track.toWorld(track.wrap(pose.s - CALM.back), 0.6 * dCam, calmEye).y += CALM.up;
      track.toWorld(track.wrap(pose.s + CALM.ahead), 0.8 * dCam, aim).y += AIM_UP;
      const follow = snap ? 1 : 1 - Math.pow(1 - CALM.follow, 60 * dt);
      camera.position.lerp(calmEye, follow);
      camera.lookAt(calmAim.lerp(aim, follow));
      return portrait ? PORTRAIT_FOV : CALM.fov;
    }
    const framing = portrait ? CHASE.portrait : CHASE.landscape;
    track.toWorld(track.wrap(pose.s - framing.back - surge), 0.6 * dCam, camera.position).y += framing.up;
    track.toWorld(track.wrap(pose.s + AHEAD), 0.8 * dCam, aim).y += AIM_UP;
    camera.lookAt(aim);
    return framing.fov + framing.widen * speedShare;
  };

  const rig: ICameraRig = {
    camera,
    mode: 'chase',
    shot: 'intro',
    get fovDeg() {
      return fov;
    },
    update(view, car, frameDt) {
      if (rig.mode !== mode || rig.shot !== shot) {
        if (rig.shot !== shot) shotS = 0;
        // the finale rises from wherever the camera is; every other change is a cut
        rising = rig.shot === 'finale' && shot !== 'finale' && !calm;
        if (rising) {
          riseFrom.copy(camera.position);
          camera.getWorldDirection(riseAim).multiplyScalar(40).add(camera.position);
        } else cut = true;
        mode = rig.mode;
        shot = rig.shot;
      }
      // a still frame shows the rest framing, as the car's body does
      const snap = cut || frameDt === 0;
      cut = false;
      shotS += frameDt;
      clock += frameDt;
      const { pose } = view;
      dCam = snap ? pose.d : dCam + (pose.d - dCam) * (1 - Math.exp(-frameDt / D_LAG_S));
      stepSurge(car.accelLong, frameDt, snap);

      const target = place(view, Math.pow(clamp(pose.speed / TOP_SPEED, 0, 1), 1.5), frameDt, snap);
      fov = snap ? target : fov + (target - fov) * (1 - Math.exp(-FOV_RATE * frameDt));
      const near = shot === 'race' && mode !== 'chase' ? ONBOARD_NEAR : NEAR;
      if (camera.fov !== fov || camera.near !== near) {
        camera.fov = fov;
        camera.near = near;
        camera.updateProjectionMatrix();
      }

      const shake = calm || shot !== 'race' ? 0 : (mode === 'chase' ? 1 : SHAKE.onboard) * car.trauma * car.trauma;
      if (shake > 0) {
        const t = clock * SHAKE.hz;
        camera.rotateY(noise(t) * SHAKE.yaw * shake);
        camera.rotateX(noise(t + 37.1) * SHAKE.pitch * shake);
        camera.rotateZ(noise(t + 71.7) * SHAKE.roll * shake);
      }
      camera.updateMatrixWorld();
    },
    snap() {
      cut = true;
    },
    resize(width, height) {
      camera.aspect = width / height;
      if (width < height !== portrait) {
        portrait = width < height;
        cut = true;
      }
      camera.updateProjectionMatrix();
    },
    setCalm(on) {
      if (on === calm) return;
      calm = on;
      cut = true;
    },
  };
  return rig;
};
