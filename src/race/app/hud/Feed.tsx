import { useMemo } from 'react';
import type { IRadioCard, ISectorCard, IToast, TSectorState } from '../../contracts';
import { COPY } from './copy';
import { usePresence } from './usePresence';

const NONE: readonly never[] = [];
const LETTERS: Partial<Record<TSectorState, string>> = { purple: 'P', green: 'G', yellow: 'Y' };
// the radio card slides out in 200 ms (gdd 11.3); toasts and the sector card fade as fast
const EXIT_MS = 200;

/** Up to two toasts, oldest on top, first in first out; the game holds the queue and each toast's minimum time. */
export const Toasts = ({ toasts }: { toasts: readonly IToast[] }) => {
  const visible = useMemo(() => toasts.slice(0, 2), [toasts]);
  const shown = usePresence(visible, EXIT_MS);
  return (
    <ol className='hud-toasts'>
      {shown.map(({ item, leaving }) => (
        <li key={item.id} className='hud-toast' data-kind={item.kind} data-leaving={leaving || undefined}>
          {item.fresh && <span className='hud-toast__new'>{COPY.toast.fresh}</span>}
          <span className='hud-toast__text'>{item.text}</span>
        </li>
      ))}
    </ol>
  );
};

/** A gold chip's line from Kshitij, the first time it enters the set; no links while driving (gdd 9.5). */
export const RadioCard = ({ card }: { card: IRadioCard | null }) => {
  const cards = useMemo(() => (card ? [card] : NONE), [card]);
  return usePresence(cards, EXIT_MS).map(({ item, leaving }) => (
    <aside key={item.id} className='hud-radio hud-panel' data-leaving={leaving || undefined}>
      <p className='hud-radio__head'>
        {/* a still voice level, so nothing moves in the corner of the eye while driving */}
        <svg width='14' height='12' viewBox='0 0 14 12' stroke='currentColor' strokeWidth={2} aria-hidden='true'>
          <path d='M1 4v4M5 1v10M9 3v6M13 5v2' />
        </svg>
        {item.header}
      </p>
      <p className='hud-radio__title'>{item.title}</p>
      <p className='hud-radio__line'>{item.line}</p>
      {item.label && <p className='hud-radio__label'>{item.label}</p>}
      <p className='hud-radio__foot'>{item.footer}</p>
    </aside>
  ));
};

/** The sector result for 2.5 s after the line: colour, letter, split, chips and badges. */
export const SectorCard = ({ card }: { card: ISectorCard | null }) => {
  const cards = useMemo(() => (card ? [card] : NONE), [card]);
  return usePresence(cards, EXIT_MS).map(({ item, leaving }) => (
    <aside key={item.id} className='hud-sector hud-panel' data-state={item.state} data-leaving={leaving || undefined}>
      <b className='hud-sector__letter' aria-hidden='true'>
        {LETTERS[item.state]}
      </b>
      <p className='hud-sector__title'>{item.title}</p>
      <p className='hud-sector__split'>{item.split}</p>
      <p className='hud-sector__count'>{item.count}</p>
      {item.badges.length > 0 && (
        <ul className='hud-sector__badges'>
          {item.badges.map((badge) => (
            <li key={badge}>{badge}</li>
          ))}
        </ul>
      )}
    </aside>
  ));
};
