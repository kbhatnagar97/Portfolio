// The astronaut who leads the way. Suit model: NASA (see README). The bones, the poses, the cloth and the gold are ours.
import * as THREE from 'three';
import { shapes, unfold } from '../../lib/packed.js';
import { clamp, createSpring, damp, drift, smooth } from '../engine/clock.js';

const PARENT = { hips: null, chest: 'hips', head: 'chest', armL: 'chest', foreL: 'armL', handL: 'foreL', armR: 'chest', foreR: 'armR', handR: 'foreR', legL: 'hips', shinL: 'legL', footL: 'shinL', legR: 'hips', shinR: 'legR', footR: 'shinR' };
// degrees around x (forward is minus for arms and legs), y and z, for his left side unless both are given. NASA's own pose, hands out in front, is all zeros
const POSES = {
  float: { chest: [4, 0, 0], armL: [14, 6, 22], armR: [8, -4, -16], foreL: [-10, 0, 10], foreR: [-24, 0, -6], legL: [-16, 0, 6], legR: [6, 0, -7], shinL: [34, 0, 0], shinR: [18, 0, 0], footL: [22, 0, 0], footR: [26, 0, 0], head: [-4, 0, 0] },
  fly: { chest: [-8, 0, 0], armL: [52, 0, 14], armR: [52, 0, -14], foreL: [40, 0, 0], foreR: [40, 0, 0], legL: [14, 0, 4], legR: [20, 0, -4], shinL: [8, 0, 0], shinR: [22, 0, 0], footL: [44, 0, 0], footR: [44, 0, 0], head: [-34, 0, 0] },
  dive: { chest: [-6, 0, 0], armL: [-112, 0, 10], armR: [-112, 0, -10], foreL: [34, 0, 0], foreR: [34, 0, 0], legL: [16, 0, 4], legR: [16, 0, -4], shinL: [6, 0, 0], shinR: [12, 0, 0], footL: [46, 0, 0], footR: [46, 0, 0], head: [-30, 0, 0] },
  chase: { chest: [-6, -10, 0], armL: [50, 0, 16], armR: [-150, 6, -4], foreL: [36, 0, 0], foreR: [52, 0, 0], legL: [18, 0, 5], legR: [4, 0, -4], shinL: [10, 0, 0], shinR: [34, 0, 0], footL: [46, 0, 0], footR: [40, 0, 0], head: [-34, 4, 0] },
  reach: { chest: [2, -14, 0], armL: [20, 0, 18], armR: [-62, 10, -8], foreL: [-14, 0, 0], foreR: [44, 0, 0], legL: [-10, 0, 5], legR: [14, 0, -6], shinL: [30, 0, 0], shinR: [26, 0, 0], footL: [24, 0, 0], footR: [28, 0, 0], head: [-6, 10, 0] },
  tumble: { chest: [20, 14, 8], armL: [-30, 0, 48], armR: [24, 0, -52], foreL: [-30, 0, 0], foreR: [-36, 0, 0], legL: [-58, 0, 12], legR: [-26, 0, -14], shinL: [64, 0, 0], shinR: [50, 0, 0], footL: [16, 0, 0], footR: [20, 0, 0], head: [14, -12, 0] },
  stand: { chest: [6, 0, 0], armL: [24, 0, -10], armR: [24, 0, 10], foreL: [26, 0, 0], foreR: [26, 0, 0], legL: [16, 0, 0], legR: [16, 0, 0], shinL: [-14, 0, 0], shinR: [-14, 0, 0], head: [2, 0, 0] },
  sit: { chest: [10, 0, 0], armL: [4, 0, 0], armR: [4, 0, 0], legL: [-62, 0, 8], legR: [-62, 0, -8], shinL: [66, 0, 0], shinR: [66, 0, 0], head: [2, 0, 0] },
  wave: { chest: [2, 8, 0], armL: [20, 0, 6], armR: [-70, 0, -46], foreL: [18, 0, 0], foreR: [-52, 0, 0], legL: [10, 0, 4], legR: [2, 0, -4], shinL: [6, 0, 0], shinR: [16, 0, 0], footL: [20, 0, 0], footR: [20, 0, 0], head: [0, -8, 6] },
};
const SKINS = [ // cloth, hard shell, metal, stripe, visor (visor is a mesh of its own)
  { color: '#ece8df', rough: 0.86, metal: 0 }, { color: '#f7f5f0', rough: 0.36, metal: 0 }, { color: '#8b929b', rough: 0.3, metal: 0.95 }, { color: '#e0a33e', rough: 0.4, metal: 0.55 },
];

