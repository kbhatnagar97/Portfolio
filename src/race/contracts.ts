// Seams between the /race/ modules. Types only: every import of this file is `import type`.
// The integration builder copies it verbatim to src/race/contracts.ts; nobody else edits it.
// Units: metres, seconds, radians and m/s unless a name ends in Ms, Kmh, Deg or 01 (a 0..1 share).
// Track coordinates: s is arc length from the control line in the race direction (clockwise); d is lateral, positive to the driver's left.
// World frame: three.js, y up, control line at the origin, car forward is -Z, car right is +X.
//
// Version 2, 2026-12-09. Changes from version 1 (gdd 0.1 gives the reasons):
// - Input: TInputSource adds 'press'; IInputFrame adds touchLive, touchU and nudgeU; IInput adds key(); one key router (IKeyRoutes).
// - Car: ICarSnapshot carries s, d and speed; IGame.prev and ICarView.pose use it; ICarView and IGhostView are IGpuResident;
//   ICarView adds setTier; ICarDeps adds track, renderer and fontsReady; ICarRigProps adds skyVisibility.
// - World: one render pass, so IWorld loses backdrop and backdropFar; update takes the view pose; ILightProbe adds sky.
// - Game: TGameEvent is an object union and IGame.on takes its type; 'finish' replaces 'lap' and 'medal'; IGame loses timeScale
//   and skipCelebration (the finish timeline lives in app/mount.tsx) and gains input and endCelebration.
// - IReferenceLap: medal thresholds always come from the simulated lap; Kshitij's lap is a target and a ghost only.
// - Views: IHudSnapshot adds the set counter, pips and trail meter; IToast adds fresh; IRadioCard adds title; ISummaryItem adds inSet;
//   ISummaryView adds fullSet and share; IUiSnapshot adds celebration and names the writer of every field; IRaceActions grows.
// Version 2.1, 2026-12-09: IGame adds finale(on) and setCalibrating(on); ui.celebration also times the finale.

import type { Object3D, PerspectiveCamera, Quaternion, Scene, Vector3, WebGLRenderer } from 'three';

// Shared names

export type TTierName = 'high' | 'medium' | 'low';
export type TQuality = TTierName | 'auto';
export type TCameraMode = 'chase' | 'tcam' | 'cockpit';
export type TCameraShot = 'intro' | 'race' | 'finish' | 'finale';
export type TAssistMode = 'cruise' | 'assisted' | 'pro';
export type TGhostChoice = 'off' | 'best' | 'owner';
export type TPhase = 'intro' | 'grid' | 'lights' | 'running' | 'paused' | 'finish' | 'summary' | 'finale';
export type TPauseReason = 'menu' | 'hidden' | 'dossier' | 'lost';
export type TRenderMode = 'loading' | '3d' | 'poster';
export type TNotice = 'no-webgl2' | 'software' | 'crashed' | 'lost' | 'slow' | 'stale' | 'load-error';
export type TSectorIndex = 0 | 1 | 2;
export type TSectorState = 'none' | 'live' | 'purple' | 'green' | 'yellow';
export type TMedal = 'none' | 'bronze' | 'silver' | 'gold' | 'author';
export type TCornerGrade = 'perfect' | 'good' | 'wide' | 'wall';
export type TInputSource = 'wheel' | 'press' | 'pointer' | 'touch' | 'keys' | 'pad' | 'auto'; // press: primary mouse button held on the stage
export type TDevice = 'desktop' | 'touch';
export type TSide = 'left' | 'right';
export type TPanelSignal = 'none' | 'green' | 'purple';
export type TCelebration = 'none' | 'full' | 'short' | 'done';

// Lifecycle

/** Anything that owns GPU, DOM or audio resources. */
export interface IDisposable {
  dispose(): void;
}

/** Owns GPU contents that die with the WebGL context: render targets, PMREM output, baked passes. Canvas and data textures re-upload by themselves. */
export interface IGpuResident extends IDisposable {
  rebuildGpu(renderer: WebGLRenderer): void | Promise<void>;
}

/** One slice of load work, at most about 4 ms on a mid phone; the scheduler runs 8 ms of jobs per frame. */
export interface IBuildJob {
  readonly label: string;
  readonly weight: number; // share of the progress bar, any positive scale
  run(): void | Promise<void>;
}

// Track (implemented; unchanged from version 1)

export type TSectionId =
  | 'start-straight'
  | 'sainte-devote'
  | 'beau-rivage-climb'
  | 'massenet-casino'
  | 'descent-to-mirabeau'
  | 'hairpin-lower-mirabeau'
  | 'portier'
  | 'tunnel'
  | 'tunnel-exit-chicane'
  | 'harbour-tabac'
  | 'swimming-pool'
  | 'rascasse-noghes';

/** One of the 12 visual sections; from may exceed to when the section wraps past s 0. */
export interface ITrackSection {
  readonly id: TSectionId;
  readonly from: number;
  readonly to: number;
}

/** Timing sector; index 0 starts at the control line. */
export interface ISector {
  readonly index: TSectorIndex;
  readonly name: string; // on screen: 'Career', 'Projects', 'Proof'
  readonly from: number;
  readonly to: number;
}

