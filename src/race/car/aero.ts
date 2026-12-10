// Wings, floor and diffuser of the 2026 car (research car-2026 3 and 4.3): a front wing swept back toward the tyres, a
// shallow rear wing inside its box on one central pylon, both with active flaps; the floor with its edge curl, plank,
// fences, wheel wake boards and feet, and the diffuser with two deep strakes a side.
import { Vector2 } from 'three';
import type { BufferGeometry } from 'three';
import type { IBuildJob } from '../contracts';
import { airfoil, around, clamp, detailed, lerp, mirrorX, plate, rect, slab, smoothstep, steps, surface } from './geometry';
import type { IAirfoil, TPlane, TRing } from './geometry';
import { BIN_ATTRIBUTES, carbonPart, FLAP, flapPart, keep, LIGHT, lightPart, paintPart, PART } from './parts';
import type { IBins } from './parts';
import { DEG } from './spec';

const le2 = new Vector2();
const f2 = new Vector2();

interface IElement {
  readonly chord: number;
  readonly foil: IAirfoil;
  readonly span: number; // half span
  leading(x: number, out: Vector2): Vector2; // (z, y) of the leading edge at x
  angle(x: number): number; // trailing edge up
}

/** Sections need a trailing edge at least 2 mm thick (gdd 13.1). */
const foil = (thickness: number, camber: number, chord: number): IAirfoil => ({
  thickness,
  camber,
  camberAt: 0.42,
  trailing: 0.001 / chord,
});

const trailingOf = (e: IElement, x: number, out: Vector2) => {
  e.leading(x, out);
  const a = e.angle(x);
  return out.set(out.x + e.chord * Math.cos(a), out.y + e.chord * Math.sin(a));
};

/** Slotted element: its leading edge sits a little ahead of and above the trailing edge of the one in front. */
const behind = (front: IElement, overlap: number, gap: number) => (x: number, out: Vector2) =>
  trailingOf(front, x, out).set(out.x - overlap, out.y + gap);

const elementRing =
  (e: IElement): TRing =>
  (x) => {
    e.leading(x, le2);
    const z0 = le2.x;
    const y0 = le2.y;
    const a = e.angle(x);
    const c = Math.cos(a);
    const s = Math.sin(a);
    return (v, out) => {
      airfoil(v, e.foil, f2);
      out.set(x, y0 + e.chord * (f2.x * s + f2.y * c), z0 + e.chord * (f2.x * c - f2.y * s));
    };
  };

/** Metres from the trailing edge, for the red stripe; v runs trailing edge, leading edge, trailing edge. */
const chordLivery = (chord: number) => (section: number, span: number, out: number[]) => {
  out[0] = span;
  out[1] = chord * (1 - (1 - Math.cos(Math.PI * Math.abs(2 * section - 1))) / 2);
};

interface IFlap {
  readonly group: number;
  hinge(x: number, out: Vector2): Vector2; // (z, y) of the group's hinge line at x
}

/** spanRows: sections across the span. A flap makes the element part of an active group that turns on aero01. */
const buildElement = (e: IElement, spanRows: number, detail: number, part: number, flap?: IFlap) => {
  const geometry = surface(elementRing(e), steps(spanRows, -e.span, e.span), detailed(40, detail, 12));
  const painted = paintPart(geometry, part, 1, part === PART.wingStripe ? chordLivery(e.chord) : undefined);
  return flap ? flapPart(painted, flap.group, flap.hinge) : painted;
};

/** Distance below the top edge of an endplate outline, for the yellow line. */
const belowTop = (top: readonly [number, number][]) => (z: number, y: number) => {
  for (let i = 0; i < top.length - 1; i++) {
    const [z0, y0] = top[i];
    const [z1, y1] = top[i + 1];
    if (z <= z1 || i === top.length - 2) return lerp(y0, y1, Math.min(1, Math.max(0, (z - z0) / (z1 - z0)))) - y;
  }
  return 1;
};

// Front wing: a low neutral centre section and two flaps, swept back toward the tyres (RS-FW-PROFILES).

