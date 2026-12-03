import type { InstrumentId } from '../types/audio';

export interface SynthVoiceHandle {
  stop(releaseOverrideSec?: number): void;
  setDetune(cents: number): void;
}

interface InternalVoice {
  id: number;
  createdAt: number;
  releasing: boolean;
  detuneTargets: Array<{ param: AudioParam; baseOffsetCents: number }>;
  stop: (releaseOverrideSec?: number) => void;
  forceCut: () => void;
}

const MAX_POLYPHONY = 32;

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Shared short white-noise buffer for subtle piano/felt hammer attack transients. */
function buildNoiseBurstBuffer(ctx: AudioContext): AudioBuffer {
  const len = Math.max(256, Math.floor(ctx.sampleRate * 0.04));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let seed = 0x13579bdf;
  for (let i = 0; i < len; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const white = (seed / 0xffffffff) * 2 - 1;
    const decay = Math.pow(1 - i / len, 2.2);
    data[i] = white * decay;
  }
  return buf;
}

export class SynthFallback {
  private readonly ctx: AudioContext;
  private readonly destination: AudioNode;
  private readonly noiseBuffer: AudioBuffer;
  private readonly voices: InternalVoice[] = [];
  private nextVoiceId = 1;
  private disposed = false;

  constructor(ctx: AudioContext, destination: AudioNode) {
    this.ctx = ctx;
    this.destination = destination;
    this.noiseBuffer = buildNoiseBurstBuffer(ctx);
  }

  private enforceVoiceLimit(): void {
    while (this.voices.length >= MAX_POLYPHONY) {
      // Prefer stealing the oldest already-releasing voice first
      let victimIdx = this.voices.findIndex((v) => v.releasing);
      if (victimIdx === -1) {
        victimIdx = 0;
      }
      const victim = this.voices.splice(victimIdx, 1)[0];
      victim?.forceCut();
    }
  }

  private removeVoice(id: number): void {
    const idx = this.voices.findIndex((v) => v.id === id);
    if (idx !== -1) {
      this.voices.splice(idx, 1);
    }
  }

  /** Updates detune (cents) smoothly on all currently sounding synth voices. */
  setGlobalDetune(cents: number): void {
    if (this.disposed) return;
    const now = this.ctx.currentTime;
    for (const voice of this.voices) {
      for (const target of voice.detuneTargets) {
        target.param.setTargetAtTime(target.baseOffsetCents + cents, now, 0.02);
      }
    }
  }

  /** Plays a soft low-passed mechanical felt hammer thump (used for Felt/Lo-Fi Upright realism). */
  playFeltThump(midi: number, velocity: number): void {
    if (this.disposed) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = Math.min(900, 220 + (midi - 21) * 7.5);
    filter.Q.value = 1.1;

    const gain = this.ctx.createGain();
    const level = Math.max(0.015, Math.min(0.11, velocity * velocity * 0.095));
    gain.gain.setValueAtTime(level, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.026);

    src.connect(filter).connect(gain).connect(this.destination);
    src.start(now);
    src.stop(now + 0.032);
    src.onended = () => {
      try {
        src.disconnect();
        filter.disconnect();
        gain.disconnect();
      } catch {
        // ignore
      }
    };
  }

  startNote(
    instrumentId: InstrumentId,
    midi: number,
    velocity: number,
    detuneCents: number,
    releaseSec: number,
    gainScale = 1.0,
  ): SynthVoiceHandle {
    if (this.disposed) {
      return {
        stop: () => {},
        setDetune: () => {},
      };
    }

    this.enforceVoiceLimit();

    const now = this.ctx.currentTime;
    const freq = midiToFreq(midi);
    const vel = Math.max(0.06, Math.min(1, velocity));
    const safeRelease = Math.max(0.06, Math.min(4.0, releaseSec));
    const voiceId = this.nextVoiceId++;

    // Gentle stereo key-position spread (low notes slightly left, high notes slightly right)
    const keyPan = Math.max(-0.42, Math.min(0.42, ((midi - 60) / 36) * 0.35));
    const panner = this.ctx.createStereoPanner();
    panner.pan.value = keyPan;

    const ampEnv = this.ctx.createGain();
    ampEnv.gain.setValueAtTime(0.0001, now);
    ampEnv.connect(panner).connect(this.destination);

    const oscs: OscillatorNode[] = [];
    const extraNodes: AudioNode[] = [ampEnv, panner];
    const detuneTargets: Array<{ param: AudioParam; baseOffsetCents: number }> = [];

    const addOsc = (
      type: OscillatorType,
      freqMult: number,
      offsetCents: number,
      gainVal: number,
      dest: AudioNode,
      panOffset?: number,
    ): OscillatorNode => {
      const osc = this.ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freq * freqMult, now);
      osc.detune.setValueAtTime(offsetCents + detuneCents, now);
      detuneTargets.push({ param: osc.detune, baseOffsetCents: offsetCents });

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(gainVal, now);
      osc.connect(g);
      extraNodes.push(g);

      if (panOffset !== undefined) {
        const p = this.ctx.createStereoPanner();
        p.pan.value = Math.max(-1, Math.min(1, panOffset));
        g.connect(p).connect(dest);
        extraNodes.push(p);
      } else {
        g.connect(dest);
      }

      osc.start(now);
      oscs.push(osc);
      return osc;
    };

