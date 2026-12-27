import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export type ThemePreference = 'system' | 'light' | 'dark' | 'blue-glass';
export type ResolvedTheme = 'light' | 'dark' | 'blue-glass';

export type AccentPalette = 'ocean' | 'indigo' | 'emerald' | 'violet' | 'rose' | 'graphite';

export type HeadingFont = 'ibm-plex' | 'cairo' | 'amiri' | 'tajawal' | 'noto-naskh';
export type BodyFont = 'ibm-plex' | 'noto-naskh' | 'noto-sans' | 'amiri' | 'tajawal' | 'cairo';
export type PoetryFont = 'amiri' | 'noto-naskh' | 'cairo' | 'ibm-plex';

export type LineSpacing = 'compact' | 'normal' | 'relaxed';
export type ReadingWidth = 'narrow' | 'comfortable' | 'wide';

export interface TypographyPreferences {
  headingFont: HeadingFont;
  bodyFont: BodyFont;
  poetryFont: PoetryFont;
  fontScale: number;
  lineSpacing: LineSpacing;
  readingWidth: ReadingWidth;
}

export interface AccentPaletteOption {
  id: AccentPalette;
  label: string;
  swatch: string;
  darkSwatch: string;
}

export interface FontOption<T extends string> {
  id: T;
  label: string;
  hint: string;
  cssFamily: string;
}

export const ACCENT_PALETTES: ReadonlyArray<AccentPaletteOption> = [
  { id: 'ocean', label: 'أزرق بحري', swatch: '#007AFF', darkSwatch: '#0A84FF' },
  { id: 'indigo', label: 'نيلي', swatch: '#4F46E5', darkSwatch: '#818CF8' },
  { id: 'emerald', label: 'زمردي', swatch: '#059669', darkSwatch: '#34D399' },
  { id: 'violet', label: 'بنفسجي', swatch: '#7C3AED', darkSwatch: '#A78BFA' },
  { id: 'rose', label: 'وردي هادئ', swatch: '#BE123C', darkSwatch: '#FB7185' },
  { id: 'graphite', label: 'رمادي فحمي', swatch: '#334155', darkSwatch: '#94A3B8' },
];

export const HEADING_FONT_OPTIONS: ReadonlyArray<FontOption<HeadingFont>> = [
  {
    id: 'ibm-plex',
    label: 'IBM Plex Arabic',
    hint: 'معاصر ومتوازن',
    cssFamily: '"IBM Plex Sans Arabic", -apple-system, BlinkMacSystemFont, system-ui, sans-serif',
  },
  {
    id: 'cairo',
    label: 'Cairo',
    hint: 'هندسي واضح',
    cssFamily: '"Cairo", "IBM Plex Sans Arabic", system-ui, sans-serif',
  },
  {
    id: 'amiri',
    label: 'Amiri',
    hint: 'نسخ أدبي كلاسيكي',
    cssFamily: '"Amiri", Georgia, "Times New Roman", serif',
  },
  {
    id: 'tajawal',
    label: 'Tajawal',
    hint: 'خفيف وناعم',
    cssFamily: '"Tajawal", "IBM Plex Sans Arabic", system-ui, sans-serif',
  },
  {
    id: 'noto-naskh',
    label: 'Noto Naskh Arabic',
    hint: 'رصين للمقالات',
    cssFamily: '"Noto Naskh Arabic", "Amiri", Georgia, serif',
  },
];

export const BODY_FONT_OPTIONS: ReadonlyArray<FontOption<BodyFont>> = [
  {
    id: 'ibm-plex',
    label: 'IBM Plex Arabic',
    hint: 'مريح للشاشات',
    cssFamily: '"IBM Plex Sans Arabic", -apple-system, BlinkMacSystemFont, system-ui, sans-serif',
  },
  {
    id: 'noto-naskh',
    label: 'Noto Naskh Arabic',
    hint: 'كلاسيكي للقراءة الطويلة',
    cssFamily: '"Noto Naskh Arabic", "Amiri", Georgia, serif',
  },
  {
    id: 'noto-sans',
    label: 'Noto Sans Arabic',
    hint: 'واضح ومحايد',
    cssFamily: '"Noto Sans Arabic", "IBM Plex Sans Arabic", system-ui, sans-serif',
  },
  {
    id: 'amiri',
    label: 'Amiri',
    hint: 'طابع صحفي وكتابي',
    cssFamily: '"Amiri", Georgia, "Times New Roman", serif',
  },
  {
    id: 'tajawal',
    label: 'Tajawal',
    hint: 'انسيابي وسلس',
    cssFamily: '"Tajawal", "IBM Plex Sans Arabic", system-ui, sans-serif',
  },
  {
    id: 'cairo',
    label: 'Cairo',
    hint: 'حروف بارزة وواضحة',
    cssFamily: '"Cairo", "IBM Plex Sans Arabic", system-ui, sans-serif',
  },
];

