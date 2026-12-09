// Seams between the /race/ modules. Types only: every import of this file is `import type`.
// The orchestrator alone edits this file; a builder who needs a change asks for it instead of editing.
// Units: metres, seconds, radians and m/s unless a name ends in Ms, Kmh, Deg or 01 (a 0..1 share).
// Track coordinates: s is arc length from the control line in the race direction; d is lateral, positive to the driver's left.
// World frame: three.js, y up, control line at the origin, car forward is -Z, car right is +X.
//
// Version 3, 2026-12-09: the Las Vegas night race (vegas/gdd-v3.md gives the reasons). Changes from version 2.1:
// - A one lap race of 12 cars: the player starts last, 11 rivals ahead, each rival a chapter of the owner's career
//   (IRivalInfo, IChapter). IGame gains field. The simulation adds energy, boost, overtake mode, slipstream, active aero
//   and car to car contact (ICarState).
// - Gone: chips, sparks, trails, boards, the set of 50, medals, corner grades, wall kisses, ghosts, the finale and the
//   Cruise mode. TAssistMode is 'assisted' or 'pro'.
// - HUD: a timing tower, one message slot, one chapter card, a speed and energy cluster (IHudSnapshot, IUiSnapshot).
// - Debrief: IDebriefView replaces ISummaryView; the HUD renders it into #race-debrief, a page section below the race.
// - Board: IBoardClient for the global leaderboard with Google sign in; status 'off' until the server is configured.
// - Camera: ICameraRig.setIntro(t01) for the scroll driven dive from the hero framing to the chase camera.
// - Rivals: IRivalViews draws the 11 rival cars and their tags; the tier names how close a rival must be for the near mesh.

import type { Object3D, PerspectiveCamera, Quaternion, Scene, Vector3, WebGLRenderer } from 'three';

// Shared names

export type TTierName = 'high' | 'medium' | 'low';
export type TQuality = TTierName | 'auto';
export type TCameraMode = 'chase' | 'tcam' | 'cockpit';
export type TCameraShot = 'intro' | 'race' | 'finish';
export type TAssistMode = 'assisted' | 'pro'; // assisted: the car brakes for corners; pro: the visitor brakes
export type TPhase = 'intro' | 'grid' | 'lights' | 'running' | 'paused' | 'finish' | 'summary';
export type TPauseReason = 'menu' | 'hidden' | 'dossier' | 'lost';
export type TRenderMode = 'loading' | '3d' | 'poster';
export type TNotice = 'no-webgl2' | 'software' | 'crashed' | 'lost' | 'slow' | 'stale' | 'load-error';
export type TSectorIndex = 0 | 1 | 2;
export type TSectorState = 'none' | 'live' | 'purple' | 'green' | 'yellow';
export type TInputSource = 'wheel' | 'press' | 'pointer' | 'touch' | 'keys' | 'pad' | 'auto'; // press: primary mouse button held on the stage
export type TDevice = 'desktop' | 'touch';
export type TSide = 'left' | 'right';
export type TPanelSignal = 'none' | 'green' | 'purple';
export type TCelebration = 'none' | 'full' | 'short' | 'done';
/** 0 is the player's car, i + 1 is rival i. */
export type TCarId = number;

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

// Track, owned by the track builder

/** Ids of track/data.ts SECTIONS, for example 'boulevard'. */
export type TSectionId = string;

/** One visual section; from may exceed to when the section wraps past s 0. */
export interface ITrackSection {
  readonly id: TSectionId;
  readonly from: number;
  readonly to: number;
}

/** Timing sector; index 0 starts at the control line. */
export interface ISector {
  readonly index: TSectorIndex;
  readonly name: string; // on screen: 'Sector 1'
  readonly from: number;
  readonly to: number;
}

/** A corner from the circuit's corner table. Zones may wrap past s 0: compare with ITrack.delta. */
export interface ICorner {
  readonly id: string; // 't1', never rendered
  readonly label: string; // on screen with its turn number, 'T14'
  readonly name: string; // on screen short name, 'T14' or a generic common name
  readonly turns: readonly number[]; // official turn numbers, [14, 15, 16] for a chicane
  readonly markerS: number; // where the corner begins
  readonly apexS: number | null;
  readonly apexKmh: number | null; // reference apex speed
  readonly brakeS: number | null; // braking point, null when lift only or flat
  readonly zoneFrom: number; // braking zone start: brakeS, or markerS minus 60; a pass completed in [zoneFrom, zoneTo] is late
  readonly zoneTo: number; // apexS plus 40
  readonly sector: TSectorIndex;
}

