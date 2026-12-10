// Cuts a short lap from a real one: pieces of the real lap keep their exact shape and racing line, and links of
// straight, arc and straight join them. Pure data in and out, so Node runs it too.

export type TXZ = readonly [number, number];

/** The committed trace of a real lap (centreline.json). */
export interface IRealLap {
  readonly length: number; // real s runs from 0 to length
  readonly points: readonly (readonly number[])[]; // [x, z] about 5 m apart, the first on the control line
  readonly line: readonly number[]; // racing line in centimetres, left positive, at equal steps of s
}

/** A stretch of the real lap kept whole, real s; from above to wraps through the control line. */
export interface ILapPiece {
  readonly id: string;
  readonly from: number;
  readonly to: number;
}

/**
 * The join after a piece: a straight, an arc of turn degrees (left positive) and radius metres, a straight. In a plan
 * exactly one turn and two straights are null: the builder solves them so the lap closes.
 */
export interface ILapLink {
  readonly id: string;
  readonly before: number | null;
  readonly turn: number | null;
  readonly radius: number;
  readonly after: number | null;
  readonly width: number; // edge line to edge line
}

/** Pieces in lap order, the first holding the control line; link i joins piece i to the next one. */
export interface ILapPlan {
  readonly pieces: readonly ILapPiece[];
  readonly links: readonly ILapLink[];
}

/** A piece or link of the built lap in lap s; from above to wraps through the control line. */
export interface ILapSegment {
  readonly id: string;
  readonly kind: 'piece' | 'link';
  readonly from: number;
  readonly to: number;
  readonly realFrom: number; // pieces: the real s at from
  readonly arcFrom: number; // links: where the arc starts and ends
  readonly arcTo: number;
  readonly turn: number; // links: radians, left positive, solved
  readonly radius: number;
  readonly width: number; // links only
}

export interface IShortLap {
  readonly length: number;
  readonly points: readonly TXZ[]; // about 5 m apart, the first on the control line
  readonly segments: readonly ILapSegment[]; // lap order, the first holds s 0
  toLap(realS: number): number; // NaN where the real lap is cut
  keep(from: number, to: number): readonly (readonly [number, number])[]; // the parts of a real stretch kept, in lap s
  lineAt(s: number): number; // racing line at lap s, metres, left positive
  place(s: number, d: number): TXZ; // the ground point at lap s, d to the left of the centreline
}

const TAU = Math.PI * 2;
const STEP_M = 5;
const LINE_MARGIN_M = 1.6; // the link line keeps this far inside the edge line, as the real line does
const APEX_MIN_TURN = (5 * Math.PI) / 180; // gentler links keep a straight blend
const FULL_APEX_TURN = Math.PI / 4; // links turning this much or more use the full width
const TURN_IN_M = 50;
const TRACK_OUT_M = 60;
const BLEND_MIN_M = 25; // a link line knot closer than this to the link's end is dropped

const wrapPi = (a: number) => a - TAU * Math.round(a / TAU);
const smoothstep = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

interface IPose {
  x: number;
  z: number;
  a: number; // direction: 0 along +z, increasing as the road turns left
}

interface ITransform {
  readonly cos: number;
  readonly sin: number;
  readonly tx: number;
  readonly tz: number;
}

const IDENTITY: ITransform = { cos: 1, sin: 0, tx: 0, tz: 0 };
const apply = (t: ITransform, [x, z]: readonly number[]): TXZ => [x * t.cos + z * t.sin + t.tx, z * t.cos - x * t.sin + t.tz];
/** Rotates by rho about the origin, then moves so that the point lands on the pose. */
const transformTo = ([x, z]: readonly number[], rho: number, to: IPose): ITransform => {
  const cos = Math.cos(rho);
  const sin = Math.sin(rho);
  return { cos, sin, tx: to.x - (x * cos + z * sin), tz: to.z - (z * cos - x * sin) };
};

