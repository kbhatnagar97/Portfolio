// The seven wanderers as beads of enamel: each with a painted surface under a coat of glass, standing on a pin above its own track.
import * as THREE from 'three';
import { painted } from '../../../lib/painted.js';
import { rng } from '../../engine/clock.js';

const TAU = Math.PI * 2;

// in the old order, from the Earth outward. size: of the bead
export const BODIES = [
  { id: 'moon', name: 'Moon', size: 0.078 },
  { id: 'mercury', name: 'Mercury', size: 0.062 },
  { id: 'venus', name: 'Venus', size: 0.088 },
  { id: 'sun', name: 'Sun', size: 0.118 },
  { id: 'mars', name: 'Mars', size: 0.08 },
  { id: 'jupiter', name: 'Jupiter', size: 0.14 },
  { id: 'saturn', name: 'Saturn', size: 0.112 },
];

const SURFACES = {
  moon: { ground: '#d6d1c8', spots: ['#77736f', '#8f8a86', '#a9a39c'], craters: 150 },
  mercury: { ground: '#9a8f82', spots: ['#5e564e', '#c9bdaa'], craters: 110 },
  venus: { bands: ['#f6e3b4', '#d9a964', '#edd29a', '#c98f4e', '#f2d9a0'], wild: 10 },
  sun: { bands: ['#ffd978', '#ffb83a', '#ffe9a8', '#f7a326'], wild: 14 },
  mars: { ground: '#c2512b', spots: ['#7a2a16', '#e08a55', '#a03c1e', '#5e2212'], craters: 30, caps: '#f7ece2' },
  jupiter: { bands: ['#e8c9a0', '#b9774a', '#f3e2c6', '#8f5433', '#d9a878', '#efd6b2', '#a86a44'], wild: 4, storm: '#b5432a' },
  saturn: { bands: ['#ecd7a4', '#d2b071', '#f4e6c2', '#c79c5c', '#e2c78d'], wild: 1.5 },
};

// the surface of one bead. random: its own chance, which the painting uses up in a fixed order
function paint(id, x, w, h, random) {
  const look = SURFACES[id], pick = (list) => list[Math.floor(random() * list.length)];
  x.fillStyle = look.ground || look.bands[0];
  x.fillRect(0, 0, w, h);
  if (look.bands) for (let y = 0; y < h;) {
    const thick = (2 + random() * 14) * (w / 512);
    x.fillStyle = pick(look.bands);
    x.globalAlpha = 0.75;
    x.beginPath();
    for (let i = 0; i <= 32; i++) x.lineTo((i / 32) * w, y + Math.sin((i / 32) * TAU * 3 + y) * look.wild);
    for (let i = 32; i >= 0; i--) x.lineTo((i / 32) * w, y + thick + 2 + Math.sin((i / 32) * TAU * 4 + y * 1.3) * look.wild);
    x.fill();
    y += thick;
  }
  if (look.spots) for (let i = 0; i < 140; i++) {
    x.fillStyle = pick(look.spots);
    x.globalAlpha = 0.1 + random() * 0.3;
    x.beginPath();
    x.ellipse(random() * w, random() * h, (6 + random() * 34) * (w / 512), (4 + random() * 20) * (w / 512), random() * 3, 0, TAU);
    x.fill();
  }
  x.globalAlpha = 1;
  for (let i = 0; i < (look.craters || 0); i++) {
    const X = random() * w, Y = random() * h, r = (1.5 + random() * random() * 12) * (w / 512);
    x.fillStyle = 'rgba(30,28,30,.3)';
    x.beginPath(); x.arc(X, Y, r, 0, TAU); x.fill();
    x.strokeStyle = 'rgba(255,250,240,.4)';
    x.lineWidth = 1.2 * (w / 512);
    x.beginPath(); x.arc(X + 0.8, Y + 0.8, r, 0.2, 2.4); x.stroke();
  }
  if (look.caps) { x.fillStyle = look.caps; x.fillRect(0, 0, w, h * 0.045); x.fillRect(0, h * 0.965, w, h * 0.035); }
  if (look.storm) { x.fillStyle = look.storm; x.beginPath(); x.ellipse(w * 0.64, h * 0.66, w * 0.066, h * 0.07, 0, 0, TAU); x.fill(); x.strokeStyle = '#f0d6b8'; x.lineWidth = w / 128; x.stroke(); }
}
const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d'); // a pen whose painting nobody keeps

// one bead, turning on its own tilted axis inside `spin`
export function createBody({ id, size }, { small = false } = {}) {
  const chance = () => rng(id.length * 31 + id.charCodeAt(0)), wide = small ? 256 : 512, map = painted(wide, wide / 2, (x, w, h) => paint(id, x, w, h, chance())), spin = new THREE.Group(), tilt = new THREE.Group();
  const enamel = id === 'sun'
    ? new THREE.MeshPhysicalMaterial({ map, emissive: '#ffb030', emissiveMap: map, emissiveIntensity: 1.5, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 })
    : new THREE.MeshPhysicalMaterial({ map, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.06 });
  spin.add(new THREE.Mesh(new THREE.SphereGeometry(size, small ? 32 : 48, small ? 24 : 32), enamel));
  tilt.add(spin);
  tilt.rotation.z = id === 'saturn' ? 0.46 : id === 'sun' ? 0.12 : 0.3;
  if (id === 'saturn') {
    const rings = new THREE.RingGeometry(size * 1.35, size * 2.2, 96, 1), uv = rings.attributes.uv, at = rings.attributes.position;
    for (let i = 0; i < at.count; i++) uv.setXY(i, (Math.hypot(at.getX(i), at.getY(i)) - size * 1.35) / (size * 0.85), 0.5);
    const band = painted(256, 4, (x) => {
      // the stripes take their chance from where the bead's painting left off, so that painting is gone through once more, on no canvas to speak of
      const random = chance();
      paint(id, pen, wide, wide / 2, random);
      for (let i = 0; i < 256; i++) { const k = i / 256, gap = Math.abs(k - 0.62) < 0.03 ? 0.1 : 1; x.fillStyle = `rgba(${220 - 50 * random()},${190 - 50 * random()},${130 - 40 * random()},${(0.55 + 0.4 * Math.sin(k * 40) ** 2) * gap})`; x.fillRect(i, 0, 1, 4); }
    });
    band.anisotropy = 1;
    const ring = new THREE.Mesh(rings.rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: band, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.3 }));
    tilt.add(ring);
  }
  return { g: tilt, spin };
}
