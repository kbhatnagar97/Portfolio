// Runs the light away from the page's own thread, which is busy bringing the flight in
import { createLight } from './light.js';

let light = null, last = 0;
const frame = (now) => {
  if (!light) return;
  const more = light.step((now - last) / 1000);
  last = now;
  if (more) requestAnimationFrame(frame);
};

const ORDERS = {
  start({ canvas, ...rest }) { light = createLight(canvas, rest); last = performance.now(); frame(last + 16); postMessage(['lit']); },
  leave() { light.leave((flow) => postMessage(['closed', flow])); },
};
addEventListener('message', ({ data: [order, what] }) => {
  try { if (ORDERS[order]) ORDERS[order](what); else light[order](what); } catch { light = null; postMessage(['dark']); }
});
