// Builds a venue's ITrack from its lap design. sample, toWorld and project never allocate: they run every fixed step.
import type { ICorner, ISector, ITrack, ITrackSample, TSectorIndex } from '../contracts';
import { buildCorners } from './corners';
import type { ILapDesign } from './design';
import { buildTables } from './tables';

const PROJECT_WINDOW_M = 25;
const PROJECT_REFINE_STEPS = 24; // bisection inside a 2 m bracket: about 0.1 mm

export const buildTrack = (design: ILapDesign): ITrack => {
  const { length } = design;
  const [sector2, sector3] = [design.sectors[1], design.sectors[2]];
  const sectorOf = (s: number): TSectorIndex => (s < sector2 ? 0 : s < sector3 ? 1 : 2);
  const built = buildCorners(design.corners, sectorOf);
  const { tables, apexKmh, straights } = buildTables(design, built);
  const corners: readonly ICorner[] = built.map((c, i) => (c.apexKmh === null ? { ...c, apexKmh: apexKmh[i] } : c));
  const { count, x, y, z, heading, curvature, grade, edgeLeft, edgeRight, wallLeft, wallRight, line, grip } = tables;
  const last = count - 1;
  const lastCell = length - last; // the final cell runs from s = count - 1 to the line, shorter than 1 m

  const sectors: readonly [ISector, ISector, ISector] = [
    { index: 0, name: 'Sector 1', from: 0, to: sector2 },
    { index: 1, name: 'Sector 2', from: sector2, to: sector3 },
    { index: 2, name: 'Sector 3', from: sector3, to: length },
  ];

  const wrap = (s: number) => {
    const w = ((s % length) + length) % length;
    return w >= length ? 0 : w;
  };
  const delta = (from: number, to: number) => {
    const d = wrap(to - from);
    return d > length / 2 ? d - length : d;
  };
  const { grid: g } = design;
  const grid = Array.from({ length: g.slots }, (_, i) => wrap(g.poleS - i * g.spacing));
  const gridD = Array.from({ length: g.slots }, (_, i) => (i % 2 === 0 ? g.columnD : -g.columnD));

  // typed arrays, because V8 boxes a double held in a closure variable on every write
  const cell = new Int32Array(2);
  const frac = new Float64Array(1);
  const locate = (s: number) => {
    const w = wrap(s);
    const i = Math.min(Math.floor(w), last);
    cell[0] = i;
    cell[1] = i === last ? 0 : i + 1;
    frac[0] = (w - i) / (i === last ? lastCell : 1);
    return w;
  };
  const lerp = (t: Float32Array) => t[cell[0]] + (t[cell[1]] - t[cell[0]]) * frac[0];
  const lerpHeading = () => {
    const a = heading[cell[0]];
    let d = heading[cell[1]] - a;
    if (d > Math.PI) d -= 2 * Math.PI;
    else if (d < -Math.PI) d += 2 * Math.PI;
    return a + d * frac[0];
  };

  // longhand: V8 stops inlining helpers in a function this size, and boxes every double crossing a call it did not inline
  const sample = (s: number, out: ITrackSample) => {
    const w = wrap(s);
    const i = Math.min(Math.floor(w), last);
    const j = i === last ? 0 : i + 1;
    const f = (w - i) / (i === last ? lastCell : 1);
    let dh = heading[j] - heading[i];
    if (dh > Math.PI) dh -= 2 * Math.PI;
    else if (dh < -Math.PI) dh += 2 * Math.PI;
    const h = heading[i] + dh * f;
    const gr = grade[i] + (grade[j] - grade[i]) * f;
    const sin = Math.sin(h);
    const cos = Math.cos(h);
    const norm = 1 / Math.sqrt(1 + gr * gr);
    const tx = -sin * norm;
    const ty = gr * norm;
    const tz = -cos * norm;
    out.s = w;
    out.position.x = x[i] + (x[j] - x[i]) * f;
    out.position.y = y[i] + (y[j] - y[i]) * f;
    out.position.z = z[i] + (z[j] - z[i]) * f;
    out.tangent.x = tx;
    out.tangent.y = ty;
    out.tangent.z = tz;
    out.left.x = -cos;
    out.left.y = 0;
    out.left.z = sin;
    // up = tangent x left
    out.up.x = ty * sin;
    out.up.y = tz * -cos - tx * sin;
    out.up.z = ty * cos;
    out.heading = h;
    out.curvature = curvature[i] + (curvature[j] - curvature[i]) * f;
    out.grade = gr;
    out.edgeLeft = edgeLeft[i] + (edgeLeft[j] - edgeLeft[i]) * f;
    out.edgeRight = edgeRight[i] + (edgeRight[j] - edgeRight[i]) * f;
    out.wallLeft = wallLeft[i] + (wallLeft[j] - wallLeft[i]) * f;
    out.wallRight = wallRight[i] + (wallRight[j] - wallRight[i]) * f;
    out.line = line[i] + (line[j] - line[i]) * f;
    out.grip = grip[i] + (grip[j] - grip[i]) * f;
    out.sector = w < sector2 ? 0 : w < sector3 ? 1 : 2;
    return out;
  };

  const toWorld: ITrack['toWorld'] = (s, d, out) => {
    locate(s);
    const h = lerpHeading();
    return out.set(lerp(x) - d * Math.cos(h), lerp(y), lerp(z) + d * Math.sin(h));
  };

  // horizontal offset of p along the track direction at s: positive while s is still behind p's foot point
  const along = (px: number, pz: number, s: number) => {
    locate(s);
    const h = lerpHeading();
    return -(px - lerp(x)) * Math.sin(h) - (pz - lerp(z)) * Math.cos(h);
  };

  const project: ITrack['project'] = (p, hintS, out) => {
    let best = hintS;
    let bestD2 = Infinity;
    for (let k = -PROJECT_WINDOW_M; k <= PROJECT_WINDOW_M; k++) {
      locate(hintS + k);
      const dx = p.x - lerp(x);
      const dz = p.z - lerp(z);
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = hintS + k;
      }
    }
    let lo = best - 1;
    let hi = best + 1;
    for (let k = 0; k < PROJECT_REFINE_STEPS; k++) {
      const mid = (lo + hi) / 2;
      if (along(p.x, p.z, mid) > 0) lo = mid;
      else hi = mid;
    }
    const s = locate((lo + hi) / 2);
    const h = lerpHeading();
    out.s = s;
    out.d = -(p.x - lerp(x)) * Math.cos(h) + (p.z - lerp(z)) * Math.sin(h);
    out.height = p.y - lerp(y);
    return out;
  };

  const inside = (s: number, from: number, to: number) => wrap(s - from) <= wrap(to - from);
  const cornerAt = (s: number): ICorner | null => {
    for (const c of corners) if (inside(s, c.zoneFrom, c.zoneTo)) return c;
    return null;
  };
  const nextCorner = (s: number): ICorner => {
    let best = corners[0];
    let bestAhead = Infinity;
    for (const c of corners) {
      const ahead = wrap(c.markerS - s);
      if (ahead > 0 && ahead < bestAhead) {
        bestAhead = ahead;
        best = c;
      }
    }
    return best;
  };

  return {
    length, tables, sectors, corners, sections: design.sections, straights, landmarks: design.landmarks, grid, gridD,
    wrap, delta, sample, toWorld, project, cornerAt, nextCorner,
  };
};
