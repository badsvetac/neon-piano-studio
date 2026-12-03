import type { AudioLevels } from './audio';
import type { ActiveKeyState, HitFeedback, HitQuality } from './gameplay';
import type { NoteHand } from './music';

export type VisualizerThemeId =
  | 'rousseau-neon'
  | 'ember-fire'
  | 'aurora-borealis'
  | 'cyberpunk-laser'
  | 'starlight-kassia'
  | 'lofi-midnight';

export type VisualizerStyleMode =
  | 'waterfall'
  | 'saber-pulse'
  | 'aurora-ribbons'
  | 'starburst-galaxies'
  | 'minimal-concert';

export type KeyLabelMode = 'none' | 'c-only' | 'notes' | 'qwerty' | 'both';

export interface VisualizerConfig {
  themeId: VisualizerThemeId;
  styleMode: VisualizerStyleMode;
  lookaheadSeconds: number;     // 1.2 .. 4.5 (lower = faster falling bars)
  glowIntensity: number;        // 0 .. 1.5
  particleDensity: number;      // 0 .. 1.5
  showParticles: boolean;
  showShockwaves: boolean;
  showLaserLine: boolean;
  showSpectrum: boolean;
  showMeasureLines: boolean;
  showNoteLabelsOnBars: boolean;
  showGuideBeams: boolean;
  mirrorReflection: boolean;
}

export const DEFAULT_VISUALIZER_CONFIG: VisualizerConfig = {
  themeId: 'rousseau-neon',
  styleMode: 'waterfall',
  lookaheadSeconds: 2.6,
  glowIntensity: 1.05,
  particleDensity: 1.0,
  showParticles: true,
  showShockwaves: true,
  showLaserLine: true,
  showSpectrum: true,
  showMeasureLines: true,
  showNoteLabelsOnBars: false,
  showGuideBeams: true,
  mirrorReflection: true,
};

export interface KeyGeometry {
  midi: number;
  name: string;
  octave: number;
  isBlack: boolean;
  whiteIndex: number; // integer for white keys, left-adjacent white index for black keys
  x: number;          // normalized 0 .. 1 left edge
  width: number;      // normalized 0 .. 1 width
  centerX: number;    // normalized 0 .. 1 horizontal center
}

export interface ParticleBurstEvent {
  midi: number;
  velocity: number; // 0 .. 1
  hand: NoteHand;
  quality?: HitQuality;
  timestamp: number;
}

export interface RealtimeVisualState {
  currentTime: number;
  songDuration: number;
  isPlaying: boolean;
  isWaitingForUser: boolean;
  tempoScale: number;
  sustainDown: boolean;
  activeKeys: Map<number, ActiveKeyState>;
  expectedNotes: Set<number>;
  hitNoteIds: Set<string>;
  missedNoteIds: Set<string>;
  pendingBursts: ParticleBurstEvent[];
  recentFeedback: HitFeedback | null;
  audioLevels: AudioLevels;
  frequencyData: Uint8Array<ArrayBuffer>;
  waveformData: Uint8Array<ArrayBuffer>;
  hasAudioSignal: boolean;
  frameCount: number;
}
