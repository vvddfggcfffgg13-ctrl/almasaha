import { useEffect, useMemo, useState } from 'react';
import { isIraqiPopularPoem, normalizeClassicalPoetryForm } from '../../lib/poetryConfig';
import { resolveCoverImageUrl } from '../../lib/imageProcessor';

export interface PoemCoverProps {
  title: string;
  poetName?: string | null;
  excerpt?: string | null;
  coverUrl?: string | null;
  poetryType?: string | null;
  categorySlug?: string | null;
  isIraqi?: boolean;
  variant?: 'hero' | 'card' | 'compact';
  priority?: boolean;
  showExcerpt?: boolean;
  /** When false on compact cards that already display title/poet below/beside the image, show only the clean cover photo if one exists. */
  showTextOnPhoto?: boolean;
  aspectClass?: string;
  className?: string;
}

interface CoverPalette {
  id: string;
  bgClass: string;
  gradientStyle: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accentLine: string;
  borderColor: string;
  logoSrc: string;
  badgeClass: string;
}

const CLASSICAL_PALETTES: CoverPalette[] = [
  {
    id: 'parchment',
    bgClass: 'bg-[#F4EFE4]',
    gradientStyle:
      'radial-gradient(circle at 18% 22%, rgba(164, 128, 79, 0.14), transparent 55%), radial-gradient(circle at 86% 80%, rgba(20, 24, 34, 0.08), transparent 52%), linear-gradient(145deg, #F8F4EC 0%, #EFE8D8 100%)',
    textPrimary: 'text-[#141414]',
    textSecondary: 'text-[#3A352E]',
    textMuted: 'text-[#6B6255]',
    accentLine: 'bg-[#8E6A3E]/65',
    borderColor: 'border-[#141414]/12',
    logoSrc: '/almasaha-symbol-black.svg',
    badgeClass: 'text-[#6E4F29]',
  },
  {
    id: 'midnight',
    bgClass: 'bg-[#0E1624]',
    gradientStyle:
      'radial-gradient(circle at 82% 20%, rgba(108, 145, 198, 0.22), transparent 52%), radial-gradient(circle at 14% 84%, rgba(241, 238, 231, 0.08), transparent 55%), linear-gradient(145deg, #131F33 0%, #0A101B 100%)',
    textPrimary: 'text-[#F5F1E8]',
    textSecondary: 'text-[#DDD7CA]',
    textMuted: 'text-[#9DA9BC]',
    accentLine: 'bg-[#C9B48A]/70',
    borderColor: 'border-[#F5F1E8]/16',
    logoSrc: '/almasaha-symbol-ivory.svg',
    badgeClass: 'text-[#D6C39A]',
  },
  {
    id: 'sage-ink',
    bgClass: 'bg-[#17211E]',
    gradientStyle:
      'radial-gradient(circle at 20% 80%, rgba(130, 163, 148, 0.20), transparent 54%), radial-gradient(circle at 84% 18%, rgba(244, 239, 228, 0.09), transparent 50%), linear-gradient(145deg, #1D2A26 0%, #101715 100%)',
    textPrimary: 'text-[#F4EFE4]',
    textSecondary: 'text-[#D5DBD6]',
    textMuted: 'text-[#92A39B]',
    accentLine: 'bg-[#B9B093]/65',
    borderColor: 'border-[#F4EFE4]/15',
    logoSrc: '/almasaha-symbol-ivory.svg',
    badgeClass: 'text-[#C8BFA2]',
  },
  {
    id: 'ivory-slate',
    bgClass: 'bg-[#EDEFF2]',
    gradientStyle:
      'radial-gradient(circle at 80% 18%, rgba(30, 58, 102, 0.12), transparent 55%), radial-gradient(circle at 16% 85%, rgba(15, 23, 42, 0.06), transparent 52%), linear-gradient(145deg, #F5F6F8 0%, #E6EAF0 100%)',
    textPrimary: 'text-[#111827]',
    textSecondary: 'text-[#334155]',
    textMuted: 'text-[#64748B]',
    accentLine: 'bg-[#1E3A66]/55',
    borderColor: 'border-[#111827]/12',
    logoSrc: '/almasaha-symbol-black.svg',
    badgeClass: 'text-[#1E3A66]',
  },
];

