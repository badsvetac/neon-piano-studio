import type { VisualizerStyleMode, VisualizerThemeId } from '../types/visualizer';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface VisualizerThemeDefinition {
  id: VisualizerThemeId;
  name: string;
  nameTr: string;
  tagline: string;
  taglineTr: string;
  previewGradient: string;
  rightHandPrimary: string;
  rightHandGlow: string;
  leftHandPrimary: string;
  leftHandGlow: string;
  hitLineColor: string;
  bgTop: string;
  bgBottom: string;
  particlePalette: string[];
  accent: string;
}

export interface VisualizerStyleDefinition {
  id: VisualizerStyleMode;
  name: string;
  nameTr: string;
  description: string;
  descriptionTr: string;
}

export interface ParsedThemeColors {
  rightPrimary: RgbColor;
  rightGlow: RgbColor;
  rightBlack: RgbColor;
  leftPrimary: RgbColor;
  leftGlow: RgbColor;
  leftBlack: RgbColor;
  hitLine: RgbColor;
  accent: RgbColor;
  palette: RgbColor[];
}

export const VISUALIZER_THEMES: VisualizerThemeDefinition[] = [
  {
    id: 'rousseau-neon',
    name: 'Rousseau Neon',
    nameTr: 'Rousseau Neon',
    tagline: 'Electric cyan & indigo stage aura',
    taglineTr: 'Elektrik camgöbeği ve indigo sahne ışıltısı',
    previewGradient: 'linear-gradient(135deg, #06122b 0%, #0ea5e9 52%, #a855f7 100%)',
    rightHandPrimary: '#22d3ee',
    rightHandGlow: '#67e8f9',
    leftHandPrimary: '#a855f7',
    leftHandGlow: '#d8b4fe',
    hitLineColor: '#38bdf8',
    bgTop: '#030712',
    bgBottom: '#0b142c',
    particlePalette: ['#22d3ee', '#67e8f9', '#38bdf8', '#a855f7', '#e879f9', '#f0f9ff'],
    accent: '#22d3ee',
  },
  {
    id: 'ember-fire',
    name: 'Ember Fire',
    nameTr: 'Kor Ateş',
    tagline: 'Molten amber sparks & crimson heat',
    taglineTr: 'Erimiş kehribar kıvılcımlar ve kızıl alev',
    previewGradient: 'linear-gradient(135deg, #1a0608 0%, #ef4444 48%, #fbbf24 100%)',
    rightHandPrimary: '#fb923c',
    rightHandGlow: '#fde047',
    leftHandPrimary: '#ef4444',
    leftHandGlow: '#fb7185',
    hitLineColor: '#f97316',
    bgTop: '#090305',
    bgBottom: '#1f0b0d',
    particlePalette: ['#fef08a', '#fbbf24', '#fb923c', '#f97316', '#ef4444', '#fff7ed'],
    accent: '#f97316',
  },
  {
    id: 'aurora-borealis',
    name: 'Aurora Borealis',
    nameTr: 'Kuzey Işıkları',
    tagline: 'Polar emerald curtains & astral mist',
    taglineTr: 'Kutup zümrüt perdeleri ve kozmik sis',
    previewGradient: 'linear-gradient(135deg, #04131c 0%, #10b981 50%, #6366f1 100%)',
    rightHandPrimary: '#34d399',
    rightHandGlow: '#6ee7b7',
    leftHandPrimary: '#60a5fa',
    leftHandGlow: '#a78bfa',
    hitLineColor: '#2dd4bf',
    bgTop: '#030a12',
    bgBottom: '#071d29',
    particlePalette: ['#6ee7b7', '#34d399', '#2dd4bf', '#38bdf8', '#a78bfa', '#ecfeff'],
    accent: '#34d399',
  },
  {
    id: 'cyberpunk-laser',
    name: 'Cyberpunk Laser',
    nameTr: 'Siber Lazer',
    tagline: 'Hot plasma magenta & neon hyper-cyan',
    taglineTr: 'Plazma macenta ve yüksek voltaj siyan',
    previewGradient: 'linear-gradient(135deg, #11031f 0%, #ec4899 52%, #06b6d4 100%)',
    rightHandPrimary: '#ff3b9a',
    rightHandGlow: '#ff85c0',
    leftHandPrimary: '#00e5ff',
    leftHandGlow: '#7df9ff',
    hitLineColor: '#ff2a9d',
    bgTop: '#080212',
    bgBottom: '#1c0829',
    particlePalette: ['#ff2a9d', '#ff77c8', '#00e5ff', '#facc15', '#c084fc', '#ffffff'],
    accent: '#ff3b9a',
  },
  {
    id: 'starlight-kassia',
    name: 'Starlight Kassia',
    nameTr: 'Yıldız Işığı',
    tagline: 'Celestial pearl light & sapphire dusk',
    taglineTr: 'Göksel inci parıltısı ve safir alacakaranlık',
    previewGradient: 'linear-gradient(135deg, #070a1f 0%, #6366f1 48%, #e0e7ff 100%)',
    rightHandPrimary: '#cbd5ff',
    rightHandGlow: '#f8fafc',
    leftHandPrimary: '#818cf8',
    leftHandGlow: '#c4b5fd',
    hitLineColor: '#a5b4fc',
    bgTop: '#040614',
    bgBottom: '#111738',
    particlePalette: ['#ffffff', '#e0e7ff', '#c4b5fd', '#93c5fd', '#fde68a', '#818cf8'],
    accent: '#a5b4fc',
  },
  {
    id: 'lofi-midnight',
    name: 'Lo-Fi Midnight',
    nameTr: 'Lo-Fi Gece Yarısı',
    tagline: 'Warm vinyl peach & misty violet twilight',
    taglineTr: 'Sıcak plak şeftalisi ve puslu eflatun gece',
    previewGradient: 'linear-gradient(135deg, #140c1e 0%, #a78bfa 46%, #f59e8b 100%)',
    rightHandPrimary: '#f59e8b',
    rightHandGlow: '#fdba74',
    leftHandPrimary: '#a78bfa',
    leftHandGlow: '#c4b5fd',
    hitLineColor: '#fbbf24',
    bgTop: '#0c0814',
    bgBottom: '#1d142a',
    particlePalette: ['#fdba74', '#f59e8b', '#fda4af', '#c4b5fd', '#fde68a', '#fef3c7'],
    accent: '#f59e8b',
  },
];

