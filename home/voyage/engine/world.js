// The one world every chapter stands in, the one camera that flies through it, and the astronaut and spark who go with it.
//
// A chapter is a module that gives back:
//   id, name, early and late (screens it is awake before the way in starts and after the way out ends), and lists of moments on its own clock, in its own space: camera, suit, spark, air, lens (see the channels below), words (see words.js)
//   marks: live readings that hang on things (see marks.js)
//   world: the colored globe it lives in, if it has one (see worlds.js). air then only says what the space around the worlds looks like
//   build({ renderer, small, calm, films, act, stock, sky }) → { scene, set(clock, ctx), later?(ready), read?(ctx), press?(ctx) → true when it used the press, over?(ctx) → true when something under the pointer can be pressed }
// files: pictures the chapter will ask for, so the second chapter's can be on their way while the page opens.
// later: brings in what the first sight can do without. For each piece: const show = await ready(piece), put it in its place, await show().
// Moments may lie before 0 or past the chapter's length: that is the way in from the last one and the way out to the next.
// set() is called for every picture while the chapter is near. Nothing in it may stand still: read ctx.t for what moves on its own, the clock for what the scroll moves.
import * as THREE from 'three';
import { createTrack } from './track.js';
import { LIGHT, createPicture } from './picture.js';
import { createSky } from './sky.js';
import { createDust } from './dust.js';
import { createPointer } from './pointer.js';
import { createWords } from './words.js';
import { createMarks } from './marks.js';
import { createStock } from './stock.js';
import { giveBack, goodsOf } from './memory.js';
import { compileFor } from './compile.js';
import { breath, nextPicture } from '../../lib/breath.js';
import { createWorlds } from './worlds.js';
import { createSuit } from '../cast/suit.js';
import { createSpark } from '../cast/spark.js';
import { clamp, damp, drift, lerp } from './clock.js';

const CAMERA = { at: [0, 0, 10], look: [0, 0, 0], up: [0, 1, 0], fov: 32, roll: 0, shift: [0, 0], tallShift: [0, 0.1], tallFov: 1, loose: 1, breath: 1 };
const ROOMY = 820; // a phone this high, in pixels, has room for the picture and the words under it. On a shorter one the picture steps back
const widerOn = (W, H, tall) => (tall ? Math.max(1, (0.86 * H) / W) * clamp(ROOMY / H, 1, 1.25) : Math.max(1, (1.45 * H) / W)); // how much wider the lens opens than a chapter asks for, so narrow screens see it all
const ASIDE = [0.2, 0], ASIDE_TALL = [0, 0.24]; // where the object stands while a page is open beside it, in parts of the screen
const JUMP = 1; // more screens than this in one picture is not a journey but a new place
const AIR = { top: '#07143c', low: '#02040e', mist: '#1f48c8', misty: 0.6, stars: 1, ink: '#f4f1ea', accent: '#e0a33e', dust: 0.6, dustA: '#5f8dff', dustB: '#bfe0ff', dustSolid: 0, room: 40, glow: 0.12, dim: 0.35, sun: [0.4, 0.5, 0.6], sunTint: '#ffffff', sunPower: 2.4, fill: 0.5, rim: '#000000', mirror: 0 };
const BITE = 2; // things drawn for the first time in one go
const TRIES = 3, TRY_AGAIN = 1500; // how often a chapter that fails is asked for, and the ms before the next try, longer each time
const FAR = { phone: 5, laptop: 14 }; // screens away from which a chapter gives back its memory
const LENS = { focus: null, opening: 0, blur: 0.022 };

