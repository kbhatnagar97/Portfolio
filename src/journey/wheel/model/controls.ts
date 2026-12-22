// The controls: ten push buttons that glow when lit and sink when pressed, five rotaries that click round, the four
// ribbed drums, and the small lamps and screws between them.
import {
  AdditiveBlending,
  CircleGeometry,
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RingGeometry,
  SphereGeometry,
  type BufferGeometry,
  type Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { WHEEL_BUTTONS, type IWheelButton, type TWheelCode } from '../buttons';
import { CAP_TOP, GRIP_BUTTONS, LAMPS, MM, PLATE_Z, ROTARIES, SCREWS, THUMBWHEELS, type TKnobId } from './layout';
import { drumTexture, windowAt, type ILettering } from './marks';
import type { TWheelMaterials } from './materials';
import { bake, capProfile, turned } from './shapes';
import { glowTexture } from './textures';

interface IButtonState {
  readonly def: IWheelButton;
  readonly cap: Group;
  readonly capMat: MeshPhysicalMaterial;
  level: number;
  target: number;
  press: number;
}

interface IKnobState {
  readonly turning: Group;
  angle: number;
  target: number;
}

const HALO_CAP = 4.2; // the cap radius, mm, whose halo is the plain 16 mm plane
const CAP_H = CAP_TOP - PLATE_Z;
const KNOB_H = 15;
const DETENT = Math.PI / 6;
const DRUM = { r: 11, w: 7.4, proud: 3.4 } as const;

const memo = <K, V>(make: (k: K) => V) => {
  const cache = new Map<K, V>();
  return (k: K) => {
    let v = cache.get(k);
    if (v === undefined) cache.set(k, (v = make(k)));
    return v;
  };
};

/** Lettering drawn over a part, never hidden by it. */
export const inkMaterial = (letters: ILettering) =>
  new MeshStandardMaterial({ map: letters.texture, transparent: true, roughness: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });

export const buildButtons = (m: TWheelMaterials, letters: ILettering, ink: MeshStandardMaterial) => {
  const group = new Group();
  const capGeo = memo((r: number): BufferGeometry => turned(capProfile(r, CAP_H, Math.min(2.4, r * 0.34), 10), 56));
  // outer wall up, over the top, inner wall down, so every face points out of the ring
  const collarGeo = memo(
    (r: number): BufferGeometry =>
      turned([
        // the switch behind the panel, seen once the wheel comes apart
        [0, -9],
        [r * 0.62, -9],
        [r * 0.62, -3],
        [r + 0.6, -3],
        [r + 0.6, 0],
        [r + 2.5, 0],
        [r + 2.3, 1.8],
        [r + 1.7, 2.3],
        [r + 0.9, 2.3],
        [r + 0.45, 1.8],
        [r + 0.45, 0],
      ]),
  );
  const halos = new InstancedMesh(
    new PlaneGeometry(16 * MM, 16 * MM),
    new MeshBasicMaterial({ map: glowTexture(), transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false }),
    WHEEL_BUTTONS.length,
  );
  halos.renderOrder = 3;
  const m4 = new Matrix4();
  const scale = new Matrix4();
  const buttons = new Map<TWheelCode, IButtonState>();
  WHEEL_BUTTONS.forEach((def, i) => {
    const color = new Color(def.color);
    const capMat = new MeshPhysicalMaterial({ color, roughness: 0.32, metalness: 0, clearcoat: 0.9, clearcoatRoughness: 0.12, emissive: color, emissiveIntensity: 0.05, envMapIntensity: 0.55 });
    const cap = new Group();
    cap.userData.live = true;
    cap.position.set(def.x * MM, def.y * MM, PLATE_Z * MM);
    cap.add(new Mesh(capGeo(def.r), capMat));
    if (def.code === 'N' || def.code === 'PIT' || def.code === 'RADIO') {
      // the moulded peg a gloved thumb finds
      const peg = new Mesh(new SphereGeometry(def.r * 0.17 * MM, 20, 14), capMat);
      peg.position.set(0, def.r * 0.12 * MM, CAP_H * MM);
      cap.add(peg);
    }
    if (def.ink) {
      const word = new Mesh(letters.quad(def.code, def.r * 1.95), ink);
      word.position.z = (CAP_H + 0.08) * MM;
      word.renderOrder = 2;
      cap.add(word);
    }
    const collar = new Mesh(collarGeo(def.r), m.plastic);
    collar.position.copy(cap.position);
    group.add(collar, cap);
    const halo = def.r / HALO_CAP;
    m4.makeTranslation(def.x * MM, def.y * MM, (CAP_TOP + 1.5) * MM).multiply(scale.makeScale(halo, halo, 1));
    halos.setMatrixAt(i, m4);
    halos.setColorAt(i, new Color(0));
    buttons.set(def.code, { def, cap, capMat, level: 0, target: 0, press: 0 });
  });

  for (const [x, y] of LAMPS) {
    const rim = new Mesh(turned([[4.6, 0], [4.5, 1.5], [3.6, 1.9], [3.1, 1.2], [3.1, 0]], 32), m.plastic);
    const lens = new Mesh(new SphereGeometry(3.2 * MM, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.7), m.lens);
    for (const part of [rim, lens]) {
      part.position.set(x * MM, y * MM, PLATE_Z * MM);
      group.add(part);
    }
  }
  bake(group);
  group.add(halos);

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
    /** A cap's centre in world space, wherever the wheel's layers have gone. */
    capAt(code: TWheelCode, out: Vector3) {
      const b = buttons.get(code);
      return b ? b.cap.localToWorld(out.set(0, 0, CAP_H * MM)) : out;
    },
    /** Eases the glow and the press; true while anything still moves. */
    update(k: number, dt: number) {
      let busy = false;
      let i = 0;
      for (const b of buttons.values()) {
        b.level += (b.target - b.level) * k;
        b.press = Math.max(0, b.press - dt * 6);
        if (Math.abs(b.target - b.level) > 0.002 || b.press > 0) busy = true;
        b.capMat.emissiveIntensity = 0.05 + b.level * 1.1;
        b.cap.position.z = (PLATE_Z - b.press * 1.8) * MM;
        halos.setColorAt(i++, tint.set(b.def.color).multiplyScalar(b.level * 0.8));
      }
      if (halos.instanceColor) halos.instanceColor.needsUpdate = true;
      return busy;
    },
  };
};

