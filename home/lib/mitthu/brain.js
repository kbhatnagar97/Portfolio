// What Mitthu does from moment to moment: he breathes, blinks, looks about, strolls, and answers a
// touch with a small act such as a wave or a giggle. Pure logic that knows nothing of the page: every
// frame it returns one pose for the rig, and the place he stands at in his own units.
import { Spring, clamp, mix, smoothstep } from './math.js';
import { REST } from './rig.js';

const LEFT = 0, RIGHT = 1;            // his own left and right

/** Rises from 0 to 1 in the first `up` share of an act and falls back in its last `down` share. */
const swell = (t, up = 0.2, down = 0.25) => smoothstep(0, up, t) * smoothstep(1, 1 - down, t);
const beat = (t, times) => Math.sin(t * times * Math.PI * 2);
/** A row of little jumps: 0 on the ground, 1 at the top. */
const jumps = (t, times) => Math.max(0, Math.sin(((t * times) % 1) * Math.PI));

function squint(p, amount, smile = 1) {
  p.eyeSmile = Math.max(p.eyeSmile, smile * amount);
  p.eyeOpen = p.eyeOpen.map(open => open * (1 - 0.78 * amount));
}

/** Each act: how many seconds it lasts and what it does to the pose at moment t, from 0 to 1. */
export const ACTS = {
  wave: { seconds: 2.7, act(p, t) {
    const k = swell(t, 0.14, 0.20);
    p.wingRaise[RIGHT] = k; p.wingFan[RIGHT] = k; p.wingHeight[RIGHT] = mix(0.6, 0.92 + 0.30 * beat(t, 3.5), k);
    p.headTilt += 0.24 * k; p.browLift += 0.5 * k; p.beak += 0.75 * k; p.lean += 0.05 * k; p.gazeX *= 1 - k; p.gazeY *= 1 - k;
  } },
  pat: { seconds: 1.9, act(p, t) {
    const k = swell(t, 0.12, 0.30);
    squint(p, k); p.headNod += 0.16 * k; p.headTilt += (0.20 + 0.06 * beat(t, 2)) * k; p.browLift += 0.4 * k; p.squash += 0.10 * k; p.beak += 0.18 * k;
  } },
  giggle: { seconds: 1.7, act(p, t) {
    const k = swell(t, 0.08, 0.35), shiver = beat(t, 11);
    squint(p, 0.9 * k); p.lean += 0.055 * shiver * k; p.squash += (0.12 + 0.05 * beat(t, 9)) * k; p.beak += (0.75 + 0.20 * beat(t, 8)) * k;
    p.wingRaise = [0.16 * k, 0.16 * k]; p.headNod -= 0.12 * k; p.headTilt += 0.10 * shiver * k;
    p.footLift = [0.06 * Math.max(0, shiver) * k, 0.06 * Math.max(0, -shiver) * k];
  } },
  flap: { seconds: 1.8, act(p, t) {
    const k = swell(t, 0.10, 0.25), up = 0.75 + 0.45 * beat(t, 5);
    p.wingRaise = [k, k]; p.wingFan = [k, k]; p.wingHeight = [up, up]; p.hop += 0.10 * k * jumps(t, 5); p.beak += 0.55 * k; p.browLift += 0.6 * k; p.squash -= 0.08 * k;
  } },
  nibble: { seconds: 1.5, act(p, t) {
    const k = swell(t, 0.10, 0.25);
    p.beak = mix(p.beak, 0.35 + 0.35 * beat(t, 6), k); p.headNod += (0.10 + 0.05 * beat(t, 3)) * k; p.browLift += 0.8 * k; p.gazeX *= 1 - k; p.gazeY = mix(p.gazeY, -1.6, k); p.pupil += 0.08 * k;
  } },
  dance: { seconds: 2.2, act(p, t) {
    const k = swell(t, 0.10, 0.20), side = beat(t, 3);
    p.lean += 0.13 * side * k; p.headTilt -= 0.20 * side * k; p.hop += 0.09 * jumps(t, 6) * k; p.wingRaise = [0.30 * k, 0.30 * k]; p.beak += 0.45 * k; p.tail += 0.5 * side * k;
    p.footLift = [0.10 * Math.max(0, side) * k, 0.10 * Math.max(0, -side) * k];
    squint(p, 0.35 * k);
  } },
  cheer: { seconds: 2.0, act(p, t) {
    const k = swell(t, 0.12, 0.22), up = jumps(t, 2);
    p.hop += 0.55 * up * k; p.squash += (0.22 * (1 - up) - 0.16 * up) * k; p.wingRaise = [k, k]; p.wingFan = [k, k]; p.wingHeight = [1.0 + 0.25 * beat(t, 6), 1.0 + 0.25 * beat(t, 6)];
    p.beak += 0.9 * k; p.browLift += 0.6 * k; p.headNod -= 0.14 * k;
    squint(p, 0.45 * k);
  } },
  sad: { seconds: 2.4, act(p, t) {
    const k = swell(t, 0.20, 0.25);
    p.headNod += 0.26 * k; p.browTilt += 0.85 * k; p.beak = mix(p.beak, 0, k); p.squash += 0.10 * k; p.gazeY = mix(p.gazeY, -2, k); p.eyeOpen = p.eyeOpen.map(open => open * (1 - 0.18 * k));
  } },
  // The rest he does by himself.
  peek: { seconds: 2.2, act(p, t) { const k = swell(t, 0.12, 0.15); p.headTilt += 0.42 * k; p.headTurn -= 0.12 * k; p.browLift += 0.35 * k; } },
  ruffle: { seconds: 1.3, act(p, t) { const k = swell(t, 0.15, 0.35), shiver = beat(t, 9); p.headTilt += 0.16 * shiver * k; p.lean += 0.05 * shiver * k; p.wingRaise = [0.12 * k, 0.12 * k]; p.squash += 0.08 * k; p.tail += 0.35 * shiver * k; squint(p, 0.7 * k, 0.4); } },
  preen: { seconds: 3.2, act(p, t) { const k = swell(t, 0.18, 0.18); p.headTurn += 1.00 * k; p.headNod += 0.42 * k; p.beak = mix(p.beak, 0.20 + 0.20 * beat(t, 8), k); p.wingRaise[LEFT] = 0.22 * k; squint(p, 0.75 * k, 0.2); } },
  stretch: { seconds: 2.6, act(p, t) { const k = swell(t, 0.30, 0.30); p.wingRaise[LEFT] = k; p.wingFan[LEFT] = k; p.wingHeight[LEFT] = -0.10; p.footLift[LEFT] = 0.10 * k; p.lean -= 0.10 * k; p.headTilt += 0.12 * k; squint(p, 0.5 * k, 0.2); } },
};

