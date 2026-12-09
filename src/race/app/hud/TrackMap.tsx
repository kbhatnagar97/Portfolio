import { useMemo } from 'react';
import type { IMinimapData } from '../../contracts';
import { COPY } from './copy';

type TMarkKind = IMinimapData['marks'][number]['kind'];

const KINDS: readonly { readonly kind: TMarkKind; readonly label: string }[] = [
  { kind: 'overtake', label: COPY.debrief.legendOvertake },
  { kind: 'lost', label: COPY.debrief.legendLost },
  { kind: 'bump', label: COPY.debrief.legendBump },
];

const at = (n: number) => n.toFixed(4);

/** The closed centreline through the unit box, one point per 20 m. */
const trackPath = (points: Float32Array) => {
  let d = '';
  for (let i = 0; i + 1 < points.length; i += 2) d += `${i ? 'L' : 'M'}${at(points[i])} ${at(points[i + 1])}`;
  return d && `${d}Z`;
};

/** The circuit, north up, with this race's passes, places lost and contacts, and a legend that counts them. */
export const TrackMap = ({ map }: { readonly map: IMinimapData }) => {
  const track = useMemo(() => trackPath(map.points), [map.points]);
  const start = map.points.length > 1 ? `M${at(map.points[0])} ${at(map.points[1])}h0` : '';
  return (
    <div className='hud-map'>
      <svg viewBox='0 0 1 1' aria-hidden='true'>
        <path className='hud-map__track' d={track} />
        <path className='hud-map__start' d={start} />
        {KINDS.map(({ kind }) => (
          <path
            key={kind}
            className='hud-map__mark'
            data-kind={kind}
            d={map.marks
              .filter((mark) => mark.kind === kind)
              .map((mark) => `M${at(mark.x)} ${at(mark.y)}h0`)
              .join('')}
          />
        ))}
      </svg>
      <ul className='hud-map__legend'>
        {KINDS.map(({ kind, label }) => (
          <li key={kind} data-kind={kind}>
            {label} <b>{map.marks.filter((mark) => mark.kind === kind).length}</b>
          </li>
        ))}
      </ul>
    </div>
  );
};
