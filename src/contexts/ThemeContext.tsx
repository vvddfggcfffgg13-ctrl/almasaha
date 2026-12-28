import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export type ThemePreference = 'system' | 'light' | 'dark' | 'blue-glass';
export type ResolvedTheme = 'light' | 'dark' | 'blue-glass';

export type AccentPalette = 'ocean' | 'indigo' | 'emerald' | 'violet' | 'rose' | 'graphite';

export type BackgroundPresetId =
  | 'default'
  | 'pure-white'
  | 'warm-ivory'
  | 'soft-cream'
  | 'mist-gray'
  | 'pearl'
  | 'warm-sand'
  | 'midnight'
  | 'deep-charcoal'
  | 'midnight-blue'
  | 'soft-navy'
  | 'forest';

export type TextColorPresetId =
  | 'default'
  | 'ink'
  | 'charcoal'
  | 'sepia'
  | 'slate'
  | 'ivory'
  | 'mist'
  | 'sky-tint';

export type HeadingColorPresetId =
  | 'default'
  | 'ink'
  | 'accent'
  | 'navy'
  | 'plum'
  | 'emerald-deep'
  | 'warm-brown'
  | 'ivory';

export type ArabicFontId =
  | 'ibm-plex'
  | 'amiri'
  | 'noto-naskh'
  | 'noto-sans'
  | 'tajawal'
  | 'cairo'
  | 'readex-pro'
  | 'almarai'
  | 'alexandria'
  | 'changa'
  | 'reem-kufi';

export type HeadingFont = ArabicFontId;
export type BodyFont = ArabicFontId;
export type PoetryFont = ArabicFontId;
export type UiFont = ArabicFontId;

export type LineSpacing = 'compact' | 'normal' | 'relaxed';
export type ReadingWidth = 'narrow' | 'comfortable' | 'wide';

export interface TypographyPreferences {
  uiFont: ArabicFontId;
  headingFont: ArabicFontId;
  bodyFont: ArabicFontId;
  poetryFont: ArabicFontId;
  fontScale: number;
  lineSpacing: LineSpacing;
  readingWidth: ReadingWidth;
}

export interface ColorCustomizations {
  background: BackgroundPresetId;
  bodyText: TextColorPresetId;
  headingText: HeadingColorPresetId;
  poetryText: TextColorPresetId;
  metaText: TextColorPresetId;
}

export interface AppearanceSnapshot {
  preference: ThemePreference;
  accent: AccentPalette;
  colors: ColorCustomizations;
  typography: TypographyPreferences;
}

export interface AccentPaletteOption {
  id: AccentPalette;
  label: string;
  swatch: string;
  darkSwatch: string;
}

export interface BackgroundPresetOption {
  id: BackgroundPresetId;
  label: string;
  group: 'auto' | 'light' | 'dark';
  canvas: string;
  surface: string;
  subtle: string;
  glass: string;
  glassStrong: string;
  isDark: boolean;
  swatch: string;
}

export interface ColorOption<T extends string> {
  id: T;
  label: string;
  lightValue: string;
  darkValue: string;
  swatch: string;
}

export interface FontOption<T extends string> {
  id: T;
  label: string;
  hint: string;
  cssFamily: string;
  sample: string;
  category: 'modern' | 'editorial' | 'display';
}

export const ACCENT_PALETTES: ReadonlyArray<AccentPaletteOption> = [
  { id: 'ocean', label: 'أزرق بحري', swatch: '#007AFF', darkSwatch: '#0A84FF' },
  { id: 'indigo', label: 'نيلي', swatch: '#4F46E5', darkSwatch: '#818CF8' },
  { id: 'emerald', label: 'زمردي', swatch: '#047857', darkSwatch: '#34D399' },
  { id: 'violet', label: 'بنفسجي', swatch: '#6D28D9', darkSwatch: '#A78BFA' },
  { id: 'rose', label: 'وردي هادئ', swatch: '#BE123C', darkSwatch: '#FB7185' },
  { id: 'graphite', label: 'رمادي فحمي', swatch: '#334155', darkSwatch: '#94A3B8' },
];

