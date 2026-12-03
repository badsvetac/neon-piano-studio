import { Midi } from '@tonejs/midi';
import type { NoteEvent, NoteHand, PedalEvent, Song, SongDifficulty, TempoEvent } from '../types/music';
import { midiToNoteName } from '../utils/keyGeometry';

const MIN_PIANO_MIDI = 21; // A0
const MAX_PIANO_MIDI = 108; // C8
const CHORD_CLUSTER_WINDOW_SEC = 0.045;
const MAX_LEAD_SILENCE_SEC = 0.8;
const NORMALIZED_LEAD_IN_SEC = 0.35;

function clampToPianoRange(midi: number): number {
  let n = Math.round(midi);
  while (n < MIN_PIANO_MIDI) n += 12;
  while (n > MAX_PIANO_MIDI) n -= 12;
  return Math.max(MIN_PIANO_MIDI, Math.min(MAX_PIANO_MIDI, n));
}

function cleanSongTitle(rawName?: string, fileName?: string): string {
  const fromHeader = rawName?.trim();
  if (fromHeader && fromHeader.length > 0 && fromHeader.toLowerCase() !== 'untitled') {
    return fromHeader;
  }
  if (fileName) {
    const stripped = fileName
      .replace(/\.(midi?|smf)$/i, '')
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (stripped.length > 0) return stripped;
  }
  return 'Uploaded MIDI Song';
}

function inferTrackHandHint(trackName: string): NoteHand | null {
  const lower = trackName.toLowerCase();
  if (/\b(left|lh|bass|accompagn|accomp)\b/.test(lower) || lower.includes('left hand')) {
    return 'left';
  }
  if (/\b(right|rh|treble|melody|lead)\b/.test(lower) || lower.includes('right hand')) {
    return 'right';
  }
  return null;
}

function computeDifficulty(notes: NoteEvent[], duration: number): SongDifficulty {
  if (notes.length === 0 || duration <= 0) return 'beginner';
  const notesPerSec = notes.length / Math.max(1, duration);

  // Measure average chord size across clusters
  let maxGroup = 0;
  for (const n of notes) {
    if ((n.chordGroupId ?? 0) > maxGroup) maxGroup = n.chordGroupId ?? 0;
  }
  const avgChordSize = notes.length / Math.max(1, maxGroup + 1);

  let minMidi = 127;
  let maxMidi = 0;
  for (const n of notes) {
    if (n.midi < minMidi) minMidi = n.midi;
    if (n.midi > maxMidi) maxMidi = n.midi;
  }
  const span = maxMidi - minMidi;

  if (notesPerSec >= 6.5 || (notesPerSec >= 4.5 && avgChordSize >= 2.3) || span >= 54) {
    return 'advanced';
  }
  if (notesPerSec >= 3.2 || avgChordSize >= 1.7 || span >= 36) {
    return 'intermediate';
  }
  return 'beginner';
}

export function assignChordGroups(notes: NoteEvent[], windowSec = CHORD_CLUSTER_WINDOW_SEC): void {
  if (notes.length === 0) return;
  let groupId = 0;
  let groupStart = notes[0].time;
  notes[0].chordGroupId = 0;

  for (let i = 1; i < notes.length; i++) {
    if (notes[i].time - groupStart <= windowSec) {
      notes[i].chordGroupId = groupId;
    } else {
      groupId += 1;
      groupStart = notes[i].time;
      notes[i].chordGroupId = groupId;
    }
  }
}

