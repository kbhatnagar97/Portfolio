// Numbers into the strings the HUD shows.

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Race clock: 1:02.4 while running, 1:52.318 with exact milliseconds. */
export const raceClock = (ms: number, exact = false): string => {
  const whole = Math.max(0, Math.floor(ms));
  const minutes = Math.floor(whole / 60000);
  const seconds = Math.floor((whole % 60000) / 1000);
  const fraction = exact ? String(whole % 1000).padStart(3, '0') : String(Math.floor((whole % 1000) / 100));
  return `${minutes}:${pad2(seconds)}.${fraction}`;
};

/** Grouped thousands for points: 1,250. */
export const points = (n: number): string => Math.round(n).toLocaleString('en-US');

/** An sRGB number as a CSS colour. */
export const css = (rgb: number): string => `#${rgb.toString(16).padStart(6, '0')}`;

/** Ink or white, whichever reads better on a livery colour. */
export const inkOn = (rgb: number): string => {
  const linear = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * linear((rgb >> 16) & 255) + 0.7152 * linear((rgb >> 8) & 255) + 0.0722 * linear(rgb & 255);
  // the crossover where black and white text tie on contrast
  return luminance > 0.179 ? '#15121d' : '#ffffff';
};

const MINUS = '−';

/** Points and places with their sign, the minus a true minus: +150, −50, 0. */
export const signed = (n: number): string => (n > 0 ? `+${points(n)}` : n < 0 ? `${MINUS}${points(-n)}` : '0');

/** Seconds to one decimal at most: 12 s, 3.4 s. */
export const tenths = (n: number): string => String(Math.round(n * 10) / 10);
