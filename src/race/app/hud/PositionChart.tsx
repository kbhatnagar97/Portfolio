import { COPY } from './copy';

interface IPositionChartProps {
  readonly positions: readonly number[]; // every 100 m of race distance
  readonly field: number;
  readonly sectors: readonly { readonly at01: number; readonly name: string }[]; // where each sector starts, as a share of the race
  readonly label: string;
}

/** Dots as zero length strokes: with round caps and a non scaling stroke they stay round in a stretched chart. */
const dots = (positions: readonly number[], test: (now: number, before: number) => boolean) =>
  positions.map((place, i) => (i > 0 && test(place, positions[i - 1]) ? `M${i} ${place - 1}h0` : '')).join('');

/** The player's place through the race as a step line, top is P1, with a dot where a place was won or lost. */
export const PositionChart = ({ positions, field, sectors, label }: IPositionChartProps) => {
  const w = Math.max(1, positions.length - 1);
  const h = Math.max(1, field - 1);
  const line = positions.map((place, i) => (i === 0 ? `M0 ${place - 1}` : `H${i}V${place - 1}`)).join('');
  return (
    <figure className='hud-chart' role='img' aria-label={label}>
      <p className='hud-chart__y'>
        <span>P1</span>
        <span>P{field}</span>
      </p>
      <div className='hud-chart__plot'>
        <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio='none'>
          <path className='hud-chart__grid' d={`M0 0H${w}M0 ${h}H${w}`} />
          <path className='hud-chart__grid' d={sectors.map(({ at01 }) => (at01 > 0 ? `M${at01 * w} 0V${h}` : '')).join('')} />
          <path className='hud-chart__line' d={line} />
          <path className='hud-chart__gain' d={dots(positions, (now, before) => now < before)} />
          <path className='hud-chart__loss' d={dots(positions, (now, before) => now > before)} />
        </svg>
        {sectors.map(({ at01, name }) => (
          <span key={name} className='hud-chart__sector' style={{ left: `${at01 * 100}%` }}>
            {name}
          </span>
        ))}
      </div>
      <p className='hud-chart__x'>
        <span>{COPY.debrief.start}</span>
        <span>{COPY.debrief.finish}</span>
      </p>
    </figure>
  );
};
