// The start lights for visitors who get the poster (gdd 10.3 and 8.2): DOM lamps only, loaded on the first click.
const LAMPS = 5;
const LAMP_GAP_MS = 300;
const HOLD_MS = 400;
const HOLD_SPREAD_MS = 600;
const EARLY_MS = 100;
// the click that follows a measured Enter or press lands on the button again and must not start another run
const REARM_MS = 800;

interface IBoard {
  readonly lamps: HTMLElement;
  readonly lit: readonly HTMLElement[];
  readonly result: HTMLElement;
}

const boards = new WeakMap<HTMLButtonElement, IBoard>();

const element = (tag: string, className: string) => Object.assign(document.createElement(tag), { className });

const boardFor = (button: HTMLButtonElement): IBoard => {
  const known = boards.get(button);
  if (known) return known;
  const lamps = element('div', 'race-lights__lamps');
  lamps.setAttribute('role', 'img');
  const lit = Array.from({ length: LAMPS }, () => lamps.appendChild(element('i', 'race-lights__lamp')));
  const result = element('p', 'race-lights__result');
  result.setAttribute('aria-live', 'polite');
  const host = element('div', 'race-lights');
  host.append(lamps, result);
  (button.parentElement ?? button).after(host);
  const board = { lamps, lit, result };
  boards.set(button, board);
  return board;
};

/** One start: five lamps 0.3 s apart, a random hold, lights out; the first key or press after that is the reaction. */
export const runLights = (button: HTMLButtonElement, text: (id: string) => string) => {
  if (button.getAttribute('aria-disabled') === 'true') return;
  button.setAttribute('aria-disabled', 'true');
  const { lamps, lit, result } = boardFor(button);
  const show = (count: number) => {
    lit.forEach((lamp, i) => lamp.classList.toggle('is-lit', i < count));
    lamps.setAttribute('aria-label', text('lamps').replace('{n}', String(count)));
  };
  let outAt = 0;
  const timers = lit.map((_, i) => window.setTimeout(() => show(i + 1), (i + 1) * LAMP_GAP_MS));
  timers.push(
    window.setTimeout(
      () => {
        show(0);
        outAt = performance.now();
        result.textContent = text('lights-out');
      },
      LAMPS * LAMP_GAP_MS + HOLD_MS + Math.random() * HOLD_SPREAD_MS,
    ),
  );
  show(0);
  result.textContent = '';

  const react = (event: Event) => {
    if (event instanceof KeyboardEvent && event.repeat) return;
    removeEventListener('pointerdown', react, true);
    removeEventListener('keydown', react, true);
    timers.forEach(clearTimeout);
    show(0);
    const ms = event.timeStamp - outAt;
    result.textContent = outAt > 0 && ms >= EARLY_MS ? text('reaction').replace('{time}', (ms / 1000).toFixed(3)) : text('early');
    window.setTimeout(() => button.removeAttribute('aria-disabled'), REARM_MS);
  };
  // armed once the click that started this run has finished
  window.setTimeout(() => {
    addEventListener('pointerdown', react, true);
    addEventListener('keydown', react, true);
  });
};
