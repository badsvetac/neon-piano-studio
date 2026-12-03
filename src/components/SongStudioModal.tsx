import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCircle2,
  Download,
  FileAudio,
  Grid3X3,
  Library,
  Music2,
  Pencil,
  Play,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import {
  exportSongToMidi,
  parseMidiArrayBuffer,
  parseTextNotation,
  songToTextNotation,
} from '../engine';
import { formatTime, getStrings } from '../i18n/strings';
import { usePianoStore, type SongModalTab } from '../store/usePianoStore';
import type { AudioEngineAPI } from '../types/audio';
import type { PlayMode } from '../types/gameplay';
import type { NoteEvent, Song, SongDifficulty } from '../types/music';
import { isBlackKey, midiToNoteName } from '../utils/keyGeometry';

export interface SongStudioModalProps {
  open: boolean;
  audioEngine: AudioEngineAPI | null;
  onClose: () => void;
  onPlaySong: (song: Song, mode: PlayMode) => void;
}

const ROLL_MIN_MIDI = 60; // C4
const ROLL_MAX_MIDI = 83; // B5
const ROLL_PITCHES: number[] = Array.from(
  { length: ROLL_MAX_MIDI - ROLL_MIN_MIDI + 1 },
  (_, idx) => ROLL_MAX_MIDI - idx
);

interface StarterTemplate {
  id: string;
  labelTr: string;
  labelEn: string;
  title: string;
  bpm: number;
  notation: string;
}

const STARTER_TEMPLATES: StarterTemplate[] = [
  {
    id: 'c-arp',
    labelTr: 'C Majör Arpej',
    labelEn: 'C Major Arpeggio',
    title: 'C Major Neon Arpeggio',
    bpm: 112,
    notation: `@bpm 112
RH: C4/0.5 E4/0.5 G4/0.5 B4/0.5 C5/0.5 B4/0.5 G4/0.5 E4/0.5 | A4/0.5 C5/0.5 E5/0.5 A5/0.5 E5/0.5 C5/0.5 A4/0.5 E4/0.5
LH: [C3 G3]/2 [C3 G3]/2 | [A2 E3]/2 [A2 E3]/2`,
  },
  {
    id: 'lofi-chords',
    labelTr: 'Lo-Fi Akorlar',
    labelEn: 'Lo-Fi Chords',
    title: 'Midnight Lo-Fi Chords',
    bpm: 82,
    notation: `@bpm 82
RH: [E4 G4 B4 D5]/2 [D4 F4 A4 C5]/2 | [C4 E4 G4 B4]/2 [B3 D4 F#4 A4]/2
LH: C3/2 A2/2 | F2/2 G2/2`,
  },
  {
    id: 'fur-elise',
    labelTr: 'Für Elise Giriş',
    labelEn: 'Für Elise Intro',
    title: 'Für Elise (Sketch)',
    bpm: 124,
    notation: `@bpm 124
RH: E5/0.5 D#5/0.5 E5/0.5 D#5/0.5 E5/0.5 B4/0.5 D5/0.5 C5/0.5 | A4/1 R/0.5 C4/0.5 E4/0.5 A4/0.5 B4/1
LH: R/1 R/1 R/1 R/1 | A2/0.5 E3/0.5 A3/1 E2/0.5 E3/0.5 G#3/1`,
  },
  {
    id: 'neon-night',
    labelTr: 'Neon Gece Melodisi',
    labelEn: 'Neon Night Melody',
    title: 'Neon Night Drift',
    bpm: 94,
    notation: `@bpm 94
RH: A4/0.5 C5/0.5 E5/1 G5/0.5 E5/0.5 D5/1 | C5/0.5 B4/0.5 A4/1 [A4 C5 E5]/2
LH: [A2 E3]/2 [F2 C3]/2 | [G2 D3]/2 [A2 E3]/2`,
  },
];

function cellKey(step: number, midi: number): string {
  return `${step}:${midi}`;
}

function rollGridToNotation(grid: Set<string>, stepCount: number, bpm: number): string {
  const tokens: string[] = [];
  for (let step = 0; step < stepCount; step++) {
    if (step > 0 && step % 8 === 0) {
      tokens.push('|');
    }
    const midis: number[] = [];
    for (let midi = ROLL_MIN_MIDI; midi <= ROLL_MAX_MIDI; midi++) {
      if (grid.has(cellKey(step, midi))) {
        midis.push(midi);
      }
    }
    if (midis.length === 0) {
      tokens.push('R/0.5');
    } else if (midis.length === 1) {
      tokens.push(`${midiToNoteName(midis[0])}/0.5`);
    } else {
      tokens.push(`[${midis.map((m) => midiToNoteName(m)).join(' ')}]/0.5`);
    }
  }
  return `@bpm ${bpm}\nRH: ${tokens.join(' ')}`;
}