const IRAQI_PALETTES: CoverPalette[] = [
  {
    id: 'baghdad-clay',
    bgClass: 'bg-[#211712]',
    gradientStyle:
      'radial-gradient(circle at 18% 24%, rgba(196, 134, 72, 0.28), transparent 54%), radial-gradient(circle at 84% 78%, rgba(120, 53, 15, 0.20), transparent 56%), linear-gradient(145deg, #2C1E16 0%, #160F0C 100%)',
    textPrimary: 'text-[#F6EFE4]',
    textSecondary: 'text-[#E1D4C2]',
    textMuted: 'text-[#B49F86]',
    accentLine: 'bg-[#D6A468]/75',
    borderColor: 'border-[#F6EFE4]/16',
    logoSrc: '/almasaha-symbol-ivory.svg',
    badgeClass: 'text-[#E5B87B]',
  },
  {
    id: 'tigris-sand',
    bgClass: 'bg-[#F3E9DA]',
    gradientStyle:
      'radial-gradient(circle at 82% 20%, rgba(146, 64, 14, 0.16), transparent 54%), radial-gradient(circle at 14% 84%, rgba(180, 128, 65, 0.14), transparent 55%), linear-gradient(145deg, #F8F1E5 0%, #EADAC2 100%)',
    textPrimary: 'text-[#221710]',
    textSecondary: 'text-[#4B3626]',
    textMuted: 'text-[#7A5E46]',
    accentLine: 'bg-[#9A5A23]/65',
    borderColor: 'border-[#221710]/14',
    logoSrc: '/almasaha-symbol-black.svg',
    badgeClass: 'text-[#8C4A17]',
  },
  {
    id: 'night-palm',
    bgClass: 'bg-[#19151C]',
    gradientStyle:
      'radial-gradient(circle at 78% 76%, rgba(180, 120, 68, 0.22), transparent 56%), radial-gradient(circle at 20% 20%, rgba(241, 234, 222, 0.08), transparent 50%), linear-gradient(145deg, #231C26 0%, #120F14 100%)',
    textPrimary: 'text-[#F5EFE6]',
    textSecondary: 'text-[#DCD2C7]',
    textMuted: 'text-[#A89AA8]',
    accentLine: 'bg-[#D2A875]/70',
    borderColor: 'border-[#F5EFE6]/16',
    logoSrc: '/almasaha-symbol-ivory.svg',
    badgeClass: 'text-[#DFB684]',
  },
];

function stableHash(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i += 1) {
    h = (h * 31 + input.charCodeAt(i)) >>> 0;
  }
  return h;
}

/**
 * Literary cover component for poems ONLY.
 * Renders poem title, poet name, and optional excerpt as live, editable HTML/CSS text
 * layers above either the editor's uploaded cover image or an ALMASAHA-inspired
 * default typographic design. Never bakes text into the image and never alters poem content.
 */
