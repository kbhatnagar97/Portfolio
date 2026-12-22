// What the driver never sees: the carbon back shell with the team's plate on it, the shift, overtake and clutch paddles,
// the gearbox housing and the quick release that locks the wheel to the column. Read off photographs taken from the nose.
import { CylinderGeometry, Group, Mesh, MeshStandardMaterial, Path, PlaneGeometry, Shape, TorusGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { MM, spot, type TSpot } from './layout';
import type { TWheelMaterials } from './materials';
import { plateTexture, topTexture } from './marks';
import { bake, mirrored, rounded, slab, turned } from './shapes';

const SHELL = mirrored(
  (
    [
      [896, 30], [690, 33], [515, 50], [478, 72], [440, 104], [300, 108], [252, 150], [250, 226], [292, 276], [342, 332], [392, 420], [436, 560],
      [454, 740], [480, 850], [500, 930], [524, 1000], [604, 1082], [896, 1072],
    ] as const
  ).map(([x, y]) => spot(x, y)),
);
const SHELL_FRONT = -7;
const SHELL_BACK = -42;

// the rear photograph's own scale and centre; x grows to the driver's right as seen from behind, which is mirrored anyway
const rear = (points: readonly TSpot[]) => points.map(([x, y]): TSpot => [(x - 775) * 0.2207, (560 - y) * 0.2207]);
const SHIFT = rear([[150, 268], [185, 260], [244, 275], [545, 452], [645, 455], [645, 505], [470, 502], [330, 420], [172, 416], [150, 388]]);
const OVERTAKE = rear([[270, 452], [300, 441], [364, 447], [556, 556], [536, 594], [300, 566], [270, 528]]);
const CLUTCH_ARM = rear([[405, 912], [596, 908], [636, 852], [662, 872], [622, 958], [418, 984]]);
const CLUTCH_PAD = rear([[284, 902], [312, 884], [400, 886], [412, 912], [406, 1016], [330, 1040], [294, 1010]]);

const place = (mesh: Mesh, z: number) => {
  mesh.position.z = z * MM;
  return mesh;
};

export const buildShell = (m: TWheelMaterials) => {
  const group = new Group();
  group.add(place(new Mesh(slab(rounded(SHELL, 9), SHELL_FRONT - SHELL_BACK - 10, 5, 6), m.twill), SHELL_FRONT));
  const plate = new Mesh(
    new PlaneGeometry(128 * MM, 32 * MM).rotateY(Math.PI),
    new MeshStandardMaterial({ map: plateTexture(), transparent: true, roughness: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  plate.position.set(0, 85 * MM, (SHELL_BACK - 0.25) * MM);
  // the title partner along the top edge, reading toward the driver
  const top = new Mesh(
    new PlaneGeometry(104 * MM, 13 * MM).rotateX(-Math.PI / 2),
    new MeshStandardMaterial({ map: topTexture(), transparent: true, roughness: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  top.position.set(0, (spot(0, 25)[1] + 4.35) * MM, -24 * MM);
  group.add(plate, top);
  return bake(group);
};

export const buildPaddles = (m: TWheelMaterials) => {
  const group = new Group();
  for (const side of [1, -1]) {
    const hand = new Group();
    hand.scale.x = side;
    hand.add(
      place(new Mesh(slab(rounded(SHIFT, 5), 1.8, 0.8, 3), m.anodised), -53),
      place(new Mesh(slab(rounded(OVERTAKE, 6), 1.8, 0.8, 3), m.twill), -47),
      place(new Mesh(slab(rounded(CLUTCH_ARM, 4), 3, 0.8, 3), m.plastic), -50),
      place(new Mesh(slab(rounded(CLUTCH_PAD, 4), 16, 1.6, 4), m.silicone), -40),
    );
    group.add(hand);
  }
  return bake(group);
};

/** The housing, the drilled flange and the splined barrel of the quick release. */
export const buildHub = (m: TWheelMaterials) => {
  const group = new Group();
  const housing = new Mesh(new RoundedBoxGeometry(66 * MM, 60 * MM, 38 * MM, 5, 6 * MM), m.plastic);
  housing.position.set(0, 27 * MM, -61 * MM);
  group.add(housing);
  for (const side of [1, -1]) {
    const boss = new Mesh(new CylinderGeometry(10 * MM, 10 * MM, 20 * MM, 28).rotateZ(Math.PI / 2), m.plastic);
    boss.position.set(side * 42 * MM, 4 * MM, -58 * MM);
    group.add(boss);
    for (const x of [38, 47]) {
      const bolt = new Mesh(turned([[2.4, 0], [2.4, 1.6], [1.2, 1.9], [1.1, 0.8], [0, 0.8]], 18).rotateX(Math.PI), m.steel);
      bolt.position.set(side * x * MM, 19 * MM, -54 * MM);
      group.add(bolt);
    }
  }
  const flange = new Shape().absarc(0, 0, 38, 0, Math.PI * 2, false);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    flange.holes.push(new Path().absarc(Math.cos(a) * 31, Math.sin(a) * 31, 3.4, 0, Math.PI * 2, true));
  }
  const HUB_Y = -40;
  const disc = place(new Mesh(slab(flange, 2.4, 0.5, 2), m.anodised), -74);
  disc.position.y = HUB_Y * MM;
  // base to mouth down the column, then back up inside
  const barrel = new Mesh(
    turned([[27, 0], [27, 6], [24, 8], [24, 20], [25.5, 22], [25.5, 27], [22.5, 29], [22.5, 44], [21, 50], [20, 58], [17.5, 58], [17, 52], [17, 20], [0, 20]], 64).rotateX(Math.PI),
    m.anodised,
  );
  barrel.position.set(0, HUB_Y * MM, -76 * MM);
  const lip = new Mesh(new TorusGeometry(18.8 * MM, 0.9 * MM, 10, 64), m.steel);
  lip.position.set(0, HUB_Y * MM, -134 * MM);
  const spacer = new Mesh(new CylinderGeometry(22 * MM, 26 * MM, 32 * MM, 40).rotateX(Math.PI / 2), m.plastic);
  spacer.position.set(0, HUB_Y * MM, -58 * MM);
  group.add(disc, barrel, lip, spacer);
  return bake(group);
};
