// The dance school: the old home page and the new one as two real weights on a balance, 4.04 MB against 0.44 MB, and behind them one screen that shows before and after.
import * as THREE from 'three';
import { HEAD, MONO, TOP, block, fineFor, matte, metal, paint, put } from './cases-kit.js';
import { damp } from '../../engine/clock.js';

const ARM = 1.55, PIVOT = 2.3, DROP = 1.05; // half the beam, how high it turns above the table, how far the pans hang under it
const SCREEN = { wide: 3.5, high: 2.19 };
const lathe = (points, steps = 64) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), steps);

// a weight with its mass cut into its side. r: radius, the height follows. fine: see paint
function weight(text, year, r, material, ink, cut, fine) {
  const g = new THREE.Group(), h = r * 1.2;
  const label = (bump) => paint(1024, 256, (x, w, hh) => {
    x.fillStyle = bump ? '#fff' : ink; x.fillRect(0, 0, w, hh);
    x.fillStyle = bump ? '#000' : cut; x.textAlign = 'center';
    for (const cx of [w * 0.25, w * 0.75]) { x.font = `800 96px ${HEAD}`; x.fontStretch = 'condensed'; x.fillText(text, cx, 146); x.font = `500 40px ${MONO}`; x.fontStretch = 'normal'; x.fillText(year, cx, 212); }
  }, { color: !bump, fine });
  const side = material.clone();
  Object.assign(side, { map: label(false), bumpMap: label(true), bumpScale: 2.5, color: new THREE.Color('#ffffff') });
  put(g, new THREE.CylinderGeometry(r * 1.004, r * 1.004, h * 0.8, 72, 1, true), side, [0, h * 0.44, 0], [0, -Math.PI / 2 + 0.35, 0]);
  put(g, lathe([[0, 0], [r * 0.96, 0], [r, r * 0.05], [r, h * 0.84], [r * 0.93, h * 0.92], [r * 0.4, h * 0.94], [r * 0.3, h * 1.0], [r * 0.22, h * 1.16], [r * 0.34, h * 1.3], [r * 0.36, h * 1.4], [r * 0.3, h * 1.48], [0, h * 1.5]]), material);
  g.userData.side = side;
  return g;
}

const SHOW = {
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `varying vec2 vUv; uniform sampler2D before, after; uniform float cut; uniform vec2 size;
    void main() { vec2 p = abs(vUv - 0.5) * size - size * 0.5 + 0.06; float d = length(max(p, 0.0)) + min(max(p.x, p.y), 0.0) - 0.06; if (d > 0.0) discard;
      vec3 c = vUv.x < cut ? texture2D(before, vUv).rgb : texture2D(after, vUv).rgb;
      c = mix(c, vec3(1.0, 0.72, 0.36), 1.0 - smoothstep(0.0, 0.004, abs(vUv.x - cut)));
      gl_FragColor = vec4(c * 0.92, 1.0); }`,
};

