import { useState } from 'react';
import { resolveCoverFontFamily } from '../../lib/newsCoverConfig';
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
 * Renders the approved ALMASAHA NEWS editorial cover for any news item:
 *   1. If an editor manually saved a custom PNG cover (`item.coverUrl`), renders it directly.
 *   2. Otherwise renders the verified photo (`item.imageUrl`) composed with the saved Cover
 *      Studio broadsheet template metadata (`item.coverMeta`: brand mark, breaking accent,
 *      category, headline on hero/detail, source & Iraq publish date).
 *   3. If no photo exists or loading fails, cleanly renders the branded typographic cover.
 */
export function NewsEditorialCover({
  item,
  variant = 'card',
  priority = false,
  className = '',
}: NewsEditorialCoverProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const manualCover = item.coverUrl?.trim() || '';
  if (manualCover && !/^\/api\/news\/[^/]+\/cover\.svg$/i.test(manualCover)) {
    return (
      <div className={`relative w-full h-full overflow-hidden bg-surface-subtle ${className}`}>
        <img
          src={manualCover}
          alt={item.imageAlt || item.title}
          loading={priority ? 'eager' : 'lazy'}
          referrerPolicy="no-referrer"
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
  const overlayOpacity =
    typeof meta?.overlayOpacity === 'number'
      ? Math.max(0.25, Math.min(0.92, meta.overlayOpacity))
      : 0.72;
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
  const photoUrl = !imgFailed ? item.imageUrl?.trim() || '' : '';

  const isCompact = variant === 'compact';
  const isDetail = variant === 'detail';
  const isHero = variant === 'hero';
  const showHeadlineOverlay = (isDetail || isHero || !photoUrl) && !isCompact;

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
      {/* Verified real photo layer when available */}
      {photoUrl && (
        <img
          src={photoUrl}
          alt={item.imageAlt || item.title}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="absolute inset-0 w-full h-full object-cover"
        />
      )}

      {/* Editorial gradient scrim honoring Cover Studio opacity */}
      <div
        className="absolute inset-0"
        style={{
          background: photoUrl
            ? showHeadlineOverlay
              ? `linear-gradient(180deg, rgba(10,14,22,0.18) 0%, rgba(10,14,22,${(overlayOpacity * 0.65).toFixed(2)}) 50%, rgba(10,14,22,${overlayOpacity.toFixed(2)}) 100%)`
              : `linear-gradient(180deg, rgba(10,14,22,0.28) 0%, rgba(10,14,22,0.06) 45%, rgba(10,14,22,0.62) 100%)`
            : `radial-gradient(circle at 18% 22%, ${accent}33 0%, transparent 56%)`,
        }}
      />

      {/* Subtle broadsheet frame */}
      {showFrame && !isCompact && (
        <div
          className="absolute inset-2.5 sm:inset-3 rounded-lg pointer-events-none"
          style={{ border: `1px solid ${accent}66` }}
          aria-hidden="true"
        />
      )}

      {/* Brand mark & category strip */}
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
              className="text-[9px] sm:text-[10px] font-bold tracking-[0.18em] uppercase opacity-85 shrink-0"
              style={{ color: fg }}
            >
              ALMASAHA NEWS
            </span>
          )}
        </div>

        {/* Center/bottom headline & editorial info */}
        {showHeadlineOverlay ? (
          <div className="space-y-2 mt-auto">
            <h3
              className={`font-extrabold leading-[1.3] drop-shadow-sm ${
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
            {isDetail && !photoUrl && (meta?.subtitle || item.summary) && (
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
              <span className="shrink-0">{dateLabel}</span>
            </div>
          </div>
        ) : (
          !isCompact && (
            <div className="flex items-center justify-between gap-2 text-[10px] opacity-90 mt-auto">
              <span className="truncate font-medium" style={{ color: fg }}>
                {item.imageIsIllustrative ? 'صورة توضيحية · ' : ''}
                {meta?.sourceLabel || item.sourceName}
              </span>
              <span className="shrink-0" style={{ color: fg }}>
                {dateLabel}
              </span>
            </div>
          )
        )}
      </div>
    </div>
  );
}
