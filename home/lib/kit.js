// small shared helpers: easing, seeded chance, canvas textures, words in 3D
import * as THREE from 'three';
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const seg = (t, a, b) => clamp((t - a) / (b - a));
export const smooth = (t) => t * t * (3 - 2 * t);
export const smoother = (t) => t * t * t * (t * (t * 6 - 15) + 10);
export const outCubic = (t) => 1 - Math.pow(1 - t, 3);
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const rng = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
export const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
export const tex = (image, srgb = true) => { const t = new THREE.CanvasTexture(image); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
// files come in as blobs, so the page may read their pixels wherever it is framed
export const blob = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(url); return URL.createObjectURL(await r.blob()); };
export const picture = async (url) => { let at = url; try { at = await blob(url); } catch { /* fall back to the plain address */ } return new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(url)); i.src = at; }); };
export const std = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.4, metalness: 0, ...o });
export const FONT = '"Hanken Grotesk", system-ui, sans-serif';

// a line of words that always faces the camera; height is in scene units
export function words(text, { size = 0.16, color = '#f6efe4', bg = null, weight = 500, dot = null, line = null } = {}) {
  const px = 56, [c, x] = canvas(8, 8);
  const font = `${weight} ${px}px ${FONT}`; x.font = font;
  const pad = bg || line ? 30 : 6, d = dot ? 34 : 0, w = Math.ceil(x.measureText(text).width) + pad * 2 + d, h = bg || line ? 96 : 72;
  c.width = w; c.height = h; x.font = font;
  if (bg || line) { x.beginPath(); x.roundRect(2, 2, w - 4, h - 4, 46); if (bg) { x.fillStyle = bg; x.fill(); } if (line) { x.strokeStyle = line; x.lineWidth = 3; x.stroke(); } }
  if (dot) { x.fillStyle = dot; x.beginPath(); x.arc(pad + 10, h / 2, 11, 0, 7); x.fill(); }
  x.fillStyle = color; x.textBaseline = 'middle'; x.fillText(text, pad + d, h / 2 + 3);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(c), transparent: true, depthWrite: false, toneMapped: false }));
  const k = size / px; s.scale.set(w * k, h * k, 1); s.userData = { w: w * k, h: h * k }; return s;
}
