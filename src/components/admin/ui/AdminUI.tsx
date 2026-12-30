import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Info, Loader2, UserRound, X } from 'lucide-react';

/* ============================================================================
 * ALMASAHA — Unified iOS-Inspired Admin Design System Primitives
 * Strictly scoped to /admin UI chrome. Zero backend/DB changes.
 * ========================================================================== */

export type AdminButtonVariant =
  | 'primary'
  | 'secondary'
  | 'soft'
  | 'poetry'
  | 'success'
  | 'warning'
  | 'danger'
  | 'ghost';

export type AdminButtonSize = 'xs' | 'sm' | 'md' | 'lg';

interface AdminButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: AdminButtonVariant;
  size?: AdminButtonSize;
  loading?: boolean;
  icon?: React.ReactNode;
  iconEnd?: React.ReactNode;
}

const BUTTON_SIZE_CLASSES: Record<AdminButtonSize, string> = {
  xs: 'h-7 px-2.5 text-[11px] gap-1 rounded-lg',
  sm: 'h-8 px-3 text-xs gap-1.5 rounded-xl',
  md: 'min-h-[38px] px-3.5 text-xs gap-1.5 rounded-xl',
  lg: 'min-h-[44px] px-5 text-sm gap-2 rounded-xl',
};

const BUTTON_VARIANT_CLASSES: Record<AdminButtonVariant, string> = {
  primary:
    'bg-accent hover:bg-accent-hover text-white shadow-[0_1px_2px_rgba(15,58,125,0.22)] border border-transparent',
  secondary:
    'admin-glass-subtle-btn text-ink',
  soft:
    'bg-[var(--brand-accent-soft)] text-[var(--brand-accent)] hover:opacity-90 border border-[var(--admin-glass-border)]',
  poetry:
    'bg-[#132a4f] hover:bg-[#0d1f3d] dark:bg-sky-600 dark:hover:bg-sky-500 text-white shadow-[0_1px_2px_rgba(7,17,32,0.25)] border border-transparent',
  success:
    'bg-emerald-600 hover:bg-emerald-700 text-white shadow-[0_1px_2px_rgba(5,150,105,0.22)] border border-transparent',
  warning:
    'bg-amber-500/12 hover:bg-amber-500/20 text-amber-900 dark:text-amber-200 border border-amber-500/30',
  danger:
    'bg-rose-500/10 hover:bg-rose-600 hover:text-white text-rose-700 dark:text-rose-300 dark:hover:bg-rose-600 dark:hover:text-white border border-rose-500/25',
  ghost:
    'bg-transparent hover:bg-[var(--admin-glass-hover)] text-ink-secondary hover:text-ink border border-transparent',
};

export const AdminButton = React.forwardRef<HTMLButtonElement, AdminButtonProps>(
  function AdminButton(
    {
      variant = 'secondary',
      size = 'md',
      loading = false,
      disabled,
      icon,
      iconEnd,
      className = '',
      type = 'button',
      children,
      ...rest
    },
    ref
  ) {
    const isDisabled = Boolean(disabled || loading);
    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        className={`ios-tap inline-flex items-center justify-center font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-[background-color,border-color,color,transform,opacity] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none ${BUTTON_SIZE_CLASSES[size]} ${BUTTON_VARIANT_CLASSES[variant]} ${className}`}
        {...rest}
      >
        {loading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
        ) : (
          icon && <span className="inline-flex shrink-0">{icon}</span>
        )}
        {children !== undefined && children !== null && <span className="truncate">{children}</span>}
        {!loading && iconEnd && <span className="inline-flex shrink-0">{iconEnd}</span>}
      </button>
    );
  }
);

interface AdminIconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'subtle' | 'accent' | 'danger' | 'ghost';
  loading?: boolean;
}

const ICON_BTN_SIZES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'w-8 h-8 rounded-lg',
  md: 'w-9 h-9 rounded-xl',
  lg: 'w-10 h-10 rounded-xl',
};

const ICON_BTN_VARIANTS: Record<'subtle' | 'accent' | 'danger' | 'ghost', string> = {
  subtle: 'admin-glass-subtle-btn text-ink-secondary hover:text-ink',
  accent: 'bg-[var(--brand-accent-soft)] text-[var(--brand-accent)] border border-[var(--admin-glass-border)] hover:opacity-90',
  danger: 'bg-transparent hover:bg-rose-500/12 text-ink-muted hover:text-rose-600 dark:hover:text-rose-300 border border-transparent hover:border-rose-500/20',
  ghost: 'bg-transparent hover:bg-[var(--admin-glass-hover)] text-ink-muted hover:text-ink border border-transparent',
};