/** A named corner from the GDD corner table. Zones may wrap past s 0: compare with ITrack.delta. */
export interface ICorner {
  readonly id: string; // 'sainte-devote', never rendered
  readonly label: string; // on screen with its turn number, 'T6 Hairpin'
  readonly name: string; // on screen short name, 'Hairpin'
  readonly turns: readonly number[]; // official turn numbers, [10, 11] for the chicane
  readonly markerS: number; // where the corner begins
  readonly apexS: number | null; // null for flat sections such as the tunnel
  readonly apexKmh: number | null; // reference apex speed
  readonly brakeS: number | null; // braking point, null when lift only or flat
  readonly zoneFrom: number; // grading zone start: brakeS, or markerS minus 60
  readonly zoneTo: number; // grading zone end: apexS plus 60
  readonly kissFrom: number; // wall kiss window start: apexS
  readonly kissTo: number; // wall kiss window end: apexS plus 80
  readonly graded: boolean; // one of the 13 graded corners
  readonly sector: TSectorIndex;
}

/** Per metre tables, index i covers s in [i, i + 1); read with linear interpolation. */
export interface ITrackTables {
  readonly count: number; // ceil(length): 3328, the last cell 0.1 m long
  readonly x: Float32Array; // centreline world x
  readonly y: Float32Array; // road surface height
  readonly z: Float32Array; // centreline world z
  readonly heading: Float32Array; // yaw that turns -Z onto the tangent: atan2(-tx, -tz)
  readonly curvature: Float32Array; // 1/m of the centreline, positive when the road turns left
  readonly grade: Float32Array; // rise over run
  readonly edgeLeft: Float32Array; // half width to the painted left edge line
  readonly edgeRight: Float32Array; // half width to the painted right edge line
  readonly wallLeft: Float32Array; // half width to the left barrier face, edge plus 0.6
  readonly wallRight: Float32Array; // half width to the right barrier face, edge plus 0.6
  readonly kerbLeft: Uint8Array; // 1 where a 0.9 m kerb lies inside the left edge line
  readonly kerbRight: Uint8Array; // 1 where a 0.9 m kerb lies inside the right edge line
  readonly line: Float32Array; // racing line lateral offset d
  readonly grip: Float32Array; // per corner grip scale, 1 on straights, 0.7 to 1.6 in corners
}

/** Interpolated frame at one s; caller owns the vectors. */
export interface ITrackSample {
  s: number;
  readonly position: Vector3; // centreline point on the road surface
  readonly tangent: Vector3; // unit, direction of travel, slope included
  readonly left: Vector3; // unit, across the road toward the driver's left
  readonly up: Vector3; // unit road normal
  heading: number;
  curvature: number;
  grade: number;
  edgeLeft: number;
  edgeRight: number;
  wallLeft: number;
  wallRight: number;
  line: number;
  grip: number;
  sector: TSectorIndex;
}

export interface ITrackCoord {
  s: number;
  d: number;
  height: number; // above the road surface
}

/** One metre of s is 0.9902 m of centreline (notes/track.md): convert with toWorld, never assume they match. */
export interface ITrack {
  readonly length: number; // 3327.1
  readonly tables: ITrackTables;
  readonly sectors: readonly [ISector, ISector, ISector];
  readonly corners: readonly ICorner[]; // lap order, the 16 rows of the GDD corner table
  readonly sections: readonly ITrackSection[]; // lap order, 12 entries
  wrap(s: number): number; // into [0, length)
  delta(from: number, to: number): number; // signed shortest distance along s, in (-length/2, length/2]
  sample(s: number, out: ITrackSample): ITrackSample; // never allocates
  toWorld(s: number, d: number, out: Vector3): Vector3; // road surface point at (s, d)
  project(p: Vector3, hintS: number, out: ITrackCoord): ITrackCoord; // searches 25 m around hintS
  cornerAt(s: number): ICorner | null; // corner whose grading zone holds s
  nextCorner(s: number): ICorner; // first corner whose marker lies ahead of s
}

export type TCreateTrack = () => ITrack;

// Car state, written only by the simulation

/** What the views draw; part of every snapshot. */
export interface ICarPose {
  readonly position: Vector3; // car origin: ground level, car centreline, mid wheelbase
  readonly quaternion: Quaternion; // forward -Z, up +Y
  steer: number; // road wheel angle, positive turns left, at most 22 degrees
  readonly wheelSpin: Float32Array; // 4 rolling angles FL FR RL RR, wrapped to [0, 2π); a step turns less than π, so interpolate the short way
}

/** One fixed step as the views need it: IGame.prev is the step before IGame.car, and ICarView.pose is the blend for this frame. */
export interface ICarSnapshot extends ICarPose {
  s: number;
  d: number;
  speed: number; // along the path
}

export interface ICarState extends ICarSnapshot {
  vd: number; // lateral speed, positive to the left
  yaw: number; // track heading plus slip angle
  accelLong: number; // m/s2, positive when accelerating
  accelLat: number; // m/s2, positive toward the left
  rpm: number; // 4000 to 12000
  gear: number; // 0 neutral on the grid, then 1 to 8
  throttle: number; // applied after assists, 0..1
  brake: number; // applied after assists, 0..1
  charge: number; // throttle reservoir from input, 0..1
  slip: number; // grip excess, 0..1
  pushing: boolean;
  onKerb: boolean;
  kerbSide: number; // 1 left, -1 right, 0 none
  wallContact: boolean; // touching a barrier this step
  wallGap: number; // metres between the car's side and the nearer barrier
  trauma: number; // camera shake 0..1, decays 1.2 per second
  distance: number; // metres of s driven since lights out
}

