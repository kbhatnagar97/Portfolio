// What each stop of the journey sounds like: which song (songs.js), who plays in it and how loud, and what the pictures themselves sound like.
// Stops that share a song change only who plays. A number is for a group: pad, keys, bass, drums, lead. A player's own name (horns, claps, kalimba) overrules its group.
// Two numbers grow from the first to the second through the stop. level: how loud the whole band is there, which gives the road its arc. hum: the deep hum of space. motor: the engine, it follows the speed of the scroll. dust: the crackle of an old record
export const PARTS = {
  // the bloom: the gentlest beat, and everything grows as the hole pulls you in
  hole: { song: 'bloom', level: 0.9, pad: 1.6, keys: 1.2, bass: [0.8, 1], drums: [0.8, 1], rim: 0.6, lead: [0.8, 1.1], marimba: [0.4, 0.9], hum: 1 },
  // the beat drops
  earth: { song: 'liftoff', level: 1.05, pad: 0.7, horns: 0, claps: 0.6, hum: 0.2 },
  hapnin: { song: 'liftoff', level: 1, pad: 0.6 },
  astrolenz: { song: 'stargaze', level: 0.9, pad: 1, claps: 0, openhat: 0.6, keys: 0.8, hum: 0.15 },
  contextbridge: { song: 'stargaze', level: 0.95, pad: 0.8, bell: 0.6 },
  habit: { song: 'daily', level: 0.98, pad: 0.6, horns: 0, bell: 0 },
  videonote: { song: 'daily', level: 0.95, pad: 0.7, keys: 1, kalimba: 0.5, dust: 1 },
  mitthu: { song: 'parrot', level: 1, pad: 0.5, horns: 0, guitar: 0.6 },
  twocents: { song: 'parrot', level: 1.05, pad: 0.6 },
  // the middle of the road: the machine builds, peaks with the robots, and settles in the control room
  all: { song: 'machine', level: 1.02, pad: 0.7, horns: 0, bell: 0, djslap: 0, drums: 0.9, hum: 0.15 },
  robots: { song: 'machine', level: 1.12, pad: 0.6 },
  control: { song: 'machine', level: 0.9, pad: 1, drums: 0.7, horns: 0, kalimba: 0.6, hum: 0.2 },
  // warm and wide
  cases: { song: 'hello', level: 0.88, pad: 0.8, brass: 0, drums: 0.85 },
  me: { song: 'hello', level: 0.85, pad: 1, drums: 0.75, keys: 1 },
  // the race
  career: { song: 'race', level: 1.18, pad: 0.5, motor: 1 },
  proof: { song: 'race', level: 0.95, pad: 1, drums: 0.75, kick: 0.6, guitar: 0.5, talkLow: 0, talkUp: 0 },
  // home
  takes: { song: 'home', level: 0.88, pad: 0.8, kalimba: 0, brass: 0, drums: 0.75, hum: 0.15 },
  end: { song: 'home', level: 1, pad: 1, hum: 1 },
};

// The same noise at moments an even step apart, so it keeps up with the scroll: fast when you go fast, one by one when you go slowly
const row = (count, first, step, take, how) => Array.from({ length: count }, (_, i) => [first + i * step, take, typeof how === 'function' ? how(i) : how]);