export const VISUALIZER_STYLES: VisualizerStyleDefinition[] = [
  {
    id: 'waterfall',
    name: 'Neon Waterfall',
    nameTr: 'Neon Şelale',
    description: 'Classic luminous falling bars with inner specular core and bloom aura.',
    descriptionTr: 'Parlak iç çekirdek ve yumuşak hale efektli klasik neon şelale.',
  },
  {
    id: 'saber-pulse',
    name: 'Saber Pulse',
    nameTr: 'Lazer Darbesi',
    description: 'Vertical laser beams, segmented plasma bars, and shockwave ripples.',
    descriptionTr: 'Dikey enerji lazerleri, plazma blokları ve darbe şok dalgaları.',
  },
  {
    id: 'aurora-ribbons',
    name: 'Aurora Ribbons',
    nameTr: 'Aurora Kurdeleleri',
    description: 'Audio-reactive northern light curtains with comet-tailed silk notes.',
    descriptionTr: 'Sese duyarlı kuzey ışıkları ve kuyruklu yıldız izli akışkan notalar.',
  },
  {
    id: 'starburst-galaxies',
    name: 'Starburst Galaxies',
    nameTr: 'Yıldız Galaksisi',
    description: 'Twinkling starfield, orbital rings, starburst flares, and crystal capsules.',
    descriptionTr: 'Parıldayan yıldız alanı, yörünge halkaları ve kristal nota kapsülleri.',
  },
  {
    id: 'minimal-concert',
    name: 'Minimal Concert',
    nameTr: 'Konser Minimal',
    description: 'Architectural frosted glass bars with subtle gold-silver reflections.',
    descriptionTr: 'İnce altın-gümüş yansımalı zarif mimari cam nota çubukları.',
  },
];

