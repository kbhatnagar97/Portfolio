// The racing wheel: an original procedural design in plain three.js, no model files. buildWheel() returns the scene
// graph and the few verbs the stage needs; materials, textures and animation state stay inside.
import { Group, Mesh, MeshStandardMaterial, PlaneGeometry, Texture, Vector3, type Camera, type Material, type Object3D } from 'three';
import { WHEEL_BUTTONS, type TWheelCode } from '../buttons';
import { buildBody } from './body';
import { buildControls } from './controls';
import { buildDash, SCREEN_Z } from './dash';
import { STEER_COLOUR } from './display';
import { CAP_TOP, DISPLAY, PICK_RADIUS, PRINT } from './layout';
import { inkTexture } from './labels';
import { MM } from './shapes';

export interface IWheel {
  /** Add this to the scene. */
  readonly root: Group;
  /** Euler angles, YXZ, radians. */
  setPose(x: number, y: number, z: number): void;
  /** Lights one button and shows it on the screen, or none. */
  light(code: TWheelCode | null): void;
  press(code: TWheelCode): void;
  /** Revs the shift lights, 0 to 1; they fall back on their own. */
  rev(amount: number): void;
  /** Holds the shift lights up, 0 to 1, as at launch. */
  sweep(level: number): void;
  /** Puts the start lights on the screen with `lit` of 5 red; span is the share of the screen's width they fill. */
  startLights(lit: number, span: number): void;
  /** Shows the steering angle in degrees on the screen while the visitor turns the wheel; null puts the screen back. */
  steer(deg: number | null): void;
  /** The button whose cap is nearest (px, py) on a w x h canvas seen through camera, within reach. */
  pick(camera: Camera, px: number, py: number, w: number, h: number): TWheelCode | null;
  /** The screen's centre in world space. */
  screenCentre(out: Vector3): Vector3;
  /** Advances the animations; true while anything still moves. */
  update(dt: number): boolean;
  dispose(): void;
}

const disposeGraph = (root: Object3D) =>
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    o.geometry.dispose();
    const mats: Material[] = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      for (const v of Object.values(m)) if (v instanceof Texture) v.dispose();
      m.dispose();
    }
  });

export const buildWheel = (anisotropy: number): IWheel => {
  const root = new Group();
  const wheel = new Group();
  root.add(wheel);

  const body = buildBody(anisotropy);
  const controls = buildControls(body.materials.blackPlastic);
  const dash = buildDash(body.materials.blackPlastic, anisotropy);
  const ink = new Mesh(
    new PlaneGeometry(PRINT.w * MM, PRINT.h * MM),
    new MeshStandardMaterial({ map: inkTexture(), transparent: true, roughness: 0.6, metalness: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  ink.position.z = 0.12 * MM;
  wheel.add(body.group, dash.group, controls.group, ink);

  let lit: TWheelCode | null = null;
  let lamps: number | null = null; // start lights on the screen; they own it until the next light()
  let steering: number | null = null; // whole degrees on the screen while the visitor steers
  const showLit = () => {
    const def = lit ? WHEEL_BUTTONS.find((b) => b.code === lit) : undefined;
    dash.show(def ? { kind: 'button', button: def } : { kind: 'rest' }, def?.color ?? null);
    dash.sweep(lit === 'START' ? 1 : 0);
  };
  showLit();

  const near = new Vector3();
  const side = new Vector3();
  const toPx = (v: Vector3, camera: Camera, w: number, h: number) => {
    v.project(camera);
    return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h] as const;
  };

  return {
    root,
    setPose(x, y, z) {
      wheel.rotation.set(x, y, z, 'YXZ');
    },
    light(code) {
      if (code === lit && lamps === null && steering === null) return;
      lit = code;
      lamps = null;
      steering = null;
      controls.light(code);
      showLit();
    },
    press: controls.press,
    rev: dash.rev,
    sweep: dash.sweep,
    steer(deg) {
      if (deg === null) {
        if (steering === null) return;
        steering = null;
        showLit();
        return;
      }
      const whole = Math.round(deg);
      if (whole === steering) return;
      steering = whole;
      lamps = null;
      dash.show({ kind: 'steer', deg: whole }, STEER_COLOUR);
    },
    startLights(n, span) {
      if (n === lamps) return;
      lamps = n;
      steering = null;
      dash.show({ kind: 'lights', lit: n, span }, null);
    },
    pick(camera, px, py, w, h) {
      wheel.updateWorldMatrix(true, true);
      let best: TWheelCode | null = null;
      let bestD = Infinity;
      for (const b of WHEEL_BUTTONS) {
        const [cx, cy] = toPx(wheel.localToWorld(near.set(b.x * MM, b.y * MM, CAP_TOP * MM)), camera, w, h);
        const [sx, sy] = toPx(wheel.localToWorld(side.set((b.x + PICK_RADIUS) * MM, b.y * MM, CAP_TOP * MM)), camera, w, h);
        const d = Math.hypot(px - cx, py - cy);
        if (d <= Math.hypot(sx - cx, sy - cy) && d < bestD) {
          best = b.code;
          bestD = d;
        }
      }
      return best;
    },
    screenCentre(out) {
      wheel.updateWorldMatrix(true, false);
      return wheel.localToWorld(out.set(DISPLAY.x * MM, DISPLAY.y * MM, SCREEN_Z * MM));
    },
    update(dt) {
      const k = 1 - Math.exp(-dt * 14);
      const a = controls.update(k, dt);
      const b = dash.update(k, dt);
      return a || b;
    },
    dispose() {
      disposeGraph(root);
    },
  };
};
