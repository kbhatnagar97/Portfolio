import './race.scss';
import type { IBoot } from './app/mount';
import type { IRaceActions, TRaceTestHooks } from './contracts';
import { prefs } from './prefs';
import { guessTier, probeWebgl2 } from './probe';
// static: the engine reads restStats from here too, so a dynamic import would cost every 3D visit a request (gdd 18)
import { installTestHooks } from './testing';
import { getVenue, pageVenue } from './venues';

// Boot for a game page: probe the device, then keep the poster with a notice or load the 3D race behind the start
// screen. It imports no content: every string it shows comes from a <template id="race-tpl-*"> prerendered into the page.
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
  const venue = pageVenue();
  // the page's own game card holds the Start slot; the other card links to the other game
  const card = document.querySelector<HTMLElement>(`[data-venue-card="${venue}"]`);
  const slot = card?.querySelector<HTMLElement>('[data-start-slot]');
  if (!root || !app || !card || !slot) return;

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
  let loadFailed = false;

  const show = (...ids: string[]) => slot.replaceChildren(...ids.map((id) => template(id)?.cloneNode(true) ?? ''));
  const toPoster = (id: string) => {
    root.dataset.mode = 'poster';
    show(id);
    if (hooks) hooks.mode = 'poster';
  };
  /** The Start button's label and fill: the share loaded, then Start once the race can run. */
  const paintStart = () => {
    const button = slot.querySelector<HTMLButtonElement>('[data-act="start"]');
    const label = button?.querySelector('[data-label]');
    if (!button || !label) return;
    button.disabled = !ready;
    button.style.setProperty('--load', `${ready ? 100 : percent}%`);
    label.textContent = ready ? text('start-label') : text('loading').replace('{percent}', String(percent));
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
    show(...(note ? [note] : []), 'start');
    paintStart();
    // the overlay and the venue's track and world load side by side
    const loaded = await Promise.all([import('./app/mount'), getVenue(venue)]).catch(() => null);
    if (!loaded) return onLoadError();
    const [module, parts] = loaded;
    const deps: IBoot = {
      root,
      stage,
      app,
      venue: parts,
      tier,
      floatBuffers: probe.floatBuffers,
      calibrate: !lightest && savedTier === null,
      progress(share) {
        const next = Math.round(share * 100);
        if (next === percent || ready) return;
        percent = next;
        paintStart();
      },
      ready() {
        ready = true;
        paintStart();
      },
      failed: () => toPoster('lost'),
    };
    try {
      actions = module.mount(deps);
    } catch {
      toPoster('lost');
    }
  };

  // a tap anywhere on the page's own card starts the race once it can run; its buttons and links keep their own job
  card.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const act = target?.closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'start' || (!act && ready && !target?.closest('a, [data-setup]'))) actions?.start();
    else if (act === 'load') {
      // remembered, so the software notice stays away on later visits
      prefs.setPoster(false);
      params.delete('poster');
      const query = params.toString();
      history.replaceState(history.state, '', `${location.pathname}${query ? `?${query}` : ''}${location.hash}`);
      void load3d();
    } else if (act === 'reload') location.reload();
  });

  if (!probe.ok && probe.reason === 'no-webgl2') return toPoster('no-webgl2');
  if (params.has('poster') || savedPoster === true) return toPoster('poster');
  if (crashes >= 2) return toPoster('crashed');
  if (software && !test && savedPoster !== false) return toPoster('software');
  return load3d();
};

void boot();