// Input, owned by the game builder

export interface IInputFrame {
  charge: number; // throttle reservoir 0..1: wheel, press hold, keys, touch hold, pad
  brake: number; // brake reservoir 0..1: wheel back, keys, pad, touch slide down in Pro only
  steerU: number; // absolute steering from the mouse band or the pad stick, -1 left to 1 right
  steerAxis: number; // keys, -1 left to 1 right, ramped over 0.12 s
  pointerLive: boolean; // steerU is valid: false before the first move after Start, after pointerleave of the stage, and once keys steer
  touchLive: boolean; // a steering finger is down (one that landed 24 px or more from the side edges)
  touchU: number; // that finger's travel from where it landed, -1..1; 1 is 42 percent of the stage width to the right
  nudgeU: number; // taps since the previous step: -1 per tap on the left half, +1 per tap on the right; the sim moves the target 1 m per unit
  push: boolean; // charge at 0.95 or more for the last 1 s
  forward: boolean; // a forward input arrived since the previous step
  steerTouched: boolean; // a steer input arrived since the previous step: Autodrive takeover, end of the lap 1 hint
  source: TInputSource; // last device used
}

export interface IInput extends IDisposable {
  readonly device: TDevice; // decides which control copy to show
  readonly lastSource: TInputSource;
  setEnabled(on: boolean): void; // on from Start through running: wheel on root (non passive), pointer and touch on stage; off removes them
  key(key: TDriveKey, down: boolean): void; // from the key router; presses are ignored while disabled, releases never are
  sample(out: IInputFrame, dt: number): IInputFrame; // once per fixed step; never allocates
  releaseAll(): void; // on blur, pause, visibility change and lostpointercapture
}

// Keys: one keydown and keyup router on #race in app/mount.tsx. Nothing else in /race/ listens to keys, except React handlers
// in the overlay that handle a key for their own control and call preventDefault (Escape closing a menu, arrows in a selector).

/** Held drive keys; the router passes them to IInput.key. */
export type TDriveKey = 'throttle' | 'brake' | 'left' | 'right';

/** One shot keys; the router calls the matching IRaceActions method. */
export type TKeyAction = 'go' | 'pause' | 'restart' | 'camera' | 'ghost' | 'sound';

/**
 * The whole key map by KeyboardEvent.code; mount.tsx declares `const KEYS: IKeyRoutes = { ... }`.
 * The router skips repeats and events that are defaultPrevented, carry Ctrl, Meta or Alt, or target an input, select or
 * textarea; it also skips Enter and Space on a button or link, which keep their native activation. Keyup always releases.
 */
export interface IKeyRoutes {
  readonly ArrowUp: 'throttle';
  readonly KeyW: 'throttle';
  readonly Space: 'throttle'; // like any forward input, it also starts the lights on the grid
  readonly ArrowDown: 'brake';
  readonly KeyS: 'brake';
  readonly ArrowLeft: 'left';
  readonly KeyA: 'left';
  readonly ArrowRight: 'right';
  readonly KeyD: 'right';
  readonly Enter: 'go';
  readonly Escape: 'pause';
  readonly KeyP: 'pause';
  readonly KeyR: 'restart';
  readonly KeyC: 'camera';
  readonly KeyG: 'ghost';
  readonly KeyM: 'sound';
}

/** Look up with `Object.hasOwn(KEYS, e.code) ? KEYS[e.code as TKeyCode] : undefined`; a plain `in` would match 'toString'. */
export type TKeyCode = keyof IKeyRoutes;

// Car views and camera, owned by the car builder

/** Per frame presentation inputs the simulation does not know. */
export interface ICarRigProps {
  sunVisibility: number; // 0 in building shade or the tunnel, 1 in sun; scales direct sun on car materials
  skyVisibility: number; // 0.12 deep in the tunnel, 1 in the open; scales hemisphere light on car materials
  tunnel: number; // 0 outside, 1 inside; exposure and the tunnel environment blend
  camera: TCameraMode; // tcam and cockpit show the steering wheel, chase hides it
  calm: boolean; // halves body motion, steady lights
  effects: boolean; // floor sparks and brake glow; false on the Low tier
}

export interface ICarAnchors {
  readonly tcam: Object3D; // roof camera mount
  readonly cockpit: Object3D; // driver eye point
  readonly exhaust: Object3D; // heat haze origin
}

export interface ICarView extends IGpuResident {
  readonly root: Object3D;
  readonly anchors: ICarAnchors;
  readonly pose: Readonly<ICarSnapshot>; // this frame's blend, written by sync; the rig, world.update and lightAt read only this
  jobs(): IBuildJob[]; // geometry, textures, livery; before the first render; canvas text waits for ICarDeps.fontsReady
  sync(prev: Readonly<ICarSnapshot>, curr: Readonly<ICarSnapshot>, alpha: number): void; // s through track.delta, quaternion slerped, then root.updateMatrixWorld(); no allocation
  update(state: Readonly<ICarState>, props: Readonly<ICarRigProps>, frameDt: number): void; // body motion, wheels, lights, wheel display
  setTier(tier: ITier): void; // flake strength, live contact shadow, effect share; never compiles
}

