// Where the replay's television cameras stand. At each post round the lap every stand a crew could take is tried, on both
// sides of the road, at several heights and a little up or down the road, and the one that sees the car best is kept: a
// barrier or a fence between the lens and the car counts against it, and so does looking across the land inside a bend,
// where a street circuit has its buildings. The picture stays on board until the car comes into a stand's view and goes
// back there when it is lost. Worked out once, when a replay first asks.
import { Vector3 } from 'three';
import type { ITrack } from '../contracts';

export interface IStand {
  readonly s: number; // metres along the lap
  readonly d: number; // across it, left positive
  readonly up: number; // metres above the road
}

/** The picture from this metre of the lap to the next shot's: a stand's, or on board. */
export interface IShot {
  readonly from: number;
  readonly stand: IStand | null;
}

const HEIGHTS = [0.9, 2.4, 4.6, 6.5, 9.5];
const SHIFTS = [-24, 0, 24]; // metres along the lap from the post's middle
const INSIDE_M = 0.7; // the lens stands this far inside the barrier's face
const ROOF_M = 3.4; // under a tunnel's roof no stand is higher
const BARRIER = 1.15; // the solid part's height
const FENCE = 4.6; // and the catch fence's top
const CAR_M = 0.6; // the point of the car a picture needs
const WALL_STEP = 3;
const CAR_STEP = 9;
const LOOK = { back: 210, ahead: 90 }; // the barriers this far along the lap from a stand can come between
const OFF_ROAD_M = 9; // a view that leaves the road for longer than this has a building in it
const COST = {
  land: 0.8, // of a view hidden by one, against 1 for one behind a barrier
  fence: 0.4, // seen only through the mesh, against 1 for not at all
  near: 1.5, // the car would run over the crew
  high: 0.012, // a metre: low pictures have more speed in them
  again: 0.09, // the height of the last picture
  side: 0.04, // or its side of the road
};
const NEAR = { across: 2.6, under: 2.4 };
const LOST = 0.5; // through a fence is seen, across the land inside a bend or behind a barrier is not
const HELD_M = 45; // no picture is cut shorter than this
const PACE = { top: 85, slow: 18, grip: 30 }; // m/s, m/s²: a stretch weighs what the car spends in it

/**
 * The replay's shots round the lap: `posts` posts, the picture handed over at `reach` of the way between two, and every
 * `onboardEvery`th stretch on board.
 */
