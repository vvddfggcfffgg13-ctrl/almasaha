import { useMemo, type CSSProperties } from 'react';
import type { ArticleBlock } from '../../types/database';
import {
  getTemplateAspectClass,
  getTemplateBodyTypographyClass,
  getTemplateBodyWidthClass,
  getTemplateCssVars,
  getTemplatePaddingClass,
  getTemplateRadiusClass,
  getTemplateSurfaceStyles,
  getTemplateTitleClasses,
  TEMPLATE_KIND_LABELS,
  type EditorialTemplateConfig,
  type TemplateElementKey,
} from '../../lib/editorialTemplates';
import { formatArabicDate } from '../../lib/utils';
import { ArticleBlockRenderer } from '../articles/ArticleBlockRenderer';
import { PoemView } from '../articles/PoemView';

export interface EditorialTemplatePreviewData {
  title: string;
  subtitle?: string;
  excerpt?: string;
  categoryName?: string;
  kindLabel?: string;
  authorName?: string;
  dateIso?: string;
  readingTimeMinutes?: number;
  coverUrl?: string;
  coverCaption?: string;
  isPoem?: boolean;
  poetryType?: string | null;
  poemBody?: string;
  categorySlug?: string | null;
  blocks?: ArticleBlock[];
}

interface EditorialTemplatePreviewProps {
  template: EditorialTemplateConfig;
  data: EditorialTemplatePreviewData;
  mode?: 'desktop' | 'mobile' | 'thumb';
  className?: string;
}

function TemplateDivider({
  style,
  accent,
  isDark,
}: {
  style: EditorialTemplateConfig['dividerStyle'];
  accent: string;
  isDark: boolean;
}) {
  if (style === 'none') return null;
  const lineColor = isDark ? 'rgba(255,255,255,0.18)' : 'rgba(17,24,39,0.14)';
  if (style === 'double') {
    return (
      <div className="my-4 space-y-1" aria-hidden="true">
        <div className="h-px w-full" style={{ backgroundColor: lineColor }} />
        <div className="h-px w-full" style={{ backgroundColor: lineColor }} />
      </div>
    );
  }
  if (style === 'ornament') {
    return (
      <div className="my-4 flex items-center justify-center gap-3" aria-hidden="true">
        <span className="h-px w-12" style={{ backgroundColor: lineColor }} />
        <span className="w-1.5 h-1.5 rotate-45 inline-block" style={{ backgroundColor: accent }} />
        <span className="h-px w-12" style={{ backgroundColor: lineColor }} />
      </div>
    );
  }
  return <div className="my-4 h-px w-full" style={{ backgroundColor: lineColor }} />;
}

