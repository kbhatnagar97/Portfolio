import type { IHudSnapshot, IStore, ITowerRow } from '../../contracts';
import { Chip } from './Chip';
import { COPY, fill } from './copy';
import { points, raceClock } from './format';
import { useStore } from './useStore';

/** The car ahead or behind; without one the row stays, quiet, so the box keeps its height. */
const Row = ({ row, empty = '' }: { readonly row: ITowerRow | null; readonly empty?: string }) =>
  row ? (
    <p className='hud-tower__row'>
      <Chip number={row.number} colour={row.colour} />
      <span className='hud-tower__name'>
        <b className='hud-code'>{row.code}</b> {row.short}
      </span>
      <span className='hud-tower__gap'>{row.gap}</span>
    </p>
  ) : (
    <p className='hud-tower__row hud-tower__row--empty' aria-hidden={empty ? undefined : true}>
      {empty}
    </p>
  );

/** The timing tower, top left: place, race time, the cars either side, race progress and points. */
export const Tower = ({ hud, exact }: { readonly hud: IStore<IHudSnapshot>; readonly exact: boolean }) => {
  const { position, fieldSize, raceMs, ahead, behind, progress, points: score } = useStore(hud);
  return (
    <div className='hud-tower hud-box'>
      <p className='hud-tower__head'>
        <span className='hud-tower__place'>
          P{position}
          <small>/{fieldSize}</small>
        </span>
        <span className='hud-tower__time'>{raceClock(raceMs, exact)}</span>
      </p>
      <Row row={ahead} empty={position === 1 ? COPY.hud.leading : ''} />
      <Row row={behind} />
      <div className='hud-tower__progress' role='progressbar' aria-label={COPY.hud.progress} aria-valuenow={Math.round(progress * 100)}>
        <i style={{ transform: `scaleX(${progress})` }} />
      </div>
      <p className='hud-tower__points'>{fill(COPY.hud.points, { points: points(score) })}</p>
    </div>
  );
};
