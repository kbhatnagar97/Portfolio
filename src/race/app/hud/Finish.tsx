import { useEffect, useId, useRef, useState } from 'react';
import { COPY, fill } from '../../content';
import type { IFinishView, IHudSnapshot, IRaceActions, IStore, IUiSnapshot } from '../../contracts';
import { GAME_COPY } from '../../game/copy';
import { VENUES, type IVenueInfo } from '../../venues';
import { medalFor, type TMedal } from '../../game/medal';
import { Button } from './Button';
import { points, tokensLabel } from './format';
import { Setup } from './Setup';
import { drawShareCard } from './shareCard';
import { useStoreValue } from './useStore';

const ICON = { viewBox: '0 0 24 24', width: 22, height: 22, fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;

const ICONS = {
  overtake: <path d='M4 17l6-5-6-5M12 17l6-5-6-5' />,
  token: <path d='M12 3l7 9-7 9-7-9z' />,
  combo: <path d='M13 3L5 14h6l-1 7 8-11h-6z' />,
  lap: <path d='M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 13V9M10 2h4' />,
  speed: <path d='M4.5 17a8.5 8.5 0 1 1 15 0M12 13l4-5' />,
};

interface IStatProps {
  readonly icon: keyof typeof ICONS;
  readonly value: string;
  readonly label: string;
  readonly medal?: TMedal | null; // tints the tile in the medal its number earned
}

const Stat = ({ icon, value, label, medal }: IStatProps) => (
  <li className='hud-stat' data-medal={medal}>
    <svg {...ICON}>{ICONS[icon]}</svg>
    <b>{value}</b>
    <span>{label}</span>
  </li>
);

/** The flag drops: the place or the points, big over the fireworks, while the finish shot plays. */
const Banner = ({ hud }: { readonly hud: IStore<IHudSnapshot> }) => {
  const raced = useStoreValue(hud, (s) => s.mode === 'compete' && s.fieldSize > 1);
  const position = useStoreValue(hud, (s) => s.position);
  const score = useStoreValue(hud, (s) => s.points);
  const title = !raced ? GAME_COPY.points(score) : position === 1 ? GAME_COPY.won : `P${position}`;
  return (
    <div className='hud-banner' data-gold={!raced || position === 1 || undefined} role='status'>
      <i className='hud-flag' aria-hidden='true' />
      <p className='hud-banner__title'>{title}</p>
    </div>
  );
};

/** After the celebration: the result in a handful of numbers and the three ways on, Race again first. */
const Result = ({ view, result, other, actions }: { readonly view: IUiSnapshot; readonly result: IFinishView; readonly other: IVenueInfo; readonly actions: IRaceActions }) => {
  const id = useId();
  const again = useRef<HTMLButtonElement>(null);
  const [copied, setCopied] = useState(false);
  const raced = result.mode === 'compete' && result.fieldSize > 1;
  const gained = raced && result.gained > 0 ? (result.gained === 1 ? COPY.finish.gainedOne : fill(COPY.finish.gained, { n: result.gained })) : null;
  const best = result.best && !result.autodrive;
  const fastest = result.lapRecord && !result.autodrive && !(best && result.laps === 1);
  const medal = medalFor(result.collected, result.tokens);
  // alone the tokens are the result, so the medal sits under the headline; in a field the place is the headline and
  // the medal stays with the tokens, where it can never contradict a win or a loss
  const underTitle = raced ? null : medal;
  const onTokens = raced ? medal : null;
  const card = useRef<File | null>(null);
  useEffect(() => again.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    let current = true;
    void drawShareCard(result).then((png) => {
      if (current && png) card.current = new File([png], `race-${result.venue}.png`, { type: 'image/png' });
    });
    return () => {
      current = false;
    };
  }, [result]);
  // the card where the share sheet takes files (phones), the line with the link where it takes text, else the clipboard
  const share = () => {
    const files = card.current ? [card.current] : [];
    if (files.length && navigator.canShare?.({ files })) {
      navigator.share({ files, text: result.share }).catch(() => {});
      return;
    }
    if (navigator.share) {
      navigator.share({ text: result.share }).catch(() => {});
      return;
    }
    actions.copyResult();
    setCopied(true);
  };
  return (
    <section className='hud-result' data-gold={!raced || result.position === 1 || undefined} aria-labelledby={id}>
      <i className='hud-flag' aria-hidden='true' />
      <p className='hud-result__venue'>{VENUES[result.venue].title}</p>
      <h2 id={id} className='hud-result__title' data-long={result.title.length > 6 || undefined}>
        {result.title}
      </h2>
      {(underTitle || gained || best || fastest) && (
        <p className='hud-result__tags'>
          {underTitle && (
            <span className='is-medal' data-medal={underTitle}>
              {COPY.finish.medals[underTitle]}
            </span>
          )}
          {gained && <span>{gained}</span>}
          {best && <span className='is-best'>{COPY.finish.best}</span>}
          {fastest && <span className='is-best'>{COPY.finish.lapRecord}</span>}
        </p>
      )}
      <dl className='hud-result__main'>
        <div>
          <dt>{COPY.finish.time}</dt>
          <dd>{result.raceTime}</dd>
        </div>
        {raced && (
          <div>
            <dt>{COPY.finish.points}</dt>
            <dd>{points(result.points)}</dd>
          </div>
        )}
      </dl>
      <ul className='hud-result__stats'>
        {raced && <Stat icon='overtake' value={String(result.overtakes)} label={COPY.finish.overtakes} />}
        <Stat icon='token' value={`${result.collected}/${result.tokens}`} label={tokensLabel(onTokens)} medal={onTokens} />
        {result.laps > 1 && <Stat icon='lap' value={result.bestLap} label={COPY.finish.bestLap} />}
        {(result.laps === 1 || !raced) && <Stat icon='combo' value={fill(COPY.hud.combo, { n: result.bestCombo })} label={COPY.finish.combo} />}
        {!raced && result.laps === 1 && <Stat icon='speed' value={String(result.topKmh)} label={COPY.finish.top} />}
      </ul>
      <Setup view={view} actions={actions} />
      <div className='hud-result__actions'>
        <Button ref={again} className='hud-button hud-button--go' onClick={actions.restart}>
          {COPY.finish.again}
        </Button>
        <a className='hud-button' href={other.page.path} data-hud>
          {fill(COPY.finish.play, { venue: other.title })}
        </a>
        <Button onClick={() => actions.setReplay(true)}>{COPY.replay.watch}</Button>
        <Button onClick={share} aria-live='polite'>
          {copied ? COPY.finish.copied : COPY.finish.share}
        </Button>
        <a className='hud-button' href='/race/' data-hud>
          {COPY.finish.back}
        </a>
      </div>
    </section>
  );
};

/** Over a replay: what the picture is, and the way back to the result. */
const Replay = ({ actions }: { readonly actions: IRaceActions }) => {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => close.current?.focus({ preventScroll: true }), []);
  return (
    <>
      <p className='hud-replay'>{COPY.replay.label}</p>
      <Button
        ref={close}
        className='hud-button hud-replay__close'
        onClick={() => actions.setReplay(false)}
        onKeyDown={(event) => event.key === 'Escape' && actions.setReplay(false)}
      >
        {COPY.replay.close}
      </Button>
    </>
  );
};

interface IFinishProps {
  readonly hud: IStore<IHudSnapshot>;
  readonly view: IUiSnapshot;
  readonly other: IVenueInfo;
  readonly actions: IRaceActions;
}

/** Every finish is celebrated: the banner during the finish timeline, then the result once the game fills it. */
export const Finish = ({ hud, view, other, actions }: IFinishProps) => {
  const result = view.phase === 'summary' ? view.result : null;
  if (!result) return <Banner hud={hud} />;
  if (view.replay) return <Replay actions={actions} />;
  return <Result key={result.id} view={view} result={result} other={other} actions={actions} />;
};
