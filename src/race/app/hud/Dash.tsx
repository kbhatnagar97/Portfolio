import { memo, type CSSProperties, type ReactNode } from 'react';
import type { IHudSnapshot, IRaceActions, IStore, IUiSnapshot, TGhostChoice, TSectorState } from '../../contracts';
import { Button } from './Button';
import { COPY, OWNER_LAP, fill } from './copy';
import { delta, lapClock, points, split } from './format';
import { Minimap } from './Minimap';
import { useStore } from './useStore';

const LETTERS: Partial<Record<TSectorState, string>> = { purple: 'P', green: 'G', yellow: 'Y' };
const GHOST_NAMES: Readonly<Record<TGhostChoice, string | null>> = {
  off: null,
  best: COPY.hud.ghostBest,
  owner: OWNER_LAP ? COPY.hud.ghostOwner : COPY.hud.ghostReference,
};
// gdd 11.3: LED k lights when the rpm reaches 0.82 + (k - 1) x 0.16 / 14
const LED_THRESHOLDS = Array.from({ length: 15 }, (_, i) => 0.82 + (i * 0.16) / 14);
const TRAIL_PIPS = Array.from({ length: 8 }, (_, i) => i);

/** Lap timer with the sector boxes; from lap 2 the delta to the ghost and its name. */
const Timer = ({ data, lap, ghost }: { data: IHudSnapshot; lap: number; ghost: TGhostChoice }) => {
  const rival = GHOST_NAMES[ghost];
  return (
    <section className='hud-timer hud-panel' aria-hidden='true'>
      <p className='hud-timer__lap'>
        {fill(COPY.hud.lap, { n: lap })}
        {/* in the label line, so the panel keeps its height and the phone's second row stays clear */}
        {data.medalTarget && <span className='hud-timer__target'>{data.medalTarget}</span>}
        {data.deltaMs !== null && rival && <span>{rival}</span>}
      </p>
      <p className='hud-timer__row'>
        <span className='hud-timer__clock'>{lapClock(data.lapMs)}</span>
        {data.deltaMs !== null && (
          <span className='hud-timer__delta' data-state={data.deltaState}>
            {delta(data.deltaMs)}
          </span>
        )}
      </p>
      <ol className='hud-timer__sectors'>
        {data.sectorStates.map((state, i) => {
          const ms = data.sectorMs[i];
          return (
            <li key={i} className='hud-timer__sector' data-state={state}>
              <b>{LETTERS[state] ?? i + 1}</b>
              {ms !== null && <span>{split(ms)}</span>}
            </li>
          );
        })}
      </ol>
    </section>
  );
};

/** The set, chip by chip in lap order: three sector bars of pips, gold chips in gold. Phones draw each bar as a fill. */
const Pips = memo(({ pips, totals, gold }: { pips: string; totals: string; gold: readonly boolean[] }) => {
  const sizes = totals.split(',').map(Number);
  return (
    <div className='hud-pips' aria-hidden='true'>
      {sizes.map((size, sector) => {
        const from = sizes.slice(0, sector).reduce((sum, n) => sum + n, 0);
        const states = pips.slice(from, from + size);
        const lap = states.replace(/[os]/g, '').length;
        const set = states.replace(/o/g, '').length;
        const fills = { '--lap': lap / size, '--set': set / size } as CSSProperties;
        return (
          <ol key={sector} className='hud-pips__bar' style={fills}>
            {Array.from(states, (state, i) => (
              <li key={i} data-state={state} data-gold={gold[from + i] || undefined} />
            ))}
          </ol>
        );
      })}
    </div>
  );
});

/** Tool sparks of the trail the car is in; the meter fills instead of a toast per tool (gdd 9.5). */
const Trail = memo(({ short, got }: { short: string; got: number }) => (
  <p className='hud-trail'>
    <span className='hud-trail__label'>{fill(COPY.hud.trail, { short })}</span>
    <span className='hud-trail__pips' aria-hidden='true'>
      {TRAIL_PIPS.map((i) => (
        <i key={i} data-got={i < got || undefined} />
      ))}
    </span>
  </p>
));

/** The chips counter (gdd 11.3): lap 1 counts this lap, from lap 2 it leads with the set; gold once the set is full. */
export const ChipsPanel = ({ hud, lap, gold }: { hud: IStore<IHudSnapshot>; lap: number; gold: readonly boolean[] }) => {
  const data = useStore(hud);
  const lap2 = lap >= 2;
  const values = { got: data.chips, total: data.chipsTotal, set: data.set, new: data.newThisLap };
  return (
    <section className='hud-chips hud-panel' data-full={data.setFull || undefined}>
      <p className='hud-chips__count'>
        <span className='hud-chips__long'>{fill(lap2 ? COPY.hud.set : COPY.hud.chips, values)}</span>
        <span className='hud-chips__short' aria-hidden='true'>
          {lap2 ? fill(COPY.hud.setShort, values) : `${data.chips}/${data.chipsTotal}`}
        </span>
      </p>
      <Pips pips={data.pips} totals={data.sectorTotals.join()} gold={gold} />
      {data.trail && <Trail short={data.trail} got={data.trailGot} />}
    </section>
  );
};

