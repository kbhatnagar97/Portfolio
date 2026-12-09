// Times as the copy shows them: laps as 1:24.312, splits as 22.570, targets as 1:24, gaps as 0.4.
const pad = (value: number, width: number) => String(value).padStart(width, '0');

/** m:ss.mmm */
export const lapTime = (ms: number) => {
  const whole = Math.max(0, Math.round(ms));
  return `${Math.floor(whole / 60000)}:${pad(Math.floor((whole % 60000) / 1000), 2)}.${pad(whole % 1000, 3)}`;
};

/** ss.mmm under a minute, else m:ss.mmm */
export const splitTime = (ms: number) => (ms < 60000 ? (Math.max(0, Math.round(ms)) / 1000).toFixed(3) : lapTime(ms));

/** m:ss.t, for targets and ideal laps */
export const tenthsTime = (ms: number) => {
  const tenths = Math.max(0, Math.round(ms / 100));
  return `${Math.floor(tenths / 600)}:${pad(Math.floor((tenths % 600) / 10), 2)}.${tenths % 10}`;
};

/** m:ss, for the whole second medal thresholds */
export const wholeTime = (ms: number) => {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(seconds / 60)}:${pad(seconds % 60, 2)}`;
};

/** 0.284 */
export const seconds3 = (ms: number) => (Math.max(0, ms) / 1000).toFixed(3);

/** 0.4 */
export const seconds1 = (ms: number) => (Math.max(0, ms) / 1000).toFixed(1);
