// Puts the parts together and turns a pose, a plain set of numbers, into joint movements.
import { clamp, mix } from './math.js';
import { shared } from './light.js';
import { makeHead } from './head.js';
import { makeBody, wingTurn } from './body.js';
import { readBird } from './shapes.js';
import { breath } from '../breath.js';

import * as T from 'three';

/** A bird standing at ease. Every behaviour starts from this and changes only what it needs. */
export const REST = {
  turn: 0,                         // which way he faces: 0 at you, positive towards his left
  lean: 0, tip: 0,                 // whole body, sideways and forwards
  squash: 0,                       // above 0 flatter and wider, below 0 taller and thinner
  hop: 0,                          // height off the ground
  breath: 0,
  headTurn: 0, headNod: 0, headTilt: 0,
  gazeX: 0, gazeY: 0,              // where he looks, as an offset at arm's length
  eyeOpen: [1, 1], eyeSmile: 0, pupil: 0.54,
  browLift: 0.2, browTilt: 0.15,
  beak: 0.15,
  wingRaise: [0, 0], wingHeight: [0.6, 0.6], wingFan: [0, 0],
  tail: 0, tailLift: 0,
  footLift: [0, 0], footStep: [0, 0],
};

// quality: { layers, fine: { head, body } }, how many shells the coat on his head is drawn in, and how fine the pictures on each coat are (see furryMesh). His shapes come baked (shapes.js), so only look `a` of looks.js can be made
export async function makeRig(renderer, look, quality) {
  const bird = await readBird(), head = makeHead(renderer, look, quality, bird);
  await breath();
  const body = await makeBody(renderer, look, quality, bird);
  const root = new T.Group(), hips = new T.Group(), chest = new T.Group(), neck = new T.Group();
  const { height, headAt, neckAt } = look.stance;

  hips.position.y = height;
  root.add(hips, ...body.feet.map(f => f.object));
  hips.add(chest);
  chest.add(body.torso.object, body.collar.object, body.tail.object, ...body.wings.map(w => w.mirror), neck);
  body.torso.object.position.set(...look.body.at);
  neck.position.set(...neckAt);
  neck.add(head.object);
  head.object.position.set(headAt[0] - neckAt[0], headAt[1] - neckAt[1], headAt[2] - neckAt[2]);
  chest.position.y = -height;

  const gaze = new T.Vector3(), blockers = shared.uBlockers.value, world = new T.Vector3();
  const block = (index, object, offset, radius) => {
    object.localToWorld(world.set(...offset));
    blockers[index].set(world.x, world.y, world.z, radius * root.scale.x);
  };

  return {
    root, head, body, look,

    pose(p) {
      root.rotation.y = p.turn;
      const flat = clamp(p.squash, -0.5, 0.6);
      hips.position.y = height * (1 - 0.6 * flat) + p.hop;
      hips.rotation.set(p.tip, 0, -p.lean);
      hips.scale.set(1 + flat * 0.42, 1 - flat * 0.55, 1 + flat * 0.42);
      const breath = p.breath * 0.018;
      body.torso.object.scale.set(1 + breath, 1 + breath * 0.5, 1 + breath * 1.4);
      neck.position.y = neckAt[1] + breath * 0.5;
      neck.rotation.set(p.headNod, p.headTurn, -p.headTilt, 'YXZ');

      gaze.set(p.gazeX, p.gazeY, 5);
      head.eyes.forEach((eye, i) => {
        // Part way between straight ahead for each eye and the target, as birds' eyes sit wide.
        const own = head.eyeAxes[i], k = look.eye.converge;
        eye.look(new T.Vector3(mix(own[0], (gaze.x - eye.object.position.x) / 5, k), mix(own[1], (gaze.y - eye.object.position.y) / 5, k), mix(own[2], 1, k)));
        eye.lids(clamp(p.eyeOpen[i], 0, 1.08), p.eyeSmile);
        eye.pupil(p.pupil);
      });
      head.brows(p.browLift, p.browTilt);
      head.beak.open(clamp(p.beak, 0, 1.15));

      body.wings.forEach((wing, i) => {
        wing.object.quaternion.copy(wingTurn(clamp(p.wingRaise[i], 0, 1), p.wingHeight[i]));
        wing.spread(clamp(p.wingFan[i], 0, 1.1));
      });
      body.tail.object.rotation.set(p.tailLift, p.tail, 0);
      body.tail.object.position.x = -0.42 * Math.sin(p.tail);
      body.feet.forEach(({ object: foot }, i) => {
        const side = i ? -1 : 1, up = p.footLift[i] + p.hop;
        foot.position.set(look.stance.feet * side * chest.scale.x, up, look.stance.feetForward + p.footStep[i]);
        foot.rotation.set(p.hop > 0.02 ? 0.35 : p.footLift[i] * 1.2, 0.20 * side, 0);
      });

      root.updateMatrixWorld(true);
      block(0, head.object, [0, 0, -0.02], 0.90);
      block(1, chest, look.body.at, 0.60);
      body.wings.forEach((wing, i) => block(2 + i, wing.object, [0.16, -0.34, -0.10], 0.24));
    },

    /** Soft parts trail behind the movement: crest, coat, collar and tail feathers. */
    sway(x, y, z) {
      const set = (mesh, k) => mesh.material.uniforms.uSway.value.set(x * k, y * k, z * k);
      set(head.crest, 1); set(head.coat, 0.5); set(head.feathers, 0.55); set(head.hair, 0.55); set(body.torso.coat, 0.3); set(body.torso.feathers, 0.4); set(body.collar.feathers, 0.4); set(body.tail.feathers, 0.4);
    },

    /** 0 is grown up. 1 is newly hatched: a big head on a small round body, with a short crest. */
    young(amount) {
      const { crown } = head, short = mix(1, 0.62, amount);
      chest.scale.setScalar(mix(1, 0.72, amount)); neck.scale.setScalar(mix(1, 1.24, amount));
      head.crest.scale.setScalar(short); head.crest.position.set(...crown.map(v => v * (1 - short)));
      for (const { object } of body.feet) object.scale.setScalar(mix(1, 0.82, amount));
    },

    /** How much of his plumage to draw, up to 1. Fewer feathers are cut wider, so a small bird stays just as full. */
    detail(share) {
      root.traverse(({ userData, geometry, material }) => {
        if (userData.fine) material.uniforms.uWiden.value = share ** -1.1;      // hairs thinner than a pixel would vanish
        if (!userData.all) return;
        geometry.instanceCount = Math.ceil(userData.all * share);
        material.uniforms.uWiden.value = share ** -0.6;
      });
    },

    /** Gives him new colours, any or all of the names in a look's `colours`. */
    recolour(change) {
      const palette = { ...look.colours, ...change };
      head.recolour(palette); body.recolour(palette);
    },
  };
}