export const BACKGROUND_PRESETS: ReadonlyArray<BackgroundPresetOption> = [
  {
    id: 'default',
    label: 'افتراضي النمط',
    group: 'auto',
    canvas: '',
    surface: '',
    subtle: '',
    glass: '',
    glassStrong: '',
    isDark: false,
    swatch: 'linear-gradient(135deg, #F2F2F7 50%, #1C1C1E 50%)',
  },
  {
    id: 'pure-white',
    label: 'أبيض نقي',
    group: 'light',
    canvas: '#FFFFFF',
    surface: '#FAFAFC',
    subtle: '#F0F0F5',
    glass: 'rgba(255, 255, 255, 0.82)',
    glassStrong: 'rgba(255, 255, 255, 0.94)',
    isDark: false,
    swatch: '#FFFFFF',
  },
  {
    id: 'warm-ivory',
    label: 'عاجي دافئ',
    group: 'light',
    canvas: '#FAF6EE',
    surface: '#FFFDF8',
    subtle: '#EFE8D8',
    glass: 'rgba(250, 246, 238, 0.82)',
    glassStrong: 'rgba(255, 253, 248, 0.94)',
    isDark: false,
    swatch: '#FAF6EE',
  },
  {
    id: 'soft-cream',
    label: 'كريمي هادئ',
    group: 'light',
    canvas: '#F5EFE2',
    surface: '#FCF8EE',
    subtle: '#E8DEC7',
    glass: 'rgba(245, 239, 226, 0.84)',
    glassStrong: 'rgba(252, 248, 238, 0.94)',
    isDark: false,
    swatch: '#F5EFE2',
  },
  {
    id: 'mist-gray',
    label: 'رمادي ضبابي',
    group: 'light',
    canvas: '#ECEFF3',
    surface: '#F7F9FB',
    subtle: '#DFE5EC',
    glass: 'rgba(236, 239, 243, 0.84)',
    glassStrong: 'rgba(247, 249, 251, 0.94)',
    isDark: false,
    swatch: '#ECEFF3',
  },
  {
    id: 'pearl',
    label: 'لؤلؤي بارد',
    group: 'light',
    canvas: '#F1F4FA',
    surface: '#FFFFFF',
    subtle: '#E3E9F4',
    glass: 'rgba(241, 244, 250, 0.84)',
    glassStrong: 'rgba(255, 255, 255, 0.94)',
    isDark: false,
    swatch: '#F1F4FA',
  },
  {
    id: 'warm-sand',
    label: 'رملي أدبي',
    group: 'light',
    canvas: '#EFE6D5',
    surface: '#F9F3E7',
    subtle: '#E2D4BC',
    glass: 'rgba(239, 230, 213, 0.86)',
    glassStrong: 'rgba(249, 243, 231, 0.95)',
    isDark: false,
    swatch: '#EFE6D5',
  },
  {
    id: 'deep-charcoal',
    label: 'فحمي عميق',
    group: 'dark',
    canvas: '#121316',
    surface: '#1C1E23',
    subtle: '#282B33',
    glass: 'rgba(28, 30, 35, 0.82)',
    glassStrong: 'rgba(28, 30, 35, 0.94)',
    isDark: true,
    swatch: '#121316',
  },
  {
    id: 'midnight',
    label: 'منتصف الليل',
    group: 'dark',
    canvas: '#05060A',
    surface: '#11141C',
    subtle: '#1D2230',
    glass: 'rgba(17, 20, 28, 0.82)',
    glassStrong: 'rgba(17, 20, 28, 0.94)',
    isDark: true,
    swatch: '#05060A',
  },
  {
    id: 'midnight-blue',
    label: 'أزرق ليلي',
    group: 'dark',
    canvas: '#081224',
    surface: '#101E38',
    subtle: '#1A2D4F',
    glass: 'rgba(16, 30, 56, 0.80)',
    glassStrong: 'rgba(16, 30, 56, 0.93)',
    isDark: true,
    swatch: '#081224',
  },
  {
    id: 'soft-navy',
    label: 'كحلي ناعم',
    group: 'dark',
    canvas: '#101827',
    surface: '#18243A',
    subtle: '#243452',
    glass: 'rgba(24, 36, 58, 0.82)',
    glassStrong: 'rgba(24, 36, 58, 0.94)',
    isDark: true,
    swatch: '#101827',
  },
  {
    id: 'forest',
    label: 'أخضر غابي داكن',
    group: 'dark',
    canvas: '#0D1713',
    surface: '#15251E',
    subtle: '#21362D',
    glass: 'rgba(21, 37, 30, 0.82)',
    glassStrong: 'rgba(21, 37, 30, 0.94)',
    isDark: true,
    swatch: '#0D1713',
  },
];

