import type { KeyboardRangeId } from '../types/music';
import type { KeyGeometry } from '../types/visualizer';

export const NOTE_NAMES_SHARP = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
] as const;

const BLACK_KEY_PITCH_CLASSES = new Set([1, 3, 6, 8, 10]);

/**
 * Authentic acoustic piano black-key center offsets relative to the boundary
 * between the adjacent white keys (expressed in fractions of a white key width).
 * Matches physical grand piano spacing so falling notes align cleanly.
 */
const BLACK_KEY_CENTER_OFFSET: Record<number, number> = {
  1: -0.06,  // C# slightly left of C|D boundary
  3: 0.06,   // D# slightly right of D|E boundary
  6: -0.08,  // F# slightly left of F|G boundary
  8: 0.0,    // G# centered on G|A boundary
  10: 0.08,  // A# slightly right of A|B boundary
};

const BLACK_KEY_WIDTH_RATIO = 0.6;

const PITCH_CLASS_LOOKUP: Record<string, number> = {
  C: 0,
  'C#': 1,
  DB: 1,
  D: 2,
  'D#': 3,
  EB: 3,
  E: 4,
  FB: 4,
  'E#': 5,
  F: 5,
  'F#': 6,
  GB: 6,
  G: 7,
  'G#': 8,
  AB: 8,
  A: 9,
  'A#': 10,
  BB: 10,
  B: 11,
  CB: 11,
  'B#': 0,
};

export function isBlackKey(midi: number): boolean {
  const pc = ((midi % 12) + 12) % 12;
  return BLACK_KEY_PITCH_CLASSES.has(pc);
}

export function midiToNoteName(midi: number): string {
  const clamped = Math.max(0, Math.min(127, Math.round(midi)));
  const pc = clamped % 12;
  const octave = Math.floor(clamped / 12) - 1;
  return `${NOTE_NAMES_SHARP[pc]}${octave}`;
}

export function noteNameToMidi(input: string): number | null {
  const cleaned = input
    .trim()
    .replace(/♯/g, '#')
    .replace(/♭/g, 'b')
    .toUpperCase();

  const match = /^([A-G])([#B]?)(-?\d)$/.exec(cleaned);
  if (!match) return null;

  const [, letter, accidental, octaveStr] = match;
  const key = `${letter}${accidental}`;
  const pc = PITCH_CLASS_LOOKUP[key];
  if (pc === undefined) return null;

  const octave = Number.parseInt(octaveStr, 10);
  if (Number.isNaN(octave)) return null;

  // Handle enharmonic octave wrap (Cb4 -> B3, B#3 -> C4)
  let adjustedOctave = octave;
  if (key === 'CB') adjustedOctave -= 1;
  if (key === 'B#') adjustedOctave += 1;

  const midi = (adjustedOctave + 1) * 12 + pc;
  if (midi < 0 || midi > 127) return null;
  return midi;
}

export function getKeyboardMidiBounds(range: KeyboardRangeId): {
  minMidi: number;
  maxMidi: number;
  whiteKeyCount: number;
} {
  if (range === '88') {
    return { minMidi: 21, maxMidi: 108, whiteKeyCount: 52 }; // A0 .. C8
  }
  return { minMidi: 36, maxMidi: 96, whiteKeyCount: 36 }; // C2 .. C7
}

export function computeKeyGeometry(range: KeyboardRangeId): KeyGeometry[] {
  const { minMidi, maxMidi, whiteKeyCount } = getKeyboardMidiBounds(range);
  const whiteWidth = 1 / whiteKeyCount;
  const blackWidth = whiteWidth * BLACK_KEY_WIDTH_RATIO;

  const keys: KeyGeometry[] = [];
  let whiteIdx = 0;

  for (let midi = minMidi; midi <= maxMidi; midi++) {
    const black = isBlackKey(midi);
    const name = midiToNoteName(midi);
    const octave = Math.floor(midi / 12) - 1;

    if (!black) {
      const x = whiteIdx * whiteWidth;
      keys.push({
        midi,
        name,
        octave,
        isBlack: false,
        whiteIndex: whiteIdx,
        x,
        width: whiteWidth,
        centerX: x + whiteWidth * 0.5,
      });
      whiteIdx += 1;
    } else {
      const pc = ((midi % 12) + 12) % 12;
      const offsetRatio = BLACK_KEY_CENTER_OFFSET[pc] ?? 0;
      // Boundary between previous white key (whiteIdx - 1) and next white key (whiteIdx)
      const boundaryX = whiteIdx * whiteWidth;
      const rawCenterX = boundaryX + offsetRatio * whiteWidth;
      const clampedX = Math.max(0, Math.min(1 - blackWidth, rawCenterX - blackWidth * 0.5));
      keys.push({
        midi,
        name,
        octave,
        isBlack: true,
        whiteIndex: Math.max(0, whiteIdx - 1),
        x: clampedX,
        width: blackWidth,
        centerX: clampedX + blackWidth * 0.5,
      });
    }
  }

  return keys;
}

export function buildKeyGeometryMap(range: KeyboardRangeId): Map<number, KeyGeometry> {
  const map = new Map<number, KeyGeometry>();
  for (const key of computeKeyGeometry(range)) {
    map.set(key.midi, key);
  }
  return map;
}