const FRONT_SPAN = 0.675;
const outboard = (x: number) => smoothstep(0.22, 0.66, Math.abs(x));
// chords and endplates a size smaller than the earlier car (v4 car study: the slim 2026 proportions)
const FRONT_MAIN: IElement = {
  chord: 0.215,
  foil: foil(0.1, 0.06, 0.215),
  span: FRONT_SPAN,
  leading: (x, out) => out.set(-2.925 + 0.225 * (Math.abs(x) / FRONT_SPAN) ** 1.5, 0.075 + 0.1 * outboard(x)),
  angle: () => 4 * DEG,
};
const FRONT_FLAP: IElement = {
  chord: 0.135,
  foil: foil(0.08, 0.08, 0.135),
  span: FRONT_SPAN,
  leading: behind(FRONT_MAIN, 0.025, 0.012),
  angle: (x) => (18 + 8 * outboard(x)) * DEG,
};
const FRONT_TAB: IElement = {
  chord: 0.1,
  foil: foil(0.08, 0.08, 0.1),
  span: FRONT_SPAN,
  leading: behind(FRONT_FLAP, 0.02, 0.012),
  angle: () => 35 * DEG,
};
// both rear profiles turn together about the first one's leading edge (rule C3.10.10: within 25 mm of it)
const FRONT_ACTIVE: IFlap = { group: FLAP.front, hinge: (x, out) => FRONT_FLAP.leading(x, out) };
// set back near the tyre, rising toward it (RS-FWEP-SIDE)
const FRONT_PLATE: [number, number][] = [
  [-2.65, 0.115],
  [-2.675, 0.2],
  [-2.35, 0.355],
  [-2.2, 0.355],
  [-2.18, 0.25],
  [-2.12, 0.115],
];
const FRONT_PLATE_X = 0.68;
// the endplate's foot runs out toward the tyre (RS-FWEP-TOP), (x, z)
const FRONT_FOOT: [number, number][] = [
  [0.675, -2.65],
  [0.8, -2.6],
  [0.895, -2.42],
  [0.895, -2.15],
  [0.675, -2.1],
];

// Rear wing: three shallow elements inside the 2026 box between inward curving endplates (RV-RW-PROFILES).

const REAR_SPAN = 0.535;
// toward the tips the stack rises and flattens to fit the box, which is 95 mm deep there
const tipRise = (x: number) => 0.03 * smoothstep(0.15, REAR_SPAN, Math.abs(x));
const tipFlat = (x: number) => 1 - 0.35 * smoothstep(0.15, REAR_SPAN, Math.abs(x));
const REAR_MAIN: IElement = {
  chord: 0.2,
  foil: foil(0.12, 0.07, 0.2),
  span: REAR_SPAN,
  leading: (x, out) => out.set(1.875, 0.775 + tipRise(x)),
  angle: () => 5 * DEG,
};
const REAR_FLAP: IElement = {
  chord: 0.14,
  foil: foil(0.09, 0.08, 0.14),
  span: REAR_SPAN,
  leading: behind(REAR_MAIN, 0.019, 0.011),
  angle: (x) => 16 * DEG * tipFlat(x),
};
const REAR_TAB: IElement = {
  chord: 0.1,
  foil: foil(0.08, 0.06, 0.1),
  span: REAR_SPAN,
  leading: behind(REAR_FLAP, 0.009, 0.01),
  angle: (x) => 28 * DEG * tipFlat(x),
};
// the two upper elements turn as one about a line three quarters back along them (rule C3.11.6)
const REAR_ACTIVE: IFlap = {
  group: FLAP.rear,
  hinge: (x, out) => {
    REAR_FLAP.leading(x, out);
    const z = out.x;
    const y = out.y;
    trailingOf(REAR_TAB, x, out);
    return out.set(lerp(z, out.x, 0.75), lerp(y, out.y, 0.75));
  },
};
// RS-RWEP side outline; points on the front and rear edges let the lower part bend inward
const REAR_PLATE: [number, number][] = [
  [1.865, 0.835],
  [1.95, 0.905],
  [2.4, 0.905],
  [2.371, 0.765],
  [2.358, 0.7],
  [2.338, 0.6],
  [2.317, 0.5],
  [2.296, 0.4],
  [2.045, 0.4],
  [2.017, 0.45],
  [1.962, 0.55],
  [1.907, 0.65],
  [1.879, 0.71],
  [1.865, 0.735],
];
const REAR_PLATE_X = 0.555;
const REAR_PLATE_BEND = { from: 0.71, to: 0.46, x: 0.36 };
// one central pylon from the crash structure up under the main plane (RV-RW-PYLON)
const PYLON: [number, number][] = [
  [1.72, 0.36],
  [1.86, 0.36],
  [2.02, 0.52],
  [2.12, 0.72],
  [2.09, 0.785],
  [1.93, 0.775],
  [1.72, 0.52],
];