// His shapes are asked for at once, and one lost answer is forgiven. Nobody can be built before suitArrived() is done
const asked = shapes('suit').catch(() => shapes('suit'));
asked.catch(() => {}); // whoever waits for him hears it
let data = null;
export const suitArrived = async () => { data = await asked; };

// His corners as the chip wants them: where each is, which way it faces, its color and finish, and the two bones that hold it
function corners() {
  const n = data.corners, position = new Float32Array(n * 3), color = new Float32Array(n * 3), finish = new Float32Array(n * 3), bones = new Uint16Array(n * 4), shares = new Float32Array(n * 4);
  const tints = SKINS.map((skin) => new THREE.Color(skin.color));
  for (let i = 0; i < n; i++) {
    const kind = Math.min(3, data.kind[i]), skin = SKINS[kind], tint = tints[kind], share = data.share[i] / 255;
    for (let k = 0; k < 3; k++) position[i * 3 + k] = (data.position[i * 3 + k] / 65535) * data.size + data.low[k];
    color[i * 3] = tint.r; color[i * 3 + 1] = tint.g; color[i * 3 + 2] = tint.b;
    finish[i * 3] = skin.rough; finish[i * 3 + 1] = skin.metal; finish[i * 3 + 2] = data.light[i] / 255;
    bones[i * 4] = data.bones2[i * 2]; bones[i * 4 + 1] = data.bones2[i * 2 + 1];
    shares[i * 4] = 1 - share; shares[i * 4 + 1] = share;
  }
  const lists = { position: [position, 3], normal: [unfold(data.turn, new Float32Array(n * 3)), 3], color: [color, 3], finish: [finish, 3], skinIndex: [bones, 4], skinWeight: [shares, 4] };
  return Object.entries(lists).map(([name, [list, wide]]) => [name, new THREE.BufferAttribute(list, wide)]);
}

// the triangles of the visor, or of everything else
function triangles(visor) {
  const all = data.index, some = new Uint16Array(all.length);
  let n = 0;
  for (let f = 0; f < all.length; f += 3) if ((data.kind[all[f]] === 4) === visor) { some[n++] = all[f]; some[n++] = all[f + 1]; some[n++] = all[f + 2]; }
  return new THREE.BufferAttribute(some.slice(0, n), 1);
}

// Body and visor are two sets of triangles over the same corners. Both last as long as the page, so they can share the lists
function shapesOf() {
  const lists = corners();
  return [false, true].map((visor) => {
    const g = new THREE.BufferGeometry();
    for (const [name, list] of lists) g.setAttribute(name, list);
    return g.setIndex(triangles(visor));
  });
}

