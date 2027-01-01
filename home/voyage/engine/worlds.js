// The colored worlds between which the story travels. A chapter that has one says
//   world: { top, low, ink, accent, tint, light: true for a pale room with dark words, size, at }
//   mood: [{ t, top, low, ink, accent }], if the room changes color on the way, as when evening comes
// and gets, for free: the globe that comes from far away, the plain room inside it, and words, dust and light that change color as you go in and out.
import * as THREE from 'three';
import { clamp, lerp, smooth } from './clock.js';
import { createTrack } from './track.js';

const SIZE = 30, SKIN = 3.2, MOST = 2;
const LOOKS = [[0, 0], [-0.7, 0.75], [0.7, 0.75], [-0.7, -0.75], [0.7, -0.75]]; // places on the screen where we check what color stands behind the words
const COLORS = ['top', 'low', 'ink', 'accent', 'dustA', 'dustB'], NUMBERS = ['glow', 'dim', 'dustSolid', 'fill'];

const colorOf = (c) => new THREE.Color(c).toArray();
const roomOf = ({ top, low, ink, accent, light }) => ({
  top: colorOf(top), low: colorOf(low), ink: colorOf(ink), accent: colorOf(accent), dustA: colorOf(light ? ink : accent), dustB: colorOf(light ? accent : ink),
  glow: light ? 0.03 : 0.1, dim: light ? 0.08 : 0.26, dustSolid: light ? 1 : 0, fill: light ? 0.9 : 0.55,
});

export function createWorlds(plan, sky) {
  const all = new Map();
  for (const one of plan) {
    const { world } = one.chapter;
    if (!world) continue;
    const moods = Object.fromEntries(['top', 'low', 'ink', 'accent'].filter((name) => one.chapter.mood?.some((k) => k[name])).map((name) => [name, createTrack(one.chapter.mood, name, world[name])]));
    all.set(one, { one, moods, size: (world.size || SIZE) * one.scale, at: new THREE.Vector3(...(world.at || [0, 0, 0])).applyMatrix4(one.matrix), room: roomOf(world), top: new THREE.Color(world.top), low: new THREE.Color(world.low), tint: new THREE.Color(world.tint || world.accent) });
  }
  const d = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), from = new THREE.Vector3();
  // how much of a world's color a look in one direction ends in
  const through = ({ at, size }, eye) => {
    from.copy(eye).sub(at);
    const b = from.dot(d), inner = b * b - from.lengthSq() + size * size;
    if (inner <= 0) return 0;
    const root = Math.sqrt(inner), far = root - b, near = Math.max(0, -b - root);
    return far <= 0 ? 0 : 1 - Math.exp(-(far - near) / SKIN);
  };
  return {
    of: (one) => all.get(one),
    set(here, camera, ctx) {
      const eye = camera.position, near = here.map((one) => all.get(one)).filter(Boolean).sort((a, b) => b.at.distanceTo(eye) - a.at.distanceTo(eye)).slice(-MOST), share = near.map(() => 0);
      const tall = Math.tan((camera.fov * Math.PI) / 360), wide = tall * camera.aspect;
      for (const [x, y] of LOOKS) {
        d.copy(ctx.forward).addScaledVector(right.set(1, 0, 0).applyQuaternion(camera.quaternion), x * wide).addScaledVector(up.set(0, 1, 0).applyQuaternion(camera.quaternion), y * tall).normalize();
        let left = 1;
        for (let i = near.length - 1; i >= 0; i--) { const a = through(near[i], eye); share[i] += (left * a) / LOOKS.length; left *= 1 - a; }
      }
      near.forEach((w, i) => {
        for (const name in w.moods) w.room[name] = [...w.moods[name](ctx.p - w.one.at)];
        if (w.moods.top) w.top.fromArray(w.room.top);
        if (w.moods.low) w.low.fromArray(w.room.low);
        const k = smooth(clamp(share[i])), crisp = smooth(clamp((share[i] - 0.3) / 0.4));
        for (const name of COLORS) { const to = w.room[name], now = ctx.air[name], part = name === 'ink' || name === 'accent' ? crisp : k; ctx.air[name] = now.map((v, c) => lerp(v, to[c], part)); }
        for (const name of NUMBERS) ctx.air[name] = [lerp(ctx.air[name][0], w.room[name], k)];
      });
      ctx.inside = share.reduce((a, b) => a + b, 0);
      const { ball, ballTop, ballLow, ballTint, sun } = sky.worlds;
      for (let i = 0; i < MOST; i++) {
        const w = near[i];
        ball.value[i].set(0, 0, 0, 0);
        if (!w) continue;
        ball.value[i].set(w.at.x, w.at.y, w.at.z, w.size);
        ballTop.value[i].copy(w.top); ballLow.value[i].copy(w.low); ballTint.value[i].copy(w.tint);
      }
      sky.worlds.eye.value.copy(eye);
      sun.value.fromArray(ctx.air.sun).normalize();
    },
  };
}
