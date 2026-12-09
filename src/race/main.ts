import './race.scss';
import type { IBoot } from './app/mount';
import type { IRaceActions, TRaceTestHooks } from './contracts';
import { prefs } from './prefs';
import { guessTier, probeWebgl2 } from './probe';
// static: the engine reads restStats from here too, so a dynamic import would cost every 3D visit a request (gdd 18)
import { installTestHooks } from './testing';

// Boot for /race/: probe the device, then keep the poster with a notice or load the 3D race behind the hero.
// It imports no content: every string it shows comes from a <template id="race-tpl-*"> prerendered into the page.
// In development, ?lab=<folder> mounts that folder's lab.ts alone on the stage.
type TLab = { default: (stage: HTMLElement) => void | Promise<void> };

const labs = import.meta.env.DEV ? import.meta.glob<TLab>('./*/lab.ts') : {};

const template = (id: string) => document.querySelector<HTMLTemplateElement>(`template#race-tpl-${id}`)?.content;
const text = (id: string) => template(id)?.textContent?.trim() ?? '';

const boot = async () => {
  const stage = document.getElementById('race-stage');
  if (!stage) return;
  const params = new URLSearchParams(location.search);
  const lab = params.get('lab');
  if (lab) {
    const load = labs[`./${lab}/lab.ts`];
    if (!load) throw new Error(`no lab at src/race/${lab}/lab.ts`);
    Object.assign(stage.style, { position: 'fixed', inset: '0', zIndex: '10', background: '#000' });
    await (await load()).default(stage);
    return;
  }
  const root = document.getElementById('race');
  const app = document.getElementById('race-app');
  const slot = document.querySelector<HTMLElement>('[data-start-slot]');
  if (!root || !app || !slot) return;

  const test = params.has('test');
  const hooks: TRaceTestHooks | null = test ? installTestHooks('loading') : null;
  const probe = probeWebgl2();
  const crashes = prefs.crashes();
  const savedPoster = prefs.poster();
  const savedTier = prefs.tier();
  const software = probe.ok ? probe.software : probe.reason === 'caveat';
  const lightest = crashes >= 1 || software;
  const tier = lightest ? 'low' : (savedTier ?? guessTier(probe.renderer, matchMedia('(pointer: coarse)').matches));
  const note = crashes === 1 ? 'crashed-once' : null;

  let actions: IRaceActions | null = null;
  let ready = false;
  let percent = 0;
  let calmChosen = false;
  let loadFailed = false;

  const show = (...ids: string[]) => slot.replaceChildren(...ids.map((id) => template(id)?.cloneNode(true) ?? ''));
  // the page's layout follows: the poster path drops the dive and the debrief
  const toPoster = (id: string) => {
    root.dataset.mode = 'poster';
    show(id);
    if (hooks) hooks.mode = 'poster';
  };
  const showStart = () => {
    show(...(note ? [note] : []), 'start');
    const button = slot.querySelector<HTMLButtonElement>('[data-act="start"]');
    if (!button) return;
    button.disabled = !ready;
    button.textContent = ready ? text('start') : text('loading').replace('{percent}', String(percent));
  };

  const onLoadError = async () => {
    if (loadFailed) return;
    loadFailed = true;
    // a deploy deletes the old hashed files: when this entry file is gone as well, the page itself is out of date
    const current = await fetch(import.meta.url, { method: 'HEAD', cache: 'no-store' }).then(
      (response) => response.ok,
      () => true,
    );
    toPoster(current ? 'load-error' : 'stale');
  };
  window.addEventListener('vite:preloadError', () => void onLoadError());

  const load3d = async () => {
    root.dataset.mode = '3d';
    if (hooks) hooks.mode = 'loading';
    // reduced motion asks before the race moves, while it loads behind the notice; a page without the notice starts as usual
    if (matchMedia('(prefers-reduced-motion: reduce)').matches && prefs.calm() === null && !calmChosen && template('reduced')) show('reduced');
    else showStart();
    const module = await import('./app/mount').catch(() => null);
    if (!module) return onLoadError();
    const deps: IBoot = {
      root,
      stage,
      app,
      tier,
      floatBuffers: probe.floatBuffers,
      calibrate: !lightest && savedTier === null,
      progress(share) {
        const next = Math.round(share * 100);
        if (next === percent || ready) return;
        percent = next;
        if (slot.querySelector('[data-act="start"]')) showStart();
      },
      ready() {
        ready = true;
        if (slot.querySelector('[data-act="start"]')) showStart();
      },
      failed: () => toPoster('lost'),
    };
    try {
      actions = module.mount(deps);
    } catch {
      return toPoster('lost');
    }
    if (calmChosen) actions.setCalm(true);
  };

  slot.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('[data-act]') : null;
    const act = button?.dataset.act;
    if (act === 'start') actions?.start();
    else if (act === 'calm') {
      calmChosen = true;
      actions?.setCalm(true);
      showStart();
    } else if (act === 'load') {
      // remembered, so the software notice stays away on later visits
      prefs.setPoster(false);
      params.delete('poster');
      const query = params.toString();
      history.replaceState(history.state, '', `${location.pathname}${query ? `?${query}` : ''}${location.hash}`);
      void load3d();
    } else if (act === 'reload') location.reload();
  });

  // the chapters' and the footer's own buttons: Save as PDF, and Copy email with mailto as the fallback
  document.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('button[data-print], button[data-copy-email]') : null;
    if (!button) return;
    if (button.dataset.print !== undefined) {
      window.print();
      return;
    }
    const email = button.dataset.copyEmail ?? '';
    navigator.clipboard.writeText(email).then(
      () => {
        button.dataset.label ??= button.textContent ?? '';
        button.textContent = text('copied');
        setTimeout(() => (button.textContent = button.dataset.label ?? ''), 2000);
      },
      () => (location.href = `mailto:${email}`),
    );
  });

  if (!probe.ok && probe.reason === 'no-webgl2') return toPoster('no-webgl2');
  if (params.has('poster') || savedPoster === true) return toPoster('poster');
  if (crashes >= 2) return toPoster('crashed');
  if (software && !test && savedPoster !== false) return toPoster('software');
  return load3d();
};

void boot();
