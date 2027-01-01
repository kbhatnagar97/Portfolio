import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { openReport, REPORT } from '../../../../home/lib/report.js';
import { COPY, fill } from '../../content';
import type { IRaceActions, IUiSnapshot } from '../../contracts';
import type { IVenueInfo } from '../../venues';
import { Button } from './Button';
import { Choice } from './Choice';
import { ASSISTS, CAMERAS, QUALITIES } from './options';
import { Setup } from './Setup';
import { Switch } from './Switch';
import { useDialogFocus } from './useDialogFocus';

interface IMenuProps {
  readonly view: IUiSnapshot;
  readonly other: IVenueInfo;
  readonly actions: IRaceActions;
}

/** Clear my progress, asked twice: the question opens under the link and focus comes back to it. */
const ClearProgress = ({ actions }: { readonly actions: IRaceActions }) => {
  const [asking, setAsking] = useState(false);
  const link = useRef<HTMLButtonElement>(null);
  const close = () => {
    setAsking(false);
    link.current?.focus();
  };
  // the question is the topmost layer while open: Escape closes it before the menu
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !asking) return;
    event.preventDefault();
    close();
  };
  return (
    <div className='hud-pause__clear' onKeyDown={onKeyDown}>
      <Button ref={link} className='hud-link' aria-expanded={asking} onClick={() => setAsking(!asking)}>
        {COPY.pause.clear}
      </Button>
      {asking && (
        <div className='hud-pause__confirm'>
          <p>{COPY.pause.clearConfirm}</p>
          <div className='hud-actions'>
            <Button
              className='hud-button hud-button--warn'
              onClick={() => {
                actions.clearProgress();
                close();
              }}
            >
              {COPY.pause.clearYes}
            </Button>
            <Button onClick={close}>{COPY.pause.clearNo}</Button>
          </div>
        </div>
      )}
    </div>
  );
};

/** The menu itself; Escape here resumes, and its preventDefault keeps the key router from pausing again. */
const Menu = ({ view, other, actions, onResume }: IMenuProps & { readonly onResume: () => void }) => {
  const id = useId();
  const panel = useDialogFocus<HTMLElement>();
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault();
    onResume();
  };
  return (
    <section
      ref={panel}
      className='hud-panel hud-pause'
      role='dialog'
      aria-modal='true'
      aria-labelledby={`${id}title`}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      data-native-scroll
    >
      <h2 id={`${id}title`} className='hud-pause__title'>
        {COPY.pause.title}
      </h2>
      <div className='hud-actions'>
        <Button className='hud-button hud-button--go' onClick={onResume} data-autofocus>
          {COPY.pause.resume}
        </Button>
        <Button onClick={actions.restart}>{COPY.pause.again}</Button>
        <a className='hud-button' href={other.page.path} data-hud>
          {fill(COPY.pause.play, { venue: other.title })}
        </a>
      </div>
      <Choice legend={COPY.pause.driving} options={ASSISTS} value={view.assist} onChange={actions.setAssist} />
      <div className='hud-pause__next'>
        <p className='hud-choice__legend'>{COPY.pause.next}</p>
        <Setup view={view} actions={actions} driving={false} />
      </div>
      <div className='hud-pause__pair'>
        <Choice legend={COPY.pause.camera} options={CAMERAS} value={view.camera} onChange={actions.setCamera} />
        <Choice legend={COPY.pause.quality} options={QUALITIES} value={view.quality} onChange={actions.setQuality} />
      </div>
      <div className='hud-actions'>
        <Switch label={COPY.pause.sound} on={view.sound} onClick={() => actions.setSound(!view.sound)} />
        <Switch label={COPY.pause.calm} on={view.calm} onClick={() => actions.setCalm(!view.calm)} />
      </div>
      {view.device === 'desktop' && <p className='hud-note'>{COPY.pause.keys}</p>}
      <footer className='hud-pause__foot'>
        <ClearProgress actions={actions} />
        <Button className='hud-link hud-pause__report' onClick={openReport}>
          {REPORT}
        </Button>
        <a className='hud-link' href='/' data-hud>
          {COPY.pause.home}
        </a>
      </footer>
    </section>
  );
};

/**
 * The pause layer. Resume shows "Ready" for the game's 0.8 s beat before the race runs again; the game clears
 * pauseReason for that beat, and the visitor's own Resume shows it at once.
 */
export const PauseMenu = ({ view, other, actions }: IMenuProps) => {
  const [resuming, setResuming] = useState(false);
  // a resume the race refused, with the 3D view still lost, brings the menu back
  useEffect(() => {
    if (!resuming) return;
    const timer = window.setTimeout(() => setResuming(false), 2000);
    return () => clearTimeout(timer);
  }, [resuming]);
  if (resuming || view.pauseReason === null) {
    return (
      <p className='hud-ready' role='status'>
        {COPY.hud.ready}
      </p>
    );
  }
  return (
    <Menu
      view={view}
      other={other}
      actions={actions}
      onResume={() => {
        setResuming(true);
        actions.resume();
      }}
    />
  );
};
