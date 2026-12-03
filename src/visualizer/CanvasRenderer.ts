import type { AudioEngineAPI, AudioLevels } from '../types/audio';
import type { PlayMode } from '../types/gameplay';
import type { KeyboardRangeId, NoteEvent, NoteHand, Song } from '../types/music';
import type {
  KeyGeometry,
  VisualizerConfig,
  VisualizerStyleMode,
} from '../types/visualizer';
import { realtimeBus, usePianoStore } from '../store/usePianoStore';
import { buildKeyGeometryMap, computeKeyGeometry, midiToNoteName } from '../utils/keyGeometry';
import { ParticleSystem } from './ParticleSystem';
import {
  deepenForBlackKey,
  getParsedThemeColors,
  getVisualizerTheme,
  mixRgb,
  parseHexColor,
  rgba,
  type ParsedThemeColors,
  type RgbColor,
  type VisualizerThemeDefinition,
} from './themes';

interface LiveRibbon {
  midi: number;
  name: string;
  hand: NoteHand;
  velocity: number;
  pressedAt: number;
  startClockSec: number;
  endClockSec: number | null;
  colorOverride?: string;
}

interface BackgroundStar {
  nx: number; // normalized 0..1
  ny: number; // normalized 0..1
  size: number;
  depth: number; // 0.35 .. 1.0
  phase: number;
  twinkleRate: number;
  bright: boolean;
}

interface DrawBarParams {
  x: number;
  y: number;
  w: number;
  h: number;
  isBlack: boolean;
  isActive: boolean;
  isMissed: boolean;
  isRising: boolean;
  proximity: number; // 0..1 as leading edge nears hit-line
  velocity: number;
  label: string;
  primary: RgbColor;
  glow: RgbColor;
  primaryHex: string;
  glowHex: string;
}

const WHITE_RGB: RgbColor = { r: 255, g: 255, b: 255 };
const CHAMPAGNE_RGB: RgbColor = { r: 245, g: 228, b: 196 };
const SILVER_RGB: RgbColor = { r: 218, g: 226, b: 238 };
const SPECTRUM_BANDS = 48;
const STAR_COUNT = 120;
const MAX_LIVE_RIBBONS = 180;

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return v < min ? min : v > max ? max : v;
}

function createStarfield(): BackgroundStar[] {
  // Deterministic LCG PRNG so starfield looks curated and identical across reloads
  let seed = 0x5f3759df;
  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  const stars: BackgroundStar[] = [];
  for (let i = 0; i < STAR_COUNT; i++) {
    const depth = 0.3 + rand() * 0.7;
    stars.push({
      nx: rand(),
      ny: rand() * 0.92,
      size: 0.7 + depth * 1.65,
      depth,
      phase: rand() * Math.PI * 2,
      twinkleRate: 1.4 + rand() * 3.8,
      bright: rand() > 0.82,
    });
  }
  return stars;
}

