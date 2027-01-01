// The glass globe in the middle: about a hundred of the brightest stars where they really stand, joined into a few figures by fine gold wire,
// with the lines of the sky etched into the glass. Its pole is its own z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const RAD = Math.PI / 180, TILT = 23.44 * RAD;

// name: [hours round the sky, degrees up from its equator, brightness as astronomers count it: smaller is brighter]
const STARS = {
  betelgeuse: [5.919, 7.41, 0.5], rigel: [5.242, -8.2, 0.13], bellatrix: [5.419, 6.35, 1.64], mintaka: [5.533, -0.3, 2.23], alnilam: [5.604, -1.2, 1.69], alnitak: [5.679, -1.94, 1.77], saiph: [5.796, -9.67, 2.06],
  sirius: [6.752, -16.72, -1.46], mirzam: [6.378, -17.96, 1.98], adhara: [6.977, -28.97, 1.5], wezen: [7.14, -26.39, 1.84], aludra: [7.401, -29.3, 2.45], canopus: [6.399, -52.7, -0.74], procyon: [7.655, 5.22, 0.34],
  castor: [7.577, 31.89, 1.58], pollux: [7.755, 28.03, 1.14], alhena: [6.629, 16.4, 1.93], aldebaran: [4.599, 16.51, 0.85], elnath: [5.438, 28.61, 1.65], alcyone: [3.791, 24.11, 2.87],
  capella: [5.278, 46.0, 0.08], menkalinan: [5.992, 44.95, 1.9], mirfak: [3.405, 49.86, 1.79], algol: [3.136, 40.96, 2.1],
  caph: [0.153, 59.15, 2.27], schedar: [0.675, 56.54, 2.23], navi: [0.945, 60.72, 2.47], ruchbah: [1.43, 60.24, 2.68], segin: [1.907, 63.67, 3.37],
  alpheratz: [0.14, 29.09, 2.06], mirach: [1.162, 35.62, 2.05], almach: [2.065, 42.33, 2.17], markab: [23.079, 15.21, 2.49], scheat: [23.063, 28.08, 2.42], algenib: [0.221, 15.18, 2.83], enif: [21.736, 9.88, 2.39],
  hamal: [2.12, 23.46, 2.0], sheratan: [1.911, 20.81, 2.64],
  dubhe: [11.062, 61.75, 1.79], merak: [11.031, 56.38, 2.37], phecda: [11.897, 53.69, 2.44], megrez: [12.257, 57.03, 3.31], alioth: [12.9, 55.96, 1.77], mizar: [13.399, 54.93, 2.27], alkaid: [13.792, 49.31, 1.86],
  polaris: [2.53, 89.26, 1.98], kochab: [14.845, 74.16, 2.08],
  regulus: [10.14, 11.97, 1.35], algieba: [10.333, 19.84, 2.08], zosma: [11.235, 20.52, 2.56], denebola: [11.818, 14.57, 2.14], chertan: [11.237, 15.43, 3.34],
  spica: [13.42, -11.16, 0.97], porrima: [12.694, -1.45, 2.74], vindemiatrix: [13.036, 10.96, 2.83], arcturus: [14.261, 19.18, -0.05], izar: [14.75, 27.07, 2.37], alphecca: [15.578, 26.71, 2.23],
  zubenelgenubi: [14.848, -16.04, 2.75], zubeneschamali: [15.283, -9.38, 2.61],
  antares: [16.49, -26.43, 0.96], graffias: [16.091, -19.81, 2.62], dschubba: [16.006, -22.62, 2.32], larawag: [16.836, -34.29, 2.29], sargas: [17.622, -43.0, 1.87], shaula: [17.56, -37.1, 1.63],
  kausAustralis: [18.403, -34.38, 1.85], nunki: [18.921, -26.3, 2.02], kausMedia: [18.35, -29.83, 2.7], ascella: [19.043, -29.88, 2.6],
  vega: [18.616, 38.78, 0.03], altair: [19.846, 8.87, 0.77], tarazed: [19.771, 10.61, 2.72],
  deneb: [20.69, 45.28, 1.25], sadr: [20.37, 40.26, 2.2], albireo: [19.512, 27.96, 3.08], aljanah: [20.77, 33.97, 2.46], fawaris: [19.75, 45.13, 2.87],
  rasalhague: [17.582, 12.56, 2.07], eltanin: [17.943, 51.49, 2.23], denebAlgedi: [21.784, -16.13, 2.87], sadalsuud: [21.526, -5.57, 2.91], sadalmelik: [22.096, -0.32, 2.96],
  fomalhaut: [22.961, -29.62, 1.16], alnair: [22.137, -46.96, 1.74], peacock: [20.427, -56.74, 1.94], diphda: [0.727, -17.99, 2.02], menkar: [3.038, 4.09, 2.53], ankaa: [0.438, -42.31, 2.38], achernar: [1.629, -57.24, 0.46],
  acrux: [12.443, -63.1, 0.76], mimosa: [12.795, -59.69, 1.25], gacrux: [12.519, -57.11, 1.63], imai: [12.252, -58.75, 2.8], rigilKent: [14.66, -60.83, -0.27], hadar: [14.064, -60.37, 0.61], menkent: [14.111, -36.37, 2.06],
  miaplacidus: [9.22, -69.72, 1.68], avior: [8.375, -59.51, 1.86], aspidiske: [9.285, -59.28, 2.25], naos: [8.06, -40.0, 2.25], regor: [8.158, -47.34, 1.78], suhail: [9.133, -43.43, 2.21],
  alphard: [9.46, -8.66, 1.98], atria: [16.811, -69.03, 1.92], kakkab: [14.699, -47.39, 2.3],
};
// which stars a wire joins
const FIGURES = [
  ['betelgeuse', 'bellatrix', 'mintaka', 'alnilam', 'alnitak', 'saiph', 'rigel', 'mintaka'], ['betelgeuse', 'alnitak'],
  ['dubhe', 'merak', 'phecda', 'megrez', 'dubhe'], ['megrez', 'alioth', 'mizar', 'alkaid'],
  ['caph', 'schedar', 'navi', 'ruchbah', 'segin'], ['acrux', 'gacrux'], ['mimosa', 'imai'],
  ['deneb', 'sadr', 'albireo'], ['aljanah', 'sadr', 'fawaris'],
  ['regulus', 'algieba', 'zosma', 'denebola', 'chertan', 'regulus'],
  ['graffias', 'dschubba', 'antares', 'larawag', 'sargas', 'shaula'],
  ['castor', 'pollux', 'alhena'], ['markab', 'scheat', 'alpheratz', 'algenib', 'markab'], ['alpheratz', 'mirach', 'almach'],
  ['sirius', 'mirzam'], ['sirius', 'adhara', 'wezen', 'aludra'], ['kausAustralis', 'kausMedia', 'nunki', 'ascella', 'kausAustralis'],
  ['aldebaran', 'elnath'], ['hamal', 'sheratan'], ['spica', 'porrima', 'vindemiatrix'], ['altair', 'tarazed'],
];
export const STAR_COUNT = Object.keys(STARS).length;

