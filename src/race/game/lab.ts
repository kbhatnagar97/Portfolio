// The game builder's lab (?lab=game, add &venue=monaco for the other game): the page's venue and createGame racing
// with real keys, drawn from above, with the hud and the game's ui fields printed beside it and the cost of every fixed
// step measured. In the console, __gameLab.bench(seconds) runs an Autodrive race at once and returns the step cost.
import { Vector3 } from 'three';
import type { IGameStats, TDriveKey } from '../contracts';
import { hud, ui } from '../store';
import { getVenue } from '../venues';
import { createGame } from '.';

const STEP_S = 1 / 120;
const PANEL_W = 380;
const MAX_STEPS = 12;
const PUBLISH_EVERY = 12; // steps: 10 Hz
const COST_RING = 1200;
const DRAW_EVERY_M = 4;
const KEYS: Readonly<Record<string, TDriveKey>> = {
  ArrowUp: 'throttle',
  KeyW: 'throttle',
  Space: 'steady',
  ArrowDown: 'brake',
  KeyS: 'brake',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ShiftLeft: 'boost',
  ShiftRight: 'boost',
  KeyE: 'boost',
};

const quantile = (values: Float64Array, count: number, q: number) => {
  const sorted = Array.from(values.subarray(0, count)).sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? NaN;
};

