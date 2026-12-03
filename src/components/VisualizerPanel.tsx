import React from 'react';
import {
  Check,
  Columns3,
  Layers,
  Palette,
  RotateCcw,
  Sparkles,
  Stars,
  Waves,
  X,
  Zap,
} from 'lucide-react';
import { getStrings } from '../i18n/strings';
import { usePianoStore } from '../store/usePianoStore';
import {
  DEFAULT_VISUALIZER_CONFIG,
  type VisualizerConfig,
  type VisualizerStyleMode,
} from '../types/visualizer';
import { VISUALIZER_STYLES, VISUALIZER_THEMES } from '../visualizer';

export interface VisualizerPanelProps {
  open: boolean;
  onClose: () => void;
}

const STYLE_ICONS: Record<VisualizerStyleMode, React.ComponentType<{ className?: string }>> = {
  waterfall: Columns3,
  'saber-pulse': Zap,
  'aurora-ribbons': Waves,
  'starburst-galaxies': Stars,
  'minimal-concert': Layers,
};

type BooleanConfigKey =
  | 'showParticles'
  | 'showShockwaves'
  | 'showLaserLine'
  | 'showSpectrum'
  | 'mirrorReflection'
  | 'showNoteLabelsOnBars'
  | 'showMeasureLines'
  | 'showGuideBeams';

const TOGGLE_KEYS: BooleanConfigKey[] = [
  'showParticles',
  'showShockwaves',
  'showLaserLine',
  'showSpectrum',
  'mirrorReflection',
  'showNoteLabelsOnBars',
  'showMeasureLines',
  'showGuideBeams',
];

const MIN_LOOKAHEAD = 1.2;
const MAX_LOOKAHEAD = 4.5;

