// buildShortLap for a lap that runs clockwise: buildShortLap closes a lap by turning it once round anticlockwise, so the
// trace goes in mirrored east to west and the short lap comes out mirrored back. Left and right swap in the mirror.
import { buildShortLap, type ILapPlan, type IRealLap, type IShortLap, type TXZ } from '../layout';

const mirror = ([x, z]: readonly number[]): TXZ => [-x, z];

export const buildClockwiseShortLap = (real: IRealLap, plan: ILapPlan): IShortLap => {
  const lap = buildShortLap(
    { length: real.length, points: real.points.map(mirror), line: real.line.map((cm) => -cm) },
    { pieces: plan.pieces, links: plan.links.map((link) => ({ ...link, turn: link.turn === null ? null : -link.turn })) },
  );
  return {
    length: lap.length,
    points: lap.points.map(mirror),
    segments: lap.segments.map((segment) => ({ ...segment, turn: -segment.turn })),
    toLap: lap.toLap,
    keep: lap.keep,
    lineAt: (s) => -lap.lineAt(s),
    place: (s, d) => mirror(lap.place(s, -d)),
  };
};
