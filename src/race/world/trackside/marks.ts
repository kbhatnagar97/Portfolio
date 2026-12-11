// What the Las Vegas trackside shows, as cells the boards point their uvs at: brand marks on their boards in one decal
// atlas (src/race/brands, so the owner swaps a logo by its file), and the words no brand file carries (distance boards,
// the race banner) on a small text sheet.
import type { WebGLRenderer } from 'three';
import { brandsFor, type TBrandId } from '../../brands';
import { createDecalAtlas, type IDecalRect, type IDecalSpec } from '../../brands/decal';
import type { IBuildJob, ILoadQuality } from '../../contracts';
import { createCanvasTexture } from '../canvas';

/** A cell in uv, v up, and the sheet it lies on: 0 the brand atlas, 1 the text sheet. */
export interface ICell extends IDecalRect {
  readonly sheet: 0 | 1;
}

const BOARD = 4; // every board cell's width over height: a wrap panel is four times as long as it is tall
// boards as the real ones look: the mark's colour or white on the brand's own colour; white plates otherwise
const LOOKS: Partial<Record<TBrandId, Pick<IDecalSpec, 'plate' | 'tint'>>> = {
  'crypto-com': { plate: '#03316C', tint: '#FFFFFF' },
  dhl: { plate: '#FECC00' },
  lenovo: { plate: '#E42022' }, // its mark is white letters on a red block: one flat tint would fill the block
  pirelli: { plate: '#111111' },
  'american-express': { plate: '#016FD0' },
  mcdonalds: { plate: '#DA291C' },
  'liqui-moly': { plate: '#00458F' },
  'moet-chandon': { plate: '#111111' },
  'paramount-plus': { plate: '#0064FF', tint: '#FFFFFF' },
  heineken: { plate: '#FFFFFF' },
  f1: { plate: '#E10600', tint: '#FFFFFF' },
  fia: { plate: '#003063' },
};
// the Turn 7 and 8 walls of spec e.2, and the marks that have places of their own
const OWN_PLACES = new Set<TBrandId>(['aramco', 'tag-heuer', 'las-vegas-lvcva']);
export const PARTNERS: readonly TBrandId[] = brandsFor('vegas-boards')
  .map((one) => one.id)
  .filter((id) => !OWN_PLACES.has(id));
// garage signs, in the 2025 pit lane order of the teams the registry has
export const TEAMS: readonly TBrandId[] = ['mclaren', 'mercedes-amg-petronas-f1', 'red-bull-racing', 'scuderia-ferrari-hp', 'racing-bulls', 'audi', 'alpine-f1'];
const TEAM_PLATES: Partial<Record<TBrandId, string>> = { 'red-bull-racing': '#0B1A3C', 'mercedes-amg-petronas-f1': '#0B0B0B', 'alpine-f1': '#0B0B10' };

export const MAGENTA = '#E20074';
const SPECS: readonly IDecalSpec[] = [
  ...PARTNERS.map((id): IDecalSpec => ({ id, plate: '#FFFFFF', ...LOOKS[id], aspect: BOARD, pad: 0.16 })),
  { id: 'aramco', key: 'aramco-green', tint: '#FFFFFF', plate: '#00A651', aspect: BOARD, pad: 0.2 },
  { id: 'aramco', key: 'aramco-blue', tint: '#FFFFFF', plate: '#0072CE', aspect: BOARD, pad: 0.2 },
  { id: 'tag-heuer', key: 'tag-heuer-board', plate: '#000000', aspect: BOARD, pad: 0.1 },
  { id: 'tag-heuer', key: 'tag-heuer-paint', pad: 0.02 }, // the giant mark painted on the Turn 8 run off
  { id: 'las-vegas-lvcva', key: 'vegas-board', tint: '#FFFFFF', plate: '#C8102E', aspect: BOARD, pad: 0.12 },
  { id: 'f1', key: 'f1-dark', plate: '#0B0B10', aspect: BOARD, pad: 0.12 },
  { id: 'f1', key: 'f1-magenta', tint: '#FFFFFF', plate: MAGENTA, aspect: BOARD, pad: 0.16 },
  { id: 'heineken', key: 'heineken-green', tint: '#FFFFFF', plate: '#00A650', aspect: BOARD, pad: 0.16 },
  { id: 't-mobile', key: 't-mobile-board', tint: '#FFFFFF', plate: MAGENTA, aspect: BOARD, pad: 0.16 },
  ...TEAMS.map((id): IDecalSpec => ({ id, key: `garage-${id}`, plate: TEAM_PLATES[id] ?? '#FFFFFF', aspect: BOARD, pad: 0.14 })),
  // plain plates, their marks painted in the plate's own colour: solid colours for frames, decks and trusses
  { id: 'fia', key: 'plate-white', tint: '#FFFFFF', plate: '#FFFFFF', aspect: 1, pad: 0.4 },
  { id: 't-mobile', key: 'plate-magenta', tint: MAGENTA, plate: MAGENTA, aspect: 1, pad: 0.4 },
];

