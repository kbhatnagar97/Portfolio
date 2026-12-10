// Painted bodywork of gdd 13.1 and car-realism 5, reshaped to the 2026 rules (research car-2026 4.4): chassis and the
// wide flat nose, cockpit, sidepods, engine cover, fin, roof camera, halo, mirrors, headrest, the driver's shoulders,
// the short tailpipe and the rain light, all built in car space.
import { Vector2, Vector3 } from 'three';
import type { BufferGeometry } from 'three';
import type { IBuildJob } from '../contracts';
import {
  around,
  blob,
  clamp,
  detailed,
  lathe,
  lerp,
  mirrorX,
  path3,
  plate,
  rect,
  se,
  shrink,
  slab,
  smoothstep,
  stations,
  steps,
  surface,
  sweep,
} from './geometry';
import type { IProfilePoint, TRing } from './geometry';
import { BIN_ATTRIBUTES, carbonPart, keep, LIGHT, lightPart, paintPart, PART } from './parts';
import type { IBins } from './parts';
import { DEG, FLOOR_TOP } from './spec';

const TAU = Math.PI * 2;
const p2 = new Vector2();
const q2 = new Vector2();
const n2 = new Vector2();

const pair = (geometry: BufferGeometry) => [geometry, mirrorX(geometry)];

// Chassis: superellipse sections through the station table (car-realism 5.1).

// the nose keeps a flat spoon tip but slims behind it and rises in a straight ramp (v4 car study); from the cockpit
// back a lower exponent n rounds a section, so each highlight turns over a wider, softer shoulder
const HULL_Z = [-2.865, -2.55, -2.2, -1.85, -1.55, -1, -0.55, -0.05, 0.25, 0.75, 1.25, 1.7, 2.1, 2.42];
const HULL = stations(HULL_Z, {
  a: [0.1, 0.1, 0.115, 0.145, 0.2, 0.25, 0.29, 0.32, 0.3, 0.24, 0.16, 0.12, 0.085, 0.06],
  top: [0.165, 0.27, 0.388, 0.505, 0.615, 0.65, 0.66, 0.67, 0.68, 0.6, 0.52, 0.47, 0.41, 0.37],
  bottom: [0.088, 0.12, 0.165, 0.18, 0.13, 0.07, 0.06, 0.06, 0.06, 0.07, 0.08, 0.13, 0.21, 0.25],
  n: [3.6, 3.4, 3.2, 3.1, 3.1, 3.5, 3.8, 4, 4, 3.4, 2.9, 2.75, 2.6, 2.4],
});
const NOSE = HULL_Z[0];
const TAIL = HULL_Z[HULL_Z.length - 1];
const NOSE_CAP = 0.05;
const TAIL_CAP = 0.03;

const hullSection = (z: number) => {
  const at = clamp(z, NOSE, TAIL);
  const top = HULL.top(at);
  const bottom = HULL.bottom(at);
  let s = 1;
  if (z < NOSE) s = Math.sqrt(Math.max(0, 1 - ((NOSE - z) / NOSE_CAP) ** 2));
  else if (z > TAIL) s = Math.max(0, 1 - ((z - TAIL) / TAIL_CAP) ** 4) ** 0.25;
  return { a: HULL.a(at) * s, yc: (top + bottom) / 2, b: ((top - bottom) / 2) * s, n: HULL.n(at) };
};

const hullTop = (x: number, z: number) => {
  const { a, yc, b, n } = hullSection(z);
  return yc + b * Math.max(0, 1 - Math.abs(x / a) ** n) ** (1 / n);
};

// Cockpit opening: a superellipse in plan, rounder at the front, square at the headrest.

const OPENING = { centre: -0.14, front: 0.46, rear: 0.3, halfWidth: 0.232, pFront: 2.4, pRear: 5 };

const openingHalfWidth = (z: number) => {
  const front = z < OPENING.centre;
  const t = Math.abs(z - OPENING.centre) / (front ? OPENING.front : OPENING.rear);
  if (t >= 1) return 0;
  const p = front ? OPENING.pFront : OPENING.pRear;
  return OPENING.halfWidth * (1 - t ** p) ** (1 / p);
};

