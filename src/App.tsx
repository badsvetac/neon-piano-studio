import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getAudioEngine } from './audio';
import { CreditsModal } from './components/CreditsModal';
import { HudOverlay } from './components/HudOverlay';
import { PianoKeyboard } from './components/PianoKeyboard';
import { SongStudioModal } from './components/SongStudioModal';
import { SoundFxDrawer } from './components/SoundFxDrawer';
import { TopBar } from './components/TopBar';
import { VisualizerPanel } from './components/VisualizerPanel';
import {
  GameplayController,
  WebMidiManager,
  getMidiForKeyboardEvent,
} from './engine';
import { BUILT_IN_SONGS } from './songs/builtInSongs';
import { usePianoStore } from './store/usePianoStore';
import type { AudioEngineAPI, AudioFxState, FxPresetId, InstrumentId } from './types/audio';
import type { PlayMode, UserInputSource } from './types/gameplay';
import type { Song } from './types/music';
import { VisualizerCanvas } from './visualizer';

const IGNORED_FULL_EASY_CODES = new Set([
  'Escape',
  'Tab',
  'CapsLock',
  'ShiftLeft',
  'ShiftRight',
  'ControlLeft',
  'ControlRight',
  'AltLeft',
  'AltRight',
  'MetaLeft',
  'MetaRight',
  'ContextMenu',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
  'PrintScreen',
  'ScrollLock',
  'Pause',
  'Insert',
  'Home',
  'PageUp',
  'Delete',
  'End',
  'PageDown',
  'NumLock',
]);

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return false;
}

function isFullEasyTriggerKey(e: KeyboardEvent): boolean {
  if (IGNORED_FULL_EASY_CODES.has(e.code)) return false;
  if (/^F\d{1,2}$/.test(e.code)) return false;
  return (
    e.code.startsWith('Key') ||
    e.code.startsWith('Digit') ||
    e.code.startsWith('Numpad') ||
    e.code === 'Enter' ||
    e.code === 'Backspace' ||
    e.code === 'Minus' ||
    e.code === 'Equal' ||
    e.code === 'BracketLeft' ||
    e.code === 'BracketRight' ||
    e.code === 'Backslash' ||
    e.code === 'Semicolon' ||
    e.code === 'Quote' ||
    e.code === 'Comma' ||
    e.code === 'Period' ||
    e.code === 'Slash' ||
    e.code === 'Backquote'
  );
}

