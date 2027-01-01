// His picture as a print behind glass, and beside it the words that say how to reach him. Both keep their place on the screen:
// first large at the left with the hole beside them, at the very end the print over the words in the middle of its shadow.
import * as THREE from 'three';
import { roundedBox } from '../../../lib/rounded.js';
import { PROFILE } from '../../../content.js';
import { clamp, damp, drift, during, lerp, seg, smooth } from '../../engine/clock.js';
import { RACE } from '../../pages/html.js';

const PHOTO = new URL('./me.webp', import.meta.url).href; // the same photo as on the page about him, large enough to stay sharp at this size
const COMES = [1.3, 1.75]; // when the print glides in beside the hole
const HOME = [2.75, 3.16]; // when it all moves into the hole's shadow
const CROSS = [2.76, 2.9, 3.24, 3.4]; // the words would cross the bright disc on that way, so they go out and come back
const MOST = 640; // on a phone the print is never shown on more dots than this across
const DEPTH = 3.4; // how far in front of the lens the print hangs
const SHAPE = 0.8, EDGE = 0.014, THICK = 0.035; // the photo is 4 wide and 5 high. The frame, measured in heights of the photo
const TOP = 104, BIG = 0.6, WORDS = 330, GAP = 44, LINES = 270; // beside the hole: where the print begins under the bar, its height in parts of the screen, how wide the words are, the space between, and how high the words stand
const INSIDE = { high: 0.36, wide: 360, words: 290, gap: 20 }; // in the shadow: the print over the words, and how high the words are taken to be
const link = (label) => PROFILE.links.find((l) => l.label === label).href;

// where things are on the screen right now, in pixels. The words read it
const spot = { x: 0, y: 0, wide: 360, home: false, clear: 0 };
const ROOM = 30; // pixels kept free round the print and the words
const mix = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));

// the print as [middle x, middle y, height] and the words as [left, top, width], beside the hole and inside its shadow
function layout(ctx, c) {
  const { W, H, tall } = ctx, home = smooth(seg(c, ...HOME)), inside = c > (CROSS[1] + CROSS[2]) / 2;
  if (tall) {
    const edge = 20, big = Math.min(H * 0.38, (W - 100) / SHAPE), small = Math.min(H * 0.25, 214), top = H * 0.165;
    const picture = mix([W / 2, H * 0.445 + big / 2, big], [W / 2, top + small / 2, small], home);
    return { inside: true, picture, words: [edge, top + small + 22, W - edge * 2], box: [W / 2, picture[1], (picture[2] * SHAPE) / 2 + ROOM, picture[2] / 2 + ROOM] };
  }
  const k = clamp(Math.min(W / 1440, H / 900), 0.7, 1.3), edge = clamp(W * 0.034, 20, 60);
  const big = Math.min(H * BIG, (W * 0.31) / SHAPE), left = edge + big * SHAPE + GAP * k, small = H * INSIDE.high, top = (H - small - (INSIDE.gap + INSIDE.words) * k) / 2;
  const picture = mix([edge + (big * SHAPE) / 2, TOP * k + big / 2, big], [W / 2, top + small / 2, small], home);
  const words = inside ? [(W - INSIDE.wide * k) / 2, top + small + INSIDE.gap * k, INSIDE.wide * k] : [left, TOP * k, WORDS * k];
  const all = left + WORDS * k - edge;
  return { inside, picture, words, box: mix([edge + all / 2, TOP * k + big / 2, all / 2 + ROOM, big / 2 + ROOM], [W / 2, H / 2, (INSIDE.wide * k) / 2 + ROOM, (H - 2 * top) / 2 + ROOM], home) };
}

export const cardWords = [
  {
    at: [1.5, 99], in: 0.3, place: 'tl', phone: 'tl', enter: 'up', leave: 'fade', className: 'end-card',
    parts: [
      ['label', PROFILE.location],
      ['title', 'Have an idea\nworth building?'],
      ['html', `<a class="end-mail" href="mailto:${PROFILE.email}">${PROFILE.email}</a>`],
      ['actions', [{ label: 'Write to me', href: 'mailto:' + PROFILE.email }, { label: 'Get a quote', page: 'quote', quiet: true }, { label: 'LinkedIn', href: link('LinkedIn'), quiet: true }, { label: 'GitHub', href: link('GitHub'), quiet: true }, { label: 'Race through my career', href: RACE, quiet: true }, { label: 'Once more, from the start', again: true, quiet: true }]],
    ],
    set(k, el) {
      const s = el.style;
      s.setProperty('--x', spot.x.toFixed(1) + 'px');
      s.setProperty('--y', spot.y.toFixed(1) + 'px');
      s.setProperty('--wide', spot.wide.toFixed(0) + 'px');
      s.opacity = spot.clear.toFixed(3);
      el.inert = spot.clear < 0.5;
      el.classList.toggle('home', spot.home);
    },
  },
];

