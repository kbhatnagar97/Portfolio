// Corner rows from data.ts as the contract's ICorner, with zones that never overlap.
import type { ICorner } from '../contracts';
import { CORNERS } from './data';

const ZONE_LEAD_M = 60; // a corner without a braking point opens its zone this far before its marker
const ZONE_TAIL_M = 40;

/** Zones run from the braking point (or the marker less 60) to apex plus 40; where two touch, a braking zone keeps its start. */
export const buildCorners = (): ICorner[] => {
  const zones = CORNERS.map((row) => ({ row, from: row.brakeS ?? row.markerS - ZONE_LEAD_M, to: row.apexS + ZONE_TAIL_M }));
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
    sector: row.sector,
  }));
};
