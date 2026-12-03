import type { NoteEvent, NoteHand, PedalEvent, Song, SongDifficulty } from '../types/music';
import { midiToNoteName, noteNameToMidi } from '../utils/keyGeometry';
import { assignChordGroups } from '../engine/midiParser';

interface DraftNote {
  midi: number;
  beat: number;
  dur: number;
  vel: number;
  hand: NoteHand;
}

class SongBuilder {
  private notes: DraftNote[] = [];
  private pedals: { beat: number; value: number }[] = [];
  private bpm: number;

  constructor(bpm: number) {
    this.bpm = bpm;
  }

  public add(
    noteName: string,
    beat: number,
    dur: number,
    hand: NoteHand,
    vel = hand === 'right' ? 0.8 : 0.58
  ): this {
    const midi = noteNameToMidi(noteName);
    if (midi === null) return this;
    this.notes.push({
      midi,
      beat: Math.max(0, beat),
      dur: Math.max(0.08, dur),
      vel: Math.max(0.15, Math.min(1, vel)),
      hand,
    });
    return this;
  }

  public chord(
    noteNames: string[],
    beat: number,
    dur: number,
    hand: NoteHand,
    vel = hand === 'right' ? 0.8 : 0.56
  ): this {
    for (const n of noteNames) {
      this.add(n, beat, dur, hand, vel);
    }
    return this;
  }

  public seq(
    items: Array<[string | string[] | null, number, number?]>,
    startBeat: number,
    hand: NoteHand,
    defaultVel = hand === 'right' ? 0.8 : 0.58,
    gate = 0.94
  ): number {
    let cursor = startBeat;
    for (const [target, dur, vel] of items) {
      const v = vel ?? defaultVel;
      if (typeof target === 'string') {
        this.add(target, cursor, dur * gate, hand, v);
      } else if (Array.isArray(target)) {
        this.chord(target, cursor, dur * gate, hand, v);
      }
      cursor += dur;
    }
    return cursor;
  }

  public pedal(beat: number, down: boolean): this {
    this.pedals.push({ beat: Math.max(0, beat), value: down ? 1 : 0 });
    return this;
  }

  public pedalPulse(beat: number, durationBeats: number): this {
    this.pedal(beat, true);
    this.pedal(beat + Math.max(0.1, durationBeats - 0.08), false);
    return this;
  }

  public build(meta: {
    id: string;
    title: string;
    artist: string;
    difficulty: SongDifficulty;
    tags: string[];
    timeSignature: [number, number];
  }): Song {
    const secPerBeat = 60 / this.bpm;
    // Add 0.4s lead-in so falling notes enter gracefully before beat 0
    const leadIn = 0.4;

    const noteEvents: NoteEvent[] = this.notes
      .map((n, idx) => ({
        id: `${meta.id}-${idx}-${n.midi}`,
        midi: n.midi,
        name: midiToNoteName(n.midi),
        time: Number((leadIn + n.beat * secPerBeat).toFixed(4)),
        duration: Number(Math.max(0.06, n.dur * secPerBeat).toFixed(4)),
        velocity: Number(n.vel.toFixed(3)),
        hand: n.hand,
      }))
      .sort((a, b) => a.time - b.time || a.midi - b.midi);

    assignChordGroups(noteEvents);

    const pedalEvents: PedalEvent[] = this.pedals
      .map((p) => ({
        time: Number((leadIn + p.beat * secPerBeat).toFixed(4)),
        value: p.value,
      }))
      .sort((a, b) => a.time - b.time);

    const duration =
      noteEvents.length > 0
        ? Number((Math.max(...noteEvents.map((n) => n.time + n.duration)) + 0.5).toFixed(3))
        : 0;

    return {
      id: meta.id,
      title: meta.title,
      artist: meta.artist,
      bpm: this.bpm,
      duration,
      difficulty: meta.difficulty,
      source: 'builtin',
      tags: meta.tags,
      timeSignature: meta.timeSignature,
      notes: noteEvents,
      pedals: pedalEvents.length > 0 ? pedalEvents : undefined,
      tempos: [{ time: 0, bpm: this.bpm }],
    };
  }
}

/**
 * 1. Für Elise — Ludwig van Beethoven (A minor, iconic A + B + A' sections)
 */
