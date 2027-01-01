// Split flaps: every character is a card on a hinge that falls with weight. All of them are one mesh, each cell an instance that reads its letters from one sheet of glyphs.
import * as THREE from 'three';

export const GLYPHS = " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789&.-+/'";
export const LAMP = GLYPHS.length; // one more card: a green lamp, for what is live
const COUNT = GLYPHS.length + 1, ACROSS = 8, DOWN = Math.ceil(COUNT / ACROSS);
const SECONDS = 0.066; // one card falling
const WIDE = 0.61, HALF = 0.468; // a card's width and half its height, as parts of the cell's height
const LEAST = 2, MORE = 3; // how many cards fall before the right one shows
const ZERO = GLYPHS.indexOf('0');

export const glyphOf = (char) => { const i = GLYPHS.indexOf(char.toUpperCase()); return i < 0 ? 0 : i; };

// white print on black, the lamp in the green channel. Every glyph keeps clear of its cell's edge, so neighbours never bleed
function sheetOf(cell) {
  const w = cell, h = cell * 1.5, canvas = Object.assign(document.createElement('canvas'), { width: w * ACROSS, height: h * DOWN }), x = canvas.getContext('2d');
  x.fillStyle = '#000';
  x.fillRect(0, 0, canvas.width, canvas.height);
  x.textAlign = 'center';
  x.textBaseline = 'alphabetic';
  x.fillStyle = '#f00';
  for (let i = 1; i < GLYPHS.length; i++) {
    const cx = (i % ACROSS + 0.5) * w, top = Math.floor(i / ACROSS) * h;
    let size = h * 0.92;
    x.font = `660 ${size}px Archivo`;
    x.fontStretch = 'condensed';
    const fits = (w * 0.8) / x.measureText(GLYPHS[i]).width;
    if (fits < 1) { size *= fits; x.font = `660 ${size}px Archivo`; }
    x.save();
    x.translate(cx, top + h * 0.5 + h * 0.92 * 0.355);
    x.scale(size / (h * 0.92), 1); // a wide letter is squeezed, never shrunk: every card keeps the same height of print
    x.font = `660 ${h * 0.92}px Archivo`;
    x.fillText(GLYPHS[i], 0, 0);
    x.restore();
  }
  x.fillStyle = '#0f0';
  x.beginPath();
  x.arc((LAMP % ACROSS + 0.5) * w, (Math.floor(LAMP / ACROSS) + 0.5) * h, w * 0.27, 0, Math.PI * 2);
  x.fill();
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.NoColorSpace;
  map.anisotropy = 8;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  return map;
}

// three sheets a cell: the upper half standing, the lower half hanging, and the card that falls from one to the other
function cardShape() {
  const position = [], part = [], index = [], w = WIDE / 2;
  const sheet = (y0, y1, z, which) => {
    const n = position.length / 3;
    position.push(-w, y0, z, w, y0, z, w, y1, z, -w, y1, z);
    part.push(which, which, which, which);
    index.push(n, n + 1, n + 2, n, n + 2, n + 3);
  };
  sheet(0.006, HALF, 0, 0);
  sheet(-HALF, -0.006, 0, 1);
  sheet(0.006, HALF, 0.012, 2);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((v, i) => (i % 3 === 2 ? 1 : 0)), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(position.flatMap((v, i) => (i % 3 === 2 ? [] : [v])), 2));
  g.setAttribute('part', new THREE.Float32BufferAttribute(part, 1));
  g.setIndex(index);
  return g;
}

const HEAD = `
  attribute float part; attribute vec4 cell, flip; attribute float chance; attribute vec2 drum;
  uniform float flapTime; uniform vec3 ride; uniform vec2 lift;
  varying vec2 vCard; varying float vPart, vAngle, vChance, vSweep; varying vec4 vGlyphs;
  float cardAt(float i) { return i <= 0.0 ? flip.x : i >= flip.w ? flip.y : drum.x + mod(flip.y - drum.x - (flip.w - i) + drum.y * 8.0, drum.y); }
  mat2 turned(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }`;
