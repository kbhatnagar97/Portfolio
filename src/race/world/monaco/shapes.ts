// Geometry of the instanced props, in metres at a reference size; instances scale them. Colours are baked per vertex
// (linear) and the instance colour multiplies them.
import { Color, Vector3, type BufferGeometry } from 'three';
import { box, cap, createBuilder, frustum, lathe, rectangle, walls, type IPaint, type TPoint } from './geometry';
import { createRandom } from '../random';

const paint = (hex: string): IPaint => ({ colour: new Color(hex), extras: [] });

/** Phoenix palm trunk, 10 m: a slightly leaning column with darker leaf scar rings. */
export const palmTrunk = (): BufferGeometry => {
  const builder = createBuilder();
  const light = paint('#8c7c68');
  const dark = paint('#6e604f');
  for (let ring = 0; ring < 10; ring++) {
    const y0 = ring;
    const r0 = 0.42 - ring * 0.014;
    const lean0 = (ring / 10) ** 2 * 0.6;
    const lean1 = ((ring + 1) / 10) ** 2 * 0.6;
    const profile: TPoint[] = [[r0 + 0.04, y0], [r0, y0 + 0.5], [r0 - 0.014, y0 + 1]];
    // each ring is its own short lathe, offset by the lean, alternating colour for the leaf scars
    lathe(builder, lean0, 0, 0, profile.slice(0, 2), 7, ring % 2 ? dark : light);
    lathe(builder, (lean0 + lean1) / 2, 0, 0, profile.slice(1), 7, ring % 2 ? light : dark);
  }
  return builder.build();
};

/** Phoenix palm crown, from the top of the trunk: fronds arching out and drooping, a few dead ones below. One face
 * each, upward: the crown's material is double sided. */
export const palmCrown = (): BufferGeometry => {
  const builder = createBuilder();
  const green = new Color('#5e7a3a');
  const dry = new Color('#8a7a52');
  const fronds = 16;
  for (let f = 0; f < fronds + 4; f++) {
    const dead = f >= fronds;
    const angle = dead ? (f - fronds) * 1.7 + 0.4 : (f / fronds) * Math.PI * 2 + (f % 2) * 0.12;
    const rise = dead ? -1.2 : 0.55 - (f % 3) * 0.35; // initial upward slope of the frond
    const length = dead ? 2.6 : 4.2 + (f % 4) * 0.25;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    const colour = dead ? dry : green.clone().multiplyScalar(0.85 + (f % 3) * 0.1);
    const frond: IPaint = { colour, extras: [] };
    const points: [number, number, number, number][] = []; // along, height, half width, edge lift
    for (let k = 0; k <= 5; k++) {
      const t = k / 5;
      points.push([t * length, 0.2 + rise * t * length - 1.6 * t * t * length * 0.35, Math.sin(Math.PI * Math.min(1, t * 1.15)) * 0.55, 0.18]);
    }
    const at = (along: number, height: number, across: number, lift: number) =>
      [ca * along - sa * across, height + lift, sa * along + ca * across] as const;
    for (let k = 0; k < 5; k++) {
      const [a0, h0, w0, l0] = points[k];
      const [a1, h1, w1, l1] = points[k + 1];
      for (const side of [-1, 1]) {
        const p = [at(a0, h0, 0, 0), at(a1, h1, 0, 0), at(a1, h1, side * w1, l1 * w1), at(a0, h0, side * w0, l0 * w0)];
        const first = builder.vertexCount;
        for (const [x, y, z] of p) builder.vertex(x, y, z, -sa * side * 0.3, 1, ca * side * 0.3, 0, 0, frond);
        if (side > 0) {
          builder.triangle(first, first + 2, first + 1);
          builder.triangle(first, first + 3, first + 2);
        } else {
          builder.triangle(first, first + 1, first + 2);
          builder.triangle(first, first + 2, first + 3);
        }
      }
    }
  }
  return builder.build();
};

/** Umbrella pine trunk, 9 m to the crown, bending into its lean. */
export const pineTrunk = (): BufferGeometry => {
  const builder = createBuilder();
  const bark = paint('#6f5444');
  const steps = 6;
  const sides = 6;
  const rings = Array.from({ length: steps + 1 }, (_, k) => {
    const t = k / steps;
    const lean = 1.2 * t * t;
    const radius = 0.34 - 0.18 * t;
    return Array.from({ length: sides }, (_, s) => {
      const a = (s / sides) * Math.PI * 2;
      return builder.vertex(lean + Math.cos(a) * radius, 9 * t, Math.sin(a) * radius, Math.cos(a), 0, Math.sin(a), 0, 0, bark);
    });
  });
  for (let k = 0; k < steps; k++) {
    for (let s = 0; s < sides; s++) {
      const next = (s + 1) % sides;
      builder.triangle(rings[k][s], rings[k + 1][s], rings[k][next]);
      builder.triangle(rings[k][next], rings[k + 1][s], rings[k + 1][next]);
    }
  }
  return builder.build();
};