const GLASS = {
  vertexShader: 'varying vec2 vUv; varying vec3 vN, vV; void main() { vUv = uv; vec4 v = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-v.xyz); gl_Position = projectionMatrix * v; }',
  fragmentShader: 'varying vec2 vUv; varying vec3 vN, vV; uniform float slide; void main() { float band = exp(-pow((vUv.x * 0.8 + vUv.y * 0.5 - 0.65 + slide) * 3.4, 2.0)); float rim = pow(1.0 - max(0.0, dot(normalize(vN), vV)), 3.0); gl_FragColor = vec4(vec3(1.0, 0.93, 0.84) * (band * 0.045 + rim * 0.2), 0.0); }',
};

export async function createCard({ stock, small }) {
  const print = new THREE.Group(), slide = { value: 0 }, face = new THREE.PlaneGeometry(SHAPE, 1), map = await stock.picture(PHOTO, { apart: true, most: small ? MOST : Infinity });
  const picture = new THREE.Mesh(face, new THREE.MeshBasicMaterial({ map, color: new THREE.Color(0.93, 0.93, 0.93), toneMapped: false }));
  const glass = new THREE.Mesh(face, new THREE.ShaderMaterial({ ...GLASS, uniforms: { slide }, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }));
  const frame = new THREE.Mesh(roundedBox(SHAPE + EDGE * 2, 1 + EDGE * 2, THICK, 3, 0.012), new THREE.MeshStandardMaterial({ color: '#4a4338', metalness: 1, roughness: 0.34 }));
  picture.position.z = THICK / 2 + 0.0006;
  glass.position.z = THICK / 2 + 0.0016;
  print.add(frame, picture, glass);
  print.visible = false;
  const to = new THREE.Vector3(), at = new THREE.Vector3(), was = new THREE.Vector3(), turn = new THREE.Quaternion(), lean = new THREE.Quaternion(), tilt = new THREE.Euler();
  let placed = false;
  return {
    print, depth: DEPTH,
    box: [0, 0, 1, 1], shown: 0, // the middle and half the size of everything, in pixels, for whatever has to keep out of its way
    hush: [0, 0, 1, 1], clear: 0, // the same for the words alone, behind which nothing at all may show, and how much they are there
    // puts the print where the layout wants it on the screen, with a little weight of its own
    set(ctx, c, one) {
      const { camera, W, H, tall, dt, t } = ctx, come = smooth(seg(c, ...COMES)), plan = layout(ctx, c), [px, py, high] = plan.picture;
      const crossing = tall ? smooth(seg(c, CROSS[3], CROSS[3] + 0.07)) : 1 - during(c, ...CROSS); // a tall screen has room for the words only in the shadow
      Object.assign(spot, { x: plan.words[0], y: plan.words[1], wide: plan.words[2], home: plan.inside, clear: clamp((come - 0.5) * 2) * crossing });
      this.box = plan.box;
      const [wx, wy, wide] = plan.words, lines = (plan.inside ? INSIDE.words : LINES) * (tall ? 1 : wide / (plan.inside ? INSIDE.wide : WORDS));
      this.hush = [wx + wide / 2, wy + lines / 2, wide / 2 + ROOM, lines / 2 + ROOM];
      this.clear = spot.clear;
      this.shown = come;
      print.visible = come > 0.001;
      if (!print.visible) { placed = false; return; }
      // it glides in from beyond the edge of the screen: from the left on a wide one, from below on a phone
      const fromX = tall ? px : px - (1 - come) * W * 0.5, fromY = tall ? py + (1 - come) * H * 0.7 : py + (1 - come) * H * 0.08;
      // its place is kept as the lens sees it, so that it stays where it belongs on the screen however fast the lens itself flies
      const z = to.set(0, 0, -DEPTH).applyMatrix4(camera.projectionMatrix).z;
      to.set((fromX / W) * 2 - 1, 1 - (fromY / H) * 2, z).applyMatrix4(camera.projectionMatrixInverse);
      was.copy(at);
      if (placed) at.set(damp(at.x, to.x, 12, dt), damp(at.y, to.y, 12, dt), to.z); else at.copy(to);
      placed = true;
      print.position.copy(at).applyMatrix4(camera.matrixWorld).applyMatrix4(ctx.inverse);
      // it faces the lens, leans into the way it moves, and never hangs quite still
      was.sub(at);
      tilt.set(clamp(-was.y * 2.2, -0.2, 0.2) + drift(t * 0.31, 51) * 0.025 - ctx.ptr.sy * 0.05, clamp(was.x * 2.2, -0.3, 0.3) + (1 - come) * -0.7 + drift(t * 0.27, 53) * 0.035 + ctx.ptr.sx * 0.07, drift(t * 0.19, 55) * 0.01);
      print.quaternion.copy(turn.copy(one.turn).invert()).multiply(camera.quaternion).multiply(lean.setFromEuler(tilt));
      print.scale.setScalar(((high / H) * 2 * DEPTH) / camera.projectionMatrix.elements[5]);
      slide.value = ctx.ptr.sx * 0.5 + drift(t * 0.2, 57) * 0.4;
    },
  };
}
