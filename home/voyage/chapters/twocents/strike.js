// The two dies of the coin, drawn as heights: white stands high, black lies low.
// Heads is the show's own cartoon presenter (the cut-paper man from lib/machines/twocents.js) with the show's name round him. Tails is a big 2 over the paper sun.
// What is drawn here is how high the metal stands, so a round thing is painted as a soft swell, never as an outline.
import { empty } from '../../../lib/painted.js';

const TAU = Math.PI * 2;
const FIELD = 0.2, RIM = 0.9; // how high the flat of the coin and its raised rim stand
const FACE = 'Archivo, system-ui, sans-serif';

const gray = (level) => { const v = Math.round(level * 255); return `rgb(${v},${v},${v})`; };

// One die. Each thing is drawn on a sheet of its own, softened, and pressed onto the die.
// how: 'raise' lifts the die to the sheet where the sheet stands higher, 'cut' presses it down to the sheet, 'add' swells and 'dig' sinks it by what the sheet says
const WAYS = { raise: ['#000', 'lighten'], cut: ['#fff', 'darken'], add: ['#000', 'lighter'], dig: ['#000', 'difference'] };
// x: the brush of the die's own canvas, n dots wide and high. done: the sheets are only needed while it is struck
function die(x, n) {
  const sheet = Object.assign(document.createElement('canvas'), { width: n, height: n }), s = sheet.getContext('2d'), small = document.createElement('canvas'), q = small.getContext('2d');
  x.fillStyle = gray(FIELD);
  x.fillRect(0, 0, n, n);
  // soft: how many pixels wide the slope at its edge is, on a die of 2048
  const strike = (level, soft, draw, how = 'raise') => {
    const [ground, blend] = WAYS[how];
    s.globalCompositeOperation = 'source-over';
    s.fillStyle = ground;
    s.fillRect(0, 0, n, n);
    s.fillStyle = s.strokeStyle = gray(level);
    s.save();
    s.translate(n / 2, n / 2);
    s.scale(n / 2, -n / 2); // the die is drawn in a circle of radius 1, y up
    draw(s, n / 2);
    s.restore();
    const k = Math.round((soft * n) / 4096);
    if (k > 1) {
      const m = Math.ceil(n / k);
      Object.assign(small, { width: m, height: m });
      q.imageSmoothingQuality = 'high';
      q.drawImage(sheet, 0, 0, m, m);
      s.imageSmoothingQuality = 'high';
      s.drawImage(small, 0, 0, n, n);
    }
    x.globalCompositeOperation = blend;
    x.drawImage(sheet, 0, 0);
  };
  return { strike, done() { empty(sheet); empty(small); } };
}

// A soft volume: highest in the middle and falling away ever more steeply toward its edge, as a ball pressed half into the metal does.
// The shape that is filled with it cuts it off where it likes
const BALL = [0, 0.3, 0.5, 0.66, 0.78, 0.87, 0.93, 0.97, 1];
const swell = (s, cx, cy, r, low, high) => {
  const g = s.createRadialGradient(cx, cy, 0, cx, cy, r);
  for (const k of BALL) g.addColorStop(k, gray(low + (high - low) * Math.sqrt(1 - k * k)));
  s.fillStyle = g;
};
// the same for something long: a ridge that is round across. from and to are the two edges it lies between
const ridge = (s, x0, y0, x1, y1, low, high) => {
  const g = s.createLinearGradient(x0, y0, x1, y1);
  for (const k of BALL) { const v = gray(low + (high - low) * Math.sqrt(1 - k * k)); g.addColorStop(0.5 - k / 2, v); g.addColorStop(0.5 + k / 2, v); }
  s.fillStyle = g;
};

