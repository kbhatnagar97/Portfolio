// A gesture is a generator of timed steps: each step runs for ms of crew time and its tick gets 0 to 1.
export interface IStep {
  ms: number;
  tick?: (k: number) => void;
  // held past ms until this turns true, at most HOLD_MAX_MS more
  until?: () => boolean;
}

export type TGesture = Generator<IStep, void, void>;

export const HOLD_MAX_MS = 2000;

export const wait = (ms: number): IStep => ({ ms });

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const easeOut = (k: number) => 1 - (1 - k) ** 3;
export const easeInOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);
// zero speed and zero acceleration at both ends, so a cursor never jerks off or into a target
export const smoother = (k: number) => k * k * k * (k * (k * 6 - 15) + 10);
// overshoots a little and settles, for things that snap into place
export const easeBack = (k: number) => 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2;