export function parseMidiArrayBuffer(buffer: ArrayBuffer, fileName?: string): Song {
  const midi = new Midi(buffer);

  const tempos: TempoEvent[] = midi.header.tempos
    .filter((t) => Number.isFinite(t.bpm) && t.bpm > 0)
    .map((t) => ({
      time: Math.max(0, t.time ?? 0),
      bpm: Math.round(Math.max(30, Math.min(260, t.bpm))),
    }));

  const primaryBpm = tempos[0]?.bpm ?? 120;
  const rawTs = midi.header.timeSignatures[0]?.timeSignature;
  const timeSignature: [number, number] =
    rawTs && rawTs.length >= 2 && rawTs[0] > 0 && rawTs[1] > 0
      ? [rawTs[0], rawTs[1]]
      : [4, 4];

  const nonEmptyTracks = midi.tracks
    .map((track, index) => ({ track, index }))
    .filter(({ track }) => track.notes.length > 0);

  const pitchedTracks = nonEmptyTracks.filter(
    ({ track }) => track.channel !== 9 && !track.instrument?.percussion
  );
  const selectedTracks = pitchedTracks.length > 0 ? pitchedTracks : nonEmptyTracks;

  // Determine track-level hand assignments if 2+ tracks exist
  const trackHandMap = new Map<number, NoteHand>();
  if (selectedTracks.length >= 2) {
    const trackStats = selectedTracks.map(({ track, index }) => {
      const avgPitch =
        track.notes.reduce((sum, n) => sum + n.midi, 0) / Math.max(1, track.notes.length);
      return {
        index,
        avgPitch,
        hint: inferTrackHandHint(track.name || ''),
      };
    });

    const hasExplicitHints = trackStats.some((s) => s.hint !== null);
    if (hasExplicitHints) {
      for (const s of trackStats) {
        trackHandMap.set(s.index, s.hint ?? (s.avgPitch < 60 ? 'left' : 'right'));
      }
    } else if (selectedTracks.length === 2) {
      const sorted = [...trackStats].sort((a, b) => a.avgPitch - b.avgPitch);
      // Only treat as L/R split if average pitch differs noticeably
      if (sorted[1].avgPitch - sorted[0].avgPitch >= 4) {
        trackHandMap.set(sorted[0].index, 'left');
        trackHandMap.set(sorted[1].index, 'right');
      }
    } else {
      for (const s of trackStats) {
        if (s.avgPitch < 56) trackHandMap.set(s.index, 'left');
        else if (s.avgPitch > 63) trackHandMap.set(s.index, 'right');
      }
    }
  }

  interface RawNote {
    midi: number;
    time: number;
    duration: number;
    velocity: number;
    trackIndex: number;
    channel: number;
    presetHand?: NoteHand;
  }

  const rawNotes: RawNote[] = [];
  const rawPedals: PedalEvent[] = [];

  for (const { track, index } of selectedTracks) {
    const presetHand = trackHandMap.get(index);
    for (const n of track.notes) {
      if (!Number.isFinite(n.time) || !Number.isFinite(n.midi)) continue;
      rawNotes.push({
        midi: clampToPianoRange(n.midi),
        time: Math.max(0, n.time),
        duration: Math.max(0.06, Number.isFinite(n.duration) ? n.duration : 0.25),
        velocity: Math.max(0.15, Math.min(1, Number.isFinite(n.velocity) ? n.velocity : 0.75)),
        trackIndex: index,
        channel: track.channel,
        presetHand,
      });
    }

    const sustainEvents = track.controlChanges[64];
    if (sustainEvents && sustainEvents.length > 0) {
      for (const cc of sustainEvents) {
        if (!Number.isFinite(cc.time)) continue;
        rawPedals.push({
          time: Math.max(0, cc.time),
          value: Math.max(0, Math.min(1, cc.value)),
        });
      }
    }
  }

  rawNotes.sort((a, b) => a.time - b.time || a.midi - b.midi);

  // Trim excessive leading silence (> 0.8s)
  let timeOffset = 0;
  if (rawNotes.length > 0 && rawNotes[0].time > MAX_LEAD_SILENCE_SEC) {
    timeOffset = rawNotes[0].time - NORMALIZED_LEAD_IN_SEC;
  }

  // Build final notes with phrase-smoothed pitch split when hand wasn't determined by track
  let prevHand: NoteHand = 'right';
  let prevTime = -10;
  const notes: NoteEvent[] = rawNotes.map((rn, idx) => {
    const normTime = Math.max(0, rn.time - timeOffset);
    let hand: NoteHand;
    if (rn.presetHand) {
      hand = rn.presetHand;
    } else if (rn.midi < 57) {
      hand = 'left';
    } else if (rn.midi >= 62) {
      hand = 'right';
    } else {
      // Hysteresis zone (A3..C#4) follows nearby phrase direction to avoid jitter
      hand = normTime - prevTime < 0.35 ? prevHand : rn.midi < 60 ? 'left' : 'right';
    }
    prevHand = hand;
    prevTime = normTime;

    return {
      id: `midi-${idx}-${rn.midi}`,
      midi: rn.midi,
      name: midiToNoteName(rn.midi),
      time: Number(normTime.toFixed(4)),
      duration: Number(rn.duration.toFixed(4)),
      velocity: Number(rn.velocity.toFixed(3)),
      hand,
      trackIndex: rn.trackIndex,
      channel: rn.channel,
    };
  });

  assignChordGroups(notes);

  const pedals: PedalEvent[] = rawPedals
    .map((p) => ({
      time: Number(Math.max(0, p.time - timeOffset).toFixed(4)),
      value: p.value,
    }))
    .sort((a, b) => a.time - b.time);

  const duration =
    notes.length > 0
      ? Number(
          Math.max(...notes.map((n) => n.time + n.duration), 0.5).toFixed(3)
        )
      : 0;

  const title = cleanSongTitle(midi.header.name, fileName);
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);

  return {
    id: `midi-${slug || 'song'}-${Date.now().toString(36)}`,
    title,
    artist: 'MIDI Import',
    bpm: primaryBpm,
    duration,
    difficulty: computeDifficulty(notes, duration),
    source: 'midi-upload',
    tags: ['midi'],
    timeSignature,
    notes,
    pedals: pedals.length > 0 ? pedals : undefined,
    tempos: tempos.length > 0 ? tempos : [{ time: 0, bpm: primaryBpm }],
  };
}