/** What he does when nobody is with him, and how often. */
const PASTIMES = [['peek', 4], ['ruffle', 2], ['preen', 2], ['stretch', 2], ['stroll', 4]];

/** How quickly each joint follows, and how much it swings past: [stiffness, damping]. */
const JOINTS = {
  turn: [55, 13], lean: [170, 15], tip: [120, 12], squash: [300, 19], headTurn: [80, 14], headNod: [110, 15], headTilt: [90, 12],
  gazeX: [420, 40], gazeY: [420, 40], browLift: [160, 20], browTilt: [160, 20], tail: [90, 9], tailLift: [90, 10],
};

const STEP = 0.105;                   // how far a foot reaches in front of him and behind him
const PACE = 0.62;                    // his walking speed, in his own units a second
const QUICKEST = 4.4;                 // strides a second beyond which legs only blur

export class Brain {
  /**
   *   roam      how far he may stroll to either side, in his own units; 0 keeps him in place
   *   calm      true when the visitor asks for less motion: he only breathes, blinks and changes his face
   *   random    a source of random numbers, so that a film can be repeated
   */
  constructor({ roam = 0, calm = false, random = Math.random } = {}) {
    Object.assign(this, { roam, calm, random });
    this.now = 0; this.x = 0; this.aim = null; this.playing = null; this.facing = 0; this.voice = 0; this.held = null;
    this.nextBlink = 1.5; this.blinkAt = -9; this.nextGlance = 0.8; this.glance = [0, 0]; this.watching = null; this.lastTouch = 0; this.nextPastime = 2.5;
    this.springs = Object.fromEntries(Object.entries(JOINTS).map(([name, [stiffness, damping]]) => [name, new Spring(REST[name], stiffness, damping)]));
    this.trail = [0, 1, 2].map(() => new Spring(0, 70, 7)); this.before = [0, 0, 0];
  }

