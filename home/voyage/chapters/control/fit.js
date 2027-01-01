// Lays a flat piece of the page exactly onto four points of the picture, so the program stays glued to the monitor it runs on while the camera moves.
// Seen straight on it is moved by whole pixels only, which keeps its text as sharp as any page.
const NEAR = 0.004;

export function createFit(el) {
  let last = '';
  return {
    // w, h: the element's own size. Then the corners it should reach, clockwise from the top left
    set(w, h, x0, y0, x1, y1, x2, y2, x3, y3) {
      const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3, den = dx1 * dy2 - dx2 * dy1;
      if (Math.abs(den) < 1e-6) return this.hide();
      const g = (sx * dy2 - dx2 * sy) / den, k = (dx1 * sy - sx * dy1) / den;
      const a = (x1 - x0 + g * x1) / w, d = (y1 - y0 + g * y1) / w, b = (x3 - x0 + k * x3) / h, e = (y3 - y0 + k * y3) / h;
      const flat = Math.abs(g) < 2e-4 && Math.abs(k) < 2e-4 && Math.abs(a - 1) < NEAR && Math.abs(e - 1) < NEAR && Math.abs(b) < NEAR && Math.abs(d) < NEAR;
      const css = flat ? `translate(${Math.round(x0)}px, ${Math.round(y0)}px)` : `matrix3d(${a.toFixed(5)}, ${d.toFixed(5)}, 0, ${(g / w).toFixed(8)}, ${b.toFixed(5)}, ${e.toFixed(5)}, 0, ${(k / h).toFixed(8)}, 0, 0, 1, 0, ${x0.toFixed(2)}, ${y0.toFixed(2)}, 0, 1)`;
      if (css !== last) { last = css; el.style.transform = css; el.style.visibility = ''; }
      return flat;
    },
    hide() { if (last !== 'none') { last = 'none'; el.style.visibility = 'hidden'; } return false; },
  };
}
