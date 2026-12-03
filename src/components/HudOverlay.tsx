import React, { useEffect, useState } from 'react';
import {
  Check,
  Flame,
  Hand,
  Loader2,
  ShieldCheck,
  Sparkles,
  Volume2,
  Wand2,
  Zap,
} from 'lucide-react';
import { getStrings } from '../i18n/strings';
import { usePianoStore } from '../store/usePianoStore';
import type { HitFeedback } from '../types/gameplay';

export interface HudOverlayProps {
  onUnlockAudio?: () => void;
  onOpenSoundDrawer?: () => void;
}

export const HudOverlay: React.FC<HudOverlayProps> = ({
  onUnlockAudio,
  onOpenSoundDrawer,
}) => {
  const language = usePianoStore((s) => s.language);
  const playMode = usePianoStore((s) => s.playMode);
  const isWaitingForUser = usePianoStore((s) => s.isWaitingForUser);
  const easySettings = usePianoStore((s) => s.easySettings);
  const updateEasySettings = usePianoStore((s) => s.updateEasySettings);
  const stats = usePianoStore((s) => s.stats);
  const lastHitFeedback = usePianoStore((s) => s.lastHitFeedback);
  const instrumentId = usePianoStore((s) => s.instrumentId);
  const instrumentStatus = usePianoStore((s) => s.instrumentStatus);
  const audioReady = usePianoStore((s) => s.audioReady);
  const fx = usePianoStore((s) => s.fx);

  const t = getStrings(language);
  const currentInstStatus = instrumentStatus[instrumentId];
  const currentInstName = t.instruments[instrumentId]?.name ?? instrumentId;

  // Ephemeral floating feedback toast that fades smoothly after ~900ms
  const [visibleFeedback, setVisibleFeedback] = useState<HitFeedback | null>(null);

  useEffect(() => {
    if (!lastHitFeedback) {
      setVisibleFeedback(null);
      return;
    }
    setVisibleFeedback(lastHitFeedback);
    const timer = window.setTimeout(() => {
      setVisibleFeedback((prev) => (prev?.id === lastHitFeedback.id ? null : prev));
    }, 950);
    return () => window.clearTimeout(timer);
  }, [lastHitFeedback]);

  const showGameStats = playMode === 'easy' || playMode === 'full-easy';
  const showFxPill = fx.presetId !== 'concert';

  const getFeedbackStyle = (fb: HitFeedback) => {
    if (fb.magicMapped) {
      return {
        label: t.feedback.magic,
        cls: 'from-fuchsia-400 via-cyan-300 to-violet-300 border-fuchsia-400/45 shadow-[0_0_24px_rgba(217,70,239,0.4)]',
      };
    }
    switch (fb.quality) {
      case 'perfect':
        return {
          label: t.feedback.perfect,
          cls: 'from-cyan-300 to-sky-200 border-cyan-400/45 shadow-[0_0_20px_rgba(56,189,248,0.35)]',
        };
      case 'good':
        return {
          label: t.feedback.good,
          cls: 'from-emerald-300 to-teal-200 border-emerald-400/40 shadow-[0_0_16px_rgba(52,211,153,0.3)]',
        };
      case 'forgiven':
        return {
          label: t.feedback.forgiven,
          cls: 'from-amber-300 to-yellow-200 border-amber-400/45 shadow-[0_0_18px_rgba(251,191,36,0.3)]',
        };
      default:
        return {
          label: t.feedback.miss,
          cls: 'from-rose-400 to-red-300 border-rose-400/40 shadow-[0_0_16px_rgba(244,63,94,0.25)]',
        };
    }
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-20 p-3 flex flex-col justify-between">
      {/* Top Row: Left Stats/Audio | Center Mode Banner & Toast | Right Quick Toggles */}
      <div className="flex items-start justify-between gap-3">
        {/* Top-Left: Score Telemetry & Audio Status */}
        <div className="flex flex-col gap-2 items-start">
          {showGameStats && (
            <div className="flex items-center gap-3.5 px-3.5 py-2 rounded-xl bg-[#070a13]/78 backdrop-blur-md border border-white/[0.1] shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
              <div className="flex flex-col">
                <span className="text-[9px] uppercase tracking-[0.14em] text-slate-400">
                  {t.score}
                </span>
                <span className="font-mono-code text-sm font-bold text-white tabular-nums leading-tight">
                  {stats.score.toLocaleString()}
                </span>
              </div>

              <div className="w-px h-6 bg-white/[0.08]" />

              <div className="flex flex-col">
                <span className="text-[9px] uppercase tracking-[0.14em] text-slate-400">
                  {t.streak}
                </span>
                <div className="flex items-center gap-1 leading-tight">
                  <Flame
                    className={`w-3.5 h-3.5 ${
                      stats.streak >= 10
                        ? 'text-fuchsia-400 drop-shadow-[0_0_6px_rgba(232,121,249,0.85)]'
                        : stats.streak >= 3
                          ? 'text-amber-400'
                          : 'text-slate-500'
                    }`}
                  />
                  <span
                    className={`font-mono-code text-sm font-bold tabular-nums ${
                      stats.streak >= 10
                        ? 'text-fuchsia-300'
                        : stats.streak >= 3
                          ? 'text-amber-200'
                          : 'text-slate-200'
                    }`}
                  >
                    {stats.streak}
                  </span>
                </div>
              </div>

              <div className="w-px h-6 bg-white/[0.08]" />

              <div className="flex flex-col">
                <span className="text-[9px] uppercase tracking-[0.14em] text-slate-400">
                  {t.accuracy}
                </span>
                <span className="font-mono-code text-sm font-bold text-cyan-300 tabular-nums leading-tight">
                  {Math.round(stats.accuracy)}%
                </span>
              </div>

              {stats.totalNotes > 0 && (
                <>
                  <div className="hidden sm:block w-px h-6 bg-white/[0.08]" />
                  <div className="hidden sm:flex flex-col">
                    <span className="text-[9px] uppercase tracking-[0.14em] text-slate-400">
                      {t.notesProgress}
                    </span>
                    <span className="font-mono-code text-xs font-medium text-slate-300 tabular-nums leading-tight">
                      {stats.completedNotes}/{stats.totalNotes}
                    </span>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Subtle Instrument / Sample Status Badge */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={onOpenSoundDrawer}
              className="pointer-events-auto flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#070a13]/72 hover:bg-[#0c1120]/90 backdrop-blur-md border border-white/[0.08] text-[11px] text-slate-300 transition-colors"
            >
              {currentInstStatus?.status === 'loading' ? (
                <>
                  <Loader2 className="w-3 h-3 text-cyan-400 animate-spin" />
                  <span className="text-cyan-200">
                    {currentInstName} · {t.samplesLoading}{' '}
                    {Math.round((currentInstStatus.progress || 0) * 100)}%
                  </span>
                </>
              ) : currentInstStatus?.status === 'ready' ? (
                <>
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
                  <span>{currentInstName}</span>
                  <span className="text-[10px] text-emerald-300/80 hidden sm:inline">
                    • {t.samplesReady}
                  </span>
                </>
              ) : currentInstStatus?.status === 'fallback' ? (
                <>
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shadow-[0_0_8px_#fbbf24]" />
                  <span>{currentInstName}</span>
                  <span className="text-[10px] text-amber-300/80 hidden sm:inline">
                    • {t.synthReady}
                  </span>
                </>
              ) : (
                <>
                  <span className="w-1.5 h-1.5 rounded-full bg-cyan-400/70" />
                  <span>{currentInstName}</span>
                </>
              )}
            </button>

            {!audioReady && (
              <button
                type="button"
                onClick={onUnlockAudio}
                className="pointer-events-auto flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-[11px] text-cyan-200 backdrop-blur-md transition-all animate-pulse"
              >
                <Volume2 className="w-3 h-3" />
                <span>{t.clickToUnlockAudio}</span>
              </button>
            )}
          </div>
        </div>

        {/* Top-Center: Full Easy Banner / Wait Hint + Hit Feedback Toast */}
        <div className="flex flex-col items-center gap-2 max-w-[460px] text-center">
          {playMode === 'full-easy' && (
            <div
              data-testid="full-easy-banner"
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#13081f]/80 backdrop-blur-md border border-fuchsia-400/45 shadow-[0_0_24px_rgba(217,70,239,0.3)] text-xs font-medium text-fuchsia-100 ${
                isWaitingForUser ? 'ring-1 ring-cyan-400/50' : ''
              }`}
            >
              <Zap className="w-3.5 h-3.5 text-fuchsia-300 shrink-0" />
              <span>{t.fullEasyBanner}</span>
            </div>
          )}

          {playMode === 'easy' && isWaitingForUser && (
            <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-cyan-950/75 backdrop-blur-md border border-cyan-400/45 shadow-[0_0_20px_rgba(34,211,238,0.3)] text-xs font-medium text-cyan-100 animate-guide-glow">
              <Sparkles className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
              <span>{t.waitingHint}</span>
            </div>
          )}

          {visibleFeedback && (() => {
            const styled = getFeedbackStyle(visibleFeedback);
            return (
              <div
                key={visibleFeedback.id}
                className={`mt-1 flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#070a14]/82 backdrop-blur-md border ${styled.cls} transition-all duration-200`}
              >
                <span
                  className={`font-display text-sm font-bold bg-gradient-to-r ${styled.cls} bg-clip-text text-transparent`}
                >
                  {styled.label}
                </span>
                <span className="font-mono-code text-[11px] font-semibold text-slate-300 bg-white/[0.08] px-1.5 py-0.5 rounded">
                  {visibleFeedback.noteName}
                </span>
              </div>
            );
          })()}
        </div>

        {/* Top-Right: Easy Mode Quick Toggles OR Active FX Chip */}
        <div className="flex flex-col items-end gap-2">
          {playMode === 'easy' && (
            <div className="pointer-events-auto flex flex-wrap justify-end gap-1.5 p-1.5 rounded-xl bg-[#070a13]/78 backdrop-blur-md border border-white/[0.1] shadow-[0_8px_24px_rgba(0,0,0,0.45)] max-w-[330px]">
              <button
                type="button"
                onClick={() => updateEasySettings({ waitMode: !easySettings.waitMode })}
                className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium transition-all border ${
                  easySettings.waitMode
                    ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/45'
                    : 'bg-white/[0.03] text-slate-400 border-transparent hover:text-slate-200'
                }`}
              >
                <Check className={`w-3 h-3 ${easySettings.waitMode ? 'opacity-100' : 'opacity-30'}`} />
                <span>{t.easyToggles.waitMode}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  updateEasySettings({
                    forgiveAdjacentSemitones: !easySettings.forgiveAdjacentSemitones,
                  })
                }
                className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium transition-all border ${
                  easySettings.forgiveAdjacentSemitones
                    ? 'bg-amber-500/20 text-amber-200 border-amber-400/45'
                    : 'bg-white/[0.03] text-slate-400 border-transparent hover:text-slate-200'
                }`}
              >
                <ShieldCheck className="w-3 h-3" />
                <span>{t.easyToggles.forgive}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  updateEasySettings({ simplifyChords: !easySettings.simplifyChords })
                }
                className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium transition-all border ${
                  easySettings.simplifyChords
                    ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/45'
                    : 'bg-white/[0.03] text-slate-400 border-transparent hover:text-slate-200'
                }`}
              >
                <Wand2 className="w-3 h-3" />
                <span>{t.easyToggles.simplify}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  updateEasySettings({ rightHandOnly: !easySettings.rightHandOnly })
                }
                className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium transition-all border ${
                  easySettings.rightHandOnly
                    ? 'bg-fuchsia-500/20 text-fuchsia-200 border-fuchsia-400/45'
                    : 'bg-white/[0.03] text-slate-400 border-transparent hover:text-slate-200'
                }`}
              >
                <Hand className="w-3 h-3" />
                <span>{t.easyToggles.rightHandOnly}</span>
              </button>
            </div>
          )}

          {showFxPill && (
            <button
              type="button"
              onClick={onOpenSoundDrawer}
              className="pointer-events-auto flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-violet-950/75 hover:bg-violet-900/80 backdrop-blur-md border border-violet-400/40 text-[11px] font-medium text-violet-100 shadow-[0_0_16px_rgba(139,92,246,0.3)] transition-all"
            >
              <Sparkles className="w-3 h-3 text-fuchsia-300" />
              <span>
                {fx.presetId === 'custom'
                  ? t.customPresetBadge
                  : t.presets[fx.presetId].name}
              </span>
              <span className="font-mono-code text-[10px] text-violet-300/90">
                {fx.tempoScale.toFixed(2)}x
                {fx.pitchShiftSemitones !== 0
                  ? ` · ${fx.pitchShiftSemitones > 0 ? '+' : ''}${fx.pitchShiftSemitones}st`
                  : ''}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
