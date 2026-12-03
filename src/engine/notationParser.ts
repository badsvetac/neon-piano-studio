import type {
  NoteEvent,
  NoteHand,
  NotationParseError,
  NotationParseResult,
  Song,
} from '../types/music';
import { midiToNoteName, noteNameToMidi } from '../utils/keyGeometry';
import { assignChordGroups } from './midiParser';

export interface NotationParseOptions {
  title?: string;
  bpm?: number;
  defaultVelocity?: number;
}

interface ParsedDurationAndVel {
  beats: number;
  velocity: number | null;
  error?: string;
}

function parseDurationExpression(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;

  // Support simple fraction like "1/2", "3/4"
  if (s.includes('/')) {
    const parts = s.split('/');
    if (parts.length !== 2) return null;
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0 || num <= 0) {
      return null;
    }
    return num / den;
  }

  const val = Number(s);
  if (!Number.isFinite(val) || val <= 0) return null;
  return val;
}

function parseSuffix(suffix: string): ParsedDurationAndVel {
  let beats = 1;
  let velocity: number | null = null;

  if (!suffix) return { beats, velocity };

  let rest = suffix.trim();

  // Optional @velocity suffix (e.g. @0.8 or @80)
  const velIdx = rest.indexOf('@');
  if (velIdx >= 0) {
    const velStr = rest.slice(velIdx + 1).trim();
    rest = rest.slice(0, velIdx).trim();
    const parsedVel = Number(velStr);
    if (!Number.isFinite(parsedVel) || parsedVel <= 0) {
      return { beats, velocity, error: `Invalid velocity "${velStr}"` };
    }
    velocity = parsedVel > 1 ? Math.min(1, parsedVel / 127) : Math.max(0.05, Math.min(1, parsedVel));
  }

  if (rest.length > 0) {
    const stripped = rest.startsWith('/') || rest.startsWith(':') ? rest.slice(1) : rest;
    const parsed = parseDurationExpression(stripped);
    if (parsed === null) {
      return { beats, velocity, error: `Invalid duration "${rest}"` };
    }
    beats = Math.max(0.0625, Math.min(32, parsed));
  }

  return { beats, velocity };
}

interface TokenMatch {
  raw: string;
  column: number; // 1-based
}

function tokenizeLine(line: string): TokenMatch[] {
  const tokens: TokenMatch[] = [];
  // Matches bracketed chords with optional /dur :dur @vel, OR non-whitespace tokens
  const regex = /\[[^\]]*\](?:[/:][^\s|,;]+)?(?:@[^\s|,;]+)?|[^\s|,;]+/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(line)) !== null) {
    tokens.push({ raw: match[0], column: match.index + 1 });
  }
  return tokens;
}

/**
 * Human-friendly text notation parser supporting:
 * - Directives: `@bpm 110`, `BPM: 110`
 * - Single notes: `C4`, `D#4/0.5`, `F4/2`, `Eb5:1.5`, `G4/1/2`
 * - Chords: `[C4 E4 G4]/2`, `[A3 C4 E4]`
 * - Rests: `R`, `R/2`, `-`, `_/0.5`
 * - Hand tracks: `RH:` and `LH:` line prefixes (synchronized across blank lines)
 * - Bar separators `|` and `#` / `//` comments
 */
