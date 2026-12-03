import type { NoteHandle } from 'smplr';
import {
  DEFAULT_AUDIO_FX,
  INSTRUMENT_CATALOG,
  type AudioEngineAPI,
  type AudioFxState,
  type AudioLevels,
  type FxPresetId,
  type InstrumentId,
  type InstrumentStatusEvent,
} from '../types/audio';
import { FxChain } from './FxChain';
import { clampFxState, getFxPreset } from './presets';
import { PianoSampleManager } from './SampleLoader';
import { SynthFallback, type SynthVoiceHandle } from './SynthFallback';

interface ActiveNoteVoice {
  stop: () => void;
}

const RELEASE_RATIO_BY_INSTRUMENT: Record<InstrumentId, number> = {
  'concert-grand': 1.0,
  'felt-lofi': 1.15,
  rhodes: 1.08,
  'bright-stage': 0.92,
  'music-box': 1.35,
  harpsichord: 0.32,
  'synth-cyber': 0.9,
  'dream-pad': 1.5,
};

const ZERO_LEVELS: AudioLevels = {
  rms: 0,
  bass: 0,
  mid: 0,
  treble: 0,
  peak: 0,
};

function createAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtxCtor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtxCtor) return null;
  return new AudioCtxCtor({ latencyHint: 'interactive' });
}

export class AudioEngine implements AudioEngineAPI {
  private ctx: AudioContext | null = null;
  private fxChain: FxChain | null = null;
  private synthFallback: SynthFallback | null = null;
  private sampleManager: PianoSampleManager | null = null;
  private unsubscribeManagerStatus: (() => void) | null = null;

  private currentInstrument: InstrumentId = 'concert-grand';
  private fx: AudioFxState = { ...DEFAULT_AUDIO_FX };
  private sustainPedal = false;
  private disposed = false;

  private readonly heldNotes = new Map<string, ActiveNoteVoice>();
  private readonly sustainedNotes = new Map<string, ActiveNoteVoice>();
  private readonly statusListeners = new Set<(ev: InstrumentStatusEvent) => void>();
  private readonly initialStatuses = new Map<InstrumentId, InstrumentStatusEvent>();

  constructor() {
    for (const meta of INSTRUMENT_CATALOG) {
      this.initialStatuses.set(meta.id, {
        instrumentId: meta.id,
        status: meta.usesNetworkSamples ? 'idle' : 'ready',
        progress: meta.usesNetworkSamples ? 0 : 1,
      });
    }
  }

  /**
   * Lazily initializes AudioContext and DSP graph synchronously inside a user
   * gesture so the very first note plays immediately without waiting on awaits.
   */
  private ensureGraphInitializedSync(): boolean {
    if (this.disposed) return false;
    if (this.ctx && this.fxChain && this.synthFallback && this.sampleManager) {
      return true;
    }

    const ctx = createAudioContext();
    if (!ctx) return false;

    this.ctx = ctx;
    this.fxChain = new FxChain(ctx, this.fx);
    this.fxChain.setInstrumentTone(this.currentInstrument);
    this.synthFallback = new SynthFallback(ctx, this.fxChain.input);
    this.sampleManager = new PianoSampleManager(ctx, this.fxChain.input);
    this.sampleManager.setGlobalDetune(this.getTotalDetuneCents());

    this.unsubscribeManagerStatus = this.sampleManager.onStatusChange((ev) => {
      this.initialStatuses.set(ev.instrumentId, ev);
      this.notifyStatusListeners(ev);
    });

    // Kick off non-blocking background load for the active instrument
    void this.sampleManager.loadInstrument(this.currentInstrument);
    return true;
  }

  private notifyStatusListeners(ev: InstrumentStatusEvent): void {
    for (const cb of this.statusListeners) {
      try {
        cb(ev);
      } catch {
        // Isolate subscriber exceptions
      }
    }
  }

  private getTotalDetuneCents(): number {
    return this.fx.pitchShiftSemitones * 100 + this.fx.detuneCents;
  }

  private getEffectiveRelease(instrumentId: InstrumentId): number {
    const ratio = RELEASE_RATIO_BY_INSTRUMENT[instrumentId] ?? 1.0;
    return Math.max(0.12, Math.min(3.6, this.fx.releaseTime * ratio));
  }

