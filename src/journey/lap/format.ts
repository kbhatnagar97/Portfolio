/** 0.234, for a reaction time in ms. */
export const seconds = (ms: number) => (ms / 1000).toFixed(3);

/** 1:02.481, for a lap clock in ms. */
export const lapClock = (ms: number) => {
  const s = ms / 1000;
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(3).padStart(6, '0')}`;
};
