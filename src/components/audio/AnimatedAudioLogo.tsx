import { useMemo, type CSSProperties } from 'react';
import { getPlayerLogoById, type PlayerLogoDefinition } from '../../lib/playerLogos';

export type AnimatedLogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

interface AnimatedAudioLogoProps {
  logoId?: number | null;
  isPlaying: boolean;
  size?: AnimatedLogoSize;
  alt?: string;
  className?: string;
  /** Overrides theme surface detection (e.g. inside fixed dark preview boxes) */
  forceDark?: boolean;
}

/**
 * Spacious stage sizing with safe inner padding so the original logo image
 * stays 100% visible, uncropped, and inside the frame throughout every motion.
 */
const SIZE_MAP: Record<
  AnimatedLogoSize,
  { container: string; imgPadding: string; motionScale: number }
> = {
  xs: { container: 'w-10 h-10 rounded-xl', imgPadding: 'p-2', motionScale: 0.55 },
  sm: { container: 'w-14 h-14 rounded-2xl', imgPadding: 'p-2.5', motionScale: 0.72 },
  md: { container: 'w-[72px] h-[72px] rounded-2xl', imgPadding: 'p-3', motionScale: 0.85 },
  lg: { container: 'w-28 h-28 rounded-3xl', imgPadding: 'p-4', motionScale: 1 },
  xl: { container: 'w-40 h-40 sm:w-52 sm:h-52 rounded-[2rem]', imgPadding: 'p-6', motionScale: 1.2 },
};

