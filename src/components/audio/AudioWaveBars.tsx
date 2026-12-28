interface AudioWaveBarsProps {
  isPlaying: boolean;
  /** Visual bar count: compact inline (5), standard (9), or prominent (17) */
  variant?: 'compact' | 'standard' | 'wide';
  className?: string;
}

const BAR_HEIGHTS: Record<'compact' | 'standard' | 'wide', number[]> = {
  compact: [45, 85, 60, 95, 50],
  standard: [38, 68, 92, 54, 100, 62, 86, 48, 70],
  wide: [28, 52, 74, 46, 88, 60, 98, 72, 100, 66, 92, 54, 82, 42, 76, 48, 32],
};

/**
 * Coordinated equalizer/wave bars synchronized with playback state.
 * Smoothly modulates via CSS variable `--almasaha-audio-energy` when live
 * Web Audio API analysis is CORS-permitted; otherwise uses playback-synced motion.
 */
export function AudioWaveBars({
  isPlaying,
  variant = 'compact',
  className = '',
}: AudioWaveBarsProps) {
  const bars = BAR_HEIGHTS[variant];
  const heightClass =
    variant === 'wide' ? 'h-8 gap-[3px]' : variant === 'standard' ? 'h-5 gap-[2.5px]' : 'h-3.5 gap-[2px]';
  const widthClass = variant === 'wide' ? 'w-[3px]' : 'w-[2.5px]';

  return (
    <span
      aria-hidden="true"
      data-wave-playing={isPlaying ? 'true' : 'false'}
      className={`almasaha-wave-eq inline-flex items-center ${heightClass} ${
        isPlaying ? 'is-playing' : 'is-paused'
      } ${className}`}
    >
      {bars.map((peakPct, idx) => (
        <span
          key={idx}
          className={`almasaha-wave-eq-bar ${widthClass} rounded-full bg-accent`}
          style={{
            height: `${peakPct}%`,
            animationDelay: `${(idx * 0.11).toFixed(2)}s`,
            animationDuration: `${(0.75 + (idx % 4) * 0.18).toFixed(2)}s`,
          }}
        />
      ))}
    </span>
  );
}
