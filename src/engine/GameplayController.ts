import type { AudioEngineAPI } from '../types/audio';
import {
  DEFAULT_EASY_SETTINGS,
  INITIAL_GAMEPLAY_STATS,
  type EasySettings,
  type GameplayControllerAPI,
  type GameplayStats,
  type HitFeedback,
  type HitQuality,
  type PlayMode,
  type UserInputSource,
} from '../types/gameplay';
import type { NoteEvent, Song } from '../types/music';
import {
  emitParticleBurst,
  realtimeBus,
  resetRealtimeBusForSong,
  usePianoStore,
} from '../store/usePianoStore';
import { midiToNoteName } from '../utils/keyGeometry';

interface ChordCluster {
  index: number;
  time: number;
  notes: NoteEvent[];
  resolved: boolean;
  hitNoteIds: Set<string>;
}

interface ScheduledRelease {
  midi: number;
  voiceId: string;
  releaseAtSongTime: number;
  source: 'song' | 'magic';
}

interface ActiveMagicHold {
  notes: Array<{ midi: number; voiceId: string }>;
  releaseTimer?: ReturnType<typeof setTimeout>;
}

const CLUSTER_WINDOW_SEC = 0.048;

export class GameplayController implements GameplayControllerAPI {
  private audio: AudioEngineAPI;
  private song: Song | null = null;
  private clusters: ChordCluster[] = [];

  private mode: PlayMode = 'watch';
  private easySettings: EasySettings = { ...DEFAULT_EASY_SETTINGS };
  private tempoScale = 1.0;
  private loopEnabled = false;
  private loopStart = 0;
  private loopEnd = 0;

  private isPlaying = false;
  private isWaitingForUser = false;
  private currentTime = 0;
  private lastTickMs = 0;
  private rafId: number | null = null;
  private disposed = false;

  // Watch & auto-accompaniment scheduling pointers
  private nextWatchNoteIdx = 0;
  private nextPedalIdx = 0;
  private scheduledReleases: ScheduledRelease[] = [];
  private autoPlayedClusterIndices = new Set<number>();

  // Easy & Full-Easy progression
  private nextClusterIdx = 0;
  private stats: GameplayStats = { ...INITIAL_GAMEPLAY_STATS };
  private feedbackSeq = 0;

  // Maps held input keys (`source:midi` or `magic:keyId`) -> actual sounding MIDI voices
  private userHeldVoices = new Map<string, Array<{ midi: number; voiceId: string }>>();
  private magicHeldVoices = new Map<string, ActiveMagicHold>();
  private voiceSeq = 0;

  constructor(audioEngine: AudioEngineAPI) {
    this.audio = audioEngine;
    const storeState = usePianoStore.getState();
    this.mode = storeState.playMode;
    this.easySettings = { ...storeState.easySettings };
    this.tempoScale = storeState.fx.tempoScale;
    this.loopEnabled = storeState.loopEnabled;
    this.startLoop();
  }

  private startLoop(): void {
    if (this.disposed || typeof requestAnimationFrame === 'undefined') return;
    if (this.rafId !== null) return;

    const frame = (now: number) => {
      if (this.disposed) return;
      this.tick(now);
      this.rafId = requestAnimationFrame(frame);
    };
    this.rafId = requestAnimationFrame(frame);
  }

