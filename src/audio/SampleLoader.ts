import {
  CacheStorage,
  HttpStorage,
  SampleLoader as SmplrSampleLoader,
  Soundfont,
  SplendidGrandPiano,
  type LoadProgress,
  type Smplr,
  type Storage,
  type StorageResponse,
} from 'smplr';
import {
  INSTRUMENT_CATALOG,
  type InstrumentId,
  type InstrumentStatusEvent,
} from '../types/audio';

const SAMPLE_CACHE_NAME = 'piyano-samples-v1';
const LOAD_TIMEOUT_MS = 8000;
const REQUEST_TIMEOUT_MS = 7000;

/**
 * Sparse 22-note grid across 88 keys (every 4 semitones) + 3 velocity layers
 * (PP/MP/MF: 41..105) cuts SplendidGrandPiano initial payload by ~75% while
 * keeping max pitch interpolation <= 2 semitones and authentic dynamic touch.
 */
const GRAND_NOTES_TO_LOAD = [
  24, 28, 32, 36, 40, 44, 48, 52, 56, 60, 64, 68, 72, 76, 80, 84, 88, 92, 96, 100, 104, 108,
];

interface SoundfontSpec {
  gmName: string;
  extraGain: number;
  volume?: number;
}

const SOUNDFONT_SPECS: Partial<Record<InstrumentId, SoundfontSpec>> = {
  rhodes: { gmName: 'electric_piano_1', extraGain: 2.6, volume: 100 },
  'bright-stage': { gmName: 'bright_acoustic_piano', extraGain: 2.5, volume: 100 },
  'music-box': { gmName: 'celesta', extraGain: 3.0, volume: 96 },
  harpsichord: { gmName: 'harpsichord', extraGain: 2.4, volume: 94 },
};

interface ResilientStorage extends Storage {
  getSuccessfulUrlCount(prefix: string): number;
}

function createBaseStorage(): Storage {
  try {
    if (typeof window !== 'undefined' && 'caches' in window && window.caches) {
      return CacheStorage(SAMPLE_CACHE_NAME);
    }
  } catch {
    // Fallback to HttpStorage in restricted contexts (e.g. opaque origins / private mode)
  }
  return HttpStorage;
}

function createResilientStorage(): ResilientStorage {
  const base = createBaseStorage();
  const successfulUrls = new Set<string>();

  return {
    async fetch(url: string): Promise<StorageResponse> {
      let timerId: ReturnType<typeof setTimeout> | null = null;
      const timeoutPromise = new Promise<never>((_, reject) => {
        timerId = setTimeout(() => {
          reject(new Error(`Sample fetch timed out after ${REQUEST_TIMEOUT_MS}ms`));
        }, REQUEST_TIMEOUT_MS);
      });

      try {
        const res = await Promise.race([base.fetch(url), timeoutPromise]);
        if (res.status >= 200 && res.status < 300) {
          successfulUrls.add(url);
        }
        return res;
      } finally {
        if (timerId !== null) clearTimeout(timerId);
      }
    },
    getSuccessfulUrlCount(prefix: string): number {
      let count = 0;
      for (const u of successfulUrls) {
        if (u.includes(prefix)) count++;
      }
      return count;
    },
  };
}

export type StatusListener = (event: InstrumentStatusEvent) => void;

export class PianoSampleManager {
  private readonly ctx: AudioContext;
  private readonly destination: AudioNode;
  private readonly storage: ResilientStorage;
  private readonly sharedLoader: SmplrSampleLoader;

  private readonly instances = new Map<InstrumentId, Smplr>();
  private readonly readySet = new Set<InstrumentId>();
  private readonly pendingPromises = new Map<InstrumentId, Promise<void>>();
  private readonly statuses = new Map<InstrumentId, InstrumentStatusEvent>();
  private readonly listeners = new Set<StatusListener>();

  private currentDetuneCents = 0;
  private disposed = false;

