import {
  DEFAULT_AUDIO_FX,
  type AudioFxState,
  type AudioLevels,
  type InstrumentId,
} from '../types/audio';
import { clampFxState } from './presets';

interface InstrumentToneProfile {
  lowShelfDb: number;
  highShelfDb: number;
  lpfHz: number;
  trimGain: number;
}

const INSTRUMENT_TONES: Record<InstrumentId, InstrumentToneProfile> = {
  'concert-grand': { lowShelfDb: 0.4, highShelfDb: 0.3, lpfHz: 20000, trimGain: 1.0 },
  'felt-lofi': { lowShelfDb: 2.8, highShelfDb: -4.2, lpfHz: 2300, trimGain: 1.12 },
  rhodes: { lowShelfDb: 1.0, highShelfDb: 0.6, lpfHz: 15000, trimGain: 0.96 },
  'bright-stage': { lowShelfDb: -0.5, highShelfDb: 2.2, lpfHz: 20000, trimGain: 0.94 },
  'music-box': { lowShelfDb: -2.0, highShelfDb: 1.4, lpfHz: 18500, trimGain: 0.9 },
  harpsichord: { lowShelfDb: -1.5, highShelfDb: 1.0, lpfHz: 17000, trimGain: 0.88 },
  'synth-cyber': { lowShelfDb: 1.2, highShelfDb: 1.2, lpfHz: 18500, trimGain: 0.88 },
  'dream-pad': { lowShelfDb: 1.5, highShelfDb: -1.0, lpfHz: 13500, trimGain: 0.95 },
};

/** Deterministic fast PRNG (Mulberry32) for clean, repeatable stereo IR & vinyl noise. */
function createSeededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates a lush algorithmic stereo concert-hall / cathedral impulse response
 * with prime-spaced early reflections and progressive high-frequency air damping
 * (highs decay naturally faster than lows -> warm, non-metallic reverb tail).
 */
export function buildStereoImpulseResponse(
  ctx: BaseAudioContext,
  decaySeconds: number,
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const clampedDecay = Math.max(0.5, Math.min(8.0, decaySeconds));
  const length = Math.max(1024, Math.floor(sampleRate * clampedDecay));
  const buffer = ctx.createBuffer(2, length, sampleRate);

  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);

  const randL = createSeededRandom(0x51a90c11);
  const randR = createSeededRandom(0x9e3779b9);

  // 1. Early reflections (12ms..82ms) for natural stereo room imaging
  const earlyTapsMs = [12.7, 19.3, 27.1, 36.8, 46.2, 57.9, 68.4, 81.3];
  for (let i = 0; i < earlyTapsMs.length; i++) {
    const tapIdx = Math.floor((earlyTapsMs[i] / 1000) * sampleRate);
    if (tapIdx >= length) break;
    const amp = 0.42 * Math.pow(0.79, i);
    const polarity = i % 2 === 0 ? 1 : -1;
    const isLeftLead = i % 2 === 0;
    left[tapIdx] += amp * (isLeftLead ? 1.0 : 0.62) * polarity;
    right[tapIdx] += amp * (isLeftLead ? 0.62 : 1.0) * -polarity;
  }

  // 2. Diffuse stereo tail with smooth fade-in (18ms) & time-varying 1-pole LPF damping
  const attackSamples = Math.max(1, Math.floor(sampleRate * 0.018));
  const decayExponent = 2.4 + Math.min(0.7, (clampedDecay - 0.5) * 0.09);

  let lpL = 0;
  let lpR = 0;
  let sumSq = 0;

  for (let i = 0; i < length; i++) {
    const t = i / length;
    const attackEnv = i < attackSamples ? i / attackSamples : 1;
    const decayEnv = Math.pow(1 - t, decayExponent);
    const env = attackEnv * decayEnv;

    // Triangular-ish noise (sum of two uniforms) sounds softer than harsh uniform white noise
    const nL = (randL() + randL() - 1) * env;
    const nR = (randR() + randR() - 1) * env;

    // Progressive low-pass damping: brighter early, warmer/darker as the tail fades
    const damp = 0.14 + 0.74 * Math.pow(t, 0.75);
    lpL = (1 - damp) * nL + damp * lpL;
    lpR = (1 - damp) * nR + damp * lpR;

    // Gentle mid/side cross-coupling for organic acoustic hall diffusion
    const sL = left[i] + lpL * 0.88 + lpR * 0.12;
    const sR = right[i] + lpR * 0.88 + lpL * 0.12;

    left[i] = sL;
    right[i] = sR;
    sumSq += sL * sL + sR * sR;
  }

  // 3. Energy normalization so changing room decay doesn't wildly alter loudness
  const rms = Math.sqrt(sumSq / (2 * length));
  const targetRms = 0.078;
  if (rms > 1e-6) {
    const scale = targetRms / rms;
    for (let i = 0; i < length; i++) {
      left[i] *= scale;
      right[i] *= scale;
    }
  }

  return buffer;
}

