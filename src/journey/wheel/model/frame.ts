// The front shell: the carbon frame with its rolled edge, and the dark insert every control is mounted on.
import { Group, Mesh } from 'three';
import { MM, PLATE_Z, spot, type TSpot } from './layout';
import type { TWheelMaterials } from './materials';
import { bake, bead, mirrored, rounded, slab } from './shapes';

const outline = (points: readonly TSpot[]) => mirrored(points.map(([x, y]) => spot(x, y)));

// the left half of each outline, read off the photo from the top centre round to the bottom centre: along the top step,
// round the N button's ear, down past the thumb's window, behind the spoke, round the lower window and along the arm
const FRAME = outline([
  [896, 25], [690, 28], [505, 44], [468, 66], [438, 94], [395, 100], [285, 97], [228, 112], [202, 160], [200, 215], [222, 268], [262, 292],
  [312, 300], [352, 345], [384, 400], [404, 455], [425, 560], [440, 745], [466, 850], [488, 930], [489, 985], [462, 1014], [322, 1082], [368, 1200],
  [600, 1137], [740, 1114], [896, 1106],
]);
const INSERT = outline([
  [896, 50], [700, 52], [522, 66], [490, 86], [457, 114], [400, 121], [290, 118], [248, 131], [224, 168], [223, 212], [241, 251], [272, 272],
  [322, 280], [372, 332], [405, 395], [430, 470], [460, 560], [468, 640], [470, 745], [494, 850], [513, 930], [521, 985], [545, 1046], [592, 1084],
  [702, 1070], [896, 1062],
]);

export const frameShape = () => rounded(FRAME, 7);

export const buildFrame = (m: TWheelMaterials) => {
  const group = new Group();
  const shape = frameShape();
  group.add(new Mesh(slab(shape, 15, 1.4, 4), m.frame), new Mesh(bead(shape, 2.5, -1.6), m.frame));
  return bake(group);
};

export const buildInsert = (m: TWheelMaterials) => {
  const group = new Group();
  const plate = new Mesh(slab(rounded(INSERT, 6), 3, 0.7, 3), m.insert);
  plate.position.z = PLATE_Z * MM;
  group.add(plate);
  return group;
};