const PLATE_THICKNESS = 0.01;

/**
 * Bends the part of a plate below `from` inward, reaching x at `to`. Every normal, faces and rounded rim alike, turns
 * with the bend (x' = x + f(y) takes n to (n.x, n.y - f'(y) n.x, n.z)), so the light runs smoothly over the bend.
 */
const bendIn = (geometry: BufferGeometry, offset: number, bend: typeof REAR_PLATE_BEND) => {
  const p = geometry.getAttribute('position');
  const n = geometry.getAttribute('normal');
  const height = bend.to - bend.from;
  for (let i = 0; i < p.count; i++) {
    const t = clamp((p.getY(i) - bend.from) / height, 0, 1);
    p.setX(i, p.getX(i) - offset + lerp(offset, bend.x, t * t * (3 - 2 * t)));
    const slope = ((bend.x - offset) * 6 * t * (1 - t)) / height;
    const nx = n.getX(i);
    const ny = n.getY(i) - slope * nx;
    const nz = n.getZ(i);
    const length = Math.hypot(nx, ny, nz) || 1;
    n.setXYZ(i, nx / length, ny / length, nz / length);
  }
  return geometry;
};

/** Endplate pair; aLivery.y holds the metres below the top edge (points by rising z) for the livery lines. */
const endplates = (plateGeometry: BufferGeometry, part: number, top: [number, number][]) => {
  const below = belowTop(top);
  const right = paintPart(plateGeometry, part, 1, (_u, _v, out, p) => {
    out[0] = 0;
    out[1] = below(p.z, p.y);
  });
  return [right, mirrorX(right)];
};

/** Shadow casters only need the shape: square corners, one segment each. */
const proxyPlate = (outline: [number, number][], thickness: number, plane: TPlane, offset: number) =>
  keep(plate(outline, thickness, plane, offset, 0.005, 1), BIN_ATTRIBUTES.proxy);

const buildFrontWing = (bins: IBins, detail: number) => {
  // the span curve carries the scaling alone, so the phone tiers keep the section's smooth leading edge
  const spanRows = around(48, detail, 12);
  bins.paint.push(
    buildElement(FRONT_MAIN, spanRows, detail, PART.wing),
    buildElement(FRONT_FLAP, spanRows, detail, PART.wing, FRONT_ACTIVE),
    buildElement(FRONT_TAB, spanRows, detail, PART.wingStripe, FRONT_ACTIVE),
    ...endplates(slab(FRONT_PLATE, PLATE_THICKNESS, 'zy', FRONT_PLATE_X, 0.04, detail), PART.frontPlate, FRONT_PLATE.slice(1, 4)),
  );
  const foot = carbonPart(slab(FRONT_FOOT, 0.008, 'xz', 0.115, 0.03, detail));
  bins.carbon.push(foot, mirrorX(foot));
  bins.proxy.push(proxyPlate(rect(-0.895, -2.925, 0.895, -2.125), 0.05, 'xz', 0.15));
};

