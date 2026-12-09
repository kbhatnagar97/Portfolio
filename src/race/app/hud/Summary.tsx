import { memo, useEffect, useId, useState, type CSSProperties } from 'react';
import type { IHudSnapshot, IRaceActions, IStore, ISummaryItem, ISummaryView, TCelebration } from '../../contracts';
import { Button } from './Button';
import { COPY, OWNER_LAP } from './copy';
import { points } from './format';
import { useDialogFocus } from './useDialogFocus';
import { useStoreValue } from './useStore';

const COPIED_MS = 2000;
const DIGITS = '0123456789';
// each reel holds the digits twice and stops in the second turn, so even a 0 spins a full turn while the score counts up
const REEL = DIGITS.repeat(2);
// gdd 8.4: the k-th chip new to the set lands 60 ms after the one before, all of them inside 600 ms
const SET_STAGGER_MS = 60;
const SET_SPREAD_MS = 600;

interface ISummaryProps {
  readonly summary: ISummaryView;
  readonly celebration: TCelebration;
  readonly hud: IStore<IHudSnapshot>;
  readonly gold: readonly boolean[];
  readonly ownerReady: boolean;
  /** Back from the finale: Drive another lap takes focus instead of See the full set (gdd 7.3). */
  readonly afterFinale: boolean;
  readonly actions: IRaceActions;
}

/** The score as rolling digits, the broadcast count up of gdd 8.4; the number itself is plain text for readers. */
const ScoreRoll = ({ value }: { value: number }) => {
  const text = points(value);
  return (
    <span className='hud-roll'>
      <span className='hud-sr'>{text}</span>
      <span className='hud-roll__digits' aria-hidden='true'>
        {Array.from(text, (char, i) =>
          DIGITS.includes(char) ? (
            <span key={i} className='hud-roll__digit'>
              <span style={{ '--d': 10 + Number(char) } as CSSProperties}>{REEL}</span>
            </span>
          ) : (
            <span key={i}>{char}</span>
          ),
        )}
      </span>
    </span>
  );
};

/** The whole set in lap order, by sector; chips new to the set this lap land one by one at the end of the reveal. */
const SetStrip = memo(({ pips, totals, gold }: { pips: string; totals: string; gold: readonly boolean[] }) => {
  const sizes = totals.split(',').map(Number);
  const fresh = Array.from(pips).filter((state) => state === 'n').length;
  const step = Math.min(SET_STAGGER_MS, SET_SPREAD_MS / Math.max(1, fresh));
  let landed = 0;
  return (
    <div className='hud-set hud-beat' style={{ '--step': step } as CSSProperties} aria-hidden='true'>
      {sizes.map((size, sector) => {
        const from = sizes.slice(0, sector).reduce((sum, n) => sum + n, 0);
        return (
          <ol key={sector}>
            {Array.from(pips.slice(from, from + size), (state, i) => (
              <li
                key={i}
                data-state={state}
                data-gold={gold[from + i] || undefined}
                style={state === 'n' ? ({ '--n': landed++ } as CSSProperties) : undefined}
              />
            ))}
          </ol>
        );
      })}
    </div>
  );
});

const Item = ({ item, mark }: { item: ISummaryItem; mark: boolean }) => (
  <li className='hud-item'>
    <a className='hud-item__link' href={item.href} data-hud>
      <span className='hud-item__title'>{item.title}</span>
      <span className='hud-item__tag'>{item.tag}</span>
    </a>
    {mark && !item.inSet && <span className='hud-item__mark'>{COPY.summary.notInSet}</span>}
    <p className='hud-item__line'>{item.line}</p>
    {item.label && <p className='hud-item__label'>{item.label}</p>}
  </li>
);

/** "Copy result", then "Copied" for 2 s (gdd 8.5). */
const CopyResult = ({ actions }: { actions: IRaceActions }) => {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <Button
      className='hud-button hud-button--quiet'
      onClick={() => {
        actions.copyResult();
        setCopied(true);
      }}
    >
      <span aria-live='polite'>{copied ? COPY.summary.copied : COPY.summary.copyResult}</span>
    </Button>
  );
};

// the intro's mailto link carries the address, so the overlay bundle holds none
const emailHref = () => document.querySelector<HTMLAnchorElement>('a.race-intro__email')?.href ?? null;

/**
 * The lap summary (gdd 8.5), revealed by ui.celebration (gdd 8.4): during the finish its parts arrive on the
 * celebration's beats, and at the end state it turns interactive with focus on the first offered action. The action
 * row stays stuck to the bottom of the panel while the lists scroll.
 */