export function PoemCover({
  title,
  poetName,
  excerpt,
  coverUrl,
  poetryType,
  categorySlug,
  isIraqi: isIraqiProp,
  variant = 'hero',
  priority = false,
  showExcerpt = true,
  showTextOnPhoto = true,
  aspectClass: aspectClassOverride,
  className = '',
}: PoemCoverProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const [imageRetried, setImageRetried] = useState(false);

  const normalizedCoverUrl = resolveCoverImageUrl(coverUrl);

  useEffect(() => {
    setImageFailed(false);
    setImageRetried(false);
  }, [normalizedCoverUrl]);

  const isIraqi = useMemo(() => {
    if (typeof isIraqiProp === 'boolean') return isIraqiProp;
    return isIraqiPopularPoem({
      kind: 'poem',
      poetry_type: poetryType,
      category: { slug: categorySlug },
    });
  }, [isIraqiProp, poetryType, categorySlug]);

  const formLabel = useMemo(() => {
    const raw = (poetryType ?? '').trim();
    if (!raw) return isIraqi ? 'شعر شعبي عراقي' : 'قصيدة';
    return isIraqi ? raw : normalizeClassicalPoetryForm(raw);
  }, [poetryType, isIraqi]);

  const palette = useMemo(() => {
    const pool = isIraqi ? IRAQI_PALETTES : CLASSICAL_PALETTES;
    const key = `${title.trim()}|${poetName ?? ''}|${formLabel}`;
    return pool[stableHash(key) % pool.length];
  }, [isIraqi, title, poetName, formLabel]);

  const cleanTitle = title.trim() || 'عنوان القصيدة';
  const cleanPoet = (poetName ?? '').trim();
  const cleanExcerpt = showExcerpt
    ? (excerpt ?? '')
        .replace(/\|\|\|/g, ' … ')
        .replace(/\s+/g, ' ')
        .trim()
    : '';

  const hasPhoto = Boolean(normalizedCoverUrl) && !imageFailed;

  const aspectClass =
    aspectClassOverride ||
    (variant === 'hero'
      ? 'aspect-[4/3] sm:aspect-[16/9]'
      : variant === 'card'
      ? 'aspect-[16/10]'
      : 'aspect-[16/10]');

  const paddingClass =
    variant === 'hero'
      ? 'p-6 sm:p-10 md:p-12'
      : variant === 'card'
      ? 'p-3 sm:p-5'
      : 'p-2.5 sm:p-4';

  const titleClass =
    variant === 'hero'
      ? 'text-2xl sm:text-4xl md:text-[2.75rem] leading-[1.3]'
      : variant === 'card'
      ? 'text-sm sm:text-lg md:text-xl leading-[1.35] line-clamp-2'
      : 'text-xs sm:text-base leading-[1.35] line-clamp-2';

  const excerptClass =
    variant === 'hero'
      ? 'text-sm sm:text-lg leading-[1.95] line-clamp-2 max-w-2xl'
      : variant === 'card'
      ? 'text-xs sm:text-sm leading-[1.85] line-clamp-2 max-w-md'
      : 'text-xs leading-[1.8] line-clamp-2 max-w-sm';

  return (
    <div
      dir="rtl"
      lang={isIraqi ? 'ar-IQ' : 'ar'}
      className={`relative overflow-hidden select-text ${aspectClass} ${
        hasPhoto ? 'bg-[#0F1115]' : palette.bgClass
      } ${className}`}
      style={!hasPhoto ? { backgroundImage: palette.gradientStyle } : undefined}
    >
      {/* Background Photo (if editor uploaded one and it loads) */}
      {hasPhoto && (
        <>
          <img
            src={normalizedCoverUrl}
            alt={cleanTitle}
            referrerPolicy={imageRetried ? undefined : 'no-referrer'}
            loading={priority ? 'eager' : 'lazy'}
            decoding="async"
            fetchPriority={priority ? 'high' : 'low'}
            onError={() => {
              if (!imageRetried) {
                setImageRetried(true);
              } else {
                setImageFailed(true);
              }
            }}
            className="absolute inset-0 w-full h-full object-cover object-center transition-transform duration-300 ease-out group-hover:scale-[1.02]"
          />
          {showTextOnPhoto && (
            /* Balanced literary scrim for crisp Arabic contrast without hiding artwork */
            <div
              aria-hidden="true"
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(180deg, rgba(10,12,16,0.34) 0%, rgba(10,12,16,0.46) 45%, rgba(10,12,16,0.84) 100%)',
              }}
            />
          )}
        </>
      )}

      {/* Subtle architectural editorial inner frame */}
      {(!hasPhoto || showTextOnPhoto) && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute ${
            variant === 'hero' ? 'inset-3 sm:inset-5' : 'inset-2.5 sm:inset-3'
          } rounded-xl border ${hasPhoto ? 'border-white/18' : palette.borderColor}`}
        />
      )}

      {/* Quiet watermark emblem in default literary covers */}
      {!hasPhoto && (
        <img
          src={palette.logoSrc}
          alt=""
          aria-hidden="true"
          width={180}
          height={180}
          loading="lazy"
          decoding="async"
          className={`pointer-events-none absolute -bottom-5 -left-5 opacity-[0.06] ${
            variant === 'hero' ? 'w-44 h-44 sm:w-56 sm:h-56' : 'w-20 h-20 sm:w-28 sm:h-28'
          }`}
        />
      )}

      {/* Foreground independent editable text layers */}
      {(!hasPhoto || showTextOnPhoto) && (
      <div className={`relative z-10 h-full w-full flex flex-col justify-between ${paddingClass}`}>
        {/* Top editorial row */}
        <div className="flex items-center justify-between gap-2">
          <span
            className={`text-[9px] sm:text-xs font-semibold tracking-wide truncate ${
              hasPhoto ? 'text-[#F5EFE4]/90' : palette.badgeClass
            }`}
          >
            {formLabel}
            {isIraqi && formLabel !== 'شعر شعبي عراقي' ? ' · شعبي عراقي' : ''}
          </span>

          <span
            className={`inline-flex items-center gap-1.5 text-[10px] sm:text-[11px] font-medium tracking-[0.12em] uppercase shrink-0 ${
              hasPhoto ? 'text-white/75' : palette.textMuted
            }`}
          >
            <img
              src={hasPhoto ? '/almasaha-symbol-ivory.svg' : palette.logoSrc}
              alt="مجلة المساحة"
              width={16}
              height={16}
              loading="lazy"
              decoding="async"
              className="w-3 h-3 sm:w-4 sm:h-4 opacity-90"
            />
            <span className="hidden sm:inline">ALMASAHA</span>
          </span>
        </div>

        {/* Center/bottom literary title, optional excerpt, and poet attribution */}
        <div className={`space-y-2.5 sm:space-y-3.5 ${variant === 'hero' ? 'text-center items-center flex flex-col' : 'text-right'}`}>
          <p
            className={`m-0 font-display font-bold ${titleClass} ${
              hasPhoto ? 'text-white [text-shadow:0_2px_16px_rgba(0,0,0,0.45)]' : palette.textPrimary
            }`}
          >
            {cleanTitle}
          </p>

          {cleanExcerpt && (
            <p
              className={`m-0 poem-verse ${excerptClass} ${
                hasPhoto
                  ? 'text-[#F5EFE4]/92 [text-shadow:0_1px_10px_rgba(0,0,0,0.5)]'
                  : palette.textSecondary
              }`}
            >
              {cleanExcerpt}
            </p>
          )}

          <div
            className={`flex items-center gap-1.5 sm:gap-2.5 pt-0.5 sm:pt-1 ${
              variant === 'hero' ? 'justify-center' : 'justify-start'
            }`}
          >
            <span
              aria-hidden="true"
              className={`h-[1.5px] w-4 sm:w-8 rounded-full shrink-0 ${
                hasPhoto ? 'bg-[#E5C996]/85' : palette.accentLine
              }`}
            />
            <span
              className={`text-[10px] sm:text-sm font-medium truncate ${
                hasPhoto ? 'text-[#F5EFE4]' : palette.textSecondary
              }`}
            >
              {cleanPoet || 'مجلة المساحة'}
            </span>
          </div>
        </div>

        {/* Subtle colophon on hero covers only */}
        {variant === 'hero' ? (
          <div
            className={`text-[10px] sm:text-[11px] text-center tracking-wide ${
              hasPhoto ? 'text-white/65' : palette.textMuted
            }`}
          >
            ديوان مجلة المساحة الثقافية
          </div>
        ) : (
          <div className="sr-only">مجلة المساحة | ALMASAHA</div>
        )}
      </div>
      )}
    </div>
  );
}