const THEME_MAP = new Map<VisualizerThemeId, VisualizerThemeDefinition>(
  VISUALIZER_THEMES.map((theme) => [theme.id, theme]),
);

const STYLE_MAP = new Map<VisualizerStyleMode, VisualizerStyleDefinition>(
  VISUALIZER_STYLES.map((style) => [style.id, style]),
);

export function getVisualizerTheme(id: VisualizerThemeId): VisualizerThemeDefinition {
  return THEME_MAP.get(id) ?? VISUALIZER_THEMES[0];
}

export function getVisualizerStyle(id: VisualizerStyleMode): VisualizerStyleDefinition {
  return STYLE_MAP.get(id) ?? VISUALIZER_STYLES[0];
}

export function parseHexColor(hex: string): RgbColor {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  if (clean.length === 3) {
    const r = Number.parseInt(clean[0] + clean[0], 16);
    const g = Number.parseInt(clean[1] + clean[1], 16);
    const b = Number.parseInt(clean[2] + clean[2], 16);
    return {
      r: Number.isNaN(r) ? 255 : r,
      g: Number.isNaN(g) ? 255 : g,
      b: Number.isNaN(b) ? 255 : b,
    };
  }
  if (clean.length >= 6) {
    const r = Number.parseInt(clean.slice(0, 2), 16);
    const g = Number.parseInt(clean.slice(2, 4), 16);
    const b = Number.parseInt(clean.slice(4, 6), 16);
    return {
      r: Number.isNaN(r) ? 255 : r,
      g: Number.isNaN(g) ? 255 : g,
      b: Number.isNaN(b) ? 255 : b,
    };
  }
  return { r: 255, g: 255, b: 255 };
}

export function rgba(c: RgbColor, alpha: number): string {
  const a = alpha <= 0 ? 0 : alpha >= 1 ? 1 : alpha;
  return `rgba(${c.r}, ${c.g}, ${c.b}, ${a.toFixed(3)})`;
}

export function mixRgb(a: RgbColor, b: RgbColor, t: number): RgbColor {
  const k = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return {
    r: Math.round(a.r + (b.r - a.r) * k),
    g: Math.round(a.g + (b.g - a.g) * k),
    b: Math.round(a.b + (b.b - a.b) * k),
  };
}

/**
 * Computes a richer, slightly deeper/more saturated shade for black-key note bars
 * so sharps/flats stand out cleanly against white-key bars (Synthesia/MIDIVisualizer style).
 */
export function deepenForBlackKey(c: RgbColor): RgbColor {
  const avg = (c.r + c.g + c.b) / 3;
  const satBoost = 1.24;
  const shade = 0.78;
  const r = Math.max(0, Math.min(255, Math.round((avg + (c.r - avg) * satBoost) * shade)));
  const g = Math.max(0, Math.min(255, Math.round((avg + (c.g - avg) * satBoost) * shade)));
  const b = Math.max(0, Math.min(255, Math.round((avg + (c.b - avg) * satBoost) * shade)));
  return { r, g, b };
}

const PARSED_THEME_CACHE = new Map<VisualizerThemeId, ParsedThemeColors>();

export function getParsedThemeColors(id: VisualizerThemeId): ParsedThemeColors {
  const cached = PARSED_THEME_CACHE.get(id);
  if (cached) return cached;

  const theme = getVisualizerTheme(id);
  const rightPrimary = parseHexColor(theme.rightHandPrimary);
  const rightGlow = parseHexColor(theme.rightHandGlow);
  const leftPrimary = parseHexColor(theme.leftHandPrimary);
  const leftGlow = parseHexColor(theme.leftHandGlow);
  const parsed: ParsedThemeColors = {
    rightPrimary,
    rightGlow,
    rightBlack: deepenForBlackKey(rightPrimary),
    leftPrimary,
    leftGlow,
    leftBlack: deepenForBlackKey(leftPrimary),
    hitLine: parseHexColor(theme.hitLineColor),
    accent: parseHexColor(theme.accent),
    palette: theme.particlePalette.map(parseHexColor),
  };

  PARSED_THEME_CACHE.set(id, parsed);
  return parsed;
}