  constructor(ctx: AudioContext, destination: AudioNode) {
    this.ctx = ctx;
    this.destination = destination;
    this.storage = createResilientStorage();
    this.sharedLoader = SmplrSampleLoader(ctx, { storage: this.storage });

    for (const meta of INSTRUMENT_CATALOG) {
      this.statuses.set(meta.id, {
        instrumentId: meta.id,
        status: meta.usesNetworkSamples ? 'idle' : 'ready',
        progress: meta.usesNetworkSamples ? 0 : 1,
      });
    }
  }

  onStatusChange(cb: StatusListener): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  getStatus(id: InstrumentId): InstrumentStatusEvent {
    return (
      this.statuses.get(id) ?? {
        instrumentId: id,
        status: 'idle',
        progress: 0,
      }
    );
  }

  private emitStatus(ev: InstrumentStatusEvent): void {
    this.statuses.set(ev.instrumentId, ev);
    for (const cb of this.listeners) {
      try {
        cb(ev);
      } catch {
        // Isolate subscriber errors
      }
    }
  }

  /** Returns the loaded smplr instance only if ready and not disposed. */
  getReadyInstrument(id: InstrumentId): Smplr | null {
    if (this.disposed || id === 'synth-cyber') return null;
    if (!this.readySet.has(id)) return null;
    return this.instances.get(id) ?? null;
  }

  /** Updates global detune across all already-instantiated sampled instruments. */
  setGlobalDetune(cents: number): void {
    this.currentDetuneCents = cents;
    if (this.disposed) return;
    for (const inst of this.instances.values()) {
      try {
        inst.setDetune(cents);
      } catch {
        // ignore if instrument disposed
      }
    }
  }

  /**
   * Ensures the requested instrument is loaded with an 8s timeout and silent
   * fallback to SynthFallback if offline or slow. Never throws uncaught errors.
   */
  loadInstrument(id: InstrumentId): Promise<void> {
    if (this.disposed) return Promise.resolve();

    // Pure local synth: zero network requests
    if (id === 'synth-cyber') {
      this.emitStatus({
        instrumentId: id,
        status: 'ready',
        progress: 1,
      });
      return Promise.resolve();
    }

    if (this.readySet.has(id) && this.instances.has(id)) {
      return Promise.resolve();
    }

    const existing = this.pendingPromises.get(id);
    if (existing) return existing;

    this.emitStatus({
      instrumentId: id,
      status: 'loading',
      progress: 0.06,
    });

    const onLoadProgress = (progress: LoadProgress) => {
      if (this.disposed || this.readySet.has(id)) return;
      const ratio =
        progress.total > 0
          ? Math.max(0.08, Math.min(0.98, progress.loaded / progress.total))
          : 0.2;
      this.emitStatus({
        instrumentId: id,
        status: 'loading',
        progress: ratio,
      });
    };

    let inst: Smplr;
    try {
      inst = this.createSmplrInstance(id, onLoadProgress);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Instrument initialization failed';
      this.emitStatus({
        instrumentId: id,
        status: 'fallback',
        progress: 0,
        error: msg,
      });
      return Promise.resolve();
    }

    this.instances.set(id, inst);

    const loadTask = new Promise<void>((resolve) => {
      let settled = false;

      const timeoutId = setTimeout(() => {
        if (settled || this.disposed) return;
        settled = true;
        // Stay cleanly in fallback mode without throwing; if network completes later,
        // it can still silently upgrade to ready!
        this.emitStatus({
          instrumentId: id,
          status: 'fallback',
          progress: this.getStatus(id).progress,
          error: 'Sample CDN timed out — instant synth active',
        });
        resolve();
      }, LOAD_TIMEOUT_MS);

      inst.ready
        .then(() => {
          clearTimeout(timeoutId);
          if (this.disposed) {
            resolve();
            return;
          }

          // Verify real buffers actually loaded (smplr silently omits failed fetches when offline)
          const usesGrandSamples =
            id === 'concert-grand' || id === 'felt-lofi' || id === 'dream-pad';
          const sfSpec = SOUNDFONT_SPECS[id];
          const hasDecodedSamples = usesGrandSamples
            ? this.storage.getSuccessfulUrlCount('splendid-grand-piano') > 0
            : sfSpec
              ? this.storage.getSuccessfulUrlCount(sfSpec.gmName) > 0
              : false;

          if (!hasDecodedSamples) {
            this.readySet.delete(id);
            this.pendingPromises.delete(id);
            this.instances.delete(id);
            try {
              inst.dispose();
            } catch {
              // ignore
            }
            this.emitStatus({
              instrumentId: id,
              status: 'fallback',
              progress: 0,
              error: 'Offline or blocked CDN — using built-in polyphonic synth',
            });
          } else {
            try {
              inst.setDetune(this.currentDetuneCents);
            } catch {
              // ignore
            }
            this.readySet.add(id);
            this.pendingPromises.delete(id);
            this.emitStatus({
              instrumentId: id,
              status: 'ready',
              progress: 1,
            });
          }

          if (!settled) {
            settled = true;
            resolve();
          }
        })
        .catch((err) => {
          clearTimeout(timeoutId);
          this.pendingPromises.delete(id);
          this.instances.delete(id);
          try {
            inst.dispose();
          } catch {
            // ignore
          }
          if (this.disposed) {
            resolve();
            return;
          }
          const msg =
            err instanceof Error
              ? err.message
              : 'Sample download failed — using built-in synth';
          this.readySet.delete(id);
          this.emitStatus({
            instrumentId: id,
            status: 'fallback',
            progress: 0,
            error: msg,
          });
          if (!settled) {
            settled = true;
            resolve();
          }
        });
    });

    this.pendingPromises.set(id, loadTask);
    return loadTask;
  }

