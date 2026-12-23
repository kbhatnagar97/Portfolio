// Build time only: how the race build names the chunks it keeps apart from page code.

export const THREE_CHUNK = 'race-three';
export const REACT_CHUNK = 'race-react';

// Libraries in their own files: a deploy that changes only page code keeps them cached.
const LIBRARIES: readonly [RegExp, string][] = [
  [/\/node_modules\/three\//, THREE_CHUNK],
  [/\/node_modules\/(react|react-dom|scheduler)\//, REACT_CHUNK],
];

const inFolder = (folder: string, names: string) => names.split(' ').map((name) => `${folder}/${name}.ts`);

// The journey borrows the games' car, track and tokens, which left Rollup a small chunk for every module set the three
// pages share: seven requests where three do. Each group holds modules every page loads at the same moment, so no page
// downloads code it does not run; a shared module missing here simply stays a chunk of its own. Modules are named by
// the end of their id, one by one, so missingShared can tell when a rename drops one out of its group.
const SHARED: readonly (readonly [chunk: string, modules: readonly string[]])[] = [
  // what a page needs before its first frame: no three.js, no React, and inside the games' up front budget
  ['race-boot', ['vite/preload-helper.js', 'vite/modulepreload-polyfill.js', ...inFolder('/src/race', 'venues/info probe game/medal')]],
  // track and wheel geometry as plain numbers, which the journey reads before three.js arrives
  ['race-layout', [...inFolder('/src/race/track', 'layout'), ...inFolder('/src/journey/wheel', 'buttons model/layout')]],
  // the three.js parts all three pages draw: the wheel, the brand decals, the road and its tokens
  [
    'race-kit',
    [
      ...inFolder('/src/journey/wheel/model', 'fonts shapes textures materials marks frame grips rear board controls display dash wheel'),
      ...inFolder('/src/race', 'brands/registry brands/index brands/decal game/moments'),
      ...inFolder('/src/race/track', 'corners tables track'),
      ...inFolder('/src/race/fx', 'weather'),
      ...inFolder('/src/race/world', 'jobs random far fireworks frame canvas tokens surface overcast road/part road/slices road/textures'),
    ],
  ],
];

/** Rollup's manualChunks: the chunk a module is pinned to, if any. */
export const raceChunks = (id: string) =>
  LIBRARIES.find(([test]) => test.test(id))?.[1] ?? SHARED.find(([, modules]) => modules.some((module) => id.endsWith(module)))?.[0];

/** The SHARED modules the build never loaded: renamed or removed, so their code no longer lands in a shared chunk. */
export const missingShared = (moduleIds: Iterable<string>) => {
  const ids = [...moduleIds];
  return SHARED.flatMap(([, modules]) => modules).filter((module) => !ids.some((id) => id.endsWith(module)));
};