/** A straight where active aero opens; overtake zones also arm overtake mode at their detection point. */
export interface IStraight {
  readonly id: string;
  readonly from: number; // the aero opens past this s
  readonly to: number; // and closes before this s (the braking point of the next corner)
  readonly overtake: boolean; // an overtake mode zone: detection at from
  readonly name: string; // on screen: 'the boulevard'
}

/** Per metre tables, index i covers s in [i, i + 1); read with linear interpolation. */
export interface ITrackTables {
  readonly count: number; // ceil(length)
  readonly x: Float32Array; // centreline world x
  readonly y: Float32Array; // road surface height
  readonly z: Float32Array; // centreline world z
  readonly heading: Float32Array; // yaw that turns -Z onto the tangent: atan2(-tx, -tz)
  readonly curvature: Float32Array; // 1/m of the centreline, positive when the road turns left
  readonly grade: Float32Array; // rise over run
  readonly edgeLeft: Float32Array; // half width to the painted left edge line
  readonly edgeRight: Float32Array; // half width to the painted right edge line
  readonly wallLeft: Float32Array; // half width to the left barrier face
  readonly wallRight: Float32Array; // half width to the right barrier face
  readonly kerbLeft: Uint8Array; // 1 where a kerb lies inside the left edge line
  readonly kerbRight: Uint8Array; // 1 where a kerb lies inside the right edge line
  readonly line: Float32Array; // racing line lateral offset d
  readonly grip: Float32Array; // per corner grip scale, 1 on straights, 0.7 to 1.6 in corners
  readonly straight: Uint8Array; // 1 inside an IStraight's [from, to): active aero may open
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

/** s is not metres of centreline: convert with toWorld, never assume they match. */
export interface ITrack {
  readonly length: number;
  readonly tables: ITrackTables;
  readonly sectors: readonly [ISector, ISector, ISector];
  readonly corners: readonly ICorner[]; // lap order
  readonly sections: readonly ITrackSection[]; // lap order
  readonly straights: readonly IStraight[]; // lap order
  readonly grid: readonly number[]; // s of the 12 grid slots, pole first; slot i is on the left when i is even
  readonly gridD: readonly number[]; // d of the 12 grid slots
  wrap(s: number): number; // into [0, length)
  delta(from: number, to: number): number; // signed shortest distance along s, in (-length/2, length/2]
  sample(s: number, out: ITrackSample): ITrackSample; // never allocates
  toWorld(s: number, d: number, out: Vector3): Vector3; // road surface point at (s, d)
  project(p: Vector3, hintS: number, out: ITrackCoord): ITrackCoord; // searches 25 m around hintS
  cornerAt(s: number): ICorner | null; // corner whose braking zone holds s
  nextCorner(s: number): ICorner; // first corner whose marker lies ahead of s
}

export type TCreateTrack = () => ITrack;

// Car state, written only by the simulation; the player's car and every rival share it

/** What the views draw; part of every snapshot. */
export interface ICarPose {
  readonly position: Vector3; // car origin: ground level, car centreline, mid wheelbase
  readonly quaternion: Quaternion; // forward -Z, up +Y
  steer: number; // road wheel angle, positive turns left, at most 22 degrees
  readonly wheelSpin: Float32Array; // 4 rolling angles FL FR RL RR, wrapped to [0, 2π); a step turns less than π, so interpolate the short way
}

/** One fixed step as the views need it: the previous step and the current one are blended per frame. */
export interface ICarSnapshot extends ICarPose {
  s: number;
  d: number;
  speed: number; // along the path
}

export interface ICarState extends ICarSnapshot {
  vd: number; // lateral speed, positive to the left
  yaw: number; // track heading plus slip angle, plus the spin wobble
  accelLong: number; // m/s2, positive when accelerating
  accelLat: number; // m/s2, positive toward the left
  rpm: number; // 4000 to 12000
  gear: number; // 0 neutral on the grid, then 1 to 8
  throttle: number; // applied after assists, 0..1
  brake: number; // applied after assists, 0..1
  charge: number; // throttle reservoir from input, 0..1 (rivals: their throttle)
  slip: number; // grip excess, 0..1
  pushing: boolean;
  onKerb: boolean;
  kerbSide: number; // 1 left, -1 right, 0 none
  wallContact: boolean; // touching a barrier this step
  wallGap: number; // metres between the car's side and the nearer barrier
  trauma: number; // camera shake 0..1, decays 1.2 per second
  distance: number; // metres of s driven since lights out
  energy01: number; // battery for boost, 0..1
  boosting: boolean; // boost deploying this step
  overtakeMode: boolean; // armed at an overtake zone's detection point within 1 s of the car ahead: boost is stronger
  tow01: number; // slipstream from the car ahead, 0..1
  aero01: number; // active aero, 0 corner mode, 1 straight line mode with the wing flaps fully open
  harvesting: boolean; // recovering energy under braking or lift: the rear light blinks
  impact: number; // car to car contact this step: closing speed in m/s, 0 when none
  impactSide: number; // where that contact touched: 1 the left side, -1 the right side, 0 the nose or the tail
  spin01: number; // above 0 while the car spins after a heavy hit, decays to 0; the views add a yaw wobble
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
  nudgeU: number; // taps since the previous step: -1 per tap on the left half, +1 per tap on the right
  push: boolean; // charge at 0.95 or more for the last 1 s
  boost: boolean; // boost held: Shift, E, the touch Boost button, pad button 5
  forward: boolean; // a forward input arrived since the previous step
  steerTouched: boolean; // a steer input arrived since the previous step: Autodrive takeover, end of the first hint
  source: TInputSource; // last device used
}

export interface IInput extends IDisposable {
  readonly device: TDevice; // decides which control copy to show
  readonly lastSource: TInputSource;
  setEnabled(on: boolean): void; // on from Start through running: wheel on root (non passive), pointer and touch on stage; off removes them
  key(key: TDriveKey, down: boolean): void; // from the key router and the touch Boost button; presses are ignored while disabled, releases never are
  sample(out: IInputFrame, dt: number): IInputFrame; // once per fixed step; never allocates
  releaseAll(): void; // on blur, pause, visibility change and lostpointercapture
}

// Keys: one keydown and keyup router on #race in app/mount.tsx. Nothing else in /race/ listens to keys, except React handlers
// in the overlay that handle a key for their own control and call preventDefault (Escape closing a menu).

/** Held drive keys; the router passes them to IInput.key. */
export type TDriveKey = 'throttle' | 'brake' | 'left' | 'right' | 'boost';

/** One shot keys; the router calls the matching IRaceActions method. */
export type TKeyAction = 'go' | 'pause' | 'restart' | 'camera' | 'sound';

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
  readonly ShiftLeft: 'boost';
  readonly ShiftRight: 'boost';
  readonly KeyE: 'boost';
  readonly Enter: 'go';
  readonly Escape: 'pause';
  readonly KeyP: 'pause';
  readonly KeyR: 'restart';
  readonly KeyC: 'camera';
  readonly KeyM: 'sound';
}

