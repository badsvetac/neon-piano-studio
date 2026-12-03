import React from 'react';
import { Award, ExternalLink, Keyboard, Sparkles, X } from 'lucide-react';
import { getStrings } from '../i18n/strings';
import { usePianoStore } from '../store/usePianoStore';

export interface CreditsModalProps {
  open: boolean;
  onClose: () => void;
}

const ATTRIBUTIONS = [
  {
    name: 'Tonejs / Midi (@tonejs/midi)',
    license: 'MIT',
    roleTr: 'Çok kanallı .mid dosya ayrıştırma ve MIDI dışa aktarım motoru',
    roleEn: 'Multi-track .mid file parsing and MIDI export engine',
    url: 'https://github.com/Tonejs/Midi',
  },
  {
    name: 'kosua20 / MIDIVisualizer',
    license: 'MIT',
    roleTr: 'Neon düşen nota, parıltı halkaları ve yükselen kıvılcım görsel mimarisi ilhamı',
    roleEn: 'Visual architecture inspiration for falling neon notes, impact flashes & embers',
    url: 'https://github.com/kosua20/MIDIVisualizer',
  },
  {
    name: 'danigb / smplr',
    license: 'MIT',
    roleTr: 'Web Audio API örnekleme ve düşük gecikmeli piyano çalma motoru',
    roleEn: 'Web Audio API sample playback & low-latency instrument engine',
    url: 'https://github.com/danigb/smplr',
  },
  {
    name: 'SplendidGrandPiano (smpldsnds)',
    license: 'Public Domain',
    roleTr: 'AKAI Steinway kuyruklu piyano ses örnekleri (Concert Grand, Felt, Dream Pad)',
    roleEn: 'AKAI Steinway grand piano samples (Concert Grand, Felt, Dream Pad)',
    url: 'https://github.com/smpldsnds/sfzinstruments-splendid-grand-piano',
  },
  {
    name: 'FluidR3_GM / gleitz midi-js-soundfonts',
    license: 'CC BY 3.0',
    roleTr: 'Electric Rhodes, Bright Stage Piano, Celesta / Music Box ve Harpsichord ses bankaları',
    roleEn: 'Electric Rhodes, Bright Stage Piano, Celesta / Music Box & Harpsichord soundfonts',
    url: 'https://github.com/gleitz/midi-js-soundfonts',
  },
];

export const CreditsModal: React.FC<CreditsModalProps> = ({ open, onClose }) => {
  const language = usePianoStore((s) => s.language);

  if (!open) return null;

  const t = getStrings(language);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/65 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        role="dialog"
        aria-modal="true"
        data-testid="credits-modal"
        className="relative z-10 w-full max-w-2xl max-h-[85dvh] rounded-2xl bg-[#0a0f1d]/96 backdrop-blur-2xl border border-white/[0.12] shadow-[0_24px_80px_rgba(0,0,0,0.75)] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="shrink-0 px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-500/25 to-fuchsia-500/25 border border-cyan-400/35 flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-cyan-300" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-white">{t.creditsTitle}</h2>
              <p className="text-xs text-slate-400">{t.creditsSub}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Keyboard Shortcuts */}
          <section>
            <div className="flex items-center gap-2 mb-3">
              <Keyboard className="w-4 h-4 text-cyan-300" />
              <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-300">
                {t.shortcutsHeading}
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {t.shortcuts.map((item) => (
                <div
                  key={item.keys}
                  className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.07] flex flex-col gap-1.5"
                >
                  <span className="inline-flex self-start font-mono-code text-[11px] font-semibold px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-200 border border-cyan-400/30">
                    {item.keys}
                  </span>
                  <span className="text-xs text-slate-300 leading-snug">{item.desc}</span>
                </div>
              ))}
            </div>
          </section>

          {/* Open Source & Sample Attributions */}
          <section>
            <div className="flex items-center gap-2 mb-3">
              <Award className="w-4 h-4 text-fuchsia-300" />
              <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-300">
                {t.attributionsHeading}
              </h3>
            </div>

            <div className="space-y-2">
              {ATTRIBUTIONS.map((item) => (
                <a
                  key={item.name}
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                  className="group flex items-start justify-between gap-3 p-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.07] hover:border-cyan-400/35 transition-all"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-semibold text-white group-hover:text-cyan-200 transition-colors">
                        {item.name}
                      </span>
                      <span className="font-mono-code text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">
                        {item.license}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">
                      {language === 'tr' ? item.roleTr : item.roleEn}
                    </p>
                  </div>
                  <ExternalLink className="w-3.5 h-3.5 text-slate-500 group-hover:text-cyan-300 shrink-0 mt-0.5" />
                </a>
              ))}
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="shrink-0 px-6 py-3 border-t border-white/[0.08] flex items-center justify-between bg-black/25">
          <span className="text-[11px] text-slate-500">
            React 19 · TypeScript · Tailwind CSS · Zustand · Web Audio API · HTML5 Canvas
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-white/[0.08] hover:bg-white/[0.15] text-white border border-white/[0.1] transition-colors"
          >
            {t.close}
          </button>
        </div>
      </div>
    </div>
  );
};
