// Taking one robot apart the way a real machine comes apart: latches first, then each part along one straight line, one after the other.
// Run it backward and it closes again.
import { seg, smoother } from '../../engine/clock.js';
import { ARM } from './inside.js';

const SWING = 1.78, COVER_OUT = 0.05, COVER_AWAY = 0.24, PACK = 0.3, HEAD = 0.2, SHELL = 0.25; // radians and metres each part travels
// when each part moves, as parts of the whole opening
const WHEN = { latch: [0, 0.1], lift: [0.08, 0.2], swing: [0.16, 0.5], away: [0.42, 0.62], pack: [0.3, 0.62], head: [0.48, 0.74], turn: [0.66, 0.86], shells: [0.6, 0.88], layers: [0.68, 1] };
const MOVED = ['cover', 'pack', 'neckYaw', 'handL', 'handR'];

const home = (robot) => (robot.home ||= Object.fromEntries(MOVED.map((name) => [name, robot.bones[name].position.clone()])));

// k: 0 closed, 1 fully open. Call after act(), which sets the pose. Gives back how far each part has gone
export function openUp(robot, k, moved = {}) {
  const b = robot.bones, at = home(robot), part = (name) => smoother(seg(k, ...WHEN[name]));
  for (const name of MOVED) b[name].position.copy(at[name]);
  moved.latch = part('latch');
  moved.swing = part('swing') * SWING;
  b.cover.position.z += part('lift') * COVER_OUT;
  b.cover.position.x += part('away') * COVER_AWAY;
  b.cover.rotation.set(0, moved.swing, 0);
  moved.pack = part('pack') * PACK;
  b.pack.position.z -= moved.pack;
  moved.head = part('head') * HEAD;
  b.neckYaw.position.y += moved.head;
  b.neckYaw.rotation.y += part('turn') * 0.55;
  moved.shell = part('shells') * SHELL;
  b.handL.position.set(at.handL.x + ARM[0] * moved.shell, at.handL.y + ARM[1] * moved.shell, at.handL.z + ARM[2] * moved.shell);
  b.handR.position.set(at.handR.x - ARM[0] * moved.shell, at.handR.y + ARM[1] * moved.shell, at.handR.z + ARM[2] * moved.shell);
  moved.layers = part('layers');
  return moved;
}
