// The film that runs out of the back of the lens, and the three frames that leave it and open into notes.
import * as THREE from 'three';
import { painted } from '../../../lib/painted.js';
import { roundedBox } from '../../../lib/rounded.js';
import { lerp, seg, smoother } from '../../engine/clock.js';
import { CORAL } from './lens.js';

const STEPS = 260, HALF = 0.46, FRAME = 0.62, SHOWN = 6; // how finely the ribbon is cut, half its width, how long one frame is, frames on the painted piece
const WAY = [[0, 0, -1.3], [0, 0.05, -3.0], [1.4, 0.32, -4.4], [3.8, 0.42, -4.0], [5.0, 0.26, -2.4], [4.6, 0.18, -0.7]];
const CARD = [1.5, 2.0], PAPER = '#fbf3ea', INK = '#1d1412';
// the chapters of the film the app's own advertisement shows
const CHAPTERS = [['0:00', 'How leaves catch light'], ['4:12', 'ATP and NADPH'], ['9:30', 'The Calvin cycle'], ['14:05', 'Why plants need shade']];

// A painting with the film's picture in it. The picture is unpacked just before the card asks for the painting, and closed once the card has it
function fromStill(packed, width, height, paint) {
  let still = null, onCard = false;
  const map = painted(width, height, (x, w, h) => paint(x, w, h, still)), empty = map.onUpdate;
  map.onUpdate = () => { empty(); onCard = true; still?.close(); still = null; };
  map.addEventListener('dispose', () => { onCard = false; });
  map.userData.again = async () => { if (!onCard) still ||= await createImageBitmap(packed); };
  return map;
}
const pill = (x, px, py, w, h, color) => { x.fillStyle = color; x.beginPath(); x.roundRect(px, py, w, h, h / 2); x.fill(); };
const say = (x, text, px, py, size, color, weight = 700, align = 'left') => { x.fillStyle = color; x.font = `${weight} ${size}px Archivo`; x.textAlign = align; x.textBaseline = 'middle'; x.fillText(text, px, py); };

// a piece of film: frames of the app's film between two rows of holes
const stripMap = (packed) => fromStill(packed, 2048, 512, (x, w, h, still) => {
  const one = w / SHOWN, { width, height } = still;
  x.fillStyle = '#1b0c0a';
  x.fillRect(0, 0, w, h);
  for (let i = 0; i < SHOWN; i++) {
    const cut = height * 0.1 * i; // each frame a little further down the film's picture
    x.drawImage(still, 0, Math.min(height - width * 1.28, height * 0.08 + cut), width, width * 1.28, i * one + 22, 76, one - 44, h - 152);
    x.globalCompositeOperation = 'destination-out';
    for (let k = 0; k < 4; k++) for (const y of [18, h - 58]) { x.beginPath(); x.roundRect(i * one + (k + 0.25) * (one / 4), y, one / 8, 40, 8); x.fill(); }
    x.globalCompositeOperation = 'source-over';
  }
});

const FACES = [
  ['Chapters', (x, w, h) => CHAPTERS.forEach(([time, title], i) => { const y = h * (0.3 + i * 0.165); pill(x, w * 0.08, y, w * 0.84, h * 0.125, '#f1e2d6'); pill(x, w * 0.105, y + h * 0.03, w * 0.19, h * 0.065, CORAL); say(x, time, w * 0.2, y + h * 0.064, h * 0.036, '#fff', 800, 'center'); say(x, title, w * 0.325, y + h * 0.064, h * 0.036, INK, 650); })],
  ['Flashcards', (x, w, h) => { [['#ffd5c9', 0.07], ['#ffa391', 0.035], [CORAL, 0]].forEach(([color, k]) => { x.fillStyle = color; x.beginPath(); x.roundRect(w * (0.1 + k), h * (0.36 - k), w * 0.73, h * 0.44, 44); x.fill(); }); say(x, CHAPTERS[2][1], w * 0.465, h * 0.55, h * 0.052, '#fff', 800, 'center'); say(x, 'turn it over', w * 0.465, h * 0.63, h * 0.03, '#ffe3dc', 500, 'center'); }],
  ['Quiz', (x, w, h) => CHAPTERS.forEach(([, title], i) => { const y = h * (0.3 + i * 0.165), right = i === 1; x.strokeStyle = right ? CORAL : '#d9c7ba'; x.lineWidth = 7; x.beginPath(); x.roundRect(w * 0.08, y, w * 0.84, h * 0.125, 30); x.stroke(); x.beginPath(); x.arc(w * 0.17, y + h * 0.0625, h * 0.024, 0, 7); if (right) { x.fillStyle = CORAL; x.fill(); } else x.stroke(); say(x, title, w * 0.25, y + h * 0.064, h * 0.036, INK, 600); })],
];