// the text sheet: three distance boards on the top row, the race banner across the bottom row
const TEXT = { width: 1024, height: 256 };
export const DISTANCES = [150, 100, 50] as const;
const BOARD_PX = 170;
export const BANNER = 'FORMULA 1 HEINEKEN LAS VEGAS GRAND PRIX';
const FONT = '"Arial Black", "Helvetica Neue", Arial, sans-serif';

const textCell = (x: number, y: number, w: number, h: number): ICell => ({
  sheet: 1, x: x / TEXT.width, y: 1 - (y + h) / TEXT.height, w: w / TEXT.width, h: h / TEXT.height, aspect: w / h,
});

export interface IMarks {
  readonly atlas: ReturnType<typeof createDecalAtlas>;
  readonly text: ReturnType<typeof createCanvasTexture>;
  cell(key: string): ICell; // a brand board by its key: the brand id, or a named variant ('aramco-green')
  distance(metres: (typeof DISTANCES)[number]): ICell;
  readonly banner: ICell;
  jobs(renderer: WebGLRenderer): IBuildJob[];
  rebuildGpu(renderer: WebGLRenderer): void;
  dispose(): void;
}

export const createMarks = (load: ILoadQuality): IMarks => {
  const atlas = createDecalAtlas(SPECS, load, 'trackside marks');
  const text = createCanvasTexture({
    ...TEXT,
    srgb: true,
    opaque: true,
    anisotropy: load.anisotropy,
    label: 'trackside text',
    draw: (ctx, w) => {
      DISTANCES.forEach((metres, k) => {
        const x = k * BOARD_PX;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(x, 0, BOARD_PX, 128);
        ctx.strokeStyle = '#111111';
        ctx.lineWidth = 8;
        ctx.strokeRect(x + 6, 6, BOARD_PX - 12, 116);
        // the race director's notes: the 100 m boards are printed in blue
        ctx.fillStyle = metres === 100 ? '#0047BB' : '#111111';
        ctx.font = `900 84px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(metres), x + BOARD_PX / 2, 68, BOARD_PX - 24);
      });
      ctx.fillStyle = MAGENTA;
      ctx.fillRect(0, 128, w, 128);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `italic 900 60px ${FONT}`;
      ctx.fillText(BANNER, w / 2, 194, w - 40);
    },
  });
  const distances = DISTANCES.map((_, k) => textCell(k * BOARD_PX, 0, BOARD_PX, 128));
  return {
    atlas,
    text,
    cell: (key) => ({ sheet: 0, ...atlas.rect(key) }),
    distance: (metres) => distances[DISTANCES.indexOf(metres)],
    banner: textCell(0, 128, TEXT.width, 128),
    jobs: (renderer) => [...atlas.jobs(renderer), ...text.jobs(renderer)],
    rebuildGpu(renderer) {
      atlas.rebuildGpu(renderer);
      text.upload(renderer);
    },
    dispose() {
      atlas.dispose();
      text.dispose();
    },
  };
};
