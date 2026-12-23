import { COPY } from '../../content';
import type { TAssistMode, TCameraMode, TQuality } from '../../contracts';
import type { IChoiceOption } from './Choice';

export const ASSISTS: readonly IChoiceOption<TAssistMode>[] = (['assisted', 'pro', 'real'] as const).map((value) => ({
  value,
  label: COPY.assist[value].name,
  note: COPY.assist[value].note,
}));

export const CAMERAS: readonly IChoiceOption<TCameraMode>[] = (['chase', 'tcam', 'cockpit'] as const).map((value) => ({
  value,
  label: COPY.pause.cameras[value],
}));

export const QUALITIES: readonly IChoiceOption<TQuality>[] = (['auto', 'high', 'medium', 'low'] as const).map((value) => ({
  value,
  label: COPY.pause.qualities[value],
}));