// fine below 1 paints the same face on fewer dots
function card([name, draw], back, fine) {
  const [wide, high] = CARD, g = new THREE.Group(), face = painted(768 * fine, 1024 * fine, (x, across, down) => { const w = 768, h = 1024; x.scale(across / w, down / h); x.fillStyle = PAPER; x.fillRect(0, 0, w, h); say(x, name, w * 0.08, h * 0.15, h * 0.09, INK, 800); pill(x, w * 0.08, h * 0.225, w * 0.16, h * 0.012, CORAL); draw(x, w, h); });
  const sheet = (map, turn) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(wide * 0.99, high * 0.99), new THREE.MeshStandardMaterial({ map, roughness: 0.6, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.62 })); m.position.z = turn ? -0.016 : 0.016; m.rotation.y = turn; return m; };
  g.add(new THREE.Mesh(roundedBox(wide, high, 0.03, 2, 0.012), new THREE.MeshStandardMaterial({ color: '#e9d9cb', roughness: 0.7 })), sheet(face, 0), sheet(back, Math.PI));
  return g;
}

// still: the film's picture, as its file. homes: where the three cards hang on a wide screen, tall: where on a tall one and how large there, face: the way they look
export function createFilm({ still, homes, tall, face, small }) {
  const way = new THREE.CatmullRomCurve3(WAY.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.5), long = way.getLength(), at = new Float32Array(STEPS * 6), uv = new Float32Array(STEPS * 4), index = [], p = new THREE.Vector3(), along = new THREE.Vector3(), across = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < STEPS; i++) {
    const k = i / (STEPS - 1);
    way.getPointAt(k, p); way.getTangentAt(k, along);
    // the ribbon stands on its edge and leans over a little as it goes, so light runs along it
    across.copy(up).applyAxisAngle(along, 0.5 * Math.sin(k * 7)).normalize();
    [1, -1].forEach((side, n) => { at.set([p.x + across.x * HALF * side, p.y + across.y * HALF * side, p.z + across.z * HALF * side], i * 6 + n * 3); uv.set([(k * long) / FRAME / SHOWN, n ? 0 : 1], i * 4 + n * 2); });
    if (i) { const a = (i - 1) * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.BufferAttribute(at, 3));
  shape.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  shape.setIndex(index);
  shape.computeVertexNormals();
  const map = stripMap(still);
  map.wrapS = THREE.RepeatWrapping;
  const ribbon = new THREE.Mesh(shape, new THREE.MeshPhysicalMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.2, clearcoat: 1, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.55 }));
  ribbon.frustumCulled = false;
  const back = fromStill(still, 384, 512, (x, w, h, picture) => { x.fillStyle = '#1b0c0a'; x.fillRect(0, 0, w, h); x.drawImage(picture, 0, picture.height * 0.1, picture.width, picture.width * 1.2, 22, 30, w - 44, h - 60); });
  // a card on a phone covers fewer dots than half its face has
  const cards = FACES.map((look) => card(look, back, small ? 0.5 : 1)), g = new THREE.Group().add(ribbon, ...cards), tip = new THREE.Vector3();
  let out = 0;
  return {
    g, cards, ribbon,
    // frames that have left the lens so far
    frames: () => Math.floor((out * long) / FRAME),
    // run: how much of the film is out, 0 to 1. open(i): how far card i is on its way, 0 to 1
    set(ctx, run, open) {
      out = run;
      const shown = Math.floor(run * (STEPS - 1));
      shape.setDrawRange(0, shown * 6);
      ribbon.visible = shown > 0;
      map.offset.x = -(run * long) / FRAME / SHOWN - ctx.t * 0.012; // the film slides out of the mount, it does not grow at its far end
      way.getPointAt(Math.min(1, Math.max(0.02, run)), tip);
      cards.forEach((one, i) => {
        const far = open(i), go = smoother(far), home = (ctx.tall ? tall.homes : homes)[i], lean = ctx.ptr.sx * 0.16 * ctx.ptr.awake;
        one.visible = far > 0.001;
        one.position.set(lerp(tip.x, home.x, go), lerp(tip.y, home.y + Math.sin(ctx.t * 0.7 + i * 1.9) * 0.06, go) + Math.sin(go * Math.PI) * 0.5, lerp(tip.z, home.z, go));
        one.rotation.set((1 - go) * 0.5 + ctx.ptr.sy * 0.08 * ctx.ptr.awake, face + Math.PI * (1 - smoother(seg(far, 0.15, 0.85))) + lean + Math.sin(ctx.t * 0.5 + i) * 0.035 * go, (1 - go) * -0.4);
        one.scale.setScalar(lerp(0.3, ctx.tall ? tall.size : 1, go));
      });
    },
  };
}
