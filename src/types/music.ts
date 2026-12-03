export type Hand = 'left' | 'right' | 'both';

export type NoteHand = 'left' | 'right';

export type KeyboardRangeId = '61' | '88';

export type SongSource = 'builtin' | 'midi-upload' | 'notation-editor';

export type SongDifficulty = 'beginner' | 'intermediate' | 'advanced';

export interface NoteEvent {
  id: string;
  midi: number;           // 21 (A0) .. 108 (C8)
  name: string;           // e.g. 'C4', 'F#5'
  time: number;           // start time in seconds (at 1.0x tempo)
  duration: number;       // duration in seconds (at 1.0x tempo)
  velocity: number;       // 0 .. 1
  hand: NoteHand;
  trackIndex?: number;
  channel?: number;
  chordGroupId?: number;  // optional simultaneous chord bucket index
}

export interface PedalEvent {
  time: number;           // seconds
  value: number;          // 0 .. 1 (>= 0.5 = sustain pressed)
}

export interface TempoEvent {
  time: number;           // seconds
  bpm: number;
}

export interface Song {
  id: string;
  title: string;
  artist: string;
  bpm: number;
  duration: number;       // total duration in seconds (at 1.0x tempo)
  difficulty: SongDifficulty;
  source: SongSource;
  tags?: string[];
  timeSignature?: [number, number];
  notes: NoteEvent[];     // sorted ascending by time, then midi
  pedals?: PedalEvent[];
  tempos?: TempoEvent[];
  notationText?: string;  // text notation source if created/editable in studio
}

export interface NotationParseError {
  line: number;
  column: number;
  token: string;
  message: string;
}

export interface NotationParseResult {
  ok: boolean;
  notes: NoteEvent[];
  duration: number;
  bpm: number;
  errors: NotationParseError[];
}
