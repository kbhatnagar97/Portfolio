// The bright studio: one long pale table, and window bars whose shadows wander over everything on it.
import * as THREE from 'three';
import { TOP, block, paint, put } from './cases-kit.js';
import { rng } from '../../engine/clock.js';

const LONG = 56, DEEP = 4.6, THICK = 0.2;
const BARS = 4;

const wood = () => paint(2048, 512, (x, w, h) => {
  const random = rng(5);
  x.fillStyle = '#e9dcc4'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 520; i++) {
    const y = random() * h, dark = random() < 0.12;
    x.strokeStyle = dark ? `rgba(150, 112, 70, ${0.10 + random() * 0.12})` : `rgba(${random() < 0.5 ? '255, 248, 232' : '176, 140, 96'}, ${0.05 + random() * 0.09})`;
    x.lineWidth = 0.6 + random() * (dark ? 3 : 1.6);
    x.beginPath();
    const wave = 2 + random() * 7, phase = random() * 7;
    for (let px = 0; px <= w; px += 64) x.lineTo(px, y + Math.sin((px / w) * Math.PI * 2 * Math.round(1 + random() * 2) + phase) * wave);
    x.stroke();
  }
}, { repeat: true });

export function createStudio() {
  const group = new THREE.Group();
  const grain = wood();
  grain.repeat.set(LONG / 9, 1);
  const table = put(group, block(LONG, THICK, DEEP, 0.035), new THREE.MeshStandardMaterial({ map: grain, color: '#cfc3b0', roughness: 0.58 }), [0, TOP - THICK / 2, 0.2]);
  table.receiveShadow = true;

  // window bars between the sun and the table. They are never seen, only their shadows
  const unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const bars = Array.from({ length: BARS }, (_, i) => {
    const mesh = put(group, new THREE.BoxGeometry(0.22, 0.05, 16), unseen, [0, 9, 4]);
    mesh.castShadow = true;
    mesh.rotation.y = 0.5;
    return { mesh, lane: i - (BARS - 1) / 2 };
  });

  return {
    group, table,
    // eyeX: where along the table the camera is
    set(ctx, eyeX) {
      // the bars slide slowly and for ever, wrapped around the place where the camera is
      for (const b of bars) {
        const lane = ((b.lane * 3.4 + ctx.t * 0.11) % (BARS * 3.4) + BARS * 3.4) % (BARS * 3.4) - (BARS * 3.4) / 2;
        b.mesh.position.set(eyeX - 4.6 + lane, 5.2, 5.2);
      }
    },
  };
}
