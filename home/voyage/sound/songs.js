// The songs: nine grooves written for this page, between Afrobeats, afro house and a little amapiano, with the chords of a jazz band.
// The page plays them itself, note by note, so they can follow the scroll. One tune, THEME, comes back in different clothes and goes home at the end.
//
// A bar has 16 steps, four beats of four. Every string below is one bar, and a list of bars goes round and round.
// chords: one a bar, [what the bass may play, what the piano holds].
// bass and comp: a digit is one note of the chord, x the whole chord played hard, o softly.
// drums: x loud, o softer, . barely there. They come in three layers.
//   bed is what plays while someone reads: the beat itself, which never stops. groove comes in when they scroll. lead comes on top when they keep going.
// riffs: figures made of the notes of the chord, so they fit whatever chord is playing. up: how many half steps above the piano. A letter a to d is note 0 to 3 damped with the palm.
// tunes: written out, as note:steps. A dot rests. They belong to the lead, or to the groove if they say so: those are the piano's answers, written the way a player would improvise them.
// swing: how late every second sixteenth comes, as a share of a step. fill: what the hand drums do at the end of every eight bars.
export const STEPS = 16;

const SCALE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const pitch = (name) => 12 * (Number(name.at(-1)) + 1) + SCALE[name[0]] + (name[1] === 'b' ? -1 : name[1] === '#' ? 1 : 0);
const notes = (names) => names.split(' ').map(pitch);
const chord = (low, high) => ({ low: notes(low), high: notes(high) });

const sing = (bar, by, up) => {
  const sung = [];
  let step = 0;
  for (const word of bar.split(' ')) {
    const [name, steps] = word.split(':');
    if (name !== '.') sung.push({ step, steps: Number(steps), note: pitch(name) + up });
    step += Number(steps);
  }
  if (step !== STEPS) throw new Error(`a bar of the ${by} has ${step} steps, not ${STEPS}: ${bar}`);
  return sung;
};
const checked = (bars, what) => bars.map((bar) => { if (bar.length !== STEPS) throw new Error(`a bar of the ${what} has ${bar.length} steps: ${bar}`); return bar; });
const layer = (rows = {}) => Object.fromEntries(Object.entries(rows).map(([name, bars]) => [name, checked(bars, name)]));

const song = ({ tonic, chords, bass, comp, drums, riffs = [], tunes = [], swing = 0, ...rest }) => ({
  ...rest, swing, tonic: pitch(tonic), chords,
  bass: { ...bass, bars: checked(bass.bars, 'bass') }, comp: checked(comp, 'piano'),
  drums: { bed: layer(drums.bed), groove: layer(drums.groove), lead: layer(drums.lead) },
  riffs: riffs.map(({ up = 0, loud = 1, pan = 0, layer: when = 'groove', bars, ...riff }) => ({ ...riff, up, loud, pan, layer: when, bars: checked(bars, riff.by) })),
  tunes: tunes.map(({ up = 0, loud = 1, pan = 0, layer: when = 'lead', by, bars }) => ({ by, loud, pan, layer: when, bars: bars.map((bar) => sing(bar, by, up)) })),
});

const REST = '.:16', _ = '----------------';
const answers = (bars) => ({ by: 'bark', layer: 'groove', pan: 0.1, loud: 0.9, bars: [REST, REST, REST, REST, ...bars] }); // the electric piano answers the tune in the second half of every eight bars
const CLAVE = 'x--x--x---x-x---', CLAVE_TURNED = '--x-x---x--x--x-'; // three strokes then two, and the other way round

// The tune of the whole road, in D. Five notes, so it can be hummed. The minor one opens the road, the major one closes it
const THEME = {
  minor: ['.:2 A4:2 C5:2 .:1 D5:3 C5:2 A4:4', '.:2 G4:2 A4:2 .:1 F4:5 D4:4', '.:2 A4:2 C5:2 .:1 D5:3 F5:2 E5:4', 'D5:3 C5:3 A4:6 .:4'],
  major: ['.:2 A4:2 B4:2 .:1 D5:3 B4:2 A4:4', '.:2 F#4:2 A4:2 .:1 E4:5 D4:4', '.:2 A4:2 B4:2 .:1 D5:3 F#5:2 E5:4', 'D5:3 B4:3 A4:6 .:4'],
};

