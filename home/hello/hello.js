// The first thing that runs, and all there is until the flight has arrived: the name in light, and then the rest of the page behind it.
const WAIT_TO_READ = 1500; // the name stands at least this long, in milliseconds
const SOON = 700; // the flight is opened this late at most, in milliseconds, so that the light can be seen before the hard work starts
const LONGEST_FALL = 1600; // a tab nobody looks at paints nothing, so the end is not waited for forever
const SPACE = { wide: 0.76, tall: 0.84 }; // how much of the screen's width the name takes
const LETTERS = { weight: 800, tight: -0.045, line: 0.92 };

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches || new URLSearchParams(location.search).has('still');
const hello = document.querySelector('#hello'), canvas = hello.querySelector('canvas'), name = hello.querySelector('#say').textContent;
const small = innerWidth < 800, count = small ? 15000 : 30000;
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const size = () => ({ W: innerWidth, H: hello.clientHeight, D: Math.min(devicePixelRatio || 1, 2) });

// The name is drawn once on an ordinary canvas, and every grain is given one of the points the ink covers
function dotsOf({ W, H }) {
  const lines = W / H < 0.82 ? name.split(' ') : [name], board = Object.assign(document.createElement('canvas'), { width: Math.ceil(W), height: Math.ceil(H) }), pen = board.getContext('2d', { willReadFrequently: true });
  const write = (px) => { pen.font = `${LETTERS.weight} ${px}px Archivo, system-ui, sans-serif`; if ('letterSpacing' in pen) pen.letterSpacing = `${LETTERS.tight * px}px`; };
  write(100);
  const px = (100 * W * (lines.length > 1 ? SPACE.tall : SPACE.wide)) / Math.max(...lines.map((line) => pen.measureText(line).width)), step = px * LETTERS.line;
  write(px);
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  lines.forEach((line, i) => pen.fillText(line, W / 2, H / 2 + (i - (lines.length - 1) / 2) * step));
  const { data, width, height } = pen.getImageData(0, 0, board.width, board.height), ink = [];
  let left = width, right = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (data[(y * width + x) * 4 + 3] > 120) { ink.push(x, y); left = Math.min(left, x); right = Math.max(right, x); }
  const dots = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const pick = Math.floor(Math.random() * (ink.length / 2)) * 2, x = ink[pick] + Math.random(), y = ink[pick + 1] + Math.random(), line = Math.min(lines.length - 1, Math.max(0, Math.floor((y - H / 2) / step + lines.length / 2)));
    dots.set([x - W / 2, y - H / 2, (line + (x - left) / (right - left)) / lines.length], i * 3);
  }
  return dots;
}

// The light, in a worker of its own. Gives back how to speak to it, or nothing when this browser cannot do that or nothing should move
function lightUp() {
  if (calm || !canvas.transferControlToOffscreen || !globalThis.Worker) return null;
  const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), sheet = canvas.transferControlToOffscreen(), here = new AbortController(), { signal } = here;
  const tell = (order, what, given = []) => worker.postMessage([order, what], given);
  const write = () => { const dots = dotsOf(size()); tell('write', dots, [dots.buffer]); };
  const touch = ({ clientX, clientY }) => tell('touch', { x: clientX - innerWidth / 2, y: clientY - hello.clientHeight / 2 });
  tell('start', { canvas: sheet, count, size: size() }, [sheet]);
  addEventListener('pointermove', touch, { passive: true, signal });
  addEventListener('touchmove', (e) => touch(e.touches[0]), { passive: true, signal });
  addEventListener('resize', () => { tell('resize', size()); write(); }, { signal });
  const heard = {}, when = (word) => new Promise((done) => { heard[word] = done; }), lit = when('lit'), fallen = when('fallen');
  const out = () => { hello.classList.replace('in-light', 'in-words'); heard.lit(); heard.fallen(); }; // it went out on its own, so the plain name takes over
  worker.addEventListener('message', ({ data }) => (data === 'dark' ? out() : heard[data]()));
  worker.addEventListener('error', out);
  return { tell, write, lit, fallen, end() { here.abort(); worker.terminate(); } };
}

const light = lightUp();
let written = performance.now();
hello.classList.add(light ? 'in-light' : 'in-words');
Promise.race([document.fonts.load(`${LETTERS.weight} 40px Archivo`), pause(1200)]).then(() => { written = performance.now(); light?.write(); });

const greeting = {
  // part: how much of the page is here, 0 to 1
  told(part) { hello.style.setProperty('--part', part); light?.tell('told', part); },
  // the grains fall into the point the flight will burst out of
  async leave() {
    greeting.told(1);
    await pause(Math.max(0, WAIT_TO_READ - (performance.now() - written)));
    light?.tell('leave');
    if (light) await Promise.race([light.fallen, pause(LONGEST_FALL)]);
    hello.classList.add('gone');
    setTimeout(() => { light?.end(); canvas.remove(); }, 600);
  },
};
greeting.told(0.06);

const seen = light ? light.lit.then(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done)))) : Promise.resolve();
Promise.race([seen, pause(SOON)]).then(() => import('../voyage/main.js')).then(({ begin }) => begin(greeting)).catch((err) => {
  console.error(err);
  light?.end();
  document.documentElement.classList.remove('js'); // then the page is its own plain words
});
