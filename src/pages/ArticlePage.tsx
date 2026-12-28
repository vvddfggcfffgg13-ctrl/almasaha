import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Bookmark, BookmarkCheck, Check, Copy, Share2, Flag } from 'lucide-react';
import {
  fetchArticleBySlug,
  fetchArticles,
  isArticlePubliclyVisible,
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
import { EmptyState } from '../components/ui/EmptyState';
import { ArticleBlockRenderer } from '../components/articles/ArticleBlockRenderer';
import { RichInlineText } from '../components/articles/RichInlineText';
import { stripInlineLinkSyntax } from '../lib/articleLinks';
import { getPoemDisplaySubtitle, isIraqiPopularPoem, resolvePoemPoetName } from '../lib/poetryConfig';
import { PoemView } from '../components/articles/PoemView';
import { PoemCover } from '../components/articles/PoemCover';
import { CommentsSection } from '../components/articles/CommentsSection';
import type { Article, ReactionSummary, ReactionType } from '../types/database';

export function ArticlePage() {
  const { slug } = useParams<{ slug: string }>();
  const { user, role } = useAuth();
  const { toast } = useToast();

  const [article, setArticle] = useState<Article | null>(null);
  const [related, setRelated] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);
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

  useEffect(() => {
    const onScroll = () => {
      const total = document.documentElement.scrollHeight - window.innerHeight;
      setReadProgress(total > 0 ? Math.min(100, Math.round((window.scrollY / total) * 100)) : 0);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    const canPreview = isEditorOrHigher(role);
    fetchArticleBySlug(slug, { allowUnpublishedOrScheduled: canPreview })
      .then(async (art) => {
        setArticle(art);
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
          const [relRes, rxRes, bmRes] = await Promise.allSettled([
            fetchArticles({
              categorySlug: art.category?.slug,
              excludeId: art.id,
              limit: 3,
            }),
            fetchReactions(art.id, user?.id),
            isArticleBookmarked(art.id, user?.id),
          ]);
          if (relRes.status === 'fulfilled') setRelated(relRes.value);
          if (rxRes.status === 'fulfilled') setReactions(rxRes.value);
          if (bmRes.status === 'fulfilled') setBookmarked(bmRes.value);
        } else {
          applyPageSeo({
            title: 'المادة غير موجودة',
            description: 'تعذّر العثور على هذه المادة أو قد تكون غير منشورة.',
            path: `/article/${slug}`,
            noindex: true,
          });
        }
      })
      .finally(() => setLoading(false));
  }, [slug, user?.id, role]);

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

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 text-center text-sm text-ink-muted">
        جارٍ فتح المادة...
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
  const resolvedPoetName = isPoem ? resolvePoemPoetName(article) : article.author?.display_name;
  const headerSubtitle = isPoem ? getPoemDisplaySubtitle(article) : article.subtitle;

  return (
    <article className="animate-soft-enter">
      {/* Thin Reading Progress Bar aligned with desktop sidebar & top bar */}
      <div className="fixed top-14 right-0 lg:right-64 left-0 h-[3px] z-30 bg-transparent pointer-events-none">
        <div
          className="h-full bg-accent transition-[width] duration-150"
          style={{ width: `${readProgress}%` }}
        />
      </div>

      {/* Article Header */}
      <header className="max-w-4xl mx-auto px-4 sm:px-6 pt-12 pb-8 text-center space-y-5">
        <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-ink-muted">
          {article.category && (
            <Link to={isPoem ? '/poetry' : `/category/${article.category.slug}`} className="text-accent hover:underline font-medium">
              {article.category.name_ar}
            </Link>
          )}
          <span aria-hidden="true">·</span>
          <span>{isPoem ? article.poetry_type || 'قصيدة' : kindLabel(article.kind)}</span>
          <span aria-hidden="true">·</span>
          <span>{formatArabicDate(article.published_at)}</span>
          <span aria-hidden="true">·</span>
          <span>{article.reading_time_minutes} دقائق قراءة</span>
        </div>

        <h1 className="font-display text-3xl sm:text-5xl font-bold text-ink leading-[1.28]">
          {article.title}
        </h1>

        {headerSubtitle && (
          <p className="text-base sm:text-lg text-ink-secondary leading-[1.8] max-w-2xl mx-auto">
            {headerSubtitle}
          </p>
        )}

        <div className="pt-3 flex flex-wrap items-center justify-center gap-5 text-xs text-ink-muted">
          {article.author ? (
            <Link to={`/author/${article.author.slug}`} className="flex items-center gap-2 text-ink hover:text-accent transition-colors">
              <span className="w-8 h-8 rounded-full bg-surface-subtle hairline flex items-center justify-center font-display text-sm">
                {(resolvedPoetName || article.author.display_name).slice(0, 1)}
              </span>
              <span className="font-medium">{resolvedPoetName || article.author.display_name}</span>
            </Link>
          ) : resolvedPoetName ? (
            <span className="flex items-center gap-2 text-ink">
              <span className="w-8 h-8 rounded-full bg-surface-subtle hairline flex items-center justify-center font-display text-sm">
                {resolvedPoetName.slice(0, 1)}
              </span>
              <span className="font-medium">{resolvedPoetName}</span>
            </span>
          ) : null}
          {resolvedPoetName && <span aria-hidden="true">·</span>}
          <span className="font-mono tabular-nums">{formatNumber(article.views_count)} قراءة</span>
        </div>
      </header>

      {/* Cover Image (Literary cover for poems; untouched EditorialImage for articles) */}
      {isPoem ? (
        <figure className="max-w-5xl mx-auto px-4 sm:px-6 mb-12 space-y-2.5">
          <PoemCover
            title={article.title}
            poetName={resolvedPoetName}
            excerpt={article.excerpt}
            coverUrl={article.cover_image_url}
            poetryType={article.poetry_type}
            categorySlug={article.category?.slug}
            variant="hero"
            priority
            className="rounded-2xl shadow-sm"
          />
          {article.cover_image_url && article.cover_caption && (
            <figcaption className="text-xs text-ink-muted text-center">
              {article.cover_caption}
            </figcaption>
          )}
        </figure>
      ) : (
        article.cover_image_url && (
          <figure className="max-w-5xl mx-auto px-4 sm:px-6 mb-12 space-y-2.5">
            <EditorialImage
              src={article.cover_image_url}
              alt={article.title}
              aspectClass="aspect-[16/10]"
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
      )}

      {/* Body Content */}
      <div className="reading-container mx-auto px-4 sm:px-6 space-y-10">
        {isPoem ? (
          <div className="ios-card-lg p-6 sm:p-10">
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
        )}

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
                    <span className="font-mono tabular-nums opacity-80">
                      {reactions.counts[key]}
                    </span>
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

          <div className="pt-3 hairline-t">
            <ShareButtons
              title={article.title}
              description={article.excerpt || article.subtitle}
              path={`/article/${article.slug}`}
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
                <img src={article.author.avatar_url} alt={article.author.display_name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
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
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-14 mt-12 hairline-t">
          <h2 className="text-2xl font-bold text-ink mb-6">مواد مرتبطة</h2>
          <div className="grid md:grid-cols-3 gap-5">
            {related.map((art) => (
              <Link key={art.id} to={`/article/${art.slug}`} className="ios-tap ios-card p-3.5 group space-y-3">
                {art.kind === 'poem' ? (
                  <PoemCover
                    title={art.title}
                    poetName={resolvePoemPoetName(art)}
                    coverUrl={art.cover_image_url}
                    poetryType={art.poetry_type}
                    categorySlug={art.category?.slug}
                    isIraqi={isIraqiPopularPoem(art)}
                    variant="card"
                    aspectClass="aspect-[4/3]"
                    showExcerpt={false}
                    showTextOnPhoto={false}
                    className="rounded-xl"
                  />
                ) : (
                  <EditorialImage
                    src={art.cover_image_url}
                    alt={art.title}
                    aspectClass="aspect-[4/3]"
                    className="rounded-xl"
                    categorySlug={art.category?.slug}
                    categoryName={art.category?.name_ar}
                  />
                )}
                <div className="px-1 space-y-1.5 pb-1">
                  <p className="text-xs text-ink-muted">{art.category?.name_ar} · {art.reading_time_minutes} د</p>
                  <h3 className="text-lg font-bold text-ink leading-snug group-hover:text-accent transition-colors">
                    {art.title}
                  </h3>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