interface ITuft {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
  readonly height: number; // half its height
}

/** A crown of overlapping soft tufts lit as one mass: normals lean out from the crown's middle, and the colour darkens
 * toward the underside of the crown and of every tuft. */
const canopy = (tufts: readonly ITuft[], middle: number, under: string, over: string): BufferGeometry => {
  const builder = createBuilder();
  const low = new Color(under);
  const high = new Color(over);
  const bottom = Math.min(...tufts.map((t) => t.y - t.height));
  const top = Math.max(...tufts.map((t) => t.y + t.height));
  const sides = 6;
  const normal = new Vector3();
  const outward = new Vector3();
  for (const tuft of tufts) {
    const vertex = (polar: number, a: number) => {
      const ex = Math.sin(polar) * Math.cos(a);
      const ey = Math.cos(polar);
      const ez = Math.sin(polar) * Math.sin(a);
      const x = tuft.x + ex * tuft.radius;
      const y = tuft.y + ey * tuft.height;
      const z = tuft.z + ez * tuft.radius;
      normal.set(ex / tuft.radius, ey / tuft.height, ez / tuft.radius).normalize();
      normal.add(outward.set(x, y - middle, z).normalize()).normalize();
      const colour = low.clone().lerp(high, (y - bottom) / (top - bottom)).multiplyScalar(0.8 + 0.1 * (ey + 1));
      return builder.vertex(x, y, z, normal.x, normal.y, normal.z, 0, 0, { colour, extras: [] });
    };
    const crest = vertex(0, 0);
    const rings = [0.3, 0.55, 0.8].map((f) => Array.from({ length: sides }, (_, k) => vertex(f * Math.PI, (k / sides) * Math.PI * 2)));
    const foot = vertex(Math.PI, 0);
    const last = rings[rings.length - 1];
    for (let k = 0; k < sides; k++) {
      const next = (k + 1) % sides;
      builder.triangle(rings[0][k], crest, rings[0][next]);
      for (let j = 0; j + 1 < rings.length; j++) {
        builder.triangle(rings[j + 1][k], rings[j][k], rings[j + 1][next]);
        builder.triangle(rings[j + 1][next], rings[j][k], rings[j][next]);
      }
      builder.triangle(foot, last[k], last[next]);
    }
  }
  return builder.build();
};

/** Tufts in a ring round a middle one, jittered from a seed. */
const tuftRing = (seed: number, count: number, middle: ITuft, distance: number, y: number, radius: number, height: number): ITuft[] => {
  const random = createRandom(seed);
  return [
    middle,
    ...Array.from({ length: count }, (_, k) => {
      const a = ((k + random() * 0.4) / count) * Math.PI * 2;
      const d = distance * (0.9 + random() * 0.2);
      return { x: Math.cos(a) * d, y: y + random() * 0.4, z: Math.sin(a) * d, radius: radius * (0.93 + random() * 0.14), height: height * (0.92 + random() * 0.16) };
    }),
  ];
};

/** Umbrella pine crown from its underside: a wide flat canopy, its middle a little higher. */
export const pineCrown = (): BufferGeometry =>
  canopy(tuftRing(31, 6, { x: 0, y: 2.3, z: 0, radius: 2.9, height: 1.25 }, 3.2, 1.6, 2.3, 1.05), 1.8, '#2b3f22', '#47663a');

/** Street tree crown, a plane or nettle tree: a rounded head. */
export const broadleafCrown = (): BufferGeometry =>
  canopy(tuftRing(57, 5, { x: 0, y: 3.3, z: 0, radius: 2.3, height: 1.9 }, 2, 2.2, 2.1, 1.7), 2.8, '#2f4524', '#587a3c');

/** Street light, 7 m: a dark green pole with a curved arm and a lantern. */
export const streetLight = (): BufferGeometry => {
  const builder = createBuilder();
  const iron = paint('#2b3329');
  const glass = paint('#d8d4c4');
  lathe(builder, 0, 0, 0, [[0.16, 0], [0.12, 0.6], [0.08, 0.7], [0.06, 7]], 6, iron);
  box(builder, 0, 0.55, 0, 0.08, 1.1, 6.85, 6.95, iron); // arm out over the road (local +Z)
  box(builder, 0, 1.05, 0, 0.42, 0.42, 6.35, 6.85, glass);
  box(builder, 0, 1.05, 0, 0.5, 0.5, 6.85, 6.97, iron);
  return builder.build();
};

