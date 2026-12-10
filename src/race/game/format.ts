// Times as the game shows them: races as 0:58.318, gaps to the cars around as +0.8 and −1.2 (a true minus sign).
const pad = (value: number, width: number) => String(value).padStart(width, '0');
const MINUS = '−';

/** m:ss.mmm */
export const lapTime = (ms: number) => {
  const whole = Math.max(0, Math.round(ms));
  return `${Math.floor(whole / 60000)}:${pad(Math.floor((whole % 60000) / 1000), 2)}.${pad(whole % 1000, 3)}`;
};

/** +0.8 or −1.2 from seconds */
export const towerGap = (seconds: number) => `${seconds < 0 ? MINUS : '+'}${Math.abs(seconds).toFixed(1)}`;
