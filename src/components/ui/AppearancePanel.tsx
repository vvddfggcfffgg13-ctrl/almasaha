import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  BookOpen,
  Check,
  Droplets,
  Eye,
  EyeOff,
  Minus,
  Monitor,
  Moon,
  Palette,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  Type,
  X,
} from 'lucide-react';
import {
  ACCENT_PALETTES,
  ARABIC_FONT_OPTIONS,
  BACKGROUND_PRESETS,
  HEADING_COLOR_OPTIONS,
  LINE_SPACING_VALUES,
  READING_WIDTH_VALUES,
  TEXT_COLOR_OPTIONS,
  findFontCss,
  useTheme,
  type AppearanceSnapshot,
  type ArabicFontId,
  type ThemePreference,
} from '../../contexts/ThemeContext';

type SectionId = 'appearance' | 'colors' | 'fonts' | 'reading';

const MODE_OPTIONS: ReadonlyArray<{
  id: ThemePreference;
  label: string;
  hint: string;
  icon: typeof Sun;
}> = [
  { id: 'light', label: 'فاتح', hint: 'إضاءة نهارية مريحة', icon: Sun },
  { id: 'dark', label: 'داكن', hint: 'مريح للقراءة الليلية', icon: Moon },
  { id: 'system', label: 'تلقائي', hint: 'يتبع إعدادات الجهاز', icon: Monitor },
  { id: 'blue-glass', label: 'أزرق زجاجي', hint: 'طابع زجاجي هادئ', icon: Droplets },
];

const QUICK_SECTIONS: ReadonlyArray<{
  id: SectionId;
  label: string;
  icon: typeof Palette;
}> = [
  { id: 'appearance', label: 'المظهر والخلفيات', icon: Sun },
  { id: 'colors', label: 'الألوان والنصوص', icon: Palette },
  { id: 'fonts', label: 'الخطوط العربية', icon: Type },
  { id: 'reading', label: 'إعدادات القراءة', icon: BookOpen },
];

interface AppearancePanelProps {
  variant: 'desktop' | 'mobile';
}

