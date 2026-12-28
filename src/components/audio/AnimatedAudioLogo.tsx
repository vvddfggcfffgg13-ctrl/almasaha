import { useMemo } from 'react';
import { getPlayerLogoById, type PlayerLogoDefinition } from '../../lib/playerLogos';
import { useTheme } from '../../contexts/ThemeContext';

export type AnimatedLogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

interface AnimatedAudioLogoProps {
  logoId?: number | null;
  isPlaying: boolean;
  size?: AnimatedLogoSize;
  alt?: string;
  className?: string;
  /** Shows the subtle numeric badge on admin/picker views */
  showNumberBadge?: boolean;
  /** Overrides theme surface detection (e.g. inside fixed dark preview boxes) */
  forceDark?: boolean;
}

const SIZE_MAP: Record<AnimatedLogoSize, { container: string; imgPadding: string }> = {
  xs: { container: 'w-9 h-9 rounded-xl', imgPadding: 'p-1.5' },
  sm: { container: 'w-12 h-12 rounded-2xl', imgPadding: 'p-2' },
  md: { container: 'w-16 h-16 rounded-2xl', imgPadding: 'p-2.5' },
  lg: { container: 'w-24 h-24 rounded-3xl', imgPadding: 'p-3.5' },
  xl: { container: 'w-36 h-36 sm:w-44 sm:h-44 rounded-[2rem]', imgPadding: 'p-5' },
};

