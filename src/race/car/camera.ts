// The camera rig: chase, roof and cockpit cameras, the calm camera that replaces the chase, the hero dive of the intro,
// the low side camera of a crash in slow motion and the slow orbit after the finish. Positions come only from the
// view's interpolated pose and anchors, the field and the track, so the camera never jitters against the car. Springs
// and lags run on game time; a cut (a new mode or shot, a seek, a portrait flip) snaps them. update never allocates.
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type {
  ICameraRequest,
  ICameraRig,
  ICameraRigDeps,
  ICarSnapshot,
  ICarView,
  IFieldState,
  ITrackCoord,
  TCameraMode,
  TCameraShot,
} from '../contracts';
import { VIEW_LAYER } from '../world/surface';
import { clamp, lerp } from './geometry';
import { DEG, MAX_ROAD_WHEEL, SEAT } from './spec';
import { planShots, type IShot } from './stands';

const TAU = Math.PI * 2;
const TOP_SPEED = 85; // m/s: fields of view widen by (v / 85)^1.5 toward their top speed value
const FOV_RATE = 3; // per second
const NEAR = 0.25;
const ONBOARD_NEAR = 0.08; // the roof camera sits about 0.25 m from the helmet crown
// no camera is narrower than the portrait chase, or a phone held upright would crop the car and the steering wheel
const PORTRAIT_FOV = 70;

// the Monaco game's framing (tag race-monaco-v1), a little higher so the car ahead stands clear of the airbox in traffic;
// an upright phone sits higher and further back and looks far down the road, so the car rides in the lower third
const CHASE = {
  landscape: { back: 6, up: 1.75, fov: 44, widen: 8, ahead: 11, aimUp: 0.8 },
  portrait: { back: 9, up: 3.4, fov: PORTRAIT_FOV, widen: 6, ahead: 30, aimUp: 2.8 },
} as const;
const AHEAD = 11; // the finish orbit's starting aim
const AIM_UP = 0.8;
const KEEP = { landscape: 0.38, portrait: 0.42 }; // the car's middle stays inside this share of the frame's half width
const UP = new Vector3(0, 1, 0);
const D_LAG_S = 0.3;
const SURGE = { omega: 6, damping: 0.8, perAccel: 0.04, min: -1.2, max: 0.5 }; // metres per m/s² of accelLong
const SHAKE = { yaw: 1 * DEG, pitch: 1 * DEG, roll: 1.8 * DEG, hz: 16, onboard: 0.6 };
const CALM = { back: 9, up: 3.4, ahead: 24, follow: 0.3, fov: 44 }; // follow: share of the gap closed per 60 Hz frame
const ROOF = { fov: 58, widen: 6, pitch: -2 * DEG, body: 0.5 };
const COCKPIT = { fov: 66, portraitFov: 80, widen: 6, pitch: -4 * DEG, look: 6 * DEG };

// The hero shots. grid: high over the back of the grid, looking down the straight past pole with all twelve cars
// below. car: low behind the player's car in the last slot, the start gantry and the stands ahead in frame.
// behind: metres behind the last slot; side: the eye's d (from the car's own d for car); past: metres beyond pole for
// the aim
const HERO = {
  grid: {
    landscape: { behind: 12, up: 10, side: -1.5, past: 46, aimUp: -2, aimSide: -4, fov: 52 },
    portrait: { behind: 26, up: 24, side: 0, past: 30, aimUp: -10, aimSide: 0, fov: 74 },
  },
  car: {
    landscape: { behind: 9, up: 1.9, side: 0, past: 70, aimUp: 4, aimSide: 0, fov: 54 },
    portrait: { behind: 12, up: 2.8, side: 0, past: 40, aimUp: 4, aimSide: 0, fov: 76 },
  },
  driftM: 1.2, // a slow sideways breath while the page rests at the top
  driftS: 16,
} as const;
const DIVE_S = 0.15; // the dive follows the scroll with this lag, so wheel steps glide instead of jumping
// The finish: the camera leaves the chase without a cut and settles into a slow orbit of the parked car.
const FINISH = { radius: 7.5, height: 1.45, aimUp: 1.2, turn: 5 * DEG, settleS: 2.5, fov: 42, cutAngle: 150 * DEG };
// The crash: a low camera beside the car on the roomier side, sliding from ahead of it to behind it while the game runs
// in slow motion, framing the other car too when it is close. lead and trail are metres along the lap from the car;
// span is the metres the frame keeps across at the car, so a phone held upright steps back instead of cropping it; least
// is the room between the car and a barrier the lens needs to stand on that side.
const CINEMATIC = { least: 3.2, side: 6, span: 7, rise: 1 / 6, aimUp: 0.45, lead: 4, trail: -3, fov: 40, pairM: 18 };
// The replay: television cameras stand round the lap and pan with the car through a long lens, cutting to the next as it
// goes by; now and then the picture goes onboard. Metres along the lap between cameras; stands.ts finds where each one
// sees the car over the barriers.
const TV = { every: 165, reach: 0.62, aimUp: 0.5, fill: 9, near: 9, far: 46, onboardEvery: 4 } as const;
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

