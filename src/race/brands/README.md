# Brands

Every logo the two games paint (cars, tyres, suits, boards, gantries, the Sphere) comes from this folder, so they can all be swapped for your own marks without touching game code.

- `registry.ts` holds one row per mark: `id`, `name`, `file`, `kind`, `aspect` (the file's width over height), `colours`, `usedOn` (where it is painted) and `credit` (licence and source page).
- `index.ts` answers `brand(id)` and `brandsFor(usage)`, for example `brandsFor('rb22')`, `brandsFor('rival:NOR')` or `brandsFor('vegas-boards')`.
- `decal.ts` paints marks into a texture atlas once at load.
- The files themselves live in `public/race/brands/`, with `credits.txt` listing every licence.

## Swap a logo for your own

1. Save your logo over the old file in `public/race/brands/`, keeping its file name, for example `public/race/brands/oracle.svg`. Keep the id; game code only ever asks for the id.
2. If your file has a different shape or type, edit that row in `registry.ts`: set `file` to the new name (`oracle.webp`) and `aspect` to its width divided by its height.
3. An SVG needs `width` and `height` on its root `<svg>` tag, or Firefox draws nothing. Raster files should be WebP or PNG, at most 1024 px wide, with a transparent background.

To rename a mark, change `name`; to stop painting it somewhere, remove that place from `usedOn`. The ids stay as they are, so nothing else changes.

## Paint marks into a texture

```ts
import { brandsFor } from '../brands';
import { createDecalAtlas, DECAL_BLEND, toCell } from '../brands/decal';

const atlas = createDecalAtlas(
  [{ id: 'oracle', tint: '#FFFFFF' }, { id: 'red-bull' }, { id: 'aramco', key: 'aramco-green', plate: '#00A651', tint: '#FFFFFF', aspect: 4 }],
  deps.load, // the load quality: a 2048 px atlas on High, 1024 on Medium, 512 on Low
);
jobs.push(...atlas.jobs(renderer)); // loads the files, paints, uploads
const oracle = atlas.rect('oracle'); // known at once, before anything has loaded
const decal = new Mesh(toCell(new PlaneGeometry(0.9, 0.9 / oracle.aspect), oracle), new MeshBasicMaterial({ map: atlas.texture, ...DECAL_BLEND }));
```

- `tint` paints the mark in one colour (white marks on the blue car), `plate` fills the cell behind it (a board), `aspect` widens the cell, `key` names a second copy of the same mark.
- The atlas is premultiplied: a mark without a plate needs `DECAL_BLEND` in its material, or its edges come out dark.
- To paint marks into a canvas of your own (a livery), use `loadMarks(ids)` and `paintMark(ctx, image, spec, x, y, w, h)`.
- To check marks by eye, open `/race/?lab=brands` on the race dev server: the RB22 atlas, a board atlas and a few marks cut out with `toCell`.
