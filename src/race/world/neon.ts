// Neon and screens: flat panels in the far band under one shared shader. Screens play slow abstract patterns (bands,
// waves, a soft plasma) in two colours inside a neon frame with a chase of bulbs; blades are tall strips whose bars
// climb in turn. No words, no marks, nothing that flashes: every pattern moves slower than a second a cycle, and
// shrinks to its mean under a couple of pixels.
import { BufferAttribute, BufferGeometry, Mesh, ShaderMaterial, UniformsLib, UniformsUtils, Vector3 } from 'three';
import type { IBuildJob } from '../contracts';
import type { IFront } from './city';
import { PATTERN_GLSL } from './facade';
import type { IFarBand } from './far';
import type { IPlace, TSide } from './place';
import { createRandom } from './random';

const KIND = { screen: 0, blade: 1, frame: 2, plain: 3 } as const;
const OUT = 0.6; // panels stand this far off the face they hang on
const SCREEN = { share: 0.55, widest: 36, aspect: 0.38 };
const BLADE = { width: 3.2, height: 22 };
const STAND = { width: 40, height: 14, lift: 12, beyond: 28 }; // the big screens over the start

const VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
attribute vec4 aPanel; // kind, seed, first colour, second colour
attribute vec2 aSize; // metres
varying vec2 vMetres;
varying vec4 vPanel;
varying vec2 vSize;
void main() {
  vMetres = uv * aSize;
  vPanel = aPanel;
  vSize = aSize;
  #include <begin_vertex>
  #include <project_vertex>
  #include <fog_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform float uTime;
varying vec2 vMetres;
varying vec4 vPanel;
varying vec2 vSize;

const float BORDER = 0.8;
const float SCREEN_GLOW = 1.1;
const float TUBE_GLOW = 3.0;

vec3 neonColour( float k ) {
  return k < 0.5 ? vec3( 1.0, 0.12, 0.6 ) : k < 1.5 ? vec3( 0.1, 0.75, 1.0 ) : k < 2.5 ? vec3( 1.0, 0.62, 0.18 )
    : k < 3.5 ? vec3( 0.55, 0.25, 1.0 ) : k < 4.5 ? vec3( 1.0, 0.95, 0.85 ) : vec3( 0.15, 1.0, 0.55 );
}

${PATTERN_GLSL}

// the frame: a tube along the border and bulbs that chase round it
vec3 frame( vec2 m, vec3 a, vec3 b, float seed ) {
  float edge = min( min( m.x, vSize.x - m.x ), min( m.y, vSize.y - m.y ) );
  float tube = band( edge, 0.28, 0.42 );
  float round = m.y < BORDER || m.y > vSize.y - BORDER ? m.x : m.y + vSize.x;
  float bulbs = band( edge, 0.55, 0.75 ) * ( 1.0 - smoothstep( 0.15, 0.25, abs( fract( round / 0.9 ) - 0.5 ) ) );
  float chase = 0.35 + 0.65 * smoothstep( 0.3, 1.0, sin( round / 0.9 * 2.094 - uTime * 2.5 + seed * 6.0 ) );
  float far = smoothstep( 0.3, 0.8, fwidth( round ) );
  return a * TUBE_GLOW * tube + b * 2.4 * mix( bulbs * chase, 0.12, far );
}

// soft shapes of two colours drifting over a dark ground: sliding bands, rising waves, or a plasma
vec3 screen( vec2 m, vec3 a, vec3 b, float seed ) {
  float t = uTime;
  float style = floor( seed * 3.0 );
  vec2 c = ( m - 0.5 * vSize ) / vSize.y; // in screen heights, so every size shows the same few shapes
  float p = style < 1.0 ? 0.5 + 0.5 * sin( ( c.x * 0.8 + c.y ) * 7.0 - t * 0.9 )
    : style < 2.0 ? 0.5 + 0.5 * sin( c.y * 9.0 + 0.8 * sin( c.x * 4.0 + t * 0.7 ) - t * 1.1 )
    : 0.5 + 0.17 * ( sin( c.x * 5.0 + t * 0.6 ) + sin( c.y * 7.0 - t * 0.45 ) + sin( ( c.x - c.y ) * 3.5 + t * 0.3 ) );
  vec2 fw = fwidth( m );
  p = mix( p, 0.5, smoothstep( 1.5, 4.0, max( fw.x, fw.y ) ) );
  float lit = smoothstep( 0.35, 0.9, p );
  vec3 colour = mix( mix( a, b, p ) * 0.08, mix( a, b, smoothstep( 0.6, 1.0, p ) ), lit );
  // a fine pixel grid, as on a real screen, gone where it would shimmer
  vec2 grid = abs( fract( m / 0.25 ) - 0.5 );
  float dots = mix( 0.8 + 0.2 * step( max( grid.x, grid.y ), 0.38 ), 0.88, smoothstep( 0.05, 0.12, max( fw.x, fw.y ) ) );
  return colour * SCREEN_GLOW * dots;
}

vec3 blade( vec2 m, vec3 a, vec3 b, float seed ) {
  float bar = floor( m.y / 1.2 );
  float bars = floor( vSize.y / 1.2 );
  float climb = fract( uTime * 0.25 + seed );
  float lit = smoothstep( 0.0, 0.08, climb - bar / bars ) * ( 0.6 + 0.4 * band( fract( m.y / 1.2 ), 0.15, 0.85 ) );
  return mix( a * 0.15, a * 2.2, lit ) + frame( m, b, b, seed ) * 0.6;
}

void main() {
  float kind = vPanel.x;
  float seed = vPanel.y;
  vec3 a = neonColour( vPanel.z );
  vec3 b = neonColour( vPanel.w );
  vec2 m = vMetres;
  vec3 colour;
  if ( kind < 0.5 ) {
    bool rim = m.x < BORDER || m.y < BORDER || m.x > vSize.x - BORDER || m.y > vSize.y - BORDER;
    colour = rim ? frame( m, a, b, seed ) : screen( m, a, b, seed );
  } else if ( kind < 1.5 ) {
    colour = blade( m, a, b, seed );
  } else if ( kind < 2.5 ) {
    float edge = min( min( m.x, vSize.x - m.x ), min( m.y, vSize.y - m.y ) );
    if ( edge > BORDER ) discard;
    colour = frame( m, a, b, seed );
  } else {
    colour = vec3( 0.02 );
  }
  gl_FragColor = vec4( colour, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

export interface INeon {
  readonly mesh: Mesh; // in the far band
  jobs(): IBuildJob[];
  dispose(): void;
}

export interface INeonDeps {
  readonly place: IPlace;
  readonly band: IFarBand;
  readonly fronts: readonly IFront[];
  readonly groundY: number;
  readonly time: { value: number };
  readonly screenSide: TSide | null; // the side of the start straight away from the pits, where the big screens stand
}

export const createNeon = (deps: INeonDeps): INeon => {
  const { place, band, fronts, groundY, time, screenSide } = deps;
  const uniforms = UniformsUtils.merge([UniformsLib.fog, { uTime: { value: 0 } }]);
  uniforms.uTime = time;
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms,
    fog: true,
    polygonOffset: true, // the panels hang just off podium faces: at a kilometre the depth steps are coarser than that
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -8,
  });
  material.onBeforeCompile = (shader) => band.patch(shader);
  material.customProgramCacheKey = () => 'world-neon';
  const mesh = new Mesh(new BufferGeometry(), material);
  mesh.name = 'neon';
  band.add(mesh);

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const panels: number[] = [];
  const sizes: number[] = [];
  const index: number[] = [];
  /** A flat panel whose bottom middle stands at (x, y, z), facing local +Z of yaw. */
  const panel = (x: number, y: number, z: number, yaw: number, width: number, height: number, look: readonly number[]) => {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const first = positions.length / 3;
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const lx = (u - 0.5) * width;
      positions.push(x + lx * c, y + v * height, z - lx * s);
      normals.push(s, 0, c);
      uvs.push(u, v);
      panels.push(...look);
      sizes.push(width, height);
    }
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  };

  const layout = () => {
    const random = createRandom(31);
    const colour = () => Math.floor(random() * 6);
    for (const [k, front] of fronts.entries()) {
      const out = { x: front.x + Math.sin(front.yaw) * OUT, z: front.z + Math.cos(front.yaw) * OUT };
      const width = Math.min(front.width * SCREEN.share, SCREEN.widest);
      const height = Math.min(width * SCREEN.aspect, front.top - groundY - 5);
      if (height > 3) panel(out.x, front.top - height - 1, out.z, front.yaw, width, height, [KIND.screen, random(), colour(), colour()]);
      // every other podium carries a blade at one end, rising over its roof
      if (k % 2 === 0) {
        const side = random() < 0.5 ? -1 : 1;
        const along = side * (front.width / 2 - BLADE.width);
        const bx = out.x + along * Math.cos(front.yaw);
        const bz = out.z - along * Math.sin(front.yaw);
        panel(bx, front.top - 6, bz, front.yaw, BLADE.width, BLADE.height, [KIND.blade, random(), colour(), colour()]);
      } else if (front.width > 70) {
        panel(out.x, front.top + 1, out.z, front.yaw, front.width * 0.7, 6, [KIND.frame, random(), colour(), colour()]);
      }
    }
    // the big screens over the start, facing the grid from beyond the barrier opposite the pits
    const straight = place.section('pit-straight');
    if (straight && screenSide !== null) {
      const point = new Vector3();
      for (const share of [0.25, 0.7]) {
        const s = place.at(straight, share);
        const yaw = place.faceTrack(s, screenSide);
        place.point(s, screenSide * (place.wall(s, screenSide) + STAND.beyond), point);
        const bottom = groundY + STAND.lift;
        panel(point.x, bottom, point.z, yaw, STAND.width, STAND.height, [KIND.screen, random(), colour(), colour()]);
        for (const end of [-1, 1]) {
          const lx = end * (STAND.width / 2 - 2);
          const px = point.x + lx * Math.cos(yaw) - Math.sin(yaw) * 0.8;
          const pz = point.z - lx * Math.sin(yaw) - Math.cos(yaw) * 0.8;
          panel(px, groundY, pz, yaw, 1.2, STAND.lift + 0.5, [KIND.plain, 0, 0, 0]);
        }
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
    geometry.setAttribute('aPanel', new BufferAttribute(new Float32Array(panels), 4));
    geometry.setAttribute('aSize', new BufferAttribute(new Float32Array(sizes), 2));
    geometry.setIndex(index);
    geometry.computeBoundingSphere();
    mesh.geometry.dispose();
    mesh.geometry = geometry;
  };

  return {
    mesh,
    jobs: () => [{ label: 'neon', weight: 1, run: layout }],
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
    },
  };
};
