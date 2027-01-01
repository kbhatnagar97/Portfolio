// Mitthu as his app draws him (lib/mitthu), for a chapter where he fills the screen.
// His feathers need a studio of their own, so he is painted apart and set into the scene at his true depth.
// Only the part of him that is on the screen is painted, at the screen's own sharpness, so an eye can fill it.
// His studio is turned with the chapter, so his key light always comes from the side the chapter says is the front.
import * as THREE from 'three';
import { makeRig, REST } from '../../lib/mitthu/rig.js';
import { LOOKS } from '../../lib/mitthu/looks.js';
import { shared } from '../../lib/mitthu/light.js';
import { nextPicture } from '../../lib/breath.js';
import { compileFor } from '../engine/compile.js';

export const TALL = 3.62; // from his soles to the tip of his crest, in his own units
export const HEAD = [0, 2.26, 0]; // the middle of his head, in his own units
const MIDDLE = 1.86, REACH = 2.75, SLIM = 1.75; // a ball that holds him with his wings out, and how far he reaches sideways with them folded
const FULL = 760; // painted this many pixels tall, he has every feather
// how many shells his coat has, and how fine the pictures on it are: with the coat on his head as fine on a phone as anywhere, for that is what fills the screen
const COAT = { phone: { layers: 10, fine: { head: [512, 1024], body: [256, 512] } }, laptop: { layers: 12 } };
const SHELLS_LEAST = 5, FINE_FROM = 40, CLOSE = 4; // the fewest shells a coat keeps, how finely cut a coat must be to have a coarser cut, and how near (in his own units) the lens must be to need the fine one

// how wide a ball looks from a distance, as a slope. From inside or nearly so it is everywhere
const slopeOf = (round, far) => (far > round * 1.05 ? round / Math.sqrt(far * far - round * round) : 9);
// every other point of a coat's skin, for when the lens is not close: a quarter of the triangles under the same fur
function coarser(geometry) {
  const cut = Math.round(Math.sqrt(geometry.attributes.position.count / 6)) - 1, row = cut + 1, list = [];
  if (cut < FINE_FROM || cut % 2) return null;
  for (let face = 0; face < 6; face++) for (let j = 0; j < cut; j += 2) for (let i = 0; i < cut; i += 2) { const k = face * row * row + j * row + i, over = k + 2 * row; list.push(k, k + 2, over + 2, k, over + 2, over); }
  return new THREE.BufferAttribute(new geometry.index.array.constructor(list), 1);
}
// His coats are drawn as shells, one over the other. A small bird is just as fluffy with fewer of them
function createThrift(root) {
  const coats = [];
  root.traverse(({ geometry }) => { if (geometry?.attributes.aLayer) coats.push({ geometry, all: geometry.instanceCount, fine: geometry.index, coarse: coarser(geometry) }); });
  let shareWas = -1, closeWas = null;
  // share: how much of his full size he is painted at, up to 1. close: the lens is near enough to see the skin's own shape
  return (share, close) => {
    const step = Math.ceil(share * 6) / 6; // in a few steps, so nothing is rebuilt from picture to picture
    if (step === shareWas && close === closeWas) return;
    shareWas = step;
    closeWas = close;
    for (const { geometry, all, fine, coarse } of coats) {
      // the heights are written into the one list the coat was made with: the chip is told only once how many shells a coat may have
      const shells = Math.min(all, Math.max(SHELLS_LEAST, Math.ceil(all * Math.sqrt(step)))), heights = geometry.attributes.aLayer;
      for (let i = 0; i < shells; i++) heights.array[i] = 1 - i / (shells - 1);
      heights.needsUpdate = true;
      geometry.instanceCount = shells;
      if (coarse) geometry.setIndex(close ? fine : coarse);
    }
  };
}

const CARD_VERTEX = `out vec2 spot; uniform vec4 box; uniform vec2 part; uniform float depth;
  void main() { spot = (position.xy + 0.5) * part; gl_Position = vec4(mix(box.xy, box.zw, position.xy + 0.5), depth, 1.0); }`;