function buildFurElise(): Song {
  const b = new SongBuilder(124);

  const addASection = (startBeat: number, resolveEnding: boolean): number => {
    let t = startBeat;
    // Pickup E5 D#5
    t = b.seq(
      [
        ['E5', 0.5, 0.78],
        ['D#5', 0.5, 0.76],
        // Bar 1
        ['E5', 0.5, 0.82],
        ['D#5', 0.5, 0.78],
        ['E5', 0.5, 0.82],
        ['B4', 0.5, 0.78],
        ['D5', 0.5, 0.8],
        ['C5', 0.5, 0.78],
      ],
      t,
      'right'
    );

    // Bar 2: A4 + LH A2 E3 A3 + RH C4 E4 A4
    b.add('A4', t, 0.95, 'right', 0.84);
    b.seq(
      [
        ['A2', 0.5, 0.56],
        ['E3', 0.5, 0.52],
        ['A3', 0.5, 0.54],
      ],
      t,
      'left'
    );
    b.pedalPulse(t, 2.8);
    b.seq(
      [
        ['C4', 0.5, 0.68],
        ['E4', 0.5, 0.72],
        ['A4', 0.5, 0.78],
      ],
      t + 1.5,
      'right'
    );
    t += 3;

    // Bar 3: B4 + LH E2 E3 G#3 + RH E4 G#4 B4
    b.add('B4', t, 0.95, 'right', 0.82);
    b.seq(
      [
        ['E2', 0.5, 0.56],
        ['E3', 0.5, 0.52],
        ['G#3', 0.5, 0.54],
      ],
      t,
      'left'
    );
    b.pedalPulse(t, 2.8);
    b.seq(
      [
        ['E4', 0.5, 0.68],
        ['G#4', 0.5, 0.74],
        ['B4', 0.5, 0.8],
      ],
      t + 1.5,
      'right'
    );
    t += 3;

    // Bar 4: C5 + LH A2 E3 A3 + RH E4 + pickup E5 D#5
    b.add('C5', t, 0.95, 'right', 0.85);
    b.seq(
      [
        ['A2', 0.5, 0.56],
        ['E3', 0.5, 0.52],
        ['A3', 0.5, 0.54],
      ],
      t,
      'left'
    );
    b.pedalPulse(t, 2.2);
    b.seq(
      [
        ['E4', 0.5, 0.68],
        ['E5', 0.5, 0.8],
        ['D#5', 0.5, 0.78],
      ],
      t + 1.5,
      'right'
    );
    t += 3;

    // Bar 5: E5 D#5 E5 B4 D5 C5
    t = b.seq(
      [
        ['E5', 0.5, 0.84],
        ['D#5', 0.5, 0.8],
        ['E5', 0.5, 0.84],
        ['B4', 0.5, 0.78],
        ['D5', 0.5, 0.8],
        ['C5', 0.5, 0.78],
      ],
      t,
      'right'
    );

    // Bar 6: A4 + LH A2 E3 A3 + RH C4 E4 A4
    b.add('A4', t, 0.95, 'right', 0.84);
    b.seq(
      [
        ['A2', 0.5, 0.56],
        ['E3', 0.5, 0.52],
        ['A3', 0.5, 0.54],
      ],
      t,
      'left'
    );
    b.pedalPulse(t, 2.8);
    b.seq(
      [
        ['C4', 0.5, 0.68],
        ['E4', 0.5, 0.74],
        ['A4', 0.5, 0.78],
      ],
      t + 1.5,
      'right'
    );
    t += 3;

    // Bar 7: B4 + LH E2 E3 G#3 + RH E4 C5 B4
    b.add('B4', t, 0.95, 'right', 0.82);
    b.seq(
      [
        ['E2', 0.5, 0.56],
        ['E3', 0.5, 0.52],
        ['G#3', 0.5, 0.54],
      ],
      t,
      'left'
    );
    b.pedalPulse(t, 2.8);
    b.seq(
      [
        ['E4', 0.5, 0.72],
        ['C5', 0.5, 0.82],
        ['B4', 0.5, 0.78],
      ],
      t + 1.5,
      'right'
    );
    t += 3;

    // Bar 8: Resolution A4
    b.add('A4', t, resolveEnding ? 2.6 : 1.4, 'right', 0.85);
    if (resolveEnding) {
      b.chord(['A2', 'E3', 'A3'], t, 2.6, 'left', 0.62);
      b.chord(['C4', 'E4'], t, 2.6, 'right', 0.68);
      b.pedalPulse(t, 2.8);
      t += 3;
    } else {
      b.seq(
        [
          ['A2', 0.5, 0.56],
          ['E3', 0.5, 0.52],
          ['A3', 0.5, 0.54],
        ],
        t,
        'left'
      );
      b.pedalPulse(t, 1.5);
      t += 1.5;
    }
    return t;
  };

  let cur = addASection(0, false);

  // B Section (C major bright contrast!)
  // Pickup B4 C5 D5
  cur = b.seq(
    [
      ['B4', 0.5, 0.76],
      ['C5', 0.5, 0.8],
      ['D5', 0.5, 0.84],
    ],
    cur,
    'right'
  );

  // Bar B1: E5 (1.5) G4 F5 E5 + LH C3 G3 C4
  b.seq(
    [
      ['E5', 1.5, 0.88],
      ['G4', 0.5, 0.74],
      ['F5', 0.5, 0.86],
      ['E5', 0.5, 0.82],
    ],
    cur,
    'right'
  );
  b.seq(
    [
      ['C3', 0.5, 0.58],
      ['G3', 0.5, 0.54],
      ['C4', 0.5, 0.54],
      ['G3', 0.5, 0.5],
      ['C4', 0.5, 0.52],
      ['G3', 0.5, 0.5],
    ],
    cur,
    'left'
  );
  b.pedalPulse(cur, 2.8);
  cur += 3;

  // Bar B2: D5 (1.5) F4 E5 D5 + LH G2 G3 B3
  b.seq(
    [
      ['D5', 1.5, 0.86],
      ['F4', 0.5, 0.72],
      ['E5', 0.5, 0.84],
      ['D5', 0.5, 0.8],
    ],
    cur,
    'right'
  );
  b.seq(
    [
      ['G2', 0.5, 0.58],
      ['G3', 0.5, 0.54],
      ['B3', 0.5, 0.54],
      ['G3', 0.5, 0.5],
      ['B3', 0.5, 0.52],
      ['G3', 0.5, 0.5],
    ],
    cur,
    'left'
  );
  b.pedalPulse(cur, 2.8);
  cur += 3;

  // Bar B3: C5 (1.5) E4 D5 C5 + LH A2 E3 A3
  b.seq(
    [
      ['C5', 1.5, 0.84],
      ['E4', 0.5, 0.72],
      ['D5', 0.5, 0.82],
      ['C5', 0.5, 0.78],
    ],
    cur,
    'right'
  );
  b.seq(
    [
      ['A2', 0.5, 0.58],
      ['E3', 0.5, 0.54],
      ['A3', 0.5, 0.54],
      ['E3', 0.5, 0.5],
      ['A3', 0.5, 0.52],
      ['E3', 0.5, 0.5],
    ],
    cur,
    'left'
  );
  b.pedalPulse(cur, 2.8);
  cur += 3;

  // Bar B4: B4 + E octave bridge back to A theme
  b.seq(
    [
      ['B4', 1.0, 0.82],
      ['E4', 0.5, 0.72],
      ['E5', 0.5, 0.82],
      ['E4', 0.5, 0.72],
      ['E5', 0.5, 0.84],
    ],
    cur,
    'right'
  );
  b.seq(
    [
      ['E2', 0.5, 0.58],
      ['E3', 0.5, 0.54],
      ['G#3', 0.5, 0.54],
      ['E3', 1.5, 0.52],
    ],
    cur,
    'left'
  );
  b.pedalPulse(cur, 2.5);
  cur += 3;

  // Final iconic A return & resolution
  addASection(cur, true);

  return b.build({
    id: 'builtin-fur-elise',
    title: 'Für Elise',
    artist: 'Ludwig van Beethoven',
    difficulty: 'intermediate',
    tags: ['classical', 'iconic', 'piano'],
    timeSignature: [3, 4],
  });
}

