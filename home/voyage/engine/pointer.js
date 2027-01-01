// The pointer has weight. Everything that follows it follows a spring, and it leaves a trail that fades.
import * as THREE from 'three';
import { createSpring, damp } from './clock.js';

const TRAIL = 12;

export function createPointer({ element }) {
  const goal = [0, 0], soft = createSpring({ size: 2 }), raw = { x: 0, y: 0, seen: false, down: false, dx: 0, dy: 0, pressed: null, movedAt: -1e9, from: null };
  const caster = new THREE.Raycaster(), spot = new THREE.Vector2(), ray = new THREE.Vector3(0, 0, -1);
  const P = { x: 0, y: 0, sx: 0, sy: 0, vx: 0, vy: 0, dx: 0, dy: 0, awake: 0, down: false, ray, trail: Array.from({ length: TRAIL }, () => ({ x: 0, y: 0, age: 99 })), pressed: false };
  let dropped = 0, next = 0;

  const move = (e) => {
    const x = (e.clientX / innerWidth) * 2 - 1, y = 1 - (e.clientY / innerHeight) * 2;
    if (raw.down) { raw.dx += x - raw.x; raw.dy += y - raw.y; }
    Object.assign(raw, { x, y, seen: true, movedAt: performance.now() });
  };
  addEventListener('pointermove', move, { passive: true });
  element.addEventListener('pointerdown', (e) => { raw.x = (e.clientX / innerWidth) * 2 - 1; raw.y = 1 - (e.clientY / innerHeight) * 2; raw.seen = true; raw.down = true; raw.from = [e.clientX, e.clientY]; raw.movedAt = performance.now(); });
  const lift = (e) => { if (raw.down && raw.from && Math.hypot(e.clientX - raw.from[0], e.clientY - raw.from[1]) < 8) raw.pressed = [raw.x, raw.y]; raw.down = false; raw.from = null; };
  addEventListener('pointerup', lift);
  addEventListener('pointercancel', () => { raw.down = false; raw.from = null; });
  document.addEventListener('pointerleave', () => { raw.seen = false; });

  P.step = (dt, camera, { calm, given }) => {
    // the bench puts the pointer where it wants it
    const now = given || raw, still = performance.now() - raw.movedAt;
    goal[0] = now.seen ? now.x : 0;
    goal[1] = now.seen ? now.y : 0;
    if (calm) goal[0] = goal[1] = 0;
    const at = soft.step(goal, dt);
    P.vx = soft.speed[0]; P.vy = soft.speed[1];
    P.x = goal[0]; P.y = goal[1]; P.sx = at[0]; P.sy = at[1];
    P.awake = damp(P.awake, now.seen && !calm ? (given || still < 1400 ? 1 : 0.35) : 0, 5, dt);
    P.down = now.down;
    P.dx = raw.dx; P.dy = raw.dy; raw.dx = raw.dy = 0;
    P.pressed = raw.pressed; raw.pressed = null;
    caster.setFromCamera(spot.set(P.sx, P.sy), camera);
    ray.copy(caster.ray.direction);
    dropped += dt;
    if (dropped > 0.05) { dropped = 0; Object.assign(P.trail[next], { x: P.sx, y: P.sy, age: 0 }); next = (next + 1) % TRAIL; }
    for (const p of P.trail) p.age += dt;
  };
  // the first of these things under the pointer, or null. exact: where the hand is, not where the spring is
  P.over = (things, camera, exact = true) => {
    if (!goal[0] && !goal[1] && !raw.seen) return null;
    caster.setFromCamera(spot.set(exact ? P.x : P.sx, exact ? P.y : P.sy), camera);
    return caster.intersectObjects(things, true)[0] || null;
  };
  // where the pointer touches a plane through a point, facing the camera or facing a given way
  const plane = new THREE.Plane(), way = new THREE.Vector3();
  P.on = (point, camera, out, facing) => { plane.setFromNormalAndCoplanarPoint(facing || camera.getWorldDirection(way), point); caster.setFromCamera(spot.set(P.sx, P.sy), camera); return caster.ray.intersectPlane(plane, out); };
  return P;
}
