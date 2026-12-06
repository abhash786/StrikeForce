import { StageConfig, StagePalette, ThemeId } from '../types';

export type ThemeWeatherKind = 'cyber' | 'sandstorm' | 'blizzard' | 'embers';

export interface VisualTheme {
  id: ThemeId;
  name: string;
  subtitle: string;
  gearSummary: string;
  accent: number;
  accentHex: string;
  secondary: number;
  secondaryHex: string;
  bgTint: number;
  atmosColor: number;
  atmosAlpha: number;
  hudBg: number;
  hudBorder: number;
  groundTint: number;
  platformTint: number;
  hazardTint: number;
  particleColor: number;
  skyGlowColor: number;
  skyOrbColor: number;
  muzzleColor: number;
  projectileCore: number;
  projectileRim: number;
  thrusterOuter: number;
  thrusterInner: number;
  weatherKind: ThemeWeatherKind;
  parallaxKey: string;
  heroSuffix: string;
  runScale: number;
  helmetHeadband: string;
  helmetVisor: string;
  helmetShell: string;
  blendWeight: number;
  swatches: [string, string, string, string];
}

export const THEME_ORDER: ThemeId[] = ['neon_cyber', 'solaris_desert', 'cryo_void', 'crimson_foundry'];

export const VISUAL_THEMES: Record<ThemeId, VisualTheme> = {
  neon_cyber: {
    id: 'neon_cyber',
    name: 'NEON CYBER',
    subtitle: 'SKYLINE MATRIX // PULSE CARBINE & CYBER VISOR',
    gearSummary: 'TACTICAL VISOR + HEAVY PULSE CARBINE',
    accent: 0x22d3ee,
    accentHex: '#22d3ee',
    secondary: 0xe879f9,
    secondaryHex: '#e879f9',
    bgTint: 0xffffff,
    atmosColor: 0x040712,
    atmosAlpha: 0.18,
    hudBg: 0x060d18,
    hudBorder: 0x22d3ee,
    groundTint: 0x22d3ee,
    platformTint: 0x38bdf8,
    hazardTint: 0xe879f9,
    particleColor: 0x22d3ee,
    skyGlowColor: 0x22d3ee,
    skyOrbColor: 0xe879f9,
    muzzleColor: 0x67e8f9,
    projectileCore: 0xe0f2fe,
    projectileRim: 0x22d3ee,
    thrusterOuter: 0x38bdf8,
    thrusterInner: 0xe0f2fe,
    weatherKind: 'cyber',
    parallaxKey: 'theme_parallax_neon_cyber',
    heroSuffix: '',
    runScale: 0.24,
    helmetHeadband: '#dc2626',
    helmetVisor: '#06b6d4',
    helmetShell: '#334155',
    blendWeight: 0,
    swatches: ['#22d3ee', '#e879f9', '#060d18', '#38bdf8'],
  },
  solaris_desert: {
    id: 'solaris_desert',
    name: 'SOLARIS DESERT',
    subtitle: 'DUNE MESAS // NOMAD SCARF & SOLAR RAIL CARBINE',
    gearSummary: 'NOMAD HOOD + SOLAR RAIL CARBINE',
    accent: 0xf59e0b,
    accentHex: '#fbbf24',
    secondary: 0xf97316,
    secondaryHex: '#fb923c',
    bgTint: 0xffd596,
    atmosColor: 0x2e1705,
    atmosAlpha: 0.24,
    hudBg: 0x1a1006,
    hudBorder: 0xf59e0b,
    groundTint: 0xd97706,
    platformTint: 0xfbbf24,
    hazardTint: 0xf97316,
    particleColor: 0xfde047,
    skyGlowColor: 0xf59e0b,
    skyOrbColor: 0xfef08a,
    muzzleColor: 0xfde047,
    projectileCore: 0xfef9c3,
    projectileRim: 0xf59e0b,
    thrusterOuter: 0xf59e0b,
    thrusterInner: 0xfef08a,
    weatherKind: 'sandstorm',
    parallaxKey: 'theme_parallax_solaris_desert',
    heroSuffix: '_solaris_desert',
    runScale: 0.259,
    helmetHeadband: '#d97706',
    helmetVisor: '#fbbf24',
    helmetShell: '#92400e',
    blendWeight: 0.58,
    swatches: ['#fbbf24', '#f97316', '#2e1705', '#fde68a'],
  },
  cryo_void: {
    id: 'cryo_void',
    name: 'CRYO VOID',
    subtitle: 'GLACIAL PEAKS // ARCTIC EXO & CRYO ACCELERATOR',
    gearSummary: 'ARCTIC EXO-HELM + CRYO ACCELERATOR',
    accent: 0x38bdf8,
    accentHex: '#7dd3fc',
    secondary: 0xa5f3fc,
    secondaryHex: '#a5f3fc',
    bgTint: 0xb6e3ff,
    atmosColor: 0x05182d,
    atmosAlpha: 0.24,
    hudBg: 0x061322,
    hudBorder: 0x38bdf8,
    groundTint: 0x38bdf8,
    platformTint: 0xbae6fd,
    hazardTint: 0x67e8f9,
    particleColor: 0xe0f2fe,
    skyGlowColor: 0x67e8f9,
    skyOrbColor: 0xbae6fd,
    muzzleColor: 0xe0f2fe,
    projectileCore: 0xffffff,
    projectileRim: 0x38bdf8,
    thrusterOuter: 0x7dd3fc,
    thrusterInner: 0xffffff,
    weatherKind: 'blizzard',
    parallaxKey: 'theme_parallax_cryo_void',
    heroSuffix: '_cryo_void',
    runScale: 0.274,
    helmetHeadband: '#e0f2fe',
    helmetVisor: '#38bdf8',
    helmetShell: '#cbd5e1',
    blendWeight: 0.58,
    swatches: ['#7dd3fc', '#a5f3fc', '#05182d', '#38bdf8'],
  },
  crimson_foundry: {
    id: 'crimson_foundry',
    name: 'CRIMSON FOUNDRY',
    subtitle: 'BLAST FURNACES // FORGE ARMOR & THERMAL REPEATER',
    gearSummary: 'FOUNDRY HELM + THERMAL REPEATER',
    accent: 0xef4444,
    accentHex: '#f87171',
    secondary: 0xf97316,
    secondaryHex: '#fb923c',
    bgTint: 0xffaeae,
    atmosColor: 0x26060b,
    atmosAlpha: 0.24,
    hudBg: 0x18070b,
    hudBorder: 0xef4444,
    groundTint: 0xdc2626,
    platformTint: 0xf87171,
    hazardTint: 0xf97316,
    particleColor: 0xfb923c,
    skyGlowColor: 0xef4444,
    skyOrbColor: 0xfb923c,
    muzzleColor: 0xfb923c,
    projectileCore: 0xfef08a,
    projectileRim: 0xef4444,
    thrusterOuter: 0xef4444,
    thrusterInner: 0xfde047,
    weatherKind: 'embers',
    parallaxKey: 'theme_parallax_crimson_foundry',
    heroSuffix: '_crimson_foundry',
    runScale: 0.276,
    helmetHeadband: '#b91c1c',
    helmetVisor: '#fb923c',
    helmetShell: '#27272a',
    blendWeight: 0.6,
    swatches: ['#f87171', '#fb923c', '#26060b', '#fca5a5'],
  },
};

