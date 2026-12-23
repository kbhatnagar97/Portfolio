// createCar (gdd 13): builds the player's RB22 in load jobs, places it at each frame's blend of two simulation steps,
// and moves the body, wheels, brakes, active flaps, lights, steering wheel, sparks and the spin wobble from the
// latest step. sync and update never allocate; every per frame value reaches the shaders through shared uniforms, so
// nothing recompiles.
import { Group, Matrix4, Mesh, Object3D, Vector3 } from 'three';
import type { BufferGeometry, Material } from 'three';
import { createDecalAtlas } from '../brands/decal';
import type { IBuildJob, ICarRigProps, ICarSnapshot, ICarView, TCreateCar } from '../contracts';
import { aeroJobs } from './aero';
import { bodyJobs } from './body';
import { cockpitJobs } from './cockpit';
import type { ICockpit } from './cockpit';
import { createContactShadow } from './contact-shadow';
import type { IContactShadow } from './contact-shadow';
import { clamp, mergeParts, smoothstep } from './geometry';
import { createMaterials, lampGain } from './materials';
import type { ICarMaterials } from './materials';
import { BIN_ATTRIBUTES, createBins } from './parts';
import type { IBins } from './parts';
import { RB22_BIG_MARKS, RB22_MARKS, rb22Decals } from './rb22';
import { contactSpark, createSparks, floorSpark } from './sparks';
import {
  ANCHOR_COCKPIT,
  ANCHOR_EXHAUST,
  ANCHOR_TCAM,
  CORNERS,
  DEG,
  FRONT_TRACK,
  MAX_ROAD_WHEEL,
  MAX_STEERING_WHEEL,
  PLANK_UNDERSIDE,
  REAR_AXLE,
  SEAT,
  SKIDS,
  STEERING_RATIO,
  STEERING_WHEEL_CENTRE,
  WHEELBASE,
} from './spec';
import { textureJobs } from './textures';
import type { ICarTextures } from './textures';
import { STEERED, wheelJobs } from './wheels';

const TAU = Math.PI * 2;
const G = 9.81;
const SUN_SMOOTHING_S = 0.15; // gdd 13.3: building shade bands at 270 km/h never flash more than three times a second

// Body motion of gdd 13.5: a 3 Hz spring with damping 0.6 on heave, roll and pitch, stepped at 240 Hz.
const ROLL_PER_G = 0.25 * DEG;
const ROLL_MAX = 1 * DEG;
const PITCH_PER_G = 0.2 * DEG;
const PITCH_MAX = 0.8 * DEG;
const SAG = 1.85e-6; // metres per (m/s)²: downforce lowers the body about 13 mm at 300 km/h
const KERB_HEAVE = 0.008;
const KERB_HZ = 30;
const ROAD_HEAVE_MAX = 0.01; // dips and crests press or lift the body by at most this much
const SPRING = 2 * Math.PI * 3;
const DAMPING = 0.6;
const SUBSTEP_S = 1 / 240;

// Brake discs (car-realism 9.6): heat from braking power, cooling faster with speed, glowing past the Draper point.
const AMBIENT_C = 120;
const HEAT_C = 780; // per second at full brake from 80 m/s
const COOLING = 0.18;
const GLOW_FROM_C = 525;
const GLOW_SPAN_C = 475;

const WHEEL_EASE = 2; // radians
const PULSE_HZ = 2; // rain light while harvesting: under the three flashes a second of WCAG 2.3.1
const AMBER_BELOW_KMH = 20;

// Shift lights as the HUD strip (gdd 11.3): they sweep from a level of 0.82 to full at 0.98.
const RPM_MAX = 12000; // gdd 5.8; the strip's level is the revs over this

const PADDLE_S = 0.06;
const DISPLAY_S = 1 / 15;
const LEAN_PER_G = 1.5 * DEG;
const LEAN_MAX = 6 * DEG;
const LOOK_MAX = 8 * DEG;
const HEAD_SMOOTHING_S = 0.15;

const SPARK_POOL = 160;
const SPARK_SPEED = 200 / 3.6;
const SPARK_RATE = 400; // per second from each skid block on the road
const CONTACT_SPARKS = { perMs: 3, most: 40 }; // per frame of contact, per m/s of closing speed
const PLANK_ON_ROAD = 0.008;

