// The gold ring that rolls up the road. A wide band with bevelled edges, its tread engraved with the years so you can see it turn,
// fine scratches in the polish, and a bright inner hoop.
import * as THREE from 'three';

export const RADIUS = 0.372;
const WIDE = 0.15, THICK = 0.062, BEVEL = 0.012, RIVETS = 3;
const YEARS = '2016  ·  2020  ·  2022  ·  2024  ·  2026  ·  ';

// one picture for the whole skin: the rows run across the band, from the inner face over one side, the tread and the other side
function skin(small) {
  const w = small ? 2048 : 4096, h = w / 8, canvas = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = canvas.getContext('2d');
  x.fillStyle = '#808080';
  x.fillRect(0, 0, w, h);
  // hairline scratches all the way round, as a lathe leaves them
  for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(${i % 2 ? 255 : 0},${i % 2 ? 255 : 0},${i % 2 ? 255 : 0},${0.02 + (i % 7) * 0.006})`; x.fillRect(0, (i * 97) % h, w, 1); }
  // the sides: a ruler of months
  for (const [from, to] of [[0.2, 0.34], [0.66, 0.8]]) for (let i = 0; i < 240; i++) { const tall = i % 12 === 0 ? 1 : i % 6 === 0 ? 0.6 : 0.3, y0 = from * h, y1 = to * h, mid = (y0 + y1) / 2, half = ((y1 - y0) / 2) * tall * 0.8; x.fillStyle = '#202020'; x.fillRect((i / 240) * w, mid - half, w / 1400, half * 2); }
  // the tread: the years, cut deep, between two grooves
  x.fillStyle = '#161616';
  x.fillRect(0, h * 0.375, w, h * 0.012);
  x.fillRect(0, h * 0.613, w, h * 0.012);
  x.font = `800 ${h * 0.17}px Archivo`;
  x.textBaseline = 'middle';
  x.letterSpacing = `${h * 0.02}px`;
  const one = x.measureText(YEARS).width, times = Math.max(1, Math.round(w / one));
  for (let i = 0; i < times; i++) x.fillText(YEARS, (i * w) / times, h * 0.5, w / times);
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.anisotropy = 16;
  map.colorSpace = THREE.NoColorSpace;
  return map;
}

// the band's outline, from the axle outward: [how far from the axle, how far across, where on the picture]
const OUTLINE = (() => {
  const r0 = RADIUS - THICK, r1 = RADIUS, a = WIDE / 2, b = BEVEL;
  return [[r0, -a + b, 0], [r0, a - b, 0.16], [r0 + b, a, 0.2], [r1 - b, a, 0.34], [r1, a - b, 0.37], [r1, -a + b, 0.63], [r1 - b, -a, 0.66], [r0 + b, -a, 0.8], [r0, -a + b, 1]];
})();

export function createRing({ small }) {
  const around = small ? 96 : 192, g = new THREE.LatheGeometry(OUTLINE.map(([r, across]) => new THREE.Vector2(r, across)), around), uv = g.attributes.uv, rows = OUTLINE.length;
  // the lathe counts the outline evenly. The picture wants each face where it was drawn
  for (let i = 0; i < uv.count; i++) uv.setY(i, OUTLINE[i % rows][2]);
  g.rotateX(Math.PI / 2); // the axle lies along z
  const map = skin(small), gold = new THREE.MeshPhysicalMaterial({ color: '#f1b955', metalness: 1, roughness: 0.2, bumpMap: map, bumpScale: 2.2, emissive: '#f1b955', emissiveIntensity: 0.06, envMapIntensity: 1.5 });
  map.repeat.set(2, 1); // the years go round twice, so the letters stay sharp when the lens is on them
  const band = new THREE.Mesh(g, gold), hoop = new THREE.Mesh(new THREE.TorusGeometry(RADIUS - THICK - 0.012, 0.006, 8, around), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd98a').multiplyScalar(2.4), toneMapped: false }));
  // three rivets on the side, so the eye can follow the turning from far away
  const rivets = new THREE.Group(), rivet = new THREE.SphereGeometry(0.014, 16, 12);
  for (let i = 0; i < RIVETS; i++) for (const side of [-1, 1]) { const dot = new THREE.Mesh(rivet, gold), turn = (i / RIVETS) * Math.PI * 2; dot.position.set(Math.cos(turn) * (RADIUS - THICK * 0.5), Math.sin(turn) * (RADIUS - THICK * 0.5), (side * WIDE) / 2); rivets.add(dot); }
  const ring = new THREE.Group();
  ring.add(band, hoop, rivets);
  band.castShadow = true;
  return { ring, band };
}
