import React, { useEffect, useRef, useState } from 'react';
import {
  Cable,
  ChevronDown,
  HelpCircle,
  Music2,
  Palette,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Waves,
} from 'lucide-react';
import { formatTime, getStrings } from '../i18n/strings';
import { realtimeBus, usePianoStore } from '../store/usePianoStore';
import type { PlayMode } from '../types/gameplay';

export interface TopBarProps {
  onTogglePlay: () => void;
  onRestart: () => void;
  onSeek: (timeSec: number) => void;
  onSelectMode: (mode: PlayMode) => void;
  onToggleSlowedReverb: () => void;
}

const PLAY_MODES: PlayMode[] = ['free', 'watch', 'easy', 'full-easy'];

export const TopBar: React.FC<TopBarProps> = ({
  onTogglePlay,
  onRestart,
  onSeek,
  onSelectMode,
  onToggleSlowedReverb,
}) => {
  const language = usePianoStore((s) => s.language);
  const toggleLanguage = usePianoStore((s) => s.toggleLanguage);
  const songs = usePianoStore((s) => s.songs);
  const currentSongId = usePianoStore((s) => s.currentSongId);
  const playMode = usePianoStore((s) => s.playMode);
  const isPlaying = usePianoStore((s) => s.isPlaying);
  const loopEnabled = usePianoStore((s) => s.loopEnabled);
  const setLoopEnabled = usePianoStore((s) => s.setLoopEnabled);
  const fx = usePianoStore((s) => s.fx);
  const activeDrawer = usePianoStore((s) => s.activeDrawer);
  const toggleDrawer = usePianoStore((s) => s.toggleDrawer);
  const setSongModalOpen = usePianoStore((s) => s.setSongModalOpen);
  const setCreditsOpen = usePianoStore((s) => s.setCreditsOpen);
  const midiSupported = usePianoStore((s) => s.midiSupported);
  const midiConnected = usePianoStore((s) => s.midiConnected);
  const midiDevices = usePianoStore((s) => s.midiDevices);

  const t = getStrings(language);
  const currentSong = songs.find((s) => s.id === currentSongId) ?? null;
  const isSlowedActive = fx.presetId === 'slowed-reverb';

  // Smooth scrub/time readout polled cleanly without causing global re-renders
  const [displayTime, setDisplayTime] = useState(0);
  const [displayDuration, setDisplayDuration] = useState(currentSong?.duration ?? 0);
  const isScrubbingRef = useRef(false);

  useEffect(() => {
    setDisplayDuration(currentSong?.duration ?? realtimeBus.songDuration ?? 0);
  }, [currentSong?.id, currentSong?.duration]);

  useEffect(() => {
    let rafId = 0;
    let lastUpdate = 0;

    const syncClock = (now: number) => {
      if (!isScrubbingRef.current && now - lastUpdate >= 90) {
        lastUpdate = now;
        const busTime = realtimeBus.currentTime;
        const busDur = realtimeBus.songDuration || currentSong?.duration || 0;
        setDisplayTime((prev) => (Math.abs(prev - busTime) >= 0.04 ? busTime : prev));
        setDisplayDuration((prev) => (Math.abs(prev - busDur) >= 0.05 ? busDur : prev));
      }
      rafId = requestAnimationFrame(syncClock);
    };

    rafId = requestAnimationFrame(syncClock);
    return () => cancelAnimationFrame(rafId);
  }, [currentSong?.duration]);

  const safeDuration = Math.max(0.01, displayDuration);
  const progressPct = Math.min(100, Math.max(0, (displayTime / safeDuration) * 100));

  const connectedDeviceNames = midiDevices
    .filter((d) => d.state === 'connected')
    .map((d) => d.name)
    .join(', ');

  return (
    <header className="relative z-30 h-[54px] shrink-0 w-full bg-[#080b14]/92 backdrop-blur-xl border-b border-white/[0.08] px-2.5 lg:px-4 flex items-center justify-between gap-2 select-none shadow-[0_6px_28px_rgba(0,0,0,0.45)]">
      {/* Left: Brand + Current Song Picker */}
      <div className="flex items-center gap-2 min-w-0">
        <div className="flex items-center gap-2 pr-1 shrink-0">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-cyan-400 via-blue-500 to-fuchsia-500 p-[1px] shadow-[0_0_16px_rgba(56,189,248,0.4)]">
            <div className="w-full h-full rounded-[7px] bg-[#070a12] flex items-center justify-center">
              <Waves className="w-4 h-4 text-cyan-300" />
            </div>
          </div>
          <div className="hidden sm:flex flex-col leading-none">
            <span className="font-display text-[13px] font-bold tracking-[0.12em] bg-gradient-to-r from-cyan-200 via-white to-fuchsia-200 bg-clip-text text-transparent">
              {t.brandName}
            </span>
            <span className="text-[9px] font-medium tracking-[0.22em] text-slate-400">
              {t.brandTag}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setSongModalOpen(true, 'library')}
          title={t.selectSong}
          className="group flex items-center gap-2 h-8 max-w-[165px] xl:max-w-[215px] px-2.5 rounded-lg bg-white/[0.045] hover:bg-white/[0.09] border border-white/[0.09] hover:border-cyan-400/40 transition-all text-left"
        >
          <Music2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <span className="text-xs font-medium text-slate-100 truncate">
            {currentSong ? currentSong.title : t.noSongSelected}
          </span>
          <ChevronDown className="w-3.5 h-3.5 text-slate-400 group-hover:text-cyan-300 shrink-0 transition-colors" />
        </button>
      </div>

      {/* Center-Left: Compact Transport & Interactive Scrub Bar */}
      <div className="flex items-center gap-1.5 min-w-0">
        <button
          type="button"
          onClick={onRestart}
          title={t.restart}
          className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] border border-transparent hover:border-white/[0.1] transition-all"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onTogglePlay}
          title={isPlaying ? t.pause : t.play}
          data-testid="transport-play-btn"
          className={`w-8 h-8 rounded-lg flex items-center justify-center transition-all ${
            isPlaying
              ? 'bg-cyan-500 text-slate-950 shadow-[0_0_18px_rgba(34,211,238,0.6)] hover:bg-cyan-400'
              : 'bg-white/[0.1] text-white hover:bg-cyan-500/25 hover:text-cyan-200 border border-white/[0.12]'
          }`}
        >
          {isPlaying ? (
            <Pause className="w-4 h-4 fill-current" />
          ) : (
            <Play className="w-4 h-4 fill-current translate-x-[0.5px]" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setLoopEnabled(!loopEnabled)}
          title={t.loop}
          className={`w-7 h-7 rounded-lg flex items-center justify-center transition-all border ${
            loopEnabled
              ? 'bg-cyan-500/20 text-cyan-300 border-cyan-400/40 shadow-[0_0_10px_rgba(34,211,238,0.25)]'
              : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.07] border-transparent'
          }`}
        >
          <Repeat className="w-3.5 h-3.5" />
        </button>

        {/* Interactive Scrub Progress Bar */}
        <div className="hidden md:flex items-center gap-2 pl-1 w-[125px] lg:w-[160px] xl:w-[190px]">
          <span className="font-mono-code text-[10px] text-slate-300 tabular-nums w-7 text-right shrink-0">
            {formatTime(displayTime)}
          </span>
          <div className="relative flex-1 h-5 flex items-center group">
            <div className="w-full h-1.5 rounded-full bg-white/[0.1] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-fuchsia-400 transition-[width] duration-75"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <input
              type="range"
              aria-label="Playback position"
              min={0}
              max={displayDuration > 0 ? displayDuration : 1}
              step={0.05}
              value={Math.min(displayTime, displayDuration || 1)}
              disabled={!currentSong}
              onPointerDown={() => {
                isScrubbingRef.current = true;
              }}
              onPointerUp={() => {
                isScrubbingRef.current = false;
              }}
              onChange={(e) => {
                const next = Number.parseFloat(e.target.value);
                setDisplayTime(next);
                onSeek(next);
              }}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-default"
            />
          </div>
          <span className="font-mono-code text-[10px] text-slate-500 tabular-nums w-7 shrink-0">
            {formatTime(displayDuration)}
          </span>
        </div>
      </div>

      {/* Center: Play Mode Segmented Pill */}
      <div
        className="flex items-center p-0.5 rounded-xl bg-black/50 border border-white/[0.08] shrink-0"
        role="tablist"
        aria-label="Play Mode"
      >
        {PLAY_MODES.map((mode) => {
          const active = playMode === mode;
          const meta = t.modes[mode];
          let activeClass = 'bg-white/[0.14] text-white shadow-sm';
          if (active && mode === 'full-easy') {
            activeClass =
              'bg-gradient-to-r from-fuchsia-500 to-cyan-500 text-slate-950 font-semibold shadow-[0_0_16px_rgba(217,70,239,0.5)]';
          } else if (active && mode === 'easy') {
            activeClass =
              'bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 font-semibold shadow-[0_0_14px_rgba(52,211,153,0.45)]';
          } else if (active && mode === 'watch') {
            activeClass =
              'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40 font-semibold';
          }

          return (
            <button
              key={mode}
              type="button"
              role="tab"
              aria-selected={active}
              title={meta.desc}
              data-testid={`mode-btn-${mode}`}
              onClick={() => onSelectMode(mode)}
              className={`px-2 lg:px-2.5 h-7 rounded-[9px] text-[11px] font-medium transition-all whitespace-nowrap ${
                active
                  ? activeClass
                  : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.05]'
              }`}
            >
              {meta.short}
            </button>
          );
        })}
      </div>

      {/* Prominent One-Click Slowed + Reverb Toggle */}
      <button
        type="button"
        onClick={onToggleSlowedReverb}
        data-testid="slowed-reverb-toggle"
        title={t.presets['slowed-reverb'].tagline}
        className={`h-8 px-2.5 lg:px-3 rounded-xl flex items-center gap-1.5 text-[11px] font-semibold tracking-wide transition-all shrink-0 border ${
          isSlowedActive
            ? 'bg-gradient-to-r from-violet-600 via-fuchsia-600 to-purple-600 text-white border-fuchsia-300/60 shadow-[0_0_22px_rgba(192,38,211,0.65)]'
            : 'bg-violet-500/[0.1] hover:bg-violet-500/[0.2] text-violet-200 border-violet-400/25 hover:border-violet-400/50'
        }`}
      >
        <Sparkles className={`w-3.5 h-3.5 ${isSlowedActive ? 'animate-pulse text-fuchsia-100' : 'text-violet-300'}`} />
        <span className="whitespace-nowrap">{t.slowedReverbBtn}</span>
      </button>

      {/* Right: Drawer Triggers, MIDI Badge, Language, Credits */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={() => toggleDrawer('sound-fx')}
          title={t.soundFxBtn}
          data-testid="drawer-sound-btn"
          className={`h-8 px-2 xl:px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-medium border transition-all ${
            activeDrawer === 'sound-fx'
              ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50 shadow-[0_0_12px_rgba(34,211,238,0.28)]'
              : 'bg-white/[0.04] hover:bg-white/[0.09] text-slate-200 border-white/[0.08]'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-300" />
          <span className="hidden xl:inline">{t.soundFxBtn}</span>
        </button>

        <button
          type="button"
          onClick={() => toggleDrawer('visualizer')}
          title={t.visualizerBtn}
          data-testid="drawer-visualizer-btn"
          className={`h-8 px-2 xl:px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-medium border transition-all ${
            activeDrawer === 'visualizer'
              ? 'bg-fuchsia-500/20 text-fuchsia-200 border-fuchsia-400/50 shadow-[0_0_12px_rgba(217,70,239,0.28)]'
              : 'bg-white/[0.04] hover:bg-white/[0.09] text-slate-200 border-white/[0.08]'
          }`}
        >
          <Palette className="w-3.5 h-3.5 text-fuchsia-300" />
          <span className="hidden xl:inline">{t.visualizerBtn}</span>
        </button>

        <button
          type="button"
          onClick={() => setSongModalOpen(true, 'editor')}
          title={t.songStudioBtn}
          data-testid="song-studio-btn"
          className="h-8 px-2 xl:px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-medium bg-white/[0.04] hover:bg-white/[0.09] text-slate-200 border border-white/[0.08] transition-all"
        >
          <Music2 className="w-3.5 h-3.5 text-emerald-300" />
          <span className="hidden 2xl:inline">{t.songStudioBtn}</span>
        </button>

        {/* MIDI Status Badge */}
        <div
          title={
            midiConnected
              ? `${t.midiConnected}: ${connectedDeviceNames}`
              : midiSupported
                ? t.midiReady
                : t.midiUnsupported
          }
          className={`hidden sm:flex items-center gap-1 h-8 px-2 rounded-lg border text-[10px] font-medium ${
            midiConnected
              ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
              : 'bg-white/[0.03] border-white/[0.07] text-slate-500'
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              midiConnected ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-slate-600'
            }`}
          />
          <Cable className="w-3 h-3" />
          <span className="hidden 2xl:inline">MIDI</span>
        </div>

        {/* TR / EN Language Toggle */}
        <button
          type="button"
          onClick={toggleLanguage}
          title="Türkçe / English"
          data-testid="lang-toggle-btn"
          className="h-8 px-2 rounded-lg text-[11px] font-mono-code font-semibold bg-white/[0.04] hover:bg-white/[0.1] text-slate-300 hover:text-white border border-white/[0.08] transition-all"
        >
          {language.toUpperCase()}
        </button>

        {/* Credits & Shortcuts (?) */}
        <button
          type="button"
          onClick={() => setCreditsOpen(true)}
          title={t.creditsBtn}
          data-testid="credits-btn"
          className="w-8 h-8 rounded-lg flex items-center justify-center bg-white/[0.04] hover:bg-white/[0.1] text-slate-300 hover:text-white border border-white/[0.08] transition-all"
        >
          <HelpCircle className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