/** Look up with `Object.hasOwn(KEYS, e.code) ? KEYS[e.code as TKeyCode] : undefined`; a plain `in` would match 'toString'. */
export type TKeyCode = keyof IKeyRoutes;

// Car views and camera, owned by the car builder

/** Per frame presentation inputs the simulation does not know. */
export interface ICarRigProps {
  sunVisibility: number; // 0..1 key light: the floodlight pool the car sits in (the name stays from the day race)
  skyVisibility: number; // 0..1 ambient light from the sky glow and the city
  tunnel: number; // 0 at this circuit; kept so a covered section could dim the exposure
  camera: TCameraMode; // tcam and cockpit show the steering wheel, chase hides it
  calm: boolean; // halves body motion, steady lights
  effects: boolean; // floor sparks, brake glow and contact sparks; false on the Low tier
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
  update(state: Readonly<ICarState>, props: Readonly<ICarRigProps>, frameDt: number): void; // body motion, wheels, wing flaps, lights, sparks, wheel display
  setTier(tier: ITier): void; // flake strength, live contact shadow, effect share; never compiles
}

/** The 11 rival cars: one shared near mesh and one far mesh, a livery per rival, a number and a chapter tag above each. */
export interface IRivalViews extends IGpuResident {
  readonly root: Object3D;
  jobs(): IBuildJob[]; // meshes, liveries, numbers and tag canvases; tag text waits for ICarDeps.fontsReady
  sync(field: Readonly<IFieldState>, alpha: number): void; // blends prev and current per rival as ICarView.sync does; no allocation
  update(field: Readonly<IFieldState>, props: Readonly<ICarRigProps>, camera: PerspectiveCamera, frameDt: number): void; // wheels, flaps, rear lights, spin wobble, contact sparks, near or far mesh, tag fade
  setTier(tier: ITier): void;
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
  setIntro(t01: number): void; // the hero dive while shot is 'intro': 0 the hero framing (high and wide over the grid at night), 1 the chase position behind the player's car
  snap(): void; // after seek, restart or a cut: rest position, no lag
  resize(width: number, height: number): void; // aspect and portrait framing
  setCalm(on: boolean): void;
}

export interface ICameraRigDeps {
  readonly track: ITrack;
  readonly reducedMotion: boolean;
}

export type TCreateCar = (deps: ICarDeps) => ICarView;
export type TCreateRivals = (deps: ICarDeps, info: readonly IRivalInfo[]) => IRivalViews;
export type TCreateCameraRig = (deps: ICameraRigDeps) => ICameraRig;