// What the pictures do, heard. Each line: the moment on the chapter's own clock, the noise (tools/bake-sounds.py), and how it sounds:
// loud, pan (-1 left to 1 right), rate (higher is smaller and brighter), sings: tuned to the chord that plays, times and every: a run of them with so many seconds between,
// onward: only on the way forward. A moment below 0 is still on the way in from the chapter before
export const CUES = {
  hole: [
    [2.05, 'shimmer', { loud: 0.5, rate: 0.8 }], [2.5, 'swell', { loud: 0.6, rate: 0.7 }],
    [5.5, 'whoosh', { loud: 0.9 }], [6.9, 'riser', { loud: 0.45, rate: 1.9, onward: true }], [7.04, 'boom', { loud: 0.55, rate: 1.4 }], [7.66, 'whoosh', { loud: 0.7, rate: 1.4 }], [8.3, 'plunge', { loud: 0.7, onward: true }],
  ],
  earth: [
    [-0.78, 'strike', { loud: 1.1 }], [-0.76, 'boom', { loud: 1 }], [-0.27, 'boom', { loud: 0.8, rate: 0.75 }], [-0.25, 'whoosh', { loud: 0.8, rate: 0.8 }], [0.8, 'shimmer', { loud: 0.7, sings: true }],
    ...row(4, 1.7, 0.39, 'whoosh', (i) => ({ loud: 0.28, rate: 1.9, pan: i % 2 ? 0.5 : -0.5 })), [3, 'flap', { loud: 1, times: 12, every: 0.03 }], [3.05, 'whoosh', { loud: 0.45, rate: 1.3 }],
    ...row(6, 3.72, 0.07, 'key', (i) => ({ loud: 0.9, rate: 1.1 + i * 0.07, pan: -0.5 + i * 0.2 })),
  ],
  hapnin: [
    [-0.4, 'whoosh', { loud: 0.8, rate: 1.2 }], [-0.36, 'flap', { loud: 1.2, times: 8, every: 0.025 }], ...row(6, 0.386, 0.07, 'drip', (i) => ({ loud: 0.6, rate: 0.8 + i * 0.06, pan: -0.6 + i * 0.24 })),
    [0.48, 'lamp', { loud: 0.35 }], [0.69, 'lamp', { loud: 0.45, rate: 1.2 }], [0.78, 'servo', { loud: 0.35, rate: 0.7 }], [0.86, 'clap', { loud: 0.5, times: 9, every: 0.13 }], [1.1, 'car', { loud: 0.28, rate: 0.6, pan: 0.3 }],
  ],
  astrolenz: [[-0.4, 'swell', { loud: 0.5, sings: true }], [-0.09, 'shimmer', { loud: 0.7, sings: true }], [0.5, 'coin', { loud: 0.3, rate: 0.5, sings: true, pan: -0.4 }], [1.45, 'strike', { loud: 0.35, sings: true, rate: 0.9 }], [1.85, 'coin', { loud: 0.28, rate: 0.6, sings: true, pan: 0.4 }]],
  contextbridge: [[-0.5, 'whoosh', { loud: 0.5, rate: 0.9 }], [0.45, 'swell', { loud: 0.35, rate: 0.8, sings: true }], [1.05, 'coin', { loud: 0.3, rate: 0.5, sings: true }], [1.62, 'stamp', { loud: 0.3, rate: 1.3 }], [1.98, 'plunge', { loud: 0.4, rate: 1.5, onward: true }]],
  habit: [
    [0.08, 'stamp', { loud: 0.3, rate: 1.3 }], [0.79, 'key', { loud: 2.2, rate: 0.85 }], [0.8, 'lamp', { loud: 0.5, sings: true }], [1.12, 'servo', { loud: 0.5, rate: 0.75 }], [1.3, 'latch', { loud: 0.35 }], [1.34, 'servo', { loud: 0.5 }], [1.72, 'latch', { loud: 0.3, rate: 1.2 }],
    [1.92, 'servo', { loud: 0.35, rate: 1.3 }], ...row(14, 2.21, 0.0207, 'key', (i) => ({ loud: 1.3, rate: 0.95 + (i % 5) * 0.06, pan: 0.2 })), [2.49, 'shimmer', { loud: 0.45, sings: true, rate: 1.2 }],
  ],
  videonote: [[0.42, 'whoosh', { loud: 0.5, rate: 0.8 }], [0.5, 'latch', { loud: 0.3, rate: 1.5 }], [1.2, 'projector', { loud: 0.6 }], [1.25, 'servo', { loud: 0.3, rate: 1.5 }], [1.68, 'latch', { loud: 0.4, rate: 1.7 }], ...row(3, 1.5, 0.07, 'flap', (i) => ({ loud: 1.6, rate: 0.7, times: 3, every: 0.05, pan: -0.4 + i * 0.4 }))],
  mitthu: [
    ...row(6, -0.94, 0.13, 'whoosh', (i) => ({ loud: 0.24 + 0.14 * (3 - Math.abs(i - 3)), rate: 2.3, pan: -0.7 + i * 0.25 })), [-0.01, 'stamp', { loud: 0.25, rate: 1.7 }],
    [1, 'chirp', { loud: 0.8, times: 2, every: 0.34 }], [1.8, 'whoosh', { loud: 0.45, rate: 1.7 }], [1.84, 'whoosh', { loud: 0.35, rate: 2 }], [2.28, 'chirp', { loud: 0.7, rate: 0.9, times: 2, every: 0.3 }],
  ],
  twocents: [[-0.3, 'coin', { loud: 0.4, rate: 0.8 }], [0.74, 'coin', { loud: 0.8 }], [1.46, 'coin', { loud: 0.5, rate: 0.55 }], [1.47, 'boom', { loud: 0.5, rate: 1.5 }], ...row(5, 1.368, 0.043, 'flap', (i) => ({ loud: 1.5, rate: 0.75, times: 2, every: 0.04, pan: -0.4 + i * 0.2 })), [1.6, 'projector', { loud: 0.35 }]],
  all: [...row(12, -0.043, 0.114, 'flap', (i) => ({ loud: 1.1, times: 6, every: 0.032, rate: 0.95 + (i % 3) * 0.05, pan: -0.9 + (i % 4) * 0.25 })), [0.02, 'stamp', { loud: 0.25, rate: 1.3 }], [1.9, 'whoosh', { loud: 0.5, rate: 0.8 }], ...row(4, 2.2, 0.06, 'lamp', (i) => ({ loud: 0.35, sings: true, rate: 1 + i * 0.12 }))],
  robots: [
    ...row(4, 0.748, 0.44, 'servo', (i) => ({ loud: 0.5, rate: 0.9 + i * 0.05, pan: 0.3 })), ...row(4, 0.99, 0.44, 'latch', { loud: 0.28, rate: 1.2 }),
    [2.55, 'latch', { loud: 0.8, times: 2, every: 0.2 }], [2.74, 'servo', { loud: 0.7, rate: 0.8 }], [2.87, 'servo', { loud: 0.45, rate: 1.25 }], [2.98, 'whoosh', { loud: 0.45, rate: 1.3 }], [3.2, 'shimmer', { loud: 0.4, sings: true }],
    [3.92, 'servo', { loud: 0.6 }], [4.13, 'latch', { loud: 0.7, rate: 0.9 }], [4.22, 'latch', { loud: 0.5, rate: 1.1 }], [4.5, 'riser', { loud: 0.5, rate: 1.6, onward: true }], [4.573, 'whoosh', { loud: 0.9, rate: 0.75 }], [4.78, 'plunge', { loud: 0.6, rate: 1.4, onward: true }], [5.16, 'boom', { loud: 0.8 }],
  ],
  control: [[-0.42, 'swell', { loud: 0.4 }], [-0.24, 'lamp', { loud: 0.6, times: 3, every: 0.14 }], [0.3, 'beep', { loud: 0.35, sings: true }], [0.46, 'latch', { loud: 0.3, rate: 1.4 }], ...row(4, 0.796, 0.336, 'key', { loud: 1.4, times: 2, every: 0.07 }), [2.14, 'whoosh', { loud: 0.4 }]],
  cases: [[0.06, 'stamp', { loud: 0.3, rate: 1.3 }], ...row(7, 1, 0.05, 'flap', (i) => ({ loud: 1.2, times: 6, every: 0.032, pan: -0.5 + i * 0.16 })), [1.98, 'coin', { loud: 0.3, rate: 0.5, pan: -0.3 }], [2, 'stamp', { loud: 0.25 }], [2.52, 'flap', { loud: 1.4, rate: 0.6, times: 4, every: 0.05 }]],
  me: [[-0.5, 'swell', { loud: 0.45, sings: true }], [0.36, 'stamp', { loud: 0.25, rate: 1.3 }], ...row(4, 1.28, 0.38, 'lamp', (i) => ({ loud: 0.5, sings: true, pan: -0.4 + i * 0.27 })), ...row(3, 2.48, 0.03, 'beep', (i) => ({ loud: 0.3, rate: 1 + i * 0.25, sings: true }))],
  career: [
    [0.35, 'swell', { loud: 0.4 }], ...row(5, 0.898, 0.029, 'beep', { loud: 0.55, rate: 0.7 }), [1.091, 'beep', { loud: 0.7, rate: 1.4 }], [1.11, 'car', { loud: 0.8, pan: -0.3 }], ...row(4, 1.9, 0.775, 'whoosh', (i) => ({ loud: 0.7, rate: 0.9 + i * 0.08, pan: i % 2 ? 0.4 : -0.4 })),
    [2.3, 'servo', { loud: 0.35, rate: 0.55 }], [4.3, 'car', { loud: 0.9, pan: 0.3 }], [5, 'coin', { loud: 0.4, rate: 0.6 }], [5.02, 'shimmer', { loud: 0.5, sings: true }],
  ],
  proof: [
    ...row(11, -0.05, 0.275, 'lamp', (i) => ({ loud: 0.5, rate: i % 2 ? 1.06 : 1, pan: i % 2 ? 0.25 : -0.25 })), ...row(8, 2.645, 0.018, 'key', (i) => ({ loud: 1, rate: 1 + i * 0.05 })), [3.08, 'riser', { loud: 0.45, rate: 1.4, onward: true }], [3.4, 'strike', { loud: 0.5, sings: true }], [3.42, 'boom', { loud: 0.5 }],
    ...row(9, 3.5, 0.16, 'drip', (i) => ({ loud: 0.55, rate: 0.6 + (i % 4) * 0.09, pan: -0.5 + (i % 5) * 0.25 })), [4.55, 'shimmer', { loud: 0.8, sings: true }],
  ],
  takes: [...row(3, 0.32, 0.44, 'whoosh', (i) => ({ loud: 0.6, rate: 1.15, pan: i % 2 ? 0.5 : -0.5 })), ...row(4, 0.02, 0.44, 'lamp', { loud: 0.3, sings: true }), [1.64, 'plunge', { loud: 0.6, onward: true }]],
  end: [[-0.3, 'swell', { loud: 0.5, rate: 0.7 }], [0, 'boom', { loud: 0.7, rate: 0.7 }], [1.15, 'car', { loud: 0.5, pan: -0.2 }], [1.3, 'whoosh', { loud: 0.4 }], [1.75, 'lamp', { loud: 0.35, sings: true }], [2.7, 'plunge', { loud: 0.7, onward: true }], [3.32, 'shimmer', { loud: 0.7, sings: true }]],
};