/**
 * 2. Moonlight Sonata — 1st Movement (Op. 27 No. 2) — Ludwig van Beethoven
 * Hypnotic C# minor triplets — transcendent in Slowed + Reverb!
 */
function buildMoonlightSonata(): Song {
  const b = new SongBuilder(58);
  const T = 1 / 3; // triplet eighth

  const addTriplets = (barStart: number, pattern: [string, string, string], count = 4, vel = 0.54) => {
    for (let i = 0; i < count; i++) {
      const base = barStart + i;
      b.add(pattern[0], base, T * 0.96, 'right', vel);
      b.add(pattern[1], base + T, T * 0.96, 'right', vel + 0.03);
      b.add(pattern[2], base + T * 2, T * 0.96, 'right', vel + 0.05);
    }
  };

  // Bar 0: C#m
  b.chord(['C#2', 'C#3'], 0, 3.9, 'left', 0.56);
  addTriplets(0, ['G#3', 'C#4', 'E4'], 4, 0.52);
  b.pedalPulse(0, 4);

  // Bar 1: C#m / B
  b.chord(['B2', 'B3'], 4, 3.9, 'left', 0.52);
  addTriplets(4, ['G#3', 'C#4', 'E4'], 4, 0.5);
  b.pedalPulse(4, 4);

  // Bar 2: A major -> D/F# (Neapolitan!)
  b.chord(['A2', 'A3'], 8, 1.95, 'left', 0.54);
  addTriplets(8, ['A3', 'C#4', 'E4'], 2, 0.52);
  b.pedalPulse(8, 2);
  b.chord(['F#2', 'F#3'], 10, 1.95, 'left', 0.56);
  addTriplets(10, ['A3', 'D4', 'F#4'], 2, 0.54);
  b.pedalPulse(10, 2);

  // Bar 3: G#7 suspension -> resolution
  b.chord(['G#2', 'G#3'], 12, 3.9, 'left', 0.55);
  addTriplets(12, ['G#3', 'C4', 'F#4'], 1, 0.53);
  addTriplets(13, ['G#3', 'C#4', 'E4'], 1, 0.53);
  addTriplets(14, ['G#3', 'C#4', 'D#4'], 1, 0.52);
  addTriplets(15, ['F#3', 'C4', 'D#4'], 1, 0.5);
  b.pedalPulse(12, 4);

  // Bar 4: Melody enters! (G#4 dotted motif)
  b.chord(['C#2', 'C#3'], 16, 3.9, 'left', 0.58);
  addTriplets(16, ['G#3', 'C#4', 'E4'], 4, 0.52);
  b.add('G#4', 19, 0.72, 'right', 0.78);
  b.add('G#4', 19.72, 0.28, 'right', 0.74);
  b.pedalPulse(16, 4);

  // Bar 5: G#4 sustained over C#m/G#7 color
  b.chord(['C#2', 'C#3'], 20, 3.9, 'left', 0.58);
  addTriplets(20, ['G#3', 'D#4', 'F#4'], 4, 0.54);
  b.add('G#4', 20, 2.9, 'right', 0.82);
  b.add('G#4', 23, 0.72, 'right', 0.78);
  b.add('G#4', 23.72, 0.28, 'right', 0.75);
  b.pedalPulse(20, 4);

  // Bar 6: G#4 -> A4 yearning climb
  b.chord(['C#2', 'C#3'], 24, 1.95, 'left', 0.56);
  addTriplets(24, ['G#3', 'C#4', 'E4'], 2, 0.54);
  b.add('G#4', 24, 1.95, 'right', 0.82);
  b.pedalPulse(24, 2);

  b.chord(['F#2', 'F#3'], 26, 1.95, 'left', 0.58);
  addTriplets(26, ['A3', 'C#4', 'F#4'], 2, 0.56);
  b.add('A4', 26, 1.95, 'right', 0.85);
  b.pedalPulse(26, 2);

  // Bar 7: G#4 -> F#4 -> B4 over B7
  b.chord(['B2', 'B3'], 28, 3.9, 'left', 0.58);
  addTriplets(28, ['G#3', 'B3', 'E4'], 2, 0.55);
  addTriplets(30, ['A3', 'B3', 'D#4'], 2, 0.54);
  b.add('G#4', 28, 1.95, 'right', 0.82);
  b.add('F#4', 30, 0.98, 'right', 0.8);
  b.add('B4', 31, 0.98, 'right', 0.84);
  b.pedalPulse(28, 4);

  // Bar 8: E major arrival
  b.chord(['E2', 'E3'], 32, 3.9, 'left', 0.58);
  addTriplets(32, ['G#3', 'B3', 'E4'], 4, 0.53);
  b.add('E4', 32, 3.8, 'right', 0.8);
  b.pedalPulse(32, 4);

  // Bar 9: E minor shadow (G4!)
  b.chord(['E2', 'E3'], 36, 3.9, 'left', 0.58);
  addTriplets(36, ['G3', 'B3', 'E4'], 4, 0.54);
  b.add('G4', 36, 2.9, 'right', 0.84);
  b.add('G4', 39, 0.72, 'right', 0.78);
  b.add('G4', 39.72, 0.28, 'right', 0.74);
  b.pedalPulse(36, 4);

  // Bar 10: Return to C# minor
  b.chord(['G#2', 'G#3'], 40, 3.9, 'left', 0.58);
  addTriplets(40, ['G#3', 'C#4', 'E4'], 2, 0.54);
  addTriplets(42, ['G#3', 'C4', 'D#4'], 2, 0.52);
  b.add('G#4', 40, 1.95, 'right', 0.82);
  b.add('F#4', 42, 1.95, 'right', 0.78);
  b.pedalPulse(40, 4);

  // Bar 11: Final tender cadence
  b.chord(['C#2', 'C#3'], 44, 4.0, 'left', 0.58);
  addTriplets(44, ['G#3', 'C#4', 'E4'], 2, 0.5);
  b.chord(['G#3', 'C#4', 'E4', 'G#4'], 46, 2.5, 'right', 0.74);
  b.pedalPulse(44, 4.5);

  return b.build({
    id: 'builtin-moonlight-sonata',
    title: 'Moonlight Sonata — 1st Mvt',
    artist: 'Ludwig van Beethoven',
    difficulty: 'beginner',
    tags: ['classical', 'slowed-reverb', 'emotional'],
    timeSignature: [4, 4],
  });
}