export const TEXT_COLOR_OPTIONS: ReadonlyArray<ColorOption<TextColorPresetId>> = [
  { id: 'default', label: 'افتراضي', lightValue: '', darkValue: '', swatch: 'linear-gradient(135deg, #1F2937 50%, #E5E7EB 50%)' },
  { id: 'ink', label: 'حبر داكن', lightValue: '#111827', darkValue: '#F8FAFC', swatch: '#111827' },
  { id: 'charcoal', label: 'فحمي', lightValue: '#27272A', darkValue: '#E4E4E7', swatch: '#27272A' },
  { id: 'sepia', label: 'بني ورقي', lightValue: '#3B2F23', darkValue: '#E8D9C5', swatch: '#5C4632' },
  { id: 'slate', label: 'أردوازي', lightValue: '#334155', darkValue: '#CBD5E1', swatch: '#334155' },
  { id: 'ivory', label: 'عاجي فاتح', lightValue: '#1F2937', darkValue: '#F5EFE2', swatch: '#EFE6D5' },
  { id: 'mist', label: 'فضي هادئ', lightValue: '#475569', darkValue: '#B8C4D4', swatch: '#94A3B8' },
  { id: 'sky-tint', label: 'أزرق حالم', lightValue: '#1E3A5F', darkValue: '#CFE3FF', swatch: '#3B6EA5' },
];

export const HEADING_COLOR_OPTIONS: ReadonlyArray<ColorOption<HeadingColorPresetId>> = [
  { id: 'default', label: 'افتراضي', lightValue: '', darkValue: '', swatch: 'linear-gradient(135deg, #000000 50%, #FFFFFF 50%)' },
  { id: 'ink', label: 'أسود نقي', lightValue: '#000000', darkValue: '#FFFFFF', swatch: '#000000' },
  { id: 'accent', label: 'اللون المميّز', lightValue: 'var(--brand-accent)', darkValue: 'var(--brand-accent)', swatch: '#007AFF' },
  { id: 'navy', label: 'كحلي رصين', lightValue: '#0F2942', darkValue: '#BFD7F5', swatch: '#0F2942' },
  { id: 'plum', label: 'برقوقي داكن', lightValue: '#3B1D4A', darkValue: '#E2C9F5', swatch: '#3B1D4A' },
  { id: 'emerald-deep', label: 'زمردي عميق', lightValue: '#064E3B', darkValue: '#A7F3D0', swatch: '#064E3B' },
  { id: 'warm-brown', label: 'كهرماني داكن', lightValue: '#45240E', darkValue: '#FDE6C4', swatch: '#45240E' },
  { id: 'ivory', label: 'عاجي مضيء', lightValue: '#1F2937', darkValue: '#FAF3E6', swatch: '#FAF3E6' },
];