/** Opening outline in plan, (x, z) at psi: 0 on the driver's right, increasing toward the rear. */
const openingAt = (psi: number, out: Vector2) => {
  const s = Math.sin(psi);
  const p = s >= 0 ? OPENING.pRear : OPENING.pFront;
  return out.set(
    OPENING.halfWidth * se(Math.cos(psi), p),
    OPENING.centre + (s >= 0 ? OPENING.rear : OPENING.front) * se(s, p),
  );
};

const openingQuarter = (detail: number) => detailed(16, detail, 6);

/** Skin from the right rim of the opening down around the floor to the left rim; full rings outside the opening. */
const hullRing =
  (open: boolean): TRing =>
  (z) => {
    const { a, yc, b, n } = hullSection(z);
    const w = open ? openingHalfWidth(z) : 0;
    const right = w > 0 ? Math.acos(Math.min(1, (w / a) ** (n / 2))) : Math.PI / 2;
    const arc = Math.PI + 2 * right;
    return (v, out) => {
      const th = right - arc * v;
      out.set(a * se(Math.cos(th), n), yc + b * se(Math.sin(th), n), z);
    };
  };

/** Rows along the chassis: caps sampled by angle, the opening's rows at its own outline samples. */
const hullRows = (detail: number) => {
  const rows: number[] = [];
  const cap = detailed(8, detail, 4);
  for (let i = 0; i < cap; i++) rows.push(NOSE - NOSE_CAP * Math.cos(((i / cap) * Math.PI) / 2));
  const front = OPENING.centre - OPENING.front;
  const rear = OPENING.centre + OPENING.rear;
  const main = detailed(88, detail, 30);
  for (let i = 0; i <= main; i++) {
    const z = lerp(NOSE, TAIL, i / main);
    if (z < front || z > rear) rows.push(z);
  }
  const quarter = openingQuarter(detail);
  for (let i = 0; i <= quarter; i++) {
    const t = Math.sin(((i / quarter) * Math.PI) / 2);
    rows.push(OPENING.centre - OPENING.front * t ** (2 / OPENING.pFront));
    rows.push(OPENING.centre + OPENING.rear * t ** (2 / OPENING.pRear));
  }
  for (let i = 1; i <= cap; i++) rows.push(TAIL + TAIL_CAP * Math.sin(((i / cap) * Math.PI) / 2));
  rows.sort((p, q) => p - q);
  return rows.filter((z, i) => i === 0 || z - rows[i - 1] > 1e-3);
};

/** Rolled rim and dark tub of the cockpit, both as rings around the opening outline. */
const cockpitRing =
  (profile: (x: number, y: number, z: number, mx: number, mz: number, v: number, out: Vector3) => void): TRing =>
  (psi) => {
    openingAt(psi + 1e-3, p2);
    const x1 = p2.x;
    const z1 = p2.y;
    openingAt(psi - 1e-3, p2);
    const l = Math.hypot(x1 - p2.x, z1 - p2.y) || 1;
    const mx = -(z1 - p2.y) / l;
    const mz = (x1 - p2.x) / l;
    openingAt(psi, p2);
    const x = p2.x;
    const z = p2.y;
    const y = hullTop(x, z);
    return (v, out) => profile(x, y, z, mx, mz, v, out);
  };

const BEAD = 0.016;

// starts under the skin just outside the edge, rolls over and ends pointing down into the tub
const beadProfile = (x: number, y: number, z: number, mx: number, mz: number, v: number, out: Vector3) => {
  const beta = -0.35 + (Math.PI + 0.35) * v;
  const r = 0.01 - BEAD * Math.cos(beta);
  out.set(x + mx * r, y - 0.004 + BEAD * Math.sin(beta), z + mz * r);
};