/**
 * 3. Gymnopédie No. 1 — Erik Satie (3/4, dreamy Slowed + Reverb & Lo-Fi favorite)
 */
function buildGymnopedie(): Song {
  const b = new SongBuilder(76);

  const waltzBar = (barIndex: number, bass: string, chord: string[], vel = 0.54) => {
    const t = barIndex * 3;
    b.add(bass, t, 2.85, 'left', vel + 0.04);
    b.chord(chord, t + 1, 1.85, 'left', vel);
    b.pedalPulse(t, 2.95);
  };

  // Bars 0..3: Iconic hypnotic Gmaj7 <-> Dmaj7 intro
  waltzBar(0, 'G2', ['B3', 'D4', 'F#4']);
  waltzBar(1, 'D2', ['A3', 'C#4', 'F#4']);
  waltzBar(2, 'G2', ['B3', 'D4', 'F#4']);
  waltzBar(3, 'D2', ['A3', 'C#4', 'F#4']);

  // Bars 4..11: Main nostalgic melody
  waltzBar(4, 'G2', ['B3', 'D4', 'F#4']);
  b.seq(
    [
      [null, 1],
      ['F#5', 1, 0.8],
      ['A5', 1, 0.84],
    ],
    4 * 3,
    'right'
  );

  waltzBar(5, 'D2', ['A3', 'C#4', 'F#4']);
  b.seq(
    [
      ['G5', 1, 0.82],
      ['F#5', 1, 0.78],
      ['C#5', 1, 0.76],
    ],
    5 * 3,
    'right'
  );

  waltzBar(6, 'G2', ['B3', 'D4', 'F#4']);
  b.seq(
    [
      ['B4', 1, 0.76],
      ['C#5', 1, 0.78],
      ['D5', 1, 0.8],
    ],
    6 * 3,
    'right'
  );

  waltzBar(7, 'D2', ['A3', 'C#4', 'F#4']);
  b.add('A4', 7 * 3, 2.9, 'right', 0.78);

  waltzBar(8, 'F#2', ['A3', 'C#4', 'F#4']);
  b.add('F#4', 8 * 3, 2.9, 'right', 0.74);

  waltzBar(9, 'B2', ['B3', 'D4', 'F#4']);
  b.add('F#4', 9 * 3, 2.9, 'right', 0.72);

  waltzBar(10, 'E2', ['G3', 'B3', 'E4']);
  b.add('G4', 10 * 3, 2.9, 'right', 0.76);

  waltzBar(11, 'E2', ['G3', 'B3', 'D4']);
  b.add('G4', 11 * 3, 2.9, 'right', 0.74);

  // Bars 12..17: Second soaring lyrical answer
  waltzBar(12, 'D2', ['A3', 'D4', 'F#4']);
  b.seq(
    [
      ['F#4', 1, 0.76],
      ['G4', 1, 0.78],
      ['A4', 1, 0.82],
    ],
    12 * 3,
    'right'
  );

  waltzBar(13, 'G2', ['B3', 'D4', 'F#4']);
  b.seq(
    [
      ['B4', 1, 0.82],
      ['C#5', 1, 0.84],
      ['D5', 1, 0.86],
    ],
    13 * 3,
    'right'
  );

  waltzBar(14, 'A2', ['G3', 'C#4', 'E4']);
  b.seq(
    [
      ['E5', 1, 0.84],
      ['F#5', 1, 0.86],
      ['G5', 1, 0.88],
    ],
    14 * 3,
    'right'
  );

  waltzBar(15, 'F#2', ['A3', 'C#4', 'F#4']);
  b.seq(
    [
      ['F#5', 2, 0.85],
      ['C#5', 1, 0.78],
    ],
    15 * 3,
    'right'
  );

  waltzBar(16, 'G2', ['B3', 'D4', 'F#4']);
  b.seq(
    [
      ['D5', 2, 0.82],
      ['B4', 1, 0.76],
    ],
    16 * 3,
    'right'
  );

  waltzBar(17, 'D2', ['A3', 'C#4', 'F#4']);
  b.add('A4', 17 * 3, 2.9, 'right', 0.78);
  b.chord(['D3', 'A3', 'D4', 'F#4'], 18 * 3, 2.8, 'right', 0.72);
  b.add('D2', 18 * 3, 2.8, 'left', 0.58);
  b.pedalPulse(18 * 3, 3.0);

  return b.build({
    id: 'builtin-gymnopedie-1',
    title: 'Gymnopédie No. 1',
    artist: 'Erik Satie',
    difficulty: 'beginner',
    tags: ['classical', 'slowed-reverb', 'lofi', 'dreamy'],
    timeSignature: [3, 4],
  });
}

/**
 * 4. Canon in D — Johann Pachelbel (flowing arpeggios + evolving canon variations)
 */
