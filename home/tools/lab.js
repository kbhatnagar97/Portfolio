// Runs inside the page when it is opened with ?lab. Waits for orders from serve.mjs and answers them.
const ask = (path, init) => fetch(path, { method: 'POST', ...init, headers: { 'x-lab': '1' } });
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const IDLE = 150_000; // milliseconds after which frames nobody uses are closed, to give the graphics chip its memory back

const errors = [];
addEventListener('error', (e) => errors.push(e.message));
addEventListener('unhandledrejection', (e) => errors.push(String(e.reason)));
// a shader that does not compile is only ever told to the console, never thrown
const listen = (win, name = '') => {
  const loud = win.console.error;
  win.console.error = (...args) => { const text = name + args.map(String).join(' ').slice(0, 1500); errors.includes(text) || errors.push(text); loud(...args); };
};
listen(window);

const send = async (name, canvas) => {
  const picture = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.9));
  return (await ask('/__shot?name=' + encodeURIComponent(name), { body: picture })).text();
};

// a real window of another size inside this one, so layouts, taps and media queries are the real ones
// address: '#habit' to start on a page, or 'only=hole,end' to build just those parts, which is much quicker
const open = {};
let used = 0;
const closeAll = () => { for (const key of Object.keys(open)) { open[key].remove(); delete open[key]; } sheetsRead.clear(); };
async function windowOf(w, h, address = '') {
  const key = w + 'x' + h;
  used = performance.now();
  if (open[key] && (!address || open[key].dataset.address === address)) return open[key].contentWindow;
  open[key]?.remove();
  const frame = (open[key] = document.createElement('iframe'));
  Object.assign(frame, { src: './?frame' + (address.startsWith('#') ? address : '&' + address), width: w, height: h });
  frame.dataset.address = address;
  frame.style.cssText = 'position:fixed;left:0;top:0;z-index:99;border:0;background:#000';
  document.body.append(frame);
  await new Promise((done) => (frame.onload = done));
  const win = frame.contentWindow;
  listen(win, 'frame: ');
  win.addEventListener('error', (e) => errors.includes('frame: ' + e.message) || errors.push('frame: ' + e.message));
  win.addEventListener('unhandledrejection', (e) => errors.push('frame: ' + e.reason));
  for (let i = 0; !win.ORBIT || win.ORBIT.show.ready < win.ORBIT.show.total; i++) {
    if (i > 250 || win.document.documentElement.classList.contains('plain')) { delete open[key]; frame.remove(); throw new Error('the frame did not start: ' + [...(win.early || []), ...errors].join(' | ')); }
    await pause(100);
  }
  return win;
}

const asData = async (url) => {
  const file = await (await fetch(url)).blob();
  return new Promise((done) => { const r = new FileReader(); r.onload = () => done(r.result); r.readAsDataURL(file); });
};
// the page's own styles with its letters inside. A chapter brings its own when it is built, so each sheet is fetched once, when it is first there
const sheetsRead = new Map();
const readSheet = (href) => { if (!sheetsRead.has(href)) sheetsRead.set(href, fetch(href).then((r) => r.text())); return sheetsRead.get(href); };
let letters = null;
const allLetters = (doc) => (letters ??= (async () => {
  let faces = await (await fetch(doc.querySelector('link[rel=stylesheet][href*="fonts.googleapis"]').href)).text();
  faces = faces.split('/* ').filter((part) => part.startsWith('latin */')).map((part) => '/* ' + part).join('');
  for (const [, url] of faces.matchAll(/url\((https[^)]+)\)/g)) faces = faces.replace(url, await asData(url));
  return faces;
})().catch((err) => { letters = null; throw err; })); // asked again next time, or one lost request spoils every picture after it
const allStyles = async (doc) => {
  const own = await Promise.all([...doc.querySelectorAll('link[rel=stylesheet]')].filter((l) => !l.href.includes('fonts.googleapis')).map((l) => readSheet(l.href)));
  return (await allLetters(doc)) + own.join('') + [...doc.querySelectorAll('style')].map((el) => el.textContent).join('');
};
const seen = new Map(); // pictures the words bring with them, kept between shots
const kept = (url) => { if (!seen.has(url)) seen.set(url, asData(url)); return seen.get(url); };

