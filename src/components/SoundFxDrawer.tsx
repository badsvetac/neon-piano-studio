import React from 'react';
import {
  Bell,
  Cpu,
  Disc,
  Flame,
  Loader2,
  Moon,
  Music,
  Piano,
  Radio,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  Waves,
  X,
  Zap,
} from 'lucide-react';
import { FX_PRESETS } from '../audio';
import { getStrings } from '../i18n/strings';
import { usePianoStore } from '../store/usePianoStore';
import {
  INSTRUMENT_CATALOG,
  type AudioFxState,
  type FxPresetId,
  type InstrumentId,
  type InstrumentMeta,
} from '../types/audio';

export interface SoundFxDrawerProps {
  open: boolean;
  onClose: () => void;
  onSelectInstrument: (id: InstrumentId) => void;
  onApplyPreset: (presetId: Exclude<FxPresetId, 'custom'>) => void;
  onUpdateFx: (partial: Partial<AudioFxState>) => void;
  onResetFx: () => void;
}

const MIN_LPF_HZ = 600;
const MAX_LPF_HZ = 20000;
const LPF_LOG_RATIO = Math.log(MAX_LPF_HZ / MIN_LPF_HZ);

function hzToLogSlider(hz: number): number {
  const clamped = Math.max(MIN_LPF_HZ, Math.min(MAX_LPF_HZ, hz));
  return Math.log(clamped / MIN_LPF_HZ) / LPF_LOG_RATIO;
}

function logSliderToHz(norm: number): number {
  const clamped = Math.max(0, Math.min(1, norm));
  return Math.round(MIN_LPF_HZ * Math.exp(clamped * LPF_LOG_RATIO));
}

function formatHz(hz: number): string {
  if (hz >= 1000) return `${(hz / 1000).toFixed(1)} kHz`;
  return `${Math.round(hz)} Hz`;
}

function getInstrumentIcon(category: InstrumentMeta['category']) {
  switch (category) {
    case 'acoustic':
      return Piano;
    case 'electric':
      return Radio;
    case 'plucked':
      return Bell;
    case 'synth':
      return Cpu;
  }
}

const PRESET_STYLES: Record<
  Exclude<FxPresetId, 'custom'>,
  { gradient: string; icon: React.ComponentType<{ className?: string }> }
> = {
  concert: {
    gradient: 'from-sky-500/20 via-cyan-500/10 to-slate-900',
    icon: Music,
  },
  'slowed-reverb': {
    gradient: 'from-violet-600/35 via-fuchsia-600/20 to-slate-900',
    icon: Moon,
  },
  nightcore: {
    gradient: 'from-pink-500/30 via-rose-500/15 to-slate-900',
    icon: Zap,
  },
  'lofi-tape': {
    gradient: 'from-amber-500/28 via-orange-500/15 to-slate-900',
    icon: Disc,
  },
  cathedral: {
    gradient: 'from-indigo-500/30 via-blue-500/15 to-slate-900',
    icon: Sparkles,
  },
  'neon-synthwave': {
    gradient: 'from-cyan-500/30 via-fuchsia-500/20 to-slate-900',
    icon: Flame,
  },
};

interface SliderRowProps {
  label: string;
  valueLabel: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (val: number) => void;
  accent?: string;
}

const SliderRow: React.FC<SliderRowProps> = ({
  label,
  valueLabel,
  min,
  max,
  step,
  value,
  onChange,
}) => (
  <div className="flex flex-col gap-1.5">
    <div className="flex items-center justify-between text-xs">
      <span className="text-slate-300 font-medium">{label}</span>
      <span className="font-mono-code text-[11px] font-semibold text-cyan-300 tabular-nums">
        {valueLabel}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number.parseFloat(e.target.value))}
      className="studio-slider"
    />
  </div>
);