export interface IGhostPose {
  visible: boolean;
  readonly position: Vector3;
  readonly quaternion: Quaternion;
  opacity: number; // 0.35 base; the view fades it within 8 m of the camera
  label: string; // 'Best', 'Kshitij' or 'Reference'
}

export interface IGhostView extends IGpuResident {
  readonly root: Object3D;
  update(pose: Readonly<IGhostPose>, camera: PerspectiveCamera): void;
}

export interface ICarDeps {
  readonly track: ITrack;
  readonly renderer: WebGLRenderer; // contact shadow bake and rebuildGpu
  readonly load: ILoadQuality;
  readonly reducedMotion: boolean;
  readonly fontsReady: Promise<void>; // Geist and Geist Mono loaded, or 2 s passed; resolves, never rejects
}

export interface ICameraRig {
  readonly camera: PerspectiveCamera;
  mode: TCameraMode;
  shot: TCameraShot;
  readonly fovDeg: number; // current vertical field of view
  update(view: ICarView, car: Readonly<ICarState>, frameDt: number): void; // position from view.pose and anchors, accelerations from car; springs on frame time
  snap(): void; // after seek, restart or a cut: rest position, no lag
  resize(width: number, height: number): void; // aspect and portrait framing
  setCalm(on: boolean): void;
}

export interface ICameraRigDeps {
  readonly track: ITrack;
  readonly reducedMotion: boolean;
}

export type TCreateCar = (deps: ICarDeps) => ICarView;
export type TCreateGhostCar = (deps: ICarDeps) => IGhostView;
export type TCreateCameraRig = (deps: ICameraRigDeps) => ICameraRig;

// World, owned by the track and world builder

export interface ILightProbe {
  sun: number; // 0..1 direct sun visibility at the probe point, from the road shade bake
  sky: number; // 0..1 sky visibility: 0.12 deep in the tunnel, eased over 25 m at each portal
  tunnel: number; // 0..1 inside the tunnel, eased over 20 m at the portals; drives exposure and the environment swap
}

export interface IWorld extends IGpuResident {
  readonly scene: Scene; // the only scene, rendered once a frame: backdrop group first with its own far 9,000 projection, a depth reset quad, then the track world in FogExp2
  jobs(): IBuildJob[]; // nearest the grid first
  update(camera: PerspectiveCamera, pose: Readonly<ICarSnapshot>, timeS: number): void; // visible runs, instance compaction, sun shadow box, water, tunnel environment, stripe fade with speed
  setTier(tier: ITier): void; // density, shadow size, far plane; never compiles
  lightAt(s: number, d: number, out: ILightProbe): ILightProbe;
  setStartLights(lit: number): void; // 0..5 red lamps on the gantry, -1 all dark after lights out
  signal(kind: TPanelSignal): void; // marshal light panels
}

export interface IWorldDeps {
  readonly track: ITrack;
  readonly renderer: WebGLRenderer;
  readonly load: ILoadQuality;
  readonly tier: ITier;
}

export type TCreateWorld = (deps: IWorldDeps) => IWorld;

// Content, owned by the game builder (src/race/content)

export type TChipKind =
  | 'profile'
  | 'education'
  | 'before'
  | 'role'
  | 'skill'
  | 'how'
  | 'award'
  | 'certificate'
  | 'build'
  | 'case'
  | 'automation';

/** line: on the racing line, radius 1.6; slalom: 2.75 m off the line, radius 1.4; fork: 2.6 m either side, radius 1.4. */
export type TChipPlacement = 'line' | 'slalom' | 'fork';

export interface IChip {
  readonly id: string; // stable key in saves and the dossier, never rendered
  readonly s: number;
  readonly sector: TSectorIndex;
  readonly place: string; // for the next goal line: 'the pool'
  readonly placement: TChipPlacement;
  readonly side: TSide | null; // null for line chips
  readonly fork: string | null; // fork pair id; one chip per pair per lap
  readonly gold: boolean; // gold chips play their radio line as a card the first time they are collected
  readonly kind: TChipKind;
  readonly title: string;
  readonly tag: string;
  readonly radio: string; // 18 words or fewer; 12 or fewer on gold chips
  readonly label: string | null; // provenance: 'Role claim' or 'Measured'
  readonly link: string; // site path, never gated
}

/** A tool trail: 8 labelled sparks ending at a skill chip. */
export interface ITrail {
  readonly id: string;
  readonly skill: string; // full skill title
  readonly short: string; // trail meter and toast name: 'AI'
  readonly sector: TSectorIndex;
  readonly from: number;
  readonly to: number;
  readonly endsAt: string; // chip id
  readonly tools: readonly string[]; // exactly 8
}

/** Trackside pit board: two fixed lines plus a live line drawn by the game. */
export interface IBoard {
  readonly id: string;
  readonly s: number;
  readonly side: TSide;
  readonly sector: TSectorIndex;
  readonly lines: readonly [string, string]; // rendered in stored case, never uppercased
  readonly fork: string | null; // fork signs show 'One per lap' instead of the count
}

