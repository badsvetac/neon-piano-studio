import { create } from 'zustand';
import {
  DEFAULT_AUDIO_FX,
  INSTRUMENT_CATALOG,
  type AudioFxState,
  type InstrumentId,
  type InstrumentStatusEvent,
} from '../types/audio';
import {
  DEFAULT_EASY_SETTINGS,
  INITIAL_GAMEPLAY_STATS,
  type EasySettings,
  type GameplayStats,
  type HitFeedback,
  type MidiDeviceInfo,
  type PlayMode,
} from '../types/gameplay';
import type { KeyboardRangeId, Song } from '../types/music';
import {
  DEFAULT_VISUALIZER_CONFIG,
  type KeyLabelMode,
  type ParticleBurstEvent,
  type RealtimeVisualState,
  type VisualizerConfig,
} from '../types/visualizer';

export type UILanguage = 'tr' | 'en';

export type DrawerPanelId = 'none' | 'sound-fx' | 'visualizer' | 'credits';

export type SongModalTab = 'library' | 'upload' | 'editor';

/**
 * Non-reactive 60fps bridge shared across AudioEngine, GameplayController,
 * VisualizerCanvas, and PianoKeyboard. Mutated directly inside requestAnimationFrame
 * so high-frequency note/FFT/particle updates never trigger React re-renders.
 */
export const realtimeBus: RealtimeVisualState = {
  currentTime: 0,
  songDuration: 0,
  isPlaying: false,
  isWaitingForUser: false,
  tempoScale: DEFAULT_AUDIO_FX.tempoScale,
  sustainDown: false,
  activeKeys: new Map(),
  expectedNotes: new Set(),
  hitNoteIds: new Set(),
  missedNoteIds: new Set(),
  pendingBursts: [],
  recentFeedback: null,
  audioLevels: {
    rms: 0,
    bass: 0,
    mid: 0,
    treble: 0,
    peak: 0,
  },
  frequencyData: new Uint8Array(new ArrayBuffer(1024)),
  waveformData: new Uint8Array(new ArrayBuffer(1024)),
  hasAudioSignal: false,
  frameCount: 0,
};

const MAX_PENDING_BURSTS = 128;

export function emitParticleBurst(event: Omit<ParticleBurstEvent, 'timestamp'>): void {
  if (realtimeBus.pendingBursts.length >= MAX_PENDING_BURSTS) {
    realtimeBus.pendingBursts.shift();
  }
  realtimeBus.pendingBursts.push({
    ...event,
    timestamp: performance.now(),
  });
}

export function clearRealtimeActiveKeys(): void {
  realtimeBus.activeKeys.clear();
  realtimeBus.expectedNotes.clear();
}

export function resetRealtimeBusForSong(duration: number): void {
  realtimeBus.currentTime = 0;
  realtimeBus.songDuration = Math.max(0, duration);
  realtimeBus.isPlaying = false;
  realtimeBus.isWaitingForUser = false;
  realtimeBus.activeKeys.clear();
  realtimeBus.expectedNotes.clear();
  realtimeBus.hitNoteIds.clear();
  realtimeBus.missedNoteIds.clear();
  realtimeBus.pendingBursts.length = 0;
  realtimeBus.recentFeedback = null;
}

function createInitialInstrumentStatus(): Record<InstrumentId, InstrumentStatusEvent> {
  const status = {} as Record<InstrumentId, InstrumentStatusEvent>;
  for (const meta of INSTRUMENT_CATALOG) {
    status[meta.id] = {
      instrumentId: meta.id,
      status: meta.usesNetworkSamples ? 'idle' : 'ready',
      progress: meta.usesNetworkSamples ? 0 : 1,
    };
  }
  return status;
}

export interface PianoStoreState {
  // Language
  language: UILanguage;
  setLanguage: (language: UILanguage) => void;
  toggleLanguage: () => void;

  // Songs
  songs: Song[];
  currentSongId: string | null;
  setSongs: (songs: Song[]) => void;
  addSong: (song: Song, selectImmediately?: boolean) => void;
  updateSong: (song: Song) => void;
  removeSong: (songId: string) => void;
  setCurrentSongId: (songId: string | null) => void;