export function AdminIconButton({
  label,
  size = 'md',
  variant = 'subtle',
  loading = false,
  disabled,
  className = '',
  children,
  type = 'button',
  ...rest
}: AdminIconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={rest.title || label}
      disabled={disabled || loading}
      className={`ios-tap inline-flex items-center justify-center shrink-0 cursor-pointer transition-[background-color,border-color,color,opacity] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:opacity-50 disabled:cursor-not-allowed ${ICON_BTN_SIZES[size]} ${ICON_BTN_VARIANTS[variant]} ${className}`}
      {...rest}
    >
      {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : children}
    </button>
  );
}

/* ==================== Surface & Page Header ==================== */

interface AdminSurfaceProps {
  children: React.ReactNode;
  className?: string;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const SURFACE_PADDING = {
  none: '',
  sm: 'p-3.5 sm:p-4',
  md: 'p-4 sm:p-5',
  lg: 'p-5 sm:p-6',
};

export function AdminSurface({ children, className = '', padding = 'md' }: AdminSurfaceProps) {
  return (
    <div className={`admin-glass-panel ${SURFACE_PADDING[padding]} ${className}`}>
      {children}
    </div>
  );
}

interface AdminPageHeaderProps {
  title: string;
  description?: string;
  kicker?: string;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

export function AdminPageHeader({
  title,
  description,
  kicker,
  icon,
  actions,
  className = '',
}: AdminPageHeaderProps) {
  return (
    <div
      className={`admin-glass-panel px-4 sm:px-6 py-4 sm:py-5 flex flex-col md:flex-row md:items-center justify-between gap-4 ${className}`}
    >
      <div className="flex items-start gap-3.5 min-w-0">
        {icon && (
          <div className="w-10 h-10 rounded-xl admin-glass-icon-box inline-flex items-center justify-center shrink-0 mt-0.5">
            {icon}
          </div>
        )}
        <div className="min-w-0 space-y-0.5">
          {kicker && (
            <p className="text-[11px] font-semibold text-accent">{kicker}</p>
          )}
          <h2 className="text-lg sm:text-xl font-bold text-ink tracking-tight leading-snug">
            {title}
          </h2>
          {description && (
            <p className="text-xs sm:text-[13px] text-ink-muted leading-relaxed max-w-2xl">
              {description}
            </p>
          )}
        </div>
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {actions}
        </div>
      )}
    </div>
  );
}

/* ==================== KPI Stat Card ==================== */

interface AdminStatCardProps {
  label: string;
  value: string | number;
  icon?: React.ReactNode;
  meta?: string;
  onClick?: () => void;
  loading?: boolean;
  tone?: 'default' | 'accent' | 'success' | 'warning' | 'danger';
}

const STAT_VALUE_TONE = {
  default: 'text-ink',
  accent: 'text-accent',
  success: 'text-emerald-700 dark:text-emerald-300',
  warning: 'text-amber-700 dark:text-amber-300',
  danger: 'text-rose-700 dark:text-rose-300',
};

export function AdminStatCard({
  label,
  value,
  icon,
  meta,
  onClick,
  loading = false,
  tone = 'default',
}: AdminStatCardProps) {
  const inner = (
    <>
      <div className="flex items-center justify-between gap-2 w-full">
        <span className="text-xs font-medium text-ink-muted truncate">{label}</span>
        {icon && (
          <span className="w-8 h-8 rounded-lg admin-glass-icon-box inline-flex items-center justify-center shrink-0">
            {icon}
          </span>
        )}
      </div>
      <div className="space-y-0.5">
        <p className={`text-2xl sm:text-[26px] font-bold tabular-nums leading-none ${STAT_VALUE_TONE[tone]}`}>
          {loading ? '—' : value}
        </p>
        {meta && <p className="text-[11px] text-ink-muted truncate">{meta}</p>}
      </div>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="admin-glass-stat p-4 sm:p-[18px] text-right flex flex-col justify-between gap-3 cursor-pointer w-full"
      >
        {inner}
      </button>
    );
  }

  return (
    <div className="admin-glass-stat p-4 sm:p-[18px] flex flex-col justify-between gap-3">
      {inner}
    </div>
  );
}