export async function createScale({ job, stock, small }) {
  const group = new THREE.Group(), brass = metal('#c9a14a', 0.3, 2), iron = new THREE.MeshStandardMaterial({ color: '#2b2d31', metalness: 0.85, roughness: 0.62 }), wood = matte('#4a2f1f', 0.5);
  const [heavy, light] = job.big.match(/[\d.]+/g), unit = job.big.split(' ').at(-1); // "4.04 to 0.44 MB"
  const scale = new THREE.Group();
  put(scale, block(1.7, 0.16, 0.9, 0.04), wood, [0, 0.08, 0]);
  put(scale, block(1.1, 0.012, 0.3, 0.004), brass, [0, 0.166, 0.22]);
  put(scale, lathe([[0, 0], [0.24, 0], [0.24, 0.03], [0.12, 0.09], [0.07, 0.22], [0.055, 0.7], [0.085, 0.86], [0.085, 0.92], [0.05, 1.05], [0.042, 1.9], [0.07, 2.0], [0.07, 2.06], [0.03, 2.12], [0, 2.14]]), brass, [0, 0.16, 0]);
  const beam = new THREE.Group();
  put(beam, block(ARM * 2 + 0.1, 0.07, 0.045, 0.015), brass);
  put(beam, new THREE.CylinderGeometry(0.11, 0.11, 0.07, 40), brass, [0, 0, 0], [Math.PI / 2, 0, 0]);
  put(beam, block(0.022, 0.7, 0.012, 0.004), matte('#1b1c1f', 0.4), [0, -0.38, 0.03]);
  for (const side of [-1, 1]) put(beam, new THREE.TorusGeometry(0.05, 0.012, 12, 28), brass, [side * ARM, -0.05, 0]);
  beam.position.set(0, PIVOT, 0);
  scale.add(beam);

  const dish = lathe([[0, 0.02], [0.3, 0], [0.56, 0.035], [0.62, 0.09], [0.635, 0.1], [0.62, 0.105], [0.55, 0.055], [0.3, 0.022], [0, 0.04]], 72), rod = new THREE.CylinderGeometry(0.007, 0.007, 1, 8);
  const pans = [-1, 1].map((side) => {
    const pan = new THREE.Group();
    put(pan, dish, brass, [0, -DROP, 0]);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5, rim = new THREE.Vector3(Math.cos(a) * 0.6, -DROP + 0.09, Math.sin(a) * 0.6), hang = put(pan, rod, brass, [rim.x / 2, rim.y / 2, rim.z / 2]);
      hang.scale.y = rim.length();
      hang.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), rim.clone().normalize());
    }
    scale.add(pan);
    return { pan, side };
  });
  const fine = fineFor(small), old = weight(`${heavy} ${unit}`, '2018', 0.43, iron, '#2d2f33', '#b9bcc0', fine), fresh = weight(`${light} ${unit}`, '2026', 0.43 * Math.cbrt(light / heavy), brass, '#c9a14a', '#3a2a10', fine);
  old.position.y = fresh.position.y = -DROP + 0.035;
  pans[0].pan.add(old); pans[1].pan.add(fresh);
  scale.position.set(-0.1, TOP, 0.75);
  group.add(scale);

  // the screen behind: the 2018 page on the left of the line, the page of today on the right
  const [before, after] = await Promise.all([stock.picture('home/img/buskers-old.webp', { apart: true }), stock.picture('home/img/case-buskers.webp', { apart: true })]), u = { before: { value: before }, after: { value: after }, cut: { value: 0.5 }, size: { value: new THREE.Vector2(SCREEN.wide, SCREEN.high) } };
  const screen = new THREE.Group();
  put(screen, new THREE.PlaneGeometry(SCREEN.wide, SCREEN.high), new THREE.ShaderMaterial({ uniforms: u, ...SHOW, toneMapped: false }), [0, 0, 0.036]);
  put(screen, block(SCREEN.wide + 0.1, SCREEN.high + 0.1, 0.06, 0.03), matte('#1a1b1e', 0.45));
  put(screen, block(0.16, 1.2, 0.06, 0.02), metal('#3a3d42', 0.4), [0, -SCREEN.high / 2 - 0.5, -0.05]);
  put(screen, block(1.2, 0.05, 0.7, 0.02), metal('#3a3d42', 0.4), [0, -SCREEN.high / 2 - 1.08, 0]);
  screen.position.set(1.0, TOP + 1.3 + SCREEN.high / 2, -1.7);
  screen.rotation.y = -0.12;
  group.add(screen);

  const tilt = Math.asin(Math.min(0.5, (heavy - light) / heavy * 0.27)); // the heavier side sinks, as far as the stand lets it
  let lean = tilt, push = 0;
  return {
    group, lean: 0, lighter: heavy - light,
    set(ctx, warm) {
      const { t, dt } = ctx;
      push = damp(push, ctx.ptr.sx * warm, 3, dt);
      lean = tilt + Math.sin(t * 0.7) * 0.012 + Math.sin(t * 1.13) * 0.006 - push * 0.04;
      beam.rotation.z = lean;
      for (const { pan, side } of pans) { pan.position.set(side * ARM * Math.cos(lean), PIVOT - 0.05 + side * ARM * Math.sin(lean), 0); pan.rotation.z = Math.sin(t * 0.9 + side) * 0.012; pan.rotation.x = Math.sin(t * 0.6 + side * 2) * 0.01; }
      u.cut.value = damp(u.cut.value, warm > 0.5 ? 0.5 + ctx.ptr.sx * 0.42 : 0.5 + Math.sin(t * 0.35) * 0.3, 3, dt);
      this.lean = (lean * 180) / Math.PI;
    },
  };
}
