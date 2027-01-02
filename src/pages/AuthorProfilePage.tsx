import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Share2, UserCheck, UserPlus } from 'lucide-react';
import {
  fetchArticles,
  fetchAuthorBySlug,
  peekArticles,
  peekAuthorBySlug,
} from '../services/contentService';
import { isFollowingAuthor, toggleFollowAuthor } from '../services/interactionService';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { formatSupabaseError, isSupabaseConfigured } from '../lib/supabase';
import {
  formatNumber,
  shareContent,
} from '../lib/utils';
import { applyPageSeo, buildPersonSchema } from '../lib/seo';
import { isIraqiPopularPoem } from '../lib/poetryConfig';
import { EditorialCard, EditorialSectionHeader } from '../components/editorial/EditorialCard';
import { ShareButtons } from '../components/ui/ShareButtons';
import { VerificationBadge } from '../components/ui/VerificationBadge';
import { resolveVerificationBadge } from '../lib/verification';
import { CorrectionSuggestionModal } from '../components/ui/CorrectionSuggestionModal';
import { QuotesSection } from '../components/editorial/QuotesSection';
import {
  fetchQuotes,
  fetchVerificationBadges,
  type QuoteItem,
  type VerificationBadgeType,
} from '../services/platformService';
import type { Article, Author } from '../types/database';

