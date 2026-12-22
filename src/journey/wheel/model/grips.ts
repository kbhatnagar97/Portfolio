// The two grips, open at the bottom as the real ones are: a carbon cap with its drum, the moulded handle with the spoke
// that joins it to the frame, and two harder sleeves down to the rounded end. Built once for the driver's left and mirrored.
import { Group, Mesh } from 'three';
import { MM, spot } from './layout';
import type { TWheelMaterials } from './materials';
import { bake, rounded, slab, sleeve, type TPointMm } from './shapes';

const at = (px: number, py: number, z: number): TPointMm => [...spot(px, py), z];

const HANDLE: readonly TPointMm[] = [at(134, 366, -9), at(124, 470, -10), at(122, 590, -11), at(131, 700, -11), at(150, 830, -11), at(186, 960, -10), at(240, 1090, -9), at(322, 1240, -7)];
// half widths read off the photo down the handle, mm
const WIDTHS: readonly (readonly [t: number, r: number])[] = [[0, 15.8], [0.14, 17], [0.28, 18], [0.42, 17.6], [0.56, 16.4], [0.72, 14.8], [0.86, 13], [1, 11.4]];
const SLEEVES = [0.525, 0.775] as const; // where the handle's silicone ends and the lower sleeves meet
const SPOKE: readonly TPointMm[] = [at(128, 620, -11), at(200, 617, -10), at(262, 613, -8), at(330, 610, -7)];
const SPOKE_PLATE = [[298, 520], [350, 486], [424, 450], [452, 474], [466, 560], [468, 650], [454, 702], [426, 732], [404, 726], [300, 706]] as const;
const CAP = [[70, 152], [92, 136], [180, 134], [206, 150], [213, 235], [226, 292], [219, 334], [206, 380], [56, 384], [49, 338], [62, 288], [58, 218]] as const;

const widthAt = (t: number) => {
  let k = 1;
  while (k < WIDTHS.length - 1 && WIDTHS[k][0] < t) k++;
  const [t0, r0] = WIDTHS[k - 1];
  const [t1, r1] = WIDTHS[k];
  const f = Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
  return r0 + (r1 - r0) * f * f * (3 - 2 * f);
};
const handle = (grow: number) => (t: number) => [widthAt(t) + grow, (widthAt(t) + grow) * 1.12] as const;
// flares where it leaves the handle, so the two read as one moulding
const spoke = (t: number) => [17 + 10 * (1 - t) ** 3, 8.5 + 7 * (1 - t) ** 2] as const;

export const buildGrip = (m: TWheelMaterials, side: 1 | -1) => {
  const group = new Group();
  const hand = new Group();
  hand.scale.x = -side; // built for the left
  hand.add(
    new Mesh(sleeve(HANDLE, handle(0), { to: SLEEVES[0], rows: 60 }), m.silicone),
    new Mesh(sleeve(HANDLE, handle(0.45), { from: SLEEVES[0], to: SLEEVES[1], rows: 30 }), m.sleeve),
    new Mesh(sleeve(HANDLE, handle(1), { from: SLEEVES[1], to: 1, rows: 48, round: 9 }), m.sleeve),
    new Mesh(sleeve(SPOKE, spoke, { rows: 30 }), m.silicone),
  );
  const plate = new Mesh(slab(rounded(SPOKE_PLATE.map(([x, y]) => spot(x, y)), 5), 15, 1.6, 4), m.plastic);
  plate.position.z = 3 * MM;
  const cap = new Mesh(slab(rounded(CAP.map(([x, y]) => spot(x, y)), 4), 20, 3, 5), m.frame);
  cap.position.z = 4.5 * MM;
  hand.add(plate, cap);
  group.add(hand);
  return bake(group);
};
