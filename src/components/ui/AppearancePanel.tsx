import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Droplets,
  Minus,
  Monitor,
  Moon,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import {
  ACCENT_PALETTES,
  BODY_FONT_OPTIONS,
  HEADING_FONT_OPTIONS,
  LINE_SPACING_VALUES,
  POETRY_FONT_OPTIONS,
  READING_WIDTH_VALUES,
  useTheme,
  type LineSpacing,
  type ReadingWidth,
  type ThemePreference,
} from '../../contexts/ThemeContext';

type PanelTab = 'theme' | 'fonts' | 'reading';

const MODE_OPTIONS: ReadonlyArray<{
  id: ThemePreference;
  label: string;
  icon: typeof Sun;
}> = [
  { id: 'light', label: 'فاتح', icon: Sun },
  { id: 'dark', label: 'داكن', icon: Moon },
  { id: 'system', label: 'تلقائي', icon: Monitor },
  { id: 'blue-glass', label: 'أزرق زجاجي', icon: Droplets },
];

interface AppearancePanelProps {
  variant: 'desktop' | 'mobile';
}

export function AppearancePanel({ variant }: AppearancePanelProps) {
  const {
    preference,
    resolvedTheme,
    setPreference,
    accent,
    setAccent,
    typography,
    updateTypography,
    resetAllAppearance,
  } = useTheme();

  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<PanelTab>('theme');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handleOutside = (e: MouseEvent) => {
      if (variant === 'desktop' && containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open, variant]);

  const activePalette = ACCENT_PALETTES.find((p) => p.id === accent) ?? ACCENT_PALETTES[0];
  const scalePercent = Math.round(typography.fontScale * 100);

  const panelBody = (
    <div className="flex flex-col max-h-[min(78vh,620px)]">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 hairline-b shrink-0">
        <div>
          <h2 className="text-sm font-bold text-ink leading-tight">المظهر والقراءة</h2>
          <p className="text-[11px] text-ink-muted mt-0.5">يُحفظ تلقائياً على جهازك</p>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={resetAllAppearance}
            title="استعادة الإعدادات الافتراضية"
            className="ios-tap px-2.5 h-8 rounded-lg text-[11px] font-medium text-ink-muted hover:text-ink hover:bg-surface-subtle inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>الافتراضي</span>
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="إغلاق لوحة المظهر"
            className="ios-tap w-8 h-8 rounded-full inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-subtle cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Segmented Control */}
      <div className="px-4 pt-3 shrink-0">
        <div
          role="tablist"
          aria-label="أقسام المظهر والقراءة"
          className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-surface-subtle"
        >
          {(
            [
              { id: 'theme', label: 'المظهر واللون' },
              { id: 'fonts', label: 'الخطوط' },
              { id: 'reading', label: 'القراءة' },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={`ios-tap py-1.5 px-2 rounded-lg text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                  active ? 'bg-surface text-ink shadow-sm font-semibold' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="p-4 overflow-y-auto space-y-5">
        {tab === 'theme' && (
          <>
            <div className="space-y-2.5">
              <p className="text-[11px] font-semibold text-ink-muted">نمط الإضاءة</p>
              <div role="radiogroup" aria-label="نمط الإضاءة" className="grid grid-cols-2 gap-2">
                {MODE_OPTIONS.map(({ id, label, icon: Icon }) => {
                  const active = preference === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setPreference(id)}
                      className={`ios-tap px-3 py-2.5 rounded-xl text-xs font-medium flex items-center justify-between gap-2 hairline cursor-pointer transition-colors ${
                        active
                          ? 'bg-accent-soft border-accent/40 text-accent font-semibold'
                          : 'bg-surface-subtle/50 text-ink-secondary hover:bg-surface-subtle hover:text-ink'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{label}</span>
                      </span>
                      {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold text-ink-muted">اللون المميّز</p>
                <span className="text-[11px] text-ink-secondary font-medium">{activePalette.label}</span>
              </div>
              <div role="radiogroup" aria-label="اللون المميّز" className="grid grid-cols-3 gap-2">
                {ACCENT_PALETTES.map((palette) => {
                  const active = accent === palette.id;
                  const dotColor = resolvedTheme === 'dark' ? palette.darkSwatch : palette.swatch;
                  return (
                    <button
                      key={palette.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setAccent(palette.id)}
                      className={`ios-tap px-2.5 py-2.5 rounded-xl text-[11px] font-medium flex flex-col items-center gap-1.5 hairline cursor-pointer transition-colors ${
                        active
                          ? 'bg-accent-soft border-accent/45 text-ink font-semibold'
                          : 'bg-surface-subtle/40 text-ink-secondary hover:bg-surface-subtle'
                      }`}
                    >
                      <span
                        className={`w-6 h-6 rounded-full inline-flex items-center justify-center transition-transform ${
                          active ? 'scale-105 ring-2 ring-offset-2 ring-offset-surface ring-accent/40' : ''
                        }`}
                        style={{ backgroundColor: dotColor }}
                      >
                        {active && <Check className="w-3.5 h-3.5 text-white" strokeWidth={2.5} />}
                      </span>
                      <span className="whitespace-nowrap">{palette.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {tab === 'fonts' && (
          <div className="space-y-4">
            {/* Heading Font */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold text-ink-muted">خط العناوين</p>
                <span
                  className="text-xs font-bold text-ink"
                  style={{
                    fontFamily:
                      HEADING_FONT_OPTIONS.find((f) => f.id === typography.headingFont)?.cssFamily,
                  }}
                >
                  مساحة للفكر والأدب
                </span>
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                {HEADING_FONT_OPTIONS.map((font) => {
                  const active = typography.headingFont === font.id;
                  return (
                    <button
                      key={font.id}
                      type="button"
                      onClick={() => updateTypography({ headingFont: font.id })}
                      className={`ios-tap w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 hairline text-right cursor-pointer transition-colors ${
                        active
                          ? 'bg-accent-soft border-accent/40 text-accent'
                          : 'bg-surface-subtle/40 text-ink hover:bg-surface-subtle'
                      }`}
                    >
                      <span className="min-w-0">
                        <span
                          className="block text-sm font-bold leading-snug"
                          style={{ fontFamily: font.cssFamily }}
                        >
                          {font.label}
                        </span>
                        <span className="block text-[10px] text-ink-muted">{font.hint}</span>
                      </span>
                      {active && <Check className="w-4 h-4 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Body Font */}
            <div className="space-y-2 pt-3 hairline-t">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold text-ink-muted">خط المقالات والنصوص</p>
                <span
                  className="text-xs text-ink-secondary"
                  style={{
                    fontFamily:
                      BODY_FONT_OPTIONS.find((f) => f.id === typography.bodyFont)?.cssFamily,
                  }}
                >
                  قراءة هادئة وواضحة
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {BODY_FONT_OPTIONS.map((font) => {
                  const active = typography.bodyFont === font.id;
                  return (
                    <button
                      key={font.id}
                      type="button"
                      onClick={() => updateTypography({ bodyFont: font.id })}
                      className={`ios-tap px-2.5 py-2 rounded-xl text-right hairline cursor-pointer transition-colors ${
                        active
                          ? 'bg-accent-soft border-accent/40 text-accent'
                          : 'bg-surface-subtle/40 text-ink hover:bg-surface-subtle'
                      }`}
                    >
                      <span
                        className="block text-xs font-semibold truncate"
                        style={{ fontFamily: font.cssFamily }}
                      >
                        {font.label}
                      </span>
                      <span className="block text-[10px] text-ink-muted truncate">{font.hint}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Poetry Font */}
            <div className="space-y-2 pt-3 hairline-t">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold text-ink-muted">خط الشعر والقصائد</p>
                <span
                  className="text-sm text-ink"
                  style={{
                    fontFamily:
                      POETRY_FONT_OPTIONS.find((f) => f.id === typography.poetryFont)?.cssFamily,
                  }}
                >
                  يا دجلةَ الخيرِ
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {POETRY_FONT_OPTIONS.map((font) => {
                  const active = typography.poetryFont === font.id;
                  return (
                    <button
                      key={font.id}
                      type="button"
                      onClick={() => updateTypography({ poetryFont: font.id })}
                      className={`ios-tap px-2.5 py-2 rounded-xl text-right hairline cursor-pointer transition-colors ${
                        active
                          ? 'bg-accent-soft border-accent/40 text-accent'
                          : 'bg-surface-subtle/40 text-ink hover:bg-surface-subtle'
                      }`}
                    >
                      <span
                        className="block text-xs font-semibold truncate"
                        style={{ fontFamily: font.cssFamily }}
                      >
                        {font.label}
                      </span>
                      <span className="block text-[10px] text-ink-muted truncate">{font.hint}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {tab === 'reading' && (
          <div className="space-y-5">
            {/* Font size scale */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold text-ink-muted">حجم النص</p>
                <span className="font-mono tabular-nums text-xs font-semibold text-ink">
                  {scalePercent}%
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => updateTypography({ fontScale: typography.fontScale - 0.05 })}
                  disabled={typography.fontScale <= 0.9}
                  aria-label="تصغير حجم النص"
                  className="ios-tap h-10 rounded-xl bg-surface-subtle hairline inline-flex items-center justify-center gap-1 text-xs font-semibold text-ink hover:bg-line disabled:opacity-40 cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                  <span>تصغير</span>
                </button>
                <button
                  type="button"
                  onClick={() => updateTypography({ fontScale: 1 })}
                  className="ios-tap h-10 rounded-xl bg-surface-subtle hairline text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer"
                >
                  100%
                </button>
                <button
                  type="button"
                  onClick={() => updateTypography({ fontScale: typography.fontScale + 0.05 })}
                  disabled={typography.fontScale >= 1.25}
                  aria-label="تكبير حجم النص"
                  className="ios-tap h-10 rounded-xl bg-surface-subtle hairline inline-flex items-center justify-center gap-1 text-xs font-semibold text-ink hover:bg-line disabled:opacity-40 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>تكبير</span>
                </button>
              </div>
            </div>

            {/* Line spacing */}
            <div className="space-y-2.5">
              <p className="text-[11px] font-semibold text-ink-muted">تباعد الأسطر</p>
              <div role="radiogroup" aria-label="تباعد الأسطر" className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-surface-subtle">
                {(Object.keys(LINE_SPACING_VALUES) as LineSpacing[]).map((key) => {
                  const active = typography.lineSpacing === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => updateTypography({ lineSpacing: key })}
                      className={`ios-tap py-2 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                        active ? 'bg-surface text-ink shadow-sm font-semibold' : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {LINE_SPACING_VALUES[key].label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Reading width */}
            <div className="space-y-2.5">
              <p className="text-[11px] font-semibold text-ink-muted">عرض عمود القراءة</p>
              <div role="radiogroup" aria-label="عرض عمود القراءة" className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-surface-subtle">
                {(Object.keys(READING_WIDTH_VALUES) as ReadingWidth[]).map((key) => {
                  const active = typography.readingWidth === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => updateTypography({ readingWidth: key })}
                      className={`ios-tap py-2 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                        active ? 'bg-surface text-ink shadow-sm font-semibold' : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {READING_WIDTH_VALUES[key].label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Live Preview */}
            <div className="p-3.5 rounded-xl bg-surface-subtle/60 hairline space-y-1.5">
              <p className="text-[10px] font-semibold text-ink-muted">معاينة سريعة</p>
              <p
                className="font-bold text-ink leading-snug"
                style={{
                  fontFamily:
                    HEADING_FONT_OPTIONS.find((f) => f.id === typography.headingFont)?.cssFamily,
                  fontSize: `${Math.round(16 * typography.fontScale)}px`,
                }}
              >
                مساحة هادئة للكتابة والتأمل
              </p>
              <p
                className="text-ink-secondary"
                style={{
                  fontFamily:
                    BODY_FONT_OPTIONS.find((f) => f.id === typography.bodyFont)?.cssFamily,
                  fontSize: `${Math.round(13.5 * typography.fontScale)}px`,
                  lineHeight: LINE_SPACING_VALUES[typography.lineSpacing].value,
                }}
              >
                هذا النص يوضح شكل الخط وتباعد الأسطر أثناء قراءة المقالات والدراسات داخل المجلة.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  if (variant === 'mobile') {
    return (
      <>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label="المظهر والقراءة"
          title="المظهر والقراءة"
          className={`ios-tap w-9 h-9 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
            open
              ? 'bg-accent-soft text-accent'
              : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
          }`}
        >
          <SlidersHorizontal className="w-[17px] h-[17px]" />
        </button>

        {open && (
          <div className="fixed inset-0 z-50 lg:hidden flex items-end justify-center">
            <div
              className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
              onClick={() => setOpen(false)}
              aria-hidden="true"
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label="إعدادات المظهر والقراءة"
              className="relative w-full max-w-lg rounded-t-3xl glass-strong hairline-t pb-safe overflow-hidden animate-soft-enter"
            >
              <div className="pt-2.5 pb-1 flex justify-center" aria-hidden="true">
                <span className="w-10 h-1 rounded-full bg-ink-muted/30" />
              </div>
              {panelBody}
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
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
            backgroundColor:
              resolvedTheme === 'dark' ? activePalette.darkSwatch : activePalette.swatch,
          }}
        />
        <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
        <span>المظهر والقراءة</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="إعدادات المظهر والقراءة"
          className="absolute left-0 top-11 w-[348px] rounded-2xl glass-strong hairline overflow-hidden z-50 animate-soft-enter"
        >
          {panelBody}
        </div>
      )}
    </div>
  );
}
