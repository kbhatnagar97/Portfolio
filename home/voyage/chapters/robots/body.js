// One robot of the crew: the baked model on a skeleton of rigid parts, and the materials it is made of.
// Model: NASA's Robonaut 2 (see README). The paint, the wear, the markings and everything inside are ours.
import * as THREE from 'three';
import { shapes, unfold } from '../../../lib/packed.js';
import { breath } from '../../../lib/breath.js';
import { ROOM_GLSL } from './glass.js';

export const KIND = { cloth: 0, shell: 1, gold: 2, chrome: 3, black: 4, grey: 5, light: 6, visor: 7, frame: 8, helmet: 9 };
const PARENT = { root: null, waist: 'root', torso: 'waist', cover: 'torso', pack: 'torso', neckBase: 'torso', neckPitch: 'neckBase', neckYaw: 'neckPitch', head: 'neckYaw' };
for (const s of ['L', 'R']) Object.assign(PARENT, { ['shoulderIn' + s]: 'torso', ['shoulder' + s]: 'shoulderIn' + s, ['bicep' + s]: 'shoulder' + s, ['elbow' + s]: 'bicep' + s, ['hand' + s]: 'elbow' + s, ['fingers' + s]: 'hand' + s });

// roughness and metalness of every kind of surface, in the order of KIND
const FINISH = [[0.88, 0], [0.34, 0], [0.36, 1], [0.16, 1], [0.46, 0.85], [0.4, 0.9], [0.3, 0], [0.045, 1], [0.5, 0.45], [0.3, 0]];
const PAINT = { cloth: '#e7e3da', shell: '#f1eee7', gold: '#c99a4a', chrome: '#d9dde2', black: '#17191d', grey: '#7b828b', light: '#0a1420', visor: '#f0b257', frame: '#6d747e', helmet: '#f1eee7' };
// the opening the chest cover hides: middle and half size in the model's own measure, and how round its corners are
export const WINDOW = { at: [0, 1.77], half: [0.168, 0.2], round: 0.045 };

let model = null, geometry = null;
// The model is large, so it is only fetched when the road comes near the robots. Every robot is drawn from the one shape made here.
// If the file did not arrive this fails, and the next call asks for it again
export const loadBody = async () => {
  model ||= await shapes('robot');
  await breath();
  geometry ||= shape(model);
};

function shape(d) {
  const n = d.corners, position = new Float32Array(n * 3), finish = new Float32Array(n * 3), bones = new Uint16Array(n * 4), shares = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const share = d.share[i] / 255;
    for (let k = 0; k < 3; k++) position[i * 3 + k] = (d.position[i * 3 + k] / 65535) * d.size + d.low[k];
    finish[i * 3] = d.kind[i]; finish[i * 3 + 1] = d.light[i] / 255; finish[i * 3 + 2] = d.bones2[i * 2];
    bones[i * 4] = d.bones2[i * 2]; bones[i * 4 + 1] = d.bones2[i * 2 + 1];
    shares[i * 4] = 1 - share; shares[i * 4 + 1] = share;
  }
  const g = new THREE.BufferGeometry(), normal = unfold(d.turn, new Float32Array(n * 3));
  for (const [name, list, wide] of [['position', position, 3], ['normal', normal, 3], ['finish', finish, 3], ['skinIndex', bones, 4], ['skinWeight', shares, 4]]) g.setAttribute(name, new THREE.BufferAttribute(list, wide));
  g.setIndex(new THREE.BufferAttribute(d.index, 1));
  return g;
}

