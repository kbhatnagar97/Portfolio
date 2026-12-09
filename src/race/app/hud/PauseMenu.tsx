import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { IRaceActions, IUiSnapshot } from '../../contracts';
import { Button } from './Button';
import { Choice } from './Choice';
import { COPY } from './copy';
import { CAMERAS, driveHelpOf, driveHelpOptions, ghostOptions, QUALITIES, setDriveHelp } from './options';
import { SoundSwitch, Switch } from './SoundSwitch';
import { useDialogFocus } from './useDialogFocus';

/** Clear my progress, asked twice: the question opens under the link and focus comes back to it. */
const ClearProgress = ({ actions }: { actions: IRaceActions }) => {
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
      )}
    </div>
  );
};

/** The menu itself; Escape here resumes, and its preventDefault keeps the key router from pausing again. */
const Menu = ({ view, actions, onResume }: { view: IUiSnapshot; actions: IRaceActions; onResume: () => void }) => {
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
      className='hud-pause hud-card'
      role='dialog'
      aria-modal='true'
      aria-labelledby={`${id}title`}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      data-native-scroll
    >
      <h2 id={`${id}title`} className='hud-card__title'>
        {COPY.pause.title}
      </h2>
      <div className='hud-pause__actions'>
        <Button className='hud-button hud-button--go' onClick={onResume} data-autofocus>
          {COPY.pause.resume}
        </Button>
        <Button onClick={actions.restart}>{COPY.pause.restart}</Button>
        <Button onClick={actions.openDossier}>{COPY.pause.dossier}</Button>
      </div>
      <div className='hud-pause__settings'>
        <Choice
          legend={COPY.pause.assist}
          options={driveHelpOptions(true)}
          value={driveHelpOf(view)}
          onChange={(value) => setDriveHelp(actions, view, value)}
        />
        <Choice legend={COPY.pause.camera} options={CAMERAS} value={view.camera} onChange={actions.setCamera} />
        <Choice legend={COPY.pause.ghost} options={ghostOptions(view.ghostOwnerReady)} value={view.ghost} onChange={actions.setGhost} />
        <Choice legend={COPY.pause.quality} options={QUALITIES} value={view.quality} onChange={actions.setQuality} />
        <div className='hud-pause__switches'>
          <Switch label={COPY.pause.calm} on={view.calm} onClick={() => actions.setCalm(!view.calm)} />
          <SoundSwitch on={view.sound} actions={actions} />
        </div>
      </div>
      <section className='hud-pause__keys' aria-labelledby={`${id}keys`}>
        <h3 id={`${id}keys`}>{COPY.controls.title}</h3>
        <ul>
          {(view.device === 'touch' ? COPY.controls.touch : [...COPY.controls.desktop, COPY.controls.keysMore]).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </section>
      <footer className='hud-pause__foot'>
        <ClearProgress actions={actions} />
        <a className='hud-link' href='/' data-hud>
          {COPY.pause.home}
        </a>
      </footer>
    </section>
  );
};

/**
 * The pause layer (gdd 10.2, S6). Resume shows "Ready" for the game's 0.8 s beat before the lap runs again; the game
 * clears pauseReason for that beat, and the visitor's own Resume shows it at once.
 */
export const PauseMenu = ({ view, actions }: { view: IUiSnapshot; actions: IRaceActions }) => {
  const [resuming, setResuming] = useState(false);
  // a resume the lap refused, with the 3D view still lost, brings the menu back
  useEffect(() => {
    if (!resuming) return;
    const timer = window.setTimeout(() => setResuming(false), 2000);
    return () => clearTimeout(timer);
  }, [resuming]);
  if (resuming || view.pauseReason === null) {
    return (
      <p className='hud-ready' role='status'>
        {COPY.pause.ready}
      </p>
    );
  }
  return (
    <Menu
      view={view}
      actions={actions}
      onResume={() => {
        setResuming(true);
        actions.resume();
      }}
    />
  );
};
