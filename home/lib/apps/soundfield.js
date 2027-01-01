// The field of sound from VideoNote's own home page: hundreds of bars that rise and fall like a voice, dark red to hot orange.
import * as THREE from 'three';
import { std, rng } from '../kit.js';

const DEEP = new THREE.Color('#7a1800'), VIVID = new THREE.Color('#ff4a10'), HOT = new THREE.Color('#ff9a4a');

// across: bars from side to side. gap: from one bar to the next. high: how far the loudest one rises
export function makeSoundField({ across = 24, gap = 0.083, high = 0.5, glow = 1 } = {}) {
  const random = rng(17), reach = (across / 2) * gap, spots = [];
  for (let i = 0; i < across; i++) for (let j = 0; j < across; j++) {
    const x = (i - across / 2 + 0.5) * gap, z = (j - across / 2 + 0.5) * gap;
    if (Math.hypot(x, z) <= reach) spots.push({ x, z, own: random() * Math.PI * 2, far: Math.hypot(x, z) / reach });
  }
  const material = std('#ffffff', { roughness: 0.34, metalness: 0.1, emissive: '#5a1400', emissiveIntensity: glow }), bars = new THREE.InstancedMesh(new THREE.BoxGeometry(gap * 0.6, 1, gap * 0.6).translate(0, 0.5, 0), material, spots.length), place = new THREE.Matrix4(), color = new THREE.Color();
  material.userData.shard = VIVID;
  bars.frustumCulled = false;
  bars.setColorAt(0, VIVID);
  const g = new THREE.Group().add(bars), wide = 1.95 / reach; // his waves are made for a field four units from its middle
  return { g, reach, set(open, t) {
    spots.forEach(({ x, z, own, far }, i) => {
      const X = x * wide, Z = z * wide, wave = Math.sin(t * 0.9 + X * 1.6 + Z * 1.1 + own * 0.35) * Math.cos(t * 0.6 + Z * 1.4 - own * 0.25), raw = 0.5 + 0.5 * wave;
      const tall = (0.05 + raw * raw * 1.05) * high * (0.75 + 0.6 * open) * (1 - far * far * 0.55);
      bars.setMatrixAt(i, place.makeScale(1, tall, 1).setPosition(x, 0, z));
      bars.setColorAt(i, raw < 0.55 ? color.copy(DEEP).lerp(VIVID, raw / 0.55) : color.copy(VIVID).lerp(HOT, (raw - 0.55) / 0.45));
    });
    bars.instanceMatrix.needsUpdate = bars.instanceColor.needsUpdate = true;
  } };
}