/** The rev strip: lit by the loop through --rpm and --blink on [data-gauges], so it never renders again. */
const Revs = memo(() => (
  <div className='hud-revs' aria-hidden='true'>
    {LED_THRESHOLDS.map((threshold, i) => (
      <i key={i} style={{ '--t': threshold } as CSSProperties} />
    ))}
  </div>
));

const Gauges = memo(({ speedKmh, gear, launch }: { speedKmh: number; gear: number; launch: boolean }) => (
  <div className='hud-gauges' data-gauges data-launch={launch || undefined} aria-hidden='true'>
    <Revs />
    <p className='hud-gauges__read'>
      <span className='hud-gauges__speed'>{speedKmh}</span>
      <span className='hud-gauges__unit'>{COPY.hud.kmh}</span>
      <span className='hud-gauges__gear'>{gear === 0 ? COPY.hud.neutral : gear}</span>
    </p>
  </div>
));

const Score = ({ data, chain }: { data: IHudSnapshot; chain: boolean }) => (
  <section className='hud-score hud-panel' aria-hidden='true'>
    <p className='hud-score__label'>{COPY.hud.score}</p>
    <p className='hud-score__value'>{points(data.score)}</p>
    {chain && (
      <p className='hud-score__chain'>
        <span className='hud-score__multiplier' data-hot={data.multiplier >= 2 || undefined}>
          ×{data.multiplier}
        </span>
        <span className='hud-score__bar' style={{ '--chain': data.chain01 } as CSSProperties} />
      </p>
    )}
    {chain && data.pending > 0 && <p className='hud-score__pending'>{fill(COPY.hud.pending, { points: points(data.pending) })}</p>}
  </section>
);

const Icon = ({ children }: { children: ReactNode }) => (
  <svg
    className='hud-chrome__icon'
    viewBox='0 0 24 24'
    fill='none'
    stroke='currentColor'
    strokeWidth={1.75}
    strokeLinecap='round'
    strokeLinejoin='round'
    aria-hidden='true'
  >
    {children}
  </svg>
);

/** Pause, Dossier and Sound, always within reach (gdd 11.2); phones show them as icons with hidden labels. */
const Chrome = ({ view, actions }: { view: IUiSnapshot; actions: IRaceActions }) => (
  <div className='hud-chrome'>
    <Button onClick={actions.pause}>
      <Icon>
        <path d='M9 6v12M15 6v12' />
      </Icon>
      <span className='hud-chrome__label'>{COPY.hud.pause}</span>
    </Button>
    <Button onClick={actions.openDossier}>
      <Icon>
        <path d='M7 4h7l4 4v12H7zM14 4v4h4M10 12h5M10 16h5' />
      </Icon>
      <span className='hud-chrome__label'>{COPY.hud.dossier}</span>
    </Button>
    <Button onClick={() => actions.setSound(!view.sound)} refocus>
      <Icon>
        <path d='M4 10v4h3l5 4V6L7 10z' />
        {view.sound ? <path d='M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11' /> : <path d='M16 10l4 4M20 10l-4 4' />}
      </Icon>
      <span className='hud-chrome__label'>{view.sound ? COPY.sound.on : COPY.sound.off}</span>
    </Button>
  </div>
);

/**
 * The racing HUD of gdd 11.2 around the chips counter: timer, minimap with the Next caption, speed with the rev strip
 * and score, plus the always present buttons. The hud store re-renders it at the game's 10 Hz at most.
 */
export const Dash = ({ hud, view, actions }: { hud: IStore<IHudSnapshot>; view: IUiSnapshot; actions: IRaceActions }) => {
  const data = useStore(hud);
  const starting = view.phase === 'grid' || view.phase === 'lights';
  return (
    <>
      <Timer data={data} lap={Math.max(1, view.lap)} ghost={view.ghost} />
      <section className='hud-map hud-panel'>
        {view.map && (
          <Minimap
            map={view.map}
            pips={data.pips}
            progress={data.progress}
            ghost={data.ghostProgress}
            sector={data.sector}
            states={data.sectorStates.join()}
          />
        )}
        {data.next && <p className='hud-map__next'>{fill(COPY.hud.next, { board: data.next })}</p>}
      </section>
      <div className='hud-speed'>
        <Gauges speedKmh={data.speedKmh} gear={data.gear} launch={starting} />
        <p className='hud-tags'>
          {data.pushing && <span>{COPY.hud.pushing}</span>}
          {view.autodrive && <span>{COPY.hud.autodrive}</span>}
          {view.calm && <span>{COPY.hud.calm}</span>}
        </p>
      </div>
      <Score data={data} chain={view.assist !== 'cruise' && !view.autodrive} />
      <Chrome view={view} actions={actions} />
    </>
  );
};