function notesToRollGrid(notes: NoteEvent[], bpm: number, stepCount: number): Set<string> {
  const next = new Set<string>();
  const safeBpm = Math.max(40, Math.min(240, bpm || 100));
  const stepSec = 60 / safeBpm / 2; // 1 step = 0.5 beat (eighth note)
  for (const n of notes) {
    if (n.midi < ROLL_MIN_MIDI || n.midi > ROLL_MAX_MIDI) continue;
    const step = Math.round(n.time / stepSec);
    if (step >= 0 && step < stepCount) {
      next.add(cellKey(step, n.midi));
    }
  }
  return next;
}

function difficultyBadgeClass(diff: SongDifficulty): string {
  switch (diff) {
    case 'beginner':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30';
    case 'intermediate':
      return 'bg-amber-500/15 text-amber-300 border-amber-400/30';
    case 'advanced':
      return 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-400/30';
  }
}

export const SongStudioModal: React.FC<SongStudioModalProps> = ({
  open,
  audioEngine,
  onClose,
  onPlaySong,
}) => {
  const language = usePianoStore((s) => s.language);
  const songs = usePianoStore((s) => s.songs);
  const currentSongId = usePianoStore((s) => s.currentSongId);
  const addSong = usePianoStore((s) => s.addSong);
  const removeSong = usePianoStore((s) => s.removeSong);
  const activeTab = usePianoStore((s) => s.songModalTab);
  const setActiveTab = usePianoStore((s) => s.setSongModalTab);

  // Library state
  const [searchQuery, setSearchQuery] = useState('');
  const [difficultyFilter, setDifficultyFilter] = useState<'all' | SongDifficulty>('all');

  // Upload state
  const [isDragging, setIsDragging] = useState(false);
  const [uploadedSong, setUploadedSong] = useState<Song | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Editor state
  const [editorTitle, setEditorTitle] = useState(STARTER_TEMPLATES[0].title);
  const [editorBpm, setEditorBpm] = useState(STARTER_TEMPLATES[0].bpm);
  const [stepCount, setStepCount] = useState<16 | 32>(16);
  const [notationText, setNotationText] = useState(STARTER_TEMPLATES[0].notation);
  const [rollGrid, setRollGrid] = useState<Set<string>>(() => {
    const parsed = parseTextNotation(STARTER_TEMPLATES[0].notation, {
      title: STARTER_TEMPLATES[0].title,
      bpm: STARTER_TEMPLATES[0].bpm,
    });
    return notesToRollGrid(parsed.notes, parsed.bpm, 16);
  });

  const previewTimersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      for (const timer of previewTimersRef.current) {
        window.clearTimeout(timer);
      }
      previewTimersRef.current = [];
    };
  }, []);

  const auditionNote = useCallback(
    (midi: number) => {
      if (!audioEngine) return;
      void audioEngine.ensureStarted().then(() => {
        audioEngine.noteOn(midi, 0.78, 'editor-preview');
        const id = window.setTimeout(() => {
          audioEngine.noteOff(midi, 'editor-preview');
        }, 280);
        previewTimersRef.current.push(id);
      });
    },
    [audioEngine]
  );

  // Live parsed text notation result
  const parseResult = useMemo(
    () =>
      parseTextNotation(notationText, {
        title: editorTitle.trim() || 'Untitled',
        bpm: editorBpm,
      }),
    [notationText, editorTitle, editorBpm]
  );

  const filteredSongs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return songs.filter((song) => {
      if (difficultyFilter !== 'all' && song.difficulty !== difficultyFilter) return false;
      if (!q) return true;
      return (
        song.title.toLowerCase().includes(q) ||
        song.artist.toLowerCase().includes(q) ||
        (song.tags?.some((tag) => tag.toLowerCase().includes(q)) ?? false)
      );
    });
  }, [songs, searchQuery, difficultyFilter]);

  // Piano roll -> text sync helper (must stay above early return for Rules of Hooks)
  const syncRollIntoText = useCallback(
    (nextGrid: Set<string>, steps: number, bpmVal: number) => {
      const rollNotation = rollGridToNotation(nextGrid, steps, bpmVal);
      setNotationText((prevText) => {
        const lhLines = prevText
          .split(/\r?\n/)
          .filter((line) => /^\s*LH\s*:/i.test(line));
        return lhLines.length > 0 ? `${rollNotation}\n${lhLines.join('\n')}` : rollNotation;
      });
    },
    []
  );

  if (!open) return null;

  const t = getStrings(language);

  // Handle MIDI file upload
  const processMidiFile = async (file: File) => {
    setUploadError(null);
    setUploadedSong(null);
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.mid') && !lower.endsWith('.midi')) {
      setUploadError(t.uploadInvalidFile);
      return;
    }
    try {
      const buffer = await file.arrayBuffer();
      const parsed = parseMidiArrayBuffer(buffer, file.name);
      addSong(parsed, true);
      setUploadedSong(parsed);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : t.uploadInvalidFile);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processMidiFile(file);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processMidiFile(file);
    }
    e.target.value = '';
  };

  // Piano roll interactions
  const handleToggleRollCell = (step: number, midi: number) => {
    const key = cellKey(step, midi);
    const next = new Set(rollGrid);
    if (next.has(key)) {
      next.delete(key);
    } else {
      next.add(key);
      auditionNote(midi);
    }
    setRollGrid(next);
    syncRollIntoText(next, stepCount, editorBpm);
  };

  const handleApplyTemplate = (tpl: StarterTemplate) => {
    setEditorTitle(tpl.title);
    setEditorBpm(tpl.bpm);
    setNotationText(tpl.notation);
    const res = parseTextNotation(tpl.notation, { title: tpl.title, bpm: tpl.bpm });
    setRollGrid(notesToRollGrid(res.notes, res.bpm, stepCount));
  };

  const handlePushRollToText = () => {
    syncRollIntoText(rollGrid, stepCount, editorBpm);
  };

  const handleLoadTextToRoll = () => {
    setRollGrid(notesToRollGrid(parseResult.notes, parseResult.bpm, stepCount));
  };

  const handleEditExistingSong = (song: Song) => {
    const text = song.notationText || songToTextNotation(song);
    setEditorTitle(song.title);
    setEditorBpm(Math.round(song.bpm || 100));
    setNotationText(text);
    setRollGrid(notesToRollGrid(song.notes, song.bpm || 100, stepCount));
    setActiveTab('editor');
  };

  const buildComposedSong = (): Song | null => {
    if (parseResult.notes.length === 0) return null;
    const cleanTitle = editorTitle.trim() || t.editorUntitled;
    const id = `custom-${cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28)}-${Date.now().toString(36)}`;
    const notesPerSec = parseResult.notes.length / Math.max(1, parseResult.duration);
    const difficulty: SongDifficulty =
      notesPerSec > 4.5 ? 'advanced' : notesPerSec > 2.4 ? 'intermediate' : 'beginner';

    return {
      id,
      title: cleanTitle,
      artist: language === 'tr' ? 'Nota Editörü' : 'Note Studio',
      bpm: parseResult.bpm || editorBpm,
      duration: Math.max(1, parseResult.duration),
      difficulty,
      source: 'notation-editor',
      tags: ['custom', 'studio'],
      notes: parseResult.notes,
      notationText,
    };
  };

  const handleSaveAndPlay = (mode: PlayMode) => {
    const song = buildComposedSong();
    if (!song) return;
    addSong(song, true);
    onPlaySong(song, mode);
    onClose();
  };

  const handleExportMidi = () => {
    const song = buildComposedSong();
    if (!song) return;
    const bytes = exportSongToMidi(song);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy.buffer], { type: 'audio/midi' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = song.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'neon-piano-song';
    a.download = `${slug}.mid`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const tabs: Array<{ id: SongModalTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'library', label: t.tabs.library, icon: Library },
    { id: 'upload', label: t.tabs.upload, icon: Upload },
    { id: 'editor', label: t.tabs.editor, icon: Grid3X3 },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal Container */}
      <div
        role="dialog"
        aria-modal="true"
        data-testid="song-studio-modal"
        className="relative z-10 w-full max-w-5xl max-h-[90dvh] rounded-2xl bg-[#090d1a]/97 backdrop-blur-2xl border border-white/[0.12] shadow-[0_24px_90px_rgba(0,0,0,0.8)] flex flex-col overflow-hidden"
      >
        {/* Header + Tabs */}
        <div className="shrink-0 px-5 py-3.5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3 bg-black/20">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-500/25 via-blue-500/20 to-emerald-500/25 border border-cyan-400/35 flex items-center justify-center shrink-0">
              <Music2 className="w-4 h-4 text-cyan-300" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-white truncate">
                {t.songStudioTitle}
              </h2>
              <p className="text-[11px] text-slate-400 truncate hidden sm:block">
                {t.songStudioSub}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Segmented Tab Switcher */}
            <div className="flex items-center p-0.5 rounded-xl bg-black/50 border border-white/[0.09]">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    data-testid={`studio-tab-${tab.id}`}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-[9px] text-xs font-semibold transition-all ${
                      active
                        ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40 shadow-sm'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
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
        </div>

        {/* Body Content */}
        <div className="flex-1 overflow-y-auto p-5">
          {/* ================= TAB 1: LIBRARY ================= */}
          {activeTab === 'library' && (
            <div className="space-y-4">
              {/* Filter Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[210px] max-w-sm">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t.searchPlaceholder}
                    className="w-full h-9 pl-9 pr-3 rounded-xl bg-white/[0.04] border border-white/[0.1] focus:border-cyan-400/50 focus:outline-none text-xs text-white placeholder:text-slate-500"
                  />
                </div>

                <div className="flex items-center gap-1.5">
                  {(['all', 'beginner', 'intermediate', 'advanced'] as const).map((diff) => {
                    const active = difficultyFilter === diff;
                    return (
                      <button
                        key={diff}
                        type="button"
                        onClick={() => setDifficultyFilter(diff)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-all ${
                          active
                            ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/45'
                            : 'bg-white/[0.03] text-slate-400 hover:text-slate-200 border-white/[0.07]'
                        }`}
                      >
                        {diff === 'all' ? t.allDifficulties : t.difficulties[diff]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Song Cards Grid */}
              {filteredSongs.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-400">
                  {t.noSongsMatch}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filteredSongs.map((song) => {
                    const isCurrent = song.id === currentSongId;
                    return (
                      <div
                        key={song.id}
                        data-testid={`song-card-${song.id}`}
                        className={`p-4 rounded-xl border transition-all flex flex-col justify-between gap-3 ${
                          isCurrent
                            ? 'bg-cyan-500/[0.09] border-cyan-400/50 shadow-[0_0_24px_rgba(34,211,238,0.14)]'
                            : 'bg-white/[0.03] hover:bg-white/[0.055] border-white/[0.08]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-sm font-bold text-white truncate">
                                {song.title}
                              </h3>
                              <span
                                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${difficultyBadgeClass(
                                  song.difficulty
                                )}`}
                              >
                                {t.difficulties[song.difficulty]}
                              </span>
                            </div>
                            <p className="text-xs text-slate-400 mt-0.5">{song.artist}</p>
                          </div>

                          <span className="text-[10px] font-mono-code px-2 py-0.5 rounded-full bg-white/[0.06] text-slate-300 border border-white/[0.08] shrink-0">
                            {t.sources[song.source]}
                          </span>
                        </div>

                        {/* Metadata */}
                        <div className="flex items-center gap-3 text-[11px] font-mono-code text-slate-400">
                          <span>{Math.round(song.bpm)} BPM</span>
                          <span>•</span>
                          <span>
                            {song.notes.length} {t.notesCount}
                          </span>
                          <span>•</span>
                          <span>{formatTime(song.duration)}</span>
                        </div>

                        {/* Actions */}
                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => {
                                onPlaySong(song, 'watch');
                                onClose();
                              }}
                              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-400/35 transition-colors"
                            >
                              <Play className="w-3 h-3 fill-current" />
                              <span>{t.playWatch}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                onPlaySong(song, 'easy');
                                onClose();
                              }}
                              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-emerald-500/18 hover:bg-emerald-500/28 text-emerald-200 border border-emerald-400/35 transition-colors"
                            >
                              <Wand2 className="w-3 h-3" />
                              <span>{t.playEasy}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                onPlaySong(song, 'full-easy');
                                onClose();
                              }}
                              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-gradient-to-r from-fuchsia-500/30 to-cyan-500/30 hover:from-fuchsia-500/45 hover:to-cyan-500/45 text-white border border-fuchsia-400/40 transition-all"
                            >
                              <Zap className="w-3 h-3 text-fuchsia-300" />
                              <span>{t.playFullEasy}</span>
                            </button>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleEditExistingSong(song)}
                              title={t.editInStudio}
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-cyan-300 hover:bg-white/[0.08] transition-colors"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            {song.source !== 'builtin' && (
                              <button
                                type="button"
                                onClick={() => removeSong(song.id)}
                                title={t.deleteSong}
                                className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ================= TAB 2: MIDI UPLOAD ================= */}
          {activeTab === 'upload' && (
            <div className="max-w-2xl mx-auto py-4 space-y-5">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                data-testid="midi-dropzone"
                className={`cursor-pointer rounded-2xl border-2 border-dashed p-10 text-center transition-all flex flex-col items-center gap-3 ${
                  isDragging
                    ? 'border-cyan-400 bg-cyan-500/15 shadow-[0_0_32px_rgba(34,211,238,0.2)]'
                    : 'border-white/[0.15] hover:border-cyan-400/50 bg-white/[0.025] hover:bg-white/[0.045]'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".mid,.midi,audio/midi,audio/x-midi"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-cyan-500/20 to-fuchsia-500/20 border border-cyan-400/35 flex items-center justify-center">
                  <FileAudio className="w-7 h-7 text-cyan-300" />
                </div>
                <h3 className="font-display text-base font-bold text-white">
                  {t.uploadDropTitle}
                </h3>
                <p className="text-xs text-slate-400 max-w-md leading-relaxed">
                  {t.uploadDropSub}
                </p>
                <span className="mt-2 px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 font-semibold text-xs hover:bg-cyan-400 transition-colors">
                  {t.uploadBrowseBtn}
                </span>
              </div>

              {uploadError && (
                <div className="p-4 rounded-xl bg-rose-500/12 border border-rose-400/40 flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-bold text-rose-200">{t.uploadErrorTitle}</div>
                    <p className="text-xs text-rose-300/85 mt-0.5">{uploadError}</p>
                  </div>
                </div>
              )}

              {uploadedSong && (
                <div className="p-5 rounded-2xl bg-emerald-500/[0.09] border border-emerald-400/40 space-y-4">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                        {t.uploadSuccessTitle}
                      </div>
                      <h4 className="text-base font-bold text-white mt-0.5 truncate">
                        {uploadedSong.title}
                      </h4>
                      <div className="flex items-center gap-3 text-xs font-mono-code text-slate-300 mt-1">
                        <span>{Math.round(uploadedSong.bpm)} BPM</span>
                        <span>•</span>
                        <span>
                          {uploadedSong.notes.length} {t.notesCount}
                        </span>
                        <span>•</span>
                        <span>{formatTime(uploadedSong.duration)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onPlaySong(uploadedSong, 'watch');
                        onClose();
                      }}
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-500 text-slate-950 font-semibold text-xs hover:bg-cyan-400 transition-colors"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>{t.uploadStartWatch}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onPlaySong(uploadedSong, 'easy');
                        onClose();
                      }}
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500/25 hover:bg-emerald-500/35 text-emerald-100 border border-emerald-400/45 font-semibold text-xs transition-colors"
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      <span>{t.uploadStartEasy}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onPlaySong(uploadedSong, 'full-easy');
                        onClose();
                      }}
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-fuchsia-500 to-cyan-500 text-slate-950 font-semibold text-xs hover:opacity-95 transition-opacity"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>{t.uploadStartFullEasy}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ================= TAB 3: NOTE COMPOSER & PIANO ROLL ================= */}
          {activeTab === 'editor' && (
            <div className="space-y-4">
              {/* Top Row: Title, BPM, Steps, Starter Templates */}
              <div className="flex flex-wrap items-end gap-3">
                <label className="flex-1 min-w-[180px] flex flex-col gap-1">
                  <span className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                    {t.editorTitleLabel}
                  </span>
                  <input
                    type="text"
                    value={editorTitle}
                    onChange={(e) => setEditorTitle(e.target.value)}
                    className="h-9 px-3 rounded-xl bg-white/[0.04] border border-white/[0.1] focus:border-cyan-400/50 focus:outline-none text-xs font-medium text-white"
                  />
                </label>

                <label className="w-24 flex flex-col gap-1">
                  <span className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                    {t.editorBpmLabel}
                  </span>
                  <input
                    type="number"
                    min={40}
                    max={240}
                    value={editorBpm}
                    onChange={(e) =>
                      setEditorBpm(
                        Math.max(40, Math.min(240, Number.parseInt(e.target.value, 10) || 100))
                      )
                    }
                    className="h-9 px-2.5 rounded-xl bg-white/[0.04] border border-white/[0.1] focus:border-cyan-400/50 focus:outline-none text-xs font-mono-code font-semibold text-cyan-300"
                  />
                </label>

                <div className="flex flex-col gap-1">
                  <span className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                    {t.editorStepsLabel}
                  </span>
                  <div className="flex items-center p-0.5 h-9 rounded-xl bg-black/50 border border-white/[0.1]">
                    {([16, 32] as const).map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() => setStepCount(cnt)}
                        className={`px-2.5 h-full rounded-[9px] text-xs font-mono-code font-semibold transition-all ${
                          stepCount === cnt
                            ? 'bg-cyan-500/25 text-cyan-200'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {cnt}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Starter Templates */}
                <div className="flex flex-col gap-1 flex-1 min-w-[260px]">
                  <span className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                    {t.editorTemplatesLabel}
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {STARTER_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => handleApplyTemplate(tpl)}
                        className="px-2.5 h-9 rounded-xl bg-white/[0.04] hover:bg-cyan-500/15 border border-white/[0.08] hover:border-cyan-400/40 text-[11px] font-medium text-slate-200 transition-all"
                      >
                        {language === 'tr' ? tpl.labelTr : tpl.labelEn}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Interactive Mini Piano Roll Grid */}
              <div className="rounded-xl bg-black/35 border border-white/[0.09] overflow-hidden">
                <div className="px-3.5 py-2 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-2 bg-white/[0.02]">
                  <div className="flex items-center gap-2">
                    <Grid3X3 className="w-3.5 h-3.5 text-cyan-300" />
                    <span className="text-xs font-semibold text-white">
                      {t.editorRollHeading}
                    </span>
                    <span className="text-[10.5px] text-slate-400 hidden sm:inline">
                      — {t.editorRollHint}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handlePushRollToText}
                      data-testid="roll-to-text-btn"
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/18 hover:bg-cyan-500/28 border border-cyan-400/35 text-[11px] font-semibold text-cyan-200 transition-colors"
                    >
                      <ArrowDownToLine className="w-3 h-3" />
                      <span>{t.editorPushToText}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleLoadTextToRoll}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-[11px] font-medium text-slate-200 transition-colors"
                    >
                      <ArrowUpFromLine className="w-3 h-3" />
                      <span>{t.editorLoadFromText}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setRollGrid(new Set())}
                      className="px-2 py-1 rounded-lg bg-white/[0.04] hover:bg-rose-500/15 border border-white/[0.08] text-[11px] text-slate-400 hover:text-rose-300 transition-colors"
                    >
                      {t.editorClearRoll}
                    </button>
                  </div>
                </div>

                {/* Scrollable 24-row × N-step Grid */}
                <div className="max-h-[250px] overflow-auto">
                  <div className="min-w-[600px]">
                    {/* Beat Step Header */}
                    <div className="sticky top-0 z-10 flex bg-[#0b101f] border-b border-white/[0.08]">
                      <div className="w-14 shrink-0 px-2 py-1 text-[9px] font-mono-code text-slate-500 border-r border-white/[0.08]">
                        NOTE
                      </div>
                      <div
                        className="flex-1 grid"
                        style={{ gridTemplateColumns: `repeat(${stepCount}, minmax(0, 1fr))` }}
                      >
                        {Array.from({ length: stepCount }, (_, s) => (
                          <div
                            key={s}
                            className={`text-center py-1 text-[9px] font-mono-code border-r ${
                              s % 4 === 0
                                ? 'text-cyan-300/90 border-white/[0.14] font-bold'
                                : 'text-slate-600 border-white/[0.04]'
                            }`}
                          >
                            {s + 1}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Pitch Rows */}
                    {ROLL_PITCHES.map((midi) => {
                      const black = isBlackKey(midi);
                      const isC = midi % 12 === 0;
                      const noteName = midiToNoteName(midi);

                      return (
                        <div
                          key={midi}
                          className={`flex h-5 border-b ${
                            isC ? 'border-cyan-400/25' : 'border-white/[0.045]'
                          }`}
                        >
                          {/* Auditionable Note Key Label */}
                          <button
                            type="button"
                            onClick={() => auditionNote(midi)}
                            className={`w-14 shrink-0 px-2 text-left font-mono-code text-[9.5px] font-semibold border-r border-white/[0.1] flex items-center justify-between transition-colors ${
                              black
                                ? 'bg-[#101524] text-slate-400 hover:bg-cyan-500/20 hover:text-cyan-200'
                                : isC
                                  ? 'bg-[#1b2438] text-cyan-200 hover:bg-cyan-500/25'
                                  : 'bg-[#151c2e] text-slate-300 hover:bg-cyan-500/20'
                            }`}
                          >
                            <span>{noteName}</span>
                          </button>

                          {/* Step Cells */}
                          <div
                            className="flex-1 grid"
                            style={{
                              gridTemplateColumns: `repeat(${stepCount}, minmax(0, 1fr))`,
                            }}
                          >
                            {Array.from({ length: stepCount }, (_, step) => {
                              const active = rollGrid.has(cellKey(step, midi));
                              const barStart = step % 4 === 0;
                              return (
                                <button
                                  key={step}
                                  type="button"
                                  aria-label={`${noteName} step ${step + 1}`}
                                  onClick={() => handleToggleRollCell(step, midi)}
                                  className={`h-full border-r transition-colors ${
                                    barStart ? 'border-white/[0.12]' : 'border-white/[0.04]'
                                  } ${
                                    active
                                      ? 'bg-gradient-to-r from-cyan-400 to-fuchsia-400 shadow-[inset_0_0_6px_rgba(255,255,255,0.5)]'
                                      : black
                                        ? 'bg-[#090c15] hover:bg-cyan-500/20'
                                        : 'bg-[#0e1322] hover:bg-cyan-500/20'
                                  }`}
                                />
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Text Notation Editor */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-3.5 h-3.5 text-fuchsia-300" />
                    <span className="text-xs font-semibold text-white">
                      {t.editorTextHeading}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] font-mono-code">
                    <span className="px-2 py-0.5 rounded-full bg-white/[0.06] text-cyan-200 border border-white/[0.08]">
                      {t.editorParsedSummary}: {parseResult.notes.length} {t.notesCount} ·{' '}
                      {formatTime(parseResult.duration)}
                    </span>
                  </div>
                </div>

                <div className="px-3 py-1.5 rounded-lg bg-cyan-500/[0.07] border border-cyan-400/20 text-[11px] font-mono-code text-cyan-200/90">
                  {t.editorSyntaxGuide}
                </div>

                <textarea
                  value={notationText}
                  onChange={(e) => setNotationText(e.target.value)}
                  rows={4}
                  spellCheck={false}
                  data-testid="notation-textarea"
                  className="w-full p-3 rounded-xl bg-black/50 border border-white/[0.1] focus:border-cyan-400/50 focus:outline-none font-mono-code text-xs text-slate-100 leading-relaxed resize-y"
                />

                {parseResult.errors.length > 0 && (
                  <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-400/35 space-y-1">
                    {parseResult.errors.slice(0, 4).map((err, idx) => (
                      <div key={idx} className="text-[11px] font-mono-code text-amber-200">
                        L{err.line}:{err.column} [{err.token}] — {err.message}
                      </div>
                    ))}
                  </div>
                )}

                {parseResult.notes.length === 0 && (
                  <p className="text-xs text-amber-300/90">{t.editorNoNotesWarn}</p>
                )}
              </div>

              {/* Editor Footer Action Bar */}
              <div className="pt-2 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleExportMidi}
                  disabled={parseResult.notes.length === 0}
                  data-testid="export-midi-btn"
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-xs font-semibold text-slate-200 disabled:opacity-40 transition-colors"
                >
                  <Download className="w-3.5 h-3.5 text-cyan-300" />
                  <span>{t.editorExportMidi}</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSaveAndPlay('full-easy')}
                    disabled={parseResult.notes.length === 0}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-fuchsia-500/80 to-violet-500/80 hover:from-fuchsia-500 hover:to-violet-500 text-white font-semibold text-xs disabled:opacity-40 transition-all"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>{t.editorSaveFullEasy}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSaveAndPlay('watch')}
                    disabled={parseResult.notes.length === 0}
                    data-testid="save-play-notation-btn"
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs shadow-[0_0_18px_rgba(34,211,238,0.4)] disabled:opacity-40 transition-all"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>{t.editorSavePlay}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
