// The field of keys: a sculpted cap for every day, a block of letters to type on, switches under them and a plate that lets light through.
// The chapter says how far down each key is and how bright its tick burns. This file only draws that.
import * as THREE from 'three';
import { painted } from '../../../lib/painted.js';
import { roundedBox } from '../../../lib/rounded.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng } from '../../engine/clock.js';

export const PITCH = 0.62, TOP = 0.5, TRAVEL = 0.13;
const REST = 0.2; // how high a cap's foot stands over the plate
const FACE = 0.19; // half of the flat top, where the legend is printed
const ATLAS = [10, 8], MONTH = 32, LETTER = 44;
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const QWERTY = ['QWERTYUIOP', 'ASDFGHJKL ', 'ZXCVBNM   ', '          '];
const PAPER = '#e6e3d8', FOREST = '#0f3a22', LAMP = '#45e070';

// rings from the foot to the rim: height, half width, corner radius
const WALL = [[0, 0.28, 0.045], [0.035, 0.28, 0.05], [0.235, 0.218, 0.07], [0.275, 0.208, 0.075], [0.296, 0.19, 0.07], [0.3, 0.172, 0.062]];
const ROUGH = [WALL[0], WALL[2], WALL[3], WALL[5]];
const DISH = 0.024;

// a cap with sloping sides, a soft shoulder and a top hollowed like a real one, for a fingertip
function capShape({ corner, rings, inner }) {
  const per = 4 * (corner + 1), at = [], uv = [], index = [];
  const ring = (y, half, r, hollow) => {
    for (let c = 0; c < 4; c++) for (let s = 0; s <= corner; s++) {
      const a = (c + s / corner) * (Math.PI / 2), x = (c === 0 || c === 3 ? 1 : -1) * (half - r) + Math.cos(a) * r, z = (c < 2 ? 1 : -1) * (half - r) + Math.sin(a) * r;
      at.push(x, y - hollow * DISH * (1 - Math.min(1, (x / FACE) ** 2)), z);
      uv.push(x / (2 * FACE) + 0.5, 0.5 - z / (2 * FACE));
    }
  };
  rings.forEach(([y, half, r], i) => ring(y, half, r, i === rings.length - 1 ? 1 : i === rings.length - 2 ? 0.4 : 0));
  const [high, rim, round] = rings.at(-1);
  for (const k of inner) ring(high, rim * k, round * k, 1);
  const count = rings.length + inner.length;
  for (let i = 0; i < count - 1; i++) for (let s = 0; s < per; s++) { const a = i * per + s, b = i * per + ((s + 1) % per); index.push(a, a + per, b, b, a + per, b + per); }
  at.push(0, high - DISH, 0);
  uv.push(0.5, 0.5);
  for (let s = 0; s < per; s++) index.push((count - 1) * per + s, count * per, (count - 1) * per + ((s + 1) % per));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// every legend on one sheet. Red holds numbers and letters, green holds the tick that lights up
function legends(cell) {
  const [cols, rows] = ATLAS;
  const map = painted(cols * cell, rows * cell, (x, wide, high) => {
    x.fillStyle = '#000';
    x.fillRect(0, 0, wide, high);
    x.globalCompositeOperation = 'lighter';
    x.filter = `blur(${(cell / 260).toFixed(2)}px)`;
    x.lineCap = x.lineJoin = 'round';
    // the blur is worked out for all that a stroke may touch, which is the whole sheet unless the stroke is kept to its own cell
    const inCell = (n, draw) => {
      const ox = (n % cols) * cell, oy = Math.floor(n / cols) * cell;
      x.save();
      x.beginPath();
      x.rect(ox, oy, cell, cell);
      x.clip();
      draw(ox, oy);
      x.restore();
    };
    const write = (n, text, size, px, py, align = 'center', weight = 700) => inCell(n, (ox, oy) => {
      x.font = `${weight} ${size * cell}px Archivo`;
      x.textAlign = align;
      x.textBaseline = 'middle';
      x.fillStyle = '#f00';
      x.fillText(text, ox + px * cell, oy + py * cell);
    });
    for (let day = 1; day <= 31; day++) {
      write(day, String(day), 0.3, 0.17, 0.3, 'left');
      inCell(day, (ox, oy) => {
        x.strokeStyle = '#0f0';
        x.lineWidth = cell * 0.085;
        x.beginPath();
        x.moveTo(ox + cell * 0.4, oy + cell * 0.63);
        x.lineTo(ox + cell * 0.53, oy + cell * 0.76);
        x.lineTo(ox + cell * 0.8, oy + cell * 0.45);
        x.stroke();
      });
    }
    MONTHS.forEach((name, i) => write(MONTH + i, name, 0.27, 0.5, 0.53, 'center', 800));
    for (let i = 0; i < 26; i++) write(LETTER + i, String.fromCharCode(65 + i), 0.46, 0.5, 0.54);
  }, { color: false });
  map.format = THREE.RGFormat; // only red and green are read, so the card keeps half as much
  return map;
}

// the fine sand of moulded plastic, as a map of which way the surface leans
function plastic() {
  const size = 256, data = new Uint8Array(size * size * 4), random = rng(11);
  for (let i = 0; i < size * size; i++) data.set([128 + (random() - 0.5) * 34, 128 + (random() - 0.5) * 34, 255, 255], i * 4);
  const map = new THREE.DataTexture(data, size, size);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

function capMaterial(sheet) {
  const m = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.52, clearcoat: 0.3, clearcoatRoughness: 0.42, normalMap: plastic(), normalScale: new THREE.Vector2(0.22, 0.22) });
  m.userData.holds = [sheet]; // only the shader knows of the sheet
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { legends: { value: sheet }, lamp: { value: new THREE.Color(LAMP) }, darkInk: { value: new THREE.Color('#0d2b18') }, paleInk: { value: new THREE.Color(PAPER) }, groove: { value: new THREE.Color('#c3c8b8') } });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 key; varying vec3 vKey; varying vec2 vFace;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvKey = key; vFace = uv;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D legends; uniform vec3 lamp, darkInk, paleInk, groove; varying vec3 vKey; varying vec2 vFace;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 inside = step(vec2(0.0), vFace) * step(vFace, vec2(1.0)); float cell = floor(vKey.x + 0.5);
        vec4 legend = texture2D(legends, (vec2(mod(cell, ${ATLAS[0]}.0), ${ATLAS[1] - 1}.0 - floor(cell / ${ATLAS[0]}.0)) + vFace) / vec2(${ATLAS[0]}.0, ${ATLAS[1]}.0)) * inside.x * inside.y;
        float glyph = smoothstep(0.3, 0.7, legend.r), tick = smoothstep(0.3, 0.7, legend.g), lit = vKey.y, shines = mix(tick, glyph, vKey.z);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(darkInk, paleInk, vKey.z), glyph);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(groove, lamp, lit), tick);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += lamp * lit * shines * 1.5;');
  };
  return m;
}