/** Real s, headings and racing line of the committed trace. */
const readReal = (real: IRealLap) => {
  const { points } = real;
  const n = points.length;
  const cum = new Float64Array(n + 1);
  for (let i = 1; i <= n; i++) {
    const [a, b] = [points[i - 1], points[i % n]];
    cum[i] = cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const scale = real.length / cum[n]; // real s per metre of the polyline
  const at = (i: number) => points[((i % n) + n) % n];
  const sOf = (i: number) => cum[((i % n) + n) % n] * scale;
  const wrapReal = (s: number) => ((s % real.length) + real.length) % real.length;
  const indexNear = (s: number) => {
    const target = wrapReal(s) / scale;
    let i = 0;
    while (i < n && cum[i + 1] < target) i++;
    return target - cum[i] < cum[i + 1] - target ? i : (i + 1) % n;
  };
  const headingOf = (i: number) => {
    const [a, b] = [at(i - 1), at(i + 1)];
    return Math.atan2(b[0] - a[0], b[1] - a[1]);
  };
  // the committed line is centimetres at equal steps: a uniform Catmull Rom between them, as the real lap's tables read it
  const lineAt = (s: number) => {
    const steps = real.line.length;
    const k = (wrapReal(s) / real.length) * steps;
    const i = Math.floor(k);
    const t = k - i;
    const p = (j: number) => real.line[(((i + j) % steps) + steps) % steps] / 100;
    const [p0, p1, p2, p3] = [p(-1), p(0), p(1), p(2)];
    return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
  };
  return { n, at, sOf, indexNear, headingOf, lineAt, scale, wrapReal };
};

/** Straight, arc, straight from a pose; samples about 5 m apart after the first point, the last one on the end pose. */
const walkLink = (from: IPose, before: number, turn: number, radius: number, after: number) => {
  const samples: TXZ[] = [];
  const pose: IPose = { ...from };
  const straight = (len: number) => {
    const steps = Math.ceil(len / STEP_M);
    const [x0, z0] = [pose.x, pose.z];
    for (let k = 1; k <= steps; k++) samples.push([x0 + (Math.sin(pose.a) * len * k) / steps, z0 + (Math.cos(pose.a) * len * k) / steps]);
    pose.x += Math.sin(pose.a) * len;
    pose.z += Math.cos(pose.a) * len;
  };
  straight(before);
  const side = Math.sign(turn);
  // left of direction a is (cos a, -sin a); the centre lies on the side the road turns to
  const cx = pose.x + side * radius * Math.cos(pose.a);
  const cz = pose.z - side * radius * Math.sin(pose.a);
  const arcAt = (a: number): TXZ => [cx - side * radius * Math.cos(a), cz + side * radius * Math.sin(a)];
  const a0 = pose.a;
  const steps = Math.ceil((radius * Math.abs(turn)) / STEP_M);
  for (let k = 1; k <= steps; k++) samples.push(arcAt(a0 + (turn * k) / steps));
  pose.a = a0 + turn;
  [pose.x, pose.z] = arcAt(pose.a);
  straight(after);
  return { samples, end: pose };
};

/** Lateral line along a link: from the piece before, out wide, to the apex at the arc's middle, out wide, into the next piece. */
const linkLine = (len: number, arcFrom: number, arcTo: number, turn: number, width: number, dIn: number, dOut: number) => {
  const knots: [number, number][] = [[0, dIn]];
  if (Math.abs(turn) >= APEX_MIN_TURN) {
    const side = Math.sign(turn);
    const reach = (width / 2 - LINE_MARGIN_M) * Math.min(1, Math.abs(turn) / FULL_APEX_TURN);
    if (arcFrom - TURN_IN_M > BLEND_MIN_M) knots.push([arcFrom - TURN_IN_M, -side * reach]);
    // ends already further inside than the reach keep their line through the apex, so a short link never wiggles
    knots.push([(arcFrom + arcTo) / 2, side * Math.max(reach, (side * (dIn + dOut)) / 2)]);
    if (len - (arcTo + TRACK_OUT_M) > BLEND_MIN_M) knots.push([arcTo + TRACK_OUT_M, -side * reach]);
  }
  knots.push([len, dOut]);
  return (u: number) => {
    let k = 0;
    while (k < knots.length - 2 && u > knots[k + 1][0]) k++;
    const [[s0, d0], [s1, d1]] = [knots[k], knots[k + 1]];
    return d0 + (d1 - d0) * smoothstep((u - s0) / Math.max(1e-6, s1 - s0));
  };
};

interface IPlaced {
  readonly piece: ILapPiece;
  readonly first: number; // real point indices, first to last inclusive
  readonly count: number;
  readonly transform: ITransform;
  readonly start: IPose;
  readonly end: IPose;
}

/** Builds a closed short lap from a plan; throws when the plan cannot close with straights of positive length. */
export const buildShortLap = (real: IRealLap, plan: ILapPlan): IShortLap => {
  const r = readReal(real);
  if (plan.links.length !== plan.pieces.length) throw new Error('a lap plan needs one link after each piece');
  const pieces = plan.pieces.map((piece) => {
    const first = r.indexNear(piece.from);
    const count = ((r.indexNear(piece.to) - first + r.n) % r.n) + 1;
    let net = 0;
    for (let i = first; i < first + count - 1; i++) net += wrapPi(r.headingOf(i + 1) - r.headingOf(i));
    return { piece, first, count, net, heading: r.headingOf(first) };
  });

  const turns = plan.links.map((link) => (link.turn === null ? null : (link.turn * Math.PI) / 180));
  const free = turns.indexOf(null);
  if (free < 0 || turns.lastIndexOf(null) !== free) throw new Error('a lap plan needs exactly one solved turn');
  // an anticlockwise lap turns once round
  const known = turns.reduce<number>((sum, t) => sum + (t ?? 0), 0) + pieces.reduce((sum, p) => sum + p.net, 0);
  const solvedTurns = turns.map((t) => t ?? TAU - known);

  const place = (lengths: ReadonlyMap<string, number>) => {
    const placed: IPlaced[] = [];
    const links: { samples: TXZ[]; before: number }[] = [];
    let transform = IDENTITY;
    let end: IPose = { x: 0, z: 0, a: 0 };
    pieces.forEach((p, k) => {
      const rho = Math.atan2(transform.sin, transform.cos);
      const [px, pz] = apply(transform, r.at(p.first));
      const [qx, qz] = apply(transform, r.at(p.first + p.count - 1));
      const pieceEnd = { x: qx, z: qz, a: p.heading + p.net + rho };
      placed.push({ piece: p.piece, first: p.first, count: p.count, transform, start: { x: px, z: pz, a: p.heading + rho }, end: pieceEnd });
      const link = plan.links[k];
      const before = link.before ?? lengths.get(`${k}:before`) ?? 0;
      const after = link.after ?? lengths.get(`${k}:after`) ?? 0;
      const walked = walkLink(pieceEnd, before, solvedTurns[k], link.radius, after);
      links.push({ samples: walked.samples, before });
      end = walked.end;
      const next = pieces[k + 1];
      if (next) transform = transformTo(r.at(next.first), end.a - next.heading, end);
    });
    return { placed, links, gapX: placed[0].start.x - end.x, gapZ: placed[0].start.z - end.z };
  };

  // headings do not depend on straight lengths, so closing the gap is linear in the two solved straights
  const trial = place(new Map());
  const unknown: { key: string; a: number }[] = [];
  plan.links.forEach((link, k) => {
    const a = trial.placed[k].end.a;
    if (link.before === null) unknown.push({ key: `${k}:before`, a });
    if (link.after === null) unknown.push({ key: `${k}:after`, a: a + solvedTurns[k] });
  });
  if (unknown.length !== 2) throw new Error('a lap plan needs exactly two solved straights');
  const [u, v] = unknown;
  const det = Math.sin(u.a) * Math.cos(v.a) - Math.cos(u.a) * Math.sin(v.a);
  const lu = (trial.gapX * Math.cos(v.a) - trial.gapZ * Math.sin(v.a)) / det;
  const lv = (Math.sin(u.a) * trial.gapZ - Math.cos(u.a) * trial.gapX) / det;
  if (!(lu >= 0 && lv >= 0)) throw new Error(`the lap plan cannot close: straights ${lu.toFixed(1)} and ${lv.toFixed(1)} m`);
  const { placed, links } = place(new Map([[u.key, lu], [v.key, lv]]));

  // one point list from the first piece's first point, then turned to start on the control line
  const list: TXZ[] = [];
  const marks: { kind: 'piece' | 'link'; index: number; at: number }[] = [];
  placed.forEach((p, k) => {
    marks.push({ kind: 'piece', index: k, at: list.length });
    for (let i = 0; i < p.count; i++) list.push(apply(p.transform, r.at(p.first + i)));
    marks.push({ kind: 'link', index: k, at: list.length - 1 });
    // the link's last sample is the next piece's first point
    list.push(...links[k].samples.slice(0, -1));
  });
  const control = (r.n - placed[0].first) % r.n;
  const total = list.length;
  const points = Array.from({ length: total }, (_, i) => list[(i + control) % total]);
  const along = new Float64Array(total + 1);
  for (let i = 1; i <= total; i++) {
    const [a, b] = [points[i - 1], points[i % total]];
    along[i] = along[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const length = along[total];
  const sAt = (listIndex: number) => along[(listIndex - control + total) % total];

  const segments: ILapSegment[] = marks.map((mark, m) => {
    const from = sAt(mark.at);
    const to = sAt(marks[(m + 1) % marks.length].at);
    if (mark.kind === 'piece') {
      const realFrom = r.sOf(placed[mark.index].first);
      return { id: placed[mark.index].piece.id, kind: 'piece', from, to, realFrom, arcFrom: 0, arcTo: 0, turn: 0, radius: 0, width: 0 };
    }
    const link = plan.links[mark.index];
    const arcFrom = from + links[mark.index].before;
    const arcTo = arcFrom + link.radius * Math.abs(solvedTurns[mark.index]);
    return { id: link.id, kind: 'link', from, to, realFrom: Number.NaN, arcFrom, arcTo, turn: solvedTurns[mark.index], radius: link.radius, width: link.width };
  });

  const wrap = (s: number) => ((s % length) + length) % length;
  const into = (s: number, seg: ILapSegment) => wrap(s - seg.from);
  const span = (seg: ILapSegment) => wrap(seg.to - seg.from);
  const segmentAt = (s: number) => segments.find((seg) => into(s, seg) < span(seg)) ?? segments[0];
  const pieceHolding = (realS: number) =>
    segments.find((seg) => seg.kind === 'piece' && r.wrapReal(realS - seg.realFrom) / r.scale <= span(seg));

  const linkLines = segments.map((seg, i) => {
    if (seg.kind === 'piece') return null;
    const prev = segments[(i + segments.length - 1) % segments.length];
    const next = segments[(i + 1) % segments.length];
    const dIn = r.lineAt(prev.realFrom + span(prev) * r.scale);
    const dOut = r.lineAt(next.realFrom);
    return linkLine(span(seg), seg.arcFrom - seg.from, seg.arcTo - seg.from, seg.turn, seg.width, dIn, dOut);
  });

  return {
    length,
    points,
    segments,
    toLap: (realS) => {
      const seg = pieceHolding(realS);
      return seg ? wrap(seg.from + r.wrapReal(realS - seg.realFrom) / r.scale) : Number.NaN;
    },
    keep: (from, to) => {
      const stretch = r.wrapReal(to - from);
      const kept: [number, number][] = [];
      for (const seg of segments) {
        if (seg.kind !== 'piece') continue;
        const pieceLength = span(seg) * r.scale;
        const intoPiece = r.wrapReal(from - seg.realFrom);
        const intoStretch = r.wrapReal(seg.realFrom - from);
        const [start, len] =
          intoPiece < pieceLength ? [intoPiece, Math.min(stretch, pieceLength - intoPiece)]
          : intoStretch < stretch ? [0, Math.min(pieceLength, stretch - intoStretch)]
          : [0, 0];
        if (len > 0) kept.push([wrap(seg.from + start / r.scale), wrap(seg.from + (start + len) / r.scale)]);
      }
      return kept;
    },
    lineAt: (s) => {
      const seg = segmentAt(s);
      const line = linkLines[segments.indexOf(seg)];
      return line ? line(into(s, seg)) : r.lineAt(seg.realFrom + into(s, seg) * r.scale);
    },
    place: (s, d) => {
      const target = wrap(s);
      let i = 0;
      while (i < total - 1 && along[i + 1] < target) i++;
      const [a, b] = [points[i], points[(i + 1) % total]];
      const f = (target - along[i]) / (along[i + 1] - along[i]);
      const dir = Math.atan2(b[0] - a[0], b[1] - a[1]);
      return [a[0] + (b[0] - a[0]) * f + d * Math.cos(dir), a[1] + (b[1] - a[1]) * f - d * Math.sin(dir)];
    },
  };
};