const buildRearWing = (bins: IBins, detail: number) => {
  const spanRows = around(24, detail, 8);
  bins.paint.push(
    buildElement(REAR_MAIN, spanRows, detail, PART.wing),
    buildElement(REAR_FLAP, spanRows, detail, PART.wing, REAR_ACTIVE),
    buildElement(REAR_TAB, spanRows, detail, PART.wingStripe, REAR_ACTIVE),
    ...endplates(
      bendIn(slab(REAR_PLATE, PLATE_THICKNESS, 'zy', REAR_PLATE_X, 0.025, detail), REAR_PLATE_X, REAR_PLATE_BEND),
      PART.rearPlate,
      REAR_PLATE.slice(0, 3),
    ),
  );
  bins.carbon.push(carbonPart(slab(PYLON, 0.02, 'zy', 0, 0.03, detail)));
  // rain light strips along the upright part of each endplate's trailing edge
  const strip = plate(
    [
      [2.341, 0.72],
      [2.359, 0.72],
      [2.39, 0.88],
      [2.372, 0.88],
    ],
    0.002,
    'zy',
    REAR_PLATE_X + PLATE_THICKNESS / 2 + 0.0015,
    0.004,
  );
  bins.lights.push(lightPart(strip, LIGHT.rear), lightPart(mirrorX(strip), LIGHT.rear));
  const plateProxy = proxyPlate(REAR_PLATE.slice(0, 5), 0.03, 'zy', REAR_PLATE_X - 0.01);
  bins.proxy.push(proxyPlate(rect(-REAR_SPAN, 1.88, REAR_SPAN, 2.26), 0.1, 'xz', 0.84), plateProxy, mirrorX(plateProxy));
};

// Floor and diffuser in bare carbon (car-realism 8, research car-2026 4.3).

const FLOOR: [number, number][] = [
  [0.3, -1.2],
  [0.62, -0.9],
  [0.75, -0.5],
  [0.75, 0.8],
  [0.62, 1.15],
  [0.5, 1.35],
  [-0.5, 1.35],
  [-0.62, 1.15],
  [-0.75, 0.8],
  [-0.75, -0.5],
  [-0.62, -0.9],
  [-0.3, -1.2],
];
// the wake boards ahead of the sidepods (RS-FLOOR-BOARD), (z, y)
const BOARD: [number, number][] = [
  [-1.025, 0.125],
  [-0.4, 0.125],
  [-0.4, 0.195],
  [-0.65, 0.36],
  [-1.025, 0.36],
];
// the floor's feet out toward the front tyres (RS-FLOOR-FOOT), (x, z)
const FOOT: [number, number][] = [
  [0.65, -0.475],
  [0.7, -1.025],
  [0.8, -1.025],
  [0.85, -0.95],
  [0.725, -0.475],
];
// half width 0.5 clears the wider rear tyres, whose inner faces sit at x 0.52
const DIFFUSER = { from: 1.35, to: 2.1, roof: 0.3, halfWidth: 0.5 };
const diffuserRoof = (z: number) => 0.047 + (DIFFUSER.roof - 0.047) * smoothstep(DIFFUSER.from, DIFFUSER.to, z);

/** Prism of a closed polyline section; along 'z' the section is (x, y) clockwise seen from behind, along 'x' it is
 * (z, y) running rearward along its underside. Ends are left open. */
const prism = (section: readonly [number, number][], along: 'x' | 'z', from: number, to: number) => {
  const n = section.length;
  return surface(
    (u) => (v, out) => {
      const f = v * n;
      const i = Math.floor(f) % n;
      const t = f - Math.floor(f);
      const [a0, b0] = section[i];
      const [a1, b1] = section[(i + 1) % n];
      const a = lerp(a0, a1, t);
      const b = lerp(b0, b1, t);
      if (along === 'z') out.set(a, b, u);
      else out.set(u, b, a);
    },
    [from, to],
    n,
  );
};

const buildFloor = (bins: IBins, detail: number) => {
  const corners = around(3, detail, 1);
  const pieces: BufferGeometry[] = [plate(FLOOR, 0.012, 'xz', 0.041, 0.04, corners)];
  pieces.push(plate(rect(-0.14, -1.0, 0.14, 1.2), 0.01, 'xz', 0.03, 0.02));
  // the edge curls up 40 mm along the widest part of the floor
  const curl: [number, number][] = [];
  const arcs = detailed(8, detail, 4);
  for (let i = 0; i <= arcs; i++) {
    const a = (-i / arcs) * (Math.PI / 2);
    curl.push([0.71 + 0.042 * Math.cos(a), 0.087 + 0.042 * Math.sin(a)]);
  }
  for (let i = arcs; i >= 0; i--) {
    const a = (-i / arcs) * (Math.PI / 2);
    curl.push([0.71 + 0.038 * Math.cos(a), 0.087 + 0.038 * Math.sin(a)]);
  }
  const edge = prism(curl, 'z', -0.4, 0.8);
  pieces.push(edge, mirrorX(edge));
  // fences under the leading edge of the floor, low swept blades that step back toward the outside
  for (const x of [0.36, 0.44, 0.52]) {
    const back = (x - 0.36) * 0.4;
    const fence = plate(
      [
        [-1.12 + back, 0.04],
        [-0.78 + back, 0.04],
        [-0.82 + back, 0.11],
        [-0.98 + back, 0.19],
        [-1.12 + back, 0.15],
      ],
      0.004,
      'zy',
      x,
      0.03,
      corners,
    );
    pieces.push(fence, mirrorX(fence));
  }
  const board = slab(BOARD, 0.008, 'zy', 0.6, 0.02, detail);
  const foot = slab(FOOT, 0.008, 'xz', 0.085, 0.02, detail);
  pieces.push(board, mirrorX(board), foot, mirrorX(foot));
  for (const piece of pieces) bins.carbon.push(carbonPart(piece));
  bins.proxy.push(proxyPlate(FLOOR, 0.012, 'xz', 0.041));
};

