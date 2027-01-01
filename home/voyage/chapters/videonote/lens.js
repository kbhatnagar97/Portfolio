// A camera lens in black metal: ribbed focus ring, engraved scales, a coral line, a bright mount, and a front glass you can look into.
// It is built standing on its mount and then laid down, so in here "up" is the way the lens looks.
import * as THREE from 'three';

const TAU = Math.PI * 2;
export const CORAL = '#ff6a55';
export const FOCAL = 50, WIDEST = 1.4; // what is engraved on it: 50 mm, 1:1.4
const GLASS = 1.76, GLASS_AT = 1.8, CURVE = 4.2; // the front glass: how wide, where its edge sits, how round it is
const MM = 25 / GLASS; // millimetres in one unit, for a front glass 50 mm across
const BLADES = 9, IRIS_AT = 0.85, FILM_AT = -0.5, FILM_WIDE = 1.9, TUBE = 1.66;
const WHOLE = 2.5; // how much smaller the film is drawn when all of it has to fit inside the open blades
export const INDEX = 0.36; // where round the barrel the index line is, as a share of a full turn
const NEAR = 1.2, STEP = 3; // the distance under the index with the ring at rest, and how many doublings a radian of turn is
const FEET = 3.281;

export const openingFor = (stop) => FOCAL / stop / MM / 2; // how far each blade stands from the middle
export const stopOf = (opening) => FOCAL / (opening * 2 * MM);
export const widthOf = (opening) => opening * 2 * MM;
export const distanceAt = (turn) => NEAR * 2 ** (turn * STEP);

// a shape turned on a lathe. Its outline may be given from the top or from the foot: it is read upward, so its skin faces out
const lathe = (points, material, around = 128) => new THREE.Mesh(new THREE.LatheGeometry((points[0][1] > points.at(-1)[1] ? points.toReversed() : points).map(([r, y]) => new THREE.Vector2(r, y)), around), material);

// a strip of paint that runs once round the barrel. draw(x, w, h, place) with place(share of a turn) giving pixels
function band(radius, from, to, draw) {
  const w = 4096, h = Math.max(64, Math.round((w * (to - from)) / (TAU * radius) / 4) * 4), canvas = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = canvas.getContext('2d');
  x.fillStyle = '#0c0c0e';
  x.fillRect(0, 0, w, h);
  draw(x, w, h);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, to - from, 160, 1, true), new THREE.MeshPhysicalMaterial({ map, metalness: 0.55, roughness: 0.42, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.22 }));
  mesh.position.y = (from + to) / 2;
  return mesh;
}
// words on a band stand with their feet toward the mount, as on a real lens
const engrave = (x, text, u, v, size, color, w, h, weight = 600) => { x.save(); x.translate(u * w, v * h); x.fillStyle = color; x.font = `${weight} ${size * h}px "JetBrains Mono"`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 0, 0); x.restore(); };
const line = (x, u, from, to, wide, color, w, h) => { x.fillStyle = color; x.fillRect(u * w - wide / 2, from * h, wide, (to - from) * h); };

// a ring with ribs along it, for fingers
function ribbed(radius, deep, from, to, ribs, material) {
  const per = 6, around = ribs * per, rows = [[radius - deep * 2.2, from], [radius, from + 0.035], [radius, to - 0.035], [radius - deep * 2.2, to]], at = [], index = [];
  for (const [r, y] of rows) for (let i = 0; i < around; i++) { const a = (i / around) * TAU, rib = Math.max(0, Math.sin((i / per) * TAU)) ** 0.6, out = r - deep * (1 - rib) * (r === radius ? 1 : 0); at.push(Math.sin(a) * out, y, Math.cos(a) * out); }
  for (let k = 0; k < rows.length - 1; k++) for (let i = 0; i < around; i++) { const a = k * around + i, b = k * around + ((i + 1) % around); index.push(a, b, a + around, b, b + around, a + around); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return new THREE.Mesh(g, material);
}

// the name, cut into the flat ring round the glass
function nameRing(inner, outer) {
  const size = 2048, canvas = Object.assign(document.createElement('canvas'), { width: size, height: size }), x = canvas.getContext('2d'), text = `VIDEONOTE   ${FOCAL}mm   1:${WIDEST}   \u00d8 58        `.repeat(2), r = ((inner + outer) / 2 / outer) * (size / 2);
  x.fillStyle = '#0c0c0e';
  x.fillRect(0, 0, size, size);
  x.font = `600 ${Math.round(((outer - inner) / outer) * size * 0.25)}px "JetBrains Mono"`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  [...text].forEach((letter, i) => { x.save(); x.translate(size / 2, size / 2); x.rotate((i / text.length) * TAU); x.fillStyle = letter === ':' || /\d/.test(letter) ? '#ffd9cf' : '#f3ece8'; x.fillText(letter, 0, -r); x.restore(); });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 128), new THREE.MeshPhysicalMaterial({ map, metalness: 0.5, roughness: 0.45, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.25 }));
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

