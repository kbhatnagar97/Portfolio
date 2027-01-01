// The place: a warm floor that is lost in the light a little way out, his photo as a large framed print standing on it, whole and plain, and his name in giant letters far behind.
import * as THREE from 'three';
import { block, fineFor, matte, metal, paint, put } from '../cases/cases-kit.js';
import { createLettering } from '../../engine/lettering.js';
import { drift } from '../../engine/clock.js';

export const FLOOR = -1.7;
export const PHOTO = { at: [3.7, 0.95, 0], wide: 4.0, high: 5.0, turn: -0.1 }; // 480 by 600: four to five, kept whole
export const PHOTO_TOP = PHOTO.at[1] + PHOTO.high / 2 + 0.13; // where the astronaut sits
const MAT = 0.11, RIM = 0.045; // the pale card around the photo, and the brass around the card
const GROUND = { wide: 60, clear: 0.42, gone: 0.86 }; // the floor is whole up to this part of its radius, and gone by that
// two thin pale hoops far around everything, like orbits. They are lighter than the room, so out of focus they read as light, not as smudges. They turn slowly and for ever: radius, tilt in x and z, and turns of an angle a second
const HOOPS = [{ wide: 15.5, tilt: [1.16, 0.32], speed: 0.021 }, { wide: 20, tilt: [1.3, -0.5], speed: -0.014 }], HOOPS_AT = [4.6, 3.2, -12];

const LETTERS = [
  // text, height, place, color, how far it drifts by itself
  { text: 'Kshitij', high: 5, at: [-0.4, 10.6, -31], color: '#efab6c', drifts: 0.5, stretch: 'condensed' },
];

// the floor fades into the room, so there is no line where it ends
const fading = (small) => paint(512, 512, (x, w) => {
  const fade = x.createRadialGradient(w / 2, w / 2, (w / 2) * GROUND.clear, w / 2, w / 2, (w / 2) * GROUND.gone);
  fade.addColorStop(0, '#fff'); fade.addColorStop(1, '#000');
  x.fillStyle = fade; x.fillRect(0, 0, w, w);
}, { color: false, fine: fineFor(small) });

export async function createPlace({ stock, small }) {
  const group = new THREE.Group();

  const ground = put(group, new THREE.CircleGeometry(GROUND.wide / 2, 96), new THREE.MeshStandardMaterial({ color: '#f1b47a', roughness: 0.62, alphaMap: fading(small), transparent: true, depthWrite: false }), [4, FLOOR, -8], [-Math.PI / 2, 0, 0]);
  ground.renderOrder = -3;

  // his photo, as it is: a print on pale card in a thin brass frame, on a low step
  const photo = await stock.picture('home/img/me.webp', { apart: true }), print = new THREE.Group(), brass = metal('#c79a45', 0.32), card = matte('#fbf4e8', 0.8), plaster = matte('#f6e3cb', 0.86);
  const face = put(print, new THREE.PlaneGeometry(PHOTO.wide, PHOTO.high), new THREE.MeshBasicMaterial({ map: photo, color: '#ededed', toneMapped: false }), [0, 0, 0.066]);
  put(print, block(PHOTO.wide + MAT * 2, PHOTO.high + MAT * 2, 0.12, 0.012), card);
  put(print, block(PHOTO.wide + (MAT + RIM) * 2, PHOTO.high + (MAT + RIM) * 2, 0.2, 0.03), brass, [0, 0, -0.06]);
  const stepHigh = PHOTO.at[1] - PHOTO.high / 2 - MAT - RIM - FLOOR;
  put(print, block(PHOTO.wide + 1.0, stepHigh, 1.3, 0.04), plaster, [0, -PHOTO.high / 2 - MAT - RIM - stepHigh / 2 + 0.002, -0.05]);
  print.position.set(...PHOTO.at);
  print.rotation.y = PHOTO.turn;
  group.add(print);

  const pale = new THREE.MeshBasicMaterial({ color: '#ffe9c4', toneMapped: false });
  const hoops = HOOPS.map(({ wide, tilt, speed }) => {
    const hoop = new THREE.Group(), ring = put(hoop, new THREE.TorusGeometry(wide, 0.035, 8, 220), pale), bead = put(ring, new THREE.SphereGeometry(0.16, 20, 14), brass, [wide, 0, 0]);
    hoop.position.set(...HOOPS_AT);
    hoop.rotation.set(tilt[0], 0, tilt[1]);
    group.add(hoop);
    return { ring, bead, speed };
  });

  const words = LETTERS.map(({ text, at, drifts, ...looks }) => {
    const row = createLettering(text, looks);
    row.mesh.position.set(...at);
    row.mesh.renderOrder = -2;
    group.add(row.mesh);
    return { ...row, at, drifts };
  });

  return {
    group, print, face, ground,
    far: hoops.flatMap((hoop) => [hoop.ring, hoop.bead]), // too far from everything to throw a shadow on it
    // eye: where the camera is, in the chapter's own space
    set(ctx, eye) {
      // the print leans a very little toward the pointer, as a thing on a stand would if you walked past it
      print.rotation.y = PHOTO.turn + ctx.ptr.sx * 0.05;
      for (const hoop of hoops) hoop.ring.rotation.z = ctx.t * hoop.speed;
      for (let i = 0; i < words.length; i++) {
        const row = words[i];
        row.mesh.position.x = row.at[0] + drift(ctx.t * 0.3, i + 9) * row.drifts - ctx.ptr.sx * 0.5;
        row.mesh.position.y = row.at[1] + drift(ctx.t * 0.24, i + 4) * 0.12;
        // a word right in front of the lens would hide everything, so it thins out as you come to it
        row.u.amount.value = Math.min(1, Math.max(0, (eye.z - row.at[2] - 3) / 8));
      }
    },
  };
}