// after a heavy hit the car's yaw swings about its pose while the simulation's spin01 decays
const WOBBLE = { angle: 0.3, hz: 1.6 };

/** The race position for the wheel's display, 0 to hide it; the loop hands it over once ICarRigProps carries it. */
const placeOf = (props: Readonly<ICarRigProps>) => ('place' in props && typeof props.place === 'number' ? props.place : 0);

/** Meshes merged from the build bins, the body ones on the sprung group. */
const MESHES: readonly (readonly [keyof IBins, 'body' | 'root'])[] = [
  ['paint', 'body'],
  ['carbon', 'body'],
  ['glass', 'body'],
  ['lights', 'body'],
  ['exhaust', 'body'],
  ['proxy', 'body'],
  ['wheels', 'root'],
  ['brakes', 'root'],
];

export const createCar: TCreateCar = ({ track, renderer, load, fontsReady }) => {
  const detail = load.carDetail;
  const root = new Group();
  root.name = 'car';
  // the yaw wobble of a spin turns everything the car carries, while the pose stays the simulation's own
  const spinner = new Group();
  root.add(spinner);
  const body = new Group(); // the sprung mass: heave, roll and pitch about the car origin
  body.matrixAutoUpdate = false;
  spinner.add(body);
  const anchor = (at: readonly number[]) => {
    const point = new Object3D();
    point.position.fromArray(at);
    body.add(point);
    return point;
  };
  const anchors = { tcam: anchor(ANCHOR_TCAM), cockpit: anchor(ANCHOR_COCKPIT), exhaust: anchor(ANCHOR_EXHAUST) };
  const pose: ICarSnapshot = {
    position: root.position,
    quaternion: root.quaternion,
    steer: 0,
    wheelSpin: new Float32Array(4),
    s: 0,
    d: 0,
    speed: 0,
  };
  const sparks = createSparks(SPARK_POOL);
  root.add(sparks.lines);
  const bigMarks = createDecalAtlas(RB22_BIG_MARKS, load, 'car big marks');
  const marks = createDecalAtlas(RB22_MARKS, load, 'car marks');
  const sparkAt = new Vector3();
  const sparkVelocity = new Vector3();

  let textures: ICarTextures | null = null;
  let materials: ICarMaterials | null = null;
  let cockpit: ICockpit | null = null;
  let contact: IContactShadow | null = null;
  let caster: BufferGeometry | null = null;
  const geometries: BufferGeometry[] = [];

  // tier settings
  let flake = 0;
  let liveContact = false;
  let share = 1;
  let lamps = 1;

  // per frame state
  const spring = new Float64Array(6); // heave, roll, pitch, then their rates
  const target = new Float64Array(3);
  const brakeC = new Float32Array(4).fill(AMBIENT_C);
  const bodyInverse = new Matrix4();
  let kerb = 0;
  let kerbAge = 0;
  let clock = 0;
  let frames = 0;
  let gear = -1;
  let shift = 0;
  let shiftAge = Infinity;
  let displayAge = Infinity;
  let lean = 0;
  let look = 0;
  let frameS = 1 / 60;

  const need = <T>(value: T | null, what: string): T => {
    if (value === null) throw new Error(`car built out of order: no ${what} yet`);
    return value;
  };

  /** Vertical curvature of the road at s in 1/m, over 10 m: positive in a dip, where the body is pressed down. */
  const dipAt = (s: number) => {
    const { grade, count } = track.tables;
    const i = Math.floor(s);
    return (grade[(i + 5) % count] - grade[(i - 5 + count) % count]) / 10;
  };

  const moveBody = (speed: number, accelLat: number, accelLong: number, onKerb: boolean, calm: boolean, dt: number) => {
    if ((kerbAge += dt) >= 1 / KERB_HZ) {
      kerbAge = 0;
      kerb = onKerb ? (Math.random() * 2 - 1) * KERB_HEAVE : 0;
    }
    const motion = calm ? 0.5 : 1;
    const road = clamp((-speed * speed * dipAt(pose.s)) / (SPRING * SPRING), -ROAD_HEAVE_MAX, ROAD_HEAVE_MAX);
    target[0] = (-SAG * speed * speed + kerb + road) * motion;
    target[1] = clamp((-ROLL_PER_G * accelLat) / G, -ROLL_MAX, ROLL_MAX) * motion;
    target[2] = clamp((PITCH_PER_G * accelLong) / G, -PITCH_MAX, PITCH_MAX) * motion;
    if (dt === 0) {
      // a still frame shows the body at rest on its springs
      spring.set(target);
      spring.fill(0, 3);
    } else {
      const n = Math.ceil(dt / SUBSTEP_S);
      const h = dt / n;
      for (let i = 0; i < n; i++) {
        for (let k = 0; k < 3; k++) {
          spring[k + 3] += (SPRING * SPRING * (target[k] - spring[k]) - 2 * DAMPING * SPRING * spring[k + 3]) * h;
          spring[k] += spring[k + 3] * h;
        }
      }
    }
    body.position.y = spring[0];
    body.rotation.set(spring[2], 0, spring[1]);
    body.updateMatrix();
  };

  /** Steering about each front hub with Ackermann geometry; each wheel stops at 22 degrees. */
  const steerWheels = (m: ICarMaterials, steer: number) => {
    const mean = clamp(steer, -MAX_ROAD_WHEEL, MAX_ROAD_WHEEL);
    const radius = WHEELBASE / Math.tan(Math.abs(mean));
    const inner = Math.sign(mean) * Math.min(MAX_ROAD_WHEEL, Math.atan(WHEELBASE / (radius - FRONT_TRACK / 2)));
    const outer = Math.sign(mean) * Math.atan(WHEELBASE / (radius + FRONT_TRACK / 2));
    const { corners, suspension } = m.uniforms;
    for (let k = 0; k < 2; k++) {
      // turning left, the left wheel runs on the inside
      const angle = (mean > 0) === (k === 0) ? inner : outer;
      const x = CORNERS[k].side * CORNERS[k].axle.x;
      const z = CORNERS[k].axle.z;
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      corners.value[k].set(c, 0, s, x - c * x - s * z, 0, 1, 0, 0, -s, 0, c, z + s * x - c * z, 0, 0, 0, 1);
    }
    // suspension ends ride with the wheels, not the body: undo the body's motion, then steer the track rods
    bodyInverse.copy(body.matrix).invert();
    for (let k = 0; k < 4; k++) {
      suspension.value[k].copy(bodyInverse);
      suspension.value[k + STEERED].multiplyMatrices(bodyInverse, corners.value[k]);
    }
  };

  const assemble = (bins: IBins, name: keyof IBins, parent: 'body' | 'root', m: ICarMaterials) => {
    const geometry = mergeParts(bins[name], BIN_ATTRIBUTES[name]);
    geometries.push(geometry);
    const mesh = new Mesh(geometry, m[name] satisfies Material);
    mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = name !== 'proxy';
    mesh.castShadow = name === 'proxy';
    (parent === 'body' ? body : spinner).add(mesh);
    if (name === 'proxy') caster = geometry;
  };

  const view: ICarView = {
    root,
    anchors,
    pose,
    jobs(): IBuildJob[] {
      const bins = createBins();
      return [
        ...textureJobs(load, fontsReady, (t) => {
          textures = t;
          materials = createMaterials(t, rb22Decals({ big: bigMarks, marks, art: t.art }));
        }),
        ...bigMarks.jobs(renderer),
        ...marks.jobs(renderer),
        ...bodyJobs(bins, detail),
        ...aeroJobs(bins, detail),
        ...wheelJobs(bins, detail),
        ...MESHES.map(([name, parent]) => ({
          label: `${name} mesh`,
          weight: 0.25,
          run: () => assemble(bins, name, parent, need(materials, 'materials')),
        })),
        ...cockpitJobs(
          detail,
          load.anisotropy,
          () => need(materials, 'materials'),
          (built) => {
            cockpit = built;
            body.add(built.wheel, built.arms, built.helmet);
          },
        ),
        {
          label: 'contact shadow shaders',
          weight: 0.5,
          run: async () => {
            contact = createContactShadow(need(caster, 'shadow caster'), load.contactSize);
            spinner.add(contact.plane);
            await contact.compile(renderer);
          },
        },
        {
          label: 'contact shadow',
          weight: 0.5,
          run: () => {
            body.updateMatrix();
            need(contact, 'contact shadow').bake(renderer, body.matrix);
          },
        },
      ];
    },
    sync(prev, curr, alpha) {
      pose.s = track.wrap(prev.s + track.delta(prev.s, curr.s) * alpha);
      pose.d = prev.d + (curr.d - prev.d) * alpha;
      pose.speed = prev.speed + (curr.speed - prev.speed) * alpha;
      pose.steer = prev.steer + (curr.steer - prev.steer) * alpha;
      root.position.lerpVectors(prev.position, curr.position, alpha);
      root.quaternion.slerpQuaternions(prev.quaternion, curr.quaternion, alpha);
      for (let k = 0; k < 4; k++) {
        // spins are wrapped and a step turns less than π, so the short way round is the real one
        const from = prev.wheelSpin[k];
        const spin = from + (((curr.wheelSpin[k] - from + 3 * Math.PI) % TAU) - Math.PI) * alpha;
        pose.wheelSpin[k] = spin - TAU * Math.floor(spin / TAU);
      }
      root.updateMatrixWorld();
    },
    update(state, props, frameDt) {
      const dt = frameDt;
      const m = materials;
      const t = textures;
      const driver = cockpit;
      if (!m || !t || !driver) return;
      const u = m.uniforms;
      clock += dt;
      if (dt > 0) frameS += (dt - frameS) * 0.1;

      u.sun.value += (props.sunVisibility - u.sun.value) * (dt > 0 ? 1 - Math.exp(-dt / SUN_SMOOTHING_S) : 1);
      u.sky.value = props.skyVisibility;
      u.flake.value = flake;
      u.aero.value = state.aero01;
      moveBody(state.speed, state.accelLat, state.accelLong, state.onKerb, props.calm, dt);
      spinner.rotation.y = state.spin01 * WOBBLE.angle * (props.calm ? 0.5 : 1) * Math.sin(TAU * WOBBLE.hz * clock);
      steerWheels(m, pose.steer);

      // wheels: textures turn with the wheels; blur follows speed, and also the turn per drawn frame, so a slow
      // frame rate blurs earlier instead of showing the wheels spinning backwards
      const kmh = pose.speed * 3.6;
      for (let k = 0; k < 4; k++) u.spin.value[k] = pose.wheelSpin[k] / TAU;
      const turn = (pose.speed / REAR_AXLE.radius) * frameS;
      u.blur.value = Math.max(smoothstep(40, 80, kmh) + smoothstep(80, 120, kmh), smoothstep(0.25, 0.45, turn) + smoothstep(0.45, 0.75, turn));

      const power = (state.brake * state.speed) / 80;
      for (let k = 0; k < 4; k++) {
        const c = brakeC[k];
        brakeC[k] = c + (HEAT_C * power * (k < 2 ? 1 : 0.8) - COOLING * (c - AMBIENT_C) * (1 + state.speed / 50)) * dt;
        u.glow.value[k] = props.effects ? clamp((brakeC[k] - GLOW_FROM_C) / GLOW_SPAN_C, 0, 1) : 0;
      }

      // the amber mirror strips also show the battery deploying
      const parked = state.speed < 1;
      const blink = 0.5 + 0.5 * Math.cos(TAU * PULSE_HZ * clock);
      u.lights.value.set(
        (props.calm || parked ? 1 : state.harvesting ? blink : 0) * lamps,
        (kmh < AMBER_BELOW_KMH || state.boosting ? 1 : 0) * lamps,
      );

      // the HUD strip's level, steps and blink, so both read alike; in neutral on the grid it shows the rev charge
      const level = state.gear === 0 ? 0.82 + 0.16 * state.charge : state.rpm / RPM_MAX;
      const stepped = Math.round(clamp(level, 0, 1) * 200) / 200;
      const dark = level >= 0.98 && !props.calm && Math.floor(performance.now() / 200) % 2 === 0;
      if (props.camera !== 'chase') driver.lights(dark ? 0 : clamp((stepped - 0.82) / 0.16, 0, 1), dt);

      if (state.gear !== gear) {
        if (gear >= 0) {
          shift = state.gear > gear ? 1 : -1;
          shiftAge = 0;
        }
        gear = state.gear;
      }
      shiftAge += dt;
      const pull = shiftAge < PADDLE_S ? shiftAge / PADDLE_S : Math.max(0, 2 - shiftAge / PADDLE_S);
      const ease = dt > 0 ? 1 - Math.exp(-dt / HEAD_SMOOTHING_S) : 1;
      lean += (clamp((-LEAN_PER_G * state.accelLat) / G, -LEAN_MAX, LEAN_MAX) * (props.calm ? 0.5 : 1) - lean) * ease;
      look += (clamp(pose.steer / MAX_ROAD_WHEEL, -1, 1) * LOOK_MAX - look) * ease;
      // true near the centre and easing off toward lock: at a hairpin's half turn an arm would cross the whole view
      const asked = clamp(STEERING_RATIO * pose.steer, -MAX_STEERING_WHEEL, MAX_STEERING_WHEEL);
      const wheelAngle = Math.sign(asked) * WHEEL_EASE * (1 - Math.exp(-Math.abs(asked) / WHEEL_EASE));
      const seated = props.camera === 'cockpit' ? 1 : 0;
      u.hoop.value = seated * SEAT.hoop;
      driver.wheel.position.y = STEERING_WHEEL_CENTRE[1] - seated * SEAT.wheel;
      driver.pose(wheelAngle, shift > 0 ? pull : 0, shift < 0 ? pull : 0, lean, look);
      const onboard = props.camera !== 'chase';
      driver.wheel.visible = driver.arms.visible = onboard;
      driver.helmet.visible = props.camera !== 'cockpit';
      if (onboard && (dt === 0 || (displayAge += dt) >= DISPLAY_S)) {
        displayAge = 0;
        t.display.draw(state.gear, state.speed * 3.6, state.throttle, state.brake, placeOf(props));
      }

      const sparking = props.effects && !props.calm && share > 0;
      // the plank bottoms when heave and pitch press a skid block onto the road above 200 km/h
      if (sparking && state.speed > SPARK_SPEED) {
        for (const z of SKIDS) {
          if (PLANK_UNDERSIDE + spring[0] - z * spring[2] > 0.001) continue;
          for (let n = Math.floor(SPARK_RATE * share * dt + Math.random()); n > 0; n--) {
            floorSpark(z, state.speed, PLANK_ON_ROAD, sparkAt, sparkVelocity);
            sparks.emit(sparkAt, sparkVelocity);
          }
        }
      }
      // contact: the flank that touched, or the nose when the car is slowed by the hit and the tail when pushed
      if (sparking && state.impact > 0) {
        const end = state.impactSide === 0 ? (state.accelLong > 0 ? 1 : -1) : 0;
        for (let n = Math.min(CONTACT_SPARKS.most, Math.ceil(state.impact * CONTACT_SPARKS.perMs * share)); n > 0; n--) {
          contactSpark(state.impactSide, end, state.speed, sparkAt, sparkVelocity);
          sparks.emit(sparkAt, sparkVelocity);
        }
      }
      sparks.update(dt);

      if (liveContact && contact && ++frames % 4 === 0) contact.bake(renderer, body.matrix);
      root.updateMatrixWorld();
    },
    setTier(tier) {
      flake = tier.name === 'high' ? 1 : 0;
      liveContact = tier.contactShadow === 'live';
      share = tier.particles;
      lamps = lampGain(tier);
    },
    async rebuildGpu(next) {
      bigMarks.rebuildGpu(next);
      marks.rebuildGpu(next);
      if (!contact) return;
      await contact.compile(next);
      contact.bake(next, body.matrix);
    },
    dispose() {
      for (const geometry of geometries) geometry.dispose();
      materials?.dispose();
      textures?.dispose();
      bigMarks.dispose();
      marks.dispose();
      cockpit?.dispose();
      contact?.dispose();
      sparks.dispose();
    },
  };
  return view;
};
