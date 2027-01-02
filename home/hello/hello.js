// The first thing that runs, and all there is until the flight has arrived: his name in the dark middle of a sea of light, and a ring that closes round it as the page comes in.
// Then the flight takes the picture over from the same place, and the name flies up to where it stands for the rest of the page.
import { lensAt } from './pose.js';

const SOON = 700; // the flight is opened this late at most, in milliseconds, so that the light can be seen before the hard work starts
const LONGEST_CLOSE = 4000; // a tab nobody looks at paints nothing, so the ring is not waited for forever
const GRAINS = { phone: 60000, laptop: 160000 };
const LATER = 90; // ms the second word of the name leaves after the first. They land together
const FADE = 750; // ms until the light has faded out (hello.css) and its worker can go
const DOCK = { duration: 1150, easing: 'cubic-bezier(0.65, 0, 0.12, 1)', fill: 'forwards' };

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches || new URLSearchParams(location.search).has('still');
const hello = document.querySelector('#hello'), canvas = hello.querySelector('canvas'), words = [...hello.querySelectorAll('#say span')];
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const size = () => ({ W: innerWidth, H: hello.clientHeight, D: Math.min(devicePixelRatio || 1, 2) });
const fitRing = () => { const { W, H } = size(); hello.style.setProperty('--ring', `${lensAt(W, H).ring.toFixed(1)}px`); };

// The light, in a worker of its own. Gives back how to speak to it, or nothing when this browser cannot do that or nothing should move
function lightUp() {
  if (calm || !canvas.transferControlToOffscreen || !globalThis.Worker) return null;
  const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), sheet = canvas.transferControlToOffscreen(), here = new AbortController(), { signal } = here;
  const tell = (order, what, given = []) => worker.postMessage([order, what], given);
  const at = ({ clientX, clientY }) => ({ x: clientX - innerWidth / 2, y: clientY - hello.clientHeight / 2 }), touch = (e) => tell('touch', at(e));
  tell('start', { canvas: sheet, count: innerWidth < 800 ? GRAINS.phone : GRAINS.laptop, size: size() }, [sheet]);
  addEventListener('pointermove', touch, { passive: true, signal });
  addEventListener('touchmove', (e) => touch(e.touches[0]), { passive: true, signal });
  addEventListener('pointerdown', (e) => { touch(e); tell('press', at(e)); }, { passive: true, signal });
  addEventListener('resize', () => tell('resize', size()), { signal });
  const heard = {}, when = (word) => new Promise((done) => { heard[word] = done; }), lit = when('lit'), closed = when('closed');
  const out = () => { hello.classList.replace('in-light', 'in-words'); heard.lit(); heard.closed(null); }; // it went out on its own, so the plain ring takes over
  worker.addEventListener('message', ({ data: [word, what] }) => (word === 'dark' ? out() : heard[word](what)));
  worker.addEventListener('error', out);
  return { tell, lit, closed, end() { here.abort(); worker.terminate(); } };
}

// Each word of the name flies to the same word in the top bar, which shows itself once they are there
function dock() {
  const home = document.querySelector('#home'), text = home?.firstChild;
  if (calm || !text || !home.offsetParent) return Promise.resolve();
  const range = document.createRange(), placeOf = (node, from, to) => { range.setStart(node, from); range.setEnd(node, to); return range.getBoundingClientRect(); };
  home.style.opacity = 0;
  let from = 0;
  const flights = words.map((word, i) => {
    const start = placeOf(word.firstChild, 0, word.textContent.length), end = placeOf(text, from, from + word.textContent.length), k = end.width / start.width;
    from += word.textContent.length + 1;
    const own = word.getBoundingClientRect();
    word.style.transformOrigin = `${start.left - own.left}px ${start.top - own.top}px`;
    return word.animate([{ transform: 'none' }, { transform: `translate(${end.left - start.left}px, ${end.top - start.top}px) scale(${k})` }], { ...DOCK, delay: i * LATER, duration: DOCK.duration - i * LATER }).finished;
  });
  return Promise.race([Promise.all(flights), pause(DOCK.duration + 400)]).then(() => { home.style.opacity = ''; });
}

const light = lightUp();
fitRing();
addEventListener('resize', fitRing);
hello.classList.add(light ? 'in-light' : 'in-words');

const greeting = {
  // part: how much of the page is here, 0 to 1
  told(part) { hello.style.setProperty('--part', part); light?.tell('told', part); },
  // closes the ring and hands the picture over. Gives back how far the sea has turned, or null when there was none
  // toBar: the name flies up into the bar. Where a page opens at once the bar is not there, and the name only fades
  async leave({ toBar = true } = {}) {
    greeting.told(1);
    light?.tell('leave');
    const flow = light ? await Promise.race([light.closed, pause(LONGEST_CLOSE)]) : await pause(calm ? 0 : 500);
    hello.classList.add('gone');
    removeEventListener('resize', fitRing);
    if (!toBar) hello.classList.add('nameless');
    (toBar ? dock() : pause(DOCK.duration)).then(() => hello.classList.add('docked'));
    setTimeout(() => { light?.end(); canvas.remove(); }, FADE);
    return flow ?? null;
  },
};
greeting.told(0.06);

const seen = light ? light.lit.then(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done)))) : Promise.resolve();
Promise.race([seen, pause(SOON)]).then(() => import('../voyage/main.js')).then(({ begin }) => begin(greeting)).catch((err) => {
  console.error(err);
  light?.end();
  document.documentElement.classList.remove('js'); // then the page is its own plain words
});
