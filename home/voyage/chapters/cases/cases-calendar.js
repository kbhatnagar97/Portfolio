// The counsellor: a wall calendar of August 2026. Monday the 3rd was the first commit, Friday the 7th her own calendar was on the page. That day is lit, and any day lights under the pointer.
import * as THREE from 'three';
import { HEAD, MONO, TOP, VOICE, block, fineFor, matte, metal, paint, paper, put } from './cases-kit.js';
import { createScreen } from '../../engine/screen.js';

const WIDE = 3.5, HIGH = 3.1, PX = 2048, PY = Math.round((PX * HIGH) / WIDE);
const GRID = { x: 44, y: 650, w: 280, h: 190 }, FIRST = 5, DAYS = 31; // August 2026 starts on a Saturday, the sixth column of a week that begins on Monday
const FROM = 3, TO = 7; // 3 to 7 Aug 2026: first commit to the commit that put her calendar on the page
const ROSE = '#a8324a', INK = '#2a2420';
const FILM = 'site-therapy-site', FILM_FROM = 0.5;
const cellOf = (day) => { const i = day - 1 + FIRST; return [i % 7, Math.floor(i / 7)]; };

const page = (job, small) => paint(PX, PY, (x) => {
  x.fillStyle = '#fbf7ef'; x.fillRect(0, 0, PX, PY);
  x.fillStyle = ROSE; x.font = `800 440px ${HEAD}`; x.fontStretch = 'condensed'; x.letterSpacing = '-12px';
  x.fillText(job.big, 60, 500);
  x.fontStretch = 'normal'; x.letterSpacing = '0px'; x.fillStyle = INK;
  x.font = `italic 400 84px ${VOICE}`; x.textAlign = 'right';
  x.fillText('August 2026', PX - 70, 330);
  x.font = `400 46px ${HEAD}`;
  x.fillText(job.of, PX - 70, 410);
  x.fillText(job.kind, PX - 70, 474);
  x.textAlign = 'left'; x.font = `500 30px ${MONO}`; x.letterSpacing = '4px';
  ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].forEach((name, i) => x.fillText(name, GRID.x + i * GRID.w + 22, GRID.y - 26));
  x.letterSpacing = '0px'; x.strokeStyle = 'rgba(42, 36, 32, 0.5)'; x.lineWidth = 2.5;
  for (let r = 0; r <= 6; r++) { x.beginPath(); x.moveTo(GRID.x, GRID.y + r * GRID.h); x.lineTo(GRID.x + 7 * GRID.w, GRID.y + r * GRID.h); x.stroke(); }
  for (let c = 0; c <= 7; c++) { x.beginPath(); x.moveTo(GRID.x + c * GRID.w, GRID.y); x.lineTo(GRID.x + c * GRID.w, GRID.y + 6 * GRID.h); x.stroke(); }
  for (let day = 1; day <= DAYS; day++) {
    const [c, r] = cellOf(day), mine = day >= FROM && day <= TO;
    x.fillStyle = mine ? ROSE : c > 4 ? 'rgba(42, 36, 32, 0.45)' : INK;
    x.font = `${mine ? 800 : 600} 76px ${HEAD}`;
    x.fillText(String(day), GRID.x + c * GRID.w + 20, GRID.y + r * GRID.h + 84);
  }
  // the four days, drawn in by hand
  const [c0, r0] = cellOf(FROM), [c1] = cellOf(TO), y = GRID.y + r0 * GRID.h + 150;
  x.strokeStyle = x.fillStyle = ROSE; x.lineWidth = 7; x.lineCap = 'round';
  x.beginPath(); x.moveTo(GRID.x + c0 * GRID.w + 150, y - 12); x.bezierCurveTo(GRID.x + (c0 + 1.5) * GRID.w, y + 16, GRID.x + (c1 - 0.6) * GRID.w, y - 22, GRID.x + c1 * GRID.w + 26, y - 6); x.stroke();
  x.beginPath(); x.moveTo(GRID.x + c1 * GRID.w + 26, y - 6); x.lineTo(GRID.x + c1 * GRID.w - 4, y - 28); x.moveTo(GRID.x + c1 * GRID.w + 26, y - 6); x.lineTo(GRID.x + c1 * GRID.w - 8, y + 16); x.stroke();
  x.font = `italic 400 40px ${VOICE}`;
  x.fillText('first commit', GRID.x + c0 * GRID.w + 20, y + 28);
  x.fillText('she can be booked', GRID.x + c1 * GRID.w + 16, y + 28);
}, { fine: fineFor(small) });