    // High-key natural shorter piano decay factor
    const registerScale = Math.max(0.38, Math.min(1.45, 1.15 - (midi - 48) * 0.014));
    let peakGain = 0.24 * vel * gainScale;
    let attackSec = 0.006;
    let decaySec = 1.6 * registerScale;
    let sustainRatio = 0.16;

    switch (instrumentId) {
      case 'concert-grand': {
        const lpf = this.ctx.createBiquadFilter();
        lpf.type = 'lowpass';
        const startCutoff = Math.min(11000, 950 + vel * 5600 * Math.max(0.55, registerScale));
        const endCutoff = Math.min(3600, 420 + vel * 1200);
        lpf.frequency.setValueAtTime(startCutoff, now);
        lpf.frequency.exponentialRampToValueAtTime(endCutoff, now + 0.42 * registerScale);
        lpf.Q.value = 0.8;
        lpf.connect(ampEnv);
        extraNodes.push(lpf);

        addOsc('triangle', 1, 0, 0.72, lpf);
        addOsc('triangle', 1, 2.2, 0.44, lpf);
        addOsc('sawtooth', 1, -1.8, 0.24 * vel, lpf);
        addOsc('sine', 2, 0.8, 0.16 * vel, lpf);

        // Soft acoustic hammer strike transient
        this.playFeltThump(midi, vel * 0.65);

        peakGain = 0.28 * vel * gainScale;
        attackSec = 0.005;
        decaySec = 2.4 * registerScale;
        sustainRatio = 0.14;
        break;
      }

      case 'felt-lofi': {
        const lpf = this.ctx.createBiquadFilter();
        lpf.type = 'lowpass';
        lpf.frequency.setValueAtTime(750 + vel * 1400, now);
        lpf.frequency.exponentialRampToValueAtTime(380 + vel * 480, now + 0.55);
        lpf.Q.value = 0.7;
        lpf.connect(ampEnv);
        extraNodes.push(lpf);

        addOsc('sine', 1, 0, 0.78, lpf);
        addOsc('triangle', 1, 3.2, 0.42, lpf);
        addOsc('sine', 2, -2.0, 0.09 * vel, lpf);

        this.playFeltThump(midi, vel * 0.95);

        peakGain = 0.3 * vel * gainScale;
        attackSec = 0.012;
        decaySec = 2.1 * registerScale;
        sustainRatio = 0.18;
        break;
      }

      case 'rhodes': {
        // Authentic 2-operator FM electric piano (tine bell + warm fundamental body)
        const carrier = this.ctx.createOscillator();
        carrier.type = 'sine';
        carrier.frequency.setValueAtTime(freq, now);
        carrier.detune.setValueAtTime(detuneCents, now);
        detuneTargets.push({ param: carrier.detune, baseOffsetCents: 0 });

        const tineMod = this.ctx.createOscillator();
        tineMod.type = 'sine';
        // Classic bell-like Rhodes harmonic ratio (7x for bass/mid, softer 4x on high register)
        const tineRatio = midi > 76 ? 4 : 7;
        tineMod.frequency.setValueAtTime(freq * tineRatio, now);
        tineMod.detune.setValueAtTime(detuneCents, now);
        detuneTargets.push({ param: tineMod.detune, baseOffsetCents: 0 });

        const tineModGain = this.ctx.createGain();
        const modIndex = freq * (0.28 + vel * 1.15);
        tineModGain.gain.setValueAtTime(modIndex, now);
        tineModGain.gain.exponentialRampToValueAtTime(0.01, now + 0.11);

        const bodyMod = this.ctx.createOscillator();
        bodyMod.type = 'sine';
        bodyMod.frequency.setValueAtTime(freq * 2, now);
        bodyMod.detune.setValueAtTime(detuneCents, now);
        detuneTargets.push({ param: bodyMod.detune, baseOffsetCents: 0 });

        const bodyModGain = this.ctx.createGain();
        bodyModGain.gain.setValueAtTime(freq * (0.12 + vel * 0.28), now);
        bodyModGain.gain.exponentialRampToValueAtTime(freq * 0.04, now + 0.7);

        tineMod.connect(tineModGain).connect(carrier.frequency);
        bodyMod.connect(bodyModGain).connect(carrier.frequency);
        carrier.connect(ampEnv);

        carrier.start(now);
        tineMod.start(now);
        bodyMod.start(now);
        oscs.push(carrier, tineMod, bodyMod);
        extraNodes.push(tineModGain, bodyModGain);

        // Subtle warm unison sine
        addOsc('sine', 1, 2.5, 0.25, ampEnv);

        peakGain = 0.27 * vel * gainScale;
        attackSec = 0.005;
        decaySec = 2.6 * registerScale;
        sustainRatio = 0.24;
        break;
      }

      case 'bright-stage': {
        const lpf = this.ctx.createBiquadFilter();
        lpf.type = 'lowpass';
        lpf.frequency.setValueAtTime(Math.min(15000, 1800 + vel * 8800), now);
        lpf.frequency.exponentialRampToValueAtTime(1100 + vel * 2100, now + 0.45);
        lpf.Q.value = 1.05;
        lpf.connect(ampEnv);
        extraNodes.push(lpf);

        addOsc('triangle', 1, 0, 0.65, lpf);
        addOsc('sawtooth', 1, 2.6, 0.42 * vel, lpf);
        addOsc('sine', 2, -1.2, 0.22 * vel, lpf);
        addOsc('sine', 3, 1.5, 0.1 * vel, lpf);

        peakGain = 0.26 * vel * gainScale;
        attackSec = 0.003;
        decaySec = 2.2 * registerScale;
        sustainRatio = 0.16;
        break;
      }

      case 'music-box': {
        // Crystalline FM celesta / music box shimmer
        const carrier = this.ctx.createOscillator();
        carrier.type = 'sine';
        carrier.frequency.setValueAtTime(freq, now);
        carrier.detune.setValueAtTime(detuneCents, now);
        detuneTargets.push({ param: carrier.detune, baseOffsetCents: 0 });

        const sparkleMod = this.ctx.createOscillator();
        sparkleMod.type = 'sine';
        sparkleMod.frequency.setValueAtTime(freq * 3.0, now);
        sparkleMod.detune.setValueAtTime(detuneCents, now);
        detuneTargets.push({ param: sparkleMod.detune, baseOffsetCents: 0 });

        const sparkleGain = this.ctx.createGain();
        sparkleGain.gain.setValueAtTime(freq * (0.45 + vel * 0.8), now);
        sparkleGain.gain.exponentialRampToValueAtTime(0.01, now + 0.16);

        sparkleMod.connect(sparkleGain).connect(carrier.frequency);
        carrier.connect(ampEnv);
        carrier.start(now);
        sparkleMod.start(now);
        oscs.push(carrier, sparkleMod);
        extraNodes.push(sparkleGain);

        // Delicate overtone shimmer decaying fast
        const overtoneGain = this.ctx.createGain();
        overtoneGain.gain.setValueAtTime(0.22 * vel, now);
        overtoneGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
        overtoneGain.connect(ampEnv);
        extraNodes.push(overtoneGain);
        addOsc('sine', 4, 3.0, 1.0, overtoneGain);

        peakGain = 0.25 * vel * gainScale;
        attackSec = 0.002;
        decaySec = 2.4 * registerScale;
        sustainRatio = 0.06;
        break;
      }

      case 'harpsichord': {
        const hpf = this.ctx.createBiquadFilter();
        hpf.type = 'highpass';
        hpf.frequency.value = 220;

        const lpf = this.ctx.createBiquadFilter();
        lpf.type = 'lowpass';
        lpf.frequency.setValueAtTime(Math.min(12000, 3200 + vel * 5500), now);
        lpf.frequency.exponentialRampToValueAtTime(1900, now + 0.18);
        lpf.Q.value = 1.3;

        hpf.connect(lpf).connect(ampEnv);
        extraNodes.push(hpf, lpf);

        addOsc('sawtooth', 1, 0, 0.58, hpf);
        addOsc('square', 2, -3.5, 0.24, hpf);
        addOsc('sawtooth', 1, 4.0, 0.28, hpf);

        peakGain = 0.23 * vel * gainScale;
        attackSec = 0.002;
        decaySec = 0.95 * registerScale;
        sustainRatio = 0.08;
        break;
      }

      case 'synth-cyber': {
        // Fat stereo detuned analog synth keys with resonant filter pluck
        const lpf = this.ctx.createBiquadFilter();
        lpf.type = 'lowpass';
        const peakCutoff = Math.min(14000, 1300 + vel * 7200);
        const holdCutoff = Math.min(3200, 580 + vel * 1100);
        lpf.frequency.setValueAtTime(peakCutoff, now);
        lpf.frequency.exponentialRampToValueAtTime(holdCutoff, now + 0.28);
        lpf.Q.value = 3.1;
        lpf.connect(ampEnv);
        extraNodes.push(lpf);

        addOsc('sawtooth', 1, -11, 0.44, lpf, -0.5);
        addOsc('sawtooth', 1, 11, 0.44, lpf, 0.5);
        addOsc('triangle', 0.5, 0, 0.34, lpf, 0);
        addOsc('sine', 2, 4, 0.14 * vel, lpf, 0);

        peakGain = 0.24 * vel * gainScale;
        attackSec = 0.006;
        decaySec = 1.4;
        sustainRatio = 0.34;
        break;
      }

      case 'dream-pad': {
        // Lush ambient octave-shimmer pad
        const lpf = this.ctx.createBiquadFilter();
        lpf.type = 'lowpass';
        lpf.frequency.setValueAtTime(1200 + vel * 1800, now);
        lpf.frequency.linearRampToValueAtTime(2200 + vel * 1600, now + 0.65);
        lpf.Q.value = 0.85;
        lpf.connect(ampEnv);
        extraNodes.push(lpf);

        addOsc('triangle', 1, -9, 0.52, lpf, -0.55);
        addOsc('triangle', 1, 9, 0.52, lpf, 0.55);
        addOsc('sine', 2, 12, 0.22 * vel, lpf, 0.25); // Octave shimmer
        addOsc('sine', 1.4983, -6, 0.09 * vel, lpf, -0.25); // Subtle dreamy fifth aura

        peakGain = 0.24 * vel * gainScale;
        attackSec = 0.21;
        decaySec = 2.8;
        sustainRatio = 0.62;
        break;
      }
    }

