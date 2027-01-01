// Things more than one chapter needs, loaded once.
import * as THREE from 'three';
import { studio } from '../../lib/objects.js';

const AS_IN_FILE = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }; // the same dots the plain way hands to the graphics card
let turns = null;

// Some browsers take the order to turn a picture upside down and leave it as it was. Tried once, on two dots
function turnsPictures() {
  turns ||= (async () => {
    if (!globalThis.createImageBitmap) return false;
    const two = new ImageData(new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255]), 1, 2);
    const x = Object.assign(document.createElement('canvas'), { width: 1, height: 2 }).getContext('2d');
    x.drawImage(await createImageBitmap(two, { imageOrientation: 'flipY' }), 0, 0);
    return x.getImageData(0, 0, 1, 1).data[2] > 128;
  })().catch(() => false);
  return turns;
}

// A picture read the plain way is unpacked by the page's own thread at the moment it goes to the graphics card, and the page stands still meanwhile.
// Here it is unpacked away from that thread, already upside down, which is how the card wants it. most: no wider than this many dots
async function unpackedApart(file, most) {
  const answer = await fetch(file);
  if (!answer.ok) throw new Error(`${file} did not arrive: the server said ${answer.status}`);
  const whole = await createImageBitmap(await answer.blob(), { ...AS_IN_FILE, imageOrientation: 'flipY' });
  if (whole.width <= most) return whole;
  const high = Math.round((whole.height * most) / whole.width);
  const less = await createImageBitmap(whole, { ...AS_IN_FILE, resizeWidth: most, resizeHeight: high, resizeQuality: 'high' });
  whole.close();
  return less;
}

async function textureApart(file, most) {
  if (!(await turnsPictures())) return null;
  const texture = new THREE.Texture(await unpackedApart(file, most));
  texture.flipY = false;
  texture.needsUpdate = true;
  return texture;
}

export function createStock(renderer) {
  const kept = new Map();
  // made once and shared. What did not arrive is forgotten, so the next one who asks tries again
  const once = (key, make) => {
    if (!kept.has(key)) { const made = make(); kept.set(key, made); Promise.resolve(made).catch(() => kept.delete(key)); }
    return kept.get(key);
  };
  const loader = new THREE.TextureLoader();
  const stock = {
    // apart: unpacked away from the page's thread, wherever the browser can. The picture's image then lies upside down,
    // so ask for it only where nothing draws that image on a canvas or cuts a piece out of it.
    // most: the widest the picture needs to be here. Only a picture unpacked apart is made smaller
    picture: (file, { color = true, wrap = false, apart = false, most = Infinity } = {}) => once(`${file} ${color} ${wrap} ${apart} ${most}`, async () => {
      const t = (apart && (await textureApart(file, most).catch(() => null))) || (await loader.loadAsync(file));
      if (color) t.colorSpace = THREE.SRGBColorSpace;
      if (wrap) t.wrapS = THREE.RepeatWrapping;
      t.anisotropy = 8;
      return t;
    }),
    // small maps of the Earth, for the little globes. The big one brings its own.
    // The colors of the day map are read from a canvas (lib/sprinkle.js), so these come the plain way
    async earth() { const [day, night, clouds] = await Promise.all([stock.picture('home/img/earth/day-2k.webp'), stock.picture('home/img/earth/night-2k.jpg'), stock.picture('home/img/earth/clouds-2k.jpg', { color: false })]); return { day, night, clouds }; },
    // the soft room that metal and glass reflect
    room: (look = {}) => once('room ' + JSON.stringify(look), () => studio(renderer, look)),
  };
  return stock;
}
