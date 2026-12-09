// gdd 9.7: each chip row of the prerendered dossier says whether the visitor's laps collected it. The spans stay empty
// and hidden until a lap finished or a chip was collected, so a visitor who never drives sees no state at all.
import copy from './copy.json';

/** set: chip ids collected on any lap, or null while nothing was driven (the spans hide again after a clear). */
export const markDossier = (set: ReadonlySet<string> | null) => {
  for (const row of document.querySelectorAll<HTMLElement>('.dossier [data-chip]')) {
    const collected = set !== null && set.has(row.dataset.chip ?? '');
    row.toggleAttribute('data-collected', collected);
    const state = row.querySelector<HTMLElement>(':scope > [data-state]');
    if (!state) continue;
    state.hidden = set === null;
    state.textContent = set === null ? '' : collected ? copy.dossier.collected : copy.dossier.notCollected;
  }
};
