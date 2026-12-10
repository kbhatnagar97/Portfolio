// Surface textures drawn into canvases at load, so the wheel downloads no image files.
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';

export const canvas2d = (w: number, h: number) => {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('wheel: no 2d canvas');
  return [canvas, ctx] as const;
};

const tiled = (canvas: HTMLCanvasElement, srgb: boolean, anisotropy = 1) => {
  const t = new CanvasTexture(canvas);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = anisotropy;
  if (srgb) t.colorSpace = SRGBColorSpace;
  return t;
};

/** 2x2 twill: tows alternate horizontal and vertical along a diagonal. Albedo, roughness and anisotropy direction. */
export const carbonTextures = (anisotropy: number) => {
  const N = 512;
  const cells = 16; // tows per tile edge
  const s = N / cells;
  const [ca, a] = canvas2d(N, N);
  const [cr, r] = canvas2d(N, N);
  const [cd, d] = canvas2d(N, N);
  a.strokeStyle = 'rgba(255,255,255,0.02)';
  a.lineWidth = 1;
  for (let i = 0; i < cells; i++) {
    for (let j = 0; j < cells; j++) {
      const horizontal = (i + j) % 4 < 2;
      const x = i * s;
      const y = j * s;
      // a tow is bright along its middle and darker where it dives under the crossing tow
      const g = horizontal ? a.createLinearGradient(x, y, x, y + s) : a.createLinearGradient(x, y, x + s, y);
      g.addColorStop(0, '#0a0b0d');
      g.addColorStop(0.5, horizontal ? '#1e2126' : '#191c20');
      g.addColorStop(1, '#0a0b0d');
      a.fillStyle = g;
      a.fillRect(x, y, s, s);
      for (let k = 2; k < s; k += 3) {
        a.beginPath();
        if (horizontal) {
          a.moveTo(x, y + k);
          a.lineTo(x + s, y + k);
        } else {
          a.moveTo(x + k, y);
          a.lineTo(x + k, y + s);
        }
        a.stroke();
      }
      const rg = horizontal ? r.createLinearGradient(x, y, x, y + s) : r.createLinearGradient(x, y, x + s, y);
      rg.addColorStop(0, '#8a8a8a');
      rg.addColorStop(0.5, '#3a3a3a');
      rg.addColorStop(1, '#8a8a8a');
      r.fillStyle = rg;
      r.fillRect(x, y, s, s);
      d.fillStyle = horizontal ? 'rgb(255,128,255)' : 'rgb(128,255,255)';
      d.fillRect(x, y, s, s);
    }
  }
  return { map: tiled(ca, true, anisotropy), roughnessMap: tiled(cr, false, anisotropy), anisotropyMap: tiled(cd, false, anisotropy) };
};

// a height field to a tangent space normal map
const normalFromHeight = (w: number, h: number, height: Float32Array, strength: number) => {
  const [canvas, ctx] = canvas2d(w, h);
  const img = ctx.createImageData(w, h);
  const at = (i: number, j: number) => height[((j + h) % h) * w + ((i + w) % w)];
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const dx = (at(i + 1, j) - at(i - 1, j)) * strength;
      const dy = (at(i, j + 1) - at(i, j - 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const o = (j * w + i) * 4;
      img.data[o] = ((-dx / len) * 0.5 + 0.5) * 255;
      img.data[o + 1] = ((dy / len) * 0.5 + 0.5) * 255;
      img.data[o + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return tiled(canvas, false);
};

/** The grips' dimpled rubber: round dimples on a hex pitch. */
export const dimpleNormal = () => {
  const W = 128;
  const H = 128;
  const P = 16; // dimple pitch in px; odd rows shift by half a pitch
  const hgt = new Float32Array(W * H);
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const row = Math.floor(j / P);
      const ox = row % 2 ? P / 2 : 0;
      const cx = (Math.floor((i - ox) / P) + 0.5) * P + ox;
      const cy = (row + 0.5) * P;
      const dd = Math.hypot(i - cx, j - cy) / (P * 0.36);
      hgt[j * W + i] = dd < 1 ? -Math.cos((dd * Math.PI) / 2) : 0;
    }
  }
  return normalFromHeight(W, H, hgt, 1.6);
};

/** Straight knurling round the rotary knobs. */
export const knurlNormal = () => {
  const W = 256;
  const H = 16;
  const hgt = new Float32Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) hgt[j * W + i] = Math.abs(Math.sin((i / W) * Math.PI * 48));
  return normalFromHeight(W, H, hgt, 2.2);
};

/** A soft white disc, tinted per instance for the light halos. */
export const glowTexture = () => {
  const [canvas, ctx] = canvas2d(128, 128);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new CanvasTexture(canvas);
};