const tubProfile = (x: number, y: number, z: number, mx: number, mz: number, v: number, out: Vector3) => {
  const wx = x + mx * 0.026;
  const wz = z + mz * 0.026;
  const top = y - 0.004;
  if (v <= 0.6) {
    const k = v / 0.6;
    out.set(wx + mx * 0.02 * k, top - 0.16 * k, wz + mz * 0.02 * k);
    return;
  }
  const k = (v - 0.6) / 0.4;
  out.set(lerp(wx + mx * 0.02, 0, k), lerp(top - 0.16, 0.44, k), lerp(wz + mz * 0.02, OPENING.centre, k));
};

/** The hull in three slices, one build job each, so each job stays short; uRange gives the shared rows identical normals. */
const hullJobs = (bins: IBins, detail: number): IBuildJob[] => {
  const rows = hullRows(detail);
  const range = [rows[0], rows[rows.length - 1]] as const;
  const segments = detailed(80, detail, 24);
  const cut1 = rows.findIndex((z) => z > -1.2);
  const cut2 = rows.findIndex((z) => z > 0.4);
  const slice = (label: string, from: number, to: number): IBuildJob => ({
    label,
    weight: 1,
    run: () => {
      bins.paint.push(paintPart(surface(hullRing(true), rows.slice(from, to), segments, { closedV: false, uRange: range }), PART.body));
    },
  });
  return [slice('nose', 0, cut1 + 1), slice('chassis', cut1, cut2 + 1), slice('chassis tail', cut2, rows.length)];
};

const buildCockpitOpening = (bins: IBins, detail: number) => {
  const around = steps(4 * openingQuarter(detail), 0, TAU);
  const rim = surface(cockpitRing(beadProfile), around, 7, { closedU: true, closedV: false, flip: true });
  const tub = surface(cockpitRing(tubProfile), around, 8, { closedU: true, closedV: false, flip: true });
  bins.paint.push(paintPart(rim, PART.body), paintPart(tub, PART.interior, 0.45));
  // the caster stays closed over the cockpit, or the ground would show a lit hole
  bins.proxy.push(keep(shrink(surface(hullRing(false), steps(26, NOSE, TAIL), 12, { closedV: false }), 0.015), BIN_ATTRIBUTES.proxy));
};

// Inlets: a face from the outline to a rolled red lip, and a dark duct behind it (car-realism 5.6).

interface IInlet {
  readonly z: number; // face plane
  readonly cx: number;
  readonly cy: number;
  readonly lip: number;
  readonly depth: number;
  edge(v: number, out: Vector2): Vector2; // clockwise seen from behind, v = 0 on top
  outline(v: number, out: Vector2): Vector2; // outer edge of the face, same parameter
}

const outwardOf = (inlet: IInlet, v: number, out: Vector2) => {
  inlet.edge(v + 1e-4, q2);
  inlet.edge(v - 1e-4, out);
  const tx = q2.x - out.x;
  const ty = q2.y - out.y;
  const l = Math.hypot(tx, ty) || 1;
  return out.set(-ty / l, tx / l);
};

const buildInlet = (inlet: IInlet, segments: number) => {
  const face = surface(
    (k) => (v, out) => {
      inlet.edge(v, p2);
      outwardOf(inlet, v, n2);
      const ex = p2.x + n2.x * 2 * inlet.lip;
      const ey = p2.y + n2.y * 2 * inlet.lip;
      inlet.outline(v, p2);
      out.set(lerp(ex, p2.x, k), lerp(ey, p2.y, k), inlet.z);
    },
    steps(3),
    segments,
  );
  const lip = surface(
    (u) => {
      inlet.edge(u, p2);
      outwardOf(inlet, u, n2);
      const ix = p2.x;
      const iy = p2.y;
      const nx = n2.x;
      const ny = n2.y;
      return (b, out) => {
        const r = inlet.lip * (1 + Math.cos(Math.PI * b));
        out.set(ix + nx * r, iy + ny * r, inlet.z - inlet.lip * Math.sin(Math.PI * b));
      };
    },
    steps(segments),
    6,
    { closedU: true, closedV: false },
  );
  const duct = surface(
    (u) => {
      const scale = u <= 1 ? lerp(1, 0.7, u) : 0.7 * (1 - (u - 1) / 0.1);
      const z = inlet.z + inlet.depth * Math.min(u, 1) + (u > 1 ? (0.012 * (u - 1)) / 0.1 : 0);
      return (v, out) => {
        inlet.edge(v, p2);
        out.set(inlet.cx + (p2.x - inlet.cx) * scale, inlet.cy + (p2.y - inlet.cy) * scale, z);
      };
    },
    [0, 0.25, 0.5, 0.75, 1, 1.05, 1.1],
    segments,
    { flip: true },
  );
  return [paintPart(face, PART.body), paintPart(lip, PART.lip), paintPart(duct, PART.interior, 0.3)];
};

