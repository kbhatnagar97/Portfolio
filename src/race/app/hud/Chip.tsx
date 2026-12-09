import { css, inkOn } from './format';

interface IChipProps {
  readonly number: number;
  readonly colour: number;
  readonly ghost?: boolean; // an outline only, for a chapter not reached yet
}

/** A car's number on its livery colour, as the tower, the chapter card and the debrief show it; 0 shows the colour alone. */
export const Chip = ({ number, colour, ghost = false }: IChipProps) => (
  <span
    className={ghost ? 'hud-chip hud-chip--ghost' : 'hud-chip'}
    style={ghost ? undefined : { background: css(colour), color: inkOn(colour) }}
  >
    {number > 0 ? number : ''}
  </span>
);
