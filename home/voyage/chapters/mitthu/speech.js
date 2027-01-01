// What Mitthu says. Rings of sound push out of his beak, each carries one piece of a Hindi word, and the pieces settle into the word beside him.
// A word is drawn whole, once, so its joined letters stay joined. The pieces are windows onto that one drawing.
import * as THREE from 'three';
import { painted } from '../../../lib/painted.js';
import { clamp, lerp, seg, smooth, swing } from '../../engine/clock.js';

export const HINDI = '"Kohinoor Devanagari", "Noto Sans Devanagari", "Nirmala UI", "Devanagari Sangam MN", "Mangal", sans-serif';
// true pairs from the app's own lessons (content/grammar/cards.yaml). Each word is cut where one written syllable ends
export const SAYINGS = {
  hello: { pieces: ['न', 'म', 'स्ते'], roman: 'namaste', english: 'hello' },
  how: { pieces: ['आ', 'प ', 'कै', 'से ', 'हैं?'], roman: 'aap kaise hain?', english: 'How are you?' },
  again: { pieces: ['फि', 'र ', 'मि', 'लें', 'गे!'], roman: 'phir milenge!', english: 'See you again!' },
};
const SHARPEST = 440, WIDEST = 2048; // the drawing: the most pixels a letter and a whole word may take
const PAD = 0.3, LINE = 1.5, BASE = 1.02, CAP = 0.66; // in letter sizes: the room around the word, the height of the drawing, where the letters stand and how tall they are
const RINGS = 5, POP = 2.2; // a greeting he says when pressed lasts this many seconds
const DIP = 0.8, SPECK = 0.16, CLEAR = 0.45; // a piece on its way: how far it drops below his beak, how small it starts, and how much of the way it stays that small

const value = (v) => ({ value: v });
const VERTEX = 'varying vec2 at; uniform vec4 window; void main() { at = window.xy + uv * window.zw; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
// a few looks behind the letter, down and to the right, make it a block with a side
const FRAGMENT = `varying vec2 at; uniform sampler2D map; uniform vec3 face, side; uniform vec2 deep; uniform float amount;
  void main() {
    float front = texture2D(map, at).r, back = 0.0;
    for (int i = 1; i <= 7; i++) back = max(back, texture2D(map, at - deep * float(i) / 7.0).r);
    float a = max(front, back) * amount;
    if (a < 0.02) discard;
    gl_FragColor = vec4(mix(side, face, front), a);
  }`;

const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d'); // only for measuring

function draw({ pieces }) {
  const text = pieces.join(''), font = (px) => `700 ${px}px ${HINDI}`;
  pen.font = font(100);
  const px = Math.min(SHARPEST, Math.floor((WIDEST - 8) / (pen.measureText(text).width / 100 + PAD * 2)));
  pen.font = font(px);
  const edges = pieces.map((_, i) => pen.measureText(pieces.slice(0, i).join('')).width), wide = pen.measureText(text).width, w = Math.ceil(wide + PAD * 2 * px), h = Math.ceil(px * LINE);
  // white on black: how much of a dot is inked is then one number, and the picture takes a quarter of the memory of one with four numbers a dot
  const map = painted(w, h, (x) => {
    x.fillStyle = '#000';
    x.fillRect(0, 0, w, h);
    x.font = font(px);
    x.fillStyle = '#fff';
    x.textBaseline = 'alphabetic';
    x.fillText(text, PAD * px, px * BASE);
  }, { color: false });
  map.format = THREE.RedFormat;
  return { map, edges: [...edges, wide], w, h, px };
}

// One word. high: how tall a letter stands in the scene. Its pieces lie along x, around the middle of the word
function createWord(saying, { high, face, side }) {
  const { map, edges, w, h, px } = draw(saying), per = high / (CAP * px), g = new THREE.Group(), plane = new THREE.PlaneGeometry(1, 1), wide = edges.at(-1) * per, room = PAD * px, last = saying.pieces.length - 1;
  const pieces = saying.pieces.map((_, i) => {
    // the first and the last window take the room around the word with them
    const from = room + edges[i] - (i ? 0 : room), to = room + edges[i + 1] + (i === last ? room : 0);
    const u = { map: value(map), window: value(new THREE.Vector4(from / w, 0, (to - from) / w, 1)), face: value(new THREE.Color(face)), side: value(new THREE.Color(side)), deep: value(new THREE.Vector2((0.05 * px) / w, (-0.06 * px) / h)), amount: value(1) };
    const mesh = new THREE.Mesh(plane, new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: true, toneMapped: false, side: THREE.DoubleSide }));
    mesh.renderOrder = 4;
    g.add(mesh);
    return { mesh, u, size: new THREE.Vector3((to - from) * per, h * per, 1), home: new THREE.Vector3(((from + to) / 2 - room) * per - wide / 2, (BASE - CAP / 2 - LINE / 2) * px * per, 0) };
  });
  g.visible = false;
  return { g, pieces, wide, high };
}

