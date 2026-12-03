import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { ChevronLeft, ChevronRight, Disc3, Keyboard, Tag } from 'lucide-react';
import { getKeyBindingForMidi } from '../engine';
import { getStrings } from '../i18n/strings';
import { realtimeBus, usePianoStore } from '../store/usePianoStore';
import type { UserInputSource } from '../types/gameplay';
import type { KeyGeometry, KeyLabelMode } from '../types/visualizer';
import { computeKeyGeometry, midiToNoteName } from '../utils/keyGeometry';
import { getVisualizerTheme } from '../visualizer';

export interface PianoKeyboardProps {
  onNoteOn: (midi: number, velocity: number, source: UserInputSource) => void;
  onNoteOff: (midi: number, source: UserInputSource) => void;
  onSustainChange: (down: boolean) => void;
}

const BLACK_KEY_HEIGHT_RATIO = 0.61;

const LABEL_MODE_ORDER: KeyLabelMode[] = ['both', 'notes', 'qwerty', 'c-only', 'none'];

interface PointerEntry {
  midi: number;
  source: UserInputSource;
}

export const PianoKeyboard: React.FC<PianoKeyboardProps> = ({
  onNoteOn,
  onNoteOff,
  onSustainChange,
}) => {
  const language = usePianoStore((s) => s.language);
  const keyboardRange = usePianoStore((s) => s.keyboardRange);
  const setKeyboardRange = usePianoStore((s) => s.setKeyboardRange);
  const keyLabelMode = usePianoStore((s) => s.keyLabelMode);
  const setKeyLabelMode = usePianoStore((s) => s.setKeyLabelMode);
  const octaveShift = usePianoStore((s) => s.octaveShift);
  const setOctaveShift = usePianoStore((s) => s.setOctaveShift);
  const sustainDown = usePianoStore((s) => s.sustainDown);
  const themeId = usePianoStore((s) => s.visualizerConfig.themeId);

  const t = getStrings(language);
  const theme = useMemo(() => getVisualizerTheme(themeId), [themeId]);
  const themeRef = useRef(theme);
  themeRef.current = theme;

  const keys = useMemo(() => computeKeyGeometry(keyboardRange), [keyboardRange]);
  const whiteKeys = useMemo(() => keys.filter((k) => !k.isBlack), [keys]);
  const blackKeys = useMemo(() => keys.filter((k) => k.isBlack), [keys]);

  const keybedRef = useRef<HTMLDivElement | null>(null);
  const keyElMapRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const ledStripRef = useRef<HTMLDivElement | null>(null);
  const activeNotesReadoutRef = useRef<HTMLSpanElement | null>(null);
  const activePointersRef = useRef<Map<number, PointerEntry>>(new Map());

  // 60fps zero-re-render visual sync directly from realtimeBus -> key DOM elements
  useEffect(() => {
    let rafId = 0;
    const prevKeyState = new Map<number, string>();
    let prevReadout = '';

    const updateKeybed = () => {
      const activeKeys = realtimeBus.activeKeys;
      const expectedNotes = realtimeBus.expectedNotes;
      const currentTheme = themeRef.current;

      for (const [midi, el] of keyElMapRef.current.entries()) {
        const active = activeKeys.get(midi);
        const expected = expectedNotes.has(midi);
        const isBlack = el.dataset.black === '1';

        const color = active
          ? active.colorOverride ??
            (active.hand === 'left'
              ? currentTheme.leftHandPrimary
              : currentTheme.rightHandPrimary)
          : expected
            ? currentTheme.accent
            : '';

        const glow = active
          ? active.hand === 'left'
            ? currentTheme.leftHandGlow
            : currentTheme.rightHandGlow
          : expected
            ? currentTheme.accent
            : '';

        const stateSig = active
          ? `A:${color}:${active.hand ?? 'r'}`
          : expected
            ? `E:${color}`
            : 'I';

        if (prevKeyState.get(midi) !== stateSig) {
          prevKeyState.set(midi, stateSig);

          if (active) {
            el.dataset.active = 'true';
            el.dataset.expected = 'false';
            el.style.transform = isBlack ? 'translateY(2.5px) scaleY(0.985)' : 'translateY(2px)';
            if (isBlack) {
              el.style.background = `linear-gradient(180deg, ${color} 0%, #10131e 92%)`;
              el.style.boxShadow = `0 0 18px ${glow}, inset 0 1px 2px rgba(255,255,255,0.55), inset 0 -2px 6px rgba(0,0,0,0.6)`;
              el.style.borderColor = color;
            } else {
              el.style.background = `linear-gradient(180deg, ${color}33 0%, ${color}bb 65%, ${color} 100%)`;
              el.style.boxShadow = `0 0 22px ${glow}, inset 0 3px 10px ${glow}`;
            }
          } else if (expected) {
            el.dataset.active = 'false';
            el.dataset.expected = 'true';
            el.style.transform = '';
            if (isBlack) {
              el.style.background = `linear-gradient(180deg, #24293a 0%, ${color}55 100%)`;
              el.style.boxShadow = `0 0 14px ${color}, inset 0 0 0 1.5px ${color}`;
              el.style.borderColor = color;
            } else {
              el.style.background = `linear-gradient(180deg, #f8fafc 0%, #e8eef7 55%, ${color}55 100%)`;
              el.style.boxShadow = `inset 0 0 0 2px ${color}, 0 0 14px ${color}88`;
            }
          } else {
            el.dataset.active = 'false';
            el.dataset.expected = 'false';
            el.style.transform = '';
            el.style.background = '';
            el.style.boxShadow = '';
            el.style.borderColor = '';
          }
        }
      }

      // Live active note readout in utility strip
      if (activeNotesReadoutRef.current) {
        let nextReadout = '—';
        if (activeKeys.size > 0) {
          const sorted = Array.from(activeKeys.keys()).sort((a, b) => a - b).slice(0, 6);
          nextReadout = sorted.map((m) => midiToNoteName(m)).join(' · ');
        }
        if (nextReadout !== prevReadout) {
          prevReadout = nextReadout;
          activeNotesReadoutRef.current.textContent = nextReadout;
        }
      }

      // Pulse top keybed LED strip gently with active key count
      if (ledStripRef.current) {
        const intensity = Math.min(1, 0.35 + activeKeys.size * 0.16);
        ledStripRef.current.style.opacity = intensity.toFixed(2);
      }

      rafId = requestAnimationFrame(updateKeybed);
    };

    rafId = requestAnimationFrame(updateKeybed);
    return () => cancelAnimationFrame(rafId);
  }, [keyboardRange]);

  // Release any held pointers on unmount or keyboard range change
  useEffect(() => {
    return () => {
      for (const entry of activePointersRef.current.values()) {
        onNoteOff(entry.midi, entry.source);
      }
      activePointersRef.current.clear();
    };
  }, [keyboardRange, onNoteOff]);

  const hitTestKey = useCallback(
    (clientX: number, clientY: number): { midi: number; velocity: number } | null => {
      const el = keybedRef.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;

      const nx = (clientX - rect.left) / rect.width;
      const ny = (clientY - rect.top) / rect.height;
      if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return null;

      // Check black keys first when pointer is in upper portion
      if (ny <= BLACK_KEY_HEIGHT_RATIO) {
        for (let i = 0; i < blackKeys.length; i++) {
          const k = blackKeys[i];
          if (nx >= k.x && nx <= k.x + k.width) {
            const vel = Math.min(1, Math.max(0.55, 0.65 + (ny / BLACK_KEY_HEIGHT_RATIO) * 0.3));
            return { midi: k.midi, velocity: vel };
          }
        }
      }

      // Then check white keys
      for (let i = 0; i < whiteKeys.length; i++) {
        const k = whiteKeys[i];
        if (nx >= k.x && nx <= k.x + k.width) {
          const vel = Math.min(1, Math.max(0.55, 0.62 + ny * 0.35));
          return { midi: k.midi, velocity: vel };
        }
      }

      return null;
    },
    [blackKeys, whiteKeys]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Safe ignore for synthetic events
      }
      const hit = hitTestKey(e.clientX, e.clientY);
      if (!hit) return;

      const source: UserInputSource = e.pointerType === 'touch' ? 'touch' : 'mouse';
      const prev = activePointersRef.current.get(e.pointerId);
      if (prev && prev.midi !== hit.midi) {
        onNoteOff(prev.midi, prev.source);
      }
      activePointersRef.current.set(e.pointerId, { midi: hit.midi, source });
      onNoteOn(hit.midi, hit.velocity, source);
    },
    [hitTestKey, onNoteOff, onNoteOn]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const prev = activePointersRef.current.get(e.pointerId);
      if (!prev) return;
      e.preventDefault();

      const hit = hitTestKey(e.clientX, e.clientY);
      if (!hit) {
        onNoteOff(prev.midi, prev.source);
        activePointersRef.current.delete(e.pointerId);
        return;
      }

      if (hit.midi !== prev.midi) {
        onNoteOff(prev.midi, prev.source);
        activePointersRef.current.set(e.pointerId, { midi: hit.midi, source: prev.source });
        onNoteOn(hit.midi, hit.velocity, prev.source);
      }
    },
    [hitTestKey, onNoteOff, onNoteOn]
  );

  const releasePointer = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const prev = activePointersRef.current.get(e.pointerId);
      if (!prev) return;
      activePointersRef.current.delete(e.pointerId);
      onNoteOff(prev.midi, prev.source);
    },
    [onNoteOff]
  );

  const registerKeyEl = useCallback((midi: number, el: HTMLDivElement | null) => {
    if (el) {
      keyElMapRef.current.set(midi, el);
    } else {
      keyElMapRef.current.delete(midi);
    }
  }, []);

  const cycleLabelMode = () => {
    const idx = LABEL_MODE_ORDER.indexOf(keyLabelMode);
    const next = LABEL_MODE_ORDER[(idx + 1) % LABEL_MODE_ORDER.length];
    setKeyLabelMode(next);
  };

  const renderKeyLabels = (k: KeyGeometry) => {
    if (keyLabelMode === 'none') return null;

    const qwerty = getKeyBindingForMidi(k.midi, octaveShift);
    const isC = k.midi % 12 === 0;
    const is88 = keyboardRange === '88';

    const showNote =
      keyLabelMode === 'notes' ||
      keyLabelMode === 'both' ||
      (keyLabelMode === 'c-only' && isC);
    const showQwerty = (keyLabelMode === 'qwerty' || keyLabelMode === 'both') && Boolean(qwerty);

    if (!showNote && !showQwerty) return null;

    if (k.isBlack) {
      if (is88 && !showQwerty) return null;
      return (
        <div className="pointer-events-none flex flex-col items-center justify-end h-full pb-1.5 gap-0.5 leading-none">
          {showQwerty && (
            <span className="font-mono-code text-[8px] font-bold px-1 py-[1px] rounded bg-white/15 text-cyan-200 uppercase">
              {qwerty}
            </span>
          )}
          {showNote && !is88 && (
            <span className="font-mono-code text-[7px] text-slate-400">
              {k.name.replace(/\d+$/, '')}
            </span>
          )}
        </div>
      );
    }

    return (
      <div className="pointer-events-none flex flex-col items-center justify-end h-full pb-1.5 gap-0.5 leading-none">
        {showQwerty && (
          <span
            className={`font-mono-code font-bold rounded px-1 py-[1.5px] bg-slate-900/85 text-cyan-300 shadow-sm uppercase ${
              is88 ? 'text-[7px]' : 'text-[9px]'
            }`}
          >
            {qwerty}
          </span>
        )}
        {showNote && (
          <span
            className={`font-mono-code font-semibold ${
              isC ? 'text-slate-900 font-bold' : 'text-slate-500'
            } ${is88 ? 'text-[7px]' : 'text-[9px]'}`}
          >
            {isC || !is88 ? k.name : k.name.replace(/\d+$/, '')}
          </span>
        )}
      </div>
    );
  };

  return (
    <section className="shrink-0 w-full flex flex-col bg-[#06080f] select-none z-20">
      {/* Top Neon LED Keybed Strip (100% seamlessly flush beneath VisualizerCanvas hit-line) */}
      <div className="relative h-[4px] w-full bg-[#09040b] overflow-hidden">
        <div
          ref={ledStripRef}
          className="absolute inset-0 transition-opacity duration-75"
          style={{
            background: `linear-gradient(90deg, ${theme.leftHandPrimary}, ${theme.hitLineColor}, ${theme.rightHandPrimary})`,
            boxShadow: `0 0 14px ${theme.hitLineColor}`,
            opacity: 0.45,
          }}
        />
      </div>

      {/* Piano Keybed — 1:1 normalized alignment with VisualizerCanvas via computeKeyGeometry */}
      <div
        ref={keybedRef}
        data-testid="piano-keybed"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={releasePointer}
        onPointerCancel={releasePointer}
        onLostPointerCapture={releasePointer}
        className="piano-surface relative w-full h-[155px] sm:h-[172px] lg:h-[188px] bg-[#04060b] cursor-pointer overflow-hidden"
      >
        {/* White Keys Layer */}
        {whiteKeys.map((k) => (
          <div
            key={k.midi}
            ref={(el) => registerKeyEl(k.midi, el)}
            data-midi={k.midi}
            data-note={k.name}
            data-black="0"
            style={{
              left: `${k.x * 100}%`,
              width: `${k.width * 100}%`,
            }}
            className="absolute top-0 bottom-0 rounded-b-[5px] border-r border-b border-slate-900/70 bg-gradient-to-b from-[#f6f8fc] via-[#eef2f8] to-[#d6dfec] shadow-[inset_0_2px_3px_rgba(255,255,255,0.9),inset_0_-6px_8px_rgba(15,23,42,0.16)] transition-[transform] duration-50 origin-top"
          >
            {renderKeyLabels(k)}
          </div>
        ))}

        {/* Black Keys Layer */}
        {blackKeys.map((k) => (
          <div
            key={k.midi}
            ref={(el) => registerKeyEl(k.midi, el)}
            data-midi={k.midi}
            data-note={k.name}
            data-black="1"
            style={{
              left: `${k.x * 100}%`,
              width: `${k.width * 100}%`,
              height: `${BLACK_KEY_HEIGHT_RATIO * 100}%`,
            }}
            className="absolute top-0 z-10 rounded-b-[4px] border-x border-b border-black bg-gradient-to-b from-[#2b3042] via-[#151925] to-[#080a10] shadow-[inset_0_1px_1px_rgba(255,255,255,0.22),inset_0_-6px_7px_rgba(0,0,0,0.75),0_4px_9px_rgba(0,0,0,0.65)] transition-[transform] duration-50 origin-top"
          >
            {/* Subtle specular keytop ridge */}
            <div className="pointer-events-none absolute inset-x-[16%] top-1 bottom-[14%] rounded-b-[2px] bg-gradient-to-b from-white/[0.08] to-transparent" />
            {renderKeyLabels(k)}
          </div>
        ))}
      </div>

      {/* Compact Slim Studio Utility Rail flush below keybed */}
      <div className="h-[32px] w-full px-2.5 lg:px-4 bg-[#090c16] border-t border-white/[0.08] flex items-center justify-between gap-2 text-[11px]">
        {/* Left: 61/88 Key Range + Octave Shift */}
        <div className="flex items-center gap-2">
          <div className="flex items-center p-[2px] rounded-md bg-black/50 border border-white/[0.08]">
            <button
              type="button"
              onClick={() => setKeyboardRange('61')}
              data-testid="range-61-btn"
              className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-all ${
                keyboardRange === '61'
                  ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/35'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              {t.keys61}
            </button>
            <button
              type="button"
              onClick={() => setKeyboardRange('88')}
              data-testid="range-88-btn"
              className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-all ${
                keyboardRange === '88'
                  ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/35'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              {t.keys88}
            </button>
          </div>

          <div className="flex items-center gap-1 bg-black/40 border border-white/[0.07] rounded-md px-1.5 py-0.5">
            <Keyboard className="w-3 h-3 text-slate-400 hidden sm:block" />
            <span className="text-[10px] text-slate-400 hidden sm:inline">{t.octave}</span>
            <button
              type="button"
              onClick={() => setOctaveShift(octaveShift - 1)}
              disabled={octaveShift <= -2}
              aria-label="Octave down"
              className="w-4 h-4 rounded hover:bg-white/10 flex items-center justify-center text-slate-300 disabled:opacity-30"
            >
              <ChevronLeft className="w-3 h-3" />
            </button>
            <span className="font-mono-code text-[10px] font-semibold text-cyan-300 w-5 text-center tabular-nums">
              {octaveShift > 0 ? `+${octaveShift}` : octaveShift}
            </span>
            <button
              type="button"
              onClick={() => setOctaveShift(octaveShift + 1)}
              disabled={octaveShift >= 2}
              aria-label="Octave up"
              className="w-4 h-4 rounded hover:bg-white/10 flex items-center justify-center text-slate-300 disabled:opacity-30"
            >
              <ChevronRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Center: Live Active Notes Readout */}
        <div className="hidden md:flex items-center gap-2 min-w-0">
          <span
            ref={activeNotesReadoutRef}
            className="font-mono-code text-[11px] font-medium tracking-wider text-cyan-300/90 truncate"
          >
            —
          </span>
        </div>

        {/* Right: Labels Selector + Sustain Pedal Indicator */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={cycleLabelMode}
            data-testid="key-label-cycle-btn"
            className="flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[10px] font-medium text-slate-300 transition-colors"
          >
            <Tag className="w-3 h-3 text-slate-400" />
            <span className="text-slate-400 hidden sm:inline">{t.labelsTitle}:</span>
            <span className="text-cyan-200 font-semibold">{t.keyLabelModes[keyLabelMode]}</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onSustainChange(!sustainDown);
            }}
            data-testid="sustain-toggle-btn"
            className={`flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[10px] font-semibold transition-all ${
              sustainDown
                ? 'bg-amber-500/25 border-amber-400/60 text-amber-200 shadow-[0_0_12px_rgba(251,191,36,0.35)]'
                : 'bg-white/[0.04] border-white/[0.08] text-slate-400 hover:text-slate-200'
            }`}
          >
            <Disc3 className={`w-3 h-3 ${sustainDown ? 'text-amber-300' : 'text-slate-500'}`} />
            <span>{t.sustain}</span>
            <span className="hidden sm:inline font-mono-code text-[9px] opacity-70">
              ({t.sustainHoldHint})
            </span>
          </button>
        </div>
      </div>
    </section>
  );
};
