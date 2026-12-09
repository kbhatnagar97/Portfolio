import type { IOverlayProps, TPhase } from '../contracts';
import './hud.scss';
import { BoostButton } from './hud/BoostButton';
import { ChapterCard } from './hud/ChapterCard';
import { Chrome } from './hud/Chrome';
import { Cluster } from './hud/Cluster';
import { DebriefPortal } from './hud/Debrief';
import { Lights } from './hud/Lights';
import { Notice } from './hud/Notice';
import { PauseMenu } from './hud/PauseMenu';
import { StartCard } from './hud/StartCard';
import { FinishStrap, Strap } from './hud/Strap';
import { Tower } from './hud/Tower';
import { useStore } from './hud/useStore';

const ON_TRACK: ReadonlySet<TPhase> = new Set(['grid', 'lights', 'running', 'paused', 'finish']);
const DRIVING: ReadonlySet<TPhase> = new Set(['grid', 'lights', 'running']);

/**
 * The overlay over the race, mounted into #race-app, and the debrief it portals into the page below. It reads the two
 * stores and writes none. Racing it shows three steady boxes (tower, cluster, the two buttons) and one transient at a
 * time per place; pause hides the transients.
 */
export default function Overlay({ hud, ui, actions }: IOverlayProps) {
  const view = useStore(ui);
  const { phase, notice } = view;
  // in the dossier the page has scrolled away from the paused race, so the overlay stands back
  const away = phase === 'intro' || (phase === 'paused' && view.pauseReason === 'dossier');
  const onTrack = ON_TRACK.has(phase) && !away;
  const live = notice === 'lost' || notice === 'slow' ? notice : null;
  const racing = phase === 'running' || phase === 'finish';

  return (
    <div className='hud' data-phase={phase} data-calm={view.calm || view.reducedMotion || undefined}>
      {onTrack && (
        <div className='hud-stack'>
          <Tower hud={hud} exact={phase === 'finish'} />
          <div className='hud-feed'>
            {phase === 'grid' && !live && <StartCard view={view} actions={actions} />}
            {phase === 'lights' && <Lights lit={view.lights} />}
            {phase === 'running' && <Strap message={view.message} launch={view.launch} />}
            {phase === 'finish' && <FinishStrap hud={hud} />}
            {racing && view.chapter && <ChapterCard card={view.chapter} actions={actions} />}
            {(phase === 'lights' || phase === 'running') && view.hint && <p className='hud-hint hud-box'>{view.hint}</p>}
          </div>
        </div>
      )}
      {onTrack && DRIVING.has(phase) && <Chrome sound={view.sound} actions={actions} />}
      {onTrack && <Cluster hud={hud} autodrive={view.autodrive} />}
      {onTrack && DRIVING.has(phase) && view.device === 'touch' && <BoostButton hud={hud} actions={actions} />}
      {phase === 'paused' && !away && !live && <PauseMenu view={view} actions={actions} />}
      {live && !away && <Notice notice={live} actions={actions} />}
      {view.debrief && <DebriefPortal view={view.debrief} board={view.board} calm={view.calm || view.reducedMotion} actions={actions} />}
      <p className='hud-sr' aria-live='polite'>
        {view.announce}
      </p>
    </div>
  );
}
