// Times as the copy shows them: races as 1:52.318, splits as 22.570, reactions as 0.214, tower gaps as +0.8 and −1.2.
const pad = (value: number, width: number) => String(value).padStart(width, '0');
const MINUS = '−';

/** m:ss.mmm */
export const lapTime = (ms: number) => {
  const whole = Math.max(0, Math.round(ms));
  return `${Math.floor(whole / 60000)}:${pad(Math.floor((whole % 60000) / 1000), 2)}.${pad(whole % 1000, 3)}`;
};

/** ss.mmm under a minute, else m:ss.mmm */
export const splitTime = (ms: number) => (ms < 60000 ? (Math.max(0, Math.round(ms)) / 1000).toFixed(3) : lapTime(ms));

/** m:ss.t, a race time on the debrief's overtake list */
export const tenthsTime = (ms: number) => {
  const tenths = Math.max(0, Math.round(ms / 100));
  return `${Math.floor(tenths / 600)}:${pad(Math.floor((tenths % 600) / 10), 2)}.${tenths % 10}`;
};

/** 0.284 */
export const seconds3 = (ms: number) => (Math.max(0, ms) / 1000).toFixed(3);

/** +0.8 or −1.2 with the true minus sign, from seconds */
export const towerGap = (seconds: number) => `${seconds < 0 ? MINUS : '+'}${Math.abs(seconds).toFixed(1)}`;

/** +3.412, from milliseconds */
export const gapTime = (ms: number) => `+${seconds3(ms)}`;

/** −50 with the true minus sign, +150 otherwise */
export const signedPoints = (points: number) => `${points < 0 ? MINUS : '+'}${Math.abs(points)}`;
