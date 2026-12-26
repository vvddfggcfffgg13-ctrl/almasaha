import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { fetchArticles, fetchCategories } from '../services/contentService';
import { formatArabicDate, kindLabel, updateDocumentSeo } from '../lib/utils';
import { EditorialImage } from '../components/ui/EditorialImage';
import type { Article, Category } from '../types/database';

export function CategoryPage() {
  const { slug } = useParams<{ slug: string }>();
  const [category, setCategory] = useState<Category | null>(null);
  const [allCategories, setAllCategories] = useState<Category[]>([]);
  const [articles, setArticles] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      fetchCategories(),
      fetchArticles({ categorySlug: slug, sortBy: 'latest' }),
    ])
      .then(([cats, arts]) => {
        setAllCategories(cats);
        const current = cats.find((c) => c.slug === slug) ?? null;
        setCategory(current);
        setArticles(arts);
        updateDocumentSeo(
          current ? `${current.name_ar} | المساحة` : 'القسم | المساحة',
          current?.description
        );
      })
      .finally(() => setLoading(false));
  }, [slug]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10 animate-soft-enter">
      {/* Horizontal category selector rail */}
      <nav aria-label="أقسام المجلة" className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-2 hairline-b">
        {allCategories.map((c) => {
          const target =
            c.slug === 'poetry' ? '/poetry' : c.slug === 'podcasts' ? '/podcasts' : c.slug === 'videos' ? '/videos' : `/category/${c.slug}`;
          const active = c.slug === slug;
          return (
            <Link
              key={c.id}
              to={target}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-accent text-white dark:text-[#0E0F12]'
                  : 'text-ink-muted hover:text-ink hover:bg-surface-subtle'
              }`}
            >
              {c.name_ar}
            </Link>
          );
        })}
      </nav>

      <header className="space-y-3 max-w-2xl">
        <h1 className="font-display text-3xl sm:text-5xl font-bold text-ink">
          {category?.name_ar || 'مقالات المساحة'}
        </h1>
        {category?.description && (
          <p className="text-base text-ink-secondary leading-relaxed">{category.description}</p>
        )}
      </header>

      {loading ? (
        <p className="text-sm text-ink-muted py-12">جارٍ تحميل مواد القسم...</p>
      ) : articles.length === 0 ? (
        <div className="p-12 rounded-xl bg-surface hairline text-center space-y-2">
          <p className="font-display text-2xl text-ink">لا توجد مواد منشورة في هذا القسم حالياً</p>
          <p className="text-sm text-ink-muted">يمكن إضافة ونشر المواد مباشرة من لوحة التحرير والإدارة.</p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-9">
          {articles.map((art) => (
            <Link key={art.id} to={`/article/${art.slug}`} className="group space-y-3.5">
              <EditorialImage src={art.cover_image_url} alt={art.title} aspectClass="aspect-[4/3]" className="rounded-lg" />
              <div className="flex items-center gap-2 text-xs text-ink-muted">
                <span className="text-accent">{kindLabel(art.kind)}</span>
                <span aria-hidden="true">·</span>
                <span>{formatArabicDate(art.published_at)}</span>
              </div>
              <h2 className="font-display text-2xl font-bold text-ink leading-snug group-hover:text-accent transition-colors">
                {art.title}
              </h2>
              <p className="text-sm text-ink-secondary leading-relaxed line-clamp-2">{art.excerpt}</p>
              <p className="text-xs text-ink-muted">{art.author?.display_name} · {art.reading_time_minutes} د</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
