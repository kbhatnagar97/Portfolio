// What stands right beside the circuit, in the track world under the floodlights: the grandstands with their crowds
// and lit roof edges, and the pit building with its garages, hospitality floors and lit roof terrace. One lit mesh,
// swept along the track from cross sections, its pool visibility baked per vertex from the floodlights and its far
// end dissolving at the tier's reach.
import { BufferGeometry, Color, Mesh, MeshStandardMaterial, Vector3, type BufferAttribute } from 'three';
import type { IBuildJob, TSectionId } from '../contracts';
import { PATTERN_GLSL } from './facade';
import { createBuilder, type IPaint } from './geometry';
import { slicedJobs } from './jobs';
import type { INear, IPlace, ISpan, TSide } from './place';
import { withSunVisibility } from './sun';

const SURFACE = { plain: 0, crowd: 1, glow: 2, garage: 3, terrace: 4 } as const;
const EXTRAS = [
  { name: 'sunVisibility', size: 1 },
  { name: 'aSurface', size: 2 }, // kind, and its number: glow for lit strips, height for the pit building's front
] as const;
const STEP = 4; // metres along the track between cross sections
const SLICES = 6;
const STAND = { gap: 4, deck: 11.2, rise: 6.3, front: 1.5, roof: 12.5, slab: 0.3, overhang: 0.5 };
// four storeys, 40 m deep, running a little past its garages at both ends
const PIT = { depth: 40, height: 16, before: 30, after: 25 };

/** A spectator zone of the circuit map: metres from the start of a section, and the driver's side. */
interface IStandZone {
  readonly section: TSectionId;
  readonly from: number;
  readonly to: number;
  readonly side: TSide;
}
const STANDS: readonly IStandZone[] = [
  { section: 'pit-straight', from: 40, to: 321, side: -1 }, // the main stand, facing the pit building
  { section: 'back-straight', from: -20, to: 320, side: 1 },
  { section: 'back-straight', from: 550, to: 650, side: 1 },
  { section: 'long-left', from: 250, to: 400, side: -1 },
  { section: 'final-straight', from: 560, to: 640, side: 1 },
];
const ROOF_GLOW = 2.6;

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

const PIT_FACES: readonly IFace[] = [
  { from: [0, 0], to: [0, PIT.height], normal: [-1, 0], look: paint(PIT_WALL, SURFACE.garage, PIT.height) },
  { from: [0, PIT.height], to: [PIT.depth, PIT.height], normal: [0, 1], look: paint(PIT_WALL, SURFACE.terrace, PIT.depth) },
  { from: [PIT.depth, PIT.height], to: [PIT.depth, 0], normal: [1, 0], look: paint(PIT_WALL, SURFACE.plain) },
];
const PIT_END: readonly (readonly [number, number])[] = [[0, 0], [0, PIT.height], [PIT.depth, PIT.height], [PIT.depth, 0]];

const FRAGMENT_PARS = /* glsl */ `
const float STAND_LIGHT = 0.45;
varying vec2 vSurface;
varying vec2 vMetres;
${PATTERN_GLSL}
// spectators as specks of colour on the deck: a seat along the row, a row up the deck
vec3 crowd( vec2 m ) {
  vec2 q = m / vec2( 0.55, 0.85 );
  vec2 cell = floor( q );
  vec2 f = fract( q ) - 0.5;
  float h = cityHash( cell );
  float pick = cityHash( cell + 17.0 );
  vec3 shirt = pick < 0.2 ? vec3( 0.55, 0.06, 0.05 ) : pick < 0.4 ? vec3( 0.62, 0.62, 0.6 ) : pick < 0.55 ? vec3( 0.05, 0.1, 0.4 )
    : pick < 0.7 ? vec3( 0.04 ) : pick < 0.82 ? vec3( 0.65, 0.3, 0.04 ) : pick < 0.9 ? vec3( 0.06, 0.3, 0.12 ) : vec3( 0.45, 0.3, 0.2 );
  float person = step( 0.12, h ) * ( 1.0 - smoothstep( 0.22, 0.36, length( f * vec2( 1.0, 0.75 ) ) ) );
  vec3 seat = vec3( 0.035 );
  vec2 fw = fwidth( q );
  return mix( mix( seat, shirt, person ), vec3( 0.16, 0.13, 0.11 ), smoothstep( 0.3, 0.7, max( fw.x, fw.y ) ) );
}
// the pit building's front: lit garages at the bottom, hospitality floors above, a light line along the roof edge
vec3 garages( vec2 m, float height ) {
  float bay = band( fract( m.x / 8.0 ), 0.06, 0.94 );
  vec3 inside = vec3( 0.9, 0.95, 1.0 ) * 1.1 * bay * band( m.y, 0.2, 5.0 );
  float mullion = band( fract( m.x / 2.0 ), 0.08, 1.0 );
  float storeys = band( m.y, 6.0, height - 1.5 ) * band( fract( ( m.y - 6.0 ) / 3.4 ), 0.15, 0.7 );
  vec3 floors = vec3( 1.0, 0.8, 0.6 ) * 0.55 * mullion * storeys;
  vec3 edge = vec3( 0.7, 0.9, 1.0 ) * 3.0 * band( m.y, height - 0.7, height - 0.2 );
  return inside + floors + edge;
}
// the lit roof: light lines along the building every five metres and a brighter line round its edge, which still
// read when the roof is seen almost edge on
vec3 terrace( vec2 m, float depth ) {
  float lines = band( fract( m.y / 5.0 ), 0.42, 0.58 );
  float rim = band( m.y, 0.0, 0.6 ) + band( m.y, depth - 0.6, depth );
  return vec3( 1.0, 0.8, 0.55 ) * 2.0 * lines + vec3( 0.75, 0.9, 1.0 ) * 3.0 * rim;
}
`;

