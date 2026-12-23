// Rain round the camera: one box of streaks that wraps as the camera drives through it. Each streak is drawn along the
// way it moves against the camera, so it falls straight on the grid and lies almost flat at 300 km/h.
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, LineSegments, ShaderMaterial, Vector3, type PerspectiveCamera } from 'three';
import { VIEW_LAYER } from '../world/surface';

const DROPS = 2600;
const BOX = new Vector3(26, 13, 26); // metres
const FALL = 11; // m/s
const STREAK_S = 0.018; // seconds of travel each streak shows
const CUT_M = 10;

export interface IRain {
  readonly lines: LineSegments;
  /** amount 0..1; share is the tier's particle share. */
  update(camera: PerspectiveCamera, amount: number, share: number, dt: number): void;
  dispose(): void;
}

export const createRain = (): IRain => {
  const seeds = new Float32Array(DROPS * 6);
  const ends = new Float32Array(DROPS * 2);
  for (let i = 0; i < DROPS; i++) {
    const [x, y, z] = [Math.random(), Math.random(), Math.random()];
    seeds.set([x, y, z, x, y, z], i * 6);
    ends[i * 2 + 1] = 1;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(seeds, 3));
  geometry.setAttribute('aEnd', new BufferAttribute(ends, 1));
  const uniforms = {
    uBox: { value: BOX },
    uAt: { value: new Vector3() }, // how far the rain has moved past, in boxes
    uTrail: { value: new Vector3() }, // metres from a drop back along its streak
    uColour: { value: new Color(0x9fb4d8) },
    uAlpha: { value: 0 },
  };
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms,
    vertexShader: /* glsl */ `
uniform vec3 uBox;
uniform vec3 uAt;
uniform vec3 uTrail;
attribute float aEnd;
varying float vFade;
void main() {
  vec3 local = ( fract( position + uAt ) - 0.5 ) * uBox;
  vFade = ( 1.0 - aEnd ) * smoothstep( 0.6, 2.5, length( local ) ) * ( 1.0 - smoothstep( 9.0, 13.0, length( local.xz ) ) );
  gl_Position = projectionMatrix * viewMatrix * vec4( cameraPosition + local + uTrail * aEnd, 1.0 );
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uColour;
uniform float uAlpha;
varying float vFade;
void main() { gl_FragColor = vec4( uColour * vFade * uAlpha, 1.0 ); }`,
  });
  const lines = new LineSegments(geometry, material);
  lines.frustumCulled = false;
  lines.layers.set(VIEW_LAYER);
  const last = new Vector3();
  const moved = new Vector3();
  return {
    lines,
    update(camera, amount, share, dt) {
      lines.visible = amount > 0.01 && share > 0;
      moved.subVectors(camera.position, last);
      last.copy(camera.position);
      if (!lines.visible || dt <= 0) return;
      if (moved.lengthSq() > CUT_M * CUT_M) moved.set(0, 0, 0);
      geometry.setDrawRange(0, Math.floor(DROPS * amount * share) * 2);
      // against the camera the drops fall and rush past
      uniforms.uAt.value.x = (uniforms.uAt.value.x - moved.x / BOX.x) % 1;
      uniforms.uAt.value.y = (uniforms.uAt.value.y - (moved.y + FALL * dt) / BOX.y) % 1;
      uniforms.uAt.value.z = (uniforms.uAt.value.z - moved.z / BOX.z) % 1;
      uniforms.uTrail.value.copy(moved).divideScalar(dt).setY(moved.y / dt + FALL).multiplyScalar(STREAK_S);
      uniforms.uAlpha.value = 0.34;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
};
