import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface HorizontalEditorialRailProps {
  children: ReactNode;
  ariaLabel: string;
  /** Optional class applied to the scrollable flex track (e.g. gap tweaks). */
  trackClassName?: string;
  /** Optional outer wrapper class. */
  className?: string;
  /** Show subtle desktop prev/next navigation arrows when overflow exists. */
  showArrows?: boolean;
  /** Bleed to viewport edges on mobile so peek cards feel natural on phones. */
  bleedMobile?: boolean;
  /** Hint fraction of container width scrolled per arrow click (default 0.78). */
  scrollFraction?: number;
}

/**
 * Reusable RTL-native horizontal editorial carousel rail.
 * - Touch swipe on mobile uses native momentum + `touch-action: pan-x pan-y`
 *   so vertical page scroll and horizontal card swipe never fight each other.
 * - Desktop supports smooth mouse click-and-drag scrolling (ignoring clicks only
 *   when the pointer actually dragged past a small threshold) plus crisp prev/next
 *   buttons and keyboard left/right arrow scrolling.
 * - Vertical padding preserves hover elevation and card shadows without clipping.
 */
export function HorizontalEditorialRail({
  children,
  ariaLabel,
  trackClassName = '',
  className = '',
  showArrows = true,
  bleedMobile = true,
  scrollFraction = 0.78,
}: HorizontalEditorialRailProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startScrollLeft: number;
    moved: boolean;
  }>({
    active: false,
    startX: 0,
    startScrollLeft: 0,
    moved: false,
  });

  const [canScrollPrev, setCanScrollPrev] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    if (maxScroll <= 4) {
      setCanScrollPrev(false);
      setCanScrollNext(false);
      return;
    }
    const isRtl = getComputedStyle(el).direction === 'rtl';
    if (isRtl) {
      // Modern browsers represent RTL scrollLeft as 0 at the right edge (start)
      // and negative down to -maxScroll at the left edge (end).
      const absLeft = Math.abs(el.scrollLeft);
      setCanScrollPrev(absLeft > 6);
      setCanScrollNext(absLeft < maxScroll - 6);
    } else {
      setCanScrollPrev(el.scrollLeft > 6);
      setCanScrollNext(el.scrollLeft < maxScroll - 6);
    }
  }, []);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    updateScrollState();

    const onScroll = () => updateScrollState();
    el.addEventListener('scroll', onScroll, { passive: true });

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => updateScrollState());
      ro.observe(el);
    }
    window.addEventListener('resize', updateScrollState);

    return () => {
      el.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', updateScrollState);
      ro?.disconnect();
    };
  }, [updateScrollState, children]);

  const scrollByDirection = useCallback(
    (direction: 'prev' | 'next') => {
      const el = trackRef.current;
      if (!el) return;
      const distance = Math.max(240, Math.round(el.clientWidth * scrollFraction));
      const isRtl = getComputedStyle(el).direction === 'rtl';
      // In RTL: "next" moves leftward (negative), "prev" moves rightward (positive).
      const delta = isRtl
        ? direction === 'next'
          ? -distance
          : distance
        : direction === 'next'
        ? distance
        : -distance;
      el.scrollBy({ left: delta, behavior: 'smooth' });
    },
    [scrollFraction]
  );

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    // Only activate drag-to-scroll for mouse pointer; leave touch completely native.
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const el = trackRef.current;
    if (!el || el.scrollWidth <= el.clientWidth + 4) return;

    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startScrollLeft: el.scrollLeft,
      moved: false,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state.active) return;
    const el = trackRef.current;
    if (!el) return;

    const dx = e.clientX - state.startX;
    if (Math.abs(dx) > 6) {
      state.moved = true;
    }
    if (state.moved) {
      el.scrollLeft = state.startScrollLeft - dx;
    }
  };

  const endPointerDrag = () => {
    if (!dragStateRef.current.active) return;
    dragStateRef.current.active = false;
    setIsDragging(false);
    // Clear `moved` on the next macrotask so the capture click handler can suppress
    // accidental link navigation right after dragging.
    window.setTimeout(() => {
      dragStateRef.current.moved = false;
    }, 0);
  };

  const handleClickCapture = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (dragStateRef.current.moved) {
      e.preventDefault();
      e.stopPropagation();
      dragStateRef.current.moved = false;
    }
  };

  const handleDragStart = (e: React.DragEvent<HTMLDivElement>) => {
    // Prevent native ghost-dragging of <a> and <img> elements while mouse-swiping.
    e.preventDefault();
  };

  const hasOverflow = canScrollPrev || canScrollNext;

  return (
    <div className={`relative group/rail ${className}`} role="region" aria-label={ariaLabel}>
      {/* Desktop navigation buttons */}
      {showArrows && hasOverflow && (
        <>
          <button
            type="button"
            onClick={() => scrollByDirection('prev')}
            disabled={!canScrollPrev}
            aria-label="التمرير إلى السابق"
            className="hidden md:flex items-center justify-center w-9 h-9 rounded-full bg-surface/95 hairline shadow-md text-ink hover:text-accent hover:border-accent/40 transition-all cursor-pointer absolute top-1/2 -translate-y-1/2 -right-3 z-20 disabled:opacity-0 disabled:pointer-events-none focus-visible:opacity-100"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollByDirection('next')}
            disabled={!canScrollNext}
            aria-label="التمرير إلى التالي"
            className="hidden md:flex items-center justify-center w-9 h-9 rounded-full bg-surface/95 hairline shadow-md text-ink hover:text-accent hover:border-accent/40 transition-all cursor-pointer absolute top-1/2 -translate-y-1/2 -left-3 z-20 disabled:opacity-0 disabled:pointer-events-none focus-visible:opacity-100"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        </>
      )}

      {/* Subtle trailing edge fade hinting horizontal continuation (RTL left edge) */}
      {canScrollNext && (
        <div
          aria-hidden="true"
          className="pointer-events-none hidden sm:block absolute inset-y-0 left-0 w-10 z-10 bg-gradient-to-r from-canvas/90 to-transparent"
        />
      )}
      {canScrollPrev && (
        <div
          aria-hidden="true"
          className="pointer-events-none hidden sm:block absolute inset-y-0 right-0 w-8 z-10 bg-gradient-to-l from-canvas/75 to-transparent"
        />
      )}

      {/* Scrollable track */}
      <div
        ref={trackRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endPointerDrag}
        onPointerLeave={endPointerDrag}
        onPointerCancel={endPointerDrag}
        onClickCapture={handleClickCapture}
        onDragStart={handleDragStart}
        className={`flex items-stretch gap-3.5 sm:gap-4 lg:gap-5 overflow-x-auto no-scrollbar py-2 ${
          isDragging ? 'cursor-grabbing select-none snap-none' : 'snap-x snap-mandatory cursor-grab'
        } ${
          bleedMobile ? '-mx-4 px-4 sm:mx-0 sm:px-0' : 'px-0'
        } ${trackClassName}`}
        style={{
          touchAction: 'pan-x pan-y',
          overscrollBehaviorX: 'contain',
          WebkitOverflowScrolling: 'touch',
        }}
      >
        {children}
      </div>
    </div>
  );
}