export const Summary = ({ summary, celebration, hud, gold, ownerReady, afterFinale, actions }: ISummaryProps) => {
  const id = useId();
  const stage = celebration === 'full' || celebration === 'short' ? celebration : 'done';
  const interactive = stage === 'done';
  const panel = useDialogFocus<HTMLElement>(interactive);
  const pips = useStoreValue(hud, (data) => data.pips);
  const totals = useStoreValue(hud, (data) => data.sectorTotals.join());
  const [email] = useState(emailHref);
  const offerFinale = summary.fullSet && !afterFinale;
  return (
    <>
      {stage === 'full' && <i className='hud-sweep' aria-hidden='true' />}
      <section
        ref={panel}
        className='hud-summary hud-card'
        data-celebration={stage}
        data-medal={summary.medal}
        role='dialog'
        aria-labelledby={`${id}title`}
        tabIndex={-1}
        data-native-scroll
      >
        <header className='hud-summary__head'>
          <h2 id={`${id}title`} className='hud-summary__title hud-beat'>
            {summary.title}
          </h2>
          <p className='hud-summary__time hud-beat'>{summary.lapTime}</p>
          <div className='hud-summary__marks'>
            {summary.medalText && (
              <p className='hud-summary__medal' data-medal={summary.medal}>
                {summary.medalText}
              </p>
            )}
            {summary.isBest && <p className='hud-summary__best hud-beat' data-new>{COPY.summary.newBest}</p>}
            {!summary.isBest && summary.bestTime && (
              <p className='hud-summary__best hud-beat'>
                {COPY.summary.bestLap} <span>{summary.bestTime}</span>
              </p>
            )}
          </div>
          {summary.beaten && <p className='hud-summary__beaten hud-beat'>{summary.beaten}</p>}
        </header>
        <ol className='hud-summary__sectors'>
          {summary.sectors.map((tile, i) => (
            <li
              key={tile.name}
              className='hud-tile hud-beat'
              data-state={tile.state}
              style={{ '--i': i } as CSSProperties}
            >
              <span className='hud-tile__name'>{tile.name}</span>
              <span className='hud-tile__split'>
                {tile.letter && <b>{tile.letter}</b>}
                {tile.split}
              </span>
              <span className='hud-tile__chips'>{tile.chips}</span>
              {tile.clean && <span className='hud-tile__clean'>{COPY.sectorCard.clean}</span>}
            </li>
          ))}
        </ol>
        <ul className='hud-summary__lines hud-beat'>
          {summary.lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <SetStrip pips={pips} totals={totals} gold={gold} />
        {summary.nextGoal && <p className='hud-summary__goal hud-beat'>{summary.nextGoal}</p>}
        {summary.assistHint && (
          <p className='hud-summary__assist hud-beat'>
            {summary.assistHint.text}{' '}
            <Button className='hud-link' onClick={() => summary.assistHint && actions.setAssist(summary.assistHint.mode)}>
              {summary.assistHint.button}
            </Button>
          </p>
        )}
        <div className='hud-summary__score hud-beat'>
          <p className='hud-summary__label'>{COPY.summary.score}</p>
          <ScoreRoll value={summary.score} />
          <p className='hud-summary__note'>{summary.scoreNote}</p>
        </div>
        <div className='hud-summary__actions hud-beat' inert={!interactive}>
          {offerFinale && (
            <Button className='hud-button hud-button--gold' onClick={actions.showFinale} data-autofocus>
              {COPY.summary.fullSet}
            </Button>
          )}
          {email && (
            <a className='hud-button' href={email} data-hud>
              {COPY.summary.email}
            </a>
          )}
          <Button onClick={actions.openDossier}>{COPY.summary.dossier}</Button>
          <Button className='hud-button hud-button--go' onClick={actions.restart} data-autofocus={offerFinale ? undefined : true}>
            {COPY.summary.again}
          </Button>
          {ownerReady && (
            <Button
              onClick={() => {
                actions.setGhost('owner');
                actions.restart();
              }}
            >
              {OWNER_LAP ? COPY.summary.raceOwner : COPY.summary.raceReference}
            </Button>
          )}
          <CopyResult actions={actions} />
          <a className='hud-button hud-button--quiet' href='/' data-hud>
            {COPY.summary.home}
          </a>
        </div>
        {summary.missed.length > 0 && (
          <section className='hud-summary__list hud-beat' aria-labelledby={`${id}missed`} data-native-scroll>
            <h3 id={`${id}missed`}>{COPY.summary.missedTitle}</h3>
            <p className='hud-summary__hint'>{COPY.summary.missedNote}</p>
            <ul>
              {summary.missed.map((item) => (
                <Item key={item.title} item={item} mark />
              ))}
            </ul>
          </section>
        )}
        {summary.log.length > 0 && (
          <section className='hud-summary__list hud-beat' aria-labelledby={`${id}log`} data-native-scroll>
            <h3 id={`${id}log`}>{COPY.summary.logTitle}</h3>
            <ul>
              {summary.log.map((item) => (
                <Item key={item.title} item={item} mark={false} />
              ))}
            </ul>
          </section>
        )}
        {summary.devOwnerLap && (
          <Button className='hud-link' onClick={() => summary.devOwnerLap && void navigator.clipboard.writeText(summary.devOwnerLap)}>
            {COPY.summary.devCopy}
          </Button>
        )}
        <footer className='hud-summary__foot hud-beat'>
          <p>{COPY.footer.fanMade}</p>
          <p>{COPY.footer.employer}</p>
        </footer>
      </section>
    </>
  );
};
