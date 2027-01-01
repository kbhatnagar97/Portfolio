// A letter as a solid shape, and the soft studio that metal and glass reflect.
import * as THREE from 'three';

export function glyph(commands, { depth = 0.5, bevel = 0.05 } = {}) {
  const path = new THREE.ShapePath();
  for (const [kind, x, y, x1, y1, x2, y2] of commands) {
    if (kind === 'M') path.moveTo(x, -y);
    else if (kind === 'L') path.lineTo(x, -y);
    else if (kind === 'C') path.bezierCurveTo(x1, -y1, x2, -y2, x, -y);
    else if (kind === 'Q') path.quadraticCurveTo(x1, -y1, x, -y);
  }
  const shapes = path.toShapes(false);
  const g = new THREE.ExtrudeGeometry(shapes.length ? shapes : path.toShapes(true), { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 5, curveSegments: 20 });
  g.center();
  return g;
}

// One maker of soft rooms is enough: each keeps a working copy as big as its result
const makers = new WeakMap();
const makerFor = (renderer) => { if (!makers.has(renderer)) makers.set(renderer, new THREE.PMREMGenerator(renderer)); return makers.get(renderer); };

// size: how many dots wide each of the room's six sides is
export function studio(renderer, { top = 6, side = 2.4, warm = '#fff1dc', cool = '#dfeaff', amb = '#777', size = 256 } = {}) {
  const room = new THREE.Scene(), light = (color, power) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide });
  const panel = (w, h, x, y, z, material) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material); p.position.set(x, y, z); p.lookAt(0, 0, 0); room.add(p); };
  room.add(new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), new THREE.MeshBasicMaterial({ color: amb, side: THREE.BackSide })));
  panel(9, 5, 0, 11, 2, light(warm, top));
  panel(4, 9, -11, 3, 4, light(cool, side));
  panel(3, 10, 11, 2, -2, light(warm, side * 1.3));
  panel(10, 2, 0, 2, 12, light('#fff', side * 0.7));
  const made = makerFor(renderer).fromScene(room, 0.02, 0.1, 100, { size }).texture;
  for (const { geometry, material } of room.children) { geometry.dispose(); material.dispose(); }
  return made;
}
