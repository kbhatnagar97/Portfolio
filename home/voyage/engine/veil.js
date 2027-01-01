// The next world comes to you: a glass globe in its color grows from where you pressed until you are inside it, and then thins out over the place you arrive in.
// Used only when two places are too far apart to fly.
import { clamp, easeOut, seg, smooth, smoother } from './clock.js';

export function createVeil(el) {
  let shown = false;
  return {
    // k: 0 nothing, 0.5 the whole screen, 1 nothing. at: [x, y] on the screen. colors: [top, low, the color of the rim]
    set(k, at, [top, low, rim] = []) {
      const on = k > 0 && k < 1;
      if (on !== shown) { shown = on; el.style.visibility = on ? 'visible' : 'hidden'; if (!on) document.documentElement.style.setProperty('--veiled', 0); }
      if (!on) return;
      // the words stand above the globe, so they leave before it covers them
      document.documentElement.style.setProperty('--veiled', (k < 0.5 ? smooth(clamp(k / 0.22)) : 1 - smooth(clamp(seg(k, 0.6, 1)))).toFixed(3));
      const [x, y] = at, far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)), r = smoother(clamp(seg(k, 0, 0.5))) * far * 1.12, place = `circle at ${x.toFixed(0)}px ${y.toFixed(0)}px`, px = (part) => `${(r * part).toFixed(1)}px`;
      const glass = `radial-gradient(${place}, transparent ${px(0.72)}, color-mix(in srgb, ${rim} 24%, transparent) ${px(0.93)}, ${rim} ${px(0.988)}, color-mix(in srgb, #ffffff 70%, ${rim}) ${px(0.996)}, transparent ${px(1)})`;
      el.style.background = `${glass}, linear-gradient(${top}, ${low})`;
      el.style.maskImage = el.style.webkitMaskImage = `radial-gradient(${place}, #000 ${px(0.997)}, transparent ${px(1)})`;
      el.style.opacity = (1 - smooth(easeOut(seg(k, 0.52, 1)) ** 2)).toFixed(3);
    },
  };
}