  // Gameplay & transport
  playMode: PlayMode;
  isPlaying: boolean;
  isWaitingForUser: boolean;
  loopEnabled: boolean;
  easySettings: EasySettings;
  stats: GameplayStats;
  lastHitFeedback: HitFeedback | null;
  setPlayMode: (mode: PlayMode) => void;
  setIsPlaying: (playing: boolean) => void;
  setIsWaitingForUser: (waiting: boolean) => void;
  setLoopEnabled: (enabled: boolean) => void;
  updateEasySettings: (partial: Partial<EasySettings>) => void;
  setStats: (stats: GameplayStats) => void;
  resetStats: (totalNotes?: number) => void;
  setLastHitFeedback: (feedback: HitFeedback | null) => void;

  // Audio & FX
  instrumentId: InstrumentId;
  instrumentStatus: Record<InstrumentId, InstrumentStatusEvent>;
  audioReady: boolean;
  sustainDown: boolean;
  fx: AudioFxState;
  setInstrumentId: (id: InstrumentId) => void;
  setInstrumentStatus: (ev: InstrumentStatusEvent) => void;
  setAudioReady: (ready: boolean) => void;
  setSustainDown: (down: boolean) => void;
  setFx: (partial: Partial<AudioFxState>) => void;
  replaceFx: (nextFx: AudioFxState) => void;
  resetFx: () => void;

  // Visualizer & Keyboard
  visualizerConfig: VisualizerConfig;
  keyboardRange: KeyboardRangeId;
  keyLabelMode: KeyLabelMode;
  octaveShift: number; // -2 .. +2
  updateVisualizerConfig: (partial: Partial<VisualizerConfig>) => void;
  setKeyboardRange: (range: KeyboardRangeId) => void;
  setKeyLabelMode: (mode: KeyLabelMode) => void;
  setOctaveShift: (shift: number) => void;

  // Hardware MIDI
  midiSupported: boolean;
  midiConnected: boolean;
  midiDevices: MidiDeviceInfo[];
  setMidiSupported: (supported: boolean) => void;
  setMidiDevices: (devices: MidiDeviceInfo[]) => void;

  // Panels & Modals
  activeDrawer: DrawerPanelId;
  songModalOpen: boolean;
  songModalTab: SongModalTab;
  creditsOpen: boolean;
  setActiveDrawer: (panel: DrawerPanelId) => void;
  toggleDrawer: (panel: Exclude<DrawerPanelId, 'none'>) => void;
  setSongModalOpen: (open: boolean, tab?: SongModalTab) => void;
  setSongModalTab: (tab: SongModalTab) => void;
  setCreditsOpen: (open: boolean) => void;
}