/** A finished lap as stored; ghost is base64 of 10 Hz samples: Uint16 s code (s / length * 65535) then Int16 d in centimetres. */
export interface ISavedLap {
  readonly ms: number;
  readonly assist: TAssistMode;
  readonly sectorsMs: readonly [number, number, number];
  readonly ghost: string;
}

/** localStorage key race:v1, written on every collect, at the finish and on pagehide. Sound, tier and the crash breadcrumb live under their own keys. */
export interface ISaveV1 {
  readonly v: 1;
  readonly set: readonly string[]; // chip ids collected on any lap
  readonly trails: readonly string[]; // trail ids completed on any lap
  readonly laps: number; // laps finished
  readonly best: ISavedLap | null; // fastest non Autodrive lap
  readonly bestSectorsMs: readonly [number | null, number | null, number | null];
  readonly bestReactionMs: number | null;
  readonly medal: TMedal; // highest earned
  readonly finaleSeen: boolean;
  readonly assist: TAssistMode;
  readonly camera: TCameraMode;
  readonly ghost: TGhostChoice;
  readonly calm: boolean | null; // null follows prefers-reduced-motion
}

// Game, owned by the game builder

/** Medal thresholds always come from the simulated reference lap. Kshitij's recorded lap only adds a target, a ghost and the purple comparison. */
export interface IReferenceLap {
  readonly lapMs: number; // T_A, the simulated Pro autopilot lap
  readonly sectorsMs: readonly [number, number, number];
  readonly medalsMs: readonly [number, number, number, number]; // bronze, silver, gold, author (gdd 6.5)
  readonly ownerMs: number | null; // Kshitij's lap from content/owner-lap.ts, null until recorded
  readonly ownerSectorsMs: readonly [number, number, number] | null;
  readonly targetLabel: string; // "Kshitij's lap" when ownerMs is set, else 'the reference lap'
}

export interface IGameState {
  phase: TPhase;
  assist: TAssistMode;
  autodrive: boolean;
  lap: number; // laps started this session
  lapMs: number; // game time: stops while paused
  lightsLit: number; // 0..5, -1 after lights out
  readonly sectorMs: Float64Array; // 3 splits this lap, NaN until crossed
  score: number;
  chain: number;
  multiplier: number; // 1 + floor(chain / 15), at most 5
  pending: number; // style points waiting for the next sector line
  sparks: number;
  readonly sparksTotal: number;
  chips: number; // this lap
  readonly chipsTotal: number; // 50
  readonly collected: Uint8Array; // per chip, this lap
  readonly set: Uint8Array; // per chip, across laps
  tools: number; // tool sparks this lap, of 32
  bestMs: number; // NaN when none
  reactionMs: number; // NaN when not measured
}

/** Events: one preallocated object per type, mutated then emitted. Listeners read it at once and never keep it. */
export type TGameEvent =
  | { readonly type: 'light'; lit: number } // lamps lit, 1..5
  | { readonly type: 'go'; reactionMs: number } // NaN when the start was revved or the reaction was under 100 ms
  | { readonly type: 'launch'; perfect: boolean } // a revved start; only Perfect is shown, a slow launch stays silent
  | { readonly type: 'spark'; rung: number } // chain rung after the catch, 0..14
  | { readonly type: 'tool'; index: number } // tool spark 0..31
  | { readonly type: 'trail'; index: number } // trail completed this lap, 0..3
  | { readonly type: 'chip'; index: number; gold: boolean; fresh: boolean } // fresh: new to the set
  | { readonly type: 'kiss'; side: number } // 1 left, -1 right
  | { readonly type: 'corner'; grade: TCornerGrade }
  | { readonly type: 'contact'; impact: number } // normal impact speed
  | { readonly type: 'scrape' } // a scrape started
  | { readonly type: 'chain'; multiplier: number } // the new multiplier, 2..5
  | { readonly type: 'sector'; index: TSectorIndex; timeMs: number; state: TSectorState }
  | { readonly type: 'finish'; timeMs: number; full: boolean; best: boolean; medal: TMedal; upgrade: boolean; autodrive: boolean }
  | { readonly type: 'set'; scope: TSectorIndex | 3 } // a sector's set completed across laps; 3 when all 50 are in
  | { readonly type: 'shift'; gear: number }
  | { readonly type: 'kerb' }; // kerb entry above 80 km/h

export type TGameEventType = TGameEvent['type'];
export type TGameEventOf<K extends TGameEventType> = Extract<TGameEvent, { readonly type: K }>;

/** Values the test hooks read. */
export interface IGameStats {
  phase: TPhase;
  assist: TAssistMode;
  s: number;
  d: number;
  speedKmh: number;
  charge: number;
  brake: number;
  slip: number;
  gear: number;
  rpm: number;
  trauma: number;
  lapMs: number;
  chips: number;
  sparks: number;
  score: number;
  chain: number;
}