export async function createCalendar({ job, films, small }) {
  const group = new THREE.Group(), leaf = new THREE.Group(), value = (v) => ({ value: v }), u = { lit: value(new THREE.Vector4()), glow: value(1) };
  const front = paper(page(job, small), { roughness: 0.86 });
  front.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 lit; uniform float glow;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n vec2 within = step(lit.xy, vMapUv) * step(vMapUv, lit.zw); float lamp = within.x * within.y * glow; diffuseColor.rgb *= mix(vec3(1.0), vec3(1.0, 0.8, 0.58), lamp);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.7, 0.42) * lamp * 1.1;');
  };
  const side = matte('#efe8da', 0.9);
  put(leaf, block(WIDE, HIGH, 0.11, 0.012), [side, side, side, side, front, side], [0, HIGH / 2, 0]);
  const rings = new THREE.InstancedMesh(new THREE.TorusGeometry(0.075, 0.011, 10, 28), metal('#b9bcc0', 0.28), 24), m = new THREE.Matrix4();
  for (let i = 0; i < 24; i++) rings.setMatrixAt(i, m.makeRotationY(Math.PI / 2).setPosition((i - 11.5) * 0.14, HIGH + 0.012, 0));
  leaf.add(rings);
  put(leaf, block(WIDE + 0.1, 0.07, 0.16, 0.02), matte('#2a2420', 0.5), [0, HIGH + 0.06, -0.02]);
  leaf.position.set(-0.75, TOP + 0.02, 0.45);
  leaf.rotation.set(-0.2, 0.1, 0);
  group.add(leaf);
  put(group, block(0.08, HIGH * 0.98, 0.08, 0.02), matte('#2a2420', 0.5), [-0.75, TOP + HIGH * 0.46, -0.62], [0.32, 0.1, 0]);

  // her site, playing on one clean screen
  const film = await createScreen(films, FILM, { still: 'home/img/site-therapy-site.webp', high: 1.75, ratio: 1.6, corner: 0.03 }), stand = new THREE.Group();
  film.mesh.position.z = 0.036;
  stand.add(film.mesh);
  put(stand, block(film.wide + 0.1, film.high + 0.1, 0.06, 0.03), matte('#1a1b1e', 0.45));
  put(stand, block(0.14, 0.9, 0.06, 0.02), metal('#3a3d42', 0.4), [0, -film.high / 2 - 0.4, -0.05]);
  put(stand, block(1.0, 0.05, 0.6, 0.02), metal('#3a3d42', 0.4), [0, -film.high / 2 - 0.83, 0]);
  stand.position.set(1.75, TOP + 0.86 + film.high / 2, -1.1);
  stand.rotation.y = -0.3;
  group.add(stand);

  const spot = new THREE.Vector3(), origin = new THREE.Vector3(), face = new THREE.Vector3(), back = new THREE.Matrix4(), now = new THREE.Vector4(), goal = new THREE.Vector4();
  const frame = (day, out) => { const [c, r] = cellOf(day), x0 = (GRID.x + c * GRID.w) / PX, y1 = 1 - (GRID.y + r * GRID.h) / PY; return out.set(x0, y1 - GRID.h / PY, x0 + GRID.w / PX, y1); };
  frame(TO, now);
  return {
    group, day: TO,
    set(ctx, warm, near) {
      leaf.updateWorldMatrix(true, false);
      let day = TO;
      const hit = warm > 0.5 && near && ctx.ptr.on(origin.set(0, HIGH / 2, 0.056).applyMatrix4(leaf.matrixWorld), ctx.camera, spot, face.set(0, 0, 1).transformDirection(leaf.matrixWorld));
      if (hit) {
        spot.applyMatrix4(back.copy(leaf.matrixWorld).invert());
        const c = Math.floor(((spot.x / WIDE + 0.5) * PX - GRID.x) / GRID.w), r = Math.floor(((1 - spot.y / HIGH) * PY - GRID.y) / GRID.h), found = r * 7 + c - FIRST + 1;
        if (c >= 0 && c < 7 && found >= 1 && found <= DAYS) day = found;
      }
      this.day = day;
      frame(day, goal);
      const k = 1 - Math.exp(-ctx.dt * 9);
      now.lerp(goal, ctx.calm ? 1 : k);
      u.lit.value.copy(now);
      u.glow.value = 0.82 + 0.18 * Math.sin(ctx.t * 1.6);
      // the film's first pictures are dark, so the still stays until it runs
      if (near && films.now(FILM)?.currentTime > FILM_FROM) film.play();
    },
  };
}
