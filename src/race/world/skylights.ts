// Light in the night air over the circuit: searchlights sweeping the sky from the pit building, the Sphere, the Strip
// and the final corner, the Luxor's beam straight up in the south, and a helicopter circling the lap with its
// spotlight on the track, all of them cutting through haze that drifts along them. Each beam is an open cone drawn
// additively in the far band; where it points is worked out in the vertex shader from game time, so the beams cost
// nothing per frame and slow down in the race's slow motion.
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, ShaderMaterial, UniformsLib, UniformsUtils, Vector3 } from 'three';
import type { IBuildJob } from '../contracts';
import type { IFarBand } from './far';
import { LUXOR, skylineSpot } from './landmarks';
import type { IPlace, TSide } from './place';
import { SPHERE } from './sphere';

const SEGMENTS = 14;
const ROWS = 6; // along each beam, so its fade has vertices to follow
const ORDER = -8; // after the sky, as the fountains and fireworks: added over open sky and the city
const BEAM = { swing: 0.22, lean: 0.42, speed: 0.3, length: 1700, lamp: 1.2, end: 40 };
const LUXOR_BEAM = { length: 4200, lamp: 2.5, end: 16 };
const HELICOPTER = { orbit: 380, height: 170, speed: 0.05, length: 260, lamp: 0.6, end: 15 };
const KIND = { sweep: 0, still: 1, helicopter: 2 } as const;
const PIT_ROOF = 24; // metres up: the searchlights stand on the pit building's roof
const FINAL_BEYOND = 150; // metres beyond the barrier, so the beam never fills a chase camera's view
// the Sphere's pair stands on its crown: the lap runs round the ball, and a lamp at its foot washed the chase view white
const CROWN_OFFSET = 24; // metres either side of the ball's top

// linear radiance at the lamp
const COOL = new Color(1.4, 1.5, 1.8);
const MAGENTA = new Color(1.8, 0.45, 1.3);
const CYAN = new Color(0.5, 1.4, 1.9);
const LUXOR_WHITE = new Color(2.6, 2.8, 3.4);
const SPOT = new Color(1.5, 1.5, 1.4);

const VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
uniform float uTime;
attribute vec2 aShape; // along the beam 0..1, angle round it
attribute vec4 aBeam; // phase, speed, swing (the helicopter: its orbit), lean (the helicopter: its height)
attribute vec4 aSize; // length, radius at the lamp, radius at the end, kind
attribute vec3 aTint;
varying vec3 vTint;
varying float vAlong;
varying float vFacing;
varying float vKind;
varying float vPhase;
void main() {
  float kind = aSize.w;
  vPhase = aBeam.x;
  float t = uTime * aBeam.y + aBeam.x;
  vec3 base = position;
  vec3 axis = vec3( 0.0, 1.0, 0.0 );
  if ( kind < 0.5 ) {
    float lean = aBeam.w + aBeam.z * sin( t * 1.7 );
    axis = vec3( sin( t ) * sin( lean ), cos( lean ), cos( t ) * sin( lean ) );
  } else if ( kind > 1.5 ) {
    base += vec3( cos( t ) * aBeam.z, aBeam.w, sin( t ) * aBeam.z );
    axis = normalize( vec3( -cos( t ) * 0.25, -1.0, -sin( t ) * 0.25 ) );
  }
  vec3 side = normalize( cross( axis, abs( axis.y ) > 0.99 ? vec3( 1.0, 0.0, 0.0 ) : vec3( 0.0, 1.0, 0.0 ) ) );
  vec3 radial = side * cos( aShape.y ) + cross( axis, side ) * sin( aShape.y );
  vec3 transformed = base + axis * aSize.x * aShape.x + radial * mix( aSize.y, aSize.z, aShape.x );
  vTint = aTint;
  vAlong = aShape.x;
  vKind = kind;
  // the skin squarely toward the camera is the beam's middle; edge on, its rim
  vFacing = abs( dot( radial, normalize( cameraPosition - transformed ) ) );
  #include <project_vertex>
  #include <fog_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform float uTime;
varying vec3 vTint;
varying float vAlong;
varying float vFacing;
varying float vKind;
varying float vPhase;
void main() {
  // haze drifting through the beam: denser and thinner stretches sliding slowly along it
  float haze = 0.65 + 0.35 * sin( vAlong * 23.0 - uTime * 0.7 + vPhase ) * sin( vAlong * 9.0 + uTime * 0.4 );
  float body = vFacing * vFacing * vFacing * exp( -vAlong * 2.6 ) * 0.16 * haze;
  // the lamp's glare: a few metres up a sweeping searchlight, seen close from the track; longer up the far beams
  float lamp = exp( -vAlong * ( vKind < 0.5 ? 400.0 : 60.0 ) );
  if ( vKind > 1.5 ) lamp *= 0.2 + 3.0 * step( 0.88, fract( uTime * 1.1 ) ); // the helicopter's strobe
  gl_FragColor = vec4( vTint * ( body + lamp ), 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // added light fades out in the haze rather than mixing toward the haze colour
  #ifdef FOG_EXP2
    gl_FragColor.rgb *= exp( -fogDensity * fogDensity * vFogDepth * vFogDepth );
  #endif
}
`;

export interface ISkylights {
  readonly mesh: Mesh; // in the far band
  /** Lays the beams out round the lap; run after the place and the Sphere's layout. */
  jobs(): IBuildJob[];
  setDensity(share: number): void; // the tier's share of the beams, the most telling first
  dispose(): void;
}

export interface ISkylightDeps {
  readonly place: IPlace;
  readonly band: IFarBand;
  readonly groundY: number;
  readonly time: { value: number };
  readonly sphere: () => Vector3 | null;
}

interface IBeamSpec {
  readonly base: Vector3;
  readonly beam: readonly [number, number, number, number];
  readonly size: readonly [number, number, number, number];
  readonly tint: Color;
}

export const createSkylights = (deps: ISkylightDeps): ISkylights => {
  const { place, band, groundY, time } = deps;
  const { track } = place;
  const uniforms = UniformsUtils.merge([UniformsLib.fog, { uTime: { value: 0 } }]);
  uniforms.uTime = time;
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms,
    fog: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
  });
  material.onBeforeCompile = (shader) => band.patch(shader);
  material.customProgramCacheKey = () => 'world-skylights';
  const mesh = new Mesh(new BufferGeometry(), material);
  mesh.name = 'skylights';
  band.add(mesh);
  mesh.renderOrder = ORDER;
  let beams = 0;
  let density = 1;

  const sweep = (base: Vector3, phase: number, tint: Color): IBeamSpec => ({
    base,
    beam: [phase, BEAM.speed * (0.8 + 0.4 * ((phase * 7.31) % 1)), BEAM.swing, BEAM.lean],
    size: [BEAM.length, BEAM.lamp, BEAM.end, KIND.sweep],
    tint,
  });
  const beside = (s: number, side: TSide, beyond: number, up: number) => place.point(s, side * (place.wall(s, side) + beyond), new Vector3()).setY(groundY + up);

  // the most telling first, so a tier's share keeps the start, the Sphere, the Luxor and the helicopter
  const layout = (): IBeamSpec[] => {
    const specs: IBeamSpec[] = [];
    const pit = place.pit;
    if (pit) for (const share of [0.3, 0.7]) specs.push(sweep(place.point(place.at(pit.span, share), pit.side * (pit.far - 4), new Vector3()).setY(groundY + PIT_ROOF), share * 5, COOL));
    const ball = deps.sphere();
    if (ball) {
      const crown = ball.y + Math.sqrt(SPHERE.radius ** 2 - CROWN_OFFSET ** 2) + 1;
      for (const [dx, tint] of [[-CROWN_OFFSET, MAGENTA], [CROWN_OFFSET, CYAN]] as const) specs.push(sweep(new Vector3(ball.x + dx, crown, ball.z), dx, tint));
    }
    const strip = place.section('boulevard');
    if (strip) {
      const [x, z] = skylineSpot(place.point(strip.from, 0, new Vector3()), LUXOR);
      specs.push({ base: new Vector3(x, groundY + LUXOR.top, z), beam: [0, 0, 0, 0], size: [LUXOR_BEAM.length, LUXOR_BEAM.lamp, LUXOR_BEAM.end, KIND.still], tint: LUXOR_WHITE });
    }
    const { bounds } = place;
    specs.push({
      base: new Vector3((bounds.minX + bounds.maxX) / 2, groundY, (bounds.minZ + bounds.maxZ) / 2),
      beam: [0, HELICOPTER.speed, HELICOPTER.orbit, HELICOPTER.height],
      size: [HELICOPTER.length, HELICOPTER.lamp, HELICOPTER.end, KIND.helicopter],
      tint: SPOT,
    });
    if (strip) [0.15, 0.45, 0.75].forEach((share, k) => specs.push(sweep(beside(place.at(strip, share), k % 2 === 0 ? 1 : -1, 60, 2), 1.3 + k * 2.1, COOL)));
    const last = track.corners[track.corners.length - 1];
    if (last) {
      const s = last.apexS ?? last.markerS;
      const outside: TSide = track.tables.curvature[Math.min(track.tables.count - 1, Math.floor(track.wrap(s)))] > 0 ? -1 : 1;
      specs.push(sweep(beside(s, outside, FINAL_BEYOND, 2), 4.2, MAGENTA));
    }
    return specs;
  };

  const build = () => {
    const specs = layout();
    const perBeam = (ROWS + 1) * (SEGMENTS + 1);
    const count = specs.length * perBeam;
    const position = new Float32Array(count * 3);
    const shape = new Float32Array(count * 2);
    const beam = new Float32Array(count * 4);
    const size = new Float32Array(count * 4);
    const tint = new Float32Array(count * 3);
    const index: number[] = [];
    specs.forEach((spec, b) => {
      for (let r = 0; r <= ROWS; r++) {
        for (let k = 0; k <= SEGMENTS; k++) {
          const v = b * perBeam + r * (SEGMENTS + 1) + k;
          spec.base.toArray(position, v * 3);
          // rows bunch toward the lamp, where the beam changes fastest
          shape.set([(r / ROWS) ** 2, (k / SEGMENTS) * Math.PI * 2], v * 2);
          beam.set(spec.beam, v * 4);
          size.set(spec.size, v * 4);
          spec.tint.toArray(tint, v * 3);
          if (r < ROWS && k < SEGMENTS) {
            const next = v + SEGMENTS + 1;
            index.push(v, next, v + 1, v + 1, next, next + 1);
          }
        }
      }
    });
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('aShape', new BufferAttribute(shape, 2));
    geometry.setAttribute('aBeam', new BufferAttribute(beam, 4));
    geometry.setAttribute('aSize', new BufferAttribute(size, 4));
    geometry.setAttribute('aTint', new BufferAttribute(tint, 3));
    geometry.setIndex(index);
    mesh.geometry.dispose();
    mesh.geometry = geometry;
    beams = specs.length;
    setDensity(density);
  };

  const setDensity = (share: number) => {
    density = share;
    const kept = Math.max(1, Math.round(beams * Math.min(1, share)));
    mesh.geometry.setDrawRange(0, kept * ROWS * SEGMENTS * 6);
  };

  return {
    mesh,
    jobs: () => [{ label: 'skylights', weight: 1, run: build }],
    setDensity,
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
    },
  };
};
