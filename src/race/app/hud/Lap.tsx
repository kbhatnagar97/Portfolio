import { COPY, fill } from '../../content';
import type { IHudSnapshot, IStore } from '../../contracts';
import { useStoreValue } from './useStore';

const clock = (ms: number) => {
  const tenths = Math.floor(ms / 100);
  return `${Math.floor(tenths / 600)}:${String(Math.floor(tenths / 10) % 60).padStart(2, '0')}.${tenths % 10}`;
};

/** Under the standing: the lap of the race, and alone against the clock its time and the gap to the ghost. */
export const Lap = ({ hud }: { readonly hud: IStore<IHudSnapshot> }) => {
  const alone = useStoreValue(hud, (s) => s.mode === 'collect');
  const lap = useStoreValue(hud, (s) => s.lap);
  const laps = useStoreValue(hud, (s) => s.laps);
  const lapMs = useStoreValue(hud, (s) => (s.mode === 'collect' ? s.lapMs : 0));
  const delta = useStoreValue(hud, (s) => (s.mode === 'collect' ? s.delta : null));
  if (laps === 1 && !alone) return null;
  return (
    <p className='hud-lap'>
      {laps > 1 && (
        <span className='hud-lap__n'>
          {fill(COPY.hud.lap, { n: lap })}
          <span aria-hidden='true'>/{laps}</span>
        </span>
      )}
      {alone && <b>{clock(lapMs)}</b>}
      {delta !== null && (
        <span className='hud-lap__delta' data-up={delta <= 0 || undefined}>
          {delta <= 0 ? '\u2212' : '+'}
          {Math.abs(delta).toFixed(2)}
        </span>
      )}
    </p>
  );
};