export interface IGameDeps {
  readonly track: ITrack;
  readonly root: HTMLElement; // #race: the wheel listener and keyboard focus
  readonly stage: HTMLElement; // #race-stage: pointer, press and touch listeners, touch-action none while racing
  readonly hud: IStore<IHudSnapshot>;
  readonly ui: IStore<IUiSnapshot>;
  readonly reducedMotion: boolean;
  readonly fontsReady: Promise<void>; // board and chip label canvases wait for it
}

export interface IGame extends IDisposable {
  readonly state: Readonly<IGameState>;
  readonly car: Readonly<ICarState>;
  readonly prev: Readonly<ICarSnapshot>; // the step before car
  readonly ghost: Readonly<IGhostPose>;
  readonly reference: Readonly<IReferenceLap>;
  readonly input: IInput; // the key router feeds drive keys here
  readonly view: Object3D; // pickups, boards, fork signs, fireworks; mount adds it to world.scene
  jobs(): IBuildJob[]; // reference lap, spark layout, pickup meshes, board textures
  step(dt: number): void; // one fixed step: input, assists, handling, rules
  frame(camera: PerspectiveCamera, frameDt: number): void; // pickup animation, ghost pose, board redraws
  publishHud(): void; // 10 Hz, rounded values into the hud store; expires toasts and cards on game time
  audioFrame(out: IAudioFrame): IAudioFrame; // fills everything except enclosed
  on<K extends TGameEventType>(type: K, listener: (event: Readonly<TGameEventOf<K>>) => void): () => void;
  enter(): void; // Start the lap pressed: grid phase, start card, input armed
  go(): void; // start the lights; any forward input on the grid does the same
  pause(reason: TPauseReason): void;
  resume(): void; // 0.8 s ready beat, then running
  restart(): void; // grid with quick lights
  endCelebration(): void; // mount's finish timeline reached its end state: phase summary
  finale(on: boolean): void; // on: phase 'finale', ui.finale filled, six bursts over the harbour in view, finaleSeen saved; off: back to 'summary'
  setCalibrating(on: boolean): void; // the governor is measuring on the grid: lights out waits for it, by at most 1.0 s (gdd 8.2)
  setAssist(mode: TAssistMode): void; // honoured on the grid, in pause and in the summary
  setAutodrive(on: boolean): void;
  setGhost(choice: TGhostChoice): void;
  setCalm(on: boolean): void;
  setEffects(share: number): void; // particle share from the tier, 0..1
  clearProgress(): void;
  seek(s: number, speedKmh: number): void; // tests: car on the racing line at s
  stats(out: IGameStats): IGameStats;
}

export type TCreateGame = (deps: IGameDeps) => IGame;

// Stores and view models, rendered by the HUD builder. The HUD writes to no store: menus and focus are React state.

export interface IStore<T> {
  get(): T; // the same object until something changes
  subscribe(listener: () => void): () => void;
  set(patch: Partial<T>): void; // shallow compare; a new snapshot only when a value changed
}

/** Written only by the game, at 10 Hz with rounded values, so most publishes change nothing. */
export interface IHudSnapshot {
  readonly speedKmh: number; // whole km/h
  readonly gear: number; // 0 shows N
  readonly lapMs: number; // floored to 100 ms while running, exact at the finish
  readonly bestMs: number | null;
  readonly deltaMs: number | null; // against the active ghost, null without one
  readonly deltaState: TSectorState; // green ahead, yellow behind, purple ahead of Kshitij
  readonly sector: TSectorIndex;
  readonly sectorStates: readonly [TSectorState, TSectorState, TSectorState];
  readonly sectorMs: readonly [number | null, number | null, number | null];
  readonly chips: number; // this lap
  readonly chipsTotal: number; // 50
  readonly set: number; // distinct chips across laps, this lap included
  readonly newThisLap: number; // chips this lap that were not in the set before it
  readonly setFull: boolean; // all 50 in the set: the counter turns gold
  readonly pips: string; // one character per chip in lap order: 'o' never, 's' in the set from an earlier lap, 'c' this lap, 'n' new to the set this lap
  readonly lapBySector: readonly [number, number, number]; // collected this lap per sector
  readonly setBySector: readonly [number, number, number]; // collected across laps per sector
  readonly sectorTotals: readonly [number, number, number]; // 18, 22, 10
  readonly trail: string | null; // short name of the trail whose range holds the car, else null
  readonly trailGot: number; // tool sparks of that trail caught this lap, 0..8
  readonly score: number;
  readonly multiplier: number;
  readonly chain01: number; // progress to the next multiplier step
  readonly pending: number;
  readonly progress: number; // s / length in steps of 0.001
  readonly ghostProgress: number | null;
  readonly next: string; // next board, 'T6 Hairpin · Slowest corner'
  readonly pushing: boolean;
  readonly medalTarget: string | null; // 'Silver 1:24' in the last sector
}

export interface IToast {
  readonly id: number;
  readonly text: string; // 6 words or fewer
  readonly kind: 'chip' | 'gold' | 'trail' | 'set' | 'style' | 'warn';
  readonly fresh: boolean; // a chip new to the set: the HUD adds the 'New' tag and pulses its pip
  readonly ms: number; // display time, at least 1,000
}

export interface IRadioCard {
  readonly id: number;
  readonly header: string; // 'Radio · Kshitij'
  readonly title: string; // the chip title
  readonly line: string;
  readonly label: string | null;
  readonly footer: string; // 'Saved to your lap log'
  readonly ms: number; // clamp(words / 3 + 1, 3, 5) seconds
}