export function parseTextNotation(
  text: string,
  options?: NotationParseOptions
): NotationParseResult {
  let bpm = Math.max(30, Math.min(260, options?.bpm ?? 110));
  const defaultVelocity = Math.max(0.1, Math.min(1, options?.defaultVelocity ?? 0.78));

  const errors: NotationParseError[] = [];
  interface BeatNote {
    midi: number;
    startBeat: number;
    durationBeats: number;
    velocity: number;
    hand: NoteHand;
  }

  const beatNotes: BeatNote[] = [];
  const lines = text.split(/\r?\n/);

  let rhBeat = 0;
  let lhBeat = 0;
  let activeHandMode: 'auto' | 'right' | 'left' = 'auto';
  let sawHandSectionInBlock = false;

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const lineNum = lineIdx + 1;
    // Strip inline comments (# or //) carefully without touching C#4
    let cleaned = lines[lineIdx];
    const slashComment = cleaned.indexOf('//');
    if (slashComment >= 0) cleaned = cleaned.slice(0, slashComment);
    // Only treat `#` as comment if at start of line or preceded by whitespace
    const hashComment = cleaned.search(/(^|\s)#/);
    if (hashComment >= 0) cleaned = cleaned.slice(0, hashComment);

    const trimmed = cleaned.trim();
    if (trimmed.length === 0) {
      // Blank line aligns RH and LH cursors for stanza-style writing
      if (sawHandSectionInBlock) {
        const synced = Math.max(rhBeat, lhBeat);
        rhBeat = synced;
        lhBeat = synced;
        sawHandSectionInBlock = false;
      }
      continue;
    }

    // Directives: @bpm 120 or BPM: 120
    const bpmMatch = /^(?:@bpm\s+|bpm\s*[:=]\s*)(\d+(?:\.\d+)?)/i.exec(trimmed);
    if (bpmMatch) {
      const parsedBpm = Number(bpmMatch[1]);
      if (Number.isFinite(parsedBpm) && parsedBpm >= 30 && parsedBpm <= 260) {
        bpm = Math.round(parsedBpm);
      } else {
        errors.push({
          line: lineNum,
          column: 1,
          token: trimmed,
          message: 'BPM must be between 30 and 260.',
        });
      }
      continue;
    }

    // Ignore @title / @ts / @artist metadata lines gracefully
    if (/^@(?:title|artist|ts|time|key)\b/i.test(trimmed)) {
      continue;
    }

    // Detect RH: / LH: prefix
    let contentStartCol = 0;
    let content = cleaned;
    const handPrefix = /^(\s*)(RH|LH|RIGHT|LEFT)\s*:\s*/i.exec(cleaned);
    if (handPrefix) {
      const tag = handPrefix[2].toUpperCase();
      activeHandMode = tag === 'LH' || tag === 'LEFT' ? 'left' : 'right';
      sawHandSectionInBlock = true;
      contentStartCol = handPrefix[0].length;
      content = cleaned.slice(contentStartCol);
    } else if (!sawHandSectionInBlock) {
      activeHandMode = 'auto';
    }

    const tokens = tokenizeLine(content);
    for (const tok of tokens) {
      const col = contentStartCol + tok.column;
      const raw = tok.raw;

      // Skip standalone bar lines
      if (raw === '|' || raw === '||') continue;

      // Chord: [C4 E4 G4]/2
      if (raw.startsWith('[')) {
        const closeIdx = raw.indexOf(']');
        if (closeIdx < 0) {
          errors.push({
            line: lineNum,
            column: col,
            token: raw,
            message: 'Unclosed chord bracket "[".',
          });
          continue;
        }
        const inside = raw.slice(1, closeIdx).trim();
        const suffix = raw.slice(closeIdx + 1);
        const { beats, velocity, error } = parseSuffix(suffix);
        if (error) {
          errors.push({ line: lineNum, column: col, token: raw, message: error });
          continue;
        }

        const chordPieces = inside.split(/[\s,]+/).filter(Boolean);
        if (chordPieces.length === 0) {
          errors.push({
            line: lineNum,
            column: col,
            token: raw,
            message: 'Empty chord brackets "[]".',
          });
          continue;
        }

        const parsedMidis: number[] = [];
        for (const piece of chordPieces) {
          const midi = noteNameToMidi(piece);
          if (midi === null || midi < 21 || midi > 108) {
            errors.push({
              line: lineNum,
              column: col,
              token: piece,
              message: `Unknown note "${piece}" inside chord (use e.g. C4, F#4, Bb3).`,
            });
          } else {
            parsedMidis.push(midi);
          }
        }

        const startBeat =
          activeHandMode === 'right'
            ? rhBeat
            : activeHandMode === 'left'
              ? lhBeat
              : Math.max(rhBeat, lhBeat);

        const vel = velocity ?? (activeHandMode === 'left' ? Math.min(defaultVelocity, 0.65) : defaultVelocity);

        for (const midi of parsedMidis) {
          const hand: NoteHand =
            activeHandMode === 'auto' ? (midi < 60 ? 'left' : 'right') : activeHandMode;
          beatNotes.push({
            midi,
            startBeat,
            durationBeats: beats,
            velocity: vel,
            hand,
          });
        }

        if (activeHandMode === 'right') rhBeat += beats;
        else if (activeHandMode === 'left') lhBeat += beats;
        else {
          rhBeat = startBeat + beats;
          lhBeat = startBeat + beats;
        }
        continue;
      }

      // Split head + optional duration/velocity suffix
      const sepMatch = /^([^/:@]+)([/:@].*)?$/.exec(raw);
      if (!sepMatch) {
        errors.push({
          line: lineNum,
          column: col,
          token: raw,
          message: `Could not parse token "${raw}".`,
        });
        continue;
      }

      const head = sepMatch[1];
      const suffix = sepMatch[2] ?? '';
      const { beats, velocity, error } = parseSuffix(suffix);
      if (error) {
        errors.push({ line: lineNum, column: col, token: raw, message: error });
        continue;
      }

      // Rest: R, _, -, .
      if (/^(?:R|_|-|\.)$/i.test(head)) {
        if (activeHandMode === 'right') rhBeat += beats;
        else if (activeHandMode === 'left') lhBeat += beats;
        else {
          const next = Math.max(rhBeat, lhBeat) + beats;
          rhBeat = next;
          lhBeat = next;
        }
        continue;
      }

      // Single note
      const midi = noteNameToMidi(head);
      if (midi === null || midi < 21 || midi > 108) {
        errors.push({
          line: lineNum,
          column: col,
          token: raw,
          message: `Invalid note "${head}" (expected A0..C8, e.g. C4, D#4/0.5, Eb5/2, or R for rest).`,
        });
        continue;
      }

      const startBeat =
        activeHandMode === 'right'
          ? rhBeat
          : activeHandMode === 'left'
            ? lhBeat
            : Math.max(rhBeat, lhBeat);

      const hand: NoteHand =
        activeHandMode === 'auto' ? (midi < 60 ? 'left' : 'right') : activeHandMode;
      const vel = velocity ?? (hand === 'left' ? Math.min(defaultVelocity, 0.65) : defaultVelocity);

      beatNotes.push({
        midi,
        startBeat,
        durationBeats: beats,
        velocity: vel,
        hand,
      });

      if (activeHandMode === 'right') rhBeat += beats;
      else if (activeHandMode === 'left') lhBeat += beats;
      else {
        rhBeat = startBeat + beats;
        lhBeat = startBeat + beats;
      }
    }
  }

  const secPerBeat = 60 / bpm;
  const notes: NoteEvent[] = beatNotes
    .map((bn, i) => ({
      id: `not-${i}-${bn.midi}`,
      midi: bn.midi,
      name: midiToNoteName(bn.midi),
      time: Number((bn.startBeat * secPerBeat).toFixed(4)),
      duration: Number(Math.max(0.06, bn.durationBeats * secPerBeat * 0.96).toFixed(4)),
      velocity: Number(bn.velocity.toFixed(3)),
      hand: bn.hand,
    }))
    .sort((a, b) => a.time - b.time || a.midi - b.midi);

  assignChordGroups(notes);

  const totalBeats = Math.max(rhBeat, lhBeat);
  const noteEnd = notes.length > 0 ? Math.max(...notes.map((n) => n.time + n.duration)) : 0;
  const duration = Number(Math.max(totalBeats * secPerBeat, noteEnd).toFixed(3));

  return {
    ok: errors.length === 0 && notes.length > 0,
    notes,
    duration,
    bpm,
    errors,
  };
}

