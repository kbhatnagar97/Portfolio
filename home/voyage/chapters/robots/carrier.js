// The one that carries the others out: same family, with a jet pack and wide arms. It comes in from behind us, takes a robot under the arms,
// lifts it away, turns far off and flies straight at the lens until its visor is all there is.
import * as THREE from 'three';
import { LIGHT } from '../../engine/picture.js';
import { lerp, seg, smooth, smoother } from '../../engine/clock.js';
import { createRobot } from './body.js';
import { paintRobot } from './paint.js';
import { box, fuse, metal, piece, ring, rod } from './parts.js';
import { SIZE } from './hangar.js';

export const CARRIER = { number: '00', name: 'Carrier', sub: 'LIFTS THE CREW', accent: '#f3c318', shell: '#dfe2e5', helmet: '#f3c318', lamp: '#ffd98a', wear: 0.8, warn: ['KEEP CLEAR', 'OF THE JETS'], stance: { seed: 9, elbow: 0.5 } };
const VISOR = new THREE.Vector3(0, 2.252 * SIZE, 0.178 * SIZE); // the middle of its visor, from its own feet
const HOLD = new THREE.Vector3(0, -0.74, 0.4); // where the one it carries hangs, from the carrier
const FAR = new THREE.Vector3(0.9, 1.7, -4.6), CLOSE = 0.085; // where it turns, near enough to stay a figure, and how near the glass comes to the lens
const NEARING = 4.3; // how many times over the distance left is cut by e on the way to the lens
const PODS = [-1, 1].map((s) => [s * 0.31, 1.8, -0.27]);
const HALF_PI = Math.PI / 2;
// parts of the way out: come in, take hold, lift and turn, fly at us
const WHEN = { come: [0, 0.26], hold: [0.23, 0.36], lift: [0.36, 0.6], rush: [0.56, 1] };

function jetPack() {
  const dark = '#22252a', steel = '#aab0b8', hot = '#6d5a44', pieces = [piece(box(0.5, 0.1, 0.1, 0.02), dark, [0, 1.95, -0.3]), piece(box(0.5, 0.08, 0.08, 0.02), dark, [0, 1.66, -0.3])];
  for (const [x, y, z] of PODS) pieces.push(piece(rod(0.075, 0.46, 32), '#dfe2e5', [x, y, z]), piece(rod(0.078, 0.05, 32), '#f3c318', [x, y + 0.12, z]), piece(ring(0.075, 0.012, 32), steel, [x, y + 0.23, z], [HALF_PI, 0, 0]), piece(new THREE.CylinderGeometry(0.05, 0.085, 0.12, 32, 1, true), hot, [x, y - 0.29, z]), piece(rod(0.052, 0.03, 24), dark, [x, y - 0.235, z]), piece(box(0.02, 0.3, 0.02, 0.004), steel, [x * 0.82, y, z + 0.05]));
  return new THREE.Mesh(fuse(pieces), Object.assign(metal(), { roughness: 0.42, metalness: 0.6, side: THREE.DoubleSide }));
}

const FLAME = {
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'varying vec2 vUv; uniform float power, time; void main() { float along = 1.0 - vUv.y, flick = 0.8 + 0.2 * sin(time * 47.0 + vUv.x * 20.0) * sin(time * 31.0); float a = pow(1.0 - along, 2.2) * flick * power; gl_FragColor = vec4(mix(vec3(1.0, 0.45, 0.12), vec3(0.75, 0.9, 1.6), smoothstep(0.35, 1.0, 1.0 - along)) * a * 2.4, 1.0); }',
};

