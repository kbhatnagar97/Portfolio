// The four groups of skills, as tyres: the lap's tokens and the pit stop share these names and colours. The skills
// themselves are profile.json's, in its order, which is also the order the tokens come along the lap.
import profile from '../../content/profile.json';
import type { IDriveToken } from '../drive-stage';

const LOOK: Readonly<Record<string, { readonly name: string; readonly color: string; readonly compound: string }>> = {
  interfaces: { name: 'Interfaces', color: '#ff3048', compound: 'Soft' },
  '3d-data': { name: '3D and data', color: '#ffc21a', compound: 'Medium' },
  ai: { name: 'AI agents', color: '#f3efe7', compound: 'Hard' },
  shipping: { name: 'Infrastructure', color: '#2fd27a', compound: 'Inter' },
};

export interface ISkillGroup {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  /** The tyre compound the group is drawn as. */
  readonly compound: string;
  readonly skills: readonly string[];
}

export const SKILL_GROUPS: readonly ISkillGroup[] = profile.skills.map((s) => ({ id: s.id, ...(LOOK[s.id] ?? { name: s.title, color: '#c3cadc', compound: '' }), skills: s.tools }));

export const SKILL_COUNT = SKILL_GROUPS.reduce((n, g) => n + g.skills.length, 0);

/** The gold of a bonus coin, and of the points it pays. */
export const COIN_COLOR = '#ffd75e';
/** Timing screen purple: a personal best. */
export const BEST_COLOR = '#c77dff';

/** A token's colour: its skill group's, or gold for a coin. */
export const tokenColor = (token: Readonly<IDriveToken>) => SKILL_GROUPS[token.group]?.color ?? COIN_COLOR;