// the plate: dark metal, and between the keys the light of whatever burns under them
function plateMaterial(state, { origin, size, hole }) {
  const m = new THREE.MeshStandardMaterial({ color: '#0b2616', roughness: 0.46, metalness: 0.45 });
  m.userData.holds = [state]; // only the shader knows of it
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { state: { value: state }, lamp: { value: new THREE.Color(LAMP) }, origin: { value: origin }, cells: { value: size }, hole: { value: hole } });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position.xz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D state; uniform vec3 lamp; uniform vec2 origin, cells; uniform vec4 hole; varying vec2 vAt;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 grid = (vAt - origin) / ${PITCH.toFixed(3)};
        if (grid.x > hole.x && grid.x < hole.z && grid.y > hole.y && grid.y < hole.w) discard;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec2 from = abs(fract(grid) - 0.5); float gap = smoothstep(0.3, 0.5, max(from.x, from.y)), on = step(0.0, grid.x) * step(0.0, grid.y) * step(grid.x, cells.x) * step(grid.y, cells.y);
        totalEmissiveRadiance += lamp * (0.035 + 1.3 * texture2D(state, grid / cells).r) * gap * on;`);
  };
  return m;
}

// under every cap: a dark housing and the stem the cap rides on
function switchShape() {
  const tinted = (g, color) => { const c = new THREE.Color(color), n = g.attributes.position.count; g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => c.toArray()).flat(), 3)); return g; };
  return mergeGeometries([tinted(new THREE.BoxGeometry(0.47, 0.15, 0.47).translate(0, 0.075, 0), '#07150d'), tinted(new THREE.BoxGeometry(0.17, 0.14, 0.17).translate(0, 0.2, 0), '#b8ff5a')]);
}

// small: fewer keys and plainer caps, for phones. Gives back the field and what the chapter needs to play on it
export function createKeys({ small }) {
  const cols = small ? 38 : 48, rows = small ? 26 : 30, cx = cols >> 1, cz = rows >> 1, Z0 = -1;
  const xOf = (i) => (i - (cols - 1) / 2) * PITCH, zOf = (j) => (j - (rows - 1) / 2) * PITCH + Z0;
  const hero = { i: cx - 2, j: cz - 3 }, hatch = { i0: cx - 12, i1: cx - 7, j0: cz - 7, j1: cz - 4 }, board = { i0: cx - 2, j0: cz + 7 }, slot = { i0: cx - 1, i1: cx + 3, j0: cz + 4, j1: cz + 5 };
  const within = (r, i, j) => i >= r.i0 && i <= r.i1 && j >= r.j0 && j <= r.j1;

  // what is printed on the key in column i of row j
  const legendOf = (i, j) => {
    const bi = i - board.i0, bj = j - board.j0;
    if (bi >= 0 && bi < 10 && bj >= 0 && bj < QWERTY.length) { const letter = QWERTY[bj][bi]; return { cell: letter === ' ' ? 0 : LETTER + letter.charCodeAt(0) - 65, dark: 1, letter }; }
    const along = i + 31 - hero.i + (j - hero.j) * 5, day = ((along % 32) + 32) % 32;
    return day ? { cell: day, dark: 0, day } : { cell: MONTH + ((((Math.floor(along / 32) + j * 2) % 12) + 12) % 12), dark: 1 };
  };

  const list = [], where = new Int32Array(cols * rows).fill(-1);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    if (within(slot, i, j)) continue;
    where[j * cols + i] = list.length;
    list.push({ i, j, x: xOf(i), z: zOf(j), near: Math.abs(i - hero.i) <= 2 && Math.abs(j - hero.j) <= 2, hatch: within(hatch, i, j), ...legendOf(i, j) });
  }
  const N = list.length, sheet = legends(small ? 200 : 400), material = capMaterial(sheet), group = new THREE.Group();
  const fine = list.filter((k) => k.near), plain = list.filter((k) => !k.near), paper = new THREE.Color(PAPER), forest = new THREE.Color(FOREST), m = new THREE.Matrix4();
  const caps = [[fine, capShape({ corner: small ? 4 : 7, rings: WALL, inner: [0.72, 0.4] })], [plain, capShape({ corner: 2, rings: ROUGH, inner: [] })]].map(([keys, shape]) => {
    const mesh = new THREE.InstancedMesh(shape, material, keys.length), tag = new THREE.InstancedBufferAttribute(new Float32Array(keys.length * 3), 3);
    tag.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    shape.setAttribute('key', tag);
    keys.forEach((k, n) => { mesh.setMatrixAt(n, m.makeTranslation(k.x, REST, k.z)); mesh.setColorAt(n, k.dark ? forest : paper); tag.setXYZ(n, k.cell, 0, k.dark); Object.assign(k, { mesh, tag, n }); });
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  });
  caps[1].userData.noShadow = true;
  const switches = new THREE.InstancedMesh(switchShape(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 }), N);
  list.forEach((k, n) => switches.setMatrixAt(n, m.makeTranslation(k.x, 0, k.z)));
  switches.frustumCulled = false;
  switches.userData.noShadow = true; // they sit in the dark under the caps: their shadows would cost a second painting of every one

  const wide = cols * PITCH, deep = rows * PITCH, middle = Z0, pixels = new Uint8Array(cols * rows * 4), state = new THREE.DataTexture(pixels, cols, rows);
  state.magFilter = state.minFilter = THREE.LinearFilter;
  const hole = new THREE.Vector4(hatch.i0, hatch.j0, hatch.i1 + 1, hatch.j1 + 1);
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(wide + 1.1, deep + 1.1).rotateX(-Math.PI / 2).translate(0, 0, middle), plateMaterial(state, { origin: new THREE.Vector2(-wide / 2, middle - deep / 2), size: new THREE.Vector2(cols, rows), hole }));
  const body = new THREE.Mesh(roundedBox(wide + 1.7, 1.5, deep + 1.7, 4, 0.4).translate(0, -0.77, middle), new THREE.MeshStandardMaterial({ color: '#0e3520', roughness: 0.34, metalness: 0.72 }));
  group.add(switches, plate, body);

  const down = new Float32Array(N), lit = new Float32Array(N), lift = new Float32Array(N);
  return {
    group, caps, list, N, cols, rows, hero: list[where[hero.j * cols + hero.i]], hatch, slot, board, down, lit, lift,
    // the middle of a block of keys, on the plate
    middleOf: (r) => new THREE.Vector3((xOf(r.i0) + xOf(r.i1)) / 2, 0, (zOf(r.j0) + zOf(r.j1)) / 2), sizeOf: (r) => [(r.i1 - r.i0 + 1) * PITCH, (r.j1 - r.j0 + 1) * PITCH],
    // the key in column i of row j, or the one over a place on the plate. Nothing where there is no key
    key: (i, j) => (i >= 0 && i < cols && j >= 0 && j < rows ? list[where[j * cols + i]] : undefined),
    under(x, z) { return this.key(Math.round(x / PITCH + (cols - 1) / 2), Math.round((z - Z0) / PITCH + (rows - 1) / 2)); },
    // puts every cap where down, lit and lift say
    commit() {
      for (let n = 0; n < N; n++) {
        const k = list[n], high = lift[n];
        k.mesh.instanceMatrix.array[k.n * 16 + 13] = REST - TRAVEL * down[n] + high;
        k.tag.array[k.n * 3 + 1] = lit[n];
        if (k.hatch) switches.instanceMatrix.array[n * 16 + 13] = high;
        pixels[(k.j * cols + k.i) * 4] = lit[n] * 255;
      }
      for (const mesh of caps) { mesh.instanceMatrix.needsUpdate = true; mesh.geometry.attributes.key.needsUpdate = true; }
      switches.instanceMatrix.needsUpdate = true;
      state.needsUpdate = true;
    },
  };
}
