// Every face drawn into a canvas texture; a texture drawn before its face arrives keeps the fallback font for good.
const FACES = ['400 64px Geist', '600 64px Geist', '700 64px Geist', '500 64px "Geist Mono"', '600 64px "Geist Mono"'];
const TIMEOUT_MS = 2000;

let pending: Promise<void> | null = null;

/** Resolves once the faces load, or after 2 s: a slow font must not hold the lap back. */
export const fontsReady = (): Promise<void> =>
  (pending ??= Promise.race([
    Promise.all(FACES.map((face) => document.fonts.load(face))).then(
      () => {},
      () => {},
    ),
    new Promise<void>((resolve) => setTimeout(resolve, TIMEOUT_MS)),
  ]));