// World, owned by the world builder (the road under src/race/world/road is the track builder's)

export interface ILightProbe {
  sun: number; // 0..1 key light at the probe point: the floodlight pools along the circuit
  sky: number; // 0..1 ambient: sky glow and city light
  tunnel: number; // 0 at this circuit
}

export interface IWorld extends IGpuResident {
  readonly scene: Scene; // the only scene, rendered once a frame: backdrop group first with its own far projection, a depth reset quad, then the track world in FogExp2
  jobs(): IBuildJob[]; // nearest the grid first
  update(camera: PerspectiveCamera, pose: Readonly<ICarSnapshot>, timeS: number): void; // visible runs, instance compaction, signs and screens, fountains
  setTier(tier: ITier): void; // density, far plane; never compiles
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

/** One portfolio item inside a chapter, taken word for word from the audited content (content/chips.json). */
export interface IChapterItem {
  readonly id: string; // the chip id it came from, never rendered
  readonly title: string;
  readonly tag: string;
  readonly line: string; // 18 words or fewer
  readonly label: string | null; // provenance: 'Role claim' or 'Measured'
  readonly href: string; // site path, never gated
}

/** A chapter of the owner's career, carried by one rival car. */
export interface IChapter {
  readonly id: string; // stable key in saves and the dossier, never rendered
  readonly title: string; // 'Software Engineer II'
  readonly short: string; // tag above the car and tower name, 14 characters or fewer: 'SE II'
  readonly years: string; // '2022 to now'
  readonly line: string; // one sentence, 18 words or fewer
  readonly items: readonly IChapterItem[]; // 1 to 12
  readonly anchor: string; // id of its section in the dossier, for '#' links
}

export interface IRivalInfo {
  readonly index: number; // 0..10, grid order from the front: rival 0 starts on pole
  readonly number: number; // car number on the nose and the engine cover
  readonly code: string; // three capital letters, shown beside the number: 'NOR'
  readonly chapter: IChapter;
  // sRGB; a colour family of the real grid, never a team's marks. text is the number's colour
  readonly livery: { readonly base: number; readonly accent: number; readonly text: number };
}

export interface IRivalState extends ICarState {
  readonly index: number;
  place: number; // race position 1..12; position is the inherited world position
  progress: number; // metres of race distance covered from the start line, negative on the grid; the order key
  finished: boolean;
  finishMs: number; // NaN until finished
  passed: boolean; // the player has completed a pass on this rival this race; stays true
}

export interface IFieldState {
  readonly info: readonly IRivalInfo[]; // 11, by index
  readonly rivals: readonly IRivalState[]; // 11, by index, never reordered
  readonly prev: readonly ICarSnapshot[]; // the step before, per rival
  readonly order: Uint8Array; // 12 car ids by race position, order[0] leads
  playerProgress: number; // the player's race distance, same scale as IRivalState.progress
  enabled: boolean; // false while tests or the reference race drive alone: rivals are hidden and skip their steps
}

/** localStorage key race:v2, written at the finish and on pagehide. Sound, tier and the crash breadcrumb keep their own keys. */
export interface ISavedRace {
  readonly ms: number; // race time from lights out to the line
  readonly position: number;
  readonly points: number;
  readonly overtakes: number;
  readonly clean: number;
  readonly contacts: number;
  readonly topKmh: number;
  readonly assist: TAssistMode;
  readonly day: string; // local date, YYYY-MM-DD
}

export interface ISaveV2 {
  readonly v: 2;
  readonly races: number; // races finished
  readonly best: ISavedRace | null; // most points, then the faster time; never an Autodrive race
  readonly fastest: ISavedRace | null; // fastest race time; never an Autodrive race
  readonly history: readonly ISavedRace[]; // the last 10, newest first
  readonly chapters: readonly string[]; // chapter ids reached on any race
  readonly bestReactionMs: number | null;
  readonly assist: TAssistMode;
  readonly camera: TCameraMode;
  readonly calm: boolean | null; // null follows prefers-reduced-motion
}

// Game, owned by the game builder

/** The player's car on Pro autopilot, alone, from grid slot 12 to the line after one lap. */
export interface IReferenceRace {
  readonly raceMs: number; // T_R
  readonly sectorsMs: readonly [number, number, number];
  readonly ownerMs: number | null; // Kshitij's race from content/owner-lap.ts, null until recorded
  readonly targetLabel: string; // "Kshitij's race" when ownerMs is set, else 'the reference'
}

export interface IGameState {
  phase: TPhase;
  assist: TAssistMode;
  autodrive: boolean;
  races: number; // races started this session
  raceMs: number; // game time since lights out: stops while paused
  lightsLit: number; // 0..5, -1 after lights out
  readonly sectorMs: Float64Array; // 3 splits this race, NaN until crossed
  points: number;
  position: number; // 1..12
  readonly startPosition: number; // 12
  overtakes: number; // first passes completed this race
  clean: number; // of those, clean
  contacts: number; // car to car contacts the player caused this race
  bestMs: number; // NaN when none
  reactionMs: number; // NaN when not measured
}

/** Events: one preallocated object per type, mutated then emitted. Listeners read it at once and never keep it. */
export type TGameEvent =
  | { readonly type: 'light'; lit: number } // lamps lit, 1..5
  | { readonly type: 'go'; reactionMs: number } // NaN when the start was revved or the reaction was under 100 ms
  | { readonly type: 'launch'; perfect: boolean }
  | { readonly type: 'overtake'; rival: number; position: number; clean: boolean; late: boolean; tow: boolean; points: number; fresh: boolean } // fresh: the chapter is new to this visitor
  | { readonly type: 'lost'; rival: number; position: number } // a rival completed a pass on the player
  | { readonly type: 'bump'; rival: number; impact: number; fault: boolean } // car to car, closing speed m/s
  | { readonly type: 'boost'; on: boolean; overtake: boolean }
  | { readonly type: 'tow'; on: boolean }
  | { readonly type: 'contact'; impact: number } // barrier, normal impact speed
  | { readonly type: 'scrape' } // a barrier scrape started
  | { readonly type: 'sector'; index: TSectorIndex; timeMs: number; state: TSectorState }
  | { readonly type: 'finish'; timeMs: number; position: number; points: number; best: boolean; autodrive: boolean }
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
  raceMs: number;
  position: number;
  points: number;
  overtakes: number;
  contacts: number;
  energy01: number;
  tow01: number;
  aero01: number;
}

