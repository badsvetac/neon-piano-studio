import type { AudioEngineAPI } from '../types/audio';
import { AudioEngine } from './AudioEngine';

export { AudioEngine } from './AudioEngine';
export { FxChain, buildStereoImpulseResponse } from './FxChain';
export { SynthFallback, type SynthVoiceHandle } from './SynthFallback';
export { PianoSampleManager } from './SampleLoader';
export { FX_PRESETS, getFxPreset, clampFxState } from './presets';

let singletonEngine: AudioEngine | null = null;

export function getAudioEngine(): AudioEngineAPI {
  if (!singletonEngine) {
    singletonEngine = new AudioEngine();
  }
  return singletonEngine;
}