/**
 * Programmatic acoustic wave elements rendered strictly AROUND the outer edge
 * behind the untouched logo image (z-0, overflow: visible).
 * Never draws text, badges, watermarks, filled shapes behind logo strokes,
 * or magazine symbols on/inside the uploaded image.
 */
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
          <circle className="almasaha-svg-ring r1" cx="60" cy="60" r="52" fill="none" stroke="currentColor" strokeWidth="1.2" />
          <circle className="almasaha-svg-ring r2" cx="60" cy="60" r="57" fill="none" stroke="currentColor" strokeWidth="0.9" />
          <path className="almasaha-svg-arc a1" d="M 6 70 Q 0 60 6 50" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          <path className="almasaha-svg-arc a2" d="M 114 70 Q 120 60 114 50" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );

    case 'liquid':
      return (
        <svg viewBox="0 0 120 120" className={cls} aria-hidden="true">
          <path
            className="almasaha-svg-sine s1"
            d="M 8 112 Q 26 105 44 112 T 80 112 T 112 112"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <circle className="almasaha-svg-orb" cx="60" cy="60" r="56" fill="none" stroke="currentColor" strokeWidth="0.9" strokeDasharray="10 8" opacity="0.45" />
        </svg>
      );

    case 'strings':
      return (
        <svg viewBox="0 0 120 120" className={cls} aria-hidden="true">
          <path className="almasaha-svg-string st1" d="M 6 28 Q 0 60 6 92" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <path className="almasaha-svg-string st2" d="M 11 38 Q 6 60 11 82" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" opacity="0.55" />
          <path className="almasaha-svg-string st3" d="M 114 28 Q 120 60 114 92" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <path className="almasaha-svg-string st4" d="M 109 38 Q 114 60 109 82" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" opacity="0.55" />
        </svg>
      );

    case 'breath':
      return (
        <svg viewBox="0 0 120 120" className={cls} aria-hidden="true">
          <circle className="almasaha-svg-halo h1" cx="60" cy="60" r="52" fill="none" stroke="currentColor" strokeWidth="0.9" opacity="0.32" />
          <circle className="almasaha-svg-halo h2" cx="60" cy="60" r="57" fill="none" stroke="currentColor" strokeWidth="1.2" opacity="0.55" />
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
              y1="116"
              x2={x}
              y2={110 - (idx % 3) * 1.5}
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          ))}
          <path
            className="almasaha-svg-arc a1"
            d="M 24 8 Q 60 1 96 8"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.1"
            strokeLinecap="round"
            opacity="0.45"
          />
        </svg>
      );

    case 'echo':
      return (
        <svg viewBox="0 0 120 120" className={cls} aria-hidden="true">
          <ellipse className="almasaha-svg-echo e1" cx="60" cy="60" rx="56" ry="50" fill="none" stroke="currentColor" strokeWidth="1.2" />
          <ellipse className="almasaha-svg-echo e2" cx="60" cy="60" rx="50" ry="56" fill="none" stroke="currentColor" strokeWidth="1" />
        </svg>
      );

    case 'maqam':
      return (
        <svg viewBox="0 0 120 120" className={cls} aria-hidden="true">
          <path
            className="almasaha-svg-orbit o1"
            d="M 8 50 C 20 2, 100 2, 112 50"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinecap="round"
            strokeDasharray="6 6"
          />
          <path
            className="almasaha-svg-sine s1"
            d="M 18 112 Q 39 105 60 112 T 102 112"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'shimmer':
    default:
      return (
        <svg viewBox="0 0 120 120" className={cls} aria-hidden="true">
          <circle className="almasaha-svg-dot d1" cx="60" cy="4" r="2.2" fill="currentColor" />
          <circle className="almasaha-svg-dot d2" cx="115" cy="44" r="2" fill="currentColor" />
          <circle className="almasaha-svg-dot d3" cx="101" cy="110" r="2.2" fill="currentColor" />
          <circle className="almasaha-svg-dot d4" cx="19" cy="110" r="2" fill="currentColor" />
          <circle className="almasaha-svg-dot d5" cx="5" cy="44" r="2.2" fill="currentColor" />
          <circle className="almasaha-svg-ring r1" cx="60" cy="60" r="56" fill="none" stroke="currentColor" strokeWidth="1" opacity="0.4" />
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
  forceDark = false,
}: AnimatedAudioLogoProps) {
  const logo = useMemo(() => getPlayerLogoById(logoId), [logoId]);
  const sizeStyles = SIZE_MAP[size];
  const stateClass = isPlaying ? 'is-playing' : 'is-paused';
  const stageStyle = {
    '--almasaha-motion-scale': sizeStyles.motionScale,
  } as CSSProperties;

  return (
    <div
      data-player-logo-id={logo.id}
      data-playing={isPlaying ? 'true' : 'false'}
      style={stageStyle}
      className={`almasaha-animated-logo-stage relative inline-flex items-center justify-center shrink-0 overflow-visible select-none border ${
        logo.isCustomUploaded
          ? 'border-[var(--border-hairline)]'
          : 'border-dashed border-[var(--border-hairline)]'
      } ${
        forceDark ? 'bg-slate-900 text-sky-400' : 'bg-surface text-accent'
      } ${sizeStyles.container} ${stateClass} ${className}`}
    >
      {/* Subtle acoustic halo strictly behind the perimeter */}
      <span
        aria-hidden="true"
        className={`almasaha-logo-aura z-0 ${stateClass}`}
      />

      {/* Programmatic SVG acoustic wave layer strictly around the logo perimeter */}
      <WaveOverlaySvg variant={logo.waveVariant} active={isPlaying} />

      {/* Clean original uploaded logo image — 100% uncropped, object-fit: contain, zero overlays, zero filters */}
      {logo.isCustomUploaded && logo.imageUrl && (
        <div
          className={`relative z-10 w-full h-full flex items-center justify-center overflow-visible ${sizeStyles.imgPadding}`}
        >
          <img
            src={logo.imageUrl}
            alt={alt || ''}
            draggable={false}
            loading="lazy"
            decoding="async"
            className={`max-w-full max-h-full w-full h-full object-contain object-center pointer-events-none select-none ${logo.animationClass} ${stateClass}`}
          />
        </div>
      )}
    </div>
  );
}
