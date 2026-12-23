import type { IGovernor, ILoadQuality, ITier, TTierName } from '../contracts';

// gdd 15.3. Every runtime knob is a size, a pass toggle, an instance count or a uniform, so switching never compiles.
export const TIERS: Readonly<Record<TTierName, ITier>> = {
  high: {
    name: 'high',
    dprCap: 2,
    pixelBudget: 4.6e6,
    msaa: 4,
    bloomScale: 0.5,
    motionBlur: true,
    mirror: 0.5,
    haze: true,
    particles: 1,
    shadowMapSize: 2048,
    shadowBox: 12,
    contactShadow: 'live',
    density: 1,
    far: 1500,
    rivalNearM: 70,
  },
  medium: {
    name: 'medium',
    dprCap: 1.5,
    pixelBudget: 2e6,
    msaa: 2,
    bloomScale: 0.25,
    motionBlur: true,
    mirror: 0.33,
    haze: true,
    particles: 0.6,
    shadowMapSize: 1024,
    shadowBox: 10,
    contactShadow: 'baked',
    density: 0.6,
    far: 900,
    rivalNearM: 45,
  },
  low: {
    name: 'low',
    dprCap: 1,
    pixelBudget: 1e6,
    msaa: 2,
    bloomScale: 0,
    motionBlur: false,
    mirror: 0,
    haze: false,
    particles: 0.3,
    shadowMapSize: 512,
    shadowBox: 8,
    contactShadow: 'baked',
    density: 0.35,
    far: 550,
    rivalNearM: 25,
  },
};

// Fixed at load from the first tier: changing these would rebuild assets and recompile.
export const LOADS: Readonly<Record<TTierName, ILoadQuality>> = {
  high: { envSize: 256, backgroundSize: 512, maxTexture: 2048, anisotropy: 8, carDetail: 1, contactSize: 512 },
  medium: { envSize: 256, backgroundSize: 512, maxTexture: 1024, anisotropy: 4, carDetail: 0.6, contactSize: 512 },
  low: { envSize: 128, backgroundSize: 256, maxTexture: 1024, anisotropy: 2, carDetail: 0.35, contactSize: 256 },
};

const ORDER: readonly TTierName[] = ['low', 'medium', 'high'];
const neighbour = (name: TTierName, by: 1 | -1) => TIERS[ORDER[Math.min(2, Math.max(0, ORDER.indexOf(name) + by))]];

const WINDOW_MS = 1000;
const FIRST_CALIBRATION_MS = 1500;
const SETTLE_MS = 1500;
// a calibration step down only needs to outlast the reallocation hitch, or the lights would wait for it
const CALIBRATION_SETTLE_MS = 300;
const MIN_FRAMES = 10;

/**
 * Watches frame times in 1 s windows (web-engineering 9.3): calibrates on the grid, steps down on sustained slow
 * windows, steps up once per session after a clean lap, locks after two reversals, and reports a 30 fps cap.
 * onChange reasons: 'calibrate', 'down', 'up', 'lock', and 'slow' (Low is still too slow; the tier is unchanged).
 */