/** Market parasol: pole and an eight sided canopy, 2.6 m high, 3.2 m across. */
export const parasol = (): BufferGeometry => {
  const builder = createBuilder();
  lathe(builder, 0, 0, 0, [[0.04, 0], [0.04, 2.5]], 5, paint('#e8e4da'));
  const canopy = paint('#f1ede2');
  lathe(builder, 0, 0, 0, [[1.6, 2.1], [1.55, 2.12], [0.05, 2.62]], 8, canopy);
  lathe(builder, 0, 0, 0, [[0.05, 2.08], [1.6, 2.1]], 8, paint('#cfc9bb')); // underside
  return builder.build();
};

/** Turned stone baluster, 0.72 m: a belly and a neck, which is all that shows at speed. Three hundred stand at Portier
 * on every tier, so each stays at 30 triangles. */
export const baluster = (): BufferGeometry => {
  const builder = createBuilder();
  lathe(builder, 0, 0, 0, [[0.07, 0], [0.1, 0.3], [0.045, 0.6], [0.075, 0.72]], 5, paint('#e9e4d8'));
  return builder.build();
};

/** A crowd card: a 1 by 1 quad standing on y 0, facing +Z, textured from the crowd atlas. */
export const crowdCard = (): BufferGeometry => {
  const builder = createBuilder();
  const white = paint('#ffffff');
  const a = builder.vertex(-0.5, 0, 0, 0, 0, 1, 0, 0, white);
  const b = builder.vertex(0.5, 0, 0, 0, 0, 1, 1, 0, white);
  const c = builder.vertex(0.5, 1, 0, 0, 0, 1, 1, 1, white);
  const d = builder.vertex(-0.5, 1, 0, 0, 0, 1, 0, 1, white);
  builder.triangle(a, b, c);
  builder.triangle(a, c, d);
  return builder.build();
};

const HULL_LENGTH = 40;
const HULL_BEAM = 8.4;
export const YACHT_REFERENCE = HULL_LENGTH;

const halfBreadth = (t: number) => (HULL_BEAM / 2) * (t < 0.45 ? 0.92 + 0.08 * Math.sin((t / 0.45) * Math.PI * 0.5) : Math.sqrt(Math.max(0, 1 - ((t - 0.45) / 0.55) ** 2)));
const sheer = (t: number) => 2.6 + 1.1 * t * t;
const waterline = (t: number) => (t < 0.03 || t > 0.9 ? 0 : halfBreadth(t) * 0.84 * Math.min(1, (0.9 - t) / 0.25));

/** Motor yacht hull, 40 m, from the waterline up (nothing below it shows through the sea). Bow toward +Z. */
export const yachtHull = (): BufferGeometry => {
  const builder = createBuilder();
  const topsides = paint('#f3f3ef');
  const boot = paint('#26303a');
  const deck = paint('#a37c55');
  const stations = 18;
  const z = (t: number) => -HULL_LENGTH / 2 + t * HULL_LENGTH;
  // per station: deck edge, stripe, waterline; each band built apart so the stripe stays crisp. The boot top is a thin
  // line, so from across the harbour the hull reads as one white side and not as a striped band.
  const section = (t: number) => {
    const b = halfBreadth(t);
    const h = sheer(t);
    const w = waterline(t);
    const stripe = 0.3;
    const bAtStripe = w + (b - w) * Math.min(1, stripe / h) * 1.6;
    return [[b, h], [Math.min(b, bAtStripe), stripe], [w, 0]] as const;
  };
  for (const side of [-1, 1]) {
    for (let k = 0; k < stations; k++) {
      const t0 = k / stations;
      const t1 = (k + 1) / stations;
      const s0 = section(t0);
      const s1 = section(t1);
      for (let band = 0; band < 2; band++) {
        const p = [
          [side * s0[band][0], s0[band][1], z(t0)],
          [side * s1[band][0], s1[band][1], z(t1)],
          [side * s1[band + 1][0], s1[band + 1][1], z(t1)],
          [side * s0[band + 1][0], s0[band + 1][1], z(t0)],
        ];
        const ux = p[1][0] - p[0][0];
        const uy = p[1][1] - p[0][1];
        const uz = p[1][2] - p[0][2];
        const vx = p[3][0] - p[0][0];
        const vy = p[3][1] - p[0][1];
        const vz = p[3][2] - p[0][2];
        let nx = uy * vz - uz * vy;
        let ny = uz * vx - ux * vz;
        let nz = ux * vy - uy * vx;
        if (nx * side < 0) [nx, ny, nz] = [-nx, -ny, -nz];
        const length = Math.hypot(nx, ny, nz) || 1;
        const first = builder.vertexCount;
        for (const [x, y, zz] of p) builder.vertex(x, y, zz, nx / length, ny / length, nz / length, 0, 0, band === 0 ? topsides : boot);
        if (side > 0) {
          builder.triangle(first, first + 1, first + 2);
          builder.triangle(first, first + 2, first + 3);
        } else {
          builder.triangle(first, first + 2, first + 1);
          builder.triangle(first, first + 3, first + 2);
        }
      }
    }
  }
  // the deck, following the sheer
  for (let k = 0; k < stations; k++) {
    const t0 = k / stations;
    const t1 = (k + 1) / stations;
    const first = builder.vertexCount;
    builder.vertex(-halfBreadth(t0), sheer(t0), z(t0), 0, 1, 0, 0, 0, deck);
    builder.vertex(halfBreadth(t0), sheer(t0), z(t0), 0, 1, 0, 0, 0, deck);
    builder.vertex(halfBreadth(t1), sheer(t1), z(t1), 0, 1, 0, 0, 0, deck);
    builder.vertex(-halfBreadth(t1), sheer(t1), z(t1), 0, 1, 0, 0, 0, deck);
    builder.triangle(first, first + 2, first + 1);
    builder.triangle(first, first + 3, first + 2);
  }
  // the transom
  const [[b, h], [bs, hs], [w]] = section(0);
  const transom: TPoint[] = [[-b, h], [b, h], [bs, hs], [w, 0], [-w, 0], [-bs, hs]];
  const first = builder.vertexCount;
  for (const [x, y] of transom) builder.vertex(x, y, -HULL_LENGTH / 2, 0, 0, -1, 0, 0, y > 0.3 ? topsides : boot);
  for (let k = 1; k + 1 < transom.length; k++) builder.triangle(first, first + k, first + k + 1);
  return builder.build();
};