export interface IStructures {
  readonly mesh: Mesh; // in the track world
  /** Lays out and reserves the ground the stands and the pit building take; run before the city fills its lots. */
  layoutJobs(): IBuildJob[];
  /** Builds the mesh and bakes its pool visibility; run any time after the layout. */
  buildJobs(): IBuildJob[];
  dispose(): void;
}

export interface IStructureDeps {
  readonly place: IPlace;
  readonly groundY: number;
  readonly reach: { value: number };
  readonly sunAt: (s: number, d: number, height: number) => number;
}

interface IRun {
  readonly span: ISpan;
  readonly side: TSide;
  readonly front: (s: number) => number; // metres from the centreline to the section's front
  readonly faces: readonly IFace[];
  readonly end: readonly (readonly [number, number])[];
}

export const createStructures = (deps: IStructureDeps): IStructures => {
  const { place, groundY, reach, sunAt } = deps;
  const { track } = place;
  const material = withSunVisibility(new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.05 }), 'structures', {
    reach,
    then: (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aSurface;\nvarying vec2 vSurface;\nvarying vec2 vMetres;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurface = aSurface;\nvMetres = uv;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${FRAGMENT_PARS}`)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
  if ( vSurface.x > 0.5 && vSurface.x < 1.5 ) diffuseColor.rgb = crowd( vMetres );
  if ( vSurface.x > 3.5 ) diffuseColor.rgb = vec3( 0.03 );`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
  if ( vSurface.x > 1.5 && vSurface.x < 2.5 ) totalEmissiveRadiance += vColor * vSurface.y;
  else if ( vSurface.x > 2.5 && vSurface.x < 3.5 ) totalEmissiveRadiance += garages( vMetres, vSurface.y );
  else if ( vSurface.x > 3.5 ) totalEmissiveRadiance += terrace( vMetres, vSurface.y );
  // the stand's own lights under its roof keep the crowd in view between the pools
  if ( vSurface.x > 0.5 && vSurface.x < 1.5 ) totalEmissiveRadiance += diffuseColor.rgb * STAND_LIGHT;`,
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
    const span = { from: track.wrap(pit.span.from - PIT.before), to: track.wrap(pit.span.to + PIT.after) };
    claim({ span, side: pit.side, front: () => pit.near, faces: PIT_FACES, end: PIT_END });
  };
  const claimStand = (zone: IStandZone) => {
    const section = place.section(zone.section);
    if (!section) return;
    const span = { from: track.wrap(section.from + zone.from), to: track.wrap(section.from + zone.to) };
    claim({ span, side: zone.side, front: (s) => place.wall(s, zone.side) + STAND.gap, faces: STAND_FACES, end: STAND_END });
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
    // the two ends, each facing out along the track
    for (const [k, out] of [[0, -1], [steps, 1]] as const) {
      const s = at(k);
      const h = place.heading(s);
      const nx = -Math.sin(h) * out;
      const nz = -Math.cos(h) * out;
      const first = builder.vertexCount;
      for (const [across, up] of run.end) {
        world(s, across, up, point);
        builder.vertex(point.x, point.y, point.z, nx, 0, nz, across, up, paint(CONCRETE, SURFACE.plain));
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
      ...STANDS.map((zone) => ({ label: 'structures', weight: 1, run: () => claimStand(zone) })),
    ],
    buildJobs: () => [
      // one job per stand or building, read when it runs, as the layout job fills runs
      ...Array.from({ length: STANDS.length + 1 }, (_, k) => ({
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