export const createGovernor = (start: ITier): IGovernor => {
  let tier = start;
  let capped30 = false;
  const frames = new Float32Array(256);
  const sorted = new Float32Array(256);
  let count = 0;
  let windowStart = -1;
  let settleUntil = 0;
  let lastChange = -Infinity;
  let slowP50 = 0;
  let slowP95 = 0;
  let verySlow = 0;
  let slowReported = false;
  let lapWindows = 0;
  let cleanLap = true;
  let steppedUp = false;
  let lastDirection = 0;
  let reversals = 0;
  let autoLocked = false;
  let userLock: TTierName | null = null;
  let calibration: { resolve: (tier: ITier) => void; windowMs: number } | null = null;
  const listeners = new Set<(tier: ITier, reason: string) => void>();

  const emit = (reason: string) => listeners.forEach((listener) => listener(tier, reason));

  const settle = (ms: number) => {
    settleUntil = Math.max(settleUntil, performance.now() + ms);
    count = 0;
    windowStart = -1;
  };

  const change = (next: ITier, reason: string, nowMs: number, settleMs: number) => {
    if (next === tier) return;
    const direction = ORDER.indexOf(next.name) > ORDER.indexOf(tier.name) ? 1 : -1;
    if (reason !== 'lock') {
      if (lastDirection !== 0 && direction !== lastDirection && ++reversals >= 2) autoLocked = true;
      lastDirection = direction;
    }
    tier = next;
    lastChange = nowMs;
    settle(settleMs);
    emit(reason);
  };

  const finishCalibration = () => {
    const done = calibration;
    calibration = null;
    done?.resolve(tier);
  };

  const judge = (p50: number, p95: number, nowMs: number) => {
    const slow = capped30 ? 40 : 20;
    if (calibration) {
      if (p50 > slow && tier.name !== 'low' && userLock === null) {
        calibration.windowMs = WINDOW_MS;
        change(neighbour(tier.name, -1), 'calibrate', nowMs, CALIBRATION_SETTLE_MS);
      } else finishCalibration();
      return;
    }
    lapWindows++;
    if (p50 > 17.5 || p95 > 22 || capped30) cleanLap = false;
    slowP50 = p50 > slow ? slowP50 + 1 : 0;
    slowP95 = p95 > 40 ? slowP95 + 1 : 0;
    verySlow = tier.name === 'low' && p50 > 50 ? verySlow + 1 : 0;
    if (verySlow >= 3 && !slowReported) {
      slowReported = true;
      emit('slow');
    }
    const free = !autoLocked && userLock === null && tier.name !== 'low';
    if (free && (slowP50 >= 2 || slowP95 >= 3) && nowMs - lastChange >= 3000) {
      slowP50 = 0;
      slowP95 = 0;
      change(neighbour(tier.name, -1), 'down', nowMs, SETTLE_MS);
    }
  };

  return {
    get tier() {
      return tier;
    },
    get capped30() {
      return capped30;
    },
    frame(nowMs, frameMs) {
      if (nowMs < settleUntil) return;
      if (windowStart < 0) windowStart = nowMs;
      if (frameMs > 0 && frameMs <= 250 && count < frames.length) frames[count++] = frameMs;
      if (nowMs - windowStart < (calibration?.windowMs ?? WINDOW_MS)) return;
      windowStart = nowMs;
      const n = count;
      count = 0;
      if (n < MIN_FRAMES) return;
      // typed array sort is numeric and in place; the Infinity tail keeps unused slots out of the quantiles
      sorted.set(frames);
      sorted.fill(Infinity, n);
      sorted.sort();
      const p50 = sorted[n >> 1];
      const p95 = sorted[Math.min(n - 1, Math.floor(n * 0.95))];
      // WebKit halves animation frames in Low Power Mode: steady 33 ms frames are a cap, not a slow device
      capped30 = (p50 >= 31 && p50 <= 35.5 && p95 - p50 < 3) || (capped30 && p50 > 25);
      judge(p50, p95, nowMs);
    },
    settle,
    calibrate() {
      finishCalibration();
      if (userLock !== null) return Promise.resolve(tier);
      return new Promise<ITier>((resolve) => {
        calibration = { resolve, windowMs: FIRST_CALIBRATION_MS };
        count = 0;
        windowStart = -1;
      });
    },
    lapEnded() {
      const free = !autoLocked && userLock === null && !steppedUp;
      if (free && cleanLap && lapWindows > 0 && tier.name !== 'high') {
        steppedUp = true;
        change(neighbour(tier.name, 1), 'up', performance.now(), SETTLE_MS);
      }
      cleanLap = true;
      lapWindows = 0;
    },
    lock(name) {
      userLock = name;
      if (name === null) return;
      change(TIERS[name], 'lock', performance.now(), SETTLE_MS);
      finishCalibration();
    },
    onChange(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
};