/**
 * Generates a soft-clipping tape saturation curve (`tanh(drive * x)`)
 * normalized to unity peak so engaging warmth adds harmonics without clipping.
 */
function createWarmthCurve(drive: number, samples = 2048): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(new ArrayBuffer(samples * Float32Array.BYTES_PER_ELEMENT));
  const k = 1 + drive * 5.2;
  const norm = Math.tanh(k);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    // Slight even-harmonic asymmetry for warm analog tape character
    const shaped = Math.tanh(k * (x + 0.04 * drive * x * x)) / norm;
    curve[i] = shaped;
  }
  return curve;
}

/**
 * Generates a 6-second seamless looping stereo buffer with gentle warm tape hiss
 * and realistic sparse vinyl surface dust pops/clicks.
 */
function buildVinylCrackleBuffer(ctx: BaseAudioContext): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const duration = 6;
  const length = sampleRate * duration;
  const buffer = ctx.createBuffer(2, length, sampleRate);
  const rand = createSeededRandom(0x4c0f17a9);

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let brown = 0;
    let popEnv = 0;
    let popSign = 1;

    for (let i = 0; i < length; i++) {
      const white = rand() * 2 - 1;
      brown = (brown + 0.03 * white) / 1.03;

      // Soft constant analog tape hiss bed
      let sample = brown * 0.14 + white * 0.015;

      // Sparse vinyl dust micro-pops (~6-10 pops per second)
      const r = rand();
      if (r > 0.99978) {
        popEnv = 0.28 + rand() * 0.55;
        popSign = rand() > 0.5 ? 1 : -1;
      } else if (r < 0.00075) {
        // Subtle fine crackle ticks
        popEnv = Math.max(popEnv, 0.08 + rand() * 0.14);
        popSign = rand() > 0.5 ? 1 : -1;
      }

      if (popEnv > 0.001) {
        sample += popEnv * popSign;
        popEnv *= 0.84; // ~0.4ms crisp impulse decay
      }

      data[i] = sample;
    }

    // 40ms loop-boundary crossfade so the 6s vinyl bed loops with zero click
    const fadeLen = Math.min(Math.floor(sampleRate * 0.04), Math.floor(length / 4));
    for (let i = 0; i < fadeLen; i++) {
      const alpha = i / fadeLen;
      const tailIdx = length - fadeLen + i;
      data[i] = data[i] * alpha + data[tailIdx] * (1 - alpha);
    }
  }

  return buffer;
}

const SMOOTH_TC = 0.025; // 25ms exponential smoothing for click-free slider moves

export class FxChain {
  private readonly ctx: AudioContext;
  readonly input: GainNode;
  readonly analyser: AnalyserNode;

  // Per-instrument tone shaping
  private readonly instLowShelf: BiquadFilterNode;
  private readonly instHighShelf: BiquadFilterNode;
  private readonly instToneLpf: BiquadFilterNode;
  private readonly instTrimGain: GainNode;

  // Main FX stages
  private readonly fxInputGain: GainNode;
  private readonly lowpassFilter: BiquadFilterNode;

