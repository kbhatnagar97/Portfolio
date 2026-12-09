#!/usr/bin/env node
// Turns the circuit centreline GeoJSON into src/race/track/centreline.json (gdd 14.1, research/monaco.md 1.3).
// Source: github.com/bacinger/f1-circuits, circuits/mc-1929.geojson, MIT licence, Copyright (c) 2019-2025 Tomislav Bacinger.
// Every property of the source is dropped; only our own fields are written.
//
//   node scripts/race/centreline.mjs <path to monaco.geojson> > src/race/track/centreline.json
//
// Steps: drop the repeated closing point, insert the control line and start there, project to local metres (x east,
// z minus north) rounded to 0.1 m, keep clockwise race order. The hand trace then goes through a spline, a 1 m
// resample and a Gaussian smoothing of the positions (monaco.md 1.3 step 7): without it the spline kinks to 6 to 9 m
// radius at trace points where the corners measure 15 to 20 m, and the inside barriers fold over. The smoothed loop
// is resampled every 5 m and written in centimetres as the runtime spline's control points.
//
// Racing line (gdd 14.1 asks for an elastic band, ±6 m stencil, 600 iterations, then a 15 m moving average, inside
// bounds of the edge half width less 1.4 m). Measured on this trace, that band settles on the shortest path, which
// hugs every inside edge tighter than the centreline itself; pulled on curvature instead it never reached an apex
// (Sainte Dévote's stayed 2.9 m off the inside bound), and the moving average cut apexes by up to 2.6 m more. So the
// line is Rémi Coulom's K1999 relaxation (the TORCS robot, 2000) inside the same bounds: each point moves sideways
// until its curvature is the distance weighted mean of its neighbours', from 128 m spacing down to 2 m, which gives
// the outside, apex, outside shape with curvature that ramps instead of steps. The car starts on the line (gdd 8.1),
// so it is pinned through the pole slot for 4 m either side of s 0.
//
// Output: length (the trace's metres, the s frame of all design data), points [x, z], and the racing line as lateral
// offsets in centimetres (positive left) at N equal steps of about 2 m. The spline maths mirror three.js
// CatmullRomCurve3 ('centripetal', closed) and Curve.getUtoTmapping with 8000 arc length divisions, so a step here
// lands on the same s as the runtime tables.

import { readFileSync } from 'node:fs';
import { GRID, roadWidth } from '../../src/race/track/data.ts';

const CONTROL = { lon: 7.421238, lat: 43.735245 };
const M_PER_DEG = { lon: 80562.0, lat: 111107.1 };
const ARC_DIVISIONS = 8000;
const SMOOTH = { denseM: 1, sigmaM: 8, controlM: 5, hairpin: { from: 1225, to: 1290, blendM: 20, sigmaM: 3 } };
const LINE_STEP_M = 2;
const LINE = { margin: 1.4, coarsestStep: 64, sweeps: 100, securityRadiusM: 100 };
const GRID_PIN_M = 4;

const round1 = (v) => Math.round(v * 10) / 10 + 0; // + 0 turns -0 into 0
const round2 = (v) => Math.round(v * 100) / 100 + 0;

const readPolyline = (path) => {
  const geo = JSON.parse(readFileSync(path, 'utf8'));
  const coords = geo.features[0].geometry.coordinates;
  const [first, last] = [coords[0], coords[coords.length - 1]];
  // a repeated closing point is a zero length segment, which gives a NaN tangent in a closed spline
  const open = first[0] === last[0] && first[1] === last[1] ? coords.slice(0, -1) : coords;
  return open.map(([lon, lat]) => ({ x: (lon - CONTROL.lon) * M_PER_DEG.lon, n: (lat - CONTROL.lat) * M_PER_DEG.lat }));
};

/** Inserts the control line (the origin) on its nearest segment and rotates the loop to start there. */
const startAtControlLine = (pts) => {
  let best = { i: 0, dist: Infinity, along: 0 };
  let walked = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const [dx, dn] = [b.x - a.x, b.n - a.n];
    const len = Math.hypot(dx, dn);
    const t = Math.max(0, Math.min(1, -(a.x * dx + a.n * dn) / (len * len)));
    const dist = Math.hypot(a.x + dx * t, a.n + dn * t);
    if (dist < best.dist) best = { i, dist, along: walked + t * len };
    walked += len;
  }
  const rotated = [{ x: 0, n: 0 }, ...pts.slice(best.i + 1), ...pts.slice(0, best.i + 1)];
  return { pts: rotated, offTrace: best.dist, fromFileStart: best.along };
};