export const ARABIC_FONT_OPTIONS: ReadonlyArray<FontOption<ArabicFontId>> = [
  {
    id: 'ibm-plex',
    label: 'IBM Plex Arabic',
    hint: 'معاصر ومتوازن للشاشات',
    cssFamily: '"IBM Plex Sans Arabic", -apple-system, BlinkMacSystemFont, system-ui, sans-serif',
    sample: 'مجلة المساحة للفكر والأدب',
    category: 'modern',
  },
  {
    id: 'amiri',
    label: 'Amiri',
    hint: 'نسخ أدبي كلاسيكي رفيع',
    cssFamily: '"Amiri", Georgia, "Times New Roman", serif',
    sample: 'يا دجلةَ الخيرِ يا أمَّ البساتينِ',
    category: 'editorial',
  },
  {
    id: 'noto-naskh',
    label: 'Noto Naskh Arabic',
    hint: 'مريح للقراءة الطويلة والكتب',
    cssFamily: '"Noto Naskh Arabic", "Amiri", Georgia, serif',
    sample: 'قراءة هادئة ومتوازنة للمقالات',
    category: 'editorial',
  },
  {
    id: 'noto-sans',
    label: 'Noto Sans Arabic',
    hint: 'واضح ومحايد وعالي المقروئية',
    cssFamily: '"Noto Sans Arabic", "IBM Plex Sans Arabic", system-ui, sans-serif',
    sample: 'واجهة عربية نقية وسلسة',
    category: 'modern',
  },
  {
    id: 'tajawal',
    label: 'Tajawal',
    hint: 'خفيف وانسيابي للعناوين والنص',
    cssFamily: '"Tajawal", "IBM Plex Sans Arabic", system-ui, sans-serif',
    sample: 'كلمات سلسة تملأ الصفحة',
    category: 'modern',
  },
  {
    id: 'cairo',
    label: 'Cairo',
    hint: 'هندسي واضح وحروف بارزة',
    cssFamily: '"Cairo", "IBM Plex Sans Arabic", system-ui, sans-serif',
    sample: 'عناوين بارزة وحضور حديث',
    category: 'modern',
  },
  {
    id: 'readex-pro',
    label: 'Readex Pro',
    hint: 'مصمّم خصيصاً للقراءة الرقمية',
    cssFamily: '"Readex Pro", "IBM Plex Sans Arabic", system-ui, sans-serif',
    sample: 'وضوح فائق في كل سطر',
    category: 'modern',
  },
  {
    id: 'almarai',
    label: 'Almarai',
    hint: 'رشيق ومرتّب للمجلات المعاصرة',
    cssFamily: '"Almarai", "IBM Plex Sans Arabic", system-ui, sans-serif',
    sample: 'تصميم صحفي عربي أنيق',
    category: 'modern',
  },
  {
    id: 'alexandria',
    label: 'Alexandria',
    hint: 'معاصر بلمسة هندسية جريئة',
    cssFamily: '"Alexandria", "Cairo", system-ui, sans-serif',
    sample: 'أفق ثقافي مفتوح للحوار',
    category: 'display',
  },
  {
    id: 'changa',
    label: 'Changa',
    hint: 'عصري قوي للعناوين والشعارات',
    cssFamily: '"Changa", "Cairo", system-ui, sans-serif',
    sample: 'المساحة: صوت الكلمة الحرة',
    category: 'display',
  },
  {
    id: 'reem-kufi',
    label: 'Reem Kufi',
    hint: 'كوفي حديث للقصائد والعناوين',
    cssFamily: '"Reem Kufi", "Amiri", serif',
    sample: 'تراث عربي بروح معاصرة',
    category: 'display',
  },
];

// Kept for backward compatibility with existing imports
export const HEADING_FONT_OPTIONS = ARABIC_FONT_OPTIONS;
export const BODY_FONT_OPTIONS = ARABIC_FONT_OPTIONS;
export const POETRY_FONT_OPTIONS = ARABIC_FONT_OPTIONS;

export const LINE_SPACING_VALUES: Record<LineSpacing, { label: string; value: string }> = {
  compact: { label: 'مضغوط', value: '1.75' },
  normal: { label: 'معتدل', value: '1.95' },
  relaxed: { label: 'مريح', value: '2.25' },
};

export const READING_WIDTH_VALUES: Record<ReadingWidth, { label: string; value: string }> = {
  narrow: { label: 'ضيّق', value: '58ch' },
  comfortable: { label: 'متوازن', value: '68ch' },
  wide: { label: 'واسع', value: '78ch' },
};

export const DEFAULT_TYPOGRAPHY: TypographyPreferences = {
  uiFont: 'ibm-plex',
  headingFont: 'ibm-plex',
  bodyFont: 'ibm-plex',
  poetryFont: 'amiri',
  fontScale: 1,
  lineSpacing: 'normal',
  readingWidth: 'comfortable',
};

export const DEFAULT_COLORS: ColorCustomizations = {
  background: 'default',
  bodyText: 'default',
  headingText: 'default',
  poetryText: 'default',
  metaText: 'default',
};

export const RECOMMENDED_APPEARANCE: AppearanceSnapshot = {
  preference: 'light',
  accent: 'ocean',
  colors: {
    background: 'warm-ivory',
    bodyText: 'sepia',
    headingText: 'ink',
    poetryText: 'ink',
    metaText: 'slate',
  },
  typography: {
    uiFont: 'ibm-plex',
    headingFont: 'amiri',
    bodyFont: 'noto-naskh',
    poetryFont: 'amiri',
    fontScale: 1.05,
    lineSpacing: 'relaxed',
    readingWidth: 'comfortable',
  },
};

export const THEME_STORAGE_KEY = 'almasaha-theme';
export const ACCENT_STORAGE_KEY = 'almasaha-accent';
export const TYPOGRAPHY_STORAGE_KEY = 'almasaha-typography-v1';
export const COLORS_STORAGE_KEY = 'almasaha-colors-v1';