function lowerBoundNoteTime(notes: NoteEvent[], targetTime: number): number {
  let lo = 0;
  let hi = notes.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (notes[mid].time < targetTime) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  if (w <= 0 || h <= 0) return;
  const radius = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  if (radius < 0.5) {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function traceChamferedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  chamfer: number,
): void {
  if (w <= 0 || h <= 0) return;
  const c = Math.max(0, Math.min(chamfer, w * 0.42, h * 0.42));
  ctx.beginPath();
  ctx.moveTo(x + c, y);
  ctx.lineTo(x + w - c, y);
  ctx.lineTo(x + w, y + c);
  ctx.lineTo(x + w, y + h - c);
  ctx.lineTo(x + w - c, y + h);
  ctx.lineTo(x + c, y + h);
  ctx.lineTo(x, y + h - c);
  ctx.lineTo(x, y + c);
  ctx.closePath();
}

export class CanvasRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly particles = new ParticleSystem();
  private readonly stars: BackgroundStar[] = createStarfield();
  private readonly smoothedSpectrum = new Float32Array(SPECTRUM_BANDS);
  private readonly smoothedLevels: AudioLevels = {
    rms: 0,
    bass: 0,
    mid: 0,
    treble: 0,
    peak: 0,
  };

  private width = 0;
  private height = 0;
  private dpr = 1;

  private range: KeyboardRangeId;
  private keys: KeyGeometry[] = [];
  private keyMap: Map<number, KeyGeometry> = new Map();
  private audioEngine: AudioEngineAPI | null = null;

  private clockSec = 0;
  private lastFrameMs = 0;
  private lastPlayMode: PlayMode = 'watch';

  // Cached song metadata for O(log N) visible note slicing
  private cachedSongRef: Song | null = null;
  private cachedMaxNoteDuration = 4;
  private readonly visibleWhiteIndices: number[] = [];
  private readonly visibleBlackIndices: number[] = [];

  // Live upward-rising note ribbons for Free Play (or stopped idle live play)
  private readonly liveRibbons: LiveRibbon[] = [];
  private readonly heldLiveRibbons = new Map<number, LiveRibbon>();

  // Cached vertical background gradient (rebuilt only on resize or theme change)
  private cachedBgThemeId: string | null = null;
  private cachedBgHeight = -1;
  private cachedBgGradient: CanvasGradient | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    range: KeyboardRangeId,
    audioEngine: AudioEngineAPI | null = null,
  ) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.range = range;
    this.audioEngine = audioEngine;
    this.rebuildGeometry(range);
  }

  setRange(range: KeyboardRangeId): void {
    if (this.range === range) return;
    this.range = range;
    this.rebuildGeometry(range);
  }

  setAudioEngine(audioEngine: AudioEngineAPI | null): void {
    this.audioEngine = audioEngine;
  }

  resize(cssWidth: number, cssHeight: number, rawDpr = 1): void {
    if (
      !Number.isFinite(cssWidth) ||
      !Number.isFinite(cssHeight) ||
      cssWidth <= 0 ||
      cssHeight <= 0
    ) {
      this.width = 0;
      this.height = 0;
      return;
    }

    const dpr = clamp(rawDpr || 1, 1, 2);
    const roundedW = Math.max(1, Math.floor(cssWidth));
    const roundedH = Math.max(1, Math.floor(cssHeight));
    const backingW = Math.max(1, Math.round(roundedW * dpr));
    const backingH = Math.max(1, Math.round(roundedH * dpr));

    if (
      this.width === roundedW &&
      this.height === roundedH &&
      this.dpr === dpr &&
      this.canvas.width === backingW &&
      this.canvas.height === backingH
    ) {
      return;
    }

    this.width = roundedW;
    this.height = roundedH;
    this.dpr = dpr;
    this.canvas.width = backingW;
    this.canvas.height = backingH;
    this.cachedBgHeight = -1;
  }

  renderFrame(nowMs: number): void {
    const ctx = this.ctx;
    if (!ctx || this.width <= 0 || this.height <= 0) return;

    const safeNow = Number.isFinite(nowMs) ? nowMs : performance.now();
    const dt =
      this.lastFrameMs > 0
        ? clamp((safeNow - this.lastFrameMs) / 1000, 0, 0.05)
        : 1 / 60;
    this.lastFrameMs = safeNow;
    this.clockSec += dt;
    realtimeBus.frameCount += 1;

    const store = usePianoStore.getState();
    const config = store.visualizerConfig;
    const playMode = store.playMode;
    const theme = getVisualizerTheme(config.themeId);
    const colors = getParsedThemeColors(config.themeId);

    const currentSong = this.resolveCurrentSong(store.songs, store.currentSongId);

    // Clear lingering free-play ribbons when transitioning into active song modes
    if (this.lastPlayMode !== playMode) {
      if (playMode === 'easy' || playMode === 'full-easy') {
        this.liveRibbons.length = 0;
        this.heldLiveRibbons.clear();
      }
      this.lastPlayMode = playMode;
    }

    const width = this.width;
    const height = this.height;
    const hitLineY = Math.max(12, height - 3);

    // 1. Sample audio analyser / levels & smooth spectrum
    this.sampleAudioState(dt);

    // 2. Sync live upward-rising ribbons in free play (or when no song is playing)
    const isFreeCanvas = playMode === 'free' || !currentSong;
    const allowIdleDoodleRibbons =
      !isFreeCanvas &&
      playMode === 'watch' &&
      !realtimeBus.isPlaying &&
      !realtimeBus.isWaitingForUser;
    this.syncLiveRibbons(isFreeCanvas, allowIdleDoodleRibbons, config, hitLineY);

    // 3. Drain burst events & emit continuous held-key sparks/embers
    this.particles.drainBursts(
      realtimeBus.pendingBursts,
      this.keyMap,
      width,
      hitLineY,
      theme,
      config,
    );
    this.particles.emitHeldKeyStream(
      realtimeBus.activeKeys,
      this.keyMap,
      width,
      height,
      hitLineY,
      dt,
      theme,
      config,
    );
    this.particles.update(dt, this.smoothedLevels);

    // 4. Begin frame draw in CSS pixel coordinates
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Layer 1: Backdrop & style-specific ambient stage environment
    this.drawBackdrop(ctx, width, height, hitLineY, theme, colors, config);

    // Layer 2: Subtle vertical piano-lane guides + measure lines
    this.drawKeyLaneGuides(ctx, width, hitLineY, colors, config.styleMode);
    if (config.showMeasureLines && !isFreeCanvas && currentSong) {
      this.drawMeasureLines(ctx, width, hitLineY, currentSong, config, colors);
    }

    // Layer 3: Audio-reactive symmetrical FFT spectrum wave behind falling notes
    if (config.showSpectrum) {
      this.drawSpectrumWave(ctx, width, height, hitLineY, colors, config);
    }

    // Layer 4: Saber-pulse active vertical laser beams (behind notes so notes stay legible)
    if (config.styleMode === 'saber-pulse') {
      this.drawSaberLaserBeams(ctx, width, hitLineY, theme, colors, config);
    }

    // Layer 5: Interactive Guide Beams for Easy & Full-Easy expected keys
    if (
      (playMode === 'easy' || playMode === 'full-easy') &&
      realtimeBus.expectedNotes.size > 0 &&
      (config.showGuideBeams || realtimeBus.isWaitingForUser)
    ) {
      this.drawGuideBeams(ctx, width, hitLineY, theme, colors, config);
    }

    // Layer 6: Falling song notes OR upward-rising free-play ribbons
    if (!isFreeCanvas && currentSong) {
      this.drawSongNotes(ctx, width, hitLineY, currentSong, theme, colors, config);
    }
    if (this.liveRibbons.length > 0) {
      this.drawLiveRibbons(ctx, width, hitLineY, theme, colors, config);
    }

    // Layer 7: Upward piano-key mirror reflection & contact spill glow
    if (config.mirrorReflection) {
      this.drawKeyReflections(
        ctx,
        width,
        height,
        hitLineY,
        isFreeCanvas ? null : currentSong,
        theme,
        colors,
        config,
      );
    }

    // Layer 8: Glowing horizontal energy hit-line touching piano keys
    if (config.showLaserLine) {
      this.drawHitLine(ctx, width, hitLineY, colors, config);
    }

    // Layer 9: Pooled particles, impact halos, and expanding shockwave rings
    this.particles.render(ctx, config, width, height);

    ctx.restore();
  }

  dispose(): void {
    this.particles.dispose();
    this.liveRibbons.length = 0;
    this.heldLiveRibbons.clear();
    this.cachedBgGradient = null;
  }

  private rebuildGeometry(range: KeyboardRangeId): void {
    this.keys = computeKeyGeometry(range);
    this.keyMap = buildKeyGeometryMap(range);
  }

  private resolveCurrentSong(songs: Song[], currentSongId: string | null): Song | null {
    if (!currentSongId || songs.length === 0) {
      this.cachedSongRef = null;
      this.cachedMaxNoteDuration = 4;
      return null;
    }

    if (this.cachedSongRef && this.cachedSongRef.id === currentSongId) {
      // Confirm song object wasn't replaced (e.g. edited in Notation Studio)
      for (let i = 0; i < songs.length; i++) {
        if (songs[i] === this.cachedSongRef) {
          return this.cachedSongRef;
        }
      }
    }

    let found: Song | null = null;
    for (let i = 0; i < songs.length; i++) {
      if (songs[i].id === currentSongId) {
        found = songs[i];
        break;
      }
    }

    this.cachedSongRef = found;
    if (found) {
      let maxDur = 1;
      for (let i = 0; i < found.notes.length; i++) {
        const d = found.notes[i].duration;
        if (Number.isFinite(d) && d > maxDur) maxDur = d;
      }
      this.cachedMaxNoteDuration = clamp(maxDur, 1, 30);
    } else {
      this.cachedMaxNoteDuration = 4;
    }
    return found;
  }

  private sampleAudioState(dt: number): void {
    let hasSignal = false;
    const freq = realtimeBus.frequencyData;

    if (this.audioEngine) {
      const gotFreq = this.audioEngine.getFrequencyData(freq);
      this.audioEngine.getWaveformData(realtimeBus.waveformData);
      const liveLevels = this.audioEngine.getAudioLevels();

      realtimeBus.audioLevels.rms = clamp(liveLevels.rms, 0, 1);
      realtimeBus.audioLevels.bass = clamp(liveLevels.bass, 0, 1);
      realtimeBus.audioLevels.mid = clamp(liveLevels.mid, 0, 1);
      realtimeBus.audioLevels.treble = clamp(liveLevels.treble, 0, 1);
      realtimeBus.audioLevels.peak = clamp(liveLevels.peak, 0, 1);
      hasSignal = gotFreq && (liveLevels.rms > 0.002 || liveLevels.peak > 0.004);
      realtimeBus.hasAudioSignal = hasSignal;
    } else {
      // Check if another subsystem populated realtimeBus.frequencyData / audioLevels
      hasSignal =
        realtimeBus.hasAudioSignal ||
        realtimeBus.audioLevels.rms > 0.002 ||
        realtimeBus.audioLevels.peak > 0.004;
    }

    // Subtle key-activity synthesis fallback when audio is silent/not unlocked yet
    const activeCount = realtimeBus.activeKeys.size;
    const keyActivity = activeCount > 0 ? Math.min(0.65, activeCount * 0.14) : 0;

    const targetRms = hasSignal ? realtimeBus.audioLevels.rms : keyActivity * 0.55;
    const targetBass = hasSignal ? realtimeBus.audioLevels.bass : keyActivity * 0.5;
    const targetMid = hasSignal ? realtimeBus.audioLevels.mid : keyActivity * 0.6;
    const targetTreble = hasSignal ? realtimeBus.audioLevels.treble : keyActivity * 0.45;
    const targetPeak = hasSignal ? realtimeBus.audioLevels.peak : keyActivity * 0.7;

    const attack = 1 - Math.exp(-dt * 24);
    const release = 1 - Math.exp(-dt * 7.5);
    const smooth = (curr: number, target: number): number =>
      curr + (target - curr) * (target > curr ? attack : release);

    this.smoothedLevels.rms = smooth(this.smoothedLevels.rms, targetRms);
    this.smoothedLevels.bass = smooth(this.smoothedLevels.bass, targetBass);
    this.smoothedLevels.mid = smooth(this.smoothedLevels.mid, targetMid);
    this.smoothedLevels.treble = smooth(this.smoothedLevels.treble, targetTreble);
    this.smoothedLevels.peak = smooth(this.smoothedLevels.peak, targetPeak);

    // Downsample FFT bins into SPECTRUM_BANDS using log-like musical spacing
    const usableBins = Math.min(freq.length, 320);
    for (let b = 0; b < SPECTRUM_BANDS; b++) {
      let targetVal = 0;

      if (hasSignal && usableBins > 0) {
        const t0 = b / SPECTRUM_BANDS;
        const t1 = (b + 1) / SPECTRUM_BANDS;
        // Musical curve: more resolution in bass & midrange
        const startBin = Math.floor(Math.pow(t0, 1.55) * (usableBins - 1));
        const endBin = Math.max(
          startBin + 1,
          Math.floor(Math.pow(t1, 1.55) * (usableBins - 1)),
        );
        let sum = 0;
        let count = 0;
        for (let k = startBin; k < endBin && k < freq.length; k++) {
          sum += freq[k];
          count += 1;
        }
        targetVal = count > 0 ? sum / (count * 255) : 0;
        // Gentle boost on musical upper harmonics
        targetVal = clamp(Math.pow(targetVal, 0.92) * (0.9 + t0 * 0.35), 0, 1);
      } else if (activeCount > 0) {
        // Organic harmonic ripple tied to pressed key pitch distribution
        const normBand = b / SPECTRUM_BANDS;
        let energy = 0;
        for (const [midi, active] of realtimeBus.activeKeys) {
          const pitchNorm = clamp((midi - 24) / 72, 0, 1);
          const dist = Math.abs(normBand - pitchNorm);
          if (dist < 0.22) {
            const bell = 1 - dist / 0.22;
            energy += bell * bell * clamp(active.velocity, 0.25, 1) * 0.42;
          }
        }
        const wave = 0.8 + 0.2 * Math.sin(this.clockSec * 7 + b * 0.45);
        targetVal = clamp(energy * wave, 0, 0.72);
      }

      const prev = this.smoothedSpectrum[b];
      this.smoothedSpectrum[b] = prev + (targetVal - prev) * (targetVal > prev ? attack : release);
    }
  }

  private syncLiveRibbons(
    isFreeCanvas: boolean,
    allowIdleDoodleRibbons: boolean,
    config: VisualizerConfig,
    hitLineY: number,
  ): void {
    const spawnEnabled = isFreeCanvas || allowIdleDoodleRibbons;

    if (spawnEnabled) {
      // Start or maintain ribbons for currently active keys
      for (const [midi, active] of realtimeBus.activeKeys) {
        if (!isFreeCanvas && active.source === 'song') continue;

        const existing = this.heldLiveRibbons.get(midi);
        if (existing && existing.pressedAt === active.pressedAt) {
          continue;
        }

        // If re-triggered, release previous ribbon cleanly first
        if (existing && existing.endClockSec === null) {
          existing.endClockSec = this.clockSec;
        }

        const ribbon: LiveRibbon = {
          midi,
          name: midiToNoteName(midi),
          hand: active.hand ?? (midi < 60 ? 'left' : 'right'),
          velocity: clamp(active.velocity, 0.2, 1),
          pressedAt: active.pressedAt,
          startClockSec: this.clockSec,
          endClockSec: null,
          colorOverride: active.colorOverride,
        };
        this.heldLiveRibbons.set(midi, ribbon);
        this.liveRibbons.push(ribbon);
      }
    }

    // Release ribbons whose keys are no longer held (or when spawning disabled)
    if (this.heldLiveRibbons.size > 0) {
      for (const [midi, ribbon] of this.heldLiveRibbons) {
        const active = realtimeBus.activeKeys.get(midi);
        if (
          !spawnEnabled ||
          !active ||
          active.pressedAt !== ribbon.pressedAt ||
          (!isFreeCanvas && active.source === 'song')
        ) {
          if (ribbon.endClockSec === null) {
            ribbon.endClockSec = this.clockSec;
          }
          this.heldLiveRibbons.delete(midi);
        }
      }
    }

    // Prune ribbons that have drifted completely above the top of the viewport
    if (this.liveRibbons.length > 0) {
      const lookahead = clamp(config.lookaheadSeconds, 0.8, 6.0);
      const riseSpeed = hitLineY / lookahead;
      let writeIdx = 0;

      for (let i = 0; i < this.liveRibbons.length; i++) {
        const r = this.liveRibbons[i];
        const yBottom =
          r.endClockSec === null
            ? hitLineY
            : hitLineY - (this.clockSec - r.endClockSec) * riseSpeed;
        if (yBottom >= -48) {
          this.liveRibbons[writeIdx++] = r;
        }
      }
      this.liveRibbons.length = writeIdx;

      if (this.liveRibbons.length > MAX_LIVE_RIBBONS) {
        this.liveRibbons.splice(0, this.liveRibbons.length - MAX_LIVE_RIBBONS);
      }
    }
  }

  private drawBackdrop(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    hitLineY: number,
    theme: VisualizerThemeDefinition,
    colors: ParsedThemeColors,
    config: VisualizerConfig,
  ): void {
    // 1. Base rich vertical studio gradient (cached)
    if (
      !this.cachedBgGradient ||
      this.cachedBgThemeId !== theme.id ||
      this.cachedBgHeight !== height
    ) {
      const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
      bgGrad.addColorStop(0, theme.bgTop);
      bgGrad.addColorStop(0.68, theme.bgBottom);
      bgGrad.addColorStop(1, theme.bgTop);
      this.cachedBgGradient = bgGrad;
      this.cachedBgThemeId = theme.id;
      this.cachedBgHeight = height;
    }
    ctx.fillStyle = this.cachedBgGradient;
    ctx.fillRect(0, 0, width, height);

    const style = config.styleMode;
    const glow = clamp(config.glowIntensity, 0, 1.5);
    const bass = this.smoothedLevels.bass;
    const mid = this.smoothedLevels.mid;
    const treble = this.smoothedLevels.treble;

    // 2. Style-specific atmospheric backdrop layers
    if (style === 'aurora-ribbons') {
      this.drawAuroraCurtains(ctx, width, height, hitLineY, colors, glow, bass, mid, treble);
    } else if (style === 'starburst-galaxies') {
      this.drawGalaxyEnvironment(ctx, width, height, hitLineY, theme, colors, glow, bass, treble);
    } else if (style === 'saber-pulse') {
      this.drawSaberAtmosphere(ctx, width, height, hitLineY, colors, glow, bass);
    } else if (style === 'minimal-concert') {
      this.drawConcertHallAmbience(ctx, width, height, hitLineY, glow, mid);
    } else {
      // Classic Rousseau / MIDIVisualizer subtle reactive ambient stage glow
      const ambientAlpha = (0.08 + bass * 0.14) * clamp(glow, 0.25, 1.4);
      const stageGlow = ctx.createRadialGradient(
        width * 0.5,
        hitLineY,
        10,
        width * 0.5,
        hitLineY,
        Math.max(width * 0.6, height * 0.7),
      );
      stageGlow.addColorStop(0, rgba(colors.hitLine, ambientAlpha));
      stageGlow.addColorStop(0.45, rgba(colors.leftPrimary, ambientAlpha * 0.35));
      stageGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = stageGlow;
      ctx.fillRect(0, 0, width, height);
    }
  }

  private drawAuroraCurtains(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    hitLineY: number,
    colors: ParsedThemeColors,
    glow: number,
    bass: number,
    mid: number,
    treble: number,
  ): void {
    const t = this.clockSec;
    const prevOp = ctx.globalCompositeOperation;
    ctx.globalCompositeOperation = 'lighter';

    const curtainColors = [colors.rightPrimary, colors.leftPrimary, colors.hitLine];
    const energies = [bass, mid, treble];
    const segments = 32;

    for (let layer = 0; layer < 3; layer++) {
      const rgb = curtainColors[layer];
      const energy = energies[layer];
      const baseY = height * (0.24 + layer * 0.17);
      const curtainHeight = height * (0.28 + energy * 0.22);
      const amp = 18 + layer * 10 + energy * 38;
      const speed = (0.38 + layer * 0.14) * (layer % 2 === 0 ? 1 : -1);
      const alpha = (0.11 + energy * 0.18) * clamp(glow, 0.3, 1.4);

      const grad = ctx.createLinearGradient(0, baseY - curtainHeight, 0, baseY + curtainHeight * 0.45);
      grad.addColorStop(0, rgba(rgb, 0));
      grad.addColorStop(0.45, rgba(rgb, alpha * 0.65));
      grad.addColorStop(0.82, rgba(mixRgb(rgb, WHITE_RGB, 0.3), alpha));
      grad.addColorStop(1, rgba(rgb, 0));

      ctx.fillStyle = grad;
      ctx.beginPath();
      for (let i = 0; i <= segments; i++) {
        const nx = i / segments;
        const x = nx * width;
        const wave =
          Math.sin(nx * Math.PI * (2.4 + layer * 0.8) + t * speed + layer * 1.9) * amp +
          Math.cos(nx * Math.PI * 5.2 - t * (speed * 1.35)) * (amp * 0.32);
        const y = baseY + wave;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      for (let i = segments; i >= 0; i--) {
        const nx = i / segments;
        const x = nx * width;
        const wave =
          Math.sin(nx * Math.PI * (2.4 + layer * 0.8) + t * speed + layer * 1.9) * (amp * 0.65);
        const topY = Math.max(0, baseY - curtainHeight + wave);
        ctx.lineTo(x, topY);
      }
      ctx.closePath();
      ctx.fill();
    }

    // Subtle silk horizon wash right above the keybed
    const mist = ctx.createLinearGradient(0, hitLineY - height * 0.26, 0, hitLineY);
    mist.addColorStop(0, 'rgba(0,0,0,0)');
    mist.addColorStop(1, rgba(colors.rightGlow, (0.08 + bass * 0.1) * clamp(glow, 0.25, 1.3)));
    ctx.fillStyle = mist;
    ctx.fillRect(0, hitLineY - height * 0.26, width, height * 0.26);

    ctx.globalCompositeOperation = prevOp;
  }

  private drawGalaxyEnvironment(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    hitLineY: number,
    theme: VisualizerThemeDefinition,
    colors: ParsedThemeColors,
    glow: number,
    bass: number,
    treble: number,
  ): void {
    const t = this.clockSec;
    const prevOp = ctx.globalCompositeOperation;
    ctx.globalCompositeOperation = 'lighter';

    // Distant cosmic nebula clouds
    const nebAlpha = (0.1 + bass * 0.14) * clamp(glow, 0.3, 1.35);
    const neb1 = ctx.createRadialGradient(
      width * (0.3 + Math.sin(t * 0.15) * 0.04),
      height * 0.36,
      10,
      width * 0.3,
      height * 0.36,
      width * 0.42,
    );
    neb1.addColorStop(0, rgba(colors.leftPrimary, nebAlpha));
    neb1.addColorStop(0.55, rgba(colors.rightPrimary, nebAlpha * 0.3));
    neb1.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = neb1;
    ctx.fillRect(0, 0, width, height);

    const neb2 = ctx.createRadialGradient(
      width * (0.72 + Math.cos(t * 0.12) * 0.04),
      height * 0.54,
      10,
      width * 0.72,
      height * 0.54,
      width * 0.38,
    );
    neb2.addColorStop(0, rgba(colors.rightPrimary, nebAlpha * 0.85));
    neb2.addColorStop(0.6, rgba(colors.accent, nebAlpha * 0.25));
    neb2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = neb2;
    ctx.fillRect(0, 0, width, height);

    // Subtle concentric orbital rings pulsing with bass & active keys
    const cx = width * 0.5;
    const cy = hitLineY + height * 0.14;
    const maxR = Math.max(width, height) * 0.62;
    for (let ring = 0; ring < 3; ring++) {
      const r = maxR * (0.28 + ring * 0.24) * (1 + bass * 0.045);
      const ringAlpha = (0.085 - ring * 0.018 + treble * 0.05) * clamp(glow, 0.35, 1.4);
      ctx.strokeStyle = rgba(ring % 2 === 0 ? colors.rightGlow : colors.leftGlow, ringAlpha);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(cx, cy, r, r * 0.44, 0, Math.PI * 1.04, Math.PI * 1.96);
      ctx.stroke();

      // Orbiting light bead along each celestial arc
      const angle = Math.PI * 1.1 + ((t * (0.14 + ring * 0.06) + ring * 1.7) % (Math.PI * 0.8));
      const bx = cx + Math.cos(angle) * r;
      const by = cy + Math.sin(angle) * r * 0.44;
      if (by > 0 && by < hitLineY) {
        this.particles.drawGlowOrb(
          ctx,
          bx,
          by,
          7 + ring * 2,
          ring % 2 === 0 ? theme.rightHandGlow : theme.leftHandGlow,
          0.45 + treble * 0.35,
        );
      }
    }

    // Parallax twinkling starfield
    for (let i = 0; i < this.stars.length; i++) {
      const star = this.stars[i];
      const sx = ((star.nx + t * 0.0028 * star.depth) % 1) * width;
      const sy = star.ny * hitLineY;
      const twinkle = 0.42 + 0.58 * Math.sin(t * star.twinkleRate + star.phase);
      const alpha = (0.22 + star.depth * 0.55) * twinkle * (0.85 + treble * 0.45);
      const sz = star.size * (0.85 + twinkle * 0.3);

      if (star.bright && glow > 0.25) {
        this.particles.drawStarFlare(
          ctx,
          sx,
          sy,
          sz * 4.2,
          i % 3 === 0 ? theme.rightHandGlow : '#ffffff',
          alpha * 0.72,
          t * 0.25 + star.phase,
        );
      } else {
        ctx.fillStyle = rgba(
          i % 4 === 0 ? colors.rightGlow : WHITE_RGB,
          clamp(alpha, 0, 1),
        );
        ctx.beginPath();
        ctx.arc(sx, sy, sz, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.globalCompositeOperation = prevOp;
  }

  private drawSaberAtmosphere(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    hitLineY: number,
    colors: ParsedThemeColors,
    glow: number,
    bass: number,
  ): void {
    const pulse = (0.1 + bass * 0.22) * clamp(glow, 0.3, 1.45);
    const floorGlow = ctx.createLinearGradient(0, hitLineY - height * 0.38, 0, hitLineY);
    floorGlow.addColorStop(0, 'rgba(0,0,0,0)');
    floorGlow.addColorStop(0.75, rgba(colors.hitLine, pulse * 0.4));
    floorGlow.addColorStop(1, rgba(colors.hitLine, pulse));
    ctx.fillStyle = floorGlow;
    ctx.fillRect(0, hitLineY - height * 0.38, width, height * 0.38);

    // Subtle cyberpunk scanline sheen
    ctx.fillStyle = 'rgba(255, 255, 255, 0.018)';
    for (let y = 0; y < hitLineY; y += 6) {
      ctx.fillRect(0, y, width, 1);
    }
  }

  private drawConcertHallAmbience(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    hitLineY: number,
    glow: number,
    mid: number,
  ): void {
    // Refined warm overhead spotlight cone (concert hall stage)
    const alpha = (0.055 + mid * 0.06) * clamp(glow, 0.2, 1.2);
    const cone = ctx.createRadialGradient(
      width * 0.5,
      -height * 0.15,
      width * 0.04,
      width * 0.5,
      height * 0.45,
      Math.max(width * 0.55, height * 0.85),
    );
    cone.addColorStop(0, rgba(CHAMPAGNE_RGB, alpha * 1.4));
    cone.addColorStop(0.55, rgba(SILVER_RGB, alpha * 0.45));
    cone.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = cone;
    ctx.fillRect(0, 0, width, hitLineY);
  }

  private drawKeyLaneGuides(
    ctx: CanvasRenderingContext2D,
    width: number,
    hitLineY: number,
    colors: ParsedThemeColors,
    style: VisualizerStyleMode,
  ): void {
    const blackLaneAlpha = style === 'minimal-concert' ? 0.16 : 0.2;
    const octaveLineAlpha = style === 'minimal-concert' ? 0.11 : 0.08;
    const octaveRgb = style === 'minimal-concert' ? CHAMPAGNE_RGB : colors.accent;

    // Subtle darker vertical lanes behind black keys (MIDIVisualizer alignment aid)
    ctx.fillStyle = `rgba(0, 0, 0, ${blackLaneAlpha})`;
    for (let i = 0; i < this.keys.length; i++) {
      const k = this.keys[i];
      if (!k.isBlack) continue;
      ctx.fillRect(k.x * width, 0, k.width * width, hitLineY);
    }

    // Crisp vertical hairline at every C octave boundary
    ctx.lineWidth = 1;
    ctx.strokeStyle = rgba(octaveRgb, octaveLineAlpha);
    ctx.beginPath();
    for (let i = 0; i < this.keys.length; i++) {
      const k = this.keys[i];
      if (k.midi % 12 !== 0) continue;
      const x = Math.round(k.x * width) + 0.5;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, hitLineY);
    }
    ctx.stroke();
  }

  private drawMeasureLines(
    ctx: CanvasRenderingContext2D,
    width: number,
    hitLineY: number,
    song: Song,
    config: VisualizerConfig,
    colors: ParsedThemeColors,
  ): void {
    const bpm = song.bpm > 10 && Number.isFinite(song.bpm) ? song.bpm : 120;
    const beatsPerMeasure = song.timeSignature?.[0] && song.timeSignature[0] > 0
      ? song.timeSignature[0]
      : 4;
    const secondsPerBeat = 60 / bpm;
    const secondsPerMeasure = secondsPerBeat * beatsPerMeasure;
    if (secondsPerMeasure <= 0.1) return;

    const lookahead = clamp(config.lookaheadSeconds, 0.8, 6.0);
    const pixelsPerSecond = hitLineY / lookahead;
    const currentTime = Number.isFinite(realtimeBus.currentTime)
      ? realtimeBus.currentTime
      : 0;

    const firstMeasure = Math.max(0, Math.floor(currentTime / secondsPerMeasure));
    const maxTime = currentTime + lookahead + 0.05;
    const lastMeasure = Math.min(firstMeasure + 64, Math.ceil(maxTime / secondsPerMeasure));

    const isMinimal = config.styleMode === 'minimal-concert';
    const measureStroke = isMinimal
      ? rgba(CHAMPAGNE_RGB, 0.14)
      : rgba(colors.accent, 0.13);
    const beatStroke = isMinimal
      ? rgba(SILVER_RGB, 0.045)
      : rgba(WHITE_RGB, 0.038);

    ctx.lineWidth = 1;
    ctx.font = '500 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';

    for (let m = firstMeasure; m <= lastMeasure; m++) {
      const mTime = m * secondsPerMeasure;
      const y = hitLineY - (mTime - currentTime) * pixelsPerSecond;
      if (y >= 0 && y <= hitLineY) {
        const py = Math.round(y) + 0.5;
        ctx.strokeStyle = measureStroke;
        ctx.beginPath();
        ctx.moveTo(0, py);
        ctx.lineTo(width, py);
        ctx.stroke();

        // Subtle measure number tucked on left edge
        ctx.fillStyle = isMinimal ? rgba(CHAMPAGNE_RGB, 0.34) : rgba(WHITE_RGB, 0.24);
        ctx.fillText(String(m + 1), 8, py - 3);
      }

      // Faint sub-beat guide lines when lookahead is zoomed in
      if (lookahead <= 3.2) {
        ctx.strokeStyle = beatStroke;
        for (let b = 1; b < beatsPerMeasure; b++) {
          const bTime = mTime + b * secondsPerBeat;
          const by = hitLineY - (bTime - currentTime) * pixelsPerSecond;
          if (by < 0 || by > hitLineY) continue;
          const pby = Math.round(by) + 0.5;
          ctx.beginPath();
          ctx.moveTo(0, pby);
          ctx.lineTo(width, pby);
          ctx.stroke();
        }
      }
    }
  }

  private drawSpectrumWave(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    hitLineY: number,
    colors: ParsedThemeColors,
    config: VisualizerConfig,
  ): void {
    const glow = clamp(config.glowIntensity, 0, 1.5);
    const style = config.styleMode;
    const maxWaveHeight = Math.min(height * 0.32, 165);
    const centerX = width * 0.5;
    const halfW = width * 0.5;

    const prevOp = ctx.globalCompositeOperation;
    ctx.globalCompositeOperation = 'lighter';

    if (style === 'saber-pulse') {
      // Symmetrical crisp equalizer bars radiating from center along the floor
      const barSpan = halfW / SPECTRUM_BANDS;
      const barW = Math.max(2, barSpan * 0.64);
      for (let i = 0; i < SPECTRUM_BANDS; i++) {
        const val = this.smoothedSpectrum[i];
        if (val < 0.01) continue;
        const bh = Math.max(2, val * maxWaveHeight * 0.95);
        const offset = i * barSpan + barSpan * 0.5;
        const rgb = mixRgb(colors.rightPrimary, colors.leftPrimary, i / SPECTRUM_BANDS);
        const alpha = (0.14 + val * 0.34) * clamp(glow, 0.35, 1.4);

        const grad = ctx.createLinearGradient(0, hitLineY - bh, 0, hitLineY);
        grad.addColorStop(0, rgba(mixRgb(rgb, WHITE_RGB, 0.35), alpha));
        grad.addColorStop(1, rgba(rgb, alpha * 0.15));
        ctx.fillStyle = grad;

        ctx.fillRect(centerX + offset - barW * 0.5, hitLineY - bh, barW, bh);
        ctx.fillRect(centerX - offset - barW * 0.5, hitLineY - bh, barW, bh);
      }
      ctx.globalCompositeOperation = prevOp;
      return;
    }

    // Smooth symmetrical mirrored horizon wave (Rousseau / Kassia aesthetic)
    const isMinimal = style === 'minimal-concert';
    const baseAlpha = (isMinimal ? 0.12 : 0.2) * clamp(glow, 0.3, 1.4);
    const waveGrad = ctx.createLinearGradient(0, hitLineY - maxWaveHeight, 0, hitLineY);
    if (isMinimal) {
      waveGrad.addColorStop(0, rgba(CHAMPAGNE_RGB, baseAlpha));
      waveGrad.addColorStop(0.6, rgba(SILVER_RGB, baseAlpha * 0.42));
      waveGrad.addColorStop(1, 'rgba(0,0,0,0)');
    } else {
      waveGrad.addColorStop(0, rgba(colors.rightGlow, baseAlpha));
      waveGrad.addColorStop(0.5, rgba(colors.leftPrimary, baseAlpha * 0.55));
      waveGrad.addColorStop(1, rgba(colors.hitLine, baseAlpha * 0.08));
    }

    // Build smooth mirrored curve from left edge -> center -> right edge
    ctx.beginPath();
    ctx.moveTo(0, hitLineY);

    // Left half: outer treble (band N-1) inward to center bass (band 0)
    for (let i = SPECTRUM_BANDS - 1; i >= 0; i--) {
      const x = centerX - ((i + 0.5) / SPECTRUM_BANDS) * halfW;
      const amp = this.smoothedSpectrum[i] * maxWaveHeight * (isMinimal ? 0.65 : 1);
      const y = hitLineY - amp;
      ctx.lineTo(x, y);
    }
    // Right half: center bass (band 0) outward to right treble (band N-1)
    for (let i = 0; i < SPECTRUM_BANDS; i++) {
      const x = centerX + ((i + 0.5) / SPECTRUM_BANDS) * halfW;
      const amp = this.smoothedSpectrum[i] * maxWaveHeight * (isMinimal ? 0.65 : 1);
      const y = hitLineY - amp;
      ctx.lineTo(x, y);
    }

    ctx.lineTo(width, hitLineY);
    ctx.closePath();
    ctx.fillStyle = waveGrad;
    ctx.fill();

    // Crisp luminous top crest stroke
    ctx.beginPath();
    for (let i = SPECTRUM_BANDS - 1; i >= 0; i--) {
      const x = centerX - ((i + 0.5) / SPECTRUM_BANDS) * halfW;
      const y = hitLineY - this.smoothedSpectrum[i] * maxWaveHeight * (isMinimal ? 0.65 : 1);
      if (i === SPECTRUM_BANDS - 1) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    for (let i = 0; i < SPECTRUM_BANDS; i++) {
      const x = centerX + ((i + 0.5) / SPECTRUM_BANDS) * halfW;
      const y = hitLineY - this.smoothedSpectrum[i] * maxWaveHeight * (isMinimal ? 0.65 : 1);
      ctx.lineTo(x, y);
    }

    ctx.lineWidth = isMinimal ? 1.1 : 1.75;
    ctx.strokeStyle = isMinimal
      ? rgba(CHAMPAGNE_RGB, 0.28 + this.smoothedLevels.rms * 0.25)
      : rgba(colors.hitLine, 0.34 + this.smoothedLevels.rms * 0.42);
    ctx.stroke();

    ctx.globalCompositeOperation = prevOp;
  }

  private drawSaberLaserBeams(
    ctx: CanvasRenderingContext2D,
    width: number,
    hitLineY: number,
    theme: VisualizerThemeDefinition,
    colors: ParsedThemeColors,
    config: VisualizerConfig,
  ): void {
    if (realtimeBus.activeKeys.size === 0) return;

    const glow = clamp(config.glowIntensity, 0.2, 1.5);
    const prevOp = ctx.globalCompositeOperation;
    ctx.globalCompositeOperation = 'lighter';

    for (const [midi, active] of realtimeBus.activeKeys) {
      const key = this.keyMap.get(midi);
      if (!key) continue;

      const cx = key.centerX * width;
      const kw = Math.max(8, key.width * width);
      const vel = clamp(active.velocity, 0.25, 1);
      const isLeft = (active.hand ?? (midi < 60 ? 'left' : 'right')) === 'left';
      const rgb = active.colorOverride
        ? parseHexColor(active.colorOverride)
        : isLeft
          ? colors.leftPrimary
          : colors.rightPrimary;
      const hex = active.colorOverride
        ? active.colorOverride
        : isLeft
          ? theme.leftHandGlow
          : theme.rightHandGlow;

      const beamHeight = hitLineY * (0.72 + vel * 0.28);
      const beamTop = Math.max(0, hitLineY - beamHeight);
      const beamW = kw * (1.2 + this.smoothedLevels.rms * 0.5);
      const alpha = (0.28 + vel * 0.34) * clamp(glow, 0.35, 1.4);

      // Wide outer laser sheath
      const outer = ctx.createLinearGradient(0, hitLineY, 0, beamTop);
      outer.addColorStop(0, rgba(rgb, alpha));
      outer.addColorStop(0.45, rgba(rgb, alpha * 0.35));
      outer.addColorStop(1, rgba(rgb, 0));
      ctx.fillStyle = outer;
      ctx.fillRect(cx - beamW * 0.5, beamTop, beamW, hitLineY - beamTop);

      // Hot razor-sharp inner laser core
      const coreW = Math.max(2, kw * 0.22);
      const core = ctx.createLinearGradient(0, hitLineY, 0, beamTop);
      core.addColorStop(0, rgba(WHITE_RGB, alpha * 1.1));
      core.addColorStop(0.5, rgba(mixRgb(rgb, WHITE_RGB, 0.65), alpha * 0.45));
      core.addColorStop(1, rgba(WHITE_RGB, 0));
      ctx.fillStyle = core;
      ctx.fillRect(cx - coreW * 0.5, beamTop, coreW, hitLineY - beamTop);

      // Base emitter flare
      this.particles.drawStarFlare(
        ctx,
        cx,
        hitLineY - 2,
        kw * 1.5,
        hex,
        0.55 + vel * 0.35,
        0,
      );
    }

    ctx.globalCompositeOperation = prevOp;
  }

  private drawGuideBeams(
    ctx: CanvasRenderingContext2D,
    width: number,
    hitLineY: number,
    theme: VisualizerThemeDefinition,
    colors: ParsedThemeColors,
    config: VisualizerConfig,
  ): void {
    const waiting = realtimeBus.isWaitingForUser;
    const pulse = 0.72 + 0.28 * Math.sin(this.clockSec * (waiting ? 6.2 : 3.8));
    const glow = clamp(config.glowIntensity, 0.3, 1.4);
    const prevOp = ctx.globalCompositeOperation;
    ctx.globalCompositeOperation = 'lighter';

    for (const midi of realtimeBus.expectedNotes) {
      const key = this.keyMap.get(midi);
      if (!key) continue;

      const x = key.x * width;
      const w = Math.max(6, key.width * width);
      const cx = key.centerX * width;
      const isLeft = midi < 60;
      const rgb = isLeft ? colors.leftGlow : colors.rightGlow;
      const hex = isLeft ? theme.leftHandGlow : theme.rightHandGlow;

      const beamAlpha = (waiting ? 0.26 : 0.16) * pulse * clamp(glow, 0.4, 1.3);
      const beamTop = hitLineY * (waiting ? 0.08 : 0.28);

      // Luminous vertical spotlight column guiding the player's eye
      const colGrad = ctx.createLinearGradient(0, hitLineY, 0, beamTop);
      colGrad.addColorStop(0, rgba(rgb, beamAlpha * 1.35));
      colGrad.addColorStop(0.42, rgba(rgb, beamAlpha * 0.42));
      colGrad.addColorStop(1, rgba(rgb, 0));
      ctx.fillStyle = colGrad;
      ctx.fillRect(x, beamTop, w, hitLineY - beamTop);

      // Crisp side rails of the guide lane
      ctx.strokeStyle = rgba(mixRgb(rgb, WHITE_RGB, 0.45), beamAlpha * 0.9);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 0.5, hitLineY);
      ctx.lineTo(x + 0.5, hitLineY - hitLineY * 0.35);
      ctx.moveTo(x + w - 0.5, hitLineY);
      ctx.lineTo(x + w - 0.5, hitLineY - hitLineY * 0.35);
      ctx.stroke();

      // Focused bouncing target chevron right above the key
      const bob = Math.sin(this.clockSec * 5.2) * 4;
      const tipY = hitLineY - 10 + bob;
      const chevronHalf = Math.min(w * 0.36, 9);
      ctx.strokeStyle = rgba(WHITE_RGB, (waiting ? 0.92 : 0.65) * pulse);
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - chevronHalf, tipY - chevronHalf * 0.75);
      ctx.lineTo(cx, tipY);
      ctx.lineTo(cx + chevronHalf, tipY - chevronHalf * 0.75);
      ctx.stroke();

      // Subtle glowing target bead on the hit-line
      this.particles.drawGlowOrb(
        ctx,
        cx,
        hitLineY - 2,
        w * (waiting ? 0.95 : 0.65),
        hex,
        (waiting ? 0.62 : 0.35) * pulse,
      );
    }

    ctx.globalCompositeOperation = prevOp;
  }

  private drawSongNotes(
    ctx: CanvasRenderingContext2D,
    width: number,
    hitLineY: number,
    song: Song,
    theme: VisualizerThemeDefinition,
    colors: ParsedThemeColors,
    config: VisualizerConfig,
  ): void {
    const notes = song.notes;
    if (notes.length === 0) return;

    const lookahead = clamp(config.lookaheadSeconds, 0.8, 6.0);
    const pixelsPerSecond = hitLineY / lookahead;
    const currentTime = Number.isFinite(realtimeBus.currentTime)
      ? realtimeBus.currentTime
      : 0;

    const minTime = currentTime - this.cachedMaxNoteDuration - 0.25;
    const maxTime = currentTime + lookahead + 0.25;
    const startIdx = lowerBoundNoteTime(notes, minTime);

    this.visibleWhiteIndices.length = 0;
    this.visibleBlackIndices.length = 0;

    for (let i = startIdx; i < notes.length; i++) {
      const n = notes[i];
      if (n.time > maxTime) break;
      if (n.time + n.duration < currentTime - 0.04) continue;
      const key = this.keyMap.get(n.midi);
      if (!key) continue;

      if (key.isBlack) {
        this.visibleBlackIndices.push(i);
      } else {
        this.visibleWhiteIndices.push(i);
      }
    }

    // Pass 1: White-key notes
    for (let j = 0; j < this.visibleWhiteIndices.length; j++) {
      const note = notes[this.visibleWhiteIndices[j]];
      const key = this.keyMap.get(note.midi);
      if (!key) continue;
      this.renderSongNote(
        ctx,
        note,
        key,
        width,
        hitLineY,
        currentTime,
        pixelsPerSecond,
        theme,
        colors,
        config,
      );
    }

    // Pass 2: Black-key notes cleanly layered on top
    for (let j = 0; j < this.visibleBlackIndices.length; j++) {
      const note = notes[this.visibleBlackIndices[j]];
      const key = this.keyMap.get(note.midi);
      if (!key) continue;
      this.renderSongNote(
        ctx,
        note,
        key,
        width,
        hitLineY,
        currentTime,
        pixelsPerSecond,
        theme,
        colors,
        config,
      );
    }
  }

  private renderSongNote(
    ctx: CanvasRenderingContext2D,
    note: NoteEvent,
    key: KeyGeometry,
    width: number,
    hitLineY: number,
    currentTime: number,
    pixelsPerSecond: number,
    theme: VisualizerThemeDefinition,
    colors: ParsedThemeColors,
    config: VisualizerConfig,
  ): void {
    const timeUntilStart = note.time - currentTime;
    const timeUntilEnd = note.time + Math.max(0.06, note.duration) - currentTime;

    const rawBottom = hitLineY - timeUntilStart * pixelsPerSecond;
    const rawTop = hitLineY - timeUntilEnd * pixelsPerSecond;

    const visibleBottom = Math.min(hitLineY, rawBottom);
    const visibleTop = Math.max(-12, rawTop);
    const h = Math.max(4, visibleBottom - visibleTop);
    if (visibleBottom <= 0 || visibleTop >= hitLineY) return;

    const rawW = key.width * width;
    const inset = key.isBlack
      ? Math.max(0.5, rawW * 0.04)
      : Math.max(1.2, rawW * 0.09);
    const x = key.x * width + inset;
    const w = Math.max(3, rawW - inset * 2);

    const isHit = realtimeBus.hitNoteIds.has(note.id);
    const isMissed = !isHit && realtimeBus.missedNoteIds.has(note.id);
    const isCrossing = timeUntilStart <= 0.025 && timeUntilEnd >= -0.02;
    const isActive = isCrossing || (isHit && timeUntilEnd >= -0.02);
    const proximity = clamp(1 - timeUntilStart / 0.42, 0, 1);

    const isLeft = note.hand === 'left';
    const primary = key.isBlack
      ? isLeft
        ? colors.leftBlack
        : colors.rightBlack
      : isLeft
        ? colors.leftPrimary
        : colors.rightPrimary;
    const glow = isLeft ? colors.leftGlow : colors.rightGlow;
    const primaryHex = isLeft ? theme.leftHandPrimary : theme.rightHandPrimary;
    const glowHex = isLeft ? theme.leftHandGlow : theme.rightHandGlow;

    this.drawStyledNoteBar(
      ctx,
      {
        x,
        y: visibleTop,
        w,
        h,
        isBlack: key.isBlack,
        isActive,
        isMissed,
        isRising: false,
        proximity,
        velocity: clamp(note.velocity, 0.25, 1),
        label: note.name || key.name,
        primary,
        glow,
        primaryHex,
        glowHex,
      },
      config,
    );
  }

  private drawLiveRibbons(
    ctx: CanvasRenderingContext2D,
    width: number,
    hitLineY: number,
    theme: VisualizerThemeDefinition,
    colors: ParsedThemeColors,
    config: VisualizerConfig,
  ): void {
    const lookahead = clamp(config.lookaheadSeconds, 0.8, 6.0);
    const riseSpeed = hitLineY / lookahead;

    // Two passes: white-key ribbons first, then black-key ribbons on top
    for (let pass = 0; pass < 2; pass++) {
      const renderBlack = pass === 1;
      for (let i = 0; i < this.liveRibbons.length; i++) {
        const ribbon = this.liveRibbons[i];
        const key = this.keyMap.get(ribbon.midi);
        if (!key || key.isBlack !== renderBlack) continue;

        const yTop = hitLineY - (this.clockSec - ribbon.startClockSec) * riseSpeed;
        const yBottom =
          ribbon.endClockSec === null
            ? hitLineY
            : hitLineY - (this.clockSec - ribbon.endClockSec) * riseSpeed;

        const visibleTop = Math.max(-12, yTop);
        const visibleBottom = Math.min(hitLineY, yBottom);
        if (visibleBottom <= 0 || visibleTop >= hitLineY) continue;
        const h = Math.max(6, visibleBottom - visibleTop);

        const rawW = key.width * width;
        const inset = key.isBlack
          ? Math.max(0.5, rawW * 0.04)
          : Math.max(1.2, rawW * 0.09);
        const x = key.x * width + inset;
        const w = Math.max(3, rawW - inset * 2);

        const isLeft = ribbon.hand === 'left';
        let primary: RgbColor;
        let glow: RgbColor;
        let primaryHex: string;
        let glowHex: string;

        if (ribbon.colorOverride) {
          const parsed = parseHexColor(ribbon.colorOverride);
          primary = key.isBlack ? deepenForBlackKey(parsed) : parsed;
          glow = mixRgb(parsed, WHITE_RGB, 0.45);
          primaryHex = ribbon.colorOverride;
          glowHex = ribbon.colorOverride;
        } else {
          primary = key.isBlack
            ? isLeft
              ? colors.leftBlack
              : colors.rightBlack
            : isLeft
              ? colors.leftPrimary
              : colors.rightPrimary;
          glow = isLeft ? colors.leftGlow : colors.rightGlow;
          primaryHex = isLeft ? theme.leftHandPrimary : theme.rightHandPrimary;
          glowHex = isLeft ? theme.leftHandGlow : theme.rightHandGlow;
        }

        const isHeld = ribbon.endClockSec === null;
        this.drawStyledNoteBar(
          ctx,
          {
            x,
            y: visibleTop,
            w,
            h,
            isBlack: key.isBlack,
            isActive: isHeld,
            isMissed: false,
            isRising: true,
            proximity: isHeld ? 1 : clamp(1 - (hitLineY - visibleBottom) / 140, 0, 1),
            velocity: ribbon.velocity,
            label: ribbon.name,
            primary,
            glow,
            primaryHex,
            glowHex,
          },
          config,
        );
      }
    }
  }

  private drawStyledNoteBar(
    ctx: CanvasRenderingContext2D,
    bar: DrawBarParams,
    config: VisualizerConfig,
  ): void {
    const style = config.styleMode;
    const glowScale = clamp(config.glowIntensity, 0, 1.5);
    const opacity = bar.isMissed ? 0.26 : 1;
    const activeBoost = bar.isActive ? 1.28 : 1 + bar.proximity * 0.16;

    ctx.save();
    if (opacity < 1) {
      ctx.globalAlpha = opacity;
    }

    if (style === 'saber-pulse') {
      this.drawSaberBar(ctx, bar, glowScale, activeBoost);
    } else if (style === 'aurora-ribbons') {
      this.drawAuroraBar(ctx, bar, glowScale, activeBoost);
    } else if (style === 'starburst-galaxies') {
      this.drawGalaxyBar(ctx, bar, glowScale, activeBoost);
    } else if (style === 'minimal-concert') {
      this.drawMinimalConcertBar(ctx, bar, glowScale, activeBoost);
    } else {
      this.drawWaterfallBar(ctx, bar, glowScale, activeBoost);
    }

    // Optional crisp note-name label inside the bar
    if (config.showNoteLabelsOnBars && !bar.isMissed && bar.w >= 13 && bar.h >= 16) {
      const fontSize = Math.max(8, Math.min(11, Math.floor(bar.w * 0.56)));
      ctx.font = `700 ${fontSize}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const labelY = bar.isRising
        ? bar.y + Math.min(bar.h * 0.5, 13)
        : bar.y + bar.h - Math.min(bar.h * 0.5, 13);

      // High-contrast subtle dark shadow pill behind text for effortless legibility
      ctx.fillStyle = 'rgba(4, 7, 18, 0.58)';
      ctx.fillText(bar.label, bar.x + bar.w * 0.5, labelY + 0.8);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
      ctx.fillText(bar.label, bar.x + bar.w * 0.5, labelY);
    }

    ctx.restore();
  }

  /**
   * Style 1: Classic Rousseau / MIDIVisualizer rounded neon waterfall bar
   * with layered additive aura, inner specular tube, and impact flare.
   */
  private drawWaterfallBar(
    ctx: CanvasRenderingContext2D,
    bar: DrawBarParams,
    glowScale: number,
    activeBoost: number,
  ): void {
    const radius = Math.min(6, bar.w * 0.42, bar.h * 0.42);
    const brightCore = mixRgb(bar.glow, WHITE_RGB, bar.isActive ? 0.65 : 0.42);

    // 1. Soft additive outer bloom (fast vector layers — zero slow shadowBlur)
    if (glowScale > 0.05 && !bar.isMissed) {
      const pad = (bar.isActive ? 6 : 3.5) * glowScale;
      const prevOp = ctx.globalCompositeOperation;
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = rgba(
        bar.glow,
        (bar.isActive ? 0.24 : 0.12) * glowScale * activeBoost,
      );
      traceRoundedRect(ctx, bar.x - pad, bar.y - pad * 0.6, bar.w + pad * 2, bar.h + pad * 1.2, radius + pad * 0.6);
      ctx.fill();
      ctx.globalCompositeOperation = prevOp;
    }

    // 2. Main luminous body with rich vertical gradient
    const bodyGrad = ctx.createLinearGradient(bar.x, bar.y, bar.x, bar.y + bar.h);
    if (bar.isRising) {
      bodyGrad.addColorStop(0, rgba(bar.primary, 0.72));
      bodyGrad.addColorStop(0.7, rgba(bar.primary, 0.94));
      bodyGrad.addColorStop(1, rgba(brightCore, 1));
    } else {
      bodyGrad.addColorStop(0, rgba(mixRgb(bar.primary, WHITE_RGB, 0.08), 0.84));
      bodyGrad.addColorStop(0.75, rgba(bar.primary, 0.96));
      bodyGrad.addColorStop(1, rgba(brightCore, 1));
    }
    ctx.fillStyle = bodyGrad;
    traceRoundedRect(ctx, bar.x, bar.y, bar.w, bar.h, radius);
    ctx.fill();

    // 3. Inner specular core tube (iconic neon glass depth)
    if (bar.w >= 6 && bar.h >= 8) {
      const coreW = Math.max(2, bar.w * 0.36);
      const coreX = bar.x + (bar.w - coreW) * 0.5;
      const coreGrad = ctx.createLinearGradient(coreX, bar.y, coreX + coreW, bar.y);
      coreGrad.addColorStop(0, rgba(WHITE_RGB, 0));
      coreGrad.addColorStop(0.5, rgba(WHITE_RGB, bar.isActive ? 0.55 : 0.32));
      coreGrad.addColorStop(1, rgba(WHITE_RGB, 0));
      ctx.fillStyle = coreGrad;
      traceRoundedRect(ctx, coreX, bar.y + 1.5, coreW, Math.max(2, bar.h - 3), coreW * 0.5);
      ctx.fill();
    }

    // 4. Crisp luminous rim (extra crisp bright rim on black keys for distinction)
    ctx.lineWidth = bar.isBlack ? 1.25 : 0.9;
    ctx.strokeStyle = rgba(
      bar.isBlack ? mixRgb(bar.glow, WHITE_RGB, 0.55) : bar.glow,
      bar.isActive ? 0.95 : bar.isBlack ? 0.75 : 0.52,
    );
    traceRoundedRect(ctx, bar.x + 0.5, bar.y + 0.5, Math.max(1, bar.w - 1), Math.max(1, bar.h - 1), radius);
    ctx.stroke();

    // 5. Incandescent drop-in glow orb right at the leading edge when active
    if (bar.isActive && glowScale > 0.1) {
      const prevOp = ctx.globalCompositeOperation;
      ctx.globalCompositeOperation = 'lighter';
      this.particles.drawGlowOrb(
        ctx,
        bar.x + bar.w * 0.5,
        bar.y + bar.h,
        bar.w * 1.15 * clamp(glowScale, 0.5, 1.4),
        bar.glowHex,
        0.58,
      );
      ctx.globalCompositeOperation = prevOp;
    }
  }

  /**
   * Style 2: Saber Pulse — chamfered segmented electric plasma bars
   * with glowing plasma bands and high-voltage rim.
   */
  private drawSaberBar(
    ctx: CanvasRenderingContext2D,
    bar: DrawBarParams,
    glowScale: number,
    activeBoost: number,
  ): void {
    const chamfer = Math.min(4, bar.w * 0.3, bar.h * 0.3);

    // Outer plasma halo
    if (glowScale > 0.05 && !bar.isMissed) {
      const pad = (bar.isActive ? 5 : 3) * glowScale;
      const prevOp = ctx.globalCompositeOperation;
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = rgba(bar.glow, (bar.isActive ? 0.28 : 0.14) * glowScale * activeBoost);
      traceChamferedRect(ctx, bar.x - pad, bar.y - pad * 0.5, bar.w + pad * 2, bar.h + pad, chamfer + 2);
      ctx.fill();
      ctx.globalCompositeOperation = prevOp;
    }

    // Dark-core high-contrast plasma interior
    const darkCore = mixRgb(bar.primary, { r: 8, g: 10, b: 22 }, bar.isActive ? 0.18 : 0.42);
    const grad = ctx.createLinearGradient(bar.x, bar.y, bar.x + bar.w, bar.y);
    grad.addColorStop(0, rgba(bar.primary, 0.94));
    grad.addColorStop(0.5, rgba(darkCore, 0.92));
    grad.addColorStop(1, rgba(bar.primary, 0.94));
    ctx.fillStyle = grad;
    traceChamferedRect(ctx, bar.x, bar.y, bar.w, bar.h, chamfer);
    ctx.fill();

    // Segmented electric energy scan-bands inside the plasma bar
    if (bar.h >= 12) {
      const segStep = 9;
      ctx.fillStyle = rgba(mixRgb(bar.glow, WHITE_RGB, 0.5), bar.isActive ? 0.55 : 0.3);
      for (let sy = bar.y + 4; sy < bar.y + bar.h - 4; sy += segStep) {
        ctx.fillRect(bar.x + 2, sy, Math.max(1, bar.w - 4), 2.5);
      }
    }

    // Hot white-plasma leading edge cap
    const capH = Math.min(5, bar.h * 0.4);
    ctx.fillStyle = rgba(WHITE_RGB, bar.isActive ? 0.98 : 0.78);
    ctx.fillRect(bar.x + 1, bar.y + bar.h - capH, Math.max(1, bar.w - 2), capH);

    // Razor neon outline
    ctx.lineWidth = bar.isBlack ? 1.5 : 1.2;
    ctx.strokeStyle = rgba(mixRgb(bar.glow, WHITE_RGB, bar.isActive ? 0.65 : 0.3), 0.95);
    traceChamferedRect(ctx, bar.x + 0.5, bar.y + 0.5, Math.max(1, bar.w - 1), Math.max(1, bar.h - 1), chamfer);
    ctx.stroke();
  }

  /**
   * Style 3: Aurora Ribbons — silky luminous notes with tapered comet trails
   * and flowing organic inner shimmer.
   */
  private drawAuroraBar(
    ctx: CanvasRenderingContext2D,
    bar: DrawBarParams,
    glowScale: number,
    activeBoost: number,
  ): void {
    const cx = bar.x + bar.w * 0.5;
    const prevOp = ctx.globalCompositeOperation;

    // 1. Soft tapered comet tail trailing behind the note
    const tailLength = Math.min(115, 32 + bar.h * 0.45 + bar.velocity * 38);
    if (!bar.isMissed && glowScale > 0.05) {
      ctx.globalCompositeOperation = 'lighter';
      const tailTop = bar.y - tailLength;
      const tailGrad = ctx.createLinearGradient(0, tailTop, 0, bar.y + Math.min(14, bar.h * 0.3));
      tailGrad.addColorStop(0, rgba(bar.glow, 0));
      tailGrad.addColorStop(0.65, rgba(bar.primary, 0.18 * glowScale));
      tailGrad.addColorStop(1, rgba(bar.glow, 0.36 * glowScale));
      ctx.fillStyle = tailGrad;
      ctx.beginPath();
      ctx.moveTo(cx, tailTop);
      ctx.quadraticCurveTo(cx - bar.w * 0.52, bar.y - tailLength * 0.25, bar.x, bar.y + 4);
      ctx.lineTo(bar.x + bar.w, bar.y + 4);
      ctx.quadraticCurveTo(cx + bar.w * 0.52, bar.y - tailLength * 0.25, cx, tailTop);
      ctx.closePath();
      ctx.fill();
      ctx.globalCompositeOperation = prevOp;
    }

    // 2. Silky rounded ribbon body with ethereal translucent gradient
    const radius = Math.min(bar.w * 0.5, bar.h * 0.5, 9);
    const bodyGrad = ctx.createLinearGradient(bar.x, bar.y, bar.x, bar.y + bar.h);
    bodyGrad.addColorStop(0, rgba(bar.primary, 0.55));
    bodyGrad.addColorStop(0.55, rgba(mixRgb(bar.primary, bar.glow, 0.45), 0.88));
    bodyGrad.addColorStop(1, rgba(mixRgb(bar.glow, WHITE_RGB, 0.58), 0.98));
    ctx.fillStyle = bodyGrad;
    traceRoundedRect(ctx, bar.x, bar.y, bar.w, bar.h, radius);
    ctx.fill();

    // 3. Flowing sinusoidal inner silk filament
    if (bar.h >= 14 && bar.w >= 5) {
      ctx.strokeStyle = rgba(WHITE_RGB, bar.isActive ? 0.72 : 0.45);
      ctx.lineWidth = Math.max(1.2, bar.w * 0.14);
      ctx.beginPath();
      const steps = Math.min(14, Math.max(4, Math.floor(bar.h / 10)));
      const sway = bar.w * 0.16;
      for (let s = 0; s <= steps; s++) {
        const frac = s / steps;
        const py = bar.y + frac * bar.h;
        const px = cx + Math.sin(py * 0.065 + this.clockSec * 5 + bar.x * 0.04) * sway;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    // 4. Soft radiant comet head orb
    if (!bar.isMissed && glowScale > 0.08) {
      ctx.globalCompositeOperation = 'lighter';
      this.particles.drawGlowOrb(
        ctx,
        cx,
        bar.y + bar.h - Math.min(4, bar.h * 0.35),
        bar.w * (bar.isActive ? 1.35 : 0.85) * clamp(glowScale * activeBoost * 0.85, 0.35, 1.4),
        bar.glowHex,
        bar.isActive ? 0.68 : 0.38,
      );
      ctx.globalCompositeOperation = prevOp;
    }
  }

  /**
   * Style 4: Starburst Galaxies — crystalline faceted gem capsules
   * with diagonal prism sheen and star-point tip glints.
   */
  private drawGalaxyBar(
    ctx: CanvasRenderingContext2D,
    bar: DrawBarParams,
    glowScale: number,
    activeBoost: number,
  ): void {
    const cx = bar.x + bar.w * 0.5;
    const chamfer = Math.min(bar.w * 0.45, bar.h * 0.38, 7);

    // Outer celestial glow
    if (glowScale > 0.05 && !bar.isMissed) {
      const pad = (bar.isActive ? 5.5 : 3) * glowScale;
      const prevOp = ctx.globalCompositeOperation;
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = rgba(bar.glow, (bar.isActive ? 0.25 : 0.12) * glowScale * activeBoost);
      traceChamferedRect(ctx, bar.x - pad, bar.y - pad * 0.6, bar.w + pad * 2, bar.h + pad * 1.2, chamfer + 2);
      ctx.fill();
      ctx.globalCompositeOperation = prevOp;
    }

    // Crystalline translucent gem body
    const crystalGrad = ctx.createLinearGradient(bar.x, bar.y, bar.x + bar.w, bar.y + bar.h);
    crystalGrad.addColorStop(0, rgba(mixRgb(bar.primary, WHITE_RGB, 0.26), 0.92));
    crystalGrad.addColorStop(0.48, rgba(bar.primary, 0.86));
    crystalGrad.addColorStop(1, rgba(mixRgb(bar.glow, WHITE_RGB, 0.52), 0.98));
    ctx.fillStyle = crystalGrad;
    traceChamferedRect(ctx, bar.x, bar.y, bar.w, bar.h, chamfer);
    ctx.fill();

    // Diagonal crystal facet highlight plane
    if (bar.w >= 6 && bar.h >= 10) {
      ctx.fillStyle = rgba(WHITE_RGB, bar.isActive ? 0.36 : 0.2);
      ctx.beginPath();
      ctx.moveTo(cx, bar.y + 1);
      ctx.lineTo(bar.x + bar.w - 1, bar.y + chamfer + 1);
      ctx.lineTo(cx, bar.y + bar.h * 0.6);
      ctx.lineTo(bar.x + 1, bar.y + chamfer + 1);
      ctx.closePath();
      ctx.fill();

      // Central crystal spine line
      ctx.strokeStyle = rgba(WHITE_RGB, 0.42);
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(cx, bar.y + 2);
      ctx.lineTo(cx, bar.y + bar.h - 2);
      ctx.stroke();
    }

    // Starlight rim
    ctx.lineWidth = bar.isBlack ? 1.3 : 1;
    ctx.strokeStyle = rgba(mixRgb(bar.glow, WHITE_RGB, 0.6), bar.isActive ? 0.95 : 0.72);
    traceChamferedRect(ctx, bar.x + 0.5, bar.y + 0.5, Math.max(1, bar.w - 1), Math.max(1, bar.h - 1), chamfer);
    ctx.stroke();

    // Radiant star-point glint at the crystal tip when approaching or hitting
    if (!bar.isMissed && glowScale > 0.1 && (bar.isActive || bar.proximity > 0.35)) {
      const prevOp = ctx.globalCompositeOperation;
      ctx.globalCompositeOperation = 'lighter';
      this.particles.drawStarFlare(
        ctx,
        cx,
        bar.y + bar.h,
        bar.w * (bar.isActive ? 1.55 : 0.95) * clamp(glowScale, 0.5, 1.3),
        bar.isActive ? '#ffffff' : bar.glowHex,
        bar.isActive ? 0.85 : bar.proximity * 0.55,
        this.clockSec * 1.1,
      );
      ctx.globalCompositeOperation = prevOp;
    }
  }

  /**
   * Style 5: Minimal Concert — sleek architectural frosted glass bars
   * with warm champagne-gold & brushed-silver edge refraction.
   */
  private drawMinimalConcertBar(
    ctx: CanvasRenderingContext2D,
    bar: DrawBarParams,
    glowScale: number,
    activeBoost: number,
  ): void {
    const radius = Math.min(3.5, bar.w * 0.3, bar.h * 0.3);
    const glassTint = mixRgb(bar.primary, bar.isBlack ? SILVER_RGB : CHAMPAGNE_RGB, 0.46);
    const metallicRim = bar.isBlack ? SILVER_RGB : CHAMPAGNE_RGB;

    // Restrained warm contact halo when active
    if (bar.isActive && glowScale > 0.1 && !bar.isMissed) {
      const prevOp = ctx.globalCompositeOperation;
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = rgba(metallicRim, 0.16 * glowScale * activeBoost);
      traceRoundedRect(ctx, bar.x - 2.5, bar.y - 1.5, bar.w + 5, bar.h + 3, radius + 2);
      ctx.fill();
      ctx.globalCompositeOperation = prevOp;
    }

    // Frosted architectural glass fill
    const glassGrad = ctx.createLinearGradient(bar.x, bar.y, bar.x + bar.w, bar.y);
    glassGrad.addColorStop(0, rgba(glassTint, bar.isActive ? 0.78 : 0.52));
    glassGrad.addColorStop(0.32, rgba(mixRgb(glassTint, WHITE_RGB, 0.32), bar.isActive ? 0.92 : 0.68));
    glassGrad.addColorStop(1, rgba(glassTint, bar.isActive ? 0.72 : 0.42));
    ctx.fillStyle = glassGrad;
    traceRoundedRect(ctx, bar.x, bar.y, bar.w, bar.h, radius);
    ctx.fill();

    // Subtle glass specular bevel along left edge
    if (bar.w >= 5 && bar.h >= 6) {
      ctx.fillStyle = rgba(WHITE_RGB, bar.isActive ? 0.42 : 0.22);
      ctx.fillRect(bar.x + 1.5, bar.y + 1.5, Math.max(1, bar.w * 0.18), Math.max(1, bar.h - 3));
    }

    // Crisp 1px architectural hairline metallic border
    ctx.lineWidth = 1;
    ctx.strokeStyle = rgba(metallicRim, bar.isActive ? 0.95 : bar.isBlack ? 0.72 : 0.54);
    traceRoundedRect(ctx, bar.x + 0.5, bar.y + 0.5, Math.max(1, bar.w - 1), Math.max(1, bar.h - 1), radius);
    ctx.stroke();
  }

  private drawKeyReflections(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    hitLineY: number,
    song: Song | null,
    theme: VisualizerThemeDefinition,
    colors: ParsedThemeColors,
    config: VisualizerConfig,
  ): void {
    const glow = clamp(config.glowIntensity, 0, 1.5);
    if (glow <= 0.03) return;

    const prevOp = ctx.globalCompositeOperation;
    ctx.globalCompositeOperation = 'lighter';
    const isMinimal = config.styleMode === 'minimal-concert';
    const spillHeight = Math.min(isMinimal ? 44 : 68, height * 0.18);

    // 1. Pre-impact anticipation reflection for notes within 0.38s of striking the keys
    if (song && song.notes.length > 0) {
      const currentTime = Number.isFinite(realtimeBus.currentTime)
        ? realtimeBus.currentTime
        : 0;
      const startIdx = lowerBoundNoteTime(song.notes, currentTime - 0.05);
      for (let i = startIdx; i < song.notes.length; i++) {
        const n = song.notes[i];
        const dtStart = n.time - currentTime;
        if (dtStart > 0.38) break;
        if (dtStart < -0.02) continue;

        const key = this.keyMap.get(n.midi);
        if (!key) continue;
        const prox = clamp(1 - dtStart / 0.38, 0, 1);
        const proxSq = prox * prox;
        const x = key.x * width;
        const w = Math.max(5, key.width * width);
        const rgb = isMinimal
          ? CHAMPAGNE_RGB
          : n.hand === 'left'
            ? colors.leftGlow
            : colors.rightGlow;

        const reflH = spillHeight * (0.35 + proxSq * 0.55);
        const grad = ctx.createLinearGradient(0, hitLineY, 0, hitLineY - reflH);
        grad.addColorStop(0, rgba(rgb, proxSq * 0.24 * glow));
        grad.addColorStop(1, rgba(rgb, 0));
        ctx.fillStyle = grad;
        ctx.fillRect(x - 1, hitLineY - reflH, w + 2, reflH);
      }
    }

    // 2. Vibrant upward piano-key light spill directly above every currently pressed key
    for (const [midi, active] of realtimeBus.activeKeys) {
      const key = this.keyMap.get(midi);
      if (!key) continue;

      const x = key.x * width;
      const w = Math.max(6, key.width * width);
      const cx = key.centerX * width;
      const vel = clamp(active.velocity, 0.25, 1);
      const isLeft = (active.hand ?? (midi < 60 ? 'left' : 'right')) === 'left';

      const rgb = active.colorOverride
        ? parseHexColor(active.colorOverride)
        : isMinimal
          ? CHAMPAGNE_RGB
          : isLeft
            ? colors.leftPrimary
            : colors.rightPrimary;
      const hex = active.colorOverride
        ? active.colorOverride
        : isMinimal
          ? '#f5e6c8'
          : isLeft
            ? theme.leftHandGlow
            : theme.rightHandGlow;

      const grad = ctx.createLinearGradient(0, hitLineY, 0, hitLineY - spillHeight);
      grad.addColorStop(0, rgba(mixRgb(rgb, WHITE_RGB, 0.38), (0.38 + vel * 0.28) * glow));
      grad.addColorStop(0.45, rgba(rgb, (0.16 + vel * 0.12) * glow));
      grad.addColorStop(1, rgba(rgb, 0));
      ctx.fillStyle = grad;
      ctx.fillRect(x - w * 0.15, hitLineY - spillHeight, w * 1.3, spillHeight);

      // Soft contact orb right on the piano keybed edge
      this.particles.drawGlowOrb(
        ctx,
        cx,
        hitLineY,
        w * (isMinimal ? 0.85 : 1.25) * clamp(glow, 0.5, 1.35),
        hex,
        (isMinimal ? 0.42 : 0.65) * (0.65 + vel * 0.35),
      );
    }

    ctx.globalCompositeOperation = prevOp;
  }

  private drawHitLine(
    ctx: CanvasRenderingContext2D,
    width: number,
    hitLineY: number,
    colors: ParsedThemeColors,
    config: VisualizerConfig,
  ): void {
    const glow = clamp(config.glowIntensity, 0, 1.5);
    const style = config.styleMode;
    const activity = Math.min(1, realtimeBus.activeKeys.size * 0.18 + this.smoothedLevels.peak * 0.8);
    const prevOp = ctx.globalCompositeOperation;
    ctx.globalCompositeOperation = 'lighter';

    if (style === 'minimal-concert') {
      // Hairline warm champagne-silver studio rule
      const haze = ctx.createLinearGradient(0, hitLineY - 10, 0, hitLineY + 3);
      haze.addColorStop(0, 'rgba(0,0,0,0)');
      haze.addColorStop(0.75, rgba(CHAMPAGNE_RGB, (0.22 + activity * 0.22) * glow));
      haze.addColorStop(1, rgba(WHITE_RGB, 0.45));
      ctx.fillStyle = haze;
      ctx.fillRect(0, hitLineY - 10, width, 13);

      ctx.strokeStyle = rgba(CHAMPAGNE_RGB, 0.65 + activity * 0.3);
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(0, hitLineY + 0.5);
      ctx.lineTo(width, hitLineY + 0.5);
      ctx.stroke();

      ctx.globalCompositeOperation = prevOp;
      return;
    }

    // Soft upward bloom strip along entire keybed
    const bloomH = (style === 'saber-pulse' ? 22 : 16) * (0.75 + glow * 0.4);
    const strip = ctx.createLinearGradient(0, hitLineY - bloomH, 0, hitLineY + 3);
    strip.addColorStop(0, rgba(colors.hitLine, 0));
    strip.addColorStop(0.72, rgba(colors.hitLine, (0.26 + activity * 0.28) * glow));
    strip.addColorStop(1, rgba(mixRgb(colors.hitLine, WHITE_RGB, 0.65), (0.65 + activity * 0.3) * glow));
    ctx.fillStyle = strip;
    ctx.fillRect(0, hitLineY - bloomH, width, bloomH + 3);

    if (style === 'saber-pulse') {
      // High-voltage oscillating plasma wave along hit-line (MIDIVisualizer wave_noise style)
      const waveData = realtimeBus.waveformData;
      const segments = 96;
      const amp = (2.5 + activity * 7.5) * clamp(glow, 0.4, 1.4);

      ctx.beginPath();
      for (let i = 0; i <= segments; i++) {
        const nx = i / segments;
        const x = nx * width;
        const sampleIdx = Math.min(waveData.length - 1, Math.floor(nx * waveData.length));
        const sample = realtimeBus.hasAudioSignal ? (waveData[sampleIdx] - 128) / 128 : 0;
        const jitter =
          Math.sin(nx * 42 + this.clockSec * 22) * 0.45 +
          Math.sin(nx * 19 - this.clockSec * 14) * 0.55;
        const y = hitLineY - Math.abs(sample * amp * 1.4 + jitter * amp * (0.25 + activity * 0.75));
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = rgba(colors.hitLine, 0.65 + activity * 0.35);
      ctx.lineWidth = 3.2;
      ctx.stroke();

      ctx.strokeStyle = rgba(WHITE_RGB, 0.88);
      ctx.lineWidth = 1.25;
      ctx.stroke();
    } else {
      // Crisp glowing neon energy laser line with shimmering core
      const lineGrad = ctx.createLinearGradient(0, 0, width, 0);
      lineGrad.addColorStop(0, rgba(colors.leftPrimary, 0.78));
      lineGrad.addColorStop(0.32, rgba(colors.hitLine, 0.96));
      lineGrad.addColorStop(0.5, rgba(mixRgb(colors.hitLine, WHITE_RGB, 0.6), 1));
      lineGrad.addColorStop(0.68, rgba(colors.rightPrimary, 0.96));
      lineGrad.addColorStop(1, rgba(colors.rightGlow, 0.78));

      ctx.strokeStyle = lineGrad;
      ctx.lineWidth = 2.4 + activity * 1.1;
      ctx.beginPath();
      ctx.moveTo(0, hitLineY);
      ctx.lineTo(width, hitLineY);
      ctx.stroke();

      // Hot white filament right at the key contact seam
      ctx.strokeStyle = rgba(WHITE_RGB, 0.55 + activity * 0.4);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, hitLineY + 0.5);
      ctx.lineTo(width, hitLineY + 0.5);
      ctx.stroke();
    }

    ctx.globalCompositeOperation = prevOp;
  }
}
