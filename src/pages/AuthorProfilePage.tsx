import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Share2, UserCheck, UserPlus } from 'lucide-react';
import { fetchArticles, fetchAuthorBySlug } from '../services/contentService';
import { isFollowingAuthor, toggleFollowAuthor } from '../services/interactionService';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { formatSupabaseError, isSupabaseConfigured } from '../lib/supabase';
import {
  formatArabicDate,
  formatNumber,
  kindLabel,
  shareContent,
} from '../lib/utils';
import { applyPageSeo, buildPersonSchema } from '../lib/seo';
import { isIraqiPopularPoem, resolvePoemPoetName } from '../lib/poetryConfig';
import { EditorialImage } from '../components/ui/EditorialImage';
import { PoemCover } from '../components/articles/PoemCover';
import { ShareButtons } from '../components/ui/ShareButtons';
import type { Article, Author } from '../types/database';

export function AuthorProfilePage() {
  const { slug } = useParams<{ slug: string }>();
  const { user } = useAuth();
  const { toast } = useToast();
  const [author, setAuthor] = useState<Author | null>(null);
  const [articles, setArticles] = useState<Article[]>([]);
  const [following, setFollowing] = useState(false);
  const [followersCount, setFollowersCount] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    Promise.all([fetchAuthorBySlug(slug), fetchArticles({ authorSlug: slug })])
      .then(async ([authRow, arts]) => {
        setAuthor(authRow);
        setArticles(arts);
        setFollowersCount(authRow?.followers_count ?? 0);
        if (authRow) {
          applyPageSeo({
            title: authRow.display_name,
            description: authRow.bio || authRow.literary_biography || `صفحة الكاتب ${authRow.display_name} في مجلة المساحة.`,
            path: `/author/${authRow.slug}`,
            type: 'profile',
            image: authRow.avatar_url,
            jsonLd: buildPersonSchema(authRow),
          });
          const f = await isFollowingAuthor(authRow.id, user?.id);
          setFollowing(f);
        } else {
          applyPageSeo({
            title: 'صفحة الكاتب غير موجودة',
            path: `/author/${slug}`,
            noindex: true,
          });
        }
      })
      .finally(() => setLoading(false));
  }, [slug, user?.id]);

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
      setFollowersCount((prev) => Math.max(0, prev + (next ? 1 : -1)));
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
    return <div className="max-w-4xl mx-auto px-4 py-20 text-center text-sm text-ink-muted">جارٍ التحميل...</div>;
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
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-10 animate-soft-enter">
      <header className="ios-card-lg p-7 sm:p-10 flex flex-col sm:flex-row items-start gap-7">
        <div className="w-24 h-24 rounded-full bg-surface-subtle hairline flex items-center justify-center font-bold text-4xl text-ink shrink-0 overflow-hidden">
          {author.avatar_url ? (
            <img src={author.avatar_url} alt={author.display_name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
          ) : (
            author.display_name.slice(0, 1)
          )}
        </div>
        <div className="flex-1 space-y-3">
          <div>
            <p className="text-xs text-accent font-semibold">{author.title}</p>
            <h1 className="text-3xl sm:text-4xl font-bold text-ink mt-1">
              {author.display_name}
            </h1>
          </div>
          <p className="text-sm sm:text-base text-ink-secondary leading-relaxed max-w-2xl">
            {author.literary_biography || author.bio}
          </p>
          {(hasIraqiPoetry || publishedPoetryTypes.length > 0) && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {hasIraqiPoetry && (
                <span className="px-2.5 py-0.5 rounded-full bg-amber-500/12 text-amber-800 dark:text-amber-300 text-[11px] font-semibold">
                  شاعر شعبي عراقي
                </span>
              )}
              {publishedPoetryTypes.map((pt) => (
                <span
                  key={pt}
                  className="px-2.5 py-0.5 rounded-full bg-surface-subtle text-ink-secondary text-[11px] font-medium"
                >
                  {pt}
                </span>
              ))}
            </div>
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
              <span>{following ? 'متابَع' : 'متابعة الكاتب'}</span>
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="ios-tap px-4 py-2.5 rounded-full bg-surface-subtle text-xs font-medium text-ink inline-flex items-center gap-1.5 hover:bg-line cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
              <span>مشاركة الصفحة</span>
            </button>
            <span className="text-xs text-ink-muted tabular-nums">
              {formatNumber(followersCount)} متابع · {articles.length} مادة
            </span>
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

      <section className="space-y-8">
        <h2 className="font-display text-2xl sm:text-3xl font-bold text-ink">
          {author.is_poet ? 'الأعمال والقصائد' : 'المواد المنشورة'}
        </h2>
        {articles.length === 0 ? (
          <p className="text-sm text-ink-muted">لا توجد مواد منشورة لهذا الكاتب بعد.</p>
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
            {articles.map((art) => (
              <Link key={art.id} to={`/article/${art.slug}`} className="ios-tap ios-card p-3.5 group space-y-3">
                {art.kind === 'poem' ? (
                  <PoemCover
                    title={art.title}
                    poetName={resolvePoemPoetName(art) || author.display_name}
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
                <div className="px-1 pb-1 space-y-1.5">
                  <p className="text-xs text-ink-muted">
                    {art.kind === 'poem' && art.poetry_type ? art.poetry_type : kindLabel(art.kind)} · {formatArabicDate(art.published_at)}
                  </p>
                  <h3 className="text-lg font-bold text-ink leading-snug group-hover:text-accent transition-colors">
                    {art.title}
                  </h3>
                  <p className={`text-sm text-ink-secondary line-clamp-3 ${art.kind === 'poem' ? 'poem-verse' : 'leading-relaxed'}`}>
                    {art.excerpt}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
