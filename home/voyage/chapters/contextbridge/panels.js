// The two ends of the chat: one clean lit screen at each tower, with the name of one AI on it and no device around it.
// The talk on it is live: the first screen shows the lines as they leave, the second the same lines as they arrive.
import * as THREE from 'three';
import { painted } from '../../../lib/painted.js';
import { roundedBox } from '../../../lib/rounded.js';
import { SPAN } from './bridge.js';
import { tag, TAG_SIZE } from './capsules.js';
import { easeOut, seg, smooth } from '../../engine/clock.js';

export const PANEL = { wide: 2.7, high: 1.86, foot: 0.44, z: SPAN.wide + 0.33 };
const FRAME = 0.07, HEAD = 0.3, SHARP = 480, POP = 0.45; // the edge around the picture, how high the name's band is, pixels for one unit, seconds a new line takes to land
const PAPER = '#f1e7c6';
const ROWS = 3, PITCH = 0.45, GROW = 1.1, EDGE = 0.1; // lines shown at once, how far apart, how much bigger than on a capsule, how far from the side

const headPicture = (who, color, family) => painted(PANEL.wide * SHARP, Math.floor(PANEL.high * SHARP), (c, wide, high) => {
  const band = HEAD * SHARP;
  c.fillStyle = PAPER; c.fillRect(0, 0, wide, high);
  c.fillStyle = color; c.fillRect(0, 0, wide, band);
  c.textBaseline = 'middle';
  c.fillStyle = '#ffffff'; c.font = `800 ${band * 0.52}px ${family}`; c.fillText(who, band * 0.42, band * 0.54);
});

// every line of a talk as a pill, as [mine, words]. Both screens show the same talk, so they share these
export function bubblesOf(talk) {
  const family = getComputedStyle(document.body).fontFamily;
  return talk.map(([mine, words]) => ({ mine, map: tag(words, family, mine) }));
}

// who, color: the AI. bubbles: every line that crosses (see bubblesOf). shown: the lines on it at first, oldest first. x: where along the bridge it stands. turn: how far it faces along the bridge, toward the lens
export function createPanel({ who, color, bubbles, shown, x, turn, paint, steel }) {
  const g = new THREE.Group(), face = new THREE.Group(), family = getComputedStyle(document.body).fontFamily;
  const frame = new THREE.Mesh(roundedBox(PANEL.wide + FRAME * 2, PANEL.high + FRAME * 2, 0.1, 4, 0.045), paint);
  const picture = new THREE.Mesh(new THREE.PlaneGeometry(PANEL.wide, PANEL.high), new THREE.MeshBasicMaterial({ map: headPicture(who, color, family), toneMapped: false }));
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(PANEL.wide * 0.5, 0.035, 0.05), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.4, roughness: 0.3 }));
  // one row more than is shown: the oldest line, on its way out
  const card = new THREE.PlaneGeometry(...TAG_SIZE), rows = Array.from({ length: ROWS + 1 }, () => new THREE.Mesh(card, new THREE.MeshBasicMaterial({ map: bubbles[0].map, alphaTest: 0.5, toneMapped: false })));
  const lines = [shown[0], ...shown], top = PANEL.high / 2 - HEAD - PITCH * 0.62;
  picture.position.z = 0.052;
  lamp.position.set(0, -PANEL.high / 2 - FRAME - 0.012, 0.03);
  face.add(frame, picture, lamp, ...rows);
  face.position.y = PANEL.high / 2 + FRAME;
  face.rotation.x = 0.07; // the lens is lower than the screen
  const posts = [1, -1].map((s) => new THREE.Mesh(new THREE.BoxGeometry(0.06, PANEL.foot + 0.75, 0.06).translate(s * PANEL.wide * 0.36, -(PANEL.foot + 0.75) / 2 + 0.05, -0.02), steel));
  g.add(face, ...posts);
  g.position.set(x, PANEL.foot, PANEL.z);
  g.rotation.y = turn;
  g.userData.holds = bubbles.map(({ map }) => map); // a row shows one at a time, and the others go and come with the stop all the same
  let counted = 0;
  return {
    g,
    // line: the one that left or landed last. count: how many have. ago: seconds since
    set({ line, count, ago }) {
      // scrolling to and fro can bring the same line in twice: it is written once
      if (count !== counted) { counted = count; if (lines.at(-1) !== line) { lines.shift(); lines.push(line); } }
      const k = easeOut(seg(ago, 0, POP));
      rows.forEach((row, i) => {
        const { mine, map } = bubbles[lines[i]], size = GROW * (i === 0 ? 1 - smooth(seg(k, 0, 0.5)) : i === ROWS ? 0.5 + 0.5 * k : 1), side = (PANEL.wide - map.userData.wide * GROW) / 2 - EDGE;
        if (row.material.map !== map) row.material.map = map;
        row.scale.setScalar(Math.max(0.001, size));
        row.position.set(mine ? side : -side, i ? top - (i - k) * PITCH : top + k * PITCH * 0.2, 0.06 + i * 0.002);
      });
      lamp.material.emissiveIntensity = 1.2 + 2.4 * (1 - k);
    },
  };
}
