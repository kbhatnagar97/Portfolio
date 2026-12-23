import type { CSSProperties } from 'react';
import { brand } from '../../brands';
import { COPY, fill } from '../../content';
import type { IHudSnapshot, IStore } from '../../contracts';
import { points } from './format';
import { Lap } from './Lap';
import { useStoreValue } from './useStore';

const F1 = brand('f1');

/** Top left: the place in a field or the tokens when alone, then the points (after the tokens, in a field) with the
 * combo and its draining chain. */
export const Standing = ({ hud }: { readonly hud: IStore<IHudSnapshot> }) => {
  const raced = useStoreValue(hud, (s) => s.mode === 'compete' && s.fieldSize > 1);
  const position = useStoreValue(hud, (s) => s.position);
  const fieldSize = useStoreValue(hud, (s) => s.fieldSize);
  const collected = useStoreValue(hud, (s) => s.collected);
  const tokens = useStoreValue(hud, (s) => s.tokens);
  const score = useStoreValue(hud, (s) => s.points);
  const combo = useStoreValue(hud, (s) => s.combo);
  const chain = useStoreValue(hud, (s) => s.comboLeft01);
  // a new key replays the bump animation each time the number changes
  return (
    <div className='hud-standing'>
      {raced ? (
        <p className='hud-place'>
          <span aria-hidden='true'>
            <img className='hud-place__f1' src={F1.url} alt='' width={32} height={8} />
            <b key={position}>P{position}</b>
            <span>/{fieldSize}</span>
          </span>
          <span className='hud-sr'>{fill(COPY.hud.place, { n: position, field: fieldSize })}</span>
        </p>
      ) : (
        <p className='hud-place hud-place--tokens'>
          <span aria-hidden='true'>
            <i className='hud-token' />
            <b key={collected}>{collected}</b>
            <span>/{tokens}</span>
          </span>
          <span className='hud-sr'>{fill(COPY.hud.tokens, { n: collected, total: tokens })}</span>
        </p>
      )}
      <p className='hud-points'>
        {raced && (
          <span className='hud-tally'>
            <span aria-hidden='true'>
              <i className='hud-token' />
              {collected}
              <span>/{tokens}</span>
            </span>
            <span className='hud-sr'>{fill(COPY.hud.tokens, { n: collected, total: tokens })}</span>
          </span>
        )}
        <b key={score}>{points(score)}</b>
        <span>{COPY.hud.points}</span>
        {combo > 1 && (
          <span className='hud-combo' style={{ '--chain': chain } as CSSProperties}>
            {fill(COPY.hud.combo, { n: combo })}
          </span>
        )}
      </p>
      <Lap hud={hud} />
    </div>
  );
};
