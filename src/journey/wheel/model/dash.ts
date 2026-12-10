// The dash: shift lights across the top, the screen under glass and the flag lights beside it.
import {
  AdditiveBlending,
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  PlaneGeometry,
  type MeshStandardMaterial,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { createDisplay, type TScreen } from './display';
import { DISPLAY, SHIFT_LIGHTS } from './layout';
import { MM } from './shapes';
import { glowTexture } from './textures';

const FLAG_OFF = new Color('#2a2f3a');
const LED_OFF = new Color('#0d0f14');
const DARK = new Color(0);
/** The screen's surface, mm in front of the faceplate. */
export const SCREEN_Z = 4.05;

export const buildDash = (blackPlastic: MeshStandardMaterial, anisotropy: number) => {
  const group = new Group();
  const { count, y, pitch } = SHIFT_LIGHTS;
  const x0 = -((count - 1) * pitch) / 2;

  const strip = new Mesh(new RoundedBoxGeometry(122 * MM, 9 * MM, 4 * MM, 3, 1.8 * MM), blackPlastic);
  strip.position.set(0, y * MM, 1.2 * MM);
  const colors = Array.from({ length: count }, (_, i) => new Color(i < 5 ? '#18e05a' : i < 10 ? '#ff2234' : '#3b6bff'));
  const leds = new InstancedMesh(new RoundedBoxGeometry(5.6 * MM, 3.6 * MM, 1.6 * MM, 2, 0.7 * MM), new MeshBasicMaterial({ toneMapped: false }), count);
  const halos = new InstancedMesh(
    new PlaneGeometry(16 * MM, 16 * MM),
    new MeshBasicMaterial({ map: glowTexture(), transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false }),
    count,
  );
  const m4 = new Matrix4();
  for (let i = 0; i < count; i++) {
    leds.setMatrixAt(i, m4.makeTranslation((x0 + i * pitch) * MM, y * MM, 3.4 * MM));
    halos.setMatrixAt(i, m4.makeTranslation((x0 + i * pitch) * MM, y * MM, 4.6 * MM));
    leds.setColorAt(i, LED_OFF);
    halos.setColorAt(i, DARK);
  }

  const bezel = new Mesh(new RoundedBoxGeometry((DISPLAY.w + 12) * MM, (DISPLAY.h + 12) * MM, 6 * MM, 4, 3.5 * MM), blackPlastic);
  bezel.position.set(DISPLAY.x * MM, DISPLAY.y * MM, 1 * MM);
  const display = createDisplay(anisotropy);
  const screen = new Mesh(new PlaneGeometry(DISPLAY.w * MM, DISPLAY.h * MM), new MeshBasicMaterial({ map: display.texture, toneMapped: false }));
  screen.position.set(DISPLAY.x * MM, DISPLAY.y * MM, SCREEN_Z * MM);
  // black and additive, so only the environment's reflection adds on top of the screen
  const glass = new Mesh(
    new PlaneGeometry((DISPLAY.w + 2) * MM, (DISPLAY.h + 2) * MM),
    new MeshPhysicalMaterial({ color: 0x000000, roughness: 0.06, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, blending: AdditiveBlending, depthWrite: false, envMapIntensity: 0.55 }),
  );
  glass.position.set(DISPLAY.x * MM, DISPLAY.y * MM, 4.3 * MM);

  // three flag lights each side of the screen, in the lit button's colour
  const flags = new InstancedMesh(new CylinderGeometry(1.9 * MM, 1.9 * MM, 1.4 * MM, 24).rotateX(Math.PI / 2), new MeshBasicMaterial({ toneMapped: false }), 6);
  let f = 0;
  for (const side of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      flags.setMatrixAt(f, m4.makeTranslation(side * (DISPLAY.w / 2 + 11) * MM, (DISPLAY.y + 16 - k * 16) * MM, 1.2 * MM));
      flags.setColorAt(f++, FLAG_OFF);
    }
  }
  group.add(strip, leds, halos, bezel, screen, glass, flags);

  const level = new Float32Array(count);
  const tint = new Color();
  let rpm = 0; // 0..1, from the pointer's speed, decays
  let sweep = 0; // 0..1, holds the lights up while START is lit or launching

  const paintFlags = (hex: string | null) => {
    const c = hex ? tint.set(hex) : FLAG_OFF;
    for (let i = 0; i < 6; i++) flags.setColorAt(i, c);
    if (flags.instanceColor) flags.instanceColor.needsUpdate = true;
  };

  return {
    group,
    screen,
    show(state: TScreen, flagColor: string | null) {
      display.draw(state);
      paintFlags(flagColor);
      // up close the glass mirrors the room's ceiling light as a white smear across the start lights
      glass.visible = state.kind !== 'lights';
    },
    rev(amount: number) {
      rpm = Math.min(1, Math.max(rpm, amount));
    },
    sweep(v: number) {
      sweep = v;
    },
    update(k: number, dt: number) {
      let busy = false;
      const want = Math.max(rpm, sweep);
      for (let i = 0; i < count; i++) {
        const on = want * count > i + 0.15 ? 1 : 0;
        level[i] += (on - level[i]) * k;
        if (Math.abs(on - level[i]) > 0.002) busy = true;
        leds.setColorAt(i, tint.copy(LED_OFF).lerp(colors[i], 0.12 + level[i] * 0.88));
        halos.setColorAt(i, tint.copy(colors[i]).multiplyScalar(level[i] * 0.75));
      }
      if (leds.instanceColor) leds.instanceColor.needsUpdate = true;
      if (halos.instanceColor) halos.instanceColor.needsUpdate = true;
      rpm = Math.max(0, rpm - dt * 0.9);
      return busy || rpm > 0;
    },
  };
};