  // Tape Warmth
  private readonly warmthLowShelf: BiquadFilterNode;
  private readonly warmthShaper: WaveShaperNode;
  private readonly warmthDryGain: GainNode;
  private readonly warmthWetGain: GainNode;
  private readonly warmthMerge: GainNode;

  // Stereo Chorus
  private readonly chorusDryGain: GainNode;
  private readonly chorusWetGain: GainNode;
  private readonly chorusDelayL: DelayNode;
  private readonly chorusDelayR: DelayNode;
  private readonly chorusLfoL: OscillatorNode;
  private readonly chorusLfoR: OscillatorNode;
  private readonly chorusDepthL: GainNode;
  private readonly chorusDepthR: GainNode;
  private readonly chorusPanL: StereoPannerNode;
  private readonly chorusPanR: StereoPannerNode;
  private readonly postInsertBus: GainNode;

  // Dry / Delay / Reverb parallel sends
  private readonly dryGain: GainNode;

  // Stereo Ping-Pong Delay
  private readonly delayInputGain: GainNode;
  private readonly delayL: DelayNode;
  private readonly delayR: DelayNode;
  private readonly delayDampL: BiquadFilterNode;
  private readonly delayDampR: BiquadFilterNode;
  private readonly delayFeedbackL: GainNode;
  private readonly delayFeedbackR: GainNode;
  private readonly delayPanL: StereoPannerNode;
  private readonly delayPanR: StereoPannerNode;

  // Dual-Convolver A/B crossfading algorithmic reverb
  private readonly reverbPreDelay: DelayNode;
  private readonly convolverA: ConvolverNode;
  private readonly convolverB: ConvolverNode;
  private readonly convolverGainA: GainNode;
  private readonly convolverGainB: GainNode;
  private readonly reverbDampLpf: BiquadFilterNode;
  private readonly reverbHpf: BiquadFilterNode;
  private readonly reverbWetGain: GainNode;
  private activeConvolver: 'A' | 'B' = 'A';
  private lastIrDecay: number;
  private irDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly irCache = new Map<string, AudioBuffer>();

  // Vinyl Crackle generator
  private readonly vinylHpf: BiquadFilterNode;
  private readonly vinylBpf: BiquadFilterNode;
  private readonly vinylGain: GainNode;
  private vinylBuffer: AudioBuffer | null = null;
  private vinylSource: AudioBufferSourceNode | null = null;

  // Master output
  private readonly mixBus: GainNode;
  private readonly limiter: DynamicsCompressorNode;
  private readonly masterGain: GainNode;

  // Zero-allocation analyser scratch buffers
  private readonly freqScratch: Uint8Array<ArrayBuffer>;
  private readonly waveScratch: Uint8Array<ArrayBuffer>;
  private readonly cachedLevels: AudioLevels = {
    rms: 0,
    bass: 0,
    mid: 0,
    treble: 0,
    peak: 0,
  };

  private currentFx: AudioFxState = { ...DEFAULT_AUDIO_FX };
  private disposed = false;