export const POETRY_FONT_OPTIONS: ReadonlyArray<FontOption<PoetryFont>> = [
  {
    id: 'amiri',
    label: 'Amiri',
    hint: 'الأنسب للشعر والتشكيل',
    cssFamily: '"Amiri", Georgia, "Times New Roman", serif',
  },
  {
    id: 'noto-naskh',
    label: 'Noto Naskh Arabic',
    hint: 'نسخ صافٍ واضح',
    cssFamily: '"Noto Naskh Arabic", "Amiri", Georgia, serif',
  },
  {
    id: 'cairo',
    label: 'Cairo',
    hint: 'حديث لقصيدة النثر',
    cssFamily: '"Cairo", "IBM Plex Sans Arabic", system-ui, sans-serif',
  },
  {
    id: 'ibm-plex',
    label: 'IBM Plex Arabic',
    hint: 'متسق مع واجهة المجلة',
    cssFamily: '"IBM Plex Sans Arabic", -apple-system, BlinkMacSystemFont, system-ui, sans-serif',
  },
];

export const LINE_SPACING_VALUES: Record<LineSpacing, { label: string; value: string }> = {
  compact: { label: 'مضغوط', value: '1.75' },
  normal: { label: 'معتدل', value: '1.95' },
  relaxed: { label: 'مريح', value: '2.2' },
};

export const READING_WIDTH_VALUES: Record<ReadingWidth, { label: string; value: string }> = {
  narrow: { label: 'ضيّق', value: '58ch' },
  comfortable: { label: 'متوازن', value: '68ch' },
  wide: { label: 'واسع', value: '78ch' },
};

export const DEFAULT_TYPOGRAPHY: TypographyPreferences = {
  headingFont: 'ibm-plex',
  bodyFont: 'ibm-plex',
  poetryFont: 'amiri',
  fontScale: 1,
  lineSpacing: 'normal',
  readingWidth: 'comfortable',
};

const THEME_STORAGE_KEY = 'almasaha-theme';
const ACCENT_STORAGE_KEY = 'almasaha-accent';
const TYPOGRAPHY_STORAGE_KEY = 'almasaha-typography-v1';

const VALID_ACCENTS = new Set<AccentPalette>(ACCENT_PALETTES.map((p) => p.id));
const VALID_HEADING_FONTS = new Set<HeadingFont>(HEADING_FONT_OPTIONS.map((f) => f.id));
const VALID_BODY_FONTS = new Set<BodyFont>(BODY_FONT_OPTIONS.map((f) => f.id));
const VALID_POETRY_FONTS = new Set<PoetryFont>(POETRY_FONT_OPTIONS.map((f) => f.id));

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
  return Math.round(Math.min(1.25, Math.max(0.9, value)) * 100) / 100;
}

function loadTypography(): TypographyPreferences {
  try {
    const raw = localStorage.getItem(TYPOGRAPHY_STORAGE_KEY);
    if (!raw) return DEFAULT_TYPOGRAPHY;
    const parsed = JSON.parse(raw) as Partial<TypographyPreferences>;
    return {
      headingFont:
        parsed.headingFont && VALID_HEADING_FONTS.has(parsed.headingFont)
          ? parsed.headingFont
          : DEFAULT_TYPOGRAPHY.headingFont,
      bodyFont:
        parsed.bodyFont && VALID_BODY_FONTS.has(parsed.bodyFont)
          ? parsed.bodyFont
          : DEFAULT_TYPOGRAPHY.bodyFont,
      poetryFont:
        parsed.poetryFont && VALID_POETRY_FONTS.has(parsed.poetryFont)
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

function findFontCss<T extends string>(
  list: ReadonlyArray<FontOption<T>>,
  id: T
): string {
  return (list.find((item) => item.id === id) ?? list[0]).cssFamily;
}

interface ThemeContextValue {
  preference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setPreference: (pref: ThemePreference) => void;
  accent: AccentPalette;
  setAccent: (accent: AccentPalette) => void;
  typography: TypographyPreferences;
  updateTypography: (patch: Partial<TypographyPreferences>) => void;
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

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark', 'blue-glass');
    if (resolvedTheme === 'dark') {
      root.classList.add('dark');
    } else if (resolvedTheme === 'blue-glass') {
      root.classList.add('blue-glass');
    }
    root.setAttribute('data-theme', resolvedTheme);
  }, [resolvedTheme]);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-accent', accent);
  }, [accent]);

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty(
      '--font-role-heading',
      findFontCss(HEADING_FONT_OPTIONS, typography.headingFont)
    );
    root.style.setProperty(
      '--font-role-body',
      findFontCss(BODY_FONT_OPTIONS, typography.bodyFont)
    );
    root.style.setProperty(
      '--font-role-poetry',
      findFontCss(POETRY_FONT_OPTIONS, typography.poetryFont)
    );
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

  const resetReadingPreferences = useCallback(() => {
    setTypographyState(DEFAULT_TYPOGRAPHY);
    try {
      localStorage.removeItem(TYPOGRAPHY_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  const resetAllAppearance = useCallback(() => {
    setPreference('system');
    setAccent('ocean');
    resetReadingPreferences();
  }, [setPreference, setAccent, resetReadingPreferences]);

  return (
    <ThemeContext.Provider
      value={{
        preference,
        resolvedTheme,
        setPreference,
        accent,
        setAccent,
        typography,
        updateTypography,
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
