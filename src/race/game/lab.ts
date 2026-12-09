// The game builder's lab (?lab=game): createTrack and createGame driving with real input on the stage, seen from above,
// with every hud field and the game's ui fields printed beside it and the game's own meshes in a chase view. It fills
// window.__race, and window.__gameLab adds what the checks need: run() steps the game at once (heap samples), the weave
// steers through the chips with synthetic pointer moves, and laps() drives whole laps and logs what each one collected.
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  HemisphereLight,
  type InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { IGame, IUiSnapshot, TAssistMode, TDriveKey, TGhostChoice } from '../contracts';
import { BOARDS, CHIPS, TRAILS } from '../content';
import { runJobs } from '../engine/jobs';
import { steerBandPx } from '../input';
import { BLEND_S, TAKEOVER_S } from '../sim/driver';
import { STEP_S } from '../sim/lap';
import { createLine, type ILinePoint } from '../sim/line';
import { REACH_MARGIN } from '../sim/vehicle';
import { hud, ui } from '../store';
import { installTestHooks, restStats } from '../testing';
import { createTrack } from '../track';
import { createGame } from '.';
import { createLayout } from './layout';
import { createReference } from './reference';
import { measureTuning, type ITuneRow } from './tune';

const PANEL_W = 420;
const INSET_W = 520;
const INSET_H = 292;
const OVERVIEW_PX = 190;
const MAX_STEPS = 12;
const PUBLISH_MS = 100;
const STEPS_PER_PUBLISH = 12; // 10 Hz at 120 steps a second
const WEAVE_OFF_LINE_M = 40; // how far ahead the weave looks for slalom and fork chips
const WEAVE_LINE_M = 50; // and for chips on the line, while its last pointer move still steers
const WEAVE_HOLD_MS = (TAKEOVER_S + BLEND_S) * 1000;
const DRAW_EVERY_M = 2;
const LAP_CAP_S = 400;
const FINISH_HOLD_MS = 2000; // stands in for mount's finish timeline
const ZOOMS = [1, 2, 3, 4, 6, 9];
const GHOSTS: readonly TGhostChoice[] = ['off', 'best', 'owner'];
const ASSISTS: Readonly<Record<string, TAssistMode>> = { Digit1: 'cruise', Digit2: 'assisted', Digit3: 'pro' };
const DRIVE_KEYS: Readonly<Record<string, TDriveKey>> = {
  ArrowUp: 'throttle',
  KeyW: 'throttle',
  Space: 'throttle',
  ArrowDown: 'brake',
  KeyS: 'brake',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
};
const GAME_UI: readonly (keyof IUiSnapshot)[] = [
  'phase', 'pauseReason', 'lap', 'lights', 'assist', 'autodrive', 'ghost', 'ghostOwnerReady', 'calm', 'device', 'lastSource',
  'hint', 'launch', 'toasts', 'radio', 'sectorCard', 'announce', 'finale', 'summary',
];
const HELP =
  'Enter: start, then lights. Scroll or hold the button: throttle. Mouse: steer. 1 2 3: assist. 0: autodrive. ' +
  'V: weave. P: pause. R: restart. G: ghost. E: summary. F: finale. X: clear progress. Minus, plus: zoom.';

interface ILapLog {
  readonly lap: number;
  readonly ms: number;
  readonly medal: string;
  readonly assist: TAssistMode;
  readonly autodrive: boolean;
  readonly chips: number;
  readonly line: number;
  readonly slalom: number;
  readonly fork: number;
  readonly set: number;
  readonly sparks: string;
  readonly tools: number;
  readonly score: number;
  readonly missed: readonly string[]; // chips this lap could still have taken
}

interface IGameLab {
  /** Steps the game at once for this many game seconds, publishing at 10 Hz when asked; returns the steps taken. */
  run(seconds: number, publish: boolean): number;
  /** Drives this many laps from wherever the game is, restarting after each finish. */
  laps(count: number): readonly ILapLog[];
  weave(on: boolean): void;
  counters(): Readonly<typeof counters>;
  tune(): ITuneRow[];
  readonly log: readonly ILapLog[];
  readonly game: IGame;
}

declare global {
  interface Window {
    __gameLab?: IGameLab;
  }
}

const counters = { publishes: 0, hudPatches: 0, uiPatches: 0, mostHud: 0, mostUi: 0, hudOutside: 0, steps: 0 };