function formatBeatDuration(beats: number): string {
  const rounded = Math.round(beats * 100) / 100;
  if (Math.abs(rounded - 1) < 0.02) return '';
  return `/${rounded}`;
}

function serializeHandStream(
  handNotes: NoteEvent[],
  bpm: number,
  beatsPerBar: number,
  prefix: string
): string[] {
  if (handNotes.length === 0) return [];
  const secPerBeat = 60 / bpm;

  // Quantize start times to nearest 0.25 beat and cluster simultaneous notes
  interface StepBucket {
    beat: number;
    durationBeats: number;
    midis: number[];
  }

  const sorted = [...handNotes].sort((a, b) => a.time - b.time || a.midi - b.midi);
  const buckets: StepBucket[] = [];

  for (const n of sorted) {
    const qBeat = Math.round((n.time / secPerBeat) * 4) / 4;
    const qDur = Math.max(0.25, Math.round((n.duration / secPerBeat) * 4) / 4);
    const last = buckets[buckets.length - 1];
    if (last && Math.abs(last.beat - qBeat) < 0.01) {
      if (!last.midis.includes(n.midi)) last.midis.push(n.midi);
      last.durationBeats = Math.max(last.durationBeats, qDur);
    } else {
      buckets.push({ beat: qBeat, durationBeats: qDur, midis: [n.midi] });
    }
  }

  const tokens: string[] = [];
  let cursor = 0;

  for (let i = 0; i < buckets.length; i++) {
    const b = buckets[i];
    const gap = Math.round((b.beat - cursor) * 4) / 4;
    if (gap >= 0.25) {
      tokens.push(`R${formatBeatDuration(gap)}`);
      cursor += gap;
    }

    // Step duration: clamp to distance to next event so timeline stays aligned
    let stepDur = b.durationBeats;
    if (i + 1 < buckets.length) {
      const distToNext = Math.round((buckets[i + 1].beat - b.beat) * 4) / 4;
      if (distToNext >= 0.25 && distToNext < stepDur) {
        stepDur = distToNext;
      }
    }

    const durStr = formatBeatDuration(stepDur);
    if (b.midis.length === 1) {
      tokens.push(`${midiToNoteName(b.midis[0])}${durStr}`);
    } else {
      const chordNames = b.midis.map((m) => midiToNoteName(m)).join(' ');
      tokens.push(`[${chordNames}]${durStr}`);
    }
    cursor = b.beat + stepDur;

    // Insert bar separators roughly every beatsPerBar
    if (Math.abs(cursor % beatsPerBar) < 0.01 && i + 1 < buckets.length) {
      tokens.push('|');
    }
  }

  // Wrap into readable lines (up to 4 bars per line)
  const lines: string[] = [];
  let currentLine: string[] = [];
  let barsInLine = 0;

  for (const t of tokens) {
    if (t === '|') {
      barsInLine += 1;
      if (barsInLine >= 4) {
        lines.push(`${prefix}${currentLine.join(' ')}`);
        currentLine = [];
        barsInLine = 0;
        continue;
      }
    }
    currentLine.push(t);
  }
  if (currentLine.length > 0) {
    lines.push(`${prefix}${currentLine.join(' ')}`);
  }

  return lines;
}

export function songToTextNotation(song: Song): string {
  if (song.notationText && song.notationText.trim().length > 0) {
    return song.notationText;
  }

  const bpm = Math.max(30, Math.min(260, song.bpm || 110));
  const beatsPerBar = song.timeSignature?.[0] ?? 4;
  const rhNotes = song.notes.filter((n) => n.hand !== 'left');
  const lhNotes = song.notes.filter((n) => n.hand === 'left');

  const out: string[] = [`@bpm ${bpm}`];

  if (rhNotes.length > 0 && lhNotes.length > 0) {
    out.push(...serializeHandStream(rhNotes, bpm, beatsPerBar, 'RH: '));
    out.push(...serializeHandStream(lhNotes, bpm, beatsPerBar, 'LH: '));
  } else {
    out.push(...serializeHandStream(song.notes, bpm, beatsPerBar, ''));
  }

  return out.join('\n');
}