  async ensureStarted(): Promise<void> {
    if (this.disposed) return;
    if (!this.ensureGraphInitializedSync() || !this.ctx) return;

    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        // Browser may still require a direct pointer/key gesture; next noteOn retries
      }
    }
  }

  async setInstrument(id: InstrumentId): Promise<void> {
    if (this.disposed) return;
    this.currentInstrument = id;

    if (this.fxChain) {
      this.fxChain.setInstrumentTone(id);
    }

    if (this.sampleManager) {
      await this.sampleManager.loadInstrument(id);
    }
  }

  getInstrument(): InstrumentId {
    return this.currentInstrument;
  }

  getLoadStatus(id?: InstrumentId): InstrumentStatusEvent {
    const targetId = id ?? this.currentInstrument;
    if (this.sampleManager) {
      return this.sampleManager.getStatus(targetId);
    }
    return (
      this.initialStatuses.get(targetId) ?? {
        instrumentId: targetId,
        status: 'idle',
        progress: 0,
      }
    );
  }

  onStatusChange(cb: (ev: InstrumentStatusEvent) => void): () => void {
    this.statusListeners.add(cb);
    return () => {
      this.statusListeners.delete(cb);
    };
  }

  noteOn(midi: number, velocity = 0.8, sourceId = 'default'): void {
    if (this.disposed) return;
    if (!Number.isFinite(midi)) return;

    if (!this.ensureGraphInitializedSync() || !this.ctx || !this.synthFallback || !this.sampleManager) {
      return;
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    const clampedMidi = Math.max(21, Math.min(108, Math.round(midi)));
    const clampedVel = Math.max(0.05, Math.min(1, Number.isFinite(velocity) ? velocity : 0.8));
    const voiceKey = `${sourceId}:${clampedMidi}`;

    // Release any lingering voice on the exact same source+midi key to avoid phase mud
    const prevHeld = this.heldNotes.get(voiceKey);
    if (prevHeld) {
      prevHeld.stop();
      this.heldNotes.delete(voiceKey);
    }
    const prevSustained = this.sustainedNotes.get(voiceKey);
    if (prevSustained) {
      prevSustained.stop();
      this.sustainedNotes.delete(voiceKey);
    }

    const instId = this.currentInstrument;
    const detuneCents = this.getTotalDetuneCents();
    const releaseSec = this.getEffectiveRelease(instId);

    const stopCallbacks: Array<() => void> = [];

    if (instId === 'synth-cyber') {
      // Pure local analog-style synth piano (zero network)
      const synthHandle = this.synthFallback.startNote(
        'synth-cyber',
        clampedMidi,
        clampedVel,
        detuneCents,
        releaseSec,
      );
      stopCallbacks.push(() => synthHandle.stop());
    } else {
      const sampledInst = this.sampleManager.getReadyInstrument(instId);
      let usedSampledVoice = false;

      if (sampledInst) {
        try {
          const midiVel = Math.max(1, Math.min(127, Math.round(clampedVel * 127)));
          const noteHandle: NoteHandle = sampledInst.start({
            note: clampedMidi,
            velocity: midiVel,
            detune: detuneCents,
            ampRelease: releaseSec,
          });

          // smplr returns voiceCount === 0 if the buffer wasn't loaded/available
          if (noteHandle.voiceCount > 0) {
            usedSampledVoice = true;
            stopCallbacks.push(() => {
              try {
                noteHandle.stop();
              } catch {
                // ignore if already ended or disposed
              }
            });
          }
        } catch {
          usedSampledVoice = false;
        }
      }

      if (usedSampledVoice) {
        if (instId === 'felt-lofi') {
          this.synthFallback.playFeltThump(clampedMidi, clampedVel * 0.52);
        } else if (instId === 'dream-pad') {
          // Layer blooming stereo shimmer pad behind sampled grand piano
          const padHandle: SynthVoiceHandle = this.synthFallback.startNote(
            'dream-pad',
            clampedMidi,
            clampedVel,
            detuneCents,
            Math.max(1.4, releaseSec),
            0.55,
          );
          stopCallbacks.push(() => padHandle.stop());
        }
      } else {
        // Instant zero-network fallback while samples load or when offline
        const fallbackHandle = this.synthFallback.startNote(
          instId,
          clampedMidi,
          clampedVel,
          detuneCents,
          releaseSec,
        );
        stopCallbacks.push(() => fallbackHandle.stop());

        if (instId === 'dream-pad') {
          // Add soft piano attack body when dream-pad runs in offline synth mode
          const bodyHandle = this.synthFallback.startNote(
            'concert-grand',
            clampedMidi,
            clampedVel,
            detuneCents,
            releaseSec,
            0.42,
          );
          stopCallbacks.push(() => bodyHandle.stop());
        }
      }
    }

    let stopped = false;
    const voice: ActiveNoteVoice = {
      stop: () => {
        if (stopped) return;
        stopped = true;
        for (const fn of stopCallbacks) {
          fn();
        }
      },
    };

    this.heldNotes.set(voiceKey, voice);
  }

  noteOff(midi: number, sourceId = 'default'): void {
    if (this.disposed || !Number.isFinite(midi)) return;
    const clampedMidi = Math.max(21, Math.min(108, Math.round(midi)));
    const voiceKey = `${sourceId}:${clampedMidi}`;

    const voice = this.heldNotes.get(voiceKey);
    if (!voice) return;
    this.heldNotes.delete(voiceKey);

    if (this.sustainPedal) {
      const existingSustained = this.sustainedNotes.get(voiceKey);
      if (existingSustained) {
        existingSustained.stop();
      }
      this.sustainedNotes.set(voiceKey, voice);
    } else {
      voice.stop();
    }
  }

  setSustainPedal(down: boolean): void {
    if (this.disposed) return;
    const next = Boolean(down);
    if (this.sustainPedal === next) return;
    this.sustainPedal = next;

    if (!next && this.sustainedNotes.size > 0) {
      for (const voice of this.sustainedNotes.values()) {
        voice.stop();
      }
      this.sustainedNotes.clear();
    }
  }

  stopAllNotes(): void {
    for (const voice of this.heldNotes.values()) {
      voice.stop();
    }
    this.heldNotes.clear();

    for (const voice of this.sustainedNotes.values()) {
      voice.stop();
    }
    this.sustainedNotes.clear();

    this.sampleManager?.stopAll();
    this.synthFallback?.stopAll();
  }

  setFx(partial: Partial<AudioFxState>): void {
    if (this.disposed) return;
    const hasParamUpdates = Object.keys(partial).some((k) => k !== 'presetId');
    const merged: AudioFxState = {
      ...this.fx,
      ...partial,
      presetId:
        partial.presetId !== undefined
          ? partial.presetId
          : hasParamUpdates
            ? 'custom'
            : this.fx.presetId,
    };

    this.fx = clampFxState(merged);
    this.fxChain?.applyFx(this.fx);

    const totalDetune = this.getTotalDetuneCents();
    this.sampleManager?.setGlobalDetune(totalDetune);
    this.synthFallback?.setGlobalDetune(totalDetune);
  }

  applyPreset(presetId: Exclude<FxPresetId, 'custom'>): void {
    const preset = getFxPreset(presetId);
    this.setFx({
      ...preset.fx,
      presetId: preset.id,
    });
  }

  getFx(): AudioFxState {
    return { ...this.fx };
  }

  getAnalyser(): AnalyserNode | null {
    return this.fxChain?.analyser ?? null;
  }

  getFrequencyData(target: Uint8Array<ArrayBuffer>): boolean {
    if (!this.fxChain) return false;
    return this.fxChain.getFrequencyData(target);
  }

  getWaveformData(target: Uint8Array<ArrayBuffer>): boolean {
    if (!this.fxChain) return false;
    return this.fxChain.getWaveformData(target);
  }

  getAudioLevels(): AudioLevels {
    if (!this.fxChain) return ZERO_LEVELS;
    return this.fxChain.getAudioLevels();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopAllNotes();

    if (this.unsubscribeManagerStatus) {
      this.unsubscribeManagerStatus();
      this.unsubscribeManagerStatus = null;
    }

    this.sampleManager?.dispose();
    this.sampleManager = null;

    this.synthFallback?.dispose();
    this.synthFallback = null;

    this.fxChain?.dispose();
    this.fxChain = null;

    if (this.ctx) {
      const ctxToClose = this.ctx;
      this.ctx = null;
      void ctxToClose.close().catch(() => {});
    }

    this.statusListeners.clear();
  }
}