function buildCanonInD(): Song {
  const b = new SongBuilder(84);

  const groundChords: Array<[string, string, string, string]> = [
    ['D3', 'A3', 'D4', 'F#4'], // D
    ['A2', 'E3', 'A3', 'C#4'], // A
    ['B2', 'F#3', 'B3', 'D4'], // Bm
    ['F#2', 'C#3', 'F#3', 'A3'], // F#m
    ['G2', 'D3', 'G3', 'B3'], // G
    ['D2', 'A2', 'D3', 'F#3'], // D
    ['G2', 'D3', 'G3', 'B3'], // G
    ['A2', 'E3', 'A3', 'C#4'], // A
  ];

  const addGroundCycle = (startBeat: number) => {
    for (let i = 0; i < groundChords.length; i++) {
      const ch = groundChords[i];
      const base = startBeat + i * 2;
      b.seq(
        [
          [ch[0], 0.5, 0.6],
          [ch[1], 0.5, 0.54],
          [ch[2], 0.5, 0.56],
          [ch[3], 0.5, 0.54],
        ],
        base,
        'left'
      );
      b.pedalPulse(base, 1.95);
    }
  };

  // Cycle 1 (beats 0..16): Serene half-note theme
  addGroundCycle(0);
  b.seq(
    [
      ['F#5', 2, 0.82],
      ['E5', 2, 0.8],
      ['D5', 2, 0.8],
      ['C#5', 2, 0.78],
      ['B4', 2, 0.78],
      ['A4', 2, 0.76],
      ['B4', 2, 0.8],
      ['C#5', 2, 0.82],
    ],
    0,
    'right'
  );

  // Cycle 2 (beats 16..32): Iconic quarter-note & flowing theme
  addGroundCycle(16);
  b.seq(
    [
      ['D5', 1, 0.82],
      ['F#5', 1, 0.84],
      ['A5', 1, 0.86],
      ['G5', 1, 0.84],
      ['F#5', 1, 0.84],
      ['D5', 1, 0.8],
      ['F#5', 1, 0.82],
      ['E5', 1, 0.8],
      ['D5', 1, 0.82],
      ['B4', 1, 0.78],
      ['D5', 1, 0.82],
      ['A5', 1, 0.88],
      ['G5', 1, 0.86],
      ['B5', 1, 0.9],
      ['A5', 1, 0.86],
      ['G5', 1, 0.84],
    ],
    16,
    'right'
  );

  // Cycle 3 (beats 32..48): Sparkling eighth-note climax variation
  addGroundCycle(32);
  b.seq(
    [
      ['F#5', 0.5, 0.86],
      ['D5', 0.5, 0.78],
      ['E5', 0.5, 0.82],
      ['F#5', 0.5, 0.86],
      ['E5', 0.5, 0.84],
      ['C#5', 0.5, 0.78],
      ['D5', 0.5, 0.8],
      ['E5', 0.5, 0.84],
      ['D5', 0.5, 0.84],
      ['B4', 0.5, 0.78],
      ['C#5', 0.5, 0.8],
      ['D5', 0.5, 0.84],
      ['C#5', 0.5, 0.82],
      ['A4', 0.5, 0.76],
      ['B4', 0.5, 0.8],
      ['C#5', 0.5, 0.84],
      ['B4', 0.5, 0.82],
      ['G4', 0.5, 0.76],
      ['A4', 0.5, 0.8],
      ['B4', 0.5, 0.84],
      ['A4', 0.5, 0.82],
      ['F#4', 0.5, 0.76],
      ['G4', 0.5, 0.8],
      ['A4', 0.5, 0.84],
      ['B4', 0.5, 0.84],
      ['G4', 0.5, 0.78],
      ['A4', 0.5, 0.82],
      ['B4', 0.5, 0.86],
      ['C#5', 0.5, 0.86],
      ['A4', 0.5, 0.8],
      ['B4', 0.5, 0.84],
      ['C#5', 0.5, 0.88],
    ],
    32,
    'right'
  );

  // Grand D major cadence
  b.chord(['D2', 'A2', 'D3'], 48, 3.5, 'left', 0.64);
  b.chord(['F#4', 'A4', 'D5', 'F#5'], 48, 3.5, 'right', 0.88);
  b.pedalPulse(48, 3.6);

  return b.build({
    id: 'builtin-canon-in-d',
    title: 'Canon in D',
    artist: 'Johann Pachelbel',
    difficulty: 'intermediate',
    tags: ['classical', 'baroque', 'uplifting'],
    timeSignature: [4, 4],
  });
}

/**
 * 5. Prelude in C Major (BWV 846) — Johann Sebastian Bach
 * Shimmering broken chords across iconic harmonic shifts.
 */
function buildBachPrelude(): Song {
  const b = new SongBuilder(92);

  // Each entry: [lh1, lh2, rh1, rh2, rh3] played twice per 4-beat bar (0.25 beat steps)
  const bars: Array<[string, string, string, string, string]> = [
    ['C4', 'E4', 'G4', 'C5', 'E5'],     // 1. C
    ['C4', 'D4', 'A4', 'D5', 'F5'],     // 2. Dm7/C
    ['B3', 'D4', 'G4', 'D5', 'F5'],     // 3. G7/B
    ['C4', 'E4', 'G4', 'C5', 'E5'],     // 4. C
    ['C4', 'E4', 'A4', 'E5', 'A5'],     // 5. Am/C
    ['C4', 'D4', 'F#4', 'A4', 'D5'],    // 6. D7/C
    ['B3', 'D4', 'G4', 'D5', 'G5'],     // 7. G/B
    ['B3', 'C4', 'E4', 'G4', 'C5'],     // 8. Cmaj7/B
    ['A3', 'C4', 'E4', 'G4', 'C5'],     // 9. Am7
    ['D3', 'A3', 'D4', 'F#4', 'C5'],    // 10. D7
    ['G3', 'B3', 'D4', 'G4', 'B4'],     // 11. G
    ['G3', 'Bb3', 'E4', 'G4', 'C#5'],   // 12. C#dim7/G
    ['F3', 'A3', 'D4', 'A4', 'D5'],     // 13. Dm/F
    ['G3', 'B3', 'D4', 'F4', 'B4'],     // 14. G7
  ];

  bars.forEach(([n0, n1, n2, n3, n4], barIdx) => {
    const base = barIdx * 4;
    b.pedalPulse(base, 3.9);
    for (let half = 0; half < 2; half++) {
      const h = base + half * 2;
      // Left hand holds sustained pedal bass pair
      b.add(n0, h, 1.9, 'left', 0.62);
      b.add(n1, h + 0.25, 1.65, 'left', 0.58);
      // Right hand shimmers upward
      b.add(n2, h + 0.5, 0.24, 'right', 0.72);
      b.add(n3, h + 0.75, 0.24, 'right', 0.78);
      b.add(n4, h + 1.0, 0.24, 'right', 0.84);
      b.add(n2, h + 1.25, 0.24, 'right', 0.72);
      b.add(n3, h + 1.5, 0.24, 'right', 0.78);
      b.add(n4, h + 1.75, 0.24, 'right', 0.84);
    }
  });

  // Final radiant C major arpeggio & chord
  const endBeat = bars.length * 4;
  b.pedalPulse(endBeat, 4.0);
  b.chord(['C3', 'G3'], endBeat, 3.8, 'left', 0.65);
  b.seq(
    [
      ['C4', 0.25, 0.72],
      ['E4', 0.25, 0.76],
      ['G4', 0.25, 0.8],
      ['C5', 0.25, 0.84],
      [['E4', 'G4', 'C5', 'E5'], 2.8, 0.86],
    ],
    endBeat,
    'right'
  );

  return b.build({
    id: 'builtin-bach-prelude-c',
    title: 'Prelude in C Major (BWV 846)',
    artist: 'Johann Sebastian Bach',
    difficulty: 'beginner',
    tags: ['classical', 'baroque', 'arpeggio'],
    timeSignature: [4, 4],
  });
}

