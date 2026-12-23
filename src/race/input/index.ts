// The input module (gdd 4, v3 section 4): the wheel, the mouse, a press, a finger, the drive keys, the touch Boost
// button and a pad write preallocated numbers between steps, and sample() turns them into one IInputFrame per fixed
// step without allocating.
import type { IInput, IInputFrame, TDevice, TDriveKey, TInputSource } from '../contracts';
import { createReservoirs } from './reservoir';

export interface IInputDeps {
  readonly root: HTMLElement; // #race: the wheel listener, and the key router that pad buttons reach
  readonly stage: HTMLElement; // #race-stage: pointer, press and touch listeners
}

/** What a finger sliding down does: nothing, brake in Pro (gdd 4.6), or in Real lift off and then brake. */
export type TTouchBrake = 'off' | 'brake' | 'pedals';

/** The game's own handle on the input. */
export interface IGameInput extends IInput {
  setTouchBrake(kind: TTouchBrake): void;
}

const LINE_PX = 100 / 3; // three lines are one Chrome notch on Windows
const EVENT_CLIP_PX = 120; // a page step or any oversized event counts as one big notch
const GESTURE_GAP_MS = 80;
const KEY_THROTTLE_TAU_S = 0.15;
const HOLD_THROTTLE_TAU_S = 0.25; // a held button or a finger
const KEY_BRAKE_TAU_S = 0.1;
const BAND_SHARE = 0.64;
const BAND_MIN_PX = 360;
const BAND_MAX_PX = 900;
const SETTLE = 1.5; // how fast the steering catches up with the cursor, per half band the hand moves toward it
const SETTLE_BACK = 0.6; // and the share of a move away from it that counts
const POINTER_RESUME_PX = 4; // after the keys took over, a move this long gives steering back to the mouse
const AXIS_RAMP_S = 0.12;
const TOUCH_EDGE_PX = 24; // a finger landing nearer the side may be the system's back swipe
const TOUCH_SPAN_SHARE = 0.42;
const TAP_MS = 200;
const TAP_TRAVEL_PX = 10;
const TAP_CREDIT = 0.25;
const SLIDE_BRAKE_FROM_PX = 60;
const SLIDE_BRAKE_FULL_PX = 140;
const PEDAL_LIFT_PX = 22; // Real: this far below its highest point a finger is off the power
const PEDAL_BRAKE_PX = 40; // here the brakes begin
const PEDAL_FULL_PX = 120;
const PAD_DEAD = 0.12;
const PAD_THROTTLE = 7;
const PAD_BRAKE = 6;
const PAD_BOOST = 5;
const PAD_PAUSE = 9;
const PAD_CAMERA = 3;

const KEY_INDEX: Readonly<Record<TDriveKey, number>> = { throttle: 0, brake: 1, left: 2, right: 3, boost: 4, steady: 5 };

const clamp1 = (value: number) => (value < -1 ? -1 : value > 1 ? 1 : value);

/** gdd 4.4: the width of the mouse steering band, centred on a stage this wide; its edges are full lock. */
export const steerBandPx = (width: number) => Math.min(BAND_MAX_PX, Math.max(BAND_MIN_PX, BAND_SHARE * width));

/** gdd 4.2: deltaMode is read first, since Firefox reports lines only to a page that reads it (Mozilla bug 1814084). */
export const wheelPx = (event: WheelEvent) => {
  const mode = event.deltaMode;
  const px = mode === 1 ? event.deltaY * LINE_PX : mode === 2 ? Math.sign(event.deltaY) * EVENT_CLIP_PX : event.deltaY;
  return Math.max(-EVENT_CLIP_PX, Math.min(EVENT_CLIP_PX, px));
};

