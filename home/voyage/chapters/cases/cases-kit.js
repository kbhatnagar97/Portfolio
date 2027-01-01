// What every object on the long table is made from: painted pictures, bevelled blocks, and a few honest materials.
import * as THREE from 'three';
import { roundedBox } from '../../../lib/rounded.js';
import { rng } from '../../engine/clock.js';

export const TOP = -1.3; // the height of the table top
// a phone shows a painted sheet on fewer dots than a laptop, so half of them in each direction is enough there
export const fineFor = (small) => (small ? 0.5 : 1);
export const HEAD = 'Archivo', VOICE = '"Instrument Serif"', MONO = '"JetBrains Mono"';

// a picture painted by hand. draw(x, w, h) gets the brush. fine below 1 paints the same picture on fewer dots
export function paint(w, h, draw, { color = true, repeat = false, fine = 1 } = {}) {
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(w * fine), height: Math.round(h * fine) });
  const x = canvas.getContext('2d');
  x.scale(canvas.width / w, canvas.height / h);
  draw(x, w, h);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  map.anisotropy = 8;
  if (repeat) map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
}

export const block = (w, h, d, r = 0.03, steps = 4) => roundedBox(w, h, d, steps, Math.min(r, w / 2, h / 2, d / 2));

// fine speckle, so that no surface is perfectly even
let speckle;
export const grainMap = () => (speckle ||= paint(256, 256, (x, w, h) => {
  const random = rng(11), image = x.createImageData(w, h);
  for (let i = 0; i < w * h; i++) { const v = 150 + random() * 105; image.data.set([v, v, v, 255], i * 4); }
  x.putImageData(image, 0, 0);
}, { color: false, repeat: true }));

const rough = (repeat) => { const map = grainMap().clone(); map.repeat.set(repeat, repeat); map.needsUpdate = true; return map; };
export const metal = (color, roughness = 0.34, repeat = 3) => new THREE.MeshStandardMaterial({ color, metalness: 1, roughness, roughnessMap: rough(repeat) });
export const matte = (color, roughness = 0.7, more = {}) => new THREE.MeshStandardMaterial({ color, roughness, roughnessMap: rough(4), ...more });
export const paper = (map, more = {}) => new THREE.MeshStandardMaterial({ map, roughness: 0.92, ...more });

// a mesh at a place, added to a group
export function put(group, geometry, material, at = [0, 0, 0], turn = [0, 0, 0]) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...at);
  mesh.rotation.set(...turn);
  group.add(mesh);
  return mesh;
}

// letters fitted into a width, for painted labels
export function fitText(x, text, wide, font, most) {
  let size = most;
  x.font = font(size);
  const w = x.measureText(text).width;
  if (w > wide) { size *= wide / w; x.font = font(size); }
  return size;
}
