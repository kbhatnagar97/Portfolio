// Where the first picture is taken from: high over the sea, with the hole's dark middle in the centre of the screen.
// The loading screen ends here and the flight's camera begins here (voyage/chapters/hole.js), so this has to stay one and the same place.
import { tanOf } from '../lib/lens.js';
import { shadowOf } from '../lib/orbits.js';

export const FIRST = { at: [-3.2, 12.6, 7.6], look: [0, 0, 0], fov: 32, roll: -14, shift: [0, 0], tallShift: [0, 0], tallFov: 0.86 };
export const FAR_OFF = 1.26; // the loading screen starts this many times as far away, and comes closer as the page arrives

const length = (v) => Math.hypot(...v), scaled = (v, k) => v.map((x) => x * k), cross = ([a, b, c], [x, y, z]) => [b * z - c * y, c * x - a * z, a * y - b * x];

// the camera as plain numbers. turn: its three axes one after the other, as a shader wants a mat3 that leads from the world into the lens
export function lensAt(W, H, away = 1) {
  const eye = scaled(FIRST.at, away), tan = tanOf(FIRST, W, H), back = scaled(eye, 1 / length(eye)), right0 = cross([0, 1, 0], back), right = scaled(right0, 1 / length(right0)), up = cross(back, right), r = (FIRST.roll * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  const x = right.map((v, i) => v * c + up[i] * s), y = up.map((v, i) => v * c - right[i] * s);
  return { eye, tan, turn: [0, 1, 2].flatMap((i) => [x[i], y[i], back[i]]), ring: shadowOf(length(eye), tan, H / 2) };
}