const PLACE = `
  float since = max(0.0, flapTime - flip.z) / ${SECONDS}, step0 = min(floor(since), flip.w), going = step0 < flip.w ? fract(since) : 0.0;
  float now = cardAt(step0), next = cardAt(step0 + 1.0);
  float fall = 3.14159 * pow(going, 1.7), rest = (chance - 0.5) * 0.09;
  float angle = part > 1.5 ? fall - rest : part > 0.5 ? -0.03 - rest * 0.6 : -rest;
  vSweep = cell.x * 0.16 + cell.y * 0.22 - flapTime * 0.5; vCard = position.xy; vPart = part; vAngle = fall; vChance = chance; vGlyphs = vec4(next, now, now, next);
  vec3 card = vec3(position.x, turned(angle) * vec2(position.y, 0.0)) + vec3(0.0, 0.0, position.z);
  card.xy = turned((fract(chance * 7.3) - 0.5) * 0.012) * card.xy;`;

export function createFlaps({ cells, small, envPower = 1 }) {
  // cells: [{ x, y, high, row, digit }]. row -1: rides with the carriage, -2: stands on the frame. digit: its drum holds only the ten numbers, and it counts up one card at a time
  const n = cells.length, g = cardShape(), place = new Float32Array(n * 4), flip = new Float32Array(n * 4), chance = new Float32Array(n), drum = new Float32Array(n * 2);
  let seed = 11;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  cells.forEach((c, i) => { place.set([c.x, c.y, c.high, c.row], i * 4); flip.set([0, 0, -1e3, 0], i * 4); chance[i] = random(); drum.set(c.digit ? [ZERO, 10] : [0, COUNT - 1], i * 2); });
  const flipAttribute = new THREE.InstancedBufferAttribute(flip, 4);
  flipAttribute.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('cell', new THREE.InstancedBufferAttribute(place, 4));
  g.setAttribute('flip', flipAttribute);
  g.setAttribute('chance', new THREE.InstancedBufferAttribute(chance, 1));
  g.setAttribute('drum', new THREE.InstancedBufferAttribute(drum, 2));
  g.instanceCount = n;

  const value = (v) => ({ value: v }), u = { flapTime: value(0), ride: value(new THREE.Vector3()), lift: value(new THREE.Vector2(-9, 0)), sheet: value(sheetOf(small ? 128 : 256)) };
  const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5, metalness: 0, side: THREE.DoubleSide, alphaToCoverage: true, envMapIntensity: envPower });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${HEAD}`)
      .replace('#include <beginnormal_vertex>', `${PLACE}\n vec3 objectNormal = vec3(0.0, turned(angle) * vec2(0.0, 1.0));`)
      .replace('#include <begin_vertex>', 'vec3 transformed = card * cell.z + vec3(cell.xy, 0.0); if (cell.w < -0.5 && cell.w > -1.5) transformed += ride; else if (abs(cell.w - lift.x) < 0.5) transformed.z += lift.y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D sheet; varying vec2 vCard; varying float vPart, vAngle, vChance, vSweep; varying vec4 vGlyphs;
        float printed; float lamp;`)
      .replace('#include <map_fragment>', `
        bool falling = vPart > 1.5, back = falling && !gl_FrontFacing;
        float glyph = falling ? (back ? vGlyphs.w : vGlyphs.z) : vPart > 0.5 ? vGlyphs.y : vGlyphs.x;
        float high = vPart > 0.5 && vPart < 1.5 ? vCard.y : back ? -vCard.y : vCard.y; // where on the whole card, from -HALF at its foot to HALF at its head
        vec2 at = vec2(vCard.x / 0.6667 + 0.5, 0.5 - high / 1.0);
        vec2 slot = vec2(mod(glyph, ${ACROSS}.0), floor(glyph / ${ACROSS}.0));
        vec4 ink = texture2D(sheet, vec2((slot.x + at.x) / ${ACROSS}.0, 1.0 - (slot.y + at.y) / ${DOWN}.0));
        printed = ink.r; lamp = ink.g;
        // the card itself: rounded corners, and a notch at each end of the hinge where the pin holds it
        vec2 fromMiddle = abs(vec2(vCard.x, abs(vCard.y) - ${(HALF / 2 + 0.003).toFixed(4)})) - vec2(${(WIDE / 2 - 0.035).toFixed(4)}, ${(HALF / 2 - 0.038).toFixed(4)});
        float edge = length(max(fromMiddle, 0.0)) - 0.035, notch = length(vec2(abs(vCard.x) - ${(WIDE / 2).toFixed(4)}, abs(vCard.y) - 0.006)) - 0.05;
        float wide = fwidth(edge) + 0.0005, cover = (1.0 - smoothstep(-wide, wide, edge)) * smoothstep(-wide, wide, notch);
        if (cover < 0.02) discard;
        float worn = fract(sin(dot(floor(vCard * 90.0) + vChance * 40.0, vec2(12.9898, 78.233))) * 43758.5453);
        vec3 plastic = vec3(0.011, 0.012, 0.014) * (0.9 + vChance * 0.2) + worn * 0.0015;
        // the card below lies in the shadow of the one falling onto it, and every card is a little darker under its hinge
        float shade = 1.0;
        if (vPart > 0.5 && vPart < 1.5) shade *= 1.0 - 0.7 * sin(vAngle) * (1.0 - smoothstep(0.0, ${HALF.toFixed(3)} * sin(vAngle * 0.5) + 0.1, -vCard.y)) - 0.22 * (1.0 - smoothstep(0.0, 0.09, -vCard.y));
        if (vPart < 0.5) shade *= 0.86 + 0.14 * smoothstep(0.0, ${HALF.toFixed(3)}, vCard.y);
        shade *= 1.0 - 0.35 * smoothstep(-0.03, 0.0, edge);
        diffuseColor.rgb = mix(plastic, vec3(0.86, 0.83, 0.74) * (0.93 + worn * 0.07), printed) * shade;
        diffuseColor.a = cover;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.44 + vChance * 0.1, 0.8, printed);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vec3(0.16, 1.0, 0.42) * lamp * 2.6 * shade + vec3(1.0, 0.86, 0.66) * 0.011 * pow(0.5 + 0.5 * sin(vSweep), 30.0) * shade * (1.0 - printed); // a slow glint that wanders over the cards, so an empty board is never dead');
  };
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;

  const shown = (i, t) => {
    const from = flip[i * 4], to = flip[i * 4 + 1], count = flip[i * 4 + 3], k = Math.min(Math.floor(Math.max(0, t - flip[i * 4 + 2]) / SECONDS), count);
    return k <= 0 ? from : k >= count ? to : drum[i * 2] + ((to - drum[i * 2] - (count - k) + drum[i * 2 + 1] * 8) % drum[i * 2 + 1]);
  };
  let before = -1e9, dirty = false;
  return {
    mesh, u, count: n,
    // cell i is to show this glyph, starting after a wait. It runs through a few others on the way, as the real ones do
    // hurried: the visitor is scrolling fast, so one card falls and the right one shows
    aim(i, glyph, t, wait = 0, hurried = false) {
      if (flip[i * 4 + 1] === glyph) return;
      const from = shown(i, t);
      const numbers = drum[i * 2] === ZERO && from >= ZERO && glyph >= ZERO, cards = from === glyph ? 0 : numbers ? (glyph - from + 10) % 10 : drum[i * 2] === ZERO || hurried ? 1 : LEAST + Math.floor(chance[i] * MORE);
      flip.set([from, glyph, t + wait, cards], i * 4);
      dirty = true;
    },
    // a card that falls onto the same letter: the small restlessness of a real board
    stir(i, t) { if (t > flip[i * 4 + 2] + flip[i * 4 + 3] * SECONDS + 0.2) { flip.set([flip[i * 4 + 1], flip[i * 4 + 1], t, 1], i * 4); dirty = true; } },
    // how many cells are turning right now
    busy(t) { let k = 0; for (let i = 0; i < n; i++) if (flip[i * 4] !== flip[i * 4 + 1] && t < flip[i * 4 + 2] + flip[i * 4 + 3] * SECONDS && t >= flip[i * 4 + 2]) k++; return k; },
    set(t, still) {
      // the clock jumped back, or nothing may move: every cell shows what it was heading for
      if (t < before - 0.5 || still) { for (let i = 0; i < n; i++) if (flip[i * 4] !== flip[i * 4 + 1]) { flip[i * 4] = flip[i * 4 + 1]; flip[i * 4 + 2] = -1e3; dirty = true; } }
      before = t;
      if (dirty) { flipAttribute.needsUpdate = true; dirty = false; }
      u.flapTime.value = t;
    },
  };
}
