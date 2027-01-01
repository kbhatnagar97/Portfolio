// What Mitthu stands on: a round lacquered plinth with a brass line set into it. He is painted apart from the scene and cannot throw a real shadow, so the plinth carries a soft one for him.
import * as THREE from 'three';

const RADIUS = 1.62, THICK = 0.24;

// a soft round dark, strongest under his feet
function shade() {
  const size = 256, canvas = Object.assign(document.createElement('canvas'), { width: size, height: size }), x = canvas.getContext('2d'), fall = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  fall.addColorStop(0, 'rgba(255,255,255,0.9)');
  fall.addColorStop(0.45, 'rgba(255,255,255,0.5)');
  fall.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = fall;
  x.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

// top: the height of the face he stands on
export function createPerch({ top }) {
  const g = new THREE.Group(), edge = 0.05, outline = [[0, 0], [RADIUS - edge, 0]];
  for (let i = 1; i <= 8; i++) { const a = (i / 8) * Math.PI * 0.5; outline.push([RADIUS - edge + Math.sin(a) * edge, -edge + Math.cos(a) * edge]); }
  outline.push([RADIUS, -THICK + edge]);
  for (let i = 1; i <= 8; i++) { const a = (i / 8) * Math.PI * 0.5; outline.push([RADIUS - edge + Math.cos(a) * edge, -THICK + edge - Math.sin(a) * edge]); }
  outline.push([RADIUS * 0.55, -THICK], [RADIUS * 0.5, -THICK - 0.1], [0, -THICK - 0.1]);
  const lacquer = new THREE.MeshPhysicalMaterial({ color: '#9c1058', roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08 }), brass = new THREE.MeshStandardMaterial({ color: '#e8b65a', metalness: 1, roughness: 0.24 });
  const body = new THREE.Mesh(new THREE.LatheGeometry(outline.map(([x, y]) => new THREE.Vector2(x, y)), 128), lacquer);
  const line = new THREE.Mesh(new THREE.TorusGeometry(RADIUS - 0.2, 0.014, 10, 160).rotateX(Math.PI / 2), brass), band = new THREE.Mesh(new THREE.TorusGeometry(RADIUS + 0.004, 0.02, 10, 160).rotateX(Math.PI / 2), brass);
  line.position.y = 0.004;
  band.position.y = -THICK / 2;
  const dark = new THREE.Mesh(new THREE.CircleGeometry(1.35, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#3d041f', alphaMap: shade(), transparent: true, depthWrite: false, toneMapped: false }));
  dark.position.y = 0.006;
  g.add(body, line, band, dark);
  g.position.y = top;
  return {
    g,
    // the dark under him lets go when he is in the air
    set(c, ctx, { air }) { dark.material.opacity = 0.75 * (1 - air); },
  };
}
