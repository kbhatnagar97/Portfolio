// Giant letters that stand in the scene, so things can pass in front of them and the lens can blur them.
import * as THREE from 'three';
import { painted } from '../../lib/painted.js';

const MOST = 4096; // wider pictures than this do not fit on every graphics chip
const PAD = 0.12;

const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d'); // only for measuring

// text: one line. high: how tall the letters are, in the scene's own measure. stretch: condensed, normal or expanded. sharp: dots for the height of a line
export function createLettering(text, { high = 1, color = '#ffffff', font = 'Archivo', weight = 800, stretch = 'normal', style = '', tracking = -0.035, sharp = 640, outline = 0, depthWrite = false } = {}) {
  const set = (x, size) => { x.font = `${style} ${weight} ${size}px ${font}`; x.fontStretch = stretch; x.letterSpacing = `${tracking * size}px`; };
  set(pen, 200);
  const per = pen.measureText(text).width / 200, size = Math.min(sharp, (MOST - 8) / (per + PAD * 2)), w = Math.ceil((per + PAD * 2) * size), h = Math.ceil(size * 1.24);
  // white on black: how much of a dot is inked is then one number, and the picture takes a quarter of the memory of one with four numbers a dot
  const map = painted(w, h, (x) => {
    set(x, size);
    x.textBaseline = 'alphabetic';
    x.fillStyle = '#000';
    x.fillRect(0, 0, w, h);
    x.fillStyle = x.strokeStyle = '#fff';
    if (outline) { x.lineJoin = 'round'; x.lineWidth = outline * size; x.strokeText(text, PAD * size, size * 0.94); } else x.fillText(text, PAD * size, size * 0.94);
  }, { color: false });
  map.format = THREE.RedFormat;
  const cap = 0.7, wide = (w / size / cap) * high, tall = (h / size / cap) * high, value = (v) => ({ value: v });
  const u = { map: value(map), tint: value(new THREE.Color(color)), amount: value(1), wipe: value(1) };
  // wipe: 0 to 1 uncovers it from the left
  const material = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite, toneMapped: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vUv; uniform sampler2D map; uniform vec3 tint; uniform float amount, wipe; void main() { float a = texture2D(map, vUv).r * amount * (wipe >= 1.0 ? 1.0 : smoothstep(wipe + 0.02, wipe - 0.02, vUv.x * 1.04)); if (a < 0.004) discard; gl_FragColor = vec4(tint, a); }' });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wide, tall), material);
  mesh.geometry.translate(0, (0.94 - 0.62 - cap / 2) * (high / cap), 0); // the middle of a capital letter sits at the middle of the scene's own point
  return { mesh, u, wide: wide - (PAD * 2 * high) / cap, high };
}
