// The quiet pale hall the crew stands in: a floor that takes their shadows, a dock for each, far columns, and their names in giant letters behind them.
import * as THREE from 'three';
import { createLettering } from '../../engine/lettering.js';
import { painted } from '../../../lib/painted.js';
import { box, cable, fuse, metal, piece, ring, rod } from './parts.js';

const GAP = 2.3;
export const FLOOR = -2.275, SIZE = 1.3; // between two robots, where the floor lies, how much bigger than the model they stand
const WAIST = 1.2068; // where the model ends below, in its own measure
const HALF_PI = Math.PI / 2;

// A maintenance dock: a base plate bolted to the floor, a lift column with its piston and bellows, a collar whose two jaws clamp the robot's waist,
// braces, a service cabinet behind, and the cables that feed the robot from it
function dockShape() {
  const body = '#d9dcdf', dark = '#23262b', steel = '#aab0b8', hazard = '#f3c318', pieces = [
    piece(box(1.0, 0.035, 0.8, 0.012), '#30343a', [0, 0.0175, -0.04]), piece(box(0.94, 0.006, 0.74, 0.002), '#3b4047', [0, 0.037, -0.04]),
    piece(rod(0.3, 0.03, 48), dark, [0, 0.05, 0]), piece(ring(0.3, 0.012, 48), hazard, [0, 0.065, 0], [HALF_PI, 0, 0]),
    // the column: a sleeve, the polished piston that lifts, bellows where it leaves the sleeve
    piece(new THREE.CylinderGeometry(0.13, 0.17, 0.5, 40), body, [0, 0.31, 0]), piece(rod(0.175, 0.04, 40), dark, [0, 0.08, 0]), piece(ring(0.132, 0.008, 40), hazard, [0, 0.45, 0], [HALF_PI, 0, 0]),
    piece(rod(0.075, 0.6, 32), '#c9ced4', [0, 0.84, 0]),
    // the collar under the waist and the two jaws that hold it
    piece(rod(0.125, 0.07, 36), dark, [0, WAIST - 0.075, 0]), piece(ring(0.125, 0.01, 36), steel, [0, WAIST - 0.04, 0], [HALF_PI, 0, 0]),
    // the cabinet behind, with its door, vents and handle
    piece(box(0.42, 0.56, 0.2, 0.02), body, [0, 0.33, -0.31]), piece(box(0.36, 0.3, 0.012, 0.004), '#c3c7cc', [0, 0.4, -0.208]), piece(box(0.012, 0.1, 0.02, 0.004), dark, [0.14, 0.4, -0.198]), piece(box(0.44, 0.03, 0.22, 0.008), dark, [0, 0.62, -0.31]),
    piece(box(0.05, 0.05, 0.03, 0.008), dark, [-0.13, 0.57, -0.2]),
  ];
  for (let i = 0; i < 6; i++) pieces.push(piece(ring(0.1 - (i % 2) * 0.012, 0.014, 28), dark, [0, 0.57 + i * 0.026, 0], [HALF_PI, 0, 0]));
  for (let i = 0; i < 5; i++) pieces.push(piece(box(0.3, 0.012, 0.008, 0.003), '#3a3e45', [0, 0.13 + i * 0.028, -0.208]));
  for (const s of [-1, 1]) {
    // a jaw: an arm out from the column, a pad on the waist, the pin it turns on and the screw that closes it
    pieces.push(piece(box(0.07, 0.05, 0.16, 0.012), hazard, [s * 0.165, WAIST - 0.03, 0]), piece(box(0.03, 0.09, 0.2, 0.008), dark, [s * 0.14, WAIST + 0.01, 0]), piece(rod(0.014, 0.08, 12), steel, [s * 0.185, WAIST - 0.03, 0.06]), piece(rod(0.02, 0.012, 6), steel, [s * 0.205, WAIST - 0.03, -0.04], [0, 0, HALF_PI]), piece(rod(0.008, 0.1, 8), steel, [s * 0.25, WAIST - 0.03, -0.04], [0, 0, HALF_PI]), piece(rod(0.02, 0.03, 12), dark, [s * 0.3, WAIST - 0.03, -0.04], [0, 0, HALF_PI]));
    // a brace from the plate up to the sleeve
    pieces.push(piece(rod(0.014, 0.52, 10), steel, [s * 0.27, 0.27, -0.02], [0, 0, s * 0.62]), piece(rod(0.026, 0.03, 12), dark, [s * 0.42, 0.06, -0.02]), piece(rod(0.024, 0.04, 12), dark, [s * 0.125, 0.47, -0.02], [0, 0, HALF_PI]));
    // the feed from the cabinet up to the collar
    pieces.push(piece(cable([[s * 0.1, 0.63, -0.3], [s * 0.19, 0.8, -0.3], [s * 0.2, 1.02, -0.2], [s * 0.1, WAIST - 0.07, -0.1]], 0.014), s > 0 ? dark : '#c8a01c'), piece(rod(0.022, 0.03, 12), steel, [s * 0.1, 0.64, -0.3]));
  }
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; pieces.push(piece(rod(0.011, 0.03, 8), steel, [Math.cos(a) * 0.13, WAIST - 0.075, Math.sin(a) * 0.13], [0, -a, HALF_PI])); }
  for (const x of [-0.45, 0.45]) for (const z of [-0.39, 0.31]) pieces.push(piece(rod(0.02, 0.014, 6), steel, [x, 0.04, z]), piece(rod(0.011, 0.024, 10), '#70767e', [x, 0.045, z]));
  // a power lead across the plate to the cabinet
  pieces.push(piece(cable([[0.47, 0.05, 0.2], [0.36, 0.05, 0.05], [0.4, 0.05, -0.2], [0.2, 0.06, -0.33]], 0.012), dark));
  return fuse(pieces);
}

