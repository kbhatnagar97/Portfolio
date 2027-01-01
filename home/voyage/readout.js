// The thin line of numbers at the edge of the picture: which stop this is and what the camera is doing, and the cue that says there is more to scroll.
const IDLE = 6000; // without scrolling for so long, the cue comes back
const two = (n) => String(n).padStart(2, '0');
const signed = (v) => (v < 0 ? '' : ' ') + v.toFixed(2);

export function createReadout({ world, where, reading, cue }) {
  cue.style.transition = 'opacity 700ms ease-out';
  // restedFor: how long nobody has scrolled. mayCue: nothing else has the screen
  return (p, { rate, restedFor, mayCue }) => {
    const one = world.chapterAt(p), { camera, lens } = world.ctx, { x, y, z } = camera.position;
    where.textContent = `${two(world.plan.indexOf(one) + 1)}/${two(world.plan.length)}  ${one.name}`;
    reading.textContent = `camera ${signed(x)} ${signed(y)} ${signed(z)}   focus ${lens.focusAt.toFixed(2)}   ${Math.round(rate)}/s`;
    cue.style.opacity = mayCue && p < world.total - 0.1 && (p < 0.05 || restedFor > IDLE) ? 1 : 0;
    return one;
  };
}
