// The paint on a robot's chest and back: its color, its number, its name plate, the seams of the doors, screws and a warning in the owner's own words.
// One picture for each robot, laid on from the front (left half) and from the back (right half).
import * as THREE from 'three';
import { WINDOW } from './body.js';

const HEAD = 'Archivo, system-ui, sans-serif', MONO = '"JetBrains Mono", ui-monospace, monospace';
const INK = '#16181c';

// chest: the cover's box in the model's own measure, [[x, y], [x, y]]
export function paintRobot(member, chest, { small = false } = {}) {
  const W = small ? 512 : 1024, H = small ? 640 : 1280, canvas = Object.assign(document.createElement('canvas'), { width: W * 2, height: H }), x = canvas.getContext('2d');
  const dark = new THREE.Color(member.shell).getHSL({}).l < 0.4, ink = dark ? '#e9e6df' : INK, u = W / 1024;
  // from the model's measure to the picture
  const px = (mx) => ((mx - chest[0][0]) / (chest[1][0] - chest[0][0])) * W, py = (my) => (1 - (my - chest[0][1]) / (chest[1][1] - chest[0][1])) * H;
  const text = (words, at, size, { font = HEAD, weight = 700, color = ink, align = 'left', stretch = 'normal', track = 0 } = {}) => { x.font = `${weight} ${size * u}px ${font}`; x.fontStretch = stretch; x.letterSpacing = `${track * size * u}px`; x.fillStyle = color; x.textAlign = align; x.textBaseline = 'alphabetic'; x.fillText(words, at[0], at[1]); };
  const screw = (cx, cy, r = 7 * u, turn = 0.6) => {
    x.fillStyle = 'rgba(20,22,26,0.5)'; x.beginPath(); x.arc(cx, cy, r * 1.25, 0, 7); x.fill();
    const g = x.createLinearGradient(cx - r, cy - r, cx + r, cy + r); g.addColorStop(0, '#f2f3f4'); g.addColorStop(1, '#7d8289');
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill();
    x.strokeStyle = '#2b2e33'; x.lineWidth = r * 0.34; x.beginPath(); x.moveTo(cx - Math.cos(turn) * r * 0.7, cy - Math.sin(turn) * r * 0.7); x.lineTo(cx + Math.cos(turn) * r * 0.7, cy + Math.sin(turn) * r * 0.7); x.stroke();
  };
  const seam = (draw, wide = 3) => { x.lineWidth = wide * u; x.strokeStyle = 'rgba(12,14,18,0.62)'; draw(); x.stroke(); x.save(); x.translate(0, 1.6 * u); x.lineWidth = u; x.strokeStyle = 'rgba(255,255,255,0.3)'; draw(); x.stroke(); x.restore(); };

  // ---- front ----
  x.save(); x.beginPath(); x.rect(0, 0, W, H); x.clip();
  // the yoke across the shoulders, in the robot's own color
  x.fillStyle = member.accent; x.beginPath(); x.moveTo(0, py(2.0)); x.lineTo(W, py(2.0)); x.lineTo(W, py(2.2)); x.lineTo(0, py(2.2)); x.fill();
  x.fillStyle = member.accent; x.fillRect(0, py(1.5), W, 10 * u);
  // the door over the chest, with its hinge on our right and three latches on our left
  const [cx, cy] = WINDOW.at, [hx, hy] = WINDOW.half, door = [px(cx - hx - 0.02), py(cy + hy + 0.02), px(cx + hx + 0.02) - px(cx - hx - 0.02), py(cy - hy - 0.02) - py(cy + hy + 0.02)];
  seam(() => { x.beginPath(); x.roundRect(...door, 46 * u); });
  for (const k of [0.16, 0.5, 0.84]) {
    const ly = door[1] + door[3] * k, lx = door[0] + 30 * u;
    x.fillStyle = 'rgba(14,16,20,0.75)'; x.beginPath(); x.arc(lx, ly, 17 * u, 0, 7); x.fill();
    screw(lx, ly, 12 * u, 0);
    x.strokeStyle = member.accent; x.lineWidth = 3 * u; x.beginPath(); x.arc(lx, ly, 23 * u, -0.6, 1.2); x.stroke();
    const hinge = door[0] + door[2] - 6 * u;
    x.fillStyle = '#6f757d'; x.beginPath(); x.roundRect(hinge - 12 * u, ly - 34 * u, 26 * u, 68 * u, 6 * u); x.fill();
    screw(hinge + u, ly - 20 * u, 5 * u, 1.2); screw(hinge + u, ly + 20 * u, 5 * u, 2.2);
  }
  text('OPEN', [door[0] + 58 * u, door[1] + door[3] * 0.16 + 7 * u], 17, { font: MONO, weight: 500, color: member.accent });
  // number and name
  text(member.number, [door[0] + door[2] - 44 * u, door[1] + door[3] - 44 * u], 250, { weight: 800, stretch: '75%', align: 'right', track: -0.03, color: dark ? member.accent : ink });
  const plate = [door[0] + 66 * u, door[1] + door[3] * 0.3, 330 * u, 96 * u];
  x.fillStyle = '#1b1d21'; x.beginPath(); x.roundRect(...plate, 8 * u); x.fill();
  x.strokeStyle = '#8c9199'; x.lineWidth = 2 * u; x.stroke();
  text(member.name.replace('Self-Improving ', '').toUpperCase(), [plate[0] + 18 * u, plate[1] + 42 * u], 27, { weight: 700, color: '#f1eee7', stretch: '88%', track: 0.03 });
  text(member.sub || `${member.steps} STEPS`, [plate[0] + 18 * u, plate[1] + 76 * u], 19, { font: MONO, weight: 500, color: member.accent });
  screw(plate[0] + plate[2] - 16 * u, plate[1] + 16 * u, 5 * u); screw(plate[0] + plate[2] - 16 * u, plate[1] + plate[3] - 16 * u, 5 * u, 2);
  // the warning
  const warn = [door[0] + 66 * u, door[1] + door[3] * 0.3 + 124 * u, 250 * u, 84 * u];
  x.fillStyle = '#f3c318'; x.beginPath(); x.roundRect(...warn, 5 * u); x.fill();
  x.fillStyle = INK; x.beginPath(); x.moveTo(warn[0] + 16 * u, warn[1] + 62 * u); x.lineTo(warn[0] + 40 * u, warn[1] + 20 * u); x.lineTo(warn[0] + 64 * u, warn[1] + 62 * u); x.fill();
  text('!', [warn[0] + 40 * u, warn[1] + 57 * u], 30, { weight: 800, color: '#f3c318', align: 'center' });
  member.warn.forEach((line, i) => text(line, [warn[0] + 78 * u, warn[1] + 36 * u + i * 26 * u], 18.5, { weight: 800, color: INK, stretch: '80%' }));
  // seams and screws of the shell itself
  seam(() => { x.beginPath(); x.moveTo(0, py(1.535)); x.lineTo(W, py(1.535)); }, 2.5);
  for (const sx of [0.06, 0.94]) for (const sy of [1.46, 1.58, 1.95]) screw(sx * W, py(sy), 7 * u, sx * 9 + sy * 4);
  text('HINGE', [door[0] + door[2] + 22 * u, door[1] + door[3] * 0.5 + 6 * u], 15, { font: MONO, weight: 500, color: ink });
  text(`UNIT ${member.number}`, [W * 0.1, py(1.47)], 17, { font: MONO, weight: 500, color: ink });
  text('KSHITIJ BHATNAGAR', [W * 0.9, py(1.47)], 17, { font: MONO, weight: 500, color: ink, align: 'right' });
  x.restore();

  // ---- back: the pack ----
  x.save(); x.translate(W, 0); x.beginPath(); x.rect(0, 0, W, H); x.clip();
  x.fillStyle = member.accent; x.fillRect(0, H * 0.06, W, H * 0.085);
  text(member.number, [W * 0.5, H * 0.66], 420, { weight: 800, stretch: '75%', align: 'center', track: -0.03, color: dark ? member.accent : ink });
  text(member.name.replace('Self-Improving ', '').toUpperCase(), [W * 0.5, H * 0.74], 38, { weight: 700, align: 'center', stretch: '88%', track: 0.04 });
  for (let i = 0; i < 9; i++) { x.fillStyle = 'rgba(12,14,18,0.7)'; x.beginPath(); x.roundRect(W * 0.22, H * (0.8 + i * 0.014), W * 0.56, H * 0.007, 4 * u); x.fill(); }
  seam(() => { x.beginPath(); x.roundRect(W * 0.1, H * 0.19, W * 0.8, H * 0.76, 60 * u); });
  for (const sx of [0.15, 0.85]) for (const sy of [0.24, 0.57, 0.9]) screw(sx * W, sy * H, 8 * u, sx * 5 + sy * 7);
  x.restore();

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}
