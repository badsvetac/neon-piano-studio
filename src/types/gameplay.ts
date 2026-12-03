import type { NoteHand, Song } from './music';

export type PlayMode = 'free' | 'watch' | 'easy' | 'full-easy';

export type InputSource = 'mouse' | 'touch' | 'keyboard' | 'midi' | 'song' | 'magic';

export type UserInputSource = Exclude<InputSource, 'song' | 'magic'>;

export interface EasySettings {
  waitMode: boolean;                 // pause playback at next chord until user plays it
  timingToleranceMs: number;         // generous hit timing window (ms)
  forgiveAdjacentSemitones: boolean; // ±1 semitone counts as forgiven & plays correct note
  simplifyChords: boolean;           // hitting any 1 note of a chord completes the chord
  rightHandOnly: boolean;            // auto-play left hand while user plays right hand
}

export const DEFAULT_EASY_SETTINGS: EasySettings = {
  waitMode: true,
  timingToleranceMs: 280,
  forgiveAdjacentSemitones: true,
  simplifyChords: true,
  rightHandOnly: false,
};

export type HitQuality = 'perfect' | 'good' | 'forgiven' | 'miss';

export interface HitFeedback {
  id: number;
  midi: number;
  noteName: string;
  quality: HitQuality;
  deltaMs: number;
  timestamp: number; // performance.now()
  magicMapped?: boolean;
}

export interface GameplayStats {
  score: number;
  streak: number;
  maxStreak: number;
  perfectCount: number;
  goodCount: number;
  forgivenCount: number;
  missCount: number;
  totalNotes: number;
  completedNotes: number;
  accuracy: number; // 0 .. 100
}

export const INITIAL_GAMEPLAY_STATS: GameplayStats = {
  score: 0,
  streak: 0,
  maxStreak: 0,
  perfectCount: 0,
  goodCount: 0,
  forgivenCount: 0,
  missCount: 0,
  totalNotes: 0,
  completedNotes: 0,
  accuracy: 100,
};

export interface MidiDeviceInfo {
  id: string;
  name: string;
  manufacturer: string;
  state: 'connected' | 'disconnected';
}

export interface ActiveKeyState {
  midi: number;
  velocity: number; // 0 .. 1
  source: InputSource;
  hand?: NoteHand;
  pressedAt: number; // performance.now()
  colorOverride?: string;
}

export interface GameplayControllerAPI {
  loadSong(song: Song | null): void;
  getSong(): Song | null;

  play(): void;
  pause(): void;
  togglePlay(): void;
  restart(): void;
  seek(timeSec: number): void;

  setMode(mode: PlayMode): void;
  setEasySettings(partial: Partial<EasySettings>): void;
  setTempoScale(scale: number): void;
  setLoop(enabled: boolean, startSec?: number, endSec?: number): void;

  /**
   * Handles a live note-on from mouse, touch, PC keyboard, or hardware MIDI.
   * Returns the actual MIDI note number(s) triggered (in Full-Easy Any-Key mode
   * this returns the next song chord's MIDI notes regardless of which key was pressed).
   */
  handleUserNoteOn(midi: number, velocity: number, source: UserInputSource): number[];
  handleUserNoteOff(midi: number, source: UserInputSource): void;
  handleSustainPedal(down: boolean): void;

  /**
   * Called each animation frame with performance.now().
   * Advances the tempo-scaled song clock, fires scheduled notes, manages Wait Mode,
   * and updates realtimeBus without triggering React re-renders.
   */
  tick(nowMs: number): void;

  dispose(): void;
}