export interface ISectorCard {
  readonly id: number;
  readonly title: string;
  readonly count: string;
  readonly split: string;
  readonly state: TSectorState;
  readonly badges: readonly string[]; // 'Personal best', 'Clean sector · nothing missed'
  readonly ms: number; // 2500
}

export interface ISummaryItem {
  readonly title: string;
  readonly tag: string;
  readonly line: string;
  readonly label: string | null;
  readonly href: string;
  readonly inSet: boolean; // false: never collected on any lap; such items lead the missed list
}

export interface ISectorTile {
  readonly name: string;
  readonly split: string;
  readonly state: TSectorState;
  readonly letter: 'P' | 'G' | 'Y' | '';
  readonly chips: string; // '8 of 18'
  readonly clean: boolean;
}

export interface ISummaryView {
  readonly id: number;
  readonly full: boolean; // full celebration on a personal best or a medal upgrade
  readonly title: string;
  readonly lapTime: string; // '1:24.312'
  readonly bestTime: string | null;
  readonly isBest: boolean;
  readonly medal: TMedal;
  readonly medalText: string | null;
  readonly beaten: string | null; // the line shown when the reference or Kshitij's lap fell
  readonly sectors: readonly [ISectorTile, ISectorTile, ISectorTile];
  readonly lines: readonly string[]; // chips, across laps, tools, sparks, corners, reaction
  readonly nextGoal: string | null; // exactly one honest goal
  readonly assistHint: { readonly text: string; readonly mode: TAssistMode; readonly button: string } | null;
  readonly score: number;
  readonly scoreNote: string;
  readonly autodrive: boolean;
  readonly fullSet: boolean; // the set reached 50 on this lap and the finale has not played: offer See the full set
  readonly share: string; // plain text for Copy result
  readonly missed: readonly ISummaryItem[];
  readonly log: readonly ISummaryItem[];
  readonly devOwnerLap: string | null; // JSON of this lap; development builds with ?record only
}

export interface IFinaleView {
  readonly title: string;
  readonly body: string;
  readonly tiles: readonly string[]; // 50 chip titles in lap order
}

export interface IMapChip {
  readonly index: number; // chip index
  readonly x: number; // 0..1 across the minimap box
  readonly y: number; // 0..1 down the minimap box
  readonly gold: boolean;
}

/** Built once after load; north up, fitted into a unit box with 4 percent margins. */
export interface IMinimapData {
  readonly points: Float32Array; // x, y pairs, one per 10 m of s
  readonly sectorStarts: readonly [number, number, number]; // point indices
  readonly chips: readonly IMapChip[];
}

/** Each field has one writer, named after it. Timed items (toasts, cards, hint, launch) expire on game time. */
export interface IUiSnapshot {
  readonly mode: TRenderMode; // integration
  readonly notice: TNotice | null; // integration
  readonly loading01: number; // integration
  readonly phase: TPhase; // game
  readonly pauseReason: TPauseReason | null; // game
  readonly device: TDevice; // game, from IInput
  readonly lastSource: TInputSource; // game
  readonly lap: number; // game: laps started this session; the HUD grows from lap 2
  readonly lights: number; // game: lamps lit 0..5, -1 when out or hidden
  readonly assist: TAssistMode; // game
  readonly autodrive: boolean; // game
  readonly camera: TCameraMode; // integration
  readonly ghost: TGhostChoice; // game
  readonly ghostOwnerReady: boolean; // game: the owner or reference ghost is offered after the first finish
  readonly sound: boolean; // integration
  readonly reducedMotion: boolean; // integration
  readonly calm: boolean; // game
  readonly quality: TQuality; // integration
  readonly tier: TTierName; // integration
  readonly celebration: TCelebration; // integration: the finish timeline, then the finale's (phase 'finale'); 'done' shows every part at once
  readonly hint: string | null; // game: the one hint slot of gdd 9.5 (sound, revs, controls, first corner, stopped)
  readonly launch: string | null; // game: 'Perfect launch' or the reaction line, for 2 s after lights out
  readonly toasts: readonly IToast[]; // game: at most 2 shown, oldest first; the game queues the rest
  readonly radio: IRadioCard | null; // game
  readonly sectorCard: ISectorCard | null; // game
  readonly summary: ISummaryView | null; // game
  readonly finale: IFinaleView | null; // game
  readonly map: IMinimapData | null; // game
  readonly announce: string; // game: latest polite announcement (gold lines, sectors, lights, lap result)
}