const VALID_ACCENTS = new Set<AccentPalette>(ACCENT_PALETTES.map((p) => p.id));
const VALID_FONTS = new Set<ArabicFontId>(ARABIC_FONT_OPTIONS.map((f) => f.id));
const VALID_BACKGROUNDS = new Set<BackgroundPresetId>(BACKGROUND_PRESETS.map((b) => b.id));
const VALID_TEXT_COLORS = new Set<TextColorPresetId>(TEXT_COLOR_OPTIONS.map((c) => c.id));
const VALID_HEADING_COLORS = new Set<HeadingColorPresetId>(HEADING_COLOR_OPTIONS.map((c) => c.id));

function getSystemDark(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function isValidPreference(value: string | null): value is ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system' || value === 'blue-glass';
}

function isValidAccent(value: string | null): value is AccentPalette {
  return value !== null && VALID_ACCENTS.has(value as AccentPalette);
}

export function clampFontScale(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.round(Math.min(1.3, Math.max(0.85, value)) * 100) / 100;
}

function loadTypography(): TypographyPreferences {
  try {
    const raw = localStorage.getItem(TYPOGRAPHY_STORAGE_KEY);
    if (!raw) return DEFAULT_TYPOGRAPHY;
    const parsed = JSON.parse(raw) as Partial<TypographyPreferences>;
    return {
      uiFont:
        parsed.uiFont && VALID_FONTS.has(parsed.uiFont)
          ? parsed.uiFont
          : DEFAULT_TYPOGRAPHY.uiFont,
      headingFont:
        parsed.headingFont && VALID_FONTS.has(parsed.headingFont)
          ? parsed.headingFont
          : DEFAULT_TYPOGRAPHY.headingFont,
      bodyFont:
        parsed.bodyFont && VALID_FONTS.has(parsed.bodyFont)
          ? parsed.bodyFont
          : DEFAULT_TYPOGRAPHY.bodyFont,
      poetryFont:
        parsed.poetryFont && VALID_FONTS.has(parsed.poetryFont)
          ? parsed.poetryFont
          : DEFAULT_TYPOGRAPHY.poetryFont,
      fontScale: clampFontScale(
        typeof parsed.fontScale === 'number' ? parsed.fontScale : DEFAULT_TYPOGRAPHY.fontScale
      ),
      lineSpacing:
        parsed.lineSpacing && parsed.lineSpacing in LINE_SPACING_VALUES
          ? parsed.lineSpacing
          : DEFAULT_TYPOGRAPHY.lineSpacing,
      readingWidth:
        parsed.readingWidth && parsed.readingWidth in READING_WIDTH_VALUES
          ? parsed.readingWidth
          : DEFAULT_TYPOGRAPHY.readingWidth,
    };
  } catch {
    return DEFAULT_TYPOGRAPHY;
  }
}

function loadColors(): ColorCustomizations {
  try {
    const raw = localStorage.getItem(COLORS_STORAGE_KEY);
    if (!raw) return DEFAULT_COLORS;
    const parsed = JSON.parse(raw) as Partial<ColorCustomizations>;
    return {
      background:
        parsed.background && VALID_BACKGROUNDS.has(parsed.background)
          ? parsed.background
          : DEFAULT_COLORS.background,
      bodyText:
        parsed.bodyText && VALID_TEXT_COLORS.has(parsed.bodyText)
          ? parsed.bodyText
          : DEFAULT_COLORS.bodyText,
      headingText:
        parsed.headingText && VALID_HEADING_COLORS.has(parsed.headingText)
          ? parsed.headingText
          : DEFAULT_COLORS.headingText,
      poetryText:
        parsed.poetryText && VALID_TEXT_COLORS.has(parsed.poetryText)
          ? parsed.poetryText
          : DEFAULT_COLORS.poetryText,
      metaText:
        parsed.metaText && VALID_TEXT_COLORS.has(parsed.metaText)
          ? parsed.metaText
          : DEFAULT_COLORS.metaText,
    };
  } catch {
    return DEFAULT_COLORS;
  }
}

export function findFontCss(id: ArabicFontId): string {
  return (ARABIC_FONT_OPTIONS.find((item) => item.id === id) ?? ARABIC_FONT_OPTIONS[0]).cssFamily;
}

function pickColorValue<T extends string>(
  list: ReadonlyArray<ColorOption<T>>,
  id: T,
  isDarkSurface: boolean
): string {
  const opt = list.find((c) => c.id === id);
  if (!opt || opt.id === 'default') return '';
  return isDarkSurface ? opt.darkValue : opt.lightValue;
}