const signedArea = (pts) => pts.reduce((sum, a, i) => {
  const b = pts[(i + 1) % pts.length];
  return sum + (a.x * b.n - b.x * a.n) / 2;
}, 0);

// three.js CubicPoly.initNonuniformCatmullRom and calc, for one coordinate
const centripetal = (x0, x1, x2, x3, dt0, dt1, dt2, w) => {
  const t1 = ((x1 - x0) / dt0 - (x2 - x0) / (dt0 + dt1) + (x2 - x1) / dt1) * dt1;
  const t2 = ((x2 - x1) / dt1 - (x3 - x1) / (dt1 + dt2) + (x3 - x2) / dt2) * dt1;
  const c2 = -3 * x1 + 3 * x2 - 2 * t1 - t2;
  const c3 = 2 * x1 - 2 * x2 + t1 + t2;
  return x1 + t1 * w + c2 * w * w + c3 * w * w * w;
};

/** Closed centripetal Catmull Rom over [x, z] points, parameterised like CatmullRomCurve3.getPoint(t). */
const makeSpline = (points) => {
  const l = points.length;
  const pointAt = (t) => {
    const p = l * t;
    let i = Math.floor(p);
    const w = p - i;
    i += i > 0 ? 0 : (Math.floor(Math.abs(i) / l) + 1) * l;
    const [p0, p1, p2, p3] = [points[(i - 1) % l], points[i % l], points[(i + 1) % l], points[(i + 2) % l]];
    const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
    let [dt0, dt1, dt2] = [d2(p0, p1) ** 0.25, d2(p1, p2) ** 0.25, d2(p2, p3) ** 0.25];
    if (dt1 < 1e-4) dt1 = 1.0;
    if (dt0 < 1e-4) dt0 = dt1;
    if (dt2 < 1e-4) dt2 = dt1;
    return [0, 1].map((k) => centripetal(p0[k], p1[k], p2[k], p3[k], dt0, dt1, dt2, w));
  };
  const lengths = [0];
  let last = pointAt(0);
  for (let k = 1; k <= ARC_DIVISIONS; k++) {
    const cur = pointAt(k / ARC_DIVISIONS);
    lengths.push(lengths[k - 1] + Math.hypot(cur[0] - last[0], cur[1] - last[1]));
    last = cur;
  }
  // Curve.getUtoTmapping: binary search on the arc length table, then linear inside the division
  const uToT = (u) => {
    const target = u * lengths[ARC_DIVISIONS];
    let [low, high] = [0, ARC_DIVISIONS];
    while (low <= high) {
      const i = Math.floor(low + (high - low) / 2);
      const cmp = lengths[i] - target;
      if (cmp < 0) low = i + 1;
      else if (cmp > 0) high = i - 1;
      else { high = i; break; }
    }
    const i = high;
    if (lengths[i] === target) return i / ARC_DIVISIONS;
    return (i + (target - lengths[i]) / (lengths[i + 1] - lengths[i])) / ARC_DIVISIONS;
  };
  // Curve.getTangent: a central difference of 0.0001 in t
  const tangentAt = (t) => {
    const [a, b] = [pointAt(Math.max(0, t - 0.0001)), pointAt(Math.min(1, t + 0.0001))];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  };
  return { pointAt, uToT, tangentAt, length: lengths[ARC_DIVISIONS] };
};

/** Smoothing width at s: the hairpin keeps a light touch so its round 11 m radius does not shrink. */
const sigmaAt = (s) => {
  const { from, to, blendM } = SMOOTH.hairpin;
  const outside = Math.max(from - s, s - to, 0);
  const w = Math.max(0, 1 - outside / blendM);
  return SMOOTH.sigmaM + (SMOOTH.hairpin.sigmaM - SMOOTH.sigmaM) * w;
};