const onSphere = ([hours, dec], r, out = new THREE.Vector3()) => out.set(Math.cos(dec * RAD) * Math.cos(hours * 15 * RAD), Math.cos(dec * RAD) * Math.sin(hours * 15 * RAD), Math.sin(dec * RAD)).multiplyScalar(r);
const shine = (magnitude) => Math.min(1, Math.max(0.1, (3.6 - magnitude) / 4.4));

const PASS = 'varying vec3 vN, vV, vAt; void main() { vec4 v = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = -v.xyz; vAt = normalize(position); gl_Position = projectionMatrix * v; }';
// the far wall of the glass: a little darker and bluer than the room, so the globe has an inside
const BACK = 'varying vec3 vN, vV; uniform vec3 tint; void main() { float face = abs(dot(normalize(vN), normalize(vV))), rim = pow(1.0 - face, 2.0); float a = 0.3 + rim * 0.45; gl_FragColor = vec4(tint * (0.03 + rim * 0.5) * a, a); }';
// the near wall: lamps of the room, a bright rim, and the etched lines of the sky
const FRONT = `varying vec3 vN, vV, vAt; uniform vec3 tint, lamp;
  float window(vec3 r, vec3 at, vec2 size) { vec3 x = normalize(cross(vec3(0.0, 1.0, 0.0), at)), y = cross(at, x); float f = dot(r, at); if (f <= 0.0) return 0.0; vec2 p = abs(vec2(dot(r, x), dot(r, y)) / f) / size; return (1.0 - smoothstep(0.8, 1.0, p.x)) * (1.0 - smoothstep(0.8, 1.0, p.y)); }
  float etched(float x, float every) { float d = abs(fract(x / every + 0.5) - 0.5) * every; return 1.0 - smoothstep(0.0, fwidth(x) * 1.3 + 0.0025, d); }
  void main() {
    vec3 n = normalize(vN), v = normalize(vV), r = reflect(-v, n); float face = max(0.0, dot(n, v)), rim = pow(1.0 - face, 3.2);
    float lit = window(r, normalize(vec3(-0.5, 0.75, 0.45)), vec2(0.4, 0.24)) * 1.3 + window(r, normalize(vec3(0.82, 0.1, 0.4)), vec2(0.09, 0.55)) * 0.6;
    float lat = asin(clamp(vAt.z, -1.0, 1.0)), lon = atan(vAt.y, vAt.x), lines = max(etched(lat, 0.5236), etched(lon, 0.5236) * smoothstep(1.45, 1.2, abs(lat)));
    vec3 c = tint * rim * 0.9 + lamp * lit * (0.25 + 0.75 * rim) + lamp * rim * rim * 0.5 + tint * lines * 0.3 * (0.4 + face);
    float a = clamp(rim * 0.5 + lit * 0.3 + lines * 0.1, 0.0, 0.92);
    gl_FragColor = vec4(c, a);
  }`;

