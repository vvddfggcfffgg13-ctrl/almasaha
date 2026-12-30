import { useEffect, useState } from 'react';
import { resolveCoverFontFamily } from '../../lib/newsCoverConfig';
import { sanitizeNewsImageUrl } from '../../lib/newsMediaSanitizer';
import {
  formatIraqDisplay,
  getNewsCategoryLabel,
  type NewsItem,
} from '../../lib/newsTypes';

interface NewsEditorialCoverProps {
  item: NewsItem;
  variant?: 'hero' | 'card' | 'compact' | 'detail';
  priority?: boolean;
  className?: string;
}

/**
 * Renders the approved ALMASAHA NEWS editorial photograph or fallback typographic cover:
 *   1. If an editor manually saved a custom PNG cover (`item.coverUrl`), renders it cleanly.
 *   2. Otherwise sanitizes `item.imageUrl` (extracting clean http(s) URLs from raw HTML/JSON/Markdown
 *      if present) and renders an unobstructed broadsheet photograph.
 *   3. Only when no valid photograph exists or loading fails, renders the branded typographic cover.
 */
export function NewsEditorialCover({
  item,
  variant = 'card',
  priority = false,
  className = '',
}: NewsEditorialCoverProps) {
  const [manualCoverFailed, setManualCoverFailed] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setManualCoverFailed(false);
    setImgFailed(false);
  }, [item.id, item.coverUrl, item.imageUrl]);

  const manualCover = !manualCoverFailed ? sanitizeNewsImageUrl(item.coverUrl) || '' : '';
  if (manualCover && !/^\/api\/news\/[^/]+\/cover\.svg$/i.test(manualCover)) {
    return (
      <div className={`relative w-full h-full overflow-hidden bg-surface-subtle ${className}`}>
        <img
          src={manualCover}
          alt={item.imageAlt || item.title}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setManualCoverFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  const meta = item.coverMeta;
  const bg1 = meta?.bgColorStart || (item.isBreaking ? '#2b0d12' : '#121824');
  const bg2 = meta?.bgColorEnd || (item.isBreaking ? '#12151c' : '#1f2b3f');
  const accent = meta?.accentColor || (item.isBreaking ? '#ef4444' : '#c59b57');
  const fg = meta?.textColor || '#f8f5ef';
  const fontFamily = resolveCoverFontFamily(meta?.headlineFont || 'cairo');
  const showFrame = meta?.showFrame !== false;
  const showBrandMark = meta?.showBrandMark !== false;
  const catLabel =
    meta?.categoryLabel ||
    `${getNewsCategoryLabel(item.category)}${
      item.governorateNameAr || item.countryNameAr
        ? ` · ${item.governorateNameAr || item.countryNameAr}`
        : ''
    }`;
  const dateLabel = meta?.dateLabel || formatIraqDisplay(item.publishedAtIraq || item.publishedAt);
  const photoUrl = !imgFailed ? sanitizeNewsImageUrl(item.imageUrl) || '' : '';

  const isCompact = variant === 'compact';
  const isDetail = variant === 'detail';
  const isHero = variant === 'hero';

  // Render clean, unobstructed real photograph whenever a valid URL exists.
  if (photoUrl) {
    return (
      <div
        dir="rtl"
        className={`relative w-full h-full overflow-hidden bg-surface-subtle ${className}`}
      >
        <img
          src={photoUrl}
          alt={item.imageAlt || item.title}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
        {!isCompact && item.imageIsIllustrative && (
          <div className="absolute bottom-2 right-2 pointer-events-none">
            <span className="px-1.5 py-0.5 bg-black/65 text-white text-[10px] font-medium tracking-wide">
              توضيحية
            </span>
          </div>
        )}
      </div>
    );
  }

  // Fallback typographic broadsheet plate ONLY when no real photo is available.
  return (
    <div
      dir="rtl"
      className={`relative w-full h-full overflow-hidden select-none ${className}`}
      style={{
        background: `linear-gradient(135deg, ${bg1} 0%, ${bg2} 100%)`,
        color: fg,
        fontFamily,
      }}
    >
      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(circle at 18% 22%, ${accent}33 0%, transparent 56%)`,
        }}
      />

      {showFrame && !isCompact && (
        <div
          className="absolute inset-2.5 sm:inset-3 pointer-events-none"
          style={{ border: `1px solid ${accent}55` }}
          aria-hidden="true"
        />
      )}

      <div
        className={`relative z-10 h-full flex flex-col justify-between ${
          isCompact ? 'p-2.5' : isDetail || isHero ? 'p-5 sm:p-7' : 'p-3.5 sm:p-4'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          {!isCompact && (
            <span
              className="text-[10px] sm:text-xs font-bold tracking-wide truncate"
              style={{ color: accent }}
            >
              {item.isBreaking ? `عاجل · ${catLabel}` : catLabel}
            </span>
          )}
          {showBrandMark && !isCompact && (
            <span
              className="text-[9px] sm:text-[10px] font-bold tracking-[0.18em] uppercase opacity-80 shrink-0"
              style={{ color: fg }}
            >
              ALMASAHA NEWS
            </span>
          )}
        </div>

        {!isCompact && (
          <div className="space-y-2 mt-auto">
            <h3
              className={`font-extrabold leading-[1.3] ${
                isDetail
                  ? 'text-lg sm:text-2xl lg:text-3xl line-clamp-3'
                  : isHero
                  ? 'text-lg sm:text-2xl line-clamp-3'
                  : 'text-sm sm:text-base line-clamp-3'
              }`}
              style={{ color: fg }}
            >
              {meta?.headline || item.title}
            </h3>
            {isDetail && (meta?.subtitle || item.summary) && (
              <p
                className="text-xs sm:text-sm leading-relaxed line-clamp-2 opacity-80"
                style={{ color: fg }}
              >
                {meta?.subtitle || item.summary}
              </p>
            )}
            <div
              className="pt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] sm:text-xs opacity-85"
              style={{
                borderTop: `1px solid ${fg}26`,
                color: fg,
              }}
            >
              <span className="truncate font-semibold">
                {meta?.sourceLabel || item.sourceName}
              </span>
              <span className="shrink-0 tabular-nums">{dateLabel}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
