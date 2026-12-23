// What stands right beside the circuit, in the track world under the floodlights: the grandstands with their crowds
// (a wave running along them, phones flashing, a row of fans standing at the fence) and lit roof edges, and the pit
// building with its garages, hospitality floors and lit roof terrace. One lit mesh,
// swept along the track from cross sections, its pool visibility baked per vertex from the floodlights and its far
// end dissolving at the tier's reach.
import { BufferGeometry, Color, Mesh, MeshStandardMaterial, Vector3, type BufferAttribute } from 'three';
import type { IBuildJob } from '../contracts';
import { PATTERN_GLSL } from './facade';
import { createBuilder, type IPaint } from './geometry';
import { slicedJobs } from './jobs';
import type { INear, IPlace, ISpan, TSide } from './place';
import { withSunVisibility } from './sun';

const SURFACE = { plain: 0, crowd: 1, glow: 2, garage: 3, terrace: 4, fans: 5, gable: 6 } as const;
const EXTRAS = [
  { name: 'sunVisibility', size: 1 },
  { name: 'aSurface', size: 2 }, // kind, and its number: glow for lit strips, height for the pit building's front
] as const;
const STEP = 4; // metres along the track between cross sections
const SLICES = 6;
const STAND = { gap: 4, deck: 11.2, rise: 6.3, front: 1.5, roof: 12.5, slab: 0.3, overhang: 0.5, fans: 1.5, standing: 1.9 };
// four storeys, 40 m deep, running a little past its garages at both ends
export const PIT_BUILDING = { depth: 40, height: 16, before: 30, after: 25 };

const ROOF_GLOW = 2.6;
const FAN_ZONE = { before: 320, after: 80 }; // fans along the fence on the Sphere's side, under the T-Mobile truss

const CONCRETE = new Color(0.16, 0.16, 0.17);
const STEEL = new Color(0.08, 0.085, 0.09);
const LED = new Color(0.85, 0.92, 1);
const PIT_WALL = new Color(0.12, 0.12, 0.13);

/** One face of a cross section, between two profile points: across beyond the section's front, up from the ground. */
interface IFace {
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
  readonly normal: readonly [number, number]; // in the profile: away from the track, up
  readonly look: IPaint;
}

const paint = (colour: Color, kind: number, value = 0): IPaint => ({ colour, extras: [0, kind, value] });

// The grandstand's cross section: a low front wall, the seating deck rising away from the track, a back wall that
// carries the roof, and the roof slab with a lit front edge.
const slope = Math.atan2(STAND.rise, STAND.deck);
const top = STAND.front + STAND.rise;
const STAND_FACES: readonly IFace[] = [
  { from: [-STAND.fans, 0], to: [-STAND.fans, STAND.standing], normal: [-1, 0], look: paint(CONCRETE, SURFACE.fans) },
  { from: [0, 0], to: [0, STAND.front], normal: [-1, 0], look: paint(CONCRETE, SURFACE.plain) },
  { from: [0, STAND.front], to: [STAND.deck, top], normal: [-Math.sin(slope), Math.cos(slope)], look: paint(CONCRETE, SURFACE.crowd) },
  { from: [STAND.deck, top], to: [STAND.deck, STAND.roof], normal: [-1, 0], look: paint(STEEL, SURFACE.plain) },
  { from: [STAND.deck, STAND.roof + STAND.slab], to: [STAND.deck, 0], normal: [1, 0], look: paint(STEEL, SURFACE.plain) },
  { from: [-STAND.overhang, STAND.roof], to: [STAND.deck + STAND.overhang, STAND.roof], normal: [0, -1], look: paint(STEEL, SURFACE.plain) },
  { from: [STAND.deck + STAND.overhang, STAND.roof + STAND.slab], to: [-STAND.overhang, STAND.roof + STAND.slab], normal: [0, 1], look: paint(STEEL, SURFACE.plain) },
  { from: [-STAND.overhang, STAND.roof], to: [-STAND.overhang, STAND.roof + STAND.slab], normal: [-1, 0], look: paint(LED, SURFACE.glow, ROOF_GLOW) },
];
// the solid under the deck, closing each end
const STAND_END: readonly (readonly [number, number])[] = [[0, 0], [0, STAND.front], [STAND.deck, top], [STAND.deck, 0]];
const FAN_FACES = STAND_FACES.slice(0, 1);

