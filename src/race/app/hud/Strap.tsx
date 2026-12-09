import type { IHudSnapshot, IMessage, IStore } from '../../contracts';
import { COPY, fill } from './copy';
import { raceClock } from './format';
import { useStore } from './useStore';

/** The one message slot, top centre: the latest message, else the launch line for 2 s after lights out. */
export const Strap = ({ message, launch }: { readonly message: IMessage | null; readonly launch: string | null }) => {
  if (message) {
    return (
      <p key={message.id} className='hud-strap hud-box' data-kind={message.kind}>
        {message.text}
      </p>
    );
  }
  return launch ? <p className='hud-strap hud-box'>{launch}</p> : null;
};

/** The same slot at the finish: the place and the exact race time while the celebration plays. */
export const FinishStrap = ({ hud }: { readonly hud: IStore<IHudSnapshot> }) => {
  const { position, fieldSize, raceMs } = useStore(hud);
  return (
    <p className='hud-strap hud-box' data-kind='finish'>
      {fill(COPY.hud.finish, { position, field: fieldSize, time: raceClock(raceMs, true) })}
    </p>
  );
};