export const buildRotaries = (m: TWheelMaterials, letters: ILettering, ink: MeshStandardMaterial) => {
  const group = new Group();
  const knobs = new Map<TKnobId, IKnobState>();
  for (const r of ROTARIES) {
    const holder = new Group();
    holder.position.set(r.x * MM, r.y * MM, PLATE_Z * MM);
    holder.add(
      new Mesh(
        turned([
          [0, -12],
          [r.knob * 0.9, -12],
          [r.knob * 0.9, -2],
          [r.base - 2, -2],
          [r.base - 2, 0],
          [r.base, 0],
          [r.base, 1.8],
          [r.base - 0.7, 2.6],
          [r.ring + 0.5, 3],
          [0, 3],
        ], 72),
        m.plastic,
      ),
    );
    // the ring turns with the knob: a coloured band open at the pointer, where the window shows the position
    const turning = new Group();
    turning.userData.live = true;
    const gap = 0.42;
    const band = new Mesh(
      new RingGeometry((r.knob + 0.8) * MM, r.ring * MM, 72, 1, Math.PI / 2 + gap, Math.PI * 2 - 2 * gap),
      new MeshPhysicalMaterial({ color: r.colour, roughness: 0.35, metalness: r.label === 'ENGINE' ? 0.5 : 0.1, clearcoat: 0.6, clearcoatRoughness: 0.2, envMapIntensity: 0.6 }),
    );
    band.position.z = 3.08 * MM;
    const [wx, wy] = windowAt((r.knob + r.ring) / 2 + 0.5, 12);
    const digit = new Mesh(letters.quad(`#${r.pos}`, 5.4), ink);
    digit.position.set(wx * MM, wy * MM, 3.12 * MM);
    digit.renderOrder = 2;
    const knob = new Mesh(turned([[r.knob + 0.5, 0], [r.knob + 0.3, 1], ...capProfile(r.knob - 0.4, KNOB_H, 1.1, 6).slice(1, -1)], 72), m.knob);
    knob.position.z = 3 * MM;
    // the ribs stop at the rim: the face that carries the name is plain
    const face = new Mesh(new CircleGeometry((r.knob - 1.4) * MM, 48), m.plastic);
    face.position.z = (3 + KNOB_H) * MM;
    const word = new Mesh(letters.quad(r.label, r.knob * 1.75), ink);
    word.position.z = (3 + KNOB_H + 0.08) * MM;
    word.renderOrder = 2;
    turning.add(band, digit, knob, face, word);
    holder.add(turning);
    group.add(holder);
    // only a slight turn shows off its detent: the real ones sit near upright, so their names stay readable
    const rest = r.pos === 8 ? 0 : r.pos === 9 ? -0.44 : 0.3;
    turning.rotation.z = rest;
    knobs.set(r.label, { turning, angle: rest, target: rest });
  }
  bake(group);
  return {
    group,
    /** Clicks a knob one detent round. */
    click(id: TKnobId) {
      const k = knobs.get(id);
      if (k) k.target -= DETENT;
    },
    update(k: number) {
      let busy = false;
      for (const knob of knobs.values()) {
        const off = knob.target - knob.angle;
        if (Math.abs(off) < 1e-3) continue;
        knob.angle += off * Math.min(1, k * 1.6);
        knob.turning.rotation.z = knob.angle;
        busy = true;
      }
      return busy;
    },
  };
};