export const App: React.FC = () => {
  const songs = usePianoStore((s) => s.songs);
  const currentSongId = usePianoStore((s) => s.currentSongId);
  const playMode = usePianoStore((s) => s.playMode);
  const easySettings = usePianoStore((s) => s.easySettings);
  const loopEnabled = usePianoStore((s) => s.loopEnabled);
  const keyboardRange = usePianoStore((s) => s.keyboardRange);
  const activeDrawer = usePianoStore((s) => s.activeDrawer);
  const setActiveDrawer = usePianoStore((s) => s.setActiveDrawer);
  const songModalOpen = usePianoStore((s) => s.songModalOpen);
  const setSongModalOpen = usePianoStore((s) => s.setSongModalOpen);
  const creditsOpen = usePianoStore((s) => s.creditsOpen);
  const setCreditsOpen = usePianoStore((s) => s.setCreditsOpen);
  const fx = usePianoStore((s) => s.fx);

  const [audioEngine] = useState<AudioEngineAPI>(() => getAudioEngine());
  const controllerRef = useRef<GameplayController | null>(null);
  const activeKeyboardMidisRef = useRef<Map<string, number>>(new Map());
  const activeMagicCodesRef = useRef<Set<string>>(new Set());
  const loadedSongIdRef = useRef<string | null>(null);

  const currentSong = useMemo(
    () => songs.find((s) => s.id === currentSongId) ?? null,
    [songs, currentSongId]
  );

  // Lazy unlock AudioContext on first user gesture
  const unlockAudio = useCallback(() => {
    void audioEngine.ensureStarted().then(() => {
      if (!usePianoStore.getState().audioReady) {
        usePianoStore.getState().setAudioReady(true);
      }
    });
  }, [audioEngine]);

  // 1. Seed built-in songs & initialize GameplayController + AudioEngine status + Web MIDI
  useEffect(() => {
    const store = usePianoStore.getState();
    if (store.songs.length === 0) {
      store.setSongs(BUILT_IN_SONGS);
    }

    // Subscribe to instrument loading updates
    const unsubAudioStatus = audioEngine.onStatusChange((ev) => {
      usePianoStore.getState().setInstrumentStatus(ev);
    });

    // Instantiate gameplay controller
    const controller = new GameplayController(audioEngine);
    controllerRef.current = controller;

    // Load initial selected song
    const initialStore = usePianoStore.getState();
    const initialSong =
      initialStore.songs.find((s) => s.id === initialStore.currentSongId) ??
      initialStore.songs[0] ??
      null;
    if (initialSong) {
      loadedSongIdRef.current = initialSong.id;
      controller.loadSong(initialSong);
    }

    // Sync initial FX state into engine
    audioEngine.setFx(initialStore.fx);
    controller.setTempoScale(initialStore.fx.tempoScale);
    controller.setMode(initialStore.playMode);
    controller.setEasySettings(initialStore.easySettings);
    controller.setLoop(initialStore.loopEnabled);

    // Connect hardware Web MIDI with hot-plug support
    const webMidi = new WebMidiManager({
      onNoteOn: (midi, velocity) => {
        unlockAudio();
        controllerRef.current?.handleUserNoteOn(midi, velocity, 'midi');
      },
      onNoteOff: (midi) => {
        controllerRef.current?.handleUserNoteOff(midi, 'midi');
      },
      onSustain: (down) => {
        controllerRef.current?.handleSustainPedal(down);
      },
      onDevicesChange: (devices) => {
        usePianoStore.getState().setMidiDevices(devices);
      },
    });
    usePianoStore.getState().setMidiSupported(webMidi.isSupported());
    void webMidi.connect();

    return () => {
      unsubAudioStatus();
      webMidi.dispose();
      controller.dispose();
      controllerRef.current = null;
    };
  }, [audioEngine, unlockAudio]);

  // 2. Keep GameplayController synced when selected song changes
  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller) return;
    const nextId = currentSong?.id ?? null;
    if (loadedSongIdRef.current !== nextId) {
      loadedSongIdRef.current = nextId;
      controller.loadSong(currentSong);
    }
  }, [currentSong]);

  // 3. Sync mode, easy settings, loop, and tempoScale
  useEffect(() => {
    controllerRef.current?.setMode(playMode);
  }, [playMode]);

  useEffect(() => {
    controllerRef.current?.setEasySettings(easySettings);
  }, [easySettings]);

  useEffect(() => {
    controllerRef.current?.setLoop(loopEnabled);
  }, [loopEnabled]);

  useEffect(() => {
    controllerRef.current?.setTempoScale(fx.tempoScale);
  }, [fx.tempoScale]);

  // 4. PC Keyboard bindings (QWERTY piano + Full Easy Any-Key + Space sustain + Octave + Esc)
  useEffect(() => {
    const releaseAllKeyboardInputs = () => {
      const controller = controllerRef.current;
      if (controller) {
        for (const midi of activeKeyboardMidisRef.current.values()) {
          controller.handleUserNoteOff(midi, 'keyboard');
        }
        for (const code of activeMagicCodesRef.current.values()) {
          controller.handleMagicKeyRelease(code);
        }
        if (usePianoStore.getState().sustainDown) {
          controller.handleSustainPedal(false);
        }
      }
      activeKeyboardMidisRef.current.clear();
      activeMagicCodesRef.current.clear();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      // Escape always closes active modals or drawers cleanly
      if (e.code === 'Escape') {
        const state = usePianoStore.getState();
        if (state.creditsOpen) {
          state.setCreditsOpen(false);
          return;
        }
        if (state.songModalOpen) {
          state.setSongModalOpen(false);
          return;
        }
        if (state.activeDrawer !== 'none') {
          state.setActiveDrawer('none');
          return;
        }
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;

      const state = usePianoStore.getState();
      // Do not trigger piano notes while modal dialogs are open
      if (state.songModalOpen || state.creditsOpen) return;

      if (e.repeat) {
        if (e.code === 'Space') e.preventDefault();
        return;
      }

      // Octave shift via Left / Right arrow keys
      if (e.code === 'ArrowLeft') {
        e.preventDefault();
        state.setOctaveShift(state.octaveShift - 1);
        return;
      }
      if (e.code === 'ArrowRight') {
        e.preventDefault();
        state.setOctaveShift(state.octaveShift + 1);
        return;
      }

      // Spacebar holds sustain pedal
      if (e.code === 'Space') {
        e.preventDefault();
        unlockAudio();
        controllerRef.current?.handleSustainPedal(true);
        return;
      }

      // Full Easy Mode: ANY normal letter / number / punctuation key plays the next song chord!
      if (state.playMode === 'full-easy') {
        if (isFullEasyTriggerKey(e)) {
          e.preventDefault();
          unlockAudio();
          activeMagicCodesRef.current.add(e.code);
          controllerRef.current?.handleMagicKeyPress(e.code, 0.86);
        }
        return;
      }

      // Standard mapped QWERTY piano input
      const midi = getMidiForKeyboardEvent(e.code, state.octaveShift);
      if (midi !== null) {
        e.preventDefault();
        unlockAudio();
        activeKeyboardMidisRef.current.set(e.code, midi);
        controllerRef.current?.handleUserNoteOn(midi, 0.84, 'keyboard');
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        if (usePianoStore.getState().sustainDown) {
          controllerRef.current?.handleSustainPedal(false);
        }
        return;
      }

      if (activeMagicCodesRef.current.has(e.code)) {
        activeMagicCodesRef.current.delete(e.code);
        controllerRef.current?.handleMagicKeyRelease(e.code);
      }

      const activeMidi = activeKeyboardMidisRef.current.get(e.code);
      if (activeMidi !== undefined) {
        activeKeyboardMidisRef.current.delete(e.code);
        controllerRef.current?.handleUserNoteOff(activeMidi, 'keyboard');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', releaseAllKeyboardInputs);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', releaseAllKeyboardInputs);
      releaseAllKeyboardInputs();
    };
  }, [unlockAudio]);

  // 5. Transport & Mode Callbacks
  const handleTogglePlay = useCallback(() => {
    unlockAudio();
    const state = usePianoStore.getState();
    if (state.playMode === 'free') {
      state.setPlayMode('watch');
      controllerRef.current?.setMode('watch');
      controllerRef.current?.play();
      return;
    }
    controllerRef.current?.togglePlay();
  }, [unlockAudio]);

  const handleRestart = useCallback(() => {
    unlockAudio();
    controllerRef.current?.restart();
  }, [unlockAudio]);

  const handleSeek = useCallback((timeSec: number) => {
    controllerRef.current?.seek(timeSec);
  }, []);

  const handleSelectMode = useCallback(
    (mode: PlayMode) => {
      const store = usePianoStore.getState();
      store.setPlayMode(mode);
      controllerRef.current?.setMode(mode);

      if (mode !== 'free') {
        unlockAudio();
        if (!store.isPlaying && controllerRef.current?.getSong()) {
          controllerRef.current.play();
        }
      }
    },
    [unlockAudio]
  );

  const handlePlaySongFromStudio = useCallback(
    (song: Song, mode: PlayMode) => {
      unlockAudio();
      const store = usePianoStore.getState();
      store.setCurrentSongId(song.id);
      store.setPlayMode(mode);

      const controller = controllerRef.current;
      if (controller) {
        loadedSongIdRef.current = song.id;
        controller.loadSong(song);
        controller.setMode(mode);
        if (mode !== 'free') {
          controller.play();
        }
      }
    },
    [unlockAudio]
  );

  // 6. Audio, Instrument & FX Callbacks
  const handleSelectInstrument = useCallback(
    (id: InstrumentId) => {
      unlockAudio();
      usePianoStore.getState().setInstrumentId(id);
      void audioEngine.setInstrument(id);
    },
    [audioEngine, unlockAudio]
  );

  const handleApplyPreset = useCallback(
    (presetId: Exclude<FxPresetId, 'custom'>) => {
      unlockAudio();
      audioEngine.applyPreset(presetId);
      const nextFx = audioEngine.getFx();
      usePianoStore.getState().replaceFx(nextFx);
      controllerRef.current?.setTempoScale(nextFx.tempoScale);
    },
    [audioEngine, unlockAudio]
  );

  const handleToggleSlowedReverb = useCallback(() => {
    const currentPreset = usePianoStore.getState().fx.presetId;
    handleApplyPreset(currentPreset === 'slowed-reverb' ? 'concert' : 'slowed-reverb');
  }, [handleApplyPreset]);

  const handleUpdateFx = useCallback(
    (partial: Partial<AudioFxState>) => {
      unlockAudio();
      audioEngine.setFx(partial);
      const nextFx = audioEngine.getFx();
      usePianoStore.getState().replaceFx(nextFx);
      if (partial.tempoScale !== undefined) {
        controllerRef.current?.setTempoScale(nextFx.tempoScale);
      }
    },
    [audioEngine, unlockAudio]
  );

  const handleResetFx = useCallback(() => {
    handleApplyPreset('concert');
  }, [handleApplyPreset]);

  // 7. Piano Keyboard Callbacks
  const handleUserNoteOn = useCallback(
    (midi: number, velocity: number, source: UserInputSource) => {
      unlockAudio();
      controllerRef.current?.handleUserNoteOn(midi, velocity, source);
    },
    [unlockAudio]
  );

  const handleUserNoteOff = useCallback((midi: number, source: UserInputSource) => {
    controllerRef.current?.handleUserNoteOff(midi, source);
  }, []);

  const handleSustainChange = useCallback(
    (down: boolean) => {
      unlockAudio();
      controllerRef.current?.handleSustainPedal(down);
    },
    [unlockAudio]
  );

  return (
    <div className="h-[100dvh] w-screen overflow-hidden flex flex-col bg-[#06070d] text-slate-100">
      {/* Top Studio Glass Bar */}
      <TopBar
        onTogglePlay={handleTogglePlay}
        onRestart={handleRestart}
        onSeek={handleSeek}
        onSelectMode={handleSelectMode}
        onToggleSlowedReverb={handleToggleSlowedReverb}
      />

      {/* Main Viewport-Locked Full-Bleed Performance Stage */}
      <main className="relative flex-1 min-h-0 w-full flex flex-col overflow-hidden">
        {/* Upper Stage (~72%+): Neon Visualizer Canvas + Floating Minimal HUD */}
        <div className="relative flex-1 min-h-0 w-full overflow-hidden">
          <VisualizerCanvas
            range={keyboardRange}
            audioEngine={audioEngine}
            className="w-full h-full block"
          />
          <HudOverlay
            onUnlockAudio={unlockAudio}
            onOpenSoundDrawer={() => setActiveDrawer('sound-fx')}
          />
        </div>

        {/* Lower Stage: 1:1 Aligned Interactive Piano Keyboard + Bottom Hardware Rail */}
        <PianoKeyboard
          onNoteOn={handleUserNoteOn}
          onNoteOff={handleUserNoteOff}
          onSustainChange={handleSustainChange}
        />
      </main>

      {/* Slide-Over Drawers */}
      <SoundFxDrawer
        open={activeDrawer === 'sound-fx'}
        onClose={() => setActiveDrawer('none')}
        onSelectInstrument={handleSelectInstrument}
        onApplyPreset={handleApplyPreset}
        onUpdateFx={handleUpdateFx}
        onResetFx={handleResetFx}
      />

      <VisualizerPanel
        open={activeDrawer === 'visualizer'}
        onClose={() => setActiveDrawer('none')}
      />

      {/* Song Library, MIDI Upload & Note Composer Studio Modal */}
      <SongStudioModal
        open={songModalOpen}
        audioEngine={audioEngine}
        onClose={() => setSongModalOpen(false)}
        onPlaySong={handlePlaySongFromStudio}
      />

      {/* Keyboard Shortcuts & Open-Source Credits Modal */}
      <CreditsModal open={creditsOpen} onClose={() => setCreditsOpen(false)} />
    </div>
  );
};

export default App;
