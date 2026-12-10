// The faces drawn into the wheel's canvas textures. A texture drawn before its face arrives keeps the fallback for good.

export const INK_FONT = 'Geist, system-ui, sans-serif';
export const DISPLAY_FONT = 'Saira, Geist, system-ui, sans-serif';

const FACES = ['700 40px Geist', '600 40px Geist', 'italic 900 40px Saira'];
const TIMEOUT_MS = 2000;

/** Resolves once the faces load, or after 2 s: a slow font must not hold the wheel back. */
export const fontsReady = (): Promise<void> =>
  Promise.race([
    Promise.all(FACES.map((face) => document.fonts.load(face, 'AZ'))).then(
      () => undefined,
      () => undefined,
    ),
    new Promise<void>((resolve) => setTimeout(resolve, TIMEOUT_MS)),
  ]);
