// The seven navigation buttons and the two rotaries. Buttons glow when lit and sink when pressed.
import {
  AdditiveBlending,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  PlaneGeometry,
  Vector2,
  type BufferGeometry,
  type MeshStandardMaterial,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { WHEEL_BUTTONS, type IWheelButton, type TWheelCode } from '../buttons';
import { anodised } from './body';
import { CAP_TOP, ROTARIES, rotaryAngle } from './layout';
import { capProfile, MM, turned } from './shapes';
import { glowTexture, knurlNormal } from './textures';

interface IButtonState {
  readonly def: IWheelButton;
  readonly cap: Mesh;
  readonly capMat: MeshPhysicalMaterial;
  level: number;
  target: number;
  press: number;
}

const HALO_CAP = 4.2; // the cap radius, mm, whose halo is the plain 16 mm plane

const memo = <K, V>(make: (k: K) => V) => {
  const cache = new Map<K, V>();
  return (k: K) => {
    let v = cache.get(k);
    if (v === undefined) cache.set(k, (v = make(k)));
    return v;
  };
};

export const buildControls = (blackPlastic: MeshStandardMaterial) => {
  const group = new Group();
  const capGeo = memo((r: number): BufferGeometry => turned(capProfile(r, CAP_TOP, 1.9)));
  // outer wall up, over the top, inner wall down, so every face points out of the ring
  const guardGeo = memo(
    (r: number): BufferGeometry =>
      turned([
        [r + 3.4, 0],
        [r + 3.2, 2.6],
        [r + 2.6, 3.2],
        [r + 1.1, 3.2],
        [r + 0.5, 2.6],
        [r + 0.5, 0],
      ]),
  );
  const halos = new InstancedMesh(
    new PlaneGeometry(16 * MM, 16 * MM),
    new MeshBasicMaterial({ map: glowTexture(), transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false }),
    WHEEL_BUTTONS.length,
  );
  const m4 = new Matrix4();
  const scale = new Matrix4();
  const buttons = new Map<TWheelCode, IButtonState>();
  WHEEL_BUTTONS.forEach((def, i) => {
    const color = new Color(def.color);
    const capMat = new MeshPhysicalMaterial({ color, roughness: 0.28, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08, emissive: color, emissiveIntensity: 0.08, envMapIntensity: 0.9 });
    const cap = new Mesh(capGeo(def.r), capMat);
    const holder = new Group();
    holder.position.set(def.x * MM, def.y * MM, 0);
    holder.add(new Mesh(guardGeo(def.r), blackPlastic), cap);
    group.add(holder);
    const halo = def.r / HALO_CAP; // a 6.4 mm cap gets a 24 mm halo
    m4.makeTranslation(def.x * MM, def.y * MM, 6 * MM).multiply(scale.makeScale(halo, halo, 1));
    halos.setMatrixAt(i, m4);
    halos.setColorAt(i, new Color(0));
    buttons.set(def.code, { def, cap, capMat, level: 0, target: 0, press: 0 });
  });
  group.add(halos);

  const knobMat = anodised(0x34383f, 0.34);
  knobMat.normalMap = knurlNormal();
  knobMat.normalScale = new Vector2(0.6, 0.6);
  for (const r of ROTARIES) {
    const base = new Mesh(
      turned([
        [r.r + 1.8, 0],
        [r.r + 1.8, 1.4],
        [r.r + 1.2, 2],
        [0, 2],
      ]),
      blackPlastic,
    );
    const knob = new Mesh(turned(capProfile(r.r, 9, 1.6)), knobMat);
    knob.position.z = 1.6 * MM;
    const a = rotaryAngle(r.pos);
    const pointer = new Mesh(new RoundedBoxGeometry(1.6 * MM, r.r * 0.9 * MM, 0.8 * MM, 2, 0.4 * MM), new MeshBasicMaterial({ color: r.pointer, toneMapped: false }));
    pointer.position.set(Math.cos(a) * r.r * 0.5 * MM, Math.sin(a) * r.r * 0.5 * MM, 10.7 * MM);
    pointer.rotation.z = a - Math.PI / 2;
    const holder = new Group();
    holder.position.set(r.x * MM, r.y * MM, 0);
    holder.add(base, knob, pointer);
    group.add(holder);
  }

  const tint = new Color();
  return {
    group,
    /** Lights one button, or none. */
    light(code: TWheelCode | null) {
      for (const b of buttons.values()) b.target = b.def.code === code ? 1 : 0;
    },
    press(code: TWheelCode) {
      const b = buttons.get(code);
      if (b) b.press = 1;
    },
    /** Eases the glow and the press; true while anything still moves. */
    update(k: number, dt: number) {
      let busy = false;
      let i = 0;
      for (const b of buttons.values()) {
        b.level += (b.target - b.level) * k;
        b.press = Math.max(0, b.press - dt * 6);
        if (Math.abs(b.target - b.level) > 0.002 || b.press > 0) busy = true;
        b.capMat.emissiveIntensity = 0.08 + b.level * 1.35;
        b.cap.position.z = -b.press * 1.3 * MM;
        halos.setColorAt(i++, tint.set(b.def.color).multiplyScalar(b.level * 0.9));
      }
      if (halos.instanceColor) halos.instanceColor.needsUpdate = true;
      return busy;
    },
  };
};
