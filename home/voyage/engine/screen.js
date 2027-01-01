// A film on one clean screen: no phone around it, only soft corners and a little light from the room. The still picture stands in until the film runs.
import * as THREE from 'three';

const loader = new THREE.TextureLoader();
const DARK = 0.35; // a film picture with less than this part of the still's light counts as not there yet: films open and close on black
const tiny = Object.assign(document.createElement('canvas'), { width: 8, height: 8 }).getContext('2d', { willReadFrequently: true });
const lightOf = (picture) => { tiny.drawImage(picture, 0, 0, 8, 8); return tiny.getImageData(0, 0, 8, 8).data.reduce((sum, v, i) => (i % 4 === 3 ? sum : sum + v), 0) / 192; };

// id: the film in media/, still: the picture in img/. high: how tall it is in the scene
export async function createScreen(films, id, { still = `home/img/film-${id}.jpg`, high = 2, ratio = 9 / 16, corner = 0.045, bow = 0 } = {}) {
  const poster = await loader.loadAsync(still), wide = high * ratio, value = (v) => ({ value: v });
  poster.colorSpace = THREE.SRGBColorSpace;
  poster.anisotropy = 8;
  const stillLight = lightOf(poster.image);
  let film = null, reel = null, at = -1, seen = 0;
  const u = { map: value(poster), still: value(poster), shown: value(0), size: value(new THREE.Vector2(wide, high)), corner: value(corner * high), gain: value(1), amount: value(1), edge: value(new THREE.Color('#ffffff')), edgePower: value(0.12) };
  const g = new THREE.PlaneGeometry(wide, high, bow ? 48 : 1, 1);
  if (bow) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = p.getX(i) * bow; p.setX(i, Math.sin(a) / bow); p.setZ(i, (1 - Math.cos(a)) / bow); } g.computeVertexNormals(); }
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, toneMapped: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform sampler2D map, still; uniform vec2 size; uniform float corner, gain, amount, edgePower, shown; uniform vec3 edge;
      void main() { vec2 p = abs(vUv - 0.5) * size - size * 0.5 + corner; float d = length(max(p, 0.0)) + min(max(p.x, p.y), 0.0) - corner, px = fwidth(d);
        float a = (1.0 - smoothstep(-px, px * 0.4, d)) * amount; if (a < 0.004) discard;
        vec3 c = mix(texture2D(still, vUv).rgb, texture2D(map, vUv).rgb, shown) * gain + edge * edgePower * smoothstep(-size.y * 0.006 - px, -px, d); gl_FragColor = vec4(c, a); }` }));
  return {
    mesh, u, wide, high,
    // call it each picture while the screen can be seen, so the film plays only then
    play() {
      reel = films.now(id);
      if (reel && !film) { film = new THREE.VideoTexture(reel); film.colorSpace = THREE.SRGBColorSpace; film.anisotropy = 8; }
      if (!film || !reel) { u.shown.value = 0; return; }
      u.map.value = film;
      if (reel.currentTime !== at) { at = reel.currentTime; film.needsUpdate = true; seen = lightOf(reel) > stillLight * DARK ? 1 : 0; }
      u.shown.value += (seen - u.shown.value) * 0.12;
    },
  };
}
