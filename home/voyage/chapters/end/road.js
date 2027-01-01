// A road of light that runs round the black hole, and a small race car that is already driving on it.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { AROUND } from '../../cast/hole.js';
import { TAU, damp, drift } from '../../engine/clock.js';

export const RADIUS = 11.4, LEVEL = -0.35; // how far out the road runs, and how far under the plane of the disc
const HALF = 0.5, STEPS = 320, PACE = 5.2; // half its width, how many pieces the ring is cut into, how fast the road runs under the car
const CAR = 0.95; // how long the car is
const REACH = 0.36; // how far to each side of the nearest point the car may go, in radians of the ring

const ROAD = {
  vertexShader: `uniform vec3 eye; varying vec2 vAt; varying float vSeen, vFar; ${AROUND}
    void main() { float seen = 1.0; vec3 p = around(position, eye, seen); vSeen = seen; vAt = uv; vec4 v = viewMatrix * modelMatrix * vec4(p, 1.0); vFar = -v.z; gl_Position = projectionMatrix * v; }`,
  fragmentShader: `uniform float ran, carAt, shown; varying vec2 vAt; varying float vSeen, vFar;
    void main() {
      if (vSeen < 0.5 || shown < 0.01) discard;
      float along = vAt.x * ${RADIUS.toFixed(1)}, v = vAt.y, edge = smoothstep(0.05, 0.0, abs(abs(v) - 0.92)), lane = smoothstep(0.03, 0.0, abs(abs(v) - 0.34)) * step(0.55, fract((along + ran) * 0.4));
      float from = atan(sin(vAt.x - carAt), cos(vAt.x - carAt)) * ${RADIUS.toFixed(1)}; // how far ahead of the car this bit of road is
      float beam = smoothstep(0.4, 1.0, from) * exp(-from * 0.42) * exp(-v * v * 2.2);
      float trail = step(from, -0.3) * exp(from * 0.3) * (exp(-pow((v - 0.2) / 0.05, 2.0)) + exp(-pow((v + 0.2) / 0.05, 2.0)));
      vec3 c = vec3(0.010, 0.012, 0.018) + vec3(1.0, 0.84, 0.62) * (edge * 2.4 + lane * 1.1) + vec3(1.0, 0.9, 0.72) * beam * 0.55 + vec3(1.0, 0.13, 0.05) * trail * 3.0;
      gl_FragColor = vec4(c * shown * mix(0.3, 1.0, smoothstep(44.0, 12.0, vFar)), 1.0); // far round the ring it thins to a line of light
    }`,
};

