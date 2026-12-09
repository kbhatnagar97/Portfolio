// Wings, floor and diffuser of gdd 13.1 and car-realism 7 and 8: inverted cambered elements with real slot gaps,
// endplates, the swan neck pylons, the floor with its edge curl, plank and fences, and the diffuser with strakes.
import { Vector2 } from 'three';
import type { BufferGeometry } from 'three';
import type { IBuildJob } from '../contracts';
import { airfoil, around, detailed, lerp, mirrorX, path3, plate, rect, smoothstep, steps, surface, sweep } from './geometry';
import type { IAirfoil, TPlane, TRing } from './geometry';
import { BIN_ATTRIBUTES, carbonPart, keep, LIGHT, lightPart, paintPart, PART } from './parts';
import type { IBins } from './parts';
import { DEG } from './spec';

const TAU = Math.PI * 2;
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

/** spanRows: sections across the span; an element whose section never changes along it needs only one band. */
const buildElement = (e: IElement, spanRows: number, detail: number, part: number) => {
  const geometry = surface(elementRing(e), steps(spanRows, -e.span, e.span), detailed(40, detail, 12));
  return paintPart(geometry, part, 1, part === PART.wingStripe ? chordLivery(e.chord) : undefined);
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

// Front wing: a low neutral centre section and two flaps (car-realism 7.1).

const FRONT_SPAN = 0.92;
const outboard = (x: number) => smoothstep(0.3, 0.9, Math.abs(x));
const FRONT_MAIN: IElement = {
  chord: 0.24,
  foil: foil(0.1, 0.06, 0.24),
  span: FRONT_SPAN,
  leading: (x, out) => out.set(-2.92 + 0.04 * (x / FRONT_SPAN) ** 2, 0.075 + 0.1 * outboard(x)),
  angle: () => 4 * DEG,
};
const FRONT_FLAP: IElement = {
  chord: 0.15,
  foil: foil(0.08, 0.08, 0.15),
  span: FRONT_SPAN,
  leading: behind(FRONT_MAIN, 0.025, 0.012),
  angle: (x) => (18 + 8 * outboard(x)) * DEG,
};
const FRONT_TAB: IElement = {
  chord: 0.11,
  foil: foil(0.08, 0.08, 0.11),
  span: FRONT_SPAN,
  leading: behind(FRONT_FLAP, 0.02, 0.012),
  angle: () => 35 * DEG,
};
// low at the nose, rising to cover the tab's trailing edge, the top rolled down into the leading edge
const FRONT_PLATE: [number, number][] = [
  [-2.97, 0.045],
  [-2.42, 0.045],
  [-2.4, 0.13],
  [-2.42, 0.36],
  [-2.5, 0.385],
  [-2.7, 0.33],
  [-2.88, 0.25],
  [-2.97, 0.16],
];

// Rear wing: three elements between square endplates on twin swan neck pylons (car-realism 7.2).

const REAR_SPAN = 0.5;
const fixed = (z: number, y: number) => (_x: number, out: Vector2) => out.set(z, y);
const REAR_MAIN: IElement = {
  chord: 0.26,
  foil: foil(0.12, 0.07, 0.26),
  span: REAR_SPAN,
  leading: fixed(2.03, 0.685),
  angle: () => 8 * DEG,
};
const REAR_FLAP: IElement = {
  chord: 0.17,
  foil: foil(0.09, 0.08, 0.17),
  span: REAR_SPAN,
  leading: fixed(2.257, 0.734),
  angle: () => 28 * DEG,
};
const REAR_TAB: IElement = {
  chord: 0.12,
  foil: foil(0.08, 0.06, 0.12),
  span: REAR_SPAN,
  leading: fixed(2.38, 0.826),
  angle: () => 45 * DEG,
};
const REAR_PLATE: [number, number][] = [
  [1.98, 0.52],
  [2.2, 0.45],
  [2.52, 0.47],
  [2.56, 0.6],
  [2.54, 0.93],
  [2.36, 0.96],
  [2.0, 0.8],
];
const PYLON: [number, number, number][] = [
  [0.065, 0.36, 1.98],
  [0.065, 0.5, 2.02],
  [0.065, 0.66, 2.05],
  [0.065, 0.745, 2.065],
  [0.065, 0.752, 2.11],
  [0.065, 0.722, 2.15],
];

const PLATE_THICKNESS = 0.006;

/** Endplate pair; aLivery.y holds the metres below the top edge (points by rising z) for the livery lines. */
const endplates = (outline: [number, number][], x: number, part: number, top: [number, number][]) => {
  const below = belowTop(top);
  const right = paintPart(plate(outline, PLATE_THICKNESS, 'zy', x, 0.03), part, 1, (_u, _v, out, p) => {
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
    buildElement(FRONT_FLAP, spanRows, detail, PART.wing),
    buildElement(FRONT_TAB, spanRows, detail, PART.wingStripe),
    ...endplates(FRONT_PLATE, FRONT_SPAN + 0.002, PART.frontPlate, FRONT_PLATE.slice(3).reverse()),
  );
  bins.proxy.push(proxyPlate(rect(-FRONT_SPAN, -2.9, FRONT_SPAN, -2.52), 0.05, 'xz', 0.13));
};

const buildRearWing = (bins: IBins, detail: number) => {
  bins.paint.push(
    buildElement(REAR_MAIN, 1, detail, PART.wing),
    buildElement(REAR_FLAP, 1, detail, PART.wing),
    buildElement(REAR_TAB, 1, detail, PART.wingStripe),
    ...endplates(REAR_PLATE, REAR_SPAN + 0.002, PART.rearPlate, REAR_PLATE.slice(4).reverse()),
  );
  const pylon = sweep(
    (t, out) => path3(PYLON, t, out),
    (_t, v, out) => out.set(0.008 * Math.cos(TAU * v), 0.035 * Math.sin(TAU * v)),
    steps(detailed(24, detail, 10)),
    detailed(12, detail, 8),
    undefined,
    { flip: true },
  );
  bins.paint.push(...[pylon, mirrorX(pylon)].map((g) => paintPart(g, PART.navy)));
  // rain light strips on the trailing edge of each endplate
  const strip = plate(
    [
      [2.505, 0.56],
      [2.53, 0.56],
      [2.515, 0.88],
      [2.49, 0.88],
    ],
    0.002,
    'zy',
    REAR_SPAN + 0.0055,
    0.004,
  );
  bins.lights.push(lightPart(strip, LIGHT.rear), lightPart(mirrorX(strip), LIGHT.rear));
  const plateProxy = proxyPlate(REAR_PLATE, 0.03, 'zy', REAR_SPAN - 0.01);
  bins.proxy.push(proxyPlate(rect(-REAR_SPAN, 2.04, REAR_SPAN, 2.44), 0.16, 'xz', 0.79), plateProxy, mirrorX(plateProxy));
};

// Floor and diffuser in bare carbon (car-realism 8).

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
const DIFFUSER = { from: 1.35, to: 2.1, roof: 0.3, halfWidth: 0.55 };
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
  for (const x of [0.15, 0.3, 0.45]) {
    const strake = plate(
      [[1.5, 0.06], [DIFFUSER.to, 0.14], ...underside.filter(([z]) => z >= 1.5).reverse()],
      0.004,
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

/** Build jobs for the wings, floor and diffuser. */
export const aeroJobs = (bins: IBins, detail: number): IBuildJob[] => [
  { label: 'front wing', weight: 2, run: () => buildFrontWing(bins, detail) },
  { label: 'rear wing', weight: 2, run: () => buildRearWing(bins, detail) },
  { label: 'floor', weight: 1, run: () => buildFloor(bins, detail) },
  { label: 'diffuser', weight: 1, run: () => buildDiffuser(bins, detail) },
];
