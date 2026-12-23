// Stone retaining walls under the pavements' outer edges wherever the ground falls away below them: the climb above
// the pool, the descent above the hairpin's exit, the harbour quays. The road ends its pavements 0.3 m down; these
// carry the face on down to the terrain the backdrop draws, so no road floats. masonry.ts lays their stones.
import { terrainFloor } from './backdrop';
import { quad, type IPaint, type TPoint, type TVec3 } from './geometry';
import { named, PAVEMENT_WIDTH, type IKit, type TSide } from './kit';
import { noise2 } from './noise';
import { WATER_Y } from './site';

const PROUD = 0.02; // in front of the pavement's own outer face, which it overlaps from TOP down to 0.3 m
const BEHIND_BARRIER = 0.6; // where the hairpin's legs stack, the upper leg's wall comes down this far behind the lower leg's barrier face
const TOP = 0.2; // metres below the road surface
const HANG = 0.3; // the pavement's face covers this much drop by itself
const STEP = 2;
const COURSE = 1.3; // one band of stonework
const STONE = '#c8bead';
const PARTS = 4;

const retainingWall = (side: TSide, part: number) => (kit: IKit) => {
  const tunnel = kit.track.sections.find((section) => section.id === 'tunnel');
  const covered = (s: number) => tunnel !== undefined && s > tunnel.from - STEP && s < tunnel.to + STEP;
  const column = (s: number) => {
    const wall = kit.wall(s, side);
    const d = side * kit.reach(s, side, wall, wall + PAVEMENT_WIDTH + PROUD, BEHIND_BARRIER);
    const top = kit.point(s, d);
    top.y -= TOP;
    const outward = kit.point(s, d + side).sub(kit.point(s, d)).setY(0).normalize();
    const bottom = Math.max(terrainFloor(kit.site, top.x, top.z) - 0.3, WATER_Y - 0.5);
    return { top, bottom, outward, hangs: top.y - bottom > HANG };
  };
  const span = kit.track.length / PARTS;
  const from = Math.round((part * span) / STEP) * STEP;
  const to = Math.round(((part + 1) * span) / STEP) * STEP; // the last part closes the lap through s % length
  let a = column(from);
  for (let s = from + STEP; s <= to; s += STEP) {
    const b = column(s % kit.track.length);
    if ((a.hangs || b.hangs) && !covered(s)) {
      // courses across the pair of columns, as many as the taller one needs
      const courses = Math.max(1, Math.ceil(Math.max(a.top.y - a.bottom, b.top.y - b.bottom) / COURSE));
      const normal: TVec3 = [(a.outward.x + b.outward.x) / 2, 0, (a.outward.z + b.outward.z) / 2];
      const at = (c: typeof a, k: number): TVec3 => [c.top.x, c.bottom + ((c.top.y - c.bottom) * k) / courses, c.top.z];
      // metres along the wall and down from its top, where masonry.ts lays the stones
      const laid = (c: typeof a, along: number, k: number): TPoint => [along, ((c.top.y - c.bottom) * (courses - k)) / courses];
      for (let k = 0; k < courses; k++) {
        // one stone tone drifting slowly along the wall, the lower courses darkened by damp and grime
        const paint: IPaint = { colour: kit.paint(STONE).colour, extras: [1, 1] };
        paint.colour.multiplyScalar((0.92 + 0.12 * noise2(s / 24, side * 13)) * (0.78 + (0.22 * (k + 1)) / courses));
        const from = s - STEP;
        quad(kit.matte, [at(a, k), at(b, k), at(b, k + 1), at(a, k + 1)], normal, paint, [laid(a, from, k), laid(b, s, k), laid(b, s, k + 1), laid(a, from, k + 1)]);
      }
    }
    a = b;
  }
};

/** A share of the lap on one side per load job. */
export const RETAINING: readonly ((kit: IKit) => void)[] = Array.from({ length: 2 * PARTS }, (_, k) =>
  named(`${k % 2 ? 'right' : 'left'} retaining wall, part ${Math.floor(k / 2) + 1}`, retainingWall(k % 2 ? -1 : 1, Math.floor(k / 2))),
);