// The front glass. Nothing is behind it: what you see inside is worked out for every point, as a ray bent by the glass,
// going down the tube to the blades and through them to the film.
const GLASS_LOOK = `
  varying vec3 vP; uniform vec3 eye, coral, roomTop, roomLow; uniform sampler2D film; uniform float opening, soft, time, lit, turn, whole;
  float lamp(vec3 r, vec3 at, vec2 size, vec3 up) { vec3 x = normalize(cross(up, at)), y = cross(at, x); float f = dot(r, at); if (f <= 0.0) return 0.0; vec2 p = abs(vec2(dot(r, x), dot(r, y)) / f) / size; return (1.0 - smoothstep(0.8, 1.0, p.x)) * (1.0 - smoothstep(0.8, 1.0, p.y)); }
  // the studio as the glass mirrors it. In here the lens looks along y, and the room's ceiling is toward -z
  vec3 studio(vec3 r) { vec3 up = vec3(0.0, 0.0, -1.0); float high = dot(r, up);
    return mix(roomLow, roomTop, smoothstep(-0.6, 0.7, high)) * 1.6 + vec3(1.0, 0.96, 0.92) * (lamp(r, normalize(vec3(-0.5, 0.62, -0.6)), vec2(0.5, 0.22), up) * 2.4 + lamp(r, normalize(vec3(0.72, 0.6, 0.18)), vec2(0.09, 0.5), up) * 1.3) + coral * lamp(r, normalize(vec3(0.1, 0.5, 0.86)), vec2(0.7, 0.07), up) * 0.9; }
  // the film is one clean screen with soft corners. Past its edge there is only the dark of the tube
  vec3 picture(vec2 uv) { vec2 d = (abs(uv - 0.5) - 0.5) * vec2(${(9 / 16).toFixed(4)}, 1.0) + 0.03; float past = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - 0.03; return texture2D(film, clamp(uv, 0.0, 1.0)).rgb * (1.0 - smoothstep(-0.003, 0.003, past)); }
  void main() {
    vec3 n = normalize(vP - vec3(0.0, ${(GLASS_AT + CURVE - Math.sqrt(CURVE * CURVE - GLASS * GLASS) - CURVE).toFixed(4)}, 0.0)), v = normalize(vP - eye);
    float facing = max(0.0, dot(-v, n)), mirror = 0.035 + 0.965 * pow(1.0 - facing, 5.0);
    vec3 t = refract(v, n, 1.0 / 1.5); t.y = min(t.y, -0.05);
    vec2 q = vP.xz + t.xz * (${IRIS_AT.toFixed(2)} - vP.y) / t.y; float far = length(q);
    vec3 c;
    if (far > ${TUBE.toFixed(2)}) { // the ray meets the wall of the tube first: black rings that swallow light
      float a = dot(t.xz, t.xz), b = dot(vP.xz, t.xz), s = (-b + sqrt(max(0.0, b * b - a * (dot(vP.xz, vP.xz) - ${(TUBE * TUBE).toFixed(3)})))) / a, deep = vP.y + t.y * s;
      c = vec3(0.012) + vec3(0.05, 0.045, 0.045) * smoothstep(0.35, 0.5, abs(fract(deep * 8.0) - 0.5)) * smoothstep(${IRIS_AT.toFixed(2)}, ${GLASS_AT.toFixed(2)}, deep);
    } else {
      float around = atan(q.y, q.x) + turn, part = ${(TAU / BLADES).toFixed(5)}, within = mod(around, part) - part * 0.5, edge = far * cos(within), blade = floor(around / part);
      float through = 1.0 - smoothstep(opening - 0.012, opening + 0.004, edge);
      // the blades: dull steel, each a little different, with a bright line where one lies on the next
      vec3 steel = vec3(0.012 + 0.012 * fract(sin(blade * 12.9898) * 43758.5)) * (0.6 + 0.8 * smoothstep(-0.3, 0.35, within)) * (0.7 + 0.5 * far) + vec3(0.07, 0.06, 0.06) * (1.0 - smoothstep(0.0, 0.016, abs(within + part * 0.5 - 0.012))) + vec3(0.2, 0.07, 0.05) * (1.0 - smoothstep(0.0, 0.03, edge - opening));
      vec2 f = (vP.xz + t.xz * (${FILM_AT.toFixed(2)} - vP.y) / t.y) / ${FILM_WIDE.toFixed(2)}; f *= 1.0 + 0.1 * dot(f, f);
      float zoom = mix(1.0, ${WHOLE.toFixed(2)}, whole);
      vec2 uv = vec2(0.5 + f.x * 0.5 * zoom, mix(0.6, 0.5, whole) - f.y * 0.5 * ${(9 / 16).toFixed(4)} * zoom), blur = vec2(1.0, ${(9 / 16).toFixed(4)}) * soft * 0.03;
      vec3 seen = picture(uv) * 0.4;
      for (int i = 0; i < 6; i++) { float a = float(i) * 1.0472 + 0.5; seen += picture(uv + vec2(cos(a), sin(a)) * blur) * 0.1; }
      seen.r = mix(seen.r, picture(uv + f * 0.006).r, 0.6); seen.b = mix(seen.b, picture(uv - f * 0.006).b, 0.6);
      seen *= (1.0 - 0.45 * dot(f, f)) * lit;
      c = mix(steel, seen, through);
    }
    // what the glass itself gives back: the lamps, the room, and the coat on it that turns them coral and violet
    vec3 r = reflect(v, n), coat = mix(coral, 0.5 + 0.5 * cos(6.28318 * (vec3(0.02, 0.36, 0.62) + facing * 0.85 + 0.08 * sin(time * 0.2))), 0.45);
    c = c * (1.0 - mirror) + studio(r) * coat * (0.1 + mirror * 1.6);
    // the glasses further in each mirror the lamps again, smaller and in another color
    vec3 flat0 = vec3(0.0, 1.0, 0.0);
    c += vec3(0.5, 0.25, 1.0) * studio(reflect(v, normalize(mix(flat0, n, -1.1)))) * 0.022 + vec3(0.2, 1.0, 0.6) * studio(reflect(v, normalize(mix(flat0, n, 2.4)))) * 0.014 + vec3(1.0, 0.6, 0.2) * studio(reflect(v, normalize(mix(flat0, n, 0.35)))) * 0.016;
    c += coral * pow(1.0 - facing, 3.0) * 0.35;
    gl_FragColor = vec4(c, 1.0);
  }`;

