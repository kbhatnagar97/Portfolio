// The conversations that cross: small lit capsules on the rail along the girder, each carrying one line of a real chat.
// A capsule drops out of the first AI's screen in its colour, rides the rail, and rises into the second's screen in that one's colour, where it is counted.
import * as THREE from 'three';
import { painted } from '../../../lib/painted.js';
import { RAIL, SPAN } from './bridge.js';
import { clamp, seg, smooth } from '../../engine/clock.js';

export const ENDS = { from: -SPAN.half + 1.25, to: SPAN.half - 1.25 };
const COUNT = 5, SPEED = 0.42, DOCK = 0.9; // how many are on the bridge at once, how fast they go by themselves, how far from an end one leaves or joins the rail
export const TAG_SIZE = [2.15, 0.25];
const TAG = { wide: TAG_SIZE[0], high: TAG_SIZE[1], lift: 0.31, sharp: 420 };
const LONG = ENDS.to - ENDS.from;

const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d'); // only for measuring

// one line of the chat as a pill. dark: the visitor's own words, pale on dark
export function tag(line, family, dark = false) {
  const across = TAG.wide * TAG.sharp, h = TAG.high * TAG.sharp;
  const write = (c, size) => { c.font = `600 ${size}px ${family}`; return c.measureText(line).width + h * 0.9; };
  const fits = Math.min(1, across / write(pen, h * 0.44)), wide = write(pen, h * 0.44 * fits); // a long line is set smaller, never cut
  const map = painted(across, h, (c) => {
    write(c, h * 0.44 * fits);
    c.fillStyle = dark ? '#14110a' : '#fffdf4';
    c.beginPath(); c.roundRect((across - wide) / 2, h * 0.06, wide, h * 0.88, h * 0.44); c.fill();
    c.fillStyle = dark ? '#fffdf4' : '#14110a'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(line, across / 2, h * 0.53);
  });
  map.userData.wide = wide / TAG.sharp;
  return map;
}

// rise: how far over the rail the screens' lower edges hang
export function createCapsules({ lines, from, to, rise }) {
  const g = new THREE.Group(), family = getComputedStyle(document.body).fontFamily, pill = new THREE.CapsuleGeometry(0.095, 0.4, 6, 16).rotateZ(Math.PI / 2);
  const shoe = new THREE.BoxGeometry(0.2, 0.05, 0.1).translate(0, 0, -0.1), steel = new THREE.MeshStandardMaterial({ color: '#b4bac4', metalness: 1, roughness: 0.3 });
  const first = new THREE.Color(from), last = new THREE.Color(to), white = new THREE.Color('#fff6dc'), tags = lines.map((line) => tag(line, family)), card = new THREE.PlaneGeometry(TAG.wide, TAG.high);
  const all = Array.from({ length: COUNT }, (_, i) => {
    const glow = new THREE.MeshStandardMaterial({ roughness: 0.25, emissiveIntensity: 1.6 }), one = new THREE.Group();
    const line = (COUNT - 1 - i) % tags.length; // the one furthest along carries the first line
    const label = new THREE.Mesh(card, new THREE.MeshBasicMaterial({ map: tags[line], alphaTest: 0.5, toneMapped: false }));
    label.position.set(0, TAG.lift, 0.02);
    one.add(new THREE.Mesh(pill, glow), new THREE.Mesh(shoe, steel), label);
    one.position.set(0, RAIL.y, RAIL.z + 0.11);
    g.add(one);
    return { one, glow, label, lap: 0, start: (i / COUNT) * LONG, line };
  });
  g.userData.holds = tags; // a capsule shows one at a time, and the others go and come with the stop all the same
  const live = {
    g, carried: 0, all,
    // the line that left last and the one that arrived last, how many have, and how many seconds ago
    out: { line: COUNT - 1, count: 0, ago: 9 }, in: { line: tags.length - 1, count: 0, ago: 9 },
    // push: how far the scroll has carried them, on top of their own pace
    set(t, push, dt) {
      live.out.ago += dt; live.in.ago += dt;
      for (const cap of all) {
        const way = cap.start + t * SPEED + push, lap = Math.floor(way / LONG), x = ENDS.from + ((way % LONG) + LONG) % LONG, k = seg(x, ENDS.from, ENDS.to);
        if (lap !== cap.lap) {
          // taken in at the far tower: the next one out of the laptop carries the next line of the chat
          if (lap > cap.lap) { live.carried += 1; Object.assign(live.in, { line: cap.line, count: live.in.count + 1, ago: 0 }); }
          cap.line = (((cap.line + (lap - cap.lap) * COUNT) % tags.length) + tags.length) % tags.length;
          cap.label.material.map = tags[cap.line];
          if (lap > cap.lap) Object.assign(live.out, { line: cap.line, count: live.out.count + 1, ago: 0 });
          cap.lap = lap;
        }
        // near an end it hangs between the rail and the screen it comes out of or goes into
        const docked = 1 - smooth(clamp(Math.min(x - ENDS.from, ENDS.to - x) / DOCK));
        cap.x = x;
        cap.one.position.set(x, RAIL.y + rise * docked * docked, RAIL.z + 0.11);
        cap.one.scale.setScalar(Math.max(0.001, 1 - docked ** 3));
        cap.label.scale.setScalar(Math.max(0.001, 1 - smooth(clamp(docked * 2.2))));
        cap.glow.emissive.lerpColors(first, last, smooth(seg(k, 0.35, 0.65)));
        cap.glow.color.lerpColors(cap.glow.emissive, white, 0.45);
        cap.glow.emissiveIntensity = 1.3 + 0.35 * Math.sin(t * 3 + cap.start);
      }
    },
  };
  return live;
}
