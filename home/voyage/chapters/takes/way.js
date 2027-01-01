// Where the lines of text run: up out of the gold world, round the road past the pictures, and away into the black hole.
// Each line is one long curve. It is kept as a row of places in a small picture, so the bands and the grains can both read it.
import * as THREE from 'three';
import { lerp, smooth, clamp } from '../../engine/clock.js';

export const HOLE = new THREE.Vector3(0.15, 0, -229.5); // the black hole of the last page, seen from this chapter (story.js: both stand turned the same way)
export const GOLD = new THREE.Vector3(1.74, -150, 9.85); // the world of the awards, straight below
export const COUNT = 4, SAMPLES = 1536; // four posts, so each one gets the time to be read
export const FIRST = 3, APART = 12; // where the first picture hangs along the road, and how far it is to the next
export const STATIONS = Array.from({ length: COUNT }, (_, j) => ({ z: FIRST - APART * j, side: j % 2 ? -1 : 1 }));
export const ROAD_END = -60, FALL_FROM = 15; // where the road ends and the long way begins, and how far from the hole the lines start to wind in
const PHASE = [0.4, 2.9, 5.1, 1.6], LIFT = [3.2, 1.4, 4.6, 2.2]; // each line's own place round the road, and how high over the disc it arrives
const DENSE = 9, PLAIN = 1, CLOSE = 2.4; // places per unit of length: where it is read, on the long ways, and round the hole

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// between the pictures the lines wind round the road like the strands of a rope
const strand = (i, z) => {
  const a = PHASE[i] + z * 0.07 * (i % 2 ? -1 : 1), r = 7.8 + 1.6 * Math.sin(z * 0.11 + i * 1.9);
  return V(Math.cos(a) * r * 1.2, 0.5 + Math.sin(a) * r * 0.75, z);
};

// past its own picture a line comes round the shoulder, crosses the empty half of the screen under the words, and goes on behind the picture, which stays whole
const passing = ({ z, side }) => [[-6.5, 0.5, 10], [-4.6, 0.1, 5.5], [-2.4, -0.04, 2.2], [-0.8, -0.1, 1.2], [0.7, -0.18, 0.2], [2.2, -0.3, -1.3], [4.6, -0.2, -2.8], [6.6, 0.6, -5.5]].map(([x, y, dz]) => V(side * x, y, z + dz));
export const readAt = ({ z, side }) => V(side * -0.8, -0.1, z + 1.2); // the middle of the stretch that can be read

function controls(i) {
  const list = [], station = STATIONS[i], y0 = LIFT[i];
  for (let n = 0; n <= 7; n++) { // up out of the gold, turning
    const t = n / 7, a = PHASE[i] + t * 2.6, r = 4 + 7 * Math.sin(t * Math.PI) + 3 * t;
    list.push(V(GOLD.x * (1 - t) + Math.cos(a) * r, lerp(GOLD.y + 24, -5, t), lerp(GOLD.z, 27, t) + Math.sin(a) * r));
  }
  let passed = false;
  for (let z = 21; z >= ROAD_END; z -= 6.5) {
    if (z < station.z + 13 && z > station.z - 8) { if (!passed) list.push(...passing(station)); passed = true; continue; }
    list.push(strand(i, z));
  }
  for (let n = 1; n <= 12; n++) { // the long way: the rope thins and leans over to the side the disc turns away from
    const t = n / 13, z = lerp(ROAD_END, HOLE.z, t), a = PHASE[i] + t * 5.2, r = lerp(5.2, 1.5, t);
    list.push(V(lerp(0, HOLE.x - FALL_FROM, smooth(t)) + Math.cos(a) * r, lerp(0.5, y0, t) + Math.sin(a) * r * 0.7, z));
  }
  for (let n = 0; n <= 44; n++) { // and winds down into the disc the way its gas does, faster the nearer it gets
    const s = n / 44, r = lerp(FALL_FROM, 2.9, s ** 0.85) + (i - 2) * 0.45 * (1 - s), a = Math.PI + 24 * (1 / Math.sqrt(r) - 1 / Math.sqrt(FALL_FROM));
    list.push(V(HOLE.x + Math.cos(a) * r, y0 * (1 - s) ** 2, HOLE.z + Math.sin(a) * r));
  }
  return list;
}

const densityAt = (p) => (p.z < 26 && p.z > ROAD_END - 6 && p.y > -30 ? DENSE : p.distanceTo(HOLE) < FALL_FROM + 6 ? CLOSE : PLAIN);
// how far along the long way a place is: 0 on the road, 1 at the hole
export const awayAt = (z) => clamp((ROAD_END - 8 - z) / (ROAD_END - 8 - HOLE.z - 30));
const stretchAt = (z) => 1 + 9 * smooth(awayAt(z)); // letters are drawn out long as they fall, the way anything is near a black hole

// gives back the places of all lines as one picture (x, y, z, how many letters have gone by), and what each line needs to know about itself
export function createWay() {
  const data = new Float32Array(SAMPLES * COUNT * 4), lines = [];
  for (let i = 0; i < COUNT; i++) {
    const curve = new THREE.CatmullRomCurve3(controls(i), false, 'centripetal'), fine = curve.getSpacedPoints(9000), step = curve.getLength() / 9000;
    // places lie close together where the line is read and far apart on the long ways
    const weight = new Float32Array(fine.length);
    for (let n = 1; n < fine.length; n++) weight[n] = weight[n - 1] + densityAt(fine[n]) * step;
    const total = weight[fine.length - 1], read = readAt(STATIONS[i]), at = V(0, 0, 0);
    let n = 0, letters = 0, nearest = 1e9, readIndex = 0, breakIndex = 0;
    for (let k = 0; k < SAMPLES; k++) {
      const want = (k / (SAMPLES - 1)) * total;
      while (n < fine.length - 2 && weight[n + 1] < want) n++;
      const part = clamp((want - weight[n]) / Math.max(1e-6, weight[n + 1] - weight[n])), o = (i * SAMPLES + k) * 4, before = at.clone();
      at.lerpVectors(fine[n], fine[n + 1], part);
      if (k) letters += before.distanceTo(at) / stretchAt(at.z);
      data.set([at.x, at.y, at.z, letters], o);
      const d = at.distanceTo(read);
      if (d < nearest) { nearest = d; readIndex = k; }
      if (!breakIndex && at.z < ROAD_END - 10 && at.y > -30) breakIndex = k;
    }
    lines.push({ readIndex, breakIndex, side: STATIONS[i].side });
  }
  const picture = new THREE.DataTexture(data, SAMPLES, COUNT, THREE.RGBAFormat, THREE.FloatType);
  picture.magFilter = picture.minFilter = THREE.NearestFilter;
  picture.needsUpdate = true;
  return { picture, lines, data, at: (i, k, out) => out.fromArray(data, (i * SAMPLES + Math.round(clamp(k, 0, SAMPLES - 1))) * 4) };
}

// a place between two neighbours in the picture, for shaders. row: which line, i: how far along it, in places
export const WAY_AT = `
  vec4 wayAt(float row, float i) {
    float f = clamp(i, 0.0, ${(SAMPLES - 1).toFixed(1)}), a = floor(f);
    return mix(texelFetch(way, ivec2(int(a), int(row)), 0), texelFetch(way, ivec2(int(min(a + 1.0, ${(SAMPLES - 1).toFixed(1)})), int(row)), 0), f - a);
  }`;
