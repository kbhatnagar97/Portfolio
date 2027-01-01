// The songs: fifteen small pieces of jazz with Indian instruments, written for this page. The page plays them itself, note by note.
//
// A bar has 16 steps (four beats of four) unless `steps` says otherwise. Every string below is one bar.
// chords: [what the bass may play, what the piano holds], each lasting `hold` bars.
// bass: which of the chord's bass notes sounds on which step. comp: when the piano plays, x the whole chord, a digit one note of it.
// lead: who sings, and the tune, as note:steps. A dot rests, ~ slides in from the note before. Two singers may answer each other.
// drone: the strings of the tanpura, one a beat. tune: how far the tabla is tuned up from D.
// drums: x loud, o softer, . barely there. swing: how late the off beats come, `swingOn` 2 for eighths, 1 for sixteenths.
const SCALE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const pitch = (name) => 12 * (Number(name.at(-1)) + 1) + SCALE[name[0]] + (name[1] === 'b' ? -1 : name[1] === '#' ? 1 : 0);
const notes = (names) => names.split(' ').map(pitch);

const sing = (bar) => {
  const sung = [];
  let step = 0;
  for (const word of bar.split(' ')) {
    const [name, steps] = word.split(':'), slide = name[0] === '~';
    if (name !== '.') sung.push({ step, steps: Number(steps), note: pitch(slide ? name.slice(1) : name), slide });
    step += Number(steps);
  }
  return { sung, steps: step };
};

const song = ({ chords, lead, drone, steps = 16, hold = 1, tune = 0, swing = 0, swingOn = 1, ...rest }) => ({
  steps, hold, tune, swing, swingOn, ...rest, drone: drone ? notes(drone) : [],
  chords: chords.map(([low, high]) => ({ low: notes(low), high: notes(high) })),
  lead: lead.map(({ by, pan = 0, loud = 1, bars }) => ({ by, pan, loud, bars: bars.map((bar, i) => {
    const { sung, steps: counted } = sing(bar);
    if (counted !== steps) throw new Error(`bar ${i + 1} of the ${by} has ${counted} steps, not ${steps}: ${bar}`);
    return sung;
  }) })),
});
const REST = '.:16';

