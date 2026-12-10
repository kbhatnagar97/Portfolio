// Each rival team's marks on the one rival car (replica spec section d): five slots fixed in car space, where the RB22
// carries its big marks, and per team the mark each slot shows, all from one atlas. The shader picks a team's row of
// cells by index, so the eleven cars stay one program and one draw call.
import type { IUniform } from 'three';
import type { TBrandId } from '../brands';
import { createDecalAtlas } from '../brands/decal';
import type { IDecalAtlas, IDecalSpec } from '../brands/decal';
import type { ILoadQuality, IRivalInfo } from '../contracts';
import { fitIn, slotAspect, slotDecalsGlsl } from './decals';
import type { IPlacement } from './decals';

const SIDE = [1, 0, 0] as const;
const UP = [0, 1, 0] as const;
const FRONT_UP = [0, 0, 1] as const; // read from in front of the car

/** Sidepod, engine cover, rear wing endplate, nose side and front wing; each mark reads the right way on both sides. */
const SLOTS: readonly IPlacement[] = [
  { at: [0.6, 0.42, 0.1], facing: [1, 0, 0.09], up: UP, width: 0.9, height: 0.2, depth: 0.1, pair: 'text' },
  { at: [0.17, 0.75, 0.62], facing: [0.97, 0.22, 0], up: UP, width: 0.6, height: 0.3, depth: 0.1, pair: 'text' },
  { at: [0.561, 0.8, 2.17], facing: SIDE, up: UP, width: 0.4, height: 0.16, depth: 0.02, pair: 'text' },
  { at: [0.106, 0.26, -2.3], facing: SIDE, up: UP, width: 0.3, height: 0.1, depth: 0.08, pair: 'text' },
  { at: [0.4, 0.17, -2.66], facing: [0, 0.92, -0.38], up: FRONT_UP, width: 0.4, height: 0.12, depth: 0.16, pair: 'text' },
];

type TTeamMarks = readonly [pod: IDecalSpec, cover: IDecalSpec, endplate: IDecalSpec, nose: IDecalSpec, wing: IDecalSpec];

const WHITE = '#FFFFFF';
const BLACK = '#0E0E10';
const TEAL = '#00A19B';

const mark = (id: TBrandId, tint?: string): IDecalSpec => (tint ? { id, tint, key: `${id}@${tint}` } : { id });

/** By team brand id: the team's title partners on the big surfaces and its own mark where the real car shows it. */
const TEAM_MARKS: Readonly<Record<string, TTeamMarks>> = {
  'mercedes-amg-petronas-f1': [mark('petronas', TEAL), mark('mercedes-star', BLACK), mark('petronas', TEAL), mark('mercedes-star', BLACK), mark('mercedes-benz', BLACK)],
  mclaren: [mark('okx'), mark('google-gemini'), mark('mastercard'), mark('mclaren'), mark('mastercard')],
  'red-bull-racing': [mark('oracle', WHITE), mark('red-bull-racing'), mark('mobil-1'), mark('red-bull-bulls'), mark('red-bull')],
  'racing-bulls': [mark('visa'), mark('red-bull'), mark('cash-app'), mark('racing-bulls'), mark('ford')],
  'alpine-f1': [mark('bwt'), mark('alpine-f1'), mark('bwt'), mark('mercedes-benz', WHITE), mark('alpine-f1')],
  'scuderia-ferrari-hp': [mark('hp', WHITE), mark('scuderia-ferrari-hp'), mark('ibm', WHITE), mark('shell'), mark('unicredit', WHITE)],
  audi: [mark('revolut'), mark('audi'), mark('revolut'), mark('audi'), mark('revolut')],
};

const keyOf = (spec: IDecalSpec) => spec.key ?? spec.id;

export interface ITeamMarks {
  readonly atlas: IDecalAtlas;
  /** GLSL: the uniforms and vec4 teamMarks( vec3 p, vec3 n, float team ), premultiplied; team is a row of teamOf. */
  readonly glsl: string;
  readonly uniforms: Readonly<Record<string, IUniform>>;
  /** Each rival's team row, for the vertex shader; a team without marks gets a row of empty cells. */
  readonly teamOf: Float32Array;
}

export const createTeamMarks = (info: readonly IRivalInfo[], load: ILoadQuality): ITeamMarks => {
  const teams = [...new Set(info.map((rival) => rival.team))];
  const specs = new Map<string, IDecalSpec>();
  for (const team of teams) for (const spec of TEAM_MARKS[team] ?? []) specs.set(keyOf(spec), spec);
  // a rival's marks never fill more than a fifth of the screen, so the half size atlas is sharp enough
  const atlas = createDecalAtlas([...specs.values()], { ...load, carDetail: 0 }, 'rival team marks');

  const rows = Math.max(1, teams.length);
  const cells = new Float32Array(rows * SLOTS.length * 4);
  const fits = new Float32Array(rows * SLOTS.length * 4);
  teams.forEach((team, row) =>
    TEAM_MARKS[team]?.forEach((spec, slot) => {
      const rect = atlas.rect(keyOf(spec));
      const at = (row * SLOTS.length + slot) * 4;
      cells.set([rect.x, rect.y, rect.w, rect.h], at);
      fits.set(fitIn(rect.aspect, slotAspect(SLOTS[slot])), at);
    }),
  );

  return {
    atlas,
    glsl: /* glsl */ `
uniform sampler2D uTeamMarks;
uniform vec4 uTeamCells[ ${cells.length / 4} ];
uniform vec4 uTeamFits[ ${fits.length / 4} ];
${slotDecalsGlsl('teamSlots', SLOTS, 'uTeamMarks', 'uTeamCells', 'uTeamFits')}

vec4 teamMarks( vec3 p, vec3 n, float team ) {
	return teamSlots( p, n, int( team + 0.5 ) * ${SLOTS.length} );
}`,
    uniforms: { uTeamMarks: { value: atlas.texture }, uTeamCells: { value: cells }, uTeamFits: { value: fits } },
    teamOf: Float32Array.from(info, (rival) => teams.indexOf(rival.team)),
  };
};