// Sidepods: a high inlet, a deep undercut and a coke bottle taper into the floor (car-realism 6).

const POD_Z = [-0.8, -0.62, -0.3, 0.05, 0.4, 0.75, 1.05, 1.3];
const POD = stations(POD_Z, {
  xIn: [0.14, 0.14, 0.14, 0.14, 0.13, 0.11, 0.09, 0.08],
  xSh: [0.585, 0.615, 0.63, 0.615, 0.565, 0.49, 0.395, 0.24], // narrow enough that the black floor edge shows beside it
  yTop: [0.565, 0.6, 0.605, 0.585, 0.53, 0.45, 0.36, 0.2],
  ySh: [0.535, 0.555, 0.55, 0.525, 0.47, 0.4, 0.3, 0.13],
  yLo: [0.37, 0.33, 0.3, 0.27, 0.23, 0.19, 0.14, 0.07],
  xUc: [0.3, 0.38, 0.47, 0.49, 0.47, 0.43, 0.37, 0.22],
});
const POD_FRONT = POD_Z[0];
const POD_REAR = POD_Z[POD_Z.length - 1];
const POD_N = 2.8;
const POD_FILLET = 0.02;
const POD_CAP = 0.05;
const LOWER_FRONT = -0.62;
const LOWER_N = 3.2;

interface IPodSection {
  readonly cx: number;
  readonly cy: number;
  readonly hx: number;
  readonly hy: number;
  readonly shear: number; // the top falls from the chassis to the shoulder
}

const podSection = (z: number): IPodSection => {
  const at = clamp(z, POD_FRONT, POD_REAR);
  const xIn = POD.xIn(at);
  const xSh = POD.xSh(at);
  const yLo = POD.yLo(at);
  const high = (POD.yTop(at) + POD.ySh(at)) / 2;
  return {
    cx: (xIn + xSh) / 2,
    cy: (yLo + high) / 2,
    hx: (xSh - xIn) / 2,
    hy: (high - yLo) / 2,
    shear: (POD.ySh(at) - POD.yTop(at)) / (xSh - xIn),
  };
};

const podPoint = (s: IPodSection, v: number, sx: number, sy: number, out: Vector2) => {
  const psi = Math.PI / 2 - TAU * v;
  const c = se(Math.cos(psi), POD_N);
  const k = se(Math.sin(psi), POD_N);
  const x = s.cx + s.hx * sx * c;
  return out.set(x, s.cy + s.hy * sy * k + Math.max(0, k) * s.shear * (x - s.cx));
};

const podRing: TRing = (z) => {
  const s = podSection(z);
  let sx = 1;
  let sy = 1;
  if (z < POD_FRONT + POD_FILLET) {
    const c = 1 - (z - POD_FRONT) / POD_FILLET;
    const inset = POD_FILLET * (1 - Math.sqrt(Math.max(0, 1 - c * c)));
    sx = 1 - inset / s.hx;
    sy = 1 - inset / s.hy;
  } else if (z > POD_REAR) {
    sx = sy = Math.sqrt(Math.max(0, 1 - ((z - POD_REAR) / POD_CAP) ** 2));
  }
  return (v, out) => {
    podPoint(s, v, sx, sy, p2);
    out.set(p2.x, p2.y, z);
  };
};

