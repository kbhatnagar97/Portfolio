// Numbers into the strings the HUD shows. A minus sign, never a hyphen, leads a negative delta.
const MINUS = '−';

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Lap clock: 1:02.4 while running, 1:24.312 with exact milliseconds. */
export const lapClock = (ms: number, exact = false): string => {
  const whole = Math.max(0, Math.floor(ms));
  const minutes = Math.floor(whole / 60000);
  const seconds = Math.floor((whole % 60000) / 1000);
  const fraction = exact ? String(whole % 1000).padStart(3, '0') : String(Math.floor((whole % 1000) / 100));
  return `${minutes}:${pad2(seconds)}.${fraction}`;
};

/** Sector split: 24.512, or 1:02.114 past a minute. */
export const split = (ms: number): string => (ms >= 60000 ? lapClock(ms, true) : (Math.max(0, ms) / 1000).toFixed(3));

/** Delta to the ghost with its sign: +0.42 behind, −0.42 ahead. */
export const delta = (ms: number): string => `${ms < 0 ? MINUS : '+'}${(Math.abs(ms) / 1000).toFixed(2)}`;

/** Grouped thousands for scores: 12,480. */
export const points = (n: number): string => Math.round(n).toLocaleString('en-US');
