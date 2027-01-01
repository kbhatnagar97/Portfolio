// What Mitthu does along the chapter. On the way in he flies out to meet the camera, wheels round in front of it and leads it home.
// In his room he stands, breathes, blinks and keeps his eyes on the pointer. He talks, and he opens both wings while the lens goes once round him.
// His app's own brain gives the small life (breath, blinks, springs). This file only says where he is and what the scroll asks of him.
import * as THREE from 'three';
import { createTrack } from '../../engine/track.js';
import { TAU, clamp, damp, during, lerp, seg, smooth } from '../../engine/clock.js';
import { HEAD, TALL } from '../../cast/mitthu-bird.js';

export const HIGH = 4.2, FLOOR = -2.1; // how tall he stands and where his soles are
const MIDDLE = 1.86; // the middle of his body, in his own units: he turns about it when he flies
const BEATS = 3.3; // wing beats a second
const LEAN = 0.72; // how far he tips forward in flight
const REACTIONS = ['cheer', 'giggle', 'flap', 'dance'];

// The moments of the chapter that more than one file needs
export const WHEN = {
  leave: [-0.98, -0.74], // he takes off, and from then on flies where the camera is
  home: [-0.24, -0.01], // he comes back to his perch
  eye: [0.36, 0.56, 0.92, 1.1], // the lens goes to his eye, stays, and leaves
  talk: [1.0, 1.58], // he says hello
  open: [1.8, 2.0], // both wings come out, as the lens goes round behind him
  again: [2.28, 2.46], // he says goodbye
};

// Where he flies, measured from the camera: right, up, ahead. And which way he faces: 0 at the camera, 180 away from it
const PATH = [
  { t: -0.98, at: [-3, 2, 44], face: 0, bank: 0 },
  { t: -0.74, at: [-3.4, 1.4, 26], face: 0, bank: 0 },
  { t: -0.62, at: [-2.6, 0.7, 9.5], face: 8, bank: -6 },
  { t: -0.545, at: [-0.9, 0.25, 3.9], face: 30, bank: -22 },
  { t: -0.48, at: [1.9, 0.35, 4.4], face: 112, bank: -34 },
  { t: -0.41, at: [1.8, -0.5, 8.2], face: 172, bank: -12 },
  { t: -0.24, at: [0.5, -1.5, 10.5], face: 180, bank: 0 },
  { t: -0.12, at: [0.2, -1.2, 10.5], face: 180, bank: 8 },
  { t: -0.01, at: [0, 0, 9.6], face: 360, bank: 0 },
];