export interface IGameDeps {
  readonly track: ITrack;
  readonly root: HTMLElement; // #race: the wheel listener and keyboard focus
  readonly stage: HTMLElement; // #race-stage: pointer, press and touch listeners, touch-action none while racing
  readonly hud: IStore<IHudSnapshot>;
  readonly ui: IStore<IUiSnapshot>;
  readonly reducedMotion: boolean;
  readonly fontsReady: Promise<void>;
}

export interface IGame extends IDisposable {
  readonly state: Readonly<IGameState>;
  readonly car: Readonly<ICarState>;
  readonly prev: Readonly<ICarSnapshot>; // the step before car
  readonly field: Readonly<IFieldState>;
  readonly reference: Readonly<IReferenceRace>;
  readonly input: IInput; // the key router feeds drive keys here
  readonly view: Object3D; // the game's own 3D bits (chequered flag confetti at the finish); mount adds it to world.scene
  jobs(): IBuildJob[]; // reference race, rival pace calibration
  step(dt: number): void; // one fixed step: input, assists, every car's handling, contacts, rules
  frame(camera: PerspectiveCamera, frameDt: number): void;
  publishHud(): void; // 10 Hz, rounded values into the hud store; expires messages and cards on game time
  audioFrame(out: IAudioFrame): IAudioFrame; // fills everything except enclosed
  on<K extends TGameEventType>(type: K, listener: (event: Readonly<TGameEventOf<K>>) => void): () => void;
  enter(): void; // Start pressed: grid phase, start card, input armed
  go(): void; // start the lights; any forward input on the grid does the same
  pause(reason: TPauseReason): void;
  resume(): void; // 0.8 s ready beat, then running
  restart(): void; // the grid again with quick lights
  endCelebration(): void; // mount's finish timeline reached its end state: phase summary, ui.debrief filled
  setCalibrating(on: boolean): void; // the governor is measuring on the grid: lights out waits for it, by at most 1.0 s
  setAssist(mode: TAssistMode): void; // honoured on the grid, in pause and in the summary
  setAutodrive(on: boolean): void; // the rivals' driver steers the player's car, overtakes included; earns no board entry
  setCalm(on: boolean): void;
  setEffects(share: number): void; // particle share from the tier, 0..1
  setField(on: boolean): void; // tests: race with or without the rivals
  clearProgress(): void;
  seek(s: number, speedKmh: number): void; // tests: the player's car on the racing line at s, rivals placed ahead in grid order
  result(): IRaceResult | null; // the last finished race as the board client submits it, null before a finish
  stats(out: IGameStats): IGameStats;
}

export type TCreateGame = (deps: IGameDeps) => IGame;

// Stores and view models, rendered by the HUD builder. The HUD writes to no store: menus and focus are React state.