/** The undercut's inner wall: a fairing from the floor up into the pod's underside. */
const lowerRing: TRing = (z) => {
  const at = clamp(z, LOWER_FRONT, POD_REAR);
  const xIn = POD.xIn(at);
  const xUc = POD.xUc(at);
  const top = POD.yLo(at) + 0.03;
  let k = 1;
  if (z < LOWER_FRONT) k = Math.sqrt(Math.max(0, 1 - ((LOWER_FRONT - z) / 0.08) ** 2));
  else if (z > POD_REAR) k = Math.sqrt(Math.max(0, 1 - ((z - POD_REAR) / POD_CAP) ** 2));
  const cx = (xIn + xUc) / 2;
  const hx = ((xUc - xIn) / 2) * k;
  const cy = (FLOOR_TOP + top) / 2;
  const hy = ((top - FLOOR_TOP) / 2) * k;
  return (v, out) => {
    const psi = Math.PI / 2 - TAU * v;
    out.set(cx + hx * se(Math.cos(psi), LOWER_N), cy + hy * se(Math.sin(psi), LOWER_N), z);
  };
};

/** Rows from `from` to `to` with a rounded cap of length `cap` behind and, if `front` is given, one ahead. */
const capRows = (from: number, to: number, cap: number, main: number, ends: number, front = 0) => {
  const rows: number[] = [];
  if (front > 0) for (let i = 0; i < ends; i++) rows.push(from - front * Math.cos(((i / ends) * Math.PI) / 2));
  for (let i = 0; i <= main; i++) rows.push(lerp(from, to, i / main));
  for (let i = 1; i <= ends; i++) rows.push(to + cap * Math.sin(((i / ends) * Math.PI) / 2));
  return rows;
};

const buildSidepods = (bins: IBins, detail: number) => {
  const segments = detailed(52, detail, 20);
  const fillet: number[] = [];
  for (let i = 0; i < 5; i++) fillet.push(POD_FRONT + POD_FILLET * (1 - Math.cos(((i / 5) * Math.PI) / 2)));
  const rows = [...fillet, ...capRows(POD_FRONT + POD_FILLET, POD_REAR, POD_CAP, detailed(30, detail, 10), 5)];
  const front = podSection(POD_FRONT);
  const inlet: IInlet = {
    z: POD_FRONT,
    cx: front.cx,
    cy: front.cy,
    lip: 0.007,
    depth: 0.22,
    edge: (v, out) => podPoint(front, v, 0.13 / front.hx, 0.055 / front.hy, out),
    outline: (v, out) => podPoint(front, v, 1 - POD_FILLET / front.hx, 1 - POD_FILLET / front.hy, out),
  };
  const pieces = [
    paintPart(surface(podRing, rows, segments), PART.body),
    ...buildInlet(inlet, segments),
    paintPart(
      surface(lowerRing, capRows(LOWER_FRONT, POD_REAR, POD_CAP, detailed(22, detail, 8), 5, 0.08), detailed(24, detail, 10)),
      PART.body,
      0.35,
    ),
  ];
  for (const piece of pieces) bins.paint.push(...pair(piece));
  const proxy = keep(shrink(surface(podRing, steps(10, POD_FRONT + POD_FILLET, POD_REAR), 10), 0.015), BIN_ATTRIBUTES.proxy);
  bins.proxy.push(...pair(proxy));
};

// Engine cover and airbox: a tapering superellipse from the roll hoop to the gearbox.

const COVER_Z = [0.14, 0.2, 0.3, 0.5, 0.8, 1.1, 1.35, 1.6, 1.75];
const COVER = stations(COVER_Z, {
  top: [0.955, 0.968, 0.97, 0.935, 0.83, 0.7, 0.585, 0.48, 0.44],
  width: [0.2, 0.21, 0.22, 0.225, 0.215, 0.195, 0.165, 0.13, 0.11],
  taper: [0.45, 0.47, 0.5, 0.5, 0.47, 0.42, 0.36, 0.3, 0.3],
});
const COVER_FRONT = COVER_Z[0];
const COVER_REAR = COVER_Z[COVER_Z.length - 1];
const COVER_BOTTOM = 0.4;
const COVER_N = 2.4;
const COVER_FILLET = 0.015;
const COVER_CAP = 0.05;