const PIT_FACES: readonly IFace[] = [
  { from: [0, 0], to: [0, PIT_BUILDING.height], normal: [-1, 0], look: paint(PIT_WALL, SURFACE.garage, PIT_BUILDING.height) },
  { from: [0, PIT_BUILDING.height], to: [PIT_BUILDING.depth, PIT_BUILDING.height], normal: [0, 1], look: paint(PIT_WALL, SURFACE.terrace, PIT_BUILDING.depth) },
  { from: [PIT_BUILDING.depth, PIT_BUILDING.height], to: [PIT_BUILDING.depth, 0], normal: [1, 0], look: paint(PIT_WALL, SURFACE.plain) },
];
const PIT_END: readonly (readonly [number, number])[] = [[0, 0], [0, PIT_BUILDING.height], [PIT_BUILDING.depth, PIT_BUILDING.height], [PIT_BUILDING.depth, 0]];
const STAND_END_LOOK = paint(CONCRETE, SURFACE.plain);
const PIT_END_LOOK = paint(PIT_WALL, SURFACE.gable, PIT_BUILDING.height); // the hospitality floors carry on round the building's ends

const FRAGMENT_PARS = /* glsl */ `
const float STAND_LIGHT = 0.45;
const float FLASH = 6.0; // a phone's flash, bright enough to bloom
uniform float uTime;
varying vec2 vSurface;
varying vec2 vMetres;
${PATTERN_GLSL}
vec3 shirtOf( float pick ) {
  return pick < 0.2 ? vec3( 0.55, 0.06, 0.05 ) : pick < 0.4 ? vec3( 0.62, 0.62, 0.6 ) : pick < 0.55 ? vec3( 0.05, 0.1, 0.4 )
    : pick < 0.7 ? vec3( 0.04 ) : pick < 0.82 ? vec3( 0.65, 0.3, 0.04 ) : pick < 0.9 ? vec3( 0.06, 0.3, 0.12 ) : vec3( 0.45, 0.3, 0.2 );
}
// a wave running along the stands every few seconds: 1 where the fans are on their feet
float wave( float along ) {
  return smoothstep( 0.8, 1.0, sin( along * 0.05 - uTime * 1.7 ) );
}
// now and then a fan's phone flashes, for a moment
float flash( vec2 cell ) {
  return FLASH * step( fract( uTime / 90.0 + cityHash( cell + 41.0 ) ), 0.0008 );
}
// spectators seated row on row up the deck: a shirt with a head above it, a seat back behind, a phone lit here and there
vec3 crowd( vec2 m ) {
  vec2 q = m / vec2( 0.55, 0.85 );
  vec2 cell = floor( q );
  vec2 f = fract( q ) - vec2( 0.5, 0.0 );
  float h = cityHash( cell );
  float up = wave( m.x );
  float lift = 0.12 * up;
  vec3 shirt = shirtOf( cityHash( cell + 17.0 ) ) * ( 0.85 + 0.15 * sin( uTime * ( 2.0 + 3.0 * h ) + h * 20.0 ) );
  vec2 fw = fwidth( q );
  float soft = max( fw.x, fw.y );
  // shoulders round off at the top of the shirt; the head is round in metres, so its y shrinks by the cell's shape
  float torso = ( 1.0 - smoothstep( 0.27, 0.27 + soft, abs( f.x ) ) ) * smoothstep( 0.04 + lift, 0.06 + lift, f.y )
    * ( 1.0 - smoothstep( 0.5 + lift, 0.52 + lift + soft, f.y + 0.6 * f.x * f.x ) );
  float head = 1.0 - smoothstep( 0.13, 0.13 + soft, length( vec2( f.x, ( f.y - 0.64 - lift ) * 1.55 ) ) );
  float here = step( 0.1, h );
  vec3 skin = mix( vec3( 0.22, 0.13, 0.08 ), vec3( 0.05, 0.035, 0.03 ), step( 0.55, cityHash( cell + 5.0 ) ) );
  vec3 seat = mix( vec3( 0.02, 0.025, 0.05 ), vec3( 0.05, 0.012, 0.014 ), step( 0.5, fract( cell.y * 0.5 ) ) );
  vec3 near = mix( mix( seat, shirt * ( 1.0 + 0.5 * up ), here * torso ), skin, here * head );
  // a phone held up, its screen a cool dot that comes and goes
  float phone = step( 0.93, cityHash( cell + 29.0 ) ) * step( 0.5, sin( uTime * ( 0.7 + h ) + h * 40.0 ) );
  near += vec3( 0.7, 0.85, 1.0 ) * 1.8 * phone * ( 1.0 - smoothstep( 0.05, 0.05 + soft, length( vec2( f.x - 0.12, ( f.y - 0.4 ) * 1.55 ) ) ) );
  // far off, people a pixel or two across: a grain of shirts that keeps its size on screen and settles to its mean
  // each way has its own size, as a stand seen along its length packs people tighter than rows
  vec2 level = max( vec2( 0.0 ), log2( fw * 1.8 ) );
  vec2 coarse = exp2( floor( level ) );
  vec3 grain = mix( shirtOf( cityHash( floor( q / coarse ) + 17.0 ) ), shirtOf( cityHash( floor( q / ( coarse * 2.0 ) ) + 17.0 ) ), fract( max( level.x, level.y ) ) );
  grain *= 0.35 + 0.65 * cityHash( floor( q / coarse ) + 3.0 );
  vec3 far = mix( grain * 0.6, vec3( 0.1, 0.08, 0.085 ), 0.3 + 0.4 * smoothstep( 0.0, 5.0, max( level.x, level.y ) ) ) + vec3( 0.012, 0.015, 0.02 );
  return mix( near, far, smoothstep( 0.3, 0.7, soft ) );
}
// the row standing at the fence, seen from the track: heads and shoulders, arms up as the wave goes by; 0 between them
float fan( vec2 m, out vec3 colour ) {
  float column = floor( m.x / 0.62 );
  float h = cityHash( vec2( column, 3.0 ) );
  float x = fract( m.x / 0.62 ) - 0.5;
  float tall = 1.55 + 0.25 * h;
  float up = wave( m.x );
  float body = step( abs( x ), 0.28 - 0.06 * smoothstep( tall - 0.45, tall - 0.3, m.y ) ) * step( m.y, tall - 0.24 );
  float head = step( length( vec2( x, ( m.y - tall + 0.12 ) * 1.1 ) ), 0.12 );
  float arms = up * step( abs( abs( x ) - 0.26 ), 0.05 ) * step( tall - 0.3, m.y ) * step( m.y, tall + 0.35 );
  colour = mix( shirtOf( cityHash( vec2( column, 7.0 ) ) ), vec3( 0.32, 0.22, 0.16 ), head );
  return step( 0.08, h ) * max( max( body, head ), arms );
}
// the pit building above its ground floor: hospitality floors behind glass, a light line along the roof edge
vec3 hospitality( vec2 m, float height ) {
  float mullion = band( fract( m.x / 2.0 ), 0.08, 1.0 );
  float storeys = band( m.y, 6.0, height - 1.5 ) * band( fract( ( m.y - 6.0 ) / 3.4 ), 0.15, 0.7 );
  vec3 floors = vec3( 1.0, 0.8, 0.6 ) * 0.55 * mullion * storeys;
  vec3 edge = vec3( 0.7, 0.9, 1.0 ) * 3.0 * band( m.y, height - 0.7, height - 0.2 );
  return floors + edge;
}
// the pit building's front: lit garages at the bottom, the hospitality floors above
vec3 garages( vec2 m, float height ) {
  float bay = band( fract( m.x / 8.0 ), 0.06, 0.94 );
  return vec3( 0.9, 0.95, 1.0 ) * 1.1 * bay * band( m.y, 0.2, 5.0 ) + hospitality( m, height );
}
// the lit roof: light lines along the building every five metres and a brighter line round its edge, which still
// read when the roof is seen almost edge on
vec3 terrace( vec2 m, float depth ) {
  float lines = band( fract( m.y / 5.0 ), 0.42, 0.58 );
  float rim = band( m.y, 0.0, 0.6 ) + band( m.y, depth - 0.6, depth );
  return vec3( 1.0, 0.8, 0.55 ) * 2.0 * lines + vec3( 0.75, 0.9, 1.0 ) * 3.0 * rim;
}
`;