export function createWorld({ atWork, canvas, story, lamps, calm, small, films, act, words: wordsRoot, marks: marksRoot }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.info.autoReset = false;
  renderer.debug.checkShaderErrors = atWork; // asking the chip whether a shader is all right makes it finish that shader first
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false; // the lights are painted in a second round, which needs no new shadows
  const camera = new THREE.PerspectiveCamera(32, 1.6, 0.05, 4000), picture = createPicture(renderer, { samples: 4, taps: small ? 14 : 22 }), sky = createSky(), dust = createDust({ small }), pointer = createPointer({ element: canvas }), words = createWords(wordsRoot, { act, calm }), marks = createMarks(marksRoot), stock = createStock(renderer);
  const KEEP = small ? FAR.phone : FAR.laptop;
  const ctx = { t: 0, dt: 0, p: 0, speed: 0, aside: 0, heat: 0, W: 1, H: 1, D: 1, sharp: 1.5, tall: false, wider: 1, small, calm, camera, renderer, ptr: pointer, lens: { focusAt: 10, opening: 0, mostBlur: 0.02 }, moved: new THREE.Vector3(), intro: 1, air: {}, spark: null, suit: null, up: new THREE.Vector3(0, 1, 0), forward: new THREE.Vector3(0, 0, -1), films, deep: picture.deep };

  // ---- the road: where every chapter starts, and its moments moved into the one world ----
  let end = 0;
  const plan = story.map(({ chapter, len, travel = 1, slow = 1, place = {} }) => {
    const { at = [0, 0, 0], yaw = 0, pitch = 0, scale = 1 } = place, matrix = new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler((pitch * Math.PI) / 180, (yaw * Math.PI) / 180, 0, 'YXZ')), new THREE.Vector3(scale, scale, scale));
    const one = { id: chapter.id, name: chapter.name, chapter, at: end, len, travel, slow, matrix, turn: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(matrix)), scale, live: null };
    end += len + travel;
    return one;
  });
  const total = end - plan.at(-1).travel; // the last chapter has nowhere to travel to
  for (const one of plan) one.inverse = one.matrix.clone().invert();
  const worlds = createWorlds(plan, sky);
  const moments = (list) => plan.flatMap((one) => (one.chapter[list] || []).map((k) => ({ ...k, t: one.at + k.t, one })));
  const v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const placed = (k, value) => v.set(...value).applyMatrix4(k.one.matrix).toArray();

  const cameraKeys = moments('camera').map((k) => ({ ...k, ...(k.at && { at: placed(k, k.at) }), ...(k.look && { look: placed(k, k.look) }), up: v.set(0, 1, 0).applyQuaternion(k.one.turn).toArray() }));
  const cam = Object.fromEntries(Object.entries(CAMERA).map(([name, usual]) => [name, createTrack(cameraKeys, name, usual)]));
  // a color named nowhere keeps the last one that was named
  const airKeys = moments('air').map((k) => ({ ...k, ...(k.sun && { sun: v.set(...k.sun).applyQuaternion(k.one.turn).normalize().toArray() }) }));
  const air = Object.fromEntries(Object.entries(AIR).map(([name, usual]) => [name, createTrack(airKeys, name, usual)]));
  // focus: a place in the chapter, or 'suit'. Named nowhere, the lens looks where the camera looks
  const lensKeys = moments('lens').map((k) => ({ ...k, ...(Array.isArray(k.focus) ? { focus: placed(k, k.focus), onSuit: 0 } : k.focus === 'suit' ? { focus: undefined, onSuit: 1 } : {}) }));
  const lens = { focus: createTrack(lensKeys, 'focus', [0, 0, 0]), onSuit: createTrack(lensKeys, 'onSuit', 0), opening: createTrack(lensKeys, 'opening', LENS.opening), blur: createTrack(lensKeys, 'blur', LENS.blur) }, hasFocus = lensKeys.some((k) => k.focus);
  const suitKeys = [];
  for (const k of moments('suit')) {
    let turn;
    if (k.turn) {
      q.setFromEuler(e.set((k.turn[1] * Math.PI) / 180, (k.turn[0] * Math.PI) / 180, (k.turn[2] * Math.PI) / 180, 'YXZ')).premultiply(k.one.turn);
      turn = q.toArray();
      const before = suitKeys.findLast((b) => b.turn)?.turn;
      if (before && before.reduce((sum, x, i) => sum + x * turn[i], 0) < 0) turn = turn.map((x) => -x);
    }
    suitKeys.push({ ...k, ...(k.at && { at: placed(k, k.at) }), turn, ...(k.size !== undefined && { size: k.size * k.one.scale }) });
  }
  const suitTrack = { at: createTrack(suitKeys, 'at', [0, 0, 0]), turn: createTrack(suitKeys, 'turn', [0, 0, 0, 1]), size: createTrack(suitKeys, 'size', 0), life: createTrack(suitKeys, 'life', 1), lamps: createTrack(suitKeys, 'lamps', 0) }, poseKeys = suitKeys.filter((k) => k.pose);
  const sparkKeys = moments('spark').map((k) => ({ ...k, ...(k.at && { at: placed(k, k.at) }), ...(k.big !== undefined && { big: k.big * k.one.scale }) }));
  const sparkTrack = { at: createTrack(sparkKeys, 'at', [0, 0, 0]), power: createTrack(sparkKeys, 'power', 1), big: createTrack(sparkKeys, 'big', 0.05) }, sparkPath = (p, out) => out.fromArray(sparkTrack.at(p));

  // ---- who goes along ----
  const suit = createSuit({ lamps }), suitScene = new THREE.Scene(), sun = new THREE.DirectionalLight('#fff', 2.4), fill = new THREE.HemisphereLight('#fff', '#000', 0.6), spark = createSpark({ small });
  suitScene.environment = stock.room({ top: 3.4, side: 1.6, amb: '#1a1f2c' });
  suitScene.add(suit.root, sun, sun.target, fill);
  ctx.suit = { at: suit.root.position, root: suit.root, suit };
  ctx.spark = { at: spark.at, power: 1 };

  // ---- building the chapters, a few before the page opens and the rest while you look ----
  const gently = async () => { if (painted) await breath(); }; // before the page opens there is nothing to hold up
  const warm = (scene, within) => compileFor(renderer, picture.main, scene, camera, { within, breath: gently });
  // Uploads every shape and picture and draws it once, a few at a time into a single dot, so the first real sight of a chapter is not the slow one
  const rehearse = async (one, scene) => {
    const things = [], were = [];
    scene.traverse((o) => { if (o.isLight) return; were.push([o, o.visible, o.frustumCulled, o.layers.mask]); o.visible = true; o.frustumCulled = false; if (o.isMesh || o.isPoints || o.isLine) { things.push(o); o.layers.mask = 0; } });
    // a chapter that is suddenly needed ends its rehearsal at once
    one.wake = () => { one.wake = null; for (const [o, visible, culled, mask] of were) { o.visible = visible; o.frustumCulled = culled; o.layers.mask = mask; } };
    for (const thing of one.goods) { if (!one.wake) return; if (thing.isTexture) { renderer.initTexture(thing); await gently(); } } // one at a time, or a stop with many pictures holds the page up
    const { main } = picture;
    for (let i = 0; one.wake && i < things.length; i += BITE) {
      const some = things.slice(i, i + BITE);
      for (const o of some) o.layers.enableAll();
      camera.layers.enableAll();
      main.scissorTest = true;
      main.scissor.set(0, 0, 1, 1);
      renderer.setRenderTarget(main);
      renderer.shadowMap.needsUpdate = true;
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      main.scissorTest = false;
      camera.layers.set(0);
      for (const o of some) o.layers.mask = 0;
      await gently();
    }
    one.wake?.();
  };
  const make = async (one) => {
    const made = await one.chapter.build({ renderer, small, calm, films, act, stock, one, sky: sky.u });
    if (calm) await made.later?.(async () => () => {}); // a still picture is painted once, so nothing may be missing from it
    const holder = new THREE.Group();
    holder.applyMatrix4(one.matrix);
    holder.add(...made.scene.children);
    made.scene.add(holder);
    await warm(made.scene);
    one.goods = goodsOf(made.scene);
    one.away = awayFrom(one, ctx.p) > KEEP;
    if (!one.away) await rehearse(one, made.scene);
    one.live = made;
  };
  // A chapter whose model did not arrive is asked for again after a while. In the end it is lost: a gap in the road that is flown over, with its words still there
  const build = (one) => one.building ||= (async () => {
    for (let tries = 1; !one.live && !one.lost; tries++) {
      try { await make(one); } catch (err) {
        console.error(one.id, err);
        if (tries === TRIES) one.lost = true; else await new Promise((done) => setTimeout(done, TRY_AGAIN * tries));
      }
    }
  })();
  // What a chapter can do without at first sight, it brings in later, so the page opens sooner.
  // The first time a thing is drawn the chip takes a while to get ready for it, so a piece is shown one thing to a picture
  const finish = async (one) => {
    if (calm || !one.live?.later) return;
    const { later, scene } = one.live;
    await later(async (piece) => {
      await warm(piece, scene);
      for (const thing of goodsOf(piece)) if (thing.isTexture) { renderer.initTexture(thing); await breath(); }
      const things = [];
      piece.traverse((o) => { if (o.isMesh) { things.push([o, o.layers.mask]); o.layers.mask = 0; } });
      return async () => { for (const [o, mask] of things) { o.layers.mask = mask; await nextPicture(); } };
    });
    one.goods = goodsOf(scene);
  };
  const awayFrom = (one, p) => Math.max(one.at - p, p - one.at - one.len);
  const bring = (one) => { one.away = false; rehearse(one, one.live.scene); };
  // far chapters give their memory back, and get it again before you reach them
  const tidy = (p) => {
    const held = new Set(plan.filter((one) => one.live && awayFrom(one, p) <= KEEP).flatMap((one) => [...one.goods]));
    for (const one of plan) {
      if (!one.live || one.wake) continue;
      const far = awayFrom(one, p);
      if (!one.away && far > KEEP) { giveBack(one.goods, held); one.away = true; } else if (one.away && far < KEEP * 0.6) bring(one);
    }
  };
  for (const one of plan) { words.add(one.id, one.chapter.words || []); marks.add(one, one.chapter.marks || []); }

  // ---- one picture ----
  const eye = new THREE.Vector3(), look = new THREE.Vector3(), before = new THREE.Vector3(), aim = new THREE.Vector3(), side = new THREE.Vector3(), focus = new THREE.Vector3(), turned = new THREE.Quaternion(), color = new THREE.Color(), clocks = {}, inverse = new THREE.Matrix4();
  let painted = false, pictures = 0, inked = '', accented = '', undered = '';

  const readAir = (p) => { for (const name in air) ctx.air[name] = air[name](p); };
  const css = (list) => '#' + color.fromArray(list).getHexString();
  const placeCamera = (p, dt) => {
    before.copy(camera.position);
    eye.fromArray(cam.at(p));
    look.fromArray(cam.look(p));
    ctx.up.fromArray(cam.up(p)).normalize();
    // the hand that holds the camera: it breathes, and it leans the way the pointer goes
    const loose = cam.loose(p)[0], breath = calm ? 0 : cam.breath(p)[0], far = eye.distanceTo(look), t = ctx.t;
    aim.copy(look).sub(eye).normalize();
    side.crossVectors(aim, ctx.up).normalize();
    turned.setFromAxisAngle(ctx.up, -pointer.sx * 0.075 * loose + drift(t * 0.34, 1) * 0.011 * breath);
    eye.sub(look).applyQuaternion(turned);
    turned.setFromAxisAngle(side, pointer.sy * 0.05 * loose + drift(t * 0.29, 2) * 0.009 * breath);
    eye.applyQuaternion(turned).add(look);
    camera.position.copy(eye);
    camera.up.copy(ctx.up);
    camera.lookAt(look);
    camera.rotateZ((cam.roll(p)[0] * Math.PI) / 180 + drift(t * 0.21, 3) * 0.006 * breath - pointer.vx * 0.004 * loose);
    const tan = Math.tan((cam.fov(p)[0] * Math.PI) / 360) * ctx.wider * (ctx.tall ? cam.tallFov(p)[0] : 1), own = ctx.tall ? cam.tallShift(p) : cam.shift(p), [sx, sy] = (ctx.tall ? ASIDE_TALL : ASIDE).map((to, i) => lerp(own[i], to, ctx.aside));
    camera.fov = (Math.atan(tan) * 360) / Math.PI;
    camera.aspect = ctx.W / ctx.H;
    if (sx || sy) camera.setViewOffset(ctx.W, ctx.H, -sx * ctx.W, sy * ctx.H, ctx.W, ctx.H); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    ctx.forward.set(0, 0, -1).applyQuaternion(camera.quaternion);
    ctx.far = far;
    // how far the camera went during one shutter of 1/45 s, for streaks
    const jumped = !painted || before.distanceTo(eye) > far * 25;
    if (jumped || dt <= 0) ctx.moved.set(0, 0, 0); else ctx.moved.lerp(side.copy(eye).sub(before).multiplyScalar(0.022 / Math.max(dt, 0.008)), 1 - Math.exp(-14 * dt));
  };
  const placeLens = (p) => {
    const suited = lens.onSuit(p)[0];
    focus.copy(look);
    if (hasFocus) focus.fromArray(lens.focus(p));
    focus.lerp(suit.root.position, clamp(suited));
    const depth = side.copy(focus).sub(camera.position).dot(ctx.forward);
    ctx.lens.focusAt = Math.max(0.06, depth) * (calm ? 1 : 1 + 0.012 * Math.sin(ctx.t * 0.5));
    ctx.lens.opening = lens.opening(p)[0];
    ctx.lens.mostBlur = lens.blur(p)[0];
  };
  const placeSuit = (p) => {
    let i = poseKeys.findIndex((k) => k.t > p);
    if (i < 0) i = poseKeys.length;
    const a = poseKeys[Math.max(0, i - 1)], b = poseKeys[Math.min(poseKeys.length - 1, i)];
    const k = a === b ? 0 : (p - a.t) / (b.t - a.t), t = suitTrack.turn(p);
    turned.set(t[0], t[1], t[2], t[3]).normalize();
    suit.set(ctx, { at: aim.fromArray(suitTrack.at(p)), turn: turned, size: suitTrack.size(p)[0], pose: [a?.pose || 'float', b?.pose || 'float', k], glance: spark.at, lampsOn: suitTrack.lamps(p)[0], life: calm ? 0 : suitTrack.life(p)[0] });
    const { air: now } = ctx, m = suit.v, power = now.sunPower[0];
    sun.color.fromArray(now.sunTint); sun.intensity = power;
    sun.position.copy(suit.root.position).add(side.fromArray(now.sun).multiplyScalar(10)); sun.target.position.copy(suit.root.position);
    fill.color.fromArray(now.top).lerp(color.set('#ffffff'), 0.25); fill.groundColor.fromArray(now.low); fill.intensity = now.fill[0] * 2;
    suitScene.environmentIntensity = now.fill[0];
    suit.u.rimTint.value.fromArray(now.rim); suit.u.spark.value.copy(spark.at); suit.u.sparkPower.value = ctx.spark.power * 0.6 * (suit.root.scale.x ** 2);
    m.top.value.fromArray(now.top); m.low.value.fromArray(now.low); m.up.value.copy(ctx.up); m.sun.value.fromArray(now.sun).normalize(); m.sunTint.value.fromArray(now.sunTint).multiplyScalar(power * 0.4); m.holePower.value = now.mirror[0];
  };

  // where on the road a chapter is seen: from the way in until the way out has ended
  plan.forEach((one, i) => { one.seen = [one.at - (i ? plan[i - 1].travel : 0) - (one.chapter.early || 0) - 0.02, one.at + one.len + one.travel + (one.chapter.late || 0)]; });
  const awake = (p) => plan.filter(({ seen: [from, to] }) => p > from && p < to), missing = (one) => !one.lost && (!one.live || one.away || !!one.wake);
  const fetch = (one) => { if (!one.live) build(one); else if (one.away) bring(one); };

  const frame = (p, t, dt, given) => {
    if (Math.abs(p - ctx.p) > JUMP) painted = false;
    ctx.speed = dt > 0 && painted ? damp(ctx.speed, (p - ctx.p) / Math.max(dt, 0.008), 9, dt) : 0;
    ctx.heat = damp(ctx.heat, Math.min(1, Math.abs(ctx.speed) / 2.4), ctx.speed ? 5 : 2, dt);
    Object.assign(ctx, { p, t, dt });
    renderer.info.reset();
    pointer.step(dt, camera, { calm, given });
    readAir(p);
    placeCamera(p, dt);
    const here = awake(p), pressed = pointer.pressed;
    for (const one of here) if (one.live) { one.wake?.(); one.away = false; }
    if (++pictures % 60 === 0) tidy(p);
    sky.set(ctx.air, camera, ctx.up, t);
    worlds.set(here, camera, ctx);
    ctx.spark.power = sparkTrack.power(p)[0];
    spark.set(ctx, { path: sparkPath, bright: ctx.spark.power, big: sparkTrack.big(p)[0] });
    placeLens(p);
    placeSuit(p);
    for (const id in clocks) delete clocks[id];
    let hand = '';
    for (const one of here) {
      const c = p - one.at;
      clocks[one.id] = c;
      if (!one.live) continue;
      ctx.inverse = inverse.copy(one.matrix).invert(); // from the world into the chapter
      one.live.set(c, ctx, one);
      if (c > -0.3 && c < one.len + 0.3) {
        if (pressed && one.live.press?.(ctx, c)) pointer.pressed = null;
        if (!hand && one.live.over?.(ctx, c)) hand = one.live.over.grab ? 'grab' : 'pointer';
      }
    }
    if (canvas.style.cursor !== hand) canvas.style.cursor = hand;
    dust.set(ctx, ctx.air);
    camera.layers.set(0);
    picture.shoot(() => {
      renderer.render(sky.scene, camera);
      for (const one of here) if (one.live) { renderer.shadowMap.needsUpdate = true; renderer.render(one.live.scene, camera); }
      renderer.shadowMap.needsUpdate = false;
      if (suit.root.visible) renderer.render(suitScene, camera);
    }, () => {
      camera.layers.set(LIGHT);
      for (const one of here) if (one.live) { one.live.scene.matrixWorldAutoUpdate = false; renderer.render(one.live.scene, camera); one.live.scene.matrixWorldAutoUpdate = true; }
      renderer.render(dust.scene, camera);
      renderer.render(spark.scene, camera);
      camera.layers.set(0);
    }, { ...ctx.lens, glow: ctx.air.glow[0], split: calm ? 0 : 0.0012 + ctx.heat * 0.005, dim: ctx.air.dim[0], grain: 0.022, pull: ctx.pull || 0, wash: ctx.wash, time: t });
    words.set(clocks, ctx);
    marks.set(clocks, ctx);
    const ink = css(ctx.air.ink), accent = css(ctx.air.accent);
    if (ink !== inked) document.documentElement.style.setProperty('--ink', (inked = ink));
    if (accent !== accented) document.documentElement.style.setProperty('--accent', (accented = accent));
    const under = css(ctx.air.low);
    if (under !== undered) document.documentElement.style.setProperty('--under', (undered = under));
    painted = true;
    return here;
  };

  // the colors of a chapter's room and of its rim, or of the open space around it
  const colorsOf = ({ at, chapter: { world } }) => (world ? [world.top, world.low, world.tint || world.accent] : [air.top(at), air.low(at), air.dustB(at)].map(css));
  const chapterAt = (p) => plan.findLast((one) => p >= one.at - one.travel * 0.5 || one === plan[0]) || plan[0];

  return {
    renderer, plan, total, ctx, build, finish, frame, suit, spark, words, picture, stock, colorsOf, chapterAt,
    colorsAt: (p) => colorsOf(chapterAt(p)),
    // makes what is seen from a place, out of turn if need be. Gives back true once it is all there
    ready(p) { const wanted = awake(p).filter(missing); wanted.forEach(fetch); return !wanted.length; },
    // how far the road is open from one place towards another: up to the first chapter that is not all there
    openTo(from, to) {
      const ahead = to > from, edge = ahead ? 0 : 1;
      const between = ({ seen }) => (ahead ? seen[0] >= from && seen[0] < to : seen[1] <= from && seen[1] > to), shut = (one) => missing(one) && between(one);
      const stop = ahead ? plan.find(shut) : plan.findLast(shut);
      if (!stop) return to;
      fetch(stop);
      return stop.seen[edge];
    },
    size(W, H, D) { const tall = W / H < 0.82; Object.assign(ctx, { W, H, D, tall, wider: widerOn(W, H, tall) }); renderer.setPixelRatio(D); renderer.setSize(W, H, false); document.documentElement.classList.toggle('tall', ctx.tall); },
    warmCast: async () => { for (const scene of [sky.scene, dust.scene, spark.scene, suitScene]) await warm(scene); },
  };
}
