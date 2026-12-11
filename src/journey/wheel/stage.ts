// The live wheel in the hero. It frames the 3D wheel onto the poster still's box, tilts it toward the pointer (sways
// it on touch screens), lets the visitor grab it and steer, lights and presses its buttons, and plays the dive into the
// screen. It talks to the hero's CSS through classes: is-live once the canvas shows, is-over while the pointer is on a
// cap, is-grab while it is on the wheel elsewhere, is-steering while the wheel is held, is-diving with --dive (0 to 1).
import { MathUtils, Vector3 } from 'three';
import type { TWheelCode } from './buttons';
import { fontsReady } from './model/fonts';
import { CAMERA_DISTANCE, frame, REST_POSE, unitsPerPx, type IFrame, type IPose } from './model/framing';
import { DISPLAY } from './model/layout';
import { MM } from './model/shapes';
import { createRenderer, createStudio } from './model/studio';

export interface IStageOptions {
  /** Hosts the canvas and receives the pointer. */
  readonly hero: HTMLElement;
  /** The poster still's box; the live wheel is framed to it exactly. */
  readonly box: HTMLElement;
  /** Reduced motion: the wheel holds its rest pose and never dives. */
  readonly calm: boolean;
  /** The lit button changed, from the pointer or from light(). */
  onLight(code: TWheelCode | null): void;
  /** A cap the visitor clicked or tapped has sunk; time to go. */
  onPress(code: TWheelCode): void;
}

export interface IWheelStage {
  /** Lights a button from outside, as the legend does on hover and focus. */
  light(code: TWheelCode | null): void;
  /** Plays the dive into the screen and resolves once the screen fills the hero; at once when calm. */
  dive(): Promise<void>;
  dispose(): void;
}

const OMEGA = 8; // tilt spring stiffness, critically damped
const TILT = (20 * Math.PI) / 180; // the most the pointer turns the wheel off its rest pose
const LOCK = (110 * Math.PI) / 180; // the most a drag turns the wheel either way, about a single seater's steering lock
const GRAB_OMEGA = 30; // the turn follows the hand this tightly while the wheel is held
const GRAB_REACH = 0.42; // share of the box's width round the wheel's centre where a press takes hold of the wheel
const HUB = 0.06; // share of the box's width round the centre where the hand's angle is too jumpy to steer by
const GRAB_PX = 6; // a press that moves less than this stays a click on a cap
const PRESS_MS = 160;
const DIVE_MS = 1100;
const FACE_END = 0.3; // share of the dive spent turning to face the visitor
const FLY_END = 0.84; // the screen fills the view here, as the fifth lamp lights, and holds until lights out
const AXES = ['x', 'y', 'z'] as const;

/** A dive in flight: where the screen's centre lands, how close the camera gets and how wide the lights stand. */
interface IDive {
  readonly start: number;
  readonly from: IPose;
  readonly cx: number;
  readonly cy: number;
  /** The camera's distance from the screen once the screen covers the visible hero. */
  readonly d: number;
  /** The start lights' share of the screen's width, so they fit what stays in view at the end. */
  readonly span: number;
  readonly done: () => void;
  readonly promise: Promise<void>;
}

const smooth = (t: number) => t * t * (3 - 2 * t);
// one red lamp every 0.12 of the dive from 0.36, all out at 0.96: lights out is the moment the race page loads
const lampsAt = (t: number) => (t >= 0.96 ? 0 : MathUtils.clamp(Math.floor((t - 0.36) / 0.12) + 1, 0, 5));
const onLink = (e: Event) => e.target instanceof Element && !!e.target.closest('a, button');

/** A hold on the wheel: where the press landed and the hand's angle round the wheel's centre at the last move. */
interface IGrab {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  angle: number;
  /** Radians turned so far, positive to the right. */
  turned: number;
  /** Past GRAB_PX, so a steer rather than a click. */
  moved: boolean;
  t: number;
}

