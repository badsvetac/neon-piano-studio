export interface KeyBindingEntry {
  code: string;
  label: string;
  baseMidi: number; // MIDI pitch at octaveShift = 0
  layer: 'lower' | 'upper';
  isBlack: boolean;
}

/**
 * Two-row DAW-standard chromatic QWERTY layout (2.5 full octaves simultaneously):
 * - Lower row (C3..B3 at octaveShift=0): Z X C V B N M (whites), S D G H J (blacks)
 * - Upper row (C4..G5 at octaveShift=0): Q W E R T Y U I O P [ ] (whites), 2 3 5 6 7 9 0 = (blacks)
 * Uses KeyboardEvent.code so physical key positions stay musical on Turkish Q, US, and EU keyboards.
 */
const LOWER_LAYER: KeyBindingEntry[] = [
  { code: 'KeyZ', label: 'Z', baseMidi: 48, layer: 'lower', isBlack: false }, // C3
  { code: 'KeyS', label: 'S', baseMidi: 49, layer: 'lower', isBlack: true },  // C#3
  { code: 'KeyX', label: 'X', baseMidi: 50, layer: 'lower', isBlack: false }, // D3
  { code: 'KeyD', label: 'D', baseMidi: 51, layer: 'lower', isBlack: true },  // D#3
  { code: 'KeyC', label: 'C', baseMidi: 52, layer: 'lower', isBlack: false }, // E3
  { code: 'KeyV', label: 'V', baseMidi: 53, layer: 'lower', isBlack: false }, // F3
  { code: 'KeyG', label: 'G', baseMidi: 54, layer: 'lower', isBlack: true },  // F#3
  { code: 'KeyB', label: 'B', baseMidi: 55, layer: 'lower', isBlack: false }, // G3
  { code: 'KeyH', label: 'H', baseMidi: 56, layer: 'lower', isBlack: true },  // G#3
  { code: 'KeyN', label: 'N', baseMidi: 57, layer: 'lower', isBlack: false }, // A3
  { code: 'KeyJ', label: 'J', baseMidi: 58, layer: 'lower', isBlack: true },  // A#3
  { code: 'KeyM', label: 'M', baseMidi: 59, layer: 'lower', isBlack: false }, // B3
];

const UPPER_LAYER: KeyBindingEntry[] = [
  { code: 'KeyQ', label: 'Q', baseMidi: 60, layer: 'upper', isBlack: false }, // C4
  { code: 'Digit2', label: '2', baseMidi: 61, layer: 'upper', isBlack: true }, // C#4
  { code: 'KeyW', label: 'W', baseMidi: 62, layer: 'upper', isBlack: false }, // D4
  { code: 'Digit3', label: '3', baseMidi: 63, layer: 'upper', isBlack: true }, // D#4
  { code: 'KeyE', label: 'E', baseMidi: 64, layer: 'upper', isBlack: false }, // E4
  { code: 'KeyR', label: 'R', baseMidi: 65, layer: 'upper', isBlack: false }, // F4
  { code: 'Digit5', label: '5', baseMidi: 66, layer: 'upper', isBlack: true }, // F#4
  { code: 'KeyT', label: 'T', baseMidi: 67, layer: 'upper', isBlack: false }, // G4
  { code: 'Digit6', label: '6', baseMidi: 68, layer: 'upper', isBlack: true }, // G#4
  { code: 'KeyY', label: 'Y', baseMidi: 69, layer: 'upper', isBlack: false }, // A4
  { code: 'Digit7', label: '7', baseMidi: 70, layer: 'upper', isBlack: true }, // A#4
  { code: 'KeyU', label: 'U', baseMidi: 71, layer: 'upper', isBlack: false }, // B4
  { code: 'KeyI', label: 'I', baseMidi: 72, layer: 'upper', isBlack: false }, // C5
  { code: 'Digit9', label: '9', baseMidi: 73, layer: 'upper', isBlack: true }, // C#5
  { code: 'KeyO', label: 'O', baseMidi: 74, layer: 'upper', isBlack: false }, // D5
  { code: 'Digit0', label: '0', baseMidi: 75, layer: 'upper', isBlack: true }, // D#5
  { code: 'KeyP', label: 'P', baseMidi: 76, layer: 'upper', isBlack: false }, // E5
  { code: 'BracketLeft', label: '[', baseMidi: 77, layer: 'upper', isBlack: false }, // F5
  { code: 'Equal', label: '=', baseMidi: 78, layer: 'upper', isBlack: true }, // F#5
  { code: 'BracketRight', label: ']', baseMidi: 79, layer: 'upper', isBlack: false }, // G5
];

// Secondary ergonomic aliases for continuing lower-row scale smoothly into C4..E4
const ALIAS_CODE_TO_BASE_MIDI: Record<string, number> = {
  Comma: 60,   // C4
  KeyL: 61,    // C#4
  Period: 62,  // D4
  Semicolon: 63, // D#4
  Slash: 64,   // E4
};

export const KEY_MAP_LAYERS = {
  lower: LOWER_LAYER,
  upper: UPPER_LAYER,
  all: [...LOWER_LAYER, ...UPPER_LAYER],
} as const;

const CODE_TO_ENTRY = new Map<string, KeyBindingEntry>(
  KEY_MAP_LAYERS.all.map((entry) => [entry.code, entry])
);

const BASE_MIDI_TO_LABEL = new Map<number, string>(
  KEY_MAP_LAYERS.all.map((entry) => [entry.baseMidi, entry.label])
);

export function getMidiForKeyboardEvent(code: string, octaveShift = 0): number | null {
  const clampedShift = Math.max(-2, Math.min(2, Math.round(octaveShift)));
  const entry = CODE_TO_ENTRY.get(code);
  const baseMidi = entry ? entry.baseMidi : ALIAS_CODE_TO_BASE_MIDI[code];
  if (baseMidi === undefined) return null;

  const midi = baseMidi + clampedShift * 12;
  if (midi < 21 || midi > 108) return null;
  return midi;
}

export function getKeyBindingForMidi(midi: number, octaveShift = 0): string | null {
  const clampedShift = Math.max(-2, Math.min(2, Math.round(octaveShift)));
  const baseMidi = midi - clampedShift * 12;
  return BASE_MIDI_TO_LABEL.get(baseMidi) ?? null;
}

export function isPianoKeyboardCode(code: string): boolean {
  return CODE_TO_ENTRY.has(code) || code in ALIAS_CODE_TO_BASE_MIDI;
}
