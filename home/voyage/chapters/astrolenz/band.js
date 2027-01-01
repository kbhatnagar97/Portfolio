// What stands on the zodiac band: for each of the twelve signs a field of enamel, and on it the sign's mark and its name in raised brass. Degrees are numbered above.
// It is painted soft on purpose. The shader cuts it at its middle grey, so the edges stay clean at any distance and a little slope is left for the light.
import * as THREE from 'three';
import { empty, painted } from '../../../lib/painted.js';
import { SIGNS } from './ephemeris.js';

// one color of enamel for each sign: fire warm, earth green, air pale and blue, water deep
export const ENAMEL = ['#c22a22', '#1f7a45', '#d99a12', '#1b6fae', '#e0611a', '#4f8426', '#c2457a', '#6a2488', '#cc3a1e', '#1f4f77', '#1596ab', '#3d43ba'];

// the twelve marks, each drawn with a round pen inside a square of two by two
const circle = (x, y, r) => `M ${x - r} ${y} a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0`;
const MARKS = [
  'M -0.7 -0.3 C -0.7 -0.9 -0.05 -0.9 0 -0.15 L 0 0.8 M 0.7 -0.3 C 0.7 -0.9 0.05 -0.9 0 -0.15',
  `${circle(0, 0.3, 0.42)} M -0.68 -0.8 C -0.55 -0.2 0.55 -0.2 0.68 -0.8`,
  'M -0.3 -0.62 L -0.3 0.62 M 0.3 -0.62 L 0.3 0.62 M -0.72 -0.8 Q 0 -0.48 0.72 -0.8 M -0.72 0.8 Q 0 0.48 0.72 0.8',
  `${circle(-0.42, -0.26, 0.2)} M -0.62 -0.36 C -0.4 -0.9 0.45 -0.8 0.76 -0.42 ${circle(0.42, 0.26, 0.2)} M 0.62 0.36 C 0.4 0.9 -0.45 0.8 -0.76 0.42`,
  `${circle(-0.42, 0.22, 0.22)} M -0.22 0.14 C -0.55 -0.9 0.55 -0.95 0.36 -0.15 C 0.26 0.25 0.2 0.62 0.45 0.72 C 0.6 0.77 0.72 0.66 0.76 0.5`,
  'M -0.76 -0.6 L -0.76 0.5 M -0.76 -0.3 C -0.7 -0.7 -0.3 -0.7 -0.3 -0.3 L -0.3 0.5 M -0.3 -0.3 C -0.25 -0.7 0.16 -0.7 0.16 -0.3 L 0.16 0.5 M 0.16 -0.2 C 0.5 -0.62 0.82 -0.1 0.5 0.3 C 0.35 0.5 0.1 0.7 -0.05 0.86',
  'M -0.76 0.62 L 0.76 0.62 M -0.76 0.2 L -0.3 0.2 C -0.62 -0.72 0.62 -0.72 0.3 0.2 L 0.76 0.2',
  'M -0.76 -0.6 L -0.76 0.5 M -0.76 -0.3 C -0.7 -0.7 -0.3 -0.7 -0.3 -0.3 L -0.3 0.5 M -0.3 -0.3 C -0.25 -0.7 0.16 -0.7 0.16 -0.3 L 0.16 0.42 C 0.16 0.72 0.5 0.76 0.76 0.5 M 0.52 0.4 L 0.79 0.47 L 0.72 0.74',
  'M -0.7 0.7 L 0.7 -0.7 M 0.12 -0.7 L 0.7 -0.7 L 0.7 -0.12 M -0.46 -0.04 L 0.04 0.46',
  `M -0.8 -0.55 C -0.6 -0.6 -0.5 -0.3 -0.45 0.4 M -0.45 -0.1 C -0.4 -0.7 0.1 -0.7 0.1 -0.1 L 0.1 0.45 C 0.1 0.75 -0.1 0.86 -0.26 0.8 ${circle(0.42, 0.36, 0.27)}`,
  'M -0.8 -0.2 L -0.45 -0.5 L -0.15 -0.2 L 0.15 -0.5 L 0.45 -0.2 L 0.8 -0.5 M -0.8 0.4 L -0.45 0.1 L -0.15 0.4 L 0.15 0.1 L 0.45 0.4 L 0.8 0.1',
  'M -0.62 -0.8 C -0.2 -0.3 -0.2 0.3 -0.62 0.8 M 0.62 -0.8 C 0.2 -0.3 0.2 0.3 0.62 0.8 M -0.62 0 L 0.62 0',
].map((d) => new Path2D(d));

