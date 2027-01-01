// The Earth of OrbitalSpace, as its own home page takes it apart: the surface is cut along the map into 288 tiles,
// and each one rises by how much the app knows about that place. City lights shine from under them.
import * as THREE from 'three';
import { std, smooth, clamp } from '../kit.js';

const COLS = 24, ROWS = 12, DEGREES = 15, STEPS = 6, THICK = 0.035, D = Math.PI / 180;
// how high each tile rises, in hundredths, row by row from the north west: the app's own count of records in it
const LIFTS = [0,0,0,0,0,7,14,20,0,11,11,0,14,20,0,7,0,0,7,0,0,7,0,0,41,59,61,40,40,30,31,30,36,24,57,42,70,83,53,38,37,39,29,36,37,36,33,34,34,52,37,81,78,77,71,70,50,14,16,88,100,86,70,60,57,56,49,49,59,47,44,40,0,0,0,83,90,93,96,81,7,16,41,82,81,82,74,65,67,66,72,85,80,80,7,0,14,52,0,0,67,80,74,58,11,0,45,46,46,42,57,63,76,88,77,87,67,28,0,7,0,20,0,0,0,51,68,75,56,7,45,64,63,56,64,41,36,76,68,67,64,33,26,39,31,11,27,0,0,14,64,65,79,82,0,16,54,63,66,41,21,0,44,61,58,69,50,37,41,30,37,11,11,0,16,66,86,66,0,11,39,78,74,52,21,0,0,55,60,66,58,49,22,0,0,0,0,18,11,73,76,0,7,11,0,65,18,14,0,7,0,56,44,72,63,60,0,0,7,7,0,0,0,53,31,14,21,0,0,7,7,0,0,0,0,0,7,11,0,40,0,7,0,0,0,0,0,25,21,7,14,0,14,0,7,0,0,0,0,11,0,0,14,7,0,0,0,0,0,0,11,0,0,11,7,7,0,0,0,7,0,0,0,7,7,7,0,18];

const place = (lat, lon, r) => { const a = (lon + 180) * D, b = (90 - lat) * D; return [-r * Math.cos(a) * Math.sin(b), r * Math.cos(b), r * Math.sin(a) * Math.sin(b)]; };

// one tile: a curved face and its four cut sides. Each corner: where it is on the tile, and whether it is at the bottom of a cut
function tileCorners() {
  const out = [], quad = (a, b, c, d) => out.push(a, b, c, a, c, d);
  for (let j = 0; j < STEPS; j++) for (let i = 0; i < STEPS; i++) {
    const [x0, x1, y0, y1] = [i, i + 1, j, j + 1].map((v) => v / STEPS);
    quad([x0, y1, 0], [x1, y1, 0], [x1, y0, 0], [x0, y0, 0]);
  }
  for (const side of [(t) => [t, 1], (t) => [1 - t, 0], (t) => [0, t], (t) => [1, 1 - t]]) for (let i = 0; i < STEPS; i++) {
    const a = side(i / STEPS), b = side((i + 1) / STEPS);
    quad([...a, 0], [...a, 1], [...b, 1], [...b, 0]);
  }
  return out;
}

// how far a tile is up: the busiest leave first. The shader below says the same
const risen = (lift, open) => { const t = smooth(clamp(open * 1.6 - 0.6 * (1 - lift))); return t * (0.05 + 0.5 * lift * lift); };

function tiles(open = 0) {
  const corners = tileCorners(), n = corners.length * COLS * ROWS, position = new Float32Array(n * 3), normal = new Float32Array(n * 3), centre = new Float32Array(n * 3), uv = new Float32Array(n * 2), color = new Float32Array(n * 3), lift = new Float32Array(n);
  let v = 0;
  for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) {
    const north = 90 - row * DEGREES, west = -180 + col * DEGREES, middle = place(north - DEGREES / 2, west + DEGREES / 2, 1), high = LIFTS[row * COLS + col] / 100, up = risen(high, open);
    for (const [x, y, wall] of corners) {
      const lat = north - y * DEGREES, lon = west + x * DEGREES;
      position.set(place(lat, lon, 1 - wall * THICK).map((c, k) => c + middle[k] * up), v * 3);
      normal.set(place(lat, lon, 1), v * 3);
      centre.set(middle, v * 3);
      uv.set([(lon + 180) / 360, (lat + 90) / 180], v * 2);
      color.set(wall ? [0.05, 0.14, 0.3] : [1, 1, 1], v * 3);
      lift[v++] = high;
    }
  }
  const g = new THREE.BufferGeometry();
  for (const [name, data, size] of [['position', position, 3], ['normal', normal, 3], ['centre', centre, 3], ['uv', uv, 2], ['color', color, 3], ['lift', lift, 1]]) g.setAttribute(name, new THREE.BufferAttribute(data, size));
  return g;
}

// as grains of light the land shines and the sea stays deep, or the continents would not show
const landAndSea = (color) => (color.b > color.r * 1.25 ? color.lerp(new THREE.Color('#0d47a8'), 0.8) : color.multiplyScalar(2.6).addScalar(0.08));

export function makePlanet({ earth }, r = 0.74) {
  const open = { value: 0 }, time = { value: 0 }, g = new THREE.Group(), turning = new THREE.Group();
  const skin = std('#ffffff', { map: earth.day, vertexColors: true, roughness: 0.55, clearcoat: 0.25, emissive: '#ffc677', emissiveMap: earth.night, emissiveIntensity: 1.1, side: THREE.DoubleSide });
  skin.userData.shard = new THREE.Color('#2f6fb5');
  skin.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { open, clock: time });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', 'attribute vec3 centre; attribute float lift; uniform float open, clock;\n#include <common>').replace('#include <begin_vertex>', `
      float up = smoothstep(0.0, 1.0, clamp(open * 1.6 - 0.6 * (1.0 - lift), 0.0, 1.0));
      vec3 transformed = centre + (position - centre) * (1.0 - 0.09 * up) + centre * up * (0.05 + 0.5 * lift * lift + 0.008 * sin(clock * 0.9 + centre.x * 9.0 + centre.z * 7.0));`);
  };
  skin.customProgramCacheKey = () => 'tiles';
  const surface = new THREE.Mesh(tiles(), skin), core = new THREE.Mesh(new THREE.SphereGeometry(0.955, 72, 48), std('#0a1c38', { roughness: 0.5, emissive: '#ffd9a0', emissiveMap: earth.night, emissiveIntensity: 3 }));
  surface.frustumCulled = false; // its tiles go further out than its shape says
  turning.add(surface, core);
  turning.scale.setScalar(r);
  g.add(turning);
  // the same globe with its tiles standing up, for whoever needs to know where it is solid
  const still = new THREE.Mesh(tiles(0.55), std('#ffffff', { map: earth.day }));
  still.material.userData.asLight = landAndSea;
  still.scale.setScalar(r);
  still.rotation.y = 3.52; // Africa and Europe to the front
  const shape = new THREE.Group().add(still);
  return { g, shape, set(e, t) { open.value = Math.min(1, e * 1.3); time.value = t; turning.rotation.y = -t * 0.06; } };
}