export interface IStore<T> {
  get(): T; // the same object until something changes
  subscribe(listener: () => void): () => void;
  set(patch: Partial<T>): void; // shallow compare; a new snapshot only when a value changed
}

/** A row of the timing tower: the car ahead or behind the player. */
export interface ITowerRow {
  readonly car: TCarId;
  readonly number: number;
  readonly code: string;
  readonly short: string; // the chapter's short name
  readonly colour: number; // livery base, sRGB
  readonly gap: string; // '+0.8' ahead, '−1.2' behind (true minus sign), one decimal
}

/** Written only by the game, at 10 Hz with rounded values, so most publishes change nothing. */
export interface IHudSnapshot {
  readonly speedKmh: number; // whole km/h
  readonly gear: number; // 0 shows N
  readonly raceMs: number; // floored to 100 ms while running, exact at the finish
  readonly bestMs: number | null;
  readonly position: number; // 1..12
  readonly fieldSize: number; // 12, or 1 without the field
  readonly ahead: ITowerRow | null; // null when leading
  readonly behind: ITowerRow | null; // null when last
  readonly energy01: number; // steps of 0.02
  readonly boosting: boolean;
  readonly overtakeReady: boolean; // overtake mode armed and the battery above 0.1
  readonly towing: boolean; // slipstream above 0.3
  readonly aeroOpen: boolean; // straight line mode open
  readonly sector: TSectorIndex;
  readonly sectorStates: readonly [TSectorState, TSectorState, TSectorState];
  readonly progress: number; // player s / length in steps of 0.001
  readonly points: number;
}

/** The one message slot: a pass, a lost place, contact, boost or slipstream. 4 words or fewer. */
export interface IMessage {
  readonly id: number;
  readonly text: string; // 'Overtake · +150'
  readonly kind: 'overtake' | 'lost' | 'contact' | 'boost' | 'tow' | 'sector' | 'info';
  readonly ms: number; // display time, at least 1,000
}

/** Shown once per chapter per race when the player passes its car; one at a time, newer replaces older. */
export interface IChapterCard {
  readonly id: number;
  readonly position: string; // the place just taken, 'P7'
  readonly number: number;
  readonly code: string;
  readonly colour: number;
  readonly title: string;
  readonly years: string;
  readonly line: string;
  readonly items: readonly string[]; // up to 3 item titles
  readonly anchor: string; // dossier section id
  readonly fresh: boolean; // first time this visitor reached it: the card says 'New chapter'
  readonly ms: number; // clamp(words / 3 + 1.5, 3.5, 6) seconds
}

export interface ISectorTile {
  readonly name: string;
  readonly split: string;
  readonly state: TSectorState;
  readonly letter: 'P' | 'G' | 'Y' | '';
}

export interface IDebriefOvertake {
  readonly rival: string; // chapter short name
  readonly number: number;
  readonly code: string;
  readonly colour: number;
  readonly where: string; // corner label or straight name: 'T14', 'the boulevard'
  readonly at: string; // race time, '1:02.4'
  readonly clean: boolean;
  readonly late: boolean;
  readonly tow: boolean;
  readonly points: number;
}

export interface IDebriefLine {
  readonly label: string; // 'Finished P4', '6 overtakes', '5 clean'
  readonly points: number;
}

export interface IDebriefChapter {
  readonly title: string;
  readonly years: string;
  readonly reached: boolean; // passed on this race
  readonly anchor: string;
}

/** One row of the final classification, all 12 cars by finishing position. */
export interface IDebriefRow {
  readonly position: number;
  readonly car: TCarId;
  readonly number: number; // the player's row shows the player's car number
  readonly code: string; // '' for the player
  readonly short: string; // chapter short name, 'You' for the player
  readonly colour: number; // livery base, sRGB
  readonly gap: string; // to the winner: '+3.412', '' for the winner
  readonly passed: boolean; // the player passed this rival on this race
  readonly anchor: string | null; // dossier section, null for the player
  readonly you: boolean;
}

/** Built once after load; north up, fitted into a unit box with 4 percent margins. */
export interface IMinimapData {
  readonly points: Float32Array; // x, y pairs, one per 20 m of s
  readonly sectorStarts: readonly [number, number, number]; // point indices
  readonly marks: readonly { readonly x: number; readonly y: number; readonly kind: 'overtake' | 'lost' | 'bump' }[]; // this race
}

