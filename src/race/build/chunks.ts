// Build time only: how the race build names the chunks it keeps apart from page code.

export const THREE_CHUNK = 'race-three';
export const REACT_CHUNK = 'race-react';

// Libraries in their own files: a deploy that changes only page code keeps them cached.
const LIBRARIES: readonly [RegExp, string][] = [
  [/\/node_modules\/three\//, THREE_CHUNK],
  [/\/node_modules\/(react|react-dom|scheduler)\//, REACT_CHUNK],
];

// The journey borrows the games' car, track and tokens, which left Rollup a small chunk for every module set the three
// pages share: seven requests where three do. Each group holds modules every page loads at the same moment, so no page
// downloads code it does not run; a shared module missing here simply stays a chunk of its own.
const SHARED: readonly [RegExp, string][] = [
  // what a page needs before its first frame: no three.js, no React, and inside the games' up front budget
  [/vite\/(preload-helper|modulepreload-polyfill)|\/src\/race\/(venues\/info|probe|game\/medal)\.ts$/, 'race-boot'],
  // track and wheel geometry as plain numbers, which the journey reads before three.js arrives
  [/\/src\/(race\/track\/layout|journey\/wheel\/buttons|journey\/wheel\/model\/layout)\.ts$/, 'race-layout'],
  // the three.js parts all three pages draw: the wheel, the brand decals, the road and its tokens
  [/\/src\/journey\/wheel\/model\/(fonts|shapes|textures|body|controls|display|dash|labels|wheel)\.ts$/, 'race-kit'],
  [/\/src\/race\/(brands\/(registry|index|decal)|game\/moments)\.ts$/, 'race-kit'],
  [/\/src\/race\/track\/(corners|tables|track)\.ts$/, 'race-kit'],
  [/\/src\/race\/world\/(jobs|random|far|fireworks|frame|canvas|tokens|road\/(part|slices|textures))\.ts$/, 'race-kit'],
];

/** Rollup's manualChunks: the chunk a module is pinned to, if any. */
export const raceChunks = (id: string) => [...LIBRARIES, ...SHARED].find(([test]) => test.test(id))?.[1];