const ring = (s, from, to) => { s.beginPath(); s.arc(0, 0, to, 0, TAU); s.arc(0, 0, from, 0, TAU, true); s.fill('evenodd'); };
const disc = (s, x, y, r) => { s.beginPath(); s.arc(x, y, r, 0, TAU); s.fill(); };
// Letters are drawn in pixels, y down: a font smaller than one pixel cannot be asked for. u: how many pixels the die's radius is
const inPixels = (s, u) => { s.save(); s.scale(1 / u, -1 / u); };
// letters standing on a circle, read from outside at the top and from inside at the bottom
const around = (s, u, text, radius, size, { bottom = false, spread = 1 } = {}) => {
  inPixels(s, u);
  s.font = `800 ${size * u}px ${FACE}`;
  s.textAlign = 'center';
  s.textBaseline = 'middle';
  const letters = [...text], widths = letters.map((c) => s.measureText(c).width * spread + size * u * 0.06), all = widths.reduce((a, b) => a + b, 0);
  let at = -all / 2;
  letters.forEach((c, i) => {
    const a = (at + widths[i] / 2) / (radius * u);
    s.save();
    s.rotate(bottom ? -a : a);
    s.translate(0, (bottom ? radius : -radius) * u);
    s.fillText(c, 0, 0);
    s.restore();
    at += widths[i];
  });
  s.restore();
};
const common = (strike, top, bottom) => {
  strike(RIM, 14, (s) => ring(s, 0.905, 0.985));
  strike(0.62, 5, (s) => { for (let i = 0; i < 96; i++) { const a = (i / 96) * TAU; disc(s, Math.cos(a) * 0.868, Math.sin(a) * 0.868, 0.0105); } });
  strike(0.66, 6, (s, u) => { around(s, u, top, 0.74, 0.118, { spread: 1.04 }); around(s, u, bottom, 0.74, 0.104, { bottom: true, spread: 1.02 }); });
  strike(0.58, 5, (s) => { for (const a of [0.03, Math.PI - 0.03]) { s.save(); s.rotate(a); s.translate(0.74, 0); s.rotate(Math.PI / 4); s.fillRect(-0.02, -0.02, 0.04, 0.04); s.restore(); } });
};