export const usePianoStore = create<PianoStoreState>((set) => ({
  // Language (Turkish default, English toggle)
  language: 'tr',
  setLanguage: (language) => set({ language }),
  toggleLanguage: () =>
    set((state) => ({ language: state.language === 'tr' ? 'en' : 'tr' })),

  // Songs
  songs: [],
  currentSongId: null,
  setSongs: (songs) =>
    set((state) => ({
      songs,
      currentSongId:
        state.currentSongId && songs.some((s) => s.id === state.currentSongId)
          ? state.currentSongId
          : (songs[0]?.id ?? null),
    })),
  addSong: (song, selectImmediately = true) =>
    set((state) => {
      const exists = state.songs.some((s) => s.id === song.id);
      const nextSongs = exists
        ? state.songs.map((s) => (s.id === song.id ? song : s))
        : [song, ...state.songs];
      return {
        songs: nextSongs,
        currentSongId: selectImmediately ? song.id : state.currentSongId,
      };
    }),
  updateSong: (song) =>
    set((state) => ({
      songs: state.songs.map((s) => (s.id === song.id ? song : s)),
    })),
  removeSong: (songId) =>
    set((state) => {
      const nextSongs = state.songs.filter((s) => s.id !== songId);
      const nextCurrent =
        state.currentSongId === songId ? (nextSongs[0]?.id ?? null) : state.currentSongId;
      return { songs: nextSongs, currentSongId: nextCurrent };
    }),
  setCurrentSongId: (currentSongId) => set({ currentSongId }),

  // Gameplay & transport
  playMode: 'watch',
  isPlaying: false,
  isWaitingForUser: false,
  loopEnabled: false,
  easySettings: { ...DEFAULT_EASY_SETTINGS },
  stats: { ...INITIAL_GAMEPLAY_STATS },
  lastHitFeedback: null,
  setPlayMode: (playMode) => set({ playMode }),
  setIsPlaying: (isPlaying) => {
    realtimeBus.isPlaying = isPlaying;
    set({ isPlaying });
  },
  setIsWaitingForUser: (isWaitingForUser) => {
    realtimeBus.isWaitingForUser = isWaitingForUser;
    set({ isWaitingForUser });
  },
  setLoopEnabled: (loopEnabled) => set({ loopEnabled }),
  updateEasySettings: (partial) =>
    set((state) => ({
      easySettings: { ...state.easySettings, ...partial },
    })),
  setStats: (stats) => set({ stats }),
  resetStats: (totalNotes = 0) =>
    set({
      stats: { ...INITIAL_GAMEPLAY_STATS, totalNotes },
      lastHitFeedback: null,
    }),
  setLastHitFeedback: (lastHitFeedback) => {
    realtimeBus.recentFeedback = lastHitFeedback;
    set({ lastHitFeedback });
  },

  // Audio & FX
  instrumentId: 'concert-grand',
  instrumentStatus: createInitialInstrumentStatus(),
  audioReady: false,
  sustainDown: false,
  fx: { ...DEFAULT_AUDIO_FX },
  setInstrumentId: (instrumentId) => set({ instrumentId }),
  setInstrumentStatus: (ev) =>
    set((state) => ({
      instrumentStatus: {
        ...state.instrumentStatus,
        [ev.instrumentId]: ev,
      },
    })),
  setAudioReady: (audioReady) => set({ audioReady }),
  setSustainDown: (sustainDown) => {
    realtimeBus.sustainDown = sustainDown;
    set({ sustainDown });
  },
  setFx: (partial) =>
    set((state) => {
      const nextFx: AudioFxState = { ...state.fx, ...partial };
      realtimeBus.tempoScale = nextFx.tempoScale;
      return { fx: nextFx };
    }),
  replaceFx: (nextFx) => {
    realtimeBus.tempoScale = nextFx.tempoScale;
    set({ fx: { ...nextFx } });
  },
  resetFx: () => {
    realtimeBus.tempoScale = DEFAULT_AUDIO_FX.tempoScale;
    set({ fx: { ...DEFAULT_AUDIO_FX } });
  },

  // Visualizer & Keyboard
  visualizerConfig: { ...DEFAULT_VISUALIZER_CONFIG },
  keyboardRange: '61',
  keyLabelMode: 'both',
  octaveShift: 0,
  updateVisualizerConfig: (partial) =>
    set((state) => ({
      visualizerConfig: { ...state.visualizerConfig, ...partial },
    })),
  setKeyboardRange: (keyboardRange) => set({ keyboardRange }),
  setKeyLabelMode: (keyLabelMode) => set({ keyLabelMode }),
  setOctaveShift: (shift) =>
    set({ octaveShift: Math.max(-2, Math.min(2, Math.round(shift))) }),

  // Hardware MIDI
  midiSupported: typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator,
  midiConnected: false,
  midiDevices: [],
  setMidiSupported: (midiSupported) => set({ midiSupported }),
  setMidiDevices: (midiDevices) =>
    set({
      midiDevices,
      midiConnected: midiDevices.some((d) => d.state === 'connected'),
    }),

  // Panels & Modals
  activeDrawer: 'none',
  songModalOpen: false,
  songModalTab: 'library',
  creditsOpen: false,
  setActiveDrawer: (activeDrawer) => set({ activeDrawer }),
  toggleDrawer: (panel) =>
    set((state) => ({
      activeDrawer: state.activeDrawer === panel ? 'none' : panel,
    })),
  setSongModalOpen: (open, tab) =>
    set((state) => ({
      songModalOpen: open,
      songModalTab: tab ?? state.songModalTab,
    })),
  setSongModalTab: (songModalTab) => set({ songModalTab }),
  setCreditsOpen: (creditsOpen) => set({ creditsOpen }),
}));
