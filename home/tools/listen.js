// Plays a whole ride through the road faster than real time and saves it as a sound file, so the music can be measured and listened to.
//   ORBIT_PORT=4174 node home/tools/look.mjs run home/tools/listen.js        on the unbuilt server, with /?bench open
// It also says which song led when, how many sounds played at once at most, and how long the page worked: on following one picture, and on writing the notes between two ticks of its clock.
const RIDE = { name: 'ride', from: 0, to: null, speed: 0.34, stay: 0, rests: 0, aside: 0, bars: false, only: null, legs: null, rate: 44100, ...globalThis.RIDE }; // speed in screens a second. stay: seconds standing still at the end. rests: seconds standing still in the middle of every stop. aside: 1 as if a page stood in front. bars: also say when every bar began. only: a list of players, to hear them alone. legs: the ride written out as [seconds, place, speed] lines, for a visitor who stands, scrolls and jumps
const [{ createPlayer, listenTo }, { createBand, loadTakes }] = await Promise.all(['/voyage/sound/sound.js', '/voyage/sound/band.js'].map((path) => import(path)));
// the road: every stop, where it begins and how long it is. RIDE.road can give it as [id, len, travel] lines, for when the chapters themselves are being worked on
const road = RIDE.road ?? (await import('/voyage/story.js')).STORY.map(({ chapter, len, travel }) => [chapter.id, len, travel]);
let end = 0;
const plan = road.map(([id, len, travel]) => { const one = { id, at: end, len }; end += len + travel; return one; });
const to = RIDE.to ?? plan.at(-1).at + plan.at(-1).len, EVERY = 0.16, TICK = 0.06; // the ride writes its notes every so many seconds, the page more often

// the ride as a list of moments: where the visitor is, and whether they move
const legs = [];
let clock = 0, place = RIDE.from;
const go = (until) => { if (until > place) { legs.push({ t: clock, place, speed: RIDE.speed }); clock += (until - place) / RIDE.speed; place = until; } };
const wait = (seconds) => { if (seconds > 0) { legs.push({ t: clock, place, speed: 0 }); clock += seconds; } };
if (RIDE.legs) for (const [lasts, from, speed] of RIDE.legs) { legs.push({ t: clock, place: from, speed }); clock += lasts; }
else if (RIDE.rests) for (const one of plan) { const middle = one.at + one.len / 2; if (middle > RIDE.from && middle < to) { go(middle); wait(RIDE.rests); } }
if (!RIDE.legs) { go(to); wait(RIDE.stay + 2); }
const seconds = clock, where = (t) => { const leg = legs.findLast((one) => one.t <= t) ?? legs[0]; return { place: leg.place + (t - leg.t) * leg.speed, speed: leg.speed }; };

const audio = new OfflineAudioContext(2, Math.ceil(seconds * RIDE.rate), RIDE.rate), band = createBand(audio), player = createPlayer(band, 0.05), story = [], bars = [];
let slowestLook = 0, slowestWrite = 0;
band.arrive(await loadTakes(audio));
band.volume(0.9, 0, 0.01);
if (RIDE.only) for (const way of ['play', 'hold']) { const all = band[way]; band[way] = (name, ...rest) => RIDE.only.includes(name) && all(name, ...rest); }
const play = (t) => {
  for (let u = t; u < t + EVERY; u += 0.032) {
    const { place: now, speed } = where(u), began = performance.now();
    player.follow(listenTo(plan.filter((one) => one.at - now < 1.2 && now - one.at - one.len < 1.2), now), speed, RIDE.aside, u);
    slowestLook = Math.max(slowestLook, performance.now() - began);
  }
  const began = performance.now();
  player.until(t + EVERY * 2);
  slowestWrite = Math.max(slowestWrite, (performance.now() - began) * (TICK / EVERY));
  const { leader, bpm, grooves, leads, bar, downbeat } = player.conductor.state, said = `${leader} ${grooves ? 'groove' : 'bed'}${leads ? ' lead' : ''}`;
  if (bars.at(-1)?.[0] !== downbeat) bars.push([downbeat, leader, bar, grooves, leads]);
  if (story.at(-1)?.said !== said) story.push({ t: +t.toFixed(1), place: +where(t).place.toFixed(2), said, bpm: Math.round(bpm) });
};
play(0);
for (let t = EVERY; t < seconds; t += EVERY) audio.suspend(t).then(() => { play(t); audio.resume(); });
const heard = await audio.startRendering();

// ---- as a file ----
const sides = [0, 1].map((side) => heard.getChannelData(side)), count = heard.length, file = new DataView(new ArrayBuffer(44 + count * 4)), word = (at, text) => [...text].forEach((c, i) => file.setUint8(at + i, c.charCodeAt(0)));
word(0, 'RIFF'); file.setUint32(4, 36 + count * 4, true); word(8, 'WAVEfmt '); file.setUint32(16, 16, true); file.setUint16(20, 1, true); file.setUint16(22, 2, true);
file.setUint32(24, RIDE.rate, true); file.setUint32(28, RIDE.rate * 4, true); file.setUint16(32, 4, true); file.setUint16(34, 16, true); word(36, 'data'); file.setUint32(40, count * 4, true);
let peak = 0;
for (let i = 0; i < count; i++) for (const side of [0, 1]) { const v = sides[side][i]; peak = Math.max(peak, Math.abs(v)); file.setInt16(44 + i * 4 + side * 2, Math.max(-1, Math.min(1, v)) * 32767, true); }
const saved = await (await fetch('/__shot?sound&name=' + RIDE.name, { method: 'POST', headers: { 'x-lab': '1' }, body: file.buffer })).text();
return `${saved}\n${seconds.toFixed(0)} seconds, loudest moment ${peak.toFixed(2)}, most sounds at once ${band.most}, slowest picture ${slowestLook.toFixed(2)} ms, slowest writing of notes ${slowestWrite.toFixed(2)} ms\n${story.map((one) => JSON.stringify(one)).join('\n')}${RIDE.bars ? '\nbars ' + JSON.stringify(bars) : ''}`;
