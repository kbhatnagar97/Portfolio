import './crew.scss';
import { createCrew, type IProgress, type ISummary } from './engine/director';
import { addToken } from './engine/plan';
import { ROLES } from './roles';

// Entry: picks the build or the finished page (the head script already decided which), wires the build bar, the
// receipt and the keyboard, and starts the crew once the fonts are in.

const root = document.documentElement;
root.classList.add('crew-js');

const pick = <T extends Element>(selector: string) => document.querySelector<T>(selector);
const bar = pick<HTMLElement>('[data-bar]');
const status = pick<HTMLElement>('[data-bar-text]');
const lamps = [...document.querySelectorAll<HTMLElement>('[data-lamps] i')];
const skipButton = pick<HTMLButtonElement>('[data-bar] [data-act="skip"]');
const pauseButton = pick<HTMLButtonElement>('[data-bar] [data-act="pause"]');
const replayButton = pick<HTMLButtonElement>('[data-bar] [data-act="replay"]');
const receipt = pick<HTMLElement>('[data-receipt]');
const live = pick<HTMLElement>('[data-announce]');

// spoken only after the visitor's own actions, never by the build itself
const say = (text: string) => {
  if (live) live.textContent = text;
};
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const count = (n: number) => n.toLocaleString('en-US');
const percent = (done: number, total: number) => Math.round((done / Math.max(1, total)) * 100);

const light = (n: number) => lamps.forEach((lamp, i) => lamp.classList.toggle('is-lit', i < n));

// three faces: building (Pause, Skip), finished (Replay) and off (Play the build)
const face = (state: 'build' | 'done' | 'off') => {
  if (!bar) return;
  bar.dataset.state = state;
  const focused = document.activeElement;
  if (skipButton) skipButton.hidden = state !== 'build';
  if (pauseButton) {
    pauseButton.hidden = state !== 'build';
    pauseButton.setAttribute('aria-pressed', 'false');
    pauseButton.textContent = 'Pause';
  }
  if (replayButton) {
    replayButton.hidden = state === 'build';
    replayButton.textContent = state === 'off' ? 'Play the build' : 'Replay';
  }
  // focus never falls off a button that just disappeared
  if (focused instanceof HTMLButtonElement && focused.hidden) (state === 'build' ? skipButton : replayButton)?.focus();
};

const progress = ({ done, total, crew, shipped, sections }: IProgress) => {
  const share = percent(done, total);
  if (status) status.textContent = `${crew ? `Crew of ${crew}` : 'Scroll to build'} · ${share}%`;
  if (bar) bar.dataset.progress = String(share);
  light(Math.floor((shipped / Math.max(1, sections)) * lamps.length));
};

const print = (s: ISummary) => {
  if (!receipt) return;
  const set = (key: string, text: string) => {
    const el = receipt.querySelector(`[data-r="${key}"]`);
    if (el) el.textContent = text;
  };
  set('tasks', count(s.tasks));
  set('time', seconds(s.ms));
  set('crew', `${s.peak} of ${ROLES.length}`);
  set(
    'note',
    s.skipped
      ? `Skipped at ${seconds(s.ms)}: the crew finished ${count(s.byCrew)} tasks by hand and the rest landed at once.`
      : `${count(s.tally.boxes)} boxes drawn, ${count(s.tally.chars)} characters typed, ${count(s.tally.copies)} copies made, ${count(s.tally.checks)} checks passed.`,
  );
  addToken(receipt, 'printed');
};

const finished = (s: ISummary) => {
  light(lamps.length);
  // lights out: all five lamps go dark together, once
  setTimeout(() => light(0), s.skipped ? 300 : 800);
  if (status) status.textContent = s.skipped ? `Skipped at ${seconds(s.ms)}` : `Built in ${seconds(s.ms)}`;
  face('done');
  print(s);
};

const crew = createCrew({ progress, finished });

const skip = () => {
  if (crew.mode !== 'build') return;
  crew.skip();
  say('Build skipped. The page is complete.');
};

skipButton?.addEventListener('click', skip);
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') skip();
});

pauseButton?.addEventListener('click', () => {
  const on = pauseButton.getAttribute('aria-pressed') !== 'true';
  pauseButton.setAttribute('aria-pressed', String(on));
  pauseButton.textContent = on ? 'Resume' : 'Pause';
  crew.pause(on);
  say(on ? 'Build paused.' : 'Build resumed.');
});

for (const button of document.querySelectorAll<HTMLButtonElement>('[data-act="replay"]')) {
  button.addEventListener('click', () => {
    const first = crew.mode === 'off';
    if (receipt) receipt.hidden = false;
    face('build');
    light(0);
    crew.replay();
    say(first ? 'Playing the build from the top.' : 'Replaying the build from the top.');
  });
}

if (bar) bar.hidden = false;
if (root.classList.contains('crew-build')) {
  // tells the head script's fail safe the crew has arrived, so it keeps the blueprint
  root.classList.add('crew-live');
  if (receipt) receipt.hidden = false;
  face('build');
  // measured once the fonts are in, so the first measure is the last; a slow font never holds the crew past 1.2 s
  void Promise.race([document.fonts.ready, new Promise((resolve) => setTimeout(resolve, 1200))]).then(() => {
    try {
      crew.start();
    } catch (error) {
      root.classList.remove('crew-build');
      if (receipt) receipt.hidden = true;
      face('off');
      throw error;
    }
  });
} else face('off');