export function normalizeThemeId(val: unknown): ThemeId {
  return val === 'neon_cyber' || val === 'solaris_desert' || val === 'cryo_void' || val === 'crimson_foundry'
    ? val
    : 'neon_cyber';
}

function lerpColor(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 0xff;
  const ag = (a >> 8) & 0xff;
  const ab = a & 0xff;
  const br = (b >> 16) & 0xff;
  const bg = (b >> 8) & 0xff;
  const bb = b & 0xff;
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return (r << 16) | (g << 8) | bl;
}

export function colorToHex(num: number): string {
  return `#${(num & 0xffffff).toString(16).padStart(6, '0')}`;
}

export function getThemedStagePalette(stage: StageConfig, themeId: ThemeId): StagePalette {
  const theme = VISUAL_THEMES[themeId];
  const base = stage.palette;
  if (theme.blendWeight <= 0) {
    return { ...base };
  }
  const w = theme.blendWeight;
  const accent = lerpColor(base.accent, theme.accent, w);
  const groundTop = lerpColor(base.groundTop, theme.groundTint, w);
  const groundFill = lerpColor(base.groundFill, theme.atmosColor, 0.55);
  const platformColor = lerpColor(base.platformColor, theme.platformTint, w);
  const hazardColor = lerpColor(base.hazardColor, theme.hazardTint, w);
  return {
    skyTop: lerpColor(base.skyTop, theme.atmosColor, 0.5),
    skyBottom: lerpColor(base.skyBottom, theme.atmosColor, 0.45),
    farColor: lerpColor(base.farColor, theme.accent, 0.35),
    midColor: lerpColor(base.midColor, theme.secondary, 0.35),
    accent,
    accentHex: colorToHex(accent),
    groundTop,
    groundFill,
    platformColor,
    hazardColor,
  };
}