    // Click-free ADSR envelope
    const sustainGain = Math.max(0.0005, peakGain * sustainRatio);
    ampEnv.gain.linearRampToValueAtTime(peakGain, now + attackSec);
    ampEnv.gain.exponentialRampToValueAtTime(sustainGain, now + attackSec + decaySec);

    let cleanedUp = false;
    const cleanup = () => {
      if (cleanedUp) return;
      cleanedUp = true;
      this.removeVoice(voiceId);
      for (const osc of oscs) {
        try {
          osc.disconnect();
        } catch {
          // ignore
        }
      }
      for (const node of extraNodes) {
        try {
          node.disconnect();
        } catch {
          // ignore
        }
      }
    };

    const releaseVoice = (releaseOverrideSec?: number) => {
      if (cleanedUp) return;
      internalVoice.releasing = true;
      const t = this.ctx.currentTime;
      const rel = Math.max(0.025, Math.min(4.0, releaseOverrideSec ?? safeRelease));

      ampEnv.gain.cancelScheduledValues(t);
      const currentVal = Math.max(0.0002, ampEnv.gain.value);
      ampEnv.gain.setValueAtTime(currentVal, t);
      ampEnv.gain.exponentialRampToValueAtTime(0.0001, t + rel);

      const stopAt = t + rel + 0.03;
      for (let i = 0; i < oscs.length; i++) {
        try {
          if (i === 0) {
            oscs[i].onended = cleanup;
          }
          oscs[i].stop(stopAt);
        } catch {
          // ignore if already stopped
        }
      }
    };

    const internalVoice: InternalVoice = {
      id: voiceId,
      createdAt: now,
      releasing: false,
      detuneTargets,
      stop: releaseVoice,
      forceCut: () => releaseVoice(0.025),
    };

    this.voices.push(internalVoice);

    return {
      stop: releaseVoice,
      setDetune: (cents: number) => {
        if (cleanedUp) return;
        const t = this.ctx.currentTime;
        for (const target of detuneTargets) {
          target.param.setTargetAtTime(target.baseOffsetCents + cents, t, 0.02);
        }
      },
    };
  }

  stopAll(): void {
    const active = this.voices.splice(0, this.voices.length);
    for (const v of active) {
      v.forceCut();
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopAll();
  }
}