// ---- the chords, each with its ninth or eleventh and without its root, which the bass has ----
const Dm9 = chord('D2 A2 D3 C3', 'F3 A3 C4 E4'), Bbmaj9 = chord('Bb1 F2 Bb2 A2', 'D3 F3 A3 C4'), Gm11 = chord('G1 D2 G2 F2', 'F3 Bb3 C4 D4'), A7sus = chord('A1 E2 A2 G2', 'G3 A3 D4 E4');
const Fmaj9 = chord('F1 C2 F2 E2', 'E3 G3 A3 C4'), C9sus = chord('C2 G2 C3 Bb2', 'F3 G3 Bb3 D4');
const Am9 = chord('A1 E2 A2 G2', 'G3 B3 C4 E4'), Fmaj9high = chord('F1 C2 F2 E2', 'A3 C4 E4 G4'), Em11 = chord('E2 B2 E3 D3', 'G3 A3 B3 D4');
const Amaj9 = chord('A1 E2 A2 G#2', 'G#3 B3 C#4 E4'), Fsm9 = chord('F#1 C#2 F#2 E2', 'A3 C#4 E4 G#4'), Dmaj9 = chord('D2 A2 D3 C#3', 'F#3 A3 C#4 E4');
const E9sus = chord('E2 B2 E3 D3', 'A3 B3 D4 F#4'), Csm9 = chord('C#2 G#2 C#3 B2', 'E3 G#3 B3 D#4'), E9 = chord('E2 B2 E3 D3', 'G#3 B3 D4 F#4');
const D69 = chord('D2 A2 D3 B2', 'F#3 A3 B3 E4'), Gmaj9 = chord('G1 D2 G2 F#2', 'F#3 A3 B3 D4'), Bm9 = chord('B1 F#2 B2 A2', 'A3 C#4 D4 F#4');
const A11 = chord('A1 E2 A2 G2', 'G3 B3 D4 E4'), A9 = chord('A1 E2 A2 G2', 'G3 B3 C#4 E4'), Em9 = chord('E2 B2 E3 D3', 'G3 B3 D4 F#4');
const Fs7sus = chord('F#1 C#2 F#2 E2', 'E3 B3 C#4 F#4'), Fs7 = chord('F#1 C#2 F#2 E2', 'E3 A#3 C#4 F#4'), Cmaj9 = chord('C2 G2 C3 B2', 'E3 G3 B3 D4');
const D9sus = chord('D2 A2 D3 C3', 'G3 A3 C4 E4'), D9 = chord('D2 A2 D3 C3', 'F#3 A3 C4 E4'), Bm7 = chord('B1 F#2 B2 A2', 'A3 B3 D4 F#4');
const B7sus = chord('B1 F#2 B2 A2', 'A3 B3 E4 F#4'), B7 = chord('B1 F#2 B2 A2', 'A3 B3 D#4 F#4'), Fsm11 = chord('F#1 C#2 F#2 E2', 'A3 B3 C#4 E4');

// What the hand drums do in the second half of a bar that leads somewhere
export const FILLS = {
  congas: { tip: 'oo------', conga: '--xo-o--', tumba: '-----ox-', slap: '-------x' },
  talk: { talkLow: 'x-o-----', talkUp: '---x-x--', talkHigh: '------xx', tip: '-o------' },
  djembe: { djun: 'x-------', djembe: '-ooo-oo-', djslap: '----x--x' },
  // on the way into another song, whatever the song
  away: { snare: '....ooox', talkUp: '----x-x-' },
};