  /** Starts an act by name. A new one takes over at once, so he always answers the latest touch. */
  play(name) { if (ACTS[name]) { this.playing = { ...ACTS[name], name, from: this.now }; this.aim = null; this.touch(); } }
  /** Somebody is with him: he stays awake, and stops wandering off for a while. */
  touch() { this.lastTouch = this.now; this.nextPastime = this.now + 4 + 3 * this.random(); }
  /** Something to look at, as an offset from his face in his own units, or null. */
  watch(at) { this.watching = at && { at, until: this.now + 2.2 }; if (at) this.lastTouch = this.now; }
  /**
   * Runs on the spot while the ground moves under him. `speed` is in his own units a second and
   * `way` the heading in radians: 0 towards the visitor, a half turn away from them.
   */
  run(speed, way = 0) {
    const now = this.springs.turn.value, nearest = way + Math.round((now - way) / (Math.PI * 2)) * Math.PI * 2;   // the short way round
    this.running = speed > 0.05 ? { speed, way: nearest } : null;
    if (this.running) { this.playing = this.aim = null; this.touch(); }
  }
  walkTo(x) { this.aim = clamp(x, -this.roam, this.roam); this.playing = null; }
  /** Carried through the air: `swing` is how fast he is pulled along, sideways and up. */
  hold(swing) { if (swing && !this.held) this.playing = this.aim = null; this.held = swing; this.touch(); }
  /** 0 to 1, how wide the voice he speaks with opens his beak right now. */
  speak(level) { this.voice = level; }

  pastime() {
    const alone = this.now - this.lastTouch, choices = PASTIMES.filter(([name]) => name !== 'stroll' || this.roam > 0.2);
    if (alone > 14 && this.random() < 0.35) return this.playing = { ...ACTS.wave, name: 'wave', from: this.now };
    let pick = this.random() * choices.reduce((sum, [, weight]) => sum + weight, 0);
    const [name] = choices.find(([, weight]) => (pick -= weight) < 0) ?? choices[0];
    if (name === 'stroll') this.aim = clamp(this.x + (this.x > 0 ? -1 : 1) * (0.5 + this.random()) * this.roam, -this.roam, this.roam);
    else this.playing = { ...ACTS[name], name, from: this.now };
  }

  /** Moves on by `dt` seconds. Returns { pose, x, sway }; `steps` lists the feet that came down meanwhile. */
  step(dt) {
    this.now += dt; this.steps = [];
    const { now, random } = this, p = structuredClone(REST);
    p.breath = Math.sin(now * 1.9); p.beak += this.voice; p.turn = this.facing;

    // Looking: at whoever is there, or about the room in quick little glances, as birds do.
    if (this.watching && now > this.watching.until) this.watching = null;
    if (now > this.nextGlance) { this.glance = random() < 0.55 ? [0, 0] : [(random() - 0.5) * 3.4, (random() - 0.4) * 1.6]; this.nextGlance = now + 0.9 + 2.4 * random(); }
    const [lookX, lookY] = this.watching?.at ?? this.glance, near = this.watching ? 1 : 0.7;
    p.gazeX = clamp(lookX * 1.5, -3.2, 3.2); p.gazeY = clamp(lookY * 1.3, -2.4, 2.4);
    p.headTurn += clamp(lookX * 0.24, -0.55, 0.55) * near; p.headNod -= clamp(lookY * 0.12, -0.25, 0.25) * near;
    p.headTilt += 0.05 * Math.sin(now * 0.7) + clamp(lookX * 0.05, -0.12, 0.12);

    if (this.held) this.dangle(p);
    else if (this.running) this.scamper(p, dt);
    else if (this.aim !== null) this.walk(p, dt);
    else if (this.playing) {
      const t = (now - this.playing.from) / this.playing.seconds;
      if (t < 1) this.playing.act(p, t); else { this.playing = null; this.nextPastime = Math.max(this.nextPastime, now + 1.6 + 3.5 * random()); }
    } else if (now > this.nextPastime && !this.calm) { this.pastime(); this.nextPastime = now + 5; }

    if (this.calm) Object.assign(p, { hop: 0, lean: 0, squash: 0, footLift: [0, 0], wingRaise: p.wingRaise.map(k => k * 0.8) });
    for (const [name, spring] of Object.entries(this.springs)) { spring.target = p[name]; p[name] = spring.step(dt); }
    this.blink(p);
    return { pose: p, x: this.x, sway: this.follow(p, dt) };
  }

