import { memo, useMemo } from 'react';
import type { IMinimapData } from '../../contracts';

interface IMinimapProps {
  readonly map: IMinimapData;
  readonly pips: string;
  readonly progress: number;
  readonly ghost: number | null;
  readonly sector: number;
  /** The three sector states joined with commas, so equal states republished at 10 Hz keep the memo. */
  readonly states: string;
}

const SIZE = 100; // the unit box of IMinimapData drawn in a 100 by 100 view box

/** The path through points from..to, wrapping past the last point to the first. */
const pathOf = (points: Float32Array, from: number, to: number) => {
  const count = points.length / 2;
  let d = '';
  for (let i = from; i <= to; i++) {
    const k = (i % count) * 2;
    d += `${i === from ? 'M' : 'L'}${(points[k] * SIZE).toFixed(2)} ${(points[k + 1] * SIZE).toFixed(2)}`;
  }
  return d;
};

/** Where a share of the lap sits on the outline, as a CSS translate in view box units. */
const placeAt = (points: Float32Array, progress: number) => {
  const count = points.length / 2;
  const f = (((progress % 1) + 1) % 1) * count;
  const i = Math.floor(f) % count;
  const j = (i + 1) % count;
  const t = f - Math.floor(f);
  const x = (points[i * 2] + (points[j * 2] - points[i * 2]) * t) * SIZE;
  const y = (points[i * 2 + 1] + (points[j * 2 + 1] - points[i * 2 + 1]) * t) * SIZE;
  return { transform: `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)` };
};

const Track = memo(({ map, states, sector }: { map: IMinimapData; states: string; sector: number }) => {
  const paths = useMemo(() => {
    const count = map.points.length / 2;
    const [a, b, c] = map.sectorStarts;
    return [pathOf(map.points, a, b), pathOf(map.points, b, c), pathOf(map.points, c, count + a)];
  }, [map]);
  const state = states.split(',');
  return (
    <g>
      <path className='hud-map__base' d={paths.join('')} />
      {paths.map((d, i) => (
        <path key={i} className='hud-map__sector' d={d} data-state={state[i]} data-current={i === sector || undefined} />
      ))}
    </g>
  );
});

const Chips = memo(({ map, pips }: { map: IMinimapData; pips: string }) => (
  <g>
    {map.chips.map((chip) => (
      <circle
        key={chip.index}
        className='hud-map__chip'
        data-state={pips[chip.index] ?? 'o'}
        data-gold={chip.gold || undefined}
        cx={chip.x * SIZE}
        cy={chip.y * SIZE}
        r={1.3}
      />
    ))}
  </g>
));

/** North up outline with the sector states, the chips and both cars; decorative, the timer carries the facts. */
export const Minimap = ({ map, pips, progress, ghost, sector, states }: IMinimapProps) => (
  <svg className='hud-map__svg' viewBox={`0 0 ${SIZE} ${SIZE}`} fill='none' strokeLinecap='round' strokeLinejoin='round' aria-hidden='true'>
    <Track map={map} states={states} sector={sector} />
    <Chips map={map} pips={pips} />
    {ghost !== null && <circle className='hud-map__ghost' r={1.5} style={placeAt(map.points, ghost)} />}
    <circle className='hud-map__car' r={2.1} style={placeAt(map.points, progress)} />
  </svg>
);
