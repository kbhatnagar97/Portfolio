// Kshitij. A warm room in full light. His photo stands there as a large framed print, whole and plain, with the astronaut sitting on top of it.
// Then the walk goes past it and up a row of four columns into the depth of the room, one for each thing he does, and each object wakes as you reach it.
import * as THREE from 'three';
import { SKILLS } from '../../data.js';
import { HOW, PROFILE } from '../../content.js';
import { createRoom } from '../engine/room.js';
import { clamp, during, smooth, seg, TAU } from '../engine/clock.js';
import { PHOTO, PHOTO_TOP, createPlace } from './me/me-place.js';
import { SPOTS, TRAIN, createSkills } from './me/me-skills.js';

const SUN = [-5, 8, 6.5], FAR = 40, GONE = 90; // where the light comes from, how far out the room is only a small thing inside its globe, and from where the row behind the photo is too small to draw
const WALK = 8.6; // the walk up the row goes along this line, right of the columns
const AT = [1.42, 1.8, 2.18, 2.56], STAY = 0.27; // when the walk reaches each column, and how long it stays
const STAND = [WALK - SPOTS[0].at[0], 0.4, 5.4], NEARER = [-0.3, 0.1, -0.7]; // where the camera stands at a column, from its object, and how it creeps while it stays
const ASIDE = [0.15, 0], TALL = { tallFov: 1.3, tallShift: [0, 0.12] }; // on a wide screen the object stands right of the middle, and its words left
const SIT = 0.5, GUIDE = 0.4; // how large the astronaut is on the photo, and beside the columns
const SEAT = [PHOTO.at[0] + 1.15, PHOTO_TOP + SIT * 0.27, PHOTO.at[2] + SIT * 0.5];
const BESIDE = [-1.3, 1.3, 0.9]; // where he hovers at a column, from its object
const LID = [0.42, 0.9, 0.3]; // where he sits on the sealed case, from its middle
const START = Date.parse(`${PROFILE.careerStart}-01`), YEAR = 31557600000;
const HELLO = [-0.14, 0.62]; // the hello is whole when the photo arrives, so that it is read once even in passing
const LINE = 17; // letters in one line of a sentence beside an object

const from = (spot, by, more = 0) => spot.at.map((v, k) => v + by[k] + (k === 2 ? more : 0));
const lines = (text, most = LINE) => text.split(' ').reduce((rows, word) => { const last = rows.at(-1); if (last && `${last} ${word}`.length <= most) rows[rows.length - 1] = `${last} ${word}`; else rows.push(word); return rows; }, []).join('\n');
const seen = (i) => [AT[i], AT[i] + STAY - 0.02];
const stops = SPOTS.flatMap((spot, i) => {
  const look = from(spot, [0.1, 0.05, 0]), at = from(spot, STAND);
  return [{ t: AT[i], at, look, fov: 32, roll: 0, shift: ASIDE, ...TALL }, { t: AT[i] + STAY, at: at.map((v, k) => v + NEARER[k]), look, fov: 32, shift: ASIDE, ...TALL }];
});
const LAST = SPOTS.length - 1;
const hung = (i) => from(SPOTS[i], [-SPOTS[i].size * 0.76, -SPOTS[i].size * 0.4, SPOTS[i].size * 0.57]); // where a reading hangs on an object: low on its left, clear of what stands behind

