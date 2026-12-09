import type { IRaceActions, IUiSnapshot, TAssistMode, TCameraMode, TGhostChoice, TQuality } from '../../contracts';
import type { IChoiceOption } from './Choice';
import { COPY, OWNER_LAP } from './copy';

/** Driving help as the visitor sees it: the three assists, plus Autodrive, which is a separate switch in the game. */
export type TDriveHelp = TAssistMode | 'autodrive';

const help = (value: TDriveHelp): IChoiceOption<TDriveHelp> => ({ value, label: COPY.assist[value].name, note: COPY.assist[value].note });

const ASSISTS = (['cruise', 'assisted', 'pro'] as const).map(help);
const WITH_AUTODRIVE = [...ASSISTS, help('autodrive')];

/** Autodrive is always in the pause menu, and on the start card when the visitor asked for less motion (gdd 10.4). */
export const driveHelpOptions = (autodrive: boolean): readonly IChoiceOption<TDriveHelp>[] => (autodrive ? WITH_AUTODRIVE : ASSISTS);

export const driveHelpOf = (view: IUiSnapshot): TDriveHelp => (view.autodrive ? 'autodrive' : view.assist);

export const setDriveHelp = (actions: IRaceActions, view: IUiSnapshot, value: TDriveHelp) => {
  if (value === 'autodrive') return actions.setAutodrive(true);
  if (view.autodrive) actions.setAutodrive(false);
  actions.setAssist(value);
};

export const CAMERAS: readonly IChoiceOption<TCameraMode>[] = (['chase', 'tcam', 'cockpit'] as const).map((value) => ({
  value,
  label: COPY.pause.cameras[value],
}));

const GHOST_LABELS: Readonly<Record<TGhostChoice, string>> = {
  off: COPY.pause.ghosts.off,
  best: COPY.pause.ghosts.best,
  owner: OWNER_LAP ? COPY.pause.ghosts.owner : COPY.pause.ghosts.reference,
};

/** The owner's or the reference ghost is offered after the first finish. */
export const ghostOptions = (ownerReady: boolean): readonly IChoiceOption<TGhostChoice>[] =>
  (ownerReady ? (['off', 'best', 'owner'] as const) : (['off', 'best'] as const)).map((value) => ({ value, label: GHOST_LABELS[value] }));

export const QUALITIES: readonly IChoiceOption<TQuality>[] = (['auto', 'high', 'medium', 'low'] as const).map((value) => ({
  value,
  label: COPY.pause.qualities[value],
}));