/** Decks above a 40 m hull: three raked deckhouses, each white round a band of tinted glazing, terrace roofs and a
 * radar arch. The glazing is a slim slate band, not a black one taking most of each deck, so from across the water a
 * yacht reads as a white superstructure with windows instead of a stack of black and white stripes. */
export const yachtCabin = (): BufferGeometry => {
  const builder = createBuilder();
  const white = paint('#f4f4f0');
  const glass = paint('#3a4d60');
  const house = (z0: number, z1: number, width: number, base: number, height: number, glassFrom: number, glassTo: number) => {
    const rake = 1.6;
    const lower = rectangle(0, (z0 + z1) / 2, 0, width, z1 - z0);
    const upper = rectangle(0, (z0 + z1 - rake) / 2, 0, width - 0.3, z1 - z0 - rake);
    const at = (f: number) => lower.map(([x, zz], i) => [x + (upper[i][0] - x) * f, zz + (upper[i][1] - zz) * f] as TPoint);
    frustum(builder, lower, at(glassFrom / height), base, base + glassFrom, white);
    frustum(builder, at(glassFrom / height), at(glassTo / height), base + glassFrom, base + glassTo, glass);
    frustum(builder, at(glassTo / height), upper, base + glassTo, base + height, white);
    cap(builder, upper, base + height, white);
    box(builder, 0, z0 - 1.4, 0, width + 0.4, 3.2, base + height - 0.15, base + height + 0.05, white); // terrace roof aft
  };
  house(-14, 9, 6.6, 2.8, 2.8, 1.0, 2.0);
  house(-11, 5, 6.0, 5.6, 2.6, 0.9, 1.9);
  house(-7, 2.5, 5.0, 8.2, 2.4, 0.8, 1.8);
  box(builder, 0, -3, 0, 3.4, 1.2, 10.6, 12.2, white);
  walls(builder, rectangle(0, -3, 0, 0.3, 0.3), 12.2, 14.5, white);
  // the radar arch: two legs and a bar over the top deck, the one upright every motor yacht shows
  for (const x of [-1.6, 1.6]) walls(builder, rectangle(x, -4.5, 0, 0.25, 0.25), 10.6, 15.2, white);
  box(builder, 0, -4.5, 0, 3.6, 0.5, 15.2, 15.6, white);
  return builder.build();
};

/** Sailing yacht mast, 1 m tall before scaling, with spreaders. */
export const mast = (): BufferGeometry => {
  const builder = createBuilder();
  const metal = paint('#d8dadc');
  frustum(builder, rectangle(0, 0, 0, 0.36, 0.5), rectangle(0, 0, 0, 0.16, 0.24), 0, 1, metal);
  box(builder, 0, 0, 0, 3.6, 0.08, 0.55, 0.556, metal);
  box(builder, 0, 0, 0, 2.4, 0.07, 0.78, 0.786, metal);
  return builder.build();
};

