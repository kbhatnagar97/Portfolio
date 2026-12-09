import { useEffect, useId, useRef } from 'react';
import type { IBoardRow, IBoardView, IRaceActions, TBoardScope } from '../../contracts';
import { Button } from './Button';
import { COPY, fill } from './copy';
import { points } from './format';

const SCOPES: readonly { readonly scope: TBoardScope; readonly label: string }[] = [
  { scope: 'week', label: COPY.board.week },
  { scope: 'all', label: COPY.board.all },
];

interface IRowsProps {
  readonly caption: string;
  readonly name: string; // the second column: a driver on the board, the race day for this device's races
  readonly tag: string; // the flag on the marked row: you on the board, this race among the device's
  readonly rows: readonly IBoardRow[];
  readonly me?: IBoardRow | null; // your best row when it sits outside the top 20
}

const Rows = ({ caption, name, tag, rows, me = null }: IRowsProps) => (
  <table className='hud-table'>
    <caption className='hud-sr'>{caption}</caption>
    <thead>
      <tr>
        <th scope='col'>{COPY.board.rank}</th>
        <th scope='col'>{name}</th>
        <th scope='col'>{COPY.board.points}</th>
        <th scope='col'>{COPY.board.time}</th>
        <th scope='col'>{COPY.board.finish}</th>
      </tr>
    </thead>
    <tbody>
      {[...rows, ...(me ? [me] : [])].map((row, index) => (
        <tr key={index} data-you={row.you || undefined} data-me={row === me || undefined}>
          <td>{row.rank}</td>
          <td>
            {row.name}
            {row.you && <span className='hud-tag hud-tag--accent'>{tag}</span>}
          </td>
          <td>{points(row.points)}</td>
          <td>{row.time}</td>
          <td>P{row.position}</td>
        </tr>
      ))}
    </tbody>
  </table>
);

/** The board client draws its Google button into this slot; the slot exists only while it is on screen. */
const SignIn = ({ actions }: { readonly actions: IRaceActions }) => {
  const slot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    actions.mountSignIn(slot.current);
    return () => actions.mountSignIn(null);
  }, [actions]);
  return (
    <div className='hud-board__signin'>
      <p>{COPY.board.signIn}</p>
      <div ref={slot} className='hud-board__button' />
    </div>
  );
};

const Account = ({ name, actions }: { readonly name: string; readonly actions: IRaceActions }) => {
  const id = useId();
  return (
    <div className='hud-board__account'>
      <p>{fill(COPY.board.signedIn, { name })}</p>
      <form
        className='hud-board__rename'
        onSubmit={(event) => {
          event.preventDefault();
          const value = new FormData(event.currentTarget).get('name');
          if (typeof value === 'string') actions.rename(value.trim());
        }}
      >
        <label htmlFor={`${id}name`}>{COPY.board.rename}</label>
        <div className='hud-actions'>
          <input
            key={name}
            id={`${id}name`}
            name='name'
            defaultValue={name}
            required
            minLength={3}
            maxLength={20}
            pattern='[A-Za-z0-9 ]{3,20}'
            autoComplete='nickname'
            aria-describedby={`${id}hint`}
          />
          <button type='submit' className='hud-button' data-hud>
            {COPY.board.save}
          </button>
        </div>
        <p id={`${id}hint`} className='hud-note'>
          {COPY.board.renameHint}
        </p>
      </form>
      <Button className='hud-link' onClick={actions.signOut}>
        {COPY.board.signOut}
      </Button>
    </div>
  );
};

/**
 * The board under the debrief. Off until the server is configured: then only this device's races and one quiet line.
 * Signed out it offers the sign in slot; signed in it shows the display name, which can be changed.
 */
export const Board = ({ board, actions }: { readonly board: IBoardView; readonly actions: IRaceActions }) => {
  const id = useId();
  const { status, scope } = board;
  const scopeLabel = SCOPES.find((entry) => entry.scope === scope)?.label ?? '';
  const listed = (status === 'ready' || status === 'signed-out') && (board.rows.length > 0 || board.me !== null);
  return (
    <section className='hud-tile hud-board' aria-labelledby={`${id}title`}>
      <div className='hud-board__head'>
        <h3 id={`${id}title`} className='hud-tile__title'>
          {COPY.board.title}
        </h3>
        {status !== 'off' && (
          <div className='hud-board__tabs' role='group' aria-labelledby={`${id}title`}>
            {SCOPES.map((entry) => (
              <Button key={entry.scope} className='hud-tab' aria-pressed={entry.scope === scope} onClick={() => actions.setBoardScope(entry.scope)}>
                {entry.label}
              </Button>
            ))}
          </div>
        )}
      </div>
      {status === 'off' && <p className='hud-note'>{COPY.board.off}</p>}
      {status === 'loading' && (
        <p className='hud-note' role='status'>
          {COPY.board.loading}
        </p>
      )}
      {status === 'error' && <p className='hud-note'>{COPY.board.error}</p>}
      {listed && <Rows caption={scopeLabel} name={COPY.board.name} tag={COPY.board.you} rows={board.rows} me={board.me} />}
      {status === 'signed-out' && <SignIn actions={actions} />}
      {status === 'ready' && board.account && <Account name={board.account} actions={actions} />}
      {board.note && (
        <p className='hud-note' role='status'>
          {board.note}
        </p>
      )}
      <h4 className='hud-board__local'>{COPY.board.local}</h4>
      {board.local.length > 0 ? (
        <Rows caption={COPY.board.local} name={COPY.board.day} tag={COPY.board.latest} rows={board.local} />
      ) : (
        <p className='hud-note'>{COPY.board.empty}</p>
      )}
    </section>
  );
};