const coverPoint = (z: number, v: number, inset: number, scale: number, out: Vector2) => {
  const at = clamp(z, COVER_FRONT, COVER_REAR);
  const top = COVER.top(at) - inset;
  const bottom = COVER_BOTTOM + inset;
  const psi = Math.PI / 2 - TAU * v;
  const k = se(Math.sin(psi), COVER_N);
  const rel = (k + 1) / 2;
  const mid = (top + bottom) / 2;
  const x = (COVER.width(at) - inset) * se(Math.cos(psi), COVER_N) * (1 - COVER.taper(at) * rel);
  return out.set(x * scale, mid + (lerp(bottom, top, rel) - mid) * scale);
};

const coverRing: TRing = (z) => {
  let inset = 0;
  let scale = 1;
  if (z < COVER_FRONT + COVER_FILLET) {
    const c = 1 - (z - COVER_FRONT) / COVER_FILLET;
    inset = COVER_FILLET * (1 - Math.sqrt(Math.max(0, 1 - c * c)));
  } else if (z > COVER_REAR) {
    scale = Math.sqrt(Math.max(0, 1 - ((z - COVER_REAR) / COVER_CAP) ** 2));
  }
  return (v, out) => {
    coverPoint(z, v, inset, scale, p2);
    out.set(p2.x, p2.y, z);
  };
};

const AIRBOX = { cy: 0.86, halfWidth: 0.07, halfHeight: 0.055, n: 2.5 };

// the 2026 cover stays high almost to the rear axle, then drops sharply (RS-EC)
const FIN: [number, number][] = [
  [0.4, 0.97],
  [0.7, 0.995],
  [1.225, 0.895],
  [1.55, 0.86],
  [1.63, 0.62],
  [1.63, 0.47],
  [1.2, 0.62],
  [0.6, 0.88],
];

const buildCover = (bins: IBins, detail: number) => {
  const segments = detailed(52, detail, 20);
  const fillet: number[] = [];
  for (let i = 0; i < 4; i++) fillet.push(COVER_FRONT + COVER_FILLET * (1 - Math.cos(((i / 4) * Math.PI) / 2)));
  const rows = [...fillet, ...capRows(COVER_FRONT + COVER_FILLET, COVER_REAR, COVER_CAP, detailed(30, detail, 10), 4)];
  bins.paint.push(paintPart(surface(coverRing, rows, segments), PART.body));
  const inlet: IInlet = {
    z: COVER_FRONT,
    cx: 0,
    cy: AIRBOX.cy,
    lip: 0.006,
    depth: 0.2,
    edge: (v, out) => {
      const psi = Math.PI / 2 - TAU * v;
      return out.set(AIRBOX.halfWidth * se(Math.cos(psi), AIRBOX.n), AIRBOX.cy + AIRBOX.halfHeight * se(Math.sin(psi), AIRBOX.n));
    },
    outline: (v, out) => coverPoint(COVER_FRONT, v, COVER_FILLET, 1, out),
  };
  bins.paint.push(...buildInlet(inlet, segments));
  bins.paint.push(paintPart(slab(FIN, 0.008, 'zy', 0, 0.05, detail), PART.body));
  // roof camera: a stem and a bar on the airbox
  const stem = slab(
    [
      [0.15, 0.94],
      [0.2, 0.94],
      [0.195, 1.0],
      [0.155, 1.0],
    ],
    0.024,
    'zy',
    0,
    0.006,
    detail,
  );
  const bar = slab(
    [
      [-0.07, 0.15],
      [0.07, 0.15],
      [0.07, 0.2],
      [-0.07, 0.2],
    ],
    0.03,
    'xz',
    1.005,
    0.014,
    detail,
  );
  bins.paint.push(paintPart(stem, PART.tcam), paintPart(bar, PART.tcam));
  bins.proxy.push(keep(shrink(surface(coverRing, steps(10, COVER_FRONT + COVER_FILLET, COVER_REAR), 10), 0.015), BIN_ATTRIBUTES.proxy));
};

