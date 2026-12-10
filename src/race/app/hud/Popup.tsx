import type { IMessage } from '../../contracts';

// 'Overtake +150': the words, then the points in gold
const POINTS = /^(.*?)\s(\+[\d,]+)$/;

/**
 * Top centre: the latest moment as a pop up that springs in and fades within a second. A new id remounts it, so a
 * quick run of moments replays the animation each time; the launch line shows the same way after lights out.
 */
export const Popup = ({ message, launch }: { readonly message: IMessage | null; readonly launch: string | null }) => {
  if (message) {
    const split = POINTS.exec(message.text);
    return (
      <p key={message.id} className='hud-pop' data-kind={message.kind}>
        {split ? (
          <>
            {split[1]} <b>{split[2]}</b>
          </>
        ) : (
          message.text
        )}
      </p>
    );
  }
  return launch ? (
    <p key={launch} className='hud-pop' data-kind='info'>
      {launch}
    </p>
  ) : null;
};