export function createLens({ film, small }) {
  const lens = new THREE.Group(), body = new THREE.Group(), value = (v) => ({ value: v });
  const black = new THREE.MeshPhysicalMaterial({ color: '#0b0b0d', metalness: 0.9, roughness: 0.36 }), rubber = new THREE.MeshPhysicalMaterial({ color: '#09090a', metalness: 0, roughness: 0.78, sheen: 0.4, sheenRoughness: 0.6, sheenColor: '#3a2a28' });
  const chrome = new THREE.MeshPhysicalMaterial({ color: '#cfd2d6', metalness: 1, roughness: 0.16 }), paint = new THREE.MeshPhysicalMaterial({ color: CORAL, roughness: 0.3, clearcoat: 1, emissive: CORAL, emissiveIntensity: 0.45 });
  const threads = Array.from({ length: 5 }, (_, i) => [[1.775 + i * 0.014, 1.82 + i * 0.045], [1.80 + i * 0.014, 1.845 + i * 0.045]]).flat();
  // the barrel from the glass outward and down to the mount
  body.add(lathe([[GLASS, GLASS_AT], ...threads, [1.86, 2.06], [1.865, 2.2], [2.1, 2.2], [2.14, 2.165], [2.14, 1.7], [2.12, 1.68], [2.12, 1.52], [2.21, 1.5], [2.21, 1.46], [2.1, 1.44], [2.1, 0.06], [2.24, 0.02], [2.24, -0.52], [2.2, -0.55], [2.2, -0.88], [2.12, -0.9], [2.12, -1.42], [2.0, -1.46], [1.98, -1.5]], black));
  body.add(lathe([[1.98, -1.48], [2.03, -1.5], [2.03, -1.62], [1.72, -1.64], [1.72, -1.9], [1.58, -1.92], [1.58, -2.0], [1.2, -2.0], [1.16, -1.9], [0.0, -1.86]], chrome));
  const stripe = new THREE.Mesh(new THREE.TorusGeometry(2.125, 0.034, 12, 160), paint);
  stripe.rotation.x = Math.PI / 2;
  stripe.position.y = 1.6;
  const name = nameRing(1.865, 2.1);
  name.position.y = 2.2005;
  // the depth scale stays where it is, with the index line the other scales are read against
  const stops = [16, 8, 4], depth = band(2.204, -0.86, -0.56, (x, w, h) => {
    line(x, INDEX, 0, 1, 7, CORAL, w, h);
    stops.forEach((stop, i) => [-1, 1].forEach((side) => { const u = INDEX + side * (0.014 + i * 0.012); line(x, u, 0.5, 1, 3, '#f3ece8', w, h); engrave(x, String(stop), u, 0.26, 0.3, '#f3ece8', w, h); }));
  });
  body.add(stripe, name, depth);

  // the focus ring, with metres in white and feet in coral. It turns
  const focus = new THREE.Group(), marks = [0.45, 0.6, 0.8, 1, 1.2, 1.5, 2, 3, 5, 10];
  focus.add(ribbed(2.33, 0.045, 0.08, 1.44, small ? 70 : 120, rubber), band(2.245, -0.5, 0.0, (x, w, h) => {
    const at = (metres) => INDEX - Math.log2(metres / NEAR) / STEP / TAU;
    for (const metres of marks) { engrave(x, String(metres), at(metres), 0.3, 0.3, '#f3ece8', w, h); engrave(x, String(Math.round(metres * FEET * 10) / 10), at(metres), 0.72, 0.24, CORAL, w, h); }
    engrave(x, '\u221e', at(22), 0.3, 0.42, '#f3ece8', w, h);
    engrave(x, 'm', at(0.36), 0.3, 0.26, '#f3ece8', w, h); engrave(x, 'ft', at(0.36), 0.72, 0.22, CORAL, w, h);
  }));
  // the ring that sets the blades, with the stops on it
  const iris = new THREE.Group(), every = [1.4, 2, 2.8, 4, 5.6, 8, 11, 16], click = 0.09;
  iris.add(band(2.125, -1.14, -0.92, (x, w, h) => every.forEach((stop, i) => engrave(x, String(stop), INDEX + i * click / TAU, 0.5, 0.56, i ? '#f3ece8' : CORAL, w, h))), ribbed(2.2, 0.06, -1.42, -1.16, 36, black));
  lens.add(body, focus, iris);

  const u = { eye: value(new THREE.Vector3()), coral: value(new THREE.Color(CORAL)), roomTop: value(new THREE.Color('#3a0f12')), roomLow: value(new THREE.Color('#170506')), film: value(film), opening: value(openingFor(2)), soft: value(0), time: value(0), lit: value(1), turn: value(0), whole: value(0) };
  const cap = [], sag = (r) => GLASS_AT + Math.sqrt(CURVE * CURVE - r * r) - Math.sqrt(CURVE * CURVE - GLASS * GLASS);
  for (let i = 0; i <= 20; i++) { const r = (i / 20) * GLASS; cap.push([Math.max(r, 1e-4), sag(r)]); }
  const glass = lathe(cap, new THREE.ShaderMaterial({ uniforms: u, toneMapped: false, vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: GLASS_LOOK }), 96);
  lens.add(glass);
  lens.rotation.x = Math.PI / 2;

  const inside = new THREE.Matrix4();
  return {
    lens, body, focus, glass, u, front: sag(0), click,
    // turn: how far the focus ring is turned, in radians. opening: how far the blades stand from the middle. whole: 0 the film fills the tube, 1 all of it shows
    set(ctx, { turn, opening, soft, whole }) {
      focus.rotation.y = turn;
      iris.rotation.y = -Math.log2(stopOf(opening) / WIDEST) * 2 * click;
      u.opening.value = opening;
      u.soft.value = soft;
      u.whole.value = whole;
      u.time.value = ctx.t;
      u.turn.value = opening * 0.5;
      u.eye.value.copy(ctx.camera.position).applyMatrix4(inside.copy(glass.matrixWorld).invert());
    },
  };
}