export interface IDebriefView {
  readonly id: number;
  readonly title: string; // 'P4 of 12'
  readonly position: number;
  readonly fieldSize: number;
  readonly gained: number; // places gained from the start
  readonly raceTime: string; // '1:52.318'
  readonly gap: string | null; // to the winner, '+3.412', null when the player won
  readonly isBest: boolean;
  readonly bestTime: string | null;
  readonly points: number;
  readonly pointsLines: readonly IDebriefLine[];
  readonly overtakes: readonly IDebriefOvertake[];
  readonly positions: readonly number[]; // the player's position every 100 m of race distance, for the chart
  readonly sectors: readonly [ISectorTile, ISectorTile, ISectorTile];
  readonly topKmh: number;
  readonly avgKmh: number;
  readonly reaction: string | null; // '0.214 s'
  readonly contacts: number;
  readonly towS: number; // seconds in slipstream
  readonly boostS: number; // seconds of boost
  readonly chapters: readonly IDebriefChapter[]; // all 11, from the back of the grid to the front
  readonly classification: readonly IDebriefRow[]; // all 12 by finishing position, rivals' times extrapolated
  readonly map: IMinimapData;
  readonly nextGoal: string | null; // exactly one honest goal
  readonly realRace: readonly string[]; // 'The 2026 race': the facts of the real one, and the player's margin after a win
  readonly share: string; // plain text for Copy result
  readonly autodrive: boolean;
  readonly devOwnerRace: string | null; // JSON of this race; development builds with ?record only
}

// The global board, owned by the api builder (src/race/net and /api/race). The HUD renders IBoardView only.

export type TBoardScope = 'week' | 'all';
export type TBoardStatus = 'off' | 'signed-out' | 'loading' | 'ready' | 'error';

export interface IBoardRow {
  readonly rank: number;
  readonly name: string;
  readonly points: number;
  readonly time: string; // race time, '1:52.318'
  readonly position: number;
  readonly you: boolean;
}

export interface IBoardView {
  readonly status: TBoardStatus; // off: the server is not configured, only this device's races show
  readonly scope: TBoardScope;
  readonly rows: readonly IBoardRow[]; // top 20
  readonly me: IBoardRow | null; // your best row when outside the top 20
  readonly account: string | null; // display name when signed in
  readonly local: readonly IBoardRow[]; // this device's races, best first; always filled after a finish
  readonly note: string | null; // 'Saved to the board', 'Sign in to post this race'
}

/** What the board receives for one finished race. */
export interface IRaceResult {
  readonly v: 1;
  readonly raceMs: number;
  readonly position: number;
  readonly points: number;
  readonly overtakes: number;
  readonly clean: number;
  readonly contacts: number;
  readonly topKmh: number;
  readonly reactionMs: number | null;
  readonly assist: TAssistMode;
  readonly autodrive: boolean; // never posted; the client drops it
  readonly trace: string; // base64 of Uint16 race distance in metres at every whole second, for the server's plausibility check
  readonly build: string; // the game build id, so the server can refuse stale clients
}

export interface IBoardClient extends IDisposable {
  readonly enabled: boolean; // the server said sign in and storage are configured
  ready(): Promise<boolean>; // resolves enabled once the config request settles; false on any failure
  account(): { readonly name: string } | null;
  mountSignIn(container: HTMLElement | null): void; // renders the Google button into the HUD's slot; null removes it
  signOut(): void;
  rename(name: string): Promise<boolean>;
  submit(result: Readonly<IRaceResult>): Promise<{ readonly rank: number; readonly best: boolean } | null>;
  top(scope: TBoardScope): Promise<{ readonly rows: readonly IBoardRow[]; readonly me: IBoardRow | null }>;
  onChange(listener: () => void): () => void; // sign in, sign out, rename
}

export type TCreateBoardClient = () => IBoardClient;

/** Each field has one writer, named after it. Timed items (message, chapter card, hint, launch) expire on game time. */
export interface IUiSnapshot {
  readonly mode: TRenderMode; // integration
  readonly notice: TNotice | null; // integration
  readonly loading01: number; // integration
  readonly intro01: number; // integration: the hero dive, 0 at the top of the page, 1 when the chase camera is reached
  readonly phase: TPhase; // game
  readonly pauseReason: TPauseReason | null; // game
  readonly device: TDevice; // game, from IInput
  readonly lastSource: TInputSource; // game
  readonly races: number; // game: races started this session
  readonly lights: number; // game: lamps lit 0..5, -1 when out or hidden
  readonly assist: TAssistMode; // game
  readonly autodrive: boolean; // game
  readonly camera: TCameraMode; // integration
  readonly sound: boolean; // integration
  readonly reducedMotion: boolean; // integration
  readonly calm: boolean; // game
  readonly quality: TQuality; // integration
  readonly tier: TTierName; // integration
  readonly celebration: TCelebration; // integration: the finish timeline; 'done' shows every part at once
  readonly hint: string | null; // game: one hint slot (controls, boost, stopped)
  readonly launch: string | null; // game: 'Perfect launch' or the reaction line, for 2 s after lights out
  readonly message: IMessage | null; // game
  readonly chapter: IChapterCard | null; // game
  readonly debrief: IDebriefView | null; // game
  readonly board: IBoardView; // integration, from IBoardClient and the save
  readonly announce: string; // game: latest polite announcement (passes, lights, the result)
}