  blink(p) {
    if (this.now > this.nextBlink) { this.blinkAt = this.now; this.nextBlink = this.now + (this.random() < 0.18 ? 0.28 : 1.8 + 3.6 * this.random()); }
    const t = (this.now - this.blinkAt) / 0.19;
    if (t < 1) p.eyeOpen = p.eyeOpen.map(open => open * (1 - smoothstep(0, 0.35, t) * smoothstep(1, 0.5, t)));
  }

  /** One foot stays planted while the other swings past it. */
  legs(p, strides, reach, lift) {
    const before = this.stride ?? 0; this.stride = (before + strides) % 1;
    [LEFT, RIGHT].forEach(i => {
      const u = (this.stride + i / 2) % 1, swing = u * 2 - 1;
      p.footStep[i] = swing < 0 ? mix(reach, -reach, u * 2) : mix(-reach, reach, smoothstep(0, 1, swing));
      p.footLift[i] = swing < 0 ? 0 : lift * Math.sin(swing * Math.PI);
      if (u < (before + i / 2) % 1) this.steps.push(i);
    });
  }

  scamper(p, dt) {
    const { speed, way } = this.running, quick = clamp((speed - 1) / 5), reach = mix(STEP, 0.17, quick), flutter = Math.sin(this.now * mix(14, 34, quick));
    this.legs(p, Math.min(speed / (4 * reach), QUICKEST) * dt, reach, mix(0.13, 0.20, quick));
    const beat = this.stride * Math.PI * 2;
    p.turn = way; p.tip += mix(0.05, 0.20, quick); p.hop += mix(0.03, 0.14, quick) * Math.abs(Math.sin(beat)); p.lean += mix(0.09, 0.05, quick) * Math.sin(beat); p.squash += 0.04 * Math.cos(beat * 2);
    p.headNod -= mix(0, 0.14, quick); p.tail = 0.25 * Math.sin(beat); p.beak += 0.45 * quick; p.browLift += 0.4 * quick;
    const raised = 0.62 * smoothstep(0.15, 0.7, quick), height = 0.62 + 0.22 * flutter;
    p.wingRaise = [raised, raised]; p.wingFan = [raised * 1.2, raised * 1.2]; p.wingHeight = [height, height];
  }

  /** His whole weight rolls from side to side as he strolls. */
  walk(p, dt) {
    const left = this.aim - this.x, way = Math.sign(left), step = Math.min(Math.abs(left), PACE * dt);
    this.x += way * step;
    if (Math.abs(left) < 0.01) { this.aim = null; this.touch(); this.lastTouch = -99; return; }
    this.legs(p, step / (4 * STEP), STEP, 0.13);
    p.turn += way * 1.05; p.headTurn -= way * 0.35;
    p.lean += 0.10 * Math.sin(this.stride * Math.PI * 2); p.squash += 0.035 * Math.cos(this.stride * Math.PI * 4); p.headNod += 0.05 * Math.cos(this.stride * Math.PI * 4); p.tail = 0.22 * Math.sin(this.stride * Math.PI * 2);
  }

  dangle(p) {
    const [across, up] = this.held, kick = Math.sin(this.now * 13);
    p.lean = clamp(across * 0.16, -0.55, 0.55); p.tip = 0.10; p.squash = -0.14 - clamp(Math.abs(up) * 0.02, 0, 0.10); p.browLift = 0.9; p.beak = 0.55; p.pupil = 0.62; p.eyeOpen = [1.04, 1.04];
    p.wingRaise = [0.45, 0.45]; p.wingFan = [0.6, 0.6]; p.wingHeight = [0.30 + 0.22 * kick, 0.30 + 0.22 * kick];
    p.footLift = [0.05 + 0.05 * kick, 0.05 - 0.05 * kick]; p.footStep = [0.06 * kick, -0.06 * kick];
  }

  /** Crest and down trail behind every movement and settle a moment later. */
  follow(p, dt) {
    const place = [this.x * 1.2 + p.headTilt * 1.4 - p.lean * 2.4, p.hop * 1.2 - p.squash * 0.8, p.headNod * 1.4];
    return this.trail.map((spring, i) => {
      const speed = (place[i] - this.before[i]) / Math.max(dt, 1e-3); this.before[i] = place[i];
      spring.target = clamp(-speed * 0.10, -0.5, 0.5);
      return spring.step(dt);
    });
  }
}
