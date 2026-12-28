import { useEffect, useState } from 'react';
import { getCategoryVisual } from '../../lib/editorialCategories';
import { resolveCoverImageUrl } from '../../lib/imageProcessor';
import { CategoryIcon } from './CategoryIcon';

interface EditorialImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  aspectClass?: string;
  priority?: boolean;
  categorySlug?: string | null;
  categoryName?: string | null;
  objectPosition?: string;
}

export function EditorialImage({
  src,
  alt,
  className = '',
  aspectClass = 'aspect-[4/3]',
  priority = false,
  categorySlug,
  categoryName,
  objectPosition = 'center',
}: EditorialImageProps) {
  const cleanSrc = resolveCoverImageUrl(src);
  const [failed, setFailed] = useState(false);
  const [retried, setRetried] = useState(false);

  // Reset error/retry flags whenever the image URL changes so valid covers are never stuck on fallback
  useEffect(() => {
    setFailed(false);
    setRetried(false);
  }, [cleanSrc]);

  if (!cleanSrc || failed) {
    const visual = getCategoryVisual(categorySlug);
    return (
      <div
        className={`relative overflow-hidden bg-surface-subtle flex flex-col justify-between p-3 sm:p-5 text-right select-none ${aspectClass} ${className}`}
        style={{ backgroundImage: visual.coverGradientStyle }}
        role="img"
        aria-label={alt}
      >
        <div className="flex items-center justify-between gap-2">
          <span className={`inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-semibold truncate ${visual.accentTextClass}`}>
            <CategoryIcon name={visual.icon} className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
            <span className="truncate">{categoryName || visual.name_ar}</span>
          </span>
          <span className="hidden sm:inline text-[10px] font-medium tracking-widest uppercase text-ink-muted/70 shrink-0">
            ALMASAHA
          </span>
        </div>

        <div className="space-y-1.5 sm:space-y-2">
          <div className={`w-6 sm:w-8 h-0.5 rounded-full ${visual.barColorClass} opacity-75`} />
          <span className="block font-display text-xs sm:text-base font-bold text-ink leading-snug line-clamp-2">
            {alt}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden bg-surface-subtle ${aspectClass} ${className}`}>
      <img
        src={cleanSrc}
        alt={alt}
        referrerPolicy={retried ? undefined : 'no-referrer'}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        fetchPriority={priority ? 'high' : 'low'}
        onError={() => {
          if (!retried) {
            setRetried(true);
          } else {
            setFailed(true);
          }
        }}
        style={{ objectPosition }}
        className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.02]"
      />
    </div>
  );
}