export function createCarrier({ small }) {
  const probe = createRobot({}), robot = createRobot({ look: { tints: { shell: CARRIER.shell, helmet: CARRIER.helmet }, atlas: paintRobot(CARRIER, probe.boxes.cover, { small }), wear: CARRIER.wear, lightTint: CARRIER.lamp } });
  const pack = jetPack(), u = { power: { value: 0 }, time: { value: 0 } };
  pack.castShadow = true;
  robot.fix('pack', new THREE.Group().add(pack));
  const flames = PODS.map(([x, y, z]) => { const f = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.5, 20, 1, true), new THREE.ShaderMaterial({ ...FLAME, uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); f.rotation.x = Math.PI; f.position.set(x, y - 0.6, z); f.layers.set(LIGHT); robot.fix('pack', new THREE.Group().add(f)); return f; });
  robot.root.scale.setScalar(SIZE);
  robot.root.visible = false;

  const at = new THREE.Vector3(), start = new THREE.Vector3(), over = new THREE.Vector3(), grip = new THREE.Vector3(), goal = new THREE.Vector3(), v = new THREE.Vector3(), q = new THREE.Quaternion(), face = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), m = new THREE.Matrix4(), turnY = new THREE.Quaternion();
  const state = { fold: 0, lift: 0, room: 0, glass: 0, carried: false };

  return {
    robot, state,
    // e: 0..1 through the way out. eye, forward: the camera, in the chapter's own space. dock: where the robot to carry stands (its feet)
    fly(e, t, eye, forward, dock) {
      const come = smoother(seg(e, ...WHEN.come)), hold = smoother(seg(e, ...WHEN.hold)), lift = smoother(seg(e, ...WHEN.lift)), rush = seg(e, ...WHEN.rush);
      grip.copy(dock).sub(HOLD);
      over.copy(grip).add(v.set(0, 0.5, -0.25));
      start.copy(eye).add(v.set(0.9, 1.9, 2.2));
      // in over our shoulder, in an arc, to above and behind the one it came for
      at.copy(start).lerp(over, come).add(v.set(-0.5, 0.9, 0).multiplyScalar(Math.sin(come * Math.PI)));
      at.lerp(grip, hold);
      let yaw = lerp(Math.PI, 0, smoother(seg(e, 0.08, 0.26))), lean = lerp(0.5, 0, come);
      // up and away, turning its back on us, then round again far off
      const away = lift * lift * (3 - 2 * lift);
      at.lerp(FAR, away).add(v.set(Math.sin(lift * Math.PI) * 1.5, Math.sin(lift * Math.PI) * 0.9, 0));
      yaw += smooth(seg(lift, 0.05, 0.45)) * Math.PI + smooth(seg(lift, 0.6, 1)) * Math.PI;
      lean += Math.sin(lift * Math.PI) * 0.35;
      q.setFromAxisAngle(up, yaw).multiply(turnY.setFromAxisAngle(v.set(1, 0, 0), lean));
      if (rush > 0) {
        // straight at the lens. The distance left shrinks evenly to the eye, so the glass lands softly
        const s = (1 - Math.exp(-NEARING * rush)) / (1 - Math.exp(-NEARING));
        goal.copy(eye).addScaledVector(forward, CLOSE);
        face.setFromRotationMatrix(m.lookAt(eye, goal, up)); // its front toward the lens
        q.slerp(face, smooth(seg(rush, 0, 0.35)));
        v.copy(VISOR).applyQuaternion(q);
        at.lerp(goal.sub(v), s);
      }
      robot.root.position.copy(at);
      robot.root.quaternion.copy(q);
      Object.assign(state, { fold: hold, lift, carried: e >= WHEN.hold[1], room: smooth(seg(rush, 0.35, 0.82)), glass: smooth(seg(rush, 0.88, 0.99)) });
      u.power.value = (0.55 + 0.45 * Math.sin(lift * Math.PI)) * (1 - 0.5 * hold * (1 - lift));
      u.time.value = t;
      for (const [i, f] of flames.entries()) f.scale.set(1, 0.8 + 0.5 * u.power.value + 0.12 * Math.sin(t * 23 + i * 2), 1);
    },
    // where the one it carries stands, for the carrier where it is now
    carry(out, turn) { out.copy(HOLD).applyQuaternion(q).add(at); turn.copy(q); },
  };
}
