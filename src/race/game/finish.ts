// The short, celebratory finish (contracts IFinishView): a handful of numbers and one line to share, built once at the
// line. Compete titles the place; collect, where the player drives alone, titles the points. Both count the tokens.
import type { IFinishView, TVenueId, TVenueMode, TWeather } from '../contracts';
import { VENUES } from '../venues';
import { GAME_COPY as C } from './copy';
import { lapTime } from './format';

export interface IFinishFacts {
  readonly id: number;
  readonly venue: TVenueId;
  readonly mode: TVenueMode;
  readonly position: number;
  readonly fieldSize: number;
  readonly startPosition: number;
  readonly raceMs: number;
  readonly points: number;
  readonly best: boolean;
  readonly bestPoints: number | null;
  readonly overtakes: number;
  readonly collected: number;
  readonly tokens: number;
  readonly bestCombo: number;
  readonly topKmh: number;
  readonly laps: number;
  readonly weather: TWeather;
  readonly bestLapMs: number;
  readonly lapRecord: boolean;
  readonly autodrive: boolean;
}

export const finishView = (facts: IFinishFacts): IFinishView => {
  const { id, venue, mode, position, fieldSize, startPosition, raceMs, points } = facts;
  const raced = mode === 'compete' && fieldSize > 1;
  const raceTime = lapTime(raceMs);
  const url = `${location.origin}${VENUES[venue].page.path}`;
  return {
    id,
    venue,
    mode,
    title: raced ? (position === 1 ? C.won : `P${position}`) : C.points(points),
    position,
    fieldSize,
    gained: Math.max(0, startPosition - position),
    raceTime,
    points,
    best: facts.best,
    bestPoints: facts.bestPoints,
    overtakes: facts.overtakes,
    collected: facts.collected,
    tokens: facts.tokens,
    bestCombo: facts.bestCombo,
    topKmh: facts.topKmh,
    laps: facts.laps,
    weather: facts.weather,
    bestLap: lapTime(facts.bestLapMs),
    lapRecord: facts.lapRecord,
    autodrive: facts.autodrive,
    share: C.share(raced ? C.place(position, fieldSize) : 'Finished', VENUES[venue].title, raceTime, points, url),
  };
};