/** Everything the overlay and the key router can ask for; implemented in app/mount.tsx. */
export interface IRaceActions {
  start(): void; // Start the lap
  go(): void; // Go on the start card, Enter on the grid
  pause(): void;
  resume(): void;
  togglePause(): void; // Escape and P when no overlay control handled them
  restart(): void; // R, Restart the lap, Drive another lap
  openDossier(): void; // pauses, releases scroll, focuses the dossier heading
  backToLap(): void;
  setAssist(mode: TAssistMode): void;
  setAutodrive(on: boolean): void;
  setCamera(mode: TCameraMode): void;
  cycleCamera(): void; // C
  setSound(on: boolean): void; // call inside the click or key handler: it unlocks audio
  toggleSound(): void; // M, inside the keydown handler
  setGhost(choice: TGhostChoice): void;
  cycleGhost(): void; // G
  setCalm(on: boolean): void;
  setQuality(choice: TQuality): void;
  clearProgress(): void;
  skipCelebration(): void; // honoured only for a press that began 400 ms or more after the finish
  showFinale(): void; // See the full set, or mount's 4 s idle timer on a summary that offers it: game.finale(true), the finale shot, the stinger
  closeFinale(): void; // Stay on the track: game.finale(false), back to the summary with Drive another lap focused
  copyEmail(): void;
  copyResult(): void; // ISummaryView.share to the clipboard
  loadAnyway(): void;
  reload(): void;
  keepDriving(): void; // dismiss the slow notice
}

export interface IOverlayProps {
  readonly hud: IStore<IHudSnapshot>;
  readonly ui: IStore<IUiSnapshot>;
  readonly actions: IRaceActions;
}

// Audio, owned by the integration builder

export type TCue =
  | 'light'
  | 'go'
  | 'spark'
  | 'tool'
  | 'trail'
  | 'chip'
  | 'gold'
  | 'kiss'
  | 'perfect'
  | 'good'
  | 'contact'
  | 'scrape'
  | 'chain'
  | 'sector'
  | 'best'
  | 'lap'
  | 'medal'
  | 'set'
  | 'shift'
  | 'ui';

export interface IAudioFrame {
  rpm01: number; // (rpm - 4000) / 8000
  throttle: number;
  speed01: number; // speed / 85
  slip01: number;
  kerb: boolean;
  enclosed: boolean; // tunnel, set by the loop from ILightProbe
}

export interface IAudio extends IDisposable {
  readonly enabled: boolean;
  enable(): void; // inside a click, tap or key handler: creates or resumes the AudioContext there
  disable(): void;
  update(frame: Readonly<IAudioFrame>): void; // at most 30 times a second, setTargetAtTime ramps
  cue(cue: TCue, strength?: number): void; // strength 0..1, pitch rung for spark
  suspend(): void;
  resume(): void;
}

// Quality, owned by the integration builder

/** Runtime knobs; switching tiers never compiles a shader. */
export interface ITier {
  readonly name: TTierName;
  readonly dprCap: number;
  readonly pixelBudget: number; // most drawing buffer pixels
  readonly msaa: 0 | 2 | 4;
  readonly bloomScale: 0 | 0.25 | 0.5; // bloom chain start size as a share of the render size
  readonly radialBlur: boolean;
  readonly haze: boolean;
  readonly particles: number; // share of spark, burst and firework particles drawn
  readonly shadowMapSize: 512 | 1024 | 2048;
  readonly shadowBox: number; // half size of the car's sun shadow box
  readonly contactShadow: 'live' | 'baked';
  readonly density: number; // share of building instances drawn
  readonly far: number; // camera far for the track world; city instances fade out with a dither over the last 60 m
}

/** Fixed at load from the first tier; never changed by the governor. */
export interface ILoadQuality {
  readonly envSize: 128 | 256; // PMREM size for both the open air and the tunnel maps
  readonly backgroundSize: 256 | 512;
  readonly maxTexture: 1024 | 2048; // world, board and label textures; the livery atlas (2048 × 1024) and the road shade data texture are exempt
  readonly anisotropy: 2 | 4 | 8;
  readonly carDetail: number; // 0..1 scale on curve segments
  readonly contactSize: 256 | 512;
}

export interface IGovernor {
  readonly tier: ITier;
  readonly capped30: boolean;
  frame(nowMs: number, frameMs: number): void;
  settle(ms: number): void; // ignore frames after resize, resume, restore or a tier change
  calibrate(): Promise<ITier>; // on the grid and during the lights
  lapEnded(): void;
  lock(name: TTierName | null): void;
  onChange(listener: (tier: ITier, reason: string) => void): () => void;
}

// Test hooks: window.__race, installed only with ?test

export interface IRaceStats extends IGameStats {
  mode: TRenderMode;
  tier: TTierName;
  camera: TCameraMode;
  fovDeg: number;
  dpr: number;
  renderPixels: number;
  fps: number;
  frameMsP50: number;
  frameMsP95: number;
  frameMsP99: number;
  cpuMsP50: number;
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
  renderer: string;
  capped30: boolean;
  contextLost: boolean;
  reducedMotion: boolean;
  calm: boolean;
}

export type TRaceTestHooks = {
  ready: boolean; // true after compile and warm up
  mode: TRenderMode; // 'poster' within a few hundred ms on the poster path
  start(): void; // presses Start and Go; with ?test the lights take 0.2 s
  seek(metres: number, speedKmh?: number): void; // car on the racing line, camera snapped
  setCamera(mode: TCameraMode): void;
  setTier(name: TTierName): void;
  setAssist(mode: TAssistMode): void;
  setSet(ids: readonly string[]): void; // replaces the saved set, for finale and dossier checks
  autopilot(on: boolean): void;
  loseContext(): void;
  restoreContext(): void;
  stats(): IRaceStats;
};

declare global {
  interface Window {
    __race?: TRaceTestHooks;
  }
}
