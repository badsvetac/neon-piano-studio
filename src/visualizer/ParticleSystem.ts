import type { AudioLevels } from '../types/audio';
import type { ActiveKeyState, HitQuality } from '../types/gameplay';
import type {
  KeyGeometry,
  ParticleBurstEvent,
  VisualizerConfig,
  VisualizerStyleMode,
} from '../types/visualizer';
import {
  mixRgb,
  parseHexColor,
  rgba,
  type RgbColor,
  type VisualizerThemeDefinition,
} from './themes';

type SpriteKind = 'orb' | 'star' | 'wisp';
type ParticleKind = 'spark' | 'ember' | 'wisp' | 'star' | 'dust';

interface Particle {
  active: boolean;
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  age: number;
  life: number;
  color: string;
  alpha: number;
  phase: number;
  turbulence: number;
  drag: number;
  gravity: number;
  rotation: number;
  vRot: number;
  twinkleSpeed: number;
}

interface ImpactFlash {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  age: number;
  life: number;
  color: string;
  coreColor: string;
  alpha: number;
  hasRays: boolean;
  rotation: number;
}

interface ShockwaveRing {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  age: number;
  life: number;
  color: string;
  rgb: RgbColor;
  lineWidth: number;
  alpha: number;
  aspectY: number;
}

const PARTICLE_POOL_SIZE = 450;
const FLASH_POOL_SIZE = 96;
const SHOCKWAVE_POOL_SIZE = 48;
const MAX_SPRITE_CACHE_SIZE = 96;
const SPRITE_SIZE = 64;

const WHITE_RGB: RgbColor = { r: 255, g: 255, b: 255 };
const FORGIVEN_AMBER = '#fbbf24';
const FORGIVEN_EMERALD = '#34d399';
const MINIMAL_CHAMPAGNE = '#f5e6c8';
const MINIMAL_SILVER = '#e2e8f0';

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return v < min ? min : v > max ? max : v;
}

function createEmptyParticle(): Particle {
  return {
    active: false,
    kind: 'spark',
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    size: 4,
    age: 0,
    life: 1,
    color: '#ffffff',
    alpha: 1,
    phase: 0,
    turbulence: 0,
    drag: 0.98,
    gravity: 0,
    rotation: 0,
    vRot: 0,
    twinkleSpeed: 0,
  };
}

function createEmptyFlash(): ImpactFlash {
  return {
    active: false,
    x: 0,
    y: 0,
    radius: 10,
    maxRadius: 40,
    age: 0,
    life: 0.35,
    color: '#ffffff',
    coreColor: '#ffffff',
    alpha: 1,
    hasRays: false,
    rotation: 0,
  };
}

function createEmptyShockwave(): ShockwaveRing {
  return {
    active: false,
    x: 0,
    y: 0,
    radius: 6,
    maxRadius: 90,
    age: 0,
    life: 0.5,
    color: '#ffffff',
    rgb: { r: 255, g: 255, b: 255 },
    lineWidth: 2,
    alpha: 0.85,
    aspectY: 0.35,
  };
}

/**
 * Offscreen sprite cache for ultra-fast additive Canvas 2D glow rendering.
 * Pre-renders radial bloom orbs, 4-point starburst flares, and soft smoke wisps
 * so drawing hundreds of additive particles stays locked at 60fps.
 */
class GlowSpriteBank {
  private readonly cache = new Map<string, HTMLCanvasElement>();

  getSprite(kind: SpriteKind, hexColor: string): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;