function floorPaint(crew, small) {
  const per = small ? 205 : 410, u = per / 410;
  return painted(per * crew.length, per * 0.9, (x, W, H) => crew.forEach((member, i) => {
    const cx = (i + 0.5) * per, cy = H * 0.42;
    x.strokeStyle = 'rgba(30,34,40,0.55)'; x.lineWidth = 5 * u; x.beginPath(); x.roundRect(cx - per * 0.36, cy - per * 0.3, per * 0.72, per * 0.6, 14 * u); x.stroke();
    x.fillStyle = member.accent; x.fillRect(cx - per * 0.36, cy + per * 0.34, per * 0.72, 9 * u);
    x.fillStyle = 'rgba(30,34,40,0.72)'; x.font = `800 ${92 * u}px Archivo, system-ui, sans-serif`; x.fontStretch = '75%'; x.textAlign = 'left'; x.fillText(member.number, cx - per * 0.36, cy + per * 0.34 + 96 * u);
    x.font = `500 ${17 * u}px "JetBrains Mono", monospace`; x.fontStretch = 'normal'; x.textAlign = 'right'; x.fillText(`BAY ${member.number}`, cx + per * 0.36, cy + per * 0.34 + 34 * u);
    for (let k = 0; k < 7; k++) { x.fillStyle = k % 2 ? 'rgba(30,34,40,0.7)' : '#f3c318'; x.fillRect(cx - per * 0.36 + k * per * 0.03, cy - per * 0.3 - 16 * u, per * 0.03, 9 * u); }
  }));
}

export function createHangar(crew, { small }) {
  const g = new THREE.Group(), wide = GAP * crew.length;
  // the floor fades out into the world's own color, so the hall has no edge
  const ground = new THREE.MeshStandardMaterial({ color: '#c6cbd0', roughness: 0.62, metalness: 0, transparent: true });
  ground.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPlace;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlace = position.xy;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vPlace;').replace('#include <color_fragment>', `float seam = smoothstep(0.012, 0.0, abs(fract(vPlace.x / ${GAP.toFixed(2)}) - 0.5)) + smoothstep(0.012, 0.0, abs(fract(vPlace.y / ${GAP.toFixed(2)} + 0.31) - 0.5)); diffuseColor.rgb *= 1.0 - 0.14 * min(seam, 1.0); diffuseColor.a *= (1.0 - smoothstep(4.5, 12.0, abs(vPlace.y))) * (1.0 - smoothstep(${(wide * 0.5 + 2).toFixed(1)}, ${(wide * 0.5 + 9).toFixed(1)}, abs(vPlace.x)));`);
  };
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(wide + 20, 26), ground);
  floor.rotation.x = -HALF_PI; floor.position.set(0, FLOOR, 0); floor.receiveShadow = true; floor.renderOrder = -3;
  const marks = new THREE.Mesh(new THREE.PlaneGeometry(wide, GAP * 0.9), new THREE.MeshStandardMaterial({ map: floorPaint(crew, small), transparent: true, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2 }));
  marks.rotation.x = -HALF_PI; marks.position.set(0, FLOOR + 0.002, 0.18); marks.receiveShadow = true; marks.renderOrder = -2;
  const docks = new THREE.InstancedMesh(dockShape(), Object.assign(metal(), { roughness: 0.45, metalness: 0.35 }), crew.length), m = new THREE.Matrix4();
  crew.forEach((_, i) => docks.setMatrixAt(i, m.makeScale(SIZE, SIZE, SIZE).setPosition((i - (crew.length - 1) / 2) * GAP, FLOOR, 0)));
  docks.castShadow = docks.receiveShadow = true;
  docks.frustumCulled = false; // three asks only once how far they reach, and they roll aside later
  // far behind: columns and a beam, almost the color of the air
  const far = [];
  for (let i = -3; i <= 3; i++) far.push(piece(box(0.7, 16, 0.7, 0.05), '#ffffff', [i * 6.9, FLOOR + 8, -14]));
  far.push(piece(box(60, 0.7, 0.8, 0.05), '#ffffff', [0, 5.4, -14.2]));
  const columns = new THREE.Mesh(fuse(far), new THREE.MeshBasicMaterial({ color: '#c9ced4', transparent: true, opacity: 0.2, depthWrite: false }));
  columns.renderOrder = -4;
  const names = crew.map((member, i) => {
    const row = createLettering(member.call, { high: 1.34, color: member.accent, weight: 800, stretch: 'condensed', sharp: small ? 384 : 640 }); // on a phone a name never fills more dots than that
    row.mesh.position.set((i - (crew.length - 1) / 2) * GAP, 0.72, -3.6);
    row.mesh.renderOrder = -1;
    return row;
  });
  g.add(floor, marks, docks, columns, ...names.map((n) => n.mesh));
  const place = (i) => (i - (crew.length - 1) / 2) * GAP;
  // a dock rolls aside with its robot when the one beside it opens
  const roll = (i, aside) => { docks.setMatrixAt(i, m.makeScale(SIZE, SIZE, SIZE).setPosition(place(i) + aside, FLOOR, 0)); docks.instanceMatrix.needsUpdate = true; };
  return { g, names, place, roll };
}