function roadShape() {
  const at = [], uv = [], index = [];
  for (let i = 0; i <= STEPS; i++) {
    const a = (i / STEPS) * TAU;
    for (const side of [-1, 1]) { at.push(Math.cos(a) * (RADIUS + side * HALF), LEVEL, Math.sin(a) * (RADIUS + side * HALF)); uv.push(a, side); }
    if (i < STEPS) index.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

const at = (g, x, y, z, rx = 0, ry = 0, rz = 0) => { g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz); g.translate(x, y, z); return g; };
const plain = (g) => { const one = g.index ? g.toNonIndexed() : g; one.deleteAttribute('uv'); return one; };
const join = (list) => mergeGeometries(list.map(plain));

// a low, wide racer, nose toward +x, one unit long: a wedge of a body, a dark canopy, wings front and back, four fat wheels
function carParts() {
  const wedge = new RoundedBoxGeometry(0.74, 0.1, 0.34, 3, 0.04), p = wedge.attributes.position;
  for (let i = 0; i < p.count; i++) { const k = (p.getX(i) + 0.37) / 0.74; p.setZ(i, p.getZ(i) * (1 - 0.5 * k * k)); if (p.getY(i) > 0) p.setY(i, p.getY(i) * (1 - 0.55 * k)); }
  wedge.computeVertexNormals();
  const pod = (z) => at(new RoundedBoxGeometry(0.36, 0.09, 0.1, 3, 0.035), -0.08, 0.075, z), wheel = (x, z) => at(new THREE.CylinderGeometry(0.105, 0.105, 0.1, 22), x, 0.105, z, Math.PI / 2), hub = (x, z) => at(new THREE.CylinderGeometry(0.055, 0.055, 0.104, 14), x, 0.105, z, Math.PI / 2);
  const spots = [[0.3, 0.22], [0.3, -0.22], [-0.32, 0.23], [-0.32, -0.23]];
  return {
    paint: join([at(wedge, 0.08, 0.09, 0), pod(0.17), pod(-0.17), at(new RoundedBoxGeometry(0.3, 0.1, 0.07, 2, 0.03), -0.26, 0.17, 0), at(new THREE.BoxGeometry(0.1, 0.012, 0.5), -0.44, 0.27, 0), at(new THREE.BoxGeometry(0.11, 0.012, 0.52), 0.47, 0.045, 0)]),
    dark: join([at(new THREE.SphereGeometry(0.1, 18, 12).scale(1.5, 0.75, 0.82), 0.0, 0.15, 0), at(new THREE.BoxGeometry(0.02, 0.12, 0.012), -0.44, 0.21, 0.15), at(new THREE.BoxGeometry(0.02, 0.12, 0.012), -0.44, 0.21, -0.15), at(new THREE.BoxGeometry(0.66, 0.02, 0.3), 0, 0.03, 0), ...spots.map(([x, z]) => wheel(x, z))]),
    bright: join(spots.map(([x, z]) => hub(x, z + Math.sign(z) * 0.002))),
    lamps: join([at(new THREE.SphereGeometry(0.022, 10, 8), 0.44, 0.075, 0.07), at(new THREE.SphereGeometry(0.022, 10, 8), 0.44, 0.075, -0.07)]),
    tail: join([at(new THREE.BoxGeometry(0.012, 0.022, 0.22), -0.415, 0.15, 0)]),
  };
}

export function createRoad() {
  const value = (v) => ({ value: v }), group = new THREE.Group(), u = { eye: value(new THREE.Vector3()), ran: value(0), carAt: value(0), shown: value(1) };
  const road = new THREE.Mesh(roadShape(), new THREE.ShaderMaterial({ ...ROAD, uniforms: u, side: THREE.DoubleSide, toneMapped: false }));
  road.frustumCulled = false;
  const parts = carParts(), car = new THREE.Group(), body = new THREE.Group(), lit = (color, power) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), toneMapped: false });
  body.add(
    new THREE.Mesh(parts.paint, new THREE.MeshPhysicalMaterial({ color: '#d2452d', roughness: 0.32, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.12 })),
    new THREE.Mesh(parts.dark, new THREE.MeshStandardMaterial({ color: '#0b0c0f', roughness: 0.42, metalness: 0.6 })),
    new THREE.Mesh(parts.bright, new THREE.MeshStandardMaterial({ color: '#d9dde4', roughness: 0.25, metalness: 1 })),
    new THREE.Mesh(parts.lamps, lit('#fff2d6', 6)), new THREE.Mesh(parts.tail, lit('#ff2a12', 5)),
  );
  body.scale.setScalar(CAR);
  car.add(body);
  group.add(road, car);
  let turn = 0, known = false;
  return {
    group, car, u,
    // here: the lens, measured from the hole. lean: where the pointer is, left to right. shown: 0 to 1
    set(ctx, here, lean, shown) {
      u.eye.value.copy(here);
      u.shown.value = shown;
      u.ran.value = (u.ran.value + ctx.dt * PACE * (1 + ctx.heat * 2)) % 1000;
      group.visible = shown > 0.01;
      if (!group.visible) return;
      // the car keeps to the stretch of road in front of the lens, and wanders along it. The pointer draws it over
      const near = Math.atan2(here.z, here.x), want = near + drift(ctx.t * 0.35, 41) * 0.13 + lean * REACH;
      turn = known ? damp(turn, want, 1.6, ctx.dt) : want;
      known = true;
      u.carAt.value = turn;
      car.position.set(Math.cos(turn) * RADIUS, LEVEL + 0.012, Math.sin(turn) * RADIUS);
      car.rotation.set(0, -turn - Math.PI / 2, 0);
      body.position.y = Math.abs(Math.sin(ctx.t * 23)) * 0.004; // the road is never quite even
      body.rotation.x = drift(ctx.t * 1.3, 43) * 0.012;
      body.scale.setScalar(CAR * shown);
    },
  };
}
