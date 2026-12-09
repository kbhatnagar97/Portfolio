// The camera rig: chase, roof and cockpit cameras, the calm camera that replaces the chase, the hero dive of the intro
// and the slow orbit after the finish. Positions come only from the view's interpolated pose and anchors and from the
// track, so the camera never jitters against the car. Springs and lags run on frame time; a cut (a new mode or shot, a
// seek, a portrait flip) snaps them. update never allocates.
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { ICameraRig, ICarSnapshot, ICarView, ITrackCoord, TCameraMode, TCameraShot, TCreateCameraRig } from '../contracts';
import { clamp, lerp } from './geometry';
import { DEG, MAX_ROAD_WHEEL } from './spec';

const TAU = Math.PI * 2;
const TOP_SPEED = 85; // m/s: fields of view widen by (v / 85)^1.5 toward their top speed value
const FOV_RATE = 3; // per second
const NEAR = 0.25;
const ONBOARD_NEAR = 0.08; // the roof camera sits about 0.25 m from the helmet crown
// no camera is narrower than the portrait chase, or a phone held upright would crop the car and the steering wheel
const PORTRAIT_FOV = 70;

// higher than a lone car needs, so the car ahead stands clear above the airbox and the rear wing in traffic
const CHASE = {
  landscape: { back: 6.4, up: 2.05, fov: 46, widen: 8 },
  portrait: { back: 8, up: 2.8, fov: PORTRAIT_FOV, widen: 6 },
} as const;
const AHEAD = 14;
const AIM_UP = 0.7;
const D_LAG_S = 0.3;
const SURGE = { omega: 6, damping: 0.8, perAccel: 0.04, min: -1.2, max: 0.5 }; // metres per m/s² of accelLong
const SHAKE = { yaw: 1 * DEG, pitch: 1 * DEG, roll: 1.8 * DEG, hz: 16, onboard: 0.6 };
const CALM = { back: 9, up: 3.4, ahead: 24, follow: 0.3, fov: 44 }; // follow: share of the gap closed per 60 Hz frame
const ROOF = { fov: 58, widen: 6, pitch: -2 * DEG, body: 0.5 };
const COCKPIT = { fov: 66, widen: 6, pitch: -4 * DEG, look: 6 * DEG };