  private createSmplrInstance(
    id: InstrumentId,
    onLoadProgress: (progress: LoadProgress) => void,
  ): Smplr {
    const common = {
      destination: this.destination,
      storage: this.storage,
      loader: this.sharedLoader,
      maxVoices: 64,
      onLoadProgress,
    };

    if (id === 'concert-grand') {
      return SplendidGrandPiano(this.ctx, {
        ...common,
        decayTime: 0.65,
        detune: this.currentDetuneCents,
        volume: 102,
        notesToLoad: {
          notes: GRAND_NOTES_TO_LOAD,
          velocityRange: [41, 105],
          fallback: 'nearest',
        },
      });
    }

    if (id === 'felt-lofi') {
      return SplendidGrandPiano(this.ctx, {
        ...common,
        decayTime: 0.85,
        detune: this.currentDetuneCents,
        velocityCurve: 'soft',
        volume: 98,
        notesToLoad: {
          notes: GRAND_NOTES_TO_LOAD,
          velocityRange: [41, 105],
          fallback: 'nearest',
        },
      });
    }

    if (id === 'dream-pad') {
      return SplendidGrandPiano(this.ctx, {
        ...common,
        decayTime: 1.6,
        detune: this.currentDetuneCents,
        velocityCurve: 'soft',
        volume: 82, // Leaves lush headroom for the local shimmer pad layer
        notesToLoad: {
          notes: GRAND_NOTES_TO_LOAD,
          velocityRange: [41, 105],
          fallback: 'nearest',
        },
      });
    }

    const sfSpec = SOUNDFONT_SPECS[id];
    if (sfSpec) {
      return Soundfont(this.ctx, {
        ...common,
        kit: 'FluidR3_GM',
        instrument: sfSpec.gmName,
        extraGain: sfSpec.extraGain,
        volume: sfSpec.volume ?? 100,
      });
    }

    // Defensive fallback to Concert Grand
    return SplendidGrandPiano(this.ctx, {
      ...common,
      decayTime: 0.65,
      detune: this.currentDetuneCents,
      notesToLoad: {
        notes: GRAND_NOTES_TO_LOAD,
        velocityRange: [41, 105],
        fallback: 'nearest',
      },
    });
  }

  stopAll(): void {
    if (this.disposed) return;
    for (const inst of this.instances.values()) {
      try {
        inst.stop();
      } catch {
        // ignore
      }
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const inst of this.instances.values()) {
      try {
        inst.dispose();
      } catch {
        // ignore
      }
    }
    this.instances.clear();
    this.readySet.clear();
    this.pendingPromises.clear();
    this.listeners.clear();
  }
}
