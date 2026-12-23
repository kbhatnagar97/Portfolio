import { COPY, fill } from '../../content';
import type { IRaceActions, IUiSnapshot, TAssistMode, TLaps, TWeather } from '../../contracts';
import { ASSISTS } from './options';

interface IPickProps<T extends string | number> {
  readonly label: string;
  readonly value: T;
  readonly options: readonly { readonly value: T; readonly label: string }[];
  readonly onPick: (value: T) => void;
}

/** One choice as the device's own picker: a phone shows its wheel, a desktop its menu. */
const Pick = <T extends string | number>({ label, value, options, onPick }: IPickProps<T>) => (
  <label className='hud-pick' data-hud>
    <span className='hud-sr'>{label}</span>
    <select
      value={value}
      onChange={(event) => {
        const picked = options.find((option) => String(option.value) === event.target.value);
        if (picked) onPick(picked.value);
      }}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
    <svg viewBox='0 0 12 12' width={12} height={12} fill='none' stroke='currentColor' strokeWidth={2} aria-hidden>
      <path d='M2.5 4.5L6 8l3.5-3.5' strokeLinecap='round' strokeLinejoin='round' />
    </svg>
  </label>
);

const LAPS: readonly TLaps[] = [1, 3, 5];
const WEATHERS: readonly TWeather[] = ['dry', 'wet'];
const LAP_OPTIONS = LAPS.map((value) => ({ value, label: value === 1 ? COPY.setup.lap : fill(COPY.setup.laps, { n: value }) }));
const WEATHER_OPTIONS = WEATHERS.map((value) => ({ value, label: COPY.setup.weathers[value] }));
const DRIVING_OPTIONS: readonly { value: TAssistMode; label: string }[] = ASSISTS.map(({ value, label }) => ({ value, label }));

interface ISetupProps {
  readonly view: IUiSnapshot;
  readonly actions: IRaceActions;
  readonly driving?: boolean; // the pause menu has its own, with a note for each
}

/** The next race in three picks: how long, dry or wet, and who brakes. */
export const Setup = ({ view, actions, driving = true }: ISetupProps) => (
  <div className='hud-setup' data-setup>
    <Pick label={COPY.setup.length} value={view.laps} options={LAP_OPTIONS} onPick={(laps) => actions.setRace(laps, view.weather)} />
    <Pick label={COPY.setup.weather} value={view.weather} options={WEATHER_OPTIONS} onPick={(weather) => actions.setRace(view.laps, weather)} />
    {driving && <Pick label={COPY.pause.driving} value={view.assist} options={DRIVING_OPTIONS} onPick={actions.setAssist} />}
  </div>
);
