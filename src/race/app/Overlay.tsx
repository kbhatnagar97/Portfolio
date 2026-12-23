import { createPortal } from 'react-dom';
import type { IOverlayProps as IStoreProps, TPhase } from '../contracts';
import { VENUES } from '../venues';
import './hud.scss';
import { Chrome, SoundButton } from './hud/Chrome';
import { CornerCue } from './hud/CornerCue';
import { Finish } from './hud/Finish';
import { Lights } from './hud/Lights';
import type { ITrackMap } from './hud/map';
import { Notice } from './hud/Notice';
import { PauseMenu } from './hud/PauseMenu';
import { Popup } from './hud/Popup';
import { Setup } from './hud/Setup';
import { Speed } from './hud/Speed';
import { Standing } from './hud/Standing';
import { TouchPad } from './hud/TouchPad';
import { TrackMap } from './hud/TrackMap';
import { useStore } from './hud/useStore';

export interface IOverlayProps extends IStoreProps {
  readonly map: ITrackMap;
  readonly setup: Element | null; // on the page's own game card: the next race's choices
}

const ON_TRACK: ReadonlySet<TPhase> = new Set(['grid', 'lights', 'running', 'paused']);
const DRIVING: ReadonlySet<TPhase> = new Set(['grid', 'lights', 'running']);

/**
 * The overlay over the race, mounted into #race-app. It reads the two stores and writes none. Racing it shows the
 * standing, the speed and the map at the edges and one moment at a time in the middle; the flag swaps all of it for
 * the celebration and then the result.
 */
export default function Overlay({ hud, ui, actions, map, setup }: IOverlayProps) {
  const view = useStore(ui);
  const { phase, notice } = view;
  const live = notice === 'lost' || notice === 'slow' ? notice : null;
  const other = VENUES[view.venue === 'monaco' ? 'vegas' : 'monaco'];
  return (
    <div className='hud' data-phase={phase} data-camera={view.camera} data-calm={view.calm || view.reducedMotion || undefined}>
      {setup && phase === 'intro' && createPortal(<Setup view={view} actions={actions} />, setup)}
      {ON_TRACK.has(phase) && (
        <>
          <Standing hud={hud} />
          <div className='hud-side'>
            {DRIVING.has(phase) && <Chrome sound={view.sound} actions={actions} />}
            <TrackMap hud={hud} map={map} />
          </div>
          <Speed hud={hud} />
          <div className='hud-middle'>
            {phase === 'lights' && <Lights lit={view.lights} />}
            {phase === 'running' && <Popup message={view.message} launch={view.launch} />}
            {phase === 'running' && <CornerCue hud={hud} />}
          </div>
          {(phase === 'lights' || phase === 'running') && view.hint && <p className='hud-hint'>{view.hint}</p>}
          {DRIVING.has(phase) && view.device === 'touch' && <TouchPad hud={hud} actions={actions} />}
        </>
      )}
      {(phase === 'finish' || phase === 'summary') && (
        <>
          <Finish hud={hud} view={view} other={other} actions={actions} />
          <div className='hud-side'>
            <SoundButton sound={view.sound} actions={actions} />
          </div>
        </>
      )}
      {phase === 'paused' && !live && <PauseMenu view={view} other={other} actions={actions} />}
      {live && <Notice notice={live} actions={actions} />}
      <p className='hud-sr' aria-live='polite'>
        {view.announce}
      </p>
    </div>
  );
}
