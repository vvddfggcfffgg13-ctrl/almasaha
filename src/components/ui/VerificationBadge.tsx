import React from 'react';
import {
  BADGE_LABELS,
  type VerificationBadgeType,
} from '../../services/platformService';

interface VerificationBadgeProps {
  type?: VerificationBadgeType | null;
  size?: 'sm' | 'md' | 'lg';
  showLabel?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: 15,
  md: 18,
  lg: 22,
} as const;

/**
 * Generates a scalloped/toothed verification seal SVG path centered at (12, 12).
 */
function buildScallopedPath(teeth = 10, outerR = 11, innerR = 8.9): string {
  const pts: string[] = [];
  const total = teeth * 2;
  for (let i = 0; i < total; i += 1) {
    const angle = (Math.PI * 2 * i) / total - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    const x = 12 + Math.cos(angle) * r;
    const y = 12 + Math.sin(angle) * r;
    pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`);
  }
  return `${pts.join(' ')} Z`;
}

const SEAL_STYLE: Record<
  Exclude<VerificationBadgeType, 'none'>,
  {
    fill: string;
    stroke: string;
    ring: string;
    teeth: number;
    innerR: number;
    labelClass: string;
  }
> = {
  poet_classical: {
    fill: '#1D6FE2',
    stroke: '#1552B0',
    ring: '#DCEBFF',
    teeth: 10,
    innerR: 9.0,
    labelClass: 'text-[#1552B0] dark:text-[#7BB4FF] bg-[#1D6FE2]/10 border-[#1D6FE2]/25',
  },
  poet_iraqi: {
    fill: '#1D6FE2',
    stroke: '#1552B0',
    ring: '#DCEBFF',
    teeth: 12,
    innerR: 8.6,
    labelClass: 'text-[#1552B0] dark:text-[#7BB4FF] bg-[#1D6FE2]/10 border-[#1D6FE2]/25',
  },
  writer_editor: {
    fill: '#0F766E',
    stroke: '#115E59',
    ring: '#CCFBF1',
    teeth: 8,
    innerR: 9.1,
    labelClass: 'text-[#0F766E] dark:text-[#5EEAD4] bg-[#0F766E]/10 border-[#0F766E]/25',
  },
  editorial_board: {
    fill: '#9F1239',
    stroke: '#881337',
    ring: '#FFE4E6',
    teeth: 12,
    innerR: 8.9,
    labelClass: 'text-[#9F1239] dark:text-[#FDA4AF] bg-[#9F1239]/10 border-[#9F1239]/30',
  },
  figure_verified: {
    fill: '#5B21B6',
    stroke: '#4C1D95',
    ring: '#EDE9FE',
    teeth: 10,
    innerR: 8.5,
    labelClass: 'text-[#5B21B6] dark:text-[#C4B5FD] bg-[#5B21B6]/10 border-[#5B21B6]/25',
  },
  founder_dev: {
    fill: '#1E293B',
    stroke: '#D97706',
    ring: '#FDE68A',
    teeth: 14,
    innerR: 8.8,
    labelClass: 'text-[#92400E] dark:text-[#FDE68A] bg-[#D97706]/15 border-[#D97706]/40',
  },
  member_verified: {
    fill: '#0284C7',
    stroke: '#0369A1',
    ring: '#E0F2FE',
    teeth: 10,
    innerR: 9.0,
    labelClass: 'text-[#0369A1] dark:text-[#7DD3FC] bg-[#0284C7]/10 border-[#0284C7]/25',
  },
};

function renderInnerGlyph(type: Exclude<VerificationBadgeType, 'none'>) {
  switch (type) {
    case 'poet_classical':
      // Feather / classic quill check
      return (
        <path
          d="M8.3 12.2l2.4 2.4 5-5.2"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    case 'poet_iraqi':
      // Heritage 4-point star
      return (
        <path
          d="M12 6.8l1.45 3.75L17.2 12l-3.75 1.45L12 17.2l-1.45-3.75L6.8 12l3.75-1.45L12 6.8z"
          fill="#FFFFFF"
        />
      );
    case 'writer_editor':
      // Fountain pen nib silhouette
      return (
        <path
          d="M12 6.8l3.2 5.4-1.7 4.4h-3L8.8 12.2 12 6.8zm0 4.3a1 1 0 100 2 1 1 0 000-2z"
          fill="#FFFFFF"
        />
      );
    case 'editorial_board':
      // Editorial seal ribbon / open book check
      return (
        <path
          d="M7.6 9.1h3.6c.5 0 .8.3.8.8v6.2c-.3-.2-.8-.3-1.4-.3H7.6V9.1zm8.8 0h-3.6c-.5 0-.8.3-.8.8v6.2c.3-.2.8-.3 1.4-.3h3V9.1z"
          fill="#FFFFFF"
          fillOpacity="0.95"
        />
      );
    case 'figure_verified':
      // Shield / laurel diamond check
      return (
        <path
          d="M12 7.2l4.2 2v3.1c0 2.3-1.8 4.1-4.2 4.8-2.4-.7-4.2-2.5-4.2-4.8V9.2l4.2-2zm-1.4 5.1l1.1 1.1 2.2-2.3"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="1.65"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    case 'founder_dev':
      // Signature golden crown inside dark toothed crest
      return (
        <path
          d="M7.6 15.2l-.9-5.1 3.1 2.2L12 7.9l2.2 4.4 3.1-2.2-.9 5.1H7.6z"
          fill="#FBBF24"
          stroke="#FEF3C7"
          strokeWidth="0.6"
          strokeLinejoin="round"
        />
      );
    case 'member_verified':
      // Clean white check mark inside sky-blue seal
      return (
        <path
          d="M8.4 12.1l2.3 2.3 4.9-5"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
  }
}

export const VerificationBadge: React.FC<VerificationBadgeProps> = ({
  type,
  size = 'md',
  showLabel = false,
  className = '',
}) => {
  if (!type || type === 'none') return null;
  const style = SEAL_STYLE[type];
  if (!style) return null;
  const label = BADGE_LABELS[type];
  const px = SIZE_MAP[size];
  const path = buildScallopedPath(style.teeth, 11.1, style.innerR);

  const icon = (
    <svg
      width={px}
      height={px}
      viewBox="0 0 24 24"
      role="img"
      aria-label={label}
      className="shrink-0 inline-block align-middle"
    >
      <title>{label}</title>
      <path
        d={path}
        fill={style.fill}
        stroke={style.stroke}
        strokeWidth={type === 'founder_dev' ? 1.15 : 0.7}
      />
      {type === 'founder_dev' && (
        <circle cx="12" cy="12" r="7.5" fill="none" stroke={style.ring} strokeWidth="0.65" strokeOpacity="0.6" />
      )}
      {renderInnerGlyph(type)}
    </svg>
  );

  if (!showLabel) {
    return (
      <span
        className={`inline-flex items-center justify-center align-middle ${className}`}
        title={label}
      >
        {icon}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${style.labelClass} ${className}`}
      title={label}
    >
      {icon}
      <span>{label}</span>
    </span>
  );
};