export function exportSongToMidi(song: Song): Uint8Array {
  const midi = new Midi();
  midi.header.name = song.title || 'Piyano Studio Song';
  midi.header.setTempo(Math.max(30, Math.min(260, song.bpm || 120)));

  if (song.timeSignature && song.timeSignature.length === 2) {
    midi.header.timeSignatures.push({
      ticks: 0,
      timeSignature: [song.timeSignature[0], song.timeSignature[1]],
    });
  }

  const rightNotes = song.notes.filter((n) => n.hand !== 'left');
  const leftNotes = song.notes.filter((n) => n.hand === 'left');

  const rhTrack = midi.addTrack();
  rhTrack.name = 'Right Hand';
  rhTrack.channel = 0;
  rhTrack.instrument.number = 0; // Acoustic Grand Piano

  for (const note of rightNotes) {
    rhTrack.addNote({
      midi: clampToPianoRange(note.midi),
      time: Math.max(0, note.time),
      duration: Math.max(0.05, note.duration),
      velocity: Math.max(0.05, Math.min(1, note.velocity)),
    });
  }

  if (song.pedals && song.pedals.length > 0) {
    for (const pedal of song.pedals) {
      rhTrack.addCC({
        number: 64,
        time: Math.max(0, pedal.time),
        value: Math.max(0, Math.min(1, pedal.value)),
      });
    }
  }

  if (leftNotes.length > 0) {
    const lhTrack = midi.addTrack();
    lhTrack.name = 'Left Hand';
    lhTrack.channel = 1;
    lhTrack.instrument.number = 0;

    for (const note of leftNotes) {
      lhTrack.addNote({
        midi: clampToPianoRange(note.midi),
        time: Math.max(0, note.time),
        duration: Math.max(0.05, note.duration),
        velocity: Math.max(0.05, Math.min(1, note.velocity)),
      });
    }
  }

  return midi.toArray();
}
