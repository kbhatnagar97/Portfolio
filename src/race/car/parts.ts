// Build bins: every builder pushes car space geometry into the bin of the mesh it merges into.
import { Vector2 } from 'three';
import type { BufferGeometry, Vector3 } from 'three';
import { bakeAO, setBy, setConst } from './geometry';
import { DEG } from './spec';

export interface IBins {
  readonly paint: BufferGeometry[]; // sprung body in the livery material; the active aero flaps turn on their hinges
  readonly carbon: BufferGeometry[]; // sprung bare carbon; suspension carries corner skinning weights
  readonly glass: BufferGeometry[];
  readonly lights: BufferGeometry[];
  readonly exhaust: BufferGeometry[];
  readonly wheels: BufferGeometry[]; // tyres, rims, covers and nuts of all four corners
  readonly brakes: BufferGeometry[]; // drums, discs, calipers and duct scoops of all four corners
  readonly proxy: BufferGeometry[]; // low poly shadow caster
}

export const createBins = (): IBins => ({
  paint: [],
  carbon: [],
  glass: [],
  lights: [],
  exhaust: [],
  wheels: [],
  brakes: [],
  proxy: [],
});

/** Attribute sets per bin, in merge order. */
export const BIN_ATTRIBUTES = {
  paint: ['position', 'normal', 'aPart', 'aLivery', 'aAO', 'aFlap'],
  carbon: ['position', 'normal', 'aAO', 'aCorner', 'aT'],
  glass: ['position', 'normal'],
  lights: ['position', 'normal', 'aLight'],
  exhaust: ['position', 'normal', 'uv'],
  wheels: ['position', 'normal', 'uv', 'aCorner', 'aTag'],
  brakes: ['position', 'normal', 'aGlow', 'aCorner'],
  proxy: ['position'],
} as const;

/**
 * Livery families read by the paint shader. Each separately built piece carries one code, so codes never blend
 * across a triangle; aLivery holds the family's own coordinates.
 */
export const PART = {
  carbon: 0, // bare satin carbon
  body: 1, // livery from car position: nose tip, sweep, spine and panel lines
  halo: 2, // navy with the yellow top line; aLivery.x runs around the section, 0.25 on top
  wing: 3, // element: navy above, carbon below
  wingStripe: 4, // element with the red trailing edge stripe; aLivery.y runs along the chord, 1 at the trailing edge
  frontPlate: 5, // red outer face with a yellow top line, carbon inside
  rearPlate: 6, // navy outer face crossed by a red band, carbon inside
  lip: 7, // red inlet lips
  tcam: 8, // fluorescent roof camera
  interior: 9, // matte dark liner, headrest and ducts
  navy: 10, // plain navy: mirror housings, pylon
  suit: 11, // the driver's race suit
} as const;

/** Light groups driven by uniforms: the rain light blinks while harvesting, the amber mirror strips glow at low speed. */
export const LIGHT = { rear: 0, amber: 1 } as const;

/** Active aero groups in aFlap.x: each group turns as one piece about its hinge line, (aFlap.y, aFlap.z) at each x. */
export const FLAP = { none: 0, front: 1, rear: 2 } as const;
/** Turn of each group at aero01 = 1, negative to flatten (research car-2026 6.3, estimates). */
export const FLAP_OPEN = { front: -8 * DEG, rear: -22 * DEG } as const;

/** Drops every attribute a bin does not merge. */
export const keep = (geometry: BufferGeometry, names: readonly string[]) => {
  for (const name of Object.keys(geometry.attributes)) if (!names.includes(name)) geometry.deleteAttribute(name);
  return geometry;
};

/** Tags the piece for the paint bin: family, livery coordinates (from uv unless given), baked occlusion, no flap. */
export const paintPart = (
  geometry: BufferGeometry,
  part: number,
  zone = 1,
  livery?: (u: number, v: number, out: number[], position: Vector3) => void,
) => {
  setConst(geometry, 'aPart', [part]);
  const uv = geometry.getAttribute('uv');
  setBy(geometry, 'aLivery', 2, (p, _n, i, out) => {
    const u = uv ? uv.getX(i) : 0;
    const v = uv ? uv.getY(i) : 0;
    out[0] = u;
    out[1] = v;
    if (livery) livery(u, v, out, p);
  });
  bakeAO(geometry, zone);
  setConst(geometry, 'aFlap', [FLAP.none, 0, 0]);
  return keep(geometry, BIN_ATTRIBUTES.paint);
};

/** Makes a painted piece part of the active aero flap `group`; hinge gives the (z, y) of the group's hinge at span x. */
export const flapPart = (geometry: BufferGeometry, group: number, hinge: (x: number, out: Vector2) => Vector2) => {
  const at = new Vector2();
  return setBy(geometry, 'aFlap', 3, (p, _n, _i, out) => {
    hinge(p.x, at);
    out[0] = group;
    out[1] = at.y;
    out[2] = at.x;
  });
};

/** Tags the piece for the carbon bin; rigid pieces carry no skinning weight. */
export const carbonPart = (geometry: BufferGeometry, zone = 1, corner = 0, weight?: (i: number) => number) => {
  bakeAO(geometry, zone);
  setConst(geometry, 'aCorner', [corner]);
  setBy(geometry, 'aT', 1, (_p, _n, i, out) => {
    out[0] = weight ? weight(i) : 0;
  });
  return keep(geometry, BIN_ATTRIBUTES.carbon);
};

export const lightPart = (geometry: BufferGeometry, light: number) =>
  keep(setConst(geometry, 'aLight', [light]), BIN_ATTRIBUTES.lights);
