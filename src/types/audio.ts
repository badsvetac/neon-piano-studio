export type InstrumentId =
  | 'concert-grand'
  | 'felt-lofi'
  | 'rhodes'
  | 'bright-stage'
  | 'music-box'
  | 'harpsichord'
  | 'synth-cyber'
  | 'dream-pad';

export type InstrumentLoadStatus = 'idle' | 'loading' | 'ready' | 'fallback';

export interface InstrumentMeta {
  id: InstrumentId;
  name: string;
  shortName: string;
  category: 'acoustic' | 'electric' | 'plucked' | 'synth';
  description: string;
  usesNetworkSamples: boolean;
  defaultRelease: number; // seconds
}

export type FxPresetId =
  | 'concert'
  | 'slowed-reverb'
  | 'nightcore'
  | 'lofi-tape'
  | 'cathedral'
  | 'neon-synthwave'
  | 'custom';

export interface AudioFxState {
  presetId: FxPresetId;
  tempoScale: number;          // 0.50 .. 1.50 (used by GameplayController clock)
  pitchShiftSemitones: number; // -12 .. +12 (step 0.5 or 1)
  detuneCents: number;         // -50 .. +50 fine detune
  reverbWet: number;           // 0 .. 1
  reverbDecay: number;         // 0.5 .. 8.0 seconds
  delayWet: number;            // 0 .. 0.85
  delayTime: number;           // 0.08 .. 0.85 seconds
  delayFeedback: number;       // 0 .. 0.72
  lowpassHz: number;           // 600 .. 20000 Hz (log slider in UI)
  warmth: number;              // 0 .. 1 (tape saturation + low-shelf)
  vinylCrackle: number;        // 0 .. 1
  chorusMix: number;           // 0 .. 1
  releaseTime: number;         // 0.15 .. 3.0 seconds
  masterVolume: number;        // 0 .. 1
}

export interface FxPreset {
  id: Exclude<FxPresetId, 'custom'>;
  name: string;
  tagline: string;
  fx: Omit<AudioFxState, 'presetId'>;
}

export interface AudioLevels {
  rms: number;    // 0 .. 1
  bass: number;   // 0 .. 1 (20–250 Hz)
  mid: number;    // 0 .. 1 (250–2500 Hz)
  treble: number; // 0 .. 1 (2500–12000 Hz)
  peak: number;   // 0 .. 1
}

export interface InstrumentStatusEvent {
  instrumentId: InstrumentId;
  status: InstrumentLoadStatus;
  progress: number; // 0 .. 1
  error?: string;
}

export interface AudioEngineAPI {
  ensureStarted(): Promise<void>; // resumes AudioContext on first user gesture
  setInstrument(id: InstrumentId): Promise<void>;
  getInstrument(): InstrumentId;
  getLoadStatus(id?: InstrumentId): InstrumentStatusEvent;
  onStatusChange(cb: (ev: InstrumentStatusEvent) => void): () => void;

  noteOn(midi: number, velocity?: number, sourceId?: string): void; // velocity 0..1
  noteOff(midi: number, sourceId?: string): void;
  setSustainPedal(down: boolean): void;
  stopAllNotes(): void;

  setFx(partial: Partial<AudioFxState>): void;
  applyPreset(presetId: Exclude<FxPresetId, 'custom'>): void;
  getFx(): AudioFxState;

  // Zero-allocation 60fps visualizer taps
  getAnalyser(): AnalyserNode | null;
  getFrequencyData(target: Uint8Array<ArrayBuffer>): boolean;
  getWaveformData(target: Uint8Array<ArrayBuffer>): boolean;
  getAudioLevels(): AudioLevels;

  dispose(): void;
}

export const DEFAULT_AUDIO_FX: AudioFxState = {
  presetId: 'concert',
  tempoScale: 1.0,
  pitchShiftSemitones: 0,
  detuneCents: 0,
  reverbWet: 0.22,
  reverbDecay: 2.1,
  delayWet: 0.0,
  delayTime: 0.35,
  delayFeedback: 0.25,
  lowpassHz: 18000,
  warmth: 0.05,
  vinylCrackle: 0.0,
  chorusMix: 0.0,
  releaseTime: 0.65,
  masterVolume: 0.85,
};

export const INSTRUMENT_CATALOG: InstrumentMeta[] = [
  {
    id: 'concert-grand',
    name: 'Concert Grand',
    shortName: 'Grand',
    category: 'acoustic',
    description: 'Rich Steinway-style concert grand piano with natural hall dynamics.',
    usesNetworkSamples: true,
    defaultRelease: 0.65,
  },
  {
    id: 'felt-lofi',
    name: 'Felt / Lo-Fi Upright',
    shortName: 'Felt',
    category: 'acoustic',
    description: 'Intimate muted felt upright with warm lows and soft hammer touch.',
    usesNetworkSamples: true,
    defaultRelease: 0.85,
  },
  {
    id: 'rhodes',
    name: 'Electric Rhodes',
    shortName: 'Rhodes',
    category: 'electric',
    description: 'Warm bell-tine electric piano ideal for neo-soul and slowed grooves.',
    usesNetworkSamples: true,
    defaultRelease: 0.75,
  },
  {
    id: 'bright-stage',
    name: 'Bright Stage Piano',
    shortName: 'Stage',
    category: 'acoustic',
    description: 'Crisp, shimmering studio piano that cuts through lush effects.',
    usesNetworkSamples: true,
    defaultRelease: 0.6,
  },
  {
    id: 'music-box',
    name: 'Music Box / Celesta',
    shortName: 'Celesta',
    category: 'plucked',
    description: 'Crystalline celesta chimes across all 88 keys for dreamy melodies.',
    usesNetworkSamples: true,
    defaultRelease: 1.15,
  },
  {
    id: 'harpsichord',
    name: 'Harpsichord',
    shortName: 'Harpsi',
    category: 'plucked',
    description: 'Baroque plucked strings with articulated attack and crisp decay.',
    usesNetworkSamples: true,
    defaultRelease: 0.18,
  },
  {
    id: 'synth-cyber',
    name: 'Synth / Cyber Piano',
    shortName: 'Cyber',
    category: 'synth',
    description: 'Zero-latency detuned analog-style synth keys with resonant pluck.',
    usesNetworkSamples: false,
    defaultRelease: 0.55,
  },
  {
    id: 'dream-pad',
    name: 'Dream Pad Piano',
    shortName: 'Dream',
    category: 'synth',
    description: 'Grand piano layered with a blooming octave-shimmer ambient pad.',
    usesNetworkSamples: true,
    defaultRelease: 1.8,
  },
];