/** The drums of one side of the wheel, with their windows and labels, and the small red button under the grip's. */
export const buildDrums = (m: TWheelMaterials, letters: ILettering, ink: MeshStandardMaterial, side: 1 | -1) => {
  const drums = new Group();
  const labels = new Group();
  const strip = new MeshStandardMaterial({ map: drumTexture(), roughness: 0.55 });
  for (const w of THUMBWHEELS) {
    if (Math.sign(w.x) !== side) continue;
    const onGrip = Math.abs(w.x) > 120;
    const front = onGrip ? 4.5 : 3;
    const drum = new Mesh(new CylinderGeometry(DRUM.r * MM, DRUM.r * MM, DRUM.w * MM, 48, 1, true).rotateZ(Math.PI / 2), strip);
    for (const end of [-1, 1]) {
      const disc = new Mesh(new CircleGeometry(DRUM.r * MM, 40).rotateY((end * Math.PI) / 2), m.knob);
      disc.position.set((w.x + (end * DRUM.w) / 2) * MM, w.y * MM, (front - DRUM.r + DRUM.proud) * MM);
      drums.add(disc);
    }
    // the strip's seam starts at the back; turn the window's digit to the front
    drum.rotation.x = ((12.5 - w.pos) / 12) * Math.PI * 2;
    drum.position.set(w.x * MM, w.y * MM, (front - DRUM.r + DRUM.proud) * MM);
    drums.add(drum);
    const slot = new Mesh(new RoundedBoxGeometry((DRUM.w + 2.4) * MM, 25 * MM, 0.9 * MM, 2, 0.4 * MM), m.socket);
    slot.position.set(w.x * MM, w.y * MM, (front + 0.05) * MM);
    const index = new Mesh(new RoundedBoxGeometry(4 * MM, 2.6 * MM, 0.8 * MM, 1, 0.3 * MM), m.white);
    const inward = Math.sign(w.x - w.labelX);
    index.position.set((w.x + inward * (DRUM.w / 2 + 3.6)) * MM, w.y * MM, (front + 0.2) * MM);
    const word = new Mesh(letters.quad(w.label, 19), ink);
    word.position.set(w.labelX * MM, w.y * MM, (front + 0.12) * MM);
    labels.add(slot, index, word);
  }
  for (const [x, y] of GRIP_BUTTONS) {
    if (Math.sign(x) !== side) continue;
    const collar = new Mesh(turned([[6.6, 0], [6.4, 1.2], [5.4, 1.6], [4.6, 0.8], [4.6, 0]], 36).scale(1.15, 0.86, 1), m.plastic);
    const cap = new Mesh(turned(capProfile(4.4, 3.4, 1.4), 36).scale(1.15, 0.86, 1), m.red);
    for (const part of [collar, cap]) {
      part.position.set(x * MM, y * MM, 4.4 * MM);
      labels.add(part);
    }
  }
  return { drums: bake(drums), labels: bake(labels) };
};

export const buildScrews = (m: TWheelMaterials) => {
  const group = new Group();
  const geometry = turned([[2.7, 0], [2.7, 1.1], [2.3, 1.5], [1.3, 1.5], [1.1, 0.5], [0, 0.5]], 24);
  for (const [x, y] of SCREWS) {
    const screw = new Mesh(geometry.clone(), m.steel);
    screw.position.set(x * MM, y * MM, PLATE_Z * MM);
    group.add(screw);
  }
  geometry.dispose();
  return bake(group);
};