interface ThemeContextValue {
  preference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  effectiveDark: boolean;
  setPreference: (pref: ThemePreference) => void;
  accent: AccentPalette;
  setAccent: (accent: AccentPalette) => void;
  colors: ColorCustomizations;
  updateColors: (patch: Partial<ColorCustomizations>) => void;
  typography: TypographyPreferences;
  updateTypography: (patch: Partial<TypographyPreferences>) => void;
  applyUnifiedFont: (font: ArabicFontId) => void;
  getSnapshot: () => AppearanceSnapshot;
  restoreSnapshot: (snapshot: AppearanceSnapshot) => void;
  applyRecommended: () => void;
  resetReadingPreferences: () => void;
  resetAllAppearance: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (isValidPreference(saved)) return saved;
    } catch {
      // ignore storage errors
    }
    return 'system';
  });

  const [accent, setAccentState] = useState<AccentPalette>(() => {
    try {
      const saved = localStorage.getItem(ACCENT_STORAGE_KEY);
      if (isValidAccent(saved)) return saved;
    } catch {
      // ignore storage errors
    }
    return 'ocean';
  });

  const [colors, setColorsState] = useState<ColorCustomizations>(loadColors);
  const [typography, setTypographyState] = useState<TypographyPreferences>(loadTypography);
  const [systemDark, setSystemDark] = useState<boolean>(getSystemDark);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const resolvedTheme: ResolvedTheme =
    preference === 'system' ? (systemDark ? 'dark' : 'light') : preference;

  const activeBgPreset = BACKGROUND_PRESETS.find((b) => b.id === colors.background);
  const effectiveDark =
    activeBgPreset && activeBgPreset.id !== 'default'
      ? activeBgPreset.isDark
      : resolvedTheme === 'dark';

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark', 'blue-glass');
    if (effectiveDark) {
      root.classList.add('dark');
    } else if (resolvedTheme === 'blue-glass' && colors.background === 'default') {
      root.classList.add('blue-glass');
    }
    root.setAttribute('data-theme', effectiveDark ? 'dark' : resolvedTheme === 'blue-glass' ? 'blue-glass' : 'light');
  }, [resolvedTheme, effectiveDark, colors.background]);

  useEffect(() => {
    document.documentElement.setAttribute('data-accent', accent);
  }, [accent]);

  useEffect(() => {
    const root = document.documentElement;
    const bg = BACKGROUND_PRESETS.find((b) => b.id === colors.background);

    if (bg && bg.id !== 'default') {
      root.setAttribute('data-bg-preset', bg.id);
      root.style.setProperty('--custom-bg-canvas', bg.canvas);
      root.style.setProperty('--custom-bg-surface', bg.surface);
      root.style.setProperty('--custom-bg-surface-subtle', bg.subtle);
      root.style.setProperty('--custom-bg-glass', bg.glass);
      root.style.setProperty('--custom-bg-glass-strong', bg.glassStrong);
    } else {
      root.removeAttribute('data-bg-preset');
      root.style.removeProperty('--custom-bg-canvas');
      root.style.removeProperty('--custom-bg-surface');
      root.style.removeProperty('--custom-bg-surface-subtle');
      root.style.removeProperty('--custom-bg-glass');
      root.style.removeProperty('--custom-bg-glass-strong');
    }

    const bodyColor = pickColorValue(TEXT_COLOR_OPTIONS, colors.bodyText, effectiveDark);
    const headingColor = pickColorValue(HEADING_COLOR_OPTIONS, colors.headingText, effectiveDark);
    const poetryColor = pickColorValue(TEXT_COLOR_OPTIONS, colors.poetryText, effectiveDark);
    const metaColor = pickColorValue(TEXT_COLOR_OPTIONS, colors.metaText, effectiveDark);

    if (bodyColor) root.style.setProperty('--text-body-custom', bodyColor);
    else root.style.removeProperty('--text-body-custom');

    if (headingColor) root.style.setProperty('--text-heading-custom', headingColor);
    else root.style.removeProperty('--text-heading-custom');

    if (poetryColor) root.style.setProperty('--text-poetry-custom', poetryColor);
    else root.style.removeProperty('--text-poetry-custom');

    if (metaColor) root.style.setProperty('--text-muted-custom', metaColor);
    else root.style.removeProperty('--text-muted-custom');
  }, [colors, effectiveDark]);

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--font-role-ui', findFontCss(typography.uiFont));
    root.style.setProperty('--font-role-heading', findFontCss(typography.headingFont));
    root.style.setProperty('--font-role-body', findFontCss(typography.bodyFont));
    root.style.setProperty('--font-role-poetry', findFontCss(typography.poetryFont));
    root.style.setProperty('--reading-scale', String(typography.fontScale));
    root.style.setProperty(
      '--reading-line-height',
      LINE_SPACING_VALUES[typography.lineSpacing].value
    );
    root.style.setProperty(
      '--reading-max-width',
      READING_WIDTH_VALUES[typography.readingWidth].value
    );
  }, [typography]);

  const setPreference = useCallback((pref: ThemePreference) => {
    setPreferenceState(pref);
    // Switching explicitly to a mode clears any conflicting background preset so user sees immediate effect
    setColorsState((prev) => {
      if (prev.background === 'default') return prev;
      const next = { ...prev, background: 'default' as BackgroundPresetId };
      try {
        localStorage.setItem(COLORS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
    try {
      localStorage.setItem(THEME_STORAGE_KEY, pref);
    } catch {
      // ignore storage errors
    }
  }, []);

  const setAccent = useCallback((next: AccentPalette) => {
    setAccentState(next);
    try {
      localStorage.setItem(ACCENT_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const updateColors = useCallback((patch: Partial<ColorCustomizations>) => {
    setColorsState((prev) => {
      const next: ColorCustomizations = { ...prev, ...patch };
      try {
        localStorage.setItem(COLORS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const updateTypography = useCallback((patch: Partial<TypographyPreferences>) => {
    setTypographyState((prev) => {
      const next: TypographyPreferences = {
        ...prev,
        ...patch,
        fontScale:
          patch.fontScale !== undefined ? clampFontScale(patch.fontScale) : prev.fontScale,
      };
      try {
        localStorage.setItem(TYPOGRAPHY_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const applyUnifiedFont = useCallback(
    (font: ArabicFontId) => {
      updateTypography({
        uiFont: font,
        headingFont: font,
        bodyFont: font,
        poetryFont: font,
      });
    },
    [updateTypography]
  );

  const getSnapshot = useCallback(
    (): AppearanceSnapshot => ({
      preference,
      accent,
      colors: { ...colors },
      typography: { ...typography },
    }),
    [preference, accent, colors, typography]
  );

  const restoreSnapshot = useCallback((snap: AppearanceSnapshot) => {
    setPreferenceState(snap.preference);
    setAccentState(snap.accent);
    setColorsState({ ...snap.colors });
    setTypographyState({ ...snap.typography });
    try {
      localStorage.setItem(THEME_STORAGE_KEY, snap.preference);
      localStorage.setItem(ACCENT_STORAGE_KEY, snap.accent);
      localStorage.setItem(COLORS_STORAGE_KEY, JSON.stringify(snap.colors));
      localStorage.setItem(TYPOGRAPHY_STORAGE_KEY, JSON.stringify(snap.typography));
    } catch {
      // ignore storage errors
    }
  }, []);

  const applyRecommended = useCallback(() => {
    restoreSnapshot(RECOMMENDED_APPEARANCE);
  }, [restoreSnapshot]);

  const resetReadingPreferences = useCallback(() => {
    setTypographyState(DEFAULT_TYPOGRAPHY);
    try {
      localStorage.removeItem(TYPOGRAPHY_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  const resetAllAppearance = useCallback(() => {
    setPreferenceState('system');
    setAccentState('ocean');
    setColorsState(DEFAULT_COLORS);
    setTypographyState(DEFAULT_TYPOGRAPHY);
    try {
      localStorage.removeItem(THEME_STORAGE_KEY);
      localStorage.removeItem(ACCENT_STORAGE_KEY);
      localStorage.removeItem(COLORS_STORAGE_KEY);
      localStorage.removeItem(TYPOGRAPHY_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  return (
    <ThemeContext.Provider
      value={{
        preference,
        resolvedTheme,
        effectiveDark,
        setPreference,
        accent,
        setAccent,
        colors,
        updateColors,
        typography,
        updateTypography,
        applyUnifiedFont,
        getSnapshot,
        restoreSnapshot,
        applyRecommended,
        resetReadingPreferences,
        resetAllAppearance,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
