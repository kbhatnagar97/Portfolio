// A room for one thing: soft light with real shadows on it, and its name in giant letters far behind.
// The thing holds still in the middle and is huge. What moves is the room: the letters glide past while you scroll and never quite stop.
import * as THREE from 'three';
import { createLettering } from './lettering.js';
import { clamp, drift, lerp } from './clock.js';

const SHADOW = 7; // how far from the middle the shadows reach
const PHONE_SHARP = 400; // dots for the height of a line of giant letters on a phone, where a line is never wider than the screen's own dots

// rows: [{ text, high, at: [x, y, z], glide: [from, to], color, over: [from, to] on the clock, speed: how far it drifts by itself in a second, ...how the letters look (see lettering.js) }]
export function createRoom({ stock, small, rows = [], studio = {}, power = 1, key = '#ffffff', keyPower = 2.6, from = [-4, 7, 6], shadow = 0.5, reach = SHADOW }) {
  const scene = new THREE.Scene(), sun = new THREE.DirectionalLight(key, keyPower);
  stock.dress(scene, studio);
  scene.environmentIntensity = power;
  sun.position.set(...from);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(small ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.5, far: 40 });
  sun.shadow.radius = 5;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.02;
  sun.shadow.intensity = shadow;
  scene.add(sun, sun.target);

  const lines = rows.map(({ at = [0, 0, -9], glide = [6, -6], over = [0, 1], speed = 0.05, text, ...looks }) => {
    const row = createLettering(text, { ...(small && { sharp: PHONE_SHARP }), ...looks });
    row.mesh.position.set(...at);
    row.mesh.renderOrder = -1;
    scene.add(row.mesh);
    return { ...row, at, glide, over, speed };
  });
  return {
    scene, sun, lines,
    // give a thing its shadows, on itself and from its own parts
    light(thing) { thing.traverse((o) => { if (o.isMesh && !o.material.isMeshBasicMaterial && !o.material.isShaderMaterial) o.castShadow = o.receiveShadow = !o.material.transparent; }); return thing; },
    set(c, ctx) {
      for (const [i, row] of lines.entries()) {
        const k = (c - row.over[0]) / (row.over[1] - row.over[0]);
        row.mesh.position.x = row.at[0] + lerp(row.glide[0], row.glide[1], clamp(k, -0.6, 1.6)) + drift(ctx.t * 0.35, i) * row.speed * 8 - ctx.ptr.sx * 0.35;
        row.mesh.position.y = row.at[1] + drift(ctx.t * 0.28, i + 5) * 0.05 - ctx.ptr.sy * 0.15;
      }
    },
  };
}