export default async function gameLab(stage: HTMLElement) {
  const venue = await getVenue(new URLSearchParams(location.search).get('venue') === 'monaco' ? 'monaco' : 'vegas');
  const track = venue.track();
  const game = createGame({ venue: venue.id, mode: venue.mode, rivals: venue.rivals, track, root: stage, stage, hud, ui, reducedMotion: false, fontsReady: Promise.resolve() });
  for (const job of game.jobs()) await job.run();
  const canvas = document.createElement('canvas');
  const panel = document.createElement('pre');
  Object.assign(canvas.style, { position: 'absolute', left: '0', top: '0' });
  Object.assign(panel.style, { position: 'absolute', right: '0', top: '0', width: `${PANEL_W}px`, height: '100%', margin: '0', padding: '12px', overflow: 'auto', font: '12px/1.4 ui-monospace, monospace', color: '#cfd6e4', background: '#0b0f18' });
  stage.append(canvas, panel);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('[race] the game lab needs a 2D canvas');

  // the centreline once, fitted to the canvas on every resize
  const points: number[] = [];
  const p = { x: 0, z: 0 };
  const v = new Vector3();
  for (let s = 0; s < track.length; s += DRAW_EVERY_M) {
    track.toWorld(s, 0, v);
    points.push(v.x, v.z);
  }
  const box = { minX: Math.min(...points.filter((_, i) => i % 2 === 0)), minZ: Math.min(...points.filter((_, i) => i % 2 === 1)), scale: 1 };
  const spanX = Math.max(...points.filter((_, i) => i % 2 === 0)) - box.minX;
  const spanZ = Math.max(...points.filter((_, i) => i % 2 === 1)) - box.minZ;
  const resize = () => {
    canvas.width = Math.max(1, stage.clientWidth - PANEL_W);
    canvas.height = stage.clientHeight;
    box.scale = Math.min((canvas.width - 40) / spanX, (canvas.height - 40) / spanZ);
  };
  const toCanvas = (x: number, z: number) => {
    p.x = 20 + (x - box.minX) * box.scale;
    p.z = 20 + (z - box.minZ) * box.scale;
    return p;
  };
  resize();
  addEventListener('resize', resize);

  const costs = new Float64Array(COST_RING);
  const lab = { costs: 0, steps: 0, acc: 0, last: performance.now() };
  const timed = () => {
    const from = performance.now();
    game.step(STEP_S);
    costs[lab.costs++ % COST_RING] = performance.now() - from;
    if (++lab.steps % PUBLISH_EVERY === 0) game.publishHud();
  };

  const key = (e: KeyboardEvent, down: boolean) => {
    if (e.repeat) return;
    const drive = Object.hasOwn(KEYS, e.code) ? KEYS[e.code] : undefined;
    if (drive) {
      game.input.key(drive, down);
      e.preventDefault();
    }
    if (!down) return;
    if (e.code === 'Enter' && game.state.phase === 'intro') game.enter();
    else if (e.code === 'Enter') game.go();
    if (e.code === 'Escape' && game.state.phase === 'paused') game.resume();
    else if (e.code === 'Escape') game.pause('menu');
    if (e.code === 'KeyR') game.restart();
    if (e.code === 'Digit1') game.setAssist('assisted');
    if (e.code === 'Digit2') game.setAssist('pro');
    if (e.code === 'KeyT') game.setAutodrive(!game.state.autodrive);
    if (e.code === 'KeyF') game.setField(!game.field.enabled);
    if (e.code === 'KeyQ' && game.state.phase === 'finish') game.endCelebration();
    if (e.code === 'Backspace') game.rewind();
  };
  addEventListener('keydown', (e) => key(e, true));
  addEventListener('keyup', (e) => key(e, false));

  const draw = () => {
    context.fillStyle = '#05070c';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = '#3a4560';
    context.lineWidth = 2;
    context.beginPath();
    for (let i = 0; i < points.length; i += 2) {
      const { x, z } = toCanvas(points[i], points[i + 1]);
      if (i === 0) context.moveTo(x, z);
      else context.lineTo(x, z);
    }
    context.closePath();
    context.stroke();
    const { rivals, info, enabled } = game.field;
    if (enabled) {
      rivals.forEach((rival, i) => {
        const { x, z } = toCanvas(rival.position.x, rival.position.z);
        context.fillStyle = `#${info[i].livery.base.toString(16).padStart(6, '0')}`;
        context.fillRect(x - 3, z - 3, 6, 6);
      });
    }
    const { x, z } = toCanvas(game.car.position.x, game.car.position.z);
    context.fillStyle = '#ff3b30';
    context.beginPath();
    context.arc(x, z, 5, 0, Math.PI * 2);
    context.fill();
  };

  const stats = {} as IGameStats;
  const print = () => {
    const { message, hint, launch, announce, phase, result, shot } = ui.get();
    const median = quantile(costs, Math.min(lab.costs, COST_RING), 0.5);
    const p95 = quantile(costs, Math.min(lab.costs, COST_RING), 0.95);
    panel.textContent = [
      `phase ${phase}  assist ${game.state.assist}  autodrive ${game.state.autodrive}`,
      `step ms  median ${median.toFixed(3)}  p95 ${p95.toFixed(3)}`,
      '',
      JSON.stringify(game.stats(stats), (_, value) => (typeof value === 'number' ? Math.round(value * 100) / 100 : value), 1),
      '',
      JSON.stringify({ hud: hud.get(), message, hint, launch, announce, shot }, null, 1),
      result ? `\nfinish ${result.title} ${result.raceTime} ${result.points} pts\n${result.share}` : '',
      '',
      'Enter start, arrows or WASD drive, Space steady, Shift boost, Backspace rewind, Esc pause, R restart, 1 Assisted, 2 Pro, T Autodrive, F field, Q finish',
    ].join('\n');
  };

  const loop = (now: number) => {
    lab.acc = Math.min(lab.acc + (now - lab.last) / 1000, MAX_STEPS * STEP_S);
    lab.last = now;
    while (lab.acc >= STEP_S) {
      timed();
      lab.acc -= STEP_S;
    }
    draw();
    print();
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  /** An Autodrive race from the grid at once: the step cost in this browser, and how the race ended. */
  const bench = (seconds = 120) => {
    game.setAutodrive(true);
    if (game.state.phase === 'intro') game.enter();
    else game.restart();
    game.go();
    const before = lab.costs;
    for (let i = 0; i < seconds / STEP_S && game.state.phase !== 'finish'; i++) timed();
    const count = Math.min(lab.costs - before, COST_RING);
    return { steps: lab.costs - before, median: quantile(costs, count, 0.5), p95: quantile(costs, count, 0.95), position: game.state.position, raceMs: game.state.raceMs };
  };
  Object.assign(window, { __gameLab: { game, bench } });
}
