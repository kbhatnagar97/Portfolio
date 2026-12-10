// The 11 rivals of the Las Vegas race: the real 2026 starting grid, second to twelfth (the replica pack, section d).
// The player drives the real pole car from the back of this grid. Team ids name the team's marks in src/race/brands; colours are the teams' liveries.
import type { ICarInfo, IRivalInfo } from '../../contracts';

type TLivery = ICarInfo['livery'];

const MERCEDES: TLivery = { base: 0xc4c9cf, accent: 0x00a19b, text: 0xffffff };
const MCLAREN: TLivery = { base: 0xff8000, accent: 0x1e1f22, text: 0x1e1f22 };
const RED_BULL: TLivery = { base: 0x1b2a6e, accent: 0xffc906, text: 0xdb0a40 };
const RACING_BULLS: TLivery = { base: 0xf3f4f6, accent: 0x1634cc, text: 0x1634cc };
const ALPINE: TLivery = { base: 0x0f5fd7, accent: 0xff87bc, text: 0xffffff };
const FERRARI: TLivery = { base: 0xe8002d, accent: 0xf5f5f5, text: 0xffffff };
const AUDI: TLivery = { base: 0x9ba0a6, accent: 0xc8102e, text: 0x101214 };

const GRID: readonly ICarInfo[] = [
  { code: 'RUS', number: 63, driver: 'George Russell', team: 'mercedes-amg-petronas-f1', livery: MERCEDES },
  { code: 'NOR', number: 1, driver: 'Lando Norris', team: 'mclaren', livery: MCLAREN },
  { code: 'HAD', number: 6, driver: 'Isack Hadjar', team: 'red-bull-racing', livery: RED_BULL },
  { code: 'LIN', number: 41, driver: 'Arvid Lindblad', team: 'racing-bulls', livery: RACING_BULLS },
  { code: 'ANT', number: 12, driver: 'Kimi Antonelli', team: 'mercedes-amg-petronas-f1', livery: MERCEDES },
  { code: 'LAW', number: 30, driver: 'Liam Lawson', team: 'racing-bulls', livery: RACING_BULLS },
  { code: 'GAS', number: 10, driver: 'Pierre Gasly', team: 'alpine-f1', livery: ALPINE },
  { code: 'COL', number: 43, driver: 'Franco Colapinto', team: 'alpine-f1', livery: ALPINE },
  { code: 'LEC', number: 16, driver: 'Charles Leclerc', team: 'scuderia-ferrari-hp', livery: FERRARI },
  { code: 'HAM', number: 44, driver: 'Lewis Hamilton', team: 'scuderia-ferrari-hp', livery: FERRARI },
  { code: 'HUL', number: 27, driver: 'Nico Hulkenberg', team: 'audi', livery: AUDI },
];

/** By rival index, pole side first: rival 0 starts second, rival 10 directly ahead of the player. */
export const VEGAS_RIVALS: readonly IRivalInfo[] = GRID.map((car, index) => ({ index, ...car }));