/** Everything the overlay and the key router can ask for; implemented in app/mount.tsx. */
export interface IRaceActions {
  start(): void; // Start the race: the dive completes, then the grid
  go(): void; // Go on the start card, Enter on the grid
  pause(): void;
  resume(): void;
  togglePause(): void; // Escape and P when no overlay control handled them
  restart(): void; // R, Race again
  openDossier(): void; // pauses, releases scroll, scrolls to the dossier
  openChapter(anchor: string): void; // a chapter card or debrief link: pauses while racing, then scrolls to that dossier section
  backToLap(): void;
  setAssist(mode: TAssistMode): void;
  setAutodrive(on: boolean): void;
  setCamera(mode: TCameraMode): void;
  cycleCamera(): void; // C
  setSound(on: boolean): void; // call inside the click or key handler: it unlocks audio
  toggleSound(): void; // M, inside the keydown handler
  setCalm(on: boolean): void;
  setQuality(choice: TQuality): void;
  clearProgress(): void;
  boost(down: boolean): void; // the touch Boost button
  skipCelebration(): void; // honoured only for a press that began 400 ms or more after the finish
  setBoardScope(scope: TBoardScope): void;
  mountSignIn(container: HTMLElement | null): void; // the HUD hands its sign in slot to the board client
  signOut(): void;
  rename(name: string): void;
  copyEmail(): void;
  copyResult(): void; // IDebriefView.share to the clipboard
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
  | 'perfect'
  | 'overtake'
  | 'lost'
  | 'bump'
  | 'boost'
  | 'tow'
  | 'contact'
  | 'scrape'
  | 'sector'
  | 'best'
  | 'finish'
  | 'win'
  | 'shift'
  | 'ui';

export interface IAudioFrame {
  rpm01: number; // (rpm - 4000) / 8000
  throttle: number;
  speed01: number; // speed / 95
  slip01: number;
  kerb: boolean;
  enclosed: boolean; // set by the loop from ILightProbe.tunnel; false at this circuit
  boost01: number; // 1 while boosting, eases off over 0.3 s
  near01: number; // the closest rival within 30 m: 1 alongside, 0 at 30 m or beyond
}

export interface IAudio extends IDisposable {
  readonly enabled: boolean;
  enable(): void; // inside a click, tap or key handler: creates or resumes the AudioContext there
  disable(): void;
  update(frame: Readonly<IAudioFrame>): void; // at most 30 times a second, setTargetAtTime ramps
  cue(cue: TCue, strength?: number): void; // strength 0..1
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
  readonly particles: number; // share of spark and confetti particles drawn
  readonly shadowMapSize: 512 | 1024 | 2048;
  readonly shadowBox: number; // half size of the car's key light shadow box
  readonly contactShadow: 'live' | 'baked';
  readonly density: number; // share of building instances drawn
  readonly far: number; // camera far for the track world; city instances fade out with a dither over the last 60 m
  readonly rivalNearM: number; // rivals closer than this draw the near mesh: 70 high, 45 medium, 25 low
}

/** Fixed at load from the first tier; never changed by the governor. */
export interface ILoadQuality {
  readonly envSize: 128 | 256; // PMREM size
  readonly backgroundSize: 256 | 512;
  readonly maxTexture: 1024 | 2048; // world, sign and label textures; the livery atlas and the road shade data texture are exempt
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

export interface IFieldStat {
  readonly car: TCarId;
  readonly position: number;
  readonly s: number;
  readonly d: number;
  readonly speedKmh: number;
  readonly progress: number;
}

export type TRaceTestHooks = {
  ready: boolean; // true after compile and warm up
  mode: TRenderMode; // 'poster' within a few hundred ms on the poster path
  start(): void; // presses Start and Go; with ?test the lights take 0.2 s and the dive is skipped
  seek(metres: number, speedKmh?: number): void; // the player's car on the racing line, rivals placed ahead, camera snapped
  setCamera(mode: TCameraMode): void;
  setTier(name: TTierName): void;
  setAssist(mode: TAssistMode): void;
  setField(on: boolean): void;
  setIntro(t01: number): void; // the hero dive at a fixed point, for screenshots
  autopilot(on: boolean): void; // Autodrive
  field(): readonly IFieldStat[]; // all 12 cars, player first
  loseContext(): void;
  restoreContext(): void;
  stats(): IRaceStats;
};

declare global {
  interface Window {
    __race?: TRaceTestHooks;
  }
}
