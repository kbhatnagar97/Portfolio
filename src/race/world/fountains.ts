// The Bellagio lake beside the Strip and its fountains, in the far band so they read from the far end of the strip. The
// lake reflects the city's environment; each jet is a sheet that turns about its own upright to face the camera, drawn
// additively, its height a slow choreography in the vertex shader. As the player's car comes by the show fires: the
// shooters burst to 140 m in a wave down the lake while the rows in front sway and pulse, then it settles behind it.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Mesh,
  MeshStandardMaterial,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector3,
} from 'three';
import type { IBuildJob, ICarSnapshot } from '../contracts';
import type { IFarBand } from './far';
import type { IPlace, TSide } from './place';
import { withSunVisibility } from './sun';

const SHARE = 0.82; // where the lake lies along the boulevard when the venue has no landmark for it
const LENGTH = 260;
const DEPTH = 100;
const SHORE = 16; // metres beyond the barrier face to the water
const STEPS = 26;
const SPACING = 7; // between jets of a row
const ROWS = [
  { across: 22, height: 26, width: 3.2 },
  { across: 40, height: 38, width: 4 },
  { across: 60, height: 70, width: 6, every: 3 }, // the tall shooters, every third place
] as const;
const JETS_ORDER = -8; // after the sky dome, so jets add over open sky as well as over the city
const WATER = new Color(0.004, 0.006, 0.01);
const SHOW = { from: 450, to: 140 }; // metres from the lake's middle: the show builds, then fires whole

const VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
uniform float uTime;
uniform float uNear; // 1 while the player's car is going by
uniform vec3 uAlong; // the lake's long axis
attribute vec2 aCorner;
attribute vec4 aJet; // place along the row 0..1, row, phase, highest reach in metres
varying vec2 vCorner;
varying float vReach;
float jetHeight() {
  float t = uTime;
  // a wave that runs along each row, and the tall row rising together now and then
  float wave = 0.5 + 0.5 * sin( t * 0.9 - aJet.x * 9.0 + aJet.y * 1.3 );
  float show = smoothstep( 0.55, 0.95, sin( t * 0.21 + aJet.z ) );
  float calm = aJet.y > 1.5 ? 0.08 + 0.92 * show : 0.3 + 0.7 * wave * wave;
  // the crescendo: shooters burst to twice their reach in a wave down the lake, the rows in front pulse
  float run = fract( t * 0.45 - aJet.x * 1.6 );
  float burst = smoothstep( 0.0, 0.08, run ) * ( 1.0 - smoothstep( 0.35, 0.8, run ) );
  float fired = aJet.y > 1.5 ? 0.15 + 1.85 * burst : 0.7 + 0.3 * sin( t * 3.0 - aJet.x * 6.0 + aJet.y );
  return aJet.w * mix( calm, fired, uNear );
}
void main() {
  vCorner = aCorner;
  float height = jetHeight();
  vReach = height / aJet.w;
  vec3 toCamera = cameraPosition - position;
  vec3 across = normalize( vec3( toCamera.z, 0.0, -toCamera.x ) + 1e-5 );
  float width = mix( 1.5, 3.0 + aJet.w * 0.06, aCorner.y );
  // the middle row sways along the lake while the show fires, as the real ones swing
  float sway = abs( aJet.y - 1.0 ) < 0.5 ? 0.35 * uNear * sin( uTime * 1.4 + aJet.x * 5.0 ) : 0.0;
  vec3 transformed = position + across * aCorner.x * width + vec3( 0.0, aCorner.y * height, 0.0 ) + uAlong * ( sway * aCorner.y * height );
  #include <project_vertex>
  #include <fog_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform float uTime;
varying vec2 vCorner;
varying float vReach;
void main() {
  float up = clamp( vCorner.y, 0.0, 1.0 );
  // a column that widens as it climbs, brightest at its core; squares written out, as pow is undefined below zero
  float across = vCorner.x / ( 0.18 + 0.5 * up );
  float core = exp( -across * across * 4.0 );
  // a plume of water lit by the lamps under the lake: a lamp's glare at its foot, white up the column, spray at the top
  float shimmer = 0.8 + 0.2 * sin( up * 22.0 - uTime * 3.0 + vCorner.x * 3.0 );
  float body = core * shimmer * ( 1.0 - smoothstep( 0.62, 1.0, up ) ) * ( 0.55 + 0.45 * ( 1.0 - up ) ) * ( 0.4 + 0.6 * smoothstep( 0.0, 0.25, vReach ) );
  float glare = exp( -up * 14.0 - vCorner.x * vCorner.x * 6.0 ) * 1.4;
  float wide = vCorner.x / 0.9;
  float mist = exp( -wide * wide ) * smoothstep( 0.45, 0.85, up ) * ( 1.0 - smoothstep( 0.85, 1.0, up ) );
  gl_FragColor = vec4( vec3( 0.8, 0.9, 1.0 ) * ( body * 0.75 + mist * 0.3 + glare ), 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // added light fades out in the haze rather than mixing toward the haze colour
  #ifdef FOG_EXP2
    gl_FragColor.rgb *= exp( -fogDensity * fogDensity * vFogDepth * vFogDepth );
  #endif
}
`;

export interface IFountains {
  readonly lake: Mesh; // in the far band
  readonly jets: Mesh;
  /** Lays the lake out beside the boulevard and reserves its ground; run after the place jobs, before the city. */
  jobs(): IBuildJob[];
  update(pose: Readonly<ICarSnapshot>): void;
  dispose(): void;
}

export interface IFountainDeps {
  readonly place: IPlace;
  readonly band: IFarBand;
  readonly groundY: number;
  readonly time: { value: number };
  readonly sunAt: (s: number, d: number, height: number) => number;
}

export const createFountains = (deps: IFountainDeps): IFountains => {
  const { place, band, groundY, time, sunAt } = deps;
  const lakeMaterial = withSunVisibility(new MeshStandardMaterial({ color: WATER, roughness: 0.07, metalness: 0, envMapIntensity: 0.35 }), 'lake', {
    then: (shader) => band.patch(shader),
  });
  const lake = new Mesh(new BufferGeometry(), lakeMaterial);
  lake.name = 'lake';
  band.add(lake);
  const uniforms = UniformsUtils.merge([UniformsLib.fog, { uTime: { value: 0 }, uNear: { value: 0 }, uAlong: { value: new Vector3(1, 0, 0) } }]);
  uniforms.uTime = time;
  // in the opaque list on purpose: a transparent band mesh would draw after the depth reset, against the wrong depth
  const jetMaterial = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms,
    fog: true,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  jetMaterial.onBeforeCompile = (shader) => band.patch(shader);
  jetMaterial.customProgramCacheKey = () => 'world-jets';
  const jets = new Mesh(new BufferGeometry(), jetMaterial);
  jets.name = 'fountains';
  band.add(jets);
  jets.renderOrder = JETS_ORDER;

  const point = new Vector3();
  const centre = new Vector3(Infinity, 0, Infinity);
  // the real lake's place on the lap when the venue knows it, else the surveyed share of the boulevard
  const site = (): { middle: number; side: TSide } | null => {
    const real = place.landmark('bellagio-fountains');
    if (real) return { middle: real.s, side: real.side === 'left' ? 1 : -1 };
    const span = place.section('boulevard');
    return span ? { middle: place.at(span, SHARE), side: -1 } : null;
  };
  const layout = () => {
    const found = site();
    if (!found) return;
    const { middle, side } = found;
    const shore = (s: number) => place.wall(s, side) + SHORE;
    const reach = (t: number) => DEPTH * Math.sqrt(Math.max(0, 1 - t ** 4)); // a rounded end at each side
    // every corner of the water must keep clear of the circuit, or there is no lake
    const at = (k: number) => {
      const t = (k / STEPS) * 2 - 1;
      return { s: middle + (t * LENGTH) / 2, t };
    };
    const near = { s: 0, d: 0, distance: 0, clearance: 0 };
    for (let k = 0; k <= STEPS; k++) {
      const { s, t } = at(k);
      for (const across of [shore(s), shore(s) + reach(t)]) {
        place.point(s, side * across, point);
        if (place.near(point.x, point.z, near).clearance < SHORE - 4) return;
      }
    }
    const positions: number[] = [];
    const normals: number[] = [];
    const visibility: number[] = [];
    const index: number[] = [];
    for (let k = 0; k <= STEPS; k++) {
      const { s, t } = at(k);
      for (const across of [shore(s), shore(s) + reach(t)]) {
        place.point(s, side * across, point);
        positions.push(point.x, groundY + 0.05, point.z);
        normals.push(0, 1, 0);
        visibility.push(sunAt(s, side * across, 0));
      }
      if (k > 0) {
        const [a, b, c, d] = [(k - 1) * 2, (k - 1) * 2 + 1, k * 2 + 1, k * 2];
        // shore to far bank to the next far bank faces up on the driver's right, down on the left
        index.push(...(side === -1 ? [a, b, c, a, c, d] : [a, c, b, a, d, c]));
      }
      // point is the far bank here: the reserved slice is centred half the lake's reach back toward the track
      const yaw = place.faceTrack(s, side);
      place.reserve(point.x + Math.sin(yaw) * (reach(t) / 2), point.z + Math.cos(yaw) * (reach(t) / 2), yaw, LENGTH / STEPS + 4, reach(t) + 4);
    }
    place.point(middle, side * (shore(middle) + DEPTH / 2), centre);
    const heading = place.heading(middle);
    uniforms.uAlong.value.set(Math.sin(heading), 0, Math.cos(heading));
    const water = new BufferGeometry();
    water.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    water.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
    water.setAttribute('sunVisibility', new BufferAttribute(new Float32Array(visibility), 1));
    water.setIndex(index);
    water.computeBoundingSphere();
    lake.geometry.dispose();
    lake.geometry = water;

    // the jets: one sheet each, four corners sharing the jet's base
    const base: number[] = [];
    const corners: number[] = [];
    const jet: number[] = [];
    const quads: number[] = [];
    const count = Math.floor((LENGTH * 0.8) / SPACING);
    ROWS.forEach((row, r) => {
      const every = 'every' in row ? row.every : 1;
      for (let j = 0; j < count; j += every) {
        const share = j / (count - 1);
        const s = middle + (share - 0.5) * LENGTH * 0.8;
        const t = (share - 0.5) * 1.6;
        if (row.across > reach(t) - 8) continue;
        place.point(s, side * (shore(s) + row.across), point);
        const first = base.length / 3;
        for (const [x, y] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
          base.push(point.x, groundY, point.z);
          corners.push(x, y);
          jet.push(share, r, j * 0.7, row.height);
        }
        quads.push(first, first + 1, first + 2, first, first + 2, first + 3);
      }
    });
    const sheets = new BufferGeometry();
    sheets.setAttribute('position', new BufferAttribute(new Float32Array(base), 3));
    sheets.setAttribute('aCorner', new BufferAttribute(new Float32Array(corners), 2));
    sheets.setAttribute('aJet', new BufferAttribute(new Float32Array(jet), 4));
    sheets.setIndex(quads);
    jets.geometry.dispose();
    jets.geometry = sheets;
  };

  return {
    lake,
    jets,
    jobs: () => [{ label: 'fountains', weight: 1, run: layout }],
    update(pose) {
      const distance = Math.hypot(pose.position.x - centre.x, pose.position.z - centre.z);
      const t = Math.min(1, Math.max(0, (distance - SHOW.from) / (SHOW.to - SHOW.from)));
      uniforms.uNear.value = Number.isFinite(distance) ? t * t * (3 - 2 * t) : 0;
    },
    dispose() {
      lake.geometry.dispose();
      jets.geometry.dispose();
      lakeMaterial.dispose();
      jetMaterial.dispose();
    },
  };
};