// the presenter as a medal would show him: head, hair, coat and tie are round volumes that swell out of the field, not outlines
export function heads(x, n) {
  const { strike, done } = die(x, n);
  common(strike, 'TWO CENTS DAILY', 'ONE QUESTION A DAY');
  // a faint ring of rays behind him, struck low
  strike(0.3, 8, (s) => { for (let i = 0; i < 36; i++) { s.save(); s.rotate((i / 36) * TAU); s.beginPath(); s.moveTo(0.33, 0); s.lineTo(0.6, -0.012); s.lineTo(0.6, 0.012); s.fill(); s.restore(); } });
  const y = 0.1, coat = (s) => { s.beginPath(); s.moveTo(-0.52, -0.56); s.quadraticCurveTo(-0.52, -0.2, -0.2, -0.12); s.lineTo(0.2, -0.12); s.quadraticCurveTo(0.52, -0.2, 0.52, -0.56); s.quadraticCurveTo(0, -0.67, -0.52, -0.56); };
  // shoulders: one broad swell, highest at the chest
  strike(0, 10, (s) => { coat(s); swell(s, 0, -0.5, 0.62, 0.36, 0.64); s.fill(); });
  // the shirt between the lapels lies lower, the lapels fold over it, the tie stands on it
  strike(0.1, 8, (s) => { s.beginPath(); s.moveTo(-0.1, -0.12); s.lineTo(0.1, -0.12); s.lineTo(0.02, -0.56); s.lineTo(-0.02, -0.56); s.fill(); }, 'dig');
  strike(0, 8, (s) => { for (const side of [-1, 1]) { s.beginPath(); s.moveTo(side * 0.1, -0.12); s.lineTo(side * 0.235, -0.17); s.lineTo(side * 0.215, -0.4); s.lineTo(side * 0.03, -0.585); s.closePath(); ridge(s, side * 0.02, -0.3, side * 0.3, -0.36, 0, 0.11); s.fill(); } }, 'add');
  strike(0, 6, (s) => { s.beginPath(); s.moveTo(-0.04, -0.14); s.lineTo(0.04, -0.14); s.lineTo(0.024, -0.215); s.lineTo(0.058, -0.45); s.lineTo(0, -0.52); s.lineTo(-0.058, -0.45); s.lineTo(-0.024, -0.215); s.closePath(); ridge(s, -0.075, 0, 0.075, 0, 0.5, 0.76); s.fill(); });
  strike(0.07, 5, (s) => { s.lineWidth = 0.012; s.beginPath(); s.moveTo(-0.03, -0.218); s.lineTo(0.03, -0.218); s.stroke(); }, 'dig');
  // neck, round across
  strike(0, 8, (s) => { ridge(s, -0.105, 0, 0.105, 0, 0.42, 0.66); s.fillRect(-0.085, -0.2, 0.17, 0.16); });
  // head: a ball, with ears, cheeks, a nose and a chin that swell from it
  strike(0, 8, (s) => { for (const side of [-1, 1]) { swell(s, side * 0.268, y + 0.03, 0.062, 0.4, 0.7); disc(s, side * 0.268, y + 0.03, 0.058); } });
  strike(0, 8, (s) => { swell(s, 0, y + 0.085, 0.292, 0.42, 0.92); disc(s, 0, y + 0.085, 0.275); });
  strike(0, 18, (s) => { for (const side of [-1, 1]) { swell(s, side * 0.15, y - 0.01, 0.085, 0, 0.05); disc(s, side * 0.15, y - 0.01, 0.085); } swell(s, 0, y + 0.045, 0.045, 0, 0.075); disc(s, 0, y + 0.045, 0.045); }, 'add');
  // hair: one thick sweep over the brow, higher than the head, combed in grooves
  const hair = (s) => { s.beginPath(); s.moveTo(-0.295, y + 0.07); s.quadraticCurveTo(-0.33, y + 0.47, 0.04, y + 0.455); s.quadraticCurveTo(0.33, y + 0.43, 0.295, y + 0.07); s.quadraticCurveTo(0.17, y + 0.26, -0.04, y + 0.235); s.quadraticCurveTo(-0.2, y + 0.235, -0.295, y + 0.07); };
  strike(0, 10, (s) => { hair(s); swell(s, 0, y + 0.2, 0.31, 0.62, 1); s.fill(); });
  strike(0.13, 7, (s) => { s.lineWidth = 0.011; s.lineCap = 'round'; for (let i = 0; i < 8; i++) { s.beginPath(); s.moveTo(-0.25 + i * 0.068, y + 0.262 + Math.sin(i) * 0.02); s.quadraticCurveTo(-0.17 + i * 0.066, y + 0.4, -0.03 + i * 0.05, y + 0.43); s.stroke(); } }, 'dig');
  // eyes drilled in, brows above them, and a smile
  strike(0.3, 6, (s) => { for (const side of [-1, 1]) disc(s, side * 0.1, y + 0.105, 0.03); }, 'dig');
  strike(0.05, 8, (s) => { s.lineWidth = 0.018; s.lineCap = 'round'; for (const side of [-1, 1]) { s.beginPath(); s.arc(side * 0.1, y + 0.1, 0.066, Math.PI * (side > 0 ? 0.22 : 0.48), Math.PI * (side > 0 ? 0.52 : 0.78)); s.stroke(); } }, 'add');
  strike(0.22, 6, (s) => { s.lineWidth = 0.017; s.lineCap = 'round'; s.beginPath(); s.arc(0, y + 0.03, 0.095, Math.PI * 1.17, Math.PI * 1.83); s.stroke(); }, 'dig');
  done();
}

// a big 2 over the sun of the show's paper theatre
export function tails(x, n) {
  const { strike, done } = die(x, n);
  common(strike, 'A SIDE TAKEN', 'TWO CENTS');
  strike(0.34, 8, (s) => { s.beginPath(); for (let i = 0; i < 48; i++) { const a = (i / 48) * TAU, r = i % 2 ? 0.44 : 0.615; s.lineTo(Math.cos(a) * r, Math.sin(a) * r); } s.fill(); });
  strike(0.28, 6, (s) => { s.lineWidth = 0.006; for (let i = 0; i < 9; i++) { s.beginPath(); s.arc(0, 0, 0.1 + i * 0.038, 0, TAU); s.stroke(); } }, 'cut');
  // the 2 twice: a broad soft foot it rises from, and its rounded top
  const two = (s, u) => { inPixels(s, u); s.font = `800 ${0.98 * u}px ${FACE}`; s.textAlign = 'center'; s.textBaseline = 'alphabetic'; s.fillText('2', 0, 0.345 * u); s.restore(); };
  strike(0.62, 44, two);
  strike(0.9, 20, two);
  done();
}