function WaveOverlaySvg({
  variant,
  active,
}: {
  variant: PlayerLogoDefinition['waveVariant'];
  active: boolean;
}) {
  const cls = active ? 'almasaha-wave-svg is-playing' : 'almasaha-wave-svg is-paused';

  switch (variant) {
    case 'ripple':
      return (
        <svg viewBox="0 0 120 120" className={cls} aria-hidden="true">
          <circle className="almasaha-svg-ring r1" cx="60" cy="60" r="38" fill="none" stroke="currentColor" strokeWidth="1.2" />
          <circle className="almasaha-svg-ring r2" cx="60" cy="60" r="46" fill="none" stroke="currentColor" strokeWidth="0.9" />
          <path className="almasaha-svg-arc a1" d="M 16 60 Q 10 46 16 32" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          <path className="almasaha-svg-arc a2" d="M 104 60 Q 110 46 104 32" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );

    case 'liquid':
      return (
        <svg viewBox="0 0 120 120" className={cls} aria-hidden="true">
          <path
            className="almasaha-svg-sine s1"
            d="M 8 92 Q 26 80 44 92 T 80 92 T 112 92"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path
            className="almasaha-svg-sine s2"
            d="M 12 100 Q 32 90 52 100 T 92 100 T 112 100"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.1"
            strokeLinecap="round"
            opacity="0.55"
          />
          <circle className="almasaha-svg-orb" cx="60" cy="60" r="44" fill="none" stroke="currentColor" strokeWidth="0.9" strokeDasharray="10 8" opacity="0.45" />
        </svg>
      );

    case 'strings':
      return (
        <svg viewBox="0 0 120 120" className={cls} aria-hidden="true">
          <path className="almasaha-svg-string st1" d="M 16 30 Q 10 60 16 90" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <path className="almasaha-svg-string st2" d="M 24 38 Q 19 60 24 82" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" opacity="0.6" />
          <path className="almasaha-svg-string st3" d="M 104 30 Q 110 60 104 90" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <path className="almasaha-svg-string st4" d="M 96 38 Q 101 60 96 82" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" opacity="0.6" />
        </svg>
      );

    case 'breath':
      return (
        <svg viewBox="0 0 120 120" className={cls} aria-hidden="true">
          <circle className="almasaha-svg-halo h1" cx="60" cy="60" r="40" fill="currentColor" opacity="0.09" />
          <circle className="almasaha-svg-halo h2" cx="60" cy="60" r="48" fill="none" stroke="currentColor" strokeWidth="1.1" opacity="0.55" />
          <line className="almasaha-svg-horizon" x1="20" y1="102" x2="100" y2="102" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.65" />
        </svg>
      );

    case 'spectrum-stream':
      return (
        <svg viewBox="0 0 120 120" className={cls} aria-hidden="true">
          {[22, 34, 46, 58, 70, 82, 94].map((x, idx) => (
            <line
              key={x}
              className={`almasaha-svg-bar b${(idx % 5) + 1}`}
              x1={x}
              y1="102"
              x2={x}
              y2={90 - (idx % 3) * 4}
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          ))}
          <path
            className="almasaha-svg-arc a1"
            d="M 24 22 Q 60 8 96 22"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.1"
            strokeLinecap="round"
            opacity="0.5"
          />
        </svg>
      );

    case 'echo':
      return (
        <svg viewBox="0 0 120 120" className={cls} aria-hidden="true">
          <ellipse className="almasaha-svg-echo e1" cx="60" cy="60" rx="42" ry="34" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <ellipse className="almasaha-svg-echo e2" cx="60" cy="60" rx="34" ry="44" fill="none" stroke="currentColor" strokeWidth="1.1" />
          <circle className="almasaha-svg-echo e3" cx="60" cy="60" r="48" fill="none" stroke="currentColor" strokeWidth="0.9" opacity="0.4" />
        </svg>
      );

    case 'maqam':
      return (
        <svg viewBox="0 0 120 120" className={cls} aria-hidden="true">
          <path
            className="almasaha-svg-orbit o1"
            d="M 18 76 C 32 18, 88 18, 102 76"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.3"
            strokeLinecap="round"
            strokeDasharray="6 6"
          />
          <path
            className="almasaha-svg-sine s1"
            d="M 22 96 Q 41 86 60 96 T 98 96"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'shimmer':
    default:
      return (
        <svg viewBox="0 0 120 120" className={cls} aria-hidden="true">
          <circle className="almasaha-svg-dot d1" cx="60" cy="14" r="2.6" fill="currentColor" />
          <circle className="almasaha-svg-dot d2" cx="104" cy="46" r="2.2" fill="currentColor" />
          <circle className="almasaha-svg-dot d3" cx="94" cy="96" r="2.6" fill="currentColor" />
          <circle className="almasaha-svg-dot d4" cx="26" cy="96" r="2.2" fill="currentColor" />
          <circle className="almasaha-svg-dot d5" cx="16" cy="46" r="2.6" fill="currentColor" />
          <circle className="almasaha-svg-ring r1" cx="60" cy="60" r="44" fill="none" stroke="currentColor" strokeWidth="1" opacity="0.45" />
        </svg>
      );
  }
}

export function AnimatedAudioLogo({
  logoId,
  isPlaying,
  size = 'sm',
  alt,
  className = '',
  showNumberBadge = false,
  forceDark = false,
}: AnimatedAudioLogoProps) {
  const { resolvedTheme } = useTheme();
  const isDark = forceDark || resolvedTheme === 'dark';
  const logo = useMemo(() => getPlayerLogoById(logoId), [logoId]);
  const sizeStyles = SIZE_MAP[size];

  const src = logo.isCustomUploaded && logo.imageUrl
    ? logo.imageUrl
    : isDark
    ? logo.fallbackDarkUrl
    : logo.fallbackLightUrl;

  const stateClass = isPlaying ? 'is-playing' : 'is-paused';

  return (
    <div
      data-player-logo-id={logo.id}
      data-playing={isPlaying ? 'true' : 'false'}
      className={`almasaha-animated-logo-stage relative inline-flex items-center justify-center shrink-0 overflow-hidden select-none border border-[var(--border-hairline)] ${
        forceDark
          ? 'bg-slate-900 text-sky-400'
          : 'bg-gradient-to-br from-accent/10 via-surface to-surface-subtle text-accent'
      } ${sizeStyles.container} ${stateClass} ${className}`}
    >
      {/* Subtle acoustic halo behind logo */}
      <span
        aria-hidden="true"
        className={`almasaha-logo-aura ${stateClass}`}
      />

      {/* Programmatic SVG acoustic wave layer */}
      <WaveOverlaySvg variant={logo.waveVariant} active={isPlaying} />

      {/* Original static logo image preserved at original colors & aspect ratio */}
      <div
        className={`relative z-10 w-full h-full flex items-center justify-center ${sizeStyles.imgPadding}`}
      >
        <img
          src={src}
          alt={alt || `شعار المشغّل الصوتي ${logo.code} — ${logo.motionName}`}
          draggable={false}
          className={`max-w-full max-h-full w-full h-full object-contain pointer-events-none ${logo.animationClass} ${stateClass}`}
        />
      </div>

      {showNumberBadge && (
        <span
          aria-hidden="true"
          className="absolute top-1.5 right-1.5 z-20 px-1.5 py-0.5 rounded-md bg-slate-950/75 text-white text-[10px] font-mono font-semibold leading-none tabular-nums"
        >
          {logo.code}
        </span>
      )}
    </div>
  );
}