export function createSpeech({ small }) {
  const g = new THREE.Group(), cream = '#fff3e0', teal = '#0b7f74';
  const words = { hello: createWord(SAYINGS.hello, { high: small ? 0.62 : 0.76, face: cream, side: teal }), again: createWord(SAYINGS.again, { high: 0.5, face: cream, side: teal }), how: createWord(SAYINGS.how, { high: 0.5, face: '#ffe27a', side: '#a8560a' }) };
  g.add(words.hello.g, words.again.g, words.how.g);
  const hoop = new THREE.TorusGeometry(1, 0.011, 8, 96), rings = Array.from({ length: RINGS }, (_, i) => {
    const ring = new THREE.Mesh(hoop, new THREE.MeshBasicMaterial({ color: ['#fff3e0', '#12e0b0', '#ffe27a'][i % 3], transparent: true, depthWrite: false, toneMapped: false }));
    ring.renderOrder = 3;
    g.add(ring);
    return ring;
  });
  const from = new THREE.Vector3(), way = new THREE.Vector3(), bend = new THREE.Vector3(), flat = new THREE.Quaternion(), forward = new THREE.Vector3(0, 0, 1), above = new THREE.Vector3();
  let poppedAt = -9;

  // out: 0 every piece still in his beak, 1 the word stands whole. home: where its middle stands, turn: how far it is turned to the side
  const settle = (word, out, mouth, toward, home, turn, t, shown = 1) => {
    word.g.visible = out > 0.001 && shown > 0.001;
    if (!word.g.visible) return;
    word.g.position.copy(home);
    word.g.rotation.set(0, turn, 0);
    word.g.updateMatrix();
    from.copy(mouth).sub(home).applyAxisAngle(THREE.Object3D.DEFAULT_UP, -turn);
    way.copy(toward).sub(mouth).normalize().applyAxisAngle(THREE.Object3D.DEFAULT_UP, -turn);
    const n = word.pieces.length;
    word.pieces.forEach(({ mesh, u, size, home: own }, i) => {
      const k = seg(out, (i / n) * 0.62, (i / n) * 0.62 + 0.38), go = smooth(k), arc = Math.sin(k * Math.PI);
      // out toward the lens and down under his chin first, so no letter crosses his eyes
      bend.copy(from).addScaledVector(way, 0.9 * arc);
      bend.y -= DIP * arc;
      mesh.visible = k > 0.001;
      mesh.position.lerpVectors(bend, own, go);
      mesh.position.y += 0.02 * Math.sin(t * 1.3 + i * 1.7) * go;
      mesh.rotation.set(0, (1 - go) * -1.1, (1 - go) * (i % 2 ? 0.5 : -0.5) + 0.012 * Math.sin(t * 0.9 + i) * go);
      // it stays a speck until it is clear of his face, then opens
      mesh.scale.copy(size).multiplyScalar(lerp(SPECK, 1, swing(clamp(seg(k, CLEAR, 1) * 1.15))));
      u.amount.value = seg(k, 0, 0.12) * shown;
    });
  };

  return {
    g, words,
    // he says a greeting out loud: the word flies out of him and is gone
    pop(t) { poppedAt = t; },
    // talk: 0 to 1, how much sound comes out of him. mouth: his beak, toward: where the sound goes. hello, again: { out, home, turn, shown }
    set({ t, talk, mouth, toward, hello, again }) {
      const since = (t - poppedAt) / POP, loud = Math.max(talk, since < 1 ? 1 - seg(since, 0.6, 1) : 0);
      flat.setFromUnitVectors(forward, way.copy(toward).sub(mouth).normalize());
      rings.forEach((ring, i) => {
        const u = (t * 0.55 + i / RINGS) % 1;
        ring.visible = loud > 0.01;
        ring.position.copy(mouth).addScaledVector(way, 0.25 + u * 2.6);
        ring.quaternion.copy(flat);
        ring.scale.setScalar(lerp(0.16, 1.25, u));
        ring.material.opacity = (1 - u) * seg(u, 0, 0.12) * 0.9 * loud;
      });
      settle(words.hello, hello.out, mouth, toward, hello.home, hello.turn, t, hello.shown);
      settle(words.again, again.out, mouth, toward, again.home, again.turn, t, again.shown);
      above.copy(mouth).addScaledVector(way, 1.3 + since * 0.9);
      above.y += 0.9 + since * 0.7;
      settle(words.how, since < 1 && since >= 0 ? seg(since, 0, 0.42) : 0, mouth, toward, above, 0, t, 1 - seg(since, 0.72, 1));
    },
  };
}