/**
 * 6. Nocturne Op. 9 No. 2 (Excerpt) — Frédéric Chopin (Eb major, 12/8 expressive romantic)
 */
function buildChopinNocturne(): Song {
  const b = new SongBuilder(66);
  const E = 1 / 3; // 12/8 eighth-note triplet unit (4 main beats per bar)

  const waltzBeat = (beatStart: number, bass: string, ch1: string[], ch2: string[]) => {
    b.add(bass, beatStart, 0.92, 'left', 0.6);
    b.chord(ch1, beatStart + E, E * 0.9, 'left', 0.5);
    b.chord(ch2, beatStart + 2 * E, E * 0.9, 'left', 0.48);
    b.pedalPulse(beatStart, 0.96);
  };

  // Pickup beat 0.67 -> Bb4
  b.add('Bb4', 2 * E, E * 0.95, 'right', 0.74);

  // Bar 1 (beats 1..5): Eb -> G7/D -> Cm -> Cm/Bb
  waltzBeat(1, 'Eb2', ['G3', 'Bb3', 'Eb4'], ['G3', 'Bb3', 'Eb4']);
  waltzBeat(2, 'D2', ['F3', 'B3', 'D4'], ['G3', 'B3', 'F4']);
  waltzBeat(3, 'C2', ['G3', 'C4', 'Eb4'], ['G3', 'C4', 'Eb4']);
  waltzBeat(4, 'Bb2', ['G3', 'C4', 'Eb4'], ['G3', 'Bb3', 'Eb4']);

  b.seq(
    [
      ['G5', 2.0, 0.88],
      ['F5', E, 0.82],
      ['G5', E, 0.84],
      ['F5', E, 0.8],
      ['Eb5', 0.85, 0.84],
      ['Bb4', 0.15, 0.72],
      ['G5', 0.67, 0.86],
      ['C5', 0.33, 0.76],
    ],
    1,
    'right'
  );

  // Bar 2 (beats 5..9): Ab -> Fm -> Bb7 -> Eb (soaring C6 phrase!)
  waltzBeat(5, 'Ab2', ['Ab3', 'C4', 'Eb4'], ['Ab3', 'C4', 'Eb4']);
  waltzBeat(6, 'F2', ['Ab3', 'C4', 'F4'], ['Ab3', 'C4', 'Eb4']);
  waltzBeat(7, 'Bb2', ['Ab3', 'D4', 'F4'], ['Ab3', 'D4', 'F4']);
  waltzBeat(8, 'Eb2', ['G3', 'Bb3', 'Eb4'], ['G3', 'Bb3', 'Eb4']);

  b.seq(
    [
      ['C6', 1.67, 0.92],
      ['G5', E, 0.84],
      ['Bb5', E, 0.88],
      ['Ab5', E, 0.84],
      ['G5', E, 0.82],
      ['F5', E, 0.8],
      ['G5', E, 0.82],
      ['D5', E, 0.78],
      ['Eb5', 0.67, 0.84],
      ['Bb4', 0.33, 0.74],
    ],
    5,
    'right'
  );

  // Bar 3 (beats 9..13): Expressive romantic ascent (Ab -> G7 -> Cm -> F7)
  waltzBeat(9, 'Ab2', ['Ab3', 'C4', 'Eb4'], ['Ab3', 'C4', 'Eb4']);
  waltzBeat(10, 'G2', ['G3', 'B3', 'F4'], ['G3', 'B3', 'D4']);
  waltzBeat(11, 'C3', ['G3', 'C4', 'Eb4'], ['G3', 'C4', 'Eb4']);
  waltzBeat(12, 'F2', ['A3', 'C4', 'Eb4'], ['A3', 'C4', 'F4']);

  b.seq(
    [
      ['Eb5', 0.67, 0.82],
      ['F5', 0.33, 0.84],
      ['G5', 0.67, 0.86],
      ['Ab5', 0.33, 0.88],
      ['G5', 0.5, 0.86],
      ['F5', 0.25, 0.82],
      ['Eb5', 0.25, 0.8],
      ['D5', 0.33, 0.82],
      ['Eb5', 0.33, 0.84],
      ['C5', 0.34, 0.8],
    ],
    9,
    'right'
  );

  // Bar 4 (beats 13..17): Dominant Bb7 ornamental cadence
  waltzBeat(13, 'Bb2', ['F3', 'Bb3', 'D4'], ['F3', 'Bb3', 'D4']);
  waltzBeat(14, 'Bb2', ['Ab3', 'D4', 'F4'], ['Ab3', 'D4', 'F4']);
  waltzBeat(15, 'Eb2', ['G3', 'Bb3', 'Eb4'], ['G3', 'Bb3', 'Eb4']);
  waltzBeat(16, 'Bb2', ['Ab3', 'D4', 'F4'], ['Ab3', 'C4', 'F4']);

  b.seq(
    [
      ['D5', 0.67, 0.84],
      ['F5', 0.33, 0.86],
      ['Bb5', 0.67, 0.9],
      ['Ab5', 0.33, 0.84],
      ['G5', 0.67, 0.86],
      ['F5', 0.33, 0.82],
      ['Eb5', 0.33, 0.8],
      ['D5', 0.33, 0.78],
      ['Bb4', 0.34, 0.74],
    ],
    13,
    'right'
  );

  // Bars 5..8 (beats 17..33): Ornamented return with filigree turn & lush resolution
  waltzBeat(17, 'Eb2', ['G3', 'Bb3', 'Eb4'], ['G3', 'Bb3', 'Eb4']);
  waltzBeat(18, 'D2', ['F3', 'B3', 'D4'], ['G3', 'B3', 'F4']);
  waltzBeat(19, 'C2', ['G3', 'C4', 'Eb4'], ['G3', 'C4', 'Eb4']);
  waltzBeat(20, 'Bb2', ['G3', 'C4', 'Eb4'], ['G3', 'Bb3', 'Eb4']);

  b.seq(
    [
      ['G5', 1.5, 0.9],
      ['A5', 0.16, 0.82],
      ['G5', 0.17, 0.84],
      ['F#5', 0.17, 0.82],
      ['G5', E, 0.86],
      ['Bb5', E, 0.88],
      ['Ab5', E, 0.84],
      ['G5', 0.67, 0.86],
      ['F5', 0.33, 0.82],
      ['Eb5', 0.67, 0.84],
      ['C5', 0.33, 0.78],
    ],
    17,
    'right'
  );

  waltzBeat(21, 'Ab2', ['Ab3', 'C4', 'Eb4'], ['Ab3', 'C4', 'Eb4']);
  waltzBeat(22, 'F2', ['Ab3', 'C4', 'F4'], ['Ab3', 'C4', 'Eb4']);
  waltzBeat(23, 'Bb2', ['Ab3', 'D4', 'F4'], ['Ab3', 'D4', 'F4']);
  waltzBeat(24, 'Eb2', ['G3', 'Bb3', 'Eb4'], ['G3', 'Bb3', 'Eb4']);

  b.seq(
    [
      ['C6', 1.33, 0.92],
      ['Bb5', 0.33, 0.86],
      ['Ab5', 0.34, 0.84],
      ['G5', 0.5, 0.84],
      ['F5', 0.25, 0.8],
      ['G5', 0.25, 0.82],
      ['Ab5', E, 0.84],
      ['F5', E, 0.8],
      ['D5', E, 0.78],
      ['Eb5', 1.0, 0.86],
    ],
    21,
    'right'
  );

  // Lush rolling Eb major finale
  b.chord(['Eb2', 'Bb2', 'Eb3'], 25, 3.5, 'left', 0.62);
  b.seq(
    [
      ['G3', 0.25, 0.68],
      ['Bb3', 0.25, 0.72],
      ['Eb4', 0.25, 0.76],
      ['G4', 0.25, 0.8],
      [['Bb4', 'Eb5', 'G5'], 2.5, 0.86],
    ],
    25,
    'right'
  );
  b.pedalPulse(25, 3.6);

  return b.build({
    id: 'builtin-chopin-nocturne',
    title: 'Nocturne Op. 9 No. 2 (Excerpt)',
    artist: 'Frédéric Chopin',
    difficulty: 'advanced',
    tags: ['classical', 'virtuoso', 'romantic'],
    timeSignature: [4, 4],
  });
}