// the words as a picture that can be laid over the scene. Everything hidden is left out first, to keep it quick
// what: the words of the road, or a page or menu that is open, as far as it is scrolled
async function wordsOf(win, what = '#over') {
  const doc = win.document, W = win.innerWidth, H = win.innerHeight, over = doc.querySelector(what), copy = over.cloneNode(true), box = document.createElement('div');
  copy.querySelectorAll('.beat:not(.on), .mark[style*="visibility: hidden"], .mark:not([style*="opacity"])').forEach((el) => el.remove());
  for (const picture of copy.querySelectorAll('img')) picture.src = await kept(new URL(picture.getAttribute('src'), win.location).href);
  const drawn = [...over.querySelectorAll('.beat.on canvas')];
  copy.querySelectorAll('canvas').forEach((el, i) => { const still = document.createElement('img'); still.src = drawn[i].toDataURL(); still.style.cssText = el.style.cssText + `;width:${drawn[i].clientWidth}px;height:${drawn[i].clientHeight}px`; still.className = el.className; el.replaceWith(still); });
  copy.style.cssText = over.style.cssText + ';position:absolute;inset:auto;left:0;top:0;width:100%;height:100%';
  if (over.scrollTop) for (const el of copy.children) if (win.getComputedStyle(over.children[[...copy.children].indexOf(el)]).position !== 'fixed') el.style.marginTop = `-${over.scrollTop}px`;
  box.className = doc.documentElement.className;
  box.style.cssText = `position:relative;overflow:hidden;width:${W}px;height:${H}px;font:400 17px/1.5 Archivo;${doc.documentElement.style.cssText}`;
  box.append(copy);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><foreignObject width="100%" height="100%"><style xmlns="http://www.w3.org/1999/xhtml">${(await allStyles(doc)).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</style>${new XMLSerializer().serializeToString(box)}</foreignObject></svg>`;
  const picture = new Image();
  picture.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await picture.decode();
  // the letters inside arrive a moment after the picture does
  document.createElement('canvas').getContext('2d').drawImage(picture, 0, 0);
  await pause(120);
  return picture;
}

// a place on the road: 7.2, or 'robots:2.6' for a moment on that section's own clock. Before 0 and past its length lies the travel between two of them
const placeOf = (win, at) => {
  if (typeof at === 'number' || !isNaN(at)) return Number(at);
  const [id, v] = at.split(':'), stop = win.ORBIT.PLAN.find((s) => s.id === id);
  if (!stop) throw new Error('no section called ' + id);
  return stop.at + Number(v);
};
const RUN_UP = 14, STEP = 0.004; // frames painted before a picture, so springs and slow things are where a visitor would see them
const NOBODY = { live: true, calm: false, mx: -1e4, my: -1e4, px: 0, py: 0 };
async function pageFor({ w, h, address, sharp = 1 }) {
  const win = await windowOf(w, h, address), P = Object.assign(win.ORBIT, { window: win });
  P.hold = true;
  P.show.S.state.intro = 1;
  P.show.size(w, h, sharp);
  P.renderer.setPixelRatio(sharp);
  P.renderer.setSize(w, h, false);
  return P;
}
// The road at several places, side by side in one picture. box: only this part of the screen, [x, y, w, h].
// pointer: where the cursor is, [x, y]. run: how many frames lead up to each picture. every: seconds between them, to see what moves on its own
async function sheet(name, { at = [0], w = 1440, h = 900, address = '', cols = 3, sharp = 1, box = [0, 0, w, h], pointer, run = RUN_UP, every = 0.05, wide = 1900, words = true } = {}) {
  const P = await pageFor({ w, h, address, sharp }), stage = P.show.S.x.canvas;
  const tw = Math.round(Math.min(box[2] * sharp, wide / cols)), th = Math.round((tw * box[3]) / box[2]), canvas = document.createElement('canvas'), q = canvas.getContext('2d');
  const look = pointer ? { ...NOBODY, mx: pointer[0], my: pointer[1], px: (pointer[0] / w) * 2 - 1, py: 1 - (pointer[1] / h) * 2 } : NOBODY;
  canvas.width = tw * cols;
  canvas.height = th * Math.ceil(at.length / cols);
  const places = at.map((spot) => placeOf({ ORBIT: P }, spot));
  for (const [n, p] of places.entries()) {
    for (let j = run - 1; j >= 0; j--) P.show.frame(p - j * STEP, 30 + n * 2 - j * every, Math.min(0.05, every), look);
    const to = [(n % cols) * tw, Math.floor(n / cols) * th, tw, th];
    q.drawImage(stage, box[0] * sharp, box[1] * sharp, box[2] * sharp, box[3] * sharp, ...to);
    if (words) q.drawImage(await wordsOf(P.window), ...box, ...to);
  }
  return [await send(name, canvas), ...errors];
}
// A page beside the scene, at several places of its own scroll from 0 to 1. at: the part it opens at. trip: how many seconds of the way in have passed, to see the way in itself
async function page(name, { id, at = null, scroll = [0], trip = null, from = 0, w = 1440, h = 900, address = '', cols = 3, wide = 1900, sharp = 1 } = {}) {
  const P = await pageFor({ w, h, address, sharp }), { document: doc } = P.window, dialog = doc.querySelector('#page'), moments = trip || scroll, road = placeOf({ ORBIT: P }, from);
  const tw = Math.round(Math.min(w * sharp, wide / cols)), th = Math.round((tw * h) / w), canvas = document.createElement('canvas'), q = canvas.getContext('2d');
  canvas.width = tw * cols;
  canvas.height = th * Math.ceil(moments.length / cols);
  let t = 30;
  const run = (seconds) => { for (let left = seconds; left > 1e-3; left -= 0.05) P.paint(road, (t += 0.05), 0.05); };
  run(0.5);
  P.pages.open(id, at);
  if (!trip) run(4);
  for (const [n, k] of moments.entries()) {
    if (trip) run(k - (trip[n - 1] || 0)); else { if (scroll[0] || n) dialog.scrollTop = k * (dialog.scrollHeight - dialog.clientHeight); run(1.6); }
    const to = [(n % cols) * tw, Math.floor(n / cols) * th, tw, th], veil = doc.querySelector('#veil');
    q.drawImage(P.show.S.x.canvas, ...to);
    if (veil.style.visibility === 'visible') q.drawImage(await wordsOf(P.window, '#veil'), ...to);
    if (!doc.querySelector('#over').hidden && P.world.ctx.aside < 1) q.drawImage(await wordsOf(P.window), ...to);
    if (dialog.open) q.drawImage(await wordsOf(P.window, '#page'), ...to);
  }
  P.pages.close();
  await pause(350);
  run(4);
  return [await send(name, canvas), ...errors];
}
// The road while it is being scrolled, speed in screens a second. Pictures taken standing still hide what only goes wrong in motion.
// Also names the places where the picture washes out to white
async function ride(name, { from, to, speed = 1.5, count = 12, w = 1440, h = 900, address = '', cols = 4, wide = 1900, sharp = 1, words = true } = {}) {
  const P = await pageFor({ w, h, address, sharp }), stage = P.show.S.x.canvas, [a, b] = [placeOf({ ORBIT: P }, from), placeOf({ ORBIT: P }, to)];
  const tw = Math.round(Math.min(w * sharp, wide / cols)), th = Math.round((tw * h) / w), canvas = document.createElement('canvas'), q = canvas.getContext('2d'), tiny = Object.assign(document.createElement('canvas'), { width: 48, height: 30 }).getContext('2d', { willReadFrequently: true });
  const total = Math.max(count, Math.round(Math.abs(b - a) / speed / 0.016)), white = [];
  canvas.width = tw * cols;
  canvas.height = th * Math.ceil(count / cols);
  for (let j = -20, n = 0; j < total; j++) {
    const p = a + ((b - a) * j) / (total - 1);
    P.show.frame(p, 30 + j * 0.016, 0.016, NOBODY);
    if (j < 0) continue;
    tiny.drawImage(stage, 0, 0, 48, 30);
    const seen = tiny.getImageData(0, 0, 48, 30).data;
    let blank = 0;
    for (let i = 0; i < seen.length; i += 4) if (seen[i] + seen[i + 1] + seen[i + 2] > 735) blank++;
    if (blank > 1440 * 0.6) white.push(p.toFixed(2));
    if (j < Math.round((n * (total - 1)) / (count - 1))) continue;
    const spot = [(n % cols) * tw, Math.floor(n / cols) * th, tw, th];
    q.drawImage(stage, ...spot);
    if (words) q.drawImage(await wordsOf(P.window), ...spot);
    n++;
  }
  return [await send(name, canvas), `${total} pictures, washed out: ${white.length ? white.slice(0, 12).join(' ') : 'none'}`, ...errors];
}
// Milliseconds each frame really takes while scrolling from one place to another, with the graphics chip made to finish.
// Other tabs that draw at the same time make it slower, so compare two numbers taken together
async function pace({ from, to, w = 1440, h = 900, address = '', sharp = 1, frames = 60 }) {
  const P = await pageFor({ w, h, address, sharp }), gl = P.renderer.getContext(), pixel = new Uint8Array(4), all = [], [a, b] = [placeOf({ ORBIT: P }, from), placeOf({ ORBIT: P }, to)];
  let draws = 0, triangles = 0;
  for (let j = 0; j < frames; j++) {
    const start = performance.now();
    P.show.frame(a + ((b - a) * j) / (frames - 1), 50 + j * 0.016, 0.016, { ...NOBODY, mx: w / 2, my: h / 2 });
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    if (j > 4) all.push(performance.now() - start);
    draws = Math.max(draws, P.renderer.info.render.calls);
    triangles = Math.max(triangles, P.renderer.info.render.triangles);
  }
  const sorted = [...all].sort((p, q) => p - q), pick = (f) => +sorted[Math.floor((sorted.length - 1) * f)].toFixed(1);
  return { middle: pick(0.5), slow: pick(0.9), worst: pick(1), worstAt: +(a + ((b - a) * (all.indexOf(sorted.at(-1)) + 5)) / (frames - 1)).toFixed(2), draws, triangles, errors };
}

// Where the camera, the astronaut and the spark are at some moments, in the space of one chapter. For handing over from the one before
async function spots(id, at, { address = '', w = 1440, h = 900 } = {}) {
  const P = await pageFor({ w, h, address }), one = P.world.plan.find((o) => o.id === id), { ctx } = P.world, round = (v) => v.applyMatrix4(one.inverse).toArray().map((x) => +x.toFixed(2));
  return at.map((c) => {
    P.show.frame(one.at + c, 30, 0, NOBODY);
    const eye = ctx.camera.position.clone(), ahead = eye.clone().addScaledVector(ctx.forward, 10);
    return { c, camera: round(eye), ahead10: round(ahead), suit: round(ctx.suit.at.clone()), spark: round(ctx.spark.at.clone()), fov: +ctx.camera.fov.toFixed(1) };
  });
}

const lab = {
  spots, page,
  windowOf, wordsOf, sheet, ride, pace, placeOf, closeAll,
  errors, pause, send,
  ready: async () => {
    for (let i = 0; !globalThis.ORBIT || ORBIT.show.ready < ORBIT.show.total; i++) {
      if (i > 200) throw new Error('the page did not start: ' + (errors.join(' | ') || document.querySelector('#say').textContent));
      await pause(100);
    }
    return globalThis.ORBIT;
  },
};
globalThis.lab = lab;

setInterval(() => { if (performance.now() - used > IDLE) closeAll(); }, 20_000);

const AsyncFunction = (async () => {}).constructor;
for (;;) {
  try {
    const { id, code } = await (await fetch('/__next?born=' + performance.timeOrigin, { headers: { 'x-lab': '1' } })).json();
    let answer;
    used = performance.now();
    try { answer = await new AsyncFunction('lab', code)(lab); } catch (err) { answer = String(err?.stack || err); }
    await ask('/__answer?id=' + id, { body: typeof answer === 'string' ? answer : JSON.stringify(answer ?? null) });
  } catch { await pause(1000); }
}
