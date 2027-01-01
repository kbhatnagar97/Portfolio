// Things more than one chapter needs, loaded once.
import * as THREE from 'three';
import { studio } from '../../lib/objects.js';

export function createStock(renderer) {
  const kept = new Map(), once = (key, make) => { if (!kept.has(key)) kept.set(key, make()); return kept.get(key); };
  const loader = new THREE.TextureLoader();
  const stock = {
    picture: (file, { color = true, wrap = false } = {}) => once(`${file} ${color} ${wrap}`, async () => {
      const t = await loader.loadAsync(file);
      if (color) t.colorSpace = THREE.SRGBColorSpace;
      if (wrap) t.wrapS = THREE.RepeatWrapping;
      t.anisotropy = 8;
      return t;
    }),
    // small maps of the Earth, for the little globes. The big one brings its own
    async earth() { const [day, night, clouds] = await Promise.all([stock.picture('home/img/earth/day-2k.webp'), stock.picture('home/img/earth/night-2k.jpg'), stock.picture('home/img/earth/clouds-2k.jpg', { color: false })]); return { day, night, clouds }; },
    // the soft room that metal and glass reflect
    room: (look = {}) => once('room ' + JSON.stringify(look), () => studio(renderer, look)),
  };
  return stock;
}
