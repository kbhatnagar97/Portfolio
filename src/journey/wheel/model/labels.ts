// The white ink printed on the carbon: button names, rotary scales and the driver's name plate, in one texture.
import { CanvasTexture, SRGBColorSpace } from 'three';
import { WHEEL_BUTTONS } from '../buttons';
import { INK_FONT } from './fonts';
import { PRINT, ROTARIES, rotaryAngle } from './layout';
import { canvas2d } from './textures';

const PX_PER_MM = 6; // about twice the sharpest the wheel is ever shown at
const INK = 'rgba(236,240,248,0.86)';

export const inkTexture = () => {
  const [canvas, x] = canvas2d(PRINT.w * PX_PER_MM, PRINT.h * PX_PER_MM);
  // millimetres from the faceplate centre, y up
  x.translate(canvas.width / 2, canvas.height / 2);
  x.scale(PX_PER_MM, -PX_PER_MM);
  const text = (str: string, px: number, py: number, size: number, color = INK, weight = 700, spacing = 0.06) => {
    x.save();
    x.translate(px, py);
    x.scale(1, -1);
    x.font = `${weight} ${size}px ${INK_FONT}`;
    x.letterSpacing = `${size * spacing}px`;
    x.fillStyle = color;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(str, 0, 0);
    x.restore();
  };
  // each name sits under its button, big enough to read at rest on a desk; above the lower row it would hide under
  // the display bezel
  for (const b of WHEEL_BUTTONS) text(b.code, b.x, b.y - (b.r + 7), 4.8);
  for (const r of ROTARIES) {
    for (let i = 0; i < 12; i++) {
      const a = rotaryAngle(i);
      const on = i === r.pos;
      x.strokeStyle = on ? r.pointer : 'rgba(236,240,248,0.6)';
      x.lineWidth = on ? 0.9 : 0.5;
      x.beginPath();
      x.moveTo(r.x + Math.cos(a) * (r.r + 1.8), r.y + Math.sin(a) * (r.r + 1.8));
      x.lineTo(r.x + Math.cos(a) * (r.r + 3.1), r.y + Math.sin(a) * (r.r + 3.1));
      x.stroke();
      text(String(i + 1), r.x + Math.cos(a) * (r.r + 4.2), r.y + Math.sin(a) * (r.r + 4.2), 2.2, 'rgba(236,240,248,0.55)', 600, 0);
    }
    text(r.label, r.x, r.y + r.r + 8.6, 3, 'rgba(236,240,248,0.7)');
  }
  text('KSHITIJ BHATNAGAR', 0, -72, 2.9, 'rgba(236,240,248,0.5)', 700, 0.32);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  return t;
};