export const SoundFxDrawer: React.FC<SoundFxDrawerProps> = ({
  open,
  onClose,
  onSelectInstrument,
  onApplyPreset,
  onUpdateFx,
  onResetFx,
}) => {
  const language = usePianoStore((s) => s.language);
  const instrumentId = usePianoStore((s) => s.instrumentId);
  const instrumentStatus = usePianoStore((s) => s.instrumentStatus);
  const fx = usePianoStore((s) => s.fx);

  if (!open) return null;

  const t = getStrings(language);

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/45 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Drawer Panel */}
      <aside
        data-testid="sound-fx-drawer"
        className="relative z-10 w-full max-w-[445px] h-full bg-[#090d18]/96 backdrop-blur-2xl border-l border-white/[0.1] shadow-[-16px_0_48px_rgba(0,0,0,0.65)] flex flex-col"
      >
        {/* Header */}
        <div className="shrink-0 px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-cyan-500/15 border border-cyan-400/35 flex items-center justify-center shrink-0">
              <SlidersHorizontal className="w-4 h-4 text-cyan-300" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm font-bold text-white truncate">
                {t.soundDrawerTitle}
              </h2>
              <p className="text-[11px] text-slate-400 truncate">{t.soundDrawerSub}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
          {/* 1. Instruments Grid */}
          <section>
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                {t.instrumentsHeading}
              </h3>
              <span className="text-[10px] font-mono-code text-slate-500">
                {INSTRUMENT_CATALOG.length}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {INSTRUMENT_CATALOG.map((inst) => {
                const active = instrumentId === inst.id;
                const statusEv = instrumentStatus[inst.id];
                const Icon = getInstrumentIcon(inst.category);
                const loc = t.instruments[inst.id];

                let dotClass = 'bg-slate-500';
                if (statusEv?.status === 'ready') dotClass = 'bg-emerald-400 shadow-[0_0_6px_#34d399]';
                else if (statusEv?.status === 'loading') dotClass = 'bg-cyan-400 animate-pulse';
                else if (statusEv?.status === 'fallback') dotClass = 'bg-amber-400';

                return (
                  <button
                    key={inst.id}
                    type="button"
                    data-testid={`instrument-btn-${inst.id}`}
                    onClick={() => onSelectInstrument(inst.id)}
                    className={`group text-left p-2.5 rounded-xl border transition-all flex flex-col gap-1.5 ${
                      active
                        ? 'bg-cyan-500/[0.14] border-cyan-400/60 shadow-[0_0_18px_rgba(34,211,238,0.18)]'
                        : 'bg-white/[0.03] hover:bg-white/[0.065] border-white/[0.07] hover:border-white/[0.15]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Icon
                          className={`w-3.5 h-3.5 shrink-0 ${
                            active ? 'text-cyan-300' : 'text-slate-400 group-hover:text-slate-200'
                          }`}
                        />
                        <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400 truncate">
                          {t.categoryLabels[inst.category]}
                        </span>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {statusEv?.status === 'loading' ? (
                          <Loader2 className="w-3 h-3 text-cyan-300 animate-spin" />
                        ) : (
                          <span className={`w-1.5 h-1.5 rounded-full ${dotClass}`} />
                        )}
                      </div>
                    </div>

                    <div className="text-xs font-semibold text-white leading-snug">
                      {loc.name}
                    </div>
                    <p className="text-[10px] text-slate-400 leading-relaxed line-clamp-2">
                      {loc.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Quick FX Presets */}
          <section>
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                {t.presetsHeading}
              </h3>
              {fx.presetId === 'custom' && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-fuchsia-500/20 text-fuchsia-200 border border-fuchsia-400/35">
                  {t.customPresetBadge}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              {FX_PRESETS.map((preset) => {
                const active = fx.presetId === preset.id;
                const style = PRESET_STYLES[preset.id];
                const Icon = style.icon;
                const loc = t.presets[preset.id];

                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`fx-preset-${preset.id}`}
                    onClick={() => onApplyPreset(preset.id)}
                    className={`text-left p-2.5 rounded-xl bg-gradient-to-br ${style.gradient} border transition-all ${
                      active
                        ? 'border-fuchsia-400/75 ring-1 ring-fuchsia-400/40 shadow-[0_0_20px_rgba(192,38,211,0.28)]'
                        : 'border-white/[0.09] hover:border-white/[0.22]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5 mb-1">
                      <span className="text-xs font-bold text-white flex items-center gap-1.5">
                        <Icon className="w-3.5 h-3.5 text-fuchsia-300 shrink-0" />
                        {loc.name}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-300/85 leading-snug line-clamp-2">
                      {loc.tagline}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 3. Precision DSP Mixer Controls */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                {t.dspHeading}
              </h3>
              <button
                type="button"
                onClick={onResetFx}
                className="flex items-center gap-1 text-[11px] font-medium text-slate-300 hover:text-cyan-300 px-2 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{t.resetFx}</span>
              </button>
            </div>

            {/* Group A: Speed & Pitch */}
            <div className="p-3.5 rounded-xl bg-white/[0.025] border border-white/[0.07] space-y-3.5">
              <SliderRow
                label={t.sliders.tempoScale}
                valueLabel={`${fx.tempoScale.toFixed(2)}x`}
                min={0.5}
                max={1.5}
                step={0.01}
                value={fx.tempoScale}
                onChange={(tempoScale) => onUpdateFx({ tempoScale, presetId: 'custom' })}
              />
              <SliderRow
                label={t.sliders.pitchShift}
                valueLabel={`${fx.pitchShiftSemitones > 0 ? '+' : ''}${fx.pitchShiftSemitones.toFixed(1)} ${t.semitonesUnit}`}
                min={-12}
                max={12}
                step={0.5}
                value={fx.pitchShiftSemitones}
                onChange={(pitchShiftSemitones) =>
                  onUpdateFx({ pitchShiftSemitones, presetId: 'custom' })
                }
              />
              <SliderRow
                label={t.sliders.detune}
                valueLabel={`${fx.detuneCents > 0 ? '+' : ''}${Math.round(fx.detuneCents)} ${t.centsUnit}`}
                min={-50}
                max={50}
                step={1}
                value={fx.detuneCents}
                onChange={(detuneCents) => onUpdateFx({ detuneCents, presetId: 'custom' })}
              />
            </div>

            {/* Group B: Reverb & Echo */}
            <div className="p-3.5 rounded-xl bg-white/[0.025] border border-white/[0.07] space-y-3.5">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-violet-300/90">
                <Waves className="w-3 h-3" />
                <span>Reverb &amp; Echo</span>
              </div>

              <SliderRow
                label={t.sliders.reverbWet}
                valueLabel={`${Math.round(fx.reverbWet * 100)}%`}
                min={0}
                max={1}
                step={0.01}
                value={fx.reverbWet}
                onChange={(reverbWet) => onUpdateFx({ reverbWet, presetId: 'custom' })}
              />
              <SliderRow
                label={t.sliders.reverbDecay}
                valueLabel={`${fx.reverbDecay.toFixed(1)} ${t.secondsUnit}`}
                min={0.5}
                max={8.0}
                step={0.1}
                value={fx.reverbDecay}
                onChange={(reverbDecay) => onUpdateFx({ reverbDecay, presetId: 'custom' })}
              />
              <SliderRow
                label={t.sliders.delayWet}
                valueLabel={`${Math.round(fx.delayWet * 100)}%`}
                min={0}
                max={0.85}
                step={0.01}
                value={fx.delayWet}
                onChange={(delayWet) => onUpdateFx({ delayWet, presetId: 'custom' })}
              />
              <SliderRow
                label={t.sliders.delayTime}
                valueLabel={`${Math.round(fx.delayTime * 1000)} ms`}
                min={0.08}
                max={0.85}
                step={0.01}
                value={fx.delayTime}
                onChange={(delayTime) => onUpdateFx({ delayTime, presetId: 'custom' })}
              />
              <SliderRow
                label={t.sliders.delayFeedback}
                valueLabel={`${Math.round(fx.delayFeedback * 100)}%`}
                min={0}
                max={0.72}
                step={0.01}
                value={fx.delayFeedback}
                onChange={(delayFeedback) => onUpdateFx({ delayFeedback, presetId: 'custom' })}
              />
            </div>

            {/* Group C: Lo-Fi Tone, Modulation & Master */}
            <div className="p-3.5 rounded-xl bg-white/[0.025] border border-white/[0.07] space-y-3.5">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300/90">
                <Volume2 className="w-3 h-3" />
                <span>Lo-Fi • Modulation • Master</span>
              </div>

              <SliderRow
                label={t.sliders.lowpassHz}
                valueLabel={formatHz(fx.lowpassHz)}
                min={0}
                max={1}
                step={0.005}
                value={hzToLogSlider(fx.lowpassHz)}
                onChange={(norm) =>
                  onUpdateFx({ lowpassHz: logSliderToHz(norm), presetId: 'custom' })
                }
              />
              <SliderRow
                label={t.sliders.warmth}
                valueLabel={`${Math.round(fx.warmth * 100)}%`}
                min={0}
                max={1}
                step={0.01}
                value={fx.warmth}
                onChange={(warmth) => onUpdateFx({ warmth, presetId: 'custom' })}
              />
              <SliderRow
                label={t.sliders.vinylCrackle}
                valueLabel={`${Math.round(fx.vinylCrackle * 100)}%`}
                min={0}
                max={1}
                step={0.01}
                value={fx.vinylCrackle}
                onChange={(vinylCrackle) => onUpdateFx({ vinylCrackle, presetId: 'custom' })}
              />
              <SliderRow
                label={t.sliders.chorusMix}
                valueLabel={`${Math.round(fx.chorusMix * 100)}%`}
                min={0}
                max={1}
                step={0.01}
                value={fx.chorusMix}
                onChange={(chorusMix) => onUpdateFx({ chorusMix, presetId: 'custom' })}
              />
              <SliderRow
                label={t.sliders.releaseTime}
                valueLabel={`${fx.releaseTime.toFixed(2)} ${t.secondsUnit}`}
                min={0.15}
                max={3.0}
                step={0.05}
                value={fx.releaseTime}
                onChange={(releaseTime) => onUpdateFx({ releaseTime, presetId: 'custom' })}
              />
              <SliderRow
                label={t.sliders.masterVolume}
                valueLabel={`${Math.round(fx.masterVolume * 100)}%`}
                min={0}
                max={1}
                step={0.01}
                value={fx.masterVolume}
                onChange={(masterVolume) => onUpdateFx({ masterVolume })}
              />
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
};