// His own finish for this page: shade gets deeper and colors stronger, then only the highlights roll off
const CARD_FRAGMENT = `precision highp float; in vec2 spot; out vec4 o; uniform sampler2D picture; uniform vec2 most; uniform float shown;
  vec3 neutral(vec3 c) {
    float peak = max(c.r, max(c.g, c.b)), d = 0.24;
    if (peak < 0.76) return c;
    float top = 1.0 - d * d / (peak + d - 0.76);
    c *= top / peak;
    return mix(c, vec3(top), 1.0 - 1.0 / (0.15 * (peak - top) + 1.0));
  }
  void main() {
    vec4 t = texture(picture, min(spot, most));
    float alpha = (1.0 - t.a) * shown; // painted samples store 0
    if (alpha < 0.004) discard;
    vec3 c = t.rgb / max(1.0 - t.a, 1e-3);
    float l = max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
    c = neutral(max(mix(vec3(l), c, 1.12), 0.0) * 0.75 * pow(l / 0.55, 0.20));
    o = vec4(c * alpha, alpha);
  }`;

// One bird for the whole page: he is only ever painted in one place at a time. If his shapes did not arrive, the next asker tries again
let studio = null;
const openStudio = (renderer, coat) => (studio ??= (async () => {
  const rig = await makeRig(renderer, LOOKS.a, coat), scene = new THREE.Scene(), stand = new THREE.Group(), view = new THREE.PerspectiveCamera(30, 1, 0.5, 40);
  stand.add(rig.root);
  scene.add(stand);
  view.position.set(0, 2, 10);
  const dot = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 2 }), parts = [];
  await compileFor(renderer, dot, scene, view);
  // each part is drawn once into a dot, one to a picture, so that his first real picture is not the slow one
  rig.root.traverse((o) => { if (o.isMesh) { parts.push([o, o.layers.mask]); o.layers.mask = 0; } });
  for (const [o, mask] of parts) {
    o.layers.mask = mask;
    renderer.setRenderTarget(dot);
    renderer.render(scene, view);
    renderer.setRenderTarget(null);
    o.layers.mask = 0;
    await nextPicture();
  }
  for (const [o, mask] of parts) o.layers.mask = mask;
  dot.dispose();
  return { rig, scene, stand, view, thrift: createThrift(rig.root) };
})().catch((fault) => { studio = null; throw fault; }));