/** Where a roof meets the front of a stand or the pit building, for what stands along it. */
export interface IRoofLine {
  readonly span: ISpan;
  readonly side: TSide;
  readonly front: (s: number) => number; // metres from the centreline
  readonly height: number; // above the ground
}

export interface IStructures {
  readonly mesh: Mesh; // in the track world
  /** Lays out and reserves the ground the stands and the pit building take; run before the city fills its lots. */
  layoutJobs(): IBuildJob[];
  /** The roofs' front edges of what the layout built; read after the layout jobs. */
  roofs(): readonly IRoofLine[];
  /** Builds the mesh and bakes its pool visibility; run any time after the layout. */
  buildJobs(): IBuildJob[];
  dispose(): void;
}

export interface IStructureDeps {
  readonly place: IPlace;
  readonly groundY: number;
  readonly reach: { value: number };
  readonly time: { value: number }; // game time, shared by the world's animated materials
  readonly sunAt: (s: number, d: number, height: number) => number;
}

interface IRun {
  readonly span: ISpan;
  readonly side: TSide;
  readonly front: (s: number) => number; // metres from the centreline to the section's front
  readonly faces: readonly IFace[];
  readonly end: readonly (readonly [number, number])[];
  readonly endLook: IPaint;
  readonly roof: { readonly across: number; readonly height: number } | null; // its front edge in the section
}