export function AppearancePanel({ variant }: AppearancePanelProps) {
  const {
    preference,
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
    resetAllAppearance,
  } = useTheme();

  const [open, setOpen] = useState(false);
  const [showPreview, setShowPreview] = useState(true);
  const [activeFontRole, setActiveFontRole] = useState<'all' | 'uiFont' | 'headingFont' | 'bodyFont' | 'poetryFont'>('bodyFont');
  const [activeSection, setActiveSection] = useState<SectionId>('appearance');
  const [savedNotice, setSavedNotice] = useState(false);

  const snapshotRef = useRef<AppearanceSnapshot | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const sectionRefs = useRef<Record<SectionId, HTMLElement | null>>({
    appearance: null,
    colors: null,
    fonts: null,
    reading: null,
  });

  const openPanel = () => {
    snapshotRef.current = getSnapshot();
    setSavedNotice(false);
    setOpen(true);
  };

  const handleApplyAndClose = () => {
    snapshotRef.current = null;
    setSavedNotice(true);
    setOpen(false);
  };

  const handleCancel = () => {
    if (snapshotRef.current) {
      restoreSnapshot(snapshotRef.current);
      snapshotRef.current = null;
    }
    setOpen(false);
  };

  // Lock background page scroll while panel is open & handle Escape
  useEffect(() => {
    if (!open) return;

    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverscroll = document.body.style.overscrollBehavior;

    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleCancel();
      }
    };
    document.addEventListener('keydown', handleKey);

    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overscrollBehavior = prevBodyOverscroll;
      document.removeEventListener('keydown', handleKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const scrollToSection = (id: SectionId) => {
    setActiveSection(id);
    const el = sectionRefs.current[id];
    const container = scrollAreaRef.current;
    if (el && container) {
      const top = Math.max(0, el.offsetTop - 12);
      container.scrollTo({ top, behavior: 'smooth' });
    }
  };

  const activePalette = ACCENT_PALETTES.find((p) => p.id === accent) ?? ACCENT_PALETTES[0];
  const scalePercent = Math.round(typography.fontScale * 100);
  const lightBackgrounds = BACKGROUND_PRESETS.filter((b) => b.group === 'light');
  const darkBackgrounds = BACKGROUND_PRESETS.filter((b) => b.group === 'dark');
  const defaultBackground = BACKGROUND_PRESETS[0];

  const resolvedFontLabel = (id: ArabicFontId) =>
    ARABIC_FONT_OPTIONS.find((f) => f.id === id)?.label ?? id;

  const isUnifiedFont =
    typography.uiFont === typography.headingFont &&
    typography.headingFont === typography.bodyFont &&
    typography.bodyFont === typography.poetryFont;

  const currentRoleFont: ArabicFontId =
    activeFontRole === 'all'
      ? typography.bodyFont
      : typography[activeFontRole];

  const handleSelectFont = (fontId: ArabicFontId) => {
    if (activeFontRole === 'all') {
      applyUnifiedFont(fontId);
    } else {
      updateTypography({ [activeFontRole]: fontId });
    }
  };

  const overlay =
    open && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-0 z-[70] flex justify-end"
            dir="rtl"
            role="presentation"
          >
            {/* Backdrop (visible on desktop; hidden behind full-screen mobile sheet) */}
            <div
              className="hidden lg:block fixed inset-0 bg-black/45 backdrop-blur-[3px] transition-opacity"
              onClick={handleCancel}
              aria-hidden="true"
            />

            {/* Full-screen on mobile (100vw x 100dvh), spacious full-height settings studio on desktop */}
            <div
              role="dialog"
              aria-modal="true"
              aria-label="إعدادات المظهر والخطوط والقراءة"
              className="relative z-10 w-full h-[100dvh] lg:w-[min(92vw,760px)] lg:max-w-[760px] flex flex-col bg-canvas text-ink lg:border-r lg:border-[var(--border-strong)] lg:shadow-2xl animate-soft-enter"
            >
              {/* Sticky Header with safe-area support */}
              <header
                className="shrink-0 bg-surface/95 backdrop-blur-xl hairline-b px-4 sm:px-6 pb-3"
                style={{ paddingTop: 'max(0.875rem, env(safe-area-inset-top, 0px))' }}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={handleCancel}
                      aria-label="رجوع وإلغاء التعديلات غير المحفوظة"
                      className="ios-tap lg:hidden w-9 h-9 rounded-full bg-surface-subtle inline-flex items-center justify-center text-ink shrink-0 cursor-pointer"
                    >
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <div className="min-w-0">
                      <h2 className="text-base sm:text-lg font-bold text-ink leading-tight truncate">
                        المظهر والخطوط والقراءة
                      </h2>
                      <p className="text-[11px] sm:text-xs text-ink-muted truncate">
                        خصّص تجربة القراءة الكاملة لمجلة المساحة — تُحفظ على جهازك فقط
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowPreview((p) => !p)}
                      className="ios-tap h-9 px-2.5 sm:px-3 rounded-full bg-surface-subtle text-xs font-medium text-ink-secondary hover:text-ink inline-flex items-center gap-1.5 cursor-pointer"
                      aria-pressed={showPreview}
                    >
                      {showPreview ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      <span className="hidden sm:inline">{showPreview ? 'إخفاء المعاينة' : 'إظهار المعاينة'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleCancel}
                      aria-label="إغلاق إعدادات المظهر"
                      className="ios-tap w-9 h-9 rounded-full bg-surface-subtle inline-flex items-center justify-center text-ink-secondary hover:text-ink cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Quick-jump Section Bar (scrollable on very narrow phones) */}
                <nav
                  aria-label="أقسام التخصيص"
                  className="mt-3 flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
                >
                  {QUICK_SECTIONS.map(({ id, label, icon: Icon }) => {
                    const active = activeSection === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => scrollToSection(id)}
                        className={`ios-tap shrink-0 h-8 px-3 rounded-full text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                          active
                            ? 'bg-accent text-white shadow-sm'
                            : 'bg-surface-subtle text-ink-secondary hover:text-ink'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </nav>
              </header>

              {/* Fully Vertically Scrollable Body — ZERO fixed height clipping */}
              <div
                ref={scrollAreaRef}
                className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 py-5 space-y-6"
              >
                {/* Live Reading Preview */}
                {showPreview && (
                  <section
                    aria-label="معاينة مباشرة"
                    className="ios-card-lg p-5 sm:p-6 space-y-3 border border-[var(--border-hairline)]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-accent">معاينة مباشرة</span>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={applyRecommended}
                          className="ios-tap px-3 py-1 rounded-full bg-accent-soft text-accent text-[11px] font-semibold cursor-pointer hover:opacity-90"
                        >
                          الإعدادات الموصى بها
                        </button>
                        <button
                          type="button"
                          onClick={resetAllAppearance}
                          className="ios-tap px-3 py-1 rounded-full bg-surface-subtle text-ink-secondary text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer hover:text-ink"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>الافتراضي</span>
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <h3
                        className="font-bold leading-snug"
                        style={{
                          fontFamily: findFontCss(typography.headingFont),
                          fontSize: `${Math.round(22 * typography.fontScale)}px`,
                        }}
                      >
                        مساحة هادئة للكتابة والتأمل
                      </h3>
                      <p
                        className="reading-prose"
                        style={{
                          fontSize: `${Math.round(15 * typography.fontScale)}px`,
                          lineHeight: LINE_SPACING_VALUES[typography.lineSpacing].value,
                        }}
                      >
                        هذا النص يعكس خياراتك الحالية للخط والحجم وتباعد الأسطر وألوان الخلفية والمحتوى أثناء قراءة المقالات والدراسات في مجلة المساحة.
                      </p>
                      <p
                        className="poem-verse text-center pt-2 hairline-t"
                        style={{
                          fontFamily: findFontCss(typography.poetryFont),
                          fontSize: `${Math.round(18 * typography.fontScale)}px`,
                        }}
                      >
                        يا دجلةَ الخيرِ يا أمَّ البساتينِ
                      </p>
                      <p className="text-[11px] text-ink-muted flex flex-wrap items-center gap-2 pt-1">
                        <span>الواجهة: {resolvedFontLabel(typography.uiFont)}</span>
                        <span>·</span>
                        <span>العناوين: {resolvedFontLabel(typography.headingFont)}</span>
                        <span>·</span>
                        <span>الحجم: {scalePercent}%</span>
                      </p>
                    </div>
                  </section>
                )}

                {/* SECTION 1: Appearance Modes & Full-Screen Backgrounds */}
                <section
                  ref={(el) => { sectionRefs.current.appearance = el; }}
                  className="ios-card-lg p-5 sm:p-6 space-y-5 scroll-mt-4"
                >
                  <div className="flex items-center gap-2">
                    <Sun className="w-4 h-4 text-accent shrink-0" />
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-ink">المظهر والخلفيات</h3>
                      <p className="text-xs text-ink-muted">اختر نمط الإضاءة ولون خلفية الصفحة بالكامل</p>
                    </div>
                  </div>

                  {/* 4 Appearance Modes */}
                  <div className="space-y-2.5">
                    <p className="text-xs font-semibold text-ink-secondary">نمط الإضاءة الأساسي</p>
                    <div role="radiogroup" aria-label="نمط الإضاءة" className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {MODE_OPTIONS.map(({ id, label, hint, icon: Icon }) => {
                        const active = preference === id && (id === 'blue-glass' || colors.background === 'default');
                        return (
                          <button
                            key={id}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => setPreference(id)}
                            className={`ios-tap p-3 rounded-2xl text-right hairline flex flex-col gap-2 cursor-pointer transition-colors ${
                              active
                                ? 'bg-accent-soft border-accent/50 text-accent'
                                : 'bg-surface-subtle/45 text-ink hover:bg-surface-subtle'
                            }`}
                          >
                            <div className="flex items-center justify-between w-full">
                              <Icon className="w-4 h-4 shrink-0" />
                              {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                            </div>
                            <div>
                              <span className="block text-xs font-bold">{label}</span>
                              <span className="block text-[10px] text-ink-muted leading-snug mt-0.5">{hint}</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Background Presets */}
                  <div className="space-y-3 pt-4 hairline-t">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-ink-secondary">خلفية الشاشة الكاملة</p>
                      <button
                        type="button"
                        onClick={() => updateColors({ background: 'default' })}
                        className={`ios-tap px-2.5 py-1 rounded-full text-[11px] font-medium cursor-pointer ${
                          colors.background === 'default'
                            ? 'bg-accent-soft text-accent font-semibold'
                            : 'bg-surface-subtle text-ink-muted hover:text-ink'
                        }`}
                      >
                        {defaultBackground.label}
                      </button>
                    </div>

                    <div className="space-y-2">
                      <p className="text-[11px] font-medium text-ink-muted">خلفيات فاتحة وورقية</p>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {lightBackgrounds.map((bg) => {
                          const active = colors.background === bg.id;
                          return (
                            <button
                              key={bg.id}
                              type="button"
                              onClick={() => updateColors({ background: bg.id })}
                              aria-pressed={active}
                              className={`ios-tap px-3 py-2.5 rounded-xl hairline flex items-center gap-2.5 text-right cursor-pointer transition-colors ${
                                active
                                  ? 'bg-accent-soft border-accent/55 font-semibold'
                                  : 'bg-surface-subtle/35 hover:bg-surface-subtle'
                              }`}
                            >
                              <span
                                className="w-7 h-7 rounded-lg shrink-0 border border-black/15 inline-flex items-center justify-center"
                                style={{ background: bg.swatch }}
                              >
                                {active && <Check className="w-3.5 h-3.5 text-slate-900" strokeWidth={2.5} />}
                              </span>
                              <span className="text-xs text-ink truncate">{bg.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-2 pt-2">
                      <p className="text-[11px] font-medium text-ink-muted">خلفيات داكنة وليلية</p>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {darkBackgrounds.map((bg) => {
                          const active = colors.background === bg.id;
                          return (
                            <button
                              key={bg.id}
                              type="button"
                              onClick={() => updateColors({ background: bg.id })}
                              aria-pressed={active}
                              className={`ios-tap px-3 py-2.5 rounded-xl hairline flex items-center gap-2.5 text-right cursor-pointer transition-colors ${
                                active
                                  ? 'bg-accent-soft border-accent/55 font-semibold'
                                  : 'bg-surface-subtle/35 hover:bg-surface-subtle'
                              }`}
                            >
                              <span
                                className="w-7 h-7 rounded-lg shrink-0 border border-white/20 inline-flex items-center justify-center"
                                style={{ background: bg.swatch }}
                              >
                                {active && <Check className="w-3.5 h-3.5 text-white" strokeWidth={2.5} />}
                              </span>
                              <span className="text-xs text-ink truncate">{bg.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </section>

                {/* SECTION 2: Accent, Text & Heading Colors */}
                <section
                  ref={(el) => { sectionRefs.current.colors = el; }}
                  className="ios-card-lg p-5 sm:p-6 space-y-5 scroll-mt-4"
                >
                  <div className="flex items-center gap-2">
                    <Palette className="w-4 h-4 text-accent shrink-0" />
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-ink">الألوان والنصوص</h3>
                      <p className="text-xs text-ink-muted">تخصيص مستقل للون المميّز والنصوص والعناوين والشعر</p>
                    </div>
                  </div>

                  {/* Accent Color */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-ink-secondary">اللون المميّز (الأزرار والروابط)</p>
                      <span className="text-xs font-medium text-accent">{activePalette.label}</span>
                    </div>
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                      {ACCENT_PALETTES.map((palette) => {
                        const active = accent === palette.id;
                        const dot = effectiveDark ? palette.darkSwatch : palette.swatch;
                        return (
                          <button
                            key={palette.id}
                            type="button"
                            onClick={() => setAccent(palette.id)}
                            aria-pressed={active}
                            className={`ios-tap px-2 py-2.5 rounded-xl hairline flex flex-col items-center gap-1.5 cursor-pointer transition-colors ${
                              active
                                ? 'bg-accent-soft border-accent/55 text-ink font-semibold'
                                : 'bg-surface-subtle/35 text-ink-secondary hover:bg-surface-subtle'
                            }`}
                          >
                            <span
                              className={`w-7 h-7 rounded-full inline-flex items-center justify-center ${
                                active ? 'ring-2 ring-offset-2 ring-offset-surface ring-accent/45' : ''
                              }`}
                              style={{ backgroundColor: dot }}
                            >
                              {active && <Check className="w-3.5 h-3.5 text-white" strokeWidth={2.5} />}
                            </span>
                            <span className="text-[11px] whitespace-nowrap">{palette.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Heading Color */}
                  <div className="space-y-2.5 pt-4 hairline-t">
                    <p className="text-xs font-semibold text-ink-secondary">لون العناوين الرئيسية والفرعية</p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {HEADING_COLOR_OPTIONS.map((opt) => {
                        const active = colors.headingText === opt.id;
                        const previewSwatch =
                          opt.id === 'accent'
                            ? effectiveDark
                              ? activePalette.darkSwatch
                              : activePalette.swatch
                            : opt.id === 'default'
                            ? opt.swatch
                            : effectiveDark
                            ? opt.darkValue
                            : opt.lightValue;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => updateColors({ headingText: opt.id })}
                            aria-pressed={active}
                            className={`ios-tap px-3 py-2 rounded-xl hairline flex items-center gap-2 text-xs cursor-pointer transition-colors ${
                              active
                                ? 'bg-accent-soft border-accent/55 text-ink font-semibold'
                                : 'bg-surface-subtle/35 text-ink-secondary hover:bg-surface-subtle'
                            }`}
                          >
                            <span
                              className="w-5 h-5 rounded-full border border-black/15 shrink-0"
                              style={{ background: previewSwatch }}
                            />
                            <span className="truncate">{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Body Text Color */}
                  <div className="space-y-2.5 pt-4 hairline-t">
                    <p className="text-xs font-semibold text-ink-secondary">لون نص المقالات والمحتوى</p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {TEXT_COLOR_OPTIONS.map((opt) => {
                        const active = colors.bodyText === opt.id;
                        const previewSwatch =
                          opt.id === 'default'
                            ? opt.swatch
                            : effectiveDark
                            ? opt.darkValue
                            : opt.lightValue;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => updateColors({ bodyText: opt.id })}
                            aria-pressed={active}
                            className={`ios-tap px-3 py-2 rounded-xl hairline flex items-center gap-2 text-xs cursor-pointer transition-colors ${
                              active
                                ? 'bg-accent-soft border-accent/55 text-ink font-semibold'
                                : 'bg-surface-subtle/35 text-ink-secondary hover:bg-surface-subtle'
                            }`}
                          >
                            <span
                              className="w-5 h-5 rounded-full border border-black/15 shrink-0"
                              style={{ background: previewSwatch }}
                            />
                            <span className="truncate">{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Poetry Text Color */}
                  <div className="space-y-2.5 pt-4 hairline-t">
                    <p className="text-xs font-semibold text-ink-secondary">لون نص القصائد والشعر</p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {TEXT_COLOR_OPTIONS.map((opt) => {
                        const active = colors.poetryText === opt.id;
                        const previewSwatch =
                          opt.id === 'default'
                            ? opt.swatch
                            : effectiveDark
                            ? opt.darkValue
                            : opt.lightValue;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => updateColors({ poetryText: opt.id })}
                            aria-pressed={active}
                            className={`ios-tap px-3 py-2 rounded-xl hairline flex items-center gap-2 text-xs cursor-pointer transition-colors ${
                              active
                                ? 'bg-accent-soft border-accent/55 text-ink font-semibold'
                                : 'bg-surface-subtle/35 text-ink-secondary hover:bg-surface-subtle'
                            }`}
                          >
                            <span
                              className="w-5 h-5 rounded-full border border-black/15 shrink-0"
                              style={{ background: previewSwatch }}
                            />
                            <span className="truncate">{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Metadata Text Color */}
                  <div className="space-y-2.5 pt-4 hairline-t">
                    <p className="text-xs font-semibold text-ink-secondary">لون البيانات الثانوية والتواريخ</p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {TEXT_COLOR_OPTIONS.map((opt) => {
                        const active = colors.metaText === opt.id;
                        const previewSwatch =
                          opt.id === 'default'
                            ? opt.swatch
                            : effectiveDark
                            ? opt.darkValue
                            : opt.lightValue;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => updateColors({ metaText: opt.id })}
                            aria-pressed={active}
                            className={`ios-tap px-3 py-2 rounded-xl hairline flex items-center gap-2 text-xs cursor-pointer transition-colors ${
                              active
                                ? 'bg-accent-soft border-accent/55 text-ink font-semibold'
                                : 'bg-surface-subtle/35 text-ink-secondary hover:bg-surface-subtle'
                            }`}
                          >
                            <span
                              className="w-5 h-5 rounded-full border border-black/15 shrink-0"
                              style={{ background: previewSwatch }}
                            />
                            <span className="truncate">{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </section>

                {/* SECTION 3: 11 Arabic Fonts across 4 Typography Roles + Unified */}
                <section
                  ref={(el) => { sectionRefs.current.fonts = el; }}
                  className="ios-card-lg p-5 sm:p-6 space-y-5 scroll-mt-4"
                >
                  <div className="flex items-center gap-2">
                    <Type className="w-4 h-4 text-accent shrink-0" />
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-ink">مكتبة الخطوط العربية (11 خطاً)</h3>
                      <p className="text-xs text-ink-muted">اختر خطاً موحداً للموقع أو خصّص كل عنصر على حدة</p>
                    </div>
                  </div>

                  {/* Role Switcher */}
                  <div
                    role="tablist"
                    aria-label="دور الخط"
                    className="flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-surface-subtle"
                  >
                    {(
                      [
                        { id: 'all', label: isUnifiedFont ? 'كامل الموقع (موحّد)' : 'كامل الموقع' },
                        { id: 'uiFont', label: 'الواجهة' },
                        { id: 'headingFont', label: 'العناوين' },
                        { id: 'bodyFont', label: 'المقالات' },
                        { id: 'poetryFont', label: 'الشعر والقصائد' },
                      ] as const
                    ).map((role) => {
                      const active = activeFontRole === role.id;
                      return (
                        <button
                          key={role.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setActiveFontRole(role.id)}
                          className={`ios-tap flex-1 min-w-[92px] py-2 px-3 rounded-xl text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                            active
                              ? 'bg-surface text-ink shadow-sm font-semibold'
                              : 'text-ink-muted hover:text-ink'
                          }`}
                        >
                          {role.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* All 11 Arabic Fonts Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {ARABIC_FONT_OPTIONS.map((font) => {
                      const active =
                        activeFontRole === 'all'
                          ? isUnifiedFont && typography.bodyFont === font.id
                          : currentRoleFont === font.id;
                      return (
                        <button
                          key={font.id}
                          type="button"
                          onClick={() => handleSelectFont(font.id)}
                          aria-pressed={active}
                          className={`ios-tap p-3.5 rounded-2xl hairline text-right flex flex-col gap-1.5 cursor-pointer transition-colors ${
                            active
                              ? 'bg-accent-soft border-accent/55'
                              : 'bg-surface-subtle/35 hover:bg-surface-subtle'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 w-full">
                            <span className={`text-xs font-bold ${active ? 'text-accent' : 'text-ink'}`}>
                              {font.label}
                            </span>
                            {active && <Check className="w-4 h-4 text-accent shrink-0" />}
                          </div>
                          <span
                            className="text-base text-ink leading-relaxed"
                            style={{ fontFamily: font.cssFamily }}
                          >
                            {font.sample}
                          </span>
                          <span className="text-[11px] text-ink-muted">{font.hint}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Active Font Summary */}
                  <div className="p-3.5 rounded-xl bg-surface-subtle/60 grid grid-cols-2 sm:grid-cols-4 gap-3 text-[11px]">
                    <div>
                      <span className="block text-ink-muted">الواجهة</span>
                      <span className="font-semibold text-ink">{resolvedFontLabel(typography.uiFont)}</span>
                    </div>
                    <div>
                      <span className="block text-ink-muted">العناوين</span>
                      <span className="font-semibold text-ink">{resolvedFontLabel(typography.headingFont)}</span>
                    </div>
                    <div>
                      <span className="block text-ink-muted">المقالات</span>
                      <span className="font-semibold text-ink">{resolvedFontLabel(typography.bodyFont)}</span>
                    </div>
                    <div>
                      <span className="block text-ink-muted">الشعر</span>
                      <span className="font-semibold text-ink">{resolvedFontLabel(typography.poetryFont)}</span>
                    </div>
                  </div>
                </section>

                {/* SECTION 4: Reading Size, Line Spacing & Width */}
                <section
                  ref={(el) => { sectionRefs.current.reading = el; }}
                  className="ios-card-lg p-5 sm:p-6 space-y-5 scroll-mt-4"
                >
                  <div className="flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-accent shrink-0" />
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-ink">إعدادات القراءة</h3>
                      <p className="text-xs text-ink-muted">تحكّم في حجم الخط وتباعد الأسطر وعرض عمود القراءة</p>
                    </div>
                  </div>

                  {/* Font Scale */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <label htmlFor="appearance-font-scale" className="text-xs font-semibold text-ink-secondary">
                        حجم النص
                      </label>
                      <span className="font-mono tabular-nums text-sm font-bold text-accent">
                        {scalePercent}%
                      </span>
                    </div>
                    <input
                      id="appearance-font-scale"
                      type="range"
                      min={0.85}
                      max={1.3}
                      step={0.05}
                      value={typography.fontScale}
                      onChange={(e) => updateTypography({ fontScale: Number(e.target.value) })}
                      className="w-full accent-[var(--brand-accent)] cursor-pointer"
                    />
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => updateTypography({ fontScale: typography.fontScale - 0.05 })}
                        disabled={typography.fontScale <= 0.85}
                        className="ios-tap h-10 rounded-xl bg-surface-subtle hairline inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-ink hover:bg-line disabled:opacity-40 cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                        <span>تصغير</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => updateTypography({ fontScale: 1 })}
                        className="ios-tap h-10 rounded-xl bg-surface-subtle hairline text-xs font-semibold text-ink-secondary hover:text-ink cursor-pointer"
                      >
                        الحجم القياسي (100%)
                      </button>
                      <button
                        type="button"
                        onClick={() => updateTypography({ fontScale: typography.fontScale + 0.05 })}
                        disabled={typography.fontScale >= 1.3}
                        className="ios-tap h-10 rounded-xl bg-surface-subtle hairline inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-ink hover:bg-line disabled:opacity-40 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>تكبير</span>
                      </button>
                    </div>
                  </div>

                  {/* Line Spacing */}
                  <div className="space-y-2.5 pt-4 hairline-t">
                    <p className="text-xs font-semibold text-ink-secondary">تباعد الأسطر</p>
                    <div role="radiogroup" aria-label="تباعد الأسطر" className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-surface-subtle">
                      {(Object.keys(LINE_SPACING_VALUES) as Array<keyof typeof LINE_SPACING_VALUES>).map((key) => {
                        const active = typography.lineSpacing === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => updateTypography({ lineSpacing: key })}
                            className={`ios-tap py-2.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                              active ? 'bg-surface text-ink shadow-sm font-semibold' : 'text-ink-muted hover:text-ink'
                            }`}
                          >
                            {LINE_SPACING_VALUES[key].label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Reading Width */}
                  <div className="space-y-2.5 pt-4 hairline-t">
                    <p className="text-xs font-semibold text-ink-secondary">عرض عمود القراءة</p>
                    <div role="radiogroup" aria-label="عرض عمود القراءة" className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-surface-subtle">
                      {(Object.keys(READING_WIDTH_VALUES) as Array<keyof typeof READING_WIDTH_VALUES>).map((key) => {
                        const active = typography.readingWidth === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => updateTypography({ readingWidth: key })}
                            className={`ios-tap py-2.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                              active ? 'bg-surface text-ink shadow-sm font-semibold' : 'text-ink-muted hover:text-ink'
                            }`}
                          >
                            {READING_WIDTH_VALUES[key].label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </section>

                {/* Spacer so last card scrolls comfortably above sticky footer */}
                <div className="h-4" aria-hidden="true" />
              </div>

              {/* Sticky Footer Action Bar — always accessible with mobile safe-area */}
              <footer
                className="shrink-0 bg-surface/95 backdrop-blur-xl hairline-t px-4 sm:px-6 pt-3 flex flex-wrap items-center justify-between gap-2.5"
                style={{ paddingBottom: 'max(0.875rem, env(safe-area-inset-bottom, 0px))' }}
              >
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={resetAllAppearance}
                    className="ios-tap h-10 px-3.5 rounded-full bg-surface-subtle text-xs font-medium text-ink-secondary hover:text-ink inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>إعادة ضبط</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCancel}
                    className="ios-tap h-10 px-4 rounded-full bg-surface-subtle text-xs font-medium text-ink hover:bg-line cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleApplyAndClose}
                  className="ios-tap h-10 px-6 rounded-full bg-accent hover:bg-accent-hover text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>حفظ وتطبيق</span>
                </button>
              </footer>
            </div>
          </div>,
          document.body
        )
      : null;

  if (variant === 'mobile') {
    return (
      <>
        <button
          type="button"
          onClick={openPanel}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label="المظهر والخطوط والقراءة"
          title="المظهر والخطوط والقراءة"
          className={`ios-tap w-9 h-9 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
            open || savedNotice
              ? 'bg-accent-soft text-accent'
              : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
          }`}
        >
          <SlidersHorizontal className="w-[17px] h-[17px]" />
        </button>
        {overlay}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={openPanel}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={`ios-tap h-9 px-3 rounded-full inline-flex items-center gap-2 text-xs font-medium hairline transition-colors cursor-pointer whitespace-nowrap ${
          open
            ? 'bg-accent-soft border-accent/40 text-accent font-semibold'
            : 'bg-surface/75 text-ink-secondary hover:bg-surface-subtle hover:text-ink'
        }`}
      >
        <span
          className="w-2.5 h-2.5 rounded-full shrink-0"
          style={{
            backgroundColor: effectiveDark ? activePalette.darkSwatch : activePalette.swatch,
          }}
        />
        <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
        <span>المظهر والخطوط</span>
      </button>
      {overlay}
    </>
  );
}