// most: the longest side of his picture, in pixels. frame: how the chapter is turned in the world
export async function createMitthu(renderer, { most = 1600, frame = new THREE.Quaternion(), small = false } = {}) {
  const { rig, scene, stand, view, thrift } = await openStudio(renderer, small ? COAT.phone : COAT.laptop);

  const g = new THREE.Group(), feet = new THREE.Group(), value = (v) => ({ value: v });
  const picture = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 2 });
  picture.scissorTest = true;
  const uniforms = { picture: value(picture.texture), box: value(new THREE.Vector4()), part: value(new THREE.Vector2(1, 1)), most: value(new THREE.Vector2(1, 1)), depth: value(0), shown: value(1) };
  const card = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: CARD_VERTEX, fragmentShader: CARD_FRAGMENT, uniforms, transparent: true, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
  card.frustumCulled = false;
  feet.add(card);
  feet.userData.holds = [scene, picture]; // nobody far away from him pays for his studio
  g.add(feet);

  const heart = new THREE.Vector3(), size = new THREE.Vector3(), turn = new THREE.Quaternion(), at = new THREE.Vector3(), mid = new THREE.Vector3(), clear = new THREE.Color(), pixels = new THREE.Vector2(), crop = new THREE.Matrix4(), back = frame.clone().invert();
  let pose = structuredClone(REST), sway = [0, 0, 0], height = 1;

  const paint = (to) => {
    const was = renderer.getRenderTarget(), alpha = renderer.getClearAlpha(), auto = renderer.autoClear;
    renderer.getClearColor(clear);
    rig.pose(pose);
    rig.sway(...sway);
    renderer.setClearColor(0, 1); // his feathers mark what they cover with 0
    renderer.autoClear = true;
    renderer.setRenderTarget(to);
    renderer.render(scene, view);
    renderer.setRenderTarget(was);
    renderer.setClearColor(clear, alpha);
    renderer.autoClear = auto;
  };

  card.onBeforeRender = (_, __, cam) => {
    feet.matrixWorld.decompose(heart, turn, size);
    const s = size.x, far = at.set(0, MIDDLE, 0).applyQuaternion(turn).multiplyScalar(s).add(heart).distanceTo(cam.position);
    mid.copy(at).project(cam);
    // how much of the screen the ball around him takes. Close up it takes all of it
    const sees = cam.projectionMatrix.elements;
    const slope = slopeOf(REACH * s, far), whole = slope * sees[5] > 0.6, tall = whole ? 9 : slope * sees[5] * 1.25, wide = whole ? 9 : slope * sees[0] * 1.25;
    // with his wings folded he is much narrower than that ball, and only what he covers is painted
    const out = Math.min(1, Math.max(pose.wingRaise[0], pose.wingRaise[1], pose.wingFan[0], pose.wingFan[1], 0)), slim = Math.min(wide, slopeOf((SLIM + (REACH - SLIM) * out) * s, far) * sees[0] * 1.25);
    const x0 = Math.max(-1, mid.x - slim), x1 = Math.min(1, mid.x + slim), y0 = Math.max(-1, mid.y - tall), y1 = Math.min(1, mid.y + tall), across = Math.min(1, mid.x + wide) - Math.max(-1, mid.x - wide);
    if ((mid.z > 1 && !whole) || x1 <= x0 || y1 <= y0) { uniforms.box.value.set(2, 2, 2, 2); return; }
    uniforms.box.value.set(x0, y0, x1, y1);
    // a little nearer than his middle, so what he stands on does not cut off his toes
    uniforms.depth.value = at.lerp(cam.position, (0.55 * s) / far).project(cam).z;
    renderer.getDrawingBufferSize(pixels);
    // as sharp as the whole ball would be painted, so folding his wings saves pictures' points and changes nothing in his look
    const fit = Math.min(1, most / Math.max((across * pixels.x) / 2, ((y1 - y0) * pixels.y) / 2)), w = Math.max(2, Math.ceil(((x1 - x0) * pixels.x * fit) / 2)), h = Math.max(2, Math.ceil(((y1 - y0) * pixels.y * fit) / 2));
    if (picture.width < w || picture.height < h) picture.setSize(Math.max(picture.width, Math.ceil(w / 256) * 256), Math.max(picture.height, Math.ceil(h / 256) * 256));
    picture.viewport.set(0, 0, w, h);
    picture.scissor.set(0, 0, w, h);
    uniforms.part.value.set(w / picture.width, h / picture.height);
    uniforms.most.value.set((w - 0.5) / picture.width, (h - 0.5) / picture.height);
    const share = Math.min(1, Math.max(0.12, (Math.min(tall, 2) * pixels.y * fit) / FULL));
    rig.detail(share);
    thrift(share, far < CLOSE * s);
    // his studio keeps his own units and the chapter's directions: the camera comes to him
    stand.quaternion.copy(back).multiply(turn);
    view.quaternion.copy(back).multiply(cam.quaternion);
    view.position.copy(cam.position).sub(heart).divideScalar(s).applyQuaternion(back);
    view.updateMatrixWorld(true);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hx = (x1 - x0) / 2, hy = (y1 - y0) / 2, near = Math.max(0.05, far / s - REACH * 1.4), deep = far / s + REACH * 1.4;
    crop.set(1 / hx, 0, 0, -cx / hx, 0, 1 / hy, 0, -cy / hy, 0, 0, 1, 0, 0, 0, 0, 1);
    view.projectionMatrix.copy(cam.projectionMatrix);
    view.projectionMatrix.elements[10] = -(deep + near) / (deep - near);
    view.projectionMatrix.elements[14] = (-2 * deep * near) / (deep - near);
    view.projectionMatrix.premultiply(crop);
    view.projectionMatrixInverse.copy(view.projectionMatrix).invert();
    paint(picture);
  };

  return {
    g, rig, uniforms,
    // how tall he stands, in the units of whatever he stands on
    tall(high) { height = high; feet.scale.setScalar(high / TALL); },
    get unit() { return height / TALL; },
    // the pose he is painted in next, and how his soft parts trail
    wear(next, trail, seconds) { pose = next; sway = trail; shared.uTime.value = seconds; },
    // a place on him, given in his own units, as a place in the scene he stands in
    spot(own, out) { return feet.localToWorld(out.fromArray(own)); },
  };
}