export const VisualizerPanel: React.FC<VisualizerPanelProps> = ({ open, onClose }) => {
  const language = usePianoStore((s) => s.language);
  const config = usePianoStore((s) => s.visualizerConfig);
  const updateConfig = usePianoStore((s) => s.updateVisualizerConfig);

  if (!open) return null;

  const t = getStrings(language);
  // Higher slider value = faster falling bars (lower lookaheadSeconds)
  const speedSliderValue = Number((MIN_LOOKAHEAD + MAX_LOOKAHEAD - config.lookaheadSeconds).toFixed(2));

  const toggleFlag = (key: BooleanConfigKey) => {
    updateConfig({ [key]: !config[key] } as Partial<VisualizerConfig>);
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/45 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Slide-over Panel */}
      <aside
        data-testid="visualizer-drawer"
        className="relative z-10 w-full max-w-[420px] h-full bg-[#090d18]/96 backdrop-blur-2xl border-l border-white/[0.1] shadow-[-16px_0_48px_rgba(0,0,0,0.65)] flex flex-col"
      >
        {/* Header */}
        <div className="shrink-0 px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-fuchsia-500/15 border border-fuchsia-400/35 flex items-center justify-center shrink-0">
              <Palette className="w-4 h-4 text-fuchsia-300" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm font-bold text-white truncate">
                {t.visualizerTitle}
              </h2>
              <p className="text-[11px] text-slate-400 truncate">{t.visualizerSub}</p>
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

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
          {/* 1. 5 Visualizer Styles */}
          <section>
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400 mb-2.5">
              {t.visualStylesHeading}
            </h3>

            <div className="space-y-2">
              {VISUALIZER_STYLES.map((style) => {
                const active = config.styleMode === style.id;
                const Icon = STYLE_ICONS[style.id] ?? Sparkles;
                const name = language === 'tr' ? style.nameTr : style.name;
                const desc = language === 'tr' ? style.descriptionTr : style.description;

                return (
                  <button
                    key={style.id}
                    type="button"
                    data-testid={`visual-style-${style.id}`}
                    onClick={() => updateConfig({ styleMode: style.id })}
                    className={`w-full text-left p-2.5 rounded-xl border transition-all flex items-start gap-3 ${
                      active
                        ? 'bg-fuchsia-500/[0.15] border-fuchsia-400/60 shadow-[0_0_18px_rgba(217,70,239,0.2)]'
                        : 'bg-white/[0.03] hover:bg-white/[0.065] border-white/[0.07] hover:border-white/[0.16]'
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                        active
                          ? 'bg-fuchsia-500/25 text-fuchsia-200 border border-fuchsia-400/40'
                          : 'bg-white/[0.05] text-slate-400'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white">{name}</span>
                        {active && <Check className="w-3.5 h-3.5 text-fuchsia-300 shrink-0" />}
                      </div>
                      <p className="text-[10.5px] text-slate-400 leading-snug mt-0.5">{desc}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. 6 Color Themes */}
          <section>
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400 mb-2.5">
              {t.colorThemesHeading}
            </h3>

            <div className="grid grid-cols-2 gap-2">
              {VISUALIZER_THEMES.map((theme) => {
                const active = config.themeId === theme.id;
                const name = language === 'tr' ? theme.nameTr : theme.name;
                const tagline = language === 'tr' ? theme.taglineTr : theme.tagline;

                return (
                  <button
                    key={theme.id}
                    type="button"
                    data-testid={`visual-theme-${theme.id}`}
                    onClick={() => updateConfig({ themeId: theme.id })}
                    className={`group text-left p-2.5 rounded-xl border transition-all flex flex-col gap-2 ${
                      active
                        ? 'bg-white/[0.08] border-cyan-400/70 shadow-[0_0_18px_rgba(34,211,238,0.22)]'
                        : 'bg-white/[0.025] hover:bg-white/[0.06] border-white/[0.08] hover:border-white/[0.18]'
                    }`}
                  >
                    {/* Gradient swatch bar */}
                    <div
                      className="h-5 w-full rounded-lg border border-white/15 relative overflow-hidden"
                      style={{ background: theme.previewGradient }}
                    >
                      <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-white/60"
                          style={{ backgroundColor: theme.leftHandPrimary }}
                        />
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-white/60"
                          style={{ backgroundColor: theme.rightHandPrimary }}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="text-xs font-semibold text-white leading-tight">{name}</div>
                      <div className="text-[10px] text-slate-400 leading-snug mt-0.5 line-clamp-1">
                        {tagline}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 3. Tuning Sliders */}
          <section className="space-y-3.5 p-3.5 rounded-xl bg-white/[0.025] border border-white/[0.07]">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                {t.visualSlidersHeading}
              </h3>
              <button
                type="button"
                onClick={() => updateConfig({ ...DEFAULT_VISUALIZER_CONFIG })}
                className="flex items-center gap-1 text-[10.5px] font-medium text-slate-300 hover:text-cyan-300 px-2 py-0.5 rounded-md bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08]"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{t.resetVisuals}</span>
              </button>
            </div>

            {/* Fall Speed (mapped right = faster) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300 font-medium">{t.fallSpeed}</span>
                <span className="font-mono-code text-[11px] font-semibold text-cyan-300 tabular-nums">
                  {config.lookaheadSeconds.toFixed(1)}s
                </span>
              </div>
              <input
                type="range"
                min={MIN_LOOKAHEAD}
                max={MAX_LOOKAHEAD}
                step={0.1}
                value={speedSliderValue}
                onChange={(e) => {
                  const val = Number.parseFloat(e.target.value);
                  const lookahead = Number((MIN_LOOKAHEAD + MAX_LOOKAHEAD - val).toFixed(2));
                  updateConfig({
                    lookaheadSeconds: Math.max(MIN_LOOKAHEAD, Math.min(MAX_LOOKAHEAD, lookahead)),
                  });
                }}
                className="studio-slider"
              />
              <div className="flex justify-between text-[9.5px] text-slate-500">
                <span>{t.fallSpeedSlow}</span>
                <span>{t.fallSpeedFast}</span>
              </div>
            </div>

            {/* Glow Intensity */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300 font-medium">{t.glowIntensity}</span>
                <span className="font-mono-code text-[11px] font-semibold text-cyan-300 tabular-nums">
                  {Math.round(config.glowIntensity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1.5}
                step={0.05}
                value={config.glowIntensity}
                onChange={(e) =>
                  updateConfig({ glowIntensity: Number.parseFloat(e.target.value) })
                }
                className="studio-slider"
              />
            </div>

            {/* Particle Density */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300 font-medium">{t.particleDensity}</span>
                <span className="font-mono-code text-[11px] font-semibold text-cyan-300 tabular-nums">
                  {Math.round(config.particleDensity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1.5}
                step={0.05}
                value={config.particleDensity}
                onChange={(e) =>
                  updateConfig({ particleDensity: Number.parseFloat(e.target.value) })
                }
                className="studio-slider"
              />
            </div>
          </section>

          {/* 4. Layer Toggles */}
          <section>
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400 mb-2.5">
              {t.visualTogglesHeading}
            </h3>

            <div className="grid grid-cols-1 gap-1.5">
              {TOGGLE_KEYS.map((key) => {
                const enabled = config[key];
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => toggleFlag(key)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-xs font-medium transition-all ${
                      enabled
                        ? 'bg-white/[0.05] border-white/[0.12] text-slate-100'
                        : 'bg-white/[0.02] border-white/[0.06] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span>{t.toggles[key]}</span>
                    <span
                      className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center ${
                        enabled ? 'bg-cyan-500 justify-end' : 'bg-slate-700 justify-start'
                      }`}
                    >
                      <span className="w-4 h-4 rounded-full bg-white shadow-sm" />
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
};