/** Resolves null where WebGL is missing; the poster still then stays. */
export const mountWheel = async (o: IStageOptions): Promise<IWheelStage | null> => {
  await fontsReady();
  const renderer = createRenderer();
  if (!renderer) return null;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const canvas = renderer.domElement;
  canvas.className = 'wheel-hero__canvas';
  canvas.setAttribute('aria-hidden', 'true');
  const studio = createStudio(renderer);
  const { scene, camera, wheel } = studio;

  const sway = !o.calm && matchMedia('(pointer: coarse)').matches;
  const pose: IPose = { ...REST_POSE };
  const target: IPose = { ...REST_POSE };
  const vel: IPose = { x: 0, y: 0, z: 0 };
  let view: IFrame = { w: 1, h: 1, cx: 0, cy: 0, box: 1 };
  let lit: TWheelCode | null = null;
  let raf = 0;
  let lastFrame = 0;
  let inView = true;
  let lost = false;
  let disposed = false;
  let lastPointer: { x: number; y: number; t: number } | null = null;
  let dive: IDive | null = null;
  let grab: IGrab | null = null;
  let tiltZ = 0; // the roll the pointer adds as it crosses the hero
  let steer = 0; // radians the visitor has turned the wheel, positive to the right
  let steered = false; // the last press turned the wheel, so the click that follows must not press a cap
  const timers = new Set<number>();
  const screen = new Vector3();

  const local = (e: MouseEvent) => {
    const r = o.hero.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };

  const setLit = (code: TWheelCode | null) => {
    if (code === lit) return;
    lit = code;
    wheel.light(code);
    o.hero.classList.toggle('is-over', !!code);
    o.onLight(code);
    wake();
  };

  // turning right is clockwise on screen, which is a negative roll
  const aimRoll = () => {
    target.z = REST_POSE.z + tiltZ - steer;
  };

  // #region frame loop: runs while something moves, sleeps when the wheel is at rest or out of sight
  const settle = (dt: number) => {
    let moving = false;
    for (const k of AXES) {
      const w = k === 'z' && grab?.moved ? GRAB_OMEGA : OMEGA;
      vel[k] += (-2 * w * vel[k] - w * w * (pose[k] - target[k])) * dt;
      pose[k] += vel[k] * dt;
      if (Math.abs(vel[k]) > 1e-4 || Math.abs(pose[k] - target[k]) > 1e-4) moving = true;
    }
    return moving;
  };

  const swayAt = (now: number) => {
    const s = now / 1000;
    target.x = REST_POSE.x + 0.035 * Math.sin(s * 0.7);
    target.y = REST_POSE.y + 0.09 * Math.sin(s * 0.45);
    target.z = REST_POSE.z + 0.02 * Math.sin(s * 0.6 + 1);
  };

  const diveAt = (now: number) => {
    if (!dive) return;
    const t = Math.min(1, (now - dive.start) / DIVE_MS);
    const face = smooth(Math.min(1, t / FACE_END));
    const fly = smooth(MathUtils.clamp((t - FACE_END) / (FLY_END - FACE_END), 0, 1));
    wheel.setPose(dive.from.x * (1 - face), dive.from.y * (1 - face), dive.from.z * (1 - face));
    wheel.sweep(Math.min(1, t / 0.25));
    if (t >= FACE_END) wheel.startLights(lampsAt(t), dive.span);
    wheel.screenCentre(screen);
    // the distance shrinks geometrically, so the screen grows at an even pace instead of all at the end
    const far = CAMERA_DISTANCE - screen.z;
    camera.position.set(screen.x * fly, screen.y * fly, screen.z + far * Math.pow(dive.d / far, fly));
    frame(camera, { ...view, cx: MathUtils.lerp(view.cx, dive.cx, fly), cy: MathUtils.lerp(view.cy, dive.cy, fly) });
    o.hero.style.setProperty('--dive', String(MathUtils.smoothstep(t, 0.08, 0.35)));
    if (t >= 1) dive.done();
  };

  const tick = (now: number) => {
    raf = 0;
    const dt = MathUtils.clamp((now - lastFrame) / 1000, 0, 0.05);
    lastFrame = now;
    let moving = false;
    if (dive) diveAt(now);
    else {
      if (sway && !grab) swayAt(now);
      moving = settle(dt);
      wheel.setPose(pose.x, pose.y, pose.z);
    }
    const busy = wheel.update(dt);
    renderer.render(scene, camera);
    if (moving || busy || sway || (dive && now - dive.start < DIVE_MS + 100)) wake();
  };

  function wake() {
    if (raf || !inView || lost || document.hidden) return;
    lastFrame = performance.now();
    raf = requestAnimationFrame(tick);
  }
  // #endregion

  const layout = () => {
    const r = o.hero.getBoundingClientRect();
    const b = o.box.getBoundingClientRect();
    view = { w: r.width, h: r.height, cx: b.left - r.left + b.width / 2, cy: b.top - r.top + b.height / 2, box: b.width };
    renderer.setSize(view.w, view.h, false);
    if (!dive) frame(camera, view);
    wake();
  };

  // #region input
  const onWheel = (x: number, y: number) => Math.hypot(x - view.cx, y - view.cy) <= view.box * GRAB_REACH;

  const onDown = (e: PointerEvent) => {
    steered = false;
    if (dive || e.button !== 0 || onLink(e)) return;
    const [x, y] = local(e);
    if (!onWheel(x, y)) return;
    // a mouse drag on the wheel must not start a text selection across the name
    if (e.pointerType === 'mouse') e.preventDefault();
    grab = { id: e.pointerId, x, y, angle: Math.atan2(y - view.cy, x - view.cx), turned: steer, moved: false, t: e.timeStamp };
  };

  /** Turns the held wheel by the hand's turn round its centre, like a real one; the screen reads the angle. */
  const turn = (held: IGrab, e: PointerEvent, x: number, y: number) => {
    if (!held.moved) {
      if (Math.hypot(x - held.x, y - held.y) < GRAB_PX) return;
      held.moved = true;
      // the hand keeps the wheel past the hero's edge until it lets go
      o.hero.setPointerCapture(e.pointerId);
      o.hero.classList.add('is-steering');
      setLit(null);
    }
    const angle = Math.atan2(y - view.cy, x - view.cx);
    // the short way round, so crossing the left horizon never jumps a full turn
    let d = angle - held.angle;
    d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
    held.angle = angle;
    if (Math.hypot(x - view.cx, y - view.cy) < view.box * HUB) return;
    const ms = Math.max(1, e.timeStamp - held.t);
    held.t = e.timeStamp;
    held.turned = MathUtils.clamp(held.turned + d, -LOCK, LOCK);
    steer = held.turned;
    aimRoll();
    // the shift lights climb with the lock and flick up with a quick turn
    wheel.rev(Math.max(Math.abs(steer) / LOCK, Math.min(1, (Math.abs(d) / ms) * 120)));
    wheel.steer(MathUtils.radToDeg(steer));
    wake();
  };

  const onUp = (e: PointerEvent) => {
    if (!grab || e.pointerId !== grab.id) return;
    steered = grab.moved;
    grab = null;
    steer = 0;
    aimRoll();
    wheel.steer(null);
    o.hero.classList.remove('is-steering');
    wake();
  };

  const onMove = (e: PointerEvent) => {
    if (dive) return;
    const [x, y] = local(e);
    if (grab && e.pointerId === grab.id) {
      turn(grab, e, x, y);
      if (grab.moved) return;
    }
    if (e.pointerType === 'touch') return;
    if (!o.calm) {
      target.y = REST_POSE.y + MathUtils.clamp((x - view.cx) / (view.w * 0.5), -1, 1) * TILT;
      target.x = REST_POSE.x - MathUtils.clamp((view.cy - y) / (view.h * 0.5), -1, 1) * TILT;
      tiltZ = -MathUtils.clamp((x - view.cx) / (view.w * 0.5), -1, 1) * 0.1;
      aimRoll();
      if (lastPointer) wheel.rev(Math.min(1, (Math.hypot(x - lastPointer.x, y - lastPointer.y) / Math.max(1, e.timeStamp - lastPointer.t)) * 0.35));
      lastPointer = { x, y, t: e.timeStamp };
    }
    // the legend links light their own button; picking under them would fight their hover
    if (!onLink(e)) setLit(wheel.pick(camera, x, y, view.w, view.h));
    o.hero.classList.toggle('is-grab', !lit && onWheel(x, y));
    wake();
  };

  const onLeave = () => {
    if (dive || grab?.moved) return;
    Object.assign(target, REST_POSE);
    tiltZ = 0;
    lastPointer = null;
    setLit(null);
    o.hero.classList.remove('is-grab');
  };

  const onClick = (e: MouseEvent) => {
    if (dive || onLink(e)) return;
    if (steered) {
      steered = false;
      return;
    }
    const [x, y] = local(e);
    const code = wheel.pick(camera, x, y, view.w, view.h);
    if (!code) return;
    setLit(code);
    wheel.press(code);
    wake();
    const id = window.setTimeout(() => {
      timers.delete(id);
      o.onPress(code);
    }, PRESS_MS);
    timers.add(id);
  };

  // back from the race page out of the bfcache: the hero must not stay frozen mid dive
  const onPageShow = (e: PageTransitionEvent) => {
    if (!e.persisted || !dive) return;
    dive = null;
    grab = null;
    steer = 0;
    o.hero.classList.remove('is-diving');
    o.hero.style.removeProperty('--dive');
    camera.position.set(0, 0, CAMERA_DISTANCE);
    setLit(null);
    layout();
  };

  const onVisibility = () => wake();
  const onLost = () => {
    lost = true;
    o.hero.classList.remove('is-live');
  };

  o.hero.addEventListener('pointerdown', onDown);
  o.hero.addEventListener('pointermove', onMove, { passive: true });
  o.hero.addEventListener('pointerup', onUp);
  o.hero.addEventListener('pointercancel', onUp);
  o.hero.addEventListener('pointerleave', onLeave);
  o.hero.addEventListener('click', onClick);
  addEventListener('pageshow', onPageShow);
  document.addEventListener('visibilitychange', onVisibility);
  canvas.addEventListener('webglcontextlost', onLost);
  const resize = new ResizeObserver(layout);
  resize.observe(o.hero);
  resize.observe(o.box);
  const sight = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    wake();
  });
  sight.observe(o.hero);
  // #endregion

  o.hero.appendChild(canvas);
  layout();
  await renderer.compileAsync(scene, camera);
  renderer.render(scene, camera);
  // the canvas fades in over a still of the very same frame, so the swap shows no jump
  requestAnimationFrame(() => {
    if (!disposed && !lost) o.hero.classList.add('is-live');
  });

  return {
    light: setLit,
    dive() {
      if (o.calm) return Promise.resolve();
      if (dive) return dive.promise;
      const r = o.hero.getBoundingClientRect();
      const top = Math.max(0, r.top);
      const bottom = Math.min(innerHeight, r.bottom);
      const left = Math.max(0, r.left);
      const right = Math.min(innerWidth, r.right);
      const w = Math.max(1, right - left);
      const h = Math.max(1, bottom - top);
      // close enough that the screen covers the visible part of the hero, whichever way that is cut
      const perPx = unitsPerPx(view.box) / CAMERA_DISTANCE;
      const d = Math.min((DISPLAY.h * MM) / (h * perPx), (DISPLAY.w * MM) / (w * perPx)) * 0.98;
      const seen = Math.min(1, (w * perPx * d) / (DISPLAY.w * MM));
      let done!: () => void;
      const promise = new Promise<void>((resolve) => {
        done = resolve;
      });
      dive = { start: performance.now(), from: { ...pose }, cx: (left + right) / 2 - r.left, cy: (top + bottom) / 2 - r.top, d, span: seen * 0.8, done, promise };
      setLit('START');
      o.hero.classList.add('is-diving');
      wake();
      return promise;
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      for (const id of timers) clearTimeout(id);
      o.hero.removeEventListener('pointerdown', onDown);
      o.hero.removeEventListener('pointermove', onMove);
      o.hero.removeEventListener('pointerup', onUp);
      o.hero.removeEventListener('pointercancel', onUp);
      o.hero.removeEventListener('pointerleave', onLeave);
      o.hero.removeEventListener('click', onClick);
      removeEventListener('pageshow', onPageShow);
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('webglcontextlost', onLost);
      resize.disconnect();
      sight.disconnect();
      o.hero.classList.remove('is-live', 'is-over', 'is-grab', 'is-steering', 'is-diving');
      o.hero.style.removeProperty('--dive');
      studio.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
};
