// Corner rows from data.ts turned into the contract's ICorner, with grading and kiss windows (gdd 6.3, 6.4).
// No corner zone crosses s 0, so plain comparisons hold.
import type { ICorner } from '../contracts';
import { CORNERS, TUNNEL_KISS } from './data';

const ZONE_LEAD_M = 60; // a zone without a brake point starts this far before the marker
const ZONE_TAIL_M = 60;
const KISS_M = 80;

/**
 * Graded zones run from the brake point to apex + 60, clipped at the next graded zone. Ungraded corners (T2, the
 * tunnel, T17) take what is left between graded zones, so cornerAt never sees two zones at one s.
 */
export const buildCorners = (): ICorner[] => {
  const spans = CORNERS.map((row) => {
    const kissFrom = row.apexS ?? TUNNEL_KISS.from;
    const kissTo = row.apexS === null ? TUNNEL_KISS.to : row.apexS + KISS_M;
    // the tunnel has no apex: its zone is its kiss window, so its grip covers the whole curve
    const from = row.apexS === null ? TUNNEL_KISS.from : (row.brakeS ?? row.markerS - ZONE_LEAD_M);
    const to = row.apexS === null ? TUNNEL_KISS.to : row.apexS + ZONE_TAIL_M;
    return { row, from, to, kissFrom, kissTo };
  });
  const graded = spans.filter((span) => span.row.graded);
  for (const span of graded) {
    const next = graded.find((other) => other.from > span.from);
    if (next) span.to = Math.min(span.to, next.from);
  }
  for (const span of spans.filter((s) => !s.row.graded)) {
    for (const g of graded) {
      if (g.to > span.from && g.from <= span.from) span.from = g.to;
      if (g.from < span.to && g.from > span.from) span.to = g.from;
    }
  }
  return spans.map(({ row, from, to, kissFrom, kissTo }) => ({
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
    kissFrom,
    kissTo,
    graded: row.graded,
    sector: row.sector,
  }));
};