export function createGlobe({ radius = 1, small = false }) {
  const g = new THREE.Group(), value = (v) => ({ value: v }), u = { tint: value(new THREE.Color('#8fa2ff')), lamp: value(new THREE.Color('#fff3dc')) };
  const ball = new THREE.SphereGeometry(radius, small ? 48 : 72, small ? 32 : 48).rotateX(Math.PI / 2); // the sphere's seam runs to the globe's own poles
  const glass = (fragmentShader, more) => new THREE.ShaderMaterial({ vertexShader: PASS, fragmentShader, uniforms: u, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, ...more });
  const back = new THREE.Mesh(ball, glass(BACK, { side: THREE.BackSide })), front = new THREE.Mesh(ball, glass(FRONT, { side: THREE.FrontSide }));
  back.renderOrder = 2;
  front.renderOrder = 6;

  // the stars: beads of light set just under the glass
  const names = Object.keys(STARS), inside = radius * 0.975, bead = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ toneMapped: false }), names.length), m = new THREE.Matrix4(), at = new THREE.Vector3(), tone = new THREE.Color();
  names.forEach((name, i) => {
    const [, , magnitude] = STARS[name], bright = shine(magnitude);
    onSphere(STARS[name], inside, at);
    const size = radius * (0.006 + 0.013 * bright);
    bead.setMatrixAt(i, m.makeScale(size, size, size).setPosition(at));
    bead.setColorAt(i, tone.set(i % 5 === 0 ? '#ffd9a8' : i % 7 === 0 ? '#cfe0ff' : '#fff6e6').multiplyScalar(1.2 + 2.2 * bright));
  });
  bead.renderOrder = 3;

  // the wires: short straight pieces that follow the curve of the glass
  const wire = radius * 0.0038, pieces = [], a = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
  const span = (from, to) => {
    const angle = from.angleTo(to), steps = Math.max(1, Math.ceil(angle / (5 * RAD)));
    for (let k = 0; k < steps; k++) {
      a.copy(from).lerp(to, k / steps).setLength(inside);
      b.copy(from).lerp(to, (k + 1) / steps).setLength(inside);
      const way = b.clone().sub(a), piece = new THREE.CylinderGeometry(wire, wire, way.length(), 5, 1, true);
      piece.applyQuaternion(q.setFromUnitVectors(up, way.normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
      pieces.push(piece);
    }
  };
  for (const figure of FIGURES) for (let i = 1; i < figure.length; i++) span(onSphere(STARS[figure[i - 1]], 1), onSphere(STARS[figure[i]], 1));
  // and the Sun's path, a full circle leaning against the equator
  const path = new THREE.TorusGeometry(inside, wire * 1.3, 5, 144).rotateX(TILT);
  const gold = new THREE.MeshPhysicalMaterial({ color: '#f0c260', metalness: 1, roughness: 0.22, emissive: '#6a4a10', emissiveIntensity: 0.5 });
  const wires = new THREE.Mesh(mergeGeometries([...pieces, path]), gold);
  wires.renderOrder = 3;
  g.add(back, wires, bead, front);
  return { g, glass: front, radius };
}