// The hero: high over the back of the grid, looking down the straight past pole with all twelve cars below.
// behind: metres behind the last slot; side: the eye's d; past: metres beyond pole for the aim
const HERO = {
  landscape: { behind: 22, up: 17, side: 3.5, past: 46, aimUp: -6, aimSide: -1.5, fov: 52 },
  portrait: { behind: 26, up: 24, side: 0, past: 30, aimUp: -10, aimSide: 0, fov: 74 },
  driftM: 1.2, // a slow sideways breath while the page rests at the top
  driftS: 16,
} as const;
const DIVE_S = 0.15; // the dive follows the scroll with this lag, so wheel steps glide instead of jumping
// The finish: the camera leaves the chase without a cut and settles into a slow orbit of the parked car.
const FINISH = { radius: 7.5, height: 1.45, aimUp: 0.45, turn: 5 * DEG, settleS: 2.5, fov: 38, cutAngle: 150 * DEG };
// keeps the eye this far inside the barrier faces, so no fence post or wall stands between the lens and the car
const CORRIDOR_MARGIN = 1.6;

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
/** Zero slope and zero curvature at both ends, so the dive starts and lands without a jolt. */
const smoother = (t: number) => {
  const x = clamp(t, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
};

export const createCameraRig: TCreateCameraRig = ({ track, reducedMotion }) => {
  const camera = new PerspectiveCamera(CHASE.landscape.fov, 1, NEAR, 1500);
  const aim = new Vector3();
  const look = new Vector3(); // the calm camera's smoothed aim, and the finish orbit's aim
  const goal = new Vector3();
  const heroEye = new Vector3();
  const heroAim = new Vector3();
  const turn = new Quaternion();
  const coord: ITrackCoord = { s: 0, d: 0, height: 0 };

  let mode: TCameraMode = 'chase';
  let shot: TCameraShot = 'intro';
  let calm = reducedMotion;
  let portrait = false;
  let cut = true;
  let fov: number = CHASE.landscape.fov;
  let dCam = 0;
  let surge = 0;
  let surgeRate = 0;
  let shotS = 0;
  let clock = 0;
  let diveGoal = 0;
  let dive = 0;
  // the finish orbit in track terms around the car: angle 0 straight behind, growing toward the driver's left
  const orbit = { angle: 0, radius: 0, height: 0, aimAhead: 0, aimSide: 0, aimUp: 0 };

  const wide = (fovDeg: number) => (portrait ? Math.max(fovDeg, PORTRAIT_FOV) : fovDeg);

  /** The chase camera's fore and aft give: a spring toward a lag proportional to longitudinal acceleration. */
  const stepSurge = (accelLong: number, dt: number, snap: boolean) => {
    const target = clamp(SURGE.perAccel * accelLong, SURGE.min, SURGE.max);
    if (snap) {
      surge = target;
      surgeRate = 0;
      return;
    }
    const steps = Math.ceil(dt * 240);
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      surgeRate += (SURGE.omega * SURGE.omega * (target - surge) - 2 * SURGE.damping * SURGE.omega * surgeRate) * h;
      surge += surgeRate * h;
    }
    surge = clamp(surge, SURGE.min, SURGE.max);
  };

  /** Pulls a point back between the barriers, keeping its height above the road. */
  const keepInCorridor = (point: Vector3, hintS: number) => {
    track.project(point, hintS, coord);
    const i = Math.floor(track.wrap(coord.s));
    const d = clamp(coord.d, CORRIDOR_MARGIN - track.tables.wallRight[i], track.tables.wallLeft[i] - CORRIDOR_MARGIN);
    if (d !== coord.d) track.toWorld(coord.s, d, point).y += coord.height;
  };

  /** The chase framing behind a pose with the camera's own d and surge: the eye into `eye`, the aim into `at`. */
  const chaseAt = (pose: Readonly<ICarSnapshot>, d: number, back: number, eye: Vector3, at: Vector3) => {
    const framing = portrait ? CHASE.portrait : CHASE.landscape;
    track.toWorld(track.wrap(pose.s - framing.back - back), 0.6 * d, eye).y += framing.up;
    track.toWorld(track.wrap(pose.s + AHEAD), 0.8 * d, at).y += AIM_UP;
    return framing;
  };

  /** The hero dive: from high over the back of the grid down to the chase camera at rest behind the player's car. */
  const placeIntro = (pose: Readonly<ICarSnapshot>, dt: number, snap: boolean) => {
    dive = snap || calm ? diveGoal : diveGoal + (dive - diveGoal) * Math.exp(-dt / DIVE_S);
    const k = smoother(dive);
    const hero = portrait ? HERO.portrait : HERO.landscape;
    const slots = track.grid.length;
    const last = slots > 0 ? track.grid[slots - 1] : pose.s;
    const pole = slots > 0 ? track.grid[0] : pose.s;
    const drift = calm ? 0 : Math.sin((TAU * clock) / HERO.driftS) * HERO.driftM * (1 - k);
    track.toWorld(track.wrap(last - hero.behind), hero.side + drift, heroEye).y += hero.up;
    track.toWorld(track.wrap(pole + hero.past), hero.aimSide, heroAim).y += hero.aimUp;
    const framing = chaseAt(pose, pose.d, 0, goal, aim);
    camera.position.lerpVectors(heroEye, goal, k);
    // the aim lands a little before the eye, so the view tips down onto the car before the eye settles behind it
    aim.lerpVectors(heroAim, aim, smoother(dive * 1.15));
    camera.lookAt(aim);
    return lerp(wide(hero.fov), framing.fov, k);
  };

  /** Starts the finish orbit from wherever the chase camera is, so leaving it is a glide rather than a cut. */
  const startOrbit = (pose: Readonly<ICarSnapshot>) => {
    track.project(camera.position, pose.s, coord);
    const along = track.delta(pose.s, coord.s);
    const side = coord.d - pose.d;
    orbit.angle = Math.atan2(side, -along);
    orbit.radius = Math.max(2, Math.hypot(along, side));
    orbit.height = coord.height;
    camera.getWorldDirection(look).multiplyScalar(AHEAD).add(camera.position);
    track.project(look, pose.s, coord);
    orbit.aimAhead = track.delta(pose.s, coord.s);
    orbit.aimSide = coord.d - pose.d;
    orbit.aimUp = coord.height;
  };

  const placeFinish = (pose: Readonly<ICarSnapshot>, dt: number, snap: boolean) => {
    if (snap) {
      orbit.angle = FINISH.cutAngle;
      orbit.radius = FINISH.radius;
      orbit.height = FINISH.height;
      orbit.aimAhead = 0;
      orbit.aimSide = 0;
      orbit.aimUp = FINISH.aimUp;
      shotS = FINISH.settleS;
    }
    const k = smoother(shotS / FINISH.settleS);
    // calm keeps the angle the chase left it at; otherwise the orbit gathers pace as the glide settles
    if (!calm) orbit.angle += FINISH.turn * dt * k;
    const radius = lerp(orbit.radius, FINISH.radius, k);
    const eyeS = track.wrap(pose.s - radius * Math.cos(orbit.angle));
    track.toWorld(eyeS, pose.d + radius * Math.sin(orbit.angle), camera.position).y += lerp(orbit.height, FINISH.height, k);
    keepInCorridor(camera.position, eyeS);
    track.toWorld(track.wrap(pose.s + orbit.aimAhead * (1 - k)), pose.d + orbit.aimSide * (1 - k), look).y += lerp(
      orbit.aimUp,
      FINISH.aimUp,
      k,
    );
    camera.lookAt(look);
    return wide(FINISH.fov);
  };

  /** Places the camera for this frame and returns its target field of view. */
  const place = (view: ICarView, speedShare: number, dt: number, snap: boolean) => {
    const { pose, anchors } = view;
    if (shot === 'intro') return placeIntro(pose, dt, snap);
    if (shot === 'finish') return placeFinish(pose, dt, snap);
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
      track.toWorld(track.wrap(pose.s - CALM.back), 0.6 * dCam, goal).y += CALM.up;
      track.toWorld(track.wrap(pose.s + CALM.ahead), 0.8 * dCam, aim).y += AIM_UP;
      const follow = snap ? 1 : 1 - Math.pow(1 - CALM.follow, 60 * dt);
      camera.position.lerp(goal, follow);
      camera.lookAt(look.lerp(aim, follow));
      return portrait ? PORTRAIT_FOV : CALM.fov;
    }
    const framing = chaseAt(pose, dCam, surge, camera.position, aim);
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
      const { pose } = view;
      if (rig.mode !== mode || rig.shot !== shot) {
        if (rig.shot !== shot) shotS = 0;
        // the finish glides out of the chase camera; every other change is a cut
        if (rig.shot === 'finish' && shot === 'race' && mode === 'chase' && !cut) startOrbit(pose);
        else cut = true;
        mode = rig.mode;
        shot = rig.shot;
      }
      // a still frame shows the rest framing, as the car's body does
      const snap = cut || frameDt === 0;
      cut = false;
      shotS += frameDt;
      clock += frameDt;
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
    setIntro(t01) {
      diveGoal = clamp(t01, 0, 1);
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
