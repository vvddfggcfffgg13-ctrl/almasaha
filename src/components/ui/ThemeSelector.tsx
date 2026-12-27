import { useEffect, useRef, useState } from 'react';
import { Check, Droplets, Monitor, Moon, Sun } from 'lucide-react';
import { useTheme, type ThemePreference } from '../../contexts/ThemeContext';

const THEME_OPTIONS: ReadonlyArray<{
  id: ThemePreference;
  label: string;
  shortLabel: string;
  icon: typeof Sun;
}> = [
  { id: 'light', label: 'الوضع الفاتح', shortLabel: 'فاتح', icon: Sun },
  { id: 'dark', label: 'الوضع الداكن', shortLabel: 'داكن', icon: Moon },
  { id: 'system', label: 'حسب الجهاز', shortLabel: 'تلقائي', icon: Monitor },
  { id: 'blue-glass', label: 'الأزرق الزجاجي', shortLabel: 'أزرق زجاجي', icon: Droplets },
];

interface ThemeSelectorProps {
  variant: 'grid' | 'inline' | 'popover';
  className?: string;
}

/**
 * Reusable 4-mode visitor appearance selector:
 * light, dark, system, and blue-glass (persisted in localStorage under `almasaha-theme`).
 */
export function ThemeSelector({ variant, className = '' }: ThemeSelectorProps) {
  const { preference, setPreference } = useTheme();
  const [open, setOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (variant !== 'popover' || !open) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [variant, open]);

  if (variant === 'popover') {
    const activeOption =
      THEME_OPTIONS.find((opt) => opt.id === preference) ?? THEME_OPTIONS[2];
    const ActiveIcon = activeOption.icon;

    return (
      <div ref={popoverRef} className={`relative ${className}`}>
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={`تغيير المظهر (الحالي: ${activeOption.label})`}
          title={`المظهر: ${activeOption.label}`}
          className={`ios-tap w-10 h-10 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer ${
            open
              ? 'bg-accent-soft text-accent'
              : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
          }`}
        >
          <ActiveIcon className="w-[18px] h-[18px]" />
        </button>

        {open && (
          <div
            role="menu"
            aria-label="اختيار المظهر"
            className="absolute left-0 top-12 w-48 p-1.5 rounded-2xl glass-strong hairline z-50 space-y-0.5 animate-soft-enter"
          >
            {THEME_OPTIONS.map(({ id, label, icon: Icon }) => {
              const isActive = preference === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isActive}
                  onClick={() => {
                    setPreference(id);
                    setOpen(false);
                  }}
                  className={`ios-tap w-full px-3 py-2.5 rounded-xl text-xs font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-accent-soft text-accent font-semibold'
                      : 'text-ink hover:bg-surface-subtle'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{label}</span>
                  </span>
                  {isActive && <Check className="w-3.5 h-3.5 shrink-0" />}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (variant === 'grid') {
    return (
      <div
        role="radiogroup"
        aria-label="مظهر الموقع"
        className={`grid grid-cols-2 gap-1 p-1 rounded-xl bg-surface-subtle ${className}`}
      >
        {THEME_OPTIONS.map(({ id, label, shortLabel, icon: Icon }) => {
          const isActive = preference === id;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={isActive}
              onClick={() => setPreference(id)}
              title={label}
              className={`ios-tap py-1.5 px-2 rounded-lg text-[11px] font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                isActive
                  ? 'bg-surface text-ink shadow-sm'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{shortLabel}</span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      role="radiogroup"
      aria-label="مظهر الموقع"
      className={`grid grid-cols-2 sm:inline-grid sm:grid-cols-2 gap-1 p-1 rounded-xl bg-surface-subtle w-full max-w-[230px] ${className}`}
    >
      {THEME_OPTIONS.map(({ id, label, shortLabel, icon: Icon }) => {
        const isActive = preference === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={isActive}
            onClick={() => setPreference(id)}
            title={label}
            className={`ios-tap px-2.5 py-1.5 text-[11px] font-medium rounded-lg inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              isActive
                ? 'bg-surface text-ink shadow-sm'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span>{shortLabel}</span>
          </button>
        );
      })}
    </div>
  );
}