  constructor(ctx: AudioContext, initialFx: AudioFxState = DEFAULT_AUDIO_FX) {
    this.ctx = ctx;
    this.currentFx = clampFxState(initialFx);
    this.lastIrDecay = this.currentFx.reverbDecay;

    // Instrument tone stage
    this.input = ctx.createGain();
    this.input.gain.value = 1.0;

    this.instLowShelf = ctx.createBiquadFilter();
    this.instLowShelf.type = 'lowshelf';
    this.instLowShelf.frequency.value = 240;

    this.instHighShelf = ctx.createBiquadFilter();
    this.instHighShelf.type = 'highshelf';
    this.instHighShelf.frequency.value = 3200;

    this.instToneLpf = ctx.createBiquadFilter();
    this.instToneLpf.type = 'lowpass';
    this.instToneLpf.frequency.value = 20000;
    this.instToneLpf.Q.value = 0.7;

    this.instTrimGain = ctx.createGain();
    this.instTrimGain.gain.value = 1.0;

    this.fxInputGain = ctx.createGain();
    this.fxInputGain.gain.value = 0.85;

    // 1. Lo-Fi Lowpass Filter
    this.lowpassFilter = ctx.createBiquadFilter();
    this.lowpassFilter.type = 'lowpass';
    this.lowpassFilter.frequency.value = this.currentFx.lowpassHz;
    this.lowpassFilter.Q.value = 0.75;

    // 2. Tape Warmth (parallel blend into Waveshaper + warm low-shelf)
    this.warmthLowShelf = ctx.createBiquadFilter();
    this.warmthLowShelf.type = 'lowshelf';
    this.warmthLowShelf.frequency.value = 220;
    this.warmthLowShelf.gain.value = 0;

    this.warmthShaper = ctx.createWaveShaper();
    this.warmthShaper.oversample = '4x';
    this.warmthShaper.curve = createWarmthCurve(0.65);

    this.warmthDryGain = ctx.createGain();
    this.warmthWetGain = ctx.createGain();
    this.warmthMerge = ctx.createGain();

    // 3. Stereo Chorus
    this.chorusDryGain = ctx.createGain();
    this.chorusWetGain = ctx.createGain();
    this.chorusDelayL = ctx.createDelay(0.08);
    this.chorusDelayR = ctx.createDelay(0.08);
    this.chorusDelayL.delayTime.value = 0.014;
    this.chorusDelayR.delayTime.value = 0.021;

    this.chorusLfoL = ctx.createOscillator();
    this.chorusLfoR = ctx.createOscillator();
    this.chorusLfoL.type = 'sine';
    this.chorusLfoR.type = 'sine';
    this.chorusLfoL.frequency.value = 0.43;
    this.chorusLfoR.frequency.value = 0.57;

    this.chorusDepthL = ctx.createGain();
    this.chorusDepthR = ctx.createGain();
    this.chorusDepthL.gain.value = 0.0022;
    this.chorusDepthR.gain.value = 0.0027;

    this.chorusPanL = ctx.createStereoPanner();
    this.chorusPanR = ctx.createStereoPanner();
    this.chorusPanL.pan.value = -0.78;
    this.chorusPanR.pan.value = 0.78;

    this.postInsertBus = ctx.createGain();

    // 4. Stereo Ping-Pong Delay
    this.dryGain = ctx.createGain();

    this.delayInputGain = ctx.createGain();
    this.delayL = ctx.createDelay(1.2);
    this.delayR = ctx.createDelay(1.2);
    this.delayL.delayTime.value = this.currentFx.delayTime;
    this.delayR.delayTime.value = Math.min(1.15, this.currentFx.delayTime * 1.02);

    this.delayDampL = ctx.createBiquadFilter();
    this.delayDampL.type = 'lowpass';
    this.delayDampL.frequency.value = 3800;

    this.delayDampR = ctx.createBiquadFilter();
    this.delayDampR.type = 'lowpass';
    this.delayDampR.frequency.value = 3400;

    this.delayFeedbackL = ctx.createGain();
    this.delayFeedbackR = ctx.createGain();

    this.delayPanL = ctx.createStereoPanner();
    this.delayPanR = ctx.createStereoPanner();
    this.delayPanL.pan.value = -0.68;
    this.delayPanR.pan.value = 0.68;

    // 5. Dual-Convolver Procedural Reverb
    this.reverbPreDelay = ctx.createDelay(0.15);
    this.reverbPreDelay.delayTime.value = 0.022;

    this.convolverA = ctx.createConvolver();
    this.convolverB = ctx.createConvolver();
    this.convolverA.normalize = false;
    this.convolverB.normalize = false;

    const initialIr = this.getOrBuildIr(this.currentFx.reverbDecay);
    this.convolverA.buffer = initialIr;
    this.convolverB.buffer = initialIr;

    this.convolverGainA = ctx.createGain();
    this.convolverGainB = ctx.createGain();
    this.convolverGainA.gain.value = 1;
    this.convolverGainB.gain.value = 0;

    this.reverbDampLpf = ctx.createBiquadFilter();
    this.reverbDampLpf.type = 'lowpass';
    this.reverbDampLpf.frequency.value = 6400;

    this.reverbHpf = ctx.createBiquadFilter();
    this.reverbHpf.type = 'highpass';
    this.reverbHpf.frequency.value = 110;

    this.reverbWetGain = ctx.createGain();

    // 6. Vinyl Crackle & Warm Hiss
    this.vinylHpf = ctx.createBiquadFilter();
    this.vinylHpf.type = 'highpass';
    this.vinylHpf.frequency.value = 420;

    this.vinylBpf = ctx.createBiquadFilter();
    this.vinylBpf.type = 'peaking';
    this.vinylBpf.frequency.value = 2600;
    this.vinylBpf.Q.value = 0.9;
    this.vinylBpf.gain.value = 3.5;

    this.vinylGain = ctx.createGain();
    this.vinylGain.gain.value = 0;

    // 7. Mix Bus -> Limiter -> Master Volume -> Analyser -> Destination
    this.mixBus = ctx.createGain();

    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -3;
    this.limiter.knee.value = 12;
    this.limiter.ratio.value = 12;
    this.limiter.attack.value = 0.003;
    this.limiter.release.value = 0.15;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0.85;

    // 8. AnalyserNode Tap
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0.82;
    this.analyser.minDecibels = -85;
    this.analyser.maxDecibels = -10;

    this.freqScratch = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
    this.waveScratch = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));

    // Wire graph
    this.input
      .connect(this.instLowShelf)
      .connect(this.instHighShelf)
      .connect(this.instToneLpf)
      .connect(this.instTrimGain)
      .connect(this.fxInputGain)
      .connect(this.lowpassFilter)
      .connect(this.warmthLowShelf);

    // Warmth parallel blend
    this.warmthLowShelf.connect(this.warmthDryGain).connect(this.warmthMerge);
    this.warmthLowShelf
      .connect(this.warmthShaper)
      .connect(this.warmthWetGain)
      .connect(this.warmthMerge);

    // Stereo Chorus parallel blend
    this.warmthMerge.connect(this.chorusDryGain).connect(this.postInsertBus);

    this.warmthMerge
      .connect(this.chorusDelayL)
      .connect(this.chorusPanL)
      .connect(this.chorusWetGain)
      .connect(this.postInsertBus);

    this.warmthMerge
      .connect(this.chorusDelayR)
      .connect(this.chorusPanR)
      .connect(this.chorusWetGain);

    this.chorusLfoL.connect(this.chorusDepthL).connect(this.chorusDelayL.delayTime);
    this.chorusLfoR.connect(this.chorusDepthR).connect(this.chorusDelayR.delayTime);
    this.chorusLfoL.start();
    this.chorusLfoR.start();

    // Dry path
    this.postInsertBus.connect(this.dryGain).connect(this.mixBus);

    // Ping-pong stereo delay path
    this.postInsertBus.connect(this.delayInputGain).connect(this.delayL);
    this.delayL.connect(this.delayDampL);
    this.delayDampL.connect(this.delayPanL).connect(this.mixBus);
    this.delayDampL.connect(this.delayFeedbackL).connect(this.delayR);

    this.delayR.connect(this.delayDampR);
    this.delayDampR.connect(this.delayPanR).connect(this.mixBus);
    this.delayDampR.connect(this.delayFeedbackR).connect(this.delayL);

    // Dual-convolver algorithmic reverb path
    this.postInsertBus.connect(this.reverbPreDelay);
    this.reverbPreDelay.connect(this.convolverA).connect(this.convolverGainA).connect(this.reverbDampLpf);
    this.reverbPreDelay.connect(this.convolverB).connect(this.convolverGainB).connect(this.reverbDampLpf);
    this.reverbDampLpf.connect(this.reverbHpf).connect(this.reverbWetGain).connect(this.mixBus);

    // Vinyl crackle path
    this.vinylHpf.connect(this.vinylBpf).connect(this.vinylGain).connect(this.mixBus);

    // Master output + analyser
    this.mixBus
      .connect(this.limiter)
      .connect(this.masterGain)
      .connect(this.analyser)
      .connect(ctx.destination);

    this.setInstrumentTone('concert-grand');
    this.applyFx(this.currentFx, true);
  }

  private getOrBuildIr(decaySeconds: number): AudioBuffer {
    const key = decaySeconds.toFixed(1);
    const cached = this.irCache.get(key);
    if (cached) return cached;

    const ir = buildStereoImpulseResponse(this.ctx, decaySeconds);
    if (this.irCache.size > 16) {
      const oldestKey = this.irCache.keys().next().value;
      if (oldestKey !== undefined) this.irCache.delete(oldestKey);
    }
    this.irCache.set(key, ir);
    return ir;
  }

  private scheduleReverbIrCrossfade(decaySeconds: number): void {
    if (this.disposed) return;
    if (Math.abs(decaySeconds - this.lastIrDecay) < 0.08) return;

    if (this.irDebounceTimer !== null) {
      clearTimeout(this.irDebounceTimer);
    }

    this.irDebounceTimer = setTimeout(() => {
      this.irDebounceTimer = null;
      if (this.disposed) return;
      this.lastIrDecay = decaySeconds;
      const nextIr = this.getOrBuildIr(decaySeconds);
      const now = this.ctx.currentTime;
      const fadeSec = 0.085;

      if (this.activeConvolver === 'A') {
        this.convolverB.buffer = nextIr;
        this.convolverGainA.gain.cancelScheduledValues(now);
        this.convolverGainB.gain.cancelScheduledValues(now);
        this.convolverGainA.gain.setValueAtTime(this.convolverGainA.gain.value, now);
        this.convolverGainB.gain.setValueAtTime(this.convolverGainB.gain.value, now);
        this.convolverGainA.gain.linearRampToValueAtTime(0, now + fadeSec);
        this.convolverGainB.gain.linearRampToValueAtTime(1, now + fadeSec);
        this.activeConvolver = 'B';
      } else {
        this.convolverA.buffer = nextIr;
        this.convolverGainA.gain.cancelScheduledValues(now);
        this.convolverGainB.gain.cancelScheduledValues(now);
        this.convolverGainA.gain.setValueAtTime(this.convolverGainA.gain.value, now);
        this.convolverGainB.gain.setValueAtTime(this.convolverGainB.gain.value, now);
        this.convolverGainB.gain.linearRampToValueAtTime(0, now + fadeSec);
        this.convolverGainA.gain.linearRampToValueAtTime(1, now + fadeSec);
        this.activeConvolver = 'A';
      }
    }, 120);
  }

  private ensureVinylLoopRunning(active: boolean): void {
    if (this.disposed) return;
    if (active) {
      if (!this.vinylSource) {
        if (!this.vinylBuffer) {
          this.vinylBuffer = buildVinylCrackleBuffer(this.ctx);
        }
        const src = this.ctx.createBufferSource();
        src.buffer = this.vinylBuffer;
        src.loop = true;
        src.connect(this.vinylHpf);
        src.start();
        this.vinylSource = src;
      }
    } else if (this.vinylSource) {
      const src = this.vinylSource;
      this.vinylSource = null;
      // Stop slightly after gain ramps down so there's zero pop
      const stopAt = this.ctx.currentTime + 0.14;
      try {
        src.stop(stopAt);
        src.onended = () => {
          try {
            src.disconnect();
          } catch {
            // ignore disconnect errors
          }
        };
      } catch {
        // ignore if already stopped
      }
    }
  }

  setInstrumentTone(id: InstrumentId): void {
    if (this.disposed) return;
    const tone = INSTRUMENT_TONES[id] ?? INSTRUMENT_TONES['concert-grand'];
    const now = this.ctx.currentTime;
    this.instLowShelf.gain.setTargetAtTime(tone.lowShelfDb, now, SMOOTH_TC);
    this.instHighShelf.gain.setTargetAtTime(tone.highShelfDb, now, SMOOTH_TC);
    this.instToneLpf.frequency.setTargetAtTime(tone.lpfHz, now, SMOOTH_TC);
    this.instTrimGain.gain.setTargetAtTime(tone.trimGain, now, SMOOTH_TC);
  }

  applyFx(nextFx: AudioFxState, immediate = false): void {
    if (this.disposed) return;
    const fx = clampFxState(nextFx);
    this.currentFx = fx;
    const now = this.ctx.currentTime;
    const tc = immediate ? 0.005 : SMOOTH_TC;

    // 1. Lo-Fi Lowpass Filter (subtle analog resonance as cutoff sweeps down)
    const lpfNorm = Math.max(0, Math.min(1, (Math.log10(fx.lowpassHz) - Math.log10(600)) / (Math.log10(20000) - Math.log10(600))));
    const lpfQ = 0.71 + (1 - lpfNorm) * 0.72;
    this.lowpassFilter.frequency.setTargetAtTime(fx.lowpassHz, now, tc);
    this.lowpassFilter.Q.setTargetAtTime(lpfQ, now, tc);

    // 2. Tape Warmth
    const warmthWet = fx.warmth * 0.75;
    const warmthDry = 1 - fx.warmth * 0.45;
    this.warmthLowShelf.gain.setTargetAtTime(fx.warmth * 4.2, now, tc);
    this.warmthDryGain.gain.setTargetAtTime(warmthDry, now, tc);
    this.warmthWetGain.gain.setTargetAtTime(warmthWet, now, tc);

    // 3. Stereo Chorus
    this.chorusDryGain.gain.setTargetAtTime(1 - fx.chorusMix * 0.22, now, tc);
    this.chorusWetGain.gain.setTargetAtTime(fx.chorusMix * 0.52, now, tc);
    this.chorusDepthL.gain.setTargetAtTime(0.0014 + fx.chorusMix * 0.0022, now, tc);
    this.chorusDepthR.gain.setTargetAtTime(0.0018 + fx.chorusMix * 0.0026, now, tc);

    // 4. Stereo Ping-Pong Delay
    this.delayInputGain.gain.setTargetAtTime(fx.delayWet * 0.72, now, tc);
    this.delayL.delayTime.setTargetAtTime(fx.delayTime, now, immediate ? 0.005 : 0.055);
    this.delayR.delayTime.setTargetAtTime(
      Math.min(1.15, fx.delayTime * 1.02),
      now,
      immediate ? 0.005 : 0.055,
    );
    this.delayFeedbackL.gain.setTargetAtTime(fx.delayFeedback, now, tc);
    this.delayFeedbackR.gain.setTargetAtTime(fx.delayFeedback, now, tc);

    // 5. Algorithmic Stereo Reverb (equal-power musical wet/dry curve)
    const dryLevel = Math.cos(fx.reverbWet * Math.PI * 0.42);
    const wetLevel = Math.sin(fx.reverbWet * Math.PI * 0.5) * 1.18;
    this.dryGain.gain.setTargetAtTime(dryLevel, now, tc);
    this.reverbWetGain.gain.setTargetAtTime(wetLevel, now, tc);
    // Slightly darker reverb tail when Lo-Fi filter or warmth is high
    const revDampHz = Math.max(2400, Math.min(8200, fx.lowpassHz * 0.95));
    this.reverbDampLpf.frequency.setTargetAtTime(revDampHz, now, tc);
    this.scheduleReverbIrCrossfade(fx.reverbDecay);

    // 6. Vinyl Crackle & Tape Hiss
    const vinylActive = fx.vinylCrackle > 0.005;
    this.ensureVinylLoopRunning(vinylActive);
    this.vinylGain.gain.setTargetAtTime(vinylActive ? fx.vinylCrackle * 0.22 : 0, now, 0.04);

    // 7. Master Volume (musical logarithmic-ish taper)
    const masterAmp = Math.pow(fx.masterVolume, 1.35);
    this.masterGain.gain.setTargetAtTime(masterAmp, now, tc);
  }

  getFrequencyData(target: Uint8Array<ArrayBuffer>): boolean {
    if (this.disposed) return false;
    this.analyser.getByteFrequencyData(target);
    return true;
  }

  getWaveformData(target: Uint8Array<ArrayBuffer>): boolean {
    if (this.disposed) return false;
    this.analyser.getByteTimeDomainData(target);
    return true;
  }

  getAudioLevels(): AudioLevels {
    if (this.disposed) {
      this.cachedLevels.rms = 0;
      this.cachedLevels.bass = 0;
      this.cachedLevels.mid = 0;
      this.cachedLevels.treble = 0;
      this.cachedLevels.peak = 0;
      return this.cachedLevels;
    }

    this.analyser.getByteFrequencyData(this.freqScratch);
    this.analyser.getByteTimeDomainData(this.waveScratch);

    // Time-domain RMS & Peak
    let sumSq = 0;
    let peak = 0;
    const waveLen = this.waveScratch.length;
    for (let i = 0; i < waveLen; i++) {
      const sample = (this.waveScratch[i] - 128) / 128;
      const abs = Math.abs(sample);
      if (abs > peak) peak = abs;
      sumSq += sample * sample;
    }
    const rms = Math.min(1, Math.sqrt(sumSq / waveLen) * 2.5);

    // Frequency bands based on real sampleRate/fftSize bin spacing
    const binHz = this.ctx.sampleRate / this.analyser.fftSize;
    const maxBin = this.freqScratch.length - 1;
    const bassStart = Math.max(1, Math.floor(20 / binHz));
    const bassEnd = Math.min(maxBin, Math.ceil(250 / binHz));
    const midEnd = Math.min(maxBin, Math.ceil(2500 / binHz));
    const trebleEnd = Math.min(maxBin, Math.ceil(12000 / binHz));

    const avgBand = (start: number, end: number): number => {
      if (end <= start) return 0;
      let sum = 0;
      for (let i = start; i < end; i++) {
        sum += this.freqScratch[i];
      }
      return sum / ((end - start) * 255);
    };

    this.cachedLevels.rms = rms;
    this.cachedLevels.peak = Math.min(1, peak);
    this.cachedLevels.bass = avgBand(bassStart, bassEnd);
    this.cachedLevels.mid = avgBand(bassEnd, midEnd);
    this.cachedLevels.treble = avgBand(midEnd, trebleEnd);
    return this.cachedLevels;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.irDebounceTimer !== null) {
      clearTimeout(this.irDebounceTimer);
      this.irDebounceTimer = null;
    }
    try {
      this.chorusLfoL.stop();
      this.chorusLfoR.stop();
    } catch {
      // ignore if already stopped
    }
    if (this.vinylSource) {
      try {
        this.vinylSource.stop();
        this.vinylSource.disconnect();
      } catch {
        // ignore
      }
      this.vinylSource = null;
    }
    const nodes: AudioNode[] = [
      this.input,
      this.instLowShelf,
      this.instHighShelf,
      this.instToneLpf,
      this.instTrimGain,
      this.fxInputGain,
      this.lowpassFilter,
      this.warmthLowShelf,
      this.warmthShaper,
      this.warmthDryGain,
      this.warmthWetGain,
      this.warmthMerge,
      this.chorusDryGain,
      this.chorusWetGain,
      this.chorusDelayL,
      this.chorusDelayR,
      this.chorusLfoL,
      this.chorusLfoR,
      this.chorusDepthL,
      this.chorusDepthR,
      this.chorusPanL,
      this.chorusPanR,
      this.postInsertBus,
      this.dryGain,
      this.delayInputGain,
      this.delayL,
      this.delayR,
      this.delayDampL,
      this.delayDampR,
      this.delayFeedbackL,
      this.delayFeedbackR,
      this.delayPanL,
      this.delayPanR,
      this.reverbPreDelay,
      this.convolverA,
      this.convolverB,
      this.convolverGainA,
      this.convolverGainB,
      this.reverbDampLpf,
      this.reverbHpf,
      this.reverbWetGain,
      this.vinylHpf,
      this.vinylBpf,
      this.vinylGain,
      this.mixBus,
      this.limiter,
      this.masterGain,
      this.analyser,
    ];
    for (const node of nodes) {
      try {
        node.disconnect();
      } catch {
        // ignore
      }
    }
    this.irCache.clear();
  }
}