/** The rig plus the cinematic camera's cue, until ICameraRig carries it (play lane request). */
export interface ICinematicRig extends ICameraRig {
  /** Every frame before update: the game's request (ui.shot, a new id starts a shot) and the field it names cars from. */
  cue(request: Readonly<ICameraRequest> | null, field: Readonly<IFieldState> | null): void;
  /** The camera the frame is seen from, for ICarRigProps.camera: the chosen one, or chase while a shot looks on from outside. */
  readonly framing: TCameraMode;
}

export const createCameraRig = ({ track, reducedMotion, hero: heroShot = 'grid' }: ICameraRigDeps): ICinematicRig => {
  const camera = new PerspectiveCamera(CHASE.landscape.fov, 1, NEAR, 1500);
  camera.layers.enable(VIEW_LAYER);
  const aim = new Vector3();
  const look = new Vector3(); // the calm camera's smoothed aim, and the finish orbit's aim
  const goal = new Vector3();
  const heroEye = new Vector3();
  const heroAim = new Vector3();
  const seen = new Vector3(); // the car in the camera's own space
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
  // the cinematic shot: the request it answers, game seconds left of it, the other car's id (-1 none) and the eye's side
  const cinematic = { id: -1, seconds: 0, left: 0, other: -1, side: 0 };
  let field: Readonly<IFieldState> | null = null;

  const wide = (fovDeg: number) => (portrait ? Math.max(fovDeg, PORTRAIT_FOV) : fovDeg);
  const framing = (): TCameraMode => (shot === 'race' && cinematic.left <= 0 ? mode : shot === 'replay' && tv.shot?.stand === null ? 'tcam' : 'chase');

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
    track.toWorld(track.wrap(pose.s + framing.ahead), 0.8 * d, at).y += framing.aimUp;
    return framing;
  };

  /** Where a bend or a slide would carry the car toward the edge of the picture, the eye turns after it. */
  const keepCarInFrame = (car: Readonly<Vector3>) => {
    camera.updateMatrixWorld();
    const local = seen.copy(car).applyMatrix4(camera.matrixWorldInverse);
    if (local.z > -1) return;
    const off = local.x / -local.z;
    const limit = (portrait ? KEEP.portrait : KEEP.landscape) * Math.tan((camera.fov * DEG) / 2) * camera.aspect;
    if (Math.abs(off) <= limit) return;
    camera.rotateOnWorldAxis(UP, Math.sign(off) * Math.atan(limit) - Math.atan(off));
  };

  /** The hero dive: from high over the back of the grid down to the chase camera at rest behind the player's car. */
  const placeIntro = (pose: Readonly<ICarSnapshot>, dt: number, snap: boolean) => {
    dive = snap || calm ? diveGoal : diveGoal + (dive - diveGoal) * Math.exp(-dt / DIVE_S);
    const k = smoother(dive);
    const hero = portrait ? HERO[heroShot].portrait : HERO[heroShot].landscape;
    const slots = track.grid.length;
    const last = slots > 0 ? track.grid[slots - 1] : pose.s;
    const pole = slots > 0 ? track.grid[0] : pose.s;
    const drift = calm ? 0 : Math.sin((TAU * clock) / HERO.driftS) * HERO.driftM * (1 - k);
    const onCar = heroShot === 'car' ? pose.d : 0;
    track.toWorld(track.wrap(last - hero.behind), onCar + hero.side + drift, heroEye).y += hero.up;
    track.toWorld(track.wrap(pole + hero.past), onCar * 0.5 + hero.aimSide, heroAim).y += hero.aimUp;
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

  /** The other car of the cinematic shot when it is close enough to frame with ours; its position into `at`. */
  const pairWith = (pose: Readonly<ICarSnapshot>, at: Vector3) => {
    const rival = field && cinematic.other > 0 ? field.rivals[cinematic.other - 1] : undefined;
    if (!rival || rival.position.distanceTo(pose.position) > CINEMATIC.pairM) return false;
    at.copy(rival.position);
    return true;
  };

  /** The crash camera: low beside the car, sliding back along it as the shot runs, aimed between the two cars. */
  const placeCinematic = (pose: Readonly<ICarSnapshot>, snap: boolean) => {
    const i = Math.floor(track.wrap(pose.s));
    if (snap) {
      // the side with more room between the car and the barrier, so the lens stays off the wall; with another car close by,
      // our own side of it, so it never stands in front of ours
      const roomy = track.tables.wallLeft[i] - pose.d >= pose.d + track.tables.wallRight[i] ? 1 : -1;
      cinematic.side = roomy;
      if (pairWith(pose, goal)) {
        track.project(goal, pose.s, coord);
        const ours = pose.d >= coord.d ? 1 : -1;
        const room = ours > 0 ? track.tables.wallLeft[i] - pose.d : pose.d + track.tables.wallRight[i];
        if (room > CINEMATIC.least) cinematic.side = ours;
      }
    }
    const fov = wide(CINEMATIC.fov);
    const across = 2 * Math.tan((fov * DEG) / 2) * camera.aspect;
    const away = Math.max(CINEMATIC.side, CINEMATIC.span / across);
    const k = smoother(1 - cinematic.left / cinematic.seconds);
    const eyeS = track.wrap(pose.s + lerp(CINEMATIC.lead, CINEMATIC.trail, k));
    track.toWorld(eyeS, pose.d + cinematic.side * away, camera.position).y += away * CINEMATIC.rise;
    keepInCorridor(camera.position, eyeS);
    look.copy(pose.position);
    if (pairWith(pose, goal)) look.lerp(goal, 0.5);
    look.y += CINEMATIC.aimUp;
    camera.lookAt(look);
    return fov;
  };

  const tv = { shot: null as IShot | null, plan: null as readonly IShot[] | null };

  /** The television picture: a stand beside the road that sees the car, panning, or a ride on the car. */
  const placeReplay = (view: ICarView, snap: boolean) => {
    const { pose, anchors } = view;
    const plan = (tv.plan ??= planShots(track, Math.max(1, Math.round(track.length / TV.every)), TV.reach, TV.onboardEvery));
    let now = plan[plan.length - 1]; // the lap's last shot runs on over the line
    for (const next of plan) if (next.from <= pose.s) now = next;
    const { stand } = now;
    const changed = stand !== tv.shot?.stand || snap;
    tv.shot = now;
    if (!stand) {
      anchors.tcam.getWorldPosition(camera.position);
      anchors.tcam.getWorldQuaternion(turn);
      camera.quaternion.slerpQuaternions(pose.quaternion, turn, ROOF.body);
      camera.rotateX(ROOF.pitch);
      if (changed) fov = wide(ROOF.fov);
      return wide(ROOF.fov);
    }
    track.toWorld(stand.s, stand.d, camera.position).y += stand.up;
    look.copy(pose.position);
    look.y += TV.aimUp;
    camera.lookAt(look);
    const distance = Math.max(2, camera.position.distanceTo(look));
    const lens = clamp((2 * Math.atan(TV.fill / 2 / distance)) / DEG, TV.near, TV.far) * (portrait ? 1.7 : 1);
    if (changed) fov = lens;
    return lens;
  };

  /** Places the camera for this frame and returns its target field of view. */
  const place = (view: ICarView, speedShare: number, dt: number, snap: boolean) => {
    const { pose, anchors } = view;
    if (shot === 'intro') return placeIntro(pose, dt, snap);
    if (shot === 'finish') return placeFinish(pose, dt, snap);
    if (shot === 'replay') return placeReplay(view, snap);
    if (cinematic.left > 0) return placeCinematic(pose, snap);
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
      camera.translateY(portrait ? SEAT.portrait.up : SEAT.up);
      if (portrait) camera.translateZ(SEAT.portrait.back);
      camera.rotateY(COCKPIT.look * clamp(pose.steer / MAX_ROAD_WHEEL, -1, 1));
      camera.rotateX(COCKPIT.pitch);
      return (portrait ? COCKPIT.portraitFov : COCKPIT.fov) + COCKPIT.widen * speedShare;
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
    keepCarInFrame(pose.position);
    return framing.fov + framing.widen * speedShare;
  };

  const rig: ICinematicRig = {
    camera,
    mode: 'chase',
    shot: 'intro',
    get fovDeg() {
      return fov;
    },
    get framing() {
      return framing();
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
      if (cinematic.left > 0 && (cinematic.left -= frameDt) <= 0) cut = true; // back to the chosen camera with a cut
      fov = snap ? target : fov + (target - fov) * (1 - Math.exp(-FOV_RATE * frameDt));
      const near = framing() === 'chase' ? NEAR : ONBOARD_NEAR;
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
    cue(request, fieldState) {
      field = fieldState;
      if (!request || request.id === cinematic.id) return;
      cinematic.id = request.id;
      // the finish has its own orbit; calm keeps the chosen camera
      if (request.kind === 'finish' || calm || request.seconds <= 0) return;
      cinematic.seconds = cinematic.left = request.seconds;
      cinematic.other = request.other;
      cut = true;
    },
    snap() {
      cut = true;
      cinematic.left = 0;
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
