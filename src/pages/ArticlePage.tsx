import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Bookmark, BookmarkCheck, Check, Copy, Share2, Flag } from 'lucide-react';
import {
  fetchArticleBySlug,
  fetchArticles,
  isArticlePubliclyVisible,
  peekArticleBySlug,
  recordArticleView,
} from '../services/contentService';
import {
  fetchReactions,
  isArticleBookmarked,
  submitReport,
  toggleBookmark,
  toggleReaction,
} from '../services/interactionService';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { formatSupabaseError, isSupabaseConfigured } from '../lib/supabase';
import {
  REACTION_META,
  formatArabicDate,
  formatNumber,
  isEditorOrHigher,
  kindLabel,
  shareContent,
} from '../lib/utils';
import { applyPageSeo, buildArticleSchema } from '../lib/seo';
import { EditorialImage } from '../components/ui/EditorialImage';
import { ShareButtons } from '../components/ui/ShareButtons';
import { CorrectionSuggestionModal } from '../components/ui/CorrectionSuggestionModal';
import { VerificationBadge } from '../components/ui/VerificationBadge';
import { resolveVerificationBadge } from '../lib/verification';
import { EmptyState } from '../components/ui/EmptyState';
import { ArticleBlockRenderer } from '../components/articles/ArticleBlockRenderer';
import { RichInlineText } from '../components/articles/RichInlineText';
import { stripInlineLinkSyntax } from '../lib/articleLinks';
import { getPoemDisplaySubtitle, resolvePoemPoetName } from '../lib/poetryConfig';
import { PoemView } from '../components/articles/PoemView';
import { CommentsSection } from '../components/articles/CommentsSection';
import { EditorialCard, EditorialSectionHeader } from '../components/editorial/EditorialCard';
import { fetchPublicPoets } from '../services/poetsService';
import { fetchPublicFigures } from '../services/encyclopediaService';
import { getArticleTemplateSnapshot } from '../services/editorialTemplateService';
import {
  getTemplateAspectClass,
  getTemplateBodyTypographyClass,
  getTemplateBodyWidthClass,
  getTemplateCssVars,
  getTemplatePaddingClass,
  getTemplateRadiusClass,
  getTemplateSurfaceStyles,
  getTemplateTitleClasses,
  type EditorialTemplateConfig,
  type TemplateElementKey,
} from '../lib/editorialTemplates';
import type { Article, ReactionSummary, ReactionType } from '../types/database';