    const key = `${kind}:${hexColor}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    if (this.cache.size >= MAX_SPRITE_CACHE_SIZE) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = SPRITE_SIZE;
    canvas.height = SPRITE_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const rgb = parseHexColor(hexColor);
    const hotCore = mixRgb(rgb, WHITE_RGB, 0.72);
    const half = SPRITE_SIZE * 0.5;

    if (kind === 'orb') {
      const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
      grad.addColorStop(0, rgba(WHITE_RGB, 1));
      grad.addColorStop(0.16, rgba(hotCore, 0.94));
      grad.addColorStop(0.42, rgba(rgb, 0.52));
      grad.addColorStop(0.74, rgba(rgb, 0.14));
      grad.addColorStop(1, rgba(rgb, 0));
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
    } else if (kind === 'wisp') {
      const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
      grad.addColorStop(0, rgba(rgb, 0.34));
      grad.addColorStop(0.38, rgba(rgb, 0.16));
      grad.addColorStop(0.75, rgba(rgb, 0.05));
      grad.addColorStop(1, rgba(rgb, 0));
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
    } else {
      // 4-point radiant starburst flare
      const halo = ctx.createRadialGradient(half, half, 0, half, half, half * 0.85);
      halo.addColorStop(0, rgba(WHITE_RGB, 0.98));
      halo.addColorStop(0.2, rgba(hotCore, 0.7));
      halo.addColorStop(0.55, rgba(rgb, 0.2));
      halo.addColorStop(1, rgba(rgb, 0));
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);

      // Horizontal and vertical tapered flare spikes
      ctx.save();
      ctx.translate(half, half);
      for (let i = 0; i < 2; i++) {
        ctx.save();
        if (i === 1) ctx.rotate(Math.PI * 0.5);
        const spike = ctx.createLinearGradient(-half, 0, half, 0);
        spike.addColorStop(0, rgba(rgb, 0));
        spike.addColorStop(0.32, rgba(rgb, 0.32));
        spike.addColorStop(0.5, rgba(WHITE_RGB, 0.96));
        spike.addColorStop(0.68, rgba(rgb, 0.32));
        spike.addColorStop(1, rgba(rgb, 0));
        ctx.fillStyle = spike;
        ctx.beginPath();
        ctx.moveTo(-half, 0);
        ctx.quadraticCurveTo(0, -3.2, half, 0);
        ctx.quadraticCurveTo(0, 3.2, -half, 0);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    this.cache.set(key, canvas);
    return canvas;
  }

  clear(): void {
    this.cache.clear();
  }
}

export class ParticleSystem {
  private readonly particles: Particle[];
  private readonly flashes: ImpactFlash[];
  private readonly shockwaves: ShockwaveRing[];
  private readonly sprites = new GlowSpriteBank();
  private readonly heldSpawnBudget = new Map<number, number>();

  private particleCursor = 0;
  private flashCursor = 0;
  private shockwaveCursor = 0;
  private ambientBudget = 0;
  private elapsedSec = 0;

  constructor() {
    this.particles = Array.from({ length: PARTICLE_POOL_SIZE }, createEmptyParticle);
    this.flashes = Array.from({ length: FLASH_POOL_SIZE }, createEmptyFlash);
    this.shockwaves = Array.from({ length: SHOCKWAVE_POOL_SIZE }, createEmptyShockwave);
  }

  /**
   * Shared fast offscreen radial glow draw helper for CanvasRenderer
   * (zero per-frame canvas allocations).
   */
  drawGlowOrb(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    hexColor: string,
    alpha: number,
  ): void {
    if (radius <= 0.5 || alpha <= 0.005) return;
    const sprite = this.sprites.getSprite('orb', hexColor);
    if (!sprite) return;
    const prevAlpha = ctx.globalAlpha;
    ctx.globalAlpha = prevAlpha * clamp(alpha, 0, 1);
    ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
    ctx.globalAlpha = prevAlpha;
  }

  drawStarFlare(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    hexColor: string,
    alpha: number,
    rotation = 0,
  ): void {
    if (radius <= 0.5 || alpha <= 0.005) return;
    const sprite = this.sprites.getSprite('star', hexColor);
    if (!sprite) return;
    ctx.save();
    ctx.globalAlpha *= clamp(alpha, 0, 1);
    ctx.translate(x, y);
    if (rotation !== 0) ctx.rotate(rotation);
    ctx.drawImage(sprite, -radius, -radius, radius * 2, radius * 2);
    ctx.restore();
  }

  /**
   * Drains realtimeBus.pendingBursts each frame and spawns impact flashes,
   * shockwaves, and particle bursts modulated by velocity, theme, style, and HitQuality.
   */
  drainBursts(
    pendingBursts: ParticleBurstEvent[],
    keyMap: Map<number, KeyGeometry>,
    width: number,
    hitLineY: number,
    theme: VisualizerThemeDefinition,
    config: VisualizerConfig,
  ): void {
    if (pendingBursts.length === 0) return;

    const count = pendingBursts.length;
    for (let i = 0; i < count; i++) {
      const burst = pendingBursts[i];
      const key = keyMap.get(burst.midi);
      if (!key) continue;

      const x = key.centerX * width;
      const keyPixelWidth = Math.max(8, key.width * width);
      const velocity = clamp(burst.velocity, 0.15, 1);
      const quality = burst.quality;

      const basePrimary =
        burst.hand === 'left' ? theme.leftHandPrimary : theme.rightHandPrimary;
      const baseGlow = burst.hand === 'left' ? theme.leftHandGlow : theme.rightHandGlow;

      const { primaryColor, secondaryColor, energyMult } = this.resolveQualityColors(
        quality,
        basePrimary,
        baseGlow,
        theme,
        config.styleMode,
      );

      // 1. Impact Halo Flash (MIDIVisualizer 'flashes' layer)
      if (config.glowIntensity > 0.02) {
        const flashRadius =
          (keyPixelWidth * 1.15 + 18 + velocity * 26) *
          energyMult *
          clamp(config.glowIntensity, 0.35, 1.5);
        this.spawnFlash(
          x,
          hitLineY,
          flashRadius,
          primaryColor,
          quality === 'forgiven' ? FORGIVEN_AMBER : secondaryColor,
          quality === 'miss' ? 0.25 : 0.72 + velocity * 0.28,
          config.styleMode === 'starburst-galaxies' ||
            config.styleMode === 'saber-pulse' ||
            quality === 'perfect',
        );
      }

      // 2. Shockwave Ring
      if (config.showShockwaves && quality !== 'miss') {
        const isCircularStyle =
          config.styleMode === 'starburst-galaxies' ||
          config.styleMode === 'saber-pulse';
        const ringMax =
          (34 + velocity * 54) *
          energyMult *
          (config.styleMode === 'minimal-concert' ? 0.75 : 1);
        this.spawnShockwave(
          x,
          hitLineY,
          ringMax,
          primaryColor,
          isCircularStyle ? 0.62 : 0.28,
          config.styleMode === 'minimal-concert' ? 1.2 : 1.8 + velocity * 1.1,
          quality === 'perfect' ? 0.92 : 0.68,
        );

        // Secondary tight crisp halo on perfect hits or saber-pulse
        if (quality === 'perfect' || config.styleMode === 'saber-pulse') {
          this.spawnShockwave(
            x,
            hitLineY,
            ringMax * 0.62,
            secondaryColor,
            0.22,
            1.4,
            0.78,
          );
        }
      }

      // 3. Burst Particles
      if (config.showParticles && config.particleDensity > 0.02) {
        const density = clamp(config.particleDensity, 0, 1.5);
        const baseCount =
          quality === 'miss'
            ? 3
            : config.styleMode === 'minimal-concert'
              ? 4 + velocity * 5
              : 7 + velocity * 11;
        const spawnCount = Math.min(28, Math.round(baseCount * density * energyMult));
        this.spawnBurstParticles(
          x,
          hitLineY,
          keyPixelWidth,
          velocity,
          spawnCount,
          primaryColor,
          secondaryColor,
          theme,
          config.styleMode,
          quality,
        );
      }
    }

    pendingBursts.length = 0;
  }

  /**
   * Emits continuous rising sparks, buoyant embers, and atmospheric wisps
   * while piano keys are actively held down (Rousseau / MIDIVisualizer live flame effect).
   */
  emitHeldKeyStream(
    activeKeys: Map<number, ActiveKeyState>,
    keyMap: Map<number, KeyGeometry>,
    width: number,
    height: number,
    hitLineY: number,
    dt: number,
    theme: VisualizerThemeDefinition,
    config: VisualizerConfig,
  ): void {
    if (!config.showParticles || config.particleDensity <= 0.02) {
      this.heldSpawnBudget.clear();
      return;
    }

    const density = clamp(config.particleDensity, 0, 1.5);
    const style = config.styleMode;

    // Prune released keys from accumulator map
    if (this.heldSpawnBudget.size > 0) {
      for (const midi of this.heldSpawnBudget.keys()) {
        if (!activeKeys.has(midi)) {
          this.heldSpawnBudget.delete(midi);
        }
      }
    }

    // Limit total per-frame continuous emissions when giant chords are sustained
    const keyCount = activeKeys.size;
    const polyScale = keyCount > 6 ? 6 / keyCount : 1;
    const ratePerKey =
      (style === 'minimal-concert' ? 6 : style === 'aurora-ribbons' ? 11 : 15) *
      density *
      polyScale;

    for (const [midi, active] of activeKeys) {
      const key = keyMap.get(midi);
      if (!key) continue;

      const prev = this.heldSpawnBudget.get(midi) ?? 0;
      const next = prev + dt * ratePerKey * (0.65 + clamp(active.velocity, 0.2, 1) * 0.6);
      const toSpawn = Math.min(4, Math.floor(next));
      this.heldSpawnBudget.set(midi, next - toSpawn);

      if (toSpawn <= 0) continue;

      const keyLeft = key.x * width;
      const keyW = Math.max(6, key.width * width);
      const primary =
        active.colorOverride ??
        (active.hand === 'left' ? theme.leftHandPrimary : theme.rightHandPrimary);
      const glow =
        active.colorOverride ??
        (active.hand === 'left' ? theme.leftHandGlow : theme.rightHandGlow);

      for (let i = 0; i < toSpawn; i++) {
        const px = keyLeft + keyW * (0.12 + Math.random() * 0.76);
        const py = hitLineY - Math.random() * 4;
        const r = Math.random();

        if (style === 'minimal-concert') {
          const dustColor = r < 0.5 ? MINIMAL_CHAMPAGNE : MINIMAL_SILVER;
          this.spawnParticle({
            kind: 'dust',
            x: px,
            y: py,
            vx: (Math.random() - 0.5) * 18,
            vy: -(24 + Math.random() * 48),
            size: 2.2 + Math.random() * 3.4,
            life: 1.0 + Math.random() * 1.1,
            color: dustColor,
            alpha: 0.48 + Math.random() * 0.28,
            turbulence: 14,
            drag: 0.988,
            gravity: -6,
            twinkleSpeed: 4 + Math.random() * 3,
          });
        } else if (style === 'starburst-galaxies') {
          const isStar = r < 0.42;
          const color = this.pickPaletteColor(theme, primary, glow);
          this.spawnParticle({
            kind: isStar ? 'star' : 'ember',
            x: px,
            y: py,
            vx: (Math.random() - 0.5) * 38,
            vy: -(48 + Math.random() * 96),
            size: isStar ? 5.5 + Math.random() * 6 : 3.2 + Math.random() * 4.2,
            life: 0.75 + Math.random() * 0.95,
            color,
            alpha: 0.75 + Math.random() * 0.25,
            turbulence: 24,
            drag: 0.982,
            gravity: -12,
            vRot: (Math.random() - 0.5) * 3.5,
            twinkleSpeed: 6 + Math.random() * 5,
          });
        } else if (style === 'aurora-ribbons') {
          const isWisp = r < 0.45;
          const color = this.pickPaletteColor(theme, primary, glow);
          this.spawnParticle({
            kind: isWisp ? 'wisp' : 'ember',
            x: px,
            y: py,
            vx: (Math.random() - 0.5) * 28,
            vy: -(34 + Math.random() * 68),
            size: isWisp ? 18 + Math.random() * 18 : 4 + Math.random() * 5,
            life: isWisp ? 1.15 + Math.random() * 0.9 : 0.85 + Math.random() * 0.8,
            color,
            alpha: isWisp ? 0.34 : 0.72,
            turbulence: 46,
            drag: 0.985,
            gravity: -16,
            twinkleSpeed: 3,
          });
        } else if (style === 'saber-pulse') {
          const color = r < 0.55 ? glow : primary;
          this.spawnParticle({
            kind: r < 0.2 ? 'star' : 'spark',
            x: px,
            y: py,
            vx: (Math.random() - 0.5) * 34,
            vy: -(115 + Math.random() * 175),
            size: 3.4 + Math.random() * 4.5,
            life: 0.35 + Math.random() * 0.5,
            color,
            alpha: 0.85,
            turbulence: 10,
            drag: 0.972,
            gravity: -25,
            twinkleSpeed: 0,
          });
        } else {
          // Classic Rousseau / MIDIVisualizer waterfall embers + subtle heat wisps
          if (r < 0.18) {
            this.spawnParticle({
              kind: 'wisp',
              x: px,
              y: py - 2,
              vx: (Math.random() - 0.5) * 16,
              vy: -(28 + Math.random() * 42),
              size: 16 + Math.random() * 16,
              life: 0.95 + Math.random() * 0.75,
              color: primary,
              alpha: 0.3,
              turbulence: 26,
              drag: 0.986,
              gravity: -14,
              twinkleSpeed: 0,
            });
          } else {
            const isFastSpark = r > 0.65;
            const color = this.pickPaletteColor(theme, primary, glow);
            this.spawnParticle({
              kind: isFastSpark ? 'spark' : 'ember',
              x: px,
              y: py,
              vx: (Math.random() - 0.5) * (isFastSpark ? 54 : 30),
              vy: -(isFastSpark ? 85 + Math.random() * 135 : 44 + Math.random() * 82),
              size: isFastSpark ? 3.2 + Math.random() * 3.8 : 4.6 + Math.random() * 5.2,
              life: isFastSpark ? 0.5 + Math.random() * 0.55 : 0.8 + Math.random() * 0.95,
              color,
              alpha: 0.72 + Math.random() * 0.28,
              turbulence: isFastSpark ? 18 : 34,
              drag: 0.98,
              gravity: -18,
              twinkleSpeed: isFastSpark ? 0 : 4.5,
            });
          }
        }
      }
    }

    // Gentle ambient dust motes in minimal-concert / starlight ambiance
    if (style === 'minimal-concert' || style === 'aurora-ribbons') {
      this.ambientBudget += dt * (style === 'minimal-concert' ? 4.5 : 3.2) * density;
      const ambientCount = Math.floor(this.ambientBudget);
      this.ambientBudget -= ambientCount;
      for (let i = 0; i < Math.min(2, ambientCount); i++) {
        this.spawnParticle({
          kind: 'dust',
          x: Math.random() * width,
          y: hitLineY - Math.random() * height * 0.85,
          vx: (Math.random() - 0.5) * 10,
          vy: -(8 + Math.random() * 18),
          size: 2 + Math.random() * 2.8,
          life: 2.2 + Math.random() * 2.0,
          color:
            style === 'minimal-concert'
              ? Math.random() < 0.55
                ? MINIMAL_CHAMPAGNE
                : MINIMAL_SILVER
              : theme.rightHandGlow,
          alpha: style === 'minimal-concert' ? 0.28 : 0.24,
          turbulence: 12,
          drag: 0.995,
          gravity: -2,
          twinkleSpeed: 2.5,
        });
      }
    }
  }

  update(dt: number, audioLevels: AudioLevels): void {
    const safeDt = clamp(dt, 0, 0.05);
    if (safeDt <= 0) return;
    this.elapsedSec += safeDt;

    const bassLift = clamp(audioLevels.bass, 0, 1) * 42;
    const frameDragPow = safeDt * 60;

    // Update particles
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const p = this.particles[i];
      if (!p.active) continue;

      p.age += safeDt;
      if (p.age >= p.life) {
        p.active = false;
        continue;
      }

      const dragFactor = Math.pow(p.drag, frameDragPow);
      p.vx *= dragFactor;
      p.vy *= dragFactor;
      p.vy += (p.gravity - bassLift * 0.25) * safeDt;

      // Subtle curl/turbulence drift (MIDIVisualizer rising ember feel)
      const curl =
        p.turbulence !== 0
          ? Math.sin(this.elapsedSec * 3.4 + p.phase + p.y * 0.015) * p.turbulence
          : 0;

      p.x += (p.vx + curl) * safeDt;
      p.y += p.vy * safeDt;
      p.rotation += p.vRot * safeDt;
    }

    // Update impact flashes
    for (let i = 0; i < FLASH_POOL_SIZE; i++) {
      const f = this.flashes[i];
      if (!f.active) continue;
      f.age += safeDt;
      if (f.age >= f.life) {
        f.active = false;
        continue;
      }
      const t = f.age / f.life;
      const eased = 1 - Math.pow(1 - t, 3);
      f.radius = f.maxRadius * (0.28 + 0.72 * eased);
      f.rotation += safeDt * 0.65;
    }

    // Update shockwaves
    for (let i = 0; i < SHOCKWAVE_POOL_SIZE; i++) {
      const s = this.shockwaves[i];
      if (!s.active) continue;
      s.age += safeDt;
      if (s.age >= s.life) {
        s.active = false;
        continue;
      }
      const t = s.age / s.life;
      const eased = 1 - Math.pow(1 - t, 2.6);
      s.radius = 6 + (s.maxRadius - 6) * eased;
    }
  }

  render(
    ctx: CanvasRenderingContext2D,
    config: VisualizerConfig,
    width: number,
    height: number,
  ): void {
    const glowScale = clamp(config.glowIntensity, 0, 1.5);
    const prevOp = ctx.globalCompositeOperation;
    const prevAlpha = ctx.globalAlpha;

    // Pass 1: Soft translucent wisps in normal/screen-like blend before additive sparks
    if (config.showParticles) {
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
        const p = this.particles[i];
        if (!p.active || p.kind !== 'wisp') continue;
        if (p.x < -80 || p.x > width + 80 || p.y < -80 || p.y > height + 80) continue;

        const t = p.age / p.life;
        const fadeIn = t < 0.18 ? t / 0.18 : 1;
        const fadeOut = 1 - t;
        const a = p.alpha * fadeIn * fadeOut * fadeOut * (0.55 + glowScale * 0.45);
        if (a <= 0.005) continue;

        const sprite = this.sprites.getSprite('wisp', p.color);
        if (!sprite) continue;
        const rad = p.size * (0.75 + t * 0.85);
        ctx.globalAlpha = clamp(a, 0, 1);
        ctx.drawImage(sprite, p.x - rad, p.y - rad, rad * 2, rad * 2);
      }
    }

    // Pass 2: Additive lighting pass for shockwaves, flashes, and luminous sparks/stars
    ctx.globalCompositeOperation = 'lighter';

    // 2a. Shockwave rings
    if (config.showShockwaves) {
      for (let i = 0; i < SHOCKWAVE_POOL_SIZE; i++) {
        const s = this.shockwaves[i];
        if (!s.active) continue;
        const t = s.age / s.life;
        const fade = (1 - t) * (1 - t);
        const a = s.alpha * fade * (0.55 + glowScale * 0.45);
        if (a <= 0.008) continue;

        const ry = Math.max(2, s.radius * s.aspectY);
        ctx.globalAlpha = 1;
        ctx.lineWidth = Math.max(0.7, s.lineWidth * (1 - t * 0.65));
        ctx.strokeStyle = rgba(s.rgb, a);
        ctx.beginPath();
        ctx.ellipse(s.x, s.y, s.radius, ry, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Subtle outer soft halo stroke
        if (glowScale > 0.35) {
          ctx.lineWidth = s.lineWidth * 2.6 * (1 - t * 0.5);
          ctx.strokeStyle = rgba(s.rgb, a * 0.24);
          ctx.beginPath();
          ctx.ellipse(s.x, s.y, s.radius, ry, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }

    // 2b. Circular impact halos & starburst rays (MIDIVisualizer 'flashes')
    if (glowScale > 0.02) {
      for (let i = 0; i < FLASH_POOL_SIZE; i++) {
        const f = this.flashes[i];
        if (!f.active) continue;
        const t = f.age / f.life;
        const env = Math.pow(1 - t, 1.85);
        const a = f.alpha * env * clamp(glowScale * 0.9, 0.25, 1.25);
        if (a <= 0.008) continue;

        const orb = this.sprites.getSprite('orb', f.color);
        if (orb) {
          const r = f.radius;
          ctx.globalAlpha = clamp(a * 0.78, 0, 1);
          ctx.drawImage(orb, f.x - r, f.y - r, r * 2, r * 2);
        }

        if (f.hasRays) {
          const star = this.sprites.getSprite('star', f.coreColor);
          if (star) {
            const sr = f.radius * 0.92;
            ctx.save();
            ctx.globalAlpha = clamp(a * 0.92, 0, 1);
            ctx.translate(f.x, f.y);
            ctx.rotate(f.rotation);
            ctx.drawImage(star, -sr, -sr, sr * 2, sr * 2);
            ctx.restore();
          }
        }
      }
    }

    // 2c. Sparks, buoyant embers, twinkling stars & concert dust
    if (config.showParticles) {
      const sizeBoost = 0.75 + glowScale * 0.35;
      for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
        const p = this.particles[i];
        if (!p.active || p.kind === 'wisp') continue;
        if (p.x < -40 || p.x > width + 40 || p.y < -40 || p.y > height + 40) continue;

        const t = p.age / p.life;
        const fadeIn = t < 0.08 ? t / 0.08 : 1;
        const fadeOut = Math.pow(1 - t, 1.45);
        const twinkle =
          p.twinkleSpeed > 0
            ? 0.68 + 0.32 * Math.sin(this.elapsedSec * p.twinkleSpeed + p.phase)
            : 1;
        const a = p.alpha * fadeIn * fadeOut * twinkle * (0.45 + glowScale * 0.55);
        if (a <= 0.008) continue;

        const rad = p.size * (1 - t * 0.35) * sizeBoost;
        if (rad <= 0.4) continue;

        if (p.kind === 'star') {
          const sprite = this.sprites.getSprite('star', p.color);
          if (!sprite) continue;
          ctx.save();
          ctx.globalAlpha = clamp(a, 0, 1);
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          ctx.drawImage(sprite, -rad, -rad, rad * 2, rad * 2);
          ctx.restore();
        } else {
          const sprite = this.sprites.getSprite('orb', p.color);
          if (!sprite) continue;
          ctx.globalAlpha = clamp(a, 0, 1);
          ctx.drawImage(sprite, p.x - rad, p.y - rad, rad * 2, rad * 2);
        }
      }
    }

    ctx.globalCompositeOperation = prevOp;
    ctx.globalAlpha = prevAlpha;
  }

  clear(): void {
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles[i].active = false;
    }
    for (let i = 0; i < FLASH_POOL_SIZE; i++) {
      this.flashes[i].active = false;
    }
    for (let i = 0; i < SHOCKWAVE_POOL_SIZE; i++) {
      this.shockwaves[i].active = false;
    }
    this.heldSpawnBudget.clear();
  }

  dispose(): void {
    this.clear();
    this.sprites.clear();
  }

  private resolveQualityColors(
    quality: HitQuality | undefined,
    basePrimary: string,
    baseGlow: string,
    theme: VisualizerThemeDefinition,
    style: VisualizerStyleMode,
  ): { primaryColor: string; secondaryColor: string; energyMult: number } {
    if (quality === 'forgiven') {
      return {
        primaryColor: FORGIVEN_AMBER,
        secondaryColor: FORGIVEN_EMERALD,
        energyMult: 1.05,
      };
    }
    if (quality === 'perfect') {
      return {
        primaryColor: style === 'minimal-concert' ? MINIMAL_CHAMPAGNE : baseGlow,
        secondaryColor: '#ffffff',
        energyMult: 1.24,
      };
    }
    if (quality === 'miss') {
      return {
        primaryColor: theme.leftHandPrimary,
        secondaryColor: basePrimary,
        energyMult: 0.45,
      };
    }
    if (style === 'minimal-concert') {
      return {
        primaryColor: MINIMAL_CHAMPAGNE,
        secondaryColor: MINIMAL_SILVER,
        energyMult: 0.85,
      };
    }
    return {
      primaryColor: basePrimary,
      secondaryColor: baseGlow,
      energyMult: 1.0,
    };
  }

  private pickPaletteColor(
    theme: VisualizerThemeDefinition,
    primary: string,
    glow: string,
  ): string {
    const r = Math.random();
    if (r < 0.45) return primary;
    if (r < 0.78) return glow;
    const palette = theme.particlePalette;
    if (palette.length === 0) return primary;
    return palette[Math.floor(Math.random() * palette.length)];
  }

  private spawnBurstParticles(
    x: number,
    y: number,
    keyPixelWidth: number,
    velocity: number,
    count: number,
    primaryColor: string,
    secondaryColor: string,
    theme: VisualizerThemeDefinition,
    style: VisualizerStyleMode,
    quality: HitQuality | undefined,
  ): void {
    const spreadX = keyPixelWidth * 0.55;

    for (let i = 0; i < count; i++) {
      const r = Math.random();
      const px = x + (Math.random() - 0.5) * spreadX * 2;
      const py = y - Math.random() * 5;

      const color =
        quality === 'forgiven'
          ? r < 0.55
            ? FORGIVEN_AMBER
            : FORGIVEN_EMERALD
          : quality === 'perfect' && r < 0.3
            ? '#ffffff'
            : this.pickPaletteColor(theme, primaryColor, secondaryColor);

      if (style === 'starburst-galaxies') {
        // Radial cosmic starburst outward + upward arc
        const angle = -Math.PI * (0.08 + Math.random() * 0.84);
        const speed = (65 + Math.random() * 195) * (0.65 + velocity * 0.55);
        const isStar = r < 0.52;
        this.spawnParticle({
          kind: isStar ? 'star' : 'spark',
          x: px,
          y: py,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: isStar ? 5.5 + Math.random() * 7.5 : 3.2 + Math.random() * 4.5,
          life: 0.65 + Math.random() * 0.85,
          color,
          alpha: 0.85 + Math.random() * 0.15,
          turbulence: 14,
          drag: 0.968,
          gravity: 16,
          vRot: (Math.random() - 0.5) * 4.5,
          twinkleSpeed: 7 + Math.random() * 5,
        });
      } else if (style === 'saber-pulse') {
        // Steep energetic laser sparks
        const vx = (Math.random() - 0.5) * (95 + velocity * 75);
        const vy = -(135 + Math.random() * (185 + velocity * 110));
        this.spawnParticle({
          kind: r < 0.28 ? 'star' : 'spark',
          x: px,
          y: py,
          vx,
          vy,
          size: 3.6 + Math.random() * 5.2,
          life: 0.4 + Math.random() * 0.55,
          color,
          alpha: 0.92,
          turbulence: 8,
          drag: 0.962,
          gravity: 22,
          vRot: (Math.random() - 0.5) * 3,
          twinkleSpeed: 0,
        });
      } else if (style === 'aurora-ribbons') {
        const isWisp = r < 0.34;
        this.spawnParticle({
          kind: isWisp ? 'wisp' : 'ember',
          x: px,
          y: py,
          vx: (Math.random() - 0.5) * 65,
          vy: -(48 + Math.random() * (90 + velocity * 55)),
          size: isWisp ? 20 + Math.random() * 18 : 4.5 + Math.random() * 5.5,
          life: isWisp ? 1.15 + Math.random() * 0.85 : 0.85 + Math.random() * 0.85,
          color,
          alpha: isWisp ? 0.36 : 0.8,
          turbulence: 52,
          drag: 0.978,
          gravity: -18,
          twinkleSpeed: 3.5,
        });
      } else if (style === 'minimal-concert') {
        this.spawnParticle({
          kind: 'dust',
          x: px,
          y: py,
          vx: (Math.random() - 0.5) * 44,
          vy: -(38 + Math.random() * 72 * (0.6 + velocity * 0.5)),
          size: 2.5 + Math.random() * 3.8,
          life: 0.85 + Math.random() * 0.95,
          color: r < 0.5 ? MINIMAL_CHAMPAGNE : MINIMAL_SILVER,
          alpha: 0.62,
          turbulence: 14,
          drag: 0.98,
          gravity: -8,
          twinkleSpeed: 4,
        });
      } else {
        // Classic Rousseau / MIDIVisualizer burst: sparks + buoyant embers + subtle heat wisp
        if (r < 0.16) {
          this.spawnParticle({
            kind: 'wisp',
            x: px,
            y: py - 2,
            vx: (Math.random() - 0.5) * 35,
            vy: -(35 + Math.random() * 58),
            size: 18 + Math.random() * 18,
            life: 0.9 + Math.random() * 0.8,
            color: primaryColor,
            alpha: 0.34,
            turbulence: 30,
            drag: 0.982,
            gravity: -16,
            twinkleSpeed: 0,
          });
        } else {
          const isSpark = r < 0.68;
          const isPerfectStar = quality === 'perfect' && r > 0.86;
          this.spawnParticle({
            kind: isPerfectStar ? 'star' : isSpark ? 'spark' : 'ember',
            x: px,
            y: py,
            vx: (Math.random() - 0.5) * (isSpark ? 135 : 70) * (0.65 + velocity * 0.5),
            vy: -(isSpark ? 95 + Math.random() * 175 : 52 + Math.random() * 98) * (0.7 + velocity * 0.45),
            size: isPerfectStar
              ? 6 + Math.random() * 5
              : isSpark
                ? 3.2 + Math.random() * 4.4
                : 5 + Math.random() * 5.8,
            life: isSpark ? 0.52 + Math.random() * 0.62 : 0.9 + Math.random() * 1.0,
            color,
            alpha: 0.82 + Math.random() * 0.18,
            turbulence: isSpark ? 22 : 40,
            drag: isSpark ? 0.968 : 0.982,
            gravity: isSpark ? 28 : -20,
            vRot: isPerfectStar ? (Math.random() - 0.5) * 4 : 0,
            twinkleSpeed: isSpark ? 0 : 5,
          });
        }
      }
    }
  }

  private spawnParticle(opts: {
    kind: ParticleKind;
    x: number;
    y: number;
    vx: number;
    vy: number;
    size: number;
    life: number;
    color: string;
    alpha: number;
    turbulence: number;
    drag: number;
    gravity: number;
    vRot?: number;
    twinkleSpeed?: number;
  }): void {
    // Prefer an inactive slot; otherwise ring-buffer overwrite oldest
    let slot: Particle | null = null;
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const idx = (this.particleCursor + i) % PARTICLE_POOL_SIZE;
      if (!this.particles[idx].active) {
        slot = this.particles[idx];
        this.particleCursor = (idx + 1) % PARTICLE_POOL_SIZE;
        break;
      }
    }
    if (!slot) {
      slot = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % PARTICLE_POOL_SIZE;
    }

    slot.active = true;
    slot.kind = opts.kind;
    slot.x = opts.x;
    slot.y = opts.y;
    slot.vx = opts.vx;
    slot.vy = opts.vy;
    slot.size = opts.size;
    slot.age = 0;
    slot.life = Math.max(0.12, opts.life);
    slot.color = opts.color;
    slot.alpha = opts.alpha;
    slot.phase = Math.random() * Math.PI * 2;
    slot.turbulence = opts.turbulence;
    slot.drag = opts.drag;
    slot.gravity = opts.gravity;
    slot.rotation = Math.random() * Math.PI;
    slot.vRot = opts.vRot ?? 0;
    slot.twinkleSpeed = opts.twinkleSpeed ?? 0;
  }

  private spawnFlash(
    x: number,
    y: number,
    maxRadius: number,
    color: string,
    coreColor: string,
    alpha: number,
    hasRays: boolean,
  ): void {
    const slot = this.flashes[this.flashCursor];
    this.flashCursor = (this.flashCursor + 1) % FLASH_POOL_SIZE;

    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.radius = maxRadius * 0.3;
    slot.maxRadius = maxRadius;
    slot.age = 0;
    slot.life = 0.28 + Math.random() * 0.14;
    slot.color = color;
    slot.coreColor = coreColor;
    slot.alpha = alpha;
    slot.hasRays = hasRays;
    slot.rotation = Math.random() * Math.PI * 0.5;
  }

  private spawnShockwave(
    x: number,
    y: number,
    maxRadius: number,
    color: string,
    aspectY: number,
    lineWidth: number,
    alpha: number,
  ): void {
    const slot = this.shockwaves[this.shockwaveCursor];
    this.shockwaveCursor = (this.shockwaveCursor + 1) % SHOCKWAVE_POOL_SIZE;

    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.radius = 6;
    slot.maxRadius = maxRadius;
    slot.age = 0;
    slot.life = 0.42 + Math.random() * 0.16;
    slot.color = color;
    slot.rgb = parseHexColor(color);
    slot.lineWidth = lineWidth;
    slot.alpha = alpha;
    slot.aspectY = aspectY;
  }
}