export const SONGS = {
  // the hole and the Earth: slow, in D minor, a flute over a held string
  horizon: song({
    bpm: 74, hold: 2, swing: 0.12, piano: 'keys',
    chords: [['D2 A2 D3', 'F3 A3 C4 E4'], ['Bb1 F2 Bb2', 'F3 A3 C4 D4'], ['G1 D2 G2', 'F3 A3 Bb3 D4'], ['A1 E2 A2', 'G3 Bb3 D4 E4']],
    bass: '0---------1-----', comp: 'x-------2---1---', drone: 'A2 D3 D3 D2',
    lead: [{ by: 'flute', bars: ['.:4 D5:2 F5:2 A5:8', '~G5:2 A5:2 C6:4 A5:8', '.:4 D5:2 F5:2 G5:6 ~A5:2', 'F5:6 E5:2 D5:8', '.:4 G5:2 Bb5:2 A5:8', '~G5:4 F5:4 G5:2 F5:2 D5:4', 'E5:6 F5:2 E5:4 D5:4', 'C5:4 A4:8 .:4'] }],
    drums: { kick: 'x---------o-----', rim: '--------x-------', shaker: '..o...o...o...o.', te: '-------.------..' },
  }),
  // Hapnin: a city after dark. Walking bass, a ride cymbal, vibraphone
  rooftops: song({
    bpm: 92, swing: 0.66, swingOn: 2, piano: 'keys',
    chords: [['G1 Bb1 D2 B1', 'F3 A3 Bb3 D4'], ['C2 E2 G2 E2', 'E3 A3 Bb3 D4'], ['F2 E2 D2 C2', 'E3 G3 A3 C4'], ['Bb1 D2 F2 F2', 'D3 F3 A3 C4'], ['E2 D2 Bb1 Bb1', 'D3 G3 Bb3 E4'], ['A1 C#2 E2 Eb2', 'C#3 G3 Bb3 E4'], ['D2 C2 A1 C2', 'C3 E3 F3 A3'], ['D2 C2 A1 F#1', 'C3 Eb3 F#3 A3']],
    bass: '0---1---2---3---', comp: '--x-------x-----',
    lead: [{ by: 'vibes', pan: 0.25, bars: ['D5:4 .:2 F5:2 .:2 D5:2 Bb4:4', 'C5:2 .:2 E5:4 D5:2 .:2 A4:4', '.:2 A4:2 C5:4 G5:8', 'F5:2 .:2 D5:4 C5:8', '.:2 Bb4:2 D5:4 G5:4 F5:4', 'E5:4 C#5:4 Bb4:4 G4:4', 'A4:6 F4:2 E5:8', '.:8 Eb5:2 .:2 F#4:4'] }],
    drums: { ride: 'x---x-o-x---x-o-', hat: '----x-------x---', kick: 'x-----o---.-----', rim: '----o-------o-.-' },
  }),
  // Astrolenz: seven beats to the bar, a sitar over a tanpura, tabla
  seven: song({
    bpm: 88, steps: 14, hold: 2, tune: 2, piano: 'vibes',
    chords: [['E2 B1 E2', 'B3 E4 F4 G#4'], ['F1 C2 F2', 'A3 C4 E4 B4'], ['D2 A1 D2', 'F3 A3 C4 E4'], ['E2 B1 E1', 'B3 E4 F4 G#4']],
    bass: '0-----1---2---', comp: '0---1---2-3---', drone: 'B2 E3 E3 E2',
    lead: [{ by: 'sitar', pan: 0.15, bars: ['E5:3 F5:1 E5:2 D5:2 C5:2 B4:4', 'C5:2 D5:2 E5:6 .:4', 'F5:3 E5:1 D5:2 C5:2 D5:2 E5:4', '~C5:4 B4:8 .:2', 'B4:2 C5:2 D5:2 F5:4 E5:4', 'D5:2 C5:2 A4:8 .:2', 'G#4:2 A4:2 B4:2 C5:4 B4:4', 'E4:12 .:2'] }],
    drums: { ge: 'x-----x---o---', na: '--x-o---x---x-', te: '---.-.-.-.-.-.', tin: 'o-----o-------', shaker: 'o-.-.-o-.-o-.-' },
  }),
  // ContextBridge: a question on one side, the answer on the other
  bridge: song({
    bpm: 94, swing: 0.24, piano: 'keys',
    chords: [['A1 E2 A2', 'G3 B3 C4 E4'], ['D2 A1 D2', 'F#3 B3 C4 E4'], ['G1 D2 G2', 'F#3 A3 B3 D4'], ['C2 G1 C2', 'E3 G3 B3 D4'], ['F#1 C2 F#2', 'E3 A3 C4 E4'], ['B1 F#2 B2', 'D#3 A3 C4 F#4'], ['E2 B1 E2', 'D3 F#3 G3 B3'], ['E1 B1 D2', 'D3 G#3 B3 G4']],
    bass: '0------0--2--1--', comp: 'x-----------o---',
    lead: [
      { by: 'keys', pan: -0.7, loud: 1.1, bars: ['E5:2 G5:2 .:2 A5:2 G5:4 E5:4', REST, 'D5:2 F#5:2 .:2 A5:2 F#5:4 D5:4', REST, 'C5:2 E5:2 .:2 F#5:2 E5:4 C5:4', REST, 'B4:2 D5:2 .:2 F#5:2 G5:8', REST] },
      { by: 'vibes', pan: 0.7, bars: [REST, '.:2 A4:2 C5:2 B4:6 F#4:4', REST, '.:2 G4:2 B4:2 D5:6 E5:4', REST, '.:2 F#4:2 A4:2 D#5:6 C5:4', REST, '.:2 G#4:2 B4:2 D5:10'] },
    ],
    drums: { kick: 'x------o--x-----', snare: '----x--.-.--x--.', hat: 'x-o-x-oox-o-x-o-' },
  }),
  // Habit Tracker: one small thing every step, and the keys keep time
  days: song({
    bpm: 104, swing: 0.1, piano: 'keys',
    chords: [['C2 G1 C2', 'Eb3 G3 Bb3 D4'], ['F1 C2 F2', 'Eb3 G3 A3 D4'], ['Bb1 F2 Bb2', 'D3 F3 A3 C4'], ['Eb2 Bb1 Eb2', 'D3 F3 G3 Bb3'], ['Ab1 Eb2 Ab2', 'C3 Eb3 G3 Bb3'], ['D2 Ab1 D2', 'C3 F3 Ab3 D4'], ['G1 D2 G2', 'B2 F3 Ab3 D4'], ['C2 G1 C2', 'Eb3 G3 Bb3 D4']],
    bass: '0--0--2---0---1-', comp: '--x-----x--x----',
    lead: [{ by: 'vibes', pan: 0.2, bars: ['G4:2 C5:2 D5:2 Eb5:3 D5:3 C5:4', 'A4:2 C5:2 D5:2 F5:3 D5:3 C5:4', 'F4:2 Bb4:2 C5:2 D5:3 C5:3 Bb4:4', 'G4:2 Bb4:2 C5:2 D5:6 .:4', 'G4:2 C5:2 Eb5:2 G5:3 Eb5:3 C5:4', 'F4:2 Ab4:2 C5:2 F5:3 D5:3 C5:4', 'B4:2 D5:2 F5:2 Ab5:3 G5:3 F5:4', 'Eb5:2 D5:2 C5:2 G4:6 .:4'] }],
    drums: { kick: 'x---o---x---o---', snap: '----x-------x---', key: 'o--.o-.-o--.o-.o', shaker: '.-o-.-o-.-o-.-o-' },
  }),
  // VideoNote: an old tape, a piano with felt on its hammers
  rewind: song({
    bpm: 80, hold: 2, swing: 0.3, piano: 'felt',
    chords: [['G1 D2 G2', 'F3 A3 Bb3 D4'], ['Eb2 Bb1 Eb2', 'F3 G3 Bb3 D4'], ['C2 G1 C2', 'Eb3 G3 Bb3 D4'], ['D2 A1 D2', 'C3 F#3 A3 F4']],
    bass: '0-----0---1-----', comp: 'x-------x---2---',
    lead: [{ by: 'felt', pan: 0.1, loud: 1.2, bars: ['.:2 D5:2 F5:2 D5:2 G5:6 F5:2', 'D5:4 Bb4:4 C5:2 D5:6', '.:2 D5:2 F5:2 G5:2 Bb5:6 G5:2', 'F5:4 D5:12', '.:2 C5:2 Eb5:2 C5:2 G5:6 Eb5:2', 'D5:4 C5:4 Bb4:2 C5:6', '.:2 A4:2 C5:2 F5:2 D5:8', 'C5:4 A4:4 F#4:6 .:2'] }],
    drums: { kick: 'x-----o-x-------', snare: '----x-------x-.-', hat: 'o-.-o-.-o-.-o-..' },
  }),
  // Mitthu: five notes, a flute and a tabla that will not sit still
  namaste: song({
    bpm: 100, swing: 0.1, tune: 3, piano: 'keys',
    chords: [['F1 C2 F2', 'E3 G3 A3 C4'], ['D2 A1 D2', 'F3 A3 C4 E4'], ['G1 D2 G2', 'F3 A3 Bb3 D4'], ['C2 G1 C2', 'E3 A3 Bb3 D4'], ['F1 C2 F2', 'E3 G3 A3 C4'], ['A1 E2 A2', 'E3 G3 C4 E4'], ['Bb1 F2 Bb2', 'D3 F3 A3 C4'], ['C2 G1 C2', 'E3 A3 Bb3 D4']],
    bass: '0-----0-1---2---', comp: 'x-----x---x-----', drone: 'C3 F3 F3 F2',
    lead: [{ by: 'flute', bars: ['C5:2 D5:2 F5:4 A5:2 G5:2 F5:4', 'D5:2 F5:2 G5:4 F5:8', 'G5:2 A5:2 C6:4 A5:2 G5:2 F5:4', 'G5:6 ~A5:2 G5:4 .:4', 'C5:2 D5:2 F5:4 A5:2 C6:2 A5:4', 'G5:2 F5:2 G5:4 A5:8', 'D6:3 C6:1 A5:4 G5:2 A5:2 F5:4', 'G5:4 D5:2 C5:6 .:4'] }],
    drums: { ge: 'x-o-------.-x-o-', na: 'x---x---x-----x-', te: '--.---o-.-o-..-.', tin: '------x-----o---', shaker: 'o-.-o-.-o-.-o-.-' },
  }),
  // Two Cents: a blues that asks, and answers
  toss: song({
    bpm: 100, swing: 0.66, swingOn: 2, piano: 'keys',
    chords: [['Bb1 D2 F2 D2', 'D3 G3 Ab3 C4'], ['Eb2 Db2 C2 B1', 'Db3 F3 G3 Bb3'], ['Bb1 C2 Db2 Ab1', 'D3 G3 Ab3 C4'], ['G1 B1 D2 Db2', 'B2 F3 Bb3 D4'], ['C2 Eb2 G2 Gb2', 'Eb3 G3 Bb3 D4'], ['F2 Eb2 C2 B1', 'Eb3 G3 A3 D4'], ['Bb1 D2 F2 Gb2', 'D3 G3 Ab3 C4'], ['F2 Eb2 C2 A1', 'Eb3 A3 C4 Ab4']],
    bass: '0---1---2---3---', comp: '------x-------x-',
    lead: [
      { by: 'keys', pan: -0.4, loud: 1.1, bars: ['F4:2 .:2 Ab4:2 .:2 Bb4:2 .:2 Db5:4', REST, 'F4:2 .:2 Ab4:2 .:2 Bb4:2 .:2 E5:4', REST, 'G4:2 .:2 Bb4:2 .:2 D5:2 .:2 F5:4', REST, 'Ab5:4 G5:4 F5:4 D5:4', REST] },
      { by: 'vibes', pan: 0.4, bars: [REST, '.:4 Db5:2 .:2 Bb4:8', REST, '.:4 B4:2 .:2 Bb4:2 .:2 G4:4', REST, '.:4 D5:2 .:2 A4:2 .:2 F4:4', REST, '.:4 Ab4:4 F4:8'] },
    ],
    drums: { ride: 'x---x-o-x---x-o-', hat: '----x-------x---', kick: 'o-------o-----.-', brush: '--.---.---.-o---' },
  }),
  // the board, the robots and the control room: a machine that grooves
  departures: song({
    bpm: 98, hold: 2, swing: 0.14, piano: 'keys',
    chords: [['A1 E2 A2 G2', 'G3 B3 C4 E4'], ['F1 C2 F2 E2', 'A3 B3 C4 E4'], ['D2 A1 D2 C2', 'F3 A3 C4 E4'], ['E1 B1 E2 D2', 'D3 G#3 B3 G4']],
    bass: '0--0--2-0-3---1-', comp: '---x--x----x----',
    lead: [{ by: 'sitar', pan: -0.2, loud: 0.9, bars: ['A4:1 .:1 C5:1 .:1 D5:2 E5:4 G5:2 E5:4', 'D5:2 C5:2 A4:4 .:8', 'A4:1 .:1 C5:1 .:1 D5:2 E5:4 B5:2 A5:4', 'G5:2 E5:2 C5:4 .:8', 'D5:1 .:1 F5:1 .:1 A5:2 G5:4 F5:2 E5:4', 'D5:2 C5:2 A4:4 .:8', 'B4:1 .:1 D5:1 .:1 F5:2 E5:4 D5:2 B4:4', 'G#4:8 .:8'] }],
    drums: { kick: 'x--o----x-o-----', snare: '----x--.----x-.-', hat: 'xoo.xoo.xoo.xo.o', flap: '--.--.--.--.-.--' },
  }),
  // client work: paper, brushes, daylight
  paper: song({
    bpm: 84, swing: 0.3, piano: 'felt',
    chords: [['Eb2 Bb1 Eb2', 'F3 G3 Bb3 D4'], ['G1 D2 G2', 'F3 A3 Bb3 D4'], ['C2 G1 C2', 'Eb3 G3 Bb3 D4'], ['F1 C2 F2', 'Eb3 G3 A3 D4'], ['Bb1 F2 Bb2', 'D3 F3 A3 C4'], ['Bb1 F2 Ab2', 'D3 G3 Ab3 C4'], ['Eb2 Bb1 Eb2', 'F3 G3 Bb3 D4'], ['Ab1 Eb2 Ab2', 'C3 F3 Gb3 Bb3']],
    bass: '0-------1-----2-', comp: 'x-----2-x---1---',
    lead: [{ by: 'keys', pan: 0.15, loud: 1.1, bars: ['Bb4:4 D5:4 F5:6 D5:2', 'G5:4 F5:4 D5:8', '.:2 Eb5:2 D5:4 C5:4 Bb4:4', 'C5:4 A4:4 G4:8', 'F4:4 A4:4 C5:6 D5:2', 'Ab4:4 C5:4 Bb4:8', '.:2 G4:2 Bb4:4 D5:4 F5:4', 'Eb5:4 C5:4 Bb4:8'] }],
    drums: { brush: 'o-.-x-.-o-.-x-..', kick: 'o-------.-o-----', rim: '------------.---' },
  }),
  // hello: a warm ballad in C
  hello: song({
    bpm: 76, swing: 0.3, piano: 'felt',
    chords: [['C2 G1 C2', 'E3 G3 B3 D4'], ['A1 E2 A2', 'G3 B3 C4 E4'], ['D2 A1 D2', 'F3 A3 C4 E4'], ['G1 D2 G2', 'F3 A3 B3 E4'], ['E2 B1 E2', 'D3 G3 B3 D4'], ['A1 E2 G2', 'C#3 G3 Bb3 E4'], ['D2 A1 D2', 'F3 A3 C4 E4'], ['Db2 Ab1 Db2', 'F3 G3 B3 Eb4']],
    bass: '0---------1---2-', comp: 'x---2---3---1---',
    lead: [{ by: 'flute', bars: ['E5:6 D5:2 G5:8', '~E5:4 C5:4 B4:8', 'D5:6 C5:2 F5:6 E5:2', 'E5:4 D5:4 B4:8', 'G5:6 F#5:2 B5:8', 'A5:4 G5:4 E5:2 C#5:6', 'D5:4 F5:4 A5:6 G5:2', 'G5:4 Eb5:4 .:8'] }],
    drums: { brush: 'o---x---o---x-.-', kick: 'o---------.-----', shaker: '--.---.---.---.-' },
  }),
  // the career: uphill, fast, a sitar at the wheel
  uphill: song({
    bpm: 116, swing: 0.55, swingOn: 2, tune: 3, piano: 'keys',
    chords: [['F1 Ab1 C2 B1', 'Eb3 G3 Ab3 C4'], ['Bb1 D2 F2 E2', 'D3 G3 Ab3 C4'], ['Eb2 D2 Bb1 G1', 'D3 F3 G3 Bb3'], ['Ab1 C2 Eb2 D2', 'C3 Eb3 G3 Bb3'], ['Db2 C2 Bb1 Ab1', 'F3 Ab3 C4 Eb4'], ['G1 Bb1 Db2 Db2', 'F3 G3 Bb3 Db4'], ['C2 Bb1 G1 E1', 'E3 G3 Bb3 Db4'], ['F1 Ab1 C2 E2', 'Eb3 G3 Ab3 C4']],
    bass: '0---1---2---3---', comp: '--x---x-------x-',
    lead: [{ by: 'sitar', pan: 0.1, bars: ['C5:2 Eb5:2 F5:4 Ab5:2 G5:2 F5:4', 'D5:2 F5:2 Ab5:4 G5:8', 'Bb4:2 D5:2 F5:4 G5:2 F5:2 D5:4', 'Eb5:2 C5:2 G5:4 Eb5:8', 'F5:2 Ab5:2 C6:4 Ab5:2 F5:2 Eb5:4', 'Db5:2 F5:2 G5:4 Bb5:8', 'E5:2 G5:2 Bb5:4 Ab5:2 G5:2 E5:4', 'F5:8 .:8'] }],
    drums: { ride: 'x---x-o-x---x-o-', kick: 'x---o---x---o-o-', snare: '----o--.----x-.-', hat: '----x-------x---', na: '--.---.---.-o-.-' },
  }),
  // the awards: gold, slow, everything rings
  gold: song({
    bpm: 70, hold: 2, swing: 0.1, piano: 'keys',
    chords: [['Ab1 Eb2 Ab2', 'G3 Bb3 C4 Eb4'], ['F1 C2 F2', 'Eb3 G3 Ab3 C4'], ['Db2 Ab1 Db2', 'F3 Ab3 C4 Eb4'], ['Eb2 Bb1 Eb2', 'Db3 F3 Ab3 C4']],
    bass: '0-----------1---', comp: 'x---0-1-2-3-2-1-',
    lead: [{ by: 'vibes', loud: 1.1, bars: ['Eb5:4 G5:4 Bb5:8', '~C6:6 Bb5:2 G5:8', 'Ab5:4 G5:4 Eb5:8', 'C5:4 Eb5:12', 'F5:4 Ab5:4 C6:8', 'Bb5:6 Ab5:2 F5:8', 'G5:4 F5:4 Db5:8', 'Eb5:16'] }],
    drums: { ride: 'o-------.-------', kick: 'o---------------', shaker: '----.-------.---' },
  }),
  // what he writes: a waltz on ribbons
  ribbons: song({
    bpm: 92, steps: 12, hold: 2, swing: 0.1, piano: 'keys',
    chords: [['C2 G1 C2', 'Eb3 G3 Bb3 D4'], ['Ab1 Eb2 Ab2', 'C3 Eb3 G3 Bb3'], ['F1 C2 F2', 'Eb3 G3 Ab3 C4'], ['G1 D2 G2', 'B2 F3 Ab3 D4']],
    bass: '0-------1---', comp: '0-1-2-3-2-1-',
    lead: [{ by: 'flute', bars: ['G5:6 Eb5:2 D5:4', 'C5:8 .:4', 'Eb5:6 G5:2 C6:4', 'Bb5:8 .:4', 'Ab5:6 G5:2 F5:4', 'G5:4 F5:2 Eb5:6', 'D5:6 F5:2 Ab5:4', 'G5:8 .:4'] }],
    drums: { ride: 'x---x-o-x---', hat: '----x-------', kick: 'o-----------', brush: '--------o-.-' },
  }),
  // back at the hole: the first tune again, and now it is in D major
  home: song({
    bpm: 74, hold: 2, swing: 0.12, piano: 'keys',
    chords: [['D2 A2 D3', 'F#3 A3 C#4 E4'], ['B1 F#2 B2', 'D3 F#3 A3 C#4'], ['G1 D2 G2', 'F#3 A3 B3 D4'], ['A1 E2 A2', 'G3 B3 D4 F#4']],
    bass: '0---------1-----', comp: 'x-------2---1---', drone: 'A2 D3 D3 D2',
    lead: [{ by: 'flute', bars: ['.:4 D5:2 F#5:2 A5:8', '~G5:2 A5:2 C#6:4 A5:8', '.:4 D5:2 F#5:2 G5:6 ~A5:2', 'F#5:6 E5:2 D5:8', '.:4 G5:2 B5:2 A5:8', '~G5:4 F#5:4 G5:2 F#5:2 D5:4', 'E5:6 F#5:2 E5:4 D5:4', 'D5:12 .:4'] }],
    drums: { kick: 'x---------o-----', rim: '--------x-------', shaker: '..o...o...o...o.', ride: '----o-------o---' },
  }),
};
