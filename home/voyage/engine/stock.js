// Things more than one chapter needs, loaded once.
import * as THREE from 'three';
import { studio } from '../../lib/objects.js';

const AS_IN_FILE = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }; // the same dots the plain way hands to the graphics card
const ROOM = { phone: 128, laptop: 256 }; // dots along each side of the soft room. On a phone nothing that mirrors it is large enough to tell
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
async function unpackedApart(packed, most) {
  const whole = await createImageBitmap(packed, { ...AS_IN_FILE, imageOrientation: 'flipY' });
  if (whole.width <= most) return whole;
  const high = Math.round((whole.height * most) / whole.width);
  const less = await createImageBitmap(whole, { ...AS_IN_FILE, resizeWidth: most, resizeHeight: high, resizeQuality: 'high' });
  whole.close();
  return less;
}

// Unpacked, a picture takes twenty times the memory of its file. So only the file stays, and it is unpacked for the moment it goes to the card
async function textureApart(file, most) {
  if (!(await turnsPictures())) return null;
  const answer = await fetch(file);
  if (!answer.ok) throw new Error(`${file} did not arrive: the server said ${answer.status}`);
  const packed = await answer.blob(), texture = new THREE.Texture();
  let onCard = false, coming = null;
  const letGo = () => { texture.image?.close(); texture.image = null; };
  const unpack = () => (coming ||= unpackedApart(packed, most).then((picture) => { texture.image = picture; texture.needsUpdate = true; }).finally(() => { coming = null; }));
  texture.flipY = false;
  texture.onUpdate = () => { onCard = true; letGo(); };
  // unpack: for whoever wants to look at its dots
  Object.assign(texture.userData, { unpack, again: () => (onCard || texture.image ? null : unpack()), drop() { texture.dispose(); onCard = false; letGo(); } });
  return texture;
}

export function createStock(renderer, { small }) {
  const kept = new Map();
  // made once and shared. What did not arrive is forgotten, so the next one who asks tries again
  const once = (key, make) => {
    if (!kept.has(key)) { const made = make(); kept.set(key, made); Promise.resolve(made).catch(() => kept.delete(key)); }
    return kept.get(key);
  };
  const loader = new THREE.TextureLoader();
  const stock = {
    // apart: unpacked away from the page's thread, wherever the browser can. The picture's image then lies upside down and is only there for a moment,
    // so ask for it only where nothing draws that image on a canvas or cuts a piece out of it.
    // most: the widest the picture needs to be here. Only a picture unpacked apart is made smaller
    picture: (file, { color = true, wrap = false, apart = false, most = Infinity } = {}) => once(`${file} ${color} ${wrap} ${apart} ${most}`, async () => {
      const t = (apart && (await textureApart(file, most).catch(() => null))) || (await loader.loadAsync(file));
      if (color) t.colorSpace = THREE.SRGBColorSpace;
      if (wrap) t.wrapS = THREE.RepeatWrapping;
      t.anisotropy = 8;
      return t;
    }),
    // small maps of the Earth, for the little globes. The big one brings its own
    async earth() {
      const map = (name, color = true) => stock.picture(`home/img/earth/${name}`, { color, apart: true, most: small ? 1024 : 2048 });
      const [day, night, clouds] = await Promise.all([map('day-2k.webp'), map('night-2k.webp'), map('clouds-2k.webp', false)]);
      return { day, night, clouds };
    },
    // Gives a scene the soft room that metal and glass reflect. The card paints it, and paints it once more when the scene comes back
    dress(scene, look) {
      const again = () => { scene.environment ||= studio(renderer, { size: small ? ROOM.phone : ROOM.laptop, ...look }); };
      scene.userData.room = { userData: { again, drop() { scene.environment?.renderTarget.dispose(); scene.environment = null; } } };
      again();
    },
  };
  return stock;
}
