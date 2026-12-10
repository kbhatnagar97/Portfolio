// The checkered flag that rises over the end of the journey lap, inside the 3D view: a satin cloth of 64 by 40 segments on
// a chrome pole, waving from the pole outward. It rides in front of the camera, so it passes through the view's own
// antialiasing and lighting, and fills the frame by the time the page reaches the flag. The wave and its normals are
// solved on the CPU each frame into the same buffers, so a frame allocates nothing.
import {
  CanvasTexture,
  CylinderGeometry,
  DoubleSide,
  Group,
  LinearMipmapLinearFilter,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  type PerspectiveCamera,
} from 'three';
import type { IDisposable } from '../../race/contracts';

const SEGMENTS = { x: 64, y: 40 };
const DEPTH = 2.4; // metres in front of the camera
const CELLS_ACROSS = 8;
const POLE_INSET = 0.035; // the pole's share of the frame's width in from its left edge
const COVER = { x: 0.05, y: 0.12 }; // the cloth's overhang past the frame, so a fold never shows the scene behind
const WAVE = { amp: 0.045, along: Math.PI * 2 * 2.2, down: Math.PI * 2 * 0.55, speed: 2.6, held: 0.15 };
const WHITE = '#f3efe7';
const BLACK = '#111318';

/** One period of the checker, two squares by two, at a size that stays crisp when a square fills a fifth of a desk. */
const checker = (anisotropy: number) => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = WHITE;
    ctx.fillRect(0, 0, 512, 512);
    ctx.fillStyle = BLACK;
    ctx.fillRect(256, 0, 256, 256);
    ctx.fillRect(0, 256, 256, 256);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.anisotropy = anisotropy;
  return texture;
};

export interface IFlag extends IDisposable {
  readonly root: Group;
  /** Places the flag in front of camera at rise 0 (below the frame) to 1 (filling it), waving at timeS seconds. */
  update(camera: PerspectiveCamera, rise: number, timeS: number): void;
}

export const createFlag = (anisotropy: number): IFlag => {
  const root = new Group();
  root.visible = false;
  root.renderOrder = 10;

  // the cloth in unit space: the pole edge at x 0, the free edge at x 1, the top hem at y 0 and the foot at y -1
  const geometry = new PlaneGeometry(1, 1, SEGMENTS.x, SEGMENTS.y).translate(0.5, -0.5, 0);
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const base = Float32Array.from(position.array as Float32Array);
  const map = checker(anisotropy);
  const satin = new MeshPhysicalMaterial({
    map,
    emissive: 0xffffff,
    emissiveMap: map,
    emissiveIntensity: 0.4, // the night's lights alone leave the white squares grey
    roughness: 0.5,
    sheen: 1,
    sheenRoughness: 0.35,
    sheenColor: 0xffffff,
    side: DoubleSide,
    fog: false,
  });
  const cloth = new Mesh(geometry, satin);

  const chrome = new MeshStandardMaterial({ color: 0xd9dee8, metalness: 1, roughness: 0.22, fog: false });
  const gold = new MeshStandardMaterial({ color: 0xffc21a, metalness: 1, roughness: 0.3, fog: false });
  const poleGeometry = new CylinderGeometry(1, 1, 1, 24).translate(0, -0.5, 0); // a unit pole hanging from y 0
  const tipGeometry = new SphereGeometry(1, 20, 14);
  const pole = new Mesh(poleGeometry, chrome);
  const tip = new Mesh(tipGeometry, gold);
  root.add(cloth, pole, tip);
  for (const mesh of [cloth, pole, tip]) mesh.renderOrder = 10;

  const corner = new Vector3();
  let cellsDown = 0;

  /** The cloth's fold at unit point (x, y): its depth into position, its slope into normal. */
  const wave = (timeS: number) => {
    const { amp, along, down, speed, held } = WAVE;
    const p = position.array as Float32Array;
    const n = normal.array as Float32Array;
    for (let i = 0; i < p.length; i += 3) {
      const x = base[i];
      const y = base[i + 1];
      const hold = held + (1 - held) * x; // the pole holds its edge
      const phase = along * x + down * y - speed * timeS;
      const s = Math.sin(phase) + 0.35 * Math.sin(2.1 * phase + 1.3);
      const c = Math.cos(phase) + 0.735 * Math.cos(2.1 * phase + 1.3);
      p[i + 2] = amp * hold * s;
      const dx = amp * ((1 - held) * s + hold * along * c);
      const dy = amp * hold * down * c;
      const k = 1 / Math.hypot(dx, dy, 1);
      n[i] = -dx * k;
      n[i + 1] = -dy * k;
      n[i + 2] = k;
    }
    position.needsUpdate = true;
    normal.needsUpdate = true;
  };

  return {
    root,
    update(camera, rise, timeS) {
      root.visible = rise > 0;
      if (!root.visible) return;
      // the frame's edges at the flag's depth, through the camera's own projection, view offset and zoom included
      corner.set(-1, -1, -1).applyMatrix4(camera.projectionMatrixInverse).multiplyScalar(DEPTH / -corner.z);
      const left = corner.x;
      const bottom = corner.y;
      corner.set(1, 1, -1).applyMatrix4(camera.projectionMatrixInverse).multiplyScalar(DEPTH / -corner.z);
      const width = corner.x - left;
      const height = corner.y - bottom;

      const poleX = left + width * POLE_INSET;
      const clothW = corner.x + width * COVER.x - poleX;
      const clothH = height * (1 + COVER.y);
      const eased = rise * rise * (3 - 2 * rise);
      const topY = bottom - height * 0.02 + (height * (1.02 + COVER.y * 0.25)) * eased;

      root.position.copy(camera.position);
      root.quaternion.copy(camera.quaternion);
      root.translateZ(-DEPTH);
      cloth.position.set(poleX, topY, 0);
      cloth.scale.set(clothW, clothH, clothW);
      const radius = width * 0.006;
      pole.position.set(poleX - radius, topY + radius * 6, -radius);
      pole.scale.set(radius, clothH + radius * 6 + height, radius);
      tip.position.set(poleX - radius, topY + radius * 7.5, -radius);
      tip.scale.setScalar(radius * 2.2);

      // square cells at any aspect: the repeat follows the cloth's shape
      const down = Math.max(2, Math.round((CELLS_ACROSS * clothH) / clothW));
      if (down !== cellsDown) {
        cellsDown = down;
        map.repeat.set(CELLS_ACROSS / 2, down / 2);
      }
      wave(timeS);
    },
    dispose() {
      for (const g of [geometry, poleGeometry, tipGeometry]) g.dispose();
      for (const m of [satin, chrome, gold]) m.dispose();
      map.dispose();
    },
  };
};
