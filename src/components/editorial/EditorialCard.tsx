import { memo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { isIraqiPopularPoem, resolvePoemPoetName, stripInternalMetadataText } from '../../lib/poetryConfig';
import { formatArabicDate, kindLabel } from '../../lib/utils';
import { EditorialImage } from '../ui/EditorialImage';
import { VerificationBadge } from '../ui/VerificationBadge';
import { resolveVerificationBadge } from '../../lib/verification';
import type { VerificationBadgeType } from '../../services/platformService';
import type { Article, Author } from '../../types/database';

/* -------------------------------------------------------------------------- */
/* EditorialPageHeader — Masthead header for internal sections & directories   */
/* -------------------------------------------------------------------------- */

interface EditorialPageHeaderProps {
  kicker?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  align?: 'right' | 'center';
  className?: string;
}

export function EditorialPageHeader({
  kicker,
  title,
  description,
  actions,
  align = 'right',
  className = '',
}: EditorialPageHeaderProps) {
  const isCentered = align === 'center';
  return (
    <header
      className={`pb-6 editorial-rule-subtle ${
        isCentered
          ? 'text-center max-w-2xl mx-auto space-y-2.5'
          : 'flex flex-col lg:flex-row lg:items-end justify-between gap-5'
      } ${className}`}
    >
      <div className={isCentered ? 'space-y-2' : 'space-y-2 max-w-3xl'}>
        {kicker && <p className="editorial-kicker">{kicker}</p>}
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-ink leading-[1.22]">
          {title}
        </h1>
        {description && (
          <p className="text-sm sm:text-base text-ink-secondary leading-[1.85]">
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div
          className={`flex flex-wrap items-center gap-2.5 shrink-0 ${
            isCentered ? 'justify-center pt-1' : ''
          }`}
        >
          {actions}
        </div>
      )}
    </header>
  );
}

/* -------------------------------------------------------------------------- */
/* EditorialSectionHeader — Consistent hairline-ruled section heading row      */
/* -------------------------------------------------------------------------- */

interface EditorialSectionHeaderProps {
  kicker?: string;
  icon?: ReactNode;
  title: string;
  subtitle?: string;
  to?: string;
  linkLabel?: string;
  actions?: ReactNode;
  headingId?: string;
}

export function EditorialSectionHeader({
  kicker,
  icon,
  title,
  subtitle,
  to,
  linkLabel = 'عرض الكل',
  actions,
  headingId,
}: EditorialSectionHeaderProps) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-3 editorial-rule-subtle">
      <div className="space-y-1 min-w-0">
        {(kicker || icon) && (
          <p className="editorial-kicker inline-flex items-center gap-1.5">
            {icon}
            <span>{kicker}</span>
          </p>
        )}
        <h2
          id={headingId}
          className="text-xl sm:text-2xl font-bold tracking-tight text-ink leading-snug"
        >
          {title}
        </h2>
        {subtitle && (
          <p className="text-[11px] sm:text-xs text-ink-muted line-clamp-1">{subtitle}</p>
        )}
      </div>

      {(actions || to) && (
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {actions}
          {to && (
            <Link
              to={to}
              className="text-xs font-medium text-accent hover:opacity-80 inline-flex items-center gap-1 transition-opacity whitespace-nowrap"
            >
              <span>{linkLabel}</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* EditorialCardCover — Unified media frame for articles and poems             */
/* -------------------------------------------------------------------------- */

export const EditorialCardCover = memo(function EditorialCardCover({
  article,
  aspectClass = 'aspect-[4/3]',
  className = '',
  priority = false,
}: {
  article: Article;
  aspectClass?: string;
  className?: string;
  priority?: boolean;
  poemVariant?: 'hero' | 'card' | 'compact';
}) {
  if (article.kind === 'poem') {
    return null;
  }
  return (
    <EditorialImage
      src={article.cover_image_url}
      alt={article.title}
      aspectClass={aspectClass}
      className={className}
      categorySlug={article.category?.slug}
      categoryName={article.category?.name_ar}
      priority={priority}
    />
  );
});

/* -------------------------------------------------------------------------- */
/* EditorialCard — Unified type-aware content card (zero static pill soup)     */
/* -------------------------------------------------------------------------- */

export const EditorialCard = memo(function EditorialCard({
  article,
  showExcerpt = true,
  priority = false,
  aspectClass = 'aspect-[16/10]',
  className = '',
}: {
  article: Article;
  showExcerpt?: boolean;
  priority?: boolean;
  aspectClass?: string;
  className?: string;
}) {
  const isPoem = article.kind === 'poem';
  const isIraqi = isPoem && isIraqiPopularPoem(article);
  const isDossier = article.kind === 'dossier';
  const isInvestigation = article.kind === 'investigation';
  const isDialogue = article.kind === 'dialogue';

  const byline = isPoem
    ? resolvePoemPoetName(article) || article.author?.display_name || 'مجلة المساحة'
    : article.author?.display_name || 'هيئة التحرير';

  const typeMeta = isIraqi
    ? { label: 'شعر شعبي عراقي', cls: 'text-amber-800 dark:text-amber-300' }
    : isPoem
    ? { label: article.poetry_type?.trim() || 'قصيدة', cls: 'text-accent' }
    : isDossier
    ? { label: 'ملف خاص', cls: 'text-accent' }
    : isInvestigation
    ? { label: 'تحقيق', cls: 'text-emerald-700 dark:text-emerald-300' }
    : isDialogue
    ? { label: 'حوار', cls: 'text-indigo-700 dark:text-indigo-300' }
    : { label: article.category?.name_ar || kindLabel(article.kind), cls: 'text-accent' };

  const secondaryCategory =
    (isDossier || isInvestigation || isDialogue) && article.category?.name_ar
      ? article.category.name_ar
      : null;

  if (isPoem) {
    return (
      <Link
        to={`/article/${article.slug}`}
        className={`ios-tap group flex flex-col justify-between gap-2 py-4 border-b border-[var(--border-hairline)] hover:border-accent/50 transition-colors h-full ${className}`}
      >
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold truncate text-ink-muted">
            <span className={typeMeta.cls}>{typeMeta.label}</span>
          </p>
          <h3 className="font-poetry text-lg sm:text-xl font-bold text-ink leading-[1.45] line-clamp-2 group-hover:text-accent transition-colors">
            {article.title}
          </h3>
        </div>
        <p className="text-[11px] text-ink-muted flex items-center justify-between gap-2 min-w-0">
          <span className="truncate font-medium text-ink-secondary">{byline}</span>
          <span className="shrink-0 text-accent font-medium">قراءة ←</span>
        </p>
      </Link>
    );
  }

  return (
    <Link
      to={`/article/${article.slug}`}
      className={`ios-tap editorial-card-hover group ios-card h-full overflow-hidden flex flex-col ${className}`}
    >
      <div className="relative overflow-hidden bg-surface-subtle">
        <EditorialCardCover
          article={article}
          aspectClass={aspectClass}
          priority={priority}
          poemVariant="compact"
        />
      </div>

      <div className="p-3 sm:p-4 flex-1 flex flex-col gap-1.5">
        <p className="text-[10px] sm:text-[11px] text-ink-muted truncate flex items-center gap-1.5">
          <span className={`font-semibold truncate ${typeMeta.cls}`}>{typeMeta.label}</span>
          {secondaryCategory && (
            <>
              <span aria-hidden="true">·</span>
              <span className="truncate">{secondaryCategory}</span>
            </>
          )}
          {!isPoem && (
            <>
              <span aria-hidden="true">·</span>
              <span className="shrink-0 tabular-nums">{article.reading_time_minutes} د</span>
            </>
          )}
        </p>

        <h3
          className={`text-[13px] sm:text-[15px] lg:text-[1.03rem] font-bold text-ink leading-[1.45] line-clamp-2 group-hover:text-accent transition-colors ${
            isPoem ? 'font-poetry sm:text-[1.12rem]' : ''
          }`}
        >
          {article.title}
        </h3>

        {showExcerpt && article.excerpt && stripInternalMetadataText(article.excerpt) && (
          <p className="hidden sm:block text-xs text-ink-muted leading-relaxed line-clamp-2">
            {stripInternalMetadataText(article.excerpt)}
          </p>
        )}

        <p className="mt-auto pt-2.5 hairline-t text-[10px] sm:text-[11px] text-ink-muted flex items-center justify-between gap-2 min-w-0">
          <span className="truncate font-medium text-ink-secondary">{byline}</span>
          <span className="hidden sm:inline shrink-0">{formatArabicDate(article.published_at)}</span>
        </p>
      </div>
    </Link>
  );
});

/* -------------------------------------------------------------------------- */
/* EditorialAuthorCard — Unified writer / poet directory card                  */
/* -------------------------------------------------------------------------- */

export const EditorialAuthorCard = memo(function EditorialAuthorCard({
  author,
  subtitle,
  metaLine,
  footerLine,
  badgeType,
}: {
  author: Author;
  subtitle?: string | null;
  metaLine?: string | null;
  footerLine?: string | null;
  badgeType?: VerificationBadgeType | null;
}) {
  const effectiveBadge = resolveVerificationBadge({
    explicitBadge: badgeType ?? null,
    targetType: 'author',
    isEditorialBoard: Boolean(author.is_editorial_board),
    isPublishedAuthor: true,
  });

  return (
    <Link
      to={`/author/${author.slug}`}
      className="ios-tap editorial-card-hover ios-card group flex items-start gap-4 p-5 h-full"
    >
      <div className="w-14 h-14 rounded-full bg-surface-subtle hairline flex items-center justify-center font-bold text-xl text-ink shrink-0 overflow-hidden">
        {author.avatar_url ? (
          <img
            src={author.avatar_url}
            alt={author.display_name}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        ) : (
          author.display_name.slice(0, 1)
        )}
      </div>
      <div className="space-y-1 min-w-0 flex-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <h3 className="font-bold text-base text-ink group-hover:text-accent transition-colors truncate">
            {author.display_name}
          </h3>
          <VerificationBadge type={effectiveBadge} size="sm" />
        </div>
        {(subtitle || author.title) && (
          <p className="text-xs font-medium text-accent truncate">{subtitle || author.title}</p>
        )}
        {metaLine && (
          <p className="text-[11px] text-ink-muted line-clamp-1">{metaLine}</p>
        )}
        {author.bio && (
          <p className="text-xs sm:text-[13px] text-ink-secondary leading-relaxed pt-0.5 line-clamp-2">
            {author.bio}
          </p>
        )}
        {footerLine && (
          <p className="text-[11px] text-ink-muted pt-1">{footerLine}</p>
        )}
      </div>
    </Link>
  );
});