export default async (stage: HTMLElement) => {
  const root = document.getElementById('race') ?? stage;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hooks = installTestHooks('3d');
  const track = createTrack();
  const { tables } = track;
  const game = createGame({ track, root, stage, hud, ui, reducedMotion, fontsReady: document.fonts.ready.then(() => undefined) });
  const { state, car } = game;
  const t0 = performance.now();
  await runJobs(game.jobs(), 8, () => {});
  console.info(`[game lab] jobs ${(performance.now() - t0).toFixed(0)} ms, T_A ${(game.reference.lapMs / 1000).toFixed(2)} s`);

  // the weave aims at each chip's lateral offset, so it needs the same layout the game placed
  const line = createLine(track);
  const reference = createReference(track, line);
  while (!reference.slice());
  const layout = createLayout(track, line, CHIPS, TRAILS, reference.atMs, reference.lapMs);
  const linePoint: ILinePoint = { s: 0, d: 0, slope: 0, bend: 0 };
  const byS = CHIPS.map((_, i) => i).sort((a, b) => CHIPS[a].s - CHIPS[b].s);
  const partner = CHIPS.map((chip, i) => (chip.fork === null ? -1 : CHIPS.findIndex((other, j) => j !== i && other.fork === chip.fork)));
  const takeable = (i: number) => state.collected[i] === 0 && (partner[i] < 0 || state.collected[partner[i]] === 0);

  // stores: count patches, and those outside publishHud
  let publishing = false;
  hud.subscribe(() => {
    counters.hudPatches++;
    if (!publishing) counters.hudOutside++;
  });
  ui.subscribe(() => counters.uiPatches++);
  const publish = () => {
    const hudBefore = counters.hudPatches;
    const uiBefore = counters.uiPatches;
    publishing = true;
    game.publishHud();
    publishing = false;
    counters.publishes++;
    counters.mostHud = Math.max(counters.mostHud, counters.hudPatches - hudBefore);
    counters.mostUi = Math.max(counters.mostUi, counters.uiPatches - uiBefore);
  };

  // laps
  const log: ILapLog[] = [];
  let finishedAt = -1;
  game.on('finish', ({ timeMs, medal, autodrive }) => {
    const count = (placement: string) => CHIPS.filter((chip, i) => chip.placement === placement && state.collected[i] === 1).length;
    log.push({
      lap: state.lap,
      ms: Math.round(timeMs),
      medal,
      assist: state.assist,
      autodrive,
      chips: state.chips,
      line: count('line'),
      slalom: count('slalom'),
      fork: count('fork'),
      set: state.set.reduce((n, v) => n + v, 0),
      sparks: `${state.sparks} of ${state.sparksTotal}`,
      tools: state.tools,
      score: state.score,
      missed: byS.filter(takeable).map((i) => CHIPS[i].id),
    });
    finishedAt = performance.now();
  });

  // the weave: synthetic pointer moves through the real input, toward the next chip this lap can still take. On
  // Autodrive it lets go once its last move stops steering and nothing off the line is near: Autodrive drives the line best
  let weaving = false;
  let weaveX = NaN;
  let sentLap = -1;
  let sentMs = 0;
  // of a fork, the side the set still lacks, else left on odd laps and right on even ones
  const offLine = (i: number) => {
    const chip = CHIPS[i];
    if (chip.fork === null) return chip.placement !== 'line';
    const other = partner[i];
    return state.set[i] !== state.set[other] ? state.set[i] === 0 : chip.side === (state.lap % 2 === 1 ? 'left' : 'right');
  };
  const onLine = (i: number) => CHIPS[i].placement === 'line';
  /** The offset of the nearest chip within metres ahead that this lap can still take and wanted accepts, else NaN. */
  const nearestChip = (metres: number, wanted: (i: number) => boolean) => {
    let target = NaN;
    let nearest = Infinity;
    for (const i of byS) {
      const ahead = track.delta(car.s, CHIPS[i].s);
      if (ahead < -1 || ahead > metres || ahead >= nearest || !takeable(i) || !wanted(i)) continue;
      nearest = ahead;
      target = layout.chipD[i];
    }
    return target;
  };
  const weave = () => {
    if (state.assist === 'cruise' || state.phase !== 'running') return;
    let target = nearestChip(WEAVE_OFF_LINE_M, offLine);
    if (Number.isNaN(target)) {
      const steering = state.lap === sentLap && state.lapMs - sentMs < WEAVE_HOLD_MS;
      if (state.autodrive && !steering) {
        weaveX = NaN;
        return;
      }
      target = nearestChip(WEAVE_LINE_M, onLine);
    }
    if (Number.isNaN(target)) {
      linePoint.s = car.s;
      target = line.sample(linePoint).d;
    }
    const cell = Math.min(tables.count - 1, Math.floor(car.s));
    const reach = (target >= 0 ? tables.wallLeft[cell] : tables.wallRight[cell]) - REACH_MARGIN;
    const u = Math.max(-1, Math.min(1, -target / reach));
    const x = innerWidth / 2 + (u * steerBandPx(innerWidth)) / 2;
    if (Math.abs(x - weaveX) < 0.5) return;
    weaveX = x;
    sentLap = state.lap;
    sentMs = state.lapMs;
    stage.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: innerHeight * 0.6, pointerType: 'mouse', bubbles: true }));
  };

  const run = (seconds: number, publishToo: boolean, untilFinish = false) => {
    const steps = Math.round(seconds / STEP_S);
    const laps = log.length;
    let k = 0;
    for (; k < steps; k++) {
      if (weaving) weave();
      game.step(STEP_S);
      if (publishToo && k % STEPS_PER_PUBLISH === STEPS_PER_PUBLISH - 1) publish();
      if (untilFinish && log.length > laps) break;
    }
    counters.steps += k;
    return k;
  };

  const startOrGo = () => {
    if (state.phase === 'intro') game.enter();
    game.go();
  };

  // the chase view: the game's meshes over a plain road ribbon
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.setSize(INSET_W, INSET_H);
  Object.assign(renderer.domElement.style, { position: 'absolute', left: '12px', bottom: '12px', border: '1px solid #33415c', borderRadius: '6px' });
  const scene = new Scene();
  scene.background = new Color(0x9db4cc);
  const sun = new DirectionalLight(0xffffff, 1.6);
  sun.position.set(300, 600, 200);
  scene.add(new HemisphereLight(0xe6eeff, 0x40382a, 1.3), sun, game.view);
  const ribbon = (left: (cell: number) => number, right: (cell: number) => number, lift: number, color: number) => {
    const rows = Math.ceil(track.length / 2) + 1;
    const position = new Float32Array(rows * 6);
    const p = new Vector3();
    for (let k = 0; k < rows; k++) {
      const s = Math.min(track.length - 0.01, k * 2);
      const cell = Math.min(tables.count - 1, Math.floor(s));
      track.toWorld(s, left(cell), p);
      position.set([p.x, p.y + lift, p.z], k * 6);
      track.toWorld(s, -right(cell), p);
      position.set([p.x, p.y + lift, p.z], k * 6 + 3);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setIndex(Array.from({ length: rows - 1 }, (_, k) => [k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2]).flat());
    geometry.computeVertexNormals();
    const mesh = new Mesh(geometry, new MeshStandardMaterial({ color, roughness: 0.95, side: DoubleSide }));
    scene.add(mesh);
  };
  ribbon((c) => tables.wallLeft[c] + 12, (c) => tables.wallRight[c] + 12, -0.3, 0x6f6c5e);
  ribbon((c) => tables.edgeLeft[c], (c) => tables.edgeRight[c], 0.02, 0x45484f);
  const carBox = new Mesh(new BoxGeometry(1.9, 0.9, 5.4).translate(0, 0.45, 0), new MeshStandardMaterial({ color: 0xc8202a }));
  const ghostBox = new Mesh(new BoxGeometry(1.9, 0.9, 5.4).translate(0, 0.45, 0), new MeshStandardMaterial({ color: 0x8fd3ff, transparent: true, opacity: 0.35 }));
  scene.add(carBox, ghostBox);
  const camera = new PerspectiveCamera(55, INSET_W / INSET_H, 0.1, 2000);
  const eye = new Vector3();
  const look = new Vector3();

  // the map from above and the readout
  const map = document.createElement('canvas');
  Object.assign(map.style, { position: 'absolute', left: '0', top: '0' });
  stage.append(map, renderer.domElement);
  const help = document.createElement('div');
  help.textContent = HELP;
  Object.assign(help.style, { position: 'absolute', left: `${OVERVIEW_PX + 24}px`, top: '10px', right: `${PANEL_W + 12}px`, color: '#c9d4e8', font: '12px/1.4 system-ui' });
  stage.append(help);
  const panel = document.createElement('pre');
  Object.assign(panel.style, {
    position: 'fixed', top: '0', right: '0', bottom: '0', width: `${PANEL_W}px`, margin: '0', padding: '10px 12px', overflow: 'hidden',
    zIndex: '11', pointerEvents: 'none', background: '#0a101c', color: '#cfd8e6', font: '11px/1.38 ui-monospace, Menlo, monospace',
    whiteSpace: 'pre-wrap', wordBreak: 'break-word',
  });
  document.body.append(panel);
  const ctx = map.getContext('2d');
  if (!ctx) throw new Error('[game lab] no 2D context');
  let zoom = 3;

  const toScreen = { cx: 0, cz: 0, w: 0, h: 0 };
  const sx = (x: number) => toScreen.w / 2 + (x - toScreen.cx) * ZOOMS[zoom];
  const sy = (z: number) => toScreen.h / 2 + (z - toScreen.cz) * ZOOMS[zoom];
  const p = new Vector3();
  // the whole lap: other parts of the circuit pass close by (the pool beside the pit straight)
  const along = (offset: (cell: number) => number, style: string, width: number) => {
    ctx.beginPath();
    for (let s = 0; s < track.length; s += DRAW_EVERY_M) {
      track.toWorld(s, offset(Math.floor(s)), p);
      if (s === 0) ctx.moveTo(sx(p.x), sy(p.z));
      else ctx.lineTo(sx(p.x), sy(p.z));
    }
    ctx.closePath();
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  const dots = (name: string, color: string, size: number) => {
    const mesh = game.view.getObjectByName(name) as InstancedMesh | undefined;
    if (!mesh) return;
    const matrices = mesh.instanceMatrix.array;
    const alphas = mesh.geometry.getAttribute('instanceAlpha');
    for (let i = 0; i < mesh.count; i++) {
      if (matrices[i * 16 + 15] === 0) continue; // caught: the view zeroes its matrix
      ctx.globalAlpha = alphas ? Math.max(0.25, alphas.getX(i)) : 1;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(sx(matrices[i * 16 + 12]), sy(matrices[i * 16 + 14]), size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };

  const drawMap = () => {
    const w = innerWidth - PANEL_W;
    const h = innerHeight;
    const dpr = Math.min(2, devicePixelRatio);
    if (map.width !== Math.round(w * dpr) || map.height !== Math.round(h * dpr)) {
      map.width = Math.round(w * dpr);
      map.height = Math.round(h * dpr);
      map.style.width = `${w}px`;
      map.style.height = `${h}px`;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#121a26';
    ctx.fillRect(0, 0, w, h);
    Object.assign(toScreen, { cx: car.position.x, cz: car.position.z, w, h: h - INSET_H });
    along((c) => tables.wallLeft[c], '#56627a', 1);
    along((c) => -tables.wallRight[c], '#56627a', 1);
    along((c) => tables.edgeLeft[c], '#d9dee8', 1.5);
    along((c) => -tables.edgeRight[c], '#d9dee8', 1.5);
    along((c) => tables.line[c], 'rgba(80, 220, 190, 0.55)', 1);
    for (const board of BOARDS) {
      const cell = Math.min(tables.count - 1, Math.floor(board.s));
      track.toWorld(board.s, board.side === 'left' ? tables.wallLeft[cell] + 1 : -tables.wallRight[cell] - 1, p);
      ctx.fillStyle = board.fork ? '#F0B44C' : '#9aa6bd';
      ctx.fillRect(sx(p.x) - 4, sy(p.z) - 4, 8, 8);
    }
    dots('sparks', '#ffffff', 1.6);
    dots('red sparks', '#ff3b30', 1.8);
    dots('tool sparks', '#45c4ff', 2.2);
    dots('chips', '#EEF2FA', 4);
    dots('gold chips', '#F0B44C', 4.5);
    if (game.ghost.visible) {
      ctx.fillStyle = '#8fd3ff';
      ctx.beginPath();
      ctx.arc(sx(game.ghost.position.x), sy(game.ghost.position.z), 5, 0, Math.PI * 2);
      ctx.fill();
    }
    // the car: forward is -Z turned by yaw
    const x = sx(car.position.x);
    const y = sy(car.position.z);
    const fx = -Math.sin(car.yaw);
    const fz = -Math.cos(car.yaw);
    ctx.fillStyle = '#ff4d5a';
    ctx.beginPath();
    ctx.moveTo(x + fx * 12, y + fz * 12);
    ctx.lineTo(x - fx * 6 - fz * 6, y - fz * 6 + fx * 6);
    ctx.lineTo(x - fx * 6 + fz * 6, y - fz * 6 - fx * 6);
    ctx.fill();
    overview();
  };

  const overview = () => {
    const data = ui.get().map;
    if (!data) return;
    const o = 12;
    const size = OVERVIEW_PX;
    ctx.fillStyle = 'rgba(10, 16, 28, 0.85)';
    ctx.fillRect(o - 6, o - 6, size + 12, size + 12);
    ctx.beginPath();
    for (let i = 0; i < data.points.length / 2; i++) {
      const x = o + data.points[i * 2] * size;
      const y = o + data.points[i * 2 + 1] * size;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = '#8b97ad';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    for (const chip of data.chips) {
      ctx.fillStyle = state.collected[chip.index] === 1 ? '#3ddc84' : state.set[chip.index] === 1 ? '#5b6b88' : chip.gold ? '#F0B44C' : '#EEF2FA';
      ctx.fillRect(o + chip.x * size - 1.5, o + chip.y * size - 1.5, 3, 3);
    }
    const at = Math.min(data.points.length / 2 - 1, Math.round(car.s / 10));
    ctx.fillStyle = '#ff4d5a';
    ctx.beginPath();
    ctx.arc(o + data.points[at * 2] * size, o + data.points[at * 2 + 1] * size, 4, 0, Math.PI * 2);
    ctx.fill();
  };

  const drawInset = (frameDt: number) => {
    const s = car.s;
    track.toWorld(track.wrap(s - 9), car.d * 0.6, eye);
    eye.y += 3.4;
    track.toWorld(track.wrap(s + 16), car.d * 0.6, look);
    look.y += 0.8;
    camera.position.copy(eye);
    camera.lookAt(look);
    camera.updateMatrixWorld();
    carBox.position.copy(car.position);
    carBox.quaternion.copy(car.quaternion);
    ghostBox.visible = game.ghost.visible;
    ghostBox.position.copy(game.ghost.position);
    ghostBox.quaternion.copy(game.ghost.quaternion);
    game.frame(camera, frameDt);
    renderer.render(scene, camera);
  };

  const show = (value: unknown, limit = 150) => {
    const text = typeof value === 'string' ? value : JSON.stringify(value) ?? 'undefined';
    return text.length > limit ? `${text.slice(0, limit - 3)}...` : text;
  };
  const lapLine = (lap: ILapLog) =>
    `lap ${lap.lap} ${(lap.ms / 1000).toFixed(2)} s ${lap.medal} ${lap.assist}${lap.autodrive ? ' autodrive' : ''}: ` +
    `${lap.chips} chips (line ${lap.line}, slalom ${lap.slalom}, fork ${lap.fork}, missed ${lap.missed.length}), set ${lap.set}, ` +
    `sparks ${lap.sparks}, tools ${lap.tools}`;
  const readout = () => {
    const h = hud.get();
    const u = ui.get();
    const c = counters;
    return [
      `LAB weave ${weaving ? 'on' : 'off'}, zoom ${ZOOMS[zoom]} px/m, fps ${Math.round(fps)}, T_A ${(game.reference.lapMs / 1000).toFixed(2)} s`,
      `publishHud ${c.publishes}: hud patches ${c.hudPatches} (most ${c.mostHud} a publish, ${c.hudOutside} outside), ui patches ${c.uiPatches} (most ${c.mostUi})`,
      `car s ${car.s.toFixed(1)} d ${car.d.toFixed(2)} ${(car.speed * 3.6).toFixed(0)} km/h gear ${car.gear} charge ${car.charge.toFixed(2)} brake ${car.brake.toFixed(2)} slip ${car.slip.toFixed(2)}`,
      '',
      'HUD',
      ...Object.entries(h).map(([key, value]) => `${key.padEnd(15)} ${show(value)}`),
      '',
      'UI, game fields',
      ...GAME_UI.map((key) => `${key.padEnd(15)} ${show(u[key], key === 'summary' ? 420 : 150)}`),
      `${'map'.padEnd(15)} ${u.map ? `${u.map.points.length / 2} points, ${u.map.chips.length} chips` : 'null'}`,
      '',
      'LAPS',
      ...log.map(lapLine),
    ].join('\n');
  };

  // keys: the drive keys as mount's router passes them, and the lab's own
  addEventListener('keydown', (event) => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    const drive = Object.hasOwn(DRIVE_KEYS, event.code) ? DRIVE_KEYS[event.code] : undefined;
    if (drive) {
      event.preventDefault();
      game.input.key(drive, true);
      return;
    }
    const assist = Object.hasOwn(ASSISTS, event.code) ? ASSISTS[event.code] : undefined;
    if (assist) game.setAssist(assist);
    else if (event.code === 'Enter') startOrGo();
    else if (event.code === 'KeyP' || event.code === 'Escape') {
      if (state.phase === 'paused') game.resume();
      else game.pause('menu');
    } else if (event.code === 'KeyR') game.restart();
    else if (event.code === 'KeyG') game.setGhost(GHOSTS[(GHOSTS.indexOf(ui.get().ghost) + 1) % GHOSTS.length]);
    else if (event.code === 'Digit0') game.setAutodrive(!state.autodrive);
    else if (event.code === 'KeyV') weaving = !weaving;
    else if (event.code === 'KeyE') game.endCelebration();
    else if (event.code === 'KeyF') game.finale(state.phase !== 'finale');
    else if (event.code === 'KeyX') game.clearProgress();
    else if (event.code === 'Minus') zoom = Math.max(0, zoom - 1);
    else if (event.code === 'Equal') zoom = Math.min(ZOOMS.length - 1, zoom + 1);
  });
  addEventListener('keyup', (event) => {
    const drive = Object.hasOwn(DRIVE_KEYS, event.code) ? DRIVE_KEYS[event.code] : undefined;
    if (drive) game.input.key(drive, false);
  });
  addEventListener('blur', () => game.input.releaseAll());

  // the loop: fixed steps, publishHud at 10 Hz, then the views
  let last = performance.now();
  let lastPublish = last;
  let carry = 0;
  let fps = 60;
  const frame = (now: number) => {
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    fps += (1 / Math.max(dt, 1e-3) - fps) * 0.05;
    carry += dt;
    let steps = 0;
    while (carry >= STEP_S && steps < MAX_STEPS) {
      if (weaving) weave();
      game.step(STEP_S);
      carry -= STEP_S;
      steps++;
    }
    if (steps === MAX_STEPS) carry = 0;
    counters.steps += steps;
    if (now - lastPublish >= PUBLISH_MS) {
      lastPublish = now;
      publish();
      panel.textContent = readout();
    }
    if (state.phase === 'finish' && finishedAt >= 0 && now - finishedAt > FINISH_HOLD_MS) {
      finishedAt = -1;
      game.endCelebration();
    }
    drawMap();
    drawInset(dt);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  Object.assign(hooks, {
    ready: true,
    start: startOrGo,
    seek: (metres: number, speedKmh = 0) => game.seek(metres, speedKmh),
    setAssist: (mode: TAssistMode) => game.setAssist(mode),
    autopilot: (on: boolean) => game.setAutodrive(on),
    loseContext: () => renderer.forceContextLoss(),
    restoreContext: () => renderer.forceContextRestore(),
    stats: () => {
      const out = restStats('3d', reducedMotion);
      game.stats(out);
      out.calm = ui.get().calm;
      out.fps = Math.round(fps);
      out.renderer = 'game lab';
      return out;
    },
  });
  window.__gameLab = {
    run: (seconds, publishToo) => run(seconds, publishToo),
    laps(count) {
      const from = log.length;
      if (state.phase === 'intro') startOrGo();
      else if (state.phase !== 'lights' && state.phase !== 'running') game.restart();
      while (log.length - from < count) {
        if (run(LAP_CAP_S, true, true) === Math.round(LAP_CAP_S / STEP_S)) break;
        if (log.length - from < count) game.restart();
      }
      return log.slice(from);
    },
    weave: (on) => {
      weaving = on;
    },
    counters: () => ({ ...counters }),
    tune: () => measureTuning(track, line),
    log,
    game,
  };
};