const NOISE = `
  float hash1(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
  float vnoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash1(i), hash1(i + vec3(1, 0, 0)), f.x), mix(hash1(i + vec3(0, 1, 0)), hash1(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(hash1(i + vec3(0, 0, 1)), hash1(i + vec3(1, 0, 1)), f.x), mix(hash1(i + vec3(0, 1, 1)), hash1(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
  // fine scratches: long thin streaks that run a few ways across the surface
  float scratches(vec3 p) { float s = 0.0; for (int i = 0; i < 2; i++) { float a = float(i) * 1.7 + 0.4; vec3 q = vec3(p.x * cos(a) - p.y * sin(a), p.x * sin(a) + p.y * cos(a), p.z); float line = vnoise(vec3(q.x * 9.0, q.y * 620.0, q.z * 240.0 + float(i) * 7.0)); s += smoothstep(0.86, 0.97, line) * step(0.45, vnoise(q * 11.0 + float(i) * 3.0)); } return min(s, 1.0); }
  float weave(vec3 p) { vec3 q = p * 780.0; return sin(q.x + q.z) * sin(q.y) * 0.5 + sin(p.y * 71.0 + sin(p.x * 27.0) * 2.0 + sin(p.z * 35.0)) * 0.5; }
  float roundBox(vec2 p, vec2 size, float r) { vec2 q = abs(p) - size + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }`;

