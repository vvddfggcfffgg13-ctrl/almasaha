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
        className={`relative overflow-hidden bg-surface-subtle flex flex-col justify-between p-5 sm:p-6 text-right select-none ${aspectClass} ${className}`}
        style={{ backgroundImage: visual.coverGradientStyle }}
        role="img"
        aria-label={alt}
      >
        <div className="flex items-center justify-between gap-2">
          <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${visual.accentTextClass}`}>
            <CategoryIcon name={visual.icon} className="w-3.5 h-3.5" />
            <span>{categoryName || visual.name_ar}</span>
          </span>
          <span className="text-[10px] font-medium tracking-widest uppercase text-ink-muted/70">
            ALMASAHA
          </span>
        </div>

        <div className="space-y-2">
          <div className={`w-8 h-0.5 rounded-full ${visual.barColorClass} opacity-75`} />
          <span className="block font-display text-base sm:text-lg font-bold text-ink leading-snug line-clamp-2">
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
        onError={() => {
          if (!retried) {
            setRetried(true);
          } else {
            setFailed(true);
          }
        }}
        style={{ objectPosition }}
        className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.02]"
      />
    </div>
  );
}