export function EditorialTemplatePreview({
  template,
  data,
  mode = 'desktop',
  className = '',
}: EditorialTemplatePreviewProps) {
  const surface = useMemo(() => getTemplateSurfaceStyles(template), [template]);
  const cssVars = useMemo(() => getTemplateCssVars(template), [template]);
  const isMobile = mode === 'mobile';
  const isThumb = mode === 'thumb';
  const radiusClass = getTemplateRadiusClass(template.cardRadius);
  const aspectClass = getTemplateAspectClass(template.heroAspect);

  const safeTitle = data.title?.trim() || 'عنوان المادة في مجلة المساحة';
  const safeSubtitle =
    data.subtitle?.trim() ||
    (data.isPoem ? '' : 'عنوان فرعي يمهّد للقراءة ويختصر الفكرة الرئيسية بأسلوب تحريري رصين.');
  const safeCategory = data.categoryName?.trim() || TEMPLATE_KIND_LABELS[template.contentKind];
  const safeAuthor = data.authorName?.trim() || 'هيئة تحرير المساحة';
  const safeDate = data.dateIso ? formatArabicDate(data.dateIso) : formatArabicDate(new Date().toISOString());

  if (isThumb) {
    const isCentered = template.titleAlign === 'center';
    const showSideHero = template.heroPosition === 'side_split';
    const showOverlay = template.heroPosition === 'overlay';
    const hasHero = template.heroPosition !== 'none';

    return (
      <div
        dir="rtl"
        className={`relative overflow-hidden border border-line/70 ${radiusClass} aspect-[16/10] p-3 flex flex-col justify-between select-none ${className}`}
        style={{ backgroundColor: surface.bg, color: surface.fg }}
      >
        {showOverlay && (
          <div
            className="absolute inset-0 opacity-25"
            style={{
              background: `linear-gradient(135deg, ${surface.accent}, #0f172a)`,
            }}
          />
        )}
        <div className={`relative z-10 flex flex-col gap-1.5 h-full ${isCentered ? 'items-center text-center' : 'items-start text-right'}`}>
          {template.showLogoMark && (
            <div className="flex items-center gap-1 opacity-75">
              <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ backgroundColor: surface.accent }} />
              <span className="text-[7px] font-bold tracking-wider">ALMASAHA</span>
            </div>
          )}
          {showSideHero ? (
            <div className="grid grid-cols-12 gap-2 w-full flex-1 items-center">
              <div className="col-span-7 space-y-1">
                <div className="h-1 w-8 rounded-full" style={{ backgroundColor: surface.accent }} />
                <div className="h-2 w-full rounded-sm opacity-90" style={{ backgroundColor: surface.fg }} />
                <div className="h-2 w-4/5 rounded-sm opacity-75" style={{ backgroundColor: surface.fg }} />
                <div className="h-1 w-2/3 rounded-sm opacity-40" style={{ backgroundColor: surface.fg }} />
              </div>
              <div
                className={`col-span-5 h-full min-h-[48px] ${radiusClass} opacity-35`}
                style={{ backgroundColor: surface.accent }}
              />
            </div>
          ) : (
            <>
              {template.showCategory && (
                <div className="h-1 w-10 rounded-full" style={{ backgroundColor: surface.accent }} />
              )}
              <div className="h-2.5 w-4/5 rounded-sm opacity-90" style={{ backgroundColor: surface.fg }} />
              {template.showSubtitle && (
                <div className="h-1 w-3/5 rounded-sm opacity-45" style={{ backgroundColor: surface.fg }} />
              )}
              {hasHero && !showOverlay && (
                <div
                  className={`w-full h-9 ${radiusClass} opacity-25 my-0.5`}
                  style={{ backgroundColor: surface.accent }}
                />
              )}
              <div className="w-full space-y-1 mt-auto">
                <div className="h-1 w-full rounded-sm opacity-35" style={{ backgroundColor: surface.fg }} />
                <div className="h-1 w-11/12 rounded-sm opacity-30" style={{ backgroundColor: surface.fg }} />
                <div className="h-1 w-3/4 rounded-sm opacity-25" style={{ backgroundColor: surface.fg }} />
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  const elementOrder: TemplateElementKey[] =
    template.elementOrder && template.elementOrder.length > 0
      ? template.elementOrder
      : ['kicker', 'title', 'subtitle', 'meta', 'hero', 'body'];

  const renderHeroBlock = (fullBleed = false) => {
    if (template.heroPosition === 'none') return null;
    if (!data.coverUrl) {
      return (
        <div
          className={`${fullBleed ? 'w-full' : 'max-w-4xl mx-auto'} ${aspectClass === 'aspect-auto' ? 'aspect-[16/9]' : aspectClass} ${fullBleed ? '' : radiusClass} flex items-center justify-center border border-dashed text-xs`}
          style={{
            borderColor: surface.isDark ? 'rgba(255,255,255,0.22)' : 'rgba(17,24,39,0.2)',
            color: surface.muted,
            backgroundColor: surface.isDark ? 'rgba(255,255,255,0.04)' : 'rgba(17,24,39,0.03)',
          }}
        >
          مساحة الصورة الرئيسية ({template.heroAspect})
        </div>
      );
    }
    return (
      <figure className={`${fullBleed ? 'w-full' : 'max-w-4xl mx-auto'} space-y-2`}>
        <div className={`overflow-hidden ${fullBleed ? '' : radiusClass} ${aspectClass}`}>
          <img
            src={data.coverUrl}
            alt={safeTitle}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
        {data.coverCaption && (
          <figcaption
            className={`text-xs ${template.titleAlign === 'center' ? 'text-center' : 'text-right'}`}
            style={{ color: surface.muted }}
          >
            {data.coverCaption}
          </figcaption>
        )}
      </figure>
    );
  };

  const renderKicker = () => {
    if (!template.showCategory && !template.showLogoMark) return null;
    return (
      <div
        className={`flex flex-wrap items-center gap-2 text-xs ${
          template.titleAlign === 'center' ? 'justify-center' : 'justify-start'
        }`}
        style={{ color: surface.muted }}
      >
        {template.showLogoMark && (
          <span className="inline-flex items-center gap-1.5 font-bold" style={{ color: surface.fg }}>
            <img
              src={surface.isDark ? '/almasaha-symbol-ivory.svg' : '/almasaha-symbol-black.svg'}
              alt="ALMASAHA"
              className="w-4 h-4 shrink-0"
            />
            <span>المساحة</span>
          </span>
        )}
        {template.showLogoMark && template.showCategory && <span aria-hidden="true">·</span>}
        {template.showCategory && (
          <span className="font-semibold" style={{ color: surface.accent }}>
            {safeCategory}
          </span>
        )}
        {data.kindLabel && (
          <>
            <span aria-hidden="true">·</span>
            <span>{data.kindLabel}</span>
          </>
        )}
      </div>
    );
  };

  const renderMeta = () => {
    if (!template.showByline && !template.showDate) return null;
    const isCentered = template.bylineStyle === 'centered' || template.titleAlign === 'center';
    return (
      <div
        className={`flex flex-wrap items-center gap-2 text-xs ${
          isCentered ? 'justify-center' : 'justify-start'
        } ${
          template.bylineStyle === 'editorial_bar' ? 'py-2.5 border-y' : 'pt-1'
        }`}
        style={{
          color: surface.muted,
          borderColor: surface.isDark ? 'rgba(255,255,255,0.14)' : 'rgba(17,24,39,0.12)',
        }}
      >
        {template.showByline && (
          <span className="font-semibold" style={{ color: surface.fg }}>
            {safeAuthor}
          </span>
        )}
        {template.showByline && template.showDate && <span aria-hidden="true">·</span>}
        {template.showDate && <span>{safeDate}</span>}
        {!data.isPoem && data.readingTimeMinutes ? (
          <>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{data.readingTimeMinutes} د قراءة</span>
          </>
        ) : null}
      </div>
    );
  };

  const renderBody = () => (
    <div className={`${getTemplateBodyWidthClass(template)} mx-auto ${getTemplateBodyTypographyClass(template)}`}>
      {data.isPoem ? (
        <PoemView
          title={safeTitle}
          body={data.poemBody || 'اكتب أبيات القصيدة لتظهر هنا بالهيكل الأصلي الكامل.'}
          poetryType={data.poetryType}
          poetName={data.authorName}
          categorySlug={data.categorySlug}
          showRightsNotice
        />
      ) : data.blocks && data.blocks.length > 0 ? (
        <ArticleBlockRenderer blocks={data.blocks} />
      ) : (
        <div className="space-y-4">
          <p className="leading-[1.95]">
            هذا نموذج مباشر لكيفية ظهور متن المقال وفق إعدادات القالب المختار — الخط، الحجم، ارتفاع السطر، وعرض القراءة.
          </p>
          <p className="leading-[1.95] opacity-85">
            تبقى جميع التعديلات التي تجريها داخل «تخصيص لهذه المادة فقط» مستقلة تماماً عن القالب الأصلي المحفوظ في المكتبة.
          </p>
        </div>
      )}
    </div>
  );

  // Split-hero layout for desktop/tablet
  const isSplitHero = template.heroPosition === 'side_split' && !isMobile;
  const isOverlayHero = template.heroPosition === 'overlay';

  return (
    <div
      dir="rtl"
      className={`w-full overflow-hidden border border-line/70 ${radiusClass} ${
        isMobile ? 'max-w-[390px] mx-auto shadow-lg' : 'w-full'
      } ${className}`}
      style={{
        backgroundColor: surface.bg,
        color: surface.fg,
        ...(cssVars as CSSProperties),
      }}
    >
      {/* Top full bleed hero */}
      {template.heroPosition === 'top_full' && (
        <div className="w-full">{renderHeroBlock(true)}</div>
      )}

      {/* Overlay hero header */}
      {isOverlayHero && (
        <div className="relative w-full min-h-[260px] sm:min-h-[340px] flex items-end overflow-hidden bg-slate-900 text-white">
          {data.coverUrl && (
            <img
              src={data.coverUrl}
              alt={safeTitle}
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/15" />
          <div className={`relative z-10 w-full ${getTemplatePaddingClass(template.paddingScale)} space-y-3`}>
            {template.showCategory && (
              <p className="text-xs font-semibold tracking-wide text-white/90">{safeCategory}</p>
            )}
            <h1 className={`${getTemplateTitleClasses(template, isMobile)} text-white`}>
              {safeTitle}
            </h1>
            {template.showSubtitle && safeSubtitle && (
              <p
                className={`text-sm sm:text-base text-white/85 leading-[1.8] max-w-2xl ${
                  template.titleAlign === 'center' ? 'mx-auto text-center' : ''
                }`}
              >
                {safeSubtitle}
              </p>
            )}
          </div>
        </div>
      )}

      <div className={`${getTemplatePaddingClass(template.paddingScale)} space-y-6`}>
        {isSplitHero ? (
          <div className="grid grid-cols-12 gap-6 items-center">
            <div className="col-span-6 space-y-4">
              {renderKicker()}
              <h1 className={getTemplateTitleClasses(template, false)}>{safeTitle}</h1>
              {template.showSubtitle && safeSubtitle && (
                <p className="text-sm sm:text-base leading-[1.85]" style={{ color: surface.muted }}>
                  {safeSubtitle}
                </p>
              )}
              {renderMeta()}
            </div>
            <div className="col-span-6">{renderHeroBlock(false)}</div>
          </div>
        ) : (
          elementOrder
            .filter((key) => key !== 'body')
            .filter((key) => {
              if (key === 'hero' && (template.heroPosition === 'top_full' || isOverlayHero || template.heroPosition === 'none')) {
                return false;
              }
              if (isOverlayHero && (key === 'kicker' || key === 'title' || key === 'subtitle')) {
                return false;
              }
              return true;
            })
            .map((key) => {
              if (key === 'kicker') return <div key={key}>{renderKicker()}</div>;
              if (key === 'title') {
                return (
                  <h1 key={key} className={getTemplateTitleClasses(template, isMobile)}>
                    {safeTitle}
                  </h1>
                );
              }
              if (key === 'subtitle' && template.showSubtitle && safeSubtitle) {
                return (
                  <p
                    key={key}
                    className={`text-sm sm:text-base leading-[1.85] max-w-2xl ${
                      template.titleAlign === 'center' ? 'mx-auto text-center' : 'text-right'
                    }`}
                    style={{ color: surface.muted }}
                  >
                    {safeSubtitle}
                  </p>
                );
              }
              if (key === 'meta') return <div key={key}>{renderMeta()}</div>;
              if (key === 'hero') return <div key={key}>{renderHeroBlock(false)}</div>;
              return null;
            })
        )}

        <TemplateDivider
          style={template.dividerStyle}
          accent={surface.accent}
          isDark={surface.isDark}
        />

        {renderBody()}
      </div>
    </div>
  );
}