// woven cloth and folds up close, darkness in the folds, and the spark's gold on whatever faces it
const dress = (material, u) => {
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 finish; varying vec3 vFinish, vRest, vWorld;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish = finish; vRest = position;').replace('#include <project_vertex>', '#include <project_vertex>\nvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vFinish, vRest, vWorld; uniform vec3 spark, sparkTint, rimTint; uniform float sparkPower, cloth;
        float weave(vec3 p) { vec3 q = p * 620.0; return (sin(q.x + q.z) * sin(q.y)) * 0.5 + sin(p.y * 61.0 + sin(p.x * 23.0) * 2.0 + sin(p.z * 31.0)) * 0.55; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vFinish.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFinish.y;')
      .replace('#include <normal_fragment_maps>', `
        float woven = step(0.7, vFinish.x) * cloth, bump = weave(vRest); vec3 across = dFdx(-vViewPosition), down = dFdy(-vViewPosition);
        float close = smoothstep(0.012, 0.002, length(fwidth(vRest)));
        normal = normalize(normal - (dFdx(bump) * normalize(across) + dFdy(bump) * normalize(down)) * 0.16 * woven * close);`)
      .replace('#include <aomap_fragment>', `
        float open = vFinish.z; float ao = mix(0.22, 1.0, smoothstep(0.12, 0.92, open)); reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= ao * ao; reflectedLight.directDiffuse *= mix(0.55, 1.0, ao);
        vec3 to = spark - vWorld; float near = length(to); vec3 toView = normalize((viewMatrix * vec4(to, 0.0)).xyz);
        reflectedLight.directDiffuse += diffuseColor.rgb * sparkTint * sparkPower * max(0.0, dot(normal, toView) * 0.8 + 0.2) / (0.35 + near * near) * ao;
        reflectedLight.directDiffuse += rimTint * pow(1.0 - max(0.0, dot(normal, normalize(vViewPosition))), 3.0) * ao;`);
  };
  material.customProgramCacheKey = () => 'suit';
};