export function AuthorProfilePage() {
  const { slug } = useParams<{ slug: string }>();
  const { user } = useAuth();
  const { toast } = useToast();
  const cachedAuthor = slug ? peekAuthorBySlug(slug) : undefined;
  const cachedArts = slug ? peekArticles({ authorSlug: slug }) : undefined;

  const [author, setAuthor] = useState<Author | null>(() => cachedAuthor ?? null);
  const [articles, setArticles] = useState<Article[]>(() => cachedArts ?? []);
  const [following, setFollowing] = useState(false);
  const [followersCount, setFollowersCount] = useState<number | null>(
    () => (cachedAuthor ? cachedAuthor.followers_count ?? 0 : null)
  );
  const [articlesLoaded, setArticlesLoaded] = useState<boolean>(() => cachedArts !== undefined);
  const [loading, setLoading] = useState<boolean>(() => !cachedAuthor);

  useEffect(() => {
    if (!slug) return;
    let active = true;
    const nextCachedAuthor = peekAuthorBySlug(slug);
    const nextCachedArts = peekArticles({ authorSlug: slug });

    if (nextCachedAuthor) {
      setAuthor(nextCachedAuthor);
      setFollowersCount(nextCachedAuthor.followers_count ?? 0);
      setLoading(false);
    } else {
      setAuthor(null);
      setFollowersCount(null);
      setLoading(true);
    }

    if (nextCachedArts !== undefined) {
      setArticles(nextCachedArts);
      setArticlesLoaded(true);
    } else {
      setArticles([]);
      setArticlesLoaded(false);
    }

    Promise.all([fetchAuthorBySlug(slug), fetchArticles({ authorSlug: slug })])
      .then(([authRow, arts]) => {
        if (!active) return;
        setAuthor(authRow);
        setArticles(arts);
        setArticlesLoaded(true);
        setFollowersCount(authRow ? authRow.followers_count ?? 0 : null);
        if (authRow) {
          applyPageSeo({
            title: authRow.display_name,
            description:
              authRow.bio ||
              authRow.literary_biography ||
              `صفحة الكاتب ${authRow.display_name} في مجلة المساحة.`,
            path: `/author/${authRow.slug}`,
            type: 'profile',
            image: authRow.avatar_url,
            jsonLd: buildPersonSchema(authRow),
          });
        } else {
          applyPageSeo({
            title: 'صفحة الكاتب غير موجودة',
            path: `/author/${slug}`,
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
  }, [slug]);

  useEffect(() => {
    if (!author?.id || !user?.id) {
      setFollowing(false);
      return;
    }
    let active = true;
    isFollowingAuthor(author.id, user.id)
      .then((f) => {
        if (active) setFollowing(f);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [author?.id, user?.id]);

  const [badgeType, setBadgeType] = useState<VerificationBadgeType | null>(null);
  const [quotes, setQuotes] = useState<QuoteItem[]>([]);

  useEffect(() => {
    if (!author?.id) return;
    let active = true;
    setBadgeType(
      resolveVerificationBadge({
        explicitBadge: null,
        targetType: 'author',
        isEditorialBoard: Boolean(author.is_editorial_board),
        isPublishedAuthor: true,
      })
    );
    fetchVerificationBadges('author', [author.id])
      .then((res) => {
        if (!active) return;
        const found = res.items.find((i) => i.target_id === author.id);
        setBadgeType(
          resolveVerificationBadge({
            explicitBadge: found?.badge_type || null,
            targetType: 'author',
            isEditorialBoard: Boolean(author.is_editorial_board),
            isPublishedAuthor: true,
          })
        );
      })
      .catch(() => {});
    fetchQuotes({ authorId: author.id, limit: 20 })
      .then((res) => {
        if (!active || !res.schemaReady) return;
        setQuotes(res.items || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [author?.id, author?.is_editorial_board]);

  const handleFollow = async () => {
    if (!author) return;
    if (!isSupabaseConfigured) {
      toast('اربط Supabase لتفعيل متابعة الكتّاب.', 'info');
      return;
    }
    if (!user) {
      toast('سجّل دخولك لمتابعة الكاتب وتلقي إشعارات جديده.', 'info');
      return;
    }
    try {
      const next = await toggleFollowAuthor(author.id, user.id, following);
      setFollowing(next);
      setFollowersCount((prev) => Math.max(0, (prev ?? 0) + (next ? 1 : -1)));
      toast(next ? `أصبحت تتابع ${author.display_name}.` : 'أُلغيت المتابعة.', 'success');
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر تحديث المتابعة.'), 'error');
    }
  };

  const handleShare = async () => {
    if (!author) return;
    try {
      const res = await shareContent(author.display_name, author.bio, `/author/${author.slug}`);
      toast(res === 'copied' ? 'تم نسخ رابط صفحة الكاتب.' : 'تمت المشاركة.', 'success');
    } catch {
      toast('تعذّر نسخ الرابط.', 'error');
    }
  };

  const publishedPoetryTypes = useMemo(() => {
    const types = new Set<string>();
    for (const art of articles) {
      if (art.kind === 'poem' && art.poetry_type?.trim()) {
        types.add(art.poetry_type.trim());
      }
    }
    return Array.from(types);
  }, [articles]);

  const hasIraqiPoetry = useMemo(
    () => articles.some((art) => isIraqiPopularPoem(art)),
    [articles]
  );

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-10 animate-pulse" aria-busy="true">
        <div className="ios-card-lg p-7 sm:p-10 flex flex-col sm:flex-row items-start gap-7">
          <div className="w-24 h-24 rounded-full bg-surface-subtle shrink-0" />
          <div className="flex-1 space-y-3 w-full">
            <div className="h-3 w-24 rounded bg-surface-subtle" />
            <div className="h-8 w-56 rounded bg-surface-subtle" />
            <div className="h-4 w-full max-w-xl rounded bg-surface-subtle" />
            <div className="h-4 w-2/3 max-w-md rounded bg-surface-subtle" />
            <div className="flex gap-3 pt-2">
              <div className="h-9 w-28 rounded-full bg-surface-subtle" />
              <div className="h-9 w-28 rounded-full bg-surface-subtle" />
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((n) => (
            <div key={n} className="ios-card h-64 bg-surface-subtle" />
          ))}
        </div>
      </div>
    );
  }

  if (!author) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-24 text-center space-y-4">
        <h1 className="font-display text-3xl text-ink">صفحة الكاتب غير موجودة</h1>
        <Link to="/authors" className="text-sm text-accent hover:underline">العودة إلى قائمة الكتّاب</Link>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-10 animate-soft-enter">
      <header className="ios-card-lg p-7 sm:p-10 flex flex-col sm:flex-row items-start gap-7">
        <div className="w-24 h-24 rounded-full bg-surface-subtle hairline flex items-center justify-center font-bold text-4xl text-ink shrink-0 overflow-hidden">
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
        <div className="flex-1 space-y-3">
          <div>
            {author.title && <p className="editorial-kicker">{author.title}</p>}
            <div className="flex flex-wrap items-center gap-2 mt-1">
              <h1 className="text-3xl sm:text-4xl font-bold text-ink leading-tight">
                {author.display_name}
              </h1>
              <VerificationBadge type={badgeType} size="lg" showLabel />
            </div>
          </div>
          <p className="text-sm sm:text-base text-ink-secondary leading-[1.85] max-w-2xl">
            {author.literary_biography || author.bio}
          </p>
          {(hasIraqiPoetry || publishedPoetryTypes.length > 0) && (
            <p className="text-xs text-ink-muted flex flex-wrap items-center gap-x-2 gap-y-1">
              {hasIraqiPoetry && (
                <span className="text-amber-800 dark:text-amber-300 font-semibold">
                  شاعر شعبي عراقي
                </span>
              )}
              {hasIraqiPoetry && publishedPoetryTypes.length > 0 && <span aria-hidden="true">·</span>}
              {publishedPoetryTypes.length > 0 && (
                <span>{publishedPoetryTypes.join(' · ')}</span>
              )}
            </p>
          )}
          <div className="pt-2 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleFollow}
              className={`ios-tap px-5 py-2.5 rounded-full text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors ${
                following
                  ? 'bg-surface-subtle text-ink hover:bg-line'
                  : 'bg-accent text-white hover:bg-accent-hover'
              }`}
            >
              {following ? <UserCheck className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
              <span>{following ? 'تتابع' : 'متابعة الكاتب'}</span>
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="ios-tap px-4 py-2.5 rounded-full bg-surface-subtle text-xs font-medium text-ink inline-flex items-center gap-1.5 hover:bg-line cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
              <span>مشاركة الصفحة</span>
            </button>
            <CorrectionSuggestionModal
              targetType="author"
              targetId={author.id}
              targetTitle={author.display_name}
              targetSlug={author.slug}
              defaultField="السيرة الشخصية"
              compact
            />
            {followersCount !== null && articlesLoaded && (
              <span className="text-xs text-ink-muted tabular-nums">
                {formatNumber(followersCount)} متابع · {articles.length} مادة
              </span>
            )}
          </div>
          <div className="pt-3 hairline-t">
            <ShareButtons
              title={`${author.display_name} | مجلة المساحة`}
              description={author.bio || author.literary_biography}
              path={`/author/${author.slug}`}
            />
          </div>
        </div>
      </header>

      <section className="space-y-6">
        <EditorialSectionHeader
          kicker="الأرشيف"
          title={author.is_poet ? 'الأعمال والقصائد' : 'المواد المنشورة'}
        />
        {!articlesLoaded ? (
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 lg:gap-5 animate-pulse">
            {[1, 2, 3].map((n) => (
              <div key={n} className="ios-card h-64 bg-surface-subtle" />
            ))}
          </div>
        ) : articles.length === 0 ? (
          <p className="text-sm text-ink-muted">لا توجد مواد منشورة لهذا الكاتب بعد.</p>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 lg:gap-5">
            {articles.map((art) => (
              <EditorialCard key={art.id} article={art} />
            ))}
          </div>
        )}
      </section>

      {quotes.length > 0 && (
        <QuotesSection
          quotes={quotes}
          title={`اقتباسات ونصوص مختارة لـ ${author.display_name}`}
          badgeType={badgeType}
        />
      )}
    </div>
  );
}