// where things stand across the band, as parts of its width counted from the lower edge. The shader's grooves use the same numbers
export const ACROSS = { ticks: 0.1, lines: [0.14, 0.17, 0.77, 0.8], field: [0.215, 0.725], numbers: 0.85 };
const HALF = 6, RAISED = '#ff0000', GLASS = '#00ff00', SOFT = 0.0045; // how soft the edges are painted, as a part of the band's width

// wide: pixels for half of the ring. long, high: the size of that half on the band, in the scene's measure
export function paintBand({ wide = 4096, tall = 512, long, high }) {
  // one half of the ring. s: the brush of the soft picture that is kept
  const paint = (half) => (s) => {
    const sharp = Object.assign(document.createElement('canvas'), { width: wide, height: tall }), x = sharp.getContext('2d'), u = wide / long, cell = long / HALF;
    x.fillStyle = '#000';
    x.fillRect(0, 0, wide, tall);
    // from here on the pen works in the scene's measure, x along the band and y up across it
    x.setTransform(u, 0, 0, -tall / high, 0, tall);
    x.globalCompositeOperation = 'lighter';
    Object.assign(x, { lineCap: 'round', lineJoin: 'round', textAlign: 'center', textBaseline: 'middle' });
    const [low, top] = ACROSS.field.map((v) => v * high), mid = (low + top) / 2, deep = top - low;
    // letters are written upright, so the page is turned back for them
    const write = (text, at, y, size, weight, family, spaced = 0) => { x.save(); x.translate(at, y); x.scale(1 / u, -1 / u); x.font = `${weight} ${size * u}px ${family}`; x.letterSpacing = `${spaced * size * u}px`; x.fillText(text, 0, 0); x.restore(); };
    for (let i = 0; i < HALF; i++) {
      const sign = half * HALF + i, left = i * cell, pad = cell * 0.045;
      x.fillStyle = GLASS;
      x.beginPath();
      x.roundRect(left + pad, low, cell - pad * 2, deep, deep * 0.5);
      x.fill();
      x.strokeStyle = x.fillStyle = RAISED;
      // a thin wall of brass just inside the edge of the enamel, as a goldsmith solders it on
      x.lineWidth = deep * 0.026;
      x.beginPath();
      x.roundRect(left + pad + deep * 0.075, low + deep * 0.075, cell - pad * 2 - deep * 0.15, deep * 0.85, deep * 0.425);
      x.stroke();
      // the mark, in a ring of its own
      const r = deep * 0.3, cx = left + pad + deep * 0.5;
      x.save();
      x.translate(cx, mid);
      x.lineWidth = deep * 0.035;
      x.beginPath();
      x.arc(0, 0, deep * 0.41, 0, Math.PI * 2);
      x.stroke();
      x.scale(r, -r);
      x.lineWidth = 0.2;
      x.stroke(MARKS[sign]);
      x.restore();
      write(SIGNS[sign].toUpperCase(), left + pad + deep + (cell - pad * 2 - deep * 1.45) / 2, mid - deep * 0.02, deep * 0.46, 400, '"Instrument Serif"', 0.14);
      // a bead where the field ends, and the tens of degrees above
      x.beginPath();
      x.arc(left + cell - pad - deep * 0.42, mid, deep * 0.05, 0, Math.PI * 2);
      x.fill();
      for (const tens of [10, 20]) write(String(tens), left + (tens / 30) * cell, ACROSS.numbers * high, high * 0.08, 600, 'Archivo');
    }
    s.filter = `blur(${Math.max(1, SOFT * tall).toFixed(1)}px)`;
    s.drawImage(sharp, 0, 0);
    empty(sharp);
  };
  return [0, 1].map((half) => {
    const map = painted(wide, tall, paint(half), { color: false });
    // the shader reads red and green only, so the card keeps two numbers a dot and not four
    map.format = THREE.RGFormat;
    map.anisotropy = 16;
    // painting a half again takes 30 ms and more, too long while someone scrolls. So the card keeps it when the stop is far, and only the canvas goes
    map.userData.drop = () => {};
    return map;
  });
}
