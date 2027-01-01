// small shared helpers: easing, seeded chance, picture files
import * as THREE from 'three';
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const seg = (t, a, b) => clamp((t - a) / (b - a));
export const smooth = (t) => t * t * (3 - 2 * t);
export const smoother = (t) => t * t * t * (t * (t * 6 - 15) + 10);
export const outCubic = (t) => 1 - Math.pow(1 - t, 3);
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const rng = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
// files come in as blobs, so the page may read their pixels wherever it is framed
export const blob = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(url); return URL.createObjectURL(await r.blob()); };
export const picture = async (url) => { let at = url; try { at = await blob(url); } catch { /* fall back to the plain address */ } return new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(url)); i.src = at; }); };
export const std = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.4, metalness: 0, ...o });
export const FONT = '"Hanken Grotesk", system-ui, sans-serif';

