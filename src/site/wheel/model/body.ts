// The wheel's static shell: carbon faceplate and back, dimpled grips, paddles, quick release hub and the top marker.
import { Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Shape, TorusGeometry, Vector2, type Material } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { capProfile, faceplateShape, grip, MM, slab, turned, type TPointMm } from './shapes';
import { carbonTextures, dimpleNormal } from './textures';

// a D loop from the top shoulder round to the bottom corner, raked back toward the driver's fingers; right hand side
const GRIP_PATH: readonly TPointMm[] = [
  [88, 54, -10],
  [104, 66, -12],
  [126, 62, -16],
  [142, 42, -19],
  [147, 10, -21],
  [144, -24, -20],
  [132, -54, -17],
  [110, -70, -13],
  [86, -66, -10],
];

const paddleShape = () => {
  const p = new Shape();
  p.moveTo(0, -8);
  p.lineTo(36, -6);
  p.quadraticCurveTo(46, -5, 46, 3);
  p.quadraticCurveTo(45, 10, 34, 9);
  p.lineTo(0, 8);
  p.closePath();
  return p;
};

export const anodised = (hex: number, roughness = 0.32) =>
  new MeshPhysicalMaterial({ color: hex, metalness: 1, roughness, clearcoat: 0.4, clearcoatRoughness: 0.2, envMapIntensity: 1.2 });

/** The materials the controls and the dash share with the shell. */
export interface IShellMaterials {
  readonly blackPlastic: MeshStandardMaterial;
}

export const buildBody = (anisotropy: number): { group: Group; materials: IShellMaterials } => {
  const group = new Group();
  const carbon = carbonTextures(Math.min(8, anisotropy));
  const TILE = 1 / 32; // one weave tile per 32 mm, 2 mm tows
  for (const t of Object.values(carbon)) t.repeat.set(TILE, TILE);

  const faceMat = new MeshPhysicalMaterial({
    color: 0xffffff,
    map: carbon.map,
    roughness: 0.42,
    roughnessMap: carbon.roughnessMap,
    metalness: 0.15,
    clearcoat: 1,
    clearcoatRoughness: 0.07,
    anisotropy: 0.65,
    anisotropyMap: carbon.anisotropyMap,
    envMapIntensity: 1.1,
  });
  const backMat = new MeshPhysicalMaterial({ color: 0x9aa0aa, map: carbon.map, roughness: 0.55, metalness: 0.1, clearcoat: 0.3, clearcoatRoughness: 0.4, envMapIntensity: 0.8 });
  const edgeMat = new MeshPhysicalMaterial({ color: 0x121418, roughness: 0.32, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.1 });
  const rubber = new MeshStandardMaterial({ color: 0x17181c, roughness: 0.82, metalness: 0, normalMap: dimpleNormal(), normalScale: new Vector2(0.9, 0.9), envMapIntensity: 0.7 });
  const blackPlastic = new MeshStandardMaterial({ color: 0x0a0b0d, roughness: 0.42, metalness: 0.2, envMapIntensity: 0.9 });
  const carbonPair: Material[] = [faceMat, edgeMat];
  const backPair: Material[] = [backMat, edgeMat];

  group.add(new Mesh(slab(faceplateShape(), 7, 3.2, 7), carbonPair));
  const back = new Mesh(slab(faceplateShape(9), 22, 4, 6), backPair);
  back.position.z = -13 * MM;
  group.add(back);

  const paddle = slab(paddleShape(), 2.2, 1.1, 3);
  for (const side of [-1, 1]) {
    group.add(
      new Mesh(
        grip(
          GRIP_PATH.map(([x, y, z]) => [side * x, y, z] as const),
          12.5,
          19,
          1.22,
        ),
        rubber,
      ),
    );
    // the shift paddle behind each grip, the clutch paddle under it
    const shift = new Mesh(paddle, carbonPair);
    shift.position.set(side * 78 * MM, 18 * MM, -46 * MM);
    shift.rotation.set(0, side > 0 ? 0 : Math.PI, side * -0.5);
    const clutch = new Mesh(paddle, backPair);
    clutch.scale.set(0.8, 0.75, 1);
    clutch.position.set(side * 76 * MM, -22 * MM, -46 * MM);
    clutch.rotation.set(0, side > 0 ? 0 : Math.PI, side * 0.45);
    group.add(shift, clutch);
  }

  // the quick release hub and its locking ring behind the wheel
  const hub = new Mesh(turned(capProfile(21, 30, 3)), anodised(0x8d939c, 0.26));
  hub.rotation.x = Math.PI;
  hub.position.z = -40 * MM;
  const ring = new Mesh(new TorusGeometry(21.5 * MM, 1.6 * MM, 16, 64), anodised(0xd61f33, 0.3));
  ring.position.z = -52 * MM;
  group.add(hub, ring);

  // the top centre marker, so the driver feels where straight ahead is
  const marker = new Mesh(
    new RoundedBoxGeometry(10 * MM, 4 * MM, 8 * MM, 3, 1.2 * MM),
    new MeshStandardMaterial({ color: 0xffc21a, roughness: 0.35, emissive: 0xffc21a, emissiveIntensity: 0.15 }),
  );
  marker.position.set(0, 66.5 * MM, -4 * MM);
  group.add(marker);

  return { group, materials: { blackPlastic } };
};