export const SONGS = {
  // the black hole: a bloom in D minor, the gentlest of the nine, but the beat is there from the first bar. The tune comes at half speed on a thumb piano
  bloom: song({
    bpm: 104, tonic: 'D2', swing: 0.08, fill: 'talk',
    chords: [Dm9, Dm9, Bbmaj9, Bbmaj9, Gm11, Gm11, A7sus, A7sus],
    bass: { by: 'log', bars: ['0-----0--0--1---', '0-----0--0-3-2--'] },
    comp: ['o-----o---------', '------1--o--3---'],
    drums: {
      bed: { kick: ['o-----o---o-----', 'o-----o---o-----', 'o-----o---o-----', 'o-----o---o--o--'], shaker: ['x.o.x.o.x.o.x.o.'], rim: [CLAVE], tip: ['--o---o---o---o.', '--o---o-o-o---o.'] },
      groove: { snap: ['----x-------x---'], shekere: ['o.o.o.o.o.o.o.oo'], conga: ['------------o-o-', '-------o----o-o-'], tumba: [_, '----------o-----'] },
      lead: { bellLow: [_, _, _, 'x-----x-----x---'], talkLow: [_, _, _, _, _, _, _, 'x--x------------'], talkUp: [_, _, _, _, _, _, _, '------x---x-----'] },
    },
    riffs: [{ by: 'marimba', pan: -0.2, loud: 0.8, bars: ['0--1--2-0--1--3-', '0--1--2-3--2--1-'] }],
    tunes: [{ by: 'kalimba', up: 12, bars: ['.:4 A4:4 C5:4 D5:4', '.:2 C5:6 A4:8', '.:4 G4:4 A4:4 .:2 F4:2', '.:2 D4:10 .:4', '.:4 A4:4 C5:4 D5:4', '.:2 F5:6 E5:8', 'D5:6 C5:6 A4:4', REST] }],
  }),
  // the Earth and Hapnin: the flight starts, the beat drops, and a guitar plays the tune in F
  liftoff: song({
    bpm: 108, tonic: 'F2', swing: 0.14, fill: 'congas',
    chords: [Fmaj9, Dm9, Bbmaj9, C9sus],
    bass: { by: 'log', bars: ['0--0---1--0---2-', '0--0---1--0-3-2-'] },
    comp: ['---x--o-----o---', '---x--o---o--o--'],
    drums: {
      bed: { kick: ['x--o--x---x-----', 'x--o--x---x--o--', 'x--o--x---x-----', 'x--o--x--ox--o--'], shaker: ['x.o.x.o.x.o.x.o.'], tip: ['o-o---o-o-o-----', 'o-o---o-o-o---o-'] },
      groove: {
        rim: [CLAVE], claps: ['----x-------x---'], shekere: ['x.o.x.o.x.o.x.oo'],
        slap: ['----x-----------', '----x--------o--'], conga: ['------------x-o-', '-------o----x-o-'], tumba: [_, '----------o-----'],
      },
      lead: {
        talkLow: [_, _, _, _, 'x--x------------', _, 'x--x------------', _], talkUp: [_, _, _, _, '------x---------', _, '------x---x-----', _],
        talkHigh: [_, _, _, _, '----------x-x---', _, '------------x-x-', '--------------x-'],
      },
    },
    riffs: [
      { by: 'kalimba', up: 12, pan: 0.1, bars: ['3-2-1-3-2-1-3-2-', '1-3-2-1-3-2-1-3-'] },
      { by: 'horns', up: 12, layer: 'lead', bars: [_, _, _, '----------x--x--', '---x--x---------', _, '---x--x---------', '----------x-x-x-'] },
    ],
    tunes: [
      { by: 'guitar', up: 3, bars: [...THEME.major, REST, REST, REST, REST] },
      answers(['.:2 A4:1 C5:1 E5:2 D5:2 C5:2 A4:2 G4:4', '.:3 F4:1 A4:2 C5:2 E5:3 D5:5', '.:2 D5:1 C5:1 A4:2 F4:2 G4:2 A4:2 C5:4', 'D5:2 Bb4:2 G4:2 E4:2 F4:1 G4:1 A4:1 B4:1 C5:4']),
    ],
  }),
  // Astrolenz and ContextBridge: afro house under the stars, four on the floor and a marimba in A minor
  stargaze: song({
    bpm: 106, tonic: 'A2', swing: 0.06, fill: 'congas',
    chords: [Am9, Am9, Fmaj9high, Fmaj9high, Dm9, Dm9, Em11, Em11],
    bass: { by: 'sub', bars: ['0-----0--0--1---', '0-----0--0-3-2--', '0-----0--0--1---', '0-----0--0-3-2--', '0-----0--0--1---', '0-----0--0-3-2--', '0-----0--0--1---', '0--0--1--3--2-1-'] },
    comp: ['x--o------o-----', '---o--o-----o---'],
    drums: {
      bed: { kick: ['x---o---x---o---', 'x---o---x---o---', 'x---o---x---o---', 'x---o---x---o-o-'], shaker: ['o.x.o.x.o.x.o.x.'], tip: ['o-----o-o-------', 'o-----o-o-----o-'] },
      groove: {
        openhat: ['--o---o---o---o-'], claps: ['----x-------x---', '----x-------x--.'], rim: ['--o--o----o--o--'],
        conga: ['---o--o----o-xo-', '---o--o---o--x-o'], tumba: [_, '-------------o--'],
      },
      lead: { bell: [_, _, _, _, 'x-----x-----x---'], bellLow: [_, _, _, _, '---x-----x----x-'] },
    },
    riffs: [{ by: 'kalimba', up: 12, pan: 0.1, bars: ['0--2--3-0--2--1-', '0--2--3-1--3--2-'] }],
    tunes: [
      { by: 'marimba', up: 0, bars: ['E5:3 D5:3 C5:2 .:2 A4:2 C5:4', 'D5:3 E5:5 .:8', 'E5:3 D5:3 C5:2 .:2 A4:2 C5:4', 'G5:3 E5:5 .:8', REST, REST, REST, REST] },
      answers(['.:2 F4:1 A4:1 C5:2 E5:2 D5:4 C5:2 A4:2', '.:4 E5:1 F5:1 E5:2 C5:2 D5:6', '.:2 G4:1 B4:1 D5:2 A5:2 G5:4 E5:2 D5:2', 'B4:2 D5:2 E5:2 G5:2 G#5:1 A5:1 .:2 E5:4']),
    ],
  }),
  // Habit Tracker and VideoNote: a bright morning in A, highlife guitar, finger snaps
  daily: song({
    bpm: 110, tonic: 'A2', swing: 0.12, fill: 'congas',
    chords: [Amaj9, Fsm9, Dmaj9, E9sus, Amaj9, Csm9, Dmaj9, E9],
    bass: { by: 'log', bars: ['0---1--0--2---1-', '0---1--0--2-3-2-'] },
    comp: ['x-----o--o------', '--o---o-----o---'],
    drums: {
      bed: { kick: ['x-----x---x-----', 'x-----x--ox-----', 'x-----x---x-----', 'x--o--x--ox-----'], shaker: ['x.o.x.o.x.o.x.o.'], tip: ['o---o---o---o---', 'o---o---o---o-o-'] },
      groove: {
        snap: ['----x-------x---'], rim: [CLAVE_TURNED], shekere: ['o.x.o.x.o.x.o.xo'],
        conga: ['--x---o---x---oo'], tumba: [_, '------------o---'],
      },
      lead: { bell: [_, _, _, _, 'x--x--x--x--x-x-', _, 'x--x--x--x--x-x-', _] },
    },
    riffs: [
      { by: 'guitar', muted: 'chuck', up: 12, pan: 0, bars: [_, _, _, _, '0-cd-2-b-cd-2-3-', '0-cd-2-b-cd-2-1-', '0-cd-2-b-cd-2-3-', '3-cb-2-a-bc-3-2-'] },
      { by: 'horns', up: 12, layer: 'lead', bars: [_, _, _, '--------x--x----', _, _, _, '--------x--x-x--'] },
      { by: 'kalimba', up: 12, layer: 'lead', bars: ['------3-----2---', _, '------3-----1---', _, _, _, _, _] },
    ],
    tunes: [{ by: 'guitar', bars: ['C#5:2 E5:2 .:1 C#5:2 B4:1 A4:2 .:2 B4:2 C#5:2', 'A4:3 F#4:3 A4:2 .:8', 'F#5:2 E5:2 .:1 D5:2 C#5:1 B4:2 .:2 A4:2 B4:2', 'B4:3 A4:3 B4:2 .:8', REST, REST, REST, REST] }],
  }),
  // Mitthu and Two Cents: a marimba calls, a talking drum answers, in D
  parrot: song({
    bpm: 112, tonic: 'D2', swing: 0.12, fill: 'talk',
    chords: [D69, D69, Gmaj9, Gmaj9, Bm9, E9, A11, A9],
    bass: { by: 'log', bars: ['0--0--1---0-2---', '0--0--1--3-2-0--'] },
    comp: ['---x--o---o-----', '---x--o-----o-o-'],
    drums: {
      bed: { kick: ['x--x--x---x--o--', 'x--x--x---x-----', 'x--x--x---x--o--', 'x--x--x---x-x---'], shaker: ['o.o.o.o.o.o.o.o.'], tip: ['o-o-----o-o-----', 'o-o-----o-o---o-'] },
      groove: {
        claps: ['----x-------x---'], rim: [CLAVE], shekere: ['x.o.x.oox.o.x.o.'],
        conga: ['------o------xo-'], slap: ['---------x------'],
      },
      lead: {
        talkLow: [_, 'x--x----x-------', _, 'x--x------------', _, _, _, _], talkUp: [_, '------x---x-----', _, '------x-x-------', _, _, _, _],
        talkHigh: [_, '------------x-x-', _, '----------x-x-x-', _, _, _, _], talkDown: [_, _, _, _, _, _, _, '------------x---'],
      },
    },
    riffs: [
      { by: 'guitar', muted: 'chuck', up: 12, pan: 0, loud: 0.8, bars: ['0-c-3--c-1-c-3--', '0-c-3--c-1-d-2--'] },
      { by: 'horns', up: 12, layer: 'lead', bars: [_, _, _, _, '--------x-------', '--------x-------', 'x--x------------', '--x--x--x-------'] },
    ],
    tunes: [{ by: 'marimba', bars: ['F#5:1 .:1 F#5:1 .:1 E5:2 D5:2 .:8', REST, 'B5:1 .:1 B5:1 .:1 A5:2 G5:2 .:8', REST, 'F#5:2 D5:2 B4:2 D5:2 F#5:2 A5:2 F#5:4', 'G#5:2 E5:2 D5:2 E5:2 G#5:2 B5:2 G#5:4', 'A5:3 G5:3 E5:2 D5:3 E5:5', 'C#5:2 E5:2 A4:4 .:8'] }],
  }),
  // the board, the robots and the control room: a machine that grooves, in B minor. The log drum leads, and the tune comes back on a marimba
  machine: song({
    bpm: 113, tonic: 'B2', swing: 0.04, fill: 'djembe',
    chords: [Bm9, Bm9, Gmaj9, Gmaj9, Em9, Em9, Fs7sus, Fs7],
    bass: { by: 'log', bars: ['0--0--0-----2-1-', '0--0--0---3-2-0-', '0--0--0-----2-1-', '0--0-0--2--3--2-'] },
    comp: ['o---------------', '------o--o------'],
    drums: {
      bed: { kick: ['x-----x-----x---', 'x-----x---x-x---', 'x-----x-----x---', 'x--o--x---x-x---'], shaker: ['xoxoxoxoxoxoxoxo'], tumba: ['---o------o-----', '---o------o--o--'] },
      groove: {
        claps: ['--------x-------'], rim: ['--x--x--x--x--x-'], shekere: ['o.x.o.x.o.x.o.x.'],
        openhat: [_, '--------------o-'], djembe: [_, _, '-----o-----o-oo-', _],
      },
      lead: { bell: [_, _, _, _, 'x--x--x--x--x-x-', 'x--x--x--x--x---'], djslap: [_, _, _, _, _, '--------------x-', _, '----------x--x--'] },
    },
    riffs: [
      { by: 'kalimba', up: 12, pan: 0.1, bars: ['--3--2--3--2--1-', '--3--2--3--1--2-'] },
      { by: 'horns', up: 12, layer: 'lead', bars: [_, _, _, _, '---x--x---------', _, '---x--x---------', 'x--x--x--x-x----'] },
    ],
    tunes: [
      { by: 'marimba', up: -3, bars: [...THEME.minor, REST, REST, REST, REST] },
      answers(['.:2 G4:1 B4:1 D5:2 F#5:3 E5:3 D5:4', '.:3 B4:1 D5:2 E5:2 G5:2 F#5:6', '.:2 B4:1 C#5:1 E5:2 F#5:2 E5:2 C#5:2 B4:4', 'A#4:2 C#5:2 E5:2 G5:2 F#5:2 E5:1 C#5:1 A#4:4']),
    ],
  }),
  // client work and the photo: warm and wide, in G. A guitar sings, horns swell behind it
  hello: song({
    bpm: 106, tonic: 'G2', swing: 0.1, fill: 'congas',
    chords: [Gmaj9, Em9, Cmaj9, D9sus, Bm7, Em9, Am9, D9],
    bass: { by: 'sub', bars: ['0-----0---1-----', '0-----0---1-3-2-', '0-----0---1-----', '0-----0---1-3-2-', '0-----0---1-----', '0-----0---1-3-2-', '0---1---3---2---', '0---3---1--2-3-2'] }, // the last two bars walk
    comp: ['x-----o---------', 'o--------o--o---'],
    drums: {
      bed: { kick: ['x-----o---x-----', 'x-----o---x--o--', 'x-----o---x-----', 'x--o--o---x--o--'], shaker: ['o.o.o.o.o.o.o.o.'], tip: ['--o---o---o-----', '--o---o---o---o-'] },
      groove: {
        snap: ['----x-------x---'], rim: ['------o-------o-'], shekere: ['o.o.o.o.o.o.o.o.'],
        conga: ['--------------o-', '------------o-o-'],
      },
      lead: { bellLow: [_, _, _, _, _, _, _, 'x-----x---x-----'] },
    },
    riffs: [
      { by: 'brass', up: 12, layer: 'lead', bars: [_, _, _, _, '------x---------', _, '------x---------', _] },
    ],
    tunes: [
      { by: 'guitar', bars: ['.:2 B4:4 D5:2 E5:4 D5:4', 'B4:6 G4:6 .:4', '.:2 E5:4 G5:2 F#5:4 E5:4', 'D5:6 A4:6 .:4', REST, REST, REST, REST] },
      answers(['.:2 D5:1 F#5:1 A5:3 F#5:3 D5:2 B4:4', '.:3 G4:1 B4:2 D5:2 F#5:3 E5:5', '.:2 C5:1 E5:1 G5:2 E5:2 C5:2 B4:2 A4:4', 'F#4:2 A4:2 C5:2 E5:2 Eb5:1 D5:1 B4:2 A4:4']),
    ],
  }),
  // the career and the awards: the race. Fastest and fullest, in E minor, and the horns have the tune
  race: song({
    bpm: 116, tonic: 'E2', swing: 0.12, fill: 'djembe',
    chords: [Em9, Cmaj9, Am9, B7sus, Em9, Cmaj9, D9sus, B7],
    bass: { by: 'log', bars: ['0--0--0-1--0--2-', '0--0--0-1--3-2-0'] },
    comp: ['---x--o---x--o--', '---x--o-----x---'],
    drums: {
      bed: { kick: ['x--x--x---x--x--', 'x--x--x---x-x---', 'x--x--x---x--x--', 'x--x--x-x-x-x---'], shaker: ['x.o.x.o.x.o.x.o.'], hat: ['--x---x---x---x-', '--x---x---x---xo'] },
      groove: {
        claps: ['----x-------x---'], rim: [CLAVE], shekere: ['x.oox.oox.oox.oo'],
        djembe: ['--o--o----o--oo-', '--o--o--o-o--oo-'], djslap: ['-------x--------', '-------x-------x'], djun: [_, '----------x-----'],
      },
      lead: {
        bell: [_, _, _, _, 'x--x--x--x--x-x-', 'x--x--x--x--x-x-', 'x--x--x--x--x-x-', 'x--x--x-x-x-x-x-'],
        talkLow: [_, _, _, _, _, 'x--x------------', _, 'x--x--x---------'], talkUp: [_, _, _, _, _, '------x---x-----', _, '--------x-x-x-x-'],
      },
    },
    riffs: [
      { by: 'guitar', muted: 'chuck', up: 12, pan: 0, loud: 0.8, bars: ['0-cd-2-a-cd-c-3-', '0-cd-2-b-cd-b-2-'] },
      { by: 'horns', up: 12, layer: 'lead', bars: [_, _, _, _, '---x--x---------', '----------x--x--', '---x--x---------', 'x--x--x---x-x---'] },
    ],
    tunes: [
      { by: 'horns', up: 2, bars: [...THEME.minor, REST, REST, REST, REST] },
      answers(['.:2 B4:1 D5:1 E5:2 G5:2 F#5:2 E5:2 D5:4', '.:2 G4:1 B4:1 D5:2 E5:2 G5:3 E5:5', '.:2 A4:1 C5:1 E5:2 G5:2 E5:2 C5:2 A4:4', 'A4:2 B4:2 D#5:2 F#5:2 G5:1 F#5:1 D#5:2 B4:4']),
    ],
  }),
  // what he writes, and the end: home. The first tune again, and now it is in D major
  home: song({
    bpm: 106, tonic: 'D2', swing: 0.12, fill: 'congas',
    chords: [Dmaj9, Bm9, Gmaj9, A11, Dmaj9, Fsm11, Gmaj9, A11],
    bass: { by: 'log', bars: ['0--0---1--0---2-', '0--0---1--0-3-2-'] },
    comp: ['---x--o-----o---', 'o-----o---o-----'],
    drums: {
      bed: { kick: ['x--o--x---x-----', 'x--o--x---x--o--', 'x--o--x---x-----', 'x--o--x--ox--o--'], shaker: ['x.o.x.o.x.o.x.o.'], tip: ['o-o---o-o-o-----', 'o-o---o-o-o---o-'] },
      groove: {
        rim: [CLAVE], claps: ['------------x---'], snap: ['----x-----------'], shekere: ['x.o.x.o.x.o.x.oo'],
        conga: ['------------x-o-'], slap: ['----x-----------'],
      },
      lead: { talkLow: [_, _, _, 'x--x------------', _, _, _, _], talkUp: [_, _, _, '------x---x-----', _, _, _, _] },
    },
    riffs: [
      { by: 'marimba', pan: -0.2, loud: 0.8, bars: ['0--1--2-0--1--3-', '0--1--2-3--2--1-'] },
      { by: 'brass', up: 12, layer: 'lead', bars: [_, _, _, '------x---------', _, _, _, '------x---------'] },
    ],
    tunes: [
      { by: 'guitar', bars: [...THEME.major, REST, REST, REST, REST] },
      { by: 'kalimba', up: 12, bars: [REST, REST, REST, REST, ...THEME.major.slice(0, 3), 'D5:3 B4:3 D5:6 .:4'] },
    ],
  }),
};