// Halo, mirrors and the driver's surroundings.

const HALO_LEFT: [number, number, number][] = [
  [-0.295, 0.56, 0.17],
  [-0.3, 0.645, 0.13],
  [-0.305, 0.735, 0.03],
  [-0.285, 0.79, -0.12],
  [-0.215, 0.8, -0.31],
  [-0.11, 0.798, -0.41],
  [0, 0.795, -0.445],
];
const HALO_PATH: [number, number, number][] = [
  ...HALO_LEFT,
  ...HALO_LEFT.slice(0, -1)
    .reverse()
    .map(([x, y, z]): [number, number, number] => [-x, y, z]),
];
const PILLAR: [number, number, number][] = [
  [0, 0.797, -0.425],
  [0, 0.742, -0.53],
  [0, 0.62, -0.665],
];
const MIRROR = { x: 0.56, y: 0.69, z: -0.48, toe: -12 * DEG };
const STALK: [number, number, number][] = [
  [0.515, 0.668, -0.474],
  [0.505, 0.61, -0.462],
  [0.495, 0.535, -0.45],
];

const placeMirror = (geometry: BufferGeometry) => geometry.rotateY(MIRROR.toe).translate(MIRROR.x, MIRROR.y, MIRROR.z);

const buildHaloAndMirrors = (bins: IBins, detail: number) => {
  // the mounting feet flare into the chassis
  const foot = (t: number) => 1 + 0.45 * (1 - smoothstep(0, 0.1, Math.min(t, 1 - t)));
  const haloPath = (t: number, out: Vector3) => path3(HALO_PATH, t, out);
  const haloSection = (t: number, v: number, out: Vector2) =>
    out.set(0.035 * foot(t) * Math.cos(TAU * v), 0.022 * foot(t) * Math.sin(TAU * v));
  const halo = sweep(haloPath, haloSection, steps(detailed(72, detail, 24)), detailed(16, detail, 8), undefined, {
    flip: true,
  });
  const pillar = sweep(
    (t, out) => path3(PILLAR, t, out),
    (_t, v, out) => out.set(0.017 * Math.cos(TAU * v), 0.034 * Math.sin(TAU * v)),
    steps(detailed(14, detail, 6)),
    detailed(16, detail, 8),
    undefined,
    { flip: true },
  );
  bins.paint.push(paintPart(halo, PART.halo), paintPart(pillar, PART.halo));
  bins.proxy.push(keep(sweep(haloPath, haloSection, steps(14), 5, undefined, { flip: true }), BIN_ATTRIBUTES.proxy));

  const housing = placeMirror(blob(0.115, 0.035, 0.03, 8, 6, detailed(14, detail, 6), detailed(20, detail, 10)));
  const glass = placeMirror(plate(rect(-0.1, -0.025, 0.1, 0.025), 0.002, 'xy', 0.0302, 0.012));
  const strip = placeMirror(plate(rect(0, -0.034, 0.1, -0.027), 0.002, 'xy', 0.0305, 0.003));
  const stalk = sweep(
    (t, out) => path3(STALK, t, out),
    (_t, v, out) => out.set(0.007 * Math.cos(TAU * v), 0.016 * Math.sin(TAU * v)),
    steps(8),
    10,
    new Vector3(0, 0, 1),
    { flip: true },
  );
  bins.paint.push(...pair(paintPart(housing, PART.navy)));
  bins.glass.push(...pair(keep(glass, BIN_ATTRIBUTES.glass)));
  bins.lights.push(...pair(lightPart(strip, LIGHT.amber)));
  bins.carbon.push(...pair(carbonPart(stalk)));
};

const EXHAUST = { length: 0.38, radius: 0.055, inner: 0.05 }; // bore 100 mm, rule C3.9.2 allows 90 to 130