  private stopLoop(): void {
    if (this.rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private nextVoiceId(prefix: string): string {
    this.voiceSeq += 1;
    return `${prefix}-${this.voiceSeq}`;
  }

  private buildClusters(song: Song): ChordCluster[] {
    const clusters: ChordCluster[] = [];
    for (const note of song.notes) {
      const prev = clusters[clusters.length - 1];
      if (prev && note.time - prev.time <= CLUSTER_WINDOW_SEC) {
        prev.notes.push(note);
      } else {
        clusters.push({
          index: clusters.length,
          time: note.time,
          notes: [note],
          resolved: false,
          hitNoteIds: new Set(),
        });
      }
    }
    // Sort notes within each cluster ascending by pitch (highest = melody)
    for (const c of clusters) {
      c.notes.sort((a, b) => a.midi - b.midi);
    }
    return clusters;
  }

  private getClusterTargetNotes(cluster: ChordCluster): NoteEvent[] {
    if (this.mode === 'full-easy') {
      return cluster.notes;
    }
    if (this.mode !== 'easy') {
      return cluster.notes;
    }

    let targets = cluster.notes;
    if (this.easySettings.rightHandOnly) {
      const rh = cluster.notes.filter((n) => n.hand === 'right');
      // If a cluster has only left-hand notes, those are auto-played (no user target required)
      if (rh.length === 0) return [];
      targets = rh;
    }

    if (this.easySettings.simplifyChords && targets.length > 1) {
      // Highest melody note represents the chord (playing any note in the cluster also passes)
      return [targets[targets.length - 1]];
    }

    return targets;
  }

  private getClusterAutoNotes(cluster: ChordCluster): NoteEvent[] {
    if (this.mode !== 'easy') return [];
    const targetIds = new Set(this.getClusterTargetNotes(cluster).map((n) => n.id));
    if (this.easySettings.rightHandOnly) {
      return cluster.notes.filter((n) => n.hand === 'left' && !targetIds.has(n.id));
    }
    return [];
  }

  private syncExpectedNotes(): void {
    realtimeBus.expectedNotes.clear();
    if (!this.song) return;
    if (this.mode !== 'easy' && this.mode !== 'full-easy') return;

    const cluster = this.findNextUnresolvedCluster();
    if (!cluster) return;

    if (this.mode === 'full-easy') {
      for (const n of cluster.notes) {
        realtimeBus.expectedNotes.add(n.midi);
      }
      return;
    }

    // In Easy mode, highlight required notes of the upcoming cluster
    const targets = this.getClusterTargetNotes(cluster);
    for (const n of targets) {
      if (!cluster.hitNoteIds.has(n.id)) {
        realtimeBus.expectedNotes.add(n.midi);
      }
    }
  }

  private findNextUnresolvedCluster(): ChordCluster | null {
    while (this.nextClusterIdx < this.clusters.length) {
      const c = this.clusters[this.nextClusterIdx];
      if (c.resolved) {
        this.nextClusterIdx += 1;
        continue;
      }
      // In Easy mode with rightHandOnly, clusters that have no RH target auto-resolve when reached
      if (this.mode === 'easy' && this.getClusterTargetNotes(c).length === 0) {
        if (this.currentTime >= c.time) {
          this.triggerAutoNotesForCluster(c);
          c.resolved = true;
          this.nextClusterIdx += 1;
          continue;
        }
        // Look ahead past auto-only clusters for the next user target cluster
        for (let j = this.nextClusterIdx + 1; j < this.clusters.length; j++) {
          if (!this.clusters[j].resolved && this.getClusterTargetNotes(this.clusters[j]).length > 0) {
            return this.clusters[j];
          }
        }
        return null;
      }
      return c;
    }
    return null;
  }

  private resetStatsInternal(): void {
    const totalNotes = this.song ? this.song.notes.length : 0;
    this.stats = { ...INITIAL_GAMEPLAY_STATS, totalNotes };
    usePianoStore.getState().setStats({ ...this.stats });
    usePianoStore.getState().setLastHitFeedback(null);
  }

  private commitStats(feedback?: HitFeedback): void {
    const judged =
      this.stats.perfectCount +
      this.stats.goodCount +
      this.stats.forgivenCount +
      this.stats.missCount;

    if (judged > 0) {
      const weighted =
        this.stats.perfectCount * 1.0 +
        this.stats.goodCount * 0.9 +
        this.stats.forgivenCount * 0.85;
      this.stats.accuracy = Math.round((weighted / judged) * 100);
    } else {
      this.stats.accuracy = 100;
    }

    const store = usePianoStore.getState();
    store.setStats({ ...this.stats });
    if (feedback) {
      store.setLastHitFeedback(feedback);
    }
  }

  private recordFeedback(
    midi: number,
    quality: HitQuality,
    deltaMs: number,
    magicMapped = false
  ): HitFeedback {
    this.feedbackSeq += 1;
    const fb: HitFeedback = {
      id: this.feedbackSeq,
      midi,
      noteName: midiToNoteName(midi),
      quality,
      deltaMs: Math.round(deltaMs),
      timestamp: performance.now(),
      magicMapped,
    };

    if (quality === 'miss') {
      this.stats.missCount += 1;
      this.stats.streak = 0;
    } else {
      this.stats.streak += 1;
      if (this.stats.streak > this.stats.maxStreak) {
        this.stats.maxStreak = this.stats.streak;
      }
      if (quality === 'perfect') {
        this.stats.perfectCount += 1;
        this.stats.score += 100 + Math.min(200, this.stats.streak * 10);
      } else if (quality === 'good') {
        this.stats.goodCount += 1;
        this.stats.score += 75 + Math.min(150, this.stats.streak * 6);
      } else {
        this.stats.forgivenCount += 1;
        this.stats.score += 60 + Math.min(100, this.stats.streak * 5);
      }
    }

    this.commitStats(fb);
    return fb;
  }

  private setWaiting(waiting: boolean): void {
    if (this.isWaitingForUser === waiting) return;
    this.isWaitingForUser = waiting;
    realtimeBus.isWaitingForUser = waiting;
    usePianoStore.getState().setIsWaitingForUser(waiting);
  }

  private setPlayingState(playing: boolean): void {
    if (this.isPlaying === playing) return;
    this.isPlaying = playing;
    realtimeBus.isPlaying = playing;
    usePianoStore.getState().setIsPlaying(playing);
  }

  private releaseAllScheduledSongNotes(): void {
    for (const rel of this.scheduledReleases) {
      this.audio.noteOff(rel.midi, rel.voiceId);
      const active = realtimeBus.activeKeys.get(rel.midi);
      if (active && (active.source === 'song' || active.source === 'magic')) {
        realtimeBus.activeKeys.delete(rel.midi);
      }
    }
    this.scheduledReleases.length = 0;
  }

  private releaseAllMagicHolds(): void {
    for (const hold of this.magicHeldVoices.values()) {
      if (hold.releaseTimer) clearTimeout(hold.releaseTimer);
      for (const v of hold.notes) {
        this.audio.noteOff(v.midi, v.voiceId);
        const active = realtimeBus.activeKeys.get(v.midi);
        if (active && active.source === 'magic') {
          realtimeBus.activeKeys.delete(v.midi);
        }
      }
    }
    this.magicHeldVoices.clear();
  }

  public loadSong(song: Song | null): void {
    this.releaseAllScheduledSongNotes();
    this.releaseAllMagicHolds();
    this.audio.stopAllNotes();
    this.audio.setSustainPedal(false);
    usePianoStore.getState().setSustainDown(false);

    this.song = song;
    this.clusters = song ? this.buildClusters(song) : [];
    this.currentTime = 0;
    this.nextWatchNoteIdx = 0;
    this.nextPedalIdx = 0;
    this.nextClusterIdx = 0;
    this.autoPlayedClusterIndices.clear();
    this.loopStart = 0;
    this.loopEnd = song?.duration ?? 0;

    resetRealtimeBusForSong(song?.duration ?? 0);
    this.setPlayingState(false);
    this.setWaiting(false);
    this.resetStatsInternal();
    this.syncExpectedNotes();
  }

  public getSong(): Song | null {
    return this.song;
  }

  public play(): void {
    void this.audio.ensureStarted();
    if (!this.song || this.mode === 'free') return;

    if (this.currentTime >= Math.max(0.1, this.song.duration - 0.05)) {
      this.seek(0);
    }

    this.lastTickMs = performance.now();
    this.setPlayingState(true);
    this.syncExpectedNotes();
  }

  public pause(): void {
    this.setPlayingState(false);
    this.setWaiting(false);
    this.releaseAllScheduledSongNotes();
    this.audio.setSustainPedal(false);
    usePianoStore.getState().setSustainDown(false);
  }

  public togglePlay(): void {
    if (this.isPlaying) {
      this.pause();
    } else {
      this.play();
    }
  }

  public restart(): void {
    const shouldResume = this.isPlaying;
    this.seek(0);
    if (shouldResume) {
      this.play();
    }
  }

  public seek(timeSec: number): void {
    this.releaseAllScheduledSongNotes();
    this.releaseAllMagicHolds();
    this.audio.stopAllNotes();
    this.audio.setSustainPedal(false);
    usePianoStore.getState().setSustainDown(false);

    const duration = this.song?.duration ?? 0;
    const clamped = Math.max(0, Math.min(duration, timeSec));
    this.currentTime = clamped;
    realtimeBus.currentTime = clamped;
    realtimeBus.activeKeys.clear();
    realtimeBus.hitNoteIds.clear();
    realtimeBus.missedNoteIds.clear();
    this.autoPlayedClusterIndices.clear();
    this.setWaiting(false);

    if (this.song) {
      // Position watch pointer
      this.nextWatchNoteIdx = this.song.notes.findIndex((n) => n.time >= clamped - 0.005);
      if (this.nextWatchNoteIdx < 0) this.nextWatchNoteIdx = this.song.notes.length;

      // Position pedal pointer
      const pedals = this.song.pedals ?? [];
      this.nextPedalIdx = pedals.findIndex((p) => p.time >= clamped);
      if (this.nextPedalIdx < 0) this.nextPedalIdx = pedals.length;

      // Reset clusters cleanly around seek position
      this.nextClusterIdx = this.clusters.length;
      for (let i = 0; i < this.clusters.length; i++) {
        const c = this.clusters[i];
        c.hitNoteIds.clear();
        if (c.time < clamped - 0.02) {
          c.resolved = true;
        } else {
          c.resolved = false;
          if (i < this.nextClusterIdx) this.nextClusterIdx = i;
        }
      }
    }

    if (clamped <= 0.02) {
      this.resetStatsInternal();
    }

    this.lastTickMs = performance.now();
    this.syncExpectedNotes();
  }

  public setMode(mode: PlayMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    this.releaseAllScheduledSongNotes();
    this.releaseAllMagicHolds();
    this.setWaiting(false);

    if (mode === 'free') {
      this.setPlayingState(false);
      realtimeBus.expectedNotes.clear();
      return;
    }

    // Re-sync pointers cleanly at currentTime for the newly chosen mode
    const wasPlaying = this.isPlaying;
    this.seek(this.currentTime);
    if (wasPlaying) {
      this.play();
    } else {
      this.syncExpectedNotes();
    }
  }

  public setEasySettings(partial: Partial<EasySettings>): void {
    this.easySettings = { ...this.easySettings, ...partial };
    if (!this.easySettings.waitMode && this.mode === 'easy') {
      this.setWaiting(false);
    }
    this.syncExpectedNotes();
  }

  public setTempoScale(scale: number): void {
    this.tempoScale = Math.max(0.5, Math.min(1.5, scale));
    realtimeBus.tempoScale = this.tempoScale;
  }

  public setLoop(enabled: boolean, startSec?: number, endSec?: number): void {
    this.loopEnabled = enabled;
    if (startSec !== undefined) this.loopStart = Math.max(0, startSec);
    if (endSec !== undefined) this.loopEnd = Math.max(this.loopStart, endSec);
  }

  public handleSustainPedal(down: boolean): void {
    this.audio.setSustainPedal(down);
    usePianoStore.getState().setSustainDown(down);
  }

  private playSongNote(note: NoteEvent, velocityScale = 1, source: 'song' | 'magic' = 'song'): void {
    const voiceId = this.nextVoiceId(source);
    const vel = Math.max(0.1, Math.min(1, note.velocity * velocityScale));
    this.audio.noteOn(note.midi, vel, voiceId);

    realtimeBus.activeKeys.set(note.midi, {
      midi: note.midi,
      velocity: vel,
      source,
      hand: note.hand,
      pressedAt: performance.now(),
    });

    realtimeBus.hitNoteIds.add(note.id);
    emitParticleBurst({
      midi: note.midi,
      velocity: vel,
      hand: note.hand,
      quality: source === 'magic' ? 'perfect' : undefined,
    });

    this.scheduledReleases.push({
      midi: note.midi,
      voiceId,
      releaseAtSongTime: note.time + Math.max(0.08, note.duration),
      source,
    });
  }

  private triggerAutoNotesForCluster(cluster: ChordCluster): void {
    if (this.autoPlayedClusterIndices.has(cluster.index)) return;
    this.autoPlayedClusterIndices.add(cluster.index);
    const autoNotes = this.getClusterAutoNotes(cluster);
    for (const n of autoNotes) {
      this.playSongNote(n, 0.85, 'song');
    }
  }

  private applyPedalsUpTo(songTime: number): void {
    const pedals = this.song?.pedals;
    if (!pedals) return;
    while (this.nextPedalIdx < pedals.length && pedals[this.nextPedalIdx].time <= songTime) {
      const ev = pedals[this.nextPedalIdx];
      const down = ev.value >= 0.5;
      this.audio.setSustainPedal(down);
      usePianoStore.getState().setSustainDown(down);
      this.nextPedalIdx += 1;
    }
  }

  /**
   * Dedicated Full-Easy / Magic Piano trigger for ANY PC keyboard key or unmapped key ID.
   * Plays the true musical chord at the next unresolved cluster, lights true keys,
   * emits 'perfect' bursts, and smoothly advances the waterfall!
   */
  public handleMagicKeyPress(keyId: string, velocity = 0.85): number[] {
    void this.audio.ensureStarted();
    if (!this.song || this.clusters.length === 0) return [];

    // Release any previous hold mapped to this exact keyId
    if (this.magicHeldVoices.has(keyId)) {
      this.handleMagicKeyRelease(keyId);
    }

    // Wrap cleanly to start if song already completed
    let cluster = this.findNextUnresolvedCluster();
    if (!cluster) {
      this.seek(0);
      cluster = this.findNextUnresolvedCluster();
      if (!cluster) return [];
    }

    // Engage playback flow smoothly on first tap
    if (!this.isPlaying) {
      this.lastTickMs = performance.now();
      this.setPlayingState(true);
    }

    // Advance song time to the chord's time so the falling waterfall glides in rhythm with user taps
    this.currentTime = cluster.time;
    realtimeBus.currentTime = this.currentTime;
    this.applyPedalsUpTo(this.currentTime);
    this.setWaiting(false);

    const triggeredVoices: Array<{ midi: number; voiceId: string }> = [];
    const triggeredMidis: number[] = [];

    for (const note of cluster.notes) {
      const voiceId = this.nextVoiceId('magic');
      const blendedVel = Math.max(0.2, Math.min(1, note.velocity * 0.72 + velocity * 0.28));
      this.audio.noteOn(note.midi, blendedVel, voiceId);

      realtimeBus.activeKeys.set(note.midi, {
        midi: note.midi,
        velocity: blendedVel,
        source: 'magic',
        hand: note.hand,
        pressedAt: performance.now(),
      });

      realtimeBus.hitNoteIds.add(note.id);
      cluster.hitNoteIds.add(note.id);

      emitParticleBurst({
        midi: note.midi,
        velocity: blendedVel,
        hand: note.hand,
        quality: 'perfect',
      });

      triggeredVoices.push({ midi: note.midi, voiceId });
      triggeredMidis.push(note.midi);
    }

    cluster.resolved = true;
    this.nextClusterIdx = cluster.index + 1;
    this.stats.completedNotes = Math.min(
      this.stats.totalNotes,
      this.stats.completedNotes + cluster.notes.length
    );

    const leadNote = cluster.notes[cluster.notes.length - 1];
    this.recordFeedback(leadNote.midi, 'perfect', 0, true);

    // Safety auto-release timer in case keyup is missed (e.g. window blur / touch cancel)
    const maxNoteDur = Math.max(...cluster.notes.map((n) => n.duration), 0.35);
    const safetyMs = Math.min(6000, Math.max(1200, (maxNoteDur / this.tempoScale) * 1800));
    const releaseTimer = setTimeout(() => {
      this.handleMagicKeyRelease(keyId);
    }, safetyMs);

    this.magicHeldVoices.set(keyId, {
      notes: triggeredVoices,
      releaseTimer,
    });

    this.syncExpectedNotes();

    // If that was the very last cluster, pause nicely at end (or loop on next tap)
    if (!this.findNextUnresolvedCluster() && !this.loopEnabled) {
      // Allow the final notes to ring out briefly
      this.setWaiting(false);
    }

    return triggeredMidis;
  }

  public handleMagicKeyRelease(keyId: string): void {
    const hold = this.magicHeldVoices.get(keyId);
    if (!hold) return;
    if (hold.releaseTimer) clearTimeout(hold.releaseTimer);
    this.magicHeldVoices.delete(keyId);

    for (const v of hold.notes) {
      this.audio.noteOff(v.midi, v.voiceId);
      const active = realtimeBus.activeKeys.get(v.midi);
      if (active && active.source === 'magic') {
        realtimeBus.activeKeys.delete(v.midi);
      }
    }
  }

  public handleUserNoteOn(midi: number, velocity = 0.85, source: UserInputSource): number[] {
    void this.audio.ensureStarted();
    const clampedVel = Math.max(0.08, Math.min(1, velocity));
    const holdKey = `${source}:${midi}`;

    // Full-Easy (Any Key / Magic Piano): ANY pressed key plays the next true song chord!
    if (this.mode === 'full-easy' && this.song && this.clusters.length > 0) {
      return this.handleMagicKeyPress(holdKey, clampedVel);
    }

    // Easy Mode: check target cluster with generous timing & optional mistake forgiveness
    if (this.mode === 'easy' && this.song && this.clusters.length > 0) {
      return this.handleEasyModeNoteOn(midi, clampedVel, source, holdKey);
    }

    // Free & Watch mode: live direct playing
    const voiceId = this.nextVoiceId(source);
    this.audio.noteOn(midi, clampedVel, voiceId);

    const hand = midi < 60 ? 'left' : 'right';
    realtimeBus.activeKeys.set(midi, {
      midi,
      velocity: clampedVel,
      source,
      hand,
      pressedAt: performance.now(),
    });
    emitParticleBurst({
      midi,
      velocity: clampedVel,
      hand,
    });

    const existing = this.userHeldVoices.get(holdKey) ?? [];
    existing.push({ midi, voiceId });
    this.userHeldVoices.set(holdKey, existing);
    return [midi];
  }

  private handleEasyModeNoteOn(
    midi: number,
    velocity: number,
    source: UserInputSource,
    holdKey: string
  ): number[] {
    const cluster = this.findNextUnresolvedCluster();
    const tolSec = Math.max(0.12, this.easySettings.timingToleranceMs / 1000);
    // Allow slightly more anticipation when waiting or approaching
    const effectiveWindow = this.isWaitingForUser ? Math.max(tolSec, 1.5) : tolSec * 1.15;

    if (cluster && Math.abs(cluster.time - this.currentTime) <= effectiveWindow) {
      const targets = this.getClusterTargetNotes(cluster);
      const remainingTargets = targets.filter((n) => !cluster.hitNoteIds.has(n.id));
      const allRemainingInCluster = cluster.notes.filter((n) => !cluster.hitNoteIds.has(n.id));

      // Priority 1: Exact pitch match against remaining target (or any note in cluster if simplified)
      let matchedNote: NoteEvent | undefined = remainingTargets.find((n) => n.midi === midi);
      if (!matchedNote && this.easySettings.simplifyChords) {
        matchedNote = allRemainingInCluster.find((n) => n.midi === midi);
      }

      let quality: HitQuality | null = null;
      const deltaMs = (this.currentTime - cluster.time) * 1000;

      if (matchedNote) {
        quality =
          this.isWaitingForUser || Math.abs(deltaMs) <= this.easySettings.timingToleranceMs * 0.45
            ? 'perfect'
            : 'good';
      } else if (this.easySettings.forgiveAdjacentSemitones && remainingTargets.length > 0) {
        // Priority 2: Adjacent semitone (±1) OR same pitch class in any octave
        matchedNote =
          remainingTargets.find((n) => Math.abs(n.midi - midi) <= 1) ??
          remainingTargets.find((n) => ((n.midi - midi) % 12 + 12) % 12 === 0);
        if (matchedNote) {
          quality = 'forgiven';
        }
      }

      if (matchedNote && quality) {
        // Auto-start playback if user tapped the first waiting note while paused at 0
        if (!this.isPlaying) {
          this.lastTickMs = performance.now();
          this.setPlayingState(true);
        }

        const triggeredVoices: Array<{ midi: number; voiceId: string }> = [];
        const triggeredMidis: number[] = [];

        // If simplifyChords is active, completing any note completes the whole cluster nicely
        const notesToPlay = this.easySettings.simplifyChords
          ? allRemainingInCluster
          : [matchedNote];

        for (const n of notesToPlay) {
          const voiceId = this.nextVoiceId(source);
          const isPrimary = n.id === matchedNote.id;
          const vel = isPrimary
            ? Math.max(0.2, Math.min(1, n.velocity * 0.6 + velocity * 0.4))
            : Math.max(0.18, Math.min(0.85, n.velocity * 0.8));

          this.audio.noteOn(n.midi, vel, voiceId);
          realtimeBus.activeKeys.set(n.midi, {
            midi: n.midi,
            velocity: vel,
            source,
            hand: n.hand,
            pressedAt: performance.now(),
          });
          realtimeBus.hitNoteIds.add(n.id);
          cluster.hitNoteIds.add(n.id);

          emitParticleBurst({
            midi: n.midi,
            velocity: vel,
            hand: n.hand,
            quality,
          });

          triggeredVoices.push({ midi: n.midi, voiceId });
          triggeredMidis.push(n.midi);
        }

        // Also play any left-hand accompaniment in rightHandOnly mode
        this.triggerAutoNotesForCluster(cluster);

        // Check if all required target notes in this cluster are now satisfied
        const stillNeeded = this.getClusterTargetNotes(cluster).filter(
          (n) => !cluster.hitNoteIds.has(n.id)
        );
        if (stillNeeded.length === 0 || this.easySettings.simplifyChords) {
          cluster.resolved = true;
          this.nextClusterIdx = Math.max(this.nextClusterIdx, cluster.index + 1);
          this.setWaiting(false);
        }

        this.stats.completedNotes = Math.min(
          this.stats.totalNotes,
          this.stats.completedNotes + notesToPlay.length
        );
        this.recordFeedback(matchedNote.midi, quality, deltaMs, false);

        const existing = this.userHeldVoices.get(holdKey) ?? [];
        existing.push(...triggeredVoices);
        this.userHeldVoices.set(holdKey, existing);

        this.syncExpectedNotes();
        return triggeredMidis;
      }
    }

    // Non-matching key: play gently so piano feels responsive, without harsh streak break in waitMode
    const voiceId = this.nextVoiceId(source);
    const softVel = Math.min(0.55, velocity * 0.7);
    this.audio.noteOn(midi, softVel, voiceId);
    const hand = midi < 60 ? 'left' : 'right';
    realtimeBus.activeKeys.set(midi, {
      midi,
      velocity: softVel,
      source,
      hand,
      pressedAt: performance.now(),
    });

    if (!this.easySettings.waitMode && this.isPlaying) {
      this.recordFeedback(midi, 'miss', 0, false);
    }

    const existing = this.userHeldVoices.get(holdKey) ?? [];
    existing.push({ midi, voiceId });
    this.userHeldVoices.set(holdKey, existing);
    return [midi];
  }

  public handleUserNoteOff(midi: number, source: UserInputSource): void {
    const holdKey = `${source}:${midi}`;

    if (this.magicHeldVoices.has(holdKey)) {
      this.handleMagicKeyRelease(holdKey);
      return;
    }

    const voices = this.userHeldVoices.get(holdKey);
    if (!voices || voices.length === 0) {
      // Fallback release for safety
      this.audio.noteOff(midi);
      const active = realtimeBus.activeKeys.get(midi);
      if (active && active.source === source) {
        realtimeBus.activeKeys.delete(midi);
      }
      return;
    }

    this.userHeldVoices.delete(holdKey);
    for (const v of voices) {
      this.audio.noteOff(v.midi, v.voiceId);
      const active = realtimeBus.activeKeys.get(v.midi);
      if (active && active.source === source) {
        realtimeBus.activeKeys.delete(v.midi);
      }
    }
  }

  public tick(nowMs: number): void {
    if (this.disposed) return;

    // Guard idempotency if called both internally and externally in the same frame
    if (this.lastTickMs === 0) {
      this.lastTickMs = nowMs;
      return;
    }
    const rawDtSec = (nowMs - this.lastTickMs) / 1000;
    if (rawDtSec <= 0) return;
    this.lastTickMs = nowMs;

    // Clamp dt to 50ms so background-tab resumes never dump notes
    const dtSec = Math.min(0.05, rawDtSec);
    realtimeBus.frameCount += 1;

    // Keep tempoScale synced cleanly with live FX state
    const storeFxTempo = usePianoStore.getState().fx.tempoScale;
    if (storeFxTempo !== this.tempoScale) {
      this.tempoScale = storeFxTempo;
      realtimeBus.tempoScale = storeFxTempo;
    }

    if (!this.song || !this.isPlaying || this.mode === 'free') {
      return;
    }

    const songDelta = dtSec * this.tempoScale;

    if (this.mode === 'watch') {
      this.tickWatchMode(songDelta);
    } else if (this.mode === 'easy') {
      this.tickEasyMode(songDelta);
    } else if (this.mode === 'full-easy') {
      this.tickFullEasyMode(songDelta);
    }

    // Release expired scheduled song notes
    for (let i = this.scheduledReleases.length - 1; i >= 0; i--) {
      if (this.scheduledReleases[i].releaseAtSongTime <= this.currentTime) {
        const rel = this.scheduledReleases[i];
        this.audio.noteOff(rel.midi, rel.voiceId);
        const active = realtimeBus.activeKeys.get(rel.midi);
        if (active && active.source === rel.source) {
          realtimeBus.activeKeys.delete(rel.midi);
        }
        this.scheduledReleases.splice(i, 1);
      }
    }

    // Handle song end / looping
    const effectiveEnd =
      this.loopEnabled && this.loopEnd > this.loopStart
        ? this.loopEnd
        : this.song.duration;

    if (this.currentTime >= effectiveEnd && !this.isWaitingForUser) {
      if (this.loopEnabled) {
        this.seek(this.loopStart);
        this.setPlayingState(true);
      } else {
        this.currentTime = effectiveEnd;
        realtimeBus.currentTime = effectiveEnd;
        this.pause();
      }
    }
  }

  private tickWatchMode(songDelta: number): void {
    if (!this.song) return;
    this.currentTime += songDelta;
    realtimeBus.currentTime = this.currentTime;

    this.applyPedalsUpTo(this.currentTime);

    const notes = this.song.notes;
    while (
      this.nextWatchNoteIdx < notes.length &&
      notes[this.nextWatchNoteIdx].time <= this.currentTime
    ) {
      this.playSongNote(notes[this.nextWatchNoteIdx], 1.0, 'song');
      this.nextWatchNoteIdx += 1;
    }
  }

  private tickEasyMode(songDelta: number): void {
    if (!this.song) return;

    const nextCluster = this.findNextUnresolvedCluster();

    // Auto-play any earlier left-hand-only clusters when rightHandOnly is active
    if (this.easySettings.rightHandOnly) {
      for (let i = this.nextClusterIdx; i < this.clusters.length; i++) {
        const c = this.clusters[i];
        if (c.time > this.currentTime + songDelta) break;
        if (!c.resolved && this.getClusterTargetNotes(c).length === 0) {
          this.triggerAutoNotesForCluster(c);
          c.resolved = true;
        }
      }
    }

    if (nextCluster) {
      if (this.easySettings.waitMode) {
        const candidateTime = this.currentTime + songDelta;
        if (candidateTime >= nextCluster.time) {
          // Pause gracefully right at the hit line waiting for the user to play!
          this.currentTime = nextCluster.time;
          realtimeBus.currentTime = this.currentTime;
          this.applyPedalsUpTo(this.currentTime);
          this.setWaiting(true);
          this.syncExpectedNotes();
          return;
        }
      } else {
        // Non-wait Easy Mode: advance clock and mark missed clusters only past generous window
        const tolSec = Math.max(0.15, this.easySettings.timingToleranceMs / 1000);
        if (this.currentTime > nextCluster.time + tolSec) {
          const targets = this.getClusterTargetNotes(nextCluster);
          for (const n of targets) {
            if (!nextCluster.hitNoteIds.has(n.id)) {
              realtimeBus.missedNoteIds.add(n.id);
            }
          }
          nextCluster.resolved = true;
          this.nextClusterIdx = Math.max(this.nextClusterIdx, nextCluster.index + 1);
          const lead = targets[targets.length - 1] ?? nextCluster.notes[0];
          this.recordFeedback(lead.midi, 'miss', tolSec * 1000, false);
          this.syncExpectedNotes();
        }
      }
    }

    this.setWaiting(false);
    this.currentTime += songDelta;
    realtimeBus.currentTime = this.currentTime;
    this.applyPedalsUpTo(this.currentTime);
    this.syncExpectedNotes();
  }

  private tickFullEasyMode(songDelta: number): void {
    if (!this.song) return;
    const nextCluster = this.findNextUnresolvedCluster();

    if (nextCluster) {
      const candidateTime = this.currentTime + songDelta;
      if (candidateTime >= nextCluster.time) {
        // Hold gracefully at next chord waiting for ANY key press!
        this.currentTime = nextCluster.time;
        realtimeBus.currentTime = this.currentTime;
        this.setWaiting(true);
        this.syncExpectedNotes();
        return;
      }
    }

    this.setWaiting(false);
    this.currentTime += songDelta;
    realtimeBus.currentTime = this.currentTime;
    this.syncExpectedNotes();
  }

  public dispose(): void {
    this.disposed = true;
    this.stopLoop();
    this.releaseAllScheduledSongNotes();
    this.releaseAllMagicHolds();
    for (const voices of this.userHeldVoices.values()) {
      for (const v of voices) {
        this.audio.noteOff(v.midi, v.voiceId);
      }
    }
    this.userHeldVoices.clear();
  }
}