/* ==================== Segmented Control ==================== */

export interface AdminSegmentOption<T extends string> {
  id: T;
  label: string;
  count?: number;
  icon?: React.ReactNode;
}

interface AdminSegmentedControlProps<T extends string> {
  options: ReadonlyArray<AdminSegmentOption<T>>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  size?: 'sm' | 'md';
  className?: string;
}

export function AdminSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'md',
  className = '',
}: AdminSegmentedControlProps<T>) {
  const itemHeight = size === 'sm' ? 'h-8 px-3 text-[11.5px]' : 'h-9 px-3.5 text-xs';
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`admin-segmented-track inline-flex items-center gap-1 p-1 rounded-xl overflow-x-auto no-scrollbar max-w-full ${className}`}
    >
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.id)}
            className={`ios-tap inline-flex items-center justify-center gap-1.5 rounded-[10px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-[background-color,color,box-shadow] duration-150 ${itemHeight} ${
              active
                ? 'admin-segmented-active text-ink'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            {opt.icon && <span className="inline-flex shrink-0">{opt.icon}</span>}
            <span>{opt.label}</span>
            {opt.count !== undefined && (
              <span
                className={`tabular-nums text-[11px] font-bold ${
                  active ? 'text-accent' : 'text-ink-muted/80'
                }`}
              >
                ({opt.count})
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ==================== Status Label (Unboxed Typographic Discipline) ==================== */

export type AdminStatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

const STATUS_TONE_TEXT: Record<AdminStatusTone, string> = {
  neutral: 'text-ink-secondary',
  info: 'text-blue-700 dark:text-sky-300',
  success: 'text-emerald-700 dark:text-emerald-300',
  warning: 'text-amber-700 dark:text-amber-300',
  danger: 'text-rose-700 dark:text-rose-300',
};

const STATUS_TONE_DOT: Record<AdminStatusTone, string> = {
  neutral: 'bg-slate-400',
  info: 'bg-blue-600 dark:bg-sky-400',
  success: 'bg-emerald-600 dark:bg-emerald-400',
  warning: 'bg-amber-500 dark:bg-amber-400',
  danger: 'bg-rose-600 dark:bg-rose-400',
};

export function AdminStatusLabel({
  label,
  tone = 'neutral',
  className = '',
}: {
  label: string;
  tone?: AdminStatusTone;
  className?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-[11.5px] font-semibold whitespace-nowrap ${STATUS_TONE_TEXT[tone]} ${className}`}>
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${STATUS_TONE_DOT[tone]}`} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function articleStatusTone(status: string): AdminStatusTone {
  switch (status) {
    case 'published':
    case 'approved':
      return 'success';
    case 'in_review':
    case 'under_review':
    case 'pending':
      return 'warning';
    case 'rejected':
    case 'failed':
      return 'danger';
    case 'archived':
      return 'neutral';
    default:
      return 'info';
  }
}

/* ==================== Completeness Progress Bar ==================== */

export function AdminCompletenessBar({
  score,
  missingFields = [],
  compact = false,
}: {
  score: number;
  missingFields?: string[];
  compact?: boolean;
}) {
  const safeScore = Math.max(0, Math.min(100, Math.round(score || 0)));
  const isGood = safeScore >= 75;
  const isMid = safeScore >= 45 && safeScore < 75;
  const barColor = isGood
    ? 'bg-emerald-600 dark:bg-emerald-400'
    : isMid
    ? 'bg-amber-500 dark:bg-amber-400'
    : 'bg-rose-500 dark:bg-rose-400';
  const textColor = isGood
    ? 'text-emerald-700 dark:text-emerald-300'
    : isMid
    ? 'text-amber-700 dark:text-amber-300'
    : 'text-rose-700 dark:text-rose-300';

  return (
    <div className={`flex flex-col gap-1 ${compact ? 'min-w-[140px]' : 'w-full max-w-md'}`}>
      <div className="flex items-center gap-2">
        <div
          className="h-1.5 flex-1 min-w-[72px] rounded-full bg-[var(--admin-subtle-bg)] overflow-hidden"
          role="progressbar"
          aria-valuenow={safeScore}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className={`h-full rounded-full transition-[transform] duration-300 origin-right ${barColor}`}
            style={{ width: `${safeScore}%` }}
          />
        </div>
        <span className={`text-[11px] font-bold tabular-nums shrink-0 ${textColor}`}>
          {safeScore}%
        </span>
      </div>
      {missingFields.length > 0 && (
        <p
          className="text-[11px] text-ink-muted truncate"
          title={`النواقص: ${missingFields.join('، ')}`}
        >
          ناقص: {missingFields.slice(0, compact ? 2 : 4).join('، ')}
          {missingFields.length > (compact ? 2 : 4)
            ? ` (+${missingFields.length - (compact ? 2 : 4)})`
            : ''}
        </p>
      )}
    </div>
  );
}

/* ==================== Circular Portrait Avatar ==================== */

export function AdminAvatar({
  src,
  name,
  size = 'md',
  shape = 'circle',
  className = '',
}: {
  src?: string | null;
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  shape?: 'circle' | 'rounded';
  className?: string;
}) {
  const [failed, setFailed] = React.useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const sizeClasses = {
    sm: 'w-9 h-9 text-xs',
    md: 'w-11 h-11 text-sm',
    lg: 'w-14 h-14 text-base',
    xl: 'w-16 h-16 text-xl',
  }[size];

  const radiusClass = shape === 'circle' ? 'rounded-full' : 'rounded-xl';
  const initial = (name || '').trim().slice(0, 1);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${sizeClasses} ${radiusClass} object-cover object-top bg-[var(--admin-subtle-bg)] ring-1 ring-[var(--admin-glass-border)] shrink-0 ${className}`}
      />
    );
  }

  return (
    <div
      className={`${sizeClasses} ${radiusClass} bg-[var(--admin-subtle-bg)] text-ink-muted ring-1 ring-[var(--admin-glass-border)] inline-flex items-center justify-center font-bold shrink-0 ${className}`}
      aria-hidden="true"
    >
      {initial || <UserRound className="w-4 h-4" />}
    </div>
  );
}

