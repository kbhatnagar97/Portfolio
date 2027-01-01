// Pins for Hapnin's cities. They lie on the open map and stand up one after another, each with its name printed beside it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createLettering } from '../../engine/lettering.js';
import { clamp, seg, swing } from '../../engine/clock.js';
import { RADIUS } from './globe.js';

const RAD = Math.PI / 180, HIGH = 0.3, HEAD = 0.07;
const LEFT = new Set(['Mumbai', 'Goa', 'Bengaluru', 'Ahmedabad', 'Jaipur']); // names that stand to the left of their pin, so none lies on another
const ROUTE = [0, 9, 7, 1, 6, 8, 2, 4, 3, 5, 0], ROUTE_WIDE = 0.014, ROUTE_STEPS = 18; // one road through all the cities and back to the first
const ROAD = {
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'varying vec2 vUv; uniform vec3 tint; uniform float drawn; void main() { if (vUv.x > drawn) discard; float edge = abs(vUv.y - 0.5) * 2.0; gl_FragColor = vec4(mix(tint, vec3(1.0, 0.96, 0.9), smoothstep(0.55, 0.7, edge)), 1.0); }',
};
const SHADE = {
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
  fragmentShader: 'varying vec2 vUv; uniform float amount; void main() { float d = length(vUv); gl_FragColor = vec4(0.12, 0.08, 0.05, (1.0 - smoothstep(0.0, 1.0, d)) * 0.42 * amount); }',
};

// cities: [[name, lat, lon]]. middle: the longitude the map is opened around
export function createPins({ cities, middle, ink, accent, pin = '#ff4b38' }) {
  const group = new THREE.Group(), n = cities.length;
  const needle = new THREE.CylinderGeometry(0.0035, 0.0012, HIGH - HEAD, 10).translate(0, (HIGH - HEAD) / 2, 0), head = new THREE.SphereGeometry(HEAD, 28, 20).translate(0, HIGH - HEAD * 0.4, 0), collar = new THREE.CylinderGeometry(0.012, 0.006, 0.02, 14).translate(0, HIGH - HEAD * 1.3, 0);
  const shape = mergeGeometries([needle, head, collar]).rotateX(Math.PI / 2); // it stands along z, out of the paper
  const pins = new THREE.InstancedMesh(shape, new THREE.MeshPhysicalMaterial({ color: pin, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.12 }), n);
  const shadeU = { amount: { value: 0 } }, shades = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ ...SHADE, uniforms: shadeU, transparent: true, depthWrite: false }), n);
  pins.frustumCulled = shades.frustumCulled = false;
  group.add(shades, pins);
  const places = cities.map(([name, lat, lon]) => ({ name, x: RADIUS * (lon - middle) * RAD, y: RADIUS * lat * RAD }));
  const names = places.map(({ name, x, y }) => {
    const row = createLettering(name, { high: 0.085, color: ink, weight: 640, sharp: 110, tracking: 0 });
    row.mesh.position.set(x + (LEFT.has(name) ? -1 : 1) * (0.11 + row.wide / 2), y, RADIUS + 0.004);
    group.add(row.mesh);
    return row;
  });
  // the road: a ribbon from city to city, a little crooked as roads are
  const line = [], uv = [], index = [], bend = (i, t) => Math.sin(t * Math.PI) * 0.05 * (i % 2 ? 1 : -1);
  for (let i = 0; i < ROUTE.length - 1; i++) for (let k = 0; k <= ROUTE_STEPS; k++) {
    const a = places[ROUTE[i]], b = places[ROUTE[i + 1]], t = k / ROUTE_STEPS, dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy), x = a.x + dx * t - (dy / l) * bend(i, t), y = a.y + dy * t + (dx / l) * bend(i, t), base = line.length / 3;
    for (const side of [-1, 1]) { line.push(x - (dy / l) * side * ROUTE_WIDE, y + (dx / l) * side * ROUTE_WIDE, RADIUS + 0.0015); uv.push((i + t) / (ROUTE.length - 1), side * 0.5 + 0.5); }
    if (k < ROUTE_STEPS) index.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }
  const roadU = { tint: { value: new THREE.Color(accent) }, drawn: { value: 0 } }, road = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ ...ROAD, uniforms: roadU, side: THREE.DoubleSide, toneMapped: false }));
  road.geometry.setAttribute('position', new THREE.Float32BufferAttribute(line, 3));
  road.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  road.geometry.setIndex(index);
  road.frustumCulled = false;
  group.add(road);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), lean = new THREE.Vector3(1, 0, 0), at = new THREE.Vector3(), size = new THREE.Vector3();
  return {
    group, places,
    // stand: 0 all lying, 1 all up. near: makes them small again as the camera dives past
    set(stand, near = 1) {
      group.visible = stand > 0.002;
      if (!group.visible) return;
      places.forEach(({ x, y }, i) => {
        const own = seg(stand, i * 0.07, i * 0.07 + 0.36), up = swing(own), s = clamp(own * 3) * near;
        q.setFromAxisAngle(lean, (1 - up) * 1.45);
        m.compose(at.set(x, y, RADIUS + 0.002), q, size.setScalar(Math.max(0.0001, s)));
        pins.setMatrixAt(i, m);
        q.identity();
        m.compose(at.set(x + 0.03, y - 0.035 - (1 - up) * 0.05, RADIUS + 0.003), q, size.set(0.2 * s + 0.0001, (0.13 + (1 - up) * 0.12) * s + 0.0001, 1));
        shades.setMatrixAt(i, m);
        names[i].u.amount.value = clamp(own * 2 - 0.6) * near;
      });
      pins.instanceMatrix.needsUpdate = shades.instanceMatrix.needsUpdate = true;
      shadeU.amount.value = clamp(stand * 3);
      roadU.drawn.value = seg(stand, 0.1, 0.95) * (near > 0.5 ? 1 : 0);
    },
  };
}