export const planShots = (track: ITrack, posts: number, reach: number, onboardEvery: number): readonly IShot[] => {
  const { length, tables } = track;
  const cell = (s: number) => Math.min(tables.count - 1, Math.floor(track.wrap(s)));
  const point = new Vector3();
  const at = (s: number, d: number) => track.toWorld(track.wrap(s), d, point);

  // both barriers as x, y, z every few metres
  const knots = Math.floor(length / WALL_STEP);
  const walls = ([1, -1] as const).map((side) => {
    const line = new Float32Array(knots * 3);
    for (let k = 0; k < knots; k++) {
      const s = (k * length) / knots;
      at(s, side > 0 ? tables.wallLeft[cell(s)] : -tables.wallRight[cell(s)]).toArray(line, k * 3);
    }
    return line;
  });
  const roof = track.sections.find((section) => section.id === 'tunnel');

  const shots: IShot[] = [];
  let last: IStand | undefined;
  const gap = length / posts;
  for (let post = 0; post < posts; post++) {
    const start = (post - 1 + reach) * gap;
    if (post % onboardEvery === onboardEvery - 1) {
      shots.push({ from: start, stand: null });
      continue;
    }
    let best: IStand | undefined;
    let bestCost = Infinity;
    let bestSeen: number[] = [];
    for (const shift of SHIFTS) {
      const s = track.wrap((post + 0.5) * gap + shift);
      for (const side of [1, -1] as const) {
        const d = side * ((side > 0 ? tables.wallLeft[cell(s)] : tables.wallRight[cell(s)]) - INSIDE_M);
        const { x: eyeX, y: eyeY, z: eyeZ } = at(s, d);
        const lost = new Float64Array(HEIGHTS.length);
        let time = 0;
        let near = Infinity;
        const views = HEIGHTS.map((): number[] => []);
        for (let carS = start; carS < start + gap; carS += CAR_STEP) {
          const i = cell(carS);
          const seconds = 1 / Math.min(PACE.top, Math.max(PACE.slow, Math.sqrt(PACE.grip / Math.max(1e-4, Math.abs(tables.curvature[i])))));
          const { x: carX, y: carY, z: carZ } = at(carS, tables.line[i]);
          const rx = carX - eyeX;
          const rz = carZ - eyeZ;
          time += seconds;
          near = Math.min(near, Math.hypot(rx, rz));
          const seen = new Float64Array(HEIGHTS.length);
          // where the line of sight leaves the road and comes back to it, as shares of its way
          const crossed: number[] = [];
          const first = Math.floor((s - LOOK.back) / WALL_STEP);
          const end = Math.floor((s + LOOK.ahead) / WALL_STEP);
          for (const wall of walls)
            for (let k = first; k < end; k++) {
              const a = (((k % knots) + knots) % knots) * 3;
              const b = ((((k + 1) % knots) + knots) % knots) * 3;
              const qx = wall[b] - wall[a];
              const qz = wall[b + 2] - wall[a + 2];
              const den = rx * qz - rz * qx;
              if (Math.abs(den) < 1e-9) continue;
              const cx = wall[a] - eyeX;
              const cz = wall[a + 2] - eyeZ;
              const t = (cx * qz - cz * qx) / den;
              const u = (cx * rz - cz * rx) / den;
              if (t <= 0.002 || t >= 0.998 || u < 0 || u >= 1) continue;
              crossed.push(t);
              for (let h = 0; h < HEIGHTS.length; h++) {
                const above = (eyeY + HEIGHTS[h]) * (1 - t) + (carY + CAR_M) * t - wall[a + 1];
                if (above < BARRIER) seen[h] = 1;
                else if (above < FENCE) seen[h] = Math.max(seen[h], COST.fence);
              }
            }
          crossed.sort((a, b) => a - b);
          let off = 0;
          for (let k = 0; k < crossed.length; k += 2) off += (crossed[k + 1] ?? 1) - crossed[k];
          const behind = off * Math.hypot(rx, rz) > OFF_ROAD_M ? COST.land : 0;
          for (let h = 0; h < HEIGHTS.length; h++) {
            const hidden = Math.max(seen[h], behind);
            lost[h] += hidden * seconds;
            views[h].push(hidden);
          }
        }
        const covered = roof !== undefined && s > roof.from - 8 && s < roof.to + 8;
        for (let h = 0; h < HEIGHTS.length; h++) {
          const up = HEIGHTS[h];
          if (covered && up > ROOF_M) continue;
          let cost = lost[h] / time + COST.high * up;
          if (near < NEAR.across && up < NEAR.under) cost += COST.near;
          if (last?.up === up) cost += COST.again;
          if (last && last.d * d > 0) cost += COST.side;
          if (cost >= bestCost) continue;
          bestCost = cost;
          best = { s, d, up };
          bestSeen = views[h];
        }
      }
    }
    // the longest stretch it keeps the car in view for
    let from = 0;
    let to = 0;
    for (let k = 0, run = 0; k < bestSeen.length; k++) {
      run = bestSeen[k] < LOST ? run + 1 : 0;
      if (run <= to - from) continue;
      to = k + 1;
      from = to - run;
    }
    if (!best || (to - from) * CAR_STEP < HELD_M) {
      shots.push({ from: start, stand: null });
      continue;
    }
    last = best;
    const early = from * CAR_STEP < HELD_M;
    if (!early) shots.push({ from: start, stand: null });
    shots.push({ from: early ? start : start + from * CAR_STEP, stand: best });
    if (gap - to * CAR_STEP >= HELD_M) shots.push({ from: start + to * CAR_STEP, stand: null });
  }
  return shots.map(({ from, stand }) => ({ from: track.wrap(from), stand })).sort((a, b) => a.from - b.from);
};
