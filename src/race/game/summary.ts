// The lap summary of gdd 8.5 as one view model, built once at the finish.
import type { IChip, IReferenceLap, ISectorTile, ISummaryItem, ISummaryView, TAssistMode, TMedal, TSectorState } from '../contracts';
import { COPY, fill } from '../content';
import { lapTime, seconds1, seconds3, splitTime, tenthsTime } from './format';
import { MEDAL_ORDER, medalRank } from './medals';

const MEDAL_GOAL_MS = 1000;
const LETTERS: Readonly<Record<TSectorState, ISectorTile['letter']>> = { purple: 'P', green: 'G', yellow: 'Y', live: '', none: '' };
const S = COPY.summary;

export interface ISummaryInput {
  readonly id: number;
  readonly chips: readonly IChip[];
  readonly sectorNames: readonly string[];
  readonly sectorTotals: readonly number[]; // 18, 22, 10
  readonly lapMaxima: readonly number[]; // 18, 20, 9: one per fork pair
  readonly lapMs: number;
  readonly medal: TMedal;
  readonly medalsMs: readonly number[];
  readonly reference: Readonly<IReferenceLap>;
  readonly autodrive: boolean;
  readonly assist: TAssistMode;
  readonly isBest: boolean;
  readonly bestMs: number | null;
  readonly full: boolean;
  readonly sectorMs: Float64Array;
  readonly splitStates: readonly TSectorState[];
  readonly lapBySector: Int16Array;
  readonly collected: Uint8Array;
  readonly set: Uint8Array;
  readonly order: Int16Array;
  readonly orderCount: number;
  readonly tools: number;
  readonly toolsTotal: number;
  readonly sparks: number;
  readonly sparksTotal: number;
  readonly perfect: number;
  readonly good: number;
  readonly reactionMs: number;
  readonly bestSectorsMs: Float64Array;
  readonly score: number;
  readonly fullSet: boolean;
  readonly devOwnerLap: string | null;
}

const item = (chip: IChip, inSet: boolean): ISummaryItem => ({ title: chip.title, tag: chip.tag, line: chip.radio, label: chip.label, href: chip.link, inSet });

const count = (n: number) => S.numberWords[n] ?? String(n);

/** gdd 8.5 item 5: the first goal that applies, and only one. */
const nextGoal = (input: ISummaryInput) => {
  const { lapMs, medal, medalsMs, autodrive, chips, set, reference } = input;
  const next = MEDAL_ORDER[medalRank(medal) + 1] as TMedal | undefined;
  const threshold = next ? medalsMs[medalRank(next) - 1] : NaN;
  const medalName = next ? S.medals[next] : '';
  if (!autodrive && next && lapMs - threshold > 0 && lapMs - threshold <= MEDAL_GOAL_MS)
    return fill(S.goalMedal, { gap: seconds1(lapMs - threshold), medal: medalName });
  const missing = chips.filter((_, i) => set[i] === 0);
  if (missing.length === 1) return fill(S.goalChip, { place: missing[0].place });
  if (missing.length > 1) {
    const places = new Map<string, number>();
    for (const chip of missing) places.set(chip.place, (places.get(chip.place) ?? 0) + 1);
    const top = [...places].sort((a, b) => b[1] - a[1]).slice(0, 2);
    return fill(S.goalChips, { n: missing.length, places: top.map(([place, n]) => `${count(n)} at ${place}`).join(', ') });
  }
  const ideal = input.bestSectorsMs.reduce((sum, ms) => sum + ms, 0);
  if (!autodrive && next && Number.isFinite(ideal) && (next === 'author' ? ideal < threshold : ideal <= threshold))
    return fill(S.goalIdeal, { medal: medalName, time: tenthsTime(ideal) });
  return reference.ownerMs !== null ? fill(S.goalOwner, { time: tenthsTime(reference.ownerMs) }) : fill(S.goalReference, { time: tenthsTime(reference.lapMs) });
};

const assistHint = ({ assist, autodrive, medal, reference }: ISummaryInput): ISummaryView['assistHint'] => {
  if (autodrive) return null;
  if (assist === 'cruise' && medalRank(medal) < medalRank('silver'))
    return { text: S.hintAssisted, mode: 'assisted', button: fill(S.switchTo, { mode: COPY.assist.assisted.name }) };
  if (assist === 'assisted' && medal === 'gold')
    return { text: fill(S.hintPro, { owner: reference.targetLabel }), mode: 'pro', button: fill(S.switchTo, { mode: COPY.assist.pro.name }) };
  return null;
};

export const buildSummary = (input: ISummaryInput): ISummaryView => {
  const { chips, lapMs, medal, autodrive, reference, set } = input;
  const total = chips.length;
  const inSet = set.reduce((n, v) => n + v, 0);
  const lapChips = input.collected.reduce((n, v) => n + v, 0);
  const maxHaul = input.lapMaxima.reduce((n, v) => n + v, 0);
  const medalName = medal === 'none' ? null : S.medals[medal];
  const time = lapTime(lapMs);
  const lines = [fill(S.chips, { got: lapChips, total })];
  if (lapChips === maxHaul) lines.push(fill(S.maxHaul, { max: maxHaul }));
  lines.push(inSet === total ? S.collectionDone : fill(S.acrossLaps, { got: inSet, total }));
  lines.push(fill(S.tools, { got: input.tools, total: input.toolsTotal }));
  lines.push(fill(S.sparks, { got: input.sparks, total: input.sparksTotal }));
  lines.push(fill(S.corners, { perfect: input.perfect, good: input.good }));
  if (!Number.isNaN(input.reactionMs)) lines.push(fill(S.reaction, { time: seconds3(input.reactionMs) }));
  if (autodrive) lines.push(S.autodriveNote);
  const beaten = autodrive
    ? null
    : reference.ownerMs !== null
      ? lapMs < reference.ownerMs
        ? S.ownerBeaten
        : null
      : lapMs < reference.lapMs
        ? S.referenceBeaten
        : null;
  const tile = (i: number): ISectorTile => ({
    name: fill(COPY.hud.sector, { n: i + 1, name: input.sectorNames[i] }),
    split: Number.isNaN(input.sectorMs[i]) ? '' : splitTime(input.sectorMs[i]),
    state: input.splitStates[i],
    letter: LETTERS[input.splitStates[i]],
    chips: `${input.lapBySector[i]} of ${input.sectorTotals[i]}`,
    clean: input.lapBySector[i] === input.lapMaxima[i],
  });
  const missed = chips.flatMap((_, i) => (input.collected[i] === 0 ? [i] : []));
  missed.sort((a, b) => set[a] - set[b]);
  return {
    id: input.id,
    full: input.full,
    title: autodrive ? S.autodriveTitle : S.title,
    lapTime: time,
    bestTime: input.bestMs === null ? null : lapTime(input.bestMs),
    isBest: input.isBest,
    medal,
    medalText: autodrive ? null : (medalName ?? S.medals.none),
    beaten,
    sectors: [tile(0), tile(1), tile(2)],
    lines,
    nextGoal: nextGoal(input),
    assistHint: assistHint(input),
    score: input.score,
    scoreNote: S.scoreNote,
    autodrive,
    fullSet: input.fullSet,
    share: medalName ? fill(S.share, { time, medal: medalName, got: lapChips, total }) : fill(S.shareNoMedal, { time, got: lapChips, total }),
    missed: missed.map((i) => item(chips[i], set[i] === 1)),
    log: Array.from(input.order.subarray(0, input.orderCount), (i) => item(chips[i], true)),
    devOwnerLap: input.devOwnerLap,
  };
};