const buildDiffuser = (bins: IBins, detail: number) => {
  const rows = detailed(16, detail, 8);
  const underside: [number, number][] = [];
  const top: [number, number][] = [];
  for (let i = 0; i <= rows; i++) {
    const z = lerp(DIFFUSER.from, DIFFUSER.to, i / rows);
    underside.push([z, diffuserRoof(z)]);
    top.push([z, diffuserRoof(z) + 0.006]);
  }
  const roof = prism([...underside, ...top.reverse()], 'x', -DIFFUSER.halfWidth, DIFFUSER.halfWidth);
  const pieces: BufferGeometry[] = [roof];
  // curved outlines need no corner rounding: one curve segment per corner
  const wall = plate(
    [[DIFFUSER.from, 0.035], [DIFFUSER.to, 0.035], ...underside.slice().reverse()],
    0.008,
    'zy',
    DIFFUSER.halfWidth,
    0.004,
    1,
  );
  pieces.push(wall, mirrorX(wall));
  // the strakes' lower edges rise toward the exit, so from behind they hang as fins under the roof rather than as teeth
  for (const x of [0.2, 0.4]) {
    const strake = plate(
      [[1.45, 0.045], [DIFFUSER.to, 0.1], ...underside.filter(([z]) => z >= 1.45).reverse()],
      0.006,
      'zy',
      x,
      0.003,
      1,
    );
    pieces.push(strake, mirrorX(strake));
  }
  for (const piece of pieces) bins.carbon.push(carbonPart(piece, 0.8));
  // the roof shades the road under the diffuser, which otherwise lights its strakes up from behind like teeth
  bins.proxy.push(keep(roof.clone(), BIN_ATTRIBUTES.proxy));
};

/** The rivals' far mesh wings and floor: flat plates on the same outlines. */
export const farAero = (): BufferGeometry[] => [
  paintPart(plate(rect(-FRONT_SPAN, -2.9, FRONT_SPAN, -2.48), 0.03, 'xz', 0.14, 0.01, 1), PART.wing),
  ...endplates(plate(FRONT_PLATE, PLATE_THICKNESS, 'zy', FRONT_PLATE_X, 0.01, 1), PART.frontPlate, FRONT_PLATE.slice(1, 4)),
  paintPart(plate(rect(-REAR_SPAN, 1.875, REAR_SPAN, 2.27), 0.06, 'xz', 0.84, 0.01, 1), PART.wing),
  ...endplates(plate(REAR_PLATE, PLATE_THICKNESS, 'zy', REAR_PLATE_X, 0.01, 1), PART.rearPlate, REAR_PLATE.slice(0, 3)),
  paintPart(plate(FLOOR, 0.012, 'xz', 0.041, 0.01, 1), PART.carbon),
];

/** Build jobs for the wings, floor and diffuser. */
export const aeroJobs = (bins: IBins, detail: number): IBuildJob[] => [
  { label: 'front wing', weight: 2, run: () => buildFrontWing(bins, detail) },
  { label: 'rear wing', weight: 2, run: () => buildRearWing(bins, detail) },
  { label: 'floor', weight: 1, run: () => buildFloor(bins, detail) },
  { label: 'diffuser', weight: 1, run: () => buildDiffuser(bins, detail) },
];
