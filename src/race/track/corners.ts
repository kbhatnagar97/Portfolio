// A design's corner rows as the contract's ICorner, with zones that never overlap.
import type { ICorner, TSectorIndex } from '../contracts';
import type { ICornerRow } from './design';

const ZONE_LEAD_M = 60; // a corner without a braking point opens its zone this far before its marker
const ZONE_TAIL_M = 40;

/** Zones run from the braking point (or the marker less 60) to apex plus 40; where two touch, a braking zone keeps its start. */
export const buildCorners = (rows: readonly ICornerRow[], sectorOf: (s: number) => TSectorIndex): ICorner[] => {
  const zones = rows.map((row) => ({ row, from: row.brakeS ?? row.markerS - ZONE_LEAD_M, to: row.apexS + ZONE_TAIL_M }));
  for (let k = 0; k + 1 < zones.length; k++) {
    const [a, b] = [zones[k], zones[k + 1]];
    if (a.to <= b.from) continue;
    if (b.row.brakeS !== null) a.to = b.from;
    else b.from = a.to;
  }
  return zones.map(({ row, from, to }) => ({
    id: row.id,
    label: row.label,
    name: row.name,
    turns: row.turns,
    markerS: row.markerS,
    apexS: row.apexS,
    apexKmh: row.apexKmh,
    brakeS: row.brakeS,
    zoneFrom: from,
    zoneTo: to,
    sector: sectorOf(row.markerS),
  }));
};
