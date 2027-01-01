// What each of the crew carries for its own job. Small, real looking gear fixed to the pack, a shoulder or a forearm.
import * as THREE from 'three';
import { box, fuse, metal, piece, ring, rod } from './parts.js';

const DARK = '#1c1f24', STEEL = '#aab0b8', PAPER = '#f3f1ea';
const HALF_PI = Math.PI / 2;
const lit = (geometry, color) => new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: new THREE.Color(color) }));

const KINDS = {
  // Newsroom: a mast on the pack with a small dish that keeps searching
  mast(accent) {
    const dish = new THREE.Mesh(fuse([piece(new THREE.SphereGeometry(0.07, 28, 10, 0, Math.PI * 2, 0, 1.0), PAPER, [0, 0, -0.05], [HALF_PI, 0, 0]), piece(rod(0.004, 0.07, 8), STEEL, [0, 0, 0.02], [HALF_PI, 0, 0]), piece(rod(0.009, 0.012, 10), accent, [0, 0, 0.055], [HALF_PI, 0, 0])]), Object.assign(metal(), { side: THREE.DoubleSide, roughness: 0.4, metalness: 0.5 }));
    dish.position.set(0.14, 2.6, -0.25);
    const lamp = lit(new THREE.SphereGeometry(0.008, 12, 8), '#ff3b2f');
    lamp.position.set(0.14, 2.665, -0.25);
    return { bone: 'pack', solid: [piece(rod(0.009, 0.46, 12), STEEL, [0.14, 2.36, -0.25]), piece(rod(0.02, 0.05, 16), DARK, [0.14, 2.14, -0.25]), piece(rod(0.012, 0.03, 12), accent, [0.14, 2.5, -0.25]), piece(rod(0.0035, 0.3, 6), DARK, [0.1, 2.3, -0.25])], extra: [dish, lamp], set(t) { dish.rotation.set(-0.35, Math.sin(t * 0.4) * 0.9, 0); lamp.material.color.setScalar(1).multiply(lamp.userData.tint ||= new THREE.Color('#ff3b2f')).multiplyScalar(Math.sin(t * 3.2) > 0.2 ? 2.2 : 0.25); } };
  },
  // First to Apply: a screen on the forearm with the newest postings
  slate(accent) {
    const screen = lit(new THREE.PlaneGeometry(0.1, 0.05), accent);
    screen.position.set(0.86, 1.921, 0.185); screen.rotation.set(-HALF_PI, 0, 0.26);
    return { bone: 'handL', solid: [piece(box(0.12, 0.014, 0.064, 0.004), DARK, [0.86, 1.912, 0.185], [0, -0.26, 0]), piece(box(0.13, 0.01, 0.02, 0.003), STEEL, [0.86, 1.905, 0.185], [0, -0.26, 0])], extra: [screen], set(t) { screen.material.color.set(accent).multiplyScalar(0.55 + 0.3 * Math.sin(t * 1.7)); } };
  },
  // Inbox Triage: a letter rack on the pack
  tray(accent) {
    const solid = [piece(box(0.3, 0.02, 0.1, 0.004), DARK, [0, 2.13, -0.25]), piece(box(0.3, 0.07, 0.006, 0.002), STEEL, [0, 2.17, -0.3]), piece(box(0.3, 0.045, 0.006, 0.002), STEEL, [0, 2.16, -0.2])];
    for (let i = 0; i < 6; i++) solid.push(piece(box(0.008, 0.11 - (i % 3) * 0.014, 0.085, 0.001), i === 4 ? accent : PAPER, [-0.11 + i * 0.044, 2.19, -0.25], [0, 0, (i % 2 ? -1 : 1) * 0.08]));
    return { bone: 'pack', solid };
  },
  // Watchdog: a warning light on the shoulder
  beacon(accent) {
    const dome = lit(new THREE.SphereGeometry(0.03, 20, 12, 0, Math.PI * 2, 0, HALF_PI), accent);
    dome.position.set(0.215, 2.085, -0.02);
    return { bone: 'torso', solid: [piece(rod(0.034, 0.016, 20), DARK, [0.215, 2.078, -0.02]), piece(ring(0.032, 0.004, 20), STEEL, [0.215, 2.086, -0.02], [HALF_PI, 0, 0])], extra: [dome], set(t) { dome.material.color.set(accent).multiplyScalar(0.5 + 1.9 * Math.pow(Math.max(0, Math.sin(t * 2.4)), 6)); } };
  },
  // Trading Lab: a dial on the forearm whose needle never rests
  gauge(accent) {
    const needle = new THREE.Mesh(fuse([piece(box(0.004, 0.001, 0.03, 0.0004), '#d23b2f', [0, 0, -0.012])]), metal());
    needle.position.set(-0.86, 1.925, 0.185);
    return { bone: 'handR', solid: [piece(rod(0.036, 0.016, 28), DARK, [-0.86, 1.912, 0.185]), piece(ring(0.036, 0.004, 28), accent, [-0.86, 1.921, 0.185], [HALF_PI, 0, 0]), piece(rod(0.031, 0.002, 28), PAPER, [-0.86, 1.921, 0.185]), piece(box(0.1, 0.01, 0.02, 0.003), STEEL, [-0.86, 1.905, 0.185])], extra: [needle], set(t) { needle.rotation.y = Math.sin(t * 0.9) * 0.7 + Math.sin(t * 5.3) * 0.08; } };
  },
};

export function createTool(kind, accent, robot) {
  const made = KINDS[kind]?.(accent);
  if (!made) return null;
  const body = new THREE.Mesh(fuse(made.solid), Object.assign(metal(), { roughness: 0.45, metalness: 0.55 })), holder = new THREE.Group().add(body, ...(made.extra || []));
  body.castShadow = body.receiveShadow = true;
  robot.fix(made.bone, holder);
  return { set: made.set || (() => {}) };
}