/**
 * 7. Midnight Neon Drift — Original Slowed + Reverb & Visualizer Showcase
 * Lush emotional minor-9th / major-7th progression engineered for neon particles & reverb.
 */
function buildMidnightNeonDrift(): Song {
  const b = new SongBuilder(82);

  const prog: Array<{
    bass: [string, string, string];
    arp: string[];
    melody: Array<[string | string[] | null, number, number?]>;
  }> = [
    // Bar 0: Am9
    {
      bass: ['A2', 'E3', 'B3'],
      arp: ['C4', 'E4', 'G4', 'B4'],
      melody: [
        ['E5', 1.5, 0.84],
        ['G5', 0.5, 0.8],
        ['B5', 1.5, 0.86],
        ['A5', 0.5, 0.8],
      ],
    },
    // Bar 1: Fmaj9
    {
      bass: ['F2', 'C3', 'G3'],
      arp: ['A3', 'C4', 'E4', 'G4'],
      melody: [
        ['G5', 1.5, 0.82],
        ['E5', 0.5, 0.78],
        ['C5', 1.5, 0.8],
        ['D5', 0.5, 0.76],
      ],
    },
    // Bar 2: Cmaj7
    {
      bass: ['C2', 'G2', 'E3'],
      arp: ['G3', 'B3', 'D4', 'E4'],
      melody: [
        ['E5', 1.0, 0.84],
        ['G5', 1.0, 0.86],
        ['B5', 1.0, 0.88],
        ['G5', 1.0, 0.82],
      ],
    },
    // Bar 3: G6 / Em7
    {
      bass: ['G2', 'D3', 'B3'],
      arp: ['B3', 'D4', 'E4', 'G4'],
      melody: [
        ['D5', 1.5, 0.8],
        ['E5', 0.5, 0.78],
        ['G5', 1.0, 0.82],
        ['D5', 1.0, 0.76],
      ],
    },
    // Bar 4: Dm9
    {
      bass: ['D2', 'A2', 'E3'],
      arp: ['F3', 'A3', 'C4', 'E4'],
      melody: [
        ['F5', 1.5, 0.84],
        ['E5', 0.5, 0.8],
        ['C5', 1.0, 0.8],
        ['A4', 1.0, 0.76],
      ],
    },
    // Bar 5: Em7
    {
      bass: ['E2', 'B2', 'G3'],
      arp: ['G3', 'B3', 'D4', 'F#4'],
      melody: [
        ['B4', 1.0, 0.8],
        ['D5', 1.0, 0.82],
        ['G5', 1.5, 0.86],
        ['F#5', 0.5, 0.8],
      ],
    },
    // Bar 6: Fmaj7
    {
      bass: ['F2', 'C3', 'A3'],
      arp: ['A3', 'C4', 'E4', 'A4'],
      melody: [
        ['E5', 1.0, 0.84],
        ['G5', 0.5, 0.82],
        ['A5', 1.5, 0.88],
        ['G5', 1.0, 0.82],
      ],
    },
    // Bar 7: E7sus4 -> E7
    {
      bass: ['E2', 'B2', 'G#3'],
      arp: ['B3', 'D4', 'E4', 'G#4'],
      melody: [
        ['E5', 1.5, 0.84],
        ['D5', 0.5, 0.8],
        ['B4', 1.5, 0.82],
        ['G#4', 0.5, 0.78],
      ],
    },
    // Bar 8: Am9 soaring reprise
    {
      bass: ['A2', 'E3', 'C4'],
      arp: ['E4', 'G4', 'B4', 'C5'],
      melody: [
        [['A5', 'C6'], 1.5, 0.9],
        ['B5', 0.5, 0.84],
        ['G5', 1.0, 0.86],
        ['E5', 1.0, 0.82],
      ],
    },
    // Bar 9: Fmaj9 waterfall
    {
      bass: ['F2', 'C3', 'G3'],
      arp: ['C4', 'E4', 'G4', 'A4'],
      melody: [
        ['A5', 1.0, 0.88],
        ['G5', 0.5, 0.82],
        ['E5', 0.5, 0.8],
        ['D5', 1.0, 0.82],
        ['C5', 1.0, 0.78],
      ],
    },
    // Bar 10: Dm9 -> G6 fade
    {
      bass: ['D2', 'A2', 'F3'],
      arp: ['A3', 'C4', 'E4', 'G4'],
      melody: [
        ['E5', 1.5, 0.84],
        ['D5', 0.5, 0.8],
        ['B4', 1.0, 0.8],
        ['G4', 1.0, 0.76],
      ],
    },
    // Bar 11: Final Am9 shimmer
    {
      bass: ['A2', 'E3', 'B3'],
      arp: ['C4', 'E4', 'G4', 'B4'],
      melody: [[['C5', 'E5', 'B5'], 3.8, 0.86]],
    },
  ];

  prog.forEach((bar, i) => {
    const t = i * 4;
    b.pedalPulse(t, 3.9);
    // Warm left-hand fifth + ninth pulse
    b.add(bar.bass[0], t, 3.8, 'left', 0.62);
    b.add(bar.bass[1], t + 0.5, 3.2, 'left', 0.56);
    b.add(bar.bass[2], t + 1.0, 2.7, 'left', 0.54);

    // Subtle shimmering mid arpeggio
    if (i < prog.length - 1) {
      bar.arp.forEach((n, idx) => {
        b.add(n, t + 1.5 + idx * 0.5, 1.2, 'left', 0.48);
      });
    } else {
      bar.arp.forEach((n, idx) => {
        b.add(n, t + idx * 0.25, 3.5 - idx * 0.25, 'left', 0.52);
      });
    }

    // Expressive top melody
    b.seq(bar.melody, t, 'right');
  });

  return b.build({
    id: 'builtin-midnight-neon',
    title: 'Midnight Neon Drift',
    artist: 'Piyano Studio Original',
    difficulty: 'beginner',
    tags: ['slowed-reverb', 'lofi', 'neon', 'cinematic'],
    timeSignature: [4, 4],
  });
}