// the gold visor mirrors a small sky of its own: the colors around him, the hole behind us, the spark
const VISOR = {
  vertexShader: `#include <common>
    #include <skinning_pars_vertex>
    varying vec3 vN, vW; void main() { vec3 transformed = position; vec3 objectNormal = normal;
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <skinning_vertex>
    vN = normalize(mat3(modelMatrix) * objectNormal); vec4 w = modelMatrix * vec4(transformed, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: `precision highp float; varying vec3 vN, vW; uniform vec3 top, low, up, spark, sparkTint, hole, sun, sunTint; uniform float sparkPower, holePower, time, gain;
    float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
    void main() {
      vec3 n = normalize(vN), to = normalize(cameraPosition - vW); if (dot(n, to) < 0.0) n = -n; vec3 r = reflect(-to, n); float face = max(0.0, dot(n, to));
      vec3 c = mix(low, top, smoothstep(-0.5, 0.7, dot(r, up))) * 1.5 + 0.018;
      c += sunTint * (pow(max(0.0, dot(r, sun)), 90.0) * 6.0 + pow(max(0.0, dot(r, sun)), 8.0) * 0.5);
      vec3 s = normalize(spark - vW); c += sparkTint * sparkPower * (pow(max(0.0, dot(r, s)), 900.0) * 30.0 + pow(max(0.0, dot(r, s)), 60.0) * 0.8);
      if (holePower > 0.0) { // the black hole, small and upside down in the glass
        vec3 h = normalize(hole - vW), a = normalize(cross(h, vec3(0.05, 1.0, 0.0))), b = cross(a, h); vec2 p = vec2(dot(r, a), dot(r, b)) / max(0.15, dot(r, h)) * 3.2; float d = length(p), front = step(0.0, dot(r, h));
        float swirl = 0.7 + 0.3 * sin(atan(p.y, p.x) * 9.0 - time * 1.6 + d * 20.0), disc = exp(-pow(p.y * 7.0, 2.0)) * smoothstep(1.5, 0.35, abs(p.x)) + exp(-pow((d - 0.42) * 16.0, 2.0)) * 0.9;
        c = mix(c, vec3(0.0), front * holePower * smoothstep(0.42, 0.36, d) * 0.9); c += front * holePower * vec3(1.0, 0.52, 0.18) * disc * swirl * 1.9 * smoothstep(0.30, 0.36, max(d, abs(p.x) * 0.9));
      }
      vec3 cell = floor(r * 60.0); c += step(0.985, hash(cell)) * vec3(0.7, 0.8, 1.0) * exp(-dot(fract(r * 60.0) - 0.5, fract(r * 60.0) - 0.5) * 30.0) * 1.2;
      vec3 gold = mix(vec3(1.0, 0.72, 0.34), vec3(1.0, 0.93, 0.82), pow(1.0 - face, 4.0));
      gl_FragColor = vec4(c * gold * gain * (0.75 + 0.6 * pow(1.0 - face, 3.0)) + vec3(0.03, 0.018, 0.006), 1.0);
    }`,
};

const patchPicture = (paint, w = 512, h = 512) => {
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  paint(canvas.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};
// a piece of cloth sewn on: a sheet bent around the limb
const sewn = (map, w, h, radius) => {
  const g = new THREE.PlaneGeometry(w, h, 12, 4), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const a = p.getX(i) / radius; p.setXYZ(i, Math.sin(a) * radius, p.getY(i), (Math.cos(a) - 1) * radius); }
  g.computeVertexNormals();
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 }));
};

export function createSuit({ lamps }) {
  const root = new THREE.Group(), lean = new THREE.Group(), bones = {}, value = (v) => ({ value: v });
  const u = { spark: value(new THREE.Vector3(0, 0, 50)), sparkTint: value(new THREE.Color('#ffb648')), sparkPower: value(0), rimTint: value(new THREE.Color(0, 0, 0)), cloth: value(1) };
  const v = { ...u, top: value(new THREE.Color()), low: value(new THREE.Color()), up: value(new THREE.Vector3(0, 1, 0)), hole: value(new THREE.Vector3()), holePower: value(0), sun: value(new THREE.Vector3(0, 1, 0)), sunTint: value(new THREE.Color(1, 1, 1)), time: value(0), gain: value(1) };

  for (const name of data.bones) {
    const bone = (bones[name] = new THREE.Bone()), own = new THREE.Vector3(...data.joints[name]), over = PARENT[name];
    bone.position.copy(over ? own.clone().sub(new THREE.Vector3(...data.joints[over])) : own);
    if (over) bones[over].add(bone);
  }
  const cloth = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.8, sheen: 0.25, sheenRoughness: 0.6, sheenColor: new THREE.Color('#cfd8ff') }), [whole, glass] = shapesOf();
  const body = new THREE.SkinnedMesh(whole, cloth), visor = new THREE.SkinnedMesh(glass, new THREE.ShaderMaterial({ ...VISOR, uniforms: v }));
  dress(cloth, u);
  const skeleton = new THREE.Skeleton(data.bones.map((name) => bones[name]));
  lean.add(bones.hips, body, visor);
  lean.position.y = -1.05; // he turns around his middle
  root.add(new THREE.Group().add(lean));
  root.updateMatrixWorld(true);
  skeleton.calculateInverses();
  for (const mesh of [body, visor]) { mesh.bind(skeleton, mesh.matrixWorld); mesh.frustumCulled = false; }

  // ---- what makes the suit his: the orbit on one shoulder, his name on the chest, one lamp for every app ----
  const on = (bone, mesh, [x, y, z], turn = [0, 0, 0]) => { mesh.position.set(x, y, z).sub(new THREE.Vector3(...data.joints[bone])); mesh.rotation.set(...turn); bones[bone].add(mesh); return mesh; };
  const orbit = patchPicture((x, w) => {
    x.fillStyle = '#10131c'; x.beginPath(); x.arc(w / 2, w / 2, w * 0.48, 0, 7); x.fill();
    x.lineWidth = w * 0.035; x.strokeStyle = '#e0a33e'; x.stroke();
    x.save(); x.translate(w / 2, w / 2); x.rotate(-0.5); x.lineWidth = w * 0.04; x.beginPath(); x.ellipse(0, 0, w * 0.33, w * 0.13, 0, 0, 7); x.stroke(); x.restore();
    x.fillStyle = '#f4f1ea'; x.beginPath(); x.arc(w / 2, w / 2, w * 0.12, 0, 7); x.fill();
    x.fillStyle = '#e0a33e'; x.beginPath(); x.arc(w * 0.76, w * 0.31, w * 0.045, 0, 7); x.fill();
  });
  const name = patchPicture((x, w, h) => {
    x.fillStyle = '#10131c'; x.beginPath(); x.roundRect(4, 4, w - 8, h - 8, 18); x.fill();
    x.lineWidth = 6; x.strokeStyle = '#e0a33e'; x.stroke();
    x.fillStyle = '#f4f1ea'; x.font = `700 ${h * 0.5}px Archivo, system-ui, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('KSHITIJ', w / 2, h * 0.54, w * 0.86);
  }, 512, 128);
  on('chest', sewn(name, 0.15, 0.038, 0.5), [0.002, 1.575, 0.158], [-0.42, 0, 0]);
  on('armL', sewn(orbit, 0.105, 0.105, 0.09), [0.375, 1.455, -0.005], [0, 1.15, 0.62]);
  on('armR', sewn(orbit, 0.105, 0.105, 0.09), [-0.375, 1.455, -0.005], [0, -1.15, -0.62]);
  // his pack, which is what you follow
  const pack = patchPicture((x, w, h) => {
    x.strokeStyle = 'rgba(20,22,30,0.34)'; x.lineWidth = 3;
    x.beginPath(); x.roundRect(26, 26, w - 52, h - 52, 60); x.stroke();
    for (const y of [0.13, 0.66]) { x.beginPath(); x.moveTo(26, h * y); x.lineTo(w - 26, h * y); x.stroke(); }
    x.beginPath(); x.moveTo(w / 2, h * 0.66); x.lineTo(w / 2, h - 26); x.stroke();
    x.fillStyle = 'rgba(20,22,30,0.5)'; for (const px of [0.09, 0.91]) for (const y of [0.075, 0.2, 0.6, 0.73, 0.93]) { x.beginPath(); x.arc(w * px, h * y, 5, 0, 7); x.fill(); }
    for (let i = 0; i < 7; i++) { x.fillRect(w * 0.14, h * (0.74 + i * 0.026), w * 0.27, 6); }
    x.fillStyle = '#e0a33e'; x.fillRect(w * 0.59, h * 0.74, w * 0.27, 12);
    x.fillStyle = '#10131c'; x.font = `800 ${w * 0.085}px Archivo, system-ui, sans-serif`; x.textAlign = 'left'; x.fillText('ORBIT', w * 0.59, h * 0.82); x.font = `500 ${w * 0.036}px "JetBrains Mono", monospace`; x.fillText('8 apps aboard', w * 0.59, h * 0.85);
  }, 768, 1152);
  const flat = (map, w, h, rough = 0.7) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, transparent: true, roughness: rough, polygonOffset: true, polygonOffsetFactor: -2 }));
  const BACK = -0.4295;
  on('chest', flat(pack, 0.5, 0.76), [0, 1.545, BACK], [0, Math.PI, 0]);
  on('chest', flat(orbit, 0.27, 0.27), [0, 1.63, BACK - 0.002], [0, Math.PI, 0]);
  const lit = [0, 1].flatMap((behind) => lamps.map((color, i) => {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(color) }));
    lamp.userData.tint = new THREE.Color(color);
    lamp.userData.order = i;
    return on('chest', lamp, behind ? [0.14 - i * 0.04, 1.925, BACK] : [-0.1225 + i * 0.035, 1.462, 0.196]);
  }));
  const beams = [-1, 1].map((s) => on('head', new THREE.Mesh(new THREE.SphereGeometry(0.016, 20, 14), new THREE.MeshBasicMaterial({ color: '#fff3d8' })), [s * 0.191, 1.915, 0.075]));

  // ---- acting ----
  const sway = createSpring({ size: 6, hertz: 0.7, damping: 0.32, eager: 0.4 }), last = new THREE.Vector3(), speed = new THREE.Vector3(), turned = new THREE.Quaternion(), look = [0, 0], local = new THREE.Vector3(), e = new THREE.Euler();
  const angle = (pose, bone) => POSES[pose]?.[bone] || [0, 0, 0];
  let known = false;

  return {
    root, body, visor, bones, u, v, lit, beams, skeleton, poses: Object.keys(POSES),
    // state: at, turn (a quaternion), size, pose [from, to, how far], glance: a place he looks at. lamps: how many are lit
    set(ctx, { at, turn, size, pose, glance, lampsOn = 0, life = 1 }) {
      root.visible = size > 0.0005;
      if (!root.visible) { known = false; return; }
      root.position.copy(at);
      root.quaternion.copy(turn);
      root.scale.setScalar(size);
      // loose parts trail behind the way he moves
      if (!known) { last.copy(at); known = true; }
      if (ctx.dt > 0) speed.copy(at).sub(last).divideScalar(Math.max(ctx.dt, 0.008) * size).clampLength(0, 14);
      last.copy(at);
      local.copy(speed).applyQuaternion(turned.copy(turn).invert());
      const [sx, sy, sz] = sway.step([local.x, local.y, local.z, 0, 0, 0], ctx.dt), [from, to, k] = pose, s = smooth(clamp(k)), t = ctx.t;
      for (const bone of data.bones) {
        const a = angle(from, bone), b = angle(to, bone), seed = bone.length + bone.charCodeAt(3) * 0.37 + (bone.endsWith('L') ? 5 : 0), limb = bone !== 'hips' && bone !== 'chest';
        const breath = life * (limb ? 5.5 : 1.6), lag = limb ? 1 : 0.25, side = bone.endsWith('L') ? 1 : bone.endsWith('R') ? -1 : 0;
        const x = a[0] + (b[0] - a[0]) * s + drift(t * 0.9, seed) * breath + clamp((sz * 3.2 + sy * 1.1) * lag, -26, 26), y = a[1] + (b[1] - a[1]) * s + drift(t * 0.7, seed + 9) * breath * 0.6, z = a[2] + (b[2] - a[2]) * s + drift(t * 0.8, seed + 4) * breath * 0.7 - clamp(sx * 3 * lag, -20, 20) + side * clamp(sy * -2 * lag, -14, 14);
        bones[bone].quaternion.setFromEuler(e.set(x * 0.01745, y * 0.01745, z * 0.01745));
      }
      if (glance) {
        local.copy(glance).sub(at).applyQuaternion(turned).normalize();
        const seen = local.z > -0.35, yaw = seen ? clamp(Math.atan2(local.x, local.z), -0.85, 0.85) : 0, pitch = seen ? clamp(-Math.asin(clamp(local.y, -1, 1)), -0.6, 0.5) : 0;
        look[0] = damp(look[0], yaw, 2.6, ctx.dt);
        look[1] = damp(look[1], pitch, 2.6, ctx.dt);
        bones.head.quaternion.multiply(turned.setFromEuler(e.set(look[1] * 0.7, look[0] * 0.8, 0)));
      }
      lean.parent.position.set(drift(t * 0.5, 1) * 0.03 * life, drift(t * 0.45, 2) * 0.045 * life, 0);
      lean.parent.rotation.set(drift(t * 0.3, 3) * 0.05 * life, drift(t * 0.26, 4) * 0.06 * life, drift(t * 0.33, 5) * 0.05 * life);
      v.time.value = t;
      lit.forEach((lamp) => { const i = lamp.userData.order, power = i < lampsOn ? 2.2 + 0.7 * Math.sin(t * 2.2 + i) : 0.1; lamp.material.color.copy(lamp.userData.tint).multiplyScalar(power); });
    },
  };
}