export const createInput = ({ root, stage }: IInputDeps): IGameInput => {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const reservoirs = createReservoirs();
  // doubles live on an object: a closure variable holding a double is boxed again on every write
  const raw = {
    lastWheelMs: -1e9,
    axis: 0,
    steerU: 0,
    pointerX: 0,
    takeoverX: 0,
    touchX0: 0,
    touchY0: 0,
    touchDownMs: 0,
    touchTravel: 0,
    touchU: 0,
    slideBrake: 0,
    touchPower: 1,
    nudge: 0,
    padThrottle: 0,
    padBrake: 0,
  };
  const flags = {
    enabled: false,
    pointerLive: false,
    keysSteer: false,
    press: -1, // pointer id of the held primary button, -1 when none
    touch: -1, // pointer id of the tracked finger
    touchSteers: false,
    slideBrakes: 'off' as TTouchBrake,
    forward: false,
    steerTouched: false,
    pad: -1,
    padBoost: false,
    padPause: false,
    padCamera: false,
  };
  const keys = new Int8Array(6);
  // what the fingers hold, whatever the game makes of it just now: a keyboard never says it twice, so a key still down when
  // the race goes on after a pause counts from here
  const down = new Int8Array(6);
  let device: TDevice = coarse ? 'touch' : 'desktop';
  let lastSource: TInputSource = coarse ? 'touch' : 'wheel';

  const noteSource = (source: TInputSource) => {
    lastSource = source;
    device = source === 'touch' ? 'touch' : 'desktop';
  };

  const onWheel = (event: WheelEvent) => {
    if (event.ctrlKey) return; // pinch and Ctrl zoom stay the browser's
    if (event.target instanceof Element && event.target.closest('[data-native-scroll]')) return;
    event.preventDefault();
    const px = wheelPx(event);
    if (px === 0) return;
    const fresh = event.timeStamp - raw.lastWheelMs > GESTURE_GAP_MS;
    raw.lastWheelMs = event.timeStamp;
    // WheelEvent.momentum (Chrome 151) marks the platform's inertia tail
    const momentum = (event as WheelEvent & { momentum?: boolean }).momentum === true;
    reservoirs.wheel(px, fresh, momentum);
    if (px > 0 && !momentum) flags.forward = true;
    noteSource('wheel');
  };

  /**
   * The band spans the middle of the screen, but the cursor is wherever the last click left it, on Start far to the left
   * as a rule. So a hand starts from straight ahead, and as it moves the steering settles onto the cursor's own place.
   */
  const steerWithPointer = (x: number) => {
    const half = steerBandPx(innerWidth) / 2;
    const place = clamp1((x - innerWidth / 2) / half);
    if (!flags.pointerLive) {
      raw.steerU = 0;
      raw.pointerX = x;
    }
    const by = (x - raw.pointerX) / half;
    const off = place - raw.steerU;
    if (off * by > 0) {
      const u = raw.steerU + by + off * (1 - Math.exp(-SETTLE * Math.abs(by)));
      raw.steerU = (place - u) * off > 0 ? u : place;
    } else raw.steerU = clamp1(raw.steerU + by * SETTLE_BACK);
    raw.pointerX = x;
    flags.pointerLive = true;
    flags.keysSteer = false;
    flags.steerTouched = true;
    noteSource('pointer');
  };

  const moveTouch = (event: PointerEvent) => {
    const dx = event.clientX - raw.touchX0;
    const dy = event.clientY - raw.touchY0;
    raw.touchTravel = Math.max(raw.touchTravel, Math.hypot(dx, dy));
    if (flags.touchSteers) {
      raw.touchU = clamp1(dx / (TOUCH_SPAN_SHARE * innerWidth));
      if (raw.touchTravel >= TAP_TRAVEL_PX) flags.steerTouched = true;
    }
    if (flags.slideBrakes === 'pedals') {
      // the finger's highest point is full power, so it never runs out of screen
      if (dy < 0) raw.touchY0 = event.clientY;
      const down = Math.max(0, dy);
      raw.touchPower = down < PEDAL_LIFT_PX ? 1 : 0;
      raw.slideBrake = Math.min(1, Math.max(0, (down - PEDAL_BRAKE_PX) / (PEDAL_FULL_PX - PEDAL_BRAKE_PX)));
      return;
    }
    const slide =
      flags.slideBrakes === 'brake' && dy > 2 * Math.abs(dx) ? (dy - SLIDE_BRAKE_FROM_PX) / (SLIDE_BRAKE_FULL_PX - SLIDE_BRAKE_FROM_PX) : 0;
    raw.slideBrake = slide < 0 ? 0 : slide > 1 ? 1 : slide;
  };

  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType === 'touch') {
      if (event.pointerId === flags.touch) moveTouch(event);
      return;
    }
    const x = event.clientX;
    if (flags.keysSteer) {
      if (Math.abs(x - raw.takeoverX) <= POINTER_RESUME_PX) return;
    } else if (flags.pointerLive && x === raw.pointerX) return;
    steerWithPointer(x);
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType === 'touch') {
      if (flags.touch !== -1) return; // the first finger drives; others are ignored
      event.preventDefault();
      flags.touch = event.pointerId;
      stage.setPointerCapture(event.pointerId);
      raw.touchX0 = event.clientX;
      raw.touchY0 = event.clientY;
      raw.touchDownMs = event.timeStamp;
      raw.touchTravel = 0;
      raw.touchU = 0;
      raw.slideBrake = 0;
      raw.touchPower = 1;
      flags.touchSteers = event.clientX >= TOUCH_EDGE_PX && innerWidth - event.clientX >= TOUCH_EDGE_PX;
      flags.forward = true;
      noteSource('touch');
      return;
    }
    if (event.button !== 0 || flags.press !== -1) return; // right and middle buttons do nothing
    event.preventDefault();
    flags.press = event.pointerId;
    stage.setPointerCapture(event.pointerId);
    flags.forward = true;
    noteSource('press');
  };

  const endTouch = (event: PointerEvent, finished: boolean) => {
    if (finished && event.timeStamp - raw.touchDownMs < TAP_MS && raw.touchTravel < TAP_TRAVEL_PX) {
      raw.nudge += raw.touchX0 < innerWidth / 2 ? -1 : 1;
      reservoirs.credit(TAP_CREDIT);
      flags.steerTouched = true;
    }
    flags.touch = -1;
    flags.touchSteers = false;
    raw.touchU = 0;
    raw.slideBrake = 0;
  };

  // pointerup, pointercancel and lostpointercapture all end a hold; only a clean pointerup can be a tap
  const onPointerEnd = (event: PointerEvent) => {
    if (event.pointerId === flags.touch) endTouch(event, event.type === 'pointerup');
    else if (event.pointerId === flags.press) flags.press = -1;
  };

  const onPointerLeave = (event: PointerEvent) => {
    if (event.pointerType !== 'touch') flags.pointerLive = false;
  };

  const onContextMenu = (event: Event) => event.preventDefault();

  const onPad = (event: GamepadEvent) => {
    if (event.type === 'gamepadconnected') flags.pad = event.gamepad.index;
    else if (event.gamepad.index === flags.pad) {
      flags.pad = -1;
      raw.padThrottle = 0;
      raw.padBrake = 0;
      flags.padBoost = false;
    }
  };

  /** Pause and camera on the pad reach the one key router (gdd 4.5) as the keys they stand for. */
  const padButton = (pressed: boolean, was: boolean, code: string) => {
    if (pressed !== was) root.dispatchEvent(new KeyboardEvent(pressed ? 'keydown' : 'keyup', { code, bubbles: true }));
  };

  // gdd 4.7, standard mapping; getGamepads hands back a fresh snapshot, so it runs only while a pad is connected
  const pollPad = () => {
    const pad = navigator.getGamepads()[flags.pad];
    if (!pad) return;
    const x = pad.axes[0] ?? 0;
    raw.padThrottle = pad.buttons[PAD_THROTTLE]?.value ?? 0;
    raw.padBrake = pad.buttons[PAD_BRAKE]?.value ?? 0;
    flags.padBoost = pad.buttons[PAD_BOOST]?.pressed === true;
    if (Math.abs(x) > PAD_DEAD) {
      raw.steerU = clamp1((x - Math.sign(x) * PAD_DEAD) / (1 - PAD_DEAD));
      flags.pointerLive = true;
      flags.keysSteer = false;
      flags.steerTouched = true;
      noteSource('pad');
    }
    if (raw.padThrottle > PAD_DEAD) {
      flags.forward = true;
      noteSource('pad');
    }
    const pause = pad.buttons[PAD_PAUSE]?.pressed === true;
    const camera = pad.buttons[PAD_CAMERA]?.pressed === true;
    padButton(pause, flags.padPause, 'KeyP');
    padButton(camera, flags.padCamera, 'KeyC');
    flags.padPause = pause;
    flags.padCamera = camera;
  };

  const releaseAll = () => {
    keys.fill(0);
    if (flags.press !== -1 && stage.hasPointerCapture(flags.press)) stage.releasePointerCapture(flags.press);
    if (flags.touch !== -1 && stage.hasPointerCapture(flags.touch)) stage.releasePointerCapture(flags.touch);
    flags.press = -1;
    flags.touch = -1;
    flags.touchSteers = false;
    raw.touchU = 0;
    raw.slideBrake = 0;
    raw.padThrottle = 0;
    raw.padBrake = 0;
    flags.padBoost = false;
    raw.axis = 0;
    reservoirs.clear();
  };

  /** The window lost the keyboard: a key let go from here on is never heard of. */
  const forget = () => {
    down.fill(0);
    releaseAll();
  };

  let listeners: AbortController | null = null;
  const listen = (on: boolean) => {
    listeners?.abort();
    listeners = on ? new AbortController() : null;
    if (!listeners) return;
    const { signal } = listeners;
    // not passive: the page must not scroll while the wheel drives, nor a long press open a menu
    root.addEventListener('wheel', onWheel, { passive: false, signal });
    stage.addEventListener('pointerdown', onPointerDown, { passive: false, signal });
    stage.addEventListener('contextmenu', onContextMenu, { passive: false, signal });
    stage.addEventListener('pointermove', onPointerMove, { signal });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) stage.addEventListener(type, onPointerEnd, { signal });
    stage.addEventListener('pointerleave', onPointerLeave, { signal });
  };

  addEventListener('blur', forget);
  addEventListener('gamepadconnected', onPad);
  addEventListener('gamepaddisconnected', onPad);

  return {
    get device() {
      return device;
    },
    get lastSource() {
      return lastSource;
    },
    setEnabled(on) {
      if (on === flags.enabled) return;
      flags.enabled = on;
      listen(on);
      flags.pointerLive = false;
      flags.keysSteer = false;
      if (!on) return releaseAll();
      keys.set(down);
      flags.keysSteer = down[KEY_INDEX.left] + down[KEY_INDEX.right] > 0;
    },
    setTouchBrake(kind) {
      flags.slideBrakes = kind;
      raw.slideBrake = 0;
      raw.touchPower = 1;
    },
    key(name, held) {
      const index = KEY_INDEX[name];
      down[index] = held ? 1 : 0;
      if (!held) {
        keys[index] = 0;
        return;
      }
      if (!flags.enabled) return;
      keys[index] = 1;
      // the touch Boost button arrives here too: boost alone never says which device is in use
      if (name === 'boost') return;
      noteSource('keys');
      // Space starts the lights on the grid like any forward input
      if (name === 'throttle' || name === 'steady') flags.forward = true;
      else if (name === 'left' || name === 'right') {
        flags.steerTouched = true;
        flags.pointerLive = false;
        flags.keysSteer = true;
        raw.takeoverX = raw.pointerX;
      }
    },
    sample(out: IInputFrame, dt: number) {
      if (flags.pad !== -1 && flags.enabled) pollPad();
      const keyThrottle = keys[0] === 1;
      const held = flags.press !== -1 || (flags.touch !== -1 && raw.touchPower > 0);
      const padThrottle = raw.padThrottle > PAD_DEAD ? raw.padThrottle : 0;
      const throttle = keyThrottle || held ? 1 : padThrottle;
      const throttleTau = held && !keyThrottle ? HOLD_THROTTLE_TAU_S : KEY_THROTTLE_TAU_S;
      const brake = keys[1] === 1 ? 1 : Math.max(raw.slideBrake, raw.padBrake > PAD_DEAD ? raw.padBrake : 0);
      reservoirs.step(dt, throttle, throttleTau, brake, KEY_BRAKE_TAU_S);

      const axisTarget = keys[3] - keys[2];
      const ramp = dt / AXIS_RAMP_S;
      raw.axis = raw.axis < axisTarget ? Math.min(axisTarget, raw.axis + ramp) : Math.max(axisTarget, raw.axis - ramp);

      out.charge = reservoirs.charge;
      out.brake = reservoirs.brake;
      out.steady = keys[5] === 1;
      out.steerU = raw.steerU;
      out.steerAxis = raw.axis;
      out.pointerLive = flags.pointerLive;
      out.touchLive = flags.touch !== -1 && flags.touchSteers;
      out.touchU = raw.touchU;
      out.nudgeU = raw.nudge;
      out.push = reservoirs.push;
      out.boost = keys[4] === 1 || flags.padBoost;
      out.forward = flags.forward;
      out.steerTouched = flags.steerTouched;
      out.source = lastSource;
      raw.nudge = 0;
      flags.forward = false;
      flags.steerTouched = false;
      return out;
    },
    releaseAll,
    dispose() {
      listen(false);
      flags.enabled = false;
      removeEventListener('blur', forget);
      removeEventListener('gamepadconnected', onPad);
      removeEventListener('gamepaddisconnected', onPad);
    },
  };
};
