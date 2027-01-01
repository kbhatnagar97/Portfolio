// How a robot holds itself and stays alive while it waits: weight from foot to foot, a head that follows the pointer, fingers, breath in its lights.
import { clamp, drift } from '../../engine/clock.js';

const DOWN = 1.36; // radians that bring an arm from straight out to hanging

// stance: { lean, armOut, elbow, headTilt, seed, fold: arms brought forward to hold something }. look: [yaw, pitch] the head turns by. lift: 0..1 hanging from the carrier
export function act(robot, t, { stance = {}, look = [0, 0], lift = 0, still = false } = {}) {
  const { bones: b } = robot, { lean = 0, armOut = 0, elbow = 0.3, headTilt = 0, seed = 0, fold = 0 } = stance, life = still ? 0 : 1, s = seed * 7.1;
  const shift = drift(t * 0.55, s) * life, breath = Math.sin(t * 0.9 + s) * life;
  b.waist.rotation.set(0.01 * breath, drift(t * 0.3, s + 2) * 0.05 * life, shift * 0.022 + lean * 0.05);
  b.torso.rotation.set(0.012 * breath + lift * 0.1, drift(t * 0.36, s + 5) * 0.06 * life, -shift * 0.03 - lean * 0.03);
  b.neckBase.rotation.set(0, 0, 0);
  b.neckPitch.rotation.x = clamp(look[1] * 0.5 + headTilt * 0.5, -0.4, 0.4) - lift * 0.12;
  b.neckYaw.rotation.y = look[0] * 0.55;
  b.head.rotation.set(clamp(look[1] * 0.5, -0.3, 0.3) + headTilt * 0.5, look[0] * 0.45 + drift(t * 0.5, s + 8) * 0.07 * life, drift(t * 0.4, s + 11) * 0.03 * life);
  for (const [side, way] of [['L', 1], ['R', -1]]) {
    const own = drift(t * 0.6, s + way * 3) * life, out = armOut + lift * 0.5;
    b['shoulderIn' + side].rotation.set(0, 0, 0);
    b['shoulder' + side].rotation.set(0.05 * own - fold * 0.5, 0, -way * (DOWN - out - 0.02 * breath));
    b['bicep' + side].rotation.set(fold * 0.55, 0, 0);
    b['elbow' + side].rotation.set(0, -way * (elbow + 0.06 * own), way * 0.12);
    b['hand' + side].rotation.set(0.1 * own, 0, 0);
    b['fingers' + side].rotation.set(0, 0, -way * (0.35 + 0.3 * Math.sin(t * 0.7 + s + way)) * (0.4 + 0.6 * life));
  }
}