export default {
  id: 'me', name: 'Kshitij', early: 0.1, late: 0.4,
  world: { top: '#f8cd96', low: '#eba166', ink: '#2a1408', accent: '#8a2a0c', tint: '#ffc27a', light: true, size: 34, at: [3, 1, -6] },
  stills: [0.3, 0.9, 1.5, 1.9, 2.3, 2.7],
  camera: [
    // the way up from the client table: first back and up, with the whole table below, then the climb to this globe
    { t: -0.92, at: [16.9, -130, 51.2], look: [-1.1, -146, 17.2], fov: 40, roll: 3 },
    { t: -0.6, at: [-12, -84, 122], look: [0, -38, 0], fov: 42, roll: 5 },
    { t: -0.36, at: [-7, -27, 80], look: [1, -5, 0], fov: 38, roll: 2 },
    { t: -0.15, at: [-0.5, -5, 38], look: [2.6, 0.4, 0], fov: 35, roll: 0, shift: [0.06, 0] },
    { t: 0, at: [1.4, 0.95, 12.8], look: PHOTO.at, fov: 32, roll: 0, shift: [0.16, 0], tallShift: [0, 0.15], tallFov: 0.84, rest: true },
    { t: 0.5, at: [1.25, 0.95, 12.3], look: PHOTO.at, fov: 32, shift: [0.16, 0], tallShift: [0, 0.15], tallFov: 0.84 },
    { t: 0.74, at: [0.7, 0.9, 11.7], look: PHOTO.at, fov: 32, shift: [0.15, 0], tallShift: [0, 0.14], tallFov: 0.86 },
    { t: 1.06, at: [0.45, 0.9, 11.5], look: PHOTO.at, fov: 32, shift: [0.15, 0], tallShift: [0, 0.14], tallFov: 0.88 },
    // around the photo: first sideways at the same distance, so it crosses the screen whole and sharp, then in past its right side
    { t: 1.2, at: [7.8, 0.9, 10.8], look: [5.2, 0.6, -4], fov: 34, roll: -1.5, shift: [0.1, 0], tallShift: [0, 0.1], tallFov: 0.9 },
    { t: 1.31, at: [9.4, 0.75, 4], look: [4.7, 0.3, -6], fov: 36, roll: 0, shift: [0.13, 0], ...TALL },
    ...stops,
    { t: 3.2, at: [WALK + 0.4, SPOTS[LAST].at[1] + 2.4, SPOTS[LAST].at[2] + 4.6], look: [WALK - 1.4, SPOTS[LAST].at[1] + 2.8, -42], fov: 38, roll: -3, shift: [0, 0], tallFov: 1, tallShift: [0, 0] },
  ],
  suit: [
    { t: -0.92, at: [8, -134, 40], turn: [0, -70, 6], size: 0.62, pose: 'fly', lamps: 8 },
    { t: -0.6, at: [-9, -76, 110], turn: [0, -70, 6], size: 0.62, pose: 'fly' },
    { t: -0.45, at: [-7, -38, 86], turn: [0, -66, 0], size: 0.62, pose: 'chase' },
    { t: -0.3, at: [-3, -17, 56], turn: [0, -58, -4], size: 0.62, pose: 'fly' },
    { t: -0.12, at: [2, -1.2, 25], turn: [0, -30, 0], size: 0.6, pose: 'fly' },
    { t: 0.1, at: [SEAT[0], SEAT[1] + 1.1, SEAT[2] + 0.4], turn: [-10, 0, 4], size: SIT, pose: 'float' },
    { t: 0.36, at: SEAT, turn: [-16, 0, 0], size: SIT, pose: 'sit', rest: true, life: 0.5 },
    { t: 1.06, at: SEAT, turn: [-22, 0, 0], size: SIT, pose: 'sit', life: 0.5 },
    { t: 1.26, at: [7.4, 2.6, 2.5], turn: [-150, 30, 0], size: GUIDE, pose: 'fly' },
    ...SPOTS.slice(0, LAST).flatMap((spot, i) => [{ t: AT[i], at: from(spot, BESIDE), turn: [56, 8, 0], size: GUIDE, pose: 'reach' }, { t: AT[i] + STAY, at: from(spot, BESIDE, -0.3), turn: [64, 8, 0], size: GUIDE, pose: 'float' }]),
    { t: AT[LAST] - 0.06, at: from(SPOTS[LAST], LID), turn: [32, 0, 0], size: GUIDE, pose: 'sit', rest: true, life: 0.5 },
    { t: AT[LAST] + STAY, at: from(SPOTS[LAST], LID), turn: [32, 0, 0], size: GUIDE, pose: 'sit', life: 0.5 },
    { t: 3.2, at: [WALK - 0.7, SPOTS[LAST].at[1] + 2.3, SPOTS[LAST].at[2] + 0.4], turn: [-176, 50, 0], size: 0.5, pose: 'fly' },
  ],
  spark: [
    { t: -0.92, at: [4, -128, 44], power: 1.2, big: 0.09 },
    { t: -0.6, at: [-8, -66, 104], power: 1.2, big: 0.09 },
    { t: -0.36, at: [-3, -20, 62], power: 1.2, big: 0.07 },
    { t: -0.15, at: [2.5, 0, 24], power: 1.2, big: 0.06 },
    { t: 0.2, at: [0.9, 3.4, 2.4], power: 1, big: 0.045 },
    { t: 1.08, at: [1.2, 2.6, 1.5], power: 1, big: 0.04 },
    { t: 1.26, at: [6.9, 2.2, 1.0], power: 1, big: 0.04 },
    ...SPOTS.map((spot, i) => ({ t: AT[i] + 0.06, at: from(spot, [1.7, 1.9, -1.6]), power: 1, big: 0.04 })),
    { t: 2.95, at: [WALK - 0.8, SPOTS[LAST].at[1] + 2.6, SPOTS[LAST].at[2] - 5], power: 1.2, big: 0.05 },
    { t: 3.2, at: [WALK - 1.2, SPOTS[LAST].at[1] + 2.6, SPOTS[LAST].at[2] - 12], power: 1.3, big: 0.07 },
  ],
  air: [{ t: -0.6, sunPower: 1.8 }, { t: 0, sun: [-0.45, 0.62, 0.64], sunTint: '#fff0dc', sunPower: 2.3, room: 26, dust: 0.5 }],
  lens: [
    { t: -0.9, focus: 'suit', opening: 0.004, blur: 0.02 },
    { t: -0.3, focus: 'suit', opening: 0.004, blur: 0.02 },
    { t: -0.08, focus: PHOTO.at, opening: 0.005, blur: 0.02 },
    { t: 1.08, focus: PHOTO.at, opening: 0.007, blur: 0.02 },
    { t: 1.24, focus: PHOTO.at, opening: 0.006, blur: 0.02 },
    { t: 1.36, focus: SPOTS[0].at, opening: 0.005, blur: 0.02 },
    ...SPOTS.flatMap((spot, i) => [{ t: AT[i] + 0.02, focus: spot.at, opening: 0.011, blur: 0.022 }, { t: AT[i] + STAY, focus: spot.at, opening: 0.011, blur: 0.022 }]),
    { t: 3.2, focus: 'suit', opening: 0.005, blur: 0.02 },
  ],
  words: [
    { at: HELLO, in: 0.14, out: 0.08, place: 'l', phone: 'b', enter: 'up', leave: 'up', className: 'me-hello', parts: [['label', `${PROFILE.role}\n${PROFILE.company}. ${PROFILE.location}`], ['title', 'Hi, I’m\nKshitij.'], ['say', lines(PROFILE.intro, 34)]] },
    { at: [0.74, 1.04], in: 0.1, out: 0.08, place: 'l', phone: 'b', enter: 'up', leave: 'up', parts: [['say', lines(HOW.quote, 24)], ['actions', [{ label: 'How I work', page: 'me', at: 'how', quiet: true }]]] },
    ...SKILLS.map((skill, i) => ({ at: seen(i), in: 0.1, out: 0.08, place: 'l', phone: 'b', enter: 'up', leave: 'up', parts: [['label', `${i + 1} of ${SKILLS.length}  ${skill.name}`], ['say', lines(skill.line)], ...(i === LAST ? [['actions', [{ label: 'See the proof', page: 'me', quiet: true }]]] : [])] })),
  ],
  marks: [
    { at: [0.3, 1.05], on: [PHOTO.at[0] - PHOTO.wide / 2 - 0.15, PHOTO.at[1] + 1.9, 0.3], side: 'l', reach: 64, lines: () => [`${((Date.now() - START) / YEAR).toFixed(1)} years of building`, 'since February 2020'] },
    { at: seen(1), on: hung(1), side: 'l', reach: 56, lines: (ctx, live) => { const east = live.facing(); return [`${Math.abs(east).toFixed(0)}° ${east < 0 ? 'west' : 'east'} faces you`, `one turn in ${(TAU / live.spin()).toFixed(0)} s`]; } },
    { at: seen(2), on: hung(2), side: 'l', reach: 56, lines: (ctx, live) => [`${TRAIN[0].teeth} teeth drive ${TRAIN.length - 1} wheels`, `${((live.rate() * 60) / TAU).toFixed(1)} turns a minute`] },
  ],

  async build({ stock, small, act }) {
    const sheet = new URL('./me.css', import.meta.url).href;
    if (!document.querySelector(`link[href="${sheet}"]`)) document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: sheet }));
    const room = createRoom({ stock, small, studio: { top: 5, side: 2.6, amb: '#a98c6c' }, power: 0.9, key: '#fff0dc', keyPower: 2.6, from: SUN, shadow: 0.55, reach: 8 });
    const place = await createPlace({ stock, small }), skills = await createSkills({ stock, small });
    room.scene.add(room.light(place.group), room.light(skills.group));
    place.ground.receiveShadow = true;
    for (const mesh of place.far) mesh.castShadow = false;
    // what can be pressed: each of the four things, and the photo
    const targets = SPOTS.map(({ at, size }, i) => { const ball = new THREE.Mesh(new THREE.SphereGeometry(size * 1.2, 12, 8)); ball.position.set(...at); ball.visible = false; ball.userData.order = { page: 'me', at: PROFILE.skills[i].id }; ball.userData.skill = i; room.scene.add(ball); return ball; });
    const print = new THREE.Mesh(new THREE.PlaneGeometry(PHOTO.wide, PHOTO.high));
    print.position.set(...PHOTO.at); print.visible = false; print.userData.order = { page: 'me' };
    room.scene.add(print);
    targets.push(print);

    const eye = new THREE.Vector3(), lit = SPOTS.map(() => 0), earth = skills.made[1], works = skills.made[2];
    let unlit = false;
    // far away the shadows go with the rest. Back again they are painted once, also from where they are otherwise left as they are
    room.sun.userData.drop = () => { room.sun.dispose(); unlit = true; };
    const under = (ctx) => ctx.ptr.over(targets, ctx.camera)?.object.userData;
    return {
      scene: room.scene,
      // which line of longitude on the little Earth faces the camera, east positive
      facing() { const [x, , z] = SPOTS[1].at, a = Math.atan2(eye.x - x, eye.z - z) - earth.g.rotation.y - earth.turn, east = ((((a * 360) / TAU - 90 + 180) % 360) + 360) % 360 - 180; return east; },
      spin: () => Math.max(0.01, 0.1 + earth.lit * 0.16),
      rate: () => works.rate,
      set(c, ctx) {
        room.set(c, ctx);
        eye.copy(ctx.camera.position).applyMatrix4(ctx.inverse);
        const out = eye.length(), far = out > FAR, along = clamp(eye.z - STAND[2], SPOTS[LAST].at[2], 0);
        // the light walks with you, so the shadows are fine wherever you stand
        room.sun.position.set(WALK + SUN[0], eye.y + SUN[1], along + SUN[2]);
        room.sun.target.position.set(WALK, eye.y - 0.4, along);
        room.sun.shadow.autoUpdate = !far || unlit;
        unlit = false;
        place.print.visible = eye.z > PHOTO.at[2] - 1;
        place.set(ctx, eye);
        // each thing wakes while you stand at it. One under the pointer wakes too, and the last stays awake
        const over = ctx.ptr.awake > 0.5 ? under(ctx)?.skill : undefined;
        for (let i = 0; i < lit.length; i++) lit[i] = Math.max(during(c, AT[i] - 0.14, AT[i] + 0.04, AT[i] + STAY, AT[i] + STAY + 0.1), over === i ? 1 : 0, i === LAST ? smooth(seg(c, AT[i] - 0.14, AT[i] + 0.04)) : 0);
        skills.group.visible = out < GONE;
        skills.set(ctx, lit, eye);
      },
      press(ctx) { const order = under(ctx)?.order; if (order) act(order); return !!order; },
      over: (ctx) => !!under(ctx),
    };
  },
};