export const createStructures = (deps: IStructureDeps): IStructures => {
  const { place, groundY, reach, time, sunAt } = deps;
  const { track } = place;
  const material = withSunVisibility(new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.05 }), 'structures', {
    reach,
    then: (shader) => {
      shader.uniforms.uTime = time;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aSurface;\nvarying vec2 vSurface;\nvarying vec2 vMetres;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurface = aSurface;\nvMetres = uv;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${FRAGMENT_PARS}`)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
  if ( vSurface.x > 0.5 && vSurface.x < 1.5 ) diffuseColor.rgb = crowd( vMetres );
  if ( vSurface.x > 3.5 && vSurface.x < 4.5 ) diffuseColor.rgb = vec3( 0.03 );
  if ( vSurface.x > 4.5 && vSurface.x < 5.5 ) {
    vec3 shirt;
    if ( fan( vMetres, shirt ) < 0.5 ) discard;
    diffuseColor.rgb = shirt;
  }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
  if ( vSurface.x > 1.5 && vSurface.x < 2.5 ) totalEmissiveRadiance += vColor * vSurface.y;
  else if ( vSurface.x > 2.5 && vSurface.x < 3.5 ) totalEmissiveRadiance += garages( vMetres, vSurface.y );
  else if ( vSurface.x > 3.5 && vSurface.x < 4.5 ) totalEmissiveRadiance += terrace( vMetres, vSurface.y );
  else if ( vSurface.x > 5.5 ) totalEmissiveRadiance += hospitality( vMetres, vSurface.y );
  // the stand's own lights under its roof keep the crowd in view between the pools
  if ( vSurface.x > 0.5 && vSurface.x < 1.5 ) totalEmissiveRadiance += diffuseColor.rgb * STAND_LIGHT + flash( floor( vMetres / vec2( 0.55, 0.85 ) ) );
  if ( vSurface.x > 4.5 && vSurface.x < 5.5 ) totalEmissiveRadiance += diffuseColor.rgb * STAND_LIGHT + flash( vec2( floor( vMetres.x / 0.62 ), 9.0 ) ) * step( 1.2, vMetres.y );`,
        );
    },
  });
  const mesh = new Mesh(new BufferGeometry(), material);
  mesh.name = 'structures';
  mesh.frustumCulled = false; // spread round the lap; the fade at reach bounds what it costs
  const runs: IRun[] = [];
  const near: INear = { s: 0, d: 0, distance: 0, clearance: 0 };
  const point = new Vector3();

  /** The run's footprint, sampled every step: clear of the city's earlier claims, then claimed. */
  const claim = (run: IRun) => {
    const depth = Math.max(...run.faces.map((face) => Math.max(face.from[0], face.to[0]))) + 2;
    const length = place.length(run.span);
    const steps = Math.max(1, Math.ceil(length / 20));
    const slices: [number, number, number][] = [];
    for (let k = 0; k <= steps; k++) {
      const s = place.at(run.span, k / steps);
      place.point(s, run.side * (run.front(s) + depth / 2), point);
      // the far side of a hairpin can come back toward a stand: keep its back clear of the track as well
      if (place.near(point.x, point.z, near).clearance < depth / 2 - 1) return false;
      if (!place.free(point.x, point.z, place.faceTrack(s, run.side), 20, depth)) return false;
      slices.push([point.x, point.z, place.faceTrack(s, run.side)]);
    }
    for (const [x, z, yaw] of slices) place.reserve(x, z, yaw, 22, depth);
    runs.push(run);
    return true;
  };

  const claimPit = () => {
    const pit = place.pit;
    if (!pit) return;
    const span = { from: track.wrap(pit.span.from - PIT_BUILDING.before), to: track.wrap(pit.span.to + PIT_BUILDING.after) };
    claim({ span, side: pit.side, front: () => pit.near, faces: PIT_FACES, end: PIT_END, endLook: PIT_END_LOOK, roof: { across: 0.5, height: PIT_BUILDING.height } });
  };
  const claimStands = () => {
    const roof = { across: -STAND.overhang, height: STAND.roof + STAND.slab };
    for (const { span, side } of place.stands) claim({ span, side, front: (s) => place.wall(s, side) + STAND.gap, faces: STAND_FACES, end: STAND_END, endLook: STAND_END_LOOK, roof });
    const sphere = place.landmark('sphere');
    if (!sphere) return;
    const side: TSide = sphere.side === 'left' ? 1 : -1;
    const span = { from: track.wrap(sphere.s - FAN_ZONE.before), to: track.wrap(sphere.s + FAN_ZONE.after) };
    claim({ span, side, front: (s) => place.wall(s, side) + STAND.gap, faces: FAN_FACES, end: [], endLook: STAND_END_LOOK, roof: null });
  };

  const builder = createBuilder(EXTRAS);
  const sweep = (run: IRun) => {
    const length = place.length(run.span);
    const steps = Math.max(1, Math.ceil(length / STEP));
    const at = (k: number) => place.at(run.span, k / steps);
    // world position of a profile point at s; the across direction points away from the track
    const world = (s: number, across: number, up: number, out: Vector3) => place.point(s, run.side * (run.front(s) + across), out).setY(groundY + up);
    const normalAt = (s: number, [na, nu]: readonly [number, number], out: Vector3) => {
      const h = place.heading(s);
      return out.set(-Math.cos(h) * run.side * na, nu, Math.sin(h) * run.side * na);
    };
    const a = new Vector3();
    const b = new Vector3();
    const c = new Vector3();
    const n = new Vector3();
    for (const face of run.faces) {
      const v = Math.hypot(face.to[0] - face.from[0], face.to[1] - face.from[1]);
      const first = builder.vertexCount;
      for (let k = 0; k <= steps; k++) {
        const s = at(k);
        normalAt(s, face.normal, n);
        for (const [[across, up], height] of [[face.from, 0], [face.to, v]] as const) {
          world(s, across, up, point);
          builder.vertex(point.x, point.y, point.z, n.x, n.y, n.z, (length * k) / steps, height, face.look);
        }
      }
      // wind the strip to face its normal, judged on its first quad
      world(at(0), face.from[0], face.from[1], a);
      world(at(0), face.to[0], face.to[1], b);
      world(at(1), face.from[0], face.from[1], c);
      const facing = b.sub(a).cross(c.sub(a)).dot(normalAt(at(0), face.normal, n)) > 0;
      for (let k = 0; k < steps; k++) {
        const [p, q, r, t] = [first + k * 2, first + k * 2 + 1, first + k * 2 + 3, first + k * 2 + 2];
        if (facing) {
          builder.triangle(p, q, t);
          builder.triangle(q, r, t);
        } else {
          builder.triangle(p, t, q);
          builder.triangle(q, t, r);
        }
      }
    }
    // the two ends, each facing out along the track; a row of fans has none
    for (const [k, out] of run.end.length < 3 ? [] : ([[0, -1], [steps, 1]] as const)) {
      const s = at(k);
      const h = place.heading(s);
      const nx = -Math.sin(h) * out;
      const nz = -Math.cos(h) * out;
      const first = builder.vertexCount;
      for (const [across, up] of run.end) {
        world(s, across, up, point);
        builder.vertex(point.x, point.y, point.z, nx, 0, nz, across, up, run.endLook);
      }
      world(s, run.end[0][0], run.end[0][1], a);
      world(s, run.end[1][0], run.end[1][1], b);
      world(s, run.end[2][0], run.end[2][1], c);
      const facing = b.sub(a).cross(c.sub(a)).dot(n.set(nx, 0, nz)) > 0;
      for (let i = 1; i + 1 < run.end.length; i++) {
        if (facing) builder.triangle(first, first + i, first + i + 1);
        else builder.triangle(first, first + i + 1, first + i);
      }
    }
  };

  // pool visibility per vertex, from where each vertex stands against the track
  const bake = (geometry: BufferGeometry, from: number, to: number) => {
    const positions = geometry.getAttribute('position') as BufferAttribute;
    const visibility = geometry.getAttribute('sunVisibility') as BufferAttribute;
    for (let i = from; i < to; i++) {
      const x = positions.getX(i);
      const z = positions.getZ(i);
      place.near(x, z, near);
      const road = track.tables.y[Math.min(track.tables.count - 1, Math.floor(track.wrap(near.s)))];
      visibility.setX(i, sunAt(near.s, near.d, positions.getY(i) - road));
    }
    visibility.needsUpdate = true;
  };

  let built: BufferGeometry | null = null;
  return {
    mesh,
    layoutJobs: () => [
      { label: 'structures', weight: 1, run: claimPit },
      { label: 'structures', weight: 1, run: claimStands },
    ],
    roofs: () =>
      runs.flatMap(({ span, side, front, roof }) => (roof ? [{ span, side, front: (s: number) => front(s) + roof.across, height: roof.height }] : [])),
    buildJobs: () => [
      // one job per stand or building, read when it runs, as the layout jobs fill runs
      ...Array.from({ length: place.stands.length + 2 }, (_, k) => ({
        label: 'structures',
        weight: 1,
        run: () => {
          if (runs[k]) sweep(runs[k]);
        },
      })),
      ...builder.buildJobs('structures', 2, (geometry) => {
        built = geometry;
      }),
      ...slicedJobs('structures', SLICES, () => built?.getAttribute('position').count ?? 0, (from, to) => {
        if (built) bake(built, from, to);
      }),
      {
        label: 'structures',
        weight: 1,
        run: () => {
          if (!built) return;
          mesh.geometry.dispose();
          mesh.geometry = built;
        },
      },
    ],
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
    },
  };
};