/* ==================== Semantic Notice Banner ==================== */

export function AdminNotice({
  tone = 'info',
  title,
  description,
  action,
  className = '',
}: {
  tone?: 'info' | 'warning' | 'error' | 'success';
  title?: string;
  description: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  const styles = {
    info: {
      box: 'bg-blue-500/8 border-blue-500/22 text-blue-950 dark:text-sky-100',
      icon: <Info className="w-4 h-4 text-blue-600 dark:text-sky-300 shrink-0 mt-0.5" />,
    },
    warning: {
      box: 'bg-amber-500/10 border-amber-500/26 text-amber-950 dark:text-amber-100',
      icon: <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0 mt-0.5" />,
    },
    error: {
      box: 'bg-rose-500/10 border-rose-500/26 text-rose-950 dark:text-rose-100',
      icon: <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-300 shrink-0 mt-0.5" />,
    },
    success: {
      box: 'bg-emerald-500/10 border-emerald-500/26 text-emerald-950 dark:text-emerald-100',
      icon: <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-300 shrink-0 mt-0.5" />,
    },
  }[tone];

  return (
    <div
      className={`rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs leading-relaxed ${styles.box} ${className}`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        {styles.icon}
        <div className="min-w-0 space-y-0.5">
          {title && <p className="font-bold">{title}</p>}
          <div className="opacity-90">{description}</div>
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/* ==================== Unified Accessible Modal ==================== */

export function AdminModal({
  open,
  onClose,
  title,
  description,
  size = 'md',
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const maxW = {
    sm: 'max-w-sm',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
  }[size];

  return createPortal(
    <div
      className="admin-glass-drawer-tokens fixed inset-0 z-[110] flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      dir="rtl"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`admin-glass-panel w-full ${maxW} max-h-[90dvh] flex flex-col overflow-hidden bg-[var(--admin-glass-strong-bg)] animate-soft-enter`}
      >
        <div className="shrink-0 px-5 py-4 border-b admin-glass-divider flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <h3 className="text-base sm:text-lg font-bold text-ink">{title}</h3>
            {description && (
              <p className="text-xs text-ink-muted leading-relaxed">{description}</p>
            )}
          </div>
          <AdminIconButton label="إغلاق" size="sm" variant="subtle" onClick={onClose}>
            <X className="w-4 h-4" />
          </AdminIconButton>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="shrink-0 px-5 py-3.5 border-t admin-glass-divider flex flex-wrap items-center justify-end gap-2">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