// the same program for every robot. What differs comes in through u
function dress(material, u, bone) {
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 finish; varying vec3 vFinish, vRest, vRestN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish = finish; vRest = position; vRestN = normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vFinish, vRest, vRestN; uniform vec3 tints[10]; uniform vec2 looks[10]; uniform sampler2D atlas; uniform vec4 chest, back, xray; uniform vec3 lightTint, cut; uniform float wear, pulse, room; uniform vec2 screen, lampAt;
        ${NOISE} ${ROOM_GLSL}
        // what the gold glass mirrors: a pale hangar with strip lights overhead and a darker floor
        vec3 hangar(vec3 r) {
          vec3 c = mix(vec3(0.5, 0.52, 0.55), vec3(0.95, 0.97, 1.0), smoothstep(-0.05, 0.7, r.y));
          c = mix(c, vec3(0.2, 0.21, 0.23), smoothstep(0.03, -0.3, r.y));
          vec2 p = r.xz / max(r.y, 0.04); float strips = smoothstep(0.34, 0.4, abs(fract(p.x * 0.7 + 0.5) - 0.5)) * smoothstep(3.4, 1.2, abs(p.y)) * step(0.04, r.y);
          c += vec3(5.0, 4.9, 4.6) * strips;
          return c * (1.0 - 0.75 * smoothstep(0.035, 0.0, abs(r.y + 0.02)));
        }`)
      .replace('#include <color_fragment>', `
        int kind = int(vFinish.x + 0.5), part = int(vFinish.z + 0.5); float open = vFinish.y; vec3 rp = vRest;
        // the opening under the chest cover: the torso's front wall, outer and inner skin, is cut away there, so the eye goes into the chest
        if (part == ${bone('torso')} && abs(vRestN.z) > 0.3 && rp.z > 0.0 && roundBox(rp.xy - cut.xy, vec2(${WINDOW.half[0]}, ${WINDOW.half[1]}), ${WINDOW.round}) < 0.0) discard;
        vec3 base = tints[kind]; float rough = looks[kind].x, metal = looks[kind].y, bumpy = 0.0, painted = 0.0;
        bool coated = kind == ${KIND.shell} || kind == ${KIND.helmet} || kind == ${KIND.visor};
        float coarse = vnoise(rp * 34.0), fine = vnoise(rp * 260.0), scratched = coated ? scratches(rp) : 0.0, grime = 1.0 - smoothstep(0.2, 0.8, open);
        // paint laid on the two big shells, straight from the front and from the back
        if (part == ${bone('cover')} && vRestN.z > 0.15) { vec2 uv = (rp.xy - chest.xy) / chest.zw; vec4 d = texture2D(atlas, vec2(uv.x * 0.5, uv.y)); float on = d.a * smoothstep(0.15, 0.4, vRestN.z); base = mix(base, d.rgb, on); painted = on; }
        if (part == ${bone('pack')} && vRestN.z < -0.15) { vec2 uv = (rp.xy - back.xy) / back.zw; vec4 d = texture2D(atlas, vec2(1.0 - uv.x * 0.5, uv.y)); float on = d.a * smoothstep(0.15, 0.4, -vRestN.z); base = mix(base, d.rgb, on); painted = on; }
        if (kind == ${KIND.shell} || kind == ${KIND.helmet}) {
          rough += scratched * 0.3 + (coarse - 0.5) * 0.12; base *= 1.0 - scratched * 0.06 * wear;
          base = mix(base, base * vec3(0.72, 0.68, 0.62), grime * (0.45 + 0.4 * fine) * wear); rough += grime * 0.25;
          base *= 0.97 + 0.06 * coarse;
        } else if (kind == ${KIND.cloth}) { bumpy = 1.0; base *= 0.93 + 0.1 * coarse; base = mix(base, base * vec3(0.7, 0.67, 0.62), grime * 0.55 * wear); }
        else if (kind == ${KIND.gold} || kind == ${KIND.frame} || kind == ${KIND.grey}) { float brushed = vnoise(vec3(rp.x * 30.0, rp.y * 900.0, rp.z * 30.0)); rough += (brushed - 0.5) * 0.22; base *= 0.9 + 0.2 * brushed; base *= 1.0 - grime * (kind == ${KIND.frame} ? 0.12 : 0.4); }
        else if (kind == ${KIND.visor}) { rough += scratched * 0.06 * wear; base = mix(base * 0.45, vec3(0.0), room); metal = mix(metal, 0.0, room); rough = mix(rough, 1.0, room); }
        else if (kind == ${KIND.light} && part == ${bone('head')}) { rough = 0.08; }
        // the inner side of a shell is bare moulded plastic, of anything else a dark hollow
        if (!gl_FrontFacing) { bool lined = kind == ${KIND.shell} || kind == ${KIND.helmet}; base = lined ? tints[kind] * 0.42 : vec3(0.022, 0.024, 0.028); rough = 0.7; metal = lined ? 0.0 : 0.3; bumpy = 0.0; }
        diffuseColor.rgb = base;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(rough, 0.03, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
      .replace('#include <normal_fragment_maps>', `
        vec3 across = dFdx(-vViewPosition), down = dFdy(-vViewPosition); float close = smoothstep(0.012, 0.002, length(fwidth(vRest)));
        float curve = length(fwidth(normal)) / max(length(across) + length(down), 1e-6);
        if (bumpy > 0.0) { float woven = weave(vRest); normal = normalize(normal - (dFdx(woven) * normalize(across) + dFdy(woven) * normalize(down)) * 0.2 * close); }
        // paint goes first where an edge is sharp
        if ((kind == ${KIND.shell} || kind == ${KIND.helmet}) && gl_FrontFacing) { float worn = smoothstep(9.0, 30.0, curve) * smoothstep(0.35, 0.7, vnoise(vRest * 90.0) + wear * 0.3) * wear; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.35, 0.37), worn * 0.8); roughnessFactor = mix(roughnessFactor, 0.55, worn); }`)
      .replace('#include <emissivemap_fragment>', `
        if (kind == ${KIND.light}) totalEmissiveRadiance += lightTint * (part == ${bone('head')} ? 0.1 + 0.16 * pulse : 0.55 + 0.75 * pulse);
        if (kind == ${KIND.visor}) {
          vec3 seen = normalize(vViewPosition), mirrored = inverseTransformDirection(reflect(-seen, normal), viewMatrix); float edge = pow(1.0 - abs(dot(seen, normal)), 3.0);
          totalEmissiveRadiance += hangar(mirrored) * tints[${KIND.visor}] * (0.5 + 0.8 * edge) * (1.0 - scratched * 0.25 * wear) * (1.0 - room);
          totalEmissiveRadiance += nextRoom(gl_FragCoord.xy / screen, lampAt) * room;
        }`)
      .replace('#include <aomap_fragment>', `
        float ao = mix(0.16, 1.0, smoothstep(0.08, 0.9, open)); if (kind == ${KIND.frame}) ao = 0.62 + 0.38 * ao; if (kind == ${KIND.visor}) ao = mix(1.0, 0.0, room);
        reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= ao * ao; reflectedLight.directDiffuse *= mix(0.5, 1.0, ao); reflectedLight.directSpecular *= mix(0.5, 1.0, ao);`)
      .replace('#include <opaque_fragment>', `
        if (xray.w > 0.0) { // where the pointer goes, the shells thin out to their outline
          float away = distance(gl_FragCoord.xy, xray.xy), hole = xray.w * (1.0 - smoothstep(xray.z * 0.7, xray.z, away));
          if (hole > 0.0) {
            float rim = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.0);
            if (rim < 0.5 * hole) discard;
            outgoingLight = mix(outgoingLight, vec3(0.16, 0.5, 1.0) * (0.5 + rim), hole * 0.85);
          }
          outgoingLight += vec3(0.16, 0.5, 1.0) * xray.w * smoothstep(xray.z * 0.03, 0.0, abs(away - xray.z)) * 0.8;
        }
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => 'robot';
}

// look: { tints: { shell: '#…', helmet: '#…' … }, atlas: a painted picture, wear: 0..1, lightTint }
export function createRobot({ look = {}, shadow = true } = {}) {
  const d = model, bones = {}, rest = {}, value = (v) => ({ value: v });
  for (const name of d.bones) {
    const bone = (bones[name] = new THREE.Bone()), own = (rest[name] = new THREE.Vector3(...d.joints[name])), over = PARENT[name];
    bone.name = name;
    bone.position.copy(over ? own.clone().sub(rest[over]) : own);
    if (over) bones[over].add(bone);
  }
  const boneAt = (name) => d.bones.indexOf(name), box = (name) => d.boxes[name], chest = box('cover'), back = box('pack');
  const u = {
    tints: value(Object.keys(KIND).map((kind) => new THREE.Color(look.tints?.[kind] || PAINT[kind]))), looks: value(FINISH.map(([rough, metal]) => new THREE.Vector2(rough, metal))), atlas: value(look.atlas || null),
    chest: value(new THREE.Vector4(chest[0][0], chest[0][1], chest[1][0] - chest[0][0], chest[1][1] - chest[0][1])), back: value(new THREE.Vector4(back[0][0], back[0][1], back[1][0] - back[0][0], back[1][1] - back[0][1])),
    xray: value(new THREE.Vector4(0, 0, 100, 0)), lightTint: value(new THREE.Color(look.lightTint || '#3aa0ff').multiplyScalar(2.2)), cut: value(new THREE.Vector3(...WINDOW.at, 0)), wear: value(look.wear ?? 0.5), pulse: value(0), room: value(0), screen: value(new THREE.Vector2(1, 1)), lampAt: value(new THREE.Vector2(0.68, 0.6)),
  };
  const material = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide });
  dress(material, u, boneAt);
  if (look.atlas) material.userData.holds = [look.atlas]; // only the shader knows of the paint, so the stop could not give it back
  const mesh = new THREE.SkinnedMesh(geometry, material), skeleton = new THREE.Skeleton(d.bones.map((name) => bones[name])), root = new THREE.Group();
  root.add(bones.root, mesh);
  root.updateMatrixWorld(true);
  skeleton.calculateInverses();
  mesh.bind(skeleton, mesh.matrixWorld);
  mesh.frustumCulled = false;
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  // something fixed to a part: give its place in the model's own measure, as the part stands at rest
  const fix = (name, thing, at = [0, 0, 0]) => { thing.position.set(...at).sub(rest[name]); bones[name].add(thing); return thing; };
  return { root, mesh, bones, rest, u, fix, boxes: d.boxes, material };
}