export function createActing({ bird, brain, calm }) {
  const mover = new THREE.Group(), tilt = new THREE.Group(), unit = HIGH / TALL, heart = FLOOR + MIDDLE * unit;
  const at = createTrack(PATH, 'at', [0, 0, 10]), face = createTrack(PATH, 'face', 0), bank = createTrack(PATH, 'bank', 0);
  bird.tall(HIGH);
  bird.g.position.y = -MIDDLE * unit;
  tilt.add(bird.g);
  mover.add(tilt);

  const eye = new THREE.Vector3(), lens = new THREE.Quaternion(), turn = new THREE.Quaternion(), turned = new THREE.Euler(0, 0, 0, 'YXZ'), perch = new THREE.Vector3(0, heart, 0), head = new THREE.Vector3(), seen = new THREE.Vector3(), still = new THREE.Quaternion();
  // off: how many degrees his eyes are from the lens. beak: how far it is open, 0 to 1
  const state = { air: 0, talk: 0, open: 0, macro: 0, beak: 0, off: 0, said: 0 }, gaze = [0, 0], want = [0, 0], straight = [0, 0];
  let nextTilt = 4, turnOf = 0;

  // a place in the world, seen from his head: sideways and up at arm's length
  const toward = (place, out) => {
    mover.worldToLocal(seen.copy(place)).divideScalar(unit);
    seen.y -= HEAD[1] - MIDDLE;
    const far = Math.max(1.2, seen.z);
    out[0] = clamp((seen.x / far) * 5, -3.2, 3.2);
    out[1] = clamp((seen.y / far) * 5, -2.4, 2.4);
  };

  return {
    root: mover, state, unit,
    // somebody pressed him: he answers, each time another way
    poke() { brain.play(REACTIONS[turnOf++ % REACTIONS.length]); state.said = 1; },
    set(c, ctx, one) {
      const { t, dt, camera } = ctx;
      eye.copy(camera.position).applyMatrix4(ctx.inverse);
      lens.copy(one.turn).invert().multiply(camera.quaternion);

      // ---- where he is ----
      const away = smooth(seg(c, ...WHEN.leave)) * (1 - smooth(seg(c, ...WHEN.home))), air = seg(c, WHEN.leave[0] - 0.02, WHEN.leave[0] + 0.03) * (1 - smooth(seg(c, -0.07, 0)));
      const wing = t * BEATS * TAU, beat = Math.sin(wing);
      mover.position.fromArray(at(c));
      mover.position.z *= -1; // ahead of a camera is its minus z
      mover.position.applyQuaternion(lens).add(eye).lerp(perch, 1 - away);
      mover.position.y += air * (0.2 - 0.16 * beat);
      turned.set(0, (face(c)[0] * Math.PI) / 180, (bank(c)[0] * Math.PI) / 180);
      turn.setFromEuler(turned).premultiply(lens);
      mover.quaternion.copy(still).slerp(turn, away);
      tilt.rotation.x = LEAN * air * (1 - 0.6 * smooth(seg(c, -0.16, -0.03)));
      mover.updateMatrixWorld(true);

      // ---- what he does ----
      state.air = air;
      state.macro = during(c, ...WHEN.eye);
      state.talk = during(c, WHEN.talk[0], WHEN.talk[0] + 0.08, WHEN.talk[1] - 0.2, WHEN.talk[1] - 0.06);
      state.open = smooth(seg(c, ...WHEN.open));
      const busy = air > 0 || state.macro > 0 || state.talk > 0 || state.open > 0;
      brain.touch(); // he does not wander off: the chapter says when he fidgets
      if (!busy && !calm && !brain.playing && t > nextTilt) brain.play('peek');
      if (brain.playing || busy) nextTilt = t + 5 + 3 * Math.sin(t * 7.3) ** 2;
      state.said = Math.max(0, state.said - dt / 1.4);
      brain.speak(Math.max(state.talk, state.said) * Math.max(0, Math.sin(t * 9) * Math.sin(t * 2.3)) * 0.9);
      const { pose, sway } = brain.step(dt);

      // his eyes go to the pointer, and to the lens when there is none
      toward(camera.position, straight);
      bird.spot(HEAD, head);
      if (ctx.ptr.awake > 0.05 && ctx.ptr.on(head, camera, seen)) toward(seen.lerp(camera.position, 0.45), want); else { want[0] = straight[0]; want[1] = straight[1]; }
      gaze[0] = damp(gaze[0], want[0], 9, dt);
      gaze[1] = damp(gaze[1], want[1], 9, dt);
      state.off = (Math.hypot(Math.atan2(gaze[0] - straight[0], 5), Math.atan2(gaze[1] - straight[1], 5)) * 180) / Math.PI;
      const loose = (1 - state.macro) * (1 - air);
      pose.gazeX = gaze[0];
      pose.gazeY = gaze[1];
      // his head follows his eyes a little, and holds still while the lens is on his eye
      pose.headTurn = clamp(gaze[0] * 0.14, -0.6, 0.6) * loose + pose.headTurn * 0.3 * loose;
      pose.headNod = (pose.headNod * 0.4 - clamp(gaze[1] * 0.07, -0.2, 0.25)) * loose;
      pose.headTilt *= 1 - state.macro;

      if (air > 0) {
        const high = lerp(0.6, 0.28 + 0.82 * beat, air);
        pose.wingRaise = [air, air];
        pose.wingFan = [air, air];
        pose.wingHeight = [high, high];
        pose.footLift = [0.1 * air, 0.1 * air];
        pose.tailLift += 0.5 * air;
        pose.tail = 0.12 * Math.sin(wing * 0.5) * air;
        pose.browLift += 0.4 * air;
        pose.beak += 0.3 * air;
        pose.squash -= 0.06 * air * beat;
        pose.headNod -= 0.5 * air; // he looks where he flies, not at the ground
        pose.hop = 0;
      }
      if (state.open > 0) {
        // wide, and slowly rowing the air
        const k = state.open, high = 0.42 + 0.14 * Math.sin(t * 1.5);
        pose.wingRaise = [k, k];
        pose.wingFan = [k, k];
        pose.wingHeight = [lerp(0.6, high, k), lerp(0.6, high, k)];
        pose.browLift += 0.5 * k;
        pose.beak += 0.35 * k;
        pose.squash -= 0.07 * k;
        pose.headTilt *= 1 - k;
      }
      state.beak = clamp(pose.beak / 1.15);
      // while he flies the lens follows him. The road cannot say this, as he is never in one place
      if (away > 0) ctx.lens.focusAt = lerp(ctx.lens.focusAt, Math.max(0.5, seen.copy(mover.position).sub(eye).applyQuaternion(turn.copy(lens).invert()).z * -1 - 0.55 * unit), smooth(seg(c, -0.72, -0.6)) * away);
      bird.wear(pose, sway, t);
    },
  };
}
