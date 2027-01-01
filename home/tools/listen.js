// Plays a whole ride through the road faster than real time and saves it as a sound file, so the music can be measured and listened to.
//   ORBIT_PORT=4174 node home/tools/look.mjs run home/tools/listen.js        on the unbuilt server, with /?bench open
const RIDE = { name: 'ride', from: 0, to: null, speed: 0.34, stay: 0, rate: 44100, ...globalThis.RIDE }; // speed in screens a second. stay: seconds standing still at the end
const [{ STORY }, { createPlayer, listenTo }, { createBand, loadTakes }] = await Promise.all(['/voyage/story.js', '/voyage/sound/sound.js', '/voyage/sound/band.js'].map((path) => import(path)));
let end = 0;
const plan = STORY.map(({ chapter, len, travel }) => { const one = { id: chapter.id, at: end, len }; end += len + travel; return one; });
const to = RIDE.to ?? plan.at(-1).at + plan.at(-1).len, seconds = (to - RIDE.from) / RIDE.speed + RIDE.stay + 2, EVERY = 0.16;

const audio = new OfflineAudioContext(2, Math.ceil(seconds * RIDE.rate), RIDE.rate), band = createBand(audio, await loadTakes(audio)), player = createPlayer(band, 0.05), story = [];
band.volume(0.9, 0, 0.01);
const placeAt = (t) => Math.min(to, RIDE.from + t * RIDE.speed), play = (t) => {
  for (let u = t; u < t + EVERY; u += 0.032) { const place = placeAt(u); player.follow(listenTo(plan.filter((one) => one.at - place < 1.2 && place - one.at - one.len < 1.2), place), place < to ? RIDE.speed : 0, 0, u); }
  player.until(t + EVERY * 2);
  const { leader, bpm, playing } = player.conductor.state;
  if (story.at(-1)?.leader !== leader) story.push({ t: +t.toFixed(1), place: +placeAt(t).toFixed(2), leader, bpm: Math.round(bpm), playing: playing.map(([id, share]) => `${id} ${share.toFixed(2)}`).join(', ') });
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
return `${saved}\n${seconds.toFixed(0)} seconds, loudest moment ${peak.toFixed(2)}\n${story.map((one) => JSON.stringify(one)).join('\n')}`;