export function ArticlePage() {
  const { slug } = useParams<{ slug: string }>();
  const { user, role } = useAuth();
  const { toast } = useToast();

  const cachedArticle = slug ? peekArticleBySlug(slug) : undefined;
  const [article, setArticle] = useState<Article | null>(() => cachedArticle ?? null);
  const [related, setRelated] = useState<Article[]>([]);
  const [loading, setLoading] = useState<boolean>(() => !cachedArticle);
  const [reactionsLoaded, setReactionsLoaded] = useState(false);
  const [reactions, setReactions] = useState<ReactionSummary>({
    counts: { like: 0, inspiring: 0, surprising: 0, disagree: 0 },
    total: 0,
    userReaction: null,
  });
  const [bookmarked, setBookmarked] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [readProgress, setReadProgress] = useState(0);
  const [copiedArticle, setCopiedArticle] = useState(false);
  const [linkedPoetSlug, setLinkedPoetSlug] = useState<string | null>(null);
  const [linkedFigure, setLinkedFigure] = useState<{ slug: string; full_name: string; avatar_url?: string | null } | null>(null);

  useEffect(() => {
    const onScroll = () => {
      const total = document.documentElement.scrollHeight - window.innerHeight;
      setReadProgress(total > 0 ? Math.min(100, Math.round((window.scrollY / total) * 100)) : 0);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const canPreview = isEditorOrHigher(role);

  useEffect(() => {
    if (!slug) return;
    let active = true;
    const cached = peekArticleBySlug(slug);
    if (cached && !canPreview) {
      setArticle(cached);
      setLoading(false);
    } else if (!cached) {
      setArticle(null);
      setRelated([]);
      setReactionsLoaded(false);
      setLoading(true);
    }

    fetchArticleBySlug(slug, { allowUnpublishedOrScheduled: canPreview })
      .then((art) => {
        if (!active) return;
        setArticle(art);
        setLinkedPoetSlug(null);
        setLinkedFigure(null);
        if (art && art.kind === 'poem') {
          if (art.figure_id) {
            // Strictly link to the referenced Historical/Cultural Figure — never misattribute to a poet
            fetchPublicFigures({ id: art.figure_id, limit: 1 })
              .then((res) => {
                if (!active) return;
                const match = res.figures.find((f) => f.id === art.figure_id);
                if (match?.slug) {
                  setLinkedFigure({
                    slug: match.slug,
                    full_name: match.full_name,
                    avatar_url: match.avatar_url,
                  });
                }
              })
              .catch(() => {});
          } else {
            const pName = resolvePoemPoetName(art);
            if (art.poet_id || pName) {
              fetchPublicPoets(pName ? { q: pName } : undefined)
                .then((res) => {
                  if (!active) return;
                  const match = art.poet_id
                    ? res.poets.find((p) => p.id === art.poet_id)
                    : res.poets.find((p) => p.full_name.trim() === (pName || '').trim());
                  if (match?.slug) setLinkedPoetSlug(match.slug);
                })
                .catch(() => {});
            }
          }
        }
        if (art) {
          const isPublic = isArticlePubliclyVisible(art);
          const desc =
            art.seo_description?.trim() ||
            art.excerpt?.trim() ||
            art.subtitle?.trim() ||
            art.body_text?.slice(0, 160) ||
            '';
          applyPageSeo({
            title: art.seo_title?.trim() || art.title,
            description: desc,
            path: `/article/${art.slug}`,
            type: 'article',
            image: art.cover_image_url,
            noindex: !isPublic,
            publishedTime: art.published_at,
            modifiedTime: art.updated_at || art.published_at,
            section: art.category?.name_ar,
            authorName:
              art.kind === 'poem'
                ? resolvePoemPoetName(art)
                : art.author?.display_name,
            jsonLd: isPublic ? buildArticleSchema(art) : null,
          });
          if (isPublic) {
            recordArticleView(art.id);
          }
          fetchArticles({
            categorySlug: art.category?.slug,
            excludeId: art.id,
            limit: 3,
            includeBody: false,
          })
            .then((rel) => {
              if (active) setRelated(rel);
            })
            .catch(() => {});
        } else {
          applyPageSeo({
            title: 'المادة غير موجودة',
            description: 'تعذّر العثور على هذه المادة أو قد تكون غير منشورة.',
            path: `/article/${slug}`,
            noindex: true,
          });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug, canPreview]);

  useEffect(() => {
    if (!article?.id) return;
    let active = true;
    Promise.allSettled([
      fetchReactions(article.id, user?.id),
      isArticleBookmarked(article.id, user?.id),
    ]).then(([rxRes, bmRes]) => {
      if (!active) return;
      if (rxRes.status === 'fulfilled') {
        setReactions(rxRes.value);
        setReactionsLoaded(true);
      }
      if (bmRes.status === 'fulfilled') setBookmarked(bmRes.value);
    });
    return () => {
      active = false;
    };
  }, [article?.id, user?.id]);

  const handleReaction = async (type: ReactionType) => {
    if (!article) return;
    if (!isSupabaseConfigured) {
      toast('اربط قاعدة بيانات Supabase لتفعيل حفظ التفاعلات.', 'info');
      return;
    }
    if (!user) {
      toast('سجّل دخولك أولاً للتفاعل مع المادة.', 'info');
      return;
    }
    try {
      const next = await toggleReaction(article.id, user.id, type, reactions.userReaction);
      const updated = await fetchReactions(article.id, user.id);
      setReactions(updated);
      toast(next ? 'تم تسجيل تفاعلك.' : 'تمت إزالة تفاعلك.', 'success');
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر تسجيل التفاعل.'), 'error');
    }
  };

  const handleBookmark = async () => {
    if (!article) return;
    if (!isSupabaseConfigured) {
      toast('اربط قاعدة بيانات Supabase لحفظ المواد في مكتبتك.', 'info');
      return;
    }
    if (!user) {
      toast('سجّل دخولك لحفظ المادة في مكتبتك الخاصة.', 'info');
      return;
    }
    try {
      const next = await toggleBookmark(article.id, user.id, bookmarked);
      setBookmarked(next);
      toast(next ? 'أُضيفت المادة إلى مكتبتك.' : 'أُزيلت المادة من مكتبتك.', 'success');
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر تحديث المكتبة.'), 'error');
    }
  };

  const handleShare = async () => {
    if (!article) return;
    try {
      const res = await shareContent(article.title, article.excerpt, `/article/${article.slug}`);
      toast(res === 'copied' ? 'تم نسخ رابط المادة للمشاركة.' : 'تمت مشاركة المادة.', 'success');
    } catch {
      toast('تعذّر نسخ الرابط.', 'error');
    }
  };

  const handleCopyArticle = async () => {
    if (!article) return;
    const chunks: string[] = [article.title.trim()];
    const byline = article.kind === 'poem' ? resolvePoemPoetName(article) : article.author?.display_name;
    if (byline?.trim()) chunks.push(`بقلم: ${byline.trim()}`);
    if (article.blocks && article.blocks.length > 0) {
      for (const b of article.blocks) {
        const c = b.content || {};
        if (b.block_type === 'list' && Array.isArray(c.items)) {
          chunks.push(c.items.map((item) => `• ${stripInlineLinkSyntax(item)}`).join('\n'));
        } else if (typeof c.text === 'string' && c.text.trim()) {
          const clean = stripInlineLinkSyntax(c.text.trim());
          chunks.push(
            b.block_type === 'quote'
              ? `«${clean}»${c.attribution ? ` — ${c.attribution}` : ''}`
              : clean
          );
        }
      }
    } else if (article.body_text?.trim()) {
      chunks.push(stripInlineLinkSyntax(article.body_text.trim()));
    } else if (article.excerpt?.trim()) {
      chunks.push(article.excerpt.trim());
    }
    chunks.push('— من مجلة المساحة | ALMASAHA');
    const text = chunks.join('\n\n');

    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        ok = document.execCommand('copy');
        document.body.removeChild(textarea);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopiedArticle(true);
      toast('تم نسخ المقال بنجاح.', 'success');
      window.setTimeout(() => setCopiedArticle(false), 2200);
    } else {
      toast('تعذّر نسخ المقال تلقائياً، يمكنك تحديد النص ونسخه يدوياً.', 'error');
    }
  };

  const handleReportArticle = async () => {
    if (!article || !user) {
      toast('يرجى تسجيل الدخول لإرسال بلاغ.', 'info');
      return;
    }
    if (reportReason.trim().length < 3) {
      toast('يرجى كتابة سبب الإبلاغ.', 'error');
      return;
    }
    try {
      await submitReport({
        reporterId: user.id,
        targetType: 'article',
        reportedArticleId: article.id,
        reason: reportReason,
      });
      setShowReport(false);
      setReportReason('');
      toast('وصل بلاغك إلى هيئة التحرير لمراجعته.', 'success');
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر إرسال البلاغ.'), 'error');
    }
  };

  const templateSnapshot = useMemo<EditorialTemplateConfig | null>(
    () => (article ? getArticleTemplateSnapshot(article.id, article.slug) : null),
    [article?.id, article?.slug]
  );

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-8 animate-pulse" aria-busy="true">
        <div className="space-y-4 flex flex-col items-center">
          <div className="h-3.5 w-40 rounded bg-surface-subtle" />
          <div className="h-10 w-4/5 rounded bg-surface-subtle" />
          <div className="h-5 w-2/3 rounded bg-surface-subtle" />
          <div className="h-4 w-48 rounded bg-surface-subtle" />
        </div>
        <div className="aspect-[16/10] w-full rounded-2xl bg-surface-subtle" />
        <div className="max-w-2xl mx-auto space-y-3">
          <div className="h-4 w-full rounded bg-surface-subtle" />
          <div className="h-4 w-11/12 rounded bg-surface-subtle" />
          <div className="h-4 w-4/5 rounded bg-surface-subtle" />
          <div className="h-4 w-full rounded bg-surface-subtle" />
          <div className="h-4 w-3/4 rounded bg-surface-subtle" />
        </div>
      </div>
    );
  }

  if (!article) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16">
        <EmptyState
          title="المادة غير موجودة"
          description="ربما حُذف الرابط أو لم تُنشر المادة بعد."
          actionLabel="العودة إلى الرئيسية"
          actionTo="/"
        />
      </div>
    );
  }

  const isPoem = article.kind === 'poem';
  const isFeature = article.kind === 'dossier' || article.kind === 'investigation';
  const resolvedPoetName = isPoem
    ? linkedFigure?.full_name || resolvePoemPoetName(article)
    : article.author?.display_name;
  const headerSubtitle = isPoem ? getPoemDisplaySubtitle(article) : article.subtitle;

  const renderDefaultHero = () =>
    isPoem ? null : (
      article.cover_image_url && (
        <figure className={`${isFeature ? 'max-w-6xl' : 'max-w-5xl'} mx-auto px-4 sm:px-6 mb-10 sm:mb-12 space-y-2.5`}>
          <EditorialImage
            src={article.cover_image_url}
            alt={article.title}
            aspectClass={isFeature ? 'aspect-[16/9]' : 'aspect-[16/10]'}
            className="rounded-2xl shadow-sm"
            categorySlug={article.category?.slug}
            categoryName={article.category?.name_ar}
            priority
          />
          {article.cover_caption && (
            <figcaption className="text-xs text-ink-muted text-center">
              {article.cover_caption}
            </figcaption>
          )}
        </figure>
      )
    );

  const renderArticleBodyContent = () =>
    isPoem ? (
      <div className="py-2 sm:py-4">
        <PoemView
          title={article.title}
          body={article.body_text || article.excerpt || ''}
          poetryType={article.poetry_type}
          poetName={resolvedPoetName}
          categorySlug={article.category?.slug}
          subtitle={article.subtitle}
          tags={article.tags}
          showRightsNotice
        />
      </div>
    ) : article.blocks && article.blocks.length > 0 ? (
      <ArticleBlockRenderer blocks={article.blocks} />
    ) : (
      <div className="reading-prose space-y-6 text-ink-secondary whitespace-pre-line">
        <RichInlineText text={article.body_text || article.excerpt} />
      </div>
    );

  const renderTemplatedSection = (tpl: EditorialTemplateConfig) => {
    const surface = getTemplateSurfaceStyles(tpl);
    const cssVars = getTemplateCssVars(tpl);
    const radiusClass = getTemplateRadiusClass(tpl.cardRadius);
    const aspectClass = getTemplateAspectClass(tpl.heroAspect);
    const paddingClass = getTemplatePaddingClass(tpl.paddingScale);
    const isOverlay = tpl.heroPosition === 'overlay';
    const isSplit = tpl.heroPosition === 'side_split';
    const isCentered = tpl.titleAlign === 'center';
    const elementOrder: TemplateElementKey[] =
      tpl.elementOrder && tpl.elementOrder.length > 0
        ? tpl.elementOrder
        : ['kicker', 'title', 'subtitle', 'meta', 'hero', 'body'];

    const renderDivider = () => {
      if (tpl.dividerStyle === 'none') return null;
      const lineColor = surface.isDark ? 'rgba(255,255,255,0.18)' : 'rgba(17,24,39,0.14)';
      if (tpl.dividerStyle === 'double') {
        return (
          <div className="my-6 space-y-1 max-w-4xl mx-auto" aria-hidden="true">
            <div className="h-px w-full" style={{ backgroundColor: lineColor }} />
            <div className="h-px w-full" style={{ backgroundColor: lineColor }} />
          </div>
        );
      }
      if (tpl.dividerStyle === 'ornament') {
        return (
          <div className="my-6 flex items-center justify-center gap-3" aria-hidden="true">
            <span className="h-px w-14" style={{ backgroundColor: lineColor }} />
            <span className="w-1.5 h-1.5 rotate-45 inline-block" style={{ backgroundColor: surface.accent }} />
            <span className="h-px w-14" style={{ backgroundColor: lineColor }} />
          </div>
        );
      }
      return <div className="my-6 h-px w-full max-w-4xl mx-auto" style={{ backgroundColor: lineColor }} />;
    };

    const renderKicker = () => {
      if (!tpl.showCategory && !tpl.showLogoMark) return null;
      return (
        <div
          className={`flex flex-wrap items-center gap-2 text-xs ${isCentered ? 'justify-center' : 'justify-start'}`}
          style={{ color: surface.muted }}
        >
          {tpl.showLogoMark && (
            <span className="inline-flex items-center gap-1.5 font-bold" style={{ color: surface.fg }}>
              <img
                src={surface.isDark ? '/almasaha-symbol-ivory.svg' : '/almasaha-symbol-black.svg'}
                alt="ALMASAHA"
                className="w-4 h-4 shrink-0"
              />
              <span>المساحة</span>
            </span>
          )}
          {tpl.showLogoMark && tpl.showCategory && article.category && <span aria-hidden="true">·</span>}
          {tpl.showCategory && article.category && (
            <Link
              to={isPoem ? '/poetry' : `/category/${article.category.slug}`}
              className="font-semibold hover:underline"
              style={{ color: surface.accent }}
            >
              {article.category.name_ar}
            </Link>
          )}
          <span aria-hidden="true">·</span>
          <span>{isPoem ? article.poetry_type || 'قصيدة' : kindLabel(article.kind)}</span>
        </div>
      );
    };

    const renderMeta = () => {
      if (!tpl.showByline && !tpl.showDate) return null;
      const centerMeta = tpl.bylineStyle === 'centered' || isCentered;
      return (
        <div
          className={`flex flex-wrap items-center gap-3 text-xs ${
            centerMeta ? 'justify-center' : 'justify-start'
          } ${tpl.bylineStyle === 'editorial_bar' ? 'py-3 border-y' : 'pt-2'}`}
          style={{
            color: surface.muted,
            borderColor: surface.isDark ? 'rgba(255,255,255,0.16)' : 'rgba(17,24,39,0.14)',
          }}
        >
          {tpl.showByline && (article.author ? (
            <Link to={`/author/${article.author.slug}`} className="flex items-center gap-2 hover:underline" style={{ color: surface.fg }}>
              <span className="w-7 h-7 rounded-full bg-surface-subtle hairline flex items-center justify-center font-display text-xs overflow-hidden">
                {article.author.avatar_url ? (
                  <img
                    src={article.author.avatar_url}
                    alt={article.author.display_name}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  (resolvedPoetName || article.author.display_name).slice(0, 1)
                )}
              </span>
              <span className="font-semibold">{resolvedPoetName || article.author.display_name}</span>
              <VerificationBadge
                type={resolveVerificationBadge({
                  explicitBadge: null,
                  targetType: 'author',
                  isEditorialBoard: Boolean(article.author.is_editorial_board),
                  isPublishedAuthor: true,
                })}
                size="sm"
              />
            </Link>
          ) : linkedFigure ? (
            <Link
              to={`/figure/${encodeURIComponent(linkedFigure.slug)}`}
              className="flex items-center gap-2 hover:underline"
              style={{ color: surface.fg }}
            >
              <span className="w-7 h-7 rounded-full bg-surface-subtle hairline flex items-center justify-center font-display text-xs overflow-hidden">
                {linkedFigure.avatar_url ? (
                  <img
                    src={linkedFigure.avatar_url}
                    alt={linkedFigure.full_name}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  linkedFigure.full_name.slice(0, 1)
                )}
              </span>
              <span className="font-semibold">{linkedFigure.full_name}</span>
              <VerificationBadge
                type={resolveVerificationBadge({
                  explicitBadge: null,
                  targetType: 'figure',
                })}
                size="sm"
              />
            </Link>
          ) : resolvedPoetName ? (
            <span className="font-semibold" style={{ color: surface.fg }}>{resolvedPoetName}</span>
          ) : null)}
          {tpl.showByline && tpl.showDate && <span aria-hidden="true">·</span>}
          {tpl.showDate && <span>{formatArabicDate(article.published_at)}</span>}
          {!isPoem && (
            <>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{article.reading_time_minutes} دقائق قراءة</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{formatNumber(article.views_count)} قراءة</span>
        </div>
      );
    };

    const renderHero = (fullBleed = false) => {
      if (tpl.heroPosition === 'none') return null;
      if (isPoem) return null;
      if (!article.cover_image_url) return null;
      return (
        <figure className={`${fullBleed ? 'w-full' : 'max-w-5xl mx-auto'} space-y-2.5`}>
          <EditorialImage
            src={article.cover_image_url}
            alt={article.title}
            aspectClass={aspectClass === 'aspect-auto' ? 'aspect-[16/10]' : aspectClass}
            className={fullBleed ? '' : `${radiusClass} shadow-sm`}
            categorySlug={article.category?.slug}
            categoryName={article.category?.name_ar}
            priority
          />
          {article.cover_caption && (
            <figcaption className={`text-xs ${isCentered ? 'text-center' : 'text-right'}`} style={{ color: surface.muted }}>
              {article.cover_caption}
            </figcaption>
          )}
        </figure>
      );
    };

    return (
      <div
        className="w-full"
        style={{
          backgroundColor: surface.bg,
          color: surface.fg,
          ...(cssVars as CSSProperties),
        }}
      >
        {tpl.heroPosition === 'top_full' && (
          <div className="w-full">{renderHero(true)}</div>
        )}

        {isOverlay && !isPoem && (
          <div className="relative w-full min-h-[340px] sm:min-h-[440px] flex items-end overflow-hidden bg-slate-900 text-white">
            {article.cover_image_url && (
              <img
                src={article.cover_image_url}
                alt={article.title}
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/15" />
            <div className={`relative z-10 w-full max-w-5xl mx-auto ${paddingClass} space-y-4`}>
              {tpl.showCategory && article.category && (
                <Link
                  to={isPoem ? '/poetry' : `/category/${article.category.slug}`}
                  className="text-xs font-semibold tracking-wide text-white/90 hover:underline inline-block"
                >
                  {article.category.name_ar}
                </Link>
              )}
              <h1 className={`${getTemplateTitleClasses(tpl, false)} text-white`} style={{ color: '#FFFFFF' }}>
                {article.title}
              </h1>
              {tpl.showSubtitle && headerSubtitle && (
                <p className={`text-base sm:text-lg text-white/85 leading-[1.85] max-w-2xl ${isCentered ? 'mx-auto text-center' : 'text-right'}`}>
                  {headerSubtitle}
                </p>
              )}
            </div>
          </div>
        )}

        <div className={`max-w-6xl mx-auto ${paddingClass} space-y-7`}>
          {isSplit ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-6 space-y-5">
                {renderKicker()}
                <h1 className={getTemplateTitleClasses(tpl, false)} style={{ color: surface.fg }}>
                  {article.title}
                </h1>
                {tpl.showSubtitle && headerSubtitle && (
                  <p className="text-base sm:text-lg leading-[1.85]" style={{ color: surface.muted }}>
                    {headerSubtitle}
                  </p>
                )}
                {renderMeta()}
              </div>
              <div className="lg:col-span-6">{renderHero(false)}</div>
            </div>
          ) : (
            elementOrder
              .filter((key) => key !== 'body')
              .filter((key) => {
                if (key === 'hero' && (tpl.heroPosition === 'top_full' || isOverlay || tpl.heroPosition === 'none')) {
                  return false;
                }
                if (isOverlay && (key === 'kicker' || key === 'title' || key === 'subtitle')) {
                  return false;
                }
                return true;
              })
              .map((key) => {
                if (key === 'kicker') return <div key={key} className="max-w-4xl mx-auto">{renderKicker()}</div>;
                if (key === 'title') {
                  return (
                    <h1
                      key={key}
                      className={`max-w-4xl mx-auto ${getTemplateTitleClasses(tpl, false)}`}
                      style={{ color: surface.fg }}
                    >
                      {article.title}
                    </h1>
                  );
                }
                if (key === 'subtitle' && tpl.showSubtitle && headerSubtitle) {
                  return (
                    <p
                      key={key}
                      className={`text-base sm:text-lg leading-[1.85] max-w-2xl ${isCentered ? 'mx-auto text-center' : 'text-right max-w-4xl mx-auto'}`}
                      style={{ color: surface.muted }}
                    >
                      {headerSubtitle}
                    </p>
                  );
                }
                if (key === 'meta') return <div key={key} className="max-w-4xl mx-auto">{renderMeta()}</div>;
                if (key === 'hero') return <div key={key}>{renderHero(false)}</div>;
                return null;
              })
          )}

          {renderDivider()}

          <div className={`${getTemplateBodyWidthClass(tpl)} mx-auto ${getTemplateBodyTypographyClass(tpl)}`}>
            {renderArticleBodyContent()}
          </div>
        </div>
      </div>
    );
  };

  return (
    <article className="animate-soft-enter">
      {/* Thin Reading Progress Bar spanning full viewport below header */}
      <div className="fixed top-14 lg:top-16 inset-x-0 h-[2.5px] z-30 bg-transparent pointer-events-none">
        <div
          className="h-full bg-accent transition-[width] duration-150"
          style={{ width: `${readProgress}%` }}
        />
      </div>

      {templateSnapshot ? (
        renderTemplatedSection(templateSnapshot)
      ) : (
        <>
          {/* Article Header — Differentiated by content kind */}
          <header
            className={`${
              isFeature ? 'max-w-5xl' : 'max-w-4xl'
            } mx-auto px-4 sm:px-6 pt-10 sm:pt-14 pb-8 text-center space-y-5`}
          >
            <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-ink-muted">
              {article.category && (
                <Link
                  to={isPoem ? '/poetry' : `/category/${article.category.slug}`}
                  className="editorial-kicker hover:underline"
                >
                  {article.category.name_ar}
                </Link>
              )}
              <span aria-hidden="true">·</span>
              <span className={isFeature ? 'font-semibold text-ink-secondary' : ''}>
                {isPoem ? article.poetry_type || 'قصيدة' : kindLabel(article.kind)}
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatArabicDate(article.published_at)}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{article.reading_time_minutes} دقائق قراءة</span>
            </div>

            <h1
              className={`font-bold text-ink leading-[1.26] ${
                isPoem
                  ? 'font-poetry text-3xl sm:text-5xl lg:text-[3.4rem]'
                  : isFeature
                  ? 'font-display text-3xl sm:text-5xl lg:text-[3.2rem] tracking-tight'
                  : 'font-display text-3xl sm:text-5xl leading-[1.28]'
              }`}
            >
              {article.title}
            </h1>

            {headerSubtitle && (
              <p className="text-base sm:text-lg text-ink-secondary leading-[1.85] max-w-2xl mx-auto">
                {headerSubtitle}
              </p>
            )}

            <div className="pt-3 flex flex-wrap items-center justify-center gap-4 text-xs text-ink-muted">
              {article.author ? (
                <Link to={`/author/${article.author.slug}`} className="flex items-center gap-2 text-ink hover:text-accent transition-colors">
                  <span className="w-8 h-8 rounded-full bg-surface-subtle hairline flex items-center justify-center font-display text-sm overflow-hidden">
                    {article.author.avatar_url ? (
                      <img
                        src={article.author.avatar_url}
                        alt={article.author.display_name}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      (resolvedPoetName || article.author.display_name).slice(0, 1)
                    )}
                  </span>
                  <span className="font-semibold">{resolvedPoetName || article.author.display_name}</span>
                </Link>
              ) : linkedFigure ? (
                <Link
                  to={`/figure/${encodeURIComponent(linkedFigure.slug)}`}
                  className="flex items-center gap-2 text-ink hover:text-accent transition-colors"
                >
                  <span className="w-8 h-8 rounded-full bg-surface-subtle hairline flex items-center justify-center font-display text-sm overflow-hidden">
                    {linkedFigure.avatar_url ? (
                      <img
                        src={linkedFigure.avatar_url}
                        alt={linkedFigure.full_name}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      linkedFigure.full_name.slice(0, 1)
                    )}
                  </span>
                  <span className="font-semibold underline underline-offset-4 decoration-accent/40">
                    {linkedFigure.full_name}
                  </span>
                </Link>
              ) : resolvedPoetName ? (
                linkedPoetSlug && !article.figure_id ? (
                  <Link
                    to={`/poet/${linkedPoetSlug}`}
                    className="flex items-center gap-2 text-ink hover:text-accent transition-colors"
                  >
                    <span className="w-8 h-8 rounded-full bg-surface-subtle hairline flex items-center justify-center font-display text-sm">
                      {resolvedPoetName.slice(0, 1)}
                    </span>
                    <span className="font-semibold underline underline-offset-4 decoration-accent/40">
                      {resolvedPoetName}
                    </span>
                  </Link>
                ) : (
                  <span className="flex items-center gap-2 text-ink">
                    <span className="w-8 h-8 rounded-full bg-surface-subtle hairline flex items-center justify-center font-display text-sm">
                      {resolvedPoetName.slice(0, 1)}
                    </span>
                    <span className="font-semibold">{resolvedPoetName}</span>
                  </span>
                )
              ) : null}
              {resolvedPoetName && <span aria-hidden="true">·</span>}
              <span className="font-mono tabular-nums">{formatNumber(article.views_count)} قراءة</span>
            </div>
          </header>

          {/* Cover Image */}
          {renderDefaultHero()}

          {/* Body Content */}
          <div className={`${isPoem ? 'max-w-4xl' : 'reading-container'} mx-auto px-4 sm:px-6`}>
            {renderArticleBodyContent()}
          </div>
        </>
      )}

      {/* Article Footer: Tags, Reactions, Author Bio & Comments */}
      <div className={`${isPoem ? 'max-w-4xl' : 'reading-container'} mx-auto px-4 sm:px-6 pt-10 space-y-10`}>

        {/* Tags */}
        {article.tags && article.tags.length > 0 && (
          <div className="pt-6 hairline-t flex flex-wrap items-center gap-3 text-xs text-ink-muted">
            <span>الوسوم:</span>
            {article.tags.map((tag) => (
              <Link key={tag.id} to={`/search?q=${encodeURIComponent(tag.name)}`} className="hover:text-accent">
                #{tag.name}
              </Link>
            ))}
          </div>
        )}

        {/* Reactions & Action Bar */}
        <section className="py-6 hairline-t hairline-b space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              {REACTION_META.map(({ key, label }) => {
                const active = reactions.userReaction === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleReaction(key)}
                    className={`ios-tap px-4 py-2 rounded-full text-xs font-medium inline-flex items-center gap-2 cursor-pointer transition-colors ${
                      active
                        ? 'bg-accent text-white'
                        : 'bg-surface-subtle text-ink-secondary hover:text-ink'
                    }`}
                  >
                    <span>{label}</span>
                    {reactionsLoaded && (
                      <span className="font-mono tabular-nums opacity-80">
                        {reactions.counts[key]}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!isPoem && (
                <button
                  type="button"
                  onClick={handleCopyArticle}
                  className="ios-tap px-4 py-2 rounded-full bg-surface-subtle text-xs font-medium text-ink inline-flex items-center gap-1.5 hover:bg-line cursor-pointer"
                >
                  {copiedArticle ? (
                    <Check className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  <span>{copiedArticle ? 'تم النسخ بنجاح' : 'نسخ المقال'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleBookmark}
                className="ios-tap px-4 py-2 rounded-full bg-surface-subtle text-xs font-medium text-ink inline-flex items-center gap-1.5 hover:bg-line cursor-pointer"
              >
                {bookmarked ? <BookmarkCheck className="w-4 h-4 text-accent" /> : <Bookmark className="w-4 h-4" />}
                <span>{bookmarked ? 'محفوظ' : 'حفظ'}</span>
              </button>
              <button
                type="button"
                onClick={handleShare}
                className="ios-tap px-4 py-2 rounded-full bg-surface-subtle text-xs font-medium text-ink inline-flex items-center gap-1.5 hover:bg-line cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
                <span>مشاركة</span>
              </button>
              <button
                type="button"
                onClick={() => setShowReport((p) => !p)}
                aria-label="الإبلاغ عن المادة"
                className="ios-tap p-2 rounded-full bg-surface-subtle text-ink-muted hover:text-red-600 cursor-pointer"
              >
                <Flag className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="pt-3 hairline-t flex flex-wrap items-center justify-between gap-3">
            <ShareButtons
              title={article.title}
              description={article.excerpt || article.subtitle}
              path={`/article/${article.slug}`}
            />
            <CorrectionSuggestionModal
              targetType={article.kind === 'poem' ? 'poem' : 'article'}
              targetId={article.id}
              targetTitle={article.title}
              targetSlug={article.slug}
              defaultField={article.kind === 'poem' ? 'أبيات القصيدة' : 'معلومات المقال'}
              compact
            />
          </div>

          {reactions.total > 0 && (
            <p className="text-xs text-ink-muted">
              إجمالي التفاعلات: <span className="font-mono tabular-nums">{reactions.total}</span>
            </p>
          )}

          {showReport && (
            <div className="p-4 rounded-lg bg-surface-subtle space-y-2.5">
              <input
                type="text"
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                placeholder="اذكر سبب الإبلاغ عن هذه المادة..."
                className="w-full px-3 py-2 rounded-md bg-surface hairline text-xs text-ink outline-none"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleReportArticle}
                  className="px-4 py-1.5 rounded-md bg-red-600 text-white text-xs font-medium cursor-pointer"
                >
                  إرسال البلاغ
                </button>
                <button
                  type="button"
                  onClick={() => setShowReport(false)}
                  className="px-3 py-1.5 text-xs text-ink-muted cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Author Bio Box */}
        {article.author && (
          <Link
            to={`/author/${article.author.slug}`}
            className="ios-tap ios-card flex items-start gap-4 p-6 transition-colors"
          >
            <div className="w-14 h-14 rounded-full bg-surface-subtle hairline flex items-center justify-center font-bold text-2xl text-ink shrink-0 overflow-hidden">
              {article.author.avatar_url ? (
                <img
                  src={article.author.avatar_url}
                  alt={article.author.display_name}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                article.author.display_name.slice(0, 1)
              )}
            </div>
            <div className="space-y-1">
              <h3 className="font-bold text-base text-ink">{article.author.display_name}</h3>
              <p className="text-xs text-accent font-medium">{article.author.title}</p>
              <p className="text-sm text-ink-secondary leading-relaxed pt-1">{article.author.bio}</p>
            </div>
          </Link>
        )}

        {/* Comments */}
        <CommentsSection articleId={article.id} allowComments={article.allow_comments} />
      </div>

      {/* Related Articles */}
      {related.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-14 mt-12 hairline-t space-y-6">
          <EditorialSectionHeader
            kicker="قراءات متصلة"
            title="مواد مرتبطة"
          />
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 lg:gap-5">
            {related.map((art) => (
              <EditorialCard key={art.id} article={art} />
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
