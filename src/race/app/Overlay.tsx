import { useMemo, useState } from 'react';
import type { IMinimapData, IOverlayProps, TPhase } from '../contracts';
import './hud.scss';
import { ChipsPanel, Dash } from './hud/Dash';
import { RadioCard, SectorCard, Toasts } from './hud/Feed';
import { Finale } from './hud/Finale';
import { Lights } from './hud/Lights';
import { Notice } from './hud/Notice';
import { PauseMenu } from './hud/PauseMenu';
import { StartCard } from './hud/StartCard';
import { Summary } from './hud/Summary';
import { useStore } from './hud/useStore';

const ON_TRACK: readonly TPhase[] = ['grid', 'lights', 'running', 'paused'];

/** Which chips are gold, by chip index; the pips, the set strip and the finale tiles colour them. */
const goldOf = (map: IMinimapData | null): readonly boolean[] => {
  const gold: boolean[] = [];
  for (const chip of map?.chips ?? []) gold[chip.index] = chip.gold;
  return gold;
};

/**
 * The overlay over the lap (gdd 10 and 11), mounted into #race-app. It reads the two stores and writes none: the
 * layer on screen follows ui.phase and ui.celebration; focus, and which summary has shown its finale, are its own.
 */
export default function Overlay({ hud, ui, actions }: IOverlayProps) {
  const view = useStore(ui);
  const { phase, notice, summary, celebration } = view;
  const gold = useMemo(() => goldOf(view.map), [view.map]);
  // back from its finale, a summary focuses Drive another lap instead of See the full set (gdd 7.3)
  const [finaleShownFor, setFinaleShownFor] = useState<number | null>(null);
  if (phase === 'finale' && summary && finaleShownFor !== summary.id) setFinaleShownFor(summary.id);

  // in the dossier the page shows the first screen again over the paused lap, so the overlay stands back
  const away = phase === 'intro' || (phase === 'paused' && view.pauseReason === 'dossier');
  const onTrack = ON_TRACK.includes(phase) && !away;
  const live = notice === 'lost' || notice === 'slow' ? notice : null;
  const playing = celebration === 'full' || celebration === 'short';
  // the summary waits for the finish timeline to name its celebration, so it never flashes its end state first
  const finished = phase === 'summary' || (phase === 'finish' && celebration !== 'none');
  const showSummary = finished ? summary : null;
  const showFinale = phase === 'finale' ? view.finale : null;

  return (
    <div className='hud' data-phase={phase} data-away={away || undefined} data-calm={view.calm || view.reducedMotion || undefined}>
      {onTrack && <Dash hud={hud} view={view} actions={actions} />}
      {onTrack && (
        <div className='hud-top'>
          {phase === 'lights' ? <Lights lit={view.lights} /> : <ChipsPanel hud={hud} lap={view.lap} gold={gold} />}
          <div className='hud-feed'>
            {view.launch && <p className='hud-launch'>{view.launch}</p>}
            <Toasts toasts={view.toasts} />
          </div>
        </div>
      )}
      {onTrack && <RadioCard card={view.radio} />}
      {onTrack && <SectorCard card={view.sectorCard} />}
      {onTrack && phase !== 'grid' && view.hint && <p className='hud-hint'>{view.hint}</p>}
      {phase === 'grid' && !live && <StartCard view={view} actions={actions} />}
      {phase === 'paused' && !away && !live && <PauseMenu view={view} actions={actions} />}
      {showSummary && (
        <Summary
          summary={showSummary}
          celebration={celebration}
          hud={hud}
          gold={gold}
          ownerReady={view.ghostOwnerReady}
          afterFinale={finaleShownFor === showSummary.id}
          actions={actions}
        />
      )}
      {showFinale && <Finale finale={showFinale} gold={gold} ended={!playing} actions={actions} />}
      {live && !away && <Notice notice={live} actions={actions} />}
      <p className='hud-sr' aria-live='polite'>
        {view.announce}
      </p>
    </div>
  );
}