/**
 * 8. Ode to Joy Starter — Ludwig van Beethoven (C major, ultra-clear Easy Mode starter)
 */
function buildOdeToJoy(): Song {
  const b = new SongBuilder(112);

  // 16 clear 4/4 bars (A + A' + B + A')
  b.seq(
    [
      // Bar 1-4 (A)
      ['E4', 1], ['E4', 1], ['F4', 1], ['G4', 1],
      ['G4', 1], ['F4', 1], ['E4', 1], ['D4', 1],
      ['C4', 1], ['C4', 1], ['D4', 1], ['E4', 1],
      ['E4', 1.5], ['D4', 0.5], ['D4', 2],
      // Bar 5-8 (A')
      ['E4', 1], ['E4', 1], ['F4', 1], ['G4', 1],
      ['G4', 1], ['F4', 1], ['E4', 1], ['D4', 1],
      ['C4', 1], ['C4', 1], ['D4', 1], ['E4', 1],
      ['D4', 1.5], ['C4', 0.5], ['C4', 2],
      // Bar 9-12 (B)
      ['D4', 1], ['D4', 1], ['E4', 1], ['C4', 1],
      ['D4', 1], ['E4', 0.5], ['F4', 0.5], ['E4', 1], ['C4', 1],
      ['D4', 1], ['E4', 0.5], ['F4', 0.5], ['E4', 1], ['D4', 1],
      ['C4', 1], ['D4', 1], ['G3', 2],
      // Bar 13-16 (A' triumphant)
      ['E4', 1], ['E4', 1], ['F4', 1], ['G4', 1],
      ['G4', 1], ['F4', 1], ['E4', 1], ['D4', 1],
      ['C4', 1], ['C4', 1], ['D4', 1], ['E4', 1],
      ['D4', 1.5], ['C4', 0.5], [['C4', 'E4', 'G4'], 2.5],
    ],
    0,
    'right',
    0.84
  );

  // Simple steady left-hand harmony (half notes)
  const lhChords: Array<[string, string]> = [
    ['C3', 'G3'], ['C3', 'G3'], // 1
    ['G2', 'D3'], ['G2', 'D3'], // 2
    ['C3', 'G3'], ['C3', 'G3'], // 3
    ['G2', 'D3'], ['G2', 'D3'], // 4
    ['C3', 'G3'], ['C3', 'G3'], // 5
    ['G2', 'D3'], ['G2', 'D3'], // 6
    ['A2', 'E3'], ['F2', 'C3'], // 7
    ['G2', 'D3'], ['C3', 'G3'], // 8
    ['G2', 'D3'], ['C3', 'G3'], // 9
    ['G2', 'D3'], ['C3', 'G3'], // 10
    ['G2', 'D3'], ['G2', 'D3'], // 11
    ['A2', 'E3'], ['G2', 'D3'], // 12
    ['C3', 'G3'], ['C3', 'G3'], // 13
    ['G2', 'D3'], ['G2', 'D3'], // 14
    ['A2', 'E3'], ['F2', 'C3'], // 15
    ['G2', 'D3'], ['C3', 'G3'], // 16
  ];

  lhChords.forEach(([root, fifth], idx) => {
    const t = idx * 2;
    b.chord([root, fifth], t, idx === lhChords.length - 1 ? 2.5 : 1.85, 'left', 0.55);
    b.pedalPulse(t, 1.9);
  });

  return b.build({
    id: 'builtin-ode-to-joy',
    title: 'Ode to Joy (Starter)',
    artist: 'Ludwig van Beethoven',
    difficulty: 'beginner',
    tags: ['beginner', 'easy-mode', 'classical'],
    timeSignature: [4, 4],
  });
}

export const BUILT_IN_SONGS: Song[] = [
  buildFurElise(),
  buildMoonlightSonata(),
  buildGymnopedie(),
  buildCanonInD(),
  buildBachPrelude(),
  buildChopinNocturne(),
  buildMidnightNeonDrift(),
  buildOdeToJoy(),
];
