import {
  DEFAULT_AUDIO_FX,
  type AudioFxState,
  type FxPreset,
  type FxPresetId,
} from '../types/audio';

export const FX_PRESETS: FxPreset[] = [
  {
    id: 'concert',
    name: 'Normal Concert',
    tagline: 'Natural Steinway hall clarity & warm stereo space',
    fx: {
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
    },
  },
  {
    id: 'slowed-reverb',
    name: 'Slowed + Reverb',
    tagline: '0.78x dream tempo, -2st tape pitch, lush hall wash & warm vinyl',
    fx: {
      tempoScale: 0.78,
      pitchShiftSemitones: -2,
      detuneCents: -8,
      reverbWet: 0.58,
      reverbDecay: 4.8,
      delayWet: 0.16,
      delayTime: 0.44,
      delayFeedback: 0.34,
      lowpassHz: 3800,
      warmth: 0.25,
      vinylCrackle: 0.12,
      chorusMix: 0.18,
      releaseTime: 1.65,
      masterVolume: 0.85,
    },
  },
  {
    id: 'nightcore',
    name: 'Nightcore / Sped Up',
    tagline: '1.25x energetic rush, +3st bright pitch & crisp shimmer',
    fx: {
      tempoScale: 1.25,
      pitchShiftSemitones: 3,
      detuneCents: 0,
      reverbWet: 0.24,
      reverbDecay: 1.8,
      delayWet: 0.12,
      delayTime: 0.24,
      delayFeedback: 0.28,
      lowpassHz: 20000,
      warmth: 0.08,
      vinylCrackle: 0.0,
      chorusMix: 0.22,
      releaseTime: 0.4,
      masterVolume: 0.85,
    },
  },
  {
    id: 'lofi-tape',
    name: 'Lo-Fi Rainy Tape',
    tagline: 'Muted cassette warmth, soft crackle, mellow lowpass & cozy drift',
    fx: {
      tempoScale: 0.86,
      pitchShiftSemitones: -1,
      detuneCents: -14,
      reverbWet: 0.38,
      reverbDecay: 2.8,
      delayWet: 0.18,
      delayTime: 0.38,
      delayFeedback: 0.32,
      lowpassHz: 1950,
      warmth: 0.55,
      vinylCrackle: 0.42,
      chorusMix: 0.32,
      releaseTime: 0.95,
      masterVolume: 0.85,
    },
  },
  {
    id: 'cathedral',
    name: 'Dreamy Cathedral',
    tagline: 'Vast 6.5s stone-vault ambience with floating bloom & echo',
    fx: {
      tempoScale: 0.88,
      pitchShiftSemitones: 0,
      detuneCents: 0,
      reverbWet: 0.72,
      reverbDecay: 6.5,
      delayWet: 0.22,
      delayTime: 0.52,
      delayFeedback: 0.42,
      lowpassHz: 7500,
      warmth: 0.15,
      vinylCrackle: 0.0,
      chorusMix: 0.28,
      releaseTime: 2.2,
      masterVolume: 0.85,
    },
  },
  {
    id: 'neon-synthwave',
    name: 'Neon Synthwave',
    tagline: 'Wide stereo chorus, rhythmic ping-pong echo & analog drive',
    fx: {
      tempoScale: 1.0,
      pitchShiftSemitones: 0,
      detuneCents: 5,
      reverbWet: 0.42,
      reverbDecay: 3.4,
      delayWet: 0.34,
      delayTime: 0.375,
      delayFeedback: 0.48,
      lowpassHz: 11000,
      warmth: 0.35,
      vinylCrackle: 0.0,
      chorusMix: 0.52,
      releaseTime: 1.1,
      masterVolume: 0.85,
    },
  },
];

const PRESET_MAP = new Map<Exclude<FxPresetId, 'custom'>, FxPreset>(
  FX_PRESETS.map((preset) => [preset.id, preset]),
);

export function getFxPreset(id: Exclude<FxPresetId, 'custom'>): FxPreset {
  return PRESET_MAP.get(id) ?? FX_PRESETS[0];
}

function clampFinite(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

export function clampFxState(fx: AudioFxState): AudioFxState {
  return {
    presetId: fx.presetId,
    tempoScale: clampFinite(fx.tempoScale, 0.5, 1.5, DEFAULT_AUDIO_FX.tempoScale),
    pitchShiftSemitones: clampFinite(
      fx.pitchShiftSemitones,
      -12,
      12,
      DEFAULT_AUDIO_FX.pitchShiftSemitones,
    ),
    detuneCents: clampFinite(fx.detuneCents, -50, 50, DEFAULT_AUDIO_FX.detuneCents),
    reverbWet: clampFinite(fx.reverbWet, 0, 1, DEFAULT_AUDIO_FX.reverbWet),
    reverbDecay: clampFinite(fx.reverbDecay, 0.5, 8.0, DEFAULT_AUDIO_FX.reverbDecay),
    delayWet: clampFinite(fx.delayWet, 0, 0.85, DEFAULT_AUDIO_FX.delayWet),
    delayTime: clampFinite(fx.delayTime, 0.08, 0.85, DEFAULT_AUDIO_FX.delayTime),
    delayFeedback: clampFinite(fx.delayFeedback, 0, 0.72, DEFAULT_AUDIO_FX.delayFeedback),
    lowpassHz: clampFinite(fx.lowpassHz, 600, 20000, DEFAULT_AUDIO_FX.lowpassHz),
    warmth: clampFinite(fx.warmth, 0, 1, DEFAULT_AUDIO_FX.warmth),
    vinylCrackle: clampFinite(fx.vinylCrackle, 0, 1, DEFAULT_AUDIO_FX.vinylCrackle),
    chorusMix: clampFinite(fx.chorusMix, 0, 1, DEFAULT_AUDIO_FX.chorusMix),
    releaseTime: clampFinite(fx.releaseTime, 0.15, 3.0, DEFAULT_AUDIO_FX.releaseTime),
    masterVolume: clampFinite(fx.masterVolume, 0, 1, DEFAULT_AUDIO_FX.masterVolume),
  };
}