/** Resamples the trace's spline every metre, smooths the positions with a Gaussian, then resamples every 5 m. */
const smoothTrace = (raw, length) => {
  const n = Math.round(raw.length / SMOOTH.denseM);
  const dense = Array.from({ length: n }, (_, i) => raw.pointAt(raw.uToT(i / n)));
  const smooth = dense.map((_, i) => {
    const sigma = sigmaAt((i * length) / n) / SMOOTH.denseM;
    const reach = Math.ceil(3 * sigma);
    const sum = [0, 0];
    let total = 0;
    for (let j = -reach; j <= reach; j++) {
      const w = Math.exp(-0.5 * (j / sigma) ** 2);
      const p = dense[(i + j + n) % n];
      sum[0] += w * p[0];
      sum[1] += w * p[1];
      total += w;
    }
    return [sum[0] / total, sum[1] / total];
  });
  const walked = [0];
  for (let i = 0; i < n; i++) {
    const [a, b] = [smooth[i], smooth[(i + 1) % n]];
    walked.push(walked[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const count = Math.round(walked[n] / SMOOTH.controlM);
  let i = 0;
  return Array.from({ length: count }, (_, k) => {
    const target = (k * walked[n]) / count;
    while (walked[i + 1] < target) i++;
    const f = (target - walked[i]) / (walked[i + 1] - walked[i]);
    const [a, b] = [smooth[i], smooth[(i + 1) % n]];
    return [round2(a[0] + (b[0] - a[0]) * f), round2(a[1] + (b[1] - a[1]) * f)];
  });
};

/** Signed inverse radius of the circle through a, b and c; positive when the path a, b, c turns left. */
const inverseRadius = (ax, az, bx, bz, cx, cz) => {
  const [x1, z1, x2, z2, x3, z3] = [cx - bx, cz - bz, ax - bx, az - bz, cx - ax, cz - az];
  const det = x2 * z1 - x1 * z2; // x1 y2 - x2 y1 with y north, that is -z
  return (2 * det) / Math.sqrt((x1 * x1 + z1 * z1) * (x2 * x2 + z2 * z2) * (x3 * x3 + z3 * z3));
};

/** K1999 relaxation inside the edges less 1.4 m (see the header); lateral offsets in metres, positive left. */
const racingLine = (spline, length, count) => {
  const nodes = Array.from({ length: count }, (_, k) => {
    const t = spline.uToT(k / count);
    const [x, z] = spline.pointAt(t);
    const [tx, tz] = spline.tangentAt(t);
    const s = (k * length) / count;
    const half = roadWidth(s, length) / 2;
    // the car starts on the line, so the line runs straight through the pole slot on the left
    const pin = Math.min(s, length - s) <= GRID_PIN_M ? 0.5 - GRID.columnD / (2 * half) : null;
    // lane 0 is the left edge and lane 1 the right; left = up x tangent = (tz, -tx)
    return { lx: x + tz * half, lz: z - tx * half, ex: -2 * tz * half, ez: 2 * tx * half, width: 2 * half, pin };
  });
  const lane = Float64Array.from(nodes, (n) => n.pin ?? 0.5);
  const px = new Float64Array(count);
  const pz = new Float64Array(count);
  const place = (i) => {
    const n = nodes[i];
    px[i] = n.lx + n.ex * lane[i];
    pz[i] = n.lz + n.ez * lane[i];
  };
  for (let i = 0; i < count; i++) place(i);
  const curvature = (a, b, c) => inverseRadius(px[a], pz[a], px[b], pz[b], px[c], pz[c]);

  /** Puts point i on the chord from prev to next, takes one Newton step to the target curvature, then keeps the margins. */
  const adjust = (prev, i, next, target, security) => {
    const n = nodes[i];
    if (n.pin !== null) return;
    const [cx, cz] = [px[next] - px[prev], pz[next] - pz[prev]];
    const onChord = -((n.lx - px[prev]) * cz - (n.lz - pz[prev]) * cx) / (n.ex * cz - n.ez * cx);
    lane[i] = Math.max(-0.2, Math.min(1.2, onChord));
    place(i);
    const dLane = 0.0001;
    const slope = inverseRadius(px[prev], pz[prev], px[i] + dLane * n.ex, pz[i] + dLane * n.ez, px[next], pz[next]) / dLane;
    if (slope > 1e-5) lane[i] += target / slope;
    const margin = Math.min(0.5, (LINE.margin + security) / n.width);
    lane[i] = Math.max(margin, Math.min(1 - margin, lane[i]));
    place(i);
  };

  for (let stride = LINE.coarsestStep; stride >= 1; stride /= 2) {
    const active = Math.floor(count / stride);
    const at = (j) => (((j % active) + active) % active) * stride;
    for (let sweep = 0; sweep < LINE.sweeps; sweep++) {
      for (let j = 0; j < active; j++) {
        const [prevprev, prev, i, next, nextnext] = [at(j - 2), at(j - 1), at(j), at(j + 1), at(j + 2)];
        const toPrev = Math.hypot(px[i] - px[prev], pz[i] - pz[prev]);
        const toNext = Math.hypot(px[i] - px[next], pz[i] - pz[next]);
        const target = (toNext * curvature(prevprev, prev, i) + toPrev * curvature(i, next, nextnext)) / (toPrev + toNext);
        // a coarse chord cuts a corner by its sagitta, so coarse passes keep that much further from the edges
        adjust(prev, i, next, target, (toPrev * toNext) / (8 * LINE.securityRadiusM));
      }
    }
    if (stride === 1) break;
    // the points between two active ones get curvature interpolated between theirs
    for (let j = 0; j < active; j++) {
      const [prev, a, b, next] = [at(j - 1), at(j), at(j + 1), at(j + 2)];
      const span = (b - a + count) % count;
      const [ca, cb] = [curvature(prev, a, b), curvature(a, b, next)];
      for (let k = 1; k < span; k++) adjust(a, (a + k) % count, b, ca + ((cb - ca) * k) / span, 0);
    }
  }
  return Array.from(lane, (l, i) => (0.5 - l) * nodes[i].width);
};

const format = (out) => {
  const rows = (items, perRow) => Array.from({ length: Math.ceil(items.length / perRow) }, (_, r) => items.slice(r * perRow, (r + 1) * perRow).join(','));
  return [
    '{',
    `  "length": ${out.length},`,
    '  "points": [',
    rows(out.points.map(([x, z]) => `[${x},${z}]`), 8).map((r) => `    ${r}`).join(',\n'),
    '  ],',
    '  "line": [',
    rows(out.line, 24).map((r) => `    ${r}`).join(',\n'),
    '  ]',
    '}',
    '',
  ].join('\n');
};

const main = () => {
  const path = process.argv[2];
  if (!path) throw new Error('usage: node scripts/race/centreline.mjs <monaco.geojson> > src/race/track/centreline.json');
  const start = startAtControlLine(readPolyline(path));
  // clockwise seen from above is the race direction: negative signed area with x east and n north
  const ordered = signedArea(start.pts) < 0 ? start.pts : [start.pts[0], ...start.pts.slice(1).reverse()];
  // s is measured on the unrounded trace, the frame every s in the design data was taken in; truncated, it reads
  // 3,327.1 m (3,327.185) as in the research and the design
  const measured = ordered.reduce((sum, p, i) => {
    const q = ordered[(i + 1) % ordered.length];
    return sum + Math.hypot(q.x - p.x, q.n - p.n);
  }, 0);
  const length = Math.floor(measured * 10) / 10;
  const trace = makeSpline(ordered.map(({ x, n }) => [round1(x), round1(-n)]));
  const points = smoothTrace(trace, length);
  const spline = makeSpline(points);
  const count = Math.round(length / LINE_STEP_M);
  const line = racingLine(spline, length, count).map((d) => Math.trunc(d * 100) + 0); // toward the centre, so a bound stays a bound
  process.stderr.write(
    `control line ${start.offTrace.toFixed(2)} m off the trace, ${start.fromFileStart.toFixed(1)} m from the file start; ` +
      `trace ${ordered.length} points, polyline ${length} m, spline ${trace.length.toFixed(2)} m; smoothed ${points.length} points ` +
      `starting ${Math.hypot(...points[0]).toFixed(3)} m from the origin, spline ${spline.length.toFixed(2)} m; ` +
      `line ${count} steps of ${(length / count).toFixed(4)} m\n`,
  );
  process.stdout.write(format({ length, points, line }));
};

main();