// exit 0.395 m behind the rear axle at y 0.453, 2 degrees tail up (rule C3.9.2)
const placeExhaust = (geometry: BufferGeometry) =>
  geometry.rotateY(-Math.PI / 2).rotateX(-2 * DEG).translate(0, 0.44, 1.715);

const buildTrim = (bins: IBins, detail: number) => {
  const rows = detailed(10, detail, 6);
  const turns = detailed(14, detail, 8);
  const pads = [
    blob(0.15, 0.05, 0.05, 4, 4, rows, turns).rotateY(Math.PI / 2).translate(0.18, 0.655, -0.01),
    blob(0.15, 0.05, 0.05, 4, 4, rows, turns).rotateY(Math.PI / 2).translate(-0.18, 0.655, -0.01),
    blob(0.17, 0.06, 0.03, 4, 4, rows, turns).translate(0, 0.645, 0.15),
  ];
  for (const pad of pads) bins.paint.push(paintPart(pad, PART.interior, 0.8));
  bins.paint.push(paintPart(blob(0.2, 0.075, 0.12, 3, 3, rows, turns).translate(0, 0.56, 0.0), PART.suit, 0.6));

  const { length: L, radius: R, inner: r } = EXHAUST;
  const segments = around(28, detail, 10);
  const lip = (R - r) / 2;
  const outer: IProfilePoint[] = [];
  for (let i = 0; i <= 6; i++) {
    const a = Math.PI * (i / 6);
    outer.push({ r: r + lip - lip * Math.cos(a), a: L - 0.003 + lip * Math.sin(a), v: 1 });
  }
  outer.push({ r: R, a: L * 0.6, v: 0.6 }, { r: R, a: 0, v: 0 }, { r: 0.035, a: -0.02, v: 0 }, { r: 0, a: -0.03, v: 0 });
  const tube = placeExhaust(lathe(outer, segments, 1));
  bins.exhaust.push(keep(tube, BIN_ATTRIBUTES.exhaust));
  const bore = placeExhaust(
    lathe(
      [
        { r, a: L - 0.12, v: 0 },
        { r, a: L - 0.003, v: 1 },
      ],
      segments,
      1,
    ),
  );
  bins.paint.push(paintPart(bore, PART.interior, 0.25));

  // rain light on the end of the crash structure
  const lens = plate(rect(-0.037, 0.286, 0.037, 0.334), 0.008, 'xy', TAIL + TAIL_CAP + 0.002, 0.02);
  bins.lights.push(lightPart(lens, LIGHT.rear));
};

/** The rivals' far mesh body: the same outlines at a few hundred triangles, without the cockpit opening. */
export const farBody = (): BufferGeometry[] => {
  const halo = sweep(
    (t, out) => path3(HALO_PATH, t, out),
    (_t, v, out) => out.set(0.035 * Math.cos(TAU * v), 0.022 * Math.sin(TAU * v)),
    steps(10),
    6,
    undefined,
    { flip: true },
  );
  return [
    paintPart(surface(hullRing(false), steps(14, NOSE, TAIL), 10, { closedV: false }), PART.body),
    ...pair(paintPart(surface(podRing, steps(6, POD_FRONT, POD_REAR), 8), PART.body)),
    paintPart(surface(coverRing, steps(6, COVER_FRONT, COVER_REAR), 8), PART.body),
    paintPart(plate(FIN, 0.006, 'zy', 0, 0.005, 1), PART.body),
    paintPart(halo, PART.halo),
  ];
};

/** Build jobs for the painted body, in the order they should run. */
export const bodyJobs = (bins: IBins, detail: number): IBuildJob[] => [
  ...hullJobs(bins, detail),
  { label: 'cockpit opening', weight: 1, run: () => buildCockpitOpening(bins, detail) },
  { label: 'sidepods', weight: 3, run: () => buildSidepods(bins, detail) },
  { label: 'engine cover', weight: 2, run: () => buildCover(bins, detail) },
  { label: 'halo and mirrors', weight: 2, run: () => buildHaloAndMirrors(bins, detail) },
  { label: 'cockpit trim', weight: 1, run: () => buildTrim(bins, detail) },
];
