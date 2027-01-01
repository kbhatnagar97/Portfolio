// A picture the page paints itself. Its canvas takes as much memory as the picture on the graphics card, so it is emptied as soon as the card has its copy,
// and painted once more if the card ever asks again. So paint has to give the same picture every time: chance comes from a seed made inside it.
import * as THREE from 'three';

// Safari keeps what was painted until the page is closed, unless the canvas is made nothing
export const empty = (canvas) => { canvas.width = canvas.height = 0; };

// paint(x, width, height, canvas). color: false for a picture that is numbers, such as how rough something is
export function painted(width, height, paint, { color = true } = {}) {
  const canvas = Object.assign(document.createElement('canvas'), { width: 0, height: 0 }), map = new THREE.Texture(canvas), [w, h] = [Math.round(width), Math.round(height)];
  Object.defineProperty(map.source, 'data', {
    get() {
      if (!canvas.width) { Object.assign(canvas, { width: w, height: h }); paint(canvas.getContext('2d'), w, h, canvas); }
      return canvas;
    },
  });
  map.onUpdate = () => empty(canvas);
  if (color) map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  map.needsUpdate = true;
  return map;
}
